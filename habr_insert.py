import json
import subprocess
import os
import datetime

rows = json.load(open('/tmp/habr_rows.json', encoding='utf-8'))
now = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')
chat = '-1005890976345'

stmts = []
for key, due, text in rows:
    body = text.replace("'", "''")
    stmts.append(
        "INSERT INTO posts (chat_id, body, key, due_at, created_at) VALUES "
        "('%s', '%s', '%s', '%s', '%s')" % (chat, body, key, due, now)
    )
sql = '; '.join(stmts) + ';'

env = dict(os.environ)
env["CLOUDFLARE_API_TOKEN"] = open('/tmp/cf_token').read().strip()
env["CLOUDFLARE_ACCOUNT_ID"] = "eb3de8e6d4e09e6f9496a7aa8815eae2"
cmd = ["npx", "--yes", "wrangler@4.176.0", "d1", "execute", "aea46234-69cb-49bd-8a67-076cdc387f5d", "--remote", "--json", "--command", sql]
out = subprocess.run(cmd, capture_output=True, text=True, env=env, cwd="/workspace/hamy-group-bot")
print("STDOUT", out.stdout[:400])
print("STDERR", out.stderr[-400:] if out.returncode else "")
print("rc", out.returncode)
