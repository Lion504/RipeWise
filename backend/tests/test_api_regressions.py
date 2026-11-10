"""Regression checks at the upload/model/provider and persisted API boundaries."""

import base64
import io
import json

import anyio
import httpx
import pytest
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage, ToolMessage
from openai import APIConnectionError
from PIL import Image, ImageDraw

from app.config import Settings, get_settings
from app.db import get_latest_guide, init_db, insert_guide, seed_guides
from app.db.guides import GuideIn
from app.dependencies import get_db
from app.main import create_app
from app.services.inference import ASSESSMENT_RESPONSE_FORMAT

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
    """A yellow photo with brown stripes: enough detail to pass the photo check."""
    img = Image.new("RGB", (128, 128), "yellow")
    draw = ImageDraw.Draw(img)
    for x in range(0, 128, 8):
        draw.line([(x, 0), (x, 127)], fill=(120, 80, 20), width=2)
    buffer = io.BytesIO()
    img.save(buffer, format=fmt)
    return buffer.getvalue()


class Model:
    def __init__(self, responses):
        self.responses = list(responses)
        self.messages = []
        self.tool_choices = []
        self.tool_sets = []
        self.response_formats = []

    def bind_tools(self, tools, *, tool_choice=None):
        return BoundModel(self, tools, tool_choice or "auto")

    def bind(self, *, tool_choice, response_format=None):
        return BoundModel(self, [], tool_choice, response_format)

    async def invoke(self, messages, tools, tool_choice, response_format):
        self.messages.append(list(messages))
        self.tool_choices.append(tool_choice)
        self.tool_sets.append(tuple(tool.name for tool in tools))
        self.response_formats.append(response_format)
        response = self.responses.pop(0)
        if isinstance(response, Exception):
            raise response
        if callable(response):
            return await response(messages)
        return response


class BoundModel:
    def __init__(self, model, tools, tool_choice, response_format=None):
        self.model = model
        self.tools = tuple(tools)
        self.tool_choice = tool_choice
        self.response_format = response_format

    async def ainvoke(self, messages):
        return await self.model.invoke(
            messages, self.tools, self.tool_choice, self.response_format
        )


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


def test_decoded_png_reaches_model_as_shrunk_jpeg_despite_declared_jpeg(api):
    client, _, _, models, _ = api
    model = Model([AIMessage(content=json.dumps(MODEL_FIELDS))])
    models.append(model)
    png = image_bytes("PNG")
    response = upload(client, png, mime="image/jpeg")
    assert response.status_code == 200
    human = model.messages[0][1]
    url = human.content[1]["image_url"]["url"]
    prefix, encoded = url.split(",", 1)
    # Every photo reaches the model as a JPEG prepared by the backend.
    assert prefix == "data:image/jpeg;base64"
    with Image.open(io.BytesIO(base64.b64decode(encoded))) as sent:
        assert sent.format == "JPEG"
        assert sent.size == (128, 128)
    assert response.json()["guide"] is None
    assert (
        client.get(f"/api/v1/scans/{response.json()['id']}").json() == response.json()
    )


def tool_request(stage="ripe"):
    return AIMessage(
        content="",
        tool_calls=[
            {"name": "get_produce_guide", "args": {"stage": stage}, "id": "guide1"}
        ],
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
    ids=["valid_final", "malformed_final", "missing_final_limitations"],
)
def test_tool_batch_requires_final_assessment_before_persistence(
    api, final_content, expected_status
):
    client, conn, _, models, _ = api
    guide = get_latest_guide(conn, "banana-selection")

    async def final(messages):
        if model.tool_choices[-1] != "none" or model.tool_sets[-1]:
            # The local template can emit tool syntax as ordinary text when
            # schemas remain, even when the request says tool_choice="none".
            return AIMessage(
                content="<tool_call><function=get_scan_history></function></tool_call>"
            )
        evidence = [m for m in messages if isinstance(m, ToolMessage)]
        assert len(evidence) == 1
        assert json.loads(evidence[0].content)["guide"] == {
            "id": guide.id,
            "version": guide.version,
        }
        return AIMessage(content=final_content)

    model = Model([tool_request(), final])
    models.append(model)
    response = upload(client)
    assert response.status_code == expected_status
    assert len(model.messages) == 2
    assert model.tool_choices == ["auto", "none"]
    assert set(model.tool_sets[0]) == {"get_produce_guide"}
    assert model.tool_sets[1] == ()
    assert model.response_formats == [None, ASSESSMENT_RESPONSE_FORMAT]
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


def test_scan_retains_actual_tool_guide_when_latest_changes_before_final_reply(api):
    client, conn, _, models, _ = api
    used = get_latest_guide(conn, "banana-selection")

    async def final(messages):
        evidence = [m for m in messages if isinstance(m, ToolMessage)]
        assert json.loads(evidence[0].content)["guide"]["version"] == used.version
        insert_guide(
            conn,
            GuideIn(
                guide_key="banana-selection",
                version="3",
                produce="banana",
                title="Newer guide after tool response",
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

    models.append(Model([tool_request(), final]))
    response = upload(client)
    assert response.status_code == 200
    assert response.json()["guide"] == {"id": used.id, "version": used.version}
    assert client.get("/api/v1/guides/banana").json()["version"] == "3"
    assert (
        client.get(f"/api/v1/scans/{response.json()['id']}").json()["guide"]
        == response.json()["guide"]
    )


@pytest.mark.parametrize(
    "status,produce,stage,expected_guide",
    [
        ("assessed", "banana", "not-a-stage", False),
        ("unclear", "banana", "ripe", True),
        ("unclear", None, "ripe", False),
        ("unsupported", None, "ripe", False),
    ],
)
def test_tool_provenance_obeys_final_recognition_and_actual_success(
    api, status, produce, stage, expected_guide
):
    client, _, _, models, _ = api
    payload = {**MODEL_FIELDS, "status": status, "produce": produce}
    if status != "assessed":
        payload.update(ripeness=None, visible_condition=None)
    models.append(Model([tool_request(stage), AIMessage(content=json.dumps(payload))]))
    response = upload(client)
    assert response.status_code == 200
    assert (response.json()["guide"] is not None) is expected_guide
    assert client.get(f"/api/v1/scans/{response.json()['id']}").status_code == 200


def test_empty_guide_tool_result_does_not_claim_a_used_reference(api):
    client, conn, _, models, _ = api
    conn.execute("DELETE FROM guide_points")
    conn.commit()
    models.append(Model([tool_request(), AIMessage(content=json.dumps(MODEL_FIELDS))]))
    response = upload(client)
    assert response.status_code == 200
    assert response.json()["guide"] is None
    assert client.get(f"/api/v1/scans/{response.json()['id']}").json()["guide"] is None


def test_overall_deadline_covers_both_model_turns_and_does_not_save(api):
    client, _, settings, models, _ = api
    settings.model_timeout_seconds = 0.12

    async def first(messages):
        await anyio.sleep(0.08)
        return tool_request()

    async def second(messages):
        assert any(isinstance(m, ToolMessage) for m in messages)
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
    assert model.response_formats == [None]


def test_invalid_direct_answer_is_retried_once_with_the_answer_schema(api):
    client, _, _, models, _ = api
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
    assert response.json()["guide"] is None  # no tool was called
    assert model.tool_choices == ["auto", "none"]
    assert model.tool_sets[1] == ()
    assert model.response_formats == [None, ASSESSMENT_RESPONSE_FORMAT]
    assert model.messages[1] == model.messages[0]  # broken answer is not resent
    assert client.get("/api/v1/scans").json()["total"] == 1


def test_repeated_tool_calls_run_once_and_are_capped(api):
    """A looping model once asked for the same guide lookup about 100 times."""
    client, _, _, models, _ = api
    repeated = [
        {"name": "get_produce_guide", "args": {"stage": "ripe"}, "id": f"c{i}"}
        for i in range(100)
    ]
    distinct = [
        {"name": "get_produce_guide", "args": {"stage": stage}, "id": f"d{n}"}
        for n, stage in enumerate(["unripe", "turning", "overripe", "ripe"])
    ]
    model = Model(
        [
            AIMessage(content="", tool_calls=repeated + distinct),
            AIMessage(content=json.dumps(MODEL_FIELDS)),
        ]
    )
    models.append(model)
    response = upload(client)
    assert response.status_code == 200
    assert response.json()["guide"] is not None
    final_messages = model.messages[1]
    sent_calls = [m for m in final_messages if isinstance(m, AIMessage)][0].tool_calls
    results = [m for m in final_messages if isinstance(m, ToolMessage)]
    # The duplicate ripe call is dropped; the cap keeps the first three calls.
    assert [c["args"]["stage"] for c in sent_calls] == ["ripe", "unripe", "turning"]
    assert [m.tool_call_id for m in results] == ["c0", "d0", "d1"]


def test_unreadable_photo_is_answered_as_unclear_without_the_model(api):
    client, _, _, models, _ = api
    model = Model([])  # any model call would fail: no replies configured
    models.append(model)
    dark = io.BytesIO()
    Image.new("RGB", (128, 128), (10, 10, 10)).save(dark, format="JPEG")
    response = upload(client, dark.getvalue())
    assert response.status_code == 200
    scan = response.json()
    assert scan["status"] == "unclear"
    assert scan["ripeness"] is None and scan["guide"] is None
    assert "too dark" in scan["observations"][0]
    assert model.messages == []
    assert client.get(f"/api/v1/scans/{scan['id']}").json() == scan


def test_large_photo_reaches_the_model_shrunk(api):
    client, _, _, models, _ = api
    model = Model([AIMessage(content=json.dumps(MODEL_FIELDS))])
    models.append(model)
    big = Image.new("RGB", (1600, 1200), "yellow")
    draw = ImageDraw.Draw(big)
    for x in range(0, 1600, 40):
        draw.line([(x, 0), (x, 1199)], fill=(120, 80, 20), width=6)
    buffer = io.BytesIO()
    big.save(buffer, format="JPEG")
    assert upload(client, buffer.getvalue()).status_code == 200
    url = model.messages[0][1].content[1]["image_url"]["url"]
    with Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1]))) as sent:
        assert sent.size == (768, 576)


def test_rule_breaking_final_answer_is_rejected_and_not_saved(api, caplog):
    client, _, _, models, _ = api
    unsafe = {**MODEL_FIELDS, "selection_note": "It is not safe to eat."}
    models.append(Model([tool_request(), AIMessage(content=json.dumps(unsafe))]))
    response = upload(client)
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "INVALID_MODEL_RESPONSE"
    assert "Answer broke label rules: food_safety" in caplog.text
    assert_no_scan(client)


def test_rule_breaking_direct_answer_gets_the_schema_retry(api):
    client, _, _, models, _ = api
    advice = {**MODEL_FIELDS, "selection_note": "A good candidate for consumption."}
    model = Model(
        [
            AIMessage(content=json.dumps(advice)),
            AIMessage(content=json.dumps(MODEL_FIELDS)),
        ]
    )
    models.append(model)
    response = upload(client)
    assert response.status_code == 200
    assert response.json()["selection_note"] == MODEL_FIELDS["selection_note"]
    assert len(model.messages) == 2
