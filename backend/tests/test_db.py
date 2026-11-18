import sqlite3
from datetime import UTC, datetime, timedelta

import pytest
from pydantic import ValidationError

from app.db import (
    delete_scan,
    find_guide_points,
    find_scans,
    get_latest_guide,
    get_scan,
    init_db,
    insert_guide,
    list_scans,
    migrate,
    save_scan,
    seed_sample_scans,
)
from app.db.guides import GuideIn
from app.schemas import ScanCreate

NOW = datetime(2026, 11, 1, 12, 0, tzinfo=UTC)


@pytest.fixture
def conn():
    conn = init_db(":memory:")
    yield conn
    conn.close()


def guide(version: str = "1", produce: str = "banana") -> GuideIn:
    return GuideIn(
        guide_key=f"{produce}-selection",
        version=version,
        produce=produce,
        title=f"Choosing {produce}s",
        sources=[
            {
                "ref": "a",
                "title": "Source A",
                "url": "https://example.org/a",
                "accessed_at": "2026-11-01",
            }
        ],
        points=[
            {"stage": "unripe", "topic": "appearance", "text": "Green.", "source": "a"},
            {"stage": "ripe", "topic": "appearance", "text": "Yellow.", "source": "a"},
            {"stage": "any", "topic": "storage", "text": "Store dry.", "source": "a"},
        ],
    )


def scan(**overrides) -> ScanCreate:
    data = {
        "status": "assessed",
        "produce": "banana",
        "ripeness": "ripe",
        "visible_condition": "no_obvious_defects",
        "observations": ["Yellow peel."],
        "selection_note": "Looks ripe.",
        "limitations": ["Firmness unknown."],
        "guide": None,
        "inference": {"mode": "mock", "model": None, "duration_ms": 0},
    }
    return ScanCreate(**{**data, **overrides})


def test_migrate_sets_version_and_is_idempotent(conn):
    assert conn.execute("PRAGMA user_version").fetchone()[0] == 3
    assert migrate(conn) == 3
    assert conn.execute("PRAGMA foreign_keys").fetchone()[0] == 1


def test_save_and_get_round_trip(conn):
    stored = save_scan(conn, scan(), created_at=NOW)
    assert stored.created_at == "2026-11-01T12:00:00.000Z"
    assert get_scan(conn, stored.id) == stored
    assert get_scan(conn, "missing") is None


def test_list_scans_newest_first_with_total(conn):
    for hours in (3, 1, 2):
        save_scan(
            conn, scan(), scan_id=f"s{hours}", created_at=NOW - timedelta(hours=hours)
        )
    items, total = list_scans(conn, limit=2)
    assert total == 3
    assert [item.id for item in items] == ["s1", "s2"]


def test_find_scans_applies_every_filter(conn):
    save_scan(conn, scan(), scan_id="ripe_new", created_at=NOW)
    save_scan(conn, scan(), scan_id="ripe_old", created_at=NOW - timedelta(days=10))
    save_scan(
        conn,
        scan(ripeness="overripe", visible_condition="minor_defects"),
        scan_id="over",
        created_at=NOW,
    )

    assert [s.id for s in find_scans(conn, ripeness="ripe")] == ["ripe_new", "ripe_old"]
    recent = find_scans(conn, ripeness="ripe", since=NOW - timedelta(days=7))
    assert [s.id for s in recent] == ["ripe_new"]
    assert [s.id for s in find_scans(conn, visible_condition="minor_defects")] == [
        "over"
    ]
    assert find_scans(conn, ripeness="unripe") == []
    assert len(find_scans(conn, limit=1)) == 1


def test_find_scans_rejects_unknown_labels(conn):
    with pytest.raises(ValueError, match="ripeness must be one of"):
        find_scans(conn, ripeness="yellow")


def test_status_rules_are_validated():
    with pytest.raises(ValidationError):
        scan(status="unclear")  # unclear results cannot carry labels
    with pytest.raises(ValidationError):
        scan(ripeness=None, visible_condition=None)  # assessed needs a label
    with pytest.raises(ValidationError):
        scan(inference={"mode": "mock", "model": "qwen", "duration_ms": 0})


def test_database_rejects_values_outside_vocabulary(conn):
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute(
            "INSERT INTO scans (id, created_at, status, ripeness, observations_json,"
            " selection_note, limitations_json, inference_mode, duration_ms)"
            " VALUES ('x', '2026-11-01T00:00:00.000Z', 'assessed', 'yellow', '[]',"
            " 'note', '[]', 'mock', 0)"
        )


def test_latest_guide_version_and_stage_filter(conn):
    insert_guide(conn, guide("1"))
    insert_guide(conn, guide("10"))
    assert get_latest_guide(conn, "banana-selection").version == "10"

    points = find_guide_points(conn, "banana-selection", stage="ripe")
    assert [p.text for p in points] == ["Yellow.", "Store dry."]
    assert points[0].source.url == "https://example.org/a"
    storage = find_guide_points(conn, "banana-selection", topic="storage")
    assert [p.text for p in storage] == ["Store dry."]
    assert find_guide_points(conn, "unknown-guide") == []
    with pytest.raises(ValueError):
        find_guide_points(conn, "banana-selection", stage="green")


def test_scan_guide_reference_is_resolved_and_protected(conn):
    insert_guide(conn, guide())
    stored = save_scan(conn, scan(guide={"id": "banana-selection", "version": "1"}))
    assert get_scan(conn, stored.id).guide.version == "1"
    with pytest.raises(sqlite3.IntegrityError):
        with conn:
            conn.execute("DELETE FROM produce_guides")
    with pytest.raises(ValueError, match="unknown guide"):
        save_scan(conn, scan(guide={"id": "banana-selection", "version": "2"}))


ITEMS = ["banana", "apple", "tomato"]


@pytest.mark.parametrize("produce", ITEMS)
def test_scan_keeps_item_and_guide_round_trip(conn, produce):
    insert_guide(conn, guide(produce=produce))
    stored = save_scan(
        conn,
        scan(produce=produce, guide={"id": f"{produce}-selection", "version": "1"}),
    )
    loaded = get_scan(conn, stored.id)
    assert loaded.produce == produce
    assert loaded.guide.id == f"{produce}-selection"
    assert loaded.guide.version == "1"
    listed, total = list_scans(conn)
    assert total == 1
    assert listed[0].produce == produce
    assert listed[0].guide.id == f"{produce}-selection"


@pytest.mark.parametrize(
    ("produce", "guide_of"),
    [("banana", "apple"), ("apple", "tomato"), ("tomato", "banana")],
)
def test_scan_rejects_guide_of_another_item(conn, produce, guide_of):
    insert_guide(conn, guide(produce=guide_of))
    with pytest.raises(ValueError, match="does not match"):
        save_scan(
            conn,
            scan(
                produce=produce, guide={"id": f"{guide_of}-selection", "version": "1"}
            ),
        )
    assert list_scans(conn)[1] == 0


def test_guide_points_must_cite_known_sources(conn):
    bad = guide()
    bad.points[0].source = "missing"
    with pytest.raises(ValueError, match="unknown sources"):
        insert_guide(conn, bad)


def test_delete_scan(conn):
    stored = save_scan(conn, scan())
    assert delete_scan(conn, stored.id) is True
    assert delete_scan(conn, stored.id) is False


def test_sample_scans_load_once_as_mock(conn):
    assert seed_sample_scans(conn, now=NOW) == 10
    assert seed_sample_scans(conn, now=NOW) == 0
    items, total = list_scans(conn, limit=100)
    assert total == 10
    assert all(item.inference.mode == "mock" for item in items)
    assert (
        len(find_scans(conn, ripeness="overripe", since=NOW - timedelta(days=7))) == 2
    )
