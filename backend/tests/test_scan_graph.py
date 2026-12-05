"""Tests for the LangGraph scan flow (app.services.scan_graph).

Scan results and model calls for both flows are compared in test_addon_scan.py;
these tests cover the graph's own shape, its routers, timing, the deadline and
the MODEL_SCAN_FLOW switch.
"""

import anyio
import pytest
from tests.scan_helpers import (
    MockLLM,
    _Bound,
    assessed,
    make_test_image_bytes,
    tool_reply,
)

from app.config import Settings
from app.errors import ModelTimeoutError
from app.services import scan_graph
from app.services.inference import run_inference
from app.services.scan_graph import (
    SCAN_GRAPH,
    route_after_result,
    route_by_fruit,
)

FLOWS = ["pipeline", "graph"]


def settings_for(flow: str, **overrides) -> Settings:
    values = {"model_mode": "model", "model_scan_guide_tool": False, **overrides}
    return Settings(_env_file=None, model_scan_flow=flow, **values)


def test_graph_has_one_agent_per_job():
    nodes = set(SCAN_GRAPH.get_graph().nodes)
    assert nodes == {
        "__start__",
        "sorter",
        "banana_expert",
        "apple_expert",
        "tomato_expert",
        "build_result",
        "guide_agent",
        "__end__",
    }


def test_graph_edges_match_the_design():
    edges = {(e.source, e.target) for e in SCAN_GRAPH.get_graph().edges}
    experts = [f"{fruit}_expert" for fruit in ("banana", "apple", "tomato")]
    assert edges == {
        ("__start__", "sorter"),
        *{("sorter", expert) for expert in experts},
        ("sorter", "build_result"),
        *{(expert, "build_result") for expert in experts},
        ("build_result", "guide_agent"),
        ("build_result", "__end__"),
        ("guide_agent", "__end__"),
    }


@pytest.mark.parametrize(
    ("fruit", "next_node"),
    [
        ("banana", "banana_expert"),
        ("apple", "apple_expert"),
        ("tomato", "tomato_expert"),
        ("none", "build_result"),
        ("unclear", "build_result"),
    ],
)
def test_router_sends_each_fruit_to_its_expert(fruit, next_node):
    assert route_by_fruit({"fruit": fruit}) == next_node


@pytest.mark.anyio
@pytest.mark.parametrize(
    ("responses", "fetches_guide"),
    [
        (assessed("apple", "mature"), True),
        ([*assessed("apple", "unclear")], False),
        (assessed("none", "unused")[:1], False),
    ],
)
async def test_only_assessed_scans_go_to_the_guide_agent(
    db_conn, responses, fetches_guide
):
    scan = await run_inference(
        db_conn,
        make_test_image_bytes(),
        None,
        settings_for("graph"),
        llm=MockLLM(responses),
    )
    assert (route_after_result({"scan": scan}) == "guide_agent") == fetches_guide


@pytest.mark.anyio
async def test_apple_photo_visits_sorter_apple_expert_result_and_guide(db_conn):
    llm = MockLLM(assessed("apple", "mature"))
    context = scan_graph.ScanContext(
        conn=db_conn, llm=llm, settings=settings_for("graph"), start_time=0.0
    )
    visited = []
    async for update in SCAN_GRAPH.astream(
        {"image_url": "data:image/jpeg;base64,", "expected_produce": None},
        context=context,
        stream_mode="updates",
    ):
        visited.extend(update)
    assert visited == ["sorter", "apple_expert", "build_result", "guide_agent"]
    active = [
        [a["id"] for a in kw["extra_body"]["lora"] if a["scale"]]
        for kw, _ in llm.invocations
    ]
    assert active == [[0], [2]]


@pytest.mark.anyio
@pytest.mark.parametrize("flow", FLOWS)
async def test_duration_covers_the_image_questions_not_the_guide_step(
    db_conn, monkeypatch, flow
):
    original = _Bound.ainvoke
    image_questions = []

    async def ainvoke(self, messages):
        if self.kwargs.get("tools"):  # the guide step's tool call
            await anyio.sleep(0.5)
        else:
            image_questions.append(True)
            if len(image_questions) == 1:  # the sorter's question
                await anyio.sleep(0.05)
        return await original(self, messages)

    monkeypatch.setattr(_Bound, "ainvoke", ainvoke)
    scan = await run_inference(
        db_conn,
        make_test_image_bytes(),
        None,
        settings_for(flow, model_scan_guide_tool=True),
        llm=MockLLM([*assessed(), tool_reply(produce="apple", stage="ripe")]),
    )
    assert scan.guide is not None
    assert len(image_questions) == 2
    # Counts the slow image question (lower bound) but not the guide step.
    assert 40 <= scan.inference.duration_ms < 500


@pytest.mark.anyio
@pytest.mark.parametrize("flow", FLOWS)
async def test_scan_deadline_stops_a_slow_model_in_both_flows(
    db_conn, monkeypatch, flow
):
    async def slow(self, messages):
        await anyio.sleep(5)

    monkeypatch.setattr(_Bound, "ainvoke", slow)
    with anyio.fail_after(2):  # the test itself must not hang
        with pytest.raises(ModelTimeoutError):
            await run_inference(
                db_conn,
                make_test_image_bytes(),
                None,
                settings_for(flow, model_timeout_seconds=0.05),
                llm=MockLLM(assessed()),
            )


@pytest.mark.anyio
@pytest.mark.parametrize(("flow", "graph_runs"), [("graph", 1), ("pipeline", 0)])
async def test_model_scan_flow_setting_picks_the_flow(
    db_conn, monkeypatch, flow, graph_runs
):
    calls = []
    original = SCAN_GRAPH.ainvoke

    async def spy(*args, **kwargs):
        calls.append(True)
        return await original(*args, **kwargs)

    # Spy on the compiled graph itself, so a graph setting that quietly ran
    # the pipeline would fail here.
    monkeypatch.setattr(SCAN_GRAPH, "ainvoke", spy)
    scan = await run_inference(
        db_conn,
        make_test_image_bytes(),
        None,
        settings_for(flow),
        llm=MockLLM(assessed("tomato", "ready")),
    )
    assert scan.produce == "tomato"
    assert scan.ripeness == "ripe"
    assert len(calls) == graph_runs


def test_scan_flow_defaults_to_pipeline():
    assert Settings(_env_file=None).model_scan_flow == "pipeline"


@pytest.mark.anyio
@pytest.mark.parametrize(("flow", "preloaded"), [("graph", True), ("pipeline", False)])
async def test_graph_flow_loads_the_graph_at_startup(monkeypatch, flow, preloaded):
    import sys

    from app import main, services

    # Forget the loaded module for this test only (both are restored after).
    monkeypatch.setattr(services, "scan_graph", scan_graph)
    monkeypatch.delitem(sys.modules, "app.services.scan_graph")
    monkeypatch.setattr(main, "get_settings", lambda: settings_for(flow))
    async with main.lifespan(main.app):
        assert ("app.services.scan_graph" in sys.modules) == preloaded
