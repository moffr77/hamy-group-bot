#!/usr/bin/env python3
"""يحوّل صور البانرات لملف JS واحد (base64) عشان تتشحن مع الـWorker."""
import base64, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "assets", "banners")
KINDS = ["main", "protect", "settings", "games", "points", "whisper", "confess"]
out = ["// مولّد آليًا من tools/build_banners.py — متعدّلش بالإيد.", "export const BANNERS = {"]
total = 0
for k in KINDS:
    data = open(os.path.join(SRC, k + ".png"), "rb").read()
    total += len(data)
    out.append(f'  {k}: "{base64.b64encode(data).decode()}",')
out.append("};")
out.append(f"export const BANNER_BYTES = {total};")
open(os.path.join(ROOT, "src", "banners.js"), "w").write("\n".join(out) + "\n")
print("banners:", len(KINDS), "total png KB:", total // 1024, "js KB:", os.path.getsize(os.path.join(ROOT, "src", "banners.js")) // 1024)
