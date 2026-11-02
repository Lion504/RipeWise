"""FastAPI dependency providers for settings and database connections."""

import sqlite3
from collections.abc import Generator

from fastapi import Depends

from app.config import Settings, get_settings
from app.db import connect


def get_db(
    settings: Settings = Depends(get_settings),
) -> Generator[sqlite3.Connection, None, None]:
    """Yield an open SQLite connection with foreign keys enabled, auto-closing after request."""
    conn = connect(settings.resolved_database_path())
    try:
        yield conn
    finally:
        conn.close()
