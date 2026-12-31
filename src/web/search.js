'use strict';
/* Finding something again (issue 20): what this computer keeps, searched by words and narrowed after, through
   GET /api/search (src/daemon/web/search.rs). Nothing is asked of a teammate's computer.
   The screen ('search'): its headline is the field. Under it one sentence that says what was found, or that nothing
   matched in what is recorded, or that nothing is recorded at all for what was narrowed to, and how far back this
   computer keeps each kind. Then what narrowing would leave, as underlined words; what is narrowed to stands in ink
   with a way back. Then the kept days drawn: a strand for each person with matches, from where keeping starts to now,
   swelling where they fall (draw.js marks only). Then the matches, newest first, under their days, each with its line
   and the words in ink. A match goes to its turn, session, day or exchange, and Escape comes back to the same matches.
   Opened by Find in the header (or "/"); where the large-project Find of parts.js stands, its answers end with one
   line that leads here. */
{
const C=HUD.core,D=HUD.draw,A=HUD.api,{h,sv,$}=C;
const DAY=864e5;
const S={};HUD.screens.search=S;
const SR={};HUD.search=SR;
const ui={open:null,q:'',n:{},limit:100,r:null,err:null,seq:0,busy:false,timer:0,back:null,scroll:0,typed:false};
/* what dropping one narrowing gives back, in words */
const ANY={person:'anyone',kind:'any kind',repo:'any repository',project:'any project',file:'any file',period:'any time',branch:'any branch',session:'any session'};
const KINDS={turn:'asked or answered',change:'what agents did',message:'messages'};
const midnight=t=>{const d=new Date(t);d.setHours(0,0,0,0);return d.getTime()};
const MON=['January','February','March','April','May','June','July','August','September','October','November','December'];
const DOW=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const dayFull=t=>`${DOW[new Date(t).getDay()]} ${new Date(t).getDate()} ${MON[new Date(t).getMonth()]}`;
const dateOnly=t=>`${new Date(t).getDate()} ${MON[new Date(t).getMonth()]}`;
const dayWord=t=>{const m=midnight(Date.now());return t>=m?'Today':t>=m-DAY?'Yesterday':dayFull(t)};
const who=p=>p===C.me()?'you':p,Who=p=>p===C.me()?'You':p,whose=p=>p===C.me()?'your':`${p}\u2019s`;
const base=f=>String(f||'').split('/').pop();
/* a file's name as short as it can be and still be told from the others beside it */
const apart=(f,all)=>{const a=String(f).split('/');for(let k=1;k<a.length;k++){const n=a.slice(-k).join('/');if(!all.some(o=>o!==f&&(o===n||o.endsWith('/'+n))))return n}return String(f)};
const n0=n=>Number(n||0).toLocaleString('en-GB');
const plural=(n,a,b)=>`${n0(n)} ${n===1?a:b||a+'s'}`;
const Q=t=>'\u201c'+t+'\u201d';

/* ---- asking Huddle ---- */
const ask=()=>{const o={};if(ui.q.trim())o.q=ui.q.trim();for(const[k,v]of Object.entries(ui.n))if(v!=null&&v!=='')o[k]=v;
 if(ui.n.period){delete o.period;const m=midnight(Date.now());o.from=ui.n.period==='today'?m:ui.n.period==='week'?m-6*DAY:m-29*DAY}
 o.limit=ui.limit;return o};
/* everyone who matches, kept while it is narrowed to one of them: the others stay there to be pressed */
const unwho=()=>JSON.stringify([ui.q.trim(),{...ui.n,person:null}]);
async function run(now){clearTimeout(ui.timer);const my=++ui.seq;
 const go=async()=>{ui.busy=true;const slow=setTimeout(()=>{if(my===ui.seq&&ui.busy){ui.slow=true;C.redraw()}},300);
  try{const r=await A.search(ask());if(my!==ui.seq)return;ui.r=r||{older:true};ui.err=null;if(ui.n.person==null)ui.ppl={k:unwho(),l:r?.facets?.person||[]};if(r?.searched)C.say(said(r).replace(/\s+$/,''))}
  catch(e){if(my!==ui.seq)return;ui.err=e.message||String(e)}finally{clearTimeout(slow);if(my===ui.seq){ui.busy=ui.slow=false;C.redraw()}}};
 if(now)await go();else ui.timer=setTimeout(go,180)}

/* ---- words ---- */
/* the words of the search in a line, in ink; the rest grey (text, never markup) */
function marked(text,words){const t=String(text||''),low=t.toLowerCase(),out=[];let i=0;
 const ws=(words||[]).filter(Boolean);
 while(i<t.length){let at=-1,len=0;for(const w of ws){let j=low.indexOf(w,i);while(j>0&&/[\p{L}\p{N}]/u.test(t[j-1]))j=low.indexOf(w,j+1);if(j>=0&&(at<0||j<at||j===at&&w.length>len)){at=j;len=w.length}}
  if(at<0){out.push(t.slice(i));break}if(at>i)out.push(t.slice(i,at));out.push(h('b',{cls:'sr9m'},t.slice(at,at+len)));i=at+len}
 return out}
const kept=r=>{const k=r.kept||{};const t=k.turns_from,c=k.changes_from,b=k.began;
 /* a computer that began keeping after the kept period starts says that, not dates it holds nothing from */
 if(b&&b>Math.min(t??Infinity,c??Infinity)+DAY/2){const d=b>=midnight(Date.now())?'today':'on '+dateOnly(b);
  return t?`This computer keeps what was said in your sessions and messages for ${plural(k.history_days,'day')} and what agents did for ${plural(k.activity_days,'day')}. It began keeping ${d}, so nothing older is here.`:`This computer keeps what agents did for ${plural(k.activity_days,'day')}, and no words of sessions or messages. It began keeping ${d}.`}
 return kept0(r,t,c)};
const kept0=(r,t,c)=>{const k=r.kept||{};
 if(!t)return`This computer keeps what agents did for ${plural(k.activity_days,'day')}, and keeps no words of sessions or messages.`;
 if(k.activity_days===k.history_days)return`This computer keeps the last ${plural(k.history_days,'day')}, since ${dateOnly(t)}.`;
 return`This computer keeps what was said in your sessions and messages for ${plural(k.history_days,'day')}, since ${dateOnly(t)}, and what agents did for ${plural(k.activity_days,'day')}, since ${dateOnly(c)}.`};
const holds=rc=>C.list([[rc.turns,'turn','asked and answered'],[rc.changes,'change','agents made'],[rc.messages,'message','']].filter(([n])=>n).map(([n,a,b])=>`${plural(n,a)}${b?' '+b:''}`))||'nothing';
const narrowWords=()=>{const n=ui.n,w=[];if(n.person)w.push(n.person===C.me()?'you':n.person);if(n.repo)w.push(n.repo);if(n.branch)w.push(`branch ${n.branch}`);if(n.file)w.push(base(n.file));if(n.project)w.push(n.project);if(n.kind)w.push(KINDS[n.kind]);if(n.period)w.push(n.period==='today'?'today':n.period==='week'?'the last 7 days':'the last 30 days');return w};
function said(r){const rec=r.recorded||{},all=(rec.turns||0)+(rec.changes||0)+(rec.messages||0),ws=r.words||[];
 if(!r.searched)return'';
 if(!r.total){if(!all)return`Nothing is recorded here for ${C.list(narrowWords())||'this'}, so there is nothing to find. `;
  return`Nothing matches ${ws.length?C.list(ws.map(Q)):'that'}${narrowWords().length?` for ${C.list(narrowWords())}`:''} in what is recorded: ${holds(rec)}. `}
 const f=r.facets?.kind||[],c=Object.fromEntries(f),parts=[];
 if(c.turn)parts.push(`${n0(c.turn)} in what was asked or answered`);if(c.change)parts.push(`${n0(c.change)} in what agents did`);if(c.message)parts.push(`${n0(c.message)} in messages`);
 return`${plural(r.total,'match','matches')}${parts.length>1?': '+C.list(parts):parts.length?', '+parts[0].replace(/^\d[\d,]* /,''):''}. `}

/* ---- going there, and coming back ---- */
function leave(){ui.scroll=$('#scroll').scrollTop}
const inView=id=>(C.view()?.sessions||[]).some(s=>s.id===id);
function open(m){leave();const p=(m.projects||[])[0]||C.projName?.()||null;
 if(m.kind==='turn'){C.say(`Opening ${m.label||'the session'}, the turn of ${dayWord(m.at).toLowerCase()} at ${C.hm(m.at)}.`);HUD.nav.session(m.session,m.at);return}
 if(m.kind==='change'){if(m.kept_here||m.person===C.me()&&inView(m.session)){HUD.nav.session(m.session,m.kept_here?m.at:null);return}
  if(HUD.parts?.openTheirs&&inView(m.session)){HUD.parts.openTheirs({id:m.session},m.file||undefined);return}
  HUD.screens.sum?.open({day:m.at,project:p});return}
 /* a message: the session of this person's it was written to or from, else the exchange with that person */
 const own=[m.from_session,m.to_session].find(s=>s&&inView(s)&&(C.view().sessions.find(x=>x.id===s)?.mine));
 if(own){HUD.nav.session(own,m.at);return}
 /* that person's panel, at this message (never the comparison of words: walks/day.md finding 4) */
 HUD.nav.place('team',{person:m.other,msg:m.id})}
SR.reopen=()=>{HUD.nav.place('search')};

/* ---- the screen ---- */
S.open=o=>{o=o||{};if(o.q!=null){ui.q=String(o.q);ui.n={};ui.limit=100;ui.r=null;ui.scroll=0}run(true)};
S.zoom=()=>'search';
S.busy=()=>false;
S.refresh=()=>{if(ui.r)run(true)};
S.head=()=>{const h1=$('h1');h1.hidden=false;h1.textContent=HUD.state?.team?.name||'Huddle'};
let restored=false;
S.draw=()=>{const root=$('#p9'),Wd=D.width()-(D.narrow()?32:56);const r=ui.r;
 const field=h('input',{cls:'tm-lede sr9q',type:'search','aria-label':'Find what was said or changed','data-k':'sr9q',placeholder:'Find what was said or changed',autocomplete:'off',spellcheck:'false',maxlength:'400','aria-describedby':'sr9say','aria-controls':'sr9list'});
 field.value=ui.q;
 field.oninput=()=>{ui.q=field.value;ui.limit=100;run(false)};
 field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();run(true)}else if(e.key==='ArrowDown'){const f=$('#sr9list .sr9go');if(f){e.preventDefault();f.focus()}}else if(e.key==='Escape'&&ui.q){e.preventDefault();e.stopPropagation();ui.q='';ui.r=null;ui.n={};C.redraw()}};
 const top=h('div',{cls:'tm-top sr9top'},h('div',{cls:'sr9h'+(ui.slow?' look9':'')},h('div',{cls:'sr9l'},field),h('p',{id:'sr9say',cls:'sr9say','aria-live':'off'},...sentence(r))));
 const nodes=[top];if(!ui.q.trim()&&HUD.guide)nodes.push(HUD.kit.act('see','Show the guide',()=>HUD.guide.show(),{key:'sr9:guide'}));
 if(r&&!r.older&&!ui.err){if(r.searched)nodes.push(narrow(r));const d=!r.total?drawing(r,Wd):null;if(d)nodes.push(d);nodes.push(list(r))}
 D.graft(root,[h('section',{id:'sr9','aria-label':'What this computer keeps'},nodes)]);
 if(!restored||!root.contains(document.activeElement)||document.activeElement===root){const f=$('#p9 .sr9q');if(f&&(!document.activeElement||document.activeElement===document.body||!root.contains(document.activeElement))){f.focus({preventScroll:true});restored=true}}
 if(ui.scroll){const s=ui.scroll;ui.scroll=0;requestAnimationFrame(()=>{$('#scroll').scrollTop=s})}};
function sentence(r){
 if(ui.err)return[h('span',{cls:'ink'},ui.err)];
 if(r?.older)return['Huddle on this computer is older than this page and cannot search what it keeps yet.'];
 if(ui.busy&&!r)return ui.slow?['Looking in what this computer keeps.']:['\u00a0'];
 if(!r||!r.searched){const rc=r?.recorded||{};return[`Words from what was asked, answered or written, or a file\u2019s name. `,r?kept(r)+' ':'',r?`It holds ${holds(rc)}. Nothing is asked of a teammate\u2019s computer.`:'']}
 const s=said(r);const cl=s.search(/[:,] /);return[...(r.total&&cl>0?[h('span',{cls:'ink'},s.slice(0,cl+1)),s.slice(cl+1)]:[h('span',{cls:'ink'},s)]),r.total?'':kept(r),r.no_branch?` ${plural(r.no_branch,'record')} with no branch kept here ${r.no_branch===1?'is':'are'} left out.`:'',r.turns_cut?' The newest 2,000 turns that match are read: narrow it to reach older ones.':''];}

/* what narrowing would leave: the people, repositories, branches, files and kinds of the matches, and when */
function narrow(r){const F=r.facets||{},n=ui.n,on=narrowWords().length;
 const set=(k,v)=>{ui.n={...ui.n,[k]:v};ui.limit=100;C.say(v==null?'Showing more again.':`Narrowed to ${k==='person'?who(v):k==='kind'?KINDS[v]:k==='period'?(v==='today'?'today':v==='week'?'the last 7 days':'the last 30 days'):v}.`);run(true);C.redraw()};
 const rows=[];
 const line=(label,k,items,fmt)=>{if(n[k]!=null)return;const xs=(items||[]).filter(([v])=>v!=null&&v!=='');if(xs.length<2&&!(k==='period'))return;
  rows.push([label,k,()=>xs.slice(0,k==='file'?5:6).flatMap(([v,c])=>[h('button',{cls:'sr9nb',on:()=>set(k,v),'aria-label':`Only ${fmt?fmt(v):v}: ${plural(c,'match','matches')}`},fmt?fmt(v):v),h('span',{cls:'sr9c'},` ${n0(c)}`)])])};
 if(r.total){
  line('Who','person',F.person,v=>v===C.me()?'you':v);
  line('What','kind',F.kind,v=>KINDS[v]);
  line('Repository','repo',F.repo);
  line('Project','project',F.project);
  {const fs=(F.file||[]).map(([f])=>f);line('File','file',F.file,f=>apart(f,fs))}
  if(n.period==null)rows.push(['When','period',()=>[['today','today'],['week','the last 7 days'],['month','the last 30 days']].map(([v,t])=>h('button',{cls:'sr9nb',on:()=>set('period',v)},t))]);
  if(F.branch?.length&&n.branch==null)rows.push(['Branch','branch',()=>[...F.branch.slice(0,6).flatMap(([v,c])=>[h('button',{cls:'sr9nb',on:()=>set('branch',v),'aria-label':`Only branch ${v}: ${plural(c,'match','matches')}`},v),h('span',{cls:'sr9c'},` ${n0(c)}`)]),r.branch_unknown?h('span',{cls:'sr9c'},`${n0(r.branch_unknown)} with no branch kept`):'']])}
 /* who and when stand open (docs/look.md): the people in their colours, pressed again for everyone; when, one of four.
    The rest (what, where, which file or branch) open one at a time, under them */
 const K=HUD.kit,all9=ui.ppl?.k===unwho()?ui.ppl.l:F.person||[],ppl=all9.map(([p])=>p).filter(p=>p!=null&&p!=='');
 const whoEl=r.total&&(ppl.length>1||n.person!=null)?K.who({key:'sr9:who',label:'Only who',people:n.person!=null&&!ppl.includes(n.person)?[...ppl,n.person]:ppl,on:new Set(n.person!=null?[n.person]:[]),set:(p,x)=>set('person',x?p:null),say:p=>{const c=all9.find(x=>x[0]===p)?.[1];return`${p===C.me()?'You':p}${c!=null?' '+n0(c):''}`}}):null;
 const whenEl=r.total||n.period!=null?K.one({key:'sr9:when',label:'When',opts:[['','Any time'],['today','Today'],['week','7 days'],['month','30 days']],at:n.period||'',set:v=>set('period',v||null)}):null;
 const rest=rows.filter(([,k])=>k!=='person'&&k!=='period');
 if(!rest.some(([,k])=>k===ui.open))ui.open=null;
 const pick=k=>{ui.open=ui.open===k?null:k;C.redraw();requestAnimationFrame(()=>$('#sr9vals .sr9nb')?.focus())};
 const more=rest.length?h('div',{cls:'sr9by'},...rest.map(([label,k])=>K.act('down',label,()=>pick(k),{key:'sr9:by:'+k,label:`Narrow by ${label.toLowerCase()}`,more:String(ui.open===k),cls:ui.open===k?'sr9op':''}))):null;
 const open=rest.find(([,k])=>k===ui.open);
 const vals=open?h('p',{cls:'sr9n sr9vals',id:'sr9vals'},h('span',{cls:'sr9nl'},open[0]),...open[2]()):null;
 /* what it is narrowed to, each undone by its own cross; everything again in one press */
 const shown=Object.entries(n).filter(([k,v])=>v!=null&&v!==''&&k!=='person'&&k!=='period');
 const act=on?h('div',{cls:'sr9on9'},...shown.map(([k,v])=>h('span',{cls:'sr9chip'},h('b',{},k==='kind'?KINDS[v]:k==='branch'?`branch ${v}`:k==='file'?base(v):v),K.ib('x',`Stop narrowing to ${v}`,()=>set(k,null),{key:'sr9:x:'+k,cls:'q'}))),K.act('x','Show everything again',()=>{ui.n={};ui.limit=100;C.say('Showing every match again.');run(true);C.redraw()},{key:'sr9:all'})):null;
 const by=whoEl||whenEl||more?h('div',{cls:'sr9fr'},whoEl,whenEl,more,act):act;
 return h('div',{cls:'sr9nar'},by,vals)}

/* the kept days: a strand for each person (six at most: those with matches, the most first; with none, those with
   most recorded), from where keeping starts to now. It stands up where something is recorded and swells where a
   match falls; the hairline is now, and a grey line marks where what agents did stops being kept */
function drawing(r,Wd){const k=r.kept||{},times=r.times||[],held=r.held||[];
 const t0=Math.max(Math.min(k.turns_from??Infinity,k.changes_from??Infinity),k.began&&k.began<r.now-DAY?k.began:-Infinity),t1=r.now;if(!Number.isFinite(t0))return null;
 const hits=new Map,rec=new Map;for(const[t,p]of times){if(!hits.has(p))hits.set(p,[]);hits.get(p).push(t)}
 for(const[t,p,n]of held){if(!rec.has(p))rec.set(p,[]);rec.get(p).push([t,n])}
 const pool=hits.size?[...hits.keys()]:[...rec.keys()],cnt=p=>hits.size?hits.get(p).length:rec.get(p).reduce((a,[,n])=>a+n,0);
 if(!pool.length)return null;
 const people=pool.sort((a,b)=>cnt(b)-cnt(a)||(a<b?-1:1)).slice(0,6);
 const NAMEW=Math.min(280,Math.max(180,Wd*.2)),W=Math.max(240,Wd-NAMEW-28),pitch=44,top=34,H=top+people.length*pitch;
 const x=t=>Math.max(0,Math.min(W,(t-t0)/(t1-t0)*W));
 const box=h('div',{cls:'sr9d','aria-hidden':'true'}),svg=D.svg(W+8,H);svg.style.overflow='visible';box.style.height=H+'px';box.append(svg);
 const span=(t1-t0)/DAY,step=span>20?7:span>8?2:1,labels=[[x(t1),'now','now en'],[x(t0),dateOnly(t0),'st']];
 for(let d=midnight(t1),i=0;d>t0;d-=DAY,i++)if(i&&i%step===0)labels.push([x(d),dateOnly(d),'']);
 D.axis(box,labels,{y:0});
 svg.append(D.now(x(t1),top-10,H));
 if(k.changes_from&&k.turns_from&&Math.abs(k.changes_from-k.turns_from)>DAY/2)svg.append(D.gap(x(Math.max(k.changes_from,k.turns_from)),top-10,H));
 people.forEach((p,i)=>{const y=top+i*pitch+pitch/2,runs=[];
  for(const[t,n]of(rec.get(p)||[]).sort((a,b)=>a[0]-b[0])){const a=x(t),b=x(t+36e5),last=runs.at(-1);if(last&&a-last.b<6)last.b=Math.max(last.b,b);else runs.push({a,b,xs:[]})}
  for(const q of(hits.get(p)||[]).map(t=>Math.min(x(t),W-5))){const u=runs.find(u=>q>=u.a-3&&q<=u.b+3);if(u)u.xs.push(q);else runs.push({a:q-1,b:q+1,xs:[q]})}
  const a0=Math.min(...runs.map(u=>u.a));if(!runs.length)return;
  svg.append(...D.strand(a0,x(t1),y,p,{work:runs.map(u=>({a:u.a,b:Math.max(u.b,u.a+2),xs:u.xs.length?u.xs:undefined})),sw:hits.size?2.2:3}).els);
  box.append(D.at(D.who(p,hits.size?plural(cnt(p),'match','matches'):`${n0(cnt(p))} recorded`,{}),W+28,y))});
 const rest=pool.length-people.length;if(rest>0)box.append(D.at(h('p',{cls:'sr9more'},`and ${plural(rest,'more person','more people')}`),W+28,H));
 return box}

/* the matches, newest first, under their days */
function list(r){const hits=r.hits||[],ws=r.words||[];ui.repos=new Set(hits.map(m=>m.repo).filter(Boolean)).size;said1.clear();if(!hits.length)return h('div',{id:'sr9list'});
 const days=[];for(const m of hits){const d=midnight(m.at);if(days.at(-1)?.d!==d)days.push({d,ms:[]});days.at(-1).ms.push(m)}
 const sec=h('div',{id:'sr9list',role:'list','aria-label':'Matches'});
 for(const g of days){g.ms.sort((a,b)=>b.at-a.at);const proj=g.ms.flatMap(m=>m.projects||[])[0];
  sec.append(h('section',{cls:'sr9day','aria-label':dayWord(g.d)},h('h2',{},dayWord(g.d),HUD.screens.sum&&proj?HUD.kit.ib('day',`Open ${dayWord(g.d).toLowerCase()}`,()=>{leave();HUD.screens.sum.open({day:g.d,project:proj})},{key:'sr9:day:'+g.d,cls:'q'}):null),
   h('ul',{},g.ms.map(m=>row(m,ws)))))}
 if(r.total>r.shown)sec.append(h('div',{cls:'sr9all'},HUD.kit.act('more',r.total-r.shown>900?`900 older, of ${n0(r.total-r.shown)}`:plural(r.total-r.shown,'older match','older matches'),()=>{ui.limit=Math.min(1000,r.shown+900);run(true)},{key:'sr9:older'})));
 /* how far back it looked, last and quiet */
 const k=r.kept||{},from=Math.max(Math.min(k.turns_from??Infinity,k.changes_from??Infinity),k.began??-Infinity);
 if(Number.isFinite(from))sec.append(h('p',{cls:'sr9kept'},`Kept since ${from>=midnight(Date.now())?'today':dateOnly(from)}.`));
 return sec}
const said1=new Set;
function row(m,ws){
 const mine=m.person===C.me(),name=m.label||m.task||C.agentName(m.agent),place=m.kind==='message'?`${Who(m.from===C.me()?C.me():m.person)} to ${who(m.dir==='sent'?m.other:C.me())}`:mine||m.task?name:`${m.person}\u2019s ${name}`;
 const meta=[m.kind==='message'||mine||!m.task?null:Who(m.person),m.repo&&ui.repos>1?m.repo:null,m.branch?`on ${m.branch}`:null].filter(Boolean).join(', ');
 let what,more=null;
 if(m.kind==='turn'){const fl=(m.files||[]).map(base);
  if(m.field==='file'){what=['Changed ',...marked(C.list((m.files||[]).slice(0,4)),ws)]}
  else{what=[h('span',{cls:'sr9k'},m.field==='prompt'?'Asked ':'Answered '),'\u201c',m.cut_before?'\u2026':'',...marked(m.line,ws),m.cut_after?'\u2026':'','\u201d'];
   if(m.field==='reply'&&m.asked)more=`To ${Q(m.asked)}`;else if(fl.length)more=`Changed ${C.list(fl.slice(0,4))}${m.more_files?` and ${m.more_files} more`:''}`}}
 else if(m.kind==='change'){const by=m.by_class||{},verb=by.edit||by.write?'Changed':by.read?'Read':by.shell?'Ran':'Worked in';
  what=m.command?['Ran \u201c',...marked(m.file,ws),'\u201d',m.n>1?` ${n0(m.n)} times`:'']:m.file?[verb+' ',...marked(m.file,ws),m.n>1?` ${n0(m.n)} times`:'']:[`${plural(m.n,'thing')} it did`,...(m.repo?[' in ',...marked(m.repo,ws)]:[])];
  const k1=`${m.person}\n${m.machine}`,first=m.shared_only&&!said1.has(k1);said1.add(k1);
  more=first?(m.person===C.me()?`On your ${m.machine}: only what it did is kept here, no words.`:`${m.person}\u2019s ${m.machine} shared only that this happened: no words of it reach this computer.`):null}
 else{what=['\u201c',m.cut_before?'\u2026':'',...marked(m.line,ws),m.cut_after?'\u2026':'','\u201d'];more=m.stage==='held'?`Held for ${who(m.dir==='sent'?m.other:C.me())}.`:null}
 const b=h('button',{cls:'sr9go','data-k':`sr9:${m.kind}:${m.session||''}:${m.id||''}:${m.at}:${m.file||''}`,on:()=>open(m)},h('b',{},place));
 const li=h('li',{cls:'sr9r'},h('span',{cls:'sr9at'},C.hm(m.at)),b,h('span',{cls:'sr9w'},h('span',{},...what),more?h('small',{},more):null),h('span',{cls:'sr9t'},meta));
 li.style.setProperty('--who',D.col(m.person));
 b.setAttribute('aria-describedby','');b.onkeydown=e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const L=[...document.querySelectorAll('#sr9list .sr9go')],i=L.indexOf(b),n=L[i+(e.key==='ArrowDown'?1:-1)];if(n)n.focus();else if(e.key==='ArrowUp')$('#p9 .sr9q')?.focus()}};
 return li}

/* ---- Find in the header, and "/" ---- */
function btn(){if(document.getElementById('find9')){$('#srch9')?.remove();return}/* the large-project Find stands there: its answers lead here */
 let b=document.getElementById('srch9');if(!b){/* an icon everybody knows: its name and its key come on hover and focus (docs/look.md) */b=HUD.kit.ib('find','Find',()=>{if(HUD.nav.where()==='search')$('#p9 .sr9q')?.focus();else HUD.nav.place('search')},{key:'hd:find',keys:'/'});b.id='srch9';b.setAttribute('aria-keyshortcuts','/');$('#zoom').after(b)}
 const here=HUD.nav.where?.()==='search';b.setAttribute('aria-pressed',String(here));document.querySelector('header')?.classList.toggle('srch9on',here)}
SR.head=()=>{try{btn()}catch(e){}};
addEventListener('keydown',e=>{if(e.key!=='/'||e.ctrlKey||e.metaKey||e.altKey||document.getElementById('find9'))return;const a=document.activeElement;if(/^(INPUT|TEXTAREA|SELECT)$/.test(a?.tagName||'')||a?.isContentEditable)return;if(!HUD.state?.team)return;e.preventDefault();if(HUD.nav.where()==='search')$('#p9 .sr9q')?.focus();else HUD.nav.place('search')});
/* a line at the end of the large-project Find's answers: how many matches what this computer keeps holds */
const MORE={q:'',el:null,seq:0};
SR.more=q=>{q=String(q||'').trim();if(q.length<2)return null;if(MORE.q===q&&MORE.el)return MORE.el;MORE.q=q;const my=++MORE.seq;
 const el=h('div',{cls:'fa9g sr9fa'},h('h3',{},'Said and changed'),h('p',{cls:'fa9n'},'Looking\u2026'));MORE.el=el;
 A.search({q,limit:1}).then(r=>{if(my!==MORE.seq||!r)return;el.onkeydown=e=>{if(e.key==='ArrowUp'||e.key==='Escape'){e.preventDefault();e.stopPropagation();$('#find9f')?.focus()}};el.replaceChildren(h('h3',{},'Said and changed'),r.total?h('div',{},HUD.kit.act('find',plural(r.total,'match','matches'),()=>{HUD.parts?.closeFind?.(false);HUD.nav.place('search',{q})},{key:'sr9:show',label:`Show ${plural(r.total,'match','matches')} in what was said and changed`})):h('p',{cls:'fa9n'},'Nothing matches.'))}).catch(()=>el.remove());return el};
}
