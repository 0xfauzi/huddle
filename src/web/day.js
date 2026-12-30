'use strict';
/* What the project day gains: "New project", the project's repositories under its people, the project panel (people,
   computers not in yet, repositories, the rules before an agent acts, end the project), a row to start a new session
   with the folder it starts in, "This week" above "Earlier", refusing a request with a note, and a request whose
   approver is away. */
{
const C=HUD.core,D=HUD.draw,API=HUD.api,{h}=C;
const S={};HUD.screens.day=S;
let PJ=null,loadingP=null;const WEEK=new Map(),FOLD=new Map();
const ui={ns:{},nsOpen:{},picking:false,typed:'',checked:null,info:null,addRepo:false,repoTyped:'',sureEnd:false,week:false};
/* the rights this person gave: whether anyone may approve what a project's rules hold */
let ACC9=null;
let againP=null;async function loadP(){if(loadingP)return againP||(againP=loadingP.then(()=>{againP=null;return loadP()}));loadingP=(async()=>{try{const[a,b,g]=await Promise.all([API.projects(),API.state(true).catch(()=>null),API.access().catch(()=>null)]);PJ=a;if(b)HUD.state=b;ACC9=g;/* the agents can take a second to answer: nothing here waits for them */API.state().then(n=>{const k=x=>JSON.stringify([x.service,x.agentsOn,x.agentsFound]),o=HUD.state;if(!o||k(n)===k(o))return;Object.assign(o,{service:n.service,agentsOn:n.agentsOn,agentsFound:n.agentsFound});C.redraw()}).catch(()=>{})}catch(e){PJ={error:e.message,projects:[]}}loadingP=null;C.redraw()})();return loadingP}
const proj=n=>PJ?.projects?.find(p=>p.name===n);
/* a project's Settings, from anywhere: its day, with its panel open */
S.settings=n=>{HUD.nav.project(n);C.openSide({p9:n})};
/* "Settings of api, web": a link for each project of this computer (Who may do what, the record of approvals) */
S.settingsLinks=()=>{const ps=(C.view()?.projects||[]).filter(p=>p.people.some(q=>q.me)).map(p=>p.name);return ps.map((n,i)=>[i?', ':'',D.lnk(n,()=>S.settings(n),{'aria-label':`Settings of ${n}`})])};
S.confirmed=(where,st)=>{if(where==='gate-top')HUD.rights?.reload?.();if(where==='pend'&&st?.state==='confirmed'){C.closeSide();HUD.nav.project(null)}loadP();/* the panel's rights (who may approve now) are rights.js's: read again too */if(where==='gate-give')HUD.rights?.reload?.();C.refetch(100)};

/* ---------- after the day is drawn ---------- */
let ahead9=0;S.after=(P,V,g)=>{if(!PJ&&!loadingP)loadP();
 const pl=C.$('#plist');if(pl&&HUD.state?.team&&!pl.querySelector('.p9n')){pl.classList.add('kl9');pl.append(HUD.kit.ib('plus','New project',()=>HUD.nav.place('newproj'),{key:'hd:newproj',cls:'p9n q'}))}
 const mineAny=(C.view()?.projects||[]).some(p=>p.people.some(q=>q.me));
 if(P.loose&&!mineAny&&HUD.state?.team){V.prepend(none());const cv=C.$('#cv',V),R=ranRows();if(cv&&R?.rows?.length){cv.hidden=true;/* the repository rows draw what Earlier would list: one drawing, no table under it */C.$('#past',V)?.remove()}const wh=C.$('#who',V);if(wh)wh.hidden=true;/* the headline is the title: no second title line above it (design3 ?p9=proj-none) */if(pl)pl.hidden=true;return}
 if(pl)pl.hidden=false;
 if(P.loose)return;
 clearTimeout(ahead9);ahead9=setTimeout(()=>{if(C.view()?.projects.find(p=>p.name===P.name)?.people?.some(q=>q.me)){HUD.notice?.ahead(P.name);HUD.rights?.ahead?.()}},400);
 const vp=C.view().projects.find(p=>p.name===P.name);
 const who=C.$('#who',V);if(who){const open=C.side()?.p9===P.name;{const b=HUD.kit.ib('set',`Settings of ${P.name}: people, repositories, rules`,()=>C.side()?.p9===P.name?C.closeSide():C.openSide({p9:P.name}),{key:'hd:settings',tip:'Settings',more:String(!!open),cls:'q'});b.classList.add('p9s');const on=pl?.querySelector('button[aria-pressed=true]');on?on.after(b):who.append(h('li',{},b))}}
 /* a rule that counts here and nobody can answer: every call it holds is refused, the person's own agent's too. Said at
    the top of the project, with the ways out (walks/day.md finding 1) */
 /* (with the project's panel open, said there alone, where it is fixed) */
 {const un=C.side()?.p9===P.name?null:S.unanswered(P.name);if(un&&!C.$('.g9top',V)){const p=un.p,cdT=D.code('gate-top');const say=h('li',{cls:'g9top'},h('p',{cls:'say warn'},`In ${P.name} ${un.named.length?`the rule waits for ${C.list(un.named)}, who may not approve here now`:'nobody may approve now'}: its calls are refused at once, also your own agent\u2019s.`),
   cdT?D.wcode(cdT.code,'The rule would wait for you: Claude Code asks you before each of these calls.',()=>D.hide('gate-top')):/* (its two ways out stand beside it, as the kit draws actions: the rule's panel is "Change the rule", not a second Settings) */h('span',{cls:'g9topa'},HUD.kit.act('person','Wait for you instead',()=>D.ask('gate-top',API.gateSet(P.name,p.gate.rules,[YOU9],p.gate.wait_s)).then(r=>{if(r.ok&&!r.confirm)loadP()}),{key:'gate-top:you:'+P.name}),HUD.kit.act('set','Change the rule',()=>C.openSide({p9:P.name}),{key:'gate-top:set:'+P.name,label:`Change the rule: settings of ${P.name}`})));
  if(who)who.append(say);else V.prepend(say)}}
 /* a day where nothing ran says so with one Start a session, which opens this row (as design3's made project) */
 /* with a panel open the New session row and This week fold away: the day goes straight to Earlier (DECISIONS 24, ?p9=proj-panel) */if(C.side())return;
 const empty=!C.$('#cv',V),past=C.$('#past',V),put=e=>past?V.insertBefore(e,past):V.append(e);
 /* This week stays when the seven days had work (sum.js gives nothing when they had none) */const week9=()=>{const wk=HUD.screens.sum?.before?HUD.screens.sum.before(P.name):week(P);if(wk)put(wk)};
 /* work asked for and handed over, before This week (tasks.js) */const tasks9=()=>{const t=HUD.tasks?.section(P,g);if(t)put(t)};
 if(empty&&!ui.nsOpen[P.name]){tasks9();week9();return}if(empty)C.$('.none .row9',V)?.remove();
 const ns=newSession(P,g);put(ns);fit(ns);tasks9();week9();
 if(ui.scrollNs){ui.scrollNs=false;ns.scrollIntoView({block:'start'})}};

/* the row's words stand where the drawing puts them (absolute): the block grows to hold them, so the hairline under it comes after its last word */
function fit(sec){const t=sec.getBoundingClientRect().top,end=Math.max(0,...[...sec.children].map(e=>e.getBoundingClientRect().bottom-t)),hh=sec.getBoundingClientRect().height;if(end+22>hh)sec.style.paddingBottom=parseFloat(getComputedStyle(sec).paddingBottom)+end+22-hh+'px'}
/* ---------- your repositories on this computer ---------- */
/* Each repository your sessions ran in (or a folder outside one), as a thread of your own on the Team clock: a bead
   over the hours of each of the 13 days before today with sessions, and today's sessions as stretches of the strand.
   From the folders Huddle saw sessions start in, with the ends the days before keep. In "make a project" the pressed
   ones bend into one strand, the project, whose name is typed where that strand runs; the others stay hairs. */
let RAN=null;
function ranRows(){if(!RAN||RAN.at<Date.now()-60000&&!RAN.loading){const keep=RAN;RAN={...(keep||{}),loading:true,at:Date.now()};API.folders().then(r=>{RAN={F:r,at:Date.now()};C.redraw()},e=>{/* a failure is asked again within seconds (Huddle may be back), not kept for a minute */RAN={error:e.message,at:Date.now()-55000};C.redraw()})}
 if(!RAN.F)return RAN.error?{error:RAN.error,rows:[]}:null;
 const V=C.view()||{},now=Date.now(),K=HUD.clock,me=C.me(),from=K.midnight(now,13),m0=K.midnight(now),near=(a,b)=>Math.abs(a-b)<90000;
 const E=(V.earlier||[]).filter(e=>e.person===me),T=(V.sessions||[]).filter(s=>s.person===me&&s.mine&&s.repo&&(s.end==null||s.end>=m0));
 const mine=(V.projects||[]).filter(p=>p.people.some(q=>q.me)),by=new Map();
 const row=k=>{if(!by.has(k))by.set(k,{n:k,past:[],today:[],starts:[],last:0});return by.get(k)};
 for(const f of RAN.F.ran||[]){const r=row(f.repo||f.folder);if(!f.repo)r.folder=true;
  (f.sessions||[]).forEach((s,i)=>{r.starts.push(s);r.last=Math.max(r.last,s);if(s>=from&&s<m0){/* as long as it ran: its last event (`ends`), else the day's record, else 40 minutes */const e=E.find(x=>near(x.start,s)),z=f.ends?.[i];r.past.push([s,z>s?z:e?.end??s+40*60000])}})}
 for(const s of T){const r=row(s.repo);r.today.push([s.start,s.end??null,s]);r.last=Math.max(r.last,s.end??now);if(!r.starts.some(x=>near(x,s.start)))r.starts.push(s.start)}
 const rows=[...by.values()].filter(r=>r.starts.length).map(r=>{const pj=mine.filter(p=>(p.repos||[]).includes(r.n)).map(p=>p.name);return{...r,count:r.starts.length,c:`${C.plural(r.starts.length,'session')} here${pj.length?', in '+C.list(pj):''}`,pj}}).sort((a,b)=>b.last-a.last);
 return{rows:rows.slice(0,8),more:Math.max(0,rows.length-8)}}
function repoDraw(W,mode,rows,o={}){const sz=D.size(),narrow=sz!=='wide',tiny=sz==='tiny',me=C.me(),col=D.col(me),K=HUD.clock,now=Date.now();
 const labW=narrow?0:250,nowX=Math.round(o.now||(narrow?W-(mode==='none'?16:86):W*(mode==='none'?.6:.56))),/* narrow: the run after the bend is short, so that the S keeps room and is not steeper than a wide one's */knot=o.knot||nowX+(narrow?58:110);
 const c=K.make(labW,nowX,{now,hist:Math.round((nowX-labW)*.45),gap:tiny?10:26,t0:K.first(now,rows.flatMap(r=>r.today.map(t=>t[0])))});
 const P=narrow?74:72,y0=narrow?86:62,n=rows.length,/* the pressed one bends ONE row down in a soft S and lands on that row's line (DECISIONS 23, ?p9=new-session-folder),
    also from the last row (the first row while none is); several meet at the row in their middle (?p9=proj-new with two pressed) */
    on=rows.flatMap((r,i)=>r.on?[i]:[]),land=mode!=='project'?0:on.length<2?(on[0]??0)+1:Math.ceil((on[0]+on.at(-1))/2),
    /* with no project the sentence and its button stand beside the middle row, as in ?p9=proj-none */yP=y0+(mode==='project'?land:Math.ceil((n-1)/2))*P+(narrow?18:0),
    Hh=Math.max(y0+Math.max(n-1,land)*P+(narrow?40:46),/* the name and its button stand under the strand (make a project, wide) */mode==='project'&&!o.slot&&!narrow?yP+96:0);
 const box=h('div',{cls:'rp9',css:`height:${Hh}px`}),svg=C.sv('svg',{width:W,height:Hh,'aria-hidden':'true',class:'tm-ink'}),gB=C.sv('g',{}),gM=C.sv('g',{}),gT=C.sv('g',{});
 svg.append(gB,gM,gT);box.append(svg);K.axis(box,c,{tiny});K.lines(gB,c,24,Hh-10);
 const ty=i=>y0+i*P+(narrow?18:0);
 const draw=()=>{gM.replaceChildren();gT.replaceChildren();
  rows.forEach((r,i)=>{const y=ty(i),on=mode!=='project'||r.on,op=on?{}:{col:'var(--bar)'},HW=on?7:4;
   /* as agreed (design3 repoDraw): today is one run, from the first of today's sessions to the last one's end (or now,
      while one runs); each past day is one bead over the hours its sessions took, first start to last end */
   const run=r.today.length?[{a:c.X(Math.min(...r.today.map(t=>t[0]))),b:r.today.some(t=>t[1]==null)?null:c.X(Math.max(...r.today.map(t=>t[1])))}]:[];
   gM.append(...D.strand(c.x0,c.nowX,y,me,{...op,sw:on?4.5:2.5,hair:tiny?1:1.25,work:run}).els);
   const days=new Map();for(const[a,b]of r.past){const k=new Date(a).toDateString(),d=days.get(k);days.set(k,d?[Math.min(d[0],a),Math.max(d[1],b)]:[a,b])}
   for(const[a,b]of days.values()){const xa=c.XD(a);gM.append(...D.pill(xa,Math.max(c.XD(b),xa+HW*.9),y,me,{...op,h:HW}))}
   if(mode==='project'&&r.on){const d=D.curve(c.nowX,y,knot,yP,.55);gM.append(D.halo(d,7),D.sweep(c.nowX-3,y,c.nowX,knot+1,yP,me,{w0:3,w1:o.slot?1.5:6,flat:'both'}))}});
  if(mode==='project'&&rows.some(r=>r.on)){if(o.slot){gM.append(D.fibre(`M${knot} ${yP}H${o.slot-8}`,col,1.5));gT.append(D.ring(o.slot,yP,me,{r:5.5}))}else{gM.append(D.fibre(`M${knot+2} ${yP}H${W-4}`,col,6))}}};
 if(o.slotLabel&&o.slot)box.append(h('span',{cls:'kl',css:`left:${o.slot+12}px;top:${yP-10}px`},h('b',{},o.slotLabel)));
 /* narrow: the words over a strand grow upwards from where one line of them ends, so a long name and its count never reach the strand;
    they end before the now line, the count going whole onto a line of its own, so that the bend after now runs through no words (DECISIONS 8) */
 rows.forEach((r,i)=>{const y=y0+i*P,top=narrow?`left:0;bottom:${Hh-(y-3)}px;max-width:${c.nowX-8}px`:`left:0;top:${y-23}px`,lab=[h('b',{cls:'mono',title:r.n.length>25?r.n:null},r.n.length>25?r.n.slice(0,24)+'\u2026':r.n),h('span',{},r.c)];
  if(mode==='project')box.append(h('button',{cls:'rp9-r'+(r.on?'':' off'),css:top,'aria-pressed':String(!!r.on),'aria-label':r.n.length>25?`${r.n}${r.c?', '+r.c:''}`:null,on:e=>{ui.kb=!e.detail;o.pick?.(r)}},...lab));
  else{box.append(h('div',{cls:'rp9-r',css:top},...lab));
   /* today's sessions stay a press away: each stretch of the strand opens its session */
   for(const[a,b,s]of r.today){const xa=c.X(a),xb=b==null?c.nowX:c.X(b),w=Math.max(16,xb-xa);
    box.append(h('button',{cls:'rp9-s',css:`left:${Math.min(xa,c.nowX-w)}px;top:${ty(i)-11}px;width:${w}px`,'aria-label':`Open ${s.name||s.label||C.agentName?.(s.agent)||'the session'}, from ${C.hm(a)}${b==null?'':' to '+C.hm(b)}`,title:`${s.name||s.label||''} ${C.hm(a)}${b==null?'':' to '+C.hm(b)}`.trim(),on:()=>HUD.nav.session(s.id)}))}}});
 draw();
 /* no line runs through words: once the words stand, the hour lines break where a row's words cross them (at 400 a count runs over the clock) */
 requestAnimationFrame(()=>{if(!box.isConnected)return;
  /* narrow: words that had to take two lines come down to 8 px over their strand, as the prototype's "1 session, 9 Dec" does, so they keep their room under the row above */
  if(narrow)[...box.querySelectorAll('.rp9-r')].forEach((e,i)=>{if(e.offsetHeight>30)e.style.bottom=`${Hh-(ty(i)-8)}px`});
  const b0=svg.getBoundingClientRect(),R=[...box.querySelectorAll('.rp9-r>*')].map(e=>e.getBoundingClientRect()).filter(r=>r.width).map(r=>[r.left-b0.left-4,r.right-b0.left+4,r.top-b0.top-3,r.bottom-b0.top+3]);
  for(const l of[...gB.querySelectorAll('line')]){const x=+l.getAttribute('x1'),y1=+l.getAttribute('y1'),y2=+l.getAttribute('y2'),cut=R.filter(r=>r[0]<=x&&x<=r[1]&&r[3]>y1&&r[2]<y2).sort((p,q)=>p[2]-q[2]);if(!cut.length)continue;
   let y=y1;const out=[];for(const r of cut){if(r[2]>y+2)out.push([y,r[2]]);y=Math.max(y,r[3])}if(y<y2-2)out.push([y,y2]);
   for(const[a,b]of out){const k=l.cloneNode();k.setAttribute('y1',a);k.setAttribute('y2',b);l.before(k)}l.remove()}});
 return{box,knot,yP,nowX,Hh,c}}
/* no project yet: your own sessions on this computer, by repository, and the one that ran last made a project */
function none(){const R=ranRows(),box=h('div',{cls:'pbox'}),sc=C.$('#scroll'),narrow=D.size()!=='wide';
 box.append(h('h1',{cls:'lede'},'You are in no project yet.'));
 const team=HUD.state?.team?.name,open=D.lnk('Open the team',()=>HUD.nav.place('team'));
 if(!R||!R.rows.length){box.append(h('p',{cls:'lede2'},`A project shares the sessions of some repositories with some people. Make one, or ask someone in ${team} to add you to theirs.`),R?.error?D.bad(R.error):null,D.row(D.btn('Make a project',()=>HUD.nav.place('newproj')),open));return box}
 box.append(h('p',{cls:'lede2'},'These are your own sessions on this computer, by repository. Only you see them. A project shares the sessions of some repositories with some people.'));
 const W=(sc?.clientWidth||innerWidth)-(narrow?32:56),G=repoDraw(W,'none',R.rows);G.box.style.marginTop='44px';box.append(G.box);
 const top=R.rows.find(r=>!r.folder)||R.rows[0],today=top.today.length||top.last>=HUD.clock.midnight(Date.now());
 const go=()=>{NP.pre=top.folder?null:top.n;HUD.nav.place('newproj')};
 if(R.more)box.append(D.say(`And ${R.more===1?'1 more repository':R.more+' more repositories'} before these.`,'m'));
 if(!narrow)G.box.append(h('div',{cls:'rp9-side',css:`left:${G.nowX+60}px;top:${G.yP-60}px;width:${W-G.nowX-60}px`},h('p',{cls:'say'},`${top.n} ran here ${today?'today':D.when(top.last)}. Make it a project, and the people you add see its sessions as you do theirs.`),D.row(D.btn(top.folder?'Make a project':`Make a project of ${top.n}`,go),open)));
 else box.append(h('div',{cls:'row9 mt4'},D.btn('Make a project',go),open));
 return box}

/* ---------- what collides ---------- */
/* Two sessions of different people that changed the same file (the activity log's overlaps, `also_changing`) are
   stitched together at the time it was found: a thin ink line from one strand to the other, a ring on each, and the
   file's name beside it. Once per pair and file, the first time. Wide screens only: on a narrow one the rows stand
   one under the other with their words between, and the row says "Also changing" in words. */
/* the words of a held file's mark, for the one who reads them: whose session changed it and when (what Huddle saw), or
   said it is about to edit it, until when (what it said); on one's own, who turned to it */
S.fname=f=>f.endsWith('/')?f:C.base(f);
S.heldWords=(s,t,i,at)=>{const who=u=>u.person===C.me()?'your':u.person+'\u2019s',nm=u=>`${who(u)} ${u.label||C.agentName(u.agent)}`;
 if(s.person===C.me())return`${nm(t)} turned to it at ${C.hm(at)}`;
 return i.said?`${nm(s)} is about to edit it, until ${C.hm(i.until)}`:`${nm(s)} changed it at ${C.hm(i.last||i.since)}${i.branch?', on '+i.branch:''}`};
S.stitch=(cv,L,X,Y,k,mins,nx)=>{const WL=[],WF=[],seen=new Set,W=parseFloat(cv.style.width),Hh=parseFloat(cv.style.height),svg=C.sv('svg',{id:'stitch','aria-hidden':'true',width:W,height:Hh}),front=C.sv('svg',{class:'stitch2','aria-hidden':'true',width:W,height:Hh}),by=new Map(L.map(s=>[s.id,s]));let n=0;
 const all=[...L.flatMap(s=>(s.overlaps||[]).map(o=>({s,o}))).sort((a,b)=>a.o.at-b.o.at),
  /* a file a live session holds (it changed it, or said it is about to) that another person's session turned to: the
     same mark as one file in two sessions, after the overlaps (two changes say more); its words, here alone, say it */
  ...L.filter(s=>!s.end).flatMap(s=>(s.intents||[]).filter(i=>i.until>Date.now()).flatMap(i=>(i.turned||[]).map(t=>({s,o:{file:i.file,session:t.session,person:t.person,at:t.at},hold:i})))).sort((a,b)=>a.o.at-b.o.at)];
 /* the message threads woven before (page.js weave), measured along their paths: a stitch's knot stands 10 px or more
    from any thread (where one meets a strand above all), and its words stand where no thread passes */
 const TP=[...cv.querySelectorAll('#threads path')].flatMap(e=>{let n=0;try{n=e.getTotalLength()}catch{}if(!(n>0))return[];const pts=[];for(let l=0;l<=n;l+=4)pts.push(e.getPointAtLength(l));pts.push(e.getPointAtLength(n));return[pts]}),near=TP.flat(),
  clear=(x,a,b)=>near.every(e=>Math.hypot(e.x-x,e.y-a)>=10&&Math.hypot(e.x-x,e.y-b)>=10);
 for(const{s,o,hold}of all){const t=by.get(o.session);if(!t||Y[o.session]==null||Y[s.id]==null)continue;/* places: one thread per pair of sessions, not per file: two files found a minute apart drew two labels on one spot */const key=[s.id,o.session].sort().join('|');if(seen.has(key))continue;seen.add(key);const nf=new Set(all.filter(e=>[e.s.id,e.o.session].sort().join('|')===key).map(e=>e.o.file)).size;
  /* places: never between one person's own sessions, and the knots only where both strands are, inset from their ends so
     both stand on the body of the band or strand (FAULTS2 25); two sessions that never ran at once get no thread, their rows say it in words */
  if(s.person===t.person)continue;let lo=X(mins(Math.max(s.start,t.start))),hi=Math.min(nx-(hold?14*k:6),X(mins(Math.min(s.end||Date.now(),t.end||Date.now()))));if(hi<lo)continue;if(hi-lo>24*k){lo+=12*k;hi-=12*k}else{lo=hi=(lo+hi)/2}
  let x=Math.max(lo,Math.min(hi,X(mins(hold?.last||o.at))));const a=Math.min(Y[s.id],Y[o.session]),b=Math.max(Y[s.id],Y[o.session]),r=4.2*k;
  /* a little either way, never past now nor off the strands' ends: the nearest place clear of the threads, else where it was found */
  {const x0=x;for(let d=2;d<=12&&!clear(x,a,b);d+=2){if(x0+d<=hi&&clear(x0+d,a,b)){x=x0+d;break}if(x0-d>=lo&&clear(x0-d,a,b)){x=x0-d;break}}}
  /* the one file changed in two sessions: draw.js's grey thread with a grey knot on each strand (THEME 2) */
  const[h0,l0,k1,k2]=D.stitch(x,a,b,{M:D.M('wide',k)});svg.append(h0,l0);front.append(k1,k2);
  const[p,q]=[s,t].sort((u,v)=>Y[u.id]-Y[v.id]),who=u=>u.person===C.me()?'your':u.person+'\u2019s',held=hold&&S.heldWords(s,t,hold,o.at),said=hold?`${S.fname(hold.file)}: ${held}`:`${C.base(o.file)}: ${who(p)} ${p.label||C.agentName(p.agent)} and ${who(q)} ${q.label||C.agentName(q.agent)} both changed it, ${C.hm(o.at)}`;
  /* rows far apart (another row stands between them): no thread across the rows between, which read as part of it;
     each strand gets its knot, a short stub toward the other, and words naming the other session (FAULTS2 25); a held
   file then has no mark at all, and the row of the session that turned to it says it in words (S.heldLine) */
  if(hold&&L.some(u=>u.id!==s.id&&u.id!==o.session&&Y[u.id]!=null&&Y[u.id]>a+1&&Y[u.id]<b-1)){for(const e of[h0,l0,k1,k2])e.remove();continue}
  if(L.some(u=>u.id!==s.id&&u.id!==o.session&&Y[u.id]!=null&&Y[u.id]>a+1&&Y[u.id]<b-1)){const st=14*k,more=nf>1?` and ${nf-1} more`:'',nm=u=>`${who(u)} ${u.label||C.agentName(u.agent)}`;
   for(const e of[h0,l0])e.setAttribute('d',`M${x} ${a}V${a+st}M${x} ${b-st}V${b}`);
   for(const[y0,dir,other]of[[a,1,q],[b,-1,p]]){const w=D.stitchWords(C.base(o.file)+more,hold?held:`also in ${nm(other)}`);w.title=said;w.style.left=x+10+'px';w.style.top=y0+dir*(st+14*k)+'px';cv.append(w);WF.push([w,x,y0,dir,st])}
   for(const e of[h0,l0,k1,k2,...WF.slice(-2).map(f=>f[0])])e.setAttribute('data-st9',s.id+' '+o.session);n++;continue}
  const lab=D.stitchWords(hold?S.fname(hold.file):C.base(o.file),hold?held:nf>1?`and ${nf-1} more changed in both`:'changed in both');/* places: Find dims a stitch with its two rows */for(const e of[h0,l0,k1,k2,lab])e.setAttribute('data-st9',s.id+' '+o.session);lab.title=said;lab.style.left=x+10+'px';lab.style.top=(a+b)/2+'px';cv.append(lab);WL.push([lab,x,a,b,h0,l0]);if(hold)lab.dataset.held9=o.session;n++}
 if(n){cv.prepend(svg);cv.append(front)}/* the thread behind the strands, its knots on them */;
 /* its words never stand on a session's words: on the left of the thread where the right is taken */
 const box=e=>e.getBoundingClientRect(),hit=(u,v)=>u.left<v.right&&v.left<u.right&&u.top<v.bottom&&v.top<u.bottom,lbs=[...cv.querySelectorAll('.lb>*,.en')].map(box);
 /* the grey thread never runs through a session's words: it breaks there, a little paper either side */
 const cvb=box(cv);for(const[lab,x,a,b,h0,l0]of WL){const gaps=lbs.filter(r=>r.left-4<=cvb.left+x&&cvb.left+x<=r.right+4).map(r=>[r.top-cvb.top-4,r.bottom-cvb.top+4]).filter(([u,v])=>v>a&&u<b).sort((p,q)=>p[0]-q[0]);
  if(!gaps.length)continue;let y=a,d='';for(const[u,v]of gaps){if(u>y)d+=`M${x} ${y}V${u}`;y=Math.max(y,v)}if(y<b)d+=`M${x} ${y}V${b}`;h0.setAttribute('d',d||`M${x} ${a}`);l0.setAttribute('d',d||`M${x} ${a}`)}
 /* nor out of the day: where neither side is free along the thread, the knots and the thread say it alone */
 const cb=box(cv),free=l=>{const r=box(l),u={left:r.left-cb.left-3,right:r.right-cb.left+3,top:r.top-cb.top-3,bottom:r.bottom-cb.top+3};/* (a gap's width from a session's words: touching, two lines read as one) */return r.left>=cb.left&&r.right<=cb.right&&!lbs.some(q=>q.left-12<r.right&&r.left<q.right+12&&q.top<r.bottom&&r.top<q.bottom)&&u.right<=nx/* (never past now, where the right column is) */&&!TP.some(q=>q.some(p=>p.x>u.left&&p.x<u.right&&p.y>u.top&&p.y<u.bottom))};
 for(const[lab,x,a,b]of WL){if(free(lab))continue;let ok=false;
  for(const y of[.5,1/3,2/3,.25,.75,.2,.8].map(f=>a+(b-a)*f)){for(const lft of[false,true]){lab.classList.toggle('lft',lft);lab.style.top=y+'px';lab.style.left=lft?'':x+10+'px';lab.style.right=lft?W-x+10+'px':'';if(free(lab)){ok=true;break}}if(ok)break}
  if(!ok)lab.remove()}
 /* a held file's mark that stands says it: the words of the row that turned to it go (else they say it alone) */
 for(const[lab]of WL)if(lab.isConnected&&lab.dataset.held9)cv.querySelectorAll(`[data-held9r="${CSS.escape(lab.dataset.held9)}"]`).forEach(e=>e.remove());
 /* a far stitch's words stand by their knot, past the stub, else on its other side; where neither is free, the row's own
    words ("Also changing ..., as bob's inbox-badges does") say it alone */
 for(const[w,x,y0,dir,st]of WF){if(free(w))continue;let ok=false;
  for(const y of[y0+dir*(st+14*k),y0+dir*(st+30*k),y0-dir*(st+14*k)]){for(const lft of[false,true]){w.classList.toggle('lft',lft);w.style.top=y+'px';w.style.left=lft?'':x+10+'px';w.style.right=lft?W-x+10+'px':'';if(free(w)){ok=true;break}}if(ok)break}
  if(!ok)w.remove()}};

/* What a held file says on a row (DESIGN.md, "Saying what one is about to edit"), once on the page: on one's own session
   that holds, that teammates are told, with Let go; on a teammate's, only a folder or file it said it is about to edit
   that nobody turned to yet; on a session that turned to a teammate's, whose session changed it and when, unless the
   mark between the two rows stands and says it (S.stitch takes these words away then). */
S.holdLine=s=>{const now=Date.now(),V=C.view()?.sessions||[],narrow=(document.querySelector('#scroll')?.clientWidth||0)<900,mine=s.person===C.me();
 const is=s.end?[]:(s.intents||[]).filter(i=>i.until>now);
 if(is.length&&mine){const nm=i=>h('span',{cls:'mono',title:i.file},S.fname(i.file)),part=(xs,w)=>xs.length?[w,nm(xs[0]),xs.length>1?` and ${xs.length-1} more`:'']:[],ch=is.filter(i=>!i.said),sd=is.filter(i=>i.said);
  const go=()=>API.viewAct({act:'let_go',session:s.id}).then(r=>{C.say(r?.said||'Let go');C.refetch(0)},e=>C.say(e.message));
  return h('small',{cls:'near9 hold9'},'Teammates are told it ',...part(ch,'changed '),ch.length&&sd.length?' and ':'',...part(sd,'is about to edit '),sd.length?` until ${C.hm(Math.max(...sd.map(i=>i.until)))}`:'','. ',HUD.kit.act('out','Let go',go,{key:'letgo:'+s.id,cls:'tk9'}))}
 if(is.length){const f=is.find(i=>i.said&&(narrow||!(i.turned||[]).length));if(f)return h('small',{cls:'near9 hold9'},'About to edit ',h('span',{cls:'mono'},f.file.endsWith('/')?f.file:C.base(f.file)),` until ${C.hm(f.until)}`)}
 const ws=[];for(const o of V){if(o.end||o.person===s.person)continue;for(const i of o.intents||[]){const t0=i.until>now&&(i.turned||[]).find(t=>t.session===s.id);if(t0)ws.push(S.fname(i.file)+': '+(o.person===C.me()?`turned to it at ${C.hm(t0.at)}, which your ${o.label||C.agentName(o.agent)} ${i.said?'is about to edit':'changed'}`:S.heldWords(o,s,i,t0.at)))}}
 if(ws.length)return h('small',{cls:'near9 hold9','data-held9r':s.id},ws[0],...(ws.length>1?[h('br'),ws.length>2?`${ws[1]}, and ${ws.length-2} more`:ws[1]]:[]));
 return null};

/* ---------- the project panel ---------- */
S.panel=(P,sm)=>{if(HUD.rights?.project)return HUD.rights.project(P,sm,{proj,gate,refresh:loadP,error:()=>PJ?.error,seen:()=>PJ?.repos_seen||[]});const p=proj(P.name),out=[];out.push(h('h2',{tabindex:-1},P.name));
 if(!p){if(PJ&&!loadingP&&!PJ.error&&ui.reread!==P.name){ui.reread=P.name;loadP()}out.push(D.say(PJ?.error||'Reading the project\u2026','m'));return out}
 /* (`mine` is that this computer is in it; whose it is, is its owner) */
 const me=C.me(),own=p.owner===me,can=own||p.admins.includes(me);
 out.push(h('p',{cls:'as'},own?(p.admins.length>1?`Yours. ${C.list(p.admins.filter(a=>a!==me))} may change it too.`:'Yours.'):can?`${p.owner}\u2019s. You may change it.`:`${p.owner}\u2019s. Only ${C.list([p.owner,...p.admins.filter(a=>a!==p.owner)])} may change it.`));
 out.push(h('h3',{cls:'h9'},'People'));
 const team=(HUD.state?.people||[]).filter(n=>n!==me),inIt=p.people,outside=team.filter(n=>!inIt.includes(n));
 const rows=[[me,'You','in'],...inIt.filter(n=>n!==me).map(n=>[n,n,'in']),...(can?outside.map(n=>[n,n,D.code('padd:'+n)?'adding':'out']):[])];
 out.push(bundle(rows,p.waiting?.[0]||null,n=>{if(n===me)return;ui.info=n;C.redraw()},can));
 for(const w of p.waiting||[]){const cd=D.code('plet:'+w.machine);out.push(h('p',{cls:'say w9'},`${w.machine} is not in yet. It joined with the team link, so ${P.name} does not count it as ${w.person}\u2019s by itself.`));
  if(can)out.push(cd?D.wcode(cd.code,`${w.machine} would see the sessions of ${P.name} and could write to them.`,()=>D.hide('plet:'+w.machine)):D.row(D.btn(`Let ${w.machine} in`,()=>D.ask('plet:'+w.machine,API.projectLet(P.name,w.machine)).then(r=>{if(r.ok&&!r.confirm)loadP()}),'k s')))}
 const n=ui.info;
 if(n&&outside.includes(n)){const cd=D.code('padd:'+n);out.push(h('p',{cls:'give'},'Add ',h('b',{},n),` to ${P.name}.`),cd?D.wcode(cd.code,`${n} would see the sessions of ${P.name} and could write to them.`,()=>D.hide('padd:'+n)):D.row(D.btn(`Add ${n}`,()=>D.ask('padd:'+n,API.projectAdd(P.name,n)).then(r=>{if(r.ok&&!r.confirm){ui.info=null;loadP()}})),D.lnk('Not now',()=>{ui.info=null;C.redraw()})))}
 else if(n&&inIt.includes(n)){const adm=p.admins.includes(n),cd=D.code('padm:'+n);out.push(h('div',{cls:'pinfo'},D.say(`${n} sees the sessions of ${P.name} and can write to them.${adm?` ${n} may change the project.`:''}`),can?D.row(D.lnk(`Take ${n} out`,()=>D.ask('prm:'+n,API.projectRemove(P.name,n)).then(r=>{if(r.ok){ui.info=null;loadP();C.refetch(100)}})),adm?D.lnk('Take back changing the project',()=>D.ask('padm:'+n,API.projectAdmin(P.name,n,false)).then(()=>loadP())):cd?null:D.lnk(`Let ${n} change the project`,()=>D.ask('padm:'+n,API.projectAdmin(P.name,n,true)).then(r=>{if(r.ok&&!r.confirm)loadP()}))):null,cd?D.wcode(cd.code,`${n} could add people and repositories to ${P.name}.`,()=>D.hide('padm:'+n)):null))}
 else out.push(D.say(can?`Press a name to see what that person may do here, or to add someone. Adding asks ${HUD.passkey?.ready()?'for your passkey':'in Huddle\u2019s window'} first.`:'Press a name to see what that person may do here.','m'));
 out.push(h('h3',{cls:'h9'},'Repositories'),h('ul',{cls:'repo9'},p.repos.map(r=>h('li',{},h('code',{cls:'mono'},r),can?[' ',D.code('prepo-'+r)?null:D.lnk('Take out',()=>D.ask('prepo-'+r,API.projectRepo(P.name,r,false)).then(x=>{if(x.ok&&!x.confirm)loadP()}),{'aria-label':`Take ${r} out of ${P.name}`}),D.code('prepo-'+r)?D.wcode(D.code('prepo-'+r).code,`The window names the rules that stop counting in ${r}.`,()=>D.hide('prepo-'+r)):null]:null))));
 if(can){const cdR=D.code('prepo');if(cdR)out.push(D.wcode(cdR.code,`${ui.repoAdding} would show its sessions to everyone in ${P.name}.`,()=>D.hide('prepo')));
  else if(ui.addRepo){const seen=(PJ.repos_seen||[]).filter(r=>!p.repos.includes(r)),add=r=>{ui.repoAdding=r;D.ask('prepo',API.projectRepo(P.name,r,true)).then(x=>{if(x.ok&&!x.confirm){ui.addRepo=false;loadP()}})};
   out.push(seen.length?[D.say('Seen on this computer:','m'),h('div',{cls:'opts9 big',role:'group','aria-label':'Repositories seen on this computer'},seen.map(r=>h('button',{cls:'mono',on:()=>add(r)},r)))]:null,D.field('sm mono m9t','Repository, as owner/name',{placeholder:'or type owner/name',value:ui.repoTyped,input:v=>{ui.repoTyped=v},enter:()=>{const r=C.repoOf(ui.repoTyped);if(r)add(r);else C.say('A repository is written owner/name, or as its address.')}}),D.row(D.lnk('Cancel',()=>{ui.addRepo=false;C.redraw()})))}
  else out.push(D.row(D.lnk('Add a repository',()=>{ui.addRepo=true;C.redraw()})))}
 out.push(h('h3',{cls:'h9'},'Before an agent acts'),gate(p,can));
 if(can)out.push(ui.sureEnd?D.sure(`End ${P.name}?`,`Its sessions stop being shared with ${C.list(inIt.filter(x=>x!==me))||'anyone'}. Nothing is deleted from anyone\u2019s computer.`,`End ${P.name}`,async()=>{const r=await D.ask('pend',API.projectEnd(P.name));if(r.ok&&r.confirm){ui.sureEnd=false;C.redraw()}else if(r.ok){ui.sureEnd=false;C.closeSide();HUD.nav.project(null);loadP()}},'Keep it',()=>{ui.sureEnd=false;C.redraw()}):D.code('pend')?D.wcode(D.code('pend').code,`The window names the rules that go with ${P.name}.`,()=>D.hide('pend')):h('div',{cls:'mt3'},D.lnk('End this project',()=>{ui.sureEnd=true;C.redraw()})));
 return out};
/* the project's people as strands that join its bundle; someone being added is dotted */
function bundle(people,waiting,onPick,can){const Wp=320,rowH=30,yb=people.length*rowH/2+10,xb=220,Hh=people.length*rowH+(waiting?rowH:0)+10,svg=D.svg(Wp,Hh);svg.style.overflow='visible';
 const box=h('div',{cls:'pd9'},svg);box.style.height=Hh+'px';
 people.forEach(([p,label,state],i)=>{const y=12+i*rowH,dy=yb+(i-(people.length-1)/2)*6,d=`M96 ${y}C${xb-70} ${y} ${xb-60} ${dy} ${xb} ${dy}H${Wp}`,col=D.col(p);
  if(state==='out')svg.append(D.fibre(`M96 ${y}H130`,col,3,{op:.5,dash:D.dash(p)}));else if(state==='adding')svg.append(D.fibre(d,col,3,{dash:'1 6'}));else svg.append(D.halo(d,7,30),D.fibre(d,col,3.5,{dash:D.dash(p),who:p}));
  const b=h('button',{cls:'pdn'+(state==='out'?' out':''),'aria-pressed':String(ui.info===p),'aria-label':state==='out'?`${label}, not in this project${can?'. Add':''}`:`${label}, in this project`,on:()=>onPick(p)},label);b.style.top=y-11+'px';if(p===C.me())b.disabled=true;box.append(b)});
 if(waiting){const y=12+people.length*rowH;svg.append(D.fibre(`M96 ${y}H${xb-40}`,D.col(waiting.person),3,{dash:'1 6'}),D.ring(xb-34,y,D.col(waiting.person),4.5));const t=h('span',{cls:'pdn w'},waiting.machine);t.style.top=y-11+'px';box.append(t)}
 return box}
/* the rules before an agent acts, as a sentence */
/* the gate's rules (src/gate.rs) as the few sentences the page offers; other rules are shown as they are written */
const RULES={all:['all'],changes:['writes'],commands:['class:shell'],push:['command:git push']};
const ONE9={all:1,push:1};
/* what the rules catch, in the page's words: 'writes' already holds every shell command, edit and tool call that is not a read */
const ruleKey=rs=>{if(!rs||!rs.length)return'off';if(rs.includes('all'))return'all';/* commands, with a git push kept from a band moved up: still commands */if(rs.includes('class:shell')&&rs.every(r=>r==='class:shell'||/^command:/.test(r)))return'commands';if(rs.includes('writes')&&rs.every(r=>r==='writes'||/^(class:(edit|write|shell|mcp|other)|command:)/.test(r)))return'changes';const k=Object.entries(RULES).find(([,v])=>v.length===rs.length&&v.every(x=>rs.includes(x)));return k?k[0]:rs.join(', ')};
/* '@you' (gate::YOU): the rule waits for this person, and Claude Code asks them itself; it is the first choice and
   the one a new rule starts with */
const YOU9='@you';
/* whether anyone could say yes to a rule with these approvers now: you always; a named teammate only while they hold
   approve over the project, given here; nobody named: anyone who holds it (approvals.rs) */
const GSEND={n:0,busy:null,last:null};
function answerable(p,approvers,A){if(!approvers||approvers.includes(YOU9))return true;const me=C.me(),named=approvers.filter(n=>n!=='*');
 const gs=A?.grants?A.grants.filter(x=>x.right==='approve'&&x.state==='live'&&x.expires_at>Date.now()&&x.grantor===me):(ACC9?.grants||[]).filter(x=>x.right==='approve'&&x.live&&x.given);
 const ok=gs.filter(x=>!x.project||x.project===p.name);return named.length?ok.some(x=>named.includes(x.grantee)):ok.length>0}
/* a rule that counts here and nobody can answer now: each call it holds is refused at once */
S.unanswered=n=>{const p=proj(n);if(!p?.gate?.rules?.length||!PJ?.gate_here||!ACC9)return null;return answerable(p,p.gate.approvers,null)?null:{p,named:p.gate.approvers.filter(x=>x!=='*')}};
/* Before an agent acts, on the kit (docs/look.md): how far the rules reach is a band (git push, commands, changes and
   commands, every tool call; nothing is its empty end), who may say yes is one of three with the named people in their
   colours, how long a call waits is one of four. A stricter rule is set at once; a looser one waits for Huddle's window,
   and until it is answered the band, the choice and the names show what holds, with what was asked for breathing
   (`wait`). The few sentences that stay are the ones a person must know: what Claude Code then does, and when nobody
   could say yes. */
const GSTOPS=[['push','up','Git push waits'],['commands','run','Commands wait'],['changes','pen','Changes and commands wait'],['all','hold','Every tool call waits']];
const GWT=[[30,'30 s','30 seconds'],[120,'2 min','2 minutes'],[300,'5 min','5 minutes'],[540,'9 min','9 minutes']];
function gate(p,can,A){const g0=p.gate?.rules?.length?p.gate:{rules:[],approvers:[YOU9],wait_s:300},g={...g0,tools:ruleKey(g0.rules)},TL={off:'nothing',all:'every tool call',changes:'changes and commands',commands:'commands',push:'git push'};
 const KT=HUD.kit,me=C.me(),people=[...new Set([...p.people,me])].filter(n=>n!==me);
 /* no approver named: anyone the session's owner let approve may say yes (approvals.rs: an empty list stops no one who holds approve) */const apwOf=a=>a.includes(YOU9)?'you':!a.length||a.includes('*')?'anyone you let approve':a.join(' or ');
 /* while Huddle's window asks about a looser rule, what holds stays drawn, and what was asked for waits beside it */
 const pend=D.code('gate')&&ui.gatePend||null;
 const apw=apwOf(g.approvers),wt=(GWT.find(x=>x[0]===g.wait_s)||[0,'',`${g.wait_s} seconds`])[2];
 /* every tool call keeps the rules there were, so Huddle sees it asks no less and sets it at once */
 /* a move up the band keeps the rules there were beside the new ones (the same calls wait: changes hold every command, commands every git push), so Huddle sees it asks no less and sets it at once */
 /* one after another, and only the last of several quick presses: two on their way at once could arrive turned round, and
    Huddle would then ask in its window about a step down nobody took */
 const send0=o=>{const n=++GSEND.n;ui.gatePend={...o};const go=()=>{if(n!==GSEND.n)return{ok:true,skipped:true};
   const b=GSEND.last?.name===p.name?GSEND.last:/* what holds now, not what held when this was drawn: a press can come before the new drawing */(c=>({rules:c,tools:ruleKey(c)}))(proj(p.name)?.gate?.rules||[]),t=o.tools??b.tools,was=GSTOPS.findIndex(x=>x[0]===b.tools),up=was>=0&&GSTOPS.findIndex(x=>x[0]===t)>was;
   const rules=t==='all'||(RULES[t]&&up)?[...new Set([...(RULES[t]||['all']),...b.rules])]:RULES[t]||b.rules;
   return D.ask('gate',t==='off'?API.gateClear(p.name):API.gateSet(p.name,rules,o.approvers??g.approvers,o.wait_s??g.wait_s)).then(async r=>{if(r.ok&&!r.confirm){GSEND.last={name:p.name,rules:t==='off'?[]:rules,tools:t};if(n===GSEND.n){await loadP();if(n===GSEND.n)GSEND.last=null}}/* the code stays in view: the window waits for it */else if(r.confirm)setTimeout(()=>C.$('#side .gate9.wc,#side9 .gate9.wc')?.scrollIntoView({block:'nearest',behavior:C.still?.matches?'auto':'smooth'}),80);return r})};
  const r=GSEND.busy?GSEND.busy.then(go):go();const mine=Promise.resolve(r).catch(()=>{}).then(()=>{if(GSEND.busy===mine)GSEND.busy=null});GSEND.busy=mine;return Promise.resolve(r)};
 /* a rule nobody could answer now is said first, and turned on only on a second press */
 const send=o=>{const t=o.tools??g.tools,ap=o.approvers??g.approvers;if(t!=='off'&&!answerable(p,ap,A)&&!o.sure){ui.gateSure={...o,name:p.name};C.redraw();setTimeout(()=>C.$('#side .g9sure,#side9 .g9sure')?.scrollIntoView({block:'center',behavior:C.still?.matches?'auto':'smooth'}),80);return Promise.resolve({ok:false})}ui.gateSure=null;return send0(o)};
 const cd=D.code('gate'),cdH=D.code('gate-here');
 /* the three choices of who may say yes: you (Claude Code asks you itself: the first, and the one a new rule starts with),
    the people named, anyone you let approve */
 const mode=a=>a.includes(YOU9)?'you':!a.length||a.includes('*')?'any':'named',named0=g.approvers.filter(n=>n!=='*'&&n!==YOU9);
 const at=GSTOPS.findIndex(s=>s[0]===g.tools),asked=pend&&pend.tools!=null?(pend.tools==='off'?-1:GSTOPS.findIndex(s=>s[0]===pend.tools)):null;
 const odd=g.tools!=='off'&&at<0/* rules written by hand: shown as they are */;
 const out=[];
 if(!can){out.push(h('p',{cls:'give g9r'},g.tools==='off'?`In ${p.name}, nothing waits for anyone else.`:apw==='you'?`In ${p.name}, ${TL[g.tools]||g.tools} ${ONE9[g.tools]?'waits':'wait'} for ${p.owner===me?'you':'the person whose session it is'} to say yes.`:`In ${p.name}, ${TL[g.tools]||g.tools} ${ONE9[g.tools]?'waits':'wait'} for ${apw} to say yes, up to ${wt}.`))}
 else{
  out.push(odd?h('p',{cls:'say g9r'},`In ${p.name}: ${g.tools}.`):null,
   KT.band({key:`gate:${p.name}:what`,label:'What waits',stops:GSTOPS,at:odd?-1:at,wait:asked,empty:true,none:'Nothing waits',set:v=>send({tools:v??'off'})}));
  if(g.tools!=='off'){const am=pend?.approvers?mode(pend.approvers):null,pn=new Set((pend?.approvers||[]).filter(n=>n!==YOU9&&n!=='*'));
   /* choosing named people asks nothing yet: it opens the names, and pressing one is what asks (nobody is named for you) */
   const GM=ui.gateMode||(ui.gateMode={}),cur=mode(g.approvers);if(GM[p.name]&&GM[p.name]===cur)delete GM[p.name];const shown=GM[p.name]||cur;
   out.push(h('div',{cls:'g9who'},KT.one({key:`gate:${p.name}:mode`,label:'Who may say yes',opts:[['you','You','person'],['named','Named people','team'],['any','Any approver','ok']].filter(o=>o[0]!=='named'||people.length),at:shown,
     set:v=>{if(v==='named'){GM[p.name]='named';C.redraw();return}delete GM[p.name];send(v==='you'?{approvers:[YOU9]}:{approvers:[]})}}),
    am&&am!==cur?h('p',{cls:'say m g9ask'},`Asked for: ${apwOf(pend.approvers)}.`):null,
    shown==='named'||am==='named'?KT.who({key:`gate:${p.name}:named`,label:'People who may say yes',people,on:new Set(named0),wait:pn.size?new Set([...pn].filter(n=>!named0.includes(n))):null,
     set:(n,on)=>{const now=on?[...named0,n]:named0.filter(x=>x!==n);send({approvers:now.length?now:[YOU9]})}}):null,
    shown==='named'&&!named0.length&&!pn.size?h('p',{cls:'say m'},'Press who may say yes.'):null,
    apw==='you'?null:h('div',{cls:'g9wt'},h('span',{},'Unanswered, refused after'),KT.one({key:`gate:${p.name}:wait`,label:'Unanswered, refused after',opts:GWT.map(x=>[x[0],x[1]]),at:g.wait_s,set:v=>send({wait_s:v})}))))}}
 /* what Claude Code does by itself, and what a rule for you adds (gatehook: an "ask"; Codex cannot ask, so it is refused) */
 /* (what a rule for others adds is said by Huddle's window when it is set: no line of its own here) */
 if(g.tools==='off'||apw==='you')out.push(h('p',{cls:'say m g9n'},g.tools==='off'?'Claude Code asks you as its own settings say. A rule here comes on top.':'Claude Code then asks you before each, even where its settings would not. Codex cannot ask you through Huddle, so there they are refused.'));
 /* the second press: what turning it on would do while nobody can answer */
 const sq=ui.gateSure&&ui.gateSure.name===p.name?ui.gateSure:null;
 if(sq){const ap=sq.approvers??g.approvers,nm=ap.filter(n=>n!=='*');const box=D.sure('Nobody could say yes now',`${nm.length?`${C.list(nm)} may not approve in ${p.name} now`:`Nobody holds the right to approve in ${p.name} now`}, so each of these calls would be refused at once, also your own agent\u2019s, without asking anyone.`,'Turn it on anyway',()=>send({...sq,sure:true}),'Not now',()=>{ui.gateSure=null;C.redraw()});box.classList.add('g9sure');box.append(h('div',{cls:'row9'},KT.act('person','Wait for you instead',()=>send({...sq,approvers:[YOU9]}),{key:`gate:${p.name}:you1`})));out.push(box)}
 /* who may say yes now: a call asks only those who hold approve over the project, given here (approvals.rs); a named
    approver whose right ran out or was taken back is not asked, and the call is refused at once */
 const holds=n=>(A?.grants||[]).some(x=>x.right==='approve'&&x.state==='live'&&x.expires_at>Date.now()&&x.grantor===me&&x.grantee===n&&(!x.project||x.project===p.name)),
  named=named0,none=A&&g.tools!=='off'&&!pend&&!g.approvers.includes(YOU9)&&(named.length?!named.some(holds):!(A.grants||[]).some(x=>x.right==='approve'&&x.state==='live'&&x.expires_at>Date.now()&&x.grantor===me&&(!x.project||x.project===p.name)));
 const lastA=none&&(A.grants||[]).filter(x=>x.right==='approve'&&x.grantor===me&&x.project===p.name&&(!named.length||named.includes(x.grantee))&&(x.state!=='live'||x.expires_at<=Date.now())).sort((a,b)=>(b.ended_at||0)-(a.ended_at||0))[0];
 /* naming someone does not let them say yes: that is the right to approve commands, given apart (approvals.rs). The
    fault is said once, where it is fixed, with its ways out beside it: the right for an hour (Huddle's window), or
    waiting for you; turning the rules off is the band's empty end */
 const lack=can&&A&&g.tools!=='off'&&!pend?named.filter(n=>!holds(n)):[],cdG=D.code('gate-give');
 const gives=lack.length&&!cdG?lack.map(n=>D.win(KT.act('ok',`Let ${n} approve for an hour`,()=>D.ask('gate-give',API.grant(n,'approve',p.name,60,null)).then(r=>{if(r.ok&&!r.confirm)loadP()}),{key:`gate:${p.name}:give:${n}`}),1)):[];
 /* anyone let approve, and nobody is: said when this page does not know the rights given here */
 const nobody=can&&ACC9&&g.tools!=='off'&&!g.approvers.includes(YOU9)&&(!g.approvers.length||g.approvers.includes('*'))&&!(ACC9.grants||[]).some(x=>x.right==='approve'&&x.live&&x.given&&(!x.project||x.project===p.name));
 if(none||nobody)out.push(h('div',{cls:'g9f'},h('p',{cls:'say g9n'},`${named.length?`${C.list(named)} may not`:'Nobody may'} approve here now${lastA&&HUD.rights?.endWords?` (the right you gave ${lastA.grantee} ${/* a whole clause: it was taken back, it ran out */HUD.rights.endWords(lastA.state==='live'?{...lastA,state:'expired'}:lastA,me).replace(/^(taken|given) /,'was $1 ').replace(/^(\S+) (took|gave) it back/,(_,w,v)=>`was ${v==='took'?'taken':'given'} back${w===lastA.grantee?'':' by '+w}`)})`:''}, so these calls are refused.`),
  can?h('div',{cls:'row9 r0'},...gives,KT.act('person','Wait for you instead',()=>send({approvers:[YOU9]}),{key:`gate:${p.name}:you2`})):null));
 else if(gives.length)out.push(h('div',{cls:'g9f'},h('p',{cls:'say g9n'},`${C.list(lack)} may not approve here yet.`),h('div',{cls:'row9 r0'},...gives)));
 const why=!pend?'':(()=>{const was={tools:ruleKey(g0.rules),approvers:g0.approvers};return pend.tools!=null&&pend.tools!==was.tools?(pend.tools==='off'?'No call would wait for anyone.':`Fewer calls would wait for ${apwOf(was.approvers)}.`):pend.approvers?`${apwOf(pend.approvers)} could say yes, where ${apwOf(was.approvers)} could before.`:pend.wait_s!=null?`A call would wait up to ${(GWT.find(x=>x[0]===pend.wait_s)||[0,'',pend.wait_s+' seconds'])[2]} before it is refused.`:''})();
 const wc0=cd?D.wcode(cd.code,why?why[0].toUpperCase()+why.slice(1):'The rules would ask less.',()=>D.hide('gate')):null;wc0?.classList.add('gate9');/* right under what was pressed: the band, or who may say yes */if(wc0){const i=out.findIndex(e=>e?.matches?.(pend?.tools!=null?'.kn9':'.g9who'));i<0?out.push(wc0):out.splice(i+1,0,wc0)}
 const wcG=cdG?D.wcode(cdG.code,`It lets ${C.list(lack.length?lack:named)} approve commands in ${p.name}, for an hour.`,()=>D.hide('gate-give')):null;wcG?.classList.add('gate9');out.push(wcG);
 /* this computer's own switch for the rules: turning them off asks the window, on is at once */
 if(g.tools!=='off'||cdH||!PJ.gate_here)out.push(can||!PJ.gate_here?KT.sw({key:`gate:${p.name}:here`,icon:'computer',word:'The rules count on this computer',sub:PJ.gate_here?(can?'Turning them off asks first':null):'Off here, as you chose',on:!!PJ.gate_here,busy:!!cdH,set:v=>D.ask('gate-here',API.gateHere(v)).then(r=>{if(r.ok&&!r.confirm)loadP()})}):null,
  cdH?D.wcode(cdH.code,'Calls on this computer would run without asking anyone.',()=>D.hide('gate-here')):null);
 return[h('div',{cls:'g9'},...out.filter(Boolean))]}

/* ---------- a new session, and the folder it starts in ---------- */
/* As design3's ?p9=new-session: one more row of the day. Its words stand where a session's name stands, right beside
   the start of its line (a thin line of your colour that runs to an open ring at now: it begins there when started);
   "Start it" stands in the day's right column. The folder opens design3's ?p9=new-session-folder: each folder your
   sessions of this project ran in, as your thread on the Team clock, the pressed one bending into "the new session". */
function folderRows(P,st){const R=ranRows();if(!R)return null;if(R.error&&!RAN.F)return{error:R.error,rows:[]};
 const V=C.view()||{},now=Date.now(),K=HUD.clock,from=K.midnight(now,13),m0=K.midnight(now),near=(a,b)=>Math.abs(a-b)<90000,me=C.me();
 const repos=P.repos||V.projects?.find(p=>p.name===P.name)?.repos||[],off=RAN.F.off||[];
 const E=(V.earlier||[]).filter(e=>e.person===me),T=(V.sessions||[]).filter(s=>s.person===me&&s.mine);
 const rows=(RAN.F.ran||[]).filter(f=>f.repo&&repos.includes(f.repo)&&!off.includes(f.folder)).map(f=>{const ss=f.sessions||[],last=Math.max(0,...ss),r={n:f.folder,repo:f.repo,past:[],today:[],starts:ss,last};
  /* each session as long as it ran: its last event (`ends`, from the daemon), else the day's record; today, a session
     still on the page runs to its end, or to now while it runs */
  ss.forEach((t,i)=>{const z=f.ends?.[i]>t?f.ends[i]:null;if(t>=from&&t<m0){const e=E.find(x=>near(x.start,t));r.past.push([t,z??e?.end??t+40*60000])}else if(t>=m0){const x=T.find(q=>near(q.start,t));r.today.push([t,x?x.end??null:z??t+20*60000,x])}});
  /* as agreed (?p9=new-session-folder): the date only for a folder last used before this week ("1 session, 9 Dec"), so the count stays short */
  r.c=`${C.plural(ss.length,'session')}${last&&last<K.midnight(now,6)?', '+D.when(last):''}`;return r}).sort((a,b)=>b.last-a.last);
 return{rows}}
/* who can join a session started here, as is true: those you let watch all your sessions in the project already; the
   others once you let them watch this one (the start window gives no one a right) */
function liveWords(P,me){const q=P.people.filter(q=>!q.me),may=q.filter(x=>(x.may||[]).some(m=>m.grantor===me&&m.right==='watch-full'&&!m.session)).map(x=>x.name),not=q.map(x=>x.name).filter(n=>!may.includes(n));
 /* round 3: names up to four; past that, how many (a list of eighteen names is three lines nobody reads) */const nm=(l,o)=>l.length>4?`${o?'The other ':''}${l.length} people in the project`:C.list(l);
 return'Live from the start.'+(may.length?` ${nm(may)} may watch your sessions here, so they can join it.`:'')+(not.length?` ${nm(not,may.length)} can join once you let them watch it.`:'')}
function newSession(P,g){let go;const me=C.me(),st=ui.ns[P.name]||(ui.ns[P.name]={agent:'claude-code',folder:null}),cd=D.code('new:'+P.name);
 const FR=folderRows(P,st),rows=FR?.rows||[];if(!st.folder&&rows[0])st.folder=rows[0].n;
 const others=P.people.filter(q=>!q.me).map(q=>q.name),codex=st.agent==='codex',fold=ui.picking===P.name;
 /* a typed folder Huddle has checked: the sentence names it, and its own "Start in" under the field is the one start (no second "Start it") */
 const ckd=fold&&ui.checked&&!ui.checked.error&&!ui.checked.wait&&ui.checked.path===ui.typed.trim()?ui.checked:null;
 const sm=g.sm,side=!!C.side()&&!sm,w=g.W-g.pad*2-(side?404:0),nx=sm?w-14:Math.max(260,g.cw-28);
 const sec=h('section',{cls:'nsec'+(fold?' fold':''),id:'newsess','aria-label':'New session'});
 /* Codex is offered only where it is found: its sentence sends the person to a terminal, true only where Codex is */
 const hasCodex=codex||(HUD.state?.agentsFound||[]).includes('codex'),AG=hasCodex?[['claude-code','Claude Code'],['codex','Codex']]:[['claude-code','Claude Code']];
 const folderBtn=h('button',{cls:'pick','aria-expanded':String(fold),'aria-controls':'fold9',on:e=>{ui.picking=fold&&st.folder/* (no folder chosen yet: Start it may have opened the list already, and it stays) */?false:P.name;C.redraw();/* focus follows only a keyboard's press: a mouse's press leaves no ring (THEME 5) */if(!e.detail&&!fold)requestAnimationFrame(()=>(C.$('#fold9 .rp9-r[aria-pressed=true]')||C.$('#fold9 .rp9-r,#fold9 input'))?.focus())}},ckd?ckd.shown||ckd.path:st.folder||'a folder');
 const lab=h('div',{cls:'ns9 lab'},h('h2',{cls:'nm9'},'New session'),h('p',{},'Start ',hasCodex?D.pick(AG.find(a=>a[0]===st.agent)[1],AG,v=>{st.agent=v;C.redraw()},'Agent'):'Claude Code',' in ',h('span',{cls:'fs9'},folderBtn,'.')),/* how it asks before it acts: as the last one did, unless another way is chosen here (Huddle's window names it) */codex?null:HUD.screens.write?.modeBox?.('new:'+P.name,'Claude Code',st.mode||HUD.state?.mode||'default',v=>{st.mode=v;C.redraw()},true),
  h('small',{},codex?'Codex starts in its own terminal: open one in this folder and run codex there.':/* said once: while the list is open the check's sentence stands under the field, beside its Start */(ck=>ck&&ck!==ckd&&!fold&&(ck.shown||ck.path)===st.folder&&!ck.error&&!ck.wait&&!inRepos(P,ck.repo))(ui.checked)?ckSaid(P,ui.checked):/* a checked folder outside the project: who could join is said under the field, so not promised here */ckd&&!inRepos(P,ckd.repo)?'Live from the start.':others.length?liveWords(P,me):'Live from the start.'));
 go=async()=>{/* a path typed and not yet checked is the folder meant; none: the list opens, or says what is missing */if(ui.picking===P.name&&ui.typed.trim()){/* checked first, as Check it would: a folder outside the project's repositories is said, and its own Start in starts it */const p=ui.typed.trim();if(ui.checked?.path!==p||ui.checked.wait){await check(P,st);if(ui.checked?.path!==p||ui.checked.error||!inRepos(P,ui.checked.repo))return}st.folder=ui.checked.shown||p}if(!st.folder){if(ui.picking===P.name){ui.checked={error:'Type the folder\u2019s full path first, for example ~/code/web.'};C.redraw();C.$('#fold9 .ft9 input')?.focus()}else{ui.picking=P.name;C.redraw()}return}const r=await D.ask('new:'+P.name,API.startNew(st.folder,st.mode));if(r.ok&&!r.confirm)C.refetch(100)};
 const act=h('div',{cls:'ns9 act'},ckd&&!cd?null:cd?D.wcode(cd.code,'It shows the folder and who may join. Nothing has started yet.',()=>D.hide('new:'+P.name)):codex?null:D.win(HUD.kit.btn('start','Start it',go,{key:'ns9:start:'+P.name,open:true})),
  !codex&&!cd&&hasCodex?h('small',{},'Codex starts in its own terminal: open one in the folder and run codex there.'):null);
 /* the line it would be: from beside its words to an open ring at now */
 const line=D.svg(w,30);line.classList.add('ns9l');line.append(D.fibre(`M${nx-190} 15H${nx-16}`,D.col(me),1.5),D.ring(nx-9,15,me,{r:5.5}));
 if(sm){/* narrow: one under the other, in the flow, as long as their words are */}
 else{lab.style.cssText=`right:${w-nx+210}px;top:30px`;line.style.top='52px';if(!side)act.style.cssText=`left:${nx+36}px;top:40px;width:${Math.min(330,g.W-g.pad*2-nx-36)}px`}
 /* with a panel open the day's right column is under it: Start it and its note stand under the sentence, on the left edge of
    the heading and of "Live from the start" (one column edge), the note beside the button */if(side&&!sm){act.classList.add('side');lab.append(act)}
 if(sm)sec.append(lab,fold?null:line,act);else{sec.append(lab);if(!side)sec.append(act);if(!fold)sec.append(line)}
 const top0=sm?26:side?(fold?110:200):150;sec.style.paddingTop=top0+'px';
 if(fold)sec.append(folderList(P,st,FR,{w,nx,sm,go}));
 /* Start it cannot be pressed where Huddle's window cannot open: why, once, under the row (the button points to it) */
 if(!codex&&!cd){const n=HUD.passkey?.ready()?D.say('You confirm it with your passkey first.','m'):D.winNote();if(n)sec.append(n)}
 return sec}
/* the folders, design3's way: each a thread of your sessions there on the Team clock, the chosen one bending into the
   new session. A browser cannot give the page a folder's full path, so any other folder is typed, and Check it asks
   Huddle what it holds */
function folderList(P,st,FR,o){const box=h('div',{cls:'nsf9',id:'fold9'});
 if(!FR){box.append(D.say('Reading the folders\u2026','m'));return box}
 if(FR.error)box.append(D.bad(FR.error));
 const pick=r=>{st.folder=r.n;ui.picking=false;ui.checked=null;C.redraw();/* the list folds away: the keyboard goes back to the folder it chose (after a mouse's press the browser shows no ring) */requestAnimationFrame(()=>C.$('#newsess .pick[aria-controls]')?.focus({preventScroll:true}))};
 const rows=FR.rows.slice(0,6).map(r=>({...r,on:r.n===st.folder}));
 if(rows.length){box.append(D.say(`Folders your sessions ran in, in repositories of ${P.name}. Press one.`,'m'));
  const G=repoDraw(o.w,'project',rows,o.sm?{pick,slot:o.w-14}:{slotLabel:'the new session',slot:o.nx-9,now:o.nx-150,knot:o.nx-60,pick});box.append(G.box)}
 else box.append(D.say(`None of your sessions ran in a repository of ${P.name} yet. Type the folder.`,'m'));
 const typed=D.field('sm mono','Another folder, as its full path',{wrap:1,placeholder:rows.length?'or type the full path':'its full path, for example ~/code/web',value:ui.typed,input:v=>{ui.typed=v;ui.checked=null},enter:()=>check(P,st),max:4096});/* a long path shows whole, on as many lines as it needs, each filled to its end: never broken early at a hyphen (page.css) */
 const ck=ui.checked;
 const said=ckSaid(P,ck);
 box.append(h('div',{cls:'ft9'},typed,D.btn('Check it',()=>check(P,st),'k o s')),ck?(ck.error?D.bad(pathWords(ck.error)):h('div',{},D.say(pathWords(said),'m'),ck.wait?null:D.row(/* named as the sentence above names it: from ~ when it is in the home folder */D.btn(`Start in ${ck.shown||ck.path}`,()=>{pick({n:ck.shown||ck.path});ui.checked=ck/* what it found stays said beside the folder */;/* it says start: it starts (Huddle's window first) */o.go?.()},'k s')))):null);
 return box}
/* a sentence with folder paths in it: each path breaks only after a slash, never inside a name at its hyphen */
const pathWords=t=>String(t||'').split(/((?:~|\/)[^\s,:;]*\/?[^\s,:;.]*)/).map((x,i)=>i%2?h('span',{cls:'pw9'},x.split('/').map((seg,j)=>[j?'/':'',j?h('wbr'):null,h('span',{cls:'pw9s'},seg)])):x);
/* what the check found, in a sentence */
const inRepos=(P,repo)=>!!repo&&(P.repos||C.view()?.projects?.find(p=>p.name===P.name)?.repos||[]).includes(repo);
function ckSaid(P,ck){if(!ck||ck.error)return'';ck={...ck,path:ck.shown||ck.path};const repos=P.repos||C.view()?.projects?.find(p=>p.name===P.name)?.repos||[];const others=C.list((P.people||[]).filter(q=>!q.me).map(q=>q.name)),not=others?`, and ${others} could not see it or join it`:'';
 return ck.wait?`Checking ${ck.path}\u2026`:ck.repo?(repos.includes(ck.repo)?`${ck.path} holds ${ck.repo}, a repository of ${P.name}.`:`${ck.path} holds ${ck.repo}, which is not a repository of ${P.name}: its session would not show here${not}.`):`${ck.path} is a folder here, with no repository Huddle knows by its remote: its session would belong to no project${not}.`}
/* a typed folder: Huddle looks at it at once, as the start would, and says what it holds or what is wrong with it */
async function check(P,st){const p=ui.typed.trim();if(!p){ui.checked={error:'Type the folder\u2019s full path first, for example ~/code/web.'};C.redraw();C.say(ui.checked.error);C.$('#fold9 .ft9 input')?.focus();return}ui.checked={path:p,wait:true};C.redraw();
 /* Huddle looks at it now, as the start would: there, a folder, not kept off; and which repository it holds */
 try{const r=await API.folderCheck(p);if(ui.typed.trim()!==p)return;ui.checked={path:p,shown:r.path||p,repo:r.repo||null,ok:true,typed:true};/* the field says it as Huddle does: from ~ when it is in the home folder */if(r.path&&r.path!==p&&/^~/.test(r.path)){ui.typed=r.path;ui.checked.path=r.path}/* the sentence, the button and the row say it as Huddle does, from ~ when it is in the home folder */}catch(e){ui.checked={error:e.message}}C.redraw();
 /* the sentence and its Start come under the field: said too */C.say(ui.checked.error||ckSaid(P,ui.checked))}

/* ---------- this week ---------- */
/* the last seven days of this project, from each person's days (the Team days route, through api.js), in this computer's days */
function weekOf(r,name){if(!r)return{error:'This Huddle does not keep each person\u2019s days yet.'};const M=HUD.time.midnight,DAY=HUD.time.DAY,t0=M(Date.now()),out=[];
 for(let b=1;b<=7;b++){const a=M(t0-b*DAY+DAY/2),e=M(a+DAY*1.5),ss=(r.sessions||[]).filter(s=>s.project===name&&s.start<e&&(s.end??Date.now())>a);if(!ss.length)continue;
  const hr=t=>(Math.max(a,Math.min(e,t))-a)/3600000;out.push({day:b===1?'Yesterday':new Date(a).toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'short'}),count:ss.length,sessions:ss.map(s=>({person:s.person,from:hr(s.start),to:hr(s.end??Date.now())}))})}
 return{days:out}}
function week(P){const w=WEEK.get(P.name),box=h('section',{cls:'wk9','aria-label':'This week'});
 box.append(h('h2',{},D.lnk(ui.week?'This week':'This week',()=>{ui.week=!ui.week;if(ui.week&&!w)API.days().then(r=>{WEEK.set(P.name,weekOf(r,P.name));C.redraw()},e=>{WEEK.set(P.name,{error:e.message});C.redraw()});C.redraw()},{'aria-expanded':String(!!ui.week)})));
 if(!ui.week)return box;if(!w){box.append(D.say('Reading\u2026','m'));return box}if(w.error){box.append(D.bad(w.error));return box}
 box.append(D.say('From what this computer keeps.','m'));const ul=h('ul',{});box.append(ul);const SW=Math.min(300,D.width()-40),X=t=>(t-8)/11*SW;
 for(const d of w.days){const s=D.svg(SW,26);s.style.overflow='visible';const lanes=[];
  for(const x of d.sessions){const a=Math.max(8,x.from),b=Math.min(19,x.to);let l=0;while(lanes[l]!=null&&lanes[l]>a)l++;lanes[l]=b;s.append(D.fibre(`M${X(a)} ${4+l*6}H${Math.max(X(a)+2,X(b))}`,D.col(x.person),3.2,{dash:D.dash(x.person)}))}
  ul.append(h('li',{},h('b',{},d.day),s,h('span',{},`${C.plural(d.count,'session')}.`)))}
 return box}

/* ---------- requests ---------- */
/* refusing a request with a note: kept across redraws, so a refetch while typing loses nothing */
let RF=null;
S.refusing=id=>RF?.id===id;
S.refuse=w0=>{RF={id:w0.id,note:'',said:null,focus:true};C.redraw()};
/* a request refused here leaves one line where it stood, once it is gone from what waits: what was refused, when, and the
   note that went with it (ten minutes, then it is in the record of approvals) */
const REFUSED=new Map();
S.refusedLine=sid=>{const now=Date.now();for(const[k,r]of REFUSED)if(now-r.at>600000)REFUSED.delete(k);const waits=new Set((C.view()?.waiting||[]).map(w=>w.id));const r=[...REFUSED.entries()].filter(([k,r])=>r.session===(sid||null)&&!waits.has(k)).map(x=>x[1]).at(-1);if(!r)return null;
 return h('p',{cls:'did9 blk','data-at':r.at},`You refused ${r.who}\u2019s request at ${C.hm(r.at)}`,r.note?`: ${r.note}`:'.',h('span',{cls:'mono all9'},r.cmd))};
S.refuseBox=w0=>{const who=w0.from.split('/')[0];
 if(RF.said)return[h('b',{},RF.said)];
 const nt=h('input',{cls:'f9 sm','aria-label':`Why, for ${who}\u2019s agent`,placeholder:'Why not, in a few words',maxlength:2000});nt.value=RF.note;
 nt.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')go();if(e.key==='Escape'){RF=null;C.redraw()}};nt.oninput=()=>{RF.note=nt.value};nt.onfocus=()=>{RF.focus=true};nt.onblur=()=>{RF.focus=false};
 if(RF.focus)requestAnimationFrame(()=>{if(nt.isConnected&&document.activeElement!==nt){nt.focus();nt.setSelectionRange(nt.value.length,nt.value.length)}});
 const go=async()=>{const r=await D.ask('refuse:'+w0.id,API.refuse(w0.id,RF.note.trim()));if(r.ok){REFUSED.set(w0.id,{session:w0.session||null,at:Date.now(),who,note:RF.note.trim(),cmd:String(w0.text||'').trim().replace(/^[A-Z][\w.-]*:\s+/,'').replace(/^\$\s+/,'')});RF.said=r.said||`Refused. ${who}\u2019s agent got your note.`;C.say(RF.said);C.redraw();C.refetch(300);setTimeout(()=>{if(RF?.id===w0.id){RF=null;C.redraw()}},8000)}};
 /* design3's refuse: the request as it stood, the note on one line with Refuse and Cancel beside it */
 return[h('b',{},`${w0.by||who} asks for your approval`),C.cmdAll(w0.text),h('div',{cls:'rf9r'},nt,h('div',{cls:'row9 r0'},D.btn('Refuse',go,'k s'),D.lnk('Cancel',()=>{RF=null;C.redraw()})))]};
/* a call of yours that waits at the gate (the view's `gates`): for whom, and whether they can answer now. The one named
   first is the first of the project's approvers it waits for; one whose computers Huddle cannot reach is offline */
S.gateWait=w0=>{/* one asked while their computer was on may have gone since: the team view says who is away now */const away=n=>(C.view()?.projects||[]).some(P=>P.people?.some(q=>q.name===n&&!q.me&&q.online===false)),ap=(w0.approvers||[]).map(a=>a.online&&away(a.name)?{...a,online:false}:a),pol=(PJ?.projects||[]).find(p=>p.people.includes(C.me())&&C.view()?.sessions?.find(s=>s.id===w0.session)?.projects?.includes(p.name))?.gate?.approvers||[];
 const rank=a=>{const i=pol.indexOf(a.name);return i<0?99:i},L=[...ap].sort((a,b)=>rank(a)-rank(b)),first=L[0]?.name,off=L.filter(a=>!a.online),on=L.filter(a=>a.online&&a.name!==first);
 const since=a=>a.since?(D.today(a.since)?` since ${C.hm(a.since)}`:` since ${D.day(a.since)}`):'';
 const said=[...off.map(a=>`${a.name} is offline${since(a)}.`),on.length?`${C.list(on.map(a=>a.name))} may answer too.`:'',w0.deadline?`If no one does by ${C.hm(w0.deadline)}, it is refused.`:''].filter(Boolean).join(' ');
 const cmd=C.cmd9(w0.text);
 /* the one named first cannot answer: ask one who can, on their own Huddle page */
 const ask=first&&off.some(a=>a.name===first)&&on[0]&&HUD.screens.write?.toPerson?on[0].name:null,proj=(PJ?.projects||[]).find(p=>C.view()?.sessions?.find(s=>s.id===w0.session)?.projects?.includes(p.name))?.name;
 return[h('span',{cls:'gw9h'},first?`Waits for ${first}\u2019s approval`:'Waits for approval'),C.cmdAll(w0.text),h('span',{cls:'gw9'},said),ask?h('span',{cls:'gw9a'},D.btn(`Ask ${ask}`,()=>HUD.screens.write.toPerson(ask,proj,`Could you approve ${cmd.slice(0,80)}? It waits for an answer${w0.deadline?` until ${C.hm(w0.deadline)}`:''}.`),'k s o')):null]};

/* ---------- make a project ---------- */
const NP={name:'',repos:new Set(),own:new Set(),typed:'',err:null,rerr:null};
/* the projects this page made, and when: the panel says "Made just now" while one is new (the daemon keeps no time of making) */
const MADE=new Map();S.madeAt=n=>MADE.get(n)||null;
HUD.screens.newproj={open(){const pre=NP.pre;NP.pre=null;NP.with=HUD.screens.newproj.with||null;HUD.screens.newproj.with=null;NP.name=pre?pre.split('/').pop().toLowerCase().replace(/[^a-z0-9-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,40):'';NP.repos=new Set(pre?[pre]:[]);NP.auto=!!pre;NP.own=new Set;NP.typed='';NP.err=NP.rerr=null;if(!PJ)loadP()},head(){},
 /* design3's "make a project": your repositories on the clock; the pressed ones bend into one strand, the project,
    and its name is typed where that strand runs */
 draw(){const seen=PJ?.repos_seen||[],box=h('div',{cls:'pbox'}),R=ranRows(),narrow=D.size()!=='wide',me=C.me();
  const rows=(R?.rows||[]).filter(r=>!r.folder);for(const r of seen)if(rows.length<8&&!rows.some(x=>x.n===r))rows.push({n:r,c:'Seen on this computer',past:[],today:[],starts:[]});
  /* one typed and added with Enter is a row like the others */for(const n of NP.own)if(!rows.some(x=>x.n===n))rows.push({n,c:'You typed it',past:[],today:[],starts:[]});
  /* as agreed (?p9=proj-new): the repository that ran last is pressed to start with, its strand already in your colour */
  if(!NP.auto&&!NP.repos.size&&R?.rows){NP.auto=true;if(rows[0])NP.repos.add(rows[0].n)}
  for(const r of rows)r.on=NP.repos.has(r.n);
  /* said as Huddle keeps it (util::slug): "Tienda Web" is made as tienda-web, and the button and a line say so before it is pressed */
  const label=()=>{const n=NP.name.trim();return n?`Make ${C.slug(n)||n}`:'Make it'},asIs=()=>{const n=NP.name.trim(),sl=C.slug(n);return sl&&sl!==n?`Its name in Huddle: ${sl}.`:''};
  const nm=D.field('big','Project name',{placeholder:'Name it',value:NP.name,input:v=>{NP.name=v;unbad();const b=C.$('#pmake9');if(b)b.textContent=label();const a=C.$('#pas9');if(a)a.textContent=asIs()},enter:make,max:40});nm.dataset.first=1;
  const typed=D.field('sm mono','Repository, as owner/name',{placeholder:rows.length?'Another repository: owner/name':'Repository: owner/name',value:NP.typed,input:v=>{NP.typed=v;unbad()},/* Enter adds it to those above, pressed; with none above there is nothing to add it to, and Enter makes the project */enter:()=>{if(!rows.length)return make();const t=NP.typed.trim(),q=t&&C.repoOf(t);if(!t)return;if(q){NP.own.add(q);NP.repos.add(q);NP.typed='';/* (a field with the keyboard keeps its words over a redraw) */const f=document.activeElement;if(f?.matches('input'))f.value='';NP.rerr=null}else NP.rerr=RBAD;C.redraw()}}),typedBad=NP.rerr?D.bad(NP.rerr):null;
  /* adding someone is confirmed in Huddle's window: where it cannot open (a workspace), the project is made, and adding is said to need a computer with a screen */
  const noWin=HUD.state?.window?.ok===false&&!HUD.passkey?.ready();
  const after=[h('p',{cls:'say m',id:'pas9'},asIs()),D.say(NP.with?(noWin?`It is made here. Adding ${NP.with} needs Huddle\u2019s window, which cannot open on this computer: add ${NP.with} from a computer of yours with a screen.`:`Then ${NP.with} is added to it, ${HUD.passkey?.ready()?'confirmed with your passkey':'through Huddle\u2019s window'}.`):'Only you are in it until you add people.','m'),NP.err?D.bad(NP.err):null,D.row(D.btn(label(),make,'k',{id:'pmake9'}),HUD.kit.act('x','Cancel',()=>HUD.nav.project(null),{key:'np:cancel'}))];
  box.append(h('h1',{cls:'lede'},'Make a project.'));
  if(!rows.length){box.append(h('p',{cls:'lede2'},'A project shares the sessions of some repositories with some people. No session has run here yet, so type its repository the way its remote names it: owner/name.'),h('div',{cls:'rp9-name mt4'},nm),h('div',{cls:'m9t mw'},typed,typedBad),h('div',{cls:'rp9-after'},...after));nm.style.setProperty('--mine',D.col(me));D.mount(box);return}
  box.append(h('p',{cls:'lede2'},'Press the repositories it holds. Sessions in them belong to the project. These ran on this computer.'));
  const sc=C.$('#scroll'),W=(sc?.clientWidth||innerWidth)-(narrow?32:56);
  const G=repoDraw(W,'project',rows,{pick:r=>{NP.repos.has(r.n)?NP.repos.delete(r.n):NP.repos.add(r.n);NP.err=null;C.redraw()}});G.box.style.marginTop='44px';box.append(G.box);
  const nb=h('div',{cls:'rp9-name'},nm),ab=h('div',{cls:'rp9-after'},...after);nb.style.setProperty('--mine',D.col(me));
  if(!narrow){nb.style.cssText+=`;left:${G.knot+26}px;top:${G.yP-62}px;width:${W-G.knot-30}px`;ab.style.cssText+=`;left:${G.knot+26}px;top:${G.yP+22}px;width:${W-G.knot-30}px`;G.box.append(nb,ab)}else box.append(nb,ab);
  box.append(h('div',{cls:'np9t'},typed,typedBad));
  D.mount(box)}};
/* a fault said is gone as soon as a field changes: it said what was wrong before, not now */
const RBAD='A repository is written owner/name, or as its address.',unbad=()=>{if(!NP.err&&!NP.rerr)return;NP.err=NP.rerr=null;for(const e of document.querySelectorAll('.pbox p.bad'))e.remove()};
/* every fault at once, never one after the other: a name with accents or spaces is made as Huddle keeps it (said under the field), a repository's full address is read as owner/name */
async function make(){const name=C.slug(NP.name.trim()),repos=[...NP.repos],t=NP.typed.trim(),bad=[];if(t){const r=C.repoOf(t);if(r){if(!repos.includes(r))repos.push(r)}else NP.rerr=RBAD}
 if(!name)bad.push(NP.name.trim()?'A project name needs a letter or a number.':'Type a name for the project.');if(!repos.length&&!t)bad.push('Choose or type at least one repository.');
 if((PJ?.projects||C.view()?.projects||[]).some(p=>p.name===name))bad.push(`There is already a project called ${name}.`);
 if(bad.length||NP.rerr){NP.err=bad.join(' ')||null;C.redraw();return}NP.err=null;
 const r=await D.ask('pmake',API.projectCreate(name,repos));if(!r.ok){NP.err=r.error;C.redraw();return}MADE.set(name,Date.now());await Promise.all([loadP(),C.load()]);HUD.nav.project(name,{p9:name});C.openSide({p9:name});
 /* made from someone's row (Make a project with them): adding them is asked at once, its code in the panel */
 const w=NP.with;NP.with=null;if(w&&w!==C.me()&&HUD.state?.window?.ok!==false){/* as pressing their name in the panel's People: its own add, its code there */const at=Date.now(),go=()=>{const b=C.$(`#side [data-k="pn:${CSS.escape(w)}"]`);if(b)b.click();else if(Date.now()-at<4000)setTimeout(go,100)};go()}}
/* what one who may approve in a project approves: what its rules hold for a yes (the prototype's "dana approves pushes") */
S.approves=name=>{const g=(PJ?.projects||[]).find(p=>p.name===name)?.gate;const k=g&&ruleKey(g.rules);return{push:'approves pushes',commands:'approves commands',changes:'approves changes and commands',all:'approves every call'}[k]||null};
S.newProject=w=>{if(typeof w==='string')HUD.screens.newproj.with=w;HUD.nav.place('newproj')};
/* the empty project day's "Start a session": to the new-session row, its folder list open */
S.startHere=P=>{const row=()=>{ui.nsOpen[P.name]=true;ui.scrollNs=true;/* the row is folded while a panel is open: the panel gives way to it */C.side()?C.closeSide():C.redraw()};
 /* the way in's own screen (start.js), the folder that holds the project's repository picked (journey/CONTRACT.md), only
    when Huddle knows such a folder: else the day's own row, where a path is typed and another agent can be picked. No
    answer within two seconds is no folder known: the press is not left waiting */
 const repo=(P.repos||C.view()?.projects?.find(p=>p.name===P.name)?.repos||[])[0];if(!HUD.screens.start||!repo||P.loose)return row();
 if(S.startHere.asked)return;S.startHere.asked=true;let done=false;const end=f=>{if(done)return;done=true;S.startHere.asked=false;f()};
 setTimeout(()=>end(row),2000);
 API.invitedStart().then(st=>end(()=>{if(!(st?.folders||[]).some(f=>f.repo===repo))return row();if(C.side())C.closeSide();HUD.nav.place('start',{session:{repo,back:P.name}})}),()=>end(row))};
}
