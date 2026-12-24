import sys
from PIL import Image, ImageDraw
out, cols, scale = sys.argv[1], int(sys.argv[2]), float(sys.argv[3]); files = sys.argv[4:]
ims = [Image.open(f).convert('RGB') for f in files]
ims = [i.resize((int(i.width*scale), int(i.height*scale))) for i in ims]
w = max(i.width for i in ims); h = max(i.height for i in ims)
rows = (len(ims)+cols-1)//cols
M = Image.new('RGB', (cols*(w+10), rows*(h+24)), 'white'); d = ImageDraw.Draw(M)
for k,(i,f) in enumerate(zip(ims,files)):
    x=(k%cols)*(w+10); y=(k//cols)*(h+24); M.paste(i,(x,y+20)); d.text((x+4,y+4),f.split('/')[-1],fill='red')
M.save(out)
