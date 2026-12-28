'use strict';
/* Work asked for, on the project day (DESIGN "Tasks"; src/daemon/tasks.rs). One section after New session, headed as
   "Before today" is: what is open, blocked and done in this project, with who has it and how old the news is. Each task
   is a row in the New session row's geometry: its title and who asked whom stand right-aligned, a thread in the asker's
   colour runs to the now line, and the state and what to do stand in the right column. The thread's end says one thing:
   an open ring, not on their computer yet; a ring at the end, that computer is away; the black bar, it waits for you;
   a dot of its colour, it is there; the owner's strand after the dot, someone has it; their dot at now, done.
   A task carries no right: taking one approves, drives and watches nothing. Words from others are text, never markup. */
{
const C=HUD.core,D=HUD.draw,API=HUD.api,{h,sv}=C;
const T={};HUD.tasks=T;
const LIST=new Map(),FULL=new Map(),PEOPLE=new Map();let seq=-1,loading=new Set(),filled=0;
/* what this page holds open or typed: one form at a time, one task open, one answer being written */
const ui={open:null,form:null,ans:null,who:'Anyone',repo:'Any repository',branch:'Any branch',doneAll:false,busy:false,err:null,ctx:null};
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
 return t.agent?`${you(t.from)?'Your':t.from+'\u2019s'} ${t.agent} ${v} ${whom(t)}, for ${nm(t.from)}`:`${Nm(t.from)} ${v} ${whom(t)}`};
/* expected, not there yet: the asker's pin, a level line, an open ring at now */
const expected=(who,y)=>[D.pin(3,y,who,{r:3.5}),D.fibre(`M3 ${y}H51`,D.col(who),1.5),D.ring(56,y,who,{r:4.4})];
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

/* ---------- the section ---------- */
T.section=(P,g)=>{const L=LIST.get(P.name);if(!L){load(P.name);return null}filled=ui.form?1:0;
 const me=C.me(),vp=C.view()?.projects?.find(p=>p.name===P.name),others=(vp?.people||[]).filter(q=>!q.me).map(q=>q.name);
 /* someone came into the project or left it: what its tasks say changes with it */const pk=(vp?.people||[]).map(q=>q.name+(q.online?'+':'')).join();if(PEOPLE.get(P.name)!==pk){const was=PEOPLE.has(P.name);PEOPLE.set(P.name,pk);if(was)load(P.name)}
 const sm=g.sm,w=g.W-g.pad*2,nx=Math.max(260,g.cw-28),LW=nx-76,RW=Math.max(200,Math.min(330,w-nx-36));
 const sec=h('section',{cls:'tsk9'+(sm?' sm':''),id:'tasks9','aria-label':'Work asked for'});if(!sm)sec.style.setProperty('--tskc',`${LW}px 14px 62px 36px ${RW}px`),sec.style.setProperty('--tskl',LW+'px');
 const all=(L.tasks||[]).filter(t=>t.mine!=='draft'||true);
 /* the filter: by person, repository, branch; offered only where there is a choice */
 const people=[...new Set(all.flatMap(t=>[t.from,t.to]))].sort(),repos=[...new Set(all.map(t=>t.repo).filter(Boolean))].sort(),branches=[...new Set(all.map(t=>t.branch).filter(Boolean))].sort();
 const show=all.filter(t=>(ui.who==='Anyone'||t.from===ui.who||t.to===ui.who||ui.who==='You'&&(you(t.from)||you(t.to)))&&(ui.repo==='Any repository'||t.repo===ui.repo)&&(ui.branch==='Any branch'||t.branch===ui.branch));
 const head=h('div',{cls:'tsk9h'},h('h2',{},'Work asked for'),
  others.length?[D.lnk('Ask for work',()=>openForm('ask',P,others)),D.lnk('Hand over',()=>openForm('handover',P,others))]:null);
 sec.append(head);
 const filt=[];if(people.length>2)filt.push(' for ',D.pick(ui.who,['Anyone',...people.map(p=>you(p)?'You':p)],v=>{ui.who=v;C.redraw()},'Whose work'));
 if(repos.length>1)filt.push(' in ',D.pick(ui.repo,['Any repository',...repos],v=>{ui.repo=v;C.redraw()},'Repository'));
 if(branches.length>1)filt.push(' on ',D.pick(ui.branch,['Any branch',...branches],v=>{ui.branch=v;C.redraw()},'Branch'));
 if(filt.length)sec.append(h('p',{cls:'tsk9s'},'Showing work',...filt,'.'));
 if(L.error)sec.append(D.say(`Huddle could not read the work asked for: ${L.error}`));
 if(ui.form?.P===P.name)sec.append(...form(P,others,g));
 if(!all.length&&!ui.form){sec.append(h('p',{cls:'tsk9e'},others.length?`Nobody in ${P.name} has asked for work yet. What you ask for stays here, with who has it, until it is done.`:`Once someone else is in ${P.name} you can ask them for work here, or hand yours over.`));return sec}
 if(all.length&&!show.length)sec.append(h('p',{cls:'tsk9e'},'Nothing asked for matches. ',D.lnk('Show all of it',()=>{ui.who='Anyone';ui.repo='Any repository';ui.branch='Any branch';C.redraw()})));
 const wait=show.filter(t=>t.draft||(t.mine==='for_me'&&t.state==='asked')),open=show.filter(t=>!wait.includes(t)&&(t.state==='asked'||t.state==='taken')),blocked=show.filter(t=>!wait.includes(t)&&t.state==='blocked'),done=show.filter(t=>SETTLED.has(t.state));
 const group=(title,L,more)=>{/* a handover open in the form above is not shown twice */L=L.filter(t=>!(ui.form?.draft===t.id));if(!L.length)return;sec.append(h('h3',{cls:'tsk9g'},title));for(const t of L){sec.append(row(t,g));if(ui.open===t.id)sec.append(detail(t))}if(more)sec.append(more)};
 group('Waiting for you',wait);group('Open',open);group('Blocked',blocked);
 const D7=Date.now()-7*864e5,recent=done.filter(t=>t.news>=D7),shown=ui.doneAll?done:recent.slice(0,8),hid=done.length-shown.length;
 group('Done, declined or cancelled',shown,hid>0?h('p',{cls:'tsk9s more'},D.lnk(`and ${hid} earlier`,()=>{ui.doneAll=true;C.redraw()})):null);
 return sec};

/* ---------- one task ---------- */
function row(t,g){const open=ui.open===t.id,me=C.me(),from=t.from,to=owner(t);
 const r=h('div',{cls:'tsk9r'+(open?' open':'')+(SETTLED.has(t.state)?' over':''),'data-k':'task:'+t.id,'data-state':t.draft?'draft':t.state});
 const meta=[t.repo?[t.repo,t.branch?' '+t.branch:'']:null,`${t.draft?'prepared':'asked'} ${D.when(t.at)}`].filter(Boolean).map((x,i)=>i?[' \u00b7 ',x]:x);
 const toggle=()=>{ui.open=open?null:t.id;ui.ans=null;if(!open)loadFull(t.id);C.redraw()};
 const lab=h('div',{cls:'tsk9l'},h('button',{cls:'nm9','aria-expanded':String(open),'data-k':'tt:'+t.id,on:toggle},t.title),h('p',{},asked(t)),h('small',{},...meta));
 /* the drawing: 62 wide, ending at the now line */
 const s=D.svg(62,30),y=15,c=D.col(from),oc=D.col(to);s.classList.add('tsk9d');
 const end=t.draft||(t.mine==='for_me'&&t.state==='asked')?'held':t.state==='asked'&&!t.arrived?'open':'given';
 if(SETTLED.has(t.state)&&t.state!=='done'){s.append(D.fibre(`M3 ${y}H52`,'var(--bar)',1.5),D.cut(52,y,{half:7}))}
 else if(t.state==='asked'&&!t.arrived&&t.away!=null){/* their computer is away: the thread waits at a ring at its end */s.append(D.fibre(`M3 ${y}H50`,c,1.5),...[].concat(D.away(56,y,to)))}
 else if(end==='open')s.append(...expected(from,y));
 else if(t.state==='asked'||t.draft){const k=D.thread({x:3,y},{x:end==='held'?54:end==='open'?50:52,y},from,{level:true,end,free:true});s.append(...k.line,...k.end)}
 else{/* someone has it: the asker's thread gives it, the owner's strand goes on to now (blocked: it stops short; done: their dot at now) */
  const k=D.thread({x:3,y},{x:24,y},from,{level:true,end:'given',free:true});s.append(...k.line,...k.end);
  s.append(D.fibre(`M31 ${y}H${t.state==='blocked'?44:56}`,oc,t.state==='blocked'?1.5:3));if(t.state==='done')s.append(D.pin(56,y,to,{r:4.5}))}
 const right=h('div',{cls:'tsk9a'},h('p',{cls:'st'},stateWords(t)),news(t),acts(t));
 r.append(lab,h('span'),s,h('span'),right);return r}
function stateWords(t){
 if(t.left)return`${t.left}. ${SETTLED.has(t.state)?'':'Nothing more comes or goes for it.'}`;
 return t.line}
/* how old the news is, and whether the other side can be reached to hear more */
function news(t){if(t.draft)return null;const other=you(t.to)?t.from:t.to,out=[];
 if(!SETTLED.has(t.state)){if(t.away!=null&&t.arrived)out.push(`${other}\u2019s computer is away${t.away>0?' since '+D.when(t.away):''}: this is the last news from it.`);
  else if(Date.now()-t.news>3*3600e3)out.push(`No news for ${ago(t.news).replace(' ago','')}.`);
  else if(Date.now()-t.news>600e3)out.push(`Last news ${ago(t.news)}.`)}
 return out.length?h('small',{},out.join(' ')):null}
/* one filled button on the screen: the first thing that waits for this person; the others are drawn open */
const pill=()=>filled++?'k o':'k';
/* what this person can do: the one asked takes, says how it goes, blocked, the result, or declines; the asker cancels */
function acts(t){const can=new Set(t.can||[]),A=ui.ans?.id===t.id?ui.ans:null;
 if(A)return answerForm(t,A);
 const out=[],say=(k,w)=>()=>{ui.ans={id:t.id,kind:k,words:'',label:w};C.redraw();requestAnimationFrame(()=>C.$(`#tka9`)?.focus())};
 if(can.has('send'))out.push(D.btn('Read and send',()=>openDraft(t),pill()),D.lnk('Do not send',()=>act({act:'discard',id:t.id},()=>C.say('The handover was not sent, and is gone.'))));
 if(can.has('take'))out.push(D.btn('Take it',()=>act({act:'answer',id:t.id,kind:'take',words:''}),pill()));
 if(can.has('progress')&&t.state!=='asked')out.push(D.lnk('Say how it goes',say('progress','How it goes')));
 if(can.has('blocked')&&t.state!=='asked')out.push(D.lnk(t.state==='blocked'?'Still blocked':'Blocked',say('blocked','What blocks it')));
 if(can.has('result')&&t.state!=='asked')out.push(D.lnk('Give the result',say('result','The result')));
 if(can.has('decline'))out.push(D.lnk('Decline',say('decline','Why, if you want to say')));
 if(can.has('cancel'))out.push(D.lnk('Cancel it',()=>act({act:'answer',id:t.id,kind:'cancel',words:''})));
 if(ui.err&&ui.errFor===t.id)out.push(h('p',{cls:'tsk9err',role:'alert'},ui.err));
 return out.length?h('div',{cls:'tsk9b'},out):null}
function answerForm(t,A){const need=A.kind!=='decline',ta=h('textarea',{id:'tka9',cls:'f9 sm tsk9t',rows:'2',maxlength:'1000','aria-label':A.label,placeholder:A.label});ta.value=A.words;
 const go=()=>{const w=A.words.trim();if(need&&!w){ta.focus();return}act({act:'answer',id:t.id,kind:A.kind,words:w},()=>{ui.ans=null})};
 const sb=D.btn(A.kind==='decline'?'Decline it':A.kind==='result'?'Give it':'Send',go,'k'+(need&&!A.words.trim()?' idle':''));
 ta.oninput=()=>{A.words=ta.value;sb.classList.toggle('idle',need&&!ta.value.trim())};ta.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();go()}if(e.key==='Escape'){ui.ans=null;C.redraw()}};
 return h('div',{cls:'tsk9w'},ta,h('div',{cls:'tsk9b'},sb,D.lnk('Not now',()=>{ui.ans=null;C.redraw()})),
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
  F.events?h('ol',{cls:'tsk9h2'},F.events.filter(e=>e.kind!=='arrived'||true).map(e=>h('li',{cls:e.counted?'':'off'},h('span',{},D.when(e.at)),' ',h('b',{},e.agent?`${Nm(e.by)}\u2019s ${e.agent}`:Nm(e.by)),' ',said(e),e.counted?null:h('small',{},' (after it was settled: not counted)')))):null,
  h('p',{cls:'tsk9s'},'A task gives no right: taking it approves, drives and watches nothing.'));
 return box}
const said=e=>{const w=e.words?': '+e.words:'.';return{arrived:'had it on their computer.',take:'took it.',decline:'declined it'+w,progress:'said how it goes'+w,blocked:'is blocked'+w,result:'gave the result'+w,cancel:'cancelled it.',refused:'could not take it'+w}[e.kind]||e.kind+w};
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
  h('small',{},`It reaches ${to}\u2019s computer when it is on. It gives no right to approve, drive or watch.`));
 const s=D.svg(62,30);s.classList.add('tsk9d');s.append(...expected(me,15));
 const filled9=()=>f.title.trim()&&(hand||f.goal.trim()),ok=filled9(),send=()=>{if(!filled9()){C.$('#tasks9 [data-k="f:Title"]')?.focus();return}
  const H=hand?{decisions:f.decisions.trim(),revision:f.revision.trim(),remaining:f.remaining.trim(),tests:f.tests.trim(),files:f.files.split('\n').map(x=>x.trim()).filter(Boolean)}:undefined;
  const b=f.draft?{act:'send',id:f.draft,title:f.title.trim(),goal:f.goal.trim(),done_when:f.done.trim(),handover:H}:{act:'ask',to:f.sess?`${to}/${f.sess}`:to,title:f.title.trim(),goal:f.goal.trim(),done_when:f.done.trim(),project:P.name,key:f.key,handover:H,repo:f.repo.trim()||undefined,branch:f.branch.trim()||undefined,send:true};
  act(b,r=>{ui.form=null;C.say(r?.said||`Sent to ${to}.`)})};
 const right=h('div',{cls:'tsk9a'},h('div',{cls:'tsk9b'},D.btn(`Send to ${to}`,send,'k'+(ok?'':' idle')),D.lnk(f.draft?'Not now':'Do not send',()=>{ui.form=null;ui.err=null;C.redraw()})),ui.busy?h('small',{},'Sending.'):null,ui.err?h('p',{cls:'tsk9err',role:'alert'},ui.err):null);
 const top=h('div',{cls:'tsk9r form'},lab,h('span'),s,h('span'),right);
 const fld=(key,label,o={})=>{const ta=h(o.one?'input':'textarea',{cls:'f9 '+(o.one?'mid':'sm tsk9t'),'aria-label':label,'data-k':'f:'+label,maxlength:String(o.max||2000),placeholder:o.ph||'',rows:o.one?null:'1',spellcheck:'false'});ta.value=f[key];
  ta.oninput=()=>{f[key]=ta.value;grow(ta);const b=C.$('#tasks9 .tsk9r.form .k');if(b)b.classList.toggle('idle',!(f.title.trim()&&(hand||f.goal.trim())));pv()};ta.onkeydown=e=>e.stopPropagation();requestAnimationFrame(()=>grow(ta));
  return h('label',{cls:'tsk9q'},h('span',{},label),ta)};
 const fields=h('div',{cls:'tsk9o form'},fld('title','Title',{one:1,max:120,ph:hand?'What you hand over, in a few words':'What you ask for, in a few words'}),fld('goal','Goal',{ph:'What it is for'}),fld('done','Done when',{max:800,ph:'How you will both know it is done'}),
  hand?[fld('decisions','Decisions made'),fld('remaining','What remains'),fld('tests','Tests run'),fld('files','Files, one a line',{rows:3,max:8200}),
   h('div',{cls:'tsk9w3'},fld('repo','Repository',{one:1,max:200}),fld('branch','Branch',{one:1,max:200}),fld('revision','Revision',{one:1,max:64}))]:null);
 /* what goes, whole: the words exactly as they will reach them, and nothing that was left empty */
 const prev=h('div',{cls:'tsk9o pv','aria-live':'polite'});const pv=()=>{const P2=[],part=(k,v)=>{if(v&&String(v).trim())P2.push(h('h4',{},k),h('p',{cls:'tsk9x'},v.trim()))};
  part('Title',f.title);part('Goal',f.goal);part('Done when',f.done);if(hand){part('Decisions made',f.decisions);part('Where',[f.repo,f.branch,f.revision.slice(0,12)].filter(x=>x&&x.trim()).join(' \u00b7 '));part('What remains',f.remaining);part('Tests run',f.tests);const fl=f.files.split('\n').map(x=>x.trim()).filter(Boolean);if(fl.length)P2.push(h('h4',{},`Files (${fl.length}${fl.length>40?': 40 at most, take some out':''})`),h('ul',{cls:'tsk9f'},fl.map(x=>h('li',{cls:'mono'},x))))}
  prev.replaceChildren(h('h4',{cls:'pvh'},`What ${to} gets, as it will go`),...(P2.length?P2:[h('p',{cls:'tsk9s'},'Nothing yet: what you type above is shown here as it will go. Fields left empty are not sent.')]))};pv();
 return[top,h('div',{cls:'tsk9r body'},fields,h('span'),h('span'),h('span'),prev)]}
function grow(t){if(t.tagName!=='TEXTAREA')return;t.style.height='auto';t.style.height=t.scrollHeight+'px'}
}
