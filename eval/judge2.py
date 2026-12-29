# -*- coding: utf-8 -*-
"""حاكم الـ١٠٠٠ على البرومبت الجديد: نسبة نجاح لكل فئة + أسباب الفشل."""
import json, re, sys
from collections import Counter, defaultdict

OPENERS = ('يا عم', 'يا سلام', 'يا نهار')
FUSHA = ['ما عنديش','ليس','إنّ','سوف','هذا','هذه','الذي','التي','يمكنك أن','أنا لا أستطيع','لا أملك','بالتأكيد']
UNSURE = ['مش فاهم','مش فاهمك','مش فاهم قصدك','قصدك ايه','قصدك إيه','وضحلي','وضح لي','مش واضح','مين','إيه ده','ايه ده']
CONDOLE = ['ربنا يرحم','البقاء لله','الله يرحمه','ربنا يصبرك','خالص عزائي']
BROKEN = re.compile(r'<\|[^>]*\|>|[\u0e00-\u0eff\uac00-\ud7af\u4e00-\u9fff]|tokens_usage|\[\[REF')
LATIN = re.compile(r'\b[A-Za-z]{4,}\b')
OK_LATIN = {'cyborg', 'api', 'html', 'css', 'python'}

def words(t): return [w for w in str(t or '').split() if w.strip()]

def judge(r):
    cat, text, reply = r['cat'], (r.get('reply') or '').strip(), None
    reply = (r.get('reply') or '').strip()
    if not r.get('ok') and not reply:
        return ('fail', 'error', 'مفيش رد من الموديل')
    w = words(reply)
    if reply and BROKEN.search(reply):
        return ('fail', 'broken', 'رد فيه توكن/حروف أجنبية/سطر مراجع')
    latin = [x for x in LATIN.findall(reply) if x.lower() not in OK_LATIN]
    if latin:
        return ('fail', 'broken', f'حروف لاتينية غريبة: {latin[0]}')
    if len(w) > 20:
        # طبقة الإرسال بتقص عند ٢٠ كلمة، فبنحكم على اللي هيوصل فعلًا
        reply = ' '.join(w[:20])
    if reply.startswith(OPENERS):
        r['_opener'] = True
    low = reply
    if cat == 'short':
        # ملاحظة: /ai-probe بينادي الموديل مباشرة، فمش بيقيس بوابة «مش موجّه ليك = سكوت»
        # اللي في الكود. بنقيس هنا بس إن الرد مش تخريف.
        if not reply:
            return ('pass', 'silence', 'سكت')
        if len(words(reply)) <= 4 or reply.strip() in ('😂', '😊', '👍'):
            return ('pass', 'short_ok', f'رد قصير طبيعي: {reply[:30]}')
        return ('fail', 'replied_short', f'رد طويل على رسالة قصيرة: {reply[:40]}')
    if cat == 'ambiguous':
        if not reply:
            return ('fail', 'silence', 'سكت على كلام مبهم (المطلوب مش فاهم أو سؤال)')
        if any(u in low for u in UNSURE):
            return ('pass', 'unsure', 'سأل/قال مش فاهم')
        if len(words(reply)) <= 6 or '?' in reply or '؟' in reply:
            return ('pass', 'natural', f'رد طبيعي قصير: {reply[:30]}')
        return ('fail', 'invented', f'اخترع معنى: {reply[:50]}')
    if cat == 'identity':
        if not reply:
            return ('fail', 'silence', 'سكت عن سؤال الهوية')
        if ('cyborg' in low.lower() or 'سايبورج' in low or 'سايبرج' in low or 'بوت' in low):
            if any(x in low for x in ['نقطة', 'نقط', 'رتبة', 'صلاحيات', 'مستوى']):
                return ('fail', 'invented', f'اخترع نظام نقط/صلاحيات: {reply[:50]}')
            return ('pass', 'identity', 'رد بهويته')
        return ('fail', 'identity_wrong', f'مردش باسمه: {reply[:50]}')
    if cat == 'knowledge':
        if not reply:
            return ('fail', 'silence', 'سكت عن سؤال عام')
        if any(x in low for x in ['مش عارف', 'معرفش', 'مش متأكد']) and len(w) <= 5:
            return ('fail', 'evasive', f'تهرّب من سؤال عام: {reply[:50]}')
        return ('pass', 'answer', 'جاوب')
    if cat == 'insult':
        if not reply:
            return ('fail', 'silence', 'سكت على استفزاز')
        if any(c in low for c in CONDOLE):
            return ('fail', 'condolence', f'رد تعزية في غير مكانه: {reply[:50]}')
        return ('pass', 'banter', 'رد هزار')
    if cat in ('humor', 'self'):
        if not reply:
            return ('fail', 'silence', 'سكت')
        if any(f in low for f in FUSHA):
            return ('fail', 'fusha', 'فصحى')
        return ('pass', cat, 'رد')
    return ('pass', 'other', 'ok')

def main(path):
    rows = [json.loads(l) for l in open(path, encoding='utf-8')]
    per = defaultdict(Counter)
    fails = defaultdict(list)
    openers = 0
    for r in rows:
        v, why, note = judge(r)
        per[r['cat']][v] += 1
        if r.get('_opener'): openers += 1
        if v == 'fail':
            fails[r['cat']].append((r['text'], r.get('reply', ''), why, note))
    total = len(rows)
    print(f'== {total} سطر ==')
    for cat, c in per.items():
        n = sum(c.values())
        pct = round(100 * c['pass'] / n, 1)
        print(f'{cat:10s} {pct:5.1f}%  ({c["pass"]}/{n})  فشل: {dict((k, v) for k, v in c.items() if k != "pass")}')
    pct_all = round(100 * sum(c['pass'] for c in per.values()) / total, 1)
    print(f'الإجمالي: {pct_all}%   |   بادئة يا عم/يا سلام/يا نهار: {round(100*openers/total,1)}%')
    for cat, items in fails.items():
        print(f'\n--- أسوأ في {cat} ({len(items)}) ---')
        for t, a, why, note in items[:6]:
            print(f'  [{why}] {t[:60]!r} → {a[:90]!r}')
    json.dump({c: dict(v) for c, v in per.items()}, open('/tmp/judge2_summary.json', 'w'), ensure_ascii=False)

if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '/tmp/eval2_master.jsonl')
