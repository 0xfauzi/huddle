'use strict';
/* Team, "right now". The words at the top say what is happening and what waits for you; under them, each person is a
   row on the Team clock (teamdraw.js draws it); at the right, their name and what is true of them now. One panel at
   the right holds whatever is open: a person, a held message, compare words, give access, invite.
   This file reads Huddle (the people, today's view, each person's 13 days) into the drawing's model, and holds the
   panels. Nothing here is invented: a person with nothing known has an empty row. */
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,API=HUD.api,{h}=C;
const S={};HUD.screens.team=S;
let T=null,DAYS=null,AG=null,AGat=0,err=null,loading=null;
const ui={panel:null,who:null,held:null,keys:null,rights:null,link:null,newLink:false,words:null,meWords:null,sureMachine:null,sureTeam:false,cmpBad:false,justCompared:null,give:null,given:null,noWin:null,passed:null};
const HOUR=3600000;
async function load(){if(loading)return loading;loading=(async()=>{try{const[p,d]=await Promise.all([API.people(),API.days().catch(()=>null)]);T=p;DAYS=d;err=null;D.setTeam(T.people);
  /* what this computer's agents are, for the first steps: read again when alone, or when older than a few seconds */
  if(!AG||T.people.filter(x=>!x.removed).length<2||Date.now()-AGat>5000){AG=await API.computer().catch(()=>AG);AGat=Date.now()}
  if(T.people.filter(x=>!x.removed).length<2&&!ui.link)ui.link=(await API.link(false).catch(()=>null))?.link||null}
 catch(e){err=e.message}finally{loading=null}C.redraw()})();return loading}
S.prime=()=>load();
S.open=o=>{ui.panel=null;ui.who=null;if(o.who)openPanel('compare',o.who);load()};
S.refresh=()=>{load();if(ui.who)loadPanel()};
S.head=()=>{if(!T)return;const ps=T.people.filter(p=>!p.removed),here=ps.filter(p=>p.online).length;
 const pl=h('nav',{id:'plist','aria-label':'Team'},h('button',{'aria-pressed':'true',on:()=>{ui.panel=null;C.redraw()}},h('b',{},T.name||''),h('span',{},ps.length===1?'1 person':`${ps.length} people, ${here===ps.length?(ps.length===2?'both':'all')+' here':here+' here'}`)));C.$('#where').before(pl)};
S.confirmed=(where,s)=>{const ok=s.state==='confirmed';
 if(s.state==='unavailable')ui.noWin=s.message||'Huddle could not open its window, so nothing was done.';
 if(where==='compare'&&ok){ui.justCompared=ui.who;ui.panel='compared'}
 if(where==='me-words'&&ok){ui.meWords=s.message||null;ui.panel='invite'}
 if(where==='give'&&ok)ui.given=true;
 if(where==='held9')HUD.screens.write?.heldConfirmed?.(s);
 load();if(ui.who)loadPanel();C.redraw()};

/* ---------- what Huddle says, read into rows ---------- */
const hm=C.hm;
/* a session's name in a row's short line: long names end in an ellipsis here, and show whole in the drawing and panel */
/* a session's name, by what it is about as Huddle knows it: its label; else what was asked in it (known for one's own
   sessions); else the repository and the files it changed; else the agent and the repository it runs in, or when it
   started. Never a piece of its id: four letters of an id mean nothing to anyone. */
const base=f=>String(f).split('/').pop(),repoOf=s=>s?.repo?String(s.repo).split('/').pop():null;
const filesOf=s=>{const f=[...new Set((s?.files||[]).map(base))];return f.length>2?`${f[0]}, ${f[1]} and ${f.length-2} more`:C.list(f)};
const asked=s=>{const l=s?.line;return l&&(l.kind==='prompt'||l.kind==='status')&&String(l.text||'').trim()?String(l.text).trim().replace(/\s+/g,' '):null};
const lab=s=>{if(!s)return'';if(s.label)return s.label;const q=asked(s);if(q)return`\u201c${q.length>40?q.slice(0,38).trimEnd()+'\u2026':q}\u201d`;
 const r=repoOf(s),f=filesOf(s);if(f)return r?`${r}, on ${f}`:f;return r?`${C.agentName(s.agent)} in ${r}`:`${C.agentName(s.agent)} from ${hm(s.start)}`};
/* the words beside a session's name on the drawing: what its name does not already say */
const txt=s=>s?.label?s.line?.text||null:asked(s)?filesOf(s)||null:null;
const short=t=>{t=String(t||'');return t.length>26?t.slice(0,24).trimEnd()+'\u2026':t};
/* when, in words: 13:40 today, yesterday 17:30, friday 16:10, then 14 Aug */
const since=ms=>{if(!ms)return'';const d=Math.round((K.midnight(Date.now())-K.midnight(ms))/86400000);return d<=0?hm(ms):d<7?`${d>1?C.dayWord(ms).replace(/^./,c=>c.toUpperCase()):C.dayWord(ms)} at ${hm(ms)}`:D.day(ms)+(d>300?' '+new Date(ms).getFullYear():'')};
/* when, inside a sentence: at 17:30, yesterday at 17:30, on monday at 17:30, on 14 Dec */
const at=ms=>{const d=Math.round((K.midnight(Date.now())-K.midnight(ms))/86400000);return d<=0?`at ${hm(ms)}`:d===1?`yesterday at ${hm(ms)}`:d<7?`on ${C.dayWord(ms)} at ${hm(ms)}`:`on ${D.day(ms)}`};
/* the same, short, beside a mark on the drawing */
const dayAt=ms=>{const d=Math.round((K.midnight(Date.now())-K.midnight(ms))/86400000);return d<=0?hm(ms):d===1?`yesterday ${hm(ms)}`:D.day(ms)+' '+hm(ms)};
/* each person's sessions over the 13 days, cut at local midnights into one [first, last] a day, and the together stretches */
function history(name,days){const hist=Array(13).fill(null),tog=Array(13).fill(null);if(!DAYS)return{hist,tog};
 const put=(arr,a,b)=>{for(let i=0;i<13;i++){const d=days[i],f=Math.max(a,d.at),t=Math.min(b,d.end-1);if(t>f)(arr[i]||(arr[i]=[])).push([f,t])}};
 for(const s of DAYS.sessions||[])if(s.person===name){put(hist,s.start,s.end??Date.now());for(const[a,b]of s.together||[])put(tog,a,b)}
 for(let i=0;i<13;i++)if(hist[i]){const r=hist[i];hist[i]=[[Math.min(...r.map(x=>x[0])),Math.max(...r.map(x=>x[1]))]]}
 return{hist,tog}}
/* The session this person is in with others, as a braid: who was in it when, and who drove. Lanes are rows; the
   people in it have neighbouring rows, and whoever drives takes the middle one, swapping with whoever was there. */
function braidOf(V,names){const me=C.me(),now=Date.now();
 const cand=(V.sessions||[]).filter(s=>s.strand&&names.has(s.person)&&(s.person===me||(s.strand.marks||[]).some(m=>m.person===me))&&(s.strand.marks||[]).some(m=>m.kind==='joined'&&m.person!==s.person&&names.has(m.person)));
 const s=cand.sort((a,b)=>(b.live?1:0)-(a.live?1:0)||b.start-a.start)[0];if(!s)return null;
 const host=s.person,marks=(s.strand.marks||[]).filter(m=>names.has(m.person)&&(m.kind==='joined'||m.kind==='left')).sort((a,b)=>a.at-b.at);
 const parts=[me,...[host,...marks.map(m=>m.person)].filter((x,i,a)=>x!==me&&a.indexOf(x)===i)];
 const mid=Math.floor(parts.length/2),homeOf=w=>parts.indexOf(w)-mid;
 const drive=[[s.start,host],...(s.strand.drivers||[]).map(([at,g])=>[at,g&&names.has(g)?g:host])].sort((a,b)=>a[0]-b[0]);
 const over=!s.live&&s.end!=null;
 const ev=[s.start,...marks.map(m=>m.at),...drive.map(d=>d[0])];if(over)ev.push(s.end);
 const present=new Set([host]),kf=[];let mi=0,driver=host;
 for(const t of[...new Set(ev)].sort((a,b)=>a-b)){while(mi<marks.length&&marks[mi].at<=t){const m=marks[mi++];if(m.kind==='joined')present.add(m.person);else present.delete(m.person)}
  let d=host;for(const[at,n]of drive)if(at<=t)d=n;if(!present.has(d))d=host;driver=d;
  const lanes={};if(!(over&&t>=s.end)){for(const p of present)lanes[p]=homeOf(p);
   if(present.size>1&&lanes[d]!==0){const o=[...present].find(p=>lanes[p]===0);if(o)lanes[o]=lanes[d];lanes[d]=0}}
  kf.push([t,lanes])}
 let cur=host,at=s.start;for(const[t,n]of drive){if(t>now)break;if(n!==cur){cur=n;at=t}}
 return{id:s.id,label:lab(s),text:txt(s),host,start:s.start,live:!!s.live,parts,kf,drive,turns:(s.strand.turns||[]).map(t=>t.at),
  driver,droveSince:cur===driver?at:s.start,inNow:Object.keys(kf[kf.length-1][1]),joinedAt:Object.fromEntries(marks.filter(m=>m.kind==='joined').map(m=>[m.person,m.at]))}}
function model(){const me=C.me(),V=C.view()||{sessions:[],messages:[],waiting:[]},now=Date.now(),days=K.days(now),m0=K.midnight(now);
 const shown=T.people.filter(p=>!p.removed||(typeof p.removed==='number'&&p.removed>=days[0].at));
 const names=new Set(shown.filter(p=>!p.removed).map(p=>p.name));
 const B=names.size>1?braidOf(V,names):null;
 /* a session that said nothing for an hour, or whose computer is gone, ended at its last moment */
 const ended=s=>s.live?null:s.end!=null?s.end:(s.online===false||now-(s.last_at||s.start)>HOUR?(s.last_at||s.start):null);
 const people=shown.map(p=>{const H=history(p.name,days),last=p.online?null:Math.max(0,...p.machines.map(m=>m.seen||0))||null;
  const solos=(V.sessions||[]).filter(s=>s.person===p.name&&(ended(s)??now)>=m0).map(s=>({id:s.id,label:lab(s),text:txt(s),start:s.start,end:ended(s),ended:ended(s)!=null,live:!!s.live,moments:K.moments(s.start,s.bucket_ms||60000,s.activity)})).sort((a,b)=>a.start-b.start);
  return{name:p.name,me:p.name===me,online:p.online,last,joined:p.joined||0,removed:typeof p.removed==='number'?p.removed:p.removed?now:null,by:p.by,hist:H.hist,tog:H.tog,solos,src:p}});
 const by=Object.fromEntries(people.map(p=>[p.name,p]));
 /* rows: you, then the people in your session, then whoever works in your projects now, then today, then the rest */
 const order=[],add=n=>{if(by[n]&&!order.includes(n))order.push(n)};add(me);if(B)B.parts.forEach(add);
 const rest=people.filter(p=>!order.includes(p.name)&&!p.removed);
 const live=rest.filter(p=>p.solos.some(s=>!s.ended)).sort((a,b)=>a.solos.find(s=>!s.ended).start-b.solos.find(s=>!s.ended).start||(a.name<b.name?-1:1)).map(p=>p.name);
 const today=rest.filter(p=>!live.includes(p.name)&&p.solos.length).map(p=>p.name);
 /* those with nothing today, in the order they came: a young team reads as the story of who joined when */
 const here=rest.filter(p=>!live.includes(p.name)&&!today.includes(p.name)&&p.online).sort((a,b)=>(a.joined||0)-(b.joined||0)||(a.name<b.name?-1:1)).map(p=>p.name);
 const away=rest.filter(p=>!live.includes(p.name)&&!today.includes(p.name)&&!p.online).sort((a,b)=>(b.last||0)-(a.last||0)).map(p=>p.name);
 const gone=people.filter(p=>p.removed).map(p=>p.name);
 const big=people.length>12;
 const groups=(big?[{names:[...order,...live,...today]},{head:'Here, nothing in your projects today',names:here},{head:'Away',names:away},{head:'Taken out',names:gone}]
  :[{names:[...order,...live,...today,...here,...away]},{names:gone}]).filter(g=>g.names.length);
 const rows=groups.flatMap(g=>g.names);
 /* colours in the order the rows are drawn, each far from the rows next to it and from whoever let them in */
 /* neighbours are the rows above and below: who let whom in is not drawn here */
 D.LOOK=D.assign(rows,{},D.TEAM);const cm={};for(const[n,v]of Object.entries(D.LOOK))cm[n]=v.c;HUD.nav.colours(cm);
 for(const p of people){p.say=say(p,B);const k=p.me||p.removed?null:KEYS(p.src);p.fresh=k?.ch?k.ch.map(m=>({name:m.name,at:m.joined||now})):[]}
 const sid=new Set((V.sessions||[]).map(s=>s.id));
 const msgs=(V.messages||[]).filter(m=>m.from_session&&m.to_session&&sid.has(m.from_session)&&sid.has(m.to_session)&&m.at>=m0).map(m=>({from:m.from_session,to:m.to_session,at:m.at,held:m.stage==='held',who:String(m.from).split('/')[0]}));
 const files=[];for(const s of V.sessions||[])for(const o of s.overlaps||[])if(sid.has(o.session)&&s.id<o.session&&o.at>=m0)files.push({a:s.id,b:o.session,at:o.at,file:o.file});
 /* the 13 days show once the team is older than today */
 /* a young team: nothing has run in it yet, anywhere this computer can see. Its rows say when each person came. */
 const young=names.size>1&&!people.some(p=>p.solos.length||p.hist.some(Boolean));
 const projs=(V.projects||[]).filter(p=>p.people.some(q=>q.me)&&!p.archived);
 if(young)for(const p of people)if(p.joined&&!p.removed){const f=people.filter(q=>q.joined).sort((a,b)=>a.joined-b.joined)[0];
  p.jl=p===f?`started ${T.name}, ${dayAt(p.joined)}`:`joined, ${dayAt(p.joined)}${p.by?`, let in by ${p.by===me?'you':p.by}`:''}`}
 return{now,from:(f=>isFinite(f)?f:null)(Math.min(...T.people.map(p=>p.joined||Infinity))),people:rows.map(n=>by[n]),groups,braid:B,msgs,files,hist:!!DAYS&&people.some(p=>p.joined&&p.joined<days[12].end),first:names.size===1,young,projs}}
const KEYS=p=>{const ms=p.machines,ch=ms.some(m=>m.compared)&&ms.filter(m=>m.compared===false);return{ch:ch&&ch.length?ch:null,none:!ms.some(m=>m.compared),all:!!ms.length&&ms.every(m=>m.compared)}};
function say(p,B){const me=C.me(),src=p.src,live=p.solos.filter(s=>!s.ended);
 if(p.name===me){const here=src.machines.find(m=>m.here)||src.machines[0],off=src.machines.filter(m=>!m.here&&!m.online);
  const d=B?(B.host===me?`host ${short(B.label)}`:`in ${short(B.label)}`):live.length?`in ${short(live[live.length-1].label)}`:T.people.length===1?`started ${T.name} ${D.today(src.joined)?'at '+hm(src.joined):'on '+D.day(src.joined)}`:'here';
  const x=[here?`On ${here.name}.`:null,...off.map(m=>`${m.name} is offline since ${since(m.seen)}.`),!p.solos.length&&!p.hist.some(Boolean)?'No session has reached Huddle yet.':null].filter(Boolean).join(' ');
  return{d,x}}
 if(p.removed)return{d:`taken out ${since(p.removed)}`,x:`${p.name}\u2019s computers no longer reach yours.`};
 const k=KEYS(src),words=k.ch?`${C.list(k.ch.map(m=>m.name))} ${k.ch.length===1?'is':'are'} new.`:k.all?'Words compared.':'Words not compared.';
 const xl=k.ch?['Compare again',()=>openPanel('compare',p.name)]:k.none?['Compare words',()=>openPanel('compare',p.name)]:null;
 let d;
 if(B&&B.inNow.includes(p.name))d=B.driver===p.name?`drives since ${hm(B.droveSince)}`:p.name===B.host?`hosts ${short(B.label)}`:`watches since ${hm(B.joinedAt[p.name]||B.start)}`;
 else if(live.length)d=`in ${short(live[live.length-1].label)} since ${hm(live[live.length-1].start)}`;
 else if(!p.online)d=p.last?`away since ${since(p.last)}`:'away';
 else d=p.solos.length?`here, last in ${short(p.solos[p.solos.length-1].label)}`:'here';
 const pcs=src.machines.length>1?'':p.online?`On ${src.machines[0]?.name||'one computer'}. `:`${src.machines[0]?.name||'Their computer'} is offline. `;
 return{d,x:pcs+words,xl}}
function waits(){const V=C.view()||{},out=[],ss=new Map((V.sessions||[]).map(s=>[s.id,s]));
 for(const w of V.waiting||[]){const s=ss.get(w.session),where=s?lab(s):'your session',who=String(w.from).split('/')[0];
  /* the sender's agent by name when the day shows its session, else "agent": never a guess */
  const fs=(V.sessions||[]).find(x=>x.person===who&&(x.label===String(w.from).split('/')[1]||x.id===String(w.from).split('/')[1])),ag=fs&&C.agentName?C.agentName(fs.agent,1):'agent';
  if(w.kind==='held'&&HUD.screens.write?.heldCount()>1)continue;
  if(w.kind==='held')out.push({t:`${who}\u2019s ${ag} wrote to ${where} at ${hm(w.at)}. It is held for you.`,b:'Read it',go:()=>openPanel('held',null,w)});
  else if(w.kind==='approval')out.push({t:`${who} asks you to approve a command in ${where}.`,b:'See it',go:()=>w.session?HUD.nav.session(w.session):HUD.nav.project()});
  else out.push({t:w.kind==='question'?`Your agent in ${where} asks you something.`:w.kind==='suggestion'?`${who} suggests something in ${where}.`:`Your agent in ${where} asks for permission.`,b:'See it',go:()=>w.session?HUD.nav.session(w.session):HUD.nav.project()})}
 /* messages on this person's screen, all that is held at once, refusals by a program (write.js) */
 out.unshift(...(HUD.screens.write?.waits({answer:r=>{HUD.screens.write.open({reply:r,where:'team'});openPanel('w9')},held:()=>{HUD.screens.write.openHeld();openPanel('h9')},heldOpen:ui.panel==='h9'})||[]).map(el=>({el})));
 for(const p of T.people){if(p.removed||p.me)continue;const k=KEYS(p);if(k.ch)out.push({t:`${C.list(k.ch.map(m=>m.name))} ${k.ch.length===1?'is':'are'} new since you compared words with ${p.name}.`,b:'Compare again',go:()=>openPanel('compare',p.name)})}
 return out}
function lede(M){const me=C.me(),B=M.braid,ps=M.people.filter(p=>!p.me&&!p.removed);
 if(!ps.length)return[`Only you are in ${T.name}.`,' Send the link to the people you work with. Their rows start here.'];
 if(M.young){const js=M.people.filter(p=>p.joined&&!p.removed).sort((a,b)=>a.joined-b.joined),f=js[0],rest=js.slice(1),nm=p=>p.me?'You':p.name;
  const b=[`${nm(f)} started ${T.name} ${at(f.joined)}.`,...rest.slice(0,2).map(p=>`${nm(p)} joined ${at(p.joined)}.`)];if(rest.length>2)b.push(`${rest.length-2} more joined since.`);
  const shared=M.projs.filter(p=>p.people.some(q=>!q.me));
  return[b.join(' '),shared.length?` Nothing has run in ${C.list(shared.map(p=>p.name))} yet.`:' No session reaches anyone yet: a project you make together decides which sessions each of you sees.']}
 const black=[],grey=[];
 const withMe=B&&B.live?B.inNow.filter(n=>n!==me):[];
 if(withMe.length)black.push(`${C.list(withMe)} ${withMe.length===1?'is':'are'} in ${short(B.label)} with you.`);
 const working=ps.filter(p=>!withMe.includes(p.name)&&p.solos.some(s=>!s.ended));
 const ws=working.slice(0,2).map(p=>`${p.name} works in ${short(p.solos.filter(x=>!x.ended).pop().label)}.`.replace('\u2026.','\u2026'));
 if(working.length>2)ws.push(`${working.length-2} more ${working.length-2===1?'person works':'people work'} in your projects now.`);
 const away=ps.filter(p=>!p.online&&p.last&&p.last>=K.midnight(M.now)).sort((a,b)=>b.last-a.last)[0];
 if(!black.length&&ws.length)black.push(ws.shift());
 grey.push(...ws);if(away)grey.push(`${away.name} has been away since ${hm(away.last)}.`);
 if(!black.length){const here=ps.filter(p=>p.online).length;black.push(here?'No one else works in your projects right now.':'Everyone else is away.');if(here){const hn=ps.filter(p=>p.online).map(p=>p.name);grey.push(here===ps.length?(here===1?`${hn[0]} is here.`:here===2?`${C.list(hn)} are here.`:`All ${here} are here.`):`${here===1?hn[0]:here===2?C.list(hn):here} of ${ps.length} ${here===1?'is':'are'} here.`)}}
 return[black.join(' '),grey.length?' '+grey.join(' '):'']}

/* ---------- the screen ---------- */
function openPanel(kind,who,held){ui.panel=kind;ui.who=who;ui.held=held||null;ui.passed=null;ui.sureMachine=null;ui.sureTeam=false;ui.cmpBad=false;ui.give=null;ui.given=null;ui.newLink=false;ui.noWin=null;ui.keys=null;ui.rights=null;loadPanel();C.redraw();requestAnimationFrame(()=>C.$(kind==='w9'?'#wmsg':'#side9 h2')?.focus())}
/* an open person's rights are read again every few seconds while the page is in view: a right taken back by a
   teammate goes from here within seconds, without a reload. Drawn again only when something changed. */
setInterval(async()=>{const w=ui.who;if(!w||w===C.me()||document.visibilityState!=='visible'||!document.querySelector('#side9')||!ui.rights)return;
 const r=await API.rights(w).catch(()=>null);if(!r||ui.who!==w)return;if(JSON.stringify(r)!==JSON.stringify(ui.rights)){ui.rights=r;C.redraw()}},6000);
async function loadPanel(){const w=ui.who,k=ui.panel;try{if(k==='invite'){if(!ui.link)ui.link=(await API.link(false)).link}else if(w&&w!==C.me()){const[a,b]=await Promise.all([API.keys(w).catch(()=>null),API.rights(w).catch(()=>null)]);if(ui.who!==w)return;ui.keys=a;ui.rights=b}}catch(e){C.say(e.message)}C.redraw()}
S.openWrite=()=>openPanel('w9');
const close=()=>{const w=ui.who;ui.panel=null;ui.who=null;C.redraw();requestAnimationFrame(()=>(w&&C.$(`#p9 [data-k="nm:${CSS.escape(w)}"]`)||C.$('#p9 .nm'))?.focus())};
const openName=n=>{if(n===C.me())HUD.nav.place('computer');else{const p=T.people.find(q=>q.name===n);if(p&&!p.removed)openPanel('person',n)}};
S.draw=()=>{if(!T){D.mount(h('section',{id:'team'},h('p',{cls:'lead9'},err||'Reading the team\u2026')));if(!err&&!loading)load();return}
 const M=model(),narrow=D.narrow(),tiny=D.width()<560,panel=!!ui.panel,W=D.width()-(narrow?32:56),Wd=panel&&!narrow?W-410:W;
 const sec=h('section',{id:'team'}),L=lede(M),WT=waits();
 const top=h('div',{cls:'tm-top'+(panel&&!narrow?' tm-col':'')});sec.append(top);
 top.append(h('h1',{cls:'tm-lede'},L[0],h('span',{},L[1])));
 if(WT.length)top.append(h('div',{cls:'tm-waits'},WT.map(w=>w.el||h('div',{cls:'tm-wait'},h('p',{},w.t),D.btn(w.b,w.go,'k s')))));
 /* where Huddle's window cannot open, each action that needs it says so where it is (D.win), before it is pressed */
 if(HUD.state?.window?.ok===false)sec.append(h('p',{cls:'sr',id:'nw9'},'Huddle cannot open its window on this computer'+(HUD.state.window.why?': '+String(HUD.state.window.why).replace(/^Huddle cannot open its window on this computer:\s*/,''):'.')));
 const acts=h('div',{cls:'tm-acts'+(narrow||panel?' nar':'')},HUD.screens.write?D.lnk('Write to everyone',()=>{HUD.screens.write.open({where:'team',how:'all'});openPanel('w9')}):null,D.lnk('Invite someone',()=>openPanel('invite',null)),D.lnk('This computer',()=>HUD.nav.place('computer')));
 if(M.people.length>12){const f=D.field('sm tm-find','Find a person',{placeholder:'Find a person',input:v=>{const q=v.trim().toLowerCase();for(const r of document.querySelectorAll('#team .tm-r,#team .tm-list li[data-who]'))r.classList.toggle('tm-miss',!!q&&!r.dataset.who.toLowerCase().includes(q))},enter:()=>{const r=C.$('#team .tm-r:not(.tm-miss)');if(r)openName(r.dataset.who)}});acts.prepend(f)}
 const G=HUD.teamdraw.draw(M,{width:Wd,narrow,tiny,panel,focus:ui.who,onName:openName,onSession:id=>HUD.nav.session(id),onFresh:n=>openPanel('compare',n)});
 if(!narrow&&!panel){D.at(acts,G.nameX,0);G.stage.querySelector('.tm-axis').append(acts)}else if(!panel)sec.append(acts);
 sec.append(G.stage);
 if(panel)G.stage.classList.add('tm-dim');if(ui.who)G.stage.querySelector(`.tm-r[data-who="${CSS.escape(ui.who)}"]`)?.classList.add('keep');
 if(M.hist&&!M.young&&!narrow&&!panel)sec.append(h('p',{cls:'tm-key'},'Left of the line, the 13 days before today: a bead where someone worked in a project you share, and a line of your colour under it where you were in one session together. Work outside your projects is not shown.'));
 if(M.first)sec.append(firstDay());
 if(M.young&&!panel)sec.append(youngSteps(M));
 /* narrow: under the drawing, each person in words, and their 13 days and today under one row of days */
 if(narrow&&!panel&&!M.first){const ul=h('ul',{cls:'tm-list','aria-label':'People'}),sw=W-32;sec.append(ul);
  if(M.hist)ul.append(h('li',{cls:'tm-dhl','aria-hidden':'true'},h('span',{}),HUD.teamdraw.daysHead(sw,M.now,{from:M.from})));
  M.groups.forEach(g=>{if(g.head)ul.append(h('li',{cls:'tm-lh'},h('span',{}),h('p',{},g.head)));for(const n of g.names){const p=M.people.find(q=>q.name===n),s=p.say;
   ul.append(h('li',{cls:(!p.online||p.removed)?'off':'','data-who':n},D.swatch(n,22),h('div',{},h('p',{},h('button',{cls:'nm',on:()=>openName(n)},n===C.me()?'You':n),' ',h('span',{cls:'d'},s.d||'')),s.x?h('p',{cls:'x'},s.x,s.xl?[' ',D.lnk(s.xl[0],s.xl[1])]:null):null,M.hist?HUD.teamdraw.strip(p,sw,M.now,{labels:false,from:M.from}):null)))}})}
 const side=panel?sidePanel(M):null;
 D.mount(sec,side);
 G.place();
 if(side&&!narrow)document.body.classList.add('side9on');else document.body.classList.remove('side9on');
 if(ui.justCompared)setTimeout(()=>{ui.justCompared=null},2000)};

/* the first day alone: what is already true here, and the next step; no one is made up */
function firstDay(){const box=h('div',{cls:'fd9'}),mach=HUD.state?.machine||'this computer';const ag=AG?.agents?.filter(a=>a.state!=='missing')||[],con=ag.filter(a=>a.state!=='found'),found=ag.filter(a=>a.state==='found');
 const step=(n,title,...k)=>h('section',{cls:'fd9s'},h('h2',{},h('span',{cls:'fdn'},String(n)),title),...k);
 box.append(step(1,'Your agents',
  !AG?D.say('Reading this computer\u2026','m'):con.length?D.say(`${C.list(con.map(a=>a.name))} ${con.length===1?'is':'are'} connected on ${mach}. Sessions show on your row as soon as they start.`):ag.length?D.say(`Huddle found ${C.list(found.map(a=>a.name))} on ${mach}, not connected yet.`):D.say(`Huddle found no agent it works with on ${mach}.`),
  found.length?D.row(D.win(D.btn(con.length?'Connect the others':'Connect your agents',()=>HUD.nav.place('computer'),con.length?'k o s':'k s'))):null));
 box.append(step(2,'The team link',ui.link?h('p',{cls:'link9 mono'},ui.link):D.say('Getting the link\u2026','m'),D.row(ui.link?D.copyBtn(ui.link,'Copy the link','k s'):null,D.lnk('Four words for one person instead',()=>openPanel('invite',null))),D.say('Anyone with it can join. Send it privately.','m')));
 box.append(step(3,'Projects',D.say('When someone joins, a project you make together decides which sessions each of you sees. Until then, no session of yours reaches anyone.','m')));
 return box}

/* A young team, the days after it started: what is already true, and what comes next; nothing is made up */
function youngSteps(M){const box=h('div',{cls:'fd9 tm-next'}),mach=HUD.state?.machine||'this computer',me=C.me();
 const ag=AG?.agents?.filter(a=>a.state!=='missing')||[],con=ag.filter(a=>a.state!=='found'),found=ag.filter(a=>a.state==='found');
 const step=(n,title,...k)=>h('section',{cls:'fd9s'},h('h2',{},h('span',{cls:'fdn'},String(n)),title),...k);
 const others=M.people.filter(p=>!p.me&&!p.removed),shared=M.projs.filter(p=>p.people.some(q=>!q.me));
 box.append(step(1,'A project together',shared.length?D.say(shared.map(p=>`${p.name} has ${C.list(p.people.map(q=>q.me?'you':q.name))}.`).join(' ')+' Their sessions show here as they start.')
  :D.say(`You share no project with ${C.list(others.map(p=>p.name))} yet. A project names repositories and people: sessions in those repositories show to those people, and no others.`),
  D.row(shared.length?D.lnk(`Open ${shared[0].name}`,()=>HUD.nav.project(shared[0].name)):D.btn('Make a project',()=>HUD.nav.place('newproj'),'k s'))));
 box.append(step(2,'Your agents',!AG?D.say('Reading this computer\u2026','m'):con.length?D.say(`${C.list(con.map(a=>a.name))} ${con.length===1?'is':'are'} connected on ${mach}.`):ag.length?D.say(`Huddle found ${C.list(found.map(a=>a.name))} on ${mach}, not connected yet.`):D.say(`Huddle found no agent it works with on ${mach}.`),
  found.length?D.row(D.win(D.btn(con.length?'Connect the others':'Connect your agents',()=>HUD.nav.place('computer'),con.length||!shared.length?'k o s':'k s'))):null));
 const unc=others.filter(p=>!KEYS(p.src).all);
 box.append(step(3,'Twelve words',unc.length?D.say(`Read them with ${C.list(unc.map(p=>p.name))}, by voice or in person, before you give anyone rights in your sessions.`):D.say(`Compared with ${C.list(others.map(p=>p.name))}.`),
  unc.length?D.row(...unc.slice(0,3).map((p,i)=>D.btn(`Compare words with ${p.name}`,()=>openPanel('compare',p.name),i?'k o s':'k o s'))):null));
 return box}

/* ---------- the panel ---------- */
function sidePanel(M){const k=ui.panel,w=ui.who,p=T.people.find(q=>q.name===w),S9=[],me=C.me();
 if(k==='w9'||k==='h9'){const WR=HUD.screens.write,x=()=>{if(k==='w9')WR.close();else WR.heldReset();close()};return h('aside',{id:'side9','aria-label':k==='w9'?'Write':'Held for you'},k==='w9'?WR.panel({close:x}):WR.heldPanel({close:x,change:()=>HUD.nav.place('computer')}))}
 const top=(t,as)=>{S9.push(h('button',{cls:'shut',on:close},'Close'),h('h2',{tabindex:-1},t));if(as)S9.push(h('p',{cls:'as'},as))};
 const inSince=p?`In ${T.name} since ${D.day(p.joined)}.${p.by?` ${p.by===me?'You':p.by} let ${w} in.`:''}`:'';
 if(k==='invite'){top('Invite someone','Whoever joins sees names and computers. Projects decide the rest.');
  S9.push(h('h3',{},'The team link'),h('p',{cls:'link9 mono'},ui.link||'Getting the link\u2026'));
  if(ui.newLink)S9.push(D.done('This is the new link. The old one stopped working; everyone already in stays.'));
  S9.push(D.row(ui.link?D.copyBtn(ui.link,'Copy the link','k'):null,ui.newLink?null:D.lnk('Make a new link',async()=>{const r=await D.ask('link',API.link(true));if(r.ok&&r.link){ui.link=r.link;ui.newLink=true;C.redraw()}})),D.say('Anyone with it can join. Send it privately.','m'));
  S9.push(h('h3',{},'Four words for one person'));
  if(ui.words)S9.push(h('p',{cls:'code9b w mono'},ui.words.words),D.say(`They work once, within ${ui.words.hours} hours, while this computer is online.`,'m'),D.row(D.copyBtn(ui.words.words,'Copy the words','k')));
  else S9.push(D.row(D.btn('Make four words',async()=>{const r=await D.ask('words',API.invite(false,24));if(r.ok&&r.words){ui.words={words:r.words,hours:r.hours||24};C.redraw()}},'k o')));
  S9.push(h('h3',{},'Another computer of yours'));const cd=D.code('me-words');
  if(cd)S9.push(D.wcode(cd.code,'These words let a computer in as you, so Huddle asks first. Nothing is made yet.',()=>D.hide('me-words')));
  else if(ui.meWords)S9.push(D.done(ui.meWords));
  else S9.push(D.say('Words that let a computer in as you, not as someone new.','m'),D.row(D.win(D.btn('Make the words',async()=>{const r=await D.ask('me-words',API.invite(true,24));if(r.ok&&r.said&&!r.confirm){ui.meWords=r.said;C.redraw()}},'k o'))));
  if(ui.noWin)S9.push(D.bad(ui.noWin))}
 else if(k==='held'){const m=ui.held,V=C.view()||{},s=(V.sessions||[]).find(x=>x.id===m?.session),who=String(m?.from||'').split('/')[0];
  top('A message held for you',m?`${who}\u2019s agent wrote to your agent in ${s?.label||'your session'} at ${hm(m.at)}.`:null);
  if(m)S9.push(h('div',{cls:'held9'},C.marked(m.text||'')));
  if(ui.passed)S9.push(D.done(ui.passed));
  else if(m)S9.push(D.say('Held until you pass it on. Your agent has not seen it.','m'),D.row(D.btn('Pass it on',async()=>{const r=await D.ask('held',API.viewAct({act:'held',id:m.id,pass:true}));if(r.ok){ui.passed=r.said||'Passed on.';C.refetch(0);C.redraw()}}),D.btn('Refuse',async()=>{const r=await D.ask('held',API.viewAct({act:'held',id:m.id,pass:false}));if(r.ok){ui.passed=r.said||'Refused.';C.refetch(0);C.redraw()}},'k o')))}
 else if(k==='compare'||k==='compared'){top(`Compare words with ${w}`,'By voice or in person.');const KY=ui.keys,cd=D.code('compare');
  if(k==='compared')S9.push(D.done(`Compared. ${w}\u2019s computers count as checked here.`),D.say(`On this computer only. ${w} does the same on their page.`,'m'),D.row(D.btn('Close',close,'k o')));
  else if(cd)S9.push(D.wcode(cd.code,'The window shows the words and computers again. Check them once more there.',()=>D.hide('compare')));
  else if(!KY)S9.push(D.say('Reading the words\u2026','m'));
  else{const ms=p?.machines||[];S9.push(...D.wordsBlock({...KY,theirs:KY.theirs.map(t=>({...t,compared:ms.find(m=>m.name===t.machine)?.compared}))},w),D.say(`Read them to ${w} and listen to ${w}\u2019s. Both of you must see the same computers.`,'m'));
   if(ui.noWin)S9.push(D.bad(ui.noWin));
   S9.push(D.row(D.win(D.btn('They all match',async()=>{ui.noWin=null;const r=await D.ask('compare',API.compare(w,KY.digest));if(r.ok&&!r.confirm)S.confirmed('compare',{state:'confirmed'})})),D.btn('They do not',()=>{ui.cmpBad=true;C.redraw()},'k o')));
   if(ui.cmpBad)S9.push(h('div',{cls:'sure'},h('p',{},`Then someone may be in ${T.name} as ${w}, or as you. Give ${w} nothing until you know. If ${w} does not know one of these computers, take it out.`),D.row(...ms.map(m=>D.btn(`Take out ${m.name}`,()=>{ui.panel='person';ui.sureMachine=m.name;C.redraw()},'k o')))))}}
 else if(k==='give'){top(w,inSince);giveBlock(S9,w)}
 else if(k==='person'&&p){top(w,inSince);const mp=M.people.find(q=>q.name===w);
  if(w!==C.me()&&HUD.screens.write)S9.push(D.row(D.lnk(`Write to ${w}`,()=>{HUD.screens.write.open({where:'team',how:'person:'+w});openPanel('w9')})));
  if(mp){if(mp.say.d)S9.push(h('p',{cls:'tm-pl'},mp.say.d[0].toUpperCase()+mp.say.d.slice(1)+'.'));
   S9.push(h('h3',{},isFinite(T.since)&&T.since>K.days(Date.now())[0].end?'The days since the team began, in your projects':'The last 13 days, in your projects'));const box=h('div',{cls:'strip9'});S9.push(box);requestAnimationFrame(()=>box.append(HUD.teamdraw.strip(mp,Math.max(200,box.clientWidth||330),Date.now(),{from:isFinite(T.since)?T.since:null})));
   const nd=mp.hist.filter(Boolean).length,nt=mp.tog.filter(Boolean).length;
   S9.push(D.say(!DAYS?'This Huddle does not keep each person\u2019s days yet.':nd?`${w} worked in your projects on ${C.plural(nd,'day')} of the 13${nt?`, and was in one session with you on ${nt}. There your colour runs under ${w}\u2019s`:''}.`:`Nothing of ${w}\u2019s in your projects in these 13 days.`,'m'))}
  S9.push(h('h3',{},'Computers'),h('ul',{cls:'pc9'},[...p.machines].sort((a,b)=>(b.compared?1:0)-(a.compared?1:0)||a.joined-b.joined).map(m=>pcRow(p,m))));
  const kk=KEYS(p);if(kk.ch)S9.push(D.say(`If ${w} did not add ${C.list(kk.ch.map(c=>c.name))}, take ${kk.ch.length===1?'it':'them'} out.`,'m'),D.row(D.btn('Compare again',()=>openPanel('compare',w))));
  else if(kk.none)S9.push(D.row(D.btn('Compare words',()=>openPanel('compare',w),'k o')));
  else S9.push(D.row(D.lnk('Forget the compared words',async()=>{const r=await D.ask('forget',API.forget(w));if(r.ok)load()})));
  rights(S9,w);
  if(ui.sureTeam)S9.push(D.sure(`Take ${w} out of ${T.name}?`,`${w}\u2019s computers stop reaching yours and ${w} leaves every project. To come back ${w} needs the team link, so make a new one if ${w} has it.`,`Take ${w} out`,async()=>{const r=await D.ask('remove',API.removeFromTeam(w,null));if(r.ok){ui.sureTeam=false;close();load()}},`Keep ${w}`,()=>{ui.sureTeam=false;C.redraw()}));
  else S9.push(h('div',{cls:'mt3'},D.lnk(`Take ${w} out of ${T.name}`,()=>{ui.sureTeam=true;C.redraw()})))}
 const a=h('aside',{id:'side9','aria-label':'Details'},...S9);if(D.narrow())requestAnimationFrame(()=>a.scrollIntoView({block:'start',behavior:'auto'}));return a}
function pcRow(p,m){const col=D.col(p.name),s=D.svg(30,12);s.append(D.fibre(m.online?'M2 6H28':'M2 6H18',col,5,{dash:D.dash(p.name)}));if(!m.online)s.append(D.ring(24,6,col,3.6));
 const anyC=p.machines.some(x=>x.compared),t=[m.online?`Online${m.via?(m.via==='relay'?', through the relay':', directly'):''}.`:`Offline since ${since(m.seen)}.`,m.compared?' Words compared.':anyC?` Let in ${since(m.joined)}${m.by_machine?', by '+m.by_machine:''}. Words not compared yet.`:''].join('');
 const li=h('li',{},s,h('div',{},h('b',{},m.name),h('span',{cls:m.compared===false&&anyC?'w':''},t)));
 if(ui.sureMachine===m.name)return h('li',{cls:'sure9'},D.sure(`Take ${m.name} out of ${T.name}?`,`It stops reaching your computers and leaves every project. It can come back only with the link or four words.`,`Take ${m.name} out`,async()=>{const r=await D.ask('remove',API.removeFromTeam(p.name,m.name));if(r.ok){ui.sureMachine=null;load()}},'Keep it',()=>{ui.sureMachine=null;C.redraw()}));
 li.append(D.lnk('Take out',()=>{ui.sureMachine=m.name;C.redraw()},{'aria-label':`Take ${m.name} out`}));return li}
const RW={'watch-full':'Watch your sessions in full','drive':'Drive when you let them','approve':'Approve commands'},RG={'watch-full':'Watch in full','drive':'Drive when they let you','approve':'Approve commands'};
function rights(S9,w){const R=ui.rights;S9.push(h('h3',{},`${w} may, in your sessions`));if(!R){S9.push(D.say('Reading\u2026','m'));return}
 S9.push(R.gave.length?h('ul',{cls:'l9'},R.gave.map(g=>h('li',{},h('div',{},h('b',{},RW[g.right]||g.right),h('span',{},`${g.session||g.project}, until ${D.when(g.until)}`)),D.lnk('Take back',async()=>{const r=await D.ask('revoke',API.revoke(g.grant));if(r.ok)loadPanel()},{'aria-label':`Take back: ${RW[g.right]||g.right}`})))):D.say('Nothing.','m'));
 S9.push(D.row(R.projects?.length?D.lnk(`Give ${w} more`,()=>{ui.panel='give';ui.give=null;C.redraw()}):D.say(`You share no project with ${w}, so there is nothing to give.`,'m'),R.gave.length>1?D.lnk('Take back everything',async()=>{const r=await D.ask('revoke-all',API.revokeAll(w));if(r.ok)loadPanel()}):null));
 if(R.got.length)S9.push(h('h3',{},`You may, in ${w}\u2019s sessions`),h('ul',{cls:'l9'},R.got.map(g=>h('li',{},h('div',{},h('b',{},RG[g.right]||g.right),h('span',{},`${g.session||g.project}, until ${D.when(g.until)}`)),D.lnk('Drop',async()=>{const r=await D.ask('drop',API.drop(g.grant));if(r.ok)loadPanel()},{'aria-label':`Drop: ${RG[g.right]||g.right}`})))));
 const P={accept:'delivered to your agents',hold:'held for you',refuse:'refused'},pol=R.inbound||'hold',def=R.inbound_default||'hold';
 S9.push(h('h3',{},`Messages from ${w}\u2019s agents`),h('p',{cls:'say'},'They are ',D.pick(P[pol],[['accept',P.accept],['hold',P.hold],['refuse',P.refuse]].filter(o=>!(HUD.state?.window?.ok===false&&o[0]==='accept'&&pol!=='accept')),async v=>{const r=await D.ask('inbound:'+w,API.inbound(w,v));if(r.ok)loadPanel();else C.redraw()},`Messages from ${w}\u2019s agents`),pol===def?', as for everyone.':'.',HUD.state?.window?.ok===false&&pol!=='accept'?h('span',{cls:'nwn'},' Delivered needs Huddle\u2019s window, which cannot open on this computer.'):null));
 const cd=D.code('inbound:'+w);if(cd)S9.push(D.wcode(cd.code,`Delivered means ${w}\u2019s agents reach yours without asking you first.`,()=>D.hide('inbound:'+w)))}
function giveBlock(S9,w){const R=ui.rights;if(!R){S9.push(D.say('Reading\u2026','m'));return}
 const max=R.max_hours||8,g=ui.give||(ui.give={right:'watch-full',project:R.projects[0],session:null,hours:1});
 const RT={'watch-full':'watch in full','approve':'approve commands','drive':'drive when you allow it'},sess=(R.sessions||[]).filter(s=>s.project===g.project);
 const lens=[...new Set([1,4,max].filter(x=>x<=max))].map(x=>[x,x===max?`${C.plural(x,'hour')}, the longest you allow`:C.plural(x,'hour')]);
 S9.push(h('h3',{},`${w} may, in your sessions`),R.gave.length?h('ul',{cls:'l9'},R.gave.map(x=>h('li',{},h('div',{},h('b',{},RW[x.right]||x.right),h('span',{},`${x.session||x.project}, until ${D.when(x.until)}`)),D.lnk('Take back',async()=>{const r=await D.ask('revoke',API.revoke(x.grant));if(r.ok){ui.given=null;loadPanel()}},{'aria-label':`Take back: ${RW[x.right]||x.right}`})))):D.say('Nothing yet.','m'));
 S9.push(h('h3',{},`Give ${w} more`));const cd=D.code('give');
 if(cd)S9.push(h('p',{cls:'give'},'Let ',w,' ',h('b',{},RT[g.right]),' in ',h('b',{},g.project),', ',h('b',{},g.session||'every session'),', for ',h('b',{},C.plural(g.hours,'hour')),'.'),D.wcode(cd.code,`The window says what ${w} may do, where, and until when.`,()=>D.hide('give')));
 else if(ui.given)S9.push(D.done(`Given: ${w} may ${RT[g.right]} in ${g.project}, ${g.session?g.session+' only':'every session'}, for ${C.plural(g.hours,'hour')}. Take it back above, at any time.`),D.row(D.lnk('Back',()=>{ui.panel='person';ui.given=null;loadPanel()})));
 else S9.push(h('p',{cls:'give'},'Let ',w,' ',D.pick(RT[g.right],Object.entries(RT),v=>{g.right=v;C.redraw()},'What'),' in ',D.pick(g.project,R.projects,v=>{g.project=v;g.session=null;C.redraw()},'Project'),', ',D.pick(g.session||'every session',[[null,'every session'],...sess.map(s=>[s.label,s.label+' only'])],v=>{g.session=v;C.redraw()},'Sessions'),', for ',D.pick(C.plural(g.hours,'hour'),lens,v=>{g.hours=v;C.redraw()},'How long'),'.'),
  ui.noWin?D.bad(ui.noWin):null,D.row(D.win(D.btn('Give',async()=>{ui.noWin=null;const r=await D.ask('give',API.grant(w,g.right,g.project,g.hours*60,g.session));if(r.ok&&!r.confirm){ui.given=true;C.redraw()}}))),D.say('Huddle asks in its window first. Taking it back works at once.','m'))}
}
