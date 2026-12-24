'use strict';
/* Team, gathered: the screen. The words at the top say who is with whom and what waits for you; the drawing
   (gather.js) shows it; the names at the right say what is true of each person now. One panel at the right holds
   whatever is open. In the page this is team.js: model() reads Huddle into M, say() and lede() write the words. */
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,G=HUD.gather,{h}=C,hm=C.hm;
const S={};HUD.team2=S;
const ui={panel:null,who:null,state:null,flash:null,find:'',sure:null,done:null,given:null};
S.ui=ui;
const since=ms=>{if(!ms)return'';const d=Math.round((K.midnight(Date.now())-K.midnight(ms))/86400000);return d<=0?hm(ms):d===1?`yesterday ${hm(ms)}`:d<7?new Date(ms).toLocaleDateString('en-GB',{weekday:'long'}):D.day(ms)};
const sinceDay=ms=>{const d=Math.round((K.midnight(Date.now())-K.midnight(ms))/86400000);return d<=0?hm(ms):d===1?'yesterday':d<7?new Date(ms).toLocaleDateString('en-GB',{weekday:'long'}):D.day(ms)};
/* a session's or person's name never breaks at its hyphen */
const nob=t=>String(t).split(/(\S*-\S*)/).map((x,i)=>i%2?h('span',{cls:'nob'},x):x);
const capital=s=>s.replace(/^./,c=>c.toUpperCase());
const NUM=['No','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve'];
const num=n=>n<13?NUM[n].toLowerCase():String(n);

/* ---------- what is true of each person now: one phrase beside the name, at most one line under it ---------- */
function say(M,p){const me=C.me(),r=M.ropes.find(x=>x.members.some(m=>m.name===p.name&&!m.left)&&x.end==null),live=p.solos.filter(s=>s.end==null);
 const ms=p.machines||[],newc=ms.filter(m=>m.compared===false),anyC=ms.some(m=>m.compared);
 const wordsLine=p.me||M.people.length>8?null:newc.length&&anyC?null:!anyC?['Words not compared.',['Compare words',()=>open('compare',p.name)]]:null;
 let d,dt,x=null,xl=null,x2=false;
 if(p.removed)return{d:`taken out ${since(p.removed)}`,dt:'taken out',x:`${p.name}\u2019s computers no longer reach yours.`};
 if(r){let drv=r.host,at=r.start;for(const[t,n]of r.drive)if(t<=M.now&&n!==drv){drv=n;at=t}else if(t<=M.now&&n===drv&&t===r.start)at=t;
  const m=r.members.find(q=>q.name===p.name);
  if(drv===p.name&&p.name!==r.host){d=`drives since ${hm(at)}`;dt='drives';if(r.until?.[p.name])x=`May drive until ${hm(r.until[p.name])}.`}
  else if(p.name===r.host){d=drv===p.name?(p.me?'host and drive':'hosts and drives'):(p.me?'host':'hosts');dt=d;if(p.me&&drv!==p.name)d=`host, ${drv} drives`}
  else{d=`${m.watch?'watches':'in it'} since ${hm(m.joined)}`;dt=m.watch?'watches':'in it'}}
 else if(live.length){/* in a big team the strand and its label say it: the name stands alone */const L=live[live.length-1];d=M.people.length>8?'':`alone since ${hm(L.start)}`;dt=M.people.length>8?'':'alone';if(!d)return{d,dt,x:null,aria:`${p.name}, alone in ${L.label} since ${hm(L.start)}`}}
 else if(!p.online){d=p.last?`away since ${since(p.last)}`:'away';dt=p.last?`away ${sinceDay(p.last)}`:'away';const off=ms.filter(m=>!m.online);x=off.length===1?`${off[0].name} is offline.`:null;if(p.last&&Date.now()-p.last>3*86400000){x=`Last seen ${D.day(p.last)}, ${hm(p.last)}.`}}
 else if(p.solos.length){const s=p.solos[p.solos.length-1];d=M.people.length>8?'':`here, ${s.label} ended ${hm(s.end)}`;dt=M.people.length>8?'':'here';if(!d)return{d,dt,x:null,aria:`${p.name}, here, ${s.label} ended ${hm(s.end)}`}}
 else{d=p.me?(M.people.length===1?`started ${M.name} at ${hm(p.joined)}`:'here'):'here';dt='here';
  if(M.young){const dw=sinceDay(p.joined),when=dw===hm(p.joined)?'':dw==='yesterday'?'yesterday ':'on '+dw+' ';d=p.me?`started ${M.name} ${when}at ${hm(p.joined)}`:`joined ${when}at ${hm(p.joined)}`}}
 if(!x&&wordsLine){x=wordsLine[0];xl=wordsLine[1]}
 if(p.me&&!r&&!live.length&&!p.solos.length&&M.young)x=p.hist.some(Boolean)?'Nothing in a project with anyone yet.':'No session has reached Huddle yet.';
 return{d,dt,x,xl,x2,aria:`${p.me?'You':p.name}, ${d}`}}

/* ---------- the sentence at the top: who is with whom; black for what concerns you ---------- */
function lede(M){const me=C.me(),ps=M.people.filter(p=>!p.me&&!p.removed);
 if(!ps.length)return[`Only you are in ${M.name}.`,' The people you invite show here, one strand each.'];
 const mine=M.ropes.find(r=>r.end==null&&r.members.some(m=>m.name===me&&!m.left));
 const black=[],grey=[];
 if(mine){const w=mine.members.filter(m=>m.name!==me&&!m.left).map(m=>m.name);black.push(`${C.list(w)} ${w.length===1?'is':'are'} in ${mine.label} with you.`)}
 for(const r of M.ropes)if(r!==mine&&r.end==null){const w=r.members.filter(m=>!m.left).map(m=>m.name);grey.push(`${C.list(w)} are in ${r.label}.`)}
 const alone=ps.filter(p=>p.solos.some(s=>s.end==null)&&!M.ropes.some(r=>r.members.some(m=>m.name===p.name)));
 if(alone.length===1)grey.push(`${alone[0].name} works alone in ${alone[0].solos.find(s=>s.end==null).label}.`);
 else if(alone.length>1&&alone.length<=2)grey.push(`${C.list(alone.map(p=>p.name))} work alone.`);
 else if(alone.length>2)grey.push(`${capital(num(alone.length))} more work alone in your projects.`);
 const away=ps.filter(p=>!p.online&&p.last&&p.last>=K.midnight(M.now)).sort((a,b)=>b.last-a.last)[0];
 if(away&&M.people.length<=8)grey.push(`${away.name} has been away since ${hm(away.last)}.`);
 const long=ps.filter(p=>!p.online&&p.last&&p.last<K.midnight(M.now)-86400000).sort((a,b)=>a.last-b.last)[0];
 if(long&&M.people.length<=8){const d=Math.round((K.midnight(M.now)-K.midnight(long.last))/86400000);grey.push(d>=6&&d<=8?`${long.name} has been away for a week.`:`${long.name} has been away since ${sinceDay(long.last)}.`)}
 if(!black.length&&M.young){const b=ps[0],dw=sinceDay(b.joined),when=dw===hm(b.joined)?'today':dw==='yesterday'?'yesterday':'on '+dw;const mine=M.people.find(p=>p.me);
  if(ps.length===1)return[`${b.name} joined ${M.name} ${when} at ${hm(b.joined)}.`,mine.hist.some(Boolean)?` Your session yesterday was in no project ${b.name} is in, so ${b.name} saw none of it.`:` Neither of you has a session in Huddle yet.`]}
 if(!black.length){const here=ps.filter(p=>p.online).length;black.push(grey.shift()||(here?'Nobody else works in your projects right now.':'Everyone else is away.'))}
 return[black.join(' '),grey.length?' '+grey.join(' '):'']}

/* ---------- what waits for you ---------- */
function waits(M){return(M.waits||[]).filter(w=>!(w.kind==='held'&&ui.passedHeld)&&!(w.kind==='new-computer'&&ui.compared===w.who)).map(w=>{
 if(w.kind==='held')return{t:`${w.who}\u2019s ${w.agent} wrote to ${w.where} at ${hm(w.at)}. It is held for you.`,b:'Read it',go:()=>open('held',w.who)};
 if(w.kind==='new-computer')return{t:`${w.machine} is new since you compared words with ${w.who}.`,b:'Compare again',go:()=>open('compare',w.who)};
 return{t:w.t,b:w.b,go:w.go||(()=>{})}})}

/* ---------- the screen ---------- */
S.draw=M=>{const me=C.me(),W=D.width()-(D.narrow()?32:56),narrow=D.narrow(),tiny=D.width()<560,panel=!!ui.panel,Wd=panel&&!narrow?W-410:W;
 D.setTeam(M.people.map(p=>({name:p.name,joined:p.joined,by:p.by})));
 for(const p of M.people)p.say=say(M,p);
 const sec=h('section',{id:'team',cls:'tg-team'+(ui.flash?' tg-'+ui.flash:'')}),L=lede(M),WT=waits(M);
 const top=h('div',{cls:'tm-top'+(panel&&!narrow?' tm-col':'')});sec.append(top);
 top.append(h('h1',{cls:'tm-lede',tabindex:'-1'},nob(L[0]),h('span',{},nob(L[1]))));
 if(WT.length)top.append(h('div',{cls:'tm-waits',role:'region','aria-label':'Waits for you'},WT.map((w,i)=>h('div',{cls:'tm-wait'},h('p',{},w.t),D.btn(w.b,w.go,i?'k o s':'k s')))));
 if(!HUD.state.window.ok)sec.append(D.winNote());
 const big=M.people.length>8,alone=M.people.filter(p=>!p.removed).length===1;
 const acts=h('div',{cls:'tm-acts'+(narrow||panel?' nar':'')},big?D.field('sm tm-find','Find a person',{placeholder:'Find a person',value:ui.find,input:v=>{ui.find=v;mark()}}):null,alone?null:D.lnk('Invite someone',()=>open('invite')),D.lnk('This computer',()=>{}));
 const side=panel?sidePanel(M):null;
 D.mount(sec,side);
 if(side&&!narrow)document.body.classList.add('side9on');else document.body.classList.remove('side9on');
 /* the room under the words: a small team's drawing grows into it */
 const room=Math.round(innerHeight-top.getBoundingClientRect().bottom-(narrow?110:150));
 const groups=G.order(M,me),young=M.young&&!M.ropes.length;
 /* a young team's clock is today's, as everyone's: who came before today enters from its left edge */
 const t0=undefined,nRows=groups.filter(g=>g.kind!=='quiet').reduce((n,g)=>n+g.names.length,0);
 const Gr=G.draw(M,{width:Wd,narrow,tiny,panel,focus:ui.who,who:ui.flashWho,groups,room:alone?Math.min(room,tiny?120:300):room,t0,extra:alone?1:0,asks:!narrow&&!panel&&nRows<=3,onName:n=>n===me?null:open('person',n),onSession:()=>{},flash:ui.flash});
 if(!narrow&&!panel){D.at(acts,Gr.nameX,0);Gr.stage.querySelector('.tm-axis').append(acts)}else if(!panel)sec.append(acts);
 sec.append(Gr.stage);
 if(ui.flashWho)Gr.stage.querySelector(`.tm-r[data-who="${CSS.escape(ui.flashWho)}"]`)?.classList.add(ui.flash==='out'?'tg-leave':'tg-arrive');
 if(young)firstDays(M,Gr,alone,narrow,tiny);
 if(panel){Gr.stage.classList.add('tm-dim');
  /* keep bright what the panel is about: a person's strand, or the held message and both its ends */
  const keep=ui.panel==='held'?['dana']:ui.who?[ui.who]:[];
  for(const e of Gr.svg.querySelectorAll('[data-who]'))if(keep.includes(e.dataset.who))e.classList.add('keep');
  if(ui.panel==='held'){for(const e of Gr.svg.querySelectorAll('.tm-msg,.tm-blk,.tm-halo'))if(!e.dataset.msg||e.dataset.msg==='m1')e.classList.add('keep');Gr.stage.querySelector('.tm-r[data-who="dana"]')?.classList.add('keep')}}if(ui.who)Gr.stage.querySelector(`.tm-r[data-who="${CSS.escape(ui.who)}"]`)?.classList.add('keep');
 /* people with nothing in your projects today: their names, and nothing else */
 const Q=groups.filter(g=>g.kind==='quiet');
 if(Q.length){const box=h('div',{cls:'tg-quiet'});box.style.maxWidth=(narrow?Wd:Gr.nowX)+'px';
  for(const g of Q){const ps=g.names.map(n=>M.people.find(p=>p.name===n));
   const p=h('p',{},h('b',{},g.head==='here'?`Here, with nothing in your projects today (${ps.length}): `:`Away (${ps.length}): `));
   ps.forEach((x,i)=>{const b=h('button',{cls:'tg-qn'+(g.head==='away'?' off':''),'data-who':x.name,on:()=>open('person',x.name)},x.name);b.style.setProperty('--who',D.col(x.name));const tail=(g.head==='away'?' since '+sinceDay(x.last):'')+(i<ps.length-1?', ':'.');p.append(h('span',{cls:'tg-nw'},b,h('span',{cls:'tg-qs'},tail)),' ')});box.append(p)}
  sec.append(box)}
 if(!M.young&&!narrow&&!panel)sec.append(h('p',{cls:'tm-key'},'Left of the line, the 13 days before today: a bead where someone worked in a project you share, your colour under it where you were in one session together. Today, people in one session lie together in one rope; the thick strand drove.'));
 Gr.place();mark();
 return Gr};
/* find a person: everyone else steps back */
function mark(){const q=ui.find.trim().toLowerCase();for(const r of document.querySelectorAll('#team [data-who]'))r.classList.toggle('tm-miss',!!q&&!r.dataset.who.toLowerCase().includes(q));
 document.querySelector('#team .tm-ink')?.classList.toggle('tg-findon',!!q)}

/* two people with no session yet: where their strands would meet, an open ring, and the one step that gets them there */
function firstDays(M,Gr,alone,narrow,tiny){const me=C.me(),ps=M.people.filter(p=>!p.removed),{sv}=C;
 let ya=Gr.Y[me],ym,other=alone?null:ps.find(p=>!p.me);const yb=other?Gr.Y[other.name]:null;ym=alone?ya+Gr.P:(ya+yb)/2;
 const nx=alone?h('div',{cls:'tg-next'},D.row(D.btn('Copy the team link',()=>{HUD.core.say('The team link is copied.')},'k'),D.lnk('Four words for one person',()=>open('invite'))))
  :h('div',{cls:'tg-next'},D.row(D.btn(`Make a project with ${other.name}`,()=>{},'k'),D.lnk(`Use one you have`,()=>{},{"aria-label":`Add ${other.name} to a project you have`})));
 if(narrow){/* no room beside the ring: the step stands under the drawing, the ring still where the strands meet */nx.classList.add('flow');Gr.stage.after(nx)}
 else{nx.style.width=(Gr.stage.clientWidth-Gr.nameX)+'px';Gr.stage.append(nx);
  /* the step sits clear of the words of both names: under yours, over theirs; the ring moves to the button's middle */
  const hh=nx.offsetHeight,bh=nx.querySelector('button')?.offsetHeight||hh;let above=-1e9,below=1e9;
  for(const e of Gr.stage.children){if(e===nx||e.tagName==='svg'||e.offsetLeft<Gr.nameX-4)continue;const t=e.offsetTop,b=t+e.offsetHeight;if(t<ym)above=Math.max(above,b);else below=Math.min(below,t)}
  let top=Math.max(ym-bh/2,above+14);if(below<1e9)top=Math.min(top,below-hh-14);D.at(nx,Gr.nameX,top);ym=top+bh/2}
 const xr=Gr.nowX+(Gr.endX-Gr.nowX)*.62;
 if(alone)/* the next person: a grey hair leaves your strand at now and ends in an open ring on the row their strand will have */
  Gr.gHair.append(sv('path',{d:`M${Gr.nowX} ${ya}C${Gr.nowX+22} ${ya} ${xr-26} ${ym} ${xr-5} ${ym}`,class:'tm-hair tg-maybe'}));
 else/* where your two strands would meet: the open ring of a project neither of you has made */
  for(const[n,y]of[[me,ya],[other.name,yb]])Gr.gHair.append(sv('path',{d:`M${Gr.nowX} ${y}C${Gr.nowX+22} ${y} ${xr-26} ${ym} ${xr-5} ${ym}`,class:'tm-hair tg-lean',style:`stroke:${D.col(n)}`}));
 Gr.gTop.append(sv('circle',{cx:xr,cy:ym,r:tiny?4.4:5.2,class:'tm-ring tg-next-ring'}))}


function open(kind,who){ui.panel=kind;ui.who=who||null;ui.sure=null;ui.done=null;HUD.redraw()}
S.open=open;
function close(){ui.panel=null;ui.who=null;HUD.redraw()}

/* ---------- the panel ---------- */
function sidePanel(M){const k=ui.panel,w=ui.who,p=M.people.find(q=>q.name===w),out=[],me=C.me();
 const top=(t,as)=>{out.push(h('button',{cls:'shut',on:close},'Close'),h('h2',{tabindex:-1},t));if(as)out.push(h('p',{cls:'as'},as))};
 const inSince=p?`In ${M.name} since ${D.day(p.joined)}. ${p.by===me?'You':p.by} let ${w} in.`:'';
 if(k==='person'&&p){top(w,inSince);
  const r=M.ropes.find(x=>x.members.some(m=>m.name===w));
  if(r){const m=r.members.find(q=>q.name===w);out.push(h('p',{cls:'tm-pl'},`In ${r.label} with you since ${hm(m.joined)}${p.say.d.startsWith('drives')?`, and ${p.say.d}`:''}.${r.until?.[w]?` May drive until ${hm(r.until[w])}.`:''}`))}
  else out.push(h('p',{cls:'tm-pl'},capital(p.say.d)+'.'));
  out.push(h('h3',{},'The last 13 days, in your projects'));const box=h('div',{cls:'strip9'});out.push(box);requestAnimationFrame(()=>box.append(HUD.teamdraw.strip({...p,solos:p.solos},Math.max(200,box.clientWidth||330),M.now)));
  const nd=p.hist.filter(Boolean).length,nt=p.tog.filter(Boolean).length;
  out.push(D.say(nd?`${w} worked in your projects on ${nd} of the 13 days${nt?`, and was in one session with you on ${nt}. There your colour runs under ${w}\u2019s`:''}.`:`Nothing of ${w}\u2019s in your projects in these 13 days.`,'m'));
  out.push(h('h3',{},'Computers'),h('ul',{cls:'pc9'},p.machines.map(m=>{const s=D.svg(30,12);s.append(D.fibre(m.online?'M2 6H28':'M2 6H18',D.col(w),5));if(!m.online)s.append(D.ring(24,6,D.col(w),3.6));
   const anyC=p.machines.some(x=>x.compared);const t=(m.online?'Online.':`Offline since ${since(m.seen)}.`)+(m.compared?' Words compared.':anyC?` Let in on ${D.day(m.joined)}, by `:' Words not compared.');
   const tl=m.compared===false&&anyC?[t,h('span',{cls:'tg-keep'},m.by_machine),'. Words not compared yet.']:[t];
   return h('li',{},s,h('div',{},h('b',{},m.name),h('span',{cls:m.compared===false&&anyC?'w':''},...tl)),D.lnk('Take out',()=>{},{'aria-label':`Take ${m.name} out`}))})));
  const newc=p.machines.filter(m=>m.compared===false&&p.machines.some(x=>x.compared));
  if(newc.length)out.push(D.row(D.btn('Compare again',()=>open('compare',w),'k s')));
  out.push(h('h3',{},`${w} may, in your sessions`),r&&r.until?.[w]?h('ul',{cls:'l9'},h('li',{},h('div',{},h('b',{},'Drive your sessions when you let them'),h('span',{},`retry-timeouts, until ${hm(r.until[w])}`)),D.lnk('Take back',()=>{}))):D.say('Nothing.','m'),D.row(D.lnk(`Give ${w} more`,()=>{})));
  if(ui.sure==='out')out.push(D.sure(`Take ${w} out of ${M.name}?`,`${w}\u2019s computers stop reaching yours and ${w} leaves every project. To come back ${w} needs the team link, so make a new one if ${w} has it.`,`Take ${w} out`,()=>{HUD.go('removed')},`Keep ${w}`,()=>{ui.sure=null;HUD.redraw()}));
  else out.push(h('div',{cls:'mt3'},D.lnk(`Take ${w} out of ${M.name}`,()=>{ui.sure='out';HUD.redraw()})))}
 else if(k==='held'){const m=M.msgs.find(x=>x.held);top('A message held for you',`${m.who}\u2019s Codex wrote to your Claude Code in retry-timeouts at ${hm(m.at)}, from refund-emails.`);
  out.push(h('div',{cls:'held9'},m.text));
  if(ui.done)out.push(D.done(ui.done),D.row(D.btn('Close',close,'k o s')));
  else out.push(D.say('Held until you pass it on. Your Claude Code has not seen it.','m'),D.row(D.btn('Pass it on',()=>{ui.passedHeld=true;m.passed=true;ui.done=`Passed on at ${hm(Date.now())}. Your Claude Code in retry-timeouts has it now.`;ui.flash='passed';HUD.redraw()},'k'),D.btn('Refuse',()=>{ui.passedHeld=true;m.passed=true;m.refused=true;ui.done='Refused. dana\u2019s Codex was told, and your Claude Code never saw it.';HUD.redraw()},'k o')))}
 else if(k==='compare'){const cd=C.CODES.get('compare');top(`Compare words with ${w}`,'By voice or in person, not in a chat.');
  if(ui.done){out.push(D.done(ui.done),D.say(`On this computer only. ${w} does the same on their page.`,'m'),D.row(D.btn('Close',close,'k o s'),D.lnk('Forget the compared words',()=>{ui.done=null;HUD.redraw()})))}
  else if(cd)out.push(D.wcode(cd.code,'The window shows the words and computers again. Check them once more there.',()=>{C.CODES.delete('compare');HUD.redraw()}));
  else{const words=['orbit','maple','quiet','harbor','velvet','tunnel','copper','meadow','signal','cactus','ember','lantern'];
   out.push(h('ol',{cls:'words'},words.map((x,i)=>h('li',{},h('i',{},String(i+1)),x))),h('p',{cls:'say m'},`Read them to ${w} and listen to ${w}\u2019s. Both of you must see the same computers: alice-laptop and alice-studio for you; ${p.machines.map(m=>m.name).join(' and ')} for ${w}.`),
    D.row(D.win(D.btn('They all match',()=>{C.showCode('compare','K7QM')},'k')),D.btn('They do not',()=>{},'k o')))}}
 else if(k==='invite'){top('Invite someone','Whoever joins sees names and computers. Projects decide the rest.');
  out.push(h('h3',{},'The team link'),h('p',{cls:'link9 mono'},'hd1-7Kq2mXv9RtLw4ZpN0aYc3HsB8eJdUf6GkQi1oVxM5nTbCr2WyEgA9lPsDh4Kj'),D.row(D.btn('Copy the link',()=>{},'k'),D.lnk('Make a new link',()=>{})),D.say('Anyone with it can join. Send it privately.','m'),
   h('h3',{},'Four words for one person'),D.row(D.btn('Make four words',()=>{},'k o')),D.say('They work once, within 24 hours, while this computer is online.','m'))}
 const a=h('aside',{id:'side9','aria-label':'Details'},...out);return a}
}
