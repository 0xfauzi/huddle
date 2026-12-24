'use strict';
/* PROTOTYPE ONLY: the states, the header and the motion around the screen. index.html?s=STATE&theme=dark. In the page,
   sum.js draws into #p9 as the other screens do, and reads GET /api/sum through api.js. What moves over is noted where
   it is: render(), the motion, notKept(), nobody() and before() are the screen's own and move into sum.js. */
{
const C=HUD.core,D=HUD.draw,W=HUD.coverModel,CV=HUD.cover,SC=HUD.coverScreen,S=HUD.sample,{h,sv}=C;
const DAY=86400000,M=t=>HUD.time.midnight(t);
const q=new URLSearchParams(location.search),STATE=q.get('s')||'week';
if(q.get('theme'))document.documentElement.dataset.theme=q.get('theme');
const T5={alice:{c:0,pat:0},bob:{c:1,pat:0},carol:{c:2,pat:0},dana:{c:3,pat:0},eli:{c:4,pat:0}};

/* ---------- the data each state reads ---------- */
const shift=(s,by)=>({...s,first:s.first+by,last:s.last+by,beats:s.beats.map(([t,n])=>[t+by,n]),changes:s.changes.map(([t,p,f])=>[t+by,p,f]),with:s.with.map(w=>({...w,from:w.from+by,to:w.to+by})),spans:s.spans.map(([a,b])=>[a+by,b+by])});
function source(st){const pay=S.projects['payments-api'];let src={sessions:pay.sessions,overlaps:pay.overlaps,messages:pay.messages,asked:pay.asked,kept_from:S.kept_from,keep_days:S.keep_days,overlap_minutes:S.overlap_minutes,now:S.NOW},team=S.team5,projects=S.projects;
 if(st==='partial'){const by=-7*DAY;src={...src,sessions:pay.sessions.filter(s=>s.first<S.MON2).map(s=>shift(s,by)),overlaps:pay.overlaps.filter(o=>o.at<S.MON2).map(o=>({...o,at:o.at+by,a:{...o.a,at:o.a.at+by},b:{...o.b,at:o.b.at+by}})),messages:[],asked:[]}}
 if(st==='solo'){team=['alice'];src={...src,sessions:pay.sessions.filter(s=>s.person==='alice').map(s=>({...s,with:[]})),overlaps:[],messages:[],asked:pay.asked.filter(r=>r.person==='alice'&&r.answer==='timeout')}}
 if(st.startsWith('twenty')){team=S.team20;src={...src,sessions:S.twenty(),overlaps:S.twentyOver(),messages:S.twentyMsg(),asked:[]}}
 if(st.startsWith('cut')){const cut=S.at(S.THU,'14:10'),cs=s=>({...s,beats:s.beats.filter(([t])=>t<cut),changes:s.changes.filter(([t])=>t<cut),with:s.with.filter(w=>w.from<cut).map(w=>({...w,to:Math.min(w.to,cut)}))});src={...src,cut,sessions:src.sessions.map(cs),overlaps:src.overlaps.filter(o=>o.at<cut),messages:src.messages.filter(m=>m.at<cut).map(m=>m.answer&&m.answer.at>=cut?{...m,answer:null}:m),asked:src.asked.filter(r=>r.at<cut)}}
 return{src,team,projects}}

/* ---------- the states ---------- */
const BASE={kind:'week',from:S.MON,scope:{kind:'project',project:'payments-api'}};
const STATES={
 week:{},thisweek:{from:S.MON2},day:{kind:'day',from:S.THU},yesterday:{kind:'day',from:S.MON2},today:{kind:'day',from:S.TUE2},
 quiet:{kind:'day',from:S.SUN},none:{kind:'day',from:S.SAT},notkept:{from:S.d(10,30)},partial:{from:S.d(11,7)},
 solo:{},twenty:{},'twenty-unfold':{fold:false},person:{scope:{kind:'person',person:'bob'}},all:{scope:{kind:'all'}},
 focus:{focus:'bob'},'focus-day':{kind:'day',from:S.THU,focus:'bob'},unfold:{open:{kind:'lane',key:'retry-timeouts'}},stitch:{open:{kind:'stitch',i:0}},
 ask:{open:{kind:'ask',q:'carol'}},askd:{open:{kind:'ask',q:'dana'}},approval:{open:{kind:'ask',q:'rm -rf target/'}},
 pickp:{pick:'Which days'},picks:{pick:'Of what'},copied:{copied:true},loading:{loading:true},older:{older:true},cut:{},entry:{entry:true}};
const ui={...BASE,...(STATES[STATE]||{}),scope:{...BASE.scope,...(STATES[STATE]?.scope||{})}};
const {src,team,projects}=source(STATE);
C.setMe('alice');
if(team.length>5){const fixed={alice:0,bob:1,carol:2,dana:3,eli:4};D.LOOK=D.assign(team,{},fixed)}else D.LOOK=T5;
ui.projects=projects;ui.team=team;

/* ---------- the header, as the page draws it ---------- */
function header(){const proj=ui.scope.kind==='project'||ui.entry;
 C.$('h1').textContent=proj?ui.scope.project:'acme';C.$('#where').textContent=proj?'':team.length===1?'Only you':`${team.length} people, ${team.length>5?14:4} here`;
 for(const b of document.querySelectorAll('#zoom button'))b.setAttribute('aria-pressed',String(b.dataset.z===(proj?'project':'team')));
 const on=C.$('#zoom button[aria-pressed=true]'),z=C.$('#zoom');requestAnimationFrame(()=>{const r=on.getBoundingClientRect(),qq=z.getBoundingClientRect();C.$('#zoom i').style.transform=`translateX(${r.left-qq.left}px) scaleX(${r.width/100})`})}

/* ---------- the screen ---------- */
let last=null,lastRoom=null;const SLOW=+(q.get('slow')||1);
const model=()=>W.make(src,{...ui.scope,projects},W.period(ui.kind,ui.from,S.NOW),{team});
/* the opened mark, found by what the state names */
function resolveOpen(Md){const o=ui.open;if(!o||o.kind!=='ask'||o.i!=null)return;const i=Md.asks.findIndex(a=>a.from===o.q||a.summary===o.q||(o.q==='dana'&&a.from==='dana'&&a.answer));ui.open={kind:'ask',i:Math.max(0,i)}}
/* what has focus keeps it when the screen is drawn again */
const keyOf=e=>!e||e===document.body?null:e.dataset?.mk&&e.classList.contains('cv-hit')?`.cv-hit[data-mk="${e.dataset.mk}"]`:e.classList.contains('cv-pp')?`.cv-pp[data-who="${e.dataset.who}"]`:e.getAttribute('aria-label')?`[aria-label="${CSS.escape(e.getAttribute('aria-label'))}"]`:null;
let afterDraw=null;const settle=()=>{const f=afterDraw;afterDraw=null;if(f)f()};
function render(motion){const was=keyOf(document.activeElement);if(D.width()<240)return;header();const root=C.$('#p9');root.hidden=false;const Wd=D.width()-(D.width()<900?32:56),tiny=Wd<560;
 if(ui.entry){root.replaceChildren(...before(Wd));return}
 const Md=model();resolveOpen(Md);
 const go=o=>{if(o.copy){navigator.clipboard?.writeText(SC.text(Md)).catch(()=>{});ui.copied=true;C.say('Copied: what it came to, as text.');render({still:true});setTimeout(()=>{ui.copied=false;render({still:true})},2000);return}
  if(o.period){const t0=M(S.NOW);const m={today:['day',t0],yesterday:['day',t0-DAY],thisweek:['week',t0],lastweek:['week',t0-7*DAY]}[o.period];ui.kind=m[0];ui.from=m[1];ui.open=null;render({dir:0});return}
  if(o.scope){ui.scope=o.scope==='all'?{kind:'all'}:o.scope.startsWith('u:')?{kind:'person',person:o.scope.slice(2)}:{kind:'project',project:o.scope.slice(2)};ui.focus=null;ui.open=null;render({dir:0});return}
  if(o.kind)ui.kind=o.kind;if(o.from!=null)ui.from=o.from;ui.focus=null;ui.open=null;render({dir:o.dir})};
 const nodes=[SC.bar(Md,ui,go)];
 if(ui.older){nodes.push(h('div',{cls:'tm-top cv-top'},h('h1',{cls:'tm-lede cv-lede'},'This Huddle cannot sum up a week yet. ',h('span',{},'Huddle on this computer is older than this page. It updates by itself, and then this page shows what the week came to.'))));nodes.push(ghost(Md,Wd,'older'));root.replaceChildren(...nodes);return}
 if(ui.loading){nodes.push(h('div',{cls:'tm-top cv-top'},h('h1',{cls:'tm-lede cv-lede cv-wait9'},`Reading ${W.periodWords(Md.P,S.NOW).short} from what this computer keeps.`)));nodes.push(ghost(Md,Wd,'loading'));root.replaceChildren(...nodes);return}
 if(Md.unknown?.all){nodes.push(...notKept(Md,Wd,tiny));root.replaceChildren(...nodes);return}
 if(!Md.lanes.length){nodes.push(...nobody(Md,Wd,tiny,go));root.replaceChildren(...nodes);return}
 const L=SC.lede(Md),waits=SC.waits(Md);
 nodes.push(h('div',{cls:'tm-top cv-top'},h('h1',{cls:'tm-lede cv-lede',tabindex:-1},L.ink,L.grey?[' ',h('span',{},L.grey)]:null),waits.length?h('div',{cls:'tm-waits'},waits):null));
 if(Md.unknown)nodes.push(h('p',{cls:'cv-note'},`This computer keeps what agents did for ${C.plural(Md.keep_days,'day')}. Nothing from before ${W.dow(Md.kept_from)} ${C.hm(Md.kept_from)} is left, so the drawing starts there.`));
 if(Md.cut)nodes.push(h('p',{cls:'cv-note'},`This week had more than 200 000 events, the most this computer reads at once. What came after ${W.dow(Md.cut)} ${C.hm(Md.cut)} is not drawn.`));
 if(ui.focus){const p=Md.people.find(x=>x.person===ui.focus);if(p)nodes.push(h('p',{cls:'cv-note cv-fol'},h('b',{},`Following ${W.who(p.person)}: `),`${W.span(p.ms)} on ${C.plural(p.days,'day')}, ${C.list(orderOf(p).map(t=>t.label))}${p.lanes.length>1?', in that order':''}. `,D.lnk('Show everyone',()=>{ui.focus=null;C.say('Showing everyone.');render({focus:true})})))}
 /* an opened lane or mark: measured at its width first, so the loom can make room under its lane */
 let det=null;const close=()=>closeOpen();
 if(ui.open){det=SC.detail(Md,ui.open,close);const S2=CV.size(Wd),w=S2.mode==='wide'?S2.LW+S2.LG-8:Math.min(Wd-S2.PW-S2.SW-8,600);det.w=w;det.box.style.width=w+'px';det.box.style.visibility='hidden';root.append(det.box);det.h=det.box.offsetHeight;det.box.remove();det.box.style.visibility=''}
 const opts={width:Wd,focus:ui.focus,open:ui.open,fold:ui.fold,room:det?{key:det.key,h:det.h,lane:ui.open.kind==='lane'}:null,
  onLane:t=>{if(Md.P.kind==='day'){C.say(`Opening ${t.label}.`);return}const was=ui.open?.kind==='lane'&&ui.open.key===t.key;ui.open=was?null:{kind:'lane',key:t.key};afterDraw=()=>(was?[...document.querySelectorAll('.cv-ln')].find(x=>x.getAttribute('aria-label').startsWith(t.key)):C.$('.cv-det'))?.focus();render({room:true})},
  onFold:()=>{ui.fold=false;C.say('Showing every piece of work.');render({unfold:true})},
  onDay:d=>{C.say(`Opening ${W.dayFull(d)}.`);ui.kind='day';ui.from=d;ui.focus=null;ui.open=null;render({zoom:d,prev:last})},
  onPerson:p=>{ui.focus=ui.focus===p?null:p;C.say(ui.focus?`Following ${W.who(p)}.`:'Showing everyone.');render({focus:true})},
  onMark:(k,i)=>{const was=ui.open&&ui.open.kind===k&&ui.open.i===i;ui.open=was?null:{kind:k,i};afterDraw=()=>(was?C.$(`.cv-hit[data-mk="${k}${i}"]`):C.$('.cv-det'))?.focus();render({room:true})}};
 const st=CV.stage(Md,opts);
 if(det&&st.roomY!=null){D.at(det.box,0,st.roomY,{w:det.w});st.node.append(det.box)}
 /* following a person, or an opened lane or mark: what it involves stays, the rest steps back */
 const keep=ui.focus?[ui.focus]:ui.open?involved(Md,ui.open):null;
 const dimIt=node=>{if(!keep)return;for(const e of node.querySelectorAll('[data-who]')){const ws=e.dataset.who.split(' ');if(!ws.some(w=>keep.includes(w)))e.classList.add('dim')}
  if(ui.open&&ui.open.kind!=='lane')for(const e of node.querySelectorAll('[data-mk]'))if((e.tagName==='g'||e.classList.contains('cv-sn'))&&e.dataset.mk!==ui.open.kind+ui.open.i)e.classList.add('dim')};
 dimIt(st.node);
 const wrap=h('div',{cls:'cv-d'},st.node);nodes.push(wrap);
 /* opening or closing: the room grows or shrinks, the loom drawn again at each frame, so every strand stays whole */
 const prevRoom=lastRoom;lastRoom=opts.room;let roomRunning=false;
 if(motion&&(motion.room||motion.close)&&!C.still.matches){const to=opts.room,key0=to?.key??prevRoom?.key,h0=prevRoom&&to&&prevRoom.key===to.key?prevRoom.h:to?0:prevRoom?.h||0,h1=to?to.h:0,lane=to?to.lane:prevRoom?.lane;
  if(key0&&h0!==h1){roomRunning=true;const bx=det?.box;if(bx)bx.style.opacity='0';const t0=performance.now(),DUR=260*SLOW;
   const tick=now=>{const u=Math.min(1,(now-t0)/DUR),e=1-Math.pow(1-u,3);
    if(u<1){const s2=CV.stage(Md,{...opts,room:{key:key0,h:h0+(h1-h0)*e,lane}});dimIt(s2.node);wrap.replaceChildren(s2.node);requestAnimationFrame(tick)}
    else{wrap.replaceChildren(st.node);roomRunning=false;settle();if(bx){bx.style.opacity='';bx.animate([{opacity:0},{opacity:1}],{duration:160*SLOW})}}};
   requestAnimationFrame(tick);motion={still:true}}}
 if(!roomRunning)settle();
 if(tiny)nodes.push(h('p',{cls:'cv-who'},Md.people.map((p,i)=>[i?', ':'',h('b',{},W.Who(p.person)),' ',W.span(p.ms,true)]),'.'));
 nodes.push(h('p',{cls:'cv-key'},key(Md)));
 root.replaceChildren(...nodes);
 if(!afterDraw&&was){const k=was.replace(/ Show everyone"\]$| Follow \w+"\]$/,'');const e=root.querySelector(was)||(k!==was?[...root.querySelectorAll('.cv-pp')].find(x=>was.includes(x.dataset.who)):null);e?.focus({preventScroll:true})}
 if(ui.pick){const b=[...root.querySelectorAll('.pick')].find(x=>x.getAttribute('aria-label')?.startsWith(ui.pick));b?.click();ui.pick=null}
 animate(motion,st,Md);last={Md,st}}
const involved=(Md,o)=>{if(o.kind==='lane')return Md.lanes.find(t=>t.key===o.key).people.map(p=>p.person);if(o.kind==='stitch'){const s=Md.stitches[o.i];return[s.a.person,s.b.person]}const a=Md.asks[o.i];return[a.from,a.to||a.by].filter(Boolean)};
const orderOf=p=>{const seen=[];for(const x of p.sits)if(!seen.includes(x.lane))seen.push(x.lane);return seen};
/* the key: only the marks that are on the screen */
function key(Md){const k=[`Each lane is ${Md.scope.kind==='all'?'a project':'a piece of work: the sessions that share its name'}. Each person is one strand, thick where their agents were busy${Md.people.some(p=>p.lanes.some(x=>x.drove||x.watched))?', thin beside the host where they watched, fuller where they drove':''}.`];
 if(Md.stitches.length)k.push(`A grey stitch joins two people who changed one file within ${C.plural(Md.overlap_minutes,'minute')}.`);
 if(Md.asks.length)k.push('A line from a strand is something asked: it ends in a dot where it was answered, a cut where it was refused, an open ring where nobody answered.');
 return k.join(' ')}

/* ---------- motion: once, from where it was to where it is ---------- */
const E='cubic-bezier(.16,1,.3,1)';
function animate(m,st,Md){if(C.still.matches||!m||m.still)return;const svg=st.svg,words=st.node.querySelectorAll('.cv-ln,.cv-pp,.cv-sn,.cv-fn,.cv-fc,.cv-fh,.cv-axis');
 if(m.zoom&&m.prev){/* a day opened from the week: the day's column widens into the whole drawing */
  const cl=m.prev.st.c.cells.find(x=>x.day===m.zoom);if(cl){const s=(cl.b-cl.a)/(st.DX1-st.DX0);svg.style.transformOrigin=`${st.DX0}px 0`;svg.animate([{transform:`translateX(${cl.a-st.DX0}px) scaleX(${s})`,opacity:.3},{transform:'none',opacity:1}],{duration:SLOW*520,easing:E});words.forEach(l=>l.animate([{opacity:0},{opacity:1}],{duration:SLOW*260,delay:SLOW*360,fill:'backwards'}))}return}
 if(m.dir){const d=m.dir*48;st.node.animate([{transform:`translateX(${d}px)`,opacity:0},{transform:'none',opacity:1}],{duration:SLOW*320,easing:E});return}
 if(m.dir===0){st.node.animate([{opacity:0},{opacity:1}],{duration:SLOW*240});return}
 if(m.focus){const p=st.node.querySelectorAll('svg [data-who]:not(.dim)');for(const e of p)if(e.tagName==='path'&&getComputedStyle(e).fill==='none'&&!e.closest('[data-mk]'))D.drawIn(e);return}
 if(m.room||m.close||m.unfold){/* what is under the opened lane moves down to where it is now; the words come in */
  if(m.unfold)for(const e of st.node.querySelectorAll('.cv-ln'))e.animate([{opacity:0},{opacity:1}],{duration:SLOW*260,fill:'backwards'})}}

/* ---------- a period this computer keeps nothing of ---------- */
function notKept(Md,Wd,tiny){const P=Md.P,pw=W.periodWords(P,S.NOW),ago=Math.round((M(S.NOW)-P.end)/DAY);
 const out=[h('div',{cls:'tm-top cv-top'},h('h1',{cls:'tm-lede cv-lede',tabindex:-1},`Huddle on this computer does not know what ${pw.short} came to.`,' ',h('span',{},`It keeps what agents did for ${C.plural(Md.keep_days,'day')}, and that week ended ${C.plural(ago,'day')} ago.`)))];
 /* the last six weeks on one line: what is kept is the person's own strand, the week asked for an open ring beyond the cut */
 const tw2=t=>t.length*8.4,DW=Wd,hh=150,s=D.svg(DW,hh),box=h('div',{cls:'cv-kr'},s);box.style.height=hh+'px';
 const t0=M(S.NOW)-41*DAY,X=t=>(t-t0)/(S.NOW-t0)*DW,y=78,mine=src.sessions.filter(x=>x.person===C.me());
 s.append(sv('path',{d:`M0 ${y}H${DW}`,class:'cv-quiet'}));
 for(let i=1;i<6;i++){const x=X(t0+i*7*DAY);s.append(sv('line',{x1:x,x2:x,y1:36,y2:hh-10,class:'tm-gap'}))}
 /* the kept days: this person's own work, as it is kept */
 const kx=X(Md.kept_from);s.append(D.fibre(`M${kx} ${y}H${DW}`,D.col(C.me()),1.3));
 const byDay=new Map();for(const x of mine)for(const[t,n]of x.beats)if(t>=Md.kept_from)byDay.set(M(t),(byDay.get(M(t))||0)+n);
 const mx=Math.max(1,...byDay.values());for(const[d,n]of byDay){const a=X(d+8*3600000),b=X(d+19*3600000);s.append(D.fibre(`M${a+2} ${y}H${b-2}`,D.col(C.me()),5+6*Math.sqrt(n/mx)))}
 s.append(sv('path',{d:`M${kx} ${y-13}V${y+13}`,class:'cv-cut'}));
 const a=X(P.from),b=X(P.end);s.append(sv('path',{d:`M${a} ${y}H${b}`,style:'stroke:var(--bar);stroke-width:1.3'}));s.append(D.ring((a+b)/2,y,'var(--mid)',6));
 for(let i=0;i<6;i++){if(tiny&&i%2)continue;const t=t0+i*7*DAY;if(X(t)+60>DW-50)continue;const l=h('span',{cls:'tm-t st'},`${new Date(t).getDate()} ${W.mon(t).slice(0,3)}`);D.at(l,X(t)+4,8);box.append(l)}
 const td=h('span',{cls:'tm-t now en'},'Today');D.at(td,DW,8);box.append(td);
 const l1=h('span',{cls:'cv-krl'},h('b',{},pw.name),', asked for');D.at(l1,Math.max(0,Math.min((a+b)/2-40,DW-tw2(pw.name+', asked for'))),y-36);box.append(l1);
 const l2=h('span',{cls:'cv-krl kk'},`Kept: the last ${C.plural(Md.keep_days,'day')}`);D.at(l2,null,y+16,{right:0});box.append(l2);
 out.push(h('div',{cls:'cv-d'},box),h('p',{cls:'say m cv-note'},'What agents did is kept only on each computer and is never sent to another one, so no teammate\u2019s Huddle can fill this in either. ',D.lnk('Keep more days',()=>C.say('Opening This computer, what this computer keeps.'))));
 return out}

/* ---------- nobody worked ---------- */
/* The day is drawn all the same: every person's strand is a grey hair across it, coming in from where their work last
   was and going on to where it went next, each end a button to that day. */
function nobody(Md,Wd,tiny,go){const P=Md.P,pw=W.periodWords(P,S.NOW),sc=Md.scope,S2=CV.size(Wd);
 const all=src.sessions.filter(s=>sc.kind!=='person'||s.person===sc.person);
 const out=[h('div',{cls:'tm-top cv-top'},h('h1',{cls:'tm-lede cv-lede',tabindex:-1},`Nobody worked${sc.kind==='project'?` in ${sc.project}`:''} ${/^the week/.test(pw.short)?'in ':''}${pw.short}.`,' ',h('span',{},Md.unknown?`This computer keeps only what came after ${W.dow(Md.kept_from)} ${C.hm(Md.kept_from)}, and no session sent anything after that.`:P.kind==='week'?'No session sent anything all week.':'No session sent anything that day.')))];
 const ppl=team.map(p=>{const bs=all.filter(s=>s.person===p),b=bs.filter(s=>s.last<P.from).sort((x,y)=>y.last-x.last)[0],a=bs.filter(s=>s.first>=P.to).sort((x,y)=>x.first-y.first)[0];return{p,b,a}}).filter(x=>x.b||x.a);
 const pitch=tiny?96:56,top=tiny?60:40,hh=top+ppl.length*pitch+10,s=D.svg(Wd,hh),box=h('div',{cls:'cv-kr'},s);box.style.height=hh+'px';
 const x0=tiny?0:S2.LW+S2.LG,x1=Wd-(tiny?0:S2.PW+S2.SW),stub=Math.min(70,(x1-x0)*.16);
 for(let t=8;t<=20;t+=2){const x=x0+stub+(x1-x0-2*stub)*(t-8)/12;s.append(sv('line',{x1:x,x2:x,y1:30,y2:hh,class:'tm-gap'}));if(!tiny||t%4===0){const l=h('span',{cls:'tm-t'},`${String(t).padStart(2,'0')}:00`);D.at(l,x,4);box.append(l)}}
 ppl.forEach(({p,b,a},i)=>{const y=top+i*pitch+12,col=D.col(p);
  s.append(sv('path',{d:`M${x0+stub} ${y}H${x1-stub}`,class:'cv-quiet'}));
  if(b)s.append(D.fibre(`M${x0} ${y}H${x0+stub}`,col,6,{}));else s.append(sv('path',{d:`M${x0} ${y}H${x0+stub}`,class:'cv-quiet'}));
  if(a)s.append(D.fibre(`M${x1-stub} ${y}H${x1}`,col,6));else s.append(sv('path',{d:`M${x1-stub} ${y}H${x1}`,class:'cv-quiet'}));
  if(!tiny){const nm=h('p',{cls:'cv-krl'},h('b',{},W.Who(p)));D.at(nm,0,y-11);box.append(nm)}
  if(tiny){if(b){const e=h('button',{cls:'cv-nb one','aria-label':`${W.Who(p)}: ${b.label} until ${W.dayFull(b.last)} ${C.hm(b.last)}. Open that day`,on:()=>go({kind:'day',from:M(b.last),dir:-1})},h('b',{},`${W.Who(p)}, ${b.label}`),` until ${W.dw(b.last)} ${C.hm(b.last)}`);D.at(e,0,y-34,{w:Wd});box.append(e)}
   if(a){const e=h('button',{cls:'cv-nb one r','aria-label':`${W.Who(p)}: ${a.label} from ${W.dayFull(a.first)} ${C.hm(a.first)}. Open that day`,on:()=>go({kind:'day',from:M(a.first),dir:1})},`then `,h('b',{},a.label),` from ${W.dw(a.first)} ${C.hm(a.first)}`);D.at(e,null,y+4,{right:0,w:Wd});box.append(e)}return}
  if(b){const e=h('button',{cls:'cv-nb','aria-label':`${W.Who(p)}: ${b.label} until ${W.dayFull(b.last)} ${C.hm(b.last)}. Open that day`,on:()=>go({kind:'day',from:M(b.last),dir:-1})},h('b',{},b.label),`until ${W.dw(b.last)} ${C.hm(b.last)}`);D.at(e,x0+stub+10,y-24,{w:(x1-x0)/2-stub-10});box.append(e)}
  if(a){const e=h('button',{cls:'cv-nb r','aria-label':`${W.Who(p)}: ${a.label} from ${W.dayFull(a.first)} ${C.hm(a.first)}. Open that day`,on:()=>go({kind:'day',from:M(a.first),dir:1})},h('b',{},a.label),`from ${W.dw(a.first)} ${C.hm(a.first)}`);D.at(e,null,y-24,{right:Wd-x1+stub+10,w:(x1-x0)/2-stub-10});box.append(e)}});
 out.push(h('div',{cls:'cv-d'},box));return out}

/* ---------- reading, or an older Huddle: the clock, and the lanes as grey hairs ---------- */
function ghost(Md,Wd,why){const S2=CV.size(Wd),x0=S2.LW+S2.LG,x1=Wd-S2.PW-S2.SW,c=CV.clock({...Md,lanes:[]},x0,x1,{gap:S2.mode==='tiny'?8:20}),hh=260,s=D.svg(Wd,hh),box=h('div',{cls:'cv-kr'},s);box.style.height=hh+'px';
 const fits=f=>c.cells.every(q=>f(q.day).length*8.2+6<=q.b-q.a+c.gap),lab=fits(W.dayShort)?W.dayShort:fits(W.dw)?W.dw:d=>W.dw(d).charAt(0);
 if(c.wk)c.cells.forEach((cl,i)=>{if(i)s.append(sv('line',{x1:cl.a-c.gap/2,x2:cl.a-c.gap/2,y1:30,y2:hh,class:'tm-gap'}));const l=h('span',{cls:'cv-day'},lab(cl.day));D.at(l,cl.a,0);box.append(l)});
 for(let i=0;i<5;i++){const y=58+i*44;s.append(sv('path',{d:`M${x0} ${y}H${x1}`,class:'cv-quiet'}))}
 return h('div',{cls:'cv-d'},box)}

/* ---------- on the project day: before today ---------- */
/* One sentence for last week and one for yesterday, each opening its screen, and the small loom of the last eight days
   under them: each day a button. It sits between "New session" and "Earlier". */
function before(Wd){const t0=M(S.NOW),wkP=W.period('week',t0-7*DAY,S.NOW),yP=W.period('day',t0-DAY,S.NOW);
 const mk=P=>W.make(src,{kind:'project',project:'payments-api',projects},P,{team});const wkM=mk(wkP),yM=mk(yP);
 const top=wkM.lanes[0],yTop=yM.lanes[0];
 const sec=h('section',{cls:'cv-before','aria-label':'Before today'},h('h2',{},'Before today'),
  h('p',{cls:'cv-bs'},D.lnk('Last week',()=>C.say('Opening last week.')),` went mostly into ${top.label}: ${W.span(top.ms)}, by ${C.list(top.people.map(p=>W.who(p.person)))}. `,wkM.stitches.length?h('span',{},`${W.cap(W.who(wkM.stitches[0].b.person))} and ${W.who(wkM.stitches[0].a.person)} changed ${W.base(wkM.stitches[0].file)} ${wkM.stitches[0].mins} minutes apart on ${W.dow(wkM.stitches[0].at)}. `):null,
   D.lnk('Yesterday',()=>C.say('Opening yesterday.')),` ${C.list(yM.people.map(p=>W.who(p.person)))} worked ${W.span(yM.total)}, the most in ${yTop.label}.`));
 /* the last eight days, Monday 14 to yesterday, as one small loom */
 const P8={kind:'week',from:t0-8*DAY,to:t0,end:t0,days:[...Array(8)].map((_,i)=>t0-(8-i)*DAY),all:[],live:false};
 const m8=W.make(src,{kind:'project',project:'payments-api',projects},P8,{team});
 const hh=Math.min(64,8+m8.lanes.length*6),wd=Wd,s=CV.mini(m8,wd,hh),bm=h('div',{cls:'cv-bm'});bm.style.height=(hh+30)+'px';
 const c=CV.clock(m8,0,wd,{gap:6});
 for(const cl of c.cells){const b=h('button',{cls:'cv-bd'+(cl.day===t0-DAY?' cur':''),'aria-label':`Open ${W.dayFull(cl.day)}`,on:()=>C.say(`Opening ${W.dayFull(cl.day)}.`)},Wd<560?W.dw(cl.day).charAt(0):cl.day===t0-DAY?'Yesterday':W.dayShort(cl.day));D.at(b,cl.a,0,{w:Math.max(24,cl.b-cl.a)});bm.append(b)}
 s.style.position='absolute';s.style.top='28px';bm.append(s);sec.append(bm);
 sec.append(h('p',{cls:'cv-older'},D.lnk('The week before',()=>C.say('Opening the week of 7 December.'))));
 /* the project day around it, as the page has it */
 const ns=h('section',{cls:'nsec cv-mock'},h('div',{cls:'ns9'},h('h2',{cls:'nm9'},'New session'),h('p',{},'Start ',h('button',{cls:'pick'},'Claude Code'),' in ',h('button',{cls:'pick'},'~/code/payments'),'.'),h('small',{},'Live from the start, so that bob, carol, dana and eli can join.')),h('div',{cls:'ns9a'},D.btn('Start it',null,'k o')));
 const past=h('div',{id:'past',cls:'cv-mock'},h('h2',{},'Earlier'),h('ul',{},[['charge-states','Draw every state a charge can be in.','You, Sunday, 14:40 to 15:20','var(--p0)'],['webhook-docs','Write the webhook rules down in the docs.','carol, Thursday, 09:40 to 15:10','var(--p2)']].map(([a,b,c2,col])=>{const li=h('li',{cls:'was'},h('b',{},a),h('span',{},b),h('span',{},c2));li.style.setProperty('--who',col);return li})));
 return[ns,sec,past]}

/* Escape closes an opened lane or mark and gives focus back to what opened it */
/* closing gives focus back to what opened it, once the room has closed */
function closeOpen(){const k=ui.open;if(!k)return;ui.open=null;afterDraw=()=>(k.kind==='lane'?[...document.querySelectorAll('.cv-ln')].find(x=>x.getAttribute('aria-label').startsWith(k.key)):document.querySelector(`.cv-hit[data-mk="${k.kind}${k.i}"]`))?.focus({preventScroll:true});C.say('Closed.');render({close:k})}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&ui.open)closeOpen()});
window.addEventListener('resize',()=>render({still:true}));
document.fonts.ready.then(()=>render(null));
HUD.redraw=()=>render({still:true});
HUD.cover.state=ui;
}
