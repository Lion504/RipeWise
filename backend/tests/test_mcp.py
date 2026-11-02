"""MCP guide tests use an explicit temporary database, never the app database."""

import importlib.util
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

from app.config import get_settings
from app.db import init_db, seed_guides

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "mcp_guide_server.py"


@pytest.fixture
def mcp_module(tmp_path, monkeypatch):
    database = tmp_path / "configured.sqlite"
    conn = init_db(database)
    seed_guides(conn)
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


def test_mcp_get_produce_guide_banana_ripe(mcp_module):
    result = mcp_module.get_produce_guide(produce="banana", stage="ripe")
    assert result["produce"] == "banana"
    assert result["stage"] == "ripe"
    assert result["points"]
    assert all(p["stage"] in {"ripe", "any"} for p in result["points"])


def test_mcp_get_produce_guide_banana_topic(mcp_module):
    result = mcp_module.get_produce_guide(produce="banana", topic="storage")
    assert result["produce"] == "banana"
    assert result["topic"] == "storage"
    assert result["points"]
    assert all(point["topic"] == "storage" for point in result["points"])


def test_mcp_get_produce_guide_unsupported(mcp_module):
    result = mcp_module.get_produce_guide(produce="watermelon")
    assert "Unsupported produce 'watermelon'" in result["error"]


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
    module.get_produce_guide('banana', stage='ripe')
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
