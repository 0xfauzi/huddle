'use strict';
/* The first minutes, idea A: one line that grows.
   Your strand runs on real minutes, from the moment this computer first opened Huddle to now. Everything that became
   true is drawn on it at the minute it did: the team's name, your agents coming in from above, the link going down,
   the friend coming back along it in their own colour, the ring of compared words, the project bundle, the session.
   The tip, at now, holds the one next step. Nothing moves while idle; when a step is done the minutes move left, the
   new mark draws itself in and the tip holds the next step. */
{
const C=HUD.core,D=HUD.draw,{h,sv}=C,DATA=HUD.data;
const F={};HUD.first=F;
const MIN=60000;
const col=n=>`var(--p${{alice:0,bob:1,carol:2,mia:3,theo:5}[n]??2})`;F.col=col;

/* ---------- what is true at this state (the daemon's answer, as the page would get it) ---------- */
const ORDER={alice:['first','name','relay','working','restart','fail','agents','link','waiting','arrived','compare','project','session','live','together'],
 bob:['first','paste','not-link','read','taken','old','used','other','offline','unanswered','joining','restart','joined','compare','bwait','badded','bjoin','together']};
F.truth=st=>{const P=st.who==='alice'?DATA.ALICE:DATA.BOB,o=ORDER[st.who],at=s=>o.indexOf(st.step)>=o.indexOf(s),u=st.ui||{};
 const T={k:st.k,who:st.who,me:P.me,machine:P.machine,now:st.now,opened:P.opened,step:st.step,ui:u,P,people:[],agents:[]};
 if(u.left){T.past={name:u.left.team,since:P.since,until:st.now-10000,out:u.left.out,people:P.people.map(p=>({...p}))};return T}
 if(st.who==='alice'){
  T.teamName=at('name')?(u.team??P.team):null;
  const started=at('agents')&&!(st.step==='restart'||st.step==='fail');
  T.team=started?{name:P.team,since:P.since,relay:P.relay}:null;
  if(started&&!u.none){T.agents=P.agents.map(a=>({...a,on:!(u.out||[]).includes(a.id),state:at('link')?a.state:'found'}))}
  T.link=at('link')?{made:P.since,copied:at('waiting')?(u.copied||P.linkAt):null,old:u.old||null}:null;
  T.people=at('arrived')?P.people.map(p=>({...p,compared:at('project')?p.compared:null})):[];
  T.project=at('session')||(st.step==='project'&&u.made)?{...P.project,add:at('session')?P.project.add:{}}:null;
  T.session=at('live')?{...P.session,in:at('together')?P.session.in:{}}:null}
 else{
  T.read=['read','taken','joining','restart','offline','other'].includes(st.step)?{team:'acme',ask:'alice-laptop'}:null;
  T.team=at('joined')?{name:P.team,since:P.since,relay:P.relay,joined:P.joined,by:P.by}:null;
  T.agents=at('joined')?P.agents.map(a=>({...a,on:true,state:at('badded')?a.state:'found'})):[];
  T.people=at('joined')?P.people.map(p=>({...p,compared:at('bwait')?p.compared:null})):[];
  T.project=at('badded')?P.project:null;T.session=at('bjoin')?{...P.session,in:at('together')?P.session.in:{}}:null;
  if(st.step==='other')T.other={name:u.other,with:u.with}}
 return T};

/* ---------- time: minutes from the first opening to now ----------
   Linear in time. A pause longer than four minutes is drawn as a fine gap of fixed width with how long it was, so a
   friend who joins the next morning does not squeeze the first minutes into a point. */
const PAUSE=4*MIN;
F.scale=(times,now,a,b,gapW=56)=>{const ts=[...new Set(times.filter(x=>x!=null&&x<=now))].sort((x,y)=>x-y);if(!ts.length||ts.at(-1)<now)ts.push(now);
 const segs=[];for(let i=1;i<ts.length;i++){const d=ts[i]-ts[i-1];if(d>0)segs.push({t0:ts[i-1],t1:ts[i],gap:d>PAUSE})}
 const nGap=segs.filter(s=>s.gap).length,lin=segs.filter(s=>!s.gap).reduce((s,x)=>s+x.t1-x.t0,0),px=Math.max(0,(b-a)-nGap*gapW),k=lin>0?px/lin:0;
 let x=a;for(const s of segs){s.x0=x;x+=s.gap?gapW:(s.t1-s.t0)*k;s.x1=x}
 const X=t=>{if(t==null||t>=now)return b;if(t<=ts[0])return a;for(const s of segs)if(t<=s.t1)return s.gap?s.x0+(t-s.t0)/(s.t1-s.t0)*gapW:s.x0+(t-s.t0)*k;return b};
 return{X,segs,k,a,b,t0:ts[0],now,gaps:segs.filter(s=>s.gap)}};
/* the minutes along the clock: every 1, 2, 5 or 10 minutes, as far apart as reads; now last, in black */
F.ticks=(sc,minPx)=>{const out=[];if(sc.now-sc.t0<100000)return out;const step=[1,2,5,10,15,30,60].find(m=>m*MIN*sc.k>=minPx)||60;
 for(const s of sc.segs){if(s.gap)continue;let t=Math.ceil(s.t0/(step*MIN))*step*MIN;for(;t<s.t1;t+=step*MIN)out.push(t)}return out};

/* ---------- placing words against the ink ----------
   Every strand is sampled into points; a word goes to the first of its places that touches no ink, no other word and
   no step; else its short form; else, if what it says is said elsewhere, it is left out. */
const inkOf=(svg,pad=4)=>{const pts=[];for(const p of svg.querySelectorAll('path,circle,line')){if(p.dataset.noink)continue;const w=parseFloat(p.style.strokeWidth||2)/2+pad;
  if(p.tagName==='circle'){pts.push([+p.getAttribute('cx'),+p.getAttribute('cy'),+p.getAttribute('r')+w]);continue}
  if(p.tagName==='line'){const x1=+p.getAttribute('x1'),y1=+p.getAttribute('y1'),x2=+p.getAttribute('x2'),y2=+p.getAttribute('y2'),n=Math.ceil(Math.hypot(x2-x1,y2-y1)/4)+1;for(let i=0;i<=n;i++)pts.push([x1+(x2-x1)*i/n,y1+(y2-y1)*i/n,w]);continue}
  let L=0;try{L=p.getTotalLength()}catch(e){}const fill=p.style.fill&&p.style.fill!=='none';for(let s=0;s<=L;s+=3){const q=p.getPointAtLength(s);pts.push([q.x,q.y,fill?11:w])}}return pts};
F.inkOf=inkOf;
const hits=(r,pts)=>pts.some(([x,y,w])=>x+w>r.l&&x-w<r.r&&y+w>r.t&&y-w<r.b);
const over=(r,rs)=>rs.some(q=>r.l<q.r+8&&r.r>q.l-8&&r.t<q.b+3&&r.b>q.t-3);
function place(dw,svg,labs,o){const ink=inkOf(svg),taken=[...(o.block||[])];
 for(const L of labs){L.e.classList.add('f1lab');L.e.dataset.k=L.key;dw.append(L.e);
  const tryAt=()=>{const w=L.e.offsetWidth,hh=L.e.offsetHeight;for(const c of L.c){const x=c.al==='r'?c.x-w:c.al==='c'?c.x-w/2:c.x,y=c.my==='m'?c.y-hh/2:c.y,r={l:x,r:x+w,t:y,b:y+hh};
    if(x<0||x+w>(L.maxR??o.maxR))continue;if(L.fixed||!hits(r,ink)&&!over(r,taken))return{x,y,r}}return null};
  let ok=tryAt();if(!ok&&L.short){L.e.replaceChildren(...L.short);ok=tryAt()}
  /* nowhere it was meant to go: look around its first place, nearest first */
  if(!ok&&!L.fixed){const c0=L.c[0],w=L.e.offsetWidth,hh=L.e.offsetHeight,bx=c0.al==='r'?c0.x-w:c0.x,by=c0.my==='m'?c0.y-hh/2:c0.y,maxR=L.maxR??o.maxR;
   const cand=[];for(const dy of [0,-22,22,-44,44,-66,66])for(const dx of [0,-30,30,-60,60,-100,100,-150,150])cand.push([dx,dy]);cand.sort((a,b)=>Math.hypot(...a)-Math.hypot(...b));
   for(const[dx,dy]of cand){const x=Math.min(Math.max(0,bx+dx),maxR-w),y=by+dy,r={l:x,r:x+w,t:y,b:y+hh};if(y<22)continue;if(!hits(r,ink)&&!over(r,taken)){ok={x,y,r};break}}}
  if(!ok){if(L.opt){L.e.remove();continue}const c=L.c[0],w=L.e.offsetWidth,x=Math.min(Math.max(0,c.al==='r'?c.x-w:c.x),(L.maxR??o.maxR)-w),y=c.my==='m'?c.y-L.e.offsetHeight/2:c.y;ok={x,y,r:{l:x,r:x+w,t:y,b:y+L.e.offsetHeight}};L.e.dataset.clash=1}
  D.at(L.e,ok.x,ok.y);taken.push(ok.r)}}

/* ---------- the page ---------- */
const P=(key,d,c,w,o={})=>{const p=D.fibre(d,c,w,o);p.dataset.k=key;return p};
const dot=(key,x,y,c,r=4)=>sv('circle',{cx:x,cy:y,r,style:`fill:${c}`,'data-k':key});
const cut=(key,x,y,s=8)=>sv('line',{x1:x,x2:x,y1:y-s,y2:y+s,class:'tm-cut','data-k':key});
const ringK=(key,x,y,c,r)=>{const e=D.ring(x,y,c,r);e.dataset.k=key;return e};
const ev=(b,rest,cls='')=>h('span',{cls:'f1ev '+cls},b?h('b',{},b):null,rest?` ${rest}`:null);
F.moved=false;let PREV=null;
F.render=(st,root)=>{const T=F.truth(st),cs=getComputedStyle(root),W=root.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight),mode=W>=980?'wide':W>=560?'mid':'narrow';
 const old=PREV;
 const sec=h('section',{id:'start',cls:'f1 '+mode,'aria-labelledby':'f1h'});
 const [l1,l2]=F.words(T);
 const mk=T.team?h('b',{},T.team.name):'Huddle';
 sec.append(h('p',{cls:'mark'},mk,h('span',{},`On this computer, ${T.machine}`),T.team?.relay&&mode!=='narrow'?h('span',{},relayWords(T.team.relay)):null),
  h('h1',{cls:'lede',id:'f1h',tabindex:-1},l1),l2?h('p',{cls:'lede2'},l2):null);
 const tip=F.step(T,{mode});
 const flow=mode!=='wide'&&tip.block;if(flow){tip.block.classList.add('f1flow');sec.append(tip.block)}
 const dw=h('div',{id:'sdraw',cls:'f1d'});sec.append(dw);
 sec.append(h('p',{cls:'sr'},F.alt(T)));root.replaceChildren(sec);
 draw(T,dw,{W,mode,tip,flow});
 if(F.moved)morph(dw,old);PREV=snap(dw);F.moved=false;
 return T};
const relayWords=r=>r.kind==='here'?`Relay: ${r.where}`:r.kind==='own'?`Relay: ${r.url}`:'No relay';

/* ---------- motion ----------
   What was drawn before and is drawn again moves from where it was to where it is (.6s); what is new draws itself in
   along its own direction (.9s, after the move). A step that changed nothing in the drawing moves nothing. Under
   reduced motion everything is simply in its place. */
const snap=dw=>{const m=new Map();for(const e of dw.querySelectorAll('[data-k]')){if(e.tagName==='path')m.set(e.dataset.k,{d:e.getAttribute('d')});else if(e.tagName==='circle')m.set(e.dataset.k,{cx:e.getAttribute('cx'),cy:e.getAttribute('cy')});else if(e.tagName==='line')m.set(e.dataset.k,{x:e.getAttribute('x1')});else m.set(e.dataset.k,{l:e.style.left,t:e.style.top})}return m};
function morph(dw,old){if(!old||C.still.matches)return;const fresh=[],moves=[];
 for(const e of dw.querySelectorAll('[data-k]')){const k=e.dataset.k,o=old.get(k);
  if(!o){fresh.push(e);continue}
  if(e.tagName==='path'){if(o.d!==e.getAttribute('d')){const nd=e.getAttribute('d');e.style.transition='none';e.style.d=`path("${o.d}")`;moves.push(()=>{e.style.transition='';e.style.d=`path("${nd}")`})}}
  else if(e.tagName==='circle'){if(o.cx!==e.getAttribute('cx')||o.cy!==e.getAttribute('cy')){const cx=e.getAttribute('cx'),cy=e.getAttribute('cy');e.style.transition='none';e.style.cx=o.cx+'px';e.style.cy=o.cy+'px';moves.push(()=>{e.style.transition='';e.style.cx=cx+'px';e.style.cy=cy+'px'})}}
  else if(e.tagName==='line'){const x=e.getAttribute('x1');if(o.x!==x){e.style.transition='none';e.style.transform=`translateX(${o.x-x}px)`;moves.push(()=>{e.style.transition='';e.style.transform=''})}}
  else if(o.l!=null&&(o.l!==e.style.left||o.t!==e.style.top)){const{left,top}=e.style;e.style.transition='none';e.style.left=o.l;e.style.top=o.t;moves.push(()=>{e.style.transition='';e.style.left=left;e.style.top=top})}}
 dw.getBoundingClientRect();requestAnimationFrame(()=>requestAnimationFrame(()=>moves.forEach(f=>f())));
 for(const e of fresh){if(e.tagName==='path'&&(!e.style.fill||e.style.fill==='none')){const L=e.getTotalLength();e.style.setProperty('--len',L);e.classList.add('f1in')}else e.classList.add('f1new')}}

/* ---------- the drawing ---------- */
function draw(T,dw,o){const{W,mode}=o,wide=mode==='wide',narrow=mode==='narrow',me=T.me,mc=col(me),k=T.step;
 const svg=D.svg(W,600);dw.append(svg);const B=[],Fr=[],labs=[];
 /* the name before your strand starts */
 const nm=k==='first'?D.field('mid f1me','Your name',{value:me,max:32}):h('span',{cls:'f1nm'},me);if(k==='first')nm.style.setProperty('--mine',mc);
 /* the gutter holds the names of what was here from the first second: you, and the agents on this computer */
 const probe=h('span',{cls:'f1nm'},me),pa=(T.P.agents||[]).map(a=>h('span',{cls:'f1ag'},h('b',{},a.name)));dw.append(probe,...pa);
 const nmW=Math.max(probe.offsetWidth+(k==='first'?12:0),...pa.map(e=>e.offsetWidth));probe.remove();pa.forEach(e=>e.remove());
 const bobPage=T.who==='bob'&&T.team;
 const x0=Math.max(narrow?48:64,nmW+(narrow?12:18));
 /* where now is: the step lives right of it (wide) or above the drawing (mid, narrow) */
 const RC=Math.min(520,Math.max(400,Math.round(W*.34)));
 const fork=o.tip.fork,forkRight=fork&&W>=640;
 let xN=wide?W-RC-44:W-(narrow?30:40);
 if(fork)xN=forkRight?Math.max(x0+110,Math.round(W-Math.min(430,W*.42)-80)):Math.round(Math.max(x0+60,W*.3));
 const ags=T.agents||[],people=T.people||[];
 /* the drawing takes the height the screen has: rows spread up to half again when there is room */
 const rows=(T.people?.length||0)+(T.link&&!people.length?1:0)+(T.read||T.past?1:0),avail=(HUD.vh||innerHeight)-dw.getBoundingClientRect().top-40;
 const need=34+ags.length*40+18+(T.session?62:0)+rows*104+60,sp=narrow||fork?1:Math.max(1,Math.min(1.45,avail/need));
 const pitch=Math.round((narrow?84:104)*sp),agS=narrow?46:Math.round(40*Math.min(sp,1.25));
 /* vertical room above your strand: the clock, agents, the project and session words */
 const agTop=ags.length?ags.length*agS+18:0;
 let Ys=Math.max(narrow?(k==='first'?96:84):100,narrow?34+agTop+(T.session?66:0)+(T.project?30:0):34+agTop+(T.session?62:T.project?36:0));
 if(T.past)Ys=Math.max(Ys,150);
 if(wide&&o.tip.block){const blk=o.tip.block;blk.classList.add('f1tip');dw.append(blk);D.at(blk,xN+40,0,{w:W-xN-40});const way=blk.querySelector('[data-way][aria-checked=true] b')||blk.querySelector('[data-way] b'),row=blk.querySelector('.f1act'),off=e=>{let y=0;for(let x=e;x&&x!==blk;x=x.offsetParent)y+=x.offsetTop;return y};o.rowY=way?off(way)+way.offsetHeight/2:row?off(row)+row.offsetHeight/2:blk.offsetHeight/2;o.way=!!way;o.blkH=blk.offsetHeight;Ys=Math.max(Ys,Math.round(o.rowY-60))}
 if(fork)Ys=forkRight?Math.max(Ys,150):(narrow?84:96);
 if(narrow&&k==='first')Ys=96;
 /* the times on this page */
 const times=[T.link?.old,T.opened,T.team?.since,T.team?.joined,...ags.map(a=>a.found),...ags.map(a=>a.state!=='found'?a.at:null),T.link?.copied,...people.map(p=>p.joined),...people.map(p=>p.compared),T.project?.at,...Object.values(T.project?.add||{}),T.session?.at,...Object.values(T.session?.in||{}),T.past?.since,T.past?.until,...(T.past?.people||[]).map(p=>p.joined)];
 const sc=F.scale(times,T.now,x0,xN),X=sc.X;
 /* the clock */
 const axis=h('div',{cls:'f1ax','aria-hidden':'true'});dw.append(axis);
 const tk=F.ticks(sc,narrow?60:78),nowW=58;
 const gx=sc.gaps.map(g=>(g.x0+g.x1)/2);for(const t of tk){const x=X(t);if(xN-x<nowW+14||x-x0<22||gx.some(g=>Math.abs(g-x)<56)||C.hm(t)===C.hm(T.now))continue;axis.append(D.at(h('span',{cls:'tm-t','data-k':'tk:'+t},C.hm(t)),x,0))}
 for(const g of sc.gaps){const d=g.t1-g.t0,txt=d>=36e5?`${Math.round(d/36e5)} h`:`${Math.round(d/MIN)} min`;if(xN-(g.x0+g.x1)/2<70)continue;axis.append(D.at(h('span',{cls:'tm-t f1gap','data-k':'gap'},txt),(g.x0+g.x1)/2,0))}
 axis.append(D.at(h('span',{cls:'tm-t now'+(fork&&!forkRight?'':' en'),'data-k':'tk:now'},C.hm(T.now)),xN,0));
 const ctx={T,X,xN,x0,Ys,pitch,agS,B,Fr,labs,mc,me,W,mode,sc,svg,dw,o,wide,narrow};
 if(bobPage)bobRows(ctx);else if(T.who==='bob')bobBefore(ctx);else aliceRows(ctx);
 const bottom=ctx.bottom||Ys+60;
 for(const g of sc.gaps){const gx=(g.x0+g.x1)/2;B.unshift(sv('line',{x1:gx,x2:gx,y1:26,y2:bottom,class:'tm-gap','data-noink':1}))}
 if(!fork)B.unshift(sv('line',{x1:xN,x2:xN,y1:26,y2:bottom,class:'tm-now','data-noink':1}));
 if(!bobPage)labs.unshift({e:nm,key:'nm:me',c:[{x:x0-(k==='first'?20:12),y:Ys,al:'r',my:'m'}],fixed:1});
 svg.append(...B,...Fr);
 if(fork)forkAt(ctx,forkRight);
 const blkR=[];if(wide&&o.tip.block){const blk=o.tip.block;if(o.way){blk.style.left=xN+76+'px';blk.style.width=W-xN-76+'px';o.rowY=0;const b=(blk.querySelector('[data-way][aria-checked=true] b')||blk.querySelector('[data-way] b'));let y=0;for(let x=b;x&&x!==blk;x=x.offsetParent)y+=x.offsetTop;o.rowY=y+b.offsetHeight/2;o.blkH=blk.offsetHeight}const top=Ys-o.rowY;blk.style.top=top+'px';blkR.push({l:xN+30,r:W,t:top,b:top+o.blkH});
  /* the ways fork from the tip: each a hair to its name; the chosen one in your colour */
  if(o.way){const bl=xN+76;for(const w of blk.querySelectorAll('[data-way]')){const b=w.querySelector('b');let y=top;for(let x=b;x&&x!==blk;x=x.offsetParent)y+=x.offsetTop;y+=b.offsetHeight/2;
   const on=w.getAttribute('aria-checked')==='true',d=Math.abs(y-Ys)<1?`M${xN} ${Ys}H${bl-10}`:D.curve(xN,Ys,bl-10,y,.6);svg.append(P('way:'+w.dataset.way,d,on?mc:'var(--bar)',on?5:2))}}}
 place(dw,svg,labs,{maxR:wide&&!fork?xN-6:W,block:blkR});
 const H=Math.max(bottom+24,...[...dw.children].filter(e=>e.tagName!=='svg'&&e.offsetParent).map(e=>e.offsetTop+e.offsetHeight+16));
 const top=Math.min(0,...[...dw.children].filter(e=>e.tagName!=='svg'&&e.offsetParent).map(e=>e.offsetTop));
 if(top<0)dw.style.marginTop=`max(${-top+20}px, 48px)`;
 svg.setAttribute('height',H);dw.style.minHeight=H+'px'}

/* alice's page, and any page of the person who started the team */
function aliceRows(c){const{T,X,xN,x0,Ys,pitch,B,Fr,labs,mc,me,wide}=c,k=T.step,ags=T.agents,people=T.people;
 const broken=k==='restart'||k==='fail';
 /* agents: each a hair from when Huddle found it on this computer; connected, it inks in your colour and comes down
    into your strand at the minute it was connected; left out, it stops at a cut; one step left, it stops in a ring */
 const nA=ags.length;ags.forEach((a,i)=>{const y=Ys-(nA-i)*c.agS-4,xf=X(a.found),con=a.state!=='found';
  const sw=k==='agents'&&!T.ui.code&&!T.ui.limit,lab=sw?h('button',{cls:'f1ag sw'+(a.on?'':' out'),'aria-pressed':String(a.on),'aria-label':`${a.name}: ${a.on?'included. Press to leave it out':'left out. Press to include it'}`},h('b',{},a.name)):h('span',{cls:'f1ag'+(a.on?'':' out')},h('b',{},a.name));
  if(!con){const end=a.on?xN-22-(nA-1-i)*14:Math.min(xN-70,xf+Math.max(70,(xN-xf)*.5));
   const d=a.on?`M${xf} ${y}H${end-50}C${end-18} ${y} ${end-4} ${Ys-26} ${end} ${Ys-14}`:`M${xf} ${y}H${end}`;
   B.push(P('ag:'+a.id,d,'var(--bar)',2));
   if(!a.on){Fr.push(cut('agcut:'+a.id,end+6,y,7));labs.push({e:h('span',{cls:'f1note m'},'left out'),key:'ago:'+a.id,c:[{x:end+16,y,al:'l',my:'m'}],opt:1})}}
  else{/* it lands on your strand at the minute it was connected */
   const land=X(a.at)+26*(nA-1-i)-(a.state==='unfinished'?10:0),L2=Math.min(84,Math.max(54,(Ys-y)*.9)),xc=Math.max(xf+4,land-L2);
   const ink=a.state==='unfinished'?`M${xc} ${y}C${xc+L2*.55} ${y} ${land-L2*.2} ${Ys-30} ${land-4} ${Ys-16}`:`M${xc} ${y}C${xc+L2*.6} ${y} ${land-L2*.45} ${Ys} ${land} ${Ys}`;
   B.push(P('ag:'+a.id+':h',`M${xf} ${y}H${xc}`,'var(--bar)',2),P('ag:'+a.id,ink,mc,3.5));
   if(a.state==='unfinished'){Fr.push(ringK('agr:'+a.id,land-3,Ys-13,mc,4.5));labs.push({e:h('span',{cls:'f1note w'},'one step left in Codex'),key:'agw:'+a.id,c:[{x:land+10,y:Ys-32,al:'l'},{x:land+10,y:y-10,al:'l'}],opt:1})}}
  labs.push({e:lab,key:'agl:'+a.id,c:[{x:xf-10,y,al:'r',my:'m'},{x:xf,y:y-26,al:'l'}]})});
 /* your strand, from the first opening; cut short while Huddle starts again */
 const sEnd=broken?xN-34:T.session?X(T.session.at)+12:xN,sd=`M${x0} ${Ys}H${sEnd}`;B.push(D.halo(`M${x0} ${Ys}H${xN}`,14,0),P('me',sd,mc,8,{who:me}));
 if(broken){Fr.push(cut('me:cut',sEnd+12,Ys,9));const r=ringK('me:ring',xN,Ys,k==='restart'?mc:'var(--dot)',6);if(k==='restart')r.classList.add('f1pulse');Fr.push(r)}
 /* a team you were in, behind you */
 if(T.past){const p=T.past,xs=X(p.since),xu=X(p.until);Fr.push(dot('knot',xs,Ys,'var(--bg)',2.6),cut('teamcut',xu,Ys-16,5));
  p.people.forEach((q,i)=>{const y=Ys-46-i*24,xj=X(q.joined);B.push(P('p:'+q.name,`M${xj} ${y}H${xu}`,col(q.name),5,{op:.45}));Fr.push(cut('pc:'+q.name,xu+8,y,7));
   labs.push({e:ev(q.name,`${C.hm(q.joined)} to ${C.hm(p.until)}, ${q.machine}`),key:'pl:'+q.name,c:[{x:xj-10,y,al:'r',my:'m'},{x:xj,y:y-30,al:'l'}],short:[h('b',{},q.name)]})});
  labs.push({e:ev(p.name,`${C.hm(p.since)} to ${C.hm(p.until)}`),key:'team',c:[{x:xs+8,y:Ys-36,al:'l'},{x:xs+8,y:Ys+14,al:'l'}],short:[h('b',{},p.name)]});
  c.bottom=Ys+60;return}
 /* the team, from the minute it started */
 if(T.team){const xs=X(T.team.since);Fr.push(dot('knot',xs,Ys,'var(--bg)',2.6));
  labs.push({e:ev(T.team.name,C.hm(T.team.since)),key:'team',c:[{x:xs+8,y:Ys+12,al:'l'},{x:xs+8,y:Ys-36,al:'l'},{x:xs-8,y:Ys+12,al:'r'}],short:[h('b',{},T.team.name)]})}
 let bottom=Ys+50;
 /* the link: a grey hair down from the minute it was copied (made, if it was not copied here) that waits for whoever
    opens it; a person who comes by it continues it in their own colour */
 if(T.link){const xl=X(T.link.copied||T.link.made)+6,y1=Ys+pitch,first=people[0],xw=first?X(first.joined):xN;
  if(T.link.old){const xo=X(T.link.old)+6,xr=X(T.link.copied)-4,yo=y1+28;B.push(P('lk:old',`M${xo} ${Ys}C${xo+30} ${Ys} ${xo+18} ${yo} ${xo+56} ${yo}H${xr}`,'var(--bar)',2));Fr.push(cut('lk:oldcut',xr+6,yo,7));
   labs.push({e:ev('',`copied at ${C.hm(T.link.old)}, stopped at ${C.hm(T.link.copied)}`,'m'),key:'lk:oldlab',c:[{x:xo+66,y:yo+12,al:'l'}],opt:1})}
  B.push(P('lk',`M${xl} ${Ys}C${xl+30} ${Ys} ${xl+18} ${y1} ${xl+56} ${y1}H${xw-(first?0:7)}`,'var(--bar)',2));
  if(!first){Fr.push(ringK('lk:ring',xN,y1,'var(--dot)',5));labs.push({e:ev('',T.link.copied?`copied at ${C.hm(T.link.copied)}, not opened yet`:'the link, not sent yet','m'),key:'lk:lab',c:[{x:xl+66,y:y1+12,al:'l'},{x:xN-12,y:y1+12,al:'r'}],opt:1})}
  bottom=y1+(T.link.old?72:44);
  people.forEach((p,i)=>{const y=Ys+pitch*(i+1),xj=X(p.joined),pc=col(p.name);
   const ad=T.project?.add?.[p.name],xa=ad!=null?X(ad):null,inS=T.session?.in?.[p.name],xi=inS!=null?X(inS):null,off=22,tight=13;let pd=`M${xj} ${y}`;
   if(xa!=null){/* in the project from the minute they were added: the turn ends there */
    const xb=xa,xs0=Math.max(xj+4,xb-80);pd+=`H${xs0}C${xs0+(xb-xs0)*.55} ${y} ${xb-(xb-xs0)*.55} ${Ys+off} ${xb} ${Ys+off}`;
    if(xi!=null){const xt=xi,s0=Math.max(xb+2,xt-40);pd+=`H${s0}C${s0+(xt-s0)*.5} ${Ys+off} ${xt-(xt-s0)*.5} ${Ys+tight} ${xt} ${Ys+tight}`;if(xt<xN)pd+=`H${xN}`}else pd+=`H${xN}`}
   else pd+=`H${xN}`;
   B.push(D.halo(pd,12,0),P('p:'+p.name,pd,pc,6,{who:p.name}));Fr.push(dot('pj:'+p.name,xj,y,pc,4));
   if(p.compared)Fr.push(sv('circle',{cx:X(p.compared),cy:y,r:9,style:`fill:none;stroke:${mc};stroke-width:2.4`,'data-k':'cmp:'+p.name}));
   labs.push({e:ev(p.name,`${C.hm(p.joined)}, ${p.machine}, ${p.via==='direct'?'directly':'by relay'}, ${p.rtt} ms`),key:'pl:'+p.name,
    c:[{x:xj+8,y:y+14,al:'l'},{x:xj-8,y:y+14,al:'r'},{x:xj-8,y:y-32,al:'r'}],short:[h('b',{},p.name),` ${C.hm(p.joined)}, ${p.machine}`]});
   if(p.compared&&!T.project)labs.push({e:ev('','words compared','m'),key:'cmpl:'+p.name,c:[{x:X(p.compared)+14,y:y-32,al:'l'},{x:X(p.compared)-14,y:y-32,al:'r'}],opt:1});
   bottom=y+50})}
 /* the project: its name over the two strands from the minute it began */
 if(T.project){const xp=X(T.project.at);
  labs.push({e:ev(T.project.name,T.project.repos.join(', '),'p'),key:'proj',c:[{x:xp+8,y:Ys-38,al:'l'},{x:xp-8,y:Ys-38,al:'r'}],short:[h('b',{},T.project.name)]})}
 /* the session: your strand swells where your agent works in it */
 if(T.session){const xs=X(T.session.at),pts=[];for(let x=xs;x<xN-9;x+=3){const u0=Math.min(1,(x-xs)/36);pts.push({x,y:Ys,w:8+10*u0*u0*(3-2*u0)})}
  pts.push({x:xN-(pts.length?pts.at(-1).w:8)/2,y:Ys,w:pts.length?pts.at(-1).w:8});
  const e=pts.at(-1);B.push(sv('path',{d:HUD.clock.ribbon(pts),style:`fill:${mc};stroke:none`,'data-k':'sess'}),sv('circle',{cx:e.x,cy:e.y,r:e.w/2,style:`fill:${mc}`,'data-k':'sess:end'}));
  labs.push({e:h('span',{cls:'f1ev s'},h('b',{},T.session.label),h('small',{},`${T.session.agent}, ${T.session.folder}`)),key:'sessl',c:[{x:xs,y:Ys-70,al:'l'},{x:xs-8,y:Ys-70,al:'r'},{x:xN,y:Ys-70,al:'r'},{x:xs,y:Ys-96,al:'l'}],short:[h('b',{},T.session.label)]})}
 c.bottom=bottom}

/* the joiner's page before they are in: their strand alone, and what the link said */
function bobBefore(c){const{T,X,xN,x0,Ys,pitch,B,Fr,labs,mc,me}=c,k=T.step,u=T.ui;
 const broken=k==='restart',sEnd=broken?xN-34:xN,sd=`M${x0} ${Ys}H${sEnd}`;B.push(D.halo(sd,14,0),P('me',sd,mc,8,{who:me}));
 if(broken){Fr.push(cut('me:cut',sEnd+12,Ys,9));const r=ringK('me:ring',xN,Ys,mc,6);r.classList.add('f1pulse');Fr.push(r)}
 let bottom=Ys+50;
 /* the team the link names: a grey hair from before your first minute, ending in an open ring at now */
 if(T.read||['old','used','unanswered'].includes(k)){const y=Ys+pitch,dead=['old','used','unanswered','offline'].includes(k),xe=dead?xN-40:xN;
  B.push(P('tm',`M${x0} ${y}H${xe-(dead?0:7)}`,'var(--bar)',2));
  if(dead)Fr.push(cut('tm:cut',xe+6,y,8));else Fr.push(ringK('tm:ring',xN,y,'var(--dot)',5));
  if(k==='joining'||k==='restart')B.push(P('tm:in',`M${xN-7} ${y}C${xN-30} ${y} ${xN-20} ${Ys+12} ${xN-4} ${Ys+5}`,'var(--bar)',2));
  const what=k==='old'?['','a replaced link']:k==='used'?['','four words, used']:k==='unanswered'?['','four words, no answer']:k==='offline'?['acme',`alice-laptop did not answer at ${C.hm(u.tried)}`]:u.words?['acme','by four words, from alice-laptop']:['acme','on the link: ask alice-laptop'];
  labs.push({e:ev(what[0],what[1],what[0]?'':'m'),key:'tml',c:[{x:x0,y:y+12,al:'l'},{x:x0,y:y-32,al:'l'}]});bottom=y+50}
 /* the team this computer is in now: its people's strands, from before, run beside yours */
 if(T.other){T.other.with.forEach((n,i)=>{const y=Ys+19+i*10;B.push(P('o:'+n,`M${x0} ${y}H${xN}`,col(n),4))});
  labs.push({e:ev(T.other.name,`with ${C.list(T.other.with)}, since before today`),key:'oth',c:[{x:x0,y:Ys+44,al:'l'}]});bottom=Math.max(bottom,Ys+84)}
 c.bottom=bottom}

/* the joiner's page once they are in: alice's strand was there before theirs; theirs is tied in at the minute alice-laptop let them in */
function bobRows(c){const{T,X,xN,Ys,pitch,B,Fr,labs,mc,me,narrow}=c,al=T.people[0],ac=col(al.name),ags=T.agents;
 const xo=X(T.opened),xj=X(T.team.joined),xa=X(T.team.since),yA=Ys+pitch;
 const proj=T.project,xp=proj?X(proj.add.bob):null,ses=T.session,xs=ses?X(ses.at):null,xi=ses?.in?.bob!=null?X(ses.in.bob):null,off=22,tight=13;
 /* alice, from when the team began; in the project alice runs beside you, and drives the session */
 let ad=`M${xa} ${yA}`;let xb=null,xt=null;
 if(proj){xb=xp;const s0=Math.max(xa+4,xb-80);ad+=`H${s0}C${s0+(xb-s0)*.55} ${yA} ${xb-(xb-s0)*.55} ${Ys+off} ${xb} ${Ys+off}`;
  if(xi!=null){xt=xi;const s1=Math.max(xb+2,xt-40);ad+=`H${s1}C${s1+(xt-s1)*.5} ${Ys+off} ${xt-(xt-s1)*.5} ${Ys+tight} ${xt} ${Ys+tight}`;if(xt<xN)ad+=`H${xN}`}else ad+=`H${xN}`}else ad+=`H${xN}`;
 /* under alice's swell her own strand stops where the swell takes over, so no cap shows past now */
 if(ses&&ad.endsWith(`H${xN}`))ad=ad.slice(0,-`H${xN}`.length)+`H${Math.max(xt??xb??xa,xs+12)}`;
 B.push(D.halo(ad,12,0),P('p:alice',ad,ac,6,{who:'alice'}));Fr.push(dot('pj:alice',xa,yA,ac,4));
 if(ses){const yAt=x=>{if(xi==null||x<=xi-40)return Ys+off;if(x>=xi)return Ys+tight;const f=(x-(xi-40))/40,e=f*f*(3-2*f);return Ys+off+(tight-off)*e};
  const pts=[];for(let x=xs;x<xN-8;x+=3){const u0=Math.min(1,(x-xs)/36);pts.push({x,y:yAt(x),w:6+10*u0*u0*(3-2*u0)})}pts.push({x:xN-(pts.length?pts.at(-1).w:6)/2,y:yAt(xN),w:pts.length?pts.at(-1).w:6});
  const e=pts.at(-1);B.push(sv('path',{d:HUD.clock.ribbon(pts),style:`fill:${ac};stroke:none`,'data-k':'sess'}),sv('circle',{cx:e.x,cy:e.y,r:e.w/2,style:`fill:${ac}`,'data-k':'sess:end'}))}
 labs.push({e:ev('alice',`started acme at ${C.hm(T.team.since)}, ${al.machine}, directly, ${al.rtt} ms`),key:'pl:alice',c:[{x:xa,y:yA+14,al:'l'}],short:[h('b',{},'alice'),` ${C.hm(T.team.since)}, ${al.machine}`]});
 /* you: your own strand from your first opening; at the minute you joined a hair ties it to alice's */
 const sd=`M${xo} ${Ys}H${xN}`;B.push(D.halo(sd,14,0),P('me',sd,mc,8,{who:me}));
 B.push(P('in',`M${Math.max(xa,xj-40)} ${yA}C${xj-14} ${yA} ${xj-18} ${Ys} ${xj} ${Ys}`,'var(--bar)',2));Fr.push(dot('knot',xj,Ys,'var(--bg)',2.6));
 labs.push({e:h('span',{cls:'f1nm'},me),key:'nm:me',c:[{x:xo-12,y:Ys,al:'r',my:'m'},{x:xo,y:Ys-40,al:'l'},{x:xo,y:Ys+14,al:'l'}]});
 labs.push({e:ev('acme',`${C.hm(T.team.joined)}, let in by ${T.team.by}`),key:'team',c:[{x:xj+8,y:Ys-36,al:'l'},{x:xj+8,y:Ys+12,al:'l'},{x:xj-8,y:Ys+12,al:'r'}],short:[h('b',{},'acme'),` ${C.hm(T.team.joined)}`]});
 if(al.compared)Fr.push(sv('circle',{cx:X(al.compared),cy:yA,r:9,style:`fill:none;stroke:${mc};stroke-width:2.4`,'data-k':'cmp:alice'}));
 /* your agents, as on alice's page */
 const nA=ags.length;ags.forEach((a,i)=>{const y=Ys-(nA-i)*c.agS-4,xf=X(a.found),con=a.state!=='found';
  if(!con){const end=xN-22;B.push(P('ag:'+a.id,`M${xf} ${y}H${end-50}C${end-18} ${y} ${end-4} ${Ys-26} ${end} ${Ys-14}`,'var(--bar)',2))}
  else{const land=X(a.at),L2=60,xc=Math.max(xf+4,land-L2);B.push(P('ag:'+a.id+':h',`M${xf} ${y}H${xc}`,'var(--bar)',2),P('ag:'+a.id,`M${xc} ${y}C${xc+L2*.6} ${y} ${land-L2*.45} ${Ys} ${land} ${Ys}`,mc,3.5))}
  labs.push({e:h('span',{cls:'f1ag'},h('b',{},a.name)),key:'agl:'+a.id,c:[{x:xf-10,y,al:'r',my:'m'},{x:xf,y:y-26,al:'l'}]})});
 if(proj)labs.push({e:ev(proj.name,proj.repos.join(', '),'p'),key:'proj',c:[{x:xp+8,y:Ys-38,al:'l'},{x:xp-8,y:Ys-38,al:'r'}],short:[h('b',{},proj.name)]});
 if(ses)labs.push({e:h('span',{cls:'f1ev s'},h('b',{},ses.label),h('small',{},`alice\u2019s ${ses.agent}, ${ses.folder}`)),key:'sessl',c:[{x:xs,y:Ys-70,al:'l'},{x:xs-8,y:Ys-70,al:'r'},{x:xN,y:Ys-70,al:'r'}],short:[h('b',{},ses.label)]});
 c.bottom=yA+56}

/* the first screen: the tip forks into the two ways */
function forkAt(c,right){const{xN,Ys,mc,svg,dw}=c;let pu,pd,bu,bd;
 if(right){const ex=xN+64,yu=Ys-92,yd=Ys+92;pu=P('fk:u',D.curve(xN,Ys,ex,yu,.6),'var(--bar)',2);pd=P('fk:d',D.curve(xN,Ys,ex,yd,.6),'var(--bar)',2);bu=[ex+16,yu];bd=[ex+16,yd]}
 else{const ex=xN+30,yu=Ys+84,yd=Ys+172;pu=P('fk:u',`M${xN} ${Ys}C${xN+20} ${Ys} ${xN+12} ${yu} ${ex} ${yu}`,'var(--bar)',2);pd=P('fk:d',`M${xN} ${Ys}C${xN+20} ${Ys} ${xN+12} ${yd} ${ex} ${yd}`,'var(--bar)',2);bu=[ex+14,yu];bd=[ex+14,yd]}
 svg.append(pu,pd);
 const mk=(t,s,[x,y],p,go,first)=>{const b=h('button',{cls:'fork','data-first':first?1:null,'data-go':go},h('b',{},t),h('span',{},s));D.at(b,x,y);
  const on=()=>{p.style.stroke=mc;p.style.strokeWidth=8},off=()=>{p.style.stroke='var(--bar)';p.style.strokeWidth=2};b.onmouseenter=b.onfocus=on;b.onmouseleave=b.onblur=off;return b};
 dw.append(mk('Start a team','and send the link to the people you work with',bu,pu,'name',1),mk('Join a team','with a link someone sent you, or four words',bd,pd,'b-paste'))}

/* what a screen reader hears for the drawing: the same facts, in order */
F.alt=T=>{const s=[`The drawing: ${T.me}, on ${T.machine}, since ${C.hm(T.opened)}.`];
 if(T.past)s.push(`In ${T.past.name} from ${C.hm(T.past.since)} to ${C.hm(T.past.until)}.`);
 if(T.team)s.push(`${T.team.name} since ${C.hm(T.team.joined||T.team.since)}.`);
 for(const a of T.agents||[])s.push(a.state==='connected'?`${a.name} connected at ${C.hm(a.at)}.`:a.state==='unfinished'?`${a.name} connected at ${C.hm(a.at)}, one step left in ${a.name}.`:a.on?`${a.name} found.`:`${a.name} left out.`);
 if(T.link)s.push(T.link.copied?`Link copied at ${C.hm(T.link.copied)}.`:'Link ready.');
 for(const p of T.people||[])s.push(`${p.name} ${p.first?'started it':'joined'} at ${C.hm(p.joined)} on ${p.machine}${p.compared?`, words compared at ${C.hm(p.compared)}`:''}.`);
 if(T.project)s.push(`Project ${T.project.name}, ${T.project.repos.join(', ')}.`);
 if(T.session)s.push(`Session ${T.session.label} since ${C.hm(T.session.at)}.`);
 s.push(`Now ${C.hm(T.now)}.`);return s.join(' ')};
}
