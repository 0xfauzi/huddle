'use strict';
/* Writing to one session or many, with files, as an answer; all held messages at once; a message shown on this
   person's screen. The idea: your strand comes down from the line under what you write and forks to every session
   that would get it; each branch ends, before you send, in what will happen there, and after, in what did.
   Made of the page's own parts: draw.js (fibre, ring, curve, drawIn, pick, wcode, sure, win), clock.js, page.css.
   For write.js: the state S and the four routes are the messages lane's (GET /api/write/to, POST /api/write/check,
   /api/write/send, /api/write/held); here they are answered from data.js. */
{
const C=HUD.core,D=HUD.draw,{h,sv}=C,SM=HUD.sample;
const M={};HUD.msg=M;
const WORDS=['no','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'];
const words=n=>WORDS[n]||String(n),cap=t=>String(t).replace(/^./,c=>c.toUpperCase());
const me=()=>C.me();
const whose=p=>p===me()?'your':p+'\u2019s';
const Who=p=>p===me()?'You':p;
const kb=n=>n<1024?`${n} bytes`:`${Math.ceil(n/1024)} KB`;

/* ---------- what will happen, and what did: one mark and one sentence for each session ----------
   mark: 'join' (your thread joins their strand: given), 'on' (it joins, and an open ring waits on the joint: there, not
   taken yet), 'short' (it stops short, with an open ring: not there yet), 'bar' (it stops at a bar: held; black only if
   it waits for you), 'cut' (it is cut: not sent), 'off' (left out: no thread). */
const AG={'claude-code':'Claude Code',codex:'Codex',gemini:'Gemini CLI'};
function before(s,o){const w=o.check?.[s.address];if(!w)return{mark:'wait',say:'Asking Huddle\u2026',weak:1};
 if(o.files?.length&&s.person==='eli')return{mark:'cut',say:'Not sent: eli-laptop has an older Huddle, which takes no files.',strong:1};
 switch(w.will){
  case'now':return o.fyi?{mark:'on',say:'At its next pause. Not woken.'}:{mark:'join',say:'Gets it now.'};
  case'inbox':return{mark:'on',say:'In its inbox, read at its next check.'};
  case'held':return{mark:'bar',say:`Held until ${s.person} passes it on.`};
  case'waits':return{mark:'short',say:'Not running. Huddle keeps it for a day.'};
  case'offline':return{mark:'short',say:`Away since ${C.hm(w.since)}. It goes once ${w.machine} is back.`};
  case'refused':return{mark:'cut',say:'Not sent: '+w.why+'.',strong:1}}}
function after(s,o){const r=o.result?.[s.address];if(!r)return null;const t=C.hm(r.at);
 switch(r.st){
  case'given':return{mark:'join',say:`Given at ${t}.`};
  case'answered':return{mark:'join',ans:1,say:`Answered at ${t}: `,q:r.text};
  case'inbox':return{mark:'on',say:`In its inbox since ${t}.`};
  case'pause':return{mark:'on',say:`Given at its next pause. Not yet, at ${C.hm(SM.NOW+60000)}.`};
  case'held':return{mark:'bar',say:`Held by ${s.person} since ${t}.`};
  case'offline':return{mark:'short',say:`Waits for ${r.machine}, away since ${C.hm(r.since)}.`};
  case'refused':return{mark:'cut',say:'Not sent: '+r.why,strong:1}}}

/* ---------- the composer ---------- */
/* o: {mode:'write'|'answer', how, chosen:Set, text, files:[], fyi, notify, check:{addr:will}, phase:'draft'|'sending'|'sent',
       result:{addr:{st,at,...}}, open:{outside:bool, pick:bool}, err, reply:{...}, motion} */
M.compose=(o)=>{M.last=o;
 const sec=h('section',{cls:'wr9','aria-label':o.mode==='answer'?'Answer':'Write to sessions'});sec.style.setProperty('--mine',C.col(me()));
 const sent=o.phase==='sent',L=offered(o),chosen=L.filter(s=>o.chosen.has(s.address)),n=chosen.length;
 /* heading: what this is, and after sending, when */
 const head=o.mode==='answer'?`Answer ${o.reply.person===me()?'yourself':o.reply.person}`:sent?`Sent at ${C.hm(o.sentAt)}`:'Write';
 sec.append(h('div',{cls:'wr9h'},h('h2',{},head),h('button',{id:'shut',cls:'lnk'},'Close')));
 if(o.mode==='answer')sec.append(quoteOf(o.reply));
 /* what you write: its underline is your strand, which comes down from it */
 if(sent)sec.append(h('blockquote',{cls:'wr9q'},C.marked(o.text)));
 else{const ta=h('textarea',{id:'wmsg',rows:2,maxlength:20000,'aria-label':o.mode==='answer'?`Your answer to ${o.reply.person}`:'What you write','aria-describedby':'wr9who',placeholder:o.mode==='answer'?`Your answer to ${o.reply.person}`:'What should they know?'});ta.value=o.text||'';
  const box=h('div',{cls:'write wr9w'},ta);sec.append(box);
  const fit=()=>{ta.style.height='0';ta.style.height=Math.max(56,ta.scrollHeight)+'px'};ta.addEventListener('input',()=>{fit();strand(sec,o)});requestAnimationFrame(fit)}
 /* files go with it: each hangs on your strand as a short sheet */
 const fl=h('div',{cls:'wr9f'});
 if(o.files?.length)fl.append(h('ul',{'aria-label':'Files that go with it'},o.files.map(f=>h('li',{'data-hang':'file'},h('span',{cls:'mono'},f.name),h('small',{},kb(f.size)),sent?null:h('button',{cls:'lnk','aria-label':`Take ${f.name} off`},'Take off')))));
 if(!sent&&o.mode!=='answer')fl.append(h('p',{cls:'wr9fa'},h('button',{cls:'lnk'},o.files?.length?'Attach another file':'Attach files'),o.fileErr?h('span',{cls:'bad wr9fe',role:'alert'},o.fileErr):null));
 if(fl.childNodes.length)sec.append(fl);
 /* who gets it */
 const fk=h('div',{cls:'wr9k'});sec.append(fk);
 if(o.mode==='answer')fk.append(h('p',{cls:'wr9to',id:'wr9who'},'To ',h('b',{},o.reply.agent?`${o.reply.person}\u2019s ${AG[o.reply.agent]} in ${o.reply.session}`:o.reply.person),'.'));
 else if(sent)fk.append(h('p',{cls:'wr9to',id:'wr9who'},`To ${o.howWords||'everyone in payments-api'}: ${words(n)} sessions of ${words(new Set(chosen.map(s=>s.person)).size)} people.`));
 else{const pk=picks(o);fk.append(h('p',{cls:'wr9to',id:'wr9who'},'To ',D.pick(pk.find(x=>x[0]===o.how)[1],pk.map(x=>[x[0],x[1]]),o.on?v=>o.on.how(v):null,'Who gets it'),h('span',{cls:'wr9dot'},'.')))}
 const inside=L.filter(s=>s.inP||o.mode==='answer'),outside=L.filter(s=>!s.inP&&o.mode!=='answer');
 if(o.none)fk.append(h('p',{cls:'wr9none'},'No session has run in payments-api yet, so nothing here can take a message. ',h('button',{cls:'lnk'},'Write to bob, carol, dana or eli'),' instead: it shows on their Huddle page.'));
 else fk.append(rows(inside,o));
 if(outside.length&&!sent&&!o.none){
  if(o.open?.outside||o.how==='all'||o.how==='choose'||outside.some(s=>o.chosen.has(s.address)))fk.append(h('p',{cls:'wr9out'},'Outside payments-api'),rows(outside,o));
  else fk.append(h('p',{cls:'wr9out'},`${cap(words(outside.length))} more run outside payments-api. `,h('button',{cls:'lnk','aria-expanded':'false'},'Show them')))}
 /* how it reaches them: sentences, the changeable words underlined */
 if(!sent){const how=h('div',{cls:'wr9o'});
  how.append(h('p',{},'It ',D.pick(o.fyi?(n===1?'waits for the agent\u2019s next pause':'waits for each agent\u2019s next pause'):(n===1?'wakes the agent':'wakes each agent'),n===1?['wakes the agent','waits for the agent\u2019s next pause']:['wakes each agent','waits for each agent\u2019s next pause'],o.on?(v,t)=>o.on.fyi(/pause/.test(t)):null,'How agents get it'),'.'));
  if(n===1){const p=chosen[0].person,sc=p===me()?'your':p+'\u2019s';how.append(h('p',{cls:o.motion==='notify'?'wr9in':null},'It ',D.pick(o.notify?`also shows on ${sc} screen`:`shows on no one\u2019s screen`,[`shows on no one\u2019s screen`,`also shows on ${sc} screen`],o.on?(v,t)=>o.on.notify(/also/.test(t)):null,'Shown on a screen'),'.'))}
  sec.append(how)}
 /* one button that says what it does */
 const allCut=n&&chosen.every(s=>(before(s,o)||{}).mark==='cut');
 const act=h('div',{cls:'wr9a'});sec.append(act);
 if(sent){const cut=chosen.filter(s=>after(s,o)?.mark==='cut');
  if(cut.length&&o.files?.length)act.append(D.btn(`Send it to ${C.list([...new Set(cut.map(s=>s.person))])} without the files`,null,'k'));
  act.append(D.btn('Write another',null,cut.length?'k o':'k o'))}
 else{const label=o.phase==='sending'?(n===1?'Sending\u2026':`Sending to ${words(n)}\u2026`):!n?'Choose who gets it':allCut?'No one can get it':o.mode==='answer'?'Send the answer':n===1?(chosen[0].person===me()?'Send to your session':`Send to ${chosen[0].person}`):`Send to ${words(n)} sessions`;
  const b=D.btn(label,null,'k'+(!n||allCut?' idle':''),{'aria-describedby':'wr9who'});if(!n||allCut||o.phase==='sending')b.disabled=true;act.append(b);
  act.append(h('span',{cls:'wr9key'},'Ctrl Enter'))}
 if(o.err)sec.append(h('p',{cls:'bad',role:'alert'},o.err));
 sec.append(h('p',{cls:'as wr9as'},o.mode==='answer'?'It comes from you, and joins what it answers.':'It comes from you, not from one of your agents.'));
 /* the strand, once every row has its place */
 requestAnimationFrame(()=>requestAnimationFrame(()=>strand(sec,o)));
 if(window.ResizeObserver){let k0='';new ResizeObserver(e=>{const r=e[0].contentRect,k=Math.round(r.width)+'x'+Math.round(r.height);if(k0&&k!==k0)strand(sec,o);k0=k}).observe(sec)}
 return sec};

const quoteOf=r=>{const b=h('div',{cls:'wr9r'},h('small',{},h('b',{},r.agent?`${r.person}\u2019s ${AG[r.agent]}`:r.person),r.agent?` in ${r.session}, ${C.hm(r.at)}, to your ${r.to}`:`, ${C.hm(r.at)}, shown on your screen`),h('p',{},C.marked(r.text)));b.style.setProperty('--who',C.col(r.person));return b};

/* the sessions offered, in the project first: yours, then each teammate's */
function offered(o){if(o.mode==='answer'){const r=o.reply;return[{address:r.from,person:r.person,name:r.agent?r.session:null,agent:r.agent,machine:r.machine,inP:true,person_only:!r.agent}]}
 return SM.TO.sessions.filter(s=>s.live||!s.mine).map(s=>({...s,inP:/acme\/payments/.test(s.repo)}))}
function picks(o){const L=offered(o).filter(s=>s.live||s.person==='dana');return[['project','everyone in payments-api'],['person:alice','everything you run'],['person:bob','everything bob runs'],['person:carol','everything carol runs'],['person:dana','everything dana runs'],['person:eli','everything eli runs'],['all','every session you can reach'],['choose','sessions you choose']]}

/* one row per session: pressing it takes it out or puts it back */
function rows(list,o){const ul=h('ul',{cls:'wr9l'});
 for(const s of list){const on=o.chosen.has(s.address)||o.mode==='answer',m=on?(o.phase==='sent'?after(s,o):before(s,o)):null,mk=m?m.mark:'off';
  const name=s.person_only?h('span',{cls:'wr9s'},'on ',h('span',{},`${s.person}\u2019s Huddle page`)):h('span',{cls:'wr9s'},s.name);
  const said=m?h('span',{cls:'wr9w2'+(m.strong?' sg9':'')+(m.weak?' wf9':'')},m.say,m.q?h('q',{},C.marked(m.q)):null,m.ans?h('button',{cls:'lnk'},'Read it'):null):null;
  const lab=`${Who(s.person)}, ${s.person_only?'on their Huddle page':s.name+', '+AG[s.agent]}. ${m?m.say:'Left out.'}`;
  const b=o.mode==='answer'||o.phase==='sent'?h('div',{cls:'wr9b'},h('span',{cls:'wr9p'},h('b',{},Who(s.person)),name),said):h('button',{cls:'wr9b','aria-pressed':String(on),'aria-label':lab},h('span',{cls:'wr9p'},h('b',{},Who(s.person)),name,on?null:h('span',{cls:'wr9lo'},'left out')),said);
  const li=h('li',{'data-mark':mk,'data-who':s.person,'data-a':s.address},b);if(o.phase==='sent'&&o.motion==='send'&&said){said.classList.add('wr9said');li.style.setProperty('--d',(ul.children.length*55)+'ms')}li.style.setProperty('--who',C.col(s.person));if(!on)li.classList.add('off');if(m?.ans)li.dataset.ans='1';ul.append(li)}
 return ul}

/* Your strand: down from the underline of what you write, past the files, to the last session that gets it. Each
   session that gets it: a branch that leaves your strand, turns and runs to the mark; then their strand, a short piece
   in their colour that ends flat where their session is now, and their name after it. */
const TX=7,MX=60,SX0=66,SX1=96;
function strand(sec,o){sec.querySelector(':scope>svg.wr9g')?.remove();const top=sec.getBoundingClientRect().top+sec.scrollTop;
 const sent=o.phase==='sent',W=sent||o.phase==='sending'?3:1.8,c=C.col(me());
 const under=sec.querySelector('.wr9w,.wr9q');if(!under)return;const y0=under.getBoundingClientRect().bottom-top-1.5;
 const svg=sv('svg',{class:'wr9g','aria-hidden':'true',width:SX1+4,height:sec.offsetHeight});const back=sv('g',{}),front=sv('g',{});svg.append(back,front);
 let yEnd=y0+18;
 /* files hang on it */
 for(const li of sec.querySelectorAll('[data-hang=file]')){const r=li.getBoundingClientRect(),y=r.top-top+r.height/2;yEnd=Math.max(yEnd,y);
  for(let k=0;k<3;k++)front.append(sv('line',{x1:TX+8,x2:TX+8+[16,12,14][k],y1:y-4+k*4,y2:y-4+k*4,style:`stroke:${c};stroke-width:2;stroke-linecap:round`}))}
 const lis=[...sec.querySelectorAll('.wr9l>li')];
 lis.forEach((li,i)=>{const nm=li.querySelector('.wr9p').getBoundingClientRect(),y=nm.top-top+nm.height/2,mk=li.dataset.mark,them=C.col(li.dataset.who);
  /* their strand: solid where it runs, dotted where it is not running or its computer is away, faint when left out */
  const away=mk==='short',stub=D.fibre(`M${SX0} ${y}H${SX1}`,them,6,{cls:'wr9st'+(mk==='off'||mk==='cut'?' faint':'')+(away?' away':'')});
  if(away){stub.style.strokeDasharray='0.1 9';stub.style.strokeLinecap='round';stub.style.strokeWidth='5'}else stub.style.strokeLinecap='butt';
  back.append(stub);
  if(mk==='off')return;
  const end={join:MX,on:MX,wait:MX-12,short:MX-22,bar:MX-10,cut:MX-24}[mk]??MX;
  const yb=Math.max(y0+4,y-30),d=`M${TX} ${yb}C${TX} ${y-8} ${TX+6} ${y} ${TX+20} ${y}H${end}`;
  const th=D.fibre(d,c,W,{cls:'wr9th'+(mk==='wait'?' wait':'')});if(mk==='cut')th.style.strokeLinecap='butt';
  if(mk==='wait')th.style.strokeDasharray='1 5';
  back.append(th);if(o.motion==='draw'||o.motion==='send'||o.motion===li.dataset.a){th.style.setProperty('--d',(i*55)+'ms');D.drawIn(th);th.classList.add('stg')}
  yEnd=Math.max(yEnd,yb);
  const mark=sv('g',{class:'wr9mk'});front.append(mark);
  if(mk==='join'){mark.append(sv('circle',{cx:MX+3,cy:y,r:4.6,style:`fill:${li.dataset.ans?them:c};stroke:var(--bg);stroke-width:2.2`}));if(li.dataset.ans)mark.append(sv('circle',{cx:MX+3,cy:y,r:8,style:`fill:none;stroke:${c};stroke-width:2`}))}
  else if(mk==='on')mark.append(D.ring(MX+3,y,c,4.6));
  else if(mk==='short')mark.append(D.ring(end+5,y,c,4.4));
  else if(mk==='bar')mark.append(sv('rect',{x:MX-6,y:y-11,width:5.5,height:22,rx:2.7,style:`fill:${li.dataset.who===me()?'var(--ink)':them}`}));
  else if(mk==='cut')mark.append(sv('path',{d:`M${end} ${y-7}V${y+7}`,style:'stroke:var(--ink);stroke-width:2.2'}));
  if(o.motion==='draw'||o.motion==='send')mark.style.setProperty('--d',(i*55+520)+'ms'),mark.classList.add('pop')});
 const trunk=D.fibre(`M${TX+14} ${y0}H${TX+6}C${TX+1.5} ${y0} ${TX} ${y0+2} ${TX} ${y0+8}V${yEnd}`,c,W,{cls:'wr9tr'});back.prepend(trunk);
 if(o.motion==='draw')D.drawIn(trunk);
 sec.prepend(svg)}

/* ---------- held for you, all at once ---------- */
/* o: {chosen:Set(ids), phase:'held'|'code'|'sure'|'passed'|'refused'|'limit', nowin} */
M.held=o=>{const L=SM.HELD,on=L.filter(m=>o.chosen.has(m.id)),n=on.length,ppl=[...new Set(on.map(m=>m.from.split('/')[0]))];
 const sec=h('section',{cls:'hd9','aria-label':'Messages held for you'});
 const head=o.phase==='passed'?`Passed on ${words(n)}`:o.phase==='refused'?`Refused ${words(n)}`:`${cap(words(L.length))} held for you`;
 sec.append(h('div',{cls:'wr9h'},h('h2',{},head),h('button',{id:'shut',cls:'lnk'},'Close')));
 sec.append(h('p',{cls:'hd9s'},o.phase==='passed'?`Your agents have them since ${C.hm(SM.NOW+60000)}.`:o.phase==='refused'?`${C.list(ppl)} ${ppl.length===1?'was':'were'} told at ${C.hm(SM.NOW+60000)}. A refused message cannot be passed on later.`:'Your agents have not seen them. You hold what teammates\u2019 agents write to yours, except eli\u2019s. ',o.phase==='held'||o.phase==='limit'?h('button',{cls:'lnk'},'Change'):null));
 const ul=h('ul',{cls:'hd9l'});sec.append(ul);
 for(const m of L){const p=m.from.split('/')[0],box=m.from.split('/')[1],in1=o.chosen.has(m.id),done=o.phase==='passed'||o.phase==='refused';
  const line=h('span',{cls:'hd9h'},h('b',{},`${p}\u2019s ${AG[m.agent]}`),` at ${C.hm(m.at)}, to `,h('span',{},m.to));
  const txt=h('q',{},C.marked(m.text));
  const st=done&&in1?h('span',{cls:'hd9st'},o.phase==='passed'?`Given to your ${m.to} at ${C.hm(SM.NOW+60000)}.`:'Refused. Not given to your agent.'):done?h('span',{cls:'hd9st wf9'},'Still held.'):!in1?h('span',{cls:'hd9st wf9'},'Left out of this. It stays held.'):null;
  const b=done?h('div',{cls:'hd9b'},line,txt,st):h('button',{cls:'hd9b','aria-pressed':String(in1),'aria-label':`${p}\u2019s ${AG[m.agent]} to your ${m.to} at ${C.hm(m.at)}: ${m.text}${in1?'':' Left out.'}`},line,txt,st);
  const li=h('li',{'data-who':p,'data-id':m.id,'data-in':in1?'1':'0'},b);li.style.setProperty('--who',C.col(p));ul.append(li)}
 const act=h('div',{cls:'hd9a'});sec.append(act);
 const cd=o.phase==='code';
 if(o.phase==='held'||o.phase==='limit'){const pass=D.btn(n===L.length?`Pass on all ${words(n)}`:`Pass on ${words(n)}`,null,'k'),ref=D.btn(n===L.length?`Refuse all ${words(n)}`:`Refuse ${words(n)}`,null,'k o');if(!n){pass.disabled=true;ref.disabled=true;pass.classList.add('idle')}
  act.append(h('div',{cls:'row9 r0'},o.nowin?D.win(pass):pass,ref));
  if(o.phase==='limit')act.append(D.bad(`Huddle has opened three windows on this computer in the last 10 minutes, the most it opens. Try again after ${C.hm(SM.NOW+9*60000)}; until then they stay held.`));
  act.append(h('p',{cls:'as'},n===L.length?'Press one to leave it out.':`${cap(words(L.length-n))} left out ${L.length-n===1?'stays':'stay'} held.`))}
 else if(cd)act.append(D.wcode('K7QM',`It lists the ${words(n)} messages. Only that window passes them on.`,()=>{}));
 else if(o.phase==='sure')act.append(D.sure(`Refuse all ${words(n)}?`,`${C.list(ppl)} ${ppl.length===1?'is':'are'} told. Nothing of them reaches your agents, and a refused message cannot be passed on later.`,`Refuse all ${words(n)}`,null,'Keep them',null));
 else act.append(h('div',{cls:'row9 r0'},D.btn('Close',null,'k o')));
 requestAnimationFrame(()=>requestAnimationFrame(()=>heldDraw(sec,o)));
 if(window.ResizeObserver){let k0="";new ResizeObserver(e=>{const r=e[0].contentRect,k=Math.round(r.width)+"x"+Math.round(r.height);if(k0&&k!==k0)heldDraw(sec,o);k0=k}).observe(sec)}
 return sec};

/* Their threads come in from the left in their colours and stop at one black bar: what waits for you. The bar spans the
   messages in this choice; a message left out keeps its own bar. Passed on: the bar goes and each thread runs on to your
   session, ending in a dot. Refused: each thread is cut before where the bar was. */
function heldDraw(sec,o){sec.querySelector(':scope>svg')?.remove();const top=sec.getBoundingClientRect().top,lis=[...sec.querySelectorAll('.hd9l>li')];if(!lis.length)return;
 const svg=sv('svg',{class:'wr9g','aria-hidden':'true',width:96,height:sec.offsetHeight}),back=sv('g',{}),front=sv('g',{});svg.append(back,front);
 const BX=44,ys=lis.map(li=>{const r=li.querySelector('.hd9h').getBoundingClientRect();return r.top-top+r.height/2}),inY=ys.filter((_,i)=>lis[i].dataset.in==='1');
 const me0=C.col(me());
 lis.forEach((li,i)=>{const y=ys[i],c=C.col(li.dataset.who),inn=li.dataset.in==='1',passed=o.phase==='passed'&&inn,refused=o.phase==='refused'&&inn;
  const d=passed?`M2 ${y}H${SX1-24}`:refused?`M2 ${y}H${BX-14}`:`M2 ${y}H${BX-4}`;
  const th=D.fibre(d,c,3,{cls:'hd9th'+(inn||o.phase==='passed'||o.phase==='refused'?'':' faint')});if(refused)th.style.strokeLinecap='butt';back.append(th);
  if(passed&&o.motion){D.drawIn(th);th.style.setProperty('--d',(i*70)+'ms');th.classList.add('stg')}
  /* your session, where it goes */
  if(passed){const yours=D.fibre(`M${SX1-20} ${y}H${SX1+2}`,me0,6,{cls:'wr9st'});yours.style.strokeLinecap='butt';back.append(yours)}
  if(passed)front.append(sv('circle',{cx:SX1-22,cy:y,r:4.4,style:`fill:${c};stroke:var(--bg);stroke-width:2.2`}));
  else if(refused)front.append(sv('path',{d:`M${BX-14} ${y-7}V${y+7}`,style:'stroke:var(--ink);stroke-width:2.2'}));
  else if(!inn)front.append(sv('rect',{x:BX-2.75,y:y-11,width:5.5,height:22,rx:2.7,style:'fill:var(--ink)'}))});
 /* the one bar for this choice */
 if(inY.length&&o.phase!=='passed'&&o.phase!=='refused'){const a=Math.min(...inY)-12,b=Math.max(...inY)+12;const bar=sv('rect',{x:BX-3.5,y:a,width:7,height:b-a,rx:3.5,class:'hd9bar',style:'fill:var(--ink)'});front.append(bar)}
 if(o.phase==='passed'&&o.motion){const ghost=sv('rect',{x:BX-3.5,y:Math.min(...ys)-12,width:7,height:Math.max(...ys)-Math.min(...ys)+24,rx:3.5,class:'hd9gone',style:'fill:var(--ink)'});front.append(ghost)}
 sec.prepend(svg)}

/* ---------- what waits for you, on Team and above the day ---------- */
M.waitShown=(m,o={})=>{const p=m.from.split('/')[0],box=m.from.split('/')[1],agent=box!=='terminal';
 const w=h('div',{cls:'tm-wait wt9'},h('p',{},agent?`${p}\u2019s ${AG[m.agent]} in ${box} asks you, ${C.hm(m.at)}.`:o.answered?`${p} answered you, ${C.hm(m.at)}.`:`${p} wants you to see this, ${C.hm(m.at)}.`),h('q',{},C.marked(m.text)),
  h('div',{cls:'row9 r0'},D.btn('Answer',null,'k s'),D.btn('Seen',null,'k s o')));w.style.setProperty('--who',C.col(p));return w};
M.waitHeld=()=>h('div',{cls:'tm-wait'},h('p',{},'Four messages from teammates\u2019 agents are held for you, the oldest since 10:05.'),D.btn('Read them',null,'k s'));
M.waitCompare=()=>h('div',{cls:'tm-wait'},h('p',{},'bob-studio is new since you compared words with bob.'),D.btn('Compare again',null,'k s'));
M.waitProgram=(open)=>h('div',{cls:'tm-wait'},h('p',{},'Two held messages from dana were refused at 13:02 by a program on this computer, not on a Huddle page.'),h('p',{cls:'wt9m'},'If that was not you, an agent here may have done it. dana was told they were refused. ',h('button',{cls:'lnk','aria-expanded':String(!!open)},open?'Hide them':'Read them')),
 open?h('ul',{cls:'wt9l'},SM.HELD.slice(0,2).map(m=>h('li',{},h('small',{},`dana\u2019s Codex to your ${m.to}, ${C.hm(m.at)}`),h('q',{},C.marked(m.text))))):null);
}
