"""SQLite connections, migrations and timestamps."""

import os
import sqlite3
from datetime import UTC, datetime
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
MIGRATIONS_DIR = Path(__file__).parent / "migrations"
DEFAULT_DATABASE_PATH = "backend/data/ripewise.db"


def database_path() -> Path:
    """Resolve `DATABASE_PATH` relative to the repository root."""
    path = Path(os.environ.get("DATABASE_PATH") or DEFAULT_DATABASE_PATH)
    return path if path.is_absolute() else REPO_ROOT / path


def connect(path: str | Path | None = None) -> sqlite3.Connection:
    """Open a connection with foreign keys enforced and rows readable by name."""
    if path is None:
        path = database_path()
    if str(path) != ":memory:":
        Path(path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def migrate(conn: sqlite3.Connection) -> int:
    """Apply pending migrations in order; returns the resulting schema version."""
    conn.execute("PRAGMA foreign_keys = OFF")
    current = conn.execute("PRAGMA user_version").fetchone()[0]
    try:
        for migration in sorted(MIGRATIONS_DIR.glob("*.sql")):
            version = int(migration.name.split("_", 1)[0])
            if version <= current:
                continue
            try:
                conn.executescript(
                    f"BEGIN;\n{migration.read_text(encoding='utf-8')}\nPRAGMA user_version = {version};\n"
                    "COMMIT;"
                )
            except sqlite3.Error:
                conn.rollback()
                raise
            current = version
    finally:
        conn.execute("PRAGMA foreign_keys = ON")
    return current


def init_db(path: str | Path | None = None) -> sqlite3.Connection:
    """Connect and bring the schema up to date."""
    conn = connect(path)
    migrate(conn)
    return conn


def utc_timestamp(moment: datetime | None = None) -> str:
    """Format a UTC RFC 3339 timestamp with milliseconds, e.g. 2026-11-01T10:00:00.000Z."""
    moment = (moment or datetime.now(UTC)).astimezone(UTC)
    return f"{moment:%Y-%m-%dT%H:%M:%S}.{moment.microsecond // 1000:03d}Z"
