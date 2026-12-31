'use strict';
/* Work asked for, on the project day (DESIGN "Tasks"; src/daemon/tasks.rs). One section after New session, headed as
   "Before today" is: what is open, blocked and done in this project, with who has it and how old the news is. Each task
   is a row in the New session row's geometry: its title and who asked whom stand right-aligned, a thread in the asker's
   colour runs as wide as New session's to the now line, and the state and what to do stand in the right column. The
   thread's end says one thing: an open ring, not on their computer yet (expected); a ring at the end of a grey hair,
   that computer is away; the black bar, it waits for you; a dot of its colour, it is there; the owner's strand from
   that dot to now, someone has it. What is settled has no drawing: its words say it.
   A task carries no right: taking one approves, drives and watches nothing. Words from others are text, never markup. */
{
const C=HUD.core,D=HUD.draw,API=HUD.api,{h,sv}=C;
const T={};HUD.tasks=T;
const LIST=new Map(),FULL=new Map(),PEOPLE=new Map();let seq=-1,loading=new Set(),filled=0;
/* what this page holds open or typed: one form at a time, one task open, one answer being written */
const ui={more:null,open:null,form:null,ans:null,who:'Anyone',repo:'Any repository',branch:'Any branch',doneAll:false,busy:false,err:null,ctx:null};
const SETTLED=new Set(['done','declined','cancelled','refused']);
const you=n=>n===C.me();
const nm=n=>you(n)?'you':n;
const Nm=n=>you(n)?'You':n;
/* "bob", "bob's api-claude"; you: "you", "your api-claude" */
const whom=t=>t.to_session?(you(t.to)?'your ':t.to+'\u2019s ')+sessName(t.to,t.to_session):nm(t.to);
const sessName=(p,id)=>{const s=(C.view()?.sessions||[]).find(s=>s.person===p&&s.id===id);return s?.label||id};
const ago=ms=>{const m=Math.max(0,Math.round((Date.now()-ms)/60000));return m<1?'just now':m<60?`${m} minute${m===1?'':'s'} ago`:m<60*36?`${Math.round(m/60)} hour${Math.round(m/60)===1?'':'s'} ago`:`${Math.round(m/1440)} days ago`};
/* who asked whom, in one line: an agent's ask says whose it is */
const asked=t=>{const hand=t.kind==='handover',v=hand?'handed over to':'asked';
 if(t.draft)return`Your ${t.agent||'agent'} prepared a handover for ${whom(t)}`;
 /* (a handover is sent by its person, who read it whole: it is theirs, whichever agent prepared it) */
 return t.agent&&!hand?`${you(t.from)?'Your':t.from+'\u2019s'} ${t.agent} ${v} ${whom(t)}, for ${nm(t.from)}`:`${Nm(t.from)} ${v} ${whom(t)}`};
/* the drawing's width and its ends: New session's line, from beside the words to the now line */
const SW=196,X0=6,X1=182,Y=15;
/* expected, not there yet: a level line in the asker's colour to an open ring at now (New session's own) */
const expected=who=>[D.fibre(`M${X0} ${Y}H${X1}`,D.col(who),1.5),D.ring(X1+5,Y,who,{r:5.5})];
/* what a row draws, or nothing where its words say it all (settled, or someone left) */
function drawing(t){if(SETTLED.has(t.state)||t.left)return null;const s=D.svg(SW,30),from=t.from,to=t.to;s.classList.add('tsk9d');
 const held=t.draft||(t.mine==='for_me'&&t.state==='asked');
 if(t.state==='asked'&&!t.draft&&!t.arrived){if(t.away!=null||t.old)s.append(D.fibre(`M${X0} ${Y}H${X1-60}`,D.col(from),1.5),...[].concat(D.away(X1-60,Y,to,{to:X1})));else s.append(...expected(from))}
 else if(held||t.state==='asked'){const k=D.thread({x:X0,y:Y},{x:X1,y:Y},from,{level:true,end:held?'held':'given'});s.append(...k.line,...k.end)}
 else{/* someone has it: the asker's thread gives it at a dot of its colour, and the owner's strand runs from there to now */
  const mid=92;s.append(D.fibre(`M${X0} ${Y}H${mid}`,D.col(from),1.5),D.fibre(`M${mid} ${Y}H${X1+6}`,D.col(to),4),D.pin(mid,Y,from,{r:3.6}))}
 return s}
/* the person whose part it is now: the one asked, once it is theirs */
const owner=t=>t.to;

/* ---------- data ---------- */
function load(name){if(loading.has(name))return;loading.add(name);
 API.tasks({project:name}).then(r=>{LIST.set(name,r)},e=>{LIST.set(name,{error:e.message,tasks:[]})}).finally(()=>{loading.delete(name);C.redraw()})}
function loadFull(id){return API.task(id).then(r=>{FULL.set(id,r);C.redraw();return r},e=>{C.say(e.message)})}
/* the stream says the tasks changed (here, or another computer's news arrived): read again what is shown */
/* (the 30 s tick too: who is in the project, or which computer is away, changes what a task says without a new event) */
T.got=m=>{seq=m.seq;for(const n of LIST.keys())load(n);if(ui.open)loadFull(ui.open)};
async function act(b,ok){if(ui.busy)return;ui.busy=true;ui.err=null;C.redraw();
 try{const r=await API.taskAct(b);ui.busy=false;ok?.(r);if(r?.said)C.say(r.said);for(const n of LIST.keys())load(n);if(ui.open)loadFull(ui.open);return r}
 catch(e){ui.busy=false;ui.err=e.message;C.redraw();return null}}

/* what waits in a project, for Now on the project day (feed.js): asked of this person and not answered, a handover
   their agent prepared, and what they asked that is blocked or that the other has not answered; each title goes to its row */
T.waits=name=>{const L=LIST.get(name);if(!L){load(name);return[]}
 const go=t=>{const b=D.lnk(t.title,()=>T.show(t.id));b.classList.add('hap9n');return b};
 return(L.tasks||[]).filter(t=>!t.left&&!SETTLED.has(t.state)).flatMap(t=>{const at=t.arrived||t.at;
  if(t.draft)return[{at:t.at,mine:true,parts:[`Your ${t.agent||'agent'}\u2019s handover `,go(t),` waits for you to read it and send it`]}];
  if(blockedMine(t))return[{at:t.last.at,mine:true,key:t.unread?'answer:'+t.unread:null,parts:[`${by9(t.last)} is blocked on `,goRead(t)]}];
  if(t.state!=='asked')return[];
  if(t.mine==='for_me')return[{at,mine:true,parts:[go(t),` waits for you to take it or decline it`]}];
  if(t.old)return[{at,mine:true,parts:[go(t),` did not reach ${t.to}, whose Huddle is too old for tasks, and waits`]}];
  if(t.mine==='by_me')return[{at,parts:[go(t),t.arrived?` waits for ${t.to} to answer`:` waits to reach ${t.to}\u2019s computer`]}];
  return[]})};
/* finished or declined, asked for by this person and not read yet: new for them in Now, never something that waits. Its
   title goes to its row, where the words are; that, opening the row and "Seen" beside it read it */
const DID={blocked:'is blocked on',result:'finished',decline:'declined'};
const by9=e=>e.agent?`${e.by}\u2019s ${e.agent}`:e.by;
const goRead=t=>{const b=D.lnk(t.title,()=>{read(t);T.show(t.id)});b.classList.add('hap9n');return b};
T.news=name=>{const L=LIST.get(name);if(!L){load(name);return[]}
 return(L.tasks||[]).filter(t=>t.unread&&t.state!=='blocked').sort((a,b)=>a.last.at-b.last.at).map(t=>({at:t.last.at,key:'answer:'+t.unread,parts:[`${by9(t.last)} ${DID[t.last.kind]} `,goRead(t)]}))};
/* blocked waits for the one who asked: a message to the one it is with, the task quoted, theirs to finish */
const blockedMine=t=>t.mine==='by_me'&&t.state==='blocked'&&!t.left&&!!t.last&&!you(t.last.by);
function answer(t){read(t);const w=q9(t.last.words).replace(/\s+/g,' ');HUD.screens.write.toPerson(t.to,t.project_name,`About \u201c${t.title}\u201d, which is blocked: \u201c${w.length>200?w.slice(0,200).replace(/\s+\S*$/,'')+'\u2026':w}\u201d\n\n`)}
/* what was asked, as a message in one's own words: every part of it that was filled in */
function tell(t){loadFull(t.id).then(F=>{F=F||t;const p=(k,v)=>v&&String(v).trim()?`\n${k}: ${String(v).trim()}`:'';HUD.screens.write.toPerson(t.to,t.project_name,`${t.title}${p('Goal',F.goal)}${p('Done when',F.done_when)}\n`)})}
function read(t){if(!t.unread)return;const event=t.unread;t.unread=null;API.taskAct({act:'read',id:t.id,event}).catch(e=>{t.unread=event;C.say(e.message)});C.redraw()}
/* to a task's row, its title under the keyboard; one that the filter or the last five leave out is brought back first */
T.show=id=>{const at=()=>document.querySelector(`#tasks9 [data-k="tt:${id}"]`),to=b=>{b.scrollIntoView({block:'center'});b.focus({preventScroll:true})},b=at();if(b){to(b);return}
 ui.who='Anyone';ui.repo='Any repository';ui.branch='Any branch';ui.doneAll=true;C.redraw();requestAnimationFrame(()=>{const b=at();if(b)to(b)})};

/* ---------- the section ---------- */
T.section=(P,g)=>{const L=LIST.get(P.name);if(!L){load(P.name);return null}filled=ui.form?1:0;
 const me=C.me(),vp=C.view()?.projects?.find(p=>p.name===P.name),others=(vp?.people||[]).filter(q=>!q.me).map(q=>q.name);
 /* someone came into the project or left it: what its tasks say changes with it */const pk=(vp?.people||[]).map(q=>q.name+(q.online?'+':'')).join();if(PEOPLE.get(P.name)!==pk){const was=PEOPLE.has(P.name);PEOPLE.set(P.name,pk);if(was)load(P.name)}
 /* alone, nobody can be asked: nothing is said of it (docs/look.md) */if(!others.length&&!(L.tasks||[]).length&&!ui.form)return null;
 const sm=g.sm,w=g.W-g.pad*2,nx=Math.max(260,g.cw-28),LW=nx-210,RW=Math.max(200,Math.min(330,w-nx-36));
 const sec=h('section',{cls:'tsk9'+(sm?' sm':''),id:'tasks9','aria-label':'Work asked for'});if(!sm)sec.style.setProperty('--tskc',`${LW}px 14px ${SW}px 36px ${RW}px`),sec.style.setProperty('--tskl',LW+'px');
 const all=(L.tasks||[]).filter(t=>t.mine!=='draft'||true);
 /* the filter: by person, repository, branch; offered only where there is a choice */
 const people=[...new Set(all.flatMap(t=>[t.from,t.to]))].sort(),repos=[...new Set(all.map(t=>t.repo).filter(Boolean))].sort(),branches=[...new Set(all.map(t=>t.branch).filter(Boolean))].sort();
 const show=all.filter(t=>(ui.who==='Anyone'||t.from===ui.who||t.to===ui.who||ui.who==='You'&&(you(t.from)||you(t.to)))&&(ui.repo==='Any repository'||t.repo===ui.repo)&&(ui.branch==='Any branch'||t.branch===ui.branch));
 const head=h('div',{cls:'tsk9h'},h('h2',{},'Work asked for'),
  others.length?h('span',{cls:'tsk9ha'},HUD.kit.act('plus','Ask',()=>openForm('ask',P,others),{key:'tsk:ask:'+P.name,label:'Ask for work'}),HUD.kit.act('hand','Hand over',()=>openForm('handover',P,others),{key:'tsk:hand:'+P.name})):null);
 sec.append(head);
 /* the filters stand open: the people in their colours, one of a few; a list only where there are many */
 const K=HUD.kit,few=(key,label,at,any,L,set)=>L.length+1<=4?K.one({key,label,opts:[[any,any],...L.map(x=>[x,x])],at,set}):h('span',{cls:'hap9pk'},D.pick(at,[any,...L],set,label)),filt=[];
 if(people.length>2){const me=C.me(),ps=[...people.filter(you),...people.filter(p=>!you(p))],cur=ui.who==='You'?people.find(you):ui.who;filt.push(K.who({key:'tsk:who:'+P.name,label:'Whose work',people:ps,on:new Set(ui.who==='Anyone'?[]:[cur]),set:(p,x)=>{ui.who=x?(you(p)?'You':p):'Anyone';C.redraw()},say:p=>you(p)?'You':p}))}
 if(repos.length>1)filt.push(few('tsk:repo:'+P.name,'Repository',ui.repo,'Any repository',repos,v=>{ui.repo=v;C.redraw()}));
 if(branches.length>1)filt.push(few('tsk:branch:'+P.name,'Branch',ui.branch,'Any branch',branches,v=>{ui.branch=v;C.redraw()}));
 if(filt.length)sec.append(h('div',{cls:'tsk9s tsk9f'},...filt));
 if(L.error)sec.append(D.say(`Huddle could not read the work asked for: ${L.error}`));
 if(ui.form?.P===P.name&&!ui.form.draft)sec.append(...form(P,others,g));
 if(!all.length&&!ui.form){sec.append(h('p',{cls:'tsk9e'},`Nobody in ${P.name} has asked for work yet. What you ask for stays here, with who has it, until it is done.`));return sec}
 if(all.length&&!show.length)sec.append(h('p',{cls:'tsk9e'},'Nothing asked for matches. ',HUD.kit.act('x','Show all of it',()=>{ui.who='Anyone';ui.repo='Any repository';ui.branch='Any branch';C.redraw()},{key:'tsk:all:'+P.name})));
 /* (what someone who left the project had stands apart: it waits for nobody, and only cancelling it is left) */const gone=show.filter(t=>t.left&&!SETTLED.has(t.state)),live=show.filter(t=>!gone.includes(t)),wait=live.filter(t=>t.draft||(t.mine==='for_me'&&t.state==='asked')),open=live.filter(t=>!wait.includes(t)&&(t.state==='asked'||t.state==='taken')),blocked=live.filter(t=>!wait.includes(t)&&t.state==='blocked'),done=live.filter(t=>SETTLED.has(t.state));
 const group=(title,L,more)=>{if(!L.length)return;sec.append(h('h3',{cls:'tsk9g'},title));for(const t of L){/* a handover being read before it goes: its row is the form */if(ui.form?.draft===t.id){sec.append(...form(P,others,g));continue}sec.append(row(t,g));if(ui.open===t.id)sec.append(detail(t))}if(more)sec.append(more)};
 group('Waiting for you',wait);group('Open',open);group('Blocked',blocked);group('With someone no longer in the project',gone);
 /* the last few settled; the rest behind one press */const shown=ui.doneAll?done:done.slice(0,5),hid=done.length-shown.length;
 group('Done, declined or cancelled',shown,hid>0?h('p',{cls:'tsk9s more'},HUD.kit.act('down',`${hid} more`,()=>{ui.doneAll=true;C.redraw()},{key:'tsk:more:'+P.name,label:`Show ${hid} more`})):ui.doneAll&&done.length>5?h('p',{cls:'tsk9s more'},HUD.kit.act('up','The last five',()=>{ui.doneAll=false;C.redraw()},{key:'tsk:more:'+P.name,label:'Show the last five'})):null);
 return sec};

/* ---------- one task ---------- */
function row(t,g){const open=ui.open===t.id,me=C.me(),from=t.from,to=owner(t);
 const r=h('div',{cls:'tsk9r'+(open?' open':'')+(SETTLED.has(t.state)?' over':''),'data-k':'task:'+t.id,'data-state':t.draft?'draft':t.state,/* what waits for this person: the header's line leaves it out while it is in view (told.js) */'data-fy':'task:'+t.id+(t.unread?' answer:'+t.unread:'')});
 const meta=[t.repo?[t.repo,t.branch?' '+t.branch:'']:null,`${t.draft?'prepared':t.kind==='handover'?'handed over':'asked'} ${D.when(t.at)}`].filter(Boolean).map((x,i)=>i?[' \u00b7 ',x]:x);
 const toggle=()=>{ui.open=open?null:t.id;ui.ans=null;if(!open)loadFull(t.id);read(t);C.redraw()};
 const lab=h('div',{cls:'tsk9l'},h('button',{cls:'nm9','aria-expanded':String(open),'data-k':'tt:'+t.id,on:toggle},t.title),h('p',{},asked(t)),h('small',{},...meta));
 const s=drawing(t)||h('span');
 const right=h('div',{cls:'tsk9a'},h('p',{cls:'st'},stateWords(t)),news(t),acts(t));
 r.append(lab,h('span'),s,h('span'),right);return r}
/* (one kind of apostrophe on the page: the daemon's lines are also the command line's) */
const q9=x=>String(x||'').replace(/'/g,'\u2019');
function stateWords(t){
 if(t.left)return`${q9(t.left)}. ${SETTLED.has(t.state)?'':'Nothing more comes or goes for it.'}`;
 return q9(t.line)}
/* how old the news is, and whether the other side can be reached to hear more */
function news(t){if(t.draft)return null;const other=you(t.to)?t.from:t.to,out=[];
 if(!SETTLED.has(t.state)){if(t.away!=null&&t.arrived)out.push(`${other}\u2019s computer is away${t.away>0?' since '+D.when(t.away):''}: this is the last news from it.`);
  else if(Date.now()-t.news>3*3600e3)out.push(`No news for ${ago(t.news).replace(' ago','')}.`);
  else if(Date.now()-t.news>600e3)out.push(`Last news ${ago(t.news)}.`)}
 return out.length?h('small',{},out.join(' ')):null}
/* one filled button on the screen: the first thing that waits for this person; the others are drawn open */
/* what this person can do: the one asked takes, says how it goes, blocked, the result, or declines; the asker cancels */
function acts(t){const can=new Set(t.can||[]),A=ui.ans?.id===t.id?ui.ans:null;
 if(A)return answerForm(t,A);
 const out=[],say=(k,w)=>()=>{ui.more=null;ui.ans={id:t.id,kind:k,words:'',label:w};C.redraw();requestAnimationFrame(()=>C.$(`#tka9`)?.focus())};
 /* drawn as icons with a short word: what one would do next stands first, the other answers beside it, all in view (at most four: none behind a press, docs/look.md) */
 const K=HUD.kit,k=w=>`tsk:${t.id}:${w}`,open=()=>filled++>0;
 const A9={result:()=>K.act('ok','Result',say('result','The result'),{key:k('result'),label:'Give the result'}),progress:()=>K.act('msg','How it goes',say('progress','How it goes'),{key:k('progress'),label:'Say how it goes'}),
  blocked:()=>K.act('hold','Blocked',say('blocked','What blocks it'),{key:k('blocked')}),decline:()=>K.act('no','Decline',say('decline','Why, if you want to say'),{key:k('decline')})};
 if(t.state!=='asked'&&can.has('result')){const blocked=t.state==='blocked',first=blocked?A9.progress():A9.result();
  const rest=[blocked?A9.result():A9.progress(),blocked?null:A9.blocked(),A9.decline()].filter(Boolean);
  out.push(first,...rest)}
 if(can.has('send'))out.push(K.btn('up','Read and send',()=>openDraft(t),{key:k('send'),open:open()}),K.ib('bin','Do not send',()=>act({act:'discard',id:t.id},()=>C.say('The handover was not sent, and is gone.')),{key:k('discard'),cls:'q'}));
 if(can.has('take'))out.push(K.btn('hand','Take it',()=>act({act:'answer',id:t.id,kind:'take',words:''}),{key:k('take'),open:open()}));
 if(can.has('decline')&&t.state==='asked')out.push(A9.decline());
 if(blockedMine(t)&&HUD.screens.write?.toPerson)out.push(K.btn('msg',`Answer ${t.to}`,()=>answer(t),{key:k('answer'),open:open()}));
 else if(t.unread)out.push(K.act('see','Seen',()=>read(t),{key:k('seen'),label:`Seen: ${t.title}`}));
 /* it cannot reach them as a task: as a message it does */if(t.old&&HUD.screens.write?.toPerson)out.push(K.btn('msg',`Write to ${t.to}`,()=>tell(t),{key:k('tell'),open:open()}));
 if(can.has('cancel'))out.push(K.ib('x','Cancel it',()=>act({act:'answer',id:t.id,kind:'cancel',words:''}),{key:k('cancel'),cls:'q'}));
 if(ui.err&&ui.errFor===t.id)out.push(h('p',{cls:'tsk9err',role:'alert'},ui.err));
 return out.length?h('div',{cls:'tsk9b'},out):null}
function answerForm(t,A){const need=A.kind!=='decline',ta=h('textarea',{id:'tka9',cls:'f9 sm tsk9t',rows:'2',maxlength:'1000','aria-label':A.label,placeholder:A.label});ta.value=A.words;
 const go=()=>{const w=A.words.trim();if(need&&!w){ta.focus();return}act({act:'answer',id:t.id,kind:A.kind,words:w},()=>{ui.ans=null})};
 const sb=D.btn(A.kind==='decline'?'Decline it':A.kind==='result'?'Give it':'Send',go,'k'+(need&&!A.words.trim()?' idle':''));
 ta.oninput=()=>{A.words=ta.value;sb.classList.toggle('idle',need&&!ta.value.trim())};ta.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();go()}if(e.key==='Escape'){ui.ans=null;C.redraw()}};
 return h('div',{cls:'tsk9w'},ta,h('div',{cls:'tsk9b'},sb,HUD.kit.act('no','Not now',()=>{ui.ans=null;C.redraw()},{key:'tsk:ansno'})),
  h('small',{},A.kind==='result'?`${t.from} sees it, and the task is done.`:`${t.from} sees what you write.`),ui.err?h('p',{cls:'tsk9err',role:'alert'},ui.err):null)}

/* the whole task, under its row: every word that was asked, and what happened, oldest first */
function detail(t){const F=FULL.get(t.id)||t,H=F.handover;
 const part=(k,v)=>v&&String(v).trim()?[h('h4',{},k),h('p',{cls:'tsk9x'},v)]:null;
 const box=h('div',{cls:'tsk9o','aria-label':'The whole task'},
  part('Goal',F.goal),part('Done when',F.done_when),
  H?[part('Decisions made',H.decisions),part('Where',[F.repo,F.branch,H.revision?H.revision.slice(0,12):''].filter(Boolean).join(' \u00b7 ')),part('What remains',H.remaining),part('Tests run',H.tests),H.files?.length?[h('h4',{},'Files'),h('ul',{cls:'tsk9f'},H.files.map(f=>h('li',{cls:'mono'},f)))]:null]:null,
  F.elsewhere?h('p',{cls:'tsk9err'},F.elsewhere):null,
  F.task?h('p',{cls:'tsk9s'},'It goes with ',D.lnk('the task it hands over',()=>{ui.open=F.task;loadFull(F.task);C.redraw()}),'.'):null,
  sessLink(F),
  F.events?h('ol',{cls:'tsk9h2'},F.events.filter(e=>e.kind!=='arrived'||true).map(e=>h('li',{cls:e.counted?'':'off'},h('span',{},D.when(e.at)),' ',...(e.kind==='arrived'?[`It reached ${you(e.by)?'your':e.by+'\u2019s'} computer.`]:[h('b',{},e.agent?`${you(e.by)?'Your':e.by+'\u2019s'} ${e.agent}`:Nm(e.by)),' ',said(e)]),e.counted?null:h('small',{},' (after it was settled: not counted)')))):null,
  h('p',{cls:'tsk9s'},'A task gives no right: taking it approves, drives and watches nothing.'));
 return box}
const said=e=>{const w=e.words?': '+e.words:'.';return{arrived:'reached their computer.',take:'took it.',decline:'declined it'+w,progress:'said how it goes'+w,blocked:'is blocked'+w,result:'gave the result'+w,cancel:'cancelled it.',refused:'could not take it'+w}[e.kind]||e.kind+w};
/* the sessions it came from and is for, where this page has them */
function sessLink(F){const V=C.view()?.sessions||[],L=[];
 const a=F.from_session&&V.find(s=>s.person===F.from&&s.id===F.from_session),b=F.to_session&&V.find(s=>s.person===F.to&&s.id===F.to_session);
 if(a)L.push(D.lnk(`the session it came from`,()=>HUD.nav.session(a.id)));if(b)L.push(D.lnk(`the session it is for`,()=>HUD.nav.session(b.id)));
 return L.length?h('p',{cls:'tsk9s'},'Open ',...L.flatMap((x,i)=>i?[' or ',x]:[x]),'.'):null}

/* ---------- asking, and handing over ---------- */
function openForm(kind,P,others){const vs=(C.view()?.sessions||[]);
 ui.form={kind,P:P.name,to:others[0],sess:'',title:'',goal:'',done:'',decisions:'',remaining:'',tests:'',files:'',repo:'',branch:'',revision:'',task:'',key:Math.random().toString(36).slice(2,12)};ui.ans=null;C.redraw();
 if(kind==='handover')API.taskAct({act:'context'}).then(c=>{const f=ui.form;if(!f||f.kind!=='handover')return;f.repo=f.repo||c.repo||'';f.branch=f.branch||c.branch||'';f.revision=f.revision||c.revision||'';C.redraw()},()=>{});
 requestAnimationFrame(()=>C.$('#tasks9 [data-k="f:Title"]')?.focus())}
function openDraft(t){loadFull(t.id).then(F=>{if(!F)return;const H=F.handover||{};
 ui.form={kind:'handover',draft:t.id,P:LIST_name(t),to:F.to,sess:F.to_session||'',title:F.title,goal:F.goal,done:F.done_when,decisions:H.decisions||'',remaining:H.remaining||'',tests:H.tests||'',files:(H.files||[]).join('\n'),repo:F.repo,branch:F.branch,revision:H.revision||'',task:F.task||''};ui.open=null;C.redraw()})}
const LIST_name=t=>{for(const[n,L]of LIST)if((L.tasks||[]).some(x=>x.id===t.id))return n;return C.view()?.projects?.[0]?.name};
function form(P,others,g){const f=ui.form,hand=f.kind==='handover',me=C.me(),to=f.to;
 const sess=(C.view()?.sessions||[]).filter(s=>s.person===to&&!s.end&&s.projects?.includes?.(P.name)!==false&&s.live!==false);
 const S=[['','any of their sessions'],...sess.map(s=>[s.id,s.label||s.id])];
 const lab=h('div',{cls:'tsk9l'},h('h2',{cls:'nm9'},hand?'Hand over':'Ask for work'),
  h('p',{},hand?'Hand your work over to ':'Ask ',f.draft?h('b',{},to):D.pick(to,others,v=>{f.to=v;f.sess='';C.redraw()},'To'),f.draft?null:[sess.length?[', in ',D.pick((S.find(x=>x[0]===f.sess)||S[0])[1],S,v=>{f.sess=v;C.redraw()},'Session')]:null],'.'),
  h('small',{},`It reaches ${to}\u2019s computer when it is on, and gives no right to approve, drive or watch.`));
 const s=D.svg(SW,30);s.classList.add('tsk9d');s.append(...expected(me));
 /* a title is enough: the other fields are not sent when empty */const filled9=()=>!!f.title.trim(),ok=filled9(),send=()=>{if(!filled9()){C.$('#tasks9 [data-k="f:Title"]')?.focus();return}
  const H=hand?{decisions:f.decisions.trim(),revision:f.revision.trim(),remaining:f.remaining.trim(),tests:f.tests.trim(),files:f.files.split('\n').map(x=>x.trim()).filter(Boolean)}:undefined;
  const b=f.draft?{act:'send',id:f.draft,title:f.title.trim(),goal:f.goal.trim(),done_when:f.done.trim(),handover:H}:{act:'ask',to:f.sess?`${to}/${f.sess}`:to,title:f.title.trim(),goal:f.goal.trim(),done_when:f.done.trim(),project:P.name,key:f.key,handover:H,repo:f.repo.trim()||undefined,branch:f.branch.trim()||undefined,send:true};
  act(b,r=>{ui.form=null;C.say(r?.said||`Sent to ${to}.`)})};
 const right=h('div',{cls:'tsk9a'},h('div',{cls:'tsk9b'},D.btn(`Send to ${to}`,send,'k'+(ok?'':' idle')),HUD.kit.act('no',f.draft?'Not now':'Do not send',()=>{ui.form=null;ui.err=null;C.redraw()},{key:'tsk:no'})),ui.busy?h('small',{},'Sending.'):h('small',{cls:'tsk9n',hidden:ok},'It needs a title first.'),ui.err?h('p',{cls:'tsk9err',role:'alert'},ui.err):null);
 const top=h('div',{cls:'tsk9r form',/* the handover being read is drawn: the header's line does not repeat it (told.js) */...(f.draft?{'data-fy':'task:'+f.draft}:{})},lab,h('span'),s,h('span'),right);
 const fld=(key,label,o={})=>{const ta=h(o.one?'input':'textarea',{cls:'f9 '+(o.one&&key==='title'?'mid':o.one?'sm':'sm tsk9t'),'aria-label':label,'data-k':'f:'+label,maxlength:String(o.max||2000),placeholder:o.ph||'',rows:o.one?null:'1',spellcheck:'false'});ta.value=f[key];
  ta.oninput=()=>{f[key]=ta.value;grow(ta);const b=C.$('#tasks9 .tsk9r.form .k');if(b)b.classList.toggle('idle',!f.title.trim());const n=C.$('#tasks9 .tsk9n');if(n)n.hidden=!!f.title.trim()};ta.onkeydown=e=>e.stopPropagation();requestAnimationFrame(()=>grow(ta));
  return h('label',{cls:'tsk9q'},h('span',{},label),ta)};
 const fields=h('div',{cls:'tsk9o form'},fld('title','Title',{one:1,max:120,ph:hand?'What you hand over, in a few words':'What you ask for, in a few words'}),fld('goal','Goal',{ph:'What it is for'}),fld('done','Done when',{max:800,ph:'How you will both know it is done'}),
  hand?[fld('decisions','Decisions made'),fld('remaining','What remains'),fld('tests','Tests run'),fld('files','Files, one a line',{rows:3,max:8200}),
   h('div',{cls:'tsk9w3'},fld('repo','Repository',{one:1,max:200}),fld('branch','Branch',{one:1,max:200}),fld('revision','Revision',{one:1,max:64}))]:null);
 /* these fields are what goes, as they stand: nothing else is added, and what is left empty is not sent */
 fields.prepend(h('p',{cls:'tsk9s'},`What you see here is what ${to} gets. Fields left empty are not sent.`));
 return[top,h('div',{cls:'tsk9r body'},fields)]}
function grow(t){if(t.tagName!=='TEXTAREA')return;t.style.height='auto';t.style.height=t.scrollHeight+'px'}
}
