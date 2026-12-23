'use strict';
/* What a day or a week came to (design/cover, "the loom"): GET /api/sum through api.js, drawn as lanes for the
   pieces of work and one strand per person through them. Reached from "Before today" on the project day, a person on
   Team, and Team's "Last week". Four parts: the model, the loom, the words around it, and the screen. */
/* What a day or a week came to: the model (moves into sum.js as it is). From what Huddle keeps (GET /api/sum), cut to
   a period and a scope, into what the loom needs:
   - lanes: the pieces of work. In one project a piece of work is the sessions that share a label; for all projects it
     is a project; for one person, each piece of work that person was in, in any project. Largest first.
   - in each lane, the people who worked in it, each with their sittings (beats no more than 30 minutes apart on one
     day, or the time they were in someone else's live session, and whether they drove);
   - people: each person's one path through the lanes, in time order, and their hours;
   - stitches: a file two people changed within the overlap minutes, with the time of each change;
   - asks: what was asked of whom, and how it was answered: questions between sessions and requests for approval are
     one kind of mark, a line from who asked to who answered;
   - files: the files changed most, with each change's time and who made it.
   Everything here is counted from what Huddle keeps; nothing is estimated. */
{
const C=HUD.core;
const DAY=86400000,STEP=300000,SIT=30*60000;
const M=t=>HUD.time.midnight(t);
const DOW=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'],DW=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const MON=['January','February','March','April','May','June','July','August','September','October','November','December'];
const W={};HUD.coverModel=W;

/* ---------- words for time ---------- */
W.dayLong=(t,now)=>{const t0=M(now);return t===t0?'today':t===t0-DAY?'yesterday':DOW[new Date(t).getDay()]};
W.dayFull=t=>`${DOW[new Date(t).getDay()]} ${new Date(t).getDate()} ${MON[new Date(t).getMonth()]}`;
W.dayShort=t=>`${DW[new Date(t).getDay()]} ${new Date(t).getDate()}`;
W.dow=t=>DOW[new Date(t).getDay()];
W.dw=t=>DW[new Date(t).getDay()];
W.mon=t=>MON[new Date(t).getMonth()];
/* a length of time: "40 minutes", "2 hours", "16 hours 20"; short: "40 min", "16 h 20" */
W.span=(ms,short)=>{const m=Math.max(1,Math.round(ms/600000)*10||Math.round(ms/60000));if(m<60)return short?`${m} min`:C.plural(m,'minute');const hh=Math.floor(m/60),r=m%60;return short?`${hh} h${r?' '+String(r).padStart(2,'0'):''}`:r?`${hh} ${hh===1?'hour':'hours'} ${r}`:C.plural(hh,'hour')};
/* a sentence starts with a capital, except where it starts with a person's name: names are written as they chose them */
W.cap=s=>{const w=String(s).split(/[\s\u2019',:.]/)[0];return HUD.draw.LOOK&&Object.hasOwn(HUD.draw.LOOK,w)&&w!==C.me()?s:s.charAt(0).toUpperCase()+s.slice(1)};
W.who=p=>p===C.me()?'you':p;W.Who=p=>p===C.me()?'You':p;W.whose=p=>p===C.me()?'your':`${p}\u2019s`;
W.base=f=>String(f).split('/').pop();
/* a file's name as short as it can be and still be told from the others beside it: "login.rs", or "routes/login.rs"
   and "tests/login.rs" when both are there */
W.apartName=(f,all)=>{const a=String(f).split('/');for(let k=1;k<a.length;k++){const n=a.slice(-k).join('/');if(!all.some(o=>o!==f&&(o===n||o.endsWith('/'+n))))return n}return String(f)};
W.dir=f=>{const a=String(f).split('/');return a.length>1?a.slice(0,-1).join('/')+'/':''};
/* how far apart two changes were, as a person says it */
/* two pieces of work called alike (drawn close, each by its file) are told apart by whose agent did it */
W.lnameBeside=(t,u)=>t.label===u.label&&t!==u&&t.named!=='agent'?`${W.whose(t.sessions[0].person)} ${C.agentName(t.sessions[0].agent)} session`:W.lname(t);
W.apart=m=>m<1?'in the same minute':m===1?'a minute apart':`${m} minutes apart`;
W.later=m=>m<1?'in the same minute':m===1?'a minute later':`${m} minutes later`;
W.count=n=>['no','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'][n]??String(n);
W.Count=n=>W.count(n).replace(/^./,c=>c.toUpperCase());

/* ---------- periods ---------- */
/* A day is local midnight to midnight. A week is Monday to Monday; the week that holds today runs to now. */
W.period=(kind,from,now)=>{if(kind==='day'){const a=M(from),b=M(a+DAY*1.5);return{kind,from:a,to:Math.min(b,now),end:b,days:[a],live:now<b}}
 let a=M(from);while(new Date(a).getDay()!==1)a=M(a-DAY/2);const days=[...Array(7)].map((_,i)=>M(a+i*DAY+DAY/2)),b=M(days[6]+DAY*1.5);
 return{kind,from:a,to:Math.min(b,now),end:b,days:days.filter(x=>x<now),all:days,live:now<b}};
/* when, said from now: today at 10:05, yesterday at 15:10, on Thursday at 11:00, on Monday 30 November at 9:00 */
W.when=(t,now)=>{const d=W.dayLong(M(t),now);return`${d==='today'||d==='yesterday'?d:Math.round((M(now)-M(t))/DAY)<7?'on '+W.dow(t):'on '+W.dayFull(t)} at ${C.hm(t)}`};
W.periodWords=(P,now)=>{const t0=M(now),wk=P.kind==='week';
 if(!wk){const n=W.dayLong(P.from,now),rel=n==='today'||n==='yesterday';return{subject:rel?W.cap(n):W.dow(P.from),name:rel?W.cap(n):W.dayFull(P.from),short:rel?n:`on ${W.dow(P.from)}`,date:W.dayFull(P.from)}}
 const thisW=P.from<=t0&&t0<P.end,lastW=P.end===W.period('week',t0,now).from;
 const a=new Date(P.from),b=new Date(P.end-DAY);const range=a.getMonth()===b.getMonth()?`${a.getDate()} to ${b.getDate()} ${MON[b.getMonth()]}`:`${a.getDate()} ${MON[a.getMonth()]} to ${b.getDate()} ${MON[b.getMonth()]}`;
 const nm=thisW?'This week':lastW?'Last week':`The week of ${a.getDate()} ${MON[a.getMonth()]}`;
 return{subject:nm,name:nm,short:thisW?'this week':lastW?'last week':`the week of ${a.getDate()} ${MON[a.getMonth()]}`,date:thisW?`${range}, so far`:range}};

/* ---------- the model ---------- */
/* A piece of work is the sessions that share a name. Sessions started without one (an agent opened by hand, its hooks
   telling Huddle, or one Huddle named only by its address) are one piece of work for each person and agent, called the
   same on every day and week: "Your Claude Code", "bob's Codex". Its second line says what it was asked, where this
   computer keeps that, else what it changed. */
W.lname=t=>t.named==='agent'?t.label.replace(/^Your /,'your '):t.label;
/* a piece of work as someone's: "bob's ledger-export", "your Claude Code" (an agent's lane already says whose) */
W.their=(p,t)=>!t?`${W.whose(p)} session`:t.named==='agent'?W.lname(t):`${W.whose(p)} ${t.label}`;
/* a session's own name, unless it is only the address Huddle gave it (api-claude, api-claude-2): that says nothing of
   the work */
W.auto=l=>/^[\w.-]*-(claude|codex|gemini)(-\d+)?$/.test(l);
W.named=s=>{const lab0=String(s.label||'').trim(),lab=W.auto(lab0)?'':lab0,txt=String(s.text||'').replace(/\s+/g,' ').trim();
 if(lab)return{lk:'l:'+lab,ln:lab,lt:txt,how:'label'};
 return{lk:`a:${s.person}:${s.agent||''}`,ln:`${s.person===C.me()?'Your':`${s.person}\u2019s`} ${C.agentName(s.agent)}`,lt:txt,how:'agent'}};

/* src: {sessions, overlaps, messages, asked, kept_from, keep_days, overlap_minutes, now, cut?}; scope: {kind:
   'project'|'all'|'person', project, person, projects: {name: d}} */
W.make=(src,scope,P,o={})=>{const now=src.now,me=C.me(),kept=src.kept_from;
 const inP=t=>t>=P.from&&t<P.to&&t>=kept;
 let pool=[];
 if(scope.kind==='all')for(const[pn,pd]of Object.entries(scope.projects))pool.push(...(pd.sessions||[]).map(s=>({...s,project:pn})));
 else if(scope.kind==='person')for(const[pn,pd]of Object.entries(scope.projects))pool.push(...(pd.sessions||[]).filter(s=>s.person===scope.person||(s.with||[]).some(w=>w.person===scope.person)).map(s=>({...s,project:pn})));
 else pool=(src.sessions||[]).map(s=>({...s,project:scope.project}));
 const sess=pool.map(s=>({...s,...W.named(s),next:s.next??(s.beats.find(([t])=>t>=P.to)||[])[0],before:s.first<Math.max(P.from,kept),beats:s.beats.filter(([t])=>inP(t)),
  with:(s.with||[]).map(w=>({...w,from:Math.max(w.from,P.from,kept),to:Math.min(w.to,P.to,src.cut||Infinity)})).filter(w=>w.to>w.from),changes:(s.changes||[]).filter(c=>inP(c[0])),
  stretches:(s.stretches||[]).filter(([a,b])=>inP(a)||inP(b)).map(([a,b])=>[Math.max(a,P.from,kept),Math.min(b,P.to)]),turns:Array.isArray(s.turns)?s.turns.filter(x=>inP(x.at)):null})).filter(s=>s.beats.length||s.with.length);
 /* the lanes */
 const key=s=>scope.kind==='all'?s.project:scope.kind==='person'?s.project+'/'+s.lk:s.lk;
 const T=new Map();
 for(const s of sess){const k=key(s);if(!T.has(k))T.set(k,{key:k,label:scope.kind==='all'?s.project:s.ln,project:s.project,text:scope.kind==='all'?'':s.lt,named:scope.kind==='all'?'label':s.how,sessions:[],by:new Map()});const t=T.get(k);t.sessions.push(s);s.lane=t;
  const who=p=>{if(!t.by.has(p))t.by.set(p,{person:p,beats:new Map(),guest:[],sits:[],ms:0});return t.by.get(p)};
  const L=who(s.person);for(const[b,n]of s.beats)L.beats.set(b,(L.beats.get(b)||0)+n);(L.str||(L.str=[])).push(...s.stretches);L.busy=(L.busy||0)+(s.busy_ms??0);L.told=L.told||s.busy_ms!=null;
  for(const w of s.with)who(w.person).guest.push({...w,host:s.person})}
 const lanes=[...T.values()].map(t=>{
  const people=[...t.by.values()];
  for(const L of people){
   const bs=[...L.beats].sort((a,b)=>a[0]-b[0]);let cur=null;
   /* sittings from the stretches Huddle logged (to the second) where it sent them, else from the five-minute beats */
   if(L.str&&L.str.length){for(const[a,b]of[...L.str].sort((x,y)=>x[0]-y[0])){const e=Math.max(b,a+60000);if(cur&&a-cur.to<=SIT&&M(a)===M(cur.from)){cur.to=Math.max(cur.to,e);cur.rto=Math.max(cur.rto,b)}else{cur={from:a,to:e,rfrom:a,rto:b,beats:[],person:L.person};L.sits.push(cur)}}
    for(const[b,n]of bs){const x=L.sits.find(q=>b>=q.from-STEP&&b<=q.to)||L.sits.reduce((u,q)=>Math.abs(q.from-b)<Math.abs(u.from-b)?q:u);x.beats.push([Math.max(x.from,Math.min(b,x.to-STEP)),n])}}
   else for(const[b,n]of bs){if(cur&&b-cur.to<=SIT&&M(b)===M(cur.from)){cur.to=b+STEP;cur.beats.push([b,n])}else{cur={from:b,to:b+STEP,beats:[[b,n]],person:L.person};L.sits.push(cur)}}
   for(const g of L.guest)L.sits.push({from:g.from,to:g.to,beats:[],guest:true,drove:g.drove,host:g.host,person:L.person});
   L.sits.sort((a,b)=>a.from-b.from);
   const mg=[];for(const x of[...L.sits].sort((a,b)=>a.from-b.from)){const l=mg.at(-1);if(l&&x.from<=l[1])l[1]=Math.max(l[1],x.to);else mg.push([x.from,x.to])}
   /* the time in words is what the sessions were busy, as Huddle logged it; the five-minute beats only draw it */
   L.ms=mg.reduce((n,[a,b])=>n+(b-a),0);if(L.told)L.ms=Math.min(L.ms,L.busy+L.sits.filter(x=>x.guest).reduce((n,x)=>n+(x.to-x.from),0));L.first=mg[0]?.[0];L.last=mg.at(-1)?.[1];L.host=bs.length>0;L.drove=L.sits.some(x=>x.guest&&x.drove);L.watched=L.sits.some(x=>x.guest&&!x.drove);
   /* a session still running (its agent has not said it ended) runs on to now: its last sitting meets the now line
      flat, as every live strand does. Its time in words stays what Huddle logged busy. */
   if(P.live&&t.sessions.some(s=>s.person===L.person&&s.ended===false&&s.last>=P.from)){const lx=L.sits.filter(x=>!x.guest).at(-1);if(lx&&lx.to<now){lx.to=now;lx.rto=now;lx.live=true}else if(lx)lx.live=true}}
  /* hosts first by their hours, each guest right under the host they joined */
  const hosts=people.filter(p=>p.host).sort((a,b)=>b.ms-a.ms),guests=people.filter(p=>!p.host);
  const order=[];for(const hh of hosts){order.push(hh);for(const g of guests.filter(g=>g.guest[0]?.host===hh.person))order.push(g)}for(const g of guests)if(!order.includes(g))order.push(g);
  order.forEach((p,i)=>p.slot=i);
  const mg=[];for(const x of people.flatMap(p=>p.sits).sort((a,b)=>a.from-b.from)){const l=mg.at(-1);if(l&&x.from<=l[1])l[1]=Math.max(l[1],x.to);else mg.push([x.from,x.to])}
  const first=mg[0][0],last=mg.at(-1)[1];
  const nx=t.sessions.map(s=>s.next).filter(Boolean),goesOn=P.live||!nx.length||src.cut?null:Math.min(...nx);
  const files=new Map();for(const s of t.sessions)for(const[,p,f]of s.changes)files.set(f,(files.get(f)||0)+1);
  /* what each turn was asked and answered and what it changed, where this computer keeps it: by whoever sent it */
  const turns=t.sessions.flatMap(s=>(s.turns||[]).map(x=>({...x,person:x.by&&x.source!=='own'?x.by:s.person,host:s.person,session:s.id}))).sort((a,b)=>a.at-b.at);
  const fl=[...files].sort((a,b)=>b[1]-a[1]).map(x=>x[0]);
  if(t.named==='agent'){const asks=[...new Set(t.sessions.sort((a,b)=>a.first-b.first).map(s=>s.lt).filter(Boolean))];
   t.text=asks.length?asks.map(x=>W.cap(x).replace(/([^.?!])$/,'$1.')).join(' '):fl.length?`Changed ${C.list(fl.slice(0,2).map(W.base).concat(fl.length>2?[`${W.count(fl.length-2)} more ${fl.length===3?'file':'files'}`]:[]))}.`:''}
  return{...t,people:order,first,last,goesOn,turns,kept:t.sessions.some(s=>s.turns),live:P.live&&last>now-40*60000,files:[...files].sort((a,b)=>b[1]-a[1]).map(x=>x[0]),
   ms:people.reduce((n,l)=>n+l.ms,0),span:mg.reduce((n,[a,b])=>n+(b-a),0),began:t.sessions.some(s=>s.before),cutOff:!!(src.cut&&t.sessions.some(s=>s.last>src.cut))}});
 lanes.sort((a,b)=>b.ms-a.ms||a.first-b.first);
 for(const t of lanes)for(const x of t.sessions)x.lane=t;
 /* people: one path each, through the lanes, in time order */
 const pm=new Map();for(const t of lanes)for(const L of t.people){const e=pm.get(L.person)||{person:L.person,ms:0,lanes:[],sits:[],iv:[]};
  e.lanes.push({t,ms:L.ms,drove:L.drove,watched:L.watched,host:L.host});for(const x of L.sits)e.sits.push({...x,lane:t,slot:L.slot});pm.set(L.person,e)}
 const people=[...pm.values()];
 for(const p of people){p.sits.sort((a,b)=>a.from-b.from);const mg=[];for(const x of p.sits){const l=mg.at(-1);if(l&&x.from<=l[1])l[1]=Math.max(l[1],x.to);else mg.push([x.from,x.to])}
  p.ms=Math.min(mg.reduce((n,[a,b])=>n+(b-a),0),p.lanes.reduce((n,l)=>n+l.ms,0));p.lanes.sort((a,b)=>b.ms-a.ms);p.last=p.sits.at(-1);p.days=new Set(p.sits.map(x=>M(x.from))).size}
 people.sort((a,b)=>b.ms-a.ms||a.person.localeCompare(b.person));
 /* stitches and asks, held to the lanes drawn */
 /* the lane a person's change, question or request was in: their session with that label (or that id), else the
    session of theirs in that project nearest in time, since sessions without a name share the empty label */
 const laneOf=(p,label,proj,at,id)=>{let best=null,bd=Infinity;for(const s of sess){if(s.person!==p||(proj&&s.project!==proj))continue;if(id&&s.id===id)return s.lane;if(label&&s.label&&s.label!==label)continue;
   const d=at==null?0:at<s.first?s.first-at:at>s.last?at-s.last:0;if(d<bd){bd=d;best=s}}return best&&bd<6*3600000?best.lane:null};
 const srcs=scope.kind==='project'?[[scope.project,src]]:Object.entries(scope.projects);
 const stitches=[],asks=[];
 const mine=x=>scope.kind!=='person'||x.includes(scope.person);
 for(const[pn,pd]of srcs){
  for(const s of pd.overlaps||[]){if(!inP(s.at))continue;const A=laneOf(s.a.person,s.a.label,pn,s.a.at??s.at),B=laneOf(s.b.person,s.b.label,pn,s.b.at??s.at);if(!A||!B||!mine([s.a.person,s.b.person]))continue;const a={...s.a,at:s.a.at??s.at},b={...s.b,at:s.b.at??s.at},[x,y]=a.at<=b.at?[a,b]:[b,a];stitches.push({...s,a:x,b:y,A:x===a?A:B,B:x===a?B:A,project:pn,mins:Math.round(Math.abs(y.at-x.at)/60000)})}
  for(const m of pd.messages||[]){if(!inP(m.at))continue;const A=laneOf(m.from.person,m.from.label,pn,m.at,m.from.session),B=laneOf(m.to.person,m.to.label,pn,m.at,m.to.session)||null;if(!A||!mine([m.from.person,m.to.person]))continue;
   const answered=!!m.answer&&m.answer.at<=now&&(!src.cut||m.answer.at<src.cut);
   asks.push({kind:'question',id:m.id,at:m.at,from:m.from.person,A,to:m.to.person,B,label:B?B.label:m.to.label||'session',toSession:m.to.session,fromSession:m.from.session,body:m.body,held:m.held,answer:answered?m.answer:null,
    end:answered?'dot':m.to.person===me?'wait':'ring',by:answered?m.answer.person:m.to.person,project:pn})}
  for(const r of pd.asked||[]){if(!inP(r.at))continue;const A=laneOf(r.person,r.where,pn,r.at);if(!A||!mine([r.person,r.by]))continue;
   asks.push({kind:'approval',id:r.id,at:r.at,from:r.person,A,to:r.by||null,B:null,summary:r.summary,tool:r.tool,note:r.note||null,answer:r.answer,
    end:r.answer==='allowed'||r.answer==='approved'?'dot':r.answer==='refused'?'cut':'ring',by:r.by||null,project:pn})}}
 asks.sort((a,b)=>a.at-b.at);stitches.sort((a,b)=>a.at-b.at);
 /* The order of the lanes: the largest first, then the order in which strands, stitches and asks travel least far
    between lanes, at a small price for each pair out of the order of their hours. */
 {const n=lanes.length,idx=new Map(lanes.map((t,i)=>[t,i])),links=[];
  for(const p of people)for(let i=0;i+1<p.sits.length;i++)if(p.sits[i].lane!==p.sits[i+1].lane)links.push([idx.get(p.sits[i].lane),idx.get(p.sits[i+1].lane),1]);
  for(const s of stitches)links.push([idx.get(s.A),idx.get(s.B),.7]);for(const a of asks)if(a.B)links.push([idx.get(a.A),idx.get(a.B),.5]);
  const cost=pos=>{let c=0;for(const[a,b,w]of links)c+=w*Math.abs(pos[a]-pos[b]);for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(pos[i]>pos[j])c+=.2;return c};
  if(n>2&&n<=8){let best=null,bc=1e9;const pos=Array(n),used=Array(n).fill(false);pos[0]=0;used[0]=true;
   const rec=k=>{if(k===n){const c=cost(pos);if(c<bc){bc=c;best=[...pos]}return}for(let slot=1;slot<n;slot++){if(used[slot])continue;used[slot]=true;pos[k]=slot;rec(k+1);used[slot]=false}};
   rec(1);const re=[];best.forEach((sl,i)=>re[sl]=lanes[i]);lanes.splice(0,n,...re)}}
 /* the files changed most */
 const fm=new Map();for(const t of lanes)for(const s of t.sessions)for(const[at,p,f]of s.changes){const e=fm.get(f)||{file:f,n:0,by:new Map(),at:[]};e.n++;e.by.set(p,(e.by.get(p)||0)+1);e.at.push([at,p]);fm.set(f,e)}
 const files=[...fm.values()].sort((a,b)=>b.n-a.n||a.file.localeCompare(b.file));
 const total=people.reduce((n,p)=>n+p.ms,0);
 const unknown=kept>P.from?{until:Math.min(kept,P.to),all:kept>=P.to}:null;
 /* An evening of two friends: a day of a few people, a few pieces of work and a few turns is drawn close, over the
    time in which something happened, with each turn's ask, its answer and its change at a size one reads. */
 const nTurns=lanes.reduce((n,t)=>n+t.sessions.reduce((k,s)=>k+(s.turns&&s.turns.length?s.turns.length:s.prompts||0),0),0);
 const close=P.kind==='day'&&lanes.length>0&&lanes.length<=3&&people.length<=4&&nTurns<=12;
 /* drawn close, the work whose asks this computer keeps leads: its words stand over it, clear of the threads between lanes */
 if(close)lanes.sort((a,b)=>(b.turns.length?1:0)-(a.turns.length?1:0));
 return{P,scope,now,lanes,people,stitches,asks,files,total,unknown,close,keep_days:src.keep_days,kept_from:kept,overlap_minutes:src.overlap_minutes,cut:src.cut||null,team:o.team||[]}};
}
/* What a day or a week came to: the loom (moves into sum.js). The pieces of work are lanes, named once at the left; each
   person is one strand that runs through the lanes in the order their work went, thick where their agents were busy, a
   hair where they were not, curving across to the next piece of work where they moved. People in one live session run
   side by side (the guest thin while watching, fuller while driving). A grey stitch joins two changes to one file; a
   line in the asker's colour goes from whoever asked to whoever was asked, and ends in how it was answered: a dot in the
   answerer's colour, a cut for a refusal, an open ring for no answer, a black bar where it waits for you. At the right
   every strand settles into its person, with their hours. Under the lanes, on the same clock, the files changed most. */
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,W=HUD.coverModel,{h,sv}=C;
const DAY=86400000,HOUR=3600000,M=t=>HUD.time.midnight(t);
const CV={};HUD.cover=CV;
/* a strand along a straight line: its width follows the work; round at both ends, flat where it meets now */
CV.ribbon=(pts,flatEnd)=>{const f=v=>v.toFixed(1),T=pts.map(p=>[p.x,p.y-p.w/2]),B=pts.map(p=>[p.x,p.y+p.w/2]).reverse(),e=pts.at(-1),s0=pts[0];
 return'M'+T.map(q=>f(q[0])+' '+f(q[1])).join('L')+(flatEnd?'L':`A${f(e.w/2)} ${f(e.w/2)} 0 0 1 `)+f(B[0][0])+' '+f(B[0][1])+'L'+B.map(q=>f(q[0])+' '+f(q[1])).join('L')+`A${f(s0.w/2)} ${f(s0.w/2)} 0 0 1 `+f(T[0][0])+' '+f(T[0][1])+'Z'};

/* the measures of the hand, with the cover's hair: 1.3 at every width (design/cover: "a 1.3px hair"; the Team's tiny
   hair of 1 is its own) */
CV.M=(size,k)=>({...D.M(size,k),hair:1.3});
/* ---------- measuring words before they are placed ---------- */
const cnv=document.createElement('canvas').getContext('2d');
const tw=(s,px,wt=400,fam='Host')=>{cnv.font=`${wt} ${px}px ${fam}`;return cnv.measureText(s).width};
/* lines of a text in a width, broken at spaces (and after hyphens, when a word does not fit whole) */
CV.tw=tw;
CV.wrap=(s,px,wd,wt=400)=>{const out=[];let cur='';for(const word of String(s).split(' ')){const tryw=cur?cur+' '+word:word;if(tw(tryw,px,wt)<=wd){cur=tryw;continue}
  if(cur)out.push(cur);cur='';let rest=word;while(tw(rest,px,wt)>wd&&rest.includes('-')){const parts=rest.split('-');let k=parts.length-1;while(k>0&&tw(parts.slice(0,k).join('-')+'-',px,wt)>wd)k--;if(k<=0)break;out.push(parts.slice(0,k).join('-')+'-');rest=parts.slice(k).join('-')}cur=rest}
 if(cur)out.push(cur);return out};

/* ---------- the clock ---------- */
/* A week: seven days side by side, each from the first to the last hour anyone worked that week (at least 08:00 to
   19:00), a gap for each night. A Saturday or Sunday nobody worked in is narrower. A day: its hours, at least six;
   today ends at now. */
CV.clock=(Md,x0,x1,o={})=>{const P=Md.P,wk=P.kind==='week',sits=Md.lanes.flatMap(t=>t.people.flatMap(p=>p.sits));
 const hr=t=>(t-M(t))/HOUR;
 if(!wk&&Md.close&&sits.length){/* drawn close: the time in which something happened, and now when it is near */
  let a=Math.min(...sits.map(x=>x.rfrom??x.from)),b=Math.max(...sits.map(x=>x.rto??x.to));for(const t of Md.lanes)for(const x of t.turns){a=Math.min(a,x.at);b=Math.max(b,x.end||x.at)}
  /* today runs to now, written in bold at the end of the axis, however long ago the last work was */
  let nowIn=false;if(P.live){b=Math.max(b,Md.now);nowIn=true}
  /* never shorter than an hour: twenty minutes of work is a bead on a clock of a few labels, not a row of minutes */
  const pad=Math.max(60000,.05*(b-a));let T0=a-pad,T1=nowIn?b:b+pad;const MIN=60*60000;if(T1-T0<MIN){if(nowIn)T0=T1-MIN;else{const m=(T0+T1)/2;T0=m-MIN/2;T1=m+MIN/2}}
  T0=Math.max(T0,P.from);T1=Math.min(T1,P.end);const X=t=>x0+(Math.max(T0,Math.min(T1,t))-T0)/(T1-T0)*(x1-x0);
  return{wk:false,close:true,X,T0,T1,cells:[{day:P.from,a:x0,b:x1}],gap:0,x0,x1,pxh:(x1-x0)/((T1-T0)/HOUR),h0:(T0-P.from)/HOUR,h1:(T1-P.from)/HOUR,nowX:nowIn?X(Md.now):null}}
 if(!wk){let a=sits.length?Math.floor(Math.min(...sits.map(x=>hr(x.from)))):9,b=sits.length?Math.ceil(Math.max(...sits.map(x=>hr(x.to)))):17;
  if(P.live)b=Math.max(hr(Md.now),a+1);else{a=Math.max(0,a-.5);b=Math.min(24,b+.5)}
  if(b-a<6){if(P.live)a=Math.max(0,b-6);else{const m=(a+b)/2;a=Math.max(0,m-3);b=Math.min(24,a+6)}}
  const T0=P.from+a*HOUR,T1=P.from+b*HOUR,X=t=>x0+(Math.max(T0,Math.min(T1,t))-T0)/(T1-T0)*(x1-x0);
  return{wk:false,X,T0,T1,cells:[{day:P.from,a:x0,b:x1}],gap:0,x0,x1,pxh:(x1-x0)/(b-a),h0:a,h1:b,nowX:P.live?X(Md.now):null}}
 let a=8,b=19;for(const x of sits){a=Math.min(a,Math.floor(hr(x.from)));b=Math.max(b,M(x.to-1)===M(x.from)?Math.ceil(hr(x.to)):24)}
 const days=P.days.length?P.days:P.all,gap=o.gap??20,busy=d=>sits.some(x=>M(x.from)===d);
 const wt=days.map(d=>{const g=new Date(d).getDay();return(g===0||g===6)&&!busy(d)?.42:1});
 const tot=wt.reduce((s,x)=>s+x,0),avail=x1-x0-gap*(days.length-1);let cx=x0;
 const cells=days.map((d,i)=>{const w=avail*wt[i]/tot,c={day:d,a:cx,b:cx+w};cx+=w+gap;return c});
 const X=t=>{const d=M(t);let i=cells.findIndex(c=>c.day===d);if(i<0)return t<cells[0].day?x0:x1;const c=cells[i],u=Math.max(0,Math.min(1,(hr(t)-a)/(b-a)));return c.a+u*(c.b-c.a)};
 return{wk:true,X,cells,gap,x0,x1,h0:a,h1:b,pxh:(cells[0].b-cells[0].a)/(b-a),nowX:P.live?X(Md.now):null}};

/* ---------- the shape of the screen at a width ---------- */
CV.size=Wd=>Wd>=1100?{mode:'wide',LW:300,LG:28,SW:64,PW:196}:Wd>=560?{mode:'mid',LW:146,LG:20,SW:40,PW:112}:{mode:'tiny',LW:86,LG:12,SW:20,PW:54};
const SIZES={wide:{week:[13,19],day:[17,24],nm:18,tk:14},mid:{week:[8.5,13.5],day:[12,18],nm:16,tk:14},tiny:{week:[6.5,10.5],day:[9,14],nm:16,tk:14}};

/* ---------- the loom ---------- */
/* o: {width, focus, open, room:{key,h}, fold, onLane, onDay, onPerson, onMark} */
CV.stage=(Md,o)=>{const Wd=o.width,S=CV.size(Wd),Z=SIZES[S.mode],wk=Md.P.kind==='week',me=C.me();
 /* a week of one piece of work is drawn at the day's measure: one lane at the week's would leave the page half empty */
 const few=wk&&Md.lanes.length===1,[MAXW,PITCH]=wk&&!few?Z.week:Z.day,HAIR=1.3;
 const LX=0,DX0=S.LW+S.LG,DX1=Wd-S.PW-S.SW,PX=Wd-S.PW;
 const c=CV.clock(Md,DX0,DX1,{gap:S.mode==='tiny'?8:S.mode==='mid'?12:20});
 /* lanes, folded where there are many */
 const maxL=S.mode==='wide'?9:8;let lanes=Md.lanes,folded=null;
 if(o.fold!==false&&lanes.length>maxL){const keep=lanes.slice(0,maxL-1),rest=lanes.slice(maxL-1);
  const by=new Map();for(const t of rest)for(const p of t.people){const e=by.get(p.person)||{person:p.person,sits:[],ms:0,host:true};e.sits.push(...p.sits);e.ms+=p.ms;by.set(p.person,e)}
  const ppl=[...by.values()].sort((a,b)=>b.ms-a.ms);ppl.forEach((p,i)=>p.slot=i);
  folded={key:'__fold',fold:true,label:`${W.Count(rest.length)} smaller pieces of work`,names:rest.map(t=>t.label),people:ppl,ms:rest.reduce((n,t)=>n+t.ms,0),first:Math.min(...rest.map(t=>t.first)),last:Math.max(...rest.map(t=>t.last)),sessions:rest.flatMap(t=>t.sessions),rest};
  lanes=[...keep,folded]}
 const laneOf=t=>lanes.includes(t)?t:folded;
 /* the words at the left of each lane, measured */
 const nmPx=Z.nm,tkPx=Z.tk,LW=S.LW;
 /* for a person, each lane says the project it ran in after its hours (they may work in any of them) */
 const multi=S.mode!=='tiny'&&Md.scope.kind==='person';
 const close=!!c.close;
 /* drawn close, the asks stand over the strand, so a lane's second line says where it ran and what it changed */
 const closeTask=t=>{const ms=[...new Set(t.sessions.map(x=>x.machine).filter(Boolean))],n=t.sessions.length;return`On ${C.list(ms)}${n>1?`, ${W.count(n)} sessions`:''}${t.files&&t.files.length?`, changed ${C.list(t.files.slice(0,2).map(W.base))}`:''}`};
 /* lines of words, cut at a word with an ellipsis when there are more */
 const upTo=(ls,mx)=>{if(ls.length<=mx)return ls;const k=ls.slice(0,mx);k[mx-1]=(k[mx-1].replace(/\s*\S*$/,'')||k[mx-1])+' \u2026';return k};
 const L=lanes.map(t=>{const name=upTo(CV.wrap(t.label,nmPx,LW,600),S.mode==='tiny'?4:3);t.cut=false;
  /* every lane says its hours beside its name, on a day as on a week */
  const hrs=W.span(t.ms,true)+(multi&&t.project?`, ${t.project}`:'');
  const hrsInline=S.mode==='wide'&&name.length===1&&tw(name[0]+'  '+hrs,nmPx,600)<=LW;
  const task=close&&S.mode!=='tiny'&&!t.fold?CV.wrap(closeTask(t),tkPx,LW-10).slice(0,2):S.mode==='wide'&&t.text?upTo(CV.wrap(t.text,tkPx,LW-10),3):[];t.cut=task.length&&CV.wrap(t.text||'',tkPx,LW-10).length>3;
  const nameH=name.length*(nmPx+6),hrsH=hrsInline||!hrs?0:20,taskH=task.length*20+(task.length?3:0);
  const slots=t.people.length,inner=11+(slots-1)*PITCH+MAXW/2+6;
  return{t,name,hrs,hrsInline,task,labelH:nameH+hrsH+taskH,h:Math.max(nameH+hrsH+taskH+10,inner)}});
 /* Drawn close: over each lane, what each turn was asked, by whom and when, and what it changed; under it, what came
    of it. Turns of one person a moment apart stand together. The groups keep their order in time, each as near its
    moment as the one before allows; when they do not fit side by side, the later ones go on a row further down, right
    of the earlier ones' lines, so that a fine line in the asker's colour runs from each group down to its moment on
    the strand without crossing another group's words. */
 const plain=s=>String(s||'').replace(/```[\s\S]*?```/g,' ').replace(/```[\s\S]*$/,' \u2026').replace(/\s*\[cut\]\s*$/,' \u2026').replace(/^\s*\|?[\s:|-]*-[\s:|-]*$/gm,' ').replace(/\|/g,' ').replace(/`([^`]*)`/g,'$1').replace(/\*\*|__/g,'').replace(/^\s*(#+|[-*]|\d+\.)\s+/gm,'').replace(/\s+/g,' ').trim();
 const RX0=S.mode==='tiny'?0:DX0,RX1=S.mode==='tiny'?Wd:DX1+S.SW-8,GG=S.mode==='tiny'?14:24,TNW=S.mode==='wide'?300:S.mode==='mid'?260:Wd,minW=S.mode==='tiny'?160:190;
 const AP=S.mode==='tiny'?16:17,AL=S.mode==='tiny'?22:24;
 /* threads between lanes pass through the lanes between their two ends: words keep clear of them */
 const across=[];if(close){const ix=t=>L.findIndex(q=>q.t===laneOf(t));for(const st of Md.stitches){const a=ix(st.A),b=ix(st.B);if(a!==b)across.push([Math.min(a,b),Math.max(a,b),Math.min(c.X(st.a.at),c.X(st.b.at))-12,Math.max(c.X(st.a.at),c.X(st.b.at))+12])}
  {const DXq=S.mode==='tiny'?24:56;for(const p of Md.people){const ss=[...p.sits].sort((a,b)=>a.from-b.from);for(let i=0;i+1<ss.length;i++){const a=ix(ss[i].lane),b=ix(ss[i+1].lane);if(a<0||b<0||a===b)continue;
   const xe=c.X(ss[i+1].rfrom??ss[i+1].from);across.push([Math.min(a,b),Math.max(a,b),Math.max(c.X(ss[i].rto??ss[i].to),xe-DXq)-12,xe+12])}}}
  for(const q of Md.asks)if(q.B&&q.B!==q.A){const a=ix(q.A),b=ix(q.B);if(a>=0&&b>=0&&a!==b)across.push([Math.min(a,b),Math.max(a,b),c.X(q.at)-12,c.X(q.at)+(wk?9:14)+12])}}
 if(close)for(const l of L){const ts=l.t.fold?[]:[...l.t.turns],gs=[],li=L.indexOf(l),bars=across.filter(([a,b])=>a<li&&li<=b);
  /* of a teammate's session this computer does not keep the asks of: when it changed what */
  const known=new Set(l.t.turns.map(u=>u.session));if(!l.t.fold)for(const s of l.t.sessions)if(!known.has(s.id))for(const[at,p,f]of s.changes)ts.push({at,person:p,session:s.id,files:[[f]],only:true});ts.sort((a,b)=>a.at-b.at);
  /* a person's asks group with their own, not broken by a teammate's change between them */
  ts.sort((a,b)=>a.person.localeCompare(b.person)||(a.only?1:0)-(b.only?1:0)||a.at-b.at);
  for(const u of ts){const g=gs.at(-1),x=c.X(u.at);if(g&&g.person===u.person&&!!g.only===!!u.only&&(u.only?S.mode==='tiny'||x-g.x<110:S.mode==='tiny'||x-g.x<Math.min(TNW,RX1-RX0)+GG)&&(u.only||g.ts.length<4))g.ts.push(u);else gs.push({person:u.person,x,ts:[u],only:!!u.only})}
  gs.sort((a,b)=>a.x-b.x);
  const knotX=Md.stitches.flatMap(st=>[laneOf(st.A)===l.t?c.X(st.a.at):null,laneOf(st.B)===l.t?c.X(st.b.at):null]).filter(v=>v!=null);
  const rows=[];
  /* a teammate's change takes only the room of its words; at the narrowest, asks take the whole width */
  const natural=g=>g.only?Math.max(tw(`${W.Who(g.person)} ${C.hm(g.ts[0].at)} to ${C.hm(g.ts.at(-1).at)}`,14),tw(`Changed ${C.list([...new Set(g.ts.map(u=>W.base(u.files[0][0])))].slice(0,3))}`,14))+8:Infinity;
  /* at the narrowest the words stand under the drawing, one group under another in time order, so no thread between
     lanes runs through them */
  if(S.mode==='tiny')for(const g of gs){g.lx=0;g.w=Math.min(Wd,natural(g));rows.push([g])}
  else{/* Each group of words stands over its first moment, joined to the strand by one straight tick: the moment is
     always under its words, so no leader bends, and nothing passes under a label's paper. A group goes on the first row
     (from the top) where its words touch no other words on that row, cover no tick of the rows above, and its own tick
     runs under no words of the rows below; else on a new row. A moment that is a shared file's knot has no tick of its
     own (the thread already leaves the strand there). */
   const placed=[];let rowsN=0;
   for(const g of gs){const want=Math.min(TNW,natural(g),RX1-RX0),ms=[...new Set(g.ts.map(u=>c.X(u.at)))].sort((u,v)=>u-v),free0=ms.filter(x=>!knotX.some(k=>Math.abs(k-x)<8));
    if(!free0.length&&g.only){g.skip=true;continue}
    const gx=(free0[0]??ms[0]),inBar=(lx,w)=>bars.some(([,,p,q])=>lx<q&&lx+w>p);
    const ok=(k,lx,w)=>{if(lx<RX0-.5||lx+w>RX1+.5||inBar(lx,w))return false;
     for(const q of placed){if(q.row===k&&lx<q.lx+q.w+GG&&lx+w+GG>q.lx)return false;
      if(q.row<k&&q.cand.some(t=>t>lx-8&&t<lx+w+8))return false;
      if(q.row>k&&gx>q.lx-8&&gx<q.lx+q.w+8)return false}return true};
    let at=null;
    for(let k=0;k<=rowsN&&!at;k++)for(const w of[want,Math.max(Math.min(minW,want),want*.75)]){for(const off of[6,18,w*.33,w*.5,w-8]){const lx=Math.max(RX0,Math.min(RX1-w,gx-off));if(gx<lx+2||gx>lx+w-2)continue;if(ok(k,lx,w)){at=[k,lx,w];break}}if(at)break}
    if(!at){g.skip=true;continue}
    [g.row,g.lx,g.w]=at;g.cand=g.only?[gx]:(free0.length?free0:[gx]).filter((x,i,A)=>x>=g.lx+2&&x<=g.lx+g.w-2&&(x===gx||A.every(y=>y>=x||x-y>=8)));g.x=gx;placed.push(g);rowsN=Math.max(rowsN,g.row+1)}
   /* ticks under words of a lower row that came after are left out: the first moment's tick never is */
   for(const g of placed)g.tx=g.cand.filter((x,i)=>x===g.x||!placed.some(q=>q.row>g.row&&x>q.lx-8&&x<q.lx+q.w+8));
   for(let k=0;k<rowsN;k++)rows.push(placed.filter(g=>g.row===k))}
  const cutAt=(ws,mx)=>{const k=ws.slice(0,mx);if(ws.length>mx)k[mx-1]=k[mx-1].replace(/\s*\S*$/,'')+' \u2026';return k};
  rows.forEach((row,k)=>{for(const g of row){g.row=k;const w=g.w,n=g.ts.length;
    if(g.only){const fs=[...new Set(g.ts.map(u=>W.base(u.files[0][0])))];g.lines=[{u:g.ts[0],lines:[],said:[],changed:`Changed ${C.list(fs.slice(0,3).concat(fs.length>3?[`${fs.length-3} more`]:[]))}`}]}
    else g.lines=g.ts.map((u,i)=>{const a=plain(u.prompt),rep=n>2&&i<n-1?'':plain(u.reply);
     const fs=(u.files||[]).map(f=>W.base(f[0])),more=(u.more_files||0)+Math.max(0,fs.length-3);
     return{u,lines:a?cutAt(CV.wrap(a,AP,w-2),n>2?3:4):[],said:rep?cutAt(CV.wrap(rep,15,w-2),n>1?1:2):[],changed:fs.length?`Changed ${C.list(fs.slice(0,3).concat(more?[`${more} more`]:[]))}`:''}});
    const nl=(t,px)=>CV.wrap(t,px,w-2).reduce((m,x)=>m+Math.max(1,Math.ceil(tw(x,px)/(w-2))),0),head=`${W.Who(g.person)} ${C.hm(g.ts[0].at)}${n>1&&C.hm(g.ts.at(-1).at)!==C.hm(g.ts[0].at)?` to ${C.hm(g.ts.at(-1).at)}`:''}`;
    g.h=nl(head,14)*20+g.lines.reduce((m,a)=>m+a.lines.length*AL+a.said.length*21+(a.said.length?3:0)+(a.changed?nl(a.changed,14)*20:0)+6,0)}});
  l.groups=gs.filter(g=>!g.skip);l.rowsH=rows.map(row=>Math.max(...row.map(g=>g.h)));l.above=S.mode==='tiny'||!l.rowsH.length?0:l.rowsH.reduce((n,x)=>n+x+14,0)+26}
 /* vertical places: the axis, then the lanes, with room made under an opened lane */
 const AX=S.mode==='tiny'?38:34,GAPL=S.mode==='wide'?26:20;let y=AX+14;
 const roomHere=o.room&&S.mode==='wide';
 for(const l of L){y+=l.above||0;l.y0=y;l.sy=k=>l.y0+11+k*PITCH;y+=l.h;if(roomHere&&o.room.key===l.t.key){l.roomY=Math.min(y+6,l.y0+l.labelH+16);y=Math.max(y,l.roomY+o.room.h)+12}y+=GAPL+(close?18:0)}
 let lanesEnd=y-GAPL,endRoomY=null,wordsY=null;
 if(close&&S.mode==='tiny'){const below=L.flatMap(l=>(l.groups||[]).map(g=>({l,g}))).sort((a,b)=>a.g.ts[0].at-b.g.ts[0].at);let gy=lanesEnd+30;for(const{g}of below){g.ty=gy;gy+=g.h+16}if(below.length){wordsY=[lanesEnd+14,gy];lanesEnd=gy-16}}
 if(o.room&&!roomHere){endRoomY=lanesEnd+30;lanesEnd=endRoomY+o.room.h}
 const slotY=(t,person)=>{const l=L.find(q=>q.t===laneOf(t)),p=l.t.people.find(q=>q.person===person);return l.sy(p?p.slot:0)};
 /* each person's stations, in time order */
 const paths=Md.people.map(p=>{let st=p.sits.map(x=>({...x,lane:laneOf(x.lane),y:slotY(x.lane,p.person),xa:c.X(close&&x.rfrom!=null?x.rfrom:x.from),xb:c.X(close&&x.rto!=null?x.rto:x.to)})).sort((a,b)=>a.from-b.from);
  /* across a week, sittings of one day in one lane closer than a bead's width are one bead: at an hour to eleven pixels
     a row of dots would only say the clock was fine */
  if(wk){const out=[];for(const x of st){const l=out.at(-1);if(l&&!l.guest&&!x.guest&&l.lane===x.lane&&l.y===x.y&&M(l.from)===M(x.from)&&x.xa-l.xb<MAXW*1.6){l.xb=Math.max(l.xb,x.xb);l.to=Math.max(l.to,x.to);l.beats=[...l.beats,...x.beats];l.live=l.live||x.live}else out.push({...x})}st=out}
  /* across a day, two sittings closer than two strand widths are one body with a neck between them: never two round
     ends facing each other across a crack */
  else{const out=[];for(const x of st){const l=out.at(-1);if(l&&!l.guest&&!x.guest&&l.lane===x.lane&&l.y===x.y&&x.xa-l.xb<MAXW*2){if(x.xa>l.xb)(l.gaps||(l.gaps=[])).push([l.xb,x.xa]);l.xb=Math.max(l.xb,x.xb);l.to=Math.max(l.to,x.to);l.rto=Math.max(l.rto??l.to,x.rto??x.to);l.beats=[...l.beats,...x.beats];l.live=l.live||x.live}else out.push({...x})}st=out}
  return{person:p.person,p,st}});
 /* where a person's strand is at a time: on a sitting, on the hair after it, or on the curve to the next */
 const DXC=wk?(S.mode==='tiny'?16:S.mode==='mid'?26:40):(S.mode==='tiny'?24:56);
 for(const pp of paths){const st=pp.st;pp.segs=[];
  for(let i=0;i<st.length;i++){const A=st[i],B=st[i+1];if(!B)break;
   const xe=B.xa,ya=A.y,yb=B.y;
   if(Math.abs(ya-yb)<.5){if(xe>A.xb+.5)pp.segs.push({k:'hair',x1:A.xb,x2:xe,y:ya});continue}
   let xs=Math.max(A.xb,xe-DXC);if(xs>xe-10)xs=xe-Math.min(DXC,Math.max(10,(xe-A.xa)*.8));
   if(xs>A.xb+.5)pp.segs.push({k:'hair',x1:A.xb,x2:xs,y:ya});
   pp.segs.push({k:'curve',x1:xs,y1:ya,x2:xe,y2:yb})}
  const last=st.at(-1);pp.endX=last.xb;pp.endY=last.y;
  pp.yAt=t=>{const x=c.X(t);for(const s of pp.segs)if(s.k==='curve'&&x>=s.x1&&x<=s.x2){const u=K.sst((x-s.x1)/(s.x2-s.x1));return s.y1+(s.y2-s.y1)*u}
   let y=st[0].y;for(const q of st){if(q.from<=t)y=q.y}return y}}
 const pathOf=p=>paths.find(x=>x.person===p);
 /* the people at the right: each row as near its strand's end as the rows above allow */
 const rowPitch=Md.people.length>9||S.mode!=='wide'?(S.mode==='tiny'?22:26):34;
 const rows=[...paths].sort((a,b)=>a.endY-b.endY||b.p.ms-a.p.ms);let ry=AX+14;
 for(const r of rows){r.ry=Math.max(ry,r.endY);ry=r.ry+rowPitch}
 const rowsEnd=ry;
 /* the files changed most, on the same clock */
 const nF=S.mode==='tiny'?3:S.mode==='mid'?4:5,files=Md.files.slice(0,nF),FP=S.mode==='tiny'?40:44;
 const FY=Math.max(lanesEnd,S.mode==='wide'?rowsEnd-10:lanesEnd)+(files.length?52:0),fileY=i=>FY+(S.mode==='tiny'?42:50)+i*FP;
 const H=files.length?fileY(files.length-1)+30:Math.max(lanesEnd,rowsEnd)+18;
 /* ---------- ink ---------- */
 const box=h('div',{cls:'cv-stage'+(o.focus?' cv-focus':'')});box.style.height=H+'px';
 const s=D.svg(Wd,H);s.classList.add('cv-ink');box.append(s);
 const g=(cls)=>{const e=sv('g',{class:cls||''});s.append(e);return e};
 /* a line of the clock runs from top to bottom, except through the words under the drawing */
 const vl=(f,x,y0,y1)=>wordsY?[f(x,y0,wordsY[0]),f(x,wordsY[1],y1)]:[f(x,y0,y1)];
 const gGrid=g('cv-grid'),gHair=g(),gStrand=g(),gMark=g(),gFile=g();
 /* the step of the clock's lines and labels: whole hours, or minutes when the day is drawn close */
 /* the prototype's rule: whole hours (1, 2, 3, 4 or 6) at least 46px apart (50 under 560); a day drawn close may step
    in minutes, but keeps to a few labels, as many as a day of hours has */
 const minGap=S.mode==='tiny'?50:46,hstep=c.close?([1,2,5,10,15,20,30,60,120,180,240,360].find(k=>c.pxh*k/60>=Math.max(minGap,(DX1-DX0)/(S.mode==='tiny'?3.5:5.5)))||360)/60:([1,2,3,4,6].find(k=>c.pxh*k>=minGap)||6),STP=HOUR*hstep,ticks=[];
 if(!c.wk)for(let t=Md.P.from+Math.ceil((c.T0-Md.P.from)/STP-1e-9)*STP;t<=c.T1+1;t+=STP)ticks.push(t);
 /* the days: a fine line for each night, and the period's edges */
 if(c.wk)c.cells.slice(1).forEach(cl=>gGrid.append(D.gap(cl.a-c.gap/2,AX,H-6)));
 else{for(const t of ticks){const x=c.X(t);if(x>DX0+2&&x<DX1-2&&!(c.nowX!=null&&(Math.abs(x-c.nowX)<50||C.hm(t)===C.hm(Md.now))))gGrid.append(...vl(D.gap,x,AX,H-6))}}
 if(c.nowX!=null)gGrid.append(...vl(D.now,c.nowX,AX-4,H-6));
 const keptX=Md.unknown&&!Md.unknown.all?c.X(Md.kept_from):null;if(keptX!=null)gGrid.append(sv('line',{x1:keptX,x2:keptX,y1:AX-4,y2:H-6,class:'cv-kept'}));
 const cutX=Md.cut?c.X(Md.cut):null;if(cutX!=null)gGrid.append(sv('line',{x1:cutX,x2:cutX,y1:AX-4,y2:H-6,class:'cv-kept'}));
 /* the strands */
 const occ=[];/* what labels must not touch */
 const Mh=CV.M(S.mode==='wide'?'wide':S.mode==='mid'?'narrow':'tiny',wk?1.25:1);
 /* A day's sitting is the cover prototype's body (design/cover loom.js): one strand whose width follows the work,
    smoothed by a gaussian, from FL (a sitting's weight between turns) up to MAXW where the work was densest; round at
    both ends, flat where it meets now. Two sittings joined into one body narrow to a neck between them, with soft
    shoulders. A week's sitting is a past day's pill (draw.js); a guest's a thin band beside the host's, fuller where
    they drove. */
 const FL=MAXW*.55,NW=Math.max(HAIR*1.8,FL*.4),SIGd=Math.max(8,Math.min(42,c.pxh*14/60));
 const dayBeats=(x,who)=>{if(close){const lt=laneOf(x.lane),tu=(lt.turns||[]).filter(u=>u.person===who&&u.at>=x.from-90000&&u.at<=x.to+60000).map(u=>[c.X(u.at),1]);if(tu.length)return tu;
   const ch=(lt.sessions||[]).flatMap(s=>s.changes.filter(([at,p])=>p===who&&at>=x.from-90000&&at<=x.to+60000).map(([at])=>[c.X(at),.8]));return ch.length?ch:[[(x.xa+x.xb)/2,.8]]}
  return x.beats.map(([b,n])=>[c.X(Math.min(x.to,b+150000)),n])};
 const valAt=(bs,px)=>{let v=0;for(const[b,n]of bs){const d=(px-b)/SIGd;if(d>-3&&d<3)v+=n*Math.exp(-d*d)}return v};
 let busiest=1;if(!wk)for(const pp of paths)for(const x of pp.st)if(!x.guest){x.bx=dayBeats(x,pp.person);for(const[b]of x.bx)busiest=Math.max(busiest,valAt(x.bx,b))}
 const floorAt=(x,px)=>{for(const[g0,g1]of x.gaps||[])if(px>g0&&px<g1){const t=Math.min(px-g0,g1-px)/((g1-g0)/2);return FL-(FL-NW)*K.sst(Math.min(1,t*1.4))}return FL};
 const bodyW=(x,px)=>floorAt(x,px)+(MAXW-FL)*Math.sqrt(Math.min(1,valAt(x.bx,px)/busiest));
 const ribbon=(x,col,who)=>{const xa=x.xa,xb=Math.max(x.xa+.5,x.xb),live=!!x.live&&c.nowX!=null&&Math.abs(xb-c.nowX)<2;let els,wmax;
  if(x.guest){wmax=x.drove?Mh.drive*.55:Mh.in;els=[D.band(xa,xb,x.y,who,{M:Mh,w:wmax})];x.ka=xa;x.kb=xb;x.kr=wmax/2}
  else if(wk){wmax=MAXW;
   /* the live day of a week meets now flat */
   if(live){const p=sv('path',{d:CV.ribbon([{x:xa,y:x.y,w:MAXW},{x:xb,y:x.y,w:MAXW}],true),style:`fill:${col}`});p.dataset.who=who;els=[p]}else els=D.pill(xa,xb,x.y,who,{M:Mh,h:MAXW});
   x.ka=xa;x.kb=Math.max(xb,xa+MAXW*.9);x.kr=live?0:MAXW/2}
  else{/* a sitting of a minute is still a bead: a short body, never a dot (a dot is where a message ended) */
   const L0=MAXW*1.3;let xa=x.xa,xb=Math.max(x.xa+.5,x.xb);if(xb-xa<L0&&!live){const m=(xa+xb)/2;xa=m-L0/2;xb=m+L0/2;x.xa=xa;x.xb=xb}
   const n=Math.max(2,Math.ceil((xb-xa)/1.6)),pts=[];for(let i=0;i<=n;i++){const px=xa+(xb-xa)*i/n;pts.push({x:px,y:x.y,w:bodyW(x,px)})}
   wmax=Math.max(...pts.map(q=>q.w));
   const p=sv('path',{d:CV.ribbon(pts,live),style:`fill:${col}`});p.dataset.who=who;els=[p];x.ka=xa;x.kb=xb;x.kr=Math.max(pts[0].w,live?0:pts.at(-1).w)/2;
   occ.push([xa-2,x.y-wmax/2-2,xb+2,x.y+wmax/2+2]);x.half=wmax/2;return els}
  occ.push([xa-2,x.y-wmax/2-2,xb+2,x.y+wmax/2+2]);x.half=wmax/2;return els};
 for(const pp of paths){const col=D.col(pp.person),who=pp.person;
  for(const sg of pp.segs){const d=sg.k==='hair'?`M${sg.x1} ${sg.y}H${sg.x2}`:D.curve(sg.x1,sg.y1,sg.x2,sg.y2,.5);
   gHair.append(D.hair(0,0,0,who,{d,M:Mh}));
   if(sg.k==='hair')occ.push([sg.x1,sg.y-3,sg.x2,sg.y+3]);else for(let u=0;u<=1;u+=.05){const x=sg.x1+(sg.x2-sg.x1)*u,yy=sg.y1+(sg.y2-sg.y1)*K.sst(u);occ.push([x-3,yy-3,x+3,yy+3])}}
  /* before the period: a grey hair from the edge, cut where what is known begins */
  const f=pp.st[0];if(f&&f.lane.began&&f.from-Md.P.from<DAY*1.2&&!f.guest){const x0=keptX??DX0;if(f.xa-x0>4){gHair.append(D.hair(x0,f.xa,f.y,null,{life:true,M:Mh}));gHair.append(D.cut(x0-2,f.y,{half:6}))}}
  /* after its last sitting, a hair to the end of the period, then into the person's row */
  const endX=c.nowX??DX1;if(endX>pp.endX+.5){const cx=cutX!=null&&cutX>pp.endX&&cutX<endX?cutX:endX;gHair.append(D.hair(pp.endX,cx,pp.endY,who,{M:Mh}));if(cx<endX){const q=D.hair(cx,endX,pp.endY,null,{life:true,M:Mh});q.dataset.who=who;gHair.append(q)}}
  occ.push([pp.endX,pp.endY-3,endX,pp.endY+3]);const d2=D.curve(endX,pp.endY,PX-10,pp.ry,.55);const st2=D.hair(0,0,0,who,{d:d2,M:Mh});st2.classList.add('cv-settle');gHair.append(st2);
  for(const x of pp.st)gStrand.append(...ribbon(x,col,who))}
 /* when the period was cut at the event limit: each strand that went on ends in a cut there */
 if(cutX!=null)for(const t of L)for(const p of t.t.people)if(p.sits.some(x=>x.to>=Md.cut-6e5)){const yy=t.sy(p.slot);gMark.append(D.cut(cutX+3,yy,{half:6}))}
 /* ---------- marks on the strands: shared files and asks ---------- */
 /* Each mark stands alone on its strand. Its knot sits on a sitting's body clear of the round ends, or on the hair
    between sittings, never closer than KG to the next knot: later knots are pushed along the strand, in time order.
    An ask's line runs from its knot up to how it ended; the ends keep their order in time, so lines run side by side
    and never across one another, nor across a shared file's line that leaves upward between them. Knots are drawn
    last, so no line covers one. Paper edges only where a line runs over paper or passes over another strand: never
    over the strand a line starts on (THEME 1: no bite in a swell or a round end). */
 const marks=[],KR=3.85,KG=10,EG=S.mode==='tiny'?24:16,gLine=g(),gEnd=g(),gKnot=g();
 const cubAt=(x0,y0,x1,y1,u)=>{const v=1-u;return[v*v*v*x0+3*v*v*u*x0+3*v*u*u*x1+u*u*u*x1,v*v*v*y0+3*v*u*(y0+y1)/2+u*u*u*y1]};
 const cubD=(x0,y0,x1,y1)=>Math.abs(x1-x0)<1?`M${x0} ${y0}V${y1}`:`M${x0} ${y0}C${x0} ${(y0+y1)/2} ${x1} ${(y0+y1)/2} ${x1} ${y1}`;
 /* the paper edge of a line, only where it is off the bodies of its two ends */
 const edgeD=(x0,y0,x1,y1,h0,h1)=>{const P=[];for(let k=0;k<=48;k++){const q=cubAt(x0,y0,x1,y1,k/48);if(Math.abs(q[1]-y0)>h0+1.5&&Math.abs(q[1]-y1)>h1+1.5)P.push(q)}return P.length>1?'M'+P.map(q=>`${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('L'):null};
 /* where marks may sit on a person's strand at a height: each sitting's body clear of its ends, the hairs between */
 const spots=(pp,y)=>{const iv=[];for(const q of pp.st)if(Math.abs(q.y-y)<.5&&q.ka!=null){const r=Math.max(q.kr,KR+1),L=q.ka+r,R=q.kb-r;iv.push(L<=R?[L,R,q]:[(q.ka+q.kb)/2,(q.ka+q.kb)/2,q])}
  for(const sg of pp.segs)if(sg.k==='hair'&&Math.abs(sg.y-y)<.5&&sg.x2-sg.x1>2*KR+4)iv.push([sg.x1+KR+2,sg.x2-KR-2,null]);
  if(Math.abs(pp.endY-y)<.5){const e=c.nowX??DX1;if(e-pp.endX>2*KR+4)iv.push([pp.endX+KR+2,e-KR-2,null])}return iv.sort((u,v)=>u[0]-v[0])};
 const bodyAt=(pp,y,x)=>pp.st.find(q=>Math.abs(q.y-y)<.5&&q.ka!=null&&x>=q.ka-1&&x<=q.kb+1);
 /* every knot, by strand */
 const knots=[];
 Md.stitches.forEach((st,i)=>{const pa=pathOf(st.a.person),pb=pathOf(st.b.person);if(!pa||!pb)return;const ya=slotY(st.A,st.a.person),yb=slotY(st.B,st.b.person);
  /* two ends at nearly one height (two people in one lane) are not joined by a line lying along a strand: a bracket
     under them says it, as in What changed most */
  const dy=Math.abs(ya-yb),dx=Math.abs(c.X(st.a.at)-c.X(st.b.at)),near=dy<14||dy<60&&dx>2.5*dy;
  const it={st,i,near,k:[]};for(const[pp,y,at,o]of[[pa,ya,st.a.at,yb],[pb,yb,st.b.at,ya]]){const k={kind:'stitch',it,pp,y,t:at,x0:c.X(at),up:!near&&o<y};it.k.push(k);knots.push(k)}});
 Md.asks.forEach((a,i)=>{const pa=pathOf(a.from);if(!pa)return;const target=a.kind==='approval'?null:pathOf(a.to);const y0=pa.yAt(a.at);
  const far=target&&target!==pa,yT=far?target.yAt(a.at):null;knots.push({kind:'ask',a,i,pp:pa,y:y0,t:a.at,x0:c.X(a.at),far,target,yT,up:far?yT<y0:true})});
 const byStrand=new Map();for(const k of knots){const id=k.pp.person+'@'+Math.round(k.y*2);if(!byStrand.has(id))byStrand.set(id,[]);byStrand.get(id).push(k)}
 /* a moment at or just past a body's end belongs to that body (hooks come a little before or after a session's
    edges): it is drawn on the body; a run of knots too long for its body moves back along it before any leaves it */
 const SNAP=24;
 for(const list of byStrand.values()){const pp=list[0].pp,y=list[0].y,iv=spots(pp,y),bodies=iv.filter(v=>v[2]);list.sort((u,v)=>u.t-v.t||(u.kind==='ask'?0:1)-(v.kind==='ask'?0:1));
  for(const k of list){k.home=bodies.find(v=>k.x0>=v[0]&&k.x0<=v[1])||bodies.filter(v=>k.x0<v[0]?v[0]-k.x0<=SNAP:k.x0-v[1]<=SNAP).sort((u,v)=>Math.abs((u[0]+u[1])/2-k.x0)-Math.abs((v[0]+v[1])/2-k.x0))[0]||null;k.w0=k.home?Math.max(k.home[0],Math.min(k.home[1],k.x0)):k.x0}
  const run=()=>{let prev=-1e9,lastEnd=-1e9;
   for(const k of list){let want=Math.max(k.w0,prev+KG);/* a line leaving upward stands right of every ask end before it */if(k.up&&(k.kind==='stitch'||k.far))want=Math.max(want,lastEnd+12);
    let x=want;if(iv.length&&!iv.some(v=>want>=v[0]&&want<=v[1])){const after=iv.find(v=>v[0]>want);x=after?after[0]:want}
    k.x=x;prev=x;const q=bodyAt(pp,y,x);k.half=q?q.half:1;
    if(k.kind==='ask'){k.xe=k.far?x+(wk?9:14):Math.max(x+(wk?5:8),lastEnd+EG);if(!k.far||k.up)lastEnd=Math.max(lastEnd,k.xe)}}};
  run();for(let n=0;n<3;n++){let moved=false;for(const v of bodies){const ks=list.filter(k=>k.home===v);if(!ks.length)continue;const over=Math.max(...ks.map(k=>k.x))-v[1],room=Math.min(...ks.map(k=>k.x))-v[0];
    if(over>.5&&room>.5){const d=Math.min(over,room);for(const k of ks)k.w0=Math.max(v[0],k.w0-d);moved=true}}if(!moved)break;run()}}
 /* shared files: a grey line between the two knots, or over two ends at one height, a bracket */
 const stitchIts=[...new Map(knots.filter(k=>k.kind==='stitch').map(k=>[k.it.i,k.it])).values()].sort((u,v)=>u.i-v.i);
 for(const it of stitchIts){const{st,i}=it,[A,B]=it.k,on=o.open&&o.open.kind==='stitch'&&o.open.i===i;
  const att={'data-who':`${st.a.person} ${st.b.person}`,'data-mk':'stitch'+i},gm=sv('g',att);gLine.append(gm);
  if(it.near){const bot=Math.max(A.y+A.half,B.y+B.half)+7,[P,Q]=A.x<=B.x?[A,B]:[B,A];let l=P.x,r=Q.x;if(r-l<10){const m=(l+r)/2;l=m-5;r=m+5}
   /* each leg reaches up towards its own knot, unless another strand of the two runs under it there */
   const leg=(k,o,x)=>k.y>=o.y||!bodyAt(o.pp,o.y,x)?k.y+k.half+3:bot-4;
   gm.append(sv('path',{d:`M${l} ${leg(P,Q,l)}V${bot}H${r}V${leg(Q,P,r)}`,class:'cv-stitch'+(on?' on':'')}));occ.push([l-4,bot-8,r+4,bot+4]);
   marks.push({kind:'stitch',i,x:(l+r)/2,y:bot,y1:Math.min(A.y,B.y),y2:bot+48,it:st})}
  else{const d=cubD(A.x,A.y,B.x,B.y),e=edgeD(A.x,A.y,B.x,B.y,A.half,B.half);if(e)gm.append(D.halo(e,6));gm.append(sv('path',{d,class:'cv-stitch'+(on?' on':'')}));
   for(let u=0;u<=1.0001;u+=.025){const[x,yy]=cubAt(A.x,A.y,B.x,B.y,u);occ.push([x-4,yy-4,x+4,yy+4])}
   marks.push({kind:'stitch',i,x:(A.x+B.x)/2,y:(A.y+B.y)/2,y1:Math.min(A.y,B.y),y2:Math.max(A.y,B.y),it:st})}
  const gk=sv('g',att);gKnot.append(gk);for(const k of it.k)gk.append(sv('circle',{cx:k.x,cy:k.y,r:3.1,class:'tm-knot'}))}
 /* asks: a line in the asker's colour from where they asked to whoever was asked, and how it ended */
 for(const k of knots.filter(k=>k.kind==='ask').sort((u,v)=>u.i-v.i)){const a=k.a,i=k.i,x=k.x,y0=k.y,col=D.col(a.from),on=o.open&&o.open.kind==='ask'&&o.open.i===i;
  const att={'data-who':`${a.from} ${a.to||a.by||''}`.trim(),'data-mk':'ask'+i},gl=sv('g',att),ge=sv('g',att),gk=sv('g',att);gLine.append(gl);gEnd.append(ge);gKnot.append(gk);
  const xe=k.xe,yT=k.yT,ye=k.far?yT+(yT<y0?-(MAXW/2+9):MAXW/2+9):y0-(MAXW/2+13),up=ye<y0;
  const d=cubD(x,y0,xe,ye),e=edgeD(x,y0,xe,ye,k.half,0);
  /* the message thread's ink (draw.js .tm-msg), edged with paper off its strand */
  if(e)gl.append(sv('path',{d:e,class:'tm-halo'}));{const q=sv('path',{d,class:'tm-msg cv-ask'+(on?' on':''),style:`stroke:${col}`});q.dataset.who=a.from;gl.append(q)}
  gk.append(sv('circle',{cx:x,cy:y0,r:2.6,style:`fill:${col};stroke:var(--bg);stroke-width:1.5`}));
  if(yT!=null)gk.append(sv('circle',{cx:xe,cy:yT,r:2.4,style:`fill:${col};stroke:var(--bg);stroke-width:1.5`}));
  if(a.end==='dot')ge.append(sv('circle',{cx:xe,cy:ye,r:5,style:`fill:${D.col(a.kind==='question'?a.answer.person:a.by)};stroke:var(--bg);stroke-width:2`}));
  else if(a.end==='wait')ge.append(sv('rect',{x:xe-3,y:ye-9,width:6,height:18,rx:1.5,class:'cv-wait'}));
  else if(a.end==='cut')ge.append(sv('path',{d:`M${xe-6} ${ye+(up?-1:1)}H${xe+6}`,class:'cv-no'}));
  else ge.append(D.ring(xe,ye+(k.target?0:-1),k.target?D.col(a.to):'var(--mid)',4.6));
  if(a.kind==='approval'&&a.end==='cut')ge.lastChild.setAttribute('class','cv-no');
  for(let u=0;u<=1.0001;u+=.025){const[xx,yy]=cubAt(x,y0,xe,ye,u);occ.push([xx-4,yy-4,xx+4,yy+4])}
  marks.push({kind:'ask',i,x:xe,y:ye,y1:Math.min(y0,ye),y2:Math.max(y0,ye),it:a})}
 /* ---------- words ---------- */
 /* the axis: the days (each opens its day) or the hours */
 const ax=h('div',{cls:'cv-axis'});box.append(ax);
 if(c.wk)c.cells.forEach((cl,i)=>{const d=cl.day,wdth=cl.b-cl.a+c.gap,g=new Date(d).getDay(),we=g===0||g===6;
  const full=W.dayShort(d),t=c.cells.every(q=>tw(W.dayShort(q.day),14)+6<=q.b-q.a+c.gap)?full:c.cells.every(q=>tw(W.dw(q.day),14)+6<=q.b-q.a+c.gap)?W.dw(d):W.dw(d).charAt(0);
  const nk=Md.unknown&&d+DAY<=Md.kept_from;
  const b=h('button',{cls:'cv-day'+(nk?' nk':''),'aria-label':nk?`${W.dayFull(d)}: not kept on this computer`:`Open ${W.dayFull(d)}`,on:nk?null:()=>o.onDay&&o.onDay(d),disabled:nk?'':null},t,nk&&S.mode==='wide'?h('small',{},'Not kept'):null);
  D.at(b,cl.a,0,{w:Math.max(24,wdth-4)});ax.append(b)});
 else{let pe=-1e9;for(const t of ticks){const x=c.X(t);if(c.nowX!=null&&(Math.abs(x-c.nowX)<50||C.hm(t)===C.hm(Md.now)))continue;if(x<DX0-1)continue;const a0=x<DX0+20?x:x-21;if(a0<pe+10)continue;pe=a0+42;const e=h('span',{cls:'tm-t'+(x<DX0+20?' st':'')},C.hm(t));D.at(e,x,8);ax.append(e)}
  if(c.nowX!=null){const e=h('span',{cls:'tm-t now'},C.hm(Md.now));D.at(e,c.nowX,8);ax.append(e)}}
 const side=(x,txt)=>{const w=tw(txt,14,500)+4,e=h('span',{cls:'cv-kl'},txt);D.at(e,x+8+w>PX-6?x-8-w:x+8,AX-2);box.append(e)};
 if(keptX!=null)side(keptX,S.mode==='tiny'?'Kept from here':`Kept from ${W.dw(Md.kept_from)} ${C.hm(Md.kept_from)}`);
 if(cutX!=null)side(cutX,S.mode==='tiny'?`Not read after ${C.hm(Md.cut)}`.replace('Not read after','Cut at'):`Not read after ${C.hm(Md.cut)}`);
 /* the lanes' names: each opens what the lane holds */
 for(const l of L){const t=l.t,ex=o.room&&o.room.key===t.key&&o.room.lane;
  const say=t.fold?`${t.label}: ${C.list(t.names.slice(0,3))}${t.names.length>3?` and ${t.names.length-3} more`:''}, ${W.span(t.ms)}. Show them`:`${t.label}${t.text?', '+t.text.replace(/[.\s]+$/,''):''}. ${W.span(t.ms)}, by ${C.list(t.people.map(p=>W.who(p.person)))}. ${wk?'Show its sessions':'Open the session'}`;
  const b=h('button',{cls:'cv-ln'+(t.fold?' fold':'')+(S.mode!=='wide'?' sm':''),'data-key':t.key,'aria-label':say,'aria-expanded':wk||t.fold?String(!!ex):null,on:()=>t.fold?o.onFold&&o.onFold():o.onLane&&o.onLane(t)},
   h('span',{cls:'l1'+(l.hrsInline?'':' bl')},h('b',{},l.name.map((n,i)=>[i?h('br'):null,n])),l.hrs?h('span',{cls:'lh'},l.hrs):null),l.task.length?h('span',{cls:'tk'},l.task.join(' ')):null);
  D.at(b,LX,l.y0-2,{w:S.LW});box.append(b)}
 /* drawn close: each group of turns over its moment, its line down to the strand, and what came of it under the strand */
 for(const l of L)if(l.groups){const top0=l.y0-l.above;
  for(const g of l.groups){const ty=g.ty??top0+l.rowsH.slice(0,g.row).reduce((n,x)=>n+x+14,0),slot=(l.t.people.find(p=>p.person===g.person)||{slot:0}).slot,sy0=l.sy(slot),u0=g.ts[0],u1=g.ts.at(-1);
   const by=g.person,ses=l.t.sessions.find(x=>x.id===u0.session),ag=ses?C.agentName(ses.agent):'the agent';
   const say=g.only?`${W.Who(by)}\u2019s ${ag}, ${C.hm(u0.at)}: ${g.lines[0].changed}. Open the session`:`${W.Who(by)} asked ${ag} at ${C.hm(u0.at)}: ${g.ts.map(u=>plain(u.prompt).replace(/[.\s]+$/,'')).join('. Then: ')}. Open the session`;
   const e=h('button',{cls:'cv-tn','data-who':by,'aria-label':say,on:()=>{C.say('Opening the session.');HUD.nav.session(u0.session)}},
    h('span',{cls:'cv-tw'},h('b',{},W.Who(by)),` ${C.hm(u0.at)}${g.ts.length>1&&C.hm(u1.at)!==C.hm(u0.at)?` to ${C.hm(u1.at)}`:''}`),
    ...g.lines.flatMap(a=>[a.lines.length?h('span',{cls:'cv-ta'},a.lines.join(' ')):null,a.said.length?h('span',{cls:'cv-tr'},a.said.join(' ')):null,a.changed?h('span',{cls:'cv-tc'},a.changed):null]));
   /* each group's moments: one straight tick from the words down to the top of the strand's body there (at the
      narrowest the words stand under the drawing and the strand's own bells mark the moments) */
   const by0=ty+g.h+4,pp=pathOf(by);
   D.at(e,g.lx,ty,{w:g.w});box.append(e);/* other words keep a line's room from these, so the two never read as one */occ.push([g.lx-10,ty-14,g.lx+g.w+10,ty+g.h+14]);
   if(S.mode==='tiny')continue;
   for(const x of g.tx||[]){const q=pp&&pp.st.find(z=>!z.guest&&Math.abs(z.y-sy0)<.5&&x>=z.xa-1&&x<=z.xb+1),hw=q&&q.bx?bodyW(q,Math.max(q.xa,Math.min(q.xb,x)))/2:HAIR/2;
    const t=D.hair(0,0,0,by,{d:`M${x.toFixed(1)} ${by0}V${(sy0-hw-.5).toFixed(1)}`,M:Mh});t.classList.add('cv-ld');gHair.append(t)}}}
 /* the people: each strand ends in its person */
 for(const r of rows){const p=r.p,sole=Md.people.length===1;
  const b=h('button',{cls:'cv-pp'+(S.mode!=='wide'?' sm':'')+(o.focus===p.person?' on':''),'aria-pressed':String(o.focus===p.person),'aria-label':`${W.Who(p.person)}: ${W.span(p.ms)}, in ${C.list(p.lanes.map(x=>W.lname(x.t)))}. ${o.focus===p.person?'Show everyone':'Follow '+W.who(p.person)}`,on:()=>o.onPerson&&o.onPerson(p.person)},
   h('b',{},W.Who(p.person)),S.mode==='tiny'?null:h('span',{},W.span(p.ms,true)));
  b.dataset.who=p.person;D.at(b,PX,r.ry-(S.mode==='wide'&&Md.people.length<=9?14:12),{w:S.PW});box.append(b)}
 /* stitch names: the file, once, beside its line where nothing is */
 const T=S.mode==='tiny'?44:24;for(const m of marks)occ.push([m.x-T/2,m.y-T/2,m.x+T/2,m.y+T/2]);
 const named=new Set(),labs=[];
 const free=(r)=>!occ.some(q=>r[0]<q[2]&&r[2]>q[0]&&r[1]<q[3]&&r[3]>q[1])&&!labs.some(q=>r[0]<q[2]+6&&r[2]+6>q[0]&&r[1]<q[3]&&r[3]>q[1])&&r[2]<DX1+S.SW-4&&r[0]>DX0-4;
 for(const m of marks.filter(m=>m.kind==='stitch')){const st=m.it,f=W.base(st.file);if(named.has(st.file)||S.mode==='tiny')continue;
  const w1=tw(f,13.5,400,'Spline')+2,w2=tw(W.apart(st.mins),14),wd=Math.max(w1,w2),hh=38;
  const dx=T/2+5,tries=[];for(let yy=m.y-hh/2;yy>m.y1-hh;yy-=6)tries.push([m.x+dx,yy],[m.x-dx-wd,yy]);for(let yy=m.y-hh/2;yy<m.y2;yy+=6)tries.push([m.x+dx,yy],[m.x-dx-wd,yy]);
  const at=tries.find(([x,yy])=>free([x,yy,x+wd,yy+hh]));if(!at)continue;named.add(st.file);labs.push([at[0],at[1],at[0]+wd,at[1]+hh]);
  const e=h('span',{cls:'cv-sn'+(at[0]<m.x?' l':''),'data-who':`${st.a.person} ${st.b.person}`,'data-mk':'stitch'+m.i},h('code',{cls:'mono'},f),h('span',{},W.apart(st.mins)));D.at(e,at[0],at[1],{w:wd+4});box.append(e)}
 /* every mark can be pressed: a target on its end */
 for(const m of marks){const it=m.it;let say;
  if(m.kind==='stitch')say=`${it.file}: changed by ${W.who(it.a.person)} in ${W.lnameBeside(it.A,it.B)} ${wk?'on '+W.dow(it.a.at)+' ':''}at ${C.hm(it.a.at)}, and by ${W.who(it.b.person)} in ${W.lnameBeside(it.B,it.A)} at ${C.hm(it.b.at)}, ${W.later(it.mins)}. Show both`;
  else if(it.kind==='question')say=`${W.cap(W.their(it.from,it.A))} asked ${it.B?W.their(it.to,it.B):(it.to===me?'your ':W.whose(it.to)+' ')+it.label}, ${wk?W.dw(it.at)+' ':'at '}${C.hm(it.at)}: ${it.answer?'answered':it.end==='wait'?'it waits for you':'no answer'}. Show it`;
  else say=`${W.cap(it.A?W.their(it.from,it.A):W.whose(it.from)+' agent')} asked to run ${it.summary}, ${W.dw(it.at)} ${C.hm(it.at)}: ${it.end==='dot'?'yes, from '+W.who(it.by):it.end==='cut'?'refused by '+W.who(it.by):'nobody answered'}. Show it`;
  const on=o.open&&o.open.kind===m.kind&&o.open.i===m.i;
  const b=h('button',{cls:'cv-hit','aria-label':say,'aria-expanded':String(!!on),'data-mk':m.kind+m.i,on:()=>o.onMark&&o.onMark(m.kind,m.i)});
  /* targets of marks side by side share the room between them, so each end is pressed where it stands */
  const nb=marks.filter(q=>q!==m&&Math.abs(q.y-m.y)<T);const l=Math.max(m.x-T/2,...nb.filter(q=>q.x<=m.x&&q.x!==m.x||q.x===m.x&&marks.indexOf(q)<marks.indexOf(m)).map(q=>(q.x+m.x)/2)),r=Math.min(m.x+T/2,...nb.filter(q=>q.x>m.x).map(q=>(q.x+m.x)/2));
  D.at(b,l,m.y-T/2,{w:Math.max(8,r-l)});b.style.height=T+'px';b.style.setProperty('--cx',`${(m.x-l).toFixed(1)}px`);box.append(b)}
 /* the files changed most */
 if(files.length){const hd=h('h3',{cls:'cv-fh'},Md.files.length>1?'What changed most':'What changed',h('span',{},S.mode==='tiny'||Md.files.length<2?'':`, of ${C.plural(Md.files.length,'file')}`));D.at(hd,0,FY,{w:S.LW+S.LG+200});box.append(hd);
  const stAt=new Set(Md.stitches.flatMap(st=>[st.a.at,st.b.at]));
  files.forEach((f,i)=>{const yy=fileY(i);gFile.append(sv('line',{x1:DX0,x2:DX1,y1:yy,y2:yy,class:'cv-frow'}));
   const ticks=[...f.at].sort((a,b)=>a[0]-b[0]);for(const[t,p]of ticks){const x=c.X(t);gFile.append(D.hair(0,0,0,p,{d:`M${x.toFixed(1)} ${yy-7}V${yy+7}`,w:2.2}))}
   for(const st of Md.stitches)if(st.file===f.file){const m0=(c.X(st.a.at)+c.X(st.b.at))/2,hw=Math.max(5,Math.abs(c.X(st.b.at)-c.X(st.a.at))/2),xa=m0-hw,xb=m0+hw;/* never narrower than a tick's room, so it reads as a bracket */gFile.append(sv('path',{d:`M${xa} ${yy-10}V${yy-14}H${xb}V${yy-10}`,class:'cv-brk'}))}
   const lab=h('p',{cls:'cv-fn'+(S.mode==='tiny'?' sm':'')},S.mode==='tiny'?null:h('span',{},W.dir(f.file)),h('b',{},S.mode==='tiny'?W.apartName(f.file,files.map(x=>x.file)):W.base(f.file)));/* a file at the top of the repository has no folder line: its name stays on the row like the others */D.at(lab,0,S.mode==='tiny'?yy-10:W.dir(f.file)?yy-20:yy,{w:S.LW});box.append(lab);
   const by=[...f.by].sort((a,b)=>b[1]-a[1]).map(x=>W.who(x[0]));
   const cnt=h('p',{cls:'cv-fc'},`${f.n}`,S.mode==='tiny'?null:h('span',{},f.n===1?' change':' changes'));D.at(cnt,S.mode==='wide'?PX:DX1+8,yy-10,{w:S.mode==='wide'?S.PW:S.PW+S.SW-8});box.append(cnt)})}
 /* where an opened mark's words go */
 const roomL=L.find(l=>l.roomY!=null);
 return{node:box,svg:s,c,X:c.X,H,DX0,DX1,PX,S,roomY:roomL?.roomY??endRoomY,roomW:roomHere?S.LW+S.LG-8:Math.min(DX1-8,600),lanes:L,rows,marks,paths}};

/* the small loom for the project day: lanes squeezed to a few pixels, no words */
CV.mini=(Md,wd,hh)=>{const Mt=CV.M('tiny'),s=D.svg(wd,hh),c=CV.clock(Md,0,wd,{gap:6}),n=Md.lanes.length,pitch=Math.min(6,(hh-8)/Math.max(1,n));
 const sl=t=>4+Md.lanes.indexOf(t)*pitch;
 if(c.wk)c.cells.slice(1).forEach(cl=>s.append(sv('line',{x1:cl.a-3,x2:cl.a-3,y1:0,y2:hh,class:'tm-gap'})));
 for(const p of Md.people){const st=p.sits.map(x=>({...x,y:sl(x.lane)+0,xa:c.X(x.from),xb:c.X(x.to)})).sort((a,b)=>a.from-b.from),col=D.col(p.person);
  /* the Team's own marks at their smallest: a hair between, and a past day's pill for each sitting */
  for(let i=0;i+1<st.length;i++){const A=st[i],B=st[i+1];s.append(D.hair(0,0,0,p.person,{M:Mt,d:A.y===B.y?`M${A.xb} ${A.y}H${B.xa}`:D.curve(Math.max(A.xb,B.xa-10),A.y,B.xa,B.y,.5)}))}
  for(const x of st)s.append(...(x.guest?[D.hair(x.xa,Math.max(x.xa+1,x.xb),x.y,p.person,{M:Mt})]:D.pill(x.xa,x.xb,x.y,p.person,{M:Mt})))}
 return s};
}
/* What a day or a week came to: the words around the loom (moves into sum.js). The period and the scope as one sentence
   with its changeable words underlined; what it came to in one or two sentences; what waits for you, in black; and what
   an opened lane or mark says, in the room the loom makes under it. */
{
const C=HUD.core,D=HUD.draw,W=HUD.coverModel,{h}=C;
const DAY=86400000,M=t=>HUD.time.midnight(t);
const SC={};HUD.coverScreen=SC;
const mins=ms=>C.plural(Math.round(ms/60000),'minute');

/* ---------- what it came to, in words ---------- */
SC.lede=Md=>{const P=Md.P,pw=W.periodWords(Md.week||P,Md.now),wk=P.kind==='week',sc=Md.scope,me=C.me();
 /* a week whose work was all on one day is drawn as that day, and says so */
 const allOn=Md.week?`, all of it ${W.periodWords(P,Md.now).short}`:'';
 const where=sc.kind==='project'?` in ${sc.project}`:'';
 const ppl=Md.people,total=Md.total,top=Md.lanes[0];let ink,grey=[];
 if(Md.close&&sc.kind!=='person'){/* an evening of a few: who worked, how long each, and on what */
  const pj=[...new Set(Md.lanes.map(t=>t.project))],inP=sc.kind==='project'?` in ${sc.project}`:pj.length===1?` in ${pj[0]}`:'';
  const fs=Md.files.filter(f=>f.by.size===ppl.length&&ppl.length>1).map(f=>W.base(f.file)),me0=[...ppl].sort((a,b)=>(b.person===me)-(a.person===me));
  ink=ppl.length===1?`Only ${W.who(ppl[0].person)} worked${inP} ${pw.short}${allOn}: ${W.span(ppl[0].ms)}${Md.files[0]?`, on ${C.list(Md.files.slice(0,2).map(f=>W.base(f.file)))}`:''}.`
   :`${W.cap(C.list(me0.map(p=>W.who(p.person))))} worked${inP} ${pw.short}${allOn}: ${C.list(me0.map(p=>`${W.who(p.person)} ${W.span(p.ms)}`))}${fs.length&&!(ppl.length===2&&Md.stitches.length&&fs.every(f=>Md.stitches.some(x=>W.base(x.file)===f)))?`, ${ppl.length===2?'both':'all'} on ${C.list(fs.slice(0,2))}`:''}.`}
 else if(Md.close&&ppl.length===1){const p=ppl[0],pj=[...new Set(Md.lanes.map(t=>t.project))];
  ink=`${W.Who(p.person)} worked ${W.span(p.ms)} ${pw.short}${allOn}${pj.length?` in ${C.list(pj)}`:''}${Md.files[0]?`, on ${C.list(Md.files.slice(0,2).map(f=>W.base(f.file)))}`:''}.`}
 else if(sc.kind==='person'){const p=ppl.find(x=>x.person===sc.person);const projs=[...new Set(p.lanes.map(x=>x.t.project))];
  const drove=p.lanes.filter(x=>x.drove);
  if(p.lanes.length===1){const t=p.lanes[0].t;ink=`${W.Who(sc.person)} worked ${W.span(p.ms)} ${pw.short} in ${projs[0]}${t.named==='agent'?'':`, all of it in ${W.lname(t)}`}.`;if(drove.length)grey.push(`${W.Who(sc.person)} drove in ${W.their(t.people[0].person,t)}.`)}
  else{ink=`${W.Who(sc.person)} worked ${W.span(p.ms)} ${pw.short}, in ${W.count(p.lanes.length)} pieces of work${projs.length>1?` across ${C.list(projs)}`:` in ${projs[0]}`}.`;
  grey.push(`Most of it in ${W.lname(p.lanes[0].t)}${drove.length?`, and ${W.who(sc.person)} drove in ${C.list(drove.map(x=>W.their(x.t.people[0].person,x.t)))}`:''}.`)}}
 else if(ppl.length===1){const p=ppl[0];ink=`Only ${W.who(p.person)} worked${where} ${pw.short}: ${W.span(p.ms)}${p.lanes.length===1?` in ${W.lname(p.lanes[0].t)}`:`, most of it in ${W.lname(p.lanes[0].t)}`}.`}
 else if(Md.lanes.every(t=>t.named==='agent')&&sc.kind==='project'){/* nothing was named: what the time went into is who carried it */
  const me0=[...ppl].sort((a,b)=>b.ms-a.ms);ink=`${W.Count(ppl.length)} people worked ${W.span(total)}${where} ${pw.short}: ${C.list(me0.map(p=>`${W.who(p.person)} ${W.span(p.ms)}`))}.`}
 else{const share=top.ms/total;
  ink=share>.5||Md.lanes.length===1?`${pw.subject} went ${Md.lanes.length===1?'':'mostly '}into ${W.lname(top)}: ${W.span(top.ms)}, by ${C.list(top.people.map(l=>W.who(l.person)))}.`:`${W.Count(ppl.length)} people worked ${W.span(total)}${where} ${pw.short}, the most in ${W.lname(top)}.`}
 const st=Md.stitches;if(st.length){const pair=s=>[s.a.person,s.b.person].sort((x,y)=>x===me?-1:y===me?1:0).map(W.who),a=pair(st[0]);
  if(Md.close&&ppl.length===2)grey.push(`${ppl.some(p=>p.person===me)?'Both of you':'Both'} changed ${W.base(st[0].file)} ${st.length>1&&st.every(x=>x.file===st[0].file)?`${st.length===2?'twice':W.count(st.length)+' times'} close together, the nearest ${W.apart(Math.min(...st.map(x=>x.mins)))}`:W.apart(st[0].mins)}.`);
  else grey.push(`${W.cap(a[0])} and ${a[1]} changed ${W.base(st[0].file)} ${W.apart(Math.round(Math.abs(st[0].b.at-st[0].a.at)/60000))}${wk?` on ${W.dow(st[0].at)}`:''}${st.length>1&&!wk?`; ${C.list(pair(st[1]))} did the same with ${W.base(st[1].file)}`:''}.`)}
 const qs=Md.asks.filter(a=>a.kind==='question'),open=qs.filter(a=>!a.answer&&a.end!=='wait');
 if(qs.length&&!st.length&&sc.kind!=='person')grey.push(qs.length===1?(open.length?`${W.cap(W.whose(qs[0].from))} question to ${W.who(qs[0].to)} has no answer.`:qs[0].end==='wait'?'':'One question went between sessions, and was answered.')
  :`${W.Count(qs.length)} questions went between sessions${open.length?`; ${W.count(open.length)} ${open.length===1?'has':'have'} no answer`:qs.some(a=>a.end==='wait')?'':', all answered'}.`);
 if(ppl.length===1&&sc.kind==='project'){const ap=Md.asks.find(r=>r.kind==='approval'&&r.end!=='dot');if(ap)grey.push(`${W.cap(W.whose(ap.from))} ${ap.summary} ${ap.end==='ring'?'asked for a yes; nobody answered in 5 minutes, so it did not run':'was refused'}.`)}
 if(Md.team.length===1)grey.push(sc.kind==='project'?`Nobody else is in ${sc.project} yet.`:'Nobody else is in the team yet.');
 return{ink,grey:grey.filter(Boolean).slice(0,2).join(' ')}};

/* what waits for you: a question to you with no answer. The one black thing on the screen. */
SC.waits=Md=>Md.asks.filter(a=>a.end==='wait').map(a=>h('div',{cls:'tm-wait'},h('p',{},`${W.cap(W.their(a.from,a.A))} asked ${a.B?W.their(a.to,a.B):'your '+a.label} ${W.when(a.at,Md.now)}: \u201c${a.body}\u201d`),D.btn(`Answer ${a.from}`,()=>SC.answer(a))));
/* answering a question: where the page writes to a session (write.js), else the session of yours it was asked in,
   where the question stands with its answer box */
SC.answer=a=>{if(HUD.screens.write?.answer){HUD.screens.write.answer({id:a.id,to:a.from,session:a.fromSession});return}C.say(`Opening the session ${a.from} asked.`);if(a.toSession)HUD.nav.session(a.toSession)};

/* ---------- the bar: which days, of what ---------- */
SC.bar=(Md,ui,go)=>{const P=Md.P,pw=W.periodWords(P,Md.now),wk=P.kind==='week',now=Md.now,t0=M(now);
 const prev=wk?M(P.from-3*DAY):M(P.from-DAY/2),next=wk?M(P.from+9*DAY):M(P.from+DAY*1.5),hasNext=P.end<=now;
 const PO=[['today','Today'],['yesterday','Yesterday'],['thisweek','This week'],['lastweek','Last week']];
 const per=D.pick(pw.name,PO,v=>go({period:v}),'Which days');
 const sc=Md.scope,SO=[...(ui.projects.length?ui.projects:sc.kind==='project'?[sc.project]:[]).map(p=>[`p:${p}`,p]),['all','all projects'],...ui.team.slice(0,12).map(p=>[`u:${p}`,p===C.me()?'you':p])];
 const scw=sc.kind==='project'?sc.project:sc.kind==='all'?'all projects':W.who(sc.person);
 const scope=D.pick(scw,SO,v=>go({scope:v}),'Of what');
 return h('nav',{cls:'cv-bar','aria-label':'Which days, of what'},
  h('p',{cls:'cv-say'},per,h('span',{cls:'cv-date'},pw.date===pw.name?', ':`, ${pw.date}, `),sc.kind==='person'?['for ',scope]:['in ',scope]),
  ui.older?null:h('span',{cls:'cv-steps'},D.lnk(wk?'The week before':'The day before',()=>go({from:prev,dir:-1})),hasNext?D.lnk(wk?'The week after':'The day after',()=>go({from:next,dir:1})):null,
   wk?null:D.lnk(`All of ${W.periodWords(W.period('week',P.from,now),now).short}`,()=>go({kind:'week',from:P.from,dir:0,zoomOut:P.from})),
   !Md.lanes.length||ui.loading?null:D.lnk(ui.copied?'Copied':'Copy it as text',()=>go({copy:true}),{cls:'lnk cv-copy'+(ui.copied?' cv-done':'')})))};

/* ---------- plain text, for a standup or a note ---------- */
SC.text=Md=>{const L=SC.lede(Md),pw=W.periodWords(Md.week||Md.P,Md.now),out=[`${pw.name}, ${pw.date}${Md.scope.kind==='project'?`, ${Md.scope.project}`:''}`,'',L.ink+(L.grey?' '+L.grey:''),''];
 for(const t of Md.lanes)out.push(`${t.label}: ${C.list(t.people.map(l=>`${W.who(l.person)} ${W.span(l.ms,true)}`))}. ${SC.cameTo(t,Md)}`);
 if(Md.asks.length){out.push('');for(const a of Md.asks)out.push(a.kind==='question'?`${W.dw(a.at)} ${C.hm(a.at)} ${a.from} asked ${a.to}: ${a.body}${a.answer?` Answered: ${a.answer.body}`:' No answer yet.'}`:`${W.dw(a.at)} ${C.hm(a.at)} ${a.from}'s agent asked to run ${a.summary}: ${a.end==='dot'?'yes, from '+a.by:a.end==='cut'?'refused by '+a.by:'nobody answered'}.`)}
 return out.join('\n')};

/* how a piece of work ended, as of the period */
SC.cameTo=(t,Md)=>{const wk=Md.P.kind==='week';
 if(t.cutOff)return`Not read after ${C.hm(Md.cut)}.`;
 if(t.live)return'Still going.';
 if(t.goesOn)return wk?'Went on the week after.':'Went on the next day.';
 /* its last event, the time every screen gives for a session's end (the drawn sitting runs a minute past it) */
 const e=Math.max(...(t.sessions||[]).map(x=>x.last).filter(x=>x!=null&&x<=Md.P.end),-Infinity),at=isFinite(e)?e:t.last;
 return wk?`Ended ${W.dow(at)} ${C.hm(at)}.`:`Ended ${C.hm(at)}.`};

/* ---------- what an opened lane or mark says ---------- */
/* Built first and measured, so the loom can make room for it under the lane it belongs to. */
const agentOf=s=>({'claude-code':'Claude Code',codex:'Codex',gemini:'Gemini CLI'})[s.agent]||'An agent';
const daysOf=xs=>{const ds=[...new Set(xs.map(x=>M(x)))].sort((a,b)=>a-b);return ds.length>2?`${W.dow(ds[0])} to ${W.dow(ds.at(-1))}`:C.list(ds.map(W.dow))};
/* the session a person changed a file in at a time */
SC.sessionAt=(Md,p,at)=>{let best=null,bd=Infinity;for(const t of Md.lanes)for(const s of t.sessions){if(s.person!==p)continue;const d=at<s.first?s.first-at:at>s.last?at-s.last:0;if(d<bd){bd=d;best=s}}return best?.id||null};
SC.detail=(Md,open,close)=>{let node,key=null,at=0,col='var(--mid)',label;const me=C.me();
 const lower=(A,B)=>!B?A:Md.lanes.indexOf(A)<Md.lanes.indexOf(B)?A:B;/* the higher of the two lanes */
 if(open.kind==='lane'){const t=Md.lanes.find(x=>x.key===open.key);key=t.key;at=t.first;label=`What ${t.label} held`;const full=t.text&&(open.narrow||open.cut?.(t))?h('p',{cls:'cv-dt'},t.text):null;
  const rows=t.sessions.map(s=>{const g=s.with.map(w=>`${W.who(w.person)} ${w.drove?'drove':'watched'} ${daysOf([w.from])}`);
   return h('li',{},h('p',{},h('b',{},`${W.cap(W.whose(s.person))} ${agentOf(s)}`),` on ${s.machine}, ${C.plural(s.prompts,'prompt')}, ${daysOf(s.beats.map(b=>b[0]))}.`,g.length?' '+W.cap(C.list(g))+'.':''),D.lnk('Open the session',()=>HUD.nav.session(s.id),{'aria-label':`Open ${W.whose(s.person)} ${agentOf(s)} on ${s.machine}`}))});
  node=[full,h('ul',{cls:'cv-ss'},rows),h('p',{cls:'cv-dm'},`${SC.cameTo(t,Md)} ${t.files.length?`Most changed: ${C.list(t.files.slice(0,2).map(W.base))}.`:''}`),D.row(D.lnk('Close',close))]}
 else if(open.kind==='stitch'){const s=Md.stitches[open.i];at=Math.max(s.a.at,s.b.at);key=lower(s.A,s.B).key;label='Two changes to one file';
  const ln=W.lnameBeside;
  node=[h('code',{cls:'mono cv-df'},s.file),h('p',{},`${W.Who(s.a.person)} changed it ${W.when(s.a.at,Md.now)}, in ${ln(s.A,s.B)}.`),h('p',{},`${W.Who(s.b.person)} changed it at ${C.hm(s.b.at)}, in ${ln(s.B,s.A)}: ${W.later(Math.round((s.b.at-s.a.at)/60000))}.`),D.row(...[s.a,s.b].map(x=>{const id=SC.sessionAt(Md,x.person,x.at);return id?D.lnk(x.person===me?'Your change':`${x.person}\u2019s change`,()=>HUD.nav.session(id)):null}),D.lnk('Close',close))]}
 else if(open.kind==='ask'){const a=Md.asks[open.i];at=a.at;key=lower(a.A,a.B).key;col=D.col(a.from);
  if(a.kind==='question'){label='A question between sessions';
   node=[h('small',{},h('b',{},W.cap(W.their(a.from,a.A))),` asked ${a.B?W.their(a.to,a.B):(a.to===me?'your ':W.whose(a.to)+' ')+a.label} ${W.when(a.at,Md.now)}${a.held?'. It was held, then passed on':''}`),h('q',{},a.body),
    a.answer?[h('small',{},h('b',{},W.Who(a.answer.person)),` answered ${W.span(a.answer.at-a.at)} later`),h('q',{},a.answer.body)]:h('p',{cls:'cv-b'},'No answer yet.'),
    D.row(a.end==='wait'?D.btn(`Answer ${a.from}`,()=>SC.answer(a),'k o'):null,D.lnk('Close',close))]}
  else{label='A request for a yes';const said=a.end==='dot'?`${W.Who(a.by)} said yes.`:a.end==='cut'?`${W.Who(a.by)} refused it${a.note?`: \u201c${a.note}\u201d`:'.'}`:'Nobody answered in 5 minutes, so it did not run.';
   node=[h('small',{},h('b',{},W.cap(a.A?W.their(a.from,a.A):`${W.whose(a.from)} agent`)),` asked, ${W.when(a.at,Md.now)}, to run`),h('code',{cls:'mono cv-df'},a.summary),h('p',{},said),D.row(D.lnk('The record of approvals',()=>HUD.nav.place('computer',{open:'record'})),D.lnk('Close',close))]}}
 const box=h('div',{cls:'cv-det',role:'group','aria-label':label,tabindex:'-1'},node);box.style.setProperty('--who',col);
 return{box,key,at}};
}

/* ---------- the screen ---------- */
/* HUD.screens.sum, a place of the page (HUD.nav.place('sum', {period, kind, from, scope, focus})). It reads one
   period of one scope from GET /api/sum, keeps each answer for a minute (a period that holds now is read again after
   that), and draws: the bar, the lede, what waits, the loom, the key. Motion is asked for by what was pressed and
   happens once, on the draw that follows; the page's own redraws (a stream event, a resize) draw still. */
{
const C=HUD.core,D=HUD.draw,W=HUD.coverModel,CV=HUD.cover,SC=HUD.coverScreen,API=HUD.api,{h,sv}=C;
const DAY=86400000,M=t=>HUD.time.midnight(t);
const S={};HUD.screens.sum=S;
const ui={kind:'week',from:0,scope:null,focus:null,open:null,fold:true,copied:false,pick:null};
const CACHE=new Map();let PROJ=null,TEAMP=null;
const PERIODS={today:['day',0],yesterday:['day',1],thisweek:['week',0],lastweek:['week',7],weekbefore:['week',14]};
const qOf=sc=>sc.kind==='project'?sc.project:sc.kind==='person'?{person:sc.person}:{all:1};
/* one answer of the route, read once and kept a minute; null while it is being read */
function read(sc,a,b){const k=JSON.stringify([sc.kind,sc.project||sc.person||'',a,b]);let e=CACHE.get(k);
 const stale=!e||(e.done&&b>Date.now()-120000&&Date.now()-e.at>60000);
 if(stale&&!(e&&e.p)){e=e||{};CACHE.set(k,e);e.p=API.sum(qOf(sc),a,b).then(v=>{e.v=v||null;e.older=!v;e.err=null},x=>{e.err=x.message||String(x);e.v=null}).finally(()=>{e.p=null;e.at=Date.now();e.done=true;if(CACHE.size>40)CACHE.delete(CACHE.keys().next().value);C.redraw()})}
 return e.done?e:null}
/* the people and projects the scope pick offers */
function lists(){if(!PROJ){PROJ=[];API.projects().then(r=>{PROJ=(r.projects||r||[]).filter(p=>!p.archived&&p.people&&(p.people[C.me()]!==undefined||p.mine)).map(p=>p.name);C.redraw()},()=>{})}
 if(!TEAMP){TEAMP=[];API.people().then(r=>{TEAMP=(r.people||[]).filter(p=>!p.removed).map(p=>p.name);if(!D.TEAM||!Object.keys(D.TEAM).length)D.setTeam(r.people);C.redraw()},()=>{})}}
/* Opened by the page's places (HUD.nav.place('sum', o)) or straight from another screen (the project day):
   o.period (today, yesterday, thisweek, lastweek, or their words: Today, Last week, The week before), o.day (a day's
   time), o.kind with o.from, o.project or o.scope, o.focus (a person). Straight calls go through the page's places. */
S.open=o=>{o=o||{};if(HUD.nav.where?.()!=='sum'){HUD.nav.place('sum',o);return}D.pickClose?.();
 const t0=M(Date.now()),pw=o.period&&String(o.period).toLowerCase().replace(/^the /,'').replace(/[^a-z]/g,'');if(pw)o={...o,period:pw};
 if(o.day!=null)o={...o,kind:'day',from:M(o.day)};if(o.project&&!o.scope)o={...o,scope:{kind:'project',project:o.project}};
 if(o.period&&PERIODS[o.period]){ui.kind=PERIODS[o.period][0];ui.from=t0-PERIODS[o.period][1]*DAY}else{ui.kind=o.kind||'week';ui.from=o.from??t0-7*DAY}
 ui.scope=o.scope||{kind:'project',project:C.projName()||C.proj()[0]?.name};ui.focus=o.focus||null;ui.open=null;ui.fold=true;ui.copied=false;motion={dir:0};lists()};
S.openDay=o=>S.open({...(o||{}),period:'today'});
S.refresh=()=>{for(const e of CACHE.values())e.at=0;C.redraw()};
S.zoom=()=>ui.scope?.kind==='project'?'project':'team';
/* the header: the project, or for a person or all projects the team with its count, as on Team */
S.head=()=>{if(ui.scope?.kind!=='project'){HUD.screens.team?.head?.();if(C.$('#plist'))return}const h1=C.$('h1');h1.hidden=false;h1.textContent=ui.scope?.kind==='project'?ui.scope.project:HUD.state?.team?.name||''};
S.state=ui;S.last=()=>last;
let motion=null,afterDraw=null,lastRoom=null,last=null;
const settle=()=>{const f=afterDraw;afterDraw=null;if(f)f()};
const go=m=>{motion=m;C.redraw()};
const keyOf=e=>!e||e===document.body||!e.closest?.('#p9')?null:e.dataset?.mk&&e.classList.contains('cv-hit')?`.cv-hit[data-mk="${e.dataset.mk}"]`:e.classList.contains('cv-pp')?`.cv-pp[data-who="${CSS.escape(e.dataset.who)}"]`:e.getAttribute('aria-label')?`[aria-label="${CSS.escape(e.getAttribute('aria-label'))}"]`:null;
const allSessions=v=>v.projects?Object.values(v.projects).flatMap(p=>p.sessions||[]):v.sessions||[];

S.draw=()=>{if(!ui.scope)S.open({});lists();const root=C.$('#p9'),was=keyOf(document.activeElement),Wd=D.width()-(D.narrow()?32:56),tiny=Wd<560;
 if(Wd<200)return;const m=motion;motion=null;
 const now=Date.now(),P0=W.period(ui.kind,ui.from,now),got=read(ui.scope,P0.from,P0.end);
 const v=got?.v,Md0={P:P0,now,lanes:[],scope:ui.scope};
 /* the bar offers the copy only where there is something drawn to copy */
 const sec=h('section',{id:'cover','aria-label':'What it came to'}),bar=drawn=>SC.bar({...Md0,now:v?v.now:now,lanes:drawn?[1]:[]},{...ui,loading:!got,older:got?.older,projects:PROJ||[],team:TEAMP||[]},pick);
 const done=nodes=>{sec.append(bar(false),...nodes);root.replaceChildren(sec);restore(was)};
 if(!got){done([h('div',{cls:'tm-top cv-top'},h('h1',{cls:'tm-lede cv-lede cv-wait9'},`Reading ${W.periodWords(P0,now).short.replace(/^on /,'')} from what this computer keeps.`)),ghost(Md0,Wd)]);return}
 if(got.older){done([h('div',{cls:'tm-top cv-top'},h('h1',{cls:'tm-lede cv-lede'},'This Huddle cannot sum up a week yet. ',h('span',{},'Huddle on this computer is older than this page. It updates by itself, and then this page shows what the week came to.'))),ghost(Md0,Wd)]);return}
 if(got.err){done([h('div',{cls:'tm-top cv-top'},h('h1',{cls:'tm-lede cv-lede'},got.err))]);return}
 const P=W.period(ui.kind,ui.from,v.now),team=(v.people||[]).map(p=>p.person);
 if(D.LOOK&&team.some(p=>!D.LOOK[p]&&D.TEAM?.[p]==null)&&TEAMP?.length===0)lists();
 let Md=W.make(v,{...ui.scope,projects:v.projects||{}},P,{team});
 /* a week with work on one day only, and little of it: that day drawn close, under the week's words */
 if(P.kind==='week'&&Md.lanes.length){const ds=new Set(Md.lanes.flatMap(t=>t.people.flatMap(p=>p.sits.map(s=>M(s.from)))));
  if(ds.size===1){const M1=W.make(v,{...ui.scope,projects:v.projects||{}},W.period('day',[...ds][0],v.now),{team});if(M1.close&&!M1.unknown){M1.week=P;Md=M1}}}
 if(Md.unknown?.all){done(notKept(Md,v,Wd,tiny));return}
 if(!Md.lanes.length){done(nobody(Md,v,Wd,tiny));return}
 const L=SC.lede(Md),waits=SC.waits(Md),nodes=[];
 nodes.push(h('div',{cls:'tm-top cv-top'},h('h1',{cls:'tm-lede cv-lede',tabindex:-1},L.ink,L.grey?[' ',h('span',{},L.grey)]:null),waits.length?h('div',{cls:'tm-waits'},waits):null));
 if(Md.unknown)nodes.push(h('p',{cls:'cv-note'},`This computer keeps what agents did for ${C.plural(Md.keep_days,'day')}. Nothing from before ${W.dayFull(Md.kept_from)} at ${C.hm(Md.kept_from)} is left, so the drawing starts there.`));
 if(Md.cut)nodes.push(h('p',{cls:'cv-note'},`${W.cap(W.periodWords(P,v.now).short)} had more events than this computer reads at once. What came after ${W.dow(Md.cut)} ${C.hm(Md.cut)} is not drawn.`));
 const late=lateComputers(v,P);if(late)nodes.push(h('p',{cls:'cv-note'},late));
 if(ui.focus){const p=Md.people.find(x=>x.person===ui.focus);if(p)nodes.push(h('p',{cls:'cv-note cv-fol'},h('b',{},`Following ${W.who(p.person)}: `),`${W.span(p.ms)} on ${C.plural(p.days,'day')}, ${p.lanes.length>1?orderOf(p).map(W.lname).join(', then '):W.lname(orderOf(p)[0])}. `,D.lnk('Show everyone',()=>{ui.focus=null;C.say('Showing everyone.');go({focus:true})})));else ui.focus=null}
 /* an opened lane or mark: measured at its width first, so the loom can make room under its lane */
 if(ui.open&&!valid(Md,ui.open))ui.open=null;
 let det=null;
 if(ui.open){det=SC.detail(Md,{...ui.open,narrow:Wd<1100,cut:t=>!!t.text&&CV.wrap(t.text,14,CV.size(Wd).LW-10).length>3},closeOpen);const S2=CV.size(Wd),w=S2.mode==='wide'?S2.LW+S2.LG-8:Math.min(Wd-S2.PW-S2.SW-8,600);det.w=w;det.box.style.width=w+'px';det.box.style.visibility='hidden';root.append(det.box);det.h=det.box.offsetHeight;det.box.remove();det.box.style.visibility=''}
 const opts={width:Wd,focus:ui.focus,open:ui.open,fold:ui.fold,room:det?{key:det.key,h:det.h,lane:ui.open.kind==='lane'}:null,
  onLane:t=>{if(Md.P.kind==='day'&&t.sessions.length===1){C.say(`Opening ${t.label}.`);HUD.nav.session(t.sessions[0].id);return}const was2=ui.open?.kind==='lane'&&ui.open.key===t.key;ui.open=was2?null:{kind:'lane',key:t.key};afterDraw=()=>(was2?laneBtn(t.key):C.$('.cv-det'))?.focus({preventScroll:!was2&&Wd>=1100});go({room:true})},
  onFold:()=>{ui.fold=false;C.say('Showing every piece of work.');go({unfold:true})},
  onDay:d=>{C.say(`Opening ${W.dayFull(d)}.`);ui.kind='day';ui.from=d;ui.focus=null;ui.open=null;go({zoom:d,prev:last})},
  onPerson:p=>{ui.focus=ui.focus===p?null:p;C.say(ui.focus?`Following ${W.who(p)}.`:'Showing everyone.');go({focus:true})},
  onMark:(k,i)=>{const was2=ui.open&&ui.open.kind===k&&ui.open.i===i;ui.open=was2?null:{kind:k,i};afterDraw=()=>(was2?C.$(`.cv-hit[data-mk="${k}${i}"]`):C.$('.cv-det'))?.focus({preventScroll:!was2&&Wd>=1100});go({room:true})}};
 const st=CV.stage(Md,opts);
 if(det&&st.roomY!=null){D.at(det.box,0,st.roomY,{w:det.w});st.node.append(det.box)}
 const keep=ui.focus?[ui.focus]:ui.open?involved(Md,ui.open):null;
 const dimIt=node=>{if(!keep)return;for(const e of node.querySelectorAll('[data-who]')){const ws=e.dataset.who.split(' ');if(!ws.some(w=>keep.includes(w)))e.classList.add('dim')}
  /* an opened stitch or ask is the only dark line: every other mark steps back, the words of each turn and their ticks too */
  if(ui.open&&ui.open.kind!=='lane'){for(const e of node.querySelectorAll('[data-mk]'))if((e.tagName==='g'||e.classList.contains('cv-sn'))&&e.dataset.mk!==ui.open.kind+ui.open.i)e.classList.add('dim');
   for(const e of node.querySelectorAll('.cv-tn,.cv-ld'))e.classList.add('dim')}};
 dimIt(st.node);
 const wrap=h('div',{cls:'cv-d'},st.node);nodes.push(wrap);
 /* opening or closing: the room grows or shrinks, the loom drawn again at each frame, so every strand stays whole */
 const prevRoom=lastRoom;lastRoom=opts.room;let roomRunning=false;
 if(m&&(m.room||m.close)&&!C.still.matches){const to=opts.room,key0=to?.key??prevRoom?.key,h0=prevRoom&&to&&prevRoom.key===to.key?prevRoom.h:to?0:prevRoom?.h||0,h1=to?to.h:0,lane=to?to.lane:prevRoom?.lane;
  if(key0&&h0!==h1){roomRunning=true;const bx=det?.box;if(bx)bx.style.opacity='0';const t0=performance.now(),DUR=260;
   const tick=tn=>{if(!wrap.isConnected){roomRunning=false;settle();return}const u=Math.min(1,(tn-t0)/DUR),e=1-Math.pow(1-u,3);
    if(u<1){const s2=CV.stage(Md,{...opts,room:{key:key0,h:h0+(h1-h0)*e,lane}});dimIt(s2.node);wrap.replaceChildren(s2.node);requestAnimationFrame(tick)}
    else{wrap.replaceChildren(st.node);roomRunning=false;settle();if(bx){bx.style.opacity='';bx.animate([{opacity:0},{opacity:1}],{duration:160})}if(Wd<1100&&bx&&to)bx.scrollIntoView({block:'nearest',behavior:'smooth'})}};
   requestAnimationFrame(tick)}}
 if(tiny)nodes.push(h('p',{cls:'cv-who'},Md.people.map((p,i)=>[i?', ':'',h('b',{},i?W.who(p.person):W.Who(p.person)),' ',W.span(p.ms,true)]),'.'));
 {const kw=keyWords(Md);if(kw)nodes.push(h('p',{cls:'cv-key'},kw))}
 sec.append(bar(true),...nodes);root.replaceChildren(sec);
 if(!roomRunning){settle();if(det&&m?.room&&Wd<1100)det.box.scrollIntoView({block:'nearest'})}
 if(!afterDraw)restore(was);
 if(ui.pick){const b=[...root.querySelectorAll('.pick')].find(x=>x.getAttribute('aria-label')?.startsWith(ui.pick));b?.click();ui.pick=null}
 animate(m,st);last={Md,st}};
function restore(was){if(!was)return;const root=C.$('#p9');if(root.contains(document.activeElement)&&document.activeElement!==document.body)return;const k=was.replace(/ Show everyone"\]$| Follow [^"]+"\]$/,'');let e=null;try{e=root.querySelector(was)}catch(x){}if(!e&&/cv-pp/.test(was)===false&&k!==was)e=[...root.querySelectorAll('.cv-pp')].find(x=>was.includes(`"${x.dataset.who}`)||was.includes(x.dataset.who+':'));e?.focus({preventScroll:true})}
const laneBtn=key=>[...document.querySelectorAll('#p9 .cv-ln')].find(x=>x.dataset.key===key);
const valid=(Md,o)=>o.kind==='lane'?Md.lanes.some(t=>t.key===o.key):o.kind==='stitch'?!!Md.stitches[o.i]:!!Md.asks[o.i];
const involved=(Md,o)=>{if(o.kind==='lane')return Md.lanes.find(t=>t.key===o.key).people.map(p=>p.person);if(o.kind==='stitch'){const s=Md.stitches[o.i];return[s.a.person,s.b.person]}const a=Md.asks[o.i];return[a.from,a.to||a.by].filter(Boolean)};
const orderOf=p=>{const seen=[];for(const x of p.sits)if(!seen.includes(x.lane))seen.push(x.lane);return seen};
/* Escape closes an opened lane or mark; focus goes back to what opened it once the room has closed */
function closeOpen(){const k=ui.open;if(!k)return;ui.open=null;afterDraw=()=>(k.kind==='lane'?laneBtn(k.key):C.$(`.cv-hit[data-mk="${k.kind}${k.i}"]`))?.focus({preventScroll:true});C.say('Closed.');go({close:k})}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&ui.open&&HUD.nav.where()==='sum'&&!e.defaultPrevented){closeOpen();e.preventDefault()}});
/* the period and the scope words, the steps and the copy */
function pick(o){const now=Date.now(),t0=M(now);if(!o.copy)D.pickClose?.();
 if(o.copy){if(!last)return;const txt=SC.text(last.Md);(navigator.clipboard?.writeText(txt)||Promise.reject()).then(()=>{ui.copied=true;C.say('Copied: what it came to, as text.');C.redraw();setTimeout(()=>{ui.copied=false;C.redraw()},2000)},()=>C.say('This browser did not let the page copy.'));return}
 if(o.period){const p=PERIODS[o.period];ui.kind=p[0];ui.from=t0-p[1]*DAY;ui.open=null;ui.focus=null;go({dir:0});return}
 if(o.scope){ui.scope=o.scope==='all'?{kind:'all'}:o.scope.startsWith('u:')?{kind:'person',person:o.scope.slice(2)}:{kind:'project',project:o.scope.slice(2)};ui.focus=null;ui.open=null;ui.fold=true;go({dir:0});return}
 if(o.kind)ui.kind=o.kind;if(o.from!=null)ui.from=o.from;ui.focus=null;ui.open=null;ui.fold=true;C.say(`Opening ${W.periodWords(W.period(ui.kind,ui.from,now),now).name.toLowerCase()}.`);go({dir:o.dir})}
/* computers not heard from up to the end of the period: what they did after may not be here yet */
function lateComputers(v,P){const end=Math.min(P.to,v.now),out=[];for(const p of v.people||[])for(const c of p.computers||[])if(!c.here&&c.heard_until&&c.heard_until<end-10*60000)out.push(`${p.person}\u2019s ${c.machine} since ${W.when(c.heard_until,v.now)}`);
 return out.length?`Not heard from: ${C.list(out)}. What it did after that reaches this computer when it is back.`:null}
/* the key: only the marks that are on the screen */
function keyWords(Md){if(Md.scope.kind!=='project')return'';
 /* drawn close, every mark has its words beside it: what is left to say is what this computer cannot show */
 if(Md.close){const un=[...new Set(Md.lanes.flatMap(t=>t.sessions.filter(x=>!x.here&&!(x.turns&&x.turns.length)).map(x=>x.person)))].filter(p=>p!==C.me());
  return un.length?`What ${C.list(un.map(W.whose))} ${un.length===1?'agent was':'agents were'} asked stays on ${un.length===1?W.whose(un[0])+' computer':'their own computers'}: here, only when ${un.length===1?'it':'they'} changed what.`:''}
 const k=[`Each lane is ${Md.scope.kind==='all'?'a project':Md.lanes.every(t=>t.named==='agent')?'one person\u2019s agent':Md.lanes.some(t=>t.named==='agent')?'a piece of work: the sessions that share its name, or one person\u2019s agent where they have none':'a piece of work: the sessions that share its name'}. Each person is one strand, thick where their agents were busy${Md.people.some(p=>p.lanes.some(x=>x.drove||x.watched))?', thin beside the host where they watched, fuller where they drove':''}.`];
 const un=[...new Set(Md.lanes.filter(t=>t.named==='agent').flatMap(t=>t.sessions.filter(x=>!x.here&&!x.lt).map(x=>x.person)))].filter(p=>p!==C.me());
 if(un.length)k.push(`What ${C.list(un.map(W.whose))} ${un.length===1?'agent was':'agents were'} asked stays on ${un.length===1?W.whose(un[0])+' computer':'their own computers'}: here, what ${un.length===1?'it':'they'} changed.`);
 if(Md.stitches.length)k.push(`A grey stitch joins two people who changed one file within ${W.span(Md.overlap_minutes*60000)}.`);
 if(Md.asks.length)k.push(`A line from a strand is something asked: it ends in a dot where it was answered${Md.asks.some(a=>a.end==='cut')?', a cut where it was refused':''}${Md.asks.some(a=>a.end==='ring')?', an open ring where nobody answered':''}${Md.asks.some(a=>a.end==='wait')?', a black bar where it waits for you':''}.`);
 return k.join(' ')}

/* ---------- motion: once, from where it was to where it is ---------- */
const E='cubic-bezier(.16,1,.3,1)';
function animate(m,st){if(C.still.matches||!m)return;const svg=st.svg,words=st.node.querySelectorAll('.cv-ln,.cv-pp,.cv-sn,.cv-fn,.cv-fc,.cv-fh,.cv-axis');
 if(m.zoom&&m.prev){const cl=m.prev.st.c.cells.find(x=>x.day===m.zoom);if(cl&&m.prev.st.c.wk){const s=(cl.b-cl.a)/(st.DX1-st.DX0);svg.style.transformOrigin=`${st.DX0}px 0`;svg.animate([{transform:`translateX(${cl.a-st.DX0}px) scaleX(${s})`,opacity:.3},{transform:'none',opacity:1}],{duration:520,easing:E});words.forEach(l=>l.animate([{opacity:0},{opacity:1}],{duration:260,delay:360,fill:'backwards'}))}return}
 if(m.dir){st.node.animate([{transform:`translateX(${m.dir*48}px)`,opacity:0},{transform:'none',opacity:1}],{duration:320,easing:E});return}
 if(m.dir===0){st.node.animate([{opacity:0},{opacity:1}],{duration:240});return}
 if(m.focus){for(const e of st.node.querySelectorAll('svg [data-who]:not(.dim)'))if(e.tagName==='path'&&getComputedStyle(e).fill==='none'&&!e.closest('[data-mk]'))D.drawIn(e);return}
 if(m.unfold)for(const e of st.node.querySelectorAll('.cv-ln'))e.animate([{opacity:0},{opacity:1}],{duration:260,fill:'backwards'})}

/* ---------- a period this computer keeps nothing of ---------- */
/* The last six weeks on one line: what is kept is your own strand, the period asked for an open ring beyond the cut. */
function notKept(Md,v,Wd,tiny){const P=Md.P,now=v.now,pw=W.periodWords(P,now),ago=Math.max(1,Math.round((M(now)-P.end)/DAY));
 const out=[h('div',{cls:'tm-top cv-top'},h('h1',{cls:'tm-lede cv-lede',tabindex:-1},`Huddle on this computer does not know what ${pw.short} came to.`,' ',h('span',{},`It keeps what agents did for ${C.plural(Md.keep_days,'day')}, and ${P.kind==='week'?'that week':'that day'} ended ${C.plural(ago,'day')} ago.`)))];
 const kw=read(Md.scope,Math.max(Md.kept_from,now-31*DAY),now),mine=kw?.v?allSessions(kw.v).filter(x=>x.person===C.me()):[];
 const tw2=t=>t.length*8.4,DW=Wd,hh=150,s=D.svg(DW,hh),box=h('div',{cls:'cv-kr'},s);box.style.height=hh+'px';
 const t0=Math.min(M(now)-41*DAY,P.from-3*DAY),X=t=>(t-t0)/(now-t0)*DW,y=78;
 s.append(D.hair(0,DW,y,null,{life:true,M:CV.M()}));
 const mon0=W.period('week',t0+6*DAY,now).from,mons=[];for(let t=mon0;t<now;t=M(t+7.5*DAY))mons.push(t);
 for(const t of mons){const x=X(t);s.append(sv('line',{x1:x,x2:x,y1:36,y2:hh-10,class:'tm-gap'}))}
 const kx=X(Md.kept_from);s.append(D.hair(kx,DW,y,C.me(),{M:CV.M()}));
 const byDay=new Map();for(const x of mine)for(const[t,n]of x.beats)if(t>=Md.kept_from)byDay.set(M(t),(byDay.get(M(t))||0)+n);
 const mx=Math.max(1,...byDay.values());for(const[d,n]of byDay){const b=Math.min(DW,X(d+19*3600000)),a=Math.min(X(d+8*3600000),b-4);s.append(...D.pill(a+2,Math.max(a+3,b-2),y,C.me()))}
 s.append(D.cut(kx-2,y,{half:13}));
 const a=X(P.from),b=X(P.end);s.append(sv('path',{d:`M${a} ${y}H${b}`,style:'stroke:var(--bar);stroke-width:1.3'}));s.append(D.ring((a+b)/2,y,'var(--mid)',6));
 let i=0;for(const t of mons){i++;if(tiny&&i%2)continue;if(X(t)+60>DW-50)continue;const l=h('span',{cls:'tm-t st'},`${new Date(t).getDate()} ${W.mon(t).slice(0,3)}`);D.at(l,X(t)+4,8);box.append(l)}
 const td=h('span',{cls:'tm-t now en'},'Today');D.at(td,DW,8);box.append(td);
 const l1=h('span',{cls:'cv-krl'},h('b',{},pw.name),', asked for');D.at(l1,Math.max(0,Math.min((a+b)/2-40,DW-tw2(pw.name+', asked for'))),y-36);box.append(l1);
 const l2=h('span',{cls:'cv-krl kk'},`Kept: the last ${C.plural(Md.keep_days,'day')}`);D.at(l2,null,y+16,{right:0});box.append(l2);
 out.push(h('div',{cls:'cv-d'},box),h('p',{cls:'say m cv-note'},'What agents did is kept only on each computer and is never sent to another one, so no teammate\u2019s Huddle can fill this in either. ',D.lnk('Keep more days',()=>HUD.nav.place('computer',{open:'more'}))));
 return out}

/* ---------- nobody worked ---------- */
/* The period is drawn all the same: every person's strand is a grey hair across it, coming in from where their work
   last was and going on to where it went next, each end a button to that day. */
function nobody(Md,v,Wd,tiny){/* where the two ends of a row cannot each hold a name of work on one line, each end gets a line of its own, as at the narrowest */const small=tiny;if(Wd<900)tiny=true;const P=Md.P,now=v.now,pw=W.periodWords(P,now),sc=Md.scope,S2=CV.size(Wd);
 const span=P.kind==='week'?12*DAY:15*DAY,aw=read(sc,Math.max(P.from-span,Md.kept_from||0),Math.min(now,P.end+span));
 const all=aw?.v?allSessions(aw.v).filter(s=>sc.kind!=='person'||s.person===sc.person):[];
 const team=sc.kind==='person'?[sc.person]:(v.people||[]).map(p=>p.person);
 const out=[h('div',{cls:'tm-top cv-top'},h('h1',{cls:'tm-lede cv-lede',tabindex:-1},`${sc.kind==='person'?W.Who(sc.person)+' did not work':'Nobody worked'}${sc.kind==='project'?` in ${sc.project}`:''} ${/^the week/.test(pw.short)?'in ':''}${pw.short}.`,' ',h('span',{},Md.unknown?`This computer keeps only what came after ${W.dayFull(Md.kept_from)} at ${C.hm(Md.kept_from)}, and no session sent anything from then ${P.live?'until now':`to the end of ${P.kind==='week'?'that week':'that day'}`}.`:P.live?'No session has sent anything yet.':P.kind==='week'?'No session sent anything all week.':'No session sent anything that day.')))];
 const ppl=team.map(p=>{const bs=all.filter(s=>s.person===p),b=bs.filter(s=>s.last<P.from).sort((x,y)=>y.last-x.last)[0],a=bs.filter(s=>s.first>=P.to).sort((x,y)=>x.first-y.first)[0];return{p,b:b&&{...b,...W.named(b)},a:a&&{...a,...W.named(a)}}}).filter(x=>x.b||x.a);
 if(!ppl.length){if(aw)out.push(h('p',{cls:'cv-note'},Md.team.length<2&&sc.kind==='project'?`Nobody else is in ${sc.project} yet, and nothing of yours is kept around ${pw.short}.`:`Nothing is kept here from the days around ${pw.short} either.`));return out}
 const pitch=tiny?96:56,top=tiny?60:P.kind==='week'&&Md.unknown&&!small?60:40,hh=top+ppl.length*pitch+10,s=D.svg(Wd,hh),box=h('div',{cls:'cv-kr'},s);box.style.height=hh+'px';
 const x0=tiny?0:S2.LW+S2.LG,x1=Wd-(tiny?0:S2.PW+S2.SW),stub=Math.min(70,(x1-x0)*.16);
 /* the clock across the empty period: its hours for a day, its seven days for a week, and where what is kept begins */
 const ia=x0+stub,ib=x1-stub;
 if(P.kind==='week'){const days=P.all||P.days;days.forEach((d,i)=>{const xa=ia+(ib-ia)*i/7;if(i)s.append(sv('line',{x1:xa,x2:xa,y1:top-12,y2:hh,class:'tm-gap'}));const nk=Md.unknown&&d+DAY<=Md.kept_from,l=h('span',{cls:'tm-t st'},small?W.dw(d).charAt(0):W.dayShort(d));D.at(l,xa+4,4);box.append(l);
  /* under a day that is not kept, as on the cover's axis (design/cover partial) */
  if(nk&&!small){const n=h('span',{cls:'tm-t st cv-nkd'},'Not kept');D.at(n,xa+4,24);box.append(n)}});
  if(Md.unknown&&!Md.unknown.all){const kx=ia+(ib-ia)*Math.max(0,Math.min(1,(Md.kept_from-P.from)/(P.end-P.from)));s.append(sv('line',{x1:kx,x2:kx,y1:24,y2:hh,class:'cv-kept'}));const kl=h('span',{cls:'cv-kl'},small?'Kept from here':`Kept from ${W.dw(Md.kept_from)} ${C.hm(Md.kept_from)}`);D.at(kl,kx+8,22);box.append(kl)}}
 else for(let t=8;t<=20;t+=2){const x=ia+(ib-ia)*(t-8)/12;s.append(sv('line',{x1:x,x2:x,y1:30,y2:hh,class:'tm-gap'}));if(!small||t%4===0){const l=h('span',{cls:'tm-t'},`${String(t).padStart(2,'0')}:00`);D.at(l,x,4);box.append(l)}}
 const at=t=>P.kind==='week'?`${W.dayShort(t)}, ${C.hm(t)}`:`${W.dw(t)} ${C.hm(t)}`;
 const open=(d,dir)=>pick({kind:'day',from:M(d),dir});
 /* a week is drawn within its own seven days: nothing stands past its edges. Where the work went on is one grey
    sentence under the lede, its day a link (a day keeps the prototype's two ends, from and to) */
 if(P.kind==='week'){const nx=ppl.map(x=>x.a).filter(Boolean).sort((x,y)=>x.first-y.first)[0];
  if(nx)out.push(h('p',{cls:'cv-note'},'The next work came on ',D.lnk(`${W.dow(nx.first)} ${new Date(nx.first).getDate()} ${W.mon(nx.first)}`,()=>open(nx.first,1)),'.'));
  ppl.forEach(({p},i)=>{const y=top+i*pitch+12;s.append(D.hair(ia,ib,y,null,{life:true,M:CV.M()}));const nm=h('p',{cls:'cv-krl'},h('b',{},W.Who(p)));D.at(nm,tiny?0:0,tiny?y-30:y-11);box.append(nm)});
  out.push(h('div',{cls:'cv-d'},box));return out}
 ppl.forEach(({p,b,a},i)=>{const y=top+i*pitch+12,col=D.col(p);
  s.append(D.hair(x0+stub,x1-stub,y,null,{life:true,M:CV.M()}));
  s.append(...(b?D.pill(x0,x0+stub,y,p):[D.hair(x0,x0+stub,y,null,{life:true,M:CV.M()})]));
  s.append(...(a?D.pill(x1-stub,x1,y,p):[D.hair(x1-stub,x1,y,null,{life:true,M:CV.M()})]));
  if(!tiny){const nm=h('p',{cls:'cv-krl'},h('b',{},W.Who(p)));D.at(nm,0,y-11);box.append(nm)}
  /* a piece of work named after the person's own agent says whose it is already: the person is not named twice
     ("Your Claude Code until Sat 16:00", and beside the name column only "Claude Code") */
  const own=x=>x.how==='agent',bare=x=>own(x)?C.agentName(x.agent):x.ln,mid=x=>own(x)&&x.person===C.me()?x.ln.replace(/^Your /,'your '):x.ln;
  if(tiny){if(b){const e=h('button',{cls:'cv-nb one','aria-label':`${W.Who(p)}: ${b.ln} until ${W.dayFull(b.last)} ${C.hm(b.last)}. Open that day`,on:()=>open(b.last,-1)},h('b',{},own(b)?b.ln:`${W.Who(p)}, ${b.ln}`),` until ${at(b.last)}`);D.at(e,0,y-34,{w:Wd});box.append(e)}
   if(a){const e=h('button',{cls:'cv-nb one r','aria-label':`${W.Who(p)}: ${a.ln} from ${W.dayFull(a.first)} ${C.hm(a.first)}. Open that day`,on:()=>open(a.first,1)},b?'then ':own(a)?'':`${W.Who(p)}, `,h('b',{},b?mid(a):a.ln),` from ${at(a.first)}`);D.at(e,null,y+4,{right:0,w:Wd});box.append(e)}return}
  /* a name of work on one line over its stub; the whole of it is said, and is in the day it opens */
  const nw=(x1-x0)/2-stub-10,one=t=>{if(CV.tw(t,15,600)<=nw)return t;let k=t;while(k.length>4&&CV.tw(k+' \u2026',15,600)>nw)k=k.replace(/\s*\S+\s*$/,'');return k+' \u2026'};
  if(b){const e=h('button',{cls:'cv-nb','aria-label':`${W.Who(p)}: ${b.ln} until ${W.dayFull(b.last)} ${C.hm(b.last)}. Open that day`,on:()=>open(b.last,-1)},h('b',{},one(bare(b))),`until ${at(b.last)}`);D.at(e,x0+stub+10,y-24,{w:(x1-x0)/2-stub-10});box.append(e)}
  if(a){const e=h('button',{cls:'cv-nb r','aria-label':`${W.Who(p)}: ${a.ln} from ${W.dayFull(a.first)} ${C.hm(a.first)}. Open that day`,on:()=>open(a.first,1)},h('b',{},one(bare(a))),`from ${at(a.first)}`);D.at(e,null,y-24,{right:Wd-x1+stub+10,w:(x1-x0)/2-stub-10});box.append(e)}});
 out.push(h('div',{cls:'cv-d'},box));return out}

/* ---------- reading, or an older Huddle: the clock, and the lanes as grey hairs ---------- */
function ghost(Md,Wd){const S2=CV.size(Wd),x0=S2.LW+S2.LG,x1=Wd-S2.PW-S2.SW,c=CV.clock({...Md,lanes:[]},x0,x1,{gap:S2.mode==='tiny'?8:20}),hh=260,s=D.svg(Wd,hh),box=h('div',{cls:'cv-kr'},s);box.style.height=hh+'px';
 const fits=f=>c.cells.every(q=>f(q.day).length*8.2+6<=q.b-q.a+c.gap),lab=fits(W.dayShort)?W.dayShort:fits(W.dw)?W.dw:d=>W.dw(d).charAt(0);
 if(c.wk)c.cells.forEach((cl,i)=>{if(i)s.append(sv('line',{x1:cl.a-c.gap/2,x2:cl.a-c.gap/2,y1:30,y2:hh,class:'tm-gap'}));const l=h('span',{cls:'cv-day'},lab(cl.day));D.at(l,cl.a,0);box.append(l)});
 for(let i=0;i<5;i++){const y=58+i*44;s.append(D.hair(x0,x1,y,null,{life:true,M:CV.M()}))}
 return h('div',{cls:'cv-d'},box)}

/* ---------- on the project day: before today ---------- */
/* One sentence for last week and one for yesterday, each opening this screen, and the small loom of the last eight
   days under them, each day a button; then the week before. day.js puts it between "New session" and "Earlier". */
/* the project day's Before today: S.before(name) or S.before({project, width}) */
const thisWkStart=(t0,now)=>W.period('week',t0,now).from;
S.before=x=>{const name=typeof x==='string'?x:x.project,Wd=(typeof x==='object'&&x.width)||D.width()-(D.narrow()?32:56)-(!D.narrow()&&C.$('#proj #side:not(.in)')?432:0),now=Date.now(),t0=M(now),wkP=W.period('week',W.period('week',t0,now).from-DAY,now),yP=W.period('day',t0-DAY,now),a=Math.min(wkP.from,t0-8*DAY);
 const sec=h('section',{cls:'cv-before wk9','aria-label':'This week'},h('h2',{},'This week'));
 const place=o=>HUD.nav.place('sum',{scope:{kind:'project',project:name},...o});
 const got=read({kind:'project',project:name},a,t0);
 if(!got){sec.append(h('p',{cls:'cv-bs cv-wait9'},'Reading the days before today from what this computer keeps.'));return sec}
 if(got.older||got.err){sec.append(h('p',{cls:'cv-bs'},D.lnk('Last week',()=>place({period:'lastweek'})),' and ',D.lnk('yesterday',()=>place({period:'yesterday'})),got.older?' can be summed up once Huddle on this computer has updated itself.':`: ${got.err}`));return sec}
 const v=got.v,team=(v.people||[]).map(p=>p.person),mk=P=>W.make(v,{kind:'project',project:name,projects:{}},P,{team}),wkM=mk(wkP),yM=mk(yP);
 const lw=[D.lnk('Last week',()=>place({period:'lastweek'}))];
 if(wkM.unknown?.all)lw.push(' is older than what this computer keeps. ');
 else if(!wkM.lanes.length)lw.push(` nobody worked in ${name}. `);
 else{/* the week's own words (SC.lede), so this line and the week it opens never say one week two ways: "mostly" only
     for more than half of it, else who worked how long */const top=wkM.lanes[0],share=top.ms/Math.max(1,wkM.total),me0=[...wkM.people].sort((x,y)=>y.ms-x.ms);
  lw.push(share>.5||wkM.lanes.length===1?` went ${wkM.lanes.length===1?'':'mostly '}into ${W.lname(top)}: ${W.span(top.ms)}, by ${C.list(top.people.map(p=>W.who(p.person)))}. `
   :wkM.people.length===1?`, only ${W.who(me0[0].person)} worked, ${W.span(wkM.total)}. `:`, ${W.count(wkM.people.length)} people worked ${W.span(wkM.total)}: ${C.list(me0.map(p=>`${W.who(p.person)} ${W.span(p.ms)}`))}. `);
  const st=wkM.stitches[0];if(st){const pr=[st.a.person,st.b.person].sort((x,y)=>x===C.me()?-1:y===C.me()?1:0).map(W.who);lw.push(h('span',{},`${W.cap(pr[0])} and ${pr[1]} changed ${W.base(st.file)} ${C.plural(st.mins,'minute')} apart on ${W.dow(st.at)}. `))}}
 const yd=[D.lnk('Yesterday',()=>place({period:'yesterday'}))];
 if(!yM.lanes.length)yd.push(` nobody worked in ${name}.`);
 else yd.push(` ${C.list(yM.people.map(p=>W.who(p.person)))} worked ${W.span(yM.total)}${yM.lanes.length>1?`, the most in ${W.lname(yM.lanes[0])}`:` in ${W.lname(yM.lanes[0])}`}.`);
 /* design3's week: one line a day that had work, newest first: the day, its sessions as short lines on one clock
    (a lane each where two overlap, in their people's colours), what it came to, and Open the day. The sentences that
    sum up last week stay under it, as links to the week drawn as one. */
 /* This week is the calendar week (its days before today): Last week, under it, is the week before, so no session is counted in both */
 const thisWk=W.period('week',t0,now).from,days=[];for(let b=1;b<=7;b++){const d0=M(t0-b*DAY+DAY/2),d1=M(d0+DAY*1.5);if(d0<thisWk)break;const ss=allSessions(v).filter(x=>(x.beats||[]).some(([t])=>t>=d0&&t<d1)||(x.first<d1&&x.last>=d0));if(!ss.length)continue;
  /* the files and how often each changed: a session within the day by Huddle's count per file (edited), one that crosses midnight by its changes on this day */
  const by=new Map(),add=(f,n)=>by.set(f,(by.get(f)||0)+n);for(const x of ss){if(x.first>=d0&&x.last<d1&&x.edited?.length)for(const[f,n]of x.edited)add(f,n);else for(const c of x.changes||[])if(c[0]>=d0&&c[0]<d1)add(c[2],1)}
  const top=[...by].sort((x,y)=>y[1]-x[1]),most=top.length>1&&top[0][1]>=2&&top[0][1]>top[1][1]?top[0][0]:null;
  /* each session one short line, from its start to its end (or its last event), as the prototype's week */
  const st=ss.map(x=>({p:x.person,a:(Math.max(d0,x.first)-d0)/3600000,b:(Math.min(d1,x.last)-d0)/3600000})).filter(q=>q.b>=q.a).sort((x,y)=>x.a-y.a);
  days.push({d0,n:ss.length,files:by.size,most,st})}
 /* seven empty days are not drawn at all: the empty day above already says nothing ran */
 if(!days.length&&!wkM.lanes.length&&!yM.lanes.length){sec.append(h('p',{cls:'say m'},`Before today, nothing ran in ${name} this week or last week. `,D.lnk('The week before',()=>place({kind:'week',from:wkP.from-7*DAY}))));return sec}
 sec.append(h('p',{cls:'say m'},'From what this computer keeps.'));
 if(!days.length)sec.append(h('p',{cls:'say m'},M(t0)===thisWkStart(t0,now)?`This week begins today.`:`Nothing ran in ${name} this week before today.`));
 else{const all=days.flatMap(d=>d.st),h0=Math.min(8,Math.floor(Math.min(...all.map(q=>q.a)))),h1=Math.max(19,Math.ceil(Math.max(...all.map(q=>q.b)))),narrow=Wd<640,SW=narrow?Math.min(300,Wd):300,X=t=>(t-h0)/(h1-h0)*SW;
  const ul=h('ul',{});sec.append(ul);
  for(const d of days){const lanes=[],ls=[];for(const q of d.st){const a2=q.a,b2=q.b;let l=0;while(lanes[l]!=null&&lanes[l]>a2)l++;lanes[l]=b2+.15;ls.push([X(a2),Math.max(X(a2)+3,X(b2)),l,q.p])}
   /* the lanes stand on the middle of the line, level with its words */const SH=Math.max(26,lanes.length*6+8);for(const q of ls)q[2]=SH/2-(lanes.length-1)*3+q[2]*6;
   const svg=D.svg(SW,SH);svg.style.overflow='visible';svg.setAttribute('aria-hidden','true');for(const[a2,b2,y,p0]of ls)svg.append(D.fibre(`M${a2} ${y}H${b2}`,D.col(p0),3.2,{dash:D.dash?.(p0)}));
   const nm=new Date(d.d0+DAY/2).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'});
   ul.append(h('li',{},h('b',{},nm),svg,h('span',{},`${C.plural(d.n,'session')}. ${d.files?`${C.plural(d.files,'file')} changed${d.most?`, most often ${W.base(d.most)}`:''}.`:'No file changed.'}`),D.lnk('Open the day',()=>place({kind:'day',from:d.d0}),{'aria-label':`Open ${W.dayFull(d.d0)}`})))}}
 /* Before today, as the cover's entry: one sentence with Last week and Yesterday as links (and the week's first shared
    file in grey), the small loom of the last eight days with each day a button, then the week before on a line of its own */
 const bt=h('div',{cls:'cv-bt'},h('h2',{},'Before today'),h('p',{cls:'cv-bs'},lw,yd));sec.append(bt);
 const P8={kind:'week',from:t0-8*DAY,to:t0,end:t0,days:[...Array(8)].map((_,i)=>M(t0-(8-i)*DAY+DAY/2)),all:[],live:false},m8=mk(P8);
 if(m8.lanes.length){const hh=Math.min(64,8+m8.lanes.length*6),s8=CV.mini(m8,Wd,hh),bm=h('div',{cls:'cv-bm'});bm.style.height=(hh+30)+'px';
  for(const cl of CV.clock(m8,0,Wd,{gap:6}).cells){const yest=cl.day===M(t0-DAY/2),b=h('button',{cls:'cv-bd'+(yest?' cur':''),'aria-label':`Open ${W.dayFull(cl.day)}`,on:()=>place({kind:'day',from:cl.day})},Wd<560?W.dw(cl.day).charAt(0):yest?'Yesterday':W.dayShort(cl.day));D.at(b,cl.a,0,{w:Math.max(24,cl.b-cl.a)});bm.append(b)}
  s8.classList.add('cv-mini');s8.setAttribute('aria-hidden','true');bm.append(s8);bt.append(bm)}
 bt.append(h('p',{cls:'cv-older'},D.lnk('The week before',()=>place({kind:'week',from:wkP.from-7*DAY}))));
 return sec};
}
