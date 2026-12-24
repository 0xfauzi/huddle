# pair.py DIR: raw/proto-K.png and raw/real-K.png -> pair-K.png, the prototype left and the real page right, same scale,
# a hairline between them and a line of type above each naming it.
import sys, os, glob
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageDraw, ImageFont
D = sys.argv[1]
try: F = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 18)
except Exception: F = ImageFont.load_default()
def one(p):
    k = os.path.basename(p)[6:-4]; r = os.path.join(D, 'raw', 'real-' + k + '.png')
    a = Image.open(p).convert('RGB'); b = Image.open(r).convert('RGB') if os.path.exists(r) else Image.new('RGB', a.size, (238, 238, 238))
    g, top = 24, 34; W = a.width + g + b.width; H = max(a.height, b.height) + top
    c = Image.new('RGB', (W, H), (255, 255, 255)); c.paste(a, (0, top)); c.paste(b, (a.width + g, top))
    d = ImageDraw.Draw(c); d.line([(a.width + g // 2, 0), (a.width + g // 2, H)], fill=(200, 200, 200), width=1)
    d.text((6, 6), 'prototype  ' + k, fill=(120, 120, 120), font=F); d.text((a.width + g + 6, 6), 'real page' + ('' if os.path.exists(r) else ': not reached'), fill=(120, 120, 120), font=F)
    c.save(os.path.join(D, 'pair-' + k + '.png'), optimize=False)
with ThreadPoolExecutor(4) as x: list(x.map(one, glob.glob(os.path.join(D, 'raw', 'proto-*.png'))))
