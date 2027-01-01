'use strict';
/* Huddle's page: every call to Huddle on this computer goes through this file, one function per action. Each one's
   route and shapes are written down in docs/page-api.md: the routes Huddle serves (src/daemon/web.rs and web/*.rs)
   with their exact shapes, and the few the page still needs, marked as new. Where a route's answer is shaped for the
   daemon, it is read into the page's shape here, so that a change of route changes this file only. The page's token
   is read here and kept here: it goes in a header and nowhere else. */
const HUD={screens:{}};
{
const el=document.getElementById('boot'),B=JSON.parse(el.textContent);el.remove();
let TOKEN=B.token;
/* this page, and which of its saves of a draft one is (keepDraft) */
const PAGE9=[...crypto.getRandomValues(new Uint8Array(8))].map(x=>x.toString(16).padStart(2,'0')).join('');let SAVE9=0;
/* the code this page comes back with when Huddle restarts or stops and starts again: given with the token, so a page
   whose stream was not open at that moment (a busy computer) comes back all the same */
let BACK=B.back||null,KEPT=false,HEARD=false;
/* A reload (F5) brings this same page back (web.rs, again_page): as the page goes, it leaves that code, where it was and
   what it had typed in this tab's own storage (pagehide, page.js), which no other tab shares; the next document of the
   tab takes the code out at once and hands it to Huddle, and this page takes the rest out here. */
let AGAIN=null;if(B.again){try{AGAIN=JSON.parse(sessionStorage.getItem('huddle.again')||'null')}catch(e){}}
/* Until the page is drawn (ready, below) a reload that cuts it short finds this page's own code there, with what it was to come back to. */
try{if(BACK?.code)sessionStorage.setItem('huddle.again',JSON.stringify({...(AGAIN||{}),code:BACK.code,at:Date.now()}));else sessionStorage.removeItem('huddle.again')}catch(e){}
HUD.boot=Object.freeze({me:B.me||null,machine:B.machine||null,join:B.join||null,go:typeof B.go==='string'?B.go:null,again:AGAIN&&typeof AGAIN==='object'?AGAIN:null});
const HDR=()=>({'X-Huddle-Token':TOKEN});
const opts=body=>({method:body?'POST':'GET',headers:body?{...HDR(),'Content-Type':'application/json'}:HDR(),body:body?JSON.stringify(body):undefined,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
const q=o=>Object.entries(o).filter(([,v])=>v!=null&&v!=='').map(([k,v])=>`${k}=${encodeURIComponent(v)}`).join('&');
/* who hears that this page can no longer reach Huddle: the page sets it */
let lost=()=>{};
/* `said` comes as one sentence or as lines: the page says it as one text */
const one=s=>Array.isArray(s)?s.filter(Boolean).join(' '):s;
/* An answer is JSON. `{error}` is a refusal in plain words, with `refusal:{kind}` (a join told apart, invite.rs),
   `live:[...]` (the restart would end these live sessions) or `why` (a route's reason a program can read). Anything
   else is the action's own answer: `{said}`, `{confirm:{code,ticket}}` (Huddle opened its window) or
   `{restart:{code,answer}}` (Huddle starts again; the code lets this page back in). A route that answers both
   (`said` for what happened at once, `error` for the part that needs the window and could not) is not a refusal. */
async function call(path,body){/* (the page's own reading, and a read that waits for news, are no answer to a press: with them the dot under what was pressed ran on for as long as a live session was open) */const end=/^\/api\/(feed|front)\b|[?&]wait=/.test(path)?null:HUD.kit?.sent?.();try{return await call0(path,body)}finally{end?.()}}
async function call0(path,body){let r;const sent=TOKEN;try{r=await fetch(path,opts(body))}catch(e){throw new Error('Huddle on this machine is not responding.')}
 /* a request sent with the token from before a restart, answered after the page came back, says nothing of now */
 if(r.status===403){if(sent===TOKEN)lost(403);throw new Error('This page can no longer reach Huddle.')}
 if(r.status===404){const e=new Error('This version of Huddle doesn\u2019t support that yet.');e.why='missing';throw e}
 if(!r.ok)throw new Error(`Request failed (${r.status}).`);
 const j=await r.json();
 if(j&&j.restart&&j.restart.code)expect(j.restart);
 if(j&&j.said!=null)j.said=one(j.said);
 /* a computer without a screen: the person's passkey answers on the relay's page, in the window's place (passkey.js) */
 for(const k of['confirm','window'])if(j&&j[k]?.passkey){const r=await INSTEAD(j[k].passkey);delete j[k];j.said=r.said;if(j.words!=null)j.words=r.said;return j}
 if(j&&j.error&&!j.said&&!j.confirm){const coded=j.ok===false&&j.words/* (working together: `error` is the code, `words` what a person reads) */,e=new Error(coded?j.words:j.error);e.why=coded?j.error:j.refusal?.kind||(j.live?'live':null)||j.why||null;e.data=j;throw e}return j}
let INSTEAD=async()=>{throw new Error('Passkey confirmation required\u2014reload the page and try again.')};
const ANSWERS=new Map();
function expect(r){ANSWERS.set(r.code,{answer:r.answer,id:r.id})}
const get=(p,o)=>call(o?p+'?'+q(o):p),post=(p,b)=>call(p,b||{});
/* a route the page reads only for more detail: when this Huddle has no such route yet, the page goes on without it */
const maybe=p=>p.catch(e=>{if(e.why==='missing')return null;throw e});

/* ---- reading Huddle's shapes into the page's ---- */
const DAY=86400000;
/* local midnight of the day `ms` is in: days are this browser's days, which are this computer's */
const midnight=ms=>{const d=new Date(ms);d.setHours(0,0,0,0);return d.getTime()};
/* "name (short key)" as verify.rs shows a computer */
const nameKey=s=>{const m=/^(.*) \(([^()]*)\)$/.exec(String(s));return m?{machine:m[1],key:m[2]}:{machine:String(s),key:''}};
/* how long a computer takes to answer, in ms, rounded so that it stays calm: 0 is under 5; null is not known */
const rtt9=n=>n==null?null:n<5?0:n<100?Math.round(n/5)*5:Math.round(n/10)*10;
/* GET /api/people: people and their computers, as the screens read them */
function people(r){const ps=(r.people||[]).map(p=>{const st=p.keys||null;
  const machines=(p.computers||[]).filter(c=>c.active!==false).map(c=>({name:c.machine,key:c.key,joined:c.joined||null,by:c.let_in_by?.person||null,by_machine:c.let_in_by?.machine||null,online:!!c.online,since:c.online?null:(c.last_seen||null),seen:c.last_seen||null,via:c.link||null,lastVia:c.last_link||null,rtt:rtt9(c.rtt_ms),here:!!c.me,older:!!c.older,came:c.came_by||null,invite:c.invite||null,
   /* compared, per computer, where Huddle says so; else from the person's status: all of them, none, or not known */
   compared:typeof c.compared==='boolean'?c.compared:st==='verified'?true:st==='unverified'?false:null}));
  const gone=(p.computers||[]).filter(c=>c.active===false).map(c=>({name:c.machine,removed:c.removed_at||null}));
  const removedAt=p.removed?Math.max(0,...(p.computers||[]).map(c=>c.removed_at||0))||null:null;
  /* every computer of theirs left by itself: they left; else someone took them out */
  const left=!!p.removed&&(p.computers||[]).length>0&&(p.computers||[]).every(c=>c.left);
  /* who took them out, as their computers say (the latest one taken out) */const outBy=left?null:[...(p.computers||[])].filter(c=>c.out_by).sort((a,b)=>(b.removed_at||0)-(a.removed_at||0))[0]?.out_by||null;
  /* how they came in: with the first computer's invite (four words, or the team link) */const first=[...machines].sort((a,b)=>(a.joined||0)-(b.joined||0))[0];
  return{name:p.person,me:!!p.me,joined:p.joined||null,by:p.let_in_by||null,came:first?.came||null,invites:machines.map(m=>m.invite).filter(Boolean),removed:p.removed?(removedAt||true):null,left,outBy,online:!!p.online,keys:st,machines,gone}});
 return{name:r.team,me:r.me,machine:r.machine,since:Math.min(...ps.map(p=>p.joined||Infinity)),people:ps,/* the invitations nobody has used (null from an older Huddle, which does not say) */invites:Array.isArray(r.invites)?r.invites:null}}
/* What `huddle doctor` says to do, as the page can do it: the setup it names is connecting again, here; any other
   command is left out, since the page never sends a person to a terminal. */
const todo=(t,agent=true)=>!t?null:/`huddle setup/.test(t)?(agent?'Reconnect it here to finish':null):/`/.test(t)?null:t;
/* GET /api/agents: each agent found here; the days with sessions, counted on this computer's days */
const LABEL={claude:'claude-code'};
function agents(r){const since=r.since||Date.now()-14*DAY,from=midnight(Date.now())-13*DAY;
 const out=(r.agents||[]).map(a=>{const ss=(a.sessions||[]).filter(t=>t>=from),days=Array(14).fill(0);for(const t of ss){const i=Math.round((midnight(t)-from)/DAY);if(i>=0&&i<14)days[i]++}
  const pr=a.problems||[];return{id:a.id,kind:LABEL[a.id]||a.id,name:a.name,hint:a.hint||null,state:!a.connected?'found':a.finished?'connected':'unfinished',problems:pr,
   note:a.connected&&!a.finished&&pr.length?[pr[0].what.replace(/^./,c=>c.toUpperCase())+': '+pr[0].detail,todo(pr[0].todo)].filter(Boolean).join('. ').replace(/\.\./g,'.'):null,files:[],sessions:ss,days,spans:a.spans||[],connected_at:a.connected_at||null,last_hook:a.last_hook||null,open:a.open??null,health:a.health||null}});
 for(const n of r.not_found||[])out.push({id:typeof n==='string'?n:n.id||n.name,name:typeof n==='string'?n:n.name||n.id,looked:typeof n==='string'?null:n.looked||null,state:'missing',days:[],sessions:[],files:[],problems:[]});
 return{agents:out,service:!!r.service,byUp:!!r.workspace,since,days_from:from}}
/* GET /api/settings: the values by the keys `huddle config` uses */
function settings(r){const v=r.values||{},ppl={};for(const[k,x]of Object.entries(v))if(k.startsWith('inbound.people.')&&x)ppl[k.slice(15)]=x;
 /* what of each project reaches this computer's screen (notify.projects.<name>.<what>): only projects someone chose for */
 const npj={};for(const[k,x]of Object.entries(v)){const m=/^notify\.projects\.([^.]+)\.(\w+)$/.exec(k);if(m)(npj[m[1]]||(npj[m[1]]={}))[m[2]]=x}
 return{inbound:v['inbound.default']||'hold',inbound_people:ppl,share_paths:!!v.share_paths,share_unmanaged:!!v.share_unmanaged,activity_capture:v['activity.capture']!==false,lan:!!v.lan,
  grants_max_hours:v['grants.max_hours']??8,notify_show:v['notify.show']||'names',quiet_until:v['notify.quiet_until']||0,tell_quiet:!!v['notify.tell_quiet'],notify_finished:!!v['notify.finished'],notify_projects:npj,activity_keep_days:v['activity.keep_days']??14,max_events:v['activity.max_events']??50000,overlap_minutes:v['activity.overlap_minutes']??120,history_keep_days:v['history.keep_days']??30,
  port:v.port||null,debug_log:!!v.debug_log,guide_seen:v.guide_seen!==false,tray:r.menu_bar?!!v.tray:null,pending:r.pending_restart||[],warning:r.warning||null,file:r.file||null,defaults:r.defaults||{}}}
/* GET /api/health: the checks of `huddle doctor`, by section */
function health(r){const checks=[];(r.sections||[]).forEach((s,si)=>(s.checks||[]).forEach((c,ci)=>checks.push({id:`${si}.${ci}`,section:s.title,title:c.what,detail:c.detail||'',todo:todo(c.todo,/claude|codex|gemini|hook|agent|MCP/i.test(s.title+' '+c.what)),state:c.state})));
 const rep=r.repairs||[];for(const x of rep){const c=x.id==='agents'?checks.find(c=>c.state==='problem'&&/claude|codex|gemini|hook|agent/i.test(c.section+' '+c.title)):x.id==='gate'?checks.find(c=>c.state==='problem'&&/gate/i.test(c.section+' '+c.title)):null;if(c){c.fix=x.id;c.fix_label=x.id==='agents'?'Reconnect':'Repair rules';c.window=!!x.window}}
 return{at:r.at,checks,sections:r.sections||[],report:r.report||'',repairs:rep}}
/* GET /api/projects with GET /api/gate: each project with its people as names, who is not in yet, and its rules */
function projects(r,g){const pol=new Map((g?.policies||[]).map(p=>[p.project,p]));
 return{projects:(r.projects||[]).map(p=>{const gp=pol.get(p.id);return{id:p.id,name:p.name,owner:p.owner,mine:p.mine,admins:p.admins||[],people:Object.keys(p.people||{}),machines:p.people||{},repos:p.repos||[],keys:p.keys||{},
   waiting:(p.left_out||[]).map(x=>{const[person,machine]=String(x).split('/');return{person,machine}}),gate:gp?{rules:gp.rules,approvers:gp.approvers,wait_s:gp.wait_secs}:null}}),
  gate_here:g?!!g.on:null,repos_seen:r.repos_seen_here||[]}}
/* GET /api/rights: every grant given or got; the screens read one person's */
/* On a computer without a screen, once its person has a passkey, what Huddle's window confirms elsewhere goes to the
   team relay's confirm page instead (passkey.js sets this once; it opens that page inside the click). `pk(ask)` is
   that route's answer, or null where a passkey does not confirm it. */
let PK=null;const pk=ask=>PK?PK(ask):null;
function rightsOf(all,person){const live=(all||[]).filter(x=>x.state==='live');const g=x=>({grant:x.id,right:x.right,project:x.project,session:x.label||x.session||null,until:x.expires_at,issued:x.issued_at,to:x.to||[],watching:x.watching||[]});
 return{gave:live.filter(x=>x.mine&&x.grantee===person).map(g),got:live.filter(x=>!x.mine&&x.grantor===person).map(g)}}

HUD.api={
 onLost:f=>{lost=f},
 /* as the page goes (a reload, or the tab closed): the code it comes back with, with `rec`, for the next document of
    this tab only; Huddle takes it once, while it still knows this page */
 /* (a page already on its way out may still finish drawing: what it left for the next one stays) */
 ready(){if(KEPT)return;try{sessionStorage.removeItem('huddle.again')}catch(e){}},
 keep(rec){KEPT=true;if(!BACK?.code)return;try{sessionStorage.setItem('huddle.again',JSON.stringify({...rec,code:BACK.code,at:Date.now()}))}catch(e){}},
 events:async()=>{const r=await fetch('/events',{headers:HDR(),cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});if(r.ok)HEARD=true;return r},
 /* A page brought back by a reload, which Huddle refused before it ever heard it: a request of an earlier reload was read
    after this page's own and another page was made for it (web.rs, Page::came). Loaded once more, this tab gets that one. */
 late(){if(!B.again||HEARD||KEPT||!BACK?.code)return false;HUD.api.keep(AGAIN||{});location.reload();return true},
 /* After a restart: the code from `{restart:{code,id,answer}}` lets this page in again, with a new token. No token
    is sent: the old one died with the old Huddle. The code's id goes first, and the code only to a server that says
    the answer this page was given for it: a program that took the port in the gap never learns the code. */
 async resume(bye){if(!bye?.code)bye=BACK;const code=bye?.code;if(!code)return false;const want=bye.answer||ANSWERS.get(code)?.answer,id=bye.id||ANSWERS.get(code)?.id;if(!want||!id)return false;
  const ask=async b=>{try{const r=await fetch('/resume',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b),cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});return r.ok?await r.json().catch(()=>null):null}catch(e){return null}};
  const k=await ask({id});if(!k||k.answer!==want)return false;
  const j=await ask({code});if(!j||!j.token||j.answer!==want)return false;ANSWERS.delete(code);TOKEN=j.token;BACK=j.back||null;if(j.me)HUD.resumedAs={me:j.me,machine:j.machine||null};return true},
 expectRestart:bye=>{if(bye?.code)expect(bye)},
 /* true: Huddle answers this page; 'refused': Huddle answers, not to this page's token (it started again);
    'other': another program answers at this page's address (it took the port while Huddle was stopped) */
 async alive(ms){const sent=TOKEN;try{const r=await fetch('/api/team',ms?{...opts(),signal:AbortSignal.timeout(ms)}:opts());if(!/default-src 'none'.*frame-ancestors 'none'/.test(r.headers.get('content-security-policy')||''))return'other';return r.ok?true:r.status===403?(sent===TOKEN?'refused':true):false}catch(e){return false}},

 /* ---- this computer and the team ---- */
 /* What the page knows at once: GET /api/team, and in a team GET /api/people; the login service from GET /api/agents.
    The operating system is the browser's: the page runs on this computer. */
 /* `quick`: the agents as last read, since asking them may take a second */
 async state(quick){/* (a team known already: its people are asked with it, one wait instead of two) */const ask=()=>[get('/api/people').catch(()=>null),quick&&HUD.state?.agentsFound?null:get('/api/agents').catch(()=>null)],early=HUD.state?.team?ask():null,t=await get('/api/team');const ua=navigator.userAgentData?.platform||navigator.platform||'',os=t.os||(/mac/i.test(ua)?'mac':/win/i.test(ua)?'windows':'linux');
  const st={me:t.me||null,machine:t.machine||null,suggest:t.default_name||'',team:t.team?{...t.team}:null,removed:t.removed||null,people:[],mine:[],os,app:t.app??null,version:t.version||null,
   relay:t.team?.relay||null,
   /* the relay choices this Huddle takes (the relay work adds them); none listed: it takes no choice, and the page asks none */
   relays:Array.isArray(t.relay_choices)?t.relay_choices:null,
   /* an address of this computer teammates may reach it at, to offer for a relay here */
   relayAddress:t.relay_address||null,relayAddresses:Array.isArray(t.relay_addresses)?t.relay_addresses:[],relayPort:t.relay_port||null,window:t.window||null};
  const[p,a]=await Promise.all(early||(st.team?ask():[null,quick&&HUD.state?.agentsFound?null:get('/api/agents').catch(()=>null)]));
  if(p&&st.team){const P=people(p);st.people=P.people.filter(x=>!x.removed).map(x=>x.name);st.mine=(P.people.find(x=>x.me)?.machines||[]).map(m=>m.name);st.team.since=P.since}
  if(a){st.service=!!a.service;/* the agents connected here, by name: the page offers no setup for those */st.agentsOn=(a.agents||[]).filter(x=>x.connected).map(x=>x.name);/* and every agent found here, by id */st.agentsFound=(a.agents||[]).map(x=>x.id);/* how a new session asks, unless another way is chosen */st.mode=a.mode||'default'}
  else if(HUD.state)Object.assign(st,{service:HUD.state.service,agentsOn:HUD.state.agentsOn,agentsFound:HUD.state.agentsFound,mode:HUD.state.mode});
  return st},
 people:async()=>people(await get('/api/people')),
 /* the team as Huddle has it now (GET /api/team's team): its relay, and whether this computer reaches it, change while a page is open */
 teamNow:async()=>(await get('/api/team')).team||null,
 /* starting and joining answer once this computer is in the team; leaving, and changing from one team to another,
    restart Huddle: the answer then carries {restart:{code,answer}} */
 createTeam:(team,person,end_live,relay)=>post('/api/team/start',relay?{name:team,person,end_live:!!end_live,relay}:{name:team,person,end_live:!!end_live}),
 readLink:text=>post('/api/team/read',{link:text}),
 peekWords:text=>post('/api/team/peek',{link:text}),
 joinTeam:(text,person,leave,end_live,machine)=>post('/api/team/join',{link:text,person:person||undefined,machine:machine||undefined,leave:!!leave,end_live:!!end_live}),
 leaveTeam:(force,end_live)=>post('/api/team/leave',{force:!!force,end_live:!!end_live}),
 link:renew=>post('/api/team/link',{new:!!renew}),
 /* the way in (journey/CONTRACT.md): start a session with someone, an invitation into it, and opening one */
 invitedStart:ticket=>get('/api/invited/start',ticket?{ticket}:undefined),
 invitedBegin:(folder,may,reach,person,remote)=>post('/api/invited/start',{folder,may,reach,person,...remote?{remote}:{}}),
 invitedList:session=>get('/api/invited',{session}),
 invitedText:id=>get('/api/invited/text',{id}),
 invitedMake:(session,may)=>post('/api/invited/make',{session,may}),
 invitedBack:id=>post('/api/invited/back',{id}),
 invitedRead:text=>post('/api/invited/read',{text}),
 invitedJoin:(text,person)=>post('/api/invited/join',{text,person}),
 invite:(me,hours)=>(me&&pk({invite_me:{hours}}))||post('/api/team/words',{me:!!me,hours}),
 /* a person, or one computer of theirs */
 takeBack:id=>post('/api/team/back',{id}),
 removeFromTeam:(person,machine)=>pk({remove:{who:machine?`${person}/${machine}`:person}})||post('/api/people/remove',{who:machine?`${person}/${machine}`:person}),
 /* the twelve words, and the computers they cover */
 async keys(person){const v=await get('/api/people/words',{person});return{words:v.words,digest:v.digest,status:v.status,legacy:!!v.legacy,mine:(v.mine||[]).map(nameKey),theirs:(v.theirs||[]).map(nameKey)}},
 /* the window is for the words shown: the digest they came from goes with it */
 compare:(person,digest)=>pk({verify:{person,digest}})||post('/api/people/compare',{person,digest}),
 forget:person=>post('/api/people/forget',{person}),
 /* each person's 13 days before today, and when you were in one session together: NEW, GET /api/team/days */
 days:()=>maybe(get('/api/team/days')),
 /* the project day's account (feed.js): the activity log's events after a cursor, `since` for the first ask (web/feed.rs); an older Huddle answers null */
 feed:(after,since)=>maybe(get('/api/feed',{after,since})),
 /* what a day or a week of one project came to (sum.js): GET /api/sum, `from` and `to` this browser's days */
 sum:(scope,from,to)=>maybe(get('/api/sum',{...(typeof scope==='string'?{project:scope}:scope),from,to})),
 /* finding something again in what this computer keeps (search.js): GET /api/search (web/search.rs); null from an older Huddle */
 search:o=>maybe(get('/api/search',o||{})),
 /* places (parts.js): GET /api/find, /api/folder, /api/away, /api/theirs (web/parts.rs); an older Huddle answers null */
 places:(route,o)=>/^(find|folder|away|theirs)$/.test(route)?maybe(get('/api/'+route,o||{})):Promise.resolve(null),

 /* ---- rights ---- */
 /* given and got, with what the giving sentence offers: the longest a grant may last, the projects shared, your
    sessions in them, and how this person's messages reach you */
 async rights(person){const[all,s,pr,v,ac]=await Promise.all([get('/api/rights'),get('/api/settings'),get('/api/projects'),get('/api/view',{since:midnight(Date.now())}),get('/api/access',{person}).catch(()=>null)]);const who=ac?.people?.find(p=>p.person===person);
  const R=rightsOf(all,person),S=settings(s),mine=pr.me||HUD.state?.me||HUD.boot.me,shared=(pr.projects||[]).filter(p=>p.people&&p.people[person]&&p.people[mine]!==undefined).map(p=>p.name);
  return{...R,max_hours:S.grants_max_hours,projects:shared,sessions:(v.view?.sessions||[]).filter(x=>x.mine).map(x=>({id:x.id,label:x.label,project:x.projects?.[0]||null})),inbound:S.inbound_people[person]||S.inbound,inbound_default:S.inbound,inbound_own:!!S.inbound_people[person],why_not:who&&!who.can_give?who.why_not?.words||null:null}},
 /* several rights of one person over a project, in one window that names each */
 grants:(to,rights,project,minutes,session)=>post('/api/rights/give',{to,rights,project,minutes,...(session?{session}:{})}),
 grant:(to,right,project,minutes,session)=>pk({grant:session?{to,right,session,project:project||undefined,minutes}:{to,right,project,minutes}})||post('/api/rights/give',session?{to,right,session,project:project||undefined,minutes}:{to,right,project,minutes}),
 /* rights and checks (src/daemon/web/rights.rs, docs/page-api.md "Rights and checks"): everything given and got, live
    and ended, each teammate with whether a right can be given now and why not, their messages here, the windows left,
    and the sessions a right can be given over; `person` keeps it to one teammate */
 access:person=>get('/api/access',person?{person}:null),
 /* this computer's key and the team's, for a relay server of the team's own */
 relayKeys:()=>get('/api/keys'),
 /* `huddle doctor --peer`: reach one person's computers now (takes up to a few seconds per computer) */
 reach:person=>get('/api/reach',{person}),
 /* the report `huddle doctor --report` writes, with what was taken out of it; the page saves it itself */
 report:()=>get('/api/report'),
 /* what taking a repository out of a project, or ending it, drops of the rules before an agent acts */
 loosens:(project,repo,end)=>get('/api/projects/loosens',{project,repo,end:end?1:null}),
 revokeEverything:()=>post('/api/rights/take',{all:true}),
 revoke:grant=>post('/api/rights/take',{grant}),
 drop:grant=>post('/api/rights/take',{grant}),
 revokeAll:person=>post('/api/rights/take',{to:person}),
 inbound:(person,policy)=>post('/api/settings',{changes:{[person?`inbound.people.${person}`:'inbound.default']:policy}}),

 /* ---- this computer ---- */
 /* the agents, the settings, the folders and what is kept, read together */
 async computer(again){const[a,s,f,hs,t,p,rc]=await Promise.all([get('/api/agents',again?{again:1}:undefined),get('/api/settings'),get('/api/folders'),get('/api/history').catch(()=>null),get('/api/team'),get('/api/people').catch(()=>null),get('/api/record/rows',{days:1}).catch(()=>null)]);
  const A=agents(a),S=settings(s),P=p?people(p).people.filter(x=>!x.removed):null,mine=P?P.find(x=>x.me)?.machines.find(m=>m.here):null;
  return{machine:t.machine,team:t.team?.name||null,key:mine?.key||null,version:t.version||null,service:A.service,byUp:A.byUp,agents:A.agents,days_from:A.days_from,settings:{...S,folders_off:f.off||[]},
   folders_seen:f.sessions_ran_in||[],record:rc?{since:rc.since||null,count:rc.count||0}:null,people:P?{n:P.length,here:P.filter(x=>x.online).length}:null,
   /* how this computer reaches each other computer of the team now: directly, through the relay, or not (offline) */
   net:P?P.flatMap(x=>x.machines.filter(m=>!m.here).map(m=>({person:x.name,machine:m.name,online:m.online,via:m.via,lastVia:m.lastVia,rtt:m.rtt,since:m.since,compared:m.compared}))):[],folders_ran:f.ran||null,history:hs,history_bytes:hs?(hs.db_bytes||0)+(hs.snapshot_bytes||0):null}},
 /* the files connecting each agent found here would change, by a dry run: {id: [line]} */
 agentFiles:async()=>(await get('/api/agents/files')).files||{},
 connectAgents:(ids,service)=>post('/api/agents',service==null?{connect:ids}:{connect:ids,service:!!service}),
 disconnectAgents:ids=>post('/api/agents',{disconnect:ids}),
 serviceOff:()=>post('/api/agents',{service:false}),
 uninstall:()=>post('/api/agents/take-off',{}),
 historyClear:()=>post('/api/history/clear',{}),
 setting:(key,value,end_live)=>post('/api/settings',{changes:{[key]:value},end_live:!!end_live}),
 /* what of one project reaches this computer's screen, as chosen here (config.rs, ProjectNotify; no entry: the defaults) */
 async projectNotify(name){const S=settings(await get('/api/settings'));return{waits:true,finished:false,asks:true,answers:true,mute:false,quiet_from:'',quiet_to:'',...(S.notify_projects[name]||{}),show:S.notify_show,quiet_until:S.quiet_until}},
 folderOff:(path,end_live)=>post('/api/folders',{folder:path,off:true,end_live:!!end_live}),
 folderOn:(path,end_live)=>post('/api/folders',{folder:path,off:false,end_live:!!end_live}),
 /* health runs when it is read; asking again runs it again */
 doctor:async peer=>health(await get('/api/health',peer?{peer}:null)),
 /* while the checks run: {done, all, now}, or {} */
 /* (read by itself every moment while the checks run: no press asked it, so none is marked as working for it) */healthProgress:()=>call0('/api/health/progress'),
 /* while agents are being connected: {claude:'in',codex:'write',cursor:'turn',gemini:'waits'}, or 'read', 'not' */
 connectProgress:()=>get('/api/agents/progress'),
 fix:id=>post('/api/health/repair',{repairs:[id]}),
 /* the relay the team goes through: {kind:'own',url}, {kind:'here',address} or {kind:'none'}; the test is NEW */
 relay:(relay,end_live)=>(relay?.kind!=='here'&&pk({relay:relay?.kind==='own'?{url:relay.url,relay}:{url:null,relay}}))||post('/api/relay',relay?.kind==='own'?{url:relay.url,relay,end_live:!!end_live}:{url:null,relay,end_live:!!end_live}),
 relayTest:url=>post('/api/relay/test',{url}),
 /* the record of approvals: rows to read are NEW (GET /api/record/rows); a copy is the bundle `huddle approvals
    export` writes, saved by the page as a file */
 approvals:days=>maybe(get('/api/record/rows',{days})),
 approvalsSince:since=>maybe(get('/api/record/rows',{since})),
 approvalsExport:redact=>get('/api/record',redact?{redact:1}:null),
 approvalsCheck:copy=>post('/api/record/check',{copy,strict:false}),
 licence:()=>maybe(get('/api/licence')),

 /* ---- projects ---- */
 async projects(){const[p,g]=await Promise.all([get('/api/projects'),get('/api/gate').catch(()=>null)]);return projects(p,g)},
 projectCreate:(name,repos,people)=>post('/api/projects/create',{name,repos:repos||[],people:people||[]}),
 projectAdd:(name,person)=>pk({project:{project:name,add:[person]}})||post('/api/projects/change',{project:name,add:[person]}),
 projectRemove:(name,person)=>post('/api/projects/change',{project:name,remove:[person]}),
 /* a person already in it: adding them again lets in their computers that are not */
 projectLet:(name,person)=>pk({project:{project:name,add:[person]}})||post('/api/projects/change',{project:name,add:[person]}),
 projectAdmin:(name,person,on)=>(on&&pk({project:{project:name,add_admins:[person]}}))||post('/api/projects/change',on?{project:name,add_admins:[person]}:{project:name,remove_admins:[person]}),
 projectRepo:(name,repo,on)=>(on&&pk({project:{project:name,add_repos:[repo]}}))||post('/api/projects/change',on?{project:name,add_repos:[repo]}:{project:name,remove_repos:[repo]}),
 projectEnd:name=>post('/api/projects/change',{project:name,archive:true}),
 gateSet:(project,rules,approvers,wait_secs)=>post('/api/gate/set',{project,rules,approvers,wait_secs}),
 gateClear:project=>post('/api/gate/clear',{project}),
 gateHere:on=>post(on?'/api/gate/on':'/api/gate/off',{}),
 folders:async()=>{const f=await get('/api/folders');return{off:f.off||[],seen:f.sessions_ran_in||[],ran:f.ran||null}},
 startNew:(folder,mode)=>post('/api/sessions/new',mode?{folder,mode}:{folder}),
 /* "Check it": the folder as the session would start in it and its repository, or why it cannot (web/folder.rs) */
 folderCheck:(folder,remote)=>get('/api/folders/check',{folder,...remote?{remote}:{}}),
 refuse:(id,note)=>post('/api/approvals/refuse',{request:id,note:note||''}),

 /* ---- writing to many, and all held messages at once (src/daemon/web/write.rs; shapes in docs/page-api.md) ---- */
 /* a choice of whom to write to: {kind:'session',session} (a key from writeTo), {kind:'person',person},
    {kind:'project',project} or {kind:'everyone'}; the page never shows or builds an address */
 writeTo:()=>get('/api/write/to'),
 /* who would get it and what would happen at each, before sending; changes nothing. files: [{name, bytes}] */
 writeCheck:(to,o={})=>post('/api/write/check',{to,notify:!!o.notify,fyi:!!o.fyi,files:o.files||[],reply_to:o.reply||null}),
 /* one message to each session the choices reach; with reply and no choices, an answer to whoever wrote that
    message. files: [{name, content}] read by the browser from files the person chose */
 writeSend:(to,body,o={})=>post('/api/write/send',{to,body,notify:!!o.notify,fyi:!!o.fyi,reply_to:o.reply||null,files:o.files||[],place:o.place||null}),
 /* what this person and one teammate wrote to each other, both sides, with where each is */
 writeBetween:person=>get('/api/write/between',{person}),
 /* one session's conversation, as far back as this computer keeps messages */
 writeTalk:(session,addr)=>get('/api/write/talk',addr?{session,addr}:{session}),
 /* what has happened since to messages this person sent */
 writeSent:ids=>get('/api/write/sent',{ids:ids.join(',')}),
 /* every held message, whole */
 heldList:()=>get('/api/write/held'),
 /* all held messages (or those named): passed on through one window ({confirm, count}), or refused at once ({said, refused, ids}) */
 held:(pass,ids)=>post('/api/write/held',{pass:!!pass,ids:ids||[]}),
 /* held messages refused since `since` (default: the last 7 days), and what refused them */
 refused:since=>get('/api/write/refused',since?{since}:{}),
 /* the person saw a message that asked to be shown on their screen, or was written to them */
 seen:id=>post('/api/write/seen',{id}),
 /* a page of the person's drew these messages written to them: their writers hear it once */
 writeShown:ids=>post('/api/write/shown',{ids}),

 /* ---- passkeys (src/daemon/passkeys.rs): on a computer without a screen, the team relay's page confirms with a
    passkey what a window confirms elsewhere; on a computer with a screen, a window binds a teammate's passkey ---- */
 passkeys:()=>get('/api/passkey/state'),
 passkeyInstead:f=>{INSTEAD=f},
 passkeyBegin:(body,opener)=>post('/api/passkey/begin',{...body,opener}),
 passkeyFinish:(nonce,assertion)=>post('/api/passkey/finish',{nonce,assertion}),
 passkeyRegister:opener=>post('/api/passkey/register/begin',{opener}),
 passkeyRegistered:(nonce,record,assertion)=>post('/api/passkey/register/finish',{nonce,record,assertion}),
 passkeyBind:ask=>post('/api/passkey/bind',{ask}),
 passkeyKind:endpoint=>post('/api/passkey/kind',{endpoint}),
 passkeyRemove:credential=>post('/api/passkey/remove',{credential}),
 passkeyScreen:()=>post('/api/passkey/screen',{}),
 /* set once, by passkey.js */
 passkeyRoute:f=>{if(!PK&&typeof f==='function')PK=f},

 /* ---- routes the session drawing uses (src/daemon/web.rs), unchanged ---- */
 view:(since,session)=>get('/api/view',{since,session}),
 diff:(session,turn,path,whole)=>get('/api/diff',{session,turn,path,whole:whole?1:0}),
 confirm:ticket=>get('/api/confirm',{ticket}),
 inboundRule:async()=>settings(await get('/api/settings')),
 act:(session,action)=>post('/api/act',{session,action}),
 viewAct:action=>(action?.act==='approval'&&pk({request:action.id}))||post('/api/view-act',{action}),
 /* when a guest's time runs out (longer.js): until when, and letting them go on, saying not now, or asking */
 longer:session=>get('/api/longer',{session}),goOn:(session,what,person)=>post('/api/longer',{session,what,person}),
 /* approving with the one who knows (approve.js): who answers a session's risky calls, and handing or taking it back */
 approveState:session=>get('/api/approve',{session}),hand:(session,to)=>post('/api/approve/hand',{session,to}),unhand:session=>post('/api/approve/unhand',{session}),
 goLive:(session,from_now)=>post('/api/start',{session,from_now}),
 bind:session=>post('/api/bind',{session}),
 joinSession:(host,session)=>post('/api/join',{host,session}),
 /* what was told after number `after` */foryou:after=>get('/api/foryou',{after}),
 front:(front,place,keys)=>post('/api/front',{front,place,keys}),
 /* what was typed in a session's box and not sent, held in the memory of Huddle on this computer (src/daemon/web/drafts.rs) */
 drafts:()=>get('/api/drafts'),
 /* (each save says which it is of this page's: Huddle passes over one that comes after a later one) */keepDraft:(session,text)=>post('/api/drafts',{session,text,page:PAGE9,n:++SAVE9}),
 /* the same as the page goes: sent with keepalive, so that it arrives after the page is gone (no answer is read) */
 /* the record of a session kept on this computer, and a decision written down in it (record9.js); goodbye as the page goes, with keepalive */
 record9:session=>get('/api/record9',{session}),decide9:(session,text)=>post('/api/record9/decide',{session,text}),
 bye:()=>{try{fetch('/api/bye',{...opts({}),keepalive:true}).catch(()=>{})}catch(e){}},
 keepDraftNow:(session,text)=>{try{fetch('/api/drafts',{...opts({session,text,page:PAGE9,n:++SAVE9}),keepalive:true}).catch(()=>{})}catch(e){}},

 /* ---- sessions that are not live (src/daemon/web/follow.rs) ---- */
 /* what is hosted here, this computer's join, halts and processes left over; waits up to `wait` s for news */
 hosting:(after,wait)=>get('/api/hosting',{after,wait}),
 host:session=>post('/api/host',{session}),
 hostEnd:session=>post('/api/host/end',{session}),
 hostCopy:code=>post('/api/host/copy',{code}),
 hostDrop:code=>post('/api/host/drop',{code}),
 hostPass:(session,person,minutes)=>post('/api/host/pass',{session,person,minutes}),
 hostTake:(session,revoke)=>post('/api/host/take',{session,revoke:!!revoke}),
 letToolsRun:session=>post('/api/resume',{session}),
 leftoverEnd:session=>post('/api/leftover/end',{session}),
 follow:(person,session,cur,wait)=>get('/api/follow',{person,session,events:cur?.events||0,content:cur?.content||0,wait}),
 followStop:()=>post('/api/follow/stop',{}),
 suggest:(text,role,session)=>post('/api/guest/suggest',{text,role:role||'suggest',session}),
 guestLeave:()=>post('/api/guest/leave',{}),
 /* ---- writing together in a live session (src/daemon/writing.rs): the boxes shown in it, and changes to them ---- */
 writingGet:session=>get('/api/writing',{session}),
 writing:body=>post('/api/writing',body),
 /* pointing at a line, following a person's view (src/daemon/point.rs) */
 pointGet:session=>get('/api/point',{session}),
 point:body=>post('/api/point',body),
 /* work asked for and handed over (src/daemon/web/tasks.rs): a project's tasks, one whole, and an act on one */
 tasks:o=>get('/api/tasks',o),
 task:id=>get('/api/tasks',{id}),
 taskAct:b=>post('/api/tasks',b),

 /* ---- working together (src/daemon/web/strip.rs, docs/together.md): the strip, and the acts (room.js) ---- */
 strip:()=>get('/api/together/strip'),
 together:act=>post('/api/together/act',act),
 /* GET /api/mailboxes: the person's own mailboxes here; POST: one changed, or (sure false) what it would do */
 mailboxes:()=>get('/api/mailboxes'),
 mailbox:(name,act,to,sure)=>post('/api/mailboxes',{name,act,to:to||undefined,sure:!!sure}),
};
HUD.time={midnight,DAY};
Object.freeze(HUD.api);
}
