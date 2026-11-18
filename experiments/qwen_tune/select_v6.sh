#!/bin/zsh
# usage: select_v6.sh FRUIT PORT   (FRUIT = apple|tomato|banana|pass1)
# waits for the 4090 training to finish, rsyncs the epoch adapters, converts them to GGUF, serves base + all epoch
# adapters on one llama-server, scores every epoch on the val split (scorer C / pass-1 val manifest), stops the server.
F=$1; PORT=$2
# env: RIPEWISE_TRAINING_DIR (required), RIPEWISE_B1_DIR (required, holds mmproj-BF16.gguf),
#      RIPEWISE_QWEN_BASE / RIPEWISE_LLAMA_CPP (used by lora_convert_v6.py), PY (python with httpx and the training deps, default python3)
# the remote host name for the GPU machine is read from GPU_HOST (default gpu4090)
T=${RIPEWISE_TRAINING_DIR:?set RIPEWISE_TRAINING_DIR}
B1=${RIPEWISE_B1_DIR:?set RIPEWISE_B1_DIR}
PY=${PY:-python3}
GPU=${GPU_HOST:-gpu4090}
E=$(cd "$(dirname "$0")" && pwd)
cd "$T/qwen-tune"
until ssh -o BatchMode=yes $GPU "grep -q 'TRAIN DONE' ~/ripewise/training/lora_v6/$F/train.log"; do sleep 60; done
mkdir -p lora_v6/$F runs_v6/sel
rsync -a $GPU:ripewise/training/qwen-tune/lora_v6/$F/ lora_v6/$F/
rsync -a $GPU:ripewise/training/lora_v6/$F/train.log lora_v6/$F/train.log
EPS=($(ls -d lora_v6/$F/ep* | sed 's/.*ep//' | sort -n))
LIST=""
for e in $EPS; do [ -f lora_v6/$F/ep$e/ep$e.gguf ] || $PY $E/lora_convert_v6.py lora_v6/$F/ep$e lora_v6/$F/ep$e/ep$e.gguf > /dev/null 2>&1; LIST="$LIST,lora_v6/$F/ep$e/ep$e.gguf"; done
LIST=${LIST#,}
llama-server -m gguf/base-Q4_K_M.gguf --mmproj "$B1/mmproj-BF16.gguf" --lora $LIST --lora-init-without-apply --port $PORT -c 8192 -ngl 99 --jinja -np 1 > runs_v6/sel/server_$F.log 2>&1 &
SP=$!; sleep 15
$PY - <<P
import httpx; n=len(httpx.get("http://127.0.0.1:$PORT/lora-adapters").json())
httpx.post("http://127.0.0.1:$PORT/lora-adapters", json=[{"id":i,"scale":0.0} for i in range(n)])
P
i=0
for e in $EPS; do
  if [ $F = pass1 ]; then
    PYTHONPATH=$E $PY $E/pass1_v6.py runs_v6/C/pass1/ep$e http://127.0.0.1:$PORT/v1 $i val=manifests_v6/p1_val.json > runs_v6/C/pass1_ep$e.log 2>&1
  else
    PYTHONPATH=$E $PY $E/score_stage_v6.py $F val runs_v6/C/$F/ep$e http://127.0.0.1:$PORT/v1 $i > runs_v6/C/${F}_ep$e.log 2>&1
  fi
  i=$((i+1))
done
kill $SP
echo SELECT_DONE > runs_v6/sel/$F.done
