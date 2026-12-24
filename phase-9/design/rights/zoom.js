const {chromium}=require('/opt/node-tools/node_modules/playwright');
(async()=>{const b=await chromium.launch();const c=await b.newContext({viewport:{width:720,height:450},deviceScaleFactor:4});const p=await c.newPage();
 for(const s of['access','give','person']){await p.goto('file://'+__dirname+'/proto/index.html?s='+s);await p.waitForSelector('body[data-ready]');await p.waitForTimeout(400);await p.screenshot({path:'final/zoom200-'+s+'.png',fullPage:false})}
 await b.close()})();
