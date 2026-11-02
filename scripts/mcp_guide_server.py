"""MCP server exposing the produce guide database as a read-only tool.

Designed to be launched as a subprocess by an MCP client via stdio transport.
Run directly for testing:
    uv run --locked python scripts/mcp_guide_server.py
"""

import sqlite3
import sys
from contextlib import closing
from pathlib import Path

# Allow imports from backend/ when launched as a subprocess
REPO_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO_ROOT / "backend"))

from mcp.server.fastmcp import FastMCP  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.db import find_guide_points  # noqa: E402

mcp = FastMCP(
    name="ripewise-guide",
    instructions=(
        "Provides read-only access to the RipeWise produce-selection guides stored in "
        "SQLite. Call get_produce_guide to look up reviewed selection points for a given "
        "ripeness stage."
    ),
)


@mcp.tool()
def get_produce_guide(
    produce: str,
    stage: str | None = None,
    topic: str | None = None,
) -> dict:
    """Return reviewed selection guidance for a produce type.

    Args:
        produce: Produce type. Currently supports 'banana'.
        stage:   Optional ripeness stage filter: 'unripe', 'turning', 'ripe',
                 or 'overripe'. Omit to retrieve points for all stages.
        topic:   Optional subject filter: 'appearance', 'storage', 'uses', or
                 'defects'. Omit to retrieve all topics.

    Returns:
        A dict with keys 'produce', 'stage', 'topic', and 'points' (list of
        strings). Returns an error key if the produce type is not supported.
    """
    supported = {"banana"}
    if produce not in supported:
        return {
            "error": f"Unsupported produce '{produce}'. Supported: {sorted(supported)}."
        }

    guide_id = f"{produce}-selection"
    path = Path(get_settings().resolved_database_path())
    with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)) as conn:
        conn.row_factory = sqlite3.Row
        points = find_guide_points(conn, guide_id, stage=stage, topic=topic)

    return {
        "produce": produce,
        "stage": stage,
        "topic": topic,
        "points": [p.model_dump() if hasattr(p, "model_dump") else p for p in points],
    }


if __name__ == "__main__":
    mcp.run(transport="stdio")
