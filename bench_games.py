import json
import subprocess
import time

key = open('/tmp/diagkey').read().strip()
base = 'https://hamy-group-bot.moffr77.workers.dev/diag?key=' + key


def say(text, as_uid='8368500979', extra=''):
    url = '%s&say=%s&as=%s%s' % (base, text, as_uid, extra)
    r = subprocess.run(['curl', '-s', '-w', '\n%{time_total}', url], capture_output=True, text=True, timeout=60)
    body, _, t = r.stdout.rpartition('\n')
    try:
        d = json.loads(body)
    except Exception:
        d = {'raw': body[:200]}
    return d, float(t)


# افتح لعبة أحكام
d, t = say('احكام')
print('open game:', json.dumps(d, ensure_ascii=False)[:160], 'total', round(t, 2))
time.sleep(1)

for i in range(3):
    d, t = say('انا', as_uid=str(700 + i))
    print('join', i, 'server_ms', d.get('ms'), 'total_s', round(t, 2), json.dumps(d.get('out'), ensure_ascii=False)[:80])
    time.sleep(0.5)

# أوامر مرجعية للمقارنة
for cmd in ['نقاطي', 'توب']:
    d, t = say(cmd)
    print(cmd, 'server_ms', d.get('ms'), 'total_s', round(t, 2))
    time.sleep(0.3)

# قفل اللعبة
d, t = say('الغاء')
print('close:', d.get('ms'), round(t, 2))
