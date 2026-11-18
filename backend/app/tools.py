"""Read-only tools the model can call; results are plain JSON-ready dicts."""

import inspect
import sqlite3
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import get_args

from langchain_core.tools import BaseTool, tool
from pydantic import BaseModel, Field, ValidationError

from app.db import find_guide_points, find_scans, get_latest_guide, get_scan
from app.schemas import (
    PRODUCE_GUIDE_KEYS,
    GuideTopic,
    Produce,
    Ripeness,
    Scan,
    Status,
    VisibleCondition,
)
from app.services.nutrition import get_nutrition_facts as fetch_nutrition_facts

MAX_HISTORY = 20

# The photo scan only offers the tools it needs: fewer choices, fewer mistakes.
SCAN_TOOL_NAMES = ("get_produce_guide", "list_supported_produce")

# Label orders used to describe differences: riper, and more visible damage.
RIPENESS_ORDER = get_args(Ripeness)
CONDITION_ORDER = get_args(VisibleCondition)
COMPARED_FIELDS = ("status", "produce", "ripeness", "visible_condition")


class ProduceGuideArgs(BaseModel):
    produce: Produce = Field(
        default="banana",
        description="The item to look up: 'apple', 'banana', or 'tomato'.",
    )
    stage: Ripeness = Field(
        default="ripe",
        description="Ripeness stage: 'unripe', 'turning', 'ripe', or 'overripe'.",
    )
    topic: GuideTopic | None = Field(
        default=None,
        description="Optional subject: 'storage', 'appearance', 'uses', or 'defects'. Omit to get all topics.",
    )


class NutritionArgs(BaseModel):
    produce: Produce = Field(
        default="banana", description="Item type: 'banana', 'apple', or 'tomato'."
    )


class CompareScansArgs(BaseModel):
    first_scan_id: str = Field(
        min_length=1,
        max_length=64,
        description="ID of the first saved scan, e.g. 'sample_02'. Get IDs from "
        "get_scan_history.",
    )
    second_scan_id: str = Field(
        min_length=1, max_length=64, description="ID of the second saved scan."
    )


class ScanHistoryArgs(BaseModel):
    ripeness: Ripeness | None = Field(
        default=None,
        description="Only scans with this ripeness label. Set it only when the "
        "user names a ripeness, e.g. 'overripe'.",
    )
    visible_condition: VisibleCondition | None = Field(
        default=None,
        description="Only scans with this visible condition label. Set it only "
        "when the user asks about damage or defects.",
    )
    status: Status | None = Field(
        default=None,
        description="Only scans with this status; 'unclear' means the photo could "
        "not be assessed, 'unsupported' means no supported item was found. Set it only "
        "when the user asks about unclear or unsupported scans.",
    )
    days: int | None = Field(
        default=None,
        ge=1,
        le=365,
        description="Only scans from the last N days, e.g. 7 for 'this week'. "
        "Set it only when the user names a time period.",
    )
    limit: int = Field(
        default=5, ge=1, le=MAX_HISTORY, description="Maximum number of scans."
    )


def make_database_tools(
    conn: sqlite3.Connection | None,
    now: Callable[[], datetime] = lambda: datetime.now(UTC),
) -> list[BaseTool]:
    """Create the read-only assistant tools bound to one database connection.

    With `conn=None` the tools can only be inspected (name, description and
    arguments), e.g. by the MCP server before it opens the database.
    """

    @tool("get_produce_guide", args_schema=ProduceGuideArgs)
    def get_produce_guide(
        produce: str = "banana", stage: str = "ripe", topic: str | None = None
    ) -> dict:
        """Look up official storage guidelines, refrigeration, defects, appearance, and ripeness guidance for an item.

        Call this whenever asked how to store, keep, refrigerate, choose, assess, or handle produce (apple, banana, or tomato).
        Never answer storage questions from memory; always retrieve the reviewed guide. If none are returned,
        say that no reviewed guidance is stored.
        """
        guide_key = PRODUCE_GUIDE_KEYS[produce]
        points = find_guide_points(conn, guide_key, stage=stage, topic=topic)
        result = {
            "filters": {"produce": produce, "stage": stage, "topic": topic},
            "count": len(points),
            "guide": points[0].guide.model_dump() if points else None,
            "points": [
                {
                    "stage": point.stage,
                    "topic": point.topic,
                    "text": point.text,
                    "source_title": point.source.title,
                    "source_url": point.source.url,
                }
                for point in points
            ],
        }
        if not points:
            result["message"] = (
                f"No reviewed guidance is stored for item={produce!r}, "
                f"stage={stage!r}" + (f" and topic={topic!r}" if topic else "") + "."
            )
        return result

    @tool("get_scan_history", args_schema=ScanHistoryArgs)
    def get_scan_history(
        ripeness: str | None = None,
        visible_condition: str | None = None,
        status: str | None = None,
        days: int | None = None,
        limit: int = 5,
    ) -> dict:
        """Search the user's saved scans (bananas, apples, and tomatoes), newest first.

        Call this when the user asks about previous scans, e.g. "show my
        overripe scans from this week" means ripeness='overripe' and days=7
        and nothing else. Every filter is optional and filters combine, so
        set only the filters the user asked for: an extra filter hides scans
        that match the question. Report only the returned records; records
        marked `sample: true` are demo data, not real assessments.
        """
        filters = {
            "ripeness": ripeness,
            "visible_condition": visible_condition,
            "status": status,
            "days": days,
            "limit": limit,
        }
        since = now() - timedelta(days=days) if days else None
        scans = find_scans(
            conn,
            ripeness=ripeness,
            visible_condition=visible_condition,
            status=status,
            since=since,
            limit=limit,
        )
        result = {
            "filters": filters,
            "count": len(scans),
            "records": [_scan_record(scan) for scan in scans],
        }
        if not scans:
            used = ", ".join(f"{k}={v!r}" for k, v in filters.items() if v is not None)
            result["message"] = f"No saved scans match {used}."
            narrowing = [k for k, v in filters.items() if k != "limit" and v]
            if len(narrowing) > 1:
                result["message"] += (
                    " If the user did not ask for every one of these filters, "
                    "search again without the extra ones."
                )
        return result

    @tool("list_supported_produce")
    def list_supported_produce() -> dict:
        """List the item types RipeWise can assess from a photo.

        Call this when unsure whether a photo or question is about supported
        items. Anything not listed is unsupported: say so instead of
        assessing it. Each entry says whether reviewed guidance is stored.
        """
        produce = []
        for name, guide_key in PRODUCE_GUIDE_KEYS.items():
            guide = get_latest_guide(conn, guide_key)
            produce.append(
                {
                    "produce": name,
                    "guide": {"id": guide.id, "version": guide.version}
                    if guide
                    else None,
                }
            )
        return {"count": len(produce), "produce": produce}

    @tool("get_nutrition_facts", args_schema=NutritionArgs)
    async def get_nutrition_facts(produce: str = "banana") -> dict:
        """Look up reference nutrition facts per 100 g for an item type.

        Call this when the user asks about calories, sugar, carbohydrates, fat
        or protein. Values come from Fruityvice or a recent saved copy and
        describe the item in general, not the photographed fruit or its
        ripeness. Name the source and the status: 'stale' means an older saved
        copy, 'unavailable' means no values could be found.
        """
        facts = await fetch_nutrition_facts(conn, produce)
        return facts.model_dump()

    @tool("compare_scans", args_schema=CompareScansArgs)
    def compare_scans(first_scan_id: str, second_scan_id: str) -> dict:
        """Compare two saved scans by their IDs.

        Call this when the user wants to compare two scanned items; get the
        IDs from get_scan_history first. The comparison uses the saved labels
        only: report the returned summary and do not add other differences.
        Records marked `sample: true` are demo data, not real assessments.
        """
        ids = {"first": first_scan_id, "second": second_scan_id}
        scans = {key: get_scan(conn, scan_id) for key, scan_id in ids.items()}
        missing = [ids[key] for key, scan in scans.items() if scan is None]
        if missing:
            return {
                "found": False,
                "missing": missing,
                "message": "No saved scan with ID "
                + " or ".join(repr(scan_id) for scan_id in missing)
                + ". Use get_scan_history to find scan IDs.",
            }
        first, second = scans["first"], scans["second"]
        return {
            "found": True,
            "scans": [_scan_record(first), _scan_record(second)],
            "same": [f for f in COMPARED_FIELDS if _get(first, f) == _get(second, f)],
            "differences": {
                f: {"first": _get(first, f), "second": _get(second, f)}
                for f in COMPARED_FIELDS
                if _get(first, f) != _get(second, f)
            },
            "summary": [
                _compare_label(
                    "ripeness", first, second, RIPENESS_ORDER, ("riper", "less ripe")
                ),
                _compare_label(
                    "visible_condition",
                    first,
                    second,
                    CONDITION_ORDER,
                    ("more visibly damaged", "less visibly damaged"),
                ),
            ],
        }

    tools = [
        get_produce_guide,
        get_scan_history,
        list_supported_produce,
        get_nutrition_facts,
        compare_scans,
    ]
    for t in tools:
        t.description = inspect.cleandoc(t.description)
        t.handle_validation_error = _explain_invalid_arguments
    return tools


def _scan_record(scan: Scan) -> dict:
    """The fields of a saved scan that tools report."""
    return {
        "id": scan.id,
        "created_at": scan.created_at,
        "status": scan.status,
        "ripeness": scan.ripeness,
        "visible_condition": scan.visible_condition,
        "selection_note": scan.selection_note,
        "sample": scan.inference.mode == "mock",
    }


def _get(scan: Scan, field: str) -> str | None:
    return getattr(scan, field)


def _compare_label(
    field: str, first: Scan, second: Scan, order: tuple[str, ...], words: tuple
) -> str:
    """One plain sentence comparing a label of two scans along its order."""
    name = field.replace("_", " ")
    a, b = _get(first, field), _get(second, field)
    if a is None or b is None:
        if a is None and b is None:
            who = "neither scan has a"
        else:
            who = f"the {'first' if a is None else 'second'} scan has no"
        return f"{name.capitalize()} cannot be compared: {who} {name} label."
    if a == b:
        return f"Both scans have the same {name} ({a})."
    steps = order.index(b) - order.index(a)
    stage = "stage" if abs(steps) == 1 else "stages"
    direction = words[0] if steps > 0 else words[1]
    return f"The second scan is {abs(steps)} {stage} {direction} ({a} → {b})."


def _explain_invalid_arguments(error: ValidationError) -> str:
    """Tell the model which argument was wrong instead of raising."""
    problems = "; ".join(
        f"{'.'.join(str(p) for p in e['loc'])}: {e['msg']}" for e in error.errors()
    )
    return f"Invalid arguments ({problems}). Check the allowed values and try again."
