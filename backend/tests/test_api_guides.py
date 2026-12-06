"""Tests for produce guidance API endpoints."""

import sqlite3

import pytest
from fastapi.testclient import TestClient

from app.db import init_db, seed_guides
from app.dependencies import get_db
from app.main import create_app


@pytest.fixture
def db_conn():
    """In-memory SQLite database initialized with schema and guide seed data."""
    conn = init_db(":memory:")
    seed_guides(conn)
    yield conn
    conn.close()


@pytest.fixture
def client(db_conn: sqlite3.Connection):
    """FastAPI TestClient with overridden database dependency."""
    app = create_app()

    def override_get_db():
        yield db_conn

    app.dependency_overrides[get_db] = override_get_db
    return TestClient(app)


def test_get_guide_banana_success(client: TestClient):
    response = client.get("/api/v1/guides/banana")
    assert response.status_code == 200
    data = response.json()
    assert data["id"] == "banana-selection"
    assert data["produce"] == "banana"
    assert data["version"] == "2"
    assert isinstance(data["points"], list) and len(data["points"]) > 0
    assert isinstance(data["sources"], list) and len(data["sources"]) > 0
    assert "url" in data["sources"][0]


def test_get_guide_apple_success(client: TestClient):
    response = client.get("/api/v1/guides/apple")
    assert response.status_code == 200
    data = response.json()
    assert data["id"] == "apple-selection"
    assert data["produce"] == "apple"
    assert data["version"] == "1"
    assert len(data["points"]) == 7
    assert data["title"] == "Choosing apples by visible appearance and condition"


def test_get_guide_tomato_success(client: TestClient):
    response = client.get("/api/v1/guides/tomato")
    assert response.status_code == 200
    data = response.json()
    assert data["id"] == "tomato-selection"
    assert data["produce"] == "tomato"
    assert data["version"] == "1"
    assert len(data["points"]) == 7
    assert data["title"] == "Choosing tomatoes by visible color stage and condition"


def test_get_guide_unsupported_produce(client: TestClient):
    response = client.get("/api/v1/guides/watermelon")
    assert response.status_code == 404
    data = response.json()
    assert data["error"]["code"] == "NOT_FOUND"
    assert "not supported" in data["error"]["message"].lower()
    assert data["error"]["retryable"] is False


def test_get_guide_security_invalid_param(client: TestClient):
    response = client.get("/api/v1/guides/banana123")
    assert response.status_code == 422
    data = response.json()
    assert data["error"]["code"] == "INVALID_REQUEST"
