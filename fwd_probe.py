import json
import urllib.request
import time

key = open('/tmp/diagkey').read().strip()
base = 'https://hamy-group-bot.moffr77.workers.dev/diag?key=' + key


def get(qs):
    with urllib.request.urlopen(base + qs, timeout=25) as r:
        return json.loads(r.read().decode())


out = []
for mid in range(5, 18):
    try:
        d = get('&fwd=-1005890976345:%d' % mid)
    except Exception as e:
        d = {'message_id': mid, 'error': 'HTTP ' + str(e)}
    out.append(d)
    print(mid, d.get('ok'), d.get('date'), (d.get('text') or '')[:60].replace('\n', ' | '))
    time.sleep(0.4)

json.dump(out, open('/tmp/fwd_out.json', 'w'), ensure_ascii=False, indent=1)
