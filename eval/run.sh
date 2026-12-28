#!/bin/bash
# بيشغّل الكوربوس على الراوت المؤقت ويسجّل كل رد
KEY=6uIo8t0farfXruloHVI6GlyfGBKVhvHA
URL="https://hamy-group-bot.moffr77.workers.dev/ai-probe"
FROM=${1:-0}; TO=${2:-1000}
python3 - "$FROM" "$TO" <<'PY' > /tmp/batch.jsonl
import json,sys
rows=[json.loads(l) for l in open('/workspace/hamy-group-bot/eval/corpus.jsonl',encoding='utf-8')]
a,b=int(sys.argv[1]),int(sys.argv[2])
for r in rows[a:b]: print(json.dumps(r,ensure_ascii=False))
PY
: >> /tmp/eval_master.jsonl
n=0
while IFS= read -r row; do
  text=$(echo "$row" | python3 -c "import json,sys;print(json.dumps(json.load(sys.stdin)['text'],ensure_ascii=False))")
  resp=""
  for try in 1 2 3 4 5 6; do
    resp=$(curl -s -m 25 -X POST "$URL" -H 'content-type: application/json' --data "{\"key\":\"$KEY\",\"text\":$text}")
    if echo "$resp" | grep -q '"ok":true'; then break; fi
    sleep $((try * 3))
  done
  sleep 1.6
  echo "$row" | python3 -c "
import json,sys
r=json.loads(sys.stdin.read()); resp=json.loads('''$resp''') if '''$resp'''.startswith('{') else {'ok':False,'text':'','error':'bad'}
r['reply']=resp.get('text',''); r['ok']=resp.get('ok',False); r['error']=resp.get('error')
print(json.dumps(r,ensure_ascii=False))
" >> /tmp/eval_master.jsonl
  n=$((n+1))
done < /tmp/batch.jsonl
echo "done $n"
