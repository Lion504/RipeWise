"""Persistence regressions using only isolated memory and temporary databases."""

import json
import sqlite3
from datetime import UTC, datetime

import pytest
from pydantic import ValidationError

from app.db import (
    connect,
    find_guide_points,
    get_latest_guide,
    get_scan,
    init_db,
    migrate,
    save_scan,
    seed_guides,
)
from app.db.connection import MIGRATIONS_DIR
from app.db.facts import FactsCacheEntry, get_cached_facts, upsert_cached_facts
from app.db.seed import GUIDES_DIR
from app.schemas import ScanCreate

FETCHED = "2026-11-01T12:00:00.000Z"
EXPIRES = "2026-11-02T12:00:00.000Z"


def assessment(**changes):
    return ScanCreate(
        **{
            "status": "assessed",
            "produce": "banana",
            "ripeness": "ripe",
            "visible_condition": "no_obvious_defects",
            "observations": ["Mostly yellow peel."],
            "selection_note": "Visible peel suggests a ripe banana.",
            "limitations": [],
            "guide": None,
            "inference": {"mode": "model", "model": "qwen3.5-0.8b", "duration_ms": 12},
            **changes,
        }
    )


def facts_data():
    return {
        "produce": "banana",
        "basis_g": 100,
        "nutrients": {
            "energy_kcal": 96,
            "fat_g": 0.2,
            "sugars_g": 17.2,
            "carbohydrates_g": 22,
            "protein_g": 1,
        },
        "source": {
            "provider": "fruityvice",
            "url": "https://www.fruityvice.com/api/fruit/banana",
        },
        "fetched_at": FETCHED,
        "expires_at": EXPIRES,
    }


def legacy_database(path):
    """Create the actual old schema, without running newer migrations."""
    conn = connect(path)
    conn.executescript(
        (MIGRATIONS_DIR / "0001_initial.sql").read_text() + "\nPRAGMA user_version = 1;"
    )
    return conn


def insert_raw_cache(conn, produce="banana"):
    data = facts_data()
    payload = {key: data[key] for key in ("basis_g", "nutrients", "source")}
    conn.execute(
        "INSERT INTO facts_cache VALUES (?, ?, ?, ?, ?)",
        (produce, "fruityvice", json.dumps(payload), FETCHED, EXPIRES),
    )


def insert_null_key(conn, table):
    if table == "facts_cache":
        insert_raw_cache(conn, produce=None)
    else:
        conn.execute(
            "INSERT INTO scans (id, created_at, status, produce, ripeness,"
            " visible_condition, observations_json, selection_note, limitations_json,"
            " inference_mode, model, duration_ms)"
            " VALUES (NULL, ?, 'assessed', 'banana', 'ripe', 'no_obvious_defects',"
            " '[]', 'Yellow peel.', '[]', 'model', 'qwen3.5-0.8b', 12)",
            (FETCHED,),
        )


def test_upgrade_preserves_assessment_cache_and_guide_reference(tmp_path):
    path = tmp_path / "legacy.db"
    conn = legacy_database(path)
    try:
        old_seeds = tmp_path / "old-guides"
        old_seeds.mkdir()
        (old_seeds / "banana-selection-v1.json").write_text(
            (GUIDES_DIR / "banana-selection-v1.json").read_text()
        )
        assert seed_guides(conn, old_seeds) == 1
        stored = save_scan(
            conn,
            assessment(guide={"id": "banana-selection", "version": "1"}),
            scan_id="real_scan",
            created_at=datetime(2026, 11, 1, 12, tzinfo=UTC),
        )
        insert_raw_cache(conn)
        conn.commit()
        before = {
            table: [tuple(row) for row in conn.execute(f"SELECT * FROM {table}")]
            for table in (
                "scans",
                "facts_cache",
                "produce_guides",
                "guide_sources",
                "guide_points",
            )
        }
        assert migrate(conn) == 3
        assert migrate(conn) == 3
        for table, rows in before.items():
            assert [
                tuple(row) for row in conn.execute(f"SELECT * FROM {table}")
            ] == rows
        assert get_scan(conn, "real_scan") == stored
        assert get_cached_facts(conn, "banana").nutrients.energy_kcal == 96
        assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
        assert seed_guides(conn) == 3
        assert seed_guides(conn) == 0
        assert get_latest_guide(conn, "banana-selection").version == "2"
        assert get_latest_guide(conn, "apple-selection").version == "1"
        assert get_latest_guide(conn, "tomato-selection").version == "1"
        assert get_scan(conn, "real_scan").guide.version == "1"
        with pytest.raises(sqlite3.IntegrityError):
            with conn:
                conn.execute("DELETE FROM produce_guides")
    finally:
        conn.close()
    conn = init_db(path)
    try:
        assert get_scan(conn, "real_scan") == stored
        assert get_cached_facts(conn, "banana").fetched_at == FETCHED
    finally:
        conn.close()


@pytest.mark.parametrize("upgrade", [False, True], ids=["fresh", "upgraded"])
@pytest.mark.parametrize("table", ["scans", "facts_cache"])
def test_null_identity_rejected_on_fresh_and_upgraded_database(
    tmp_path, upgrade, table
):
    conn = legacy_database(tmp_path / "identity.db") if upgrade else init_db(":memory:")
    try:
        if upgrade:
            migrate(conn)
        with pytest.raises(sqlite3.IntegrityError):
            with conn:
                insert_null_key(conn, table)
        assert conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] == 0
    finally:
        conn.close()


@pytest.mark.parametrize("table", ["scans", "facts_cache"])
def test_invalid_legacy_identity_rolls_back_upgrade_without_data_loss(tmp_path, table):
    conn = legacy_database(tmp_path / f"invalid-legacy-{table}.db")
    try:
        legacy_seeds = tmp_path / f"legacy-seeds-{table}"
        legacy_seeds.mkdir(exist_ok=True)
        (legacy_seeds / "banana-selection-v1.json").write_text(
            (GUIDES_DIR / "banana-selection-v1.json").read_text()
        )
        seed_guides(conn, legacy_seeds)
        save_scan(conn, assessment(), scan_id="keep_me")
        insert_raw_cache(conn)
        insert_null_key(conn, table)
        conn.commit()
        before = list(conn.iterdump())
        with pytest.raises(sqlite3.IntegrityError):
            migrate(conn)
        assert conn.execute("PRAGMA user_version").fetchone()[0] == 1
        assert not conn.in_transaction
        assert list(conn.iterdump()) == before
        assert get_scan(conn, "keep_me").inference.model == "qwen3.5-0.8b"
        assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
    finally:
        conn.close()


@pytest.mark.parametrize("dimension", ["ripeness", "visible_condition"])
@pytest.mark.parametrize("limitations", [[], [""], [" \t "]])
def test_partial_assessment_requires_nonblank_limitation(dimension, limitations):
    with pytest.raises(ValidationError):
        assessment(**{dimension: None}, limitations=limitations)


@pytest.mark.parametrize("dimension", ["ripeness", "visible_condition"])
def test_partial_assessment_with_explanation_round_trips(dimension):
    conn = init_db(":memory:")
    try:
        stored = save_scan(
            conn,
            assessment(**{dimension: None}, limitations=[f"{dimension} is obscured."]),
        )
        assert get_scan(conn, stored.id) == stored
        assert getattr(stored, dimension) is None
        # Fully determined assessments need not invent an uncertainty message.
        assert assessment().limitations == []
    finally:
        conn.close()


def test_actual_seed_separates_limited_spotting_from_advanced_ripeness():
    conn = init_db(":memory:")
    try:
        seed_guides(conn)
        points = {
            stage: find_guide_points(
                conn, "banana-selection", stage=stage, topic="appearance"
            )
            for stage in ("unripe", "ripe", "overripe")
        }
        ripe = " ".join(p.text for p in points["ripe"]).lower()
        overripe = " ".join(p.text for p in points["overripe"]).lower()
        assert "brown" in ripe and ("speck" in ripe or "spot" in ripe)
        assert "extensive" in overripe or "most of the peel" in overripe
        assert "small brown specks" not in overripe
        assert "has not started ripening" not in " ".join(
            p.text for p in points["unripe"]
        )
        assert all(
            p.source.url.startswith("https://")
            for rows in points.values()
            for p in rows
        )
    finally:
        conn.close()


def test_cache_upsert_round_trip_and_persistence(tmp_path):
    path = tmp_path / "cache.db"
    conn = init_db(path)
    entry = FactsCacheEntry(**facts_data())
    try:
        assert get_cached_facts(conn, "banana") is None
        assert upsert_cached_facts(conn, entry) == entry
    finally:
        conn.close()
    conn = init_db(path)
    try:
        assert get_cached_facts(conn, "banana") == entry
        replacement = facts_data()
        replacement["nutrients"]["energy_kcal"] = 97
        replacement["fetched_at"] = EXPIRES
        replacement["expires_at"] = "2026-11-03T12:00:00.000Z"
        expected = FactsCacheEntry(**replacement)
        assert upsert_cached_facts(conn, expected) == expected
        assert get_cached_facts(conn, "banana") == expected
        assert conn.execute("SELECT COUNT(*) FROM facts_cache").fetchone()[0] == 1
    finally:
        conn.close()


@pytest.mark.parametrize(
    "fault", ["expiry", "nonfinite", "missing_nutrient", "numeric_string", "boolean"]
)
def test_invalid_cache_replacement_preserves_saved_values_and_timestamps(fault):
    conn = init_db(":memory:")
    try:
        original = FactsCacheEntry(**facts_data())
        upsert_cached_facts(conn, original)
        before = tuple(conn.execute("SELECT * FROM facts_cache").fetchone())
        candidate = FactsCacheEntry(**facts_data())
        # Model instances can be changed after initial validation. Writes must
        # validate again before replacing a previously useful cache entry.
        if fault == "expiry":
            candidate.expires_at = candidate.fetched_at
        elif fault == "nonfinite":
            candidate.nutrients.energy_kcal = float("nan")
        elif fault == "numeric_string":
            candidate.nutrients.energy_kcal = "96"
        elif fault == "boolean":
            candidate.nutrients.energy_kcal = True
        else:
            del candidate.nutrients.protein_g
        with pytest.raises(ValidationError):
            upsert_cached_facts(conn, candidate)
        assert tuple(conn.execute("SELECT * FROM facts_cache").fetchone()) == before
        assert get_cached_facts(conn, "banana") == original
    finally:
        conn.close()
