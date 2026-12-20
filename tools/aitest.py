import json, subprocess, sys, urllib.request, time

KEY = open('/tmp/simkey').read().strip()
URL = 'https://hamy-group-bot.moffr77.workers.dev/sim?key=' + KEY
CHAT = -1005763170680
USER = {'id': 8368500979, 'first_name': 'محمد', 'username': 'Mho568', 'is_bot': False}
n = [int(time.time()) % 100000]

def ask(text, kind='group'):
    n[0] += 1
    if kind == 'group':
        chat = {'id': CHAT, 'type': 'supergroup', 'title': 'احا'}
    else:
        chat = {'id': USER['id'], 'type': 'private', 'first_name': 'محمد'}
    upd = {'update_id': n[0], 'message': {'message_id': n[0], 'date': int(time.time()), 'chat': chat, 'from': USER, 'text': text}}
    body = json.dumps({'update': upd, 'capture': True}).encode()
    req = urllib.request.Request(URL, data=body, headers={'content-type': 'application/json', 'user-agent': 'curl/8.5.0'})
    out = json.load(urllib.request.urlopen(req, timeout=60))
    msgs = []
    for c in out.get('captured', []):
        if c['method'] in ('sendMessage', 'sendChatAction'):
            msgs.append((c['method'], c['payload'].get('text') or c['payload'].get('action')))
    return msgs, out

cases = [
    ('مصري حر', 'عايز أبدأ أتعلم برمجة من الصفر، أبدأ بإيه بالظبط؟', 'group'),
    ('مصري فرفشة', 'انت فاكر نفسك مين يا عم، بتتكلم كده ليه', 'group'),
    ('إنجليزي', 'What is the difference between HTTP and HTTPS, in two lines?', 'group'),
    ('فرنسي', 'Explique-moi pourquoi le ciel est bleu', 'group'),
    ('دين', 'هل يجوز الصلاة وأنا مسافر؟', 'group'),
    ('برمجة', 'اكتبلي دالة بايثون ترجع أكبر رقم في لستة', 'group'),
    ('حساب', 'لو معايا 1250 جنيه وعايز أقسمهم على 7 أشخاص بالتساوي، كل واحد ياخد كام وفاضل كام؟', 'group'),
    ('اسأل جروب', 'اسأل يعني ايه API ببساطة', 'group'),
    ('خاص حر', 'ازيك يا بوت، عايز أعرف أذاكر إزاي بجدول', 'dm'),
]
for name, text, kind in cases:
    t0 = time.time()
    try:
        msgs, out = ask(text, kind)
    except Exception as e:
        print(f'== {name}: ERROR {e}'); continue
    dt = time.time() - t0
    print(f'== {name} ({dt:.1f}s)')
    for m in msgs:
        print('   ', m[0], '::', (m[1] or '')[:600].replace('\n', ' / '))
    print()
