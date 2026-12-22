'use strict';
/* Start: the first minutes, from the first opening of Huddle to the first session together (design/r-first). This
   file knows what is true, from Huddle's answers, and what each press does; first.js draws it. Before a team: your
   name, start or join, the team's name, how it connects, the link and every refusal of it. In the team, for the one
   who started it and for the one who joined: the agents, the link, the friend who arrives, the twelve words, the
   first project, the first session together. After each step the screen shows what is now true and the one next
   step. Also: joining as another computer of yours, and leaving or being taken out. */
{
const C=HUD.core,D=HUD.draw,API=HUD.api,{h}=C,F=HUD.first,MIN=60000;
const ui={step:'first',name:'',team:'',relay:null,relayAddr:null,relayUrl:'',relayTest:null,relayMsg:null,relayKey:null,relayServes:false,relayWhy:null,relaySaid:null,addrs:[],
 text:'',read:null,err:null,joinName:'',left:null,from:null,tried:null,otherPeople:[],
 agents:null,missing:null,service:true,out:new Set(),agentsAt:null,agentsSkip:false,cancelled:false,limit:null,
 link:null,words:null,copied:null,oldCopied:null,renewed:null,
 cmp:null,cmpBad:false,cmpLater:false,cmpAt:null,
 projOpen:false,proj:'',repo:'',repoTyped:'',repoTyping:false,reposSeen:null,projAt:null,
 folder:'',folderTyping:false,folders:null,letAt:null,
 teamData:null,PJ:null,VW:null,gave:null,seen:Date.now(),snap:null};
const S={};HUD.screens.start=S;
const PRE=['first','name','relay','working','restart','fail','paste','not-link','read','joining','taken','name-bad','old','used','unanswered','offline','other'];
/* o.left: this computer just left a team. o.join: someone in a team asks to join another one (This computer, Team):
   the paste step, and joining says which team it leaves first */
S.open=o=>{if(o.left){ui.left=o.left;ui.step='first';ui.from='left';ui.err=null}if(o.join){ui.left=null;ui.from=null;ui.read=null;ui.text='';ui.err=null;ui.step='paste';ui.inTeam=!!HUD.state?.team}};
S.head=()=>{};
S.refresh=()=>{if(inTeam())poll()};
const inTeam=()=>!PRE.includes(ui.step)&&!!HUD.state?.team;
const home=()=>{if(HUD.state?.team){ui.read=null;ui.text='';ui.err=null;HUD.nav.place('team')}else go('first',{read:null,text:'',err:null})};
const go=(step,o={})=>{Object.assign(ui,o);ui.step=step;C.redraw();requestAnimationFrame(()=>{const f=C.$('#p9 [data-first]');if(f)f.focus({preventScroll:true});else C.$('#f1h')?.focus({preventScroll:true})})};

/* ---------- the restart: Huddle stops and starts again on purpose after a team is made or joined ---------- */
/* only a restart this screen asked for (a team started or joined here) is told as one: any other is told as itself */
S.restarting=()=>{if(!['working','joining','restart'].includes(ui.step))return false;if(ui.step!=='restart')go('restart');return true};
S.resumed=async()=>{ui.err=null;await joinedAgentsLoad();const was=HUD.state?.team?.name;let st=null;try{st=await API.state()}catch(e){}if(st){HUD.state=st;HUD.nav.setMe(st.me)}
 /* back in no team, though this page knew one and did not leave it: a teammate took this computer out */
 if(st&&!st.team&&was&&ui.from!=='left'){go('first',{left:{team:was,others:others().map(p=>p.name),out:true},from:'left',err:null});return}
 if(ui.from==='left'){go('first');return}
 /* the team was made or joined from another window of this page: told from what is true, not from this window's steps */
 if(st?.team&&ui.from!=='start'&&ui.from!=='join'){ui.team=st.team.name;ui.read=null;ui.err=null;ui.from=null}
 await HUD.screens.team.prime?.();
 let t=null;try{t=await API.people()}catch(e){}ui.teamData=t;if(t)D.setTeam(t.people);
 if(ui.from!=='start'&&ui.from!=='join'){const me=t?.people.find(p=>p.me),here=me?.machines.find(m=>m.here);
  /* no one let this computer in, and it was first: it started the team */
  ui.from=me&&!here?.by_machine&&!t.people.some(p=>!p.me&&(p.joined||0)<(me.joined||0))?'start':'join'}
 go('in');loadFirstRun()};
S.failed=()=>go('fail');

/* the agents of this computer: the ones found here, each included until left out; the ones not found, by name */
const readAgents=c=>{ui.agents=c.agents.filter(a=>a.state!=='missing');const miss=c.agents.filter(a=>a.state==='missing').map(a=>a.name);ui.missing=miss.length&&!ui.agents.length?null:null;ui.service=c.service!==false};
const joinedAgentsLoad=async()=>{try{readAgents(await API.computer())}catch(e){}};
async function loadFirstRun(){if(!ui.agents)await joinedAgentsLoad();if(!ui.agents)ui.agents=[];C.redraw();
 if(ui.from==='start')try{ui.link=(await API.link(false)).link}catch(e){}C.redraw();watch()}

/* ---------- what is true now, read every few seconds while this screen shows the team ---------- */
/* Someone joins, a project is made, a session goes live: read every few seconds while the first minutes show, and
   drawn again only when what is drawn changed (and once a minute, for the clock). */
let watchT=0,key='';
async function poll(){let t=null;try{t=await API.people()}catch(e){return}if(!t)return;D.setTeam(t.people);ui.teamData=t;
 const fr=friend();
 if(fr){try{ui.PJ=await API.projects()}catch(e){}
  try{ui.VW=await API.view(HUD.time.midnight(Date.now()))}catch(e){}
  /* whether the friend may join my session: a live right to watch it in full, given from here */
  const T0=truth();if(T0.k==='session-let'||T0.k==='session-live'){try{ui.gave=(await API.rights(fr.name)).gave}catch(e){}}}
 const T=truth();if(T.project&&!T.session&&T.starter&&!ui.folders){ui.folders=[];API.folders().then(f=>{const reps=T.project.repos;ui.folders=(f.ran||[]).filter(x=>!f.off.includes(x.folder)&&(!x.repo||reps.includes(x.repo))).map(x=>x.folder);if(!ui.folder&&ui.folders[0])ui.folder=ui.folders[0];C.redraw()}).catch(()=>{})}
 const k=JSON.stringify([T.k,Math.floor(Date.now()/MIN),T.people.map(p=>[p.name,p.online,p.how]),T.compared,T.project,T.session,T.agents.map(a=>a.state)]);
 if(k!==key){key=k;C.redraw()}}
function watch(){clearTimeout(watchT);if(!inTeam()||HUD.nav.where()!=='start')return;(document.hidden?Promise.resolve():poll()).then(()=>{watchT=setTimeout(watch,4000)})}

/* ---------- starting ---------- */
function toRelay(){const name=myName(),team=ui.team.trim();if(!name){go('first',{err:{msg:'Type the name teammates will see.'}});return}
 if(!/^[a-z0-9][a-z0-9-]{0,31}$/i.test(team)){ui.err={msg:'A team name is letters, numbers and dashes, up to 32.'};C.redraw();return}
 /* a Huddle that takes no relay choice (before the relay work) is asked none: the step would offer what it cannot do */
 if(!HUD.state?.relays){create();return}
 go('relay',{err:null})}
const myName=()=>(ui.name||HUD.state?.suggest||'').trim();
const relayOf=()=>ui.relay==='pc'?{kind:'here',address:(ui.relayAddr||'').trim()}:ui.relay==='own'?{kind:'own',url:ui.relayUrl.trim()}:ui.relay==='none'?{kind:'none'}:null;
async function create(){const name=myName(),team=ui.team.trim();if(!name){go('first',{err:{msg:'Type the name teammates will see.'}});return}
 if(!/^[a-z0-9][a-z0-9-]{0,31}$/i.test(team)){ui.err={msg:'A team name is letters, numbers and dashes, up to 32.'};C.redraw();return}
 if(ui.relay==='pc'&&!(ui.relayAddr||'').trim()){ui.err={msg:'Type the address teammates reach this computer at first.'};C.redraw();return}
 ui.err=null;ui.from='start';go('working');const r=await D.ask('start',API.createTeam(team,name,false,relayOf()));
 if(!r.ok){go('name',{err:{msg:r.error}});return}if(!r.restart){S.resumed()}}
/* each way a relay test fails, told apart by Huddle (relay_test_why in computer.rs), in the page's words */
const relaySaid=(why,u)=>{const host=u.replace(/^\w+:\/\//,'').replace(/[:/].*$/,'');return{tls:[`${u} answered, but not over https.`,'If the relay runs without TLS, write http:// before its address. If it has TLS, check the port.'],
 cert:[`${u} answered, with a certificate this computer does not trust.`,'Give the server a certificate from a known authority, or reach it with http:// over a network you trust.'],
 'not-relay':[`Something answered at ${u}, and it is not a Huddle relay.`,'Check the port, and that huddle relay serve runs there.'],
 address:['That is not an address.','A relay\u2019s address looks like relay.example.org, or http://10.0.0.5:3340 on your own network.'],
 name:[`No computer answers to the name ${host}.`,'Check the spelling. On a VPN, this computer needs to be connected to it.'],
 nothing:[`Nothing answered at ${u}.`,'Check that the server runs, the port, and that its firewall lets computers in.'],
 slow:[`${u} did not answer in time.`,'A firewall may drop what it does not let in. Check that it lets computers in on that port.']}[why]||null};
async function test(){const u=ui.relayUrl.trim();if(!u){ui.relayTest='bad';ui.relaySaid=['Type the relay\u2019s address first.',''];C.redraw();return}ui.relayTest='testing';C.redraw();
 try{const r=await API.relayTest(u);ui.relayKey=r.key||null;ui.relayServes=r.serves===true;ui.relayTest=r.ok?'ok':r.serves===false?'key':r.answered?'refused':'bad';ui.relayMsg=r.said||null;ui.relaySaid=relaySaid(r.why,u)}
 catch(e){ui.relayTest='bad';ui.relaySaid=e.why==='missing'?['This Huddle cannot test a relay yet.','It is tried when Huddle starts again.']:[e.message,'']}C.redraw()}

/* ---------- joining ---------- */
let readT=0,readN=0;
/* Reading tells only what the link holds: the team's name and how many computers it names. Four words hold nothing to
   show before joining. */
async function read(){const t=ui.text.trim();if(!t)return;const n=++readN;const r=await D.ask('read',API.readLink(t));if(n!==readN)return;
 if(!r.ok){const why=r.why==='bad'?'not-link':r.why;go(['old','used'].includes(why)?why:'not-link',{read:null,err:{msg:r.error}});return}
 if(!ui.joinName)ui.joinName=myName();
 ui.read={team:r.kind==='link'?r.team:null,computers:r.computers||0,kind:r.kind,name:null,here:r.here||null};ui.err=null;go('read')}
/* a refusal here has its own step that says it in the page's words: Huddle's own sentence is not announced over it */
const quiet=async p=>{try{const r=await p;if(r.restart)HUD.screens.stopped?.restart(r.restart);return{ok:true,...r}}catch(e){return{ok:false,error:e.message,why:e.why||null,answer:e.data||null}}};
/* Each refusal is told apart by Huddle (src/invite.rs, Refusal), and each has its own step here. */
async function join(leave){const name=(ui.read?.kind==='me'?ui.read.name:ui.joinName||myName()).trim();if(!name){ui.err={msg:'Type the name teammates will see.'};C.redraw();return}
 if(ui.step==='taken'&&name===ui.err?.name){C.$('#p9 [data-k^="f:Your name"]')?.focus();return}
 ui.from='join';go('joining');const r=await quiet(API.joinTeam(ui.text.trim(),name,leave));
 if(r.ok){if(r.team)ui.read.team=r.team;if(!r.restart)S.resumed();return}
 const w=r.why;
 if(w==='taken')go('taken',{err:{name,msg:r.error}});
 else if(w==='theirs'){ui.read.kind='me';ui.read.name=r.answer.refusal.person;go('read',{err:null})}
 else if(w==='other'){const o=(HUD.state?.people||[]).filter(n=>n!==HUD.state?.me);go('other',{err:{other:ui.read.here?.name||HUD.state?.team?.name||'another team',msg:r.error},otherPeople:o})}
 else if(w==='offline'||w==='unanswered')go(w,{tried:Date.now()});
 else if(w==='old'||w==='used')go(w,{err:{msg:r.error}});
 else if(w==='bad')go('not-link',{err:{msg:r.error}});
 else if(w==='name')go('name-bad',{err:{msg:r.error}});
 else go('read',{err:{msg:r.error}})}

/* ---------- in the team ---------- */
/* the people in the team besides you, in the order they joined */
const others=()=>(ui.teamData?.people||[]).filter(p=>!p.me&&!p.removed).sort((a,b)=>(a.joined||0)-(b.joined||0));
/* the one the next steps are about: for whoever started the team, the first who came; for a joiner, whoever let
   this computer in */
const friend=()=>{const os=others();if(!os.length)return null;if(ui.from==='join'){const me=ui.teamData.people.find(p=>p.me),by=me?.machines.find(m=>m.here)?.by;return os.find(p=>p.name===by)||os[0]}return os[0]};
const how=m=>m?.via==='direct'?`directly${m.rtt!=null?`, ${m.rtt} ms`:''}`:m?.via==='relay'?`through the relay${m.rtt!=null?`, ${m.rtt} ms`:''}`:null;
/* an agent connected with a step left: the step, as the checks say to do it */
const stepLeft=a=>{const t=a.problems?.[0]?.todo;return t&&!/`/.test(t)?t.replace(/^./,c=>c.toLowerCase()).replace(/\.?$/,'.'):'one step there.'};
/* what the session is about, as Huddle knows it: its latest prompt, else its own label when that says more than the
   project's name, else the agent and the folder; plain: the title already names the agent */
const label=(s,proj)=>{const p=s.line?.kind==='prompt'&&s.line.text?s.line.text.split('\n')[0].slice(0,80):null;if(p)return{title:p};
 if(s.label&&s.label!==proj&&s.label!==String(s.repo||'').split('/').pop())return{title:s.label};
 return{title:`${C.agentName(s.agent)} in ${s.repo?String(s.repo).split('/').pop():proj}`,plain:true}};

function truth(){const st=HUD.state||{},now=Date.now(),t=ui.teamData;
 const T={k:ui.step,pre:true,now,me:st.me||myName(),machine:st.machine||'',u:ui,read:ui.read,err:ui.err,people:[],agents:[],starter:ui.from!=='join',noWindow:st.window?.ok===false};
 ui.askName=ui.step==='first';ui.forkMid=ui.step==='first';ui.pulse=['restart','working','joining'].includes(ui.step);ui.cut=['restart','fail'].includes(ui.step);
 ui.failHow=HUD.stoppedHow?.()||null;ui.code=null;
 if(ui.step==='first'&&ui.left){T.past={team:ui.left.team,others:ui.left.others||[],out:!!ui.left.out};
  /* the team just left, drawn as this page last saw it: strands that end where this computer stopped seeing them */
  const s=ui.snap;if(s&&s.team?.name===ui.left.team)return{...s,k:'first',now,u:ui,pre:false,step:null,past:{...T.past,until:s.now},session:null}}
 if(PRE.includes(ui.step)||!t||!st.team)return T;
 const meP=t.people.find(p=>p.me)||{machines:[]},here=meP.machines.find(m=>m.here)||meP.machines[0]||{};
 T.pre=false;T.team={name:t.name,since:t.since};T.joined=here.joined||meP.joined||now;T.by=here.by_machine||null;T.byPerson=here.by||null;T.second=ui.read?.kind==='me';
 T.opened=Math.min(st.firstOpened&&st.firstOpened<=T.joined?st.firstOpened:Math.min(ui.seen,T.joined),T.starter?t.since:T.joined);
 /* the agents: found here (each included until left out), connected, with one step left, or waiting on a window that
    cannot open here */
 T.agents=(ui.agents||[]).map(a=>({id:a.id,name:a.name,short:C.agentName(a.kind,1)||a.name,step:stepLeft(a),
  state:a.state==='connected'?'connected':a.state==='unfinished'?'unfinished':ui.out.has(a.id)?'out':T.noWindow?'nowin':'found',at:ui.agentsAt||T.opened}));
 T.people=others().map(p=>{const ms=p.machines,m=ms.find(x=>x.online)||ms[0]||{},on=ms.some(x=>x.online);
  return{name:p.name,machine:m.name,machines:ms.map(x=>x.name),joined:p.joined||m.joined||now,online:on,since:on?null:Math.max(0,...ms.map(x=>x.since||x.seen||0))||null,how:how(ms.find(x=>x.online&&x.via)),by:m.by_machine||null,keys:p.keys,first:(p.joined||0)<=(t.since||0),compared_at:Math.max(0,...ms.map(x=>x.compared_at||0))||null}});
 const fr=friend(),fp=fr?T.people.find(p=>p.name===fr.name):null;
 T.other=fp?.name||(T.starter?null:T.people[0]?.name)||null;T.otherMachine=fp?.machine||null;T.friend=fp;
 if(fp&&fp.keys==='verified')T.compared=fp.compared_at||ui.cmpAt||fp.joined;
 T.link={copied:ui.copied,words:!!ui.words,renewed:ui.renewed,old:ui.oldCopied};
 /* the first project with the friend in it, and the first live session in it */
 const pj=(ui.PJ?.projects||[]).filter(p=>fp&&p.people.includes(fp.name)&&p.people.includes(T.me)).sort((a,b)=>(a.created||0)-(b.created||0))[0];
 if(pj)T.project={name:pj.name,at:pj.created||ui.projAt||now,repos:pj.repos.length?pj.repos:[pj.name]};
 const host=T.starter?T.me:fp?.name,VW=ui.VW;
 const sx=pj&&VW?(VW.view?.sessions||[]).filter(s=>s.person===host&&!s.end&&(T.starter?s.live:s.online)&&(s.projects||[]).includes(pj.name)).sort((a,b)=>a.start-b.start)[0]:null;
 if(sx){const guest=T.starter?fp.name:T.me,mark=(sx.strand?.marks||[]).find(m=>m.kind==='joined'&&m.person===guest),inIt=T.starter?!!mark:(VW.live||[]).some(x=>x.session===sx.id&&x.role==='guest');
  const L=label(sx,pj.name);T.session={id:sx.id,label:sx.label||sx.id,at:sx.start,title:L.title,plain:!!L.plain,where:pj.name,agentName:C.agentName(sx.agent),host:sx.person,machine:T.starter?T.machine:fp.machine,in:inIt?(mark?.at||ui.joinedAt||now):null};
  if(!T.starter){const mine=(VW.view?.projects||[]).find(p=>p.name===pj.name)?.people.find(q=>q.me);T.mayJoin=!!mine?.may?.some(m=>m.grantor===sx.person&&m.right==='watch-full'&&(!m.session||m.session===sx.label||m.session===sx.id))}
  else T.friendMay=!!(ui.gave||[]).some(g=>g.right==='watch-full'&&(!g.project||g.project===pj.name))}
 T.k=T.starter?kStarter(T,fp,now):kJoiner(T,fp);
 const cd=D.code(CODE[T.k]);ui.code=cd?.code||null;
 /* kept for when this computer leaves the team, or is taken out of it */
 ui.snap={...T,u:null};
 return T}
/* the code for Huddle's window, by the step that shows it */
const CODE={'agents-code':'agents','b-agents-code':'agents-join','compare-code':'compare-run','b-compare-code':'compare-run','project-code':'pmake-first','session-code':'new-first','session-let-code':'grant-first'};
function kStarter(T,fr,now){const ag=T.agents,found=ag.filter(a=>a.state==='found'),out=ag.filter(a=>a.state==='out'),nowin=ag.some(a=>a.state==='nowin');
 if(!fr){if(D.code('agents'))return'agents-code';
  if(!ui.agentsSkip&&(found.length||out.length)){if(ui.limit>now)return'agents-limit';if(ui.cancelled&&found.length)return'agents-cancelled';return out.length?'agents-out':'started'}
  if(ui.copied){if(ui.renewed)return'link-new';return now-ui.copied>30*MIN?'waiting-later':'waiting'}
  if(ui.words)return'link-words';if(nowin)return'agents-nowin';if(!ag.length)return'agents-none';return'link'}
 if(D.code('compare-run'))return'compare-code';if(ui.cmpBad)return'compare-not';if(ui.cmp)return'compare';
 if(!T.compared&&!ui.cmpLater)return'arrived';
 if(!T.project){if(D.code('pmake-first'))return'project-code';return ui.projOpen?'project-name':'compared'}
 if(!T.session){if(D.code('new-first'))return'session-code';return'project-made'}
 if(T.session.in)return'together';if(D.code('grant-first'))return'session-let-code';return T.friendMay?'session-live':'session-let'}
function kJoiner(T,fr){if(!fr||T.second)return'b-joined';const found=T.agents.filter(a=>a.state==='found');
 if(D.code('compare-run'))return'b-compare-code';if(ui.cmpBad)return'b-compare-not';if(ui.cmp)return'b-compare';
 if(!T.compared&&!ui.cmpLater)return'b-joined';
 if(D.code('agents-join'))return'b-agents-code';if(found.length&&!ui.agentsSkip)return'b-compared';
 if(!T.project)return'b-agents-done';if(!T.session)return'b-added';if(T.session.in)return'b-together';return T.mayJoin?'b-session':'b-session-wait'}

/* ---------- what each press does ---------- */
const copyBtn=(text,lab,cls,after)=>h('button',{cls:cls==='lnk'?'lnk':cls,'data-k':'copy:'+lab,on:e=>{const b=e.currentTarget;navigator.clipboard?.writeText(text).then(()=>{b.textContent='Copied';C.say('Copied');after?.()},()=>{b.textContent='Select it and copy';C.say('This browser did not let the page copy. Select the text and copy it.')})}},lab);
D.copyBtn=(text,lab,cls)=>copyBtn(text,lab,cls||'k');
async function connect(){const ids=(ui.agents||[]).filter(a=>a.state==='found'&&!ui.out.has(a.id)).map(a=>a.id);if(!ids.length){ui.agentsSkip=true;C.redraw();return}
 ui.cancelled=false;const where=ui.from==='join'?'agents-join':'agents';const r=await D.ask(where,API.connectAgents(ids,ui.from==='join'?null:ui.service?true:null));
 if(r.ok&&!r.confirm)afterConnect();
 else if(!r.ok&&LIMIT.test(r.error||'')){await limited(r.error);C.redraw();setTimeout(C.redraw,ui.limit-Date.now()+500)}
 else C.redraw()}
/* Huddle opens its window three times in ten minutes at most: when it opens again, as Huddle says */
const LIMIT=/three times|three confirmation windows/i;
async function limited(said){let at=null;try{at=(await API.hosting()).windows?.free_at||null}catch(e){}const m=/in (\d+) minute/.exec(said||'');ui.limit=at||Date.now()+(m?+m[1]:10)*MIN}
async function afterConnect(){ui.agentsAt=Date.now();await joinedAgentsLoad();C.redraw()}
S.confirmed=(where,s)=>{const ok=s?.state==='confirmed';
 if(where==='agents'||where==='agents-join'){if(ok)afterConnect();else{ui.cancelled=true;C.redraw()}}
 else if(where==='compare-run'){if(ok){ui.cmp=null;ui.cmpAt=Date.now()}poll().then(C.redraw)}
 else if(where==='pmake-first'){if(ok){ui.projOpen=false;ui.projAt=Date.now()}poll().then(C.redraw)}
 else if(where==='new-first'||where==='grant-first'){poll().then(C.redraw)}
 else C.redraw()};
const A={
 winNote:()=>D.winNote(),
 relays:()=>!!HUD.state?.relays,
 nameField:()=>{const f=D.field('mid f1me','Your name',{value:ui.name||HUD.state?.suggest||'',input:v=>{ui.name=v;ui.joinName=v},max:32});f.dataset.first=1;return f},
 toName:()=>go('name',{err:null}),toPaste:()=>go('paste',{err:null}),home,
 teamField:()=>{const f=D.field('big f1team','Team name',{placeholder:'Your team\u2019s name',value:ui.team,enter:toRelay,max:32,input:v=>{ui.team=v;const bad=!!v.trim()&&!/^[a-z0-9][a-z0-9-]{0,31}$/i.test(v.trim());const was=ui.teamSt,now=(v.trim()?1:0)+(bad?2:0);ui.teamSt=now;ui.err=bad?{msg:'A team name is letters, numbers and dashes, up to 32.'}:null;if(was!==now)C.redraw();const b=C.$('#p9 [data-k=name-next]');if(b){const off=!v.trim()||bad;b.disabled=off;if(off)b.setAttribute('aria-disabled','true');else b.removeAttribute('aria-disabled');b.classList.toggle('idle',off);b.onclick=off?null:toRelay;if(!HUD.state?.relays)b.textContent=`Start ${v.trim()||'the team'}`}}});f.dataset.first=1;return f},
 toRelay,
 pickRelay:id=>{ui.relay=id;ui.relayTest=null;ui.relayMsg=null;ui.relaySaid=null;ui.err=null;const st=HUD.state||{};ui.addrs=st.relayAddresses||[];if(id==='pc'&&ui.relayAddr==null)ui.relayAddr=ui.addrs[0]?.address||st.relayAddress||'';C.redraw()},
 addrField:()=>D.field('code sm f1addr','The address teammates reach it at',{value:ui.relayAddr||'',placeholder:'a name or address',input:v=>{ui.relayAddr=v}}),
 setAddr:a=>{ui.relayAddr=a;C.redraw()},
 urlField:()=>D.field('code sm f1addr','The relay\u2019s address',{value:ui.relayUrl,placeholder:'relay.example.org',input:v=>{ui.relayUrl=v;if(ui.relayTest){ui.relayTest=null;ui.relayMsg=null;ui.relaySaid=null;C.redraw()}},enter:test}),
 test,start:create,
 copy:(text,lab,cls,after)=>copyBtn(text,lab,cls,after),
 retry:()=>{go('restart');HUD.screens.stopped.retry()},
 /* the agents */
 toggleAgent:id=>{if(ui.out.has(id))ui.out.delete(id);else ui.out.add(id);C.redraw()},
 connect,skipAgents:()=>{ui.agentsSkip=true;C.redraw()},
 hideCode:()=>{const k=Object.entries(CODE).find(([s])=>s===truth().k)?.[1];if(k)D.hide(k)},
 /* the link */
 copiedLink:()=>{ui.copied=Date.now();C.redraw()},
 words:async()=>{const r=await D.ask('words',API.invite(false,24));if(r.ok&&r.words){ui.words={words:r.words,hours:r.hours||24};C.redraw()}},
 copiedWords:()=>{ui.copied=Date.now();C.redraw()},
 linkInstead:()=>{ui.words=null;ui.copied=null;C.redraw()},
 copiedAgain:()=>{},
 /* the old link stops at once; the new one is copied, as the old one was */
 newLink:async()=>{const r=await D.ask('link',API.link(true));if(r.ok&&r.link){ui.oldCopied=ui.copied;ui.renewed=Date.now();ui.link=r.link;ui.copied=Date.now();navigator.clipboard?.writeText(r.link).then(()=>C.say('The new link is copied.'),()=>{ui.copied=null;C.redraw()});C.redraw()}},
 /* the friend */
 compare:async()=>{const fr=friend();if(!fr)return;ui.cmpBad=false;try{ui.cmp=await API.keys(fr.name);C.redraw()}catch(e){C.alert9(e.message)}},
 match:async()=>{const fr=friend();if(!fr||!ui.cmp)return;ui.err=null;const r=await D.ask('compare-run',API.compare(fr.name,ui.cmp.digest));if(!r.ok){ui.err={msg:r.error};C.redraw()}},
 noMatch:()=>{ui.cmpBad=true;C.redraw()},
 keepIt:()=>{ui.cmpBad=false;ui.cmp=null;ui.cmpLater=true;C.redraw()},
 later:()=>{ui.cmpLater=true;C.redraw()},
 takeOut:async()=>{const fr=friend();if(!fr)return;const r=await D.ask('remove',API.removeFromTeam(fr.name,fr.machines.find(m=>m.online)?.name||fr.machines[0]?.name));if(r.ok){ui.cmp=null;ui.cmpBad=false;poll().then(C.redraw)}},
 projectOpen:async()=>{ui.projOpen=true;if(!ui.proj)ui.proj='';C.redraw();try{const p=ui.PJ||await API.projects();ui.reposSeen=p.repos_seen||[];if(!ui.repo&&ui.reposSeen.length)ui.repo=ui.reposSeen[0];C.redraw()}catch(e){}},
 projField:()=>{const f=D.field('big f1team','Project name',{placeholder:'Name the project',value:ui.proj,max:40,input:v=>{ui.proj=v;const b=C.$('#p9 [data-k=pmake]');if(b)b.textContent=v.trim()?`Make ${v.trim()}`:'Make it'},enter:()=>A.makeProject()});f.dataset.first=1;return f},
 setRepo:v=>{if(!v){ui.repoTyping=true;ui.repo=''}else{ui.repo=v;ui.repoTyping=false}C.redraw()},
 repoField:()=>D.field('sm mono f1addr','Repository, as owner/name',{placeholder:'owner/name',value:ui.repoTyped,input:v=>{ui.repoTyped=v},enter:()=>A.makeProject()}),
 makeProject:async()=>{const fr=friend(),name=ui.proj.trim(),repo=(ui.repoTyping||!ui.repo?ui.repoTyped:ui.repo).trim();
  if(!/^[a-z0-9][a-z0-9-]{0,39}$/i.test(name)){ui.err={msg:'A project name is letters, numbers and dashes.'};C.redraw();return}
  if(!/^[\w.-]+\/[\w.-]+$/.test(repo)){ui.err={msg:'A repository is written owner/name.'};C.redraw();return}
  ui.err=null;const r=await D.ask('pmake-first',API.projectCreate(name,[repo],fr?[fr.name]:[]));if(!r.ok){ui.err={msg:r.error};C.redraw();return}if(!r.confirm){ui.projOpen=false;ui.projAt=Date.now();poll()}C.redraw()},
 projectCancel:()=>{ui.projOpen=false;ui.err=null;C.redraw()},
 setFolder:v=>{if(!v){ui.folderTyping=true;ui.folder=''}else{ui.folder=v;ui.folderTyping=false}C.redraw()},
 folderField:()=>D.field('sm mono f1addr','The folder, as its full path',{placeholder:'~/code/project',value:ui.folderTyped||'',max:4096,input:v=>{ui.folderTyped=v},enter:()=>A.startSession()}),
 startSession:async()=>{const f=(ui.folderTyping||!ui.folder?ui.folderTyped||'':ui.folder).trim();if(!f){ui.err={msg:'Type the folder\u2019s full path first.'};C.redraw();return}ui.err=null;ui.folder=f;const r=await D.ask('new-first',API.startNew(f));if(!r.ok){ui.err={msg:r.error};C.redraw();return}C.redraw()},
 letJoin:async()=>{const fr=friend(),T=truth();if(!fr||!T.project)return;ui.err=null;const r=await D.ask('grant-first',API.grant(fr.name,'watch-full',T.project.name,60));if(!r.ok){ui.err={msg:r.error};C.redraw()}else if(!r.confirm)poll()},
 openSession:async()=>{const s=truth().session;if(!s)return;await C.load();HUD.nav.session(s.id)},
 openTeam:()=>HUD.nav.place('team'),newProject:()=>HUD.nav.place('newproj'),
 joinSession:async()=>{const T=truth(),s=T.session;if(!s)return;try{const r=await API.joinSession(s.host,s.label);if(r.joined&&!r.joined.joined){C.alert9(`Not joined: ${r.joined.why||'no reason given'}.`);return}ui.joinedAt=Date.now();C.say(`You joined ${s.title}.`);await poll();C.redraw()}catch(e){C.alert9(e.message)}},
 /* joining a team */
 pasteField:cls=>{const f=D.field('code '+cls,'Team link or four words',{placeholder:'hd1-\u2026 or four words',value:ui.text,max:2000,input:v=>{ui.text=v;clearTimeout(readT);const b=C.$('#p9 [data-k=read-it]');if(v.trim().length>12)readT=setTimeout(read,350)},enter:read});f.dataset.first=1;return f},
 read,join:()=>join(false),leaveJoin:()=>join(true),
 joinField:lab=>{const f=D.field('mid f1jn',lab,{value:ui.step==='taken'&&ui.joinName===ui.err?.name?'':ui.joinName,placeholder:ui.step==='taken'?'Another name':null,max:32,enter:()=>join(false),input:v=>{ui.joinName=v;const b=C.$('#p9 [data-k=join-as]'),n=v.trim(),tn=ui.read?.team;if(b)b.textContent=ui.read?.kind==='words'?(n?`Join as ${n}`:'Join'):(n?`Join ${tn} as ${n}`:`Join ${tn}`)}});if(ui.step!=='read')f.dataset.first=1;return f}};

S.draw=()=>{const T=truth();T.A=A;F.render(T,A);if(inTeam()&&!watchT)watch()};
/* the twelve words, and both people's computers with their keys (Team uses them too) */
D.wordsBlock=(K,who)=>[h('ol',{cls:'words mono','aria-label':'The twelve words'},K.words.map(w=>h('li',{},w))),h('div',{cls:'keys9'},h('div',{},h('span',{},'Yours'),h('span',{},K.mine.map(m=>h('span',{cls:'kl'},m.machine+' ',h('code',{cls:'mono'},m.key))))),h('div',{},h('span',{},`${who}\u2019s`),h('span',{},K.theirs.map(m=>h('span',{cls:'kl'},m.machine+' ',h('code',{cls:'mono'},m.key),m.compared===false&&K.theirs.some(x=>x.compared)?h('b',{},' new since you compared'):null)))))];
}
