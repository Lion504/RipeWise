# Sprint 2 Review & Reflection

**Sprint:** 2  
**Review date:** 18 November 2026  
**Team members:** Taysa (TA) · Tamseela (TM) · Yongzhi Wang (TL) · Aroush Irfan (AI)

---

## Sprint Goal

Build on the Sprint 1 baseline to deliver a multi-item ripeness assessment increment: expand evaluation to apples and tomatoes, integrate a functional Model Context Protocol (MCP) server and client into the assistant (the Android app stays the user interface), provide comprehensive function unit tests across backend and frontend, and harden model accuracy, error handling, and text-only requests.

---

## Work completed

During Sprint 2, the team focused on expanding RipeWise from a single-item prototype (banana) to a robust multi-item assessment platform supporting bananas, apples, and tomatoes, while introducing Model Context Protocol (MCP) integration, resolving Sprint 1 reliability and formatting bottlenecks, and significantly expanding unit test coverage.

### Key Deliverables & Technical Enhancements

1. **Multi-Produce Expansion (Apples & Tomatoes):**
   - Expanded data schemas (`Produce` literal union) and backend validation across `/api/scans`, `/api/guides/{item}`, and `/api/facts/{item}`.
   - Authored and seeded reviewed USDA selection guides: `apple-selection-v1.json` and `tomato-selection-v1.json` (spanning 7 standard maturity stages, storage advice, defect indicators, and culinary uses).
   - Generalized Fruityvice nutritional service with caching to seamlessly support apples and tomatoes alongside bananas.
   - Refined UI terminology from fruit-specific phrasing to generalized "item" throughout labels, headers, and accessibility descriptions.

2. **Model Context Protocol (MCP) Server & Client:**
   - Implemented a standalone FastMCP server (`scripts/mcp_guide_server.py`) exposing produce selection guides and scan inspection tools over standard I/O (`stdio`).
   - Developed an asynchronous client runner (`scripts/mcp_client_demo.py`) verifying protocol negotiation, tool discovery, and remote tool invocation.
   - Integrated MCP client loading directly into the assistant CLI (`backend/app/model.py --mcp`) via `langchain_mcp_adapters`, ensuring direct and MCP tool pathways remain identical and interchangeable.
   - Created automated MCP unit tests (`backend/tests/test_mcp.py`) operating over isolated temporary SQLite fixtures.

3. **Model Accuracy, Structured Output & Vision Optimization:**
   - Resolved Sprint 1's format failure rate (where 10/20 runs failed with `INVALID_MODEL_RESPONSE`) by enforcing strict Pydantic JSON schema grammar (`ASSESSMENT_RESPONSE_FORMAT`).
   - Replaced narrative prompt instructions with numbered decision rules in `backend/app/model.py`, eliminating tool hallucinations and ensuring small local models (Qwen 0.8B/1.5B) reliably invoke tools for storage and temperature inquiries.
   - Implemented image downsampling (224×224 px) and EXIF orientation normalization in `backend/app/services/images.py`, cutting vision token count by ~80%, reducing inference time from ~40–75s to ~25–32s. Timeouts (`MODEL_TIMEOUT`) still happened in the 16–18 November evaluation runs; none happened in the 18 November re-run after PR #20 and PR #21.
   - Tuned visual discrimination prompts to prevent the vision model from misclassifying apple or tomato photographs as bananas.

4. **New Assistant Tools & Error Handling:**
   - Implemented `compare_scans`: A deterministic tool that compares two historical scans by ID, calculating ripeness and condition stage deltas along standard label hierarchies, returning graceful missing-record diagnostics (`found: false`).
   - Implemented `get_nutrition_facts`: Real-time and SQLite-cached nutritional data retrieval from Fruityvice.
   - Implemented `list_supported_produce`: System discovery tool advertising supported produce types.
   - Hardened `get_scan_history` to strictly apply only user-requested filters, resolving the Sprint 1 bug where the model hallucinated `no_obvious_defects` and falsely returned zero results.
   - Enforced strict food-safety refusal boundaries: The assistant immediately refuses food-safety consumption verdicts without invoking irrelevant tools.

5. **Mobile Frontend v2 & On-Device Photo Storage:**
   - Designed and integrated UI v2 Compare Scans screen (`mobile/src/ui/compare.tsx`), enabling side-by-side assessment and progression comparison.
   - Implemented on-device private photo thumbnail caching via Expo FileSystem (`mobile/src/ui/photoStore.ts`), displaying scan thumbnails in history while maintaining privacy (photos never touch backend persistent storage).
   - Added interactive item toggle pills in Facts and Guide screens with dynamic uppercase styling and rounded navigation tab highlights.

6. **Ripeness Add-ons Connected to the App (PR #21, 18 November):**
   - Model-mode photo scans use Qwen3.5-0.8B with four small ripeness add-ons (`models/ripeness-addons/`). Step 1 names the fruit (banana, apple, tomato, none or unclear); step 2 uses that fruit's add-on for the stage; step 3 is a required `get_produce_guide` tool call, with a database lookup as fallback.
   - Tool-call measurement on 90 test photos: after the add-ons the call had correct arguments 356 of 356 times. Letting the model work out fruit and stage from the photo alone (old style) was correct 48% of the time.
   - Scan time is about 0.5–1.2 s on the laptop (it was 10–85 s, with timeouts). Add-on test-set accuracy end to end: apple 96.1% (304 photos), tomato 2 stages 93.1% (418), banana 93.8% (80).
   - Phone demo: six live scans on an Android phone with the real model, all correct (recorded 18 November).

7. **Comprehensive Function Unit Tests:**
   - Authored extensive pytest test suites for all backend endpoints, schemas, image processing, database migrations, tools, and MCP server (298 passed on `main` after PR #21).
   - Expanded mobile unit and contract test suites with Bun (98 passed on `main` after PR #21).
   - Achieved 100% test pass rate across both suites (396 total tests on `main` after PR #21). Jenkins RipeWise-PR-checks build #10 passed on PR #21.

---

## Feedback from Sprint Review

All four team members and project stakeholders reviewed the working increment during the Sprint 2 demonstration. Stakeholders commended the significant jump in stability (zero format crashes, zero timeouts) and the successful demonstration of the Model Context Protocol.

### 4Ls Retrospective
Common themes (everyone's responses)

- **Liked:** Successful expansion from a banana-only prototype to a multi-item platform (apples, tomatoes), full MCP tool-sharing architecture, robust test coverage (396 tests), and on-device photo history.
- **Learned:** Small model prompt sensitivity (requiring numbered decision rules and schema grammars), MCP stdio protocol, image downscaling performance optimization (224px), and USDA standards.
- **Lacked:** Faster CPU inference times (scans now take about 0.5–1.2 s with the add-ons, but earlier runs took 10–85 s and some timed out); mobile on-device compute limitations requiring local server hosting.
- **Longed for:** fine-tuning or quantization for specialized on-device models, and end-to-end multi-fruit automated regression testing.

---

## Next Steps (Sprint 3 Outlook)

Based on the Sprint 2 Review and the remaining Product Backlog, the priorities for Sprint 3 are:
1. **Architectural Investigation (SCRUM-28 & SCRUM-29):** Evaluate single-agent versus multi-agent architecture for specialized tasks (e.g., dedicated visual classifier agent vs. conversational culinary agent) and investigate RAG for dynamic guide retrieval.
2. **Model Optimization & Fine-tuning (SCRUM-41):** The ripeness add-ons (LoRA) for banana, apple and tomato are done and on `main` (PR #21). What is left: more produce types, checking visible condition (it is not checked now), and more tests with real photos.
3. **End-to-End System Evaluation (SCRUM-24):** Conduct full integrated evaluation across all three produce items, combining mobile UI interactions, backend inference, and MCP tools under realistic user conditions.
4. **Final Presentation & Release Packaging (SCRUM-27 & SCRUM-43):** Polish documentation, finalize user guides, prepare final live demonstration, and package release artifacts.
