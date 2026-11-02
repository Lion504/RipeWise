"""Health check endpoint."""

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.config import Settings, get_settings

router = APIRouter(tags=["Health"])


class HealthResponse(BaseModel):
    status: str
    model_mode: str


@router.get("/health", response_model=HealthResponse)
def get_health(settings: Settings = Depends(get_settings)) -> HealthResponse:
    """Return backend availability and current model mode (docs/API.md)."""
    return HealthResponse(
        status="ok",
        model_mode=settings.model_mode,
    )
