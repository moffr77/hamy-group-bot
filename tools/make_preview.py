#!/usr/bin/env python3
"""معاينة شكل الكروت: بانر حقيقي + كابشن منسّق + أزرار إنلاين + كيبورد (محاكاة لعرض تيليجرام)."""
import os, re
from PIL import Image, ImageDraw, ImageFont
from pilmoji.source import TwitterEmojiSource

W = 920
MARGIN = 40
BUBBLE_W = W - MARGIN * 2

F_REG = "/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf"
F_BOLD = "/usr/share/fonts/truetype/noto/NotoSansArabic-Bold.ttf"
F_KUFI = "/usr/share/fonts/truetype/noto/NotoKufiArabic-Bold.ttf"
DEJAVU = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"

BG = (14, 22, 33)
HEADER = (23, 33, 46)
BUBBLE = (23, 33, 46)
WHITE = (240, 244, 250)
MUTED = (140, 155, 175)
LINK = (108, 178, 240)
BTN_BG = (28, 42, 58)
KEY_BG = (32, 44, 58)
KEY_BTN = (44, 58, 74)

SIZE = 27
LINE_H = 46
f_reg = ImageFont.truetype(F_REG, SIZE)
f_bold = ImageFont.truetype(F_BOLD, SIZE)
f_small = ImageFont.truetype(F_REG, 23)
f_key = ImageFont.truetype(F_REG, 24)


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


def wrap(runs, max_w):
    lines, cur, width = [], [], 0.0
    for text, bold in runs:
        font = f_bold if bold else f_reg
        parts = text.split("\n")
        for i, part in enumerate(parts):
            if i > 0:
                lines.append(cur)
                cur, width = [], 0.0
            for chunk in re.split(r"(\s+)", part):
                if not chunk:
                    continue
                w = font.getlength(chunk)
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


SRC = TwitterEmojiSource()
EMOJI_RE = re.compile(r"([\U0001F000-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF\uFE0F\u2190-\u21FF]+)")
_ecache = {}


def emoji_image(seq, px):
    key = (seq, px)
    if key in _ecache:
        return _ecache[key]
    try:
        im = Image.open(SRC.get_emoji(seq)).convert("RGBA").resize((px, px), Image.LANCZOS)
    except Exception:
        im = None
    _ecache[key] = im
    return im


def draw_runs(img, runs, x_right, y):
    """يرسم مقاطع السطر من اليمين للشمال، والإيموجي كصور حقيقية."""
    d = ImageDraw.Draw(img)
    for text, bold in reversed(runs):
        font = f_bold if bold else f_reg
        for seg in EMOJI_RE.split(text):
            if not seg:
                continue
            if EMOJI_RE.fullmatch(seg):
                px = int(SIZE * 1.12)
                im = emoji_image(seg, px)
                if im is not None:
                    img.paste(im, (int(x_right - px), int(y + SIZE * 0.18)), im)
                x_right -= px + 2
            else:
                for piece in re.split(r"([:!?.,%()\[\]/«»]+)", seg):
                    if not piece:
                        continue
                    latin = not re.search(r"[\u0600-\u06FF]", piece)
                    pf = ImageFont.truetype(DEJAVU, SIZE) if latin else font
                    d.text((x_right, y), piece, font=pf, fill=WHITE, anchor="ra")
                    x_right -= pf.getlength(piece)
    return x_right


DIVIDER_CHARS = set("━─—-·•_")


def draw_caption(img, caption, x_right, y, max_w):
    d = ImageDraw.Draw(img)
    for line in wrap(parse(caption), max_w):
        plain = "".join(t for t, _ in line).strip()
        if plain and set(plain) <= DIVIDER_CHARS:
            d.rounded_rectangle([x_right - max_w, y + LINE_H // 2 - 1, x_right, y + LINE_H // 2 + 1], radius=1, fill=(70, 86, 104))
        else:
            draw_runs(img, line, x_right, y)
        y += LINE_H
    return y


def rounded(d, box, r, fill, outline=None, width=2):
    d.rounded_rectangle(box, radius=r, fill=fill, outline=outline, width=width)


def draw_label(img, label, cx, cy, size, color):
    font = ImageFont.truetype(F_REG, size)
    m = re.match(r"^([\U0001F000-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF\uFE0F]+)\s*(.*)$", label)
    if not m:
        ImageDraw.Draw(img).text((cx, cy), label, font=font, fill=color, anchor="mm")
        return
    emo, rest = m.group(1), m.group(2)
    px = int(size * 1.15)
    tw = font.getlength(rest)
    total = px + 4 + tw
    right = cx + total / 2
    im = emoji_image(emo, px)
    if im is not None:
        img.paste(im, (int(right - px), int(cy - px / 2)), im)
    ImageDraw.Draw(img).text((right - px - 4, cy), rest, font=font, fill=color, anchor="rm")


def draw_inline(img, rows, x0, y, w):
    d = ImageDraw.Draw(img)
    for row in rows:
        n = len(row)
        gap = 8
        bw = (w - gap * (n - 1)) / n
        for i, label in enumerate(row):
            bx = x0 + i * (bw + gap)
            rounded(d, [bx, y, bx + bw, y + 54], 10, BTN_BG)
            draw_label(img, label, bx + bw / 2, y + 27, 23, LINK)
        y += 62
    return y


def keyboard_height(rows):
    return 34 + sum(64 for _ in rows) + 14


def draw_reply_keyboard(img, rows, x0, y, w):
    d = ImageDraw.Draw(img)
    h = keyboard_height(rows)
    d.rounded_rectangle([x0, y, x0 + w, y + h], radius=14, fill=KEY_BG)
    y += 10
    for row in rows:
        n = len(row)
        gap = 8
        bw = (w - 20 - gap * (n - 1)) / n
        for i, label in enumerate(row):
            bx = x0 + 10 + i * (bw + gap)
            rounded(d, [bx, y, bx + bw, y + 56], 10, KEY_BTN)
            draw_label(img, label, bx + bw / 2, y + 28, 24, WHITE)
        y += 64
    return y


def header(d, name, sub):
    d.rectangle([0, 0, W, 100], fill=HEADER)
    cx, cy = W - 66, 50
    d.ellipse([cx - 30, cy - 30, cx + 30, cy + 30], fill=(38, 120, 116))
    d.polygon([(cx, cy - 16), (cx + 13, cy - 10), (cx + 13, cy + 2), (cx, cy + 16), (cx - 13, cy + 2), (cx - 13, cy - 10)],
              fill=(200, 250, 245))
    d.text((W - 110, 28), name, font=ImageFont.truetype(F_BOLD, 30), fill=WHITE, anchor="ra")
    d.text((W - 110, 74), sub, font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 20), fill=MUTED, anchor="ra")
    return 120


def build(out, banner, caption, buttons, keyboard=None, name="حامي", sub="@HamyGroupBot"):
    banner_img = Image.open(banner).convert("RGB")
    bw = BUBBLE_W - 8
    bh = int(banner_img.height * bw / banner_img.width)
    banner_img = banner_img.resize((bw, bh), Image.LANCZOS)

    lines = wrap(parse(caption), bw - 40)
    cap_h = LINE_H * len(lines) + 18
    btn_h = (len(buttons) * 62 + 10) if buttons else 0
    kb_h = keyboard_height(keyboard) + 18 if keyboard else 0
    bubble_h = bh + 8 + cap_h + btn_h + 46
    H = 120 + 20 + bubble_h + kb_h + 40

    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    y = header(d, name, sub)

    rounded(d, [MARGIN, y, W - MARGIN, y + bubble_h], 16, BUBBLE)
    mask = Image.new("L", banner_img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, banner_img.size[0], banner_img.size[1]], radius=12, fill=255)
    img.paste(banner_img, (MARGIN + 4, y + 4), mask)

    cy = y + 4 + bh + 14
    cy = draw_caption(img, caption, W - MARGIN - 20, cy, bw - 40)
    if buttons:
        draw_inline(img, buttons, MARGIN + 10, cy + 4, bw - 20)
    d.text((W - MARGIN - 18, y + bubble_h - 30), "1:20 ص", font=ImageFont.truetype(F_REG, 17), fill=MUTED, anchor="ra")

    if keyboard:
        draw_reply_keyboard(img, keyboard, MARGIN, y + bubble_h + 16, BUBBLE_W)

    img.save(out, "PNG")
    print(out, img.size)


B = "/downloads/group-guard/assets/banners"

MAIN_CAPTION = (
    "🛡 <b>حامي</b> : بوت جروباتك\n"
    "<i>حماية ، ألعاب ، همسة ، نقط</i>\n"
    "——————————\n"
    "🔒 <b>حماية</b> : قفل الروابط والتوجيه والكلام الوسخ، وإنذار وكتم وطرد وحظر بالرد\n"
    "🎮 <b>ألعاب</b> : تخمين، سؤال وجواب، أسرع واحد\n"
    "🤫 <b>همسة</b> و 💌 <b>صارحني</b> : رسالة سرية محدش يشوفها غير صاحبها\n"
    "🏆 <b>نقط وتوب</b> : نقاط على الكلام والمشاركة\n"
    "——————————\n"
    "ضيفني لجروبك وارفعني <b>مشرف</b> (مسح رسايل + حظر)، وبعدها اكتب <b>الاعدادات</b> في الجروب."
)
MAIN_BUTTONS = [["⚙️ جروباتي", "🎮 الالعاب"], ["➕ ضيفني لجروبك واكسب نقط"], ["✨ كل المميزات"]]
KEYBOARD = [
    ["⚙️ جروباتي"],
    ["➕ ضيفني لجروبك واكسب نقط"],
    ["🎮 الالعاب", "🤫 ابعت همسه"],
    ["💌 صارحني", "🛡 الحماية"],
    ["✨ كل المميزات »"],
]

GROUP_CAPTION = (
    "🛡 <b>أهلًا، أنا حامي</b>\n"
    "هحمي <b>احا</b>، وأشغّل الألعاب، وأوصّل الهمس.\n"
    "——————————\n"
    "<b>عشان أشتغل صح:</b> ارفعني <b>مشرف</b> بصلاحية «مسح الرسايل» و«حظر الأعضاء».\n"
    "وبعدها اكتب <b>الاعدادات</b> واختار «حماية خفيفة» أو «متوسطة» أو «قوية»."
)
GROUP_BUTTONS = [["⚙️ الاعدادات", "🎮 الالعاب"], ["✨ كل المميزات"]]

PANEL_CAPTION = (
    "🛡 <b>إعدادات حامي</b>\n"
    "——————————\n"
    "<b>الأقفال</b>\n"
    "⬜️ الروابط    ⬜️ التوجيه\n"
    "⬜️ المنشن    ⬜️ الكلام الوسخ\n"
    "⬜️ التكرار    ⬜️ الصور والفيديو\n"
    "⬜️ الملصقات    ⬜️ المتحركة\n"
    "——————————\n"
    "<b>العقوبة:</b> مسح بس\n"
    "<b>الإنذارات:</b> 3 وبعدها طرد\n"
    "<b>مميزات:</b> الترحيب مقفول ⬜️ ، الهمسة مقفولة ⬜️"
)
PANEL_BUTTONS = [
    ["⬜️ 🔗 الروابط", "⬜️ ↪️ التوجيه"],
    ["⬜️ 📣 المنشن", "⬜️ 🤬 الكلام الوسخ"],
    ["⬜️ 🌊 التكرار", "⬜️ 🖼 الصور"],
    ["⬜️ 🏷 الملصقات", "⬜️ 🎞 المتحركة"],
    ["⚖️ العقوبة: مسح بس"],
    ["🪶 حماية خفيفة", "⚖️ متوسطة", "🛡 قوية"],
    ["⬜️ 👋 الترحيب", "⬜️ 🤫 الهمسة"],
]

if __name__ == "__main__":
    build("/downloads/hamy-preview-dm.png", os.path.join(B, "main.png"), MAIN_CAPTION, MAIN_BUTTONS, KEYBOARD)
    build("/downloads/hamy-preview-group.png", os.path.join(B, "main.png"), GROUP_CAPTION, GROUP_BUTTONS, None, sub="جروب «احا»")
    build("/downloads/hamy-preview-panel.png", os.path.join(B, "settings.png"), PANEL_CAPTION, PANEL_BUTTONS, None, sub="جروب «احا»")
