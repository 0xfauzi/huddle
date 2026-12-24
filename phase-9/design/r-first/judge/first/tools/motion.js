const {chromium}=require('playwright');
// node motion.js from to out : opens `from`, moves to `to` the way the page would, and takes frames at set times
const [from,to,out]=process.argv.slice(2);const T=[0,150,350,600,900,1300,1800];
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1440,height:900}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://$SCRATCH/p9/par/design/r-first/proto/index.html?shot=1&s='+from);await p.waitForTimeout(400);
await p.evaluate(to=>{const s=document.querySelector('#protobar select');const j=HUD.data.STATES.findIndex(x=>x.k===to);s.value=j;s.dispatchEvent(new Event('change'))},to);
let t0=Date.now();for(const t of T){const w=t-(Date.now()-t0);if(w>0)await p.waitForTimeout(w);await p.screenshot({path:`${out}/${from}-to-${to}-${String(t).padStart(4,'0')}.png`,clip:{x:0,y:230,width:1440,height:560}})}
/* idle: nothing moves once it has settled */
const a=await p.screenshot({clip:{x:0,y:230,width:1440,height:560}});await p.waitForTimeout(1500);const c=await p.screenshot({clip:{x:0,y:230,width:1440,height:560}});
console.log(errs.join('\n')||'no errors','idle still:',a.equals(c));await b.close()})();
