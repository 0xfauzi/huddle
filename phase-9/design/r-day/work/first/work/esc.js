const { chromium } = require('playwright');const path=require('path');const PROTO='file://'+path.resolve(__dirname,'../proto/index.html');
(async()=>{const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:1440,height:900}})).newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto(`${PROTO}?s=write`);await p.waitForTimeout(400);const before=await p.locator('.dy-ta').count();await p.keyboard.press('Escape');await p.waitForTimeout(200);
console.log('field before',before,'after',await p.locator('.dy-ta').count(),'focus',await p.evaluate(()=>document.activeElement.textContent.slice(0,20)),'svg hidden',await p.evaluate(()=>document.querySelector('.dy-ink').getAttribute('aria-hidden')));
await p.goto(`${PROTO}?s=refusing`);await p.waitForTimeout(400);await p.keyboard.press('Escape');await p.waitForTimeout(200);console.log('refusing after esc: Open the window visible',await p.getByRole('button',{name:'Open the window'}).count());
console.log(errs.join('\n'));await b.close()})();
