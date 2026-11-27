"""Tests for the LangGraph scan flow (app.services.scan_graph).

Scan results and model calls for both flows are compared in test_addon_scan.py;
these tests cover the graph's own shape, its router and the MODEL_SCAN_FLOW switch.
"""

import pytest
from tests.test_addon_scan import (
    MockLLM,
    assessed,
    db_conn,  # noqa: F401  (fixture)
    make_test_image_bytes,
)

from app.config import Settings
from app.services import scan_graph
from app.services.inference import run_inference
from app.services.scan_graph import (
    SCAN_GRAPH,
    route_after_expert,
    route_by_fruit,
)


def test_graph_has_one_agent_per_job():
    nodes = set(SCAN_GRAPH.get_graph().nodes)
    assert nodes == {
        "__start__",
        "sorter",
        "banana_expert",
        "apple_expert",
        "tomato_expert",
        "guide_agent",
        "finish",
        "__end__",
    }


def test_graph_edges_match_the_design():
    edges = {(e.source, e.target) for e in SCAN_GRAPH.get_graph().edges}
    for fruit in ("banana", "apple", "tomato"):
        assert ("sorter", f"{fruit}_expert") in edges
        assert (f"{fruit}_expert", "guide_agent") in edges
        assert (f"{fruit}_expert", "finish") in edges
    assert ("sorter", "finish") in edges
    assert ("guide_agent", "finish") in edges


@pytest.mark.parametrize(
    ("fruit", "next_node"),
    [
        ("banana", "banana_expert"),
        ("apple", "apple_expert"),
        ("tomato", "tomato_expert"),
        ("none", "finish"),
        ("unclear", "finish"),
    ],
)
def test_router_sends_each_fruit_to_its_expert(fruit, next_node):
    assert route_by_fruit({"fruit": fruit}) == next_node


@pytest.mark.parametrize(
    ("stage", "next_node"), [("unclear", "finish"), ("mature", "guide_agent")]
)
def test_after_the_expert_only_graded_scans_fetch_a_guide(stage, next_node):
    assert route_after_expert({"stage": stage}) == next_node


@pytest.mark.anyio
async def test_apple_photo_visits_sorter_apple_expert_guide_and_finish(db_conn):  # noqa: F811
    llm = MockLLM(assessed("apple", "mature"))
    context = scan_graph.ScanContext(
        conn=db_conn,
        llm=llm,
        settings=Settings(
            _env_file=None, model_mode="model", model_scan_guide_tool=False
        ),
        start_time=0.0,
    )
    visited = []
    async for update in SCAN_GRAPH.astream(
        {"image_url": "data:image/jpeg;base64,", "expected_produce": None},
        context=context,
        stream_mode="updates",
    ):
        visited.extend(update)
    assert visited == ["sorter", "apple_expert", "guide_agent", "finish"]
    assert [kw["extra_body"]["lora"][0]["id"] for kw, _ in llm.invocations] == [0, 2]


@pytest.mark.anyio
@pytest.mark.parametrize(("flow", "used_graph"), [("graph", True), ("pipeline", False)])
async def test_model_scan_flow_setting_picks_the_flow(
    db_conn,  # noqa: F811
    monkeypatch,
    flow,
    used_graph,
):
    calls = []
    original = scan_graph.execute_graph_inference

    async def spy(*args, **kwargs):
        calls.append(True)
        return await original(*args, **kwargs)

    monkeypatch.setattr(scan_graph, "execute_graph_inference", spy)
    settings = Settings(
        _env_file=None,
        model_mode="model",
        model_scan_guide_tool=False,
        model_scan_flow=flow,
    )
    scan = await run_inference(
        db_conn,
        make_test_image_bytes(),
        None,
        settings,
        llm=MockLLM(assessed("tomato", "ready")),
    )
    assert scan.produce == "tomato"
    assert scan.ripeness == "ripe"
    assert bool(calls) == used_graph


def test_scan_flow_defaults_to_pipeline():
    assert Settings(_env_file=None).model_scan_flow == "pipeline"
