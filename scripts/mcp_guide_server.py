"""MCP server sharing the RipeWise database tools with other AI assistants.

It shares the same LangChain tools the app's model uses (backend/app/tools.py):
names, arguments, allowed values and results are identical, so a tool added
there only needs one line here. Every call opens the configured database
read-only; nothing is created, migrated or changed.

Designed to be launched as a subprocess by an MCP client via stdio transport.
Run directly for testing:
    uv run --locked python scripts/mcp_guide_server.py
"""

import inspect
import sqlite3
import sys
from collections.abc import Callable
from contextlib import closing
from pathlib import Path
from typing import Annotated, Any

# Allow imports from backend/ when launched as a subprocess
REPO_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO_ROOT / "backend"))

from mcp.server.fastmcp import FastMCP  # noqa: E402
from mcp.types import ToolAnnotations  # noqa: E402
from pydantic import Field  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.tools import make_database_tools  # noqa: E402

mcp = FastMCP(
    name="ripewise-guide",
    instructions=(
        "Provides read-only access to RipeWise data stored in SQLite. Call "
        "get_produce_guide for reviewed selection points for a ripeness stage, "
        "get_scan_history for the user's saved scans, list_supported_produce for "
        "the produce types RipeWise supports, get_nutrition_facts for reference "
        "nutrition values per 100 g, and compare_scans to compare two saved scans."
    ),
)

# Tools built only to read their name, description and arguments.
_TEMPLATES = {tool.name: tool for tool in make_database_tools(None)}


def _open_read_only() -> sqlite3.Connection:
    """Open the configured existing database; fails instead of creating it."""
    path = Path(get_settings().resolved_database_path())
    conn = sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    return conn


def _share(name: str) -> Callable[..., dict]:
    """Register the app tool `name` on this server and return its MCP function."""
    template = _TEMPLATES[name]

    def run(**arguments: Any) -> dict:
        with closing(_open_read_only()) as conn:
            tools = {tool.name: tool for tool in make_database_tools(conn)}
            return tools[name].invoke(arguments)

    async def run_async(**arguments: Any) -> dict:
        with closing(_open_read_only()) as conn:
            tools = {tool.name: tool for tool in make_database_tools(conn)}
            return await tools[name].ainvoke(arguments)

    # Tools that call other services (e.g. nutrition) only run asynchronously.
    if template.coroutine is not None:
        run = run_async

    # FastMCP reads a tool's inputs from the function signature, so build it
    # from the app tool's argument model: same names, types, limits and help.
    run.__signature__ = inspect.Signature(
        [
            inspect.Parameter(
                field_name,
                inspect.Parameter.KEYWORD_ONLY,
                default=field.default,
                annotation=Annotated[
                    (
                        field.annotation,
                        *field.metadata,
                        Field(description=field.description),
                    )
                ],
            )
            for field_name, field in template.args_schema.model_fields.items()
        ],
        return_annotation=dict,
    )
    run.__name__ = name
    run.__doc__ = template.description
    mcp.add_tool(
        run,
        name=name,
        description=template.description,
        annotations=ToolAnnotations(readOnlyHint=True),
    )
    return run


get_produce_guide = _share("get_produce_guide")
get_scan_history = _share("get_scan_history")
list_supported_produce = _share("list_supported_produce")
get_nutrition_facts = _share("get_nutrition_facts")
compare_scans = _share("compare_scans")


if __name__ == "__main__":
    mcp.run(transport="stdio")
