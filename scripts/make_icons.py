"""Draw the Shabd app icon (gold Devanagari 'sha' on deep navy) at every size the web app and Android need."""
import os, sys
from PIL import Image, ImageDraw, ImageFont
root = sys.argv[1]
FONT = 'C:/Windows/Fonts/Nirmala.ttc'

def glyph(size, scale, bg=True, radius=0.22):
    S = size * 4
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if bg:
        top, bot = (24, 32, 64), (11, 16, 32)
        for y in range(S):
            t = y / S
            d.line([(0, y), (S, y)], fill=tuple(int(top[i] * (1 - t) + bot[i] * t) for i in range(3)) + (255,))
        if radius:
            mask = Image.new('L', (S, S), 0)
            ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * radius), fill=255)
            im.putalpha(mask)
    f = ImageFont.truetype(FONT, int(S * scale), index=1)
    l, t, r, b = d.textbbox((0, 0), '\u0936', font=f)
    x, y = (S - (r - l)) / 2 - l, (S - (b - t)) / 2 - t - S * 0.04
    gold = Image.new('RGBA', (S, S))
    gd = ImageDraw.Draw(gold)
    for yy in range(S):
        t2 = yy / S
        gd.line([(0, yy), (S, yy)], fill=(int(250 - 20 * t2), int(200 - 70 * t2), int(95 - 50 * t2), 255))
    m = Image.new('L', (S, S), 0)
    ImageDraw.Draw(m).text((x, y), '\u0936', font=f, fill=255)
    im.paste(gold, (0, 0), m)
    # underline bar, like a word being highlighted
    bw, bh = S * 0.42, S * 0.035
    ImageDraw.Draw(im).rounded_rectangle([(S - bw) / 2, S * 0.78, (S + bw) / 2, S * 0.78 + bh], radius=int(bh / 2), fill=(79, 209, 197, 255))
    return im.resize((size, size), Image.LANCZOS)

glyph(192, 0.62).save(os.path.join(root, 'icons', 'icon-192.png'))
glyph(512, 0.62).save(os.path.join(root, 'icons', 'icon-512.png'))
glyph(512, 0.46, radius=0).save(os.path.join(root, 'icons', 'icon-maskable-512.png'))
# @capacitor/assets sources
glyph(1024, 0.62, radius=0).save(os.path.join(root, 'assets', 'icon-only.png'))
glyph(1024, 0.42, bg=False).save(os.path.join(root, 'assets', 'icon-foreground.png'))
Image.new('RGBA', (1024, 1024), (11, 16, 32, 255)).save(os.path.join(root, 'assets', 'icon-background.png'))
sp = Image.new('RGBA', (2732, 2732), (11, 16, 32, 255))
g = glyph(700, 0.62)
sp.paste(g, ((2732 - 700) // 2, (2732 - 700) // 2), g)
sp.save(os.path.join(root, 'assets', 'splash.png'))
sp.save(os.path.join(root, 'assets', 'splash-dark.png'))
print('icons done')
