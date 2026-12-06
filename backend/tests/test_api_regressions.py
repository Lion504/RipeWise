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

PASS1 = {"produce": "banana"}
STAGE = {"stage": "ripe"}
PRIVATE = "MODEL_PRIVATE_MARKER"


def ai(payload):
    return AIMessage(content=json.dumps(payload))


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
    settings = Settings(
        _env_file=None,
        model_mode="model",
        model_name="test-only",
        model_scan_guide_tool=False,
    )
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


@pytest.mark.parametrize("pass_index", [0, 1])
@pytest.mark.parametrize(
    "content",
    [
        "null",
        "[]",
        json.dumps(PRIVATE),
        PRIVATE + " is not JSON",
        json.dumps({"other": "banana"}),
        json.dumps({"produce": PRIVATE, "stage": PRIVATE}),
    ],
)
def test_invalid_model_output_has_safe_502_without_persistence(
    api, content, pass_index
):
    client, _, _, models, _ = api
    bad = AIMessage(content=content)
    responses = [bad, bad] if pass_index == 0 else [ai(PASS1), bad, bad]
    model = Model(responses)
    models.append(model)
    response = upload(client)
    assert len(model.messages) == len(responses)  # one retry in the failing pass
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
    model = Model([ai(PASS1)])
    models.append(model)
    response = upload(client, truncated)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INVALID_REQUEST"
    assert model.messages == []
    assert_no_scan(client)


def test_decoded_png_reaches_model_as_png_despite_declared_jpeg(api):
    client, conn, _, models, _ = api
    latest = get_latest_guide(conn, "banana-selection")
    model = Model([ai(PASS1), ai(STAGE)])
    models.append(model)
    png = image_bytes("PNG")
    response = upload(client, png, mime="image/jpeg")
    assert response.status_code == 200
    for messages in model.messages:
        url = messages[1].content[1]["image_url"]["url"]
        prefix, encoded = url.split(",", 1)
        assert prefix == "data:image/png;base64"
        assert base64.b64decode(encoded) == png
    assert response.json()["guide"] == {"id": latest.id, "version": latest.version}
    assert (
        client.get(f"/api/v1/scans/{response.json()['id']}").json() == response.json()
    )


def test_guide_reflects_the_stored_version_when_the_answer_is_validated(api):
    client, conn, _, models, _ = api

    async def stage(messages):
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
        return ai(STAGE)

    models.append(Model([ai(PASS1), stage]))
    response = upload(client)
    assert response.status_code == 200
    assert response.json()["guide"]["version"] == "3"
    assert client.get("/api/v1/guides/banana").json()["version"] == "3"
    assert (
        client.get(f"/api/v1/scans/{response.json()['id']}").json()["guide"]
        == response.json()["guide"]
    )


@pytest.mark.parametrize(
    "answers,status,produce,ripeness,expected_guide",
    [
        ([PASS1, STAGE], "assessed", "banana", "ripe", True),
        ([PASS1, {"stage": "unripe"}], "assessed", "banana", "unripe", True),
        (
            [{"produce": "apple"}, {"stage": "semi-mature"}],
            "assessed",
            "apple",
            "turning",
            True,
        ),
        (
            [{"produce": "tomato"}, {"stage": "ready"}],
            "assessed",
            "tomato",
            "ripe",
            True,
        ),
        ([PASS1, {"stage": "unclear"}], "unclear", "banana", None, False),
        ([{"produce": "unclear"}], "unclear", None, None, False),
        ([{"produce": "none"}], "unsupported", None, None, False),
    ],
)
def test_scan_follows_the_two_passes_and_saves(
    api, answers, status, produce, ripeness, expected_guide
):
    client, _, _, models, _ = api
    model = Model([ai(a) for a in answers])
    models.append(model)
    response = upload(client)
    assert response.status_code == 200
    body = response.json()
    assert (body["status"], body["produce"], body["ripeness"]) == (
        status,
        produce,
        ripeness,
    )
    assert body["visible_condition"] is None
    assert (body["guide"] is not None) is expected_guide
    assert body["inference"]["mode"] == "model"
    assert len(model.messages) == len(answers)
    assert client.get(f"/api/v1/scans/{body['id']}").json() == body


def test_assessed_answer_without_stored_points_has_no_guide(api):
    client, conn, _, models, _ = api
    conn.execute("DELETE FROM guide_points")
    conn.commit()
    models.append(Model([ai(PASS1), ai(STAGE)]))
    response = upload(client)
    assert response.status_code == 200
    assert response.json()["guide"] is None
    assert client.get(f"/api/v1/scans/{response.json()['id']}").json()["guide"] is None


def test_overall_deadline_covers_both_passes_and_does_not_save(api):
    client, _, settings, models, _ = api
    settings.model_timeout_seconds = 0.12

    async def first(messages):
        await anyio.sleep(0.08)
        return ai(PASS1)

    async def second(messages):
        await anyio.sleep(0.08)
        return ai(STAGE)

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


def test_the_users_pick_is_not_sent_and_a_mismatch_is_noted(api):
    client, _, _, models, _ = api
    model = Model([ai({"produce": "apple"}), ai({"stage": "mature"})])
    models.append(model)
    response = upload(client)  # the phone sends expected_produce=banana
    assert response.status_code == 200
    assert response.json()["produce"] == "apple"
    assert (
        "The photo looks like an apple, not the banana you selected."
        in response.json()["limitations"]
    )
    for messages in model.messages:
        assert "banana" not in json.dumps(messages[1].content)
    assert [f["json_schema"]["name"] for f in model.response_formats] == [
        "produce_id",
        "apple_stage",
    ]


def test_an_invalid_pass_is_retried_once_with_the_same_request(api):
    client, _, _, models, _ = api
    model = Model([ai({"produce": "pear"}), ai(PASS1), ai(STAGE)])
    models.append(model)
    response = upload(client)
    assert response.status_code == 200
    assert model.messages[1] == model.messages[0]
    assert len(model.messages) == 3
