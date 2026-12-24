// node motion.js -> final/motion-*.png: frames of each change, motion on
const {chromium}=require('playwright');const {execFileSync}=require('child_process');
const F=[ // name, start state, action (click a button by its words, or go to a state), frames in ms, crop [x,y,w,h]
 ['copy','waits',{click:'Copy for Codex'},[0,150,300,450,800],[0,80,1440,400]],
 ['drop','waits',{click:'Drop'},[0,150,300,450,800],[0,80,1440,400]],
 ['new-turn','copied',{go:'copied-turn'},[0,150,300,600],[0,80,1440,400]],
 ['lend','drive-code',{go:'driving'},[0,150,350,800],[0,80,1440,400]],
 ['take-back','prompt',{go:'taken'},[0,150,350,700],[0,80,1440,400]],
 ['join','hosted',{go:'joined'},[0,150,350,700],[0,80,1440,400]],
 ['let-go-on','halt-code',{go:'halt-gone'},[0,150,350,700],[0,80,1440,400]],
 ['end-leftover','leftover',{click:'End it'},[0,150,350,700],[0,80,1440,400]],
 ['stop-hosting','waits',{go:'stopped'},[0,150,350,700],[0,80,1440,400]],
 ['host','offer-code',{go:'hosted'},[0,150,350,900],[0,80,1440,400]]];
(async()=>{const b=await chromium.launch();const c=await b.newContext({viewport:{width:1440,height:900},deviceScaleFactor:2});const p=await c.newPage();
for(const[n,s,act,fr,cr]of F){await p.goto('file://'+__dirname+'/proto/index.html?s='+s);await p.waitForTimeout(900);
 const t0=Date.now();if(act.click)await p.getByRole('button',{name:act.click,exact:true}).click();else await p.evaluate(k=>HUD.sess.go(k),act.go);
 const files=[];for(const ms of fr){const w=ms-(Date.now()-t0);if(w>0)await p.waitForTimeout(w);const f=`$SCRATCH/m-${n}-${ms}.png`;await p.screenshot({path:f,clip:{x:cr[0],y:cr[1],width:cr[2],height:cr[3]}});files.push(f)}
 execFileSync('python3',['-c',`
import sys
from PIL import Image,ImageDraw
fs=sys.argv[1:];ims=[Image.open(f) for f in fs];w,h=ims[0].size
s=Image.new('RGB',(w,(h+40)*len(ims)),'white');d=ImageDraw.Draw(s)
for i,(im,f) in enumerate(zip(ims,fs)):
  s.paste(im,(0,i*(h+40)+40));d.text((16,i*(h+40)+10),f.split('-')[-1][:-4]+' ms',fill='black')
s.save('final/motion-${n}.png')
`,...files]);for(const f of files)require('fs').unlinkSync(f)}
await b.close();console.log('ok')})();
