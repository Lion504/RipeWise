"""Batch evaluator for the 30 labelled single-fruit photos.

Runs all rows in evaluation/labelled_photos.csv against POST /api/v1/scans,
deletes each test scan from live history afterward, saves per-photo results to
evaluation/results/laptop_30_results.csv, and writes summary accuracy,
confusion matrix, and timing metrics to evaluation/results/laptop_30_summary.json.

Also supports comparing laptop results against phone results:
    uv run --locked --project backend python scripts/eval_30_photos.py --compare evaluation/results/phone_30_results.csv
"""

import argparse
import csv
import json
import statistics
import time
from collections import Counter
from pathlib import Path

import httpx

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_MANIFEST = REPO_ROOT / "evaluation" / "labelled_photos.csv"
DEFAULT_OUT_CSV = REPO_ROOT / "evaluation" / "results" / "laptop_30_results.csv"
DEFAULT_SUMMARY_JSON = REPO_ROOT / "evaluation" / "results" / "laptop_30_summary.json"


def _mime_for(path: Path) -> str:
    return "image/png" if path.suffix.lower() == ".png" else "image/jpeg"


def run_batch(base_url: str, manifest_path: Path, out_csv: Path, summary_json: Path) -> int:
    rows = list(csv.DictReader(manifest_path.open(encoding="utf-8")))
    results: list[dict[str, str]] = []
    timings: list[float] = []

    print(f"Running {len(rows)} labelled photos against {base_url} ...")
    with httpx.Client(base_url=base_url, timeout=95.0) as client:
        for idx, row in enumerate(rows, start=1):
            rel = row["filename"]
            img_path = REPO_ROOT / rel
            exp_produce = row["produce"].strip()
            exp_ripeness = row["expected_ripeness"].strip()

            t0 = time.perf_counter()
            pred_status = ""
            pred_produce = ""
            pred_ripeness = ""
            err_msg = ""

            try:
                resp = client.post(
                    "/api/v1/scans",
                    files={"image": (img_path.name, img_path.read_bytes(), _mime_for(img_path))},
                )
                elapsed = time.perf_counter() - t0
                if resp.status_code == 200:
                    data = resp.json()
                    pred_status = str(data.get("status") or "")
                    pred_produce = str(data.get("produce") or "")
                    pred_ripeness = str(data.get("ripeness") or "")
                    if data.get("id"):
                        client.delete(f"/api/v1/scans/{data['id']}")
                else:
                    err_msg = f"HTTP {resp.status_code}: {resp.text[:120]}"
            except Exception as exc:
                elapsed = time.perf_counter() - t0
                err_msg = str(exc)

            timings.append(elapsed)
            produce_ok = pred_produce == exp_produce
            ripeness_ok = produce_ok and (pred_ripeness == exp_ripeness)
            results.append(
                {
                    "filename": rel,
                    "expected_produce": exp_produce,
                    "expected_ripeness": exp_ripeness,
                    "predicted_status": pred_status,
                    "predicted_produce": pred_produce,
                    "predicted_ripeness": pred_ripeness,
                    "produce_match": str(produce_ok),
                    "ripeness_match": str(ripeness_ok),
                    "duration_s": f"{elapsed:.2f}",
                    "error": err_msg,
                }
            )
            tag = "OK" if ripeness_ok else ("FRUIT" if produce_ok else "MISS")
            print(
                f"  [{idx:02d}/{len(rows)}] {tag:<5} {img_path.name:<14} "
                f"exp=({exp_produce},{exp_ripeness}) got=({pred_produce or '-'},{pred_ripeness or '-'}) "
                f"{elapsed:.2f}s"
            )

    out_csv.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = list(results[0].keys()) if results else []
    with out_csv.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(results)

    total = len(results)
    produce_correct = sum(1 for r in results if r["produce_match"] == "True")
    ripeness_correct = sum(1 for r in results if r["ripeness_match"] == "True")

    by_fruit: dict[str, dict[str, int]] = {}
    confusion: Counter[str] = Counter()
    for r in results:
        fruit = r["expected_produce"]
        bucket = by_fruit.setdefault(fruit, {"total": 0, "produce_correct": 0, "ripeness_correct": 0})
        bucket["total"] += 1
        if r["produce_match"] == "True":
            bucket["produce_correct"] += 1
        if r["ripeness_match"] == "True":
            bucket["ripeness_correct"] += 1
        confusion[f"{fruit}:{r['expected_ripeness']} -> {r['predicted_produce'] or 'none'}:{r['predicted_ripeness'] or 'none'}"] += 1

    summary = {
        "total_photos": total,
        "produce_accuracy": round(produce_correct / total, 4) if total else 0.0,
        "ripeness_accuracy": round(ripeness_correct / total, 4) if total else 0.0,
        "produce_correct": produce_correct,
        "ripeness_correct": ripeness_correct,
        "by_fruit": by_fruit,
        "timing_s": {
            "total": round(sum(timings), 2),
            "min": round(min(timings), 2) if timings else 0.0,
            "median": round(statistics.median(timings), 2) if timings else 0.0,
            "max": round(max(timings), 2) if timings else 0.0,
        },
        "confusion": dict(confusion.most_common()),
    }
    summary_json.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")

    print("\n=== 30-Photo Laptop Evaluation Summary ===")
    print(f"Fruit naming accuracy : {produce_correct}/{total} ({summary['produce_accuracy'] * 100:.1f}%)")
    print(f"Ripeness stage accuracy: {ripeness_correct}/{total} ({summary['ripeness_accuracy'] * 100:.1f}%)")
    print(f"Timing (s): min={summary['timing_s']['min']} median={summary['timing_s']['median']} max={summary['timing_s']['max']} total={summary['timing_s']['total']}")
    print(f"Saved CSV    : {out_csv}")
    print(f"Saved Summary: {summary_json}")
    return 0


def compare_laptop_and_phone(laptop_csv: Path, phone_csv: Path) -> int:
    laptop_rows = {r["filename"]: r for r in csv.DictReader(laptop_csv.open(encoding="utf-8"))}
    phone_rows = list(csv.DictReader(phone_csv.open(encoding="utf-8")))

    compared = 0
    same_produce = 0
    same_ripeness = 0
    phone_produce_ok = 0
    phone_ripeness_ok = 0

    for pr in phone_rows:
        p_prod = (pr.get("predicted_produce") or "").strip()
        p_ripe = (pr.get("predicted_ripeness") or "").strip()
        if not p_prod and not p_ripe:
            continue
        lr = laptop_rows.get(pr["filename"])
        if not lr:
            continue
        compared += 1
        if p_prod == pr["expected_produce"]:
            phone_produce_ok += 1
        if p_prod == pr["expected_produce"] and p_ripe == pr["expected_ripeness"]:
            phone_ripeness_ok += 1
        if p_prod == lr["predicted_produce"]:
            same_produce += 1
            if p_ripe == lr["predicted_ripeness"]:
                same_ripeness += 1

    print("\n=== Laptop vs. Phone Comparison ===")
    if compared == 0:
        print("No filled phone predictions found yet in", phone_csv)
        return 1
    print(f"Compared photos        : {compared}")
    print(f"Phone fruit accuracy   : {phone_produce_ok}/{compared} ({phone_produce_ok / compared * 100:.1f}%)")
    print(f"Phone ripeness accuracy: {phone_ripeness_ok}/{compared} ({phone_ripeness_ok / compared * 100:.1f}%)")
    print(f"Laptop↔Phone produce   : {same_produce}/{compared} ({same_produce / compared * 100:.1f}%)")
    print(f"Laptop↔Phone ripeness  : {same_ripeness}/{compared} ({same_ripeness / compared * 100:.1f}%)")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Evaluate 30 labelled photos and compare laptop vs. phone.")
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST)
    parser.add_argument("--out-csv", type=Path, default=DEFAULT_OUT_CSV)
    parser.add_argument("--summary-json", type=Path, default=DEFAULT_SUMMARY_JSON)
    parser.add_argument("--compare", type=Path, default=None, help="Compare laptop CSV with filled phone CSV")
    args = parser.parse_args()

    if args.compare is not None:
        return compare_laptop_and_phone(args.out_csv, args.compare)
    return run_batch(args.base_url, args.manifest, args.out_csv, args.summary_json)


if __name__ == "__main__":
    raise SystemExit(main())
