// node shoot.js STATES WIDTHS OUTDIR [dark] [dsf] [full]  (full: the whole page height at 400, else the 900 view)
const {chromium}=require('playwright');const path=require('path'),fs=require('fs');
const [st,ws,out,dark,dsf='2',full]=process.argv.slice(2);const IDX=path.join(__dirname,'..','proto','index.html');
(async()=>{const b=await chromium.launch();fs.mkdirSync(out,{recursive:true});const errs=[];
for(const w of ws.split(',').map(Number)){const c=await b.newContext({viewport:{width:w,height:w<500?860:900},deviceScaleFactor:+dsf,colorScheme:dark==='dark'?'dark':'light',reducedMotion:'no-preference'});
 const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
 await p.addInitScript(()=>{const d=new Date();d.setHours(14,20,0,0);const T=d.getTime();const N=Date.now;Date.now=()=>T+(N()-window.__t0||0);window.__t0=N()});
 for(const s of st.split(',')){await p.goto('file://'+IDX+'?s='+s);await p.waitForTimeout(1900);
  let H=w<500?860:900;if(full&&w<500){H=await p.evaluate(()=>{const sc=document.querySelector('#scroll');return sc.scrollHeight+sc.offsetTop});H=Math.min(Math.max(H,860),3600);await p.setViewportSize({width:w,height:H});await p.waitForTimeout(400)}
  await p.screenshot({path:`${out}/${s}-${w}${dark==='dark'?'-dark':''}.png`});if(H!==860&&w<500)await p.setViewportSize({width:w,height:860})}
 await c.close()}
console.log(errs.join('\n')||'no errors');await b.close()})();
