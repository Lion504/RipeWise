from datetime import UTC, datetime

import pytest
from langchain_core.utils.function_calling import convert_to_openai_tool

from app.db import init_db, insert_guide, seed_sample_scans
from app.db.guides import GuideIn
from app.tools import make_database_tools

NOW = datetime(2026, 11, 1, 12, 0, tzinfo=UTC)


@pytest.fixture
def tools():
    conn = init_db(":memory:")
    seed_sample_scans(conn, now=NOW)
    insert_guide(
        conn,
        GuideIn(
            guide_key="banana-selection",
            version="1",
            produce="banana",
            title="Choosing bananas",
            sources=[
                {
                    "ref": "a",
                    "title": "Source A",
                    "url": "https://example.org/a",
                    "accessed_at": "2026-11-01",
                }
            ],
            points=[
                {
                    "stage": "ripe",
                    "topic": "appearance",
                    "text": "Yellow.",
                    "source": "a",
                },
                {
                    "stage": "any",
                    "topic": "storage",
                    "text": "Keep dry.",
                    "source": "a",
                },
                {"stage": "unripe", "topic": "uses", "text": "Wait.", "source": "a"},
            ],
        ),
    )
    guide, history = make_database_tools(conn, now=lambda: NOW)
    yield guide, history
    conn.close()


def call(tool, args):
    """Invoke as the model would, through a tool call."""
    message = tool.invoke(
        {"name": tool.name, "args": args, "id": "call_1", "type": "tool_call"}
    )
    return message


def test_model_sees_allowed_values(tools):
    guide, history = tools
    stage = convert_to_openai_tool(guide)["function"]["parameters"]["properties"][
        "stage"
    ]
    assert stage["enum"] == ["unripe", "turning", "ripe", "overripe"]
    assert "Search the user's saved banana scans" in history.description
    assert "\n    " not in history.description


def test_guide_returns_stage_and_general_points_with_sources(tools):
    guide, _ = tools
    result = guide.invoke({"stage": "ripe"})
    assert result["count"] == 2
    assert result["guide"] == {"id": "banana-selection", "version": "1"}
    assert [p["text"] for p in result["points"]] == ["Yellow.", "Keep dry."]
    assert result["points"][0]["source_url"] == "https://example.org/a"


def test_guide_reports_missing_guidance(tools):
    guide, _ = tools
    result = guide.invoke({"stage": "overripe", "topic": "uses"})
    assert result["count"] == 0
    assert "No reviewed guidance" in result["message"]


def test_history_filters_match_stored_records(tools):
    _, history = tools
    result = history.invoke({"ripeness": "overripe", "days": 7})
    assert [r["id"] for r in result["records"]] == ["sample_02", "sample_05"]
    assert all(r["ripeness"] == "overripe" and r["sample"] for r in result["records"])


def test_history_reports_no_matches(tools):
    _, history = tools
    result = history.invoke(
        {"ripeness": "unripe", "visible_condition": "major_defects"}
    )
    assert result["count"] == 0
    assert "ripeness='unripe'" in result["message"]


def test_invalid_arguments_return_a_message(tools):
    guide, history = tools
    bad_stage = call(guide, {"stage": "yellow"})
    assert bad_stage.status == "error"
    assert "stage" in bad_stage.content
    too_many = call(history, {"limit": 50})
    assert too_many.status == "error"
    assert "limit" in too_many.content


def test_history_tells_the_model_to_use_only_requested_filters(tools):
    _, history = tools
    assert "set only the filters the user asked for" in history.description
    properties = convert_to_openai_tool(history)["function"]["parameters"]["properties"]
    for name in ("ripeness", "visible_condition", "status", "days"):
        assert "Set it only when the user" in properties[name]["description"]


def test_history_suggests_dropping_extra_filters_when_nothing_matches(tools):
    """Sprint 1 E-02: two filters nobody asked for hid the overripe scans."""
    _, history = tools
    result = history.invoke(
        {
            "ripeness": "overripe",
            "visible_condition": "no_obvious_defects",
            "status": "assessed",
            "days": 7,
        }
    )
    assert result["count"] == 0
    assert "search again without the extra ones" in result["message"]

    retry = history.invoke({"ripeness": "overripe", "days": 7})
    assert [r["id"] for r in retry["records"]] == ["sample_02", "sample_05"]


def test_history_single_filter_miss_has_no_retry_hint():
    conn = init_db(":memory:")
    _, history = make_database_tools(conn, now=lambda: NOW)
    result = history.invoke({"ripeness": "ripe", "limit": 3})
    conn.close()
    assert result["count"] == 0
    assert "search again" not in result["message"]
