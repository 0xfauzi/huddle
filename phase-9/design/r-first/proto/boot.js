'use strict';
/* prototype only: ?s=STATE, ?theme=dark, ?shot=1 hides the bar. The arrow keys, the one filled button and the ways
   walk the story, with the motion the page would have. */
{const q=new URLSearchParams(location.search),C=HUD.core;if(q.get('theme'))document.documentElement.dataset.theme=q.get('theme');if(q.get('shot')){document.body.classList.add('shot');HUD.vh=innerHeight}
 const ST=HUD.data.STATES;let i=Math.max(0,ST.findIndex(s=>s.k===(q.get('s')||'first')));
 const root=C.$('#p9');
 HUD.redraw=()=>HUD.first.render(ST[i],root);
 const bar=C.$('#protobar');const sel=C.h('select',{'aria-label':'State'},ST.map((s,j)=>C.h('option',{value:j},s.k)));sel.value=i;
 const go=j=>{i=Math.max(0,Math.min(ST.length-1,j));sel.value=i;HUD.first.moved=true;HUD.redraw();C.$('#f1h')?.focus({preventScroll:true})};
 HUD.go=k=>{const j=ST.findIndex(s=>s.k===k);if(j>=0)go(j)};
 sel.onchange=()=>go(+sel.value);bar.append(sel);
 root.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const to=b.dataset.go||(b.matches('.k:not(.o):not(.idle)')?HUD.data.NEXT[ST[i].k]:null);if(to)HUD.go(to)});
 addEventListener('keydown',e=>{if(e.target.matches('input,select'))return;if(e.key==='ArrowRight'||e.key==='ArrowLeft')go(i+(e.key==='ArrowRight'?1:-1))});
 document.fonts.ready.then(()=>HUD.redraw());
 let t=0;addEventListener('resize',()=>{clearTimeout(t);t=setTimeout(()=>HUD.redraw(),120)});}
