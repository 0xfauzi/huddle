import sys
from PIL import Image,ImageDraw,ImageFont
O='$SCRATCH/p9/par/leadcmp-lead/theme/';D='$SCRATCH/lines-before-after/'
F=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',30)
P=[('1-connect','full-start-relay-1440',(0,120,1440,720),1),('2-connect-phone','full-start-relay-400',(0,60,400,800),0),('3-start-phone','full-start-name-400',(0,60,400,560),0),('4-team','full-team-1440',(0,120,1440,820),1),('5-project-day','full-p8-project-alice-60-1440',(0,120,1440,900),1),('6-computer','full-computer-1440',(0,200,860,760),0),('7-week','week-1440',(0,240,1440,900),1),('8-joined','full-join-done-1440',(0,100,1440,760),1)]
for n,f,(x,y,x2,y2),stack in P:
    a,b=[Image.open(O+d+'/'+f+'.png').convert('RGB') for d in('before9','after9')]
    a,b=[t.crop((2*x,2*y,min(t.width,2*x2),min(t.height,2*y2))) for t in(a,b)]
    w,h=max(a.width,b.width),max(a.height,b.height)
    R=Image.new('RGB',((w,2*h+140) if stack else (2*w+40,h+70)),(236,236,236));d=ImageDraw.Draw(R)
    q=(0,h+70) if stack else (w+40,0)
    for t,(px,py),l in((a,(0,0),'Before'),(b,q,'After')): d.text((px+24,py+16),l,fill=(20,20,20),font=F);R.paste(t,(px,py+70))
    R.save(D+n+'.png')
