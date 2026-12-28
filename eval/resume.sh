#!/bin/bash
N=$(wc -l < /tmp/eval_master.jsonl 2>/dev/null || echo 0)
./eval/run2.sh "$N" "$((N+45))" 4 >/dev/null 2>&1
wc -l < /tmp/eval_master.jsonl
