"""Nutrition reference facts endpoint (docs/API.md)."""

import sqlite3

from fastapi import APIRouter, Depends, Path

from app.dependencies import get_db
from app.services.nutrition import NutritionFactsResponse, get_nutrition_facts

router = APIRouter(prefix="/api/v1/facts", tags=["Facts"])


@router.get(
    "/{produce}",
    response_model=NutritionFactsResponse,
    summary="Get item nutrition facts",
    responses={
        200: {
            "description": "Nutrition card reference with status (live, cached, stale, unavailable)."
        },
        404: {"description": "Unsupported item."},
    },
)
async def get_facts(
    produce: str = Path(
        ...,
        description="Target item name, e.g. 'banana', 'apple', or 'tomato'.",
        min_length=1,
        max_length=32,
        pattern=r"^[a-z]+$",
    ),
    conn: sqlite3.Connection = Depends(get_db),
) -> NutritionFactsResponse:
    """Retrieve 100g reference nutrition facts from Fruityvice or local cache."""
    return await get_nutrition_facts(conn, produce)
