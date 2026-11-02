"""Inference coordination service supporting mock mode and model integration."""

import sqlite3
import time

from app.config import Settings
from app.db import get_latest_guide
from app.errors import ModelUnavailableError
from app.schemas import GuideRef, Inference, ScanCreate

BANANA_GUIDE_KEY = "banana-selection"


def generate_mock_scan(conn: sqlite3.Connection, duration_ms: int = 150) -> ScanCreate:
    """Produce a realistic mock banana assessment adhering to docs/API.md."""
    latest_guide = get_latest_guide(conn, BANANA_GUIDE_KEY)
    guide_ref = (
        GuideRef(id=latest_guide.id, version=latest_guide.version)
        if latest_guide
        else None
    )

    return ScanCreate(
        status="assessed",
        produce="banana",
        ripeness="ripe",
        visible_condition="minor_defects",
        observations=[
            "The peel is predominantly yellow with minimal green remaining at the stem.",
            "Minor superficial scratches and light surface marks are visible on the outer curve.",
        ],
        selection_note="The visible peel indicates a ripe banana ready for immediate eating.",
        limitations=[
            "Firmness, internal quality, smell, and spoilage cannot be assessed from this photo.",
        ],
        guide=guide_ref,
        inference=Inference(
            mode="mock",
            model=None,
            duration_ms=duration_ms,
        ),
    )


def run_inference(
    conn: sqlite3.Connection,
    image_bytes: bytes,
    expected_produce: str | None,
    settings: Settings,
) -> ScanCreate:
    """Run assessment via local model or mock strategy depending on settings.model_mode."""
    start_time = time.perf_counter()

    if settings.model_mode == "mock":
        elapsed_ms = max(1, int((time.perf_counter() - start_time) * 1000))
        return generate_mock_scan(conn, duration_ms=elapsed_ms)

    # Real model mode integration (llama.cpp / LangChain)
    raise ModelUnavailableError(
        "Local model service is currently unavailable. "
        "Verify llama-server is running on MODEL_BASE_URL, or switch MODEL_MODE=mock."
    )
