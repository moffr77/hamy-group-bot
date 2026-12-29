#!/bin/bash
# دفعة من corpus2 على /ai-probe — النتيجة بتتضاف لـ/tmp/eval2_master.jsonl
KEY=6uIo8t0farfXruloHVI6GlyfGBKVhvHA
URL="https://hamy-group-bot.moffr77.workers.dev/ai-probe"
FROM=${1:-0}; TO=${2:-1000}; PAR=${3:-4}
python3 - "$FROM" "$TO" > /tmp/b2_${FROM}.jsonl <<'PY'
import json,sys
rows=[json.loads(l) for l in open('/workspace/hamy-group-bot/eval/corpus2.jsonl',encoding='utf-8')]
for r in rows[int(sys.argv[1]):int(sys.argv[2])]: print(json.dumps(r,ensure_ascii=False))
PY
one() {
  row="$1"
  text=$(printf '%s' "$row" | python3 -c "import json,sys;print(json.dumps(json.load(sys.stdin)['text'],ensure_ascii=False))")
  resp=""
  for t in 1 2 3; do
    resp=$(curl -s -m 30 -X POST "$URL" -H 'content-type: application/json' --data "{\"key\":\"$KEY\",\"text\":$text}")
    echo "$resp" | grep -q '"ok":true' && break
    sleep $((t*2))
  done
  printf '%s' "$row" | python3 -c "
import json,sys
r=json.loads(sys.stdin.read())
resp=json.loads(sys.argv[1]) if sys.argv[1].strip().startswith('{') else {'ok':False,'error':'bad'}
r['reply']=resp.get('text',''); r['ok']=resp.get('ok',False); r['error']=resp.get('error'); r['provider']=resp.get('provider')
print(json.dumps(r,ensure_ascii=False))
" "$resp" >> /tmp/eval2_master.jsonl
}
export -f one; export KEY URL
cat /tmp/b2_${FROM}.jsonl | xargs -d '\n' -P "$PAR" -I{} bash -c 'one "$@"' _ {}
echo "batch $FROM-$TO done: $(wc -l < /tmp/eval2_master.jsonl) total"
