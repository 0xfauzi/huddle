# python3 sheet.py -> sessions-sheet-<screen>.png: ours beside the approved picture at the same width, same scale
import sys
from PIL import Image,ImageDraw
A='$SCRATCH/p9/design3/full/final/'
F='$SCRATCH/p9/par/design/sessions/final/'
pairs=[('waits','waits-1440','12-guest-arrives'),('guest-joined','guest-joined-1440','12-guest-arrives'),('follow','follow-1440','12-guest-arrives'),
 ('halt','halt-1440','07-team'),('day-waits','day-waits-1440','11-project-people'),('leftover','leftover-1440','09-this-computer'),
 ('waits-720','waits-720','x-team-720'),('waits-400','waits-400','x-team-400'),('waits-dark','waits-1440-dark','x-team-dark'),('follow-400-dark','follow-400-dark','x-team-400')]
for name,ours,appr in pairs:
    a=Image.open(F+ours+'.png').convert('RGB');b=Image.open(A+appr+'.png').convert('RGB')
    if b.width!=a.width:b=b.resize((a.width,int(b.height*a.width/b.width)))
    H=max(a.height,b.height)+60;o=Image.new('RGB',(a.width*2+40,H),'#777');d=ImageDraw.Draw(o)
    o.paste(a,(0,60));o.paste(b,(a.width+40,60))
    d.rectangle((0,0,o.width,56),fill='white');d.text((12,18),'sessions: '+ours,fill='black');d.text((a.width+52,18),'approved: '+appr,fill='black')
    o.save(F+'sessions-sheet-'+name+'.png')
print('ok')
