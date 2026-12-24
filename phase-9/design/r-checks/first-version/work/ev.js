const { chromium } = require('playwright');const path=require('path');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:+(process.argv[4]||1440),height:900}});p.on('pageerror',e=>console.log('ERR',e.stack));
await p.goto('file://'+path.resolve(process.argv[2])+process.argv[3]);await p.waitForTimeout(700);
console.log(await p.evaluate(process.argv[5]));await b.close()})();
