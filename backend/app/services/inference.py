"""Inference coordination: mock mode and the two-pass ripeness add-on scan.

execute_langchain_inference is the older single-call scan; only the experiment
harness (app.eval_experiments) still uses it.
"""

import base64
import json
import logging
import sqlite3
import time
from typing import Annotated, Any

import anyio
import httpx
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
from langchain_core.utils.function_calling import convert_to_openai_tool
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
from app.services.addon_prompts import (
    GUIDE_SYSTEM,
    GUIDE_TOOL_NAME,
    GUIDE_USER,
    LORA_IDS,
    PASS1_ENUM,
    PASS1_FORMAT,
    PASS1_PROMPT,
    PASS1_USER,
    STAGE_ENUM,
    STAGE_TO_RIPENESS,
    STAGE_USER,
    UNCLEAR_PHOTO_TEXTS,
    UNCLEAR_STAGE_TEXTS,
    UNSUPPORTED_TEXTS,
    result_texts,
    stage_format,
    stage_prompt,
)
from app.services.images import prepare_for_model
from app.tools import make_database_tools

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

    Every request also switches all ripeness add-ons off and skips llama-server's
    prompt cache: a request that names no add-on would otherwise run with
    whichever add-on the previous request left on (for example a recipe
    suggestion after an unclear scan). The scan passes bind their own add-on.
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
    extra_body: dict[str, Any] = {"lora": _lora_scales(None), "cache_prompt": False}
    if not settings.model_thinking:
        extra_body["chat_template_kwargs"] = {"enable_thinking": False}
    elif settings.model_thinking_budget is not None:
        extra_body["chat_template_kwargs"] = {"enable_thinking": True}
        extra_body["thinking_budget_tokens"] = settings.model_thinking_budget
    kwargs["extra_body"] = extra_body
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

    # Shrink and prepare image for fast local vision inference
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


# The Hugging Face model release that `just model-download` fetches (Justfile
# model_revision); the phone app pins the same one.
MODEL_RELEASE = "aca54eb"
ADDON_MODEL_LABEL = f"qwen3.5-0.8b + ripeness add-ons (release {MODEL_RELEASE})"
# One word or a short stage name: a small cap stops a looping model early.
PASS_MAX_TOKENS = 64
# The guide tool step gets its own short deadline, so a slow reply falls back
# to the database lookup instead of using up the whole scan deadline.
GUIDE_TOOL_TIMEOUT_SECONDS = 10.0


def _lora_scales(active: int | None) -> list[dict[str, int]]:
    """Every add-on by id, scale 1 for the active one and 0 for the rest.

    The model card asks for all add-ons in every request: a request that names
    only one keeps the scales the previous request left on the others.
    """
    return [
        {"id": i, "scale": 1 if i == active else 0} for i in sorted(LORA_IDS.values())
    ]


def _pass_model(llm: Any, response_format: dict, lora_id: int) -> Any:
    """Bind one pass: strict schema, thinking off, temperature 0, one add-on on."""
    return llm.bind(
        response_format=response_format,
        temperature=0,
        max_tokens=PASS_MAX_TOKENS,
        extra_body={
            "chat_template_kwargs": {"enable_thinking": False},
            "lora": _lora_scales(lora_id),
            # llama-server would reuse the cached start of the previous prompt,
            # even one run with another add-on, so the answer could depend on it.
            "cache_prompt": False,
            # Sent raw as well: newer OpenAI clients rename the typed field to
            # max_completion_tokens, which llama-server may not read.
            "max_tokens": PASS_MAX_TOKENS,
        },
    )


# Guide step: the plain model (every add-on at scale 0) calls get_produce_guide.
GUIDE_TOOL_MAX_TOKENS = 128
ALL_ADDONS_OFF = _lora_scales(None)


def _guide_tool_model(llm: Any, tool: Any) -> Any:
    return llm.bind(
        tools=[convert_to_openai_tool(tool)],
        tool_choice="required",
        temperature=0,
        max_tokens=GUIDE_TOOL_MAX_TOKENS,
        extra_body={
            "chat_template_kwargs": {"enable_thinking": False},
            # Explicit, so the plain model runs even if the server's scales are wrong.
            "lora": ALL_ADDONS_OFF,
            "cache_prompt": False,
            "max_tokens": GUIDE_TOOL_MAX_TOKENS,
        },
    )


async def _guide_from_tool(
    conn: sqlite3.Connection, llm: Any, fruit: str, ripeness: str
) -> tuple[GuideRef | None, str]:
    """Ask the plain model to call get_produce_guide and run the real tool.

    Returns (guide, reason); guide is None with the reason when the caller should
    use the database lookup. This step never raises for a model or tool problem.
    """
    try:
        tool = next(t for t in make_database_tools(conn) if t.name == GUIDE_TOOL_NAME)
        messages = [
            SystemMessage(content=GUIDE_SYSTEM),
            HumanMessage(content=GUIDE_USER.format(fruit=fruit, ripeness=ripeness)),
        ]
        response = None
        with anyio.move_on_after(GUIDE_TOOL_TIMEOUT_SECONDS):
            response = await _guide_tool_model(llm, tool).ainvoke(messages)
        if response is None:
            return None, f"no reply within {GUIDE_TOOL_TIMEOUT_SECONDS:g} s"
        calls = response.tool_calls
        if len(calls) != 1 or calls[0]["name"] != GUIDE_TOOL_NAME:
            return None, "no single get_produce_guide call"
        args = calls[0]["args"]
        if args.get("produce") != fruit or args.get("stage") != ripeness:
            return None, f"call arguments {args} do not match the scan"
        result = tool.invoke(args)
        guide = result["guide"]
        if not guide:
            return None, "tool returned no guide"
        return GuideRef(id=guide["id"], version=guide["version"]), ""
    except Exception as exc:
        return None, f"{type(exc).__name__}: {exc}"


async def _ask_pass(
    model: Any, messages: list[Any], key: str, allowed: list[str]
) -> str:
    """Ask one pass; an invalid answer is retried once, then raises InvalidModelResponseError."""
    for attempt in (1, 2):
        response = await _ask_model(model, messages)
        raw = response.content if isinstance(response.content, str) else ""
        try:
            value = extract_json_from_text(raw).get(key)
        except InvalidModelResponseError:
            value = None
        if isinstance(value, str) and value in allowed:
            return value
        if attempt == 1:
            logger.info("Model answer for %s was invalid; retrying once.", key)
    logger.warning("Model answer for %s was invalid twice.", key)
    raise InvalidModelResponseError()


def _pass_messages(system_prompt: str, user_text: str, image_url: str) -> list[Any]:
    return [
        SystemMessage(content=system_prompt),
        HumanMessage(
            content=[
                {"type": "text", "text": user_text},
                {"type": "image_url", "image_url": {"url": image_url}},
            ]
        ),
    ]


def _addon_scan(
    status: str,
    produce: str | None,
    ripeness: str | None,
    texts: tuple[list[str], str, list[str]],
    extra_limitations: list[str],
    start_time: float,
) -> ScanCreate:
    observations, selection_note, limitations = texts
    return ScanCreate(
        status=status,
        produce=produce,
        ripeness=ripeness,
        visible_condition=None,
        observations=observations,
        selection_note=selection_note,
        limitations=[*limitations, *extra_limitations],
        guide=None,
        inference=Inference(
            mode="model",
            model=ADDON_MODEL_LABEL,
            duration_ms=max(1, int((time.perf_counter() - start_time) * 1000)),
        ),
    )


def _a(word: str) -> str:
    return ("an " if word[0] in "aeiou" else "a ") + word


async def execute_addon_inference(
    conn: sqlite3.Connection,
    image_bytes: bytes,
    expected_produce: str | None,
    settings: Settings,
    *,
    llm: Any = None,
    image_mime_type: str = "image/jpeg",
) -> ScanCreate:
    """Assess a photo in two passes with the ripeness add-ons on llama-server.

    Pass 1 names the fruit (banana, apple, tomato, none or unclear); pass 2 grades
    that fruit's stage with its own add-on. The user's pick (expected_produce) is
    never sent to the model; a different pick only adds a limitation. For an
    assessed scan a third call lets the plain model fetch the stored guide with
    the get_produce_guide tool; without a valid call the backend looks it up itself.
    """
    start_time = time.perf_counter()
    if llm is None:
        llm = _build_chat_model(settings)
    image_url = model_image_url(image_bytes, image_mime_type)

    fruit = await sort_fruit(llm, image_url)
    stage = await grade_stage(llm, fruit, image_url) if fruit in FRUITS else None
    scan = build_addon_result(fruit, stage, expected_produce, start_time)
    return await attach_scan_guide(conn, llm, settings, scan)


# Steps of the add-on scan, shared by execute_addon_inference and the scan graph
# (app.services.scan_graph), so both flows send exactly the same model calls and
# build the same results.

# The fruits pass 1 can name that have their own add-on and stage.
FRUITS: tuple[str, ...] = tuple(PRODUCE_GUIDE_KEYS)


def build_addon_result(
    fruit: str, stage: str | None, expected_produce: str | None, start_time: float
) -> ScanCreate:
    """The scan for pass 1's fruit and pass 2's stage (None when pass 2 did not run).

    Built before the guide step, so duration_ms covers the two image questions.
    """
    if fruit == "none":
        return _addon_scan("unsupported", None, None, UNSUPPORTED_TEXTS, [], start_time)
    if fruit == "unclear":
        return _addon_scan("unclear", None, None, UNCLEAR_PHOTO_TEXTS, [], start_time)
    extra = pick_mismatch_note(expected_produce, fruit)
    if stage == "unclear":
        return _addon_scan(
            "unclear", fruit, None, UNCLEAR_STAGE_TEXTS, extra, start_time
        )
    ripeness = STAGE_TO_RIPENESS[fruit][stage]
    return _addon_scan(
        "assessed", fruit, ripeness, result_texts(fruit, ripeness), extra, start_time
    )


async def attach_scan_guide(
    conn: sqlite3.Connection, llm: Any, settings: Settings, scan: ScanCreate
) -> ScanCreate:
    """Add the stored guide to an assessed scan; other scans are returned as is."""
    if scan.status != "assessed":
        return scan
    guide = await find_scan_guide(conn, llm, settings, scan.produce, scan.ripeness)
    return scan.model_copy(update={"guide": guide}) if guide else scan


def model_image_url(image_bytes: bytes, image_mime_type: str) -> str:
    """Shrink the photo for the model and encode it as a data URL."""
    prepared = prepare_for_model(image_bytes, mime_type=image_mime_type)
    return f"data:{image_mime_type};base64,{base64.b64encode(prepared).decode()}"


async def sort_fruit(llm: Any, image_url: str) -> str:
    """Pass 1 (add-on 0): banana, apple, tomato, none or unclear."""
    return await _ask_pass(
        _pass_model(llm, PASS1_FORMAT, LORA_IDS["pass1"]),
        _pass_messages(PASS1_PROMPT, PASS1_USER, image_url),
        "produce",
        PASS1_ENUM,
    )


async def grade_stage(llm: Any, fruit: str, image_url: str) -> str:
    """Pass 2 (that fruit's add-on): the fruit's own stage, or unclear."""
    return await _ask_pass(
        _pass_model(llm, stage_format(fruit), LORA_IDS[fruit]),
        _pass_messages(stage_prompt(fruit), STAGE_USER, image_url),
        "stage",
        STAGE_ENUM[fruit],
    )


def pick_mismatch_note(expected_produce: str | None, fruit: str) -> list[str]:
    """A limitation when the user's pick differs from the fruit the model named."""
    if expected_produce and expected_produce != fruit:
        return [
            f"The photo looks like {_a(fruit)}, not the {expected_produce} you selected."
        ]
    return []


async def find_scan_guide(
    conn: sqlite3.Connection, llm: Any, settings: Settings, fruit: str, ripeness: str
) -> GuideRef | None:
    """The stored guide for an assessed scan: by tool call, else by direct lookup.

    It runs after the answers are final, so a database error is never mistaken
    for an invalid model answer.
    """
    guide = None
    if settings.model_scan_guide_tool:
        guide, reason = await _guide_from_tool(conn, llm, fruit, ripeness)
        if guide:
            logger.info("Guide attached by tool call (%s, %s).", fruit, ripeness)
        else:
            logger.info("Guide attached by fallback lookup: %s", reason)
    if guide is None:
        points = find_guide_points(conn, PRODUCE_GUIDE_KEYS[fruit], stage=ripeness)
        if points:
            guide = points[0].guide
    return guide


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

    if settings.model_scan_flow == "graph":
        # Imported here: scan_graph builds on the helpers in this module.
        from app.services.scan_graph import execute_graph_inference

        execute_scan = execute_graph_inference
    else:
        execute_scan = execute_addon_inference

    try:
        with anyio.fail_after(settings.model_timeout_seconds):
            return await execute_scan(
                conn,
                image_bytes,
                expected_produce,
                settings,
                llm=llm,
                image_mime_type=image_mime_type,
            )
    except TimeoutError as exc:
        raise ModelTimeoutError() from exc
