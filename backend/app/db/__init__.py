"""SQLite storage for guides, scan history and cached facts; see docs/DATABASE.md."""

from app.db.connection import connect, database_path, init_db, migrate
from app.db.facts import get_cached_facts, upsert_cached_facts
from app.db.guides import find_guide_points, get_latest_guide, insert_guide
from app.db.scans import delete_scan, find_scans, get_scan, list_scans, save_scan
from app.db.seed import seed_guides, seed_sample_scans

__all__ = [
    "connect",
    "database_path",
    "delete_scan",
    "find_guide_points",
    "find_scans",
    "get_cached_facts",
    "get_latest_guide",
    "get_scan",
    "init_db",
    "insert_guide",
    "list_scans",
    "migrate",
    "save_scan",
    "seed_guides",
    "seed_sample_scans",
    "upsert_cached_facts",
]
