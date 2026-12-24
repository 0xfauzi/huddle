const {chromium}=require('playwright');
// node measure.js [widths] : for every state, at each width, light and dark:
//  over   words whose box touches a strand (sampled ink, no padding)
//  scroll sideways scroll
//  con    text under 4.5:1 against what is behind it (large text 3:1)
//  tgt    targets under 24px (44px at 400 wide); words inside a sentence are exempt, as WCAG 2.5.8 allows
//  fold   at 1440x900, the one main action (filled button, first way, or the field) ends above 900
const U='file://$SCRATCH/p9/par/design/r-first/proto/index.html?shot=1';
(async()=>{const b=await chromium.launch();const ws=(process.argv[2]||'1440,720,400').split(',').map(Number);const out={};let fails=0;
for(const dark of [false,true])for(const w of ws){const c=await b.newContext({viewport:{width:w,height:w<500?860:900},colorScheme:dark?'dark':'light',reducedMotion:'reduce'});const p=await c.newPage();
 await p.goto(U);const ks=await p.evaluate(()=>HUD.data.STATES.map(s=>s.k));
 for(const k of ks){await p.goto(U+'&s='+k);await p.waitForTimeout(120);
  const r=await p.evaluate(({w})=>{const res={over:[],scroll:0,con:[],tgt:[],fold:null};
   const dw=document.querySelector('#sdraw'),svg=dw.querySelector('svg'),ink=HUD.first.inkOf(svg,0),o=dw.getBoundingClientRect();
   const texts=[...document.querySelectorAll('#start .f1lab, #start .fork b, #start .fork span, #start .f1blk p, #start .f1blk button, #start .tm-t, #start .f1blk li')].filter(e=>e.offsetParent&&e.textContent.trim());
   for(const e of texts){const rs=[...e.getClientRects()];for(const q of rs){const r={l:q.left-o.left,r:q.right-o.left,t:q.top-o.top,b:q.bottom-o.top};if(ink.some(([x,y,wd])=>x+wd>r.l&&x-wd<r.r&&y+wd>r.t&&y-wd<r.b)){res.over.push(e.dataset.k||e.className||e.textContent.slice(0,20));break}}}
   const boxes=[...document.querySelectorAll('#start .f1lab, #start .tm-t, #start .f1blk, #start .fork')].filter(e=>e.offsetParent).map(e=>[e,e.getBoundingClientRect()]);
   for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const[a,p]=boxes[i],[b,q]=boxes[j];if(a.contains(b)||b.contains(a))continue;if(p.left<q.right-1&&p.right>q.left+1&&p.top<q.bottom-1&&p.bottom>q.top+1)res.over.push('text on text: '+(a.dataset.k||a.className)+' / '+(b.dataset.k||b.className))}
   res.scroll=document.documentElement.scrollWidth-innerWidth;
   const px=s=>{const m=s.match(/[\d.]+/g).map(Number);return m};const lum=([r,g,b])=>{const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(r)+.7152*f(g)+.0722*f(b)};
   const bgOf=e=>{for(let x=e;x;x=x.parentElement){const c=getComputedStyle(x).backgroundColor;const m=px(c);if(m.length<4||m[3]>0)return m.slice(0,3)}return px(getComputedStyle(document.body).backgroundColor).slice(0,3)};
   const all=[...document.querySelectorAll('#start *')].filter(e=>e.offsetParent&&[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()));
   for(const e of all){const cs=getComputedStyle(e);if(e.disabled||e.getAttribute('aria-disabled')==='true')continue;const fg=px(cs.color).slice(0,3),bg=bgOf(e);const L1=lum(fg),L2=lum(bg),cr=(Math.max(L1,L2)+.05)/(Math.min(L1,L2)+.05);const big=parseFloat(cs.fontSize)>=24||parseFloat(cs.fontSize)>=18.66&&+cs.fontWeight>=700;
    if(cr<(big?3:4.5))res.con.push(`${e.textContent.trim().slice(0,24)} ${cr.toFixed(2)}`)}
   const min=w<500?44:24;for(const e of document.querySelectorAll('#start button,#start input,#start a,#start select')){if(!e.offsetParent)continue;const q=e.getBoundingClientRect();const inline=e.closest('p.sent2,p.f1s,p.lede2')&&!e.closest('.f1act');if(inline)continue;if(q.height<min-0.5||q.width<min-0.5)res.tgt.push(`${(e.textContent||e.getAttribute('aria-label')||'').trim().slice(0,22)} ${q.width.toFixed(0)}x${q.height.toFixed(0)}`)}
   const main=document.querySelector('#start .f1act .k:not(.o):not(.idle), #start .sure .k:not(.o), #start .fork[data-first], #start input[data-first], #start .f1code strong, #start .f1act .k, #start .f1act');if(main)res.fold=Math.round(main.getBoundingClientRect().bottom+scrollY);
   return res},{w});
  const bad=[];if(r.over.length)bad.push('over:'+r.over.join('|'));if(r.scroll>0)bad.push('scroll:'+r.scroll);if(r.con.length)bad.push('con:'+[...new Set(r.con)].join('|'));if(r.tgt.length)bad.push('tgt:'+[...new Set(r.tgt)].join('|'));
  if(w===1440&&!dark&&(r.fold==null||r.fold>900))bad.push('fold:'+r.fold);
  const key=`${w}${dark?' dark':''}`;(out[key]=out[key]||[]).push(bad.length?`${k}: ${bad.join('  ')}`:null);if(bad.length)fails++}
 await c.close()}
for(const[k,v]of Object.entries(out)){const b2=v.filter(Boolean);console.log(`== ${k}: ${v.length-b2.length}/${v.length} pass`);b2.forEach(x=>console.log('  '+x))}
console.log(fails?`${fails} failing`:'all pass');await b.close()})();
