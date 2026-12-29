import json
import subprocess
import os

sql = "SELECT id, key, due_at, sent_at, message_id, body FROM posts ORDER BY due_at"
cmd = ["npx", "--yes", "wrangler@4.176.0", "d1", "execute", "aea46234-69cb-49bd-8a67-076cdc387f5d", "--remote", "--json", "--command", sql]
env = dict(os.environ)
env["CLOUDFLARE_API_TOKEN"] = open('/tmp/cf_token').read().strip()
env["CLOUDFLARE_ACCOUNT_ID"] = "eb3de8e6d4e09e6f9496a7aa8815eae2"
out = subprocess.run(cmd, capture_output=True, text=True, env=env, cwd="/workspace/hamy-group-bot")
d = json.loads(out.stdout)
rows = d[0]["results"] if isinstance(d, list) else d["results"]
with open('/tmp/posts_dump.json', 'w', encoding='utf-8') as f:
    json.dump(rows, f, ensure_ascii=False, indent=1)
for r in rows:
    body = r["body"]
    print("=" * 60)
    print("id", r["id"], r["key"], "msg", r["message_id"], "sent", r["sent_at"])
    print("has HAMZA:", "الهمزة" in body or "همزة" in body)
    print("has AFIDAH-broken:", "ٱلْأَفْـَٔدَةِ" in body, "| has AFIDAH-plain:", "الأفئدة" in body or "أفئدة" in body)
    print(body[:700])
