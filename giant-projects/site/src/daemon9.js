'use strict';
/* What the design adds to Huddle on this computer (parts/DESIGN.md section 9), standing in for the daemon: it reads only
   what one computer holds (teammates' events with paths, your own history, your checkout's git log), works it out with
   where.js (rule.js, the same rule the page uses), and answers in the shapes the design names:
   GET /api/view gains, per teammate session, `near` (the files of yours it changed, each with when you last changed it),
   and `busy`, `held`; GET /api/find, /api/folder, /api/away and /api/theirs are new. Nothing here is the page's. */
const D9=(()=>{
const MIN=60000,DAY=86400000,R=WHERE;
let C=null;
/* the store: every session this computer holds, with its turns' files and times (ms) */
function store(I){if(C&&C.at===I.W())return C;const W=I.W(),d=PROTO.W0?.data,mid=new Date();mid.setHours(0,0,0,0);const T=m=>mid.getTime()+m*MIN;
 let all;
 if(d){all=d.sessions.filter(s=>s.start<d.now).map(s=>({id:s.id,label:s.label,who:s.who,agent:s.agent,repo:d.repo,start:T(s.start),end:s.end==null||s.end>d.now?null:T(s.end),
  turns:s.turns.filter(q=>q[0]<=d.now).map(q=>({at:T(q[0]),files:q[1].map(i=>d.files[i])}))}))}
 else all=W.sessions.map(s=>({id:s.id,label:s.label,who:s.person,agent:s.agent,repo:s.repo,start:s.start,end:s.end,turns:[{at:s.start+(Math.max(1,(s.end||Date.now())-s.start))/2,files:s.files||[]}]}));
 /* the folders a world's teammate added during the day (the prototype's "a teammate changes one of your files") */
 for(const x of W.added9||[]){const s=all.find(z=>z.id===x.id);if(s)s.turns.push({at:x.at,files:[x.path]})}
 C={at:W,all,data:d,T};return C}
const filesOf=s=>[...new Set(s.turns.flatMap(t=>t.files))];
const lastMine=(st,me,f)=>Math.max(...st.all.filter(s=>s.who===me).flatMap(s=>s.turns.filter(t=>t.files.includes(f)).map(t=>t.at)));
function memory(st,me,now=Date.now()){return R.memory(st.all.filter(s=>s.who===me).flatMap(s=>s.turns),now)}
/* busy: 3 or more other people with a session on one day of the last 14 (people, not sessions) */
function busy(st,me){const mid=new Date();mid.setHours(0,0,0,0);const day=t=>Math.floor((t-mid.getTime())/DAY),by=new Map;
 for(const s of st.all){if(s.who===me)continue;const k=day(s.start);if(!by.has(k))by.set(k,new Set);by.get(k).add(s.who)}
 const days=[...by].map(([d,p])=>({day:d,people:p}));/* the state this computer keeps (lastBusy) is not in the prototype: every look is its first; ?first=1 says today is the first busy day */const b=R.busy(days,{lastBusy:null},0);
 return{on:b.busy,first:b.busy&&!!PROTO.first}}
/* what this computer holds: from when, and whose computers were away (made up for the twenty: see REAL.md) */
function held(st,me){/* ?held=1: this computer has held the project for 5 days (Huddle set up on it then; made up, to show the line) */if(PROTO.q?.get('held')==='1'){const mid=new Date();mid.setHours(0,0,0,0);return{from:mid.getTime()-5*DAY+9*36e5,away:[]}}const H=PROTO.held;if(!H)return{from:Math.min(...st.all.map(s=>s.start)),away:[]};return H}
/* ONE meaning of near (LEAD3 1, 2), used by the day, the folder page, the session, the turn, the band and Find. In order:
   (a) same: a file both of you changed today; (b) here: both of you working now (live sessions) in one folder, said by its
   whole path with everything under it, the deepest folder you share, and never a folder too wide to mean anything
   (where.js wide); (c) lately: a file you changed in the 14 days held. A turn of over 40 files makes nothing near, on
   either side, and common ground never does. The strongest reason is the one said. */
const counted=s=>[...new Set(s.turns.filter(t=>t.files.length<=R.WIDE).flatMap(t=>t.files))].filter(f=>!R.shared(f));
const isLive=s=>s.end==null;
function allHeld(st){if(st._all)return st._all;const out=new Set;for(const s of st.all)for(const f of counted(s))out.add(f);return st._all=out}
function nearOf(st,me,x,mine,lead){const mid=new Date();mid.setHours(0,0,0,0);const m0=mid.getTime(),now=Date.now();
 const own=st.all.filter(s=>s.who===me),theirs=counted(x);if(!theirs.length||lead)return null;
 /* (a) a file both changed today, in turns of 40 files or fewer */
 const today=new Map;for(const s of own)for(const t of s.turns){if(t.at<m0||t.at>now||t.files.length>R.WIDE)continue;for(const f of t.files)if(!R.shared(f))today.set(f,{session:s.id,label:s.label,live:isLive(s),at:t.at})}
 const same=theirs.filter(f=>today.has(f)).map(f=>({path:f,...today.get(f)}));
 if(same.length)return{kind:'same',files:same,strength:3};
 /* (b) both working now in one folder */
 if(isLive(x)){let best=null;for(const s of own.filter(isLive))for(const g of counted(s))for(const f of theirs){const d=R.common(f,g);if(R.wide(d,allHeld(st)))continue;/* the deepest folder; of folders as deep, the one both changed most in (lead, after round 5) */const dp=d.split('/').length,k=Math.min(theirs.filter(z=>z.startsWith(d+'/')).length,counted(s).filter(z=>z.startsWith(d+'/')).length);if(!best||dp>best.dp||dp===best.dp&&k>best.k)best={dir:d,dp,k,session:s.id,label:s.label,file:f}}
  if(best){const n=theirs.filter(f=>f.startsWith(best.dir+'/')).length;return{kind:'here',...best,n,strength:2}}}
 /* (c) a file you changed lately */
 const lately=theirs.filter(f=>mine.has(f)).map(f=>({path:f,mine_at:lastMine(st,me,f)}));
 if(lately.length)return{kind:'lately',files:lately.sort((p,q)=>q.mine_at-p.mine_at),strength:1};
 return null}
function view(c,q,I,r){const st=store(I),me=c.person,v=r.view,lead=PROTO.q?.get('lead')==='1',mine=lead?new Set:memory(st,me);
 for(const s of v.sessions){if(s.person===me)continue;const x=st.all.find(z=>z.id===s.id);if(!x)continue;s.near9=nearOf(st,me,x,mine,lead);
  /* the files of it that only a turn of over 40 files (yours or theirs) has in common with your work: said apart, never near */
  const big=new Set;for(const y of st.all.filter(z=>z.who===me))for(const t of y.turns)if(t.files.length>R.WIDE&&t.at>Date.now()-14*DAY)for(const f of t.files)big.add(f);
  s.near_sweep=s.near9?[]:filesOf(x).filter(f=>big.has(f)&&!R.shared(f))}
 /* your own sessions: which teammates' sessions of today share one of their files, by the same rule (turns of 40 files
    or fewer on both sides, no common ground). Session and Turn say "Look first" from this, so the two never disagree */
 for(const s of v.sessions){if(s.person!==me)continue;const x=st.all.find(z=>z.id===s.id);if(!x)continue;const fs=new Set(counted(x));s.look9=[];
  for(const y of st.all){if(y.who===me||!(y.end==null||y.end>=new Date().setHours(0,0,0,0)))continue;const sh=counted(y).filter(f=>fs.has(f));if(sh.length)s.look9.push({session:y.id,person:y.who,label:y.label,live:isLive(y),files:sh})}}
 /* round 4: files of yours that teammates' sessions of today changed only in turns of over 40 files (theirs or yours):
    not near by the rule, but said beside Look first, so that "none" is never read as "nobody" */
 for(const s of v.sessions){if(s.person!==me)continue;const x=st.all.find(z=>z.id===s.id);if(!x)continue;const fs=new Set(filesOf(x).filter(f=>!R.shared(f)));s.lookWide9=[];
  for(const y of st.all){if(y.who===me||!(y.end==null||y.end>=new Date().setHours(0,0,0,0)))continue;const k=(s.look9||[]).find(e=>e.session===y.id);const sh=filesOf(y).filter(f=>fs.has(f)&&!(k&&k.files.includes(f)));
   if(sh.length){const big=Math.max(...y.turns.filter(t=>t.files.some(f=>sh.includes(f))).map(t=>t.files.length));s.lookWide9.push({session:y.id,person:y.who,label:y.label,live:isLive(y),files:sh,turn:big})}}}
 /* round 4: two teammates whose sessions of today (open now, or ended today) changed one same file, in turns of 40 files or fewer on both
    sides (LEAD3 1a and 3): what the lead's day leads with, and what a session that ended after midnight is shown for */
 {const m0=new Date().setHours(0,0,0,0),todayF=y=>{const o=new Map;for(const t of y.turns){if(t.files.length>R.WIDE)continue;for(const f of t.files)if(!R.shared(f))o.set(f,Math.max(o.get(f)||0,t.at))}return o};
  const day=st.all.filter(y=>y.end==null||y.end>=m0),tf=new Map(day.map(y=>[y.id,todayF(y)]));
  for(const s of v.sessions){const x=day.find(z=>z.id===s.id);if(!x)continue;s.meet9=[];const a=tf.get(x.id);
   for(const y of day){if(y.who===x.who)continue;const b=tf.get(y.id),fs=[...a.keys()].filter(f=>b.has(f));if(fs.length)s.meet9.push({session:y.id,person:y.who,label:y.label,live:isLive(y),end:y.end,files:fs.sort(),at:Math.max(...fs.map(f=>Math.max(a.get(f),b.get(f))))})}}}
 v.busy=busy(st,me);v.held=held(st,me);v.memory=mine.size;v.me_since=Math.min(...st.all.filter(s=>s.who===me).map(s=>s.start),Date.now());
 v.mylive=st.all.some(s=>s.who===me&&isLive(s));
 return r}
/* GET /api/find?q= : folders, files, sessions and people this computer holds, with what was searched */
function find(c,q,I){const st=store(I),me=c.person,qq=String(q.q||'').trim();if(qq.length<2)return{folders:[],files:[],sessions:[],people:[],held:held(st,me)};
 const entries=[],seen=new Set;for(const s of st.all)for(const t of s.turns)for(const f of t.files){const k=s.repo+'\0'+f;if(!seen.has(k)){seen.add(k);entries.push({repo:s.repo,path:f})}}
 const r=R.find(qq,entries);
 /* a folder answer, by its word: every folder of that name, with its paths */
 const byWord=new Map;for(const f of r.folders){const w=f.dir.split('/').pop();if(!byWord.has(w))byWord.set(w,[]);byWord.get(w).push(f)}
 const folders=[...byWord].map(([w,fs])=>({word:w,folders:fs}));
 const files=r.files.map(f=>{let best=null;for(const s of st.all)for(const t of s.turns)if(t.files.includes(f.path)&&(!best||t.at>best.at))best={at:t.at,session:s.id,label:s.label,who:s.who};return{...f,...best}}).sort((a,b)=>b.at-a.at);
 /* sessions: by their name, and by the paths they changed (a word in a folder's or a file's name), with how many of
    their files the word is in; newest first, each with its day and its person */
 /* round 5: a session's files match as Find's Files and Folders do: the words of the query, in order, within one folder's
    name or the file's name (bulk.go is bulk.go and backend_bulk.go, not backend_bulk_blob_test.go) */
 const ws=R.words(qq),run=w=>{for(let i=0;i+ws.length<=w.length;i++)if(ws.every((x,j)=>w[i+j].startsWith(x)))return true;return false},hitP=p=>p.split('/').some(sg=>run(R.words(sg)));
 const sessions=st.all.map(s=>{const byName=hitP(s.label||''),fs=new Set;for(const t of s.turns)for(const f of t.files)if(hitP(f))fs.add(f);return(byName||fs.size)?{id:s.id,label:s.label,who:s.who,start:s.start,end:s.end,byName,n:fs.size,nfiles:filesOf(s).length,file:[...fs][0]||null}:null}).filter(Boolean).sort((a,b)=>b.start-a.start);
 const people=[...new Set(st.all.map(s=>s.who))].filter(p=>p.startsWith(qq.toLowerCase()));
 return{folders,files,sessions,people,held:held(st,me)}}
/* GET /api/folder?repo=&dir= : who works here now, who knows it, what changed here while you were away. "Here" counts
   the same files near counts (turns of 40 files or fewer, no common ground), so the page and the day never disagree. */
function folder(c,q,I){const st=store(I),me=c.person,d=st.data,dir=String(q.dir||''),under=f=>dir===''||f.startsWith(dir+'/');
 const mid=new Date();mid.setHours(0,0,0,0);const m0=mid.getTime();
 const day=st.all.filter(s=>s.end==null||s.end>=m0);
 const today=day.map(s=>({id:s.id,who:s.who,here:counted(s).filter(under),all:filesOf(s).filter(under).length})).filter(x=>x.here.length);
 const swept=day.filter(s=>!today.some(x=>x.id===s.id)&&filesOf(s).some(under)).map(s=>({id:s.id,who:s.who,label:s.label,n:filesOf(s).filter(under).length}));
 /* teammates who changed it in the days held: each with their latest session here, what and when; latest first */
 /* (who knows it is not near: a file many people change still says who worked here, so only lockfiles and the like are left out; round 4) */const known=f=>{const k=R.shared(f);return!k||k==='common'};
 /* round 5: a sweep through here (over 40 files, fewer than half of them here) does not make its person one who knows it,
    and the page's Before today says the same of it; each person counts their sessions here */
 const sweepHere=s=>{const all=filesOf(s);return all.length>R.WIDE&&all.filter(under).length*10<all.length};
 const latest=new Map,nses=new Map;for(const s of st.all){if(s.who===me||sweepHere(s))continue;let hit=false;for(const t of s.turns){if(t.files.length>R.WIDE)continue;const fs=t.files.filter(f=>under(f)&&known(f));if(!fs.length)continue;hit=true;const e=latest.get(s.who);if(!e||t.at>e.at)latest.set(s.who,{who:s.who,at:t.at,session:s.id,label:s.label,file:fs[0],live:isLive(s)})}if(hit)nses.set(s.who,(nses.get(s.who)||0)+1)}
 for(const[w,e]of latest)e.n=nses.get(w)||1;
 let git=null,owners=null,docs=[];
 if(d){const log=[];for(const[t,who,ds]of d.gitlog)if(ds.some(i=>d.dirs[i]===dir||d.dirs[i].startsWith(dir+'/')||dir===''))log.push({who,at:st.T(t)});
  const myGit=me.charAt(0).toUpperCase()+me.slice(1)+' ';git=R.regulars(log,[...new Set(log.map(x=>x.who))].find(w=>w.startsWith(myGit)),Date.now());
  const team=new Set(I.W().teams.acme.people.map(p=>p.name));
  for(const g of git){const k=g.who.split(' ')[0].toLowerCase();g.person=team.has(k)?k:null}
  for(let p=dir;;p=p.includes('/')?p.slice(0,p.lastIndexOf('/')):''){if(d.owners[p]){owners=d.owners[p];break}if(!p)break}
  docs=(d.docs[dir]||[]).map(b=>(dir?dir+'/':'')+b)}
 /* while you were away: since your last session ended, if that was two days or more before today */
 let away=null;const own=st.all.filter(s=>s.who===me&&s.start<m0),last=own.length?Math.max(...own.map(s=>s.end||s.start)):null;
 if(last!=null&&last<=m0-DAY&&!st.all.some(s=>s.who===me&&s.start>=m0)){const mine=R.memory(own.flatMap(s=>s.turns),last),by=new Map;
  for(const s of st.all){if(s.who===me)continue;for(const t of s.turns){if(t.at<last||t.files.length>R.WIDE)continue;for(const f of t.files){if(!under(f)||R.shared(f))continue;if(!by.has(s.who))by.set(s.who,{who:s.who,files:new Set,yours:new Set,session:s.id,label:s.label,at:t.at});const e=by.get(s.who);e.files.add(f);if(mine.has(f))e.yours.add(f);if(t.at>e.at){e.at=t.at;e.session=s.id;e.label=s.label}}}}
  away={since:last,people:[...by.values()].map(e=>({...e,files:[...e.files],yours:[...e.yours]})).sort((a,b)=>b.yours.length-a.yours.length||b.at-a.at)}}
 /* before today: the sessions of the days held that changed files here, the latest first (round 4: the page no longer stops halfway) */
 const past=st.all.filter(s=>s.end!=null&&s.end<m0).map(s=>({id:s.id,who:s.who,label:s.label,start:s.start,end:s.end,n:filesOf(s).filter(under).length,nf:filesOf(s).length})).filter(x=>x.n).sort((a,b)=>b.end-a.end).map(x=>({...x,sweep:x.nf>R.WIDE&&x.n*10<x.nf}));
 return{repo:q.repo,dir,wide:R.wide(dir,allHeld(st)),today,swept,past,lately:[...latest.values()].sort((a,b)=>b.at-a.at),git,owners,docs,checkout:!!d,held:held(st,me),away}}
/* GET /api/away : since your last session ended two or more days before, the teammates' sessions that changed your files */
function away(c,q,I){const st=store(I),me=c.person,mid=new Date();mid.setHours(0,0,0,0);const own=st.all.filter(s=>s.who===me&&s.start<mid.getTime());
 const last=Math.max(...own.map(s=>s.end||s.start));if(!own.length||last>mid.getTime()-DAY)return{away:null};
 const mine=R.memory(own.flatMap(s=>s.turns),last),hits=[];
 for(const s of st.all){if(s.who===me)continue;for(const t of s.turns){if(t.at<last||t.files.length>R.WIDE)continue;for(const f of t.files)if(mine.has(f)&&!R.shared(f))hits.push({path:f,who:s.who,at:t.at,session:s.id,label:s.label,start:s.start,end:s.end,nfiles:filesOf(s).length})}}
 const byF=new Map,all=new Map;for(const h of hits){if(!byF.has(h.path)||byF.get(h.path).at<h.at)byF.set(h.path,h);if(!all.has(h.path))all.set(h.path,new Set);all.get(h.path).add(h.who)}for(const[f,h]of byF)h.everyone=[...all.get(f)];
 const seen=new Set,every=hits.filter(h=>{const k=h.session+'\0'+h.path;if(seen.has(k))return false;seen.add(k);return true});
 /* round 5: files of yours that teammates changed since, but only in turns of over 40 files or as common ground: counted, to be said */
 const skip=new Set;for(const s of st.all){if(s.who===me)continue;for(const t of s.turns){if(t.at<last)continue;for(const f of t.files)if(!byF.has(f)&&(mine.has(f)||R.memory(own.flatMap(s=>s.turns.map(q=>({...q,files:q.files}))),last).has(f)))skip.add(f)}}
 {const all14=new Set(own.flatMap(s=>s.turns.filter(t=>t.at>=last-14*DAY).flatMap(t=>t.files)));for(const s of st.all){if(s.who===me)continue;for(const t of s.turns)if(t.at>=last)for(const f of t.files)if(all14.has(f)&&!byF.has(f))skip.add(f)}}
 return{away:{since:last,files:[...byF.values()].sort((a,b)=>b.at-a.at),all:every,skipped:skip.size,held:held(st,me)}}}
function past(c,path,r,I){const W=I.W(),H=held(store(I),c.person),hist=W.hist||[];
 const real=x=>hist.find(h=>h.person===x.person&&h.start===(x.start??x.first0)&&h.end===(x.end??x.last0));
 if(path==='/api/team/days'){r.sessions=r.sessions.filter(x=>x.start>=H.from).map(x=>{const h=hist.find(z=>z.person===x.person&&z.start===x.start&&z.end===x.end);return h?{...x,label:h.world.label,agent:h.world.agent}:x});r.from=Math.max(r.from,H.from);return r}
 const fix=b=>{if(!b||!b.sessions)return;const from=r.from,to=r.to;
  b.sessions=b.sessions.filter(x=>{const h=hist.find(z=>z.person===x.person&&Math.max(z.start,from)===x.first&&z.end>=x.last-1);return !h||h.start>=H.from}).map(x=>{const h=hist.find(z=>z.person===x.person&&Math.max(z.start,from)===x.first&&z.end>=x.last-1);if(!h)return x;
   const ts=h.world.turns.filter(([t])=>t>=from&&t<to),ed=new Map;for(const[,fs]of ts)for(const f of fs)ed.set(f,(ed.get(f)||0)+1);
   return{...x,label:h.world.label,agent:h.world.agent,text:null,edited:[...ed],changes:ts.flatMap(([t,fs])=>fs.map(f=>[t,x.person,f])),prompts:h.world.turns.length,tools:null,by_class:null,commands:null}});
  const by=new Map;for(const x of b.sessions)for(const[t,w,f]of x.changes||[]){if(!by.has(f))by.set(f,{file:f,repo:b.repos?.[0]||'',by:{},total:0,at:[]});const e=by.get(f);e.by[w]=(e.by[w]||0)+1;e.total++;e.at.push([t,w])}
  b.files=[...by.values()].sort((a,b)=>b.total-a.total).slice(0,12);b.files_changed=by.size};
 if(r.projects)for(const k in r.projects)fix(r.projects[k]);if(r.sessions)fix(r);return r}
/* GET /api/theirs?session= : a teammate's session as this computer holds it: its paths, each with when it was changed */
function theirs(c,q,I){const st=store(I),s=st.all.find(z=>z.id===q.session);if(!s)return{error:'This computer holds nothing of that session.'};
 /* round 5: Look first by the one rule the owner's Session uses (LEAD3 9): other people's sessions of today, the viewer's
    among them, that changed one of its files, in turns of 40 files or fewer on both sides, no common ground */
 const m0=new Date().setHours(0,0,0,0),fs=new Set(counted(s)),look=[];
 for(const y of st.all){if(y.who===s.who||!(y.end==null||y.end>=m0))continue;const sh=counted(y).filter(f=>fs.has(f));if(sh.length)look.push({session:y.id,person:y.who,label:y.label,live:isLive(y),files:sh.sort()})}
 look.sort((a,b)=>(b.person===c.person)-(a.person===c.person)||b.files.length-a.files.length);
 return{id:s.id,label:s.label,who:s.who,agent:s.agent,repo:s.repo,start:s.start,end:s.end,turns:s.turns.map(t=>({at:t.at,files:t.files})),look}}
return{get(c,path,q,I){if(path==='/api/find')return find(c,q,I);if(path==='/api/folder')return folder(c,q,I);if(path==='/api/away')return away(c,q,I);if(path==='/api/theirs')return theirs(c,q,I);
  const r=I.get(c,path,q);if(path==='/api/view'&&r&&r.view)return view(c,q,I,r);
  /* the days before today, from the world, not from the stub's sample (labels "work-37", files "script>.rs"): each past
     session keeps its real name and the files its turns changed; with ?held=1 nothing older than what is held */
  if(PROTO.W0?.data&&r&&(path==='/api/sum'||path==='/api/team/days'))return past(c,path,r,I);
  return r},reset(){C=null},store,memory};
})();
