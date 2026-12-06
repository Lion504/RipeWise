"""Shared helpers for the model scan tests: a scripted chat model and replies."""

import io
import json
from typing import Any

from langchain_core.messages import AIMessage
from PIL import Image


def make_test_image_bytes() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (64, 64), "yellow").save(buffer, format="JPEG")
    return buffer.getvalue()


class MockLLM:
    """Mock LangChain chat model: records bind() arguments and scripted answers."""

    def __init__(self, responses: list[Any]):
        self.responses = list(responses)
        self.invocations: list[Any] = []
        self.bound: list[dict[str, Any]] = []
        self._current: dict[str, Any] = {}

    def bind(self, **kwargs):
        self.bound.append(kwargs)
        bound = _Bound(self, kwargs)
        return bound


class _Bound:
    def __init__(self, parent: MockLLM, kwargs: dict[str, Any]):
        self.parent = parent
        self.kwargs = kwargs

    async def ainvoke(self, messages: list[Any]) -> AIMessage:
        parent = self.parent
        parent.invocations.append((self.kwargs, messages))
        if not parent.responses:
            raise RuntimeError("MockLLM ran out of configured responses")
        res = parent.responses.pop(0)
        if isinstance(res, Exception):
            raise res
        return res


def reply(**fields) -> AIMessage:
    return AIMessage(content=json.dumps(fields))


def tool_reply(**args) -> AIMessage:
    call = {"name": "get_produce_guide", "args": args, "id": "call_1"}
    return AIMessage(content="", tool_calls=[call])


def assessed(fruit="apple", stage="mature"):
    return [reply(produce=fruit), reply(stage=stage)]
