# python3 sheet.py OUT LEFT RIGHT [LEFT_LABEL RIGHT_LABEL]: two pictures side by side at the same width, labelled
import sys
from PIL import Image, ImageDraw, ImageFont
out, a, b = sys.argv[1:4]
la = sys.argv[4] if len(sys.argv) > 4 else a.split('/')[-1]
lb = sys.argv[5] if len(sys.argv) > 5 else b.split('/')[-1]
A, B = Image.open(a).convert('RGB'), Image.open(b).convert('RGB')
W = max(A.width, B.width)
def fit(I):
    return I if I.width == W else I.resize((W, round(I.height * W / I.width)))
A, B = fit(A), fit(B)
H = max(A.height, B.height)
S = Image.new('RGB', (W * 2 + 60, H + 90), (128, 128, 128))
S.paste(A, (20, 70)); S.paste(B, (W + 40, 70))
d = ImageDraw.Draw(S)
try:
    f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 36)
except Exception:
    f = ImageFont.load_default()
d.text((20, 16), la, fill=(255, 255, 255), font=f); d.text((W + 40, 16), lb, fill=(255, 255, 255), font=f)
S.save(out)
