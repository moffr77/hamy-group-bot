#!/usr/bin/env python3
"""بانرات Cyborg الجديدة: أسود وذهبي، إطار مزخرف، عنوان عربي بخط كوفي، وتدرّج ذهبي على النص."""
import math, os
from PIL import Image, ImageDraw, ImageFont

W, H = 1200, 480
S = 2  # supersample عشان الحروف تطلع ناعمة
w, h = W * S, H * S
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets", "banners")

F_KUFI = "/usr/share/fonts/truetype/noto/NotoKufiArabic-Black.ttf"
F_SANS = "/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf"
F_SANS_B = "/usr/share/fonts/truetype/noto/NotoSansArabic-Bold.ttf"
F_SERIF = "/usr/share/fonts/truetype/liberation2/LiberationSerif-Bold.ttf"

BLACK = (7, 7, 10)
GOLD_D = (150, 112, 44)
GOLD = (201, 166, 78)
GOLD_L = (243, 223, 162)
CREAM = (233, 223, 199)
INK = (18, 15, 11)


def font(path, size):
    try:
        return ImageFont.truetype(path, size)
    except Exception:
        return ImageFont.truetype(F_SANS_B, size)


def glow(img):
    """هالة ذهبية خفيفة في النص الشمال + تدرّج عمودي بسيط."""
    px = img.load()
    cx, cy = w * 0.68, h * 0.52
    rad = w * 0.55
    for y in range(0, h, 2):
        for x in range(0, w, 2):
            d = math.hypot(x - cx, y - cy) / rad
            t = max(0.0, 1.0 - d) ** 2.2
            r = int(BLACK[0] + 26 * t)
            g = int(BLACK[1] + 20 * t)
            b = int(BLACK[2] + 6 * t)
            for dy in (0, 1):
                for dx in (0, 1):
                    if x + dx < w and y + dy < h:
                        px[x + dx, y + dy] = (r, g, b)
    return img


def star8(d, cx, cy, r, color, width=2):
    """نجمة ثمانية (رُبع الحزب) — زخرفة إسلامية."""
    for rot in (0, math.pi / 4):
        pts = []
        for i in range(4):
            a = rot + i * math.pi / 2
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
        d.polygon(pts, outline=color, width=width)


def pattern(img):
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    step = 150 * S
    for gy in range(-1, h // step + 2):
        for gx in range(-1, w // step + 2):
            cx = gx * step + (step // 2 if gy % 2 else 0)
            cy = gy * step
            star8(d, cx, cy, 34 * S, (201, 166, 78, 20), max(1, S))
            star8(d, cx, cy, 15 * S, (201, 166, 78, 14), max(1, S))
    return Image.alpha_composite(img.convert("RGBA"), layer)


def frame(img):
    d = ImageDraw.Draw(img)
    m1, m2 = 22 * S, 34 * S
    d.rectangle([m1, m1, w - m1, h - m1], outline=GOLD_D + (255,), width=2 * S)
    d.rectangle([m2, m2, w - m2, h - m2], outline=GOLD + (255,), width=max(1, S))
    # زوايا مزخرفة
    L = 70 * S
    for (x, y, sx, sy) in ((m2, m2, 1, 1), (w - m2, m2, -1, 1), (m2, h - m2, 1, -1), (w - m2, h - m2, -1, -1)):
        d.line([(x, y), (x + sx * L, y)], fill=GOLD_L + (255,), width=3 * S)
        d.line([(x, y), (x, y + sy * L)], fill=GOLD_L + (255,), width=3 * S)
        d.regular_polygon((x + sx * 16 * S, y + sy * 16 * S, 6 * S), 4, rotation=45, fill=GOLD_L + (255,))
    return img


def medallion(img):
    d = ImageDraw.Draw(img)
    cx, cy, r = 200 * S, h // 2, 128 * S
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=GOLD_D + (255,), width=3 * S)
    d.ellipse([cx - r + 12 * S, cy - r + 12 * S, cx + r - 12 * S, cy + r - 12 * S], outline=GOLD + (255,), width=max(1, S))
    star8(d, cx, cy, r * 0.78, GOLD + (230,), 2 * S)
    # درع صغير في النص
    sw, sh = 74 * S, 90 * S
    pts = [(cx - sw / 2, cy - sh / 2 + 10 * S), (cx, cy - sh / 2), (cx + sw / 2, cy - sh / 2 + 10 * S),
           (cx + sw / 2, cy - sh / 2 + 46 * S)]
    top = cy - sh / 2
    for i in range(30):
        t = i / 29
        x = (cx + sw / 2) + ((cx - sw / 2) - (cx + sw / 2)) * t
        y = top + 46 * S + math.sin(math.pi * t) * ((cy + sh / 2) - (top + 46 * S))
        pts.append((x, y))
    d.polygon(pts, outline=GOLD_L + (255,), width=3 * S)
    d.line([(cx - 15 * S, cy + 2 * S), (cx - 3 * S, cy + 16 * S)], fill=GOLD_L + (255,), width=7 * S)
    d.line([(cx - 3 * S, cy + 16 * S), (cx + 20 * S, cy - 14 * S)], fill=GOLD_L + (255,), width=7 * S)
    return img


def gold_text(img, xy, text, fnt, anchor="ra"):
    """نص بتدرّج ذهبي: قناع + تدرّج عمودي."""
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).text(xy, text, font=fnt, fill=255, anchor=anchor)
    grad = Image.new("RGB", (w, h), GOLD_D)
    d = ImageDraw.Draw(grad)
    for y in range(h):
        t = y / h
        c = tuple(int(GOLD_L[i] + (GOLD_D[i] - GOLD_L[i]) * min(1, max(0, t * 1.6))) for i in range(3))
        d.line([(0, y), (w, y)], fill=c)
    img.paste(grad, (0, 0), mask)
    return img


def fit(path, text, max_w, start, min_size=20):
    size = start
    while size > min_size:
        f = font(path, size)
        box = f.getbbox(text)
        if box[2] - box[0] <= max_w:
            return f
        size -= 2
    return font(path, min_size)


def make(kind, eyebrow, title, tagline, latin=False):
    img = Image.new("RGB", (w, h), BLACK)
    img = glow(img)
    img = pattern(img).convert("RGB")
    img = frame(img.convert("RGBA"))
    img = medallion(img).convert("RGBA")

    right = w - 96 * S
    d = ImageDraw.Draw(img)

    f_eye = fit(F_SANS_B, eyebrow, 520 * S, 34 * S)
    d.text((right, h * 0.20), eyebrow, font=f_eye, fill=GOLD + (255,), anchor="ra")

    if latin:
        title_text = "\u2009".join(title)
        title_path = F_SERIF
        start = 132 * S
    else:
        title_text = title
        title_path = F_KUFI
        start = 120 * S

    # العنوان في منتصف المساحة بين الشريط العلوي والخط السفلي — مساحة ثابتة، مفيش تراكب.
    top_zone, bottom_zone = h * 0.26, h * 0.73
    size = start
    while size > 24:
        f_title = font(title_path, size)
        probe = d.textbbox((right, 0), title_text, font=f_title, anchor="rm")
        if (probe[2] - probe[0] <= 640 * S) and (probe[3] - probe[1] <= (bottom_zone - top_zone)):
            break
        size -= 2
    y_mid = (top_zone + bottom_zone) / 2
    img = gold_text(img, (right, y_mid), title_text, f_title, anchor="rm")
    d = ImageDraw.Draw(img)

    rule_y = int(h * 0.80)
    d.line([(right, rule_y), (right - 300 * S, rule_y)], fill=GOLD_L + (235,), width=2 * S)
    d.regular_polygon((right + 3 * S, rule_y, 7 * S), 4, rotation=45, fill=GOLD_L + (255,))

    f_tag = fit(F_SANS, tagline, 620 * S, 36 * S)
    d.text((right, int(h * 0.92)), tagline, font=f_tag, fill=CREAM + (255,), anchor="rs")

    img = img.convert("RGB").resize((W, H), Image.LANCZOS)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, kind + ".png")
    img.convert("P", palette=Image.ADAPTIVE, colors=96).save(path, "PNG", optimize=True)
    return path


CARDS = [
    ("main",     "بوت جروبات مصري", "سايبرج", "حماية، ألعاب، همسة، نقط"),
    ("games",    "القسم", "الألعاب", "عشرة ألعاب، وكل لعبة بنقط"),
    ("quran",    "القسم", "القرآن الكريم", "١١٤ سورة، آية اليوم، بحث"),
    ("protect",  "القسم", "الحماية", "أقفال وعقوبات وبوابة تحقق"),
    ("points",   "القسم", "النقط والتوب", "نقط على الكلام واللعب والشكر"),
    ("whisper",  "القسم", "همسة", "رسالة سرية محدش يشوفها غير صاحبها"),
    ("confess",  "القسم", "صارحني", "صراحتك توصل من غير اسمك"),
    ("settings", "القسم", "الإعدادات", "كل حاجة بالزراير، من غير أوامر"),
    ("zakhrafa", "القسم", "الزخرفة", "تسعة أشكال للنص العربي"),
]

if __name__ == "__main__":
    for args in CARDS:
        print(make(*args))
