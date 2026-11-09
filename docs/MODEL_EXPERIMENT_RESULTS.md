# Local model accuracy experiments

Completed results, 4 November 2026.
The harness improves measurement and output reliability, but the selected model
configuration is **not ready to promote**. Application defaults remain unchanged.

**Update, 9 November 2026.** This decision is superseded. After an 82-photo comparison, the app now uses the `simple` variant with thinking capped at 512 tokens: 82 / 82 valid answers and 46 / 80 correct ripeness labels, against 78 / 82 and 34 / 80 for the previous flow. See `MODEL_WORK_LOG.md`, rounds 3 to 7.

Variant names: these results were measured on 4 November 2026, before the
assessment schema change was merged into the app. The old `json` configuration is
the closest equivalent of `current`, but not identical. It had no item limits, no
`tool_choice="none"`, an extra "return the final assessment as JSON now" user turn
and no retry, so the old and new numbers are not directly comparable.
`simple-json` corresponds to today's `simple` variant. `final-only` is no longer
offered by the runner. The numbers and tables below are unchanged.

## Scope and environment

The application baseline is `main` commit
`416d9b6cc8a5fec0a603d793b827c4302ea097e6`. Experiments use the opt-in
[experiment runner](MODEL_EXPERIMENTS.md), with the same `ScanCreate` status,
label and text validation as application inference. No assessment is inserted
into application history. Reviewed guide data is seeded into in-memory SQLite.

Runs execute sequentially on an Apple M4 Mac with 24 GiB memory, using
llama.cpp b9222, pinned to
[`9a532ae4bab1b164052ce60a738f78538b421c66`](https://github.com/ggml-org/llama.cpp/tree/9a532ae4bab1b164052ce60a738f78538b421c66).
The context is 8,192 tokens, the output cap is 2,048 tokens per model call, and
the end-to-end assessment timeout is 75 seconds, including multi-call workflows.
The sampling seed is 42. This seed is separate from dataset selection seed
20261104. Temperature defaults to the current application value 0.2; explicit
sampler overrides, thinking mode and reasoning budgets are recorded per run.
Unset sampler fields retain endpoint defaults and are not claimed as verified
request-level settings. These bounded visual tests do not reproduce a long-output
mathematics benchmark. Runs using an article's sampler settings or a bounded
reasoning budget are local configuration comparisons, not a replication of the
article's evaluation protocol or claimed results.

## Inputs and development stages

Ripeness images use [BananaImageBD version 2](https://data.mendeley.com/datasets/ptfscwtnyz/2),
DOI `10.17632/ptfscwtnyz.2`, by Md Hasanul Ferdaus and coauthors, under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The source's original ripeness
folders map Green → unripe, Semi-ripe → turning, Ripe → ripe and Overripe →
overripe, following [project label definitions](BANANA_LABELS.md). Source folder
labels are provisional: no independent human label review, fruit/session grouping
validation or visible-condition annotation has been performed.

Development starts with the existing 20-image smoke set, then uses an eight-image
screening subset to compare workflows and settings. An 80-image reserved set
(20 per class) was selected before development, excluding exact SHA256 duplicates
of the smoke images. It is photo-disjoint by byte hash, not established as
fruit-, session- or perceptually-disjoint. The reserved set was evaluated only after development selection.
Repeated selection on the eight development images can overfit; screening scores
must not be reported as independent test accuracy.

Eight separate status guards comprise four source nonbanana images and four
synthetic near-black banana images. The nonbananas are two apples, an orange and
a pear from the controlled-background 100×100 Test images of
[Fruits-360, revision `bed1c24ee70de1569272de3882fbde88211c08b5`](https://github.com/fruits-360/fruits-360-100x100/tree/bed1c24ee70de1569272de3882fbde88211c08b5).
Fruits-360 is by Mihai Oltean and distributed under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), as recorded in
the [pinned source README](https://github.com/fruits-360/fruits-360-100x100/blob/bed1c24ee70de1569272de3882fbde88211c08b5/README.md).
Their expected status is unsupported. Near-black guards apply Pillow RGB
brightness factor 0.005 to four smoke images, one per ripeness class, and expect
unclear. They test handling of deliberately inadequate evidence, not natural
low-light accuracy. These guards do not establish broad out-of-distribution
performance. No visible-condition accuracy is available without annotations.

## Model provenance and matched exports

Initial screening uses the cached bartowski Qwen3.5-0.8B Q4_K_M export from
[revision `f36b1ea49a332ede8fe5f389bbf5b3575ef71f48`](https://huggingface.co/bartowski/Qwen_Qwen3.5-0.8B-GGUF/tree/f36b1ea49a332ede8fe5f389bbf5b3575ef71f48),
with its cached F16 vision projector. Cached SHA256 values are
`fb044e93939a70469c905781334f5de1e6c8b608ced6cbc8c9249bd4127d9526`
for the model and
`1dc1351c82e41b48edb55fd6ddfa7ca60fb5a16b3d5abf3ce7054880dd022847`
for the projector. This artifact is a mixed quantization
profile. Although both exports carry the Q4_K_M name, it is not interchangeable
with the fresh Q4_K_M conversion: 75 of 335 corresponding tensors have different
types, and some shared F32 tensors also differ. Comparisons across these exports
therefore do not isolate a weight edit.

Matched original and edited exports start from
[Qwen/Qwen3.5-0.8B revision `2fc06364715b967f1860aea9cf38778875588b17`](https://huggingface.co/Qwen/Qwen3.5-0.8B/tree/2fc06364715b967f1860aea9cf38778875588b17).
The published edit comes from
[RikiyaT/lm_understand-logs commit `4d09ba6d6a7e891dd8063974dfe81b3d78e3494f`](https://github.com/RikiyaT/lm_understand-logs/tree/4d09ba6d6a7e891dd8063974dfe81b3d78e3494f).
Tensor hashes verify changes only to language-model layers 15 and 19
`mlp.down_proj.weight`; all other source tensors, including the vision tensors,
match. This is a published two-tensor patch applied locally, not a claim that
its original benchmark benefits transfer to produce assessment.

Both source checkpoints are converted with the same pinned llama.cpp converter
to BF16 GGUF, then quantized with the same b9222 quantizer to Q4_K_M. They share
a freshly converted F16 vision projector. BF16 comparisons are kept distinct
from Q4 comparisons to examine quantization effects. Local exported artifact
SHA256 values are:

| Artifact | SHA256 |
| --- | --- |
| Original BF16 | `1cd714815bf5166ffa140afb8706200f613c5863a779368d760ea1c82b4e877f` |
| Edited BF16 | `f0cc6d70ceb4719982530c96e3e83fa3ca73feba0e34b95a7b0a4610cc844c47` |
| Original Q4_K_M | `0f6bee8b1dd3aec2f1ac68315851555f832082367e7cc71d242e427055c31053` |
| Edited Q4_K_M | `b2578fc6c349f11cad8e70a6ee9b345240b2c6bc7659cdd6fa9904a743b56967` |
| Shared F16 vision projector | `3347c8a30deca102dec01d47f06187e67cbd1a8720b0ace8ac3faf0e635fbeb2` |

## Excluded runtime

DeepInfer was excluded by compatibility source inspection, not benchmarked.
Its [README at revision `774ce244b87cc0eb8d4b94ab9f5de2ab22049f01`](https://github.com/Lion504/deepinfer/blob/774ce244b87cc0eb8d4b94ab9f5de2ab22049f01/README.md)
lists DeepSeek-V4.1-Flash, NVIDIA SM100 GPUs and Huawei Ascend 950 NPUs, with
Linux, GCC 13, Python 3.12 and CUDA 13 or CANN 9.2 prerequisites. It lists no
Qwen3.5 or Apple Metal support for this experiment's model and host. This is a
compatibility exclusion for the inspected version, not a measured performance
comparison or a claim that support could never be added.

## Validity and reporting

Generation records preserve raw completions, reasoning, finish reasons, usage,
validation failures and elapsed time outside the repository. They identify source,
input, image and effective prompt hashes, together with the full recorded
settings. Offline scoring separates
valid structured response rate from classification accuracy, counts failures in
all-case accuracy, and reports answered accuracy, coverage, valid abstentions,
macro F1, confusion and median/p95 duration. A valid JSON response can still
misclassify the image. Missing condition annotations yield no condition score.

One screening interruption was a harness defect: the JSON fallback placed a
system message after an assistant response, which the runtime template rejected
with HTTP 400. The fallback now uses a user message. The failed evidence was
preserved; a regression assertion and triggering live probe passed, and the two
affected JSON screening variants were rerun without that template error.
Unaffected baseline evidence was retained. That interruption is not treated as
model classification performance.

Automated backend checks are separate evidence from live inference,
physical-device testing and general model accuracy. Accepted verification passed
163 backend tests and Ruff; the runner and test source hashes remained unchanged
after those checks.

## Development results

All 32 development configurations are shown below. Except for the initial
20-image baseline, each uses the same eight development images. These are
selection-biased measurements, not independent accuracy estimates. `on`/`off`
refer to explicit thinking mode; `rubric` adds project visual definitions.
Recommended nonthinking sampling is temperature .7, top-p .8, top-k 20, min-p 0,
presence penalty 1.5; recommended thinking uses .6/.95/20/0/0. The article
configuration uses .6/.95/20/0/1.5. Other rows retain temperature .2 and endpoint
defaults for unspecified samplers. Budget rows cap reasoning at 256 tokens.

| Cached model configuration | Cases | Valid | Correct | Median ms |
| --- | ---: | ---: | ---: | ---: |
| `baseline-default-20` | 20 | 5 | 2 | 9388 |
| `baseline-off-8` | 8 | 1 | 0 | 1474.5 |
| `baseline-on-8` | 8 | 3 | 1 | 10273.5 |
| `json-off-8` | 8 | 7 | 2 | 2531.5 |
| `json-on-8` | 8 | 8 | 4 | 7286.5 |
| `simple-off-8` | 8 | 7 | 1 | 2422.5 |
| `simple-on-8` | 8 | 4 | 1 | 21021.5 |
| `simple-json-off-8` | 8 | 8 | 2 | 2548 |
| `simple-json-on-8` | 8 | 4 | 1 | 22298 |
| `simple-json-off-recommended-8` | 8 | 8 | 3 | 2382 |
| `simple-json-on-recommended-8` | 8 | 5 | 1 | 19793 |
| `final-only-off-8` | 8 | 4 | 1 | 2277 |
| `final-only-on-8` | 8 | 4 | 2 | 7405 |
| `simple-off-rubric-8` | 8 | 1 | 1 | 2143.5 |
| `simple-on-rubric-8` | 8 | 5 | 3 | 19911 |
| `simple-json-off-rubric-8` | 8 | 8 | 5 | 2568.5 |
| `simple-json-on-rubric-8` | 8 | 6 | 3 | 17585 |
| `simple-json-on-article-8` | 8 | 4 | 3 | 21916.5 |
| `simple-json-on-budget256-8` | 8 | 8 | 2 | 4919.5 |
| `simple-json-on-rubric-budget256-8` | 8 | 8 | 4 | 5130.5 |

The cached winner was simple-json, thinking off, with the visual rubric: 8/8
valid and 5/8 correct. This is a development choice, not proof of superior visual
understanding. JSON constraints improve output shape; the rubric supplies label
definitions, but neither guarantees image recognition or appropriate abstention.

### Matched original versus edited weights

Each pair below uses the same fresh conversion/quantization pipeline, shared
vision projector and eight development images. All use simple-json. `selected`
uses the rubric and temperature .2; `article` uses the same rubric with the
article sampler above. Counts show original → edited, preserving failures.

| Export | Thinking / settings | Valid / 8 | Correct / 8 | Median ms |
| --- | --- | ---: | ---: | ---: |
| Q4_K_M | off / selected | 6 → 7 | 2 → 3 | 2649 → 4828.5 |
| Q4_K_M | on / selected | 5 → 6 | 3 → 3 | 10032 → 16256 |
| Q4_K_M | on / article | 4 → 3 | 2 → 1 | 20668.5 → 22426 |
| BF16 | off / selected | 8 → 8 | 4 → 3 | 3939.5 → 3786.5 |
| BF16 | on / selected | 5 → 7 | 3 → 3 | 30791.5 → 26368.5 |
| BF16 | on / article | 4 → 4 | 2 → 3 | 38248.5 → 40669.5 |

The patch has mixed results and no consistent benefit here. Q4 selected-off
improves by one correct prediction, BF16 selected-off worsens by one, and other
pairs tie or move in opposite directions. The eight-image sample is too small
and reused for development. Differences between cached and fresh exports must
also remain separate from weight-edit effects: their quantization profiles and
some float tensors differ.

## Fresh-process validation of the selected cached configuration

| Set | Valid | Correct ripeness, all cases | Answered accuracy | Macro F1 | Median / p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| cached-best-smoke20 | 20/20 | 11/20 (55.00%) | 55.00% | 0.479 | 2437 / 2804 |
| cached-best-reserved80 | 72/80 | 31/80 (38.75%) | 43.06% | 0.333 | 2403 / 3062 |

The smoke set is reused development data even though the server process is
fresh. Paired baseline-to-selected outcomes on these 20 images are ten newly
correct, one previously correct becoming wrong, one correct in both, and eight
wrong or failed in both. Aggregate improvement does not mean every case improves. The reserved set is the first evaluation on these 80 byte-disjoint
photos, but folder labels remain unreviewed. There is no held-out baseline run
on the same 80 photos, so no held-out accuracy improvement over baseline can be
claimed. Coverage is 72/80 (90%); eight responses fail validation, with no valid
ripeness abstentions. Condition accuracy remains unmeasured.

Reserved-set confusion (rows are source labels):

| Source label | Overripe | Ripe | Turning | Unripe | No label |
| --- | ---: | ---: | ---: | ---: | ---: |
| overripe | 0 | 12 | 4 | 0 | 4 |
| ripe | 0 | 19 | 1 | 0 | 0 |
| turning | 0 | 15 | 3 | 1 | 1 |
| unripe | 0 | 4 | 4 | 9 | 3 |

Only 0/20 overripe, 19/20 ripe, 3/20 turning and 9/20 unripe labels match.
The model never predicts overripe on this set, and frequently collapses other
stages into ripe. This is a material classification failure, despite mostly
valid structured output.

On the selected configuration's eight status guards, 4/8 responses validate
but 0/8 return the expected status. All four nonbanana photos are incorrectly
accepted as assessed banana/ripe; all four synthetic near-black images fail
response validation. The scorer groups syntax, semantic consistency and other
response failures under `INVALID_MODEL_RESPONSE`; it does not automatically
classify their causes. Inspection of early reserved failures found three
JSON-schema-conforming but contradictory objects (`unsupported` with assessment
labels) and one output-truncated response. Raw completions enable this diagnosis.
Invalid responses are not counted as successful unclear
abstentions.

Baseline status guards yield 1/8 valid responses, seven
`INVALID_MODEL_RESPONSE` failures, and 0/8 expected statuses: 0/4 nonbanana
statuses and 0/4 unclear statuses. Its single valid response is also a false
assessed-banana identification. Median latency is 7496.5 ms, versus 2381.5 ms
for the selected configuration. Higher response validity therefore increases
false acceptance on these guards rather than demonstrating safer recognition.

| Status-guard configuration | Valid / 8 | Correct status / 8 | False assessed banana | Invalid | Median ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Current baseline | 1 | 0 | 1 | 7 | 7496.5 |
| Selected cached configuration | 4 | 0 | 4 | 4 | 2381.5 |

## Evaluation artifacts

The accepted comparison export contains **384 case rows and 36 summary rows**:
32 development configurations and four fresh-process validation runs. The initial
baseline uses 20 images; other development configurations use eight. Validation
uses smoke20, reserved80 and the two eight-image status-guard runs. Capability
probes and pre-fix JSON runs are excluded from accepted comparisons, with their
failure evidence retained separately.

- [Case records](../evaluation/model-experiments-2026-11-04-cases.csv), SHA256
  `8545c35cd66e898e383a0c93afbd6c7f35f1a1a21cd61cbd1b534b144e431f94`.
- [Run summaries](../evaluation/model-experiments-2026-11-04-summary.csv), SHA256
  `ad119f6f8c94dd8740543bab69e00a4388c4a572b7428747097308fd46c0db76`.

The historical `data/evaluation.csv` is preserved. These exports contain measured
case outcomes and summary metrics, not images or raw private completions.

## Decision

Superseded on 9 November 2026; see the update at the top.

Retain this work as an experiment harness and evidence of formatting/workflow
improvements. Do not promote the selected configuration: reserved ripeness
accuracy is 38.75%, stage confusion is substantial, and all nonbanana guards
are falsely accepted. These bounded tests do not establish a general improvement
in underlying visual accuracy. Independent label review, broader status guards
and a matched held-out baseline comparison are needed before a deployment claim.
