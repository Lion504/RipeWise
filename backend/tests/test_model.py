"""The chat assistant gives the model the same tools directly or through MCP."""

import pytest
from langchain_core.messages import AIMessage

from app.config import get_settings
from app.db import init_db, seed_guides, seed_sample_scans
from app.model import run_assistant

QUESTION = "I have a ripe banana, how should I store it?"


class ScriptedModel:
    """Requests one guide lookup, then answers; records the tools it was given."""

    model_name = "scripted-test-model"

    def __init__(self):
        self.tool_names = None
        self.replies = [
            AIMessage(
                content="",
                tool_calls=[
                    {
                        "name": "get_produce_guide",
                        "args": {"stage": "ripe", "topic": "storage"},
                        "id": "call_guide",
                    }
                ],
            ),
            AIMessage(content="Keep it in a dry place at about 16-21 °C."),
        ]

    def bind_tools(self, tools):
        self.tool_names = [tool.name for tool in tools]
        return self

    async def ainvoke(self, messages):
        return self.replies.pop(0)


@pytest.fixture
def database(tmp_path, monkeypatch):
    path = tmp_path / "chat.sqlite"
    conn = init_db(path)
    seed_guides(conn)
    seed_sample_scans(conn)
    conn.close()
    monkeypatch.setenv("DATABASE_PATH", str(path))
    get_settings.cache_clear()
    yield path
    get_settings.cache_clear()


def test_chat_gets_the_same_tools_and_results_through_mcp(database):
    direct_model, mcp_model = ScriptedModel(), ScriptedModel()
    direct = run_assistant(QUESTION, model=direct_model)
    via_mcp = run_assistant(QUESTION, model=mcp_model, use_mcp=True)

    assert direct["tools_via"] == "direct"
    assert via_mcp["tools_via"] == "mcp"
    assert mcp_model.tool_names == direct_model.tool_names
    assert direct_model.tool_names == [
        "get_produce_guide",
        "get_scan_history",
        "list_supported_produce",
        "get_nutrition_facts",
        "compare_scans",
    ]

    assert via_mcp["status"] == direct["status"] == "answered", via_mcp.get("error")
    assert via_mcp["tool_calls"] == direct["tool_calls"]
    result = via_mcp["tool_calls"][0]["result"]
    assert result["guide"]["id"] == "banana-selection"
    assert all(point["topic"] == "storage" for point in result["points"])
    assert via_mcp["answer"] == direct["answer"]
