const {chromium}=require('playwright');
// node shoot.js states widths outdir [light|dark|both] [dsf] [extraQuery]
const [st,ws,out,theme='light',dsf='1',extra='']=process.argv.slice(2);
const ALL=st==='all'?null:st.split(','),WS=ws.split(',').map(Number);
(async()=>{const b=await chromium.launch();const errs=[];require('fs').mkdirSync(out,{recursive:true});
const themes=theme==='both'?['light','dark']:[theme];
for(const th of themes)for(const w of WS){const vh=w<500?860:900;const c=await b.newContext({viewport:{width:w,height:vh},deviceScaleFactor:+dsf,colorScheme:th,reducedMotion:'reduce'});
 const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
 await p.goto('file://'+__dirname+'/proto/index.html?s=offer');await p.waitForTimeout(300);
 const list=ALL||await p.evaluate(()=>HUD.sess.STATES);
 for(const k of list){await p.goto('file://'+__dirname+'/proto/index.html?s='+k+extra);await p.waitForTimeout(250);
  const H=await p.evaluate(()=>Math.max(document.querySelector('#scroll').scrollHeight+document.querySelector('header').offsetHeight,innerHeight));
  if(H>vh)await p.setViewportSize({width:w,height:Math.min(H,3200)});await p.waitForTimeout(120);
  await p.screenshot({path:`${out}/${k}-${w}${th==='dark'?'-dark':''}.png`});if(H>vh)await p.setViewportSize({width:w,height:vh})}
 await c.close()}
console.log(errs.join('\n')||'no errors');await b.close()})();
