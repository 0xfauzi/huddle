# python3 sheet.py OUT LEFT RIGHT [LEFT_LABEL RIGHT_LABEL] : two pictures side by side at the same width, labelled
import sys
from PIL import Image, ImageDraw, ImageFont
out,a,b=sys.argv[1:4];la=sys.argv[4] if len(sys.argv)>4 else a.split('/')[-1];lb=sys.argv[5] if len(sys.argv)>5 else b.split('/')[-1]
A=Image.open(a).convert('RGB');B=Image.open(b).convert('RGB')
W=max(A.width,B.width)
def fit(I):
    if I.width!=W: I=I.resize((W,round(I.height*W/I.width)))
    return I
A=fit(A);B=fit(B);H=max(A.height,B.height)
S=Image.new('RGB',(2*W+60,H+80),'#888')
S.paste(A,(0,80));S.paste(B,(W+60,80))
d=ImageDraw.Draw(S)
try: f=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',40)
except Exception: f=None
d.text((10,18),la,fill='white',font=f);d.text((W+70,18),lb,fill='white',font=f)
S.save(out)
