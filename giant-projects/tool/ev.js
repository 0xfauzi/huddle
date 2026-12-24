const {chromium}=require('playwright');const P=process.argv[2],code=process.argv[3],w=+(process.argv[4]||1440);
(async()=>{const b=await chromium.launch();const c=await b.newContext({viewport:{width:w,height:900},timezoneId:'UTC'});const p=await c.newPage();const er=[];p.on('pageerror',e=>er.push(e.message));
await p.goto(P);await p.waitForTimeout(1500);const r=await p.evaluate(code);console.log(typeof r==='string'?r:JSON.stringify(r,null,0));if(er.length)console.log('ERR',er.slice(0,3));await b.close()})();
