"""Nutrition reference service integrating Fruityvice and SQLite cache-aside logic."""

import logging
import sqlite3
from datetime import UTC, datetime, timedelta
from typing import Literal, get_args

import httpx
from pydantic import BaseModel, model_validator

from app.db.connection import utc_timestamp
from app.db.facts import (
    FactsCacheEntry,
    FactsSource,
    Nutrients,
    get_cached_facts,
    upsert_cached_facts,
)
from app.errors import NotFoundError
from app.schemas import Produce

logger = logging.getLogger("ripewise.nutrition")

FRUITYVICE_BASE_URL = "https://www.fruityvice.com/api/fruit"
FRUITYVICE_BANANA_URL = f"{FRUITYVICE_BASE_URL}/banana"
CACHE_TTL_HOURS = 24
REQUEST_TIMEOUT_SECONDS = 5.0

FactsStatus = Literal["live", "cached", "stale", "unavailable"]


class NutritionFactsResponse(BaseModel):
    """Normalized nutrition response conforming to docs/API.md."""

    produce: Produce
    status: FactsStatus
    basis_g: Literal[100] = 100
    nutrients: Nutrients | None = None
    source: FactsSource
    fetched_at: str | None = None
    expires_at: str | None = None

    @model_validator(mode="after")
    def _validate_status_fields(self) -> "NutritionFactsResponse":
        if self.status == "unavailable":
            if (
                self.nutrients is not None
                or self.fetched_at is not None
                or self.expires_at is not None
            ):
                raise ValueError(
                    "unavailable status requires null nutrients, fetched_at, and expires_at"
                )
        else:
            if (
                self.nutrients is None
                or self.fetched_at is None
                or self.expires_at is None
            ):
                raise ValueError(
                    f"{self.status} status requires non-null nutrients and timestamps"
                )
        return self


async def get_nutrition_facts(
    conn: sqlite3.Connection,
    produce: str,
    *,
    client: httpx.AsyncClient | None = None,
    now: datetime | None = None,
) -> NutritionFactsResponse:
    """Retrieve nutrition facts using cache-aside strategy with 4 availability states.

    1. live: Provider lookup succeeded and cached (if the database is writable).
    2. cached: Stored cache entry has not expired.
    3. stale: Provider lookup failed; returned expired cache data.
    4. unavailable: Provider lookup failed; no cache data exists.
    """
    if produce not in get_args(Produce):
        raise NotFoundError(
            f"Produce '{produce}' is not supported for nutrition facts."
        )

    now_dt = now or datetime.now(UTC)
    now_str = utc_timestamp(now_dt)
    cached = get_cached_facts(conn, produce)

    # If cached entry exists and is not expired, return cached immediately
    if cached is not None and cached.expires_at > now_str:
        return NutritionFactsResponse(
            produce=cached.produce,
            status="cached",
            basis_g=100,
            nutrients=cached.nutrients,
            source=cached.source,
            fetched_at=cached.fetched_at,
            expires_at=cached.expires_at,
        )

    # Missing or expired: attempt refresh from Fruityvice
    fruit_url = f"{FRUITYVICE_BASE_URL}/{produce}"
    source = FactsSource(provider="fruityvice", url=fruit_url)
    try:
        if client is not None:
            res = await client.get(fruit_url)
        else:
            async with httpx.AsyncClient(
                timeout=REQUEST_TIMEOUT_SECONDS
            ) as default_client:
                res = await default_client.get(fruit_url)

        res.raise_for_status()
        raw = res.json()
        raw_nutritions = raw.get("nutritions", {})

        # Map provider fields strictly; missing required fields will raise ValueError
        nutrients = Nutrients(
            energy_kcal=raw_nutritions["calories"],
            fat_g=raw_nutritions["fat"],
            sugars_g=raw_nutritions["sugar"],
            carbohydrates_g=raw_nutritions["carbohydrates"],
            protein_g=raw_nutritions["protein"],
        )

        fetched_at = now_str
        expires_at = utc_timestamp(now_dt + timedelta(hours=CACHE_TTL_HOURS))

        new_entry = FactsCacheEntry(
            produce=produce,
            basis_g=100,
            nutrients=nutrients,
            source=source,
            fetched_at=fetched_at,
            expires_at=expires_at,
        )
        try:
            upsert_cached_facts(conn, new_entry)
        except sqlite3.Error as exc:
            # A read-only database (e.g. the MCP server) cannot store the copy;
            # the provider answered, so the live values are still returned.
            logger.warning("Could not cache nutrition facts for %s: %s", produce, exc)

        return NutritionFactsResponse(
            produce=produce,
            status="live",
            basis_g=100,
            nutrients=new_entry.nutrients,
            source=new_entry.source,
            fetched_at=new_entry.fetched_at,
            expires_at=new_entry.expires_at,
        )
    except Exception as exc:
        logger.warning(
            "Fruityvice provider lookup failed for produce=%s: %s", produce, exc
        )

        # Fallback to stale cache if available
        if cached is not None:
            return NutritionFactsResponse(
                produce=cached.produce,
                status="stale",
                basis_g=100,
                nutrients=cached.nutrients,
                source=cached.source,
                fetched_at=cached.fetched_at,
                expires_at=cached.expires_at,
            )

        # Fallback to unavailable
        return NutritionFactsResponse(
            produce=produce,
            status="unavailable",
            basis_g=100,
            nutrients=None,
            source=source,
            fetched_at=None,
            expires_at=None,
        )
