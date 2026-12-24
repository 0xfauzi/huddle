// node probe.js STATE WIDTH 'js expression returning JSON'
const {chromium}=require('playwright');const path=require('path');
(async()=>{const [s,w,ex,dark]=process.argv.slice(2);const b=await chromium.launch();const p=await b.newPage({viewport:{width:+w,height:+w<500?860:900},colorScheme:dark?'dark':'light'});
await p.addInitScript(()=>{const d=new Date();d.setHours(14,20,0,0);const T=d.getTime();const N=Date.now;Date.now=()=>T+(N()-window.__t0||0);window.__t0=N()});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+path.join(__dirname,'..','proto','index.html')+'?s='+s);await p.waitForTimeout(1500);
console.log(JSON.stringify(await p.evaluate(ex),null,1));if(errs.length)console.log(errs);await b.close()})();
