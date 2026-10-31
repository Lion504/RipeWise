# RipeWise project plan

**Status: planning only.** All components, commands and workflows below describe future implementation. The repository currently retains empty implementation folders and planning/reference documents.

Planning baseline: 30 October 2026. Sprint weeks are relative to the supplied course outline; exact review dates are not yet supplied.

## Product and first useful result

Help an inexperienced buyer judge **visible banana ripeness** and choose fruit for eating today or later. The first interaction is: open camera → photograph one banana → select purchase goal → read a short recommendation, visible clues, and limitations → optionally inspect history or banana facts.

"Better quality" depends on use: a green banana can suit a later purchase, while a spotted banana can suit immediate use. Ripeness, visible damage, and food safety are different questions. A camera cannot establish internal quality, contamination, smell, firmness, or a precise remaining shelf life. The app must be able to say "unclear" and request another photo.

End-of-course scope: reliable banana workflow plus **up to two additional produce types** (proposed apple and tomato), each with its own guide and evaluation. General fruit/vegetable coverage is the longer-term direction, not an eight-week promise.

## Architecture

```mermaid
flowchart LR
  A[Android: Expo + TypeScript] -->|Photo + today/later over local Wi-Fi| B[Python FastAPI on laptop]
  B --> C[Qwen 3.5 vision on laptop]
  B --> D[(SQLite: guides, scans, facts cache)]
  B -->|Optional facts lookup| E[Fruityvice external API]
  F[Colab notebook: experiments and evaluation] -->|Reviewed prompt/code + recorded evidence| G[Repository Python modules]
  G --> B
```

| Choice | Reason | Boundary |
|---|---|---|
| Expo / React Native + TypeScript | Straightforward native Android camera UI and Bun workflow | Python stays in backend and experiments; Bun manages JavaScript dependencies, not Python packages |
| Python FastAPI | Small image-upload API with automatic API documentation | Keep inference runtime replaceable behind one adapter |
| SQLite on laptop | Enough for a single-user school demo, easy inspection and persistence | Phone needs laptop; offline SQLite on Android is later work |
| One small Qwen 3.5 vision model | Can inspect images and produce structured observations without a second model | Begin by benchmarking 0.8B and 2B; choose using evidence |
| Static guidance lookup first | Auditable, simple, reliable for one fruit | Add LangChain tool use in Sprint 1; RAG only when source collection grows |
| Photo snapshot first | Predictable latency, easy testing and lower power use | Continuous video/overlays after measurements, not an initial dependency |

Qwen publishes [0.8B](https://huggingface.co/Qwen/Qwen3.5-0.8B) and [2B](https://huggingface.co/Qwen/Qwen3.5-2B) vision-language checkpoints under Apache 2.0. [Ollama lists image-capable Qwen 3.5 variants](https://ollama.com/library/qwen3.5) and supports [image input through its OpenAI-compatible API](https://docs.ollama.com/api/openai-compatibility). Use the explicit `qwen3.5:2b` tag rather than an unqualified larger default. Actual latency, memory, and banana performance remain unmeasured on your hardware.

## Colab and laptop workflow

Use Colab for experiments, visual examples, model comparisons, and later optional fine-tuning. Use the laptop for the application demo. Colab resources and session duration are variable, so it should not be required for the phone to function ([Google Colab FAQ](https://research.google.com/colaboratory/faq.html)).

1. Put reusable inference/evaluation logic in ordinary Python files under `experiments/`; keep the app's prompt/schema in Python source as well.
2. Create a baseline notebook under `notebooks/` and open it in Colab, load this repository, install experiment dependencies, and select a GPU if available.
3. Import the Python code, test licensed banana images, and record raw output, parsed result, runtime, model revision, and environment.
4. Compare 0.8B versus 2B on identical images and prompts. Transformers/Colab and Ollama/laptop can use different precision or quantization, so validate both; do not transfer latency or accuracy claims blindly.
5. Commit reviewed source changes and a small result summary. Export raw results separately. Keep model weights and datasets out of Git.
6. Run the same response contract and application acceptance cases on the laptop and Android phone.

Notebook `%%writefile` is useful while exploring a small function, but repeatedly regenerating the backend from notebook cells creates two competing versions. Prefer imports. If your teacher requests a `.py` deliverable, export the existing module or a notebook script for submission; the repository module remains authoritative. No need to run a public tunnel to Colab.

## Course knowledge with a purpose

The linked course pages could not be fetched during planning. This mapping uses the week topics and Sprint 1 target supplied in the request; it is not a claim about unseen assessment rules. The event-search example maps to produce guidance, not to an unrelated event feature.

| Course topic | Application | Planned timing / value |
|---|---|---|
| Week 1: LangChain and tool calling | Typed `get_produce_guide` tool reads SQLite; capture a real tool-call trace | Sprint 1; helps demonstrate stored knowledge and limits model invention |
| Week 2: external APIs | Optional Fruityvice banana nutrition card with source/cache status | Sprint 1; satisfies integration learning, does not measure freshness |
| Week 3: MCP clients | Small client exercise calling an existing read-only tool, if review requires it | Sprint 1 stretch, otherwise Sprint 2; avoid blocking the camera flow |
| Week 4: MCP servers | Expose the existing guide lookup through a small local MCP server; consume with LangChain | Sprint 2; useful tool reuse, reuse same business logic |
| Week 5: RAG | Retrieve short sourced selection/storage guides for multiple produce types | Sprint 2; compare to SQLite lookup; do not use RAG as image classification training |
| Week 6: multi-agent systems | Optional bounded comparison of visual assessor + guide checker | Sprint 3 experiment only; retain only if error reduction justifies latency |
| Week 7: fine-tuning and security | Optional small classifier/LoRA experiment; image limits, key handling and malicious-input tests | Sprint 3; training depends on labeled data and baseline failures |
| Week 8: examination | Reproducible Android demo, evaluation tables, known limitations, documentation | Sprint 3 |

A Python function called by application code is not evidence of an LLM deciding to call a tool. Both the stored-data lookup and the real LangChain tool-call trace are Sprint 1 implementation work. Likewise, files named MCP/RAG do not prove those features exist.

## Three sprints

| Sprint | Window | Demo outcome | Standalone backlog |
|---|---|---|---|
| 1 | Weeks 1–3 | Android banana photo → real local Qwen → SQLite guide/tool → result/history, plus external API success or documented blocker | [Sprint 1](sprints/SPRINT_1.md) |
| 2 | Weeks 4–5 | More reliable banana assessment, two-photo comparison, useful MCP/RAG integration, second produce pilot | [Sprint 2](sprints/SPRINT_2.md) |
| 3 | Weeks 6–8 | Tested and documented course release; measured extra produce and optional on-phone feasibility | [Sprint 3](sprints/SPRINT_3.md) |

## Data and evaluation

Start with pretrained models; no training is required to produce the first working flow. Use licensed data to evaluate before deciding whether fine-tuning helps. See [dataset sources and licenses](DATASETS.md).

- Sprint 1 smoke set: at least 20 independent banana/negative/unclear images, with examples and errors recorded.
- Development benchmark: grow to 40 or more independent cases spanning green, yellow, heavily spotted, and invalid input. These are targets; the repository does not contain collected photos yet.
- Own-phone pilot: target 300 photos with varied lighting/backgrounds; do not count augmented copies as independent samples.
- Group train/validation/test splits by physical fruit, bunch, capture session and source; never distribute neighboring frames across splits.
- Report per-class recall, macro F1, abstentions, false "buy" recommendations, p50/p95 response time, and device/environment details.
- Agree a provisional usability budget of 15 seconds p95 per photo on the chosen laptop; measure and revise openly. Accuracy goals must be set with the teacher after baseline and label review. Passing the demo is separate from achieving reliable quality assessment.

## Running entirely on a phone

Plausible as a later experiment, not guaranteed for an unspecified Android device. A 0.8B vision model is the nearest candidate to the requested 1B size. The vision encoder, image buffers, context cache, runtime and app all use memory beyond model weights. Text-only support for a model does not prove image support.

The [llama.cpp Android guide](https://github.com/ggml-org/llama.cpp/blob/master/docs/android.md) provides Android build paths, and its [multimodal components](https://github.com/ggml-org/llama.cpp/tree/master/tools/mtmd) are evolving. Verify the exact model, vision projector, quantization and Android binding together before committing to an integration. Expo Go cannot host an arbitrary custom native inference library; use a development/native build for that stage ([Expo development builds](https://docs.expo.dev/develop/development-builds/introduction/)).

Time-box this to two project sessions in Sprint 3. Test one image, peak memory, first/warm latency, battery/thermal behavior over 20 scans, and airplane-mode operation. Prefer an in-process native model interface over running Python/FastAPI on the phone. A temporary phone-local server can be a developer experiment, but is not the intended app distribution. If the model is too slow, a compact banana classifier with deterministic advice may be a better offline product.

## Current boundary and risks

The repository contains folder structure and planning documents only. The application, mock mode, model integration and tests have not been implemented in this scaffold. Every feature requires implementation and recorded evidence before being marked done. See [test status](TEST_RESULTS.md).

| Risk | Response |
|---|---|
| Laptop or phone performance unknown | Benchmark 0.8B/2B with a resized single image before adding models |
| Laptop localhost inaccessible from phone | App uses laptop LAN IP; model server stays on laptop loopback; check same Wi-Fi/firewall |
| Model mistakes or unrecognized fruit | Schema validation, unknown response, visible limitations, held-out examples |
| Dataset backgrounds/cultivars differ from shops | Own-phone test set and cross-source validation |
| External API unavailable | Timeout + visible cache/unavailable status; banana scan remains usable |
| Colab session/GPU unavailable | Save results frequently and continue laptop baseline; record unavailable hardware |
| Feature growth overwhelms course | Finish core before MCP/RAG experiments; time-box training/agents/on-device work |

## First working sessions

1. Implement backend mock mode and the Android UI, then verify permission, photo upload, history, and network settings.
2. Install/select local Qwen, switch to real mode, and inspect a real banana response. Record hardware and runtime.
3. Open Colab notebook; run the first licensed image and save result/environment evidence.
4. Add actual LangChain tool invocation and collect the Sprint 1 smoke set.
5. Rehearse the Sprint 1 demo against its acceptance checklist, listing incomplete work honestly.
