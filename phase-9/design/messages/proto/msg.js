'use strict';
/* Writing to one session or many (with files, as an answer, shown on a screen), all held messages at once, and a
   message that waits for this person. One drawing for all of it: HOW FAR IT GOES.

   Each session that would get the message is a row. Its name sits above its own strand (their colour, at the right,
   flat where it meets now). Your line (your colour) leaves your strand, which comes down from the line under what you
   write, and runs toward theirs. How far it runs is the answer:
     all the way, a dot on the joint ..... it gets it now
     all the way, an open ring ........... it is there, read at the agent's next check or pause
     to a bar in the holder's colour ...... its person holds it (black only when the holder is you)
     to an open ring, their strand a hair . the session is not running; it waits there
     not half way, an open ring ........... their computer is away: it waits on yours
     cut at the start ..................... not sent, and why
   Words appear only for what does not go now; what most rows share is said once, above them.
   Held for you is the same row turned round: their line comes in from the left in their colour, stops at a black bar,
   and your session's strand waits after it.

   Made of the page's own parts: draw.js (fibre, ring, drawIn, pick, wcode, sure, win, btn, lnk), clock.js, page.css.
   For write.js: the routes are the messages lane's (writeTo, writeCheck, writeSend, writeSent, heldList, held,
   refused, seen); here data.js answers for them. */
{
const C=HUD.core,D=HUD.draw,{h,sv}=C,SM=HUD.sample;
const M={};HUD.msg=M;
const WORDS=['no','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen','twenty'];
const words=n=>WORDS[n]||String(n),cap=t=>String(t).replace(/^./,c=>c.toUpperCase());
const me=()=>C.me(),Who=p=>p===me()?'You':p,whose=p=>p===me()?'your':p+'\u2019s';
const AG={'claude-code':'Claude Code',codex:'Codex',gemini:'Gemini CLI',person:'Huddle page'};
const kb=n=>n<1024?`${n} bytes`:`${Math.ceil(n/1024)} KB`;

/* ---------- what will happen at one session, and what did ----------
   stop: through | held | wait | away | cut | ask | off. end (at the joint): dot | ring | ans. Words: null when the
   sentence above already says it. */
function before(s,o){const w=o.check?.[s.address];
 if(!w)return{stop:'ask'};
 if(o.files?.length&&w.nofiles)return{stop:'cut',say:`Not sent: ${w.machine} runs an older Huddle that takes no files.`,strong:1};
 switch(w.will){
  case'now':return o.fyi?{stop:'through',end:'ring',kind:'pause'}:{stop:'through',end:'dot',kind:'now'};
  case'pause':return{stop:'through',end:'ring',kind:'pause'};
  case'inbox':return{stop:'through',end:'ring',kind:'inbox',say:`In its inbox. ${AG[s.agent]} reads it when it next checks.`};
  case'held':return{stop:'held',kind:'held',holder:s.person,say:`Held until ${s.person} passes it on.`};
  case'waits':return{stop:'wait',kind:'waits',hair:1,say:s.mine?'Not running now. Huddle keeps it here for a day.':'Not running now. It waits on '+s.machine+' for the next run.'};
  case'offline':return{stop:'away',kind:'offline',hair:1,say:`${w.machine} is away since ${C.hm(w.since)}. It goes when it is back.`};
  case'refused':return{stop:'cut',kind:'refused',say:'Not sent: '+w.why,strong:1}}}
function after(s,o){const r=o.result?.[s.address];if(!r)return before(s,o);const t=C.hm(r.at),late=r.at!==o.sentAt;
 switch(r.st){
  case'given':return{stop:'through',end:'dot',kind:'given',say:late?`Given at ${t}.`:null};
  case'answered':return{stop:'through',end:'ans',kind:'given',say:`Answered at ${t}:`,q:r.text,read:1};
  case'inbox':return{stop:'through',end:'ring',kind:'inbox',say:`In its inbox since ${t}.`};
  case'pause':return{stop:'through',end:'ring',kind:'pause',say:'Waits for its next pause.'};
  case'held':return{stop:'held',kind:'held',holder:s.person,say:`Held by ${s.person} since ${t}.`};
  case'offline':return{stop:'away',kind:'offline',hair:1,say:`Waits for ${r.machine}, away since ${C.hm(r.since)}.`};
  case'refused':return{stop:'cut',kind:'refused',say:'Not sent: '+r.why,strong:1}}}

/* the one sentence over the rows: how many, and what most of them share */
function summary(o,chosen,outs){const n=chosen.length,people=new Set(chosen.map(s=>s.person)).size;
 if(!n)return null;
 const sent=o.phase==='sent',k=outs.filter(x=>x.kind===(sent?'given':o.fyi?'pause':'now')).length;
 if(n===1&&o.mode==='answer'){const s=chosen[0];return s.agent==='person'?`It shows on ${whose(s.person)} Huddle page ${sent?'since '+C.hm(o.sentAt):'now'}.`:`${whose(s.person).replace(/^your/,'Your')} ${AG[s.agent]} ${sent?'has it since '+C.hm(o.sentAt):'gets it now'}.`}
 if(outs.some(x=>x.stop==='ask'))return`${cap(words(n))} session${n>1?'s':''}. Asking each computer what would happen\u2026`;
 const head=n===1?`${whose(chosen[0].person).replace(/^your/,'Your')} ${chosen[0].name}`:`${cap(words(n))} sessions of ${words(people)} ${people===1?'person':'people'}`;
 if(n===1){const x=outs[0];return x.kind==='now'?`${head} gets it now.`:x.kind==='pause'?`${head} gets it at its next pause.`:x.kind==='given'?`${head} has it since ${C.hm(o.sentAt)}.`:`${head}.`}
 const how=sent?'have it':o.fyi?'get it at their next pause, without waking':'get it now';
 const howAll=sent?'Each has it':o.fyi?'Each gets it at its next pause, without waking':'Each gets it now';
 return k===n?`${head}. ${howAll}.`:k===0?`${head}. None ${sent?'has it yet':'gets it now'}.`:`${head}. ${cap(words(k))} ${how}.`}

/* ---------- one row: a name over a strand, and a line that runs as far as it goes ---------- */
function row(o){const li=h('li',{cls:'mr9','data-stop':o.stop||'off','data-end':o.end||'','data-who':o.who,'data-line':o.line||me(),'data-strand':o.strand||o.who,'data-holder':o.holder||'','data-hair':o.hair?'1':'','data-k':o.k||''});
 li.style.setProperty('--who',C.col(o.who));if(o.faint)li.classList.add('off');
 const label=h('span',{cls:'mr9n'},o.label),slot=h('span',{cls:'mr9s','aria-hidden':'true'}),said=o.say||o.q?h('span',{cls:'mr9w'+(o.strong?' mg':'')+(o.weak?' wf':'')},o.say||null,o.q?h('q',{},C.marked(o.q)):null,o.read?h('button',{cls:'lnk'},'Read it'):null):null,more=o.more||null;
 const body=[o.pre||null,label,slot,said,more,o.after||null];
 const el=o.press?h('button',{cls:'mr9b','aria-pressed':String(!o.faint),'aria-label':o.aria,'data-k':o.k?'row:'+o.k:null,on:o.press},body):h('div',{cls:'mr9b'},body);
 li.append(el);return li}
const lab=(p,rest,lo)=>[h('b',{},Who(p)),rest?h('span',{},rest):null,lo?h('span',{cls:'lo'},'left out'):null];

/* ---------- writing ---------- */
/* o: {mode:'write'|'answer', how, chosen:Set, text, files, fyi, notify, check, phase:'draft'|'sending'|'sent', sentAt,
       result, open:{outside}, err, fileErr, reply, motion, on:{...}} */
M.compose=o=>{M.last=o;
 const sec=h('section',{cls:'mw9','aria-label':o.mode==='answer'?'Answer':'Write to sessions'});sec.style.setProperty('--mine',C.col(me()));
 const sent=o.phase==='sent',L=offered(o),chosen=L.filter(s=>o.chosen.has(s.address)),n=chosen.length;
 const head=o.mode==='answer'?(sent?`Answered at ${C.hm(o.sentAt)}`:`Answer ${o.reply.person}`):sent?`Sent at ${C.hm(o.sentAt)}`:'Write';
 sec.append(h('div',{cls:'mw9h'},h('h2',{},head),h('button',{id:'shut',cls:'lnk',on:o.on?.close||null},'Close')));
 if(o.mode==='answer')sec.append(quoteOf(o.reply));
 /* what you write: the line under it is your strand */
 if(sent)sec.append(h('blockquote',{cls:'mw9q'},C.marked(o.text)));
 else{const ta=h('textarea',{id:'wmsg',rows:2,maxlength:20000,'data-k':'wmsg','aria-label':o.mode==='answer'?`Your answer to ${o.reply.person}`:'What you write','aria-describedby':'mw9who',placeholder:o.mode==='answer'?`Your answer to ${o.reply.person}`:'What should they know?'});ta.value=o.text||'';
  const fit=()=>{ta.style.height='0';ta.style.height=Math.max(56,ta.scrollHeight)+'px'};ta.addEventListener('input',()=>{o.text=ta.value;fit();routes(sec,o)});
  ta.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&o.on?.send){e.preventDefault();o.on.send()}});
  sec.append(h('div',{cls:'write mw9w'},ta));requestAnimationFrame(fit)}
 const fk=h('div',{cls:'mw9k'});sec.append(fk);
 /* files ride on your strand */
 if(o.files?.length)fk.append(h('ul',{cls:'mw9f','aria-label':'Files that go with it'},o.files.map(f=>h('li',{},h('span',{cls:'mono'},f.name),h('small',{},kb(f.size)),sent?null:h('button',{cls:'lnk','aria-label':`Take ${f.name} off`,on:o.on?()=>o.on.unfile(f.name):null},'Take off')))));
 if(o.fileErr)fk.append(h('p',{cls:'bad mw9fe',role:'alert'},o.fileErr));
 if(!sent&&o.mode!=='answer')fk.append(h('p',{cls:'mw9fa'},h('button',{cls:'lnk',on:o.on?.file||null},o.files?.length?'Add a file':'Add files')));
 /* to whom, and how it reaches them: one paragraph, the changeable words underlined */
 const tl=toLine(o,chosen,L);if(tl)fk.append(tl);
 const outs=chosen.map(s=>sent?after(s,o):before(s,o)),sum=summary(o,chosen,outs);
 if(sum&&!o.none&&!o.nobody)fk.append(h('p',{cls:'mw9sum',id:'mw9sum'},sum));
 const listAll=!sent&&(o.how==='project'||o.how==='choose'||o.how==='all'),shown=s=>listAll||o.chosen.has(s.address)||o.mode==='answer';
 const inside=L.filter(s=>(s.inP||o.mode==='answer')&&shown(s)),outside=L.filter(s=>!s.inP&&o.mode!=='answer'&&shown(s)),rest=L.filter(s=>!shown(s));
 if(o.none)fk.append(h('p',{cls:'mw9none'},'No session has run in payments-api yet, so nothing here can take a message. ',h('button',{cls:'lnk'},'Write to bob, carol, dana or eli'),' instead: it shows on their Huddle page.'));
 else if(o.nobody)fk.append(h('p',{cls:'mw9none'},o.nobody,' ',h('button',{cls:'lnk'},'Write to dana'),' instead: it shows on dana\u2019s Huddle page when dana is back.'));
 else{fk.append(rows(inside,o));
  if(outside.length){const show=sent||!listAll||o.open?.outside||o.how==='all'||outside.some(s=>o.chosen.has(s.address));
   if(show)fk.append(h('p',{cls:'mw9out'},'Outside payments-api'),rows(outside,o));
   else fk.append(h('p',{cls:'mw9out'},`${cap(words(outside.length))} more run outside payments-api. `,h('button',{cls:'lnk','aria-expanded':'false',on:o.on?.outside||null},'Show them')))}
  if(!listAll&&!sent&&rest.length)fk.append(h('p',{cls:'mw9out'},`${cap(words(rest.length))} more you can reach. `,h('button',{cls:'lnk',on:o.on?()=>o.on.how('choose'):null},'Show them')));
  if(!sent&&o.mode!=='answer'&&listAll&&L.length>1)fk.append(h('p',{cls:'mw9hint'},'Press a session to take it out or put it back.'))}
 /* one button that says what it does */
 const act=h('div',{cls:'mw9a'});sec.append(act);
 const allCut=n&&outs.every(x=>x.stop==='cut');
 if(sent){const cut=chosen.filter((s,i)=>outs[i].stop==='cut');
  if(cut.length&&o.files?.length)act.append(D.btn(`Send it to ${C.list([...new Set(cut.map(s=>s.person))])} without the files`,null,'k'));
  act.append(D.btn(o.mode==='answer'?'Close':'Write another',o.on?.again||null,'k o'))}
 else{const label=o.phase==='sending'?(n===1?'Sending\u2026':`Sending to ${words(n)}\u2026`):!n?'Choose who gets it':allCut?'No one can get it':o.mode==='answer'?'Send the answer':n===1?(chosen[0].person===me()?'Send to your session':`Send to ${chosen[0].person}`):`Send to ${words(n)} sessions`;
  const b=D.btn(label,o.on?.send||null,'k'+(!n||allCut?' idle':''),{'aria-describedby':'mw9who mw9sum','data-k':'send'});if(!n||allCut||o.phase==='sending')b.disabled=true;act.append(b);
  act.append(h('span',{cls:'mw9key'},'Ctrl Enter'))}
 if(o.err)act.append(h('p',{cls:'bad',role:'alert'},o.err));
 sec.append(h('p',{cls:'as mw9as'},o.mode==='answer'?'It comes from you, and joins what it answers.':'It comes from you, not from one of your agents.'));
 later(sec,o);return sec};

const later=(sec,o)=>{requestAnimationFrame(()=>requestAnimationFrame(()=>routes(sec,o)));
 if(window.ResizeObserver){let k0='';new ResizeObserver(e=>{const r=e[0].contentRect,k=Math.round(r.width)+'x'+Math.round(r.height);if(k0&&k!==k0)routes(sec,{...o,motion:null});k0=k}).observe(sec)}};

function toLine(o,chosen,L){const p=h('p',{cls:'mw9to',id:'mw9who'}),n=chosen.length;
 if(o.mode==='answer'){const r=o.reply;
  if(!r.agent||o.phase==='sent')return null;p.append('It ',D.pick(o.fyi?'waits for its next pause':'wakes the agent',['wakes the agent','waits for its next pause'],o.on?(v,t)=>o.on.fyi(/pause/.test(t)):null,'How the agent gets it'),'.');
  return p}
 if(o.phase==='sent'){p.append(`To ${o.howWords||'everyone in payments-api'}.`);if(o.fyi)p.append(' Not woken.');if(o.notify&&!Object.values(o.screen||{}).some(x=>x.shown===false))p.append(` Also on ${whose(chosen[0]?.person)} screen.`);return p}
 const pk=picks(o);p.append(h('span',{cls:'mw9l1'},'To ',D.pick(pk.find(x=>x[0]===o.how)[1],pk.map(x=>[x[0],x[1]]),o.on?v=>o.on.how(v):null,'Who gets it'),h('span',{cls:'mw9dot'},'.')),' ');
 if(n)p.append(h('span',{cls:'mw9l2'},'It ',D.pick(o.fyi?(n===1?'waits for its next pause':'waits for each one\u2019s next pause'):(n===1?'wakes the agent':'wakes each agent'),n===1?['wakes the agent','waits for its next pause']:['wakes each agent','waits for each one\u2019s next pause'],o.on?(v,t)=>o.on.fyi(/pause/.test(t)):null,'How agents get it'),n===1?[' and ',D.pick(o.notify?`also shows on ${whose(chosen[0].person)} screen`:`shows on no one\u2019s screen`,[`shows on no one\u2019s screen`,`also shows on ${whose(chosen[0].person)} screen`],o.on?(v,t)=>o.on.notify(/also/.test(t)):null,'Shown on a screen')]:null,'.'));
 return p}

const quoteOf=r=>{const b=h('div',{cls:'mw9r'},h('small',{},h('b',{},r.agent?`${r.person}\u2019s ${AG[r.agent]}`:r.person),r.agent?` in ${r.session} asked you at ${C.hm(r.at)}`:` at ${C.hm(r.at)}, on your screen`),h('p',{},C.marked(r.text)));b.style.setProperty('--who',C.col(r.person));return b};

/* the sessions offered: in the project first, yours, then each teammate's; outside it after */
function offered(o){if(o.mode==='answer'){const r=o.reply;return[{address:r.from,person:r.person,name:r.agent?r.session:null,agent:r.agent||'person',machine:r.machine,inP:true}]}
 return(o.sessions||SM.TO.sessions).map(s=>({...s,inP:o.inP?o.inP(s):/acme\/payments/.test(s.repo)}))}
function picks(o){return[['project','everyone in payments-api'],['person:alice','everything you run'],['person:bob','everything bob runs'],['person:carol','everything carol runs'],['person:dana','everything dana runs'],['person:eli','everything eli runs'],['all','every session you can reach'],['choose','sessions you choose']]}

function rows(list,o){const ul=h('ul',{cls:'mw9l'+((o.sessions||[]).length>8?' dense':'')}),sent=o.phase==='sent';let lastSay=null;
 const items=list.map(s=>{const on=o.chosen.has(s.address)||o.mode==='answer',m=on?(sent?after(s,o):before(s,o)):{stop:'off'};return{s,on,m}});
 /* the same words for rows one after another are said once, under the last of them */
 items.forEach((it,i)=>{const nx=items[i+1];if(it.m.say&&nx&&nx.m.say===it.m.say&&!it.m.q)it.m={...it.m,say:null,shared:1}});
 for(const{s,on,m}of items){
  const name=s.agent==='person'?'Huddle page':s.name;
  const sc=o.screen?.[s.address];const more=sc?h('span',{cls:'mr9x'},sc.shown?`Shown on ${whose(s.person)} screen at ${C.hm(sc.at)}.`:`Not on ${whose(s.person)} screen: ${sc.why}.`):null;
  ul.append(row({k:s.address,who:s.person,label:lab(s.person,name),stop:m.stop,end:m.end,holder:m.holder,hair:m.hair,faint:!on||m.stop==='cut',say:m.say,q:m.q,read:m.read,strong:m.strong,more,
   aria:`${Who(s.person)}, ${name}${s.agent!=='person'?', '+AG[s.agent]:''}. ${on?(m.say||(m.stop==='ask'?'Asking Huddle.':m.kind==='pause'?'At its next pause.':'Gets it now.')):'Left out.'}`,
   press:sent||o.mode==='answer'?null:(o.on?()=>o.on.toggle(s.address):()=>{})}))}
 return ul}

/* ---------- the drawing ---------- */
/* geometry, in px from the section's left edge: your strand at TX; their strands from S to the right edge */
const TX=4;
M.S=(W,dense)=>dense?Math.round(Math.max(120,Math.min(W-210,W*.36))):Math.round(Math.max(150,Math.min(W-170,W*.47)));
function routes(sec,o){sec.querySelector(':scope>svg.mw9g')?.remove();
 const box=sec.getBoundingClientRect(),W=box.width,S=M.S(W,!!sec.querySelector('.dense')),top=box.top,c=C.col(me()),sent=o.phase==='sent'||o.phase==='sending',LW=sent?3:2;
 sec.style.setProperty('--s',S+'px');
 const svg=sv('svg',{class:'mw9g','aria-hidden':'true',width:W,height:sec.offsetHeight}),back=sv('g',{}),front=sv('g',{});svg.append(back,front);
 const under=sec.querySelector('.mw9w textarea,.mw9q');if(!under){sec.prepend(svg);return}
 const y0=under.getBoundingClientRect().bottom-top-1;let yEnd=y0+14;
 /* files: each hangs on the strand by a short line */
 for(const li of sec.querySelectorAll('.mw9f li')){const r=li.getBoundingClientRect(),y=r.top-top+r.height/2;yEnd=Math.max(yEnd,y);back.append(D.fibre(`M${TX} ${y-8}C${TX} ${y-2} ${TX+3} ${y} ${TX+9} ${y}H${17}`,c,LW))}
 const lis=[...sec.querySelectorAll('.mr9')];let i=0;
 for(const li of lis){const sl=li.querySelector('.mr9s').getBoundingClientRect(),y=sl.top-top+sl.height/2;
  drawRow(back,front,li,{y,S,W,x0:TX,LW,from:'trunk',c,motion:o.motion,i:i++,mark:o.motion==='send'||o.motion==='draw'});
  if(li.dataset.stop!=='off')yEnd=Math.max(yEnd,y-16)}
 if(o.none||o.nobody){const yn=sec.querySelector('.mw9none').getBoundingClientRect().top-top+11;yEnd=yn-6;front.append(D.ring(TX+0.5,yn,c,4.4))}
 const trunk=D.fibre(`M${TX} ${y0}V${yEnd}`,c,LW,{cls:'mw9tr'});back.prepend(trunk);
 if(o.motion==='draw')D.drawIn(trunk);
 sec.prepend(svg)}

/* one row's line, mark and strand. from: 'trunk' (a branch off your strand at x0) or 'left' (held: from the edge) */
function drawRow(back,front,li,g){const{y,S,W,x0,LW,c}=g,stop=li.dataset.stop,end=li.dataset.end,them=C.col(li.dataset.strand),line=C.col(li.dataset.line),faint=li.classList.contains('off');
 /* their strand: a ribbon, round where it starts, flat where it meets now; a hair when the session is not running */
 const hair=li.dataset.hair==='1',E=li.closest('.dense')?S+30:W;
 const st=hair?D.fibre(`M${S+8} ${y}H${E}`,them,1.6,{cls:'mr9st'}):sv('path',{d:HUD.clock.ribbon([{x:S,y,w:6},{x:E,y,w:6}]),class:'mr9st',style:`fill:${them}`});
 if(faint)st.classList.add('faint');back.append(st);
 if(hair)front.append(D.ring(S+4,y,them,3.6));
 if(stop==='off'){
  /* just taken out: the line it had draws back toward your strand, then is gone */
  if(g.motion==='out:'+li.dataset.k&&!C.still.matches&&g.from==='trunk'){const x0=g.x0,b=D.fibre(`M${x0} ${y-18}C${x0} ${y-6} ${x0+4} ${y} ${x0+14} ${y}H${S}`,line,LW,{cls:'mr9ln'});back.append(b);
   requestAnimationFrame(()=>{b.style.setProperty('--len',b.getTotalLength());b.classList.add('drawout')});b.addEventListener('animationend',()=>b.remove())}
  return}
 const span=S-x0,X={through:S,held:S-24,wait:S-8,away:x0+Math.max(46,span*.4),cut:g.from==='left'?S-46:x0+30,ask:S-8}[stop];
 const d=g.from==='left'?`M${x0} ${y}H${X}`:`M${x0} ${y-18}C${x0} ${y-6} ${x0+4} ${y} ${x0+14} ${y}H${X}`;
 const ln=D.fibre(d,stop==='ask'?'var(--bar)':line,stop==='ask'?1.6:LW,{cls:'mr9ln'});if(stop==='cut')ln.style.strokeLinecap='butt';
 back.append(ln);
 if(g.motion==='draw'||g.motion==='send'||g.motion===li.dataset.k){ln.style.setProperty('--d',(g.i*55)+'ms');ln.classList.add('stg');D.drawIn(ln)}

 const mk=sv('g',{class:'mr9mk'});front.append(mk);
 if(stop==='through'){if(end==='dot')mk.append(sv('circle',{cx:S,cy:y,r:4.6,style:`fill:${line};stroke:var(--bg);stroke-width:2.2`}));
  else if(end==='ans'){mk.append(sv('circle',{cx:S,cy:y,r:8.2,style:`fill:var(--bg);stroke:${line};stroke-width:2.2`}));mk.append(sv('circle',{cx:S,cy:y,r:4.4,style:`fill:${them}`}))}
  else if(end==='ring')mk.append(D.ring(S,y,line,4.8))}
 else if(stop==='held'){const hc=li.dataset.holder===me()?'var(--ink)':C.col(li.dataset.holder);mk.append(sv('rect',{x:X-2,y:y-11,width:6,height:22,rx:3,class:'mr9bar',style:`fill:${hc}`}))}
 else if(stop==='wait'||stop==='away')mk.append(D.ring(X+4.4,y,line,4.4));
 else if(stop==='cut')mk.append(sv('path',{d:`M${X} ${y-8}V${y+8}`,style:'stroke:var(--ink);stroke-width:2.4'}));
 if(g.mark){mk.style.setProperty('--d',(g.i*55+(stop==='through'?560:420))+'ms');mk.classList.add('pop')}}
M.drawRow=drawRow;

/* ---------- held for you, all at once ---------- */
/* o: {chosen:Set(ids), phase:'held'|'code'|'sure'|'passed'|'refused'|'limit', nowin, motion} */
M.held=o=>{const L=SM.HELD,on=L.filter(m=>o.chosen.has(m.id)),n=on.length,ppl=[...new Set(on.map(m=>m.from.split('/')[0]))],done=o.phase==='passed'||o.phase==='refused',at=C.hm(SM.NOW+60000);
 const sec=h('section',{cls:'mh9','aria-label':'Messages held for you'});sec.style.setProperty('--mine',C.col(me()));
 const head=o.phase==='passed'?`Passed on ${words(n)}`:o.phase==='refused'?`Refused ${words(n)}`:`${cap(words(L.length))} held for you`;
 sec.append(h('div',{cls:'mw9h'},h('h2',{},head),h('button',{id:'shut',cls:'lnk'},'Close')));
 sec.append(h('p',{cls:'mh9s'},o.phase==='passed'?`Your agents have them since ${at}.`:o.phase==='refused'?`${C.list(ppl)} ${ppl.length===1?'was':'were'} told at ${at}. A refused message cannot be passed on later.`:['Your agents have not seen them. You hold what teammates\u2019 agents write to yours, except eli\u2019s. ',h('button',{cls:'lnk'},'Change')]));
 const ul=h('ul',{cls:'mh9l'});sec.append(ul);
 for(const m of L){const p=m.from.split('/')[0],box=m.from.split('/')[1],in1=o.chosen.has(m.id);
  const label=[h('b',{},`${p}\u2019s ${AG[m.agent]}`),h('span',{},` ${C.hm(m.at)}, to `,h('span',{cls:'mto'},m.to))];
  const stop=done&&in1?(o.phase==='passed'?'through':'cut'):'held';
  const say=done&&!in1?'Still held.':!in1?'Left out of this. It stays held.':null;
  ul.append(row({k:m.id,who:p,line:p,strand:me(),holder:me(),label,stop,end:stop==='through'?'dot':'',faint:!in1&&!done||stop==='cut',say,weak:1,
   after:h('q',{cls:'mh9q'},C.marked(m.text)),
   aria:`${p}\u2019s ${AG[m.agent]} to your ${m.to} at ${C.hm(m.at)}: ${m.text}.${in1?'':' Left out.'}`,press:done?null:(o.on?()=>o.on.toggle(m.id):()=>{})}))}
 const act=h('div',{cls:'mw9a mh9a'});sec.append(act);
 if(o.phase==='held'||o.phase==='limit'){const pass=D.btn(n===L.length?`Pass on all ${words(n)}`:`Pass on ${words(n)}`,o.on?.pass||null,'k'),ref=D.btn(n===L.length?`Refuse all ${words(n)}`:`Refuse ${words(n)}`,o.on?.refuse||null,'k o');if(!n){pass.disabled=true;ref.disabled=true;pass.classList.add('idle')}
  act.append(h('div',{cls:'row9 r0'},o.nowin?D.win(pass):pass,ref));
  if(o.phase==='limit')act.append(D.bad(`Huddle has opened three windows on this computer in the last 10 minutes, the most it opens. Try again after ${C.hm(SM.NOW+9*60000)}; until then they stay held.`));
  act.append(h('p',{cls:'as'},n===L.length?'Press one to leave it out.':`${cap(words(L.length-n))} left out ${L.length-n===1?'stays':'stay'} held.`))}
 else if(o.phase==='code')act.append(D.wcode('K7QM',`It lists the ${words(n)} messages. Only that window passes them on.`,()=>{}));
 else if(o.phase==='sure')act.append(D.sure(`Refuse ${n===L.length?'all ':''}${words(n)}?`,`${C.list(ppl)} ${ppl.length===1?'is':'are'} told. Nothing of them reaches your agents, and a refused message cannot be passed on later.`,`Refuse ${n===L.length?'all ':''}${words(n)}`,null,'Keep them',null));
 else act.append(h('div',{cls:'row9 r0'},D.btn('Close',null,'k o')));
 requestAnimationFrame(()=>requestAnimationFrame(()=>heldDraw(sec,o)));
 if(window.ResizeObserver){let k0='';new ResizeObserver(e=>{const r=e[0].contentRect,k=Math.round(r.width)+'x'+Math.round(r.height);if(k0&&k!==k0)heldDraw(sec,{...o,motion:null});k0=k}).observe(sec)}
 return sec};

/* Their lines come in from the left in their colours, each stops at a black bar (what waits for you), and your session's
   strand waits after it. Passed on: the bars lift and each line runs on into your strand. Refused: each line is cut. */
function heldDraw(sec,o){sec.querySelector(':scope>svg.mw9g')?.remove();const box=sec.getBoundingClientRect(),W=box.width,S=M.S(W),top=box.top;
 sec.style.setProperty('--s',S+'px');
 const svg=sv('svg',{class:'mw9g','aria-hidden':'true',width:W,height:sec.offsetHeight}),back=sv('g',{}),front=sv('g',{});svg.append(back,front);
 [...sec.querySelectorAll('.mr9')].forEach((li,i)=>{const sl=li.querySelector('.mr9s').getBoundingClientRect(),y=sl.top-top+sl.height/2;
  drawRow(back,front,li,{y,S,W,x0:0,LW:3,from:'left',motion:o.phase==='passed'&&o.motion?'send':null,i,mark:o.phase==='passed'&&o.motion});
  /* passed on: the bar that held it lifts away */
  if(o.phase==='passed'&&o.motion&&li.dataset.stop==='through'){const b=sv('rect',{x:S-26,y:y-11,width:6,height:22,rx:3,class:'mh9gone',style:'fill:var(--ink)'});b.style.setProperty('--d',(i*55)+'ms');front.append(b)}});
 sec.prepend(svg)}

/* ---------- what waits for you, on Team and above the day ---------- */
M.waitShown=(m,o={})=>{const p=m.from.split('/')[0],box=m.from.split('/')[1],agent=box!=='terminal';
 const w=h('div',{cls:'tm-wait mt9'},h('p',{},agent?`${p}\u2019s ${AG[m.agent]} in ${box} asks you, ${C.hm(m.at)}.`:o.answer?`${p} answered you, ${C.hm(m.at)}.`:`${p} wants you to see this, ${C.hm(m.at)}.`),h('q',{},C.marked(m.text)),
  
  h('div',{cls:'row9 r0'},D.btn('Answer',null,'k s'),D.btn('Seen',null,'k s o')));w.style.setProperty('--who',C.col(p));return w};
M.waitHeld=()=>h('div',{cls:'tm-wait'},h('p',{},'Four messages from teammates\u2019 agents are held for you, the oldest since 10:05.'),D.btn('Read them',null,'k s'));
M.waitCompare=()=>h('div',{cls:'tm-wait'},h('p',{},'bob-studio is new since you compared words with bob.'),D.btn('Compare again',null,'k s'));
M.waitProgram=open=>h('div',{cls:'tm-wait'},h('p',{},'Two held messages from dana were refused at 13:02 by a program on this computer, not on a Huddle page.'),h('p',{cls:'mt9m'},'If that was not you, an agent here may have done it. dana was told they were refused. ',h('button',{cls:'lnk','aria-expanded':String(!!open)},open?'Hide them':'Read them')),
 open?h('ul',{cls:'mt9l'},SM.HELD.slice(0,2).map(m=>h('li',{},h('small',{},`dana\u2019s Codex to your ${m.to}, ${C.hm(m.at)}`),h('q',{},C.marked(m.text))))):null);
}
