// usage: node probe.js "<query>" "<js expression returning JSON>"
const {chromium}=require('playwright');const path=require('path');
const B='file://'+path.resolve(__dirname,'../proto/'+(process.env.PAGE||'screen.html'));
(async()=>{const b=await chromium.launch();const c=await b.newContext({viewport:{width:+(process.env.W||1440),height:900},timezoneId:'UTC'});const p=await c.newPage();const er=[];p.on('pageerror',e=>er.push(e.message));p.on('console',m=>{if(m.type()==='error')er.push(m.text())});
await p.goto(B+'?hold=1&'+process.argv[2]);await p.waitForTimeout(1500);
const r=await p.evaluate(process.argv[3]||'1');console.log(typeof r==='string'?r:JSON.stringify(r,null,1));if(er.length)console.log('ERR',er.slice(0,5));await b.close()})();
