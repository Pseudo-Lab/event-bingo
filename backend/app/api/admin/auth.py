import logging

import httpx
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select, update

from core.db import AsyncSessionDepends
from core.security import SUPABASE_KEY, SUPABASE_URL, decode_supabase_token
from models.admin import Admin
from models.service_account import ServiceAccount

logger = logging.getLogger(__name__)

bearer_scheme = HTTPBearer(auto_error=False)



async def _fetch_supabase_user_payload(token: str) -> dict | None:
    """Supabase Auth에서 현재 계정과 Google 이메일 확인 상태를 검증합니다."""
    if not SUPABASE_URL or not SUPABASE_KEY:
        return None

    try:
        async with httpx.AsyncClient() as client:
            response = await client.get(
                f"{SUPABASE_URL.rstrip('/')}/auth/v1/user",
                headers={
                    "apikey": SUPABASE_KEY,
                    "Authorization": f"Bearer {token}",
                },
                timeout=5,
            )

        if response.status_code >= 400:
            logger.debug("Supabase Auth user lookup failed: %s", response.status_code)
            return None

        user = response.json()
    except Exception as error:
        logger.debug("Supabase Auth user lookup failed: %s", error)
        return None

    if not isinstance(user, dict):
        return None

    user_id = user.get("id")
    email = user.get("email")
    if not user_id or not email:
        return None

    return {
        "sub": user_id,
        "email": email,
        "google_verified": bool(user.get("email_confirmed_at"))
        and (user.get("app_metadata") or {}).get("provider") == "google",
    }


async def verified_google_identity(token: str):
    """Resolve identity through the configured Auth server, not client metadata."""
    payload = decode_supabase_token(token)
    verified_user = None
    if payload is None:
        verified_user = await _fetch_supabase_user_payload(token)
        payload = verified_user

    if payload is None:
        return None

    email = payload.get("email")
    supabase_id = payload.get("sub")
    if not email or not supabase_id:
        return None

    # Invited accounts also require a confirmed Google identity; an email match
    # alone must never confer event access. Query current roles for each request.
    verified_user = verified_user or await _fetch_supabase_user_payload(token)
    if (
        not verified_user
        or not verified_user.get("google_verified")
        or verified_user.get("sub") != supabase_id
        or verified_user.get("email", "").strip().lower() != email.strip().lower()
    ):
        return None
    return {**verified_user, "email": email.strip().lower()}


async def authenticate_google_identity(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
):
    identity = None
    if credentials is not None and credentials.scheme.lower() == "bearer":
        identity = await verified_google_identity(credentials.credentials)
    if identity is None:
        raise HTTPException(status_code=401, detail="Google 로그인이 필요합니다.",
                            headers={"WWW-Authenticate": "Bearer"})
    return identity


async def _try_supabase_admin_auth(db, token: str):
    identity = await verified_google_identity(token)
    if identity is None:
        return None
    account = await ServiceAccount.for_google_identity(db, identity["sub"])
    admin = await db.scalar(select(Admin).where(Admin.account_id == account.id))
    if admin is not None:
        return admin
    email = identity["email"]
    admin = await Admin.get_by_email(db, email)
    if admin is None:
        # Concurrent first requests may enrol the same identity; preserve the
        # existing row (including its role) rather than updating on conflict.
        admin = await Admin.get_or_create_organizer(db, email)
    # An email invitation can claim an unlinked profile, never another identity's.
    await db.execute(update(Admin).where(
        Admin.id == admin.id, Admin.account_id.is_(None)
    ).values(account_id=account.id))
    await db.refresh(admin)
    if admin.account_id != account.id:
        raise HTTPException(status_code=409, detail="이미 다른 Google 계정에 연결된 행사 관리 계정입니다.")
    return admin


async def authenticate_admin_session(
    db: AsyncSessionDepends,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> Admin:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="관리자 인증이 필요합니다.",
        )

    token = credentials.credentials

    # Supabase JWT 시도 (email → Admin 테이블 매핑)
    admin = await _try_supabase_admin_auth(db, token)
    if admin:
        return admin

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="관리자 인증이 만료되었거나 유효하지 않습니다.",
    )


def require_admin_role(admin: Admin) -> Admin:
    if admin.role.value != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="관리자 권한이 필요합니다.",
        )

    return admin
