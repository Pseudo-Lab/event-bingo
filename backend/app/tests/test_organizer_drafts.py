"""First-release owner-only drafts; no new cohost-management policy."""
import asyncio
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from api.admin.auth import require_admin_role
from api.admin.console_services import can_edit_event
from api.admin.drafts import DraftInput, list_drafts, publish_draft, save_draft
from api.admin.routes import update_admin_event
from api.admin.schema import AdminEventUpsertRequest
from models.admin import Admin, AdminRole
from models.event import Event
from models.event_draft import EventDraft

pytestmark = [pytest.mark.db_integration, pytest.mark.anyio]


def event_input():
    return AdminEventUpsertRequest(
        name="자기 행사", location="테스트 장소", event_team="테스트팀",
        start_at="2026-12-01T10:00:00+09:00", end_at="2026-12-01T12:00:00+09:00",
        admin_email="owner@example.invalid", board_size=4, bingo_mission_count=3,
        keywords=[f"키워드{i}" for i in range(16)], game_mode="team", team_size=4,
    )


async def test_drafts_are_private_and_revision_conflicts_preserve_saved_content(integration_db_session):
    db = integration_db_session
    owner = await Admin.get_or_create_organizer(db, "owner@example.invalid")
    other = await Admin.get_or_create_organizer(db, "other@example.invalid")
    actor = SimpleNamespace(id=owner.id, role=owner.role)
    stranger = SimpleNamespace(id=other.id, role=other.role)
    assert actor.role == AdminRole.EVENT_MANAGER
    with pytest.raises(HTTPException) as denied:
        require_admin_role(actor)
    assert denied.value.status_code == 403
    draft_id = uuid4()
    saved = await save_draft(draft_id, DraftInput(revision=0, content={"name": "작성 중"}), db, actor)
    assert saved["revision"] == 1
    assert (await list_drafts(db, stranger))["drafts"] == []
    await db.rollback()
    with pytest.raises(HTTPException) as denied:
        await save_draft(draft_id, DraftInput(revision=1, content={"name": "침범"}), db, stranger)
    assert denied.value.status_code == 404
    await db.rollback()
    with pytest.raises(HTTPException) as conflict:
        await save_draft(draft_id, DraftInput(revision=0, content={"name": "오래된 창"}), db, actor)
    assert conflict.value.status_code == 409
    await db.rollback()
    assert (await list_drafts(db, actor))["drafts"][0]["content"] == {"name": "작성 중"}


async def test_publish_retry_creates_one_owned_event_and_strangers_cannot_publish_or_edit(integration_db_session):
    db = integration_db_session
    owner = await Admin.get_or_create_organizer(db, "owner@example.invalid")
    other = await Admin.get_or_create_organizer(db, "other@example.invalid")
    actor = SimpleNamespace(id=owner.id, role=owner.role)
    stranger = SimpleNamespace(id=other.id, role=other.role)
    draft_id = uuid4()
    await save_draft(draft_id, DraftInput(revision=0, content={"name": "작성 중"}), db, actor)
    with pytest.raises(HTTPException) as denied:
        await publish_draft(draft_id, event_input(), db, stranger)
    assert denied.value.status_code == 404
    await db.rollback()
    factory = async_sessionmaker(db.bind, expire_on_commit=False)
    async def publish():
        async with factory() as session:
            return await publish_draft(draft_id, event_input(), session, actor)
    results = await asyncio.gather(publish(), publish())
    assert results[0] == results[1]
    event_id = results[0]["event_id"]
    assert await db.scalar(select(func.count()).select_from(Event)) == 1
    event = await db.get(Event, event_id)
    assert event.admin_id == actor.id and event.game_mode.value == "team" and event.team_size == 4
    assert (await list_drafts(db, actor))["drafts"] == []
    assert not await can_edit_event(db, stranger, event)
    with pytest.raises(HTTPException) as denied:
        await update_admin_event(event_id, event_input(), db, stranger)
    assert denied.value.status_code == 403
    await db.rollback()
    with pytest.raises(HTTPException) as conflict:
        await save_draft(draft_id, DraftInput(revision=1, content={"name": "개설 후 변경"}), db, actor)
    assert conflict.value.status_code == 409
    await db.rollback()
    assert (await db.get(EventDraft, str(draft_id))).published_event_id == event_id
