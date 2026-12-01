"""
공용 Depends 모음
"""
from typing import Annotated
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials, HTTPBasic, HTTPBasicCredentials
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from core.db import db
from core.security import decode_supabase_token
import os


AsyncSessionDepends = Annotated[AsyncSession, Depends(db.get_session)]


# Swagger/Admin Auth
SWAGGER_USERNAME = os.environ.get("SWAGGER_USERNAME")
SWAGGER_PASSWORD = os.environ.get("SWAGGER_PASSWORD")

security = HTTPBasic()

def authenticate_user(credentials: Annotated[HTTPBasicCredentials, Depends(security)]):
    if not SWAGGER_USERNAME or not SWAGGER_PASSWORD:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Swagger credentials are not configured",
        )
    if credentials.username != SWAGGER_USERNAME or credentials.password != SWAGGER_PASSWORD:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect credentials",
            headers={"WWW-Authenticate": "Basic"},
        )


# ---------------------
# User Dependencies (Supabase JWT → BingoUser 매칭/자동생성)
# ---------------------
bearer_scheme = HTTPBearer(auto_error=False)
optional_bearer_scheme = HTTPBearer(auto_error=False)


async def get_optional_supabase_identity(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(optional_bearer_scheme)],
) -> dict[str, str] | None:
    if credentials is None:
        return None

    payload = decode_supabase_token(credentials.credentials)
    if payload is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="토큰이 유효하지 않습니다",
            headers={"WWW-Authenticate": "Bearer"},
        )

    subject = payload.get("sub")
    email = payload.get("email")
    if not isinstance(subject, str) or not subject or not isinstance(email, str) or not email:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="토큰 페이로드가 올바르지 않습니다",
        )

    return {"provider_id": subject, "email": email}


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    session: AsyncSessionDepends
):
    """Use the same verified account resolver as participant and organizer login."""
    from api.admin.auth import authenticate_google_identity
    from api.auth.schema import BingoGoogleLoginRequest
    from api.auth.services.google_login import google_participant_login
    from models.user import BingoUser

    identity = await authenticate_google_identity(credentials)
    result = await google_participant_login(session, identity, BingoGoogleLoginRequest())
    return await session.get(BingoUser, result.user_id)
