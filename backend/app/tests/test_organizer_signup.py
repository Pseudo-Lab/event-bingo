import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock
from fastapi import HTTPException

import pytest

from api.admin import auth
from models.admin import Admin, AdminRole


def account_session(monkeypatch):
    monkeypatch.setattr(auth.ServiceAccount, "for_google_identity", AsyncMock(return_value=SimpleNamespace(id=42)))
    session = AsyncMock()
    session.scalar.return_value = None
    async def refresh(admin):
        admin.account_id = 42
    session.refresh.side_effect = refresh
    return session


def test_verified_google_user_enrols_only_as_event_manager(monkeypatch):
    identity = {"sub": "new-google-user", "email": "new@example.com"}
    monkeypatch.setattr(auth, "decode_supabase_token", lambda _: identity)
    monkeypatch.setattr(auth, "_fetch_supabase_user_payload", AsyncMock(
        return_value={**identity, "google_verified": True}))
    organizer = SimpleNamespace(id=9, role=AdminRole.EVENT_MANAGER)
    monkeypatch.setattr(Admin, "get_by_email", AsyncMock(side_effect=[None, None, organizer]))
    db = account_session(monkeypatch)
    assert asyncio.run(auth._try_supabase_admin_auth(db, "token")) is organizer
    statement = db.execute.call_args_list[0].args[0]
    assert statement.compile().params["role"] == AdminRole.EVENT_MANAGER
    assert "ON CONFLICT (email) DO NOTHING" in str(statement)
    assert organizer.account_id == 42
    db.commit.assert_awaited_once()
    with pytest.raises(HTTPException) as error:
        auth.require_admin_role(organizer)
    assert error.value.status_code == 403


@pytest.mark.parametrize("verified", [None,
    {"sub": "user", "email": "new@example.com", "google_verified": False},
    {"sub": "other", "email": "new@example.com", "google_verified": True},
    {"sub": "user", "email": "other@example.com", "google_verified": True},
])
def test_unverified_or_mismatched_identity_never_enrols(monkeypatch, verified):
    monkeypatch.setattr(auth, "decode_supabase_token", lambda _: {
        "sub": "user", "email": "new@example.com"})
    monkeypatch.setattr(auth, "_fetch_supabase_user_payload", AsyncMock(return_value=verified))
    monkeypatch.setattr(Admin, "get_by_email", AsyncMock(return_value=None))
    db = AsyncMock()
    assert asyncio.run(auth._try_supabase_admin_auth(db, "token")) is None
    db.execute.assert_not_awaited()
    db.commit.assert_not_awaited()


def test_existing_admin_keeps_role_without_enrolment(monkeypatch):
    monkeypatch.setattr(auth, "decode_supabase_token", lambda _: {
        "sub": "existing", "email": "admin@example.com"})
    existing = SimpleNamespace(id=1, role=AdminRole.ADMIN)
    monkeypatch.setattr(Admin, "get_by_email", AsyncMock(return_value=existing))
    lookup = AsyncMock(return_value={"sub": "existing", "email": "admin@example.com", "google_verified": True})
    monkeypatch.setattr(auth, "_fetch_supabase_user_payload", lookup)
    db = account_session(monkeypatch)
    assert asyncio.run(auth._try_supabase_admin_auth(db, "token")) is existing
    assert auth.require_admin_role(existing) is existing
    assert "role" not in db.execute.call_args.args[0].compile().params
    assert existing.account_id == 42
    lookup.assert_awaited_once()


def test_invalid_token_never_enrols(monkeypatch):
    monkeypatch.setattr(auth, "decode_supabase_token", lambda _: None)
    monkeypatch.setattr(auth, "_fetch_supabase_user_payload", AsyncMock(return_value=None))
    db = AsyncMock()
    assert asyncio.run(auth._try_supabase_admin_auth(db, "bad")) is None
    db.execute.assert_not_awaited()


@pytest.mark.parametrize("provider,confirmed,expected", [
    ("google", "2026-11-12T00:00:00Z", True),
    ("email", "2026-11-12T00:00:00Z", False),
    ("google", None, False),
])
def test_google_verification_uses_auth_server_fields(monkeypatch, provider, confirmed, expected):
    class Response:
        status_code = 200
        def json(self):
            return {"id": "user", "email": "user@example.com", "email_confirmed_at": confirmed,
                    "app_metadata": {"provider": provider},
                    "user_metadata": {"email_verified": True, "role": "admin"}}
    class Client:
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def get(self, *args, **kwargs): return Response()
    monkeypatch.setattr(auth, "SUPABASE_URL", "https://development.invalid")
    monkeypatch.setattr(auth, "SUPABASE_KEY", "test-public-key")
    monkeypatch.setattr(auth.httpx, "AsyncClient", Client)
    assert asyncio.run(auth._fetch_supabase_user_payload("token"))["google_verified"] is expected
