"""sheet.py OUT W COLS [crop=x,y,w,h] label1=img1 label2=img2 ...
Images side by side (COLS per row), each scaled to width W, a label above each. crop (in the image's own pixels)
cuts the same box out of every image first, for a zoomed look."""
import sys
from PIL import Image, ImageDraw, ImageFont
out, W, cols = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
args = sys.argv[4:]
crop = None
if args and args[0].startswith('crop='):
    crop = tuple(int(v) for v in args[0][5:].split(',')); args = args[1:]
items = [a.split('=', 1) for a in args]
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 26)
except OSError:
    font = ImageFont.load_default()
ims = []
for lab, p in items:
    im = Image.open(p).convert('RGB')
    if crop:
        x, y, w, h = crop; im = im.crop((x, y, min(im.width, x + w), min(im.height, y + h)))
    s = W / im.width
    ims.append((lab, im.resize((W, int(im.height * s)), Image.LANCZOS)))
rows = [ims[i:i + cols] for i in range(0, len(ims), cols)]
G, L = 24, 44
H = sum(max(i.height for _, i in r) + L + G for r in rows) + G
sheet = Image.new('RGB', (cols * (W + G) + G, H), (200, 200, 204))
d = ImageDraw.Draw(sheet); y = G
for r in rows:
    x = G
    for lab, im in r:
        d.text((x, y + 6), lab, fill=(20, 20, 20), font=font)
        sheet.paste(im, (x, y + L)); x += W + G
    y += max(i.height for _, i in r) + L + G
sheet.save(out)
print(out, sheet.size)
