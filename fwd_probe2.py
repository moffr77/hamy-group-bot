import json
import subprocess
import time

key = open('/tmp/diagkey').read().strip()
base = 'https://hamy-group-bot.moffr77.workers.dev/diag?key=' + key
out = []
for mid in range(4, 20):
    url = '%s&fwd=-1005890976345:%d' % (base, mid)
    r = subprocess.run(['curl', '-s', url], capture_output=True, text=True, timeout=30)
    try:
        d = json.loads(r.stdout)
    except Exception:
        d = {'message_id': mid, 'raw': r.stdout[:120]}
    out.append(d)
    txt = (d.get('text') or '')
    print(mid, '| ok', d.get('ok'), '| fwd_date', d.get('forward_date'), '| new', d.get('new_id'), '|', txt[:50].replace('\n', ' '))
    time.sleep(0.3)
json.dump(out, open('/tmp/fwd_out.json', 'w'), ensure_ascii=False, indent=1)
