// node motion.js STATE OUT : frames of the panel at 0.1, 0.35, 0.6, 1.0 and 1.6 s after the state appears, side by side
const {chromium}=require('playwright');const path=require('path');
(async()=>{const [s,out]=process.argv.slice(2);const b=await chromium.launch();const p=await b.newPage({viewport:{width:1440,height:900},deviceScaleFactor:2});
await p.addInitScript(()=>{const d=new Date();d.setHours(14,20,0,0);const T=d.getTime();const N=Date.now;Date.now=()=>T+(N()-window.__t0||0);window.__t0=N()});
await p.goto('file://'+path.join(__dirname,'..','proto','index.html')+'?s='+s);const t0=Date.now();const files=[];
for(const t of [100,350,600,1000,1600]){const w=t-(Date.now()-t0);if(w>0)await p.waitForTimeout(w);const f=`${out}-${t}.png`;await p.screenshot({path:f,clip:{x:1040,y:70,width:400,height:720}});files.push(f)}
await b.close();console.log(files.join(' '))})();
