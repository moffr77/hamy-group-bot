#!/usr/bin/env python3
"""يحوّل صور البانرات في assets/banners إلى src/banners.js (base64) — الوركر ملهوش ملفات."""
import base64, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "assets", "banners")
OUT = os.path.join(ROOT, "src", "banners.js")
ORDER = ["main", "protect", "settings", "games", "points", "whisper", "confess", "quran", "zakhrafa"]

lines = ["// مولّد آليًا من tools/build_banners.py — متعدّلش بالإيد.", "export const BANNERS = {"]
for kind in ORDER:
    path = os.path.join(SRC, kind + ".png")
    with open(path, "rb") as fh:
        data = base64.b64encode(fh.read()).decode()
    lines.append(f'  {kind}: "{data}",')
lines.append("};")
with open(OUT, "w", encoding="utf-8") as fh:
    fh.write("\n".join(lines) + "\n")
print(OUT, os.path.getsize(OUT) // 1024, "KB")
