"""Scan history storage and filtering."""

import json
import sqlite3
import uuid
from datetime import datetime

from app.db.connection import utc_timestamp
from app.schemas import (
    CONDITION_LABELS,
    RIPENESS_LABELS,
    STATUSES,
    GuideRef,
    Inference,
    Scan,
    ScanCreate,
)

_SELECT = """
    SELECT s.*, g.guide_key, g.version AS guide_version
    FROM scans s LEFT JOIN produce_guides g ON g.id = s.guide_id
"""


def save_scan(
    conn: sqlite3.Connection,
    scan: ScanCreate,
    *,
    scan_id: str | None = None,
    created_at: datetime | None = None,
) -> Scan:
    """Store an assessment and return it with its assigned ID and timestamp."""
    guide_id = None
    if scan.guide is not None:
        row = conn.execute(
            "SELECT id, produce FROM produce_guides WHERE guide_key = ? AND version = ?",
            (scan.guide.id, scan.guide.version),
        ).fetchone()
        if row is None:
            raise ValueError(f"unknown guide {scan.guide.id} v{scan.guide.version}")
        if row["produce"] != scan.produce:
            raise ValueError("guide produce does not match the assessed produce")
        guide_id = row["id"]

    stored = Scan(
        id=scan_id or f"scan_{uuid.uuid4().hex}",
        created_at=utc_timestamp(created_at),
        **scan.model_dump(),
    )
    with conn:
        conn.execute(
            """
            INSERT INTO scans (
                id, created_at, status, produce, ripeness, visible_condition,
                observations_json, selection_note, limitations_json, guide_id,
                inference_mode, model, duration_ms
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                stored.id,
                stored.created_at,
                stored.status,
                stored.produce,
                stored.ripeness,
                stored.visible_condition,
                json.dumps(stored.observations),
                stored.selection_note,
                json.dumps(stored.limitations),
                guide_id,
                stored.inference.mode,
                stored.inference.model,
                stored.inference.duration_ms,
            ),
        )
    return stored


def get_scan(conn: sqlite3.Connection, scan_id: str) -> Scan | None:
    row = conn.execute(f"{_SELECT} WHERE s.id = ?", (scan_id,)).fetchone()
    return _to_scan(row) if row else None


def list_scans(
    conn: sqlite3.Connection, *, limit: int = 20, offset: int = 0
) -> tuple[list[Scan], int]:
    """Return one history page, newest first, and the total number of scans."""
    rows = conn.execute(
        f"{_SELECT} ORDER BY s.created_at DESC, s.id DESC LIMIT ? OFFSET ?",
        (limit, offset),
    ).fetchall()
    total = conn.execute("SELECT COUNT(*) FROM scans").fetchone()[0]
    return [_to_scan(row) for row in rows], total


def find_scans(
    conn: sqlite3.Connection,
    *,
    ripeness: str | None = None,
    visible_condition: str | None = None,
    status: str | None = None,
    since: datetime | None = None,
    limit: int = 10,
) -> list[Scan]:
    """Return scans matching every given filter, newest first.

    Raises ValueError for labels outside the shared vocabulary, so callers can
    report the allowed values instead of silently returning nothing.
    """
    _check_label("ripeness", ripeness, RIPENESS_LABELS)
    _check_label("visible_condition", visible_condition, CONDITION_LABELS)
    _check_label("status", status, STATUSES)

    clauses, params = [], []
    for column, value in (
        ("s.ripeness", ripeness),
        ("s.visible_condition", visible_condition),
        ("s.status", status),
    ):
        if value is not None:
            clauses.append(f"{column} = ?")
            params.append(value)
    if since is not None:
        clauses.append("s.created_at >= ?")
        params.append(utc_timestamp(since))
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = conn.execute(
        f"{_SELECT} {where} ORDER BY s.created_at DESC, s.id DESC LIMIT ?",
        (*params, limit),
    ).fetchall()
    return [_to_scan(row) for row in rows]


def delete_scan(conn: sqlite3.Connection, scan_id: str) -> bool:
    with conn:
        cursor = conn.execute("DELETE FROM scans WHERE id = ?", (scan_id,))
    return cursor.rowcount > 0


def _check_label(name: str, value: str | None, allowed: frozenset[str]) -> None:
    if value is not None and value not in allowed:
        raise ValueError(f"{name} must be one of {sorted(allowed)}, not {value!r}")


def _to_scan(row: sqlite3.Row) -> Scan:
    guide = None
    if row["guide_key"] is not None:
        guide = GuideRef(id=row["guide_key"], version=row["guide_version"])
    return Scan(
        id=row["id"],
        created_at=row["created_at"],
        status=row["status"],
        produce=row["produce"],
        ripeness=row["ripeness"],
        visible_condition=row["visible_condition"],
        observations=json.loads(row["observations_json"]),
        selection_note=row["selection_note"],
        limitations=json.loads(row["limitations_json"]),
        guide=guide,
        inference=Inference(
            mode=row["inference_mode"],
            model=row["model"],
            duration_ms=row["duration_ms"],
        ),
    )
