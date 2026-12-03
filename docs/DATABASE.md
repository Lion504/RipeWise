# Database design

Version 3 schema for SQLite at `backend/data/ripewise.db`, configured by the root `.env.example`. The schema, query functions, nutrition cache storage and seed loading are implemented in `backend/app/db/`. Each fruit has a selection guide (banana, apple, tomato). Banana guide v2 supersedes v1; both stay stored so existing scan references still resolve. The root `data/` folder is for datasets, not application storage.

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

A scan references zero or one guide version. Nutrition facts are cached separately from assessments.

## Tables

| Table | Purpose | Key columns |
| --- | --- | --- |
| `produce_guides` | Reviewed selection guide per version | `guide_key`, `version`, `produce`, `title` |
| `guide_sources` | Sources cited by one guide version | `guide_id`, `title`, `url`, `accessed_at` |
| `guide_points` | Guide statements in order | `guide_id`, `position`, `stage` (ripeness value or `any`), `topic` (`appearance`, `storage`, `uses` or `defects`), `text`, `source_id` |
| `scans` | Assessment history | `id`, `created_at`, `status`, `produce`, `ripeness`, `guide_id`, `inference_mode`, `model`, `duration_ms` |
| `facts_cache` | Nutrition per 100 g from the provider | `produce`, `payload_json`, `fetched_at`, `expires_at` |

Ripeness values are in [ASSESSMENT_LABELS.md](ASSESSMENT_LABELS.md). Each guide point cites a source of its own guide version. The API guide `id` (for example `banana-selection`) is a stable key. The guide endpoint returns the highest version. Scan history keeps the version it used.

## Persistence rules

- Uploaded photos and raw model output are not stored.
- A guide change creates a new version. Published versions are not rewritten.
- Scans that reference a guide keep that guide. Deleting a scan never deletes a guide.
- Technical failures create no scan.

## Database commands

```bash
just db-init            # create or update the database and load new guide versions
just db-init --samples  # also load sample history
```

Both commands are safe to repeat. Sample scans are dated when they load and are always stored as mock results.

## Implementation locations

- Migrations: `backend/app/db/migrations/`, numbered SQL files applied in order. The current version is tracked with SQLite `user_version`.
- Guide seed files: `backend/app/db/seed/guides/`, one JSON file per guide version. Each file lists its sources with a `ref` and cites one `ref` per point.
- Sample history: `backend/app/db/seed/sample_scans.json`.
- Code: `backend/app/db/` (connection, scans, guides, facts, seed).

Commit migrations and reviewed guide seed files. Do not commit the SQLite file.

## Model tools

The read-only tools the model and MCP server use are defined in `backend/app/tools.py`.
