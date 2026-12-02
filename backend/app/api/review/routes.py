from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from core.db import AsyncSessionDepends
from api.admin.auth import bearer_scheme
from api.auth.participant_auth import authorize_participant
from .schema import ReviewCreate, ReviewResponse
from .services import CreateReview

review_router = APIRouter(prefix="/reviews", tags=["reviews"])

@review_router.post("/{user_id}")
async def create_review(
    user_id: int,
    review_data: ReviewCreate,
    session: AsyncSessionDepends,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    create_review_service: CreateReview = Depends(CreateReview)
):
    await authorize_participant(session, user_id, credentials)
    try:
        await create_review_service.execute(user_id=user_id, review_data=review_data)
        return ReviewResponse(ok=True, message="리뷰가 저장되었습니다.", user_id=user_id, rating=review_data.rating, review=review_data.review)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
