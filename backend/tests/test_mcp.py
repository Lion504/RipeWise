"""Tests for the MCP guide server tool."""

import sys
from pathlib import Path

# Ensure scripts directory is importable
REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "scripts"))

from mcp_guide_server import get_produce_guide  # noqa: E402


def test_mcp_get_produce_guide_banana_ripe():
    res = get_produce_guide(produce="banana", stage="ripe")
    assert res["produce"] == "banana"
    assert res["stage"] == "ripe"
    assert isinstance(res["points"], list)
    assert len(res["points"]) > 0


def test_mcp_get_produce_guide_banana_topic():
    res = get_produce_guide(produce="banana", topic="storage")
    assert res["produce"] == "banana"
    assert res["topic"] == "storage"
    assert isinstance(res["points"], list)
    assert len(res["points"]) > 0
    # Every point should be related to storage
    for point in res["points"]:
        assert point["topic"] == "storage"


def test_mcp_get_produce_guide_unsupported():
    res = get_produce_guide(produce="watermelon")
    assert "error" in res
    assert "Unsupported produce 'watermelon'" in res["error"]
