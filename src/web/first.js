'use strict';
/* The first minutes: the Team page, drawn as it comes true (design/r-first). start.js knows what is true and what can
   be done; this file draws it. From the first second the screen has the Team page's own parts in the Team page's own
   places: one strand per person on a clock that ends at now, each name right of now, and black only for what waits
   for you. The clock runs from the first opening of Huddle on this computer, so the first minutes fill the width.
   Each thing that comes true is drawn at the minute it did: your agents' hooks settle into your strand, the person you
   let in leaves your strand, a stitch where you compared words and where you made a project together, and at last one
   rope where you are in one session. The one next step is always the same mark: a black open ring after now, where
   the strands it is about would meet, with one sentence and one button beside it. Before there is a team, your strand
   comes in from the left and forks, as on the approved Start page.
   T (start.js): {k, starter, pre, now, me, machine, opened, team:{name,since}, joined, by, agents, people, other,
   otherMachine, compared, project, session, link, past, u, read, err}; A: what the buttons do. */
{
const C=HUD.core,D=HUD.draw,{h,sv}=C,MIN=60000,hm=C.hm;
const F={};HUD.first=F;
const col=n=>n?D.col(n):'var(--p0)';F.col=col;

/* ---------- the minutes ----------
   Linear in time from the first opening to now; a pause longer than four minutes (a friend who opens the link two
   hours later) is drawn as a fine line and a short gap, so that it does not squeeze the minutes around it. */
const PAUSE=4*MIN;
F.scale=(times,now,a,b,gapW=44)=>{const ts=[...new Set(times.filter(x=>x!=null&&x<=now))].sort((x,y)=>x-y);if(!ts.length||ts.at(-1)<now)ts.push(now);
 const segs=[];for(let i=1;i<ts.length;i++){const d=ts[i]-ts[i-1];if(d>0)segs.push({t0:ts[i-1],t1:ts[i],gap:d>PAUSE})}
 const nGap=segs.filter(s=>s.gap).length,lin=segs.filter(s=>!s.gap).reduce((s,x)=>s+x.t1-x.t0,0),px=Math.max(0,(b-a)-nGap*gapW),kk=lin>0?px/lin:nGap?0:0;
 /* all of it pauses (a team that began days after Huddle first opened, then nothing): the pauses share the width */
 const gw=lin>0?gapW:nGap?(b-a)/nGap:gapW;
 let x=a;for(const s of segs){s.x0=x;x+=s.gap?gw:(s.t1-s.t0)*kk;s.x1=x}
 const X=t=>{if(t==null||t>=now)return b;if(t<=ts[0])return a;for(const s of segs)if(t<=s.t1)return s.gap?s.x0+(t-s.t0)/(s.t1-s.t0)*gw:s.x0+(t-s.t0)*kk;return b};
 return{X,segs,k:kk,a,b,t0:ts[0],now,gaps:segs.filter(s=>s.gap)}};

/* ---------- small drawing helpers ---------- */
const P=(key,d,c,w,o={})=>{const p=D.fibre(d,c,w,o);p.dataset.k=key;if(o.noink)p.dataset.noink=1;return p};
const knot=(key,x,y)=>{const e=sv('circle',{cx:x,cy:y,r:4,class:'tm-knot'});e.dataset.k=key;return e};
const cut=(key,x,y,s=8)=>{const e=sv('line',{x1:x,x2:x,y1:y-s,y2:y+s,class:'tm-cut'});e.dataset.k=key;return e};
const ring=(key,x,y,c,r=5,cls='')=>{const e=D.ring(x,y,c,r);e.dataset.k=key;if(cls)e.setAttribute('class',cls);return e};
const blackRing=(key,x,y)=>{const e=sv('circle',{cx:x,cy:y,r:6.5,class:'f1ring'});e.dataset.k=key;return e};
/* the one curve that leaves a line and settles on another (as on the Team page) */
const settle=(x1,y1,x2,y2)=>D.curve(x1,y1,x2,y2,.55);
const vdrop=(x1,y1,x2,y2)=>`M${x1} ${y1}C${x1} ${y1+(y2-y1)*.7} ${x1+(x2-x1)*.25} ${y2} ${x2} ${y2}`;

/* ---------- placing small words against the ink ---------- */
const inkOf=svg=>{const pts=[];for(const p of svg.querySelectorAll('path,circle,line')){if(p.dataset.noink)continue;const sw=parseFloat(p.style.strokeWidth||getComputedStyle(p).strokeWidth||2)/2+4;
  if(p.tagName==='circle'){pts.push([+p.getAttribute('cx'),+p.getAttribute('cy'),+p.getAttribute('r')+sw]);continue}
  if(p.tagName==='line'){const x1=+p.getAttribute('x1'),y1=+p.getAttribute('y1'),x2=+p.getAttribute('x2'),y2=+p.getAttribute('y2'),n=Math.ceil(Math.hypot(x2-x1,y2-y1)/4)+1;for(let i=0;i<=n;i++)pts.push([x1+(x2-x1)*i/n,y1+(y2-y1)*i/n,sw]);continue}
  let L=0;try{L=p.getTotalLength()}catch(e){}const fill=p.style.fill&&p.style.fill!=='none';for(let s=0;s<=L;s+=3){const q=p.getPointAtLength(s);pts.push([q.x,q.y,fill?4:sw])}}return pts};
F.inkOf=inkOf;
const hits=(r,pts)=>pts.some(([x,y,w])=>x+w>r.l&&x-w<r.r&&y+w>r.t&&y-w<r.b);
const over=(r,rs)=>rs.some(q=>r.l<q.r+8&&r.r>q.l-8&&r.t<q.b+2&&r.b>q.t-2);
/* each label: {e, key, c:[{x,y,al:'l'|'r'|'c',my:'t'|'m'|'b'}], short:[nodes]}: the first place where it touches no
   ink and no other words; else its short form; else it is left out (what it says is in the words for screen readers) */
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
   moves at all. Only a change of step moves anything: a redraw of the same step (news that changed nothing drawn, a
   resize) is drawn at once. */
const snap=sec=>{const m=new Map(),o=sec.getBoundingClientRect();for(const e of sec.querySelectorAll('[data-k]')){const k=e.dataset.k;if(e.tagName==='path')m.set(k,{d:e.getAttribute('d')});else if(e.tagName==='circle')m.set(k,{cx:e.getAttribute('cx'),cy:e.getAttribute('cy')});else if(e.tagName==='line')m.set(k,{x:+e.getAttribute('x1'),y:+e.getAttribute('y1')});else{const r=e.getBoundingClientRect();m.set(k,{l:r.left-o.left,t:r.top-o.top})}}return m};
function morph(sec,old){if(!old||C.still.matches)return;const moves=[],o=sec.getBoundingClientRect();
 for(const e of sec.querySelectorAll('[data-k]')){const k=e.dataset.k,q=old.get(k);
  if(!q){if(e.tagName==='path'&&(!e.style.fill||e.style.fill==='none')&&!e.style.strokeDasharray){const L=e.getTotalLength();if(L>2){e.style.setProperty('--len',L);e.classList.add('f1in')}}else e.classList.add('f1new');continue}
  if(e.tagName==='path'){const nd=e.getAttribute('d');if(q.d!==nd){e.style.transition='none';e.style.d=`path("${q.d}")`;moves.push(()=>{e.style.transition='';e.style.d=`path("${nd}")`})}}
  else if(e.tagName==='circle'){const cx=e.getAttribute('cx'),cy=e.getAttribute('cy');if(q.cx!==cx||q.cy!==cy){e.style.transition='none';e.style.cx=q.cx+'px';e.style.cy=q.cy+'px';moves.push(()=>{e.style.transition='';e.style.cx=cx+'px';e.style.cy=cy+'px'})}}
  else if(e.tagName==='line'){const dx=q.x-e.getAttribute('x1'),dy=q.y-e.getAttribute('y1');if(dx||dy){e.style.transition='none';e.style.transform=`translate(${dx}px,${dy}px)`;moves.push(()=>{e.style.transition='';e.style.transform=''})}}
  else{const r=e.getBoundingClientRect(),dx=q.l-(r.left-o.left),dy=q.t-(r.top-o.top);if(Math.abs(dx)>1||Math.abs(dy)>1){e.style.transition='none';e.style.transform=`translate(${dx}px,${dy}px)`;moves.push(()=>{e.style.transition='';e.style.transform=''})}}}
 sec.getBoundingClientRect();requestAnimationFrame(()=>requestAnimationFrame(()=>moves.forEach(f=>f())))}

/* ---------- the screen ---------- */
let PREV=null,PREVK=null;
F.render=(T,A)=>{const root=C.$('#p9'),cs=getComputedStyle(root),W=root.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight);
 const mode=W>=980?'wide':W>=560?'mid':'narrow';T.mode=mode;
 /* the control that had the focus, and what was selected in it, have it again after drawing */
 const a=document.activeElement,fk=root.contains(a)?a?.dataset?.k:null,sel=fk&&'selectionStart' in a?[a.selectionStart,a.selectionEnd]:null;
 const Wd=F.words(T);
 const sec=h('section',{id:'start',cls:'f1 '+mode+(T.pre?' pre':' in'),'aria-labelledby':'f1h','data-k':F.dk(T)});
 /* in the team, the rest of Huddle is one press away, quietly, at the end of the line that names the team */
 sec.append(h('p',{cls:'mark'},T.team&&!T.past?h('b',{},T.team.name):h('b',{},'Huddle'),h('span',{},T.team&&!T.past?Wd.count:T.machine?`On this computer, ${T.machine}`:null),T.team&&!T.past&&A.openTeam&&!['together','b-together','b-added'].includes(T.k)?h('button',{cls:'lnk f1team','data-k':'open-team',on:A.openTeam},'Open the team'):null));
 if(T.pre)sec.append(h('h1',{cls:'lede',id:'f1h',tabindex:-1},Wd.h1),Wd.lede?h('p',{cls:'lede2'},Wd.lede):null,A.winNote?A.winNote():null);
 else sec.append(h('h1',{cls:'tm-lede f1lede',id:'f1h',tabindex:-1},Wd.h1,Wd.lede?h('span',{},' '+Wd.lede):null),T.past&&A.winNote?A.winNote():null);
 const step=F.step(T,A,Wd);
 /* narrower than 980 in a team: the step stands under the headline, as the Team page's waits do */
 const flow=!T.pre&&mode!=='wide'&&step;
 if(flow){step.classList.add('f1flow');sec.append(step)}
 const stage=h('div',{cls:'f1stage'});sec.append(stage);
 sec.append(h('p',{cls:'sr'},F.alt(T)));
 const old=PREVK!==T.k&&root.querySelector('#start.f1')?PREV:null;
 root.replaceChildren(sec);
 if(T.pre)drawPre(T,stage,step,W,mode);else drawIn(T,stage,flow?null:step,W,mode,flow?step:null);
 if(fk){const n=sec.querySelector(`[data-k="${CSS.escape(fk)}"]`);if(n&&n!==document.activeElement){n.focus({preventScroll:true});if(sel&&n.setSelectionRange)try{n.setSelectionRange(...sel)}catch(e){}}}
 if(old)morph(sec,old);PREV=snap(sec);PREVK=T.k;
 return T};

/* ---------- before the team: your strand comes in from the left and forks ---------- */
function drawPre(T,stage,step,W,mode){const mc=col(T.me),narrow=mode==='narrow',wide=mode==='wide';
 const tipX=wide?Math.round(W*.36):narrow?96:Math.round(W*.3),wayX=tipX+(wide?150:narrow?22:70);
 const svg=D.svg(W,10);stage.append(svg);
 const ask=T.u.askName;
 const nm=ask?T.A.nameField():h('span',{cls:'f1nm'},T.me||T.u.name||'you');if(nm.tagName==='INPUT')nm.style.setProperty('--mine',mc);
 const nmBox=h('div',{cls:'f1you'},nm,ask&&!narrow?h('small',{},'Your name. Teammates see it.'):null);nmBox.dataset.k='name';stage.append(nmBox);
 step.classList.add('f1step','pre');stage.append(step);D.at(step,wayX,0,{w:W-wayX});
 /* where your strand runs: level with the middle of the ways it forks into, or with the first line of the step */
 const ties=[...step.querySelectorAll('[data-tie]')];
 const midOf=e=>{let y=0,x=0;for(let n=e;n&&n!==stage;n=n.offsetParent){y+=n.offsetTop;x+=n.offsetLeft}return{y:y+e.offsetHeight/2,x,h:e.offsetHeight,w:e.offsetWidth}};
 const blockH=step.offsetHeight,avail=Math.max(320,innerHeight-stage.getBoundingClientRect().top-24);
 let Ys,top=0;
 if(narrow){Ys=64;top=Ys+34;step.style.top=top+'px'}
 else{const m0=ties.length?midOf(ties[0]).y:20,span=ties.length>1?midOf(ties.at(-1)).y-m0:0;top=Math.max(0,Math.round((avail-blockH)/2));
  Ys=T.u.forkMid?top+(m0+midOf(ties.at(-1)).y)/2:top+m0+Math.min(90,span/2);
  if(Ys<70){top+=70-Ys;Ys=70}step.style.top=top+'px'}
 /* your strand */
 svg.append(P('me',`M3 ${Ys}H${tipX}`,mc,6));
 D.at(nmBox,0,Ys-(nmBox.firstChild.offsetHeight||36)-14);
 const smallCap=nmBox.querySelector('small');if(smallCap)smallCap.style.marginTop='32px';
 /* ties from the tip, or from the team's name, to what can be chosen */
 let teamPt=null;
 for(const e of ties){const kind=e.dataset.tie,p=midOf(e),k='tie:'+(e.dataset.key||e.textContent.slice(0,18));
  if(kind==='team-name'){teamPt={x:p.x-14,y:p.y+p.h/2-4};svg.append(P(k,settle(tipX,Ys,p.x-14,p.y+p.h/2-4),mc,6));if(T.u.cut)svg.append(cut('cut',p.x-14,p.y+p.h/2-4));continue}
  if(kind==='tip')svg.append(P(k,settle(tipX,Ys,p.x-12,p.y),'var(--bar)',1.5));
  if(kind==='tip-ink')svg.append(P(k,settle(tipX,Ys,p.x-12,p.y),mc,6));
  if(kind==='team'||kind==='team-ink'){const s=teamPt||{x:wayX-14,y:Ys};svg.append(P(k,vdrop(s.x+8,s.y+14,p.x-8,p.y),kind==='team-ink'?mc:'var(--bar)',kind==='team-ink'?3:1.5))}
  if(kind==='ghost'){/* a computer the link names: a grey hair under its name to an open ring, or to a cut */const gy=p.y+p.h/2+9,gx=Math.min(W-14,p.x+Math.max(260,p.w+40));svg.append(P(k,`M${p.x} ${gy}H${gx-6}`,'var(--bar)',1.5));if(e.dataset.end==='cut')svg.append(cut(k+'c',gx,gy,7));else svg.append(ring(k+'r',gx,gy,'var(--off)',4.4))}
  if(kind==='ring'){/* the one next step: your strand leans into a black open ring beside its button */const rx=p.x-26;svg.append(P(k,settle(tipX,Ys,rx-7,p.y),'var(--bar)',1.5));svg.append(blackRing(k+'r',rx,p.y))}
  if(kind==='wait'){const rx=p.x-26;svg.append(P(k,settle(tipX,Ys,rx-6,p.y),'var(--bar)',1.5));svg.append(ring(k+'r',rx,p.y,'var(--off)',5,T.u.pulse?'f1pulse':''))}
  if(kind==='stop'){const rx=p.x-26;svg.append(P(k,settle(tipX,Ys,rx-12,p.y),'var(--bar)',1.5));svg.append(cut(k+'c',rx-6,p.y,7))}}
 const Hh=Math.max(Ys+80,top+step.offsetHeight+30,narrow?0:avail);svg.setAttribute('height',Hh);stage.style.height=Hh+'px'}

/* ---------- in a team: the Team page's rows on the minutes since the first opening ---------- */
function drawIn(T,stage,step,W,mode,flowStep){const wide=mode==='wide',narrow=mode==='narrow',me=T.me,mc=col(me);
 const nameW=wide?Math.min(430,Math.round(W*.31)):narrow?118:214,fan=wide?72:narrow?30:44;
 const nameX=W-nameW,nowX=nameX-fan;
 /* rows, in the order people joined: on the page of whoever started the team, You and then those let in; on a
    joiner's page, the one who let them in, then You, then the others */
 const others=T.people.map(p=>({n:p.name,start:p.joined,p}));
 const meRow={n:me,me:true,start:T.opened,since:T.starter?T.team.since:T.joined};
 const rows=T.starter?[meRow,...others]:[...others.filter(r=>r.n===T.other),meRow,...others.filter(r=>r.n!==T.other)];
 const oth=rows.find(r=>r.n===T.other&&!r.me)||null;
 /* the agents' hooks: their names sit before the clock starts; at 400 they are drawn only while they are the subject */
 const agSubject=T.starter?!T.people.length:['b-compared','b-agents-code','b-agents-done','b-added'].includes(T.k);
 const ags=narrow&&!agSubject?[]:(T.agents||[]);
 const agLab=ags.map(a=>{const can=['found','out'].includes(a.state)&&!!T.A.toggleAgent;return h('button',{cls:'f1ag'+(a.state==='out'?' off':''),'aria-pressed':String(a.state!=='out'),'aria-label':`${a.name}: ${a.state==='out'?'left out. Press to include':a.state==='found'?'included. Press to leave out':a.state==='nowin'?'needs Huddle\u2019s window':a.state==='unfinished'?'one step left':'connected'}`,disabled:can?null:'disabled','data-k':'ag:'+a.id,on:can?()=>T.A.toggleAgent(a.id):null},narrow?a.short:a.name)});
 agLab.forEach(e=>stage.append(e));const gut=ags.length?Math.max(...agLab.map(e=>e.offsetWidth))+(narrow?10:16):0;
 const x0=gut,svg=D.svg(W,10);stage.prepend(svg);
 /* the clock */
 const connAt=ags.find(a=>a.state==='connected'||a.state==='unfinished')?.at;
 const times=[T.opened,T.team.since,T.joined,...rows.map(r=>r.start),T.link?.copied,T.link?.renewed,T.compared,T.project?.at,T.session?.at,T.session?.in,T.past?.until,connAt];
 const S=F.scale(times,T.now,x0+3,nowX,narrow?30:44),X=S.X;
 /* the name column: one block per row, the step between the rows it is about */
 const nb=r=>{const b=h('div',{cls:'f1row'+(r.me?' me':'')},h('b',{},r.me?'You':r.n),h('span',{},' '+F.phrase(T,r,mode)));const sub=F.sub(T,r,mode);if(sub)b.append(h('small',{},sub));b.dataset.k='row:'+r.n;stage.append(b);D.at(b,nameX,0,{w:nameW});return b};
 const blocks=rows.map(nb);
 if(step){step.classList.add('f1step');stage.append(step);D.at(step,nameX,0,{w:nameW})}
 const where=F.where(T);/* 'above-me', 'below-me', 'between', 'tip' */
 const meI0=rows.indexOf(meRow),othI0=oth?rows.indexOf(oth):-1,betweenAfter=Math.min(meI0,othI0<0?meI0:othI0);
 const order=[];rows.forEach((r,i)=>{if(step&&where==='above-me'&&r.me)order.push('step');order.push(i);if(step&&where==='below-me'&&r.me)order.push('step');if(step&&(where==='between'||where==='tip')&&i===betweenAfter&&rows.length>1)order.push('step')});
 if(step&&(where==='between'||where==='tip')&&rows.length===1)order.push('step');
 /* room above the first row: the axis, the hooks above you when you are first, a session's words */
 const HP=narrow?24:26,hooksH=ags.length?ags.length*HP+16:0,axisH=34;
 const sessTop=T.session&&!T.session.in&&meRow===rows[0]?58:0;
 let top=axisH+Math.max(30,(meRow===rows[0]?hooksH:0)+12,sessTop+12);
 const gap0=wide?40:28;
 const Hof=e=>e==='step'?step.offsetHeight:blocks[e].offsetHeight;
 /* between two rows there must be room for the hooks of the lower one, the rope and its words */
 const minGap=(a,b)=>{let g=gap0;if(typeof b==='number'&&rows[b].me&&b>0)g=Math.max(g,hooksH+22);if(T.session&&T.session.in&&typeof a==='number'&&a===0&&rows.length>1)g=Math.max(g,74);if(T.compared||T.project)g=Math.max(g,wide?54:40);return g};
 let natural=top;order.forEach((e,i)=>{natural+=Hof(e);if(i<order.length-1)natural+=minGap(e,order[i+1])});
 const avail=innerHeight-stage.getBoundingClientRect().top-28;
 let extra=Math.max(0,avail-natural-20);const nGaps=Math.max(1,order.length-1),perGap=Math.min(wide?26:16,extra*.5/nGaps);extra-=perGap*nGaps;top+=Math.min(extra*.3,wide?72:28);
 let y=top;const rowY=[],pos={};
 order.forEach((e,i)=>{const hh=Hof(e);if(e==='step'){pos.step=y;step.style.top=y+'px'}else{blocks[e].style.top=y+'px';rowY[e]=y+15}y+=hh;if(i<order.length-1)y+=minGap(e,order[i+1])+perGap});
 const Hh=Math.max(y+(oth&&T.starter?46:30),narrow?0:avail);svg.setAttribute('height',Hh);stage.style.height=Hh+'px';
 const meI=rows.indexOf(meRow),meY=rowY[meI],othY=oth?rowY[rows.indexOf(oth)]:null;
 /* axis and the now line */
 const ax=h('div',{cls:'f1axis'});stage.append(ax);drawAxis(ax,S,T,nowX,narrow);
 const lineEnd=Math.min(Hh-10,y+16);svg.append(sv('line',{x1:nowX,x2:nowX,y1:axisH-6,y2:lineEnd,class:'tm-now','data-noink':1}));
 for(const g of S.gaps){const gx=(g.x0+g.x1)/2;svg.append(sv('line',{x1:gx,x2:gx,y1:axisH-6,y2:lineEnd,class:'tm-gap','data-noink':1}))}
 const labs=[],endX=nameX-14;
 /* ----- each person's strand ----- */
 const sess=T.session,rope=sess&&sess.in&&oth,ropeY=rope?(meY+othY)/2:null,hostRow=sess?(sess.host===me?meRow:oth):null,hostY=sess&&hostRow?rowY[rows.indexOf(hostRow)]:null;
 const laneTop=rope?ropeY-6:null,laneBot=rope?ropeY+8:null;
 /* the row whose strand someone else's leaves: the computer that let them in, when it is someone drawn here */
 const rowOfMachine=m=>rows.find(r=>r.me?T.machine===m:r.p?.machine===m||(r.p?.machines||[]).includes(m));
 for(const[i,r]of rows.entries()){const ry=rowY[i],c=col(r.n),xs=X(r.start);
  const isHost=sess&&hostRow===r;
  if(T.past){/* the team you left: strands end in a cut where this computer stopped seeing them */const xu=X(T.past.until);
   svg.append(P('s:'+r.n,`M${xs} ${ry}H${xu-6}`,c,5));svg.append(cut('cut:'+r.n,xu,ry));if(r.me)svg.append(P('s2:'+r.n,`M${xu+6} ${ry}H${endX}`,c,5));else svg.append(P('h2:'+r.n,`M${xu+6} ${ry}H${endX}`,'var(--life)',1.5));continue}
  if(isHost){/* the host's strand swells into the session; in the rope it is the thick lane on top */
   const xs2=X(sess.at),xj=rope?X(sess.in):null,pts=[],sst=HUD.clock.sst;const yAt=x=>{if(!rope)return ry;if(x<xj-64)return ry;if(x<xj)return ry+(laneTop-ry)*sst((x-(xj-64))/64);if(x<=nowX)return laneTop;return laneTop+(ry-laneTop)*sst((x-nowX)/Math.max(1,endX-nowX))};
   const wAt=x=>x<xs2-18?5:x<xs2?5+9*sst((x-(xs2-18))/18):x<=nowX?14:14-9*sst((x-nowX)/Math.max(1,endX-nowX));
   const x00=!T.starter&&!r.me?xs:xs;
   for(let x=x00;x<endX;x+=2)pts.push({x,y:yAt(x),w:wAt(x)});pts.push({x:endX,y:ry,w:5});
   const rb=sv('path',{d:HUD.clock.ribbon(pts,{}),style:`fill:${c}`});rb.dataset.k='s:'+r.n;svg.append(rb);continue}
  if(rope&&!isHost){/* the guest comes into the rope and lies under the host's lane */const xj=X(sess.in),from=!r.me&&T.starter;
   const head=from?settle(X(r.start),meY,X(r.start)+40,ry):`M${xs} ${ry}`,g0=Math.min(xj-24,Math.max(xj-64,(from?X(r.start)+40:xs)+10));svg.append(P('s:'+r.n,head+`H${g0}`+settle(g0,ry,xj,laneBot).replace(/^M[^C]*/,'')+`H${nowX}`+settle(nowX,laneBot,endX,ry).replace(/^M[^C]*/,''),c,5,{who:r.n}));
   svg.append(ring('in:'+r.n,xj,laneBot,c,4.6));continue}
  const fromRow=!r.me&&r.p?.by?rowOfMachine(r.p.by):null;
  if(!r.me&&T.starter&&(!fromRow||fromRow.me)){/* someone you let in: their strand leaves yours at the minute they came */const xj=X(r.start);svg.append(P('s:'+r.n,settle(xj,meY,xj+40,ry)+`H${endX}`,c,5,{who:r.n}))}
  else if(!r.me&&fromRow&&!fromRow.me){const fy=rowY[rows.indexOf(fromRow)],xj=X(r.start);svg.append(P('s:'+r.n,settle(xj,fy,xj+40,ry)+`H${endX}`,c,5,{who:r.n}))}
  else svg.append(P('s:'+r.n,`M${xs} ${ry}H${endX}`,c,5,{who:r.n}));
  if(!r.me&&r.p&&r.p.online===false)svg.append(ring('away:'+r.n,endX+2,ry,c,4.6))}
 /* the minute the team began, on the strand of whoever began it */
 {const tx=X(T.team.since),tr=T.starter?meY:(oth&&oth.p?.first?othY:null);if(tr!=null&&tx>X(T.opened)+6&&!T.past?.noSince){svg.append(knot('since',tx,tr));labs.push({key:'l:since',e:h('span',{cls:'f1sm'},h('b',{},T.team.name),' began'),c:[{x:tx,y:tr+12,al:'c',my:'t'},{x:tx+8,y:tr+12,al:'l',my:'t'},{x:tx-8,y:tr-12,al:'r',my:'b'}],short:[h('b',{},T.team.name)]})}}
 /* a joiner's page: the computer that let this one in, a fine line of your colour from its strand to yours */
 if(!T.starter&&!T.past){const fr=T.byPerson?rows.find(r=>!r.me&&r.n===T.byPerson):null;if(fr){const fy=rowY[rows.indexOf(fr)],xj=X(T.joined);svg.append(ring('letin-r',xj,fy,mc,3.6));svg.append(P('letin',settle(xj,fy+(meY>fy?4:-4),xj+38,meY+(meY>fy?-3:3)),mc,2));
  labs.push({key:'l:letin',e:h('span',{cls:'f1sm'},'let in by ',h('b',{},T.by)),c:[{x:xj-10,y:fy+12,al:'r',my:'t'},{x:xj+46,y:(fy+meY)/2,al:'l',my:'m'},{x:xj-10,y:meY-12,al:'r',my:'b'}],short:[h('b',{},'let in')]})}}
 /* on the starter's page: how the newcomer's computer reaches this one, by where their strand came in */
 if(T.starter)for(const r of rows){if(r.me||!r.p)continue;const ry=rowY[rows.indexOf(r)],xj=X(r.start),how=r.p.how;labs.push({key:'l:how:'+r.n,e:h('span',{cls:'f1sm'},h('b',{},r.p.machine),how?' '+how:''),c:[{x:xj+48,y:ry-12,al:'l',my:'b'},{x:xj-8,y:ry+12,al:'r',my:'t'},{x:xj+48,y:ry+12,al:'l',my:'t'}],short:[h('b',{},r.p.machine)]})}
 /* ----- the agents' hooks: grey while they are only found; settled into your strand from the minute they connected ----- */
 ags.forEach((a,i)=>{const hy=meY-22-HP*(ags.length-1-i),lab=agLab[i];D.at(lab,0,hy-lab.offsetHeight/2);
  if(a.state==='connected'||a.state==='unfinished'){const xa=Math.max(x0+(narrow?52:70),X(a.at)-26*(ags.length-1-i)),k='ag:'+a.id;
   svg.append(P(k+':h',`M${x0} ${hy}H${xa-34}`,'var(--bar)',1.5));
   if(a.state==='connected')svg.append(P(k+':in',settle(xa-34,hy,xa+8,meY-2),mc,2.4));
   else{svg.append(P(k+':in',settle(xa-34,hy,xa-4,meY-12),mc,2.4));svg.append(ring(k+':r',xa+1,meY-12,mc,4.2))}}
  else if(a.state!=='out'){const reach=a.state==='found'&&where==='above-me';svg.append(P('ag:'+a.id+':h',`M${x0} ${hy}H${a.state==='nowin'?nowX-6:nowX}`,'var(--bar)',1.5));
   if(a.state==='nowin')svg.append(cut('ag:'+a.id+':c',nowX,hy,6));
   if(reach)a._lean=[nowX,hy]}});
 /* ----- stitches: two people met at that minute ----- */
 const stitch=(key,t,txt,short)=>{if(!oth||rope&&t>=sess.in)return;const sx=X(t),ya=Math.min(meY,othY)+5,yb=Math.max(meY,othY)-5;svg.append(sv('line',{x1:sx,x2:sx,y1:ya,y2:yb,class:'tm-file','data-k':key}));svg.append(knot(key+'a',sx,ya-2));svg.append(knot(key+'b',sx,yb+2));
  labs.push({key:'l:'+key,e:h('span',{cls:'f1sm'},...txt),c:[{x:sx+9,y:(ya+yb)/2,al:'l',my:'m'},{x:sx-9,y:(ya+yb)/2,al:'r',my:'m'},{x:sx+9,y:ya+16,al:'l',my:'t'}],short})};
 if(T.compared)stitch('cmp',T.compared,['words compared'],[h('span',{cls:'f1two'},'words',h('br'),'compared')]);
 if(T.project)stitch('proj',T.project.at,[h('b',{},T.project.name)],null);
 /* ----- the session's words, over the host's stretch ----- */
 if(sess&&hostY!=null){const sx=X(sess.at),ty=rope?laneTop-12:hostY-12;labs.unshift({key:'l:sess',e:h('span',{cls:'f1sess'},h('b',{},sess.title),h('small',{},[sess.where,sess.plain?(sess.host===me?null:`on ${sess.machine}`):sess.host===me?sess.agentName:`${sess.agentName} on ${sess.machine}`].filter(Boolean).join(', '))),c:[{x:sx,y:hostY-12,al:'l',my:'b'},{x:sx-30,y:hostY-12,al:'l',my:'b'},{x:sx,y:ty,al:'l',my:'b'},{x:nowX-4,y:ty,al:'r',my:'b'}],short:[h('b',{},sess.title)]})}
 /* ----- the link: a grey hair from your strand at now, down to the open ring of whoever comes ----- */
 const RX=nowX+fan*.5,quiet=F.quiet(T);
 if(T.link&&where==='below-me'&&!T.past){const ry=pos.step!=null&&step?ringY(step,pos.step):meY+(flowStep?44:70);
  if(T.link.renewed&&T.link.old){const xr=X(T.link.renewed),xo=X(T.link.old);svg.append(P('oldlink',settle(xo,meY,xo+40,meY+34)+`H${xr-6}`,'var(--bar)',1.5));svg.append(cut('oldcut',xr,meY+34,6));labs.push({key:'l:old',e:h('span',{cls:'f1sm'},'copied ',hm(T.link.old),', stopped ',hm(T.link.renewed)),c:[{x:xo+48,y:meY+42,al:'l',my:'t'},{x:xr-12,y:meY+42,al:'r',my:'t'}]})}
  const waiting=!!T.link.copied,x1=waiting?X(T.link.copied):nowX;
  if(waiting){svg.append(P('link',settle(x1,meY,x1+40,ry)+`H${RX-6}`,'var(--bar)',1.5));svg.append(ring('linkring',RX,ry,'var(--off)',5));labs.push({key:'l:copied',e:h('span',{cls:'f1sm'},T.link.words?'words copied ':'link copied ',hm(T.link.copied)),c:[{x:x1+48,y:ry-10,al:'l',my:'b'},{x:x1+48,y:ry+10,al:'l',my:'t'}]})}
  else{svg.append(P('link',settle(nowX-2,meY,RX-7,ry),'var(--bar)',1.5));svg.append(blackRing('ring',RX,ry))}}
 /* ----- the one next step: the strands it is about lean into a black open ring after now ----- */
 else if(where&&!T.past){const ry=step&&pos.step!=null?ringY(step,pos.step):flowStep?(where==='above-me'?meY-hooksH/2-14:where==='below-me'?meY+44:oth?(meY+othY)/2:meY):meY;
  const from=[];if(where==='above-me')ags.forEach(a=>{if(a._lean)from.push(a._lean)});if(where==='between'&&!rope&&oth){from.push([nowX,meY],[nowX,othY])}if(where==='below-me'||where==='tip'||where==='between'&&!oth)from.push([nowX,meY]);if(where==='above-me')from.push([nowX,meY]);
  if(!rope){from.forEach(([fx,fy],j)=>svg.append(P('lean'+j,settle(fx,fy,RX-7,ry),'var(--bar)',1.5)));if(quiet)svg.append(ring('ring',RX,ry,'var(--off)',5.5,T.u.pulse?'f1pulse':''));else svg.append(blackRing('ring',RX,ry))}}
 /* the step's ties, when the step is a fork (after leaving) */
 if(T.past&&step){for(const e of step.querySelectorAll('[data-tie]')){let yy=pos.step;for(let n=e;n&&n!==step;n=n.offsetParent)yy+=n.offsetTop;svg.append(P('tie:'+e.textContent.slice(0,12),settle(nowX,meY,nameX-10,yy+e.offsetHeight/2),'var(--bar)',1.5))}}
 const box=b=>({l:parseFloat(b.style.left),r:parseFloat(b.style.left)+b.offsetWidth,t:parseFloat(b.style.top),b:parseFloat(b.style.top)+b.offsetHeight});
 place(stage,svg,labs,[...blocks,step].filter(Boolean).map(box).concat(agLab.map(box)),nowX-4)}
/* the middle of the step's main control, where its ring sits */
const ringY=(step,top)=>{const b=step.querySelector('[data-ring]')||step.querySelector('.k')||step;let y=top;for(let n=b;n&&n!==step;n=n.offsetParent)y+=n.offsetTop;return y+b.offsetHeight/2};
/* the minutes along the top: every 1, 2, 5 or 10 minutes as far apart as reads, now last in black */
function drawAxis(ax,S,T,nowX,narrow){const lab=(x,t,cl)=>{const e=h('span',{cls:'tm-t '+cl},t);ax.append(e);D.at(e,x,0);return e};
 const placed=[],seen=new Set();const add=(x,t,cl)=>{if(seen.has(t))return;const w=t.length*8+8,al=cl.includes('now')?1:cl.includes('st')?0:.5,a=x-w*al,b=a+w;if(placed.some(([p,q])=>a<q+22&&b>p-22))return;placed.push([a,b]);seen.add(t);lab(x,t,cl)};
 add(nowX,hm(T.now),'now en');add(S.a,hm(S.t0),'st');
 const minPx=narrow?54:70,stp=[1,2,5,10,15,30,60].find(m=>m*MIN*S.k>=minPx)||60;
 for(const s of S.segs){if(s.gap){add(s.x1,hm(s.t1),'');continue}let t=Math.ceil(s.t0/(stp*MIN))*stp*MIN;for(;t<s.t1;t+=stp*MIN)add(S.X(t),hm(t),'')}}

/* the step's name as the design names it (design/r-first/final): the same screen for whoever stands at it */
F.dk=T=>{const k=T.k,u=T.u,R=T.read||{};
 if(k==='first')return T.past?(T.past.out?'taken-out':'left'):'first';
 if(k==='name')return!u.team.trim()?'name-empty':T.err?'name-bad':'name';
 if(k==='relay')return!u.relay?'relay':u.relay==='pc'?'relay-here':u.relay==='none'?'relay-none':!u.relayTest?'relay-own':u.relayTest==='testing'?'relay-own-testing':u.relayTest==='ok'?'relay-own-ok':u.relayTest==='key'?'relay-own-key':'relay-own-bad';
 if(k==='restart')return u.from==='join'?'b-restart':'restart';
 if(k==='read')return R.kind==='words'?'b-words':R.kind==='me'?'b-read-me':'b-read';
 if(['paste','not-link','joining','taken','old','used','unanswered','offline','other','name-bad'].includes(k))return'b-'+k;
 return k};
/* for screen readers: the drawing in words */
F.alt=T=>{if(T.pre)return`The drawing: your strand, ${T.me||'you'}, on ${T.machine||'this computer'}.`;const p=[`The drawing, from ${hm(T.opened)} to now, ${hm(T.now)}.`];
 if(T.starter)p.push(`Your strand began when Huddle first opened here; ${T.team.name} began at ${hm(T.team.since)}.`);else if(T.byPerson)p.push(`${T.byPerson}\u2019s strand from ${hm(T.people.find(q=>q.name===T.byPerson)?.joined||T.team.since)}; yours from ${hm(T.opened)}, let in by ${T.by} at ${hm(T.joined)}.`);
 for(const a of T.agents||[])p.push(`${a.name}: ${a.state==='found'?'found here':a.state==='out'?'left out':a.state==='nowin'?'needs Huddle\u2019s window':a.state==='unfinished'?'one step left':'connected'}.`);
 if(T.starter)for(const q of T.people)p.push(`${q.name} joined at ${hm(q.joined)}.`);if(T.compared)p.push(`Words compared at ${hm(T.compared)}.`);if(T.project)p.push(`${T.project.name} made at ${hm(T.project.at)}.`);if(T.session)p.push(`Session from ${hm(T.session.at)}${T.session.in?`, both in it from ${hm(T.session.in)}`:''}.`);return p.join(' ')};

/* ======================================================================================================== words
   The headline says what is now true (black) and what follows from it (grey); the step says the one next thing, with
   its one button. Plain words, no dashes between clauses, a name said once. */
const AGENT_STATES=['started','agents-out','agents-code','agents-cancelled','agents-limit'];
const LINK_STATES=['agents-nowin','agents-none','link','link-words','waiting','waiting-later','link-new'];
/* where the step's ring sits */
F.where=T=>{const k=T.k;if(T.pre)return null;if(T.past)return'below-me';
 if(T.starter){if(AGENT_STATES.includes(k))return'above-me';if(LINK_STATES.includes(k))return'below-me';return'between'}
 if(['b-compared','b-agents-code'].includes(k))return'above-me';return'between'};
/* a step that waits on someone else draws a grey ring, not a black one */
F.quiet=T=>['waiting','waiting-later','link-new','session-live','b-added','b-agents-done','b-session-wait'].includes(T.k)||!!T.u.code;
const agentsBy=(T,s)=>(T.agents||[]).filter(a=>a.state===s).map(a=>a.name);
/* the words after each name, in the name column */
F.phrase=(T,r,mode)=>{const n=mode==='narrow',s=T.session,o=T.other;
 if(T.past)return r.me?'on your own again':`in ${T.past.team}, not seen here`;
 if(r.me){if(s&&s.host===T.me)return s.in?(n?'host':`host, ${o} watches`):(n?'host':'host, alone so far');
  if(s&&s.in)return n?'watches':'watches since '+hm(s.in);
  if(T.starter)return n?hm(T.team.since):`${T.machine}, since ${hm(T.team.since)}`;
  return n?'here':`${T.machine}, in since ${hm(T.joined)}`}
 const p=r.p||{};
 if(s&&s.host===r.n)return'host';
 if(s&&s.in&&r.n===o)return n?'watches':'watches since '+hm(s.in);
 if(p.online===false)return p.since?`away since ${hm(p.since)}`:'away';
 if(T.starter)return n?'here':`in since ${hm(r.start)}`;
 return n?'here':`${p.machine}, here`};
F.sub=(T,r,mode)=>{if(mode==='narrow'||T.past)return null;
 if(r.me&&T.starter&&!AGENT_STATES.includes(T.k)&&!T.session){const c=agentsBy(T,'connected'),u=(T.agents||[]).filter(a=>a.state==='unfinished');
  if(T.k==='agents-none')return'No coding agent found here.';if(T.k==='agents-nowin')return'Agents connect from a computer with a screen.';
  return[c.length?`With ${C.list(c)}.`:'',u.length?` ${u.map(a=>`${a.name} needs one step there: ${a.step}`).join(' ')}`:''].join('').trim()||null}
 if(r.me&&!T.starter&&!T.session){const c=agentsBy(T,'connected');if(c.length&&['b-agents-done','b-added'].includes(T.k))return`With ${C.list(c)}.`}
 if(!r.me&&r.n===T.other&&T.compared&&!T.session&&!T.project)return'Words compared.';
 return null};
const countOf=T=>{const ps=[{online:true},...T.people],n=ps.length,on=ps.filter(p=>p.online!==false).length;
 return n===1?'1 person':on===n?(n===2?'2 people, both here':`${n} people, all here`):`${n} people, ${on} here`};
F.words=T=>{const k=T.k,u=T.u,TN=T.team?.name||u.team||T.read?.team||'the team',o=T.other,om=T.otherMachine,R=T.read||{};
 const W=(h1,lede)=>({h1,lede,count:T.team?countOf(T):''});
 const agents=(T.agents||[]).filter(a=>a.state==='found').map(a=>a.name);
 switch(k){
  case'first':return T.past?W(T.past.out?`This computer is no longer in ${T.past.team}.`:`You left ${T.past.team}.`,T.past.out?`Someone in ${T.past.team} took it out. Start a new team, or join one with a new link.`:T.past.others?.length?`This computer is on its own again. ${C.list(T.past.others)} ${T.past.others.length===1?'is':'are'} still in ${T.past.team}.`:'This computer is on its own again.')
   :W('Nobody else is here yet.','Huddle lets your team\u2019s coding agents and people work in the same sessions. Start a team and send the link, or join a team someone sent you.');
  case'name':return W('Name the team.','Teammates see the name. This computer is the first in it.');
  case'relay':return W(`How ${TN} connects.`,'Most computers reach each other directly. When two cannot, a relay carries what they send: it sees which computers connect, never what they say. Huddle has no public relay, so you choose one.');
  case'working':return W(`Starting ${TN}.`,'Making the team on this computer.');
  case'restart':case'b-restart':return W('Huddle is starting again.',`It restarts once to join the network as ${TN}. This page comes back by itself.`);
  case'fail':return W('Huddle did not come back.',`${TN} was made before Huddle stopped. ${u.failHow||'Open Huddle from your applications, and this page comes back with it.'}`);
  case'started':case'agents-out':case'agents-code':return W(`${TN} has started.`,T.people.length?'':'Only you are in it.');
  case'agents-cancelled':return W('Nothing was connected.','The window was closed without the code, so no file changed.');
  case'agents-limit':return W('Huddle\u2019s window opened three times in ten minutes.',`So that no page can ask for it over and over, it opens again at ${hm(u.limit)}.`);
  case'agents-nowin':return W(`${TN} has started.`,'Huddle cannot open its window on this computer, and connecting agents is confirmed there.');
  case'agents-none':return W(`${TN} has started.`,'No coding agent was found on this computer. Send the link now; agents can be connected later.');
  case'link':case'link-words':{const c=agentsBy(T,'connected'),un=(T.agents||[]).filter(a=>a.state==='unfinished').map(a=>a.name);
   return c.length?W(`${C.list(c)} ${c.length===1?'is':'are'} connected.`,un.length?`${C.list(un)} ${un.length===1?'needs':'need'} one step in ${un.length===1?un[0]:'each'}.`:'Send the link to the people you work with.'):W(`${TN} has started.`,'Send the link to the people you work with.')}
  case'waiting':return W(u.words?'The words are copied.':'The link is copied.','Nobody has opened it yet.');
  case'waiting-later':return W(`Nobody has opened the ${u.words?'words':'link'} yet.`,`You copied ${u.words?'them':'it'} at ${hm(T.link.copied)}, ${ago(T.now-T.link.copied)}.`);
  case'link-new':return W('A new link is copied.',`The one copied at ${hm(T.link.old)} stopped working at ${hm(T.link.renewed)}.`);
  case'arrived':return W(`${o} is in ${TN}.`,T.friend?.how?`${om} reaches this computer ${T.friend.how.replace(/, \d+ ms$/,'')}.`:`${om} is in ${TN} too.`);
  case'compare':case'b-compare':return W(`Compare words with ${o}.`,'Read them to each other by voice or in person. If all twelve match, no one is in between.');
  case'compare-code':case'b-compare-code':return W('They match.','Huddle\u2019s window asks you to confirm it.');
  case'compare-not':case'b-compare-not':return W('The words do not match.',`Someone may be between you and ${o}.`);
  case'compared':return T.compared?W(`You and ${o} compared words.`,'Nothing is shared yet: a project decides who sees whose sessions.'):W(`${o} is in ${TN}.`,'Nothing is shared yet: a project decides who sees whose sessions.');
  case'project-name':case'project-code':return W('Make a project.','Sessions in its repositories reach everyone in it.');
  case'project-made':return W(`You and ${o} share ${T.project.name}.`,`Sessions in ${T.project.repos.join(', ')} reach you both.`);
  case'session-code':return W(`Start a session in ${T.project.name}.`,`Live from the start, so that ${o} can join it.`);
  case'session-let':case'session-let-code':return W('Your session is live.',`${o} sees it in ${T.project.name}. Joining it needs your yes.`);
  case'session-live':return W('Your session is live.',`${o} sees it and can join.`);
  case'together':return W(`${o} is in your session.`,`${o} watches and can suggest. From now on the Team page shows these same strands.`);
  case'paste':return W('Join a team.','Paste the link someone sent you, or four words from a teammate or from your other computer.');
  case'not-link':return W('That is not a team link.','A team link starts with hd1-. Four words look like four words with dashes between them.');
  case'read':return R.kind==='me'?W(`Join as ${R.name}.`,`These words were made on one of ${R.name}\u2019s computers, for another of them. This computer joins as ${R.name}, not as a new person.`)
   :R.kind==='words'?W('Four words.','Joining asks the computer that made them. Who is in the team shows once you are in.')
   :W(`The link is for ${TN}.`,`It names ${C.plural(R.computers||1,'computer')} in ${TN} to ask. Who is in ${TN} shows once you are in.`);
  case'joining':return W(R.team?`Joining ${R.team}.`:'Joining.',R.kind==='link'?`Asking the computers on the link to let ${T.machine||'this computer'} in.`:`Asking the computer that made the words to let ${T.machine||'this computer'} in.`);
  case'taken':return W(`${TN} has someone called ${T.err?.name} already.`,`Names in a team are unique. If that ${T.err?.name} is you on another computer, join with four words made there instead.`);
  case'name-bad':return W('That name cannot be used.','A name needs letters or digits. Type another.');
  case'old':return W('That link was replaced.',`Someone in ${R.team||'the team'} made a newer link, or the computer that made this one left. It lets no one in now.`);
  case'used':return W('Those words were used.','Four words let in one computer, once, within the hours they were made for.');
  case'unanswered':return W('No computer answered the words.','They were used, their hours are over, or the computer that made them is offline. From here these look the same.');
  case'offline':return W(`No one in ${TN} answered.`,`Huddle asked the ${C.plural(R.computers||1,'computer')} the link names. ${R.computers>1?'None answered: they':'It'} may be asleep or offline.`);
  case'other':{const ps=u.otherPeople||[];return W(`This computer is in ${T.err?.other}${ps.length?`, with ${C.list(ps.length>3?[...ps.slice(0,3),`${ps.length-3} more`]:ps)}`:''}.`,`A computer is in one team at a time. Joining ${TN} takes it out of ${T.err?.other}.`)}
  case'b-joined':return T.second?W(`This computer is in ${TN}.`,`It is one of your computers. ${T.by||'Your other computer'} let it in, so your projects count it as yours.`):W(`You are in ${TN}.`,`${T.by||'A computer in the team'} let you in. Nothing is shared yet: a project decides who sees whose sessions.`);
  case'b-compared':case'b-agents-code':return T.compared?W(`You and ${o} compared words.`,`Connect your agents, so that their sessions reach ${o} once a project includes you.`):W(`You are in ${TN}.`,`Connect your agents, so that their sessions reach ${o} once a project includes you.`);
  case'b-agents-done':{const c=agentsBy(T,'connected');return W(c.length?`${C.list(c)} ${c.length===1?'is':'are'} connected.`:`You are in ${TN}.`,`A project decides who sees whose sessions. ${o} can add you to one.`)}
  case'b-added':return W(`${o} added you to ${T.project.name}.`,`Sessions in ${T.project.repos.join(', ')} reach you both.${agentsBy(T,'connected').length?` ${C.list(agentsBy(T,'connected'))} ${agentsBy(T,'connected').length===1?'is':'are'} connected.`:''}`);
  case'b-session':case'b-session-wait':return W(`${o} started a session in ${T.project.name}.`,T.session.plain?`${T.session.title}, on ${T.session.machine}.`:`${T.session.title}, with ${T.session.agentName} on ${T.session.machine}.`);
  case'b-together':return W(`You are in ${o}\u2019s session.`,'You watch and can suggest. From now on the Team page shows these same strands.')}
 return W(k,'')};
const ago=ms=>{const m=Math.round(ms/MIN);return m<60?`${C.plural(m,'minute')} ago`:m<120?'an hour ago':`${Math.round(m/60)} hours ago`};

/* ---------- the step: one sentence, one button ---------- */
const say=(t,c='')=>h('p',{cls:'f1say '+c},t);
const more=t=>h('p',{cls:'f1more'},t);
const btn=(t,f,o={})=>{const b=h('button',{cls:'k'+(o.o?' o':'')+(o.idle?' idle':''),'data-ring':o.o||o.idle?null:'',disabled:o.dis?'disabled':null,'aria-disabled':o.dis?'true':null,on:o.dis?null:f,'data-k':o.k||null,'data-tie':o.tie||null},t);return o.win?D.win(b):b};
const lnk=(t,f,o={})=>h('button',{cls:'lnk',on:f,'data-k':o.k||null},t);
const row=(...k)=>h('div',{cls:'row9 f1act'},...k);
const code=(c,what,hide)=>h('div',{cls:'wc f1wc',role:'status','data-ring':''},h('strong',{cls:'mono','aria-label':'Code '+String(c).split('').join(' ')},c),h('p',{},h('b',{},'Type this code into the window Huddle opened.'),' ',what));
const way=(t,sub,f,o={})=>h('button',{cls:'f1way'+(o.on?' on':'')+(o.off?' off':''),'data-tie':o.tie||'tip','data-key':t,'aria-pressed':o.press==null?null:String(!!o.press),on:f,'data-k':'way:'+t},h('b',{},t),sub?h('span',{},sub):null);
/* a long link, shortened in the middle: the start says what it is, the end tells two links apart */
const linkText=l=>l&&l.length>34?l.slice(0,14)+'\u2026'+l.slice(-10):l||'';
const wordsGrid=(T,K)=>h('div',{cls:'f1words'},h('ol',{cls:'words mono','aria-label':'The twelve words'},K.words.map(w=>h('li',{},w))),
 h('p',{cls:'f1keys'},h('span',{},'Yours: ',K.mine.map((m,i)=>[i?', ':'',m.machine,' ',h('code',{cls:'mono'},m.key)])),h('span',{},`${T.other}\u2019s: `,K.theirs.map((m,i)=>[i?', ':'',m.machine,' ',h('code',{cls:'mono'},m.key),m.compared===false&&K.theirs.some(x=>x.compared)?h('b',{},' new since you compared'):null]))));
const S=(...k)=>h('div',{cls:'f1st'},...k);
F.step=(T,A,Wd)=>{const k=T.k,u=T.u,TN=T.team?.name||u.team||T.read?.team||'the team',o=T.other,R=T.read||{};
 const err=T.err?.msg?h('p',{cls:'bad',role:'alert'},T.err.msg):null;
 const teamName=()=>h('p',{cls:'f1tn','data-tie':'team-name','data-key':'team'},TN);
 switch(k){
  case'first':return S(way('Start a team','and send the link',A.toName),way('Join a team','with a link, or four words',A.toPaste),err);
  case'name':{const f=A.teamField();f.style.setProperty('--mine',col(T.me));f.dataset.tie='tip-ink';f.dataset.key='team';
   return S(f,err,row(btn(A.relays()?'Next':`Start ${u.team.trim()||'the team'}`,A.toRelay,{dis:!u.team.trim()||!!T.err,k:'name-next'}),lnk('Join a team instead',A.toPaste)))}
  case'relay':{const r=u.relay,pick=(id,t,sub)=>way(t,r===id?sub:r?null:sub,()=>A.pickRelay(id),{tie:r===id?'team-ink':'team',on:r===id,off:r&&r!==id,press:r===id});
   const ways=[pick('pc','One of our computers',`Huddle on it carries what ${TN}\u2019s computers send, and only theirs. It must stay on where everyone can reach it.${T.noWindow?' This one has no screen: if it is a workspace that sleeps, choose a server instead.':''}`),pick('own','Our own server','A relay you run once for everyone. You paste its address.'),pick('none','None yet','Only computers that reach each other directly connect: on one network, or over one VPN.')];
   const tail=[];
   if(!r)tail.push(row(btn(`Start ${TN}`,null,{idle:true,dis:true})));
   if(r==='pc'){const ad=A.addrField(),others=(u.addrs||[]).filter(x=>x.address!==u.relayAddr).slice(0,3),KIND={network:'this network',vpn:'a VPN',public:'the internet',name:'a name'};
    tail.push(h('p',{cls:'f1line'},'Teammates reach ',h('b',{},T.machine||'this computer'),' at ',ad),
     others.length?h('p',{cls:'f1res'},'Also found here: ',others.map((x,i)=>[i?', ':'',lnk(x.address,()=>A.setAddr(x.address)),` on ${KIND[x.kind]||x.kind}`]),'.'):null,
     more('Whether they can is known when the first one joins. Team says who could not.'),err,row(btn(`Start ${TN}`,A.start),lnk('Back',A.toName)))}
   if(r==='own'){const t=u.relayTest,url=u.relayUrl.trim();tail.push(h('p',{cls:'f1line'},'Its address ',A.urlField()));
    if(!t)tail.push(row(btn('Test it',A.test),btn(`Start ${TN}`,null,{idle:true,dis:true})));
    if(t==='testing')tail.push(h('p',{cls:'f1res',role:'status'},h('i',{cls:'f1spin','aria-hidden':'true'}),`Reaching ${url}\u2026`),row(btn(`Start ${TN}`,null,{idle:true,dis:true})));
    if(t==='ok')tail.push(h('p',{cls:'f1res ok',role:'status'},h('b',{},`${url} answered.`),' ',u.relayServes?`It is a Huddle relay, and it lets ${TN} in.`:(u.relayMsg||'').replace(/^It answered[,.] ?/,'')),err,row(btn(`Start ${TN}`,A.start),lnk('Back',A.toName)));
    if(t==='key')tail.push(h('p',{cls:'f1res',role:'status'},h('b',{},`It answered, and does not let ${TN} in yet.`),` It is a Huddle relay, and lets in only the teams given to it. Where it runs, add ${TN}\u2019s key, after a comma if it serves other teams:`),h('p',{cls:'f1key mono'},`huddle relay serve --team ${u.relayKey||''}`),row(btn('Test again',A.test),A.copy(u.relayKey||'','Copy the key','lnk'),A.copy(`huddle relay serve --team ${u.relayKey||''}`,'Copy the line','lnk')));
    if(t==='refused'||t==='bad'){const said=u.relaySaid;tail.push(h('p',{cls:'f1res bad',role:'alert'},h('b',{},said?said[0]:t==='refused'?`${url} answered, and said no.`:`${url||'The relay'} did not answer.`),' ',said?said[1]:t==='bad'?'Check the address, that the relay runs, and that its port is open.':(u.relayMsg||'').slice(0,200)),row(btn('Test again',A.test),lnk('None yet, for now',()=>A.pickRelay('none'))))}}
   if(r==='none')tail.push(more('Computers that cannot reach each other directly do not connect, and the Team page says which. You can choose a relay later, on This computer.'),err,row(btn(`Start ${TN}`,A.start),lnk('Back',A.toName)));
   return S(teamName(),h('div',{cls:'f1ways'},ways),...tail)}
  case'working':return S(teamName(),h('p',{cls:'f1res',role:'status','data-tie':'wait'},'Making the team on this computer.'));
  case'restart':case'b-restart':return S(teamName(),h('p',{cls:'f1res',role:'status','data-tie':'wait'},'Looking for Huddle every few seconds.'));
  case'fail':return S(teamName(),h('p',{cls:'f1res','data-tie':'stop'},h('b',{},'Not back after a minute.'),' ',u.failShort||'Open Huddle from your applications.'),row(btn('Try again',A.retry)));
  /* in the team: the agents */
  case'started':case'agents-out':{const on=(T.agents||[]).filter(a=>a.state==='found').map(a=>a.name),out=(T.agents||[]).filter(a=>a.state==='out').map(a=>a.name),n=on.length;
   return S(say(n?`Connect ${C.list(on)}, so that ${n===1?'its':'their'} sessions in your projects reach your teammates.`:'Every agent here is left out. Send the link now, and connect them later.'),
    row(n?btn(`Connect ${C.list(on)}`,A.connect,{win:true}):btn('Send the link',A.skipAgents),n?lnk('Send the link first',A.skipAgents):null),
    more(out.length?`${C.list(out)} ${out.length===1?'is':'are'} left out. Press a name on the left to put it in.`:`Huddle adds its hooks to ${n===1?'its':'their'} settings, after you confirm it in Huddle\u2019s window. Press a name on the left to leave it out.`),u.missing?more(u.missing):null)}
  case'agents-code':return S(code(u.code,'The window lists the files Huddle changes. Nothing is written until you type the code there.'),row(lnk('Hide the code',A.hideCode)));
  case'agents-cancelled':{const on=(T.agents||[]).filter(a=>a.state==='found').map(a=>a.name);return S(say(`Connect ${C.list(on)} again, or send the link first.`),row(btn(on.length===1?`Connect ${on[0]} again`:'Connect them again',A.connect,{win:true}),lnk('Send the link first',A.skipAgents)))}
  case'agents-limit':return S(say(`Connect ${(T.agents||[]).filter(a=>a.state==='found').length===1?'it':'them'} at ${hm(u.limit)}, or send the link first.`),row(btn(`Connect at ${hm(u.limit)}`,null,{idle:true,dis:true}),lnk('Send the link first',A.skipAgents)));
  /* the link */
  case'agents-nowin':case'agents-none':case'link':return S(say('Send the link to the people you work with.'),h('p',{cls:'f1link mono','aria-label':'The team link'},linkText(u.link)||'Getting the link\u2026'),row(u.link?A.copy(u.link,'Copy the link','k',A.copiedLink):null,lnk('Four words for one person',A.words)),more(`Anyone with it can join ${TN}, so send it privately.`));
  case'link-words':return S(say('Send these four words to one person.'),h('p',{cls:'f1four mono','data-ring':''},u.words.words),row(A.copy(u.words.words,'Copy the words','k',A.copiedWords),lnk('The link instead',A.linkInstead)),more(`They let in one computer, once, within ${C.plural(u.words.hours||24,'hour')}, while this computer is online.`));
  case'waiting':return S(say(u.words?'When someone uses the words, their strand starts here.':'When someone opens the link, their strand starts here.','q'),row(A.copy(u.words?u.words.words:u.link,u.words?'Copy them again':'Copy it again','lnk',A.copiedAgain),u.words?lnk('The link instead',A.linkInstead):lnk('Make a new link',A.newLink)));
  case'waiting-later':return S(say(u.words?`The words work while this computer is online, within ${C.plural(u.words.hours||24,'hour')}.`:'The link still works while this computer is online.','q'),row(A.copy(u.words?u.words.words:u.link,u.words?'Copy them again':'Copy it again','lnk',A.copiedAgain),u.words?lnk('The link instead',A.linkInstead):lnk('Make a new link',A.newLink)));
  case'link-new':return S(say('Only the new link lets anyone in now.','q'),row(A.copy(u.link,'Copy it again','lnk',A.copiedAgain)));
  /* the friend */
  case'arrived':case'b-joined':return T.second?S(say('Your projects let it in.'),row(btn('Open the team',A.openTeam))):S(say(`Compare words with ${o}, so that you both know it is ${o}.`),row(btn(`Compare words with ${o}`,A.compare,{win:true}),lnk('Later',A.later)),more('Twelve words, read to each other by voice or in person.'));
  case'compare':case'b-compare':return S(u.cmp?wordsGrid(T,u.cmp):say('Reading the words\u2026','q'),err,row(btn('They all match',A.match),btn('They do not',A.noMatch,{o:true})));
  case'compare-code':case'b-compare-code':return S(code(u.code,`Then ${om(T)} counts as ${o} on this computer.`),row(lnk('Hide the code',A.hideCode)));
  case'compare-not':case'b-compare-not':return T.starter&&A.takeOut?S(h('div',{cls:'sure',role:'group','aria-label':`Take ${om(T)} out of ${TN}?`},h('p',{},h('b',{},`Take ${om(T)} out of ${TN}?`),` ${o} can join again with a new link, and you compare then.`),h('div',{cls:'row9 r0'},btn('Take it out',A.takeOut),btn('Keep it for now',A.keepIt,{o:true}))))
   :S(h('div',{cls:'sure',role:'group','aria-label':'The words do not match'},h('p',{},h('b',{},`Tell ${o} another way, by voice or in person.`),` Someone may be in ${TN} as ${o}, or as you. Give no one access until you know.`),h('div',{cls:'row9 r0'},btn('Read them again',A.compare,{o:true}))));
  case'compared':return S(say(`Make a project with ${o}, so that you see each other\u2019s sessions in it.`),row(btn(`Make a project with ${o}`,A.projectOpen)),more('A project shares the sessions of some repositories with some people.'));
  case'project-name':{const f=A.projField();f.style.setProperty('--mine',col(T.me));const reps=u.reposSeen||[];
   return S(f,h('p',{cls:'f1line'},'Sessions in ',reps.length?D.pick(u.repo||'a repository',[...reps,['','another']],v=>A.setRepo(v),'Repository'):null,reps.length&&!u.repoTyping?null:A.repoField(),' reach you and ',h('b',{},o),'.'),err,row(btn(u.proj.trim()?`Make ${u.proj.trim()}`:'Make it',A.makeProject,{win:true,k:'pmake'}),lnk('Cancel',A.projectCancel)))}
  case'project-code':return S(code(u.code,`Then ${u.proj.trim()} is made, and ${o} is in it.`),row(lnk('Hide the code',A.hideCode)));
  case'project-made':{const fs=u.folders||[];
   return S(say(`Start a session in ${T.project.name}, live from the start, so that ${o} can join it.`),h('p',{cls:'f1line'},'Start Claude Code in ',fs.length?D.pick(u.folder||'a folder',[...fs.map(f=>[f,f]),['','another']],v=>A.setFolder(v),'Folder'):null,fs.length&&!u.folderTyping?null:A.folderField(),'.'),err,row(btn('Start it',A.startSession,{win:true})),more(`Codex sessions start in Codex itself. Started in a folder of ${T.project.repos.join(', ')}, it shows here.`))}
  case'session-code':return S(code(u.code,`Then Claude Code starts in ${u.folder}, live.`),row(lnk('Hide the code',A.hideCode)));
  case'session-let':return S(say(`Let ${o} join it for an hour. ${o} watches and can suggest; you can let ${o} drive.`),err,row(btn(`Let ${o} join`,A.letJoin,{win:true}),lnk('Open the session',A.openSession)));
  case'session-let-code':return S(code(u.code,`Then ${o} may watch your sessions in ${T.project.name} in full, for an hour.`),row(lnk('Hide the code',A.hideCode)));
  case'session-live':return S(say(`${o} is told your session is live. When ${o} joins, both strands lie together here.`,'q'),row(lnk('Open the session',A.openSession)));
  case'together':case'b-together':return S(row(btn('Open the session',A.openSession),lnk('Open the team',A.openTeam)));
  /* the one who joins, before joining */
  case'paste':return S(A.pasteField('f1paste'),err,row(btn('Read it',A.read,{o:!u.text.trim(),dis:!u.text.trim()}),lnk(T.u.inTeam?'Back':'Start a team instead',T.u.inTeam?A.home:A.toName)),h('span',{'data-tie':'tip-ink','data-key':'paste',cls:'f1anchor'}));
  case'not-link':return S(A.pasteField('f1paste'),h('p',{cls:'bad',role:'alert'},'Huddle could not read a team link or four words in that.'),more('Open the message it came from and copy the hd1- link inside it.'),row(btn('Read it',A.read,{o:true}),lnk('Start a team instead',A.toName)),h('span',{'data-tie':'tip-ink','data-key':'paste',cls:'f1anchor'}));
  case'read':case'taken':case'name-bad':{const me=R.kind==='me';const f=me?null:A.joinField(k==='taken'?`Your name in ${TN}`:'Your name');if(f)f.style.setProperty('--mine',col(T.me));const nm=me?R.name:(u.joinName||'').trim();
   const joinBtn=h('button',{cls:'k','data-tie':'ring','data-ring':'','data-k':'join-as',on:A.join},me?`Join as ${R.name}`:R.kind==='words'?(nm?`Join as ${nm}`:'Join'):(nm?`Join ${TN} as ${nm}`:`Join ${TN}`));
   return S(h('p',{cls:'f1tn'},R.kind==='words'||me?'four words':TN),R.kind==='link'?h('p',{cls:'f1ghost','data-tie':'ghost'},h('b',{},C.plural(R.computers||1,'computer')),' on the link'):h('p',{cls:'f1ghost','data-tie':'ghost'},me?'made on your other computer':'made on a computer in the team'),
    f?h('div',{cls:'f1jrow'},f):null,k!=='read'&&T.err?.msg?h('p',{cls:'bad',role:'alert'},k==='taken'?`${T.err.name} is taken in ${TN}: type another name.`:T.err.msg):k==='read'?err:null,
    row(joinBtn,lnk('Not now',A.home)),more(me?`${T.machine||'This computer'} joins as one more of ${R.name}\u2019s computers.`:`Joining shows you to them and them to you. Nothing else is shared until a project includes you.${R.here&&!R.here.others?` This computer leaves ${R.here.name}, where it is alone.`:''}`))}
  case'joining':return S(h('p',{cls:'f1tn'},R.team||'four words'),R.kind==='link'?h('p',{cls:'f1ghost','data-tie':'ghost'},h('b',{},C.plural(R.computers||1,'computer')),' on the link'):null,h('p',{cls:'f1res',role:'status','data-tie':'wait'},R.kind==='link'?`Asking them to let ${T.machine||'this computer'} in.`:`Asking the computer that made them to let ${T.machine||'this computer'} in.`));
  case'old':case'used':case'unanswered':return S(h('p',{cls:'f1tn'},k==='old'?TN:'four words'),h('p',{cls:'f1ghost','data-tie':'ghost','data-end':'cut'},k==='old'?[h('b',{},'replaced:'),' the link no longer lets anyone in']:[h('span',{cls:'mono'},linkText(u.text.trim())),' refused']),
   say(k==='old'?'Ask the person who sent it for the new link.':'Ask for four new words, made while that computer is online, or for the team link.'),A.pasteField('f1paste'),row(btn('Read it',A.read,{o:true}),k==='unanswered'?btn('Try again',A.join,{o:true}):null),k==='unanswered'&&u.tried?more(`Tried at ${hm(u.tried)}.`):null,h('span',{'data-tie':'stop',cls:'f1anchor'}));
  case'offline':return S(h('p',{cls:'f1tn'},TN),h('p',{cls:'f1ghost','data-tie':'ghost'},h('b',{},C.plural(R.computers||1,'computer')),` on the link did not answer at ${hm(u.tried||T.now)}`),say('Ask the person who sent it to open Huddle on their computer, then try again.'),row(h('button',{cls:'k','data-tie':'ring','data-ring':'',on:A.join},'Try again'),lnk('Not now',A.home)));
  case'other':{const ps=u.otherPeople||[],stop=ps.length?C.list(ps.slice(0,3))+(ps.length>3?' and the others':'')+(ps.length===1?' stops':' stop'):'Its people stop';
   return S(h('p',{cls:'f1tn'},TN),h('p',{cls:'f1ghost','data-tie':'ghost'},h('b',{},C.plural(R.computers||1,'computer')),' on the link'),h('div',{cls:'sure',role:'group','aria-label':`Leave ${T.err.other} and join ${TN}?`,'data-tie':'ring'},h('p',{},h('b',{},`Leave ${T.err.other} and join ${TN}?`),` ${stop} seeing this computer, and you leave ${T.err.other}\u2019s projects.`),h('div',{cls:'row9 r0'},btn(`Leave ${T.err.other} and join ${TN}`,A.leaveJoin),btn(`Stay in ${T.err.other}`,A.home,{o:true}))))}
  /* the one who joined, in the team */
  case'b-compared':{const on=(T.agents||[]).filter(a=>a.state==='found').map(a=>a.name);return S(say(`Connect ${C.list(on)}, so that ${on.length===1?'its':'their'} sessions reach ${o} once a project includes you.`),row(btn(`Connect ${C.list(on)}`,A.connect,{win:true}),lnk('Later',A.skipAgents)),more(`Huddle adds its hooks to ${on.length===1?'its':'their'} settings, after you confirm it in Huddle\u2019s window.`))}
  case'b-agents-code':return S(code(u.code,'The window lists the files Huddle changes. Nothing is written until you type the code there.'),row(lnk('Hide the code',A.hideCode)));
  case'b-agents-done':return S(say(`When ${o} adds you to a project, it shows here.`,'q'),row(lnk('Make one yourself',A.newProject)));
  case'b-added':return S(say(`When ${o} starts a session in ${T.project.name}, it shows here and you can join it.`,'q'),row(lnk('Open the team',A.openTeam)));
  case'b-session':return S(say(`Join ${o}\u2019s session. You watch and can suggest; ${o} can let you drive.`),row(btn(`Join ${o}\u2019s session`,A.joinSession),lnk('Not now',A.openTeam)));
  case'b-session-wait':return S(say(`Joining needs ${o}\u2019s yes. When ${o} lets you, you can join it here.`,'q'),row(A.askJoin?lnk(`Ask ${o} to let you join`,A.askJoin):null))}
 return null};
const om=T=>T.otherMachine||T.other;
}
