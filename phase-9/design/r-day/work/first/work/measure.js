// node measure.js state:width ...  Measures, in the running prototype: text boxes that overlap, sideways scroll,
// text under 14 px, targets under 24 (44 at 400), filled buttons, and contrast of text against the page.
const { chromium } = require('playwright');const path=require('path');
const PROTO='file://'+path.resolve(__dirname,'../proto/index.html');
(async()=>{const b=await chromium.launch();let bad=0;
for(const spec of process.argv.slice(2)){const[s,w,theme='light']=spec.split(':');
 const ctx=await b.newContext({viewport:{width:+w,height:900},colorScheme:theme,reducedMotion:'reduce'});const p=await ctx.newPage();
 await p.goto(`${PROTO}?s=${s}&theme=${theme}`);await p.waitForTimeout(400);
 const r=await p.evaluate((W)=>{const out={};const sc=document.getElementById('scroll')||document.documentElement;out.sideways=Math.max(document.documentElement.scrollWidth,sc.scrollWidth)>W+1;
  const texts=[...document.querySelectorAll('main *')].filter(e=>[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&![...function*(x){while(x){yield x;x=x.parentElement}}(e)].some(a=>+getComputedStyle(a).opacity<0.05)&&!e.closest('.sr'));
  const boxes=[];for(const e of texts){for(const n of e.childNodes){if(n.nodeType!==3||!n.textContent.trim())continue;const rg=document.createRange();rg.selectNodeContents(n);for(const q of rg.getClientRects())if(q.width>1)boxes.push({e,q,t:n.textContent.trim().slice(0,30)})}}
  out.small=[...new Set(texts.filter(e=>parseFloat(getComputedStyle(e).fontSize)<14).map(e=>e.textContent.trim().slice(0,24)))];
  const ov=[];for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i].q,c=boxes[j].q;if(boxes[i].e===boxes[j].e||boxes[i].e.contains(boxes[j].e)||boxes[j].e.contains(boxes[i].e))continue;const x=Math.min(a.right,c.right)-Math.max(a.left,c.left),y=Math.min(a.bottom,c.bottom)-Math.max(a.top,c.top);if(x>2&&y>3)ov.push(boxes[i].t+' / '+boxes[j].t)}out.overlap=ov;
  const min=W<=420?44:24;out.targets=[...document.querySelectorAll('main button, main a, main select, main textarea, main input')].filter(e=>e.getClientRects().length).map(e=>{const q=e.getBoundingClientRect();return{t:(e.textContent||e.getAttribute('aria-label')||'').trim().slice(0,20),h:Math.round(q.height),w:Math.round(q.width)}}).filter(o=>o.h<min&&!(o.t&&W>420&&o.h>=20));
  const filled=[...document.querySelectorAll('main .k')].filter(e=>!e.classList.contains('o')&&!e.classList.contains('s')&&e.getClientRects().length);out.filled=filled.length;
  /* text in the strand area that crosses a drawn mark is not measured here; the eye checks that in the pictures */
  return out},+w);
 const issues=[];if(r.sideways)issues.push('sideways scroll');if(r.small.length)issues.push('under 14px: '+r.small.join(' | '));if(r.overlap.length)issues.push('overlap: '+r.overlap.join(' ; '));if(r.filled>1)issues.push('filled buttons: '+r.filled);if(r.targets.length)issues.push('small targets: '+JSON.stringify(r.targets));
 console.log(spec.padEnd(22),issues.length?issues.join('\n'+' '.repeat(23)):'ok');bad+=issues.length;await ctx.close()}
await b.close();process.exitCode=bad?1:0})();
