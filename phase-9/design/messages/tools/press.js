// node press.js STATE 'button text' OUT : frames of the panel 0, 80, 160, 260, 600 ms after pressing a row
const {chromium}=require('playwright');const path=require('path');
(async()=>{const [s,txt,out]=process.argv.slice(2);const b=await chromium.launch();const p=await b.newPage({viewport:{width:1440,height:900},deviceScaleFactor:2});
await p.goto('file://'+path.join(__dirname,'..','proto','index.html')+'?s='+s);await p.waitForTimeout(1800);
await p.locator('.mr9b',{hasText:txt}).first().click();const t0=Date.now();const files=[];
for(const t of [0,80,160,260,600]){const w=t-(Date.now()-t0);if(w>0)await p.waitForTimeout(w);const f=`${out}-${t}.png`;await p.screenshot({path:f,clip:{x:1040,y:300,width:400,height:460}});files.push(f)}
await b.close();console.log(files.join(' '))})();
