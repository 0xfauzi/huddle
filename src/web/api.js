'use strict';
/* Huddle's page: every call to Huddle on this computer goes through this file, one function per action. Each one's
   request and answer are written down in docs/page-api.md, so that connecting the page to new or changed routes
   changes this file only. The page's token is read here and kept here: it goes in a header and nowhere else. */
const HUD={screens:{}};
{
const el=document.getElementById('boot'),B=JSON.parse(el.textContent);el.remove();
let TOKEN=B.token;
HUD.boot=Object.freeze({me:B.me||null,machine:B.machine||null,join:B.join||null});
const HDR=()=>({'X-Huddle-Token':TOKEN});
const opts=body=>({method:body?'POST':'GET',headers:body?{...HDR(),'Content-Type':'application/json'}:HDR(),body:body?JSON.stringify(body):undefined,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
const q=o=>Object.entries(o).filter(([,v])=>v!=null&&v!=='').map(([k,v])=>`${k}=${encodeURIComponent(v)}`).join('&');
/* who hears that this page can no longer reach Huddle: the page sets it */
let lost=()=>{};
/* An answer is JSON. `{error, why?}` is a refusal in plain words (and a reason a program can read); anything else is the
   action's own answer: `{said}`, `{confirm:{code,ticket}}` (Huddle opened its window) or `{restart:{code}}` (Huddle
   starts again; the code lets this page back in). */
async function call(path,body){let r;try{r=await fetch(path,opts(body))}catch(e){throw new Error('Huddle on this computer does not answer.')}
 if(r.status===403){lost(403);throw new Error('This page can no longer reach Huddle.')}
 if(!r.ok)throw new Error(`Huddle refused that (${r.status}).`);
 const j=await r.json();
 /* a restart's code and answer: the answer is what the next Huddle must give back for this page to trust it */
 if(j&&j.restart&&j.restart.code)expect(j.restart);
 /* {error, refusal:{kind,...}}: a join or link refused, told apart (src/invite.rs, Refusal); {error, live:[...]}: the
    restart this asks for would end these live sessions; {error, why}: the other routes' refusals */
 if(j&&j.error){const e=new Error(j.error);e.why=j.refusal?.kind||(j.live?'live':null)||j.why||null;e.data=j;throw e}return j}
const ANSWERS=new Map();
function expect(r){ANSWERS.set(r.code,r.answer)}
const get=(p,o)=>call(o?p+'?'+q(o):p),post=(p,b)=>call(p,b);
HUD.api={
 onLost:f=>{lost=f},
 /* the event stream: the raw response, read by page.js */
 events:()=>fetch('/events',{headers:HDR(),cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'}),
 /* After a restart: the code from `{restart}` lets this page in again, with a new token. No token is sent: the old
    one died with the old Huddle. */
 async resume(bye){const code=bye?.code;if(!code)return false;let r;try{r=await fetch('/resume',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code}),cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'})}catch(e){return false}
  if(!r.ok)return false;const j=await r.json().catch(()=>null);
  /* the next Huddle proves itself with the answer the one before gave this page; a program that took the port cannot */
  const want=bye.answer||ANSWERS.get(code);if(!j||!j.token||!want||j.answer!==want)return false;ANSWERS.delete(code);TOKEN=j.token;return true},
 /* a restart announced on the event stream: {k:'restart', code, answer} */
 expectRestart:bye=>{if(bye?.code)expect(bye)},
 /* Is Huddle there? true, false (no answer) or 'refused' (it answers, but not to this page) */
 async alive(){try{const r=await fetch('/api/team',opts());return r.ok?true:r.status===403?'refused':false}catch(e){return false}},

 /* ---- this computer and the team ---- */
 /* What the page knows at once: GET /api/team (this computer, and its team or none), and once in a team the people
    (GET /api/people) and this computer's facts (GET /api/computer), each left out if Huddle does not answer it. */
 async state(){const t=await get('/api/team');const st={me:t.me||null,machine:t.machine||null,suggest:t.default_name||'',team:t.team?{...t.team}:null,people:[],mine:[]};
  if(st.team){const[p,c]=await Promise.all([get('/api/people').catch(()=>null),get('/api/computer').catch(()=>null)]);
   if(p){st.people=p.people.filter(x=>!x.removed).map(x=>x.name);st.mine=(p.people.find(x=>x.me)?.machines||[]).map(m=>m.name);st.team.since=p.since}
   if(c){st.os=c.os;st.service=c.service;st.app=c.app}}
  return st},
 people:()=>get('/api/people'),
 /* the next four restart Huddle: the answer carries {restart:{code,answer}} */
 createTeam:(team,person,end_live)=>post('/api/team/start',{name:team,person,end_live:!!end_live}),
 readLink:text=>post('/api/team/read',{link:text}),
 joinTeam:(text,person,leave,end_live)=>post('/api/team/join',{link:text,person:person||undefined,leave:!!leave,end_live:!!end_live}),
 leaveTeam:(force,end_live)=>post('/api/team/leave',{force:!!force,end_live:!!end_live}),
 link:renew=>post('/api/team/link',{new:!!renew}),
 invite:(me,hours)=>post('/api/team/words',{me:!!me,hours}),
 removeFromTeam:(person,machine)=>post('/api/people',{act:'remove',person,machine:machine||null}),
 /* keys */
 keys:person=>get('/api/keys',{person}),
 compare:person=>post('/api/keys',{act:'compare',person}),
 forget:person=>post('/api/keys',{act:'forget',person}),
 /* rights: given and got. Giving is the existing /api/grant, with an optional session */
 rights:person=>get('/api/rights',{person}),
 grant:(to,right,project,minutes,session)=>post('/api/grant',session?{to,right,project,minutes,session}:{to,right,project,minutes}),
 revoke:grant=>post('/api/view-act',{action:{act:'revoke',grant}}),
 drop:grant=>post('/api/rights',{act:'drop',grant}),
 revokeAll:person=>post('/api/rights',{act:'revoke-all',person}),
 inbound:(person,policy)=>post('/api/settings',{key:person?'inbound.people':'inbound.default',person:person||null,value:policy}),

 /* ---- this computer ---- */
 computer:()=>get('/api/computer'),
 connectAgents:(agents,service)=>post('/api/computer',{act:'connect',agents,service}),
 uninstall:()=>post('/api/computer',{act:'remove'}),
 historyClear:()=>post('/api/computer',{act:'history-clear'}),
 setting:(key,value)=>post('/api/settings',{key,value,person:null}),
 folderOff:path=>post('/api/settings',{key:'folders.off',value:path,person:null}),
 folderOn:path=>post('/api/settings',{key:'folders.on',value:path,person:null}),
 doctor:()=>get('/api/doctor'),
 checkAgain:()=>post('/api/doctor',{act:'run'}),
 fix:id=>post('/api/doctor',{act:'fix',id}),
 reach:person=>post('/api/doctor',{act:'peer',person}),
 relayTest:()=>post('/api/doctor',{act:'relay'}),
 report:()=>post('/api/doctor',{act:'report'}),
 approvals:range=>get('/api/approvals',{range}),
 approvalsExport:redact=>post('/api/approvals',{act:'export',redact:!!redact}),
 approvalsCheck:text=>post('/api/approvals',{act:'check',text}),
 licence:()=>get('/api/licence'),

 /* ---- projects ---- */
 projects:()=>get('/api/projects'),
 projectCreate:(name,repos)=>post('/api/project',{act:'create',name,repos}),
 projectAdd:(name,person)=>post('/api/project',{act:'add',name,person}),
 projectRemove:(name,person)=>post('/api/project',{act:'remove',name,person}),
 projectLet:(name,machine)=>post('/api/project',{act:'let',name,machine}),
 projectAdmin:(name,person,on)=>post('/api/project',{act:'admin',name,person,on:!!on}),
 projectRepo:(name,repo,on)=>post('/api/project',{act:'repo',name,repo,on:!!on}),
 projectEnd:name=>post('/api/project',{act:'archive',name}),
 gateSet:(project,tools,approvers,wait_s)=>post('/api/gate',{act:'set',project,tools,approvers,wait_s}),
 gateHere:on=>post('/api/gate',{act:on?'on':'off'}),
 folders:project=>get('/api/folders',{project}),
 folderCheck:path=>post('/api/folders',{act:'check',path}),
 startNew:(agent,folder,project)=>post('/api/start-new',{agent,folder,project}),
 week:project=>get('/api/week',{project}),
 refuse:(id,note)=>post('/api/view-act',{action:{act:'refuse',id,note}}),
 askApprover:(id,person)=>post('/api/view-act',{action:{act:'ask',id,person}}),

 /* ---- routes that exist in the daemon today (src/daemon/web.rs), with their exact shapes ---- */
 view:(since,session)=>get('/api/view',{since,session}),
 diff:(session,turn,path,whole)=>get('/api/diff',{session,turn,path,whole:whole?1:0}),
 confirm:ticket=>get('/api/confirm',{ticket}),
 act:(session,action)=>post('/api/act',{session,action}),
 viewAct:action=>post('/api/view-act',{action}),
 goLive:(session,from_now)=>post('/api/start',{session,from_now}),
 bind:session=>post('/api/bind',{session}),
 joinSession:(host,session)=>post('/api/join',{host,session}),
};
Object.freeze(HUD.api);
}
