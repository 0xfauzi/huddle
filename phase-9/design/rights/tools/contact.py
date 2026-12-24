import sys,glob,os
from PIL import Image,ImageDraw,ImageFont
out,cols,files=sys.argv[1],int(sys.argv[2]),sys.argv[3:]
ims=[Image.open(f) for f in files];W=max(i.width for i in ims)//3;F=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',22)
th=[i.resize((W,int(i.height*W/i.width))) for i in ims];H=max(t.height for t in th)+34
rows=(len(th)+cols-1)//cols;S=Image.new('RGB',(cols*W+(cols+1)*10,rows*H+10),'#888')
for k,(t,f) in enumerate(zip(th,files)):
  x=10+(k%cols)*(W+10);y=10+(k//cols)*H;S.paste(t,(x,y+30));ImageDraw.Draw(S).text((x,y+2),os.path.basename(f),fill='white',font=F)
S.save(out)
