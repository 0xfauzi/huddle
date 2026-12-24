'use strict';
/* PROTOTYPE ONLY: the states, the header and the motion around the screen. index.html?s=STATE&theme=dark. In the page,
   sum.js draws into #p9 as the other screens do, and reads GET /api/sum through api.js. */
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
 if(st.startsWith('twenty')){team=S.team20;src={...src,sessions:S.twenty(),overlaps:twentyOver(),messages:[],asked:[]}}
 if(st==='cut'){const cut=S.at(S.THU,'14:10'),cs=s=>({...s,beats:s.beats.filter(([t])=>t<cut),changes:s.changes.filter(([t])=>t<cut),with:s.with.filter(w=>w.from<cut).map(w=>({...w,to:Math.min(w.to,cut)}))});src={...src,cut,sessions:src.sessions.map(cs),overlaps:src.overlaps.filter(o=>o.at<cut),messages:src.messages.filter(m=>m.at<cut).map(m=>m.answer&&m.answer.at>=cut?{...m,answer:null}:m),asked:src.asked.filter(r=>r.at<cut)}}
 return{src,team,projects}}
function twentyOver(){const ss=S.twenty();const out=[];for(let i=0;i<ss.length;i++)for(let j=i+1;j<ss.length;j++){const a=ss[i],b=ss[j];if(a.person===b.person)continue;for(const[ta,,fa]of a.changes)if(fa==='src/config.rs'){const hit=b.changes.find(([tb,,fb])=>fb===fa&&Math.abs(tb-ta)<100*60000&&tb>ta);if(hit&&out.length<5&&!out.some(o=>o.a.label===a.label||o.b.label===b.label)){out.push({file:fa,repo:'acme/payments',at:hit[0],a:{person:a.person,label:a.label,at:ta},b:{person:b.person,label:b.label,at:hit[0]}});break}}}return out}

/* ---------- the states ---------- */
const BASE={kind:'week',from:S.MON,scope:{kind:'project',project:'payments-api'}};
const STATES={
 week:{},thisweek:{from:S.MON2},day:{kind:'day',from:S.THU},yesterday:{kind:'day',from:S.MON2},today:{kind:'day',from:S.TUE2},
 quiet:{kind:'day',from:S.SUN},none:{kind:'day',from:S.SAT},notkept:{from:S.d(10,30)},partial:{from:S.d(11,7)},
 solo:{},twenty:{},'twenty-unfold':{fold:false},person:{scope:{kind:'person',person:'bob'}},all:{scope:{kind:'all'}},
 focus:{focus:'alice'},'focus-day':{kind:'day',from:S.THU,focus:'bob'},unfold:{unfold:'retry-timeouts'},stitch:{open:{kind:'stitch',i:0}},ask:{open:{kind:'ask',i:2}},askd:{open:{kind:'ask',i:0}},approval:{open:{kind:'approval',i:0}},
 pickp:{pick:'Which days'},picks:{pick:'Of what'},copied:{copied:true},loading:{loading:true},older:{older:true},cut:{},entry:{entry:true},
 ideaA:{idea:'A'},ideaB:{idea:'B'},ideaC:{idea:'C'},'ideaA-day':{idea:'A',kind:'day',from:S.THU},'ideaB-day':{idea:'B',kind:'day',from:S.THU}};
const ui={...BASE,...(STATES[STATE]||{}),scope:{...BASE.scope,...(STATES[STATE]?.scope||{})}};
const {src,team,projects}=source(STATE);
C.setMe('alice');
if(team.length>5){const fixed={alice:0,bob:1,carol:2,dana:3,eli:4};D.LOOK=D.assign(team,{},fixed)}else D.LOOK=T5;
ui.projects=projects;ui.team=team;

/* ---------- the header, as the page draws it ---------- */
function header(){const proj=ui.scope.kind==='project',hd=C.$('header');
 const h1=C.$('h1');h1.textContent=proj?ui.scope.project:'acme';C.$('#where').textContent=proj?'':`${team.length} people, 4 here`;if(team.length===1)C.$('#where').textContent='Only you';if(team.length>5)C.$('#where').textContent=`${team.length} people, 14 here`;
 for(const b of document.querySelectorAll('#zoom button'))b.setAttribute('aria-pressed',String(b.dataset.z===(proj?'project':'team')));
 const on=C.$(`#zoom button[aria-pressed=true]`),z=C.$('#zoom');requestAnimationFrame(()=>{const r=on.getBoundingClientRect(),q=z.getBoundingClientRect();C.$('#zoom i').style.transform=`translateX(${r.left-q.left}px) scaleX(${r.width/100})`})}

/* ---------- drawing ---------- */
let last=null;
function model(){const P=W.period(ui.kind,ui.from,S.NOW);const sc={...ui.scope,projects};return W.make(src,sc,P,{team})}
function render(motion){if(D.width()<240)return;header();const root=C.$('#p9');root.hidden=false;const Wd=D.width()-(D.width()<900?32:56),narrow=Wd<840,tiny=Wd<560;
 if(ui.entry){root.replaceChildren(...entry(Wd,narrow,tiny));return}
 const Md=model();
 const go=o=>{if(o.copy){ui.copied=true;C.say('Copied: what it came to, as text.');render();setTimeout(()=>{ui.copied=false;render()},2000);return}
  if(o.period){const t0=M(S.NOW);const m={today:['day',t0],yesterday:['day',t0-DAY],thisweek:['week',t0],lastweek:['week',t0-7*DAY]}[o.period];ui.kind=m[0];ui.from=m[1];render({dir:0});return}
  if(o.scope){ui.scope=o.scope==='all'?{kind:'all'}:o.scope.startsWith('u:')?{kind:'person',person:o.scope.slice(2)}:{kind:'project',project:o.scope.slice(2)};ui.focus=null;render({dir:0});return}
  if(o.kind)ui.kind=o.kind;if(o.from!=null)ui.from=o.from;ui.focus=null;ui.open=null;ui.unfold=null;render({dir:o.dir,zoomOut:o.zoomOut})};
 const nodes=[];
 nodes.push(SC.bar(Md,ui,go));
 if(ui.older){nodes.push(h('div',{cls:'tm-top cv-top'},h('h1',{cls:'tm-lede cv-lede'},'This Huddle cannot sum up a week yet.')),h('p',{cls:'cv-note'},'Huddle on this computer is older than this page. It updates by itself, and then this page shows what the week came to.'));root.replaceChildren(...nodes);return}
 if(ui.loading){nodes.push(h('div',{cls:'tm-top cv-top'},h('h1',{cls:'tm-lede cv-lede cv-wait9'},`Reading ${W.periodWords(Md.P,S.NOW).short} from what this computer keeps.`)));const st=CV.stage({...Md,tracks:[],people:[],files:[],stitches:[],asks:[],approvals:[]},{width:Wd,narrow,tiny,people:false});nodes.push(h('div',{cls:'cv-d'},st.node));root.replaceChildren(...nodes);return}
 if(Md.unknown?.all){nodes.push(...notKept(Md,Wd,tiny));root.replaceChildren(...nodes);return}
 if(!Md.tracks.length){nodes.push(...nobody(Md,Wd,narrow,tiny,go));root.replaceChildren(...nodes);return}
 if(ui.idea==='A'||ui.idea==='B'){nodes.push(...HUD.ideas[ui.idea](Md,Wd,{narrow,tiny}));root.replaceChildren(...nodes);return}
 const L=SC.lede(Md),waits=SC.waits(Md);
 nodes.push(h('div',{cls:'tm-top cv-top'},h('h1',{cls:'tm-lede cv-lede',tabindex:-1},L.ink,L.grey?[' ',h('span',{},L.grey)]:null),waits.length?h('div',{cls:'tm-waits'},waits):null));
 if(Md.unknown)nodes.push(h('p',{cls:'cv-note'},`This computer keeps what agents did for ${C.plural(Md.keep_days,'day')}: nothing before ${C.hm(Md.kept_from)} on ${W.dayFull(M(Md.kept_from))} is left, so the week starts there.`));
 if(Md.cut)nodes.push(h('p',{cls:'cv-note'},`This period had more than 200 000 events. Huddle read them up to ${W.dow(Md.cut)} ${C.hm(Md.cut)}; what came after is not drawn.`));
 /* a mark, opened: measured at its width before the drawing is laid out, so the drawing can make room under it */
 let det=null;if(ui.open){det=SC.detail(Md,ui.open,tiny,()=>{ui.open=null;render({close:true});[...document.querySelectorAll('.cv-hit')].find(x=>x.getAttribute('aria-label')===ui.from9)?.focus()});const w=Math.min(tiny?Wd:420,Wd);det.w=w;det.box.style.width=w+'px';det.box.style.visibility='hidden';root.append(det.box);det.h=det.box.offsetHeight;det.box.remove();det.box.style.visibility=''}
 const st=CV.stage(Md,{width:Wd,narrow,tiny,focus:ui.focus,open:ui.open,unfold:ui.unfold,fold:ui.fold,room:det?{key:det.key,h:det.h}:null,
  onTrack:t=>{if(Md.P.kind==='day'){C.say(`Opening ${t.label}.`);return}ui.unfold=ui.unfold===t.key?null:t.key;render({unfold:t.key})},
  onFold:()=>{ui.fold=false;render({unfold:'__fold'})},onDay:d=>{C.say(`Opening ${W.dayFull(d)}.`);ui.zoomFrom=d;ui.kind='day';ui.from=d;ui.focus=null;ui.unfold=null;render({zoom:d,prev:last})},
  onPerson:p=>{ui.focus=ui.focus===p?null:p;C.say(ui.focus?`Following ${p}.`:'Showing everyone.');render({focus:true})},onMark:(k,i)=>{ui.from9=document.activeElement?.getAttribute('aria-label');ui.open=ui.open&&ui.open.kind===k&&ui.open.i===i?null:{kind:k,i};render({mark:true})},onSession:s=>C.say('Opening the session.')});
 const dw=h('div',{cls:'cv-d'},st.node);
 if(det&&st.roomY!=null){const x=st.X(det.at);D.at(det.box,Math.max(0,Math.min(x-24,st.DW-det.w)),st.roomY,{w:det.w});det.box.tabIndex=-1;st.node.append(det.box);det.x=x}
 nodes.push(dw);
 if(!narrow||true){if(narrow){const pl=h('div',{cls:'cv-people nar'},CV.peopleList(Md,{focus:ui.focus,onPerson:p=>{ui.focus=ui.focus===p?null:p;render({focus:true})}}));nodes.push(h('h3',{cls:'cv-fh st'},'Who worked how long'),pl)}}
 nodes.push(h('p',{cls:'cv-key'},key(Md)));
 root.replaceChildren(...nodes);
 if(det&&motion&&motion.mark)det.box.focus({preventScroll:true});
 if(ui.pick){const b=[...root.querySelectorAll('.pick')].find(x=>x.closest('.pk9')&&x.getAttribute('aria-label')?.startsWith(ui.pick));b?.click();ui.pick=null}
 animate(motion,st,Md);last={Md,st}}
function key(Md){const wk=Md.P.kind==='week';return`${Md.scope.kind==='all'?'Each track is a project':'Each track is a piece of work: the sessions that share its name'}. A strand is a person in it, as thick as what their agent did${Md.tracks.some(t=>t.lanes.some(l=>l.sits.some(s=>s.guest)))?'; a thin one beside it watched, a fuller one drove':''}${wk?', and a grey hair is a night or more when the work waited':''}. A stitch joins two people who changed one file within ${C.plural(Md.overlap_minutes,'minute')}. A thread is a question from one session to another: a dot where it was answered, an open ring where it was not. A flag is a request for approval: a dot for yes, a cut for no, a ring for no answer.`}

/* ---------- motion: once, from where it was to where it is ---------- */
function animate(m,st,Md){if(C.still.matches)return;const svg=st.node.querySelector('.cv-ink'),labels=st.node.querySelectorAll('.cv-tn,.cv-ct,.cv-fl,.cv-fn,.cv-people,.cv-fh');
 const E='cubic-bezier(.16,1,.3,1)';
 if(!m||m.first){svg.animate([{clipPath:'inset(0 100% 0 0)'},{clipPath:'inset(0 0% 0 0)'}],{duration:900,easing:E,fill:'backwards',delay:120});labels.forEach(l=>l.animate([{opacity:0},{opacity:1}],{duration:420,delay:700,fill:'backwards'}));return}
 if(m.zoom&&m.prev){/* a day opened from the week: the day's column widens into the whole drawing */
  const pc=m.prev.st.c,i=pc.days.indexOf(m.zoom);if(i>=0){const[a,b]=pc.cell[i],s=(b-a)/st.DW;svg.style.transformOrigin='0 0';svg.animate([{transform:`translateX(${a}px) scaleX(${s})`,opacity:.35},{transform:'none',opacity:1}],{duration:520,easing:E});labels.forEach(l=>l.animate([{opacity:0},{opacity:1}],{duration:300,delay:380,fill:'backwards'}))}return}
 if(m.dir){const d=m.dir*48;st.node.animate([{transform:`translateX(${d}px)`,opacity:0},{transform:'none',opacity:1}],{duration:320,easing:E});return}
 if(m.mark||m.close){/* nothing jumps: what is below is drawn where it now is, and the words come in */const b=st.node.querySelector('.cv-det');if(b)b.animate([{opacity:0,transform:'translateY(-6px)'},{opacity:1,transform:'none'}],{duration:180,easing:E});return}
 if(m.dir===0&&!m.unfold){st.node.animate([{opacity:0},{opacity:1}],{duration:260});return}
 if(m.unfold){/* the rows under an opened track move down to where they are now */
  const r=st.rows.find(x=>x.t.key===m.unfold);if(r){for(const e of st.node.querySelectorAll('.cv-sl'))e.animate([{opacity:0},{opacity:1}],{duration:300,delay:220,fill:'backwards'});st.node.querySelector(`.cv-tr[data-k="${CSS.escape(m.unfold)}"]`)?.animate([{opacity:.3,transform:'translateY(-6px)'},{opacity:1,transform:'none'}],{duration:420,easing:E})}}}

/* ---------- a period this computer keeps nothing of ---------- */
function notKept(Md,Wd,tiny){const P=Md.P,pw=W.periodWords(P,S.NOW),ago=Math.round((M(S.NOW)-P.end)/DAY);
 const out=[h('div',{cls:'tm-top cv-top'},h('h1',{cls:'tm-lede cv-lede',tabindex:-1},`Huddle on this computer does not know what ${pw.short} came to.`,' ',h('span',{},`It keeps what agents did for ${C.plural(Md.keep_days,'day')}, and that week ended ${C.plural(ago,'day')} ago.`)))];
 /* a ruler of the last 42 days: what is kept is inked, the week asked for is an open ring beyond the cut */
 const DW=Math.min(Wd,900),hh=120,s=D.svg(DW,hh),box=h('div',{cls:'cv-kr'},s);box.style.height=hh+'px';box.style.width=DW+'px';
 const t0=M(S.NOW)-41*DAY,X=t=>(t-t0)/(S.NOW-t0)*DW,y=64;
 s.append(sv('path',{d:`M0 ${y}H${DW}`,class:'cv-quiet'}));
 s.append(D.fibre(`M${X(Md.kept_from)} ${y}H${DW}`,D.col(C.me()),5));s.append(sv('path',{d:`M${X(Md.kept_from)} ${y-12}V${y+12}`,class:'cv-cutl'}));
 const a=X(P.from),b=X(P.end);s.append(sv('path',{d:`M${a} ${y}H${b}`,class:'cv-want'}));s.append(D.ring((a+b)/2,y,'var(--mid)',5));
 for(const t of[t0,M(S.NOW)-28*DAY,M(S.NOW)-14*DAY]){const l=h('span',{cls:'tm-t st'},`${new Date(t).getDate()} ${W.mon(t).slice(0,3)}`);D.at(l,X(t),8);box.append(l)}
 const td=h('span',{cls:'tm-t now en'},'Today');D.at(td,DW,8);box.append(td);
 const l1=h('span',{cls:'cv-krl'},pw.name);D.at(l1,a,y+16);box.append(l1);
 const l2=h('span',{cls:'cv-krl kk'},`Kept: ${C.plural(Md.keep_days,'day')}`);D.at(l2,null,y-30,{right:0});box.append(l2);
 out.push(h('div',{cls:'cv-d'},box),h('p',{cls:'say m cv-nk2'},'What agents did is kept only on each computer, never sent to another one, so no teammate\u2019s Huddle can fill this in either. ',D.lnk('Keep more days',()=>C.say('Opening This computer, Less often.'))));
 return out}

/* ---------- nobody worked ---------- */
function nobody(Md,Wd,narrow,tiny,go){const P=Md.P,pw=W.periodWords(P,S.NOW),sc=Md.scope,me=C.me();
 /* the work just before and just after, from the sessions of the scope */
 const all=src.sessions.filter(s=>sc.kind!=='person'||s.person===sc.person);
 const before=all.filter(s=>s.last<P.from).sort((a,b)=>b.last-a.last)[0],after=all.filter(s=>s.first>=P.to).sort((a,b)=>a.first-b.first)[0];
 const out=[h('div',{cls:'tm-top cv-top'},h('h1',{cls:'tm-lede cv-lede',tabindex:-1},`Nobody worked${sc.kind==='project'?` in ${sc.project}`:''} ${pw.short}.`,' ',h('span',{},'As far as this computer knows: it was on, and no session sent anything.')))];
 const DW=Wd,hh=tiny?150:120,s=D.svg(DW,hh),box=h('div',{cls:'cv-kr'},s);box.style.height=hh+'px';const y=58,m=tiny?60:Math.min(260,DW*.2);
 s.append(sv('path',{d:`M${m} ${y}H${DW-m}`,class:'cv-quiet'}));
 if(before){const col=D.col(before.person);s.append(D.fibre(`M0 ${y}H${m}`,col,6));const l=h('button',{cls:'cv-nb',on:()=>go({kind:'day',from:M(before.last),dir:-1})},h('b',{},`${W.dow(before.last)} ${C.hm(before.last)}`),h('span',{},`${before.label} ended, ${W.who(before.person)}`));D.at(l,0,y+16,{w:tiny?Wd/2-8:m+120});box.append(l)}
 if(after){const col=D.col(after.person);s.append(D.fibre(`M${DW-m} ${y}H${DW}`,col,6));const l=h('button',{cls:'cv-nb r',on:()=>go({kind:'day',from:M(after.first),dir:1})},h('b',{},`${W.dow(after.first)} ${C.hm(after.first)}`),h('span',{},`${after.label} began, ${W.who(after.person)}`));D.at(l,null,y+16,{right:0,w:tiny?Wd/2-8:m+120});box.append(l)}
 const lab=h('span',{cls:'tm-t'},`${W.dayFull(P.from)}`);D.at(lab,DW/2,y-30);box.append(lab);
 out.push(h('div',{cls:'cv-d'},box));return out}

/* ---------- on the project day: what earlier days came to ---------- */
function entry(Wd,narrow,tiny){const t0=M(S.NOW);const rows=[['day',t0-DAY,'Yesterday'],['week',t0-7*DAY,'Last week']];
 const sec=h('section',{cls:'cv-before','aria-label':'Before today'},h('h2',{},'Before today'));const ul=h('ul',{});sec.append(ul);
 const SW=tiny?Wd:narrow?Math.min(300,Wd*.42):380;
 for(const[kind,from,name]of rows){const P=W.period(kind,from,S.NOW),Md=W.make(src,{kind:'project',project:'payments-api',projects},P,{team});
  const s=D.svg(SW,40);const c=CV.clock(Md,0,SW,{tiny:true}),lanes=[];
  for(const t of Md.tracks)for(const l of t.lanes){const a=c.X(l.first),b=c.X(l.last);let k=0;while(lanes[k]!=null&&lanes[k]>a-3)k++;lanes[k]=b;
   for(const x of l.sits){const xa=c.X(x.from),xb=Math.max(xa+1.5,c.X(x.to));s.append(D.fibre(`M${xa} ${5+k*5}H${xb}`,D.col(l.person),x.guest?1.6:3.2))}}
  if(kind==='week')c.cell.slice(1).forEach(([a])=>s.append(sv('path',{d:`M${a-c.gap/2} 0V40`,class:'tm-gap'})));
  const pw=W.periodWords(P,S.NOW),L=Md.tracks.length?SC.lede(Md):null,top=[...Md.tracks].sort((a,b)=>b.ms-a.ms)[0];
  const said=!L?'Not kept on this computer.':`${W.cap(C.list(Md.people.map(p=>W.who(p.person))))}: ${W.span(Md.total)} in ${C.plural(Md.tracks.length,'piece')} of work, the most in ${top.label}.${Md.stitches.length?` ${W.cap(W.count(Md.stitches.length))} file${Md.stitches.length>1?'s':''} changed by two people close together.`:''}`;
  ul.append(h('li',{},h('button',{cls:'cv-bf',on:()=>C.say('Opening.'),'aria-label':`${pw.name}, ${pw.date}: ${said} Open it`},h('b',{},pw.name),h('small',{},pw.date),s,h('span',{},said))))}
 sec.append(h('p',{cls:'cv-older'},D.lnk('The week before',()=>C.say('Opening the week of 7 December.')),D.lnk('Any day or week',()=>C.say('Choosing a day.'))));
 /* the project day around it: the new session row above, the earlier sessions below, as the page has them */
 const ns=h('section',{cls:'nsec cv-mock'},h('div',{cls:'ns9'},h('h2',{cls:'nm9'},'New session'),h('p',{},'Start ',h('button',{cls:'pick'},'Claude Code'),' in ',h('button',{cls:'pick'},'~/code/payments'),'.'),h('small',{},'Live from the start, so that bob, carol, dana and eli can join.')),h('div',{cls:'ns9a'},D.btn('Start it',null,'k o')));
 const past=h('div',{id:'past',cls:'cv-mock'},h('h2',{},'Earlier'),h('ul',{},[['charge-states','Draw every state a charge can be in.','You, Sunday, 14:40 to 15:20','var(--p0)'],['webhook-docs','Write the webhook rules down in the docs.','carol, Thursday, 09:40 to 15:10','var(--p2)']].map(([a,b,c2,col])=>{const li=h('li',{cls:'was'},h('b',{},a),h('span',{},b),h('span',{},c2));li.style.setProperty('--who',col);return li})));
 return[ns,sec,past]}

/* Escape closes an opened mark and gives focus back to it */
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&ui.open){const k=ui.open;ui.open=null;render({close:true});const b=[...document.querySelectorAll('.cv-hit')].find(x=>x.getAttribute('aria-label')===ui.from9);b?.focus()}});
window.addEventListener('resize',()=>render({first:false,dir:0}));
document.fonts.ready.then(()=>render(q.get('still')?{dir:0}:null));
HUD.redraw=()=>render();
}
