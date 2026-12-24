/* =================================================================== THIS COMPUTER
   One screen at 1440x900 with nothing open: the agents feeding this computer's strand, the four settings people
   change, one line of health, and the rare things behind "Less often". */
function computer(){
 const k=K,narrow=innerWidth<900,firstDay=k==='computer-first';
 const sec=h('section',{id:'comp'});root.append(sec);
 sec.append(h('h1',{cls:'lede c'},'alice-laptop'),h('p',{cls:'lead9'},`This computer${OS==='mac'?', a Mac':''}, in acme as alice. Key `,h('span',{cls:'mono'},KEYS['alice-laptop']),'. Huddle starts in the background when you log in.'));
 const grid=h('div',{cls:'cgrid'});sec.append(grid);
 const L=h('div',{cls:'c9l'}),R=h('div',{cls:'c9r'});grid.append(L,R);
 L.append(agentsDraw(k,firstDay));
 /* the settings people change */
 R.append(h('h2',{cls:'h9'},'How Huddle behaves here'));
 const sent=(...b)=>h('p',{cls:'sent2'},...b);
 const raise=k==='setting-raise',saved=k==='setting-saved';
 R.append(...[sent('Messages from teammates\u2019 agents to yours are ',pick(raise?'delivered':saved?'refused':firstDay?'delivered':'held for you',['delivered','held for you','refused'],o=>go(o==='delivered'?'setting-raise':o==='refused'?'setting-saved':'computer')),'.',firstDay||raise?null:' eli\u2019s are delivered.',saved?h('span',{cls:'did9 blk'},'Saved. Sharing less applies at once.'):null),
  raise?wcode('B3VW','Delivered means teammates\u2019 agents reach yours without asking you first.',()=>go('computer'),()=>go('computer')):null].filter(Boolean));
 R.append(sent('Teammates see ',pick('the last folder and the branch',['the last folder and the branch','the full path']),' of where your sessions run.'));
 if(k==='folders')R.append(folders());
 else R.append(sent('Sessions in ',h('span',{cls:'mono'},'~/personal'),' stay off the network. ',lnk('Change',()=>go('folders'))));
 R.append(sent('Access you give lasts at most ',h('input',{cls:'num9',value:'8','aria-label':'hours'}),' hours.'));
 /* health in one line, unless something waits */
 R.append(h('h2',{cls:'h9',css:'margin-top:34px'},'Health'));
 R.append(healthLine(k));
 /* the rare things, out of the way */
 const less=h('div',{cls:'less9'},h('h2',{cls:'h9'},'Less often'),
  h('p',{},lnk('Network, storage'+(OS==='mac'?' and the menu bar':''),()=>go('more')),lnk('The record of approvals',()=>go('record')),lnk('Leave acme',()=>go('leave')),lnk('Take Huddle off this computer',()=>go('uninstall'))));
 R.append(less);
 if(k==='leave')less.append(h('div',{cls:'sure','data-scrollto':1,css:'margin-top:16px'},h('p',{},h('b',{},'Leave acme on this computer?'),' Teammates stop seeing alice-laptop and its sessions. alice-studio stays in acme. To come back here you need the link or four words.'),h('div',{cls:'row9',css:'margin-top:0'},btn('Leave acme',()=>go('left')),btn('Stay',()=>go('computer'),'k o'))));
 if(k==='uninstall')less.append(h('div',{cls:'sure','data-scrollto':1,css:'margin-top:16px'},h('p',{},h('b',{},'Take Huddle off this computer?'),' Huddle comes out of Claude Code and Codex and no longer starts when you log in. This page closes. Your team stays on this computer: set Huddle up again and it is back as it was.'),h('div',{cls:'row9',css:'margin-top:0'},btn('Take Huddle off',e=>{e.target.closest('.sure').replaceWith(h('p',{cls:'say did9',css:'margin-top:12px'},'Prototype: here the page closes.'))}),btn('Keep it',()=>go('computer'),'k o'))));
 if(/^(more|setting-restart|relay-test|relay-unset|history-clear)$/.test(k))sec.append(moreSec(k));
 if(/^record/.test(k))sec.append(recordSec(k));
 if(k==='health-all')sec.append(healthAll());
}

/* the agents on this computer, each a thread on the Team clock: its sessions here over 13 days and today. The threads
   meet where this computer is. A problem Huddle found is a black bar on the thread, at the time it happened. */
const CC_HIST={9:['09:20','17:10'],10:['08:50','18:30'],11:['09:40','13:00'],13:['10:30','12:00'],14:['08:30','17:50'],15:['09:10','18:20'],16:['10:00','16:00'],17:['09:00','17:30'],18:['09:30','12:40'],21:['08:40','17:20']};
function agentsDraw(k,firstDay){
 const narrow=innerWidth<900,box=h('div',{cls:'agd'}),prob=k==='health-problems';
 const A=[{n:'Claude Code',st:'on',hist:firstDay?{}:CC_HIST,today:firstDay?[]:[['09:00',null,RT.turns],['10:02','11:38'],['12:10',null]],from:firstDay?'14:20':null,stop:prob?'11:02':null,
   t:firstDay?'Connected at 14:20. No session yet.':prob?'Sessions on 11 of the last 14 days. None reached Huddle since 11:02.':'Sessions on 11 of the last 14 days. Teammates in your projects see them.'},
  {n:'Codex',st:'half',fromDay:[16,'15:10'],t:'Connected on 16 Dec. No Codex session has reached Huddle since. If you have run Codex, type /hooks there and trust Huddle\u2019s two entries.'},
  {n:'Gemini CLI',st:k==='agent-connect'?'conn':'found'},{n:'opencode',st:'found'}];
 requestAnimationFrame(()=>{
  const Lw=box.clientWidth,nameW=narrow?0:150,knot=narrow?Lw-14:Lw-26,xe=knot-(narrow?50:86);
  const c=clock9(nameW,xe,{t0:'08:00',hist:narrow?.3:.4});
  const svg=sv('svg',{width:Lw,height:10,'aria-hidden':'true',class:'tm-ink'});box.append(svg);
  const gB=sv('g',{}),gM=sv('g',{}),gT=sv('g',{});svg.append(gB,gM,gT);
  if(!firstDay)axis9(box,c,0);else box.append(h('span',{cls:'tm-t now',css:`left:${c.nowX}px;top:0`},'14:20'));
  let y=narrow?62:58;const joins=[];
  for(const a of A){
   const nameY=narrow?y:y,ty=narrow?y+30:y;
   const nm=h('div',{cls:'agn',css:`left:0;top:${nameY-13}px`},h('b',{cls:a.st==='found'?'off':''},a.n));box.append(nm);
   let below=ty+18;
   if(a.st==='on'){const from=a.from?c.X(a.from):undefined;thread9(gM,c,ty,{col:C(ME),SW:5.5,HW:7.5,hist:a.hist,today:a.today,from,stop:a.stop?c.X(a.stop):null});joins.push([ty,!a.stop]);
    if(a.stop){const xs=c.X(a.stop);gT.append(sv('rect',{x:xs-2.5,y:ty-10,width:5,height:20,rx:2.5,class:'tm-blk'}))}
    if(a.from)gT.append(sv('circle',{cx:c.X(a.from),cy:ty,r:3.2,style:`fill:${C(ME)}`}))}
   if(a.st==='half'){const xf=c.XD(...a.fromDay);thread9(gM,c,ty,{col:C(ME),from:xf,to:c.nowX-6});gT.append(sv('circle',{cx:xf,cy:ty,r:3.2,style:`fill:${C(ME)}`}),ring(c.nowX,ty,C(ME),4.6))}
   if(a.st==='conn'){thread9(gM,c,ty,{col:'var(--bar)',from:c.X('14:20')-60,to:c.nowX-6,hair:1.25});gT.append(ring(c.nowX,ty,C(ME),4.6))}
   if(a.st==='found'){nm.append(h('span',{cls:'agx'},'Found here. ',lnk('Connect',()=>go('agent-connect'))));below=nameY+44}
   if(a.t){const tp=h('p',{cls:'agt'+(a.st==='half'?' w':''),css:`left:${c.x0}px;top:${ty+12}px;width:${Math.min(560,xe-c.x0)}px`},a.t);box.append(tp);below=ty+12+tp.offsetHeight}
   if(a.st==='conn'){const cc=h('div',{cls:'agc',css:`left:${c.x0}px;top:${ty+14}px;width:${Math.min(narrow?Lw:xe-c.x0,620)}px`},
     h('ul',{cls:'chg'},h('li',{},h('code',{},'~/.gemini/settings.json'),h('span',{},'adds Huddle\u2019s tools and hooks')),h('li',{},h('code',{},'Gemini CLI'),h('span',{},'runs Huddle only in folders it trusts: type /permissions trust there'))),
     wcode('H2MZ','Once connected, teammates in your projects see Gemini CLI\u2019s sessions and can write to them.',()=>go('computer'),()=>go('computer')));box.append(cc);below=ty+14+cc.offsetHeight}
   y=below+(narrow?34:30)+(a.st==='found'?0:6);
  }
  /* where the connected agents meet: this computer */
  const yB=Math.max(y-10,joins.length?joins[joins.length-1][0]+60:y);
  for(const[yy,on]of joins){const d=`M${c.nowX} ${yy}C${c.nowX+40} ${yy} ${knot-40} ${yB} ${knot} ${yB}`;gM.append(sv('path',{d,class:'tm-halo'}),fibre(d,on?C(ME):'var(--life)',on?3:1.5))}
  gT.append(sv('circle',{cx:knot,cy:yB,r:5,style:`fill:${C(ME)}`}));
  lines9(gB,c,22,yB+8);
  box.append(h('div',{cls:'agk',css:`right:${Lw-knot-6}px;top:${yB+14}px`},h('b',{},'alice-laptop'),h('span',{},'this computer')));
  const nf=h('p',{cls:'agt',css:`left:0;top:${yB+60}px;width:${Math.min(Lw,640)}px`},'Not found here: Command Code, Grok CLI, Cursor, ZCode Desktop, Antigravity, Copilot CLI, pi, DeepSeek Harness, Reason, Hermes.');box.append(nf);
  svg.setAttribute('height',yB+20);box.style.height=(yB+60+nf.offsetHeight+20)+'px';
 });
 return box;
}

function folders(){
 const b=h('div',{cls:'fold9'});
 b.append(h('p',{cls:'sent2'},'Sessions in these folders stay off the network:'));
 const row=(f)=>h('p',{cls:'fl'},h('span',{cls:'mono'},f),' ',lnk('Put it back',e=>{e.target.replaceWith(wcode('F4LD','Sessions in '+f+' would show to teammates in your projects again.',()=>go('folders'),()=>go('computer')))}));
 b.append(row('~/personal'));
 b.append(h('p',{cls:'sent2',css:'margin-top:14px'},'Keep another folder off. Folders your sessions ran in:'));
 const sel9=h('div',{cls:'opts9 big'},['~/code/payments','~/code/storefront','~/notes'].map(f=>h('button',{cls:'mono','aria-pressed':'false',on:e=>{$$('button',sel9).forEach(x=>x.setAttribute('aria-pressed',String(x===e.target)));inp.value=f}},f)));
 const inp=h('input',{cls:'f9 sm mono',placeholder:'or type the folder\u2019s full path','aria-label':'Folder',css:'max-width:420px;margin-top:10px'});
 b.append(sel9,inp,h('div',{cls:'row9'},btn('Keep it off',e=>{e.target.parentNode.replaceWith(h('p',{cls:'say did9'},'Saved. Huddle starts again to apply it; this page comes back by itself.'))},'k s'),lnk('Done',()=>go('computer'))));
 return b;
}

const OKS=[['Huddle runs in the background','It starts when you log in.'],['Claude Code has Huddle','Tools and hooks in place.'],['Codex has Huddle','Tools and hooks written. No Codex session has reached Huddle yet.'],['This computer reaches bob-mbp','Directly.'],['This computer reaches carol-linux','Through the relay.'],['The record of approvals checks out','Every signature good.'],['Windows can open here','For codes and approvals.']];
function healthLine(k){
 const b=h('div',{});
 if(k==='health-run'){const s=sv('svg',{width:300,height:20,class:'hstrand'});s.append(fibre('M3 10H150',C(ME),5),fibre('M150 10H297','var(--life)',1.5));
  b.append(s,h('p',{cls:'sent2'},'Checking, 6 of 12. Now: can this computer reach dana-desktop?'));return b}
 if(k==='health-problems'){
  b.append(h('p',{cls:'sent2'},'Checked 14:21. One problem waits for you.'),
   h('div',{cls:'tm-wait hw9'},h('p',{},'Claude Code lost Huddle\u2019s hooks at 11:02. Something rewrote ~/.claude/settings.json. Until they are back, its sessions do not reach teammates and the rules for tool calls do not hold there.'),btn('Put them back',e=>{e.target.parentNode.replaceWith(wcode('T8KD','Putting them back lets teammates in your projects reach Claude Code again.',()=>go('health-problems'),()=>go('computer')))},'k s')),
   h('p',{cls:'sent2 m'},'dana-desktop did not answer; it is offline since 11:40, so that says nothing about the network. Everything else works. ',lnk('See every check',()=>go('health-all'))));return b}
 b.append(h('p',{cls:'sent2'},'Checked 14:02. Everything works. ',lnk('Check again',()=>go('health-run'))),h('p',{cls:'sent2',css:'margin-top:6px'},lnk('See every check',()=>go('health-all')),' ',proto('problems',()=>go('health-problems'))));
 return b;
}
function healthAll(){
 const s=h('section',{cls:'sec9','data-scrollto':1},h('h2',{cls:'h9b'},'Every check'),h('p',{cls:'lead9'},'Checked 14:02.'));
 s.append(h('ul',{cls:'hl9'},OKS.map(([a,b])=>h('li',{},h('i'),h('div',{},h('b',{},a),h('span',{},b))))));
 s.append(h('p',{cls:'sent2',css:'margin-top:22px'},'Try to reach ',pick('bob',['bob','carol','dana','eli']),' now. ',lnk('Try',e=>{e.target.replaceWith(h('span',{cls:'did9'},'Reached bob-mbp directly and bob-studio through the relay.'))})));
 s.append(h('p',{cls:'sent2'},lnk('Save the report',e=>{e.target.replaceWith(h('span',{cls:'did9'},'Saved as huddle-report.txt in Downloads. Read it before you send it to anyone.'))})));
 return s;
}

/* the rare settings, as sentences, each group beside a drawing of what it changes: how far back this computer keeps
   each thing, and how this computer reaches each teammate's computer right now */
function moreSec(k){
 const s=h('section',{cls:'sec9 more9','data-scrollto':1},h('h2',{cls:'h9b'},'Less often'));
 const sent=(...b)=>h('p',{cls:'sent2'},...b),grp9=t=>h('h3',{cls:'h9',css:'margin-top:30px'},t);
 const row=(L,R)=>{const r=h('div',{cls:'mrow'},h('div',{},...L),h('div',{cls:'mdraw'},R||''));s.append(r);return r};
 row([grp9('What teammates see'),
  sent('Claude Code sessions started without Huddle are ',pick('not shown',['not shown','shown']),' to teammates.'),
  sent('What your sessions do, the tools and files but never the text, is ',pick('shown',['shown','not recorded']),' to people who may see the session.'),
  sent('Huddle ',pick('looks',['looks','does not look']),' for teammates on this local network.')]);
 const hc=k==='history-clear';
 const dA=h('input',{cls:'num9',value:'14','aria-label':'days'}),dT=h('input',{cls:'num9',value:'30','aria-label':'days'});
 const keep=h('div',{cls:'keep9'});
 const drawKeep=()=>{keep.replaceChildren();const W=Math.max(280,Math.min(620,keep.getBoundingClientRect().width||420)),B=60,xs=8,xe=W-8,X=d=>xs+(B-d)/B*(xe-xs);keep.style.height='210px';
  const svg=sv('svg',{width:W,height:200,'aria-hidden':'true',class:'tm-ink',style:'position:relative'});keep.append(svg);
  const T=[['What sessions did',+dA.value||0,'shared as times, tools and files'],['Turns you were in',hc?0:+dT.value||0,hc?'nothing kept now':'212 MB, this computer only'],['The record of approvals',50,'since 2 Nov, never trimmed']];
  T.forEach(([t,d,x],i)=>{const y=56+i*50,xd=X(Math.min(d,B));
   svg.append(fibre(`M${xs} ${y}H${xe}`,'var(--life)',1.25));if(d>0)svg.append(fibre(`M${xd} ${y}H${xe}`,C(ME),5));
   if(d>0&&d<B)svg.append(sv('line',{x1:xd,x2:xd,y1:y-9,y2:y+9,class:'tm-cut'}));
   const kl=h('span',{cls:'kl',css:`left:${Math.max(0,d>0?xd:xe)}px;top:${y-30}px`},h('b',{},t),' ',x);keep.append(kl);requestAnimationFrame(()=>{if(kl.offsetLeft+kl.offsetWidth>W){kl.style.left='auto';kl.style.right=(keep.clientWidth-xe)+'px'}})});
  [[60,'23 Oct'],[44,'8 Nov'],[30,'22 Nov']].forEach(([d,t])=>keep.append(h('span',{cls:'tm-t'+(d===60?' st':''),css:`left:${X(d)}px;top:0`},t)));keep.append(h('span',{cls:'tm-t en now',css:`left:${xe}px;top:0`},'Today'));
  svg.append(sv('line',{x1:xe,x2:xe,y1:20,y2:190,class:'tm-now'}));
 };
 dA.oninput=dT.oninput=drawKeep;
 row([grp9('What this computer keeps'),
  sent('What sessions did: ',dA,' days, at most ',h('input',{cls:'num9 w',value:'50000','aria-label':'events'}),' events. Two sessions are changing the same file when they touch it within ',h('input',{cls:'num9',value:'120','aria-label':'minutes'}),' minutes.'),
  sent('The turns of sessions you were in: ',dT,' days, on this computer only. ',hc?null:lnk('Delete them now',()=>go('history-clear'))),
  hc?h('div',{cls:'sure',css:'max-width:640px'},h('p',{},h('b',{},'Delete the turns of every session you were in, from this computer?'),' Copies on teammates\u2019 computers stay.'),h('div',{cls:'row9',css:'margin-top:0'},btn('Delete them',e=>{e.target.closest('.sure').replaceWith(h('p',{cls:'say did9'},'Deleted. Nothing is kept now.'))}),btn('Keep them',()=>go('more'),'k o'))):null],keep);
 setTimeout(drawKeep,30);
 const rs=k==='setting-restart',un=k==='relay-unset';
 const net=h('div',{cls:'net9'});
 const drawNet=()=>{net.replaceChildren();const W=Math.max(300,Math.min(620,net.getBoundingClientRect().width||420)),xn=W-210,xr=xn*.55;
  const L=[['bob-mbp','bob','direct'],['eli-laptop','eli','direct'],['bob-studio','bob','relay'],['carol-linux','carol','relay'],['dana-desktop','dana','off']];
  const P=34,y0=20+(L.length-1)*P/2,Hn=un?20+L.length*P:20+L.length*P+46;net.style.height=(Hn+10)+'px';
  const svg=sv('svg',{width:W,height:Hn,'aria-hidden':'true',class:'tm-ink'});net.append(svg);
  /* the relay is somewhere else: below the computers, and the ways through it go down to it and back up */
  const yR=20+L.length*P;
  L.forEach(([pc,p,via],i)=>{const y=20+i*P;
   if(via==='off')svg.append(fibre(settle9(70,y0,xn-14,y),'var(--life)',1.25),ring(xn-8,y,C(p),4));
   else if(via==='direct')svg.append(fibre(settle9(70,y0,xn,y),C(p),2.4));
   /* no relay chosen: the way to that computer stops at a cut, and Huddle says so */
   else if(un)svg.append(fibre(settle9(70,y0,xn-18,y),'var(--life)',1.25),sv('line',{x1:xn-12,x2:xn-12,y1:y-8,y2:y+8,class:'tm-cut'}));
   else svg.append(fibre(settle9(70,y0,xr,yR),C(p),2.4),fibre(settle9(xr,yR,xn,y),C(p),2.4));
   net.append(h('span',{cls:'kl',css:`left:${xn+12}px;top:${y-9}px`},h('b',{},pc),' ',via==='off'?'offline':via==='relay'?(un?'cannot connect':'through the relay'):'directly'))});
  if(!un)svg.append(sv('circle',{cx:xr,cy:yR,r:6,class:'tm-ring',style:'stroke:var(--mid)'}));
  svg.append(sv('circle',{cx:70,cy:y0,r:5,style:`fill:${C(ME)}`}));
  if(!un)net.append(h('span',{cls:'kl',css:`left:${xr-70}px;top:${yR+10}px;width:140px;text-align:center`},h('span',{cls:'mono'},'relay.acme.dev')));
  net.append(h('span',{cls:'kl',css:`left:0;top:${y0+12}px`},h('b',{},'alice-laptop')));
 };
 setTimeout(drawNet,30);
 const okMark=()=>{const m=sv('svg',{width:34,height:14,'aria-hidden':'true',class:'ra9m'});m.append(fibre('M2 7H26',C(ME),3),sv('circle',{cx:28,cy:7,r:4,style:`fill:${C(ME)}`}));return m};
 const ask=relayAsk({ctx:'more',choice:rs?'pc':null,onPick:x=>go(x==='pc'?'setting-restart':x==='own'?'relay-test':'more'),
  extra:rs?h('div',{},wcode('R7FE','Every computer in acme will go through alice-laptop when it cannot reach another directly.',()=>go('more'),e=>{e.target.closest('.wc').replaceWith(restartLine())})):null});
 row([grp9('Network'),
  un?h('div',{cls:'tm-wait',css:'margin:4px 0 8px'},h('p',{},'acme has no relay yet. It was started before Huddle asked, so bob-studio and carol-linux, which cannot reach this computer directly, do not connect now.')):null,
  un||rs?h('div',{},h('p',{cls:'sent2'},un?'Choose how acme\u2019s computers connect when they cannot reach each other directly. A relay sees which computers connect and when, never what they say. Huddle uses no public relay.':'Use another way for the whole team:'),ask):
  sent('When two computers cannot reach each other directly, they go through ',pick('our own server, relay.acme.dev',['our own server, relay.acme.dev','one of our computers','none'],o=>go(o==='one of our computers'?'setting-restart':o==='none'?'relay-unset':'more')),'. This is for the whole team. ',k==='relay-test'?null:lnk('Test it',()=>go('relay-test'))),
  k==='relay-test'?h('p',{cls:'ra9r',css:'margin:-4px 0 14px'},okMark(),h('span',{},h('b',{},'This computer reached relay.acme.dev in 38 ms,'),' and bob-studio through it.')):null,
  sent('Teammates reach this computer on ',pick('any free port',['any free port','port 41641']),'. A debug log is ',pick('not written',['not written','written']),'.')],net);
 if(OS==='mac')row([grp9('This Mac'),sent('Huddle shows in the menu bar: ',pick('yes',['yes','no']),'.')]);
 s.append(h('p',{cls:'about9'},'Huddle 0.1.0. Type: Host Grotesk and Spline Sans Mono, SIL Open Font License 1.1. ',lnk('Read the licence',()=>{})));
 return s;
}
function restartLine(){
 const s=sv('svg',{width:260,height:20,class:'hstrand'});s.append(fibre('M3 10H110',C(ME),5),fibre('M150 10H257',C(ME),5,{op:.35}));
 return h('div',{css:'margin-top:12px'},s,h('p',{cls:'say',css:'font-weight:600'},'Huddle is starting again to use the new relay.'),h('p',{cls:'say m'},'This page comes back by itself. Everyone in acme switches to it.'))
}

/* the signed record of approvals on this computer, read in the page */
function recordSec(k){
 const s=h('section',{cls:'sec9','data-scrollto':1},h('h2',{cls:'h9b'},'The record of approvals'),
  h('p',{cls:'lead9'},'Every request asked and answered on this computer, each signed.'));
 if(k==='record-check'){
  s.append(h('h3',{cls:'h9',css:'margin-top:26px'},'Check a copy someone sent you'),h('p',{cls:'sent2'},h('span',{cls:'mono'},'dana-approvals.json'),' ',lnk('Choose another file',()=>{})));
  s.append(h('p',{cls:'sent2 did9'},'It checks out.'),h('ul',{cls:'hl9'},
   h('li',{},h('i'),h('div',{},h('b',{},'The chain is whole'),h('span',{},'48 requests, 21 Nov to 20 Dec. None is missing or changed.'))),
   h('li',{},h('i'),h('div',{},h('b',{},'Every signature is good'),h('span',{},'Answers are signed by dana-desktop and bob-mbp, keys this computer knows and compared.'))),
   h('li',{},h('i'),h('div',{},h('b',{},'It is a record of acme'),h('span',{},'The team it names is the team this computer is in.')))));
  s.append(h('p',{cls:'say m',css:'margin-top:12px'},'The check runs on this computer. Nothing is sent.'),h('div',{cls:'row9'},lnk('Back to the record',()=>go('record'))));
  return s}
 /* the whole record as one thread since 2 Nov: it swells with the requests of each day. The days shown below are inked */
 const N=[0,1,0,3,4,2,0,0,2,3,1,4,5,0,0,3,2,4,1,2,0,0,5,3,2,4,3,0,0,1,2,3,3,2,0,0,4,5,3,2,4,0,0,2,3,5,4,3,0,4,4],tot=N.reduce((a,b)=>a+b,0);
 const strip=h('div',{cls:'rec-strip'});s.append(strip);
 setTimeout(()=>{const W=Math.min(980,strip.getBoundingClientRect().width||900),X=d=>6+d/(N.length-1)*(W-12),y=34;
  const pts=[];for(let x=6;x<=W-6;x+=1.5){const d=(x-6)/(W-12)*(N.length-1);let w=1.25;N.forEach((n,i)=>{if(n)w=Math.max(w,1.25+n*1.5*Math.exp(-(((d-i)*1.5)**2)))});pts.push({x,y,w})}
  const svg=sv('svg',{width:W,height:56,'aria-hidden':'true',class:'tm-ink',style:'position:relative'});strip.append(svg);
  const cut=X(N.length-2.5);svg.append(sv('path',{d:ribbon9(pts.filter(q=>q.x<cut)),style:'fill:var(--bar)',class:'tm-s'}),sv('path',{d:ribbon9(pts.filter(q=>q.x>=cut)),style:`fill:${C(ME)}`,class:'tm-s'}));
  [[0,day(0),'st'],[14,day(14),''],[28,day(28),''],[42,day(42),''],[N.length-1,'Today','en now']].filter(([d])=>d===0||d===N.length-1||W-X(d)>110).forEach(([d,t,c])=>strip.append(h('span',{cls:'tm-t '+c,css:`left:${X(d)}px;top:0`},t)));
 },30);
 s.append(h('p',{cls:'sent2',css:'margin-top:14px'},`${tot} requests since 2 Nov. Showing `,pick('today and yesterday',['today and yesterday','this week','everything since 2 Nov']),', inked above.'));
 /* each request: a line from the agent that asked, in its person's colour, to the answer. A dot in the colour of who said yes;
    a cut where someone refused; an open ring where no one answered in time */
 const E=[['Today',[['14:11','dana','alice','dana\u2019s Codex in refund-emails','git push origin refunds','Yes, from you'],['13:52','alice','dana','Your Claude in retry-timeouts','cargo test --all','Yes, from dana'],['12:40','bob',null,'bob\u2019s Claude in rate-limits','rm -rf target/','Refused by you: \u201cUse cargo clean.\u201d'],['10:05','alice','bob','Your Claude in error-pages','edit src/text.rs','Yes, from bob']]],
  ['Yesterday',[['17:20','eli','alice','eli\u2019s Claude in faster-ci','git push origin ci-cache','Yes, from you'],['15:02','alice','','Your Claude in charge-states','npm publish','No answer in 5 minutes: refused']]]];
 for(const[d,rows]of E){s.append(h('h3',{cls:'h9',css:'margin-top:26px'},d));
  const ul=h('ul',{cls:'rec9'});s.append(ul);
  for(const[t,who,by,where,cmd,ans]of rows){const st=sv('svg',{width:60,height:22,'aria-hidden':'true'});
   st.append(fibre('M3 11H40',C(who),2.4));
   if(by)st.append(sv('circle',{cx:47,cy:11,r:5,style:`fill:${C(by)}`}));else if(by===null)st.append(sv('line',{x1:45,x2:45,y1:3,y2:19,class:'tm-cut'}));else st.append(ring(47,11,'var(--mid)',4.5));
   ul.append(h('li',{},h('span',{cls:'t'},t),st,h('div',{},h('span',{},where),h('code',{},cmd)),h('span',{cls:/Refused|refused/.test(ans)?'a no':'a'},ans)))}}
 s.append(h('div',{cls:'row9',css:'margin-top:22px'},btn('Save a copy',e=>{e.target.textContent='Saved in Downloads'},'k o s'),btn('Save a copy without commands and paths',e=>{e.target.textContent='Saved in Downloads'},'k o s'),lnk('Check a copy someone sent you',()=>go('record-check'))));
 return s;
}
