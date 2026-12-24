import sys
from PIL import Image, ImageDraw
# sheet OUT LEFT RIGHT [LEFT2 RIGHT2...]: approved on the left, this design on the right, same width, top-aligned
out = sys.argv[1]; pairs = list(zip(sys.argv[2::2], sys.argv[3::2]))
rows = []
for a, b in pairs:
    A, B = Image.open(a).convert('RGB'), Image.open(b).convert('RGB')
    w = max(A.width, B.width)
    if A.width != w: A = A.resize((w, int(A.height * w / A.width)))
    if B.width != w: B = B.resize((w, int(B.height * w / B.width)))
    h = max(A.height, B.height); R = Image.new('RGB', (2 * w + 40, h + 60), 'white'); d = ImageDraw.Draw(R)
    R.paste(A, (0, 60)); R.paste(B, (w + 40, 60))
    d.text((10, 20), 'APPROVED  ' + a.split('/')[-1], fill='red'); d.text((w + 50, 20), 'THIS DESIGN  ' + b.split('/')[-1], fill='red')
    rows.append(R)
W = max(r.width for r in rows); H = sum(r.height for r in rows)
S = Image.new('RGB', (W, H), 'white'); y = 0
for r in rows: S.paste(r, (0, y)); y += r.height
S.save(out)
