"""The add-on scan as a LangGraph multi-agent graph (MODEL_SCAN_FLOW=graph).

Each agent has one job and its own model setup:

- sorter: Qwen with add-on 0 names the fruit (banana, apple, tomato, none, unclear);
- banana_expert, apple_expert, tomato_expert: Qwen with that fruit's add-on
  grades the fruit's own stage;
- build_result: turns the answers into the scan result (no model);
- guide_agent: the plain model calls the get_produce_guide tool for the stored
  guide (with a direct lookup as fallback), for assessed scans only.

A router (plain Python, not a model) sends the photo from the sorter to the right
expert. The agents make exactly the same model calls as execute_addon_inference
and use the same helpers to build the result, so both flows give the same scans.
"""

import sqlite3
import time
from dataclasses import dataclass
from typing import Any, TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime

from app.config import Settings
from app.schemas import ScanCreate
from app.services.inference import (
    FRUITS,
    _build_chat_model,
    attach_scan_guide,
    build_addon_result,
    grade_stage,
    model_image_url,
    sort_fruit,
)


class ScanState(TypedDict, total=False):
    """What the agents read and write as the photo moves through the graph."""

    image_url: str
    expected_produce: str | None
    fruit: str
    stage: str
    scan: ScanCreate


@dataclass
class ScanContext:
    """Shared by every agent for one scan; not part of the state."""

    conn: sqlite3.Connection
    llm: Any
    settings: Settings
    start_time: float


def expert_name(fruit: str) -> str:
    return f"{fruit}_expert"


async def sorter(state: ScanState, runtime: Runtime[ScanContext]) -> ScanState:
    return {"fruit": await sort_fruit(runtime.context.llm, state["image_url"])}


def route_by_fruit(state: ScanState) -> str:
    """Router: a named fruit goes to its expert; none or unclear skips grading."""
    fruit = state["fruit"]
    return expert_name(fruit) if fruit in FRUITS else "build_result"


def make_expert(fruit: str):
    async def expert(state: ScanState, runtime: Runtime[ScanContext]) -> ScanState:
        stage = await grade_stage(runtime.context.llm, fruit, state["image_url"])
        return {"stage": stage}

    expert.__name__ = expert_name(fruit)
    return expert


def build_result(state: ScanState, runtime: Runtime[ScanContext]) -> ScanState:
    scan = build_addon_result(
        state["fruit"],
        state.get("stage"),
        state.get("expected_produce"),
        runtime.context.start_time,
    )
    return {"scan": scan}


def route_after_result(state: ScanState) -> str:
    """Only assessed scans fetch a guide."""
    return "guide_agent" if state["scan"].status == "assessed" else END


async def guide_agent(state: ScanState, runtime: Runtime[ScanContext]) -> ScanState:
    ctx = runtime.context
    return {
        "scan": await attach_scan_guide(ctx.conn, ctx.llm, ctx.settings, state["scan"])
    }


def build_scan_graph() -> StateGraph:
    graph = StateGraph(ScanState, context_schema=ScanContext)
    graph.add_node("sorter", sorter)
    for fruit in FRUITS:
        graph.add_node(expert_name(fruit), make_expert(fruit))
    graph.add_node("build_result", build_result)
    graph.add_node("guide_agent", guide_agent)

    graph.add_edge(START, "sorter")
    experts = {expert_name(f): expert_name(f) for f in FRUITS}
    graph.add_conditional_edges(
        "sorter", route_by_fruit, {**experts, "build_result": "build_result"}
    )
    for fruit in FRUITS:
        graph.add_edge(expert_name(fruit), "build_result")
    graph.add_conditional_edges(
        "build_result", route_after_result, {"guide_agent": "guide_agent", END: END}
    )
    graph.add_edge("guide_agent", END)
    return graph


SCAN_GRAPH = build_scan_graph().compile()


async def execute_graph_inference(
    conn: sqlite3.Connection,
    image_bytes: bytes,
    expected_produce: str | None,
    settings: Settings,
    *,
    llm: Any = None,
    image_mime_type: str = "image/jpeg",
) -> ScanCreate:
    """Assess a photo with the agent graph; same result as execute_addon_inference."""
    start_time = time.perf_counter()
    if llm is None:
        llm = _build_chat_model(settings)
    context = ScanContext(conn=conn, llm=llm, settings=settings, start_time=start_time)
    state = await SCAN_GRAPH.ainvoke(
        {
            "image_url": model_image_url(image_bytes, image_mime_type),
            "expected_produce": expected_produce,
        },
        context=context,
    )
    return state["scan"]
