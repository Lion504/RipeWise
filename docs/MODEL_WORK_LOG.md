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
