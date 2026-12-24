'use strict';
/* This computer, drawn as the way its work goes (design/r-checks). Each agent is a fibre that knots at Huddle; one
   strand in this person's colour leaves the computer; teammates' computers branch off it, those reached directly
   before the relay ring and those reached through the relay after it. All well, that line is the screen. Something
   broken is a black cut at the place where work stops, with what it means and the one press that mends it, in a block
   that hangs from that place. Every setting and every check of Huddle's belongs to one place on the line: pressing the
   place opens it under the line, on the same hair. "Copy the report" gives a helper every check, by place. */
{
const C=HUD.core,D=HUD.draw,API=HUD.api,{h,sv}=C;
const S={};HUD.screens.computer=S;
let M=null,Doc=null,err=null,loading=null,docLoading=null,Rec=null,way=null;
const fresh=()=>({open:null,sure:null,preview:null,raw:false,more:false,folders:false,folderPick:null,folderTyped:'',relayEdit:null,copied:null,saved:null,
 mending:null,done:null,anim:{},fold:true,peer:null,refused:null,gone:null,leaveErr:null,rec:false,recCheck:false,range:'today and yesterday',check:null,licence:null,said:{}});
let ui=fresh();

/* ---------- reading Huddle ---------- */
async function load(){if(loading)return loading;loading=(async()=>{try{const[m,st]=await Promise.all([API.computer(),API.state().catch(()=>null)]);M=m;if(st)HUD.state=st;err=null;
  if(M.people?.people)D.setTeam(M.people.people)}catch(e){err=e.message}loading=null;afterLoad();C.redraw()})();if(!Doc&&!docLoading)checks();return loading}
/* Huddle checks when asked: reading the checks runs them (a few seconds when a computer does not answer) */
async function checks(){if(docLoading)return docLoading;docLoading=(async()=>{try{Doc=await API.doctor()}catch(e){C.say(e.message)}docLoading=null;
  if(ui.checking){ui.checking=false;ui.anim.ink=true}afterLoad();C.redraw()})();return docLoading}
function checkAgain(){ui.checking=true;ui.copied=null;Doc=null;C.redraw();Promise.all([load(),checks()])}
/* a press that mends a break: once Huddle no longer finds the break, the block says what changed, for whom */
function afterLoad(){if(!M||!ui.mending)return;const w=read();if(!w)return;const m=ui.mending;
 if(!w.breaks.some(b=>b.key===m.key)&&(m.doc||Doc)){ui.done={...m,at:Date.now()};ui.mending=null;ui.anim.mend=m.key}}
/* another window or another person may change this computer's settings: while this screen is in view they are read
   again every few seconds, and when the window comes back to the front. Drawn again only when something changed,
   and never under a field being typed in. */
async function quiet(){if(document.visibilityState!=='visible'||!document.querySelector('#ck')||!M||loading)return;
 const[m,st]=await Promise.all([API.computer().catch(()=>null),API.state().catch(()=>null)]);if(!m)return;
 const busy=/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName||'')||document.querySelector('#ck .opts9');
 const same=JSON.stringify(m)===JSON.stringify(M)&&(!st||JSON.stringify(st.relay)===JSON.stringify(HUD.state?.relay)&&JSON.stringify(st.window)===JSON.stringify(HUD.state?.window));
 if(same||busy)return;M=m;if(st)HUD.state=st;afterLoad();C.redraw()}
setInterval(quiet,5000);addEventListener('focus',()=>quiet());document.addEventListener('visibilitychange',()=>quiet());
S.open=o=>{const keep=ui;ui=fresh();ui.open=o.open||null;ui.mending=keep.mending;load()};
S.refresh=()=>load();
S.head=()=>{const t=HUD.state?.team;C.$('#where').before(h('nav',{id:'plist',cls:'ck-up','aria-label':'Team'},h('button',{'aria-label':`${t?.name||'The team'}: back to the team`,on:()=>HUD.nav.place('team')},h('b',{},t?.name||'Team'))));C.$('#where').replaceChildren('This computer')};
S.confirmed=(where,s)=>{const ok=s.state==='confirmed';
 if(where.startsWith('set:')&&ok){const k=where.slice(4);ui.saved={key:k,text:k.startsWith('folder')?'Saved.':'Saved.',undo:false};if(k==='share_paths')ui.anim.cap=true;if(k==='inbound.default')ui.anim.team=true}
 if(where.startsWith('agent:')&&ok&&ui.connecting===where.slice(6)){ui.anim.joined=where.slice(6);ui.connecting=null;ui.open=null}
 if(where.startsWith('mend:')&&ok&&ui.mending){ui.mending.doc=false;Doc=null;checks()}
 if(where==='relay'&&ok)ui.relayEdit=null;
 load()};

/* ---------- the way, read from what Huddle says ---------- */
const hm=C.hm,when=ms=>D.today(ms)?hm(ms):D.day(ms),since=ms=>D.today(ms)?'since '+hm(ms):D.today(ms+864e5)?'since '+hm(ms)+' yesterday':'since '+D.day(ms);
const FILE={claude:'~/.claude/settings.json',codex:'~/.codex/hooks.json',gemini:'~/.gemini/settings.json'};
/* Which place each of Huddle's checks is about, a plain name, and a plain answer. Matched on the check's name as
   `huddle doctor` gives it; a check not listed here is still shown, at Huddle, under its own name. */
const ans=(c,yes='yes',no='no')=>c.state==='problem'?no:c.state==='unknown'?'not known':yes;
const PLAIN=[
 [/^version$/,'huddle','Its version',c=>String(c.detail).replace(/^huddle\s+/,'').replace(/ on .*/,'')],
 [/^program$/,'huddle','Where it is installed',c=>c.detail],
 [/^daemon$/,'huddle','It runs',c=>ans(c,'runs and answers','does not answer')],
 [/^daemon version$/,'huddle','It runs the version installed',c=>ans(c,'the same','another one')],
 [/^approval gate$/i,'huddle','The rules before agents act',c=>c.state==='ok'?(/no policy/.test(c.detail)?'none set':'they hold'):'they do not hold'],
 [/^login service$/,'huddle','It starts when you log in',c=>ans(c)],
 [/^helper$/,'huddle','It can open its window',c=>ans(c)],
 [/^approval record$/i,'huddle','The record of approvals is whole',c=>ans(c,'yes, every row signed')],
 [/^state$/,'huddle','Where it keeps its files',c=>String(c.detail).replace(/ \(.*$/,'')],
 [/^screen$/,'huddle','A screen answers',c=>ans(c)],
 [/^page$/,'huddle','This page',c=>ans(c,'at this computer\u2019s own addresses only','not reached')],
 [/^config\.toml$/,'huddle','Its settings file',c=>ans(c,'reads well','cannot be read')],
 [/^folders off$/,'out','Folders that stay here',c=>String(c.detail).replace(/ folder\(s\) kept off the network/,' kept off the network')],
 [/^folders$/,'out','Folders that stay here',c=>ans(c,'as chosen','not as chosen')],
 [/^relay https?:\/\/(.*)$/,'net','The team\u2019s relay answers',c=>ans(c,'yes','no')],
 [/^daemon.s relay$/,'net','This computer is on the relay',c=>ans(c)],
 [/^relay$/,'net','The team\u2019s relay',c=>/^none/.test(c.detail)?'none yet':String(c.detail).replace(/^https?:\/\//,'').replace(/[:,.] .*$/,'')],
 [/^address lookup$|^lookup service$/,'net','No public server is asked',c=>/^none/.test(c.detail)?'none is':'one is'],
 [/^direct addresses$/,'net','Addresses teammates reach',c=>c.state==='problem'?'none: no network':String(c.detail).replace(/^teammates reach this computer at /,'')],
 [/^local-network discovery$/,'net','It looks for teammates on this network',c=>/\bon\b/.test(c.detail)&&c.state!=='problem'?'yes':'no'],
 [/^UDP port$/,'net','The port teammates reach',c=>((String(c.detail).match(/port (\d+)/)||[])[1]||c.detail)+(/taken/.test(c.detail)?', because '+((String(c.detail).match(/\((\d+) was taken/)||[])[1]||'another')+' was taken':'')],
 [/^team$/,'team','In the team',c=>c.state==='problem'?'no':(m=>m?(+m[1]?`yes, with ${C.plural(+m[1],'other computer')}`:'yes, alone so far'):'yes')(String(c.detail).match(/(\d+) other machine/))],
 [/^([^\s/:]+)\/(.+)$/,'machine',null,null],
 [/^(.+): program$/,'agent','It is installed',c=>String(c.detail).replace(/ \(.*/,'')],
 [/^(.+): hooks and MCP entry$/,'agent','Huddle\u2019s hooks and tools in its settings',c=>ans(c,'there','gone')],
 [/^(.+): hooks trusted in .+$/,'agent','It trusts Huddle\u2019s hooks',c=>ans(c,'yes','not yet')],
 [/^(.+): hooks$/,'agent','Huddle\u2019s hooks in its settings',c=>ans(c,'there','gone')],
 [/^(.+): MCP entry$/,'agent','Huddle\u2019s tools',c=>ans(c,'there','gone')],
 [/^(.+): status line$/,'agent','Huddle\u2019s status line',c=>c.state==='problem'?'not shown':'shown'],
 [/^(.+): trust$/,'agent','It trusts Huddle\u2019s hooks',c=>ans(c,'yes','not yet')],
 [/^(.+): approval gate$/,'agent','The rules before it acts',c=>{const p=(String(c.detail).match(/^([^:]+):/)||[])[1];return c.state==='ok'?(p?'hold in '+p:'hold'):p?'do not hold in '+p:'do not hold'}],
 [/^(.+): last hook$/,'agent','Last heard from it',c=>String(c.detail).replace(/^\w+ event /,'')],
 [/^(.+): hosted by$/,'agent','Where it runs',c=>c.state==='unknown'?'not known until its next session':c.detail],
 [/^(.+): (.+)$/,'agent',null,null],
 [/^not found here$/,'agents','Not found here',c=>c.detail],
 [/^hook events$/,'agents','Any agent heard from',c=>c.state==='ok'?'yes':'none yet'],
 [/^agents$/,'agents','Agents',c=>c.detail],
];
const markOf=s=>s==='ok'?'ok':s==='info'?'fact':s==='unknown'?'unknown':'bad';
const chk=(sec,re,state)=>(Doc?.sections||[]).flatMap(s=>s.checks||[]).find(c=>re.test(c.what)&&(!state||c.state===state));

function read(){if(!M)return null;
 const st=HUD.state||{},me=C.me(),now=Date.now(),s=M.settings,team=st.team?.name||M.team||'the team',midnight=HUD.clock.midnight(now);
 const w={me,team,now,M,st,agents:[],rows:[],breaks:[],notes:[],checks:{agents:[],huddle:[],out:[],net:[],team:[]},agentChecks:{},machine:M.machine};
 /* agents: connected ones feed the knot; found ones stand apart. An agent whose hooks are gone while the rest of
    Huddle's entries are there, and that reached Huddle before, is cut where its fibre stops. */
 for(const a of M.agents){if(a.state==='missing')continue;
  const pr=a.problems||[],hooksGone=pr.some(p=>/^hooks?$/i.test(p.what)),others=pr.some(p=>/MCP|program|config/i.test(p.what));
  const last=a.last_hook||(a.sessions?.length?Math.max(...a.sessions):null);
  let state=a.state==='found'?'found':a.state==='unfinished'?'open':last?'ok':'quiet';
  if(a.state!=='connected'&&hooksGone&&!others&&last)state='cut';
  if(a.state==='found'&&!hooksGone)state='found';
  const today=(a.sessions||[]).filter(t=>t>=midnight).length;
  const g={id:a.id,name:a.name,a,state,last,today,days:a.days||[]};
  g.fact=state==='found'?'found here':state==='open'?'one step left':state==='quiet'?'connected, no session yet':state==='cut'?'nothing '+since(last)
   :today?(today===1?'a session today':today+' sessions today'):'last '+(D.today(last)?'at '+hm(last):'on '+D.day(last));
  w.agents.push(g);w.agentChecks[a.id]=[]}
 w.missing=M.agents.filter(a=>a.state==='missing').map(a=>a.name);
 w.folders=(s.folders_off||[]).slice();
 w.login=!!M.service;w.window=st.window?.ok!==false;
 const R=st.relay||{kind:'unset'};
 const host=u=>String(u||'').replace(/^https?:\/\//,'').replace(/\/$/,'');
 w.relay={kind:R.kind==='own'||R.kind==='here'?R.kind:'none',url:R.kind==='own'?host(R.url):R.kind==='here'?(R.computer?.machine||M.machine):null,raw:R,choices:!!st.relays};
 const relayBad=chk(0,/^relay https?:|^daemon.s relay$/,'problem');
 w.relay.down=w.relay.kind!=='none'&&!!relayBad;w.relay.why=relayBad?.detail||null;
 w.offline=!!chk(0,/^direct addresses$/,'problem');
 /* teammates' computers, and this person's other computers: one row each */
 for(const p of M.people?.people||[]){if(p.removed)continue;for(const m of p.machines||[]){if(m.here)continue;
  const row={person:p.name,machine:m.name,way:m.online?(m.via==='relay'?'relay':'direct'):null,ms:m.rtt,seen:m.seen,state:'ok'};
  /* offline while the relay does not answer: cut by it if it was here in the last 10 minutes; else away, as before */
  if(!m.online){if(w.offline)row.state='cut-here';else if(w.relay.down&&m.seen&&now-m.seen<6e5){row.state='cut-relay';row.way='relay'}else if(!m.seen&&w.relay.kind==='none'){row.state='cut-norelay';row.way='relay'}else row.state='away'}
  w.rows.push(row)}}
 w.people=[...new Set(w.rows.map(r=>r.person))];
 /* Huddle's checks, each at its place */
 for(const sec of Doc?.sections||[])for(const c of sec.checks||[]){
  const p=PLAIN.find(([re])=>re.test(c.what));const mark=markOf(c.state);
  if(!p){w.checks.huddle.push({name:c.what,plain:c.detail,mark,raw:c});continue}
  const[re,place,name,word]=p,m=c.what.match(re);
  if(place==='machine'){const r=w.rows.find(r=>r.machine===m[2]&&r.person===m[1]);
   w.checks.team.push({name:m[2],who:m[1],plain:r&&r.state==='ok'?(r.way==='relay'?'through the relay':'directly')+(r.ms!=null?', '+r.ms+' ms':''):r&&r.state==='away'?'away '+(r.seen?since(r.seen):'')+', so not checked':'not reached now',mark:r&&r.state==='away'?'unknown':mark,raw:c});continue}
  if(place==='agent'){const g=w.agents.find(g=>g.name===m[1]);if(g){(w.agentChecks[g.id]=w.agentChecks[g.id]||[]).push({name:name||m[2],plain:word?word(c):c.detail,mark,raw:c});continue}
   w.checks.agents.push({name:name?m[1]+': '+name.toLowerCase():c.what,plain:word?word(c):c.detail,mark,raw:c});continue}
  w.checks[place].push({name,plain:word?word(c):c.detail,mark,raw:c})}
 /* breaks, in the order of the way; each says where, what it means for you, and the one press that mends it */
 const reached=[...new Set(w.rows.filter(r=>r.state==='ok').map(r=>r.person))].filter(n=>n!==me);
 const lostRelay=w.rows.filter(r=>r.state==='cut-relay'),lostNone=w.rows.filter(r=>r.state==='cut-norelay');
 const gate=(Doc?.sections||[]).flatMap(s=>s.checks||[]).find(c=>c.state==='problem'&&/ gate`/.test(c.todo||'')),proj=gate&&!/^approval gate$/i.test(gate.what)?gate.what:null,repairs=Doc?.repairs||[];
 for(const g of w.agents){
  if(g.state==='cut')w.breaks.push({key:'hooks:'+g.id,place:'agent:'+g.id,title:`${g.name} has not reached Huddle ${since(g.last)}.`,
   body:`Something rewrote ${FILE[g.id]||'its settings'} and took out Huddle\u2019s hooks. Until they are back, ${reached.length?C.list(reached)+' do not see':'teammates do not see'} ${g.name}\u2019s sessions, and the rules before it acts do not hold.`,
   press:{label:'Put them back',window:true,act:()=>repairs.some(r=>r.id==='agents')?API.fix('agents'):API.connectAgents([g.id],null),what:`Putting them back writes Huddle\u2019s hooks into ${FILE[g.id]||'its settings'} again.`},
   done:[`${g.name} reaches Huddle again.`,()=>`Its sessions from ${hm(g.last)} to ${hm(Date.now())} did not reach ${reached.length?C.list(reached):'teammates'}. From now on they do.`]});
  if(g.state==='open')w.notes.push({key:'open:'+g.id,place:'agent:'+g.id,title:`No ${g.name} session has reached Huddle since you connected it.`,
   body:g.a.note||`One step is left in ${g.name}.`});
  if(gate&&g.id==='claude')w.breaks.push({key:'rules',place:'agent:'+g.id,ring:g.id,title:`${proj?'In '+proj+', the':'The'} rules before ${g.name} acts do not hold here.`,
   body:`Its changes and commands go ahead without waiting for approval. Something took Huddle\u2019s entry out of ${FILE[g.id]}.`,press:{label:'Put the rules back',act:()=>API.fix('gate')},
   done:[`The rules hold again${proj?' in '+proj:''}.`,()=>`Changes and commands from ${g.name} wait for approval again.`]})}
 if(!w.login)w.breaks.push({key:'login',place:'huddle',title:'Huddle does not start by itself when you log in.',
  body:`It runs now. After a restart, teammates stop reaching ${M.machine} and your sessions stop reaching them, until you open Huddle again.`,press:{label:'Start Huddle when I log in',window:true,act:()=>API.connectAgents([],true),what:'Huddle starts in the background each time you log in.'},
  done:['Huddle starts by itself when you log in.',()=>'Nothing else changed.']});
 if(!w.window)w.notes.push({key:'nowindow',place:'huddle',title:'Huddle cannot open its window on this computer.',
  body:[String(st.window?.why||'').replace(/^Huddle cannot open its window on this computer:\s*/,'').split(/(?<=\.)\s+/).filter(x=>x&&!/`/.test(x)).join(' ').replace(/^./,c=>c.toUpperCase()).replace(/([^.])$/,'$1.'),'Giving rights, comparing words and connecting agents are confirmed only in that window, so they wait until it can open. Everything else works.'].filter(Boolean).join(' ')});
 if(w.offline)w.breaks.push({key:'offline',place:'net',title:`${M.machine} has no network now.`,
  body:'Your sessions go on here, and teammates see them again when it is back. Huddle tries again by itself. Nothing here can mend it: join a network, or check the cable or Wi-Fi.',press:null});
 if(w.relay.down){const still=w.rows.filter(r=>r.state==='ok').map(r=>r.machine),who=w.relay.kind==='here'?(R.computer?`${R.computer.person===me?'You run':R.computer.person+' runs'} it on ${R.computer.machine}`:'It is one of your team\u2019s computers'):`It is ${team}\u2019s own server`;
  w.breaks.push({key:'relay',place:'net',title:`${w.relay.url} does not answer.`,
   body:`${lostRelay.length?C.list(lostRelay.map(r=>r.machine))+' cannot reach you now: not directly, and not through it. ':''}${still.length?C.list(still)+' still '+(still.length>1?'reach':'reaches')+' you directly. ':''}${who}: whoever runs it can see why.`,
   press:{label:'Test it again',act:()=>w.relay.kind==='own'?API.relayTest(w.relay.url).then(x=>{if(!x.ok)throw new Error(x.said||'It still does not answer.');return x}):Promise.resolve({}),again:true},
   more:{label:'Copy a note for whoever runs it',text:()=>`Huddle on ${M.machine} could not reach the relay ${w.relay.url} at ${hm(Doc?.at||Date.now())} on ${D.day(Date.now())}: ${relayBad?.detail||'no answer'}.`},
   done:[`${w.relay.url} answers again.`,()=>{const r=w.rows.filter(r=>r.state==='ok'&&r.way==='relay').map(r=>r.machine);return r.length?`${C.list(r)} ${r.length>1?'reach':'reaches'} you through it.`:'Computers that cannot reach you directly come through it again.'}]})}
 if(lostNone.length&&!w.offline)w.breaks.push({key:'none',place:'net',title:`${team} has no relay yet.`,
  body:`${C.list(lostNone.map(r=>r.machine))} ${lostNone.length>1?'have':'has'} never reached this computer directly, so ${lostNone.length>1?'they do':'it does'} not connect. A relay is where ${team}\u2019s computers meet when they cannot reach each other.`,
  press:w.relay.choices&&w.window?{label:'Choose one',open:'relay'}:null});
 /* the drawing in words, for a screen reader */
 const inA=w.agents.filter(g=>g.state==='ok'||g.state==='quiet').map(g=>g.name),cutA=w.agents.filter(g=>g.state==='cut');
 w.sentence=[inA.length?`${C.list(inA)} ${inA.length>1?'reach':'reaches'} Huddle on ${M.machine}.`:'',...cutA.map(g=>`${g.name} has not reached Huddle ${since(g.last)}.`),
  w.offline?`${M.machine} has no network.`:reached.length?`Your sessions reach ${C.list(reached)}${w.rows.some(r=>r.state==='ok'&&r.way==='relay')?', some through '+w.relay.url:''}.`:'',
  lostRelay.length?`${C.list(lostRelay.map(r=>r.machine))} cannot be reached: ${w.relay.url} does not answer.`:'',
  ...w.rows.filter(r=>r.state==='away').map(r=>`${r.machine} is away${r.seen?' '+since(r.seen):''}.`)].filter(Boolean).join(' ');
 return w}

/* The report for whoever helps from afar: every check, in Huddle's own words, under its plain name, by place. Nothing
   of what sessions said. */
function report(w){const L=[`Huddle ${M.version||''} on ${M.machine}, in ${w.team} as ${w.me}, checked ${hm(Doc?.at||Date.now())} on ${D.day(Date.now())}.`,''];
 const sec=(t,list)=>{if(!list.length)return;L.push(t);for(const c of list)L.push(`  ${c.mark==='ok'?'works      ':c.mark==='fact'?'fact       ':c.mark==='unknown'?'not checked':'DOES NOT WORK'}  ${c.name}: ${c.raw.what}: ${c.raw.detail}${c.raw.todo?' ('+c.raw.todo+')':''}`);L.push('')};
 for(const g of w.agents)sec(g.name,w.agentChecks[g.id]||[]);
 sec('Agents',w.checks.agents);sec('Huddle',w.checks.huddle);sec('What leaves this computer',w.checks.out);sec('The network',w.checks.net);sec('Teammates\u2019 computers',w.checks.team);
 return L.join('\n')}

/* ---------- measuring words before they are placed ---------- */
const cv=document.createElement('canvas').getContext('2d');
const tw=(t,f='400 15px Host')=>{cv.font=f;return cv.measureText(String(t)).width};
const B17='600 17px Host',R15='400 15px Host',R14='400 14px Host',M13='400 13px Spline';

/* ---------- geometry ---------- */
const bez=(x1,y1,x2,y2,f)=>{const dx=(x2-x1)*f;return[[x1,y1],[x1+dx,y1],[x2-dx,y2],[x2,y2]]};
const at=(P,t)=>{const u=1-t;return[0,1].map(i=>u*u*u*P[0][i]+3*u*u*t*P[1][i]+3*u*t*t*P[2][i]+t*t*t*P[3][i])};
const split=(P,t)=>{const L=(a,b)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];const a=L(P[0],P[1]),b=L(P[1],P[2]),c=L(P[2],P[3]),ab=L(a,b),bc=L(b,c),m=L(ab,bc);return[[P[0],a,ab,m],[m,bc,c,P[3]]]};
const pd=P=>`M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}C${P.slice(1).map(p=>p[0].toFixed(1)+' '+p[1].toFixed(1)).join(' ')}`;
const tAtX=(P,x)=>{let a=0,b=1;for(let i=0;i<30;i++){const m=(a+b)/2;if(at(P,m)[0]<x)a=m;else b=m}return(a+b)/2};
const ME='var(--p0)',HAIR='var(--life)';
const cut=(x,y,o={})=>sv('rect',{x:x-2,y:y-11,width:4,height:22,rx:2,class:'ck-cut'+(o.fade?' ck-fadeout':'')});
const myCol=()=>D.col(C.me());

/* ---------- the screen ---------- */
S.draw=()=>{
 if(ui.gone){D.mount(h('section',{id:'ck'},h('h1',{cls:'lede c ck-h'},'Huddle is off this computer.'),h('p',{cls:'lead9'},ui.gone)));return}
 if(!M){D.mount(h('section',{id:'ck'},h('p',{cls:'lead9'},err||'Reading this computer\u2026')));if(!err&&!loading)load();return}
 way=read();
 const sc=C.$('#scroll'),Wd=Math.max(300,sc.clientWidth-(sc.clientWidth<=480?32:56)),narrow=Wd<820;
 const sec=h('section',{id:'ck',cls:narrow?'nar':'wide'});
 const os=HUD.state?.os;
 sec.append(h('h1',{cls:'lede c ck-h'},M.machine));
 const lead=h('p',{cls:'lead9 ck-lead'},`This computer${os==='mac'?', a Mac':os==='windows'?', a Windows computer':os==='linux'?', a Linux computer':''}, in ${way.team} as ${way.me}.`,M.key?[' Key ',h('span',{cls:'mono'},M.key),'.']:null);
 sec.append(h('div',{cls:'ck-hd'},lead,h('div',{cls:'ck-top',role:'group','aria-label':'Huddle\u2019s checks'},statusLine())));
 const box=narrow?rail(Wd):wide(Wd);
 sec.append(box);
 D.mount(sec);
 after(box,Wd,narrow);
};

/* the one line above the drawing: when Huddle last checked, and the two things a person or a helper does with that */
function statusLine(){
 const busy=ui.checking||!Doc,n=way.breaks.length;
 const words=busy?h('span',{role:'status'},`Checking the agents, Huddle, ${way.relay.kind==='none'?'the network':'the relay'} and ${C.plural(way.rows.length,'computer')}\u2026`)
  :h('span',{},`Checked ${hm(Doc.at)}.`,n?' ':'',n?h('b',{},n===1?'One thing waits for you, under the line.':`${n} things wait for you, under the line.`):'');
 const copy=ui.copied==='report'?h('span',{cls:'did9 ck-copied',role:'status'},ui.said.report||'Copied. Paste it to whoever helps you.'):D.lnk('Copy the report',copyReport,{'aria-describedby':'ck-rep',disabled:busy?'true':null});
 return[words,busy?null:D.lnk('Check again',checkAgain),busy?null:copy,h('span',{cls:'sr',id:'ck-rep'},'Every check Huddle made on this computer, in its own words, for someone who helps you from afar. Nothing your sessions said.')]}
async function copyReport(){const t=report(way);try{await navigator.clipboard.writeText(t);ui.said.report=null}catch(e){saveFile(`huddle-report-${M.machine}.txt`,t,'text/plain');ui.said.report='Saved to your downloads. Send it to whoever helps you.'}ui.copied='report';C.redraw()}
function saveFile(name,text,type){const u=URL.createObjectURL(new Blob([text],{type}));const a=h('a',{href:u,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000)}

const IN={accept:'are delivered to your agents',hold:'are held for you',refuse:'are refused'};
const hcap=()=>!way.window?'cannot open its window here':way.login?'starts when you log in':'does not start when you log in';
const capOut=()=>M.settings.share_paths?'Teammates see the full path of each session':'Teammates see the last folder and the branch';
const rName=()=>way.relay.kind==='none'?'no relay yet':way.relay.url,rCap=()=>`where ${way.team} ${way.relay.kind==='none'?'would meet':'meets'}`;
const shortPath=f=>String(f);
/* the agent's own words under its name: what is true of it, or the one press it waits for */
function agentSub(g){if(g.state==='found')return ui.connecting===g.id?h('span',{cls:'ck-af'},'connecting'):D.win(D.lnk('Connect',()=>{ui.connecting=g.id;ui.open='agent:'+g.id;ui.anim={open:'agent:'+g.id};C.redraw()},{'aria-label':'Connect '+g.name}));
 const done=ui.done&&ui.done.key==='hooks:'+g.id;return h('span',{cls:'ck-af'},done?'back since '+hm(ui.done.at):g.fact)}

/* ---------- wide: the line runs left to right ---------- */
function wide(Wd){
 const box=h('div',{cls:'ck-way',role:'img','aria-label':way.sentence});
 const fr=h('div',{cls:'ck-frame'});box.append(fr);
 const AG=way.agents,PA=96,P=way.rows.length>9&&!ui.fold?46:80;
 /* directly reached above the strand (outer first), through the relay below (inner first), then those that cannot
    be reached, then those away; a person's computers lie next to each other */
 let rows=way.rows.slice();
 const both=new Set(rows.filter(r=>r.way==='relay').map(r=>r.person).filter(p=>rows.some(r=>r.person===p&&r.way==='direct')));
 if(rows.length>9&&ui.fold){const quiet=rows.filter(r=>r.state==='ok'),keep=rows.filter(r=>r.state!=='ok');const fd=quiet.filter(r=>r.way==='direct'),fr2=quiet.filter(r=>r.way==='relay');
  rows=[...(fd.length?[{fold:'direct',list:fd,way:'direct',state:'ok'}]:[]),...(fr2.length?[{fold:'relay',list:fr2,way:'relay',state:'ok'}]:[]),...keep]}
 const live=r=>r.state!=='away';
 let up=rows.filter(r=>live(r)&&r.way==='direct').sort((a,b)=>(both.has(a.person)?1:0)-(both.has(b.person)?1:0));
 const lowR=rows.filter(r=>live(r)&&r.way!=='direct').sort((a,b)=>(both.has(b.person)?1:0)-(both.has(a.person)?1:0));
 const away=rows.filter(r=>!live(r));
 const lowD=[];
 while(up.length>lowR.length+away.length+1)lowD.push(up.shift());
 const low=[...lowR,...lowD.reverse(),...away];
 /* the words at each row's end */
 const nameW=Math.max(0,...rows.map(r=>r.fold?0:tw(r.person,B17)))+12;
 const rowW=Math.max(...rows.map(r=>r.fold?tw(foldWords(r),R15):nameW+Math.max(tw(r.machine,R15),tw(rowSub(r)||'',R14))),150);
 const NW=Math.min(Math.max(rowW+8,190),Wd*.27);
 const LW=Math.min(Math.max(...AG.map(g=>Math.max(tw(g.name,B17),tw(ui.done&&ui.done.key==='hooks:'+g.id?'back since 00:00':g.fact,R14))),90),Wd*.16);
 const ax=LW+22,ex=Wd-NW-18;
 const kx=ax+Math.max(96,Math.min(230,(ex-ax)*.19));
 const nAfter=lowR.length;
 const rx=kx+(ex-kx)*(nAfter?.72:.8);
 const nu=up.length;
 const Y=Math.max(40+P*.62+Math.max(0,nu-1)*P,60+(AG.length-1)/2*PA,96);
 /* rows reached directly that lie below the strand leave it before the ring, so they pass under the ring's words:
    those rows start low enough for that */
 const lowTop=lowD.length?Math.max(P*.62,78):P*.62;
 const yUp=i=>Y-P*.62-(nu-1-i)*P,yLow=j=>Y+lowTop+j*P;
 const svg=D.svg(Wd,10);fr.append(svg);
 const gH=sv('g',{class:'ck-hairs'}),gR=sv('g',{class:'ck-fibres'}),gF=sv('g',{class:'ck-fibres'}),gM=sv('g',{class:'ck-marks'});svg.append(gH,gR,gF,gM);
 const anchors={};
 const label=(node,x,y,o)=>{fr.append(D.at(node,x,y,o));return node};
 const mendKey=ui.done&&ui.anim.mend===ui.done.key?ui.done.key:null;

 /* agents: their fibres knot at Huddle */
 AG.forEach((g,i)=>{
  const y=Y+(i-(AG.length-1)/2)*PA,on=ui.open==='agent:'+g.id;
  const nm=h('button',{cls:'ck-an'+(g.state==='found'?' off':'')+(on?' on':''),'aria-expanded':String(on),on:()=>toggle('agent:'+g.id)},g.name);
  label(h('div',{cls:'ck-agent'},nm,agentSub(g)),0,y-13,{w:LW+4});
  const P0=bez(ax,y,kx,Y,.62);
  anchors['agent:'+g.id]={x:ax-9,y:y+6,from:'agent'};
  if(g.state==='found'){if(ui.connecting===g.id){gF.append(D.fibre(pd(P0),HAIR,1.5));gM.append(D.ring(ax,y,ME,4.6))}else gM.append(sv('circle',{cx:ax,cy:y,r:4,class:'ck-found'}));return}
  if(g.state==='quiet'||g.state==='open'){gF.append(D.fibre(pd(P0),HAIR,1.5));gM.append(D.ring(ax,y,ME,4.6));return}
  gM.append(sv('circle',{cx:ax,cy:y,r:4.5,style:`fill:${ME}`}));
  if(g.state==='cut'){
   const t=tAtX(P0,ax+(kx-ax)*.5),[A,Bq]=split(P0,t),[cx,cy]=at(P0,t);
   gF.append(D.fibre(pd(A),ME,2.5),D.fibre(pd(Bq),HAIR,1.5));gM.append(cut(cx,cy));
   anchors['break:hooks:'+g.id]={x:cx,y:cy+14,from:'cut'};return}
  const f=D.fibre(pd(P0),ME,2.5);
  if(mendKey==='hooks:'+g.id){const t=tAtX(P0,ax+(kx-ax)*.5),[A,Bq]=split(P0,t),[cx,cy]=at(P0,t);gF.append(D.fibre(pd(A),ME,2.5),D.fibre(pd(Bq),HAIR,1.5),D.drawIn(D.fibre(pd(Bq),ME,2.5)));gM.append(cut(cx,cy,{fade:true}));anchors['done:hooks:'+g.id]={x:cx,y:cy+14,from:'cut'}}
  else{gF.append(ui.anim.joined===g.id?D.drawIn(f):f);const t=tAtX(P0,ax+(kx-ax)*.5),[cx,cy]=at(P0,t);anchors['done:hooks:'+g.id]={x:cx,y:cy+14,from:'cut'}}
  if(g.id==='claude'){const[rx2,ry2]=at(P0,.72);if(way.breaks.some(b=>b.key==='rules'))gM.append(D.ring(rx2,ry2,'var(--ink)',5.5));anchors['break:rules']=anchors['done:rules']={x:rx2,y:ry2+10,from:'cut'}}
 });

 /* Huddle: the knot. Its words below it: what it is, and whether it starts by itself */
 gM.append(sv('circle',{cx:kx,cy:Y,r:7,style:`fill:${ME}`}));
 if(!way.login)gM.append(sv('circle',{cx:kx,cy:Y,r:12.5,class:'ck-ring-k'}));
 const hl=label(h('div',{cls:'ck-st'},h('button',{cls:'ck-sn'+(ui.open==='huddle'?' on':''),'aria-expanded':String(ui.open==='huddle'),on:()=>toggle('huddle')},'Huddle'),
  h('span',{cls:'ck-sc'+(!way.login?' bk':'')},hcap())),kx-7,Y+17);
 anchors.huddle={x:kx-7+1,node:hl,from:'label'};
 for(const k of['break:login','done:login','note:nowindow'])anchors[k]=anchors.huddle;

 /* what leaves this computer: the strand, labelled with what it carries; folders kept here end at a stub below it */
 const off=ui.preview==='remove'?[]:way.folders;
 const sx0=kx+30;
 const outB=h('button',{cls:'ck-cap'+(ui.open==='out'?' on':''),'aria-expanded':String(ui.open==='out'),on:()=>toggle('out')},capOut());
 label(h('div',{cls:'ck-capw'+(ui.anim.cap?' ck-swap':'')},outB),sx0,Y-32);
 const hlW=Math.max(tw('Huddle',B17),tw(hcap(),R14));
 const fx=kx-7+hlW+34;
 const rlW0=Math.max(tw(rName(),way.relay.kind==='none'?R15:M13),tw(rCap(),R14));
 const foldEnd=off.length?fx+44+Math.max(...off.map(f=>tw(shortPath(f),M13)+tw(' stays here',R15))):0;
 const fy0=foldEnd>kx+(ex-kx)*(nAfter?.72:.8)-rlW0?Y+74:Y+30;
 off.forEach((f,i)=>{
  const x1=fx,x2=x1+34,y2=fy0+i*26;
  const p=D.fibre(D.curve(x1-22,Y,x2,y2,.7),ME,2.5,{cls:'ck-stub'});gF.append(ui.anim.stub===f?D.drawIn(p):p);
  gM.append(sv('line',{x1:x2,x2:x2,y1:y2-5,y2:y2+5,class:'ck-end'}));
  label(h('button',{cls:'ck-fo',on:()=>toggle('out'),'aria-label':`Sessions in ${f} stay on this computer. Change`},h('span',{cls:'mono'},shortPath(f)),' stays here'),x2+10,y2-11);
 });
 anchors.out=off.length?{x:fx+34+1,y:fy0+(off.length-1)*26+16,from:'label'}:{x:sx0+40,y:Y+6,from:'strand'};

 /* the relay ring sits on the strand; computers reached directly branch off before it, through the relay after it */
 const relayCut=way.relay.down,noRelay=way.relay.kind==='none',offline=way.offline,leaving=ui.preview==='leave'||ui.preview==='remove';
 const before=[...up.map((r,i)=>({r,side:-1,y:yUp(i),o:i})),...lowD.map(r=>({r,side:1,y:yLow(low.indexOf(r)),o:-low.indexOf(r)}))].sort((a,b)=>a.o-b.o);
 const afterR=lowR.map(r=>({r,side:1,y:yLow(low.indexOf(r))})).sort((a,b)=>b.y-a.y);
 const capEnd=kx+30+tw(capOut(),R15)+24;
 const gap=Math.max(10,Math.min(44,(rx-64-capEnd)/Math.max(1,before.length-1)));
 before.forEach((b,i)=>b.x=rx-64-(before.length-1-i)*gap);
 /* ... and turn down before the ring's words begin */
 const rlLeft=rx+10-Math.max(tw(rName(),way.relay.kind==='none'?R15:M13),tw(rCap(),R14))-14;
 before.filter(b=>b.side>0).forEach(b=>{b.x=Math.min(b.x,rlLeft-Math.min(150,(ex-b.x)*.62)*.62)});
 afterR.forEach((b,i)=>b.x=rx+56+i*gap);
 const sEnd=afterR.length?afterR[afterR.length-1].x:(before.length?Math.max(before[before.length-1].x,rx):rx);
 const offX=kx-7+Math.max(tw('Huddle',B17),tw(hcap(),R14))+4;
 /* the strand: cut after the knot when this computer has no network; grey past the ring when the relay is down */
 const dead=offline||leaving;
 if(dead){gF.append(D.fibre(`M${kx} ${Y}H${offX}`,ME,5,{cls:leaving?'ck-going':''}),D.fibre(`M${offX} ${Y}H${sEnd}`,HAIR,1.5));
  if(offline){gM.append(cut(offX+6,Y));anchors['break:offline']={x:offX+6,y:Y+14,from:'cut'}}}
 else{const toR=Math.min(rx,sEnd);gF.append(D.fibre(`M${kx} ${Y}H${toR}`,ME,5));
  if(sEnd>rx)gF.append(relayCut||noRelay?D.fibre(`M${rx} ${Y}H${sEnd}`,HAIR,1.5):D.fibre(`M${rx} ${Y}H${sEnd}`,ME,5))}
 /* the ring and its words */
 const ringBlack=relayCut||(noRelay&&way.rows.some(r=>r.state==='cut-norelay'));
 gM.append(sv('circle',{cx:rx,cy:Y,r:7.5,class:'ck-relay'+(ringBlack?' bk':'')+(dead?' dim':'')}));
 if(relayCut)gM.append(cut(rx+16,Y));
 const rl=h('div',{cls:'ck-rl'},h('button',{cls:'ck-sn mono'+(noRelay?' none':'')+(ui.open==='net'?' on':''),'aria-expanded':String(ui.open==='net'),'aria-label':noRelay?`No relay yet, where ${way.team} would meet. Open`:`The relay ${rName()}, where ${way.team} meets. Open`,on:()=>toggle('net')},rName()),h('span',{cls:'ck-sc'},rCap()));
 const rlW=Math.max(tw(rName(),noRelay?R15:M13),tw(rCap(),R14));
 label(rl,rx+10-rlW,Y+17,{w:rlW+2});
 anchors.net={x:rx+10-rlW+1,node:rl,from:'label'};
 anchors['break:relay']=relayCut?{x:rx+16,y:Y+14,from:'cut'}:anchors.net;
 anchors['done:relay']=anchors['break:none']=anchors.net;anchors['break:offline']=anchors['break:offline']||anchors.net;

 /* teammates' computers */
 const ends=[];
 const drawRow=(b,viaAfter)=>{
  const r=b.r,col=r.fold?'var(--mid)':D.col(r.person),y=b.y;
  const run=Math.min(150,(ex-b.x)*.62),P0=[[b.x,Y],[b.x+run*.5,Y],[b.x+run*.5,y],[b.x+run,y]],tail=`M${b.x+run} ${y}H${ex}`;
  const reach=r.state==='ok'&&!dead&&!(viaAfter&&(relayCut||noRelay));
  if(reach){gR.append(D.fibre(pd(P0)+tail.replace(/^M[^H]*/,''),col,2.5,{who:r.person}));gM.append(sv('circle',{cx:ex,cy:y,r:4.5,style:`fill:${col}`}))}
  else{gR.append(D.fibre(pd(P0)+tail.replace(/^M[^H]*/,''),HAIR,1.5));gM.append(D.ring(ex,y,col,4.6))}
  ends.push({r,y})};
 before.forEach(b=>drawRow(b,false));afterR.forEach(b=>drawRow(b,true));
 /* away: not connected now, so no fibre reaches them: a short hair to an open ring in their colour */
 away.forEach(r=>{const y=yLow(low.indexOf(r));gR.append(D.fibre(`M${ex-70} ${y}H${ex-5}`,HAIR,1.5));gM.append(D.ring(ex,y,D.col(r.person),4.6));ends.push({r,y})});
 /* their words: the person once, then each computer */
 let lastP=null;
 ends.sort((a,b)=>a.y-b.y).forEach(({r,y})=>{
  if(r.fold){label(h('div',{cls:'ck-row'},h('span',{cls:'ck-rm'},foldWords(r)),h('span',{cls:'ck-rs'},D.lnk('Show them',()=>{ui.fold=false;C.redraw()},{cls:'lnk ck-show'}))),ex+14,y-11,{w:NW});return}
  const sub=rowSub(r),first=r.person!==lastP;lastP=r.person;
  label(h('div',{cls:'ck-row'+(r.state==='ok'?'':' gone')},h('b',{cls:'ck-rp'},first?r.person:''),h('span',{cls:'ck-rm'},r.machine),sub?h('span',{cls:'ck-rs'},sub):null),ex+14,y-11,{w:NW});
 });
 fr.querySelectorAll('.ck-rp').forEach(e=>e.style.width=nameW+'px');
 /* what teammates' agents may do here: the words under the last row */
 const lastY=Math.max(Y+20,...ends.map(e=>e.y));
 const teamCap=way.rows.length?`Their agents\u2019 messages ${IN[M.settings.inbound]||IN.hold}`:`Nobody else is in ${way.team} yet`;
 const tl=label(h('div',{cls:'ck-st'},h('button',{cls:'ck-cap'+(ui.open==='team'?' on':'')+(ui.anim.team?' ck-swap':''),'aria-expanded':String(ui.open==='team'),on:()=>toggle('team')},teamCap)),ex+14,lastY+34,{w:NW});
 anchors.team={x:ex+14+1,node:tl,from:'label'};
 if(!way.rows.length){gF.append(D.fibre(D.curve(sEnd,Y,ex,Y,.5),HAIR,1.5));gM.append(D.ring(ex,Y,'var(--mid)',4.6))}

 const H=Math.max(lastY+66,(off.length?fy0+50:Y+80)+Math.max(0,off.length-1)*26,Y+(AG.length-1)/2*PA+44);
 svg.setAttribute('height',H);fr.style.height=H+'px';
 box._anchors=anchors;box._H=H;box._svg=svg;
 box.append(band());
 return box}
const foldWords=r=>{const n=new Set(r.list.map(x=>x.person)).size;return`${n} more${n===r.list.length?'':`, on ${r.list.length} computers`}, ${r.fold==='direct'?'directly':'through the relay'}`};
const rowSub=r=>r.state==='away'?(r.seen?'away '+since(r.seen):'not reached yet'):r.state==='cut-relay'?'not reached now':r.state==='cut-norelay'?'needs a relay':null;

/* ---------- narrow: the same way, top to bottom, down a rail at the left ---------- */
function rail(Wd){
 const box=h('div',{cls:'ck-way rail',role:'img','aria-label':way.sentence});
 const list=h('div',{cls:'ck-list'});box.append(list);
 const items=[];
 const row=(kind,node,o={})=>{const e=h('div',{cls:'ck-r '+kind},node);e._k=kind;e._o=o;list.append(e);items.push(e);return e};
 const inline=place=>{for(const it of bandItems().filter(it=>it.place===place)){const e=h('div',{cls:'ck-r inl'+(ui.anim.open===it.place?' ck-rise':'')},it.node);e._k='inl';list.append(e);items.push(e)}};
 for(const g of way.agents){
  row('agent',h('div',{},h('button',{cls:'ck-an'+(g.state==='found'?' off':'')+(ui.open==='agent:'+g.id?' on':''),'aria-expanded':String(ui.open==='agent:'+g.id),on:()=>toggle('agent:'+g.id)},g.name),agentSub(g)),{g});
  inline('agent:'+g.id)}
 row('knot',h('div',{},h('button',{cls:'ck-sn'+(ui.open==='huddle'?' on':''),'aria-expanded':String(ui.open==='huddle'),on:()=>toggle('huddle')},'Huddle'),h('span',{cls:'ck-sc'+(!way.login?' bk':'')},hcap())));
 inline('huddle');
 row('cap',h('button',{cls:'ck-cap'+(ui.open==='out'?' on':''),'aria-expanded':String(ui.open==='out'),on:()=>toggle('out')},capOut()));
 for(const f of(ui.preview==='remove'?[]:way.folders))row('stub',h('button',{cls:'ck-fo',on:()=>toggle('out'),'aria-label':`Sessions in ${f} stay on this computer. Change`},h('span',{cls:'mono'},shortPath(f)),' stays here'));
 inline('out');
 if(way.offline)row('cutrow',h('span',{cls:'ck-sc bk'},'no network'));
 const live=r=>r.state!=='away';
 const direct=way.rows.filter(r=>live(r)&&r.way==='direct'),relayed=way.rows.filter(r=>live(r)&&r.way!=='direct'),away=way.rows.filter(r=>!live(r));
 let lastP=null;
 const tm=(r,via)=>{const first=r.person!==lastP;lastP=r.person;row('tm',h('div',{},h('b',{cls:'ck-rp'},first?r.person:''),h('span',{cls:'ck-rm'},r.machine),rowSub(r)?h('span',{cls:'ck-rs'},rowSub(r)):null),{r,via})};
 const foldN=way.rows.length>9&&ui.fold;
 if(foldN){const fd=direct.filter(r=>r.state==='ok');if(fd.length)row('tm',h('div',{},h('span',{cls:'ck-rm'},foldWords({list:fd,fold:'direct'})),' ',D.lnk('Show them',()=>{ui.fold=false;C.redraw()})),{r:{state:'ok',fold:'direct'}});direct.filter(r=>r.state!=='ok').forEach(r=>tm(r,false))}
 else direct.forEach(r=>tm(r,false));
 const noRelay=way.relay.kind==='none';
 row('ring',h('div',{},h('button',{cls:'ck-sn mono'+(noRelay?' none':'')+(ui.open==='net'?' on':''),'aria-expanded':String(ui.open==='net'),on:()=>toggle('net')},rName()),h('span',{cls:'ck-sc'},rCap())));
 inline('net');
 if(foldN){const fr2=relayed.filter(r=>r.state==='ok');if(fr2.length)row('tm',h('div',{},h('span',{cls:'ck-rm'},foldWords({list:fr2,fold:'relay'}))),{r:{state:'ok',fold:'relay'},via:true});relayed.filter(r=>r.state!=='ok').forEach(r=>tm(r,true))}
 else relayed.forEach(r=>tm(r,true));
 away.forEach(r=>tm(r,null));
 if(!way.rows.length)row('tm',h('div',{},h('span',{cls:'ck-rm'},`Nobody else is in ${way.team} yet.`)),{r:{state:'none'}});
 if(way.rows.length)row('cap',h('button',{cls:'ck-cap'+(ui.open==='team'?' on':''),'aria-expanded':String(ui.open==='team'),on:()=>toggle('team')},`Their agents\u2019 messages ${IN[M.settings.inbound]||IN.hold}`));
 inline('team');
 box._items=items;
 return box}

/* ---------- the band: what hangs from the line (breaks, soft notes, a mended break, the place that is open) ---------- */
function bandItems(){
 const out=[];let filled=false;
 if(ui.done){const b=ui.done;out.push({place:b.place,key:'done:'+b.key,at:'done:'+b.key,node:doneNode(b)})}
 for(const b of way.breaks){const f=!filled&&!!b.press&&!ui.sure;if(f)filled=true;out.push({place:b.place,key:'break:'+b.key,at:'break:'+b.key,node:breakNode(b,f)})}
 for(const n of way.notes)out.push({place:n.place,key:'note:'+n.key,at:n.place,node:h('div',{cls:'ck-n'},h('p',{cls:'ck-bt'},n.title),h('p',{cls:'ck-bb'},n.body))});
 if(ui.open){const ex=out.find(o=>o.place===ui.open),node=placeNode(ui.open,!filled);if(ex)ex.node=h('div',{},ex.node,node);else out.push({place:ui.open,key:'place:'+ui.open,at:ui.open,node})}
 if(ui.sure==='leave'||ui.sure==='remove'){const pl=ui.sure==='leave'?'team':'huddle',s=sureNode(),t=out.find(o=>o.place===pl);if(t)t.node=h('div',{},t.node,s);else out.push({place:pl,key:'sure',at:pl,node:s})}
 return out}
function band(){const b=h('div',{cls:'ck-band'});
 for(const it of bandItems()){const e=h('div',{cls:'ck-item'+(ui.anim.open===it.place||ui.anim.open===it.key?' ck-rise':'')},it.node);e._it=it;b.append(e)}
 return b}

/* a press that needs Huddle's window, and the window's code where it was asked for */
async function press(b){
 if(b.press.open==='relay'){ui.open='net';ui.relayEdit={kind:null,url:'',address:HUD.state?.relayAddress||'',test:null};ui.anim={open:'net'};C.redraw();return}
 ui.refused=null;
 const key='mend:'+b.key,r=await D.ask(key,b.press.act());
 if(!r.ok){if(/windows were opened|opened its window three times/i.test(r.error||'')){let until=null;try{until=(await API.access()).windows?.free_at||null}catch(e){}ui.refused={key:b.key,until,said:r.error}}else ui.refused={key:b.key,said:r.error};C.redraw();return}
 ui.mending={key:b.key,place:b.place,title:b.done?.[0],body:b.done?.[1]?.(),doc:!r.confirm};
 if(!r.confirm){Doc=null;C.redraw();await load();await checks()}else C.redraw()}
function breakNode(b,filled){
 const cd=D.code('mend:'+b.key),ref=ui.refused&&ui.refused.key===b.key?ui.refused:null;
 const e=h('div',{cls:'tm-wait ck-b',role:'group','aria-label':b.title},h('p',{cls:'ck-bt'},b.title),h('p',{cls:'ck-bb'},b.body));
 if(ref)e.append(h('p',{cls:'ck-bb bk',role:'status'},ref.until?[`Huddle has opened its window 3 times in the last 10 minutes, so it does not open it again until ${hm(ref.until)}. Nothing was changed: `,h('b',{},b.press.label),' works again then.']:String(ref.said||'').replace(/`[^`]*`/g,'').trim()));
 if(cd)e.append(D.wcode(cd.code,b.press.what||'',()=>D.hide('mend:'+b.key)),D.row(D.btn('I typed it',async()=>{await load();if(D.code('mend:'+b.key))C.say('Huddle has not heard the code yet. Type it into its window, then press Confirm there.')},'k o s')));
 else if(b.press&&!(b.key==='none'&&ui.relayEdit)&&!(ref&&ref.until)){
  const btn=D.btn(b.press.label,()=>press(b),filled?'k':'k o');
  e.append(D.row(b.press.window?D.win(btn):btn,b.more?(ui.copied==='relay'?h('span',{cls:'did9',role:'status'},'Copied. It says what this computer saw, and when.'):D.lnk(b.more.label,async()=>{try{await navigator.clipboard.writeText(b.more.text())}catch(x){saveFile('huddle-relay-note.txt',b.more.text(),'text/plain')}ui.copied='relay';C.redraw()})):null))}
 return e}
function doneNode(b){return h('div',{cls:'ck-d',role:'status'},h('p',{cls:'ck-bt'},b.title||'Mended.'),h('p',{cls:'ck-bb'},b.body||'',' ',D.lnk('Check again',()=>{ui.done=null;checkAgain()})))}

/* ---------- saving a setting ---------- */
const NOWIN=()=>HUD.state?.window?.ok===false;
async function set(key,value,undo){const was=ui.saved;const r=await D.ask('set:'+key,API.setting(key,value));
 if(r.ok&&!r.confirm&&!r.restart){ui.saved={key,text:'Saved.',undo:undo===undefined?null:undo};if(key==='share_paths')ui.anim.cap=true;if(key==='inbound.default')ui.anim.team=true;await load()}else{if(!r.ok)ui.saved=was;C.redraw()}}
const savedNode=k=>ui.saved&&ui.saved.key===k?h('span',{cls:'did9 ck-sv',role:'status'},ui.saved.text,' ',ui.saved.undo!=null?D.lnk('Undo',()=>{const u=ui.saved.undo;ui.saved=null;set(k,u).then(()=>{if(!D.code('set:'+k)&&ui.saved)ui.saved={key:k,text:'Back as it was.',undo:null};C.redraw()})}):null):null;
const codeNode=(k,what)=>{const cd=D.code('set:'+k);return cd?D.wcode(cd.code,what,()=>D.hide('set:'+k)):null};
/* a choice that would show teammates more cannot be made where Huddle's window cannot open: it is left out, and the
   sentence says so */
const pickW=(val,opts,onPick,label,more)=>{if(!NOWIN())return D.pick(val,opts,onPick,label);const cur=opts.find(o=>o[1]===val);
 if(cur&&cur[0]===more)return D.pick(val,opts,onPick,label);const left=opts.filter(o=>o[0]!==more);
 return[left.length>1?D.pick(val,left,onPick,label):h('b',{cls:'nwv'},val),h('span',{cls:'nwn'},`${String(opts.find(o=>o[0]===more)?.[1]||'More').replace(/^./,c=>c.toUpperCase())} needs Huddle\u2019s window.`)]};
const numW=(val,label,onSave,o)=>NOWIN()&&o.more?D.num(val,label,onSave,{...o,max:val}):D.num(val,label,onSave,o);

/* ---------- each place, opened: its settings as sentences, and Huddle's own checks of it ---------- */
const PLACE_T={huddle:'Huddle on this computer',out:'What leaves this computer',net:'The relay and this network',team:'Teammates\u2019 computers'};
function placeNode(p,mayFill){
 const s=M.settings,e=h('div',{cls:'ck-p',role:'region','aria-label':PLACE_T[p]||way.agents.find(g=>'agent:'+g.id===p)?.name||p});
 e.append(h('div',{cls:'ck-ph'},h('h2',{cls:'ck-pt',tabindex:'-1'},PLACE_T[p]||way.agents.find(g=>'agent:'+g.id===p)?.name),D.lnk('Close',()=>{ui.open=null;ui.relayEdit=null;ui.folders=false;ui.rec=false;C.redraw()})));
 const Sn=(...k)=>h('p',{cls:'sent2 ck-s'},...k);
 if(p.startsWith('agent:'))return agentPlace(e,p,Sn,mayFill);
 if(p==='huddle')return huddlePlace(e,Sn);
 if(p==='out'){
  e.append(Sn('Teammates see ',pickW(s.share_paths?'the full path':'the last folder and the branch',[[false,'the last folder and the branch'],[true,'the full path']],v=>set('share_paths',v,!v),'What teammates see',true),' of where your sessions run.',savedNode('share_paths')),
   codeNode('share_paths','The full path shows teammates in your projects every folder above your repositories.'));
  e.append(Sn('What your sessions do, the tools and files but never the text, is ',pickW(s.activity_capture?'shown':'not recorded',[[true,'shown'],[false,'not recorded']],v=>set('activity.capture',v),'What sessions do',true),' to people who may see the session.',savedNode('activity.capture')),
   codeNode('activity.capture','Shown sends which tools and files your sessions use to people in your projects.'));
  e.append(ui.folders?foldersNode():Sn(way.folders.length?['Sessions in ',...way.folders.flatMap((f,i)=>[i?' and ':'',h('span',{cls:'mono'},shortPath(f))]),' stay on this computer. ']:'Every folder\u2019s sessions can leave this computer. ',D.lnk(way.folders.length?'Change':'Keep a folder here',()=>{ui.folders=true;C.redraw()}),savedNode('folder')));
  e.append(checksNode(way.checks.out,'what leaves'));
  return e}
 if(p==='net'){
  const R=way.relay,team=way.team;
  if(ui.relayEdit)e.append(relayWays());
  else if(HUD.state?.relays){const now=R.kind==='none'?'no relay yet':R.kind==='here'?`${R.url}, ${R.raw.computer&&R.raw.computer.person!==way.me?R.raw.computer.person+'\u2019s computer':'one of our computers'}`:`${R.url}, ${R.raw.computer?R.raw.computer.machine:'our own server'}`;
   e.append(Sn(`When two of ${team}\u2019s computers cannot reach each other directly, they meet at `,NOWIN()?h('b',{},now):D.pick(now,[['x','Change it']],()=>{ui.relayEdit={kind:R.kind==='none'?null:R.kind,url:R.kind==='own'?R.url:'',address:R.raw.address||HUD.state?.relayAddress||'',test:null};C.redraw()},'The team\u2019s relay'),'. This is for the whole team.',NOWIN()?h('span',{cls:'nwn'},'Changing it needs Huddle\u2019s window.'):null));
   if(R.kind==='here')e.append(h('p',{cls:'ck-bb'},`While ${R.url} is off, computers of ${team} that cannot reach each other directly do not connect.`));
   const cd=D.code('relay');if(cd)e.append(D.wcode(cd.code,`Every computer in ${team} goes through this relay when it cannot reach another directly. Huddle starts again to use it.`,()=>D.hide('relay')))}
  else e.append(Sn(R.kind==='none'?`${team} has no relay: two of its computers that cannot reach each other directly do not connect.`:`When two of ${team}\u2019s computers cannot reach each other directly, they meet at ${R.url}.`));
  e.append(Sn('Huddle ',pickW(s.lan?'looks':'does not look',[[true,'looks'],[false,'does not look']],v=>set('lan',v),'Local network',true),' for teammates on this local network.',savedNode('lan')),codeNode('lan','Looking shows this computer to others on this local network. Keys are still needed to reach it.'));
  e.append(Sn('Teammates reach this computer on ',s.port?['port ',D.num(s.port,'Port',v=>set('port',v),{min:1024,max:65535,wide:1})]:'any free port','. ',D.lnk(s.port?'Use any free port':'Choose a port',()=>set('port',s.port?null:41641)),savedNode('port')));
  const udp=chk(0,/^UDP port$/);if(udp&&/taken/.test(udp.detail))e.append(h('p',{cls:'ck-bb'},`It is on port ${(udp.detail.match(/port (\d+)/)||[])[1]} now, because ${(udp.detail.match(/\((\d+) was taken/)||[])[1]} was taken. Teammates find it all the same.`));
  e.append(checksNode(way.checks.net,'the network'));
  return e}
 if(p==='team'){
  const INs={accept:'delivered',hold:'held for you',refuse:'refused'},ex=Object.entries(s.inbound_people||{}).filter(([,v])=>v!==s.inbound);
  e.append(Sn('Messages from teammates\u2019 agents to yours are ',pickW(INs[s.inbound]||INs.hold,Object.entries(INs),v=>set('inbound.default',v,s.inbound),'Messages from teammates\u2019 agents','accept'),'.',ex.length?' '+ex.map(([n,v])=>`${n}\u2019s are ${INs[v]}.`).join(' '):'',savedNode('inbound.default')),
   codeNode('inbound.default','Delivered means teammates\u2019 agents reach yours without asking you first.'));
  e.append(Sn('Access you give lasts at most ',numW(s.grants_max_hours,'Longest access, in hours',v=>set('grants.max_hours',v),{min:1,max:24,more:'hours'}),' hours.',savedNode('grants.max_hours')),codeNode('grants.max_hours','Longer access lets teammates act in your sessions for longer.'));
  for(const aw of way.rows.filter(r=>r.state==='away').slice(0,3)){const P=ui.peer&&ui.peer.person===aw.person?ui.peer:null;
   e.append(h('p',{cls:'ck-bb'},`${aw.person} is away${aw.seen?' '+since(aw.seen):''}: ${aw.machine} is off, asleep or on another network, which is not a fault here. `,P?h('span',{role:'status'},P.said):D.lnk(`Try to reach ${aw.person} now`,()=>reach(aw))))}
  e.append(checksNode(way.checks.team,'teammates\u2019 computers'));
  if(ui.sure!=='leave')e.append(h('p',{cls:'ck-foot'},D.lnk(`Leave ${way.team}`,()=>{ui.sure='leave';ui.preview='leave';C.redraw()})));
  return e}
 return e}
async function reach(aw){ui.peer={person:aw.person,said:`Trying ${aw.machine}\u2026`};C.redraw();
 try{const r=await API.reach(aw.person);const m=(r.machines||[]).find(x=>x.machine===aw.machine)||(r.machines||[])[0];ui.peer.said=m?(m.reached?`${m.machine} answered${m.link?', '+(m.link==='relay'?'through the relay':'directly'):''}.`:(m.said||`${m.machine} did not answer.`)):'Nothing answered.';if(m?.reached)load()}
 catch(e){ui.peer.said=e.message}C.redraw()}

function agentPlace(e,p,Sn,mayFill){
 const g=way.agents.find(x=>'agent:'+x.id===p);if(!g)return e;const a=g.a,s=M.settings;
 if(g.state==='found'){const cd=D.code('agent:'+g.id);
  e.append(Sn(`${g.name} is on this computer and not connected.${a.hint?' With Huddle, '+a.hint+'.':''}`),a.note?h('p',{cls:'ck-bb'},a.note):null);
  e.append(cd?D.wcode(cd.code,`Once connected, teammates in your projects see ${g.name}\u2019s sessions and can write to them.`,()=>{D.hide('agent:'+g.id);ui.connecting=null}):
   D.row(D.win(D.btn('Connect '+g.name,async()=>{ui.connecting=g.id;const r=await D.ask('agent:'+g.id,API.connectAgents([g.id],null));if(r.ok&&!r.confirm){ui.connecting=null;ui.anim.joined=g.id;load()}else C.redraw()},mayFill?'k':'k o')),D.lnk('Not now',()=>{ui.connecting=null;ui.open=null;C.redraw()})));
  e.append(checksNode(way.agentChecks[g.id]||[],g.name));
  return e}
 if(g.days.length)e.append(strip(g.days),h('p',{cls:'ck-bb'},g.days.some(Boolean)?`Sessions on ${g.days.filter(Boolean).length} of the last 14 days${g.today?', '+(g.today===1?'one':g.today)+' today':''}. Teammates in your projects see them.`:'No session has reached Huddle yet. Send one prompt there and it shows here.'));
 if(g.id==='claude')e.append(Sn('Its sessions started without Huddle are ',pickW(s.share_unmanaged?'shown':'not shown',[[false,'not shown'],[true,'shown']],v=>set('share_unmanaged',v),'Sessions started without Huddle',true),' to teammates.',savedNode('share_unmanaged')),codeNode('share_unmanaged','Shown means teammates in your projects see sessions you started without Huddle.'));
 e.append(checksNode(way.agentChecks[g.id]||[],g.name),way.missing.length?h('p',{cls:'ck-bb ck-nf'},'Not found here: '+way.missing.join(', ')+'.'):null);
 if(ui.said['out:'+g.id])e.append(D.done(ui.said['out:'+g.id]));
 e.append(ui.sure==='out:'+g.id?D.sure(`Take Huddle out of ${g.name}?`,'Its sessions stop reaching teammates. You can connect it again here.','Take it out',async()=>{const r=await D.ask('out:'+g.id,API.disconnectAgents([g.id]));ui.sure=null;if(r.ok){ui.said['out:'+g.id]=[].concat(r.said||[]).join(' ')||'Taken out.';load()}else C.redraw()},'Keep it',()=>{ui.sure=null;C.redraw()})
  :h('p',{cls:'ck-foot'},D.lnk(`Take Huddle out of ${g.name}`,()=>{ui.sure='out:'+g.id;C.redraw()})));
 return e}

function huddlePlace(e,Sn){const s=M.settings,os=HUD.state?.os;
 if(ui.rec)return recordNode(e);
 if(Rec===null){Rec=false;API.approvals(0).then(r=>{Rec=r||{missing:true};C.redraw()},()=>{Rec={missing:true};C.redraw()})}
 e.append(h('p',{cls:'ck-bb'},`Huddle${M.version?' '+M.version:''} runs here${way.login?' and starts when you log in':', and does not start by itself when you log in'}.`));
 e.append(keepDrawing());
 e.append(Sn('It keeps what sessions did for ',numW(s.activity_keep_days,'Days kept of what sessions did',v=>set('activity.keep_days',v),{min:1,max:365,more:'days'}),' days, and the turns of sessions you were in for ',numW(s.history_keep_days,'Days kept of turns',v=>set('history.keep_days',v),{min:0,max:3650,more:'days'}),' days.',savedNode('activity.keep_days')||savedNode('history.keep_days')));
 if(ui.said.history)e.append(D.done(ui.said.history));
 if(ui.sure==='turns')e.append(D.sure('Delete the turns kept here now?',`${M.history_bytes!=null?size(M.history_bytes)+' of turns':'The turns'} of sessions you were in. What sessions did, and the record of approvals, stay. Copies on teammates\u2019 computers stay.`,'Delete the turns',async()=>{const r=await D.ask('history',API.historyClear());ui.sure=null;if(r.ok){ui.said.history=r.said||'Deleted.';load()}else C.redraw()},'Keep them',()=>{ui.sure=null;C.redraw()}));
 e.append(h('p',{cls:'ck-foot'},ui.sure==='turns'?null:D.lnk('Delete the turns now',()=>{ui.sure='turns';C.redraw()}),D.lnk('The record of approvals',()=>{ui.rec=true;Rec=null;C.redraw()}),D.lnk(ui.more?'Fewer':'More',()=>{ui.more=!ui.more;C.redraw()},{'aria-expanded':String(!!ui.more)})));
 if(ui.more){e.append(Sn('At most ',numW(s.max_events,'Most events kept',v=>set('activity.max_events',v),{min:1000,max:1000000,wide:1,more:'events'}),' events. Two sessions change the same file when they touch it within ',D.num(s.overlap_minutes,'Minutes',v=>set('activity.overlap_minutes',v),{min:1,max:1440}),' minutes.',savedNode('activity.max_events')||savedNode('activity.overlap_minutes')),
   Sn('A debug log is ',D.pick(s.debug_log?'written':'not written',[[false,'not written'],[true,'written']],v=>set('debug_log',v),'Debug log'),'.',os==='mac'&&s.tray!=null?[' Huddle shows in the menu bar: ',D.pick(s.tray?'yes':'no',[[true,'yes'],[false,'no']],v=>set('tray',v),'Menu bar'),'.']:null,savedNode('debug_log')||savedNode('tray')),
   h('p',{cls:'ck-bb'},'Type: Host Grotesk and Spline Sans Mono, SIL Open Font License 1.1. ',ui.licence?null:D.lnk('Read the licence',async()=>{try{const l=await API.licence();ui.licence=l?.text||'This Huddle does not include the licence text. It is the SIL Open Font License, version 1.1.';C.redraw()}catch(x){C.say(x.message)}})));
  if(ui.licence)e.append(h('pre',{cls:'lic9 mono',tabindex:0,'aria-label':'The fonts\u2019 licence'},ui.licence))}
 e.append(checksNode(way.checks.huddle,'Huddle'));
 if(ui.sure!=='remove')e.append(h('p',{cls:'ck-foot'},D.lnk('Take Huddle off this computer',()=>{ui.sure='remove';ui.preview='remove';C.redraw()})));
 return e}
const size=b=>b>=1e9?(b/1e9).toFixed(1)+' GB':b>=1e6?Math.round(b/1e6)+' MB':b>=1e3?Math.round(b/1e3)+' KB':b+' bytes';

/* Huddle's own checks of a place: a mark and a plain name each; the helper's words (Huddle's own) on request */
function checksNode(list,what){
 if(!Doc)return h('p',{cls:'ck-cs'},'Checking\u2026');
 if(!list.length)return null;
 const bad=list.filter(c=>c.mark==='bad').length,unk=list.filter(c=>c.mark==='unknown').length;
 const ul=h('ul',{cls:'ck-cl','aria-label':'Huddle\u2019s checks of '+what});
 for(const c of list){const m=D.svg(14,14);m.setAttribute('class','s9 ck-mk');
  m.append(c.mark==='bad'?sv('rect',{x:5,y:1,width:4,height:12,rx:2,style:'fill:var(--ink)'}):c.mark==='unknown'?sv('circle',{cx:7,cy:7,r:4,style:'fill:none;stroke:var(--mid);stroke-width:1.6'}):c.mark==='fact'?sv('circle',{cx:7,cy:7,r:2,style:'fill:var(--dot)'}):sv('circle',{cx:7,cy:7,r:3.6,style:`fill:${c.who?D.col(c.who):ME}`}));
  ul.append(h('li',{cls:c.mark},m,h('span',{cls:'sr'},c.mark==='bad'?'does not work: ':c.mark==='unknown'?'not checked: ':c.mark==='fact'?'fact: ':'works: '),h('span',{cls:'ck-cn'},c.name),h('span',{cls:'ck-cp'},c.plain),ui.raw?h('span',{cls:'ck-raw mono'},c.raw.what+': '+c.raw.detail+(c.raw.todo?' ('+c.raw.todo+')':'')):null))}
 const sum=(list.length===1?'Huddle checked one thing here':`Huddle checked ${list.length} things here`)+(bad?`: ${bad} ${bad===1?'does':'do'} not work.`:unk?`: ${unk} could not be checked.`:list.length===1?', and it works.':', and they work.');
 return h('div',{cls:'ck-chk'},h('p',{cls:'ck-cs'},sum,' ',D.lnk(ui.raw?'Plain words':'Huddle\u2019s own words',()=>{ui.raw=!ui.raw;C.redraw()},{'aria-pressed':String(!!ui.raw)})),ul)}

/* the 14 days of an agent on this computer, as on Team: a bead a day it ran */
function strip(days){const w=300,s=D.svg(w,22),cell=(w-6)/14;s.setAttribute('class','s9 ck-strip');
 s.append(D.fibre(`M3 11H${w-3}`,ME,1.2,{op:.45}));
 days.forEach((n,i)=>{if(n)s.append(D.fibre(`M${3+i*cell+cell/2-Math.min(cell/2-3,2+n*1.6)} 11H${3+i*cell+cell/2+Math.min(cell/2-3,2+n*1.6)}`,ME,6))});
 return h('div',{cls:'ck-stw'},s,h('div',{cls:'ck-stx'},h('span',{},D.day(M.days_from||Date.now()-13*864e5)),h('span',{},'Today')))}
/* what this computer keeps, against the days: three threads back from today, each to its limit */
function keepDrawing(){const s=M.settings,w=360,recDays=Rec&&Rec.since?Math.max(1,Math.round((Date.now()-Rec.since)/864e5)):null;
 const span=Math.max(60,s.activity_keep_days,s.history_keep_days,recDays||0)*1.05,x=d=>w-4-Math.min(d,span)/span*(w-8);
 const rows=[['What sessions did',s.activity_keep_days,`${s.activity_keep_days} days`],['Turns you were in',s.history_keep_days,s.history_keep_days?`${s.history_keep_days} days`:'none kept'],
  ['The record of approvals',recDays,Rec&&Rec.since?`since ${D.day(Rec.since)}, never trimmed`:Rec&&Rec.count===0?'nothing yet, never trimmed':'never trimmed']];
 const g=D.svg(w,96);g.setAttribute('class','s9 ck-keep');
 rows.forEach(([t,d],i)=>{const y=18+i*30;g.append(D.fibre(`M4 ${y}H${w-4}`,HAIR,1.2));if(d)g.append(D.fibre(`M${x(d)} ${y}H${w-4}`,ME,3),sv('line',{x1:x(d),x2:x(d),y1:y-6,y2:y+6,class:'ck-end'}))});
 const lab=h('div',{cls:'ck-kl'},rows.map(([t,,word])=>h('span',{},h('b',{},t),' ',word)));
 lab.querySelectorAll('span').forEach((e,i)=>e.style.top=(i*30)+'px');
 return h('div',{cls:'ck-kw'},lab,g)}

/* folders kept on this computer: one seen or typed */
function foldersNode(){const s=M.settings,seen=(M.folders_seen||[]).filter(f=>!way.folders.includes(f));
 const b=h('div',{cls:'ck-fold'},h('p',{cls:'sent2 ck-s'},'Keep a folder on this computer. Its sessions never leave it, and teammates never see them.'));
 for(const f of way.folders){const k='folder:'+f,cd=D.code('set:'+k);b.append(h('p',{cls:'ck-bb'},h('span',{cls:'mono'},shortPath(f)),' stays here. ',cd?D.wcode(cd.code,`Sessions in ${f} would show to teammates in your projects again.`,()=>D.hide('set:'+k)):NOWIN()?h('span',{cls:'nwn'},'Letting it leave again needs Huddle\u2019s window.'):D.lnk('Let it leave again',async()=>{const r=await D.ask('set:'+k,API.folderOn(f));if(r.ok&&!r.confirm)load()},{'aria-label':`Let sessions in ${f} leave this computer again`})))}
 if(seen.length)b.append(h('div',{cls:'opts9 big',role:'group','aria-label':'Folders your sessions ran in'},seen.map(f=>h('button',{cls:'mono','aria-pressed':String(ui.folderPick===f),on:()=>{ui.folderPick=f;ui.folderTyped='';C.redraw()}},shortPath(f)))));
 b.append(D.field('sm mono mw','A folder\u2019s full path',{placeholder:seen.length?'or type a folder\u2019s full path':'a folder\u2019s full path',value:ui.folderTyped,input:v=>{ui.folderTyped=v;ui.folderPick=null},max:4096}));
 b.append(D.row(D.btn('Keep it here',async()=>{const f=ui.folderPick||ui.folderTyped.trim();if(!f){C.say('Choose a folder first.');return}const r=await D.ask('set:folder',API.folderOff(f));if(r.ok&&!r.confirm&&!r.restart){ui.folderPick=null;ui.folderTyped='';ui.folders=false;ui.saved={key:'folder',text:`Saved: sessions in ${f} stay here.`,undo:null};ui.anim.stub=f;load()}},'k o'),D.lnk('Cancel',()=>{ui.folders=false;C.redraw()})));
 return b}

/* the relay's three ways: one of our computers, our own server, or none yet */
function relayWays(){const r=ui.relayEdit,team=way.team,me=M.machine;
 const W3=[['here','This computer, '+me,`Huddle here carries traffic for ${team}\u2019s computers, and only theirs. It must stay on, where everyone can reach it.`],['own','Our own server, or another computer of ours','A relay set up once for everyone, for example in your cloud. You paste its address.'],['none','None yet','Only computers that reach each other directly connect: on one network, or over one VPN.']];
 const box=h('div',{cls:'ck-ways'},h('p',{cls:'sent2 ck-s'},`Where ${team}\u2019s computers meet when they cannot reach each other directly. A relay sees which computers connect and when, never what they say. Huddle uses no public relay.`));
 const fork=h('div',{cls:'ck-fork',role:'group','aria-label':'The team\u2019s relay'});box.append(fork);
 for(const[k,t,d]of W3)fork.append(h('button',{cls:'ck-way3'+(r.kind===k?' on':''),'aria-pressed':String(r.kind===k),on:()=>{r.kind=k;r.test=null;C.redraw()}},h('b',{},t),h('span',{},d)));
 if(r.kind==='own'){const test=async()=>{try{const x=await API.relayTest(r.url.trim());r.test=x.ok?'ok':'bad';r.said=x.said}catch(e){r.test='bad';r.said=e.message}C.redraw()};
  box.append(h('label',{cls:'ck-addr'},h('span',{},'Its address'),D.field('sm mono','The relay\u2019s address',{value:r.url,placeholder:'relay.example.org',input:v=>{r.url=v;r.test=null},enter:test})));
  if(r.test)box.append(h('p',{cls:r.test==='ok'?'ck-bb':'ck-bb bk',role:'status'},r.test==='ok'?h('b',{},r.said||'It answers as Huddle\u2019s relay.'):r.said||'It does not answer.'))}
 if(r.kind==='here')box.append(h('label',{cls:'ck-addr'},h('span',{},'Teammates reach it at'),D.field('sm mono','The address teammates reach it at',{value:r.address,input:v=>{r.address=v}})));
 const cd=D.code('relay');
 const ok=r.kind&&!(r.kind==='own'&&r.test!=='ok')&&!(r.kind==='here'&&!String(r.address||'').trim());
 const use=async()=>{const rel=r.kind==='own'?{kind:'own',url:r.url.trim()}:r.kind==='here'?{kind:'here',address:r.address.trim()}:{kind:'none'};const x=await D.ask('relay',API.relay(rel));if(x.ok&&!x.confirm){ui.relayEdit=null;load()}else C.redraw()};
 box.append(cd?D.wcode(cd.code,`Every computer in ${team} goes through this relay when it cannot reach another directly. Huddle starts again to use it.`,()=>D.hide('relay'))
  :D.row(r.kind==='own'&&r.test!=='ok'?D.btn('Test it',async()=>{r.test=null;C.redraw();try{const x=await API.relayTest(r.url.trim());r.test=x.ok?'ok':'bad';r.said=x.said}catch(e){r.test='bad';r.said=e.message}C.redraw()},'k o',{disabled:r.url.trim()?null:'true'}):r.kind?D.win(D.btn(r.kind==='none'?'None yet, for now':'Use it',use,ok?'k':'k o',{disabled:ok?null:'true'})):null,D.lnk('Cancel',()=>{ui.relayEdit=null;C.redraw()})));
 return box}

/* the signed record of approvals on this computer, opened in Huddle's place: rows, a copy to save, a copy to check */
const RANGE={'today and yesterday':2,'this week':7,'everything':0};
function recordNode(e){
 e.querySelector('.ck-pt').textContent='The record of approvals';
 if(ui.recCheck)return checkCopy(e);
 if(!Rec||Rec.days!==RANGE[ui.range]){if(Rec!==false){Rec=false;API.approvals(RANGE[ui.range]).then(r=>{Rec={...(r||{missing:true}),days:RANGE[ui.range]};C.redraw()},x=>{Rec={error:x.message,days:RANGE[ui.range]};C.redraw()})}e.append(h('p',{cls:'ck-bb'},'Reading\u2026'));return e}
 if(Rec.error)e.append(D.bad(Rec.error));
 else if(Rec.missing)e.append(h('p',{cls:'ck-bb'},'Every request asked and answered on this computer, each signed. This Huddle does not show the rows on this page: save a copy to keep or send it.'));
 else{e.append(h('p',{cls:'ck-bb'},`Every request asked and answered on this computer, each signed. ${C.plural(Rec.count,'request')}${Rec.since?' since '+D.day(Rec.since):''}.`));
  e.append(h('p',{cls:'sent2 ck-s'},'Showing ',D.pick(ui.range,Object.keys(RANGE),v=>{ui.range=v;C.redraw()},'Showing'),'.'));
  if(!Rec.rows.length)e.append(h('p',{cls:'ck-bb'},'Nothing in this time.'));
  const AN={allowed:'allowed',refused:'refused',timeout:'no answer in time','no-approver':'no one could answer',busy:'refused: too many waiting',withdrawn:'withdrawn'};
  const ul=h('ul',{cls:'ck-cl ck-rec'});e.append(ul);
  for(const r of[...Rec.rows].sort((a,b)=>b.at-a.at).slice(0,60))ul.append(h('li',{cls:r.answer==='allowed'?'ok':'fact'},h('span',{cls:'ck-rt'},D.today(r.at)?hm(r.at):D.day(r.at)),h('span',{cls:'ck-cn'},`${r.person}, ${r.where}`,r.summary!=null?h('code',{cls:'mono ck-raw'},r.summary):null,r.note?h('span',{cls:'ck-raw'},r.note):null),h('span',{cls:'ck-cp'},r.answer==null?'waits':(AN[r.answer]||r.answer)+(r.by?` by ${r.by===way.me?'you':r.by}`:''))))}
 if(ui.said.export)e.append(D.done(ui.said.export));
 e.append(h('p',{cls:'ck-foot'},D.lnk('Save a copy',()=>exportRec(false)),D.lnk('Save a copy without commands and paths',()=>exportRec(true)),D.lnk('Check a copy someone sent you',()=>{ui.recCheck=true;ui.check=null;C.redraw()}),D.lnk('Back to Huddle',()=>{ui.rec=false;Rec=null;C.redraw()})));
 return e}
async function exportRec(redact){try{const b=await API.approvalsExport(redact);saveFile(`huddle-approvals-${M.machine}${redact?'-without-commands':''}.json`,JSON.stringify(b,null,1),'application/json');ui.said.export='Saved to your downloads.'}catch(x){ui.said.export=x.message}C.redraw()}
function checkCopy(e){
 const f=h('input',{type:'file',accept:'.json,application/json',id:'rec9f','aria-label':'A record of approvals',cls:'file9'});
 f.onchange=()=>{const x=f.files[0];if(!x)return;if(x.size>8e6){ui.check={name:x.name,error:'That file is larger than any record Huddle writes.'};C.redraw();return}const r=new FileReader();r.onload=async()=>{let copy;try{copy=JSON.parse(String(r.result))}catch(y){ui.check={name:x.name,error:'That file is not a record of approvals: it is not JSON.'};C.redraw();return}
  try{ui.check={name:x.name,...await API.approvalsCheck(copy)}}catch(y){ui.check={name:x.name,error:y.message}}C.redraw()};r.readAsText(x)};
 e.append(h('p',{cls:'sent2 ck-s'},'Check a copy someone sent you: ',h('label',{for:'rec9f',cls:'lnk'},ui.check?'Choose another file':'Choose the file'),f,ui.check?[' ',h('span',{cls:'mono'},ui.check.name)]:null));
 const R=ui.check?.report;
 if(ui.check?.error)e.append(D.bad(ui.check.error));
 else if(R){e.append(h('p',{cls:'sent2 did9'},R.ok?`It checks out: ${C.plural(R.rows||0,'row')}, each signed and in order${ui.check.person?`, from ${ui.check.person}`:''}.`:'It does not check out.'));
  const fs=[...(R.failures||[]).map(x=>({...x,no:1})),...(R.warnings||[])];
  if(fs.length)e.append(h('ul',{cls:'ck-cl'},fs.map(c=>h('li',{cls:c.no?'bad':'unknown'},h('span',{}),h('span',{cls:'ck-cn'},c.check),h('span',{cls:'ck-cp'},c.detail)))));
  if(ui.check.held_to_this_team===false)e.append(h('p',{cls:'ck-bb'},'It is not a record of this team: its signatures were checked, not who signed them.'))}
 e.append(h('p',{cls:'ck-bb'},'The check runs on this computer. Nothing is sent.'),h('p',{cls:'ck-foot'},D.lnk('Back to the record',()=>{ui.recCheck=false;C.redraw()})));
 return e}

/* leaving and taking Huddle off: while the question is open, the line after the knot fades to hair */
function sureNode(){const team=way.team,mine=(HUD.state?.mine||[]).filter(m=>m!==M.machine);
 if(ui.sure==='leave'){if(ui.leaveErr)return h('div',{cls:'sure'},D.bad(ui.leaveErr),D.row(D.btn('Leave anyway',()=>leave(true)),D.lnk('Stay',()=>{ui.sure=null;ui.preview=null;ui.leaveErr=null;C.redraw()})));
  const ppl=way.people.filter(p=>p!==way.me);
  return D.sure(`Leave ${team} on this computer?`,`${ppl.length?C.list(ppl)+' stop':'Teammates stop'} seeing ${M.machine} and its sessions, and your sessions stop reaching them.${mine.length?` ${C.list(mine)} ${mine.length===1?'stays':'stay'} in ${team}.`:''} To come back here you need the link or four words.`,`Leave ${team}`,()=>leave(false),'Stay',()=>{ui.sure=null;ui.preview=null;C.redraw()})}
 return D.sure('Take Huddle off this computer?',`Huddle comes out of ${C.list(M.agents.filter(a=>a.state!=='found'&&a.state!=='missing').map(a=>a.name))||'your agents'} and no longer starts when you log in. This page closes. Your team stays on this computer: set Huddle up again and it is back as it was.`,'Take Huddle off',uninstall,'Keep it',()=>{ui.sure=null;ui.preview=null;C.redraw()})}
/* Leaving restarts Huddle. Huddle refuses when no teammate is online to hear it, or when the restart would end live
   sessions: the page says which, and leaving anyway is one more press. */
async function leave(anyway){const team=HUD.state?.team?.name,mine=(HUD.state?.mine||[]).filter(m=>m!==M.machine);const r=await D.ask('leave',API.leaveTeam(!!anyway,!!anyway));if(!r.ok){ui.leaveErr=r.error;C.redraw();return}ui.sure=null;ui.preview=null;ui.leaveErr=null;
 if(HUD.state)HUD.state={...HUD.state,team:null};HUD.nav.place('start',{left:{team,others:mine}})}
async function uninstall(){const r=await D.ask('remove',API.uninstall());if(!r.ok)return;ui.sure=null;ui.gone=r.said||'Huddle came out of your agents and no longer starts when you log in. You can close this page.';C.redraw()}
const toggle=p=>{ui.open=ui.open===p?null:p;ui.relayEdit=null;ui.folders=false;ui.rec=false;ui.recCheck=false;ui.anim={open:p};if(ui.sure&&!/^(leave|remove)$/.test(ui.sure))ui.sure=null;C.redraw();if(ui.open)requestAnimationFrame(()=>C.$('#p9 .ck-pt')?.focus({preventScroll:true}))};

/* ---------- after layout: place the band under its places, and draw the hairs that hang them there ---------- */
function after(box,Wd,narrow){
 if(narrow){railAfter(box,Wd);ui.anim={};return}
 const items=[...box.querySelectorAll('.ck-item')],A=box._anchors,H=box._H,svg=box._svg,fr=box.querySelector('.ck-frame');
 const w=Math.min(460,Math.max(340,Wd*.31)),gapX=36;
 /* what the drawing already covers: every word and every strand; a block hangs as close under its place as that allows */
 const o=fr.getBoundingClientRect(),busy=[];
 for(const e of fr.children)if(e.tagName!=='svg'){const r=e.getBoundingClientRect();busy.push([r.left-o.left,r.top-o.top,r.right-o.left,r.bottom-o.top])}
 /* a strand is busy where it runs, not over the whole box around it: points along it, every 10px */
 for(const p of svg.querySelectorAll('.ck-fibres path')){const L=p.getTotalLength();for(let l=0;l<=L;l+=10){const q=p.getPointAtLength(l);busy.push([q.x-6,q.y-6,q.x+6,q.y+6])}}
 for(const p of svg.querySelectorAll('.ck-marks *')){const b=p.getBBox();busy.push([b.x-4,b.y-4,b.x+b.width+4,b.y+b.height+4])}
 for(const a of Object.values(A))if(a.node)a.y=a.node.offsetTop+a.node.offsetHeight+4;
 const placed=items.map(e=>{const a=A[e._it.at]||A[e._it.place]||{x:0,y:H};return{e,a,x:Math.max(0,Math.min(Wd-w,a.x-1))}}).sort((p,q)=>p.a.x-q.a.x);
 for(let i=1;i<placed.length;i++)placed[i].x=Math.max(placed[i].x,placed[i-1].x+w+gapX);
 for(let i=placed.length-1;i>=0;i--){const lim=i===placed.length-1?Wd-w:placed[i+1].x-w-gapX;if(placed[i].x>lim)placed[i].x=Math.max(0,lim)}
 /* one band: every block starts at the same height, the first height under the drawing that is free for all of them,
    so that no hair crosses another block on its way down */
 const free=(x,hh,t0)=>{let t=t0,moved=true;while(moved){moved=false;for(const r of busy)if(r[0]<x+w+10&&r[2]>x-10&&r[3]>t-14&&r[1]<t+hh+14){t=r[3]+22;moved=true}}return t};
 let top=0,prevEnd=-gapX;
 for(const p of placed){p.e.style.width=w+'px';const hh=p.e.offsetHeight;let best=null;
  for(let x=p.x;x>=Math.max(prevEnd+gapX,p.a.x-w*.75,0)-.1;x-=24){const t=free(x,hh,p.a.y+26);if(!best||t<best.t-8)best={x,t}}
  if(!best)best={x:p.x,t:free(p.x,hh,p.a.y+26)};
  p.x=best.x;prevEnd=p.x+w;p.e.style.left=p.x+'px';top=Math.max(top,best.t)}
 let bottom=H;
 for(const p of placed){p.top=top;p.e.style.top=top+'px';bottom=Math.max(bottom,top+p.e.offsetHeight)}
 box.style.height=(bottom+36)+'px';
 for(const p of placed){const k=p.e.querySelector('.tm-wait,.ck-n,.ck-d,.ck-p'),cls=k?.classList.contains('ck-d')?'ck-h b':'ck-h';
  const x2=p.x+1.5,y2=p.top+2,y1=p.a.y;
  const d=Math.abs(x2-p.a.x)<2?`M${p.a.x} ${y1}V${y2}`:`M${p.a.x} ${y1}V${Math.max(y1,y2-40)}C${p.a.x} ${y2-16} ${x2} ${y2-24} ${x2} ${y2}`;
  const hair=sv('path',{d,class:cls});box.querySelector('.ck-hairs').append(hair);
  if(ui.anim.open&&ui.anim.open===p.e._it.place)D.drawIn(hair)}
 if(ui.checking)box.classList.add('ck-checking');
 if(ui.sure)C.$('#p9 .sure')?.scrollIntoView({block:'nearest'});
 /* checked again: the ink comes back from left to right, the way work goes */
 if(ui.anim.ink&&!C.still.matches)for(const e of svg.querySelectorAll('.ck-fibres path,.ck-marks circle')){const bb=e.getBBox();e.style.animationDelay=Math.round(bb.x/Wd*520)+'ms';e.classList.add('ck-ink')}
 ui.anim={}}
function railAfter(box,Wd){
 const list=box.querySelector('.ck-list'),rows=box._items,SX=12,DX=30;
 const Hh=list.offsetHeight,svg=D.svg(Wd,Hh);svg.setAttribute('class','s9 ck-rsvg');box.prepend(svg);
 const gH=sv('g',{class:'ck-hairs'}),gF=sv('g',{class:'ck-fibres'}),gM=sv('g',{class:'ck-marks'});svg.append(gH,gF,gM);
 const y=e=>e.offsetTop+Math.min(16,e.offsetHeight/2);
 const knot=rows.find(e=>e._k==='knot'),ky=y(knot),ring=rows.find(e=>e._k==='ring'),ry=y(ring);
 const tms=rows.filter(e=>e._k==='tm');
 const lastLive=[...tms].reverse().find(e=>e._o.r.state!=='away'&&e._o.r.state!=='none');
 const endY=lastLive?Math.max(y(lastLive),ry):ry;
 const dead=way.offline||ui.preview,relayCut=way.relay.down,noRelay=way.relay.kind==='none';
 if(dead){gF.append(D.fibre(`M${SX} ${ky}V${ky+30}`,ME,5),D.fibre(`M${SX} ${ky+30}V${endY}`,HAIR,1.5));if(way.offline){const c=cut(SX,ky+44);c.setAttribute('transform',`rotate(90 ${SX} ${ky+44})`);gM.append(c)}}
 else{gF.append(D.fibre(`M${SX} ${ky}V${ry}`,ME,5));if(endY>ry)gF.append(relayCut||noRelay?D.fibre(`M${SX} ${ry}V${endY}`,HAIR,1.5):D.fibre(`M${SX} ${ry}V${endY-14}`,ME,5))}
 gM.append(sv('circle',{cx:SX,cy:ky,r:7,style:`fill:${ME}`}));
 if(!way.login)gM.append(sv('circle',{cx:SX,cy:ky,r:12,class:'ck-ring-k'}));
 const ringBlack=relayCut||(noRelay&&way.rows.some(r=>r.state==='cut-norelay'));
 gM.append(sv('circle',{cx:SX,cy:ry,r:7.5,class:'ck-relay'+(ringBlack?' bk':'')}));
 if(relayCut){const c=cut(SX,ry+18);c.setAttribute('transform',`rotate(90 ${SX} ${ry+18})`);gM.append(c)}
 for(const e of rows){const yy=y(e);
  if(e._k==='agent'){const g=e._o.g,d=`M${DX} ${yy}C${SX} ${yy} ${SX} ${yy} ${SX} ${Math.min(ky,yy+30)}V${ky}`;
   if(g.state==='found'){if(ui.connecting===g.id){gF.append(D.fibre(d,HAIR,1.5));gM.append(D.ring(DX,yy,ME,4.6))}else gM.append(sv('circle',{cx:DX,cy:yy,r:4,class:'ck-found'}));continue}
   if(g.state==='quiet'||g.state==='open'){gF.append(D.fibre(d,HAIR,1.5));gM.append(D.ring(DX,yy,ME,4.6));continue}
   if(g.state==='cut'){gF.append(D.fibre(`M${DX} ${yy}C${SX} ${yy} ${SX} ${yy} ${SX} ${yy+26}`,ME,2.5),D.fibre(`M${SX} ${yy+26}V${ky}`,HAIR,1.5));const c=cut(SX,yy+32);c.setAttribute('transform',`rotate(90 ${SX} ${yy+32})`);gM.append(c)}
   else{const f=D.fibre(d,ME,2.5);gF.append(ui.anim.joined===g.id||ui.anim.mend==='hooks:'+g.id?D.drawIn(f):f)}
   gM.append(sv('circle',{cx:DX,cy:yy,r:4.5,style:`fill:${ME}`}));
   if(g.id==='claude'&&way.breaks.some(b=>b.key==='rules'))gM.append(D.ring(SX+6,yy+20,'var(--ink)',5))}
  if(e._k==='stub'){gF.append(D.fibre(`M${SX} ${yy-18}C${SX} ${yy} ${SX} ${yy} ${DX} ${yy}`,ME,2.5));gM.append(sv('line',{x1:DX,x2:DX,y1:yy-5,y2:yy+5,class:'ck-end'}))}
  if(e._k==='tm'){const r=e._o.r,col=r.fold?'var(--mid)':r.person?D.col(r.person):'var(--mid)';
   if(r.state==='away'||r.state==='none'){gH.append(D.fibre(`M${DX-12} ${yy}H${DX-5}`,HAIR,1.5));gM.append(D.ring(DX,yy,col,4.6));continue}
   const from=e._o.via?Math.max(ry+10,yy-26):Math.min(yy-26,ry-10),d=`M${SX} ${from}C${SX} ${yy} ${SX} ${yy} ${DX} ${yy}`;
   const reach=r.state==='ok'&&!dead&&!(e._o.via&&(relayCut||noRelay));
   if(reach){gF.append(D.fibre(d,col,2.5,{who:r.person}));gM.append(sv('circle',{cx:DX,cy:yy,r:4.5,style:`fill:${col}`}))}else{gF.append(D.fibre(d,HAIR,1.5));gM.append(D.ring(DX,yy,col,4.6))}}}
 if(ui.checking)box.classList.add('ck-checking')}
}
