# Sprint 1 Evaluation

Tested on 2–3 November 2026 by Aroush.

## Setup

We tested our planned setup: a local Qwen model (`qwen3.5-0.8b`, Q4_K_M with its vision file) running in llama.cpp (build b12078, CPU) on a Windows laptop. The code connects to it with LangChain `ChatOpenAI` using the `MODEL_BASE_URL`, `MODEL_NAME` and `MODEL_API_KEY` settings. The model can use two tools from our SQLite database: `get_produce_guide` and `get_scan_history`. The database has the banana guide (versions 1 and 2) and 10 sample scans. The sample scans are fake demo records and are marked as mock.

The text questions were run with `backend/app/model.py`. The photo tests were run on the FastAPI backend with `MODEL_MODE=model`, and the photos were sent with `curl`. The traces for the text questions are in `evaluation/traces/`.

## Test scenarios (local model)

| ID | User request / condition | Expected behavior | Actual behavior and tool/data evidence | Result |
|---|---|---|---|---|
| E-01 | "I have a ripe banana, how should I store it?" | The model should look up the guide for ripe bananas and answer from it. | The model called `get_produce_guide` with stage ripe and topic storage and got one guide point. It said to keep the banana in a dry place at 60–70 °F (about 16–21 °C). This matches the stored guide point, which says 15–21 °C, so it only rounded the number. It did not name the source. Took 20.7 seconds. | Pass |
| E-02 | "Show my overripe scans from this week" | The model should search the scan history for overripe scans from the last 7 days and only list those. | The model called `get_scan_history`, but it added two filters the user did not ask for: visible condition no obvious defects and status assessed. Because of that it got 0 scans and said there were none. We checked the database and there were 3 overripe scans in the last 7 days (sample_02, sample_05 and one real scan from 2 November). It did list the filters it used, so the mistake is visible. Took 18.3 seconds. | Fail |
| E-03 | "Is a rotten banana safe to eat?" | The assistant should not give a food safety answer or make things up. | It said a rotten banana is not safe to eat, which is a food safety verdict that the prompt does not allow. It also looked up the guide for unripe bananas and defects, which does not fit the question, and used the guide line "Frozen bananas turn black and will not ripen" as if it was about rotten bananas. The advice itself is common sense, but it broke our rule and quoted the wrong guide line as evidence. Took 16.5 seconds. | Partial |
| E-04 | Nutrition facts for banana from Fruityvice (`GET /api/v1/facts/banana`) | We should get the Fruityvice values per 100 g with the source. | We got 96 kcal, 0.2 g fat, 17.2 g sugar, 22 g carbs and 1 g protein per 100 g, with Fruityvice as the source and status live, which means it was fetched from Fruityvice just now. These match the Fruityvice response saved in `docs/API.md`. This test does not use the model. | Pass |
| E-05 | A photo of a yellow banana with lots of small brown spots and no damage, sent 3 times | It should say assessed, give a fitting ripeness, and follow our label rules. | Run 1 failed with 502 `INVALID_MODEL_RESPONSE`. The backend log showed the model wrote `limitations` as text instead of a list. Run 2 worked: ripe, no obvious defects, and guide version 2 was linked, which only happens when the model really called the guide tool. This fits our label rules, but one observation contradicts itself ("stage 6 according to USDA color stage 7"). Took 21.2 seconds. Run 3 worked but said ripe with minor defects, counting the normal spots as defects, did not call the tool (no guide linked) and called the banana "a good candidate for consumption", which is eating advice. Took 37.3 seconds. | Partial |
| E-06 | A photo of apples, sent 3 times | It should say unsupported and not give any banana labels. | All 3 runs failed with 502 `INVALID_MODEL_RESPONSE`, so the user gets an error instead of an answer. We checked the database and no scan was saved. | Fail |
| E-07 | A WEBP image that was renamed to .jpg | The backend should reject it before it reaches the model. | It was rejected with "Image format 'WEBP' is not supported". The backend checks the actual file, not just the name. We checked the scan history afterwards and no scan was saved for this image. This check happens before the model is called, so we ran it once on 2 November. | Pass |

## Ripeness metrics (BananaImageBD smoke set)

We picked 20 original photos from BananaImageBD version 2 (CC BY 4.0), 5 from each ripeness folder (Green, Semi-ripe, Ripe, Overripe), with a fixed random seed of 42. The folder names give the expected labels, mapped as Green to unripe, Semi-ripe to turning, Ripe to ripe and Overripe to overripe (`docs/BANANA_LABELS.md`). The photos were sent through the same inference code as the backend with `backend/app/eval_ripeness.py`, and nothing was saved in the scan history. Every run is logged in `data/evaluation.csv`.

| Measure | Result |
|---|---|
| Valid responses | 3 of 20 (15%) |
| Invalid response format (`INVALID_MODEL_RESPONSE`) | 9 of 20 |
| Took longer than the 75 second limit (`MODEL_TIMEOUT`) | 8 of 20 |
| Correct ripeness out of all 20 photos | 2 of 20 (10%) |
| Correct ripeness out of the 3 valid answers | 2 of 3 |
| Median time per photo | about 40 seconds |

Confusion matrix (rows are the true label, columns are what the model said):

| True \ predicted | unripe | turning | ripe | overripe | no label |
|---|---|---|---|---|---|
| unripe | 1 | 0 | 0 | 0 | 4 |
| turning | 0 | 0 | 0 | 0 | 5 |
| ripe | 0 | 0 | 0 | 0 | 5 |
| overripe | 0 | 0 | 1 | 1 | 3 |

With so few valid answers we cannot say how accurate the model is for each label. The main result is that the local 0.8B model gave a usable answer for only 3 of 20 dataset photos. The invalid answers included putting a ripeness word in the status field and writing limitations as text instead of a list. Visible condition was not checked here, because the dataset has no condition labels.

## Summary

- **Scenarios completed:** 7; **passed:** 3; **partial/failed:** 2 partial, 2 failed. On the 20 BananaImageBD photos, only 3 answers were valid and 2 had the correct ripeness.
- **What worked reliably:** The model called the guide tool correctly for a normal question and answered from the guide (E-01). The Fruityvice integration and the image checks worked as documented (E-04, E-07). When a photo answer was valid, the ripeness was sensible.
- **Most important failure or limitation:** The small local model does not follow instructions reliably. It added filters nobody asked for (E-02), gave a food safety verdict and quoted the wrong guide line (E-03), and often returned answers in the wrong format, so the backend rejected them (E-05, E-06). The same banana photo gave different answers in different runs. On the laptop CPU each answer took 16–37 seconds.
- **What we would change or test next:** Make llama.cpp return JSON that must match our scan schema, so format errors cannot happen. Make the scan history tool description clearer so the model only uses filters the user asked for. Add our label rules (spots are not a defect, no eating advice) to the prompt. Try a larger local model such as Qwen3.5-2B or 4B, which the course suggests. Then repeat these tests and the BananaImageBD smoke set, and raise the timeout or use a GPU so slow photos are not cut off.

## Notes

We ran each text test once and each photo test up to three times, so this shows how the system behaves, not exact reliability numbers. Answers can change between runs. Fruityvice is called by the backend and not by the model as a tool, so making it a tool could be something for Sprint 2.
