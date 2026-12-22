'use strict';
/* Team: a family tree of strands. Each person is a strand that branches off the strand of whoever let them in, on the
   day they joined. A person's computers are fibres of their strand; an offline computer ends short with an open ring.
   Words you compared are a ring of your colour around the fibres of the computers you compared, and only those. A
   person taken out ends with a flat cut. "Someone new" is a dotted thread waiting at the end of the lowest strand.
   One panel at the right holds whatever is open: a person, compare words, give access, invite. */
{
const C=HUD.core,D=HUD.draw,API=HUD.api,{h}=C;
const S={};HUD.screens.team=S;
let T=null,err=null,loading=null;
const ui={panel:null,who:null,keys:null,rights:null,link:null,newLink:false,words:null,sureMachine:null,sureTeam:false,cmpBad:false,justCompared:null,give:null,given:null};
async function load(){if(loading)return loading;loading=(async()=>{try{T=await API.people();err=null;colour()}catch(e){err=e.message}finally{loading=null}C.redraw()})();return loading}
S.prime=()=>load();
S.open=o=>{ui.panel=null;ui.who=null;if(o.who)openPanel('compare',o.who);load()};
S.refresh=()=>{load();if(ui.who)loadPanel()};
S.head=()=>{const n=T?.people.filter(p=>!p.removed).length||0;const pl=h('nav',{id:'plist','aria-label':'Team'},h('button',{'aria-pressed':'true',on:()=>{ui.panel=null;C.redraw()}},h('b',{},T?.name||''),n?h('span',{},C.plural(n,'person').replace('persons','people')):null));C.$('#where').before(pl)};
S.confirmed=(where,s)=>{if(where==='compare'&&s.state==='confirmed'){ui.justCompared=ui.who;ui.panel='compared'}if(where==='me-words'&&s.state==='confirmed')ui.waitMe=true;load();if(ui.who)loadPanel();C.redraw()};

/* who let whom in, depth first, newest first: no branch crosses a strand */
function order(){const ps=T.people,ord=[],seen=new Set;const walk=p=>{if(seen.has(p.name))return;seen.add(p.name);ord.push(p);ps.filter(c=>c.by===p.name).sort((a,b)=>b.joined-a.joined).forEach(walk)};
 ps.filter(p=>!p.by||!ps.some(q=>q.name===p.by)).sort((a,b)=>a.joined-b.joined).forEach(walk);return ord}
function colour(){if(!T)return;const ord=order(),par={};for(const p of ord)if(p.by)par[p.name]=p.by;D.LOOK=D.assign(ord.map(p=>p.name),par);const m={};for(const[n,v]of Object.entries(D.LOOK))m[n]=v.c;HUD.nav.colours(m)}
/* computers: the compared ones first, so one ring can hold them */
const machines=p=>[...p.machines].sort((a,b)=>(b.compared?1:0)-(a.compared?1:0)||a.joined-b.joined);
const changed=p=>p.machines.some(m=>m.compared)&&p.machines.filter(m=>!m.compared);

function openPanel(kind,who){ui.panel=kind;ui.who=who;ui.sureMachine=null;ui.sureTeam=false;ui.cmpBad=false;ui.give=null;ui.given=null;ui.newLink=false;loadPanel();C.redraw();requestAnimationFrame(()=>C.$('#side9 h2')?.focus())}
async function loadPanel(){const w=ui.who,k=ui.panel;try{if(k==='invite'){if(!ui.link)ui.link=(await API.link(false)).link}else if(w&&w!==C.me()){const[a,b]=await Promise.all([API.keys(w).catch(()=>null),API.rights(w).catch(()=>null)]);if(ui.who!==w)return;ui.keys=a;ui.rights=b}}catch(e){C.say(e.message)}C.redraw()}
const close=()=>{ui.panel=null;ui.who=null;C.redraw();C.$('#p9 .nm')?.focus()};

S.draw=()=>{if(!T){D.mount(h('section',{id:'team'},h('p',{cls:'lead9'},err||'Reading the team\u2026')));if(!err&&!loading)load();return}
 const narrow=D.narrow(),me=C.me(),ord=order(),first=T.people.length===1,big=ord.length>12;
 const panel=!!ui.panel,focus=ui.panel==='invite'?'new':ui.who,dim=n=>panel&&focus&&n!==focus;
 const sec=h('section',{id:'team'});
 sec.append(h('p',{cls:'lead9'},first?`Only you are in ${T.name}. People who join branch off the strand of the computer that let them in.`:'Each person branches off the strand of whoever let them in. Projects decide who sees whose sessions.'));
 const dw=h('div',{id:'tdraw'});sec.append(dw);
 const W=D.width()-(narrow?32:56),Wd=panel&&!narrow?W-410:W,rightW=narrow||panel?0:300;
 const nowX=narrow?W-10:Wd-(panel?30:rightW+48),x0=narrow?10:30,t0=Math.min(...T.people.map(p=>p.joined)),now=Date.now(),span=Math.max(86400000,now-t0);
 const X=t=>x0+(nowX-x0)*(t-t0)/span;
 const svg=D.svg(Wd,10);dw.append(svg);
 /* the axis: the team's life, to today */
 const days=span/86400000,ax=first||days<2?[t0]:(narrow?[0,.5]:[0,.25,.5,.75]).map(f=>t0+f*span);
 ax.forEach((t,i)=>dw.append(D.at(h('span',{cls:'tax'+(i===0?' first':'')+(panel?' dimmed':'')},first||days<2?(D.today(t)?'Started '+C.hm(t):D.day(t)):D.day(t)),X(t),0)));
 const nw=D.at(h('span',{cls:'tax now'},'Today'),narrow?null:nowX,0);if(narrow){nw.style.right=W-nowX-4+'px';nw.style.transform='none'}dw.append(nw);
 const pitch=big?(narrow?46:54):narrow?70:104,top=big?64:narrow?70:100,full=!big&&!narrow;
 const Y={};ord.forEach((p,i)=>Y[p.name]=top+i*pitch+(ord.slice(0,i).reduce((a,q)=>a+(q.machines.length-1)*8,0)));
 const last=ord.at(-1),yLast=Y[last.name]+(last.machines.length-1)*8,yNew=yLast+(narrow?58:66),H=yNew+(narrow?40:48);
 svg.setAttribute('height',H);dw.style.height=H+'px';
 const nl=D.at(h('i',{cls:'nowl9'}),nowX,24);nl.style.height=H-24+'px';dw.append(nl);
 const back=[],front=[];
 for(const p of ord){const yy=Y[p.name],col=D.col(p.name),dash=D.dash(p.name),ms=machines(p),n=ms.length,gone=!!p.removed,op=gone?.32:dim(p.name)?.2:null;
  ms.forEach((c,i)=>{const fy=yy+i*8,w=n>1?4.5:6,end=gone?Math.min(nowX-40,X(p.removed)):(c.online?nowX-2:nowX-15);let d;
   if(i===0&&p.by){const par=T.people.find(q=>q.name===p.by),pm=par?machines(par):[],j=Math.max(0,pm.map(q=>q.joined<p.joined).lastIndexOf(true)),yp=Y[p.by]+j*8,xb=Math.max(x0,X(p.joined)-(narrow?22:48)),xa=Math.max(X(p.joined),xb+(narrow?30:44)),cv=D.curve(xb,yp,xa,fy,.5);d=`${cv}H${end}`;back.push(D.halo(cv,w+5,26))}
   else if(i===0)d=`M${X(c.joined)} ${fy}H${end}`;
   else{const xf=X(c.joined);d=`M${xf-30} ${yy}C${xf-14} ${yy} ${xf-16} ${fy} ${xf} ${fy}H${end}`}
   back.push(D.fibre(d,col,w,{op,dash,who:p.name}));
   if(!c.online&&!gone)front.push(D.ring(nowX-10,fy,col,3.6));
   if(gone)front.push(D.fibre(`M${end} ${fy-7}V${fy+7}`,col,2,{op:.6}))});
  /* words compared: a ring of your colour around the fibres of the computers you compared, never a new one */
  const nc=ms.filter(m=>m.compared).length;
  if(nc&&!gone&&p.name!==me){const x=nowX-34,cy=yy+(nc-1)*4,ry=7+(nc-1)*4+2,s1=`M${x} ${cy-ry}a6.5 ${ry} 0 1 1 0 ${2*ry}a6.5 ${ry} 0 1 1 0 ${-2*ry}`;
   front.push(D.halo(s1,7));const a=D.fibre(s1,D.col(me),2.8,{op:dim(p.name)?.2:null,cls:'cmp9'});a.dataset.ring=p.name;a.dataset.fibres=String(nc);front.push(ui.justCompared===p.name?D.drawIn(a):a)}}
 /* someone new: a dotted thread from the lowest strand, waiting */
 {const x1=nowX-(narrow?110:150),d=`${D.curve(x1,yLast,nowX-(narrow?40:60),yNew,.5)}H${nowX-16}`,on=focus==='new';back.push(D.fibre(d,on?D.col(me):'var(--dot)',on?3:2.4,{dash:'1 6',op:panel&&!on?.3:null}));front.push(D.ring(nowX-10,yNew,on?D.col(me):'var(--dot)'))}
 /* another computer of yours, waiting for it to join with the words */
 if(T.pending_me){const ya=Y[me]+8,fy=ya+12,xa=nowX-210,d=`${D.curve(xa,ya,nowX-120,fy)}H${nowX-20}`;back.push(D.fibre(d,D.col(me),3,{dash:'1 7'}));front.push(D.ring(nowX-14,fy,D.col(me)))}
 svg.append(...back,...front);
 /* labels: one anchor, just after the branch, above the strand */
 const labels=[];
 for(const p of ord){const yy=Y[p.name],mine=p.name===me,gone=!!p.removed;
  const nm=h('button',{cls:'nm'+(gone?' off':'')+(big||narrow?' sm':''),'aria-expanded':String(ui.who===p.name&&panel),'data-k':'nm:'+p.name,on:()=>mine?HUD.nav.place('computer'):gone?null:openPanel(p.machines.some(m=>m.compared)||p.name===me?'person':'person',p.name)},mine?'You':p.name);
  nm.style.setProperty('--who',D.col(p.name));if(gone)nm.disabled=true;
  const line=full?h('p',{},mine?(first?`since ${C.hm(p.joined)} today`:`since ${D.day(p.joined)}, started ${T.name}`.replace(', started '+T.name,p.by?'':', started '+T.name)):gone?`taken out ${D.when(p.removed)}`:'since '+D.day(p.joined)):null;
  const L=h('div',{cls:'lb9'+(dim(p.name)?' dimmed':'')},nm,line);if(D.LOOK[p.name]?.pat)L.append(h('span',{cls:'pat9'},D.swatch(p.name,30)));
  dw.append(L);labels.push([L,p.by?X(p.joined)+8:x0-2,yy-(full?52:big?27:28)])}
 const nn=h('div',{cls:'lb9 new'+(panel&&focus!=='new'?' dimmed':'')},h('button',{cls:'nm off'+(big||narrow?' sm':''),'aria-expanded':String(ui.panel==='invite'),on:()=>openPanel('invite',null)},'Someone new'));dw.append(nn);
 requestAnimationFrame(()=>{for(const[L,lx,ly]of labels){L.style.left=lx+'px';L.style.top=ly+'px';const over=lx+L.offsetWidth-(nowX-8);if(over>0)L.style.left=Math.max(0,lx-over)+'px'}nn.style.top=yNew-14+'px';nn.style.left=Math.max(0,nowX-(narrow?40:60)-12-nn.offsetWidth)+'px'});
 for(const[L,lx,ly]of labels){L.style.left=lx+'px';L.style.top=ly+'px'}nn.style.top=yNew-14+'px';nn.style.left=Math.max(0,nowX-(narrow?200:220))+'px';
 /* what is true now, with the one action that matters */
 const status=p=>{const mine=p.name===me,on=p.machines.some(c=>c.online),ch=changed(p);
  if(mine){const off=p.machines.filter(c=>!c.online&&!c.here);const pm=T.pending_me;
   if(pm)return[h('b',{},'Waiting for your other computer'),h('span',{},`Type ${pm.words} there within ${pm.hours} hours. This computer must stay online.`)];
   if(ui.meJoined)return[h('span',{cls:'fadein'},`${ui.meJoined} is in. Your projects count it as yours.`),D.btn('This computer',()=>HUD.nav.place('computer'),'k o s')];
   return[h('span',{},off.length?`${C.list(off.map(c=>c.name))} offline since ${C.hm(Math.min(...off.map(c=>c.since||now)))}.`:`Here, on ${p.machines.find(c=>c.here)?.name||'this computer'}.`),D.btn('This computer',()=>HUD.nav.place('computer'),'k o s')]}
  if(p.removed)return[h('span',{},`Taken out at ${D.when(p.removed)}. ${p.name}\u2019s computers no longer reach yours.`)];
  if(ch&&ch.length)return[h('b',{},`${C.list(ch.map(c=>c.name))} ${ch.length===1?'is':'are'} new since you compared.`),D.btn('Compare again',()=>openPanel('compare',p.name),'k s')];
  if(ui.justCompared===p.name)return[h('span',{cls:'fadein'},'Online. Words compared just now.')];
  const st=on?'Online.':`Offline since ${C.hm(Math.max(...p.machines.map(c=>c.since||0)))}.`;
  if(!p.machines.some(c=>c.compared))return big?[h('span',{},st+' Words not compared.')]:[h('span',{},st+' Words not compared.'),D.btn('Compare words',()=>openPanel('compare',p.name),'k o s')];
  return[h('span',{},st+' Words compared.')]};
 if(!panel&&!narrow){for(const p of ord){const r=D.at(h('div',{cls:'rt9'+(big?' sm':'')},...status(p)),nowX+40,Y[p.name]+(p.machines.length-1)*4,{w:rightW});dw.append(r)}
  dw.append(D.at(h('div',{cls:'rt9'},D.btn('Invite someone',()=>openPanel('invite',null),first?'k s':'k o s')),nowX+40,yNew))}
 if(narrow&&!panel){const ul=h('ul',{cls:'tl9','aria-label':'People'});sec.append(ul);
  for(const p of ord)ul.append(h('li',{},D.swatch(p.name),h('div',{},h('b',{},p.name===me?'You':p.name),...status(p))));
  const s=D.svg(26,10);s.append(D.fibre('M2 5H24','var(--dot)',2.4,{dash:'1 6'}));ul.append(h('li',{},s,h('div',{},h('b',{},'Someone new'),D.btn('Invite someone',()=>openPanel('invite',null),first?'k s':'k o s'))))}
 const side=panel?sidePanel():null;
 D.mount(sec,side);
 if(side&&!narrow)document.body.classList.add('side9on');else document.body.classList.remove('side9on');
 if(ui.justCompared)setTimeout(()=>{ui.justCompared=null},2000)};

/* ---------- the panel ---------- */
function sidePanel(){const k=ui.panel,w=ui.who,p=T.people.find(q=>q.name===w),S9=[];
 const top=(t,as)=>{S9.push(h('button',{cls:'shut',on:close},'Close'),h('h2',{tabindex:-1},t));if(as)S9.push(h('p',{cls:'as'},as))};
 const since=p?`since ${D.day(p.joined)}${p.by?', let in by '+(p.by===C.me()?'you':p.by):''}`:'';
 if(k==='invite'){top('Invite someone','Whoever joins sees names and computers. Projects decide the rest.');
  S9.push(h('h3',{},'The team link'),h('p',{cls:'link9 mono'},ui.link||'Getting the link\u2026'));
  if(ui.newLink)S9.push(D.done('This is the new link. The old one stopped working; everyone already in stays.'));
  S9.push(D.row(ui.link?D.copyBtn(ui.link,'Copy the link','k'):null,ui.newLink?null:D.lnk('Make a new link',async()=>{const r=await D.ask('link',API.link(true));if(r.ok&&r.link){ui.link=r.link;ui.newLink=true;C.redraw()}})),D.say('Anyone with it can join. Send it privately.','m'));
  S9.push(h('h3',{},'Four words for one person'));
  if(ui.words)S9.push(h('p',{cls:'code9b w mono'},ui.words.words),D.say(`They work once, within ${ui.words.hours} hours, while this computer is online.`,'m'),D.row(D.copyBtn(ui.words.words,'Copy the words','k')));
  else S9.push(D.row(D.btn('Make four words',async()=>{const r=await D.ask('words',API.invite(false,24));if(r.ok&&r.words){ui.words={words:r.words,hours:r.hours||24};C.redraw()}},'k o')));
  S9.push(h('h3',{},'Another computer of yours'));const cd=D.code('me-words');
  if(cd)S9.push(D.wcode(cd.code,'These words let a computer in as you, so Huddle asks first. Nothing is made yet.',()=>D.hide('me-words')));
  else if(T.pending_me)S9.push(h('p',{cls:'code9b w mono'},T.pending_me.words),D.say(`Type them on your other computer within ${T.pending_me.hours} hours. This computer must stay online.`,'m'));
  else S9.push(D.row(D.btn('Make the words',async()=>{const r=await D.ask('me-words',API.invite(true,24));if(r.ok&&!r.confirm)load()},'k o')))}
 else if(k==='compare'||k==='compared'){top(`Compare words with ${w}`,'By voice or in person.');const K=ui.keys,cd=D.code('compare');
  if(k==='compared')S9.push(D.done(`Compared. ${w}\u2019s computers count as checked here.`),D.say(`On this computer only. ${w} does the same on their page.`,'m'),D.row(D.btn('Close',close,'k o')));
  else if(cd)S9.push(D.wcode(cd.code,'The window shows the words and computers again. Check them once more there.',()=>D.hide('compare')));
  else if(!K)S9.push(D.say('Reading the words\u2026','m'));
  else{S9.push(...D.wordsBlock(K,w),D.say(`Read them to ${w} and listen to ${w}\u2019s. Both of you must see the same computers.`,'m'));
   if(ui.noWin)S9.push(D.bad('Huddle could not open its window, so nothing was recorded.'),D.say(ui.noWin,'m'),D.say(`In a terminal on this computer, the same check is: huddle verify ${w}`,'m mono'));
   S9.push(D.row(D.btn('They all match',async()=>{ui.noWin=null;const r=await D.ask('compare',API.compare(w));if(!r.ok&&r.why==='no-window'){ui.noWin=r.error;C.redraw()}else if(r.ok&&!r.confirm){S.confirmed('compare',{state:'confirmed'})}}),D.btn('They do not',()=>{ui.cmpBad=true;C.redraw()},'k o')));
   if(ui.cmpBad)S9.push(h('div',{cls:'sure'},h('p',{},`Then someone may be in ${T.name} as ${w}, or as you. Give ${w} nothing until you know. If ${w} does not know one of these computers, take it out.`),D.row(...(p?.machines||[]).map(m=>D.btn(`Take out ${m.name}`,()=>{ui.panel='person';ui.sureMachine=m.name;C.redraw()},'k o')))))}}
 else if(k==='give'){top(w,since);giveBlock(S9,w)}
 else if(k==='person'&&p){top(w,since);
  S9.push(h('h3',{},'Computers'),h('ul',{cls:'pc9'},machines(p).map(m=>pcRow(p,m))));
  const ch=changed(p);if(ch&&ch.length)S9.push(D.say(`If ${w} did not add ${C.list(ch.map(c=>c.name))}, take ${ch.length===1?'it':'them'} out.`,'m'),D.row(D.btn('Compare again',()=>openPanel('compare',w))));
  else if(!p.machines.some(m=>m.compared))S9.push(D.row(D.btn('Compare words',()=>openPanel('compare',w),'k o')));
  else S9.push(D.row(D.lnk('Forget the compared words',async()=>{const r=await D.ask('forget',API.forget(w));if(r.ok)load()})));
  rights(S9,w);
  if(ui.sureTeam)S9.push(D.sure(`Take ${w} out of ${T.name}?`,`${w}\u2019s computers stop reaching yours and ${w} leaves every project. To come back ${w} needs the team link, so make a new one if ${w} has it.`,`Take ${w} out`,async()=>{const r=await D.ask('remove',API.removeFromTeam(w,null));if(r.ok){ui.sureTeam=false;close();load()}},`Keep ${w}`,()=>{ui.sureTeam=false;C.redraw()}));
  else S9.push(h('div',{cls:'mt3'},D.lnk(`Take ${w} out of ${T.name}`,()=>{ui.sureTeam=true;C.redraw()})))}
 const nar=D.narrow(),a=h('aside',{id:'side9','aria-label':'Details'},...S9);if(nar)requestAnimationFrame(()=>a.scrollIntoView({block:'start',behavior:'auto'}));return a}
function pcRow(p,m){const col=D.col(p.name),s=D.svg(30,12);s.append(D.fibre(m.online?'M2 6H28':'M2 6H18',col,5,{dash:D.dash(p.name)}));if(!m.online)s.append(D.ring(24,6,col,3.6));
 const t=[m.online?`Online${m.via?', '+m.via:''}.`:`Offline since ${C.hm(m.since)}.`,m.compared?' Compared.':p.machines.some(x=>x.compared)?' New since you compared.':''].join('');
 const li=h('li',{},s,h('div',{},h('b',{},m.name),h('span',{cls:!m.compared&&p.machines.some(x=>x.compared)?'w':''},t)));
 if(ui.sureMachine===m.name)return h('li',{cls:'sure9'},D.sure(`Take ${m.name} out of ${T.name}?`,`It stops reaching your computers and leaves every project. It can come back only with the link or four words.`,`Take ${m.name} out`,async()=>{const r=await D.ask('remove',API.removeFromTeam(p.name,m.name));if(r.ok){ui.sureMachine=null;load()}},'Keep it',()=>{ui.sureMachine=null;C.redraw()}));
 li.append(D.lnk('Take out',()=>{ui.sureMachine=m.name;C.redraw()},{'aria-label':`Take ${m.name} out`}));return li}
const RW={'watch-full':'Watch your sessions in full','drive':'Drive when you let them','approve':'Approve commands'},RG={'watch-full':'Watch in full','drive':'Drive when they let you','approve':'Approve commands'};
function rights(S9,w){const R=ui.rights;S9.push(h('h3',{},`${w} may, in your sessions`));if(!R){S9.push(D.say('Reading\u2026','m'));return}
 S9.push(R.gave.length?h('ul',{cls:'l9'},R.gave.map(g=>h('li',{},h('div',{},h('b',{},RW[g.right]||g.right),h('span',{},`${g.session?g.session:g.project}, until ${D.when(g.until)}${g.pending?`. ${w} learns it when back.`:''}`)),D.lnk('Take back',async()=>{const r=await D.ask('revoke',API.revoke(g.grant));if(r.ok)loadPanel()},{'aria-label':`Take back: ${RW[g.right]}`})))):D.say('Nothing.','m'));
 S9.push(D.row(R.projects?.length?D.lnk(`Give ${w} more`,()=>{ui.panel='give';ui.give=null;C.redraw()}):D.say(`You share no project with ${w}, so there is nothing to give.`,'m'),R.gave.length>1?D.lnk('Take back everything',async()=>{const r=await D.ask('revoke-all',API.revokeAll(w));if(r.ok)loadPanel()}):null));
 if(R.got.length)S9.push(h('h3',{},`You may, in ${w}\u2019s sessions`),h('ul',{cls:'l9'},R.got.map(g=>h('li',{},h('div',{},h('b',{},RG[g.right]||g.right),h('span',{},`${g.session||g.project}, until ${D.when(g.until)}`)),D.lnk('Drop',async()=>{const r=await D.ask('drop',API.drop(g.grant));if(r.ok)loadPanel()},{'aria-label':`Drop: ${RG[g.right]}`})))));
 if(R.waiting?.length)S9.push(h('h3',{},`Waiting for ${w}`),...R.waiting.map(x=>D.say(x.text,'m')));
 const P={accept:'delivered to your agents',hold:'held for you',refuse:'refused'},pol=R.inbound||'hold',def=R.inbound_default||'hold';
 S9.push(h('h3',{},`Messages from ${w}\u2019s agents`),h('p',{cls:'say'},'They are ',D.pick(P[pol],[['accept',P.accept],['hold',P.hold],['refuse',P.refuse]],async v=>{const r=await D.ask('inbound:'+w,API.inbound(w,v));if(r.ok)loadPanel();else C.redraw()},`Messages from ${w}\u2019s agents`),pol===def?', as for everyone.':'.'));
 const cd=D.code('inbound:'+w);if(cd)S9.push(D.wcode(cd.code,`Delivered means ${w}\u2019s agents reach yours without asking you first.`,()=>D.hide('inbound:'+w)))}
function giveBlock(S9,w){const R=ui.rights;if(!R){S9.push(D.say('Reading\u2026','m'));return}
 const max=R.max_hours||8,g=ui.give||(ui.give={right:'watch-full',project:R.projects[0],session:null,hours:1});
 const RT={'watch-full':'watch in full','approve':'approve commands','drive':'drive when you allow it'},sess=(R.sessions||[]).filter(s=>s.project===g.project);
 const lens=[...new Set([1,4,max].filter(x=>x<=max))].map(x=>[x,x===max?`${C.plural(x,'hour')}, the longest you allow`:C.plural(x,'hour')]);
 S9.push(h('h3',{},`${w} may, in your sessions`),R.gave.length?h('ul',{cls:'l9'},R.gave.map(x=>h('li',{},h('div',{},h('b',{},RW[x.right]),h('span',{},`${x.session||x.project}, until ${D.when(x.until)}`))))):D.say('Nothing yet.','m'));
 S9.push(h('h3',{},`Give ${w} more`));const cd=D.code('give');
 if(cd)S9.push(h('p',{cls:'give'},'Let ',w,' ',h('b',{},RT[g.right]),' in ',h('b',{},g.project),', ',h('b',{},g.session||'every session'),', for ',h('b',{},C.plural(g.hours,'hour')),'.'),D.wcode(cd.code,`The window says what ${w} may do, where, and until when.`,()=>D.hide('give')));
 else if(ui.given)S9.push(D.done(ui.given),D.row(D.lnk('Back',()=>{ui.panel='person';ui.given=null;loadPanel()})));
 else S9.push(h('p',{cls:'give'},'Let ',w,' ',D.pick(RT[g.right],Object.entries(RT),v=>{g.right=v;C.redraw()},'What'),' in ',D.pick(g.project,R.projects,v=>{g.project=v;g.session=null;C.redraw()},'Project'),', ',D.pick(g.session||'every session',[[null,'every session'],...sess.map(s=>[s.label,s.label+' only'])],v=>{g.session=v;C.redraw()},'Sessions'),', for ',D.pick(C.plural(g.hours,'hour'),lens,v=>{g.hours=v;C.redraw()},'How long'),'.'),
  D.row(D.btn('Give',async()=>{const r=await D.ask('give',API.grant(w,g.right,g.project,g.hours*60,g.session));if(r.ok&&!r.confirm){ui.given=r.said||'Given.';C.redraw()}})),D.say('Huddle asks in its window first. Taking it back works at once.','m'))}
S.confirmedGive=()=>{};
const _c=S.confirmed;S.confirmed=(where,s)=>{if(where==='give'&&s.state==='confirmed'){ui.given=s.message||'Given.'}if(where==='me-words'&&s.state==='confirmed'){ui.panel='invite'}_c(where,s)};
}
