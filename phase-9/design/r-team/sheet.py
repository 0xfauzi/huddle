# python3 sheet.py out.png "label A" a.png "label B" b.png [crop_h_css]
# Two pictures of the same width side by side, each scaled to 1440 css px wide (or its own width), labelled.
import sys
from PIL import Image, ImageDraw, ImageFont
out=sys.argv[1]; la,a,lb,b=sys.argv[2:6]; ch=int(sys.argv[6]) if len(sys.argv)>6 else 0
A=Image.open(a).convert('RGB'); B=Image.open(b).convert('RGB')
W=max(A.width,B.width)
def fit(im):
    if im.width!=W: im=im.resize((W,round(im.height*W/im.width)),Image.LANCZOS)
    if ch: im=im.crop((0,0,W,min(im.height,ch*W//1440 if W>1500 else ch)))
    return im
A=fit(A);B=fit(B)
H=max(A.height,B.height)
try: f=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',max(24,W//60))
except Exception: f=ImageFont.load_default()
s=Image.new('RGB',(2*W+60,H+90),(200,200,200))
s.paste(A,(0,90)); s.paste(B,(W+60,90))
d=ImageDraw.Draw(s); d.text((20,24),la,fill='black',font=f); d.text((W+80,24),lb,fill='black',font=f)
s.save(out)
