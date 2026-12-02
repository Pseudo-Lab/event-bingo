from fastapi import APIRouter, Depends, Query
from core.db import AsyncSessionDepends
from core.dependencies import get_optional_supabase_identity
from models.bingo import BingoBoards
from models.event_attendee import EventAttendee
from models.event import Event
from api.auth.schema import (
    LoginToken,
    LoginResponse,
    BingoUser,
    BingoParticipantSearchResult,
    BingoParticipantItem,
    BingoUpdateDisplayNameRequest,
    LoginType,
    LoginUrl,
    BingoRegisterRequest,
    BingoLoginRequest,
)
from api.auth.services.bingo_login import (
    LoginBingoUser,
    RegisterBingoUser,
)
from api.admin.auth import authenticate_google_identity, bearer_scheme
from fastapi.security import HTTPAuthorizationCredentials
from api.auth.participant_auth import authorize_participant
from api.auth.schema import BingoGoogleLoginRequest
from api.auth.services.google_login import google_participant_login

auth_router = APIRouter(prefix="/auth")


@auth_router.post("/bingo/google", response_model=BingoUser, description="공통 Google 계정으로 빙고 참가")
async def bingo_google_login(
    data: BingoGoogleLoginRequest,
    session: AsyncSessionDepends,
    identity: dict = Depends(authenticate_google_identity),
):
    return await google_participant_login(session, identity, data)


def resolve_participant_search_name(board: BingoBoards | None, user: BingoUser) -> str:
    board_display_name = ((board.display_name or "").strip() if board else "")
    if board_display_name:
        return board_display_name

    user_name = (user.user_name or "").strip()
    if user_name:
        return user_name

    return f"참가자 {user.user_id}"


@auth_router.post("/bingo/register", response_model=BingoUser, description="빙고 회원가입 API")
async def bingo_register(
    data: BingoRegisterRequest,
    register_bingo_user: RegisterBingoUser = Depends(RegisterBingoUser),
    supabase_identity: dict[str, str] | None = Depends(get_optional_supabase_identity),
):
    verified_email = supabase_identity["email"] if supabase_identity else data.user_email
    provider_id = supabase_identity["provider_id"] if supabase_identity else None
    res = await register_bingo_user.execute(
        data.username,
        data.password,
        data.event_slug,
        verified_email,
        provider_id,
    )
    return res


@auth_router.post("/bingo/login", response_model=BingoUser, description="빙고 로그인 API")
async def bingo_login(
    data: BingoLoginRequest,
    login_bingo_user: LoginBingoUser = Depends(LoginBingoUser),
    supabase_identity: dict[str, str] | None = Depends(get_optional_supabase_identity),
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
):
    verified_email = supabase_identity["email"] if supabase_identity else data.user_email
    provider_id = supabase_identity["provider_id"] if supabase_identity else None
    res = await login_bingo_user.execute(
        data.login_id,
        data.password,
        data.event_slug,
        verified_email,
        provider_id,
        credentials=credentials,
    )
    return res


@auth_router.get("/bingo/search", response_model=BingoParticipantSearchResult, description="빙고 참가자 이름 검색 API")
async def bingo_search_participants(
    q: str = Query(..., min_length=2, max_length=100, description="검색할 이름"),
    event_slug: str = Query(..., min_length=1, max_length=100, description="이벤트 slug"),
    exclude_user_id: int | None = Query(None, ge=1, description="검색 결과에서 제외할 유저 ID"),
    session: AsyncSessionDepends = None,
):
    event = await Event.get_by_slug(session, event_slug)
    if not event:
        return BingoParticipantSearchResult(ok=False, message="이벤트를 찾을 수 없습니다.", participants=[])

    participants = await EventAttendee.search_participants(
        session,
        event.id,
        q,
        exclude_user_id=exclude_user_id,
    )
    return BingoParticipantSearchResult(
        ok=True,
        message=f"{len(participants)}명의 참가자를 찾았습니다.",
        participants=[
            BingoParticipantItem(
                ok=True,
                message="",
                user_id=user.user_id,
                display_name=resolve_participant_search_name(board, user),
            )
            for _, user, board in participants
            if board is not None
        ],
    )


@auth_router.put("/bingo/display-name", response_model=BingoParticipantItem, description="빙고 표시 이름 변경 API")
async def bingo_update_display_name(
    data: BingoUpdateDisplayNameRequest,
    session: AsyncSessionDepends = None,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
):
    await authorize_participant(session, data.user_id, credentials)
    event = await Event.get_by_slug(session, data.event_slug)
    if not event:
        return BingoParticipantItem(ok=False, message="이벤트를 찾을 수 없습니다.")

    try:
        board = await BingoBoards.update_display_name(session, data.user_id, event.id, data.display_name.strip())
        return BingoParticipantItem(
            user_id=board.user_id,
            display_name=board.display_name or "",
            ok=True,
            message="이름이 변경되었습니다.",
        )
    except ValueError as e:
        return BingoParticipantItem(ok=False, message=str(e))
