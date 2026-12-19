#!/usr/bin/env python3
"""بانرات Cyborg: ألوان زاهية، لون مختلف لكل قسم، ونص أبيض على مساحة غامقة شفافة عشان التباين."""
import os, math
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H = 1024, 410
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets", "banners")
F_KUFI = "/usr/share/fonts/truetype/noto/NotoKufiArabic-Black.ttf"
F_SANS_B = "/usr/share/fonts/truetype/noto/NotoSansArabic-Bold.ttf"
F_LAT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
F_LAT_TITLE = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def hexc(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def gradient(c1, c2):
    small = Image.new("RGB", (16, 16))
    d = ImageDraw.Draw(small)
    a, b = hexc(c1), hexc(c2)
    for y in range(16):
        for x in range(16):
            t = x / 15 * 0.6 + y / 15 * 0.4
            d.point((x, y), tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3)))
    return small.resize((W, H), Image.BICUBIC)


def shield_poly(cx, cy, w, h):
    pts = [(cx - w / 2, cy - h / 2 + h * 0.10), (cx, cy - h / 2), (cx + w / 2, cy - h / 2 + h * 0.10),
           (cx + w / 2, cy - h / 2 + h * 0.52)]
    top = cy - h / 2
    for i in range(25):
        t = i / 24
        x = (cx + w / 2) + ((cx - w / 2) - (cx + w / 2)) * t
        y = top + h * 0.52 + math.sin(math.pi * t) * ((cy + h / 2) - (top + h * 0.52))
        pts.append((x, y))
    return pts


def draw_mark(img, cx, cy, scale=1.0):
    w, h = 185 * scale, 225 * scale
    mask = Image.new("L", (W, H), 0)
    ImageDraw.Draw(mask).polygon(shield_poly(cx, cy, w, h), fill=255)
    fill = Image.new("RGB", (W, H), (255, 255, 255))
    img.paste(fill, (0, 0), mask)
    d = ImageDraw.Draw(img)
    poly = shield_poly(cx, cy, w, h)
    d.line(poly + [poly[0]], fill=(255, 255, 255), width=4, joint="curve")
    d.line([(cx - w * 0.22, cy + h * 0.02), (cx - w * 0.05, cy + h * 0.17)], fill=(24, 40, 60), width=int(15 * scale))
    d.line([(cx - w * 0.05, cy + h * 0.17), (cx + w * 0.26, cy - h * 0.18)], fill=(24, 40, 60), width=int(15 * scale))


def fit_font(path, text, max_w, start, min_size=28):
    size = start
    while size > min_size:
        f = ImageFont.truetype(path, size)
        if f.getbbox(text)[2] <= max_w:
            return f
        size -= 2
    return ImageFont.truetype(path, min_size)


def make(kind, title, subtitle, c1, c2):
    img = gradient(c1, c2).convert("RGBA")
    # دوائر فاتحة زخرفية
    deco = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dd = ImageDraw.Draw(deco)
    for r, a in ((420, 26), (300, 30), (180, 34)):
        dd.ellipse([W * 0.16 - r, H * 0.5 - r, W * 0.16 + r, H * 0.5 + r], outline=(255, 255, 255, a), width=3)
    for i in range(-H, W, 54):
        dd.line([(i, H), (i + H, 0)], fill=(255, 255, 255, 14), width=2)
    img = Image.alpha_composite(img, deco)

    draw_mark(img, 190, H / 2 - 6, 1.0)

    # مساحة نص شبه شفافة عشان النص الأبيض يبان على أي لون
    scrim = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(scrim).rounded_rectangle([W * 0.34, 58, W - 40, H - 58], radius=28, fill=(10, 22, 36, 74))
    img = Image.alpha_composite(img, scrim)

    d = ImageDraw.Draw(img)
    right = W - 78
    # عنوان لاتيني زي Cyborg مالوش حروف في خط الكوفي، فبيتكتب بخط لاتيني عريض.
    title_font = F_KUFI if any("\u0600" <= ch <= "\u06ff" for ch in title) else F_LAT_TITLE
    ft = fit_font(title_font, title, 700, 104)
    bb = ft.getbbox(title)
    d.text((right, H / 2 - 92 - bb[1] / 2 + 8), title, font=ft, fill=(255, 255, 255), anchor="ra")
    fs = fit_font(F_SANS_B, subtitle, 660, 40, 28)
    d.text((right, H / 2 + 44), subtitle, font=fs, fill=(255, 255, 255), anchor="ra")
    d.rounded_rectangle([right - 90, H / 2 + 44 + fs.getbbox(subtitle)[3] + 18, right,
                         H / 2 + 44 + fs.getbbox(subtitle)[3] + 26], radius=4, fill=(255, 255, 255, 235))
    d.text((74, H - 56), "@HamyGroupBot", font=ImageFont.truetype(F_LAT, 24), fill=(255, 255, 255, 210))

    path = os.path.join(OUT, kind + ".png")
    img.convert("RGB").convert("P", palette=Image.ADAPTIVE, colors=128).save(path, "PNG", optimize=True)
    return path


CARDS = [
    ("main",     "Cyborg",    "حماية وألعاب وهمسة ونقط", "#22D3EE", "#2563EB"),
    ("protect",  "الحماية",   "قفل الروابط والتوجيه والكلام", "#34D399", "#0D9488"),
    ("settings", "الإعدادات", "كل حاجة بالزراير، من غير أوامر", "#60A5FA", "#4338CA"),
    ("games",    "الألعاب",   "تخمين، سؤال وجواب، أسرع واحد", "#C084FC", "#7C3AED"),
    ("points",   "النقط",     "نقط على الكلام والمشاركة", "#FBBF24", "#F97316"),
    ("whisper",  "همسة",      "رسالة سرية لصاحبك محدش يشوفها", "#38BDF8", "#0EA5E9"),
    ("confess",  "صارحني",    "صراحتك توصل من غير اسمك", "#F472B6", "#DB2777"),
]

for args in CARDS:
    p = make(*args)
    print(p, os.path.getsize(p) // 1024, "KB")
