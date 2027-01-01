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
   and a sentence per person under it). Nothing is drawn that
   Huddle does not keep. */
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,{h,sv}=C;
const R={};HUD.rights=R;
const HOUR=3600000,MIN=60000;
const hm=C.hm;

/* ---------- words (the daemon's: watch in full, approve commands, drive) ---------- */
/* A session is named as every screen names it: the name it has, whole ("web-claude", never its project's "web"), else
   what was first asked in it, else its agent and repository; never letters of its id (the daemon's fallback, "Claude
   Code m2wf", is not used). A right over one session is labelled by the daemon only on the giver's computer, and never
   read as the whole project. */
const sname=s=>{if(!s)return null;const l=String(s.label||''),a=s.agent||'';if(l)return l;
 const ln=typeof s.line==='string'?s.line:s.line&&(s.line.kind==='prompt'||s.line.kind==='status')?s.line.text:'',q=String(ln||'').trim().replace(/\s+/g,' ');
 if(q)return`\u201c${q.length>40?q.slice(0,38).trimEnd()+'\u2026':q}\u201d`;
 const repo=String(s.repo||'').split('/').pop(),f=[...new Set((s.files||[]).map(x=>String(x).split('/').pop()))],fs=f.length>2?`${f[0]}, ${f[1]} and ${f.length-2} more`:C.list(f);
 if(fs)return`the session on ${fs}`+(repo?` in ${repo}`:'');return repo?`${C.agentName(a)} in ${repo}`:C.agentName(a)||null};
R.sname=sname;
const sessName=id=>sname((ui.A?.sessions||[]).find(s=>s.id===id)||(C.view()?.sessions||[]).find(s=>s.id===id));
/* two of someone's sessions can read alike from here (only their files are seen): then the name Huddle gives each is added */
const twin=(id,n)=>(ui.A?.grants||[]).some(x=>x.session&&x.session!==id&&sessName(x.session)===n);
const where=g=>{if(!g.session)return g.label||`all of ${g.project}`;const n=sessName(g.session);if(!n)return g.label||'one session';
 if(!twin(g.session,n))return n;
 /* as Huddle's window calls it: its agent and the end of its id */
 const s=(ui.A?.sessions||[]).find(x=>x.id===g.session)||(C.view()?.sessions||[]).find(x=>x.id===g.session),b=g.label&&g.label!==n?g.label:`${C.agentName(s?.agent||'')||'session'} ${String(g.session).slice(-4).toLowerCase()}`;
 return`${n} (${b})`};
R.where=where;
/* on the thread: short, the verb and the place */
const TAG={'drive':g=>`drive ${where(g)}`,'watch-full':g=>`watch ${where(g)}`,'approve':g=>`approve in ${where(g)}`};
R.tag=(g,me)=>(g.grantor===me?'':'you ')+TAG[g.right](g);
/* in a sentence: "bob may drive retry-timeouts", "you may approve commands in dana's refund-emails" */
const MAY={'drive':g=>`drive ${where(g)}`,'watch-full':g=>`watch ${where(g)} in full`,'approve':g=>`approve commands in ${where(g)}`};
/* someone else's: "alice's sessions in api" for a project, "alice's session “...”" for one */
const whose=(g,o)=>{if(!g.session)return`${o}\u2019s sessions in ${g.project}`;const w=where(g);return/^the session /.test(w)?`${o}\u2019s ${w.slice(4)}`:`${o}\u2019s session ${w}`};
const MAYT={'drive':(g,o)=>`drive ${whose(g,o)}`,'watch-full':(g,o)=>`watch ${whose(g,o)} in full`,'approve':(g,o)=>`approve commands in ${whose(g,o)}`};
R.may=(g,me)=>g.grantor===me?MAY[g.right](g):MAYT[g.right](g,g.grantor);
/* why nothing was given, as the window's answer says it: a wrong code is not a closed window */
R.notGiven=s=>s.state==='unavailable'&&s.message?s.message:s.state==='refused'&&s.message?s.message.replace(/^Nothing was recorded/,'Nothing was given'):'Nothing was given: the window was closed before the code was typed.';
/* a time in a sentence: 17:00 today, 01:59 tomorrow, else its day */
const when=ms=>D.today(ms)?hm(ms):K.midnight(ms)-K.midnight(Date.now())===86400000||Math.round((K.midnight(ms)-K.midnight(Date.now()))/86400000)===1?`${hm(ms)} tomorrow`:`${D.day(ms)}, ${hm(ms)}`;
R.when=when;
R.endWords=(g,me)=>g.state==='live'?`until ${when(g.expires_at)}`:g.state==='expired'?`ran out at ${when(g.expires_at)}`:
 g.ended_by===me?`${g.grantee===me?'given':'taken'} back at ${when(g.ended_at)}`:g.ended_by&&g.ended_by===g.grantee?`${g.grantee} gave it back at ${when(g.ended_at)}`:g.ended_by?`${g.ended_by} took it back at ${when(g.ended_at)}`:`${g.state==='void'?'ended':'taken back'} at ${when(g.ended_at)}`;
/* the whole sentence: for a screen reader, the panel, and narrow screens */
R.sentence=(g,me)=>{const who=g.grantor===me?g.grantee:'You';const s=`${who} ${g.state==='live'?'may':'could'} ${R.may(g,me)}`;
 return s+(g.state==='live'?`, until ${when(g.expires_at)}.`:g.state==='expired'?`. It ran out at ${when(g.expires_at)}.`:g.ended_by?`. ${g.ended_by===me?'You':g.ended_by} ${g.ended_by===g.grantee?'gave it back':'took it back'} at ${when(g.ended_at)}.`:`. It ${g.state==='void'?'ended':'was taken back'} at ${when(g.ended_at)}.`)};
R.late=g=>g.late&&g.late.length?`${C.list(g.late)} ${g.late.length>1?'have':'has'} not heard yet. It stops when it does, and at ${hm(g.expires_at)} at the latest.`:'';
const left=ms=>{const m=Math.max(0,Math.round((ms-Date.now())/MIN));return m<60?C.plural(m,'minute'):m%60?`${Math.floor(m/60)} h ${m%60} min`:C.plural(m/60,'hour')};
R.left=left;
const STR={'drive':3,'approve':2,'watch-full':1};
const cap=s=>/^[a-z0-9]+-[a-z0-9-]+\b/.test(s)||NAMES.has(s.split(' ')[0])?s:s[0].toUpperCase()+s.slice(1);const NAMES=new Set();R.names=a=>a.forEach(n=>NAMES.add(n));
R.cap=cap;

/* ---------- the clock: from a little before the first right drawn until now, then on past now to the last ring ----------
   Two friends give each other rights within minutes, and rights run for hours: at one scale the minutes in which
   something happened would be a few pixels at now. So the part before now gets at least two fifths of the width, the
   part after it at least a quarter, each at its own even scale; the ticks say the times, the hairline at now is the joint. */
const TICKS=[1,2,5,10,15,30,60,120,240].map(m=>m*MIN);
const tick=(pxPerMs,gap=74)=>TICKS.find(t=>t*pxPerMs>=gap)||TICKS[TICKS.length-1];
R.clock=(x0,x1,now,T0,fut,share)=>{const past=now-T0,next=fut-now;let f=share??past/(past+next);f=Math.max(.25,Math.min(.75,f));
 const nowX=x0+(x1-x0)*f,c=K.make(x0,nowX,{now,t0:T0});c.fut=fut;c.futX=x1;c.pxP=(nowX-x0)/Math.max(MIN,past);c.pxF=(x1-nowX)/Math.max(MIN,next);
 c.pxh=Math.min(c.pxP,c.pxF)*HOUR;c.XF=ms=>ms<=now?c.X(Math.max(T0,ms)):Math.min(x1,nowX+(ms-now)*c.pxF);return c};
/* the clock's words: where it starts, a tick at each even time that has room, now in ink, the times after now in grey */
R.axis=(box,c)=>{const placed=[],lab=(x,t,cl)=>{const w=t.length*7.6+2,al=/st/.test(cl)?0:/en/.test(cl)?1:.5,a=x-w*al,b=a+w;if(placed.some(([p,q])=>a<q+22&&b>p-22))return;placed.push([a,b]);box.append(D.at(h('span',{cls:'tm-t '+cl},t),x,0))};
 lab(c.nowX,hm(c.now),'now en');lab(c.x0,hm(c.T0),'st');
 /* narrow, a time is 37px wide: ticks may stand closer */
 const gap=D.narrow()?62:74,m0=K.midnight(c.now)-86400000,sp=tick(c.pxP,gap),sf=tick(c.pxF,gap);
 for(let t=Math.ceil((c.T0-m0+1)/sp)*sp+m0;t<c.now;t+=sp)lab(c.X(t),hm(t),'');
 for(let t=Math.ceil((c.now-m0+1)/sf)*sf+m0;t<=c.fut;t+=sf){const x=c.XF(t);if(c.futX-x<20)continue;lab(x,hm(t),'rg-after')}
 requestAnimationFrame(()=>{const keep=[...box.querySelectorAll('.tm-t.st,.tm-t.now')].map(e=>e.getBoundingClientRect());for(const e of box.querySelectorAll('.tm-t:not(.st):not(.now)')){const q=e.getBoundingClientRect();if(keep.some(r=>q.left<r.right+22&&q.right>r.left-22))e.hidden=true}})};

/* ---------- the model: a row for each person with a right either way today ---------- */
R.model=(A,team,o={})=>{R.names(team.map(p=>p.name));const me=A.me,now=A.now,m0=Math.min(K.midnight(now),now-6*HOUR),P=Object.fromEntries(team.map(p=>[p.name,p])),AP=Object.fromEntries(A.people.map(p=>[p.person,p]));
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
 return{now,me,since:m0,max:A.max_hours,rows:out,quiet,grants:A.grants,A}};
/* what is true of a person now that the threads do not already say: here or away, in your session now, words */
function sayRow(r,me,now){const x=[];const tl=r.they.filter(t=>t.g.state==='live');
 if(!r.p.online)x.push(`away since ${hm(r.p.last_seen||now)}`);
 const using=tl.find(t=>(t.g.watching||[]).length);if(using)x.push(using.g.session?`in ${where(using.g)} now`:'watching now');
 if(r.a.words==='changed')x.push('words to compare again');else if(r.a.words==='unverified')x.push('words not compared');
 const late=[...r.they,...r.you].find(t=>t.g.late&&t.g.late.length);if(late)x.push(`${late.g.late[0]} has not heard yet`);
 return{d:x[0]||'',x:x.slice(1).map(cap).join('. ')}}

/* ---------- the drawing ---------- */
const cv=document.createElement('canvas').getContext('2d');const tw=(t,px=14,wt=400)=>{cv.font=`${wt} ${px}px Host, sans-serif`;return cv.measureText(t).width};
/* o: width, narrow, focus (a name), give {to,right,project,label,hours}, cutNow (an id, or '*'), inkNow (an id),
   sel (an id: its "Take back" shows), onName, onTake, onSel */
R.access=(M,o)=>{const Wd=o.width,narrow=!!o.narrow,me=M.me,now=M.now;
 const stage=h('div',{cls:'tm-stage rg-stage'+(narrow?' nar':'')});stage.style.width=Wd+'px';
 const nameW=narrow?Math.min(150,Math.max(84,Wd*.22)):360/* (the page's right column, as on Team) */;
 const nameX=Wd-nameW,endX=nameX-(narrow?12:34),futX=nameX-(narrow?18:130);
 /* few people: the same drawing, nearer (two friends with three rights between them should not get hairlines in a white page) */
 const Z=narrow?1:M.rows.length<=2?1.3:M.rows.length<=4?1.12:1;
 const W=narrow?{'watch-full':3.2,'approve':6,'drive':10}:{'watch-full':4*Z,'approve':7.5*Z,'drive':12.5*Z},hair=narrow?1.4:1.5*Math.min(Z,1.2),OFF=narrow?15:Math.round(21*Z),ramp=narrow?20:Math.round(30*Z);
 const G=o.give&&o.give.to?o.give:null;
 /* the threads, as items on rows */
 for(const r of M.rows){r.items=[...r.they,...r.you].map(t=>({...t}));
  if(G&&G.to===r.name)r.items.push({g:{id:'~give',grantor:me,grantee:r.name,right:G.right,project:G.project,label:G.label,issued_at:now,expires_at:now+G.hours*HOUR,state:'give',wait:G.wait},side:'they'});
  for(const t of r.items){const g=t.g;t.live=g.state==='live'||g.state==='give';t.tag=R.tag(g,me);t.lw=narrow?0:tw(t.tag,14,600)+8;
   t.end=g.state==='give'?`until ${hm(g.expires_at)}`:g.state==='live'?hm(g.expires_at):g.state==='expired'?`ran out ${hm(g.expires_at)}`:g.ended_by&&g.ended_by!==me?`${g.ended_by} ${g.ended_by===g.grantee?'gave it back':'took it back'} ${hm(g.ended_at)}`:!g.ended_by&&g.state==='void'?`ended ${hm(g.ended_at)}`:`${g.ended_by===me&&g.grantee===me?'given':'taken'} back ${hm(g.ended_at)}`;
   t.ew=narrow?0:tw(t.end,14)+(t.live&&g.state!=='give'?28:0);
   /* a right taken back within minutes: its words stand with its name, before it, out of the way of the rights that
      rise beside it (and the clock makes room for them there) */
   if(!narrow&&!t.live&&g.state!=='expired'&&(g.ended_at||0)-g.issued_at<4*MIN){t.endLeft=true;t.lw+=t.ew+4;t.ew=0}}}
 /* what the clock spans: from a little before the first right drawn to now, and on to a little after the last ring */
 const items=M.rows.flatMap(r=>r.items),firsts=items.map(t=>t.g.issued_at).filter(t=>t>=M.since);
 /* (a right not given yet lies on the strand itself, dotted, and makes no room: nothing moves while it is being chosen) */
 const ends=items.filter(t=>t.live&&(t.g.state!=='give'||items.length===1)).map(t=>t.g.expires_at),last=Math.max(now+15*MIN,...ends);
 const first=firsts.length?Math.min(now-2*MIN,...firsts):now-HOUR,pad=Math.max(2*MIN,(now-first)*.15);
 const fut=last+Math.max(5*MIN,(last-now)*.06);
 /* the words before each thread need room left of it: the part before now widens for them (up to three quarters of
    the width), and only then does the clock start earlier */
 let T0=Math.max(M.since,first-pad),share=null;
 const need=T=>{let n=0;for(const t of items){const iss=t.g.issued_at;if(iss<M.since||t.g.state==='give'||narrow)continue;n=Math.max(n,(t.lw+18)*(now-T)/Math.max(1,iss-T)/futX)}return n};
 /* the past goes further back only when words need the room; a long past and a short future is a squeezed past, not an earlier start */
 for(let k=0;k<6;k++){const n=need(T0),base=(now-T0)/(fut-T0);share=Math.min(.75,Math.max(.45,base,n));if(n<=.75)break;T0=Math.max(M.since,T0-(now-T0)*.5)}
 /* the clock starts at an even time */
 {const st=tick(Math.min(.75,share)*futX/Math.max(MIN,now-T0)),m=K.midnight(now)-86400000;T0=Math.max(M.since,Math.floor((T0-m)/st)*st+m)}
 /* one minute is as wide before now as after it: the future reaches as far as the past's pace allows, and only when
    that would leave a ring off the end does the past take the future's pace instead (a start at an odd minute) */
 let fut2=fut;{const sh=Math.max(.25,Math.min(.75,share)),pxP=sh*futX/Math.max(MIN,now-T0),F=now+(1-sh)*futX/pxP;
  if(F>=last+2*MIN)fut2=F;else{const st=10*MIN,m=K.midnight(now)-86400000;T0=Math.max(M.since,Math.floor((now-sh*(fut-now)/(1-sh)-m)/st)*st+m);share=(now-T0)/(fut-T0)}}
 const c=R.clock(0,futX,now,T0,fut2,share);
 const svg=sv('svg',{width:Wd,height:10,'aria-hidden':'true',class:'tm-ink'});stage.append(svg);
 const gBack=sv('g',{}),gHair=sv('g',{}),gMid=sv('g',{}),gTop=sv('g',{}),gHit=sv('g',{class:'rg-hits'});svg.append(gBack,gHair,gMid,gTop,gHit);
 const ax=h('div',{cls:'tm-axis'});stage.append(ax);R.axis(ax,c);
 const axisH=narrow?40:46;let y=axisH+(narrow?22:30);
 const threads=[];
 for(const r of M.rows){const col=D.col(r.name),mine=D.col(me),it=r.items;
  for(const t of it){const g=t.g;t.x1=c.XF(g.issued_at);t.pre=g.issued_at<T0;t.x2=t.live?Math.min(c.XF(g.expires_at),endX-8):c.XF(g.ended_at);
   t.after=!narrow&&(g.state==='give'?t.x2+9+t.ew+t.lw+8<endX||t.x1-t.lw-10<0:t.x1-t.lw-10<0);if(t.after){t.ew+=t.lw+8;}
   /* the words after an ended thread never lie across now: when they would, they go after it */
   t.ex=g.late&&g.late.length?c.XF(g.expires_at)+9:t.x2+(t.live||g.late?9:g.state==='expired'?6:9);
   /* a right taken back within minutes: its words stand with its name, before it, out of the way of the rights that rise beside it */
   if(!narrow&&!t.live&&t.ex<c.nowX+4&&t.ex+t.ew>c.nowX-6){if(t.after){t.ex=c.nowX+10;t.ew+=t.ex-t.x2}else{/* (they go with its name before it, where they say when it ended; never past now, away from the cut) */t.endLeft=true;t.lw+=t.ew+4;t.ew=0}}}
  /* lanes: each thread takes the lane nearest the strand that is free from its words before it to its words after */
  let nUp=0,nDn=0;
  for(const side of['they','you']){const L=[];/* the newest right nearest the strand: it rises after the others, so it crosses none of them, and a right just given
     stays where its preview was */
  /* (a right taken back within minutes of its giving is ordered as a live one: by when it was given, so the newest lies
     nearest and rises inside the others' bend, never a slash cut up across their bands and words) */
   const lv=q=>q.live||q.x2-q.x1<ramp*4;
   const list=it.filter(q=>q.side===side).sort((a,b)=>(b.g.state==='give')-(a.g.state==='give')||(lv(b)-lv(a))||b.g.issued_at-a.g.issued_at);
   for(const t of list){let k=0;const a=t.x1-(t.after?0:t.lw+10),b=t.x2+(narrow?14:t.ew+18);
    if(t.g.state==='give'){t.lane=0;continue}
    while(L[k]!=null&&L[k]>a)k++;L[k]=b;t.lane=k+1;if(side==='they')nUp=Math.max(nUp,k+1);else nDn=Math.max(nDn,k+1)}}
  const yh=y+Math.max(1,nUp)*OFF+(narrow?2:4);r.y=yh;
  for(const t of it)t.y=yh+(t.side==='they'?-1:1)*t.lane*OFF;
  y=yh+Math.max(nDn*OFF+(narrow?18:24),narrow?28:40)+(narrow?6:12);
  /* the strand: a hair across in their colour while they are here; from when they left, a pale hair and a ring */
  const off=!r.p.online,xl=off&&r.p.last_seen&&r.p.last_seen>T0?c.XF(r.p.last_seen):null;
  gHair.append(sv('path',{d:`M0 ${yh}H${off?(xl??0):endX}`,class:'tm-hair',style:`stroke:${col};stroke-width:${hair}`}));
  if(off){gHair.append(sv('path',{d:`M${xl??0} ${yh}H${endX}`,class:'tm-hair',style:`stroke:var(--life);stroke-width:${hair}`}));if(xl)gTop.append(sv('circle',{cx:xl,cy:yh,r:4.2,class:'tm-ring',style:`stroke:${col}`}))}
  /* the words before a thread end before any farther right of the same side climbs through their height: a right that
     leaves the strand earlier rises past the lanes under its own, and never through their words */
  const trOf=q=>Math.max(ramp,...it.filter(z=>z.side===q.side&&Math.abs(z.x1-q.x1)<ramp).map(z=>Math.abs(z.y-yh)*1.1)),inv=f=>{let u=0;while(u<1&&K.sst(u)<f)u+=.01;return u};
  const clear=t=>Math.min(1e9,...it.filter(q=>q!==t&&q.side===t.side&&q.lane>t.lane&&!q.pre&&q.g.state!=='give').map(q=>q.x1+trOf(q)*inv(t.lane/q.lane)-10));
  for(const t of it){const g=t.g,live=g.state==='live',give=g.state==='give',w=W[g.right],tc=t.side==='they'?col:mine,ty=t.y,grey=!live&&!give;
   const gg=sv('g',{class:'rg-th'+(grey?' old':'')+(give?' give':''),'data-g':g.id});gMid.append(gg);
   /* rights that leave the strand together fan out as one: the same length of bend, so that none cuts across another */
   const xs=t.x1,tr=Math.min(live||give?Math.max(ramp*.5,(t.x2-(give?c.nowX:xs))*.7):1e9/* (the bend is done before the ring, where the right ends) */,Math.max(ramp,...it.filter(q=>q.side===t.side&&Math.abs(q.x1-xs)<ramp).map(q=>Math.abs(q.y-yh)*1.1))),xe=live||give?c.nowX:t.x2,fresh=live&&!t.pre&&xe-xs<tr,xeR=fresh?xs+tr:xe;
   /* to now: a ribbon that leaves the strand, and for one that ran out, bends back into it */
   if(!give){/* a right that ran out sooner than its bend takes it shorter, so that it is drawn at its height for the minutes it lasted;
    one taken back (or ended with its person) that soon keeps the bend every right leaves the strand with, and is cut where
    it was taken back, part way up: a soft start and the cut, never a steep wedge that swells to a drive's weight in a few pixels */
    const life=xe-xs,short=!live&&life<tr*1.6,cutUp=short&&!t.pre&&g.state!=='expired',rp=t.pre?0:cutUp?tr:short?Math.max(4,life*.45):tr,back=g.state==='expired'?(short?Math.max(4,life*.45):tr):0,pts=[],xEnd=cutUp?Math.max(xe,xs+6):xeR;
    for(let x=xs;x<=xEnd+.01;x+=1.25){const u=rp?K.sst((x-xs)/rp):1,v=back?K.sst((xe-x)/back):1,uw=u,vw=v;pts.push({x,y:yh+(ty-yh)*Math.min(u,v),w:hair+(w-hair)*Math.min(uw,vw)})}
    /* a gap only where it passes over a nearer right that began before it, and never in its own strand */
    const over=it.some(q=>q!==t&&q.side===t.side&&q.lane<t.lane&&q.x1<xs-ramp),hp=over?pts.filter(q=>Math.abs(q.y-yh)>q.w/2+5):[];
    if(hp.length>1)gg.append(sv('path',{d:K.ribbon(hp.map(q=>({...q,w:q.w+5})),{flatStart:true}),class:'rg-halo'}));
    if(pts.length>1){gg.append(sv('path',{d:K.ribbon(pts,{flatStart:t.pre}),class:'rg-band',style:`fill:${grey?'var(--dot)':tc}`}))}
    if(cutUp&&pts.length)t.cutAt=pts.at(-1)}
   else{/* not given yet: a grey thread from the strand at now */
    const pts=[];for(let x=c.nowX;x<=c.nowX+tr;x+=1.25){const u=K.sst((x-c.nowX)/tr);pts.push({x,y:yh+(ty-yh)*u,w:1.4+(Math.min(w,4)-1.4)*u})}gg.append(sv('path',{d:K.ribbon(pts,{flatStart:false}),class:'rg-band',style:`fill:${tc}`}))}
   /* after now: a pale band to the ring where it runs out */
   if(live||give){const x0=give?c.nowX+tr:fresh?xeR:c.nowX,xr=t.x2;
    if(xr-x0>6)gg.append(sv('path',{d:`M${x0} ${ty}H${xr-5}`,class:'rg-fut',style:give?`stroke:${tc};stroke-width:${Math.min(w,4)};stroke-linecap:round;stroke-dasharray:.1 8`:`stroke:color-mix(in srgb,${tc} 30%,var(--bg));stroke-width:${w}`}));
    if(give&&g.wait)gg.append(waitRun(c.nowX,xr-5,ty,tc,g.wait));
    gg.append(sv('circle',{cx:xr,cy:ty,r:narrow?3.8:4.6*Math.min(Z,1.15),class:'tm-ring rg-ring',style:`stroke:${tc}`}))}
   /* just taken back: what was left of it, drawn so it can run back into now */
   if(g.state==='revoked'&&o.cutNow&&(o.cutNow===g.id||o.cutNow==='*'&&g.ended_at>=now-1000)){const xr=c.XF(g.expires_at);gg.dataset.was=tc;
    gTop.append(sv('path',{d:`M${c.nowX} ${ty}H${xr-4.6}`,class:'rg-fut rg-ghost','data-g':g.id,style:`stroke:color-mix(in srgb,${tc} 30%,var(--bg));stroke-width:${w}`}),sv('circle',{cx:xr,cy:ty,r:4.6,class:'tm-ring rg-ring rg-ghost','data-g':g.id,style:`stroke:${tc}`}))}
   /* taken back, and a computer has not heard yet: a grey hair on to where it would have ended */
   if(g.state==='revoked'&&g.late&&g.late.length){const xr=c.XF(g.expires_at);gg.append(sv('path',{d:`M${t.x2+6} ${ty}H${xr-4.6}`,class:'rg-latehair'}),sv('circle',{cx:xr,cy:ty,r:narrow?3.8:4.6,class:'tm-ring',style:'stroke:var(--dot)'}))}
   if(g.state==='revoked'||g.state==='void'){const q=t.cutAt,cx=q?q.x+1.5:t.x2+1.5,cy=q?q.y:ty,cw=q?q.w:w;gTop.append(sv('line',{x1:cx,x2:cx,y1:cy-cw/2-5,y2:cy+cw/2+5,class:'tm-cut rg-cut','data-g':g.id}))}
   if((g.watching||[]).length&&live)gTop.append(sv('circle',{cx:c.nowX,cy:ty,r:2.2,class:'rg-using'}));
   /* a wide, unseen stroke to point at or press */
   gHit.append(sv('path',{d:`M${xs} ${ty}H${live||give?t.x2:t.x2}`,class:'rg-hit','data-g':g.id}));
   threads.push({t,r,gg});
   if(narrow||give)continue;/* (the panel says the one being given, in words) */
   /* the words: before the thread (or after its end, when there is no room before), and the end */
   const btn=h('button',{cls:'rg-tag'+(grey?' old':'')+(give?' give':''),'data-g':g.id,'data-k':'g:'+g.id,'aria-label':give?'Not given yet: '+R.sentence({...g,state:'live'},me):R.sentence(g,me)+(g.late?' '+R.late(g):''),on:()=>o.onSel?.(g)},
    t.side==='you'?[h('i',{},'you '),TAG[g.right](g)]:TAG[g.right](g));
   const end=h('span',{cls:'rg-end'+(grey?' old':'')+(give?' give':''),'data-ge':g.id},t.end);
   const take=live&&(g.grantor===me||g.grantee===me)&&o.onTake?R.takeX(g,me,()=>o.onTake(g),'t:'):null;if(take){take.dataset.g=g.id;if(o.sel===g.id)take.classList.add('on')}
   const ex=t.ex;
   const ac='rg-aft'+(give?' give':'');
   if(t.after)stage.append(D.at(h('span',{cls:ac,'data-ge':g.id},btn,end,take),ex,ty));
   else if(t.endLeft){const lb=D.at(h('span',{cls:'rg-aft rg-bef','data-ge':g.id},btn,end),null,ty);lb.style.right=(Wd-Math.min(xs-(t.pre?6:8),clear(t)))+'px';stage.append(lb)}
   else{const lb=D.at(btn,null,ty);lb.style.right=(Wd-Math.min(xs-(t.pre?6:8),clear(t)))+'px';stage.append(lb,D.at(h('span',{cls:ac,'data-ge':g.id},end,take),ex,ty))}}
  /* the name, and what is true now that the threads do not say */
  const nm=h('div',{cls:'tm-r rg-r'+(r.p.online?'':' off')+(o.focus===r.name?' keep':''),'data-who':r.name,'data-k':'row:'+r.name},h('div',{cls:'l1'},h('button',{cls:'nm','data-k':'nm:'+r.name,on:()=>o.onName?.(r.name)},r.name),narrow?null:h('span',{cls:'d'},r.say.d)),!narrow&&r.say.x?h('p',{cls:'x'},cap(r.say.x)+'.'):null);
  nm.style.setProperty('--who',col);stage.append(D.at(nm,nameX,yh,{w:nameW}))}
 const Hgt=Math.max(y,axisH+40);svg.setAttribute('height',Hgt);stage.style.height=Hgt+'px';
 K.lines(gBack,c,axisH-8,Hgt-10);
 return{stage,c,nameX,threads}};

/* the cross at a right's end: take it back, or drop one of yours, at once */
R.takeX=(g,me,f,k)=>{const gave=g.grantor===me;return HUD.kit.ib('x',(gave?'Take back: ':'Drop: ')+R.sentence(g,me),f,{key:k+g.id,tip:gave?'Take back':'Drop it',cls:'q rg-take'})};
/* hover or focus a right: it stands out. A press does the same on a touch screen. */
R.hover=(stage,o={})=>{const on=id=>{stage.classList.toggle('hot',!!id);for(const e of stage.querySelectorAll('[data-g],[data-ge]'))e.classList.toggle('on',!!id&&(e.dataset.g===id||e.dataset.ge===id))};
 const keep=()=>o.sel||null;
 for(const e of stage.querySelectorAll('.rg-tag,.rg-take,.rg-hit')){e.addEventListener('pointerenter',()=>on(e.dataset.g));e.addEventListener('focus',()=>on(e.dataset.g));e.addEventListener('pointerleave',()=>on(keep()));e.addEventListener('blur',()=>on(keep()))}
 for(const e of stage.querySelectorAll('.rg-hit'))e.addEventListener('click',()=>o.onSel?.(e.dataset.g));
 if(o.sel)on(o.sel)};

/* ---------- narrow: a sentence for each person under the drawing; each right in it can be pressed ---------- */
R.list=(M,o)=>{const me=M.me,ul=h('ul',{cls:'tm-list rg-list','aria-label':'Rights, person by person'});
 for(const r of M.rows){const parts=[];const on=t=>t.g.state==='live'?0:1,they=r.items.filter(t=>t.side==='they'&&t.g.state!=='give').sort((a,b)=>on(a)-on(b)),you=r.items.filter(t=>t.side==='you').sort((a,b)=>on(a)-on(b));
  const clause=t=>{const g=t.g,live=g.state==='live',sel=o.sel===g.id;const txt=t.side==='they'?(live?`may ${MAY[g.right](g)} until ${hm(g.expires_at)}`:`could ${MAY[g.right](g)}; ${R.endWords(g,me)}`):(live?`lets you ${MAY[g.right](g)} until ${hm(g.expires_at)}`:`let you ${MAY[g.right](g)}; ${R.endWords(g,me)}`);
   const b=h('span',{tabindex:'0',role:'button',cls:'rg-cl'+(live?'':' old'),'aria-pressed':String(sel),'data-k':'c:'+g.id,on:e=>{e.preventDefault();o.onSel?.(sel?null:g.id)}},txt);b.onkeydown=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();b.click()}};
   const out=[b];if(sel&&live){const x=R.takeX(g,me,()=>o.onTake?.(g),'t:');x.classList.add('on');out.push(' ',x)}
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
  if(cut){cut.style.transformOrigin='center';cut.style.transformBox='fill-box';cut.animate([{transform:'scaleY(0)'},{transform:'scaleY(1)'}],{duration:200,delay:380,easing:'cubic-bezier(.2,.75,.2,1)',fill:'backwards'})}
  for(const w of stage.querySelectorAll(`[data-ge="${gid}"]`))w.animate([{opacity:0},{opacity:1}],{duration:200,delay:420,fill:'backwards'})}};
/* given: the band after now is drawn out from now to its ring */
R.inkMotion=(stage,id)=>{if(C.still.matches)return;const g=stage.querySelector(`.rg-th[data-g="${id}"]`);if(!g)return;const f=g.querySelector('.rg-fut'),ring=g.querySelector('.rg-ring');
 if(f){const L=f.getTotalLength();f.style.strokeDasharray=L;f.animate([{strokeDashoffset:L},{strokeDashoffset:0}],{duration:700,easing:'cubic-bezier(.2,.75,.2,1)',fill:'backwards'})}
 if(ring){ring.style.transformBox='fill-box';ring.style.transformOrigin='center';ring.animate([{opacity:0,transform:'scale(.4)'},{opacity:1,transform:'scale(1)'}],{duration:280,delay:640,fill:'backwards',easing:'cubic-bezier(.2,.75,.2,1)'})}
 for(const w of stage.querySelectorAll(`[data-ge="${id}"]`))w.animate([{opacity:0},{opacity:1}],{duration:200,delay:680,fill:'backwards'})};
/* a right that waits for Huddle's window: now and then a swell runs along it from now to its ring; a drawing made
   meanwhile goes on where the last one was */
const waitRun=(x0,x1,y,col,at)=>{const e=sv('path',{d:`M${x0} ${y}H${x1}`,pathLength:100,class:'rg-run',style:`stroke:${col}`});e.style.animationDelay=at-performance.now()+'ms';return e};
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
/* ====================================================================================================================
   The screens. Who may do what (the place 'rights'), giving, a person's panel (here and in Team's panel), the report of
   Huddle's checks ('report'), a record someone sent ('recordcheck'), a relay server's keys ('relaykeys'), and the
   project panel (day.js asks for it). Everything drawn is what Huddle answered: GET /api/access, /api/people,
   /api/reach, /api/report, /api/keys, /api/projects(/loosens), POST /api/record/check. */
const API=HUD.api;
const ui={A:null,T:null,err:null,loading:null,give:null,sel:null,said:null,sureAll:false,cutNow:null,inkNow:null,panel:null,late:{},pp:{},gaveAt:0};
/* the people as the drawing reads them: who is here, since when away, their computers */
const teamOf=T=>T.people.filter(p=>!p.removed).map(p=>({name:p.name,me:p.me,online:p.online,joined:p.joined,let_in_by:p.by,
 last_seen:p.online?null:Math.max(0,...p.machines.map(m=>m.seen||0))||null,computers:p.machines.map(m=>({name:m.name,online:m.online,compared:m.compared,via:m.via,last_seen:m.seen,here:m.here,joined:m.joined,by:m.by_machine}))}));
let again=null;async function load(){if(ui.loading)return again||(again=ui.loading.then(()=>{again=null;return load()}));ui.loading=(async()=>{try{const[a,t]=await Promise.all([API.access(),API.people()]);/* a right made void after its hour was over ran out: it says so */for(const g of a?.grants||[])if(g.state==='void'&&g.expires_at&&g.ended_at>=g.expires_at)g.state='expired';ui.A=a;ui.T=t;ui.Aat=Date.now();ui.err=null;D.setTeam(t.people)}catch(e){ui.err=e.message}finally{ui.loading=null}if(!answering())C.redraw()})();return ui.loading}
R.reload=load;/* read ahead while a project's day is looked at (day.js): its settings then open whole */R.ahead=()=>{if(!ui.A&&!ui.loading)load()};
/* a code shown for Huddle's window, followed here: when it is settled (wherever the page is), then() with how */
/* the code of a window that is being answered stays where it is until what came of it is known: the panel is drawn once
   for an answer, not twice */
const HELD=new Map(),codeOf=key=>D.code(key)||HELD.get(key)||null,unhold=key=>HELD.delete(key),hideCode=key=>{HELD.delete(key);D.hide(key)},answering=()=>[...HELD.keys()].some(k=>!D.code(k));
const settle=(key,then)=>{const c=C.CODES.get(key);if(!c)return;const t=c.ticket,end=Date.now()+600000;HELD.set(key,{code:c.code,at:performance.now()});
 const look=async()=>{if(Date.now()>end){if(HELD.delete(key))C.redraw();return}if(C.CODES.get(key)?.ticket===t){setTimeout(look,80);return}
  let s=null;try{s=await API.confirm(t)}catch(e){s=/^no confirmation/.test(e.message||'')?{state:'unavailable',message:'Huddle on this computer was started again, and its window closed with it. Nothing was given.'}:{state:'pending'}}
  /* the code was hidden and the window is still open: nothing was answered yet */
  if(s?.state==='pending'){setTimeout(look,1000);return}
  try{await then(s||{})}finally{if(HELD.delete(key))C.redraw()}};setTimeout(look,80)};
/* confirmed with a passkey (a computer without a screen, passkey.js): done when the answer comes, as a confirmed window */
const ask9=async(key,p,then)=>{const r=await D.ask(key,p);if(r.ok&&r.confirm)settle(key,s=>then?.(s,r));else if(r.ok&&HUD.passkey?.ready())await then?.({state:'confirmed'},r);return r};
/* the access, as drawn now: the clock is this browser's; rights taken back that a computer has not heard of yet */
const accessNow=()=>({...ui.A,now:Date.now(),grants:ui.A.grants.map(g=>ui.late[g.id]&&g.state==='revoked'?{...g,late:ui.late[g.id]}:g)});
const noteLate=taken=>{for(const t of taken||[])if(t.late&&t.late.length)ui.late[t.id]=t.late.map(x=>String(x).replace(/ \(.*\)$/,''))};

/* The screens here are drawn anew on each change: the focus stays on what had it (a pick just chosen gives it back to
   its pick; a button found again by its key or its words), so a person with only a keyboard does not start over. */
const focusKey=()=>{const a=document.activeElement;if(!a||a===document.body||!C.$('#p9')?.contains(a))return null;
 const g=a.closest('.opts9');if(g)return{pick:g.getAttribute('aria-label')};if(a.matches('button.pick'))return{pick:(a.getAttribute('aria-label')||'').split(':')[0]};
 if(a.dataset.k)return{k:a.dataset.k};return{t:a.textContent.trim(),tag:a.tagName}};
const focusBack=f=>{if(!f)return;const a=document.activeElement;if(a&&a!==document.body&&C.$('#p9')?.contains(a))return;const P9=C.$('#p9');if(!P9)return;let n=null;
 if(f.pick)n=P9.querySelector(`.opts9[aria-label="${CSS.escape(f.pick)}"] [aria-pressed=true]`)||[...P9.querySelectorAll('button.pick')].find(b=>(b.getAttribute('aria-label')||'').startsWith(f.pick+':'));
 else if(f.k)n=P9.querySelector(`[data-k="${CSS.escape(f.k)}"]`);else n=[...P9.querySelectorAll(f.tag||'button')].find(b=>b.textContent.trim()===f.t&&b.getClientRects().length);
 n?.focus({preventScroll:true})};
R.keepFocus=draw=>(...a)=>{const f=focusKey();const r=draw(...a);focusBack(f);requestAnimationFrame(()=>focusBack(f));return r};

/* ---------- Who may do what ---------- */
const S={};HUD.screens.rights=S;
S.open=o=>{ui.give=null;ui.sel=null;ui.said=null;ui.sureAll=false;ui.panel=o&&o.who||null;if(o&&o.give)ui.pendingGive=o.give;load()};S.ready=()=>!!(ui.A&&ui.T||ui.err);
S.refresh=()=>load();
S.head=()=>HUD.screens.team?.head?.();
S.confirmed=()=>load();
/* the headline: who may act in your sessions now (black), what runs out soon, and whose sessions you may enter (grey) */
function lede(M){const me=M.me,live=M.grants.filter(g=>g.state==='live'),gave=live.filter(g=>g.grantor===me),got=live.filter(g=>g.grantee===me),now=M.now;
 const STR={'drive':3,'approve':2,'watch-full':1};
 if(!M.grants.some(g=>g.state==="live"||(g.ended_at||0)>=M.since))return['No one may watch, approve in or drive your sessions.',' And you may not in anyone\u2019s.'];
 const by=new Map();for(const g of[...gave].sort((a,b)=>STR[b.right]-STR[a.right]||(!!b.label)-(!!a.label)||b.expires_at-a.expires_at))if(!by.has(g.grantee))by.set(g.grantee,g);
 const first=[...by.values()];let black;
 if(!first.length){const last=M.grants.filter(g=>g.grantor===me&&g.state!=='live').sort((a,b)=>(b.ended_at||0)-(a.ended_at||0))[0];black='No one may act in your sessions now.'+(last?` The last right ${last.state==='expired'?'ran out':'was taken back'} at ${hm(last.ended_at||last.expires_at)}.`:'')}
 else{const a=first[0],also=gave.filter(g=>g!==a&&g.grantee===a.grantee).sort((x,y)=>STR[y.right]-STR[x.right]);
  /* every live right of the one named first is said, not the strongest alone: "Take back all 2" then reads true */
  const one=also.every(g=>Math.abs(g.expires_at-a.expires_at)<MIN);
  black=one?`${a.grantee} may ${C.list([a,...also].map(g=>R.may(g,me)))} until ${when(a.expires_at)}.`:`${a.grantee} may ${R.may(a,me)} until ${when(a.expires_at)}, and ${C.list(also.map(g=>`${R.may(g,me)} until ${when(g.expires_at)}`))}.`;
  /* the others who may do the very same as long are named with the first */
  const same=first.slice(1).filter(g=>one&&!also.length&&R.may(g,me)===R.may(a,me)&&Math.abs(g.expires_at-a.expires_at)<MIN&&!gave.some(q=>q!==g&&q.grantee===g.grantee));if(same.length)black=`${C.list([a,...same].map(g=>g.grantee).sort())} may ${R.may(a,me)} until ${when(a.expires_at)}.`;
  const others=first.slice(1).filter(g=>!same.includes(g));
  const soon=gave.filter(g=>g!==a&&!also.includes(g)&&g.expires_at-now<30*MIN).sort((x,y)=>x.expires_at-y.expires_at)[0];
  if(soon)black+=` ${soon.grantee}\u2019s right to ${R.may(soon,me).replace(/ in full$/,'')} runs out at ${hm(soon.expires_at)}.`;
  else if(others.length)black+=` ${C.list(others.map(g=>g.grantee))} ${others.length>1?'have':'has'} rights in yours too.`}
 /* only got, none given: what you may do leads, and that no one may act in yours is said after it */
 if(!first.length&&got.length){const b=[...got].sort((x,y)=>STR[y.right]-STR[x.right]||y.expires_at-x.expires_at)[0],more=[...new Set(got.filter(g=>g.grantor!==b.grantor).map(g=>g.grantor))];
  black=`You may ${R.may(b,me)} until ${when(b.expires_at)}.`;
  const nb=t=>t.replace(/(\S)-(?=\S)/g,'$1\u2011');
  return[nb(black),` ${more.length?`${C.list(more)} ${more.length===1?'lets':'let'} you into theirs too. `:''}No one may act in yours now.`]}
 const gn=[...new Set(got.map(g=>g.grantor))];
 const grey=got.length===1?` You may ${R.may(got[0],me)} until ${when(got[0].expires_at)}.`:gn.length?` ${C.list(gn)} ${gn.length===1?'lets':'let'} you into theirs.`:'';
 /* a session called api-claude-2 must not break at its hyphens in the big type: non-breaking ones there */
 const nb=t=>t.replace(/(\S)-(?=\S)/g,'$1\u2011');
 return[nb(black),nb(grey)]}
S.draw=()=>{if(!ui.A||!ui.T){D.mount(ui.err?h('section',{id:'rights'},h('p',{cls:'lead9'},ui.err)):HUD.teamdraw.reading('rights','Reading who may do what'));if(!ui.loading&&!ui.err)load();
  /* Huddle did not answer: asked again a little later, without a button to press */
  else if(ui.err&&!ui.retry)ui.retry=setTimeout(()=>{ui.retry=null;load()},3000);return}
 if(ui.pendingGive){startGive(ui.pendingGive);ui.pendingGive=null}
 const A=accessNow(),team=teamOf(ui.T),whom=ui.panel||ui.give?.to,asks=asked9(whom);
 const M=R.model(A,team,{add:asks?.to}),narrow=D.narrow(),side=ui.panel?personAside(M):ui.give||ui.sureAll?giveAside(M):null,panel=!!side,Wd=D.width()-(narrow?32:56);
 const sec=h('section',{id:'rights'}),L=lede(M);
 const top=h('div',{cls:'tm-top rg-top'});sec.append(top);
 top.append(h('h1',{cls:'tm-lede',tabindex:-1},L[0],h('span',{},L[1])));
 const G=R.access(M,{width:Wd,narrow,give:asks,cutNow:ui.cutNow,sel:ui.sel,focus:whom,
  onName:n=>openPerson(n),onTake:g=>take(g),onSel:g=>{ui.sel=g?(g.id||g):null;C.redraw()}});
 if(asks)G.stage.classList.add('dim');
 /* with no right to draw, the next step stands under the headline, and the clock stays away */
 const bare=!M.rows.some(r=>r.items.some(t=>t.g.id!=='~give')),any=M.rows.some(r=>r.items.length);
 {const ax=acts(M),nar=narrow||bare;ax.classList.toggle('nar',nar);if(nar)sec.append(ax);else{D.at(ax,G.nameX,0);G.stage.querySelector('.tm-axis').append(ax)}}
 if(any)sec.append(G.stage);
 if(narrow&&any&&!asks)sec.append(R.list(M,{sel:ui.sel,onSel:id=>{ui.sel=id;C.redraw()},onTake:g=>take(g),onName:n=>openPerson(n)}));
 if(ui.said)sec.append(h('p',{cls:'say did9 rg-said',role:'status'},ui.said));
 if(any)sec.append(HUD.teamdraw.how('rights',`Above a strand, in that person\u2019s colour: what they may do in your sessions. Below it, in yours: what you may do in theirs. Fine is watching in full, middle approving commands, thick driving. Each live right runs past now to the ring where it ends; ${A.max_hours} ${A.max_hours===1?'hour is':'hours is'} the longest this computer lets one last.`,M.quiet.length&&M.rows.length?`${C.list(M.quiet)}: nothing given either way today.`:null));
 /* what agents may do without a person is each project's: its Settings (walks/day.md finding 5) */
 {const L9=HUD.screens.day?.settingsLinks?.()||[];if(L9.length)sec.append(h('p',{cls:'rg-key'},'What agents may do without a yes: ',...L9,'.'))}
 R.hover(G.stage,{sel:ui.sel,onSel:id=>{ui.sel=id;C.redraw()}});
 if(ui.cutNow){const id=ui.cutNow;ui.cutNow=null;requestAnimationFrame(()=>R.cutMotion(G.stage,id))}
 if(ui.inkNow){const id=ui.inkNow;ui.inkNow=null;requestAnimationFrame(()=>R.inkMotion(G.stage,id))}
 D.mount(...(narrow&&side?[side,sec]:[sec,side]));
 document.body.classList.toggle('side9on',!!side&&!narrow);
 if(side&&narrow)requestAnimationFrame(()=>side.scrollIntoView({block:'start'}));
 if(ui.focusTo){const q=[].concat(ui.focusTo);ui.focusTo=null;requestAnimationFrame(()=>{for(const x of q){const n=C.$(x);if(n){n.focus();break}}})}};
const openPerson=n=>{if(n===C.me()){HUD.nav.place('computer');return}ui.panel=n;ui.give=null;ui.sel=null;personLoad(n);C.redraw();requestAnimationFrame(()=>C.$('#side9 h2')?.focus())};
const closePerson=()=>{const w=ui.panel;ui.panel=null;C.redraw();requestAnimationFrame(()=>(w&&C.$(`#p9 [data-k="nm:${CSS.escape(w)}"]`))?.focus())};
addEventListener('keydown',e=>{if(e.key!=='Escape'||e.defaultPrevented||HUD.nav.where()!=='rights')return;if(ui.panel){e.preventDefault();closePerson()}else if(ui.give||ui.sureAll){e.preventDefault();shutGive()}});
/* taking back (or dropping) works at once; the daemon's sentences say what happened */
const takeWords=(g,r,me)=>{const rest=(r.said||'').split(/(?<=\.)\s+/).slice(1).join(' ');
 return(g.grantor===me?`${g.grantee} may no longer ${R.may(g,me)}.`:`You dropped it: you may no longer ${R.may(g,me)}.`)+(rest?' '+rest:'')};
async function take(g){const me=ui.A.me,r=await D.ask('rtake',g.grantor===me?API.revoke(g.id):API.drop(g.id));if(!r.ok)return;
 noteLate(r.taken);
 /* the daemon says it per kind of right ("bob may no longer approve commands in your sessions"), which is wrong when bob keeps
    another right of that kind; one taken back is named by its place. Its later sentences (who has not heard yet) stay. */
 r.said=takeWords(g,r,me);
 ui.said=r.said;ui.cutNow=g.id;ui.sel=null;ui.focusTo=NEXTTAKE;C.say(r.said||'Taken back.');await load()}
async function takeAll(){const me=ui.A.me,to=[...new Set(ui.A.grants.filter(g=>g.state==='live'&&g.grantor===me).map(g=>g.grantee))];ui.sureAll=false;
 const rs=await Promise.all(to.map(w=>D.ask('rtake',API.revokeAll(w))));const said=rs.filter(r=>r.ok).map(r=>r.said).filter(Boolean);for(const r of rs)noteLate(r.taken);
 ui.said=said.join(' ')||null;ui.cutNow='*';ui.focusTo=NEXTTAKE;C.say(ui.said||'Taken back.');await load()}
/* what can be done from here, at the names' x as on Team: give a right (alone, invite someone first), take all back */
function acts(M){const K=HUD.kit,gave=M.grants.filter(g=>g.state==='live'&&g.grantor===M.me),alone=!ui.A.people.length;
 return h('div',{cls:'tm-acts rg-acts kl9'},alone?K.act('invite','Invite',()=>HUD.nav.place('team',{invite:1}),{key:'rg:invite',label:'Invite someone'}):K.act('plus','Give a right',()=>{startGive(null);ui.focusTo=['#side9 .kp9 [aria-pressed=true]','#side9 .rgs9 button'];C.redraw()},{key:'rggive'}),
  gave.length>1?K.act('x',`Take back all ${gave.length}`,()=>{ui.give=null;ui.sureAll=true;ui.focusTo='#side9 button.k';C.redraw()},{key:'rgall'}):null,K.ib('computer','This computer',()=>HUD.nav.place('computer'),{key:'rg:computer',cls:'q'}))}
/* giving, and taking all back, stand over the right column as a person does: the drawing stays where it is */
const shutGive=()=>{ui.give=null;ui.sureAll=false;ui.focusTo=GIVEB;C.redraw()};
function giveAside(M){const X=HUD.kit.ib('x','Close',shutGive,{key:'rgg-shut',cls:'shut'});
 if(ui.give)return h('aside',{id:'side9','aria-label':'Give a right'},X,h('h2',{tabindex:-1},'Give a right'),...giveBlock());
 const gave=M.grants.filter(g=>g.state==='live'&&g.grantor===M.me);
 return h('aside',{id:'side9','aria-label':'Take back every right'},X,h('h2',{tabindex:-1},`Take back all ${gave.length}?`),h('p',{cls:'say'},(L=>`${C.list(L)} ${L.length===1?'loses':'lose'} them at once. What others gave you stays.`)([...new Set(gave.map(g=>g.grantee))])),h('div',{cls:'row9'},D.btn('Take them all back',()=>takeAll(),'k'),D.btn('Keep them',shutGive,'k o')))}

/* ---------- giving ---------- whom, then the same control as their panel has */
const GIVEB='#rights .rg-acts button.ka9';
/* after a take-back the keyboard goes on to the next one there is to take back, or to Give a right */
const NEXTTAKE=['#rights button[aria-label^="Take back:"],#rights button[aria-label^="Drop:"]',GIVEB];
function startGive(o){const rows=ui.A.people;ui.give={to:o?.to||ui.panel||(rows.find(p=>p.can_give)||rows[0])?.person||null};ui.panel=null;ui.said=null;ui.sel=null;ui.sureAll=false}
/* what the drawing shows of a change made in the panel: a cut, or the new right running out from now */
const drawn=x=>{if(x?.took)ui.cutNow=x.took.length>1?'*':x.took[0].id;if(x?.gave)ui.inkNow=x.gave;load()};
/* a person's name over their panel, with the colour that is theirs on every screen */
R.name=w=>{const d=h('i',{cls:'dot9p','aria-hidden':'true'});d.style.background=D.col(w);return h('h2',{tabindex:-1},d,w)};
const toCompare=w=>()=>HUD.nav.place('team',{who:w});
function giveBlock(){const g=ui.give,L=ui.A.people.map(p=>p.person),out=[],set=p=>{g.to=p;C.redraw()};
 if(L.length>1)out.push(L.length<9?HUD.kit.who({key:'rgto',label:'Who',people:L,on:new Set([g.to]),set}):HUD.kit.list({label:'Who',opts:L.map(p=>[p,p]),at:g.to,set}));
 if(g.to)R.rights(out,g.to,{compare:toCompare(g.to),changed:drawn});return out}

/* ---------- a person: what they may do, how their messages are handled here, reaching their computers ---------- */
const PW=()=>D.narrow()?Math.min(640,D.width()-32):352;
/* one person's panel state; their access is read again when the panel opens and after each change */
const pst=w=>ui.pp[w]||(ui.pp[w]={A:null,reach:null,polSaid:null,ask:null,loading:false});
async function personLoad(w){const s=pst(w);if(s.loading)return;s.loading=true;try{s.A=await API.access(w);/* (what a press was answered stays) */if(s.unread){s.err=null;s.unread=false}}catch(e){s.err=e.message;s.unread=true}s.loading=false;s.at=Date.now();await HUD.teamdraw.still();if(!answering())C.redraw()}
R.personLoad=personLoad;
/* a held message of theirs passed on or refused: how many wait is read again before it is said */
R.personStale=w=>{const s=pst(w);s.A=null;s.stale=true};
/* while a person's panel is open, what was given or taken back elsewhere (the project page, a terminal, by them) shows
   within seconds, every right in force on its own row */
R.personRefresh=async w=>{const s=pst(w);if(s.loading||!s.A)return;s.at=Date.now();const a=await API.access(w).catch(()=>null),sig=x=>JSON.stringify({...x,now:0});if(a&&!s.loading&&sig(a)!==sig(s.A)){s.A=a;C.redraw()}};
/* reaching their computers now (GET /api/reach): a link beside "Computers", and the drawing in place of the list */
/* a heading with a link beside it: the link sits next to the heading, not inside it, so a screen reader's list of
   headings reads 'Computers', not 'ComputersTry to reach them now' */
R.h3=(t,link)=>link?h('div',{cls:'rg-h3'},h('h3',{},t),link):h('h3',{cls:'rg-h3'},t);
R.reachLink=w=>{const s=pst(w);return s.reach&&s.reach.state==='trying'?null:HUD.kit.ib('again',s.reach?'Try again':'Try to reach them now',()=>reachNow(w),{key:'rgreach:'+w})};
async function reachNow(w){const s=pst(w);s.reach={state:'trying',res:null};C.redraw();try{const r=await API.reach(w);s.reach={state:'done',res:r}}catch(e){s.reach={state:'done',err:e.message}}C.redraw()}
R.reach9=(w,machines)=>{const s=pst(w);if(!s.reach)return null;const out=[];
 if(s.reach.err)out.push(D.bad(s.reach.err));
 else out.push(R.reach(machines.map(m=>({name:m.name})),s.reach.res,{width:PW(),who:w,me:C.me()}));
 out.push(s.reach.state==='trying'?D.say('Huddle dials each one from here and waits up to 10 seconds.','m'):s.reach.res?D.say(`Asked at ${hm(s.reach.res.at||Date.now())}.`,'m'):null);
 return out};
/* ---------- what a teammate may do in your sessions ---------- one control wherever it is chosen: in their panel on Team
   and on a project's day, in their panel here, and under Give a right. Where, for how long, then each right as a switch
   with its end: the daemon keeps each apart, so each is given and taken back apart, and what they hold is read in one
   look. On goes through Huddle's window; off is at once. What they hold elsewhere stands under it, each with its cross.
   Driving is of use only to someone who may be there, so it takes watching in full with it, named in the same window;
   and with watching goes the driving that has no other way in. */
const RT9=[['watch-full','see','Watch in full'],['drive','pen','Drive when you let them'],['approve','ok','Approve commands']],RW9=Object.fromEntries(RT9.map(x=>[x[0],x[2]]));
const RGT={'watch-full':'Watch in full','drive':'Drive when they let you','approve':'Approve commands'};
/* a right over one session names it as Huddle's window named it when it was given */
const place9=g=>g.session?`${g.label||where(g)} in ${g.project}`:`all of ${g.project}`;
/* given while a computer of theirs was away: it learns it when it is back (design3 offline) */
const notYet9=(g,ms)=>{const got=new Set((g.to||[]).map(x=>String(x).replace(/ \(.*\)$/,''))),off=(ms||[]).filter(m=>!m.online&&!got.has(m.name)).map(m=>m.name);
 return off.length?`. Given ${hm(g.issued_at)}: ${C.list(off)} ${off.length>1?'learn':'learns'} it when ${off.length>1?'they are':'it is'} back`:''};
const HRS9=A=>{const mx=A.max_hours||8;return[[.5,'30 min'],[1,'1 h'],[2,'2 h'],[4,'4 h']].filter(l=>l[0]<mx).concat([[mx,`${mx} h`]])};
const covers=(w,g)=>w.right==='watch-full'&&w.project===g.project&&(!w.session||w.session===g.session);
/* taking `gs` back, and the driving that is left with no way in */
const drops=(gs,gave)=>{const left=gave.filter(g=>!gs.includes(g));return[...gs,...left.filter(g=>g.right==='drive'&&gs.some(w=>covers(w,g))&&!left.some(w=>covers(w,g)))]};
/* the right that is being asked for now, for the drawing on Who may do what */
const asked9=w=>{const k=w&&pst(w).ask;return k?{to:w,right:k.all.at(-1),project:k.pj,label:k.label,hours:k.hours,wait:HELD.get('rpgive:'+w)?.at||0}:null};
function given9(S9,w,s,A,a,o){const KT=HUD.kit,me=C.me(),key='rpgive:'+w,gave=A.grants.filter(g=>g.grantor===me&&g.grantee===w&&g.state==='live'),pjs=a.projects||[],n=gave.length;
 const back=()=>{if(document.activeElement&&document.activeElement!==document.body)return;const b=[...document.querySelectorAll(':is(#side,#side9) :is(.rgs9,.rgl9) button')].find(b=>b.offsetParent)||document.querySelector(':is(#side,#side9) h2');b?.focus({preventScroll:true})};
 const after=async(gs,said)=>{/* the switch shows it: the words are for who hears the page */s.err=null;C.say(said);await personLoad(w);o.changed?.({took:gs});requestAnimationFrame(back)};
 const take=async gs=>{const rs=await Promise.all(gs.map(g=>D.ask('rtake',API.revoke(g.id)))),ok=gs.filter((g,i)=>rs[i].ok);if(!ok.length)return;for(const r of rs)noteLate(r.taken);
  await after(ok,ok.length>1?`${w} may no longer ${C.list(ok.map(g=>R.may(g,me)))}.`:takeWords(ok[0],rs[gs.indexOf(ok[0])],me))};
 S9.push((e=>{e.classList.add('rgh9');return e})(R.h3(`${w} may, in your sessions`,n>1?KT.act('x',`Take back all ${n}`,async()=>{const r=await D.ask('rtake',API.revokeAll(w));if(r.ok){noteLate(r.taken);await after(gave,r.said||`${w} may do nothing in your sessions now.`)}},{key:'rgall:'+w}):h('i',{}))));
 /* the place: the project the panel stands in, else where they hold something, else the first they share with you */
 if(o.project&&s.on!==o.project){s.on=o.project;s.pj=o.project;s.ses=null}
 if(!pjs.includes(s.pj)){s.pj=pjs.find(p=>gave.some(g=>g.project===p))||pjs[0]||null;s.ses=null}if(s.hours==null)s.hours=1;
 const pj=s.pj,open=(A.sessions||[]).filter(x=>!x.end&&(x.projects||[]).includes(pj)).sort((x,y)=>(y.live-x.live)||(y.last_at-x.last_at));if(s.ses&&!open.some(x=>x.id===s.ses))s.ses=null;
 const ses=s.ses,nm=ses?open.find(x=>x.id===ses):null,cd=codeOf(key),ask=s.ask,own=r=>gave.find(g=>g.right===r&&g.project===pj&&(ses?g.session===ses:!g.session)),wide=r=>ses?gave.find(g=>g.right===r&&g.project===pj&&!g.session):null;
 const nowin=HUD.state?.window?.ok===false&&!HUD.passkey?.ready(),can=!!a.can_give&&!!pj,end=()=>Date.now()+s.hours*HOUR,lasts=g=>g&&g.expires_at>=end()-MIN;
 const next=async()=>{const k=s.ask;if(!k)return;if(!k.left.length){s.ask=null;const nw=s.A.grants.find(g=>!k.had.has(g.id)&&g.grantor===me&&g.state==='live');C.say(`${w} may ${C.list(k.all.map(r=>R.may({right:r,project:k.pj,session:k.ses,label:k.label,grantor:me},me)))} until ${when(Date.now()+k.hours*HOUR)}.`);C.redraw();o.changed?.({gave:nw?.id});return}
  /* one window names them all; with a passkey each is confirmed on its own, as its proof is of one right */
  const all=k.left.length>1&&!HUD.passkey?.ready(),min=Math.round(k.hours*60);let moved=false;const on=async()=>{if(moved)return;moved=true;if(all)k.left=[];else k.left.shift();await personLoad(w);next()};
  const x=await ask9(key,all?API.grants(w,k.left,k.pj,min,k.ses):API.grant(w,k.left[0],k.pj,min,k.ses),async st=>{if(st.state==='confirmed')return on();s.ask=null;s.err=R.notGiven(st);C.redraw()});
  if(!x.ok){s.ask=null;s.err=x.error;C.redraw()}else if(!x.confirm)on();
  /* a low window: the code and what to do with it are brought into view */else requestAnimationFrame(()=>document.querySelector(':is(#side,#side9) .wc')?.scrollIntoView({block:'nearest'}))};
 const give=rs=>{if(s.ask)return;s.err=null;s.ask={pj,ses,label:nm?sname(nm)||nm.name:null,hours:s.hours,all:rs,left:[...rs],had:new Set(A.grants.map(g=>g.id))};C.redraw();next()};
 const set=(r,on)=>{if(on)give(r==='drive'&&!lasts(own('watch-full'))&&!lasts(wide('watch-full'))?['watch-full',r]:[r]);else take(drops([own(r),wide(r)].filter(Boolean),gave))};
 const pick=f=>{if(!s.ask){f();s.err=null;C.redraw()}};
 if(can||gave.some(g=>g.project===pj)){const every=pjs.length>1?'every session':`every session of ${pj}`;
  if(can)S9.push(h('div',{cls:'rgw9'},
   h('div',{},h('span',{},'In'),h('div',{},pjs.length<2?null:pjs.length<5?KT.one({key:'rgpj:'+w,label:'Project',opts:pjs.map(p=>[p,p]),at:pj,set:v=>pick(()=>{s.pj=v;s.ses=null})}):KT.list({label:'Project',opts:pjs.map(p=>[p,p]),at:pj,set:v=>pick(()=>{s.pj=v;s.ses=null})}),
    open.length?KT.list({label:'Sessions',opts:[[null,every],...open.map(x=>[x.id,`${sname(x)||x.name} only`])],at:ses,set:v=>pick(()=>{s.ses=v})}):h('b',{},every))),
   h('div',{},h('span',{},'For'),KT.one({key:'rgh:'+w,label:'For how long',opts:HRS9(A),at:s.hours,set:v=>pick(()=>{s.hours=v;s.touched=true})}))));
  S9.push(h('div',{cls:'rgs9',role:'group','aria-label':`What ${w} may do in ${ses?sname(nm)||nm.name:pj}`},RT9.map(([r,ic,t])=>{const g=own(r)||wide(r),wt=!g&&!!ask&&ask.pj===pj&&ask.ses===ses&&ask.all.includes(r);
   return KT.sw({key:`rg:${w}:${r}`,icon:ic,word:t,on:!!g,wait:wt,off:!g&&(!can||nowin||!!ask),sub:g?`${own(r)?'Until':`In all of ${pj}, until`} ${when(g.expires_at)}${notYet9(g,o.machines)}`:null,set:v=>set(r,v)})})));
  /* a longer time chosen while they hold something here: the same rights, for that long */
  const more=can&&s.touched&&!ask?RT9.map(x=>x[0]).filter(r=>own(r)&&!lasts(own(r))):[];
  if(more.length)S9.push(D.row(D.win(KT.act('again',`Let ${w} go on until ${when(end())}`,()=>give(more),{key:'rgon:'+w}))));
  /* the window names a session as the page does, by its name where it has one: said where it reads otherwise */
  if(nm&&!nm.label&&nm.name&&sname(nm)!==nm.name)S9.push(D.say(`Huddle\u2019s window calls it ${nm.name}.`,'m'))}
 if(cd&&ask)S9.push(D.wcode(cd.code,`The window says what ${w} may do, where, and until when.${ask.left.length>1&&HUD.passkey?.ready()?' Then it asks for the next one.':''}`,()=>{s.ask=null;hideCode(key)}));
 if(s.err)S9.push(D.bad(s.err,true));
 if(can&&nowin)S9.push(D.say('Giving needs Huddle\u2019s window, which cannot open on this computer.','m'));
 const shown=new Set(RT9.flatMap(([r])=>[own(r),wide(r)]).filter(Boolean)),rest=gave.filter(g=>!shown.has(g));
 if(rest.length)S9.push(h('ul',{cls:'l9 rgl9','aria-label':'Elsewhere'},rest.map(g=>h('li',{},h('div',{},h('b',{},RW9[g.right]||g.right),h('span',{},`${place9(g)}, until ${when(g.expires_at)}${notYet9(g,o.machines)}`)),KT.ib('x',`Take back: ${RW9[g.right]||g.right}, ${place9(g)}`,()=>take(drops([g],gave)),{key:'rtk:'+g.id,cls:'q'})))));
 if(!a.can_give&&a.why_not){S9.push(D.say(a.why_not.words,'m rg-why'));if(a.why_not.kind==='words'&&o.compare&&!o.compareShown)o.cmp=true,S9.push(D.row(KT.btn('same',`Compare words with ${w}`,o.compare,{open:true,key:'rgcmp:'+w})))}
 else if(!pj&&!n)S9.push(D.say(`You and ${w} are in no project together. A right is over sessions in a project you share.`,'m'));
 const lateW=A.grants.filter(g=>g.grantor===me&&g.grantee===w&&g.state!=='live'&&ui.late[g.id]).map(g=>R.late({...g,late:ui.late[g.id]})).filter(Boolean);
 if(lateW.length)S9.push(D.say([...new Set(lateW)].join(' '),'m'))}
/* what they let you do: each with Drop */
function got9(S9,w,s,A,o){const me=C.me(),got=A.grants.filter(g=>g.grantee===me&&g.grantor===w&&g.state==='live');if(!got.length)return;
 S9.push(h('h3',{},`You may, in ${w}\u2019s sessions`),h('ul',{cls:'l9 rgl9'},got.map(g=>h('li',{},h('div',{},h('b',{},RGT[g.right]||g.right),h('span',{},`${place9(g)}, until ${when(g.expires_at)}`)),HUD.kit.ib('x',`Drop: ${RGT[g.right]||g.right}, ${place9(g)}`,async()=>{const r=await D.ask('rtake',API.drop(g.id));if(!r.ok)return;noteLate(r.taken);C.say(takeWords(g,r,me));await personLoad(w);o.changed?.({took:[g]})},{key:'rdr:'+g.id,cls:'q'})))))}
/* o: project (the panel stands in it), machines, compare (opens it), compareShown, changed({took, gave}), after(S9), msgs */
R.rights=(S9,w,o={})=>{const s=pst(w);
 /* the team screen hears of every change (words compared, a right given or taken elsewhere): then the panel reads again, keeping what it shows meanwhile */
 const TS=HUD.screens.team;if(TS&&!TS.rgHooked){const st=()=>{for(const k in ui.pp)ui.pp[k].stale=true};for(const f of['refresh','open']){const f0=TS[f];if(f0)TS[f]=(...a)=>{st();return f0(...a)}}TS.rgHooked=true}
 if(!s.A&&ui.A){s.A=ui.A;s.stale=true}if(!s.loading&&(!s.A||s.stale)){s.stale=false;personLoad(w)}/* drawn again with news: what was given or taken elsewhere shows, read at most every 3 s and never missed */else if(!s.soon){const d=3000-(Date.now()-(s.at||0));if(d<=0)R.personRefresh(w);else s.soon=setTimeout(()=>{s.soon=0;if(document.querySelector(':is(#side,#side9) .rgh9'))R.personRefresh(w)},d)}
 const A=s.A;if(!A){S9.push(h('h3',{},`${w} may, in your sessions`),s.err?D.say(s.err,'m'):HUD.teamdraw.rows('Reading the rights'));return}
 const a=A.people.find(p=>p.person===w)||{};o={...o,machines:o.machines||ui.T?.people.find(p=>p.name===w)?.machines};
 given9(S9,w,s,A,a,o);o.after?.(S9);got9(S9,w,s,A,o);if(o.msgs)msgs9(S9,w,s,A,a,C.me());return !!o.cmp};
function msgs9(S9,w,s,A,a,me,open=0){
 /* their agents' messages: what they get here, and a word to change it (design3: "Held for you, as for everyone. Change") */
 const pol=a.inbound||A.inbound_default||'hold',pcd=D.code('rpol:'+w);
 const opts=[['accept','delivered'],['hold','held for you'],['refuse','refused']].filter(x=>!(HUD.state?.window?.ok===false&&!HUD.passkey?.ready()&&x[0]==='accept'&&pol!=='accept'));
 const ch=pcd?null:(async v=>{if(v===pol)return;s.polSaid=null;s.polAsk=v;
  const r=await ask9('rpol:'+w,API.inbound(w,v),async()=>{await personLoad(w);const now=s.A.people.find(p=>p.person===w);s.polSaid=now&&now.inbound===v?(v==='accept'?`What ${w}\u2019s agents send now reaches your agents without asking you.`:v==='hold'?`From now on what ${w}\u2019s agents send waits for you.`:`From now on it is refused, and ${w}\u2019s agent is told.`):null;C.redraw()});
  if(r.ok&&!r.confirm){s.polSaid=r.said||(v==='hold'?`From now on what ${w}\u2019s agents send waits for you.`:v==='refuse'?`From now on it is refused, and ${w}\u2019s agent is told.`:`What ${w}\u2019s agents send now reaches your agents without asking you.`);/* the sentence above already says "From now on they are delivered": said once (FOUND) */await personLoad(w)}else C.redraw()});
 const W9={accept:['Delivered','pass'],hold:['Held for you','hold'],refuse:['Refused','no']},one=HUD.kit.one({key:'rgpol:'+w,label:`Messages from ${w}\u2019s agents`,opts:opts.map(x=>[x[0],...W9[x[0]]]),at:pol,set:v=>{if(ch)ch(v)}});
 const held=Math.max(0,(a.held||0)-open);
 /* "as for everyone but eli": who has a choice of their own that differs */
 const but=A.people.filter(p=>p.person!==w&&p.inbound_own&&p.inbound!==pol).map(p=>p.person);
 S9.push(h('h3',{},`Messages from ${w}\u2019s agents`),one,a.inbound_own?null:D.say(`As for everyone${but.length?' but '+C.list(but):''}.`,'m'),
  /* a message to the person themselves is not their agents': it shows on their Huddle page whatever this says */
  /* holding is for what their agents write to your agents; what is written to you yourself is never held */
  /* (said once a choice is made for them alone: as for everyone, the choice's own words say enough) */
  open||!a.inbound_own?null:D.say(pol==='refuse'?`What their agents write to you is refused too. What ${w} writes still shows on your Huddle page.`:'What is written to you yourself always shows.','m'),
  held?D.say(open?(held===1?'One more waits for you.':`${C.plural(held,'more message')} wait for you.`):held===1?`One waits for you, since ${hm(a.held_since)}.`:`${C.plural(held,'message')} wait for you, the oldest since ${hm(a.held_since)}.`,'m'):null);
 if(pcd)S9.push(D.wcode(pcd.code,s.polAsk==='accept'?`Delivered means ${w}\u2019s agents reach yours without asking you first.`:`More of what ${w}\u2019s agents send would reach your agents.`,()=>D.hide('rpol:'+w)));
 else if(s.polSaid)S9.push(D.done(s.polSaid))}
/* the held message's panel on Team: how that person's agents' messages are handled here */
/* (o.open: how many of the held ones the panel already shows; they are not counted again under it) */
R.teamMsgs=(S9,w,o={})=>{const s=pst(w),me=C.me();if(!s.loading&&(!s.A||s.stale)){s.stale=false;personLoad(w)}if(!s.A)return;msgs9(S9,w,s,s.A,s.A.people.find(p=>p.person===w)||{},me,o.open||0)};
/* here, beside Who may do what: the person, as on Team */
function personAside(M){const w=ui.panel,p=ui.T.people.find(q=>q.name===w),me=M.me,S9=[];
 if(!p){ui.panel=null;return null}
 S9.push(HUD.kit.ib('x','Close',closePerson,{key:'rgp-shut',cls:'shut'}),R.name(w),h('p',{cls:'as'},`In ${ui.T.name} since ${D.day(p.joined)}.${p.by?` ${p.by===me?'You':p.by} let ${w} in.`:''}`));
 R.rights(S9,w,{compare:toCompare(w),changed:drawn,machines:p.machines,msgs:true});
 S9.push(R.h3('Computers',R.reachLink(w)));
 const rr=R.reach9(w,p.machines);
 if(rr)S9.push(...rr);
 else S9.push(h('ul',{cls:'pc9'},p.machines.map(m=>{const sw=D.svg(30,12);sw.append(D.fibre(m.online?'M2 6H28':'M2 6H18',D.col(w),5,{dash:D.dash(w)}));if(!m.online)sw.append(D.ring(24,6,D.col(w),3.6));
  return h('li',{},sw,h('div',{},h('b',{},m.name),h('span',{cls:m.compared===false?'w':''},m.online?`Here${m.via==='relay'?', through the relay':m.via?', directly':''}.${m.compared?' Words compared.':m.compared===false?' Came after you compared words. ':''}`:`Away${m.seen?' since '+hm(m.seen):''}.${m.compared?' Words compared.':''}`,m.compared===false&&p.machines.some(x=>x.compared)?HUD.kit.act('again','Compare again',()=>HUD.nav.place('team',{who:w})):null)))})));
 S9.push(h('div',{cls:'mt3'},HUD.kit.act('out',`Take ${w} out of ${ui.T.name}`,()=>HUD.nav.place('team',{person:w}),{key:'rgrm:'+w})));
 return h('aside',{id:'side9','aria-label':w},...S9)}

/* ---------- This computer: the report of Huddle's checks, read before it is saved ---------- */
const saveFile=(name,text,type)=>{const u=URL.createObjectURL(new Blob([text],{type}));const a=h('a',{href:u,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000)};
const back=()=>HUD.kit.act('back','Back to This computer',()=>HUD.nav.place('computer'));
const WHAT={'home folder':'your home folder','account name':'your account\u2019s name','email address':'your email address'};
const what=r=>WHAT[r.what]||r.what;
const RP={err:null,saved:null};RP.data=null;
const SR={};HUD.screens.report=SR;
SR.open=()=>{RP.saved=null;RP.data=null;RP.err=null;API.report().then(r=>{RP.data=r;C.redraw()},e=>{RP.err=e.message;C.redraw()})};
SR.head=()=>HUD.screens.team?.head?.();
SR.draw=()=>{const sec=h('section',{id:'comp',cls:'rg-sec'}),RPd=RP.data,narrow=D.narrow();
 if(!RPd){if(!RP.err){const w=HUD.teamdraw.reading(sec.id,'Huddle is checking this computer, the network and the agents');D.mount(w);return}sec.append(h('h1',{cls:'lede c rg-v'},'Huddle could not write the report.',h('span',{},' '+RP.err)));D.mount(sec);return}
 const lines=RPd.text.replace(/\n+$/,'').split('\n'),probs=lines.filter(l=>/^\s+PROBLEM\s/.test(l)).length,unk=lines.filter(l=>/^\s+unknown\s/.test(l)).length,rm=RPd.removed||[];
 const names=/names of the team/.test((RPd.holds||[]).join(' '));
 sec.append(h('h1',{cls:'lede c rg-v'},RP.saved?'Saved.':'Read it before you send it.',h('span',{},` It names ${ui.T?.name||HUD.state?.team?.name||'the team'}${names?', its people and computers, and the address teammates reach this one at':''}.${rm.length?` ${R.cap(C.list(rm.map(what)))} ${rm.length>1?'are':'is'} taken out.`:' Nothing private was found in it to take out.'}`)));
 const grid=h('div',{cls:'rg-rep'});sec.append(grid);
 /* the file, every line as it will be saved; the gutter marks each check: a dot ok, black a problem, a ring unknown */
 const doc=h('div',{cls:'rg-doc','data-file':'report',role:'region','aria-label':'The report, as it will be saved'});grid.append(doc);
 const pre=h('div',{cls:'rg-lines'});doc.append(pre);const marks=[];
 for(const l of lines){const m=l.match(/^  (ok|PROBLEM|unknown|-)\s+(.*)$/),fix=/^\s+->/.test(l),sect=/^[A-Z][a-z]/.test(l)&&!/^huddle/.test(l)&&!/^\d/.test(l);
  const p=h('p',{cls:(m?'ck '+m[1].toLowerCase():fix?'fx':sect?'sc':l?'tx':'bl')},m?[h('span',{cls:'st'},m[1]),' ',m[2]]:fix?l.trim():l||'\u00a0');pre.append(p);if(m)marks.push([p,m[1]])}
 requestAnimationFrame(()=>{const b=doc.getBoundingClientRect(),svg=sv('svg',{width:14,height:b.height,'aria-hidden':'true',class:'s9 rg-gut'});doc.prepend(svg);
  for(const[p,st]of marks){const r=p.getBoundingClientRect(),lh=parseFloat(getComputedStyle(p).lineHeight)||21,y=r.top-b.top+lh/2;
   if(st==='ok')svg.append(sv('circle',{cx:6,cy:y,r:3.2,style:`fill:${D.col(C.me())}`}));else if(st==='PROBLEM')svg.append(sv('rect',{x:3.5,y:y-9,width:5,height:18,rx:2.5,class:'tm-blk'}));else if(st==='unknown')svg.append(sv('circle',{cx:6,cy:y,r:3.8,class:'tm-ring',style:'stroke:var(--mid)'}));else svg.append(sv('circle',{cx:6,cy:y,r:1.8,style:'fill:var(--dot)'}))}});
 const side=h('div',{cls:'rg-rside'});grid.append(side);
 side.append(h('p',{cls:'sent2'},probs||unk?`${probs?C.plural(probs,'problem'):'No problem'}${unk?` and ${unk} that could not be checked`:''}. `:'Every check passed. ',h('span',{cls:'m'},probs&&unk?'The bars are the problems; the ring, what could not be checked.':probs?`The bar${probs>1?'s are the problems':' is the problem'}; the dots passed.`:unk?'The ring is what could not be checked.':'Each dot is a check that passed.')));
 side.append(h('p',{cls:'say m'},rm.length?`Taken out before you see it: ${C.list(rm.map(r=>`${what(r)} (${r.count===1?'once':r.count===2?'twice':r.count+' times'})`))}.${rm.some(r=>r.what==='home folder')?' Your home folder is written as ~.':''}`:'Nothing was taken out: no home folder, account name or email address was in it.'));
 if(RP.saved)side.append(D.done(`Saved as ${RPd.file} in your downloads.`));
 else side.append(D.row(D.btn('Save the report',()=>{saveFile(RPd.file,RPd.text,'text/plain');RP.saved=Date.now();C.say(`Saved as ${RPd.file}.`);C.redraw()},'k o')));
 if(narrow)grid.prepend(side);
 D.mount(sec)};

/* ---------- This computer: a record of approvals someone sent ---------- */
const CK={st:'choose',file:null,copy:null,res:null,err:null};
const SC={};HUD.screens.recordcheck=SC;
SC.open=()=>{Object.assign(CK,{st:'choose',file:null,copy:null,res:null,err:null})};
SC.head=()=>HUD.screens.team?.head?.();
/* one count a day: the requests in the record on each day from its first to its last */
/* requests per day; a record from one day only (a new team's, which is most of them at first) is counted per hour of
   that day instead, so its beads spread out and its ends read 14:00 and 18:00, not 22 Dec and 22 Dec */
function daysOf(copy){const rows=(copy?.rows||[]).filter(r=>r&&r.at);if(!rows.length)return null;const M0=K.midnight,DAY=86400000,HR=3600000,lo=Math.min(...rows.map(r=>r.at)),hi=Math.max(...rows.map(r=>r.at));
 const oneDay=M0(lo)===M0(hi),U=oneDay?HR:DAY,fl=oneDay?ms=>Math.floor(ms/HR)*HR:M0,a=fl(lo),b=fl(hi);
 const n=Math.round((b-a)/U)+1,days=Array(n).fill(0),seen=new Set();for(const r of rows){const i=Math.round((fl(r.at)-a)/U);if(r.request&&!seen.has(r.request)){seen.add(r.request);days[i]++}}
 const span=oneDay?(D.today(lo)?'today':`on ${D.day(lo)}`):`${D.day(a)} to ${D.day(hi)}`;
 return{from:a,to:hi,days,oneDay,span,first:oneDay?hm(a):D.day(a),last:oneDay?hm(b+HR):D.day(hi),at:i=>a+i*U,dayOf:ms=>Math.round((fl(ms)-a)/U)}}
async function readRecord(f){if(!f)return;CK.file=f.name;CK.res=null;CK.err=null;
 if(f.size>8e6){CK.st='unreadable';CK.err=`${f.name} is larger than any record Huddle writes.`;C.redraw();return}
 const text=await f.text().catch(()=>null);let copy=null;try{copy=JSON.parse(text)}catch(e){}
 if(!copy||copy.kind!=='huddle-approval-record'){CK.st='unreadable';CK.err=/\.(png|jpe?g|gif|webp|heic)$/i.test(f.name)?`${f.name} is a picture. Ask for the file their Huddle saved.`:`${f.name} is not one. Ask for the file their Huddle saved.`;C.redraw();return}
 CK.copy=copy;CK.st='checking';C.redraw();
 try{CK.res=await API.approvalsCheck(copy);CK.st=CK.res.held_to_this_team===false?'other':CK.res.report?.ok?'ok':'bad'}catch(e){CK.st='unreadable';CK.err=e.message}C.redraw()}
function emptyRecord(st){const box=h('div',{cls:'rg-vt rg-empty'+(st==='over'?' over':'')});
 requestAnimationFrame(()=>{const Wd=Math.min(1100,box.getBoundingClientRect().width),y=30,s=sv('svg',{width:Wd,height:60,'aria-hidden':'true',class:'s9'});box.prepend(s);box.style.height='60px';
  const col=st==='over'?'var(--ink)':'var(--bar)';s.append(sv('path',{d:`M15 ${y}H${Wd-15}`,class:'tm-hair',style:`stroke:${col};stroke-width:${st==='over'?2:1.25}`}),sv('circle',{cx:10,cy:y,r:4.2,class:'tm-ring',style:`stroke:${st==='over'?'var(--ink)':'var(--mid)'}`}),sv('circle',{cx:Wd-10,cy:y,r:4.2,class:'tm-ring',style:`stroke:${st==='over'?'var(--ink)':'var(--mid)'}`}));
  if(st==='checking'&&CK.copy){const dd=daysOf(CK.copy);if(dd){const n=dd.days.length,x=i=>(i+.5)/n*(Wd-20)+10,col2=D.col(CK.copy.person);dd.days.forEach((v,i)=>{if(!v)return;const w=Math.min(40,3+v*2.6);s.append(sv('rect',{x:x(i)-3.5,y:y-w/2,width:7,height:w,rx:Math.min(3.5,w/2),style:`fill:${col2}`}))})}}});
 return box}
SC.draw=()=>{const sec=h('section',{id:'comp',cls:'rg-sec'}),st=CK.st;
 if(st==='choose'||st==='over'){const inp=h('input',{type:'file',id:'rgf',cls:'file9',accept:'.json,.huddle,application/json'});inp.onchange=()=>readRecord(inp.files[0]);
  sec.append(h('h1',{cls:'lede c rg-v'},'Check a record someone sent you.',h('span',{},' Huddle checks every signature, and that no row is missing, changed or used twice. Nothing leaves this computer.')));
  const drop=h('div',{cls:'rg-drop'+(st==='over'?' over':'')},h('p',{cls:'big'},st==='over'?'Let go to check it.':['Drop the file here, or ',h('label',{for:'rgf'},'choose it'),'.']),inp,emptyRecord(st));
  drop.ondragover=e=>{e.preventDefault();if(CK.st!=='over'){CK.st='over';C.redraw()}};drop.ondragleave=()=>{CK.st='choose';C.redraw()};drop.ondrop=e=>{e.preventDefault();readRecord(e.dataTransfer.files[0])};
  sec.append(drop,h('p',{cls:'say m'},'Its sender saves it from their record with \u201cSave a copy\u201d.'));D.mount(sec);return}
 if(st==='checking'){sec.append(h('h1',{cls:'lede c rg-v'},`Checking ${CK.file}\u2026`,h('span',{},` ${C.plural((CK.copy?.rows||[]).length,'row')}.`)),h('div',{cls:'rg-drop'},emptyRecord('checking')));D.mount(sec);return}
 if(st==='unreadable'){sec.append(h('h1',{cls:'lede c rg-v'},'That is not an approval record.',h('span',{},' '+(CK.err||''))),D.row(HUD.kit.act('file','Choose another file',()=>{SC.open();C.redraw()})));D.mount(sec);return}
 const res=CK.res,r=res.report||{},c=r.counts||{},who=res.person||CK.copy.person||'their',mach=res.machine_name||'their computer',dd=daysOf(CK.copy),bad=st==='bad',other=st==='other';
 const fail=(r.failures||[])[0],badRow=fail?(CK.copy.rows||[]).find(x=>x.seq===fail.seq):null,nf=(r.failures||[]).length;
 const span=dd?dd.span:'';
 sec.append(h('h1',{cls:'lede c rg-v'},bad?[`${who}\u2019s record does not hold.`,h('span',{},fail?` Row ${fail.seq}${badRow?`, dated ${D.day(badRow.at)} at ${hm(badRow.at)},`:''} ${/changed|hash/.test(fail.detail||fail.check||'')?'was changed after it was signed':String(fail.detail||fail.check||'does not hold')}.${nf>1?` ${nf-1} more ${nf-1===1?'row does':'rows do'} not hold either.`:''} The other ${r.rows-nf} rows hold.`:'')]:
  other?['Its signatures hold, but not in '+(ui.T?.name||'this team')+'.',h('span',{},' The record belongs to another team, so it says nothing about anyone here.')]:
  [`${who}\u2019s record holds.`,h('span',{},` ${C.plural(c.requests||0,'request')} on ${mach}${span?', '+span:''}.`)]));
 const draw=h('div',{cls:'rg-vt'});sec.append(draw);
 requestAnimationFrame(()=>{if(!dd)return;const Wd=Math.min(1100,draw.getBoundingClientRect().width),n=dd.days.length,x=i=>n===1?Wd/2:(i+.5)/n*(Wd-20)+10,y=58,Hh=128,s=sv('svg',{width:Wd,height:Hh,'aria-hidden':'true',class:'s9'});draw.prepend(s);draw.style.height=Hh+'px';
  const col=other?'var(--dot)':D.col(who),bi=bad&&badRow?dd.dayOf(badRow.at):null;
  s.append(sv('path',{d:`M${Math.min(x(0),10)} ${y}H${Math.max(x(n-1),Wd-10)}`,class:'tm-hair',style:`stroke:${col};stroke-width:1.5`}));
  dd.days.forEach((k,i)=>{if(!k||i===bi)return;const w=Math.min(44,3+k*2.6);s.append(sv('rect',{x:x(i)-3.5,y:y-w/2,width:7,height:w,rx:Math.min(3.5,w/2),style:`fill:${col}`}))});
  draw.append(D.at(h('span',{cls:'rg-vl'},dd.first),Math.min(x(0),10)-3,y-44),D.at(h('span',{cls:'rg-vl en'},dd.last),Math.max(x(n-1),Wd-10)+3,y-44));
  if(bi!=null){const bx=x(bi);s.append(sv('rect',{x:bx-3.5,y:y-20,width:7,height:40,rx:3.5,class:'tm-blk'}));draw.append(D.at(h('span',{cls:'rg-vl b'+(bx>Wd*.6?' en':'')},`row ${fail.seq}, ${dd.oneDay?hm(badRow.at):D.day(badRow.at)}`),bx+(bx>Wd*.6?-10:10),y+22))}
  else if(!other)draw.append(D.at(h('span',{cls:'rg-vl'},`${c.allowed||0} allowed, ${c.refused||0} refused, ${c.timed_out||0} with no answer in time`),Math.min(x(0),10)-3,y+30));
  else draw.append(D.at(h('span',{cls:'rg-vl'},`${C.plural(r.rows||0,'row')}, signed in a team that is not ${ui.T?.name||'this one'}`),Math.min(x(0),10)-3,y+30))});
 const facts=bad?`Each row is signed by the computer that wrote it and holds the one before it, so a changed row shows, and the rest are still checked. What row ${fail?.seq} says now cannot be trusted; ask ${who} for the record again.`:
  other?'Every row is signed and none is missing, but by computers this team does not know. Ask the sender which team it is from.':
  `Every row is signed by the computer that wrote it; none is missing or used twice.${c.guest_turns?` ${C.plural(c.guest_turns,'turn')} ${c.guest_turns===1?'was':'were'} by a guest.`:''}${c.driver_changes?` The driver changed ${c.driver_changes===1?'once':c.driver_changes===2?'twice':c.driver_changes+' times'}.`:''}${res.commands_left_out?' Its commands were left out by its sender; the rest is whole.':''}`;
 sec.append(h('p',{cls:'sent2 rg-facts'},facts),h('p',{cls:'say m'},`From ${CK.file}, saved on ${mach}${res.exported_at?` on ${D.day(res.exported_at)} at ${hm(res.exported_at)}`:''}. Checked here at ${hm(Date.now())}.`),D.row(HUD.kit.act('file','Check another file',()=>{SC.open();C.redraw()})));
 D.mount(sec)};

/* ---------- This computer, less often: a relay server of the team's own, and the keys it needs ---------- */
const KY={err:null,copied:null};KY.data=null;
const SK={};HUD.screens.relaykeys=SK;
SK.open=()=>{KY.copied=null;API.relayKeys().then(r=>{KY.data=r;C.redraw()},e=>{KY.err=e.message;C.redraw()});if(!ui.T)load()};
SK.head=()=>HUD.screens.team?.head?.();
const copy=(t,k)=>navigator.clipboard?.writeText(t).then(()=>{KY.copied=k;C.say('Copied');C.redraw()},()=>C.say('This browser did not let the page copy. Select the text and copy it.'));
SK.draw=()=>{const sec=h('section',{id:'comp',cls:'rg-sec'}),Y=KY.data,narrow=D.narrow();
 if(!Y){if(!KY.err){D.mount(HUD.teamdraw.reading(sec.id,'Reading the keys'));return}sec.append(h('p',{cls:'lead9'},KY.err),D.row(back()));D.mount(sec);return}
 const team=Y.team||'the team';
 if(!Y.team_key){sec.append(h('h1',{cls:'lede c rg-v'},'This computer is in no team yet.',h('span',{},' A relay server is started with a team\u2019s key, so there is none to give yet.'))),sec.append(h('div',{cls:'rg-keys'},h('div',{},h('p',{cls:'say'},h('b',{},'This computer\u2019s key')),h('code',{cls:'mono'},Y.machine_key),HUD.kit.act('copy',KY.copied==='machine'?'Copied':'Copy it',()=>copy(Y.machine_key,'machine'),{key:'ky:machine'}))),D.row(back()));D.mount(sec);return}
 sec.append(h('h1',{cls:'lede c rg-v'},`A relay server of ${C.poss(team)} own is started with ${C.poss(team)} key.`,h('span',{},` It then lets ${C.poss(team)} computers through, and no one else\u2019s.`)));
 sec.append(h('p',{cls:'say m m9t'},'On the server, with Huddle installed there, run:'),h('div',{cls:'copy rg-cmd'},h('code',{cls:'mono'},...String(Y.serve).split(' ').flatMap((w,i)=>[i?' ':'',/^-/.test(w)?h('span',{cls:'nwr9'},w):w])),D.btn(KY.copied==='serve'?'Copied':'Copy',()=>copy(Y.serve,'serve'),'k o s')));
 /* who goes through a relay now: from this computer, straight to those reached directly, through the relay to the rest */
 const ps=(ui.T?.people||[]).filter(p=>!p.me&&!p.removed),rlNow=HUD.state?.team?.relay||HUD.state?.relay,down=!!rlNow&&rlNow.kind!=='none'&&rlNow.reached===false,net=ps.flatMap(p=>p.machines.map(m=>[m.name,p.name,m.online?(m.via==='relay'?'through the relay':'directly'):down&&m.lastVia==='relay'?'not reached: the relay is down':'offline']));
 /* HUD.state.relay is {kind:'own',url}|{kind:'here',address}|{kind:'none'|'unset'}: only a chosen one has a name to draw */
 const rs=HUD.state?.relay||{},relay=rs.kind==='own'&&rs.url||rs.kind==='here'&&(rs.address||Y.machine)||null,relayName=relay?String(relay).replace(/^\w+:\/\//,'').replace(/[:/].*$/,''):null;
 if(net.length){const Wd=Math.min(1100,D.width()-(narrow?32:56)),box=h('div',{cls:'rg-net'}),n=net.length,pitch=narrow?50:40,anyRelay=net.some(x=>x[2]==='through the relay'),top=narrow?28:0,H=top+n*pitch+(anyRelay?(narrow?64:54):14);box.style.height=H+'px';sec.append(box);
  const s=sv('svg',{width:Wd,height:H,'aria-hidden':'true',class:'s9'});box.append(s);
  /* narrow, this computer's name stands over its dot at the top, and the ways fan out below it: both ends of every
     strand are named */
  const ax=narrow?6:150,ay=narrow?top+14:Math.min(H/2,(n-1)*pitch/2+14),rx=narrow?Wd*.42:Wd*.36,ry=H-34,ex=narrow?Wd-150:Wd*.62;
  s.append(sv('circle',{cx:ax,cy:ay,r:4.2,style:`fill:${D.col(C.me())}`}));
  net.forEach(([m,p,how],i)=>{const y=top+14+i*pitch,col=D.col(p);
   if(how==='directly')s.append(sv('path',{d:D.curve(ax,ay,ex,y),style:`fill:none;stroke:${col};stroke-width:2`}));
   else if(how==='offline'||/^not reached/.test(how))s.append(sv('path',{d:D.curve(ax,ay,ex-10,y),style:'fill:none;stroke:var(--life);stroke-width:1.5'}),sv('circle',{cx:ex,cy:y,r:4.2,class:'tm-ring',style:`stroke:${col}`}));
   else s.append(sv('path',{d:`${D.curve(ax,ay,rx,ry,.55)}${D.curve(rx,ry,ex,y,.55).replace(/^M[^C]+/,'')}`,style:`fill:none;stroke:${col};stroke-width:2`}));
   box.append(D.at(h('span',{cls:'rg-nl'+(narrow?' two':'')},h('b',{},m),narrow?h('br'):' ',h('span',{},how)),ex+12,y-10))});
  if(anyRelay){s.append(sv('circle',{cx:rx,cy:ry,r:6,class:'tm-ring',style:'stroke:var(--ink)'}));box.append(D.at(h('span',{cls:'rg-nl'},h('b',{},relayName||'the relay')),rx-50,ry+12))}
  box.append(D.at(h('span',{cls:'rg-nl'},h('b',{},Y.machine||HUD.state?.machine||'this computer')),0,narrow?ay-36:ay-10));
  /* this computer cannot reach the relay now: who went through it is not reached through it today */
  const cutOff=net.filter(x=>x[2]==='not reached: the relay is down').map(x=>x[0]);
  if(cutOff.length)sec.append(h('p',{cls:'say m'},`${C.list(cutOff)} ${cutOff.length===1?'comes':'come'} through ${relayName||'the relay'}, which this computer cannot reach now. Started again with the line above, it lets ${cutOff.length===1?'it':'them'} through again.`));else sec.append(h('p',{cls:'say m'},anyRelay?`Today ${C.list(net.filter(x=>x[2]==='through the relay').map(x=>x[0]))} ${net.filter(x=>x[2]==='through the relay').length===1?'is':'are'} reached through ${relayName||'a relay'}.`:relay?`Every computer of ${team} that is on is reached directly now; ${relayName} is there for when one is not.`:`${team} has no relay yet: every computer that is on is reached directly, on this network.`))}
 sec.append(h('div',{cls:'rg-keys'},
  h('div',{},h('p',{cls:'say'},h('b',{},`${C.poss(team)} key`)),h('code',{cls:'mono'},Y.team_key),HUD.kit.act('copy',KY.copied==='team'?'Copied':'Copy it',()=>copy(Y.team_key,'team'),{key:'ky:team'})),
  /* from real data, a team's key is the key of the computer that founded it, so on that computer the two are one */
  Y.machine_key===Y.team_key?h('div',{},h('p',{cls:'say'},h('b',{},'This computer\u2019s key'),h('span',{cls:'m'},` is the same one: ${Y.machine||'this computer'} started ${team}, and a team\u2019s key is the key of the computer that started it. A relay asks for a computer\u2019s key when it lets one computer through by itself.`))):
  h('div',{},h('p',{cls:'say'},h('b',{},'This computer\u2019s key'),h('span',{cls:'m'},', which a relay asks for when it lets one computer through by itself.')),h('code',{cls:'mono'},Y.machine_key),HUD.kit.act('copy',KY.copied==='machine'?'Copied':'Copy it',()=>copy(Y.machine_key,'machine'),{key:'ky:machine'}))));
 sec.append(h('p',{cls:'say m'},'Neither key is a secret: a key says who a computer or a team is, and lets no one in alone.'));
 D.mount(sec)};

/* ---------- the project panel (day.js asks for it) ----------
   As agreed (design3 ?p9=proj-panel): People are named strands that bend into the project's bundle; a computer not in yet
   is a grey hair to an open ring under them, with its sentence and "Let ... in" at once. Teammates outside the project
   stand as short stubs: pressing one asks Huddle's window to add them. Then Repositories (Take out, Add a repository),
   Before an agent acts, End this project. Taking a repository out or ending the project drops rules: the page says
   which before anything is pressed, in the daemon's words. */
const PU={pick:null,step:null,repo:null,lo:null,loErr:null,said:null,addRepo:false,typed:'',ended:null,adding:null};
let PUfor=null,PUside=null;
R.project=(P,sm,o)=>{/* the panel is for the project the side was opened for; once that one has ended, the page shows another */
 const sp=C.side()?.p9;if(sp&&sp!==P.name)P={...P,name:sp};
 let p=o.proj(P.name)||(PU.ended&&PU.ended.name===P.name?PU.ended:null);const out=[],me=C.me();
 /* read the project afresh each time its panel opens: a change made from another computer shows */
 if(PUside!==C.side()){PUside=C.side();queueMicrotask(()=>o.refresh())}
 if(PUfor!==P.name){Object.assign(PU,{pick:null,step:null,repo:null,lo:null,said:null,addRepo:false,typed:'',adding:null});PUfor=P.name}
 out.push(h('h2',{tabindex:-1,cls:'rg-ph'},`Settings of ${P.name}`));
 /* done (a repository out, the project ended): the keyboard starts again from the panel's heading, once it is drawn anew */
 if(PU.headNext&&Date.now()-PU.headNext<3000)requestAnimationFrame(()=>{const a=document.activeElement;if(!a||a===document.body)C.$('#side h2,#side9 h2')?.focus()});
 if(!p){out.push(o.error()?D.say(o.error(),'m'):HUD.teamdraw.rows('Reading the project'));return out}
 /* someone taken out of the team is in none of its projects any more, whatever the project's own list still holds */
 {const gone=new Set((ui.T?.people||[]).filter(q=>q.removed).map(q=>q.name));if(p.people.some(n=>gone.has(n)))p={...p,people:p.people.filter(n=>!gone.has(n)),admins:p.admins.filter(n=>!gone.has(n))}}
 const ended=PU.ended&&PU.ended.name===P.name,own=p.owner===me,can=!ended&&(own||p.admins.includes(me)),others=p.people.filter(x=>x!==me);
 const made=p.created_at||HUD.screens.day?.madeAt?.(P.name),fresh=own&&made&&Date.now()-made<10*60000;
 /* (yours alone, it says nothing: the drawing below starts with you) */
 const as=ended?`You ended it at ${hm(PU.ended.at)}.`:own?(p.admins.filter(a=>a!==me).length?`Yours. ${C.list(p.admins.filter(a=>a!==me))} may change it too.`:fresh?'Made just now.':''):can?`${p.owner}\u2019s. You may change it.`:`${p.owner}\u2019s. Only ${C.list([p.owner,...p.admins.filter(a=>a!==p.owner)])} may change it.`;
 if(as)out.push(h('p',{cls:'as'+(fresh&&!ended?' as9new':'')},as));
 /* who holds which right is read again when it is older than a quarter minute: the rules' sentence below says who may approve now */
 if(!ui.loading&&(!ui.T||!ui.Aat||Date.now()-ui.Aat>15000))load();
 const team=(ui.T?.people||[]).filter(q=>!q.removed&&!q.me).map(q=>q.name),outside=can?team.filter(n=>!p.people.includes(n)):[];
 const adding=outside.find(n=>D.code('rpadd:'+n))||(PU.adding&&outside.includes(PU.adding)?PU.adding:null);
 out.push(h('h3',{cls:'h9'},'People'),projDraw(p,{can,ended,outside,adding,Wd:D.narrow()?Math.min(420,D.width()-32):340,
  pick:n=>{if(ended)return;if(outside.includes(n)){if(D.code('rpadd:'+n))return;PU.adding=n;PU.pick=null;PU.still=true;C.redraw();ask9('rpadd:'+n,API.projectAdd(P.name,n),()=>{PU.adding=null;o.refresh();C.refetch(100)}).then(r=>{if(r.ok&&!r.confirm){PU.adding=null;o.refresh();C.refetch(100)}else if(!r.ok)PU.adding=null;C.redraw()});return}
   PU.pick=PU.pick===n?null:n;PU.step=null;PU.addRepo=false;C.redraw()}}));
 const reload=()=>{o.refresh();C.refetch(100)};
 /* a computer of a member that joined with the team link: said at once, let in with one press */
 for(const w of ended?[]:p.waiting||[]){const cdL=D.code('rplet:'+w.machine);out.push(h('p',{cls:'say w9'},`${w.machine} is not in yet. It joined with the team link, so ${P.name} does not count it as ${w.person}\u2019s by itself.`));
  if(can)out.push(cdL?D.wcode(cdL.code,`${w.machine} would see the sessions of ${P.name} and could write to them.`,()=>D.hide('rplet:'+w.machine)):D.row(D.win(HUD.kit.btn('into',`Let ${w.machine} in`,()=>ask9('rplet:'+w.machine,API.projectLet(P.name,w.machine),()=>reload()).then(r=>{if(r.ok&&!r.confirm)reload()}),{key:'rplet:'+w.machine}),1)))}
 if(adding){const cd=D.code('rpadd:'+adding);out.push(h('p',{cls:'give'},'Add ',h('b',{},adding),` to ${P.name}.`),cd?D.wcode(cd.code,`${adding} would see the sessions of ${P.name} and could write to them.`,()=>{PU.adding=null;D.hide('rpadd:'+adding)}):D.say('Huddle opens its window','m'))}
 /* a person picked on the drawing: what they may do here, and what you can change */
 const pk=PU.pick;
 if(pk&&!ended&&!adding&&p.people.includes(pk)){const adm=p.admins.includes(pk),cdA=D.code('rpadm:'+pk),info=h('div',{cls:'pinfo'});out.push(info);
  info.append(h('p',{cls:'say'},pk===me?(own?`You own ${P.name}.`:adm?`You may change ${P.name}.`:`You see the sessions of ${P.name} and can write to them.`):pk===p.owner?`${pk} owns ${P.name}.`:adm?`${pk} may change the project.`:`${pk} sees and writes in ${P.name}.`,' ',
   null));
  const KT=HUD.kit,takeBack=can&&pk!==me&&pk!==p.owner&&adm&&!cdA?KT.act('less','Take that back',async()=>{const r=await D.ask('rpadm:'+pk,API.projectAdmin(P.name,pk,false));if(r.ok){PU.said={who:pk,t:`${pk} may no longer change ${P.name}.`};reload()}},{key:'rpadm0:'+pk}):null,
   letChange=can&&pk!==me&&pk!==p.owner&&!adm&&!cdA?KT.act('key','Let them change the project',async()=>{const r=await ask9('rpadm:'+pk,API.projectAdmin(P.name,pk,true),async()=>{await o.refresh();const q=o.proj(P.name);if(q&&q.admins.includes(pk))PU.said={who:pk,t:`${pk} may change ${P.name} now.`};C.redraw()});if(r.ok&&!r.confirm)reload()},{key:'rpadm1:'+pk}):null,
   takeOut=can&&pk!==me&&pk!==p.owner&&!adm?KT.act('out',`Take ${pk} out`,async()=>{const r=await D.ask('rprm:'+pk,API.projectRemove(P.name,pk));if(r.ok){PU.pick=null;PU.said={who:pk,t:`${pk} is out of ${P.name}.`};reload()}},{key:'rprm:'+pk}):null;
  /* and what they may do in the sessions of this project now, given by you or to you (Team > their name says it too) */
  {const gs=(ui.A?.grants||[]).filter(g=>g.state==='live'&&g.project===P.name&&(pk===me?g.grantee===me:(g.grantor===me&&g.grantee===pk)||(g.grantee===me&&g.grantor===pk)));
   if(gs.length)info.append(h('ul',{cls:'l9 rg-pk'},gs.map(g=>h('li',{},h('span',{},R.sentence(g,me))))));
   else if(pk!==me)info.append(D.say('No rights either way.','m'))}
  if(PU.said&&PU.said.who===pk)info.append(D.done(PU.said.t));
  if(cdA&&!adm)info.append(D.wcode(cdA.code,`${pk} could then add people, take out repositories and loosen the rules.`,()=>D.hide('rpadm:'+pk)));
  if(takeBack||letChange||takeOut)info.append(h('div',{cls:'row9 pk9a'},letChange,takeBack,takeOut))}
 else if(PU.said&&PU.said.who&&!p.people.includes(PU.said.who))out.push(D.done(PU.said.t));
 if(!ended&&!adding&&!(pk&&p.people.includes(pk))&&can&&outside.length&&!others.length)out.push(D.say(`Press a name to add them: they see and write in ${P.name}. ${HUD.passkey?.ready()?'Your passkey confirms it.':'Huddle\u2019s window asks first.'}`,'m'));
 /* repositories */
 const adds=can&&!PU.addRepo&&step()!=='repo'&&!D.code('rprepo');
 out.push(h('div',{cls:'rp9h'},h('h3',{cls:'h9'},'Repositories'),adds?HUD.kit.ib('plus','Add a repository',()=>{PU.addRepo=true;PU.pick=null;C.redraw();requestAnimationFrame(()=>C.$('#side .opts9 button,#side input.f9')?.focus())},{key:'rprepo+'}):null));
 const repoOut=PU.said&&PU.said.repo;
 out.push(h('ul',{cls:'repo9'},p.repos.map(r=>h('li',{},h('code',{},r),can?HUD.kit.ib('x',`Take ${r} out of ${P.name}`,()=>openLoosen({name:p.name},r,o),{key:'rpout:'+r,cls:'q'}):null))));
 if(repoOut)out.push(D.done(PU.said.t));
 if(step()==='repo'){const r=PU.repo,cd=D.code('rpout');
  if(!PU.lo)out.push(PU.loErr?D.say(PU.loErr,'m'):HUD.teamdraw.rows('Huddle reads what would stop counting',2));
  else{   out.push(h('div',{cls:'sure'},h('p',{},h('b',{},`Take ${r} out?`),' ',`Its sessions stop being shared in ${P.name}.`,' ',PU.lo.window?`The rules before an agent acts stop counting in it, so ${HUD.passkey?.ready()?'you confirm it with your passkey':'Huddle asks in its window'} first.`:'Nothing is deleted from anyone\u2019s computer.'),
    cd?D.wcode(cd.code,'The window names the rules that go.',()=>D.hide('rpout')):D.row(PU.lo.window?D.win(D.btn('Take it out',()=>outRepo(P,r,o))):D.btn('Take it out',()=>outRepo(P,r,o)),D.btn('Keep it',()=>{PU.step=null;C.redraw()},'k o'))))}}
 if(can){const cd=D.code('rprepo');
  if(cd)out.push(D.wcode(cd.code,`${PU.repoAdding} would show its sessions to everyone in ${P.name}.`,()=>D.hide('rprepo')));
  else if(PU.addRepo){const seen=(o.seen()||[]).filter(r=>!p.repos.includes(r)),add=r=>{PU.repoAdding=r;ask9('rprepo',API.projectRepo(P.name,r,true),()=>{PU.addRepo=false;reload()}).then(x=>{if(x.ok&&!x.confirm){PU.addRepo=false;reload()}C.redraw()})};
   if(seen.length)out.push(D.say('Seen on this computer:','m'),h('div',{cls:'opts9 big',role:'group','aria-label':'Repositories seen on this computer'},seen.map(r=>h('button',{cls:'mono',on:()=>add(r)},r))));
   out.push(D.field('sm mono m9t','Repository, as owner/name',{placeholder:seen.length?'or type owner/name':'owner/name',value:PU.typed,input:v=>{PU.typed=v},enter:()=>{const r=C.repoOf(PU.typed);if(r)add(r);else C.say('A repository is written owner/name, or as its address.')}}),D.row(HUD.kit.ib('x','Cancel',()=>{PU.addRepo=false;C.redraw()},{key:'rprepo-',cls:'q'})))}}
 out.push(h('h3',{cls:'h9'},'Before an agent acts'),ended?D.say('Nothing waits any more: changes and commands run without asking anyone.','m'):o.gate(p,can,ui.A));
 /* what of it reaches this computer's screen: this person's own choice, here only (notice.js) */
 if(!ended&&HUD.notice&&p.people.includes(me))out.push(...HUD.notice.section(P,{ended}));
 if(step()==='end'){const cd=D.code('rpend');
  if(!PU.lo)out.push(PU.loErr?D.say(PU.loErr,'m'):HUD.teamdraw.rows('Huddle reads what would stop counting',2));
  else{   out.push(h('div',{cls:'sure mt3'},h('p',{},h('b',{},`End ${P.name}?`),` ${others.length?`Its sessions stop being shared with ${C.list(others)}.`:'No one else is in it.'} `,PU.lo.window?`Its rules before an agent acts go with it, so ${HUD.passkey?.ready()?'you confirm it with your passkey':'Huddle asks in its window'} first. `:'',`Nothing is deleted from anyone\u2019s computer.`),
    cd?D.wcode(cd.code,'The window names the rules that go.',()=>D.hide('rpend')):D.row(PU.lo.window?D.win(D.btn(`End ${P.name}`,()=>endIt(P,o))):D.btn(`End ${P.name}`,()=>endIt(P,o)),D.btn('Keep it',()=>{PU.step=null;C.redraw();requestAnimationFrame(()=>[...document.querySelectorAll('#side button,#side9 button')].find(b=>b.textContent==='End this project')?.focus())},'k o'))))}}
 else if(ended)out.push(D.say('What happened in it stays in each person\u2019s history and record. To share again, make a new project.','m'));
 else if(can)out.push(h('div',{cls:'mt3'},HUD.kit.act('end','End this project',()=>openLoosen(P,null,o),{key:'rpend+'})));
 return out};
const step=()=>PU.step;
async function openLoosen(P,repo,o){PU.step=repo?'repo':'end';PU.repo=repo;PU.lo=null;PU.loErr=null;PU.pick=null;PU.addRepo=false;PU.said=null;C.redraw();
 try{PU.lo=await API.loosens(P.name,repo,!repo)}catch(e){PU.loErr=e.message}C.redraw();requestAnimationFrame(()=>{const q=C.$('#side .sure,#side9 .sure');q?.scrollIntoView({block:'nearest'});q?.querySelector('button')?.focus({preventScroll:true})})}
async function outRepo(P,r,o){const done=()=>{PU.step=null;PU.said={repo:r,t:`${r} is out of ${P.name}.${PU.lo&&PU.lo.window?' Its sessions run their tool calls without asking anyone.':''}`};PU.headNext=Date.now();o.refresh();C.refetch(100);C.redraw()};
 const x=await ask9('rpout',API.projectRepo(P.name,r,false),async s=>{await o.refresh();const q=o.proj(P.name);if(q&&!q.repos.includes(r))done();else{PU.step=null;C.redraw()}});if(x.ok&&!x.confirm)done()}
async function endIt(P,o){const snap=o.proj(P.name);const done=()=>{PU.step=null;PU.ended={...snap,name:P.name,at:Date.now()};PU.headNext=Date.now();o.refresh();C.refetch(100);C.redraw()};
 const x=await ask9('rpend',API.projectEnd(P.name),async s=>{await o.refresh();if(!o.proj(P.name)||s.state==='confirmed')done();else{PU.step=null;C.redraw()}});if(x.ok&&!x.confirm)done()}
/* the project's people as strands that bend into its bundle (design3 projDraw): names right-aligned at their strand,
   a computer not in yet under them as a grey hair to a ring, teammates outside as short stubs, one being added as a grey
   line towards the bundle with a ring at its start */
function projDraw(p,o){const{can,ended,outside,adding,Wd,pick}=o,me=C.me(),rowH=30,nw=Math.min(88,Math.max(...[...p.people,...outside,...(p.waiting||[]).map(w=>w.machine)].map(n=>(n===me?'You':n).length))*9+6),nx=nw+10,xb=Math.min(230,Wd-110);
 const ins=[me,...p.people.filter(n=>n!==me)],wait=ended?[]:(p.waiting||[]),rows=[...ins.map(n=>[n,'in']),.../* the one being added moves up under the people in it, and joins from there */(adding?[[adding,'adding']]:[]),...outside.filter(n=>n!==adding).map(n=>[n,'out'])];
 const Hh=rows.length*rowH+wait.length*rowH+10,/* as design3 bundle(): the project's bundle runs at the middle of all the rows, so a new project's one strand sweeps down to it */yb=12+Math.floor((rows.length-1)/2)*rowH/* on a row's line, as design3's lands on bob's: the bundle never floats between rows */,svg=sv('svg',{width:Wd,height:Hh,'aria-hidden':'true',class:'s9'});svg.style.overflow='visible';
 /* the names move when one is pressed: the one now under a pointer that has not moved is not lit by it (only the pressed one is in ink) */
 const box=h('div',{cls:'pd9'+(PU.still?' nh9':'')},svg);box.style.height=Hh+'px';box.style.setProperty('--nw',nw+'px');box.onmousemove=()=>{if(PU.still){PU.still=false;box.classList.remove('nh9')}};
 rows.forEach(([n,state],i)=>{const y=12+i*rowH,dy=yb+(Math.min(i,ins.length)-(ins.length-1)/2)*6,d=`M${nx} ${y}C${xb-70} ${y} ${xb-60} ${dy} ${xb} ${dy}H${ended?xb+30:Wd}`,col=D.col(n);
  if(state==='out')svg.append(D.fibre(`M${nx} ${y}H${nx+34}`,col,3,{op:.5}),/* a plus at its end: pressing adds them */sv('path',{d:`M${nx+46} ${y}h10M${nx+51} ${y-5}v10`,class:'pd9p'}));
  else if(state==='adding')svg.append(D.fibre(d,'var(--life)',1.5),D.ring(nx+6,y,col,{r:4.5}));
  else svg.append(D.halo(d,7,30),D.fibre(d,ended?'var(--dot)':col,3.5,{who:n}));
  const lab=n===me?'You':n,b=h('button',{cls:'pdn'+(state==='out'?' out':''),'aria-pressed':String(PU.pick===n),'aria-label':state==='in'?`${lab}, in ${p.name}`:`${lab}, not in ${p.name}. Add ${lab}`,'data-k':'pn:'+n,on:()=>pick(n)},state==='out'?h('span',{},lab):lab);b.style.top=y-11+'px';box.append(b)});
 wait.forEach((w,j)=>{const y=12+rows.length*rowH+j*rowH;svg.append(D.fibre(`M${nx} ${y}C${xb-90} ${y} ${xb-90} ${y} ${xb-40} ${y}`,'var(--life)',1.5),D.ring(xb-34,y,D.col(w.person),{r:4.5}));
  const t=h('span',{cls:'pdn w'},w.machine);t.style.top=y-11+'px';box.append(t)});
 if(ended)svg.append(sv('line',{x1:xb+32,x2:xb+32,y1:yb-24,y2:yb+24,class:'tm-cut'}));
 return box}

/* each screen keeps the focus across its redraws */
for(const X of[S,SR,SC,SK])X.draw=R.keepFocus(X.draw);
}
