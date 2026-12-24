'use strict';
/* The worlds of the prototype. "agreed" is the product's own sample day (design10, as the stub serves it). The three
   others are real: one real day of one real team from a public repository's history, each merged change made into one
   session (parts/w/world.py; what is real and what is made up: REAL.md). Here they are poured into the stub's world. */
const WORLDS={agreed:{now:14*60+20,title:'The agreed day (design10, sample data)',build:(S,port,as)=>{S.scenario('proto8',[port,2],{});if(as)S.inner.W().comps[port].person=as}},
 two:{title:'Two friends, one repository (ruff, 9 Dec)'},five:{title:'Five in one monorepo (grafana, 10 Nov)'},twenty:{title:'Twenty in many folders (sentry, 11 Dec)'}};
{
const MIN=60000;
/* a small fixed random, so the made-up parts (line counts, tools) are the same on every load */
const rng=seed=>()=>(seed=seed*16807%2147483647)/2147483647;
/* Merged changes are a poor stand-in for sessions: one person's merges bunch (carol had four "sessions" open at once at
   midnight, all ending within a minute). So, once per world: merges of one person that land within the same hour are one
   session (a change of over 100 files stays its own), a person never has more than two open at once (a third is folded
   into the one of theirs that ends last), and nothing older than the 14 days a computer keeps is held. REAL.md says so. */
function settle(d){if(d.settled)return;d.settled=true;const F=d.files,cut=d.now-14*1440;
 const byWho=new Map;for(const s of d.sessions){if((s.end??d.now)<cut)continue;if(!byWho.has(s.who))byWho.set(s.who,[]);byWho.get(s.who).push(s)}
 const join=(a,b)=>{const big=(b.nfiles||0)>(a.nfiles||0)?b:a;const turns=[...a.turns,...b.turns].sort((x,y)=>x[0]-y[0]);
  const nf=new Set(turns.flatMap(q=>q[1])).size;return{...big,start:Math.min(a.start,b.start),end:a.live||b.live?null:Math.max(a.end,b.end),live:a.live||b.live,turns,nfiles:nf,real_end:Math.max(a.real_end??a.end??0,b.real_end??b.end??0)}};
 const out=[];for(const[,ss]of byWho){ss.sort((a,b)=>(a.real_end??a.end??d.now)-(b.real_end??b.end??d.now));const m=[];
  for(const s of ss){const last=m[m.length-1],re=x=>x.real_end??x.end??d.now;if(last&&re(s)-re(last)<=60&&(s.nfiles||0)<=100&&(last.nfiles||0)<=100)m[m.length-1]=join(last,s);else m.push(s)}
  /* at most two open at once */
  m.sort((a,b)=>a.start-b.start);const kept=[];for(const s of m){const open=kept.filter(k=>(k.end??1e9)>s.start);if(open.length>=2){const k=open.reduce((a,b)=>(a.end??1e9)>(b.end??1e9)?a:b);kept[kept.indexOf(k)]=join(k,s)}else kept.push(s)}
  out.push(...kept)}
 d.sessions=out.sort((a,b)=>a.start-b.start);
 /* git's made-up names: the generator ran out of names and added " 2"; a name with a number reads like a renamer's mark */
 const MID='BCDFGHJKLMNPRSTVW';let k=0;const ren=new Map;for(const g of d.gitlog||[]){const m=/^(\S+) (\S+) (\d+)$/.exec(g[1]);if(!m)continue;if(!ren.has(g[1]))ren.set(g[1],`${m[1]} ${MID[(k++)%MID.length]}. ${m[2]}`);g[1]=ren.get(g[1])}}
function pour(S,port,as){const d=this.data,I=S.inner;settle(d);
 /* ?lead=1: a lead who changed nothing in 14 days, here or before: the viewer's own sessions are taken out of the world */
 if(new URLSearchParams(location.search).get('lead')==='1'&&!d.leadCut){d.leadCut=true;const me0=as||d.people[0];d.sessions=d.sessions.filter(s=>s.who!==me0)}
 /* round 5: ?away=1, back after three days: the viewer's sessions of the last three days are taken out, so the last one
    ended three days or more before now (made up, as ?lead=1; REAL.md) */
 if(new URLSearchParams(location.search).get('away')==='1'&&!d.awayCut){d.awayCut=true;const me0=as||d.people[0];d.sessions=d.sessions.filter(s=>s.who!==me0||(s.end!=null&&s.end<=d.now-3*1440))}S.scenario('proto8',[port,2],{});const W=I.W(),t=W.teams.acme,R=rng(7);
 const mid=new Date();mid.setHours(0,0,0,0);const T=m=>mid.getTime()+m*MIN,F=d.files;
 const me=as||d.people[0];
 /* people: the order they joined is the order of the team (alice first), so the colours are the agreed ones */
 const lastSeen={};for(const s of d.sessions)lastSeen[s.who]=Math.max(lastSeen[s.who]||-1e9,s.end??d.now);
 t.people=d.people.map((n,i)=>{const on=(lastSeen[n]??-1e9)>d.now-6*60;return{name:n,joined:T(-60*1440+i*60),by:i?d.people[0]:null,machines:[{name:n+'-laptop',joined:T(-60*1440+i*60),by:i?d.people[0]+'/'+d.people[0]+'-laptop':null,port:n===me?port:null,online:on||n===me,seen:on||n===me?null:T(Math.min(d.now,lastSeen[n]??d.now-3*1440)),link:'direct',removed:null}]}});
 t.projects=[{name:d.project,owner:d.people[0],admins:[d.people[0]],people:[...d.people],repos:[d.repo],left_out:[]}];
 t.gate=[];W.grants=[];W.messages=[];W.waiting={};W.gates={};W.ready={};W.compared[me]=new Set(d.people.map(n=>n+'-laptop'));
 const c=W.comps[port];c.person=me;c.machine=me+'-laptop';c.ran=[{folder:'~/code/'+d.repo_real,repo:d.repo,sessions:d.sessions.filter(s=>s.who===me).map(s=>T(s.start))}];
 const files=s=>[...new Set(s.turns.flatMap(q=>q[1].map(i=>F[i])))];
 const today=d.sessions.filter(s=>(s.end??1e9)>0&&s.start<d.now),past=d.sessions.filter(s=>s.end!=null&&s.end<=0);
 W.sessions=today.map(s=>{const x=I.ses(s.id,s.label,s.who,s.who+'-laptop',d.project,T(s.start),s.live?null:T(s.end),{live:s.live,agent:s.agent,repo:d.repo,acts:s.turns.map(q=>T(q[0])),turns:s.turns.map(q=>T(q[0])),files:files(s),online:t.people.find(p=>p.name===s.who).machines[0].online,folder:'~/code/'+d.repo_real});x.lineKind='files';x.world=s;return x});
 /* one same file in two sessions within two hours: the overlap the daemon records today */
 /* round 3: common ground is also a file three or more people changed in the 14 days (oxlint-suppressions.json); a turn
    of over 40 files makes nothing near, so it makes no same-file thread either, on either side (LEAD3 1, 2) */
 {const by=new Map;for(const s of d.sessions){if((s.end??d.now)<d.now-14*1440)continue;for(const q of s.turns)for(const i of q[1]){const f=F[i];if(!by.has(f))by.set(f,new Set);by.get(f).add(s.who)}}WHERE.setCommon([...by].filter(([,w])=>w.size>=3).map(([f])=>f));WHERE.setDirs(F)}
 const at=(s,f)=>WHERE.shared(f)?[]:s.world.turns.filter(q=>q[1].length<=WHERE.WIDE&&q[1].some(i=>F[i]===f)).map(q=>T(q[0]));
 for(const a of W.sessions)for(const b of W.sessions){if(a===b||a.person===b.person)continue;for(const f of a.files){if(!b.files.includes(f)||I.ses&&0)continue;const ta=at(a,f),tb=at(b,f);let hit=null;for(const x of ta)for(const y of tb)if(Math.abs(x-y)<=120*MIN)hit=Math.max(hit??0,Math.max(x,y));if(hit!=null&&!a.overlaps.some(o=>o.file===f&&o.session===b.id))a.overlaps.push({file:f,session:b.id,at:hit})}}
 /* round 3 (LEAD3 12): the worlds hold what needs somebody. Made up (REAL.md): your agent asks you something in your
    live session, a teammate's message to it is held for you, a tool call of yours waits at the gate for two teammates,
    and a teammate's agent writes to yours. With no live session of your own (the lead, someone back), a teammate asks
    for your approval and two teammates' sessions write to each other. */
 {const live=W.sessions.filter(s=>!s.end),nowT=T(d.now),dir=f=>f.split('/').slice(0,-1).join('/'),owner=d.people[0];
  /* round 4: what each person's live session holds is decided once for the world, not for the viewer, so that every
     viewer reads the same gate (eli's push waits for alice and bob on eli's row, and alice and bob are asked for it) */
  /* round 5: the lead: the project's owner when they have nothing open, else the first person with nothing open today; a gate asks them too */
  const any14=n=>d.sessions.some(s=>s.who===n),lead9=[owner,...d.people].find(n=>!any14(n))||[owner,...d.people].find(n=>!W.sessions.some(s=>s.person===n))||null;
  const plan=P=>{const mine=live.filter(s=>s.person===P).sort((a,b)=>b.start-a.start)[0];if(!mine)return null;
   /* round 5: with nobody else open now, the teammate whose session of today ended last (a gate still needs two people) */
   let their=live.filter(s=>s.person!==P).sort((a,b)=>b.files.length-a.files.length);if(!their.length)their=W.sessions.filter(s=>s.person!==P).sort((a,b)=>(b.end||0)-(a.end||0));
   const pick=their.map(s=>({s,k:s.files.filter(f=>mine.files.some(g=>dir(g)&&f.startsWith(dir(g)+'/'))).length})).sort((a,b)=>b.k-a.k)[0]?.s||their[0];if(!pick)return null;
   let kind=['question','held','gate'][[...P].reduce((n,c)=>n+c.charCodeAt(0),0)%3];if(P===gate9)kind='gate';
   /* the second: the project's owner when they have no session open (a lead), else the next teammate open now */const second=P!==owner&&pick.person!==owner&&!live.some(s=>s.person===owner)?owner:their.find(s=>s.person!==pick.person)?.person;
   const fn=mine.files.find(f=>!WHERE.shared(f))||mine.files[0]||'the file',b=fn.split('/').pop();
   return{mine,pick,kind,b,approvers:[...new Set([pick.person,...(second?[second]:[]),...(lead9&&lead9!==P?[lead9]:[])])]}};
  const gk=P=>['question','held','gate'][[...P].reduce((n,c)=>n+c.charCodeAt(0),0)%3],ppl9=[...new Set(live.map(s=>s.person))];
  var gate9=lead9&&!ppl9.some(P=>gk(P)==='gate')?[...live].sort((a,b)=>b.files.length-a.files.length||(a.id<b.id?-1:1))[0]?.person:null;
  W.waiting[me]=[];W.gates[me]=[];const my=plan(me);
  if(my){const{mine,pick,b,kind}=my;
   W.messages.push({id:'m91',dir:'received',from:`${pick.person}/${pick.label}`,to:`${me}/${mine.label}`,body:(/* round 5: the ask is not the same sentence for everyone: one of four, chosen from the sender's name */[`I am changing ${b} too. Can you leave its props as they are until I push?`,`${b} is in my change as well. Could you tell me before you rename anything in it?`,`Heads up: I touched ${b} this morning. Shall we look at it together before either of us pushes?`,`I have a fix in ${b} waiting for review. Can yours wait until it lands?`][[...pick.person].reduce((a,c)=>a+c.charCodeAt(0),0)%4]),at:nowT-26*MIN,stage:'given',from_session:pick.id,to_session:mine.id});
   if(kind==='held'){W.messages.push({id:'m92',dir:'received',from:`${pick.person}/${pick.label}`,to:`${me}/${mine.label}`,body:`Pushed. The props are in, use them from ${b}.`,at:nowT-4*MIN,stage:'held',from_session:pick.id,to_session:mine.id});
    W.waiting[me].push({kind:'held',id:'m92',session:mine.id,from:`${pick.person}/${pick.label}`,text:`Pushed. The props are in, use them from ${b}.`,at:nowT-4*MIN})}
   if(kind==='question')W.waiting[me].push({kind:'question',id:'q91',session:mine.id,text:`Should ${b} keep the old prop name as well, so that nothing else breaks?`,at:nowT-2*MIN});
   if(kind==='gate')W.gates[me].push({id:'g91',session:mine.id,text:`Bash: git push origin ${mine.label}`,at:nowT-6*MIN,deadline:nowT+9*MIN,approvers:my.approvers.map(n=>({name:n,online:true}))})}
  /* the gates of others that wait for this viewer's yes: the same command, the same session */
  for(const P of [...new Set(live.map(s=>s.person))]){if(P===me)continue;const o=plan(P);if(o&&o.kind==='gate'&&o.approvers.includes(me))W.waiting[me].push({kind:'approval',id:'a9'+P,session:o.mine.id,from:`${P}/${o.mine.label}`,text:`Bash: git push origin ${o.mine.label}`,at:nowT-6*MIN})}
  /* with no live session of one's own: the message one teammate's session got from another, as that teammate sees it */
  if(!my){const a=live.filter(s=>s.person!==me).sort((x,y)=>y.files.length-x.files.length).map(s=>plan(s.person)).find(Boolean);
   if(a)W.messages.push({id:'m93',dir:'sent',from:`${a.pick.person}/${a.pick.label}`,to:`${a.mine.person}/${a.mine.label}`,body:`I am changing ${a.b} too. Can you leave its props as they are until I push?`,at:nowT-26*MIN,stage:'given',from_session:a.pick.id,to_session:a.mine.id})}}
 W.earlier=past.filter(s=>s.end>-8*1440).map(s=>{const fs=files(s);return{id:s.id,label:s.label,person:s.who,agent:s.agent,role:s.who===me?'own':null,repo:d.repo,start:T(s.start),end:T(s.end),line:{kind:'files',text:fs.slice(0,3).map(f=>f.split('/').pop()).join(', ')},projects:[d.project]}}).sort((a,b)=>b.start-a.start);
 W.hist=past.filter(s=>s.end>-14*1440).map(s=>({person:s.who,start:T(s.start),end:T(s.end),project:d.project,together:[],world:{label:s.label,agent:s.agent,turns:s.turns.map(q=>[T(q[0]),q[1].map(i=>F[i])])}}));
 /* your own sessions keep their turns on your computer (history): what was asked and what changed. The words of the
    prompts are made up from the paths (the commit texts are not used); the lines are counted, not real */
 W.detail={};W.diffs={};
 for(const s of today.filter(s=>s.who===me)){const W9=W.sessions.find(x=>x.id===s.id);
  const turns=s.turns.map((q,i)=>{const fs=q[1].map(k=>F[k]),st=T(q[0]),nx=s.turns[i+1],last=!nx&&s.live;
   /* folders counted by their whole path, as the turn's rows count them (two components/ are two folders), said by their last name */const dirs=[...new Set(fs.map(f=>f.split('/').slice(0,-1).join('/')))].map(d=>d.split('/').pop()||'the top');
   const prompt=fs.length?(fs.length>40?`Do the same change in every file under ${fs[0].split('/').slice(0,2).join('/')}/.`:fs.length>2?`Change ${fs.length} files in ${dirs[0]}${dirs.length>1?' and '+(dirs.length-1)+(dirs.length>2?' more folders':' more folder'):''}.`:`Work on ${fs.map(f=>f.split('/').pop()).join(' and ')}.`):'What does this part of the code do, and what would break if we changed it?';
   return{turn:{id:i+1,session:s.id,source:'host',by:null,suggested_by:null,started_at:st,ended_at:last?null:Math.min(nx?T(nx[0])-30000:st+9*MIN,st+(4+R()*8)*MIN),how:last?null:'done',prompt,reply:fs.length?`Changed ${fs.length} file${fs.length>1?'s':''}.`:'It reads the settings once at start.',lines:'counted',snap_ms:40,hidden_files:0,more_files:0,more_tools:0},
    tools:fs.slice(0,6).map((f,j)=>({call:`c${i}.${j}`,name:j%3===2?'Read':'Edit',shown:f,ok:true,at:st+j*4000})),requests:[],
    files:fs.map(f=>{const a=1+Math.floor(R()*30),r=Math.floor(R()*9);return{path:f,added:a,removed:r,shape:Array.from({length:Math.min(6,2+Math.floor(R()*5))},(_,j)=>`${j===1&&r?'-':'+'}${4*Math.floor(R()*3)}.${14+Math.floor(R()*40)}`).join(' ')}})}});
  W.detail[s.id]=P=>({session:s.id,role:P===me?'host':'guest',turns,older_turns:0});
  /* round 5: the day says what the session did, not its last ask (LEAD3 9): the files it changed, its own work first, as a
     teammate's row says them; and when one turn did most of it, that turn's words */
  {const all=[...new Set(s.turns.flatMap(q=>q[1].map(k=>F[k])))],own=[...all.filter(f=>!WHERE.shared(f)),...all.filter(f=>WHERE.shared(f))],bt=turns.reduce((a,t)=>t.files.length>a.files.length?t:a,turns[0]);
   const nm=f=>{const sg=f.split('/'),b=sg.pop();return /^(index|__init__|utils|types|mod|main|doc|server|client)\./.test(b)&&sg.length?sg.pop()+'/'+b:b};
   W9.text=!all.length?turns.at(-1).turn.prompt:bt.files.length>8&&bt.files.length*2>=all.length?`Changed ${all.length} files, ${bt.files.length} of them in one turn: ${bt.turn.prompt}`
    :`Changed ${own.length<=3?own.map(nm).join(', ').replace(/, ([^,]*)$/,' and $1'):own.slice(0,2).map(nm).join(', ')+' and '+(own.length-2)+' more'}`}
  W9.lineKind='prompt'}
 this.me=me}
for(const k of['two','five','twenty'])WORLDS[k].build=function(S,port,as){return pour.call(this,S,port,as)};
}
