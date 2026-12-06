"""RAG Top-3 (Hit@3 & MRR) evaluator for RipeWise recipe retrieval.

Designed for the recipe-RAG module (backend/app/services/recipes.py).
Run after feature/recipe-rag is merged into main:
    uv run --locked --project backend python scripts/eval_rag.py
"""

import asyncio
import json
import sys
import time
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
QUERIES_PATH = REPO_ROOT / "evaluation" / "rag_eval_queries.json"
REPORT_PATH = REPO_ROOT / "evaluation" / "results" / "rag_eval_report.json"

sys.path.insert(0, str(BACKEND_DIR))


async def evaluate_rag() -> int:
    try:
        from app.config import get_settings
        from app.services.recipes import suggest_recipes
    except ImportError as exc:
        print(
            "RAG service (app.services.recipes) is not on this branch yet.\n"
            "Merge feature/recipe-rag into main first, then rerun scripts/eval_rag.py.\n"
            f"Details: {exc}"
        )
        return 2

    settings = get_settings()
    queries = json.loads(QUERIES_PATH.read_text(encoding="utf-8"))

    rows = []
    hits_at_3 = 0
    reciprocal_ranks: list[float] = []

    for q in queries:
        t0 = time.perf_counter()
        res = await suggest_recipes(
            settings,
            q["produce"],
            q["stage"],
            notes=q.get("notes"),
            limit=3,
        )
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
        retrieved_names = [r["name"] for r in res.get("recipes", [])][:3]
        expected = set(q["expected_recipes"])

        rank = next(
            (idx for idx, name in enumerate(retrieved_names, start=1) if name in expected),
            None,
        )
        hit = rank is not None
        if hit:
            hits_at_3 += 1
            reciprocal_ranks.append(1.0 / rank)
        else:
            reciprocal_ranks.append(0.0)

        rows.append(
            {
                "id": q["id"],
                "produce": q["produce"],
                "stage": q["stage"],
                "hit_at_3": hit,
                "rank": rank,
                "latency_ms": elapsed_ms,
                "expected": q["expected_recipes"],
                "retrieved_top3": retrieved_names,
            }
        )
        print(
            f"  {q['id']:<7} {'HIT' if hit else 'MISS':<4} rank={str(rank or '-'):<2} "
            f"{elapsed_ms:6.1f}ms  top3={retrieved_names}"
        )

    n = len(rows)
    hit_rate = round(hits_at_3 / n, 4) if n else 0.0
    mrr = round(sum(reciprocal_ranks) / n, 4) if n else 0.0

    report = {
        "total_queries": n,
        "hits_at_3": hits_at_3,
        "hit_at_3_rate": hit_rate,
        "mrr": mrr,
        "rows": rows,
    }
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    REPORT_PATH.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")

    print("\n=== RAG Top-3 Evaluation Summary ===")
    print(f"Hit@3 : {hits_at_3}/{n} ({hit_rate * 100:.1f}%)")
    print(f"MRR   : {mrr:.3f}")
    print(f"Saved : {REPORT_PATH}")
    return 0 if hits_at_3 == n else 1


def main() -> int:
    return asyncio.run(evaluate_rag())


if __name__ == "__main__":
    raise SystemExit(main())
