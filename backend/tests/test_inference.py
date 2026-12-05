"""Tests for the inference coordinator, the LangChain integration and the stored guide."""

import hashlib
import io
import json
import sqlite3
from typing import Any

import pytest
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage
from openai import APIConnectionError, APITimeoutError
from PIL import Image
from pydantic import ValidationError

from app.config import Settings, get_settings
from app.db import get_latest_guide, init_db, seed_guides
from app.dependencies import get_db
from app.errors import (
    InvalidModelResponseError,
    ModelTimeoutError,
    ModelUnavailableError,
)
from app.main import create_app
from app.schemas import CONDITION_LABELS, RIPENESS_LABELS, STATUSES, GuideRef
from app.services.inference import (
    ASSESSMENT_RESPONSE_FORMAT,
    MAX_ITEMS,
    SCAN_PROMPT,
    SCAN_RESPONSE_FORMAT,
    execute_langchain_inference,
    extract_json_from_text,
    generate_mock_scan,
)

# Recorded from the tested "simple" setup (app.eval_experiments) before the move.
TESTED_PROMPT_SHA256 = (
    "91db4d14df5b285dcbb4877c338a32304aacec8ae2c312f193d1cd37205716b7"
)

VALID_ANSWER = {
    "status": "assessed",
    "produce": "banana",
    "ripeness": "ripe",
    "visible_condition": "no_obvious_defects",
    "observations": ["Even yellow peel visible."],
    "selection_note": "The visible peel is evenly yellow.",
    "limitations": ["Surface assessment only."],
}


PROMPT_TEXT = "Assess this banana produce photo."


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
    """Mock LangChain chat model: records bind() arguments and scripted answers."""

    def __init__(self, responses: list[Any]):
        self.responses = list(responses)
        self.invocations: list[Any] = []
        self.bound: list[dict[str, Any]] = []

    def bind(self, **kwargs):
        self.bound.append(kwargs)
        return self

    async def ainvoke(self, messages: list[Any]) -> AIMessage:
        self.invocations.append(messages)
        if not self.responses:
            raise RuntimeError("MockLLM ran out of configured responses")
        res = self.responses.pop(0)
        if isinstance(res, Exception):
            raise res
        return res


def answer(**changes) -> AIMessage:
    return AIMessage(content=json.dumps({**VALID_ANSWER, **changes}))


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


def test_scan_prompt_and_format_match_the_tested_setup():
    assert hashlib.sha256(SCAN_PROMPT.encode()).hexdigest() == TESTED_PROMPT_SHA256
    assert "Tool Usage" not in SCAN_PROMPT
    assert "get_produce_guide" not in SCAN_PROMPT
    assert SCAN_RESPONSE_FORMAT["json_schema"]["name"] == "banana_assessment_strict"


def test_strict_format_ties_each_status_to_its_allowed_labels():
    branches = {
        branch["properties"]["status"]["const"]: branch
        for branch in SCAN_RESPONSE_FORMAT["json_schema"]["schema"]["anyOf"]
    }
    assert set(branches) == {"assessed", "unclear", "unsupported"}
    assert branches["unsupported"]["properties"]["produce"] == {"type": "null"}
    assert branches["unsupported"]["properties"]["ripeness"] == {"type": "null"}
    assert (
        set(branches["assessed"]["properties"]["ripeness"]["enum"]) == RIPENESS_LABELS
    )
    for branch in branches.values():
        assert "pattern" not in json.dumps(branch)


def test_generate_mock_scan(db_conn: sqlite3.Connection):
    scan = generate_mock_scan(db_conn, duration_ms=50)
    assert scan.status == "assessed"
    assert scan.produce == "banana"
    assert scan.inference.mode == "mock"
    assert scan.inference.model is None
    assert scan.guide is not None
    assert scan.guide.id == "banana-selection"


@pytest.mark.anyio
async def test_execute_langchain_inference_direct_response(db_conn: sqlite3.Connection):
    settings = Settings(model_mode="model", model_name="qwen3.5-0.8b")
    fake_llm = MockLLM(responses=[answer(limitations=["Surface assessment only."])])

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
async def test_first_call_binds_only_the_scan_format_and_no_tools(
    db_conn: sqlite3.Connection,
):
    settings = Settings(model_mode="model")
    fake_llm = MockLLM(responses=[answer()])

    await execute_langchain_inference(
        db_conn, make_test_image_bytes(), "banana", settings, llm=fake_llm
    )

    assert fake_llm.bound == [{"response_format": SCAN_RESPONSE_FORMAT}]
    system, human = fake_llm.invocations[0]
    assert system.content == SCAN_PROMPT
    assert human.content[0]["text"] == PROMPT_TEXT
    assert human.content[1]["image_url"]["url"].startswith("data:image/jpeg;base64,")


@pytest.mark.anyio
async def test_valid_ripe_answer_gets_the_stored_ripe_guide(
    db_conn: sqlite3.Connection,
):
    settings = Settings(model_mode="model")
    latest = get_latest_guide(db_conn, "banana-selection")
    fake_llm = MockLLM(responses=[answer(ripeness="ripe")])

    scan = await execute_langchain_inference(
        db_conn, make_test_image_bytes(), None, settings, llm=fake_llm
    )

    assert scan.guide == GuideRef(id=latest.id, version=latest.version)
    assert len(fake_llm.invocations) == 1


@pytest.mark.anyio
async def test_assessed_answer_without_stored_points_has_no_guide(
    db_conn: sqlite3.Connection,
):
    settings = Settings(model_mode="model")
    db_conn.execute("DELETE FROM guide_points")
    db_conn.commit()
    fake_llm = MockLLM(responses=[answer(ripeness="ripe")])

    scan = await execute_langchain_inference(
        db_conn, make_test_image_bytes(), None, settings, llm=fake_llm
    )

    assert scan.status == "assessed"
    assert scan.guide is None


@pytest.mark.anyio
@pytest.mark.parametrize(
    "changes",
    [
        {
            "status": "unsupported",
            "produce": None,
            "ripeness": None,
            "visible_condition": None,
        },
        {
            "status": "unclear",
            "produce": "banana",
            "ripeness": None,
            "visible_condition": None,
        },
    ],
    ids=["unsupported", "unclear_banana"],
)
async def test_unsupported_or_unclear_answer_has_no_guide(
    db_conn: sqlite3.Connection, changes
):
    settings = Settings(model_mode="model")
    fake_llm = MockLLM(responses=[answer(**changes)])

    scan = await execute_langchain_inference(
        db_conn, make_test_image_bytes(), None, settings, llm=fake_llm
    )

    assert scan.status == changes["status"]
    assert scan.guide is None
    assert len(fake_llm.invocations) == 1


@pytest.mark.anyio
async def test_invalid_then_valid_answer_succeeds_with_exactly_two_calls(
    db_conn: sqlite3.Connection,
):
    settings = Settings(model_mode="model")
    broken = answer(limitations="Only the outside is visible.")
    fake_llm = MockLLM(responses=[broken, answer()])

    scan = await execute_langchain_inference(
        db_conn, make_test_image_bytes(), "banana", settings, llm=fake_llm
    )

    assert scan.limitations == VALID_ANSWER["limitations"]
    assert len(fake_llm.invocations) == 2
    assert fake_llm.invocations[1] == fake_llm.invocations[0]  # same request, resent
    assert fake_llm.bound == [
        {"response_format": SCAN_RESPONSE_FORMAT}
    ]  # bound once, reused


@pytest.mark.anyio
async def test_invalid_twice_raises_invalid_model_response(db_conn: sqlite3.Connection):
    settings = Settings(model_mode="model")
    fake_llm = MockLLM(
        responses=[AIMessage(content="not json"), AIMessage(content="still not json")]
    )

    with pytest.raises(InvalidModelResponseError):
        await execute_langchain_inference(
            db_conn, make_test_image_bytes(), None, settings, llm=fake_llm
        )
    assert len(fake_llm.invocations) == 2


@pytest.mark.anyio
async def test_blank_selection_note_counts_as_invalid_and_is_retried(
    db_conn: sqlite3.Connection,
):
    settings = Settings(model_mode="model")
    fake_llm = MockLLM(responses=[answer(selection_note="   "), answer()])

    scan = await execute_langchain_inference(
        db_conn, make_test_image_bytes(), None, settings, llm=fake_llm
    )

    assert scan.selection_note == VALID_ANSWER["selection_note"]
    assert len(fake_llm.invocations) == 2


@pytest.mark.anyio
async def test_connection_failure_is_unavailable(db_conn: sqlite3.Connection):
    settings = Settings(model_mode="model")
    fake_llm = MockLLM(responses=[APIConnectionError(request=None)])

    with pytest.raises(ModelUnavailableError):
        await execute_langchain_inference(
            db_conn, make_test_image_bytes(), None, settings, llm=fake_llm
        )


@pytest.mark.anyio
async def test_timeout_is_model_timeout(db_conn: sqlite3.Connection):
    settings = Settings(model_mode="model")
    fake_llm = MockLLM(responses=[APITimeoutError(request=None)])

    with pytest.raises(ModelTimeoutError):
        await execute_langchain_inference(
            db_conn, make_test_image_bytes(), None, settings, llm=fake_llm
        )


@pytest.mark.anyio
async def test_chat_model_gets_token_cap_and_thinking_budget(
    db_conn: sqlite3.Connection, monkeypatch
):
    constructed: list[dict[str, Any]] = []

    def factory(**kwargs):
        constructed.append(kwargs)
        return MockLLM(responses=[answer()])

    monkeypatch.setattr("app.services.inference.ChatOpenAI", factory)
    settings = Settings(
        _env_file=None,
        model_mode="model",
        model_max_tokens=1024,
        model_thinking_budget=256,
    )

    await execute_langchain_inference(db_conn, make_test_image_bytes(), None, settings)

    kwargs = constructed[0]
    assert kwargs["max_tokens"] == 1024
    assert kwargs["extra_body"] == {
        "lora": [{"id": i, "scale": 0} for i in range(4)],
        "cache_prompt": False,
        "chat_template_kwargs": {"enable_thinking": True},
        "thinking_budget_tokens": 256,
    }
    assert kwargs["max_retries"] == 0


@pytest.mark.anyio
async def test_chat_model_sends_thinking_off_without_budget(
    db_conn: sqlite3.Connection, monkeypatch
):
    constructed: list[dict[str, Any]] = []

    def factory(**kwargs):
        constructed.append(kwargs)
        return MockLLM(responses=[answer()])

    monkeypatch.setattr("app.services.inference.ChatOpenAI", factory)
    settings = Settings(
        _env_file=None,
        model_mode="model",
        model_thinking=False,
        model_thinking_budget=256,
    )

    await execute_langchain_inference(db_conn, make_test_image_bytes(), None, settings)

    kwargs = constructed[0]
    assert kwargs["extra_body"] == {
        "lora": [{"id": i, "scale": 0} for i in range(4)],
        "cache_prompt": False,
        "chat_template_kwargs": {"enable_thinking": False},
    }
    assert "thinking_budget_tokens" not in kwargs["extra_body"]


def test_settings_thinking_defaults_on():
    assert Settings(_env_file=None).model_thinking is True


def test_settings_parse_model_thinking_from_env(monkeypatch):
    monkeypatch.setenv("MODEL_THINKING", "false")
    assert Settings(_env_file=None).model_thinking is False


@pytest.mark.anyio
async def test_chat_model_sends_no_thinking_settings_without_budget(
    db_conn: sqlite3.Connection, monkeypatch
):
    constructed: list[dict[str, Any]] = []

    def factory(**kwargs):
        constructed.append(kwargs)
        return MockLLM(responses=[answer()])

    monkeypatch.setattr("app.services.inference.ChatOpenAI", factory)
    settings = Settings(_env_file=None, model_mode="model", model_thinking_budget=None)

    await execute_langchain_inference(db_conn, make_test_image_bytes(), None, settings)

    assert constructed[0]["max_tokens"] == settings.model_max_tokens
    # Only the add-ons-off and no-cache settings; nothing about thinking.
    assert constructed[0]["extra_body"] == {
        "lora": [{"id": i, "scale": 0} for i in range(4)],
        "cache_prompt": False,
    }


def test_settings_reject_thinking_budget_not_below_max_tokens():
    with pytest.raises(ValidationError, match="model_thinking_budget"):
        Settings(_env_file=None, model_max_tokens=512, model_thinking_budget=512)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, model_max_tokens=512, model_thinking_budget=600)
    assert (
        Settings(
            _env_file=None, model_max_tokens=512, model_thinking_budget=511
        ).model_thinking_budget
        == 511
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


@pytest.mark.anyio
@pytest.mark.parametrize("expected_produce", ["banana", None])
async def test_produce_hint_is_never_sent_to_the_model(
    db_conn: sqlite3.Connection, expected_produce
):
    settings = Settings(model_mode="model")
    fake_llm = MockLLM(responses=[answer()])

    await execute_langchain_inference(
        db_conn, make_test_image_bytes(), expected_produce, settings, llm=fake_llm
    )

    _, human = fake_llm.invocations[0]
    assert human.content[0]["text"] == PROMPT_TEXT
    assert "hint" not in json.dumps(human.content)


@pytest.mark.anyio
async def test_guide_lookup_error_propagates_after_a_valid_first_answer(
    db_conn: sqlite3.Connection, monkeypatch
):
    def broken(*args, **kwargs):
        raise sqlite3.OperationalError("database is locked")

    monkeypatch.setattr("app.services.inference.find_guide_points", broken)
    fake_llm = MockLLM(responses=[answer(), answer()])

    with pytest.raises(sqlite3.OperationalError):
        await execute_langchain_inference(
            db_conn,
            make_test_image_bytes(),
            None,
            Settings(model_mode="model"),
            llm=fake_llm,
        )
    assert len(fake_llm.invocations) == 1


@pytest.mark.anyio
async def test_guide_lookup_error_propagates_after_invalid_then_valid(
    db_conn: sqlite3.Connection, monkeypatch
):
    def broken(*args, **kwargs):
        raise sqlite3.OperationalError("database is locked")

    monkeypatch.setattr("app.services.inference.find_guide_points", broken)
    fake_llm = MockLLM(responses=[answer(selection_note=" "), answer()])

    with pytest.raises(sqlite3.OperationalError):
        await execute_langchain_inference(
            db_conn,
            make_test_image_bytes(),
            None,
            Settings(model_mode="model"),
            llm=fake_llm,
        )
    assert len(fake_llm.invocations) == 2
