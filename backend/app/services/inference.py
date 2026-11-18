"""Inference coordination service supporting mock mode and LangChain model integration."""

import base64
import json
import logging
import sqlite3
import time
from typing import Annotated, Any

import anyio
import httpx
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
from langchain_openai import ChatOpenAI
from openai import APIConnectionError, APITimeoutError
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.config import Settings
from app.db import find_guide_points, get_latest_guide
from app.errors import (
    InvalidModelResponseError,
    ModelTimeoutError,
    ModelUnavailableError,
)
from app.schemas import (
    PRODUCE_GUIDE_KEYS,
    GuideRef,
    Inference,
    Produce,
    Ripeness,
    ScanCreate,
    Status,
    VisibleCondition,
)
from app.services.images import prepare_for_model

logger = logging.getLogger("ripewise.inference")

# Limits keep a forced answer short, so a looping model cannot fill its token budget.
MAX_ITEMS = 5
MAX_TEXT_LENGTH = 400
Text = Annotated[str, Field(min_length=1, max_length=MAX_TEXT_LENGTH)]


class ModelAssessment(BaseModel):
    """The fields the model must return; llama.cpp turns this into a grammar."""

    model_config = ConfigDict(extra="forbid")

    status: Status
    produce: Produce | None
    ripeness: Ripeness | None
    visible_condition: VisibleCondition | None
    observations: list[Text] = Field(min_length=1, max_length=MAX_ITEMS)
    selection_note: Text
    limitations: list[Text] = Field(min_length=1, max_length=MAX_ITEMS)


# OpenAI-compatible structured output: llama.cpp only lets the model write JSON
# that matches this schema, so wrong types (e.g. limitations as text) cannot occur.
ASSESSMENT_RESPONSE_FORMAT = {
    "type": "json_schema",
    "json_schema": {
        "name": "banana_assessment",
        "strict": True,
        "schema": ModelAssessment.model_json_schema(),
    },
}

SYSTEM_PROMPT = """You are an expert produce quality and ripeness assessor for RipeWise.
Your task is to analyze the provided produce photo and produce an accurate visual assessment.

Guidelines:
1. Target Produce: Initially only bananas are supported.
   - If the photo clearly shows a banana, set status to 'assessed'.
   - If the photo is too blurry, dark, obstructed, or ambiguous to determine, set status to 'unclear'.
   - If the photo clearly contains no banana (e.g. car, person, shoe), set status to 'unsupported'.

2. Assessment Vocabulary (docs/BANANA_LABELS.md):
   - Ripeness: 'unripe', 'turning', 'ripe', 'overripe', or null
   - Visible Condition: 'no_obvious_defects', 'minor_defects', 'major_defects', 'possible_decay', or null

3. Tool Usage:
   - When you assess a banana's ripeness stage, you MUST invoke the `get_produce_guide` tool with the assessed stage (e.g. stage='ripe') to retrieve stored guidance points.
   - If you are not sure the photo shows supported produce, you may call
     `list_supported_produce`; anything it does not list is 'unsupported'.

   Describe visible appearance only. Do not give a freshness percentage, food-safety
   verdict, consumption-time recommendation, or automatic buy decision. Spotting
   alone does not establish decay; a photo cannot establish internal quality.

4. Output Format:
   Your final output MUST be a single valid JSON object adhering strictly to this schema:
   {
     "status": "assessed" | "unclear" | "unsupported",
     "produce": "banana" | null,
     "ripeness": "unripe" | "turning" | "ripe" | "overripe" | null,
     "visible_condition": "no_obvious_defects" | "minor_defects" | "major_defects" | "possible_decay" | null,
     "observations": ["observation 1", "observation 2"],
     "selection_note": "A clear, helpful summary note explaining the visible evidence.",
     "limitations": ["Limitation note stating internal quality or firmness cannot be determined from a photo."]
   }
   Do not include any text outside the JSON object.
"""

# The scan prompt: the guidelines without tool instructions, since the scan
# makes no tool calls. The guide is looked up from the stored data after the answer.
SCAN_PROMPT = (
    SYSTEM_PROMPT[: SYSTEM_PROMPT.index("3. Tool Usage:")]
    + """3. Describe visible appearance only. Spotting alone does not establish decay.
A photo cannot establish internal quality. Do not give food safety verdicts,
freshness percentages, consumption-time recommendations or buy decisions.
"""
    + SYSTEM_PROMPT[SYSTEM_PROMPT.index("4. Output Format:") :]
)


LABEL_FIELDS = frozenset({"status", "produce", "ripeness", "visible_condition"})


def _status_consistent_format():
    """Simple-mode schema: each status allows only the labels it can carry.

    The app's schema lets a model answer status "unsupported" with a ripeness, or
    produce "banana" with status "unsupported"; ScanCreate rejects both. Field sets,
    value sets and length limits are taken from ModelAssessment.
    """
    props = ModelAssessment.model_json_schema()["properties"]
    # No `pattern` keywords: the local llama.cpp server ignores \s/\S, and with
    # literal-character patterns it stopped enforcing the schema on long answers.
    # Blank text is rejected after parsing instead, and the scan retries once.
    shared = {
        name: schema for name, schema in props.items() if name not in LABEL_FIELDS
    }
    null = {"type": "null"}

    def branch(status, produce, ripeness, condition):
        return {
            "type": "object",
            "properties": {
                "status": {"const": status, "type": "string"},
                "produce": produce,
                "ripeness": ripeness,
                "visible_condition": condition,
                **shared,
            },
            "required": ["status", "produce", "ripeness", "visible_condition", *shared],
            "additionalProperties": False,
        }

    banana = props["produce"]["anyOf"][0]
    return {
        "type": "json_schema",
        "json_schema": {
            "name": "banana_assessment_strict",
            "strict": True,
            "schema": {
                "anyOf": [
                    branch(
                        "assessed",
                        banana,
                        props["ripeness"]["anyOf"][0],
                        props["visible_condition"]["anyOf"][0],
                    ),
                    branch("unclear", {"anyOf": [banana, null]}, null, null),
                    branch("unsupported", null, null, null),
                ]
            },
        },
    }


SCAN_RESPONSE_FORMAT = _status_consistent_format()


def extract_json_from_text(text: str) -> dict[str, Any]:
    """Extract and parse a JSON object from raw model output or markdown code blocks."""
    cleaned = text.strip()
    if cleaned.startswith("```"):
        lines = cleaned.split("\n")
        if lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        cleaned = "\n".join(lines).strip()

    try:
        parsed = json.loads(cleaned)
    except json.JSONDecodeError:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        try:
            parsed = json.loads(cleaned[start : end + 1])
        except json.JSONDecodeError as exc:
            raise InvalidModelResponseError() from exc
    if not isinstance(parsed, dict):
        raise InvalidModelResponseError()
    return parsed


def generate_mock_scan(
    conn: sqlite3.Connection,
    produce: str = "banana",
    duration_ms: int = 150,
) -> ScanCreate:
    """Produce a realistic mock assessment adhering to docs/API.md."""
    target_produce = produce if produce in PRODUCE_GUIDE_KEYS else "banana"
    latest_guide = get_latest_guide(conn, PRODUCE_GUIDE_KEYS[target_produce])
    guide_ref = (
        GuideRef(id=latest_guide.id, version=latest_guide.version)
        if latest_guide
        else None
    )

    if target_produce == "apple":
        observations = [
            "The skin exhibits vibrant red coloration with healthy taut texture.",
            "No significant bruising, soft spots, or surface punctures are visible.",
        ]
        selection_note = (
            "The visible taut skin and full color suggest a crisp, ripe apple."
        )
        condition = "no_obvious_defects"
    elif target_produce == "tomato":
        observations = [
            "The skin exhibits an even, glossy light-red to red color across the surface.",
            "No radial growth cracks, blossom-end rot, or soft bruising are visible.",
        ]
        selection_note = "The visible uniform red skin suggests a ripe, firm tomato suitable for slicing."
        condition = "no_obvious_defects"
    else:
        observations = [
            "The peel is predominantly yellow with minimal green remaining at the stem.",
            "Minor superficial scratches and light surface marks are visible on the outer curve.",
        ]
        selection_note = (
            "The visible yellow peel suggests a ripe banana with minor surface marks."
        )
        condition = "minor_defects"

    return ScanCreate(
        status="assessed",
        produce=target_produce,
        ripeness="ripe",
        visible_condition=condition,
        observations=observations,
        selection_note=selection_note,
        limitations=[
            "Firmness, internal quality, smell, and spoilage cannot be assessed from this photo.",
        ],
        guide=guide_ref,
        inference=Inference(
            mode="mock",
            model=None,
            duration_ms=duration_ms,
        ),
    )


def _build_chat_model(settings: Settings) -> ChatOpenAI:
    """Create the llama.cpp chat client, with the token cap and thinking mode.

    With MODEL_THINKING=false the request asks for thinking off and sends no
    budget. With it on, the budget (if set) turns thinking on as before.
    """
    kwargs: dict[str, Any] = {
        "base_url": settings.model_base_url,
        "api_key": settings.model_api_key or "not-needed",
        "model": settings.model_name,
        "timeout": settings.model_timeout_seconds,
        "max_retries": 0,
        "temperature": 0.2,
        "max_tokens": settings.model_max_tokens,
    }
    if not settings.model_thinking:
        kwargs["extra_body"] = {"chat_template_kwargs": {"enable_thinking": False}}
    elif settings.model_thinking_budget is not None:
        kwargs["extra_body"] = {
            "chat_template_kwargs": {"enable_thinking": True},
            "thinking_budget_tokens": settings.model_thinking_budget,
        }
    return ChatOpenAI(**kwargs)


async def execute_langchain_inference(
    conn: sqlite3.Connection,
    image_bytes: bytes,
    expected_produce: str | None,
    settings: Settings,
    *,
    llm: Any = None,
    image_mime_type: str = "image/jpeg",
    system_prompt: str = SCAN_PROMPT,
) -> ScanCreate:
    """Assess a photo with one schema-constrained model call via LangChain and llama.cpp.

    No tools are offered to the model. An invalid answer is retried once with the
    same request; a second invalid answer raises InvalidModelResponseError. For an
    assessed banana the stored guide for its ripeness is attached after validation.
    """
    start_time = time.perf_counter()

    if llm is None:
        llm = _build_chat_model(settings)

    # Shrink the photo for the model, then encode it as a base64 data URL
    prepared_bytes = prepare_for_model(image_bytes, mime_type=image_mime_type)
    b64_image = base64.b64encode(prepared_bytes).decode("utf-8")
    image_data_url = f"data:{image_mime_type};base64,{b64_image}"

    # expected_produce is accepted for API compatibility but never sent to the
    # model: a hint can override recognition (a flower was called a banana).
    prompt_text = "Assess this banana produce photo."

    messages: list[Any] = [
        SystemMessage(content=system_prompt),
        HumanMessage(
            content=[
                {"type": "text", "text": prompt_text},
                {"type": "image_url", "image_url": {"url": image_data_url}},
            ]
        ),
    ]

    model = llm.bind(response_format=SCAN_RESPONSE_FORMAT)

    response = await _ask_model(model, messages)
    try:
        scan = _scan_from_reply(response, settings, start_time)
    except InvalidModelResponseError:
        logger.info("Model answer was invalid; retrying once.")
        response = await _ask_model(model, messages)
        scan = _scan_from_reply(response, settings, start_time)

    # The stored guide is read once, after the answer is final, so a database
    # error is never mistaken for an invalid model answer.
    return _with_stored_guide(conn, scan)


async def _ask_model(model: Any, messages: list[Any]) -> AIMessage:
    """Call the model once, mapping transport failures to the app's error types."""
    try:
        return await model.ainvoke(messages)
    except (APITimeoutError, httpx.TimeoutException) as exc:
        logger.warning("Model service timed out: %s", exc)
        raise ModelTimeoutError("The model request exceeded its timeout.") from exc
    except (APIConnectionError, httpx.ConnectError, ConnectionRefusedError) as exc:
        logger.warning("Model service connection failed: %s", exc)
        raise ModelUnavailableError(
            "The model service is unavailable. Verify that llama-server is running."
        ) from exc
    except Exception as exc:
        logger.exception("Unexpected error communicating with model: %s", exc)
        raise InvalidModelResponseError(
            "Failed to receive a valid response from the model service."
        ) from exc


def _scan_from_reply(
    response: AIMessage,
    settings: Settings,
    start_time: float,
) -> ScanCreate:
    """Turn the model's answer into a scan, or raise InvalidModelResponseError."""
    raw_content = response.content if isinstance(response.content, str) else ""
    parsed_json = extract_json_from_text(raw_content)

    elapsed_ms = max(1, int((time.perf_counter() - start_time) * 1000))

    try:
        scan = ScanCreate(
            status=parsed_json["status"],
            produce=parsed_json["produce"],
            ripeness=parsed_json["ripeness"],
            visible_condition=parsed_json["visible_condition"],
            observations=parsed_json["observations"],
            selection_note=parsed_json["selection_note"],
            limitations=parsed_json["limitations"],
            guide=None,
            inference=Inference(
                mode="model",
                model=settings.model_name,
                duration_ms=elapsed_ms,
            ),
        )
        if not scan.selection_note.strip() or any(
            not text.strip() for text in scan.observations + scan.limitations
        ):
            raise ValueError("assessment text must not be blank")
    except (ValidationError, ValueError, KeyError) as exc:
        logger.warning("Model output failed schema validation: %s", exc)
        raise InvalidModelResponseError() from exc
    return scan


def _with_stored_guide(conn: sqlite3.Connection, scan: ScanCreate) -> ScanCreate:
    """Attach the stored guide for an assessed banana's ripeness, if one exists."""
    if scan.status == "assessed" and scan.produce == "banana" and scan.ripeness:
        points = find_guide_points(
            conn, PRODUCE_GUIDE_KEYS["banana"], stage=scan.ripeness
        )
        if points:
            return scan.model_copy(update={"guide": points[0].guide})
    return scan


async def run_inference(
    conn: sqlite3.Connection,
    image_bytes: bytes,
    expected_produce: str | None,
    settings: Settings,
    *,
    llm: Any = None,
    image_mime_type: str = "image/jpeg",
) -> ScanCreate:
    """Run assessment via local model or mock strategy depending on settings.model_mode."""
    start_time = time.perf_counter()

    if settings.model_mode == "mock":
        elapsed_ms = max(1, int((time.perf_counter() - start_time) * 1000))
        return generate_mock_scan(
            conn, produce=expected_produce or "banana", duration_ms=elapsed_ms
        )

    try:
        with anyio.fail_after(settings.model_timeout_seconds):
            return await execute_langchain_inference(
                conn,
                image_bytes,
                expected_produce,
                settings,
                llm=llm,
                image_mime_type=image_mime_type,
            )
    except TimeoutError as exc:
        raise ModelTimeoutError() from exc
