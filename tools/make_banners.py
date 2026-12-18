#!/usr/bin/env python3
"""يولّد بانرات حامي: نفس الهوية، لون مميز لكل قسم. مفيش نصوص إنجليزي غير اسم البوت."""
import os, math
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H = 1024, 410
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets", "banners")
F_KUFI = "/usr/share/fonts/truetype/noto/NotoKufiArabic-Black.ttf"
F_SANS_B = "/usr/share/fonts/truetype/noto/NotoSansArabic-SemiBold.ttf"
F_SANS = "/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf"
F_LAT = "/usr/share/fonts/truetype/noto/NotoSans-SemiBold.ttf"

def hexc(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))

def gradient(c1, c2):
    small = Image.new("RGB", (16, 16))
    d = ImageDraw.Draw(small)
    a, b = hexc(c1), hexc(c2)
    for y in range(16):
        for x in range(16):
            t = (x / 15 * 0.55 + y / 15 * 0.45)
            d.point((x, y), tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3)))
    return small.resize((W, H), Image.BICUBIC)

def glow(accent, cx, cy, r, alpha=120):
    layer = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(layer)
    steps = 26
    for i in range(steps, 0, -1):
        rr = r * i / steps
        d.ellipse([cx - rr, cy - rr * 0.92, cx + rr, cy + rr * 0.92],
                  fill=int(alpha * (1 - i / steps) ** 1.6))
    layer = layer.filter(ImageFilter.GaussianBlur(28))
    tint = Image.new("RGB", (W, H), hexc(accent))
    return tint, layer

def shield_poly(cx, cy, w, h):
    """درع: قمة مستديرة وقاع مدبب."""
    pts = []
    left, right = cx - w / 2, cx + w / 2
    top, bottom = cy - h / 2, cy + h / 2
    pts.append((left, top + h * 0.10))
    pts.append((cx, top))
    pts.append((right, top + h * 0.10))
    pts.append((right, top + h * 0.52))
    # منحنى القاع
    for i in range(25):
        t = i / 24
        x = right + (left - right) * t
        y = top + h * 0.52 + math.sin(math.pi * t) * (bottom - (top + h * 0.52))
        pts.append((x, y))
    return pts

def draw_mark(img, accent, cx, cy, scale=1.0):
    w, h = 190 * scale, 230 * scale
    mask = Image.new("L", (W, H), 0)
    ImageDraw.Draw(mask).polygon(shield_poly(cx, cy, w, h), fill=255)
    grad = gradient(accent, "#FFFFFF").rotate(-18, expand=False)
    img.paste(grad, (0, 0), mask)
    # حافة داخلية
    d = ImageDraw.Draw(img)
    poly = shield_poly(cx, cy, w, h)
    d.line(poly + [poly[0]], fill=tuple(min(255, int(c * 0.75)) for c in hexc(accent)), width=6, joint="curve")
    # علامة صح
    d.line([(cx - w * 0.22, cy + h * 0.02), (cx - w * 0.05, cy + h * 0.17)], fill=(255, 255, 255), width=int(16 * scale))
    d.line([(cx - w * 0.05, cy + h * 0.17), (cx + w * 0.26, cy - h * 0.18)], fill=(255, 255, 255), width=int(16 * scale))

def fit_font(path, text, max_w, start, min_size=28):
    size = start
    while size > min_size:
        f = ImageFont.truetype(path, size)
        if f.getbbox(text)[2] <= max_w:
            return f
        size -= 2
    return ImageFont.truetype(path, min_size)

def make(kind, title, subtitle, bg1, bg2, accent):
    img = gradient(bg1, bg2).convert("RGB")
    tint, mask = glow(accent, W * 0.30, H * 0.55, 430, 130)
    img = Image.composite(tint, img, mask.point(lambda v: int(v * 0.85)))
    # خيوط قطرية خفيفة
    lines = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dl = ImageDraw.Draw(lines)
    for i in range(-H, W, 46):
        dl.line([(i, H), (i + H, 0)], fill=hexc(accent) + (16,), width=2)
    img = Image.alpha_composite(img.convert("RGBA"), lines).convert("RGB")
    # إطار
    d = ImageDraw.Draw(img, "RGBA")
    d.rounded_rectangle([18, 18, W - 18, H - 18], radius=34, outline=hexc(accent) + (110,), width=3)
    draw_mark(img, accent, 200, H / 2 - 6, 1.0)
    # النص: عربي من اليمين
    right = W - 78
    ft = fit_font(F_KUFI, title, 720, 106)
    bb = ft.getbbox(title)
    ty = H / 2 - 96 - bb[1] / 2 + 10
    d.text((right, ty), title, font=ft, fill=(255, 255, 255), anchor="ra")
    fs = fit_font(F_SANS_B, subtitle, 700, 44, 30)
    sy = H / 2 + 46
    d.text((right, sy), subtitle, font=fs, fill=(226, 234, 245), anchor="ra")
    sb = fs.getbbox(subtitle)
    bar_y = sy + sb[3] + 20
    # شريط لون تحت النص
    d.rounded_rectangle([right - 96, bar_y, right, bar_y + 8], radius=4, fill=hexc(accent) + (235,))
    # اسم البوت
    fl = ImageFont.truetype(F_LAT, 26)
    d.text((74, H - 62), "@HamyGroupBot", font=fl, fill=hexc(accent) + (190,))
    path = os.path.join(OUT, kind + ".png")
    img.convert("P", palette=Image.ADAPTIVE, colors=96).save(path, "PNG", optimize=True)
    return path

CARDS = [
    ("main",     "حامي",       "حماية وألعاب وهمسة ونقط", "#0B1A33", "#060D1C", "#22D3EE"),
    ("protect",  "الحماية",    "قفل الروابط والتوجيه والكلام الوسخ", "#07241D", "#04140F", "#34D399"),
    ("settings", "الإعدادات",  "كل حاجة بالزراير، من غير أوامر", "#131E33", "#080E1B", "#7DD3FC"),
    ("games",    "الألعاب",    "تخمين، سؤال وجواب، أسرع واحد، صارحني", "#1C1036", "#0E0821", "#A78BFA"),
    ("points",   "النقط",      "نقط على الكلام والمشاركة وتوب للجروب", "#2B1B06", "#150D03", "#F5B93F"),
    ("whisper",  "همسة",       "رسالة سرية لصاحبك، محدش يشوفها", "#0D1836", "#060C1E", "#60A5FA"),
    ("confess",  "صارحني",     "صراحتك توصل لصاحبك من غير اسمك", "#2B0A23", "#160512", "#F472B6"),
]
for args in CARDS:
    print(make(*args), os.path.getsize(os.path.join(OUT, args[0] + ".png")) // 1024, "KB")
