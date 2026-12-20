#!/usr/bin/env python3
"""يرسم شاشة تيليجرام على مقاس موبايل ٣٩٠×٨٤٤: بانر + كابشن + أزرار إنلاين."""
import json, os, re, sys
from PIL import Image, ImageDraw, ImageFont
from pilmoji.source import TwitterEmojiSource

W, H = 390, 844
SC = 2

F_REG = "/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf"
F_BOLD = "/usr/share/fonts/truetype/noto/NotoSansArabic-Bold.ttf"
F_UI = "/usr/share/fonts/truetype/noto/NotoSansArabicUI-Regular.ttf"
F_UI_B = "/usr/share/fonts/truetype/noto/NotoSansArabicUI-Bold.ttf"
F_LAT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
F_LAT_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

BG = (14, 22, 33)
HEADER = (23, 33, 46)
BUBBLE = (24, 37, 51)
WHITE = (240, 244, 250)
MUTED = (122, 138, 158)
LINK = (108, 178, 240)
BTN_BG = (32, 44, 58)
INPUT_BG = (23, 33, 46)

SRC = TwitterEmojiSource()
EMOJI_RE = re.compile(r"([\U0001F000-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF\uFE0F\u2190-\u21FF\u2934-\u2935]+)")
_ecache = {}


def px(v):
    return int(round(v * SC))


def font(path, size):
    return ImageFont.truetype(path, px(size))


def emoji_image(seq, size):
    key = (seq, size)
    if key in _ecache:
        return _ecache[key]
    try:
        im = Image.open(SRC.get_emoji(seq)).convert("RGBA").resize((px(size), px(size)), Image.LANCZOS)
    except Exception:
        im = None
    _ecache[key] = im
    return im


def parse(caption):
    runs, bold = [], False
    for part in re.split(r"(<b>|</b>|<i>|</i>|<code>|</code>)", caption):
        if part == "<b>":
            bold = True
        elif part == "</b>":
            bold = False
        elif part in ("<i>", "</i>", "<code>", "</code>"):
            continue
        elif part:
            runs.append((part, bold))
    return runs


def wrap(runs, max_w, size):
    lines, cur, width = [], [], 0.0
    f_reg, f_bold = font(F_REG, size), font(F_BOLD, size)
    for text, bold in runs:
        f = f_bold if bold else f_reg
        for i, part in enumerate(text.split("\n")):
            if i > 0:
                lines.append(cur)
                cur, width = [], 0.0
            for chunk in re.split(r"(\s+)", part):
                if not chunk:
                    continue
                w = f.getlength(chunk)
                if chunk.isspace():
                    cur.append((chunk, bold))
                    width += w
                    continue
                if width + w > max_w and cur:
                    lines.append(cur)
                    cur, width = [], 0.0
                cur.append((chunk, bold))
                width += w
    lines.append(cur)
    return [ln for ln in lines if ln]


def draw_runs(img, runs, x_right, y, size, color=WHITE):
    d = ImageDraw.Draw(img)
    f_reg, f_bold = font(F_REG, size), font(F_BOLD, size)
    for text, bold in runs:
        f = f_bold if bold else f_reg
        for seg in EMOJI_RE.split(text):
            if not seg:
                continue
            if EMOJI_RE.fullmatch(seg):
                em = size * 1.18
                im = emoji_image(seg, em)
                if im is not None:
                    img.paste(im, (int(x_right - px(em)), int(y + px(2))), im)
                x_right -= px(em) + px(2)
            else:
                for piece in re.split(r"([:!?.,%()\[\]/«»،؛•·◆+←→]+)", seg):
                    if not piece:
                        continue
                    latin = not re.search(r"[\u0600-\u06FF]", piece)
                    pf = font(F_LAT, size) if latin else f
                    d.text((x_right, y), piece, font=pf, fill=color, anchor="ra")
                    x_right -= pf.getlength(piece)
    return x_right


def rounded(d, box, r, fill, outline=None, width=1):
    d.rounded_rectangle(box, radius=px(r), fill=fill, outline=outline, width=width)


def status_bar(img, d):
    d.rectangle([0, 0, px(W), px(24)], fill=HEADER)
    d.text((px(12), px(5)), "٩:٤١", font=font(F_UI_B, 11), fill=WHITE)
    d.rounded_rectangle([px(W - 34), px(9), px(W - 14), px(17)], radius=px(2), outline=MUTED, width=1)
    d.rectangle([px(W - 32), px(11), px(W - 22), px(15)], fill=MUTED)


def chat_header(img, d, name="Cyborg", sub="@HamyGroupBot"):
    d.rectangle([0, px(24), px(W), px(76)], fill=HEADER)
    d.line([(0, px(76)), (px(W), px(76))], fill=(11, 17, 25), width=1)
    d.line([(px(20), px(50)), (px(12), px(56)), (px(20), px(62))], fill=LINK, width=px(2), joint="curve")
    cx, cy, r = px(W - 32), px(50), px(16)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(38, 120, 116))
    d.polygon([(cx, cy - px(8)), (cx + px(7), cy - px(5)), (cx + px(7), cy + px(1)), (cx, cy + px(9)),
               (cx - px(7), cy + px(1)), (cx - px(7), cy - px(5))], fill=(210, 250, 245))
    name_font = F_UI_B if re.search(r"[\u0600-\u06FF]", name) else F_LAT_B
    sub_font = F_UI if re.search(r"[\u0600-\u06FF]", sub) else F_LAT
    d.text((px(W - 56), px(36)), name, font=font(name_font, 15), fill=WHITE, anchor="ra")
    d.text((px(W - 56), px(54)), sub, font=font(sub_font, 11), fill=MUTED, anchor="ra")


def input_bar(img, d):
    top = px(H - 48)
    d.rectangle([0, top, px(W), px(H)], fill=INPUT_BG)
    d.line([(0, top), (px(W), top)], fill=(11, 17, 25), width=1)
    d.text((px(W - 16), top + px(15)), "اكتب رسالة…", font=font(F_UI, 13), fill=MUTED, anchor="ra")


AR_RE = re.compile(r"[\u0600-\u06FF]")


def draw_label(img, label, cx, cy, size):
    f = font(F_REG, size)
    # النص اللاتيني لوحده محتاج خط لاتيني (خط العربي مش فيه حروف لاتينية كاملة)
    f_lat = font(F_LAT, size)
    pieces = []
    for part in EMOJI_RE.split(label):
        if not part:
            continue
        pieces.append(("emoji", part) if EMOJI_RE.fullmatch(part) else ("text", part))
    em = size * 1.18
    widths = [
        px(em) + px(2) if kind == "emoji" else (f_lat if not AR_RE.search(value) else f).getlength(value)
        for kind, value in pieces
    ]
    total = sum(widths)
    x_right = cx + total / 2
    d = ImageDraw.Draw(img)
    for (kind, value), w in zip(pieces, widths):
        if kind == "emoji":
            im = emoji_image(value, em)
            if im is not None:
                img.paste(im, (int(x_right - px(em)), int(cy - px(em / 2))), im)
        else:
            use = f_lat if not AR_RE.search(value) else f
            d.text((x_right, cy), value, font=use, fill=LINK, anchor="rm")
        x_right -= w


def build(screen, banner_dir, out_path):
    caption = screen["caption"]
    buttons = screen.get("buttons") or []
    banner_path = os.path.join(banner_dir, (screen.get("banner") or "main") + ".png")

    margin, pad = 8, 12
    bubble_w = W - margin * 2
    text_w = bubble_w - pad * 2
    size, line_h, btn_h, btn_gap = 14.5, 21.0, 40, 6

    def measure(sz, lh, bh):
        # كل الحسابات بمقاس الشاشة (٣٩٠×٨٤٤)، والتكبير بيحصل وقت الرسم بس.
        lines = wrap(parse(caption), px(text_w), sz)
        im = Image.open(banner_path) if os.path.exists(banner_path) else None
        banner_h = int(bubble_w * im.height / im.width) if im else 90
        cap_h = len(lines) * lh + 6
        kb_h = len(buttons) * (bh + btn_gap) if buttons else 0
        return lines, banner_h, cap_h, kb_h, banner_h + 10 + cap_h + kb_h + 12

    avail = H - 24 - 52 - 48 - 8
    lines, banner_h, cap_h, kb_h, total = measure(size, line_h, btn_h)
    while total > avail and size > 10:
        size -= 0.5
        line_h = max(15.0, size * 1.42)
        btn_h = max(30, btn_h - 1)
        lines, banner_h, cap_h, kb_h, total = measure(size, line_h, btn_h)

    img = Image.new("RGB", (px(W), px(H)), BG)
    d = ImageDraw.Draw(img)
    status_bar(img, d)
    chat_header(img, d)

    y = 24 + 52 + 8
    y2 = px(y)
    rounded(d, [px(margin), y2, px(W - margin), y2 + px(total)], 12, BUBBLE)

    if os.path.exists(banner_path):
        banner = Image.open(banner_path).convert("RGB").resize((px(bubble_w), px(banner_h)), Image.LANCZOS)
        mask = Image.new("L", banner.size, 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, banner.size[0], banner.size[1]], radius=px(12), fill=255)
        ImageDraw.Draw(mask).rectangle([0, banner.size[1] - px(12), banner.size[0], banner.size[1]], fill=255)
        img.paste(banner, (px(margin), y2), mask)
        d = ImageDraw.Draw(img)

    cy = y2 + px(banner_h) + px(10)
    for line in lines:
        plain = "".join(t for t, _ in line).strip()
        if plain and set(plain) <= set("━─—-_·•"):
            # خط فاصل: بيتقرا كخط مش حروف (خط عربي مفيهوش الرمز ده)
            d.rounded_rectangle([px(margin + pad), cy + px(line_h / 2), px(W - margin - pad), cy + px(line_h / 2) + px(1.4)],
                                radius=px(1), fill=(58, 74, 92))
        else:
            draw_runs(img, line, px(W - margin - pad), cy, size)
        cy += px(line_h)

    by = y2 + px(total) - px(kb_h)
    for row in buttons:
        n = len(row)
        gap = 6
        bw = (bubble_w - 12 - gap * (n - 1)) / n
        for i, b in enumerate(row):
            bx = margin + 6 + i * (bw + gap)
            rounded(d, [px(bx), by, px(bx + bw), by + px(btn_h)], 8, BTN_BG)
            draw_label(img, b.get("text", ""), px(bx + bw / 2), by + px(btn_h / 2), size * 0.95)
        by += px(btn_h + btn_gap)

    input_bar(img, d)
    img.resize((W, H), Image.LANCZOS).save(out_path, "PNG")
    return out_path


if __name__ == "__main__":
    data_path, banner_dir, out_dir, prefix = sys.argv[1:5]
    os.makedirs(out_dir, exist_ok=True)
    for screen in json.load(open(data_path)):
        out = os.path.join(out_dir, f"{prefix}-{screen['id']}.png")
        build(screen, banner_dir, out)
        print(out, screen.get("label", ""))
