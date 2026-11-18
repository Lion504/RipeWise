#!/bin/sh
# usage: run_segments_v5.sh NAME TENSORS LR EPOCHS EVAL_EVERY ; repeats 27-minute segments until TRAIN DONE
T=${RIPEWISE_TRAINING_DIR:?set RIPEWISE_TRAINING_DIR}
HERE=$(cd "$(dirname "$0")" && pwd)
cd "$T/qwen-tune"
export HF_HOME="${HF_HOME:-$T/hf-cache}" PYTORCH_MPS_HIGH_WATERMARK_RATIO=0.55 PYTORCH_MPS_LOW_WATERMARK_RATIO=0.45
while true; do
  "${PY:-.venv/bin/python}" "$HERE/train_v5.py" "$1" "$2" "$3" "$4" 27 "$5" >> $1.log 2>&1
  tail -1 $1.log | grep -q "TRAIN DONE" && break
  tail -3 $1.log | grep -q "SEGMENT END" || break
done
