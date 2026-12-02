from fastapi import HTTPException
from starlette.concurrency import run_in_threadpool
from sqlalchemy import select

from api.auth.schema import BingoUser as BingoUserResponse
from api.auth.services.bingo_login import BaseBingoUser
from models.service_account import ServiceAccount
from models.user import BingoUser


async def google_participant_login(session, identity, data):
    account = await ServiceAccount.for_google_identity(session, identity["sub"])
    user = await session.scalar(select(BingoUser).where(BingoUser.account_id == account.id))
    if user is None:
        # Older server-authenticated participant records already carry a subject.
        candidates = (await session.scalars(select(BingoUser).where(
            BingoUser.provider_id == identity["sub"],
            BingoUser.auth_provider.in_(("supabase", "google")),
        ).with_for_update())).all()
        if len(candidates) > 1 or (candidates and candidates[0].account_id not in (None, account.id)):
            raise HTTPException(status_code=409, detail="기존 계정 연결이 중복됩니다. 기록 확인이 필요합니다.")
        if candidates:
            user = candidates[0]
            user.account_id = account.id
    has_legacy_proof = data.legacy_login_id is not None or data.legacy_password is not None
    if has_legacy_proof:
        if not data.legacy_login_id or not data.legacy_password:
            raise HTTPException(status_code=422, detail="기존 로그인 코드와 비밀번호를 함께 입력해주세요.")
        legacy = await session.scalar(select(BingoUser).where(
            BingoUser.login_id == data.legacy_login_id.strip().upper()).with_for_update())
        try:
            owns_legacy = legacy is not None and bool(legacy.password_hash) and await run_in_threadpool(BingoUser.verify_password,
                data.legacy_password, legacy.password_hash)
        except ValueError:
            owns_legacy = False
        if not owns_legacy:
            raise HTTPException(status_code=409, detail="기존 빙고 계정 연결을 확인하지 못했습니다. 로그인 정보를 확인해주세요.")
        if legacy.provider_id and legacy.auth_provider in ("supabase", "google") and legacy.provider_id != identity["sub"]:
            raise HTTPException(status_code=409, detail="이미 다른 Google 계정에 연결된 빙고 계정입니다.")
        if legacy.account_id not in (None, account.id) or (user is not None and user.user_id != legacy.user_id):
            raise HTTPException(status_code=409, detail="이미 연결된 계정과 충돌합니다. 기존 기록은 변경하지 않았습니다.")
        user = legacy
        user.account_id = account.id

    is_new_user = user is None
    if user is None:
        user = BingoUser(
            account_id=account.id,
            user_name=None,
            user_email=identity["email"],
            login_id=await BingoUser._generate_login_id(session),
            auth_provider="google",
            provider_id=identity["sub"],
        )
        session.add(user)
    # Keep user_id, all board/history references and event-specific names intact.
    user.auth_provider = "google"
    user.provider_id = identity["sub"]
    user.user_email = identity["email"]
    await session.flush()
    if data.event_slug:
        from models.event import Event, EventPublishState
        event = await Event.get_by_slug(session, data.event_slug.strip().lower())
        if event is None or event.publish_state != EventPublishState.PUBLISHED:
            raise HTTPException(status_code=404, detail="이벤트를 찾을 수 없습니다.")
        try:
            event.ensure_participant_entry_allowed()
        except ValueError as error:
            raise HTTPException(status_code=403, detail=str(error)) from error
    await BaseBingoUser(session).ensure_event_attendee(user.user_id, data.event_slug)
    await session.commit()
    return BingoUserResponse(
        ok=True, message="Google 계정으로 연결되었습니다.",
        account_id=account.id, is_new_user=is_new_user,
        user_id=user.user_id, login_id=user.login_id,
        user_name=user.user_name, user_email=user.user_email,
    )
