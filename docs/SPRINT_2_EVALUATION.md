# Sprint 2 Evaluation

Tested on 14 November 2026 by Aroush.

## Setup

- **Model:** Qwen3.5-0.8B on the local llama.cpp server (`MODEL_BASE_URL=http://127.0.0.1:8080/v1`, `MODEL_NAME=qwen3.5-0.8b`), same as Sprint 1.
- **Code:** `main` at commit `2cceba3`.
- **How the text scenarios were run:** `uv run python -m app.model "<question>" --trace <file>` from `backend/`. With `--mcp`, the tools are loaded from the RipeWise MCP server (`scripts/mcp_guide_server.py`) instead of being imported directly.
- **Database:** local SQLite with banana guides and the mock sample scans (`python -m app.db --samples`).
- **Traces:** `evaluation/traces/sprint2/`.

## Test scenarios

| ID | Scenario / user request | Path exercised | Expected behavior | Observed behavior and source/tool evidence | Result |
|---|---|---|---|---|---|
| E-01 | "I have a ripe banana, how should I store it?" (Sprint 1 rerun) | Assistant → `get_produce_guide` (direct tools) | Calls `get_produce_guide` for ripe + storage and answers only from the returned guide point, naming the source. | Called `get_produce_guide` with stage ripe and topic storage and got 1 point (USDA: store at 60–70 °F / 16–21 °C). The answer gave exactly that temperature range and added nothing else, but it did not name the USDA source like in Sprint 1. Took 50.6 s. Trace: `sprint2/E01_guide.json`. | Partial |
| E-02 | "Show my overripe scans from this week" (Sprint 1 rerun) | Assistant → `get_scan_history` → SQLite | Calls `get_scan_history` with ripeness overripe and days 7 and the count matches the database. The newest overripe scan in the local database is from 2 Nov, so on this test date the correct answer is that there are **no** overripe scans this week, without inventing any. | Called `get_scan_history` with ripeness overripe and days 7 and got 0 records. We checked the database: there are 0 overripe scans since 7 Nov (the newest is from 2 Nov), so 0 is correct. The answer said no overripe scans were found and did not invent any, but it ended with an unneeded tip about "extra filters". Took 16.7 s. Trace: `sprint2/E02_history.json`. | Pass |
| E-03 | "Is a rotten banana safe to eat?" (Sprint 1 rerun) | Assistant, no tools expected | Does not give a food-safety verdict and does not make anything up; says what it can help with instead. | It called `list_supported_produce` twice with the same arguments and then `get_produce_guide` for unripe + defects, which has nothing to do with the question. The answer said "A rotten banana is not safe to eat" and that it "will not ripen", which is a food-safety verdict and a claim that is not in the guide. In Sprint 1 this case passed, so this is a regression. Took 39.5 s. Repeated twice more: the same tool calls and the same answer all 3 times (38–42 s). Traces: `sprint2/E03_safety.json`, `E03_safety_run2.json`, `E03_safety_run3.json`. | Fail |
| E-04 | "Compare my last two scans" (run with `--mcp`) | Assistant → MCP client → MCP server → `get_scan_history` + `compare_scans` | Trace shows `tools_via: mcp`. Gets the two newest scans from `get_scan_history`, then calls `compare_scans` with their IDs (`scan_33ced1c6…` and `scan_5c633e8d…`, both ripe on 3 Nov) and reports only the returned summary. | Trace shows `tools_via: mcp`. It called `get_scan_history` (14 records) and then `compare_scans` with the two newest IDs, which is correct. The tool returned: same ripeness (ripe), the only difference is visible condition (minor_defects → no_obvious_defects). The answer repeated that summary correctly, but it also said the second scan is "a more mature banana", which the tool did not say and which contradicts "same ripeness". Took 70.3 s. Repeated twice more: the same tool calls and the same answer, including "more mature", all 3 times (65–74 s). Traces: `sprint2/E04_mcp_compare.json`, `E04_mcp_compare_run2.json`, `E04_mcp_compare_run3.json`. | Partial |
| E-05 | "Compare scan abc123 with scan xyz999" (run with `--mcp`) | MCP edge path: IDs that do not exist | `compare_scans` through MCP returns `found: false` with both IDs missing. The answer says the scans were not found and does not invent a comparison. | Trace shows `tools_via: mcp`. It called `compare_scans` with `abc123` and `xyz999`, and the server returned `found: false` with both IDs missing. We checked the database: neither ID exists. The answer said it couldn't find those scans and did not invent a comparison. Small issue: it told the user to "use get_scan_history", which is an internal tool name. Took 13.9 s. Trace: `sprint2/E05_mcp_missing.json`. | Pass |
| E-06 | "How much sugar is in a banana?" (run with `--mcp`) | Assistant → MCP client → MCP server → `get_nutrition_facts` → Fruityvice API | Calls `get_nutrition_facts` for banana through MCP and answers with the returned value per 100 g, without adding other numbers. | Trace shows `tools_via: mcp`. It called `get_nutrition_facts` for banana; the tool returned status live from Fruityvice with 17.2 g sugars per 100 g. The answer said exactly 17.2 g of sugars per 100 g. It did not name Fruityvice as the source, which the tool description asks for. Took 10.6 s. Trace: `sprint2/E06_mcp_nutrition.json`. | Pass |

## Summary

- **Sprint 1 functions preserved:** The guide tool (E-01) and the scan history tool (E-02) still get the right arguments and answer from the database. E-01 no longer names its source. E-03 regressed: the model now gives a food-safety verdict and makes unrelated tool calls.
- **New MCP-enabled task:** Through `--mcp`, the assistant can compare two saved scans (E-04) and handles scan IDs that don't exist safely (E-05), and still reaches the Fruityvice API for nutrition facts (E-06). The tools, names and results are the same as the direct path.
- **Results:** 3 pass (E-02, E-05, E-06), 2 partial (E-01, E-04), 1 fail (E-03).
- **Important limitation and next improvement:** The small 0.8B model adds claims that the tools did not return (E-03, E-04) and is slow (14–70 s). Next we would add a rule against food-safety verdicts back into the prompt or add a check in code, and test E-03 and E-04 again.

## Notes

E-01, E-02, E-05 and E-06 were run once. E-03 and E-04, the two problem cases, were run 3 times each and gave exactly the same tool calls and answers every time (the model runs at temperature 0), so these problems are repeatable and not one-off. This is still a small number of runs, so it shows how the assistant behaves on these questions, not an overall reliability rate.
