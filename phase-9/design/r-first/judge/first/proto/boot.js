'use strict';
/* prototype only: ?s=STATE, ?idea=A|B|C&m=MOMENT, ?theme=dark, ?shot=1 hides the bar. Arrow keys, the filled button and
   the two ways on the first screen walk the story, with the motion the page would have. */
{const q=new URLSearchParams(location.search),C=HUD.core;if(q.get('theme'))document.documentElement.dataset.theme=q.get('theme');if(q.get('shot')){document.body.classList.add('shot');HUD.vh=innerHeight}
 const ST=HUD.data.STATES;let i=Math.max(0,ST.findIndex(s=>s.k===(q.get('s')||'first')));
 const root=C.$('#p9');
 HUD.redraw=()=>{if(q.get('idea'))return HUD.ideas.render(q.get('idea'),q.get('m')||'arrived',root);HUD.first.render(ST[i],root)};
 const bar=C.$('#protobar');const sel=C.h('select',{'aria-label':'State'},ST.map((s,j)=>C.h('option',{value:j},s.k)));sel.value=i;
 const go=j=>{i=Math.max(0,Math.min(ST.length-1,j));sel.value=i;HUD.first.moved=true;HUD.redraw();C.$('#f1h')?.focus({preventScroll:true})};
 sel.onchange=()=>go(+sel.value);bar.append(sel);
 /* the story's next state after a press of the one filled button */
 const NEXT={first:'name',name:'relay',relay:'relay-here','relay-here':'working',working:'restart',restart:'started',started:'agents-code','agents-code':'link',link:'waiting',waiting:'arrived',arrived:'compare',compare:'compare-code','compare-code':'compared',compared:'project-name','project-name':'project-code','project-code':'project-made','project-made':'session-code','session-code':'session-live','session-live':'together',
  'b-paste':'b-read','b-read':'b-joining','b-joining':'b-restart','b-restart':'b-joined','b-joined':'b-compare','b-compare':'b-compared','b-compared':'b-agents-code','b-agents-code':'b-added','b-added':'b-session','b-session':'b-together'};
 root.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const to=b.dataset.go||(b.matches('.k:not(.o):not(.idle)')?NEXT[ST[i].k]:null);if(to){const j=ST.findIndex(s=>s.k===to);if(j>=0)go(j)}});
 addEventListener('keydown',e=>{if(e.target.matches('input,select'))return;if(e.key==='ArrowRight'||e.key==='ArrowLeft')go(i+(e.key==='ArrowRight'?1:-1))});
 document.fonts.ready.then(()=>HUD.redraw());
 let t=0;addEventListener('resize',()=>{clearTimeout(t);t=setTimeout(()=>HUD.redraw(),120)});}
