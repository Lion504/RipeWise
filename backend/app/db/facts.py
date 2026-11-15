"""Validated nutrition reference storage; provider requests belong to the backend."""

import json
import sqlite3
from datetime import UTC, datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.db.connection import utc_timestamp
from app.schemas import Produce


class Nutrients(BaseModel):
    energy_kcal: float = Field(ge=0, allow_inf_nan=False, strict=True)
    fat_g: float = Field(ge=0, allow_inf_nan=False, strict=True)
    sugars_g: float = Field(ge=0, allow_inf_nan=False, strict=True)
    carbohydrates_g: float = Field(ge=0, allow_inf_nan=False, strict=True)
    protein_g: float = Field(ge=0, allow_inf_nan=False, strict=True)


class FactsSource(BaseModel):
    provider: str = Field(min_length=1, max_length=64)
    url: str = Field(min_length=1, max_length=256)


class FactsPayload(BaseModel):
    basis_g: Literal[100]
    nutrients: Nutrients
    source: FactsSource


class FactsCacheEntry(FactsPayload):
    produce: Produce
    fetched_at: str
    expires_at: str

    @field_validator("fetched_at", "expires_at")
    @classmethod
    def _canonical_timestamp(cls, value: str) -> str:
        moment = datetime.strptime(value, "%Y-%m-%dT%H:%M:%S.%fZ").replace(tzinfo=UTC)
        if utc_timestamp(moment) != value:
            raise ValueError("timestamps must use UTC YYYY-MM-DDTHH:MM:SS.mmmZ")
        return value

    @model_validator(mode="after")
    def _expiry_follows_fetch(self) -> "FactsCacheEntry":
        if self.expires_at <= self.fetched_at:
            raise ValueError("expires_at must be later than fetched_at")
        return self


def get_cached_facts(conn: sqlite3.Connection, produce: str) -> FactsCacheEntry | None:
    """Read a validated entry, including expired data; do not derive availability."""
    row = conn.execute(
        "SELECT * FROM facts_cache WHERE produce = ?", (produce,)
    ).fetchone()
    if row is None:
        return None
    payload = FactsPayload.model_validate_json(row["payload_json"])
    if row["provider"] != payload.source.provider:
        raise ValueError("cached provider does not match its source attribution")
    return FactsCacheEntry(
        **payload.model_dump(),
        produce=row["produce"],
        fetched_at=row["fetched_at"],
        expires_at=row["expires_at"],
    )


def upsert_cached_facts(
    conn: sqlite3.Connection, entry: FactsCacheEntry
) -> FactsCacheEntry:
    """Validate before atomically replacing an entry; no failed lookup is stored."""
    entry = FactsCacheEntry.model_validate(entry.model_dump(warnings=False))
    payload = entry.model_dump(include={"basis_g", "nutrients", "source"})
    with conn:
        conn.execute(
            """
            INSERT INTO facts_cache
                (produce, provider, payload_json, fetched_at, expires_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT (produce) DO UPDATE SET
                provider = excluded.provider,
                payload_json = excluded.payload_json,
                fetched_at = excluded.fetched_at,
                expires_at = excluded.expires_at
            """,
            (
                entry.produce,
                entry.source.provider,
                json.dumps(payload, allow_nan=False),
                entry.fetched_at,
                entry.expires_at,
            ),
        )
    return entry
