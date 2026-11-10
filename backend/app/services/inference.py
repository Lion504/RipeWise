"""Inference coordination service supporting mock mode and LangChain model integration."""

import base64
import json
import logging
import sqlite3
import time
from typing import Annotated, Any

import anyio
import httpx
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage, ToolMessage
from langchain_openai import ChatOpenAI
from openai import APIConnectionError, APITimeoutError
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.config import Settings
from app.db import get_latest_guide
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
from app.services.images import ModelPhoto, prepare_for_model
from app.services.rules import find_rule_violations
from app.tools import SCAN_TOOL_NAMES, make_database_tools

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

# A round may request each tool call once and at most this many calls in total;
# a looping model once asked for the same guide lookup about 100 times.
MAX_TOOL_CALLS = 3

SUPPORTED_PRODUCE = ", ".join(PRODUCE_GUIDE_KEYS)

SYSTEM_PROMPT = """You are an expert produce quality and ripeness assessor for RipeWise.
Your task is to analyze the provided produce photo and produce an accurate visual assessment.

Guidelines:
1. Supported produce: <SUPPORTED_PRODUCE>. Anything else is 'unsupported'.
   - If the photo clearly shows a banana, set status to 'assessed'.
   - If the photo is too blurry, dark, obstructed, or ambiguous to determine, set status to 'unclear'.
   - If the photo clearly contains no banana (e.g. car, person, shoe), set status to 'unsupported'.

2. Assessment Vocabulary (docs/BANANA_LABELS.md):
   - Ripeness: 'unripe', 'turning', 'ripe', 'overripe', or null
   - Visible Condition: 'no_obvious_defects', 'minor_defects', 'major_defects', 'possible_decay', or null

3. Tool Usage:
   - When you assess a banana's ripeness stage, you MUST invoke the `get_produce_guide` tool with the assessed stage (e.g. stage='ripe') to retrieve stored guidance points.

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
""".replace("<SUPPORTED_PRODUCE>", SUPPORTED_PRODUCE)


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


def generate_mock_scan(conn: sqlite3.Connection, duration_ms: int = 150) -> ScanCreate:
    """Produce a realistic mock banana assessment adhering to docs/API.md."""
    latest_guide = get_latest_guide(conn, PRODUCE_GUIDE_KEYS["banana"])
    guide_ref = (
        GuideRef(id=latest_guide.id, version=latest_guide.version)
        if latest_guide
        else None
    )

    return ScanCreate(
        status="assessed",
        produce="banana",
        ripeness="ripe",
        visible_condition="minor_defects",
        observations=[
            "The peel is predominantly yellow with minimal green remaining at the stem.",
            "Minor superficial scratches and light surface marks are visible on the outer curve.",
        ],
        selection_note="The visible yellow peel suggests a ripe banana with minor surface marks.",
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


async def execute_langchain_inference(
    conn: sqlite3.Connection,
    image_bytes: bytes,
    expected_produce: str | None,
    settings: Settings,
    *,
    llm: Any = None,
    image_mime_type: str = "image/jpeg",
) -> ScanCreate:
    """Execute multimodal vision inference with tool calling via LangChain and llama.cpp."""
    start_time = time.perf_counter()

    tools = [t for t in make_database_tools(conn) if t.name in SCAN_TOOL_NAMES]
    tool_map = {t.name: t for t in tools}

    if llm is None:
        llm = ChatOpenAI(
            base_url=settings.model_base_url,
            api_key=settings.model_api_key or "not-needed",
            model=settings.model_name,
            timeout=settings.model_timeout_seconds,
            max_retries=0,
            temperature=0.2,
        )

    model_with_tools = llm.bind_tools(tools)

    # Encode image to base64 data URL
    b64_image = base64.b64encode(image_bytes).decode("utf-8")
    image_data_url = f"data:{image_mime_type};base64,{b64_image}"

    prompt_text = "Assess this banana produce photo."
    if expected_produce:
        prompt_text += f" Expected produce hint: {expected_produce}."

    messages: list[Any] = [
        SystemMessage(content=SYSTEM_PROMPT),
        HumanMessage(
            content=[
                {"type": "text", "text": prompt_text},
                {"type": "image_url", "image_url": {"url": image_data_url}},
            ]
        ),
    ]

    # The final answer is always requested with the assessment schema.
    final_model = llm.bind(
        tool_choice="none", response_format=ASSESSMENT_RESPONSE_FORMAT
    )

    used_guide = None
    try:
        response: AIMessage = await model_with_tools.ainvoke(messages)

        # Handle tool calling loop (if the model requests produce guide or history)
        if response.tool_calls:
            calls = _limit_tool_calls(response.tool_calls)
            if len(calls) < len(response.tool_calls):
                logger.info(
                    "Kept %d of %d requested tool calls.",
                    len(calls),
                    len(response.tool_calls),
                )
            # Send back only the calls that were run, each with one result.
            messages.append(AIMessage(content=response.content, tool_calls=calls))
            for call in calls:
                tool_name = call.get("name")
                tool_args = call.get("args", {})
                call_id = call.get("id") or f"call_{tool_name}"

                target_tool = tool_map.get(tool_name)
                if target_tool:
                    try:
                        tool_output = target_tool.invoke(tool_args)
                        if (
                            tool_name == "get_produce_guide"
                            and isinstance(tool_output, dict)
                            and tool_output.get("guide")
                        ):
                            used_guide = GuideRef.model_validate(tool_output["guide"])
                    except Exception as err:
                        tool_output = {"error": str(err)}
                else:
                    tool_output = {"error": f"Unknown tool '{tool_name}'"}

                messages.append(
                    ToolMessage(
                        content=json.dumps(tool_output),
                        tool_call_id=call_id,
                    )
                )

            # Get final response with tool outputs provided
            response = await final_model.ainvoke(messages)
        else:
            # A direct answer is used when it is valid. Otherwise ask once more,
            # this time with the schema, instead of failing straight away.
            try:
                return _scan_from_reply(response, None, settings, start_time)
            except InvalidModelResponseError:
                logger.info("Direct model answer was invalid; retrying with schema.")
            response = await final_model.ainvoke(messages)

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

    return _scan_from_reply(response, used_guide, settings, start_time)


def _limit_tool_calls(calls: list[dict]) -> list[dict]:
    """Drop repeated tool calls (same name and arguments) and cap the rest."""
    kept, seen = [], set()
    for call in calls:
        key = (call.get("name"), json.dumps(call.get("args", {}), sort_keys=True))
        if key not in seen:
            seen.add(key)
            kept.append(call)
    return kept[:MAX_TOOL_CALLS]


def _scan_from_reply(
    response: AIMessage,
    used_guide: GuideRef | None,
    settings: Settings,
    start_time: float,
) -> ScanCreate:
    """Turn the model's final answer into a scan, or raise InvalidModelResponseError."""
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
            guide=(
                used_guide
                if parsed_json["status"] != "unsupported"
                and parsed_json["produce"] == "banana"
                else None
            ),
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

    # Rejected answers are never saved; the log line lets evaluation count them.
    violations = find_rule_violations(scan)
    if violations:
        logger.warning("Answer broke label rules: %s", " | ".join(violations))
        raise InvalidModelResponseError()
    return scan


PHOTO_PROBLEM_TEXT = {
    "too_dark": (
        "The photo is too dark to see the produce clearly.",
        "Take another photo in brighter light.",
    ),
    "no_detail": (
        "The photo is too blurry or shows too little detail to assess.",
        "Hold the camera steady and take another photo of the produce.",
    ),
}


def unclear_photo_scan(
    photo: ModelPhoto, settings: Settings, start_time: float
) -> ScanCreate:
    """An 'unclear' result for a photo that failed the quality check."""
    observation, note = PHOTO_PROBLEM_TEXT[photo.problem]
    return ScanCreate(
        status="unclear",
        produce=None,
        ripeness=None,
        visible_condition=None,
        observations=[observation],
        selection_note=note,
        limitations=[
            "This photo was checked before the model, so no produce was assessed."
        ],
        guide=None,
        inference=Inference(
            mode="model",
            model=settings.model_name,
            duration_ms=max(1, int((time.perf_counter() - start_time) * 1000)),
        ),
    )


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
        return generate_mock_scan(conn, duration_ms=elapsed_ms)

    # The model always gets a shrunk JPEG; photos it could not read are
    # answered straight away instead of waiting for the model.
    photo = prepare_for_model(image_bytes)
    if photo.problem is not None:
        logger.info(
            "Photo answered as unclear before the model: %s "
            "(brightness=%s, sharpness=%s)",
            photo.problem,
            photo.brightness,
            photo.sharpness,
        )
        return unclear_photo_scan(photo, settings, start_time)

    try:
        with anyio.fail_after(settings.model_timeout_seconds):
            return await execute_langchain_inference(
                conn,
                photo.jpeg,
                expected_produce,
                settings,
                llm=llm,
                image_mime_type="image/jpeg",
            )
    except TimeoutError as exc:
        raise ModelTimeoutError() from exc
