# Isolated model experiments

Run from `backend` using `.venv/bin/python -m app.eval_experiments`.
A reachable OpenAI-compatible multimodal llama.cpp endpoint and labelled local
images are prerequisites. The runner never starts servers, downloads weights,
changes `.env`, or writes app scans. Model mode is forced; reviewed guides use
an isolated in-memory database.

Keep the JSON manifest and output outside the repository. Images stay read-only at their existing paths. Manifest paths
resolve relative to the manifest. Input and setup mistakes (paths, manifest, images,
options, resume) stop before any model request with exit status 2 and an `error:`
message. The one exception is an image that changes after preflight, which stops
the run mid-way. Example:

```json
[
  {"image_id":"green-01","path":"images/green.jpg","expected_status":"assessed","expected_ripeness":"unripe"},
  {"image_id":"car-01","path":"images/car.jpg","expected_status":"unsupported"},
  {"image_id":"dark-01","path":"images/dark.jpg","expected_status":"unclear"}
]
```

Add `expected_condition` only when separately annotated with project vocabulary.
Ripeness folders do not establish visible condition. Missing labels are excluded
from that dimension's denominator. Include independently reviewed negative and
unclear cases. A small smoke set cannot establish general model accuracy.

```sh
.venv/bin/python -m app.eval_experiments generate \
  --manifest /path/to/manifest.json --output /path/to/runs \
  --endpoint http://127.0.0.1:18082/v1 --model qwen3.5-0.8b \
  --model-revision 'repository@revision; gguf sha256=...; projector sha256=...' \
  --variant current --thinking default --seed 42 --max-tokens 2048 --timeout 75
.venv/bin/python -m app.eval_experiments score /path/to/runs/RUN_ID
```

Run one variant/model endpoint sequentially. Keep manifest, runtime, projector,
context, hardware and sampling settings matched. `model-revision` records the
operator's verified provenance/hashes; it does not itself verify weights.
A published weight-edited checkpoint uses its own served endpoint and revision.

Three variants are available; the default is `baseline`. `baseline` and `current` are
frozen copies, kept for comparison, of the tool-calling flows (`_legacy_*` in
`eval_experiments.py`, copied from commit 99712ee). `baseline` is the flow from
commit 07512d2, just before the schema change. Its first turn has
tools bound and no schema. A final turn after tool results is sent without tools,
with `tool_choice="none"` and no `response_format`. An invalid direct answer is
not retried: the original answer goes straight to parsing, which fails with
`INVALID_MODEL_RESPONSE`. `current` has the same first turn, then a final turn with
the assessment schema and `tool_choice="none"`, plus one schema-constrained retry
when a direct answer is invalid. `simple` runs the app's own scan code
(`execute_langchain_inference`), so `--variant simple` measures the app as it runs
today. It is described below.

Every experiment additionally imposes seed42 by default, a token cap and outer
wall timeout. Production sets a token cap (`MODEL_MAX_TOKENS`, default 2048) and a
thinking budget (`MODEL_THINKING_BUDGET`, default 512), but no explicit seed. Temperature is
0.2. `--thinking on/off` passes `chat_template_kwargs.enable_thinking` explicitly;
`default` omits it. Raw reasoning fields and server configuration must support
any claim that the endpoint honors the switch. Seeds do not guarantee identical
results across runtimes/hardware.

`simple` uses the app's scan prompt, which is the guidelines with the
tool-usage section replaced by an appearance-only rule, on every request. Its one
request sends no tools and no `tool_choice`,
and uses the app's strict schema, `banana_assessment_strict` (`SCAN_RESPONSE_FORMAT`).
Each status allows only the labels it can carry:
`assessed` needs banana and both labels, `unclear` allows banana or no produce
with no labels, and `unsupported` has no produce and no labels. So the schema
cannot produce contradictions such as `unsupported` with a ripeness. If an answer
fails validation, the same request is sent once more; a second invalid answer is
an error. For an assessed banana with a ripeness, the backend looks up the stored
guide for that stage itself, after the answer is valid, and attaches it as `guide`.
Other answers get no guide. The guide is separate from the model's observations.
`baseline` and `current` keep the request shapes of their legacy flows. Product
defaults are unchanged.

Unique runs record manifest/image hashes, prompt/settings, source SHA and source
file hashes. Numbered results contain raw endpoint completions, reasoning fields,
finish reasons, token usage, validated scans, error types/codes and total duration.
Requests/image bytes are not logged; authorization/API key fields and embedded
image data are redacted. Outputs may still describe private images: keep them
private. Raw application exception text is intentionally omitted.

Scoring is offline: valid-response rate; all-annotated-case and answered accuracy;
coverage and valid abstentions; macro F1 over all four labels; per-class confusion
with `no_label`; negative-status correctness; median and nearest-rank p95 duration.
Failures and missing records count against all-case accuracy/coverage, not as
valid abstentions. Timing includes failures. Partial runs list incomplete IDs.

Resume with identical generate arguments and `--resume RUN_ID`. Completed
records, including failures, are never rerun. An interrupted started record
requires explicit `--resume-incomplete IMAGE_ID`. The started marker remains,
but an interrupted attempt has no completed timing/response record. Deliberate
repeated trials require new runs; never resume to disguise failures.

All three variants accept thinking on/off independently. Optional
`--temperature`, `--top-p`, `--top-k`, `--min-p` and `--presence-penalty` overrides
are recorded and forwarded explicitly. Temperature defaults to current product
0.2; absent other overrides are recorded as null (endpoint defaults, not verified
effective values). Record server sampler defaults separately when leaving them
unset. For a controlled Qwen nonthinking visual comparison, explicitly specify
`--temperature .7 --top-p .8 --top-k 20 --min-p 0 --presence-penalty 1.5`.
Image bytes pass the product JPEG/PNG size, pixel and decode validator, and the
same read bytes are checked against preflight hashes before inference. Existing
read-only images may remain at their current dataset paths, including within the
repository; only manifests and output directories must be outside it.
Endpoint HTTP rejection/unavailability is recorded as a prerequisite failure and
stops generation with a nonzero exit. Unexpected harness errors propagate rather
than becoming scored model failures. No annotated condition cases yields null
condition macro F1.

`--label-rubric` appends the exact Ripeness and Visible condition sections of
`docs/BANANA_LABELS.md`, including spotting/defect separation, to the system prompt.
It applies to every variant and defaults off. Dataset mappings and evaluated
photos/expected labels are never included. The flag is recorded in settings and
the effective prompt hash includes the appended rubric. This is a prompt
experiment; it does not change validation rules or product defaults.

`--thinking-budget N` optionally sends llama.cpp's `thinking_budget_tokens` request
field. It requires `--thinking on` and `0 <= N < --max-tokens`, leaving output
capacity for the final answer. The default omits the field. The requested budget
is recorded in run settings/resume identity; support and actual behavior depend
on the served llama.cpp version and model template. For example, compare a
thinking run with `--thinking on --thinking-budget 512 --max-tokens 2048` against
the same run without a thinking budget.
