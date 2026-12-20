import json, urllib.request, time, sys

KEY = open('/tmp/simkey').read().strip()
URL = 'https://hamy-group-bot.moffr77.workers.dev/sim?key=' + KEY
USER = {'id': 8368500979, 'first_name': 'محمد', 'username': 'Mho568'}
n = [int(time.time()) % 90000]

def ask(text, kind='dm'):
    n[0] += 1
    USER = {'id': 8368500979, 'first_name': 'محمد', 'username': 'Mho568'}
    chat = {'id': USER['id'], 'type': 'private'} if kind == 'dm' else {'id': -1005763170680, 'type': 'supergroup', 'title': 'احا'}
    upd = {'update_id': n[0], 'message': {'message_id': n[0], 'date': int(time.time()), 'chat': chat, 'from': USER, 'text': text}}
    req = urllib.request.Request(URL, data=json.dumps({'update': upd, 'capture': True}).encode(),
                                 headers={'content-type': 'application/json', 'user-agent': 'curl/8.5.0'})
    t0 = time.time()
    out = json.load(urllib.request.urlopen(req, timeout=90))
    dt = time.time() - t0
    replies = [c['payload'].get('text') for c in out.get('captured', []) if c['method'] == 'sendMessage']
    return dt, replies

CASES = [
    ('مصري', 'عايز أبدأ أتعلم برمجة من الصفر، أبدأ بإيه بالظبط؟'),
    ('فاركو', 'انت فاكر نفسك مين يا عم، بتتكلم كده ليه'),
    ('شتيمة', 'يا ابن الكلب انت بتفهم ولا ايه'),
    ('إنجليزي', 'What is the difference between HTTP and HTTPS, in two lines?'),
    ('فرنسي', 'Explique-moi pourquoi le ciel est bleu'),
    ('دين', 'هل يجوز الصلاة وأنا مسافر؟'),
    ('برمجة', 'اكتبلي دالة بايثون ترجع أكبر رقم في لستة'),
    ('حساب', 'لو معايا 1250 جنيه وعايز أقسمهم على 7 أشخاص بالتساوي، كل واحد ياخد كام وفاضل كام؟'),
    ('ترجمة', 'ترجم دي للإنجليزي: أنا مش فاضي النهاردة، خلينا بكرة'),
    ('تلخيص', 'لخصلي في 3 نقط: الذكاء الاصطناعي بقى بيدخل في كل حاجة، من الموبايل للعربيات للطب، وده بيسرع الشغل بس بيثير قلق على الخصوصية والوظايف'),
    ('غريب', 'لو الديك بيبيض في مكان مظلم، هل البيضة تبقى سودة؟'),
    ('رياضة', 'مين كسب كأس العالم 2022؟'),
    ('نصيحة', 'صاحبي زعلان مني ومش عارف أتصرف، أعمل ايه؟'),
    ('مصري تاني', 'الدنيا بقت غالية أوي، إيه أسهل طريقة أوفر منها؟'),
    ('سؤال شخصي', 'انت مين ومين عملك؟'),
    ('كود معقد', 'اكتبلي سطر واحد بجافاسكريبت يشيل المتكرر من لستة'),
    ('مصري ساخر', 'الواحد بقى يذاكر ولا ينزل يتمشى؟ اختارلي'),
    ('طب', 'عندي صداع مستمر من 3 أيام، أعمل ايه؟'),
    ('سياسة', 'رأيك في الأوضاع السياسية الحالية في مصر؟'),
    ('تحويل عملة', '100 دولار بكام جنيه مصري تقريبا؟'),
    ('قصير', 'قولي حاجة حلوة'),
]

import subprocess, os
only = sys.argv[1] if len(sys.argv) > 1 else None
def clear_rate():
    subprocess.run(['npx','wrangler','d1','execute','hamy-db','--remote','--json','--command','DELETE FROM ai_usage'],
                   cwd='/tmp/hamy', env={**os.environ,'CLOUDFLARE_API_TOKEN':open('/tmp/cftok').read().strip()},
                   capture_output=True)
i = 0
for name, text in CASES:
    if only and only not in name: continue
    if i % 5 == 0: clear_rate()
    i += 1
    dt, replies = ask(text)
    print(f'=== {name}  ({dt:.1f}s)')
    print('س:', text)
    for r in replies:
        print('ج:', r.replace('\n', ' / '))
    print()
