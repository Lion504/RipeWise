# Model work log

One entry per round of model work: what changed, how it was tested, and the
measured result. Newest round last. Numbers come from the saved run scores, not
from memory.

**Common setup**

| Item | Value |
| --- | --- |
| Model | Qwen3.5-0.8B Q4_K_M plus mmproj-BF16, snapshot `6ab4614`, served locally by llama.cpp `llama-server` |
| Runner | `backend/app/eval_experiments.py` (`generate`, then `score`) |
| Sampling | seed 42, temperature 0.2, max 2,048 tokens per call |

**Photo sets**

| Name | Contents | Notes |
| --- | --- | --- |
| 8-photo set | 6 BananaImageBD bananas (5 Green/unripe, 1 Semi-ripe/turning) plus 2 non-banana photos (`china.jpg`, `flower.jpg` from scikit-learn) | Small and mostly unripe. It shows validity and non-banana handling well, but it cannot show ripeness accuracy. |
| 82-photo set | The 80 held-out BananaImageBD photos (20 per ripeness stage, listed by hash in `evaluation/model-experiments-2026-11-04-cases.csv`) plus the same 2 non-bananas | |

**Column meanings**

| Column | Meaning |
| --- | --- |
| Valid | Answers the app accepts |
| Non-bananas rejected | Non-banana photos answered with status `unsupported` |
| Median | Time per photo |

---

## Round 1: status-consistent answer format for `simple` (9 November 2026)

**Change.** `simple` mode now sends a stricter answer format: one shape per
status.

| Status | Allowed fields |
| --- | --- |
| `assessed` | All labels |
| `unclear` | Produce only |
| `unsupported` | No labels |

Before this, the model could answer "unsupported" and still fill in banana
labels, which the app rejects.

**Checks.** Passed code review and two real-model runs on fingerprint
`2de05313cb050c8f`. Committed as `b5d6ed2`.

**Result, 8-photo set (6 banana, 2 non-banana)**

| Setting | Valid | Non-bananas rejected | Non-banana answers | Ripeness correct | Median |
| --- | --- | --- | --- | --- | --- |
| `simple` before | 5 / 8 | 0 / 2 | both invalid | 5 / 6 | 20.9 s |
| **`simple` now** (2 runs) | **7 / 8** | **2 / 2** | unsupported | 5 / 6 | 15.1 to 16.4 s |
| `simple` now, thinking cap 512 | 8 / 8 | 2 / 2 | unsupported | 5 / 6 | 7.4 s |
| `simple` now, thinking cap 1024 | 8 / 8 | 2 / 2 | unsupported | 5 / 6 | 12.7 s |
| `simple` now, thinking off (2 runs) | 8 / 8 | 0 / 2 | "unclear", produce banana | 4 / 6 | 2.7 s |
| `current` (what the app does) | 7 / 8 | 2 / 2 | unsupported | 1 / 6 | 18.5 to 19.1 s |

**Findings**

- The stricter format fixes non-banana handling. The model already recognised
  the non-bananas; the format only stopped it attaching banana labels to an
  "unsupported" answer.
- The one invalid answer was a photo where the model thought until it hit the
  token limit. Capping thinking at 512 tokens fixed it, and halved the time.
- With thinking off, the model was fastest, but it called the non-bananas
  "unclear" and named them bananas.
- The ripeness score is **not evidence of accuracy**. 5 of the 6 bananas are
  unripe, and `simple` calls almost everything unripe. It got the single
  semi-ripe photo wrong in every run.

---

## Round 2: field-drift guard and blank-text rule (9 November 2026)

**Change requested.** This round fixed 2 minors from round 1:

1. **Field drift.** If a field is added to the app's answer model, the strict
   format must not silently leave it out.
2. **Blank text.** Text made only of spaces must be blocked inside the answer
   format itself.

**What happened**

| Step | Fingerprint | Result |
| --- | --- | --- |
| First version: a `pattern` rule saying text must not start with a space, quote or backslash | `81a9ab0f` | Passed code review and a first real-model run. In a second real-model run, a prompt asking for tab or newline text gave HTTP 500: a raw newline got through and broke the JSON. |
| Second version: also block raw tab, newline and carriage return | `37bb5463` | Passed code review and a first real-model run. In a second real-model run (82 photos), every `simple` setting hit HTTP 500 within 5 to 52 photos. |
| Reproduction | | Same server, same 20 photos, thinking off. The committed code answered 20 / 20; the `pattern` code returned HTTP 500 at photo 5. The failing answers had 8 observations (the format allows 5) and text where a list is required, so the server had stopped enforcing the format altogether. |
| Final version: `pattern` removed, field-drift guard kept, plus a test that bans `pattern` | `288604c3` | Sends exactly the same format as the committed code (same hash). Being re-checked. |

**llama.cpp facts learned**

- The server does not support the `\s` and `\S` escapes. It logs "JSON schema
  conversion was incomplete" and then accepts any text.
- A literal NUL character in a pattern makes the server fail to parse the
  grammar.
- Any `pattern` in this format makes long real answers fail. Short test prompts
  did not show it; only real photos did.
- Blank text is still caught after the answer arrives, and `simple` retries
  once. So the blank-text minor costs at most one retry; it never stores bad
  data.

**Speed check, 8-photo set, thinking cap 512.** Same server, interleaved runs.

| Run | Code | Valid | Non-bananas rejected | Ripeness | Median | Tokens written |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | committed | 8 / 8 | 2 / 2 | 5 / 6 | 7.95 s | 5,199 |
| 2 | with `pattern` | 8 / 8 | 2 / 2 | 5 / 6 | 8.23 s | 5,199 |
| 3 | committed | 8 / 8 | 2 / 2 | 5 / 6 | 8.15 s | 5,199 |
| 4 | with `pattern` | 8 / 8 | 2 / 2 | 5 / 6 | 8.22 s | 5,199 |

The `pattern` rule cost about 2% in speed. Other slowdowns seen during the day
(up to 9.1 s) came from server restarts and machine load, not from the code.

---

## Round 3: speed and accuracy settings on 82 photos (9 November 2026)

**Change under test.** Fingerprint `288604c3` from round 2. The answer format is
byte-identical to the committed one.

**How it was run**

- One fresh model server, with the 5 settings run one after another.
- Every setting completed 82 / 82 with no server errors: no "peg-native",
  grammar or schema-conversion lines in the server log.
- An earlier attempt was void, because the model server stopped during setting
  E at photo 57.

**Result, 82-photo set (80 held-out bananas, 20 per stage, plus 2 non-bananas)**

| Setting | Valid | Ripeness correct | Unripe / Turning / Ripe / Overripe | Macro F1 | Non-bananas rejected | Median | p95 | Total time |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| E: `current` (the app now) | 78 / 82 | 34 / 80 (42.5%) | 12 / 11 / 8 / 3 | 0.42 | 2 / 2 | 5.7 s | 30.6 s | 903 s |
| **A: `simple`, thinking cap 512** | **82 / 82** | **46 / 80 (57.5%)** | 17 / 6 / 16 / 7 | **0.56** | **2 / 2** | 8.1 s | 9.3 s | **641 s** |
| C: A plus label rubric | 82 / 82 | 46 / 80 (57.5%) | 16 / 4 / 17 / 9 | 0.56 | 2 / 2 | 8.1 s | 9.4 s | 636 s |
| D: `simple`, thinking off | 82 / 82 | 19 / 80 (23.8%) | 11 / 7 / 0 / 1 | 0.21 | 0 / 2 (both "unclear", produce banana) | 3.1 s | 5.2 s | 270 s |
| B: D plus label rubric | 82 / 82 | 38 / 80 (47.5%) | 14 / 6 / 15 / 3 | 0.48 | 1 / 2 (other "unclear", produce banana) | 2.5 s | 4.0 s | 219 s |

**Earlier reference, same 80 bananas.** On 4 November, the selected setting
(`simple-json`, thinking off, label rubric) scored 72 / 80 valid, 31 / 80
correct and macro F1 0.33.

**Findings**

- **A is the best setting.**
  - Every answer was valid, and both non-bananas were rejected.
  - Ripeness accuracy was 15 points higher than the app's current setting.
  - It finished the 82 photos 29% sooner. The app's setting has a faster
    median, but a long tail: p95 is 30.6 s against 9.3 s, and there were 4
    invalid answers.
  - The app's setting sent 160 requests for 82 photos: about 78 first answers
    were invalid and needed the retry with the answer format. A needs exactly
    one request per photo.
- **The label rubric adds nothing when thinking is on.** C matches A overall;
  it only trades a few correct answers between classes.
- **With thinking off, the model is 3 times faster but much worse.**
  - Without the rubric, it never picks "ripe" and accepts the non-bananas as
    "unclear" bananas.
  - The rubric recovers most of the ripeness accuracy (B: 38 / 80), but still
    lets one non-banana through.
- **Turning and overripe stay weak in every setting.** At best, 6 of 20 turning
  and 9 of 20 overripe photos were correct. This is the model's limit, not the
  format's.
- **Limits of this test.**
  - The folder labels are the dataset authors' and have not been reviewed by a
    person.
  - There are only 2 non-banana photos.
  - Each setting was run once.

---

## Round 4: repeat check of the round 2 fix (9 November 2026)

**Change under test.** Fingerprint `288604c3`, on a freshly restarted model
server. This repeats round 2's checks on a fresh model server.

**Result**

| Run | Photos | Setting | Completed | Valid | Non-bananas rejected | Ripeness correct | Median | p95 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| The case that broke the `pattern` version | first 20 of the 82-photo set (all unripe) | `simple`, thinking off | 20 / 20 | 20 / 20 | (none in set) | 11 / 20 | 3.3 s | 4.4 s |
| Recommended setting | last 42 of the 82-photo set (20 ripe, 20 overripe, 2 non-bananas) | `simple`, thinking cap 512 | 42 / 42 | 42 / 42 | 2 / 2 | 23 / 40 (ripe 15, overripe 8) | 8.4 s | 9.2 s |

**Findings**

- The server returned no errors (no "peg-native", grammar or schema-conversion
  lines in the log), and there was no HTTP 500.
- The `pattern` version had failed on the same 20 photos at photo 5.
- The recommended setting repeats round 3 closely. Status and ripeness matched
  round 3's run A on 40 of the 42 photos, and the counts are the same as in
  round 3: ripe 15 / 20 and overripe 8 / 20, against 16 / 20 and 7 / 20.
- The wording of the answers differs between runs, even with the same seed.

**Verdict.** The review and the real-model checks both passed twice on
`288604c3`.

---

## Round 5: app scans switched to `simple`, thinking cap 512 (9 November 2026)

**Change.** Real app scans in `backend/app/services/inference.py` now use the
winning setting from round 3:

- the `simple` prompt;
- the status-consistent answer format;
- no tools;
- one retry if the answer is invalid;
- thinking on, with `MODEL_THINKING_BUDGET=512` and `MODEL_MAX_TOKENS=2048`.

The app looks up the stored guide itself for an assessed banana; before, it came
from the model's tool call. The experiment runner keeps `baseline` and `current`
comparable with a frozen copy of the old flow from commit `d506b48`.

**Checks.**

- Fingerprint `c7aa15cc`.
- Code review passed, with 2 small notes.
- All 4 real-model checks passed.

**Result 1: scans through the real API** (backend on port 8000, fresh database,
photos uploaded with `expected_produce=banana` as the phone sends it)

| Photo | Expected | Answer | Guide | HTTP |
| --- | --- | --- | --- | --- |
| Green_195 | unripe | assessed banana, turning | `banana-selection` v2 | 200 |
| Semi_ripe_18 | turning | assessed banana, ripe | v2 | 200 |
| Ripe_61 | ripe | assessed banana, ripe | v2 | 200 |
| Overripe_186 | overripe | assessed banana, ripe | v2 | 200 |
| china.jpg | unsupported | **unsupported**, no labels | none | 200 |
| flower.jpg | unsupported | **assessed banana, ripe** | v2 | 200 |
| flower.jpg again, without the hint (2 tries) | unsupported | **unsupported** both times | none | 200 |
| Any photo, with the model server unreachable | error | 503 "model unavailable", nothing stored | | 503 |

**What the requests contained.** Every scan made exactly one model request, with:

- the strict format `banana_assessment_strict`;
- no tools;
- thinking on, with a budget of 512;
- a 2048-token cap.

Scan time was 8.4 to 9.0 s.

**Result 2: the same code on photo sets**

| Run | Photos | Valid | Ripeness correct | Unripe / Turning / Ripe / Overripe | Macro F1 | Non-bananas rejected | Median | p95 | Total time |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `simple` 512, through the app's code | 82 | 82 / 82 | 45 / 80 (56%) | 18 / 4 / 15 / 8 | 0.54 | 2 / 2 | 7.6 s | 9.0 s | 610 s |
| Round 3, run A, for comparison | 82 | 82 / 82 | 46 / 80 (57.5%) | 17 / 6 / 16 / 7 | 0.56 | 2 / 2 | 8.1 s | 9.3 s | 641 s |
| `current` (frozen old flow) | 8 | 7 / 8 | 1 / 6 | | | 2 / 2 | 19.7 s | 49.4 s | 174 s |
| `baseline` (frozen pre-PR-8 flow) | 8 | 2 / 8 | 1 / 6 | | | 0 / 2 | 15.6 s | 24.9 s | 122 s |

**Findings**

- The app now gets the benchmarked behaviour. It answered 82 of 82 validly, and
  its accuracy is within 1 photo of round 3 run A.
- The old-flow comparisons still reproduce their earlier numbers.
- **Produce hint problem.** The phone always sends `expected_produce=banana`
  (`mobile/src/services.ts:441`), and the app added "Expected produce hint:
  banana." to the prompt.
  - With that hint, the model called the flower photo a ripe banana. It
    explained that "the prompt explicitly instructs to assess the banana
    produce photo".
  - Without the hint, the same flower was "unsupported" both times.
  - The benchmark never sends the hint, so the phone did worse than the
    benchmark on non-bananas.
- **Review notes**
  - A database error in the guide lookup was reported as a model failure (502)
    on the first answer, but as a raw error on the retry.
  - `eval_ripeness.py` still named the old prompt.

**Follow-up fixes**, not yet checked at this point:

1. The hint is no longer passed to the model. The API still accepts the field.
2. The guide lookup now runs once, after the model calls.
3. The prompt label is updated.

The code is in place, and 224 tests pass (fingerprint `4e6b9398`). The new
tests may be incomplete, and no review or real-model round has run on this
version. The next round must repeat
result 1 with the hint sent, and should show that the flower is rejected.

---

## Round 6: follow-up fixes for app scans (9 November 2026)

**Change under test.** Fingerprint `4e6b9398`: round 5's app scan change plus
the follow-up fixes.

- The produce hint is no longer sent to the model.
- The guide lookup runs once, after the model calls.
- The prompt label in `eval_ripeness.py` is updated.

**Review: PASS.**

- 224 tests passed, and both ruff commands passed.
- The mobile prettier step could not run, because `mobile/node_modules` is not
  installed. No mobile code changed.
- A database error in the guide lookup is raised as itself after 1 or 2 model
  calls. It is not reported as an invalid model answer.
- The frozen old flow in `eval_experiments.py` matches commit `d506b48` apart
  from the renames.
- An empty `MODEL_THINKING_BUDGET` is rejected. This was checked by hand; no
  test covers it.
- No blocker or major issues. 3 minor notes are kept for the end of the work.

**Result: scans through the real API** (fresh database, every photo uploaded
with `expected_produce=banana` as the phone sends it)

| Photo | Expected | Answer | Guide | HTTP | Time |
| --- | --- | --- | --- | --- | --- |
| Green_195 | unripe | assessed banana, turning | `banana-selection` v2 | 200 | 7.2 s |
| Semi_ripe_18 | turning | assessed banana, turning | v2 | 200 | 8.2 s |
| Ripe_61 | ripe | assessed banana, ripe | v2 | 200 | 8.1 s |
| Overripe_186 | overripe | assessed banana, ripe | v2 | 200 | 8.0 s |
| china.jpg | unsupported | **unsupported**, no labels | none | 200 | |
| flower.jpg | unsupported | **unsupported**, no labels ("a zucchini flower, not a banana") | none | 200 | |
| Ripe_61, with the model unreachable | error | 503 `MODEL_UNAVAILABLE`, nothing stored (6 rows before and after) | | 503 | |

**What the requests contained** (logging proxy, 6 requests for 6 scans):

- the strict format `banana_assessment_strict` in every request;
- no tools, and no "hint" or "expected produce" anywhere;
- user text exactly "Assess this banana produce photo.";
- thinking on, with a budget of 512, and a 2048-token cap;
- no retries were needed.

The scan history listed exactly these 6 scans.

**Findings**

- **The flower is now rejected with the phone's hint**, which fixes the round 5
  problem.
- Ripeness was right on 2 of the 4 bananas. Each stage was tried once, so this
  says nothing new about accuracy; round 5 measured 45 / 80 on the full set.

**Verdict.** Code review and all real-model checks passed on `4e6b9398`.

---

## Round 7: follow-up fixes for app scans, repeated from a clean start (9 November 2026)

**Change under test.** Fingerprint `4e6b9398`, the same as round 6. This repeats round 6 from a clean start: a new database, and a
freshly started backend and proxy.

**Review: PASS.**

- Every check was run again with caches off: 224 tests passed, and both ruff
  commands passed.
- The whole diff was re-read independently. The frozen old flow still matches
  `d506b48` apart from the renames.
- No blocker or major issues. The same 3 minor notes as in round 6.

**Result 1: scans through the real API** (fresh database, every photo uploaded
with `expected_produce=banana`)

| Photo | Expected | Answer | Guide | HTTP |
| --- | --- | --- | --- | --- |
| Green_195 | unripe | assessed banana, unripe | `banana-selection` v2 | 200 |
| Semi_ripe_18 | turning | assessed banana, unripe | v2 | 200 |
| Ripe_61 | ripe | assessed banana, turning | v2 | 200 |
| Overripe_186 | overripe | assessed banana, overripe | v2 | 200 |
| china.jpg | unsupported | **unsupported**, no labels | none | 200 |
| flower.jpg | unsupported | **unsupported**, no labels | none | 200 |
| Ripe_61, with the model unreachable | error | 503 `MODEL_UNAVAILABLE`, nothing stored (6 rows before and after) | | 503 |

All 6 requests had the strict format, no tools, no hint, the plain user text,
thinking with a budget of 512 and a 2048-token cap. No retries were needed.

**Result 2: one real scan from the Android phone** (Android phone,
RipeWise development build loaded through Metro)

- The app only scans from the live camera; it has no gallery option. No banana
  was available, so the camera scanned the desk (a Mac mini).
- The request came from the phone over Wi-Fi: the backend log shows
  `192.168.0.41 - "POST /api/v1/scans" 200`.
- It made 1 model request, with the same properties as above.
- The app showed "No supported banana found" ("The image shows a Mac mini, not
  a banana"). History in the app listed 7 records, with this scan first, and
  the database also had 7.
- The app log shows no crashes and no errors.
- An assessed banana was not scanned from the phone; result 1 covers that path
  through the same backend code.

**Findings**

- **The ripeness labels change from run to run.** The same 4 photos got 2 of 4
  right in round 6 and 2 of 4 in round 7, but with different labels. The model's
  answers vary between server runs even with the same seed. The 82-photo runs
  (45 and 46 / 80) remain the accuracy measure.
- Non-bananas were rejected in every case: china, flower and the desk.

**Verdict.** Code review and all checks passed again on `4e6b9398`.

---

## Round 8: real banana scans from the phone (9 November 2026)

**Change under test.** The app scan code from round 7 (now commit `4985c62`),
unchanged. A real banana was held in front of the Android phone's camera and
scanned through the app, against the backend on the laptop.

| Scan | Answer | Visible condition | Model time |
| --- | --- | --- | --- |
| 1 | assessed banana, ripe | minor defects | 12.2 s |
| 2 | assessed banana, turning | minor defects | 10.6 s |
| 3 | assessed banana, ripe | major defects | 11.2 s |
| 4 | assessed banana, turning | minor defects | 10.7 s |
| 5 | assessed banana, unripe | minor defects | not kept |

**What the requests contained.** Each scan made exactly 1 model request, with no
retries: the strict format, no tools, no hint, the plain user text, thinking
capped at 512 and a 2048-token cap. Scans 1 to 4 had the `banana-selection` v2
guide attached; scan 5 was deleted before this could be checked.

**Findings**

- Every scan of a real banana was valid and recognised as a banana.
- The ripeness label varied for the same banana: ripe twice, turning twice,
  unripe once. The banana was mostly yellow with green at the tip and stalk,
  which sits between turning and ripe. This matches the model's known weakness
  on the turning stage (round 3).
- One answer said "the texture appears soft but not mushy", which a photo cannot
  show. The prompt asks for visible appearance only, but this small model
  sometimes goes beyond it.
- Scan 5's time was not kept, because that scan was deleted in a later test.

---

## Round 9: small ripeness classifier, first run (17 November 2026)

**Change under test.** A separate image classifier that picks only the ripeness
stage, trained on BananaImageBD photos. Code in `experiments/classifier/`, not
yet committed. It does not change the app.

**Data split.** One fixed split for all training work:

| Part | Photos | Notes |
| --- | --- | --- |
| Test | 80 | The same 80 held-out photos as rounds 3 to 8 (20 per stage) |
| Validation | 58 | Used to choose settings |
| Training | 652 | |
| Excluded | 30 | Near copies of test photos (image-similarity check); never used |

The augmented folder of the dataset is not used, because it contains altered
copies of the test photos.

**Result, validation (58 photos), used to choose**

| Setting | Validation correct |
| --- | --- |
| Colour histogram + logistic regression | 56 / 58 |
| MobileNetV3-Large | 56 / 58 |
| EfficientNet-B0 | 54 / 58 |
| MobileNetV3-Large, ordinal label smoothing | 55 / 58 |
| **MobileNetV3-Small (chosen)** | **57 / 58** |

**Result, test (80 photos), chosen setting run once**

| Model | Ripeness correct | Unripe / Turning / Ripe / Overripe | Macro F1 | Size | CPU time, 1 thread |
| --- | --- | --- | --- | --- | --- |
| Qwen3.5-0.8B, `simple`, thinking cap 512 (round 3) | 46 / 80 (57.5%) | 17 / 6 / 16 / 7 | 0.56 | 533 MB + 207 MB | about 8 s |
| **MobileNetV3-Small** | **69 / 80 (86.3%)** | 19 / 13 / 17 / 20 | 0.86 | 1.5 M parameters, 6.1 MB ONNX | 4.3 ms (ONNX Runtime) |
| Colour histogram + logistic regression | 79 / 80 (98.8%) | 20 / 20 / 19 / 20 | | | |

The ONNX file gives the same answers as the training checkpoint on all 80 photos.
Five-fold cross-validation on training plus validation (710 photos): 94.65% for
both the classifier and the colour histogram.

Confusion for MobileNetV3-Small (rows are dataset labels):

| Label | Unripe | Turning | Ripe | Overripe |
| --- | --- | --- | --- | --- |
| unripe | 19 | 1 | 0 | 0 |
| turning | 0 | 13 | 6 | 1 |
| ripe | 0 | 2 | 17 | 1 |
| overripe | 0 | 0 | 0 | 20 |

**Robustness, same 80 test photos, altered**

| Change | Correct |
| --- | --- |
| None | 69 / 80 |
| Darker (x0.65) | 67 / 80 |
| Brighter (x1.35) | 68 / 80 |
| Centre crop 70% | 73 / 80 |
| Shrunk to 70% on a random plain background | **37 / 80** |

**Findings**

- The classifier clears the 80% target on the test photos, at about 1/100 of the
  model's size and far faster.
- A plain colour histogram scores even higher (79 / 80). This suggests the test
  photos are easy and similar to the training photos (same bananas or sessions),
  so neither number is a real-world accuracy.
- Accuracy falls to 37 / 80 when the background changes. Real phone photos have
  varied backgrounds, so this is the main weakness.
- Remaining mistakes are mostly turning read as ripe.
- **Limits of this test.** Folder labels are unreviewed; the near-copy check does
  not catch the same banana photographed from another angle; no real phone photo
  was tested.

---

## Round 10: classifier trained for new backgrounds (17 November 2026)

**Change under test.** The round 9 classifier was weak when the background
changed. Training now pastes the banana photo, shrunk, onto random backgrounds.
Code in `experiments/classifier/`, not yet committed.

**Harder test versions.** Fixed, seeded copies of the same photos (validation
and test), saved outside the repository with a manifest:

| Version | What changes | Test photos |
| --- | --- | --- |
| Clean | nothing | 80 |
| Background | photo shrunk to 50-80% on brown, beige, yellow, white, dark grey, wood-stripe or noise backgrounds (2 copies) | 160 |
| White balance | warm and cool colour cast (indoor light) | 160 |
| Blur | blur plus JPEG quality 50 | 80 |

**Result, validation (58 photos per version), used to choose**

| Setting | Clean | Background | White balance | Blur | Mean |
| --- | --- | --- | --- | --- | --- |
| Colour histogram + logistic regression | 0.95 | 0.32 | 0.42 | 0.95 | 0.66 |
| MobileNetV3-Small, no background training | 0.98 | 0.75 | 0.76 | 0.98 | 0.87 |
| MobileNetV3-Small, background training | 0.98 | 0.96 | 0.83 | 0.95 | 0.93 |
| **MobileNetV3-Large, background training, 224 px (chosen)** | 0.97 | 0.94 | 0.95 | 0.95 | 0.95 |
| MobileNetV3-Large, background training, 288 px | 0.98 | 0.96 | 0.96 | 0.93 | 0.96 |

Over three training seeds the 224 px and 288 px settings tie (mean 0.940 and
0.944), so the cheaper 224 px one was chosen, with the seed that scored best on
validation (seed 0).

**Result, test**

| Model | Clean / 80 | Background / 160 | White balance / 160 | Blur / 80 |
| --- | --- | --- | --- | --- |
| Qwen3.5-0.8B (round 3) | 46 (57.5%) | not run | not run | not run |
| Round 9 classifier (no background training) | 69 (86.3%) | 106 (66.3%) | 119 (74.4%) | 71 (88.8%) |
| Colour histogram + logistic regression | 75 (93.8%) | 42 (26.3%) | 65 (40.6%) | 75 (93.8%) |
| **MobileNetV3-Large, background training, seed 0** | **73 (91.3%)** | **144 (90.0%)** | **145 (90.6%)** | **74 (92.5%)** |
| Same setting, seed 1 | 76 (95.0%) | 145 (90.6%) | 149 (93.1%) | 73 (91.3%) |
| Same setting, seed 2 | 76 (95.0%) | 149 (93.1%) | 146 (91.3%) | 73 (91.3%) |

Seeds 1 and 2 are shown for spread only; they were not chosen, because the
choice is made on validation. Seed 0 per stage, clean: unripe 19, turning 16,
ripe 18, overripe 20 (of 20). Remaining mistakes are turning against ripe.

Size and speed: 4.2 M parameters, 16.8 MB as ONNX, 6.4 ms per photo on one CPU
thread (ONNX Runtime). The ONNX file gives the same answers on every version.

**Findings**

- **The chosen model is above 90% on the clean photos and on every harder
  version.**
- The colour histogram looks good on clean photos but collapses when the
  background or light changes (26% and 41%), as expected from measuring the
  whole photo.
- **Limits of this test.** The training backgrounds come from the same family as
  the background test, so that version is not fully new to the model. Some
  similar photos of the same bananas may remain across training and test.
  No real phone photo was tested.

---

## Round 11: Qwen3.5-0.8B with four tensors retrained (17 November 2026)

**Idea.** A published edit raised the model's maths scores by changing only two
tensors. Here the same idea is applied to banana ripeness: find the tensors that
matter most for ripeness and retrain only those, so the model keeps exactly the
same size and layout. Code in `experiments/qwen_tune/`, not yet committed.

**How**

- Tensor ranking: gradient size for the ripeness answer on 80 training photos.
  Top of the list: language layer 0 `linear_attn.out_proj`, the vision patch
  embedding, layer 23 `mlp.down_proj`, layer 7 `self_attn.o_proj`, layer 14
  `mlp.down_proj`. The vision-to-language projector did not rank.
- Retrained only the 4 language tensors in layers 0, 7, 14 and 23 (11.4 M
  numbers, changed by 0.5-0.7% on average), on 120 training photos, with the
  loss on the ripeness word only. Vision tensors are unchanged, so the existing
  vision file is reused.
- Chosen on validation (58 photos, thinking off, answer start forced): base
  37 / 58; after epoch 1, 45; epoch 2, 51 (chosen); epoch 3, 51; epoch 4, 47.
- Test: merged, converted to GGUF with llama.cpp `9a532ae`, quantised to Q4_K_M,
  served by `llama-server`, run once through the experiment runner (`simple`).

**Result, 80 test bananas plus 2 non-bananas**

| Model | Thinking | Valid | Ripeness correct | Unripe / Turning / Ripe / Overripe | Macro F1 | Non-bananas rejected | Median | p95 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Original (round 3) | cap 512 | 82 / 82 | 46 / 80 (57.5%) | 17 / 6 / 16 / 7 | 0.56 | 2 / 2 | 8.1 s | 9.3 s |
| **Four tensors retrained** | **cap 512** | **82 / 82** | **56 / 80 (70.0%)** | 16 / 11 / 14 / 15 | 0.72 | 2 / 2 | 7.4 s | 8.1 s |
| Original (round 3) | off | 82 / 82 | 19 / 80 (23.8%) | 11 / 7 / 0 / 1 | 0.21 | 0 / 2 | 3.1 s | 5.2 s |
| Four tensors retrained | off | 82 / 82 | 33 / 80 (41.3%) | 0 / 12 / 17 / 4 | 0.44 | 2 / 2 | 2.3 s | 3.6 s |

**Findings**

- Changing 4 tensors, with no change in model size, adds 10 correct photos with
  thinking on. Turning (6 to 11) and overripe (7 to 15) improve most.
- With thinking off, the model answered "unclear" or "unsupported" for 18 green
  and 15 overripe bananas, so they got no ripeness at all. Of the 47 it did
  assess, 33 were right. Training never touched the status field, so the model
  still doubts that very green or very dark bananas are bananas.
- The validation score was optimistic, because it forced the answer to
  "assessed".
- **Limits of this test.** The original model was not run through the same
  conversion path, so the comparison mixes in a different Q4 export (the round 3
  file). Only 2 non-banana photos.

---

## Round 12: find the banana, then measure its colour (17 November 2026)

**Idea.** Ripeness is mostly how much of the peel is green, yellow or spotted. An
earlier colour count failed because it measured the whole photo, table
included. So this round first finds the banana, then measures only inside it.
Code in `experiments/classifier/`, not yet committed.

**How**

- **Banana outline.** The dataset has no outlines, so a large COCO-trained
  Mask R-CNN (COCO includes "banana") drew them on this computer only. It
  missed 106 of 790 photos (13%; 90 of them overripe, almost black), which got a
  simple border-colour outline instead. Spot check: 20 / 20 Mask R-CNN outlines
  right; about 17 of 21 fallback outlines clean, 4 include shadow.
- **Phone-sized outline model** trained on those outlines (LR-ASPP
  MobileNetV3-Large): overlap with the reference outlines 0.958 on validation
  photos, 0.952 on photos with new backgrounds; 3.2 M parameters, 13 MB, 11 ms.
- **Measurements inside the outline:** green, yellow and brown fractions, spot
  count and area, mean colour (Lab). Then a depth-4 decision tree, a logistic
  regression, and the round 10 classifier given the photo with the background
  greyed out.
- **New test version, "new background":** the banana pasted on crops of 13 real
  non-banana photos never used in training.

**Result, test** (chosen on validation)

| Model | Clean / 80 | Background / 160 | New background / 160 | White balance / 160 | Blur / 80 |
| --- | --- | --- | --- | --- | --- |
| Colour histogram, whole photo | 75 | 42 | 50 | 65 | 75 |
| Round 9 classifier | 69 | 106 | 88 | 119 | 71 |
| Round 10 classifier (seed 0) | 73 | 144 | 137 (85.6%) | 145 | 74 |
| **Round 10 setting, average of 3 seeds (decided before testing)** | **77 (96.3%)** | **147 (91.9%)** | **144 (90.0%)** | **148 (92.5%)** | **76 (95.0%)** |
| Outline + measurements, decision tree | 76 | 152 | 150 | 105 (65.6%) | 78 |
| Outline + measurements, logistic regression | 76 | 154 | 153 (95.6%) | 110 (68.8%) | 76 |
| Classifier on the greyed-background photo | 75 | 138 | 138 | 118 | 75 |

**Findings**

- **Measuring inside the banana works.** It is the best of all models on new
  backgrounds (153 / 160) and as good as the classifier on clean photos.
- **It fails under warm or cool light** (105 to 110 / 160): fixed colour
  thresholds move when the light colour changes. A white-balance correction is
  needed before measuring.
- The tree uses the mean colour inside the banana (Lab a and L), not the spot
  count or the green / yellow fractions, which were measured but added nothing
  on this dataset.
- The average of 3 classifier seeds is above 90% on every version and 96% on
  clean photos, but it is 3 models (about 50 MB). The single seed-0 model is
  85.6% on new backgrounds.
- Outline model plus tree: about 13 MB in total.

---

## Round 13: light correction for the measurements, one smaller classifier (17 November 2026)

**Changes under test**

1. **Measurements with light correction.** Before finding the banana and
   measuring it, the whole photo is colour-corrected with shades-of-gray
   (p = 6), which removes most of a warm or cool colour cast. Then the same
   outline model, measurements and a logistic regression (C = 10).
2. **One classifier instead of three.** A single MobileNetV3-Large trained to
   copy the average of the 3 round 10 classifiers, with background and
   white-balance (colour temperature) changes added in training.
3. **Combination** of 1 and 2: equal average of their probabilities.

All choices were made on validation; each candidate was tested once. Per-photo
test predictions are saved. Code in `experiments/classifier/`, not yet committed.

**Result, test**

| Model | Clean / 80 | Background / 160 | New background / 160 | White balance / 160 | Blur / 80 | Size | Time per photo |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Qwen3.5-0.8B (round 3) | 46 (57.5%) | | | | | about 740 MB | about 8 s |
| Round 12: measurements, no light correction | 76 | 154 | 153 | 110 (68.8%) | 76 | about 13 MB | |
| Round 12: average of 3 classifiers | 77 | 147 | 144 | 148 | 76 | about 50 MB | |
| Single classifier trained from the average | 76 (95.0%) | 149 (93.1%) | 142 (88.8%) | 150 (93.8%) | 77 (96.3%) | 16.8 MB | 6 ms |
| **Measurements with light correction** | **76 (95.0%)** | **149 (93.1%)** | **148 (92.5%)** | **152 (95.0%)** | **75 (93.8%)** | **12.9 MB** | **about 20 ms** |
| Combination of the two | 76 (95.0%) | 151 (94.4%) | 149 (93.1%) | 151 (94.4%) | 76 (95.0%) | about 30 MB | about 27 ms |

**Findings**

- **The light correction fixes the measurement method's weak spot:** white
  balance goes from 110 to 152 / 160. It is now at 95% on clean photos and at or
  above 92.5% on every harder version, in about 13 MB.
- The combination is slightly better again, but twice the size.
- The single classifier is close but drops to 88.8% on new backgrounds, mostly
  calling ripe bananas turning.
- Remaining mistakes in all models are mainly ripe against turning.
- The logistic regression relies mostly on the banana's mean brightness and
  red-green colour (Lab L and a), not on spot count or green / yellow fractions.
- **Limits of this test.** All test versions are made from the same 80 dataset
  photos; no real phone photo was tested.

---

## Round 14: checks of the light-corrected measurement method (17 November 2026)

**What was checked.** The round 13 candidate (light correction, banana outline,
colour measurements, logistic regression), without any further tuning. Code,
a numpy reference version and a README are in `experiments/classifier/`, not
yet committed.

**Five-fold cross-validation of the whole method** on training plus validation
(710 photos, near-copies kept in the same fold, outline model and regression
retrained in each fold)

| Version | Mean | Range over folds |
| --- | --- | --- |
| Clean | 93.8% | 91.5 to 97.9% |
| Background | 91.9% | 89.1 to 95.4% |
| New real-photo background | 88.2% | 84.9 to 93.3% |
| Second real-photo background | 88.4% | 84.2 to 93.7% |
| White balance | 93.7% | 91.2 to 97.9% |
| Blur | 93.0% | 90.8 to 96.5% |

The commonest mistake is ripe read as turning (22 of 166 ripe photos).

**Test, new versions**

| Version (test) | Measurement method | Combination with classifier | Classifier alone (round 10) |
| --- | --- | --- | --- |
| Second real-photo background / 160 | 147 (91.9%) | 149 (93.1%) | 143 (89.4%) |
| Banana small in the frame (20-40%) / 80 | 43 (53.8%) | 45 (56.3%) | 30 (37.5%) |
| Banana cut by the border / 80 | 68 (85.0%) | 73 (91.3%) | 74 (92.5%) |
| Two bananas of different stages / 80 | 35 left, 38 right, 7 neither | 37 match | 38 match |

**Reference version.** `ripeness_ref.py` uses only numpy and the outline ONNX
file. It gives the same label as the full method on all 80 test photos, with the
same probabilities and measurements, in about 0.1 s per photo in plain Python.

**Findings**

- The round 13 test numbers sit at the top of the cross-validation range. A
  fairer expectation is about 94% on clean photos and about 88% when the
  background is a real scene.
- **A banana small in the frame is a real weakness** (54%) for every model. The
  outline model was trained on photos where the banana fills most of the frame.
- With two bananas, the method measures the larger one only.

---

## Round 15: attempt to fix bananas small in the frame (17 November 2026)

**Change tried.** A new outline model trained with the banana pasted at 15 to
100% of the frame, off-centre, sometimes with a second banana; and a second
outline pass on a crop around the banana before measuring. Chosen on
validation only (a separate small-frame validation set, different seed).

**Result, validation**

| Variant | Clean / 58 | Background / 116 | New background / 116 | Second real background / 116 | White balance / 116 | Blur / 58 | Small / 58 | Cut / 58 | Mean |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **A: round 13 method (kept)** | 54 | 109 | 109 | 112 | 110 | 53 | 39 | 50 | 0.897 |
| B: new outline model + crop | 53 | 101 | 100 | 106 | 108 | 53 | 40 | 50 | 0.870 |
| C: new outline model, no crop | 55 | 104 | 99 | 106 | 110 | 52 | 40 | 46 | 0.867 |

**Findings**

- The new variants gain one small-frame photo and lose 8 to 10 photos on
  background versions, so the round 13 method stays. No test run was made for
  B or C.
- Both outline models do find the small banana; the problem is measuring a
  banana of only a few hundred pixels. In the app this is best handled by asking
  the user to fill the frame, or by checking the banana's size in the photo and
  answering "unclear" when it is too small.
- The banana work ends here. Kept method: light correction, outline model,
  colour measurements, logistic regression (12.9 MB). Reference code
  `experiments/classifier/ripeness_ref.py` matches the full method on 80 / 80
  test photos.

---

## Round 16: Qwen3.5-0.8B with four tensors retrained for status and ripeness (17 November 2026)

**Change under test.** Same four language tensors as round 11 (layers 0, 7, 14
and 23), but the training answer now also teaches the status and produce, with
examples that must not be assessed:

- every epoch: all 652 training bananas, 186 apple crops from another dataset
  (answer "unsupported") and 93 darkened or blurred training bananas (answer
  "unclear");
- 2 epochs, 465 optimiser steps, learning rate 1e-5; the model size and layout
  do not change, and the vision file is the deployed one.

**Like-for-like baseline.** The untuned model was converted and quantised the
same way. It scores lower than the deployed round 3 file (46 / 80), so the
deployed file and a fresh conversion are not interchangeable; this round
compares against the fresh conversion.

**Validation** (strict-format decisions)

| Model | Bananas correct / 58 | Apples answered unsupported / 30 | Dark photos not assessed / 20 |
| --- | --- | --- | --- |
| Untuned | 35 | 2 | 20 |
| Retrained (chosen checkpoint) | 53 | 30 | 20 |

The untuned model called 28 of 30 apples an assessed banana. Validation moved
between 43 and 53 across checkpoints, so the choice has some noise.

**Result, test** (Q4_K_M GGUF, `llama-server`, experiment runner `simple`, 80
bananas plus 2 non-bananas)

| Model | Thinking | Valid | Ripeness correct | Unripe / Turning / Ripe / Overripe | Macro F1 | Non-bananas rejected | Median | p95 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Deployed file (round 3) | cap 512 | 82 / 82 | 46 (57.5%) | 17 / 6 / 16 / 7 | 0.56 | 2 / 2 | 8.1 s | 9.3 s |
| Untuned, fresh conversion | off | 82 / 82 | 14 (17.5%) | 4 / 0 / 10 / 0 | 0.17 | 2 / 2 | | |
| Untuned, fresh conversion | cap 512 | 82 / 82 | 34 (42.5%) | 14 / 4 / 7 / 9 | 0.41 | 2 / 2 | | |
| Round 11 (ripeness only) | cap 512 | 82 / 82 | 56 (70.0%) | 16 / 11 / 14 / 15 | 0.72 | 2 / 2 | 7.4 s | 8.1 s |
| **Retrained with status** | **off** | **82 / 82** | **72 (90.0%)** | **19 / 13 / 20 / 20** | **0.90** | **2 / 2** | **2.1 s** | **7.3 s** |
| Retrained with status | cap 512 | 82 / 82 | 59 (73.8%) | 18 / 17 / 8 / 16 | 0.73 | 2 / 2 | 5.3 s | 13.4 s |

(Untuned timings are left out: those runs shared the machine with training.)

**Findings**

- **The same 0.8B model reaches 72 / 80 (90%) on the held-out bananas** after
  changing 4 of its tensors, with thinking off. That is 26 more than the
  deployed setting, and scans are about 4 times faster (median 2.1 s).
- Thinking now hurts: with thinking on, it scores 59 / 80 and is slower.
- The phone would need only the new language-model file
  (`B1_status-Q4_K_M.gguf`, same size as today's); the vision file is unchanged.
- **Limits of this test.** All test photos come from the same dataset as
  training. Only 2 non-banana test photos. The harder test versions used for the
  classifier have not yet been run on this model. No real phone photo.

---

## Round 17: apple and tomato ripeness classifiers, first run (17 November 2026)

**Data.** Single fruits cut out of two open datasets, split by source photo (and
capture session), so crops of one photo never span training and test. Code in
`experiments/produce/`, not yet committed.

| Produce | Dataset | Stages | Train / val / test crops |
| --- | --- | --- | --- |
| Apple | Multi-Stage Pixel-Level Annotated Apple Dataset (Mendeley `gfcmdbvw65` v4), orchard photos | immature / semi-mature / mature | 1353 / 304 / 304 |
| Tomato | OpenField-BD (Zenodo `20176021`, CC BY 4.0), field photos | green / half-ripe / fully ripe | 1940 / 416 / 418 |

The apple dataset's own brightness and noise copies were left out. Its licence
is unclear (the dataset page says CC BY 4.0, the article CC BY-NC 4.0).

**Model.** MobileNetV3-Large, ImageNet start, 15 epochs, class-balanced loss,
label smoothing 0.1, no colour-changing augmentation. Chosen on validation;
test run once.

**Result**

| Produce | Model | Validation | **Test** | Per stage, test | Macro F1, test |
| --- | --- | --- | --- | --- | --- |
| Apple | 224 px | 90.5% | **91.8% (279 / 304)** | immature 132 / 138, semi-mature 52 / 62, mature 95 / 104 | 0.90 |
| Tomato | 224 px | 83.7% | not run | | |
| Tomato | 288 px (chosen) | 84.9% | **81.3% (340 / 418)** | green 187 / 216, half-ripe 98 / 138, fully ripe 55 / 64 | 0.81 |

Size: 4.2 M parameters, 16.8 MB as ONNX, 7 to 10 ms on one CPU thread; the ONNX
files give the same test answers.

**Label check (training crops only, 5-fold).** Crops the model confidently
disagrees with: apple 21 of 1353 (1.6%), tomato 50 of 1940 (2.6%), mostly
neighbouring stages (green / half-ripe, half-ripe / fully ripe). Many tomato
errors are low-confidence neighbouring-stage cases, which matches the
inconsistent green / half-ripe labelling seen in the sample sheets.

**Findings**

- **Apple passes 90%** on its held-out test.
- **Tomato does not (81%).** Half-ripe is the hard stage.
- Single seed, 15 epochs; numbers can move by a couple of points between runs.

---

## Round 18: tomato by measuring the fruit's colour (18 November 2026)

**Change under test.** The banana measuring method applied to tomato crops: an
outline of the central tomato (GrabCut seeded at the crop centre), optional
shades-of-gray light correction, then colour measurements inside the outline
(Lab / HSV statistics, a 12-bin hue histogram, green / yellow-orange / red
fractions with boundaries fitted on training crops, centre against rim colour).
Then a logistic regression or a depth-4 tree, and a combination with the round 17
classifier (equal weight, chosen on validation). Code in
`experiments/tomato_measure/`, not yet committed.

Outline check: about 30 of 40 sample outlines good; about 10 cut or merged with a
leaf or a neighbouring tomato.

**Result, tomato test (418 crops)**

| Model | Correct | Green / Half-ripe / Fully ripe |
| --- | --- | --- |
| Classifier (round 17) | 340 (81.3%) | 187 / 98 / 55 |
| Measurements, logistic regression | 338 (80.9%) | 182 / 100 / 56 |
| Measurements, tree | 338 (80.9%) | |
| **Classifier + measurements (chosen on validation)** | **353 (84.4%)** | 194 / 103 / 56 |

Confusion for the combination (rows are labels: green, half-ripe, fully ripe):
[194, 22, 0], [24, 103, 11], [0, 8, 56].

Other variants were also scored on test during exploration (between 82.3% and
84.9%); they were not chosen, and the reported number was fixed on validation
first. Because test was looked at several times, the tomato test set is now
less independent than before.

**Findings**

- Measuring colour gives the same accuracy as the classifier, and combining the
  two adds about 3 points (84.4%), still below 90%.
- Only 28 of about 79 errors are shared by all three models, mostly green read
  as half-ripe: the green and half-ripe labels overlap in colour.
- The tree's first split is the yellow-orange fraction.

---

## Round 19: robustness of the retrained Qwen3.5-0.8B (18 November 2026)

**Model under test.** The round 16 model (4 tensors retrained with status), as
Q4_K_M GGUF with the deployed vision file, thinking off, through the experiment
runner. Each set run once, no changes to the model.

**Harder versions of the 80 test bananas** (the same files the classifier track
used)

| Version | Ripeness correct | Not assessed |
| --- | --- | --- |
| Clean | 72 / 80 (90.0%) | 0 |
| Background | 141 / 160 (88.1%) | 0 |
| New real-photo background | 138 / 160 (86.3%) | 2 |
| Second real-photo background | 132 / 160 (82.5%) | 1 |
| White balance | 146 / 160 (91.3%) | 0 |
| Blur | 72 / 80 (90.0%) | 0 |
| Banana small in the frame | 44 / 80 (55.0%) | 14 |
| Banana cut by the border | 63 / 80 (78.8%) | 5 |
| Two bananas of different stages | left 51, right 14, other 15 | 0 |

**Photos that must not be assessed** (never used in training)

| Set | Answered correctly |
| --- | --- |
| Tomato test crops, 60 | 60 unsupported |
| Apple test crops, 60 | 59 unsupported, 1 assessed as banana |
| Darkened test bananas, 20 | 20 unclear |

**Slowest answers.** The 5 slowest thinking-off answers (7.3 to 8.1 s) were 223
to 244 tokens and ended normally; they ran at about 30 tokens/s while the
machine was busy with training, against about 105 tokens/s for the fastest. No
token cap is needed: answers end by 293 tokens.

**A short retraining with framing, background and colour-cast changes** was
tried and not kept: clean fell from 72 to 66, cut frames from 63 to 46 and the
second real background from 132 to 124, while small frames rose from 44 to 52.

**Findings**

- The retrained 0.8B model stays above 80% on every background, light and blur
  version, and rejects tomatoes, apples and dark photos.
- Like the classifier, it struggles when the banana is small in the frame.
- The main ripeness mistake is turning read as ripe.

---

## Round 20: tomato classifier with tighter crops and longer training (18 November 2026)

**Changes.** Crops tight around the tomato (4% margin), optionally with the area
outside the annotated box set to grey; 30 epochs with a cosine schedule; soft
labels on neighbouring stages plus an expected-stage term; mild background paste
and colour cast. Final candidate declared in advance: the average of 3 seeds of
the setting best on validation. Code in `experiments/produce/`, not yet
committed.

**Validation (416 crops)**

| Setting | Accuracy | Macro F1 |
| --- | --- | --- |
| 10% crops, 224 px | 85.3% | 0.84 |
| Tight crops, 224 px | 84.4% | 0.83 |
| Tight + grey outside, 224 px | 85.8% | 0.83 |
| Tight + grey outside, 288 px, seed 0 | 86.8% | 0.86 |
| Same, seed 1 / seed 2 | 86.5% / 84.9% | |
| **Same, average of 3 seeds** | **87.7%** | 0.87 |

The crop types differ by less than the seeds do.

**Test (418 crops), run once**

| Candidate | Correct | Green / Half-ripe / Fully ripe | Macro F1 |
| --- | --- | --- | --- |
| Round 17 classifier | 340 (81.3%) | 187 / 98 / 55 | 0.81 |
| Round 18 classifier + measurements | 353 (84.4%) | 194 / 103 / 56 | |
| **Average of 3 seeds (declared in advance)** | **349 (83.5%)** | 196 / 103 / 50 | 0.82 |
| Single best seed on validation | 337 (80.6%) | 188 / 100 / 49 | 0.79 |

All errors are between neighbouring stages. One model is 16.8 MB (11 ms on one
CPU thread at 288 px); the 3-seed average is 50 MB.

**Findings.** Longer training and tighter crops add little. The 3-seed average
is about 2 points better than one model, still below 90%, consistent with the
label overlap between neighbouring stages.

---

## Round 21: tomato, larger teacher models and final combinations (18 November 2026)

**Changes.** Two larger models were trained on this computer as teachers
(DINOv2-small and ConvNeXt-Tiny). 50 of 1940 training crops that the label
check strongly contradicted were dropped from training only; validation and
test labels are unchanged. A phone-sized MobileNetV3-Large learned from the
average of the two teachers. All combination weights were fixed on validation
before a single test run. Code in `experiments/tomato_distill/`, not yet
committed.

**Validation (416):** DINOv2-small 86.5%, ConvNeXt-Tiny 86.3%, their average
87.0%; student 85.8% (224 px, chosen).

**Test (418), run once per candidate**

| Candidate | Correct | Green / Half-ripe / Fully ripe | Size |
| --- | --- | --- | --- |
| Round 17 classifier | 340 (81.3%) | 187 / 98 / 55 | 16.8 MB |
| **Student learned from the two teachers** | **350 (83.7%)** | 190 / 108 / 52 | **16.8 MB, 7 ms** |
| Student + colour measurements | 354 (84.7%) | 192 / 109 / 53 | 16.8 MB + outline step |
| Student + 3-seed classifier + colour measurements | 355 (84.9%) | 197 / 106 / 52 | about 67 MB |
| Two-teacher average (reference, not phone-sized) | 352 (84.2%) | | |

**Same answers counted with two stages** (for information only; the models were
trained and chosen for three stages):

| Candidate | Green or half-ripe against fully ripe | Green against half-ripe or fully ripe |
| --- | --- | --- |
| Student | 396 / 418 (94.7%) | 372 / 418 (89.0%) |
| Student + colour measurements | 399 / 418 (95.5%) | 373 / 418 (89.2%) |

**Findings**

- Every tomato method lands between 83.5% and 85% on the three stages. Bigger
  teachers, cleaner training labels and combinations add only 1 to 3 points,
  inside the test set's spread of about 3.5 points.
- The limit is the green / half-ripe boundary in the labels, as the label check
  and the sample sheets showed. Telling "ready to eat" (fully ripe) apart from
  the rest is about 95% accurate.
- The tomato work stops here. Reaching 90% on three stages would need a reviewed
  and consistent label rule for half-ripe, or more consistently labelled data.

---

## Round 22: apple classifier, longer training and robustness (18 November 2026)

**Changes.** The tomato round 20 recipe applied to apple: 30 epochs with a
cosine schedule, soft labels on neighbouring stages, background paste (orchard
patches cut from apple training photos only) and mild colour cast. Final
candidate declared in advance: average of 3 seeds. Harder test versions, made
once with a fixed seed: warm and cool colour cast, blur plus JPEG quality 50,
and the apple shrunk and pasted on other orchard patches (from a pool never used
in training).

**Validation (304):** round 17 recipe 90.5%; new recipe 93.4% (seed 0), 92.8%,
92.8%; 3-seed average 93.4%.

**Test (304 crops), run once**

| Version | Round 17 single model | New, single best seed | **New, 3-seed average** |
| --- | --- | --- | --- |
| Clean | 279 (91.8%) | 283 (93.1%) | **289 (95.1%)** |
| Warm cast | not run | 276 (90.8%) | 280 (92.1%) |
| Cool cast | not run | 271 (89.1%) | 279 (91.8%) |
| Blur + JPEG | not run | 277 (91.1%) | 285 (93.8%) |
| Pasted on new background | not run | 279 (91.8%) | 285 (93.8%) |

Per stage, 3-seed average, clean: immature 133 / 138, semi-mature 54 / 62,
mature 102 / 104.

Size: one model 4.2 M parameters, 16.8 MB, 7 ms on one CPU thread; the 3-seed
average 50 MB, 22 ms. The ONNX files give the same answers.

**Findings**

- **Apple is above 90% on clean photos and on every harder version**, with a
  single phone-sized model, and above 95% clean with the 3-seed average.
- Remaining mistakes are semi-mature against its neighbours.
- **Limits of this test.** Orchard photos only (fruit on the tree), and the
  apple dataset's licence is unclear.

---

## Round 23: Qwen3.5-0.8B with three more tensors, including vision (18 November 2026)

**Change tried.** Starting from the round 16 model: the original 4 tensors at a
lower learning rate (3e-6) plus 3 new tensors at 1e-5 (layer 23
`mlp.up_proj`, the vision patch embedding and the first vision block's attention
output), 1 epoch of the same data, with mild background paste. The
checkpoint was chosen on validation and rejected if below round 16 on clean
validation. Adoption rule set before testing: clean test at least 72 and no
version more than 3 points below round 16.

**Result, test, thinking off**

| Version | Round 16 model | New model |
| --- | --- | --- |
| Clean / 80 | 72 | 68 |
| Background / 160 | 141 | 142 |
| New real-photo background / 160 | 138 | 139 |
| Second real-photo background / 160 | 132 | 129 |
| White balance / 160 | 146 | 122 |
| Blur / 80 | 72 | 67 |
| Tomato crops rejected / 60 | 60 | 60 |
| Apple crops rejected / 60 | 59 | 57 |
| Dark photos unclear / 20 | 20 | 20 |

**Finding.** Not adopted. Changing the early vision weights moved the model's
colour sense: under a colour cast, 24 ripe bananas became "turning". The round
16 model stays: `B1_status-Q4_K_M.gguf` with the deployed vision file, thinking
off. The Qwen work ends here.

---

## Round 24: app scans can use the retrained model with thinking off (18 November 2026)

**Change.** A new setting `MODEL_THINKING` (default `true`). With
`MODEL_THINKING=false` the scan request asks llama.cpp for thinking off
(`chat_template_kwargs.enable_thinking = false`) and sends no thinking budget.
With it on, requests are exactly as before. Tests, `.env.example` and
`docs/BACKEND.md` are updated. The experiment runner is unaffected; it builds its
own requests.

The retrained model (round 16) is installed beside the deployed one, with its
own checksums and serving notes:

| File | SHA256 |
| --- | --- |
| `Qwen3.5-0.8B-ripeness-Q4_K_M.gguf` | `208f737b79535c210448155bfd1aae2151e7ca8c6df057b10b7e89e6a0f9b88b` |
| `mmproj-BF16.gguf` (unchanged deployed vision file) | `d312c4d02fd46eea7a16e4f3bbb58840e6222209322ca1e33ca03247ad8935d6` |

**Checks.** Fingerprint `bdc6d28b`. Code review passed twice (227 tests, both
ruff commands; the second time with caches off). Real-model checks passed twice
from a clean start, with different test photos each time.

**Result: scans through the real API** (retrained model, `MODEL_THINKING=false`,
every photo uploaded with `expected_produce=banana` as the phone sends it)

| Photo | Expected | First run | Repeat (other photos) |
| --- | --- | --- | --- |
| Green banana | unripe | unripe, 2.4 s | unripe, 1.6 s |
| Semi-ripe banana | turning | turning, 1.9 s | **ripe**, 1.8 s |
| Ripe banana | ripe | ripe, 1.5 s | ripe, 1.5 s |
| Overripe banana | overripe | overripe, 2.3 s | overripe, 2.0 s |
| china.jpg | unsupported | unsupported | unsupported |
| flower.jpg | unsupported | unsupported | unsupported |
| Darkened banana | unclear | unclear, 1.2 s | unclear, 1.0 s |
| Any photo, model server unreachable | 503 | 503 `MODEL_UNAVAILABLE`, nothing stored | same |

Every request had thinking off, no budget, the strict answer format, no tools and
the plain user text. With `MODEL_THINKING` unset, the request still carried
thinking on with a budget of 512, as before. Assessed bananas got the
`banana-selection` v2 guide. Scans took 1.0 to 3.3 s, against about 8 s before.

**Not checked: the phone.** No real-phone scan was possible. On the Android
phone the app showed "This photo could not be read" right after the photo was
taken, before any request reached the backend (0 requests logged). The phone
code is not part of this change, so this is an existing problem, tracked on its
own. The Android emulator could not start, because its saved device folder is
empty.

## Round 25: one Qwen3.5-0.8B for banana, apple and tomato (18 November 2026)

**Goal.** Teach the retrained banana model (B1) to also give apple stages
(immature, semi-mature, mature) and tomato stages (not yet = green or half-ripe,
ready = fully ripe), without losing banana. Gate on validation: banana at B1
level, apple and tomato at least 90%, non-fruit photos still rejected. Test sets
are only run once a checkpoint passes validation.

**Setup.** Experiment-only answer format: the app's strict shape, with one
ripeness list per fruit. llama.cpp accepted it and returned valid answers.
Started from B1 and retrained the same 4 tensors (learning rate 1e-5, 2 passes of
999 samples: 35% banana, 25% apple, 25% tomato, 15% non-fruit and darkened
photos). Run P2 is the same as P1 except small crops are enlarged to at least
256 px on the short side.

**Result (validation: banana 58, apple 90, tomato 100, non-fruit 50, dark 18)**

| Checkpoint | Banana | Apple (immature, semi, mature) | Tomato | Non-fruit rejected | Dark → unclear |
| --- | --- | --- | --- | --- | --- |
| B1 before training | 51 | 24 (24, 0, 0) | 84 | 46 | 18 |
| P1 after 500 | 50 | 75 (24, 24, 27) | 85 | 47 | 18 |
| P1 final | 54 | 64 (26, 12, 26) | 89 | 50 | 18 |
| P2 after 1,500 | 52 | 58 (30, 1, 27) | **92** | 48 | 18 |
| P2 final | 52 | 65 (28, 11, 26) | 87 | 50 | 18 |
| P2 average of 1,500 and final | 54 | 65 (30, 9, 26) | 90 | 48 | 18 |

**Findings.** Banana stayed at B1 level and non-fruit and dark photos were still
handled. Tomato reached 87 to 92%, close to the gate. Apple failed: semi-mature
jumped between 24 and 0 of 30 from one checkpoint to the next, and at the end 19
of 30 semi-mature apples were called immature by a small margin. Enlarging the
crops and averaging checkpoints did not fix it. No test set was run and no phone
file was built.

**Next.** Round 26 targets apple semi-mature: more weight on that stage, a lower
learning rate (3e-6) with larger steps, and one more tensor (layer 23
`mlp.up_proj`).

## Round 26: steadier apple stages in the shared Qwen3.5-0.8B (18 November 2026)

**Goal.** Fix the unstable apple semi-mature stage from round 25 while keeping
banana, tomato and the rejection of non-fruit photos. Same validation sets and
gate as round 25 (banana at least 52/58, apple at least 81/90 with semi-mature at
least 24/30, tomato at least 90/100, non-fruit at least 48/50, dark 18/18).

**Setup.** Started from B1 with enlarged small crops. Run P3: semi-mature
counted twice in the apple share, learning rate 3e-6 with larger steps, and a
fifth tensor (layer 23 `mlp.up_proj`). Apple still swung by more than 10 points
early, so run P4 tried one alternative instead of more tuning: a short apple-only
warm-up before the mixed training.

**Result (validation)**

| Checkpoint | Banana | Apple (immature, semi, mature) | Tomato | Non-fruit rejected | Dark → unclear |
| --- | --- | --- | --- | --- | --- |
| P3 after 1,000 | 54 | 68 (24, 18, 26) | 82 | 46 | 18 |
| P3 after 1,500 | 53 | 70 (28, 18, 24) | 80 | 47 | 18 |
| P3 final | 53 | 69 (26, 25, 18) | 72 | 45 | 18 |
| P4 after apple warm-up | 39 | 77 (23, 28, 26) | 7 | 4 | 18 |
| P4 after 900 | 52 | 75 (28, 21, 26) | 86 | 41 | 18 |
| P4 after 1,400 | 53 | 69 (28, 17, 24) | 87 | 47 | 18 |
| P4 final | 54 | 78 (28, 24, 26) | 73 | 43 | 18 |

**Findings.** No checkpoint passed. Apple improved to 69 to 78 of 90, but each
gain cost tomato (down to 72 to 73) and some non-fruit rejection. The warm-up
taught apple quickly but wiped out tomato and banana until the mixed training
brought them back. With only 5 small parts of the model being trained, the three
fruits appear to compete for the same room. No test set was run and no phone
file was built.

**Next.** Either train more of the language model in a small, mergeable way
(low-rank updates across all layers, merged back so the phone file stays the
same size), or narrow the scope: one Qwen file for banana and tomato, with apple
handled by its own small classifier (95.1% in round 22).

## Round 27: can the model's image features tell the stages apart? (18 November 2026)

**Goal.** Before training more of the language model, check whether the frozen
image features of the retrained banana model (B1) already separate the apple
stages. If they do not, no language-side training can reach the apple gate.

**Setup.** Image features from B1's vision part (unchanged from the base model),
averaged over each crop, with the same crop enlargement as rounds 25 and 26. A
logistic regression was fitted on the training crops, with its strength chosen
by 5-fold cross-validation, and scored on the same validation crops as before.
Pass for apple: at least 81/90 with semi-mature at least 24/30.

**Result (validation)**

| Probe | Cross-validation on training crops | Validation | Per stage |
| --- | --- | --- | --- |
| Apple, final image features | 90.3% | 78/90 | immature 30/30, semi-mature 20/30, mature 28/30 |
| Apple, before the last image layer | 90.1% | 77/90 | 30/30, 20/30, 27/30 |
| Tomato (2 stages), final image features | 94.6% | 97/100 | not yet 59/60, ready 38/40 |
| Tomato (2 stages), before the last image layer | 94.4% | 94/100 | 58/60, 36/40 |

**Findings.** Apple failed the pass mark. The image features separate
semi-mature from immature only partly, and 78/90 matches the best language-side
run, so more language-side training would not help. The separate apple
classifier reached about 95%, so the information is in the photos but not in
this model's averaged image features. Tomato separates well (97/100), so the
earlier tomato misses come from the language side and can be trained. No
training run followed.

**Decision.** Apple uses its own small classifier. The Qwen model is retrained
for banana and tomato only.

## Round 28: one Qwen3.5-0.8B for banana and tomato (18 November 2026)

**Setup.** Retrained B1 for banana and tomato (not yet / ready) only, with apple
photos taught as "not supported". Picked on validation, then tested once.

**Result (test).** Banana 73/80, close to B1. Tomato 351/418 = 84.0%: 34 green
and 7 half-ripe tomatoes were rejected as "not supported", because a green
tomato crop looks like the green apples the model had just learned to reject.
When it did answer, it was right on 351 of 377 (93%). Apple crops were all
rejected (60/60), as trained.

**Decision.** Rejected. Teaching one fruit as "not supported" harmed another,
and the shared retrained tensors left no room for three fruits. Replaced by the
two-pass design in round 29.

## Round 29: two passes with one small add-on per fruit (18 November 2026)

**Goal.** Banana, apple and tomato ripeness at 90% or above with the same
Qwen3.5-0.8B, without the user naming the fruit.

**Design.** Pass 1: the model names the fruit (banana, apple, tomato, none,
unclear). Pass 2: a small add-on (low-rank adapter, about 13 MB) for that fruit
gives the stage. llama-server loads all add-ons once and picks one per request;
switching adds about 0.2 s. With the add-on at zero, answers are identical to the
plain model (24 of 24 photos).

**What changed from rounds 25 to 28.**
- Each fruit has its own add-on, so training one cannot harm another.
- All training photos used (for example all 1,353 apple crops), 8 passes
  (fruit naming: 6), with flips, small turns, light and colour changes, blur and
  new backgrounds, and class weights for the rarer stages.
- Add-ons cover the 6 full-attention layers and the feed-forward part of all 24
  layers (rank 16). The other 18 attention layers cannot be converted to the
  phone format with the current tool.
- The best epoch was picked on the full validation sets with real phone-format
  answers, not a shortcut check on 90 to 100 photos.

**Fruit naming before training.** The base model named the fruit correctly on
67.9% of 962 test photos and B1 on 74.7%; most misses were fruit called "none" or
"banana". The trained naming add-on (epoch 4) got 844 of 846 validation photos.

**Validation (full sets, phone format)**

| Add-on | Chosen epoch | Validation | Per stage |
| --- | --- | --- | --- |
| Apple | 6 | 278/304 = 91.4% | immature 133/138, semi-mature 46/62, mature 99/104 |
| Tomato | 5 | 398/416 = 95.7% | not yet 336/352, ready 62/64 |
| Banana | 6 | 57/58 | small set, so a weak choice |
| Fruit naming | 4 | 844/846 | |

**Test, run once.** End to end means the fruit and the stage are both right.

| Test set | Photos | Fruit named right | Stage right (true fruit) | End to end | B1 stage, same photos |
| --- | --- | --- | --- | --- | --- |
| Apple | 304 | 304 | 292 | **292 (96.1%)** | |
| Tomato (2 stages) | 418 | 415 | 392 | **389 (93.1%)** | |
| Banana clean | 80 | 80 | 75 | **75 (93.8%)** | 73 |
| Banana, procedural background | 160 | 160 | 147 | 147 | 141 |
| Banana, real-photo background | 160 | 160 | 146 | 146 | 133 |
| Banana, second real-photo background | 160 | 160 | 135 | 135 | 129 |
| Banana, indoor light | 160 | 160 | 147 | 147 | 144 |
| Banana, blur | 80 | 80 | 75 | 75 | 72 |
| Banana, cut by frame edge | 80 | 72 | 68 | 60 | 62 |
| Banana, small in frame | 80 | 52 | 52 | 37 | 41 |

Non-fruit photos: 70 of 71 named "none". Dark photos: 20 of 20 named "unclear".

**Speed (Mac, median).** Fruit naming about 0.3 s, stage about 0.27 s: about
0.6 s per scan, against about 2 s for B1 and 8 s for the original setup.

**Findings.** Apple and tomato passed 90% on test. The banana add-on beat B1 on
every banana set except the two framing sets, where fruit naming fails on small
or cut-off bananas. Weak stages: apple semi-mature (54/62 on test), tomato
ready (59/64), banana turning on hard backgrounds. The banana validation set has
only 58 photos, so its choice is less certain than apple or tomato.
