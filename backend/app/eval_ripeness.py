"""Measure ripeness accuracy of the configured model on labelled dataset photos.

Run from the backend folder, with llama.cpp running and MODEL_MODE=model:
    uv run python -m app.eval_ripeness "<path to the BananaImageBD folder>"

Photos are sampled from the ripeness class folders (Green, Semi-ripe, Ripe,
Overripe), sent to the same inference code the backend uses, and logged in
data/evaluation.csv. Nothing is saved in the app's scan history.
"""

import argparse
import asyncio
import csv
import random
import time
from collections import Counter
from datetime import date
from pathlib import Path

from app.config import get_settings
from app.db import init_db, seed_guides
from app.errors import AppException
from app.services.inference import run_inference

REPO_ROOT = Path(__file__).resolve().parents[2]
CSV_PATH = REPO_ROOT / "data" / "evaluation.csv"
LABELS = ["unripe", "turning", "ripe", "overripe"]
IMAGE_TYPES = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png"}


def label_for_folder(name: str) -> str | None:
    """Map BananaImageBD folder names to our labels (docs/BANANA_LABELS.md)."""
    name = name.lower().replace("_", " ").replace("-", " ")
    if "semi" in name:
        return "turning"
    if "over" in name:
        return "overripe"
    if "green" in name or "unripe" in name:
        return "unripe"
    if name.strip() == "ripe":
        return "ripe"
    return None


def find_class_folders(root: Path, must_contain: str) -> dict[str, list[Path]]:
    folders: dict[str, list[Path]] = {label: [] for label in LABELS}
    for folder in sorted(p for p in root.rglob("*") if p.is_dir()):
        path_text = str(folder).lower()
        if must_contain.lower() not in path_text or "augment" in path_text:
            continue
        label = label_for_folder(folder.name)
        if label:
            folders[label].append(folder)
    return folders


def pick_photos(folders: dict[str, list[Path]], per_class: int, seed: int):
    rng = random.Random(seed)
    picked = []
    for label in LABELS:
        files = sorted(
            f
            for folder in folders[label]
            for f in folder.iterdir()
            if f.suffix.lower() in IMAGE_TYPES
        )
        for f in rng.sample(files, min(per_class, len(files))):
            picked.append((label, f))
    return picked


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset", help="folder that contains the BananaImageBD files")
    parser.add_argument("--per-class", type=int, default=5)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument(
        "--contains",
        default="ripeness",
        help="only use folders whose path contains this",
    )
    parser.add_argument(
        "--csv", default=str(CSV_PATH), help="where to append the results"
    )
    parser.add_argument(
        "--model-revision",
        default="unsloth/Qwen3.5-0.8B-GGUF Q4_K_M + mmproj-BF16 (snapshot 6ab4614)",
    )
    parser.add_argument("--hardware", default="Windows laptop CPU, llama.cpp b12078")
    parser.add_argument(
        "--allow-mock", action="store_true", help="only for testing the script"
    )
    args = parser.parse_args()

    settings = get_settings()
    if settings.model_mode != "model" and not args.allow_mock:
        raise SystemExit("Set MODEL_MODE=model in .env and start llama.cpp first.")

    root = Path(args.dataset)
    folders = find_class_folders(root, args.contains)
    for label in LABELS:
        print(f"{label:9} <- {[str(f.relative_to(root)) for f in folders[label]]}")
    photos = pick_photos(folders, args.per_class, args.seed)
    if not photos:
        raise SystemExit("No photos found. Check the dataset path.")

    conn = init_db(":memory:")
    seed_guides(conn)
    run_date = date.today().isoformat()
    csv_path = Path(args.csv)
    header = csv_path.read_text(encoding="utf-8").splitlines()[0].split(",")
    try:
        csv_path.open("a", encoding="utf-8").close()
    except PermissionError:
        raise SystemExit(
            f"Cannot write to {csv_path}. Close it in Excel and try again."
        )
    rows, results = [], []
    # One event loop for all photos, so the HTTP connection to the model is reused.
    loop = asyncio.new_event_loop()

    for i, (expected, photo) in enumerate(photos, start=1):
        start = time.perf_counter()
        scan, error = None, ""
        try:
            scan = loop.run_until_complete(
                run_inference(
                    conn,
                    photo.read_bytes(),
                    None,
                    settings,
                    image_mime_type=IMAGE_TYPES[photo.suffix.lower()],
                )
            )
        except AppException as exc:
            error = exc.code
        latency = round((time.perf_counter() - start) * 1000)
        predicted = scan.ripeness if scan else None
        results.append(
            (expected, predicted, scan.status if scan else None, error, latency)
        )
        print(
            f"{i:2}/{len(photos)} {expected:9} -> {predicted or error or scan.status} ({latency} ms)"
        )
        rows.append(
            {
                "run_id": f"ripeness-{run_date}-{i:02d}",
                "run_date": run_date,
                "image_id": photo.relative_to(root).as_posix(),
                "split": "smoke",
                "mode": settings.model_mode,
                "model_id": settings.model_name,
                "model_revision": args.model_revision,
                "prompt_version": "backend/app/services/inference.py SYSTEM_PROMPT",
                "hardware": args.hardware,
                "expected_fruit": "banana",
                "expected_status": "assessed",
                "expected_ripeness": expected,
                "predicted_fruit": (scan.produce or "") if scan else "",
                "predicted_status": scan.status if scan else "",
                "predicted_ripeness": predicted or "",
                "predicted_visible_condition": (scan.visible_condition or "")
                if scan
                else "",
                "abstained": "true" if scan and scan.status != "assessed" else "false",
                "structured_response_valid": "true" if scan else "false",
                "latency_ms": str(latency),
                "error": error,
                "reviewer": "Aroush",
                "notes": f"BananaImageBD source folder: {photo.parent.name}",
            }
        )

    loop.close()

    with csv_path.open("a", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=header, lineterminator="\r\n")
        for row in rows:
            writer.writerow({key: row.get(key, "") for key in header})

    total = len(results)
    valid = sum(1 for r in results if r[2] is not None)
    correct = sum(1 for r in results if r[1] == r[0])
    answered = sum(1 for r in results if r[1] is not None)
    print(f"\nPhotos: {total}")
    print(f"Valid responses: {valid}/{total}")
    print(
        f"Correct ripeness out of all photos: {correct}/{total} ({correct / total:.0%})"
    )
    if answered:
        print(
            f"Correct ripeness out of answered photos: {correct}/{answered} ({correct / answered:.0%})"
        )
    print("Errors:", dict(Counter(r[3] for r in results if r[3])) or "none")
    times = sorted(r[4] for r in results)
    print(f"Median time: {times[len(times) // 2]} ms")
    print("\nConfusion matrix (rows = true label, columns = predicted)")
    columns = LABELS + ["no label"]
    print("| true \\ predicted | " + " | ".join(columns) + " |")
    print("|---" * (len(columns) + 1) + "|")
    for label in LABELS:
        counts = Counter((r[1] or "no label") for r in results if r[0] == label)
        print(f"| {label} | " + " | ".join(str(counts[c]) for c in columns) + " |")
    print(f"\nRows added to {csv_path}")


if __name__ == "__main__":
    main()
