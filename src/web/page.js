'use strict';
/* Huddle's page. Built after the owner's reference (design/page/index.html): the same drawing, fed by this
   computer's Huddle. Every node is made with createElement and textContent: nothing from a person, an agent or a tool
   is ever read as HTML, and no link is made clickable. Styles are set through classes and element.style only. */
{
const $=(s,r=document)=>r.querySelector(s),NS='http://www.w3.org/2000/svg';
/* every text drawn shows a direction or invisible character as a mark where it is, so none can reverse or hide what
   is around it (the daemon marks them in what it sends too; this covers the rest). Joiners are left to the daemon. */
const HID=/([\u061C\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF])/;
const vis=x=>typeof x!=='string'||!HID.test(x)?x:x.split(HID).map((y,i)=>i%2?mk(y):y),vist=x=>String(x).replace(new RegExp(HID.source,'g'),c=>`[U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4,'0')}]`);
const mk=c=>{const e=document.createElement('mark');e.className='hid';e.textContent=`U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4,'0')}`;return e};
const h=(t,o={},...k)=>{const e=document.createElement(t);for(const[a,v]of Object.entries(o)){if(v==null||v===false)continue;if(a==='on')e.onclick=v;else if(a==='cls')e.className=v;else if(a==='css')e.style.cssText=v;else if(/^on/i.test(a)||a==='style')throw new Error('no '+a);else e.setAttribute(a,v)}e.append(...k.flat(9).filter(x=>x!=null&&x!==false).flatMap(x=>typeof x==='number'?String(x):vis(x)));return e};
const sv=(t,o)=>{const e=document.createElementNS(NS,t);for(const[a,v]of Object.entries(o))a==='style'?e.style.cssText=v:e.setAttribute(a,v);return e};
/* the daemon is reached through api.js only; boot data (without the token) comes from there */
const API=HUD.api,BOOT=HUD.boot;let ME=BOOT.me;

/* talking to Huddle on this computer */
let DOWN=null;
API.onLost(()=>gone());
/* A Huddle that stops answering without closing (its computer asleep, a workspace suspended, the process stuck) sends
   no ping (every 10 s): after 35 s of silence the page says so, and comes back once it answers. A page that was itself
   asleep (its timer late) first waits for the stream to catch up. */
{let tick=Date.now();setInterval(()=>{const n=Date.now();if(n-tick>15000)lastBeat=n;tick=n;
 if(streamOn&&!DOWN&&!RESTARTING&&n-lastBeat>35000){DOWN=n;say('Huddle on this computer does not answer.');HUD.screens.stopped?.silent?.(lastBeat)}},5000)}


/* what Huddle said, kept here */
let VIEW=null,READY={},LIVEROLE={},DETAIL=new Map(),DIFF=new Map(),COL={},SINCE=0,EVE=0;
const LIVE=new Map();/* session -> {role,info,items,ended,acting,bound,last} */
const DRAFT=new Map(),MINE=new Map(),SEEN=new Map(),CODES=new Map(),ANSWERED=new Map();let WR='';
let PLACE=null,TEAMORDER=null;
const U={level:'project',proj:null,sid:null,sel:null,file:0,all:false,pick:null,whole:false,out:null,allTalk:false,side:null,said1:null,driverAt:0,lastDriver:{}};
/* What Huddle said, for a person on this page: a sentence naming a command (in backticks) is for the command line,
   where the page has its own button, and a grant's id means nothing here. */
const plainSaid=t=>String(t).replace(/ \(grant [0-9A-Z]+\)|,? under [a-z-]+ grant [0-9A-Z]+| \((direct|relay|relayed)\)/g,'').split(/(?<=[.!?])\s+/).filter(x=>!x.includes('`')).join(' ');
const say=t=>{$('#tell').textContent='';requestAnimationFrame(()=>$('#tell').textContent=vist(plainSaid(String(t).replace(/([^.:\n])\n+/g,'$1. ').replace(/\n+/g,' '))))};
const two=n=>String(n).padStart(2,'0'),hm=ms=>{const d=new Date(ms);return two(d.getHours())+':'+two(d.getMinutes())},mins=ms=>{const d=new Date(ms);return d.getHours()*60+d.getMinutes()+d.getSeconds()/60};
const AGENTS={'claude-code':['Claude Code','Claude'],codex:['Codex','Codex'],antigravity:['Antigravity','Antigravity'],opencode:['opencode','opencode'],gemini:['Gemini CLI','Gemini'],copilot:['Copilot','Copilot'],cursor:['Cursor','Cursor'],pi:['pi','pi'],hermes:['Hermes','Hermes']};
const agentName=(a,short)=>(AGENTS[a]||[a||'An agent',a||'The agent'])[short?1:0];
const base=p=>String(p).split('/').pop();
/* files by name, each once: two that share a name keep as much of their path as tells them apart (src/split.rs and tests/split.rs) */
const bases=fs=>{const u=[...new Set(fs.map(String))],sg=u.map(p=>p.split('/')),k=u.map(()=>1),nm=i=>sg[i].slice(-k[i]).join('/');for(let r=0;r<8;r++){const n=u.map((_,i)=>nm(i)),up=u.map((_,i)=>k[i]<sg[i].length&&n.some((x,j)=>j!==i&&x===n[i]));if(!up.some(Boolean))break;up.forEach((y,i)=>{if(y)k[i]++})}return u.map((_,i)=>nm(i))};
const tookW=p=>`${p===ME?'You':p} took the wheel back`;
/* a session's name: its label, or its agent and the end of its id when it has none */
const lab=s=>s?.label||(s?.id?`${agentName(s.agent)} ${String(s.id).slice(-4).toLowerCase()}`:'');
const plural=(n,w)=>`${n} ${w}${n===1?'':'s'}`;
const list=a=>a.length>1?a.slice(0,-1).join(', ')+' and '+a.at(-1):a[0]||'';
const col=p=>`var(--p${COL[p]??0})`,tint=p=>`var(--p${COL[p]??0}-t)`,onc=p=>`var(--on-p${COL[p]??0})`;
function colours(){const n=new Set([ME]);for(const p of VIEW?.projects||[])for(const q of p.people)n.add(q.name);for(const s of VIEW?.sessions||[])n.add(s.person);for(const L of LIVE.values())for(const q of L.info?.people||[])n.add(q.name);[...n].filter(Boolean).sort().forEach((x,i)=>COL[x]=i%8);
 /* with the team known, each person keeps the colour the Team drawing chose (draw.js: neighbours told apart) */
 if(TEAMORDER)for(const[x,c]of Object.entries(TEAMORDER))COL[x]=c}
/* text from anyone is text: hidden characters Huddle marked as [U+XXXX] are drawn as marks, never removed */
const marked=s=>String(s).split(/(\[U\+[0-9A-F]{4,6}\])/).map((x,i)=>i%2?h('mark',{cls:'hid'},x.slice(1,-1)):x);
/* where a long word may break: after / _ . - and between a small and a capital letter, so a path or a name breaks
   where it reads ("docs/storage/" then "backends"), never in the middle of a word */
/* a long word may break after a slash, an underscore or a dash, or between camelCase parts: a path breaks between its folders, never inside a name (docs/webhooks.md) */
const brk=s=>String(s).split(/(\S{13,})/).flatMap((x,i)=>i%2?x.split(/(?<=[\/_\-])|(?<=[a-z])(?=[A-Z])/).flatMap((y,j)=>j?[h('wbr'),y]:[y]):[x]);
const wb=s=>marked(s).flatMap(x=>typeof x==='string'?brk(x):[x]);
/* what an agent writes: `code` and **strong** drawn as such, lists as lists, fenced blocks as blocks; all of it text */
const inl=(s,one)=>{const w=one?marked:wb;return String(s).split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/).map((x,i)=>i%2?x[0]==='`'?h('code',{cls:'ic'},w(x.slice(1,-1))):h('strong',{},w(x.slice(2,-2))):w(x))};
/* the first sentence of an answer, in one line: a block of code in it reads as code in the line (never its fences), and a
   sentence ends at . ? or ! before a space, never at a dot inside a name (src/lib.rs) */
const first1=s=>{const t=flat(String(s).trim()).replace(/```[\w+-]*\s*([\s\S]*?)```/g,(m,c)=>c.trim()?'`'+c.trim().replace(/\s+/g,' ').replace(/`/g,"'")+'`':'').replace(/\s+/g,' ').trim();return t.match(/^.*?[.?!](?=\s|$)/)?.[0]||t};
const flat=s=>String(s).replace(/^\s*(?:[-*\u2022]|\d+[.)]|#+)\s+/,'');
function md(s){const out=[];let list=null,code=null,para=[];const flush=()=>{if(para.length){out.push(h('p',{},inl(para.join(' '))));para=[]}};
 for(const l of String(s).split('\n')){if(code){if(/^\s*```/.test(l)){out.push(h('pre',{cls:'mono cb'},marked(code.join('\n'))));code=null}else code.push(l);continue}
  if(/^\s*```/.test(l)){flush();list=null;code=[];continue}
  const m=l.match(/^\s*(?:([-*\u2022])|\d+[.)])\s+(.*)$/);if(m){flush();const k=m[1]?'ul':'ol';if(!list||list.k!==k){list={k,e:h(k,{cls:'md'})};out.push(list.e)}list.e.append(h('li',{},inl(m[2])));continue}
  if(!l.trim()){flush();list=null;continue}
  const hd=l.match(/^#+\s+(.*)$/);if(hd){flush();list=null;out.push(h('p',{},h('strong',{},inl(hd[1]))));continue}
  list=null;para.push(l.trim())}
 if(code)out.push(h('pre',{cls:'mono cb'},marked(code.join('\n'))));flush();return out}

/* the event stream: one per page, as things happen */
let streamOn=false,lastBeat=Date.now();
/* RESTARTING: Huddle said it starts again. GEN: the one stream that is this page's; one from before a restart ends
   at its next step, so a page never hears an event twice */
let RESTARTING=false,GEN=0;
async function stream(){if(streamOn)return;streamOn=true;const my=++GEN;let tries=0;
 while(!DOWN&&my===GEN){let r;try{r=await API.events()}catch(e){r=null}
  if(my!==GEN){try{r?.body?.cancel()}catch(e){}break}
  if(r&&r.status===403){gone();break}
  if(r&&r.ok&&r.body){tries=0;const rd=r.body.getReader(),dec=new TextDecoder();let buf='';try{for(;;){const{value,done}=await rd.read();if(done||my!==GEN)break;buf+=dec.decode(value,{stream:true});let i;while((i=buf.indexOf('\n'))>=0){const line=buf.slice(0,i);buf=buf.slice(i+1);if(line.trim())got(JSON.parse(line))}}}catch(e){}if(my!==GEN){rd.cancel().catch(()=>{});break}}
  /* Huddle said it starts again: stopped.js brings the page back, so this is no stop */
  if(RESTARTING)break;
  /* the stream broke: ask once whether Huddle still answers, so the page says so at once when it does not */
  /* (or answers, but no longer to this page: it started again while the stream was down) */
  if(!DOWN&&await API.alive()!==true){gone();break}
  if(++tries>12){gone();break}await new Promise(f=>setTimeout(f,2000))}if(my===GEN)streamOn=false}
function gone(){if(DOWN)return;DOWN=Date.now();say('Huddle on this computer has stopped.');HUD.screens.stopped?.(DOWN);redraw()}
/* Huddle came back (stopped.js found it, and this page may reach it again) */
function back(){RESTARTING=false;if(HUD.resumedAs){ME=HUD.resumedAs.me||ME;HUD.resumedAs=null}DOWN=null;lastView='';streamOn=false;stream();load().then(()=>{HUD.screens[PLACE]?.refresh?.();draw()})}
let refetchT=0;const refetch=(ms=250)=>{clearTimeout(refetchT);refetchT=setTimeout(load,ms)};
function got(m){lastBeat=Date.now();if(m.k==='confirm')return confirmNow();if(m.k==='view'){if(PLACE==='team'||PLACE==='rights')HUD.screens[PLACE]?.refresh?.();return refetch()}if(m.k==='restart'){RESTARTING=true;API.expectRestart(m);HUD.screens.stopped?.restart({code:m.code,answer:m.answer});return}if(m.k==='gone'){LIVE.delete(m.s);return refetch()}if(m.k!=='live')return;
 let L=LIVE.get(m.s);const fresh=!L;if(!L){L={role:m.role,items:[],info:null,ended:false};LIVE.set(m.s,L)}
 L.role=m.role;L.acting=m.acting;L.bound=m.bound;L.ended=m.ended;L.lost=!!m.lost;L.label=m.label||L.label;if(m.info)L.info=m.info;L.not_kept=m.not_kept;
 /* a guest's page: earlier turns came from the host's computer, or what it said of them changed: read the session again */
 const ev=m.earlier||0,newEarlier=!fresh&&ev!==L.earlierV;L.earlierV=ev;
 let turnMoved=false;for(const it of m.items){if(L.items.length&&it.seq<=L.items.at(-1).seq)continue;L.items.push(it);const e=it.event;if(e.e==='info')L.info=e.info;
  if(e.e==='ended')L.endSeq=it.seq;else if(e.e==='info'&&it.seq>(L.endSeq??-1))L.endSeq=null;
  if(e.e==='turn_started'||e.e==='turn_ended'||e.e==='ended'||e.e==='notice'&&e.kind==='files')turnMoved=true;
  if(!fresh)announce(m.s,L,e)}
 if(L.items.length>2500)L.items.splice(0,L.items.length-2000);
 if(L.endSeq!=null)L.ended=true;
 colours();if(turnMoved||fresh||newEarlier)refetch(400);redraw()}
function announce(sid,L,e){const ag=agentName(L.info?.agent,1);if(e.e==='ask')say(`${ag} asks to use ${e.tool}.`);else if(e.e==='turn_ended')say(e.how==='failed'?`${ag} could not finish the turn.`:`${ag} finished.`);else if(e.e==='ended')say(/taken back/.test(e.why||'')?'Your right to watch it was taken back.':/ran out/.test(e.why||'')?'Your right to watch it ran out.':/grant ended/.test(e.why||'')?'Your right to watch it ended.':'The live session ended.');else if(e.e==='info'){const d=e.info.driver||e.info.host;if(U.lastDriver[sid]&&U.lastDriver[sid]!==d){say(`${d===ME?'You':d} ${d===ME?'drive':'drives'} now.`);U.driverAt=Date.now()}U.lastDriver[sid]=d}}

/* loading what Huddle keeps */
const dayStart=()=>{const d=new Date();d.setHours(0,0,0,0);return d.getTime()};
let loading=null,lastView='';
async function load(){if(loading)return loading;loading=(async()=>{try{SINCE=dayStart();let v=await API.view(SINCE);/* a day does not end at midnight: a session of the evening before that runs on into today (it is among today's and among the earlier ones) begins the day, and every session of that evening is seen */{const cross=(v.view?.earlier||[]).filter(e=>e.start>=SINCE-12*3600000&&v.view.sessions?.some(s=>s.id===e.id));EVE=SINCE;if(cross.length){EVE=Math.min(...cross.map(e=>e.start));try{v=await API.view(EVE)}catch(e){EVE=SINCE}}}VIEW=v.view;READY=v.ready||{};LIVEROLE={};for(const x of v.live||[])LIVEROLE[x.session]=x.role;colours();
  const sid=U.sid;let det=null;if(sid&&(inIt(sid)||LIVE.has(sid)||HUD.screens.sess?.takes?.(sid))){try{const d=await API.view(SINCE-30*86400000,sid);det=d.view.detail;if(det)DETAIL.set(sid,det)}catch(e){}}
  /* nothing is drawn again when nothing changed */
  const key=JSON.stringify([{...v.view,now:0,until:0},v.ready,v.live,sid,det]);if(key===lastView)return;lastView=key;
  redraw()}catch(e){if(!DOWN)console.warn(e.message)}finally{loading=null}})();return loading}
const sess=id=>VIEW?.sessions.find(s=>s.id===id);
const inIt=id=>!!sess(id)?.role||LIVE.has(id);

/* one draw at a time, after the data settled */
let drawQ=0;const redraw=()=>{if(drawQ)return;drawQ=requestAnimationFrame(()=>{drawQ=0;draw()})};

/* ---------- the session, built from what Huddle keeps and what the live stream says ---------- */
/* the agent's question and its plan are shown by their permission request, not as a step */
const ASKS={AskUserQuestion:1,ExitPlanMode:1};
const KIND={Read:'r',NotebookRead:'r',Grep:'s',Glob:'s',LS:'r',Edit:'e',MultiEdit:'e',Write:'e',NotebookEdit:'e',Bash:'o',WebFetch:'w',WebSearch:'w'};
const WORD={r:'Read',s:'Search',e:'Edit',o:'Run',w:'Web'};
function model(sid){const s=sess(sid)||null,L=LIVE.get(sid)||null,info=L?.info||null,det=DETAIL.get(sid)||null,host=info?.host||s?.person||ME,agent=info?.agent||s?.agent||'claude-code';
 const isHost=host===ME,role=L?.role||s?.role||null,files=[],fi=p=>{let i=files.indexOf(p);if(i<0){files.push(p);i=files.length-1}return i};
 const turns=[];const drvAt=[];(s?.strand?.drivers||[]).forEach(([at,g])=>drvAt.push([at,g||host]));
 const driverAt=ms=>{let d=host;for(const[at,g]of drvAt)if(at<=ms)d=g;return d};
 for(const tf of det?.turns||[]){const T=tf.turn,by=T.by||host;const t={id:0,hid:T.id,ms:T.started_at,at:hm(T.started_at),by:T.suggested_by||by,via:T.suggested_by?1:0,src:T.source,text:T.prompt||'',said:T.reply||'',d:{},n:{},lines:T.lines,steps:'',did:[],ran:null,st:T.ended_at||T.how?'':'works',how:T.how};
  t.drv=T.source==='guest'?by:T.suggested_by?host:by;if(T.source==='self')t.self=1;
  for(const x of tf.tools){if(ASKS[x.name])continue;const k=KIND[x.name]||'r';t.steps+=k;t.did.push([WORD[k]||x.name,x.shown||x.name,x.ok===false?'failed':x.ok?'worked':'',null,x.call]);if(k==='o')t.ran=[x.shown||'',x.ok===false?'Failed':x.ok?'Worked':'Ran','']}
  /* What was run holds commands only: a turn that ran none leaves its cell empty (prototype) */
  for(const r of tf.requests)if(r.outcome==='denied'&&t.ran&&t.ran[1]!=='Did'&&r.tool==='Bash')t.ran=[r.shown||t.ran[0],'Not run',`${r.by||host} did not allow it`];
  for(const f of tf.files){const i=fi(f.path);t.d[i]=unshape(f.shape);t.n[i]={a:f.added??0,r:f.removed??0,bin:f.added==null}}
  if(T.how==='interrupted'){const k=drvAt.find(([at,g])=>g===host&&at>=T.started_at&&at<=(T.ended_at||T.started_at)+3000);t.ran=[t.ran?.[0]||'','Stopped',k&&t.drv!==host?tookW(host):'']}turns.push(t)}
 /* the live stream: turns not kept (history off, or before the page loaded them), and what the running turn does now */
 const reqs=new Map(),gates=new Map(),tools=new Map();let waiting=[],ended=null,notices=[];
 if(L){let cur=null,dnow=null;for(const it of L.items){const e=it.event;
  /* the wheel changed hands while a turn ran: the host took it back, and the turn was stopped for that */
  if(e.e==='info'){const d=e.info.driver||e.info.host||host;if(dnow&&d!==dnow&&cur&&cur.st==='works'&&cur.drv!==d)cur.taken=d;dnow=d}
  if(e.e==='turn_started'){cur=turns.find(t=>Math.abs(t.ms-e.at)<2000&&(!t.lid));if(!cur){const by=e.by||host;cur={id:0,ms:e.at,at:hm(e.at),by:e.suggested_by||by,via:e.suggested_by?1:0,src:e.source,text:e.text||'',said:'',d:{},n:{},steps:'',did:[],ran:null,st:'works',drv:e.source==='guest'?by:e.suggested_by?host:by,live:1};if(e.source==='self')cur.self=1;turns.push(cur)}else if(!cur.text)cur.text=e.text||'';cur.lid=e.turn;cur.st=cur.how?'':'works'}
  else if(e.e==='text'){const t=turns.find(t=>t.lid===e.turn);if(t&&t.live)t.said=t.said?t.said+'\n\n'+e.text:e.text;else if(t&&!t.said)t.said=e.text}
  else if(e.e==='tool'&&ASKS[e.name])tools.set(e.call,null);
  else if(e.e==='tool'){const t=turns.find(t=>t.lid===e.turn);tools.set(e.call,t);if(t&&t.live){const k=KIND[e.name]||'r';t.steps+=k;t.did.push([WORD[k]||e.name,e.input||e.name,'',null,e.call]);if(k==='o')t.ran=[e.input,'Ran','']}if(t)t.doing=(e.name==='Bash'?'Running ':KIND[e.name]==='e'?'Editing ':KIND[e.name]==='s'?'Searching ':'Reading ')+(e.name==='Bash'?String(e.input).split('\n')[0].slice(0,60):base(String(e.input).split('\n')[0]).slice(0,60))}
  else if(e.e==='tool_done'){const t=tools.get(e.call);const r=t?.did.find(d=>d[4]===e.call);if(r){r[2]=e.error?'failed':'worked';r[3]=e.output||null}if(t?.ran&&r&&r[0]==='Run'&&t.live)t.ran=[r[1],e.error?'Failed':'Worked','']}
  else if(e.e==='ask')reqs.set(e.request,{...e,seq:it.seq,shownAt:it.at});
  else if(e.e==='answered'){const q=reqs.get(e.request);reqs.delete(e.request);if(q&&e.outcome==='denied'){const t=turns.find(t=>t.lid===q.turn);if(t&&q.tool==='Bash')t.ran=[q.shown,'Not run',`${e.by==='cancelled'?'Stopped':e.by+' did not allow it'}`]}}
  else if(e.e==='gate')gates.set(e.request,{...e,shownAt:it.at});else if(e.e==='gate_settled')gates.delete(e.request);
  else if(e.e==='turn_ended'){const t=turns.find(t=>t.lid===e.turn);if(t){t.st='';t.how=e.how;if(e.how==='interrupted')t.ran=[t.ran?.[0]||'','Stopped',t.taken?tookW(t.taken):t.ran?.[1]==='Stopped'?t.ran[2]:''];t.doing=null}}
  else if(e.e==='waiting')waiting=e.items;else if(e.e==='ended')ended=e;else if(e.e==='notice'&&e.kind==='files'){const t=turns.find(t=>t.lid===e.turn);if(t&&!Object.keys(t.n).length)for(const f of e.files||[]){const i=fi(f.path);t.d[i]=unshape(f.shape,f.at);t.n[i]={a:f.added??0,r:f.removed??0,bin:f.added==null}}}else if(e.e==='notice')notices.push({...e,seq:it.seq})}}
 /* a guest whose earlier turns are on their way: the files the session changed, from what the team view says of it, wait in their rows (prototype arrive-getting) */
 if(det?.earlier_state==='getting'&&!isHost)for(const p of s?.files||[])fi(p);
 /* Codex: a command of a stopped turn still running, said until the next turn starts */
 const lastStart=L?[...L.items].reverse().find(i=>i.event.e==='turn_started')?.seq||0:0,lastEnd=L?[...L.items].reverse().find(i=>i.event.e==='turn_ended')?.seq||0:0,still=[...notices].reverse().find(n=>(n.kind==='still-running'||n.kind==='failed'||n.kind==='refused'||n.kind==='retrying'&&n.seq>lastEnd)&&n.seq>lastStart)?.text||null;
 /* one turn at most works: the one the live session says runs, or, for a session not live here, its last one while
    it has no end */
 turns.sort((a,b)=>a.ms-b.ms).forEach((t,i)=>{t.id=i+1;t.st=L?(info?.running&&!L.ended&&t.lid===info.running.turn?'works':''):(!t.how&&!s?.end&&i===turns.length-1?'works':'');if(t.st==='works'&&L)t.since=info.running.at});
 /* people: the host first, then whoever drove, joined or is in now */
 const people=[host];const add=p=>{if(p&&!people.includes(p))people.push(p)};for(const q of info?.people||[])add(q.name);for(const m of s?.strand?.marks||[])if(m.kind==='joined')add(m.person);for(const t of turns){add(t.by);add(t.drv)}
 const joined={};for(const m of s?.strand?.marks||[])if(m.kind==='joined'&&joined[m.person]==null)joined[m.person]=m.at;
 const driver=info?(info.driver||host):(turns.at(-1)?.drv||host);
 const pend=[...reqs.values()],q=pend[0];let req=null;
 if(q){/* the settings that change what runs end the request's text: drawn apart, as warnings */const nt=Array.isArray(q.notes)?q.notes.map(String):[],tail='\n\n'+nt.join('\n');let cmd=String(q.shown);if(nt.length&&cmd.endsWith(tail))cmd=cmd.slice(0,-tail.length);
  const kind=q.too_large?'big':q.kind==='question'?'question':q.kind==='plan'?'plan':/^(Edit|Write|MultiEdit)$/.test(q.tool)?'edit':cmd.includes('\n')||cmd.length>400?'long':'tool';req={id:q.request,hash:q.hash,kind,tool:q.tool,cmd,notes:nt,hidden:q.hidden,cut:q.cut,by:q.by,turn:turns.find(t=>t.lid===q.turn)?.id,at:q.shownAt,of:pend.length>1?`1 of ${pend.length}`:null,terminal:!!q.terminal}}
 else{const g=[...gates.values()][0];if(g)req={id:g.request,kind:'gate',cmd:g.shown,tool:g.tool,who:g.approvers[0]||'',all:g.approvers,rule:g.rule,deadline:g.deadline,at:g.shownAt,turn:turns.at(-1)?.id}}
 if(req)req.seen=SEEN.get(req.id+(req.hash||''))?.end||false;
 const over=DOWN?'stopped':role==='guest'&&L?.lost&&!L.ended?'lost':ended||L?.ended?(role==='guest'&&/grant ended/i.test(ended?.why||'')?'out':role==='guest'&&/connection|link|gone|lost/i.test(ended?.why||'')?'lost':'ended'):null;
 const st=info?.open_elsewhere?'elsewhere':role==='host'&&L&&!L.acting&&!over?'view':agent==='codex'&&isHost&&L?'codex':'';
 /* a guest's own suggestion waits until a turn from it starts (the host's clock may be a little off from this one) */
 const notes=isHost?waiting.map(w=>({id:w.code,by:w.person,text:w.text,code:w.code,st:'open'})):[...(MINE.get(sid)||[]).filter(n=>n.st==='open'&&!(turns.some(t=>t.by===ME&&t.via&&t.text.trim()===n.text.trim()&&t.ms>=n.at-60000)&&(n.st='sent'))),
  /* what the others suggested and the host has not sent yet: a guest reads them too (the host's Huddle sends them without their codes) */...waiting.filter(w=>w.person!==ME).map(w=>({id:'w:'+w.person+':'+w.at,by:w.person,text:w.text,code:'',st:'open'}))];
 return{sid,s,L,info,host,isHost,role,agent,ag:agentName(agent,1),files,turns,people,joined,here:info?new Set([host,...(info.people||[]).map(q=>q.name)]):null,driver,req:over?null:req,pend,notes,over,ended,st,notices,still,earlier:det?.earlier||null,eState:det?.earlier_state||null,live:!!L&&!over,draft:DRAFT.get(sid)||''}}

/* ---------- the drawing: session, turn and file ---------- */
let S=null,cols=null,rows=null,lay=null,opened=false,lastReq=null,fly=null,hot=null,hotFile=null,lensAt=null,shown='',from=null;
const me=()=>S.isHost,last=()=>S.turns.at(-1)||{id:0,st:'',d:{},n:{},steps:''},busy=()=>last().st==='works',HOLD=()=>!!S.over||S.st==='elsewhere',byOf=id=>S.turns.find(t=>t.id===id)?.by;
const ok=t=>!/Failed|Not|Stopped/.test(t.ran?.[1]||'');
/* a command as a person reads it: without the shell's plumbing (2>&1, a head or tail at the end, brackets round it);
   one that hides how it ended (|| true, ; echo ...) is said to have run, not to have worked */
function shortCmd(c){c=String(c).split('\n')[0].trim();let masked=false,was;do{was=c;c=c.replace(/\s*\d?>&\d/g,'').replace(/\s*\|\s*(?:head|tail)(?:\s+-n?\s*\d+)?\s*$/,'').replace(/^\((.*)\)$/,'$1').trim();
 const m=c.replace(/\s*(?:\|\|\s*(?:true|:)|;\s*echo\b[^;&|]*\$\?[^;&|]*)\s*$/,'');if(m!==c){masked=true;c=m.trim()}}while(c!==was);if(/;\s*(?:echo|true)\b[^;&|]*$/.test(c))masked=true;return{c:c.slice(0,120)+(c.length>120?'\u2026':''),masked}}
/* what the running turn does now; while a request waits it does nothing but wait, and says for whom */
const doingOf=t=>S.req&&S.req.turn===t.id?(S.req.kind==='gate'?`Waits for ${S.req.who}`:me()?'Waits for your answer':`Waits for ${S.host}\u2019s answer`):t.doing||'Working';
function squeeze(o,P,open,k=0,cur=0){const n=S.turns.length,out=Array(n);let seg=[];S.turns.forEach((t,i)=>{if(open!=null?i===o:i>=o){out[i]=open??(i===n-1?cur:126);return}const l=seg.at(-1);l&&l.at(-1)===i-1&&S.turns[l[0]].drv===t.drv?l.push(i):seg.push([i])});
 const m=Math.min(13,P/Math.max(1,seg.length)*.75);let lo=0,hi=P;for(let i=0;i<40;i++){const u=(lo+hi)/2;seg.reduce((a,x)=>a+Math.max(m,x.length*u),0)>P?hi=u:lo=u}for(const x of seg)for(const i of x)out[i]=Math.max(m,x.length*lo)/x.length;return out}
const folded=()=>new Set(S.turns.flatMap(t=>Object.keys(t.n))).size>8;
/* the shape of a change, as the host's Huddle sends it (live.rs shape_of_diff): for each line its indent, its length and
   whether it was added, removed or kept, never its text. Drawn as the lines are, from lines whose words are one mark */
/* Each part may start with where it stands in the file, `@OLD.NEW` (or, on the live stream, apart in `at`): then the lines
   are numbered as the host's own page numbers them, a removed line by the file before, the others by the file after. */
const unshape=(s,at)=>{if(!s)return null;const o=[],st=at?String(at).split(' '):null;let n=0,a=null,b=null,k=0;const start=x=>{const m=String(x||'').match(/^@?(\d{1,7})\.(\d{1,7})$/);if(m){a=+m[1];b=+m[2]}else a=b=null};if(st)start(st[k++]);
 for(const x of String(s).split(' ')){if(x[0]==='@'){start(x);continue}if(x==='~'){o.push({t:'~',n,s:''});if(st)start(st[k++]);else a=b=null;continue}const m=x.match(/^([-+=])(\d{1,4})\.(\d{1,4})$/);if(!m)return null;const t=m[1]==='='?' ':m[1];let ln=null;if(a!=null){ln=t==='-'?a++:t==='+'?b++:(a++,b++)}o.push({t,n:++n,ln,s:' '.repeat(Math.min(48,+m[2]))+'\u00b7'.repeat(Math.min(160,+m[3])),sh:1})}return o.length?o:null};
const size=(t,f)=>{const c=t.n[f];if(c&&!c.bin&&c.a+c.r)return c.a+c.r;const l=t.d[f];return l?l.filter(x=>x.t==='+'||x.t==='-').length:0};
/* the files of a session in the order a reader takes them, as the prototype has them: the code, then its tests, then the docs;
   within each, the first touched first */
const kindOf=p=>/(^|\/)(tests?|spec|__tests__)\//.test(p)||/[._-](test|spec)\.\w+$/.test(p)?1:/\.(md|mdx|txt|rst|adoc)$/i.test(p)||/(^|\/)docs?\//.test(p)?2:0;
const byKind=(a,b)=>kindOf(S.files[a])-kindOf(S.files[b])||a-b;
function rowPlan(w){const lv=U.level,near=S.turns.filter((t,i)=>lv==='session'?w[i+1]>=100:t.id===U.sel),lastOf={};S.turns.forEach(t=>{for(const f in t.n)lastOf[f]=t.id});const all=S.files.map((_,f)=>f).filter(f=>lastOf[f]||S.eState==='getting'&&lv==='session').sort(byKind);
 /* a phone's width, Turn and File: the open turn alone stands, so only its files have rows (no file name over nothing) */
 if(TINY()&&lv!=='session'){const t=S.turns.find(t=>t.id===U.sel);return{full:all.filter(f=>t?.n[f]).sort((a,b)=>lv==='file'?(b===U.file)-(a===U.file)||byKind(a,b):byKind(a,b)),thin:[],rest:[],lastOf}}
 if(!folded())return{full:all,thin:[],rest:[],lastOf};const full=all.filter(f=>near.some(t=>t.n[f])).sort((a,b)=>lv==='file'?(b===U.file)-(a===U.file):byKind(a,b)),thin=all.filter(f=>!full.includes(f)).sort((a,b)=>lastOf[b]-lastOf[a]||a-b);
 const H=$('#scroll').clientHeight,used=lv==='session'?200+140+250+full.reduce((a,f)=>a+Math.max(56,...near.filter(t=>t.n[f]).map(t=>(t.d[f]?.length||Math.min(12,size(t,f)))*8+26)),0):H,K=U.all?999:Math.max(3,Math.floor((H-used)/20)-1);return{full,thin:thin.slice(0,K),rest:thin.length-K>1?thin.slice(K):[],lastOf}}
/* a phone's width: the session in one column (DECISIONS 8): the strands with the names at their right, then what waits,
   then the box, then the files; the turn that is open takes the whole width */
/* a session that is not live (follow.js) takes it up to 900 px: its column at the right carries a black box and long words, which
   a narrow column beside the turns would cut; stacked, as on a phone, each stands whole */
const TINY=()=>{const w=$('#scroll').clientWidth;return w<600||!!S?.x9&&U.level!=='project'&&w<900};
/* a guest who came late: how many of the turns before the join sit folded in one column (prototype arrive), and the room left for the turns not here yet */
function foldN(){if(U.level!=='session'||U.unfold||me()||!S.live||S.joined[ME]==null||TINY())return 0;const W=$('#scroll').clientWidth,keep=W<900?2:3,j=S.joined[ME],k=S.turns.length-keep;return k>=2&&S.turns[k-1].ms<j&&S.turns.length<=14?k:0}
/* beside the driver: who was in it first above, who came later below (the newest guest lowest, as in the prototype's arrive) */
const byJoin=d=>S.people.filter(q=>q!==d).sort((a,b)=>(a===S.host?-1:b===S.host?1:0)||(S.joined[a]??0)-(S.joined[b]??0));
/* the lane of each person while d drives, as a step from the middle of the braid's row (-1 above, 1 below). In a session: the driver in
   the middle, the one first in it above, the rest below. A guest who has just come (prototype arrive) reads it top down: the driver
   first, the others as they joined, You last. Two people share the row evenly, so no lane stands empty. */
function slot(d,p){const late=$('#map')?.classList.contains('late9');if(late){const o=[d,...byJoin(d).filter(q=>q!==ME)];if(d!==ME&&S.people.includes(ME))o.push(ME);const c=Math.min(3,o.length),i=Math.min(c-1,Math.max(0,o.indexOf(p)));return i-(c-1)/2}
 const two=S.people.length===2;return p===d?(two?.5:0):p===byJoin(d)[0]?(two?-.5:-1):1}
/* a phone, while the earlier turns come: one place for each that the session's strand says came before the join, in a row over the newest */
function tinyRoom(){const J0=S.joined[ME],dr=S.s?.strand?.drivers||[],drv=at=>{let d=S.host;for(const[a,g]of dr)if(a<=at)d=g||S.host;return d},pre=(S.s?.strand?.turns||[]).filter(x=>x.at<J0&&!S.turns.some(t=>Math.abs(t.ms-x.at)<2000)),k=Math.max(1,pre.length),pitch=Math.max(18,Math.min(138,($('#scroll').clientWidth-40)/k));
 return h('div',{cls:'room9 tr9'},h('small',{},`Before you joined: getting it from ${S.host}\u2019s computer`),h('div',{cls:'phs9'},Array.from({length:k},(_,i)=>{const x=pre[i],e=h('div',{cls:'ph9'+(pitch<70?' sm9':'')},h('i'),pitch>=70&&h('span'),pitch>=70&&h('span'));e.style.width=pitch+'px';if(x)e.style.setProperty('--who',col(x.suggested_by||x.by||drv(x.at)));return e})))}
/* a phone, a guest who has just come: the turns before the newest, stacked over it (as the prototype's fold at 1440); unfolded, each whole, and each opens */
function tinyFold(){const E=S.turns.slice(0,-1),N=E.length,ws=['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine'],o=!!U.unfold;return h('div',{cls:'fold9 tf9'+(o?' open9':'')},h('small',{},`${E[0].at} to ${E.at(-1).at}`),h('b',{},N===1?'One earlier turn':`${ws[N]||N} earlier turns`),h('ul',{},E.map(t=>{const li=h('li',{},h('button',{cls:'tf9b','aria-label':`Turn ${t.id}, ${t.by}: ${t.text||''}`,on:e=>{e.stopPropagation();go('turn',t.id)}},h('em',{},t.by),` ${t.at} `,h('span',{},t.text?o?inl(t.text):String(t.text).split(/\s+/).slice(0,4).join(' ')+'\u2026':'(no prompt kept)')));li.style.setProperty('--who',col(t.by));return li})),h('button',{cls:'lnk',id:'unfold',on:e=>{e.stopPropagation();U.unfold=!o;draw()}},N===1?o?'Fold it':'Unfold it':o?'Fold them':'Unfold them'))}
/* a guest who has just come (prototype arrive): every turn here began before the join */
const arrivedNow=()=>!me()&&S.live&&S.joined[ME]!=null&&U.level==='session'&&(['getting','from-now','off','none','old'].includes(S.eState)||!!S.turns[0]&&S.turns[0].ms<S.joined[ME]&&S.turns.at(-1).ms<=S.joined[ME]+2000);
/* the earlier turns unfolded (prototype arrive-open): each as wide as a question of a dozen words, the drawing scrolls and the newest stand in view */
const wideOpen=()=>U.unfold&&!TINY()&&arrivedNow()&&S.turns.length>1;
const waitPast=()=>!me()&&S.live&&S.joined[ME]!=null&&['getting','from-now','off','none','old'].includes(S.eState)&&!TINY();
function widths(){const W=$('#scroll').clientWidth,sm=W<900,pad=sm?16:28,n=Math.max(1,S.turns.length),now=W<600?140:sm?Math.max(W<520?150:190,W*.3):(!TINY()&&arrivedNow()?Math.min(372,W*.26):Math.min(340,W*.24));let g=sm?16:172,free=W-g-pad-now,strip=sm?Math.max(14,Math.min(30,W*.035)):46;
 if(waitPast()){const pre=Math.max(0,free-n*Math.min(300,free*.36));g+=pre;free-=pre}
 /* whole columns fill the view once it is scrolled to the newest, so none is cut at its edge */if(wideOpen()){const cw=free/Math.max(1,Math.floor(free/236));if(cw*n>free+1)return[g,...S.turns.map(()=>cw),now]}
 const F=foldN();if(F){const fw=W<900?170:230,cur=Math.min(270,(free-fw)*.4),each=(free-fw-cur)/Math.max(1,n-F-1);return[g,...S.turns.map((t,i)=>i<F?fw/F:i===n-1?cur:each),now]}
 if(!S.turns.length)return[g,free,now];
 if(U.level!=='session'&&strip*(n-1)>free*.42){const o=S.turns.findIndex(t=>t.id===U.sel),P=free*(sm?.2:.36);return[g,...squeeze(o,P,free-P),now]}
 if(U.level!=='session')return[g,...S.turns.map(t=>t.id===U.sel?free-strip*(n-1):strip),now];
 /* few turns: they stand from the left at the prototype's pitch, the newest wider; the band runs on through the rest of
    its column to now, and the newest turn's words keep their own measure there (CUR) */
 const cur=sm&&W<520?free*(n>2?.45:.62):Math.min(270,free*.34);CUR=null;if(n===1){if(!sm&&free>cur+60)CUR=cur;return[g,free,now]}let each=(free-cur)/(n-1);if(each>=118){const P=sm?each:Math.min(each,126);if(P<each)CUR=cur;return[g,...S.turns.map((t,i)=>i===n-1?free-P*(n-1):P),now]}
 let fit=Math.max(0,Math.floor((free-cur-strip*(n-1))/(130-strip)));const rest=(free-cur-fit*130)/Math.max(1,n-1-fit);if(rest<34&&n>14){const c=sm&&W<520?free*.62:Math.min(250,free*.4),k=sm?0:Math.max(1,Math.floor((free-c-free*.52)/126)),P=free-c-k*126;return[g,...squeeze(n-1-k,P,null,k,c),now]}
 return[g,...S.turns.map((t,i)=>i===n-1?cur:i>=n-1-fit?130:rest),now]}
function tick(p,n,w){const H=n?Math.min(15,5+2.3*Math.sqrt(n)):3.5,b=n?Math.min(5,Math.max(2,w-2)):Math.min(3.5,w-1),s=sv('svg',{width:w,height:16,'aria-hidden':'true'});s.append(sv('rect',{x:((w-b)/2).toFixed(1),y:(16-H)/2,width:Math.max(.5,b).toFixed(1),height:H.toFixed(1),rx:b/2,style:`fill:${n?col(p):'var(--dot)'}`}));return s}
/* every line of code keeps its shape: one mark per word. Without the lines (a guest, or none counted), one mark for the size */
/* the size of a change whose lines are not here (a guest's page: they stay on the host's computer): a bar as long as
   the lines added, then one as long as those removed, 3 px a line up to the column, and the numbers in words */
function counted(t,f,w){const c=t.n[f];if(!c||c.bin||!(c.a+c.r))return null;const max=Math.max(20,w-130),k=Math.min(3,max/(c.a+c.r)),A=Math.max(c.a?2:0,c.a*k),Rm=Math.max(c.r?2:0,c.r*k),s=sv('svg',{width:A+Rm+(c.a&&c.r?3:0),height:6,'aria-hidden':'true'});
 if(c.a)s.append(sv('rect',{x:0,y:0,width:A.toFixed(1),height:6,rx:1.5,style:`fill:${col(t.by)}`}));if(c.r)s.append(sv('rect',{x:(c.a?A+3:0).toFixed(1),y:2,width:Rm.toFixed(1),height:2,rx:1,style:'fill:var(--mid)'}));
 return h('span',{cls:'cnt9'},s,...[c.a&&`${c.a} added`,c.r&&`${c.r} removed`].filter(Boolean).map(x=>h('small',{},x)))}
function shape(t,f,w){const l=t.d[f];if(w>=100&&(!l||!l.length)&&!S.isHost){const k=counted(t,f,w);if(k)return k}if(w<34||!l||!l.length)return tick(t.by,size(t,f),Math.max(8,w<34?w:Math.min(w-14,40)));const W=widths(),k=U.level==='session'&&w>=100?W[Math.max(1,W.length-3)]>=200?1.35:1:.5,ls=l.filter(x=>x.t!=='~'),In=Math.min(...ls.filter(x=>x.s.trim()).map(x=>x.s.match(/^\s*/)[0].length),99),H=5*k,G=3*k,c=Math.min(2.55*k*(k<1?2:1),(w-14)/Math.max(1,Math.max(...ls.map(x=>x.s.length))-In)),s=sv('svg',{width:'100%',height:Math.min(ls.length,40)*(H+G),'aria-hidden':'true'});
 ls.slice(0,40).forEach((x,i)=>{const len=x.s.trim().length;if(!len)return;const del=x.t==='-',y=i*(H+G)+(del?H*.4:0),g=sv('g',{'data-l':`${t.id}:${f}:${x.n}${del?'-':'+'}`,style:`fill:${x.t==='+'?col(t.by):del?'var(--mid)':'var(--bar)'}`});
  if(del)g.append(sv('rect',{x:Math.max(0,(x.s.match(/^\s*/)[0].length-In)*c),y,width:len*c,height:Math.max(.8,H*.2)}));
  else for(const m of x.s.matchAll(/\S+/g))g.append(sv('rect',{x:Math.max(0,(m.index-In)*c).toFixed(2),y,width:Math.max(1,m[0].length*c-c*.35).toFixed(2),height:H,rx:Math.min(1.2,H*.25)}));s.append(g)});return s}
const go=(l,id,f)=>{if(l!=='project'&&!U.sid)return;U.level=l;U.want=null;if(id)U.latest=0;if(id){U.sel=id;U.selMs=S?.turns.find(t=>t.id===id)?.ms??null}if(f!=null)U.file=f;else if(id){const t=S?.turns.find(t=>t.id===id);U.file=Object.keys(t?.n||{}).map(Number).sort(byKind)[0]??0}if(id||f!=null)U.fileP=S?.files[U.file]??null;if(l==='turn'||l==='file')needLines();draw()};
/* what a command printed, when it printed anything (a hook may send JSON null for nothing) */
const shown9=o=>o!=null&&o!=='null'&&String(o).trim()!=='';
const words=s=>s.match(/\w+(?:\(\))?|\s+|[^\w\s]/g)||[];
function changed(a,b){const A=words(a),B=words(b);if(A.length*B.length>40000)return null;const L=A.map(()=>[]);const g=(i,j)=>i<0||j<0?0:L[i][j];A.forEach((x,i)=>B.forEach((y,j)=>{L[i][j]=x===y?g(i-1,j-1)+1:Math.max(g(i-1,j),g(i,j-1))}));let i=A.length-1,j=B.length-1;const ka=new Set,kb=new Set;while(i>=0&&j>=0){if(A[i]===B[j]){ka.add(i--);kb.add(j--)}else if(g(i-1,j)>=g(i,j-1))i--;else j--}
 const run=(W,k,tag)=>{const o=[];W.forEach((x,i)=>{const c=!k.has(i);if(o.length&&o.at(-1).c===c)o.at(-1).s+=x;else o.push({c,s:x})});return o.map(x=>x.c&&x.s.trim()?h(tag,{},x.s):x.s)};
 return ka.size/Math.max(A.length,B.length)<.5?null:[run(A,ka,'u'),run(B,kb,'mark')]}
/* the lines of one file in one turn come from the snapshots Huddle took before and after it */
const dkey=(t,f,whole)=>`${S.sid}|${t.hid}|${S.files[f]}|${whole?1:0}`;
function needLines(){if(!S||!S.isHost)return;const t=S.turns.find(t=>t.id===U.sel);if(!t||!t.hid)return;const fs=U.level==='file'?[U.file]:Object.keys(t.n).map(Number).slice(0,12);for(const f of fs)fetchLines(t,f,U.level==='file');
 /* File: who wrote each line asks what the session's earlier turns added to the file */if(U.level==='file')for(const e of S.turns)if(e.id<t.id&&e.hid&&e.n[U.file]&&e.lines==='counted')fetchLines(e,U.file,false)}
function fetchLines(t,f,whole){const k=dkey(t,f,whole);if(DIFF.has(k))return;DIFF.set(k,{wait:1});API.diff(S.sid,t.hid,S.files[f],whole).then(r=>{DIFF.set(k,r);redraw()}).catch(e=>{DIFF.set(k,{error:e.message});redraw()})}
function linesOf(t,f,whole){const r=DIFF.get(dkey(t,f,whole));if(!r||r.wait)return null;return r}
/* a guest's lines: the shape of each, where its text would stand, as the host's Huddle sends it; the text stays there */
function shapeRows(t,f){const l=t.d[f];if(!l||!l.length)return h('p',{cls:'said'},t.n[f]?.bin?'A binary file: no lines to show.':`The lines are on ${S.host}\u2019s computer.`);
 return h('div',{cls:'mono sh9','aria-label':`The shape of the change: ${t.n[f]?.a||0} lines added, ${t.n[f]?.r||0} removed. The text stays on ${S.host}\u2019s computer.`},l.map(x=>{if(x.t==='~')return h('div',{cls:'ln gap','aria-hidden':'true'},h('span',{cls:'n'},'\u22ee'),h('span'),h('span'));const ind=x.s.match(/^\s*/)[0].length,len=x.s.length-ind,add=x.t==='+',b=h('div',{cls:`ln ${add?'add':x.t==='-'?'del':'old'}`,'aria-hidden':'true'},h('span',{cls:'n'},x.ln!=null?String(x.ln):''),h('span',{},x.t.trim()),h('span',{cls:'t'},len?h('i',{cls:'b9'}):null));
  b.style.setProperty('--i',ind);b.style.setProperty('--l',Math.max(1,len));b.style.setProperty('--tint',tint(t.by));b.style.setProperty('--who',add?col(t.by):'var(--bar)');return b}),t.n[f]&&t.n[f].a+t.n[f].r>l.filter(x=>x.t!=='~'&&x.t!==' ').length?h('p',{cls:'said'},'Longer than shown here.'):null,capOnce!==(capOnce=t.id)&&h('p',{cls:'said sh9n'},`The text stays on ${S.host}\u2019s computer; Huddle sends the shape of each line.`))}
let capOnce=null,NUMS=new Set,CUR=null;
/* why a turn shows no lines, as true as Huddle knows it (history.rs lines::*) */
function noLines(t){const l=t.lines;return l==='no-git'||l==='none'?'No lines: this folder is not a git repository.':l==='pending'?(t.st==='works'?`${S.ag} is still on this turn: what it changes shows when it ends.`:'Counting what this turn changed\u2026'):l&&l!=='counted'?'The lines of this turn were not counted.':null}
/* who wrote a line that this turn kept (File): the last earlier turn of the session that added that very line, else from before the
   session; "before today" only when that is so: the session began today and no other session here changed the file today */
function blameOf(t,f,x){const v=x.s.trim();if(v)for(let k=S.turns.indexOf(t)-1;k>=0;k--){const e=S.turns[k];if(!e.n[f])continue;const l=linesOf(e,f,false)?.lines;if(l&&l.some(y=>y.t==='+'&&y.s.trim()===v))return`${e.by}, turn ${e.id}`}
 const day=new Date().toDateString(),p=S.files[f],first=S.turns[0];return first&&new Date(first.ms).toDateString()===day&&!(VIEW?.sessions||[]).some(o=>o.id!==S.sid&&(o.files||[]).includes(p)&&new Date(o.last_at||o.start||0).toDateString()===day)?'before today':'before this session'}
/* the whole file, as File shows it: the lines the turn wrote with six of their neighbours on each side, the rest folded */
function around(l,all){if(all||l.length<=14)return l;const hot=l.map((x,i)=>x.t==='+'?i:-1).filter(i=>i>=0),keep=new Set;(hot.length?hot:[0]).forEach(i=>{for(let j=Math.max(0,i-6);j<=Math.min(l.length-1,i+(hot.length?6:19));j++)keep.add(j)});const o=[];let gap=false;l.forEach((x,i)=>{if(keep.has(i)){if(gap&&o.length)o.push({t:'~',n:0,s:''});gap=false;o.push(x)}else gap=true});if(gap)o.push({t:'~',n:0,s:''});return o}
function lines(t,f,whole){const r=linesOf(t,f,whole);if(!S.isHost)return shapeRows(t,f);if(noLines(t))return h('p',{cls:'said'},noLines(t));
 if(!r)return h('p',{cls:'said'},'Reading the lines\u2026');if(r.error)return h('p',{cls:'said'},r.error);if(r.binary)return h('p',{cls:'said'},'A binary file: no lines to show.');if(r.gone)return h('p',{cls:'said'},'This turn removed the file.');
 /* the whole file is the file as it stands after the turn, with who wrote each line (prototype File); what was removed is in Turn */
 const lw=whole?r.lines.filter(x=>x.t!=='-'):r.lines,l=whole?around(lw,U.allLines===t.id+':'+f):lw,diff=new Map,tag=x=>x.t==='-'?'removed':x.t==='+'?`${t.by}, turn ${t.id}`:whole?blameOf(t,f,x):'before';if(!whole)l.forEach((x,i)=>{const y=l[i+1];if(x.t==='-'&&y?.t==='+'){const c=changed(x.s.trim(),y.s.trim());if(c){diff.set(x,c[0]);diff.set(y,c[1])}}});
 return h('div',{cls:'mono'+(whole?' whole':'')},l.map((x,ix)=>{if(x.t==='~')return h('div',{cls:'ln gap','aria-hidden':'true'},h('span',{cls:'n'},'\u22ee'),h('span'),h('span'));const add=x.t==='+',same=ix&&l[ix-1].t!=='~'&&tag(l[ix-1])===tag(x);const k=f+':'+x.n,at=U.pick===k&&x.t!=='-',ind=x.s.match(/^\s*/)[0];
  const b=h('button',{'data-l':`${t.id}:${f}:${x.n}${x.t==='-'?'-':'+'}`,cls:`ln ${add?'add':x.t==='-'?'del':''} ${add?'':'old'} ${at?'pt':''}`,'aria-label':`Line ${x.n}: ${x.s}. ${add?`written in turn ${t.id} by ${t.by}`:x.t==='-'?'removed':'was here before'}. Point at it`,on:()=>{if(x.t==='-')return;U.pick=at?null:k;draw();$('#msg')?.focus()}},
   h('span',{cls:'n'},String(x.n)),h('span',{},whole?'':x.t.trim()),h('span',{cls:'t'},ind,diff.get(x)||(x.t==='-'?h('u',{},x.s.trim()):x.s.trim())),h('span',{cls:'w'},same?'':x.t==='-'?'removed':[h('i'),tag(x)]));
  b.style.setProperty('--in',ind.length+4+'ch');b.style.setProperty('--tint',tint(t.by));b.style.setProperty('--who',add?col(t.by):'var(--bar)');return b}),r.cut?h('p',{cls:'said'},'Longer than shown here.'):null,whole&&l.length<lw.length&&h('button',{cls:'lnk all9',on:()=>{U.allLines=t.id+':'+f;draw()}},`All ${lw.length} lines`))}

function note(n){if(S.x9)return S.x9.note(n);/* a suggestion about a line (send() writes it so): the line goes up into its heading, as the prototype has it */const ab=String(n.text).match(/^About line (\d+) of ([^\n:]+): ([\s\S]+)$/);const e=h('div',{cls:'q','data-q':n.id},h('small',{},(n.by===ME?'You':n.by)+(ab?` on ${base(ab[2])}, line ${ab[1]}`:'')),h('p',{},marked(ab?ab[3]:n.text)),me()&&(S.st==='view'||HOLD())?h('small',{},S.st==='view'?'Type the code to send this':S.over?'Not sent: the session ended.':'Waits until the session is free'):me()?h('div',{},h('button',{cls:'k s'+(S.req?' o':''),on:()=>act({act:'send',code:n.code,seen:S.info?.version||0},()=>{fly=n.id})},`Send to ${S.ag}`),h('button',{cls:'k o s',on:()=>act({act:'dismiss',code:n.code})},'Not now')):h('small',{},`Waiting for ${S.host}`));e.style.setProperty('--who',col(n.by));return e}

/* the request: the only solid black. Shown whole; only the host answers it */
const firstSeen=q=>{const k=q.id+(q.hash||'');if(!SEEN.has(k))SEEN.set(k,{at:Date.now(),end:false});return SEEN.get(k)};
/* a file's path in a request: the part inside the session's folder, which is what tells files apart; the whole on demand */
const WHOLE=new Set();
function pathBox(path){const f=String(S.info?.folder||'').replace(/\/+$/,''),p=String(path),inF=f&&p.startsWith(f+'/'),sg=p.split('/'),short=inF?p.slice(f.length+1):sg.length>4?'…/'+sg.slice(-3).join('/'):p;if(short===p)return h('div',{cls:'cmd mono path'},h('span',{},wb(p)));
 const k=S.sid+p,open=WHOLE.has(k);return h('div',{cls:'pth9'},h('div',{cls:'cmd mono path'},h('span',{},wb(short))),h('button',{cls:'lnk9','aria-expanded':String(open),on:()=>{open?WHOLE.delete(k):WHOLE.add(k);draw()}},open?'Shorter path':'Whole path'),open&&h('p',{cls:'mono whole9'},marked(p)))}
function request(){if(S.req.x9)return S.req.x9;const q=S.req,k=q.kind,on=me()?'your':`${S.host}\u2019s`,wait=[' ',h('span',{cls:'wait'}),' ago. '],waited=[' ',h('span',{cls:'wait'}),'. '],F=firstSeen(q);
 const code=()=>{const c=h('div',{cls:'cmd mono'+(k==='long'?' long':''),tabindex:0,'aria-label':'The whole request'});if(k==='long'){String(q.cmd).split('\n').forEach((l,i)=>c.append(h('div',{cls:'cl'},h('i',{},String(i+1)),h('span',{},marked(l)))));c.onscroll=()=>{if(c.scrollTop+c.clientHeight>c.scrollHeight-6&&!F.end){F.end=true;const y=$('#yes');if(y){y.disabled=false;y.textContent='Allow once'}}}}else String(q.cmd).split(' ').forEach((x,i)=>{if(i)c.append(' ');c.append(h('span',{},wb(x)))});return c};
 const guest=h('p',{cls:'inherit'},`Only ${S.host} can answer. ${S.ag} waits until ${S.host} does.`),why=h('input',{id:'why','aria-label':'Why not',placeholder:'Tell '+S.ag+' why not',maxlength:2000});why.onkeydown=e=>e.stopPropagation();
 const cq=CODES.get(S.sid),asked=cq?.answer===q.id?h('div',{cls:'cw9b',role:'status'},h('strong',{cls:'mono'},cq.code),h('p',{},`Type this code into the window Huddle opened, and ${S.ag} goes on. This page did not act for you until now, so Huddle asks.`)):null;
 const box=(...x)=>h('section',{id:'stop',cls:'stop','aria-label':'Permission request'},q.of&&h('span',{cls:'of'},q.of),...x.map(e=>asked&&e?.classList?.contains('btns')?asked:e));
 const hidden=q.hidden?h('p',{cls:'warn'},`It holds ${plural(q.hidden,'character')} you cannot see, marked where ${q.hidden===1?'it is':'they are'}.`):null,cut=q.cut?h('p',{cls:'warn'},'Shortened for you. alice sees it whole.'.replace('alice',S.host)):null,notes=(q.notes||[]).map(n=>h('p',{cls:'warn'},marked(n)));
 if(q.terminal)return box(h('p',{},`${S.ag} stopped`,...wait,`It asks this on ${on} computer:`),code(),hidden,cut,h('p',{cls:'inherit'},me()?`Huddle does not answer this one. Answer it in ${agentName(S.agent)}, where it runs.`:`Only ${S.host} can answer, in ${agentName(S.agent)} on ${S.host}\u2019s computer.`));
 if(k==='question'){const qs=parseQuestions(q.cmd);return box(h('p',{},`${S.ag} asked`,...wait),qs.map(x=>[h('h3',{},inl(x.q)),me()&&S.L?.acting?h('div',{cls:'opts'},x.opts.map(o=>h('button',{on:()=>answer(1,{[x.q]:o})},h('b',{},marked(o))))):x.opts.length?h('ul',{cls:'opts9','aria-label':'The choices'},x.opts.map(o=>h('li',{},marked(o)))):null]),me()?(S.L?.acting?null:h('p',{},'Type the code to answer from this page.')):guest,hidden)}
 if(k==='gate'){const g=h('div',{cls:'gate'},h('b',{},`Waiting for ${q.who}`),h('span',{cls:'left'},''),h('i',{}));g.style.setProperty('--who',col(q.who));return box(h('p',{},`${S.ag} stopped`,...wait,`${list(q.all||[q.who])} must approve this before it can run on ${on} computer:`),code(),g,h('p',{},`No answer counts as no.${q.rule?' The rule: '+q.rule+'.':''}`))}
 if(k==='edit'){const parts=String(q.cmd).split('\n'),path=parts.shift();return box(h('p',{},`${S.ag} stopped`,...wait,`It wants to change this file on ${on} computer:`),pathBox(path),h('div',{cls:'df mono',tabindex:0,'aria-label':'The whole change'},parts.map(d=>h('div',{cls:d.startsWith('+ ')?'ad':''},h('i',{},d.slice(0,1)),h('span',{},marked(d.slice(2)))))),notes,hidden,cut,h('div',{cls:'btns'},me()?[h('button',{cls:'k',id:'yes',on:()=>answer(1)},'Allow once'),h('button',{cls:'k o',id:'no',on:()=>answer(0)},'Do not allow')]:guest))}
 if(k==='plan')return box(h('p',{},`${S.ag} made a plan`,...wait),h('div',{cls:'plan md9',tabindex:0,'aria-label':'The plan'},md(q.cmd)),hidden,cut,h('div',{cls:'btns'},me()?[h('button',{cls:'k',id:'yes',on:()=>answer(1)},'Go ahead'),h('button',{cls:'k o',id:'no',on:()=>answer(0)},'Keep planning')]:guest));
 if(k==='big')return box(h('p',{},`${S.ag} stopped`,...wait,`It wants to use ${q.tool} on ${on} computer.`),h('p',{cls:'inherit big9'},`This request is too large to show here, so it cannot be allowed here. To allow it, end the live session and answer in ${agentName(S.agent)}.`),h('div',{cls:'btns'},me()?h('button',{cls:'k',id:'no',on:()=>answer(0)},'Do not allow'):guest));
 const what=q.tool==='Bash'?'It wants to run this on ':q.tool==='apply_patch'?'It wants to change files on ':`It wants to use ${q.tool} on `;
 return box(h('p',{},`${S.ag} stopped`,...wait,what+on+' computer:'),code(),notes,hidden,cut,
  h('div',{cls:'btns'},me()?[h('button',{cls:'k',id:'yes',on:()=>answer(1)},'Allow once'),h('button',{cls:'k o',id:'no',on:()=>answer(0)},'Do not allow'),S.L?.acting&&h('button',{cls:'say',on:e=>{e.target.replaceWith(why);why.focus()}},'Say why')]:guest),S.st==='codex'&&h('p',{cls:'also'},'You can also answer in Codex itself.'))}
function parseQuestions(t){const out=[];for(const l of String(t).split('\n')){if(/^\s+- /.test(l))out.at(-1)?.opts.push(l.replace(/^\s+- /,''));else if(l.trim())out.push({q:l,opts:[]})}return out}
const RW=700;/* presses are ignored this long after a request appears or changes (a choice; the daemon refuses earlier ones too) */
async function answer(y,choice){const q=S.req;if(!q)return;const F=firstSeen(q);if(Date.now()-F.at<RW)return;if(y&&q.kind==='long'&&!F.end)return;if(y&&q.kind==='big')return;
 const reason=!y&&$('#why')?.value.trim()||'';const answer=y?{decision:'allow',...(choice?{answers:choice}:{})}:{decision:'deny',message:reason};
 act({act:'answer',request:q.id,hash:q.hash,answer})}
let busyAct=false;
async function act(a,then){if(busyAct)return;busyAct=true;try{const r=await API.act(S.sid,a);/* a window first: what was written stays in the box until the window says yes */if(!r.confirm||a.act==='pass')then?.();if(r.confirm)showCode(S.sid,r.confirm,r.said,a.act==='pass'?{pass:a.person}:a.text!=null?{sent:a.text}:a.act==='answer'?{answer:a.request}:null);else if(r.said)say(r.said)}catch(e){problem(e.message)}finally{busyAct=false}}
function problem(t){say(t);const n=$('#next');if(n){$('#no-send')?.remove();const ta=$('#msg');(ta||n.lastChild)?.after(h('p',{id:'no-send',role:'alert'},t))}else alert9(t)}
function alert9(t){let a=$('#oops');if(!a){a=h('p',{id:'oops',role:'alert'});document.body.append(a)}a.textContent=vist(t);clearTimeout(a.t);a.t=setTimeout(()=>a.remove(),8000)}
/* a window of Huddle's: the code the person types there is shown where they pressed */
function showCode(where,c,said,more){CODES.set(where,{code:c.code,ticket:c.ticket,said,...more});say(`Type ${c.code.split('').join(' ')} into the window Huddle opened.`);redraw();watchCode(where,c.ticket)}
/* Huddle says on the stream when one of its windows was answered or closed: each window this page waits on is asked
   about at once, not at its next look */
let confirmPoke=()=>{};const confirmNow=()=>{const f=confirmPoke;confirmPoke=()=>{};f()};
async function watchCode(where,ticket){for(let i=0;i<200&&CODES.get(where)?.ticket===ticket;i++){await new Promise(f=>{const t=setTimeout(f,1500),was=confirmPoke;confirmPoke=()=>{clearTimeout(t);f();was()}});try{/* a ticket this Huddle does not know: it was started again, and its window went with it */
 let s;try{s=await API.confirm(ticket)}catch(e){if(/^no confirmation/.test(e.message||''))s={state:'unavailable',message:'Huddle on this computer was started again, and its window closed with it. Nothing was done.'};else throw e}if(s.state&&s.state!=='pending'){const was=CODES.get(where);CODES.delete(where);if(was?.sent!=null&&s.state==='confirmed'&&S?.sid===where){DRAFT.set(where,'');const ta=$('#msg');if(ta&&ta.value.trim()===was.sent.trim())ta.value=''}ANSWERED.set(where,{state:s.state,message:s.message||''});if(U.side?.code===where)U.side=null;HUD.screens[PLACE||'day']?.confirmed?.(where,s);say(s.message||(s.state==='confirmed'?'Confirmed.':'Not confirmed.'));refetch(100);redraw();return}}catch(e){}}}

/* the place for the next turn says what is possible now */
const copy=t=>h('div',{cls:'copy'},h('code',{cls:'mono'},t),h('button',{cls:'k o s',on:e=>{navigator.clipboard?.writeText(t).catch(()=>{});e.target.textContent='Copied'}},'Copy'));
function nextFor(N){const box=(small,big,...k)=>N.replaceChildren(...[h('label',{},small),h('p',{cls:'big'},big),...k].filter(Boolean)),st=S.st,g=(...x)=>h('p',{cls:'sub'},...x),btn=(t,f,o)=>h('div',{cls:'act'},h('span',{}),h('button',{cls:'k'+(o||''),on:f},t));
 const X=S.extra=[],kept=()=>S.draft&&X.push(h('div',{cls:'kept'},h('small',{},'What you wrote is kept'),S.draft));N.classList.toggle('msgs',!!(S.over||['elsewhere','view','codex','still'].includes(st)));const endAt=S.ended?hm(Date.now()):'';
 const cd=CODES.get(S.sid);
 if(S.x9){N.classList.add('msgs');S.x9.side(N,X);return}
 if(S.over==='out'){box(endAt,/taken back/.test(S.ended?.why||'')?`${S.host} took back your right to watch.`:/ran out/.test(S.ended?.why||'')?`Your right to watch ran out.`:'Your right to watch ended.',g(`You can read what you saw until you close this page. Nothing new comes to you, and nothing you write goes to ${S.ag}.`));kept()}
 else if(S.over==='lost'){box(endAt,`The connection to ${S.host}\u2019s computer is gone.`,g(`Driving went back to ${S.host}.`));kept();X.push(btn('Join again',()=>joinSession(S.host,S.s?.label||S.sid)))}
 else if(S.over==='stopped'){box(hm(DOWN),'Huddle on this computer has stopped.',g('Nothing you do here is sent.'));X.push(g('This page comes back by itself when Huddle does.'));kept()}
 else if(S.over==='ended'){const why=S.ended?.why||'';me()?box('Ended',`Go on alone in ${agentName(S.agent)}.`,S.ended?.reopen?copy(S.ended.reopen):null,g(why?why+'.':''),S.people.length>1?g(`${list(S.people.filter(p=>p!==ME))} can read this until they close their page.`):null):box('Ended',`${S.host} ended this session.`,g(`You can read it until you close this page. After that it is only on ${S.host}\u2019s computer.`))}
 else if(st==='elsewhere'){N.replaceChildren(h('label',{},'Nothing is sent now'),h('p',{cls:'big'},'This session is also open somewhere else.'),g(S.info.open_elsewhere),g(`Huddle goes on by itself once it is closed.`));kept()}
 else if(st==='view'){if(cd)box('This page only watches',cd.code,g('Type this code into the window Huddle opened, and you can send and allow from here. Until then this page can stop '+S.ag+', take back and end.')),N.classList.add('code');else box('This page only watches','Another page of yours, or Huddle outside the page, acts for you now.',g(`This one can watch, stop ${S.ag}, take back and end. To send and allow from here, let it act. Huddle opens a window to ask you.`),btn('Let this page act',()=>bind(S.sid),' o'))}
 else if(st==='codex'&&S.info?.held){N.replaceChildren(h('label',{},'Nothing is sent now'),h('p',{cls:'big'},'Your Codex settings changed.'),g(S.info.held),g('Huddle goes on by itself once they are back.'));kept()}
 else if(st==='codex')box('You, next','Write in Codex itself.',g('What you type there shows up here for everyone. Suggestions and requests are below.'));
 else if(!S.live){const r=READY[S.sid],c=CODES.get(S.sid);if(c)box('Going live',c.code,g('Type this code into the window Huddle opened. Nothing has started yet.')),N.classList.add('code');else if(r?.state==='ready')box('Not live',`${S.ag} runs this session on your computer, outside the page.`,g('Go live to work in it here with your teammates.'),share(S.sid,g),btn('Go live',()=>goLive(S.sid),' o'));else if(r?.state==='open')box('Not live',`Open in ${S.ag} on your computer.`,g(r.why),btn('Check again',()=>refetch(0),' o'));else if((S.role==='guest'||!me())&&S.s?.hosted&&!S.s?.end){/* whether this reader may join: a right to watch it in full from its host, as the project's strand reads it */const may=(VIEW?.projects||[]).some(p=>(S.s.projects||[]).includes(p.name)&&p.people.find(q=>q.me)?.may?.some(m=>m.grantor===S.host&&m.right==='watch-full'&&(!m.session||m.session===lab(S.s)||m.session===S.s.id)));
  if(may)box('Live',`${S.host} runs it live now.`,g(`${S.host} lets you watch it in full, so you can join it.`),btn('Join',()=>joinSession(S.host,S.s?.label||S.sid),' o'));else box('Live',`${S.host} runs it live now.`,g(`To join, ${S.host} has to let you watch it in full first.`),S.s?.label?btn('Ask to join',()=>open9({talk:S.sid,ask:1}),' o'):null)}else if(S.role==='guest'||!me())box('Not live',S.s?.end?`Ended ${hm(S.s.end)}.`:`${S.host}\u2019s session is not live now.`);else box('Not live',S.s?.end?`Ended ${hm(S.s.end)}.`:`It runs in ${S.ag} on your computer.`,r?.why?g(r.why):null);N.classList.add('msgs')}
 if(S.still&&!S.over)X.push(h('p',{cls:'warn'},marked(S.still)))}
/* what people who join will see: from the session's start (its earlier turns kept here) or from now; the window says it again */
const SHARE=new Map();
function share(sid,g){const r=READY[sid]||{},n=r.earlier||0;if(!r.history)return g('People who join see it from when it goes live: this computer keeps no history.');if(!n)return g('People who join see it from when it goes live: this computer kept no earlier turn of it.');
 const v=SHARE.get(sid)||'start',opt=(val,text)=>h('label',{},h('input',{type:'radio',name:'share-'+sid,value:val,checked:v===val?'':null,on:()=>{SHARE.set(sid,val)}}),text);
 return h('div',{},h('div',{cls:'wopt share'},h('span',{},'People who join see it'),opt('start',`from its start (${plural(n,'earlier turn')})`),opt('now','from now')),g('From its start: each turn\u2019s prompt, the last reply, each tool\u2019s command or input (for a file written or edited, the text written, up to 4,000 characters) and the changed file names with line counts.'))}
async function goLive(sid){try{const r=await API.goLive(sid,SHARE.get(sid)==='now');if(r.confirm)showCode(sid,r.confirm)}catch(e){alert9(e.message)}}
async function bind(sid){try{const r=await API.bind(sid);if(r.confirm)showCode(sid,r.confirm)}catch(e){problem(e.message)}}
async function joinSession(host,label){say(`Asking to join ${label}\u2026`);try{const r=await API.joinSession(host,label);if(r.joined&&!r.joined.joined)alert9(`Not joined: ${r.joined.why||'no reason given'}.`);else{say(`You joined ${label}.`);refetch(300)}}catch(e){alert9(e.message)}}
function halt(){act({act:'stop'})}
function take(){act({act:'take'})}
function giveBack(){act({act:'give_back'})}
function send(){const ta=$('#msg');if(!ta)return;const v=ta.value.trim();$('#no-send')?.remove();/* pressed with nothing written: the box takes the keys, and says what it wants */if(!v){ta.focus();ta.after(h('p',{id:'no-send',role:'status'},me()||S.driver===ME?`Write what ${S.ag} should do, then send it.`:`Write your suggestion first. ${S.host} reads it before it goes to ${S.ag}.`));return}if(Date.now()-U.driverAt<RW){problem(`${S.driver===ME?'You':S.driver} just took the wheel: check where this goes, then send again.`);return}
 const drive=S.driver===ME;const no=me()?'':/^[\/!]/.test(v)?`Text starting with ${v[0]} is for ${S.host} to type.`:/(^|\s)@\S/.test(v)?`A word starting with @ would attach a file from ${S.host}\u2019s computer. Write it without the @.`:'';
 if(no){ta.after(h('p',{id:'no-send',role:'alert'},no));rows=null;return}
 const pk=U.pick?.split(':'),text=pk?`About line ${pk[1]} of ${S.files[pk[0]]}: ${v}`:v;
 const a=me()?{act:'prompt',text,seen:S.info?.version||0,take:S.driver!==ME}:{act:'input',text};
 act(a,()=>{ta.value='';DRAFT.set(S.sid,'');U.pick=null;if(!me()&&!drive){const l=MINE.get(S.sid)||[];l.push({id:'m'+Date.now(),at:Date.now(),by:ME,text:v,st:'open'});MINE.set(S.sid,l)}else fly='msg';redraw()})}
/* ending asks on the page, beside what it ends, not in a browser dialog */
let ENDING=null;
function endIt(){if(S.isHost){ENDING=S.sid;draw();requestAnimationFrame(()=>$('#endno')?.focus());return}else act({act:'leave'},()=>{LIVE.delete(S.sid);refetch(200)})}

/* motion: something moves only when something happened */
const still=matchMedia('(prefers-reduced-motion:reduce)'),out=u=>1-(1-u)**4,spring=u=>u>=1?1:1-Math.exp(-6.2*u)*Math.cos(7.4*u);
const A={v:{},run:new Map};let raf=0;
const val=(k,d=0)=>A.v[k]??(A.v[k]=d);
function to(k,v,ms,ease=out,wait=0){if(A.run.get(k)?.b===v)return;if(A.v[k]==null||still.matches||!ms){A.v[k]=v;A.run.delete(k);kick();return}if(A.v[k]===v&&!A.run.has(k))return;A.run.set(k,{a:A.v[k],b:v,t:performance.now()+wait,ms,ease});kick()}
const kick=()=>{raf||=requestAnimationFrame(frame)};
function frame(n){raf=0;for(const[k,m]of A.run){const u=(n-m.t)/m.ms;if(u<0)continue;A.v[k]=u>=1?m.b:m.a+(m.b-m.a)*m.ease(u);if(u>=1)A.run.delete(k)}
 if(lay){const u=Math.min(1,(n-lay.t)/lay.ms),e=out(u);cols=lay.c1.map((v,i)=>lay.c0[i]+(v-lay.c0[i])*e);rows=lay.r1.map((v,i)=>lay.r0[i]+(v-lay.r0[i])*e);const M=$('#map');M.style.gridTemplateColumns=cols.map(x=>x+'px').join(' ');M.style.gridTemplateRows=rows.map((x,i)=>i===rows.length-1?'1fr':x+'px').join(' ');if(u===1){lay=null;M.style.gridTemplateRows='';unpin()}}
 if(U.level!=='project'&&S)braid(n);if(A.run.size||lay||S&&U.level!=='project'&&busy()&&!S.req&&!still.matches)kick()}
const pin=()=>{for(const c of document.querySelectorAll('#map .c'))if(c.firstChild)c.firstChild.style.width=c.getBoundingClientRect().width+'px'},unpin=()=>{for(const c of document.querySelectorAll('#map .c'))if(c.firstChild)c.firstChild.style.width=''};
const play=(e,k,o)=>still.matches||!e?null:e.animate(k,{easing:'cubic-bezier(.16,1,.3,1)',fill:'backwards',...o});
function rectsOf(){const o=$('#map').getBoundingClientRect(),R=new Map;for(const e of document.querySelectorAll('#map [data-l]')){const code=e.tagName==='BUTTON',t=code?$('.t',e):e;let r;if(code){const g=document.createRange();g.selectNodeContents(t);r=g.getBoundingClientRect();const pad=t.textContent.match(/^\s*/)[0].length*8.7;r={left:r.left+pad,top:r.top+8,width:r.width-pad,height:9}}else r=e.getBoundingClientRect();
  if(r.width>0)R.set(e.dataset.l,{x:r.left-o.left,y:r.top-o.top,w:r.width,h:Math.max(1,r.height),code,e})}return R}
function morph(a,b){const M=$('#map');let n=0;for(const[k,p]of a){const q=b.get(k);if(!q||p.code===q.code)continue;const src=q.code?p.e:q.e,c=src.style.fill,d=Math.min(160,n++*9),g=h('div',{cls:'ghost'});g.style.width='100px';g.style.height='10px';g.style.background=c;M.append(g);
  const T=r=>`translate(${r.x}px,${r.y}px) scale(${r.w/100},${r.h/10})`;const an=play(g,q.code?[{transform:T(p),opacity:1},{transform:T(q),opacity:.9,offset:.62},{transform:T(q),opacity:0}]:[{transform:T(p),opacity:0},{transform:T(p),opacity:.9,offset:.1},{transform:T(q),opacity:1}],{duration:620,delay:d});
  if(!an){g.remove();continue}an.onfinish=()=>g.remove();if(q.code)play($('.t',q.e),[{opacity:0},{opacity:0,offset:.42},{opacity:1}],{duration:620,delay:d,easing:'linear'});else play(q.e,[{opacity:0},{opacity:0,offset:.9},{opacity:1}],{duration:620,delay:d,easing:'linear'})}}

/* ---------- one draw ---------- */
let drawnKey='';
function draw(resize){if(PLACE){$('#map').hidden=true;$('#proj').hidden=true;$('#p9').hidden=false;heads();HUD.screens[PLACE].draw(resize);return}$('#p9').hidden=true;if(!VIEW){$('#proj').hidden=false;$('#proj').replaceChildren(h('p',{cls:'none pad'},DOWN?'Huddle on this computer has stopped.':'Reading what Huddle keeps\u2026'));return}
 /* the project view is drawn anew on each change: a field being typed in keeps the focus and the caret (a change while a
    person types, on a busy team or a busy computer, used to drop the rest of what they typed) */
 if(U.level==='project'||!U.sid){const a=document.activeElement,k=a?.dataset?.k,sel=k&&'selectionStart' in a?[a.selectionStart,a.selectionEnd]:null;project(resize);
  if(k&&!a.isConnected){const n=$('#proj').querySelector(`[data-k="${CSS.escape(k)}"]`);if(n){n.focus({preventScroll:true});if(sel&&n.setSelectionRange)try{n.setSelectionRange(...sel)}catch(e){}}}return}
 /* a session that is not live, with something of follow.js to do on it (hosted, joined, followed, held up, left over):
    the same drawing, which follow.js feeds with who is in it, who drives, what waits and the column at the right */
 const X9=HUD.screens.sess?.takes?.(U.sid)?HUD.screens.sess:null;if(X9)X9.open({sid:U.sid});
 if($('#msg'))DRAFT.set(S?.sid,$('#msg').value);
 S=model(U.sid);if(X9)X9.feed(S);
 /* turns are numbered by time, and earlier ones may come after the live one: a turn chosen is kept by its start, a file by its
    path, and until a person chooses, the newest turn is the one shown */
 {let b=null;if(U.selMs!=null)for(const t of S.turns)if(Math.abs(t.ms-U.selMs)<2000&&(!b||Math.abs(t.ms-U.selMs)<Math.abs(b.ms-U.selMs)))b=t;/* File, until a file is chosen: the newest file changed, in the turn that changed it (a newest turn that changed nothing has no file to show) */const nf=U.level==='file'&&U.fileP==null?S.turns.findLast(t=>Object.keys(t.n).length):null;U.sel=(b||nf||S.turns.at(-1))?.id||null;if(b)U.selMs=b.ms;
  const fi=U.fileP!=null?S.files.indexOf(U.fileP):-1;if(fi>=0)U.file=fi;else if(!b&&U.level!=='file'){const t=S.turns.at(-1);U.file=Object.keys(t?.n||{}).map(Number).sort(byKind)[0]??0}else if(nf)U.file=Object.keys(nf.n).map(Number).sort(byKind)[0]??0}/* Turn or File asked before the session's turns came: shown when they come, within a few seconds of asking */if(U.want&&Date.now()-U.want[1]>5000)U.want=null;if(U.want&&U.sel){U.level=U.want[0];U.latest=U.want[1];U.want=null}if(U.latest&&Date.now()-U.latest<4000&&S.turns.length&&U.sel!==S.turns.at(-1).id){const t=S.turns.at(-1);U.sel=t.id;U.selMs=t.ms;U.file=Object.keys(t?.n||{}).map(Number).sort(byKind)[0]??0;U.fileP=S.files[U.file]??null;if(U.level!=='session')needLines()}if(!U.sel&&U.level!=='session'){U.want=U.want||[U.level,Date.now()];U.level='session'}
 if(S.st!=='view'||!CODES.has(S.sid)){}
 sessionDraw(resize)}
function sessionDraw(resize){capOnce=null;const M=$('#map'),entering=M.hidden,tiny=TINY(),/* a phone, a guest who has just come (prototype arrive at 400): the drawing and the files first, then what you can do */TA=tiny&&arrivedNow(),F0=tiny&&!TA?5:3;M.classList.toggle('tiny',tiny);M.classList.toggle('ta9',TA);if(entering){M.hidden=false;$('#proj').hidden=true;cols=rows=lay=null;lastReq=null;shown='';opened=opened==='in'?opened:false}const key=U.level+U.sel+S.sid,moved=key!==shown,first=!opened;if(moved)hot=null;delete M.dataset.hot;M.className=U.level+(tiny?' tiny':'')+(TA?' ta9':'');
 const w=widths(),n=Math.max(1,S.turns.length),lv=U.level,drive=S.driver===ME,keep=document.activeElement?.id==='msg';
 const before=moved&&!first&&!entering?rectsOf():null,type=new Map,box=e=>e&&e.getBoundingClientRect();if(!first)document.querySelectorAll('#map .ask').forEach(e=>{const b=$('b',e);if(b&&b.offsetWidth&&getComputedStyle(b).display!=='none')type.set(e.dataset.id,{r:box(b),s:parseFloat(getComputedStyle(b).fontSize)})});
 const flyFrom=fly==='msg'?box($('#msg')):fly!=null?box($(`[data-q="${fly}"] p`)):null,oldStop=$('#stop'),oldStopBox=box(oldStop),oldQ=new Set([...document.querySelectorAll('[data-q]')].map(e=>e.dataset.q));
 NUMS=new Set;if(!tiny){let x=w[0],last=-1e9;S.turns.forEach((t,i)=>{const c=x+w[i+1]/2;x+=w[i+1];/* a phone: the first turns are numbered while they stand apart, but not the one next to the newest, where the strands open to the names */if((w[i+1]>=(tiny&&t.id<10&&i<S.turns.length-2?16:34)||t.id===1||t.id%10===0&&S.turns.length-t.id>3)&&c-last>=(tiny?16:24)){NUMS.add(t.id);last=c}})}
 const R=rowPlan(w),order=[...R.full,...R.thin],more=R.rest.length||U.all&&folded(),nof=!!S.x9&&lv==='session'&&!S.files.length&&S.turns.length>0,SAID=F0+order.length+(more?1:0)+(!order.length&&lv!=='session'&&S.files.length?1:0)+(nof?1:0),row={};order.forEach((f,i)=>row[f]=i+F0);/* every row a drawing's row up to Messages; the flexible one after them takes what is left */M.style.setProperty('--n',SAID);if(moved)$('#scroll').scrollTop=0;
 const kids=[],at=(e,c,r)=>{e.style.gridColumn=c;e.style.gridRow=r;kids.push(e);return e},put=(e,c,r,t)=>at(h('div',{cls:'c'+(t?'':' gut'),'data-t':t},e),c,r);
 const mode=(t,i)=>lv==='session'?(w[i+1]<100?(w[i+1]<34?'strip dot':'strip'):t.id===last().id?'now':''):t.id===U.sel?'open':w[i+1]<34?'strip dot':'strip',small=w[0]<40;
 /* a row stands only with something in it (no "What was run" over empty cells): what shows of each turn at this level decides */
 const FN0=foldN(),vis=(t,i)=>!(FN0&&i<FN0)&&!(tiny&&lv!=='session'&&mode(t,i)!=='open'),wd=i=>w[i+1]>=34;
 /* what an open turn ran: its commands, not its reads and edits (those are its files), and not the one that waits for an answer (it stands in the black box) */
 const runs=t=>t.did.filter(d=>d[0]==='Run'&&!(S.req&&t.id===S.req.turn&&!d[2]&&String(d[1]).trim()===String(S.req.cmd||'').trim()));
 /* a strip of a turn shows no words (.strip .said, .strip .ran), a strip narrower than a word shows a command's dot */
 const full9=(t,i)=>!!S.x9&&lv==='session'&&!tiny&&i===S.turns.length-1&&mode(t,i)==='now';
 const SHUT=U.shut9||(U.shut9=new Set),ranList=(t,open)=>h('ol',{cls:'did-l'},runs(t).slice(0,400).map(d=>{const k=t.did.indexOf(d),key=t.id+':'+k,o=open?!SHUT.has(key):U.out===k;return h('li',{},h('span',{},d[0]),h('b',{cls:'mono',title:String(d[1]).split('\n')[0]},marked((v=>S.files.find(f=>v.endsWith('/'+f))||v)(String(d[1]).split('\n')[0]).slice(0,300))),h('span',{cls:d[2]==='failed'?'bad':''},d[2]||''),shown9(d[3])&&h('button',{cls:'lnk','aria-expanded':String(o),on:()=>{if(open)o?SHUT.add(key):SHUT.delete(key);else U.out=o?null:k;draw()}},o?'Hide what it printed':'What it printed'),o&&shown9(d[3])&&h('pre',{cls:'mono'},marked(d[3])))}));
 const hasSaid=S.turns.some((t,i)=>vis(t,i)&&wd(i)&&mode(t,i)!=='strip'&&(mode(t,i)==='open'||t.st==='works'||String(t.said||'').trim())),hasRan=S.turns.some((t,i)=>vis(t,i)&&(mode(t,i)==='open'||full9(t,i)?wd(i)&&runs(t).length>0||full9(t,i)&&!!t.ran:mode(t,i)!=='strip'&&t.ran&&!(S.req&&t.id===S.req.turn)));
 for(let r=3;r<=SAID+1;r++)if(r<=F0+R.full.length&&r>=F0&&r!==SAID&&r!==SAID+1||r===SAID&&hasSaid||r===SAID+1&&hasRan)at(h('div',{cls:'row'}),tiny?'1/-1':`1/${n+2}`,r);
 /* a file: its name, and of its folder the last two parts, which tell it from its neighbours; the whole in its title */
 const nm=f=>{const p=S.files[f],i=p.lastIndexOf('/')+1,sg=p.slice(0,i).split('/').filter(Boolean);return[sg.length>2?'\u2026/'+sg.slice(-2).join('/')+'/':p.slice(0,i),h('b',{},p.slice(i))]};
 /* a session that is not live and changed no file says so in the files' row, so the page does not stop at the strands */
 if(nof){if(!small)put(h('div',{cls:'cell g'},'Files'),1,F0);const nw=S.turns.length>1?'No file changed in these turns.':'No file changed in this turn.';if(small)at(h('div',{cls:'sg nof9'},nw),'1/-1',F0);else at(h('div',{cls:'c'},h('div',{cls:'cell'},h('p',{cls:'said'},nw))),`2/${n+2}`,F0)}
 /* no turn yet: where the first prompt will stand, what comes next */if(!S.turns.length)put(h('div',{cls:'cell open none9'},h('p',{cls:'said'},S.live&&me()?`No turns yet. What you write in the box goes to ${S.ag}.`:S.live?`No turns yet. ${S.driver===ME?'What you write in the box goes to '+S.ag:who(S.driver)+' writes to '+S.ag+' first'}.`:'No turns yet.')),tiny?'1/-1':'2/-2',1);
 if(!small){for(const f of order){const e=put(R.lastOf[f]?h('button',{cls:'cell g'+(R.thin.includes(f)?' thin':''),'aria-label':`${S.files[f]}, last changed in turn ${R.lastOf[f]}. Open it`,title:S.files[f],on:()=>go('turn',R.lastOf[f],f)},R.thin.includes(f)?[h('span',{},nm(f)[0]),nm(f)[1]]:nm(f)):h('div',{cls:'cell g',title:S.files[f]},nm(f)),1,row[f]);e.dataset.f=f}
  if(more)put(h('button',{cls:'cell g thin more',id:'more',on:()=>{U.all=!U.all;draw()}},U.all?'Fewer files':`${R.rest.length} more files`),1,SAID-1);if(hasSaid)put(h('div',{cls:'cell g'},`What ${S.ag} said`),1,SAID);if(hasRan)put(h('div',{cls:'cell g'},'What was run'),1,SAID+1)}
 else order.forEach(f=>at(h('div',{cls:'sg',title:S.files[f]},nm(f)[0],nm(f)[1].textContent),`1/${n+2}`,row[f]));if(more&&small)at(h('button',{cls:'sg sgm',on:()=>{U.all=!U.all;draw()}},U.all?'Fewer files':`${R.rest.length} more files`),'1/-1',SAID-1);
 /* narrower than the names' column: each row's name over it, as the files have theirs, so nothing stands without its word */
 if(small){if(hasSaid)at(h('div',{cls:'sg'},`What ${S.ag} said`),`1/${n+2}`,SAID);if(hasRan)at(h('div',{cls:'sg'},'What was run'),`1/${n+2}`,SAID+1)}
 /* messages to and from this session, under the turn they came during */
 const inbox=new Map;for(const q of msgs().filter(q=>q.st!=='held'&&(q.fs===S.sid||q.ts===S.sid))){const i=S.turns.findLastIndex(t=>t.ms<=q.at),t=S.turns[i];if(t&&vis(t,i))inbox.set(t.id,[...inbox.get(t.id)||[],q])}
 if(inbox.size){at(h('div',{cls:'row'}),tiny?'1/-1':`1/${n+2}`,SAID+2);if(!small)put(h('div',{cls:'cell g'},'Messages'),1,SAID+2);else at(h('div',{cls:'sg'},'Messages'),`1/${n+2}`,SAID+2)}
 S.turns.forEach((t,i)=>{const m=mode(t,i),c=i+2,ib=inbox.get(t.id);
  /* a column narrower than a message's words holds its mark (never letters cut); a phone's width gives the messages one row of their own, after the loop */
  if(ib&&!tiny&&!(FN0&&i<FN0)){const cell=h('div',{cls:'cell inb '+m},w[i+1]<90&&m!=='open'?h('span',{cls:'mt'}):ib.map(q=>{const inn=q.ts===S.sid,o=inn?q.from:q.to;const im=h('div',{cls:'im'},h('small',{},`${inn?'From':'To'} ${agentOfAddr(o)}`),h('p',{},marked(q.text)),(m==='open'||q.st==='away')&&h('small',{cls:q.st==='away'?'wait9':''},stateOf(q)));im.style.setProperty('--by',col(q.fromHost));return im}));if(w[i+1]<90&&m!=='open')cell.firstChild.style.setProperty('--by',col(ib[0].fromHost));put(cell,c,SAID+2,t.id)}
  const ask=h('button',{cls:'ask '+m+(t.before?' was9':''),tabindex:w[i+1]<34?-1:0,'data-id':t.id,'aria-label':`Turn ${t.id}, ${t.by}: ${t.text}`,on:()=>go(lv!=='session'&&t.id===U.sel?'session':'turn',t.id)},h('small',{},m.startsWith('strip')?(NUMS.has(t.id)?String(t.id):''):[h('em',{},t.by),` ${t.at}${t.via&&m==='open'?`, sent by ${S.host}`:''}${t.self?', started by '+S.ag:''}${t.src==='terminal'?', typed in '+S.ag:''}`]),h('b',{},t.text?inl(t.text):t.self?`${S.ag} went on by itself`:'(no prompt kept)'),t.sub&&!m.startsWith('strip')?h('span',{cls:'sub9'},t.sub):null);ask.style.setProperty('--who',col(t.by));if(!(FN0&&i<FN0)){const cw=put(ask,tiny&&i===n-1&&(m==='now'||m==='open')?`${c}/${n+3}`:c,1,t.id);if(TA&&i===n-1&&n>1)cw.prepend(tinyFold());else if(tiny&&lv==='session'&&i===n-1&&n>1)cw.prepend(U.unfold?tinyFold():h('button',{cls:'lnk ea9',on:e=>{e.stopPropagation();U.unfold=true;draw()}},n===2?'One earlier turn':`${['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine'][n-1]||n-1} earlier turns`));if(TA&&i===n-1&&S.eState==='getting')cw.prepend(tinyRoom())}/* a phone's width, Turn and File: only the open turn's cells, across the whole width */if(tiny&&lv!=='session'&&m!=='open')return;const cS=tiny&&m==='open'?`2/${n+3}`:c,cW=tiny&&i===n-1&&m==='now'?`${c}/${n+3}`:c;/* a phone's width, the session: the newest turn's words take the width its prompt has */
  if(R.rest.length){const k=R.rest.filter(f=>t.n[f]);if(k.length)put(h('div',{cls:'cell thin more-t '+m},tick(t.by,k.reduce((a,f)=>a+size(t,f),0),w[i+1])),c,SAID-1,t.id)}
  S.files.forEach((f,fi)=>{if(!t.n[fi]||!row[fi])return;if(R.thin.includes(fi)){put(h('button',{cls:'cell thin '+m,tabindex:-1,'aria-label':`${f} in turn ${t.id}`,on:()=>go('turn',t.id,fi)},tick(t.by,size(t,fi),w[i+1])),c,row[fi],t.id).dataset.f=fi;return}const full=m==='open'&&(lv==='turn'||fi===U.file);
   if(full||(lv==='session'&&w[i+1]>=100&&S.isHost&&t.hid))t.d[fi]=linesOf(t,fi,false)?.lines||t.d[fi];if(lv==='session'&&w[i+1]>=100&&S.isHost&&t.hid&&t.lines==='counted')fetchLines(t,fi,false);
   const cnt=t.n[fi];put(h('div',{cls:'cell '+(full?'open':m==='open'?'':m)},full?[h('div',{cls:'fname mono'},h('b',{},base(f)),h('span',{},cnt.bin?'binary':cnt.a||cnt.r?`${cnt.a} added, ${cnt.r} removed`:'changed, no lines counted'),lv==='turn'&&S.isHost&&h('button',{cls:'whole9',on:()=>go('file',t.id,fi)},'Whole file')),lines(t,fi,lv==='file')]:h('button',{cls:'shape',tabindex:w[i+1]<34?-1:0,'aria-label':`${f} in turn ${t.id}`,on:()=>go('turn',t.id,fi)},shape(t,fi,w[i+1]))),full?cS:c,row[fi],t.id).dataset.f=fi});
  if(m==='open'&&!Object.keys(t.n).length&&S.files.length)put(h('div',{cls:'cell open'},h('p',{cls:'said'},S.isHost&&noLines(t)?noLines(t):t.st==='works'?`${S.ag} is still on this turn: what it changes shows when it ends.`:'This turn changed none of these files.')),c,F0,t.id);
  if(FN0&&i<FN0)return;const one=m==='open'||!t.said?t.said:first1(t.said);
  if(w[i+1]<34){if(t.ran&&!tiny)put(h('div',{cls:'cell '+m},(()=>{const d=h('span',{cls:'did'+(ok(t)?'':' not')});d.style.width=Math.max(2,Math.min(5,w[i+1]-1.8))+'px';return d})()),c,SAID+1,t.id);return}
  if(m==='open'){const ps=String(t.said||'').split(/\n\s*\n/).filter(x=>x.trim());put(h('div',{cls:'cell open'},h('div',{cls:'said full'},ps.length?md(ps.slice(0,U.whole?999:2).join('\n\n')):h('p',{},t.st==='works'?doingOf(t):'Nothing kept of what it said.'),ps.length>2&&h('button',{on:()=>{U.whole=!U.whole;draw()}},U.whole?'Show less':'Read the rest'))),cS,SAID,t.id);
   if(runs(t).length)put(h('div',{cls:'cell open'},ranList(t)),cS,SAID+1,t.id);return}
  /* a session that is not live: its newest turn in full under the rows, its reply and what each command printed, as Turn has them */
  if(full9(t,i)){const ps=String(t.said||'').split(/\n\s*\n/).filter(x=>x.trim());if(ps.length||t.st==='works')put(h('div',{cls:'cell open'},h('div',{cls:'said full'},ps.length?md(ps.slice(0,U.whole?999:2).join('\n\n')):h('p',{},doingOf(t)),ps.length>2&&h('button',{on:()=>{U.whole=!U.whole;draw()}},U.whole?'Show less':'Read the rest'))),cW,SAID,t.id);
   if(runs(t).length&&!/^(Not|Stopped)/.test(t.ran?.[1]||'')){put(h('div',{cls:'cell open'},ranList(t,1)),cW,SAID+1,t.id);return}}
  else put(h('div',{cls:'cell '+m},h('p',{cls:'said'},t.st==='works'?doingOf(t):one?inl(one):'')),cW,SAID,t.id);
  if(t.ran&&!(S.req&&t.id===S.req.turn))put(h('div',{cls:'cell '+m},h('div',{cls:'ran'},h('b',{cls:ok(t)?'':'bad',title:String(t.ran[0])},/^(Not|Stopped)/.test(t.ran[1])?t.ran[1]:t.ran[1]==='Did'?t.ran[0]:(c=>[wb(c.c),t.ran[1]==='Ran'||c.masked&&ok(t)?' ran':ok(t)?' worked':' failed'])(shortCmd(t.ran[0]))),t.ran[2]&&h('span',{},t.ran[2]))),cW,SAID+1,t.id)});
 if(tiny&&inbox.size){const all=S.turns.filter(t=>inbox.has(t.id)).flatMap(t=>inbox.get(t.id));const cell=h('div',{cls:'cell inb wide9'},all.slice(-4).map(q=>{const inn=q.ts===S.sid,o=inn?q.from:q.to;const im=h('div',{cls:'im'},h('small',{},`${inn?'From':'To'} ${agentOfAddr(o)}, ${hm(q.at)}`),h('p',{},marked(q.text)));im.style.setProperty('--by',col(q.fromHost));return im}));at(cell,'1/-1',SAID+2)}
 if(folded())for(const f of order){const k=S.turns.map((t,i)=>t.n[f]?i:-1).filter(i=>i>=0);for(let q=1;q<k.length;){let e=q;const u=k[q-1];while(e<k.length-1&&w[k[e]+1]<34)e++;const v=k[e],L=w[u+1]<34?w[u+1]/2:w[u+1]+4,R0=w[v+1]<34?w[v+1]/2:w[v+1]+8;const l=at(h('div',{cls:'life'+(R.thin.includes(f)?'':' full'),'aria-hidden':'true'}),`${u+2}/${v+3}`,row[f]);l.style.marginLeft=L+'px';l.style.marginRight=R0+'px';q=e+1}}
 if(CUR&&lv==='session'&&!tiny)for(const k of kids)if(+k.dataset.t===last().id&&k.classList.contains('c'))k.style.maxWidth=Math.max(CUR,k.dataset.t&&k.querySelector('.did-l,.said.full')?CUR+70:CUR)+'px';
 lensAt=longPast(w);if(lensAt)at(h('div',{id:'lens','aria-live':'polite'}),`${lensAt.i+2}/${lensAt.j+3}`,1);
 /* a guest who came late (prototype arrive): the earlier turns folded in one column, a rule over what came before the join, the join itself down the map */
 const FN=foldN(),WP=waitPast(),J0=S.joined[ME],g0=$('#scroll').clientWidth<900?16:172;
 if(FN){const ws=['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine'],fd=h('div',{cls:'fold9'},h('small',{},`${S.turns[0].at} to ${S.turns[FN-1].at}`),h('b',{},`${ws[FN]||FN} earlier turns`),h('ul',{},S.turns.slice(0,FN).map(t=>{const li=h('li',{},h('em',{},t.by),` ${t.at} `,h('span',{},t.text?String(t.text).split(/\s+/).slice(0,4).join(' ')+'\u2026':'(no prompt kept)'));li.style.setProperty('--who',col(t.by));return li})),h('button',{cls:'lnk',id:'unfold',on:()=>{U.unfold=true;draw()}},'Unfold them'));at(fd,`2/${FN+2}`,1)}
 if(WP){const room=h('div',{cls:'room9'});room.style.paddingLeft=g0+'px';room.style.width=w[0]-24+'px';
  /* while the earlier turns come: one place for each that the session's strand says came before the join, in the colour of who asked it */
  if(S.eState==='getting'){const dr=S.s?.strand?.drivers||[],drv=at=>{let d=S.host;for(const[a,g]of dr)if(a<=at)d=g||S.host;return d},pre=(S.s?.strand?.turns||[]).filter(x=>x.at<J0&&!S.turns.some(t=>Math.abs(t.ms-x.at)<2000)),k=pre.length||Math.max(1,Math.floor((w[0]-g0-40)/138)),pitch=Math.max(18,Math.min(138,(w[0]-g0-24)/k));
   room.append(...Array.from({length:k},(_,i)=>{const x=pre[i],e=h('div',{cls:'ph9'+(pitch<70?' sm9':'')},h('i'),pitch>=70&&h('span'),pitch>=70&&h('span'));e.style.width=pitch+'px';if(x)e.style.setProperty('--who',col(x.suggested_by||x.by||drv(x.at)));return e}))}
  else room.append(h('p',{cls:'big9'},['from-now','off'].includes(S.eState)?`${S.host} shares this session from now on, so the turns before you came stay on ${S.host}\u2019s computer.`:S.earlier||''),['from-now','off'].includes(S.eState)&&h('p',{cls:'m9'},`That is ${S.host}\u2019s choice when going live. When ${S.host}\u2019s Huddle keeps no turns, it reads the same.`));
  at(room,1,1)}
 /* the guest who has just come (prototype arrive): joined after the last turn began, so all that is here came before them; once a turn
    starts with them in it, it is their session like anyone's (the session's own form, with the names at the strands' ends) */
 const arriving=!me()&&S.live&&J0!=null&&U.level==='session'&&(['getting','from-now','off','none','old'].includes(S.eState)||S.turns[0]&&S.turns[0].ms<J0&&S.turns.at(-1).ms<=J0+2000),late=arriving;M.classList.toggle('arr',!!late&&!['from-now','off','none','old'].includes(S.eState));M.classList.toggle('late9',!!late);
 if(late){const jm=h('div',{id:'join9','aria-hidden':'true'},!TA&&!['from-now','off','none','old'].includes(S.eState)&&h('span',{cls:'before9'+(U.unfold?' rt':'')},h('span',{},S.eState==='getting'?`Before you joined: getting it from ${S.host}\u2019s computer`:`Before you joined, from ${S.host}\u2019s computer`)));jm.style.setProperty('--g',(WP?g0:w[0])+'px');jm.style.setProperty('--who',col(ME));/* a phone: the earlier turns stacked over the newest say what came before; the hair runs through the drawing and the files only */at(jm,TA?'1/-1':`1/${n+2}`,TA?`2/${SAID}`:`1/${SAID}`)}
 const pk=U.pick&&U.pick.split(':');
 /* a page that does not act for its person (another page or terminal does) watches: it says so and offers to act, rather than a box whose every send asks for a window */
 const canWrite=S.live&&!HOLD()&&S.st!=='codex'&&S.st!=='view';
 const ta=h('textarea',{id:'msg',maxlength:20000,placeholder:drive||me()?`What should ${S.ag} do?`:`What should ${S.ag} do next?`,'aria-label':drive||me()?`What should ${S.ag} do?`:`Suggest something to ${S.host}`});ta.value=S.draft;
 ta.onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();send()}if(e.key!=='Escape')e.stopPropagation();else ta.blur()};const fit=()=>{ta.style.height='0';ta.style.height=ta.scrollHeight+'px';$('#send')?.classList.toggle('idle',!ta.value.trim())};ta.oninput=()=>{DRAFT.set(S.sid,ta.value);$('#no-send')?.remove();const y=ta.offsetHeight;fit();if(ta.offsetHeight!==y){rows=null;braid(performance.now())}};
 const sendWord=drive?`Send to ${S.ag}`:me()?'Take back and send':`Suggest to ${S.host}`;
 const next=h('div',{cls:'nowc',id:'next'},h('label',{for:'msg'},pk?`About line ${pk[1]} of ${base(S.files[pk[0]])}`:drive||me()?'You, next':'Your suggestion'),ta,h('div',{cls:'act'},pk?h('button',{on:()=>{U.pick=null;draw()}},'Not about a line'):h('span',{cls:'key'+(drive||me()?'':' kw9'),title:(/Mac/.test(navigator.platform)?'Cmd':'Ctrl')+' Enter sends'},drive||me()?(/Mac/.test(navigator.platform)?'Cmd':'Ctrl')+' Enter':`${S.host} can send it to ${S.ag}.`),null,h('button',{cls:'k'+(S.draft.trim()?'':' idle'),id:'send',on:send},sendWord)));next.style.setProperty('--mine',col(ME));at(next,tiny?'1/-1':n+2,TA?SAID+3:tiny?(S.x9?3:4):1);
 /* this page asked Huddle's window to let it act (another page or terminal did until now): the code, where the person pressed */
 {const c0=CODES.get(S.sid);if(canWrite&&c0&&!c0.pass&&!c0.answer)next.append(h('div',{cls:'cw9b',role:'status'},h('strong',{cls:'mono'},c0.code),h('p',{},`Type this code into the window Huddle opened. ${c0.sent!=null?`Then what you wrote goes to ${S.ag}.`:'Then this page can send and allow.'}`)))}
 const ends=h('div',{cls:'nowc',id:'ends'});at(ends,n+2,2);
 const cd=CODES.get(S.sid);
 for(const p of S.people){const d=p===S.driver;let b=null;if(me()&&d&&p!==S.host)b=h('button',{cls:'k o s',id:'take',on:take},'Take back');
  /* the guest who drives hands the wheel back from the same place (prototype: Give back on their row) */
  if(!me()&&d&&p===ME&&p!==S.host)b=h('button',{cls:'k o s',id:'give',on:giveBack},'Give back');
  if(me()&&S.driver===S.host&&p!==S.host&&S.info?.people?.some(q=>q.name===p&&q.connected!==false)&&!S.info?.no_pass)b=cd?.pass===p?h('span',{cls:'cw9'},`Type ${cd.code} into the window Huddle opened`):h('button',{cls:'k o s',id:'let',on:()=>act({act:'pass',person:p},()=>{})},'Let drive');
  else if(me()&&S.driver===S.host&&p!==S.host&&S.info?.no_pass)b=h('span',{cls:'cw9'},`Cannot drive: ${S.info.no_pass}`);
  /* a guest who drives stops Claude with Stop Claude beside the turn, while it works: no second button that does the same */
  if(HOLD()||!S.live)b=null;const pi=S.info?.people?.find(q=>q.name===p),off=pi&&pi.connected===false,x9=S.x9?.end(p);const e=x9?h('div',{cls:'end'+(x9.d?' d':'')+(x9.off?' gone':''),'data-p':p},h('b',{},p===ME?'You':p),h('span',{},x9.phrase||''),x9.act||null):h('div',{cls:'end'+(d&&S.live?' d':'')+(!S.live||S.here&&!S.here.has(p)?' gone':''),'data-p':p},h('b',{},p===ME?'You':p),h('span',{},!S.live?'':off?'not connected':S.here&&!S.here.has(p)?'left':d?(p===ME?'drive':'drives'):p===S.host&&!me()?'hosts':''),b);ends.append(e)}
 if(!canWrite)nextFor(next);
 const todo=h('div',{id:'todo'},!!S.extra?.length&&canWrite===false&&h('div',{cls:'extra'},S.extra));
 if(ENDING===S.sid&&me()&&S.live)todo.append(h('section',{cls:'end9','aria-label':'End the session'},h('p',{},h('b',{},'End the live session?'),` ${S.ag} stops. Guests can read it until they close their page.`),h('div',{cls:'btns'},h('button',{cls:'k s',id:'endyes',on:()=>{ENDING=null;act({act:'end'})}},'End it'),h('button',{cls:'k o s',id:'endno',on:()=>{ENDING=null;draw()}},'Keep it'))));
 if(busy()&&S.live&&!S.req&&!arriving){const t=last();t.since??=t.ms;todo.append(h('section',{cls:'working'},h('p',{},h('b',{},`${S.ag} is working`),h('span',{cls:'wt'},'0:00')),(me()||S.driver===ME)&&h('button',{cls:'k o s',id:'stopc',on:halt},`Stop ${S.ag}`)))}
 if(S.still&&!S.over&&canWrite!==false)todo.append(h('div',{cls:'wq'},h('p',{},marked(S.still))));
 if(S.info?.self_stopped&&me())todo.append(h('p',{cls:'notice9'},`${S.ag} began a turn by itself after a guest drove. Huddle stopped it. Your next prompt goes on.`));
 /* down to the grid's last, flexible row: a tall column of things to do never stretches a row of the drawing */at(todo,tiny?'1/-1':n+2,TA?SAID+4:tiny?(S.x9?4:3):'3 / -1');
 /* stopping it while it asks: one underlined word beside the send button, so what was suggested stands right under the box, as in the prototype */
 if(S.req)todo.append(request());
 /* only while the guest has just come: later the names at the strands say who is in it */if(arriving){const j=S.joined[ME],f=S.turns[0],es=S.eState;/* came late: when you joined and what is here leads the column, over your suggestion (prototype arrive) */(x=>tiny&&!TA?todo.prepend(x):next.prepend(x))(h('div',{cls:'arr9 top9'},h('p',{cls:'j9'},`You joined at ${hm(j)}.`),h('p',{},es==='getting'?`Getting the turns before that from ${S.host}\u2019s computer.`:['from-now','off','none','old'].includes(es)?'For you this session starts now.':f&&f.ms<j?`Everything from ${f.at} is here, from ${S.host}\u2019s computer: each question, the last answer, the tools and the files changed.`:'')));
  /* while it works: one grey line over who is in it, not a block of its own at the height of the files */const wk=busy()&&S.live&&!S.req?h('p',{cls:'arr9 wk9'},`${S.ag} is working `,h('span',{cls:'wt'},'')):null;if(wk){const t=last();t.since??=t.ms}
  /* who is in it, since when (prototype arrive) */const st0=p=>{const at=S.joined[p];return at!=null?`since ${hm(at)}`:''};(tiny?todo:ends).append(...[wk,h('div',{cls:'inses'},[...S.people].sort((a,b)=>(b===S.host)-(a===S.host)||(S.joined[a]??0)-(S.joined[b]??0)).map(p=>{const d=p===S.driver,w0=p===S.host?(d?'hosts and drives':'hosts'):p===ME?[st0(p),d?'drive':'can suggest'].filter(Boolean).join(', '):[st0(p),d?'drives':''].filter(Boolean).join(', ');return h('p',{},h('b',{},p===ME?'You':p),' ',h('span',{},w0))}))].filter(Boolean))}
 todo.append(...S.notes.map(note));
 if(S.earlier&&!['getting','from-now','off','none','old'].includes(S.eState))todo.append(h('p',{cls:'notice9'},S.earlier));
 if(S.L&&S.L.not_kept)todo.append(h('p',{cls:'notice9'},`${S.L.not_kept} earlier events were not kept.`));
 const br=$('#braid')||sv('svg',{id:'braid'});document.querySelectorAll('.ghost').forEach(e=>e.remove());/* what can be done now comes first for the keyboard and a screen reader: the box, what waits, who is in; then the turns */M.replaceChildren(...(S.req?[todo,next]:[next,todo]),ends,...kids.filter(k=>k!==next&&k!==todo&&k!==ends),br);
 if(keep&&canWrite){ta.focus({preventScroll:true});ta.setSelectionRange(9e9,9e9)}tick1();heads();
 M.style.gridTemplateRows='';M.style.gridTemplateColumns=w.map(x=>x+'px').join(' ');{const wide=wideOpen()&&w.reduce((a,b)=>a+b,0)>$('#scroll').clientWidth+2;M.classList.toggle('wide9',wide);if(wide)for(const[c,k]of[[String(n+2),'cover9'],['1','cover9 l9']]){const cv=h('div',{cls:k,'aria-hidden':'true'});cv.style.gridColumn=c;cv.style.gridRow='1/-1';M.append(cv)}if(wide&&U.unfold!=='seen'){U.unfold='seen';const end=()=>{const sc=$('#scroll');sc.scrollLeft=sc.scrollWidth};requestAnimationFrame(end);setTimeout(end,720)}}if(canWrite)fit();const r1=getComputedStyle(M).gridTemplateRows.split(' ').map(parseFloat);
 if(before)morph(before,rectsOf());
 const newQ=entering?[]:[...document.querySelectorAll('[data-q]')].filter(e=>!first&&!oldQ.has(e.dataset.q));
 if(!first&&!resize&&!entering)document.querySelectorAll('#map .ask').forEach(e=>{const b=$('b',e),id=e.dataset.id;if(getComputedStyle(b).display==='none')return;const now=box(b),was=type.get(id),s=parseFloat(getComputedStyle(b).fontSize);
  if(+id===S.turns.length&&flyFrom&&!was){play(b,[{transformOrigin:'0 0',transform:`translate(${flyFrom.left-now.left}px,${flyFrom.top-now.top}px) scale(${(fly==='msg'?23:15)/s})`,opacity:.2},{transformOrigin:'0 0',transform:'none'}],{duration:620});b.closest('.c').style.overflow='visible'}
  else if(was&&Math.abs(was.s-s)>1)play(b,[{transformOrigin:'0 100%',transform:`scale(${was.s/s})`,opacity:.25},{transformOrigin:'0 100%',transform:'none',opacity:1}],{duration:560});else if(!was)play(b,[{opacity:0},{opacity:1}],{duration:400,delay:160})});
 const c0=cols&&cols.length===w.length?cols:cols?[...cols.slice(0,-1),...Array(Math.max(0,w.length-cols.length)).fill(0),cols.at(-1)].slice(0,w.length):null;
 if(c0&&!resize&&!still.matches&&(c0.some((x,i)=>Math.abs(x-w[i])>.5)||rows?.length===r1.length&&r1.some((x,i)=>Math.abs(x-rows[i])>.5))){pin();lay={c0,c1:w,r0:r1.map((x,i)=>rows?.length===r1.length?rows[i]:x),r1,t:performance.now(),ms:620};M.style.gridTemplateColumns=c0.map(x=>x+'px').join(' ');M.style.gridTemplateRows=lay.r0.map((x,i)=>i===r1.length-1?'1fr':x+'px').join(' ')}
 else{lay=null;cols=w;rows=r1}
 const others=byJoin(S.driver),ms=first||resize?0:900;S.people.forEach(p=>{to('y'+S.sid+p,slot(S.driver,p),ms,spring);to('w'+S.sid+p,p===S.driver?1:0,ms,spring)});
 newQ.forEach(e=>play(e,[{transform:'translateX(-26px)',opacity:0},{transform:'none',opacity:1}],{duration:520,delay:180}));
 const has=!!S.req,st=$('#stop'),rk=S.req?S.req.id+(S.req.hash||''):null;if(first){A.v.cut=0;A.v.bar=0}
 if(has&&lastReq!==rk){const d=still.matches?0:first?700:entering?560:0;to('cut',1,520,spring,d);to('bar',1,260,out,d+140);if(st)play(st,[{clipPath:'inset(0 0 100% 0 round 18px)'},{clipPath:'inset(0 0 0% 0 round 0 18px 18px 18px)'}],{duration:460,delay:d+330})}
 if(has&&S.req.kind==='long'&&$('#yes')){const c=$('.cmd.long'),F=firstSeen(S.req);if(!F.end&&c&&c.scrollHeight>c.clientHeight+6){$('#yes').disabled=true;$('#yes').textContent='Scroll to the end to allow'}else F.end=true}
 if(!has&&lastReq){to('bar',0,200,out,250);to('cut',0,620,out,380);if(oldStop&&!still.matches){const mb=box(M);oldStop.classList.add('leave');oldStop.style.left=oldStopBox.left-mb.left+'px';oldStop.style.top=oldStopBox.top-mb.top+'px';oldStop.style.width=oldStopBox.width+'px';M.append(oldStop);oldStop.id='gone';const g=play(oldStop,[{clipPath:'inset(0 0 0% 0)'},{clipPath:'inset(0 0 100% 0)'}],{duration:260,easing:'cubic-bezier(.6,0,.9,.4)',fill:'forwards'});if(g)g.onfinish=()=>oldStop.remove();else oldStop.remove()}}
 lastReq=rk;
 if(first){opened=true;A.v.in=0;to('in',1,700,u=>u<.5?2*u*u:1-(2-2*u)**2/2);if(!still.matches){const span=w.reduce((a,b)=>a+b);document.querySelectorAll('#map .c[data-t]').forEach(c=>{const i=+c.dataset.t,x=w.slice(0,i).reduce((a,b)=>a+b,0),u=x/span,d=700*(u<.5?Math.sqrt(u/2):1-Math.sqrt((1-u)/2));if(c.firstChild?.classList.contains('ask'))play(c.firstChild,[{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'none'}],{duration:560,delay:d});else if(c.firstChild)play(c.firstChild,[{clipPath:'inset(0 100% 0 0)'},{clipPath:'inset(0 0% 0 0)'}],{duration:620,delay:d+120})});play($('#next'),[{opacity:0},{opacity:1}],{duration:400,delay:560});play(ends,[{opacity:0},{opacity:1}],{duration:360,delay:600})}}
 shown=key;fly=null;lens();braid(performance.now());kick();if(entering&&from){const B=$('#braid'),b=box(B),e=play(B,[{transformOrigin:'0 0',transform:`translate(${from.left-b.left}px,${from.top-b.top}px) scale(${from.width/Math.max(1,b.width)},${from.height/Math.max(1,b.height)})`},{transformOrigin:'0 0',transform:'none'}],{duration:640});[...M.children].forEach(c=>c!==B&&c.id!=='ends'&&play(c,[{opacity:0},{opacity:1}],{duration:420,delay:260}))}from=null}

const ruler=document.createElement('canvas').getContext('2d'),wideOf={};const mark9=(k,q,on)=>k==='r'?sv('circle',{cx:q,cy:mid9,r:4,style:`fill:none;stroke:${on}`,'stroke-width':2.2}):k==='e'?sv('rect',{x:q-4,y:mid9-2.2,width:12,height:4.4,rx:1,style:`fill:${on}`}):sv('rect',{x:q-4.5,y:mid9-4.5,width:9,height:9,rx:1,style:`fill:${on}`});let mid9=0;
const wide=t=>{if(!wideOf[t]){ruler.font='600 13px Host';wideOf[t]=ruler.measureText(t).width}return wideOf[t]},wide12=t=>{const k='12|'+t;if(!wideOf[k]){ruler.font='600 12px Host';wideOf[k]=ruler.measureText(t).width}return wideOf[k]};
/* the strands: the driver runs thick through the middle, everyone else runs beside */
function braid(time){if(U.level==='project'||!S)return;const B=$('#braid'),ends=$('#ends');if(!B||!ends||!S.turns.length){if(B)B.replaceChildren();/* no turn yet: the names stand where the strands will start, in the column's line */if(ends)ends.querySelectorAll('.end').forEach((l,i)=>{l.style.top=Math.max(60,ends.getBoundingClientRect().height)*.5+(i-(S.people.length-1)/2)*46+'px';l.style.paddingLeft='22px'});/* and each strand is already there, from where the session began to now: the driver's thick, the others' a thread */if(B&&ends&&S.live){const br=B.getBoundingClientRect(),er=ends.getBoundingClientRect(),hh=Math.max(60,er.height),x0=TINY()?0:($('#map .none9')?.getBoundingClientRect().left??br.left+172)-br.left,x1=(er.left>br.left+100?er.left:br.right)-br.left-14;B.removeAttribute('viewBox');B.setAttribute('width',Math.round(br.width));B.setAttribute('height',hh);[...ends.querySelectorAll('.end')].forEach(l=>{const p=l.dataset.p;if(!p)return;const b=l.querySelector('b')?.getBoundingClientRect()||l.getBoundingClientRect(),y=b.top+b.height/2-er.top,sw=p===S.driver?22:4;B.append(sv('path',{d:`M${x0+sw/2} ${y}H${x1-sw/2}`,style:`stroke:${col(p)};fill:none`,'stroke-width':sw,'stroke-linecap':'round'}))})}return}const px=cols&&cols.length===S.turns.length+2?cols:widths();let x=px[0];const C=S.turns.map((t,i)=>{const a=x;x+=px[i+1];return[a,x]}),nx=x,W=x+px.at(-1);
 const e=ends.getBoundingClientRect(),H=Math.max(60,e.height),mid=H*.5,off=H*.33;mid9=mid;B.removeAttribute('viewBox');B.setAttribute('width',W);B.setAttribute('height',H);const Q=document.createDocumentFragment();const P=S.people;
 /* past turns narrower than a word lie in a thin rope: many of them, or few on a phone's width */
 const many=S.turns.length>14,DW=TINY()?14:22,IW=TINY()?4:5;
 /* who drove each stretch: each turn's own driver, and where the wheel changed hands while a turn's column stands (S.drives,
    [time, person], from follow.js: lent and taken back between two prompts), a crossing out and one back inside that column */
 const segs=[],seg1=(d,a,b,l)=>{const g=segs.at(-1);if(g&&g.d===d){g.b=b;g.l=l}else segs.push({d,a,b,l})};
 S.turns.forEach((t,i)=>{const[a,b]=C[i];let d=t.drv,x=a;if(S.drives&&b-a>=100){const t0=t.ms,t1=S.turns[i+1]?.ms??Date.now();let lo=a+Math.max(40,(b-a)*.3);
  for(const[ms,p]of S.drives.filter(([ms])=>ms>t0+1000&&ms<t1)){if(p===d)continue;/* late in the column, it still keeps room for its crossing and a run before the column ends */const xx=Math.min(b-40,Math.max(lo,a+(b-a)*Math.min(.85,(ms-t0)/Math.max(1,t1-t0))));if(xx<lo)break;seg1(d,x,xx,i);d=p;x=xx;lo=xx+60}}
  seg1(d,x,b,i)});
 const seq=segs.map(x=>x.d),n=seq.length,lane=(d,p)=>mid+slot(d,p)*off,runs=[...C.map(([a,b])=>[a,b-a<34&&many?.5:1]),[nx,1]].reduce((o,[a,k])=>{if(o.at(-1)?.[1]!==k){if(k===1&&o.length>1&&a-o.at(-1)[0]<90)o.pop();else o.push([a,k])}return o},[]);
 const ss=u=>u<=0?0:u>=1?1:u*u*u*(u*(6*u-15)+10);
 /* the thin rope opens to the names' pitch in the same stretch as the last crossing before it, if the wheel changed hands just before:
    one bend, never a crossing and then a second rise to the name */
 const sc=x=>{let v=runs[0][1];for(let i=1;i<runs.length;i++){const[a,k]=runs[i],p=runs[i-1][1],b=k>p?segs.findLastIndex((g,j)=>j&&g.a<=a+1&&a-g.a<90):-1,R=b>0?Math.max(22,J(b)):22,c=b>0?edges[b]:a===nx?a-R:k>p?a+R:a-R;if(x>c-R)v=p+(k-p)*ss((x-c+R)/2/R)}return v};
 const Y=(i,p)=>i<n?lane(seq[i],p):mid+val('y'+S.sid+p)*off,Wd=(i,p)=>i<n?(seq[i]===p?DW:IW):IW+(DW-IW)*Math.max(0,val('w'+S.sid+p));
 const dense=i=>segs[i].b-segs[i].a<70||px[segs[i].l+1]<34&&many,cw=i=>segs[i].b-segs[i].a,jw=[0,...seq.map((_,i)=>!dense(i)?Math.min(34,Math.max(29,cw(i)*.25)):many?Math.min(10,cw(i)*.44):cw(i)*.46)],edges=[...segs.map((c,i)=>i?c.a-jw[i]:c.a),nx-6-jw[n]],J=b=>Math.max(1,jw[b]);
 const mix=(x,g)=>{let i=0;while(i<n&&x>=edges[i+1])i++;if(i>0&&x<edges[i]+J(i)){const k=J(i);return g(i-1)+(g(i)-g(i-1))*ss((x-edges[i]+k)/(2*k))}if(i<n&&x>edges[i+1]-J(i+1)){const k=J(i+1);return g(i)+(g(i+1)-g(i))*ss((x-edges[i+1]+k)/(2*k))}return g(i)};
 const joinedAt={},late={};for(const p of P){if(p===S.host){joinedAt[p]=0;continue}const at=S.joined[p];let k=at==null?S.turns.findIndex(t=>t.by===p||t.drv===p):S.turns.findIndex(t=>t.ms>=at);if(k<0){k=S.turns.length-1;/* joined after the last turn began: the strand starts at its end, not before what they did not see; during it, as far in as the join came */if(at!=null&&S.turns.at(-1).st!=='works')late[p]=1;else if(at!=null){const t=S.turns.at(-1),f=(at-t.ms)/Math.max(1,Date.now()-t.ms);if(f>.05)late[p]=Math.min(1,f)}}joinedAt[p]=Math.max(0,k)}
 const lab=nx+10,reach=val('in',1)*(lab+20);
 /* (not on a phone's width: there the lean would be a second bend right after the one to the name) */const lean=(p,x)=>{let a=0;if(TINY())return 0;S.turns.forEach((t,i)=>{const[l,r]=C[i],c=l+(r-l)*.5,R=Math.min(74,(r-l)*.44);if(R<30)return;const u=Math.abs(x-c)/R;if(u>=1)return;/* a suggestion sent, or one that waits now: the writer's strand leans towards the turn it is about *//* (not where the strand only begins, nor right before it takes the wheel: its ring or its crossing says it there, one bend) */const k=t.by===p&&t.via&&joinedAt[p]!==i&&S.turns[i+1]?.drv!==p||i===S.turns.length-1&&S.driver!==p&&t.drv!==p&&S.notes.some(n=>n.by===p&&n.st==='open')?1:0;a=Math.max(a,k*ss(1-u))});return a};
 const yy=(p,x)=>{const y=mix(x,i=>Y(i,p));return mid+(y-mid)*sc(x)+(mid-y)*.52*lean(p,x)},ww=(p,x)=>mix(x,i=>Wd(i,p))*(sc(x)*.9+.1);
 const ribbon=(p,a,b,grow,fill)=>{if(!(b>a)||!isFinite(a)||!isFinite(b))return;let u='',d='';const st=Math.max(1.5,(b-a)/520);for(let x=a;;x=Math.min(b,x+st)){const y=yy(p,x),k=ww(p,x)/2+grow;u+=`${u?'L':'M'}${x.toFixed(1)} ${(y-k).toFixed(2)}`;d=`L${x.toFixed(1)} ${(y+k).toFixed(2)}`+d;if(x>=b)break}Q.append(sv('path',{d:u+d+'Z',style:`fill:${fill}`}))};
 const cap=(p,x)=>{const r=ww(p,x)/2;Q.append(sv('circle',{cx:x,cy:yy(p,x),r,style:`fill:${col(p)}`}))};
 const cutX=nx-38,cut=val('cut'),stopBy=seq[n-1],endOf={};
 for(const p of[...P].sort((a,b)=>(a===S.driver)-(b===S.driver))){const jk=joinedAt[p],k0=segs.findIndex(x=>x.d===p),x0=late[p]===1?Math.max(C.at(-1)[0]+8,nx-34):late[p]?C.at(-1)[0]+8+(Math.max(C.at(-1)[0]+8,nx-34)-C.at(-1)[0]-8)*late[p]:jk?Math.min(C[jk][0]+8,k0>0?edges[k0]-J(k0)-3:1e9):px[0]<40?px[0]+ww(p,px[0])/2:px[0]-26,isCut=cut>.001&&p===stopBy;/* a request waits: the driver's band stops a paper gap short of the black bar (prototype: 5 px) */let x1=isCut?lab+(cutX-1-lab)*cut:lab;if(S.x9?!S.x9.runs(p):!S.live&&!(S.over==='lost'&&p===ME)||S.live&&S.here&&!S.here.has(p)&&!isCut)x1=nx-38;if(S.x9?.skip(p))continue;/* one who left: the strand ends with the last turn */if(S.st==='elsewhere')x1=nx-38;const r=ww(p,Math.min(x1,reach))/2;x1=Math.min(x1-(isCut&&cut>.5?0:r),reach);endOf[p]=[x0,x1];if(x1<x0)continue;
  /* every strand starts round, also where the names' column is too narrow to hold them (a phone): at the page's margin */const r0=!jk&&(px[0]>=40||!late[p])?ww(p,x0)/2:0;if(x1>x0+r0)ribbon(p,x0+r0,x1,0,col(p));if(r0)cap(p,x0+r0);if(!(isCut&&cut>.5))cap(p,x1);
  /* past the black bar the driver's strand goes on in dots to the name: the session goes on once it is answered (the prototype's own mark) */
  if(isCut&&cut>.5&&lab>cutX+40)Q.append(sv('path',{d:`M${cutX+32} ${yy(p,lab)}H${lab}`,style:`stroke:${col(p)};fill:none;opacity:${Math.min(1,cut*2-1)}`,'stroke-width':3,'stroke-linecap':'round','stroke-dasharray':'.1 7'}));
  /* a request waits: the driver's strand runs into the black bar of the request and stops there */}
 for(let b=1;b<=n;b++){const was=seq[b-1],is=b<n?seq[b]:S.driver;if(was===is||!endOf[is]||!endOf[was])continue;const k=J(b),a=edges[b]-k*.72,z=Math.min(edges[b]+k*.72,endOf[is][1]);if(z<=a)continue;const g=sc(edges[b]);if(g>.98){const id='sh'+b,G=sv('linearGradient',{id,gradientUnits:'userSpaceOnUse',x1:edges[b]-k*.95,x2:edges[b]+k*.95,y1:0,y2:0});[[0,0],[.5,.42],[1,0]].forEach(([o,v])=>G.append(sv('stop',{offset:o,'stop-color':'#000','stop-opacity':v})));Q.append(G);ribbon(was,edges[b]-k*.95,Math.min(edges[b]+k*.95,endOf[was][1]),0,`url(#${id})`)}ribbon(is,a+1.5,z-1.5,1+g*1.8,'var(--bg)');ribbon(is,a-1.5,Math.min(z+1.5,endOf[is][1]),0,col(is))}
 {const jm=$('#join9');if(jm&&endOf[ME])jm.style.setProperty('--jx',endOf[ME][0]+'px')}
 for(const p of P){const[x0]=endOf[p]||[0];if(S.x9?.skip(p)){const l=ends.querySelector(`[data-p="${CSS.escape(p)}"]`);if(l){l.style.top=Y(n,p)+'px';l.style.paddingLeft='22px'}continue}/* where you joined, while you have just come: a hair in your colour across the strands */if(p===ME&&!me()&&S.joined[p]!=null&&(joinedAt[p]||late[p])&&reach>x0&&$('#map').classList.contains('late9'))/* the whole height of the strands' row, so it meets the hairline above and below it (#join9) as one line */Q.append(sv('line',{x1:x0,x2:x0,y1:0,y2:H,style:`stroke:${col(p)};stroke-width:1`}));if((joinedAt[p]||late[p])&&reach>x0)Q.append(HUD.draw.ring(x0,yy(p,x0+1),p,TINY()?{M:HUD.draw.M('tiny')}:{}));
  const wp=waitPast()||$('#map').classList.contains('late9');if(px[0]>=40&&(wp||!joinedAt[p]&&!late[p])&&(!wp||reach>(endOf[p]?.[0]??0))){/* a guest who has just come, or while the earlier turns are not here: each name stands right beside where its strand starts (prototype arrive); else in the names' column */const x0=endOf[p]?.[0]??px[0]-26,t=sv('text',{x:wp?x0-(joinedAt[p]||late[p]?12:10):28,y:(wp?yy(p,x0+1):Y(0,p))+5,'text-anchor':wp?'end':'start',style:'font:600 15px Host;fill:var(--ink)'});t.textContent=p===ME?'You':p;Q.append(t)}
  /* a guest who came late (prototype arrive): every strand is named where it begins, who came later beside their ring; the list of who is in it stands in the column, so the names at the strands' ends give way */
  else if(px[0]>=40&&$('#map').classList.contains('late9')&&endOf[p]&&endOf[p][0]-px[0]>60&&reach>endOf[p][0]){const x0=endOf[p][0],t=sv('text',{x:x0-12,y:yy(p,x0+1)+5,'text-anchor':'end',style:'font:600 15px Host;fill:var(--ink)'});t.textContent=p===ME?'You':p;Q.append(t)}
  const l=ends.querySelector(`[data-p="${CSS.escape(p)}"]`);if(l){l.style.top=Y(n,p)+'px';l.style.paddingLeft='22px';l.style.opacity=p===S.driver?1:Math.min(1,Math.max(0,(Math.abs(Y(n,p)-Y(n,S.driver))/off-.35)/.5))}}
 /* stacked, a session that is not live has its words between the braid and the black box: a bar down to it would hang in the air */const bar=S.x9&&TINY()?0:val('bar');if(bar>.04){const x=cutX+4,t=mid-20,b=t+(H-t+1)*bar,f=TINY()?0:16*Math.max(0,(bar-.7)/.3);Q.append(sv('path',{d:`M${x+5} ${t}a5 5 0 0 1 5 5V${b-f}q0 ${f} ${f} ${f}V${b+1}H${x}V${t+5}a5 5 0 0 1 5-5Z`,style:'fill:var(--ink)'}))}
 /* the work inside a turn, on the driver's strand (DECISIONS 6): a ring where the turn began (its prompt), the number of
    tools it used, and a bar with the number of files it changed; pointing at them says it in words. A wide turn spells
    its steps out ("read retry.rs  edit retry.rs"), each one only whole. While the agent works (not while a request waits
    for someone) a light runs along the strand. */
 const tgt=v=>{v=String(v||'');const m=v.match(/"(?:file_path|notebook_path|path|pattern)"\s*:\s*"([^"]+)"/);return(m?m[1]:v.split('\n')[0]).replace(/\/+$/,'').split('/').pop()};
 /* a guest who has just come reads a clean band, as in the prototype's arrive: the marks come once they are in it */
 S.turns.forEach((t,i)=>{const[a,b]=C[i];if(b-a<70||$('#map').classList.contains('late9')||arrivedNow())return;const on=onc(t.drv),si=segs.findIndex(x=>i<=x.l),ends1=segs[si].l===i&&(seq[si+1]??S.driver)!==seq[si],big=b-a>400,stopAt=Math.min(ends1?segs[si].b-2*J(si+1):b-10,reach,S.req?cutX-12:1e9);
  const steps=[...t.steps||''],NUM=k=>steps.filter(x=>x===k).length,nT=steps.length,nF=Object.keys(t.n).length,W0=k=>({r:`${plural(NUM(k),'read')}`,s:NUM(k)===1?'1 search':`${NUM(k)} searches`,w:`${plural(NUM(k),'web page')}`,e:`${plural(NUM(k),'edit')}`,o:`${plural(NUM(k),'command')}`})[k];
  const G=sv('g',{}),tt=sv('title',{});tt.textContent=[`${t.by===ME?'Your':t.by+'\u2019s'} prompt at ${t.at}`,nT?`${plural(nT,'tool')}: ${['r','s','w','e','o'].filter(k=>NUM(k)).map(W0).join(', ')}`:'no tools',nF?`${plural(nF,'file')} changed`:'no file changed'].join('. ')+'.';G.append(tt);
  let q=a+(big?0:5)+(i&&C[i-1][1]-C[i-1][0]<34&&S.turns.length>14?big?48:40:0);
  /* a wide turn: its steps in words while each fits whole (a command only when it is short enough to read whole) */
  const spelled=big?[...steps].map((k,j)=>[k,t.did[j]]).filter(([k,d])=>!(k==='o'&&S.req&&t.id===S.req.turn)).map(([k,d])=>{if(k==='o'){const c=shortCmd(d?.[1]||'').c;return c&&c.length<=26&&!c.includes('\u2026')?'run '+c:null}const f=tgt(d?.[1]);return f&&f.length<=30?{r:'read ',e:'edit ',s:'search ',w:'look up '}[k]+f:null}):null;
  if(spelled&&spelled.every(Boolean)&&spelled.length&&q+spelled.reduce((z,w1)=>z+wide(w1)+22,-22)<=stopAt){for(const w1 of spelled){const e=sv('text',{x:q,y:yy(t.drv,(a+b)/2)+4.5,style:`font:600 13px Host;fill:${on}`});e.textContent=w1;G.append(e);q+=wide(w1)+22}Q.append(G);return}
  /* else the three marks, as many of them as fit: the ring, the tools' count, the files' bar and count */
  /* on the driver's lane, wherever the braid puts it (a guest who has just come reads the driver on the top lane) */const my=yy(t.drv,(a+b)/2);mid9=my;
  if(q+4>stopAt)return;G.append(mark9('r',q,on));q+=8;
  const num=(n,x)=>{const n0=sv('text',{x,y:my+4.2,style:`font:600 12px Host;fill:${on}`});n0.textContent=n;return n0};
  if(nT){const nw=wide12(String(nT));if(q+nw<=stopAt){G.append(num(nT,q));q+=nw+10}}
  if(nF){const nw=wide12(String(nF));if(q+12+nw<=stopAt){G.append(mark9('e',q+4,on),num(nF,q+16));q+=16+nw}}
  Q.append(G)});
 /* a suggestion that was sent: a short line from the driver's strand down towards the one who wrote it */
 S.turns.forEach((t,i)=>{const[a,b]=C[i];if(b-a>=34||a>reach)return;if(t.via&&t.by!==t.drv&&endOf[t.by]){/* towards where the writer's strand runs there, up or down */const x=(a+b)/2,y0=yy(t.drv,x),y1=yy(t.by,x),g=Math.sign(y1-y0)||1;/* (not where the writer's strand only begins: its ring says it there) */if(Math.abs(y1-y0)>20&&Math.abs(endOf[t.by][0]-x)>18)Q.append(sv('path',{d:`M${x} ${y0+g*8}V${y0+g*Math.min(Math.abs(y1-y0)-6,off*.5)}`,style:`stroke:${col(t.by)};fill:none`,'stroke-width':2.2}))}});
 S.turns.forEach((t,i)=>{const[a,b]=C[i];if(t.st!=='works'||!S.live||S.req||still.matches||b-a<70)return;const si=segs.findIndex(x=>i<=x.l),ends1=segs[si].l===i&&(seq[si+1]??S.driver)!==seq[si],f=a+14,L=(ends1?segs[si].b-2*J(si+1):b-10)-f-26;if(L<30)return;const u=(time/1300)%1,c=f+22+(L-22)*u,fade=Math.sin(Math.PI*u);Q.append(sv('rect',{x:c-22,y:yy(t.drv,c)-1.5,width:44,height:3,rx:1.5,style:`fill:var(--bg);opacity:${(.7*fade).toFixed(2)}`}))});
 S.turns.forEach((t,i)=>{const[a,b]=C[i];if(b-a>=34||a>reach)return;if(NUMS.has(t.id)&&b-a<34){const n1=sv('text',{x:(a+b)/2,y:mid-off*.5-15,'text-anchor':'middle',style:'font:400 13px Host;fill:var(--mid)'});n1.textContent=t.id;Q.append(n1)}});
 if(hotFile!=null)S.turns.forEach((t,i)=>{if(t.n[hotFile]){const[a,b]=C[i],x=Math.min((a+b)/2,a+6);Q.append(sv('circle',{cx:b-a<34?(a+b)/2:x,cy:b-a<34?mid+off*.5+16:mid-off-15,r:2.6,style:'fill:var(--ink)'}))}});
 if(hot&&C[hot-1]&&C[hot-1][1]-C[hot-1][0]<34){const[a,b]=C[hot-1],x=(a+b)/2;Q.append(sv('path',{d:`M${x} 2V${mid+16}`,style:'stroke:var(--ink);fill:none','stroke-width':1.5,'stroke-linecap':'round'}))}
 else if(hot){const i=S.turns.findIndex(t=>t.id===hot);if(i>=0){const[a,b]=C[i],y=mid-off-15;Q.append(sv('path',{d:`M${a+1} ${y}H${Math.max(a+6,b-14)}`,style:'stroke:var(--ink);fill:none','stroke-width':2,'stroke-linecap':'round'}))}}
 /* what follow.js draws on a session that is not live: words waiting, a halt, Huddle's restart, who may join */
 if(S.x9)S.x9.marks({Q,C,nx,lab,mid,off,H,yy,ww,endOf,cutX,reach});
 B.replaceChildren(Q)}

/* point at anything and the turn it came from answers */
function longPast(w){let best=null,cur=null;S.turns.forEach((t,i)=>{if(w[i+1]<34){cur??={i,j:i,w:0};cur.j=i;cur.w+=w[i+1];if(!best||cur.w>best.w)best=cur}else cur=null});return best&&best.w>150?best:null}
function lens(){const L=$('#lens');if(!L||!lensAt)return;const t=S.turns.find(t=>t.id===hot),narrow=t&&cols&&cols[hot]<34;let x=0,k;if(hotFile!=null){const m=S.turns.filter(t=>t.n[hotFile]);if(!m.length)return;k=[h('small',{},h('em',{},base(S.files[hotFile]))),h('b',{},`In ${m.length} of ${S.turns.length} turns`),h('span',{},m.length>1?`First in turn ${m[0].id}, last in turn ${m.at(-1).id}`:`Only in turn ${m[0].id}`)]}
 else{/* as in the prototype: the turn pointed at, else the first of the folded ones, said where its column is */const q=narrow?t:S.turns[lensAt.i];if(!q)return;if(narrow){for(let i=lensAt.i;i<hot-1;i++)x+=cols[i+1];x=Math.max(0,Math.min(x+cols[hot]/2-20,lensAt.w-Math.min(230,lensAt.w)))}const fs=Object.keys(q.n).map(f=>base(S.files[f]));const sm=h('small',{},h('em',{cls:'dotted'},q.by),` ${q.at}, turn ${q.id}`);sm.style.setProperty('--who',col(q.by));k=[sm,h('b',{},q.text?inl(q.text):'(no prompt kept)'),h('span',{},fs.length?'Changed '+fs.slice(0,3).join(', ')+(fs.length>3?` and ${fs.length-3} more`:''):'Changed nothing',q.ran?`, ${String(q.ran[0]).split('\n')[0].slice(0,40)} ${ok(q)?'worked':'failed'}`:'')]}
 const d=h('div',{},k);d.style.transform=`translateX(${x}px)`;L.replaceChildren(d)}
function setHot(id,f=null){if(id===hot&&f===hotFile)return;hot=id;hotFile=f;const M=$('#map');if(id||f!=null)M.dataset.hot=1;else delete M.dataset.hot;M.querySelectorAll('.c').forEach(c=>c.classList.toggle('hot',f!=null?+c.dataset.f===f:+c.dataset.t===id||+c.dataset.t===U.sel&&U.level!=='session'));lens();if(!lay)braid(performance.now())}
const under=e=>{if(!cols||e.target.closest('.nowc,#todo'))return null;let x=e.clientX-$('#map').getBoundingClientRect().left-cols[0];if(x<0)return null;for(let i=1;i<cols.length-1;i++){if(x<cols[i])return{id:i,thin:cols[i]<34};x-=cols[i]}return null};
$('#map').addEventListener('pointermove',e=>{if(!S)return;const g=e.target.closest('.gut[data-f]'),l=e.target.closest('.ln[data-w]'),c=e.target.closest('.c[data-t]'),u=under(e);if(g)return setHot(null,+g.dataset.f);setHot(u?.thin?u.id:U.level==='session'&&c?+c.dataset.t:null)});$('#map').addEventListener('pointerleave',()=>setHot(null));
$('#map').addEventListener('click',e=>{const u=under(e);if(u?.thin&&!e.target.closest('button'))go('turn',u.id)});

/* ---------- one level up: the project. Every session is one strand on the same clock ---------- */
const PROJ=()=>{const ps=(VIEW.projects||[]).filter(p=>p.people.some(q=>q.me));const loose=VIEW.sessions.filter(s=>!s.projects.length&&(s.mine||s.role));const out=ps.map(p=>({name:p.name,people:p.people,live_others:p.live_others,sessions:VIEW.sessions.filter(s=>s.projects.includes(p.name))}));if(loose.length||!out.length)out.push({name:out.length?'Other sessions':'Your sessions',people:[{name:ME,me:true,online:true,may:[]}],live_others:0,sessions:loose,loose:1});return out};
/* messages of this person's own sessions, with the rows they join */
function msgs(){const byAddr=new Map;for(const s of VIEW.sessions){byAddr.set(`${s.person}/${s.id}`,s.id);if(s.label)byAddr.set(`${s.person}/${s.label}`,s.id)}
 const got=new Set((VIEW.messages||[]).filter(m=>m.dir==='received').map(m=>m.id));/* to one's own session: sent and received, one message */
 return(VIEW.messages||[]).filter(m=>!(m.dir==='sent'&&got.has(m.id))).map(m=>{const fs=m.from_session||byAddr.get(m.from)||null,ts=m.to_session||byAddr.get(m.to)||null;const stg=m.stage;const st=m.dir==='sent'?({queued:'going',/* that computer took it: it reached them, so it ends on their strand, as the receiver's page draws it */accepted:'took',held:'held',handed_to_agent:'given',replied:'answered',rejected:'refused',expired:'expired'})[stg]||'going':({held:'held',waiting:'waiting',given:'given',replied:'answered',refused:'refused',dropped:'refused'})[stg]||'given';
  return{id:m.id,at:m.at,from:m.from,to:m.to,fs,ts,text:m.body,st,dir:m.dir,fromHost:String(m.from).split('/')[0],toHost:String(m.to).split('/')[0],files:m.files||[],notify:!!m.notify}})}
const agentOfAddr=a=>{a=String(a).replace(/@[^/]*$/,'');const s=VIEW.sessions.find(x=>`${x.person}/${x.label}`===a||`${x.person}/${x.id}`===a);const p=String(a).split('/')[0];/* a person's own mailbox (`terminal`, what the page and the command line write from) is that person */
 if(!s){const box=String(a).split('/')[1];if(!box||box==='terminal')return p===ME?'you':p;return p===ME?'your '+box:a}return`${p===ME?'your':p+'\u2019s'} ${agentName(s.agent,1)}`};
const cap1=t=>/^you/.test(t)?'Y'+t.slice(1):t;
const stateOf=m=>({answered:'Answered',given:`Given to ${agentOfAddr(m.to)}`,waiting:`Waits for ${agentOfAddr(m.to)}`,took:`Reached ${m.toHost}\u2019s computer`,held:m.dir==='sent'?`Held by ${m.toHost}`:'Held until you pass it on',going:'On its way',refused:'Refused',expired:'Not delivered in time'})[m.st];
const withS=id=>msgs().filter(m=>m.fs===id||m.ts===id);
function talkBox(sx){const id=sx.id,L=withS(id),shown9=U.allTalk?L:L.slice(-6),dest=`${sx.person===ME?'your':sx.person+'\u2019s'} ${agentName(sx.agent,1)}`,ta=h('textarea',{id:'wmsg',rows:1,maxlength:20000,placeholder:`Write to ${dest} in ${lab(sx)}`,'aria-label':`Write to ${dest} in ${lab(sx)}`});ta.value=WR;ta.oninput=()=>{WR=ta.value;ta.style.height='0';ta.style.height=ta.scrollHeight+'px'};
 const go1=async()=>{const v=ta.value.trim();if(!v){ta.focus();return}try{await API.viewAct({act:'write',to:`${sx.person}/${sx.label||sx.id}`,body:v});WR='';ta.value='';say('Sent.');refetch(200)}catch(e){$('#wno')?.remove();ta.after(h('p',{id:'wno',role:'alert',cls:'no9'},e.message))}};
 ta.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();go1()}if(e.key==='Escape'){U.side=null;project()}};
 const sec=h('section',{cls:'talk','data-talk':id,'aria-label':`Messages with ${lab(sx)}`},
  L.length>6&&h('button',{cls:'less',on:()=>{U.allTalk=!U.allTalk;project()}},U.allTalk?'Show the last 6':`${L.length-6} earlier`),
  h('ol',{},shown9.map(m=>{const li=h('li',{'data-m':m.id,cls:U.side?.at===m.id?'at':null},h('small',{},h('b',{},cap1(agentOfAddr(m.from))),`, ${hm(m.at)}`),h('p',{},marked(m.text)),h('small',{cls:m.st==='held'||m.st==='waiting'?'wait9':''},stateOf(m)));li.style.setProperty('--by',col(m.fromHost));return li})),
  (()=>{const w=h('div',{cls:'write'},ta,h('div',{cls:'wopt'},h('span'),h('button',{cls:'k s',id:'wsend',on:go1},'Send')),h('p',{cls:'as'},'Sent as you, not as one of your agents.'));w.style.setProperty('--mine',col(ME));return w})());sec.style.setProperty('--who',col(sx.person));return sec}
const NARROW=()=>$('#scroll').clientWidth<900;
function weave(cv,X,Y,k,SX,now){/* as the prototype (mine9): the threads drawn are those to or from this person's own sessions; others' talk is counted under their names, not drawn across the day */const mine=m=>m.fromHost===ME||m.toHost===ME||SX[m.fs]?.person===ME||SX[m.ts]?.person===ME;const L=msgs().filter(m=>mine(m)&&(m.ts&&Y[m.ts]!=null&&(m.fs==null||Y[m.fs]!=null)||m.fs&&Y[m.fs]!=null&&!m.ts)),back=sv('svg',{id:'threads','aria-hidden':'true'}),front=sv('svg',{id:'knots','aria-hidden':'true'}),W=cv.clientWidth||parseFloat(cv.style.width),H=parseFloat(cv.style.height);for(const q of[back,front]){q.setAttribute('width',W);q.setAttribute('height',H)}
 const lit=ids=>{for(const q of[back,front]){q.classList.toggle('on',!!ids);q.querySelectorAll('[data-m]').forEach(e=>e.classList.toggle('on',!!ids&&ids.includes(e.dataset.m)))}};
 for(const m of L){const x=X(mins(m.at)),toRow=m.ts&&Y[m.ts]!=null,free=!m.fs||Y[m.fs]==null,yb=toRow?Y[m.ts]:Y[m.fs]+54*k,ya=free?yb-54*k:Y[m.fs],d=yb>ya?1:-1,/* as the prototype: only one still on its way (or held) is open; one that reached the computer, waiting there for its agent's next turn or read, is given and ends on the strand it reached */open=['held','going'].includes(m.st)||!toRow,y2=open&&m.st!=='held'&&!NARROW()?yb-d*27*k:yb,dx=Math.max(34,Math.min(120,Math.abs(y2-ya)*.62)),lim=now-(open?8:SX[m.ts]?.asks?34:20),a=Math.max(free?0:X(mins(SX[m.fs].start))+10*k,Math.min(x+dx/2,lim)-dx),b=Math.min(lim,Math.max(a+34,Math.min(x+dx/2,lim),/* it ends on the strand it reached, never before that strand begins */toRow&&SX[m.ts]?X(mins(SX[m.ts].start))+12*k:0)),a9=Math.max(a,Math.min(b-34,b-dx)),c=col(m.fromHost);
  /* the thread and its end are draw.js's: held, a bar (black only for what waits for you: a teammate holds it in their
     colour); still open, a ring; given, a short tick on the strand */
  const T=HUD.draw.thread({x:a9,y:ya},{x:b,y:y2},m.fromHost,{level:true,free,col:c,tail:!open,end:m.st==='held'?'held':open?'open':SX[m.ts]?.marks?'':'given',at:yb,held:m.dir==='sent'&&m.toHost!==ME?col(m.toHost):null}),G=sv('g',{'data-m':m.id}),D=T.d,p=T.line[1],hit=sv('path',{d:D,class:'hit'});G.append(T.line[0],p,hit);
  /* narrow: rows stand one under the other with their words between, so a line between two rows would cross words;
     only its end is drawn, on the strand that got it, and "N messages" under the name opens them */
  if(free)G.append(T.line[2]);if(!NARROW())back.append(G);
  /* narrow: no thread between rows, and no end of one left alone on a strand */const K=sv('g',{'data-m':m.id});K.append(...T.end);if(!NARROW())front.append(K);
  const other=m.ts&&SX[m.ts]&&!(SX[m.ts].person===ME&&m.fs&&SX[m.fs])?m.ts:m.fs||m.ts;hit.onclick=()=>open9({talk:other,at:m.id});
  hit.onmouseenter=()=>{const pr=L.filter(q=>q===m||[q.fs,q.ts].sort().join()===[m.fs,m.ts].sort().join()&&Math.abs(q.at-m.at)<=240000).slice(0,3);lit(pr.map(q=>String(q.id)));$('#peek')?.remove();const right=b+370>now;const pk=h('div',{id:'peek','aria-hidden':'true'},pr.map(q=>{const dv=h('div',{},h('small',{},h('b',{},cap1(agentOfAddr(q.from))),`, ${hm(q.at)}`),h('p',{},marked(q.text)),h('small',{},stateOf(q)));dv.style.setProperty('--by',col(q.fromHost));return dv}));pk.style.top=Math.max(4,Math.min(H-120*pr.length,(ya+y2)/2-50*pr.length))+'px';if(right)pk.style.right=W-a+14+'px';else pk.style.left=b+22+'px';cv.append(pk)};hit.onmouseleave=()=>{$('#peek')?.remove();lit(U.side?.talk?withS(U.side.talk).map(q=>String(q.id)):null)};
  if(m.fresh===1){m.fresh=2;const n=p.getTotalLength?.()||300;play(p,[{strokeDasharray:n,strokeDashoffset:n},{strokeDasharray:n,strokeDashoffset:0}],{duration:620})}}
 cv.prepend(back);cv.append(front);if(U.side?.talk)lit(withS(U.side.talk).map(q=>String(q.id)));cv.lit=lit}
/* asking to join is a message to that session, written for this person to change or send */
let ASK='';const open9=o=>{const w0=$('#wmsg');if(w0)WR=w0.value;const was=WR===ASK?'':WR,s0=o.ask&&sess(o.talk);ASK=s0?`Please ask ${s0.person} whether I can join this session.`:'';WR=s0&&!was.trim()?ASK:was;if(w0)w0.value=WR;U.side=o;project();const f=$('#side');if(f){if($('#scroll').clientWidth<900)f.scrollIntoView({block:'nearest',behavior:still.matches?'auto':'smooth'});(f.querySelector('#wmsg')||f.querySelector('#shut')).focus({preventScroll:true})}};
const ORDER={};/* sessions that write to each other lie next to each other: decided when the page opens; new ones go at the end */
function order(p,L){const key=p.name;/* newest first, a session one is in as a guest before all (it is why they are here); the messages that pull rows together are those of one's own sessions, as the prototype's */const own=id=>L.find(x=>x.id===id)?.person===ME,gin=x=>x.person!==ME&&!x.end&&!!(x.role||LIVE.get(x.id)),M=msgs().filter(m=>own(m.fs)||own(m.ts)),ids=[...L].sort((a,b)=>gin(b)-gin(a)||b.start-a.start).map(x=>x.id);const OV=L.flatMap(x=>(x.overlaps||[]).map(o=>[x.id,o.session])),cost=a=>{let c=0;for(const m of M){const p=a.indexOf(m.fs),q=a.indexOf(m.ts);if(p>=0&&q>=0)c+=Math.abs(p-q)-1}for(const[u,v]of OV){const p=a.indexOf(u),q=a.indexOf(v);if(p>=0&&q>=0)c+=(Math.abs(p-q)-1)/2}return c+a.reduce((q,id,i)=>q+Math.abs(i-ids.indexOf(id))*.02+(WT.has(id)&&ids.indexOf(id)>=4?i*100:0),0)};/* what waits for you first, then a running session you joined as a guest (it is why you are here), where its place by start would put it below the first screen: among the first four it keeps its place, as the prototype does */const WT=new Set([...(VIEW.waiting||[]).map(w=>w.session),...L.filter(x=>x.person!==ME&&!x.end&&(x.role||LIVE.get(x.id))).map(x=>x.id)]);
 let best;if(ORDER[key]){best=ORDER[key].filter(id=>ids.includes(id));for(const id of ids)if(!best.includes(id))best.push(id)}else{best=[...ids];let bs=cost(best);for(let up=1,r=0;up&&r<50;r++){up=0;for(let i=0;i<best.length;i++)for(let j=0;j<best.length;j++){if(i===j)continue;const a=[...best];a.splice(j,0,a.splice(i,1)[0]);const c=cost(a);if(c<bs-1e-9){best=a;bs=c;up=1}}}}
 ORDER[key]=best;return best.map(id=>L.find(x=>x.id===id))}
/* what each person may do, in plain words, from where this person stands */
function mayWords(P,p){const out=[];for(const m of p.may){if(m.grantor===ME)out.push(m.right==='drive'?'can drive':m.right==='watch-full'?'can suggest':HUD.screens.day?.approves?.(P.name)||'can approve');}
 const mine=P.people.find(q=>q.me);for(const m of mine?.may||[])if(m.grantor===p.name)out.push(m.right==='drive'?'lets you drive':m.right==='watch-full'?'lets you watch':'lets you approve');
 if(!p.online)out.push('away');/* the highest right only: driving holds watching */return[...new Set(out)].filter(x=>!(x==='can suggest'&&out.includes('can drive')||x==='lets you watch'&&out.includes('lets you drive'))).join(', ')}
/* whether each person's words were compared (`verified`, `unverified`, `partial`), read again when a person's panel opens */
const KEYS=new Map(),WHYNOT=new Map();let keysAt=0;
function keysOf(p){if(Date.now()-keysAt>5000){keysAt=Date.now();API.people().then(r=>{let ch=false;for(const q of r.people)if(KEYS.get(q.name)!==q.keys){KEYS.set(q.name,q.keys);ch=true}if(ch&&U.side?.who)project()}).catch(()=>{});
 /* why no right can go to a person now, in Huddle's words (access `why_not`): said before any click */
 API.access().then(r=>{let ch=false;for(const q of r.people||[]){const w=q.can_give?null:q.why_not?.words||null;if(WHYNOT.get(q.person)!==w){WHYNOT.set(q.person,w);ch=true}}if(ch&&U.side?.who)project()}).catch(()=>{})}return KEYS.get(p)}
function access(P,p){const pp=P.people.find(q=>q.name===p),mineMay=pp.may.filter(m=>m.grantor===ME),theirs=(P.people.find(q=>q.me)?.may||[]).filter(m=>m.grantor===p);
 const rows=[['watch-full','Watch your sessions in full'],['drive','Drive when you let them'],['approve','Approve commands']].map(([r,w])=>{const g=mineMay.find(m=>m.right===r);return h('li',{},h('b',{},w),h('span',{},g?`${g.session?g.session+', ':''}until ${hm(g.until)}`:'not given'),g?h('button',{cls:'k o s',on:async()=>{try{await API.revoke(g.grant);say('Taken back');refetch(100)}catch(e){alert9(e.message)}}},'Take back'):CODES.get('grant:'+p+r)?h('span',{cls:'cw'},`Type ${CODES.get('grant:'+p+r).code} into the window Huddle opened`):WHYNOT.get(p)?null:h('button',{cls:'k o s',on:async()=>{try{const x=await API.grant(p,r,P.name,60);if(x.confirm)showCode('grant:'+p+r,x.confirm)}catch(e){alert9(e.message)}}},'Allow for 1 hour'))});
 const sec=h('section',{id:'access','aria-label':`What ${p} may do`},theirs.length?h('p',{},`${p} lets you ${list(theirs.map(m=>m.right==='drive'?'drive when '+p+' passes it to you':m.right==='watch-full'?'watch '+p+'\u2019s sessions':'approve'))}, until ${hm(Math.min(...theirs.map(m=>m.until)))}. Only ${p} can change that.`):null,P.loose?null:WHYNOT.get(p)&&!mineMay.length?null:h('ul',{},rows),WHYNOT.get(p)?h('p',{cls:'as'},WHYNOT.get(p)):h('p',{cls:'as'},keysOf(p)==='verified'?'Taking back works at once. Giving asks you in a window Huddle opens.':'Taking back works at once. Giving asks you in a window Huddle opens. Giving to someone whose words you have not compared is refused.'),keysOf(p)==='verified'?null:h('div',{cls:'row9'},h('button',{cls:'lnk',on:()=>HUD.nav.place('team',{who:p})},`Compare words with ${p} on the Team page`)));sec.style.setProperty('--who',col(p));return sec}
function heads(){if(PLACE){$('h1').hidden=true;$('#where').replaceChildren();$('#plist')?.remove();$('#leave').hidden=true;$('#waits').hidden=true;HUD.screens[PLACE].head?.();zoomTo(PLACE==='start'?null:PLACE==='newproj'?'project':HUD.screens[PLACE].zoom?.()||'team');return}const pj=U.level==='project'||!U.sid,ps=VIEW?PROJ():[];const P=ps.find(p=>p.name===U.proj)||ps[0];
 const h1=$('h1');h1.textContent=vist(pj?'':lab(S?.s)||LIVE.get(U.sid)?.label||'');h1.hidden=pj;$('#plist')?.remove();
 if(pj&&P)$('#where').before(h('nav',{id:'plist','aria-label':'Projects'},ps.map(p=>h('button',{'aria-pressed':String(p===P),on:()=>{U.proj=p.name;U.said1=U.side=null;project()}},h('b',{},p.name),p!==P&&p.live_others?h('span',{},`${p.live_others} live`):null))));
 const w=$('#where');w.replaceChildren(...(pj||!S?[]:[P?h('button',{id:'up',on:()=>go('project')},P.name):null,`${P?', ':''}${agentName(S.agent)} on ${me()?'your':S.host+'\u2019s'} computer`,/* the mode only when it is not the usual one, in words a person says */S.info?.mode&&me()&&S.info.mode!=='default'?`, ${{acceptEdits:'edits without asking',plan:'plans before it acts',bypassPermissions:'asks before nothing',dontAsk:'never asks',auto:'decides itself what to ask'}[S.info.mode]||S.info.mode+' mode'}`:'',S.info?.model&&me()?`, ${S.info.model}`:'',...(HUD.screens.write&&!S.end?[', ',h('button',{cls:'lnk',on:()=>{const id=U.sid,pn=P?.name;HUD.screens.write.writeIt(id,pn,true).then(ok=>{if(ok)U.side={w9:1};go('project')})}},'Write to it')]:[]),...(S.x9?.where()||[])]));
 const lv=$('#leave'),x9=S?.x9?.leave?.();lv.hidden=pj||!S||!S.live&&!x9;lv.textContent=x9?x9[0]:S&&me()?'End session':'Leave';
 zoomTo(pj?'project':U.level)}
/* Session, Turn and File with no session chosen: the session you are in, else the newest live one (Turn and File on its
   newest turn); only a team with no session today has nothing to open */
function zoomSid(){const ss=(VIEW?.sessions||[]).filter(s=>s.live||LIVE.get(s.id)&&!LIVE.get(s.id).ended).sort((a,b)=>b.start-a.start);return(ss.find(s=>s.mine||s.role||LIVE.has(s.id))||ss[0])?.id||null}
function zoomTo(lv){document.body.classList.toggle('bare',!lv);document.querySelectorAll('[data-z]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.z===lv));b.setAttribute('aria-disabled',String(!['project','team'].includes(b.dataset.z)&&!U.sid&&!zoomSid()))});const z=lv&&$(`[data-z=${lv}]`);if(z)$('#zoom i').style.transform=`translateX(${z.offsetLeft}px) scaleX(${z.offsetWidth/100})`}
/* one session, small: who drove when */
function small(x,W,X,k=1){const H=60*k,mid=30*k,off=18*k,s=sv('svg',{width:W,height:H,'aria-hidden':'true'}),who=[...new Set([x.host,...x.segs.map(g=>g[0]),...(x.watch||[])])];if(!x.segs.length)return s;
 const Dr=HUD.draw,M=Dr.M('wide'),xa=X(mins(x.segs[0][1])),xb=Math.max(xa+2,X(mins(x.to))),R=8.3*k,end=Math.max(xa+2,xb-(x.asks?0:R)),cut=x.asks?end-9:end;
 const wait=()=>{if(x.asks)s.append(Dr.wait(end-3*k,mid,{M,hw:26*k-M.waitOver,w:6*k}))};
 /* someone else's session: their strand, a soft bell at each moment of work, as strong as the work */
 if(x.marks){/* every bell a whole bell with thin strand on both sides (THEME 1): an ended session's strand runs on a
    little past its first and last bell; one still running cannot pass now, so a bell there stands back from it. A
    session of a few minutes is one small bead on a short thread, never a blob cut by its own ends */
  const r=24*k,run=!x.s?.end,xs=x.marks.map(m=>[X(mins(m.t)),m.w]);/* a session of a minute or two with nothing counted yet is still a moment of work: one bead */if(!xs.length&&xb-xa<4*r)xs.push([(xa+xb)/2,.45]);const now9=X(mins(Date.now()));let a9=Math.max(2,Math.min(xa,...xs.map(q=>q[0]-r))),b9=Math.max(xb,...xs.map(q=>q[0]+r));if(run||b9>now9-2)b9=Math.min(b9,Math.max(xb,now9));for(const q of xs)q[0]=Math.max(a9+r,Math.min(b9-r,q[0]));
  s._x0=a9;s.append(...Dr.strand(a9,b9,mid,x.host,{M,hair:3.4*k,sw:3.4*k,work:[{a:a9,b:b9,xs}],amp:12*k*(xs.length===1?.7:1),spread:7*k,ramp:.01}).els);return s}
 /* yours, alone: the live band, its round caps centred on the start and the end */
 if(who.length===1){s.append(Dr.band(xa-R,x.asks?cut+8*k:end+R,mid,x.host,{M,w:16.6*k}));wait();return s}
 /* with others: the handover braid. Lanes as design10 for three; more people stand further out on both sides */
 const segs=x.segs.map(([d,a],i)=>[i?X(mins(a)):xa-R,d]),first=n=>segs.find(q=>q[1]===n)?.[0],/* one who drives soon after joining comes in on their own lane first and crosses into the wheel, as design10 draws it: never thick from their ring */fromOf=n=>{if(n===x.host)return xa-R;const j=x.join?.[n]!=null?X(mins(x.join[n])):null,d=first(n);let f=j??(d!=null?d-34:xa);if(d!=null)f=Math.min(f,d-34);return Math.max(xa,f)},per=Math.ceil((who.length-1)/2),step=per>1?Math.min(4.5*k,11*k/(per-1)):0;
 const B=Dr.braid({start:xa-R,end:x.asks?cut+8*k:xb,members:who.map(n=>({name:n,stop:x.asks&&n===x.segs.at(-1)[0]?cut:null,from:fromOf(n)})),drive:segs},{M,lane:i=>i?mid+((i-1)%2?1:-1)*(off+Math.floor((i-1)/2)*step):mid,in:3.4*k,drive:16.6*k,cross:19,crowd:.4,minRun:9,upright:true,ahead:true});
 s.append(...B.els);wait();return s}
/* a session as the project shows it. Only what Huddle may show: for a session this person is not in, its host, when it was active and what it changed */
function row9(s,now){const L=LIVE.get(s.id),info=L?.info,inIt9=!!s.role||!!L,hostMe=s.person===ME,closed=hostMe&&!s.live&&s.agent==='claude-code'&&READY[s.id]?.state==='ready',end=L&&!L.ended?now:s.end||(closed&&s.last_at?Math.max(s.start,s.last_at):now);
 const x={id:s.id,label:lab(s),host:s.person,agent:s.agent,start:s.start,to:end,live:s.live||(!!L&&!L.ended),s};
 if(inIt9){const st=s.strand;const segs=[[s.person,s.start]];for(const[at,g]of st?.drivers||[])segs.push([g||s.person,Math.max(s.start,at)]);if(info){const d=info.driver||info.host;if(segs.at(-1)[0]!==d)segs.push([d,Math.max(segs.at(-1)[1],now-60000)])}
  x.segs=segs;x.join={};for(const m of st?.marks||[])if(m.kind==='joined'&&x.join[m.person]==null&&m.person!==s.person)x.join[m.person]=m.at;x.watch=(info?.people||[]).map(q=>q.name).filter(n=>n!==s.person);for(const p in x.join)if(!x.watch.includes(p))x.watch.push(p);x.asks=!!(info&&info.pending&&(L.role==='host'||L.role==='guest'));
  /* a session of yours alone that is over (not one waiting to go live) is past work, drawn as everyone's is: a strand with a bell at each moment of work. The full thick band is for one that runs */if(s.end&&!x.live&&!READY[s.id]&&segs.length===1&&!x.watch.length&&!Object.keys(x.join).length&&s.activity?.length)x.marks=s.activity.map(([b,c])=>({t:s.start+b*s.bucket_ms+s.bucket_ms/2,w:Math.min(1,.45+c/12)}));
  x.line=s.line?.kind==='files'?'Changed '+list(bases(s.files.slice(0,3))):s.line?.text||'';x.doing=!x.live?(s.end?`Ended ${hm(s.end)}`:s.hosted?'Live now':'Running now'):info?.driver?(info.driver===ME?'You drive':`${info.driver} drives`):(s.person===ME?'You drive':`${s.person} drives`)}
 else{x.segs=[[s.person,s.start]];x.marks=s.activity.map(([b,c])=>({t:s.start+b*s.bucket_ms+s.bucket_ms/2,w:Math.min(1,.45+c/12)}));const fn=bases(s.files.slice(0,3));x.line=s.line?.kind==='status'?s.line.text:fn.length?'Changed '+list(fn):'Changed nothing yet';x.doing=s.end?`Ended ${hm(s.end)}`:x.live?`${s.person}\u2019s session`:s.hosted?(HUD.screens.sess?.joined?.(s.id)?`${s.person} hosts it; you are in it`:`${s.person} hosts it`):s.online?'Running now':`${s.person} is away`;if(s.also_changing?.length)x.also='Also changing '+list(s.also_changing.slice(0,2).map(base))}
 return{x,inIt:inIt9,hostMe}}
/* a held message, an agent's question or a teammate's request for approval, with what this person can do about it */
function waitFor(w0,s){let e=null;const two9=(a,b)=>h('span',{cls:'two'},a,b),b9=(t,on,o)=>h('button',{cls:'k s'+(o||''),on},t);const cdS=CODES.get('held:'+w0?.id)||CODES.get('ask:'+w0?.id)||CODES.get('approval:'+w0?.id);
 /* the window for it was answered (what came of it, until the request is gone) or closed without an answer (said,
    and the buttons again) */
 const an=cdS?null:ANSWERED.get({held:'held:',question:'ask:',approval:'approval:'}[w0?.kind]+w0?.id),again=an&&an.state!=='confirmed';
 const done9=()=>h('span',{cls:'did9 blk',role:'status'},plainSaid(an.message)||'Answered in the window.');
 const closed9=()=>h('span',{role:'status'},an.state==='unavailable'?plainSaid(an.message)||'Huddle could not open its window here.':'The window closed without an answer.');
 if(w0.kind==='held'){const fp=w0.from.split('/')[0],box=(w0.from.split('/')[1]||'').split('@')[0];e=[h('b',{},!box||box==='terminal'?`${fp} wrote to your agent. You hold what teammates write to your agents.`:`${fp}\u2019s agent wrote. You hold what ${fp}\u2019s agents write.`),h('q',{},marked(w0.text)),cdS?h('span',{cls:'cw9'},`Type ${cdS.code} into the window Huddle opened`):an&&!again?done9():[again?closed9():null,two9(b9('Pass it on',()=>viewAct({act:'held',id:w0.id,pass:true},'held:'+w0.id)),b9('Refuse',()=>viewAct({act:'held',id:w0.id,pass:false},'held:'+w0.id),' o'))]]}
 else if(w0.kind==='question'){const nt=h('input',{id:'anote','aria-label':`A note for ${agentName(s?.agent||'',1)}`,placeholder:'Add a note',maxlength:2000});nt.onkeydown=e=>e.stopPropagation();e=[h('b',{},`Your ${agentName(s?.agent||'',1)} asks you`),h('q',{},marked(w0.text)),cdS?h('span',{cls:'cw9'},`Type ${cdS.code} into the window Huddle opened`):an&&!again?done9():[again?closed9():null,nt,two9(b9('Approve',()=>viewAct({act:'answer',id:w0.id,approve:true,note:nt.value},'ask:'+w0.id)),b9('Deny',()=>viewAct({act:'answer',id:w0.id,approve:false,note:nt.value},'ask:'+w0.id),' o'))]]}
 else if(w0.kind==='approval'&&HUD.screens.day.refusing(w0.id))e=HUD.screens.day.refuseBox(w0);
 else if(w0.kind==='approval')e=[h('b',{},`${w0.from.split('/')[0]} asks for your approval`),h('span',{cls:'mono'},marked(String(w0.text).split('\n')[0])),cdS?[h('span',{cls:'cw9'},`Type ${cdS.code} into the window Huddle opened`),h('span',{},cdS.said||'')]:an&&!again?done9():[again?closed9():null,two9(b9(again?'Open the window again':'Open the window',()=>viewAct({act:'approval',id:w0.id},'approval:'+w0.id)),b9('Refuse',()=>HUD.screens.day.refuse(w0),' o'))]];
 else if(w0.kind==='gate')e=HUD.screens.day.gateWait(w0);
 else if(/^(hosted|halt|leftover)$/.test(w0.kind))e=HUD.screens.sess?.dayWait(w0,s)||null;
 return e}
const ABOVE=new Map;/* project|width -> sessions whose name stands above their strand: beside it, it touched something */
function project(resize){const M=$('#map'),V=$('#proj'),was=!M.hidden&&opened&&S?$('#braid')?.getBoundingClientRect():null,firstTime=!V.dataset.on,entering=V.hidden||firstTime;M.hidden=true;V.hidden=false;V.dataset.on=1;U.level='project';
 const ps=PROJ(),P=ps.find(p=>p.name===U.proj)||ps[0];U.proj=P.name;if(entering||V.dataset.p!==P.name)$('#scroll').scrollTop=0;heads();const wf=document.activeElement?.id==='wmsg'?$('#wmsg').selectionStart:-1;if($('#wmsg'))WR=$('#wmsg').value;
 const now=Date.now(),W=$('#scroll').clientWidth,sm=W<900,pad=sm?16:28,right=sm?0:U.side?404:Math.min(330,W*.235),cw=W-pad*2-right;
 const sorted=P.sessions.filter(s=>s.start>=EVE||!s.end||s.end>=EVE);/* a day does not end at midnight: a session begun the evening before (from 18:00) that runs into today is seen whole */const D0=EVE&&EVE<SINCE?EVE-(now-EVE)*.03:SINCE;const first=Math.min(now,...sorted.map(s=>Math.max(s.start,D0))),T0=Math.max(D0,first-Math.max(now-first,240000)*.032)/* as design10: the day begins a little before its first session */;const t0=mins(T0)-(T0<SINCE?1440:0),t1=mins(now);/* each name stands right beside the start of its strand, or above it where the strand starts at the left (THEME, DECISIONS 5) */const X=m=>6+((T0<SINCE&&m>t1+.5?m-1440:m)-t0)/Math.max(1,t1-t0)*(cw-(sm?14:34)),UP=ABOVE.get(P.name+'|'+W)||new Set;
 const L=order(P,sorted),n=L.length,past=(VIEW.earlier||[]).filter(e=>P.loose?!e.projects?.length:e.projects?e.projects.includes(P.name):P.sessions.some(s=>s.id===e.id)||e.person===ME||P.people.some(q=>q.name===e.person)).slice(0,60),room=$('#scroll').clientHeight-(sm?0:44+38+(P.loose?past.length?84:20:170))/* the prototype's fit, with room for what comes under the day: Earlier, or the New session row (day.js) */,ab=x=>sm||UP.has(x.id)||X(mins(Math.max(x.start,T0)))<=cw*.3,na=L.filter(ab).length,rh=sm?156:Math.max(104,Math.min(150,room/Math.max(1,n+na*.38))),k=sm?1:Math.min(1.3,rh/92),top=38,Y={},SX={};let yy=top;
 const RW=[];const cv=h('div',{id:'cv'});cv.style.width=W-pad*2+'px';cv.style.marginLeft=pad+'px';cv.style.height=(n?top+(sm?rh*n:rh*(n+na*.38)):0)+'px';
 /* a tool call of yours waiting at the gate for a teammate's yes stands at its session's end too, in words: it waits for them, not for you */
 const wait=[...(VIEW.waiting||[]),...(VIEW.gates||[]).map(g=>({...g,kind:'gate'}))];
 L.forEach((s,i)=>{const{x,inIt:in9,hostMe}=row9(s,now);const mineWait=wait.filter(w=>w.session===s.id);const extra=sm?mineWait.reduce((a,w)=>a+(w.kind==='gate'?150:w.kind==='question'?150:110),0)+Math.max(0,Math.ceil(String(s.label||'').length*12.5/Math.max(200,W-40))-1)*30:0,H9=(sm?rh+extra:ab(s)?rh*1.38:rh)+(sm?0:Math.max(0,mineWait.length-1)*118*k),yc=yy+(sm?rh*.5:ab(s)?H9-34*k-6:rh*.5);yy+=H9;Y[s.id]=yc;SX[s.id]={...x,person:s.person,start:Math.max(s.start,T0)};x.start=Math.max(s.start,T0);if(x.segs[0])x.segs[0][1]=Math.max(x.segs[0][1],T0);x.segs.forEach(g=>g[1]=Math.max(g[1],T0));
  const sx=X(mins(x.start)),late=!sm&&!ab(s),rw0=RW.push({id:s.id,y:yc,h:14*k,a:sx,b:X(mins(x.to))}),cnt=withS(s.id).length,op=()=>{if(in9){from=V.querySelector(`[data-s="${CSS.escape(s.id)}"] svg`)?.getBoundingClientRect()||null;openSession(s.id)}else{U.said1=U.said1===s.id?null:s.id;project()}},g=h('section',{cls:'sess'+(x.live?' live':''),'data-s':s.id,'aria-label':lab(s)});
  const st=small(x,sm?W-pad*2:cw,X,k),sxS=st._x0??sx;RW.at(-1).a=sxS;st.style.position='absolute';st.style.left='0';st.style.top=yc-30*k+'px';
  const where=`${agentName(s.agent)} on ${hostMe?'your':s.person+'\u2019s'} computer${s.branch?', on '+s.branch:''}`;
  const tk=(t,f)=>h('button',{cls:'tk','aria-expanded':String(U.side?.talk===s.id),on:()=>U.side?.talk===s.id&&!f?(U.side=null,project()):open9({talk:s.id})},t);/* the messages, then Write on every row of someone else's session (the prototype's); one's own rows say only their count */const meta=h('small',{cls:'meta9'},where,HUD.screens.sess?.dayWords?.(s),cnt?[', ',tk(plural(cnt,'message'))]:null,!hostMe?[', ',tk('Write',1)]:null);
  const lb=h('div',{cls:'lb'+(late?' late':'')},h('button',{cls:'nm9',on:op},lab(s)),h('p',{},marked(x.line||'')),meta,U.said1===s.id?h('small',{cls:'not9'},'You are not in this session. Huddle shows only when it ran and what it changed.'):null);
  if(late){lb.style.right=W-pad*2-sxS+(x.marks?14:12+9*k)+'px';lb.style.top=yc+'px';lb.style.width=Math.min(330,sxS-36)+'px'}else{lb.style.left='0';lb.style.top=yc-(sm?24:33*k)+'px';lb.style.width=(sm?W-pad*2:Math.min(560,cw*.6))+'px'}
  if(cnt){lb.onmouseenter=()=>cv.lit?.(withS(s.id).map(m=>String(m.id)));lb.onmouseleave=()=>cv.lit?.(U.side?.talk?withS(U.side.talk).map(m=>String(m.id)):null)}
  /* what is true now, or what waits for you, at the end of the strand */
  const b9=(t,on,o)=>h('button',{cls:'k s'+(o||''),on},t),w0=mineWait[0],rest=mineWait.slice(1).map(w=>waitFor(w,s)).filter(Boolean);let e=w0?waitFor(w0,s):null;
  if(e){/* it waits for this person: drawn by waitFor */}
  else if(w0&&w0.kind==='permission'||x.asks&&LIVE.get(s.id)){const q=[...(LIVE.get(s.id)?.items||[])].reverse().find(i=>i.event.e==='ask')?.event;const isH=LIVE.get(s.id)?.role==='host';e=[h('b',{},isH?`${agentName(s.agent,1)} waits for you`:`${agentName(s.agent,1)} waits for ${s.person}`),h('span',{cls:q?.kind==='question'?'':'mono'},marked(String(q?.shown||w0?.text||'').split('\n')[0].slice(0,120))),b9(isH?'Answer':'Open',op,isH?'':' o')]}
  else if(w0&&w0.kind==='suggestion')e=[h('b',{},`${w0.from} suggests`),h('q',{},marked(w0.text)),b9('Open',op,' o')];
  else if(hostMe&&!x.live&&READY[s.id]){const r=READY[s.id],c=CODES.get(s.id);e=c?[h('span',{},'Type the code in the window'),b9('Show the code',()=>open9({code:s.id}),' o')]:r.state==='ready'?[h('span',{},'Ready to go live'),b9('Go live',()=>{goLive(s.id).then(()=>{if(CODES.get(s.id))open9({code:s.id})})},' o')]:r.state==='open'?[h('span',{},'Open in a terminal. Type ',h('i',{cls:'mono'},'/exit'),' there to go live.'),b9('Check again',()=>{say('Checking again');refetch(0)},' o')]:[h('b',{cls:'over9'},x.doing)]}
  else{/* one who was in it and lost the link joins again */const out9=!in9||!x.live,canJoin=out9&&!s.end&&s.online&&!HUD.screens.sess?.joined?.(s.id)&&P.people.find(q=>q.me)?.may.some(m=>m.grantor===s.person&&m.right==='watch-full'&&(!m.session||m.session===lab(s)||m.session===s.id));e=[h('b',{cls:x.live?'':'over9'},x.doing),x.also&&h('span',{},x.also),x.live&&in9&&b9('Open',op,' o'),canJoin?b9('Join',()=>joinSession(s.person,s.label||s.id),' o'):HUD.screens.sess?.joined?.(s.id)?b9('Open',op,' o'):out9&&!s.end&&s.online&&s.label?b9('Ask to join',()=>open9({talk:s.id,ask:1}),' o'):null]}
  if(rest.length)e=[e,...rest].map(q=>h('div',{cls:'w9a'},q.flat(3).filter(Boolean)));const en=h('div',{cls:'en'+(rest.length?' en9m':'')},e.flat(3).filter(Boolean));if(sm){en.style.left='0';en.style.top=yc+22+'px';en.style.width=W-pad*2+'px'}else{en.style.left=cw+k*6+'px';en.style.top=yc+'px';en.style.width=right-k*6+'px'}if(w0&&w0.kind!=='gate')en.dataset.w=1;
  const ov=h('button',{cls:'over',tabindex:-1,'aria-hidden':'true',on:op});ov.style.left=sx+'px';ov.style.top=yc-16*k+'px';ov.style.width=Math.max(10,X(mins(x.to))-sx)+'px';ov.style.height=32*k+'px';g.append(st,ov,lb);if(sm||!U.side)g.append(en);cv.append(g)});
 if(n)cv.style.height=yy+'px';
 if(n){const pxm=(X(t1)-X(t0))/Math.max(1,t1-t0),step=[1,2,5,10,15,30,60,120,180,240].find(m=>m*pxm>=(sm?60:120))||240;/* a tick never says the minute that now says (a short day draws minutes wide: 05:01 and now 05:01.8 are apart) */for(let q=Math.ceil(t0/step)*step;q<Math.floor(t1)&&X(t1)-X(q)>46;q+=step)if(X(q)>=18&&X(t1)-X(q)>(sm?60:50)){const s9=h('span',{cls:'hr'},/* midnight in the evening that runs into today is named by its date, as on the Team's clock */((q%1440)+1440)%1440===0&&T0<SINCE?new Date(SINCE).toLocaleDateString('en-GB',{day:'numeric',month:'short'}):two((Math.floor(q/60)%24+24)%24)+':'+two((q%60+60)%60));s9.style.left=X(q)+'px';cv.append(s9)}const nw=h('i',{cls:sm?'nw sm':'nw'},h('b',{},hm(now)));nw.style.left=X(t1)+'px';nw.style.top='0';cv.append(nw)}
 let sd=null;if(U.side){const sx=U.side.talk?VIEW.sessions.find(s=>s.id===U.side.talk):null,cd=U.side.code?CODES.get(U.side.code):null;
  sd=h('aside',{id:'side',cls:sm?'in':''},U.side.w9?null:h('button',{id:'shut','aria-label':'Close',on:()=>{U.side=null;project()}},'Close'),
   U.side.w9?HUD.screens.write.panel({close:()=>{HUD.screens.write.close();U.side=null;project()}}):sx?[h('h2',{},lab(sx)),talkBox(sx)]:U.side.p9?HUD.screens.day.panel(P,sm):U.side.who?[h('h2',{},U.side.who),h('p',{cls:'as'},mayWords(P,P.people.find(q=>q.name===U.side.who))||'Online'),access(P,U.side.who)]:[h('h2',{},sess(U.side.code)?.label||''),cd?[h('div',{cls:'code9 mono'},cd.code),h('p',{},h('b',{},'Type this code into the window Huddle opened.')),h('p',{cls:'as'},`Nothing has started yet. The window shows the folder, that ${agentName('claude-code',1)} asks before it changes anything, and who may join. Their turns use your plan.`)]:h('p',{},'The window is closed.')])}
 const who=h('ul',{id:'who','aria-label':'People in this project'},P.people.filter(p=>!p.me).map(p=>{const li=h('li',{},h('button',{'data-w':p.name,'aria-expanded':String(U.side?.who===p.name),on:()=>U.side?.who===p.name?(U.side=null,project()):open9({who:p.name})},h('b',{},p.name),' ',mayWords(P,p)));li.style.setProperty('--who',col(p.name));return li}));who.style.padding=`0 ${pad+(!sm&&U.side?right:0)}px 0 ${pad}px`;/* the key stays left of an open panel */
 const none=h('p',{cls:'none'},P.loose&&!VIEW.projects.length?'Nothing ran here today. Start Claude Code, Codex or another agent with Huddle set up, and its sessions show here.':(()=>{const rp=VIEW.projects.find(p=>p.name===P.name)?.repos||[];return[`Nothing ran in ${P.name} today. Start an agent in ${rp.length?list(rp.map(r=>r)).replace(/ and /,' or '):'one of its folders'} and its session shows here.`,h('span',{cls:'row9'},HUD.screens.day?.startHere?h('button',{cls:'k s o',on:()=>HUD.screens.day.startHere(P)},'Start a session'):null)]})());none.style.marginLeft=pad+'px';
 const pastEl=past.length?h('section',{id:'past'},h('h2',{},'Earlier'),h('ul',{},past.map(x=>{const li=h('li',{cls:'was','data-s':x.id},h('b',{},lab(x)),h('span',{},marked(x.line?.text||'')),h('span',{},`${x.person===ME?'You':x.person}, ${dayWord(x.start)}, ${hm(x.start)} to ${hm(x.end)}`));li.style.setProperty('--who',col(x.person));return li}))):null;if(pastEl)pastEl.style.margin=`0 ${pad+(sm||!U.side?0:right)}px 0 ${pad}px`;
 const stray=wait.filter(w=>!w.session||!sess(w.session)).map(w=>[w,waitFor(w,null)]).filter(q=>q[1]);/* waits, but no strand here is its own */
 const strayEl=stray.length?h('section',{id:'stray','aria-label':'Waits for you'},stray.map(([w,e])=>h('div',{cls:'en','data-w':1},e.flat(3).filter(Boolean)))):null;if(strayEl)strayEl.style.margin=`0 ${pad}px 20px`;
 V.replaceChildren(...[who,strayEl,sm&&U.side?.w9?sd:null,n?cv:none,sm&&U.side?.w9?null:sd,pastEl].filter(Boolean))/* narrow: Write stands above the day it dims */;
 /* narrow: a row's words can be taller than the room guessed for them; each row then starts below the one before */
 if(n&&sm){let shift=0,end=12;const c0=cv.getBoundingClientRect().top,box=e=>{const r=e.getBoundingClientRect();return[r.top-c0,r.bottom-c0]};
  for(const g of cv.querySelectorAll(':scope>section.sess')){const kids=[...g.children];if(shift)for(const e of kids)e.style.top=parseFloat(e.style.top)+shift+'px';
   const top=Math.min(...kids.map(e=>box(e)[0]));const gap=end===12?18:30;if(Math.abs(top-end-gap)>.5){const d=end+gap-top;shift+=d;for(const e of kids)e.style.top=parseFloat(e.style.top)+d+'px'}
   Y[g.dataset.s]+=shift;end=Math.max(...kids.map(e=>box(e)[1]))}
  cv.style.height=end+24+'px'}
 if(n)weave(cv,X,Y,k,SX,X(t1));if(n&&!sm)HUD.screens.day?.stitch?.(cv,L,X,Y,k,mins,X(t1));
 /* the name beside its strand must touch nothing else (another name, another strand): where it would, it stands above its strand at the left, as when the strand starts there */
 if(n&&!sm){const c0=cv.getBoundingClientRect(),lbs=RW.map(r=>{const e=cv.querySelector(`section.sess[data-s="${CSS.escape(r.id)}"]>.lb`);if(!e)return null;const bs=[...e.children].map(c=>c.getBoundingClientRect()).filter(q=>q.width);if(!bs.length)return null;/* the words, not the box they may grow to */return{...r,late:e.classList.contains('late'),l:Math.min(...bs.map(q=>q.left))-c0.left,r:Math.max(...bs.map(q=>q.right))-c0.left,t:Math.min(...bs.map(q=>q.top))-c0.top,bo:Math.max(...bs.map(q=>q.bottom))-c0.top}}).filter(Boolean),hit=(a,b)=>a.l<b.r-1&&b.l<a.r-1&&a.t<b.bo-1&&b.t<a.bo-1,add=new Set;
  for(const a of lbs){if(!a.late)continue;if(lbs.some(b=>b!==a&&hit(a,b))||RW.some(r=>r.id!==a.id&&hit(a,{l:r.a-8,r:r.b+8,t:r.y-r.h,bo:r.y+r.h})))add.add(a.id)}
  if(add.size){const key=P.name+'|'+W;ABOVE.set(key,new Set([...UP,...add]));return project(resize)}}
 if(!sm&&!U.side){let end=14;/* what waits never climbs over the hours */for(const e of cv.querySelectorAll('.en')){const H9=e.offsetHeight,c=parseFloat(e.style.top),t9=Math.max(c-H9/2,end+16);e.style.top=t9+H9/2+'px';end=t9+H9}}
 V.dataset.p=P.name;if(wf>=0&&$('#wmsg')){$('#wmsg').focus({preventScroll:true});$('#wmsg').setSelectionRange(wf,wf)}
 waits();
 if(entering&&was&&U.sid){const e=V.querySelector(`[data-s="${CSS.escape(U.sid)}"] svg`),b=e?.getBoundingClientRect();if(b&&b.width)play(e,[{transformOrigin:'0 0',transform:`translate(${was.left-b.left}px,${was.top-b.top}px) scale(${was.width/b.width},${was.height/b.height})`},{transformOrigin:'0 0',transform:'none'}],{duration:640});V.querySelectorAll('#who,.hr,.nw,.lb,.en,#past,#threads,#knots').forEach(c=>play(c,[{opacity:0},{opacity:1}],{duration:380,delay:260}))}
 else if(firstTime||V.dataset.last!==P.name){cv.querySelectorAll('.sess').forEach((e,i)=>{play($('svg',e),[{clipPath:'inset(0 100% 0 0)'},{clipPath:'inset(0 -2% 0 0)'}],{duration:1100,easing:'cubic-bezier(.45,0,.2,1)'});play($('.lb',e),[{opacity:0},{opacity:1}],{duration:400,delay:60*i});play($('.en',e),[{opacity:0},{opacity:1}],{duration:320,delay:900})});
  cv.querySelectorAll('#threads .f').forEach(p=>{const q=p.getTotalLength(),at=p.getBBox().x/cw;play(p,[{strokeDasharray:q,strokeDashoffset:q},{strokeDasharray:q,strokeDashoffset:0}],{duration:520,delay:300+at*900})});play($('#knots'),[{opacity:0},{opacity:1}],{duration:300,delay:1500})}
 V.dataset.last=P.name;opened=opened||true;shown='';HUD.screens.day?.after(P,V,{W,sm,pad,right,cw});HUD.screens.write?.after?.(P,V,{W,sm,pad,right,cw});
 /* the key line keeps one line: with a panel open beside the day, "Write to them" goes first rather than wrap (it is in the panel's place then) */
 const kl=$('#who',V),wg=kl?.querySelector('.mw9go');if(wg&&U.side&&!U.side.w9&&!sm){const t0=kl.firstElementChild?.offsetTop;if(wg.offsetTop>t0+4)wg.hidden=true}}
const dayWord=ms=>{const d=new Date(ms),t=new Date();t.setHours(0,0,0,0);const days=Math.round((t-new Date(d).setHours(0,0,0,0))/86400000);return days===1?'yesterday':days<7?d.toLocaleDateString('en-GB',{weekday:'long'}):d.toLocaleDateString('en-GB',{day:'numeric',month:'long'})};
async function viewAct(a,where){try{const r=await API.viewAct(a);if(r.confirm)showCode(where,r.confirm,r.said);else{say(r.said||'Done');refetch(100)}}catch(e){alert9(e.message)}}
/* the header's one black button: things that wait for this person and are out of sight */
function waits(){const b=$('#waits');if(PLACE){b.hidden=true;return}/* another screen stands over the day: its waits are not in sight to point at */const all=[...document.querySelectorAll('#proj .en[data-w]')];const sc=$('#scroll').getBoundingClientRect();const off=all.filter(e=>{const r=e.getBoundingClientRect();return r.bottom<sc.top+40||r.top>sc.bottom-40}),nw=off.reduce((a,e)=>a+Math.max(1,e.querySelectorAll(':scope>.w9a').length),0);b.hidden=!off.length||U.level!=='project';if(off.length){b.textContent=nw===1?'One more thing waits for you':`${nw} more things wait for you`;b.onclick=()=>off[0].scrollIntoView({block:'center',behavior:still.matches?'auto':'smooth'})}}
$('#scroll').addEventListener('scroll',()=>{if(U.level==='project')waits()},{passive:true});
/* the session's turns are read for the session now open, also when a read for another was already on its way */
const loadFor=()=>loading?loading.then(load):load();
function openSession(id){U.want=null;if(U.sid!==id){U.sid=id;U.sel=null;U.selMs=null;U.fileP=null;U.pick=null;U.unfold=false;opened=false}U.level='session';draw();loadFor()}

const tick1=()=>{if(U.level==='project'||!S)return;const wt=$('.wt'),t=last();if(wt&&t.since){const s=Math.max(0,Math.floor((Date.now()-t.since)/1000));/* past ten minutes in minutes: "18:00" would read as a time of day */wt.textContent=s<600?`${Math.floor(s/60)}:${two(s%60)}`:s<5400?`for ${Math.floor(s/60)} minutes`:`for ${Math.round(s/3600)} hours`}const gl=$('.gate .left');if(gl&&S.req?.deadline){const s=Math.max(0,Math.floor((S.req.deadline-Date.now())/1000)),tot=Math.max(1,(S.req.deadline-S.req.at)/1000);gl.textContent=`${Math.floor(s/60)}:${two(s%60)} left`;gl.nextSibling.style.setProperty('--left',Math.min(1,s/tot))}const w=$('.wait');if(w&&S.req){const s=Math.max(0,Math.floor((Date.now()-S.req.at)/1000));w.textContent=`${Math.floor(s/60)}:${two(s%60)}`;w.setAttribute('aria-label','Waiting '+w.textContent)}};setInterval(tick1,1000);
$('#leave').onclick=()=>{const x9=S?.x9?.leave?.();if(x9)return x9[1]();endIt()};
$('#zoom').onclick=e=>{const z=e.target.dataset.z;if(!z)return;if(z==='team'){HUD.nav.place('team');return}if(z==='project'){PLACE=null;go('project');return}if(PLACE==='sess'&&z==='session')return;if(!U.sid){const id=zoomSid();if(!id)return;PLACE=null;openSession(id);U.latest=Date.now();if(z!=='session'&&U.sid===id&&!HUD.screens.sess?.takes?.(id)){go(z);U.latest=Date.now()}return}PLACE=null;if(U.level==='project'){from=$(`#proj [data-s="${CSS.escape(U.sid)}"] svg`)?.getBoundingClientRect()||null}go(z,z==='turn'||z==='file'?U.sel||S?.turns.at(-1)?.id:null)};
addEventListener('keydown',e=>{if(e.metaKey||e.ctrlKey||e.altKey)return;if(/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName))return;if(U.level==='session'&&S&&/^Arrow(Left|Right)$/.test(e.key)&&S.turns.length>14){setHot(Math.max(1,Math.min(S.turns.length,(hot||S.turns.length)+(e.key==='ArrowLeft'?-1:1))));e.preventDefault();return}if(U.level==='session'&&hot&&e.key==='Enter'&&document.activeElement===document.body){go('turn',hot);return}const o=['project','session','turn','file'],i=o.indexOf(U.level);if(e.key==='Escape'||e.key==='-')i&&go(o[i-1]);if((e.key==='+'||e.key==='=')&&U.sid)i<3&&go(o[i+1],U.sel||S?.turns.at(-1)?.id);if(i>1&&e.key==='ArrowLeft'&&U.sel>1)go(U.level,U.sel-1);if(i>1&&e.key==='ArrowRight'&&S&&U.sel<S.turns.length)go(U.level,U.sel+1)});
addEventListener('beforeunload',e=>{if([...LIVE.values()].some(L=>!L.ended)||[...DRAFT.values()].some(Boolean)||WR){e.preventDefault()}});
let size1='';const ro=new ResizeObserver(()=>{const k=$('#scroll').clientWidth;if(k!==size1&&VIEW){size1=k;draw(true)}size1=k});
/* what the new screens use of this file */
HUD.core={$,h,sv,say,vis,vist,marked,md,hm,two,plural,list,base,agentName,col,tint,alert9,showCode,CODES,still,play,dayWord,
 me:()=>ME,view:()=>VIEW,live:id=>{const L=LIVE.get(id);return!!L&&!L.ended},openSide:o=>open9(o),side:()=>U.side,closeSide:()=>{U.side=null;project()},proj:()=>VIEW?PROJ():[],projName:()=>U.proj,redraw,refetch,load};
HUD.nav={
 /* a place of the new screens ('start', 'team', 'computer'), or null for the project day and the session */
 place(p,o){PLACE=p;if(p)HUD.screens[p].open?.(o||{});else U.level='project';$('#scroll').scrollTop=0;draw()},
 project(name){PLACE=null;if(name)U.proj=name;U.level='project';U.side=null;$('#scroll').scrollTop=0;draw();refetch(0)},
 session(id){PLACE=null;openSession(id)},
 /* the team is known: names get their colours in the order the Team drawing shows them */
 colours(order){TEAMORDER=order||null;colours()},
 setMe(m){ME=m||ME},
 where:()=>PLACE,
 /* the session on the page now, at any of its levels */
 shown:()=>PLACE||U.level==='project'?null:U.sid};
let size0='';
document.fonts.ready.then(async()=>{let st=null;try{st=await API.state()}catch(e){}
 if(st){ME=st.me||ME;HUD.state=st}
 /* before a team too, the page hears Huddle: a restart another page or the command line asks for brings it back */
 if(st&&!st.team){PLACE='start';stream()}
 /* everyone's colour is the one of their place in the team from the first drawing on, never a guess that changes when the team is read */
 else{await Promise.all([load(),API.people().then(t=>HUD.draw.setTeam(t.people)).catch(()=>{})]);stream();if(BOOT.join)joinSession(BOOT.join.host,BOOT.join.session);HUD.screens.team.prime?.()}
 size1=$('#scroll').clientWidth;ro.observe($('#scroll'));draw()});
/* the new screens draw again when the width changes */
new ResizeObserver(()=>{const k=$('#scroll').clientWidth;if(PLACE&&size0!==''&&k!==size0)draw(true);size0=k}).observe(document.body);
HUD.back=back;HUD.settled=()=>!A.run.size&&!lay&&!document.getAnimations().some(a=>a.playState==='running');HUD.stream=()=>{if(!streamOn)stream()};
}
