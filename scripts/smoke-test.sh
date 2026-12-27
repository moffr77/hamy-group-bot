#!/usr/bin/env bash
# تجربة حيّة على جروب الاختبار بس. محتاج BOT_TOKEN في البيئة (مش في الريبو).
# الاستخدام: BOT_TOKEN=... ./scripts/smoke-test.sh
set -euo pipefail
: "${BOT_TOKEN:?لازم BOT_TOKEN في البيئة}"
CHAT="${CHAT:--5235880963}"   # جروب الاختبار
API="https://api.telegram.org/bot${BOT_TOKEN}"
send() { curl -sS -X POST "$API/sendMessage" -d "chat_id=${CHAT}" --data-urlencode "text=$1" | jq -r '.ok'; }
echo "== ١) اللعبة والتايمر =="
send "كويز"
sleep 3
echo "== ٢) الترتيب الأسبوعي =="
send "التوب"
echo "== ٣) حد التكرار =="
send "حد التكرار"
echo "== ٤) وقت الألعاب =="
send "وقت اللعبة"
echo "== ٥) الألعاب =="
send "الالعاب"
echo "خلصت — بص في الجروب وقول إيه اللي ظهر."
