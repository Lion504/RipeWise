"""Tests for health endpoint and error handling compliance."""

import pytest
from fastapi.testclient import TestClient

from app.config import Settings, get_settings
from app.errors import (
    ImageTooLargeError,
    InvalidRequestError,
    ModelUnavailableError,
)
from app.main import create_app


@pytest.fixture
def client():
    app = create_app()
    return TestClient(app)


def test_health_endpoint_mock_mode(client):
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["model_mode"] in ("mock", "model")


def test_health_endpoint_reflects_setting():
    def custom_settings():
        return Settings(model_mode="model")

    app = create_app()
    app.dependency_overrides[get_settings] = custom_settings
    client = TestClient(app)

    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "model_mode": "model"}


def test_404_error_envelope(client):
    response = client.get("/nonexistent-route")
    assert response.status_code == 404
    data = response.json()
    assert "error" in data
    assert data["error"]["code"] == "NOT_FOUND"
    assert isinstance(data["error"]["message"], str)
    assert data["error"]["retryable"] is False


def test_custom_app_exceptions():
    app = create_app()

    @app.get("/test-413")
    def route_413():
        raise ImageTooLargeError("File too big")

    @app.get("/test-503")
    def route_503():
        raise ModelUnavailableError("Model server down")

    @app.get("/test-422")
    def route_422():
        raise InvalidRequestError("Malformed field")

    client = TestClient(app)

    res_413 = client.get("/test-413")
    assert res_413.status_code == 413
    assert res_413.json() == {
        "error": {
            "code": "IMAGE_TOO_LARGE",
            "message": "File too big",
            "retryable": False,
        }
    }

    res_503 = client.get("/test-503")
    assert res_503.status_code == 503
    assert res_503.json() == {
        "error": {
            "code": "MODEL_UNAVAILABLE",
            "message": "Model server down",
            "retryable": True,
        }
    }

    res_422 = client.get("/test-422")
    assert res_422.status_code == 422
    assert res_422.json() == {
        "error": {
            "code": "INVALID_REQUEST",
            "message": "Malformed field",
            "retryable": False,
        }
    }
