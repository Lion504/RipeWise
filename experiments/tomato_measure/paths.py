"""Crops and outputs for the tomato colour-measurement experiments.

RIPEWISE_TRAINING_DIR sets the data and output root (default: <repo>/models/training); the crops come from produce/.
"""

import os
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
TRAINING_DIR = Path(
    os.environ.get("RIPEWISE_TRAINING_DIR") or REPO_ROOT / "models" / "training"
)
PRODUCE = str(TRAINING_DIR / "produce")
CROPS = f"{PRODUCE}/crops/tomato"
OUT = f"{PRODUCE}/measure"
PREDS = f"{PRODUCE}/preds"
