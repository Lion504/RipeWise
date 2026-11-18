"""Qwen connected to the RipeWise database tools.

Uses the same MODEL_BASE_URL, MODEL_NAME and MODEL_API_KEY settings as the
backend, so by default it talks to the local llama.cpp server.

Run from the backend folder:
    uv run python -m app.model "I have a ripe banana, how should I store it?"
    uv run python -m app.model "Is this banana ripe?" --image photo.jpg
    uv run python -m app.model "Show my overripe scans" --trace trace.json
    uv run python -m app.model "How should I store a ripe banana?" --mcp

With --mcp the tools are loaded from the RipeWise MCP server
(scripts/mcp_guide_server.py) instead of being imported directly. The server
shares the same tools, so the model sees the same names and arguments.
"""

import argparse
import asyncio
import base64
import json
import mimetypes
import os
import re
import sys
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from langchain_core.messages import HumanMessage, SystemMessage, ToolMessage
from langchain_core.tools import BaseTool
from langchain_mcp_adapters.tools import load_mcp_tools
from langchain_openai import ChatOpenAI
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

from app.db import connect, database_path
from app.tools import make_database_tools

REPO_ROOT = Path(__file__).resolve().parents[2]
MCP_SERVER = REPO_ROOT / "scripts" / "mcp_guide_server.py"
load_dotenv(REPO_ROOT / ".env")

# Defaults match .env.example: local llama.cpp server on the laptop.
DEFAULT_BASE_URL = "http://127.0.0.1:8080/v1"
DEFAULT_MODEL = "qwen3.5-0.8b"
MAX_ROUNDS = 5

SYSTEM_PROMPT = (
    "You are RipeWise, an assistant that helps users select, store, and understand items (bananas, apples, and tomatoes). "
    "You are strictly grounded in tool retrieval and must not answer factual or advisory questions from pretraining memory. "
    "Before answering, you MUST invoke the appropriate tool to retrieve facts: "
    "- call get_produce_guide for any advice on storage, handling, defects, appearance, or ripeness stage; "
    "- call get_nutrition_facts for questions about calories, sugar, or other nutrients; "
    "- call get_scan_history when asked about previous scans; "
    "- call compare_scans to compare two saved scans; "
    "- call list_supported_produce when checking supported items. "
    "Do NOT answer from memory and do NOT tell the user to look up information elsewhere; always call the tool yourself. "
    "Base your answer strictly on the tool results and what is visible in the photo. "
    "Always cite the guide source title when answering from get_produce_guide. "
    "If a tool returns nothing or no guidance exists, state that clearly instead of guessing. "
    "When comparing scans with compare_scans, report only the exact differences and summary returned by the tool. "
    "NEVER give a food-safety verdict (do not state whether food is safe or unsafe to eat, edible, or a health risk). "
    "If asked whether food is safe to eat or rotten, state clearly that visual checks cannot establish food safety and you cannot provide food-safety verdicts. "
    "Do not give freshness percentages or eating advice. Keep answers short."
)


def get_model_name() -> str:
    return os.environ.get("MODEL_NAME") or DEFAULT_MODEL


def get_chat_model() -> ChatOpenAI:
    """Qwen behind an OpenAI-compatible endpoint (local llama.cpp by default)."""
    return ChatOpenAI(
        base_url=os.environ.get("MODEL_BASE_URL") or DEFAULT_BASE_URL,
        api_key=os.environ.get("MODEL_API_KEY") or "not-needed",
        model=get_model_name(),
        temperature=0,
        timeout=120,
    )


def image_to_data_url(path: str | Path) -> str:
    """Encode a JPEG or PNG file so it can be sent inside the message."""
    path = Path(path)
    mime = mimetypes.guess_type(path.name)[0]
    if mime not in ("image/jpeg", "image/png"):
        raise ValueError(f"Only JPEG or PNG images are supported, got {path.name}")
    encoded = base64.b64encode(path.read_bytes()).decode("ascii")
    return f"data:{mime};base64,{encoded}"


def _clean_answer(text: str) -> str:
    """Remove any <think> reasoning block the model may include."""
    return re.sub(r"<think>.*?</think>", "", text or "", flags=re.DOTALL).strip()


@asynccontextmanager
async def mcp_tools() -> AsyncIterator[list[BaseTool]]:
    """Start the RipeWise MCP server and load its tools as LangChain tools."""
    server = StdioServerParameters(
        command=sys.executable, args=[str(MCP_SERVER)], env=dict(os.environ)
    )
    async with (
        stdio_client(server) as (read, write),
        ClientSession(read, write) as session,
    ):
        await session.initialize()
        yield await load_mcp_tools(session)


def _as_result(output):
    """MCP tools return text blocks; turn them back into the tool's JSON result."""
    if isinstance(output, list):
        output = "".join(
            block.get("text", "") if isinstance(block, dict) else str(block)
            for block in output
        )
    if isinstance(output, str):
        try:
            return json.loads(output)
        except json.JSONDecodeError:
            return output
    return output


async def arun_assistant(
    question, image_path=None, conn=None, model=None, use_mcp=False
):
    """Ask the assistant a question and return the answer with a full trace.

    The model decides which tools to call. Python runs them and sends the
    results back, until the model gives a final answer or MAX_ROUNDS is reached.
    With use_mcp=True the tools come from the MCP server instead of SQLite.
    """
    if use_mcp:
        async with mcp_tools() as tools:
            return await _run(question, image_path, tools, model, "mcp")
    own_conn = conn is None
    conn = conn or connect(database_path())
    try:
        return await _run(
            question, image_path, make_database_tools(conn), model, "direct"
        )
    finally:
        if own_conn:
            conn.close()


def run_assistant(question, image_path=None, conn=None, model=None, use_mcp=False):
    """Synchronous wrapper around arun_assistant."""
    return asyncio.run(arun_assistant(question, image_path, conn, model, use_mcp))


async def _run(question, image_path, tools, model, tools_via):
    tools_by_name = {t.name: t for t in tools}
    llm = (model or get_chat_model()).bind_tools(tools)

    if image_path:
        url = image_to_data_url(image_path)
        content = [
            {"type": "text", "text": question},
            {"type": "image_url", "image_url": {"url": url}},
        ]
    else:
        content = question
    messages = [SystemMessage(SYSTEM_PROMPT), HumanMessage(content=content)]

    trace = {
        "model": getattr(model, "model_name", None) or get_model_name(),
        "tools_via": tools_via,
        "question": question,
        "image": str(image_path) if image_path else None,
        "tool_calls": [],
        "answer": None,
        "status": "max_rounds_reached",
    }
    start = time.perf_counter()
    try:
        for round_number in range(1, MAX_ROUNDS + 1):
            reply = await llm.ainvoke(messages)
            messages.append(reply)
            if not reply.tool_calls:
                trace["answer"] = _clean_answer(reply.content)
                trace["status"] = "answered"
                break
            for call in reply.tool_calls:
                tool = tools_by_name.get(call["name"])
                if tool is None:
                    result = {"error": f"Unknown tool {call['name']!r}"}
                else:
                    result = _as_result(await tool.ainvoke(call["args"]))
                trace["tool_calls"].append(
                    {
                        "round": round_number,
                        "tool": call["name"],
                        "args": call["args"],
                        "result": result,
                    }
                )
                messages.append(
                    ToolMessage(
                        content=result
                        if isinstance(result, str)
                        else json.dumps(result, ensure_ascii=False),
                        tool_call_id=call["id"],
                    )
                )
    except Exception as error:  # network, quota or model errors
        trace["status"] = "error"
        trace["error"] = f"{type(error).__name__}: {error}"
    finally:
        trace["duration_ms"] = round((time.perf_counter() - start) * 1000)
    return trace


def main() -> None:
    parser = argparse.ArgumentParser(description="Ask the RipeWise assistant.")
    parser.add_argument("question")
    parser.add_argument("--image", help="path to a JPEG or PNG photo")
    parser.add_argument("--trace", help="save the full trace to this JSON file")
    parser.add_argument(
        "--mcp",
        action="store_true",
        help="load the tools through the RipeWise MCP server",
    )
    args = parser.parse_args()

    trace = run_assistant(args.question, image_path=args.image, use_mcp=args.mcp)
    print(f"[tools] {trace['tools_via']}")
    for call in trace["tool_calls"]:
        result = call["result"]
        count = result.get("count", "?") if isinstance(result, dict) else result
        print(f"[tool] {call['tool']}({call['args']}) -> {count}")
    print(f"[status] {trace['status']} in {trace['duration_ms']} ms")
    print(trace.get("answer") or trace.get("error"))
    if args.trace:
        Path(args.trace).write_text(
            json.dumps(trace, indent=2, ensure_ascii=False), encoding="utf-8"
        )
        print(f"[saved] {args.trace}")


if __name__ == "__main__":
    main()
