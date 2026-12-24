const { chromium } = require('playwright');const path=require('path');const PROTO='file://'+path.resolve(__dirname,'../proto/index.html');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1});const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
for(const [st,btn,name] of [['held-read','Pass it on','motion-held-passed'],['busy','Start it','motion-new-start']]){
await p.goto(`${PROTO}?s=${st}`);await p.waitForTimeout(500);await p.getByRole('button',{name:btn,exact:true}).first().click();
for(const t of [40,140,320]){await p.waitForTimeout(t===40?40:t-(t===140?40:140));await p.screenshot({path:`../final/${name}-${t}ms.png`})}}
console.log(errs.join('\n'));await b.close()})();
