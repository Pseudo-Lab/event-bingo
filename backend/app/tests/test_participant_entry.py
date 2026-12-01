import asyncio
from datetime import datetime, timedelta
from unittest.mock import AsyncMock
from zoneinfo import ZoneInfo

import pytest
from fastapi import HTTPException

from api.bingo.bingo_boards.services import BaseBingoBoard, CreateBingoBoard
from api.play.routes import join_event
from models.bingo.bingo_boards import BingoBoards
from models.event import Event


def scheduled_event(restricted=True, *, started=False, naive=False):
    now = datetime.now(ZoneInfo("Asia/Seoul"))
    start = now + timedelta(hours=-1 if started else 1)
    end = now + timedelta(hours=2)
    return Event(id=7, restrict_before_start=restricted,
                 start_time=start.replace(tzinfo=None) if naive else start,
                 end_time=end.replace(tzinfo=None) if naive else end)


@pytest.mark.parametrize("restricted,started,naive", [
    (True, False, False), (True, False, True), (True, True, False),
    (False, False, False), (False, False, True),
])
def test_entry_policy_preserves_rehearsal_and_timezone_handling(restricted, started, naive):
    event = scheduled_event(restricted, started=started, naive=naive)
    if restricted and not started:
        with pytest.raises(ValueError, match="행사 시작 전"):
            event.ensure_participant_entry_allowed()
    else:
        event.ensure_participant_entry_allowed()


def test_board_creation_blocks_before_any_write_but_reads_remain_available(monkeypatch):
    event = scheduled_event()
    monkeypatch.setattr(Event, "get_by_slug", AsyncMock(return_value=event))
    create = AsyncMock()
    monkeypatch.setattr(BingoBoards, "create", create)
    db = AsyncMock()
    response = asyncio.run(CreateBingoBoard(db).execute(1, {}, "scheduled"))
    assert response.ok is False
    assert "행사 시작 전" in response.message
    create.assert_not_awaited()
    db.rollback.assert_awaited_once()
    assert asyncio.run(BaseBingoBoard(db).resolve_event_id("scheduled")) == 7


def test_rehearsal_resolves_for_creation(monkeypatch):
    monkeypatch.setattr(Event, "get_by_slug", AsyncMock(return_value=scheduled_event(False)))
    assert asyncio.run(BaseBingoBoard(AsyncMock()).resolve_event_id("rehearsal", for_creation=True)) == 7


def test_join_blocks_before_attendee_or_team_writes(monkeypatch):
    monkeypatch.setattr(Event, "get_by_slug", AsyncMock(return_value=scheduled_event()))
    db = AsyncMock()
    with pytest.raises(HTTPException) as error:
        asyncio.run(join_event("scheduled", object(), db))
    assert error.value.status_code == 403
    db.execute.assert_not_awaited()
    db.add.assert_not_called()
