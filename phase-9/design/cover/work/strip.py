import sys
from PIL import Image, ImageDraw
d,w,out=sys.argv[1],sys.argv[2],sys.argv[3]
names=['step','zoom','follow','open-lane','close-lane','open-ask','unfold']
T=['0','150','500','900','1400','2600']
for n in names:
    ims=[Image.open(f'{d}/m-{n}-{w}-{t}.png').convert('RGB').crop((0,260,int(w),900)) for t in T]
    sc=0.4; W=int(int(w)*sc); H=int(640*sc)
    sh=Image.new('RGB',(W*len(T)+8*(len(T)-1),H+22),'#ffffff')
    dr=ImageDraw.Draw(sh)
    for i,(t,im) in enumerate(zip(T,ims)):
        sh.paste(im.resize((W,H)),(i*(W+8),22)); dr.text((i*(W+8),4),f'{n}  {int(t)//6} ms',fill='#555')
    sh.save(f'{out}/motion-{n}-{w}.png')
