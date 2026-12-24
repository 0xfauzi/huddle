'use strict';
/* Rights and checks (rights.js). Who may do what with whose work, drawn as leases on today's clock.

   Each person with a right either way today has a strand, as on Team. A right is a thread that leaves the strand
   at the moment it was given and runs beside it: above, in their colour, when they may act in your sessions; below,
   in your colour, when you may act in theirs. Its width is the right: watching in full a fine thread, approving a
   middle one, driving a thick one (the driver is thick everywhere on the page). The clock goes on past now: a live
   right runs on as a pale band to an open ring where it runs out. One that ended is grey: it bends back into the
   strand where it ran out, or stops at a cut where it was taken back. A right taken back that a computer has not
   heard of yet goes on past the cut as a grey hair to where it would have ended: it stops there at the latest.

   R.access draws "Who may do what" (wide: words beside each thread, names at the right; narrow: the drawing alone,
   and a sentence per person under it). R.strip draws one person's rights in their panel. Nothing is drawn that
   Huddle does not keep. */
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,{h,sv}=C;
const R={};HUD.rights=R;
const HOUR=3600000,MIN=60000;
const hm=C.hm;

/* ---------- words (the daemon's: watch in full, approve commands, drive) ---------- */
const where=g=>g.label||`all of ${g.project}`;
R.where=where;
/* on the thread: short, the verb and the place */
const TAG={'drive':g=>`drive ${where(g)}`,'watch-full':g=>`watch ${where(g)}`,'approve':g=>`approve in ${where(g)}`};
R.tag=(g,me)=>(g.grantor===me?'':'you ')+TAG[g.right](g);
/* in a sentence: "bob may drive retry-timeouts", "you may approve commands in dana's refund-emails" */
const MAY={'drive':g=>`drive ${where(g)}`,'watch-full':g=>`watch ${where(g)} in full`,'approve':g=>`approve commands in ${where(g)}`};
const MAYT={'drive':(g,o)=>`drive ${o}\u2019s ${where(g)}`,'watch-full':(g,o)=>`watch ${o}\u2019s ${where(g)} in full`,'approve':(g,o)=>`approve commands in ${o}\u2019s ${where(g)}`};
R.may=(g,me)=>g.grantor===me?MAY[g.right](g):MAYT[g.right](g,g.grantor);
const when=ms=>D.today(ms)?hm(ms):`${D.day(ms)}, ${hm(ms)}`;
R.when=when;
R.endWords=(g,me)=>g.state==='live'?`until ${when(g.expires_at)}`:g.state==='expired'?`ran out at ${when(g.expires_at)}`:
 g.ended_by===me?`taken back at ${when(g.ended_at)}`:`${g.ended_by===g.grantor?g.grantor:g.ended_by||'it was'} took it back at ${when(g.ended_at)}`;
/* the whole sentence: for a screen reader, the panel, and narrow screens */
R.sentence=(g,me)=>{const who=g.grantor===me?g.grantee:'You';const s=`${who} ${g.state==='live'?'may':'could'} ${R.may(g,me)}`;
 return s+(g.state==='live'?`, until ${when(g.expires_at)}.`:g.state==='expired'?`. It ran out at ${when(g.expires_at)}.`:`. ${g.ended_by===me?'You':g.ended_by} took it back at ${when(g.ended_at)}.`)};
R.late=g=>g.late&&g.late.length?`${C.list(g.late)} ${g.late.length>1?'have':'has'} not heard yet. It stops when it does, and at ${hm(g.expires_at)} at the latest.`:'';
const left=ms=>{const m=Math.max(0,Math.round((ms-Date.now())/MIN));return m<60?C.plural(m,'minute'):m%60?`${Math.floor(m/60)} h ${m%60} min`:C.plural(m/60,'hour')};
R.left=left;
const STR={'drive':3,'approve':2,'watch-full':1};
const cap=s=>/^[a-z0-9]+-[a-z0-9-]+\b/.test(s)||NAMES.has(s.split(' ')[0])?s:s[0].toUpperCase()+s.slice(1);const NAMES=new Set();R.names=a=>a.forEach(n=>NAMES.add(n));
R.cap=cap;

/* ---------- the clock: today until now (clock.js), then on past now at the same scale ---------- */
R.clock=(x0,x1,now,T0,fut)=>{const span=fut-T0,nowX=x0+(now-T0)/span*(x1-x0);const c=K.make(x0,nowX,{now,t0:T0});
 c.fut=fut;c.futX=x1;c.pxh=(x1-x0)/(span/HOUR);c.XF=ms=>ms<=now?c.X(Math.max(T0,ms)):Math.min(x1,nowX+(ms-now)/HOUR*c.pxh);return c};
R.axis=(box,c)=>{K.axis(box,c,{startText:hm(c.T0)});requestAnimationFrame(()=>{const st=box.querySelector('.tm-t.st');if(!st)return;const r=st.getBoundingClientRect();for(const e of box.querySelectorAll('.tm-t:not(.st):not(.now)'))if(e.getBoundingClientRect().left<r.right+28)e.hidden=true});const m0=K.midnight(c.now),step=c.pxh<20?4:c.pxh<52?2:1;let last=c.nowX;
 for(let t=Math.ceil((c.now+HOUR*.5-m0)/HOUR/step)*step*HOUR+m0;t<=c.fut;t+=step*HOUR){const x=c.XF(t);if(x-last<46||c.futX-x<20)continue;box.append(D.at(h('span',{cls:'tm-t rg-after'},hm(t)),x,0));last=x}};

/* ---------- the model: a row for each person with a right either way today ---------- */
R.model=(A,team,o={})=>{R.names(team.map(p=>p.name));const me=A.me,now=A.now,m0=K.midnight(now),P=Object.fromEntries(team.map(p=>[p.name,p])),AP=Object.fromEntries(A.people.map(p=>[p.person,p]));
 const rows=new Map();const row=n=>{if(!rows.has(n))rows.set(n,{name:n,p:P[n]||{name:n,online:true,computers:[]},a:AP[n]||{},they:[],you:[]});return rows.get(n)};
 for(const g of A.grants){const other=g.grantor===me?g.grantee:g.grantor;if(other===me)continue;if(g.state!=='live'&&(g.ended_at||g.expires_at)<m0)continue;row(other)[g.grantor===me?'they':'you'].push({g,side:g.grantor===me?'they':'you'})}
 if(o.add)row(o.add);
 const quiet=rows.size===0?[]:team.filter(p=>!p.me&&!rows.has(p.name)).map(p=>p.name);
 for(const r of rows.values()){const live=[...r.they,...r.you].filter(t=>t.g.state==='live');r.live=live.length;
  r.strength=Math.max(0,...r.they.map(t=>STR[t.g.right]));r.first=Math.min(Infinity,...[...r.they,...r.you].map(t=>t.g.issued_at));r.firstEnd=live.length?Math.min(...live.map(t=>t.g.expires_at)):Infinity}
 /* the order does not change when a right ends or is taken back: strongest right given today, then the earliest */
 const out=[...rows.values()].sort((a,b)=>b.strength-a.strength||a.first-b.first||(a.name<b.name?-1:1));
 if(!out.length&&!o.add)for(const p of team)if(!p.me){const r=row(p.name);r.strength=0;r.live=0;out.push(r)}
 for(const r of out)r.say=sayRow(r,me,now);
 return{now,me,max:A.max_hours,rows:out,quiet,grants:A.grants,A}};
/* what is true of a person now that the threads do not already say: here or away, in your session now, words */
function sayRow(r,me,now){const x=[];const tl=r.they.filter(t=>t.g.state==='live');
 if(!r.p.online)x.push(`away since ${hm(r.p.last_seen||now)}`);
 const using=tl.find(t=>(t.g.watching||[]).length);if(using)x.push(using.g.right==='drive'||using.g.label?`in ${using.g.label||'your session'} now`:'watching now');
 if(r.a.words==='changed')x.push('a new computer since you compared words');else if(r.a.words==='unverified')x.push('words not compared');
 const late=[...r.they,...r.you].find(t=>t.g.late&&t.g.late.length);if(late)x.push(`${late.g.late[0]} has not heard yet`);
 return{d:x[0]||'',x:x.slice(1).map(cap).join('. ')}}

/* ---------- the drawing ---------- */
const cv=document.createElement('canvas').getContext('2d');const tw=(t,px=14,wt=400)=>{cv.font=`${wt} ${px}px Host, sans-serif`;return cv.measureText(t).width};
/* o: width, narrow, focus (a name), give {to,right,project,label,hours}, cutNow (an id, or '*'), inkNow (an id),
   sel (an id: its "Take back" shows), onName, onTake, onSel */
R.access=(M,o)=>{const Wd=o.width,narrow=!!o.narrow,me=M.me,now=M.now;
 const stage=h('div',{cls:'tm-stage rg-stage'+(narrow?' nar':'')});stage.style.width=Wd+'px';
 const nameW=narrow?Math.min(150,Math.max(84,Wd*.22)):o.panel?Math.max(220,Wd*.26):Math.max(250,Math.min(330,Wd*.23));
 const nameX=Wd-nameW,futX=nameX-(narrow?18:150);
 const W=narrow?{'watch-full':3.2,'approve':6,'drive':10}:{'watch-full':4,'approve':7.5,'drive':12.5},hair=narrow?1.4:1.5,OFF=narrow?15:21,ramp=narrow?20:30;
 const G=o.give&&o.give.to?o.give:null;
 /* the threads, as items on rows */
 for(const r of M.rows){r.items=[...r.they,...r.you].map(t=>({...t}));
  if(G&&G.to===r.name)r.items.push({g:{id:'~give',grantor:me,grantee:r.name,right:G.right,project:G.project,label:G.label,issued_at:now,expires_at:now+G.hours*HOUR,state:'give'},side:'they'});
  for(const t of r.items){const g=t.g;t.live=g.state==='live'||g.state==='give';t.tag=R.tag(g,me);t.lw=narrow?0:tw(t.tag,14,600)+8;
   t.end=g.state==='give'?`until ${hm(g.expires_at)}`:g.state==='live'?hm(g.expires_at):g.state==='expired'?`ran out ${hm(g.expires_at)}`:g.ended_by&&g.ended_by!==me?`${g.ended_by} took it back ${hm(g.ended_at)}`:`taken back ${hm(g.ended_at)}`;
   t.ew=narrow?0:tw(t.end,14)+(t.live&&g.state!=='give'?84:0)}}
 /* how far back today's part begins: 08:00, or earlier when the words before a thread need the room */
 const items=M.rows.flatMap(r=>r.items),m0=K.midnight(now),todays=items.map(t=>t.g.issued_at).filter(t=>t>=m0);
 const ends=items.filter(t=>t.live).map(t=>t.g.expires_at);
 const fut=Math.max(now+2*HOUR,Math.ceil((Math.max(now,...ends)+10*MIN-m0)/HOUR)*HOUR+m0);
 let T0=K.first(now,todays);
 for(let k=0;k<3&&!narrow;k++){const pxh=(futX-0)/((fut-T0)/HOUR);let need=T0;for(const t of items){if(t.g.issued_at<m0)continue;const back=(t.lw+18)/pxh*HOUR;need=Math.min(need,t.g.issued_at-back)}
  const n=Math.max(K.first(now,todays)-HOUR,Math.floor((need-m0)/HOUR)*HOUR+m0);if(n>=T0)break;T0=n}
 const c=R.clock(0,futX,now,T0,fut);
 const svg=sv('svg',{width:Wd,height:10,'aria-hidden':'true',class:'tm-ink'});stage.append(svg);
 const gBack=sv('g',{}),gHair=sv('g',{}),gMid=sv('g',{}),gTop=sv('g',{}),gHit=sv('g',{class:'rg-hits'});svg.append(gBack,gHair,gMid,gTop,gHit);
 const ax=h('div',{cls:'tm-axis'});stage.append(ax);R.axis(ax,c);
 const axisH=narrow?40:46;let y=axisH+(narrow?22:30);
 const threads=[];
 for(const r of M.rows){const col=D.col(r.name),mine=D.col(me),it=r.items;
  for(const t of it){const g=t.g;t.x1=c.XF(g.issued_at);t.pre=g.issued_at<T0;t.x2=t.live?c.XF(g.expires_at):c.XF(g.ended_at);
   t.after=!narrow&&(g.state==='give'||t.x1-t.lw-10<0);if(t.after){t.ew+=t.lw+8;}
   /* the words after an ended thread never lie across now: when they would, they go after it */
   t.ex=g.late&&g.late.length?c.XF(g.expires_at)+9:t.x2+(t.live||g.late?9:g.state==='expired'?6:9);
   if(!narrow&&!t.live&&t.ex<c.nowX+4&&t.ex+t.ew>c.nowX-6){t.ex=c.nowX+10;t.ew+=t.ex-t.x2}}
  /* lanes: each thread takes the lane nearest the strand that is free from its words before it to its words after */
  let nUp=0,nDn=0;
  for(const side of['they','you']){const L=[];const list=it.filter(q=>q.side===side).sort((a,b)=>(b.g.state==='give')-(a.g.state==='give')||a.g.issued_at-b.g.issued_at);
   for(const t of list){let k=0;const a=t.x1-(t.after?0:t.lw+10),b=t.x2+(narrow?14:t.ew+18);
    if(t.g.state==='give'){t.lane=1;L[0]=b;nUp=Math.max(nUp,1);continue}
    while(L[k]!=null&&L[k]>a)k++;L[k]=b;t.lane=k+1;if(side==='they')nUp=Math.max(nUp,k+1);else nDn=Math.max(nDn,k+1)}}
  const yh=y+Math.max(1,nUp)*OFF+(narrow?2:4);r.y=yh;
  for(const t of it)t.y=yh+(t.side==='they'?-1:1)*t.lane*OFF;
  y=yh+Math.max(nDn*OFF+(narrow?18:24),narrow?28:40)+(narrow?6:12);
  /* the strand: a hair across in their colour while they are here; from when they left, a pale hair and a ring */
  const off=!r.p.online,xl=off&&r.p.last_seen&&r.p.last_seen>T0?c.XF(r.p.last_seen):null;
  gHair.append(sv('path',{d:`M0 ${yh}H${off?(xl??0):nameX-12}`,class:'tm-hair',style:`stroke:${col};stroke-width:${hair}`}));
  if(off){gHair.append(sv('path',{d:`M${xl??0} ${yh}H${nameX-12}`,class:'tm-hair',style:`stroke:var(--life);stroke-width:${hair}`}));if(xl)gTop.append(sv('circle',{cx:xl,cy:yh,r:4.2,class:'tm-ring',style:`stroke:${col}`}))}
  for(const t of it){const g=t.g,live=g.state==='live',give=g.state==='give',w=W[g.right],tc=t.side==='they'?col:mine,ty=t.y,grey=!live&&!give;
   const gg=sv('g',{class:'rg-th'+(grey?' old':'')+(give?' give':''),'data-g':g.id});gMid.append(gg);
   const xs=t.x1,xe=live||give?c.nowX:t.x2,fresh=live&&!t.pre&&xe-xs<ramp,xeR=fresh?xs+ramp:xe;
   /* to now: a ribbon that leaves the strand, and for one that ran out, bends back into it */
   if(!give){const pts=[],rp=t.pre?0:ramp,back=g.state==='expired'?ramp:0;
    for(let x=xs;x<=xeR+.01;x+=1.25){const u=rp?K.sst((x-xs)/rp):1,v=back?K.sst((xe-x)/back):1,uw=rp?K.sst((x-xs-rp*.6)/(rp*.5)):1,vw=back?K.sst((xe-x-back*.6)/(back*.5)):1;pts.push({x,y:yh+(ty-yh)*Math.min(u,v),w:hair+(w-hair)*Math.min(uw,vw)})}
    if(pts.length>1){gg.append(sv('path',{d:K.ribbon(pts.map(q=>({...q,w:q.w+5})),{flatStart:t.pre}),class:'rg-halo'}),sv('path',{d:K.ribbon(pts,{flatStart:t.pre}),class:'rg-band',style:`fill:${grey?'var(--dot)':tc}`}))}}
   else{/* not given yet: a grey thread from the strand at now */
    const pts=[];for(let x=c.nowX;x<=c.nowX+ramp;x+=1.25){const u=K.sst((x-c.nowX)/ramp);pts.push({x,y:yh+(ty-yh)*u,w:1.4+(w-1.4)*K.sst((x-c.nowX-ramp*.6)/(ramp*.5))})}gg.append(sv('path',{d:K.ribbon(pts,{flatStart:false}),class:'rg-band',style:`fill:${tc}`}))}
   /* after now: a pale band to the ring where it runs out */
   if(live||give){const x0=give?c.nowX+ramp:fresh?xeR:c.nowX,xr=t.x2;
    if(xr-x0>6)gg.append(sv('path',{d:`M${x0} ${ty}H${xr-5}`,class:'rg-fut',style:give?`stroke:color-mix(in srgb,${tc} 45%,var(--bg));stroke-width:${w};stroke-dasharray:7 5`:`stroke:color-mix(in srgb,${tc} 30%,var(--bg));stroke-width:${w}`}));
    gg.append(sv('circle',{cx:xr,cy:ty,r:narrow?3.8:4.6,class:'tm-ring rg-ring',style:`stroke:${tc}`}))}
   /* just taken back: what was left of it, drawn so it can run back into now */
   if(g.state==='revoked'&&o.cutNow&&(o.cutNow===g.id||o.cutNow==='*'&&g.ended_at>=now-1000)){const xr=c.XF(g.expires_at);gg.dataset.was=tc;
    gTop.append(sv('path',{d:`M${c.nowX} ${ty}H${xr-4.6}`,class:'rg-fut rg-ghost','data-g':g.id,style:`stroke:color-mix(in srgb,${tc} 30%,var(--bg));stroke-width:${w}`}),sv('circle',{cx:xr,cy:ty,r:4.6,class:'tm-ring rg-ring rg-ghost','data-g':g.id,style:`stroke:${tc}`}))}
   /* taken back, and a computer has not heard yet: a grey hair on to where it would have ended */
   if(g.state==='revoked'&&g.late&&g.late.length){const xr=c.XF(g.expires_at);gg.append(sv('path',{d:`M${t.x2+6} ${ty}H${xr-4.6}`,class:'rg-latehair'}),sv('circle',{cx:xr,cy:ty,r:narrow?3.8:4.6,class:'tm-ring',style:'stroke:var(--dot)'}))}
   if(g.state==='revoked'||g.state==='void')gTop.append(sv('line',{x1:t.x2+1.5,x2:t.x2+1.5,y1:ty-w/2-5,y2:ty+w/2+5,class:'tm-cut rg-cut','data-g':g.id}));
   if((g.watching||[]).length&&live)gTop.append(sv('circle',{cx:c.nowX,cy:ty,r:2.2,class:'rg-using'}));
   /* a wide, unseen stroke to point at or press */
   gHit.append(sv('path',{d:`M${xs} ${ty}H${live||give?t.x2:t.x2}`,class:'rg-hit','data-g':g.id}));
   threads.push({t,r,gg});
   if(narrow)continue;
   /* the words: before the thread (or after its end, when there is no room before), and the end */
   const btn=h('button',{cls:'rg-tag'+(grey?' old':'')+(give?' give':''),'data-g':g.id,'data-k':'g:'+g.id,'aria-label':give?'Not given yet: '+R.sentence({...g,state:'live'},me):R.sentence(g,me)+(g.late?' '+R.late(g):''),on:()=>o.onSel?.(g)},
    t.side==='you'?[h('i',{},'you '),TAG[g.right](g)]:TAG[g.right](g));
   const end=h('span',{cls:'rg-end'+(grey?' old':'')+(give?' give':''),'data-ge':g.id},t.end);
   const take=live&&g.grantor===me&&o.onTake?D.lnk('Take back',()=>o.onTake(g),{cls:'lnk rg-take'+(o.sel===g.id?' on':''),'aria-label':'Take back: '+R.sentence(g,me),'data-g':g.id,'data-k':'t:'+g.id}):
    live&&g.grantee===me&&o.onTake?D.lnk('Drop it',()=>o.onTake(g),{cls:'lnk rg-take'+(o.sel===g.id?' on':''),'aria-label':'Drop: '+R.sentence(g,me),'data-g':g.id,'data-k':'t:'+g.id}):null;
   const ex=t.ex;
   if(t.after)stage.append(D.at(h('span',{cls:'rg-aft','data-ge':g.id},btn,end,take),ex,ty));
   else{const lb=D.at(btn,null,ty);lb.style.right=(Wd-xs+(t.pre?6:8))+'px';stage.append(lb,D.at(h('span',{cls:'rg-aft','data-ge':g.id},end,take),ex,ty))}}
  /* the name, and what is true now that the threads do not say */
  const nm=h('div',{cls:'tm-r rg-r'+(r.p.online?'':' off')+(o.focus===r.name?' keep':''),'data-who':r.name},h('div',{cls:'l1'},h('button',{cls:'nm','data-k':'nm:'+r.name,on:()=>o.onName?.(r.name)},r.name),narrow?null:h('span',{cls:'d'},r.say.d)),!narrow&&r.say.x?h('p',{cls:'x'},cap(r.say.x)+'.'):null);
  nm.style.setProperty('--who',col);stage.append(D.at(nm,nameX,yh,{w:nameW}))}
 const Hgt=Math.max(y,axisH+40);svg.setAttribute('height',Hgt);stage.style.height=Hgt+'px';
 K.lines(gBack,c,axisH-8,Hgt-10);
 return{stage,c,nameX,threads}};

/* hover or focus a right: it stands out, and its "Take back" shows. A press does the same on a touch screen. */
R.hover=(stage,o={})=>{const on=id=>{stage.classList.toggle('hot',!!id);for(const e of stage.querySelectorAll('[data-g],[data-ge]'))e.classList.toggle('on',!!id&&(e.dataset.g===id||e.dataset.ge===id))};
 const keep=()=>o.sel||null;
 for(const e of stage.querySelectorAll('.rg-tag,.rg-take,.rg-hit')){e.addEventListener('pointerenter',()=>on(e.dataset.g));e.addEventListener('focus',()=>on(e.dataset.g));e.addEventListener('pointerleave',()=>on(keep()));e.addEventListener('blur',()=>on(keep()))}
 for(const e of stage.querySelectorAll('.rg-hit'))e.addEventListener('click',()=>o.onSel?.(e.dataset.g));
 if(o.sel)on(o.sel)};

/* ---------- narrow: a sentence for each person under the drawing; each right in it can be pressed ---------- */
R.list=(M,o)=>{const me=M.me,ul=h('ul',{cls:'tm-list rg-list','aria-label':'Rights, person by person'});
 for(const r of M.rows){const parts=[];const they=r.items.filter(t=>t.side==='they'&&t.g.state!=='give'),you=r.items.filter(t=>t.side==='you');
  const clause=t=>{const g=t.g,live=g.state==='live',sel=o.sel===g.id;const txt=t.side==='they'?(live?`may ${MAY[g.right](g)} until ${hm(g.expires_at)}`:`could ${MAY[g.right](g)}; ${R.endWords(g,me)}`):(live?`lets you ${MAY[g.right](g)} until ${hm(g.expires_at)}`:`let you ${MAY[g.right](g)}; ${R.endWords(g,me)}`);
   const b=h('a',{href:'#',role:'button',cls:'rg-cl'+(live?'':' old'),'aria-pressed':String(sel),'data-k':'c:'+g.id,on:e=>{e.preventDefault();o.onSel?.(sel?null:g.id)}},txt);b.onkeydown=e=>{if(e.key===' '){e.preventDefault();b.click()}};
   const out=[b];if(sel&&live)out.push(' ',D.lnk(t.side==='they'?'Take back':'Drop it',()=>o.onTake?.(g),{cls:'lnk rg-take on','aria-label':(t.side==='they'?'Take back: ':'Drop: ')+R.sentence(g,me),'data-k':'t:'+g.id}));
   if(sel&&g.late)out.push(h('span',{cls:'rg-lw'},' '+R.late(g)));return out};
  [...they,...you].forEach((t,i,a)=>{if(i)parts.push(i===a.length-1?', and ':', ');parts.push(...clause(t))});
  ul.append(h('li',{cls:r.p.online?'':'off','data-who':r.name},D.swatch(r.name,22),h('div',{},h('p',{},h('button',{cls:'nm',on:()=>o.onName?.(r.name)},r.name),' ',...(parts.length?parts:[h('span',{cls:'d'},'nothing yet')]),'.'),r.say.d?h('p',{cls:'x'},[r.say.d,...(r.say.x?r.say.x.split('. '):[])].map(cap).join('. ')+'.'):null)))}
 return ul};

/* ---------- motion: once, where something changed; none with reduced motion ---------- */
/* taken back: the pale band after now runs back into now, the ring goes with it, the thread greys, a cut is made */
R.cutMotion=(stage,id)=>{if(C.still.matches)return;
 for(const g of stage.querySelectorAll('.rg-th')){if(!(id==='*'?g.dataset.was:g.dataset.g===id))continue;const gid=g.dataset.g;
  const fut=stage.querySelector(`.rg-ghost.rg-fut[data-g="${gid}"]`),ring=stage.querySelector(`.rg-ghost.rg-ring[data-g="${gid}"]`),band=g.querySelector('.rg-band'),cut=stage.querySelector(`.rg-cut[data-g="${gid}"]`);
  const e={duration:420,easing:'cubic-bezier(.5,0,.2,1)',fill:'forwards'};
  if(fut){const b=fut.getBBox();fut.style.transformOrigin=`${b.x}px ${b.y}px`;fut.animate([{transform:'scaleX(1)'},{transform:'scaleX(0)'}],e)}
  if(ring&&fut){const x=+ring.getAttribute('cx'),nx=fut.getBBox().x;ring.animate([{transform:'translateX(0)',opacity:1},{transform:`translateX(${nx-x}px)`,opacity:0}],e)}
  if(band&&g.dataset.was)band.animate([{fill:g.dataset.was},{fill:g.dataset.was,offset:.45},{}],{duration:640,easing:'ease-out'});
  if(cut){cut.style.transformOrigin='center';cut.style.transformBox='fill-box';cut.animate([{transform:'scaleY(0)'},{transform:'scaleY(1)'}],{duration:240,delay:380,easing:'cubic-bezier(.2,.8,.2,1)',fill:'backwards'})}
  for(const w of stage.querySelectorAll(`[data-ge="${gid}"]`))w.animate([{opacity:0},{opacity:1}],{duration:200,delay:420,fill:'backwards'})}};
/* given: the band after now is drawn out from now to its ring */
R.inkMotion=(stage,id)=>{if(C.still.matches)return;const g=stage.querySelector(`.rg-th[data-g="${id}"]`);if(!g)return;const f=g.querySelector('.rg-fut'),ring=g.querySelector('.rg-ring');
 if(f){const L=f.getTotalLength();f.style.strokeDasharray=L;f.animate([{strokeDashoffset:L},{strokeDashoffset:0}],{duration:700,easing:'cubic-bezier(.3,.7,.2,1)',fill:'backwards'})}
 if(ring){ring.style.transformBox='fill-box';ring.style.transformOrigin='center';ring.animate([{opacity:0,transform:'scale(.4)'},{opacity:1,transform:'scale(1)'}],{duration:260,delay:640,fill:'backwards',easing:'cubic-bezier(.2,.8,.2,1)'})}
 for(const w of stage.querySelectorAll(`[data-ge="${id}"]`))w.animate([{opacity:0},{opacity:1}],{duration:200,delay:680,fill:'backwards'})};
/* a different length chosen: the ring slides from where it was to its new end */
R.slideMotion=(stage,fromX)=>{if(C.still.matches||fromX==null)return;const g=stage.querySelector('.rg-th.give');if(!g)return;const ring=g.querySelector('.rg-ring');if(!ring)return;
 const x=+ring.getAttribute('cx');ring.animate([{transform:`translateX(${fromX-x}px)`},{transform:'translateX(0)'}],{duration:320,easing:'cubic-bezier(.16,1,.3,1)'})};

/* ---------- one person's rights, in their panel ----------
   The same threads on a short clock (the first right today to the last ring). Each right has its words above its
   thread; "Take back" at the end of the words. */
R.strip=(items,o)=>{const me=o.me,now=o.now,Wd=o.width,box=h('div',{cls:'rg-strip'});
 const all=items.filter(t=>t.g.state==='live'||t.g.state==='give'||(t.g.ended_at||0)>=K.midnight(now));
 if(!all.length)return null;
 const t0=Math.min(...all.map(t=>t.g.issued_at),now-HOUR),t1=Math.max(...all.map(t=>t.g.state==='live'||t.g.state==='give'||t.g.late?t.g.expires_at:now),now+HOUR);
 const T0=Math.max(K.midnight(now),Math.floor(t0/HOUR)*HOUR),T1=Math.ceil(t1/HOUR)*HOUR,X=ms=>6+(Math.max(T0,Math.min(T1,ms))-T0)/(T1-T0)*(Wd-14);
 const nowX=X(now),W={'watch-full':4,'approve':7,'drive':11};
 const STR={'drive':3,'approve':2,'watch-full':1},on=g=>g.state==='live'||g.state==='give';
 const sorted=[...all].sort((a,b)=>(a.side===b.side?0:a.side==='they'?-1:1)||(on(b.g)-on(a.g))||STR[b.g.right]-STR[a.g.right]||a.g.issued_at-b.g.issued_at);
 const ax=h('div',{cls:'rg-sax'});ax.append(D.at(h('span',{cls:'tm-t st'},hm(T0)),0,0),D.at(h('span',{cls:'tm-t now'},hm(now)),nowX,0),D.at(h('span',{cls:'tm-t en'},hm(T1)),Wd,0));box.append(ax);
 for(const t of sorted){const g=t.g,live=g.state==='live',give=g.state==='give',col=t.side==='they'?D.col(o.who):D.col(me),grey=!live&&!give,w=W[g.right],ty=12;
  const words=t.side==='they'?cap(MAY[g.right](g)):`You: ${MAY[g.right](g)}`;
  const tk=live&&o.onTake?D.lnk(t.side==='they'?'Take back':'Drop it',()=>o.onTake(g),{cls:'lnk rg-stake','aria-label':(t.side==='they'?'Take back: ':'Drop: ')+R.sentence(g,me),'data-k':'pt:'+g.id}):null;
  box.append(h('div',{cls:'rg-si'+(grey?' old':'')+(give?' give':'')},h('p',{},h('span',{cls:'w'},words),' ',h('span',{cls:'e'},give?`until ${hm(g.expires_at)}, if you give it`:R.endWords(g,me)+(g.late?'. '+R.late(g):''))),tk));
  const svg=sv('svg',{width:Wd,height:24,'aria-hidden':'true',class:'s9 rg-srow'});box.append(svg);
  svg.append(sv('line',{x1:nowX,x2:nowX,y1:0,y2:24,class:'tm-now'}));
  const x1=X(g.issued_at),x2=live||give?nowX:X(g.ended_at);
  if(!give&&x2-x1>1)svg.append(sv('path',{d:`M${x1} ${ty}H${x2}`,style:`fill:none;stroke:${grey?'var(--dot)':col};stroke-width:${w};stroke-linecap:round`}));
  if(live||give){const xr=X(g.expires_at);svg.append(sv('path',{d:`M${nowX+(give?0:w/2)} ${ty}H${xr-4.4}`,class:'rg-fut',style:`stroke:color-mix(in srgb,${col} ${give?45:30}%,var(--bg));stroke-width:${w}`+(give?';stroke-dasharray:7 5':'')}),sv('circle',{cx:xr,cy:ty,r:4.4,class:'tm-ring',style:`stroke:${col}`}))}
  if(g.state==='revoked')svg.append(sv('line',{x1:x2+w/2+2,x2:x2+w/2+2,y1:ty-w/2-5,y2:ty+w/2+5,class:'tm-cut'}));
  if(g.late&&g.late.length){const xr=X(g.expires_at);svg.append(sv('path',{d:`M${x2+w/2+7} ${ty}H${xr-4.4}`,class:'rg-latehair'}),sv('circle',{cx:xr,cy:ty,r:4.4,class:'tm-ring',style:'stroke:var(--dot)'}))}}
 return box};

/* ---------- messages from a person's agents to yours: their strand above, yours below ---------- */
R.msgs=(list,o)=>{const Wd=o.width,now=o.now,box=h('div',{cls:'rg-msg'});const T0=Math.min(K.midnight(now)+8*HOUR,...list.map(m=>m.at-HOUR/2)),X=ms=>10+(ms-T0)/(now-T0)*(Wd-70),nowX=X(now);
 const svg=sv('svg',{width:Wd,height:86,'aria-hidden':'true',class:'s9'});box.append(svg);
 const yt=20,yb=66,ct=D.col(o.who),cb=D.col(o.me);
 svg.append(sv('path',{d:`M0 ${yt}H${Wd-6}`,class:'tm-hair',style:`stroke:${ct};stroke-width:1.5`}),sv('path',{d:`M0 ${yb}H${Wd-6}`,class:'tm-hair',style:`stroke:${cb};stroke-width:1.5`}),sv('line',{x1:nowX,x2:nowX,y1:6,y2:80,class:'tm-now'}));
 const curve=(x,end,col,cls)=>{const ye=end==='held'?yb-9:end==='refused'?yb-16:yb,d=`M${x-12} ${yt}C${x-12} ${yt+22} ${x} ${ye-22} ${x} ${ye}`;const g=sv('g',{class:cls||''});
  g.append(sv('path',{d,class:'tm-msg',style:`stroke:${col}`}));
  if(end==='held')g.append(sv('rect',{x:x-2.5,y:yb-9,width:5,height:18,rx:2.5,class:'tm-blk'}));
  else if(end==='refused')g.append(sv('line',{x1:x-6,x2:x+6,y1:ye,y2:ye,class:'tm-cut'}));
  else g.append(sv('circle',{cx:x,cy:yb,r:3.2,class:'tm-dot',style:`fill:${col}`}));return g};
 for(const m of list)svg.append(curve(X(m.at),m.stage==='held'?'held':m.stage==='refused'?'refused':'reached',ct));
 const nx=Math.min(Wd-26,nowX+34);const nextG=curve(nx,o.policy==='hold'?'held':o.policy==='refuse'?'refused':'reached','var(--dot)','rg-next');svg.append(nextG);
 if(o.policy==='hold')nextG.querySelector('.tm-blk')?.classList.add('rg-nextblk');
 box.append(D.at(h('span',{cls:'rg-ml'},`${o.who}\u2019s agents`),0,yt-26),D.at(h('span',{cls:'rg-ml'},'yours'),0,yb+6),D.at(h('span',{cls:'rg-ml nx'},'the next'),nx-30,yb+6));
 return box};

/* ---------- reaching one person's computers now (GET /api/reach) ----------
   From this computer, a hair to each of theirs: drawn while Huddle tries, then a dot and the time it took where one
   answered, a cut where none did. The words under each are the daemon's own. */
R.reach=(machines,res,o)=>{const Wd=o.width,box=h('div',{cls:'rg-reach'}),n=machines.length,pitch=66,H=n*pitch+8;box.style.height=H+'px';
 const svg=sv('svg',{width:Wd,height:H,'aria-hidden':'true',class:'s9'});box.append(svg);const x0=6,y0=H/2,x1=Math.min(120,Wd*.32),col=D.col(o.who);
 svg.append(sv('circle',{cx:x0,cy:y0,r:3.6,style:`fill:${D.col(o.me)}`}));
 machines.forEach((m,i)=>{const y=14+i*pitch+8,r=res?.machines.find(q=>q.machine===m.name),d=D.curve(x0,y0,x1,y,.55);
  const p=sv('path',{d,class:r?(r.reached?'rg-rok':'rg-rno'):'rg-rtry',style:r&&r.reached?`stroke:${col}`:''});svg.append(p);
  if(!r)D.drawIn(p);
  if(r&&r.reached)svg.append(sv('circle',{cx:x1,cy:y,r:3.6,style:`fill:${col}`}));
  if(r&&!r.reached)svg.append(sv('line',{x1:x1-18,x2:x1-18,y1:y-7,y2:y+7,class:'tm-cut'}));
  box.append(D.at(h('div',{cls:'rg-rm'},h('b',{},m.name),h('span',{cls:r&&!r.reached?'w':''},!r?'Trying\u2026':r.reached?`${r.said.replace(/\.$/,'')}, in ${r.rtt_ms} ms.`:r.said)),x1+14,y-11,{w:Wd-x1-14}))});
 return box};
}
