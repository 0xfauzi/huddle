// node shot.js out.png "query" [width] [js actions separated by ;;]  env DARK=1 H=900
const {chromium}=require('playwright');const path=require('path');
const B='file://'+path.resolve(__dirname,'../proto/'+(process.env.PAGE||'screen.html'));
(async()=>{const [out,q,w0,acts]=process.argv.slice(2);const w=+(w0||1440);const b=await chromium.launch();const c=await b.newContext({viewport:{width:w,height:+(process.env.H||900)},deviceScaleFactor:+(process.env.DSF||1),timezoneId:'UTC'});const p=await c.newPage();const er=[];p.on('pageerror',e=>er.push(e.message));p.on('console',m=>{if(m.type()==='error')er.push(m.text())});
await p.goto(B+'?hold=1&theme='+(process.env.DARK?'dark':'light')+'&'+q);await p.waitForFunction(()=>document.fonts.status==='loaded');await p.waitForTimeout(1400);
for(const a of (acts||'').split(';;').filter(Boolean)){if(a.startsWith('key:'))await p.keyboard.press(a.slice(4));else if(a.startsWith('type:'))await p.keyboard.type(a.slice(5));else if(a.startsWith('wait:'))await p.waitForTimeout(+a.slice(5));else await p.evaluate(a).catch(e=>er.push('act: '+e.message.split('\n')[0]));await p.waitForTimeout(700)}
await p.waitForTimeout(400);
if(process.env.FULL){await p.evaluate(()=>{const s=document.querySelector('#scroll');document.documentElement.style.height='auto';});}
await p.screenshot({path:out,fullPage:false});console.log(out,er.length?JSON.stringify(er.slice(0,3)):'ok');await b.close()})();
