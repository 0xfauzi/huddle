const {chromium}=require('playwright');
// prints, for every state at 1440, the exact words: headline, line, the step's words, its targets, and the drawing's words
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1440,height:900}});const U='file://$SCRATCH/p9/par/design/r-first/proto/index.html?shot=1';
await p.goto(U);const ks=await p.evaluate(()=>HUD.data.STATES.map(s=>[s.k,s.who]));
for(const[k,who]of ks){await p.goto(U+'&s='+k);await p.waitForTimeout(120);
 const r=await p.evaluate(()=>{const t=e=>e?e.textContent.replace(/\s+/g,' ').trim():'';const s=document.querySelector('#start');
  const blk=s.querySelector('.f1blk');const step=blk?[...blk.querySelectorAll('p,li,ol,strong,label')].filter(e=>!e.closest('li')||e.tagName==='OL').map(t).filter(Boolean):[];
  const act=[...s.querySelectorAll('button,input')].filter(e=>e.offsetParent).map(e=>e.tagName==='INPUT'?`[field: ${e.getAttribute('aria-label')}${e.value?' = '+e.value:''}]`:`[${e.classList.contains('k')?(e.classList.contains('o')?'outline':e.classList.contains('idle')?'idle':'filled'):e.classList.contains('lnk')?'link':e.classList.contains('fork')?'way':'press'}: ${t(e)}]`);
  const labs=[...s.querySelectorAll('.f1lab:not(input), .tm-t')].map(t).filter(Boolean);
  return{h:t(s.querySelector('h1')),l:t(s.querySelector('.lede2')),mark:t(s.querySelector('.mark')),step:[...new Set(step)],act:[...new Set(act)],labs,alt:t(s.querySelector('p.sr'))}});
 console.log(`#### ${k} (${who})\n- Headline: ${r.h}\n- Line: ${r.l}\n- Mark: ${r.mark}`+(r.step.length?`\n- Step words: ${r.step.join(' / ')}`:'')+`\n- Targets: ${r.act.join(' ')}\n- Drawing words: ${r.labs.join(' / ')}\n- Screen reader, drawing: ${r.alt}\n`)}
await b.close()})();
