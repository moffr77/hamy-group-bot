import json
import subprocess
import os
import sys

sql = sys.argv[1] if len(sys.argv) > 1 else "SELECT 1"
cmd = ["npx", "--yes", "wrangler@4.176.0", "d1", "execute", "aea46234-69cb-49bd-8a67-076cdc387f5d", "--remote", "--json", "--command", sql]
env = dict(os.environ)
env["CLOUDFLARE_API_TOKEN"] = open('/tmp/cf_token').read().strip()
env["CLOUDFLARE_ACCOUNT_ID"] = "eb3de8e6d4e09e6f9496a7aa8815eae2"
out = subprocess.run(cmd, capture_output=True, text=True, env=env, cwd="/workspace/hamy-group-bot")
try:
    d = json.loads(out.stdout)
    rows = d[0]["results"] if isinstance(d, list) else d["results"]
except Exception:
    print("ERR", out.stdout[:300], out.stderr[:400])
    raise SystemExit(1)
print("rows", len(rows))
for r in rows:
    print(json.dumps(r, ensure_ascii=False)[:900])
