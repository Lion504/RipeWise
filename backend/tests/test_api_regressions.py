"""Regression checks at the upload/model/provider and persisted API boundaries."""

import base64
import io
import json

import anyio
import httpx
import pytest
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage
from openai import APIConnectionError
from PIL import Image

from app.config import Settings, get_settings
from app.db import get_latest_guide, init_db, insert_guide, seed_guides
from app.db.guides import GuideIn
from app.dependencies import get_db
from app.main import create_app
from app.services.inference import SCAN_RESPONSE_FORMAT

MODEL_FIELDS = {
    "status": "assessed",
    "produce": "banana",
    "ripeness": "ripe",
    "visible_condition": "minor_defects",
    "observations": ["Yellow peel with small surface marks."],
    "selection_note": "The visible peel is yellow with surface marks.",
    "limitations": ["Internal condition cannot be determined from the photo."],
}
PRIVATE = "MODEL_PRIVATE_MARKER"


def image_bytes(fmt="JPEG"):
    buffer = io.BytesIO()
    Image.new("RGB", (128, 128), "yellow").save(buffer, format=fmt)
    return buffer.getvalue()


class Model:
    def __init__(self, responses):
        self.responses = list(responses)
        self.messages = []
        self.response_formats = []
        self.bind_kwargs = []

    def bind(self, **kwargs):
        self.bind_kwargs.append(kwargs)
        return BoundModel(self, kwargs.get("response_format"))

    async def invoke(self, messages, response_format):
        self.messages.append(list(messages))
        self.response_formats.append(response_format)
        response = self.responses.pop(0)
        if isinstance(response, Exception):
            raise response
        if callable(response):
            return await response(messages)
        return response


class BoundModel:
    def __init__(self, model, response_format):
        self.model = model
        self.response_format = response_format

    async def ainvoke(self, messages):
        return await self.model.invoke(messages, self.response_format)


@pytest.fixture
def api(monkeypatch):
    conn = init_db(":memory:")
    seed_guides(conn)
    settings = Settings(_env_file=None, model_mode="model", model_name="test-only")
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_db] = lambda: conn
    constructors = []
    models = []

    def model_factory(**kwargs):
        constructors.append(kwargs)
        return models[-1]

    monkeypatch.setattr("app.services.inference.ChatOpenAI", model_factory)
    with TestClient(app, raise_server_exceptions=False) as client:
        yield client, conn, settings, models, constructors
    conn.close()


def upload(client, data=None, mime="image/jpeg"):
    return client.post(
        "/api/v1/scans",
        files={"image": ("untrusted-name.jpg", data or image_bytes(), mime)},
        data={"expected_produce": "banana"},
    )


def assert_no_scan(client):
    assert client.get("/api/v1/scans").json()["total"] == 0


@pytest.mark.parametrize("missing", MODEL_FIELDS)
def test_missing_model_field_is_retryable_502_and_never_saved(api, missing):
    client, _, _, models, _ = api
    payload = {k: v for k, v in MODEL_FIELDS.items() if k != missing}
    model = Model([AIMessage(content=json.dumps(payload))] * 2)
    models.append(model)
    response = upload(client)
    assert len(model.messages) == 2  # direct answer, then one schema retry
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "INVALID_MODEL_RESPONSE"
    assert response.json()["error"]["retryable"] is True
    assert_no_scan(client)


@pytest.mark.parametrize(
    "content",
    [
        "null",
        "[]",
        json.dumps(PRIVATE),
        PRIVATE + " is not JSON",
        json.dumps({**MODEL_FIELDS, "selection_note": "  "}),
        json.dumps({**MODEL_FIELDS, "observations": ["  "]}),
        json.dumps({**MODEL_FIELDS, "limitations": ["  "]}),
        json.dumps({**MODEL_FIELDS, "ripeness": PRIVATE}),
    ],
)
def test_invalid_model_output_has_safe_502_without_persistence(api, content):
    client, _, _, models, _ = api
    model = Model([AIMessage(content=content)] * 2)
    models.append(model)
    response = upload(client)
    assert len(model.messages) == 2
    assert response.status_code == 502
    error = response.json()["error"]
    assert error["code"] == "INVALID_MODEL_RESPONSE"
    assert error["retryable"] is True
    assert PRIVATE not in response.text
    assert "ValidationError" not in response.text
    assert_no_scan(client)


def test_truncated_jpeg_is_rejected_before_model_or_save(api):
    client, _, _, models, _ = api
    complete = image_bytes()
    truncated = complete[:-2]
    with Image.open(io.BytesIO(truncated)) as image:
        with pytest.raises(OSError):
            image.load()
    model = Model([AIMessage(content=json.dumps(MODEL_FIELDS))])
    models.append(model)
    response = upload(client, truncated)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INVALID_REQUEST"
    assert model.messages == []
    assert_no_scan(client)


def test_decoded_png_reaches_model_as_png_despite_declared_jpeg(api):
    client, conn, _, models, _ = api
    latest = get_latest_guide(conn, "banana-selection")
    model = Model([AIMessage(content=json.dumps(MODEL_FIELDS))])
    models.append(model)
    png = image_bytes("PNG")
    response = upload(client, png, mime="image/jpeg")
    assert response.status_code == 200
    human = model.messages[0][1]
    url = human.content[1]["image_url"]["url"]
    prefix, encoded = url.split(",", 1)
    assert prefix == "data:image/png;base64"
    assert base64.b64decode(encoded) == png
    assert response.json()["guide"] == {"id": latest.id, "version": latest.version}
    assert (
        client.get(f"/api/v1/scans/{response.json()['id']}").json() == response.json()
    )


@pytest.mark.parametrize(
    "final_content,expected_status",
    [
        (json.dumps(MODEL_FIELDS), 200),
        (PRIVATE + " is not JSON", 502),
        (
            json.dumps({k: v for k, v in MODEL_FIELDS.items() if k != "limitations"}),
            502,
        ),
    ],
    ids=["valid_answer", "malformed_answer", "missing_limitations"],
)
def test_answer_is_validated_before_persistence(api, final_content, expected_status):
    client, conn, _, models, _ = api
    guide = get_latest_guide(conn, "banana-selection")
    model = Model([AIMessage(content=final_content)] * 2)
    models.append(model)
    response = upload(client)
    assert response.status_code == expected_status
    assert len(model.messages) == (1 if expected_status == 200 else 2)
    assert model.response_formats == [SCAN_RESPONSE_FORMAT] * len(model.messages)
    if expected_status == 200:
        scan = response.json()
        assert scan["guide"] == {"id": guide.id, "version": guide.version}
        assert client.get(f"/api/v1/scans/{scan['id']}").json() == scan
        assert client.get("/api/v1/scans").json()["total"] == 1
    else:
        assert response.json()["error"]["code"] == "INVALID_MODEL_RESPONSE"
        assert response.json()["error"]["retryable"] is True
        assert PRIVATE not in response.text
        assert_no_scan(client)


def test_guide_reflects_the_stored_version_when_the_answer_is_validated(api):
    client, conn, _, models, _ = api

    async def answer(messages):
        insert_guide(
            conn,
            GuideIn(
                guide_key="banana-selection",
                version="3",
                produce="banana",
                title="Newer guide during the model call",
                sources=[
                    {
                        "ref": "s",
                        "title": "Test source",
                        "url": "https://example.org/guide",
                        "accessed_at": "2026-11-01",
                    }
                ],
                points=[
                    {
                        "stage": "ripe",
                        "topic": "appearance",
                        "text": "New yellow point.",
                        "source": "s",
                    }
                ],
            ),
        )
        return AIMessage(content=json.dumps(MODEL_FIELDS))

    models.append(Model([answer]))
    response = upload(client)
    assert response.status_code == 200
    assert response.json()["guide"]["version"] == "3"
    assert client.get("/api/v1/guides/banana").json()["version"] == "3"
    assert (
        client.get(f"/api/v1/scans/{response.json()['id']}").json()["guide"]
        == response.json()["guide"]
    )


@pytest.mark.parametrize(
    "status,produce,ripeness,expected_guide",
    [
        ("assessed", "banana", "ripe", True),
        ("assessed", "banana", "unripe", True),
        ("unclear", "banana", None, False),
        ("unclear", None, None, False),
        ("unsupported", None, None, False),
    ],
)
def test_guide_follows_the_validated_assessment(
    api, status, produce, ripeness, expected_guide
):
    client, _, _, models, _ = api
    payload = {
        **MODEL_FIELDS,
        "status": status,
        "produce": produce,
        "ripeness": ripeness,
    }
    if status != "assessed":
        payload.update(ripeness=None, visible_condition=None)
    models.append(Model([AIMessage(content=json.dumps(payload))]))
    response = upload(client)
    assert response.status_code == 200
    assert (response.json()["guide"] is not None) is expected_guide
    assert client.get(f"/api/v1/scans/{response.json()['id']}").status_code == 200


def test_assessed_answer_without_stored_points_has_no_guide(api):
    client, conn, _, models, _ = api
    conn.execute("DELETE FROM guide_points")
    conn.commit()
    models.append(Model([AIMessage(content=json.dumps(MODEL_FIELDS))]))
    response = upload(client)
    assert response.status_code == 200
    assert response.json()["guide"] is None
    assert client.get(f"/api/v1/scans/{response.json()['id']}").json()["guide"] is None


def test_overall_deadline_covers_both_model_turns_and_does_not_save(api):
    client, _, settings, models, _ = api
    settings.model_timeout_seconds = 0.12

    async def first(messages):
        await anyio.sleep(0.08)
        return AIMessage(content=PRIVATE + " is not JSON")

    async def second(messages):
        await anyio.sleep(0.08)
        return AIMessage(content=json.dumps(MODEL_FIELDS))

    model = Model([first, second])
    models.append(model)
    response = upload(client)
    assert response.status_code == 504
    assert response.json()["error"]["code"] == "MODEL_TIMEOUT"
    assert response.json()["error"]["retryable"] is True
    assert len(model.messages) == 2
    assert_no_scan(client)


def test_connection_failure_has_one_model_attempt_and_no_sdk_retries(api):
    client, _, settings, models, constructors = api
    model = Model(
        [APIConnectionError(request=httpx.Request("POST", "http://model.invalid"))]
    )
    models.append(model)
    response = upload(client)
    assert response.status_code == 503
    assert response.json()["error"]["retryable"] is True
    assert len(model.messages) == 1
    assert constructors[0]["max_retries"] == 0
    assert 0 < settings.model_timeout_seconds < 90
    assert_no_scan(client)


def test_valid_direct_answer_is_used_without_a_second_model_call(api):
    client, _, _, models, _ = api
    model = Model([AIMessage(content=json.dumps(MODEL_FIELDS))])
    models.append(model)
    response = upload(client)
    assert response.status_code == 200
    assert len(model.messages) == 1
    # The phone sends expected_produce=banana; the model must still get the plain prompt.
    human = model.messages[0][1]
    assert human.content[0]["text"] == "Assess this banana produce photo."
    assert "hint" not in json.dumps(human.content)
    assert model.bind_kwargs == [{"response_format": SCAN_RESPONSE_FORMAT}]
    assert model.response_formats == [SCAN_RESPONSE_FORMAT]


def test_invalid_direct_answer_is_retried_once_with_the_answer_schema(api):
    client, conn, _, models, _ = api
    latest = get_latest_guide(conn, "banana-selection")
    # Sprint 1 failure: limitations written as text instead of a list.
    broken = {**MODEL_FIELDS, "limitations": "Only the outside is visible."}
    model = Model(
        [
            AIMessage(content=json.dumps(broken)),
            AIMessage(content=json.dumps(MODEL_FIELDS)),
        ]
    )
    models.append(model)
    response = upload(client)
    assert response.status_code == 200
    assert response.json()["limitations"] == MODEL_FIELDS["limitations"]
    assert response.json()["guide"] == {"id": latest.id, "version": latest.version}
    assert model.response_formats == [SCAN_RESPONSE_FORMAT, SCAN_RESPONSE_FORMAT]
    assert model.messages[1] == model.messages[0]  # broken answer is not resent
    assert client.get("/api/v1/scans").json()["total"] == 1
