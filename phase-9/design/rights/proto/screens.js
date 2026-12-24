'use strict';
/* The screens around the drawing (part of rights.js when moved over): Who may do what, giving, a person's panel,
   the report of the checks, a record someone sent, the keys for a relay server, and the project panel. Each reads
   the state `U` (what is open, chosen, waiting) and the data Huddle sent; the prototype's proto.js sets them. */
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,R=HUD.rights,{h,sv}=C,hm=C.hm,HOUR=3600000,MIN=60000;
const S={};HUD.rightsScreens=S;
const PW=()=>D.narrow()?Math.min(640,D.width()-32):352;
const cap=R.cap;

/* ---------- Who may do what ---------- */
/* the headline: who may act in your sessions now (black), what runs out soon, and whose sessions you may enter (grey) */
function lede(M){const me=M.me,live=M.grants.filter(g=>g.state==='live'),gave=live.filter(g=>g.grantor===me),got=live.filter(g=>g.grantee===me),now=M.now;
 const STR={'drive':3,'approve':2,'watch-full':1};
 if(!M.grants.some(g=>g.state==='live'||(g.ended_at||0)>=K.midnight(now)))return['No one may watch, approve in or drive your sessions.',' And you may not in anyone\u2019s.'];
 const by=new Map();for(const g of[...gave].sort((a,b)=>STR[b.right]-STR[a.right]||(!!a.label)-(!!b.label)||b.expires_at-a.expires_at))if(!by.has(g.grantee))by.set(g.grantee,g);
 const first=[...by.values()];let black;
 if(!first.length){const last=M.grants.filter(g=>g.grantor===me).sort((a,b)=>(b.ended_at||0)-(a.ended_at||0))[0];black=`No one may act in your sessions now.`+(last?` The last right ${last.state==='expired'?'ran out':'was taken back'} at ${hm(last.ended_at)}.`:'')}
 else{const a=first[0];black=`${a.grantee} may ${R.may(a,me)} until ${hm(a.expires_at)}.`;
  const soon=gave.filter(g=>g!==a&&g.expires_at-now<30*MIN).sort((x,y)=>x.expires_at-y.expires_at)[0];
  if(soon)black+=` ${soon.grantee}\u2019s right to ${R.may(soon,me).replace(/ in full$/,'')} runs out at ${hm(soon.expires_at)}.`;
  else if(first.length>1)black+=` ${C.list(first.slice(1).map(g=>g.grantee))} ${first.length>2?'have':'has'} rights in yours too.`}
 const gn=[...new Set(got.map(g=>g.grantor))];
 const grey=gn.length?` ${C.list(gn)} ${gn.length===1?'lets':'let'} you into ${gn.length===1?'theirs':'theirs'}.`:'';
 return[black,grey]}
S.access=U=>{const A=U.access,M=R.model(A,U.people,{add:U.give&&U.give.state!=='done'&&giveable(U).ok?U.give.to:null}),narrow=D.narrow(),panel=!!U.panel,W=D.width()-(narrow?32:56),Wd=panel&&!narrow?W-410:W;
 const sec=h('section',{id:'rights'}),L=lede(M);
 const top=h('div',{cls:'tm-top rg-top'+(panel&&!narrow?' tm-col':'')});sec.append(top);
 top.append(h('h1',{cls:'tm-lede',tabindex:-1},L[0],h('span',{},L[1])));
 if(!panel)top.append(U.give?giveBlock(U,M):acts(U,M));
 const G=R.access(M,{width:Wd,narrow,panel,give:U.give&&U.give.state!=='done'&&U.give.errWhy!=='many'&&giveable(U).ok?U.give:null,cutNow:U.cutNow,sel:U.sel,focus:U.panel||U.give?.to,
  onName:n=>U.go?.('person',n),onTake:g=>U.go?.('take',g.id),onSel:g=>U.go?.('sel',g&&g.id||g)});
 if((U.give&&U.give.state!=='done')||panel)G.stage.classList.add('dim');
 if(!narrow&&!panel){const ax=h('div',{cls:'tm-acts'},D.lnk('The team',()=>{}),D.lnk('This computer',()=>{}));D.at(ax,G.nameX,0);G.stage.querySelector('.tm-axis').append(ax)}
 sec.append(G.stage);
 const any=M.rows.some(r=>r.items.length);
 if(narrow&&any&&!panel&&!(U.give&&U.give.state!=='done'))sec.append(R.list(M,{sel:U.sel,onSel:id=>U.go?.('sel',id),onTake:g=>U.go?.('take',g.id),onName:n=>U.go?.('person',n)}));
 if(M.quiet.length&&M.rows.length)sec.append(h('p',{cls:'rg-key'},`${C.list(M.quiet)}: nothing given either way today.`));
 if(any&&!panel)sec.append(h('p',{cls:'rg-key'},`Above a strand, in that person\u2019s colour: what they may do in your sessions. Below it, in yours: what you may do in theirs. Fine is watching in full, middle approving commands, thick driving. Each live right runs past now to the ring where it ends; ${A.max_hours} hours is the longest this computer lets one last.`));
 R.hover(G.stage,{sel:U.sel,onSel:id=>U.go?.('sel',id)});
 if(U.cutNow)requestAnimationFrame(()=>R.cutMotion(G.stage,U.cutNow));
 if(U.inkNow)requestAnimationFrame(()=>R.inkMotion(G.stage,U.inkNow));
 if(U.slideFrom!=null)requestAnimationFrame(()=>R.slideMotion(G.stage,U.slideFrom));
 const side=panel?person(U,M):null;
 return D.narrow()&&side?[side,sec]:[sec,side]};
/* may this person be given a right from here? the daemon's own refusals, before the window is asked */
function giveable(U){const g=U.give;if(!g||!g.to)return{ok:false};const a=U.access.people.find(p=>p.person===g.to),mine=['payments-api','storefront'];
 if(!a)return{ok:false,why:'person',words:`No one called ${g.to} is in acme.`};
 if(!a.can_give&&a.why_not)return{ok:false,why:a.why_not.kind,words:a.why_not.words};
 if(!a.projects.some(p=>mine.includes(p)))return{ok:false,why:'project',words:`You and ${g.to} are in no project together. A right is over sessions in a project you share.`};
 return{ok:true}}
function acts(U,M){const gave=M.grants.filter(g=>g.state==='live'&&g.grantor===M.me);const box=h('div',{cls:'tm-waits rg-acts'});
 if(U.sureAll){box.append(D.sure(`Take back all ${C.plural(gave.length,'right')} you gave?`,`${C.list([...new Set(gave.map(g=>g.grantee))])} lose them at once. What others gave you stays.`,'Take them all back',()=>U.go?.('takeall'),'Keep them',()=>U.go?.('keepall')));return box}
 if(U.said){box.append(h('p',{cls:'say did9 rg-said',role:'status'},U.said.split(/(?<=\.)\s+/)[0]),U.said.split(/(?<=\.)\s+/).slice(1).join(' ')?D.say(U.said.split(/(?<=\.)\s+/).slice(1).join(' '),'m'):null)}
 box.append(D.row(D.btn('Give a right',()=>U.go?.('give'),'k o'),gave.length>1?D.lnk(`Take back all ${gave.length}`,()=>U.go?.('sureall')):null));
 if(!U.said)box.append(D.say(M.rows.length?'Huddle asks in its window before anyone gets one. Taking one back works at once.':`To watch in full, approve commands or drive, in one session or a whole project, for up to ${M.max} hours. Huddle asks in its window first; taking one back works at once.`,'m'));
 return box}

/* ---------- giving: one sentence, each choice in it a pick ---------- */
const VERBS=[['watch-full','watch'],['approve','approve commands in'],['drive','drive']];
function giveBlock(U,M){const g=U.give,A=U.access,box=h('div',{cls:'tm-waits rg-give',role:'group','aria-label':'Give a right'}),me=M.me;
 const a=A.people.find(p=>p.person===g.to),shared=a?a.projects.filter(p=>['payments-api','storefront'].includes(p)):[];
 const sess=A.sessions.filter(s=>s.live&&s.projects.some(p=>shared.includes(p)));
 const placeOpts=[...sess.map(s=>[s.label,s.label]),...shared.map(p=>['*'+p,'all of '+p])];
 const whereW=g.label||'all of '+g.project;
 const people=U.people.filter(p=>!p.me).map(p=>[p.name,p.name]);
 const lens=[[.5,'30 minutes'],[1,'an hour'],[2,'2 hours'],[4,'4 hours'],[A.max_hours,`${A.max_hours} hours, the longest`]];
 const lenW=(lens.find(l=>l[0]===g.hours)||[0,C.plural(g.hours,'hour')])[1].replace(', the longest','');
 const VT=Object.fromEntries(VERBS);
 const fixed=g.state==='code'||g.state==='done';
 const P=(v,opts,on,lab)=>fixed?h('b',{},v):D.pick(v,opts,on,lab);
 const until=hm(Date.now()+g.hours*HOUR);
 box.append(h('p',{cls:'sent2 rg-sent'},'Let ',P(g.to,people,v=>U.go?.('give-to',v),'Who'),' ',P(VT[g.right],VERBS,v=>U.go?.('give-right',v),'May do what'),' ',P(whereW,placeOpts,v=>U.go?.('give-where',v),'Where'),g.right==='watch-full'?' in full':'',' for ',P(lenW,lens,v=>U.go?.('give-hours',v),'For how long'),`, until ${until}.`));
 const ok=giveable(U);
 if(g.state==='done'){box.append(D.done(U.gaveSaid||`Given. ${g.to} may ${R.may({...g,grantor:me},me)} until ${until}.`),D.say('It shows on the clock, and runs out by itself. Taking it back works at once.','m'),D.row(D.lnk('Give another',()=>U.go?.('give')),D.lnk('Done',()=>U.go?.('close'))));return box}
 if(g.state==='code'){box.append(D.wcode(U.code||'K7QM',`It says what ${g.to} may do, where, and until when.`,()=>U.go?.('give-cancel')));return box}
 if(!ok.ok){box.append(D.bad(ok.words));
  box.append(D.row(ok.why==='words'?D.btn(`Compare words with ${g.to}`,()=>{},'k o'):ok.why==='project'?D.lnk(`Add ${g.to} to payments-api`,()=>{}):null,D.lnk('Not now',()=>U.go?.('close'))));return box}
 if(g.err)box.append(D.bad(g.err));
 const P2=U.people.find(p=>p.name===g.to);
 const limit=!A.windows.ok;
 const again=g.errWhy==='closed',stuck=g.errWhy==='many';
 box.append(D.row(limit?D.btn(`Opens again at ${hm(A.windows.free_at)}`,null,'k idle',{disabled:true}):stuck?null:D.win(D.btn(again?'Try again':'Give it',()=>U.go?.('give-ask'))),stuck?D.lnk('Take some back',()=>U.go?.('close')):null,D.lnk('Not now',()=>U.go?.('close'))));
 if(!g.err)box.append(D.say(P2&&!P2.online?`${g.to} is away since ${hm(P2.last_seen)}. It reaches ${P2.computers.map(c=>c.name).join(' and ')} when ${g.to} is back, and runs out at ${until} all the same.`:g.label?`Only ${g.label}, on this computer. Huddle asks in its window first.`:`Every session of yours in ${g.project}, now and later, on this computer. Huddle asks in its window first.`,'m'));
 return box}

/* ---------- a person ---------- */
function person(U,M){const w=U.panel,P=U.people.find(p=>p.name===w),me=M.me,A=U.access,a=A.people.find(p=>p.person===w)||{},S9=[];
 S9.push(h('button',{cls:'shut',on:()=>U.go?.('close')},'Close'),h('h2',{tabindex:-1},w),h('p',{cls:'as'},`In acme since ${D.day(P.joined)}. ${P.let_in_by==='alice'?'You':P.let_in_by} let ${w} in.`));
 const items=A.grants.filter(g=>(g.grantor===me&&g.grantee===w)||(g.grantee===me&&g.grantor===w)).map(g=>({g,side:g.grantor===me?'they':'you'}));
 if(U.panelGive)items.push({g:{id:'~give',grantor:me,grantee:w,right:U.panelGive.right,project:U.panelGive.project,label:U.panelGive.label,issued_at:Date.now(),expires_at:Date.now()+U.panelGive.hours*HOUR,state:'give'},side:'they'});
 const live=items.filter(t=>t.side==='they'&&t.g.state==='live');
 S9.push(h('h3',{cls:'rg-h3'},'Rights today',live.length>1&&!U.panelGive?D.lnk(`Take back all ${live.length}`,()=>U.go?.('ptakeall')):null));
 const st=R.strip(items,{me,who:w,now:Date.now(),width:PW(),onTake:g=>U.go?.('ptake',g.id)});
 S9.push(st||D.say(`None either way today.`,'m'));
 if(U.panelSaid)S9.push(D.done(U.panelSaid));
 if(U.panelGive){const g=U.panelGive;S9.push(h('p',{cls:'sent2 rg-sent s'},'Let ',w,' ',D.pick('watch',VERBS,()=>{},'May do what'),' ',D.pick(g.label||'all of '+g.project,[[g.label,g.label]],()=>{},'Where'),' in full for ',D.pick('an hour',[[1,'an hour']],()=>{},'For how long'),`, until ${hm(Date.now()+g.hours*HOUR)}.`),D.row(D.win(D.btn('Give it',()=>{})),D.lnk('Not now',()=>{})))}
 else if(a.can_give)S9.push(D.row(D.lnk(`Give ${w} a right`,()=>U.go?.('pgive'))));
 else if(a.why_not)S9.push(D.say(a.why_not.words,'m'));
 /* messages */
 const pol=U.polPending||a.inbound||A.inbound_default,P2={accept:'delivered to your agents',hold:'held for you',refuse:'refused'};
 S9.push(h('h3',{},`Messages from ${w}\u2019s agents`));
 S9.push(R.msgs((HUD.sample.msgs[w]||[]),{who:w,me,now:Date.now(),width:PW(),policy:pol}));
 const cd=U.polCode;
 S9.push(h('p',{cls:'rg-pol'},'From now on they are ',cd?h('b',{},P2.accept):D.pick(P2[pol],[['accept',P2.accept],['hold',P2.hold],['refuse',P2.refuse]],v=>U.go?.('pol',v),`Messages from ${w}\u2019s agents`),a.inbound_own||U.polSaid||cd?'.':', as for everyone.'));
 const msgs=HUD.sample.msgs[w]||[],held=msgs.filter(m=>m.stage==='held').length;
 if(!U.polSaid&&!cd)S9.push(D.say(msgs.length?`${C.plural(msgs.length,'message')} today${held?`; ${held} waits for you in black`:''}. ${pol==='hold'?'A held one waits until you pass it on or refuse it.':pol==='refuse'?`A refused one never reaches your agents, and ${w}\u2019s agent is told.`:'A delivered one reaches your agents without asking you.'}`:'None today.','m'));
 if(cd)S9.push(D.wcode(cd,`Delivered means ${w}\u2019s agents reach yours without asking you first.`,()=>U.go?.('polcancel')));
 if(U.polSaid)S9.push(D.done(U.polSaid));
 /* computers, and reaching them now */
 S9.push(h('h3',{cls:'rg-h3'},'Computers',U.reach?null:D.lnk('Try to reach them now',()=>U.go?.('reach'))));
 if(U.reach){const res=U.reach==='trying'?null:HUD.sample.reach[w];S9.push(R.reach(P.computers,res,{width:PW(),who:w,me}));
  S9.push(U.reach==='trying'?D.say('Huddle dials each one from here and waits up to 10 seconds.','m'):D.row(D.lnk('Try again',()=>U.go?.('reach'))))}
 else S9.push(h('ul',{cls:'pc9'},P.computers.map(m=>{const s=D.svg(30,12);s.append(D.fibre(m.online?'M2 6H28':'M2 6H18',D.col(w),5));if(!m.online)s.append(D.ring(24,6,D.col(w),3.6));
  return h('li',{},s,h('div',{},h('b',{},m.name),h('span',{cls:m.compared===false?'w':''},m.online?`Here${m.via==='relay'?', through the relay':', directly'}.${m.compared?' Words compared.':' Came after you compared words. '}`:`Away since ${hm(m.last_seen)}. Words compared.`,m.compared===false?D.lnk('Compare again',()=>{}):null)))})));
 S9.push(h('div',{cls:'mt3'},D.lnk(`Take ${w} out of acme`,()=>{})));
 const aside=h('aside',{id:'side9','aria-label':w},...S9);return aside}

/* ---------- This computer: the report of Huddle's checks, as it will be saved ---------- */
S.report=U=>{const RP=HUD.sample.report,sec=h('section',{id:'comp',cls:'rg-sec'}),saved=U.saved,narrow=D.narrow();
 const lines=RP.text.split('\n'),probs=lines.filter(l=>/^\s+PROBLEM/.test(l)).length,unk=lines.filter(l=>/^\s+unknown/.test(l)).length;
 sec.append(h('h1',{cls:'lede c rg-v'},saved?'Saved.':'Read it before you send it.',h('span',{},` It names acme, its people and computers, and the address teammates reach this one at. ${cap(C.list(RP.removed.map(r=>r.what)))} ${RP.removed.length>1?'are':'is'} taken out.`)));
 const grid=h('div',{cls:'rg-rep'});sec.append(grid);
 /* the file, every line as it will be saved; the gutter marks each check: a dot ok, black a problem, a ring unknown */
 const doc=h('div',{cls:'rg-doc','data-file':'report','aria-label':'The report, as it will be saved'});grid.append(doc);
 const pre=h('div',{cls:'rg-lines'});doc.append(pre);const marks=[];
 for(const l of lines){const m=l.match(/^  (ok|PROBLEM|unknown|-)\s+(.*)$/),fix=/^\s+->/.test(l),sect=/^[A-Z][a-z]/.test(l)&&!/^huddle/.test(l);
  const p=h('p',{cls:(m?'ck '+m[1].toLowerCase():fix?'fx':sect?'sc':l?'tx':'bl')},m?[h('span',{cls:'st'},m[1]),' ',m[2]]:l||'\u00a0');pre.append(p);if(m)marks.push([p,m[1]])}
 requestAnimationFrame(()=>{const b=doc.getBoundingClientRect(),svg=sv('svg',{width:14,height:b.height,'aria-hidden':'true',class:'s9 rg-gut'});doc.prepend(svg);
  for(const[p,st]of marks){const r=p.getBoundingClientRect(),y=r.top-b.top+r.height/2;
   if(st==='ok')svg.append(sv('circle',{cx:6,cy:y,r:3.2,style:`fill:${D.col('alice')}`}));else if(st==='PROBLEM')svg.append(sv('rect',{x:3.5,y:y-9,width:5,height:18,rx:2.5,class:'tm-blk'}));else if(st==='unknown')svg.append(sv('circle',{cx:6,cy:y,r:3.8,class:'tm-ring',style:'stroke:var(--mid)'}));else svg.append(sv('circle',{cx:6,cy:y,r:1.8,style:'fill:var(--dot)'}))}});
 const side=h('div',{cls:'rg-rside'});grid.append(side);
 side.append(h('p',{cls:'sent2'},`${C.plural(probs,'problem')} and ${unk} that could not be checked. `,h('span',{cls:'m'},'The black mark is the problem; the ring, the computer that did not answer.')));
 side.append(h('p',{cls:'say m'},`Taken out before you see it: ${C.list(RP.removed.map(r=>`${r.what} (${r.count===1?'once':r.count+' times'})`))}. Your home folder is written as ~.`));
 if(saved)side.append(D.done(`Saved as ${RP.file} in your Downloads folder.`),D.row(D.lnk('Back to This computer',()=>{})));
 else side.append(D.row(D.btn('Save the report',()=>U.go?.('save'),'k o'),D.lnk('Not now',()=>{})));
 if(narrow){grid.prepend(side)}
 return sec};

/* ---------- This computer: an approval record someone sent ---------- */
S.check=U=>{const sec=h('section',{id:'comp',cls:'rg-sec'}),K2=HUD.sample.check,st=U.check,r=K2.report;
 if(!st||st==='choose'||st==='over'){const inp=h('input',{type:'file',id:'rgf',cls:'file9',accept:'.huddle,.json','aria-label':'Choose the file'});
  sec.append(h('h1',{cls:'lede c rg-v'},'Check a record someone sent you.',h('span',{},' Huddle checks every signature, and that no row is missing, changed or used twice. Nothing leaves this computer.')));
  sec.append(h('div',{cls:'rg-drop'+(st==='over'?' over':'')},h('p',{cls:'big'},st==='over'?'Let go to check it.':['Drop the file here, or ',h('label',{for:'rgf'},'choose it'),'.']),inp,empty(st)));
  sec.append(h('p',{cls:'say m'},'Its sender saves it from their record with \u201cSave a copy\u201d.'));return sec}
 if(st==='checking'){sec.append(h('h1',{cls:'lede c rg-v'},`Checking ${K2.file}\u2026`,h('span',{},` ${r.rows} rows.`)),h('div',{cls:'rg-drop'},empty('checking')));return sec}
 if(st==='unreadable'){sec.append(h('h1',{cls:'lede c rg-v'},'That is not an approval record.',h('span',{},' holiday.png is a picture. Ask for the file their Huddle saved.')),D.row(D.lnk('Choose another file',()=>{})));return sec}
 const bad=st==='bad',other=st==='other',from=D.day(K2.from),to=D.day(K2.to);
 sec.append(h('h1',{cls:'lede c rg-v'},bad?['carol\u2019s record does not hold.',h('span',{},` Row ${K2.bad.seq}, dated ${D.day(K2.bad.at)} at ${hm(K2.bad.at)}, was changed after it was signed. The other ${r.rows-1} rows hold.`)]:
  other?['Its signatures hold, but not in acme.',h('span',{},' The record belongs to another team, so it says nothing about anyone here.')]:
  ['carol\u2019s record holds.',h('span',{},` ${r.counts.requests} requests on ${K2.machine_name}, ${from} to ${to}.`)]));
 /* the record as a thread: a bead a day, as tall as that day's requests; the changed row a black mark on its day */
 const draw=h('div',{cls:'rg-vt'});sec.append(draw);
 requestAnimationFrame(()=>{const Wd=Math.min(1100,draw.getBoundingClientRect().width),n=K2.days.length,x=i=>(i+.5)/n*(Wd-20)+10,y=58,Hh=128,svg=sv('svg',{width:Wd,height:Hh,'aria-hidden':'true',class:'s9'});draw.prepend(svg);draw.style.height=Hh+'px';
  const col=other?'var(--dot)':D.col('carol'),bi=bad?K2.bad.day:null;
  svg.append(sv('path',{d:`M${x(0)} ${y}H${x(n-1)}`,class:'tm-hair',style:`stroke:${col};stroke-width:1.5`}));
  K2.days.forEach((k,i)=>{if(!k)return;const w=3+k*2.6;svg.append(sv('rect',{x:x(i)-3.5,y:y-w/2,width:7,height:w,rx:Math.min(3.5,w/2),style:`fill:${col}`}))});
  draw.append(D.at(h('span',{cls:'rg-vl'},from),x(0)-3,y-44),D.at(h('span',{cls:'rg-vl en'},to),x(n-1)+3,y-44));
  if(bi!=null){const bx=x(bi);svg.append(sv('rect',{x:bx-3.5,y:y-20,width:7,height:40,rx:3.5,class:'tm-blk'}));draw.append(D.at(h('span',{cls:'rg-vl b'+(bx>Wd*.6?' en':'')},`row ${K2.bad.seq}, ${D.day(K2.bad.at)}`),bx+(bx>Wd*.6?-10:10),y+22))}
  else if(!other)draw.append(D.at(h('span',{cls:'rg-vl'},`${r.counts.allowed} allowed, ${r.counts.refused} refused, ${r.counts.timed_out} with no answer in time`),x(0)-3,y+30));
  else draw.append(D.at(h('span',{cls:'rg-vl'},`${r.rows} rows, signed in a team that is not acme`),x(0)-3,y+30))});
 const facts=bad?`Each row is signed by the computer that wrote it and holds the one before it, so a changed row shows, and the rest are still checked. What row ${K2.bad.seq} says now cannot be trusted; ask carol for the record again.`:
  other?'Every row is signed and none is missing, but by computers acme does not know. Ask the sender which team it is from.':
  `Every row is signed by the computer that wrote it; none is missing or used twice. ${r.counts.guest_turns} turns were by a guest, and the driver changed ${r.counts.driver_changes===2?'twice':C.plural(r.counts.driver_changes,'time')}. ${K2.machine_name} is the computer you compared words with.`;
 sec.append(h('p',{cls:'sent2 rg-facts'},facts),h('p',{cls:'say m'},`From ${K2.file}, saved on ${K2.machine_name} on ${D.day(K2.exported_at)} at ${hm(K2.exported_at)}. Checked here at 14:21.`),D.row(D.lnk('Check another file',()=>{})));
 return sec};
/* the record before there is one: a grey hair from an open ring to an open ring, where its days will be */
function empty(st){const box=h('div',{cls:'rg-vt rg-empty'+(st==='over'?' over':'')});
 requestAnimationFrame(()=>{const Wd=Math.min(1100,box.getBoundingClientRect().width),y=30,svg=sv('svg',{width:Wd,height:60,'aria-hidden':'true',class:'s9'});box.prepend(svg);box.style.height='60px';
  const col=st==='over'?'var(--ink)':'var(--bar)';svg.append(sv('path',{d:`M15 ${y}H${Wd-15}`,class:'tm-hair',style:`stroke:${col};stroke-width:${st==='over'?2:1.25}`}),sv('circle',{cx:10,cy:y,r:4.2,class:'tm-ring',style:`stroke:${st==='over'?'var(--ink)':'var(--mid)'}`}),sv('circle',{cx:Wd-10,cy:y,r:4.2,class:'tm-ring',style:`stroke:${st==='over'?'var(--ink)':'var(--mid)'}`}));
  if(st==='checking'){const k=HUD.sample.check.days,n=k.length,x=i=>(i+.5)/n*(Wd-20)+10,col=D.col('carol');k.forEach((v,i)=>{if(!v||i>n*.62)return;const w=3+v*2.6;svg.append(sv('rect',{x:x(i)-3.5,y:y-w/2,width:7,height:w,rx:Math.min(3.5,w/2),style:`fill:${col}`}))})}});
 return box}

/* ---------- Less often: a relay server of acme's own, and the keys it needs ---------- */
S.keys=U=>{const sec=h('section',{id:'comp',cls:'rg-sec'}),KY=HUD.sample.keys,narrow=D.narrow();
 sec.append(h('h1',{cls:'lede c rg-v'},'A relay server of acme\u2019s own is started with acme\u2019s key.',h('span',{},' It then lets acme\u2019s computers through, and no one else\u2019s.')));
 const cmd=h('div',{cls:'copy rg-cmd'},h('code',{cls:'mono'},KY.serve),D.btn(U.copied==='serve'?'Copied':'Copy',()=>U.go?.('copy','serve'),'k o s'));
 sec.append(h('p',{cls:'say m m9t'},'On the server, with Huddle installed there, run:'),cmd);
 /* who goes through it now: from this computer, straight to those found directly, through the relay to the rest */
 const Wd=Math.min(1100,D.width()-(narrow?32:56)),box=h('div',{cls:'rg-net'}),n=HUD.sample.net.length,pitch=narrow?50:40,H=n*pitch+(narrow?64:54);box.style.height=H+'px';sec.append(box);
 const svg=sv('svg',{width:Wd,height:H,'aria-hidden':'true',class:'s9'});box.append(svg);
 const ax=narrow?6:150,ay=H/2,rx=narrow?Wd*.42:Wd*.36,ry=H-34,ex=narrow?Wd-150:Wd*.62;
 svg.append(sv('circle',{cx:ax,cy:ay,r:4.2,style:`fill:${D.col('alice')}`}));
 HUD.sample.net.forEach(([m,p,how],i)=>{const y=14+i*pitch,col=D.col(p);
  if(how==='directly')svg.append(sv('path',{d:D.curve(ax,ay,ex,y),style:`fill:none;stroke:${col};stroke-width:2`}));
  else if(how==='offline')svg.append(sv('path',{d:D.curve(ax,ay,ex-10,y),style:'fill:none;stroke:var(--life);stroke-width:1.5'}),sv('circle',{cx:ex,cy:y,r:4.2,class:'tm-ring',style:`stroke:${col}`}));
  else svg.append(sv('path',{d:`${D.curve(ax,ay,rx,ry,.55)}${D.curve(rx,ry,ex,y,.55).replace(/^M[^C]+/,'')}`,style:`fill:none;stroke:${col};stroke-width:2`}));
  box.append(D.at(h('span',{cls:'rg-nl'+(narrow?' two':'')},h('b',{},m),narrow?h('br'):' ',h('span',{},how)),ex+12,y-10))});
 svg.append(sv('circle',{cx:rx,cy:ry,r:6,class:'tm-ring',style:'stroke:var(--ink)'}));
 box.append(D.at(h('span',{cls:'rg-nl'},h('b',{},'relay.acme.dev')),rx-50,ry+12));
 if(!narrow)box.append(D.at(h('span',{cls:'rg-nl'},h('b',{},'alice-laptop')),0,ay-10));
 sec.append(h('div',{cls:'rg-keys'},
  h('div',{},h('p',{cls:'say'},h('b',{},'acme\u2019s key')),h('code',{cls:'mono'},KY.team_key),D.lnk(U.copied==='team'?'Copied':'Copy it',()=>U.go?.('copy','team'))),
  h('div',{},h('p',{cls:'say'},h('b',{},'This computer\u2019s key'),h('span',{cls:'m'},', which a relay asks for when it lets one computer through by itself.')),h('code',{cls:'mono'},KY.machine_key),D.lnk(U.copied==='machine'?'Copied':'Copy it',()=>U.go?.('copy','machine')))));
 sec.append(h('p',{cls:'say m'},'Neither key is a secret: a key says who a computer or a team is, and lets no one in alone.'));
 return sec};

/* ---------- the project panel ---------- */
/* People are strands that bend into the project's bundle; repositories come into it from below, through the rules
   before an agent acts, drawn as a bar across them. A computer that waits to be let in stays outside, at the top. */
S.project=U=>{const P=HUD.sample.project,me='alice',narrow=D.narrow(),W=D.width()-(narrow?32:56),Wd=narrow?W:W-410;
 const sec=h('section',{id:'projday'});sec.append(day(Wd,U));
 const S9=[];const ended=U.proj==='ended';
 S9.push(h('button',{cls:'shut',on:()=>{}},'Close'),h('h2',{tabindex:-1},'payments-api'),h('p',{cls:'as'},ended?'You ended it at 14:22.':'Yours. bob may change it too.'));
 S9.push(projDraw(P,U,narrow?Math.min(520,PW()):352));
 const pk=U.projPick;
 if(pk&&!ended){const adm=P.admins.includes(pk)||(U.proj==='admin-done'&&pk==='carol');
  S9.push(h('div',{cls:'rg-pick'},h('p',{},adm?`${pk} may change payments-api: its people, repositories and rules.`:`${pk} sees the sessions of payments-api and works in them.`),
   U.proj==='admin-code'?D.wcode('W3LC',`carol could then add people, take out repositories and loosen the rules.`,()=>{}):U.proj==='admin-done'?D.done('carol may change payments-api now.'):
   D.row(adm?D.lnk('Take that back',()=>{}):D.win(D.btn(`Let ${pk} change it`,()=>U.go?.('admin'),'k o')),D.lnk(`Take ${pk} out of payments-api`,()=>{}))))}
 if(U.proj==='repo-sure'||U.proj==='repo-code'){const lo=HUD.sample.loosens.repo;S9.push(h('div',{cls:'sure'},h('p',{},h('b',{},'Take acme/payments-docs out?'),' ',lo[0].replace(/^Take [^.]+\.\s*/,''),' ',lo[1]),
  U.proj==='repo-code'?D.wcode('P4ZD','The window names the rules that go.',()=>{}):D.row(D.win(D.btn('Take it out',()=>U.go?.('repo-ask'))),D.btn('Keep it',()=>{},'k o'))))}
 if(U.proj==='repo-done')S9.push(D.done('acme/payments-docs is out. Its sessions run their tool calls without asking anyone.'));
 if(!ended&&!U.proj?.startsWith('end')&&!U.proj?.startsWith('repo'))S9.push(D.row(D.lnk('Add someone',()=>{}),D.lnk('Add a repository',()=>{})));
 S9.push(h('h3',{},'Before an agent acts'),ended?D.say('Nothing waits any more: changes and commands run without asking anyone.','m'):h('p',{cls:'sent2 s'},'In payments-api, ',h('button',{cls:'pick'},'changes and commands'),' wait for ',h('button',{cls:'pick'},'dana or bob'),' to say yes. A call waits up to ',h('button',{cls:'pick'},'5 minutes'),', then it is refused.'));
 if(U.proj==='end-sure'||U.proj==='end-code'){const lo=HUD.sample.loosens.end;S9.push(h('div',{cls:'sure'},h('p',{},h('b',{},'End payments-api?'),' bob, carol, dana and eli stop seeing its sessions, and you theirs. ',lo[0].replace(/^End project [^.]+\.\s*/,''),' ',lo[1]),
  U.proj==='end-code'?D.wcode('N8TE','The window names the rules that go.',()=>{}):D.row(D.win(D.btn('End it',()=>U.go?.('end-ask'))),D.btn('Keep it',()=>{},'k o'))))}
 else if(ended)S9.push(D.say('What happened in it stays in each person\u2019s history and record. To share again, make a new project.','m'));
 else S9.push(h('div',{cls:'mt3'},D.lnk('End payments-api',()=>U.go?.('end'))));
 const aside=h('aside',{id:'side9','aria-label':'payments-api'},...S9);requestAnimationFrame(()=>aside.querySelector('.sure')?.scrollIntoView({block:'nearest'}));return narrow?[aside]:[sec,aside]};
function projDraw(P,U,Wd){const box=h('div',{cls:'rg-pd'+(U.proj==='ended'?' rg-ended':'')}),ended=U.proj==='ended',repoOut=U.proj==='repo-done';
 const wait=P.waiting.map(w=>({n:w.machine,who:w.person,wait:true}));
 const people=P.people.map(n=>({n,adm:P.admins.includes(n)||(U.proj==='admin-done'&&n==='carol')}));
 const x0=118,xb=Wd-70,xe=Wd-4,pitch=40,top=wait.length?56:14;
 const by=top+(people.length-1)*pitch/2+6;
 const repos=P.repos.map((r,i)=>({r,y:top+people.length*pitch+30+i*40,out:repoOut&&r==='acme/payments-docs'}));
 const H=repos.at(-1).y+44;box.style.height=H+'px';box.style.width=Wd+'px';
 const svg=sv('svg',{width:Wd,height:H,'aria-hidden':'true',class:'s9'});box.append(svg);
 /* waiting outside, above the bundle: nothing crosses it */
 wait.forEach((p,i)=>{const y=14+i*pitch;svg.append(sv('path',{d:`M${x0} ${y}H${x0+90}`,class:'rg-gh'}),sv('circle',{cx:x0+95,cy:y,r:4.2,class:'tm-ring',style:`stroke:${D.col(p.who)}`}));
  box.append(D.at(h('span',{cls:'rg-pw'},'waits to be let in'),x0+108,y-10));
  const b=h('button',{cls:'rg-pn out','aria-pressed':String(U.projPick===p.n),on:()=>U.go?.('pick',p.n)},p.n);box.append(D.at(b,null,y));b.style.right=(Wd-x0+14)+'px'});
 people.forEach((p,i)=>{const y=top+i*pitch,col=D.col(p.n),k=i-(people.length-1)/2,ty=by+k*4.2;
  svg.append(sv('path',{d:`M${x0} ${y}C${x0+90} ${y} ${xb-80} ${ty} ${xb} ${ty}H${ended?xb+30:xe}`,style:`fill:none;stroke:${ended?'var(--dot)':col};stroke-width:${ended?1.6:3}`}));
  const b=h('button',{cls:'rg-pn','aria-pressed':String(U.projPick===p.n),on:()=>U.go?.('pick',p.n)},p.n==='alice'?'You':p.n);
  if(p.adm&&!ended)b.append(h('span',{},'changes it'));
  box.append(D.at(b,null,y));b.style.right=(Wd-x0+14)+'px'});
 const gx=xb-60;
 repos.forEach(({r,y,out},i)=>{const ty=by+((people.length-1)/2+1.2+i)*4.2;
  if(out)svg.append(sv('path',{d:`M${x0} ${y}H${gx+30}`,class:'tm-hair',style:'stroke:var(--dot);stroke-width:1.6'}),sv('line',{x1:gx+34,x2:gx+34,y1:y-7,y2:y+7,class:'tm-cut'}));
  else svg.append(sv('path',{d:`M${x0} ${y}H${gx}C${gx+34} ${y} ${xb-26} ${ty} ${xb} ${ty}H${ended?xb+30:xe}`,style:`fill:none;stroke:${ended?'var(--dot)':'var(--mid)'};stroke-width:1.6`}));
  const lb=D.at(h('span',{cls:'rg-pr'+(out||ended?' out':'')},r),null,y);lb.style.right=(Wd-x0+14)+'px';box.append(lb)});
 if(!ended){const live=repos.filter(q=>!q.out),y1=live[0].y-12,y2=live.at(-1).y+12;svg.append(sv('rect',{x:gx-2,y:y1,width:4,height:y2-y1,rx:2,style:'fill:var(--ink)'}));
  box.append(D.at(h('span',{cls:'rg-gl'},'rules'),gx-8,y2+4))}
 else svg.append(sv('line',{x1:xb+32,x2:xb+32,y1:by-24,y2:by+24,class:'tm-cut'}));
 return box}
/* the project's day behind the panel, dimmed: its sessions as strands on today's clock (prototype only) */
function day(Wd,U){const box=h('div',{cls:'rg-day'}),now=Date.now(),T0=K.midnight(now)+9*HOUR,X=ms=>(ms-T0)/(now-T0)*(Wd-30),H=560;box.style.height=H+'px';
 const svg=sv('svg',{width:Wd,height:H,'aria-hidden':'true',class:'s9'});box.append(svg);
 const ss=[['rate-limits','Limit each customer to ten calls a second.','alice',11,12.5,110],['error-pages','Say what went wrong, in plain words.','alice',10.5,14.33,220],['refund-emails','Changed mod.rs, config.rs and refund.rs','dana',10,14.33,330],['retry-timeouts','Make 409 final, and add a test that fails without the change.','alice',9.07,14.33,450],['faster-ci','Changed ci.yml and Cargo.toml','eli',9.6,14,530]];
 for(const[n,t,p,a,b,y]of ss){const xa=X(T0+(a-9)*HOUR),xb=X(T0+(b-9)*HOUR);svg.append(sv('path',{d:`M${xa} ${y}H${xb}`,style:`fill:none;stroke:${D.col(p)};stroke-width:${p==='alice'?16:9};stroke-linecap:round;opacity:.42`}));
  const lb=D.at(h('div',{cls:'rg-dl'},h('b',{},n),h('span',{},t)),null,y-14);lb.style.right=(Wd-xa)+'px';if(xa<300){lb.style.right='';lb.style.left='0';lb.style.top=(y-14)+'px'}lb.style.opacity='.42';box.append(lb)}
 svg.append(sv('line',{x1:X(now),x2:X(now),y1:0,y2:H,class:'tm-now'}));
 return box}

/* ---------- the ideas set aside, on the same data, for the record of how this was chosen ---------- */
/* B: your sessions as strands, and people lying along them as close as their right lets them: drive on it, approve
   touching it, watch beside it. C: no clock: you as a knot, each right a fuse whose length is the time it has left. */
S.ideaB=U=>{const A=U.access,W=D.width()-56,sec=h('section',{id:'rights'});sec.append(h('div',{cls:'rg-top'},h('h1',{cls:'tm-lede'},'Idea B: rights lie along the sessions they are for.',h('span',{},' The closer a strand lies, the more it may: beside, touching, on it.'))));
 const now=A.now,T0=K.midnight(now)+8*HOUR,fut=now+8*HOUR,X=ms=>20+(ms-T0)/(fut-T0)*(W-380),nowX=X(now);const stage=h('div',{cls:'tm-stage'});const H=560;stage.style.height=H+'px';const svg=sv('svg',{width:W,height:H,class:'tm-ink','aria-hidden':'true'});stage.append(svg);
 const ax=h('div',{cls:'tm-axis'});stage.append(ax);for(let t=T0;t<=fut;t+=2*HOUR)if(Math.abs(t-now)>50*60000)ax.append(D.at(h('span',{cls:'tm-t'},hm(t)),X(t),0));ax.append(D.at(h('span',{cls:'tm-t now'},'14:20'),nowX,0));
 svg.append(sv('line',{x1:nowX,x2:nowX,y1:30,y2:H,class:'tm-now'}));
 const rowsB=[['retry-timeouts',9.07,110,[['bob','drive',13.42,17],['carol','watch-full',10.2,14.53],['bob','watch-full',9.67,17.67]]],['error-pages',10.5,250,[['eli','watch-full',11.08,11.83,'cut'],['dana','watch-full',11,18],['dana','approve',9,13,'out']]],['dana\u2019s refund-emails',10,390,[['alice','approve',10,16]]],['eli\u2019s faster-ci',9.6,500,[['alice','watch-full',11.83,15.83]]]];
 for(const[n,a,y,ps]of rowsB){const own=n.includes('\u2019')?(n.startsWith('dana')?'dana':'eli'):'alice';svg.append(sv('path',{d:`M${X(T0+(a-8)*HOUR)} ${y}H${nowX}`,style:`fill:none;stroke:${D.col(own)};stroke-width:12;stroke-linecap:round`}));
  stage.append(D.at(h('div',{cls:'rg-dl'},h('b',{},n)),20,y-14));
  ps.forEach(([p,r,s,e,st],i)=>{const off=r==='drive'?0:r==='approve'?9:16+i*6,side=i%2?1:-1,yy=y+side*off,xa=X(T0+(s-8)*HOUR),xb=X(T0+(e-8)*HOUR),col=st?'var(--dot)':D.col(p);
   svg.append(sv('path',{d:`M${xa} ${yy-side*18}C${xa+20} ${yy-side*18} ${xa+10} ${yy} ${xa+30} ${yy}H${Math.min(xb,nowX)}`,style:`fill:none;stroke:${col};stroke-width:${r==='drive'?6:3};stroke-linecap:round`}));
   if(xb>nowX)svg.append(sv('path',{d:`M${nowX} ${yy}H${xb}`,style:`fill:none;stroke:${col};stroke-width:1.4`}),sv('circle',{cx:xb,cy:yy,r:4,class:'tm-ring',style:`stroke:${col}`}))})}
 sec.append(stage);return sec};
S.ideaC=U=>{const A=U.access,W=D.width()-56,sec=h('section',{id:'rights'});sec.append(h('div',{cls:'rg-top'},h('h1',{cls:'tm-lede'},'Idea C: each right is a fuse from you to them.',h('span',{},' Its length is the time it has left; it burns down to you.'))));
 const stage=h('div',{cls:'tm-stage'}),H=560;stage.style.height=H+'px';const svg=sv('svg',{width:W,height:H,class:'tm-ink','aria-hidden':'true'});stage.append(svg);
 const cx=W*.5,cy=H/2,now=A.now,pxh=78;svg.append(sv('circle',{cx,cy,r:10,style:`fill:${D.col('alice')}`}));stage.append(D.at(h('div',{cls:'rg-dl'},h('b',{},'You')),cx-16,cy+18));
 const today=A.grants.filter(g=>g.state==='live'||g.ended_at>K.midnight(now));
 for(const out of[true,false]){const gs=today.filter(g=>(g.grantor==='alice')===out),n=gs.length;
  gs.forEach((g,i)=>{const other=out?g.grantee:g.grantor,live=g.state==='live',col=live?D.col(out?other:'alice'):'var(--dot)';
   const a=(-60+(n>1?120*i/(n-1):60))*Math.PI/180,ang=out?a:Math.PI-a,len=live?Math.max(30,(g.expires_at-now)/HOUR*pxh):26;
   const sx=cx+Math.cos(ang)*16,sy=cy+Math.sin(ang)*16,ex=cx+Math.cos(ang)*(16+len),ey=cy+Math.sin(ang)*(16+len);
   svg.append(sv('path',{d:`M${sx} ${sy}L${ex} ${ey}`,style:`fill:none;stroke:${col};stroke-width:${g.right==='drive'?10:g.right==='approve'?6:3.4};stroke-linecap:round`}));
   if(live)svg.append(sv('circle',{cx:ex+Math.cos(ang)*8,cy:ey+Math.sin(ang)*8,r:4.4,class:'tm-ring',style:`stroke:${col}`}));else svg.append(sv('line',{x1:ex+Math.cos(ang+Math.PI/2)*7,y1:ey+Math.sin(ang+Math.PI/2)*7,x2:ex-Math.cos(ang+Math.PI/2)*7,y2:ey-Math.sin(ang+Math.PI/2)*7,class:'tm-cut'}));
   const lb=h('div',{cls:'rg-nl'+(live?'':' old')},h('b',{},other),' ',h('span',{},`${R.tag(g,'alice').replace(/^you /,'')}, ${live?R.left(g.expires_at)+' left':g.state==='expired'?'ran out':'taken back'}`));
   const lx=ex+Math.cos(ang)*20,ly=ey+Math.sin(ang)*20-10;stage.append(D.at(lb,out?lx:null,ly));if(!out)lb.style.right=(W-lx)+'px'})}
 sec.append(stage);return sec};
}
