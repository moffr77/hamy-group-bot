import json
import re
import subprocess
import os

raw = open('/downloads/tg_2026-12-30-b70d4c89.txt', encoding='utf-8').read()

# ١) فحص علامات الترقيم الغريبة اللي محمد شافها قبل كده (تطويل + حركة + همزة فوق)
bad = []
for i, ch in enumerate(raw):
    if ch == '\u0640':
        bad.append(('tatweel', i, raw[max(0, i - 6):i + 6]))
    if ch == '\u0654':
        bad.append(('hamza-above', i, raw[max(0, i - 6):i + 6]))
print('suspicious marks:', bad[:10] if bad else 'none')

# ٢) تقسيم الباكدج لبلوكات
blocks = re.findall(r'<blockquote>(.*?)</blockquote>\s*\n+\s*(https://\S+)', raw, re.S)
print('blocks found:', len(blocks))
for i, (body, url) in enumerate(blocks, 1):
    print('--- block', i, 'url', url)
    print(body.strip()[:80].replace('\n', ' | '))

rows = []
times = [('2026-12-30T17:30:00.000Z', 'habr-2026-12-30-1930'), ('2026-12-30T19:30:00.000Z', 'habr-2026-12-30-2130')]
for (body, url), (due, key) in zip(blocks, times):
    text = '<blockquote>' + body.rstrip() + '\n</blockquote>\n\n' + url
    rows.append((key, due, text))

json.dump(rows, open('/tmp/habr_rows.json', 'w'), ensure_ascii=False, indent=1)
for key, due, text in rows:
    print('KEY', key, 'DUE', due, 'len', len(text))
