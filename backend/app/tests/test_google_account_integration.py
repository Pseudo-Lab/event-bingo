import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
import httpx
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from api.admin import auth
from api.admin.console_services import reset_event_runtime_data
from api.auth import participant_auth
from api.auth.schema import BingoGoogleLoginRequest
from api.auth.services.google_login import google_participant_login
from api.auth.services.bingo_login import LoginBingoUser
from models.admin import Admin, AdminRole
from models.bingo import BingoBoards, BingoInteraction
from models.event_attendee import EventAttendee
from models.event import Event
from models.service_account import ServiceAccount
from models.user import BingoUser
from test_bingo_interaction_db_integration import _seed_exchange_event, _board_data

pytestmark = [pytest.mark.db_integration, pytest.mark.anyio]


def identity(subject="google-owner", email="owner@example.test"):
    return {"sub": subject, "email": email, "google_verified": True}


async def test_participant_and_organizer_share_stable_account_without_admin_role(integration_db_session, monkeypatch):
    session = integration_db_session
    first = await google_participant_login(session, identity(), BingoGoogleLoginRequest())
    lookup = AsyncMock(return_value=identity())
    monkeypatch.setattr(auth, "verified_google_identity", lookup)
    organizer = await auth._try_supabase_admin_auth(session, "verified-token")
    await session.commit()
    again = await google_participant_login(session, identity(), BingoGoogleLoginRequest())
    assert first.account_id == again.account_id == organizer.account_id
    assert first.user_id == again.user_id
    assert first.is_new_user and not again.is_new_user
    assert organizer.role == AdminRole.EVENT_MANAGER
    with pytest.raises(HTTPException) as error:
        auth.require_admin_role(organizer)
    assert error.value.status_code == 403
    assert await session.scalar(select(func.count()).select_from(ServiceAccount)) == 1


async def test_verified_legacy_claim_preserves_board_history_and_event_references(integration_db_session):
    session = integration_db_session
    event, sender, receiver = await _seed_exchange_event(session)
    board = await BingoBoards.create(session, sender.user_id, event.id, _board_data(), display_name="행사 이름")
    history = BingoInteraction(event_id=event.id, send_user_id=sender.user_id,
        receive_user_id=receiver.user_id, word_id_list='["AI"]')
    session.add(history)
    await session.commit()
    ids = sender.user_id, (board.user_id, board.event_id), history.interaction_id, event.admin_id
    result = await google_participant_login(session, identity(), BingoGoogleLoginRequest(
        event_slug=event.slug, legacy_login_id=sender.login_id, legacy_password="password"))
    assert result.user_id == ids[0] and not result.is_new_user
    assert (await session.get(BingoBoards, ids[1])).display_name == "행사 이름"
    assert (await session.get(BingoInteraction, ids[2])).send_user_id == ids[0]
    assert event.admin_id == ids[3]
    assert await session.scalar(select(func.count()).select_from(EventAttendee).where(
        EventAttendee.event_id == event.id, EventAttendee.user_id == sender.user_id)) == 1


async def test_email_collision_never_claims_legacy_participant(integration_db_session):
    session = integration_db_session
    legacy = await BingoUser.create(session, user_name="Same Name", password="password",
                                    user_email="owner@example.test")
    result = await google_participant_login(session, identity(), BingoGoogleLoginRequest())
    assert result.user_id != legacy.user_id
    assert legacy.account_id is None


async def test_wrong_password_or_another_linked_identity_cannot_claim(integration_db_session):
    session = integration_db_session
    legacy = await BingoUser.create(session, user_name="Legacy", password="password")
    for password, expected in (("wrong-password", 409), ("가" * 40, 409), ("password", None)):
        try:
            result = await google_participant_login(session, identity(), BingoGoogleLoginRequest(
                legacy_login_id=legacy.login_id, legacy_password=password))
        except HTTPException as error:
            assert error.status_code == expected
            await session.rollback()
            await session.refresh(legacy)
        else:
            assert expected is None and result.user_id == legacy.user_id
    with pytest.raises(HTTPException) as error:
        await google_participant_login(session, identity("other-owner"), BingoGoogleLoginRequest(
            legacy_login_id=legacy.login_id, legacy_password="password"))
    assert error.value.status_code == 409


async def test_concurrent_first_logins_create_one_account_and_participant(integration_db_session):
    factory = async_sessionmaker(integration_db_session.bind, expire_on_commit=False)
    async def login():
        async with factory() as session:
            return await google_participant_login(session, identity(), BingoGoogleLoginRequest())
    results = await asyncio.gather(login(), login(), login())
    assert len({(value.account_id, value.user_id) for value in results}) == 1
    assert sum(value.is_new_user for value in results) == 1


async def test_linked_profile_rejects_missing_token_and_other_google_owner(integration_db_session, monkeypatch):
    session = integration_db_session
    result = await google_participant_login(session, identity(), BingoGoogleLoginRequest())
    with pytest.raises(HTTPException) as error:
        await participant_auth.authorize_participant(session, result.user_id, None)
    assert error.value.status_code == 401
    monkeypatch.setattr(participant_auth, "verified_google_identity", AsyncMock(return_value=identity("other")))
    bearer = HTTPAuthorizationCredentials(scheme="Bearer", credentials="token")
    with pytest.raises(HTTPException) as error:
        await participant_auth.authorize_participant(session, result.user_id, bearer)
    assert error.value.status_code == 403
    monkeypatch.setattr(participant_auth, "verified_google_identity", AsyncMock(return_value=identity()))
    await participant_auth.authorize_participant(session, result.user_id, bearer)


async def test_reset_event_keeps_linked_google_profile(integration_db_session):
    session = integration_db_session
    event, sender, receiver = await _seed_exchange_event(session)
    result = await google_participant_login(session, identity(), BingoGoogleLoginRequest(
        legacy_login_id=sender.login_id, legacy_password="password"))
    await reset_event_runtime_data(session, event)
    assert (await session.get(BingoUser, sender.user_id)).account_id == result.account_id
    assert await session.scalar(select(ServiceAccount.id).where(ServiceAccount.id == result.account_id))


async def test_existing_admin_cannot_be_claimed_by_changed_subject(integration_db_session, monkeypatch):
    session = integration_db_session
    monkeypatch.setattr(auth, "verified_google_identity", AsyncMock(return_value=identity()))
    admin = await auth._try_supabase_admin_auth(session, "token")
    await session.commit()
    original_account_id = admin.account_id
    monkeypatch.setattr(auth, "verified_google_identity", AsyncMock(return_value=identity("different-subject")))
    with pytest.raises(HTTPException) as error:
        await auth._try_supabase_admin_auth(session, "token")
    assert error.value.status_code == 409
    assert admin.account_id == original_account_id


async def test_linked_legacy_login_cannot_replace_verified_email(integration_db_session, monkeypatch):
    session = integration_db_session
    legacy = await BingoUser.create(session, user_name="Legacy", password="password")
    login_id = legacy.login_id
    linked = await google_participant_login(session, identity(), BingoGoogleLoginRequest(
        legacy_login_id=login_id, legacy_password="password"))
    monkeypatch.setattr(participant_auth, "verified_google_identity", AsyncMock(return_value=identity()))
    result = await LoginBingoUser(session).execute(login_id, "password", user_email="unverified@example.test",
        credentials=HTTPAuthorizationCredentials(scheme="Bearer", credentials="token"))
    assert result.user_email == identity()["email"]
    assert result.user_id == linked.user_id


async def test_unlinked_sender_cannot_impersonate_exchange_with_linked_receiver(integration_db_session):
    session = integration_db_session
    legacy = await BingoUser.create(session, user_name="Legacy", password="password")
    with pytest.raises(HTTPException) as error:
        await participant_auth.authorize_participant(session, legacy.user_id, None, require_linked=True)
    assert error.value.status_code == 403


async def test_real_http_admin_and_participant_resolve_same_database_account(integration_db_session, monkeypatch):
    from core.db import db
    from main import app
    from api.admin import routes as admin_routes
    session = integration_db_session
    event, sender, _ = await _seed_exchange_event(session)
    admin = await session.get(Admin, event.admin_id)
    await BingoBoards.create(session, sender.user_id, event.id, _board_data(), display_name="Authenticated board")
    verified = identity(email=admin.email)
    monkeypatch.setattr(auth, "decode_supabase_token", lambda token: None)
    monkeypatch.setattr(auth, "_fetch_supabase_user_payload", AsyncMock(return_value=verified))
    monkeypatch.setattr(admin_routes, "ensure_admin_console_seed_data", AsyncMock())
    async def real_session():
        yield session
        await session.commit()
    previous = app.dependency_overrides.copy()
    app.dependency_overrides[db.get_session] = real_session
    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            headers = {"Authorization": "Bearer test-google-token"}
            organizer = await client.get("/api/admin/auth/me", headers=headers)
            participant = await client.post("/api/auth/bingo/google", headers=headers, json={
                "event_slug": event.slug, "legacy_login_id": sender.login_id, "legacy_password": "password"})
            assert organizer.status_code == participant.status_code == 200
            assert organizer.json()["admin"]["account_id"] == participant.json()["account_id"]
            assert organizer.json()["admin"]["id"] == event.admin_id
            assert participant.json()["user_id"] == sender.user_id
            state_path = f"/api/bingo/boards/state/{sender.user_id}?event_slug={event.slug}"
            assert (await client.get(state_path)).status_code == 401
            state = await client.get(state_path, headers=headers)
            assert state.status_code == 200 and state.json()["ok"] is True
            assert state.json()["board"]["user_id"] == sender.user_id
            assert state.json()["board"]["display_name"] == "Authenticated board"
            # The real private route accepts the authenticated linked participant.
            assert (await client.get(f"/api/bingo/interactions/{sender.user_id}/all", headers=headers)).status_code == 200
    finally:
        app.dependency_overrides = previous


async def test_legacy_password_does_not_reassign_an_existing_verified_google_subject(integration_db_session):
    session = integration_db_session
    legacy = await BingoUser.create(session, user_name="기존 참가자", password="password", provider_id="original-subject")
    legacy_id, code = legacy.user_id, legacy.login_id
    with pytest.raises(HTTPException) as denied:
        await google_participant_login(session, identity(subject="different-subject"), BingoGoogleLoginRequest(
            legacy_login_id=code, legacy_password="password"))
    assert denied.value.status_code == 409
    await session.rollback()
    original = await session.get(BingoUser, legacy_id)
    assert original.provider_id == "original-subject" and original.account_id is None


async def test_new_google_organizer_cannot_access_platform_or_another_owners_event_over_http(integration_db_session, monkeypatch):
    from core.db import db
    from main import app
    from api.admin import routes as admin_routes
    session = integration_db_session
    event, _, _ = await _seed_exchange_event(session)
    event_id, original_owner = event.id, event.admin_id
    monkeypatch.setattr(auth, "decode_supabase_token", lambda _: None)
    monkeypatch.setattr(auth, "_fetch_supabase_user_payload", AsyncMock(return_value=identity(subject="new-host", email="new-host@example.invalid")))
    monkeypatch.setattr(admin_routes, "ensure_admin_console_seed_data", AsyncMock())
    async def real_session():
        yield session
        await session.commit()
    previous = app.dependency_overrides.copy()
    app.dependency_overrides[db.get_session] = real_session
    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            headers = {"Authorization": "Bearer new-google-token"}
            signed_in = await client.get("/api/admin/auth/me", headers=headers)
            assert signed_in.status_code == 200 and signed_in.json()["admin"]["role"] == "event_manager"
            assert (await client.get("/api/admin/members", headers=headers)).status_code == 403
            assert (await client.put("/api/admin/policy-template", headers=headers, json={"content": "unauthorized change"})).status_code == 403
            visible = await client.get("/api/admin/events", headers=headers)
            assert visible.status_code == 200 and visible.json()["events"] == []
            assert (await client.get(f"/api/admin/events/{event_id}", headers=headers)).status_code == 403
            assert (await client.delete(f"/api/admin/events/{event_id}", headers=headers)).status_code == 403
            assert (await client.post(f"/api/admin/events/{event_id}/reset-data", headers=headers)).status_code == 403
            assert (await client.get("/api/admin/drafts", headers=headers)).json() == {"drafts": []}
            assert (await session.get(Event, event_id)).admin_id == original_owner
    finally:
        app.dependency_overrides = previous
