"""Fixtures shared by the backend tests."""

import pytest

from app.db import init_db, seed_guides


@pytest.fixture
def db_conn():
    """An in-memory database with the stored guides; a test file may override it."""
    conn = init_db(":memory:")
    seed_guides(conn)
    yield conn
    conn.close()
