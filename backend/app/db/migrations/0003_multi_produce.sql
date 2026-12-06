-- Migration 0003: Expand produce support beyond banana.
-- Allows produce_guides and scans to accept any valid produce identifier.

CREATE TABLE produce_guides_new (
    id INTEGER PRIMARY KEY,
    guide_key TEXT NOT NULL,
    version TEXT NOT NULL
        CHECK (version GLOB '[1-9]*' AND version NOT GLOB '*[^0-9]*'),
    produce TEXT NOT NULL CHECK (length(produce) > 0),
    title TEXT NOT NULL,
    UNIQUE (guide_key, version)
);

INSERT INTO produce_guides_new SELECT * FROM produce_guides;
DROP TABLE produce_guides;
ALTER TABLE produce_guides_new RENAME TO produce_guides;

CREATE TABLE scans_new (
    id TEXT NOT NULL PRIMARY KEY,
    created_at TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('assessed', 'unclear', 'unsupported')),
    produce TEXT CHECK (produce IS NULL OR length(produce) > 0),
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
