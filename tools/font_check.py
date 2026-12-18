from PIL import Image, ImageDraw, ImageFont
f = ImageFont.truetype("/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf", 40)


def sig(ch):
    img = Image.new("L", (60, 60), 0)
    ImageDraw.Draw(img).text((5, 5), ch, font=f, fill=255)
    return img.tobytes()


missing = sig("\ue000")
for ch in ["—", "·", "•", "─", "━", "▬", "▫", "▪", "◆", "★", "٭", "،", "؛", "|", "‏", "⁃", "⸻", "﹘", "－"]:
    print(repr(ch), hex(ord(ch)), "MISSING" if sig(ch) == missing else "ok")
