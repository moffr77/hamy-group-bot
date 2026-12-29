import json
import subprocess
import time
import urllib.parse

key = open('/tmp/diagkey').read().strip()
base = 'https://hamy-group-bot.moffr77.workers.dev/diag?key=' + key


def say(text, as_uid='8368500979'):
    q = urllib.parse.quote(text)
    url = '%s&say=%s&as=%s' % (base, q, as_uid)
    r = subprocess.run(['curl', '-s', url], capture_output=True, text=True, timeout=90)
    try:
        return json.loads(r.stdout)
    except Exception:
        return {'raw': r.stdout[:120]}


def show(label, d):
    print('%-14s server_ms=%-6s out=%s' % (label, d.get('ms'), json.dumps(d.get('out'), ensure_ascii=False)[:60]))


show('احكام', say('احكام'))
time.sleep(1)
for i in range(3):
    show('انا #%d' % i, say('انا', as_uid=str(700 + i)))
    time.sleep(0.4)
for cmd in ['نقاطي', 'توب', 'ملوك الكلام']:
    show(cmd, say(cmd))
    time.sleep(0.3)
show('الغاء', say('الغاء'))
