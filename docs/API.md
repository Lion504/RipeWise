# API

Version 1 contract between the phone app and the FastAPI backend in `backend/app/`. All responses are JSON except the photo upload. Storage is in [DATABASE.md](DATABASE.md) and backend internals are in [BACKEND.md](BACKEND.md).

## Endpoints

| Method and path | Purpose | Status codes |
| --- | --- | --- |
| `GET /health` | Backend availability and inference mode (`mock` or `model`). Does not check model readiness. | `200` |
| `POST /api/v1/scans` | Assess a photo. Saves the result to history. | `200`, `413`, `415`, `422`, `502`, `503`, `504`, `500` |
| `GET /api/v1/scans` | Scan history, newest first. Query: `limit` (default 20, 1–100), `offset` (default 0). | `200`, `422` |
| `GET /api/v1/scans/{id}` | One saved scan. | `200`, `404` |
| `DELETE /api/v1/scans/{id}` | Delete one saved scan. Empty body. | `204`, `404` |
| `GET /api/v1/guides/{produce}` | Reviewed selection guide. `produce`: `banana`, `apple` or `tomato`. | `200`, `404` |
| `GET /api/v1/facts/{produce}` | Nutrition reference for `banana`, `apple` or `tomato`, with availability status. | `200`, `404` |
| `GET /api/v1/recipes` | Recipes for one scan result, with a short suggestion. See [Recipe suggestions](#recipe-suggestions). | `200`, `422` |

Every non-success response uses the [error shape](#errors).

## Photo request

`POST /api/v1/scans` uses `multipart/form-data`.

| Field | Rule |
| --- | --- |
| `image` | Required. JPEG or PNG, at most 10 MiB (10,485,760 bytes) and 20 million decoded pixels. The backend checks the decoded image, not the file name or declared type. |
| `expected_produce` | Optional. `banana`, `apple` or `tomato`. Other values return `422`. It gives context only and never overrides recognition. |

Several fruits with no clear target give an `unclear` result.

## Scan response

Illustrative example:

```json
{
  "id": "scan_123",
  "created_at": "2026-11-01T10:00:00Z",
  "status": "assessed",
  "produce": "banana",
  "ripeness": "ripe",
  "visible_condition": null,
  "observations": ["The peel looks mostly yellow."],
  "selection_note": "The photo suggests a ripe banana.",
  "limitations": [
    "Visible condition (bruises, decay) is not checked by this model.",
    "Firmness, taste and inside quality cannot be judged from a photo."
  ],
  "guide": { "id": "banana-selection", "version": "2" },
  "inference": {
    "mode": "model",
    "model": "qwen3.5-0.8b + ripeness add-ons (release aca54eb)",
    "duration_ms": 2400
  }
}
```

All keys are required. IDs are opaque strings. Timestamps are UTC RFC 3339 strings. Observations and limitations are arrays of nonblank strings.

| Field | Allowed values |
| --- | --- |
| `status` | `assessed`, `unclear`, `unsupported` |
| `produce` | `banana`, `apple`, `tomato` or `null`. Never set from `expected_produce` alone. |
| `ripeness` | One of the [ripeness values](ASSESSMENT_LABELS.md#ripeness), or `null` |
| `visible_condition` | `null` for model scans; mock scans return a sample value |
| `guide` | Guide `id` and `version`, or `null` |
| `inference.mode` | `model` or `mock`. Mock results are marked in the UI and history. |
| `inference.model` | Served model ID, or `null` in mock mode |
| `inference.duration_ms` | Milliseconds of model inference, not total phone-to-result time |

Status rules:

- `assessed`: a supported fruit with a ripeness value.
- `unclear`: recognition or assessment is not sufficient. `ripeness` is `null`. `produce` is set when the fruit was recognized.
- `unsupported`: no banana, apple or tomato in the photo. `produce`, `ripeness` and `guide` are `null`.

All three statuses return `200`. Invalid model output is an error, not an invented `unclear` result. The backend returns `502` and saves nothing.

## Two-pass model scan

In model mode the backend makes two image questions to Qwen3.5-0.8B, each with one ripeness add-on switched on. Both use thinking off, temperature 0 and at most 64 output tokens.

1. **Pass 1 (add-on 0)** names the fruit: `banana`, `apple`, `tomato`, `none` or `unclear`.
   - `none` gives `unsupported`. `unclear` gives `unclear`.
2. **Pass 2** uses add-on 1 (banana), 2 (apple) or 3 (tomato) and names that fruit's stage. The stage maps to a ripeness value as listed in [per-fruit stages](ASSESSMENT_LABELS.md#per-fruit-stages). An `unclear` stage gives status `unclear` with `produce` set.

Other rules:

- An invalid answer is retried once. A second invalid answer returns `502`.
- Observations, `selection_note` and limitations are fixed texts per fruit and stage.
- `expected_produce` is not sent to the model. If it differs from the fruit the model names, a limitation says so.
- For an assessed scan, the model may call `get_produce_guide` to fetch the guide. If the call is missing or invalid, the backend looks up the guide itself. The response is the same either way, and this step never fails a scan. `MODEL_SCAN_GUIDE_TOOL=false` skips the call.
- All model calls share one deadline (`MODEL_TIMEOUT_SECONDS`, default 85, must be above 0 and below 90). Upload time is not included. The phone waits up to 90 seconds.
- Model server down: `503`. Deadline passed: `504`.

## Guide response

A guide has `id`, `version`, `produce`, `title`, `points` (array of strings) and `sources` (objects with `title`, `url` and `accessed_at`). Source URLs come from the reviewed guide records. Scan history keeps the guide version used for each assessment. The current guides are banana (version 2), apple (version 1) and tomato (version 1).

## Recipe suggestions

`GET /api/v1/recipes` returns recipes for one scan result. Call it only for an `assessed` scan: pass the scan's `produce` and `ripeness` as `stage`. Skip it for `unclear` and `unsupported` scans.

Query: `produce` and `stage` are required (`stage` is the scan's `ripeness`). `notes` (optional, 500 characters at most) ranks matching recipes and never adds other stages. `limit` is 1–10, default 3. A missing or invalid value returns `422`.

| Response field | Meaning |
| --- | --- |
| `produce`, `stage` | Echo of the request |
| `suggestion` | One or two sentences naming returned recipes |
| `generated_by` | `model`, or `template` in mock mode, after a failure, or when the reply failed its checks |
| `retrieval` | `filter`; with notes, `keyword` or `embedding` |
| `recipes`, `count` | Recipes for exactly this `produce` and `stage` (with `score` when notes ranked them), and their number |
| `note` | Fixed text: the recipes cover taste and texture, not food safety |

A model suggestion is shown only if it names a returned recipe, names no other recipe from the corpus, gives no food-safety verdict, has no unfinished thinking text and stays under 60 words. Otherwise the template sentence is used. The recipes are returned either way.

## Nutrition facts

`GET /api/v1/facts/{produce}` returns nutrition per 100 g from Fruityvice (`https://www.fruityvice.com/api/fruit`, no API key). The backend caches valid results in SQLite for 24 hours. Provider values describe a reference amount, not the photographed fruit or its freshness.

Each response has `produce`, `status`, `basis_g` (always 100), `nutrients` (`energy_kcal`, `fat_g`, `sugars_g`, `carbohydrates_g`, `protein_g`), `source` (`provider`, `url`), `fetched_at` and `expires_at`.

Status is `live` (provider answered, now cached), `cached` (cache entry not expired), `stale` (refresh failed; an expired entry is shown) or `unavailable` (refresh failed and no entry exists; `nutrients`, `fetched_at` and `expires_at` are `null`). All four return `200`. A provider response missing a required value is rejected, not read as zero. Unsupported produce returns `404`.

## Errors

Every error response uses this shape, including request-validation errors:

```json
{
  "error": {
    "code": "MODEL_UNAVAILABLE",
    "message": "The model service is unavailable. Please try again.",
    "retryable": true
  }
}
```

| HTTP | Code | Meaning | Retryable |
| --- | --- | --- | --- |
| `413` | `IMAGE_TOO_LARGE` | Byte or decoded-pixel limit exceeded | false |
| `415` | `UNSUPPORTED_IMAGE_FORMAT` | Not JPEG or PNG | false |
| `422` | `INVALID_REQUEST` | Missing or invalid field, pagination value or corrupt image | false |
| `404` | `NOT_FOUND` | Scan, guide or produce does not exist | false |
| `502` | `INVALID_MODEL_RESPONSE` | Model output cannot be validated | true |
| `503` | `MODEL_UNAVAILABLE` | Model server cannot be reached | true |
| `504` | `MODEL_TIMEOUT` | Model request passed its deadline | true |
| `500` | `INTERNAL_ERROR` | Unexpected backend or storage failure | false |

Messages never show keys, stack traces or raw model output. `retryable` allows a manual retry. The app does not retry automatically.

## Assessment labels

The ripeness values and how each fruit's model stages map to them are in [ASSESSMENT_LABELS.md](ASSESSMENT_LABELS.md). The labels describe visible appearance only. The API gives no freshness percentage, food-safety verdict or buying decision.

Training and test results: [MODEL_TRAINING.md](MODEL_TRAINING.md).
