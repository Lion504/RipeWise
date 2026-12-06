"""MCP client demonstrating tool discovery and invocation via the produce guide server.

Launches the guide MCP server as a subprocess over stdio transport, discovers its
tools, calls get_produce_guide and get_scan_history, and prints the results.

Usage:
    uv run --locked python scripts/mcp_client_demo.py
"""

import asyncio
import json
import os
import sys
from pathlib import Path

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

REPO_ROOT = Path(__file__).resolve().parents[1]
SERVER_SCRIPT = REPO_ROOT / "scripts" / "mcp_guide_server.py"

# Resolve the Python interpreter from the backend venv so the server has the
# same environment (langchain, sqlite helpers, etc.) as the rest of the project
PYTHON = REPO_ROOT / "backend" / ".venv" / "bin" / "python"
if not PYTHON.exists():
    PYTHON = Path(sys.executable)


async def main() -> None:
    database_path = os.environ.get("DATABASE_PATH")
    server_params = StdioServerParameters(
        command=str(PYTHON),
        args=[str(SERVER_SCRIPT)],
        env={"DATABASE_PATH": database_path} if database_path is not None else None,
    )

    print("Connecting to ripewise-guide MCP server …")
    async with stdio_client(server_params) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()

            # ── Discover tools ────────────────────────────────────────────────
            tools_response = await session.list_tools()
            tool_names = [t.name for t in tools_response.tools]
            print(f"\nAvailable tools: {tool_names}")

            # ── Call get_produce_guide ────────────────────────────────────────
            print("\nCalling get_produce_guide(produce='banana', stage='ripe') …")
            result = await session.call_tool(
                "get_produce_guide",
                {"produce": "banana", "stage": "ripe"},
            )

            # MCP returns content as a list of TextContent objects
            raw = result.content[0].text if result.content else "{}"
            payload = json.loads(raw)
            guide = payload.get("guide") or {}

            print("\n── Guide result ─────────────────────────────────────────────")
            print(f"  Filters : {payload.get('filters')}")
            print(f"  Guide   : {guide.get('id')} v{guide.get('version')}")
            print("  Points:")
            for point in payload.get("points", []):
                print(f"    • {point['text']} ({point['source_title']})")

            # ── Call get_scan_history ─────────────────────────────────────────
            print("\nCalling get_scan_history(ripeness='overripe', limit=3) …")
            history = await session.call_tool(
                "get_scan_history", {"ripeness": "overripe", "limit": 3}
            )
            scans = json.loads(history.content[0].text if history.content else "{}")
            print(f"  Found {scans.get('count', 0)} scan(s)")
            for record in scans.get("records", []):
                sample = " (sample)" if record["sample"] else ""
                print(f"    • {record['id']}: {record['ripeness']}{sample}")

            # ── Call with an unsupported produce type ─────────────────────────
            print("\nCalling get_produce_guide(produce='dragonfruit') …")
            err_result = await session.call_tool(
                "get_produce_guide",
                {"produce": "dragonfruit", "stage": "ripe"},
            )
            err_text = err_result.content[0].text if err_result.content else ""
            print(f"  Rejected: {err_result.isError}")
            print(f"  Error response: {err_text.splitlines()[0] if err_text else ''}")

    print("\nMCP client demo complete.")


if __name__ == "__main__":
    asyncio.run(main())
