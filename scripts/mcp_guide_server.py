"""MCP server exposing the produce guide database as a read-only tool.

Designed to be launched as a subprocess by an MCP client via stdio transport.
Run directly for testing:
    uv run --locked python scripts/mcp_guide_server.py
"""

import sys
from pathlib import Path

# Allow imports from backend/ when launched as a subprocess
REPO_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO_ROOT / "backend"))

from mcp.server.fastmcp import FastMCP  # noqa: E402

from app.db import find_guide_points, init_db  # noqa: E402

DATABASE_PATH = REPO_ROOT / "backend" / "data" / "ripewise.db"

mcp = FastMCP(
    name="ripewise-guide",
    instructions=(
        "Provides read-only access to the RipeWise produce-selection guides stored in "
        "SQLite. Call get_produce_guide to look up reviewed selection points for a given "
        "ripeness stage."
    ),
)

# Open one connection for the lifetime of this server process
_conn = init_db(str(DATABASE_PATH))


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
    points = find_guide_points(_conn, guide_id, stage=stage, topic=topic)

    return {
        "produce": produce,
        "stage": stage,
        "topic": topic,
        "points": [p.model_dump() if hasattr(p, "model_dump") else p for p in points],
    }


if __name__ == "__main__":
    mcp.run(transport="stdio")
