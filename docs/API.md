# API contract

Version 1 specification for the Android-to-FastAPI interface, implemented in `backend/app/`. Responses use JSON except the photo-upload request. Field names and labels are shared with [ASSESSMENT_LABELS](ASSESSMENT_LABELS.md).

Persistence and guide-version mappings are defined in [DATABASE](DATABASE.md); backend architectural details are documented in [BACKEND](BACKEND.md).

## Endpoints

| Method and path                | Request                                                            | Success response                                                                              |
| ------------------------------ | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `GET /health`                  | None                                                               | `200`: `{"status":"ok","model_mode":"mock"}`; backend availability only, not model readiness  |
| `POST /api/v1/scans`           | Multipart photo request below                                      | `200`: saved scan object                                                                      |
| `GET /api/v1/scans`            | `limit` (default 20, range 1–100), `offset` (default 0, minimum 0) | `200`: `{"items":[],"total":0,"limit":20,"offset":0}`; newest first, ID breaks timestamp ties |
| `GET /api/v1/scans/{id}`       | Scan ID                                                            | `200`: saved scan object                                                                      |
| `DELETE /api/v1/scans/{id}`    | Scan ID                                                            | `204`: empty body; unknown ID returns `404`                                                   |
| `GET /api/v1/guides/{produce}` | `produce`: `banana`, `apple` or `tomato`                           | `200`: reviewed guide object                                                                  |
| `GET /api/v1/facts/{produce}`  | Supports `banana`, `apple`, `tomato`                               | `200`: nutrition reference and availability state                                             |
| `GET /api/v1/recipes`          | `produce`, `stage`, optional `notes` and `limit`; see below         | `200`: recipes for that item and stage, with a short `suggestion`                             |

History items use the same scan shape as the create response. The first version stores assessment records without retaining uploaded photos. Technical failures do not create scan records; `unclear` and `unsupported` assessments do.

Model inference has one aggregate deadline across its model calls (two passes, the guide call, plus one retry of a pass if its answer is invalid), defaulting to 85 seconds (`MODEL_TIMEOUT_SECONDS`, finite and greater than zero but below 90). Automatic model-client retries are disabled. This budget is below the phone's 90-second scan deadline; it does not include upload time or guarantee the complete HTTP request finishes within 90 seconds.

## Recipe suggestions

`GET /api/v1/recipes` returns recipes for one scan result. Call it only for an `assessed` scan: pass the scan's `produce` as `produce` and its `ripeness` as `stage`. Skip it for `unclear` and `unsupported` scans, whose `ripeness` is `null`.

| Query     | Rule                                                                                       |
| --------- | ------------------------------------------------------------------------------------------ |
| `produce` | Required: `banana`, `apple` or `tomato`                                                    |
| `stage`   | Required: `unripe`, `turning`, `ripe` or `overripe` (the scan's `ripeness`)                |
| `notes`   | Optional, at most 500 characters; ranks the matching recipes, never adds other stages      |
| `limit`   | Optional, 1–10, default 3                                                                  |

A missing or invalid value returns `422` with the `INVALID_REQUEST` error shape.

| Response field | Meaning                                                                                                   |
| -------------- | --------------------------------------------------------------------------------------------------------- |
| `produce`      | Echo of the request                                                                                       |
| `stage`        | Echo of the request                                                                                       |
| `suggestion`   | One or two sentences naming some of the returned recipes                                                  |
| `generated_by` | `model` when the model wrote `suggestion`; `template` in mock mode, on a model failure, or when the reply failed its checks |
| `retrieval`    | `filter` without notes; with notes `keyword`, or `embedding` when an embedding server is configured      |
| `count`        | Number of recipes returned                                                                                |
| `recipes`      | Recipes for exactly this `produce` and `stage`: `id`, `produce`, `name`, `stage`, `time`, `serves`, `why_this_stage`, `ingredients`, `steps`, and `score` when notes ranked them |
| `note`         | Fixed text: the recipes are about taste and texture, not food safety                                      |

A model suggestion is shown only if it names at least one returned recipe, does not name another recipe from the corpus (its name's key words together and in order), gives no food-safety verdict, has no unfinished thinking text and stays under 60 words. Otherwise `suggestion` is the template sentence. The recipes are returned either way.

## Photo request

`POST /api/v1/scans` uses `multipart/form-data`:

| Field              | Rule                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------- |
| `image`            | Required JPEG or PNG; maximum 10 MiB (10,485,760 bytes) and 20 million decoded pixels |
| `expected_produce` | Optional; one of `banana`, `apple`, `tomato`; other values → `422 INVALID_REQUEST`    |

We validate the decoded image and dimensions, not just its filename or declared type. `expected_produce` supplies context and never overrides recognition. Multiple fruit with no clear single target produce an `unclear` result.

## Scan response

Illustrative example, not a measured model result:

```json
{
  "id": "scan_123",
  "created_at": "2026-11-01T10:00:00Z",
  "status": "assessed",
  "produce": "banana",
  "ripeness": "ripe",
  "visible_condition": null,
  "observations": [
    "The peel looks mostly yellow."
  ],
  "selection_note": "The photo suggests a ripe banana.",
  "limitations": [
    "Visible condition (bruises, decay) is not checked by this model.",
    "Firmness, taste and inside quality cannot be judged from a photo."
  ],
  "guide": { "id": "banana-selection", "version": "1" },
  "inference": {
    "mode": "model",
    "model": "qwen3.5-0.8b + ripeness add-ons r29",
    "duration_ms": 2400
  }
}
```

All keys are required. IDs are opaque strings; timestamps are UTC RFC 3339 strings. Observations and limitations are arrays of nonblank strings; `selection_note` is a nonblank string describing evidence or explaining why another photo is needed. Missing or invalid model-owned fields return `502 INVALID_MODEL_RESPONSE` before storage, without exposing raw model output.

| Field                           | Allowed values and rules                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------------------ |
| `status`                        | `assessed`, `unclear`, `unsupported`                                                       |
| `produce`                       | `banana`, `apple`, `tomato` or `null`; never inferred from the expected-produce hint alone |
| `ripeness`, `visible_condition` | Enums defined in ASSESSMENT_LABELS, or `null`                                                  |
| `guide`                         | Reviewed guide ID/version, or `null` when no guide was used; assigned by the backend       |
| `inference.mode`                | `model` or `mock`; mock results must remain visibly marked in the UI/history               |
| `inference.model`               | Exact served model ID; `null` in mock mode                                                 |
| `inference.duration_ms`         | Nonnegative integer measuring inference processing, not total phone-to-result latency      |

`assessed` requires a recognized supported item and at least one determined assessment label. An undetermined dimension remains `null` with a limitation. `unclear` means recognition or assessment is insufficient; both assessment labels are `null`, while `produce` may be set if recognizable. `unsupported` means the image clearly contains no supported target; `produce`, both assessment labels and `guide` are `null`.

Model scans use two passes (see [BACKEND](BACKEND.md#the-4-step-scan-process)). The first names the fruit and the second gives its stage:

- `visible_condition` is always `null`; a limitation says condition is not checked.
- The model names `none`: status `unsupported`. The model names `unclear`, or the stage is `unclear`: status `unclear` (the stage case keeps `produce` set).
- Add-on stages map to the four ripeness values as listed in [ASSESSMENT_LABELS](ASSESSMENT_LABELS.md#per-fruit-stages). Apple and tomato scans never return `overripe`.
- `expected_produce` is not sent to the model. If it differs from the fruit in the photo, a limitation says what the photo looks like.
- Observations, `selection_note` and limitations are fixed texts per fruit and stage.
- For an assessed scan the backend makes a third model call that fetches the guide with the `get_produce_guide` tool. If that call is missing or invalid, or fails, the backend looks the guide up itself. The response is the same either way. `MODEL_SCAN_GUIDE_TOOL=false` skips the call.
- `MODEL_SCAN_FLOW=graph` runs the same model calls as LangGraph agents instead of one function (see [BACKEND.md](BACKEND.md#multi-agent-scan-flow-model_scan_flowgraph)). The response is the same either way; the default is `pipeline`.

All three assessment statuses return HTTP `200`. Invalid model output is a technical failure rather than an invented `unclear` assessment.

## Guide response

A guide contains `id`, `version`, `produce`, `title`, `points` (array of strings), and `sources` (array of objects with `title`, `url` and `accessed_at` date). Source URLs must come from our reviewed guide records. Scan history retains the guide version used for that assessment.

## Nutrition facts

We use [Fruityvice](https://www.fruityvice.com/) for the optional nutrition card. The backend calls the provider without an API key and caches validated results in SQLite. Provider values describe a reference amount of **100 g**, not the photographed fruit or its freshness. The provider accepts contributed data and does not guarantee error-free values.

### External API example

This public request succeeded without credentials on 1 November 2026:

```sh
curl --fail --max-time 5 https://www.fruityvice.com/api/fruit/banana
```

Observed provider response:

```json
{
  "name": "Banana",
  "id": 1,
  "family": "Musaceae",
  "order": "Zingiberales",
  "genus": "Musa",
  "nutritions": {
    "calories": 96,
    "fat": 0.2,
    "sugar": 17.2,
    "carbohydrates": 22.0,
    "protein": 1.0
  }
}
```

This earlier request verifies the provider endpoint only. The backend now implements provider requests and the four availability states below using validated cache storage. We preserve attribution and show these values as reference nutrition.

### RipeWise response contract

Android calls `GET /api/v1/facts/banana` separately from the photo scan. Proposed normalized response; timestamps are illustrative:

```json
{
  "produce": "banana",
  "status": "live",
  "basis_g": 100,
  "nutrients": {
    "energy_kcal": 96,
    "fat_g": 0.2,
    "sugars_g": 17.2,
    "carbohydrates_g": 22.0,
    "protein_g": 1.0
  },
  "source": {
    "provider": "fruityvice",
    "url": "https://www.fruityvice.com/api/fruit/banana"
  },
  "fetched_at": "2026-11-01T10:00:00.000Z",
  "expires_at": "2026-11-02T10:00:00.000Z"
}
```

All keys are required. Nutrient values are finite, nonnegative numbers in the units shown by the field names. We map provider `calories`, `fat`, `sugar`, `carbohydrates` and `protein` to these fields; missing required values invalidate a provider response rather than becoming zero.

| Status        | Meaning                                                               |
| ------------- | --------------------------------------------------------------------- |
| `live`        | Provider lookup succeeded and the validated result was cached         |
| `cached`      | Existing cache entry has not expired                                  |
| `stale`       | Refresh failed; a previously validated but expired entry is available |
| `unavailable` | Provider lookup failed and no valid saved entry exists                |

For `unavailable`, `nutrients`, `fetched_at` and `expires_at` are `null`; the source still identifies the configured provider. These four availability states return HTTP `200`. Unsupported produce returns `404` with the standard error envelope.

## Errors

Every non-success response uses this shape, including request-validation errors:

```json
{
  "error": {
    "code": "MODEL_UNAVAILABLE",
    "message": "The model service is unavailable. Please try again.",
    "retryable": true
  }
}
```

| HTTP  | Code                       | Meaning                                                   | Retryable |
| ----- | -------------------------- | --------------------------------------------------------- | --------- |
| `413` | `IMAGE_TOO_LARGE`          | Byte or decoded-pixel limit exceeded                      | false     |
| `415` | `UNSUPPORTED_IMAGE_FORMAT` | Image format is not JPEG/PNG                              | false     |
| `422` | `INVALID_REQUEST`          | Missing/invalid field, pagination value, or corrupt image | false     |
| `404` | `NOT_FOUND`                | Scan, guide or supported produce does not exist           | false     |
| `502` | `INVALID_MODEL_RESPONSE`   | Model response cannot be validated                        | true      |
| `503` | `MODEL_UNAVAILABLE`        | Model service cannot be reached                           | true      |
| `504` | `MODEL_TIMEOUT`            | Model request exceeded its timeout                        | true      |
| `500` | `INTERNAL_ERROR`           | Unexpected backend or persistence failure                 | false     |

Error messages must not expose keys, stack traces or raw model-server details. `retryable` permits a manual retry; it does not trigger an automatic retry loop.
