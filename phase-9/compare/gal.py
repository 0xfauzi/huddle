import json,re,sys
from PIL import Image,ImageDraw,ImageFont
r=json.load(open('pairs/results.json'));kinds=sys.argv[1].split(',');out=sys.argv[2];pat=sys.argv[3] if len(sys.argv)>3 else ''
f=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',17)
G={}
for k,v in sorted(r.items()):
    if 'dark' in k or not re.search(pat,k): continue
    for l in v.get('lines',[]):
        if l['kind'] not in kinds: continue
        w=k.rsplit('-',1)[1];key=(l['kind'],w,re.sub(r'[\d.]+','#',l['why']) if l['kind']!='words' else l['why'],round(l['x']/12),round(l['y']/12))
        G.setdefault(key,[k,l,0]);G[key][2]+=1
# one per similar place: merge neighbours
it=list(G.values());print(len(it))
for a in it: print(a[1]['kind'],a[0],a[1]['x'],a[1]['y'],a[1]['why'],'x%d'%a[2],a[1]['el'][:60])
C=330;H=250;n=6;it=it[int(sys.argv[4]) if len(sys.argv)>4 else 0:][:36]
R=Image.new('RGB',(n*(C+8),((len(it)-1)//n+1)*(H+30)),(200,60,60));d=ImageDraw.Draw(R)
for i,(k,l,c) in enumerate(it):
    im=Image.open(f'pairs/raw/full-{k}.png').convert('RGB');x,y=l['x']*2,l['y']*2
    b=im.crop((int(x-C/2),int(y-H/2),int(x+C/2),int(y+H/2)));X,Y=i%n*(C+8),i//n*(H+30);R.paste(b,(X,Y+24));d.text((X+3,Y+2),f"{l['kind']} {k}"[:36],fill='white',font=f);d.rectangle((X+C/2-14,Y+24+H/2-14,X+C/2+14,Y+24+H/2+14),outline=(255,0,0))
R.save(out)
