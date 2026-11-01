"""Reviewed produce guides: versioned points with their sources."""

import sqlite3

from pydantic import BaseModel

from app.schemas import (
    GUIDE_STAGES,
    GUIDE_TOPICS,
    Guide,
    GuidePoint,
    GuideRef,
    GuideSource,
    GuideStage,
    GuideTopic,
    Produce,
)


class SourceIn(BaseModel):
    ref: str
    title: str
    url: str
    accessed_at: str


class PointIn(BaseModel):
    stage: GuideStage
    topic: GuideTopic
    text: str
    source: str


class GuideIn(BaseModel):
    """A guide version as written in seed files; points cite sources by `ref`."""

    guide_key: str
    version: str
    produce: Produce
    title: str
    sources: list[SourceIn]
    points: list[PointIn]


def insert_guide(conn: sqlite3.Connection, guide: GuideIn) -> int:
    """Store a new guide version with its sources and points in one transaction."""
    refs = [source.ref for source in guide.sources]
    if len(set(refs)) != len(refs):
        raise ValueError("source refs must be unique within a guide")
    unknown = {point.source for point in guide.points} - set(refs)
    if unknown:
        raise ValueError(f"points cite unknown sources: {sorted(unknown)}")

    with conn:
        guide_id = conn.execute(
            "INSERT INTO produce_guides (guide_key, version, produce, title)"
            " VALUES (?, ?, ?, ?)",
            (guide.guide_key, guide.version, guide.produce, guide.title),
        ).lastrowid
        source_ids = {}
        for source in guide.sources:
            source_ids[source.ref] = conn.execute(
                "INSERT INTO guide_sources (guide_id, title, url, accessed_at)"
                " VALUES (?, ?, ?, ?)",
                (guide_id, source.title, source.url, source.accessed_at),
            ).lastrowid
        conn.executemany(
            "INSERT INTO guide_points"
            " (guide_id, position, stage, topic, text, source_id)"
            " VALUES (?, ?, ?, ?, ?, ?)",
            [
                (guide_id, i, p.stage, p.topic, p.text, source_ids[p.source])
                for i, p in enumerate(guide.points)
            ],
        )
    return guide_id


def guide_exists(conn: sqlite3.Connection, guide_key: str, version: str) -> bool:
    row = conn.execute(
        "SELECT 1 FROM produce_guides WHERE guide_key = ? AND version = ?",
        (guide_key, version),
    ).fetchone()
    return row is not None


def get_latest_guide(conn: sqlite3.Connection, guide_key: str) -> Guide | None:
    """Return the highest numeric version of a guide in API shape."""
    row = _latest_version(conn, guide_key)
    if row is None:
        return None
    points = conn.execute(
        "SELECT text FROM guide_points WHERE guide_id = ? ORDER BY position",
        (row["id"],),
    ).fetchall()
    sources = conn.execute(
        "SELECT title, url, accessed_at FROM guide_sources"
        " WHERE guide_id = ? ORDER BY id",
        (row["id"],),
    ).fetchall()
    return Guide(
        id=row["guide_key"],
        version=row["version"],
        produce=row["produce"],
        title=row["title"],
        points=[point["text"] for point in points],
        sources=[GuideSource(**dict(source)) for source in sources],
    )


def find_guide_points(
    conn: sqlite3.Connection,
    guide_key: str,
    *,
    stage: str | None = None,
    topic: str | None = None,
) -> list[GuidePoint]:
    """Return latest-version points for a stage (plus general `any` points) and topic."""
    if stage is not None and stage not in GUIDE_STAGES:
        raise ValueError(f"stage must be one of {sorted(GUIDE_STAGES)}, not {stage!r}")
    if topic is not None and topic not in GUIDE_TOPICS:
        raise ValueError(f"topic must be one of {sorted(GUIDE_TOPICS)}, not {topic!r}")

    guide = _latest_version(conn, guide_key)
    if guide is None:
        return []
    clauses, params = ["p.guide_id = ?"], [guide["id"]]
    if stage is not None:
        clauses.append("p.stage IN (?, 'any')")
        params.append(stage)
    if topic is not None:
        clauses.append("p.topic = ?")
        params.append(topic)
    rows = conn.execute(
        f"""
        SELECT p.stage, p.topic, p.text, s.title, s.url, s.accessed_at
        FROM guide_points p JOIN guide_sources s ON s.id = p.source_id
        WHERE {" AND ".join(clauses)}
        ORDER BY p.position
        """,
        params,
    ).fetchall()
    ref = GuideRef(id=guide["guide_key"], version=guide["version"])
    return [
        GuidePoint(
            guide=ref,
            stage=row["stage"],
            topic=row["topic"],
            text=row["text"],
            source=GuideSource(
                title=row["title"], url=row["url"], accessed_at=row["accessed_at"]
            ),
        )
        for row in rows
    ]


def _latest_version(conn: sqlite3.Connection, guide_key: str) -> sqlite3.Row | None:
    return conn.execute(
        "SELECT * FROM produce_guides WHERE guide_key = ?"
        " ORDER BY CAST(version AS INTEGER) DESC LIMIT 1",
        (guide_key,),
    ).fetchone()
