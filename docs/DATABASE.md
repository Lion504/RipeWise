# Database design

Version 1 plan for SQLite at `backend/data/ripewise.db`, configured by the root `.env.example`. Tables and migrations are not implemented yet. The root `data/` folder is for datasets, not application storage.

## Relationships

```mermaid
erDiagram
    PRODUCE_GUIDES ||--o{ GUIDE_SOURCES : cites
    PRODUCE_GUIDES o|--o{ SCANS : informs

    PRODUCE_GUIDES {
        integer id PK
        text guide_key
        text version
        text produce
        text title
        text points_json
    }
    GUIDE_SOURCES {
        integer id PK
        integer guide_id FK
        text title
        text url
        text accessed_at
    }
    SCANS {
        text id PK
        text created_at
        text status
        text produce
        text ripeness
        text visible_condition
        text observations_json
        text selection_note
        text limitations_json
        integer guide_id FK
        text inference_mode
        text model
        integer duration_ms
    }
    FACTS_CACHE {
        text produce PK
        text provider
        text payload_json
        text fetched_at
        text expires_at
    }
```

A scan references zero or one guide version. A guide version can support multiple scans and cite multiple sources. Nutrition facts are cached independently of assessments. The [nutrition API contract](API.md#nutrition-facts) defines Fruityvice lookup and cache states.

## Tables and constraints

All columns are required (`NOT NULL`) except the nullable scan fields listed below. JSON columns store valid JSON text; the backend validates their expected structure.

| Table            | Purpose                          | Constraints                                                                                                                         |
| ---------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `produce_guides` | Reviewed selection guidance      | Integer primary key; unique `(guide_key, version)`; `points_json` is an array of strings                                            |
| `guide_sources`  | Sources cited by a guide version | Integer primary key; `guide_id` references `produce_guides.id`; unique `(guide_id, url)`                                            |
| `scans`          | Assessment history               | Opaque text primary key; status and labels follow the API; `duration_ms >= 0`                                                       |
| `facts_cache`    | External nutrition facts         | `produce` is the primary key; one provider per produce initially; `payload_json` is an object; expiry must be later than fetch time |

For `scans`, `produce`, `ripeness`, `visible_condition`, `guide_id` and `model` are nullable. `observations_json` and `limitations_json` are arrays of strings. `selection_note` remains required even when it explains why assessment was inconclusive.

Use database `CHECK` constraints for allowed statuses, inference modes and [banana labels](BANANA_LABELS.md), while permitting the documented null values. Backend validation enforces the [API cross-field rules](API.md#scan-response): assessed results require a recognized banana and at least one assessment label; unclear/unsupported results cannot contain assessment labels; mock results have no model ID. The backend also ensures the referenced guide matches the assessed produce.

## API mapping

| API field                                  | Database representation                                                                                     |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Scan `id`, `created_at`, status and labels | Corresponding `scans` columns                                                                               |
| `observations`, `limitations`              | Decode the respective JSON arrays                                                                           |
| `guide.id`, `guide.version`                | Referenced guide's `guide_key` and `version`; both represented by API `guide: null` when `guide_id` is null |
| `inference.mode`, `.model`, `.duration_ms` | `inference_mode`, `model`, `duration_ms`                                                                    |
| Guide `points`                             | Decode `points_json`                                                                                        |
| Guide `sources`                            | Read associated `guide_sources` rows in ID order                                                            |

The API guide ID, such as `banana-selection`, is a stable key; the integer guide primary key is internal. In version 1, guide versions are positive integer strings (`"1"`, `"2"`, ...). The guide endpoint selects the highest numeric version for the configured produce guide key; scan history always reads its stored version.

For `facts_cache`, `provider` is initially `fruityvice`. `payload_json` stores the validated normalized `basis_g`, `nutrients` and `source` fields defined in the nutrition contract. Availability status is derived at request time; `fetched_at` and `expires_at` are stored in their dedicated columns. An unavailable response creates no cache row.

## Persistence rules

- Enable `PRAGMA foreign_keys = ON` on every connection.
- Store event timestamps in one fixed UTC RFC 3339 format, such as `2026-11-01T10:00:00.000Z`. Source `accessed_at` is a `YYYY-MM-DD` date.
- Preserve published guide versions and their sources. A guidance change creates a new version instead of rewriting history.
- Restrict deletion of guides referenced by scans. Deleting an unreferenced guide can cascade to its sources; deleting a scan never deletes a guide.
- Store `assessed`, `unclear` and `unsupported` results, including explicitly marked mock results. Technical failures do not create scans.
- Do not retain uploaded images or raw model responses in application tables. Experiment outputs remain separate.
- Refresh a cache entry only after a valid provider response. An outage leaves the previous timestamps unchanged; expired data may be displayed only with an explicit stale indication.
- Use transactions when saving a guide with its sources or replacing a cache entry. Persist a scan before returning its successful API response.

Index scan history on `(created_at DESC, id DESC)` for pagination, and add indexes on both foreign-key columns. The primary and unique keys cover guide identity and produce-cache lookups.

## Implementation locations

```text
backend/
├── app/
│   └── db/                  Planned connection and query code
│       └── migrations/      Planned versioned SQL changes
└── data/
    └── ripewise.db         Local database, ignored by Git
```

These database paths will be created during backend implementation. Commit schema migrations and reviewed guide seed data, not the SQLite file. Apply migrations in order and track the current schema version with SQLite `user_version`; schema versions are separate from guide content versions.
