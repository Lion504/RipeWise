-- SQLite text primary keys need explicit NOT NULL constraints.
-- Invalid legacy identities abort the migration without deleting records.

CREATE TABLE scans_new (
    id TEXT NOT NULL PRIMARY KEY,
    created_at TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('assessed', 'unclear', 'unsupported')),
    produce TEXT CHECK (produce IS NULL OR produce IN ('banana')),
    ripeness TEXT CHECK (
        ripeness IS NULL OR ripeness IN ('unripe', 'turning', 'ripe', 'overripe')
    ),
    visible_condition TEXT CHECK (
        visible_condition IS NULL OR visible_condition IN (
            'no_obvious_defects', 'minor_defects', 'major_defects', 'possible_decay'
        )
    ),
    observations_json TEXT NOT NULL
        CHECK (json_valid(observations_json) AND json_type(observations_json) = 'array'),
    selection_note TEXT NOT NULL,
    limitations_json TEXT NOT NULL
        CHECK (json_valid(limitations_json) AND json_type(limitations_json) = 'array'),
    guide_id INTEGER REFERENCES produce_guides (id) ON DELETE RESTRICT,
    inference_mode TEXT NOT NULL CHECK (inference_mode IN ('model', 'mock')),
    model TEXT,
    duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0),
    CHECK (inference_mode = 'model' OR model IS NULL)
);

INSERT INTO scans_new SELECT * FROM scans;
DROP TABLE scans;
ALTER TABLE scans_new RENAME TO scans;

CREATE INDEX scans_history ON scans (created_at DESC, id DESC);
CREATE INDEX scans_guide ON scans (guide_id);

CREATE TABLE facts_cache_new (
    produce TEXT NOT NULL PRIMARY KEY,
    provider TEXT NOT NULL,
    payload_json TEXT NOT NULL
        CHECK (json_valid(payload_json) AND json_type(payload_json) = 'object'),
    fetched_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    CHECK (expires_at > fetched_at)
);

INSERT INTO facts_cache_new SELECT * FROM facts_cache;
DROP TABLE facts_cache;
ALTER TABLE facts_cache_new RENAME TO facts_cache;
