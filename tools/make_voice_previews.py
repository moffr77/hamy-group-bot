import json, os, sys
sys.path.insert(0, '/downloads/group-guard/tools')
import make_preview as mp
from PIL import Image, ImageDraw, ImageFont

B = "/downloads/group-guard/assets/banners"
DATA = json.load(open('/tmp/voice_captions.json'))


def build_text(out, captions, sub='جروب «احا»', name='حامي'):
    W = mp.W
    MARGIN = mp.MARGIN
    bw = W - MARGIN * 2
    blocks = []
    for cap in captions:
        lines = mp.wrap(mp.parse(cap), bw - 40)
        blocks.append((cap, lines, mp.LINE_H * len(lines) + 26))
    H = 120 + 20 + sum(b[2] for b in blocks) + 30 * len(blocks) + 40
    img = Image.new("RGB", (W, H), mp.BG)
    d = ImageDraw.Draw(img)
    y = mp.header(d, name, sub)
    for cap, lines, h in blocks:
        mp.rounded(d, [MARGIN, y, W - MARGIN, y + h], 16, mp.BUBBLE)
        cy = y + 14
        for line in lines:
            mp.draw_runs(img, line, W - MARGIN - 20, cy)
            cy += mp.LINE_H
        d.text((W - MARGIN - 18, y + h - 26), "1:40 ص", font=ImageFont.truetype(mp.F_REG, 17), fill=mp.MUTED, anchor="ra")
        y += h + 30
    img.save(out, "PNG")
    print(out, img.size)


if __name__ == '__main__':
    mp.build("/downloads/hamy-voice-welcome.png", os.path.join(B, "main.png"),
             DATA['welcome']['caption'], DATA['welcome']['buttons'], None, sub='جروب «احا»')
    build_text("/downloads/hamy-voice-game.png", [DATA['game']['start'], DATA['game']['win']])
    build_text("/downloads/hamy-voice-warning.png", [DATA['warning'], DATA['lockReply']])
