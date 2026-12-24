const {chromium}=require('playwright');
// node shoot.js states widths outdir [dark] [dsf]
const [st,ws,out,dark,dsf='1']=process.argv.slice(2);
const P=__dirname+'/../proto/index.html';
const WS=ws.split(',').map(Number);
(async()=>{const b=await chromium.launch();const errs=[];require('fs').mkdirSync(out,{recursive:true});
for(const w of WS){const vh=w<500?860:900;const c=await b.newContext({viewport:{width:w,height:vh},deviceScaleFactor:+dsf,colorScheme:dark==='dark'?'dark':'light',reducedMotion:'reduce'});
 const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
 await p.goto('file://'+P+'?shot=1');const ALL=st==='all'?await p.evaluate(()=>HUD.data.STATES.map(s=>s.k)):st.split(',');
 for(const k of ALL){await p.goto('file://'+P+'?shot=1&s='+k);await p.waitForTimeout(250);
  const H=await p.evaluate(()=>Math.max(document.querySelector('#scroll').scrollHeight,innerHeight));
  if(H>vh){await p.setViewportSize({width:w,height:Math.min(H,3200)});await p.waitForTimeout(80)}
  await p.screenshot({path:`${out}/${k}-${w}${dark==='dark'?'-dark':''}.png`});if(H>vh)await p.setViewportSize({width:w,height:vh})}
 await c.close()}
console.log(errs.join('\n')||'no errors');await b.close()})();
