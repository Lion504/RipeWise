"""Tests for scan history, management, and photo upload API endpoints."""

import io
import sqlite3

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.config import Settings, get_settings
from app.db import init_db, save_scan, seed_guides, seed_sample_scans
from app.dependencies import get_db
from app.main import create_app
from app.schemas import Inference, ScanCreate


def make_test_image(
    fmt: str = "JPEG", size: tuple[int, int] = (100, 100), color=(255, 255, 0)
) -> bytes:
    """Helper creating image bytes in memory."""
    buf = io.BytesIO()
    img = Image.new("RGB", size, color=color)
    img.save(buf, format=fmt)
    return buf.getvalue()


@pytest.fixture
def db_conn():
    """In-memory SQLite database initialized with schema, guides, and sample scan records."""
    conn = init_db(":memory:")
    seed_guides(conn)
    seed_sample_scans(conn)
    yield conn
    conn.close()


@pytest.fixture
def client(db_conn: sqlite3.Connection):
    """Isolated mock-mode client, independent of the developer's inference setting."""
    app = create_app()

    def override_get_db():
        yield db_conn

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_settings] = lambda: Settings(
        _env_file=None, model_mode="mock"
    )
    return TestClient(app)


# =========================================================================
# Photo Upload Endpoint Tests: POST /api/v1/scans
# =========================================================================


def test_post_scan_valid_jpeg(client: TestClient):
    jpeg_bytes = make_test_image(fmt="JPEG", size=(200, 200))
    response = client.post(
        "/api/v1/scans",
        files={"image": ("test_banana.jpg", jpeg_bytes, "image/jpeg")},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "assessed"
    assert data["produce"] == "banana"
    assert data["ripeness"] == "ripe"
    assert data["visible_condition"] == "minor_defects"
    assert isinstance(data["observations"], list) and len(data["observations"]) > 0
    assert "selection_note" in data
    assert isinstance(data["limitations"], list)
    assert data["inference"]["mode"] == "mock"
    assert data["inference"]["model"] is None
    assert data["inference"]["duration_ms"] >= 0
    assert data["id"].startswith("scan_")

    # Verify that the scan was saved to SQLite and can be retrieved
    get_res = client.get(f"/api/v1/scans/{data['id']}")
    assert get_res.status_code == 200
    assert get_res.json()["id"] == data["id"]


def test_post_scan_valid_png(client: TestClient):
    png_bytes = make_test_image(fmt="PNG", size=(150, 150))
    response = client.post(
        "/api/v1/scans",
        files={"image": ("banana.png", png_bytes, "image/png")},
    )
    assert response.status_code == 200
    assert response.json()["produce"] == "banana"


def test_post_scan_with_valid_expected_produce(client: TestClient):
    jpeg_bytes = make_test_image(fmt="JPEG")
    response = client.post(
        "/api/v1/scans",
        files={"image": ("test.jpg", jpeg_bytes, "image/jpeg")},
        data={"expected_produce": "banana"},
    )
    assert response.status_code == 200
    assert response.json()["produce"] == "banana"


def test_post_scan_with_apple_expected_produce(client: TestClient):
    jpeg_bytes = make_test_image(fmt="JPEG")
    response = client.post(
        "/api/v1/scans",
        files={"image": ("test.jpg", jpeg_bytes, "image/jpeg")},
        data={"expected_produce": "apple"},
    )
    assert response.status_code == 200
    assert response.json()["produce"] == "apple"


def test_post_scan_with_tomato_expected_produce(client: TestClient):
    jpeg_bytes = make_test_image(fmt="JPEG")
    response = client.post(
        "/api/v1/scans",
        files={"image": ("test.jpg", jpeg_bytes, "image/jpeg")},
        data={"expected_produce": "tomato"},
    )
    assert response.status_code == 200
    assert response.json()["produce"] == "tomato"


def test_post_scan_invalid_expected_produce(client: TestClient):
    jpeg_bytes = make_test_image(fmt="JPEG")
    response = client.post(
        "/api/v1/scans",
        files={"image": ("test.jpg", jpeg_bytes, "image/jpeg")},
        data={"expected_produce": "mango"},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INVALID_REQUEST"


def test_post_scan_unsupported_format(client: TestClient):
    gif_bytes = make_test_image(fmt="GIF", size=(50, 50))
    response = client.post(
        "/api/v1/scans",
        files={"image": ("test.gif", gif_bytes, "image/gif")},
    )
    assert response.status_code == 415
    assert response.json()["error"]["code"] == "UNSUPPORTED_IMAGE_FORMAT"


def test_post_scan_corrupt_file(client: TestClient):
    response = client.post(
        "/api/v1/scans",
        files={"image": ("corrupt.jpg", b"not-a-valid-image-stream", "image/jpeg")},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INVALID_REQUEST"


def test_post_scan_empty_file(client: TestClient):
    response = client.post(
        "/api/v1/scans",
        files={"image": ("empty.jpg", b"", "image/jpeg")},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INVALID_REQUEST"


def test_post_scan_oversized_file(client: TestClient):
    # Construct payload exceeding 10 MiB
    ten_mib_plus = b"x" * (10 * 1024 * 1024 + 1)
    response = client.post(
        "/api/v1/scans",
        files={"image": ("giant.jpg", ten_mib_plus, "image/jpeg")},
    )
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "IMAGE_TOO_LARGE"


@pytest.mark.filterwarnings("ignore::PIL.Image.DecompressionBombWarning")
def test_post_scan_exceeds_max_pixels(client: TestClient):
    # 5000 x 4100 = 20,500,000 pixels (> 20M limit)
    oversized_dims = make_test_image(fmt="JPEG", size=(5000, 4100))
    response = client.post(
        "/api/v1/scans",
        files={"image": ("too_many_pixels.jpg", oversized_dims, "image/jpeg")},
    )
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "IMAGE_TOO_LARGE"


# =========================================================================
# Scan History Endpoint Tests: GET /api/v1/scans
# =========================================================================


def test_list_scans_default_pagination(client: TestClient):
    response = client.get("/api/v1/scans")
    assert response.status_code == 200
    data = response.json()
    assert "items" in data
    assert "total" in data
    assert data["limit"] == 20
    assert data["offset"] == 0
    assert data["total"] == 10
    assert len(data["items"]) == 10

    timestamps = [item["created_at"] for item in data["items"]]
    assert timestamps == sorted(timestamps, reverse=True)


def test_list_scans_custom_pagination(client: TestClient):
    response = client.get("/api/v1/scans?limit=3&offset=2")
    assert response.status_code == 200
    data = response.json()
    assert len(data["items"]) == 3
    assert data["limit"] == 3
    assert data["offset"] == 2
    assert data["total"] == 10


def test_list_scans_bounds_validation(client: TestClient):
    res_low = client.get("/api/v1/scans?limit=0")
    assert res_low.status_code == 422
    assert res_low.json()["error"]["code"] == "INVALID_REQUEST"

    res_high = client.get("/api/v1/scans?limit=101")
    assert res_high.status_code == 422
    assert res_high.json()["error"]["code"] == "INVALID_REQUEST"

    res_neg = client.get("/api/v1/scans?offset=-5")
    assert res_neg.status_code == 422
    assert res_neg.json()["error"]["code"] == "INVALID_REQUEST"


# =========================================================================
# Single Scan Endpoint Tests: GET /api/v1/scans/{id}
# =========================================================================


def test_get_scan_by_id_success(client: TestClient):
    list_res = client.get("/api/v1/scans?limit=1")
    target_id = list_res.json()["items"][0]["id"]

    response = client.get(f"/api/v1/scans/{target_id}")
    assert response.status_code == 200
    data = response.json()
    assert data["id"] == target_id
    assert "produce" in data
    assert "observations" in data
    assert "selection_note" in data


def test_get_scan_by_id_not_found(client: TestClient):
    response = client.get("/api/v1/scans/nonexistent_scan_id")
    assert response.status_code == 404
    data = response.json()
    assert data["error"]["code"] == "NOT_FOUND"


def test_get_scan_by_id_invalid_format(client: TestClient):
    response = client.get("/api/v1/scans/scan*bad!id")
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INVALID_REQUEST"


# =========================================================================
# Delete Scan Endpoint Tests: DELETE /api/v1/scans/{id}
# =========================================================================


def test_delete_scan_success(client: TestClient, db_conn: sqlite3.Connection):
    scan_create = ScanCreate(
        status="assessed",
        produce="banana",
        ripeness="ripe",
        visible_condition="no_obvious_defects",
        observations=["Yellow peel with bright appearance."],
        selection_note="Ready to eat.",
        limitations=["Surface assessment only."],
        guide=None,
        inference=Inference(mode="mock", model=None, duration_ms=0),
    )
    saved = save_scan(db_conn, scan_create, scan_id="scan_to_delete_123")

    delete_res = client.delete(f"/api/v1/scans/{saved.id}")
    assert delete_res.status_code == 204
    assert delete_res.text == ""

    get_res = client.get(f"/api/v1/scans/{saved.id}")
    assert get_res.status_code == 404
    assert get_res.json()["error"]["code"] == "NOT_FOUND"


def test_delete_scan_not_found(client: TestClient):
    response = client.delete("/api/v1/scans/scan_does_not_exist_456")
    assert response.status_code == 404
    data = response.json()
    assert data["error"]["code"] == "NOT_FOUND"


def test_delete_scan_invalid_format(client: TestClient):
    response = client.delete("/api/v1/scans/scan*bad!id")
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INVALID_REQUEST"
