import sys
from PIL import Image
# crop.py in out x y w h [scale]
a=sys.argv;im=Image.open(a[1]);x,y,w,h=map(int,a[3:7]);s=float(a[7]) if len(a)>7 else 2
im.crop((x,y,x+w,y+h)).resize((int(w*s),int(h*s)),Image.LANCZOS).save(a[2])
