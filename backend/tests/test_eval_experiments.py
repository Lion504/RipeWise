"""Offline experiment contract checks; HTTP responses are synthetic."""

import asyncio
import json
import sys
from argparse import Namespace
from types import SimpleNamespace

import httpx
import pytest
from PIL import Image

from app import eval_experiments as ev
from app.db import get_latest_guide, init_db, seed_guides
from app.errors import UnsupportedImageFormatError
from app.schemas import ScanCreate
from app.services.inference import (
    ASSESSMENT_RESPONSE_FORMAT,
    SCAN_RESPONSE_FORMAT,
    ModelAssessment,
)


def assessment(**changes):
    return dict(
        status="assessed",
        produce="banana",
        ripeness="ripe",
        visible_condition="minor_defects",
        observations=["Yellow peel"],
        selection_note="Yellow peel suggests ripe",
        limitations=["Internal quality unknown"],
        **changes,
    )


@pytest.fixture
def experiment(tmp_path, monkeypatch):
    image = tmp_path / "banana.png"
    Image.new("RGB", (8, 8), "yellow").save(image)
    manifest = tmp_path / "manifest.json"
    manifest.write_text(
        json.dumps(
            [
                dict(
                    image_id="banana",
                    path=image.name,
                    expected_status="assessed",
                    expected_ripeness="ripe",
                )
            ]
        )
    )
    args = Namespace(
        manifest=str(manifest),
        output=str(tmp_path / "runs"),
        endpoint="http://synthetic.invalid/v1",
        model="test",
        model_revision="sha256:test",
        variant="baseline",
        thinking="default",
        thinking_budget=None,
        label_rubric=False,
        temperature=0.2,
        top_p=None,
        top_k=None,
        min_p=None,
        presence_penalty=None,
        seed=42,
        max_tokens=100,
        timeout=10,
        resume=None,
        resume_incomplete=[],
    )
    requests, replies, databases = [], [], []
    original_client, original_db = httpx.AsyncClient, ev.init_db

    def handle(request):
        requests.append(json.loads(request.content))
        reply = replies.pop(0)
        if isinstance(reply, int):
            return httpx.Response(reply, json={"error": {"message": "rejected"}})
        return httpx.Response(
            200,
            json={
                "id": "test",
                "object": "chat.completion",
                "created": 0,
                "model": "test",
                "choices": [{"index": 0, "finish_reason": "stop", "message": reply}],
                "usage": {
                    "prompt_tokens": 9,
                    "completion_tokens": 3,
                    "total_tokens": 12,
                },
            },
        )

    def database(path):
        databases.append(path)
        return original_db(path)

    monkeypatch.setattr(
        ev,
        "httpx",
        SimpleNamespace(
            AsyncClient=lambda **kw: original_client(
                transport=httpx.MockTransport(handle), **kw
            ),
            TimeoutException=httpx.TimeoutException,
            ConnectError=httpx.ConnectError,
        ),
    )
    monkeypatch.setattr(ev, "init_db", database)

    def run():
        asyncio.run(ev.generate(args))
        directory = next((tmp_path / "runs").iterdir())
        return directory, json.loads((directory / "00000.json").read_text())

    return args, requests, replies, databases, run


def stored_ripe_guide():
    conn = init_db(":memory:")
    seed_guides(conn)
    latest = get_latest_guide(conn, "banana-selection")
    conn.close()
    return {"id": latest.id, "version": latest.version}


def final(payload=None):
    return {
        "role": "assistant",
        "content": json.dumps(assessment() if payload is None else payload),
        "reasoning_content": "Visible peel reasoning",
    }


def tool():
    return {
        "role": "assistant",
        "content": None,
        "tool_calls": [
            {
                "id": "guide",
                "type": "function",
                "function": {
                    "name": "get_produce_guide",
                    "arguments": '{"stage":"ripe"}',
                },
            }
        ],
    }


@pytest.mark.parametrize(
    "variant,with_tool,count",
    [
        ("baseline", True, 2),
        ("baseline", False, 1),
        ("current", True, 2),
        ("current", False, 1),
        ("simple", False, 1),
    ],
)
@pytest.mark.parametrize("thinking", ["on", "off"])
def test_request_modes(experiment, variant, with_tool, count, thinking):
    args, requests, replies, databases, run = experiment
    args.variant, args.thinking = variant, thinking
    replies.extend([tool(), final()] if with_tool else [final()] * count)
    directory, record = run()
    assert len(requests) == count
    assert databases == [":memory:"]
    assert record["error"] is None
    assert record["scan"]["ripeness"] == "ripe"
    assert requests[0]["messages"][1]["content"][1]["image_url"]["url"].startswith(
        "data:image/png;base64,"
    )
    assert (
        all("tools" not in r for r in requests)
        if variant == "simple"
        else "tools" in requests[0]
    )
    if variant == "baseline" and with_tool:
        assert "tools" not in requests[1]
        assert requests[1]["tool_choice"] == "none"
        assert "response_format" not in requests[1]
    if variant == "current" and with_tool:
        assert "tools" not in requests[-1]
        assert requests[-1]["tool_choice"] == "none"
        assert requests[-1]["response_format"]["json_schema"]["strict"] is True
    if variant == "simple":
        # The app attaches the stored guide itself; the runner no longer does.
        assert record["scan"]["guide"] == stored_ripe_guide()
        assert "retrieved_guide" not in record
        assert requests[0]["response_format"] == SCAN_RESPONSE_FORMAT
        assert "tool_choice" not in requests[0]
    assert record["completions"][-1]["response"]["usage"]["total_tokens"] == 12
    assert (
        "reasoning_content"
        in record["completions"][-1]["response"]["choices"][0]["message"]
    )


def test_baseline_final_turn_is_unbound_tool_choice_none_without_schema(experiment):
    args, requests, replies, _, run = experiment
    args.variant = "baseline"
    replies.extend([tool(), final()])
    _, record = run()
    assert len(requests) == 2
    assert "tools" not in requests[1]
    assert requests[1]["tool_choice"] == "none"
    assert "response_format" not in requests[1]
    assert record["scan"]["ripeness"] == "ripe"


def test_baseline_invalid_direct_answer_is_not_retried(experiment, monkeypatch):
    args, requests, replies, _, run = experiment
    args.variant = "baseline"
    replies.append(final({**assessment(), "ripeness": "mushy"}))
    raised = []
    original = ev._legacy_run_inference

    async def capture(*args, **kwargs):
        try:
            return await original(*args, **kwargs)
        except Exception as exc:
            raised.append(exc)
            raise

    monkeypatch.setattr(ev, "_legacy_run_inference", capture)
    _, record = run()
    assert len(requests) == 1
    assert record["scan"] is None
    assert record["error"]["code"] == "INVALID_MODEL_RESPONSE"
    assert raised[0].message == "Model response could not be parsed or validated."


def test_current_final_turn_uses_schema_and_tool_choice_none(experiment):
    args, requests, replies, _, run = experiment
    args.variant = "current"
    replies.extend([tool(), final()])
    run()
    assert len(requests) == 2
    assert "tools" in requests[0]
    assert "tools" not in requests[1]
    assert requests[1]["tool_choice"] == "none"
    assert requests[1]["response_format"]["json_schema"]["strict"] is True


def test_current_invalid_direct_answer_retries_once_with_schema(experiment):
    args, requests, replies, _, run = experiment
    args.variant = "current"
    replies.extend([final({**assessment(), "ripeness": "mushy"}), final()])
    _, record = run()
    assert len(requests) == 2
    assert requests[1]["tool_choice"] == "none"
    assert requests[1]["response_format"]["json_schema"]["strict"] is True
    assert record["error"] is None and record["scan"]["ripeness"] == "ripe"


def test_rubric_reaches_current_retry_turn(experiment):
    args, requests, replies, _, run = experiment
    args.variant, args.label_rubric = "current", True
    replies.extend([final({**assessment(), "ripeness": "mushy"}), final()])
    run()
    prompt = ev.effective_prompt("current", True)
    assert "Project visual label rubric" in prompt
    assert len(requests) == 2
    assert requests[1]["messages"][0]["content"] == prompt


def test_simple_sends_no_tools_and_uses_simple_prompt_on_retry(experiment):
    args, requests, replies, _, run = experiment
    args.variant = "simple"
    replies.extend([final({**assessment(), "ripeness": "mushy"}), final()])
    _, record = run()
    simple = ev.effective_prompt("simple")
    assert len(requests) == 2
    assert all("tools" not in r for r in requests)
    assert requests[0]["messages"][0]["content"] == simple
    assert requests[1]["messages"][0]["content"] == simple
    assert all("tool_choice" not in r for r in requests)
    assert requests[0]["response_format"] == SCAN_RESPONSE_FORMAT
    assert requests[1]["response_format"] == SCAN_RESPONSE_FORMAT
    assert requests[1]["response_format"]["json_schema"]["strict"] is True
    assert requests[1]["response_format"]["json_schema"]["name"] == (
        "banana_assessment_strict"
    )
    assert record["error"] is None and record["scan"]["ripeness"] == "ripe"


def test_simple_request_carries_cli_sampler_and_thinking_options(experiment):
    args, requests, replies, _, run = experiment
    args.variant, args.thinking, args.thinking_budget = "simple", "on", 256
    args.max_tokens, args.top_k, args.min_p = 1024, 20, 0.05
    args.top_p, args.presence_penalty = 0.8, 0.3
    replies.append(final())
    _, record = run()
    request = requests[0]
    assert record["error"] is None
    assert request["max_completion_tokens"] == 1024  # wire name for max_tokens
    assert request["temperature"] == 0.2
    assert request["top_k"] == 20 and request["min_p"] == 0.05
    assert request["top_p"] == 0.8 and request["presence_penalty"] == 0.3
    assert request["chat_template_kwargs"] == {"enable_thinking": True}
    assert request["thinking_budget_tokens"] == 256
    assert request["response_format"] == SCAN_RESPONSE_FORMAT
    assert "tools" not in request


def test_legacy_flow_is_unchanged_from_commit_d506b48():
    """The frozen baseline/current flow must match the committed app source."""
    import ast
    import inspect
    import subprocess

    old = subprocess.check_output(
        ["git", "show", "d506b48:backend/app/services/inference.py"],
        text=True,
        cwd=ev.ROOT,
    )
    old_functions = {
        node.name: ast.get_source_segment(old, node)
        for node in ast.parse(old).body
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
    }
    RENAMES = [
        ("_legacy_execute_inference", "execute_langchain_inference"),
        ("_legacy_scan_from_reply", "_scan_from_reply"),
    ]
    for legacy, original in RENAMES:
        restored = inspect.getsource(getattr(ev, legacy))
        for new_name, old_name in RENAMES:
            restored = restored.replace(new_name, old_name)
        assert restored.rstrip() == old_functions[original].rstrip()


KEYWORDS = {
    "anyOf",
    "const",
    "enum",
    "type",
    "properties",
    "required",
    "additionalProperties",
    "items",
    "minItems",
    "maxItems",
    "minLength",
    "maxLength",
    "title",
    "description",
}


def accepts(schema, value):
    """Small JSON Schema check for the keywords the assessment schemas use.

    Any other keyword fails loudly, so an unchecked constraint cannot pass silently.
    """
    unknown = set(schema) - KEYWORDS
    assert not unknown, unknown
    if "anyOf" in schema and not any(accepts(s, value) for s in schema["anyOf"]):
        return False
    if "const" in schema and value != schema["const"]:
        return False
    if "enum" in schema and value not in schema["enum"]:
        return False
    kinds = {
        "null": value is None,
        "string": isinstance(value, str),
        "object": isinstance(value, dict),
        "array": isinstance(value, list),
    }
    if "type" in schema and not kinds[schema["type"]]:
        return False
    if isinstance(value, str):
        if len(value) < schema.get("minLength", 0):
            return False
        if len(value) > schema.get("maxLength", len(value)):
            return False
    if isinstance(value, list):
        if len(value) < schema.get("minItems", 0):
            return False
        if len(value) > schema.get("maxItems", len(value)):
            return False
        if "items" in schema and not all(accepts(schema["items"], v) for v in value):
            return False
    if isinstance(value, dict):
        props = schema.get("properties", {})
        if any(key not in value for key in schema.get("required", [])):
            return False
        if schema.get("additionalProperties") is False and set(value) - set(props):
            return False
        for key, sub in props.items():
            if key in value and not accepts(sub, value[key]):
                return False
    return True


def assessment_object(status, produce, ripeness, condition):
    return {
        "status": status,
        "produce": produce,
        "ripeness": ripeness,
        "visible_condition": condition,
        "observations": ["Yellow peel"],
        "selection_note": "Yellow peel suggests ripe",
        "limitations": ["Internal quality unknown"],
    }


STRICT_SCHEMA = ev.SIMPLE_RESPONSE_FORMAT["json_schema"]["schema"]


@pytest.mark.parametrize(
    "value",
    [
        assessment_object("assessed", "banana", "ripe", "minor_defects"),
        assessment_object("unclear", "banana", None, None),
        assessment_object("unclear", None, None, None),
        assessment_object("unsupported", None, None, None),
    ],
)
def test_strict_branches_are_accepted_and_pass_scan_rules(value):
    assert accepts(STRICT_SCHEMA, value)
    scan = {
        **value,
        "guide": None,
        "inference": {"mode": "model", "model": "test", "duration_ms": 1},
    }
    ScanCreate.model_validate(scan)


@pytest.mark.parametrize(
    "value",
    [
        assessment_object("unsupported", None, "unripe", None),
        assessment_object("unsupported", "banana", None, None),
        assessment_object("assessed", "banana", "null", "minor_defects"),
        assessment_object("assessed", "banana", "ripe", None),
    ],
)
def test_contradictory_answers_fail_strict_schema(value):
    assert not accepts(STRICT_SCHEMA, value)


def test_app_schema_admits_the_contradiction_the_strict_schema_removes():
    value = assessment_object("unsupported", None, "unripe", None)
    assert accepts(ASSESSMENT_RESPONSE_FORMAT["json_schema"]["schema"], value)


def test_every_branch_has_exactly_the_assessment_fields():
    expected = set(ModelAssessment.model_fields)
    assert len(STRICT_SCHEMA["anyOf"]) == 3
    for branch in STRICT_SCHEMA["anyOf"]:
        assert set(branch["properties"]) == expected
        assert set(branch["required"]) == expected


def test_strict_schema_has_no_pattern_keywords():
    assert '"pattern"' not in json.dumps(ev.SIMPLE_RESPONSE_FORMAT)


@pytest.mark.parametrize(
    "thinking,expected", [("on", True), ("off", False), ("default", None)]
)
def test_sampler_options(experiment, thinking, expected):
    args, requests, replies, _, run = experiment
    args.thinking, args.top_k, args.min_p, args.top_p, args.presence_penalty = (
        thinking,
        20,
        0.05,
        0.8,
        0.3,
    )
    replies.append(final())
    run()
    assert "thinking_budget_tokens" not in requests[0]
    assert requests[0]["top_k"] == 20
    assert requests[0]["min_p"] == 0.05
    assert requests[0]["top_p"] == 0.8
    assert requests[0]["presence_penalty"] == 0.3
    assert requests[0].get("chat_template_kwargs") == (
        None if expected is None else {"enable_thinking": expected}
    )


@pytest.mark.parametrize(
    "change",
    [
        {"status": "unsupported"},
        {"ripeness": "mushy"},
        {"observations": 3},
        {"selection_note": " "},
    ],
)
def test_invalid_output_cannot_get_guidance_or_success(experiment, change):
    args, _, replies, _, run = experiment
    args.variant = "simple"
    payload = assessment()
    payload.update(change)
    replies.append(final(payload))
    _, record = run()
    assert record["scan"] is None
    assert record["error"]["category"] == "model_response"
    assert "retrieved_guide" not in record


def test_endpoint_error_is_preserved_and_resume_does_not_retry(experiment):
    args, requests, replies, _, run = experiment
    replies.append(503)
    with pytest.raises(RuntimeError, match="prerequisite"):
        run()
    directory = next(__import__("pathlib").Path(args.output).iterdir())
    record = json.loads((directory / "00000.json").read_text())
    assert record["scan"] is None and record["error"]["category"] == "prerequisite"
    args.resume = directory.name
    run()
    assert len(requests) == 1
    args.temperature = 0.9
    with pytest.raises(ValueError, match="differ"):
        run()


@pytest.mark.parametrize("resume", ["../escape", "/tmp/escape", ".", ".."])
def test_resume_rejects_unsafe_name(experiment, resume):
    args, requests, _, _, run = experiment
    args.resume = resume
    with pytest.raises(ValueError, match="directory name"):
        run()
    assert not requests


def generate_argv(args, output):
    return [
        "eval_experiments",
        "generate",
        "--manifest",
        str(args.manifest),
        "--output",
        str(output),
        "--endpoint",
        args.endpoint,
        "--model",
        args.model,
        "--model-revision",
        args.model_revision,
    ]


def test_cli_output_inside_repository_is_usage_error(experiment, monkeypatch, capsys):
    args, requests, _, _, _ = experiment
    monkeypatch.setattr(sys, "argv", generate_argv(args, ev.ROOT / "evaluation/x"))
    with pytest.raises(SystemExit) as exit_info:
        ev.main()
    assert exit_info.value.code == 2
    captured = capsys.readouterr()
    assert "outside the repository" in captured.err
    assert "Traceback" not in captured.err
    assert not requests


def test_cli_resume_settings_mismatch_is_usage_error(experiment, monkeypatch, capsys):
    args, requests, replies, _, run = experiment
    replies.append(final())
    directory, _ = run()
    argv = generate_argv(args, args.output) + [
        "--resume",
        directory.name,
        "--temperature",
        "0.9",
    ]
    monkeypatch.setattr(sys, "argv", argv)
    with pytest.raises(SystemExit) as exit_info:
        ev.main()
    assert exit_info.value.code == 2
    captured = capsys.readouterr()
    assert "differ from original run" in captured.err
    assert "Traceback" not in captured.err
    assert len(requests) == 1


def test_cli_missing_manifest_file_is_usage_error(experiment, monkeypatch, capsys):
    args, requests, _, _, _ = experiment
    missing = __import__("pathlib").Path(args.manifest).with_name("absent.json")
    args.manifest = str(missing)
    monkeypatch.setattr(sys, "argv", generate_argv(args, args.output))
    with pytest.raises(SystemExit) as exit_info:
        ev.main()
    assert exit_info.value.code == 2
    captured = capsys.readouterr()
    assert f"manifest not found: {missing}" in captured.err
    assert "Traceback" not in captured.err
    assert not requests


def test_cli_incomplete_record_stops_before_any_request(
    experiment, monkeypatch, capsys
):
    args, requests, replies, _, run = experiment
    manifest = __import__("pathlib").Path(args.manifest)
    Image.new("RGB", (8, 8), "green").save(manifest.parent / "second.png")
    cases = json.loads(manifest.read_text())
    manifest.write_text(
        json.dumps(cases + [dict(cases[0], image_id="second", path="second.png")])
    )
    replies.extend([final(), final()])
    directory, _ = run()
    assert len(requests) == 2
    # banana: attempt started, no result (incomplete). second: never started.
    (directory / "00000.json").unlink()
    (directory / "00001.json").unlink()
    (directory / "00001.started.json").unlink()
    monkeypatch.setattr(
        sys,
        "argv",
        generate_argv(args, args.output)
        + [
            "--max-tokens",
            str(args.max_tokens),
            "--timeout",
            str(args.timeout),
            "--resume",
            directory.name,
        ],
    )
    with pytest.raises(SystemExit) as exit_info:
        ev.main()
    assert exit_info.value.code == 2
    captured = capsys.readouterr()
    assert "incomplete record(s) 'banana'" in captured.err
    assert "Traceback" not in captured.err
    assert len(requests) == 2


def test_cli_non_image_manifest_file_is_usage_error(experiment, monkeypatch, capsys):
    args, requests, _, _, _ = experiment
    manifest = __import__("pathlib").Path(args.manifest)
    (manifest.parent / "notes.txt").write_bytes(b"this is not an image")
    case = json.loads(manifest.read_text())[0]
    case["path"] = "notes.txt"
    manifest.write_text(json.dumps([case]))
    monkeypatch.setattr(sys, "argv", generate_argv(args, args.output))
    with pytest.raises(SystemExit) as exit_info:
        ev.main()
    assert exit_info.value.code == 2
    captured = capsys.readouterr()
    assert "image for 'banana' is not a supported image" in captured.err
    assert "Traceback" not in captured.err
    assert not requests


def test_cli_score_missing_run_is_usage_error(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(
        sys, "argv", ["eval_experiments", "score", str(tmp_path / "no-such-run")]
    )
    with pytest.raises(SystemExit) as exit_info:
        ev.main()
    assert exit_info.value.code == 2
    captured = capsys.readouterr()
    assert "run not found" in captured.err and "no-such-run" in captured.err
    assert "Traceback" not in captured.err


def test_cli_missing_manifest_image_is_usage_error(experiment, monkeypatch, capsys):
    args, requests, _, _, _ = experiment
    manifest = __import__("pathlib").Path(args.manifest)
    case = json.loads(manifest.read_text())[0]
    case["path"] = "missing.png"
    manifest.write_text(json.dumps([case]))
    monkeypatch.setattr(sys, "argv", generate_argv(args, args.output))
    with pytest.raises(SystemExit) as exit_info:
        ev.main()
    assert exit_info.value.code == 2
    captured = capsys.readouterr()
    assert "'banana' is missing or unreadable: missing.png" in captured.err
    assert "Traceback" not in captured.err
    assert not requests


def test_image_changes_invalidate_resume_and_webp_is_rejected(experiment):
    args, _, replies, _, run = experiment
    replies.append(final())
    directory, _ = run()
    args.resume = directory.name
    path = __import__("pathlib").Path(args.manifest).parent / "banana.png"
    Image.new("RGB", (8, 8), "green").save(path)
    with pytest.raises(ValueError, match="differ"):
        run()
    Image.new("RGB", (8, 8)).save(path, format="WEBP")
    with pytest.raises(ev.UsageError) as exc_info:
        ev.load_manifest(__import__("pathlib").Path(args.manifest))
    assert isinstance(exc_info.value.__cause__, UnsupportedImageFormatError)


def test_sanitization_retains_usage_but_removes_credentials_and_images():
    assert ev.sanitize(
        {
            "authorization": "secret",
            "api_key": "secret",
            "image_url": "x",
            "usage": {"total_tokens": 5},
            "reasoning": "secret reason",
            "content": "data:image/png;base64,aaa",
        },
        "secret",
    ) == {
        "usage": {"total_tokens": 5},
        "reasoning": "[redacted] reason",
        "content": "[image data redacted]",
    }


def test_metrics_include_failures_abstentions_and_missing_in_denominator(tmp_path):
    cases = [
        dict(
            image_id=str(i),
            expected_status="assessed",
            expected_ripeness="ripe",
            expected_condition=None,
        )
        for i in range(4)
    ]
    (tmp_path / "run.json").write_text(json.dumps({"cases": cases}))
    records = [
        {"scan": assessment(), "error": None},
        {"scan": None, "error": {"type": "failure"}},
        {"scan": {**assessment(), "ripeness": None}, "error": None},
    ]
    for i, record in enumerate(records):
        (tmp_path / f"{i:05d}.json").write_text(
            json.dumps({**record, "duration_ms": 10})
        )
    metrics = ev.score(tmp_path)
    assert metrics["valid_response_rate"] == 0.5
    assert metrics["incomplete"] == ["3"]
    assert metrics["ripeness"]["all_case_accuracy"] == 0.25
    assert metrics["ripeness"]["answered_accuracy"] == 1
    assert metrics["ripeness"]["coverage"] == 0.25
    assert metrics["ripeness"]["abstentions"] == 1
    assert metrics["ripeness"]["confusion"]["ripe"]["no_label"] == 3
    assert metrics["visible_condition"]["annotated_cases"] == 0
    assert metrics["visible_condition"]["all_case_accuracy"] is None


def test_resume_rejects_changed_source_identity(experiment):
    args, _, replies, _, run = experiment
    replies.append(final())
    directory, _ = run()
    meta = json.loads((directory / "run.json").read_text())
    meta["identity"]["source_sha"] = "different"
    (directory / "run.json").write_text(json.dumps(meta))
    args.resume = directory.name
    with pytest.raises(ValueError, match="differ"):
        run()


def test_incomplete_requires_explicit_selection(experiment):
    args, requests, replies, _, run = experiment
    replies.append(final())
    directory, _ = run()
    (directory / "00000.json").unlink()
    args.resume = directory.name
    with pytest.raises(ValueError, match="incomplete record"):
        run()
    assert len(requests) == 1
    args.resume_incomplete = ["banana"]
    replies.append(final())
    _, record = run()
    assert record["scan"] is not None and len(requests) == 2


def test_programming_error_does_not_become_completed_model_failure(
    experiment, monkeypatch
):
    args, _, replies, _, run = experiment

    async def broken(*args, **kwargs):
        try:
            raise TypeError("programming defect")
        except TypeError as exc:
            from app.errors import InvalidModelResponseError

            raise InvalidModelResponseError() from exc

    monkeypatch.setattr(ev, "_legacy_run_inference", broken)
    with pytest.raises(RuntimeError, match="programming error"):
        run()
    directory = next(__import__("pathlib").Path(args.output).iterdir())
    assert not (directory / "00000.json").exists()
    assert (directory / "00000.started.json").exists()


@pytest.mark.parametrize("variant", ["baseline", "current", "simple"])
@pytest.mark.parametrize("enabled", [False, True])
def test_visual_rubric_prompt_forwarding_and_identity(experiment, variant, enabled):
    args, requests, replies, _, run = experiment
    args.variant, args.label_rubric = variant, enabled
    # Deliberately unrelated reviewed labels must never become model input.
    manifest = __import__("pathlib").Path(args.manifest)
    case = json.loads(manifest.read_text())[0]
    case["expected_ripeness"] = "unripe"
    case["expected_condition"] = "major_defects"
    manifest.write_text(json.dumps([case]))
    with_tool = variant in {"baseline", "current"}
    replies.extend([tool(), final()] if with_tool else [final()])
    directory, _ = run()
    prompt = ev.effective_prompt(variant, enabled)
    visual = (
        (ev.ROOT / "docs/ASSESSMENT_LABELS.md")
        .read_text()
        .split("## Ripeness\n", 1)[1]
        .split("## Dataset mapping", 1)[0]
    )
    for request in requests:
        assert request["messages"][0]["content"] == prompt
        serialized = json.dumps(request["messages"])
        assert "expected_ripeness" not in serialized
        assert "expected_condition" not in serialized
        assert "BananaImageBD" not in serialized
        assert "Semi-ripe" not in serialized
        assert "Dataset mapping" not in serialized
    if enabled:
        assert visual in prompt
    else:
        assert "Project visual label rubric" not in prompt
    meta = json.loads((directory / "run.json").read_text())
    assert meta["identity"]["settings"]["label_rubric"] is enabled
    assert meta["identity"]["prompt_sha256"] == ev.digest(prompt.encode())
    args.resume, args.label_rubric = directory.name, not enabled
    with pytest.raises(ValueError, match="differ"):
        run()


@pytest.mark.parametrize("budget", [0, 256])
def test_thinking_budget_forwarding_and_resume_identity(experiment, budget):
    args, requests, replies, _, run = experiment
    args.thinking, args.thinking_budget, args.max_tokens = "on", budget, 1024
    replies.append(final())
    directory, record = run()
    assert record["error"] is None
    assert requests[0]["thinking_budget_tokens"] == budget
    assert requests[0]["chat_template_kwargs"] == {"enable_thinking": True}
    identity = json.loads((directory / "run.json").read_text())["identity"]
    assert identity["settings"]["thinking_budget"] == budget
    args.resume, args.thinking_budget = directory.name, budget + 1
    with pytest.raises(ValueError, match="differ"):
        run()
    assert len(requests) == 1


@pytest.mark.parametrize(
    "thinking,budget",
    [("default", 0), ("off", 0), ("on", -1), ("on", 100), ("on", 101)],
)
def test_invalid_thinking_budget_rejected_before_generation(
    experiment, thinking, budget
):
    args, requests, _, databases, run = experiment
    args.thinking, args.thinking_budget = thinking, budget
    with pytest.raises(ValueError, match="thinking budget requires"):
        run()
    assert not requests
    assert not databases
    assert not __import__("pathlib").Path(args.output).exists()
