const {chromium}=require('playwright');
// node shoot.js states widths outdir [dark] [dsf] [extraQuery]
const [st,ws,out,dark,dsf='1',extra='']=process.argv.slice(2);
const P='$SCRATCH/p9/par/design/r-first/proto/index.html';
const WS=ws.split(',').map(Number);
(async()=>{const b=await chromium.launch();const errs=[];require('fs').mkdirSync(out,{recursive:true});
for(const w of WS){const vh=w<500?860:900;const c=await b.newContext({viewport:{width:w,height:vh},deviceScaleFactor:+dsf,colorScheme:dark==='dark'?'dark':'light',reducedMotion:'reduce'});
 const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
 const ALL=st==='all'?await (async()=>{await p.goto('file://'+P+'?shot=1');return p.evaluate(()=>HUD.data.STATES.map(s=>s.k))})():st.split(',');
 for(const k of ALL){const q=k.startsWith('idea')?'idea='+k.slice(4):'s='+k;await p.goto('file://'+P+'?shot=1&'+q+extra);await p.waitForTimeout(300);
  const H=await p.evaluate(()=>Math.max(document.querySelector('#scroll').scrollHeight,innerHeight));
  if(H>vh)await p.setViewportSize({width:w,height:Math.min(H,3200)});await p.waitForTimeout(120);
  await p.screenshot({path:`${out}/${k}-${w}${dark==='dark'?'-dark':''}.png`});if(H>vh)await p.setViewportSize({width:w,height:vh})}
 await c.close()}
console.log(errs.join('\n')||'no errors');await b.close()})();
