"""MCP guide tests use an explicit temporary database, never the app database."""

import importlib.util
import os
import shutil
import subprocess
import sys
from pathlib import Path

import anyio
import httpx
import pytest
from langchain_core.utils.function_calling import convert_to_openai_tool

from app.config import get_settings
from app.db import init_db, seed_guides, seed_sample_scans
from app.tools import make_database_tools

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "mcp_guide_server.py"


@pytest.fixture
def mcp_module(tmp_path, monkeypatch):
    database = tmp_path / "configured.sqlite"
    conn = init_db(database)
    seed_guides(conn)
    seed_sample_scans(conn)
    conn.close()
    # Copying also contains any legacy import-time default path within tmp_path.
    scripts = tmp_path / "scripts"
    scripts.mkdir()
    target = scripts / SCRIPT.name
    shutil.copyfile(SCRIPT, target)
    monkeypatch.setenv("DATABASE_PATH", str(database))
    get_settings.cache_clear()
    spec = importlib.util.spec_from_file_location("ripewise_test_mcp", target)
    module = importlib.util.module_from_spec(spec)
    monkeypatch.setitem(sys.modules, spec.name, module)
    spec.loader.exec_module(module)
    yield module
    get_settings.cache_clear()


def test_mcp_shares_the_same_tools_as_the_app(mcp_module):
    shared = anyio.run(mcp_module.mcp.list_tools)
    app_tools = make_database_tools(None)
    assert [t.name for t in shared] == [t.name for t in app_tools]
    for mcp_tool, app_tool in zip(shared, app_tools, strict=True):
        app_schema = convert_to_openai_tool(app_tool)["function"]
        assert mcp_tool.description == app_tool.description
        assert mcp_tool.annotations.readOnlyHint is True
        assert mcp_tool.inputSchema.get("required", []) == app_schema["parameters"].get(
            "required", []
        )
        for name, expected in app_schema["parameters"]["properties"].items():
            actual = mcp_tool.inputSchema["properties"][name]
            for key in ("enum", "const", "anyOf", "default", "minimum", "maximum"):
                assert actual.get(key) == expected.get(key), (name, key)
            assert actual["description"] == expected["description"]


def test_mcp_get_produce_guide_banana_ripe(mcp_module):
    result = mcp_module.get_produce_guide(produce="banana", stage="ripe")
    assert result["filters"]["produce"] == "banana"
    assert result["filters"]["stage"] == "ripe"
    assert result["guide"]["id"] == "banana-selection"
    assert result["points"]
    assert all(p["stage"] in {"ripe", "any"} for p in result["points"])
    assert all(p["source_url"].startswith("https://") for p in result["points"])


def test_mcp_get_produce_guide_banana_topic(mcp_module):
    result = mcp_module.get_produce_guide(stage="ripe", topic="storage")
    assert result["filters"]["produce"] == "banana"
    assert result["filters"]["topic"] == "storage"
    assert result["points"]
    assert all(point["topic"] == "storage" for point in result["points"])


@pytest.mark.parametrize("produce", ["apple", "tomato"])
def test_mcp_get_produce_guide_other_items(mcp_module, produce):
    result = mcp_module.get_produce_guide(produce=produce, stage="ripe")
    assert result["filters"]["produce"] == produce
    assert result["guide"]["id"] == f"{produce}-selection"
    assert result["points"]
    assert all(p["stage"] in {"ripe", "any"} for p in result["points"])
    assert all(p["source_url"].startswith("https://") for p in result["points"])


def test_mcp_list_supported_produce_lists_every_item(mcp_module):
    result = mcp_module.list_supported_produce()
    assert result["count"] == 3
    by_name = {entry["produce"]: entry["guide"] for entry in result["produce"]}
    assert set(by_name) == {"banana", "apple", "tomato"}
    for name, guide in by_name.items():
        assert guide is not None
        assert guide["id"] == f"{name}-selection"


def test_mcp_rejects_unsupported_produce(mcp_module):
    async def call():
        await mcp_module.mcp.call_tool(
            "get_produce_guide", {"produce": "watermelon", "stage": "ripe"}
        )

    with pytest.raises(Exception, match="produce"):
        anyio.run(call)


def test_mcp_get_scan_history_reads_saved_scans(mcp_module):
    result = mcp_module.get_scan_history(ripeness="overripe", limit=5)
    assert result["count"] == 3
    assert all(r["ripeness"] == "overripe" and r["sample"] for r in result["records"])


def test_mcp_nutrition_returns_live_values_from_a_read_only_database(
    mcp_module, monkeypatch
):
    """The provider answered, so storing the copy failing must not hide it."""

    async def get(self, url, *args, **kwargs):
        return httpx.Response(
            200,
            json={
                "nutritions": {
                    "calories": 96.0,
                    "fat": 0.2,
                    "sugar": 17.2,
                    "carbohydrates": 22.0,
                    "protein": 1.0,
                }
            },
            request=httpx.Request("GET", url),
        )

    monkeypatch.setattr(httpx.AsyncClient, "get", get)
    result = anyio.run(mcp_module.get_nutrition_facts)
    assert result["status"] == "live"
    assert result["nutrients"]["energy_kcal"] == 96.0


def test_mcp_compare_scans_reads_saved_scans(mcp_module):
    result = mcp_module.compare_scans(
        first_scan_id="sample_01", second_scan_id="sample_02"
    )
    assert result["found"] is True
    assert result["differences"]["ripeness"] == {"first": "ripe", "second": "overripe"}


def test_mcp_import_and_missing_database_lookup_never_create_database(tmp_path):
    scripts = tmp_path / "scripts"
    scripts.mkdir()
    target = scripts / SCRIPT.name
    shutil.copyfile(SCRIPT, target)
    database = tmp_path / "not-created" / "guides.sqlite"
    code = """
import importlib.util, pathlib, sqlite3, sys
spec = importlib.util.spec_from_file_location('isolated_mcp', sys.argv[1])
module = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = module
spec.loader.exec_module(module)
assert not pathlib.Path(sys.argv[2]).exists(), 'configured DB created on import'
assert not pathlib.Path(sys.argv[3]).exists(), 'default DB created on import'
try:
    module.get_produce_guide(produce='banana', stage='ripe')
except sqlite3.OperationalError:
    pass
else:
    raise AssertionError('missing read-only database must not initialize or migrate')
assert not pathlib.Path(sys.argv[2]).exists()
assert not pathlib.Path(sys.argv[3]).exists()
"""
    result = subprocess.run(
        [
            sys.executable,
            "-c",
            code,
            str(target),
            str(database),
            str(tmp_path / "backend/data/ripewise.db"),
        ],
        cwd=tmp_path,
        env={
            **os.environ,
            "DATABASE_PATH": str(database),
            "PYTHONPATH": str(SCRIPT.parents[1] / "backend"),
        },
        text=True,
        capture_output=True,
        timeout=15,
    )
    assert result.returncode == 0, result.stderr
