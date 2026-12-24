'use strict';
/* The first minutes: the Team page, drawn as it comes true.
   From the first second the screen has the Team page's own parts in the Team page's own places: one strand per person
   on a clock that ends at now, each name right of now, and black only for what waits for you. The clock runs from the
   first opening of Huddle on this computer, so the first minutes fill the width. Every step that comes true is drawn
   at the minute it did: your agents' hooks settle into your strand, the person you let in leaves your strand, a
   stitch where you compared words and where you made a project together, and at last one rope where you are in one
   session. The one next step is always the same mark: a black open ring after now, where the strands it is about
   would meet, with its sentence and its one button beside it. Before there is a team, your strand comes in from the
   left and forks, as on the approved Start page. */
{
const C=HUD.core,D=HUD.draw,{h,sv}=C,DATA=HUD.data,EV=DATA.EV,MIN=60000;
const F={};HUD.first=F;
const COLS={alice:0,bob:1,mia:3,theo:5};
const col=n=>`var(--p${COLS[n]??2})`;F.col=col;
const hm=C.hm;

/* ---------- what is true at each state ---------- */
const LV={first:0,'name-empty':1,name:1,'name-bad':1,relay:2,'relay-here':2,'relay-own':2,'relay-own-testing':2,'relay-own-ok':2,'relay-own-key':2,'relay-own-bad':2,'relay-none':2,
 working:3,restart:3.5,fail:3.5,started:4,'agents-out':4,'agents-code':4,'agents-cancelled':4,'agents-limit':4,'agents-nowin':5,'agents-none':5,
 link:5,'link-words':5,waiting:6,'waiting-later':6,'link-new':6,arrived:7,compare:8,'compare-code':8,'compare-not':8,compared:9,'project-name':10,'project-code':10,
 'project-made':11,'session-code':12,'session-live':13,together:14,left:15,'taken-out':15,
 'b-first':0,'b-paste':1,'b-not-link':1,'b-read':2,'b-words':2,'b-taken':2,'b-old':2,'b-used':2,'b-unanswered':2,'b-offline':2,'b-other':2,'b-joining':3,'b-restart':3.5,
 'b-joined':4,'b-compare':5,'b-compared':6,'b-agents-code':7,'b-added':8,'b-session':9,'b-together':10};
F.truth=st=>{const{k,who,now,ui:u}=st,lv=LV[k],A=who==='alice';
 const T={k,who,now,u,lv,me:who,other:A?'bob':'alice',machine:A?'alice-laptop':'bob-desktop',opened:A?EV.aOpened:EV.bOpened,agents:[],people:[]};
 if(A){
  T.pre=lv<4;
  if(!T.pre){T.team={name:'acme',since:EV.since}
   if(!u.none){const out=u.out||['gemini'];T.agents=DATA.AGENTS.alice.map(a=>({...a,state:lv>=5&&!u.nowin?a.state:u.nowin?'nowin':out.includes(a.id)?'out':'found',at:EV.aConnected}))}
   if(lv>=5&&lv<7)T.link={copied:lv>=6?EV.copied:null,words:u.words||null,renewed:u.renewed||null};
   if(lv>=7)T.people=[{name:'bob',machine:'bob-desktop',joined:EV.bJoined,how:'directly, 7 ms'}];
   if(lv>=9)T.compared=EV.compared;
   if(lv>=11)T.project={name:'billing',at:EV.project};
   if(lv>=13)T.session={at:EV.session,title:'Make refunds idempotent',where:'billing',in:lv>=14?EV.bIn:null};
   if(lv===15)T.past={until:DATA.t(39,30),out:!!u.out}}}
 else{
  T.pre=lv<4;
  if(!T.pre){T.team={name:'acme',since:EV.since};T.joined=EV.bJoined;
   T.people=[{name:'alice',machine:'alice-laptop',joined:EV.since}];
   T.agents=DATA.AGENTS.bob.map(a=>({...a,state:lv>=8?'connected':'found',at:EV.bConnected}));
   if(lv>=6)T.compared=EV.compared;
   if(lv>=8)T.project={name:'billing',at:EV.project+30000};
   if(lv>=9)T.session={at:EV.session,title:'Make refunds idempotent',where:'billing',host:'alice',in:lv>=10?EV.bIn:null}}}
 return T};

/* ---------- the minutes ----------
   Linear in time from the first opening to now; a pause longer than four minutes (a friend who opens the link two
   hours later) is drawn as a fine line and a short gap, so that it does not squeeze the minutes around it. */
const PAUSE=4*MIN;
F.scale=(times,now,a,b,gapW=44)=>{const ts=[...new Set(times.filter(x=>x!=null&&x<=now))].sort((x,y)=>x-y);if(!ts.length||ts.at(-1)<now)ts.push(now);
 const segs=[];for(let i=1;i<ts.length;i++){const d=ts[i]-ts[i-1];if(d>0)segs.push({t0:ts[i-1],t1:ts[i],gap:d>PAUSE})}
 const nGap=segs.filter(s=>s.gap).length,lin=segs.filter(s=>!s.gap).reduce((s,x)=>s+x.t1-x.t0,0),px=Math.max(0,(b-a)-nGap*gapW),kk=lin>0?px/lin:0;
 let x=a;for(const s of segs){s.x0=x;x+=s.gap?gapW:(s.t1-s.t0)*kk;s.x1=x}
 const X=t=>{if(t==null||t>=now)return b;if(t<=ts[0])return a;for(const s of segs)if(t<=s.t1)return s.gap?s.x0+(t-s.t0)/(s.t1-s.t0)*gapW:s.x0+(t-s.t0)*kk;return b};
 return{X,segs,k:kk,a,b,t0:ts[0],now,gaps:segs.filter(s=>s.gap)}};

/* ---------- small drawing helpers ---------- */
let KEYS;
const P=(key,d,c,w,o={})=>{const p=D.fibre(d,c,w,o);p.dataset.k=key;if(o.noink)p.dataset.noink=1;return p};
const dot=(key,x,y,c,r=4)=>sv('circle',{cx:x,cy:y,r,style:`fill:${c}`,'data-k':key});
const knot=(key,x,y)=>{const e=sv('circle',{cx:x,cy:y,r:4,class:'tm-knot'});e.dataset.k=key;return e};
const cut=(key,x,y,s=8)=>{const e=sv('line',{x1:x,x2:x,y1:y-s,y2:y+s,class:'tm-cut'});e.dataset.k=key;return e};
const ring=(key,x,y,c,r=5,cls='')=>{const e=D.ring(x,y,c,r);e.dataset.k=key;if(cls)e.setAttribute('class',cls);return e};
const blackRing=(key,x,y)=>{const e=sv('circle',{cx:x,cy:y,r:6.5,class:'f1ring'});e.dataset.k=key;return e};
/* the one curve that leaves a line and settles on another (as settle9 on the Team page) */
const settle=(x1,y1,x2,y2)=>D.curve(x1,y1,x2,y2,.55);
const vdrop=(x1,y1,x2,y2)=>`M${x1} ${y1}C${x1} ${y1+(y2-y1)*.7} ${x1+(x2-x1)*.25} ${y2} ${x2} ${y2}`;
const ribbon=pts=>HUD.clock.ribbon(pts,{});

/* ---------- placing small words against the ink ---------- */
const inkOf=svg=>{const pts=[];for(const p of svg.querySelectorAll('path,circle,line')){if(p.dataset.noink)continue;const sw=parseFloat(p.style.strokeWidth||getComputedStyle(p).strokeWidth||2)/2+4;
  if(p.tagName==='circle'){pts.push([+p.getAttribute('cx'),+p.getAttribute('cy'),+p.getAttribute('r')+sw]);continue}
  if(p.tagName==='line'){const x1=+p.getAttribute('x1'),y1=+p.getAttribute('y1'),x2=+p.getAttribute('x2'),y2=+p.getAttribute('y2'),n=Math.ceil(Math.hypot(x2-x1,y2-y1)/4)+1;for(let i=0;i<=n;i++)pts.push([x1+(x2-x1)*i/n,y1+(y2-y1)*i/n,sw]);continue}
  let L=0;try{L=p.getTotalLength()}catch(e){}const fill=p.style.fill&&p.style.fill!=='none';for(let s=0;s<=L;s+=3){const q=p.getPointAtLength(s);pts.push([q.x,q.y,fill?4:sw])}}return pts};
F.inkOf=inkOf;
const hits=(r,pts)=>pts.some(([x,y,w])=>x+w>r.l&&x-w<r.r&&y+w>r.t&&y-w<r.b);
const over=(r,rs)=>rs.some(q=>r.l<q.r+8&&r.r>q.l-8&&r.t<q.b+2&&r.b>q.t-2);
/* each label: {e, key, c:[{x,y,al:'l'|'r'|'c',my:'t'|'m'|'b'}], short:[nodes], opt} */
function place(st,svg,labs,taken,maxR){const ink=inkOf(svg);
 for(const L of labs){L.e.classList.add('f1lab');L.e.dataset.k=L.key;st.append(L.e);
  const tryAt=()=>{const w=L.e.offsetWidth,hh=L.e.offsetHeight;for(const c of L.c){const x=c.al==='r'?c.x-w:c.al==='c'?c.x-w/2:c.x,y=c.my==='m'?c.y-hh/2:c.my==='b'?c.y-hh:c.y,r={l:x,r:x+w,t:y,b:y+hh};
    if(x<0||x+w>maxR||y<0)continue;if(!hits(r,ink)&&!over(r,taken))return{x,y,r}}return null};
  let ok=tryAt();if(!ok&&L.short){L.e.replaceChildren(...L.short);ok=tryAt()}
  if(!ok){L.e.remove();continue}
  D.at(L.e,ok.x,ok.y);taken.push(ok.r)}}

/* ---------- motion ----------
   What was drawn before and is drawn again moves from where it was to where it is (0.6 s). What is new draws itself in
   along its own direction (0.9 s), or fades in if it is words. Nothing moves while idle; under reduced motion nothing
   moves at all. */
const snap=root=>{const m=new Map();for(const e of root.querySelectorAll('[data-k]')){const k=e.dataset.k;if(e.tagName==='path')m.set(k,{d:e.getAttribute('d')});else if(e.tagName==='circle')m.set(k,{cx:e.getAttribute('cx'),cy:e.getAttribute('cy')});else if(e.tagName==='line')m.set(k,{x:+e.getAttribute('x1'),y:+e.getAttribute('y1')});else{const r=e.getBoundingClientRect();m.set(k,{l:r.left,t:r.top+root.ownerDocument.scrollingElement.scrollTop})}}return m};
function morph(root,old){if(!old||C.still.matches)return;const moves=[];
 for(const e of root.querySelectorAll('[data-k]')){const k=e.dataset.k,o=old.get(k);
  if(!o){if(e.tagName==='path'&&(!e.style.fill||e.style.fill==='none')&&!e.style.strokeDasharray){const L=e.getTotalLength();if(L>2){e.style.setProperty('--len',L);e.classList.add('f1in')}}else e.classList.add('f1new');continue}
  if(e.tagName==='path'){const nd=e.getAttribute('d');if(o.d!==nd){e.style.transition='none';e.style.d=`path("${o.d}")`;moves.push(()=>{e.style.transition='';e.style.d=`path("${nd}")`})}}
  else if(e.tagName==='circle'){const cx=e.getAttribute('cx'),cy=e.getAttribute('cy');if(o.cx!==cx||o.cy!==cy){e.style.transition='none';e.style.cx=o.cx+'px';e.style.cy=o.cy+'px';moves.push(()=>{e.style.transition='';e.style.cx=cx+'px';e.style.cy=cy+'px'})}}
  else if(e.tagName==='line'){const dx=o.x-e.getAttribute('x1'),dy=o.y-e.getAttribute('y1');if(dx||dy){e.style.transition='none';e.style.transform=`translate(${dx}px,${dy}px)`;moves.push(()=>{e.style.transition='';e.style.transform=''})}}
  else{const r=e.getBoundingClientRect(),dx=o.l-r.left,dy=o.t-(r.top+document.scrollingElement.scrollTop);if(Math.abs(dx)>1||Math.abs(dy)>1){e.style.transition='none';e.style.transform=`translate(${dx}px,${dy}px)`;moves.push(()=>{e.style.transition='';e.style.transform=''})}}}
 root.getBoundingClientRect();requestAnimationFrame(()=>requestAnimationFrame(()=>moves.forEach(f=>f())))}

/* ---------- the screen ---------- */
F.moved=false;let PREV=null;
F.render=(st,root)=>{const T=F.truth(st),W=root.clientWidth-parseFloat(getComputedStyle(root).paddingLeft)-parseFloat(getComputedStyle(root).paddingRight);
 const mode=W>=980?'wide':W>=560?'mid':'narrow';T.mode=mode;
 const old=PREV;
 const Wd=HUD.firstWords(T);
 const sec=h('section',{id:'start',cls:'f1 '+mode+(T.pre?' pre':' in'),'aria-labelledby':'f1h'});
 sec.append(h('p',{cls:'mark'},T.team&&!T.past?h('b',{},T.team.name):h('b',{},'Huddle'),h('span',{},T.team&&!T.past?Wd.count:`On this computer, ${T.machine}`)));
 if(T.pre)sec.append(h('h1',{cls:'lede',id:'f1h',tabindex:-1},Wd.h1),Wd.lede?h('p',{cls:'lede2'},Wd.lede):null);
 else sec.append(h('h1',{cls:'tm-lede f1lede',id:'f1h',tabindex:-1},Wd.h1,Wd.lede?h('span',{},' '+Wd.lede):null));
 const step=HUD.firstStep(T,Wd);
 /* narrower than 980 in a team: the step stands under the headline, as the Team page's waits do */
 const flow=!T.pre&&mode!=='wide'&&step;
 if(flow){step.classList.add('f1flow');sec.append(step)}
 const stage=h('div',{cls:'f1stage'});sec.append(stage);
 sec.append(h('p',{cls:'sr'},F.alt(T)));
 root.replaceChildren(sec);
 if(T.pre)drawPre(T,stage,step,W,mode);else drawIn(T,stage,flow?null:step,W,mode,Wd,flow?step:null);
 if(F.moved)morph(sec,old);PREV=snap(sec);F.moved=false;
 return T};

/* ---------- before the team: your strand comes in from the left and forks ---------- */
function drawPre(T,stage,step,W,mode){const me=T.me,mc=col(me),wide=mode==='wide',narrow=mode==='narrow';
 const tipX=wide?Math.round(W*.36):narrow?96:Math.round(W*.3),wayX=tipX+(wide?150:narrow?22:70);
 const svg=D.svg(W,10);stage.append(svg);
 const nm=['first','b-first'].includes(T.k)?D.field('mid f1me','Your name',{value:me,max:32}):h('span',{cls:'f1nm'},me);if(nm.tagName==='INPUT')nm.style.setProperty('--mine',mc);
 const nmBox=h('div',{cls:'f1you'},nm,['first','b-first'].includes(T.k)&&!narrow?h('small',{},'Your name. Teammates see it.'):null);nmBox.dataset.k='name:'+me;stage.append(nmBox);
 step.classList.add('f1step','pre');stage.append(step);D.at(step,wayX,0,{w:W-wayX});
 /* where your strand runs: level with the middle of the first way (wide), or with the first line of the step */
 const ties=[...step.querySelectorAll('[data-tie]')],first=ties[0];
 const midOf=e=>{let y=0;for(let x=e;x&&x!==stage;x=x.offsetParent)y+=x.offsetTop;return{y:y+e.offsetHeight/2,x:(()=>{let xx=0;for(let x=e;x&&x!==stage;x=x.offsetParent)xx+=x.offsetLeft;return xx})(),h:e.offsetHeight,w:e.offsetWidth}};
 const blockH=step.offsetHeight,avail=Math.max(320,(HUD.vh||innerHeight)-stage.getBoundingClientRect().top-24);
 let Ys;
 if(narrow){Ys=64;D.at(step,wayX,Ys+34,{w:W-wayX})}
 else{const span=ties.length>1?midOf(ties.at(-1)).y-midOf(ties[0]).y:0;let top=Math.max(0,Math.round((avail-blockH)/2));Ys=top+midOf(ties[0]).y+span/2;
  if(T.k==='first'||T.k==='b-first'||T.k==='left'){Ys=top+(midOf(ties[0]).y+midOf(ties.at(-1)).y)/2}
  else Ys=top+midOf(ties[0]).y+Math.min(90,span/2);
  Ys=Math.max(Ys,70);D.at(step,wayX,Ys-(Ys-top));step.style.top=top+'px'}
 const stTop=parseFloat(step.style.top);
 /* your strand */
 svg.append(P('me',`M3 ${Ys}H${tipX}`,mc,6));
 D.at(nmBox,0,Ys-nmBox.querySelector('.f1nm,.f9').offsetHeight-14);
 if(nmBox.querySelector('small'))nmBox.querySelector('small').style.marginTop=(32)+'px';
 /* ties from the tip, or from the team's name, to what can be chosen */
 const pt=e=>{const m=midOf(e);return{x:m.x,y:m.y,w:m.w,h:m.h}};
 let teamPt=null;const T0=step.querySelector('[data-tie^=team-name]');
 for(const e of ties){const kind=e.dataset.tie,p=pt(e),k='tie:'+(e.dataset.key||e.textContent.slice(0,18));
  if(kind==='team-name'){teamPt={x:p.x-14,y:p.y+p.h/2-4};svg.append(P(k,settle(tipX,Ys,p.x-14,p.y+p.h/2-4),mc,6));if(T.u.cut){svg.append(cut('cut',p.x-14,p.y+p.h/2-4))}continue}
  if(kind==='tip')svg.append(P(k,settle(tipX,Ys,p.x-12,p.y),'var(--bar)',1.5));
  if(kind==='tip-ink')svg.append(P(k,settle(tipX,Ys,p.x-12,p.y),mc,6));
  if(kind==='team'||kind==='team-ink'){const s=teamPt||{x:wayX-14,y:Ys};svg.append(P(k,vdrop(s.x+8,s.y+14,p.x-8,p.y),kind==='team-ink'?mc:'var(--bar)',kind==='team-ink'?3:1.5))}
  if(kind==='ghost'){/* a computer the link names: a grey hair under its name to an open ring, or to a cut */const gy=p.y+p.h/2+9,gx=Math.min(W-14,p.x+Math.max(260,p.w+40));svg.append(P(k,`M${p.x} ${gy}H${gx-6}`,'var(--bar)',1.5));if(e.dataset.end==='cut')svg.append(cut(k+'c',gx,gy,7));else svg.append(ring(k+'r',gx,gy,'var(--off)',4.4))}
  if(kind==='ring'){/* the one next step: your strand leans into a black open ring beside its button */const rx=p.x-26;svg.append(P(k,settle(tipX,Ys,rx-7,p.y),'var(--bar)',1.5));svg.append(blackRing(k+'r',rx,p.y))}
  if(kind==='wait'){const rx=p.x-26;svg.append(P(k,settle(tipX,Ys,rx-6,p.y),'var(--bar)',1.5));svg.append(ring(k+'r',rx,p.y,'var(--off)',5,T.u.pulse?'f1pulse':''))}
  if(kind==='stop'){const rx=p.x-26;svg.append(P(k,settle(tipX,Ys,rx-12,p.y),'var(--bar)',1.5));svg.append(cut(k+'c',rx-6,p.y,7))}}
 const Hh=Math.max(Ys+80,stTop+step.offsetHeight+30,narrow?0:avail);svg.setAttribute('height',Hh);stage.style.height=Hh+'px'}

/* ---------- in a team: the Team page's rows on the minutes since the first opening ---------- */
function drawIn(T,stage,step,W,mode,Wd,flowStep){const wide=mode==='wide',narrow=mode==='narrow',me=T.me,mc=col(me);
 const nameW=wide?Math.min(430,Math.round(W*.31)):narrow?118:214,fan=wide?72:narrow?30:44;
 const nameX=W-nameW,nowX=nameX-fan;
 /* rows, oldest member first: on alice's page You and then bob, on bob's page alice and then You */
 const rows=T.who==='alice'?[{n:me,me:true,start:T.opened,since:T.team.since},...T.people.map(p=>({n:p.name,start:p.joined,p}))]:[...T.people.map(p=>({n:p.name,start:p.joined,p})),{n:me,me:true,start:T.opened,since:T.joined}];
 const meRow=rows.find(r=>r.me),oth=rows.find(r=>!r.me);
 /* the agents' hooks: their names sit before the clock starts */
 /* at 400 the hooks are drawn only while they are the subject; after that the row's words carry them */
 const agSubject=T.who==='alice'?T.lv<7:['b-compared','b-agents-code','b-added'].includes(T.k);
 const ags=narrow&&!agSubject?[]:(T.agents||[]),agLab=ags.map(a=>h('button',{cls:'f1ag'+(a.state==='out'?' off':''),'aria-pressed':String(a.state!=='out'),'aria-label':`${a.name}: ${a.state==='out'?'left out. Press to include':a.state==='found'?'included. Press to leave out':a.state}`,disabled:['found','out'].includes(a.state)?null:'disabled'},narrow?a.short:a.name));
 agLab.forEach(e=>stage.append(e));const gut=ags.length?Math.max(...agLab.map(e=>e.offsetWidth))+(narrow?10:16):0;
 const x0=gut,svg=D.svg(W,10);stage.prepend(svg);
 /* the clock */
 const times=[T.opened,T.team.since,T.joined,...rows.map(r=>r.start),T.link?.copied,T.link?.renewed,T.compared,T.project?.at,T.session?.at,T.session?.in,T.past?.until,ags.length&&ags[0].state!=='found'&&ags[0].state!=='out'&&ags[0].state!=='nowin'?ags[0].at:null];
 const S=F.scale(times,T.now,x0+3,nowX,narrow?30:44),X=S.X;
 /* the name column: one block per row, the step between the rows it is about */
 const nb=r=>{const isMe=r.me,b=h('div',{cls:'f1row'+(isMe?' me':'')},h('b',{},isMe?'You':r.n),h('span',{},' '+HUD.firstPhrase(T,r,mode)));const sub=HUD.firstSub(T,r,mode);if(sub)b.append(h('small',{},sub));b.dataset.k='row:'+r.n;stage.append(b);D.at(b,nameX,0,{w:nameW});return b};
 const blocks=rows.map(nb);
 if(step){step.classList.add('f1step');stage.append(step);D.at(step,nameX,0,{w:nameW})}
 const where=HUD.firstWhere(T);/* 'above-me', 'below-me', 'between', 'tip' */
 const order=[];rows.forEach((r,i)=>{if(step&&where==='above-me'&&r.me)order.push('step');order.push(i);if(step&&where==='below-me'&&r.me)order.push('step');if(step&&(where==='between'||where==='tip')&&i===0&&rows.length>1)order.push('step')});
 if(step&&(where==='between'||where==='tip')&&rows.length===1)order.push('step');
 /* room above the first row: the axis, the hooks above you when you are first, a session's words */
 const HP=narrow?24:26,hooksH=ags.length?ags.length*HP+16:0,axisH=34;
 const sessTop=T.session&&(T.session.in?false:meRow===rows[0])?58:0,joinLab=oth&&T.who==='alice'?0:0;
 let top=axisH+Math.max(30,(meRow===rows[0]?hooksH:0)+12,sessTop+12);
 const gap0=wide?40:28;
 const H=e=>e==='step'?step.offsetHeight:blocks[e].offsetHeight;
 /* between two rows there must be room for the hooks of the lower one, the rope and its words */
 const minGap=(a,b)=>{let g=gap0;if(typeof b==='number'&&rows[b].me&&b>0)g=Math.max(g,hooksH+22);if(T.session&&T.session.in&&typeof a==='number'&&a===0&&rows.length>1)g=Math.max(g,74);if(T.compared||T.project)g=Math.max(g,wide?54:40);return g};
 let natural=top;order.forEach((e,i)=>{natural+=H(e);if(i<order.length-1)natural+=minGap(e,order[i+1])});
 const avail=(HUD.vh||innerHeight)-stage.getBoundingClientRect().top-28;
 let extra=Math.max(0,avail-natural-20);const nGaps=Math.max(1,order.length-1),perGap=Math.min(wide?26:16,extra*.5/nGaps);extra-=perGap*nGaps;top+=Math.min(extra*.3,wide?72:28);
 let y=top;const rowY=[],pos={};
 order.forEach((e,i)=>{const hh=H(e);if(e==='step'){pos.step=y;step.style.top=y+'px'}else{blocks[e].style.top=y+'px';rowY[e]=y+15}y+=hh;if(i<order.length-1)y+=minGap(e,order[i+1])+perGap});
 const Hh=Math.max(y+(oth&&T.who==='alice'?46:30),narrow?0:avail);svg.setAttribute('height',Hh);stage.style.height=Hh+'px';
 const meI=rows.indexOf(meRow),meY=rowY[meI],othI=oth?rows.indexOf(oth):-1,othY=oth?rowY[othI]:null;
 /* axis and the now line */
 const ax=h('div',{cls:'f1axis'});stage.append(ax);drawAxis(ax,S,T,nowX,narrow,x0);
 const lineEnd=Math.min(Hh-10,y+16);svg.append(sv('line',{x1:nowX,x2:nowX,y1:axisH-6,y2:lineEnd,class:'tm-now','data-noink':1}));
 for(const g of S.gaps){const gx=(g.x0+g.x1)/2;svg.append(sv('line',{x1:gx,x2:gx,y1:axisH-6,y2:lineEnd,class:'tm-gap','data-noink':1}))}
 const labs=[],endX=nameX-14;
 /* ----- each person's strand ----- */
 const sess=T.session,rope=sess&&sess.in,ropeY=rope?(rowY[0]+rowY[1])/2:null,hostY=sess?(T.who==='alice'?meY:rowY[0]):null;
 const laneTop=rope?ropeY-6:null,laneBot=rope?ropeY+8:null;
 for(const[i,r]of rows.entries()){const ry=rowY[i],c=col(r.n),xs=X(r.start);
  const isHost=sess&&((T.who==='alice'&&r.me)||(T.who==='bob'&&!r.me));
  if(T.past){/* the team you left: strands end in a cut where this computer stopped seeing them */const xu=X(T.past.until);
   svg.append(P('s:'+r.n,`M${xs} ${ry}H${xu-6}`,c,5));svg.append(cut('cut:'+r.n,xu,ry));if(r.me)svg.append(P('s2:'+r.n,`M${xu+6} ${ry}H${endX}`,c,5));else svg.append(P('h2:'+r.n,`M${xu+6} ${ry}H${endX}`,'var(--life)',1.5));continue}
  if(isHost&&sess){/* the host's strand swells into the session: thick lane on top of the rope */
   const xs2=X(sess.at),xj=rope?X(sess.in):null,pts=[];const yAt=x=>{if(!rope)return ry;if(x<xj-64)return ry;if(x<xj)return ry+(laneTop-ry)*HUD.clock.sst((x-(xj-64))/64);if(x<=nowX)return laneTop;return laneTop+(ry-laneTop)*HUD.clock.sst((x-nowX)/Math.max(1,endX-nowX))};
   const wAt=x=>x<xs2-18?5:x<xs2?5+9*HUD.clock.sst((x-(xs2-18))/18):x<=nowX?14:14-9*HUD.clock.sst((x-nowX)/Math.max(1,endX-nowX));
   for(let x=xs;x<=endX;x+=2)pts.push({x,y:yAt(x),w:wAt(x)});pts.push({x:endX,y:ry,w:5});
   const rb=sv('path',{d:HUD.clock.ribbon(pts,{}),style:`fill:${c}`});rb.dataset.k='s:'+r.n;svg.append(rb);
   if(T.who==='bob'&&!r.me){/* alice was in acme before this page knew of it: from the team's start */}
   continue}
  if(rope&&!isHost){/* the guest comes into the rope over 42 px and lies under the host's lane */const xj=X(sess.in);
   const head=T.who==='alice'?settle(X(r.start),meY,X(r.start)+40,ry):`M${xs} ${ry}`,g0=Math.min(xj-24,Math.max(xj-64,(T.who==='alice'?X(r.start)+40:xs)+10));svg.append(P('s:'+r.n,head+`H${g0}`+settle(g0,ry,xj,laneBot).replace(/^M[^C]*/,'')+`H${nowX}`+settle(nowX,laneBot,endX,ry).replace(/^M[^C]*/,''),c,5));
   svg.append(ring('in:'+r.n,xj,laneBot,c,4.6));continue}
  if(!r.me&&T.who==='alice'){/* someone you let in: their strand leaves yours at the minute they came */const xj=X(r.start);svg.append(P('s:'+r.n,settle(xj,meY,xj+40,ry)+`H${endX}`,c,5))}
  else svg.append(P('s:'+r.n,`M${xs} ${ry}H${endX}`,c,5))}
 /* the minute the team began, on your strand (or on alice's, on bob's page) */
 {const tr=T.who==='alice'?meY:rowY[0],tx=X(T.team.since);if(T.who==='alice'&&tx>X(T.opened)+6){svg.append(knot('since',tx,tr));labs.push({key:'l:since',e:h('span',{cls:'f1sm'},h('b',{},T.team.name),' began'),c:[{x:tx,y:tr+12,al:'c',my:'t'},{x:tx+8,y:tr+12,al:'l',my:'t'},{x:tx-8,y:tr-12,al:'r',my:'b'}],short:[h('b',{},T.team.name)]})}}
 /* bob's page: alice-laptop let this computer in, a fine line of your colour from alice's strand to yours */
 if(T.who==='bob'){const xj=X(T.joined);svg.append(ring('letin-r',xj,rowY[0],mc,3.6));svg.append(P('letin',settle(xj,rowY[0]+4,xj+38,meY-3),mc,2));
  labs.push({key:'l:letin',e:h('span',{cls:'f1sm'},'let in by ',h('b',{},'alice-laptop')),c:[{x:xj-10,y:rowY[0]+12,al:'r',my:'t'},{x:xj+46,y:(rowY[0]+meY)/2,al:'l',my:'m'},{x:xj-10,y:meY-12,al:'r',my:'b'}],short:[h('b',{},'let in')]})}
 if(T.who==='alice'&&oth){const xj=X(oth.start);labs.push({key:'l:letin',e:h('span',{cls:'f1sm'},h('b',{},oth.p.machine),' ',oth.p.how),c:[{x:xj+48,y:othY-12,al:'l',my:'b'},{x:xj-8,y:othY+12,al:'r',my:'t'},{x:xj+48,y:othY+12,al:'l',my:'t'}],short:[h('b',{},oth.p.machine)]})}
 /* ----- the agents' hooks: grey while they are only found; settled into your strand from the minute they connected ----- */
 ags.forEach((a,i)=>{const hy=meY-22-HP*(ags.length-1-i),lab=agLab[i];D.at(lab,0,hy-lab.offsetHeight/2);lab.dataset.k='ag:'+a.id;
  if(a.state==='connected'||a.state==='unfinished'){const xa=Math.max(x0+(narrow?52:70),X(a.at)-26*(ags.length-1-i)),k='ag:'+a.id;
   svg.append(P(k+':h',`M${x0} ${hy}H${xa-34}`,'var(--bar)',1.5));
   if(a.state==='connected')svg.append(P(k+':in',settle(xa-34,hy,xa+8,meY-2),mc,2.4));
   else{svg.append(P(k+':in',settle(xa-34,hy,xa-4,meY-12),mc,2.4));svg.append(ring(k+':r',xa+1,meY-12,mc,4.2))}}
  else if(a.state!=='out'){const reach=a.state==='found'&&HUD.firstWhere(T)==='above-me';svg.append(P('ag:'+a.id+':h',`M${x0} ${hy}H${reach?nowX:a.state==='nowin'?nowX-6:nowX}`,'var(--bar)',1.5));
   if(a.state==='nowin')svg.append(cut('ag:'+a.id+':c',nowX,hy,6));
   if(reach)a._lean=[nowX,hy]}});
 /* ----- stitches: two people met at that minute ----- */
 const stitch=(key,t,txt,short)=>{if(!oth||rope&&t>=sess.in)return;const sx=X(t),ya=Math.min(meY,othY)+5,yb=Math.max(meY,othY)-5;svg.append(sv('line',{x1:sx,x2:sx,y1:ya,y2:yb,class:'tm-file','data-k':key}));svg.append(knot(key+'a',sx,ya-2));svg.append(knot(key+'b',sx,yb+2));
  labs.push({key:'l:'+key,e:h('span',{cls:'f1sm'},...txt),c:[{x:sx+9,y:(ya+yb)/2,al:'l',my:'m'},{x:sx-9,y:(ya+yb)/2,al:'r',my:'m'},{x:sx+9,y:ya+16,al:'l',my:'t'}],short})};
 if(T.compared)stitch('cmp',T.compared,['words compared'],[h('span',{cls:'f1two'},'words',h('br'),'compared')]);
 if(T.project)stitch('proj',T.project.at,[h('b',{},T.project.name)],null);
 /* ----- the session's words, over the host's stretch ----- */
 if(sess){const sx=X(sess.at),ty=rope?laneTop-12:hostY-12;labs.unshift({key:'l:sess',e:h('span',{cls:'f1sess'},h('b',{},sess.title),h('small',{},sess.where+(T.who==='bob'?', Claude Code on alice-laptop':', Claude Code'))),c:[{x:sx,y:hostY-12,al:'l',my:'b'},{x:sx-30,y:hostY-12,al:'l',my:'b'},{x:sx,y:ty,al:'l',my:'b'},{x:nowX-4,y:ty,al:'r',my:'b'}],short:[h('b',{},sess.title)]})}
 /* ----- the link: a grey hair from your strand at now, down to the open ring of whoever comes ----- */
 const RX=nowX+fan*.5;
 if(T.link){const ry=pos.step!=null&&step?ringY(step,pos.step):meY+70;
  if(T.link.renewed){const xr=X(T.link.renewed),xo=X(T.link.copied||EV.copied);svg.append(P('oldlink',settle(xo,meY,xo+40,meY+34)+`H${xr-6}`,'var(--bar)',1.5));svg.append(cut('oldcut',xr,meY+34,6));labs.push({key:'l:old',e:h('span',{cls:'f1sm'},'copied ',hm(T.link.copied||EV.copied),', stopped ',hm(T.link.renewed)),c:[{x:xo+48,y:meY+42,al:'l',my:'t'},{x:xr-12,y:meY+42,al:'r',my:'t'}],opt:true})}
  const waiting=!!T.link.copied,x1=T.link.renewed?X(T.link.renewed):waiting?X(T.link.copied):nowX;
  if(waiting){svg.append(P('link',settle(x1,meY,x1+40,ry)+`H${RX-6}`,'var(--bar)',1.5));svg.append(ring('linkring',RX,ry,'var(--off)',5));labs.push({key:'l:copied',e:h('span',{cls:'f1sm'},'link copied ',hm(T.link.renewed||T.link.copied)),c:[{x:x1+48,y:ry-10,al:'l',my:'b'},{x:x1+48,y:ry+10,al:'l',my:'t'}],opt:true})}
  else{svg.append(P('link',settle(nowX-2,meY,RX-7,ry),'var(--bar)',1.5));svg.append(blackRing('ring',RX,ry))}}
 /* ----- the one next step: the strands it is about lean into a black open ring after now ----- */
 else if(HUD.firstWhere(T)&&!T.past){const ry=step&&pos.step!=null?ringY(step,pos.step):flowStep?(where==='above-me'?meY-hooksH/2-14:where==='below-me'?meY+44:(rowY[0]+rowY[1])/2):meY;
  const quiet=HUD.firstQuiet(T);/* waiting on someone else: an open ring in grey, not black */
  const from=[];if(where==='above-me')ags.forEach(a=>{if(a._lean)from.push(a._lean)});if(where==='between'&&!rope){from.push([nowX,rowY[0]],[nowX,rowY[1]])}if(where==='below-me'||where==='tip')from.push([nowX,meY]);if(where==='above-me')from.push([nowX,meY]);
  if(rope)from.length=0;
  from.forEach(([fx,fy],j)=>svg.append(P('lean'+j,settle(fx,fy,RX-7,ry),'var(--bar)',1.5)));
  if(!rope){if(quiet)svg.append(ring('ring',RX,ry,'var(--off)',5.5,T.u.pulse?'f1pulse':''));else svg.append(blackRing('ring',RX,ry))}}
 /* the step's ties, when the step is a fork (after leaving) */
 if(T.past&&step){for(const e of step.querySelectorAll('[data-tie]')){let yy=pos.step,xx=nameX;for(let x=e;x&&x!==step;x=x.offsetParent){yy+=x.offsetTop}svg.append(P('tie:'+e.textContent.slice(0,12),settle(nowX,meY,nameX-10,yy+e.offsetHeight/2),'var(--bar)',1.5))}}
 place(stage,svg,labs,[...blocks,step].filter(Boolean).map(b=>({l:parseFloat(b.style.left),r:parseFloat(b.style.left)+b.offsetWidth,t:parseFloat(b.style.top),b:parseFloat(b.style.top)+b.offsetHeight})).concat(agLab.map(b=>({l:parseFloat(b.style.left),r:parseFloat(b.style.left)+b.offsetWidth,t:parseFloat(b.style.top),b:parseFloat(b.style.top)+b.offsetHeight}))),nowX-4)}
/* the middle of the step's main control, where its ring sits */
const ringY=(step,top)=>{const b=step.querySelector('[data-ring]')||step.querySelector('.k')||step;let y=top;for(let x=b;x&&x!==step;x=x.offsetParent)y+=x.offsetTop;return y+b.offsetHeight/2};
/* the minutes along the top: every 1, 2, 5 or 10 minutes as far apart as reads, now last in black */
function drawAxis(ax,S,T,nowX,narrow,x0){const lab=(x,t,cl)=>{const e=h('span',{cls:'tm-t '+cl},t);ax.append(e);D.at(e,x,0);return e};
 const placed=[],seen=new Set();const add=(x,t,cl)=>{if(seen.has(t))return;const w=t.length*8+8,al=cl.includes('now')?1:cl.includes('st')?0:.5,a=x-w*al,b=a+w;if(placed.some(([p,q])=>a<q+22&&b>p-22))return;placed.push([a,b]);seen.add(t);lab(x,t,cl)};
 add(nowX,hm(T.now),'now en');add(S.a,hm(S.t0),'st');
 const minPx=narrow?54:70,step=[1,2,5,10,15,30,60].find(m=>m*MIN*S.k>=minPx)||60;
 for(const s of S.segs){if(s.gap){add(s.x1,hm(s.t1),'');continue}let t=Math.ceil(s.t0/(step*MIN))*step*MIN;for(;t<s.t1;t+=step*MIN)add(S.X(t),hm(t),'')}}

/* for screen readers: the drawing in words */
F.alt=T=>{if(T.pre)return`The drawing: your strand, ${T.me}, on ${T.machine}.`;const p=[`The drawing, from ${hm(T.opened)} to now, ${hm(T.now)}.`];
 if(T.who==='alice')p.push(`Your strand began when Huddle first opened here; ${T.team.name} began at ${hm(T.team.since)}.`);else p.push(`alice's strand from ${hm(T.team.since)}; yours from ${hm(T.opened)}, let in by alice-laptop at ${hm(T.joined)}.`);
 for(const a of T.agents||[])p.push(`${a.name}: ${a.state==='found'?'found here':a.state==='out'?'left out':a.state==='nowin'?'needs Huddle\u2019s window':a.state==='unfinished'?'one step left':'connected at '+hm(a.at)}.`);
 if(T.who==='alice'&&T.people.length)p.push(`bob joined at ${hm(T.people[0].joined)}.`);if(T.compared)p.push(`Words compared at ${hm(T.compared)}.`);if(T.project)p.push(`${T.project.name} made at ${hm(T.project.at)}.`);if(T.session)p.push(`Session from ${hm(T.session.at)}${T.session.in?`, both in it from ${hm(T.session.in)}`:''}.`);return p.join(' ')};
}
