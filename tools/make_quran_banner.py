#!/usr/bin/env python3
"""بانر قسم القرآن: مصحف مفتوح حقيقي (صفحتين متقابلتين) على خلفية سودة بإطار ذهبي — من غير عنوان ولا لوجو."""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFilter

import make_banners as B

W, H = B.W, B.H
S = B.S
w, h = W * S, H * S
OUT = B.OUT
BLACK, GOLD_D, GOLD, GOLD_L = B.BLACK, B.GOLD_D, B.GOLD, B.GOLD_L
CREAM = B.CREAM


def trim(im, bg=(13, 15, 18), tol=18):
    """قص الهامش الفاضي حوالين نص الصفحة، عشان المصحف يبان مليان."""
    px = im.load()
    W_, H_ = im.size
    def row_has(y):
        for x in range(0, W_, 2):
            r, g, b = px[x, y][:3]
            if abs(r - bg[0]) > tol or abs(g - bg[1]) > tol or abs(b - bg[2]) > tol:
                return True
        return False
    def col_has(x):
        for y in range(0, H_, 2):
            r, g, b = px[x, y][:3]
            if abs(r - bg[0]) > tol or abs(g - bg[1]) > tol or abs(b - bg[2]) > tol:
                return True
        return False
    top, bot = 0, H_ - 1
    while top < bot and not row_has(top):
        top += 1
    while bot > top and not row_has(bot):
        bot -= 1
    left, right = 0, W_ - 1
    while left < right and not col_has(left):
        left += 1
    while right > left and not col_has(right):
        right -= 1
    pad = 12
    return im.crop((max(0, left - pad), max(0, top - pad), min(W_, right + pad), min(H_, bot + pad)))


def page_image(path, height):
    im = trim(Image.open(path).convert("RGB"))
    ratio = height / im.height
    return im.resize((int(im.width * ratio), height), Image.LANCZOS)


def build(left_path, right_path):
    img = Image.new("RGB", (w, h), BLACK)
    img = B.glow(img)
    img = B.pattern(img).convert("RGB")

    # ظل ناعم تحت المصحف
    shadow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ds = ImageDraw.Draw(shadow)
    ds.ellipse([w * 0.18, h * 0.80, w * 0.82, h * 0.96], fill=(0, 0, 0, 190))
    shadow = shadow.filter(ImageFilter.GaussianBlur(18 * S))
    img = Image.alpha_composite(img.convert("RGBA"), shadow).convert("RGB")

    ph = int(h * 0.68)
    left = page_image(left_path, ph)
    right = page_image(right_path, ph)
    gap = int(6 * S)
    total = left.width + right.width + gap
    x0 = (w - total) // 2
    y0 = int(h * 0.085)

    # إطار ورقي رقيق حوالين الصفحتين (شكل المصحف المفتوح)
    pad = int(9 * S)
    paper = Image.new("RGB", (total + pad * 2, ph + pad * 2), (10, 10, 13))
    paper.paste(left, (pad, pad))
    paper.paste(right, (pad + left.width + gap, pad))
    d = ImageDraw.Draw(paper)
    d.rectangle([0, 0, paper.width - 1, paper.height - 1], outline=GOLD_D, width=max(1, S))
    img.paste(paper, (x0 - pad, y0 - pad))

    # خط الانفتاح في النص: تدرّج غامق رفيع بين الصفحتين
    seam = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    dsx = ImageDraw.Draw(seam)
    cx = x0 + left.width + gap // 2
    dsx.rectangle([cx - 2 * S, y0, cx + 2 * S, y0 + ph], fill=(0, 0, 0, 160))
    seam = seam.filter(ImageFilter.GaussianBlur(3 * S))
    img = Image.alpha_composite(img.convert("RGBA"), seam).convert("RGB")

    img = B.frame(img.convert("RGBA")).convert("RGB")

    # سطر صغير تحت المصحف: عدد السور والصفحات
    d = ImageDraw.Draw(img)
    line = "114 سورة، 604 صفحة، آية اليوم"
    f = B.fit(B.F_SANS, line, 620 * S, 38 * S)
    d.text((w // 2, int(h * 0.925)), line, font=f, fill=CREAM + (255,), anchor="ms")

    img = img.convert("RGB").resize((W, H), Image.LANCZOS)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, "quran.png")
    img.convert("P", palette=Image.ADAPTIVE, colors=128).save(path, "PNG", optimize=True)
    return path


if __name__ == "__main__":
    left, right = sys.argv[1], sys.argv[2]
    print(build(left, right))
