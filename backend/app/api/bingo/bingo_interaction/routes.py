from fastapi import APIRouter, Depends, Path, Query
from fastapi.security import HTTPAuthorizationCredentials
from core.db import AsyncSessionDepends
from api.admin.auth import bearer_scheme
from api.auth.participant_auth import authorize_participant
from models.user import BingoUser

from .schema import BingoInteractionRequest, BingoInteractionResponse, BingoInteractionListResponse
from .services import CreateBingoInteraction, GetUserLatestInteraction, GetUserAllInteractions


bingo_interaction_router = APIRouter(prefix="/bingo/interactions", tags=["bingo"])


@bingo_interaction_router.post("", response_model=BingoInteractionResponse)
async def create_bingo_interaction(
    data: BingoInteractionRequest,
    session: AsyncSessionDepends,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    bingo_interaction: CreateBingoInteraction = Depends(CreateBingoInteraction),
):
    receiver = await session.get(BingoUser, data.receive_user_id)
    await authorize_participant(session, data.send_user_id, credentials,
                                require_linked=receiver is not None and receiver.account_id is not None)
    return await bingo_interaction.execute(**data.model_dump())


@bingo_interaction_router.get("/{user_id}")
async def get_user_latest_interaction(
    session: AsyncSessionDepends,
    user_id: int = Path(..., title="유저 아이디"),
    limit: int = Query(..., title="최대 조회 개수"),
    event_slug: str | None = Query(None, title="이벤트 slug"),
    bingo_interaction: GetUserLatestInteraction = Depends(GetUserLatestInteraction),
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
):
    await authorize_participant(session, user_id, credentials)
    return await bingo_interaction.execute(user_id=user_id, limit=limit, event_slug=event_slug)


@bingo_interaction_router.get("/{user_id}/all", response_model=BingoInteractionListResponse)
async def get_user_all_interactions(
    session: AsyncSessionDepends,
    user_id: int = Path(..., title="유저 아이디"),
    event_slug: str | None = Query(None, title="이벤트 slug"),
    bingo_interaction: GetUserAllInteractions = Depends(GetUserAllInteractions),
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
):
    await authorize_participant(session, user_id, credentials)
    return await bingo_interaction.execute(
        user_id=user_id,
        event_slug=event_slug,
    )
