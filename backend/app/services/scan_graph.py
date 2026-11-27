"""The add-on scan as a LangGraph multi-agent graph (MODEL_SCAN_FLOW=graph).

Each agent has one job and its own model setup:

- sorter: Qwen with add-on 0 names the fruit (banana, apple, tomato, none, unclear);
- banana_expert, apple_expert, tomato_expert: Qwen with that fruit's add-on
  grades the fruit's own stage;
- guide_agent: the plain model calls the get_produce_guide tool for the stored
  guide (with a direct lookup as fallback);
- finish: turns the answers into the scan result.

A router (plain Python, not a model) sends the photo from the sorter to the right
expert. The agents make exactly the same model calls as execute_addon_inference,
through the same helpers, so both flows give the same answers.
"""

import sqlite3
import time
from dataclasses import dataclass
from typing import Any, TypedDict, get_args

from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime

from app.config import Settings
from app.schemas import GuideRef, Produce, ScanCreate
from app.services.addon_prompts import (
    STAGE_TO_RIPENESS,
    UNCLEAR_PHOTO_TEXTS,
    UNCLEAR_STAGE_TEXTS,
    UNSUPPORTED_TEXTS,
    result_texts,
)
from app.services.inference import (
    _addon_scan,
    _build_chat_model,
    find_scan_guide,
    grade_stage,
    model_image_url,
    pick_mismatch_note,
    sort_fruit,
)

FRUITS: tuple[str, ...] = get_args(Produce)


class ScanState(TypedDict, total=False):
    """What the agents read and write as the photo moves through the graph."""

    image_url: str
    expected_produce: str | None
    fruit: str
    stage: str
    guide: GuideRef | None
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
    """Router: a named fruit goes to its expert; none or unclear ends the scan."""
    fruit = state["fruit"]
    return expert_name(fruit) if fruit in FRUITS else "finish"


def make_expert(fruit: str):
    async def expert(state: ScanState, runtime: Runtime[ScanContext]) -> ScanState:
        stage = await grade_stage(runtime.context.llm, fruit, state["image_url"])
        return {"stage": stage}

    expert.__name__ = expert_name(fruit)
    return expert


def route_after_expert(state: ScanState) -> str:
    return "finish" if state["stage"] == "unclear" else "guide_agent"


async def guide_agent(state: ScanState, runtime: Runtime[ScanContext]) -> ScanState:
    fruit = state["fruit"]
    ripeness = STAGE_TO_RIPENESS[fruit][state["stage"]]
    ctx = runtime.context
    return {
        "guide": await find_scan_guide(ctx.conn, ctx.llm, ctx.settings, fruit, ripeness)
    }


def finish(state: ScanState, runtime: Runtime[ScanContext]) -> ScanState:
    start_time = runtime.context.start_time
    fruit = state["fruit"]
    if fruit == "none":
        scan = _addon_scan("unsupported", None, None, UNSUPPORTED_TEXTS, [], start_time)
    elif fruit == "unclear":
        scan = _addon_scan("unclear", None, None, UNCLEAR_PHOTO_TEXTS, [], start_time)
    else:
        extra = pick_mismatch_note(state.get("expected_produce"), fruit)
        if state["stage"] == "unclear":
            scan = _addon_scan(
                "unclear", fruit, None, UNCLEAR_STAGE_TEXTS, extra, start_time
            )
        else:
            ripeness = STAGE_TO_RIPENESS[fruit][state["stage"]]
            texts = result_texts(fruit, ripeness)
            scan = _addon_scan("assessed", fruit, ripeness, texts, extra, start_time)
            if state.get("guide"):
                scan = scan.model_copy(update={"guide": state["guide"]})
    return {"scan": scan}


def build_scan_graph() -> StateGraph:
    graph = StateGraph(ScanState, context_schema=ScanContext)
    graph.add_node("sorter", sorter)
    for fruit in FRUITS:
        graph.add_node(expert_name(fruit), make_expert(fruit))
    graph.add_node("guide_agent", guide_agent)
    graph.add_node("finish", finish)

    graph.add_edge(START, "sorter")
    experts = {expert_name(f): expert_name(f) for f in FRUITS}
    graph.add_conditional_edges(
        "sorter", route_by_fruit, {**experts, "finish": "finish"}
    )
    for fruit in FRUITS:
        graph.add_conditional_edges(
            expert_name(fruit),
            route_after_expert,
            {"guide_agent": "guide_agent", "finish": "finish"},
        )
    graph.add_edge("guide_agent", "finish")
    graph.add_edge("finish", END)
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
    context = ScanContext(
        conn=conn,
        llm=llm or _build_chat_model(settings),
        settings=settings,
        start_time=start_time,
    )
    state = await SCAN_GRAPH.ainvoke(
        {
            "image_url": model_image_url(image_bytes, image_mime_type),
            "expected_produce": expected_produce,
        },
        context=context,
    )
    return state["scan"]
