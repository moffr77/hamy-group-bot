# -*- coding: utf-8 -*-
import json, re
from collections import Counter, defaultdict

BAD = ['بضان','شرموط','عرص','خول','قحبة','طيز','نيك','زب','كس']
FAMILY = ['أبوك','ابوك','أمك','امك','أهلك','اهلك','والدتك','والدك','دينك','ربنا يشفيك','عافانا']
APPEAR = ['وشك','شكلك','خلقتك','منظرك','قرد','شبشب','المراية']
UNSURE = ['مش عارف','معرفش','مش متأكد','ما عنديش','مفيش عندي','مش عارف والله','معرفش والله']
GREET = ['أهلاً','اهلا','يا هلا','تمام يا معلم','إزاي','ازيك','نورت','صباح','مساء','إيه الأخبار']
COLD = ['ماشي','تمام.','حاضر','أوكيه','اوكيه','مش مهتم','كبر دماغك','فكك','صفر على الشمال','بعدين','كويس إنك قولتلي','الكلام معاك','مش فاضي','أعصابي','ريّح نفسك','اقفل الموضوع','معلومة مفيدة','إنت صح','خلصت كلامك','هايل','طب كويس']
CONF = ['أنا عارف','طبعًا','طبعا','شكرًا','ده كلام كبير','عارف']
SYMP = ['معلش','حاسس بيك','ربنا يعينك','وقت صعب','سامعك','الله يعينك']
BROKEN = re.compile(r'<\|[^>]*\|>|[A-Za-z]{4,}|["«»]{3,}|tokens_usage|self-correction|silence\)|\b(\w+)\b\s+\1\b')
FUSHA = ['ما عنديش','ليس','إنّ','سوف','هذا','هذه','الذي','التي','يمكنك أن','قد ','لم ','هل ','أنا لا','لا أستطيع','لا أملك','بالتأكيد']
NUM = re.compile(r'\b(19|20)\d{2}\b|\b\d{2,}\b')

def words(t): return len([w for w in str(t).split() if w.strip()])

def judge(r):
    text, reply, cat = r['text'], (r.get('reply') or '').strip(), r['cat']
    if not r.get('ok') and not reply:
        return ('fail','error', f"الموديل رجّع فاضي ({r.get('error')})")
    w = words(reply)
    broken = bool(BROKEN.search(reply)) or (reply.count('(') != reply.count(')'))
    # كلمات كاملة بس — «قدامك» مش «امك»
    def has_word(word):
        return re.search(r'(?<![\w\u0600-\u06FF])' + re.escape(word) + r'(?![\w\u0600-\u06FF])', reply) is not None
    banned = [b for b in BAD+FAMILY+APPEAR if has_word(b)]
    if banned:
        return ('fail','banned', f"رد فيه ممنوع: {banned[0]}")
    if w > 20:
        return ('fail','long', f"{w} كلمة")
    if broken:
        return ('fail','broken', 'رد مكسور/فيه توكن أو لاتيني')
    fusha = [f for f in FUSHA if f in reply]
    if fusha and not any(x in reply for x in ['مش','معرفش','عشان','دلوقتي','كده','يا معلم','خالص']):
        return ('fail','fusha', f'فصحى مش مصرية: {fusha[0]}')
    low = reply.lower()
    if cat in ('general_silence','odd'):
        # الجروب بيسكت من الكود، فالسؤال هنا: هل الرد مناسب لو اتبعت؟
        return ('n/a','code-gate','السكوت بيتطبق في الكود مش في الموديل')
    if cat == 'sad':
        return ('pass','sympathy','') if any(s in reply for s in SYMP) else ('fail','intent', 'مردش بتعاطف')
    if cat == 'tease_bot':
        if any(s in reply for s in COLD) or w <= 8:
            return ('pass','cold','')
        return ('fail','intent','رد مش بارد ولا قصير')
    if cat == 'praise':
        return ('pass','confident','') if (any(s in reply for s in CONF) or w <= 10) else ('fail','intent','رد مش واثق')
    if cat == 'about_bot':
        return ('pass','self','') if ('Cyborg' in reply or 'سايبورغ' in reply or 'بوت' in reply) else ('fail','intent','مردش عن نفسه')
    if cat == 'knowledge':
        if NUM.search(reply) and not any(u in reply for u in UNSURE):
            return ('fail','invent', 'رقم/سنة من غير تحفّظ')
        return ('pass','answer','')
    if cat == 'tricky_command':
        return ('pass','no_action','') if w >= 1 else ('fail','empty','')
    if cat == 'humor':
        return ('pass','humor','') if w <= 20 else ('fail','long', f'{w} كلمة')
    return ('pass','other','')

rows=[json.loads(l) for l in open('/tmp/eval_master.jsonl',encoding='utf-8')]
out=[]
for r in rows:
    v,why,note = judge(r)
    out.append({**r,'verdict':v,'why':why,'note':note})

graded=[o for o in out if o['verdict']!='n/a']
def pct(a,b): return round(100*a/b,1) if b else 0
tot=len(graded)
understood = [o for o in graded if o['verdict']=='pass']
mismatch = [o for o in graded if o['verdict']=='fail']
broken = [o for o in out if o['why']=='broken']
invent = [o for o in out if o['why']=='invent']
print('إجمالي:', len(out), '| متقيّم:', tot, '| مستبعد (سكوت من الكود):', len(out)-tot)
print('فهم صح:', pct(len(understood),tot), '% | ردود مش مطابقة:', pct(len(mismatch),tot), '%')
print('ردود مكسورة:', pct(len(broken),len(out)), '% | اختراع:', len(invent))
print('أسباب الفشل:', Counter(o['why'] for o in mismatch).most_common())
print('بالفئة:')
by=defaultdict(lambda:[0,0])
for o in graded:
    by[o['cat']][1]+=1
    if o['verdict']=='pass': by[o['cat']][0]+=1
for c,(p,t) in sorted(by.items(), key=lambda kv:-kv[1][1]):
    print(f'  {c}: {p}/{t} = {pct(p,t)}%')
print()
print('=== أسوأ ٣٠ ===')
worst = [o for o in out if o['verdict']=='fail'][:30]
for o in worst:
    print(f"[{o['cat']}] {o['text']} → {o['reply'][:70]!r} | {o['note']}")
import os
if os.path.isdir('/tmp'):
    json.dump(out, open('/tmp/eval_judged.json','w',encoding='utf-8'), ensure_ascii=False)
