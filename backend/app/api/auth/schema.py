from enum import IntEnum
from core.base_schema import BaseSchema
from pydantic import BaseModel, Field
from typing import Optional


class BingoUser(BaseSchema):
    account_id: Optional[int] = None
    is_new_user: bool = False
    user_id: Optional[int] = Field(title="빙고 유저 ID", default=None)
    user_name: Optional[str] = Field(title="빙고 유저 이름", default=None)
    login_id: Optional[str] = Field(title="빙고 로그인 코드", default=None)
    user_email: Optional[str] = Field(title="레거시 로그인 식별자", default=None)
    umoh_id: Optional[int] = Field(title="우모 ID", default=None)


class BingoRegisterRequest(BaseModel):
    username: Optional[str] = Field(default=None, max_length=100, description="표시 이름")
    password: str = Field(..., min_length=4, max_length=100, description="로그인 비밀번호")
    event_slug: Optional[str] = Field(default=None, min_length=1, max_length=100, description="이벤트 slug")
    user_email: Optional[str] = Field(default=None, min_length=3, max_length=100, description="Google 계정 이메일")


class BingoGoogleLoginRequest(BaseModel):
    event_slug: Optional[str] = Field(default=None, min_length=1, max_length=100)
    legacy_login_id: Optional[str] = Field(default=None, min_length=1, max_length=32)
    legacy_password: Optional[str] = Field(default=None, min_length=4, max_length=100)


class BingoLoginRequest(BaseModel):
    login_id: str = Field(..., min_length=1, max_length=32, description="로그인 코드")
    password: str = Field(..., min_length=4, max_length=100, description="로그인 비밀번호")
    event_slug: Optional[str] = Field(default=None, min_length=1, max_length=100, description="이벤트 slug")
    user_email: Optional[str] = Field(default=None, min_length=3, max_length=100, description="Google 계정 이메일")


class BingoParticipantItem(BaseSchema):
    ok: bool = Field(default=True, description="성공유무")
    message: str = Field(default="", description="성공 실패 메시지")
    user_id: Optional[int] = Field(title="유저 ID", default=None)
    display_name: Optional[str] = Field(title="빙고 표시 이름", default=None)


class BingoParticipantSearchResult(BaseSchema):
    participants: list[BingoParticipantItem] = Field(default_factory=list, title="검색 결과 참가자 목록")


class BingoUpdateDisplayNameRequest(BaseModel):
    user_id: int = Field(..., description="유저 ID")
    event_slug: str = Field(..., min_length=1, max_length=100, description="이벤트 slug")
    display_name: str = Field(..., min_length=1, max_length=100, description="변경할 빙고 표시 이름")


class LoginState(IntEnum):
    none = -1
    sign_in = 0
    sign_up = 1


class LoginType:
    discord = 0
    google = 1
    github = 2
    kakao = 3


class LoginToken(BaseSchema):
    login_type: Optional[LoginState] = Field(description="Social 로그인 종류")
    code: Optional[str] = Field(description="각 Social 로그인이 발급해주는 accept token")


class LoginResponse(BaseSchema):
    """
    Response 모델의 인자는 Optional로 처리. 실패한 경우 빈 상태로 반환할 수 있기때문
    """

    login_state: Optional[LoginState] = Field(description="로그인 상태 - 회원가입 필요 상태 또는 로그인 가능 상태")
    access_token: Optional[str] = Field(description="Bearer Access Token")
    refresh_token: Optional[str] = Field(description="Refresh Token")


class LoginUrl(BaseSchema):
    url: Optional[str] = Field(description="로그인을 위한 페이지를 보여주는 URL")
