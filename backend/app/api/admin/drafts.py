"""Owner-only drafts; publication is atomic and idempotent per draft."""
import json
from datetime import datetime, timezone
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from core.db import AsyncSessionDepends
from models.admin import Admin
from models.event import Event, GameMode, EventPublishState
from models.event_draft import EventDraft
from .auth import authenticate_admin_session
from .schema import AdminEventUpsertRequest
from .console_services import normalize_event_keywords, validate_event_schedule

router = APIRouter(prefix="/drafts")


class DraftInput(BaseModel):
    revision: int = Field(ge=0)
    content: dict

    @field_validator("content")
    @classmethod
    def bounded_content(cls, value):
        if len(json.dumps(value).encode()) > 64000:
            raise ValueError("초안은 64KB 이하여야 합니다.")
        return value


def serialize(draft):
    return {"id": draft.id, "content": draft.content, "revision": draft.revision,
            "published_event_id": draft.published_event_id, "updated_at": draft.updated_at.isoformat()}


async def owned_draft(db, draft_id, actor):
    draft = (await db.execute(select(EventDraft).where(EventDraft.id == str(draft_id), EventDraft.admin_id == actor.id).with_for_update())).scalar_one_or_none()
    if draft is None:
        raise HTTPException(404, "초안을 찾을 수 없습니다.")
    return draft


@router.get("")
async def list_drafts(db: AsyncSessionDepends, actor: Admin = Depends(authenticate_admin_session)):
    drafts = (await db.execute(select(EventDraft).where(EventDraft.admin_id == actor.id, EventDraft.published_event_id.is_(None)).order_by(EventDraft.updated_at.desc()))).scalars().all()
    return {"drafts": [serialize(draft) for draft in drafts]}


@router.put("/{draft_id}")
async def save_draft(draft_id: UUID, payload: DraftInput, db: AsyncSessionDepends, actor: Admin = Depends(authenticate_admin_session)):
    if payload.revision == 0:
        await db.execute(insert(EventDraft).values(id=str(draft_id), admin_id=actor.id, content={}, revision=0, updated_at=datetime.now(timezone.utc)).on_conflict_do_nothing(index_elements=[EventDraft.id]))
    draft = await owned_draft(db, draft_id, actor)
    if draft.revision != payload.revision or draft.published_event_id is not None:
        raise HTTPException(409, "다른 창에서 저장되었거나 이미 개설된 초안입니다. 내 행사에서 다시 열어주세요.")
    draft.content = payload.content
    draft.revision += 1
    draft.updated_at = datetime.now(timezone.utc)
    await db.commit()
    return serialize(draft)


@router.post("/{draft_id}/publish")
async def publish_draft(draft_id: UUID, payload: AdminEventUpsertRequest, db: AsyncSessionDepends, actor: Admin = Depends(authenticate_admin_session)):
    draft = await owned_draft(db, draft_id, actor)
    if draft.published_event_id:
        return {"event_id": draft.published_event_id}
    try:
        validate_event_schedule(payload.start_at, payload.end_at)
        if not all([payload.name.strip(), payload.location.strip(), payload.event_team.strip()]) or "@" not in payload.admin_email:
            raise ValueError("행사 기본 정보와 문의 이메일을 확인해주세요.")
        keywords = normalize_event_keywords(payload.keywords, payload.board_size, english_support_enabled=payload.english_support_enabled, keyword_translations=payload.keyword_translations)
    except ValueError as error:
        raise HTTPException(400, str(error)) from error
    event = Event(name=payload.name.strip(), slug=str(draft_id).replace("-", ""), location=payload.location.strip(),
        event_team=payload.event_team.strip(), start_time=payload.start_at, end_time=payload.end_at,
        admin_id=actor.id, admin_email=payload.admin_email.strip().lower(), bingo_size=payload.board_size,
        success_condition=payload.bingo_mission_count, expected_attendee_count=payload.expected_attendee_count,
        restrict_before_start=payload.restrict_before_start, english_support_enabled=payload.english_support_enabled,
        keywords=keywords, game_mode=GameMode(payload.game_mode), team_size=payload.team_size,
        publish_state=EventPublishState.PUBLISHED, first_published_at=datetime.now(timezone.utc))
    db.add(event)
    await db.flush()
    draft.published_event_id = event.id
    await db.commit()
    return {"event_id": event.id}
