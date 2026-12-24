// Measures every state at 1440x900, 720x900, 400x860, light and dark:
// text over strand or other text, sideways scroll, contrast 4.5:1, targets (24 px; 44 at 400), main action above 900 at 1440.
const {chromium}=require('playwright');const P=__dirname+'/../proto/index.html';
(async()=>{const b=await chromium.launch();const out=[];let n=0,bad=0;
for(const theme of ['light','dark'])for(const [w,vh] of [[1440,900],[720,900],[400,860]]){
 const c=await b.newContext({viewport:{width:w,height:vh},colorScheme:theme,reducedMotion:'reduce'});const p=await c.newPage();
 await p.goto('file://'+P+'?shot=1');const ALL=await p.evaluate(()=>HUD.data.STATES.map(s=>s.k));
 for(const k of ALL){await p.goto(`file://${P}?shot=1&s=${k}&theme=${theme}`);await p.waitForTimeout(150);n++;
  const r=await p.evaluate(({w})=>{const f=[];const sec=document.querySelector('#start');
   if(document.documentElement.scrollWidth>innerWidth+1)f.push('sideways scroll '+document.documentElement.scrollWidth);
   // text boxes
   const tx=[];const walk=document.createTreeWalker(sec,NodeFilter.SHOW_TEXT);let t;while(t=walk.nextNode()){if(!t.textContent.trim())continue;const e=t.parentElement;if(e.closest('.sr,svg'))continue;const cs=getComputedStyle(e);if(cs.visibility==='hidden'||+cs.opacity===0)continue;const rg=document.createRange();rg.selectNodeContents(t);for(const q of rg.getClientRects())if(q.width>1)tx.push({e,t:t.textContent.trim().slice(0,24),l:q.left,r:q.right,t0:q.top,b:q.bottom})}
   for(let i=0;i<tx.length;i++)for(let j=i+1;j<tx.length;j++){const a=tx[i],b=tx[j];if(a.e===b.e||a.e.contains(b.e)||b.e.contains(a.e))continue;if(a.l<b.r-1&&a.r>b.l+1&&a.t0<b.b-2&&a.b>b.t0+2)f.push(`text over text: "${a.t}" / "${b.t}"`)}
   // text over ink
   const svg=sec.querySelector('.f1stage>svg');if(svg){const so=svg.getBoundingClientRect();const ink=HUD.first.inkOf(svg).map(([x,y,r])=>[x+so.left,y+so.top,r-4]);
    for(const a of tx){if(a.e.closest('input'))continue;const hit=ink.find(([x,y,r])=>x+r>a.l+1&&x-r<a.r-1&&y+r>a.t0+3&&y-r<a.b-3);if(hit)f.push(`text over strand: "${a.t}"`)}}
   // contrast
   const lum=c=>{const m=c.match(/[\d.]+/g).map(Number);const [R,G,B]=m.slice(0,3).map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4});return .2126*R+.7152*G+.0722*B};
   const bgOf=e=>{for(;e;e=e.parentElement){const b=getComputedStyle(e).backgroundColor;if(b&&!/rgba\(0, 0, 0, 0\)|transparent/.test(b))return b}return getComputedStyle(document.body).backgroundColor};
   const seen=new Set();for(const a of tx){if(seen.has(a.e))continue;seen.add(a.e);const cs=getComputedStyle(a.e);if(a.e.disabled||a.e.closest('[disabled],.idle'))continue;const L1=lum(cs.color),L2=lum(bgOf(a.e));const cr=(Math.max(L1,L2)+.05)/(Math.min(L1,L2)+.05);if(cr<4.5)f.push(`contrast ${cr.toFixed(2)}: "${a.t}"`)}
   // targets
   const min=w<500?44:24;for(const e of sec.querySelectorAll('button,input,select,a')){const q=e.getBoundingClientRect();if(q.width===0)continue;if(q.height<min-0.5||q.width<min-0.5)f.push(`target ${Math.round(q.width)}x${Math.round(q.height)}: "${(e.textContent||e.value||e.placeholder||'').trim().slice(0,24)}"`)}
   // main action above the fold at 1440
   if(w>=1440){const m=sec.querySelector('.k:not(.o):not(.idle),.f1way,.wc');if(m&&m.getBoundingClientRect().bottom>900)f.push('main action below 900: '+m.textContent.slice(0,20))}
   return f},{w});
  if(r.length){bad++;out.push(`${k} ${w} ${theme}:\n  `+[...new Set(r)].join('\n  '))}}
 await c.close()}
console.log(`${n} pictures measured, ${bad} with findings`);console.log(out.join('\n'));await b.close()})();
