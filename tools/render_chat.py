#!/usr/bin/env python3
"""شاشة شات تيليجرام ٣٩٠×٨٤٤: رسايل ورا بعض (بوت/مستخدم) + أزرار إنلاين + كيبورد تحت.
الاستخدام: python3 tools/render_chat.py data.json out.png
"""
import json, os, re, sys
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from render_screens import (  # noqa: E402
    W, H, SC, px, font, wrap, parse, draw_runs, rounded, status_bar, chat_header,
    BG, HEADER, BUBBLE, WHITE, MUTED, BTN_BG, INPUT_BG, F_UI, F_UI_B, F_REG,
    draw_label,
)

USER_BG = (32, 58, 52)


def measure_bubble(msg, width, size=13.5, line_h=20.0):
    pad = 10
    text_w = width - pad * 2
    lines = wrap(parse(msg.get("text", "")), px(text_w), size) if msg.get("text") else []
    btn_h, btn_gap = 34, 5
    rows = msg.get("buttons") or []
    kb_h = len(rows) * (btn_h + btn_gap) + (4 if rows else 0)
    photo_h = 150 if msg.get("photo") else 0
    if msg.get("photoPath"):
        from PIL import Image as _I
        iw, ih = _I.open(msg["photoPath"]).size
        photo_h = int((width - 8) * ih / iw)
    h = pad * 2 + len(lines) * line_h + kb_h + photo_h
    return lines, h, btn_h, btn_gap, pad


def build(screen, out_path):
    size, line_h = 13.5, 20.0
    margin, gap = 8, 7
    max_w = W - margin * 2 - 30

    img = Image.new("RGB", (px(W), px(H)), BG)
    d = ImageDraw.Draw(img)
    status_bar(img, d)
    chat_header(img, d, name=screen.get("title", "Cyborg"), sub=screen.get("sub", "بوت"))

    y = 24 + 52 + 8
    for msg in screen["messages"]:
        width = max_w if msg.get("buttons") else max_w - 40
        lines, bh, btn_h, btn_gap, pad = measure_bubble(msg, width, size, line_h)
        bot = msg.get("side", "bot") == "bot"
        x0 = margin if bot else W - margin - width
        rounded(d, [px(x0), px(y), px(x0 + width), px(y + bh)], 12, BUBBLE if bot else USER_BG)
        ty = y + pad
        if msg.get("photoPath"):
            from PIL import Image as _I
            im = _I.open(msg["photoPath"]).convert("RGB")
            tw = px(width - 8)
            im = im.resize((tw, int(tw * im.height / im.width)), _I.LANCZOS)
            img.paste(im, (px(x0 + 4), px(ty)))
            ty += im.height / SC
        elif msg.get("photo"):
            # مساحة صورة العضو (الصورة الحقيقية بتيجي من تيليجرام)
            rounded(d, [px(x0 + 4), px(ty), px(x0 + width - 4), px(ty + 142)], 8, (44, 58, 74))
            cx2, cy2 = px(x0 + width / 2), px(ty + 66)
            d.ellipse([cx2 - px(16), cy2 - px(16), cx2 + px(16), cy2 + px(16)], fill=(70, 88, 108))
            d.pieslice([cx2 - px(30), cy2 + px(6), cx2 + px(30), cy2 + px(70)], 180, 360, fill=(70, 88, 108))
            d.text((cx2, px(ty + 122)), "صورة العضو", font=font(F_UI, 11), fill=MUTED, anchor="mm")
            ty += 142
        for line in lines:
            plain = "".join(t for t, _ in line).strip()
            if plain and set(plain) <= set("━─—-_·•"):
                d.rounded_rectangle([px(x0 + pad), px(ty + line_h / 2), px(x0 + width - pad), px(ty + line_h / 2) + px(1.3)], radius=px(1), fill=(58, 74, 92))
            else:
                draw_runs(img, line, px(x0 + width - pad), px(ty), size)
            ty += line_h
        by = y + bh - pad - len(msg.get("buttons") or []) * (btn_h + btn_gap) + 4
        for row in msg.get("buttons") or []:
            n = len(row)
            bwid = (width - 8 - 5 * (n - 1)) / n
            for i, b in enumerate(row):
                bx = x0 + 4 + i * (bwid + 5)
                rounded(d, [px(bx), px(by), px(bx + bwid), px(by + btn_h)], 7, BTN_BG)
                draw_label(img, b if isinstance(b, str) else b.get("text", ""), px(bx + bwid / 2), px(by + btn_h / 2), size * 0.95)
            by += btn_h + btn_gap
        y += bh + gap

    kb = screen.get("replyKeyboard") or []
    if kb:
        kh = len(kb) * 40 + (len(kb) - 1) * 5 + 12
        top = H - 48 - kh
        y = top + 6
        for row in kb:
            n = len(row)
            bwid = (W - 16 - 5 * (n - 1)) / n
            for i, label in enumerate(row):
                bx = 8 + i * (bwid + 5)
                rounded(d, [px(bx), px(y), px(bx + bwid), px(y + 40)], 8, (33, 46, 60))
                draw_label(img, label, px(bx + bwid / 2), px(y + 20), 13.5)
            y += 45

    # شريط الكتابة تحت
    top = px(H - 48)
    d.rectangle([0, top, px(W), px(H)], fill=INPUT_BG)
    d.line([(0, top), (px(W), top)], fill=(11, 17, 25), width=1)
    d.text((px(W - 16), top + px(15)), "اكتب رسالة…", font=font(F_UI, 13), fill=MUTED, anchor="ra")

    img.resize((W, H), Image.LANCZOS).save(out_path, "PNG")
    return out_path


if __name__ == "__main__":
    data_path, out_path = sys.argv[1:3]
    screen = json.load(open(data_path))
    print(build(screen, out_path))
