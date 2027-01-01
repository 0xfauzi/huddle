'use strict';
/* The project day's account (issues 30 and 32): under the day, what happened, one short line each, in time order (when,
   who, which session, what), following the newest while the person reads at its end. What is true now stands on the day's
   own rows, never a second time here; two things only the account knows are given to a row (F.words): that its session has
   not been heard of for a while, and that a message of one's own is still held on the other's computer. Nothing is guessed
   from silence: a session that said nothing for an hour has its last news at a time, and is never done, stuck or busy.
   Lines come from GET /api/feed (web/feed.rs) by a cursor: a page that lost its link asks from where it was and gets
   each event once; a line that came late stands at its time with when it came; a time the page could not reach Huddle
   is said where it was. Of thousands of lines, those near where one reads are drawn (PAGE at a time), each once. */
{
const C=HUD.core,D=HUD.draw,API=HUD.api,{h}=C;
const F={};HUD.feed=F;
const MIN=60000,LATE=90000,KEEP=4000/* lines kept, the newest */,ASK=4000/* ms between asks while shown */;
const LINES=new Map();let NEXT=0,UP=null,ASKING=null,FIRST=true,DOWN=null,LAST_OK=0,VER=0/* one more with each change of the lines */;
const PAGE=150,MANY=12/* lines the list shows at once: with no more there is nothing to choose from */,QUIET=15*MIN;let SHOW=PAGE;
const GAPS=[];/* {from,to,why}: times this page could not reach Huddle, or Huddle started again */
const ui={who:'',agent:'',kind:'',repo:'',branch:''/* '?': not known here */,file:'',follow:true,hold:false,seen:0,shown:false,proj:null};
let SEC=null,LIST=null,NOTE=null,LEFT=null,PICK=null,HELD=null,IO=null;

/* ---------- asking Huddle ---------- */
async function ask(){if(ASKING)return ASKING;ASKING=(async()=>{let got=0;
 try{for(let i=0;i<20;i++){const r=await API.feed(NEXT,FIRST?C.since()||0:0);if(!r)return got;/* an older Huddle: nothing to show, and the section says so */
   const t=Date.now();if(DOWN!=null){GAPS.push({from:DOWN,to:t,why:UP!=null&&r.up!==UP?'restart':'link'});DOWN=null}else if(UP!=null&&r.up!==UP)GAPS.push({from:LAST_OK,to:t,why:'restart'});
   UP=r.up;LAST_OK=t;FIRST=false;
   for(const l of r.lines||[])if(!LINES.has(l.id)){LINES.set(l.id,l);got++;VER++}
   NEXT=Math.max(NEXT,r.next||0);if(!r.more)break}
  if(LINES.size>KEEP){const ids=[...LINES.keys()].sort((a,b)=>a-b);for(const id of ids.slice(0,LINES.size-KEEP))LINES.delete(id);VER++}
 }catch(e){if(DOWN==null)DOWN=LAST_OK||Date.now()}
 finally{ASKING=null}
 if(got||DOWN!=null)news();return got})();return ASKING}
F.state=()=>({...ui});
/* ---------- words ---------- */
const pl=(n,w)=>C.plural(n,w).replace(' ','\u00a0');
function at9(ms){return ms>=new Date().setHours(0,0,0,0)?C.hm(ms):C.dayWord(ms)+' '+C.hm(ms)}
const sessOf=id=>(C.view()?.sessions||[]).find(s=>s.id===id);
const name=l=>{const s=sessOf(l.session);return s?.label||l.label||C.agentName(l.agent)/* (as on its row of the day: no codes) */};
const where=l=>l.here?'seen here':`told by ${l.person===C.me()?'your':C.poss(l.person)} ${l.machine}`;
/* (kept until the lines or the choice change: a day has thousands, and it is asked for many times a drawing) */
const KEPT=new Map();let keptAt=-1;const kept=(k,f)=>{if(keptAt!==VER){KEPT.clear();keptAt=VER}if(!KEPT.has(k))KEPT.set(k,f());return KEPT.get(k)};
const files=fs=>{const b=[...new Set(fs.map(C.base))];return b.length<=3?C.list(b):`${b.slice(0,2).join(', ')} and ${b.length-2} more`};

/* ---------- the lines, as shown ---------- */
function inProject(l,P){return(l.projects||[]).includes(P.name)}
function passes(l){if(ui.who&&(ui.who==='me'?l.person!==C.me():l.person!==ui.who))return false;if(ui.agent&&l.agent!==ui.agent)return false;
 if(ui.kind==='change'&&l.kind!=='change')return false;if(ui.kind==='turn'&&!/^(prompt|stop)$/.test(l.kind))return false;if(ui.kind==='life'&&!/^(start|end)$/.test(l.kind))return false;
 if(ui.repo&&l.repo!==ui.repo||ui.file&&fkey(l)!==ui.file)return false;if(ui.branch&&(l.branch||'?')!==ui.branch)return false;return true}
/* a file is one of one repository: the same path in two is two files */
const fkey=l=>l.kind==='change'&&l.file?`${l.repo||''}\n${l.file}`:null;
const narrowed=()=>!!(ui.who||ui.agent||ui.kind||ui.repo||ui.branch||ui.file);
const whole=()=>{ui.who=ui.agent=ui.kind=ui.repo=ui.branch=ui.file='';ui.follow=true;SHOW=PAGE;moved()};
/* a choice made: what stays glides to its new place, as in every other drawing (kit.js)
   (elsewhere the section goes as one: line by line, its own list would cut them on their way) */
const moved=()=>{if(SEC)delete SEC.dataset.k;HUD.kit.glide(paint,()=>1);if(SEC)SEC.dataset.k='feed9'};
/* news while the page is open: the line comes in, and what stands below makes room */
let NEWS=false;const news=()=>{NEWS=true;try{HUD.kit.glide(paint,()=>1)}finally{NEWS=false}};
/* rows: what one session did in one minute of the clock is one row ("dan's rate-limit changed limit.rs and config.rs,
   and ended"); a start just before the first prompt goes with that prompt. Rows show the minute only, so taking a later
   event of the same minute into an earlier row keeps them in time order */
const ACTS=['start','change','stop','end'];
const rows=P=>kept(['r',P.name,ui.who,ui.agent,ui.kind,ui.repo,ui.branch,ui.file].join('\n'),()=>rows0(P));
function rows0(P){const L=[...LINES.values()].filter(l=>inProject(l,P)&&passes(l)).sort((a,b)=>a.at-b.at||a.id-b.id),out=[],last=new Map();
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
 const li=h('li',{'data-id':r.max,/* (a line goes to its new place as one: its colour with its words) */'data-k':'hap9:'+r.ids[0],cls:'hap9r'+(r.late?' late':'')},h('time',{datetime:new Date(r.at0).toISOString()},C.hm(r.at0)),
  h('i',{cls:'hap9s','aria-hidden':'true'}),h('span',{cls:'hap9c'},said,r.late?h('small',{},`came at ${C.hm(r.told)}, ${where(r)}`):null));
 li.style.setProperty('--who',C.col(r.person));return li}
function gapEl(g){return h('li',{cls:'hap9g'},h('time',{},C.hm(g.from)),h('span',{},g.why==='restart'?`Huddle on this computer started again; this page heard nothing from ${C.hm(g.from)} to ${C.hm(g.to)}. What it kept of that time is in its place.`:`This page could not reach Huddle from ${C.hm(g.from)} to ${C.hm(g.to)}. What Huddle kept of that time is in its place.`))}

/* ---------- following the newest ---------- */
const atEnd=()=>!LIST||LIST.scrollHeight-LIST.scrollTop-LIST.clientHeight<6;
const newest=P=>{let m=0;if(P)for(const r of rows(P))if(r.max>m)m=r.max;return m};
/* counted as rows, as shown, not as events */
const unseen=P=>{let n=0;for(const r of rows(P))if(r.max>ui.seen)n++;return n};
F.unseen=()=>{const P=cur();return P?unseen(P):0};
function settle(){if(!LIST)return;const P=cur();if(!P)return;
 if(ui.follow&&!ui.hold)LIST.scrollTop=LIST.scrollHeight;
 /* what stands at the list's end, in sight, is seen: also under a pointer that has rested on it since before it came */
 if(ui.follow&&(ui.shown||ui.hold)&&atEnd())ui.seen=newest(P);
 note(P)}
function note(P){if(!NOTE||!P)return;/* the list is let go of as another screen opens: no project is shown then */const n=unseen(P);
 put(NOTE,[h('span',{},...(ui.follow&&!ui.hold?[]
  :ui.hold&&ui.follow?[n?`Held still while the pointer or keyboard is on it; ${n} new below.`:'']
  :[n?`${n} new ${n===1?'line':'lines'} since you scrolled up. `:'You scrolled up: new lines wait below. ',D.lnk(n?'Go to them':'Go to the newest',()=>{ui.follow=true;ui.hold=false;LIST.scrollTop=LIST.scrollHeight;ui.seen=newest(P);note(P);LINE9()})]))]);
 LINE9()}
/* the way to the account, at the end of the people's line: how many of its lines are new since it was last in view */
let GO=null;const LINE9=()=>{const P=cur();if(!P||!GO?.isConnected)return;const n=ui.shown?0:unseen(P),w=n?`, ${n} new`:'',any=rows(P).length||narrowed();GO.hidden=!any;
 if(GO.w9===w)return;GO.w9=w;GO.querySelector('b').textContent='What happened'+w;GO.firstChild.setAttribute('aria-label',`What happened today${w}`)};
const goTo=()=>{ui.follow=true;ui.hold=false;SEC?.scrollIntoView({block:'start',behavior:C.still.matches?'auto':'smooth'});settle()};
F.line=(P,ul)=>{if(P.loose||!HUD.state?.team)return;GO=GO||h('li',{cls:'hap9go'},HUD.kit.act('down',h('b',{},'What happened'),goTo,{key:'hap9:all-today',label:'What happened today'}));ul.append(GO);LINE9()};

/* ---------- what a row of the day does not know by itself ---------- */
/* silence is said as silence, with when it began: behind what the session says it does */
F.quiet=s=>s.last_at&&Date.now()-s.last_at>QUIET&&(s.mine||s.online)?h('i',{},`, last news ${/^\d/.test(at9(s.last_at))?'at ':''}${at9(s.last_at)}`):null;
F.words=s=>{const out=[],V=C.view();if(!V||s.box||s.end)return out;
 const to=new Map;for(const m of V.messages||[])if(m.dir==='sent'&&m.stage==='held'&&m.from_session===s.id)to.set(String(m.to).split('/')[0],m.stage_at||m.at);
 for(const[p,at]of to)out.push(h('span',{},`Your message to ${p} is held on their computer since ${at9(at)}.`));
 return out};

/* ---------- the section ---------- */
/* A part is drawn anew only when what it says changed: asked every few seconds, it would otherwise take the keyboard's
   place and an open choice away each time. When it did change, the keyboard goes back to the button of the same words. */
function put(el,nodes,more=''/* what the drawing does not show, but holds */){const ns=nodes.filter(Boolean),was=el.k9;if(was&&was.more===more&&was.ns.length===ns.length&&ns.every((n,i)=>n.isEqualNode(was.ns[i])))return false;
 const a=document.activeElement,held=a&&a!==el&&el.contains(a)?a:null,id=held?.closest('[data-id]')?.dataset.id,say=held?.textContent;
 el.k9={more,ns:ns.map(n=>n.cloneNode(true))}/* as drawn, before anything marks it */;el.replaceChildren(...ns);
 if(held){const bs=[...el.querySelectorAll('button')].filter(b=>b.textContent===say);(bs.find(b=>b.closest('[data-id]')?.dataset.id===id)||bs[0])?.focus({preventScroll:true})}
 return true}
const cur=()=>ui.proj&&C.proj().find(p=>p.name===ui.proj)||null;
const whose=P=>kept('w\n'+P.name,()=>{const L=[...LINES.values()].filter(l=>inProject(l,P));return[[...new Set(L.map(l=>l.person))].filter(p=>p!==C.me()).sort(),[...new Set(L.map(l=>l.agent))].sort()]});
/* the repositories, branches and files there are to choose from; one alone is no choice. A branch is the one its turn
   began on, where this computer keeps that turn; a teammate's, the one their computer says it was on (an older Huddle says none). Where it is not known, that is a
   choice too. The files
   are those changed last, each by as much of its path as tells it apart */
const FILES=20;
const wheres=P=>kept(['f',P.name,ui.repo,ui.branch,ui.file].join('\n'),()=>wheres0(P));
function wheres0(P){const L=[...LINES.values()].filter(l=>inProject(l,P)),set=(L,has)=>{const s=[...new Set(L.filter(Boolean))];if(has&&!s.includes(has))s.push(has);return s};
 const repos=set(L.map(l=>l.repo),ui.repo).sort(),br=set(L.map(l=>l.branch),ui.branch==='?'?'':ui.branch).sort(),dark=br.length>0&&L.some(l=>!l.branch&&!/^(start|end)$/.test(l.kind));
 const all=set(L.filter(l=>l.kind==='change').sort((a,b)=>b.at-a.at).map(fkey)),fs=all.slice(0,FILES);if(ui.file&&!fs.includes(ui.file))fs.push(ui.file);
 const cut=f=>f.split('\n'),nm=f=>{const[r,p]=cut(f),w=p.split('/');for(let k=1;k<=w.length;k++){const n=w.slice(-k).join('/');if(!fs.some(o=>o!==f&&(cut(o)[1]===n||cut(o)[1].endsWith('/'+n))))return n}return`${p} in ${r}`};
 return{repos,branches:[...br.map(b=>[b,b]),...(dark||ui.branch==='?'?[['?','a branch not known here']]:[])],files:fs.map(f=>[f,nm(f)]),more:all.length>FILES}}
function filters(P){const[ps,ag]=whose(P),K=HUD.kit,me=C.me(),go=(k,v)=>{ui[k]=v;ui.follow=true;SHOW=PAGE;moved()};
 /* the filters stand open (docs/look.md): whose sessions are the people in their colours, pressed again for everyone;
    what, and which agent, are one of a few; a list opens only where there can be many (repositories, branches, files) */
 const people=[me,...ps.filter(p=>p!==me)],on=new Set(ui.who==='me'?[me]:ui.who?[ui.who]:[]);
 const row=[/* (one alone is no choice) */people.length>1||ui.who?K.who({key:'hap9:who',label:'Whose sessions',people,on,set:(p,x)=>go('who',x?(p===me?'me':p):'')}):null,
  K.one({key:'hap9:kind',label:'What',opts:[['','All'],['change','Files'],['turn','Turns'],['life','Starts and ends']],at:ui.kind,set:v=>go('kind',v)})];
 if(ag.length>1||ui.agent)row.push(choice('hap9:agent','Which agent',ui.agent,[['','Every agent'],...ag.map(a=>[a,C.agentName(a)])],v=>go('agent',v)));
 row.push(...where9(P));
 if(narrowed())row.push(K.ib('x','Show everything',whole,{key:'hap9:all',cls:'q'}));
 return h('div',{cls:'hap9f'},h('div',{cls:'hap9fr'},row),...left9(P).map(t=>h('p',{cls:'hap9fl'},t)))}
/* one of a few, all in view on one line; a list that opens where there are more, or their words are longer than the column */
function choice(key,label,at,opts,set){if(opts.length<=4&&opts.reduce((n,o)=>n+o[1].length+4,0)<=46)return HUD.kit.one({key,label,opts,at,set});
 return HUD.kit.list({label,opts,at,set})}
/* where: offered only where there is more than one to choose from */
function where9(P){const W=wheres(P),set=k=>v=>{ui[k]=v;ui.follow=true;SHOW=PAGE;moved()},out=[];
 if(W.repos.length>1||ui.repo)out.push(choice('hap9:repo','In which repository',ui.repo,[['','Every repository'],...W.repos.map(r=>[r,r])],set('repo')));
 if(W.branches.length>1||ui.branch)out.push(choice('hap9:branch','On which branch',ui.branch,[['','Every branch'],...W.branches],set('branch')));
 if(W.files.length>1||ui.file)out.push(choice('hap9:file',W.more?`Which file, of the ${FILES} changed last`:'Which file',ui.file,[['','Any file'],...W.files],set('file')));
 return out}
function left9(P){if(!ui.branch||ui.branch==='?')return[];const b=ui.branch;ui.branch='?';const n=rows(P).length;ui.branch=b;return n?[`${pl(n,'line')} whose branch is not known here ${n===1?'is':'are'} left out.`]:[]}
/* the lines to draw: the newest SHOW of them, with the gaps among them, each by a key and what it says */
function build(P){const all=rows(P),R=all.length>SHOW?all.slice(-SHOW):all,cut0=R.length<all.length?R[0].at0:0,items=[];let gi=0;const G=GAPS.filter(g=>g.to>=(C.since()||0)&&g.from>=cut0).sort((a,b)=>a.from-b.from);
 const gap=g=>({k:'g'+g.from,w:g.why+g.to,f:()=>gapEl(g)});
 for(const r of R){while(gi<G.length&&G[gi].from<=r.at0)items.push(gap(G[gi++]));const s=sessOf(r.session);items.push({k:'r'+r.ids[0],w:JSON.stringify([r.max,r.kind,r.files,r.acts,r.late,r.prompt,r.turn_at,r.started,r.person,r.by,name(r),!!s?.role]),f:()=>lineEl(r)})}while(gi<G.length)items.push(gap(G[gi++]));
 return items}
/* a line that says what it said stays the line it is: thousands are not drawn again for one that came */
function list9(items){const was=LIST.was9||new Map(),now=new Map();let at=LIST.firstChild;
 for(const i of items){const o=was.get(i.k),el=o&&o.w===i.w?o.el:i.f();now.set(i.k,{w:i.w,el});if(NEWS&&was.size&&!o&&!C.still.matches)el.animate([{opacity:0},{opacity:1}],{duration:320,delay:80,easing:'ease-out',fill:'backwards'})}
 for(const[k,o]of was)if(now.get(k)?.el!==o.el)o.el.remove();at=LIST.firstChild;
 for(const{el}of now.values()){if(el===at)at=at.nextSibling;else LIST.insertBefore(el,at)}
 while(at){const n=at.nextSibling;at.remove();at=n}LIST.was9=now}
/* the strands follow the choice: one with no line in the list steps back, where it stands. What waits for the reader
   never does, nor the right column of any row, and a row pointed at is whole again (page.css, .fdq9) */
function quiet(P){const on=narrowed()?new Set(rows(P).map(r=>r.session)):null;
 for(const e of document.querySelectorAll('#cv>section.sess[data-s]'))e.classList.toggle('fdq9',!!on&&!on.has(e.dataset.s)&&!!sessOf(e.dataset.s)&&!e.querySelector('.tm-blk')&&!(C.view()?.waiting||[]).some(w=>w.session===e.dataset.s))}
/* read upward to the first line drawn: those before it come, and what one reads stays where it is */
function earlier(){const P=cur();if(!P||rows(P).length<=SHOW)return;const y=LIST.scrollHeight-LIST.scrollTop;SHOW+=PAGE;ui.painting=true;list9(build(P));const d=LIST.scrollHeight-LIST.scrollTop-y;if(Math.abs(d)>1)LIST.scrollTop+=d;ui.painting=false}
function paint(){const P=cur();if(!P||!SEC||!SEC.isConnected)return;const keep=LIST?LIST.scrollTop:0,wasEnd=atEnd();
 const R=build(P),any=rows(P).length>0;/* nothing yet: the day above says that nothing ran */SEC.hidden=!R.length&&!narrowed();
 if(!LIST){LIST=h('ol',{cls:'hap9l',tabindex:'0','aria-labelledby':'hap9h',role:'log','aria-live':'off'});
  LIST.addEventListener('scroll',()=>{cut();if(ui.painting)return;const e=atEnd();/* only a person's own hand lets go of the newest: a list the drawing made shorter, or put back at its top, goes on following */if(!e&&ui.follow&&!ui.down&&performance.now()-(ui.hand||0)>900){if(!ui.hold)LIST.scrollTop=LIST.scrollHeight;return}if(LIST.scrollTop<600&&!ui.follow)earlier();if(e!==ui.follow&&cur()){ui.follow=e;if(e)ui.seen=newest(cur());note(cur())}},{passive:true});
  /* a wheel or key upward is the person's own: following stops at once, before the smooth scroll it starts has ended */
  const up=()=>{if(ui.follow){ui.follow=false;note(cur())}};for(const k of['wheel','touchmove','keydown'])LIST.addEventListener(k,()=>{ui.hand=performance.now()},{passive:true});LIST.addEventListener('pointerdown',()=>{ui.down=true});addEventListener('pointerup',()=>{if(ui.down){ui.down=false;ui.hand=performance.now()}});
  LIST.addEventListener('wheel',e=>{if(e.deltaY<0)up()},{passive:true});LIST.addEventListener('keydown',e=>{if(/^(ArrowUp|PageUp|Home)$/.test(e.key))up()});
  const hold=on=>()=>{/* pointed at or focused, the list is in sight, whatever the observer has said yet: what stands at its end is seen */if(on&&!ui.hold&&ui.follow&&atEnd()&&cur())ui.seen=newest(cur());ui.hold=on;if(!on&&ui.follow)settle();else note(cur())};
  LIST.addEventListener('pointerenter',hold(true));LIST.addEventListener('pointerleave',hold(false));LIST.addEventListener('focusin',hold(true));LIST.addEventListener('focusout',e=>{if(!LIST.contains(e.relatedTarget))hold(false)()})}
 ui.painting=true;list9(any?R:[{k:'none',w:P.name+narrowed(),f:()=>h('li',{cls:'hap9e'},narrowed()?`Nothing that happened in ${P.name} today matches what you chose.`:`Nothing happened in ${P.name} today.`)},...R]);
 NOTE=NOTE||h('p',{cls:'hap9t'});
 /* the parts themselves stay where they are: one put in anew loses the keyboard's place and where it was scrolled to */
 quiet(P);
 PICK=PICK||h('div',{cls:'hap9k'});const choose=narrowed()||rows(P).length>MANY;put(PICK,choose?[filters(P)]:[],choose?[...whose(P).flat(),...Object.values(wheres(P)).flat(2)].join('|'):''/* a closed choice does not show what can be chosen */);
 LEFT=LEFT||h('div',{cls:'hap9a'},h('h2',{id:'hap9h'},'What happened today'),PICK,LIST,NOTE);NOTE.hidden=!any;
 if(LEFT.parentNode!==SEC)SEC.replaceChildren(LEFT);
 /* the list keeps its place: at the newest while it follows, where the person left it otherwise */
 if(ui.follow&&!ui.hold||wasEnd&&ui.follow)LIST.scrollTop=LIST.scrollHeight;else LIST.scrollTop=keep;
 ui.painting=false;settle();cut()}
/* a row the list's top or bottom edge cuts is faded whole, never half a row */
const cut=()=>{if(!LIST)return;const y=LIST.scrollTop,b=y+LIST.clientHeight;for(const li of LIST.children){const t=li.offsetTop,e=t+li.offsetHeight;li.classList.toggle('part',y>2&&t<y-1&&e>y+1||t<b-1&&e>b+1)}};

/* before the day is drawn anew (page.js): the account steps out whole, with where the list stood and what had the keyboard,
   and F.after puts it back in the same go: it is kept, so nothing of it may be taken into the new drawing */
F.lift=()=>{const a=document.activeElement;HELD={at:SEC?.contains(a)||GO?.contains(a)?a:null,y:LIST?LIST.scrollTop:0};GO?.remove();SEC?.remove()};
/* after the day is drawn (page.js): the section stands under the day, and under work asked for */
F.after=(P,V,g={})=>{if(!P||P.loose||!HUD.state?.team)return;if(ui.proj!==P.name){ui.proj=P.name;SHOW=PAGE;ui.follow=true;ui.hold=false;ui.seen=0;ui.repo=ui.branch=ui.file=''/* these are of one project */}
 const cv=C.$('#tasks9',V)||C.$('#cv',V)||C.$('.none',V);if(!cv)return;
 if(!SEC){SEC=h('section',{cls:'hap9',id:'feed9','data-k':'feed9','aria-label':'What happened today'});
  IO=new IntersectionObserver(es=>{for(const e of es){ui.shown=e.isIntersecting;if(ui.shown)settle();else note(cur())}},{threshold:.2})}
 const was=HELD;HELD=null;const keep=was?was.y:LIST?LIST.scrollTop:0;cv.after(SEC);if(LIST)LIST.scrollTop=keep;IO.observe(SEC);
 paint();LEFT?.classList.toggle('one',!!g.sm);if(was?.at?.isConnected)was.at.focus({preventScroll:true});if(FIRST||!ASKING)ask().then(n=>{if(n)paint()})};
/* asked again while a project day is shown and the tab is in front */
setInterval(()=>{if(!SEC?.isConnected||document.hidden||HUD.nav.where())return;ask()},ASK);
}
