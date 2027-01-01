'use strict';
/* THE GUIDE: five steps over the real screens, the first time a person sees them (docs/page.md, "The guide").
   - A step is a small card with a thin line to the real thing it is about, ending in an open ring (as point.js points at
     a turn). It is laid over the page and takes no room in it: nothing under it moves when it comes, goes or steps on.
   - The steps belong to their screens: Team, a project's day, a session, working together, what waits. The first is the
     one of the screen the person is on. Where they go by themselves the guide follows; on a screen it has nothing to say
     about, or while a panel is open, it is away and comes back.
   - Next goes on, and so does doing what the step is about. Escape or "Leave the guide" ends it. The keyboard is never
     taken: Next and Leave come right after the header, and a screen reader hears each step once.
   - Nothing there yet (no session, nobody else): the step draws what will stand there and points at the action that
     makes it appear.
   - It comes by itself once on a computer: Huddle keeps that (`guide_seen` in config.toml). A page opened for something
     (a notification, an invitation) goes there first. "Show the guide" on This computer, and in Find, brings it back. */
{
const C=HUD.core,D=HUD.draw,K=HUD.kit,{h,sv}=C,$=q=>document.querySelector(q);
const MS=280,TOP=12,GAP=9,R=4.2,edge=()=>innerWidth<900?16:28;
const G={on:false};HUD.guide=G;

/* ---------- where the page is ---------- */
const place=()=>{const p=HUD.nav.where();return p||(HUD.nav.shown()?'session':'project')};
const level=()=>HUD.pointCtx?.here().level||'';
const seen=e=>{if(!e||e.checkVisibility&&!e.checkVisibility({visibilityProperty:true}))return false;const r=e.getBoundingClientRect();return r.width>0&&r.height>0};
const first=(...q)=>{for(const x of q)for(const e of document.querySelectorAll(x))if(seen(e))return e;return null};
const word=(root,t)=>[...document.querySelectorAll(root+' button')].find(e=>e.textContent.trim()===t&&seen(e))||null;
const zoom=z=>first(`#zoom [data-z=${z}]`);
const alone=()=>!(HUD.state?.team?.others>0);
/* a session this person can open whole: their own, or a live one they are in. The newest that runs, else the newest */
const mineOpen=()=>{const L=(C.view()?.sessions||[]).filter(s=>s.mine||s.role==='guest');return L.filter(s=>!s.end).at(-1)||L.at(-1)||null};
const inDay=()=>{const own=new Set((C.view()?.sessions||[]).filter(s=>s.mine||s.role==='guest').map(s=>s.id)),L=[...document.querySelectorAll('#proj section.sess[data-s]')].filter(e=>own.has(e.dataset.s)&&seen(e.querySelector('.nm9')));return L.at(-1)?.querySelector('.nm9')||null};

/* ---------- the steps ----------
   on: the screens it stands on; at(): what it points at, what it says and, where nothing is there yet, what will be
   ({e, t, draw}); go(): the way to it; door: the header's way to it, pointed at when the person has done the step before */
const STEPS=[
 {id:'team',name:'Your team',on:['team'],go:()=>HUD.nav.place('team'),door:()=>[zoom('team'),'Click Team to see who’s on it.'],
  at(){if(alone()){const e=word('#team','Invite someone')||first('[data-kit="tm:invite"]');return e&&{e,t:'Each teammate gets a row showing their sessions across the day. Invite your first teammate here.',draw:'team'}}
   const n=[...document.querySelectorAll('#team [data-k^="nm:"]')].filter(seen),e=n.find(x=>x.dataset.k!=='nm:'+C.me())||n[0];
   return e&&{e,t:'Each row is a teammate, with their sessions across the day. Click a name to message them or manage their permissions.'}}},
 {id:'day',name:'Project timeline',on:['project'],go:()=>HUD.nav.project(),door:()=>[zoom('project'),'Click Project to view its timeline.'],
  at(){const s=inDay()||first('#proj section.sess .nm9');if(s)return{e:s,t:'Each line is a session. Claude Code, Codex, and Antigravity appear automatically when they run in this project’s repositories.'};
   const m=word('#proj','New project')||word('#proj','Make a project');if(m)return{e:m,t:'A project groups one or more repositories. Agent sessions in those repos show up here automatically.',draw:'day'};
   const n=word('#proj','Start a session');return n&&{e:n,t:'Nothing has run here today. Claude Code, Codex, and Antigravity sessions appear automatically when they work in this project—or start one here.',draw:'day'}}},
 {id:'session',name:'Inside a session',on:['session','project'],go(){const s=mineOpen();if(s)HUD.nav.session(s.id);else if(place()!=='project')HUD.nav.project()},
  at(){if(place()==='session'){const L=[...document.querySelectorAll('#map .ask')].filter(seen),e=L.at(-1)||first('#braid');return level()==='session'&&e&&{e,words:true,t:'From left to right, each segment is a turn. Click one to see the prompt, what the agent did, and which files changed.'+(first('#dock #msg')?' Send follow-ups in the input below.':'')}}
   const s=inDay();if(s)return{e:s,t:'Click one of your sessions to open it—turns, changed files, and agent output.'};
   const e=word('#proj','Start a session')||word('#proj','New session')||word('#proj','New project')||word('#proj','Make a project');
   return e&&{e,t:'Open a session to inspect every turn: the prompt, agent actions, and changed files, with a prompt box underneath.',draw:'session'}}},
 {id:'together',name:'Working together',on:['session','team'],go(){const at=place(),s=at==='session'||alone()?null:mineOpen();if(s)HUD.nav.session(s.id);/* (nobody here to ask into it: told on Team) */else if(at!=='team'&&(at!=='session'||!this.at()))HUD.nav.place('team')},
  door(){return place()==='session'?[zoom('session'),'Click Session to zoom back out to the full session.']:null},
  at(){const p=place();if(p==='session'){if(level()!=='session')return null;
    const g=first('[data-kit="wh:Ask to drive"]');if(g)return{e:g,t:'You’re watching this session live. Suggest a prompt below, or ask to drive so your messages go straight to the agent.'};
    const n=[...document.querySelectorAll('#next button.k,#todo button.k')].find(e=>seen(e)&&/^(Follow(?: it)?|Join|Ask to join)$/.test(e.textContent.trim()));
    if(n)return{e:n,t:'This is a teammate’s session. Join or ask to join here to watch live, suggest prompts, and drive when they hand you the wheel.'};
    const a=first('#todo [data-kit^="room:ask:"]','#todo [data-kit="iv-more"]');
    if(a)return{e:a,t:'Invite a teammate in to watch this session live. They can suggest prompts and drive when you let them.'};
    /* the side is put away: it holds who is in the session */
    const b=first('#side9b[aria-expanded=false]');return b&&{e:b,t:'The sidebar shows who’s in this session. Invited teammates watch live, suggest prompts, and drive when you let them.'}}
   const e=first('#team [data-kit="tm:rights"]');return e&&{e,t:'Teammates you invite into a session can watch live and drive when you let them. Manage permissions here.',draw:'together'}}},
 {id:'waits',name:'Waiting for you',on:['team','project','session'],go(){},
  at(){const w=first('#waits:not([hidden]) .k')||first('.tm-waits .k','.tm-waits'),end=' Reopen this guide anytime from This machine, under Network, storage & leaving.';
   if(w)return{e:w,t:'Approvals, requests, and messages for you show up here on every screen so you can handle them in place.'+end};
   return{ghost:true,e:zoom('team'),t:`Nothing is waiting right now. Approvals, requests, and messages appear ${ghostBox()?'here':'at the top'} on every screen.`+end}}}];
const by=id=>STEPS.find(s=>s.id===id);

/* ---------- what will stand there: a small drawing, in the page's own strands ---------- */
const TALL={team:48,day:36,session:42,together:60},DRAW={
 team(s){s.append(D.fibre('M2 12H150','var(--bar)',7),D.fibre('M60 38H200','var(--bar)',7));words(s,[[160,17,'You'],[210,43,'A teammate']])},
 day(s){s.append(D.fibre('M2 26H284','var(--life)',1.5),D.fibre('M46 26H176','var(--bar)',9));words(s,[[186,20,'A session']])},
 session(s){s.append(D.fibre('M2 34H284','var(--bar)',9));for(const x of[70,150,222])s.append(sv('path',{d:`M${x} 28.5V39.5`,style:'stroke:var(--bg);stroke-width:3'}));words(s,[[2,18,'Turn 1'],[76,18,'Turn 2'],[156,18,'Turn 3']])},
 together(s){s.append(D.fibre('M2 34H284','var(--bar)',9),D.fibre('M40 6C110 6 110 25 170 25H284','var(--mid)',5));words(s,[[2,11,'They'],[2,56,'Your session']])}};
const words=(s,L)=>{for(const[x,y,t]of L){const e=sv('text',{x,y});e.textContent=t;s.append(e)}};
const drawing=k=>{const s=sv('svg',{class:'gd9d',viewBox:`0 0 284 ${TALL[k]}`,width:284,height:TALL[k],'aria-hidden':'true'});DRAW[k](s);return s};

/* ---------- the card, the line and the ring: made once, and kept while the guide runs ---------- */
let el=null,cur=null,done=null,order=[],shown=null,away=true,acted=false,box=null,aim=null,from=null,t0=0,raf=0,last='',busyTill=0;
function make(){
 const line=sv('path',{class:'gd9l'}),ring=sv('circle',{class:'gd9r',r:R}),ghost=sv('rect',{class:'gd9g',rx:17}),svg=sv('svg',{class:'gd9s','aria-hidden':'true'});svg.append(ghost,line,ring);
 const name=h('b',{}),text=h('p',{cls:'gd9t'}),pic=h('div',{cls:'gd9p'}),steps=sv('svg',{class:'gd9n',width:78,height:10,'aria-hidden':'true'});
 const next=h('button',{cls:'k s','data-k':'guide:next',on:()=>step()},'Next'),leave=K.act('x','Close guide',()=>end(),{key:'guide:leave'});
 const body=h('div',{cls:'gd9b'},h('p',{cls:'gd9h'},name,steps),pic,text),card=h('section',{cls:'gd9c',role:'region','aria-label':'Guide'},body,h('div',{cls:'gd9f'},next,leave)),tell=h('div',{cls:'sr',role:'status'});
 const root=h('div',{id:'guide9',cls:'off'});root.append(svg,card,tell);$('header').after(root);
 el={root,svg,line,ring,ghost,card,name,text,pic,steps,next,leave,body,tell};
 for(let i=0;i<5;i++)steps.append(sv('path',{d:`M${2+i*16} 5h10`}));
 card.addEventListener('focusin',()=>track(0))}

/* ---------- where the card stands ----------
   Near what it points at, never over it, and over as few words and controls as there are places for. Measured when a
   step comes and when the page under it has changed; otherwise the card keeps its place and only the line follows. */
const cut=(a,b)=>Math.max(0,Math.min(a.r,b.r)-Math.max(a.l,b.l))*Math.max(0,Math.min(a.b,b.b)-Math.max(a.t,b.t));
const rect=(r,m=0)=>({l:r.left-m,t:r.top-m,r:r.right+m,b:r.bottom+m});
function things(){const W=innerWidth,H=innerHeight,out=[],inView=r=>r.width>0&&r.height>0&&r.right>0&&r.bottom>0&&r.left<W&&r.top<H;
 const sc=$('#scroll').getBoundingClientRect(),clip=(r,e)=>e.closest('#scroll')?{l:r.left,r:r.right,t:Math.max(r.top,sc.top),b:Math.min(r.bottom,sc.bottom)}:rect(r);
 for(const e of document.querySelectorAll('button,a,input,textarea,select,[tabindex="0"],[role=switch]')){if(el.root.contains(e)||!seen(e)||e.matches('.shape')/* (as wide as its turn, and empty but for its marks: they are counted) */)continue;const r=e.getBoundingClientRect();if(inView(r)&&r.width*r.height<W*H/4)out.push({...clip(r,e),w:e===document.activeElement?60:/^(TEXTAREA|INPUT)$/.test(e.tagName)?14:8})}
 const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),g=document.createRange();let n=0;
 for(let t;(t=w.nextNode())&&n<1600;){if(!t.data.trim())continue;const p=t.parentElement;if(!p||el.root.contains(p)||p.closest('script,.sr,button'))continue;if(!inView(p.getBoundingClientRect())||!seen(p))continue;g.selectNodeContents(t);for(const r of g.getClientRects())if(inView(r)){n++;out.push({...clip(r,p),w:3})}}
 for(const e of document.querySelectorAll('#scroll svg:not(.ic9) :is(path,rect,circle)')){if(n++>2600)break;const r=e.getBoundingClientRect();if(!inView(r)||!seen(e))continue;/* a strand is what the screen is about: card and line keep off it where they can (a line right through the words is worse) */if(r.width>120&&r.height>=8&&r.height<40)out.push({...clip(r,e),w:2.8,line:1});else if(e.closest('.shape'))out.push({...clip(r,e),w:4});else if(r.width<W*.6&&r.height<H*.4)out.push({...clip(r,e),w:.6})}
 return out}
/* the four places of the ring beside the thing, for a card at `b`. `bad`: what a place there would lie on */
const OUT={l:[-1,0],r:[1,0],t:[0,-1],b:[0,1]},mid=(a,z,x)=>z-a<18?(a+z)/2:Math.max(a+8,Math.min(z-8,x));
function spots(a,b){const cx=(b.l+b.r)/2;return[{x:a.l-GAP,y:(a.t+a.b)/2,s:'l'},{x:a.r+GAP,y:(a.t+a.b)/2,s:'r'},{x:mid(a.l,a.r,cx),y:a.t-GAP,s:'t'},{x:mid(a.l,a.r,cx),y:a.b+GAP,s:'b'}]}
/* the line: out of the card's nearest edge straight, into the ring from the side it is on. [x, y] of its four points */
function curve(b,p){const ex=Math.max(b.l+18,Math.min(b.r-18,p.x)),ey=Math.max(b.t+18,Math.min(b.b-18,p.y)),dx=p.x-ex,dy=p.y-ey,gx=p.x<b.l?b.l-p.x:p.x>b.r?p.x-b.r:0,gy=p.y<b.t?b.t-p.y:p.y>b.b?p.y-b.b:0,flat=gx>=gy,q=OUT[p.s];
 const sx=flat?(dx<0?b.l:b.r):ex,sy=flat?ey:(dy<0?b.t:b.b),x=p.x+q[0]*R,y=p.y+q[1]*R,n=Math.hypot(x-sx,y-sy),fx=Math.abs(x-sx)*.5,fy=Math.abs(y-sy)*.5,g=Math.max(Math.min(12,n*.5),q[0]?fx:fy);
 return{n,pts:[[sx,sy],[sx+(flat?Math.sign(dx)*fx:0),sy+(flat?0:Math.sign(dy)*fy)],[x+q[0]*g,y+q[1]*g],[x,y]]}}
const on9=([a,b,c,d],u)=>{const v=1-u,f=i=>v*v*v*a[i]+3*v*v*u*b[i]+3*v*u*u*c[i]+u*u*u*d[i];return[f(0),f(1)]};
function choose(a,w,hgt,keep){const T=things(),L=T.filter(t=>t.w>=3||t.r-t.l>40&&t.b-t.t<40),W=innerWidth,H=innerHeight,E=edge(),m=GAP+R*2+4,A={l:a.l-m,t:a.t-m,r:a.r+m,b:a.b+m};
 const bad=p=>{let c=p.x<R+2||p.x>W-R-2||p.y<R+2||p.y>H-R-2?1e6:0;const o={l:p.x-R-1,r:p.x+R+1,t:p.y-R-1,b:p.y+R+1};for(const t of L)if(cut(o,t)>0)c+=t.w>=3?16000:1500;return c};
 const cost=(x,y,near)=>{const b={l:x,t:y,r:x+w,b:y+hgt},o=cut(b,A);if(o>0)return{c:1e9+o};const f={l:x-8,t:y-8,r:b.r+8,b:b.b+8};let c=0;for(const t of T){const o=cut(f,t);/* (a word half under the card looks worse than its area says) */if(o>0)c+=o*t.w+(t.w>=3?1800:0)}if(near&&c>near)return{c};
  let best=null;for(const p of spots(a,b)){const q=OUT[p.s];/* a side that looks away from the card: the line would come round the thing */const ex=Math.max(b.l,Math.min(b.r,p.x))-p.x,ey=Math.max(b.t,Math.min(b.b,p.y))-p.y;if(ex*q[0]+ey*q[1]<=0)continue;
   const v=curve(b,p),d=Math.hypot(ex,ey);let k=bad(p)+d*14+Math.max(0,d-240)*150+Math.max(0,30-d)*90,N=Math.min(24,Math.max(8,Math.ceil(v.n/14)));let over=false;for(let i=1;i<N;i++){const[X,Y]=on9(v.pts,i/N);for(const t of L)if(X>t.l-3&&X<t.r+3&&Y>t.t-1&&Y<t.b+1){k+=t.w>=3||t.line?9000:1500;if(t.w>=3)over=true}}
   if(!best||k<best.k)best={k,s:p.s,over}}
  return best?{c:c+best.k,s:best.s,over:best.over}:{c:1e8}};
 let best=null;const X1=Math.max(E,W-w-E),Y1=Math.max(TOP,H-hgt-TOP);
 const tryAt=(x,y)=>{x=Math.max(E,Math.min(X1,x));y=Math.max(TOP,Math.min(Y1,y));const c=cost(x,y,best?.c);if(!best||c.c<best.c)best={x,y,...c}};
 for(let y=TOP;y<=Y1+23;y+=24)for(let x=E;x<=X1+23;x+=24)tryAt(x,y);
 const b0=best;for(const dx of[-12,-6,0,6,12])for(const dy of[-12,-6,0,6,12])tryAt(b0.x+dx,b0.y+dy);
 if(keep&&keep.x<=X1&&keep.y<=Y1){const c=cost(keep.x,keep.y);if(c.c<best.c*1.3+2500)return{x:keep.x,y:keep.y,s:c.s,over:c.over}}
 return{x:Math.round(best.x),y:Math.round(best.y),s:best.s||'b',over:best.over}}

/* ---------- drawn: each frame while something moves, else once per change ---------- */
const ease=u=>1-(1-u)**3,mix=(a,b,u)=>a+(b-a)*u;
/* where nothing waits, the place of the header's line for it: an outline between the title and the zoom, if there is room */
function ghostBox(){const z=$('#zoom').getBoundingClientRect(),b=$('#side9b'),end9=(seen(b)?b.getBoundingClientRect().left:z.left)-24;let l=0;for(const e of document.querySelectorAll('header>:not(#zoom,#side9b,#srch9,#find9,#waits)')){if(!seen(e))continue;const g=document.createRange();g.selectNodeContents(e);l=Math.max(l,g.getBoundingClientRect().right)}
 const y=z.top+z.height/2,w=168;return end9-l>=w+20&&innerWidth>=900?{left:end9-w,right:end9,top:y-17,bottom:y+17}:null}
function target(){const s=shown;if(!s)return null;if(s.ghost){const b=ghostBox();if(b){s.box=b;return rect(b)}s.box=null}
 if(!s.e?.isConnected||!seen(s.e))return null;/* (a turn's button is as wide as its part of the strand: the ring stands at its words) */if(s.words){const w=document.createTreeWalker(s.e,NodeFilter.SHOW_TEXT),g=document.createRange();let u=null;for(let t;t=w.nextNode();){if(!t.data.trim()||!seen(t.parentElement))continue;g.selectNodeContents(t);const r=g.getBoundingClientRect();if(r.width)u=u?{l:Math.min(u.l,r.left),t:Math.min(u.t,r.top),r:Math.max(u.r,r.right),b:Math.max(u.b,r.bottom)}:rect(r)}if(u){/* its part of the strand under the words: pointed at there, no line has to cross the strand */const L=[...document.querySelectorAll('#braid path')].map(e=>e.getBoundingClientRect()).filter(r=>r.width>120&&r.height>=8&&r.height<40&&r.left<u.l+30&&r.right>u.l+30);if(L.length&&L[0].top>u.t&&L[0].top-u.b<60)return{...u,t:u.t,b:L[0].bottom};return u}}return rect(s.e.getBoundingClientRect())}
function inSight(a){const s=shown.e?.closest('#scroll')?$('#scroll').getBoundingClientRect():{left:0,top:0,right:innerWidth,bottom:innerHeight},x=(a.l+a.r)/2,y=(a.t+a.b)/2;return x>s.left&&x<s.right&&y>s.top&&y<s.bottom}
function paint(now){const a=target();if(!a||!box){el.svg.classList.add('none');return}
 const u=C.still.matches||!from?1:Math.min(1,(now-t0)/MS),e=ease(u),x=from?mix(from.x,box.x,e):box.x,y=from?mix(from.y,box.y,e):box.y,w=box.w,H=box.h;
 el.card.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;box.cx=x;box.cy=y;
 const b={l:x,t:y,r:x+w,b:y+H},goal=spots(a,{l:box.x,r:box.x+w}).find(p=>p.s===box.s),p=from?.p&&u<1?{x:mix(from.p.x,goal.x,e),y:mix(from.p.y,goal.y,e),s:goal.s}:goal;box.p=p;
 const{n,pts}=curve(b,p),f=pts.map(q=>q.map(v=>v.toFixed(1)).join(' '));el.line.setAttribute('d',`M${f[0]}C${f.slice(1).join(' ')}`);
 el.ring.setAttribute('cx',p.x.toFixed(1));el.ring.setAttribute('cy',p.y.toFixed(1));
 /* no place for the line but through words (a narrow window): the ring alone says where */el.line.style.opacity=box.over?0:1;const g=shown.ghost&&shown.box;el.ghost.style.display=g?'':'none';if(g){for(const[k,v]of Object.entries({x:g.left+1,y:g.top+1,width:g.right-g.left-2,height:g.bottom-g.top-2}))el.ghost.setAttribute(k,v)}
 el.svg.classList.toggle('none',!inSight(a)||n<4||!!shown.ghost&&!g/* (its place is only told: nothing stands there to ring) */);if(u>=1)from=null}
function track(ms=0){busyTill=Math.max(busyTill,performance.now()+ms);if(!raf&&G.on)raf=requestAnimationFrame(tick)}
function tick(now){raf=0;if(!G.on)return;look();if(!away)paint(now);if(from||now<busyTill)raf=requestAnimationFrame(tick)}

/* ---------- which step, and whether it can be seen now ---------- */
const ORDER={project:['day','session','together','team','waits'],team:['team','day','session','together','waits']};
const after=()=>order.find(i=>!done.has(i)&&i!==cur)||null;
const covered=()=>!!first('#side','#side9','#halt','.box9');
function find(){const p=place();let s=by(cur),r=s.on.includes(p)?s.at():null;if(r)return{s,...r};
 /* the person went to another screen: its step, if they have not had it */
 const o=order.find(i=>i!=='waits'&&!done.has(i)&&i!==cur&&by(i).on[0]===p&&by(i).at());if(o){/* (they came here by doing what the step was about) */if(acted)done.add(cur);cur=o;acted=false;s=by(o);return{s,...s.at()}}
 /* what the step before was about is done: the way on */
 if(/^(team|project|session)$/.test(p)){const d=s.door?.();if(d&&d[0]&&!d[0].disabled&&d[0].getAttribute('aria-pressed')!=='true')return{s,e:d[0],t:d[1],door:true}}
 return null}
let waitSince=0,placeSoon=0,lack=0;
function look(){
 const off=covered();if(acted&&!off&&performance.now()-acted>400){acted=false;const n=after();done.add(cur);if(!n){end();return}cur=n}
 const f=off?null:find();
 if(!f){/* (a screen still being drawn: a moment's patience, so that the card does not blink between two screens) */if(!away){if(!waitSince)waitSince=performance.now();if(off||performance.now()-waitSince>350)hide();else track(400)}
  /* a step with nothing to point at on its own screen is left out, never waited for */if(!off&&by(cur).on.includes(place())&&level()!=='turn'&&level()!=='file'){if(!lack)lack=performance.now();if(performance.now()-lack>3000){lack=0;step()}else track(3100)}return}
 waitSince=lack=0;const k=f.s.id+'|'+f.t+'|'+(f.draw||''),same=k===last&&!away;shown=f;
 if(!same){last=k;put(f)}else if(performance.now()>placeSoon&&placeSoon){placeSoon=0;stand(box)}}
function hide(){away=true;last='';waitSince=0;el.root.classList.add('off');el.card.inert=true}
function put(f){keep({order,cur:f.s.id,done:[...done]});const n=order.length,i=done.size+1,lastOne=!order.some(x=>!done.has(x)&&x!==f.s.id);
 const h0=away?0:el.card.offsetHeight;
 el.name.textContent=f.s.name;el.text.textContent=f.t;el.pic.replaceChildren(...(f.draw?[drawing(f.draw)]:[]));el.next.textContent=lastOne?'Done':'Next';
 [...el.steps.children].forEach((p,j)=>p.setAttribute('class',j<i?'is':''));
 const say=`Guide, step ${i} of ${n}. ${f.s.name}. ${f.t}`;if(el.tell.textContent!==say)el.tell.textContent=say;
 const was=away?null:box&&{x:box.cx,y:box.cy,p:box.p};el.card.inert=false;away=false;
 /* what it points at is brought into view once, when the step comes: only if it is out of it */
 if(f.e?.closest('#scroll')){const r=f.e.getBoundingClientRect(),s=$('#scroll').getBoundingClientRect();const y=(r.top+r.bottom)/2;if(y<s.top+16||y>s.bottom-16)f.e.scrollIntoView({block:'center',behavior:C.still.matches?'auto':'smooth'})}
 stand(null,was);
 const h1=el.card.offsetHeight;if(h0&&h0!==h1&&!C.still.matches){el.card.animate([{height:h0+'px'},{height:h1+'px'}],{duration:MS,easing:'cubic-bezier(.2,.75,.2,1)'});el.body.animate([{opacity:0},{opacity:1}],{duration:200,easing:'ease-out'})}
 el.root.classList.remove('off');placeSoon=performance.now()+600;track(900)}
function stand(keep,was){const a=target();if(!a)return;const w=el.card.offsetWidth,hgt=el.card.offsetHeight,b=choose(a,w,hgt,keep&&{x:keep.x,y:keep.y});
 const w0=was||(box&&!away&&{x:box.cx,y:box.cy,p:box.p});const moved=!box||was===undefined&&(b.x!==box.x||b.y!==box.y)||was!==undefined;box={...b,w,h:hgt,cx:box?.cx??b.x,cy:box?.cy??b.y,p:box?.p};
 if(moved){from=w0&&w0.p?w0:null;t0=performance.now()}}

/* ---------- on, back, away ---------- */
function step(){acted=false;done.add(cur);const n=order.find(i=>!done.has(i));if(!n){end();return}cur=n;by(n).go();track(1200)}
function end(){if(!G.on)return;G.on=false;keep(null);const f=el.root.contains(document.activeElement)?shown?.e:null;for(const x of OFF)x();OFF.length=0;cancelAnimationFrame(raf);raf=0;
 const r=el.root;el.card.inert=true;r.classList.add('off');r.removeAttribute('id');r.classList.add('gone9');setTimeout(()=>r.remove(),C.still.matches?0:220);el=null;
 /* the keyboard goes to what the step was about, never to nothing */if(f?.isConnected&&f.matches('button,a,input,textarea'))f.focus({preventScroll:true});C.say('Guide closed. You can reopen it from This machine.')}
const OFF=[];
/* where the person is in it goes with what the page comes back to after a reload (page.js, pagehide), and nowhere else: a
   reload in the middle goes on from the same step, and ending it forgets it */
let spot=HUD.boot?.again?.guide||null;const keep=v=>{spot=v},kept=()=>{const v=spot;return v&&by(v.cur)&&Array.isArray(v.order)&&v.order.every(by)&&Array.isArray(v.done)?v:null};
G.at=()=>spot;
function begin(was){if(G.on)return;G.on=true;const p=place();order=[...(ORDER[p]||ORDER.team)];
 /* with no session to open, working together is told on Team: after who is in it */if(p==='project'&&(alone()||!mineOpen()))order=['day','session','team','together','waits'];else if(p==='team'&&alone())order=['team','together','day','session','waits'];done=new Set;cur=order[0];if(was){order=was.order;done=new Set(was.done);cur=was.cur}last='';shown=box=from=null;away=true;acted=false;waitSince=0;make();
 const on=(t,e,f,o)=>{t.addEventListener(e,f,o);OFF.push(()=>t.removeEventListener(e,f,o))};
 const m=new MutationObserver(L=>{if(L.some(x=>!el.root.contains(x.target))){placeSoon=placeSoon||performance.now()+500;track(700)}});m.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','hidden','style']});OFF.push(()=>m.disconnect());
 on(window,'resize',()=>{placeSoon=performance.now()+1;track(300)});on(window,'scroll',()=>{placeSoon=performance.now()+300;track(500)},{capture:true,passive:true});
 on(document,'focusin',e=>{if(!el.root.contains(e.target)&&box&&!away){const r=rect(e.target.getBoundingClientRect());if(cut(r,{l:box.x,t:box.y,r:box.x+box.w,b:box.y+box.h})>0){stand(null);track(300)}}});
 /* doing what the step is about: its control pressed */
 on(document,'click',e=>{const s=shown;if(away||!s?.e||s.door||s.ghost||!s.e.contains(e.target))return;acted=performance.now();track(700)},true);
 on(window,'keydown',e=>{if(e.key!=='Escape'||e.isComposing||away)return;e.preventDefault();e.stopImmediatePropagation();end()},true);
 track(400)}
/* asked for: from the start, on Team. It comes whatever was seen before */
G.show=()=>{if(G.on)return;if(place()!=='team')HUD.nav.place('team');begin()};

/* ---------- by itself, once ---------- */
const BOOT=HUD.boot||{},opened=!!(BOOT.go||BOOT.join);let first9=null,asked=false,timer=0;
async function maybe(){if(G.on||asked||!HUD.state?.team||document.visibilityState!=='visible'||!HUD.settled?.())return;const p=place();
 /* the page was loaded again in the middle of it */const was=kept();if(was){if(covered()||!C.view())return;asked=true;clearInterval(timer);begin(was);return}
 /* a page opened for something: not before the person has gone on from there */
 const k=p+'|'+(HUD.nav.shown()||'');if(first9==null)first9=k;if(opened&&first9===k)return;
 if(!ORDER[p]||covered()||!C.view())return;const a=document.activeElement;if(a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))return;
 if(!by(ORDER[p][0]).at())return;
 asked=true;clearInterval(timer);let s=null;try{s=await HUD.api.inboundRule()}catch(e){return}
 if(s.guide_seen||G.on)return;if(!ORDER[place()]||covered()){asked=false;timer=setInterval(maybe,500);return}
 begin();HUD.api.setting('guide_seen',true).catch(()=>{})}
timer=setInterval(maybe,500);
}
