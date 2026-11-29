#!/usr/bin/env python3
"""Export the reviewed guides and cached nutrition facts for the phone app.

Writes mobile/src/data/bundled.json from backend/data/ripewise.db: for each
produce the latest guide version (as GET /api/v1/guides/{produce} returns it,
plus the stage-tagged points the backend uses for the scan guide) and the facts
payload (as GET /api/v1/facts/{produce} returns it).

Usage: python3 scripts/export_mobile_data.py
"""

import json
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DB = ROOT / "backend/data/ripewise.db"
OUT = ROOT / "mobile/src/data/bundled.json"
PRODUCE = ["banana", "apple", "tomato"]


def main() -> None:
    conn = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    data: dict = {"guides": {}, "facts": {}}
    for produce in PRODUCE:
        guide = conn.execute(
            "SELECT * FROM produce_guides WHERE produce = ? "
            "ORDER BY CAST(version AS INTEGER) DESC LIMIT 1",
            (produce,),
        ).fetchone()
        points = conn.execute(
            "SELECT stage, topic, text FROM guide_points WHERE guide_id = ? ORDER BY position",
            (guide["id"],),
        ).fetchall()
        sources = conn.execute(
            "SELECT title, url, accessed_at FROM guide_sources WHERE guide_id = ? ORDER BY id",
            (guide["id"],),
        ).fetchall()
        data["guides"][produce] = {
            "id": guide["guide_key"],
            "version": guide["version"],
            "produce": produce,
            "title": guide["title"],
            "points": [p["text"] for p in points],
            "sources": [dict(s) for s in sources],
            "stage_points": [dict(p) for p in points],
        }
        row = conn.execute(
            "SELECT * FROM facts_cache WHERE produce = ?", (produce,)
        ).fetchone()
        payload = json.loads(row["payload_json"])
        data["facts"][produce] = {
            "produce": produce,
            "status": "cached",
            "basis_g": payload["basis_g"],
            "nutrients": payload["nutrients"],
            "source": payload["source"],
            "fetched_at": row["fetched_at"],
            "expires_at": row["expires_at"],
        }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, indent=2) + "\n")
    print(f"wrote {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
