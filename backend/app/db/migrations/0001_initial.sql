-- Version 1 schema; see docs/DATABASE.md.

CREATE TABLE produce_guides (
    id INTEGER PRIMARY KEY,
    guide_key TEXT NOT NULL,
    version TEXT NOT NULL
        CHECK (version GLOB '[1-9]*' AND version NOT GLOB '*[^0-9]*'),
    produce TEXT NOT NULL CHECK (produce IN ('banana')),
    title TEXT NOT NULL,
    UNIQUE (guide_key, version)
);

CREATE TABLE guide_sources (
    id INTEGER PRIMARY KEY,
    guide_id INTEGER NOT NULL REFERENCES produce_guides (id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    url TEXT NOT NULL,
    accessed_at TEXT NOT NULL
        CHECK (accessed_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    UNIQUE (guide_id, url)
);

CREATE TABLE guide_points (
    id INTEGER PRIMARY KEY,
    guide_id INTEGER NOT NULL REFERENCES produce_guides (id) ON DELETE CASCADE,
    position INTEGER NOT NULL CHECK (position >= 0),
    stage TEXT NOT NULL
        CHECK (stage IN ('unripe', 'turning', 'ripe', 'overripe', 'any')),
    topic TEXT NOT NULL CHECK (topic IN ('appearance', 'storage', 'uses', 'defects')),
    text TEXT NOT NULL,
    source_id INTEGER NOT NULL REFERENCES guide_sources (id) ON DELETE CASCADE,
    UNIQUE (guide_id, position)
);

CREATE TABLE scans (
    id TEXT PRIMARY KEY,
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

CREATE TABLE facts_cache (
    produce TEXT PRIMARY KEY,
    provider TEXT NOT NULL,
    payload_json TEXT NOT NULL
        CHECK (json_valid(payload_json) AND json_type(payload_json) = 'object'),
    fetched_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    CHECK (expires_at > fetched_at)
);

CREATE INDEX scans_history ON scans (created_at DESC, id DESC);
CREATE INDEX scans_guide ON scans (guide_id);
CREATE INDEX guide_sources_guide ON guide_sources (guide_id);
CREATE INDEX guide_points_guide_stage ON guide_points (guide_id, stage);
CREATE INDEX guide_points_source ON guide_points (source_id);
