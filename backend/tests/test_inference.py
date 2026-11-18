"""Tests for inference coordinator, LangChain integration, and tool calling."""

import io
import json
import sqlite3
from typing import Any

import pytest
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage
from openai import APIConnectionError, APITimeoutError
from PIL import Image

from app.config import Settings, get_settings
from app.db import init_db, save_scan, seed_guides
from app.dependencies import get_db
from app.errors import (
    InvalidModelResponseError,
    ModelTimeoutError,
    ModelUnavailableError,
)
from app.main import create_app
from app.schemas import (
    CONDITION_LABELS,
    PRODUCE_GUIDE_KEYS,
    RIPENESS_LABELS,
    STATUSES,
)
from app.services.inference import (
    ASSESSMENT_RESPONSE_FORMAT,
    MAX_ITEMS,
    execute_langchain_inference,
    extract_json_from_text,
    generate_mock_scan,
)


def make_test_image_bytes() -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (80, 80), color=(255, 255, 0))
    img.save(buf, format="JPEG")
    return buf.getvalue()


@pytest.fixture
def db_conn():
    conn = init_db(":memory:")
    seed_guides(conn)
    yield conn
    conn.close()


class MockLLM:
    """Mock LangChain chat model simulating responses and tool calls."""

    def __init__(self, responses: list[AIMessage]):
        self.responses = list(responses)
        self.invocations: list[Any] = []

    def bind_tools(self, tools: list[Any], *, tool_choice=None):
        return MockBinding(self, tools, tool_choice or "auto")

    def bind(self, *, tool_choice, response_format=None):
        return MockBinding(self, [], tool_choice)

    async def ainvoke(self, messages: list[Any]) -> AIMessage:
        self.invocations.append(messages)
        if not self.responses:
            raise RuntimeError("MockLLM ran out of configured responses")
        res = self.responses.pop(0)
        if isinstance(res, Exception):
            raise res
        return res


class MockBinding:
    def __init__(self, model, tools, tool_choice):
        self.model = model
        self.tools = tuple(tools)
        self.tool_choice = tool_choice

    async def ainvoke(self, messages):
        return await self.model.ainvoke(messages)


def test_extract_json_from_text_plain():
    raw = '{"status": "assessed", "produce": "banana"}'
    assert extract_json_from_text(raw) == {"status": "assessed", "produce": "banana"}


def test_extract_json_from_text_markdown():
    raw = """Here is the assessment:
```json
{
  "status": "assessed",
  "produce": "banana"
}
```
Hope this helps!"""
    assert extract_json_from_text(raw) == {"status": "assessed", "produce": "banana"}


def test_extract_json_from_text_invalid():
    with pytest.raises(InvalidModelResponseError):
        extract_json_from_text("This is not JSON at all.")


def test_answer_schema_matches_the_label_vocabulary():
    schema = ASSESSMENT_RESPONSE_FORMAT["json_schema"]["schema"]
    props = schema["properties"]
    assert ASSESSMENT_RESPONSE_FORMAT["type"] == "json_schema"
    assert schema["additionalProperties"] is False
    assert set(schema["required"]) == set(props)
    assert set(props["status"]["enum"]) == STATUSES
    assert set(props["ripeness"]["anyOf"][0]["enum"]) == RIPENESS_LABELS
    assert set(props["visible_condition"]["anyOf"][0]["enum"]) == CONDITION_LABELS
    for field in ("observations", "limitations"):
        assert props[field]["type"] == "array"
        assert props[field]["minItems"] == 1
        assert props[field]["maxItems"] == MAX_ITEMS


def test_generate_mock_scan(db_conn: sqlite3.Connection):
    scan = generate_mock_scan(db_conn, duration_ms=50)
    assert scan.status == "assessed"
    assert scan.produce == "banana"
    assert scan.inference.mode == "mock"
    assert scan.inference.model is None
    assert scan.guide is not None
    assert scan.guide.id == "banana-selection"


@pytest.mark.parametrize("produce", ["banana", "apple", "tomato"])
def test_generate_mock_scan_per_item(db_conn: sqlite3.Connection, produce: str):
    scan = generate_mock_scan(db_conn, produce=produce)
    assert scan.status == "assessed"
    assert scan.produce == produce
    assert scan.inference.mode == "mock"
    assert scan.guide is not None
    assert scan.guide.id == PRODUCE_GUIDE_KEYS[produce]
    assert save_scan(db_conn, scan).guide.id == PRODUCE_GUIDE_KEYS[produce]


@pytest.mark.anyio
async def test_execute_langchain_inference_direct_response(db_conn: sqlite3.Connection):
    settings = Settings(model_mode="model", model_name="qwen3.5-0.8b")
    expected_payload = {
        "status": "assessed",
        "produce": "banana",
        "ripeness": "ripe",
        "visible_condition": "no_obvious_defects",
        "observations": ["Even yellow peel visible."],
        "selection_note": "The visible peel is evenly yellow.",
        "limitations": ["Surface assessment only."],
    }
    fake_llm = MockLLM(responses=[AIMessage(content=json.dumps(expected_payload))])

    image_bytes = make_test_image_bytes()
    scan = await execute_langchain_inference(
        db_conn, image_bytes, "banana", settings, llm=fake_llm
    )

    assert scan.status == "assessed"
    assert scan.produce == "banana"
    assert scan.ripeness == "ripe"
    assert scan.inference.mode == "model"
    assert scan.inference.model == "qwen3.5-0.8b"
    assert scan.inference.duration_ms >= 0


@pytest.mark.anyio
async def test_execute_langchain_inference_with_tool_call(db_conn: sqlite3.Connection):
    settings = Settings(model_mode="model", model_name="qwen3.5-0.8b")

    # 1st response: requests get_produce_guide(stage="ripe")
    tool_request = AIMessage(
        content="",
        tool_calls=[
            {
                "name": "get_produce_guide",
                "args": {"stage": "ripe"},
                "id": "call_guide_1",
            }
        ],
    )

    # 2nd response: final assessment JSON after receiving tool output
    final_output = AIMessage(
        content=json.dumps(
            {
                "status": "assessed",
                "produce": "banana",
                "ripeness": "ripe",
                "visible_condition": "minor_defects",
                "observations": ["Peel is yellow with light spotting."],
                "selection_note": "Ripe banana according to USDA guide.",
                "limitations": ["Visual only."],
            }
        )
    )

    fake_llm = MockLLM(responses=[tool_request, final_output])
    image_bytes = make_test_image_bytes()

    scan = await execute_langchain_inference(
        db_conn, image_bytes, "banana", settings, llm=fake_llm
    )

    assert scan.status == "assessed"
    assert scan.ripeness == "ripe"
    assert len(fake_llm.invocations) == 2  # Verified tool calling loop executed


@pytest.mark.anyio
@pytest.mark.parametrize("produce", ["banana", "apple", "tomato"])
async def test_matching_guide_is_kept_so_scan_saves(
    db_conn: sqlite3.Connection, produce: str
):
    settings = Settings(model_mode="model", model_name="qwen3.5-0.8b")
    tool_request = AIMessage(
        content="",
        tool_calls=[
            {
                "name": "get_produce_guide",
                "args": {"stage": "ripe", "produce": produce},
                "id": "call_guide_1",
            }
        ],
    )
    final_output = AIMessage(
        content=json.dumps(
            {
                "status": "assessed",
                "produce": produce,
                "ripeness": "ripe",
                "visible_condition": "no_obvious_defects",
                "observations": ["Even color with no visible bruising."],
                "selection_note": "The visible skin looks firm and even.",
                "limitations": ["Visual only."],
            }
        )
    )
    fake_llm = MockLLM(responses=[tool_request, final_output])

    scan = await execute_langchain_inference(
        db_conn, make_test_image_bytes(), None, settings, llm=fake_llm
    )

    assert scan.produce == produce
    assert scan.guide is not None
    assert scan.guide.id == PRODUCE_GUIDE_KEYS[produce]
    saved = save_scan(db_conn, scan)
    assert saved.guide.id == PRODUCE_GUIDE_KEYS[produce]


@pytest.mark.anyio
async def test_mismatched_guide_is_dropped_so_scan_saves(
    db_conn: sqlite3.Connection,
):
    settings = Settings(model_mode="model", model_name="qwen3.5-0.8b")
    # The tool defaults to the banana guide, but the model answers "apple".
    tool_request = AIMessage(
        content="",
        tool_calls=[
            {
                "name": "get_produce_guide",
                "args": {"stage": "ripe"},
                "id": "call_guide_1",
            }
        ],
    )
    final_output = AIMessage(
        content=json.dumps(
            {
                "status": "assessed",
                "produce": "apple",
                "ripeness": "ripe",
                "visible_condition": "no_obvious_defects",
                "observations": ["Red skin with no visible bruising."],
                "selection_note": "The visible skin looks firm and even.",
                "limitations": ["Visual only."],
            }
        )
    )
    fake_llm = MockLLM(responses=[tool_request, final_output])

    scan = await execute_langchain_inference(
        db_conn, make_test_image_bytes(), None, settings, llm=fake_llm
    )

    assert scan.produce == "apple"
    assert scan.guide is None
    assert save_scan(db_conn, scan).produce == "apple"


@pytest.mark.anyio
async def test_execute_langchain_inference_connection_failure(
    db_conn: sqlite3.Connection,
):
    settings = Settings(model_mode="model")
    fake_llm = MockLLM(responses=[APIConnectionError(request=None)])

    with pytest.raises(ModelUnavailableError):
        await execute_langchain_inference(
            db_conn, make_test_image_bytes(), None, settings, llm=fake_llm
        )


@pytest.mark.anyio
async def test_execute_langchain_inference_timeout(db_conn: sqlite3.Connection):
    settings = Settings(model_mode="model")
    fake_llm = MockLLM(responses=[APITimeoutError(request=None)])

    with pytest.raises(ModelTimeoutError):
        await execute_langchain_inference(
            db_conn, make_test_image_bytes(), None, settings, llm=fake_llm
        )


def test_api_endpoint_model_mode_unavailable(db_conn: sqlite3.Connection, monkeypatch):
    """Verify POST /api/v1/scans returns HTTP 503 when local model server is down."""
    app = create_app()

    def override_settings():
        return Settings(
            model_mode="model",
            model_base_url="http://unused-model.invalid/v1",
        )

    def override_db():
        yield db_conn

    fake_llm = MockLLM(responses=[APIConnectionError(request=None)])
    monkeypatch.setattr("app.services.inference.ChatOpenAI", lambda **kwargs: fake_llm)
    app.dependency_overrides[get_settings] = override_settings
    app.dependency_overrides[get_db] = override_db
    client = TestClient(app)

    response = client.post(
        "/api/v1/scans",
        files={"image": ("banana.jpg", make_test_image_bytes(), "image/jpeg")},
    )
    assert response.status_code == 503
    data = response.json()
    assert data["error"]["code"] == "MODEL_UNAVAILABLE"
    assert data["error"]["retryable"] is True
