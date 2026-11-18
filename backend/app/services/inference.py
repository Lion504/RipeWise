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
from app.services.images import prepare_for_model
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
        "name": "item_assessment",
        "strict": True,
        "schema": ModelAssessment.model_json_schema(),
    },
}

SYSTEM_PROMPT = """You are an expert quality and ripeness assessor for RipeWise.
Your task is to analyze the provided item photo and produce an accurate visual assessment.

Guidelines:
1. Target Items: RipeWise supports bananas, apples, and tomatoes.
   - Visually inspect the photo to classify the item:
     * If the photo clearly shows a banana, set 'produce' to 'banana' and 'status' to 'assessed'.
     * If the photo clearly shows an apple, set 'produce' to 'apple' and 'status' to 'assessed'.
     * If the photo clearly shows a tomato, set 'produce' to 'tomato' and 'status' to 'assessed'.
   - If the photo is too blurry, dark, obstructed, or ambiguous to determine, set 'status' to 'unclear' and 'produce' to null.
   - If the photo clearly contains none of the supported items (e.g. car, person, shoe, other fruit), set 'status' to 'unsupported' and 'produce' to null.

2. Assessment Vocabulary (docs/ASSESSMENT_LABELS.md):
   - Ripeness: 'unripe', 'turning', 'ripe', 'overripe', or null
   - Visible Condition: 'no_obvious_defects', 'minor_defects', 'major_defects', 'possible_decay', or null

3. Tool Usage & Guidance:
   - When you assess an item's ripeness stage (banana, apple, or tomato), you MUST invoke the `get_produce_guide` tool with the assessed `produce` and `stage` (e.g. produce='apple', stage='ripe' or produce='tomato', stage='turning') to retrieve stored guidance points.
   - If you are not sure the photo shows a supported item, you may call `list_supported_produce`; anything it does not list is 'unsupported'.
   - Describe visible appearance only. Do not give a freshness percentage, food-safety
     verdict, consumption-time recommendation, or automatic buy decision. Spotting
     or surface russeting alone does not establish decay; a photo cannot establish internal quality.

4. Output Format:
   Your output MUST be ONLY a single valid JSON object adhering strictly to this schema:
   {
     "status": "assessed" | "unclear" | "unsupported",
     "produce": "banana" | "apple" | "tomato" | null,
     "ripeness": "unripe" | "turning" | "ripe" | "overripe" | null,
     "visible_condition": "no_obvious_defects" | "minor_defects" | "major_defects" | "possible_decay" | null,
     "observations": ["observation 1", "observation 2"],
     "selection_note": "A clear, helpful summary note explaining the visible evidence.",
     "limitations": ["Limitation note stating internal quality or firmness cannot be determined from a photo."]
   }
   Do not include any text outside the JSON object. Directly output the JSON.
"""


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
            temperature=0.1,
            max_tokens=250,
        )

    model_with_tools = llm.bind_tools(tools)

    # Shrink and prepare image for fast local vision inference
    prepared_bytes = prepare_for_model(image_bytes, mime_type=image_mime_type)
    b64_image = base64.b64encode(prepared_bytes).decode("utf-8")
    image_data_url = f"data:{image_mime_type};base64,{b64_image}"

    if expected_produce:
        prompt_text = (
            f"Assess this item photo (user hint: {expected_produce}). "
            "Visually inspect the image to determine whether the item is a banana, an apple, or a tomato "
            "(or unsupported if none of these), and assess its ripeness and visible condition."
        )
    else:
        prompt_text = (
            "Assess this item photo. Visually inspect the image to determine whether the item is a "
            "banana, an apple, or a tomato (or unsupported if none of these), and assess its ripeness and visible condition."
        )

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

        # Handle tool calling loop (if the model requests item guide or history)
        if response.tool_calls:
            messages.append(response)
            for call in response.tool_calls:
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
                and parsed_json["produce"] in PRODUCE_GUIDE_KEYS
                and used_guide is not None
                and used_guide.id == PRODUCE_GUIDE_KEYS[parsed_json["produce"]]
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
        return scan
    except (ValidationError, ValueError, KeyError) as exc:
        logger.warning("Model output failed schema validation: %s", exc)
        raise InvalidModelResponseError() from exc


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
