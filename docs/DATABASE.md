# Database design

Version 3 schema for SQLite at `backend/data/ripewise.db`, configured by the root `.env.example`. The schema, query functions, nutrition cache storage and seed loading are implemented in `backend/app/db/`. Banana guide v2 supersedes draft v1 with corrected appearance guidance and storage wording; both versions remain available so existing scan references are preserved. Guide content awaits teammate review. The root `data/` folder is for datasets, not application storage.

## Relationships

```mermaid
erDiagram
    PRODUCE_GUIDES ||--o{ GUIDE_SOURCES : cites
    PRODUCE_GUIDES ||--o{ GUIDE_POINTS : contains
    GUIDE_SOURCES ||--o{ GUIDE_POINTS : supports
    PRODUCE_GUIDES o|--o{ SCANS : informs

    PRODUCE_GUIDES {
        integer id PK
        text guide_key
        text version
        text produce
        text title
    }
    GUIDE_SOURCES {
        integer id PK
        integer guide_id FK
        text title
        text url
        text accessed_at
    }
    GUIDE_POINTS {
        integer id PK
        integer guide_id FK
        integer position
        text stage
        text topic
        text text
        integer source_id FK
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

A scan references zero or one guide version. A guide version can support multiple scans and cite multiple sources. Each guide point belongs to one ripeness stage (or `any`) and one topic and cites one source of the same guide version, so guidance can be filtered by the assessed stage. Nutrition facts are cached independently of assessments. The [nutrition API contract](API.md#nutrition-facts) defines Fruityvice lookup and cache states.

`insert_guide()` ensures that each guide point references a source belonging to the same guide version. The SQL foreign keys ensure that the referenced guide and source exist.

## Tables and constraints

All columns are required (`NOT NULL`) except the nullable scan fields listed below. JSON columns store valid JSON text; the backend validates their expected structure.

| Table            | Purpose                          | Constraints                                                                                                                         |
| ---------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `produce_guides` | Reviewed selection guidance      | Integer primary key; unique `(guide_key, version)`                                                                                  |
| `guide_sources`  | Sources cited by a guide version | Integer primary key; `guide_id` references `produce_guides.id`; unique `(guide_id, url)`                                            |
| `guide_points`   | Guide statements in order        | Integer primary key; unique `(guide_id, position)`; `stage` is a ripeness label or `any`; `topic` is `appearance`, `storage`, `uses` or `defects`; `source_id` references `guide_sources.id` |
| `scans`          | Assessment history               | Opaque text primary key; status and labels follow the API; `duration_ms >= 0`                                                       |
| `facts_cache`    | External nutrition facts         | `produce` is the primary key; one provider per produce initially; `payload_json` is an object; expiry must be later than fetch time |

For `scans`, `produce`, `ripeness`, `visible_condition`, `guide_id` and `model` are nullable. `observations_json` and `limitations_json` are arrays of strings. `selection_note` remains required even when it explains why assessment was inconclusive.

Use database `CHECK` constraints for allowed statuses, inference modes and [assessment labels](ASSESSMENT_LABELS.md), while permitting the documented null values. Backend validation enforces the [API cross-field rules](API.md#scan-response): assessed results require a recognized supported item and at least one assessment label; unclear/unsupported results cannot contain assessment labels; mock results have no model ID. The backend also ensures the referenced guide matches the assessed produce.

## API mapping

| API field                                  | Database representation                                                                                     |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Scan `id`, `created_at`, status and labels | Corresponding `scans` columns                                                                               |
| `observations`, `limitations`              | Decode the respective JSON arrays                                                                           |
| `guide.id`, `guide.version`                | Referenced guide's `guide_key` and `version`; both represented by API `guide: null` when `guide_id` is null |
| `inference.mode`, `.model`, `.duration_ms` | `inference_mode`, `model`, `duration_ms`                                                                    |
| Guide `points`                             | Texts of associated `guide_points` rows in `position` order                                                 |
| Guide `sources`                            | Read associated `guide_sources` rows in ID order                                                            |

The API guide ID, such as `banana-selection`, is a stable key; the integer guide primary key is internal. In version 1, guide versions are positive integer strings (`"1"`, `"2"`, ...). The guide endpoint selects the highest numeric version for the configured produce guide key; scan history always reads its stored version.

For `facts_cache`, `provider` is initially `fruityvice`. `payload_json` stores the validated normalized `basis_g`, `nutrients` and `source` fields defined in the nutrition contract. Availability status is derived at request time; `fetched_at` and `expires_at` are stored in their dedicated columns. An unavailable response creates no cache row.

`get_cached_facts(conn, produce)` returns a validated `FactsCacheEntry` or `None`. `upsert_cached_facts(conn, entry)` validates before replacing an entry transactionally. Entries require a 100 g basis, five finite nonnegative nutrient values, Fruityvice attribution and canonical UTC timestamps with expiry after fetch. Provider requests, expiry policy and availability states remain backend integration work.

## Persistence rules

- Enable `PRAGMA foreign_keys = ON` on every connection.
- Store event timestamps in one fixed UTC RFC 3339 format, such as `2026-11-01T10:00:00.000Z`. Source `accessed_at` is a `YYYY-MM-DD` date.
- Preserve published guide versions and their sources. A guidance change creates a new version instead of rewriting history.
- Restrict deletion of guides referenced by scans. Deleting an unreferenced guide can cascade to its sources; deleting a scan never deletes a guide.
- Store `assessed`, `unclear` and `unsupported` results, including explicitly marked mock results. Technical failures do not create scans.
- Do not retain uploaded images or raw model responses in application tables. Experiment outputs remain separate.
- Refresh a cache entry only after a valid provider response. An outage leaves the previous timestamps unchanged; expired data may be displayed only with an explicit stale indication.
- Use transactions when saving a guide with its sources or replacing a cache entry. Persist a scan before returning its successful API response.

Index scan history on `(created_at DESC, id DESC)`. Index the four foreign-key columns: `scans.guide_id`, `guide_sources.guide_id`, `guide_points.guide_id` and `guide_points.source_id`. The composite index on `guide_points (guide_id, stage)` covers `guide_points.guide_id`. The primary and unique keys cover guide identity and produce-cache lookups.

## Implementation locations

```text
backend/
├── app/
│   ├── schemas.py           Shared scan and guide shapes with API validation rules
│   └── db/
│       ├── connection.py    Connections, migrations, UTC timestamps
│       ├── scans.py         Save, list, filter and delete scans
│       ├── guides.py        Insert guide versions; latest guide; filter points
│       ├── facts.py         Validate, read and replace nutrition cache entries
│       ├── seed.py          Load guide files and sample scans
│       ├── migrations/      Versioned SQL changes (0001_initial.sql, ...)
│       └── seed/
│           ├── guides/          Reviewed guide versions, one JSON file each
│           └── sample_scans.json  Demo history, stored as mock results
└── data/
    └── ripewise.db         Local database, ignored by Git
```

Commit schema migrations and reviewed guide seed data, not the SQLite file. Apply migrations in order and track the current schema version with SQLite `user_version`; schema versions are separate from guide content versions.

Migration 0002 adds explicit non-null text identities while preserving existing scans, guides and cached facts. Invalid legacy null identities abort the migration without deleting records; inspect and correct the data before retrying.

Migration 0003 (`0003_multi_produce.sql`) rebuilds `produce_guides` and `scans` so `produce` accepts any non-empty identifier instead of only banana, keeping existing rows.

Run `just db-init` to create or update the database at `DATABASE_PATH` and load any new guide versions; `just db-init --samples` also loads the sample history. Both are safe to repeat. Sample scans are dated relative to the time they are loaded, so date filters keep working in demos, and they are always stored with `inference_mode = 'mock'`.

A guide seed file lists its sources with a short `ref` and cites one `ref` per point:

```json
{
  "guide_key": "banana-selection",
  "version": "1",
  "produce": "banana",
  "title": "Choosing bananas by visible appearance",
  "sources": [
    { "ref": "src1", "title": "...", "url": "https://...", "accessed_at": "2026-11-01" }
  ],
  "points": [
    { "stage": "ripe", "topic": "appearance", "text": "...", "source": "src1" }
  ]
}
```

Guide text must come from the cited sources and be reviewed by a teammate before it is committed; follow the [assessment label rules](ASSESSMENT_LABELS.md#annotation-and-output-rules).

## Model tools

`backend/app/tools.py` exposes read-only LangChain tools. `make_database_tools(conn)` returns them bound to one connection, ready for `model.bind_tools(...)`.

| Tool                | Arguments (all validated against the shared labels)                                                  | Returns                                                                                             |
| ------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `get_produce_guide` | Optional `stage` (ripeness label, default `ripe`), `topic` and `produce` (supported produce, default `banana`) | Latest guide ID/version for that produce and the matching points (stage-specific plus `any`) with source title and URL |
| `get_scan_history`  | Optional `ripeness`, `visible_condition`, `status`, `days` (1–365); `limit` (1–20, default 5)        | Matching scans, newest first, with ID, timestamp, labels, note and `sample: true` for mock records  |
| `list_supported_produce` | None | Supported produce types, each with its latest stored guide ID/version or `null` |
| `compare_scans` | `first_scan_id`, `second_scan_id` (from `get_scan_history`) | Both scan records, the labels that are the same or different, and plain sentences comparing ripeness and visible condition along the label order; unknown IDs return `found: false` and a message |
| `get_nutrition_facts` | Optional `produce` (default `banana`) | The [nutrition facts](API.md#nutrition-facts) response: values per 100 g with source and `live`/`cached`/`stale`/`unavailable` status. Async; may call Fruityvice |

Guide and history results include the applied `filters` and a `count`, so answers can be checked against stored records. Empty results add a `message` stating that nothing matched; the tools never fill gaps. The history tool tells the model to set only the filters the user asked for, and an empty result with more than one filter suggests searching again without the extra ones. Arguments outside the allowed values return an error message to the model instead of raising, so it can correct the call. Supported produce types and their guide keys come from one list, `PRODUCE_GUIDE_KEYS` in `backend/app/schemas.py`, used by the tools, the guides API and inference. The photo scan offers the model no tools; the backend attaches the stored guide itself. `SCAN_TOOL_NAMES` is kept only for the experiment runner's frozen copy of the old scan flow. The text assistant and MCP server offer every tool.
