import json,os,sys
from PIL import Image,ImageDraw,ImageFont
f=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',17)
r=json.load(open('pairs/results.json'));order=sorted(k for k in r if '1440' in k and 'dark' not in k)
W=640;cell=W*2+10;Hh=410
for s in range(0,len(order),6):
    R=Image.new('RGB',(2*(cell+20),3*(Hh+28)),(150,40,40));d=ImageDraw.Draw(R)
    for i,k in enumerate(order[s:s+6]):
        X=i%2*(cell+20);Y=i//2*(Hh+28);d.text((X+4,Y+4),f'{k}   (prototype | real)',fill='white',font=f)
        for j,p in enumerate(('proto','real')):
            q=f'pairs/raw/{p}-{k}.png'
            if not os.path.exists(q): continue
            im=Image.open(q).convert('RGB');h=round(im.height*W/im.width);im=im.resize((W,h),Image.LANCZOS).crop((0,0,W,Hh));R.paste(im,(X+j*(W+10),Y+26))
    R.save(f'sheets/s{s//6:02}.png')
print(len(order))
