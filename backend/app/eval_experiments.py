"""Opt-in, isolated generation and offline scoring for model experiments."""

import argparse
import asyncio
import base64
import hashlib
import json
import logging
import math
import sqlite3
import statistics
import subprocess
import time
import uuid
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import anyio
import httpx
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage, ToolMessage
from langchain_openai import ChatOpenAI
from openai import APIConnectionError, APITimeoutError
from pydantic import BaseModel, ConfigDict, ValidationError, model_validator

from app.config import Settings
from app.db import init_db, seed_guides
from app.errors import (
    AppException,
    ImageTooLargeError,
    InvalidModelResponseError,
    InvalidRequestError,
    ModelTimeoutError,
    ModelUnavailableError,
    UnsupportedImageFormatError,
)
from app.schemas import (
    CONDITION_LABELS,
    RIPENESS_LABELS,
    GuideRef,
    Inference,
    Ripeness,
    ScanCreate,
    Status,
    VisibleCondition,
)
from app.services.images import validate_image
from app.services.inference import (
    ASSESSMENT_RESPONSE_FORMAT,
    SCAN_PROMPT,
    SCAN_RESPONSE_FORMAT,
    SYSTEM_PROMPT,
    execute_langchain_inference,
    extract_json_from_text,
)
from app.tools import SCAN_TOOL_NAMES, make_database_tools


class UsageError(ValueError):
    """Invalid user input or setup; the CLI reports it without a traceback."""


ROOT = Path(__file__).resolve().parents[2]
# The simple variant is the app's scan prompt and strict schema, used unchanged.
SIMPLE_PROMPT = SCAN_PROMPT
SIMPLE_RESPONSE_FORMAT = SCAN_RESPONSE_FORMAT


def effective_prompt(variant, label_rubric=False):
    prompt = SIMPLE_PROMPT if variant == "simple" else SYSTEM_PROMPT
    if label_rubric:
        definitions = (ROOT / "docs/ASSESSMENT_LABELS.md").read_text(encoding="utf-8")
        # Include only visual definitions, never dataset mappings or evaluation labels.
        rubric = definitions.split("## Ripeness\n", 1)[1].split(
            "## Dataset mapping", 1
        )[0]
        prompt += (
            "\n\nProject visual label rubric (docs/ASSESSMENT_LABELS.md):\n## Ripeness\n"
            + rubric
        )
    return prompt


class Case(BaseModel):
    model_config = ConfigDict(extra="forbid")
    image_id: str
    path: str
    expected_status: Status
    expected_ripeness: Ripeness | None = None
    expected_condition: VisibleCondition | None = None

    @model_validator(mode="after")
    def consistent(self):
        if not self.image_id or (
            self.expected_status != "assessed"
            and (self.expected_ripeness or self.expected_condition)
        ):
            raise ValueError("nonempty image_id and status-compatible labels required")
        return self


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def write_new(path, data):
    with path.open("x", encoding="utf-8") as stream:
        json.dump(data, stream, indent=2, ensure_ascii=False)
        stream.write("\n")


def external(path):
    path = Path(path).resolve()
    if path == ROOT or ROOT in path.parents:
        raise UsageError("experiment inputs/outputs must be outside the repository")
    return path


def sanitize(value, secret=None):
    if isinstance(value, dict):
        return {
            k: sanitize(v, secret)
            for k, v in value.items()
            if k.lower() not in {"authorization", "api_key", "image_url"}
        }
    if isinstance(value, list):
        return [sanitize(v, secret) for v in value]
    if isinstance(value, str):
        if "data:image/" in value:
            return "[image data redacted]"
        return value.replace(secret, "[redacted]") if secret else value
    return value


# Frozen copy of the app's tool-calling scan flow as of commit d506b48, kept so baseline and current stay comparable.
logger = logging.getLogger("ripewise.inference")


async def _legacy_execute_inference(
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
                return _legacy_scan_from_reply(response, None, settings, start_time)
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

    return _legacy_scan_from_reply(response, used_guide, settings, start_time)


def _legacy_scan_from_reply(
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
        return scan
    except (ValidationError, ValueError, KeyError) as exc:
        logger.warning("Model output failed schema validation: %s", exc)
        raise InvalidModelResponseError() from exc


async def _legacy_run_inference(
    conn, image_bytes, expected_produce, settings, *, llm, image_mime_type
):
    """Timeout wrapper of the old run_inference (model mode), around the legacy flow."""
    try:
        with anyio.fail_after(settings.model_timeout_seconds):
            return await _legacy_execute_inference(
                conn,
                image_bytes,
                expected_produce,
                settings,
                llm=llm,
                image_mime_type=image_mime_type,
            )
    except TimeoutError as exc:
        raise ModelTimeoutError() from exc


class ExperimentModel:
    """Adapter applies the experiment prompt and request rules to every model turn.

    baseline: the app at commit 07512d2, before the schema change. Tools on the
      first turn. The final turn after tool results is unbound with
      tool_choice="none" and no schema. An invalid direct answer is not retried:
      the original answer is returned unchanged for parsing.
    current: app as on main. Bind kwargs (tool_choice and schema) go to the final
      turn and to the single retry.
    simple is not routed through this adapter; it calls the app's scan code.
    """

    def __init__(self, llm, variant, label_rubric=False):
        self.llm, self.variant, self.bound = llm, variant, None
        self.label_rubric = label_rubric
        self.first_response = None

    def bind_tools(self, tools):
        self.bound = self.llm.bind_tools(tools)
        return self

    def bind(self, **kwargs):
        # Final and retry turns go through this wrapper so the prompt rules apply.
        return FinalTurn(self, kwargs)

    def prompted(self, messages):
        if self.label_rubric:
            return [
                SystemMessage(
                    content=effective_prompt(self.variant, self.label_rubric)
                ),
                *messages[1:],
            ]
        return messages

    async def ainvoke(self, messages):
        """First turn. Tools are bound except in simple mode."""
        messages = self.prompted(messages)
        response = await self.bound.ainvoke(messages)
        # Kept so baseline can hand back an invalid direct answer unchanged.
        self.first_response = response
        return response

    async def final(self, messages, kwargs):
        """Final turn after tool results, or the single retry of an invalid answer."""
        messages = self.prompted(messages)
        if self.variant == "baseline":
            if not any(isinstance(m, ToolMessage) for m in messages):
                # Retry of an invalid direct answer. Pre-PR-8 made no retry, so
                # the original answer goes to parsing without another request.
                return self.first_response
            return await self.llm.bind(tool_choice="none").ainvoke(messages)
        return await self.llm.bind(**kwargs).ainvoke(messages)


class FinalTurn:
    """What execute_langchain_inference receives from ExperimentModel.bind()."""

    def __init__(self, model, kwargs):
        self.model, self.kwargs = model, kwargs

    async def ainvoke(self, messages):
        return await self.model.final(messages, self.kwargs)


def manifest_entry_error(number, item, exc):
    """Name the entry and each failing field, e.g. 'expected_ripeness: ...'."""
    image_id = item.get("image_id") if isinstance(item, dict) else None
    label = f"invalid manifest entry {number}"
    if image_id is not None:
        label += f" (image_id {image_id!r})"
    details = []
    for error in exc.errors():
        field = ".".join(str(part) for part in error["loc"])
        details.append(f"{field}: {error['msg']}" if field else error["msg"])
    return f"{label}: " + "; ".join(details)


def load_manifest(path):
    try:
        raw = path.read_bytes()
    except FileNotFoundError as exc:
        raise UsageError(f"manifest not found: {path}") from exc
    except OSError as exc:
        raise UsageError(f"manifest is unreadable: {path} ({exc.strerror})") from exc
    try:
        entries = json.loads(raw)
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise UsageError(f"manifest is not valid JSON: {exc}") from exc
    if not isinstance(entries, list):
        raise UsageError("manifest must be a JSON list of entries")
    cases = []
    for number, item in enumerate(entries, start=1):
        try:
            cases.append(Case.model_validate(item))
        except ValidationError as exc:
            raise UsageError(manifest_entry_error(number, item, exc)) from exc
    if not cases or len({c.image_id for c in cases}) != len(cases):
        raise UsageError("manifest requires unique image IDs and at least one case")
    inputs = []
    for case in cases:
        image = (path.parent / case.path).resolve()
        try:
            image_bytes = image.read_bytes()
        except OSError as exc:
            raise UsageError(
                f"image for {case.image_id!r} is missing or unreadable: {case.path}"
            ) from exc
        try:
            fmt, _, _ = validate_image(image_bytes)
        except (
            InvalidRequestError,
            UnsupportedImageFormatError,
            ImageTooLargeError,
        ) as exc:
            raise UsageError(
                f"image for {case.image_id!r} is not a supported image: {exc.message}"
            ) from exc
        mime = {"JPEG": "image/jpeg", "PNG": "image/png"}[fmt]
        inputs.append((case, image, mime, digest(image_bytes)))
    return raw, inputs


async def generate(args):
    manifest = external(args.manifest)
    raw, inputs = load_manifest(manifest)
    output = external(args.output)
    endpoint = urlsplit(args.endpoint)
    if (
        endpoint.scheme not in {"http", "https"}
        or endpoint.username
        or endpoint.password
        or endpoint.query
        or endpoint.fragment
    ):
        raise UsageError(
            "endpoint must be an HTTP(S) URL without credentials/query/fragment"
        )
    if not (0 < args.timeout < 90) or args.max_tokens < 1:
        raise UsageError(
            "timeout must be >0 and <90 seconds; max tokens must be positive"
        )
    for name, value, lower, upper in [
        ("temperature", args.temperature, 0, 2),
        ("top_p", args.top_p, 0, 1),
        ("min_p", args.min_p, 0, 1),
        ("presence_penalty", args.presence_penalty, -2, 2),
    ]:
        if value is not None and (
            not math.isfinite(value) or not lower <= value <= upper
        ):
            raise UsageError(f"invalid {name}")
    if args.top_k is not None and args.top_k < 0:
        raise UsageError("top_k must be nonnegative")
    if args.thinking_budget is not None and (
        args.thinking != "on"
        or args.thinking_budget < 0
        or args.thinking_budget >= args.max_tokens
    ):
        raise UsageError(
            "thinking budget requires --thinking on and 0 <= budget < max_tokens"
        )
    config = {
        "variant": args.variant,
        "label_rubric": args.label_rubric,
        "endpoint": args.endpoint,
        "model": args.model,
        "model_revision": args.model_revision,
        "seed": args.seed,
        "temperature": args.temperature,
        "top_p": args.top_p,
        "top_k": args.top_k,
        "min_p": args.min_p,
        "presence_penalty": args.presence_penalty,
        "max_tokens": args.max_tokens,
        "timeout": args.timeout,
        "thinking": args.thinking,
        "thinking_budget": args.thinking_budget,
    }
    source_files = sorted((ROOT / "backend/app").rglob("*.py")) + sorted(
        (ROOT / "backend/app/db/seed/guides").glob("*.json")
    )
    identity = {
        "manifest_sha256": digest(raw),
        "images": [{"image_id": c.image_id, "sha256": h} for c, _, _, h in inputs],
        "settings": config,
        "prompt_sha256": digest(
            effective_prompt(args.variant, args.label_rubric).encode()
        ),
        "source_sha": subprocess.check_output(
            ["git", "rev-parse", "HEAD"], cwd=ROOT, text=True
        ).strip(),
        "source_hashes": {
            str(p.relative_to(ROOT)): digest(p.read_bytes()) for p in source_files
        },
    }
    if args.resume_incomplete and not args.resume:
        raise UsageError("--resume-incomplete requires --resume")
    if args.resume:
        if Path(args.resume).name != args.resume or args.resume in {".", ".."}:
            raise UsageError("resume must be a run directory name")
        run = external(output / args.resume)
        try:
            saved = json.loads((run / "run.json").read_text())
        except FileNotFoundError as exc:
            raise UsageError(f"resume run not found: {args.resume}") from exc
        if saved["identity"] != identity:
            raise UsageError("resume inputs/settings/source differ from original run")
    else:
        run = output / (time.strftime("%Y%m%dT%H%M%S") + "-" + uuid.uuid4().hex[:12])
        run.mkdir(parents=True, exist_ok=False)
        write_new(
            run / "run.json",
            {"identity": identity, "cases": [c.model_dump() for c, _, _, _ in inputs]},
        )
    print(f"Run: {run}", flush=True)
    conn = init_db(":memory:")
    seed_guides(conn)
    settings = Settings(
        _env_file=None,
        model_mode="model",
        model_base_url=args.endpoint,
        model_name=args.model,
        model_timeout_seconds=args.timeout,
        database_path=":memory:",
    )
    # Check every interrupted record before the first request is sent.
    incomplete = [
        case.image_id
        for index, (case, _, _, _) in enumerate(inputs)
        if not (run / f"{index:05d}.json").exists()
        and (run / f"{index:05d}.started.json").exists()
        and case.image_id not in args.resume_incomplete
    ]
    if incomplete:
        raise UsageError(
            "incomplete record(s) "
            + ", ".join(repr(image_id) for image_id in incomplete)
            + "; explicitly select each with --resume-incomplete to rerun"
        )
    try:
        for index, (case, image, mime, image_hash) in enumerate(inputs):
            result_file = run / f"{index:05d}.json"
            attempt_file = run / f"{index:05d}.started.json"
            if result_file.exists():
                continue  # Includes failures: never retry completed failures.
            if not attempt_file.exists():
                write_new(attempt_file, {"image_id": case.image_id})
            image_bytes = image.read_bytes()
            if digest(image_bytes) != image_hash:
                raise UsageError(f"image changed after preflight: {case.image_id}")
            traces = []

            async def capture(response):
                await response.aread()
                try:
                    body = response.json()
                except ValueError:
                    body = {"body": response.text}
                traces.append(
                    {
                        "http_status": response.status_code,
                        "response": sanitize(body, settings.model_api_key),
                    }
                )

            start = time.perf_counter()
            record = {
                "image_id": case.image_id,
                "image_sha256": image_hash,
                "scan": None,
                "error": None,
            }
            async with httpx.AsyncClient(
                event_hooks={"response": [capture]}, timeout=args.timeout
            ) as client:
                options = (
                    {"chat_template_kwargs": {"enable_thinking": args.thinking == "on"}}
                    if args.thinking != "default"
                    else {}
                )
                if args.thinking_budget is not None:
                    options["thinking_budget_tokens"] = args.thinking_budget
                options.update(
                    {
                        k: v
                        for k, v in {"top_k": args.top_k, "min_p": args.min_p}.items()
                        if v is not None
                    }
                )
                standard_sampler = {
                    k: v
                    for k, v in {
                        "top_p": args.top_p,
                        "presence_penalty": args.presence_penalty,
                    }.items()
                    if v is not None
                }
                llm = ChatOpenAI(
                    base_url=args.endpoint,
                    api_key=settings.model_api_key or "not-needed",
                    model=args.model,
                    max_retries=0,
                    temperature=args.temperature,
                    **standard_sampler,
                    seed=args.seed,
                    max_tokens=args.max_tokens,
                    timeout=args.timeout,
                    extra_body=options,
                    http_async_client=client,
                )
                try:
                    async with asyncio.timeout(args.timeout):
                        if args.variant == "simple":
                            scan = await execute_langchain_inference(
                                conn,
                                image_bytes,
                                None,
                                settings,
                                llm=llm,
                                image_mime_type=mime,
                                system_prompt=effective_prompt(
                                    "simple", args.label_rubric
                                ),
                            )
                        else:
                            scan = await _legacy_run_inference(
                                conn,
                                image_bytes,
                                None,
                                settings,
                                llm=ExperimentModel(
                                    llm, args.variant, args.label_rubric
                                ),
                                image_mime_type=mime,
                            )
                        record["scan"] = scan.model_dump()
                except (AppException, TimeoutError) as exc:
                    cause = exc
                    while cause.__cause__ is not None:
                        cause = cause.__cause__
                    if isinstance(
                        cause, (AttributeError, TypeError, NameError, AssertionError)
                    ):
                        raise RuntimeError(
                            "harness/programming error during inference"
                        ) from cause
                    record["error"] = {
                        "type": type(exc).__name__,
                        "code": getattr(exc, "code", None),
                    }
            record.update(
                duration_ms=round((time.perf_counter() - start) * 1000),
                completions=traces,
            )
            # Preserve interrupted-attempt marker; result is the sole completion signal.
            fatal = any(t["http_status"] >= 400 for t in traces) or (
                record["error"] is not None
                and record["error"]["code"] == "MODEL_UNAVAILABLE"
            )
            if record["error"] is not None:
                record["error"]["category"] = (
                    "prerequisite" if fatal else "model_response"
                )
            write_new(result_file, record)
            if fatal:
                raise RuntimeError(
                    "model prerequisite unavailable or endpoint rejected request; inspect private trace"
                )
            print(
                f"{index + 1}/{len(inputs)} {case.image_id}: {record['error'] or record['scan']['status']}",
                flush=True,
            )
    finally:
        conn.close()


def score(run):
    run = external(run)
    try:
        meta = json.loads((run / "run.json").read_text())
    except FileNotFoundError as exc:
        raise UsageError(f"run not found: {run}") from exc
    cases = meta["cases"]
    rows, missing = [], []
    for index, case in enumerate(cases):
        path = run / f"{index:05d}.json"
        if not path.exists():
            missing.append(case["image_id"])
        else:
            rows.append((case, json.loads(path.read_text())))

    def ratio(a, b):
        return a / b if b else None

    metrics = {
        "total_cases": len(cases),
        "completed": len(rows),
        "incomplete": missing,
        "valid_response_rate": ratio(
            sum(r["scan"] is not None for _, r in rows), len(cases)
        ),
        "errors": [
            dict(image_id=c["image_id"], **r["error"]) for c, r in rows if r["error"]
        ],
    }
    for expected, predicted, labels in [
        ("expected_ripeness", "ripeness", sorted(RIPENESS_LABELS)),
        ("expected_condition", "visible_condition", sorted(CONDITION_LABELS)),
    ]:
        annotated = [c for c in cases if c.get(expected) is not None]
        selected = [(c, r) for c, r in rows if c.get(expected) is not None]
        answered = [
            (c, r)
            for c, r in selected
            if r["scan"] and r["scan"].get(predicted) is not None
        ]
        correct = sum(r["scan"][predicted] == c[expected] for c, r in answered)
        confusion = {label: {p: 0 for p in labels + ["no_label"]} for label in labels}
        completed_ids = {c["image_id"] for c, _ in selected}
        for c, r in selected:
            confusion[c[expected]][
                r["scan"][predicted]
                if r["scan"] and r["scan"][predicted]
                else "no_label"
            ] += 1
        for c in annotated:
            if c["image_id"] not in completed_ids:
                confusion[c[expected]]["no_label"] += 1
        f1 = []
        for label in labels:
            tp = confusion[label][label]
            fn = sum(confusion[label].values()) - tp
            fp = sum(confusion[other][label] for other in labels if other != label)
            f1.append(2 * tp / (2 * tp + fp + fn) if 2 * tp + fp + fn else 0)
        metrics[predicted] = {
            "annotated_cases": len(annotated),
            "all_case_accuracy": ratio(correct, len(annotated)),
            "answered_accuracy": ratio(correct, len(answered)),
            "coverage": ratio(len(answered), len(annotated)),
            "macro_f1": statistics.mean(f1) if annotated else None,
            "confusion": confusion,
            "abstentions": sum(
                r["scan"] is not None and r["scan"].get(predicted) is None
                for _, r in selected
            ),
        }
    negatives = [c for c in cases if c["expected_status"] != "assessed"]
    metrics["negative_status_accuracy"] = ratio(
        sum(
            r["scan"] is not None and r["scan"]["status"] == c["expected_status"]
            for c, r in rows
            if c["expected_status"] != "assessed"
        ),
        len(negatives),
    )
    times = sorted(r["duration_ms"] for _, r in rows)
    metrics["timing_ms"] = {
        "median": statistics.median(times) if times else None,
        "p95": times[math.ceil(0.95 * len(times)) - 1] if times else None,
    }
    return metrics


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    gen = sub.add_parser("generate")
    gen.add_argument("--manifest", required=True)
    gen.add_argument("--output", required=True)
    gen.add_argument("--endpoint", required=True)
    gen.add_argument("--model", required=True)
    gen.add_argument(
        "--model-revision",
        required=True,
        help="checkpoint revision and local weight SHA256",
    )
    gen.add_argument(
        "--variant",
        choices=["baseline", "current", "simple"],
        default="baseline",
    )
    gen.add_argument(
        "--label-rubric",
        action="store_true",
        help="append project visual label definitions to the model prompt",
    )
    gen.add_argument("--thinking", choices=["default", "on", "off"], default="default")
    gen.add_argument("--temperature", type=float, default=0.2)
    gen.add_argument("--top-p", type=float)
    gen.add_argument("--top-k", type=int)
    gen.add_argument("--min-p", type=float)
    gen.add_argument("--presence-penalty", type=float)
    gen.add_argument(
        "--thinking-budget",
        type=int,
        help="reasoning token budget; requires thinking on and less than max-tokens",
    )
    gen.add_argument("--seed", type=int, default=42)
    gen.add_argument("--max-tokens", type=int, default=2048)
    gen.add_argument("--timeout", type=float, default=75)
    gen.add_argument(
        "--resume",
        help="existing run directory name; identical inputs/settings required",
    )
    gen.add_argument(
        "--resume-incomplete",
        action="append",
        default=[],
        help="explicit image ID of interrupted attempt to rerun",
    )
    scoring = sub.add_parser("score")
    scoring.add_argument("run")
    args = parser.parse_args()
    try:
        if args.command == "generate":
            asyncio.run(generate(args))
        else:
            print(json.dumps(score(args.run), indent=2))
    except UsageError as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
