'use strict';
/* THE KIT: the icons, and every control that is more than a plain button. One hand and one motion for the whole page
   (docs/look.md). A screen makes no icon, switch, band or tooltip of its own: it asks here.

   A page of Huddle draws itself again whenever it hears something, which used to put a new control in the place of the
   old one: a movement jumped to its end, a hover began again, the keyboard fell out. Every control made here has a key
   (`data-kit`). When a screen is drawn again, the control that is on the page STAYS and takes what the new one says
   (`stay`), so that whatever moves goes on moving. For that its handlers must hold no element of their own making:
   they read `e.currentTarget`. */
{
const C=HUD.core,D=HUD.draw,{h,sv}=C;
const K={};HUD.kit=K;

/* ---------- the icons ----------
   Drawn on 24 by 24 with one round stroke of 1.9, as a strand is; the ring is a person, as in the drawings. A part that
   moves has a class (page.css, "the kit"): it moves the way the thing does, once, on hover, focus and press. */
const P=(d,c)=>['path',{d,class:c}],O=(cx,cy,r,c)=>['circle',{cx,cy,r,class:c}],G=(c,...k)=>['g',{class:c},...k];
const I={
 see:[P('M2.5 12C5 7.6 8.3 5.5 12 5.5s7 2.1 9.5 6.5c-2.5 4.4-5.8 6.5-9.5 6.5S5 16.4 2.5 12Z'),O(12,12,3.1,'m-pu')],
 pen:[P('M6 15.6 15.7 5.9a2 2 0 0 1 2.8 2.8L8.8 18.4 5 19.4Z','m-nib'),P('M13.5 20H21','m-ul')],
 ok:[O(12,12,9),P('M8 12.4 11 15.3 16.2 9.3','m-tk')],
 no:[O(12,12,9),P('M8.8 8.8 15.2 15.2M15.2 8.8 8.8 15.2','m-turn')],
 msg:[P('M12 4.5c5 0 9 3 9 7s-4 7-9 7c-1 0-2-.1-3-.4L4.5 20l1-3.7C3.9 15.1 3 13.4 3 11.5c0-4 4-7 9-7Z'),P('M8 11.5H16','m-say')],
 invite:[O(10,8.2,3.7),P('M3 19.8c.6-4 3.2-6.1 7-6.1s6.4 2.1 7 6.1'),G('m-plus',P('M19.3 6.2V12.2M16.3 9.2H22.3'))],
 person:[O(12,8,3.9),P('M4.5 20c.7-4.2 3.4-6.4 7.5-6.4s6.8 2.2 7.5 6.4')],
 same:[O(8.5,12,5.8,'m-l'),O(15.5,12,5.8,'m-r')],
 set:[P('M3 8H21M3 16H21'),O(8,8,2.8,'m-k1 full'),O(16,16,2.8,'m-k2 full')],
 off:[P('M7.6 6.8a8 8 0 1 0 8.8 0','m-arc'),P('M12 3.5V11')],
 x:[P('M6.5 6.5 17.5 17.5M17.5 6.5 6.5 17.5','m-quarter')],
 plus:[P('M12 5V19M5 12H19','m-quarter')],
 less:[P('M5 12H19')],
 flag:[P('M6 3.5V20.5'),P('M6 5c4-2 7 2 12 0v8.5c-5 2-8-2-12 0','m-wave')],
 sessions:[P('M3 6.5H13','m-a'),P('M7 12H21'),P('M9 17.5H18','m-c')],
 up:[G('m-up',P('M12 19V5.5M6 11 12 5 18 11'))],
 find:[G('m-find',O(10.5,10.5,6.5),P('M15.5 15.5 20.5 20.5'))],
 bell:[G('m-bell',P('M4.5 17c1.7-1.8 2-3.7 2-7a5.5 5.5 0 0 1 11 0c0 3.3.3 5.2 2 7Z'),P('M10 20.5c1.1 1 2.9 1 4 0'))],
 moon:[P('M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10Z','m-tilt')],
 repo:[O(7,5.5,2.5),O(7,18.5,2.5),O(17,8.5,2.5,'m-br'),P('M7 8V16M17 11c0 5.5-3 7.5-7.5 7.5')],
 computer:[P('M5 15.5V7.5A1.5 1.5 0 0 1 6.5 6h11A1.5 1.5 0 0 1 19 7.5v8','m-lid'),P('M2.5 18.5H21.5')],
 run:[P('M5 7.5 10 12 5 16.5','m-go'),P('M12.5 17.5H19.5','m-blink')],
 pass:[G('m-go',P('M3 12H20M14.5 6.5 20.5 12 14.5 17.5'))],
 side:[P('M6 5h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z'),P('M14.5 5v14'),G('m-pane',P('M14.5 5H18a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-3.5z'))],
 toback:[G('m-back',P('M20 12H4.5M11 5.5 4.5 12 11 18.5'))],
 out:[P('M10 4.5H6.5A2 2 0 0 0 4.5 6.5v11a2 2 0 0 0 2 2H10'),G('m-go',P('M9.5 12H20M16 8 20 12 16 16'))],
 into:[P('M14 4.5H17.5A2 2 0 0 1 19.5 6.5v11a2 2 0 0 1-2 2H14'),G('m-go',P('M4 12H14.5M10.5 8 14.5 12 10.5 16'))],
 end:[P('M3 12H12','m-in'),O(16.5,12,4)],
 back:[G('m-back',P('M9 5.5 4.5 10 9 14.5M4.5 10H14a5 5 0 0 1 0 10H9.5'))],
 prev:[G('m-back',P('M14.5 5.5 8 12 14.5 18.5'))],
 next:[G('m-fwd',P('M9.5 5.5 16 12 9.5 18.5'))],
 again:[G('m-round',P('M19.5 12a7.5 7.5 0 1 1-2.3-5.4M19.5 3.8V8H15.3'))],
 stop:[P('M8.5 6.5h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Z','m-press')],
 start:[P('M8.5 5.9v12.2a.9.9 0 0 0 1.4.8l9-6.1a.9.9 0 0 0 0-1.5l-9-6.2a.9.9 0 0 0-1.4.8Z','m-go')],
 hold:[P('M9 6V18','m-a2'),P('M15 6V18','m-c2')],
 hand:[O(6.2,12,3.7),G('m-go',P('M13 12H21M17.3 8.2 21 12 17.3 15.8'))],
 copy:[P('M8.5 8.5h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z','m-fore'),P('M4.5 14.5v-9a2 2 0 0 1 2-2h8')],
 link:[P('M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1','m-l'),P('M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1','m-r')],
 key:[O(8,12,4.5),P('M12.5 12H21M17.5 12V15.5','m-key')],
 relay:[O(12,12,3.2),P('M6.3 17.7a8 8 0 0 1 0-11.4M17.7 6.3a8 8 0 0 1 0 11.4','m-wide')],
 folder:[P('M3.5 17.5v-11A1.5 1.5 0 0 1 5 5h4l2.3 2.5H19A1.5 1.5 0 0 1 20.5 9v8.5A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5Z')],
 file:[P('M13.5 3.5H7.5A1.5 1.5 0 0 0 6 5v14a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 18 19V8Z'),P('M13.5 3.5V8H18','m-fold')],
 clock:[O(12,12,9),P('M12 7V12L15.5 14','m-hand')],
 day:[P('M5.5 5.5h13A1.5 1.5 0 0 1 20 7v11.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5V7a1.5 1.5 0 0 1 1.5-1.5ZM4 10H20M8 3.5V7M16 3.5V7')],
 save:[G('m-down',P('M12 4V14.5M7 10 12 15 17 10')),P('M5 19.5H19')],
 bin:[G('m-lift',P('M4.5 7H19.5M9.5 7V5.2A1.2 1.2 0 0 1 10.7 4h2.6a1.2 1.2 0 0 1 1.2 1.2V7')),P('M6.5 10 7.3 18.7A1.5 1.5 0 0 0 8.8 20h6.4a1.5 1.5 0 0 0 1.5-1.3L17.5 10')],
 more:[O(5.5,12,1.55,'m-d1 dot'),O(12,12,1.55,'m-d2 dot'),O(18.5,12,1.55,'m-d3 dot')],
 team:[O(9,9,3.2),O(17,10,2.5,'m-r'),P('M3 19c.5-3.6 2.6-5.5 6-5.5s5.5 1.9 6 5.5M17.5 14.8c2 .3 3.2 1.7 3.5 4.2')],
 down:[P('M6.5 9.5 12 15 17.5 9.5','m-sink')],
};
K.names=Object.keys(I);
const mk=([t,o,...k])=>{const e=sv(t,Object.fromEntries(Object.entries(o).filter(x=>x[1]!=null)));e.append(...k.map(mk));return e};
K.icon=(name,o={})=>{const d=I[name];if(!d)throw new Error('No icon '+name);const s=sv('svg',{class:'ic9 i-'+name+(o.cls?' '+o.cls:''),viewBox:'0 0 24 24','aria-hidden':'true'});if(o.size){s.style.width=o.size+'px';s.style.height=o.size+'px';if(o.size<20)s.style.strokeWidth=String(+(1.75*24/o.size).toFixed(2))}s.append(...d.map(mk));return s};

/* ---------- a control stays on the page when its screen is drawn again ---------- */
const HANDS=['onclick','onkeydown','onkeyup','oninput','onchange','onfocus','onblur','onpointerdown','onpointerenter','onpointerleave','onpointermove','onpointerup','onpointercancel'];
/* `o` stays and becomes what `n` says, part by part: only what differs is touched, so that its movements run from where they are */
const take=(o,n)=>{if(o.dataset.own!=null)return;/* (placed by the script that measured it: marks) */for(const a of[...o.attributes])if(a.name!=='data-did'&&!n.hasAttribute(a.name))a.name==='style'?o.style.cssText='':o.removeAttribute(a.name);
 for(const a of n.attributes)if(o.getAttribute(a.name)!==a.value){if(a.name==='style')style(o,n);else o.setAttribute(a.name,a.value)}
 for(const p of HANDS)if(o[p]!==n[p])o[p]=n[p];
 const a=[...o.childNodes],b=[...n.childNodes];
 b.forEach((y,i)=>{const x=a[i];if(!x)o.append(y);else if(x.nodeType!==y.nodeType||x.nodeName!==y.nodeName||x.nodeType===1&&x.dataset.part!==y.dataset.part)x.replaceWith(y);else if(x.nodeType===3){if(x.data!==y.data)x.data=y.data}else take(x,y)});
 for(const x of a.slice(b.length))x.remove()};
const style=(o,n)=>{const w=new Set([...n.style]);for(const p of[...o.style])if(!w.has(p))o.style.removeProperty(p);for(const p of w){const v=n.style.getPropertyValue(p);if(o.style.getPropertyValue(p)!==v)o.style.setProperty(p,v)}};
const kits=L=>{const m=new Map;for(const r of L)if(r.nodeType===1)for(const e of[...(r.matches('[data-kit]')?[r]:[]),...r.querySelectorAll('[data-kit]')])if(!m.has(e.dataset.kit))m.set(e.dataset.kit,e);return m};
/* old and new both stand in the page: the old controls move over to their places in the new drawing */
/* (the browser lets a movement go on only under a parent it has styled already: one style pass over the new drawing first) */
/* moved with its state. The browser brings a control that has the keyboard into view as it is moved: each drawing would scroll the page to it, where the person had scrolled it away. What scrolled it is put back */
K.move=(o,at)=>{const L=[];if(o.contains(document.activeElement))for(let p=at.parentElement;p;p=p.parentElement)if(p.scrollHeight>p.clientHeight)L.push([p,p.scrollTop]);at.parentNode.moveBefore(o,at);for(const[p,y]of L)if(p.scrollTop!==y)p.scrollTop=y};
K.stay=(old,neu)=>{const O=kits(old),kept=new Set;if(!O.size)return kept;const N=kits(neu);for(const n of N.values())if(n.isConnected&&n.parentElement)getComputedStyle(n.parentElement).display;for(const[k,n]of N){const o=O.get(k);if(!o||o===n||o.nodeName!==n.nodeName||!n.isConnected||!o.isConnected)continue;
 if(n.parentNode.moveBefore){try{K.move(o,n)}catch(e){continue}kept.add(o);n.remove();take(o,n)}
 /* a browser that cannot move an element with its state: the same control is put into the new drawing as it stood, with the
    keyboard if it had it, and takes the new state from there. Only a movement on its way then is cut short */
 else{const a=document.activeElement,f=a&&o.contains(a)?a:null;kept.add(o);n.replaceWith(o);if(f)f.focus({preventScroll:true});getComputedStyle(o).width;for(const x of o.querySelectorAll('*'))getComputedStyle(x).width;take(o,n)}}return kept};
const kit=(key,e,give)=>{e.dataset.kit=key;give?.(e);return e};
{const E=Element.prototype,rc=E.replaceChildren;E.replaceChildren=function(...k){k=k.flat(9).filter(x=>x!=null&&x!==false);
 if(!this.isConnected||!this.querySelector('[data-kit]')||!k.some(x=>x.nodeType===1&&(x.matches('[data-kit]')||x.querySelector('[data-kit]'))))return rc.apply(this,k);
 const old=[...this.childNodes].filter(x=>!k.includes(x));this.append(...k);const kept=K.stay(old,k);for(const x of old)if(!kept.has(x))x.remove()}}

/* ---------- what stood somewhere goes to where it stands now ----------
   A screen is drawn anew as a whole: without this, whatever a press moves (a panel comes beside the day, a code comes in
   between two lines) is suddenly elsewhere. `glide` draws, then lets each thing that is still there go from its old place
   to its new one, and what is new come in. Things are told by their key, else by their words. */
{const EASE='cubic-bezier(.2,.75,.2,1)',MS=240,SH='rect,circle,path,line,ellipse';
const inline=e=>/^inline$|^contents$/.test(getComputedStyle(e).display);
const seen=()=>{const M=new Map,n=new Map,W=innerHeight,put=(k,e)=>{const r=e.getBoundingClientRect();if(!r.width&&!r.height||r.bottom<-W||r.top>2*W)return;const i=(n.get(k)||0)+1;n.set(k,i);M.set(k+'#'+i,{e,x:r.left,y:r.top,w:r.width,h:r.height})};
 for(const R of['#proj','#p9'].map(q=>document.querySelector(q)))if(R&&!R.hidden){const got=new Set;
  for(const e of R.querySelectorAll('[data-kit],[data-k],li[data-g]')){if(e.closest('.ic9')||e.parentElement.closest('[data-kit]'))continue;got.add(e)}
  const T=document.createTreeWalker(R,NodeFilter.SHOW_TEXT);for(let t;t=T.nextNode();){if(!t.data.trim())continue;let e=t.parentElement;if(!e||e.closest('svg,[data-kit],li[data-g]'))continue;while(e!==R&&inline(e))e=e.parentElement;if(e!==R)got.add(e)}
  for(const e of got){let up=false;for(let q=e.parentElement;q&&q!==R;q=q.parentElement)if(got.has(q)){up=true;break}if(up)continue;if(e.checkVisibility&&!e.checkVisibility())continue;put((e.dataset.kit||e.dataset.k||e.dataset.g)||e.tagName+'.'+e.className.replace(/ ?\b(on|at|pt|wy9|soon9|hov9)\b/g,'')+':'+e.textContent.slice(0,90),e)}
  R.querySelectorAll('svg:not(.ic9)').forEach((s,i)=>{/* (a row that goes as one piece takes its drawing with it) */if(s.closest('[data-kit],li[data-g]'))return;const own=s.closest('[data-s]')?.dataset.s||s.id||'n'+i;for(const e of s.querySelectorAll(SH)){if(e.closest('defs,clipPath,mask'))continue;const y=e.getAttribute('style')||'';/* (a strand is told by whose it is, its colour and whether it is one: never a fork's line for a strand) *//* (a row of a drawing names itself: its line goes with it, whatever rows come before) */put('~'+(e.closest('[data-g]')?.dataset.g||own)+e.tagName+(e.getAttribute('class')||'')+(e.dataset.who||'')+(/stroke:([^;]*)/.exec(y)?.[1]||'')+(parseFloat(/stroke-width:([^;]*)/.exec(y)?.[1])>3),e)}})}
 return M};
const run=e=>e.getAnimations().some(a=>!a.glide&&a.playState==='running'),busy=e=>run(e)||!!e.ownerSVGElement&&run(e.ownerSVGElement);
/* where the page is: a place, a project or a session of its own. Between two of them nothing glides */
let IN=false;K.glide=(f,where)=>{if(IN||C.still.matches||document.hidden||HUD.zoom?.hand())return f();IN=true;let r;const f0=f;f=()=>{try{r=f0()}finally{IN=false}};glide(f,where);return r};
const glide=(f,where)=>{const w0=where(),byHand=performance.now()-HAND<1600,S0=document.querySelector('#side,#side9'),r0=S0?.getAnimations().find(a=>a.glide&&a.in9&&a.playState==='running'),t0=r0?.startTime,o=seen(),sc=document.querySelector('#scroll').scrollTop,g0=S0&&byHand&&innerWidth>=900&&getComputedStyle(S0).position==='fixed'?ghost(S0):null;f();if(g0&&!document.querySelector('#side,#side9'))leave(g0,'side');
 if(where()!==w0){const R=['#proj','#p9'].map(q=>document.querySelector(q)).find(x=>x&&!x.hidden);if(R&&byHand&&!busy(R))go(R,[{opacity:.25},{opacity:1}],200);return}
 if(document.querySelector('#scroll').scrollTop!==sc)return;const side=document.querySelector('#side,#side9'),fresh=side&&(!S0&&byHand||r0!=null);/* (a panel drawn again while it still comes in goes on coming in, whole) */if(fresh){const a=go(side,[{clipPath:'inset(0 0 0 100%)',transform:'translateX(28px)'},{clipPath:'inset(0 0 0 0)',transform:'none'}],MS+40);a.in9=1;/* (by the clock, not by the last frame drawn: that is behind while the page is busy) */if(t0!=null)a.startTime=t0}
 const N=seen(),mv=[],nw=[];for(const[k,b]of N){if(fresh&&side.contains(b.e))continue;const a=o.get(k);if(!a){nw.push(b.e);continue}const dx=a.x-b.x,dy=a.y-b.y,svg=b.e.ownerSVGElement,sx=svg&&b.w>1?a.w/b.w:1,sy=svg&&b.h>1?a.h/b.h:1;if(Math.abs(dx)<1.5&&Math.abs(dy)<1.5&&Math.abs(b.w*(sx-1))<2)continue;mv.push([b.e,dx,dy,sx,sy])}
 /* (everything elsewhere at once is another drawing, not a move) */if(!mv.length&&!byHand)return;
 for(const[e,dx,dy,sx,sy]of mv){if(busy(e))continue;const s=getComputedStyle(e),t=s.transform==='none'?'':' '+s.transform;if(e.ownerSVGElement){e.style.transformBox='fill-box';e.style.transformOrigin='0 0';if(t)continue;go(e,[{transform:`translate(${dx}px,${dy}px) scale(${sx},${sy})`},{transform:'none'}],MS)}else go(e,[{transform:`translate(${dx}px,${dy}px)${t}`},{transform:t||'none'}],MS)}
 if(byHand)for(const e of nw)if(!busy(e))go(e,[{opacity:0},{opacity:getComputedStyle(e).opacity}],MS)};
/* ---------- what closes goes, as it came ----------
   What is taken off the page is gone at once for the program and the keyboard. Its picture goes the way it came, in a
   shadow root laid over the page, where no script and no reader finds it. `K.leave(e,how)`: e still stands on the page */
let SHEET=null;const HOW={side:[{clipPath:'inset(0 0 0 0)',transform:'none'},{clipPath:'inset(0 0 0 100%)',transform:'translateX(28px)'}],drop:[{clipPath:'inset(0 0 0 0)'},{clipPath:'inset(0 0 100% 0)'}],fade:[{opacity:1},{opacity:0}]};
const ghost=e=>{const r=e.getBoundingClientRect();if(!r.width||!r.height)return null;const c=e.cloneNode(true),z=getComputedStyle(e).zIndex,tops=[e,...e.querySelectorAll('*')].map((x,i)=>x.scrollTop?[i,x.scrollTop]:null).filter(Boolean);c.style.cssText+=`;position:fixed;box-sizing:border-box;margin:0;inset:auto;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;max-height:none`;return{c,z,tops}};
const leave=(g,how,ms=180)=>{if(!g||C.still.matches||document.hidden)return;if(!SHEET){SHEET=new CSSStyleSheet;SHEET.replaceSync([...document.styleSheets].flatMap(s=>[...s.cssRules]).filter(r=>r.type!==5).map(r=>r.cssText).join('\n'))}
 const o=h('div',{'aria-hidden':'true',cls:'gone9'});o.inert=true;o.style.zIndex=g.z==='auto'?4:g.z;const R=o.attachShadow({mode:'closed'});R.adoptedStyleSheets=[SHEET];R.append(g.c);document.body.append(o);const all=[g.c,...g.c.querySelectorAll('*')];for(const[i,y]of g.tops)all[i].scrollTop=y;
 const a=g.c.animate(HOW[how],{duration:ms,easing:'cubic-bezier(.4,0,.8,.4)',fill:'forwards'});a.onfinish=a.oncancel=()=>o.remove()};
K.leave=(e,how,ms)=>e&&leave(ghost(e),how,ms);
/* what opens over the page comes down from the line it hangs on */K.come=e=>{if(e&&!C.still.matches)go(e,[{clipPath:'inset(0 0 100% 0)'},{clipPath:'inset(0 0 0 0)'}],MS)};
const go=(e,k,ms,delay=0)=>{for(const a of e.getAnimations())if(a.glide)a.cancel();const a=e.animate(k,{duration:ms,delay,easing:EASE,fill:'backwards'});a.glide=1;return a};
/* ---------- waiting ----------
   There are five waits, and each is a different truth: Huddle is at work; a person was asked; a person asks you; an agent is
   at work; a computer is away. Each is drawn as what it is, with the strands of who is in it, and only what goes on moves.
   K.wait({key,kind,from,to,say,since,until,of:[n,all]}): `work`, `person`, `you`, `agent`, `away`. `since` says for how long
   once it is a minute; `until` (it drops by itself then) empties the ring as the time runs out; `of` fills the line. It stays
   on the page when its screen is drawn again, so its movement never starts over; after a minute it moves a third as often. */
const LONG=60000,svk=(t,a,...k)=>{const e=sv(t,Object.fromEntries(Object.entries(a).filter(x=>x[1]!=null)));e.append(...k);return e},wt9=(k,o)=>{const F=o.from?D.col(o.from):D.mine(),T=o.to?D.col(o.to):D.mine(),L=(d,c,st)=>svk('path',{d,class:c,style:st?'stroke:'+st:null}),R=(cls,st)=>svk('circle',{cx:88,cy:10,r:5,class:cls,style:st?'stroke:'+st:null}),dot=st=>svk('circle',{cx:0,cy:10,r:3.5,class:'wt-d',style:'fill:'+st});
 if(k==='work'){const p=o.of?Math.max(0,Math.min(1,o.of[0]/Math.max(1,o.of[1]))):null;return[L('M2 10H94','wt-h'),p==null?L('M2 10H20','wt-s',F):svk('path',{d:'M2 10H94',class:'wt-f',style:`stroke:${F};transform:scaleX(${Math.max(.04,p)})`})]}
 /* (the asking goes over once and then lies with who was asked: nothing is sent again and again) */if(k==='person'){const all=o.until&&o.since?o.until-o.since:0,d=svk('circle',{cx:88,cy:10,r:2.2,class:'wt-d'+(o.since&&Date.now()-o.since>4000?'':' go'),style:'fill:'+F});return[L('M2 10H26','wt-b',F),L('M30 10H80','wt-h'),R('wt-r'+(all>0?' of':''),all>0?null:T),all>0?svk('circle',{cx:88,cy:10,r:5,class:'wt-u',pathLength:1,style:`stroke:${T};animation-duration:${all}ms;animation-delay:${o.since-Date.now()}ms`}):null,d]}
 if(k==='you')return[L('M2 10H76','wt-b',F),svk('rect',{x:86,y:1,width:4,height:18,rx:2,class:'wt-w'})];
 if(k==='agent')return[L('M2 10H88','wt-l',F),...[0,1].map(n=>svk('path',{d:'M-11 0c5 0 6-5 11-5s6 5 11 5c-5 0-6 5-11 5s-6-5-11-5Z',class:'wt-a n'+n,style:'fill:'+F})),svk('circle',{cx:88,cy:10,r:4,class:'wt-n',style:'fill:'+F})];
 return[L('M2 10H34','wt-b',F),svk('circle',{cx:40,cy:10,r:3.5,style:'fill:'+F}),L('M50 10H78','wt-g'),R('wt-r off',T)]};
const ago9=ms=>{const m=Math.floor((Date.now()-ms)/60000);return m<1?'':m<60?`${m} min`:`${Math.floor(m/60)} h`+(m%60?` ${m%60} min`:'')};
let clock9=0;K.wait=o=>{const k=o.kind||'work',g=svk('svg',{class:'wt9d k-'+k,width:96,height:20,viewBox:'0 0 96 20','aria-hidden':'true',/* (placed once: what goes on in it is never set back; only a line that fills takes what is new) */'data-own':o.of?null:'','data-part':[k,o.from||'',o.to||'',o.until||'',o.of?'of':''].join('|')},...wt9(k,o).filter(Boolean));
 /* (all of them breathe as one) */g.style.setProperty('--w9',`-${Math.round(performance.now()%2400)}ms`);const t0=o.since||Date.now();g.addEventListener('animationiteration',()=>{if(Date.now()-t0>LONG)g.classList.add('calm9')});
 const e=h('div',{cls:'wait9'+(o.cls?' '+o.cls:''),role:'status'},g,o.say?h('span',{},o.say):null,o.since?h('time',{'data-since':String(o.since)},ago9(o.since)):null);
 clock9||=setInterval(()=>{for(const t of document.querySelectorAll('.wait9 time[data-since]')){const s=ago9(+t.dataset.since);if(t.textContent!==s)t.textContent=s}},5000);return kit(o.key||'wait:'+k+(o.say||''),e)};
/* ---------- a press is being worked on ----------
   What a press asks of Huddle may take a moment, on a busy computer a long one. Never is there nothing to see: when no answer
   came within a tenth of a second, a dot runs along the foot of what was pressed until it did. It is laid over the page
   (nothing makes room for it), and it finds its control again by its key when the screen is drawn anew. */
let HAND=-1e9,LAST=null,open=0,line=null,since=0,tail=0;
const ctl='button,a,[role=switch],[role=radio],[role=slider],[role=checkbox],select,label';
const key=e=>e.dataset.k||e.dataset.kit||null;
const hand=e=>{const b=e.target.closest?.(ctl);HAND=performance.now();if(!b||b.closest('.quiet9'))return;/* a new press: the line goes with it */LAST={b,c:b.className,k:key(b),w:b.getAttribute('aria-label')||b.textContent,at:HAND,n:(LAST?.n||0)+1};};
for(const t of['click','change'])addEventListener(t,hand,true);addEventListener('keydown',()=>{HAND=performance.now()},true);
const find=()=>{const L=LAST;if(!L)return null;if(L.b.isConnected&&L.b.getClientRects().length)return L.b;const c=[...document.querySelectorAll(ctl)].filter(e=>e.getClientRects().length&&(L.k?key(e)===L.k:(e.getAttribute('aria-label')||e.textContent)===L.w)),n=c.find(e=>e.className===L.c)||c[0];/* (two controls may say the same: the one that looks as it did) */if(n)L.b=n;return n||null};
const off=()=>{open=0;line?.remove();line=null};
const draw=()=>{if(!line)return;const b=find();if(!b){line.hidden=true}else{line.hidden=false;const r=b.getBoundingClientRect(),ic=b.matches('.kb9'),w=Math.max(18,ic?22:Math.min(r.width-(b.matches('.k')?24:0),220)),x=ic?r.left+(r.width-w)/2:b.matches('.k')?r.left+(r.width-w)/2:r.left;line.style.width=w+'px';line.style.transform=`translate(${Math.round(x)}px,${Math.round(r.bottom+(ic?-5:2))}px)`}requestAnimationFrame(draw)};
/* `call` (api.js) tells each request and its end; those a press led to within a moment of it, or of the answer before, are its own */
K.sent=()=>{const now=performance.now(),mine=LAST&&(now-LAST.at<90||tail===LAST.n&&now-since<90);if(!mine)return null;const n=LAST.n;open++;tail=n;setTimeout(()=>{if(open>0&&LAST?.n===n&&!line){line=h('div',{id:'busy9','aria-hidden':'true'},h('i',{}));document.body.append(line);draw()}},100);
 return()=>{since=performance.now();open=Math.max(0,open-1);setTimeout(()=>{if(!open)off()},70)}};
}

/* ---------- the name of an icon ----------
   One label for the whole page, over everything, so that no panel cuts it off. It waits a moment, then follows at once
   from icon to icon. A screen reader has the name from aria-label: the label is for the eye. */
let tip=null,over=null,wait=0,warm=0,shut=null;/* shut: sent away with Escape or a press, until the pointer leaves it */
const place=()=>{if(!over?.isConnected){hush();return}const r=over.getBoundingClientRect(),w=tip.offsetWidth,H=tip.offsetHeight,W=document.documentElement.clientWidth,x=Math.max(8,Math.min(W-w-8,r.left+r.width/2-w/2)),below=r.bottom+H+10<innerHeight;tip.style.left=Math.round(x)+'px';tip.style.top=Math.round(below?r.bottom+5:r.top-H-5)+'px';tip.dataset.side=below?'b':'t'};
const show=()=>{if(!over?.isConnected||!over.dataset.tip)return;if(!tip){tip=h('div',{id:'tip9','aria-hidden':'true'});document.body.append(tip)}const ks=over.dataset.keys;tip.replaceChildren(over.dataset.tip,ks?h('kbd',{},ks):null);/* it goes along with the hand from one control to its neighbour; to one further off it does not fly */const t=tip.getBoundingClientRect(),r=over.getBoundingClientRect(),was=tip.classList.contains('on')&&Math.hypot(t.left+t.width/2-r.left-r.width/2,t.top-r.bottom)<110;tip.classList.toggle('jump',!was);place();void tip.offsetWidth;tip.classList.add('on')};
const hush=()=>{clearTimeout(wait);if(tip?.classList.contains('on'))warm=performance.now();tip?.classList.remove('on');over=null};
const near=e=>{const t=e.target.closest?.('[data-tip]');if(t===over)return;if(t&&t===shut)return;shut=null;if(!t){hush();return}const on=tip?.classList.contains('on')||performance.now()-warm<300;clearTimeout(wait);over=t;if(on)show();else wait=setTimeout(show,e.type==='focusin'?0:420)};
addEventListener('pointerover',e=>{if(e.pointerType!=='touch')near(e)});addEventListener('focusin',e=>{if(e.target.matches?.(':focus-visible'))near(e)});addEventListener('focusout',hush);
addEventListener('pointerdown',()=>{shut=over;hush()},true);addEventListener('scroll',hush,true);addEventListener('blur',hush);addEventListener('keydown',e=>{if(e.key==='Escape'){shut=over||shut;hush()}},true);

/* ---------- actions ---------- */
/* pressed: the icon makes its movement once more, whatever the pointer does */
const did=e=>{const b=e.currentTarget;delete b.dataset.did;void b.offsetWidth;b.dataset.did='';clearTimeout(DID.get(b));DID.set(b,setTimeout(()=>{delete b.dataset.did},700))},DID=new WeakMap;
const press=(b,f,o)=>x=>{x.onclick=o.off?null:e=>{did(e);f?.(e)}};
/* an icon everybody knows, alone: its name comes on hover and focus. o: key, keys (a shortcut to show), off, cls, more (opens something: 'true'/'false') */
K.ib=(icon,name,f,o={})=>{const b=h('button',{cls:'kb9'+(o.cls?' '+o.cls:''),'aria-label':name,'data-tip':o.tip||name,'data-keys':o.keys,'data-k':o.key||'ib:'+name,'aria-expanded':o.more,'aria-pressed':o.on==null?null:String(!!o.on),'aria-disabled':o.off?'true':null},K.icon(icon));return kit(o.key||'ib:'+name,b,press(b,f,o))};
/* an icon with its word: what is unusual, or cannot be undone */
K.act=(icon,word,f,o={})=>{const b=h('button',{cls:'ka9'+(o.cls?' '+o.cls:''),'aria-label':o.label,'data-k':o.key||'act:'+(o.label||word),'aria-expanded':o.more,'aria-disabled':o.off?'true':null},K.icon(icon),h('span',{},word));return kit(o.key||'act:'+(o.label||word),b,press(b,f,o))};
/* two to five of them in a row, the word under the icon: [icon, word, f, o] */
K.dock=(...L)=>h('div',{cls:'kd9'},L.filter(Boolean).map(x=>Array.isArray(x)?K.act(x[0],x[1],x[2],{...x[3],cls:'dk'}):x));
/* the round button that sends: filled once there is something to send */
K.go=(name,f,o={})=>{const b=h('button',{cls:'kg9'+(o.ready?' on':''),'aria-label':name,'data-tip':name,'data-keys':o.keys,'data-k':o.key||'go',disabled:!o.ready&&!o.live},K.icon(o.icon||'up'));return kit(o.key||'go',b,press(b,f,{}))};
/* a filled or an open button with its icon */
K.btn=(icon,word,f,o={})=>{const b=h('button',{cls:(o.open?'k o':'k')+' ki9','data-k':o.key||'btn:'+word,disabled:o.off},K.icon(icon,{size:19}),h('span',{},word));return kit(o.key||'btn:'+word,b,press(b,f,{}))};

/* ---------- how far: the band ----------
   A right is a band in the person's colour that reaches as far as it goes. o: key; who (a name, for the colour; none:
   ink); label; stops [[value, icon, what it says]]; at (index, -1: none); wait (index asked for in Huddle's window, -1 for
   none: the band has not moved yet; what would be given is an open outline, what would be taken
   away is pale, and the stop asked for breathes); set(value|null, index); fixed (only shows); none (said
   when nothing is given); undo (what the line says pressing the last filled stop does, if not "Press to take it back"). Pressing a stop asks for as far as that; pressing the last one that is filled takes it back.
   The line under it names where the band ends, and the stop one looks at. */
const LOOK=new Map;
K.band=o=>{const n=o.stops.length,at=o.at,last=n-1,look=LOOK.get(o.key),is=look!=null&&look<n?look:at;
 const said=look==null&&o.wait!=null&&o.wait!==at?'Waits for your yes in Huddle’s window':is<0?o.none||'Nothing':o.stops[is][2]+(look===at&&!o.fixed&&at>=0&&(at>0||o.empty)?'. '+(o.undo||'Press to take it back'):'');
 /* looked at: it shows how far it would reach (the words under it say the same) */const wt=o.wait!=null&&o.wait!==at?o.wait:!o.fixed&&is!==at&&is>=0?is:null,peek=wt!=null&&wt===is&&wt!==o.wait;
 const pos=i=>last?`calc((100% - 34px)*${+(i/last).toFixed(4)})`:'0px';
 const g=h('div',{cls:'kn9'+(o.who?'':' ink')+(o.fixed?' fixed':'')+(at<0?' none':'')+(wt==null?'':(peek?' peek':'')+(wt>at?' asks':' asks drops')),role:'group','aria-label':o.label,'data-n':n},
  h('div',{cls:'tr'},h('i',{cls:'hair'}),h('i',{cls:'asks'}),h('i',{cls:'band'}),...o.stops.map((s,i)=>h('button',{cls:(i<=at?'in':'')+(i===wt&&i!==at?' wt':''),'aria-label':(o.label?o.label+': ':'')+s[2],'aria-pressed':String(i<=at),'data-k':`${o.key}:${i}`,'aria-disabled':o.fixed||i===0&&at===0&&!o.empty?'true':null,'data-i':String(i)},K.icon(s[1])))),
  h('p',{cls:'sd','aria-hidden':'true'},said));
 if(o.who)g.style.setProperty('--kc',D.col(o.who));if(o.who)g.style.setProperty('--ko',D.col(o.who).replace('--p','--on-p'));
 const tr=g.firstChild;tr.style.setProperty('--to',pos(Math.max(0,at)));tr.style.setProperty('--ask',wt<0?'-34px':pos(wt??0));
 [...tr.querySelectorAll('button')].forEach((b,i)=>b.style.left=pos(i));
 const upd=(k,i)=>{if(LOOK.get(k)===i)return;i==null?LOOK.delete(k):LOOK.set(k,i);const e=document.querySelector(`[data-kit="${CSS.escape(k)}"]`);if(e){const m=K.band(o);take(e,m)}};
 const give=x=>[...x.querySelectorAll('button')].forEach((b,i)=>{const s=o.stops[i];b.onpointerenter=e=>{if(e.pointerType!=='touch')upd(o.key,i)};b.onpointerleave=()=>upd(o.key,null);b.onfocus=e=>{if(e.currentTarget.matches(':focus-visible'))upd(o.key,i)};b.onblur=()=>upd(o.key,null);
  b.onclick=e=>{if(o.fixed)return;did(e);LOOK.delete(o.key);if(i===at){if(i===0&&!o.empty)return;const to=i-1;o.set(to<0?null:o.stops[to][0],to)}else o.set(s[0],i)};
  b.onkeydown=e=>{const d=/^Arrow(Right|Up)$/.test(e.key)?1:/^Arrow(Left|Down)$/.test(e.key)?-1:0;if(!d)return;e.preventDefault();e.stopPropagation();const L=[...e.currentTarget.parentNode.querySelectorAll('button')];L[Math.max(0,Math.min(n-1,i+d))].focus()}});
 return kit(o.key,g,give)};

/* ---------- on or off: the switch ---------- one row: icon, a few words, the switch. o: key, icon, word, sub, on, set(bool), off (cannot be changed now), busy, wait (asked to be on, in Huddle's window), head (it is the heading of what follows) */
K.sw=o=>{const b=h('button',{cls:'kw9'+(o.head?' hd':'')+(o.on?' on':'')+(o.busy?' busy':'')+(o.wait?' wt':''),role:'switch','aria-checked':String(!!o.on),'data-k':o.key,'aria-disabled':o.off||o.busy?'true':null},o.icon?K.icon(o.icon):null,h('span',{cls:'w'},o.word,o.sub?h('small',{},o.sub):null),h('i',{cls:'t'},h('i',{})));
 return kit(o.key,b,x=>{x.onclick=e=>{if(o.off||o.busy)return;did(e);o.set(!o.on)}})};

/* ---------- one of a few: all in view, a mark that slides to the one chosen ---------- o: key, label, opts [[value, word, icon?]], at (value), wait (a value: asked for in Huddle's window), set(value) */
K.one=o=>{const g=h('div',{cls:'ko9',role:'radiogroup','aria-label':o.label},h('i',{cls:'mk','data-own':''}),...o.opts.map(([v,w,ic])=>h('button',{cls:v===o.wait?'wt':null,role:'radio','aria-checked':String(v===o.at),tabindex:v===o.at||!o.opts.some(x=>x[0]===o.at)?'0':'-1','data-k':`${o.key}:${v}`,'data-tip':w?null:ic,'aria-label':null},ic?K.icon(ic,{size:20}):null,w?h('span',{},w):null)));
 return kit(o.key,g,x=>{if(window.ResizeObserver&&!x.dataset.ro){x.dataset.ro='';new ResizeObserver(()=>marks()).observe(x)}const L=[...x.querySelectorAll('button')];L.forEach((b,i)=>{b.onclick=e=>{did(e);if(o.opts[i][0]!==o.at)o.set(o.opts[i][0])};b.onkeydown=e=>{const d=/^Arrow(Right|Down)$/.test(e.key)?1:/^Arrow(Left|Up)$/.test(e.key)?-1:0;if(!d)return;e.preventDefault();e.stopPropagation();const M=[...e.currentTarget.parentNode.querySelectorAll('button')],t=M[(i+d+M.length)%M.length];t.focus();t.click()}})})};
/* the mark stands under the chosen one: measured once it is on the page, again when its words or the room change */
const marks=()=>{for(const g of document.querySelectorAll('.ko9')){const b=g.querySelector('[aria-checked=true]'),m=g.querySelector('.mk');if(!b){m.style.opacity='0';continue}/* not laid out yet (drawn into a part that is not on the page or not shown): measured when it is, by the observer below */if(!b.offsetWidth)continue;const at=[b.offsetLeft,b.offsetTop,b.offsetWidth,b.offsetHeight].join();if(m.dataset.at===at)continue;if(!m.dataset.at){m.style.transition='none';requestAnimationFrame(()=>requestAnimationFrame(()=>{m.style.transition=''}))}m.dataset.at=at;m.style.opacity='';m.style.width=b.offsetWidth+'px';m.style.height=b.offsetHeight+'px';m.style.transform=`translate(${b.offsetLeft}px,${b.offsetTop}px)`}};

/* ---------- which people: each in their colour, filled when chosen ---------- o: key, label, people [names], on (Set), set(name, bool), say(name), fixed, wait (Set: asked for in Huddle's window) */
K.who=o=>h('div',{cls:'kp9',role:'group','aria-label':o.label},o.people.map(p=>{const on=o.on.has(p),b=h('button',{cls:(on?'on':'')+(o.wait?.has(p)?' wt':''),'aria-pressed':String(on),'data-k':`${o.key}:${p}`,'aria-disabled':o.fixed?'true':null},h('i',{}),h('span',{},o.say?o.say(p):p===C.me()?'You':p));b.style.setProperty('--kc',D.col(p));return kit(`${o.key}:${p}`,b,x=>{x.onclick=e=>{if(o.fixed)return;did(e);o.set(p,!on)}})}));

/* ---------- from when to when: a bar on the day ----------
   Noon to noon, so that a night is one piece. o: key, from, to ('22:00'; '' is none), set(from, to). The two ends are
   sliders: they are pulled, or moved with the arrows by a quarter of an hour (an hour with Shift). Said once it is let go. */
const mins=s=>{const m=/^(\d+):(\d+)$/.exec(s||'');return m?(+m[1]*60+ +m[2]+720)%1440:null},hm=v=>{v=(v+720)%1440;return String(Math.floor(v/60)).padStart(2,'0')+':'+String(v%60).padStart(2,'0')};
const PULL=new Map;
K.span=o=>{const p=PULL.get(o.key),a=p?p.a:mins(o.from),b=p?p.b:mins(o.to),none=a==null||b==null,A=none?600:a,B0=none?1200:b,B=B0===0?1440:B0;
 const end=(w,v,l)=>h('button',{cls:'e '+w,role:'slider','aria-label':l,'aria-valuemin':'0','aria-valuemax':'1440','aria-valuenow':String(v),'aria-valuetext':hm(v),'data-k':`${o.key}:${w}`},h('b',{},hm(v)));
 const g=h('div',{cls:'kq9'+(none?' none':'')+(p?' pull':''),role:'group','aria-label':o.label},h('i',{cls:'hair'}),h('i',{cls:'bar'}),end('a',A,(o.label||'')+' from'),end('b',B,(o.label||'')+' until'),h('span',{cls:'n l'},'12:00'),h('span',{cls:'n c'},'midnight'),h('span',{cls:'n r'},'12:00'));
 g.style.setProperty('--a',String(A/1440));g.style.setProperty('--b',String(B/1440));
 const redo=()=>{const e=document.querySelector(`[data-kit="${CSS.escape(o.key)}"]`);if(e)take(e,K.span(o))};
 const put=(w,v)=>{const q=PULL.get(o.key)||{a:A,b:B};if(w==='a')q.a=Math.max(0,Math.min(q.b-30,v));else q.b=Math.min(1440,Math.max(q.a+30,v));PULL.set(o.key,q);redo()};
 const done=()=>{const q=PULL.get(o.key);if(!q)return;Promise.resolve(o.set(hm(q.a),hm(q.b))).finally(()=>{if(PULL.get(o.key)===q){PULL.delete(o.key)}C.redraw()})};
 return kit(o.key,g,x=>{for(const w of['a','b']){const e=x.querySelector('.e.'+w);let t=0;
  e.onpointerdown=ev=>{if(ev.button)return;ev.preventDefault();const el=ev.currentTarget,r=el.parentNode.getBoundingClientRect();el.setPointerCapture(ev.pointerId);el.focus();const x0=ev.clientX,v0=w==='a'?A:B;
   const mv=m=>put(w,Math.round((v0+(m.clientX-x0)/r.width*1440)/15)*15),up=()=>{el.removeEventListener('pointermove',mv);el.removeEventListener('pointerup',up);el.removeEventListener('pointercancel',up);done()};
   el.addEventListener('pointermove',mv);el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up)};
  e.onkeydown=ev=>{const d=/^Arrow(Right|Up)$/.test(ev.key)?1:/^Arrow(Left|Down)$/.test(ev.key)?-1:0;if(!d)return;ev.preventDefault();ev.stopPropagation();const q=PULL.get(o.key)||{a:A,b:B};put(w,q[w]+d*(ev.shiftKey?60:15));clearTimeout(t);t=setTimeout(done,700)}}})};

/* ---------- words that came or went: they slide open and shut instead of jumping ---------- */
K.fold=(key,open,...k)=>{const e=h('div',{cls:'kf9'+(open?' open':''),inert:open?null:''},h('div',{},k));return kit(key,e)};

const settle=()=>{marks();if(over&&!over.isConnected)hush()};
new MutationObserver(()=>{if(!settle.q){settle.q=1;requestAnimationFrame(()=>{settle.q=0;settle()})}}).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-checked']});
addEventListener('resize',settle);document.fonts?.ready.then(settle);
}
