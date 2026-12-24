'use strict';
/* What a day or a week came to: the model. From the sessions Huddle keeps (GET /api/sum: each session's beats, the files
   it changed and when, who was in it), cut to a period and a scope, into what the drawing needs:
   - tracks: the pieces of work. In one project a piece of work is the sessions that share a label (a branch or a task);
     for all projects it is a project; for one person it is each piece of work that person was in, in any project.
   - lanes: on each track, the people who worked in it, each with their sittings (stretches of work no more than 30
     minutes apart, within one day) and how hard their agent worked in each five minutes;
   - stitches (a file two people changed close together), asks (what a session asked another, and the answer),
     approvals (what an agent asked a person to allow), the files changed most, each person's hours.
   Everything here is counted from what Huddle keeps; nothing is estimated. This file moves into sum.js as it is. */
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
W.hours=ms=>Math.round(ms/3600000);
/* a sentence starts with a capital, except where it starts with a person's name: names are written as they chose them */
const cap=s=>{const w=String(s).split(/[\s\u2019',:.]/)[0];return HUD.draw.LOOK&&Object.hasOwn(HUD.draw.LOOK,w)&&w!==C.me()?s:s.charAt(0).toUpperCase()+s.slice(1)};W.cap=cap;
W.who=p=>p===C.me()?'you':p;W.Who=p=>p===C.me()?'You':p;W.whose=p=>p===C.me()?'your':`${p}\u2019s`;
W.base=f=>String(f).split('/').pop();
/* short names for files: the last part, and the folder too where two would read the same */
W.names=fs=>fs.map(f=>{const b=W.base(f);return fs.filter(g=>W.base(g)===b).length>1?String(f).split('/').slice(-2).join('/'):b});
W.count=n=>['no','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'][n]??String(n);

/* ---------- periods ---------- */
/* A day is local midnight to midnight. A week is Monday to Monday; the week that holds today runs to now. */
W.period=(kind,from,now)=>{if(kind==='day'){const a=M(from),b=M(a+DAY*1.5);return{kind,from:a,to:Math.min(b,now),end:b,days:[a],live:now<b}}
 let a=M(from);while(new Date(a).getDay()!==1)a=M(a-DAY/2);const days=[...Array(7)].map((_,i)=>M(a+i*DAY+DAY/2)),b=M(days[6]+DAY*1.5);
 return{kind,from:a,to:Math.min(b,now),end:b,days:days.filter(x=>x<now),all:days,live:now<b}};
/* when, said from now: today at 10:05, yesterday at 15:10, on Thursday at 11:00, on 30 November at 9:00 */
W.when=(t,now)=>{const d=W.dayLong(M(t),now);return`${d==='today'||d==='yesterday'?d:Math.round((M(now)-M(t))/DAY)<7?'on '+W.dow(t):'on '+W.dow(t)+' '+new Date(t).getDate()+' '+MON[new Date(t).getMonth()]} at ${C.hm(t)}`};
W.periodWords=(P,now)=>{const t0=M(now),wk=P.kind==='week';
 if(!wk){const n=W.dayLong(P.from,now);return{subject:n==='today'||n==='yesterday'?cap(n):W.dow(P.from),name:n==='today'||n==='yesterday'?cap(n):W.dayFull(P.from),short:n==='today'?'today':n==='yesterday'?'yesterday':`on ${W.dow(P.from)}`,date:W.dayFull(P.from)}}
 const thisW=P.from<=t0&&t0<P.end,lastW=P.end===M(t0-(new Date(t0).getDay()+6)%7*DAY+DAY/2)||P.end===W.period('week',t0,now).from;
 const a=new Date(P.from),b=new Date(P.end-DAY);const range=a.getMonth()===b.getMonth()?`${a.getDate()} to ${b.getDate()} ${MON[b.getMonth()]}`:`${a.getDate()} ${MON[a.getMonth()]} to ${b.getDate()} ${MON[b.getMonth()]}`;
 return{subject:thisW?'This week':lastW?'Last week':`The week of ${a.getDate()} ${MON[a.getMonth()]}`,name:thisW?'This week':lastW?'Last week':`The week of ${a.getDate()} ${MON[a.getMonth()]}`,short:thisW?'this week':lastW?'last week':`the week of ${a.getDate()} ${MON[a.getMonth()]}`,date:thisW?`${range}, so far`:range}};

/* ---------- the model ---------- */
/* d: {sessions, overlaps, messages, asked, kept_from, keep_days, overlap_minutes, now, project?}, scope: {kind:
   'project'|'all'|'person', project, person, projects: {name: d}} */
W.make=(src,scope,P,o={})=>{const now=src.now,me=C.me();
 const inP=t=>t>=P.from&&t<P.to;
 /* the sessions of the scope, each held to the period */
 let pool=[];
 if(scope.kind==='all')for(const[pn,pd]of Object.entries(scope.projects))pool.push(...pd.sessions.map(s=>({...s,project:pn})));
 else if(scope.kind==='person')for(const[pn,pd]of Object.entries(scope.projects))pool.push(...pd.sessions.filter(s=>s.person===scope.person||s.with.some(w=>w.person===scope.person)).map(s=>({...s,project:pn})));
 else pool=src.sessions.map(s=>({...s,project:scope.project}));
 const sess=pool.map(s=>({...s,next:(s.beats.find(([t])=>t>=P.to)||[])[0],beats:s.beats.filter(([t])=>inP(t)&&t>=src.kept_from),with:s.with.map(w=>({...w,from:Math.max(w.from,P.from,src.kept_from),to:Math.min(w.to,P.to)})).filter(w=>w.to>w.from),changes:s.changes.filter(c=>inP(c[0])&&c[0]>=src.kept_from)})).filter(s=>s.beats.length||s.with.length);
 /* tracks */
 const key=s=>scope.kind==='all'?s.project:scope.kind==='person'?s.project+'/'+s.label:s.label;
 const T=new Map();
 for(const s of sess){const k=key(s);if(!T.has(k))T.set(k,{key:k,label:scope.kind==='all'?s.project:s.label,project:s.project,text:scope.kind==='all'?'':s.text,repo:s.repo,sessions:[],lanes:new Map()});const t=T.get(k);t.sessions.push(s);
  const lane=p=>{if(!t.lanes.has(p))t.lanes.set(p,{person:p,beats:new Map(),guest:[],sits:[],ms:0});return t.lanes.get(p)};
  const L=lane(s.person);for(const[b,n]of s.beats)L.beats.set(b,(L.beats.get(b)||0)+n);
  for(const w of s.with){const G=lane(w.person);G.guest.push(w)}}
 const tracks=[...T.values()].map(t=>{
  const lanes=[...t.lanes.values()];
  for(const L of lanes){/* sittings: beats no more than 30 minutes apart, on one day */
   const bs=[...L.beats].sort((a,b)=>a[0]-b[0]);let cur=null;
   for(const[b,n]of bs){if(cur&&b-cur.to<=SIT&&M(b)===M(cur.from))cur.to=b+STEP,cur.beats.push([b,n]);else{cur={from:b,to:b+STEP,beats:[[b,n]],own:true};L.sits.push(cur)}}
   for(const g of L.guest){L.sits.push({from:g.from,to:g.to,beats:[],guest:true,drove:g.drove})}
   L.sits.sort((a,b)=>a.from-b.from);
   /* time present: the sittings joined where they overlap */
   const iv=L.sits.map(x=>[x.from,x.to]).sort((a,b)=>a[0]-b[0]),mg=[];for(const[a,b]of iv){const l=mg.at(-1);if(l&&a<=l[1])l[1]=Math.max(l[1],b);else mg.push([a,b])}
   L.ms=mg.reduce((n,[a,b])=>n+(b-a),0);L.first=mg[0]?.[0];L.last=mg.at(-1)?.[1];L.max=Math.max(0,...bs.map(x=>x[1]));L.host=bs.length>0;
   L.drove=L.sits.some(x=>x.guest&&x.drove)}
  lanes.sort((a,b)=>b.ms-a.ms);
  const first=Math.min(...lanes.map(l=>l.first)),last=Math.max(...lanes.map(l=>l.last));
  /* work that went on after the period: it did not end in it */
  const nx=t.sessions.map(s=>s.next).filter(Boolean),goesOn=P.live||!nx.length?null:Math.min(...nx);
  const ended=!goesOn&&t.sessions.every(s=>s.ended||s.last<P.to-40*60000)&&!(P.live&&last>now-40*60000);
  const fm=new Map();for(const s of t.sessions)for(const[,p,f]of s.changes){const e=fm.get(f)||{file:f,n:0,by:{}};e.n++;e.by[p]=(e.by[p]||0)+1;fm.set(f,e)}
  const files=[...fm.values()].sort((a,b)=>b.n-a.n||a.file.localeCompare(b.file));
  const endedAt=Math.max(...t.sessions.map(s=>s.last)),agents=[...new Set(t.sessions.map(s=>s.agent))];
  return{...t,lanes,first,last,ended:ended&&!(src.cut&&t.sessions.some(s=>s.last>src.cut)),cutOff:!!(src.cut&&t.sessions.some(s=>s.last>src.cut)),goesOn:src.cut?null:goesOn,endedAt:Math.min(endedAt,P.to),files,ms:lanes.reduce((n,l)=>n+l.ms,0),agents,
   openBefore:t.sessions.some(s=>s.first<P.from&&s.first>=src.kept_from-99*DAY),beganBefore:t.sessions.some(s=>s.first<Math.max(P.from,src.kept_from))}});
 tracks.sort((a,b)=>a.first-b.first||b.ms-a.ms);
 /* people: hours over the period, and the pieces of work they were in */
 const pm=new Map();for(const t of tracks)for(const L of t.lanes){const e=pm.get(L.person)||{person:L.person,ms:0,tracks:[],days:new Map(),sits:[]};
  e.ms+=L.ms;e.tracks.push({t,ms:L.ms});for(const x of L.sits){const dd=M(x.from);e.days.set(dd,(e.days.get(dd)||0)+(x.to-x.from));e.sits.push({...x,track:t})}pm.set(L.person,e)}
 const people=[...pm.values()].sort((a,b)=>b.ms-a.ms||a.person.localeCompare(b.person));for(const p of people){p.tracks.sort((a,b)=>b.ms-a.ms);p.sits.sort((a,b)=>a.from-b.from)}
 /* stitches, asks and approvals of the period, held to the tracks drawn */
 const trackOf=(p,label,proj)=>tracks.find(t=>(scope.kind==='all'?t.project===proj:t.label===label&&(!proj||t.project===proj))&&t.lanes.some(l=>l.person===p));
 const srcs=scope.kind==='project'?[[scope.project,src]]:Object.entries(scope.projects);
 const stitches=[],asks=[],approvals=[];
 for(const[pn,pd]of srcs){
  for(const o2 of pd.overlaps||[]){if(!inP(o2.at)||o2.at<src.kept_from)continue;const A=trackOf(o2.a.person,o2.a.label,pn),B=trackOf(o2.b.person,o2.b.label,pn);if(!A||!B)continue;if(scope.kind==='person'&&o2.a.person!==scope.person&&o2.b.person!==scope.person)continue;stitches.push({...o2,A,B,project:pn})}
  for(const m of pd.messages||[]){if(!inP(m.at)||m.at<src.kept_from)continue;const A=trackOf(m.from.person,m.from.label,pn),B=trackOf(m.to.person,m.to.label,pn);if(!A||!B)continue;if(scope.kind==='person'&&m.from.person!==scope.person&&m.to.person!==scope.person)continue;asks.push({...m,A,B,project:pn,answered:!!m.answer&&m.answer.at<=now})}
  for(const r of pd.asked||[]){if(!inP(r.at)||r.at<src.kept_from)continue;const A=trackOf(r.person,r.where,pn);if(!A)continue;if(scope.kind==='person'&&r.person!==scope.person&&r.by!==scope.person)continue;approvals.push({...r,A,project:pn})}}
 /* The order of the tracks: by when they began, except where a stitch or a question joins two tracks that are far
    apart: then the order that keeps joined tracks closest, at a small price for each pair out of time order. */
 if(tracks.length>2&&tracks.length<=8&&(stitches.length||asks.length)){const links=[...stitches.map(s=>[s.A,s.B]),...asks.map(a=>[a.A,a.B])],n=tracks.length,idx=new Map(tracks.map((t,i)=>[t,i]));
  let best=null,bc=1e9;const perm=[...Array(n).keys()],used=Array(n).fill(false),cur=[];
  const cost=p=>{const pos=new Map(p.map((k,i)=>[k,i]));let c=0;for(const[a,b]of links)c+=Math.abs(pos.get(idx.get(a))-pos.get(idx.get(b)));for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(p[i]>p[j])c+=.35;return c};
  const rec=()=>{if(cur.length===n){const c=cost(cur);if(c<bc-1e-9){bc=c;best=[...cur]}return}for(let k=0;k<n;k++)if(!used[k]){used[k]=true;cur.push(k);rec();cur.pop();used[k]=false}};rec();
  const re=best.map(k=>tracks[k]);tracks.length=0;tracks.push(...re)}
 if(tracks.length>8&&(stitches.length||asks.length)){const links=[...stitches.map(s=>[s.A,s.B]),...asks.map(a=>[a.A,a.B])].filter(([a,b])=>a&&b&&a!==b);
  for(const[a,b]of links){const i=tracks.indexOf(a),j=tracks.indexOf(b),[p,q]=i<j?[i,j]:[j,i];if(q-p<=1)continue;const[t]=tracks.splice(q,1);tracks.splice(p+1,0,t)}}
 /* files changed most, over every track */
 const fm=new Map();for(const t of tracks)for(const s of t.sessions)for(const[at,p,f]of s.changes){const e=fm.get(f)||{file:f,n:0,by:{},at:[]};e.n++;e.by[p]=(e.by[p]||0)+1;e.at.push([at,p]);fm.set(f,e)}
 const files=[...fm.values()].sort((a,b)=>b.n-a.n||a.file.localeCompare(b.file));
 const total=people.reduce((n,p)=>n+p.ms,0);
 /* what is not known: before what this computer keeps, and (a week) the days still to come */
 const unknown=src.kept_from>P.from?{until:Math.min(src.kept_from,P.to),all:src.kept_from>=P.to}:null;
 return{P,scope,now,tracks,people,stitches,asks,approvals,files,filesChanged:files.length,total,unknown,keep_days:src.keep_days,kept_from:src.kept_from,overlap_minutes:src.overlap_minutes,cut:src.cut||null,team:o.team||[]}};
}
