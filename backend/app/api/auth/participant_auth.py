from fastapi import HTTPException

from api.admin.auth import verified_google_identity
from models.service_account import ServiceAccount
from models.user import BingoUser


async def authorize_participant(session, user_id: int, credentials, *, require_linked=False):
    """Linked profiles require their Google owner; legacy records stay compatible."""
    user = await session.get(BingoUser, user_id)
    if user is None or user.account_id is None:
        if require_linked:
            raise HTTPException(status_code=403, detail="Google 계정 연결 후 키워드를 교환해주세요.")
        return
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Google 로그인이 필요합니다.",
                            headers={"WWW-Authenticate": "Bearer"})
    identity = await verified_google_identity(credentials.credentials)
    if identity is None:
        raise HTTPException(status_code=401, detail="Google 로그인이 만료되었습니다.")
    account = await session.get(ServiceAccount, user.account_id)
    if account is None or account.supabase_user_id != identity["sub"]:
        raise HTTPException(status_code=403, detail="다른 참가자의 계정에 접근할 수 없습니다.")
