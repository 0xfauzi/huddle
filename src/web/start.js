'use strict';
/* Start: this computer is in no team yet. Your strand comes in from the left and forks: start a team, or join one.
   Every step has a headline that is true for that step. Also: joining as another computer of yours, and the first
   run right after (connect your agents, send the link). */
{
const C=HUD.core,D=HUD.draw,API=HUD.api,{h}=C;
const ui={relay:null,relayAddr:null,relayUrl:'',relayTest:null,relayMsg:null,step:'first',name:'',team:'',text:'',read:null,err:null,agents:null,service:true,link:null,words:null,tried:null,joinName:'',left:null,from:null,machine:''};
const S={};HUD.screens.start=S;
const HEAD={
 first:()=>['Nobody else is here yet.','Huddle lets your team\u2019s coding agents and people work in the same sessions. Start a team and send the link, or join a team someone sent you.'],
 left:()=>ui.left.out?[`This computer is no longer in ${ui.left.team}.`,`Someone in ${ui.left.team} took it out. Start a new team, or join one with a new link.`]:[`You left ${ui.left.team}.`,ui.left.others?.length?`This computer is on its own again. ${C.list(ui.left.others)} ${ui.left.others.length===1?'is':'are'} still in ${ui.left.team}. Start a new team, or join one.`:'This computer is on its own again. Start a new team, or join one.'],
 name:()=>['Name the team.','Teammates see the name. This computer is the first in it.'],
 relay:()=>[`How ${ui.team} connects.`,'When two computers cannot reach each other directly, a relay carries their traffic. It sees which computers connect, never what they say. Huddle has no public relay: you choose.'],
 working:()=>[`Starting ${ui.team}.`,'Making the team on this computer.'],
 restart:()=>['Huddle is starting again.',`It restarts once to join the network as ${ui.team||ui.read?.team||'the team'}. This page comes back by itself.`],
 fail:()=>['Huddle did not come back.',`${ui.team||ui.read?.team} was made before Huddle stopped. ${HUD.stoppedHow?.()||''}`],
 done:()=>[`${ui.team} has started.`,'Connect your agents, then send the link to the people you work with.'],
 'agents-done':()=>[ui.connected?.length?`${C.list(ui.connected)} ${ui.connected.length===1?'is':'are'} connected.`:`${ui.team} has started.`,ui.unfinished?.length?`${C.list(ui.unfinished)} ${ui.unfinished.length===1?'needs':'need'} one more step there. Then send the link.`:'Send the link to the people you work with.'],
 paste:()=>['Join a team.','Paste the link someone sent you, or four words from a teammate or from your other computer.'],
 read:()=>ui.read.kind==='me'?[`Join as ${ui.read.name}.`,`These words were made on one of ${ui.read.name}\u2019s computers, for another of ${ui.read.name}\u2019s. This computer joins as ${ui.read.name}, not as a new person.`]:ui.read.kind==='words'?['Four words.','Joining asks the computer that made them. Who is in the team shows once you are in.']:[`The link is for ${ui.read.team}.`,`It names ${C.plural(ui.read.computers,'computer')} in ${ui.read.team} to ask. Who is in ${ui.read.team} shows once you are in.`],
 joining:()=>[ui.read.team?`Joining ${ui.read.team}.`:'Joining.',ui.read.kind==='link'?`Asking the computers on the link to let ${HUD.state?.machine||'this computer'} in.`:`Asking the computer that made the words to let ${HUD.state?.machine||'this computer'} in.`],
 'not-link':()=>['That is not a team link.','A team link starts with hd1-. Four words look like four words with dashes between them.'],
 old:()=>['That link was replaced.',`Someone in ${ui.read?.team||'the team'} made a newer link, or the computer that made this one left. It no longer lets anyone in.`],
 used:()=>['Those words were used.','Four words let in one computer, once, within the hours they were made for.'],
 taken:()=>[`${ui.err.name} is taken in ${ui.read.team||'the team'}.`,`Names in a team are unique: pick another. If that ${ui.err.name} is you on another computer, join with four words made there instead.`],
 other:()=>{const o=(HUD.state?.people||[]).filter(n=>n!==HUD.state?.me);return[`This computer is in ${ui.err.other}${o.length?`, with ${C.list(o.length>3?[...o.slice(0,3),`${o.length-3} more`]:o)}`:''}.`,`A computer is in one team at a time. Joining ${ui.read?.team||'another'} takes it out of ${ui.err.other}.`]},
 unanswered:()=>['No computer answered the words.','The words were used, their hours are over, or the computer that made them is offline. From here these look the same.'],
 'name-bad':()=>['That name cannot be used.','A name needs letters or digits. Type another.'],
 offline:()=>[`No one in ${ui.read.team} answered.`,`Huddle asked the ${C.plural(ui.read.computers,'computer')} the link names. None answered: they may be asleep or offline.`],
 joined:()=>ui.read?.kind==='me'?[`This computer is in ${ui.read.team||'the team'}.`,`It is one of your computers. ${ui.by||'Your other computer'} let it in, so your projects count it as yours.`]:[`You are in ${ui.read?.team||ui.team}.`,`${ui.by||'A computer in the team'} let you in. Nothing is shared yet: a project decides who sees whose sessions.`]};
/* o.left: this computer just left a team. o.join: someone in a team asks to join another one (This computer, Team):
   the paste step, and joining says which team it leaves first */
S.open=o=>{if(o.left){ui.left=o.left;ui.step='first';ui.from='left'}if(o.join){ui.left=null;ui.from=null;ui.read=null;ui.text='';ui.err=null;ui.step='paste'}};
S.head=()=>{};
S.refresh=()=>{};
const home=()=>{if(HUD.state?.team){ui.read=null;ui.text='';ui.err=null;HUD.nav.place('team')}else go('first',{read:null,text:'',err:null})};
const go=(step,o={})=>{Object.assign(ui,o);ui.step=step;C.redraw();requestAnimationFrame(()=>{const f=C.$('#p9 [data-first]');if(f)f.focus({preventScroll:true});else C.$('#p9 h1')?.focus({preventScroll:true})})};
/* your colour: the team's colours are given once the team is known (team.js), the same everywhere */
const mine=()=>HUD.state?.me&&D.LOOK[HUD.state.me]?D.col(HUD.state.me):'var(--p0)';

/* ---------- the restart: Huddle stops and starts again on purpose after a team is made or joined ---------- */
/* only a restart this screen asked for (a team started or joined here) is told as one: any other is told as itself */
S.restarting=()=>{if(!['working','joining','restart'].includes(ui.step))return false;if(ui.step!=='restart')go('restart');return true};
S.resumed=async()=>{const was=HUD.state?.team?.name;let st=null;try{st=await API.state()}catch(e){}if(st){HUD.state=st;HUD.nav.setMe(st.me)}
 /* back in no team, though this page knew one and did not leave it: a teammate took this computer out */
 if(st&&!st.team&&was&&ui.from!=='left'){go('first',{left:{team:was,others:[],out:true},from:'left'});return}
 if(ui.from==='left'){go('first');return}
 await HUD.screens.team.prime?.();
 if(ui.from==='start'){try{const t=await API.people();D.setTeam(t.people);ui.teamData=t}catch(e){}go('done');loadFirstRun()}else{let t=null;try{t=await API.people()}catch(e){}ui.teamData=t;
  /* colours are the team's, the same on every screen: someone the Team screen had not read yet gets theirs now */
  if(t)D.setTeam(t.people);const me=t?.people.find(p=>p.me),here=me?.machines.find(m=>m.here);ui.by=here?.by_machine||null;go('joined');watchTeam()}};
S.failed=()=>go('fail');

/* the agents of this computer: the ones found here first, each included until left out; the ones not found, by name */
const readAgents=c=>{ui.agents=c.agents.filter(a=>a.state!=='missing').map(a=>({...a,on:true}));ui.missing=c.agents.filter(a=>a.state==='missing').map(a=>a.name);ui.service=c.service!==false};
async function loadFirstRun(){try{readAgents(await API.computer())}catch(e){ui.agents=ui.agents||[]}
 /* every agent here is connected already (Huddle set up from a workspace's start, or before): nothing to ask */
 const ag=ui.agents||[];if(ui.step==='done'&&ag.length&&!ag.some(a=>a.state==='found'))go('agents-done',{connected:ag.filter(a=>a.state==='connected').map(a=>a.name),unfinished:ag.filter(a=>a.state==='unfinished').map(a=>a.name)});else C.redraw();
 try{ui.link=(await API.link(false)).link}catch(e){}C.redraw();watchTeam()}
/* Someone joins while this page is open: their strand comes in where the link waits. Read every few seconds while the
   first run shows, and drawn again only when what is true changed. */
let watchT=0,peopleKey='';
async function readPeople(){let t=null;try{t=await API.people()}catch(e){return}if(!t)return;D.setTeam(t.people);ui.teamData=t;
 const k=JSON.stringify(t.people.map(p=>[p.name,p.removed,p.online,p.keys,p.machines.map(m=>[m.name,m.online,m.via,m.compared])]));if(k!==peopleKey){peopleKey=k;C.redraw()}}
function watchTeam(){clearTimeout(watchT);if(!['done','agents-done','joined'].includes(ui.step)||HUD.nav.where()!=='start')return;
 (document.hidden?Promise.resolve():readPeople()).then(()=>{watchT=setTimeout(watchTeam,4000)})}

function toRelay(){const name=(ui.name||HUD.state?.suggest||'').trim(),team=ui.team.trim();if(!name){go('first',{err:{msg:'Type the name teammates will see.'}});return}
 if(!/^[a-z0-9][a-z0-9-]{0,31}$/i.test(team)){ui.err={msg:'A team name is letters, numbers and dashes, up to 32.'};C.redraw();return}
 /* a Huddle that takes no relay choice (before the relay work) is asked none: the step would offer what it cannot do */
 if(!HUD.state?.relays){create();return}
 go('relay',{err:null})}
const relayOf=()=>ui.relay==='pc'?{kind:'here',address:(ui.relayAddr||'').trim()}:ui.relay==='own'?{kind:'own',url:ui.relayUrl.trim()}:ui.relay==='none'?{kind:'none'}:null;
async function create(){const name=(ui.name||HUD.state?.suggest||'').trim(),team=ui.team.trim();if(!name){go('first',{err:{msg:'Type the name teammates will see.'}});return}
 if(!/^[a-z0-9][a-z0-9-]{0,31}$/i.test(team)){ui.err={msg:'A team name is letters, numbers and dashes, up to 32.'};C.redraw();return}
 ui.err=null;ui.from='start';go('working');const r=await D.ask('start',API.createTeam(team,name,false,relayOf()));
 if(!r.ok){go('name',{err:{msg:r.error}});return}if(!r.restart){S.resumed()}}
let readT=0,readN=0;
/* Reading tells only what the link holds: the team's name and how many computers it names. Four words hold nothing to
   show before joining. */
async function read(){const t=ui.text.trim();if(!t)return;const n=++readN;const r=await D.ask('read',API.readLink(t));if(n!==readN)return;
 if(!r.ok){const why=r.why==='bad'?'not-link':r.why;go(['old','used'].includes(why)?why:'not-link',{read:null,err:{msg:r.error}});return}
 ui.read={team:r.kind==='link'?r.team:null,computers:r.computers||0,kind:r.kind,name:null,here:r.here||null};ui.err=null;go('read')}
/* a refusal here has its own step that says it in the page's words: Huddle's own sentence is not announced over it */
const quiet=async p=>{try{const r=await p;if(r.restart)HUD.screens.stopped?.restart(r.restart);return{ok:true,...r}}catch(e){return{ok:false,error:e.message,why:e.why||null,answer:e.data||null}}};
/* Each refusal is told apart by Huddle (src/invite.rs, Refusal), and each has its own step here. */
async function join(leave){const name=(ui.read.kind==='me'?ui.read.name:ui.joinName||ui.name||HUD.state?.suggest||'').trim();if(!name){ui.err={msg:'Type the name teammates will see.'};C.redraw();return}
 ui.from='join';go('joining');const r=await quiet(API.joinTeam(ui.text.trim(),name,leave));
 if(r.ok){if(r.team)ui.read.team=r.team;if(!r.restart)S.resumed();return}
 const w=r.why;
 if(w==='taken')go('taken',{err:{name,msg:r.error}});
 else if(w==='theirs'){ui.read.kind='me';ui.read.name=r.answer.refusal.person;go('read',{err:null})}
 else if(w==='other')go('other',{err:{other:ui.read.here?.name||'another team',msg:r.error}});
 else if(w==='offline'||w==='unanswered')go(w,{tried:Date.now()});
 else if(w==='old'||w==='used')go(w,{err:{msg:r.error}});
 else if(w==='bad')go('not-link',{err:{msg:r.error}});
 else if(w==='name')go('name-bad',{err:{msg:r.error}});
 else go('read',{err:{msg:r.error}})}

/* ---------- drawing ---------- */
S.draw=()=>{const k=ui.step,narrow=D.narrow(),W=D.width()-(narrow?32:56),st=HUD.state||{};
 const tight=['done','agents-done','joined'].includes(k),sec=h('section',{id:'start',cls:tight?'tight':''});
 const L=(HEAD[k]||HEAD.first)();const head=ui.left&&k==='first'?HEAD.left():L;
 sec.append(h('p',{cls:'mark'},'Huddle',st.machine?h('span',{},`On this computer, ${st.machine}`):null),h('h1',{cls:'lede',tabindex:-1},head[0]),h('p',{cls:'lede2'},head[1]),['first','name','relay','paste','read','done','joined'].includes(k)?D.winNote():null);
 const dw=h('div',{id:'sdraw'});sec.append(dw);const svg=D.svg(W,440);dw.append(svg);const B=[],F=[];
 if(k==='done'||k==='agents-done')firstRun(dw,svg,B,F,W,narrow);
 else if(k==='joined'||k==='joining')joinedDraw(dw,svg,B,F,W,narrow);
 else if(k==='relay')relayStep(dw,svg,B,F,W,narrow);
 else fork(dw,svg,B,F,W,narrow);
 svg.append(...B,...F);D.mount(sec)};

function fork(dw,svg,B,F,W,narrow){const k=ui.step,col=mine(),joinish=['paste','read','not-link','old','used','taken','other','offline','unanswered','name-bad'].includes(k),choose=k==='first',startPath=['name','working','restart','fail'].includes(k);
 const ch=narrow&&choose,y0=narrow?(joinish?110:200):150,fx=ch?W*.2:narrow?W*.08:W*.34,ex=ch?W*.4:narrow?W*.2:W*.47,yu=y0-(narrow?70:100),yd=y0+(narrow?70:100);
 /* who you are: typed where your name will stand */
 if(choose||joinish&&ui.read?.kind!=='me'&&k!=='taken'){const nm=D.field('mid','Your name',{value:ui.name||HUD.state?.suggest||'',input:v=>{ui.name=v;ui.joinName=v},max:32});
  const me=D.at(h('div',{cls:'me9'},nm,h('span',{cls:'cap'},'Teammates will see this name.')),0,narrow?0:y0-104);me.style.setProperty('--mine',col);dw.append(me)}
 /* after leaving: this computer's strand comes up from where the team's were, below the name, never through it */
 if(ui.left&&choose)for(let i=0;i<Math.min(4,ui.left.others?.length||0);i++)B.push(D.fibre(`M0 ${y0+40+i*14}H${fx*.5}`,`var(--p${(i+1)%8})`,3,{op:.3}));
 B.push(D.fibre(ui.left&&choose?D.curve(0,y0+54,fx*.55,y0)+`H${fx}`:`M2 ${y0}H${fx}`,col,8));
 const up=`M${fx} ${y0}C${fx+60} ${y0} ${ex-70} ${yu} ${ex} ${yu}`,dn=`M${fx} ${y0}C${fx+60} ${y0} ${ex-70} ${yd} ${ex} ${yd}`;
 if(choose){const pu=D.fibre(up,'var(--bar)',3,{dash:'1 8'}),pd=D.fibre(dn,'var(--bar)',3,{dash:'1 8'});B.push(pu,pd);
  const fu=D.at(h('button',{cls:'fork','data-first':1,on:()=>go('name',{err:null})},h('b',{},'Start a team'),h('span',{},'and send the link')),ex+22,yu),fd=D.at(h('button',{cls:'fork',on:()=>go('paste',{err:null})},h('b',{},'Join a team'),h('span',{},'with a link, or four words')),ex+22,yd);
  const hov=(b,p)=>{b.onmouseenter=b.onfocus=()=>{p.style.stroke=col;p.style.strokeDasharray='none';p.style.strokeWidth=5};b.onmouseleave=b.onblur=()=>{p.style.stroke='var(--bar)';p.style.strokeDasharray='1 8';p.style.strokeWidth=3}};hov(fu,pu);hov(fd,pd);
  if(narrow){fu.style.left=fd.style.left=ex+14+'px';fu.style.width=fd.style.width=W-ex-14+'px'}
  dw.append(fu,fd);if(ui.err)dw.append(D.at(D.bad(ui.err.msg),0,narrow?80:y0-30));dw.style.minHeight=yd+80+'px';svg.setAttribute('height',yd+80);return}
 if(startPath){const cut=k==='restart'||k==='fail';
  if(cut){const xc=ex-34;B.push(D.fibre(`M${fx} ${y0}C${fx+60} ${y0} ${xc-70} ${yu} ${xc} ${yu}`,col,8),D.fibre(`M${xc+7} ${yu-11}V${yu+11}`,col,2.5));if(k==='fail')B.push(D.fibre(`M${xc+22} ${yu}H${ex+4}`,col,3,{dash:'1 7',op:.6}));else F.push(D.ring(ex+2,yu,col,6))}
  else B.push(D.fibre(up+`H${ex+4}`,col,8));
  B.push(D.fibre(dn,'var(--bar)',3,{dash:'1 8',op:.4}));
  const fw=Math.min(520,W-ex-40),f=D.at(h('div',{cls:'step9'}),narrow?0:ex+28,narrow?yd+40:yu-36,{w:narrow?W:fw});f.style.setProperty('--mine',col);
  const tn=D.field('big','Team name',{placeholder:'Your team\u2019s name',value:ui.team,input:v=>{ui.team=v},enter:toRelay,max:32});if(k!=='name')tn.disabled=true;else tn.dataset.first=1;f.append(tn);
  if(k==='name'){f.append(ui.err?D.bad(ui.err.msg):null,D.row(D.btn(HUD.state?.relays?'Next':'Start the team',toRelay),D.lnk('Join a team instead',()=>go('paste',{err:null}))))}
  if(k==='working')f.append(D.row(h('button',{cls:'k idle',disabled:'','aria-disabled':'true'},`Starting ${ui.team}`)));
  if(k==='restart')f.append(h('p',{cls:'cap m9t'},'Looking for Huddle every second.'));
  if(k==='fail')f.append(D.row(D.btn('Try again',()=>{go('restart');HUD.screens.stopped.retry()},'k o'),D.lnk('Read what to do',()=>HUD.screens.stopped.help())));
  dw.append(f);const need=narrow?yd+260:yd+120;dw.style.minHeight=need+'px';svg.setAttribute('height',need);return}
 joinField(dw,B,F,{W,y0,fx,ex,yd,col,narrow})}

/* The relay, asked once by whoever starts the team. Three ways, none chosen until the person chooses: each a fine
   thread from one point under the team's strand; the chosen one is inked and its one follow-up opens under the three.
   The strand keeps one width from your name to the team's, so it bends without a kink; the team's name sits clear above
   it; the choice and Start stay in the first screen at 1440 by 900. */
const RELAY_OPT=[['pc','One of our computers',t=>`Huddle on it carries traffic for ${t}\u2019s computers, and only theirs. It must stay on, where everyone can reach it.${HUD.state?.window?.ok===false?' This one has no screen: if it is a workspace that sleeps, pick a server instead.':''}`],
 ['own','Our own server',()=>'A relay set up once for everyone, for example in your cloud. You paste its address.'],
 ['none','None yet',()=>'Only computers that reach each other directly connect: on one network, or over one VPN.']];
function relayStep(dw,svg,B,F,W,narrow){const col=mine(),team=ui.team.trim(),yl=narrow?44:40,xt=narrow?Math.min(W*.42,150):W*.3;
 dw.append(D.at(h('div',{cls:'rl9n'},ui.name||HUD.state?.suggest||''),0,yl-38),D.at(h('div',{cls:'rl9t'},team),xt+18,yl-44));
 B.push(D.fibre(`M2 ${yl}H${W-4}`,col,6));
 const box=D.at(h('div',{cls:'ra9'}),narrow?0:xt+18,yl+30,{w:narrow?W:Math.min(680,W-xt-30)});dw.append(box);box.style.setProperty('--mine',col);
 const L=narrow?30:46,P=narrow?104:66;{const q=h('p',{cls:'ra9q'},`When two of ${team}\u2019s computers cannot reach each other directly:`);q.style.marginLeft=L+'px';box.append(q)}
 const opts=h('div',{cls:'ra9o'});opts.style.paddingLeft=L+'px';box.append(opts);
 const s2=D.svg(L,10);opts.append(s2);const paths=[],btns=[];
 RELAY_OPT.forEach(([key,t,x])=>{const on=ui.relay===key,p=D.fibre('M0 0',on?col:'var(--bar)',on?3:1.5);paths.push(p);s2.append(p);
  const b=h('button',{cls:'opt9'+(ui.relay&&!on?' off':''),'aria-pressed':String(on),'data-k':'relay:'+key,on:()=>{ui.relay=key;ui.relayTest=null;ui.relayMsg=null;ui.err=null;C.redraw()}},h('b',{},t),ui.relay&&!on?null:h('span',{},x(team)));btns.push(b);
  b.onmouseenter=b.onfocus=()=>{if(!on){p.style.stroke=col;p.style.strokeWidth=3}};b.onmouseleave=b.onblur=()=>{if(!on){p.style.stroke='var(--bar)';p.style.strokeWidth=1.5}};opts.append(b)});
 /* the three threads leave one point, level with the middle way, and reach each way's name */
 const lay=()=>{const ys=btns.map(b=>b.offsetTop+13),yc=ys[1],H=opts.offsetHeight;s2.setAttribute('height',H);paths.forEach((p,i)=>p.setAttribute('d',D.curve(4,yc,L-8,ys[i],.6)));
  s2.querySelector('circle')?.remove();s2.append(C.sv('circle',{cx:4,cy:yc,r:4,style:`fill:${col}`}));const v=dw.querySelector('.ra9v');if(v)v.setAttribute('d',`M${(narrow?0:xt+18)+4} ${yl}V${yl+30+opts.offsetTop+yc}`)};
 requestAnimationFrame(lay);
 /* the thread from the team's strand down to the point the three leave from */
 {const v=D.fibre(`M0 0`,col,1.5);v.classList.add('ra9v');B.push(v)}
 const f=h('div',{cls:'ra9f'});f.style.marginLeft=L+'px';box.append(f);
 const st0=HUD.state||{},mark=(ok,half)=>{const m=D.svg(34,14);m.append(D.fibre('M2 7H'+(ok?26:20),ok?col:'var(--life)',ok?3:1.5,half?{dash:'1 6'}:{}));m.append(ok?half?D.ring(28,7,col,4):C.sv('circle',{cx:28,cy:7,r:4,style:`fill:${col}`}):C.sv('line',{x1:24,x2:24,y1:1,y2:13,class:'tm-cut'}));return m};
 if(ui.relay==='pc'){const mc=st0.machine||'this computer',A=st0.relayAddresses||[];if(ui.relayAddr==null)ui.relayAddr=A[0]?.address||st0.relayAddress||'';
  const KIND={network:'this network',vpn:'a VPN',public:'the internet',name:'the name used before'};
  f.append(h('p',{cls:'sent2'},'Huddle on ',h('b',{},`${mc}, this computer,`),' carries the traffic. Teammates reach it at:'));
  if(A.length){const g=h('div',{cls:'ad9',role:'radiogroup','aria-label':'Addresses of this computer'});
   const typed=!A.some(x=>x.address===ui.relayAddr);
   A.slice(0,5).forEach(x=>{const on=ui.relayAddr===x.address;g.append(h('button',{cls:'ad9o',role:'radio','aria-checked':String(on),'data-k':'addr:'+x.address,on:()=>{ui.relayAddr=x.address;ui.err=null;C.redraw()}},h('i',{'aria-hidden':'true'}),h('code',{cls:'mono'},x.address),h('span',{},`on ${KIND[x.kind]||x.kind}${x.interface?` (${x.interface})`:''}`)))});
   const other=h('div',{cls:'ad9o ad9t'+(typed?' on':'')},h('i',{'aria-hidden':'true'}),D.field('sm mono ra9in','The address teammates reach it at',{value:typed?ui.relayAddr:'',placeholder:'another address or name',input:v=>{const was=A.some(x=>x.address===ui.relayAddr);ui.relayAddr=v;if(was||!v)C.redraw()}}));g.append(other);f.append(g)}
  else f.append(h('p',{cls:'sent2'},D.field('sm mono ra9in','The address teammates reach it at',{value:ui.relayAddr,placeholder:'a name or address',input:v=>{ui.relayAddr=v}})));
  f.append(D.say(`The right one is an address every teammate\u2019s computer reaches: on the same network, or over a VPN you all use. Only ${team}\u2019s computers are let in.`,'m'))}
 if(ui.relay==='own'){const test=async()=>{const u=ui.relayUrl.trim();if(!u){ui.relayMsg='Type the relay\u2019s address first.';ui.relayTest='bad';C.redraw();return}ui.relayTest='testing';C.redraw();
   try{const r=await API.relayTest(u);ui.relayKey=r.key||null;ui.relayServes=r.serves===true;ui.relayTest=r.ok?'ok':r.serves===false?'key':r.answered?'refused':'bad';ui.relayMsg=r.said||null}catch(e){ui.relayTest='bad';ui.relayMsg=e.why==='missing'?'This Huddle cannot test a relay yet. It is tried when Huddle starts again.':e.message}C.redraw()};
  f.append(h('p',{cls:'sent2'},'Its address: ',D.field('sm mono ra9in','The relay\u2019s address',{value:ui.relayUrl,placeholder:'relay.example.org',input:v=>{ui.relayUrl=v;if(ui.relayTest){ui.relayTest=null;ui.relayMsg=null;C.redraw()}},enter:test}),' ',ui.relayTest==='ok'?null:D.btn(ui.relayTest==='testing'?'Testing\u2026':ui.relayTest&&ui.relayTest!=='testing'?'Test again':'Test it',test,'k o s')));
  const u=ui.relayUrl.trim();
  if(ui.relayTest==='ok')f.append(h('p',{cls:'ra9r',role:'status'},mark(true),h('span',{},h('b',{},`${u} answered. `),ui.relayServes?`It is a Huddle relay, and it lets ${team} in.`:(ui.relayMsg||'').replace(/^It answered[,.] ?/,''))));
  /* a Huddle relay that answers, and lets in only the teams it was given: it needs this team's key */
  if(ui.relayTest==='key'){const k=ui.relayKey||'',line=`huddle relay serve --team ${k}`;f.append(h('p',{cls:'ra9r',role:'status'},mark(true,true),h('span',{},h('b',{},`It answered, and does not let ${team} in yet. `),`It is a Huddle relay, and lets in only the teams given to it, by key. Where it runs, add ${team}\u2019s key (this computer\u2019s, the same once ${team} starts), after a comma if it serves other teams:`)),
   h('pre',{cls:'cmd9 mono'},line),D.row(copyBtn(k,'Copy the key','k o s'),copyBtn(line,'Copy the line','k o s')),D.say('Then test again here.','m'))}
  if(ui.relayTest==='refused')f.append(h('p',{cls:'ra9r',role:'alert'},mark(true,true),h('span',{},h('b',{},`${u} answered, and said no. `),ui.relayMsg||'')),D.row(D.lnk('None yet, for now',()=>{ui.relay='none';ui.relayTest=null;C.redraw()})));
  if(ui.relayTest==='bad')f.append(h('p',{cls:'ra9r',role:'alert'},mark(false),h('span',{},h('b',{},`${u||'The relay'} did not answer. `),ui.relayMsg||'',' Check the address, that the server runs, and that its firewall lets computers in.')),D.row(D.lnk('None yet, for now',()=>{ui.relay='none';ui.relayTest=null;C.redraw()})))}
 if(ui.relay==='none')f.append(D.say(`Computers that cannot reach each other directly do not connect, and the Team page says which. You can add a relay later, on This computer.`,'m'));
 const ready=ui.relay&&!(ui.relay==='own'&&ui.relayTest!=='ok'),begin=()=>{if(ui.relay==='pc'&&!(ui.relayAddr||'').trim()){ui.err={msg:'Type the address teammates reach this computer at first.'};C.redraw();return}create()};
 f.append(ui.err?D.bad(ui.err.msg):null,D.row(ready?D.btn(`Start ${team}`,begin):null,D.lnk('Back',()=>go('name',{err:null}))));
 requestAnimationFrame(()=>{const need=yl+30+box.offsetHeight+20;dw.style.minHeight=need+'px';svg.setAttribute('height',need)})}

/* the field where the link is put, and what the link says before joining */
function joinField(dw,B,F,o){const{W,y0,fx,ex,yd,col,narrow}=o,k=ui.step,r=ui.read,showTeam=r&&r.team&&['read','taken','offline'].includes(k),off=k==='offline';
 const fieldTop=narrow?y0+44:yd+24,bx=narrow?56:W*.56,by=narrow?fieldTop+(k==='read'?430:300):y0-40;
 if(narrow){B.push(D.fibre(`M2 ${y0}H${W*.62}`,col,8));F.push(D.ring(W*.62+8,y0,col,5.5))}else{B.push(D.fibre(`M${fx} ${y0}C${fx+60} ${y0} ${ex-70} ${yd} ${ex} ${yd}H${bx-70}`,col,8));F.push(D.ring(bx-62,yd,col,5.5))}
 if(showTeam){/* only what the link holds: the team's name and the computers it names, without names */
  dw.append(D.at(h('div',{cls:'team9'},h('div',{cls:'nmb'},r.team),h('small',{},off?`None of the ${C.plural(r.computers,'computer')} answered.`:r.kind==='me'?'Your other computer made these words.':`${C.plural(r.computers,'computer')} on the link. Their people show once you are in.`)),narrow?0:bx,by-(narrow?110:130)));
  const n=Math.max(1,Math.min(3,r.computers||1));for(let i=0;i<n;i++){const y=by+i*22;B.push(D.fibre(`M${bx} ${y}H${W-(off?22:4)}`,'var(--dot)',3,{dash:off?'1 7':null}));if(off)F.push(D.ring(W-14,y,'var(--dot)'))}
  if(!off){const y=by+n*22;B.push(D.fibre(`M${bx} ${y}H${W-4}`,col,3,{dash:'1 8'}));dw.append(D.at(h('div',{cls:'pn'},h('span',{},'you?')),null,y,{right:W-bx+12}))}}
 const f=D.at(h('div',{cls:'step9'}),0,fieldTop,{w:Math.min(560,narrow?W:bx-60)});f.style.setProperty('--mine',col);dw.append(f);
 const inp=D.field('code','Team link or four words',{placeholder:'hd1-\u2026 or four words',value:ui.text,max:2000,input:v=>{ui.text=v;clearTimeout(readT);if(v.trim().length>12)readT=setTimeout(read,350)},enter:read});inp.dataset.first=1;f.append(inp);
 if(k==='paste')f.append(D.row(D.btn('Read it',read,'k o'),D.lnk('Back',home)));
 if(k==='read'&&r.kind!=='me')f.append(h('p',{cls:'say m9t'},`You join as ${ui.joinName||ui.name||HUD.state?.suggest||'the name above'}, with this computer, ${HUD.state?.machine||'this computer'}. Joining shows you to everyone in ${r.team||'the team'} and them to you. Nothing else is shared until a project includes you.`,r.here&&!r.here.others?` This computer leaves ${r.here.name}, where it is alone.`:''),ui.err?D.bad(ui.err.msg):null,D.row(D.btn(r.team?`Join ${r.team} as ${ui.joinName||ui.name||HUD.state?.suggest||'you'}`:`Join as ${ui.joinName||ui.name||HUD.state?.suggest||'you'}`,()=>join(false)),D.lnk('Not now',()=>home())));
 if(k==='read'&&r.kind==='me')f.append(h('p',{cls:'say m9t'},`${HUD.state?.machine||'This computer'} joins as one more of ${r.name}\u2019s computers.`),ui.err?D.bad(ui.err.msg):null,D.row(D.btn(`Join as ${r.name}`,()=>join(false)),D.lnk('Not now',()=>home())));
 if(k==='unanswered')f.append(D.say('Ask for new words, made while that computer is online, or for the team link.','m'),D.row(D.btn('Try again',()=>join(false),'k o'),D.lnk('Back',()=>go('paste',{err:null}))),h('p',{cls:'cap m9t'},`Tried at ${C.hm(ui.tried)}.`));
 if(k==='name-bad'){const nm=D.field('mid','Your name',{value:'',input:v=>{ui.joinName=v;ui.name=v},max:32,placeholder:'Another name'});nm.dataset.first=1;
  f.append(h('div',{cls:'mt2'},nm,h('span',{cls:'cap m9t'},'Teammates will see this name.')),D.row(D.btn('Join',()=>join(false))))}
 if(k==='not-link')f.append(D.bad('Huddle could not read a team link or four words in that.'),D.say('Open the message it came from and copy the hd1- link inside it.','m'));
 if(k==='old')f.append(D.bad('Ask the person who sent it for the new link, and paste it here.'),D.row(D.btn('Read it',read,'k o'),D.lnk('Back',()=>home())));
 if(k==='used')f.append(D.bad('These were used, or their hours are over.'),D.say('Ask the person who gave them to you for new ones.','m'),D.row(D.btn('Read it',read,'k o'),D.lnk('Back',()=>home())));
 if(k==='taken'){const nm=D.field('mid','Your name',{value:ui.joinName===ui.err.name?'':ui.joinName,input:v=>{ui.joinName=v},max:32,placeholder:'Another name'});
  nm.dataset.first=1;inp.removeAttribute('data-first');nm.oninput=()=>{ui.joinName=nm.value;const b=f.querySelector('[data-k=join-as]');if(b)b.textContent=nm.value.trim()&&nm.value.trim()!==ui.err.name?`Join ${r.team} as ${nm.value.trim()}`:`Join ${r.team}`};
  f.append(h('div',{cls:'mt2'},nm,h('span',{cls:'cap m9t'},`Your name in ${r.team}.`)),D.row(D.btn(ui.joinName&&ui.joinName!==ui.err.name?`Join ${r.team} as ${ui.joinName}`:`Join ${r.team}`,()=>{if(!ui.joinName?.trim()||ui.joinName.trim()===ui.err.name){nm.focus();return}join(false)},'k',{'data-k':'join-as'})))}
 if(k==='other')f.append(D.bad(`Leave ${ui.err.other} to join ${r.team}?`),D.say(`${(()=>{const o=(HUD.state?.people||[]).filter(n=>n!==HUD.state?.me);return o.length?C.list(o.slice(0,3))+(o.length>3?' and the others':''):'Its people'})()} stop seeing this computer, and you leave ${ui.err.other}\u2019s projects. Coming back to ${ui.err.other} takes a new link from it.`,'m'),D.row(D.btn(`Leave ${ui.err.other} and join ${r.team}`,()=>join(true)),D.btn(`Stay in ${ui.err.other}`,()=>home(),'k o')));
 if(k==='offline')f.append(D.say('Ask the person who sent it to open Huddle on their computer, or for a new link made while they are online. Then try again.','m'),D.row(D.btn('Try again',()=>join(false),'k o')),h('p',{cls:'cap m9t'},`Tried at ${C.hm(ui.tried)}.`));
 const need=Math.max(fieldTop+(narrow?380:320),by+120);dw.style.minHeight=need+'px';dw.querySelector('svg').setAttribute('height',need)}

/* the first run after starting: the agents found here join this computer's strand; the link waits on a thread for
   someone new, and whoever joins comes in on that thread, in their own colour */
function firstRun(dw,svg,B,F,W,narrow){const col=mine(),done=ui.step==='agents-done',cd=D.code('agents'),AG=ui.agents||[],st=HUD.state||{};
 const pitch=narrow?84:64,xl=narrow?W*.55:400,xj=narrow?W*.86:W*.47,noWin=st.window&&st.window.ok===false;
 if(!ui.agents)dw.append(D.at(D.say('Looking for agents on this computer\u2026','m'),0,0));
 const note=a=>done&&a.state==='unfinished'?stepLeft(a):'';
 const Ys=[];let y=16;for(const a of AG){Ys.push(y);y+=Math.max(pitch,48+Math.ceil(note(a).length*8.2/Math.max(120,xl-20))*20)}
 /* the agents not found here: one line, under the ones found */
 const miss=ui.missing||[];let yM=y-16+(AG.length?6:0);
 if(miss.length){const few=ui.missAll||miss.length<=3,names=few?miss:miss.slice(0,2);
  const m=D.at(h('p',{cls:'ag9miss'},AG.length?'Not found here: ':'Huddle works with ',C.list(few?names:[...names,`${miss.length-2} more`]),few?'.':'',few?null:' ',few?null:D.lnk('Name them',()=>{ui.missAll=true;C.redraw()})),0,yM,{w:narrow?xl-10:Math.min(xl+120,W)});dw.append(m);
  yM+=few&&miss.length>3?Math.ceil(miss.join(', ').length*7.6/(narrow?xl-10:Math.min(xl+120,W)))*20+16:narrow?62:42}
 if(AG.length===0&&ui.agents)dw.append(D.at(D.say(`No agent was found on this computer. Install one, then connect it from This computer.`,'m'),0,yM,{w:Math.min(560,W)})),yM+=60;
 const yS=Math.max(yM+(narrow?60:56),narrow?200:150);
 AG.forEach((a,i)=>{const y=Ys[i],lock=done||!!cd;
  const txt=a.on?(done?(a.state==='unfinished'?stepLeft(a):a.state==='connected'?'Connected. Restart its open sessions.':'Connected.'):a.state==='connected'?'Connected already.':a.state==='unfinished'?stepLeft(a):'Found on this computer.'):(done?'Left out. Connect it later from This computer.':lock?'Left out.':'Left out. Press to include it.');
  const nb=D.at(h(lock?'div':'button',{cls:'agp'+(a.on?'':' out')+(done&&a.state==='unfinished'?' w':''),'aria-pressed':lock?null:String(!!a.on),'data-k':'ag:'+a.id,on:lock?null:()=>{a.on=!a.on;C.redraw()}},h('b',{},a.name),h('span',{},txt)),0,y-16,{w:xl-20});
  if(!lock&&i===0)nb.dataset.first=1;dw.append(nb);const x0=Math.min(xl,a.name.length*12+26),d=`M${x0} ${y}H${xl}`+D.curve(xl,y,xj,yS,.55).replace(/^M[^C]*/,'');
  if(!a.on)B.push(D.fibre(`M${x0} ${y}H${xl+90}`,'var(--bar)',2.5,{dash:'1 7'}));
  else if(done&&a.state==='unfinished'){B.push(D.fibre(`M${x0} ${y}H${xl}C${xl+(xj-xl)*.55} ${y} ${xj-60} ${yS-40} ${xj-30} ${yS-24}`,col,3,{dash:'1 7'}));F.push(D.ring(xj-26,yS-21,col,5))}
  else if(done||a.state==='connected'){B.push(D.halo(d,8,20),done?D.drawIn(D.fibre(d,col,4)):D.fibre(d,col,4))}else B.push(D.fibre(d,col,3,{dash:'1 7'}))});
 B.push(D.fibre(`M2 ${yS}H${W-4}`,col,8));
 dw.append(D.at(h('div',{cls:'pn'},ui.team+' ',h('span',{},`since ${C.hm(st.team?.since||ui.teamData?.since||Date.now())}: you, on ${st.machine||ui.machine}`)),0,yS+22));
 /* what to do now, above the strand where the agents' threads meet it */
 const cz=D.at(h('div',{cls:'cz'}),narrow?0:xj+30,narrow?yS+50:Math.max(0,yS-150),{w:narrow?W-20:Math.min(560,W-xj-40)});dw.append(cz);
 const on=AG.filter(a=>a.on&&a.state==='found');
 if(done)cz.append(D.row(D.btn('Open the team',()=>HUD.nav.place('team'),others().length?'k o':'k'),D.lnk('Make a project',()=>HUD.screens.day.newProject())));
 else if(cd)cz.append(D.wcode(cd.code,'It lists the same files. Nothing is written until you confirm there.',()=>D.hide('agents')));
 else{cz.append(D.row(D.win(D.btn(on.length?'Connect '+C.list(on.map(a=>a.name)):'Connect nothing yet',connect)),noWin?D.lnk('Go on without them',()=>go('agents-done',{connected:[],unfinished:[]})):null),
   noWin?null:h('p',{cls:'say m m9t'},'Huddle also starts in the background when you log in: ',D.pick(ui.service?'yes':'no',['yes','no'],v=>{ui.service=v==='yes';C.redraw()},'Start in the background'),'.'))}
 /* who joined since: each on the thread the link waited on, in their own colour, with what is true of them now */
 const xn=narrow?W-70:xj+70,xr=narrow?W-14:xj+210;let yN=narrow?yS+50+(cz.offsetHeight||120)+60:yS+92;
 const flow=[];/* narrow: the blocks below follow each other, placed once their heights are known */
 for(const p of others()){const pc=D.col(p.name),m=p.machines[0]||{},onl=p.machines.some(x=>x.online),d=`${D.curve(xn,yS,xr-40,yN,.5)}H${W-4}`;
  const fp=D.fibre(d,pc,5,{dash:D.dash(p.name),who:p.name}),fh=D.halo(d,10,20);B.push(fh,fp);const rg=onl?null:D.ring(W-10,yN,pc,5);if(rg)F.push(rg);
  const via=m.via==='direct'?`directly${m.rtt!=null?`, ${m.rtt} ms`:''}`:m.via==='relay'?`through the relay${m.rtt!=null?`, ${m.rtt} ms`:''}`:null;
  const who=D.at(h('div',{cls:'jn9'},h('b',{},p.name),h('span',{},`joined at ${C.hm(p.joined)} on ${p.machines.map(x=>x.name).join(' and ')}. `,onl?(via?`Reached ${via}.`:'Here now.'):`Away since ${C.hm(m.since||m.seen||p.joined)}.`,p.keys==='verified'?' Words compared.':'')),narrow?0:xr+24,yN-66,{w:narrow?W-28:W-xr-30});dw.append(who);
  const acts=D.at(h('div',{cls:'cz'}),narrow?0:xr+24,yN+22,{w:narrow?W-28:W-xr-30});dw.append(acts);flow.push({who,acts,paths:[fp,fh],rg,col:pc});
  const cdC=D.code('compare-run');
  if(ui.cmpWho===p.name&&ui.cmp&&!cdC){acts.append(h('p',{cls:'say b'},`Compare words with ${p.name}, by voice or in person.`),...wordsBlock(ui.cmp,p.name),D.row(D.btn('They all match',async()=>{await D.ask('compare-run',API.compare(p.name,ui.cmp.digest))}),D.btn('They do not',()=>{ui.cmpBad=true;C.redraw()},'k o'),D.lnk('Later',()=>{ui.cmp=null;C.redraw()})),ui.cmpBad?h('div',{cls:'sure'},h('p',{},`Then someone may be in ${ui.team} as ${p.name}. Tell ${p.name} another way, and give no one access until you know.`)):null);yN+=360}
  else if(cdC&&ui.cmpWho===p.name)acts.append(D.wcode(cdC.code,'The window shows the words and computers again.',()=>D.hide('compare-run')));
  else acts.append(D.row(D.btn(`Make a project with ${p.name}`,()=>HUD.screens.day.newProject()),p.keys!=='verified'?D.win(D.btn(`Compare words with ${p.name}`,async()=>{try{ui.cmp=await API.keys(p.name);ui.cmpWho=p.name;ui.cmpBad=false;C.redraw()}catch(e){C.alert9(e.message)}},'k o')):null),
   h('p',{cls:'say m m9t'},`A project decides who sees whose sessions: until one includes you both, ${p.name} sees only that you are in ${ui.team}.`));
  yN+=narrow?250:170}
 const yR=yN,lead=others().length>0;
 const lp=D.fibre(`${D.curve(lead&&!narrow?xn+90:xn,yS,xr-40,yR,.5)}H${xr-6}`,'var(--dot)',2.4,{dash:'1 6'}),lr=D.ring(xr,yR,'var(--dot)');B.push(lp);F.push(lr);
 const lk=D.at(h('div',{cls:'lk9'}),narrow?0:xr+24,narrow?yR+20:yR-16,{w:narrow?W-28:W-xr-30});dw.append(lk);lk.append(h('b',{cls:'nmn'},lead?'Someone else':'Someone new'));
 if(ui.words)lk.append(h('p',{cls:'code9b w mono'},ui.words.words),D.say(`Give these to one person. They work once, within ${ui.words.hours} hours, while this computer is online.`,'m'),D.row(copyBtn(ui.words.words,'Copy the words',done&&!lead?'k':'k o'),D.lnk('The link instead',()=>{ui.words=null;C.redraw()})));
 else lk.append(h('p',{cls:'link9 mono'},ui.link||'Getting the link\u2026'),D.row(ui.link?copyBtn(ui.link,'Copy the link',done&&!lead?'k':'k o'):null,D.lnk('Four words for one person instead',async()=>{const r=await D.ask('words',API.invite(false,24));if(r.ok&&r.words){ui.words={words:r.words,hours:r.hours||24};C.redraw()}})),D.say(`Anyone with it can join ${ui.team}, so send it privately.`,'m'));
 const Hh=narrow?yR+300:yR+170;svg.setAttribute('height',Hh);dw.style.minHeight=Hh+'px';
 /* narrow: each block under the one before; a person's strand comes down the right edge from the team's and runs
    under their name; the link's thread the same, dotted */
 if(narrow)requestAnimationFrame(()=>{let y=cz.offsetTop+cz.offsetHeight+56;const x=W-8,down=(y1,c,dash)=>`M${x} ${yS}V${y1-14}Q${x} ${y1} ${x-14} ${y1}H${dash?x-60:8}`;
  for(const f of flow){f.who.style.top=y+'px';y+=f.who.offsetHeight+10;f.paths.forEach(p=>p.setAttribute('d',down(y)));if(f.rg){f.rg.setAttribute('cx',14);f.rg.setAttribute('cy',y)}f.acts.style.top=y+18+'px';y+=18+f.acts.offsetHeight+56}
  lk.style.top=y+'px';const yl=y+14;lp.setAttribute('d',`M${x} ${yS}V${yl}`);lr.setAttribute('cx',x);lr.setAttribute('cy',yl+6);
  const H2=y+lk.offsetHeight+40;svg.setAttribute('height',H2);dw.style.minHeight=H2+'px'})}
/* an agent connected with a step left: the step, as the checks say to do it */
const stepLeft=a=>{const t=a.problems?.[0]?.todo;return t&&!/`/.test(t)?`One step left: ${t.replace(/\.$/,'')}.`:a.note||'One step left there.'};
/* the people in the team besides you, in the order they joined */
const others=()=>(ui.teamData?.people||[]).filter(p=>!p.me&&!p.removed).sort((a,b)=>(a.joined||0)-(b.joined||0));
async function connect(){const ids=(ui.agents||[]).filter(a=>a.on&&a.state==='found').map(a=>a.id);if(!ids.length){go('agents-done',{connected:[],unfinished:[]});return}
 const r=await D.ask('agents',API.connectAgents(ids,ui.service?true:null));if(r.ok&&!r.confirm)afterConnect();else C.redraw()}
async function afterConnect(){try{const c=await API.computer();ui.agents=c.agents.filter(a=>a.state!=='missing').map(a=>({...a,on:a.state!=='found'}))}catch(e){}
 const ag=ui.agents||[];go('agents-done',{connected:ag.filter(a=>a.state==='connected').map(a=>a.name),unfinished:ag.filter(a=>a.state==='unfinished').map(a=>a.name)})}
S.confirmed=(where,s)=>{if(where==='agents'&&s.state==='confirmed')afterConnect();else if(where==='agents-join'&&s.state==='confirmed'){ui.joinedAgents=true;C.redraw()}else if(where==='compare-join'&&s.state==='confirmed'){ui.compared=true;ui.cmp=null;C.redraw()}else if(where==='compare-run'&&s.state==='confirmed'){ui.cmp=null;readPeople().then(C.redraw)}else C.redraw()};
const copyBtn=(text,label,cls)=>D.btn(label,e=>{const b=e.currentTarget;navigator.clipboard?.writeText(text).then(()=>{b.textContent='Copied';C.say('Copied')},()=>{b.textContent='Select it and copy';C.say('This browser did not let the page copy. Select the text and copy it.')})},cls);
D.copyBtn=copyBtn;

/* joining: your strand goes into the team, through the computer that let it in */
/* In the team: each person a strand from the moment they joined to now, on one time line; yours comes in through the
   computer that let you in. Only what the team's member list and the computers' own answers say: when each joined,
   who let whom in, who is here now and how this computer reaches them, whose words you compared. */
function joinedTime(dw,svg,B,F,W,narrow){const t=ui.teamData,second=ui.read?.kind==='me',me=t.people.find(p=>p.me),now=Date.now(),st=HUD.state||{};
 const ps=t.people.filter(p=>!p.removed).sort((a,b)=>(a.joined||0)-(b.joined||0)),DAY=86400000;
 const t0=Math.min(...ps.map(p=>p.joined||now)),old=now-t0>DAY,from=old?Math.max(t0,now-13*DAY):t0;
 const labW=narrow?0:Math.min(420,W*.3),x0=narrow?8:40,xT=narrow?W-20:W-labW-36;
 /* a team older than a day: real time over its last 13 days. A younger one: each joining gets its own place, in order,
    with its time written under it, so a team started a minute ago is not drawn as one point */
 const joins=[...new Set(ps.map(p=>p.joined||from))].sort((a,b)=>a-b),X=old?ms=>x0+(xT-x0)*Math.max(0,Math.min(1,(ms-from)/Math.max(60000,now-from)))
  :ms=>{let i=joins.findIndex(j=>j>=ms);if(i<0)i=joins.length;const step=(xT-x0)/(joins.length+.6);return ms>=now?xT:x0+step*(i<joins.length&&joins[i]===ms?i:i-.5)};
 const top=narrow?64:56,rowH=narrow?84:74,Y=i=>top+40+i*rowH;
 /* the time line: days when the team is older than a day, else the hour it started and now */
 const ax=[];if(old){for(let d=new Date(now);d.getTime()>from;d.setDate(d.getDate()-1)){d.setHours(0,0,0,0);if(d.getTime()>from)ax.push([d.getTime(),d.toLocaleDateString('en-GB',{day:'numeric',month:'short'})])}}
 else ps.forEach((p,i)=>ax.push([p.joined||from,i===0?`${C.hm(p.joined||from)}, ${p.me?'you':p.name} started ${t.name}`:`${C.hm(p.joined)}, ${p.me?'you':p.name}`]));
 const lastY=Y(ps.length-1);
 /* the time line under the strands: when the team started (or the days), and now */
 let axEnd=-1e9;for(const[ms,l]of ax){const x=X(ms);if(x<axEnd+8||x>xT-150)continue;if(old)B.push(D.fibre(`M${x} ${top+14}V${lastY+24}`,'var(--rule)',1));const e=D.at(h('div',{cls:'ax9'},l),old?x-30:x-2,lastY+30);dw.append(e);axEnd=x+l.length*7.4}
 B.push(D.fibre(`M${xT} ${top+14}V${lastY+24}`,'var(--rule)',1.5));dw.append(D.at(h('div',{cls:'ax9 now'},`now, ${C.hm(now)}`),xT-80,lastY+30));
 ps.forEach((p,i)=>{const y=Y(i),pc=D.col(p.name),mine=p.me,onl=mine||p.machines.some(m=>m.online),xs=X(p.joined||from);
  const lastSeen=Math.max(0,...p.machines.map(m=>m.since||m.seen||0)),unknown=!onl&&!lastSeen,xe=onl||unknown?xT:X(Math.max(lastSeen,p.joined||0));
  if(mine&&!second){/* yours comes in from the left, through the computer that let you in */
   const inv=ps.findIndex(q=>q.machines.some(m=>m.name===p.machines.find(x=>x.here)?.by_machine)),yi=inv>=0?Y(inv):y,ye=narrow?top-20:top+6,xin=Math.max(x0+40,xs-Math.min(200,(xT-x0)*.25));
   const d=`M${x0} ${ye}H${xin}C${xin+(xs-xin)*.6} ${ye} ${xs-30} ${yi} ${xs} ${yi}C${xs+22} ${yi} ${xs+10} ${y} ${xs+40} ${y}H${xT}`;
   B.push(D.halo(d,10,40),D.drawIn(D.fibre(d,pc,5,{who:p.name})));F.push(D.ring(xs,yi,pc,4));
   const by=p.machines.find(x=>x.here)?.by_machine;dw.append(D.at(h('div',{cls:'ev9'},h('b',{},st.machine||'this computer'),by?` let in by ${by} at ${C.hm(p.joined)}`:` in since ${C.hm(p.joined)}`),x0,ye-30))}
  else{B.push(D.fibre(`M${xs} ${y}H${xe}`,pc,5,{dash:unknown?'1 9':D.dash(p.name),who:p.name}),C.sv('circle',{cx:xs,cy:y,r:3.5,style:`fill:${pc}`}));if(!onl&&!unknown){B.push(D.fibre(`M${xe} ${y}H${xT}`,'var(--rule)',1.5));F.push(D.ring(xe,y,pc,5))}if(unknown)F.push(D.ring(xT,y,pc,5))}
  /* at the right: the name, and what is true of them now */
  const m0=p.machines,away=m0.filter(m=>!m.online&&!m.here).length,via=m0.find(m=>m.via&&m.online);
  const line=mine?`${m0.map(m=>m.name).join(' and ')}, in since ${C.hm(p.joined)}`:[m0.length>1?`${m0.length} computers${away?`, ${away} away`:''}`:onl?'here':unknown?'not reached yet':`away since ${C.hm(lastSeen)}`,
   via?(via.via==='direct'?`reached directly${via.rtt!=null?`, ${via.rtt} ms`:''}`:`through the relay${via.rtt!=null?`, ${via.rtt} ms`:''}`):null,p.keys==='verified'?'words compared':null].filter(Boolean).join(', ');
  dw.append(D.at(h('div',{cls:'pr9'+(onl?'':' off')+(narrow?' up':'')},h('b',{},mine?'You':p.name),h('span',{},line)),narrow?x0:xT+24,narrow?y-30:y,narrow?{w:W-x0}:{w:labW}))});
 const yB=lastY+(narrow?110:90);
 /* what to do now: agents of this computer, words, a project */
 const nz=D.at(h('div',{cls:'cz'}),narrow?0:xT+24,yB,{w:narrow?W:labW+8});dw.append(nz);
 const cap=D.at(h('p',{cls:'say m cap9'},`Each line is a person, from the moment they joined ${t.name}${old?'':' today'}. An open ring is a computer that is away, or not reached yet. Nothing is shared yet: a project decides who sees whose sessions.`),0,yB,{w:narrow?W:Math.min(560,xT-40)});if(!narrow)dw.append(cap);
 const cdA=D.code('agents-join'),cdC=D.code('compare-join'),found=(ui.agents||[]).filter(a=>a.state==='found'),inv=ps.find(q=>q.machines.some(m=>m.name===me?.machines.find(x=>x.here)?.by_machine)),who=inv&&!inv.me?inv.name:null,noWin=st.window&&st.window.ok===false;
 if(cdA)nz.append(D.wcode(cdA.code,`It connects ${C.list(found.map(a=>a.name))}, found on this computer.`,()=>D.hide('agents-join')));
 else if(ui.cmp&&!cdC){nz.append(h('p',{cls:'say b'},`Compare words with ${who}, by voice or in person.`),...wordsBlock(ui.cmp,who),D.row(D.btn('They all match',async()=>{await D.ask('compare-join',API.compare(who,ui.cmp.digest))}),D.btn('They do not',()=>{ui.cmpBad=true;C.redraw()},'k o'),D.lnk('Later',()=>{ui.cmp=null;C.redraw()})),ui.cmpBad?h('div',{cls:'sure'},h('p',{},`Then someone may be in ${t.name} as ${who}, or as you. Tell ${who} another way, and give no one access until you know.`)):null);nz.dataset.k='cmp'}
 else if(cdC)nz.append(D.wcode(cdC.code,'The window shows the words and computers again.',()=>D.hide('compare-join')));
 else{const agentsBtn=found.length&&!ui.joinedAgents,cmpBtn=who&&!second&&!ui.compared&&inv.keys!=='verified';
  nz.append(D.row(agentsBtn?D.win(D.btn(found.length===1?`Connect ${found[0].name}`:'Connect your agents',async()=>{const r=await D.ask('agents-join',API.connectAgents(found.map(a=>a.id),null));if(r.ok&&!r.confirm){ui.joinedAgents=true;C.redraw()}})):null,
   cmpBtn?D.win(D.btn(`Compare words with ${who}`,async()=>{try{ui.cmp=await API.keys(who);ui.cmpBad=false;C.redraw()}catch(e){C.alert9(e.message)}},agentsBtn?'k o':'k')):null,agentsBtn||cmpBtn?null:D.btn('Make a project',()=>HUD.screens.day.newProject(),'k')),
   h('p',{cls:'say m m9t'},ui.joinedAgents?`${C.list(found.map(a=>a.name))} ${found.length===1?'is':'are'} connected. `:found.length?`${C.list(found.map(a=>a.name))} ${found.length===1?'was':'were'} found on this computer. `:'',ui.compared?`Words compared with ${who}. `:'',
    second?'Your projects let it in. ':`Ask ${C.list(ps.filter(p=>!p.me).slice(0,3).map(p=>p.name))||'someone in the team'} to add you to a project, or `,second?null:h('span',{cls:'nwr9'},D.lnk('make one',()=>HUD.screens.day.newProject()),'.')),
  D.row(D.lnk('Open the team',()=>HUD.nav.place('team'))))}
 requestAnimationFrame(()=>{const Hh=Math.max(yB+nz.offsetHeight,yB+(narrow?0:cap.offsetHeight))+40;svg.setAttribute('height',Hh);dw.style.minHeight=Hh+'px'});
 if(narrow){cap.style.position='static'}}
function joinedDraw(dw,svg,B,F,W,narrow){const k=ui.step,joining=k==='joining',second=ui.read?.kind==='me',t=ui.teamData,col=mine();
 if(!joining&&t?.people?.length){joinedTime(dw,svg,B,F,W,narrow);return}
 const bx=narrow?W*.36:W*.5,by=narrow?120:96,xm=bx+(W-bx)*(narrow?.2:.16),row=22;
 const by_=ui.by,inv=t?.people.find(p=>p.machines.some(m=>m.name===by_));
 const others=joining?[null,null,null].slice(0,Math.max(1,Math.min(3,ui.read?.computers||1))):(t?.people||[]).filter(p=>!p.me||second).map(p=>p.name);
 const team=joining?[others[0],'_',...others.slice(1)]:[inv?.name||others[0],'_',...others.filter(n=>n!==(inv?.name||others[0]))];
 team.forEach((p,i)=>{const y=by+i*row;if(p==='_')return;B.push(D.fibre(`M${bx} ${y}H${W-4}`,p?D.col(p):'var(--bar)',p?4:3,{dash:p?D.dash(p):null,who:p||undefined}));if(p)dw.append(D.at(h('div',{cls:'pn'},p),null,y,{right:W-bx+12}))});
 if(joining)dw.append(D.at(h('div',{cls:'pn'},ui.read.team+' ',h('span',{},C.plural(ui.read.computers,'computer')+' on the link')),bx,by-34));
 const y0=by-64,ye=by+row,sx=narrow?W*.12:W*.3,d=`M2 ${y0}H${sx}C${sx+(xm-sx)*.6} ${y0} ${xm-50} ${by} ${xm} ${by+3}C${xm+30} ${by+5} ${xm+30} ${ye} ${xm+70} ${ye}H${W-4}`;
 B.push(D.halo(d,10,60),joining?D.drawIn(D.fibre(d,col,5)):D.fibre(d,col,5));
 dw.append(D.at(h('div',{cls:'pn'},second?(HUD.state?.machine||'this computer'):(C.me()||ui.joinName||'you')+' ',second?null:h('span',{},'you')),null,ye,{right:W-bx+12}));
 if(joining){const Hh=by+5*row+40;svg.setAttribute('height',Hh);dw.style.minHeight=Hh+'px';return}
 const nz=D.at(h('div',{cls:'cz'}),narrow?0:bx,by+team.length*row+24,{w:narrow?W:Math.min(720,W-bx)});dw.append(nz);
 const cdA=D.code('agents-join'),cdC=D.code('compare-join'),found=(ui.agents||[]).filter(a=>a.state==='found'),who=inv?.name;
 if(cdA)nz.append(D.wcode(cdA.code,`It connects ${C.list(found.map(a=>a.name))}, found on this computer.`,()=>D.hide('agents-join')));
 else if(ui.cmp&&!cdC){nz.append(h('p',{cls:'say b'},`Compare words with ${who}, by voice or in person.`),wordsBlock(ui.cmp,who),D.row(D.btn('They all match',async()=>{await D.ask('compare-join',API.compare(who,ui.cmp.digest))}),D.btn('They do not',()=>{ui.cmpBad=true;C.redraw()},'k o'),D.lnk('Later',()=>{ui.cmp=null;C.redraw()})),ui.cmpBad?h('div',{cls:'sure'},h('p',{},`Then someone may be in ${t?.name} as ${who}, or as you. Tell ${who} another way, and give no one access until you know.`)):null);nz.dataset.k='cmp'}
 else if(cdC)nz.append(D.wcode(cdC.code,'The window shows the words and computers again.',()=>D.hide('compare-join')));
 else nz.append(D.row(found.length&&!ui.joinedAgents?D.btn('Connect your agents',async()=>{const r=await D.ask('agents-join',API.connectAgents(found.map(a=>a.id),null));if(r.ok&&!r.confirm){ui.joinedAgents=true;C.redraw()}}):null,
   who&&!second&&!ui.compared?D.btn(`Compare words with ${who}`,async()=>{try{ui.cmp=await API.keys(who);ui.cmpBad=false;C.redraw()}catch(e){C.alert9(e.message)}},found.length&&!ui.joinedAgents?'k o':'k'):null,D.lnk('Open the team',()=>HUD.nav.place('team'))),
   h('p',{cls:'say m m9t'},ui.joinedAgents?`${C.list(found.map(a=>a.name))} ${found.length===1?'is':'are'} connected. `:found.length?`${C.list(found.map(a=>a.name))} ${found.length===1?'was':'were'} found on this computer. `:'',ui.compared?`Words compared with ${who}. `:'',second?'Your projects let it in.':`Ask ${C.list((t?.people||[]).filter(p=>!p.me).slice(0,3).map(p=>p.name))||'someone in the team'} to add you to a project.`));
 const Hh=by+team.length*row+(ui.cmp?380:150);svg.setAttribute('height',Hh);dw.style.minHeight=Hh+'px'}
/* the twelve words, and both people's computers with their keys */
const wordsBlock=(K,who)=>[h('ol',{cls:'words mono','aria-label':'The twelve words'},K.words.map(w=>h('li',{},w))),h('div',{cls:'keys9'},h('div',{},h('span',{},'Yours'),h('span',{},K.mine.map(m=>h('span',{cls:'kl'},m.machine+' ',h('code',{cls:'mono'},m.key))))),h('div',{},h('span',{},`${who}\u2019s`),h('span',{},K.theirs.map(m=>h('span',{cls:'kl'},m.machine+' ',h('code',{cls:'mono'},m.key),m.compared===false&&K.theirs.some(x=>x.compared)?h('b',{},' new since you compared'):null)))))];
D.wordsBlock=wordsBlock;
S.joinedAgentsLoad=async()=>{try{readAgents(await API.computer())}catch(e){}};
const _res=S.resumed;S.resumed=async()=>{await S.joinedAgentsLoad();return _res()};
}
