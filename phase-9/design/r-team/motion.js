// node motion.js -> final/motion-*.png: frames of each change (CSS animations paused at each moment)
const {chromium}=require('playwright');const {execFileSync}=require('child_process');
const F=[['join','joined',[0,300,600,900,1400],[380,360,1060,470]],['drive','drive',[0,250,500,900],[380,360,1060,200]],
 ['take-out','removed',[0,120,250,500,900],[380,360,1060,300]],['pass-on','passed',[0,150,300,600],[380,360,1060,470]]];
(async()=>{const b=await chromium.launch();const c=await b.newContext({viewport:{width:1440,height:900},deviceScaleFactor:2,reducedMotion:'no-preference'});const p=await c.newPage();
for(const[n,s,fr,cr]of F){await p.goto('file://'+__dirname+'/proto/index.html?s='+s);await p.evaluate(()=>document.fonts.ready);
 await p.evaluate(()=>document.getAnimations().forEach(a=>a.pause()));const files=[];
 for(const ms of fr){await p.evaluate(t=>document.getAnimations().forEach(a=>{a.currentTime=t}),ms);await p.waitForTimeout(60);const f=`$SCRATCH/m-${n}-${ms}.png`;await p.screenshot({path:f,clip:{x:cr[0],y:cr[1],width:cr[2],height:cr[3]}});files.push(f)}
 execFileSync('python3',['-c',`
import sys
from PIL import Image,ImageDraw
fs=sys.argv[1:];ims=[Image.open(f) for f in fs];w,h=ims[0].size
s=Image.new('RGB',(w,(h+60)*len(ims)),'white');d=ImageDraw.Draw(s)
for i,(im,f) in enumerate(zip(ims,fs)):
  s.paste(im,(0,i*(h+60)+60));d.text((24,i*(h+60)+20),f.split('-')[-1][:-4]+' ms',fill='black')
s.save('final/motion-${n}.png')
`,...files]);for(const f of files)require('fs').unlinkSync(f)}
await b.close();console.log('ok')})();
