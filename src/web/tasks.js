'use strict';
/* Work asked for, on the project day (DESIGN "Tasks"; src/daemon/tasks.rs). It stands right under the day's rows, and only
   where something was asked: Ask for work and Hand over stand beside the project's people (T.line) and open where every
   other panel of the day opens. Each task is a row in the day's own columns: its title and who asked whom at the left, a
   thread in the asker's colour that ends on the now line, and in the right column its state and what to do. The
   thread's end says one thing: an open ring, not on their computer yet (expected); a ring at the end of a grey hair,
   that computer is away; the black bar, it waits for you; a dot of its colour, it is there; the owner's strand from
   that dot to now, someone has it. What is settled has no drawing: its words say it.
   A task carries no right: taking one approves, drives and watches nothing. Words from others are text, never markup. */
{
const C=HUD.core,D=HUD.draw,API=HUD.api,{h}=C;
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
/* what this person asked and nobody has answered: it comes from the right of now as their own strand (D.reach), and the gap to
   the other's is how far it has got: on its way, on their computer. It lies still while that computer is away */
const reaching=t=>you(t.from)&&!you(t.to)&&t.state==='asked'&&!t.draft&&!t.left;
const reach=(t,w)=>D.reach({key:'task:'+t.id,to:t.to,w,stub:true,gap:t.arrived?62:114,still:t.away!=null});
/* taken while the page is open: the two strands come from their ends and meet, once; drawn again meanwhile, by the clock */
const WAS=new Map(),MET=new Map();
function meet(t,mine,theirs,dot){const now=performance.now();if(WAS.get(t.id)==='asked'&&t.state==='taken')MET.set(t.id,now);WAS.set(t.id,t.state);
 const ago=now-(MET.get(t.id)??-1e9);if(ago>700||C.still.matches)return;
 const go=(e,k,duration,delay)=>{e.animate(k,{duration,delay,easing:'cubic-bezier(.2,.75,.2,1)',fill:'backwards'}).currentTime=ago},grow=[{transform:'scaleX(0)'},{transform:'none'}];
 mine.style.transformBox=theirs.style.transformBox='fill-box';mine.style.transformOrigin='0 50%';theirs.style.transformOrigin='100% 50%';
 go(mine,grow,300,0);go(theirs,grow,460,60);go(dot,[{opacity:0},{opacity:1}],160,480)}
function drawing(t){if(t.state!=='taken')WAS.set(t.id,t.state);if(SETTLED.has(t.state)||t.left||reaching(t))return null;const s=D.svg(SW,30),from=t.from,to=t.to;s.classList.add('tsk9d');
 const held=t.draft||(t.mine==='for_me'&&t.state==='asked');
 if(t.state==='asked'&&!t.draft&&!t.arrived){if(t.away!=null||t.old)s.append(D.fibre(`M${X0} ${Y}H${X1-60}`,D.col(from),1.5),...[].concat(D.away(X1-60,Y,to,{to:X1})));else s.append(...expected(from))}
 else if(held||t.state==='asked'){const k=D.thread({x:X0,y:Y},{x:X1,y:Y},from,{level:true,end:held?'held':'given'});s.append(...k.line,...k.end)}
 else{/* someone has it: the asker's thread gives it at a dot of its colour, and the owner's strand runs from there to now */
  /* blocked: it stops short of now at the bar of a wait, black where it waits for this person, else in the colour of who
     asked, whose answer it waits for */
  const mid=92,stop=t.state==='blocked',xb=X1-34,a=D.fibre(`M${X0} ${Y}H${mid}`,D.col(from),1.5),b=D.fibre(`M${mid} ${Y}H${stop?xb:X1+6}`,D.col(to),4),d=D.pin(mid,Y,from,{r:3.6});s.append(a,b,d);
  if(stop){const w=D.wait(xb,Y,{hw:5});if(!you(from))w.style.fill=D.col(from);s.append(w)}else if(t.state==='taken')meet(t,a,b,d)}
 return s}
/* the person whose part it is now: the one asked, once it is theirs */

/* ---------- data ---------- */
/* news that comes while the list is being read may be younger than what that read brings: it is read once more, after it */
const AGAIN=new Set();
function load(name,news){if(loading.has(name)){if(news)AGAIN.add(name);return}loading.add(name);
 API.tasks({project:name}).then(r=>{LIST.set(name,r)},e=>{LIST.set(name,{error:e.message,tasks:[]})}).finally(()=>{loading.delete(name);if(AGAIN.delete(name))load(name);C.redraw()})}
function loadFull(id){return API.task(id).then(r=>{FULL.set(id,r);C.redraw();return r},e=>{C.say(e.message)})}
/* the stream says the tasks changed (here, or another computer's news arrived): read again what is shown */
/* (the 30 s tick too: who is in the project, or which computer is away, changes what a task says without a new event) */
T.got=m=>{seq=m.seq;for(const n of LIST.keys())load(n,1);if(ui.open)loadFull(ui.open)};
async function act(b,ok){if(ui.busy)return;ui.busy=true;ui.err=null;C.redraw();
 try{const r=await API.taskAct(b);ui.busy=false;ok?.(r);if(r?.said)C.say(r.said);for(const n of LIST.keys())load(n,1);if(ui.open)loadFull(ui.open);return r}
 catch(e){ui.busy=false;ui.err=e.message;C.redraw();return null}}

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
T.section=(P,g)=>{const L=LIST.get(P.name);if(!L){load(P.name);return null}filled=0;
 const vp=C.view()?.projects?.find(p=>p.name===P.name);
 /* someone came into the project or left it: what its tasks say changes with it */const pk=(vp?.people||[]).map(q=>q.name+(q.online?'+':'')).join();if(PEOPLE.get(P.name)!==pk){const was=PEOPLE.has(P.name);PEOPLE.set(P.name,pk);if(was)load(P.name,1)}
 /* nothing asked for: nothing is said of it (docs/look.md) */if(!(L.tasks||[]).length&&!L.error)return null;
 const sm=g.sm;
 const sec=h('section',{cls:'tsk9'+(sm?' sm':''),id:'tasks9','aria-label':'Tasks'});if(!sm)sec.style.setProperty('--tskc',`${Math.round(g.cw-14-X1-5-24)}px ${SW}px ${g.right-34}px`);
 const all=L.tasks||[];
 /* the filter: by person, repository, branch; offered only where there is a choice */
 const people=[...new Set(all.flatMap(t=>[t.from,t.to]))].sort(),repos=[...new Set(all.map(t=>t.repo).filter(Boolean))].sort(),branches=[...new Set(all.map(t=>t.branch).filter(Boolean))].sort(),chosen=ui.who!=='Anyone'||ui.repo!=='Any repository'||ui.branch!=='Any branch',many=all.length>6||chosen;
 const show=all.filter(t=>(ui.who==='Anyone'||t.from===ui.who||t.to===ui.who||ui.who==='You'&&(you(t.from)||you(t.to)))&&(ui.repo==='Any repository'||t.repo===ui.repo)&&(ui.branch==='Any branch'||t.branch===ui.branch));
 sec.append(h('h2',{},'Tasks'));
 /* the filters stand open: the people in their colours, one of a few; a list only where there are many */
 const K=HUD.kit,few=(key,label,at,any,L,set)=>L.length+1<=4?K.one({key,label,opts:[[any,any],...L.map(x=>[x,x])],at,set}):K.list({label,opts:[any,...L].map(x=>[x,x]),at,set}),filt=[];
 /* (what a few rows show at once needs no choosing) */if(many&&people.length>2){const ps=[...people.filter(you),...people.filter(p=>!you(p))],cur=ui.who==='You'?people.find(you):ui.who;filt.push(K.who({key:'tsk:who:'+P.name,label:'Person',people:ps,on:new Set(ui.who==='Anyone'?[]:[cur]),set:(p,x)=>{ui.who=x?(you(p)?'You':p):'Anyone';C.redraw()},say:p=>you(p)?'You':p}))}
 if(many&&repos.length>1)filt.push(few('tsk:repo:'+P.name,'Repository',ui.repo,'Any repository',repos,v=>{ui.repo=v;C.redraw()}));
 if(many&&branches.length>1)filt.push(few('tsk:branch:'+P.name,'Branch',ui.branch,'Any branch',branches,v=>{ui.branch=v;C.redraw()}));
 if(filt.length)sec.append(h('div',{cls:'tsk9s tsk9f'},...filt));
 if(L.error)sec.append(D.say(`Couldn\u2019t load tasks: ${L.error}`));
 if(all.length&&!show.length)sec.append(h('p',{cls:'tsk9e'},'No matching tasks. ',HUD.kit.act('x','Clear filters',()=>{ui.who='Anyone';ui.repo='Any repository';ui.branch='Any branch';C.redraw()},{key:'tsk:all:'+P.name})));
 /* (what someone who left the project had stands apart: it waits for nobody, and only cancelling it is left) */const gone=show.filter(t=>t.left&&!SETTLED.has(t.state)),live=show.filter(t=>!gone.includes(t)),wait=live.filter(t=>t.draft||(t.mine==='for_me'&&t.state==='asked')),open=live.filter(t=>!wait.includes(t)&&(t.state==='asked'||t.state==='taken')),blocked=live.filter(t=>!wait.includes(t)&&t.state==='blocked'),done=live.filter(t=>SETTLED.has(t.state));
 for(const t of [...wait,...open,...blocked,...gone,...(ui.doneAll?done:done.slice(0,5))]){sec.append(row(t,g));if(ui.open===t.id)sec.append(detail(t))}
 /* the last few settled; the rest behind one press */const hid=done.length-5;
 if(hid>0)sec.append(h('p',{cls:'tsk9s more'},ui.doneAll?HUD.kit.act('up','Show last 5',()=>{ui.doneAll=false;C.redraw()},{key:'tsk:more:'+P.name,label:'Show last 5'}):HUD.kit.act('down',`${hid} more`,()=>{ui.doneAll=true;C.redraw()},{key:'tsk:more:'+P.name,label:`Show ${hid} more completed, declined, or cancelled`})));
 return sec};
/* beside the project's people: asking someone for work, and handing over. Alone in it, nobody can be asked */
T.line=(P,ul)=>{const others=(C.view()?.projects?.find(p=>p.name===P.name)?.people||[]).filter(q=>!q.me).map(q=>q.name);if(!others.length||P.loose)return;
 const on=k=>C.side()?.t9===P.name&&ui.form?.kind===k&&!ui.form.draft,go=k=>()=>on(k)?C.closeSide():openForm(k,P,others),K=HUD.kit;
 ul.append(h('li',{cls:'mw9go'},K.act('plus','Ask for work',go('ask'),{key:'tsk:ask:'+P.name,more:String(on('ask'))})),h('li',{cls:'mw9go'},K.act('hand','Hand over',go('handover'),{key:'tsk:hand:'+P.name,more:String(on('handover'))})))};
/* the panel over the right column: what is asked for, or handed over, and what goes with it */
T.panel=P=>{const others=(C.view()?.projects?.find(p=>p.name===P.name)?.people||[]).filter(q=>!q.me).map(q=>q.name);
 if(ui.form?.P!==P.name)return h('p',{cls:'as'},'This was sent.');return form(P,others)};

/* ---------- one task ---------- */
function row(t,g){const open=ui.open===t.id;
 const r=h('div',{cls:'tsk9r'+(open?' open':'')+(SETTLED.has(t.state)?' over':''),'data-k':'task:'+t.id,'data-state':t.draft?'draft':t.state,/* what waits for this person: the header's line leaves it out while it is in view (told.js) */'data-fy':'task:'+t.id+(t.unread?' answer:'+t.unread:'')});
 const meta=[t.repo?[t.repo,t.branch?' '+t.branch:'']:null,`${t.draft?'prepared':t.kind==='handover'?'handed over':'asked'} ${D.when(t.at)}`].filter(Boolean).map((x,i)=>i?[' \u00b7 ',x]:x);
 const toggle=()=>{ui.open=open?null:t.id;ui.ans=null;if(!open)loadFull(t.id);read(t);C.redraw()};
 const lab=h('div',{cls:'tsk9l'},h('button',{cls:'nm9','aria-expanded':String(open),'data-k':'tt:'+t.id,on:toggle},t.title),h('p',{},asked(t)),h('small',{},...meta));
 const s=drawing(t)||h('span');
 const right=h('div',{cls:'tsk9a'},reaching(t)?reach(t,g.sm?D.width()-32:g.right-34):null,h('p',{cls:'st'},stateWords(t)),news(t),acts(t));
 r.append(lab,s,right);return r}
/* (one kind of apostrophe on the page: the daemon's lines are also the command line's) */
const q9=x=>String(x||'').replace(/'/g,'\u2019');
function stateWords(t){
 if(t.left)return`${q9(t.left)}. ${SETTLED.has(t.state)?'':'No further updates will be sent or received.'}`;
 return q9(t.line)}
/* how old the news is, and whether the other side can be reached to hear more */
function news(t){if(t.draft)return null;const other=you(t.to)?t.from:t.to,out=[];
 if(!SETTLED.has(t.state)){if(t.away!=null&&t.arrived)out.push(`${other}\u2019s machine is offline${t.away>0?' since '+D.when(t.away):''} \u2014 showing last known status.`);
  else if(Date.now()-t.news>3*3600e3)out.push(`No updates for ${ago(t.news).replace(' ago','')}.`);
  else if(Date.now()-t.news>600e3)out.push(`Last update ${ago(t.news)}.`)}
 return out.length?h('small',{},out.join(' ')):null}
/* one filled button on the screen: the first thing that waits for this person; the others are drawn open */
/* what this person can do: the one asked takes, says how it goes, blocked, the result, or declines; the asker cancels */
function acts(t){const can=new Set(t.can||[]),A=ui.ans?.id===t.id?ui.ans:null;
 if(A)return answerForm(t,A);
 const out=[],say=(k,w)=>()=>{ui.more=null;ui.ans={id:t.id,kind:k,words:'',label:w};C.redraw();requestAnimationFrame(()=>C.$(`#tka9`)?.focus())};
 /* drawn as icons with a short word: what one would do next stands first, the other answers beside it, all in view (at most four: none behind a press, docs/look.md) */
 const K=HUD.kit,k=w=>`tsk:${t.id}:${w}`,open=()=>filled++>0;
 const A9={result:()=>K.act('ok','Result',say('result','Result'),{key:k('result'),label:'Submit result'}),progress:()=>K.act('msg','Update',say('progress','Progress update'),{key:k('progress'),label:'Post an update'}),
  blocked:()=>K.act('hold','Blocked',say('blocked','What\u2019s blocking it?'),{key:k('blocked')}),decline:()=>K.act('no','Decline',say('decline','Reason (optional)'),{key:k('decline')})};
 if(t.state!=='asked'&&can.has('result')){const blocked=t.state==='blocked',first=blocked?A9.progress():A9.result();
  const rest=[blocked?A9.result():A9.progress(),blocked?null:A9.blocked(),A9.decline()].filter(Boolean);
  out.push(first,...rest)}
 if(can.has('send'))out.push(K.btn('up','Review & send',()=>openDraft(t),{key:k('send'),open:open()}),K.ib('bin','Discard',()=>act({act:'discard',id:t.id},()=>C.say('Handover discarded.')),{key:k('discard'),cls:'q'}));
 if(can.has('take'))out.push(K.btn('hand','Accept',()=>act({act:'answer',id:t.id,kind:'take',words:''}),{key:k('take'),open:open()}));
 if(can.has('decline')&&t.state==='asked')out.push(A9.decline());
 if(blockedMine(t)&&HUD.screens.write?.toPerson)out.push(K.btn('msg',`Reply to ${t.to}`,()=>answer(t),{key:k('answer'),open:open()}));
 else if(t.unread)out.push(K.act('see','Seen',()=>read(t),{key:k('seen'),label:`Mark seen: ${t.title}`}));
 /* it cannot reach them as a task: as a message it does */if(t.old&&HUD.screens.write?.toPerson)out.push(K.btn('msg',`Message ${t.to}`,()=>{read(t);tell(t)},{key:k('tell'),open:open()}));
 if(can.has('cancel'))out.push(K.act('x','Cancel',()=>act({act:'answer',id:t.id,kind:'cancel',words:''}),{key:k('cancel')}));
 if(ui.err&&ui.errFor===t.id)out.push(h('p',{cls:'tsk9err',role:'alert'},ui.err));
 return out.length?h('div',{cls:'tsk9b'},out):null}
function answerForm(t,A){const need=A.kind!=='decline',ta=h('textarea',{id:'tka9',cls:'f9 sm tsk9t',rows:'2',maxlength:'1000','aria-label':A.label,placeholder:A.label});ta.value=A.words;
 const go=()=>{const w=A.words.trim();if(need&&!w){ta.focus();return}act({act:'answer',id:t.id,kind:A.kind,words:w},()=>{ui.ans=null})};
 const sb=D.btn(A.kind==='decline'?'Decline':A.kind==='result'?'Submit':'Send',go,'k'+(need&&!A.words.trim()?' idle':''));
 ta.oninput=()=>{A.words=ta.value;sb.classList.toggle('idle',need&&!ta.value.trim())};ta.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();go()}if(e.key==='Escape'){ui.ans=null;C.redraw()}};
 return h('div',{cls:'tsk9w'},ta,h('div',{cls:'tsk9b'},sb,HUD.kit.act('no','Cancel',()=>{ui.ans=null;C.redraw()},{key:'tsk:ansno'})),
  h('small',{},A.kind==='result'?`${t.from} sees this, and the task is marked done.`:`${t.from} sees what you write.`),ui.err?h('p',{cls:'tsk9err',role:'alert'},ui.err):null)}

/* the whole task, under its row: every word that was asked, and what happened, oldest first */
function detail(t){const F=FULL.get(t.id)||t,H=F.handover;
 const part=(k,v)=>v&&String(v).trim()?[h('h4',{},k),h('p',{cls:'tsk9x'},v)]:null;
 const box=h('div',{cls:'tsk9o','aria-label':'Task details'},
  part('Goal',F.goal),part('Done when',F.done_when),
  H?[part('Decisions made',H.decisions),part('Where',[F.repo,F.branch,H.revision?H.revision.slice(0,12):''].filter(Boolean).join(' \u00b7 ')),part('What remains',H.remaining),part('Tests run',H.tests),H.files?.length?[h('h4',{},'Files'),h('ul',{cls:'tsk9f'},H.files.map(f=>h('li',{cls:'mono'},f)))]:null]:null,
  F.elsewhere?h('p',{cls:'tsk9err'},F.elsewhere):null,
  F.task?h('p',{cls:'tsk9s'},'Linked to ',D.lnk('the task it hands over',()=>{ui.open=F.task;loadFull(F.task);C.redraw()}),'.'):null,
  sessLink(F),
  F.events?h('ol',{cls:'tsk9h2'},F.events.filter(e=>e.kind!=='arrived'||true).map(e=>h('li',{cls:e.counted?'':'off'},h('span',{},D.when(e.at)),' ',...(e.kind==='arrived'?[`Reached ${you(e.by)?'your':e.by+'\u2019s'} machine.`]:[h('b',{},e.agent?`${you(e.by)?'Your':e.by+'\u2019s'} ${e.agent}`:Nm(e.by)),' ',said(e)]),e.counted?null:h('small',{},' (after completion \u2014 not counted)')))):null,
  h('p',{cls:'tsk9s'},'Tasks don\u2019t grant permissions \u2014 accepting one doesn\u2019t let anyone approve, drive, or watch sessions.'));
 return box}
const said=e=>{const w=e.words?': '+e.words:'.';return{arrived:'reached their machine.',take:'accepted it.',decline:'declined it'+w,progress:'posted an update'+w,blocked:'is blocked'+w,result:'submitted the result'+w,cancel:'cancelled it.',refused:'couldn\u2019t accept it'+w}[e.kind]||e.kind+w};
/* the sessions it came from and is for, where this page has them */
function sessLink(F){const V=C.view()?.sessions||[],L=[];
 const a=F.from_session&&V.find(s=>s.person===F.from&&s.id===F.from_session),b=F.to_session&&V.find(s=>s.person===F.to&&s.id===F.to_session);
 if(a)L.push(D.lnk(`the session it came from`,()=>HUD.nav.session(a.id)));if(b)L.push(D.lnk(`the session it is for`,()=>HUD.nav.session(b.id)));
 return L.length?h('p',{cls:'tsk9s'},'Open ',...L.flatMap((x,i)=>i?[' or ',x]:[x]),'.'):null}

/* ---------- asking, and handing over ---------- */
function openForm(kind,P,others){
 /* what was typed for this and not sent is there again */if(ui.form?.kind!==kind||ui.form.P!==P.name||ui.form.draft)ui.form={kind,P:P.name,to:others[0],sess:'',title:'',goal:'',done:'',decisions:'',remaining:'',tests:'',files:'',repo:'',branch:'',revision:'',task:'',show:[],key:Math.random().toString(36).slice(2,12)};ui.ans=null;ui.err=null;C.openSide({t9:P.name});
 if(kind==='handover')API.taskAct({act:'context'}).then(c=>{const f=ui.form;if(!f||f.kind!=='handover')return;f.repo=f.repo||c.repo||'';f.branch=f.branch||c.branch||'';f.revision=f.revision||c.revision||'';C.redraw()},()=>{});
 requestAnimationFrame(()=>C.$('#ask9 [data-k="f:Title"]')?.focus())}
/* what a handover may say besides what it is and what it is for: asked for only when wanted */
const EXTRA=['done','decisions','remaining','tests','files','repo','branch','revision'];
function openDraft(t){loadFull(t.id).then(F=>{if(!F)return;const H=F.handover||{};
 ui.form={kind:'handover',draft:t.id,P:LIST_name(t),to:F.to,sess:F.to_session||'',title:F.title,goal:F.goal,done:F.done_when,decisions:H.decisions||'',remaining:H.remaining||'',tests:H.tests||'',files:(H.files||[]).join('\n'),repo:F.repo,branch:F.branch,revision:H.revision||'',task:F.task||''};/* what the agent prepared is read before it goes: each filled field stands open */ui.form.show=EXTRA.filter(k=>ui.form[k]);ui.err=null;C.openSide({t9:ui.form.P})})}
const LIST_name=t=>{for(const[n,L]of LIST)if((L.tasks||[]).some(x=>x.id===t.id))return n;return C.view()?.projects?.[0]?.name};
const TALL=new Map();function form(P,others){const f=ui.form,hand=f.kind==='handover',to=f.to;
 const sess=(C.view()?.sessions||[]).filter(s=>s.person===to&&!s.end&&s.projects?.includes?.(P.name)!==false&&s.live!==false);
 const S=[['','any of their sessions'],...sess.map(s=>[s.id,s.label||s.id])];
 /* a title is enough: the other fields are not sent when empty */const filled9=()=>!!f.title.trim(),ok=filled9(),send=ev=>{if(!filled9()){C.$('#ask9 [data-k="f:Title"]')?.focus();return}
  /* (the pressed button becomes the strand that goes: D.reach) */const r9=ev?.currentTarget?.getBoundingClientRect?.();ui.went={t:performance.now(),w:r9?.width||120,h:r9?.height||40};
  const H=hand?{decisions:f.decisions.trim(),revision:f.revision.trim(),remaining:f.remaining.trim(),tests:f.tests.trim(),files:f.files.split('\n').map(x=>x.trim()).filter(Boolean)}:undefined;
  const b=f.draft?{act:'send',id:f.draft,title:f.title.trim(),goal:f.goal.trim(),done_when:f.done.trim(),handover:H}:{act:'ask',to:f.sess?`${to}/${f.sess}`:to,title:f.title.trim(),goal:f.goal.trim(),done_when:f.done.trim(),project:P.name,key:f.key,handover:H,repo:f.repo.trim()||undefined,branch:f.branch.trim()||undefined,send:true};
  act(b,r=>{ui.form=null;if(C.side()?.t9)C.closeSide();C.say(r?.said||`Sent to ${to}.`)})};
 const fld=(key,label,o={})=>{const ta=h(o.one?'input':'textarea',{cls:'f9 '+(o.one&&key==='title'?'mid':o.one?'sm':'sm tsk9t'),'aria-label':label,'data-k':'f:'+label,maxlength:String(o.max||2000),placeholder:o.ph||'',rows:o.one?null:'1',spellcheck:'false'});ta.value=f[key];
  ta.oninput=()=>{f[key]=ta.value;grow(ta);const b=C.$('#ask9 .tsk9b .k');if(b)b.classList.toggle('idle',!f.title.trim());const n=C.$('#ask9 .tsk9n');if(n)n.hidden=!!f.title.trim()};ta.onkeydown=e=>{e.stopPropagation();/* closes as in every panel: what was typed is there again when it opens */if(e.key==='Escape'&&!e.isComposing){e.preventDefault();C.closeSide()}};/* as high as it was, so that a redraw moves nothing below it */if(TALL.has(key))ta.style.height=TALL.get(key);requestAnimationFrame(()=>{grow(ta);TALL.set(key,ta.style.height)});
  return h('label',{cls:'tsk9q'},h('span',{},label),ta)};
 const more={done:()=>fld('done','Done when',{max:800,ph:'Acceptance criteria'}),decisions:()=>fld('decisions','Decisions made'),remaining:()=>fld('remaining','What remains'),tests:()=>fld('tests','Tests run'),files:()=>fld('files','Files (one per line)',{rows:3,max:8200}),repo:()=>fld('repo','Repository',{one:1,max:200}),branch:()=>fld('branch','Branch',{one:1,max:200}),revision:()=>fld('revision','Revision',{one:1,max:64})},
  open9=k=>f.show.includes(k),rest=EXTRA.filter(k=>!open9(k)),/* (what goes is all in sight: what Huddle filled in is said in a line until its fields stand open) */from=rest.filter(k=>/^(repo|branch|revision)$/.test(k)&&f[k].trim()).map(k=>h('b',{},k==='revision'?f[k].trim().slice(0,10):f[k].trim()));
 return h('div',{id:'ask9',/* the handover being read is drawn: the header's line does not repeat it (told.js) */...(f.draft?{'data-fy':'task:'+f.draft}:{})},h('h2',{},hand?'Hand over':'Assign task'),
  h('p',{cls:'ask9to'},hand?'Hand over to ':'Assign to ',f.draft?h('b',{},to):others.length<2?h('b',{},to):D.pick(to,others,v=>{f.to=v;f.sess='';C.redraw()},'To'),f.draft?null:[sess.length?[', in ',D.pick((S.find(x=>x[0]===f.sess)||S[0])[1],S,v=>{f.sess=v;C.redraw()},'Session')]:null],'.'),
  fld('title','Title',{one:1,max:120,ph:hand?'Brief summary of what you\u2019re handing over':'Brief summary of the task'}),fld('goal','Goal',{ph:'Context and goal'}),hand?null:more.done(),
  hand?[EXTRA.filter(k=>open9(k)).map(k=>more[k]()),!f.more&&from.length?h('p',{cls:'tsk9s from9'},'From ',...from.flatMap((x,i)=>i?[', ',x]:[x]),'.'):null,!rest.length?null:f.more?h('div',{cls:'more9f'},rest.map(k=>more[k]())):HUD.kit.act('plus','Add decisions, tests, and files',()=>{f.more=true;C.redraw();requestAnimationFrame(()=>C.$('#ask9 .more9f :is(input,textarea)')?.focus())},{key:'tsk:more:add',more:'false'})]:null,
  ui.busy?h('div',{cls:'tsk9b tsk9g'},D.reach({key:'tsk:going',to,w:Math.min(360,D.width()-32),stub:true,gap:114,from:{...ui.went,dy:0,ago:performance.now()-(ui.went?.t||0)}}),h('p',{cls:'as',role:'status'},`Sending to ${to}\u2026`)):[h('div',{cls:'tsk9b'},D.btn(`Send to ${to}`,send,'k'+(ok?'':' idle')),HUD.kit.act('no',f.draft?'Not now':'Cancel',()=>{ui.form=null;ui.err=null;C.closeSide()},{key:'tsk:no'})),
   h('p',{cls:'as tsk9n',hidden:ok},'Title is required.')],ui.err?h('p',{cls:'tsk9err',role:'alert'},ui.err):null,
  /* these fields are what goes, as they stand: nothing else is added, and what is left empty is not sent */
  h('p',{cls:'as'},`Delivers when ${to}\u2019s machine is online. Empty fields are omitted. Doesn\u2019t grant approval, driving, or watch permissions.`))}
function grow(t){if(t.tagName!=='TEXTAREA')return;t.style.height='auto';t.style.height=t.scrollHeight+'px'}
}
