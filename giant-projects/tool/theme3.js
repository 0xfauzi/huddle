// node theme3.js : the theme check on the folder page, the Session summary, Find and the day (twenty, alice, 1440 light)
const {chromium}=require('playwright'),path=require('path'),{theme}=require('$SCRATCH/p9/par/theme/check.js');
const B='file://'+path.resolve(__dirname,'../proto/screen.html')+'?hold=1&world=twenty';
const S="[...document.querySelectorAll('#cv .nm9')].find(b=>b.textContent==='seer-content').click()";
(async()=>{const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:1440,height:900}})).newPage();
 const go=async(name,act)=>{await p.goto(B);await p.waitForTimeout(1200);if(act)await act();await p.waitForTimeout(900);const r=await theme(p);console.log(name+': '+r.foreign.length+' foreign'+(r.foreign.length?': '+r.foreign.slice(0,8).map(f=>`${f.kind} ${f.what} x${f.n} (${String(f.ex||'').slice(0,30)})`).join('; '):''))};
 await go('day');
 await go('folder',()=>p.evaluate("HUD.parts.openFolder('acme/sentry','static/app/views/dashboards')"));
 await go('session',()=>p.evaluate(S));
 await go('find',async()=>{await p.keyboard.press('/');await p.keyboard.type('inbox')});
 await b.close()})();
