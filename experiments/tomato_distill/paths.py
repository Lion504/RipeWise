"""Data and output root for the tomato distillation experiments.

RIPEWISE_TRAINING_DIR sets the root (default: <repo>/models/training); the crops come from produce/, the outputs go to produce/distill/.
"""

import os
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
TRAINING_DIR = Path(
    os.environ.get("RIPEWISE_TRAINING_DIR") or REPO_ROOT / "models" / "training"
)
ROOT = str(TRAINING_DIR / "produce")
OUT = f"{ROOT}/distill"
