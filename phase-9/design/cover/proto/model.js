'use strict';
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
W.dir=f=>{const a=String(f).split('/');return a.length>1?a.slice(0,-1).join('/')+'/':''};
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
/* src: {sessions, overlaps, messages, asked, kept_from, keep_days, overlap_minutes, now, cut?}; scope: {kind:
   'project'|'all'|'person', project, person, projects: {name: d}} */
W.make=(src,scope,P,o={})=>{const now=src.now,me=C.me(),kept=src.kept_from;
 const inP=t=>t>=P.from&&t<P.to&&t>=kept;
 let pool=[];
 if(scope.kind==='all')for(const[pn,pd]of Object.entries(scope.projects))pool.push(...pd.sessions.map(s=>({...s,project:pn})));
 else if(scope.kind==='person')for(const[pn,pd]of Object.entries(scope.projects))pool.push(...pd.sessions.filter(s=>s.person===scope.person||s.with.some(w=>w.person===scope.person)).map(s=>({...s,project:pn})));
 else pool=src.sessions.map(s=>({...s,project:scope.project}));
 const sess=pool.map(s=>({...s,next:(s.beats.find(([t])=>t>=P.to)||[])[0],before:s.first<Math.max(P.from,kept),beats:s.beats.filter(([t])=>inP(t)),
  with:s.with.map(w=>({...w,from:Math.max(w.from,P.from,kept),to:Math.min(w.to,P.to,src.cut||Infinity)})).filter(w=>w.to>w.from),changes:s.changes.filter(c=>inP(c[0]))})).filter(s=>s.beats.length||s.with.length);
 /* the lanes */
 const key=s=>scope.kind==='all'?s.project:scope.kind==='person'?s.project+'/'+s.label:s.label;
 const T=new Map();
 for(const s of sess){const k=key(s);if(!T.has(k))T.set(k,{key:k,label:scope.kind==='all'?s.project:s.label,project:s.project,text:scope.kind==='all'?'':s.text,sessions:[],by:new Map()});const t=T.get(k);t.sessions.push(s);
  const who=p=>{if(!t.by.has(p))t.by.set(p,{person:p,beats:new Map(),guest:[],sits:[],ms:0});return t.by.get(p)};
  const L=who(s.person);for(const[b,n]of s.beats)L.beats.set(b,(L.beats.get(b)||0)+n);
  for(const w of s.with)who(w.person).guest.push({...w,host:s.person})}
 const lanes=[...T.values()].map(t=>{
  const people=[...t.by.values()];
  for(const L of people){
   const bs=[...L.beats].sort((a,b)=>a[0]-b[0]);let cur=null;
   for(const[b,n]of bs){if(cur&&b-cur.to<=SIT&&M(b)===M(cur.from)){cur.to=b+STEP;cur.beats.push([b,n])}else{cur={from:b,to:b+STEP,beats:[[b,n]],person:L.person};L.sits.push(cur)}}
   for(const g of L.guest)L.sits.push({from:g.from,to:g.to,beats:[],guest:true,drove:g.drove,host:g.host,person:L.person});
   L.sits.sort((a,b)=>a.from-b.from);
   const mg=[];for(const x of[...L.sits].sort((a,b)=>a.from-b.from)){const l=mg.at(-1);if(l&&x.from<=l[1])l[1]=Math.max(l[1],x.to);else mg.push([x.from,x.to])}
   L.ms=mg.reduce((n,[a,b])=>n+(b-a),0);L.first=mg[0]?.[0];L.last=mg.at(-1)?.[1];L.host=bs.length>0;L.drove=L.sits.some(x=>x.guest&&x.drove);L.watched=L.sits.some(x=>x.guest&&!x.drove)}
  /* hosts first by their hours, each guest right under the host they joined */
  const hosts=people.filter(p=>p.host).sort((a,b)=>b.ms-a.ms),guests=people.filter(p=>!p.host);
  const order=[];for(const hh of hosts){order.push(hh);for(const g of guests.filter(g=>g.guest[0]?.host===hh.person))order.push(g)}for(const g of guests)if(!order.includes(g))order.push(g);
  order.forEach((p,i)=>p.slot=i);
  const mg=[];for(const x of people.flatMap(p=>p.sits).sort((a,b)=>a.from-b.from)){const l=mg.at(-1);if(l&&x.from<=l[1])l[1]=Math.max(l[1],x.to);else mg.push([x.from,x.to])}
  const first=mg[0][0],last=mg.at(-1)[1];
  const nx=t.sessions.map(s=>s.next).filter(Boolean),goesOn=P.live||!nx.length||src.cut?null:Math.min(...nx);
  const files=new Map();for(const s of t.sessions)for(const[,p,f]of s.changes)files.set(f,(files.get(f)||0)+1);
  return{...t,people:order,first,last,goesOn,live:P.live&&last>now-40*60000,files:[...files].sort((a,b)=>b[1]-a[1]).map(x=>x[0]),
   ms:people.reduce((n,l)=>n+l.ms,0),span:mg.reduce((n,[a,b])=>n+(b-a),0),began:t.sessions.some(s=>s.before),cutOff:!!(src.cut&&t.sessions.some(s=>s.last>src.cut))}});
 lanes.sort((a,b)=>b.ms-a.ms||a.first-b.first);
 /* people: one path each, through the lanes, in time order */
 const pm=new Map();for(const t of lanes)for(const L of t.people){const e=pm.get(L.person)||{person:L.person,ms:0,lanes:[],sits:[],iv:[]};
  e.lanes.push({t,ms:L.ms,drove:L.drove,watched:L.watched,host:L.host});for(const x of L.sits)e.sits.push({...x,lane:t,slot:L.slot});pm.set(L.person,e)}
 const people=[...pm.values()];
 for(const p of people){p.sits.sort((a,b)=>a.from-b.from);const mg=[];for(const x of p.sits){const l=mg.at(-1);if(l&&x.from<=l[1])l[1]=Math.max(l[1],x.to);else mg.push([x.from,x.to])}
  p.ms=mg.reduce((n,[a,b])=>n+(b-a),0);p.lanes.sort((a,b)=>b.ms-a.ms);p.last=p.sits.at(-1);p.days=new Set(p.sits.map(x=>M(x.from))).size}
 people.sort((a,b)=>b.ms-a.ms||a.person.localeCompare(b.person));
 /* stitches and asks, held to the lanes drawn */
 const laneOf=(p,label,proj)=>lanes.find(t=>(scope.kind==='all'?t.project===proj:t.label===label&&(!proj||t.project===proj))&&t.people.some(l=>l.person===p));
 const srcs=scope.kind==='project'?[[scope.project,src]]:Object.entries(scope.projects);
 const stitches=[],asks=[];
 const mine=x=>scope.kind!=='person'||x.includes(scope.person);
 for(const[pn,pd]of srcs){
  for(const s of pd.overlaps||[]){if(!inP(s.at))continue;const A=laneOf(s.a.person,s.a.label,pn),B=laneOf(s.b.person,s.b.label,pn);if(!A||!B||!mine([s.a.person,s.b.person]))continue;stitches.push({...s,A,B,project:pn,mins:Math.round(Math.abs(s.b.at-s.a.at)/60000)})}
  for(const m of pd.messages||[]){if(!inP(m.at))continue;const A=laneOf(m.from.person,m.from.label,pn),B=laneOf(m.to.person,m.to.label,pn)||null;if(!A||!mine([m.from.person,m.to.person]))continue;
   const answered=!!m.answer&&m.answer.at<=now&&(!src.cut||m.answer.at<src.cut);
   asks.push({kind:'question',at:m.at,from:m.from.person,A,to:m.to.person,B,label:m.to.label,body:m.body,held:m.held,answer:answered?m.answer:null,
    end:answered?'dot':m.to.person===me?'wait':'ring',by:answered?m.answer.person:m.to.person,project:pn})}
  for(const r of pd.asked||[]){if(!inP(r.at))continue;const A=laneOf(r.person,r.where,pn);if(!A||!mine([r.person,r.by]))continue;
   asks.push({kind:'approval',at:r.at,from:r.person,A,to:r.by||null,B:null,summary:r.summary,tool:r.tool,note:r.note||null,answer:r.answer,
    end:r.answer==='allowed'?'dot':r.answer==='refused'?'cut':'ring',by:r.by||null,project:pn})}}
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
 return{P,scope,now,lanes,people,stitches,asks,files,total,unknown,keep_days:src.keep_days,kept_from:kept,overlap_minutes:src.overlap_minutes,cut:src.cut||null,team:o.team||[]}};
}
