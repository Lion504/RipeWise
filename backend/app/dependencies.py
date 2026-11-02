"""FastAPI dependency providers for settings and database connections."""

import sqlite3
from collections.abc import Generator

from app.db import connect


def get_db() -> Generator[sqlite3.Connection, None, None]:
    """Yield an open SQLite connection with foreign keys enabled, auto-closing after request."""
    conn = connect()
    try:
        yield conn
    finally:
        conn.close()
