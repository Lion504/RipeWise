"""Tests for the two-pass add-on scan and the three-fruit mock scan."""

import io
import json
import sqlite3
from typing import Any

import anyio
import httpx
import pytest
from langchain_core.messages import AIMessage
from langchain_openai import ChatOpenAI
from openai import APIConnectionError, APITimeoutError
from PIL import Image

from app.config import Settings
from app.db import init_db, save_scan, seed_guides
from app.errors import (
    InvalidModelResponseError,
    ModelTimeoutError,
    ModelUnavailableError,
)
from app.schemas import (
    PRODUCE_GUIDE_KEYS,
    RIPENESS_LABELS,
)
from app.services.addon_prompts import (
    PASS1_FORMAT,
    PASS1_PROMPT,
    PASS1_USER,
    STAGE_TO_RIPENESS,
    STAGE_USER,
    stage_format,
    stage_prompt,
)
from app.services.inference import (
    ADDON_MODEL_LABEL,
    execute_addon_inference,
    generate_mock_scan,
    run_inference,
)
from app.services.scan_graph import execute_graph_inference

# Every test here runs against both flows: they must make the same model calls
# and return the same scans.
SCAN_FLOWS = {"pipeline": execute_addon_inference, "graph": execute_graph_inference}
scan_photo = execute_addon_inference


@pytest.fixture(autouse=True, params=list(SCAN_FLOWS))
def scan_flow(request, monkeypatch):
    monkeypatch.setitem(globals(), "scan_photo", SCAN_FLOWS[request.param])
    return request.param


# Recorded from the tested "simple" setup (app.eval_experiments) before the move.
TESTED_PROMPT_SHA256 = (
    "91db4d14df5b285dcbb4877c338a32304aacec8ae2c312f193d1cd37205716b7"
)

DISCLAIMER = "Visible condition (bruises, decay) is not checked by this model."


def make_test_image_bytes() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (64, 64), "yellow").save(buffer, format="JPEG")
    return buffer.getvalue()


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
        self._current: dict[str, Any] = {}

    def bind(self, **kwargs):
        self.bound.append(kwargs)
        bound = _Bound(self, kwargs)
        return bound


class _Bound:
    def __init__(self, parent: MockLLM, kwargs: dict[str, Any]):
        self.parent = parent
        self.kwargs = kwargs

    async def ainvoke(self, messages: list[Any]) -> AIMessage:
        parent = self.parent
        parent.invocations.append((self.kwargs, messages))
        if not parent.responses:
            raise RuntimeError("MockLLM ran out of configured responses")
        res = parent.responses.pop(0)
        if isinstance(res, Exception):
            raise res
        return res


def reply(**fields) -> AIMessage:
    return AIMessage(content=json.dumps(fields))


async def scan_with(db_conn, responses, expected=None, settings=None):
    llm = MockLLM(responses)
    scan = await scan_photo(
        db_conn,
        make_test_image_bytes(),
        expected,
        settings
        or Settings(_env_file=None, model_mode="model", model_scan_guide_tool=False),
        llm=llm,
    )
    return scan, llm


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
@pytest.mark.parametrize("produce", ["banana", "apple", "tomato"])
async def test_mock_mode_runs_no_model_call(db_conn, produce):
    llm = MockLLM([])
    scan = await run_inference(
        db_conn,
        make_test_image_bytes(),
        produce,
        Settings(_env_file=None, model_mode="mock"),
        llm=llm,
    )
    assert scan.inference.mode == "mock"
    assert scan.produce == produce
    assert llm.invocations == []


# Every add-on stage with the app value it maps to.
STAGE_CASES = [
    (fruit, stage, app_value)
    for fruit, mapping in STAGE_TO_RIPENESS.items()
    for stage, app_value in mapping.items()
]


def test_stage_mapping_table():
    assert STAGE_TO_RIPENESS == {
        "banana": {
            "unripe": "unripe",
            "turning": "turning",
            "ripe": "ripe",
            "overripe": "overripe",
        },
        "apple": {"immature": "unripe", "semi-mature": "turning", "mature": "ripe"},
        "tomato": {"not_yet": "unripe", "ready": "ripe"},
    }
    for mapping in STAGE_TO_RIPENESS.values():
        assert set(mapping.values()) <= RIPENESS_LABELS


@pytest.mark.anyio
@pytest.mark.parametrize(("fruit", "stage", "ripeness"), STAGE_CASES)
async def test_every_stage_maps_to_an_app_ripeness(db_conn, fruit, stage, ripeness):
    scan, llm = await scan_with(
        db_conn, [reply(produce=fruit), reply(stage=stage)], expected=fruit
    )
    assert scan.status == "assessed"
    assert scan.produce == fruit
    assert scan.ripeness == ripeness
    assert scan.visible_condition is None
    assert DISCLAIMER in scan.limitations
    assert scan.observations and scan.selection_note
    assert scan.inference.mode == "model"
    assert scan.inference.model == ADDON_MODEL_LABEL
    assert len(llm.invocations) == 2
    # The stored guide for this produce is attached and the scan saves.
    assert scan.guide is not None
    assert scan.guide.id == PRODUCE_GUIDE_KEYS[fruit]
    assert save_scan(db_conn, scan).guide == scan.guide
    overripe_note = [t for t in scan.limitations if "cannot report overripe" in t]
    assert bool(overripe_note) == (fruit != "banana")


@pytest.mark.anyio
async def test_pass1_none_is_unsupported_without_pass2(db_conn):
    scan, llm = await scan_with(db_conn, [reply(produce="none")], expected="banana")
    assert scan.status == "unsupported"
    assert scan.produce is None
    assert scan.ripeness is None
    assert scan.visible_condition is None
    assert scan.guide is None
    assert len(llm.invocations) == 1
    save_scan(db_conn, scan)


@pytest.mark.anyio
async def test_pass1_unclear_is_unclear_without_produce(db_conn):
    scan, llm = await scan_with(db_conn, [reply(produce="unclear")])
    assert scan.status == "unclear"
    assert scan.produce is None
    assert scan.ripeness is None
    assert scan.guide is None
    assert len(llm.invocations) == 1
    save_scan(db_conn, scan)


@pytest.mark.anyio
@pytest.mark.parametrize("fruit", ["banana", "apple", "tomato"])
async def test_pass2_unclear_keeps_the_produce(db_conn, fruit):
    scan, _ = await scan_with(db_conn, [reply(produce=fruit), reply(stage="unclear")])
    assert scan.status == "unclear"
    assert scan.produce == fruit
    assert scan.ripeness is None
    assert scan.visible_condition is None
    assert scan.guide is None
    save_scan(db_conn, scan)


@pytest.mark.anyio
@pytest.mark.parametrize(
    ("fruit", "lora_id", "stage"),
    [("banana", 1, "ripe"), ("apple", 2, "mature"), ("tomato", 3, "ready")],
)
async def test_each_pass_binds_its_schema_prompt_and_add_on(
    db_conn, fruit, lora_id, stage
):
    _, llm = await scan_with(db_conn, [reply(produce=fruit), reply(stage=stage)])

    (kw1, msgs1), (kw2, msgs2) = llm.invocations
    for kw, fmt, lora in ((kw1, PASS1_FORMAT, 0), (kw2, stage_format(fruit), lora_id)):
        assert kw["response_format"] == fmt
        assert kw["temperature"] == 0
        assert kw["max_tokens"] <= 64
        assert kw["extra_body"] == {
            "chat_template_kwargs": {"enable_thinking": False},
            "lora": [{"id": lora, "scale": 1}],
            "max_tokens": 64,
        }
    assert msgs1[0].content == PASS1_PROMPT
    assert msgs1[1].content[0]["text"] == PASS1_USER
    assert msgs2[0].content == stage_prompt(fruit)
    assert msgs2[1].content[0]["text"] == STAGE_USER
    for msgs in (msgs1, msgs2):
        assert (
            msgs[1].content[1]["image_url"]["url"].startswith("data:image/jpeg;base64,")
        )


@pytest.mark.anyio
async def test_lora_field_reaches_the_http_request_body(db_conn):
    """With the real ChatOpenAI client the add-on id is in each request body."""
    bodies: list[dict[str, Any]] = []
    answers = iter([{"produce": "apple"}, {"stage": "semi-mature"}])

    def handler(request: httpx.Request) -> httpx.Response:
        bodies.append(json.loads(request.content))
        return httpx.Response(
            200,
            json={
                "id": "x",
                "object": "chat.completion",
                "created": 0,
                "model": "qwen3.5-0.8b",
                "choices": [
                    {
                        "index": 0,
                        "finish_reason": "stop",
                        "message": {
                            "role": "assistant",
                            "content": json.dumps(next(answers)),
                        },
                    }
                ],
            },
        )

    llm = ChatOpenAI(
        base_url="http://model.test/v1",
        api_key="not-needed",
        model="qwen3.5-0.8b",
        max_retries=0,
        http_async_client=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
    )
    scan = await scan_photo(
        db_conn,
        make_test_image_bytes(),
        "apple",
        Settings(_env_file=None, model_mode="model", model_scan_guide_tool=False),
        llm=llm,
    )

    assert scan.ripeness == "turning"
    assert [b["lora"] for b in bodies] == [
        [{"id": 0, "scale": 1}],
        [{"id": 2, "scale": 1}],
    ]
    for body, fmt in zip(bodies, [PASS1_FORMAT, stage_format("apple")], strict=True):
        assert body["chat_template_kwargs"] == {"enable_thinking": False}
        assert body["response_format"] == fmt
        assert body["temperature"] == 0
        assert body["max_tokens"] == 64
        assert body["model"] == "qwen3.5-0.8b"
        assert "hint" not in json.dumps(body["messages"])
        assert "apple" not in json.dumps(body["messages"][1]).split("image_url")[0]


@pytest.mark.anyio
@pytest.mark.parametrize("expected", ["banana", None])
async def test_user_pick_is_never_sent_to_the_model(db_conn, expected):
    _, llm = await scan_with(
        db_conn, [reply(produce="tomato"), reply(stage="ready")], expected=expected
    )
    for _, msgs in llm.invocations:
        texts = json.dumps([m.content for m in msgs])
        assert "hint" not in texts
        assert "you selected" not in texts


@pytest.mark.anyio
async def test_mismatching_pick_adds_a_note_and_keeps_the_models_fruit(db_conn):
    scan, _ = await scan_with(
        db_conn, [reply(produce="banana"), reply(stage="ripe")], expected="apple"
    )
    assert scan.produce == "banana"
    assert scan.status == "assessed"
    assert "The photo looks like a banana, not the apple you selected." in (
        scan.limitations
    )


@pytest.mark.anyio
async def test_matching_pick_adds_no_note(db_conn):
    scan, _ = await scan_with(
        db_conn, [reply(produce="banana"), reply(stage="ripe")], expected="banana"
    )
    assert not [t for t in scan.limitations if "you selected" in t]


@pytest.mark.anyio
async def test_mismatch_note_also_on_unclear_stage(db_conn):
    scan, _ = await scan_with(
        db_conn, [reply(produce="apple"), reply(stage="unclear")], expected="tomato"
    )
    assert scan.status == "unclear"
    assert any("not the tomato you selected" in t for t in scan.limitations)


@pytest.mark.anyio
@pytest.mark.parametrize(
    "bad",
    [
        AIMessage(content="not json"),
        AIMessage(content="[]"),
        reply(produce="pear"),
        reply(other="banana"),
        reply(produce=None),
    ],
)
async def test_invalid_pass1_is_retried_once(db_conn, bad):
    scan, llm = await scan_with(
        db_conn, [bad, reply(produce="banana"), reply(stage="ripe")]
    )
    assert scan.ripeness == "ripe"
    assert len(llm.invocations) == 3
    assert llm.invocations[0][1] == llm.invocations[1][1]


@pytest.mark.anyio
async def test_invalid_pass2_is_retried_once(db_conn):
    scan, llm = await scan_with(
        db_conn,
        [reply(produce="apple"), reply(stage="ripe"), reply(stage="mature")],
    )
    # "ripe" is not an apple stage, so the second answer is the one used.
    assert scan.ripeness == "ripe"
    assert scan.produce == "apple"
    assert len(llm.invocations) == 3


@pytest.mark.anyio
@pytest.mark.parametrize("which", [1, 2])
async def test_invalid_twice_raises_invalid_model_response(db_conn, which):
    bad = AIMessage(content="nonsense")
    responses = [bad, bad] if which == 1 else [reply(produce="banana"), bad, bad]
    with pytest.raises(InvalidModelResponseError):
        await scan_with(db_conn, responses)


@pytest.mark.anyio
async def test_connection_failure_is_unavailable(db_conn):
    llm = MockLLM([APIConnectionError(request=httpx.Request("POST", "http://x"))])
    with pytest.raises(ModelUnavailableError):
        await scan_photo(
            db_conn,
            make_test_image_bytes(),
            None,
            Settings(_env_file=None, model_mode="model"),
            llm=llm,
        )
    assert len(llm.invocations) == 1


@pytest.mark.anyio
async def test_timeout_is_model_timeout(db_conn):
    llm = MockLLM([APITimeoutError(request=httpx.Request("POST", "http://x"))])
    with pytest.raises(ModelTimeoutError):
        await scan_photo(
            db_conn,
            make_test_image_bytes(),
            None,
            Settings(_env_file=None, model_mode="model"),
            llm=llm,
        )


@pytest.mark.anyio
async def test_guide_lookup_error_is_not_an_invalid_answer(db_conn, monkeypatch):
    def broken(*args, **kwargs):
        raise sqlite3.OperationalError("database is locked")

    monkeypatch.setattr("app.services.inference.find_guide_points", broken)
    with pytest.raises(sqlite3.OperationalError):
        await scan_with(db_conn, [reply(produce="banana"), reply(stage="ripe")])


def test_timeout_default_is_85_seconds():
    assert Settings(_env_file=None).model_timeout_seconds == 85.0


# --- Guide step: the plain model calls get_produce_guide -------------------

TOOL_ON = Settings(_env_file=None, model_mode="model", model_scan_guide_tool=True)


def tool_reply(**args) -> AIMessage:
    call = {"name": "get_produce_guide", "args": args, "id": "call_1"}
    return AIMessage(content="", tool_calls=[call])


def assessed(fruit="apple", stage="mature"):
    return [reply(produce=fruit), reply(stage=stage)]


def fake_guide_tools(monkeypatch, guide):
    """Replace the guide tool so the result visibly comes from the executed tool."""
    from langchain_core.tools import tool as lc_tool

    from app.tools import ProduceGuideArgs

    calls: list[dict] = []

    @lc_tool("get_produce_guide", args_schema=ProduceGuideArgs)
    def fake(produce: str = "banana", stage: str = "ripe", topic: str | None = None):
        """Fake guide lookup."""
        calls.append({"produce": produce, "stage": stage})
        return {"guide": guide}

    monkeypatch.setattr("app.services.inference.make_database_tools", lambda c: [fake])
    return calls


@pytest.mark.anyio
async def test_guide_comes_from_the_executed_tool(db_conn, monkeypatch, caplog):
    calls = fake_guide_tools(monkeypatch, {"id": "from-tool", "version": "v-tool"})
    caplog.set_level("INFO", logger="ripewise.inference")
    scan, llm = await scan_with(
        db_conn,
        [*assessed(), tool_reply(produce="apple", stage="ripe")],
        settings=TOOL_ON,
    )
    assert calls == [{"produce": "apple", "stage": "ripe"}]
    assert scan.guide.id == "from-tool"
    assert scan.guide.version == "v-tool"
    assert len(llm.invocations) == 3
    assert "tool call" in caplog.text


@pytest.mark.anyio
async def test_guide_call_uses_the_real_tool_and_stored_guide(db_conn):
    scan, _ = await scan_with(
        db_conn,
        [*assessed(), tool_reply(produce="apple", stage="ripe")],
        settings=TOOL_ON,
    )
    assert scan.guide.id == PRODUCE_GUIDE_KEYS["apple"]


@pytest.mark.anyio
async def test_guide_request_body_has_tools_and_plain_model(db_conn):
    bodies: list[dict[str, Any]] = []
    answers = iter(
        [
            {"content": json.dumps({"produce": "apple"})},
            {"content": json.dumps({"stage": "mature"})},
            {
                "content": None,
                "tool_calls": [
                    {
                        "id": "c1",
                        "type": "function",
                        "function": {
                            "name": "get_produce_guide",
                            "arguments": json.dumps(
                                {"produce": "apple", "stage": "ripe"}
                            ),
                        },
                    }
                ],
            },
        ]
    )

    def handler(request: httpx.Request) -> httpx.Response:
        bodies.append(json.loads(request.content))
        message = {"role": "assistant", **next(answers)}
        return httpx.Response(
            200,
            json={
                "id": "x",
                "object": "chat.completion",
                "created": 0,
                "model": "qwen3.5-0.8b",
                "choices": [{"index": 0, "finish_reason": "stop", "message": message}],
            },
        )

    llm = ChatOpenAI(
        base_url="http://model.test/v1",
        api_key="not-needed",
        model="qwen3.5-0.8b",
        max_retries=0,
        http_async_client=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
    )
    scan = await scan_photo(db_conn, make_test_image_bytes(), "apple", TOOL_ON, llm=llm)

    assert scan.guide.id == PRODUCE_GUIDE_KEYS["apple"]
    assert len(bodies) == 3
    third = bodies[2]
    assert third["tool_choice"] == "required"
    assert [t["function"]["name"] for t in third["tools"]] == ["get_produce_guide"]
    assert third["lora"] == [{"id": i, "scale": 0} for i in range(4)]
    assert third["temperature"] == 0
    assert third["max_tokens"] == 128
    assert third["chat_template_kwargs"] == {"enable_thinking": False}
    assert "image_url" not in json.dumps(third["messages"])
    assert (
        third["messages"][1]["content"] == "Fruit: apple. Stage: ripe. Fetch the guide."
    )


@pytest.mark.anyio
@pytest.mark.parametrize(
    "bad_reply",
    [
        tool_reply(produce="banana", stage="ripe"),
        tool_reply(produce="apple", stage="unripe"),
        tool_reply(produce="pear", stage="ripe"),
        AIMessage(content="Apples keep well."),
        AIMessage(
            content="",
            tool_calls=[
                {"name": "get_scan_history", "args": {}, "id": "1"},
            ],
        ),
        AIMessage(
            content="",
            tool_calls=[
                {
                    "name": "get_produce_guide",
                    "args": {"produce": "apple", "stage": "ripe"},
                    "id": "1",
                },
                {
                    "name": "get_produce_guide",
                    "args": {"produce": "apple", "stage": "ripe"},
                    "id": "2",
                },
            ],
        ),
    ],
)
async def test_bad_tool_reply_falls_back_to_the_lookup(db_conn, bad_reply, caplog):
    caplog.set_level("INFO", logger="ripewise.inference")
    scan, llm = await scan_with(db_conn, [*assessed(), bad_reply], settings=TOOL_ON)
    assert scan.status == "assessed"
    assert scan.guide.id == PRODUCE_GUIDE_KEYS["apple"]
    assert len(llm.invocations) == 3
    assert "fallback" in caplog.text


@pytest.mark.anyio
@pytest.mark.parametrize(
    "failure",
    [
        APITimeoutError(request=httpx.Request("POST", "http://x")),
        APIConnectionError(request=httpx.Request("POST", "http://x")),
        RuntimeError("boom"),
    ],
)
async def test_tool_step_error_still_succeeds_with_fallback(db_conn, failure):
    scan, _ = await scan_with(db_conn, [*assessed(), failure], settings=TOOL_ON)
    assert scan.status == "assessed"
    assert scan.guide.id == PRODUCE_GUIDE_KEYS["apple"]


@pytest.mark.anyio
async def test_slow_tool_step_falls_back_within_its_own_deadline(db_conn, monkeypatch):
    monkeypatch.setattr("app.services.inference.GUIDE_TOOL_TIMEOUT_SECONDS", 0.05)
    original = _Bound.ainvoke

    async def ainvoke(self, messages):
        if self.kwargs.get("tools"):
            await anyio.sleep(1)
        return await original(self, messages)

    monkeypatch.setattr(_Bound, "ainvoke", ainvoke)
    scan, _ = await scan_with(
        db_conn,
        [*assessed(), tool_reply(produce="apple", stage="ripe")],
        settings=TOOL_ON,
    )
    assert scan.status == "assessed"
    assert scan.guide.id == PRODUCE_GUIDE_KEYS["apple"]


@pytest.mark.anyio
async def test_tool_execution_error_falls_back(db_conn, monkeypatch):
    def broken(conn):
        raise sqlite3.OperationalError("locked")

    monkeypatch.setattr("app.services.inference.make_database_tools", broken)
    scan, _ = await scan_with(
        db_conn,
        [*assessed(), tool_reply(produce="apple", stage="ripe")],
        settings=TOOL_ON,
    )
    assert scan.guide.id == PRODUCE_GUIDE_KEYS["apple"]


@pytest.mark.anyio
async def test_setting_off_makes_no_third_call(db_conn):
    scan, llm = await scan_with(
        db_conn,
        [*assessed(), tool_reply(produce="apple", stage="ripe")],
        settings=Settings(
            _env_file=None, model_mode="model", model_scan_guide_tool=False
        ),
    )
    assert len(llm.invocations) == 2
    assert scan.guide.id == PRODUCE_GUIDE_KEYS["apple"]


@pytest.mark.anyio
@pytest.mark.parametrize(
    "responses",
    [
        [reply(produce="none")],
        [reply(produce="unclear")],
        [reply(produce="apple"), reply(stage="unclear")],
    ],
)
async def test_unclear_or_unsupported_scans_make_no_third_call(db_conn, responses):
    scan, llm = await scan_with(db_conn, responses, settings=TOOL_ON)
    assert scan.status != "assessed"
    assert scan.guide is None
    assert len(llm.invocations) == len(responses)
