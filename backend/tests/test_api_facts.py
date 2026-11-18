"""Tests for produce nutrition facts endpoint and cache-aside logic."""

import sqlite3
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from fastapi.testclient import TestClient

from app.db import init_db
from app.db.connection import utc_timestamp
from app.db.facts import (
    FactsCacheEntry,
    FactsSource,
    Nutrients,
    get_cached_facts,
    upsert_cached_facts,
)
from app.dependencies import get_db
from app.main import create_app
from app.services.nutrition import FRUITYVICE_BANANA_URL


@pytest.fixture
def db_conn():
    """In-memory SQLite database initialized with schema."""
    conn = init_db(":memory:")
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


SAMPLE_FRUITYVICE_RESPONSE = {
    "name": "Banana",
    "id": 1,
    "family": "Musaceae",
    "order": "Zingiberales",
    "genus": "Musa",
    "nutritions": {
        "calories": 96.0,
        "fat": 0.2,
        "sugar": 17.2,
        "carbohydrates": 22.0,
        "protein": 1.0,
    },
}


def test_get_facts_live_and_cached(client: TestClient, monkeypatch):
    # Mock httpx to return sample Fruityvice response
    async def mock_get(*args, **kwargs):
        req = httpx.Request("GET", FRUITYVICE_BANANA_URL)
        return httpx.Response(200, json=SAMPLE_FRUITYVICE_RESPONSE, request=req)

    monkeypatch.setattr(httpx.AsyncClient, "get", mock_get)

    # 1. First call: cache is empty, so status should be 'live'
    response1 = client.get("/api/v1/facts/banana")
    assert response1.status_code == 200
    data1 = response1.json()
    assert data1["produce"] == "banana"
    assert data1["status"] == "live"
    assert data1["basis_g"] == 100
    assert data1["nutrients"]["energy_kcal"] == 96.0
    assert data1["nutrients"]["fat_g"] == 0.2
    assert data1["nutrients"]["sugars_g"] == 17.2
    assert data1["nutrients"]["carbohydrates_g"] == 22.0
    assert data1["nutrients"]["protein_g"] == 1.0
    assert data1["source"]["provider"] == "fruityvice"
    assert data1["source"]["url"] == FRUITYVICE_BANANA_URL
    assert data1["fetched_at"] is not None
    assert data1["expires_at"] > data1["fetched_at"]

    # 2. Second call: cache is fresh, so status should be 'cached'
    response2 = client.get("/api/v1/facts/banana")
    assert response2.status_code == 200
    data2 = response2.json()
    assert data2["produce"] == "banana"
    assert data2["status"] == "cached"
    assert data2["basis_g"] == 100
    assert data2["nutrients"] == data1["nutrients"]
    assert data2["source"] == data1["source"]
    assert data2["fetched_at"] == data1["fetched_at"]
    assert data2["expires_at"] == data1["expires_at"]


def test_get_facts_apple_live(client: TestClient, monkeypatch):
    apple_response = {
        "name": "Apple",
        "id": 6,
        "nutritions": {
            "calories": 52.0,
            "fat": 0.4,
            "sugar": 10.3,
            "carbohydrates": 11.4,
            "protein": 0.3,
        },
    }

    async def mock_get(*args, **kwargs):
        req = httpx.Request("GET", "https://www.fruityvice.com/api/fruit/apple")
        return httpx.Response(200, json=apple_response, request=req)

    monkeypatch.setattr(httpx.AsyncClient, "get", mock_get)

    response = client.get("/api/v1/facts/apple")
    assert response.status_code == 200
    data = response.json()
    assert data["produce"] == "apple"
    assert data["status"] == "live"
    assert data["nutrients"]["energy_kcal"] == 52.0
    assert data["source"]["url"] == "https://www.fruityvice.com/api/fruit/apple"


def test_get_facts_tomato_live(client: TestClient, monkeypatch):
    tomato_response = {
        "name": "Tomato",
        "id": 5,
        "nutritions": {
            "calories": 18.0,
            "fat": 0.2,
            "sugar": 2.6,
            "carbohydrates": 3.9,
            "protein": 0.9,
        },
    }

    async def mock_get(*args, **kwargs):
        req = httpx.Request("GET", "https://www.fruityvice.com/api/fruit/tomato")
        return httpx.Response(200, json=tomato_response, request=req)

    monkeypatch.setattr(httpx.AsyncClient, "get", mock_get)

    response = client.get("/api/v1/facts/tomato")
    assert response.status_code == 200
    data = response.json()
    assert data["produce"] == "tomato"
    assert data["status"] == "live"
    assert data["nutrients"]["energy_kcal"] == 18.0
    assert data["source"]["url"] == "https://www.fruityvice.com/api/fruit/tomato"


def test_get_facts_stale_fallback(
    client: TestClient, db_conn: sqlite3.Connection, monkeypatch
):
    # Seed an already expired cache entry
    now = datetime.now(UTC)
    expired_entry = FactsCacheEntry(
        produce="banana",
        basis_g=100,
        nutrients=Nutrients(
            energy_kcal=89.0,
            fat_g=0.3,
            sugars_g=12.2,
            carbohydrates_g=22.8,
            protein_g=1.1,
        ),
        source=FactsSource(provider="fruityvice", url=FRUITYVICE_BANANA_URL),
        fetched_at=utc_timestamp(now - timedelta(hours=48)),
        expires_at=utc_timestamp(now - timedelta(hours=24)),
    )
    upsert_cached_facts(db_conn, expired_entry)

    # Mock external lookup failure (e.g. 503 Service Unavailable)
    async def mock_get_fail(*args, **kwargs):
        raise httpx.ConnectError("Network unreachable")

    monkeypatch.setattr(httpx.AsyncClient, "get", mock_get_fail)

    # Calling when expired and remote fails should return 'stale' with HTTP 200
    response = client.get("/api/v1/facts/banana")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "stale"
    assert data["nutrients"]["energy_kcal"] == 89.0
    assert data["fetched_at"] == expired_entry.fetched_at
    assert data["expires_at"] == expired_entry.expires_at


def test_get_facts_unavailable_fallback(client: TestClient, monkeypatch):
    # Empty cache and failing remote lookup
    async def mock_get_fail(*args, **kwargs):
        raise httpx.TimeoutException("Connection timed out")

    monkeypatch.setattr(httpx.AsyncClient, "get", mock_get_fail)

    response = client.get("/api/v1/facts/banana")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "unavailable"
    assert data["produce"] == "banana"
    assert data["nutrients"] is None
    assert data["fetched_at"] is None
    assert data["expires_at"] is None
    assert data["source"]["provider"] == "fruityvice"


def test_get_facts_unsupported_produce(client: TestClient):
    response = client.get("/api/v1/facts/strawberry")
    assert response.status_code == 404
    data = response.json()
    assert data["error"]["code"] == "NOT_FOUND"
    assert "not supported" in data["error"]["message"].lower()


def test_get_facts_invalid_param_format(client: TestClient):
    response = client.get("/api/v1/facts/banana!123")
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INVALID_REQUEST"


@pytest.mark.parametrize("invalid_energy", [True, "96.0"])
@pytest.mark.parametrize("has_cache", [False, True])
def test_non_numeric_provider_values_never_replace_valid_cache(
    client, db_conn, monkeypatch, invalid_energy, has_cache
):
    original = None
    if has_cache:
        now = datetime.now(UTC)
        original = FactsCacheEntry(
            produce="banana",
            basis_g=100,
            nutrients=Nutrients(
                energy_kcal=89,
                fat_g=0.3,
                sugars_g=12.2,
                carbohydrates_g=22.8,
                protein_g=1.1,
            ),
            source=FactsSource(provider="fruityvice", url=FRUITYVICE_BANANA_URL),
            fetched_at=utc_timestamp(now - timedelta(days=2)),
            expires_at=utc_timestamp(now - timedelta(days=1)),
        )
        upsert_cached_facts(db_conn, original)
    calls = 0

    async def provider_get(*args, **kwargs):
        nonlocal calls
        calls += 1
        raw = {
            **SAMPLE_FRUITYVICE_RESPONSE,
            "nutritions": {
                **SAMPLE_FRUITYVICE_RESPONSE["nutritions"],
                "calories": invalid_energy,
            },
        }
        return httpx.Response(
            200, json=raw, request=httpx.Request("GET", FRUITYVICE_BANANA_URL)
        )

    monkeypatch.setattr(httpx.AsyncClient, "get", provider_get)
    response = client.get("/api/v1/facts/banana")
    assert response.status_code == 200
    assert calls == 1
    assert response.json()["status"] == ("stale" if has_cache else "unavailable")
    saved = get_cached_facts(db_conn, "banana")
    if original is not None:
        assert saved == original
        assert response.json()["nutrients"] == original.nutrients.model_dump()
        assert response.json()["fetched_at"] == original.fetched_at
        assert response.json()["expires_at"] == original.expires_at
    else:
        assert saved is None
        assert response.json()["nutrients"] is None
        assert response.json()["fetched_at"] is None
        assert response.json()["expires_at"] is None
