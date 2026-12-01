from fastapi import APIRouter, Depends, Path, Query
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from core.db import AsyncSessionDepends
from api.admin.auth import bearer_scheme
from api.auth.participant_auth import authorize_participant

from .schema import (
    BingoBoardRequest,
    BingoBoardResponse,
    BingoStateResponse,
    UpdateBingoCountResponse,
    UpdateBingoStatusResponseByQRScan,
    GetUserBingoEventUser,
)
from .services import (
    CreateBingoBoard,
    GetBingoBoardByUserId,
    GetBingoStateByUserId,
    UpdateBingoBoardByUserId,
    UpdateBingoCount,
    GetBingoEventUser,
    UpdateBingoStatusByQRScan,
)


bingo_boards_router = APIRouter(prefix="/bingo/boards", tags=["bingo"])


@bingo_boards_router.post("", response_model=BingoBoardResponse)
async def create_board(
    data: BingoBoardRequest,
    session: AsyncSessionDepends,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    bingo_boards: CreateBingoBoard = Depends(CreateBingoBoard),
):
    await authorize_participant(session, data.user_id, credentials)
    return await bingo_boards.execute(**data.model_dump())


@bingo_boards_router.get("/{user_id}", response_model=BingoBoardResponse)
async def get_board_by_user_id(
    session: AsyncSessionDepends,
    user_id: int = Path(..., title="유저 ID", ge=1),
    event_slug: str | None = Query(None, title="이벤트 slug"),
    bingo_boards: GetBingoBoardByUserId = Depends(GetBingoBoardByUserId),
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
):
    await authorize_participant(session, user_id, credentials)
    return await bingo_boards.execute(user_id, event_slug)


@bingo_boards_router.get("/state/{user_id}", response_model=BingoStateResponse)
async def get_bingo_state_by_user_id(
    session: AsyncSessionDepends,
    user_id: int = Path(..., title="유저 ID", ge=1),
    event_slug: str = Query(..., title="이벤트 slug", min_length=1),
    bingo_boards: GetBingoStateByUserId = Depends(GetBingoStateByUserId),
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
):
    await authorize_participant(session, user_id, credentials)
    return await bingo_boards.execute(user_id, event_slug)


@bingo_boards_router.put("/{user_id}", response_model=BingoBoardResponse)
async def update_board_by_user_id(
    data: BingoBoardRequest,
    session: AsyncSessionDepends,
    user_id: int = Path(..., ge=1),
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    bingo_boards: UpdateBingoBoardByUserId = Depends(UpdateBingoBoardByUserId),
):
    if data.user_id != user_id:
        raise HTTPException(status_code=422, detail="경로와 요청의 참가자 ID가 일치해야 합니다.")
    await authorize_participant(session, user_id, credentials)
    return await bingo_boards.execute(**data.model_dump())


@bingo_boards_router.put("/bingo_count/{user_id}", response_model=UpdateBingoCountResponse)
async def update_bingo_count(
    session: AsyncSessionDepends,
    user_id: int = Path(..., title="유저 ID", ge=0),
    bingo_boards: UpdateBingoCount = Depends(UpdateBingoCount),
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
):
    await authorize_participant(session, user_id, credentials)
    return await bingo_boards.execute(user_id)


@bingo_boards_router.get("/bingo_event_users/{bingo_count}", response_model=GetUserBingoEventUser)
async def get_bingo_event_users(
    bingo_count: int = Path(..., title="이벤트 조건 빙고 갯수", ge=0),
    bingo_boards: GetBingoEventUser = Depends(GetBingoEventUser),
):
    return await bingo_boards.execute(bingo_count)


@bingo_boards_router.patch("/update/{user_id}/{booth_id}", response_model=UpdateBingoStatusResponseByQRScan)
async def update_bingo_status_booth(
    session: AsyncSessionDepends,
    user_id: int = Path(..., title="요청 유저 ID", ge=0),
    booth_id: int = Path(..., title="요청 부스 ID", ge=0),
    bingo_boards: UpdateBingoStatusByQRScan = Depends(UpdateBingoStatusByQRScan),
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
):
    await authorize_participant(session, user_id, credentials)
    return await bingo_boards.execute(user_id, booth_id)
