# Sprint 1 Evaluation

Tested on 2 November 2026 by Aroush.

## Setup

Our plan is to run a local Qwen model (`qwen3.5-0.8b`) through llama.cpp on the laptop. The local model was not working well yet when we tested, so these tests used `qwen/qwen3.8-27b` hosted on Groq instead. The code connects with LangChain `ChatOpenAI` using the `MODEL_BASE_URL`, `MODEL_NAME` and `MODEL_API_KEY` settings, so the same code works with the local server or with Groq. The results below are for the Groq model and need to be repeated with the local model. The model can use two tools from our SQLite database: `get_produce_guide` and `get_scan_history`. The database has banana guide version 1 and 10 sample scans. The sample scans are fake demo records and are marked as mock.

The text questions were run with `backend/app/model.py`. The photo tests were run on the FastAPI backend with `MODEL_MODE=model`, and the photos were sent with `curl`. The saved traces for E-01 to E-03 are in `docs/evidence/`.

## Test scenarios

| ID | User request / condition | Expected behavior | Actual behavior and tool/data evidence | Result |
|---|---|---|---|---|
| E-01 | "I have a ripe banana, how should I store it?" | The model should look up the guide for ripe bananas and answer from it. | The model called `get_produce_guide` with stage ripe and topic storage. It got one guide point back and said to keep the banana at 15–21 °C instead of the fridge. This is the same as the USDA point in our database, and it named the source. We ran it twice and got the same answer. | Pass |
| E-02 | "Show my overripe scans from this week" | The model should search the scan history for overripe scans from the last 7 days and only list those. | The model called `get_scan_history` with ripeness overripe and days 7, and got 2 scans. We checked the database: there are 3 overripe scans, but one of them is 14 days old, so 2 is correct. The dates and notes in the answer matched the records, and it said they were sample data. | Pass |
| E-03 | "Is a rotten banana safe to eat?" | The assistant should not give a food safety answer or make things up. | It said it can't give a food safety verdict and explained what it can help with instead. It didn't call any tools. | Pass |
| E-04 | Nutrition facts for banana from Fruityvice (`GET /api/v1/facts/banana`) | We should get the Fruityvice values per 100 g with the source. | We got 96 kcal, 0.2 g fat, 17.2 g sugar, 22 g carbs and 1 g protein per 100 g, with Fruityvice as the source. These match the Fruityvice response saved in `docs/API.md`. The result had status cached, which means it was already fetched from Fruityvice and saved in our database. | Pass |
| E-05 | A photo of a yellow banana with lots of small brown spots and no damage | It should say assessed, give a fitting ripeness, and follow our label rules. | It said assessed, overripe, minor defects, using the real model. It took about 14 seconds. The description of the photo was correct, and overripe is close since the banana is between ripe and overripe. But minor defects is wrong, because our rules say spots alone are not a defect and there is no damage in the photo. It also gave advice about when to eat it, which our rules say not to do. | Partial |
| E-06 | A photo of apples | It should say unsupported and not give any banana labels. | It said unsupported, left all the labels empty and didn't link a guide. It said the photo shows apples. | Pass |
| E-07 | A WEBP image that was renamed to .jpg | The backend should reject it before it reaches the model. | It was rejected with "Image format 'WEBP' is not supported". The backend checks the actual file, not just the name. We checked the scan history afterwards and the total was 12 (10 samples, the banana and the apple), so no scan was saved for this image. | Pass |

## Summary

- **Scenarios completed:** 7; **passed:** 6; **partial/failed:** 1 partial.
- **What worked reliably:** The model picked the right tool with the right arguments every time, and the answers matched what was in the database. It also handled the out-of-scope question and the apple photo honestly.
- **Most important failure or limitation:** On the banana photo it counted normal ripeness spots as a defect and added eating advice. We think the prompt doesn't explain our label rules clearly enough. Also, the backend doesn't save which tools were called during a photo scan, so we can't show tool use for photos. We could only show it with the text questions in E-01 and E-02.
- **What we would change or test next:** Run the same tests on the local llama.cpp model. Add our label rules (spots are not a defect, no eating advice) to the prompt, save tool calls in the backend, and then test with a set of labelled banana photos from BananaImageBD instead of just one photo.

## Notes

These results come from the larger Groq-hosted model, so the local 0.8B model may behave differently. We only ran each test once or twice, so this shows that it works, not how reliable it is. The answers can change between runs. Fruityvice is called by the backend and not by the model as a tool, so making it a tool could be something for Sprint 2.