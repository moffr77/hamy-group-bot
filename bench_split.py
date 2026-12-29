import json
import subprocess
import time
import urllib.parse

key = open('/tmp/diagkey').read().strip()
base = 'https://hamy-group-bot.moffr77.workers.dev/diag?key=' + key


def say(text, as_uid='8368500979'):
    url = '%s&say=%s&as=%s' % (base, urllib.parse.quote(text), as_uid)
    r = subprocess.run(['curl', '-s', url], capture_output=True, text=True, timeout=90)
    try:
        return json.loads(r.stdout)
    except Exception:
        return {}


def row(label, d):
    print('%-12s ours=%-6s telegram=%-6s total_to_user=%-6s whole_worker=%s' % (
        label,
        d.get('ms_pre_send'),
        (d.get('ms_to_send') or 0) - (d.get('ms_pre_send') or 0) if d.get('ms_to_send') else None,
        d.get('ms_to_send'),
        d.get('ms'),
    ))


row('احكام', say('احكام'))
time.sleep(1)
for i in range(3):
    row('انا', say('انا', as_uid=str(710 + i)))
    time.sleep(0.4)
for c in ['توب', 'نقاطي', 'ملوك الكلام']:
    row(c, say(c))
    time.sleep(0.3)
row('الغاء', say('الغاء'))
