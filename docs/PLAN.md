# RipeWise project plan

Planning baseline: 30 October 2026. Runtime plan revised: 1 November 2026. Sprint weeks are relative to the supplied course outline; exact review dates are not yet supplied.

## Product and first useful result

We will help inexperienced buyers understand **visible ripeness and condition** so they can make their own produce-selection decisions. The first interaction is: open camera → photograph one banana → read the visible observations, assessment, and limitations → optionally inspect history or banana facts. A later comparison feature will show differences between two candidates.

We will explain visible differences such as peel colour, spotting, and damage. Ripeness, visible damage, and food safety are different questions. A camera cannot establish internal quality, contamination, smell, firmness, or a precise remaining shelf life. The app must be able to say "unclear" and request another photo.

End-of-course scope: reliable banana workflow plus **up to two additional produce types** (proposed apple and tomato), each with its own guide and evaluation. General fruit/vegetable coverage is the longer-term direction, not an eight-week promise.

## Architecture

The [API contract](API.md), including the [Fruityvice nutrition lookup](API.md#nutrition-facts), defines requests and results; [ASSESSMENT_LABELS](ASSESSMENT_LABELS.md) defines the shared assessment vocabulary.

```mermaid
flowchart LR
  A[Android: Expo + TypeScript] -->|Photo over local Wi-Fi| B[Python FastAPI on laptop]
  B --> L[LangChain model connector and typed tools]
  L -->|Local compatible API| C[llama.cpp server: Qwen 3.5 vision]
  L -->|Reviewed guide lookup| D
  B --> D[(SQLite: guides, scans, facts cache)]
  B -->|Optional facts lookup| E[Fruityvice external API]
  F[Colab notebook: experiments and evaluation] -->|Reviewed prompt/code + recorded evidence| G[Repository Python modules]
  G --> B
```

| Choice                           | Reason                                                                        | Boundary                                                                                                       |
| -------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Expo / React Native + TypeScript | Straightforward native Android camera UI and Bun workflow                     | Bun manages frontend dependencies; uv manages Python dependencies and environments for backend and experiments |
| Python FastAPI                   | Small image-upload API with automatic API documentation                       | Keep inference runtime replaceable behind one adapter                                                          |
| SQLite on laptop                 | Enough for a single-user school demo, easy inspection and persistence         | Phone needs laptop; offline SQLite on Android is later work                                                    |
| llama.cpp deployment runtime     | One inference engine across NVIDIA, Mac and Android                           | Platform-specific builds and acceleration; verify exact vision model and mobile binding                        |
| One small Qwen 3.5 vision model  | Can inspect images and produce structured observations without a second model | Choose size using accuracy and latency evidence                                                                |
| Static guidance lookup first     | Auditable, simple, reliable for one fruit                                     | Add LangChain tool use in Sprint 1; RAG only when source collection grows                                      |
| Photo snapshot first             | Predictable latency, easy testing and lower power use                         | Continuous video/overlays after measurements, not an initial dependency                                        |

Qwen publishes [0.8B](https://huggingface.co/Qwen/Qwen3.5-0.8B) and [2B](https://huggingface.co/Qwen/Qwen3.5-2B) vision-language checkpoints under Apache 2.0. Start with 0.8B; compare 2B if baseline errors justify the extra resource use.

## Shared runtime across Colab, Mac and Android

We train with PyTorch on Colab and deploy through **llama.cpp**, using a platform-specific build for each device.

| Environment           | Purpose                                       | Planned software                                             | Model format                                               |
| --------------------- | --------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------- |
| Colab / NVIDIA GPU    | Baseline experiments and optional fine-tuning | PyTorch + Transformers; PEFT for compatible LoRA experiments | Original checkpoint and optional adapter                   |
| Colab / NVIDIA GPU    | Validate the exported deployment model        | llama.cpp with CUDA                                          | GGUF plus matching vision component                        |
| Mac laptop            | Serve the Android demonstration               | llama.cpp with Metal                                         | Same validated GGUF and vision component                   |
| Android, stretch goal | Offline inference inside the app              | llama.cpp through `llama.rn`; CPU baseline                   | Same compatible package, subject to memory and speed tests |

[llama.cpp](https://github.com/ggml-org/llama.cpp) supports CUDA, Metal and [Android builds](https://github.com/ggml-org/llama.cpp/blob/master/docs/android.md). We must verify the engine revision bundled by the mobile binding supports our exact model.

```mermaid
flowchart TD
  A[Original Qwen checkpoint and processor] --> B[Colab: baseline evaluation]
  B --> C{Fine-tuning justified by errors?}
  C -->|No| D[Original checkpoint]
  C -->|Yes| E[Colab: train compatible LoRA adapter]
  E --> F[Merge adapter into matching base checkpoint]
  D --> G[Convert and quantize for deployment]
  F --> G
  G --> H[GGUF model and matching vision component]
  H --> I[NVIDIA: llama.cpp with CUDA]
  H --> J[Mac: llama.cpp with Metal]
  H --> K[Android: llama.rn using llama.cpp]
  I --> V[Evaluate with shared held-out photos and schema]
  J --> V
  K --> V
```

## Development method

Colab is our experiment environment; the live demo runs on the laptop and does not depend on a Colab session ([Colab resource limits](https://research.google.com/colaboratory/faq.html)).

1. **Share the experiment inputs.** Keep prompts, labels, image preparation and result schemas in version control. Notebooks import reusable modules from `experiments/`; the source modules also serve as Python deliverables.
2. **Establish a baseline.** Evaluate the original 0.8B checkpoint in Colab with GPU-compatible PyTorch/Transformers packages. Use the [evaluation method](DATASETS.md#evaluation-method) to record results.
3. **Verify deployment.** Obtain or convert GGUF weights and the matching vision component, commonly `mmproj`. Retain the processor configuration and chat template. Verify actual image input on the Mac; a text-only response does not establish vision support ([multimodal documentation](https://github.com/ggml-org/llama.cpp/blob/master/docs/multimodal.md)).
4. **Connect the application.** FastAPI uses LangChain's `ChatOpenAI` connector with the local compatible endpoint. Test structured responses and genuine model-requested tool calls separately. Keep SQLite tools independent of model-serving details.
5. **Compare runtimes.** Run the same held-out photos and settings against the original checkpoint and exported model. Measure accuracy, parsing failures, latency and memory after conversion or quantization.
6. **Fine-tune only if justified.** First verify a small adapter merge and export, including any changed vision weights. Compatible PEFT LoRA adapters can be merged with `merge_and_unload()`; direct adapter portability is not assumed ([PEFT documentation](https://huggingface.co/docs/peft/developer_guides/checkpoint)). Re-evaluate the exported model after training.
7. **Validate the product.** Record the Android-to-laptop acceptance results before attempting offline inference.

## Course knowledge with a purpose

This mapping uses the supplied course outline; detailed assessment rules remain to be confirmed.

| Course topic                       | Application                                                                                     | Planned timing / value                                                              |
| ---------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Week 1: LangChain and tool calling | Typed `get_produce_guide` tool reads SQLite; capture a real tool-call trace                     | Sprint 1; helps demonstrate stored knowledge and limits model invention             |
| Week 2: external APIs              | Optional Fruityvice banana nutrition card with source/cache status                              | Sprint 1; satisfies integration learning, does not measure freshness                |
| Week 3: MCP clients                | Small client exercise calling an existing read-only tool, if review requires it                 | Sprint 1 stretch, otherwise Sprint 2; avoid blocking the camera flow                |
| Week 4: MCP servers                | Expose the existing guide lookup through a small local MCP server; consume with LangChain       | Sprint 2; useful tool reuse, reuse same business logic                              |
| Week 5: RAG                        | Retrieve short sourced produce-selection guides for multiple produce types                      | Sprint 2; compare to SQLite lookup; do not use RAG as image classification training |
| Week 6: multi-agent systems        | Optional bounded comparison of visual assessor + guide checker                                  | Sprint 3 experiment only; retain only if error reduction justifies latency          |
| Week 7: fine-tuning and security   | Optional small classifier/LoRA experiment; image limits, key handling and malicious-input tests | Sprint 3; training depends on labeled data and baseline failures                    |
| Week 8: examination                | Reproducible Android demo, evaluation tables, known limitations, documentation                  | Sprint 3                                                                            |

Tool-calling evidence must show a model-requested call and its execution, not just an application function invocation.

## Three sprints

| Sprint | Window    | Demo outcome                                                                                                                 | Standalone backlog |
| ------ | --------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| 1      | Weeks 1–3 | Android banana photo → real local Qwen → SQLite guide/tool → result/history, plus external API success or documented blocker | Sprint 1           |
| 2      | Weeks 4–5 | More reliable banana assessment, two-photo comparison, useful MCP/RAG integration, second produce pilot                      | Sprint 2           |
| 3      | Weeks 6–8 | Tested and documented course release; measured extra produce and optional on-phone feasibility                               | Sprint 3           |

Sprint 2 includes export/quantization comparison. Sprint 3 allows at most one major stretch experiment: fine-tuning, multi-agent assessment or offline inference.

See [DATASETS](DATASETS.md) for sources, splits and metrics, and [TEST_RESULTS](TEST_RESULTS.md) for recorded evidence.

## Running entirely on a phone

The first release uses Android only for the interface and camera; it needs no on-phone model runtime. We will define a shared `analysePhoto(image)` operation and result schema so a later local implementation can reuse the camera and result screens.

```mermaid
flowchart TD
  A[Android camera and result screens] --> B[analysePhoto: common result schema]
  B --> C{Execution mode}
  C -->|Initial release: Wi-Fi| D[FastAPI on laptop]
  D --> E[LangChain tools and SQLite]
  D --> F[Local llama.cpp model server]
  C -->|Later: offline| G[llama.rn native model inference]
  G --> H[On-phone guidance lookup and result validation]
  H --> I[Local SQLite]
```

Offline mode requires local guidance lookup, validation and storage; Python FastAPI and LangChain remain on the laptop.

Time-box feasibility to two sessions in Sprint 3. Test a real image in airplane mode, peak memory, cold/warm latency and thermal behavior across 20 scans. Memory measurements must include the vision encoder, image buffers, context cache and app. Retain the laptop workflow if phone performance is inadequate; a compact classifier is a possible later alternative.

## First working sessions

1. Implement backend mock mode and the Android UI, then verify permission, photo upload, history, and network settings.
2. Set up llama.cpp on the Mac with Qwen3.5-0.8B and its matching vision component, switch to real mode, and inspect a real banana response. Record hardware, model files and runtime revision.
3. Open Colab notebook; run the first licensed image and save result/environment evidence.
4. Add actual LangChain tool invocation and select the Sprint 1 smoke set from existing datasets.
5. Rehearse the Sprint 1 demo against its acceptance checklist, listing incomplete work honestly.
