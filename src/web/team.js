'use strict';
/* Team, gathered. The words at the top say who is with whom, on what, and what waits for you; under them the drawing
   (teamdraw.js) shows it: a strand for each person, people in one session together lie in one braid; at the right,
   each name and what is true of them now. One panel at the right holds whatever is open: a person, a held message,
   compare words, give access, invite.
   This file reads Huddle (the people, today's view, each person's 13 days, the rights given, what sessions say they are
   doing) into the drawing's model, writes the words, and holds the panels. Nothing here is invented: a person with
   nothing known has a bare strand, and a session is named by what it was named, else by its folder. */
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,API=HUD.api,G=HUD.teamdraw,{h}=C,hm=C.hm;
const S={};HUD.screens.team=S;
let PJO=null;/* who owns each project and who may change it (GET /api/projects): only they are offered to add someone */
let T=null,DAYS=null,ACC=null,WT=null,EVE=null,err=null,loading=null,PREV=null,flashT=0;
const ui={panel:null,who:null,held:null,keys:null,link:null,newLink:false,words:null,meWords:null,sureMachine:null,sureTeam:false,cmpBad:false,give:null,given:null,noWin:null,passed:null,find:'',flash:null,flashWho:null,allWaits:false,cmpDone:{},tookOut:{},more:false};
const HOUR=3600000,DAY=86400000;
let again=null;async function load(){if(loading)return again||(again=loading.then(()=>{again=null;return load()}));loading=(async()=>{try{const[p,d,a,w,e,pj,tn]=await Promise.all([API.people(),API.days().catch(()=>null),API.access().catch(()=>null),API.writeTo().catch(()=>null),API.view(K.midnight(Date.now())-6*HOUR).catch(()=>null),API.projects().catch(()=>null),API.teamNow().catch(()=>null)]);/* whether this computer reaches the relay is read with the people, so an open page says it when it changes */if(tn&&HUD.state?.team){HUD.state.team={...HUD.state.team,...tn};HUD.state.relay=tn.relay||HUD.state.relay}if(pj)PJO=new Map((pj.projects||[]).map(q=>[q.name,q]));T=p;T.read=Date.now();DAYS=d;ACC=a;WT=w;EVE=e?.view||null;err=null;D.setTeam(T.people);
  if(T.people.filter(x=>!x.removed).length<2&&!ui.link)ui.link=(await API.link(false).catch(()=>null))?.link||null;letsNew()}
 catch(e){err=e.message}finally{loading=null}C.redraw()})();return loading}
S.prime=()=>load();
/* the team is being read again: the page waits before it says the headline, which may still be the one of before */
S.busy=()=>!!loading;
S.open=o=>{ui.panel=null;ui.who=null;if(o.who)openPanel('compare',o.who);else if(o.invite)openPanel('invite',null);else if(o.person){HUD.screens.write?.focusBetween?.(o.person,o.msg);openPanel('person',o.person)}load()};S.ready=()=>!!(T||err);
S.refresh=()=>{load();if(ui.who)loadPanel()};
S.head=()=>{if(!T)return;const ps=T.people.filter(p=>!p.removed),here=ps.filter(p=>p.online).length;
 const pl=h('nav',{id:'plist','aria-label':'Team'},(()=>{/* the name a screen reader says, whole: the button's parts are laid out apart, which put a space before the comma */const cnt=ps.length===1?'1 person':`${ps.length} people, ${here===ps.length?(ps.length===2?'both':'all')+' here':here+' here'}`;return h('button',{'aria-pressed':'true','aria-label':`${(T.name||'').trim()}, ${cnt}`,on:()=>{ui.panel=null;C.redraw()}},h('b',{},T.name||''),h('span',{},cnt))})());C.$('#where').before(pl)};
S.confirmed=(where,s)=>{const ok=s.state==='confirmed';
 if(s.state==='unavailable')ui.noWin=s.message||'Huddle could not open its window, so nothing was done.';
 /* words compared: back to the team, where the line under their name says it (design3 compare-done) */
 if(where==='compare'&&ok){const w=ui.who;ui.comparedAt=Date.now();if(w){ui.cmpDone[w]=Date.now();C.say(`Words compared with ${w}.`)}ui.panel=null;ui.who=null;
  /* an ask of theirs to join that waits (often why the words were compared): she lands on it, to answer it now */
  const ask=w&&HUD.told?.waits?.find(t=>t.kind==='asks'&&t.from===w);if(ask&&HUD.told.go){HUD.told.go(ask);return}
  requestAnimationFrame(()=>(w&&C.$(`#p9 [data-k="nm:${CSS.escape(w)}"]`))?.focus())}
 /* another computer of yours: the words stand under You while they wait (design3 invite-me-words), and the panel closes */
 if(where==='me-words'&&ok){ui.meWords=s.message||null;const mw=meWords(s.message);
  if(mw&&mw.kind==='words'){ui.meWait={...mw,until:Date.now()+mw.hours*HOUR,had:new Set((T?.people.find(p=>p.me)?.machines||[]).map(m=>m.name))};ui.panel=null}else ui.panel='invite'}
 if(where.startsWith('out:')){const[w,m]=where.slice(4).split('/');
  if(!ok)ui.outBad=[where,String(s.message||'').replace(/^Nothing was recorded: /,m?'It was not taken out: ':'Nobody was taken out: ')];
  else{ui.outBad=null;if(m)ui.sureMachine=null;else{ui.tookOut[w]=Date.now();if(ui.who===w){ui.sureTeam=false;close()}}}
  if(!ok&&ui.who===w){if(m)ui.sureMachine=m;else ui.sureTeam=true}}
 if(where==='held'&&ok){ui.passed=s.message||(ui.heldNo?'Refused.':'Passed on.');C.say(ui.passed);HUD.rights?.personStale?.(String(ui.held?.from||'').split('/')[0]);requestAnimationFrame(()=>requestAnimationFrame(()=>C.$('#side9 [data-k="held-close"]')?.focus()))}
 if(where==='held9')HUD.screens.write?.heldConfirmed?.(s);
 load();if(ui.who)loadPanel();C.redraw()};

/* ---------- what Huddle says, read into the drawing's model ---------- */
/* when, in words: 13:40 today, yesterday 17:30, friday 16:10, then 14 Dec */
const since=ms=>{if(!ms)return'';const d=Math.round((K.midnight(Date.now())-K.midnight(ms))/DAY);return d<=0?hm(ms):d===1?`yesterday ${hm(ms)}`:d<7?new Date(ms).toLocaleDateString('en-GB',{weekday:'long'})+' '+hm(ms):D.day(ms)};
/* the time of something done, in a sentence: "at 22:04", "yesterday at 22:04", "on Monday at 22:04" (never "at yesterday 22:04") */
const atW=ms=>{if(!ms)return'';const d=Math.round((K.midnight(Date.now())-K.midnight(ms))/DAY);return d<=0?`at ${hm(ms)}`:d===1?`yesterday at ${hm(ms)}`:d<7?`on ${new Date(ms).toLocaleDateString('en-GB',{weekday:'long'})} at ${hm(ms)}`:`on ${D.day(ms)}`};
/* "just now" is said only while it is true: the Team is drawn again once it stops being so (a page left open does not
   go on saying "joined acme just now" ten minutes later); then the time it was */
let JN=null;const justNow=(ms,o='at ')=>{const left=120000-(Date.now()-ms);if(left>0&&ms){clearTimeout(JN);JN=setTimeout(()=>{JN=null;if(HUD.nav.where?.()==='team')C.redraw()},left+400);return'just now'}return o+hm(ms)};
const sinceDay=ms=>{const d=Math.round((K.midnight(Date.now())-K.midnight(ms))/DAY);return d<=0?hm(ms):d===1?'yesterday':d<7?new Date(ms).toLocaleDateString('en-GB',{weekday:'long'}):D.day(ms)};
/* a session's or person's name never breaks at its hyphen */
/* (a non-breaking hyphen: a span that may not break would also change where the headline balances its lines) */
// Hyphens of a name do not break it, unless the word is too long for a narrow line: then it breaks at a hyphen, never inside a word.
const nob=t=>String(t).replace(/\S+/g,w=>w.length>28?w:w.replace(/(\S)-(?=\S)/g,'$1\u2011'));
const capital=s=>s.replace(/^./,c=>c.toUpperCase());
const NUM=['no','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'];
const num=n=>n<13?NUM[n]:String(n);
/* A session's name, by one rule for every session and every screen (Project and Session say the same): the one it
   has (`huddle status --name`, a live session's, or the one Huddle gave it), whole, live, ended or after a restart; else
   its agent (DECISIONS 37). Never its folder's or project's name, never letters of its id, never what was asked (that is
   the line after the name, about()). */
let NAMED={};
const lab=s=>{if(NAMED[s?.id])return NAMED[s.id];const l=String(s?.label||'');return l||C.agentName(s?.agent||'')||'a session'};
/* What a session is about, in one sentence: what it says it is doing (`huddle status`), else, in a session you are in,
   what was first asked in it. A teammate's prompts are never shown. */
function about(s){/* (a run after the session went live again: only what is said of it now, or asked in it) */if(s.again)return(WT?.sessions||[]).find(x=>x.person===s.person&&x.activity===s.sid)?.doing||s.strand?.asks?.[0]?.text||null;
 if(s.line?.kind==='status')return s.line.text;
 const w=(WT?.sessions||[]).find(x=>x.person===s.person&&(x.activity===s.id||x.name===s.label));if(w?.doing)return w.doing;
 /* (asked in its last stretch of work: never yesterday's first prompt of a session that went live again) */
 const r0=(DAYS?.sessions||[]).find(x=>x.id===s.id)?.runs?.at(-1)?.[0]??0,a=(s.strand?.asks||[]).find(q=>q.at>=r0-1000)?.text;if(a)return a;if(s.mine&&s.line?.kind==='prompt')return s.line.text;
 /* else what it changed, as the prototype says it ("Changed ci.yml and Cargo.toml.") */
 const f=[...new Set((s.files||[]).map(x=>String(x).split('/').pop()))];return f.length?`Changed ${f.length>3?`${f[0]}, ${f[1]} and ${f.length-2} more files`:C.list(f)}.`:null}
/* each person's sessions over the 13 days, cut at local midnights into one [first, last] a day, and the together stretches */
function history(name,days){const hist=Array(13).fill(null),tog=Array(13).fill(null);if(!DAYS)return{hist,tog};
 const put=(arr,a,b)=>{for(let i=0;i<13;i++){const d=days[i],f=Math.max(a,d.at),t=Math.min(b,d.end-1);/* a session of one moment counts too */if(t>=f)(arr[i]||(arr[i]=[])).push([f,t])}};
 for(const s of DAYS.sessions||[])if(s.person===name){/* (a session that went live again later: its runs, not the night between) */for(const[a,b]of s.runs?.length?s.runs:RUNS.get(s.id)||[[s.start,s.end??Date.now()]])put(hist,a,b);for(const[a,b]of s.together||[])put(tog,a,b)}
  /* the minutes someone was in another's live session are a day with work for them too: their own pill, not a bare hair */
  else for(const[a,b]of(name===C.me()?s.together:s.person===C.me()?s.with?.find(w=>w.person===name)?.together:null)||[])put(hist,a,b)
 for(let i=0;i<13;i++)if(hist[i]){const r=hist[i];hist[i]=[[Math.min(...r.map(x=>x[0])),Math.max(...r.map(x=>x[1]))]]}
 return{hist,tog}}
/* the days Huddle keeps (GET /api/team/days) and today: whether a person had a session that reached Huddle, this
   person's own included where they were only in someone else's, and the last session two people were in together */
const hadAny=name=>(DAYS?.sessions||[]).some(q=>q.person===name||name===C.me()&&q.together?.length||q.with?.some(w=>w.person===name&&w.together?.length))||(C.view()?.sessions||[]).some(q=>q.person===name);
const lastTog=b=>{let best=null;for(const q of DAYS?.sessions||[]){const t=q.person===b?q.together:q.person===C.me()?q.with?.find(w=>w.person===b)?.together:null;if(t?.length&&(!best||t.at(-1)[1]>best.to))best={label:q.label||'a session',from:t[0][0],to:t.at(-1)[1]}}return best};
/* a session that said nothing for an hour, or whose computer is gone, ended at its last moment */
/* a session hosted live (its person's Huddle runs it, teammates may join it now) has not ended however long its agent has
   been quiet: the next morning it is still "live now", as a message about it says, and someone works in it */
const ended=(s,now)=>s.live||s.hosted&&s.end==null&&s.online!==false?null:s.end!=null?s.end:(s.online===false||now-(s.last_at||s.start)>HOUR?(s.last_at||s.start):null);
/* ended in truth (its agent said so, on a computer that is here): only that is ever called ended in words; a session
   that is quiet, or whose computer is away, stops on the drawing at its last moment and is said to be quiet */
const over=s=>!s.live&&s.end!=null&&s.online!==false;
/* The sessions of today with more than one person in them: a braid each. Who was in it when, from its join and leave
   marks; who drove when, from its drivers; what each driver asked, from its turns. Only a session you are in has them. */
const LEFT=new Map;
function ropesOf(V,names,now,m0){const out=[];
 for(const s of V.sessions||[]){const st=s.strand;if(!st||!names.has(s.person))continue;const end=ended(s,now);if(end!=null&&end<m0)continue;
  let mk=(st.marks||[]).filter(m=>(m.kind==='joined'||m.kind==='left')&&names.has(m.person)&&m.person!==s.person).sort((a,b)=>a.at-b.at);
  /* someone who had left before what this page holds of the session begins (their computer went off in the night,
     and they joined again this morning) is in it from their join after that, never through the night */
  {const out=new Set();for(const m of mk)if(m.at<s.start-1000)(m.kind==='left'?out.add(m.person):out.delete(m.person));mk=mk.filter(m=>!(out.has(m.person)&&m.at<s.start-1000))}
  if(!mk.some(m=>m.kind==='joined'))continue;
  const mem=new Map([[s.person,{name:s.person,joined:s.start}]]);
  for(const m of mk){const e=mem.get(m.person);if(m.kind==='joined'){if(!e)mem.set(m.person,{name:m.person,joined:m.at});else if(e.left!=null){/* back after leaving: "since" is the latest join, the time away is kept */(e.away||(e.away=[])).push([e.left,m.at]);e.since=m.at;delete e.left}}else if(e)e.left=m.at}
  /* in it, as far as this computer is concerned, only while its own Huddle says so (guest_in, as told.js has it, and
     the joined link follow.js reads): one whose session waits for them to join again, or whose Huddle holds no link
     to it, left it, whatever the host's marks say yet */
  /* (a live session this page holds as a guest, not left here, is one they are in: Huddle's hosting answer names only
     a join of a session that is not live, so its "not joined" says nothing of a live one) */
  {const e=mem.get(C.me()),F=HUD.screens.sess,inLive=C.live(s.id)&&!HUD.guestLeft?.(s.id);if(e&&e.left==null&&s.person!==C.me()&&!inLive&&(HUD.told?.joinOf(s.id)||F?.knows?.()&&!F.joined(s.id))){if(!LEFT.has(s.id))LEFT.set(s.id,HUD.guestLeft?.(s.id)||now);e.left=Math.max(e.since||e.joined,LEFT.get(s.id))}}
  const drive=[[s.start,s.person],...(st.drivers||[]).map(([at,g])=>[at,g&&mem.has(g)?g:s.person])].sort((a,b)=>a[0]-b[0]);
  for(const e of mem.values())if(e.name!==s.person)e.watch=!drive.some(d=>d[1]===e.name);
  const until={},grant={};for(const g of ACC?.grants||[])if(g.right==='drive'&&g.live&&(!g.session||g.session===s.id)){const who=g.given?g.grantee:g.got?C.me():null;if(who&&mem.has(who)){until[who]=g.expires_at;if(g.given)grant[who]=g.id}}
  /* still together now: on the host's own computer only while its Huddle runs it (live or hosted; a restart ends it, with no end
     written), elsewhere while nothing says it ended */
  const alive=end==null&&(s.person!==C.me()||!!(s.live||s.hosted||C.live(s.id)));
  out.push({id:s.id,label:lab(s),text:about(s),host:s.person,agent:s.agent,start:s.start,end,alive,over:over(s),members:[...mem.values()],drive,until,grant,
   turns:(st.turns||[]).map(t=>t.at),moments:K.moments(s.t0??s.start,s.bucket_ms||60000,s.activity),
   asks:(st.asks||[]).map(a=>[a.at,a.by&&mem.has(a.by)?a.by:s.person,a.text])})}
 return out}
/* The name a session goes by where Huddle saw it said: what it is called among sessions now (its presence), or, for a
   message, the name it signed with, laid on the one session of that person running at that moment. A session named
   after its first hook keeps its folder's name in the day's log; the name it gave itself wins here. */
function sessionNames(V,now){const N={},ss=V.sessions||[];
 for(const w of WT?.sessions||[]){const s=w.activity?ss.find(x=>x.id===w.activity):null;if(s&&w.name)N[s.id]=w.name}
 const fromOf=m=>{if(m.from_session)return m.from_session;const[who,nm]=String(m.from||'').split('/');
  /* what a person wrote themselves (terminal@computer: from the page or `send`) comes from no session of theirs */
  if(/^terminal(@|$)/.test(nm||''))return null;
  const at=ss.filter(s=>s.person===who&&s.start<=m.at&&(s.end??s.last_at??now)>=m.at-60000);
  const by=at.find(s=>s.label===nm||lab(s)===nm);return(by||(at.length===1?at[0]:null))?.id||null};
 for(const m of V.messages||[]){const f=fromOf(m),nm=String(m.from||'').split('/')[1];m._from=f;if(f&&nm&&!N[f])N[f]=nm}
 return N}
/* The page's view holds today from midnight. The Team also reads the evening before (load): a session that ended at
   23:10, or a message sent then, belongs on today's clock when a session went on over midnight (model). The page's
   view, which stays live, wins wherever both hold a session or a message. */
function withEve(V){if(!EVE)return V;const sid=new Set((V.sessions||[]).map(s=>s.id)),mid=new Set((V.messages||[]).map(m=>m.id));
 return{...V,sessions:[...(V.sessions||[]),...(EVE.sessions||[]).filter(s=>!sid.has(s.id))],messages:[...(V.messages||[]),...(EVE.messages||[]).filter(m=>!mid.has(m.id))]}}
/* A live session that stopped and went live again later (its host's laptop shut at 23:09, Go live the next morning) is
   two runs, not one band through the night: each run from where its host came in to where they left (the host's own
   join and leave marks), the next from where they came in again; where this computer has not heard that join yet,
   from when the session was last heard of while it runs again. A run keeps the marks, drivers, turns and asks of its
   own stretch. The run that goes on keeps the session's id; an earlier run is id~n, opened as the session itself. */
const GAP=5*60000;let RUNS=new Map;
function runsOf(s){const st=s.strand;if(!st)return[s];
 const hm=(st.marks||[]).filter(m=>m.person===s.person&&(m.kind==='joined'||m.kind==='left')).sort((a,b)=>a.at-b.at);
 if(!hm.some(m=>m.kind==='left'))return[s];
 /* (the view holds the session from today's first moment on: a run that began before it begins at its host's join) */
 const rs=[];let a=Math.min(s.start,hm[0].at);
 for(const m of hm){if(m.kind==='left'&&a!=null){rs.push([a,m.at]);a=null}else if(m.kind==='joined'&&a==null)a=m.at}
 if(a==null&&(s.live||s.hosted)&&rs.length&&(s.last_at||0)>rs.at(-1)[1]+GAP)a=s.last_at;
 if(a!=null)rs.push([a,null]);else if(rs.length)rs[rs.length-1][1]=s.end??rs.at(-1)[1];
 /* (a stop of a few minutes, Huddle started again, is no break) */
 const R=[];for(const r of rs){const q=R.at(-1);if(q&&q[1]!=null&&r[0]-q[1]<GAP)q[1]=r[1];else R.push([...r])}
 if(R.length<2)return[s];
 const inR=(t,[x,y])=>t>=x-1000&&(y==null||t<=y+1000);
 return R.map((r,i)=>{const last=i===R.length-1,f=q=>(q||[]).filter(x=>inR(Array.isArray(x)?x[0]:x.at,r));
  return{...s,id:last?s.id:s.id+'~'+i,sid:s.id,t0:s.start,start:r[0],end:last?s.end:r[1],last_at:last?s.last_at:r[1],live:last&&s.live,hosted:last&&s.hosted,again:i>0,
   overlaps:(s.overlaps||[]).filter(o=>inR(o.at,r)),strand:{...st,marks:f(st.marks),drivers:f(st.drivers),turns:f(st.turns),asks:f(st.asks)}}})}
/* the run of a session a message or a file belongs to, by its time */
const runAt=(V,id,at)=>{if(!id)return id;const q=(V.sessions||[]).filter(s=>(s.sid||s.id)===id);if(q.length<2)return id;return(q.find(s=>at>=s.start-1000&&(s.end==null||at<=s.end+1000))||q.at(-1)).id};
function model(){const me=C.me(),V0=withEve(C.view()||{sessions:[],messages:[],waiting:[]}),V={...V0,sessions:(V0.sessions||[]).flatMap(runsOf)},now=Date.now(),days=K.days(now);
 RUNS=new Map;for(const x of V.sessions)if(x.sid)RUNS.set(x.sid,[...(RUNS.get(x.sid)||[]),[x.start,x.end??now]]);
 /* a day does not end at midnight: a session still on at midnight starts today's clock at its own hour (clock.js
    K.first), and whatever else happened from that hour on (a session that ended at 23:10, a message) is today's too */
 /* (today's first work: a session, or someone coming in today) */
 const t0=K.first(now,[...(V.sessions||[]).filter(s=>(ended(s,now)??now)>=K.midnight(now)).map(s=>s.start),...T.people.map(p=>p.joined).filter(j=>j&&j>=K.midnight(now))],{floor:K.TODAY}),m0=Math.min(K.midnight(now),t0);
 NAMED={};NAMED=sessionNames(V,now);
 const shown=T.people.filter(p=>!p.removed||(typeof p.removed==='number'&&p.removed>=days[0].at));
 const names=new Set(shown.map(p=>p.name));
 const ropes=names.size>1?ropesOf(V,names,now,m0):[],rid=new Set(ropes.map(r=>r.id));
 const people=shown.map(p=>{const H=history(p.name,days),last=p.online?null:Math.max(0,...p.machines.map(m=>m.seen||0))||null;
  const solos=(V.sessions||[]).filter(s=>s.person===p.name&&!rid.has(s.id)&&(ended(s,now)??now)>=m0).map(s=>({id:s.id,label:lab(s),text:about(s),start:s.start,end:ended(s,now),ended:ended(s,now)!=null,over:over(s),live:!!s.live,agent:s.agent,machine:s.machine,moments:K.moments(s.t0??s.start,s.bucket_ms||60000,s.activity),turns:(s.strand?.turns||[]).map(t=>t.at)})).sort((a,b)=>a.start-b.start);
  return{name:p.name,me:p.name===me,online:p.online||p.name===me,last,joined:p.joined||0,removed:typeof p.removed==='number'?p.removed:p.removed?now:null,by:p.by,hist:H.hist,tog:H.tog,solos,machines:p.machines,src:p}});
 const sid=new Set((V.sessions||[]).map(s=>s.id));
 const msgs=(V.messages||[]).filter(m=>m._from&&m.to_session&&sid.has(m._from)&&sid.has(m.to_session)&&m.at>=m0).map(m=>({id:m.id,from:runAt(V,m._from,m.at),to:runAt(V,m.to_session,m.at),at:m.at,held:m.stage==='held',who:String(m.from).split('/')[0],
  /* held for whom: only a message held for this person waits for them (black); one they sent that is held at another's is not */
  forMe:(V.sessions||[]).find(s=>s.id===m.to_session)?.person===me}));
 const files=[];for(const s of V.sessions||[])for(const o of s.overlaps||[]){const b=runAt(V,o.session,o.at);if(sid.has(o.session)&&(s.sid||s.id)<o.session&&o.at>=m0)files.push({a:s.id,b,at:o.at,file:o.file})}
 /* a young team: its first three days, drawn on its own clock */
 const start=Math.min(...shown.map(p=>p.joined||now));
 const young=now-start<3*DAY;
 const projs=(V.projects||[]).filter(p=>p.people?.some(q=>q.me)&&!p.archived);
 return{name:T.name,now,t0,from:(f=>isFinite(f)?f:null)(Math.max(Math.min(...T.people.map(p=>p.joined||Infinity)),HUD.parts?.heldFrom?.()||0))/* places: the days drawn start where this computer's holding starts, never bare lanes that read as nobody working (FAULTS2 18) */,people,ropes,msgs,files,young,projs}}

/* the team link in at most two lines of its mono, cut in the middle (hd1-QX8_WpH3...TQO9x2Kt): the whole link goes
   through Copy the link and the title */
function twoLines(t){const cx=document.createElement('canvas').getContext('2d');cx.font='14px Spline, monospace';const cw=cx.measureText('0').width||8.4;
 const sd=C.$('#side9'),cs=sd&&getComputedStyle(sd),w=Math.min(560,(sd?.clientWidth?sd.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight):(D.narrow()?innerWidth-32:360))-2),per=Math.max(16,Math.floor(w/cw)),keep=2*per-1;
 if(t.length<=keep)return t;const tail=Math.min(12,Math.floor(keep/3));return t.slice(0,keep-1-tail)+'\u2026'+t.slice(-tail)}
/* the daemon's sentence for another computer's words or link: "Four words for another computer of yours: W. They
   work once, within 24 hours, ..." */
const meWords=t=>{t=String(t||'');const w=t.match(/\b([a-z]+(?:-[a-z]+){3})\b/),l=t.match(/: (\S+)\. It works once/),hr=+(t.match(/within (\d+) hours?/)||[])[1]||24;
 return w?{code:w[1],kind:'words',hours:hr}:l?{code:l[1],kind:'link',hours:hr}:null};
/* under You, while those words wait for your other computer, and once it is in */
function meLine(p){const w=ui.meWait;if(!w)return null;const now=Date.now(),mine=p.machines||[];
 const nw=mine.find(m=>!w.had.has(m.name));
 if(nw&&!w.joined){w.joined=nw.name;w.joinedAt=now;w.by=nw.by_machine||null;C.say(`${w.joined} is in.${w.by?` ${w.by} let it in.`:''}`)}
 if(w.joined){if(now-w.joinedAt>30*60000){ui.meWait=null;return null}/* (one line under the name, so it never reaches the row under it: This computer says the rest) */return`${w.joined} is in.${w.by?` ${w.by} let it in.`:''}`}
 if(now>w.until){ui.meWait=null;return null}
 /* the prototype's line under You, the words in mono inside it. Words someone has to type are never cut (DECISIONS 26):
    the drawing has room for one line, so it says the short of it, whole, and the rest on hover; a phone's list says it all */
 const by=`within ${C.plural(Math.max(1,Math.ceil((w.until-now)/HOUR)),'hour')}`;
 if(D.width()>=560)return[h('span',{cls:'mwl9',title:`Type ${w.code} on your other computer ${by}, while this computer is online.`},'Other computer: type\u00a0',h('span',{cls:'mwd9 mono'},w.code))];
 return[h('span',{cls:'mwp9'},'Waiting for your other computer: type '),h('span',{cls:'mwl9'},h('span',{cls:'mwd9 mono'},w.code),h('span',{cls:'mwt9'},`\u00a0there within\u00a0${C.plural(Math.max(1,Math.ceil((w.until-now)/HOUR)),'hour').replace(' ','\u00a0')}.`))]}/* ("within 24 hours" never broken) */
/* this computer cannot reach the team's relay now (the daemon's own state) */
const relayDown=()=>{const rl=HUD.state?.team?.relay||HUD.state?.relay;return!!rl&&rl.kind!=='none'&&rl.reached===false};
/* where the team's relay runs, as this computer knows it: on a teammate's computer (off now, if it is), here, or on a
   server nobody here names; one sentence, capital first, nothing after a semicolon */
const relayWhere=(M,rl)=>{const c=rl?.computer;if(c?.me||rl?.kind==='here')return'It runs on this computer.';
 if(c){const off=(M.people||[]).find(p=>p.name===c.person)?.machines?.find(m=>m.name===c.machine)?.online===false;return`It runs on ${c.person}\u2019s ${c.machine}${off?', which is offline':''}.`}
 return`Whoever runs the relay starts it again. This computer says more.`};
/* a person away only because the relay is: offline, and a computer of theirs was last reached through it */
const cut=p=>relayDown()&&!p.online&&(p.machines||[]).some(m=>!m.online&&m.lastVia==='relay');
/* ---------- what is true of each person now: one phrase beside the name, at most one line under it ---------- */
const KEYS=p=>{const ms=p.machines,ch=ms.some(m=>m.compared)&&ms.filter(m=>m.compared===false);return{ch:ch&&ch.length?ch:null,none:!ms.some(m=>m.compared),all:!!ms.length&&ms.every(m=>m.compared)}};
/* what became of your ask to join a session of theirs (invited.js, door): drawn at the width it is given; null when you have not asked */
const doorOf=(sx,pj)=>{const I=HUD.invited,jt=HUD.told?.joinOf(sx.id);if(!I||sx.end||!I.asks.get(sx.id)&&!I.lastAsk(sx))return null;return(w,k)=>I.door(sx,{w,k,proj:pj,join:jt?()=>HUD.told.join(jt):null})};
function say(M,p){const me=C.me(),big=M.people.length>8,inR=M.ropes.filter(x=>x.end==null&&x.alive!==false&&x.members.some(m=>m.name===p.name&&!m.left)).sort((a,b)=>(b.host===p.name)-(a.host===p.name)||a.start-b.start),r=inR[0],r2=inR[1],live=p.solos.filter(s=>s.end==null);
 const k=KEYS(p),ms=p.machines||[],on=ms.filter(m=>m.online),off=ms.filter(m=>!m.online),fresh=G.fresh(M,p);
 const others=M.projs.filter(q=>q.people?.some(x=>!x.me)),shared=p.me?null:M.projs.find(q=>q.people?.some(x=>x.name===p.name));
 let d,dt,x=null,xl=null,act=null,acts=null,door=null;
 if(p.removed){const ob=!p.src?.left&&p.src?.outBy,w=p.src?.left?'left':ob?`taken out by ${ob===C.me()?'you':ob}`:'taken out';return{d:`${w} ${atW(p.removed)}`,dt:w,x:`${p.name}\u2019s computers no longer reach yours.`,aria:`${p.name}, ${w} ${atW(p.removed)}`}}
 /* the phrase beside the name: what they do now */
 if(r){let drv=r.host,at=r.start;for(const[t,n]of r.drive)if(t<=M.now&&n!==drv){drv=n;at=t}
  const m=r.members.find(q=>q.name===p.name);
  if(drv===p.name&&p.name!==r.host){d=`${p.me?'drive':'drives'} since ${hm(at)}`;dt='drives'}
  else if(p.name===r.host){d=p.me?`host ${r.label}`:`hosts ${r.label}`;dt=p.me?'host':'hosts'}
  else{d=`${m.watch?p.me?'watch':'watches':`in ${r.label}`} since ${hm(m.since||m.joined)}`;dt=m.watch?'watches':'in it'}
  /* in a second session at the same time (its braid draws no lane of theirs): said beside the first */
  if(r2){const m2=r2.members.find(q=>q.name===p.name);d+=`, ${m2.watch?p.me?'watch':'watches':p.me?'are in':'is in'} ${r2.label}`}}
 /* a team's first days: when each came in, as long as no one shares a session yet */
 else if(M.young&&p.joined&&p.online&&!M.ropes.length&&!fresh){const dw=sinceDay(p.joined),when=dw===hm(p.joined)?'':dw==='yesterday'?'yesterday ':'on '+dw+' ';/* who started the team is the one nobody let in; everyone else joined, you too */d=!p.by?`started ${M.name} ${when}at ${hm(p.joined)}`:`joined ${when}at ${hm(p.joined)}`;dt='here'}
 else if(live.length){const L=live[live.length-1];/* "in" the session this page sees, never "alone": others may be in it whom this computer is not shown */d=`in ${L.label||'a session'} since ${hm(L.start)}`;dt='in a session';
  /* as the person panel and the prototype have it: Ask to join, where the session is (its project day, the asking
     sentence ready); only a named session in a project you share */
  const sx=p.me?null:(C.view()?.sessions||[]).find(q=>q.id===L.id),pj=sx?.projects?.find(n=>M.projs.some(q=>q.name===n));
  /* asked here and drawn here: under their name your strand comes toward theirs, as on the project's day */
  if(pj&&sx.label){door=doorOf(sx,pj);act=door?null:['Ask to join',e=>HUD.invited.askHere(sx,pj,e?.currentTarget,true),`Ask to join ${p.name}\u2019s session ${sx.label}`]}}
 /* this computer cannot reach the relay, and this person's computers came through it: not reached, which says
    nothing about whether they are at them */
 else if(!p.online&&cut(p)){d='not reached: the relay is down';dt='not reached';x=`${C.list(off.filter(m=>m.lastVia==='relay').map(m=>m.name))} came through the relay, which this computer cannot reach now.`}
 else if(!p.online){/* a big team sets them under the word Away: the line says since when */const under=big&&!p.solos.length&&!M.ropes.some(q=>q.members.some(m=>m.name===p.name));d=p.last?`${under?'':'away '}since ${since(p.last)}`:'away';dt=p.last?`away ${sinceDay(p.last)}`:'away'}
 else if(fresh){/* new for a quarter of an hour; "just now" only for the first two minutes of it */d=`joined ${justNow(p.joined)}`;dt='new'}
  else if(p.solos.length){/* the session of theirs that ended last, whether others were in it or not */const s=[...p.solos,...M.ropes.filter(r=>r.host===p.name&&r.end!=null)].filter(x=>x.end!=null).sort((a,b)=>a.end-b.end).at(-1)||p.solos[p.solos.length-1];d=big?`online${on.length===1?', on '+on[0].name:''}`:`here, ${s.label} ${s.over?'ended':'quiet since'} ${hm(s.end)}`;dt='here'}
 else{d=big&&on.length===1?`on ${on[0].name}`:'here';dt='here'}
 /* the line under it: the one thing most worth knowing, as the prototype has it */
 /* (which computer someone is on is news only where they have more than one) */
 const where=()=>ms.length<2||!on.length?'':p.me?[`On ${(ms.find(m=>m.here)||on[0]).name}.`,...off.filter(m=>!m.here).map(m=>`${m.name} is offline${m.seen?' since '+sinceDay(m.seen):''}.`)].join(' '):`On ${C.list(on.map(m=>m.name))}.`;
 const said=ui.cmpDone&&ui.cmpDone[p.name]&&Date.now()-ui.cmpDone[p.name]<10*60000;
 /* (just after comparing, that is what the line says, before anything else: the page came back to say it) */
 /* "just now" for the first two minutes, as a join is said; then the time it was, never a "just now" read minutes later */
 const cmpW=said?justNow(ui.cmpDone[p.name]):'';
 if(said)x=`Words compared ${cmpW}.`;
 else if(r?.until?.[p.name]&&!p.me)x=`May drive until ${hm(r.until[p.name])}.`;
 else if(!p.me&&k.none&&!fresh&&!(M.young&&!shared))xl=['Compare words',()=>openPanel('compare',p.name),`Compare words with ${p.name}`];
 /* (compared words are said once, just after; for good they stand in the person's panel, under Computers, not as a
    fact about the person on every screen: walks/day.md finding 17) */
 else if(!cut(p))x=where();
 /* a computer on an older Huddle, which still uses public servers (people `older`): said in one sentence */
 /* (a session of yours with others today, or any of yours in the days Huddle keeps, has reached Huddle) */
 const withOthers=M.ropes.some(q=>q.members.some(m=>m.name===p.name)),any=withOthers||p.solos.length||p.hist.some(Boolean)||hadAny(p.name);
 const togEver=(DAYS?.sessions||[]).some(q=>q.together?.length||q.with?.some(w=>w.together?.length));
 if(p.me&&!any&&T.people.length===1)x='No session has reached Huddle yet.';
 /* a session of theirs that waits for you to join (told.js): Join, as the wait above says, never Ask to join */
 {const jt=p.me?null:(HUD.told?.joins()||[]).find(t=>t.from===p.name);if(jt&&!door)act=['Join',()=>HUD.told.join(jt),`Join ${p.name}’s session ${jt.label||''}`]}
 /* one who drives on a right you gave: take it back, at once */
 if(r?.grant?.[p.name])act=['Take back',async()=>{const q=await D.ask('revoke',API.revoke(r.grant[p.name]));if(q.ok){C.say(`${p.name} may no longer drive.`);await load();/* the button is gone: the focus stays on that person's row */requestAnimationFrame(()=>C.$(`button.nm[data-k="nm:${CSS.escape(p.name)}"]`)?.focus())}}];
 /* the first steps, as buttons under the name: alone, invite; someone new or with no project in common, a project */
 if(p.me&&T.people.length===1&&!any){acts=[['Invite someone',()=>openPanel('invite',null)],/* offered only while no agent is connected here */HUD.state?.agentsOn?.length?null:['Connect your agents',()=>HUD.nav.place('computer')]].filter(Boolean)}
 /* two of you in a project, and none of yours in it yet: the next step is a session */
 else if(p.me&&M.young&&!any&&others.length)acts=[['Start a session',()=>HUD.nav.project(others[0].name),`Start a session in ${others[0].name}`]];
 else if(!p.me&&!shared&&(fresh||M.young)){/* adding someone is for who owns the project or may change it: anyone else
   asks the owner, in a message; while that is not known yet, nothing is offered for it */
  const may=q=>{const o=PJO?.get(q.name);return!!o&&(o.owner===me||(o.admins||[]).includes(me))},into=others.find(may)||null,ask=!into&&PJO?others.map(q=>PJO.get(q.name)).find(o=>o?.owner&&o.owner!==me&&o.owner!==p.name):null;
  acts=[into?[`Add ${p.name} to ${into.name}`,()=>{HUD.nav.project(into.name);C.openSide({p9:into.name})}]:[`Make a project with ${p.name}`,()=>{/* the project is made with them: the form names them, and adding them follows */HUD.screens.newproj.with=p.name;HUD.nav.place('newproj')}]];
  if(k.none)acts.push(['Compare words',()=>openPanel('compare',p.name),`Compare words with ${p.name}`]);
  /* words just compared stay said; the buttons say the rest */
  x=said?`${where()} Words compared ${cmpW}.`.trim():fresh?`${where()} ${(q=>q.length?`${p.name} is in ${C.list(q)}, which you are not in.`:`${p.name} is in no project yet.`)(theirs(p.name))}`.trim():'You share no project yet.';xl=null;
  /* who may add them to a project of yours, when you may not: said, as a fact */
  if(ask&&!said)x+=` ${ask.owner} can add ${p.name} to ${ask.name}.`;
  /* adding them to a project asks in Huddle's window: where it cannot open, the button makes the project only, and says so */
  /* (only when the adding is yours to do: when someone else adds them, this computer's window has nothing to do with it) */
  if(HUD.state?.window?.ok===false&&!HUD.passkey?.ready()&&!(ask&&!said)&&acts?.[0]){acts[0][0]=into?`Open ${into.name}`:'Make a project';x+=` Adding ${p.name} to it needs Huddle\u2019s window, which cannot open on this computer.`}}
 /* what they let you do now: news to you, so before where they are; after what there is to do about them (words not
    compared, their drive on a right of yours) */
 const lets=p.me||said?null:letsYou(p.name);if(lets)x=/^May drive/.test(x||'')||acts?`${lets}${x?' '+x:''}`:lets;
 /* another computer of yours, while its words wait and once it is in (design3 invite-me-words, invite-me-joined) */
 if(p.me){const ml=meLine(T.people.find(q=>q.me)||{});if(ml){x=ml;xl=null}}
 /* (said last, so that no other line hides it, also for someone new) */
 const old=ms.filter(m=>m.older).map(m=>m.name);if(old.length)x=`The Huddle on ${C.list(old)} is too old: it uses public servers.`,xl=null;
 else if(big&&!r&&!p.me)x=lets;
 /* (ds: the phrase said shorter, where a long name leaves no room for the whole one beside it; the whole stays in
    its label and on hover) */
 /* the right and its Take back stand together, at rest, in the line under the name ("May drive until 17:00. Take back"): a hover-only button over the name would hide both the name and that a right can be taken back */
 if(act&&x&&/^May drive/.test(x)&&!xl){xl=act;act=null}
 return{d,dt,ds:/^away/.test(dt||'')?'away':dt,x,xl,act,acts,door,aria:`${p.me?'You':p.name}, ${d}`}}

/* what someone lets you do now, in one sentence for the line under their name: driving holds watching. "May hand you the
   wheel" is the right to drive, which is used only when they pass it */
const letsYou=p=>{const G9=(ACC?.grants||[]).filter(g=>g.got&&g.live&&g.grantor===p&&g.expires_at>Date.now());if(!G9.length)return null;
 const place=g=>g.session?g.label||(C.view()?.sessions||[]).find(s=>s.id===g.session)?.label||'one session':g.project?`all of ${g.project}`:'every session';
 const of=r=>G9.filter(g=>g.right===r).sort((a,b)=>b.expires_at-a.expires_at)[0],w=of('drive')||of('watch-full')||of('approve');if(!w)return null;
 return`${w.right==='drive'?'Can hand you the wheel in':w.right==='approve'?'You may approve in':'You may watch'} ${place(w)} until ${hm(w.expires_at)}.`};
/* a right that came while this page stands on Team is said too, once: a screen reader does not see the line change */
let LETS9=null;const letsNew=()=>{const now=new Map((ACC?.grants||[]).filter(g=>g.got&&g.live).map(g=>[g.id,g.grantor]));if(LETS9&&ACC)for(const p of new Set([...now].filter(([id])=>!LETS9.has(id)).map(([,p])=>p))){const s=letsYou(p);if(s)C.say(`${p}: ${s}`)}if(ACC)LETS9=now};

/* the team's projects someone is in, as Huddle lists them all (GET /api/projects), also those this person is not in */
const theirs=n=>PJO?[...PJO.values()].filter(q=>!q.archived&&(q.people||[]).some(x=>(x.name||x)===n)).map(q=>q.name):[];
/* the way someone came in, as their first computer did: the team link, or words made for them alone */
const cameBy=p=>{const c=(p.src||p).came;return c==='words'?(HUD.state?.team?.relay?.kind==='own'?'with a one-time link':'with four words'):c==='own'?'as another computer of theirs':'with the team link'};
/* ---------- the sentence at the top: who is with whom; black for what concerns you ---------- */
function lede(M){const me=C.me(),ps=M.people.filter(p=>!p.me&&!p.removed),big=M.people.length>8;
 /* what has just happened comes first: someone was taken out, someone came in; but a session you share with someone
    is said before their coming in */
 const out=M.people.filter(p=>p.removed&&p.removed>=M.now-15*60000).sort((a,b)=>b.removed-a.removed)[0];
 if(out)return out.src?.left?[`${out.name} left ${M.name}.`,` ${out.name}\u2019s line ends where ${out.name} left.`]:[`${out.name} is out of ${M.name}.`,` ${out.name}\u2019s line ends where ${ui.tookOut[out.name]?`you took ${out.name} out`:out.src?.outBy?`${out.src.outBy===C.me()?'you':out.src.outBy} took ${out.name} out`:`${out.name} was taken out`}.`];
 if(!ps.length)return[`Only you are in ${M.name}.`,' Send the link to the people you work with. Their rows start here.'];
 const mine=M.ropes.find(r=>r.end==null&&r.alive!==false&&r.members.some(m=>m.name===me&&!m.left));
 const neu=ps.filter(p=>G.fresh(M,p)&&!(mine&&mine.members.some(m=>m.name===p.name&&!m.left))).sort((a,b)=>b.joined-a.joined)[0];
 /* the relay is down for this computer, and some came through it: that is said first, not who joined */
 const cutOff=ps.filter(cut);
 if(cutOff.length){const rl=HUD.state?.team?.relay||HUD.state?.relay,on=ps.filter(p=>p.online);
  return[`This computer cannot reach ${C.poss(M.name)} relay, so it does not reach ${C.list(cutOff.map(p=>p.name))}.`,` ${cutOff.length===1?cutOff[0].name+' came':'They came'} through it, and may still be at work.${on.length?` ${C.list(on.map(p=>p.name))} ${on.length===1?'is':'are'} reached directly.`:''} ${relayWhere(M,rl)}`]}
 /* someone came in: the headline while nothing else goes on in your projects; once sessions run there, those come
    first and the coming in is said after them (bob's "eli joined acme" stood all evening over alice's session) */
 const busyNow=M.ropes.some(r=>r.end==null)||ps.some(p=>p.solos.some(s=>s.end==null));
 if(neu&&!busyNow){const who=neu.by===me?'You':neu.by;return[`${neu.name} joined ${M.name} ${justNow(neu.joined)}.`,who?` ${who} let ${neu.name} in, ${cameBy(neu)}.`:'']}
 /* this computer is on no relay and reaches no one: those it shows as away may be at their computers, so the
    sentence says why first (the relay's own state, from the daemon) */
 const rl=HUD.state?.team?.relay||HUD.state?.relay;
 if(rl&&rl.kind!=='none'&&rl.reached===false&&!ps.some(p=>p.online))return[`This computer cannot reach ${C.poss(M.name)} relay.`,` So it reaches no one, and those shown as away may be at their computers. ${relayWhere(M,rl)}`];
 const black=[],grey=[];
 if(mine){const w=mine.members.filter(m=>m.name!==me&&!m.left).map(m=>m.name);if(w.length)black.push(`${C.list(w)} ${w.length===1?'is':'are'} in ${mine.label} with you.`)}
 for(const r of M.ropes)if(r!==mine&&r.end==null){const w=r.members.filter(m=>!m.left).map(m=>m.name);grey.push(`${C.list(w)} ${w.length===1?'is':'are'} in ${r.label}.`)}
 const inRope=p=>M.ropes.some(r=>r.end==null&&r.members.some(m=>m.name===p.name&&!m.left));
 const alone=ps.filter(p=>p.solos.some(s=>s.end==null)&&!inRope(p)),busy=ps.filter(p=>p.solos.length&&!inRope(p));
 /* the sessions someone works in now, by name: two of one name are said as two */
 const inW=p=>{const L=p.solos.filter(s=>s.end==null).map(s=>s.label),u=[...new Set(L)];return u.length===1&&L.length>1?`two sessions called ${u[0]}`:C.list(u)};
 if(alone.length===1)grey.push(`${alone[0].name} works in ${inW(alone[0])}.`);
 else if(alone.length===2){const[a,b]=alone.map(inW);
  /* two people's sessions of one name are two sessions, never one they share (they would be in one braid) */
  grey.push(a===b&&alone.every(p=>p.solos.filter(s=>s.end==null).length===1)?`${alone[0].name} and ${alone[1].name} each work in their own ${a}.`:`${alone[0].name} works in ${a}, ${alone[1].name} in ${b}.`)}
 else if(alone.length>2)grey.push(black.length||grey.length?`${capital(num(busy.length))} more ${busy.length===1?'person works':'people work'} in your projects today.`:busy.length<=4?`${C.list(busy.map(p=>p.name))} work in your projects today.`:`${capital(num(busy.length))} people work in your projects today.`);
 /* nobody works now, and some did today: they lead, before who has been away */
 if(!black.length&&!grey.length&&busy.length)grey.push(`${busy.length<=4?C.list(busy.map(p=>p.name)):capital(num(busy.length))+' people'} worked in your projects today.`);
 const away=ps.filter(p=>!p.online&&p.last&&p.last>=K.midnight(M.now)).sort((a,b)=>b.last-a.last)[0];
 if(away&&!big)grey.push(`${away.name} has been away since ${hm(away.last)}.`);
 const long=ps.filter(p=>!p.online&&p.last&&p.last<K.midnight(M.now)-DAY).sort((a,b)=>a.last-b.last)[0];
 if(long&&!big){const d=Math.round((K.midnight(M.now)-K.midnight(long.last))/DAY);grey.push(d>=6&&d<=8?`${long.name} has been away for a week.`:`${long.name} has been away since ${sinceDay(long.last)}.`)}
 if(!black.length&&M.young&&ps.length===1&&!ps[0].solos.length){const b=ps[0],mj=M.people.find(p=>p.me)?.joined||0,first=b.by===me?false:M.people.find(p=>p.me)?.by===b.name||b.joined<mj,at=first?mj:b.joined,dw=sinceDay(at),when=dw===hm(at)?'':dw==='yesterday'?' yesterday':' on '+dw;
  const shared=M.projs.some(q=>q.people?.some(x=>x.name===b.name));
  /* seen by the one who came in: they joined the founder, not the other way round */
  /* what the two did since, as far as it is true: a session together today, one of yours, or none yet */
  const tog=M.ropes.filter(r=>r.members.some(m=>m.name===b.name)&&r.members.some(m=>m.name===me)).sort((x,y)=>(y.end??M.now)-(x.end??M.now))[0],mine=M.people.find(p=>p.me)?.solos.length;
  /* (and before today, from the days kept: never "no session yet" of someone who had one) */
  const tD=tog?null:lastTog(b.name),tDw=tD&&sinceDay(tD.from),mineA=mine||hadAny(me),theirs=hadAny(b.name);
  const then=!shared?' Put the two of you in a project to see each other\u2019s sessions.':tog?` You were in ${tog.label} together${tog.end!=null?` until ${hm(tog.end)}`:''}.`:tD?` You were in ${tD.label} together ${tDw===hm(tD.from)?'today':tDw==='yesterday'?'yesterday':'on '+tDw}, ${hm(tD.from)} to ${hm(tD.to)}.`:mineA&&theirs?' You have not been in a session together yet.':mineA?` ${b.name} has no session in Huddle yet.`:theirs?' You have no session in Huddle yet.':' Neither of you has a session in Huddle yet.';
  return[first?`You joined ${b.name} in ${M.name}${when} at ${hm(at)}.`:`${b.name} joined ${M.name}${when} at ${hm(at)}.`,then]}
 if(neu&&busyNow)grey.push(`${neu.name} joined ${M.name} ${justNow(neu.joined)}.`);
 if(!black.length){const here=ps.filter(p=>p.online).length;black.push(grey.shift()||(here?'Nobody else works in your projects right now.':'Everyone else is away.'))}
 return[black.join(' '),grey.length?' '+grey.join(' '):'']}

/* ---------- what waits for you ---------- */
/* the session a message came from, as far as this computer can tell */
const sender=(V,w)=>{const m=(V.messages||[]).find(x=>x.id===w.id),id=m?._from||w.from_session,[who,nm]=String(w.from||'').split('/');
 return(V.sessions||[]).find(x=>x.id===id)||(V.sessions||[]).find(x=>x.person===who&&lab(x)===nm)||null};
/* what a request to approve is about, in the words of its notification (foryou.rs): "wants to run npm test" */
const wantsTo=text=>{const[tool,...r]=String(text||'').split(':'),what=r.join(':').trim().replace(/^\$\s+/,'').split('\n')[0],t=tool.trim(),run=/^(Bash|exec_command|shell)$/.test(t),cut=what.length>100?what.slice(0,99)+'\u2026':what;
 return cut?run?['wants to run ',h('span',{cls:'mono'},C.units9(cut))]:[`wants to ${C.toolDoes(t,what).does}: `,h('span',{cls:'mono'},C.units9(cut))]:[`wants to ${C.toolDoes(t,'').does}`]};
function waits(){const V=withEve(C.view()||{}),out=[],ss=new Map((V.sessions||[]).map(s=>[s.id,s]));
 for(const w of V.waiting||[]){const s=ss.get(w.session),where=s?lab(s):'your session',who=String(w.from).split('/')[0];
  /* the sender's agent by name when the day shows its session, else "agent": never a guess */
  const fs=sender(V,w),ag=fs?C.agentName(fs.agent):'agent';/* one name for one sender: "bob’s Claude Code" */
  /* held messages wait as write.js draws them (each with Give it, or all in one line): not a second time here */if(w.kind==='held'&&HUD.screens.write?.waits)continue;
  const k=w.kind==='held'?'held:'+who:`${w.kind==='hosted'?'suggestion':w.kind}:${w.id}`;
  if(w.kind==='held')out.push({k,t:`${/\/terminal(@|$)/.test(String(w.from))?who:`${who}\u2019s ${ag}`} wrote to ${where} at ${hm(w.at)}. It is held for you.`,b:'Read it',go:()=>openPanel('held',null,w)});
  /* an approval and an agent's question are answered on the project day, at the session's row: Look at it goes there, to its first button */
  else if(w.kind==='approval'){/* asked by the guest who drove it then, in its owner's session */const by=w.by||who,in9=s?lab(s):String(w.from).split('/')[1]||'session';/* (a session's name stays whole on its line: it does not break at its hyphen) */out.push({k,t:w.by?[`${by} drives ${who}\u2019s `,h('span',{cls:'nwr9'},in9),', which ',...wantsTo(w.text),`. ${by} asks you to approve it. Answer by ${hm(w.at)}.`]:[`${who} asks you to approve: `,h('span',{cls:'nwr9'},in9),' ',...wantsTo(w.text),`. Answer by ${hm(w.at)}.`],b:'Look at it',go:()=>w.session?HUD.nav.wait(w.session,k):HUD.nav.project()})}
  else{const mine9=s?C.agentName(s.agent):'agent';out.push({k,t:w.kind==='question'?`Your ${mine9} in ${where} asks you something.`:w.kind==='suggestion'?`${who} suggests something in ${where}.`:w.kind==='halt'/* a halt and a process left over ask nothing: they wait for what only the host may do */?`Your ${mine9} in ${where} stops at each tool call until you let it use its tools again.`:w.kind==='leftover'?`Your ${mine9} in ${where} still runs on its own, since Huddle started again.`:[`Your ${s?C.agentName(s.agent):'agent'} in `,h('span',{cls:'nwr9'},where),' ',...wantsTo(w.text),'.'],b:'Look at it',a:w.kind==='question'?`Look at your ${mine9}\u2019s question in ${where}`:w.kind==='suggestion'?`Look at ${who}\u2019s suggestion`:`Look at your ${mine9}\u2019s request in ${where}`,go:()=>!w.session?HUD.nav.project():w.kind==='suggestion'?HUD.nav.session(w.session):HUD.nav.wait(w.session,k)})}}
 /* a teammate's session that runs now and that they let this person watch or drive: it waits for them to join (told.js) */
 /* messages on this person's screen, all that is held at once, refusals by a program (write.js) */
 out.unshift(...(HUD.screens.write?.waits({answer:r=>{HUD.screens.write.open({reply:r,where:'team'});openPanel('w9')},held:()=>{HUD.screens.write.openHeld();openPanel('h9')},heldOpen:ui.panel==='h9',answerOpen:ui.panel==='w9',personOpen:ui.panel==='person'?ui.who:null,person:w=>openPanel('person',w)})||[]).map(el=>({el,k:el.dataset.fy||''})));
/* ... and, before all of it, a session that runs now and waits for them to join: it is gone if they wait (told.js) */
 out.unshift(...(HUD.told?.joins()||[]).map(t=>({k:t.key,t:`${t.title}. It runs now and waits for you to join.`,b:'Join',go:()=>HUD.told.join(t)})));
 for(const p of T.people){if(p.removed||p.me)continue;const k=KEYS(p);if(k.ch)out.push({t:`${C.list(k.ch.map(m=>m.name))} ${k.ch.length===1?'is':'are'} new since you compared words with ${p.name}.`,b:'Compare again',go:()=>openPanel('compare',p.name)})}
 out.push(...(HUD.passkey?.waits()||[]));
 return out}

/* what changed since the last drawing, drawn once as it happens: someone joined a braid, the wheel changed hands,
   someone was taken out, a held message was passed on */
function changes(M){const me=C.me(),snap={drv:{},in:{},out:new Set(M.people.filter(p=>p.removed).map(p=>p.name)),held:new Set(M.msgs.filter(m=>m.held).map(m=>m.id))};
 for(const r of M.ropes){snap.drv[r.id]=r.drive.length?r.drive[r.drive.length-1][1]:r.host;snap.in[r.id]=new Set(r.members.filter(m=>!m.left).map(m=>m.name))}
 const P=PREV;PREV=snap;if(!P)return;let f=null,who=null,said=null;
 for(const r of M.ropes){if(!P.in[r.id])continue;for(const n of snap.in[r.id])if(!P.in[r.id].has(n)){f='join';who=n;said=`${n===me?'You':n} joined ${r.label}.`}
  if(P.drv[r.id]&&P.drv[r.id]!==snap.drv[r.id]){f='drive';who=snap.drv[r.id];said=who===me?`You drive ${r.label} now.`:`${who} drives ${r.label} now.`}}
 for(const n of snap.out)if(!P.out.has(n)){f='out';who=n;said=M.people.find(p=>p.name===n)?.src?.left?`${n} left.`:(b=>b?`${b===C.me()?'You':b} took ${n} out.`:`${n} is taken out.`)(M.people.find(p=>p.name===n)?.src?.outBy)}
 for(const id of P.held)if(!snap.held.has(id)&&M.msgs.some(m=>m.id===id)){f='passed';who=null}
 if(f){ui.flash=f;ui.flashWho=who;flashT=Date.now();if(said)C.say(said)}}

/* ---------- the screen ---------- */
/* an open person's rights are read again every few seconds while the page is in view: a right taken back by a
   teammate goes from here within seconds, without a reload. Drawn again only when something changed. */
setInterval(()=>{const w=ui.who;if(!w||w===C.me()||document.visibilityState!=='visible'||!document.querySelector('#side9'))return;HUD.rights?.personRefresh?.(w)},6000);
/* whether this computer reaches the relay changes with nothing else told to the page: read again while Team is shown,
   and the team read again when it changed, so who is away and who only cannot be reached is said true */
setInterval(async()=>{const rl=HUD.state?.team?.relay;if(!rl||rl.kind==='none'||document.visibilityState!=='visible'||!document.querySelector('#team'))return;
 const tn=await API.teamNow().catch(()=>null);if(tn?.relay&&tn.relay.reached!==HUD.state.team?.relay?.reached)load()},15000);
/* The invitations nobody has used: the ones Huddle lists (made here or by a teammate, on whatever page), and the team link once
   it was copied here. Drawn on Team as one line with nobody on it (teamdraw.js), from the strand of who made the newest;
   each is taken back in the panel Invite. An older Huddle lists none: then the line is there while this page is open */
const invited=(kind,o={})=>{ui.invite={kind,at:Date.now(),...o}};
const until9=t=>t-Date.now()<12*HOUR||K.midnight(t)===K.midnight(Date.now())?hm(t):`${new Date(t).toLocaleDateString('en-GB',{weekday:'long'})} ${hm(t)}`;
const openOnes=()=>(T?.invites||[]).filter(v=>v.until>Date.now());
function invite(){if(!T)return null;let v=ui.invite;const L=openOnes(),came=v=>T.people.filter(q=>v.id?q.machines.some(m=>m.invite===v.id):!q.me&&!q.removed&&q.joined>v.at).sort((a,b)=>a.joined-b.joined)[0];
 if(v&&!v.took){const p=came(v);if(p&&!p.me){v.took=Date.now();v.who=p.name}else if(p||v.until&&v.until<Date.now()||v.id&&T.invites&&T.read>v.at&&!L.some(x=>x.id===v.id))v=ui.invite=null}
 if(v?.took&&Date.now()-v.took>1500)v=ui.invite=null;
 if(!v&&L.length){const n=L[0];v=ui.invite={kind:'words',at:n.made,until:n.until,id:n.id,by:n.by,own:n.own}}
 if(!v)return null;
 const n=L.length+(v.kind==='link'?1:0),last=Math.max(...L.map(x=>x.until));
 return{...v,go:()=>{openPanel('invite',null);requestAnimationFrame(()=>C.$('#side9 .inv9o')?.scrollIntoView({block:'nearest'}))},say:n>1?`${n} invitations.`:v.kind==='link'?`You copied the link at ${hm(v.at)}.`:`${v.own?'For a computer of yours':v.by&&v.by!==C.me()?`${C.poss(v.by)} invitation`:'Your invitation'}, until ${until9(v.until)}.`}}
/* each of them, in the panel: whose, how long, and taking it back, which is at once */
function openList(){const L=openOnes();if(!L.length)return null;
 const back=async v=>{const r=await D.ask('back:'+v.id,API.takeBack(v.id));if(r.ok){if(ui.words?.id===v.id)ui.words=null;if(v.own&&L.filter(x=>x.own).length===1)ui.meWait=ui.meWords=null;ui.backNo=null}else ui.backNo=r.error;await load()};
 return h('div',{cls:'inv9o'},h('h3',{},'Not used yet'),h('ul',{},L.map(v=>h('li',{},h('span',{},v.own?'For a computer of yours':v.by===C.me()?'Yours':C.poss(v.by),h('small',{},`until ${until9(v.until)}`)),HUD.kit.act('back','Take it back',()=>back(v),{key:'tm:back:'+v.id,label:`Take back ${v.own?'the invitation for a computer of yours':v.by===C.me()?'your invitation':`${C.poss(v.by)} invitation`}, made at ${hm(v.made)}`})))),ui.backNo?D.bad(ui.backNo):null)}
let WAS9=new Set();
function openPanel(kind,who,held){if(!ui.panel){ui.opener=D.spot(document.activeElement);ui.y9=D.narrow()?C.$('#scroll').scrollTop:null}ui.panel=kind;ui.who=who;ui.held=held||null;ui.passed=null;ui.sureMachine=null;ui.sureTeam=false;ui.outBad=null;ui.cmpBad=false;ui.newLink=false;ui.noWin=null;ui.keys=null;loadPanel();C.redraw();requestAnimationFrame(()=>C.$(kind==='w9'?'#wtext9':'#side9 h2')?.focus())}
async function loadPanel(){const w=ui.who,k=ui.panel;try{if(k==='invite'){if(!ui.link){ui.linkNo=null;try{ui.link=(await API.link(false)).link}catch(e){ui.linkNo=e.message||String(e)}}}else if(w&&w!==C.me()){const a=await API.keys(w).catch(()=>null);if(ui.who!==w)return;ui.keys=a}}catch(e){C.say(e.message)}await G.still();C.redraw()}
S.openWrite=()=>openPanel('w9');
/* a person's place, at what the two of you wrote (from a session's page: Read what you and alice wrote) */
S.openPerson=p=>{HUD.screens.write?.focusBetween?.(p);openPanel('person',p)};
const close=()=>{const w=ui.who;if(ui.panel==='w9')HUD.screens.write?.close();else if(ui.panel==='h9')HUD.screens.write?.heldReset();ui.panel=null;ui.who=null;C.redraw();/* the keyboard goes back to what opened the panel, else to the person's name, else to the headline */const o=ui.opener,y=ui.y9;ui.opener=null;ui.y9=null;requestAnimationFrame(()=>{(D.back(o)||w&&C.$(`#p9 [data-k="nm:${CSS.escape(w)}"]`)||C.$('#p9 .tm-lede'))?.focus({preventScroll:y!=null});/* narrow, the panel stood under the page: back to where it was read */if(y!=null)C.$('#scroll').scrollTop=y})};
addEventListener('keydown',e=>{if(e.key==='Escape'&&ui.panel&&HUD.nav.where()==='team'){e.preventDefault();close()}});
const openName=n=>{if(n===C.me())HUD.nav.place('computer');else{const p=T.people.find(q=>q.name===n);if(p&&!p.removed)openPanel('person',n)}};
/* when this team began, for who draws beside it (parts.js): the first person's day */
S.since=()=>T?Math.min(...T.people.map(p=>p.joined||Infinity)):0;
S.draw=()=>{if(!T){D.mount(err?h('section',{id:'team'},h('p',{cls:'lead9'},err)):G.reading('team','Reading the team'));if(!err&&!loading)load();return}
 const me=C.me(),M=model(),narrow=D.narrow(),tiny=D.width()<560,panel=!!ui.panel,Wd=D.width()-(narrow?32:56);
 /* a name is named by itself; where its phrase is not shown (a big team), the phrase goes with it for a screen reader */
 for(const p of M.people){p.say=say(M,p);if(M.people.length<=8)p.say.aria=null}
 /* a change is drawn moving once, on the drawing that first shows it; the next drawings show it still */
 changes(M);if(ui.flash&&Date.now()-flashT>100){ui.flash=null;ui.flashWho=null}
 const sec=h('section',{id:'team',cls:'tg-team'+(ui.flash?' tg-'+ui.flash:'')}),L=lede(M),WT0=waits(),WT9=WT0.filter(w=>!w.el?.dataset?.quiet),Q9=WT0.filter(w=>w.el?.dataset?.quiet)/* quiet lines (refusals this person or a program here made): grey, under what waits, never counted with it (DECISIONS 12) */;
 const top=h('div',{cls:'tm-top'});sec.append(top);
 top.append(h('h1',{cls:'tm-lede',tabindex:'-1'},nob(L[0]),h('span',{},nob(L[1]))));
 /* alone, the next step stands right under the sentence that names it (docs/look.md: near the top left) */
 if(M.people.every(p=>p.me||p.removed)){const p=M.people.find(q=>q.me);if(p?.say?.acts){top.append(h('div',{cls:'row9 tm-first'},p.say.acts.map(([t,f,a],i)=>D.btn(t,f,i?'k o':'k',a?{'aria-label':a}:undefined))));p.say={...p.say,acts:null}}}
 /* what waits for you stands under the headline, side by side in the page's columns (docs/look.md): three at most, then
    how many more, which opens them; only the first has a filled button */
 if(!ui.panel&&WT9.length<=3)ui.allWaits=false;
 if(WT9.length){const shown=ui.allWaits||WT9.length<=3?WT9:WT9.slice(0,3);
  /* an open panel stands over the right column: what lies under it stays there (nothing moves), and is counted with the
     rest; opened, all of them stand in the columns left of the panel (page.css, .pnl9) */
  const wide9=ui.panel&&innerWidth>=900,under=i=>!ui.allWaits&&wide9&&(innerWidth>=1200?i%3===2:i%2===1),hid=shown.filter((w,i)=>under(i)),more=WT9.length-shown.length+hid.length,to=hid.length?shown.indexOf(hid[0]):3;
  const els=shown.map((w,i)=>{const e=w.el||h('div',{cls:'tm-wait','data-fy':w.k||null},h('p',{},w.t),w.b?(w.later?D.row(D.btn(w.b,w.go,'k s',w.a?{'aria-label':w.a}:{}),HUD.kit.ib('clock','Not now',w.later,{key:'tm:later:'+(w.k||i),cls:'q'})):D.btn(w.b,w.go,'k s',w.a?{'aria-label':w.a}:{})):null);for(const b of e.querySelectorAll('button.k:not(.o)')){if(i)b.classList.add('o');else if(ui.panel&&ui.out9){/* (outlined in the last drawing: it starts so, and is not seen to fade) */b.classList.add('o');b.dataset.one=''}}/* (it moves as one, bar, words and buttons, when a panel comes: kit.js glide) */e.dataset.k||='wt:'+(w.k||e.textContent.slice(0,60));
   /* (under the panel it is not in sight: the line that counts it has its key, told.js) */if(under(i)){if(e.dataset.fy){e.dataset.fy0=e.dataset.fy;delete e.dataset.fy}}else if(e.dataset.fy0){e.dataset.fy=e.dataset.fy0;delete e.dataset.fy0}return e});
  /* what moves up into the panel's place as the panel opens never stood there: it is not shown on its way under it */
  const wk9=shown.map(w=>w.k||w.t?.textContent||String(w.t||w.el?.textContent||''));if(!ui.panel)WAS9=new Set(wk9);else els.forEach((e,i)=>{if(!WAS9.has(wk9[i]))e.classList.add('unw9')});
  if(more)els.push(h('div',{cls:'tm-wmore','data-fy':[...hid,...WT9.slice(shown.length)].map(w=>w.k).filter(Boolean).join(' ')||null},HUD.kit.act('down',`${more} more`,()=>{ui.allWaits=true;C.redraw();requestAnimationFrame(()=>C.$(`#team .tm-waits .tm-wait:nth-child(${to+1}) button`)?.focus())},{key:'tm:waits',label:`${capital(num(more))} more ${more===1?'waits':'wait'} for you`})));
  /* opened, it closes the same way */
  else if(ui.allWaits&&(WT9.length>3||wide9&&WT9.length>(innerWidth>=1200?2:1)))els.push(h('div',{cls:'tm-wmore up9'},HUD.kit.act('down','Fewer',()=>{ui.allWaits=false;C.redraw();requestAnimationFrame(()=>C.$('#team .tm-wmore button')?.focus())},{key:'tm:waits',label:'Show fewer of what waits for you'})));
  top.append(h('div',{cls:'tm-waits'+(wide9&&ui.allWaits?' pnl9':''),role:'region','aria-label':'Waits for you'},els))}
 if(Q9.length)top.append(h('div',{cls:'tm-quiet'},Q9.map(w=>w.el)));
 /* No window on this computer: nothing up front; what needs it says so on itself (D.win), This computer says why */
 const big=M.people.length>8;
 /* what can be done from here: one line at the right of the clock, Invite someone and This computer, and one more word
    that opens the rest; a big team finds a person there too */
 /* every way on from here is an icon whose name comes on hover and focus; five fit in a row, so none hides behind More (docs/look.md) */
 const K=HUD.kit,alone9=M.people.every(p=>p.me||p.removed),/* (nobody else, and nothing done yet) */lone=M.people.every(p=>p.me||p.removed)&&!M.people.some(p=>p.solos.length)&&!hadAny(C.me()),rest=[HUD.screens.write&&!alone9?K.ib('msg','Write to everyone',()=>{const ppl=M.people.filter(q=>q.name!==C.me()&&!q.removed).map(q=>q.name);if(ppl.length)HUD.screens.write.writeTo(ppl,{where:'team'});else HUD.screens.write.open({where:'team',how:'all'});openPanel('w9')},{key:'tm:writeall',cls:'q'}):null,HUD.screens.rights?K.ib('key','Who may do what',()=>HUD.nav.place('rights'),{key:'tm:rights',cls:'q'}):null,K.ib('day','What last week came to, in all projects',()=>HUD.nav.place('sum',{period:'lastweek',scope:{kind:'all'}}),{key:'tm:lastweek',tip:'Last week',cls:'q'}),/* leave the team, or delete it when nobody else is in it: the question is asked on This computer */HUD.screens.computer?.leave&&HUD.state?.team?K.ib(HUD.screens.computer.alone()?'bin':'out',`${HUD.screens.computer.alone()?'Delete':'Leave'} ${HUD.state.team.name}`,()=>HUD.screens.computer.leave(),{key:'tm:leave',cls:'q'}):null].filter(Boolean);
 /* (a big team: the field and Invite someone, then the icons, two groups that keep one line while it holds) */
 const find=big?D.field('sm tm-find','Find a person',{placeholder:'Find a person',value:ui.find,input:v=>{ui.find=v;mark(true)},enter:()=>{const r=C.$('#team .tm-r:not(.tm-miss)');if(r)openName(r.dataset.who)}}):null,
  inv=lone?null:K.act('invite','Invite',()=>openPanel('invite',null),{key:'tm:invite',label:'Invite someone'}),comp=tiny&&big?null:K.ib('computer','This computer',()=>HUD.nav.place('computer'),{key:'tm:computer',cls:'q'});
 const acts=h('div',{cls:'tm-acts kl9'+(narrow?' nar':'')+(big?' big':'')},...(big?(narrow?[h('div',{cls:'tm-g'},find,inv),h('div',{cls:'tm-g'},comp,...rest)]:[h('div',{cls:'tm-g'},inv,h('span',{cls:'tm-ics kl9'},comp,...rest)),h('div',{cls:'tm-g'},find)]):[inv,h('span',{cls:'tm-ics kl9'},comp,...rest)]));
 const side=panel?sidePanel(M):null;
 D.mount(sec,side);
 if(side&&!narrow)document.body.classList.add('side9on');else document.body.classList.remove('side9on');
 const groups=G.order(M,me);
 const Gr=G.draw(M,{width:Wd,narrow,tiny,panel,focus:ui.who,who:ui.flashWho,groups,invite:invite(),onName:openName,onSession:id=>HUD.nav.session(String(id).replace(/~\d+$/,'')),flash:ui.flash});
 if(!narrow){/* (one line, as the prototype's: a big team's field at the names' x, the links after it, the last at the margin) */
  if(big)D.at(acts,Gr.nameX,0,{w:Wd-Gr.nameX});else D.at(acts,Gr.nameX,0);Gr.stage.querySelector('.tm-axis').append(acts)}else sec.append(acts);/* (narrow, the line stands between the waits and the axis) */
 sec.append(Gr.stage);if(G.read(Gr.stage,Gr.Y))sec.classList.add('come9');
 /* (an open invitation's line moves on its own, so it goes along by hand when what stands over the drawing changes its height) */
 {const g=Gr.stage.querySelector('.tm-open'),y=g?Gr.stage.getBoundingClientRect().top+C.$('#scroll').scrollTop+Gr.Y[Object.keys(Gr.Y).find(k=>k.endsWith('invite'))]:null;if(g&&ui.invY!=null&&Math.abs(ui.invY-y)>1.5&&!C.still.matches)g.animate([{transform:`translateY(${ui.invY-y}px)`},{transform:'none'}],{duration:200,easing:'cubic-bezier(.2,.75,.2,1)'});ui.invY=y}
 /* (a big team where even the field and Invite someone have no room at the names' x: the line stands above the
    clock, left, as on a phone, rather than squeeze the field) */
 const fd=big&&!narrow?acts.querySelector('.tm-find'):null;
 if(fd&&fd.getBoundingClientRect().width<88){acts.classList.add('nar');for(const k of['position','left','top','width'])acts.style.removeProperty(k);sec.insertBefore(acts,Gr.stage)}
 if(ui.flashWho)Gr.stage.querySelector(`.tm-r[data-who="${CSS.escape(ui.flashWho)}"]`)?.classList.add(ui.flash==='out'?'tg-leave':ui.flash==='join'?'tg-arrive':'tg-none');
 /* the key, in words, under the days */
 if(Gr.clock.histW)sec.append(G.how('team','Left of the line, the 13 days before today: a bead where someone worked in a project you share, and a line of your colour under it where you were in one session together. Work outside your projects is not shown.'));
 /* narrow: the words that do not fit beside the drawing follow it, a row each, with what can be done */
 if(narrow){const ul=h('ul',{cls:'tm-list'});
  /* the list keeps the drawing's groups, each set apart under its small grey word, as the drawing has them */
  const HEAD={here:'Here, nothing in your projects today',away:'Away',new:`New in ${M.name}`};
  for(const[gi,g]of groups.entries())for(const n of g.names){if(gi&&g.head&&n===g.names[0]&&HEAD[g.head])ul.append(h('li',{cls:'tm-lh'},h('span',{}),h('p',{},HEAD[g.head])));const p=M.people.find(q=>q.name===n),s=p.say||{},off=!p.online||!!p.removed;
   const sw=D.svg(22,10);sw.append(D.fibre('M2 5H20',D.col(n),off?1.5:4,{dash:D.dash(n)}));
   ul.append(h('li',{cls:off?'off':'','data-who':n},sw,h('div',{},h('p',{},h('button',{cls:'nm',on:()=>openName(n)},n===me?'You':n),' ',h('span',{cls:'d'},s.d||'')),
    s.x||s.xl?h('p',{cls:'x'},s.x||'',s.xl?[' ',G.step(s.xl,n)]:null):null,
    /* (a big team's list asks to join with an underlined word, as the prototype's twenty) */
    s.door?s.door(D.width()-32):null,s.act?big&&s.act[0]==='Ask to join'?h('p',{cls:'x'},D.lnk(s.act[0],s.act[1],s.act[2]?{'aria-label':s.act[2]}:undefined)):D.row(D.btn(s.act[0],s.act[1],'k o s',s.act[2]?{'aria-label':s.act[2]}:undefined)):null,s.acts?D.row(...s.acts.map(([t,f,a],i)=>D.btn(t,f,i?'k o s':'k s',a?{'aria-label':a}:undefined))):null)))}
  /* on a phone, This computer also closes the list (a big team's line of links has no room for it) */
  if(tiny)ul.append(h('li',{cls:'tm-lc'},h('span',{}),h('div',{},HUD.kit.act('computer','This computer',()=>HUD.nav.place('computer'),{key:'tm:computer2'}))));
  sec.append(ul)}
 Gr.place();mark();
 /* one filled button on the screen: with a panel open, the panel's own step (it is what the person is doing, and the
    rest of the page has stepped back); else the first wait's; every other button on Team is outlined (DECISIONS 11) */
 /* (and with nothing waiting, the first filled one of the page, the panel's when one is open: never two, as bob saw with
    Make a project with dana and with eli) */
 const one=()=>{const c=C.$('#team .tm-waits [data-one]');c?.classList.remove('o');const first=ui.panel&&(C.$('#side9 button.k:not(.o)')||ui.out9&&C.$('#side9 .read9')/* (its step is still being read: what was filled stays so, and changes once, when the panel has a step of its own) */)||(WT9.length?C.$('#team .tm-waits button.k:not(.o)'):C.$('#team button.k:not(.o)'));for(const b of document.querySelectorAll('#team button.k:not(.o),#side9 button.k:not(.o)'))if(b!==first)b.classList.add('o')};one();requestAnimationFrame(()=>{one();ui.out9=!C.$('#team .tm-waits button.k:not(.o)')});/* (at once, so that no button is drawn filled and then fades; and again for what a panel adds after) */
 ui.flash=null;ui.flashWho=null};
/* find a person: everyone else steps back */
function mark(tell){const q=ui.find.trim().toLowerCase();let n=0;for(const r of document.querySelectorAll('#team [data-who]')){const miss=!!q&&!r.dataset.who.toLowerCase().includes(q);r.classList.toggle('tm-miss',miss)}
 if(q)n=new Set([...document.querySelectorAll('#team .tm-r[data-who],#team .tg-qn[data-who]')].filter(r=>!r.classList.contains('tm-miss')).map(r=>r.dataset.who)).size;
 document.querySelector('#team .tm-ink')?.classList.toggle('tg-findon',!!q);if(tell&&q)C.say(n===1?'1 person matches':`${n} people match`)}

/* Who came in, as a drawing (design3 admit9): your own hair from the day the team began to now; each one let in
   leaves it on the day they came and settles on a row of their own, newest on top so that no branch crosses another;
   an open ring at the end for the next. Six at most are drawn: the newest. */
/* a long name beside a drawing of fixed width: its first part, as long as it names no one else in the list (the whole on hover); never cut in the middle */
const short9=(n,all)=>{n=String(n||'');if(n.length<=16)return n;const p=n.split('-');for(let i=1;i<p.length;i++){const a=p.slice(0,i).join('-');if(a.length>=3&&!all.some(q=>q!==n&&(q===a||String(q).startsWith(a+'-'))))return a}return n};
function admit(items,o={}){const me=C.me(),W=330,P=24,list=[...items].filter(x=>x.at).sort((a,b)=>b.at-a.at),more=list.length>6?list.length-6:0,shown=list.slice(0,6);
 /* (the label at the ring may be two lines, each whole: never a word cut) */
 const ll=[].concat(o.label||''),H=22+(shown.length+(more?1:0))*P+(shown.length||more?0:18*(ll.length-1)),box=h('div',{cls:'adm9','aria-hidden':'true'});box.style.height=H+'px';
 const svg=D.svg(W,H);svg.classList.add('tm-ink');box.append(svg);
 const now=Date.now(),t0=Math.min(T.since||now,...list.map(x=>x.at)),xe=W-150,X=t=>4+(t-t0)/Math.max(1,now-t0)*(xe-8),y0=9,mc=D.col(me);
 svg.append((l=>{if(o.wait){l.classList.add('adw9')}return l})(D.fibre(`M4 ${y0}H${xe-6}`,mc,o.mine?3:1.5)));
 const lab=(y,kids)=>{const e=h('span',{cls:'kl'},...kids);e.style.left=(xe+10)+'px';e.style.top=(y-9)+'px';box.append(e)};
 shown.forEach((x,i)=>{const y=y0+(i+1)*P,xa=Math.max(4,Math.min(X(x.at),xe-50)),x2=Math.min(xa+44,xe-4),c=D.col(x.who);
  svg.append(D.fibre(D.curve(xa,y0,x2,y,.55)+`H${xe}`,c,2.2),D.pin(xa,y0,x.who,{r:2.6}));lab(y,[h('b',{title:x.name},short9(x.name,shown.map(q=>q.name))),' '+D.day(x.at)])});
 if(more)lab(y0+(shown.length+1)*P,[`${more} more, the last on ${D.day(list[6].at)}`]);
 svg.append(D.ring(xe,y0,o.mine?mc:'var(--dot)',{r:4.2}));lab(y0,ll.flatMap((t,i)=>i?[h('br'),t]:[t]));
 return box}
/* a refusal from the daemon (too many windows, this computer offline) is said in the panel, where the step was */
const said=r=>{const e=r.error||null;if(!e)return false;ui.noWin=e;C.redraw();return true};
/* the twelve words as the prototype sets them (design3 compare): three columns, each word after its number; each
   computer's key in fours, as it is read aloud */
/* (in even groups, never a stub at the end: eight as 4+4, ten as 5+5, twelve as 4+4+4) */
const key4=k=>{const t=String(k||'').toUpperCase(),n=t.length,g=[4,5,3].find(q=>n%q===0)||4;return t.replace(new RegExp(`(.{${g}})(?=.)`,'g'),'$1 ')};
const words9=(K,who)=>{const kl=(m,isNew)=>h('span',{cls:'kl'},m.machine+' ',h('code',{cls:'mono'},key4(m.key)),isNew?h('b',{},' new since you compared'):null);
 return[h('ol',{cls:'words9 mono','aria-label':'The twelve words'},K.words.map(w=>h('li',{},w))),
  h('div',{cls:'keys9'},h('div',{},h('span',{},'Yours'),h('span',{},K.mine.map(m=>kl(m)))),h('div',{},h('span',{},`${who}\u2019s`),h('span',{},K.theirs.map(m=>kl(m,m.compared===false&&K.theirs.some(x=>x.compared))))))]};
/* ---------- the panel ---------- */
let IN9='';
function sidePanel(M){const k=ui.panel,w=ui.who,p=T.people.find(q=>q.name===w),S9=[],me=C.me();
 if(k==='w9'||k==='h9'){const WR=HUD.screens.write;return h('aside',{id:'side9','aria-label':k==='w9'?'Write':'Held for you'},k==='w9'?WR.panel({close}):WR.heldPanel({close,change:()=>HUD.nav.place('computer')}))}
 const top=(t,as,o={})=>{S9.push(HUD.kit.ib('x','Close',close,{key:o['data-k']||'side9-close',cls:'shut'}),h('h2',{tabindex:-1,'data-k':'side9-h'},t));if(as)S9.push(h('p',{cls:'as'},as))};
 const inSince=p?`In ${T.name} since ${D.day(p.joined)}.${p.by?` ${p.by===me?'You':p.by} let ${w} in.`:''}`:'';
 if(k==='invite'){top('Invite someone','Whoever joins sees names and computers. Projects decide the rest.');
  const mp=T.people.find(q=>q.me),here=T.machine,first=q=>[...q.machines].sort((x,y)=>(x.joined||0)-(y.joined||0))[0];
  /* the people this computer let in: their first computer joined through it */
  const lets=T.people.filter(q=>!q.me&&!q.removed&&first(q)?.by_machine===here),byHere=lets.filter(q=>first(q).came!=='words').map(q=>({name:q.name,who:q.name,at:first(q).joined||q.joined})),byWords=lets.filter(q=>first(q).came==='words').map(q=>({name:q.name,who:q.name,at:first(q).joined||q.joined}));
  /* words work once: those shown here are retired the moment someone comes in with them */const usedBy=ui.words?.id?T.people.find(q=>q.machines.some(m=>m.invite===ui.words.id)):null;if(usedBy){ui.wordsUsed={name:usedBy.name,at:(usedBy.machines.find(m=>m.invite===ui.words.id)||{}).joined||Date.now()};ui.words=null}
  S9.push(h('h3',{},'The team link'),admit(byHere,{label:'someone new',wait:!ui.link&&!ui.linkNo}),ui.link?h('p',{cls:'link9 mono',title:ui.link,'data-link':ui.link},twoLines(ui.link)):ui.linkNo?D.bad(ui.linkNo):h('p',{cls:'lwait9',role:'status'},'Getting the link'));
  if(ui.newLink)S9.push(D.done('This is the new link. The old one stopped working; everyone already in stays.'));
  S9.push(D.row((b=>{if(!ui.link)b.disabled=true;b.addEventListener('click',()=>{if(!ui.link)return;if(!ui.invite||ui.invite.took||ui.invite.kind==='link'){invited('link');C.redraw()}});return b})(D.copyBtn(ui.link||'','Copy the link','k')),ui.newLink?null:HUD.kit.act('again','Make a new link',async()=>{ui.noWin=null;const r=await D.ask('link',API.link(true));if(said(r))return;if(r.ok&&r.link){ui.link=r.link;ui.newLink=true;C.redraw()}},{key:'tm:newlink'})),ui.newLink?null:D.say('Anyone with it can join. Send it privately.','m'),
   /* without a relay, whoever joins has to reach this computer itself */
   HUD.state?.relay?.kind==='none'?D.say(`${T.name} has no relay: whoever joins has to be on ${(HUD.state.relayAddresses||[]).some(a=>a.kind==='vpn')?'your VPN or on this network':'this network, or on one VPN with this computer'}.`,'m'):null);
  S9.push(h('h3',{},'Four words for one person'),admit(byWords,{label:ui.words?['one person, once',`within ${C.plural(ui.words.hours,'hour')}`]:'one person, once'}));
  if(ui.wordsUsed&&!ui.words)S9.push(D.say(`${ui.wordsUsed.name} came in with the four words at ${hm(ui.wordsUsed.at)}. They worked once and no longer do.`,'m'));
  if(ui.words)S9.push(h('p',{cls:'code9b w mono'},ui.words.words),D.say(`They work once, within ${ui.words.hours} hours, while this computer is online.`,'m'),D.row(D.copyBtn(ui.words.words,'Copy the words','k')));
  else S9.push(D.row(D.btn('Make four words',async()=>{ui.noWin=null;const r=await D.ask('words',API.invite(false,24));if(said(r))return;if(r.ok&&r.words){ui.words={words:r.words,hours:r.hours||24,id:r.id||null};invited('words',{id:r.id||null,until:Date.now()+(r.hours||24)*HOUR});ui.wordsUsed=null;C.redraw();load()}},'k o')));
  S9.push(openList());
  /* your other computers, on the days they joined as you */
  const mine=(mp?.machines||[]).filter(m=>m.name!==here).map(m=>({name:m.name,who:mp.name,at:m.joined}));
  S9.push(h('h3',{},'Another computer of yours'),admit(mine,{label:'joins as you',mine:mp?.name}));const cd=D.code('me-words'),mw=ui.meWait&&!ui.meWait.joined?ui.meWait:null;
  if(cd)S9.push(D.wcode(cd.code,'These words let a computer in as you, so Huddle asks first. Nothing is made yet.',()=>D.hide('me-words')));
  else if(mw)S9.push(h('p',{cls:'code9b w mono'},mw.code),D.say(`Type them on your other computer within ${C.plural(Math.max(1,Math.ceil((mw.until-Date.now())/HOUR)),'hour')}, while this computer is online.`,'m'),D.row(D.copyBtn(mw.code,'Copy the words','k')));
  else if(ui.meWords&&!ui.meWait)S9.push(D.done(ui.meWords));
  else S9.push(D.row(D.win(D.btn('Make the words',async()=>{ui.noWin=null;const r=await D.ask('me-words',API.invite(true,24));if(said(r))return;/* confirmed with the passkey: as a confirmed window */if(r.ok&&r.said&&!r.confirm&&HUD.passkey?.ready())S.confirmed('me-words',{state:'confirmed',message:r.said});else if(r.ok&&r.said&&!r.confirm){ui.meWords=r.said;C.redraw()}},'k o'),1)));
  if(ui.noWin)S9.push(D.bad(ui.noWin))}
 else if(k==='held'){const m=ui.held,V=C.view()||{},s=(V.sessions||[]).find(x=>x.id===m?.session),who=String(m?.from||'').split('/')[0];
  const fs=m?sender(V,m):null,ag=fs?C.agentName(fs.agent):'agent',mine=s?C.agentName(s.agent):'agent';
  /* written on the page or with `huddle send` (from no session): the person wrote it, not an agent of theirs */
  const typed=/\/terminal(@|$)/.test(String(m?.from||''))&&!m?.from_session;
  /* once passed on or refused, the heading says so; its Close at the top is the panel's one Close (FOUND 7) */
  top(ui.passed?(ui.heldNo?'A message you refused':'A message you passed on'):'A message held for you',m?`${typed?who:`${who}\u2019s ${ag}${fs?` in ${lab(fs)}`:''}`} wrote to your ${mine} in ${s?lab(s):'your session'} at ${hm(m.at)}.`:null,ui.passed?{'data-k':'held-close'}:{});
  if(m)S9.push(h('div',{cls:'held9'},C.marked(m.text||'')));
  const cd=D.code('held');
  if(ui.passed)S9.push(D.done(ui.passed));
  else if(cd)S9.push(D.wcode(cd.code,`The window shows the message again. Passed on, it reaches your ${mine} as it is.`,()=>D.hide('held')));
  else if(m&&(T?.people||[]).some(p=>p.name===who&&p.removed))S9.push(D.say(`${who} is no longer in the team, so it cannot be passed on. Your ${mine} has not seen it.`,'m'),D.row(HUD.kit.act('no','Set it aside',async()=>{ui.heldNo=true;const r=await D.ask('held',API.viewAct({act:'held',id:m.id,pass:false}));if(r.ok){ui.passed='Set aside.';C.say(ui.passed);C.refetch(0);C.redraw()}})));
  else if(m)S9.push(D.say(`Held until you pass it on. Your ${mine} has not seen it.`,'m'),D.row(D.btn('Pass it on',async()=>{ui.heldNo=false;const r=await D.ask('held',API.viewAct({act:'held',id:m.id,pass:true}));if(r.ok&&!r.confirm){ui.passed=r.said||'Passed on.';C.say('Passed on.');HUD.rights?.personStale?.(who);C.refetch(0);C.redraw();requestAnimationFrame(()=>C.$('#side9 [data-k="held-close"]')?.focus())}}),D.btn('Refuse',async()=>{ui.heldNo=true;const r=await D.ask('held',API.viewAct({act:'held',id:m.id,pass:false}));if(r.ok){ui.passed=r.said||'Refused.';C.say(ui.passed);HUD.rights?.personStale?.(who);C.refetch(0);C.redraw();requestAnimationFrame(()=>C.$('#side9 [data-k="held-close"]')?.focus())}},'k o')));
  /* and how that person's agents' messages are handled here, with the word to change it */
  if(who&&who!==me&&T.people.some(q=>q.name===who&&!q.removed))HUD.rights?.teamMsgs?.(S9,who,{open:m&&!ui.passed?1:0})}
 else if(k==='compare'||k==='compared'){top(`Compare words with ${w}`,'By voice or in person.');const KY=ui.keys,cd=D.code('compare');
  if(k==='compared'){const ms=(p?.machines||[]).map(m=>m.name);S9.push(D.done(`Words compared at ${hm(ui.comparedAt||Date.now())}. ${C.list(ms)} ${ms.length===1?'is':ms.length===2?'are both':'are all'} ${w}\u2019s.`))}if(k==='compared')S9.push(D.say(`On this computer only. ${w} does the same on their page.`,'m'),D.row(D.btn('Close',close,'k o s'),HUD.kit.act('bin','Forget the compared words',async()=>{const r=await D.ask('forget',API.forget(w));if(r.ok){ui.panel='compare';load();loadPanel()}})));
  else if(cd)S9.push(D.wcode(cd.code,'The window shows the words and computers again. Check them once more there.',()=>D.hide('compare')));
  else if(!KY)S9.push(G.rows('Reading the words'));
  else{const ms=p?.machines||[];S9.push(...words9({...KY,theirs:KY.theirs.map(t=>({...t,compared:ms.find(m=>m.name===t.machine)?.compared}))},w),D.say(`Read them to ${w} and listen to ${w}\u2019s. Both of you must see the same computers.`,'m'));
   /* Huddle's window cannot open here: said where the step is, as the prototype says it (design3 compare-nowin) */
   const nw=HUD.state?.window&&HUD.state.window.ok===false?HUD.state.window:null;
   /* the window's reason, then what to do about it, ending in the step (design3 compare-nowin): They all match stays
      the filled main step, pressing it tries the window again */
   const why=nw?String(nw.why||'').replace(/^Huddle cannot open its window on this computer:\s*/,'').split(/(?<=\.)\s+/).filter(x=>!/`/.test(x)).join(' ').replace(/^./,c=>c.toUpperCase()).replace(/\.?$/,'.'):'',fix=nw&&/\b(Add|Install)\b/.test(why);
   /* no screen at all (a workspace, a server): it will never open here, so the page says what can be done instead */
   const none=nw&&/^(Huddle cannot open its window on this computer:\s*)?no screen/i.test(String(nw.why||''));
   if(ui.noWin)S9.push(h('p',{cls:'bad'},String(ui.noWin).split(/(?<=\.)\s+/).filter(x=>!/`/.test(x)).join(' ')));
   else if(none&&HUD.passkey?.ready())S9.push(D.say(`You confirm it with your passkey, on your team\u2019s relay. It counts only on this computer.`,'m'));
   else if(none)S9.push(h('p',{cls:'bad'},'This computer has no screen, so words compared here cannot be recorded here yet.'),D.say(`Compare them with ${w} all the same, so ${w} can record yours on their computer. To record ${w}\u2019s, compare again from a computer of yours that has a screen and is in ${T.name}.`,'m'));
   else if(nw)S9.push(h('p',{cls:'bad'},fix?'Huddle could not open its window, so nothing was recorded.':'Huddle cannot open its window on this computer, so words compared here cannot be recorded.'),D.say(fix?`${why.replace(/,? and the window opens\.$/,'.')} Then press They all match again.`:`${why} ${/desktop session/i.test(why)?'Start one, then press They all match again.':'Once it can open here, press They all match again.'}`,'m'));
   const match=D.btn('They all match',async()=>{ui.noWin=null;const r=await D.ask('compare',API.compare(w,KY.digest));if(r.ok&&!r.confirm)S.confirmed('compare',{state:'confirmed'});else if(!r.ok){ui.noWin=r.error||null;C.redraw()}});
   S9.push(D.row(none?D.win(match,1):match,D.btn('They do not',()=>{ui.cmpBad=true;C.redraw()},'k o')));
   if(ui.cmpBad)S9.push(h('div',{cls:'sure'},h('p',{},`Then someone may be in ${T.name} as ${w}, or as you. Give ${w} nothing until you know. If ${w} does not know one of these computers, take it out.`),D.row(...ms.map(m=>D.btn(`Take out ${m.name}`,()=>{ui.panel='person';ui.sureMachine=m.name;C.redraw();requestAnimationFrame(()=>{const q=C.$('#side9 .sure');q?.scrollIntoView({block:'center'});q?.querySelector('button')?.focus({preventScroll:true})})},'k o')))))}}
 else if((k==='person'||k==='give')&&p){personPanel(S9,M,w,p,k==='give',top,inSince)}
 const a=h('aside',{id:'side9','aria-label':'Details'},...S9);/* (once, as it opens: drawn again, it stays where it is read) */const k9=(ui.panel||'')+':'+(ui.who||'');if(D.narrow()&&(IN9!==k9||!C.$('#side9')))requestAnimationFrame(()=>a.scrollIntoView({block:'start',behavior:'auto'}));IN9=k9;return a}
/* A person, in the agreed order (design3 team-bob, person-gus, give, offline, remove): since when and who let them in;
   what is true of them now; their 13 days; their computers; what they may do in your sessions, with Take back each,
   and Give them more; what you may in theirs; how their agents' messages are handled here; taking them out. Giving
   and the question before taking them out keep to what they are about: the computers step aside meanwhile. */
function today9(w,M,mp){const n0=Date.now(),m0=K.midnight(n0),sid=x=>String(x.id).split('~')[0];
 /* each session of theirs since midnight, alone or with others, from the drawing's own model: one row a session */
 const ss=[...(mp?.solos||[]),...M.ropes.filter(r=>r.members.some(m=>m.name===w))].filter(s=>(s.end??n0)>=m0).sort((a,b)=>a.start-b.start);
 /* nothing today: the strand below says so, once */
 if(!ss.length)return[];const out=[h('h3',{},'Today')];
 /* two of one name begun in one minute read alike: each then carries the end of its id, as in who may do what */
 const nm9=s=>`${s.label} ${hm(s.start)}`,tag=s=>ss.some(q=>q!==s&&nm9(q)===nm9(s))?` ${sid(s).slice(-4).toLowerCase()}`:'';
 out.push(h('ul',{cls:'l9 td9','aria-label':`What ${w} did today`},ss.map(s=>h('li',{},h('div',{},h('button',{cls:'lnk',on:()=>HUD.nav.session(sid(s))},(s.label||'a session')+tag(s)),
  h('span',{},`${hm(Math.max(s.start,m0))}${s.end!=null?` to ${hm(s.end)}`:', still running'}${s.host&&s.host!==w?`, in ${C.poss(s.host)} session`:''}${s.text?`. ${s.text}`:''}`))))));
 out.push(D.say(`What ${w} asks an agent shows only in sessions you join.`,'m'));
 return out}
function personPanel(S9,M,w,p,giving,top,inSince){const me=C.me(),mp=M.people.find(q=>q.name===w),asking=ui.sureTeam||!!D.code('out:'+w);
 top(w,inSince);
 /* the name with the person's dot: the colour that is theirs on every screen */
 {const h2=S9.find(e=>e instanceof Element&&e.tagName==='H2');if(h2){const d=h('i',{cls:'dot9p','aria-hidden':'true'});d.style.background=D.col(w);h2.prepend(d)}}
 const wrf=()=>{HUD.screens.write.writeTo(w,{where:'team'});openPanel('w9')},wr=w!==me&&HUD.screens.write?HUD.kit.ib('msg',`Write to ${w}`,wrf,{key:'tmwr:'+w}):null;
 let now='',alone=null;
 if(mp){const r=M.ropes.find(x=>x.end==null&&x.alive!==false&&x.members.some(m=>m.name===w&&!m.left)&&x.members.some(m=>m.name===me&&!m.left));
  if(r){const m=r.members.find(q=>q.name===w),dr=/^drives since /.test(mp.say.d||'')?mp.say.d.replace(/^drives/,'driving'):'';
   now=`In ${r.label} with you since ${hm(m.since||m.joined)}${dr?`, and ${dr}`:''}.${r.until?.[w]?` May drive until ${hm(r.until[w])}.`:''}`}
  /* what the names column says of them; in a big team it says less, so here it is said for them alone */
  /* (away: Computers says since when, as the prototype's offline has it; no line of its own here) */
  else if(!mp.online&&!mp.removed);
  else{const sd=mp.say.d?mp.say:say({...M,people:[mp]},mp);if(sd.d)now=capital(sd.d)+'.';/* (what they let you do has its own place below) */if(typeof sd.x==='string'&&!sd.xl&&!/^(You may|Can hand)/.test(sd.x))now+=(now?' ':'')+sd.x;
   const L=mp.solos.filter(x=>x.end==null);if(L.length&&!M.ropes.some(x=>x.end==null&&x.members.some(m=>m.name===w&&!m.left)))alone=L}}
 /* their sessions at work alone: the way into each stands under what they do now. One whom they already let watch in full
    joins at once; every session is named when there are several (two of one name are told apart by when they began). Each
    session's own page opens from its name under Today */
 const ways=()=>{
  const row=[];if(!alone)return row;const V=C.view()||{},labs=alone.map(a=>a.label),twin=new Set(labs).size<labs.length;
  for(const a of alone){const sx=(V.sessions||[]).find(x=>x.id===a.id),pj=sx?.projects?.[0],
   may=sx&&sx.online!==false&&(V.people||[]).find(q=>q.me)?.may?.some(m=>m.grantor===w&&m.right==='watch-full'&&(!m.session||m.session===a.label||m.session===a.id));
   const nm=twin?`${a.label}, begun at ${hm(a.start)}`:a.label;
   const jt=HUD.told?.joinOf(a.id),one=alone.length===1,dr=sx&&pj&&sx.label?doorOf(sx,pj):null;if(dr){const e=dr(Math.min(352,D.width()-(D.narrow()?32:0)));if(!one)e.querySelector('b').textContent=`You asked ${w} to let you into ${nm}`;row.push(e);continue}
   row.push(
    jt?D.btn(one?'Join':`Join ${nm}`,()=>HUD.told.join(jt),'k o s'):may?D.btn(one?'Join':`Join ${nm}`,async()=>{try{const r=await API.joinSession(w,sx.label||sx.id);if(r.joined&&!r.joined.joined){C.say(`Not joined: ${r.joined.why||'no reason given'}.`);return}HUD.nav.session(a.id)}catch(e){C.say(e.message)}},'k o s')
    :pj&&sx.label?D.btn(one?'Ask to join':`Ask to join ${nm}`,e=>HUD.invited.askHere(sx,pj,e?.currentTarget),'k o s'):null)}
  return row.filter(Boolean)};
 /* writing to them is one underlined word after what they do now, as the names column does it */
 /* (giving keeps to what it is about, as the prototype's give: no line of what they do now) */
 /* (no line of what they do now, as when they are away: the word stands last in the row of words under what they may,
    Give X more, Take back everything, Write to X, never on a line of its own) */
 /* what the two of you wrote comes first, right under the name and the line of where they are, and ends in a field to
    write in (computers, rights and the rest follow) */
 const ans=w!==me&&HUD.screens.write?.between?r=>{HUD.screens.write.open({reply:r,where:'team'});openPanel('w9')}:null;
 const conv=!giving&&!asking&&ans?HUD.screens.write.between(w,{answer:ans}):null,wrote=!!conv;
 if(giving);else if(now)S9.push(h('div',{cls:'tm-pl9'},h('p',{cls:'tm-pl'},now),wrote?null:wr),...(asking?[]:(w=>w.length?[h('div',{cls:'row9 r0 tm-ways'},w)]:[])(ways())));else if(wr&&!wrote&&!asking)S9.push(h('div',{cls:'row9 r0'},HUD.kit.act('msg',`Write to ${w}`,wrf,{key:'tmwra:'+w})));
 /* what they did today comes first: each session of theirs since midnight, and what is not shown, and why (walks/day.md finding 9) */
 if(mp&&!giving&&!asking&&w!==me)S9.push(...today9(w,M,mp));
 if(wrote)S9.push(...conv);
 const wrLate=null;
 const n00=Date.now(),any0=!DAYS||!mp||K.days(n00).some((d,i)=>(!M.from||d.end>M.from)&&mp.hist[i])||mp.solos.some(x=>(x.end??n00)>=K.midnight(n00))||M.ropes.some(r=>r.members.some(m=>m.name===w)&&(r.end??n00)>=K.midnight(n00))||(DAYS?.sessions||[]).some(x=>x.person===w&&(x.end??n00)>=K.midnight(n00));
 /* nothing of theirs in your projects yet: no heading, no empty strand, no line that says nothing */
 if(mp&&!asking&&any0){{const tt=M.from&&M.from>K.days(Date.now())[0].end?'Since the team began':'The last 13 days',wk=HUD.screens.sum?HUD.kit.ib('day',`${w===me?'Your':w+'\u2019s'} last week`,()=>HUD.nav.place('sum',{period:'lastweek',scope:{kind:'person',person:w}}),{key:'tmwk:'+w,cls:'q'}):null;S9.push(HUD.rights?.h3?HUD.rights.h3(tt,wk):h('h3',{},tt))}
  const box=h('div',{cls:'strip9'});S9.push(box);/* today's beads: their sessions alone and their time in sessions with others */
  const sp={...mp,solos:[...mp.solos,...M.ropes.flatMap(r=>r.members.filter(m=>m.name===w).map(m=>({start:Math.max(m.joined,r.start),end:m.left??r.end??null})))]};
  requestAnimationFrame(()=>box.append(G.strip(sp,Math.max(200,box.clientWidth||330),Date.now(),{from:M.from,named:true})));
  /* the days the strip draws before today (fewer while the team is young), and today, which it draws too */
  const n0=Date.now(),sd=K.days(n0).map((d,i)=>[d,i]).filter(([d])=>!M.from||d.end>M.from),n=sd.length,nd=sd.filter(([,i])=>mp.hist[i]).length,td=sp.solos.some(x=>(x.end??n0)>=K.midnight(n0))||(DAYS?.sessions||[]).some(x=>x.person===w&&(x.end??n0)>=K.midnight(n0));/* (today as the strip draws it: their own sessions and their time in others') */
  /* the strip says which days, and its name says how many; words only where it has nothing to draw */
  if(nd||td){box.setAttribute('role','img');box.setAttribute('aria-label',`${w===me?'You':w} worked in your projects ${[td?'today':null,nd?`on ${nd} of the ${n} days before${td?'':' today'}`:null].filter(Boolean).join(' and ')}`)}
  if(!DAYS||!(nd||td))S9.push(D.say(!DAYS?'This Huddle does not keep each person\u2019s days yet.':`Nothing of ${w}\u2019s in your projects today${n?n===1?' or the day before':` or in the ${n} days before`:''}.`,'m'))}
 if(!giving&&!asking){S9.push(HUD.rights?.h3?HUD.rights.h3('Computers',HUD.rights.reachLink?.(w)):h('h3',{cls:'rg-h3'},'Computers'),HUD.rights?.reach9?.(w,p.machines)||h('ul',{cls:'pc9'},[...p.machines].sort((a,b)=>(b.compared?1:0)-(a.compared?1:0)||a.joined-b.joined).map(m=>pcRow(p,m))));
  const kk=KEYS(p);if(kk.none)S9.push(D.row(D.btn('Compare words',()=>openPanel('compare',w),'k o',{'aria-label':`Compare words with ${w}`})));
  else if(!kk.ch)S9.push(h('div',{cls:'row9 r0'},HUD.kit.act('bin','Forget the compared words',async()=>{const r=await D.ask('forget',API.forget(w));if(r.ok)load()},{key:'tmfg:'+w})))
  {const pk=HUD.passkey?.person(w);if(pk)S9.push(pk)}}
 const kk0=KEYS(p),o={giving,asking,machines:p.machines,compareShown:!giving&&!!(kk0.ch||kk0.none),give:()=>{ui.panel='give';C.redraw();requestAnimationFrame(()=>C.$('#side9 .give button.pick')?.focus())},back:()=>{ui.panel='person';C.redraw()},compare:()=>openPanel('compare',w),changed:()=>load(),write:wrLate,
  /* what you and they wrote to each other: one exchange, on their place; an answer opens Write */
  /* (the exchange stands at the top, above: not again under the rights) */
  answer:null};
 /* someone at work alone: where, and the way there (the session's own page, where joining is); after what they may */
 o.after=S=>{if(giving||asking)return;
  /* a request of your agent that waits for them among others (design3 offline): what, who else may answer, until when */
  /* (the daemon sends them with today's view: GET /api/view `gates`, the calls of your sessions that wait at the gate) */
  {const V=C.view()||{};for(const g of (V.gates||[]).filter(x=>(x.approvers||[]).some(a=>a.name===w&&a.online===false)).slice(0,2)){/* (one it could not reach: the others see it on their page) */
   const sx=(V.sessions||[]).find(x=>x.id===g.session)||(V.sessions||[]).find(x=>x.person===me&&(x.label===g.session||lab(x)===g.session)),pj=sx?.projects?.[0],oth=(g.approvers||[]).map(a=>a.name).filter(n=>n!==w&&n!==me);
   S.push(h('h3',{},`Waiting for ${w}`),D.say(`A request of your ${sx?C.agentName(sx.agent,1):'agent'}${sx?` in ${lab(sx)}`:''}.${oth.length?` ${C.list(oth)} may answer it too.`:''}${g.deadline?` If no one does by ${hm(g.deadline)}, it is refused.`:''}`,'m'),
    pj?D.row(D.btn(`See it in ${pj}`,()=>HUD.nav.project(pj),'k o')):null)}}};
 HUD.rights.teamRights(S9,w,o);
 if(giving)return;
 if(asking)S9.push(h('div',{cls:'mt2'},...takeOut(w,null,`${w}\u2019s computers stop reaching yours and ${w} leaves every project. The team link changes too, so the one ${w} has stops working.`,`Keep ${w}`,()=>{ui.sureTeam=false})));
 else S9.push(h('div',{cls:'mt3'},HUD.kit.act('out',`Take ${w} out of ${T.name}`,()=>{ui.sureTeam=true;C.redraw();requestAnimationFrame(()=>C.$('#side9 .sure button')?.focus())},{key:'tmrm:'+w})))}
/* Taking a person (or one computer of theirs) out. Anyone in the team may; a yes goes on in Huddle's window, so that no
   program does it by itself. The question, then the code, then the team as it is now, or why nobody was taken out. */
function takeOut(w,m,more,keep,no){const k='out:'+w+(m?'/'+m:''),cd=D.code(k),x=m||w;
 if(cd)return[D.wcode(cd.code,`Then ${x} is out of ${T.name}.`,()=>D.hide(k))];
 const nw=HUD.state?.window?.ok===false;
 return[D.sure(`Take ${x} out of ${T.name}?`,nw&&HUD.passkey?.ready()?`${more} You confirm it with your passkey, on your team\u2019s relay.`:nw?'You confirm it in Huddle\u2019s window, which cannot open on this computer. Do it on a computer with a screen; anyone in the team can.':more,`Take ${x} out`,async()=>{ui.outBad=null;const r=await D.ask(k,API.removeFromTeam(w,m));if(!r.ok){ui.outBad=[k,r.error];C.redraw()}/* confirmed with the passkey: done at once, as a confirmed window */else if(!r.confirm)S.confirmed(k,{state:'confirmed',message:r.said})},keep,()=>{ui.outBad=null;no();C.redraw()},'pk'),
  ui.outBad?.[0]===k?D.bad(ui.outBad[1]):null].filter(Boolean)}
function pcRow(p,m){const col=D.col(p.name),s=D.svg(30,12);s.append(D.fibre(m.online?'M2 6H28':'M2 6H18',col,5,{dash:D.dash(p.name)}));if(!m.online)s.append(D.ring(24,6,col,3.6));
 const anyC=p.machines.some(x=>x.compared),fresh=m.compared===false&&anyC;
 const t=[m.online?`Online${(w=>w?', '+w:'')(D.way(m,T?.read))}.`:`Offline since ${since(m.seen)}.`,m.compared?' Words compared.':fresh?` Let in on ${D.day(m.joined)}${m.by_machine?', by ':''}`:' Words not compared.'];
 const tl=fresh?[t[1].replace(/^ /,''),m.by_machine?h('span',{cls:'tg-keep'},m.by_machine):null,'. Words not compared yet.']:t;
 /* a computer that came after the words were compared: compare again, in its row (design3 team-bob) */
 const li=h('li',{},s,h('div',{},h('b',{cls:'tg-keep'},m.name),h('span',{cls:fresh?'w':''},...tl),fresh?D.row(D.btn('Compare again',()=>openPanel('compare',p.name),'k s')):null));
 if(ui.sureMachine===m.name||D.code(`out:${p.name}/${m.name}`))return h('li',{cls:'sure9'},...takeOut(p.name,m.name,'It stops reaching your computers and leaves every project. The team link changes too, so the one it has stops working.','Keep it',()=>{ui.sureMachine=null}));
 li.append(HUD.kit.ib('out',`Take ${m.name} out`,()=>{ui.sureMachine=m.name;C.redraw()},{key:'tmout:'+m.name,cls:'q'}));return li}
}
