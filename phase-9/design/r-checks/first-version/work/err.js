const { chromium } = require('playwright');const path=require('path');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1440,height:900}});p.on('pageerror',e=>console.log(e.stack));p.on('console',m=>{if(m.type()==='error')console.log(m.text())});
await p.goto('file://'+path.resolve(process.argv[2])+process.argv[3]);await p.waitForTimeout(800);await b.close()})();
