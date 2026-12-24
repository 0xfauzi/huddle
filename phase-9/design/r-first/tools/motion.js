// Frames of each change as the page makes it: press the step's button (or arrow right) and shoot every 150 ms.
const {chromium}=require('playwright');const path=require('path');const P=path.resolve(__dirname,'../proto/index.html');
const PAIRS=(process.argv[2]||'name>relay,started>agents-code,link>waiting,waiting>arrived,compared>project-name,session-live>together,b-read>b-joining,b-joining>b-joined,b-session>b-together').split(',');
const W=+(process.argv[3]||1440),out=process.argv[4]||path.resolve(__dirname,'../motion');
(async()=>{const b=await chromium.launch();require('fs').mkdirSync(out,{recursive:true});
 const p=await b.newPage({viewport:{width:W,height:W<500?860:900}});
 for(const pr of PAIRS){const [a,z]=pr.split('>');await p.goto(`file://${P}?shot=1&s=${a}`);await p.waitForTimeout(300);
  await p.evaluate(z=>HUD.go(z),z);
  for(let i=0;i<10;i++){await p.screenshot({path:`${out}/${a}--${z}-${W}-${String(i).padStart(2,'0')}.png`});await p.waitForTimeout(150)}}
 // reduced motion: the new state at once
 const c=await b.newContext({viewport:{width:W,height:900},reducedMotion:'reduce'});const q=await c.newPage();await q.goto(`file://${P}?shot=1&s=session-live`);await q.waitForTimeout(200);await q.evaluate(()=>HUD.go('together'));await q.waitForTimeout(40);await q.screenshot({path:`${out}/reduced-session-live--together-${W}.png`});
 // idle: nothing moves (two frames 2 s apart are the same)
 await p.goto(`file://${P}?shot=1&s=together`);await p.waitForTimeout(1500);const s1=await p.screenshot();await p.waitForTimeout(2000);const s2=await p.screenshot();console.log('idle frames equal:',Buffer.compare(s1,s2)===0);
 await b.close()})();
