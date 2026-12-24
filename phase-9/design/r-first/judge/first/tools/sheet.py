import sys,glob,os
from PIL import Image,ImageDraw
# python3 sheet.py out.png cols width files...
out,cols,w=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]);fs=sys.argv[4:]
ims=[];[ims.append(Image.open(f).convert('RGB')) for f in fs]
th=[i.resize((w,int(i.height*w/i.width))) for i in ims]
rows=[th[i:i+cols] for i in range(0,len(th),cols)]
H=sum(max(t.height for t in r)+28 for r in rows)
S=Image.new('RGB',(cols*(w+16),H),'#888');y=0;d=ImageDraw.Draw(S)
for ri,r in enumerate(rows):
  for ci,t in enumerate(r):
    S.paste(t,(ci*(w+16),y+24));d.text((ci*(w+16)+4,y+6),os.path.basename(fs[ri*cols+ci]),fill='white')
  y+=max(t.height for t in r)+28
S.save(out)
