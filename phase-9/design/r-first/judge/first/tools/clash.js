const {chromium}=require('playwright');
// reports words placed on ink (data-clash) and words over strands, for every state at the given widths
(async()=>{const b=await chromium.launch();const ws=(process.argv[2]||'1440,720,400').split(',').map(Number);
for(const w of ws){const p=await b.newPage({viewport:{width:w,height:w<500?860:900}});
 await p.goto('file://$SCRATCH/p9/par/design/r-first/proto/index.html?shot=1');
 const ks=await p.evaluate(()=>HUD.data.STATES.map(s=>s.k));const bad=[];
 for(const k of ks){await p.goto('file://$SCRATCH/p9/par/design/r-first/proto/index.html?shot=1&s='+k);await p.waitForTimeout(150);
  const r=await p.evaluate(()=>[...document.querySelectorAll('[data-clash]')].map(e=>e.dataset.k));if(r.length)bad.push(k+':'+r.join('|'))}
 console.log(w,bad.length?bad.join('  '):'none');await p.close()}
await b.close()})();
