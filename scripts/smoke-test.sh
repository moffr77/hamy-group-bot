#!/usr/bin/env bash
# تجربة حيّة على جروب الاختبار بس.
# التوكن بيتقرا من ملف — مش من سطر الأمر عشان ميبانش في ps ولا في الهيستوري.
# الاستخدام: ./scripts/smoke-test.sh [/path/to/token-file]   (الافتراضي: ./.bot-token)
set -euo pipefail
TOKEN_FILE="${1:-./.bot-token}"
[ -f "$TOKEN_FILE" ] || { echo "مفيش ملف توكن: $TOKEN_FILE"; exit 1; }
BOT_TOKEN="$(tr -d '[:space:]' < "$TOKEN_FILE")"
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
