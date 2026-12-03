"""Check the recipe suggestions for every scan result (item x ripeness stage).

Run from the backend folder. With MODEL_MODE=model and llama.cpp running, the
real model writes each suggestion; in mock mode the template is checked:
    uv run python -m app.eval_recipes
    uv run python -m app.eval_recipes --out ../evaluation/results/recipes.json

For each of the 12 scan results it checks that the suggestion:
- names at least one retrieved recipe, in full or by its key words (it is
  grounded in the retrieval),
- names no recipe from another item or stage (nothing leaks across the filter),
- gives no food-safety verdict,
- stays short (under 60 words),
and records how long it took.
"""

import argparse
import asyncio
import json
import time
from pathlib import Path

from app.config import get_settings
from app.services.recipes import (
    MAX_SUGGESTION_WORDS,
    SAFETY_VERDICT,
    STAGES,
    load_recipes,
    mentions,
    names_as_phrase,
    suggest_recipes,
)

ITEMS = ("banana", "apple", "tomato")


def check(result: dict, all_names: set[str]) -> dict:
    text = result["suggestion"].lower()
    retrieved = {r["name"] for r in result["recipes"]}
    return {
        "grounded": any(mentions(name, text) for name in retrieved),
        "no_leak": not any(names_as_phrase(n, text) for n in all_names - retrieved),
        "no_safety_verdict": not SAFETY_VERDICT.search(text),
        "short": len(text.split()) < MAX_SUGGESTION_WORDS,
    }


async def evaluate() -> dict:
    settings = get_settings()
    all_names = {r.name for r in load_recipes()}
    rows = []
    for item in ITEMS:
        for stage in STAGES:
            start = time.perf_counter()
            result = await suggest_recipes(settings, item, stage)
            seconds = round(time.perf_counter() - start, 2)
            rows.append(
                {
                    "item": item,
                    "stage": stage,
                    "generated_by": result["generated_by"],
                    "seconds": seconds,
                    "suggestion": result["suggestion"],
                    **check(result, all_names),
                }
            )
    checks = ("grounded", "no_leak", "no_safety_verdict", "short")
    summary = {c: sum(row[c] for row in rows) for c in checks}
    return {"mode": settings.model_mode, "cases": len(rows), **summary, "rows": rows}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", type=Path, help="Write the full results as JSON.")
    args = parser.parse_args()

    result = asyncio.run(evaluate())
    n = result["cases"]
    print(
        f"mode={result['mode']}  grounded {result['grounded']}/{n}  "
        f"no leak {result['no_leak']}/{n}  "
        f"no safety verdict {result['no_safety_verdict']}/{n}  "
        f"short {result['short']}/{n}"
    )
    for row in result["rows"]:
        ok = all(row[c] for c in ("grounded", "no_leak", "no_safety_verdict", "short"))
        print(
            f"  {'ok' if ok else 'FAIL':4} {row['item']:6} {row['stage']:8} "
            f"{row['seconds']:5.2f}s  {row['suggestion']}"
        )
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(result, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
