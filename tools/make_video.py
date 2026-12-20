#!/usr/bin/env python3
"""يبني فيديو شرح عمودي 1080×1920 من شاشات شات جاهزة + كابشن لكل خطوة.
الاستخدام: python3 tools/make_video.py storyboard.json out.mp4
"""
import json
import os
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1080, 1920
FPS = 30
SEC_PER_STEP = 3.2
FADE = 9
GOLD = (212, 175, 55)
CREAM = (240, 222, 170)
F_BOLD = "/usr/share/fonts/truetype/noto/NotoSansArabic-Bold.ttf"
F_REG = "/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf"
F_LAT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
AR = __import__("re").compile(r"[\u0600-\u06FF]")

PHONE_W = 720
PHONE_X = (W - PHONE_W) // 2
PHONE_Y = 84


def arabic(text):
    return any("\u0600" <= ch <= "\u06ff" for ch in text)


def runs(text):
    """تقسيم النص لقطع عربي/لاتيني عشان كل خط يرسم اللي يعرفه."""
    out = []
    for ch in text:
        kind = "ar" if AR.match(ch) else "other"
        if out and out[-1][0] == kind:
            out[-1] = (kind, out[-1][1] + ch)
        else:
            out.append((kind, ch))
    return out


def draw_mixed(d, cx, y, text, f_ar, f_lat, fill, anchor="ma"):
    """يرسم نص مختلط عربي/لاتيني في سطر واحد (اتجاه RTL) — بيرجع العرض."""
    pieces = runs(text)
    fonts = {"ar": f_ar, "other": f_lat}
    widths = [d.textlength(v, font=fonts[k]) for k, v in pieces]
    total = sum(widths)
    if anchor == "ma":
        x = cx - total / 2
    elif anchor == "la":
        x = cx
    else:
        x = cx - total
    for (kind, value), w in zip(pieces, widths):
        d.text((x, y), value, font=fonts[kind], fill=fill)
        x += w
    return total


def wrap(draw, text, font, max_w):
    words = text.split()
    lines, cur = [], ""
    for w in words:
        trial = (cur + " " + w).strip()
        if draw.textlength(trial, font=font) <= max_w:
            cur = trial
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def background():
    img = Image.new("RGB", (W, H), (8, 9, 12))
    glow = Image.new("L", (W, H), 0)
    gd = ImageDraw.Draw(glow)
    gd.ellipse([W // 2 - 620, H // 2 - 760, W // 2 + 620, H // 2 + 760], fill=90)
    glow = glow.filter(ImageFilter.GaussianBlur(180))
    gold = Image.new("RGB", (W, H), (60, 50, 20))
    img = Image.composite(Image.blend(img, gold, 0.35), img, glow)
    d = ImageDraw.Draw(img)
    for i in range(-H, W + H, 56):
        d.line([(i, 0), (i + H, H)], fill=(24, 22, 18), width=1)
    return img


def phone_frame(screen_path, zoom=1.0):
    """بياخد شاشة 780×1688 ويرجّعها بمقاس الموبايل جوه إطار."""
    shot = Image.open(screen_path).convert("RGB")
    tw = int(PHONE_W * zoom)
    th = int(tw * shot.height / shot.width)
    shot = shot.resize((tw, th), Image.LANCZOS)
    x = (W - tw) // 2
    y = PHONE_Y
    # ظل
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.rounded_rectangle([x - 6, y + 8, x + tw + 6, y + th + 14], radius=34, fill=(0, 0, 0, 190))
    shadow = shadow.filter(ImageFilter.GaussianBlur(26))
    return shot, x, y, shadow


def compose(base, shot, x, y, shadow, caption, step_no, total):
    img = base.copy()
    img.paste(shadow, (0, 0), shadow)
    img.paste(shot, (x, y))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([x - 4, y - 4, x + shot.width + 4, y + shot.height + 4], radius=30, outline=(60, 55, 40), width=3)
    # كابشن
    f = ImageFont.truetype(F_BOLD, 40)
    f_lat = ImageFont.truetype(F_LAT, 38)
    lines = wrap(d, caption, f, W - 160)
    cy = PHONE_Y + shot.height + 34
    for line in lines[:2]:
        draw_mixed(d, W // 2, cy, line, f, f_lat, CREAM)
        cy += 54
    # رقم الخطوة + الهيدر
    d.text((W - 40, PHONE_Y - 44), f"{step_no}/{total}", font=ImageFont.truetype(F_REG, 30), fill=(150, 130, 80), anchor="ra")
    draw_mixed(d, 36, PHONE_Y - 52, "سورس Cyborg", ImageFont.truetype(F_BOLD, 30), ImageFont.truetype(F_LAT, 28), GOLD, anchor="la")
    return img


def title_card(title, sub):
    img = background()
    d = ImageDraw.Draw(img)
    f1 = ImageFont.truetype(F_BOLD, 78)
    f1l = ImageFont.truetype(F_LAT, 70)
    f2 = ImageFont.truetype(F_REG, 40)
    f2l = ImageFont.truetype(F_LAT, 38)
    draw_mixed(d, W // 2, H // 2 - 180, title, f1, f1l, CREAM)
    draw_mixed(d, W // 2, H // 2 - 70, sub, f2, f2l, GOLD)
    d.line([(W // 2 - 120, H // 2 + 60), (W // 2 + 120, H // 2 + 60)], fill=GOLD, width=3)
    return img


def main():
    story = json.load(open(sys.argv[1]))
    out_path = sys.argv[2]
    frames_dir = "/tmp/frames"
    os.makedirs(frames_dir, exist_ok=True)
    for name in os.listdir(frames_dir):
        os.remove(os.path.join(frames_dir, name))

    base = background()
    steps = story["steps"]
    total = len(steps)
    prepared = []
    for i, step in enumerate(steps, start=1):
        shot, x, y, shadow = phone_frame(step["screen"])
        prepared.append((shot, x, y, shadow, step.get("caption", ""), i))

    n = 0
    # كارت البداية
    hero = title_card(story.get("title", "سورس Cyborg"), story.get("sub", ""))
    for _ in range(int(FPS * 1.6)):
        hero.save(f"{frames_dir}/f{n:05d}.png")
        n += 1

    for shot, x, y, shadow, caption, idx in prepared:
        frames = int(FPS * SEC_PER_STEP)
        for k in range(frames):
            zoom = 1.0 + 0.02 * (k / frames)
            s2 = shot.resize((int(shot.width * zoom), int(shot.height * zoom)), Image.LANCZOS) if zoom != 1.0 else shot
            x2 = (W - s2.width) // 2
            img = compose(base, s2, x2, y, shadow, caption, idx, total)
            if k < FADE and idx > 1:
                prev = Image.open(f"{frames_dir}/f{n-1:05d}.png")
                img = Image.blend(prev, img, k / FADE)
            img.save(f"{frames_dir}/f{n:05d}.png")
            n += 1

    # آخر كارت
    end = title_card("اشترك في القناة", "t.me/CyborgSource")
    for _ in range(int(FPS * 2)):
        end.save(f"{frames_dir}/f{n:05d}.png")
        n += 1

    subprocess.run(
        ["ffmpeg", "-y", "-framerate", str(FPS), "-i", f"{frames_dir}/f%05d.png",
         "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "22", "-movflags", "+faststart", out_path],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    print(out_path, n, "frame")


if __name__ == "__main__":
    main()
