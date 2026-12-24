const {chromium}=require('playwright');
// node shoot.js states widths outdir [dark] [dsf]   (a state may carry :open=person,bob etc; ideaN = idea N on five)
const [st,ws,out,dark,dsf='1']=process.argv.slice(2);
const ALL=st.split(' '),WS=ws.split(',').map(Number);
(async()=>{const b=await chromium.launch();const errs=[];require('fs').mkdirSync(out,{recursive:true});
for(const w of WS){const vh=w<500?860:900;const c=await b.newContext({viewport:{width:w,height:vh},deviceScaleFactor:+dsf,colorScheme:dark==='dark'?'dark':'light',reducedMotion:'reduce'});
 const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
 for(const k of ALL){const q=k.startsWith('idea')?'idea='+k.slice(4)+'&s=five':'s='+encodeURIComponent(k);await p.goto('file://'+__dirname+'/proto/index.html?'+q);await p.waitForTimeout(400);
  const H=await p.evaluate(()=>Math.max(document.querySelector('#scroll').scrollHeight+70,innerHeight));
  if(H>vh)await p.setViewportSize({width:w,height:Math.min(H,3200)});await p.waitForTimeout(250);
  const name=k.replace(/[:=,~]/g,'-');
  await p.screenshot({path:`${out}/${name}-${w}${dark==='dark'?'-dark':''}.png`});if(H>vh)await p.setViewportSize({width:w,height:vh})}
 await c.close()}
console.log(errs.join('\n')||'no errors');await b.close()})();
