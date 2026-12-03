"""Recipe suggestions shown after a scan (RAG over data/recipes/)."""

from fastapi import APIRouter, Depends, Query

from app.config import Settings, get_settings
from app.schemas import Produce, Ripeness
from app.services.recipes import suggest_recipes

router = APIRouter(prefix="/api/v1/recipes", tags=["Recipes"])


@router.get(
    "",
    summary="Recipe suggestions for a scanned item and ripeness stage",
    responses={200: {"description": "Matching recipes and a short suggestion."}},
)
async def get_recipe_suggestions(
    produce: Produce = Query(description="Scanned item: banana, apple or tomato"),
    stage: Ripeness = Query(description="Ripeness stage from the scan"),
    notes: str | None = Query(
        default=None,
        max_length=500,
        description="Optional scan observations (e.g. 'brown spots, very soft') "
        "used to rank recipes when there are many.",
    ),
    limit: int = Query(default=3, ge=1, le=10),
    settings: Settings = Depends(get_settings),
) -> dict:
    """Retrieve recipes for the scan result and add a short suggestion.

    The suggestion is written by the model from the retrieved recipes only
    (a template in mock mode or if the model is unavailable).
    """
    return await suggest_recipes(settings, produce, stage, notes, limit)
