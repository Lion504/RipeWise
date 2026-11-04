"""Load reviewed guides and clearly marked sample scans into the database."""

import json
import sqlite3
from datetime import UTC, datetime, timedelta
from pathlib import Path

from app.db.guides import GuideIn, guide_exists, insert_guide
from app.db.scans import get_scan, save_scan
from app.schemas import ScanCreate

SEED_DIR = Path(__file__).parent / "seed"
GUIDES_DIR = SEED_DIR / "guides"
SAMPLE_SCANS_PATH = SEED_DIR / "sample_scans.json"


def seed_guides(conn: sqlite3.Connection, guides_dir: Path = GUIDES_DIR) -> int:
    """Insert guide versions from `guides_dir/*.json` that are not stored yet."""
    added = 0
    for path in sorted(guides_dir.glob("*.json")):
        guide = GuideIn.model_validate_json(path.read_text(encoding="utf-8"))
        if not guide_exists(conn, guide.guide_key, guide.version):
            insert_guide(conn, guide)
            added += 1
    return added


def seed_sample_scans(conn: sqlite3.Connection, now: datetime | None = None) -> int:
    """Insert demo history as mock results, dated relative to `now`.

    Sample scans are marked `inference.mode = "mock"` so they are never
    mistaken for real model output.
    """
    now = now or datetime.now(UTC)
    added = 0
    for sample in json.loads(SAMPLE_SCANS_PATH.read_text(encoding="utf-8")):
        if get_scan(conn, sample["id"]) is not None:
            continue
        scan = ScanCreate(
            **sample["scan"],
            guide=None,
            inference={"mode": "mock", "model": None, "duration_ms": 0},
        )
        save_scan(
            conn,
            scan,
            scan_id=sample["id"],
            created_at=now - timedelta(hours=sample["age_hours"]),
        )
        added += 1
    return added
