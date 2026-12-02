from sqlalchemy import Integer, String, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Mapped, mapped_column

from models.base import Base


class ServiceAccount(Base):
    __tablename__ = "service_accounts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    supabase_user_id: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)

    @classmethod
    async def for_google_identity(cls, session, subject: str):
        # The unique identity and row lock serialize first-login/link requests.
        await session.execute(insert(cls).values(supabase_user_id=subject).on_conflict_do_nothing(
            index_elements=[cls.supabase_user_id]))
        return await session.scalar(select(cls).where(
            cls.supabase_user_id == subject).with_for_update())
