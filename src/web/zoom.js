'use strict';
/* The project day's clock: which part of the day it shows. By default the whole day so far, as before; a person may
   narrow it to the last fifteen minutes or the last hour, zoom with the wheel (a pinch, or Ctrl and the wheel, over the
   drawing; the wheel alone over the hours), move it by dragging the drawing or with the arrows on the hours, and come
   back to now. A window that ends at now follows now; one that ends in the past stays where it is, whatever arrives,
   so the drawing never runs off from what someone reads. The window is kept per project for the tab, so opening a
   session and coming back finds it as it was. Times are the day's minutes, as page.js counts them (since its
   midnight, the evening before below zero). page.js asks: view (the window), rows (which rows stand in it), axis (the
   words and the hands on the hours), fade (the soft edge where strands run on out of it), hit (a target a short
   session can be pressed by), outside (the line naming the sessions outside it). */
{
const MIN=60000,LEAST=5,EDGE=26;
const Z={};HUD.zoom=Z;
const ST=new Map();try{for(const[k,v]of JSON.parse(sessionStorage.getItem('huddle.zoom')||'[]'))ST.set(k,v)}catch(e){}
const keep=()=>{try{sessionStorage.setItem('huddle.zoom',JSON.stringify([...ST]))}catch(e){}};
const RANGES=[['Last 15 minutes',15],['Last hour',60],['Today',0]];
let G=null,held=null,anim=null;
const C=()=>HUD.core,still=()=>!!C().still?.matches;
const st=p=>ST.get(p)||{mode:'day'};
/* the window [a, b] for the day [d0, d1] (d1 is now), in minutes; `since` is the day's midnight in ms */
function win(s,d0,d1,since){let a,b;if(s.mode==='last'){b=d1;a=d1-s.span}else if(s.mode==='pin'){a=(s.a-since)/MIN;b=(s.b-since)/MIN}else{a=d0;b=d1}
 const full=Math.max(LEAST,d1-d0),span=Math.min(full,Math.max(LEAST,b-a));if(span>=full-1e-3)return[d0,d1];if(b>d1)b=d1;a=b-span;if(a<d0){a=d0;b=a+span}return[a,b]}
Z.view=(p,d0,d1,since)=>{const w=anim&&anim.p===p?anim.at():win(st(p),d0,d1,since);return w};
Z.on=p=>st(p).mode!=='day';
Z.cutL=()=>!!G&&G.v0>G.d0+1e-3;
/* a new window, from minutes: one that reaches now follows it; the whole day is the day */
function put(a,b,o={}){if(!G)return;const{p,d0,d1,since}=G,full=d1-d0,span=Math.min(full,Math.max(LEAST,b-a));if(b>d1-.05*span||b>=d1){b=d1;a=b-span}if(a<d0){a=d0;b=a+span}
 const s=span>=full-1e-3?{mode:'day'}:b>=d1-1e-3?{mode:'last',span}:{mode:'pin',a:since+a*MIN,b:since+b*MIN};
 if(o.soft&&!still()){const[a0,b0]=[G.v0,G.v1],t0=performance.now(),dur=320,ease=u=>1-(1-u)**3;
  anim={p,at:()=>{const u=Math.min(1,(performance.now()-t0)/dur),e=ease(u),[a1,b1]=win(s,G.d0,G.d1,G.since);return[a0+(a1-a0)*e,b0+(b1-b0)*e]}};
  const step=()=>{if(!anim)return;if(performance.now()-t0>=dur){anim=null;C().redraw();return}C().redraw();requestAnimationFrame(step)};requestAnimationFrame(step)}
 else anim=null;
 ST.set(p,s);keep();C().redraw();if(o.say)C().say(o.say)}
const span=()=>G.v1-G.v0;
const mAt=x=>G.v0+(x-G.x0)/G.w*span();
function zoom(f,x){const m=x==null?G.v0+span()*.5:mAt(x),s=Math.min(G.d1-G.d0,Math.max(LEAST,span()*f)),a=m-(m-G.v0)*s/span();put(a,a+s)}
function pan(dm){put(G.v0+dm,G.v1+dm)}
const tm=m=>C().hm(G.since+m*MIN);
const said=()=>`The day from ${tm(G.v0)} to ${G.v1>=G.d1-1e-3?'now':tm(G.v1)}.`;
/* which rows stand in the window: one that touches it, or waits for this person; while a hand moves the window the rows
   stay as they were (nothing jumps under it), and they are counted again when it lets go */
Z.rows=(p,L,span9,waits)=>{if(!G||G.p!==p||!Z.on(p)&&!anim){held=null;return{L,out:[]}}const a=G.v0,b=G.v1;
 if(held&&held.p===p)return{L:L.filter(s=>held.ids.has(s.id)),out:L.filter(s=>!held.ids.has(s.id))};
 const inn=s=>{const[x,y]=span9(s);return waits(s)||y>=a&&x<=b};return{L:L.filter(inn),out:L.filter(s=>!inn(s))}};
/* page.js tells the geometry of the clock it has just drawn: the day [d0, d1], the window, X's left (x0) and width (w) */
Z.geo=g=>{if(G&&G.p!==g.p){held=null;anim=null}G=g};
/* where strands run on past an edge of the window they fade out over EDGE px, never cut square (THEME 1); one mask for
   every drawing in #cv, in #cv's own px */
Z.fade=(cv,els)=>{if(!G)return;const cutL=G.v0>G.d0+1e-3,cutR=G.v1<G.d1-1e-3,L=G.x0,R=G.x0+G.w;let m=document.getElementById('zfade');
 if(!cutL&&!cutR){return}
 if(!m){m=C().sv('svg',{id:'zfade',width:0,height:0,'aria-hidden':'true',style:'position:absolute;width:0;height:0'});const sv=C().sv,box={x:-4000,y:-4000,width:12000,height:200000},d=sv('defs',{}),k=sv('mask',{id:'zfm',maskUnits:'userSpaceOnUse',...box});k.append(sv('rect',{...box,fill:'url(#zfg)'}));d.append(sv('linearGradient',{id:'zfg',gradientUnits:'userSpaceOnUse'}),k);m.append(d);document.body.append(m)}
 const g=m.querySelector('#zfg'),x1=L-EDGE*.35,x2=R+EDGE*.35;g.setAttribute('x1',x1);g.setAttribute('x2',x2);const at=x=>((x-x1)/(x2-x1)).toFixed(4);
 g.replaceChildren(...[[0,cutL?0:1],[at(L+(cutL?EDGE:0)),1],[at(R-(cutR?EDGE:0)),1],[1,cutR?0:1]].map(([o,a])=>C().sv('stop',{offset:o,'stop-color':'#fff','stop-opacity':a})));
 for(const s of els){if(!s||s.querySelector(':scope>g.zf9'))continue;const w=C().sv('g',{class:'zf9',mask:'url(#zfm)'});w.append(...s.childNodes);s.append(w)}};
/* a session's target: its true span, at least 28 px wide (centred on it), never beyond the window */
Z.hit=(ov,xa,xb)=>{const L=G?G.x0-4:-1e9,R=G?G.x0+G.w+4:1e9;let a=Math.max(L,xa),b=Math.min(R,xb);if(b<a){ov.hidden=true;return}const need=28;if(b-a<need){const c=(a+b)/2;a=Math.max(L,c-need/2);b=Math.min(R,a+need);a=Math.min(a,b-need)}ov.style.left=a+'px';ov.style.width=b-a+'px'};
/* the words on the clock: which part of the day, and the way back to now when the window stands in the past; the hours
   themselves are the handle: the wheel zooms there, the keys move and zoom when they have the focus */
Z.axis=(cv,o)=>{if(!G)return;const{h}=C(),cur=st(G.p),past=cur.mode==='pin'&&G.v1<G.d1-1e-3;
 /* which part of the day: one of a few, all in view (docs/look.md); none is marked while the window stands elsewhere */
 const R=RANGES.filter(([,m])=>!m||G.d1-G.d0>m+.5),at=cur.mode==='day'?0:cur.mode==='last'?(R.find(([,m])=>m&&Math.abs(cur.span-m)<.01)?.[1]??null):null,K=HUD.kit;
 const words=h('div',{cls:'zr9'+(o.above?' up':'')},past?K.act('back','Back to now',()=>put(G.v1-span()<G.d0?G.d0:G.d1-span(),G.d1,{soft:1,say:'Back to now.'}),{key:'zr9:now:'+(G.p||''),cls:'zr9now'}):null,
  (g=>{for(const b of g.querySelectorAll('button'))b.classList.add('zr9b');return g})(K.one({key:'zr9:'+(G.p||''),label:'Time shown',opts:R.map(([t,m])=>[m,t]),at,set:m=>{const t=R.find(x=>x[1]===m)?.[0]||'';if(!m)put(G.d0,G.d1,{soft:1,say:'The whole day.'});else put(G.d1-m,G.d1,{soft:1,say:`The ${t.toLowerCase()}.`})}})));
 words.style.left=o.left+'px';words.style.top=(o.above?-30:0)+'px';if(o.width)words.style.width=o.width+'px';cv.append(words);
 /* the hours: a strip over the labels that takes the wheel, the keys and the drag; what it says is the window */
 const hand=h('div',{cls:'zh9',tabindex:'0',role:'group','aria-label':`${said()} Plus and minus zoom, the arrows move it, End comes back to now.`});hand.style.left='0';hand.style.width=G.x0+G.w+'px';cv.append(hand);
 hand.onkeydown=e=>{if(e.metaKey||e.ctrlKey||e.altKey)return;const k=e.key,s=span();let did=1;if(k==='+'||k==='=')zoom(1/1.6);else if(k==='-'||k==='_')zoom(1.6);else if(k==='ArrowLeft')pan(-s/4);else if(k==='ArrowRight')pan(s/4);else if(k==='End'||k==='n'||k==='N')put(G.d1-s,G.d1,{soft:1});else if(k==='Home')put(G.d0,G.d0+s,{soft:1});else if(k==='0')put(G.d0,G.d1,{soft:1});else did=0;
  if(did){e.preventDefault();e.stopPropagation();requestAnimationFrame(()=>requestAnimationFrame(()=>{const n=document.querySelector('#cv .zh9');if(n){n.focus({preventScroll:true});n.setAttribute('aria-label',`${said()} Plus and minus zoom, the arrows move it, End comes back to now.`)}}))}};
 if(past){const nw=cv.querySelector(':scope>.nw');if(nw)nw.hidden=true;const e9=h('i',{cls:'nw zend9'+(o.sm?' sm':''),'aria-hidden':'true'},h('b',{},tm(G.v1)));e9.style.left=G.x0+G.w+'px';e9.style.top='0';cv.append(e9)}
 cv.classList.toggle('zoomed',Z.on(G.p))};
/* a strand's moments of work, as many as the window shown holds (96 across it, as the day's own buckets), each where its
   work was and never outside the session's true span: from Huddle's count per minute where it sends one, else from
   the day's buckets */
Z.marks=(s,end)=>{const fine=s.minutes?.length>0,b=fine?MIN:s.bucket_ms||MIN,src=fine?s.minutes:s.activity||[],w=G?Math.max(b,(G.v1-G.v0)*MIN/96):b,k=Math.max(1,Math.round(w/b)),e=Math.max(s.start,end||Date.now()),g=new Map;
 for(const[i,c]of src){const j=Math.floor(i/k);g.set(j,(g.get(j)||0)+c)}
 return[...g].map(([j,c])=>({t:Math.max(s.start,Math.min(e,s.start+(j*k+k/2)*b)),w:c}))};
/* the room a row's words need beside its strand (issue 28): the name on one line, what it does on at most two, the line
   of where and whose on one; measured in the page's own type. Words that need more than the room left of the strand
   stand above it, where the drawing's width is theirs */
const RUL=document.createElement('canvas').getContext('2d');
const wd=(t,f)=>{RUL.font=f;return RUL.measureText(String(t||'')).width};
Z.need=(name,line,meta)=>Math.ceil(Math.max(wd(name,'600 21px Host'),Math.min(560,wd(line,'15px Host')/2+28),wd(meta,'13px Host'))+6);
/* gestures over the day, set once on #proj: the wheel with Ctrl (and a trackpad's pinch, which Chromium sends so) zooms at
   the pointer, sideways wheel moves; over the hours the plain wheel zooms; a drag on the drawing moves it */
let wired=false,endT=0;
const hold=()=>{if(!G)return;const ids=new Set([...document.querySelectorAll('#cv>section.sess')].map(e=>e.dataset.s));held={p:G.p,ids}},
 letGo=()=>{clearTimeout(endT);endT=setTimeout(()=>{if(held){held=null;C().redraw()}},420)};
Z.wire=root=>{if(wired||!root)return;wired=true;
 root.addEventListener('wheel',e=>{const cv=document.getElementById('cv');if(!G||!cv||!cv.contains(e.target))return;const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;if(x<0||x>G.x0+G.w+8)return;
  const onHours=y<30,dx=e.deltaX||(e.shiftKey?e.deltaY:0),k=e.deltaMode===1?16:e.deltaMode===2?400:1;
  if(e.ctrlKey||e.metaKey||onHours&&!e.shiftKey&&Math.abs(e.deltaY)>Math.abs(e.deltaX)){e.preventDefault();if(!held)hold();zoom(Math.exp(Math.max(-80,Math.min(80,e.deltaY*k))*.006),x);letGo();return}
  if(Math.abs(dx)>Math.abs(e.shiftKey?0:e.deltaY)){e.preventDefault();if(!held)hold();pan(dx*k/G.w*span());letGo()}},{passive:false});
 let drag=null;const pts=new Map;
 root.addEventListener('pointerdown',e=>{const cv=document.getElementById('cv');if(!G||!cv||!cv.contains(e.target)||e.button!==0)return;if(e.target.closest('.lb,.en,.zr9,input,textarea,a,.lnk,.k,.tm-fl'))return;const r=cv.getBoundingClientRect(),x=e.clientX-r.left;if(x<G.x0-8||x>G.x0+G.w+8)return;
  pts.set(e.pointerId,e.clientX);drag={x:e.clientX,v0:G.v0,v1:G.v1,on:false,id:e.pointerId,two:pts.size>1?{d:Math.abs([...pts.values()][0]-[...pts.values()][1]),s:span(),m:mAt(([...pts.values()][0]+[...pts.values()][1])/2-r.left)}:null}});
 root.addEventListener('pointermove',e=>{if(!drag||!G)return;if(pts.has(e.pointerId))pts.set(e.pointerId,e.clientX);
  if(drag.two&&pts.size>1){const v=[...pts.values()],d=Math.max(20,Math.abs(v[0]-v[1])),s=Math.min(G.d1-G.d0,Math.max(LEAST,drag.two.s*drag.two.d/d)),r=document.getElementById('cv').getBoundingClientRect(),cx=(v[0]+v[1])/2-r.left,a=drag.two.m-(cx-G.x0)/G.w*s;if(!held)hold();drag.on=true;put(a,a+s);return}
  if(e.pointerId!==drag.id)return;const dx=e.clientX-drag.x;if(!drag.on&&Math.abs(dx)<5)return;if(!drag.on){drag.on=true;hold();try{e.target.setPointerCapture?.(e.pointerId)}catch(x){}document.documentElement.classList.add('zdrag9')}
  const dm=-dx/G.w*(drag.v1-drag.v0);put(drag.v0+dm,drag.v1+dm)});
 const up=e=>{pts.delete(e.pointerId);if(!drag)return;const was=drag.on;if(e.pointerId===drag.id||!pts.size){drag=null;document.documentElement.classList.remove('zdrag9');if(was){/* the press that ended a drag opens nothing */const stop=c=>{c.stopPropagation();c.preventDefault()};addEventListener('click',stop,{capture:true,once:true});setTimeout(()=>removeEventListener('click',stop,{capture:true}),0);letGo()}}};
 root.addEventListener('pointerup',up);root.addEventListener('pointercancel',up)};
/* the sessions outside the window, named once under the drawing; each brings the window to it */
Z.outside=(out,lab,span9,pad)=>{if(!out.length||!G)return null;const{h}=C(),first=out.slice(0,3),more=out.length-first.length;
 const show=s=>{const[a,b]=span9(s),m=Math.max(1,(b-a)*.12);put(a-m,Math.max(b+m,a+LEAST),{soft:1,say:`${lab(s)}, from ${tm(a)}${b>=G.d1-1e-3?' until now':' to '+tm(b)}.`})};
 const p=h('p',{cls:'as zout9'},`${out.length===1?'One session':out.length+' sessions'} today ${out.every(s=>span9(s)[1]<G.v0)?'before':out.every(s=>span9(s)[0]>G.v1)?'after':'outside'} this time: `,first.map((s,i)=>[i?(i===first.length-1&&!more?' and ':', '):'',h('button',{cls:'lnk',on:()=>show(s)},lab(s))]),more?[` and ${more} more. `,h('button',{cls:'lnk',on:()=>put(G.d0,G.d1,{soft:1,say:'The whole day.'})},'Show the whole day')]:'.');p.style.margin=`10px ${pad}px 18px`;return p};
}
