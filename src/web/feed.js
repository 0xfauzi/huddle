'use strict';
/* The project day's account (issues 30 and 32): under the day, on the left, what happened, one short line each, in time
   order (when, who, which session, what), following the newest while the person reads at its end; on the right, what is
   true now: what waits, who works on what, which computers are away, each with how old it is and whether Huddle on
   this computer saw it or was told it by another computer. Nothing is guessed from silence: a session that said
   nothing for an hour is "last heard 60 minutes ago", never done, stuck or busy.
   Lines come from GET /api/feed (web/feed.rs) by a cursor: a page that lost its link asks from where it was and gets
   each event once; a line that came late stands at its time with when it came; a time the page could not reach Huddle
   is said where it was. What waits and who works come from the day's own view: this is an index of the rows, which keep
   their own buttons. */
{
const C=HUD.core,D=HUD.draw,API=HUD.api,{h}=C;
const F={};HUD.feed=F;
const MIN=60000,LATE=90000,KEEP=4000/* lines kept, the newest */,ASK=4000/* ms between asks while shown */;
const LINES=new Map();let NEXT=0,UP=null,ASKING=null,FIRST=true,DOWN=null,LAST_OK=0,PEOPLE=null,PEOPLE_AT=0;
const GAPS=[];/* {from,to,why}: times this page could not reach Huddle, or Huddle started again */
const ui={who:'',agent:'',kind:'',repo:'',branch:''/* '?': not known here */,file:'',follow:true,hold:false,seen:0,top:null,shown:false,proj:null};
let SEC=null,LIST=null,NOTE=null,NOW=null,LEFT=null,PICK=null,HELD=null,IO=null,TICK=0;

/* ---------- asking Huddle ---------- */
async function ask(){if(ASKING)return ASKING;ASKING=(async()=>{let got=0;
 try{for(let i=0;i<20;i++){const r=await API.feed(NEXT,FIRST?C.since()||0:0);if(!r)return got;/* an older Huddle: nothing to show, and the section says so */
   const t=Date.now();if(DOWN!=null){GAPS.push({from:DOWN,to:t,why:UP!=null&&r.up!==UP?'restart':'link'});DOWN=null}else if(UP!=null&&r.up!==UP)GAPS.push({from:LAST_OK,to:t,why:'restart'});
   UP=r.up;LAST_OK=t;FIRST=false;
   for(const l of r.lines||[])if(!LINES.has(l.id)){LINES.set(l.id,l);got++}
   NEXT=Math.max(NEXT,r.next||0);if(!r.more)break}
  if(LINES.size>KEEP){const ids=[...LINES.keys()].sort((a,b)=>a-b);for(const id of ids.slice(0,LINES.size-KEEP))LINES.delete(id)}
 }catch(e){if(DOWN==null)DOWN=LAST_OK||Date.now()}
 finally{ASKING=null}
 if(got||DOWN!=null)paint();return got})();return ASKING}
F.state=()=>({...ui});
F.missing=()=>NEXT===0&&!FIRST&&!LINES.size&&UP==null;
/* who is away, and since when: asked now and then, not on every drawing */
function people(){if(Date.now()-PEOPLE_AT<15000)return;PEOPLE_AT=Date.now();API.people().then(p=>{PEOPLE=p.people||[];paint()}).catch(()=>{})}

/* ---------- words ---------- */
const pl=(n,w)=>C.plural(n,w).replace(' ','\u00a0');
const ago=(ms,now=Date.now())=>{const m=Math.max(0,Math.round((now-ms)/MIN));return m<1?'just\u00a0now':m<60?`${pl(m,'minute')}\u00a0ago`:(w=>/^\d/.test(w)?'at\u00a0'+w:w)(at9(ms))};
const for9=(ms,now=Date.now())=>{const m=Math.round((now-ms)/MIN);return m>=1&&m<60?` for ${pl(m,'minute')}`:` since\u00a0${at9(ms)}`};
function at9(ms){return ms>=new Date().setHours(0,0,0,0)?C.hm(ms):C.dayWord(ms)+' '+C.hm(ms)}
const you=p=>p===C.me()?'you':p,You=p=>p===C.me()?'You':p;
const sessOf=id=>(C.view()?.sessions||[]).find(s=>s.id===id);
const name=l=>{const s=sessOf(l.session);return s?.label||l.label||C.agentName(l.agent)/* (as on its row of the day: no codes) */};
const where=l=>l.here?'seen here':`told by ${l.person===C.me()?'your':C.poss(l.person)} ${l.machine}`;
const files=fs=>{const b=[...new Set(fs.map(C.base))];return b.length<=3?C.list(b):`${b.slice(0,2).join(', ')} and ${b.length-2} more`};

/* ---------- the lines, as shown ---------- */
function inProject(l,P){return(l.projects||[]).includes(P.name)}
function passes(l){if(ui.who&&(ui.who==='me'?l.person!==C.me():l.person!==ui.who))return false;if(ui.agent&&l.agent!==ui.agent)return false;
 if(ui.kind==='change'&&l.kind!=='change')return false;if(ui.kind==='turn'&&!/^(prompt|stop)$/.test(l.kind))return false;if(ui.kind==='life'&&!/^(start|end)$/.test(l.kind))return false;
 if(ui.repo&&l.repo!==ui.repo||ui.file&&fkey(l)!==ui.file)return false;if(ui.branch&&(l.branch||'?')!==ui.branch)return false;return true}
/* a file is one of one repository: the same path in two is two files */
const fkey=l=>l.kind==='change'&&l.file?`${l.repo||''}\n${l.file}`:null;
const narrowed=()=>!!(ui.who||ui.agent||ui.kind||ui.repo||ui.branch||ui.file);
const whole=()=>{ui.who=ui.agent=ui.kind=ui.repo=ui.branch=ui.file='';ui.follow=true;moved()};
/* a choice made: what stays glides to its new place, as in every other drawing (kit.js) */
const moved=()=>HUD.kit?.glide?HUD.kit.glide(paint,()=>ui.proj):paint();
/* rows: what one session did in one minute of the clock is one row ("dan's rate-limit changed limit.rs and config.rs,
   and ended"); a start just before the first prompt goes with that prompt. Rows show the minute only, so taking a later
   event of the same minute into an earlier row keeps them in time order */
const ACTS=['start','change','stop','end'];
function rows(P){const L=[...LINES.values()].filter(l=>inProject(l,P)&&passes(l)).sort((a,b)=>a.at-b.at||a.id-b.id),out=[],last=new Map();
 for(const l of L){const k=l.session+'|'+l.person,p=last.get(k);
  if(p&&Math.floor(l.at/MIN)===Math.floor(p.at0/MIN)&&ACTS.includes(l.kind)&&p.kind!=='prompt'&&!p.late&&!isLate(l)/* a line that came late keeps its own row, and says when it came */){
   if(!p.acts.includes(l.kind))p.acts.push(l.kind);if(l.file&&!p.files.includes(l.file))p.files.push(l.file);p.ids.push(l.id);p.at=l.at;p.max=Math.max(p.max,l.id);if(l.kind==='stop'&&l.turn_at)p.turn_at=p.turn_at||l.turn_at;continue}
  if(p&&l.kind==='prompt'&&!p.late&&!isLate(l)&&(!l.by||l.by===l.person)&&Math.floor(l.at/MIN)===Math.floor(p.at0/MIN)&&p.acts.length===1&&p.acts[0]==='start'&&p===out.at(-1)){Object.assign(p,{...l,at0:p.at0,acts:['start'],ids:[...p.ids,l.id],files:[],late:p.late||isLate(l),max:Math.max(p.max,l.id),started:true});continue}
  const r={...l,at0:l.at,ids:[l.id],files:l.file?[l.file]:[],acts:ACTS.includes(l.kind)?[l.kind]:[],late:isLate(l),max:l.id};out.push(r);last.set(k,r)}
 return out}
const isLate=l=>!l.here&&l.told-l.at>LATE;
/* one line, as a person says it: "bob's deploy-fix changed run.sh", "You asked migrations: ...", "Your migrations finished its turn" */
function what(r){const w=r.acts.map(k=>({start:'started',change:'changed '+files(r.files),stop:'finished its turn',end:'ended'})[k]);return w.length<2?w[0]||r.kind:w.length===2&&!w[0].includes(' and ')?w.join(' and '):w.slice(0,-1).join(', ')+', and '+w.at(-1)}
function lineEl(r){const go=()=>{if(r.kind==='prompt'||r.kind==='stop')HUD.nav.session(r.session,r.turn_at||r.at);else HUD.nav.session(r.session)};
 const me=C.me(),own=r.person===me,asker=r.by||r.person;
 /* only a session this page can open goes to it; another's session goes to its row on the day */
 const sess=h('button',{cls:'lnk hap9n',on:sessOf(r.session)?.role||own?go:()=>HUD.nav.wait(r.session),'aria-label':`${name(r)}: open ${r.kind==='prompt'||r.kind==='stop'?'that turn':sessOf(r.session)?.role||own?'the session':'its row'}`},name(r));
 const said=r.kind==='prompt'&&r.woke?[h('b',{},own?'Your':C.poss(r.person)),' ',sess,' went on',r.prompt?[': ',h('span',{cls:'hap9w'},r.prompt)]:'']:r.kind==='prompt'?[h('b',{},asker===me?'You':asker),r.started?' started ':' asked ',own||asker===r.person?null:[C.poss(r.person),' '],sess,r.started?' and asked':'',r.prompt?[': ',h('q',{},C.unframe(r.prompt))]:' something']
  :[h('b',{},own?'Your':C.poss(r.person)),' ',sess,' ',h('span',{cls:'hap9w',title:r.files.length>3?r.files.map(C.base).join('\n'):null},/* a file's name is one word: never cut at its hyphen */...what(r).split(/(\S*-\S*)/).map((w,i)=>i%2&&w.length<=40?h('span',{cls:'nwrap9'},w):w))];
 const li=h('li',{'data-id':r.max,cls:'hap9r'+(r.late?' late':'')},h('time',{datetime:new Date(r.at0).toISOString()},C.hm(r.at0)),
  h('i',{cls:'hap9s','aria-hidden':'true'}),h('span',{cls:'hap9c'},said,r.late?h('small',{},`came at ${C.hm(r.told)}, ${where(r)}`):null));
 li.style.setProperty('--who',C.col(r.person));return li}
function gapEl(g){return h('li',{cls:'hap9g'},h('time',{},C.hm(g.from)),h('span',{},g.why==='restart'?`Huddle on this computer started again; this page heard nothing from ${C.hm(g.from)} to ${C.hm(g.to)}. What it kept of that time is in its place.`:`This page could not reach Huddle from ${C.hm(g.from)} to ${C.hm(g.to)}. What Huddle kept of that time is in its place.`))}

/* ---------- following the newest ---------- */
const atEnd=()=>!LIST||LIST.scrollHeight-LIST.scrollTop-LIST.clientHeight<6;
const newest=P=>!P?0:Math.max(0,...[...LINES.values()].filter(l=>inProject(l,P)&&passes(l)).map(l=>l.id));
/* counted as rows, as shown, not as events */
const unseen=P=>rows(P).filter(r=>r.max>ui.seen).length;
F.unseen=()=>{const P=cur();return P?unseen(P):0};
function settle(){if(!LIST)return;const P=cur();if(!P)return;
 if(ui.follow&&!ui.hold){LIST.scrollTop=LIST.scrollHeight;if(ui.shown)ui.seen=newest(P)}
 note(P)}
function note(P){if(!NOTE||!P)return;/* the list is let go of as another screen opens: no project is shown then */const n=unseen(P);
 put(NOTE,[h('span',{},...(ui.follow&&!ui.hold?[`Follows the newest${n&&!ui.shown?`; ${n} new since you looked`:''}.`]
  :ui.hold&&ui.follow?['Held still while the pointer or keyboard is on it',n?`; ${n} new below`:'','.']
  :[n?`${n} new ${n===1?'line':'lines'} since you scrolled up. `:'You scrolled up: new lines wait below. ',D.lnk(n?'Go to them':'Go to the newest',()=>{ui.follow=true;ui.hold=false;LIST.scrollTop=LIST.scrollHeight;ui.seen=newest(P);note(P);people9()})]))]);
 people9()}
/* the line above the day says how many are new, and goes there */
function people9(){const P=cur();if(P&&TOP?.isConnected)put(TOP,glance(P)||[])}

/* ---------- now ---------- */
function nowEl(P){const V=C.view(),me=C.me(),t=Date.now();if(!V)return null;
 const ss=P.sessions.filter(s=>!s.box),ids=new Set(ss.map(s=>s.id));
 /* which computers of the project's people are away now, by "person/machine" */
 const gone=new Map();if(PEOPLE)for(const p of P.people||[]){if(p.me)continue;const pp=PEOPLE.find(x=>x.name===p.name);for(const m of pp?.machines||[])if(!m.online&&(p.machines||[]).includes(m.name))gone.set(p.name+'/'+m.name,m.since||null)}
 /* where a fact came from is said only where it matters: a computer that is away, whose last word may be old */
 const src=s=>s&&!s.mine&&gone.has(s.person+'/'+s.machine)?`Told by ${C.poss(s.person)} ${s.machine} before it went away.`:null;
 /* the session's name goes to it: its turn or its row on the day */
 const sl=(s,fb)=>{if(!s)return fb;const b=D.lnk(s.label||C.agentName(s.agent),()=>HUD.nav.wait(s.id));b.classList.add('hap9n');return b};
 const item=(parts,note)=>h('li',{},h('span',{},...parts.flat(),'.'),note?[' ',h('small',{},note)]:null);
 const waits=[];
 for(const w of V.waiting||[])if(!w.session||ids.has(w.session)){const s=sessOf(w.session),fr=String(w.from||'').split('/')[0],go=D.lnk(
   {held:`${C.poss(fr)} message waits for you`,question:`${s?.label||'A session'} asks you something`,permission:`${s?.label||'A live session'} asks to go on`,suggestion:`${fr} suggests a prompt`,approval:`${fr} asks you to approve`}[w.kind]||'Something waits for you',()=>HUD.nav.wait(w.session||'',w.kind));
  waits.push({at:w.at,el:item([go,w.kind==='approval'?`, answer by\u00a0${C.hm(w.at)}`:for9(w.at,t)],src(s))})}
 for(const g of V.gates||[])if(ids.has(g.session)){const s=sessOf(g.session),who=g.approvers?.map(a=>a.name)||[];
  waits.push({at:g.at,el:item([sl(s,'Your session'),` waits for ${C.list(who)||'an approver'} to allow it`,for9(g.at,t)])})}
 for(const s of ss)if(s.waits&&!s.mine&&!(s.waits.people||[]).includes(me))waits.push({at:s.last_at,el:item([`${C.poss(s.person)} `,sl(s),` waits for ${C.list(s.waits.people)} to answer, until\u00a0${C.hm(s.waits.until)}`],src(s))});
 for(const m of V.messages||[])if(m.dir==='sent'&&m.stage==='held'&&(ids.has(m.from_session)||ids.has(m.to_session))){const s=sessOf(m.from_session),to=String(m.to).split('/')[0],at=m.stage_at||m.at;
  waits.push({at,el:item([s?['Your message from ',sl(s)]:'Your message',` is held on ${C.poss(to)} computer for them`,for9(at,t)])})}
 /* someone asks to join a live session of yours, and a teammate's live session waits for you to join: both wait,
    so "nothing waits" is never said while one does (pair.md F10) */
 for(const m of HUD.screens.write?.asked?.()||[])if(ids.has(m.session)){const s=sessOf(m.session),fr=String(m.from||'').split('/')[0];
  waits.push({at:m.at,el:item([`${fr} asks to join `,sl(s,'your session'),for9(m.at,t)])})}
 for(const j of HUD.told?.joins?.()||[])if(ids.has(j.session)){const s=sessOf(j.session);
  waits.push({at:j.at||t,el:item([sl(s,'A session'),` runs now and waits for you to join`])})}
 /* work asked for that waits, for this person or for whom they asked (tasks.js): its title goes to its row */
 for(const w of HUD.tasks?.waits?.(P.name)||[]){const li=item([...w.parts,for9(w.at,t)]);if(w.key)li.dataset.fy=w.key;waits.push({at:w.at,el:li})}
 waits.sort((a,b)=>a.at-b.at);
 /* work this person asked for that is finished or declined, until they read it: new for them, and nothing to answer (tasks.js) */
 const news=(HUD.tasks?.news?.(P.name)||[]).map(n=>{const li=item([...n.parts,' ',ago(n.at,t)]);li.dataset.fy=n.key;return li});
 /* who works on what: open sessions, what each last did and how long ago, and its agent's own word when it says one */
 const run=ss.filter(s=>s.end==null).sort((a,b)=>b.last_at-a.last_at).map(s=>{const lc=[...LINES.values()].filter(l=>l.session===s.id&&l.kind==='change').sort((a,b)=>b.at-a.at)[0];
  const st=s.state==='busy'?'; its agent says it is working':s.state==='idle'?'; its agent says it waits for a prompt':'';
  const last=lc&&lc.at>=s.last_at-MIN?`changed ${C.base(lc.file)} ${ago(lc.at,t)}`:`was last heard from ${ago(s.last_at,t)}`;
  return item([h('b',{},s.mine?'Your':C.poss(s.person)),' ',sl(s),` ${last}${st}`],src(s))});
 const away=[...gone].map(([k,since])=>{const[p,m]=k.split('/');return h('li',{},h('span',{},`${C.poss(p)} ${m} is away${since?for9(since,t):''}. What its sessions do meanwhile reaches you when it is back.`))});
 const boxes=(V.boxes||[]).filter(b=>(b.projects||[]).includes(P.name));
 const sec=[h('h2',{},'Now')];
 if(waits.length)sec.push(h('h3',{},waits.length===1?'One thing waits':`${waits.length} things wait`),h('ul',{},waits.map(w=>w.el)));
 if(news.length)sec.push(h('h3',{},news.length===1?'One thing is new for you':`${news.length} things are new for you`),h('ul',{},news));
 if(run.length)sec.push(h('h3',{},run.length===1?'One session is open':`${run.length} sessions are open`),h('ul',{},run));
 if(away.length)sec.push(h('h3',{},'Away'),h('ul',{},away));
 if(!run.length){const bx=boxes.filter(b=>!b.mine);
  if(bx.length)sec.push(h('p',{cls:'hap9e'},`${C.list([...new Set(bx.map(b=>b.person))])} ${bx.length===1?'has a mailbox':'have mailboxes'} in ${P.name} (${C.list(bx.map(b=>b.name))}). A mailbox does no work of its own, so nothing here says what they do.`));
  else sec.push(h('p',{cls:'hap9e'},`No session in ${P.name} is open, as far as Huddle on this computer knows.`))}
 if(!waits.length&&run.length&&(P.people||[]).some(p=>!p.me))sec.push(h('p',{cls:'hap9e'},`Nothing in ${P.name} waits for anyone, as far as this computer knows.`));
 return sec}

/* ---------- the section ---------- */
/* A part is drawn anew only when what it says changed: asked every few seconds, it would otherwise take the keyboard's
   place and an open choice away each time. When it did change, the keyboard goes back to the button of the same words. */
function put(el,nodes,more=''/* what the drawing does not show, but holds */){const ns=nodes.filter(Boolean),was=el.k9;if(was&&was.more===more&&was.ns.length===ns.length&&ns.every((n,i)=>n.isEqualNode(was.ns[i])))return false;
 const a=document.activeElement,held=a&&a!==el&&el.contains(a)?a:null,id=held?.closest('[data-id]')?.dataset.id,say=held?.textContent;
 el.k9={more,ns:ns.map(n=>n.cloneNode(true))}/* as drawn, before anything marks it */;el.replaceChildren(...ns);
 if(held){const bs=[...el.querySelectorAll('button')].filter(b=>b.textContent===say);(bs.find(b=>b.closest('[data-id]')?.dataset.id===id)||bs[0])?.focus({preventScroll:true})}
 return true}
const cur=()=>ui.proj&&C.proj().find(p=>p.name===ui.proj)||null;
const whose=P=>{const L=[...LINES.values()].filter(l=>inProject(l,P));return[[...new Set(L.map(l=>l.person))].filter(p=>p!==C.me()).sort(),[...new Set(L.map(l=>l.agent))].sort()]};
/* the repositories, branches and files there are to choose from; one alone is no choice. A branch is the one its turn
   began on, where this computer keeps that turn; of the others it is not known, and that is a choice too. The files
   are those changed last, each by as much of its path as tells it apart */
const FILES=20;
function wheres(P){const L=[...LINES.values()].filter(l=>inProject(l,P)),set=(L,has)=>{const s=[...new Set(L.filter(Boolean))];if(has&&!s.includes(has))s.push(has);return s};
 const repos=set(L.map(l=>l.repo),ui.repo).sort(),br=set(L.map(l=>l.branch),ui.branch==='?'?'':ui.branch).sort(),dark=br.length>0&&L.some(l=>!l.branch&&!/^(start|end)$/.test(l.kind));
 const all=set(L.filter(l=>l.kind==='change').sort((a,b)=>b.at-a.at).map(fkey)),fs=all.slice(0,FILES);if(ui.file&&!fs.includes(ui.file))fs.push(ui.file);
 const cut=f=>f.split('\n'),nm=f=>{const[r,p]=cut(f),w=p.split('/');for(let k=1;k<=w.length;k++){const n=w.slice(-k).join('/');if(!fs.some(o=>o!==f&&(cut(o)[1]===n||cut(o)[1].endsWith('/'+n))))return n}return`${p} in ${r}`};
 return{repos,branches:[...br.map(b=>[b,b]),...(dark||ui.branch==='?'?[['?','a branch not known here']]:[])],files:fs.map(f=>[f,nm(f)]),more:all.length>FILES}}
function filters(P){const[ps,ag]=whose(P),K=HUD.kit,me=C.me(),go=(k,v)=>{ui[k]=v;ui.follow=true;moved()};
 /* the filters stand open (docs/look.md): whose sessions are the people in their colours, pressed again for everyone;
    what, and which agent, are one of a few; a list opens only where there can be many (repositories, branches, files) */
 const people=[me,...ps.filter(p=>p!==me)],on=new Set(ui.who==='me'?[me]:ui.who?[ui.who]:[]);
 const row=[/* (one alone is no choice) */people.length>1||ui.who?K.who({key:'hap9:who',label:'Whose sessions',people,on,set:(p,x)=>go('who',x?(p===me?'me':p):'')}):null,
  K.one({key:'hap9:kind',label:'What',opts:[['','All'],['change','Files','file'],['turn','Turns','msg'],['life','Starts and ends','start']],at:ui.kind,set:v=>go('kind',v)})];
 if(ag.length>1||ui.agent)row.push(choice('hap9:agent','Which agent',ui.agent,[['','Every agent'],...ag.map(a=>[a,C.agentName(a)])],v=>go('agent',v)));
 row.push(...where9(P));
 if(narrowed())row.push(K.ib('x','Show everything',whole,{key:'hap9:all',cls:'q'}));
 return h('div',{cls:'hap9f'},h('div',{cls:'hap9fr'},row),...left9(P).map(t=>h('p',{cls:'hap9fl'},t)))}
/* one of a few, all in view; a list that opens only where there are more than four */
function choice(key,label,at,opts,set){if(opts.length<=4)return HUD.kit.one({key,label,opts,at,set});
 const cur=opts.find(o=>o[0]===at)||opts[0];return h('span',{cls:'hap9pk'},D.pick(cur[1],opts,set,label))}
/* where: offered only where there is more than one to choose from */
function where9(P){const W=wheres(P),set=k=>v=>{ui[k]=v;ui.follow=true;moved()},out=[];
 if(W.repos.length>1||ui.repo)out.push(choice('hap9:repo','In which repository',ui.repo,[['','Every repository'],...W.repos.map(r=>[r,r])],set('repo')));
 if(W.branches.length>1||ui.branch)out.push(choice('hap9:branch','On which branch',ui.branch,[['','Every branch'],...W.branches],set('branch')));
 if(W.files.length>1||ui.file)out.push(choice('hap9:file',W.more?`Which file, of the ${FILES} changed last`:'Which file',ui.file,[['','Any file'],...W.files],set('file')));
 return out}
function left9(P){if(!ui.branch||ui.branch==='?')return[];const b=ui.branch;ui.branch='?';const n=rows(P).length;ui.branch=b;return n?[`${pl(n,'line')} whose branch is not known here ${n===1?'is':'are'} left out.`]:[]}
function build(P){const R=rows(P),items=[];let gi=0;const G=GAPS.filter(g=>g.to>=(C.since()||0)).sort((a,b)=>a.from-b.from);
 for(const r of R){while(gi<G.length&&G[gi].from<=r.at0)items.push(gapEl(G[gi++]));items.push(lineEl(r))}while(gi<G.length)items.push(gapEl(G[gi++]));
 return items}
function paint(){const P=cur();if(!P||!SEC||!SEC.isConnected)return;const keep=LIST?LIST.scrollTop:0,wasEnd=atEnd();
 const R=build(P),any=R.some(e=>e.classList.contains('hap9r'));
 if(!LIST){LIST=h('ol',{cls:'hap9l',tabindex:'0','aria-labelledby':'hap9h',role:'log','aria-live':'off'});
  LIST.addEventListener('scroll',()=>{cut();if(ui.painting)return;const e=atEnd();/* only a person's own hand lets go of the newest: a list the drawing made shorter, or put back at its top, goes on following */if(!e&&ui.follow&&!ui.down&&performance.now()-(ui.hand||0)>900){if(!ui.hold)LIST.scrollTop=LIST.scrollHeight;return}if(e!==ui.follow&&cur()){ui.follow=e;if(e)ui.seen=newest(cur());note(cur())}},{passive:true});
  /* a wheel or key upward is the person's own: following stops at once, before the smooth scroll it starts has ended */
  const up=()=>{if(ui.follow){ui.follow=false;note(cur())}};for(const k of['wheel','touchmove','keydown'])LIST.addEventListener(k,()=>{ui.hand=performance.now()},{passive:true});LIST.addEventListener('pointerdown',()=>{ui.down=true});addEventListener('pointerup',()=>{if(ui.down){ui.down=false;ui.hand=performance.now()}});
  LIST.addEventListener('wheel',e=>{if(e.deltaY<0)up()},{passive:true});LIST.addEventListener('keydown',e=>{if(/^(ArrowUp|PageUp|Home)$/.test(e.key))up()});
  const hold=on=>()=>{/* pointed at or focused, the list is in sight, whatever the observer has said yet: what stands at its end is seen */if(on&&!ui.hold&&ui.follow&&atEnd()&&cur())ui.seen=newest(cur());ui.hold=on;if(!on&&ui.follow)settle();else note(cur())};
  LIST.addEventListener('pointerenter',hold(true));LIST.addEventListener('pointerleave',hold(false));LIST.addEventListener('focusin',hold(true));LIST.addEventListener('focusout',e=>{if(!LIST.contains(e.relatedTarget))hold(false)()})}
 ui.painting=true;put(LIST,any?R:[h('li',{cls:'hap9e'},LINES.size||!F.missing()?narrowed()&&[...LINES.values()].some(l=>inProject(l,P))?`Nothing that happened in ${P.name} today matches what you chose.`:`Nothing happened in ${P.name} today that this page may show. `+'Sessions of yours and of teammates in this project show here as they start, change files and end.':'This Huddle does not keep an account of the day yet.'),...R]);
 NOTE=NOTE||h('p',{cls:'hap9t'});
 /* the parts themselves stay where they are: one put in anew loses the keyboard's place and where it was scrolled to */
 PICK=PICK||h('div',{});put(PICK,[filters(P)],[...whose(P).flat(),...Object.values(wheres(P)).flat(2)].join('|')/* a closed choice does not show what can be chosen */);
 LEFT=LEFT||h('div',{cls:'hap9a'},h('h2',{id:'hap9h'},'What happened today'),PICK,LIST,NOTE);NOTE.hidden=!any;
 NOW=NOW||h('div',{cls:'hap9now','aria-label':'Now'});put(NOW,nowEl(P)||[]);
 if(LEFT.parentNode!==SEC)SEC.replaceChildren(LEFT,NOW);
 /* the list keeps its place: at the newest while it follows, where the person left it otherwise */
 if(ui.follow&&!ui.hold||wasEnd&&ui.follow)LIST.scrollTop=LIST.scrollHeight;else LIST.scrollTop=keep;
 ui.painting=false;settle();cut();const V0=SEC.parentNode;if(V0)top(P,V0)}
/* a row the list's top or bottom edge cuts is faded whole, never half a row */
const cut=()=>{if(!LIST)return;const y=LIST.scrollTop,b=y+LIST.clientHeight;for(const li of LIST.children){const t=li.offsetTop,e=t+li.offsetHeight;li.classList.toggle('part',y>2&&t<y-1&&e>y+1||t<b-1&&e>b+1)}};

/* ---------- at a glance: above the day, what is true now in one sentence and the newest three lines, so that both show
   in a window as the page opens; the whole account and what waits stand under the day. (Kept at the window's foot
   instead, it covered the day's last row and its buttons at every scroll position; above, it costs the day 112 px once
   and scrolls away.) ---------- */
let TOP=null;const GL=3;
function glance(P){const V=C.view(),me=C.me();if(!V)return null;
 const ss=P.sessions.filter(s=>!s.box),ids=new Set(ss.map(s=>s.id)),open=ss.filter(s=>s.end==null).length,work=HUD.tasks?.waits?.(P.name)||[];
 const mine=(V.waiting||[]).filter(w=>!w.session||ids.has(w.session)).length+(V.gates||[]).filter(g=>ids.has(g.session)).length+work.filter(w=>w.mine).length,
  theirs=work.filter(w=>!w.mine).length+ss.filter(s=>s.waits&&!s.mine&&!(s.waits.people||[]).includes(me)).length;
 const away=[];if(PEOPLE)for(const p of P.people||[]){if(p.me)continue;const pp=PEOPLE.find(x=>x.name===p.name);for(const m of pp?.machines||[])if(!m.online&&(p.machines||[]).includes(m.name))away.push(`${C.poss(p.name)} ${m.name}`)}
 const say=[open?`${open===1?'One session is':pl(open,'session')+' are'} open`:'No session is open'];
 if(mine||theirs)say.push(`${C.plural(mine+theirs,'thing')} ${mine+theirs===1?'waits':'wait'}${mine&&theirs?`, ${mine===1?'one':mine} for you`:mine?' for you':` for ${theirs===1?'someone else':'others'}`}`);
 {const n=HUD.tasks?.news?.(P.name)?.length||0;if(n)say.push(`${C.plural(n,'thing')} ${n===1?'is':'are'} new for you`)}
 if(away.length)say.push(`${C.list(away)} ${away.length===1?'is':'are'} away`);
 /* the newest lines again only when today's list is long: a short one stands in view under it, and the same event
    three times on one screen says nothing more (walks/day.md finding 15) */
 const all=rows(P),R=all.length>6?all.slice(-GL):[],go=()=>{ui.follow=true;ui.hold=false;SEC?.scrollIntoView({block:'start',behavior:C.still.matches?'auto':'smooth'});settle()};
 const n=unseen(P);
 return[h('p',{cls:'hap9z','data-k':'hap9:lately'},h('b',{},'Lately'),' ',say.join('; ')+'. ',n&&!ui.shown?HUD.kit.act('down',`${n} new`,go,{key:'hap9:all-today',label:`All of today, ${n} new`}):HUD.kit.ib('down','All of today',go,{key:'hap9:all-today',cls:'q'})),
  R.length?h('ol',{cls:'hap9l hap9y','aria-label':'The newest lines'},R.map(r=>{const li=lineEl(r);delete li.dataset.id;return li})):null]}
function top(P,V){if(!TOP)TOP=h('div',{id:'hap9top',cls:'hap9top'});put(TOP,glance(P)||[]);
 const cv=C.$('#cv',V)||C.$('.none',V);if(cv&&TOP.nextSibling!==cv)cv.before(TOP)}

/* before the day is drawn anew (page.js): both parts step out whole, with where the list stood and what had the keyboard,
   and F.after puts them back in the same go: they are kept, so nothing of theirs may be taken into the new drawing */
F.lift=()=>{const a=document.activeElement;HELD={at:SEC?.contains(a)||TOP?.contains(a)?a:null,y:LIST?LIST.scrollTop:0};TOP?.remove();SEC?.remove()};
/* after the day is drawn (page.js): the section stands under the day, before New session */
F.after=(P,V,g={})=>{if(!P||P.loose||!HUD.state?.team)return;if(ui.proj!==P.name){ui.proj=P.name;ui.follow=true;ui.hold=false;ui.seen=0;ui.repo=ui.branch=ui.file=''/* these are of one project */}
 const cv=C.$('#cv',V)||C.$('.none',V);if(!cv)return;
 if(!SEC){SEC=h('section',{cls:'hap9',id:'feed9','aria-label':'What happened today, and now'});
  IO=new IntersectionObserver(es=>{for(const e of es){ui.shown=e.isIntersecting;if(ui.shown)settle();else note(cur())}},{threshold:.2})}
 /* two columns on the day's own lines: the account under the strands, now under the ends; one under the other when narrow or with a panel open */
 const one=g.sm||!!C.side();SEC.classList.toggle('one',one);SEC.classList.toggle('side',!g.sm&&!!C.side());
 const was=HELD;HELD=null;const keep=was?was.y:LIST?LIST.scrollTop:0;cv.after(SEC);if(LIST)LIST.scrollTop=keep;IO.observe(SEC);
 top(P,V);if(was?.at?.isConnected)was.at.focus({preventScroll:true});paint();people();if(FIRST||!ASKING)ask().then(n=>{if(n)paint()})};
/* asked again while a project day is shown and the tab is in front; ages move on each minute */
setInterval(()=>{if(!SEC?.isConnected||document.hidden||HUD.nav.where())return;ask();people();if(++TICK%15===0)paint()},ASK);
}
