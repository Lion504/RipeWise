"""Reviewed produce guidance endpoints (docs/API.md)."""

import sqlite3

from fastapi import APIRouter, Depends, Path

from app.db import get_latest_guide
from app.dependencies import get_db
from app.errors import NotFoundError
from app.schemas import Guide

router = APIRouter(prefix="/api/v1/guides", tags=["Guides"])

# Map supported produce to their internal guide keys
PRODUCE_GUIDE_MAP: dict[str, str] = {
    "banana": "banana-selection",
}


@router.get(
    "/{produce}",
    response_model=Guide,
    summary="Get reviewed produce guidance",
    responses={
        200: {"description": "Latest reviewed guidance object."},
        404: {"description": "Produce or guide not found."},
    },
)
def get_guide(
    produce: str = Path(
        ...,
        description="Target produce, e.g. 'banana'.",
        min_length=1,
        max_length=32,
        pattern=r"^[a-z]+$",
    ),
    conn: sqlite3.Connection = Depends(get_db),
) -> Guide:
    """Return the latest version of reviewed selection guidance for a supported produce."""
    guide_key = PRODUCE_GUIDE_MAP.get(produce)
    if guide_key is None:
        raise NotFoundError(f"Produce '{produce}' is not supported.")

    guide = get_latest_guide(conn, guide_key)
    if guide is None:
        raise NotFoundError(
            f"Reviewed guidance for '{produce}' is not currently available."
        )

    return guide
