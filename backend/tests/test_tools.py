from datetime import UTC, datetime

import anyio
import httpx
import pytest
from langchain_core.utils.function_calling import convert_to_openai_tool

from app.db import init_db, insert_guide, seed_guides, seed_sample_scans
from app.db.guides import GuideIn
from app.tools import SCAN_TOOL_NAMES, make_database_tools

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
    by_name = {t.name: t for t in make_database_tools(conn, now=lambda: NOW)}
    yield by_name["get_produce_guide"], by_name["get_scan_history"]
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
    assert (
        "Search the user's saved scans (bananas, apples, and tomatoes)"
        in history.description
    )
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
    history = make_database_tools(conn, now=lambda: NOW)[1]
    result = history.invoke({"ripeness": "ripe", "limit": 3})
    conn.close()
    assert result["count"] == 0
    assert "search again" not in result["message"]


def test_guide_takes_a_supported_produce_type(tools):
    guide, _ = tools
    properties = convert_to_openai_tool(guide)["function"]["parameters"]["properties"]
    produce = properties["produce"]
    # One allowed value is shown as "const"; several become an "enum".
    assert produce.get("enum", [produce.get("const")]) == ["banana", "apple", "tomato"]
    assert properties["produce"]["default"] == "banana"

    result = guide.invoke({"produce": "banana", "stage": "ripe"})
    assert result["filters"]["produce"] == "banana"
    assert result["guide"] == {"id": "banana-selection", "version": "1"}
    # Omitting produce keeps the earlier banana behaviour.
    assert guide.invoke({"stage": "ripe"})["points"] == result["points"]
    # Omitting stage falls back to the ripe guidance.
    assert properties["stage"]["default"] == "ripe"
    assert guide.invoke({})["filters"]["stage"] == "ripe"


def test_guide_rejects_unsupported_produce_with_a_message(tools):
    guide, _ = tools
    reply = call(guide, {"produce": "mango", "stage": "ripe"})
    assert reply.status == "error"
    assert "produce" in reply.content


def test_one_shared_produce_list():
    from app.routers import guides
    from app.schemas import PRODUCE_GUIDE_KEYS

    assert PRODUCE_GUIDE_KEYS == {
        "banana": "banana-selection",
        "apple": "apple-selection",
        "tomato": "tomato-selection",
    }
    assert guides.PRODUCE_GUIDE_KEYS is PRODUCE_GUIDE_KEYS


def test_list_supported_produce_reports_guides():
    conn = init_db(":memory:")
    seed_guides(conn)
    tools = {t.name: t for t in make_database_tools(conn)}
    result = tools["list_supported_produce"].invoke({})
    assert result == {
        "count": 3,
        "produce": [
            {"produce": "banana", "guide": {"id": "banana-selection", "version": "2"}},
            {"produce": "apple", "guide": {"id": "apple-selection", "version": "1"}},
            {"produce": "tomato", "guide": {"id": "tomato-selection", "version": "1"}},
        ],
    }
    conn.execute("DELETE FROM guide_points")
    conn.execute("DELETE FROM produce_guides")
    assert tools["list_supported_produce"].invoke({})["produce"][0]["guide"] is None
    conn.close()


def test_scan_only_offers_the_tools_it_needs():
    names = [t.name for t in make_database_tools(None)]
    assert set(SCAN_TOOL_NAMES) <= set(names)
    assert "get_scan_history" not in SCAN_TOOL_NAMES


FRUITYVICE_BANANA = {
    "nutritions": {
        "calories": 96.0,
        "fat": 0.2,
        "sugar": 17.2,
        "carbohydrates": 22.0,
        "protein": 1.0,
    }
}


def fruityvice(monkeypatch, response):
    """Answer Fruityvice requests with `response` (an exception is raised)."""

    async def get(self, url, *args, **kwargs):
        if isinstance(response, Exception):
            raise response
        return httpx.Response(200, json=response, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx.AsyncClient, "get", get)


def test_nutrition_tool_returns_live_then_cached_values(monkeypatch):
    fruityvice(monkeypatch, FRUITYVICE_BANANA)
    conn = init_db(":memory:")
    nutrition = {t.name: t for t in make_database_tools(conn)}["get_nutrition_facts"]

    first = anyio.run(nutrition.ainvoke, {})
    assert first["status"] == "live"
    assert first["produce"] == "banana"
    assert first["basis_g"] == 100
    assert first["nutrients"]["sugars_g"] == 17.2
    assert first["source"]["provider"] == "fruityvice"

    second = anyio.run(nutrition.ainvoke, {"produce": "banana"})
    assert second["status"] == "cached"
    assert second["nutrients"] == first["nutrients"]
    conn.close()


def test_nutrition_tool_reports_unavailable_when_provider_fails(monkeypatch):
    fruityvice(monkeypatch, httpx.ConnectError("offline"))
    conn = init_db(":memory:")
    nutrition = {t.name: t for t in make_database_tools(conn)}["get_nutrition_facts"]
    result = anyio.run(nutrition.ainvoke, {})
    assert result["status"] == "unavailable"
    assert result["nutrients"] is None
    conn.close()


def test_nutrition_tool_is_not_offered_during_a_scan():
    assert "get_nutrition_facts" not in SCAN_TOOL_NAMES


@pytest.fixture
def compare():
    conn = init_db(":memory:")
    seed_sample_scans(conn, now=NOW)
    tools = {t.name: t for t in make_database_tools(conn, now=lambda: NOW)}
    yield lambda a, b: tools["compare_scans"].invoke(
        {"first_scan_id": a, "second_scan_id": b}
    )
    conn.close()


def test_compare_scans_describes_label_differences(compare):
    result = compare("sample_01", "sample_02")
    assert result["found"] is True
    assert [scan["id"] for scan in result["scans"]] == ["sample_01", "sample_02"]
    assert all(scan["sample"] for scan in result["scans"])
    assert result["differences"] == {
        "ripeness": {"first": "ripe", "second": "overripe"},
        "visible_condition": {"first": "no_obvious_defects", "second": "minor_defects"},
    }
    assert result["same"] == ["status", "produce"]
    assert result["summary"] == [
        "The second scan is 1 stage riper (ripe → overripe).",
        "The second scan is 1 stage more visibly damaged "
        "(no_obvious_defects → minor_defects).",
    ]
    reverse = compare("sample_02", "sample_01")["summary"]
    assert reverse[0] == "The second scan is 1 stage less ripe (overripe → ripe)."


def test_compare_scans_counts_stages_and_handles_missing_labels(compare):
    unripe_vs_overripe = compare("sample_03", "sample_10")["summary"][0]
    assert (
        unripe_vs_overripe == "The second scan is 3 stages riper (unripe → overripe)."
    )
    unclear = compare("sample_01", "sample_06")["summary"]
    assert unclear[0] == (
        "Ripeness cannot be compared: the second scan has no ripeness label."
    )
    same = compare("sample_01", "sample_01")
    assert same["differences"] == {}
    assert same["summary"][0] == "Both scans have the same ripeness (ripe)."


def test_compare_scans_reports_unknown_ids(compare):
    result = compare("sample_01", "missing_scan")
    assert result["found"] is False
    assert result["missing"] == ["missing_scan"]
    assert "get_scan_history" in result["message"]


def test_compare_scans_is_not_offered_during_a_scan():
    assert "compare_scans" not in SCAN_TOOL_NAMES
