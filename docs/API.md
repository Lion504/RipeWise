# API contract

Version 1 design for the Android-to-FastAPI interface; endpoints are not implemented yet. Responses use JSON except the photo-upload request. Field names and labels are shared with [BANANA_LABELS](BANANA_LABELS.md).

Persistence and guide-version mappings are defined in [DATABASE](DATABASE.md).

## Endpoints

| Method and path | Request | Success response |
| --- | --- | --- |
| `GET /health` | None | `200`: `{"status":"ok","model_mode":"mock"}`; backend availability only, not model readiness |
| `POST /api/v1/scans` | Multipart photo request below | `200`: saved scan object |
| `GET /api/v1/scans` | `limit` (default 20, range 1–100), `offset` (default 0, minimum 0) | `200`: `{"items":[],"total":0,"limit":20,"offset":0}`; newest first, ID breaks timestamp ties |
| `GET /api/v1/scans/{id}` | Scan ID | `200`: saved scan object |
| `DELETE /api/v1/scans/{id}` | Scan ID | `204`: empty body; unknown ID returns `404` |
| `GET /api/v1/guides/banana` | None | `200`: reviewed guide object |

History items use the same scan shape as the create response. The first version stores assessment records without retaining uploaded photos. Technical failures do not create scan records; `unclear` and `unsupported` assessments do.

## Photo request

`POST /api/v1/scans` uses `multipart/form-data`:

| Field | Rule |
| --- | --- |
| `image` | Required JPEG or PNG; maximum 10 MiB (10,485,760 bytes) and 20 million decoded pixels |
| `expected_produce` | Optional; initially accepts only `banana` |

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
  "visible_condition": "minor_defects",
  "observations": [
    "The peel is mostly yellow.",
    "Small superficial scratches are visible."
  ],
  "selection_note": "The visible peel suggests a ripe banana with minor surface damage.",
  "limitations": [
    "Firmness and internal condition cannot be assessed from this photo."
  ],
  "guide": {"id": "banana-selection", "version": "1"},
  "inference": {
    "mode": "model",
    "model": "qwen3.5-0.8b",
    "duration_ms": 2400
  }
}
```

All keys are required. IDs are opaque strings; timestamps are UTC RFC 3339 strings. Observations and limitations are arrays of strings; `selection_note` is a string describing evidence or explaining why another photo is needed.

| Field | Allowed values and rules |
| --- | --- |
| `status` | `assessed`, `unclear`, `unsupported` |
| `produce` | `banana` or `null`; never inferred from the expected-produce hint alone |
| `ripeness`, `visible_condition` | Enums defined in BANANA_LABELS, or `null` |
| `guide` | Reviewed guide ID/version, or `null` when no guide was used; assigned by the backend |
| `inference.mode` | `model` or `mock`; mock results must remain visibly marked in the UI/history |
| `inference.model` | Exact served model ID; `null` in mock mode |
| `inference.duration_ms` | Nonnegative integer measuring inference processing, not total phone-to-result latency |

`assessed` requires recognized banana and at least one determined assessment label. An undetermined dimension remains `null` with a limitation. `unclear` means recognition or assessment is insufficient; both assessment labels are `null`, while `produce` may be `banana` if recognizable. `unsupported` means the image clearly contains no supported target; `produce`, both assessment labels and `guide` are `null`.

All three assessment statuses return HTTP `200`. Invalid model output is a technical failure rather than an invented `unclear` assessment.

## Guide response

A guide contains `id`, `version`, `produce`, `title`, `points` (array of strings), and `sources` (array of objects with `title`, `url` and `accessed_at` date). Source URLs must come from our reviewed guide records. Scan history retains the guide version used for that assessment.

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

| HTTP | Code | Meaning | Retryable |
| --- | --- | --- | --- |
| `413` | `IMAGE_TOO_LARGE` | Byte or decoded-pixel limit exceeded | false |
| `415` | `UNSUPPORTED_IMAGE_FORMAT` | Image format is not JPEG/PNG | false |
| `422` | `INVALID_REQUEST` | Missing/invalid field, pagination value, or corrupt image | false |
| `404` | `NOT_FOUND` | Scan or guide does not exist | false |
| `502` | `INVALID_MODEL_RESPONSE` | Model response cannot be validated | true |
| `503` | `MODEL_UNAVAILABLE` | Model service cannot be reached | true |
| `504` | `MODEL_TIMEOUT` | Model request exceeded its timeout | true |
| `500` | `INTERNAL_ERROR` | Unexpected backend or persistence failure | false |

Error messages must not expose keys, stack traces or raw model-server details. `retryable` permits a manual retry; it does not trigger an automatic retry loop.
