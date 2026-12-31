'use strict';
/* parts/DESIGN.md on the real page. Everything here is drawn with the page's own classes (page.css) and draw.js's marks;
   the rule is where.js (parts/rule.js, unchanged). page.js calls in at six places, each marked "parts" there:
   the project day's rows (fold, nearWords, foldRow, after), the session's rows (session, vname, vcell, toggle,
   notKept), and the header (Find). Two new places: a folder's page and a teammate's session ('folder', 'theirs'). */
(()=>{
const C=HUD.core,{h,sv,col,hm,list,$}=C,D=HUD.draw,R=WHERE;HUD.where=R;
const DAY=864e5,MIN=6e4;
const V=()=>C.view(),ME=()=>C.me(),busy=()=>{sync9();const b=V()?.busy;if(!b)return false;/* the daemon says it per project where it can (busy.projects), else for the whole view */const pn=C.proj?.()?.[0]?.name;return b.projects&&pn&&pn in b.projects?!!b.projects[pn]:!!b.on};const sync9=()=>{try{sync()}catch(e){}};
const VER=()=>document.documentElement.dataset.v||'a';
/* reduced motion: the page's C had no still, so every reveal moved; one media query for page, parts and draw.js */
if(!C.still)C.still=matchMedia('(prefers-reduced-motion: reduce)');
const still=()=>C.still.matches;
const kv=(k,v)=>{try{if(v===undefined)return JSON.parse(sessionStorage.getItem('huddle.parts.'+k)||'null');sessionStorage.setItem('huddle.parts.'+k,JSON.stringify(v))}catch(e){return null}};
const dayKey=()=>new Date().toDateString();
const base=p=>p.slice(p.lastIndexOf('/')+1);
const plural=(n,a,b)=>`${n} ${n===1?a:b||a+'s'}`;
const midnight=()=>{const d=new Date();d.setHours(0,0,0,0);return d.getTime()};
/* "Tue", or the time when it was today */
/* a weekday alone only within the last six days: a week back, "Wed" would read as today */
/* round 4: a weekday alone read as this week's ("Tue" on a Wednesday is yesterday), so: today, yesterday, or the whole date */
const when=ms=>ms>=midnight()?'at '+hm(ms):ms>=midnight()-DAY?'yesterday':date(ms);
const dayOf=ms=>ms>=midnight()?'today':ms>=midnight()-DAY?'yesterday':date(ms);
const date=ms=>new Date(ms).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'});
const S9={shown:new Map,seen:new Map,reveal:new Set,open:{},nk:new Set,find:'',findOn:false,sel:0};
/* every call goes through api.js (API.places): an older Huddle, which has none of these routes, answers null */
/* every place's question carries the page's day start (`since`), as /api/view does */
const get=(p,o)=>HUD.api.places(p,{...(o||{}),...(C.since?.()?{since:C.since()}:{})}).catch(()=>null);
/* the rule's two lists from what this computer holds (common ground: files three or more people changed in 14 days; the
   folders held, so that two folders never read the same): set again whenever a new view comes */
let SYNC9=null;const sync=()=>{const v=V();if(!v||v===SYNC9)return;SYNC9=v;R.setCommon(v.common9||[]);R.setDirs((v.dirs9||[]).map(d=>d+'/x'))};
const P9={};HUD.parts=P9;
P9.bells=(xs,gap)=>bellsOf(xs,gap);

/* ---------- the project day ---------- */
const isShown=P=>S9.shown.has(P)?S9.shown.get(P):!!kv('shown.'+P+'|'+dayKey());
const setShown=(P,v)=>{S9.shown.set(P,v);kv('shown.'+P+'|'+dayKey(),v)};
const words=s=>R.words(s);
/* one way to name people and count them, so that a count and its names never disagree ("alice, carol, jo and 1 more"
   was five people): the names in alphabetical order, the first k, then how many others, counted from the same list */
const names=(ppl,k=3)=>{ppl=[...new Set(ppl)].sort();return ppl.length<=k?list(ppl):`${ppl.slice(0,k).join(', ')} and ${ppl.length-k} ${ppl.length-k===1?'other':'others'}`};
/* a file said with its folder, so two index.tsx never read as one (37 % of sentry's files share a name) */
const fwords=p=>{const sg=p.split('/');return sg.length>1?'.../'+sg.slice(-2).join('/'):p};
/* round 5: a file in a reason, the same on every screen: its name, a link to where it changed; with its folder when the
   name alone says nothing (index.tsx, utils.tsx) */
const GENERIC9=/^(index|__init__|utils?|types|mod|main|doc|server|client|constants|styles|helpers|errors|api|config)\./;
const fname=p=>{const sg=p.split('/'),b=sg.pop();return GENERIC9.test(b)&&sg.length?sg.pop()+'/'+b:b};
/* a session the Find field names: by its name, or a path it changed */
const matches=(s,q)=>{const w=words(q);if(!w.length)return true;const hay=[s.label||'',...(s.files||[])].map(words);return hay.some(x=>w.every(a=>x.some(b=>b.startsWith(a))))};
const findQ=()=>S9.findOn&&S9.find.trim().length>=2?S9.find.trim():null;
/* how near a teammate's session is, from the one meaning the daemon works out (daemon9.js nearOf, LEAD3 1): 3 a file
   both changed today, 2 both working now in one folder, 1 a file you changed in the days held, 0 not near */
const nearness=s=>s.near9?.strength||0;
const OPEN_MAX=8;
/* the day fits when its rows take no more than about one and a half screens at 1440 x 900 (LEAD3 3) */
const FITS=1.5*900,PITCH=100;
P9.fold=(P,L)=>{if(!busy())return L;const me=ME(),v=V(),own=new Set(L.filter(s=>s.person===me).map(s=>s.id)),talk=new Set,waits=new Set([...(v.waiting||[]),...(v.gates||[])].map(w=>w.session)),q=findQ();
 for(const m of v.messages||[])if(own.has(m.from_session)||own.has(m.to_session)){talk.add(m.from_session);talk.add(m.to_session)}
 /* a lead (nothing of their own in the days held): no fold; the day ordered by what needs somebody, waits first, then
    the sessions of two people who changed one same file, then the rest by start (LEAD3 3) */
 if(!v.memory&&!v.mylive&&!own.size){const meet=new Set;for(const s of L)if((s.meet9||[]).length)meet.add(s.id);
  const rank=s=>waits.has(s.id)?0:meet.has(s.id)?1:2;return[...L].sort((a,b)=>rank(a)-rank(b)||(rank(a)===1?String(a.meet9[0].files[0]).localeCompare(String(b.meet9[0].files[0])):0)||b.start-a.start)}
 const must=s=>s.person===me||s.role||waits.has(s.id)||talk.has(s.id)||q&&matches(s,q);
 const near=L.filter(s=>!must(s)&&nearness(s)>0),keep=new Set([...near].sort((a,b)=>nearness(b)-nearness(a)||b.start-a.start).slice(0,OPEN_MAX).map(s=>s.id));
 const open=[],folded=[];for(const s of L)(must(s)||keep.has(s.id)?open:folded).push(s);
 /* nothing folds while the day fits, never fewer than three, never the whole day */
 if(L.length*PITCH<=FITS||folded.length<3||!open.length)return L;
 /* rows that come later in the day go to the end of the open rows: nothing above them moves */
 const first=!S9.seen.has(P.name),seen=S9.seen.get(P.name)||[],old=open.filter(s=>first||seen.includes(s.id)),nw=open.filter(s=>!first&&!seen.includes(s.id));
 for(const s of nw)S9.reveal.add(s.id);S9.seen.set(P.name,[...seen,...open.map(s=>s.id).filter(id=>!seen.includes(id))]);
 const sh=isShown(P.name);
 return[...old,...nw,{id:'fold9',fold9:true,start:0,end:null,person:null,label:'',list:folded,all:L,P,shown:sh},...(sh?[...folded].sort((a,b)=>a.start-b.start):[])]};
/* the reason a row is near: one short line under its meta, never wide enough to push the title from its strand
   (LEAD3 4). The strongest reason only. A file by its name (its folder in the title); a folder by its path, a link to
   its page. */
const yours=s=>s.person===ME()?'your':'';
P9.nearLine=s=>{if(s.person===ME())return null;const n=s.near9;if(!n)return null;
 const fl=p=>h('button',{cls:'tk',type:'button',on:e=>{e?.preventDefault?.();P9.openTheirs(s,p)},title:p},fname(p));
 const more=k=>k>1?` and ${k-1} more`:'';let w;
 if(n.kind==='same'){const f=n.files[0];w=['Same file as your ',f.label||'session',': ',fl(f.path),more(n.files.length)]/* (a session with no name yet is your session, never a blank) */}
 else if(n.kind==='here'){w=['In ',h('button',{cls:'tk',type:'button',title:n.dir+'/',on:e=>{e?.preventDefault?.();P9.openFolder(s.repo||V().sessions[0]?.repo,n.dir)}},R.say(n.dir)),` with your ${n.label} now`]}
 else{const f=n.files[0];w=['Also in ',fl(f.path),more(n.files.length),`, yours ${when(f.mine_at).replace(/^at /,'today ')}`]}
 return h('small',{cls:'near9'},...w)};
P9.nearWords=()=>null;
/* the lead (nothing of their own in the days held): a row says the same file it shares today with a teammate's session */
const isLead=()=>{const v=V();return!v.memory&&!v.mylive&&!v.sessions.some(s=>s.person===ME())};
P9.meetLine=s=>{if(!isLead())return null;const m=(s.meet9||[])[0];if(!m)return null;
 return h('small',{cls:'near9'},'Same file as ',`${m.person}\u2019s ${m.label}`,m.live?'':m.end&&m.end<midnight()+3*36e5&&m.end<Date.now()-6*36e5?` (ended ${hm(m.end)})`:'',': ',h('button',{cls:'tk',type:'button',title:m.files[0],on:e=>{e?.preventDefault?.();P9.openTheirs(s,m.files[0])}},fname(m.files[0])),m.files.length>1?` and ${m.files.length-1} more`:'')};
/* a session of the evening before that ended after midnight: off the clock (LEAD3 5), but when it is near you or meets a
   teammate's work it is said above the day, with its reason, as a row of the day would be */
P9.earlyNear=s=>isLead()?!!(s.meet9||[]).length:nearness(s)>0;
P9.early=(ls,pad)=>{const el=h('section',{cls:'early9','aria-label':'Ended after midnight'},h('h3',{},isLead()?'From last night':ls.length===1?'From last night, near your work':'From last night'),h('ul',{},ls.map(s=>{const li=h('li',{cls:'was'},
  h('b',{},h('button',{cls:'nm9',on:()=>P9.openTheirs(s)},s.label)),P9.nearLine(s)||P9.meetLine(s),
  h('span',{},`${s.person}, yesterday ${hm(s.start)} to today ${hm(s.end)}`));li.style.setProperty('--who',col(s.person));return li})));el.style.margin=`0 ${pad}px 8px`;return el};
/* two friends (not a busy project): when the other one is changing a file you changed, one line says so (LEAD3 8) */
P9.friendLine=s=>{if(busy()||s.person===ME()||s.end)return null;const n=s.near9;if(!n||n.kind==='here')return null;const f=n.files[0];
 return h('small',{cls:'near9'},'Changing ',h('button',{cls:'tk',type:'button',title:f.path,on:e=>{e?.preventDefault?.();P9.openTheirs(s,f.path)}},fname(f.path)),`${n.files.length>1?` and ${n.files.length-1} more`:''}, which you changed ${n.kind==='same'?'today':when(f.mine_at).replace(/^at /,'today ')}`)};
/* the agent's words (5.7), from the same nearness as the page: collab's band line 1 and the status line, never longer
   than one line; a same file first (only a session open now, as collab's line 1 says "too"), then a file you changed,
   then a folder you work in today; at most two named, then "and N more near"; nothing when nobody is near. */
P9.people=()=>[...new Set(C.view().sessions.map(s=>s.person))];
P9.band=()=>{const me=ME(),v=C.view(),ls=v.sessions.filter(s=>s.person!==me&&!s.end),ss=v.sessions;
 const same=s=>(s.overlaps||[]).find(o=>ss.find(x=>x.id===o.session)?.person===me);
 const say=s=>{const n=s.near9;if(n.kind==='same')return`${s.person} ${s.end?'changed':'edits'} ${base(n.files[0].path)} too`;if(n.kind==='here')return`${s.person} works in ${R.say(n.dir)} with you`;return`${s.person} changed ${base(n.files[0].path)}, yours ${when(n.files[0].mine_at).replace(/^at /,'today ')}`};
 const near=ls.filter(s=>nearness(s)>0).sort((a,b)=>nearness(b)-nearness(a)||b.start-a.start),byP=[];for(const s of near)if(!byP.some(x=>x.person===s.person))byP.push(s);
 if(!byP.length)return{band:'',status:''};
 const two=byP.slice(0,2).map(say),more=byP.length-2;
 return{band:two.join(' \u00b7 ')+(more>0?` \u00b7 and ${more} more near`:''),status:`${byP.length} near: ${byP.slice(0,3).map(s=>s.person).join(', ')}${byP.length>3?'\u2026':''}`.replace('\u2026',` +${byP.length-3}`)}};
const toggleFold=m=>{const was=m.shown;setShown(m.P.name,!was);if(!was)for(const s of m.list)S9.reveal.add(s.id);C.redraw()};
/* what a lead needs from the day, from the same sessions the page draws: people who changed one same file, and the
   changes that went everywhere (over 100 files) */
const pairsOf=ls=>{const out=[],ids=new Set(ls.map(s=>s.id));for(const s of ls)for(const o of s.overlaps||[]){const t=ls.find(x=>x.id===o.session);if(t&&ids.has(t.id)&&s.id<t.id&&s.person!==t.person)out.push({file:o.file,a:s.person,b:t.person,at:o.at})}return out.sort((a,b)=>b.at-a.at)};
const nf9=s=>s.nfiles9??(s.files||[]).length,wideOf=ls=>ls.filter(s=>nf9(s)>100).sort((a,b)=>nf9(b)-nf9(a));
/* the fold: one row at a session row's pitch. One heading in both states; its sentence says who is in it, and what it
   may hide by the rule it folds with; its strip is the folded sessions as pills over their hours, two lanes at most,
   each lane a hair from its first pill to its last (DECISIONS 8), "+3" where more stand at once. */
P9.foldRow=(m,g)=>{const{k,X,mins,sm,rh}=g,v=V(),ls=m.list,n=ls.length,me=ME();
 const people=[...new Set(ls.map(s=>s.person))];
 /* one heading a state: folded it counts what it hides, shown it says what they are (FAULTS2 7) */
 const nameT=m.shown?`${plural(n,'session')} not near yours`:`${plural(n,'more session')} today`;
 const pr=pairsOf(ls),H=v.held,part=H?.from&&H.from>Date.now()-13.5*DAY;
 /* round 3 of last-project: two short sentences at most. Who is in it, then the one file two of them met in, if any;
    the honest limit of what this computer holds is small grey text; the rule a session folds by is not explained,
    and the wide-change wording waits in the opened state */
 const line=[`By ${names(people,4)}. ${n===1?'It does not work near you now.':'None works near you now.'}`];
 if(pr.length)line.push(` ${pr[0].a} and ${pr[0].b} both changed `,h('span',{cls:'mono'},base(pr[0].file)),'.',pr.length>1?' ':'',pr.length>1?h('button',{cls:'lnk fo9p',on:()=>toggleFold(m)},plural(pr.length-1,'more pair')):'');
 const lim=part?h('small',{cls:'fo9k'},`As far as this computer knows, since ${date(H.from)}.`):null;
 const sw=ls.find(s=>s.near_sweep?.length),open9=[];if(sw){const f=sw.near_sweep[0],big=V().sessions.find(x=>x.person===me&&(x.files||[]).includes(f)&&(x.files||[]).length>R.WIDE);
  open9.push(`${sw.person} did change `,h('span',{cls:'mono'},base(f)),big?`, which you changed only in your ${big.label}, a turn of over 40 files.`:', which you changed only in a turn of over 40 files.')}
 const tog=()=>h('button',{cls:'lnk fo9t9',on:()=>toggleFold(m),'aria-expanded':String(m.shown)},m.shown?'Fold them':'Show them');
 const lb=h('div',{cls:'lb fold9'},h('button',{cls:'nm9',on:()=>toggleFold(m),'aria-expanded':String(m.shown)},nameT),m.shown?(open9.length?h('p',{},...open9):null):h('p',{},...line),m.shown?null:lim,sm?null:h('small',{cls:'meta9'},tog()));
 const W0=sm?g.W-g.pad*2:g.cw,M=D.M(sm?'narrow':'wide');
 /* the mark of a folded session: one thin hairline in its owner's colour over its hours, nothing joining it to another
    (FAULTS2 5). Three lanes at the most; what does not fit is said in words left of the strip */
 const LW=3,LP=7,lineLen=line.map(x=>typeof x==='string'?x:x.textContent||'').join('').length,per=sm?Math.max(40,W0/8.6)/* round 4: a half screen holds ~80 characters a line; 52 left an empty band over the lanes */:Math.max(60,Math.min(640,g.cw*.6)/7.6),lbH=m.shown?40+(open9.length?22*Math.ceil(open9.map(x=>typeof x==='string'?x:x.textContent||'').join('').length/per):0):34+22*Math.ceil(lineLen/per)+(lim?20:0)+26;
 const x0=X(mins(g.T0)),x1=X(mins(g.now)),span=s=>{const a=X(mins(Math.max(s.start,g.T0))),b=X(mins(s.end||g.now));return[Math.max(x0,a),Math.max(a+6,Math.min(x1-6,b))]}/* round 4: clear of the now line */;
 let more=0;const lanes=[[],[],[]];
 for(const s of[...ls].sort((a,b)=>a.start-b.start)){const[a,b]=span(s);const j=lanes.findIndex(r=>!r.some(([u,w])=>a<w+6&&u<b+6));if(j<0){more++;continue}lanes[j].push([a,b,s])}
 const used=lanes.filter(r=>r.length).length,stripH=m.shown?0:used*LP+6;
 const H9=lbH+(m.shown?16:stripH+30),top=g.yy+lbH+10;
 const svg=sv('svg',{width:W0,height:stripH+4,'aria-hidden':'true',style:'overflow:visible'});svg.style.position='absolute';svg.style.left='0';svg.style.top=top+'px';
 if(!m.shown)lanes.forEach((r,j)=>{for(const[a,b,s]of r)svg.append(D.hair(a,b,3+j*LP,s.person,{M,w:LW}))});
 const sec=h('section',{cls:'sess fold9','data-s':'fold9','aria-label':nameT},svg);
 if(more&&!m.shown){const xs=Math.min(...lanes.flat().map(q=>q[0])),t=h('span',{cls:'fl9'},`and ${more} more`);t.style.top=top+stripH/2+"px";if(sm||xs<120){t.style.left="0";t.style.top=top+stripH+12+"px"}else{t.style.right=(parseFloat(document.getElementById('cv')?.style.width)||g.W-g.pad*2)-xs+12+'px'/* places: from the day's own width (#cv), which runs under the right column too */}sec.append(t)}
 const ov9=h('button',{cls:'over',tabindex:-1,'aria-hidden':'true',on:()=>toggleFold(m)});ov9.style.left=x0+'px';ov9.style.top=top-4+'px';ov9.style.width=Math.max(10,x1-x0)+'px';ov9.style.height=stripH+8+'px';
 lb.style.left='0';lb.style.top=g.yy+8+'px';lb.style.width=(sm?W0:Math.min(640,g.cw*.6))+'px';lb.style.transform='none';
 const en=h('div',{cls:'en fold9'},sm?tog():null);
 if(sm){en.style.left='0';en.style.paddingTop='6px';en.style.top=top+stripH+(more?26:4)+'px'}else{en.style.left=g.cw+6*k+'px';en.style.top=top+'px'}
 sec.append(ov9,lb,en);return{el:sec,H:H9+(sm&&more?20:0)}};
const W9n=n=>['No','One','Two','Three','Four','Five','Six','Seven','Eight','Nine'][n]||String(n);
/* after the day is drawn: the rows that just came (near since, or just shown) wipe in once; Find steps back the rest */
P9.after=(P,Vw,g)=>{const r9=FIND.r,q=findQ()&&r9&&(r9.folders.length||r9.files.length||r9.sessions.length||r9.people.length)?findQ():null;for(const sec of Vw.querySelectorAll('#cv>section.sess')){const id=sec.dataset.s;if(S9.reveal.has(id)){const s=sec.querySelector('svg');if(s&&!still())D.reveal(s,{dur:700})}
  sec.classList.toggle('mw9dim',!!q&&id!=='fold9'&&!matches(C.view().sessions.find(s=>s.id===id)||{},q))}
 for(const e of Vw.querySelectorAll('[data-st9]')){const[a,b]=e.getAttribute('data-st9').split(' '),m=id=>matches(C.view().sessions.find(s=>s.id===id)||{},q);e.classList.toggle('mw9dim',!!q&&!m(a)&&!m(b))}
 S9.reveal.clear();
 /* round 3: a right-column note never runs into the next row's: where one is taller than the room down to the next
    (an ended row's "Also changed ..." with twenty people), its last sentence stops at the lines that fit, whole in its title */
 {const cv=Vw.querySelector('#cv');if(cv){const ens=[...cv.querySelectorAll('.en')].filter(e=>e.offsetHeight&&e.querySelector(':scope>span')).map(e=>({e,t:e.offsetTop+(e.offsetParent!==cv?e.offsetParent.offsetTop:0),l:e.getBoundingClientRect().left}));
  const all=[...cv.querySelectorAll('.en')].filter(e=>e.offsetHeight).map(e=>({t:e.getBoundingClientRect().top,l:e.getBoundingClientRect().left}));
  for(const a of ens){const r=a.e.getBoundingClientRect(),nx=all.filter(b=>Math.abs(b.l-r.left)<40&&b.t>r.top+4).sort((p,q)=>p.t-q.t)[0];if(!nx)continue;const room=nx.t-r.top-8;if(r.height<=room)continue;
   const sp=a.e.querySelector(':scope>span'),lh=parseFloat(getComputedStyle(sp).lineHeight)||19,keep=Math.max(1,Math.floor((room-(r.height-sp.offsetHeight))/lh));
   sp.title=sp.textContent;Object.assign(sp.style,{display:'-webkit-box',webkitBoxOrient:'vertical',webkitLineClamp:String(keep),overflow:'hidden'})}}}
 /* Earlier: the newest 8 days' sessions stay, the rest fold under one link (60 rows were a wall) */
 {const ul=Vw.querySelector('#past ul'),li=ul?[...ul.children]:[];Vw.querySelector('#past .pm9')?.remove();if(li.length>10){const k=li.length-8;li.forEach((e,i)=>e.hidden=i>=8&&!S9.pastOpen);ul.after(h('p',{cls:'pm9'},S9.pastOpen?'':`and ${plural(k,'more session')} held, back to ${date(V().held?.from||Date.now())}. `,h('button',{cls:'lnk',on:()=>{S9.pastOpen=!S9.pastOpen;C.redraw()}},S9.pastOpen?'Fold them':'Show them')))}}
 /* the first busy day, once; while you were away */
 const v=V();Vw.querySelector('.first9')?.remove();Vw.querySelector('.away9')?.remove();Vw.querySelector('.lead9')?.remove();
 const cv=Vw.querySelector('#cv');if(!cv)return;
 if(v.busy?.first&&!kv('firstSaid.'+P.name+'|'+dayKey()+'|shown')){{/* said where the folding is, in the fold row, not above the axis: the reader meets the rule at the thing it made */const lb=Vw.querySelector('section.fold9 .lb'),f9=h('p',{cls:'first9 in9'},'New today: from this day on, sessions near none of your work fold here.');if(lb)lb.children[0]?.after(f9);else cv.before(f9)}}
 if(AWAY.got?.away)cv.before(awayEl(AWAY.got.away));
 /* round 5: the lead's day says first what needs them and whether two people met in a file (LEAD3 3) */
 if(isLead()&&v.sessions.length){const e9=Vw.querySelector('.early9'),l9=leadEl(v);if(l9)(e9||cv).before(l9)}};
function leadEl(v){const me=ME(),ap=(v.waiting||[]).filter(w=>w.kind==='approval'),day=v.sessions.filter(s=>s.person!==me),out=[];
 if(ap.length){const who=[...new Set(ap.map(w=>w.from.split('/')[0]))],push=ap.every(w=>/git push/.test(w.text));out.push(`${W9n(ap.length)} ${push?(ap.length===1?'push waits':'pushes wait'):(ap.length===1?'approval waits':'approvals wait')} for your approval, from ${list(who)}. `)}
 const pairs=[],seen=new Set;for(const s of day)for(const m of s.meet9||[]){const k=[s.id,m.session].sort().join('|');if(seen.has(k))continue;seen.add(k);pairs.push({a:s,m})}
 /* last round: true or not said. meet9 counts only what near-ness found; the same-file threads (overlaps) count too,
    and with fewer than two people who changed files today there is nothing to compare, so nothing is said */
 const ov9=pairsOf(day),who9=new Set(day.filter(s=>nf9(s)>0).map(s=>s.person));
 if(!pairs.length&&ov9.length){const o=ov9[0],a=day.find(s=>s.person===o.a&&(s.overlaps||[]).some(q=>q.file===o.file)),b=day.find(s=>s.person===o.b&&s.id!==a?.id&&(s.overlaps||[]).some(q=>q.file===o.file));if(a&&b)pairs.push({a,m:{session:b.id,person:b.person,label:b.label,files:[o.file]}})}
 if(!pairs.length){if(who9.size>=2)out.push('No two people changed one same file today.')}
 else{const{a,m}=pairs[0],f=m.files[0];out.push(`${a.person}\u2019s ${a.label} and ${m.person}\u2019s ${m.label} both changed `,h('button',{cls:'tk',type:'button',title:f,on:e=>{e?.preventDefault?.();P9.openTheirs(a,f)}},fname(f)),m.files.length>1?` and ${m.files.length-1} more`:'',pairs.length>1?`; ${plural(pairs.length-1,'more pair')} of people met in a file too.`:'; no other file was changed by two people in today\u2019s sessions.')}
 const wide=wideOf(day);if(wide.length)out.push(` ${wide.length===1?`${wide[0].person}\u2019s ${wide[0].label} changed ${nf9(wide[0])} files across the code.`:`${list(wide.map(x=>`${x.person}\u2019s ${x.label}`))} each changed over 100 files across the code.`}`);
 return out.length?h('p',{cls:'lead9'},...out):null}
P9.isFoldShown=P=>isShown(P);

/* ---------- while you were away ---------- */
const AWAY={got:null,asked:false,open:false};
async function askAway(){if(AWAY.asked)return;AWAY.asked=true;try{AWAY.got=await get('away');if(AWAY.got)C.redraw()}catch(e){}}
/* at 400 the sentence names one file, so that it ends, Show them and all, in five lines; it is never cut */
const NAMED=()=>innerWidth<900?1:2;
const dshort=ms=>{const x=date(ms).split(' ');return x[0]+' '+x[1]};
function awayEl(a){const fs=a.files,ppl=[...new Set(fs.flatMap(f=>f.everyone||[f.who]))],from=dshort(a.since),to=dshort(Date.now());
 const fl=f=>h('button',{cls:'tk',type:'button',title:f.path,on:e=>{e?.preventDefault?.();P9.openTheirs({id:f.session},f.path)}},fname(f.path));
 const head=fs.length?[`While you were away, ${from} to ${to}, ${names(ppl)} changed ${plural(fs.length,'file')} you had changed: `,...fs.slice(0,NAMED()).flatMap((f,i)=>[i?(fs.length>NAMED()?', ':' and '):'',fl(f),` (${f.who}, ${dayOf(f.at)})`]),fs.length>NAMED()?` and ${fs.length-NAMED()} more. `:'. ',h('button',{cls:'lnk',on:()=>{AWAY.open=!AWAY.open;C.redraw()},'aria-expanded':String(AWAY.open)},AWAY.open?'Fold them':'Show them')]
  :[`While you were away, ${from} to ${to}, no teammate\u2019s agent changed a file you had changed.`];
 /* round 5: what the count leaves out, said, so that 11 is not read as all of them (files many people change; changes of over 40 files) */
 const grey=a.skipped?h('p',{cls:'held9'},`Not counted: ${plural(a.skipped,'more file')} of yours that teammates changed only in turns of over 40 files, or that three or more people change.`):null;
 const el=h('section',{cls:'away9'},h('p',{cls:'aw9'},...head),grey,heldLine(a.held,'was'));
 if(AWAY.open&&fs.length)el.append(awayList(a));
 return el}
/* round 5: what changed while you were away, as the day's Earlier list has sessions: one line each, the latest first,
   its person's colour, when, and which files of yours. No second clock and no hair over days nobody was there (FAULTS2 19) */
function awayList(a){const by=new Map;for(const f of a.all||a.files){if(!by.has(f.session))by.set(f.session,{id:f.session,label:f.label,who:f.who,start:f.start,end:f.end,nfiles:f.nfiles,files:[]});by.get(f.session).files.push(f.path)}
 const when9=s=>{const a=dshort(s.start),b=s.end?dshort(s.end):null;return`${a} ${hm(s.start)} to ${!s.end?'now':b===a?hm(s.end):b+' '+hm(s.end)}`};
 return h('ul',{cls:'awl9'},[...by.values()].sort((x,y)=>(y.end||Date.now())-(x.end||Date.now())).map(s=>{const li=h('li',{cls:'was'},h('b',{},h('button',{cls:'nm9',on:()=>P9.openTheirs({id:s.id},s.files[0])},s.label)),
  h('span',{},'Changed ',...s.files.slice(0,2).flatMap((p,i)=>[i?' and ':'',h('button',{cls:'tk',type:'button',title:p,on:e=>{e?.preventDefault?.();P9.openTheirs({id:s.id},p)}},fname(p))]),s.files.length>2?` and ${s.files.length-2} more`:'',` of yours${s.nfiles>s.files.length?`, of the ${s.nfiles} files it changed`:''}`),
  h('span',{},`${s.who}, ${when9(s)}`));li.style.setProperty('--who',col(s.who));return li}))}
const heldLine=(H,was)=>{if(!H)return null;const out=[];const from=H.from;if(from&&from>Date.now()-13.5*DAY)out.push(`This computer holds teammates\u2019 work from ${date(from)}`);for(const a of H.away||[])out.push(`${a.person}\u2019s computer ${was?'was':'is'} away since ${date(a.since)} ${hm(a.since)}`);return out.length?h('p',{cls:'held9'},out.join('; ')+'.'):null};

/* ---------- a session's rows by folder (Session over 12 files, Turn over 8) ---------- */
const NK='That turn is not kept here.';
/* the part a folder belongs to, by name: the first folder under the repository's generic ones (static, app, components,
   views...), so .../components/seer/ and .../views/seer/ are both "seer"; a name is its first word, so seerExplorer is
   seer too. Joined only to say where most of the work is, never to make a row. */
const TOPG=new Set(['static','packages','pkg','js','ts','assets','public','frontend','backend','apps','sentry','grafana','ruff','crates','gui']);
const partOf=path=>{for(const sg of path.split('/').slice(0,-1)){const w=R.words(sg);if(!w.length||R.words('x').length===0)continue;const l=sg.toLowerCase();if(TOPG.has(l)||/^(utils|util|common|helpers|helper|types|api|models|model|config|core|lib|src|web|app|client|server|index|base|shared|internal|components|views|pages|services|store|tests?|__tests__|spec)$/.test(l))continue;return w[0]}return''};
const sayParts=paths=>{const by=new Map;for(const p of paths){const k=partOf(p);by.set(k,(by.get(k)||0)+1)}return[...by].filter(([k])=>k).sort((a,b)=>b[1]-a[1])};
/* a folder is "named x" when one of its own folders' first word is x (seerExplorer is seer; skills/seer-embed is not) */
const inPart=(p,x)=>p.split('/').slice(0,-1).some(sg=>R.words(sg)[0]===x);
/* a path that holds the word, by Find's own rule (a word of a folder's or the file's name begins with it): the Session's
   count and Find's count of one session are the same number (402 against 427 before) */
const hasW=(p,x)=>p.split('/').some(sg=>R.words(sg).some(w=>w.startsWith(x)));
P9.session=(S,U)=>{S.vrow=null;S.vsay=null;if(U.level==='file')return;const real=S.files.slice(),first={};
 for(const t of S.turns)for(const f in t.n)if(first[f]==null)first[f]=t.ms;
 let pick,turn=null;if(U.level==='session'){if(Object.keys(first).length<=12)return;pick=Object.keys(first).map(Number)}
 else{turn=S.turns.find(t=>t.id===U.sel);if(!turn||Object.keys(turn.n).length<=8)return;pick=Object.keys(turn.n).map(Number);}
 const mode=U.level,max=mode==='session'?12:8,paths=pick.map(i=>real[i]),work=paths.filter(p=>!R.shared(p));
 /* the part most of it is in, by name, and that part's folders, each up to the folder so named */
 const build=(pick,max)=>{const paths=pick.map(i=>real[i]),work=paths.filter(p=>!R.shared(p));
 const parts=sayParts(work),top=parts[0];let named=top&&top[1]>=work.length*.5?top[0]:null;
 let homes=named?(()=>{const by=new Map;for(const p of work){if(!inPart(p,named))continue;const sg=p.split('/'),i=sg.findIndex((x,j)=>j<sg.length-1&&R.words(x)[0]===named);const d=sg.slice(0,i+1).join('/');by.set(d,(by.get(d)||0)+1)}return[...by].sort((a,b)=>b[1]-a[1])})():[];
 /* round 5: a name with one folder only (pkg/storage/ 55) says nothing the rows do not: the rows' own folders then */
 if(named&&homes.length<2){named=null;homes.length=0}
 const rr=R.rows(pick.map(i=>({path:real[i],at:first[i]||0})),max);
 let rows=rr.rows.map(r=>({...r,kind:'dir'}));
 /* the rows name the folders the sentence names (FAULTS2 13, 32): a home folder inside a wider row becomes its own row,
    and what is left of that row says so */
 for(const[d]of homes.slice(0,2)){if(rows.some(r=>!r.rest&&!r.own&&r.dir===d))continue;const r=rows.find(r=>!r.rest&&(r.dir===''||d.startsWith(r.dir+'/'))&&r.files.some(p=>p.startsWith(d+'/')));if(!r)continue;
  const inD=r.files.filter(p=>p.startsWith(d+'/')),left=r.files.filter(p=>!p.startsWith(d+'/'));const nr={dir:d,own:false,rest:0,files:inD,n:inD.length,first:r.first,kind:'dir'};
  if(left.length){r.files=left;r.n=left.length;r.restOf9=d;rows.splice(rows.indexOf(r),0,nr)}else rows[rows.indexOf(r)]=nr}
 /* and a home whose files all lie in one deeper row is named by that row, so the sentence and the rows say one folder */
 /* round 4: the row is named by the home, never the home by a deeper row, so Session and Turn call the same files by one
    folder (.../components/seer/ on both, not .../seer/markdown/ on one) */
 for(const hm9 of homes){const rs=rows.filter(r=>!r.rest&&r.files.some(p=>p.startsWith(hm9[0]+'/')));if(rs.length===1&&rs[0].dir.startsWith(hm9[0]+'/')&&rs[0].files.length===hm9[1]&&rs[0].files.every(p=>p.startsWith(hm9[0]+'/'))){rs[0].dir=hm9[0];rs[0].own=false}}
 /* and what is left of a wider row is named by the deepest folder that holds all of it (.../autofix/v3/, on both) */
 for(const r of rows){if(!r.restOf9||!r.files.length)continue;const c=r.files.map(R.folder).reduce((a,b)=>{const x=a.split('/'),y=b.split('/');let i=0;while(i<x.length&&i<y.length&&x[i]===y[i])i++;return x.slice(0,i).join('/')});if(c.length>r.dir.length&&!homes.some(([d])=>d===c)){r.dir=c;r.restOf9=null}}
 for(const r of rows)r.words=r.rest?`${r.rest} more folders in ${R.say(r.dir)}`:r.restOf9?`the rest of ${R.say(r.dir)}`:R.say(r.dir)+(r.tests?', with its tests':'');
 rows=rows.map(r=>({...r,key:r.dir+(r.own?'/.':'')+(r.rest?'/+':'')+(r.restOf9?'/-':'')}));
 if(rr.sweep)rows.push({kind:'sweep',key:'*sweep',dir:'',words:`${rr.sweep.name} in ${rr.sweep.folders} folders`,files:rr.sweep.files.map(x=>x.path),n:rr.sweep.files.length});
 /* the folder rows by size, the largest first, then what is left of a folder (round 4) */
 rows.sort((a,b)=>((a.kind!=='dir')-(b.kind!=='dir'))||(!!a.rest-!!b.rest)||b.n-a.n||(a.dir<b.dir?-1:1));
 if(rr.shared.length)rows.push({kind:'shared',key:'*shared',dir:'',words:plural(rr.shared.length,'file')+' many people change',files:rr.shared,n:rr.shared.length});
 return{rows,named,homes,work,parts}};
 let{rows,named,homes}=build(pick,max);
 /* round 4: Turn uses the Session's rows, so the same files are called by the same folder on both screens; each row keeps
    only this turn's files */
 if(mode==='turn'&&Object.keys(first).length>12){const tp=new Set(paths),sr=build(Object.keys(first).map(Number),12).rows;
  rows=sr.map(r=>{const fs=r.files.filter(p=>tp.has(p));if(!fs.length)return null;const o={...r,files:fs,n:fs.length};
   if(r.rest){o.rest=new Set(fs.map(R.folder)).size;o.words=`${o.rest} more ${o.rest===1?'folder':'folders'} in ${R.say(r.dir)}`}
   if(r.kind==='shared')o.words=plural(fs.length,'file')+' many people change';
   if(r.kind==='sweep')o.words=r.words.replace(/in \d+ folders/,`in ${plural(new Set(fs.map(R.folder)).size,'folder')}`);return o}).filter(Boolean)}
 const allOpen=mode==='turn'&&rows.length<=4,ok=S9.open[S.sid+':'+mode];
 const files=[],vrow={},map={};
 for(const r of rows){const vi=files.push(`${r.dir||'.'}/ \u2003${r.n} files`)-1;vrow[vi]=r;r.idx=r.files.map(p=>real.indexOf(p));r.isOpen=allOpen||ok===r.key;
  if(r.isOpen)for(const i of r.idx){map[i]=files.length;files.push(real[i])}}
 for(const t of S.turns){t.nf9=t.nf9??Object.keys(t.n).length;t.f9=t.f9??Object.keys(t.n).map(Number).map(i=>real[i]).filter(Boolean);const n2={},d2={},w2={};for(const k in t.n)if(map[k]!=null){n2[map[k]]=t.n[k];if(t.d[k])d2[map[k]]=t.d[k];if(t.w?.[k])w2[map[k]]=t.w[k]}
  /* a folder's row in a turn: its counts, and the shapes of its first three files' changes (FAULTS2 15) */
  for(const vi in vrow){let a=0,r0=0,c=0;const sh=[];for(const i of vrow[vi].idx)if(t.n[i]){a+=t.n[i].a;r0+=t.n[i].r;c++;if(t.d[i]?.length&&sh.length<4){if(sh.length)sh.push({t:'~'});sh.push(...t.d[i].slice(0,2))}}if(c){n2[vi]={a,r:r0,bin:false,k:c};if(sh.length)d2[vi]=sh}}
  t.n=n2;t.d=d2;if(t.w)t.w=w2}
 S.files=files;S.vrow=vrow;
 /* the sentence over the rows: counts, never a percentage another screen cannot check */
 const N=pick.length,dirs=new Set(pick.map(i=>R.folder(real[i]))).size,inN=named?paths.filter(p=>hasW(p,named)).length:0,big=[...rows].filter(r=>r.kind==='dir'&&!r.rest).sort((a,b)=>b.n-a.n);
 /* round 5: counts that add up to the whole and say what each counts (LEAD3 10): in folders named x, elsewhere, and the
    files many people change, which the rows list last */
 const nSh=named?paths.filter(p=>R.shared(p)&&!hasW(p,named)).length:N-work.length,else9=named?work.filter(p=>!hasW(p,named)).length:work.length;
 const most=named?[`: ${inN===N?'all':inN} with `,h('b',{},named),' in their path (',...homes.slice(0,2).flatMap(([d,n],i)=>[i?', ':'',mono(R.say(d)),` ${n}`]),homes.length>2?` and ${homes.length-2} more ${homes.length-2===1?'such folder':'such folders'}`:'',')',else9?`, ${else9} elsewhere`:'',nSh?`, and ${plural(nSh,'file')} many people change`:'','.']
  :big.length>1&&big[1].n>1?[', most in ',mono(big[0].words),` (${big[0].n}) and `,mono(big[1].words),` (${big[1].n}).`]:big.length?[', most in ',mono(big[0].words),` (${big[0].n}).`]:['.'];
 /* outside that name: the rows with no folder so named, the largest first, with their counts */
 const odd=named?rows.filter(r=>r.kind==='dir'&&!r.rest&&r.files.every(p=>!hasW(p,named))).sort((a,b)=>b.n-a.n):[];
 /* Look first: the same rule in Session and Turn (LEAD3 9): teammates' sessions of today that changed one of these
    files in turns of 40 files or fewer, on both sides */
 const lk=(S.s?.look9||[]),wideT=turn&&(turn.nf9??pick.length)>R.WIDE,fs=new Set(paths);
 const look=wideT?[]:lk.map(e=>({...e,files:e.files.filter(f=>fs.has(f))})).filter(e=>e.files.length);
  const lookW=look.slice(0,2).map(e=>[...e.files.slice(0,2).flatMap((f,i)=>[i?' and ':'',h('span',{title:f},fname(f))]),e.files.length>2?` and ${e.files.length-2} more`:'',`, which ${e.person}\u2019s ${e.label} ${e.live?'is changing':'changed'} too today`]);
 /* round 4: what a turn of over 40 files changed outside what its ask named ("every file under static/app/"): the odd
    ones out, named whole, in Session (for each such turn) and in Turn alike */
 const askOut=[];for(const t of turn?[turn]:S.turns){const m=/every file under (\S+?)\/?\.?$/.exec(String(t.text||''));if(!m||(t.nf9??0)<=R.WIDE)continue;const out=(t.f9||[]).filter(p=>!p.startsWith(m[1]+'/'));if(out.length)askOut.push({t,under:m[1],out})}
 /* and teammates' sessions of today that changed these files only in turns of over 40 files: not near, but named */
 const wideL=(S.s?.lookWide9||[]).map(e=>({...e,files:e.files.filter(f=>fs.has(f))})).filter(e=>e.files.length);
 const wideW=wideL.slice(0,1).map(e=>[`${e.person}\u2019s ${e.label} also changed `,...e.files.slice(0,2).flatMap((f,i)=>[i?' and ':'',h('span',{title:f},fname(f))]),e.files.length>2?` and ${e.files.length-2} more`:'',e.turn>R.WIDE?` today, in one turn of ${e.turn} files`:` today, which you changed only in a turn of over 40 files`]);
 const oddW=odd.length?[[`Outside ${named}: `,...odd.slice(0,3).flatMap((r,i)=>[i?', ':'',...(r.restOf9?['the rest of ',mono(R.say(r.dir))]:[mono(r.words)]),` (${r.n})`]),odd.length>3?` and ${odd.length-3} more`:'']]:[];
 /* round 5: the turn by its time and size, as its header shows it (no header says "turn 10"); the files by folder and name */
 const outW=askOut.map(o=>[`${o.out.length===1?'the file':'the '+o.out.length+' files'} ${turn?'this turn':`the ${o.t.nf9}-file turn at ${hm(o.t.ms)}`} changed outside `,mono(o.under+'/'),', which its ask named: ',...o.out.slice(0,o.out.length>5?3:5).flatMap((p,i)=>[i?', ':'',h('span',{title:p},...p.split(/(?<=\/)/).flatMap((x,i)=>i?[h('wbr'),x]:[x]))]),o.out.length>5?` and ${o.out.length-3} more`:'']);
 const first9=[...outW,...lookW];
 const none=wideT?`a turn of over 40 files is not set against anyone\u2019s work`:`no teammate\u2019s session of today changed one of these files in a turn of 40 files or fewer`;
 S.vsay=h('div',{cls:'vs9'},h('p',{},`${N} files in ${plural(dirs,'folder')}`,...most),
  h('p',{cls:'g9 lf9'},...(first9.length?[h('b',{},'Look first: '),...first9.flatMap((x,i)=>[i?'; ':'',...x])]:[(t=>t.charAt(0).toUpperCase()+t.slice(1))(String(none))]),'. '),
  !look.length&&wideW.length?h('p',{cls:'g9'},'Not near, because of its size: ',...wideW.flatMap(x=>[...x,'. '])):null,
  h('p',{cls:'g9'},...oddW.flatMap(x=>[...x,'. ']),'Press a folder to see its files.'))};
/* bells closer than gap are one: each keeps the room of one bell, the strongest of those it stands for (a dense run keeps
   its rhythm, never a flat top with shoulders) */
const bellsOf=(xs,gap)=>{const out=[];for(const[x,w]of[...xs].sort((a,b)=>a[0]-b[0])){const l=out[out.length-1];if(l&&x-l[0]<gap)l[1]=Math.max(l[1],w);else out.push([x,w])}return out};
/* a path breaks after a slash, never inside a name */const slb=t=>String(t).split(/(?<=\/)/).flatMap((x,i)=>i?[h('wbr'),x]:[x]);
const mono=t=>h('span',{cls:'mono'},t);
/* round 5: a folder row the way the owner's Session sets it, for anyone who looks: its parents grey, its own name bold, its
   count grey; a long folder wraps after a slash, never inside a name */
const rowW=r=>{const w=String(r.words||'').replace(/ itself$/,''),m=r.rest||r.shared||r.key?.[0]==='*'?null:w.match(/^(.*\/)?([^/]+\/)(.*)$/),sl=t=>String(t||'').split('/').flatMap((x,i,a)=>i<a.length-1?[x+'/',h('wbr')]:x?[x]:[]);
 return[h('span',{cls:'v9w'},m?[h('span',{},...sl(m[1])),h('b',{},m[2]),m[3]||'']:w),r.shared?null:h('small',{cls:'v9n'},` ${plural(r.n,'file')}${r.own?' right in it':''}`)]};
/* a path said from the folder whose name holds the word looked for: .../tokens/filter/valueCombobox.tsx */
const fromWord=(p,q)=>{const ws=R.words(q),sg=p.split('/'),i=sg.findIndex(x=>{const w=R.words(x);return ws.every(a=>w.some(b=>b.startsWith(a)))});return i<0?fwords(p):(i>0?'.../':'')+sg.slice(i).join('/')};
P9.vname=(S,f)=>{const r=S.vrow[f],w=r.words,m=r.rest||r.kind!=='dir'||r.restOf9?null:w.match(/^(.*\/)?([^/]+\/)(.*)$/);
 /* as a file row, on one line: the folder's parents grey, its own name bold, its count grey (FAULTS2 13) */
 /* a long folder wraps after a slash, never inside a name, and is never cut (round 4) */const sl=t=>String(t||'').split('/').flatMap((x,i,a)=>i<a.length-1?[x+'/',h('wbr')]:x?[x]:[]);
 return[h('span',{cls:'v9w'},m?[h('span',{},...sl(m[1])),h('b',{},m[2]),m[3]||'']:w),r.kind==='shared'?h('small',{cls:'v9n'},''):h('small',{cls:'v9n'},` ${plural(r.n,'file')}${r.own?' right in it':''}`)]};
/* a folder's cell: its counts on one line; the shapes of a few files' lines said nothing a folder of 167 files needs, and
   made each row 170 px (round 4). Open the folder for its files' own shapes */
P9.vcell=(S,t,f)=>{const c=t.n[f],one=document.querySelector('#map')?.classList.contains('turn');return[h('div',{cls:'fname'},h('span',{},`${one?'':plural(c.k,'file')+' in this turn, '}${c.a} added, ${c.r} removed`))]};
P9.toggle=(S,f)=>{const r=S.vrow[f],k=S.sid+':'+(document.querySelector('#map')?.classList.contains('turn')?'turn':'session');S9.open[k]=S9.open[k]===r.key?null:r.key;C.redraw()};
P9.notKept=(err,t)=>{if(err!==NK)return undefined;if(!S9.nk.has(SID()+':'+t.hid)){S9.nk.add(SID()+':'+t.hid);setTimeout(()=>C.redraw(),0)}return null};
const SID=()=>HUD.nav.shown()||'';

/* ---------- a teammate's session: its strand and its files, not its lines ---------- */
const TH={d:null,open:null,file:null};
P9.openTheirs=(s,file)=>{if(S9.findOn)closeFind(false);TH.d=null;TH.id=s.id;TH.open=null;TH.file=file||null;HUD.nav.place('theirs');get('theirs',{session:s.id}).then(d=>{/* (the way back opens it by its id alone) */s=C.view()?.sessions.find(x=>x.id===s.id)||s;const gone=s.person&&HUD.state?.people?.length&&!HUD.state.people.includes(s.person);TH.d=(gone&&(!d||d.error))?{error:`${s.person} is no longer in the team, so there is nothing more of this session here than its lines in the project.`}:d||{error:'Huddle could not read this session just now. Open it again from the day.'};if(!d||d.error){C.redraw();return}if(file){const fa=new Map;for(const t of d.turns)for(const p of t.files)if(!fa.has(p))fa.set(p,t.at);const rr=R.rows([...fa].map(([path,at])=>({path,at})),12);const r=rr.rows.find(r=>r.files.includes(file));TH.open=r?r.dir+(r.own?'/.':''):null}C.redraw()})};
HUD.screens.theirs={zoom:()=>'project',keep:()=>TH.id?{id:TH.id,file:TH.file}:null,again:o=>P9.openTheirs({id:o.id},o.file||null),head(){keepHead();if(busy())findBtn()},draw(){const m=$('#p9');m.className='th9';const d=TH.d;if(!d){m.replaceChildren(h('h1',{cls:'h9'},'\u00a0'));return}if(d.error){m.replaceChildren(h('div',{cls:'th9w'},h('h1',{},'A teammate\u2019s session'),h('p',{cls:'held9'},d.error),h('p',{},h('button',{cls:'lnk',on:()=>HUD.nav.project()},'Back to the day'))));return}
 const W=$('#scroll').clientWidth,sm=W<900,pad=sm?16:28,cw=W-pad*2,me=ME(),sx=C.view()?.sessions.find(x=>x.id===d.id);
 const ag=d.agent==='codex'?'Codex':'Claude Code',end=d.end||Date.now(),all=[...new Set(d.turns.flatMap(t=>t.files))];
 const back=h('button',{cls:'lnk',on:()=>HUD.nav.project()},'Back to the day');
 const head=h('div',{cls:'th9h'},h('h1',{},d.label),h('p',{cls:'as'},`${ag} on ${d.who}\u2019s computer, ${dayOf(d.start)} ${hm(d.start)}${d.end&&hm(d.end)===hm(d.start)&&d.end-d.start<36e5?'':' to '+(d.end?(d.end>=midnight()&&d.start<midnight()?'today ':'')+hm(d.end):'now')}. `,h('button',{cls:'lnk',on:()=>C.openSide?.({talk:d.id})},`Write to ${d.who}`)),
  h('p',{cls:'held9'},`Huddle has the files ${d.who}\u2019s agent changed, not their lines: you are not in this session.`));
 /* its strand over its own hours, a bell at each turn as strong as the files it changed */
 const t0=d.start,t1=end,/* at 1440 the strand starts where the rows' turn ticks start, past the folder names, so a tick stands under its bell */off=sm?12:316,X=t=>off+(t-t0)/Math.max(1,t1-t0)*(cw-off-12-(sm?0:340)),wd=sm?cw:cw-340;
 const M=D.M(sm?'narrow':'wide'),svg=sv('svg',{width:wd,height:70,'aria-hidden':'true',style:'overflow:visible'}),mx=Math.max(1,...d.turns.map(t=>t.files.length));
 /* bells as wide as the drawing allows, so a long hair with three turns keeps soft swells, not points (round 4) *//* round 5: turns closer than a bell's width make one bell, at their middle, as strong as the strongest: overlapping bells
    summed to a flat top with shoulders (THEME 1) */const sp9=Math.max(7,Math.min(22,(X(t1)-X(t0))/Math.max(1,d.turns.length)/4));
 svg.append(...D.strand(X(t0),X(t1),40,d.who,{M,hair:3.4,sw:3.4,work:[{a:X(t0),b:X(t1),xs:bellsOf(d.turns.filter(t=>t.files.length).map(t=>[X(t.at),.6+.4*t.files.length/mx]),sp9*2.6)}],amp:12,spread:sp9,ramp:.01}).els);
 const ax=h('div',{cls:'th9ax'},h('span',{cls:'hr'},hm(t0)),h('span',{cls:'hr e'},d.end?(hm(t1)===hm(t0)?'':hm(t1)):'now'));ax.lastChild.style.left=X(t1)+'px';ax.firstChild.style.left=X(t0)+'px';
 const draw9=h('div',{cls:'th9d'},ax,svg);draw9.style.width=wd+'px';
 /* the rows by folder, at most 12; each opens into its files */
 const firstAt=new Map;for(const t of d.turns)for(const p of t.files)if(!firstAt.has(p))firstAt.set(p,t.at);const rr=R.rows([...firstAt].map(([path,at])=>({path,at})),12),rows=[...rr.rows.map(r=>({...r,key:r.dir+(r.own?'/.':'')}))];
 if(rr.sweep)rows.push({key:'*sweep',words:`${rr.sweep.name} in ${rr.sweep.folders} folders`,files:rr.sweep.files.map(x=>x.path),n:rr.sweep.files.length,dir:''});
 if(rr.shared.length)rows.push({key:'*shared',words:`${plural(rr.shared.length,'file')} many people change`,files:rr.shared,n:rr.shared.length,dir:'',shared:1});
 const big=rows.filter(r=>r.key[0]!=='*').sort((a,b)=>b.n-a.n),ones=rows.filter(r=>r.n===1&&r.key[0]!=='*'),dirs=new Set(all.map(R.folder)).size;
 const ovs=(sx?.overlaps||[]).filter(o=>o.session),mine=(sx?.near||[]);
 /* your files said once: "a and b, which you changed Sun 13 Dec" when the day is the same, never the clause twice */
 const sameDay=mine.length>1&&when(mine[0].mine_at)===when(mine[1].mine_at);
 /* round 5: the owner's rule first (other sessions of today, yours among them, that changed one of these files), then a
    file you changed lately; never "one file each", which is not a reason */
 const fk=p=>h('button',{cls:'tk',type:'button',title:p,on:e=>{e?.preventDefault?.();const r=rr.rows.find(r=>r.files.includes(p));TH.open=r?r.dir+(r.own?'/.':''):null;TH.file=p;TH.scrolled=0;C.redraw()}},fname(p));
 const lookT=(d.look||[]).slice(0,2).map(e=>[...e.files.slice(0,2).flatMap((f,i)=>[i?' and ':'',fk(f)]),e.files.length>2?` and ${e.files.length-2} more`:'',`, which ${e.person===me?'your':e.person+'\u2019s'} ${e.label} ${e.live?'is changing':'changed'} too today`]);
 const lat=mine.filter(n=>!(d.look||[]).some(e=>e.files.includes(n.path)));
 const look=[...lookT,...(lat.length?[[...lat.slice(0,2).flatMap((n,i)=>[i?' and ':'',fk(n.path)]),lat.length>2?` and ${lat.length-2} more`:'',`, which you changed ${when(lat[0].mine_at)}`]]:[])];
 const say=h('div',{cls:'vs9'},h('p',{},`${plural(all.length,'file')} in ${plural(dirs,'folder')}`,...(big.length?[', most in ',mono(big[0].words),` (${big[0].n})`,...(big[1]&&big[1].n>1?[' and ',mono(big[1].words),` (${big[1].n})`]:[]),'.']:['.'])),h('p',{cls:'g9'},...(look.length?[h('b',{},'Look first: '),...look.flatMap((x,i)=>[i?'; ':'',...x])]:['No other session of today changed one of these files in a turn of 40 files or fewer, and none is a file you changed']),'.'));
 const tick=(t,n)=>{const e=h('i',{cls:'tk9'});e.style.left=X(t)+'px';e.style.height=Math.min(15,5+2.3*Math.sqrt(n))+'px';e.style.background=col(d.who);return e};
 const list9=h('div',{cls:'th9r'},rows.map(r=>{const op=TH.open===r.key,turns=d.turns.filter(t=>t.files.some(p=>r.files.includes(p)));
  const row=h('div',{cls:'th9row'+(op?' open':'')},h('button',{cls:'th9n','aria-expanded':String(op),title:r.dir?r.dir+'/':'',on:()=>{TH.open=op?null:r.key;C.redraw()}},...rowW(r)),
   h('div',{cls:'th9t'},turns.map(t=>tick(t.at,t.files.filter(p=>r.files.includes(p)).length))),
   r.key[0]!=='*'?h('button',{cls:'lnk th9f',on:()=>P9.openFolder(d.repo,r.dir)},'The folder\u2019s page'):null);
  const out=[row];if(op)out.push(h('ul',{cls:'th9files'},r.files.map(p=>{const at=Math.max(...d.turns.filter(t=>t.files.includes(p)).map(t=>t.at));return h('li',{cls:p===TH.file?'hit':''},h('span',{cls:'mono'},p.split('/').slice(-2,-1)[0]?'\u2026/'+p.split('/').slice(-2,-1)[0]+'/':'',h('b',{},base(p))),h('small',{},`changed ${hm(at)}`))})));return out}));
 /* under 5 files (FAULTS2 16): no folder sentence; each file is a row with the times it was changed, its ticks under the
    strand's bells, and its folder's page */
 if(all.length<5){const at=p=>d.turns.filter(t=>t.files.includes(p)).map(t=>t.at),lk5=look.filter(x=>!/^One file/.test(String(x[0])));
  const say5=h('div',{cls:'vs9'},h('p',{},'Changed ',...all.flatMap((p,i)=>[i?(i===all.length-1?' and ':', '):'',mono(base(p)),` at ${list(at(p).map(hm))}`]),'.'),lk5.length?h('p',{cls:'g9'},'Look first: ',...lk5.flatMap((x,i)=>[i?'. ':'',...x]),'.'):null);
  const rows5=h('div',{cls:'th9r'},all.map(p=>h('div',{cls:'th9row'},h('span',{cls:'th9n'},h('span',{cls:'v9w',title:p},h('span',{},R.say(R.folder(p))),h('wbr'),h('b',{},base(p)))),h('div',{cls:'th9t'},at(p).map(t=>tick(t,1))),h('button',{cls:'lnk th9f',on:()=>P9.openFolder(d.repo,R.folder(p))},'The folder\u2019s page'))));
  m.replaceChildren(h('div',{cls:'th9w'},head,draw9,say5,rows5));return}
 m.replaceChildren(h('div',{cls:'th9w'},head,draw9,say,list9));if(TH.file){const e=m.querySelector('li.hit');if(e&&!TH.scrolled){TH.scrolled=1;e.scrollIntoView({block:'center'})}}}};

/* ---------- a teammate's session one is not in, on the session's own screen ----------
   What Huddle knows of it from the team's day, in the place its turns would stand: whose strand, from when to when, a swell
   where the agent worked, and each file it changed with a mark at the minute it did. Drawn at once from the day; the minutes
   of the files come a moment later (GET /api/theirs) and move nothing. */
const TS=new Map;/* session -> {at, d}: read again when the session moved */
const theirs9=s=>{const k=s.last_at||s.end||0,c=TS.get(s.id);if(!c||c.k!==k){const o={k,d:c?.d||null};TS.set(s.id,o);get('theirs',{session:s.id}).then(d=>{if(d&&!d.error){o.d=d;C.redraw()}})}return TS.get(s.id).d};
/* a live session's strand while nothing was asked: a thread from its start, a band only at now */
P9.swell=(x0,x1,y,p)=>{const f=x1-Math.min(150,(x1-x0)*.35),m=f+52,e=x1-11;return sv('path',{d:`M${x0+2} ${y-2}H${f}C${f+26} ${y-2} ${m-26} ${y-11} ${m} ${y-11}H${e}A11 11 0 0 1 ${e} ${y+11}H${m}C${m-26} ${y+11} ${f+26} ${y+2} ${f} ${y+2}H${x0+2}A2 2 0 0 1 ${x0+2} ${y-2}Z`,style:`fill:${col(p)}`})};
P9.outside=(s,{w,g,host,own,note,live,sm})=>{const d=own?null:theirs9(s),/* their computer is away: what it did until then, broken off, and nothing moves on it until it is back */away=!s.end&&!live&&s.online===false&&!own,t0=s.start,t1=Math.max(t0+MIN,s.end||Date.now()),run=!s.end&&t1>=Date.now()-2000;
 const x0=sm?0:g,x1=w-(sm?2:own?10:74)/* (the last times stand in a column of their own, past every mark) */,X=t=>x0+(Math.min(Math.max(t,t0),t1)-t0)/(t1-t0)*(x1-x0),y=30,M=D.M(sm?'narrow':'wide');
 const wk=(s.minutes||[]).map(([m])=>X(t0+m*MIN)),svg=sv('svg',{width:w,height:60,'aria-hidden':'true',style:'overflow:visible'});
 if(live&&!(s.minutes||[]).some(([m])=>m>0)&&x1-x0>200)svg.append(P9.swell(x0,x1,y,host));else if(live)svg.append(D.band(x0+11,x1-11,y,host,{M,w:22}));
 else if(away){const xl=Math.min(x1-46,Math.max(x0+8,X(s.last_at||t0)));svg.append(...D.strand(x0,xl,y,host,{M,hair:3.4,sw:3.4,work:[{a:x0,b:xl,xs:bellsOf(wk.map(x=>[Math.min(x,xl),.9]),44)}],amp:12,spread:18,ramp:.01}).els,sv('circle',{cx:xl+3,cy:y,r:3.5,style:`fill:${col(host)}`}),sv('path',{d:`M${xl+14} ${y}H${x1-14}`,style:'fill:none;stroke:var(--bar)','stroke-width':1.5,'stroke-dasharray':'.1 7','stroke-linecap':'round'}),sv('circle',{cx:x1-5,cy:y,r:5,opacity:.45,style:`fill:none;stroke:${col(host)}`,'stroke-width':2.5}))}
 else svg.append(...D.strand(x0,x1,y,host,{M,hair:3.4,sw:3.4,work:[{a:x0,b:x1,xs:bellsOf(wk.map(x=>[x,.9]),44)}],amp:12,spread:18,ramp:.01}).els);
 const nm=h('b',{cls:'ou9n'},own?'You':host),h0=h('span',{cls:'hr'},hm(t0)),h1=h('span',{cls:'hr e'},run?'now':hm(t1));h0.style.left=x0+'px';h1.style.right=w-x1+'px';
 const draw=h('div',{cls:'ou9d'},sm?null:nm,h0,h1,svg);draw.style.height='60px';
 /* each file: when, as far as it is known; else its name alone */
 const at=new Map;for(const t of d?.turns||[])t.files.forEach((p,i)=>{if(!at.has(p))at.set(p,[]);at.get(p).push(t.ats?.[i]??t.last??t.at)});
 const all=at.size?[...at.keys()]:(s.files||[]).slice(),marks=(ps,n)=>{const l=[...new Set(ps.flatMap(p=>at.get(p)||[]))].sort((a,b)=>a-b);return[h('div',{cls:'ou9t'},l.map(t=>{const e=h('i',{cls:'tk9'});e.style.left=X(t)-x0+'px';e.style.background=col(host);return e})),h('small',{cls:'ou9w'},l.length?hm(l[l.length-1]):'')]};
 const row=(name,ps,title,on)=>{const e=h('div',{cls:'ou9r'},on?h('button',{cls:'ou9f',title,on},name):h('div',{cls:'ou9f',title},name),...marks(ps));e.style.gridTemplateColumns=sm?'minmax(0,1fr) auto':`${x0-14}px ${x1-x0}px 1fr`;return e};
 let rows;if(all.length<=12)rows=all.map(p=>row([h('span',{},...slb(R.folder(p)?R.folder(p)+'/':'')),h('b',{},...slb(base(p)))],[p],p));
 else{const rr=R.rows(all.map(p=>({path:p,at:(at.get(p)||[0])[0]})),10);rows=rr.rows.map(r=>row([h('b',{},...slb(R.say(r.dir))),h('span',{},plural(r.n,'file'))],r.files,r.dir,s.repo?()=>P9.openFolder(s.repo,r.dir):null));
  const rest=[...rr.shared,...(rr.sweep?.files||[]).map(x=>x.path)];if(rest.length)rows.push(row([h('b',{},plural(rest.length,'more file'))],rest,''))}
 return h('div',{cls:'ou9'+(sm?' sm9':'')},note?h('p',{cls:'said'},note):null,draw,rows.length?h('div',{cls:'ou9l'},rows):own?null:h('p',{cls:'ou9no'},s.end?'It changed no file.':'No file changed yet.'))};

/* ---------- a folder's page ---------- */
const FO={d:null};
P9.openFolder=(repo,dir,word)=>{if(S9.findOn)closeFind(false);FO.pastAll=false;FO.whoAll=false;FO.kidsAll=false;FO.d=null;FO.repo=repo;FO.dir=dir;FO.word=word||null;HUD.nav.place('folder');
 const dirs=word?word.folders.map(f=>f.dir):[dir];Promise.all(dirs.map(x=>get('folder',{repo,dir:x}))).then(ds=>{FO.d=ds.some(x=>!x)?{old:1}:ds;C.redraw()})};
/* the project's name stays in the header on the two new places, and leads back to the day */
const keepHead=extra=>{const P=C.proj()[0],h1=$('h1');if(P){h1.hidden=false;h1.textContent=P.name}$('#where').replaceChildren(h('button',{cls:'lnk',on:()=>HUD.nav.project()},'Back to the day'),...(extra||[]))};
HUD.screens.folder={zoom:()=>'project',keep:()=>FO.repo!=null?{repo:FO.repo,dir:FO.dir,word:FO.word}:null,again:o=>P9.openFolder(o.repo,o.dir||'',o.word||null),head(){keepHead();if(busy())findBtn()},draw(){const m=$('#p9');m.className='fo9';const ds=FO.d;const W=$('#scroll').clientWidth,sm=W<900;
 const name=FO.dir.split('/').pop()||'the top';
 if(!ds){m.replaceChildren(h('div',{cls:'fo9w'},h('h1',{},name)));return}if(ds.old){m.replaceChildren(h('div',{cls:'fo9w'},h('h1',{},name),h('p',{cls:'fo9p'},`${FO.repo}: `,h('span',{cls:'mono'},(FO.dir||'the top')+'/')),h('p',{},'This Huddle is older than the page and keeps no page for a folder. ',h('button',{cls:'lnk',on:()=>HUD.nav.project()},'Back to the day'))));return}
 const d=ds[0],v=C.view(),repo=FO.repo,P=C.proj()[0],me=ME(),now=Date.now();
 /* the folder by its whole path: two folders of one name are two pages (LEAD3 1) */
 const up=FO.dir.includes('/')?FO.dir.slice(0,FO.dir.lastIndexOf('/')):'';
 const paths=h('p',{cls:'fo9p'},`${repo}: `,h('span',{cls:'mono'},(FO.dir||'the top')+'/'),FO.dir?['. ',h('button',{cls:'lnk',on:()=>P9.openFolder(repo,up)},`Up to ${up?up.split('/').pop()+'/':'the top'}`)]:null);
 /* today: the sessions that changed a file here, counted as near counts them (turns of 40 files or fewer, no common ground) */
 const ss=d.today.map(x=>({s:v.sessions.find(s=>s.id===x.id),here:x.here,all:x.all||x.here.length})).filter(x=>x.s).sort((a,b)=>(!!a.s.end-!!b.s.end)||(a.s.person===me?-1:b.s.person===me?1:0)||a.s.start-b.s.start);
 const open=ss.filter(x=>!x.s.end),byP=new Map;for(const x of open){const k=x.s.person===me?'you':x.s.person;if(!byP.has(k))byP.set(k,[]);byP.get(k).push(x.s)}
 const ord=[...byP].sort((a,b)=>(a[0]==='you'?-1:b[0]==='you'?1:0));
 const lead=h('p',{cls:'fo9o'},open.length?['Open here now: ',...ord.flatMap(([p,l],i)=>[i?(i===ord.length-1?' and ':', '):'',h('b',{},p),` (${l.map(s=>s.label).join(', ')})`]),'.',
   d.wide&&ord.length>1?h('span',{cls:'fo9g9'},` This folder holds more than a quarter of what changed lately, so working in it together is not called near; its folders are.`):null]
  :ss.length?'Nobody\u2019s session is open here now.':'No agent changed a file here today.');
 /* while you were away (LEAD3 7): one sentence, since when, who changed what of yours here, a way in */
 let awayP=null;if(d.away){const a=d.away,ppl=a.people,yours=ppl.reduce((n,e)=>n+e.yours.length,0),all=new Set(ppl.flatMap(e=>e.files)).size;
  awayP=h('p',{cls:'fo9a'},ppl.length?[`Since you left ${date(a.since)} ${hm(a.since)}, `,...ppl.slice(0,3).flatMap((e,i)=>[i?(i===ppl.length-1?' and ':', '):'',h('button',{cls:'lnk',on:()=>P9.openTheirs({id:e.session})},e.who)]),ppl.length>3?` and ${ppl.length-3===1?'1 other':(ppl.length-3)+' others'}`:'',` changed ${plural(all,'file')} here`,yours?`, ${yours===all?(all===1?'it yours':'all of them yours'):`${yours} of them yours`}`:', none of them yours','.']:`Since you left ${date(a.since)} ${hm(a.since)}, no teammate\u2019s agent changed a file here.`)}
 /* the clock runs from the first of the sessions open now or ended in the last six hours; an older one stands under
    "Earlier today" in words, never as a row with no mark (FAULTS2 11) */
 const drawn=ss.filter(x=>!x.s.end||x.s.end>now-6*36e5),older=ss.filter(x=>!drawn.includes(x)),span=Math.max(/* places: twenty minutes at the least, as the day's own clock */20*MIN,now-(drawn.length?Math.min(...drawn.map(x=>x.s.start)):now)),t0=now-span-Math.max(2*MIN,span*.06),cw=(sm?W-32:W-56-380)-(sm?0:150),X=t=>8+(Math.max(t,t0)-t0)/(now-t0)*(cw-24);
 const M=D.M(sm?'narrow':'wide');
 const row=({s,here,all})=>{const svg=sv('svg',{width:cw,height:30,'aria-hidden':'true',style:'overflow:visible'});
   const a=X(s.start),b=X(s.end||now),bw=X(s.start+(s.bucket_ms||6e5))-X(s.start);if(s.person===me)svg.append(D.band(a+8,Math.max(a+12,b-8),15,s.person,{M,w:12}));else svg.append(...D.strand(a,Math.max(a+16,b),15,s.person,{M,hair:3.4,sw:3.4,work:[{a,b:Math.max(a+16,b),xs:(s.activity||[]).map(([k,c])=>[X(s.start+k*s.bucket_ms+s.bucket_ms/2),.8])}],amp:12,/* soft bells, as wide as a bucket allows (round 4: they read as diamonds) */spread:Math.max(7,Math.min(18,bw*.45)),ramp:.01}).els);
   const act=s.person===me?h('button',{cls:'k o s',on:()=>HUD.nav.session(s.id)},'Open'):s.end?h('small',{cls:'fo9e'},`Ended ${hm(s.end)}`):h('button',{cls:'k o s',on:()=>C.openSide?.({talk:s.id})},'Ask to join');
   /* the title stands over its strand's start, not at the page's edge (round 4) */const l9=h('div',{cls:'fo9l'},h('button',{cls:'nm9',on:()=>s.person===me?HUD.nav.session(s.id):P9.openTheirs(s)},s.label),h('small',{cls:'meta9'},`${s.agent==='codex'?'Codex':'Claude Code'} on ${s.person===me?'your':s.person+'\u2019s'} computer, changed `,h('span',{cls:'mono'},base(here[0])),all>1?` and ${all-1} more here`:' here'));/* round 5: as on the day, the title stands beside its strand's start, ending just left of it, at its height; only a
     strand that starts at the left has its title over its start */
   const d9=h('div',{cls:'fo9d'},svg,act);if(!sm&&a>=300){l9.classList.add('late9');l9.style.width=a-14+'px';d9.prepend(l9);return h('div',{cls:'fo9s late9'},d9)}
   if(!sm)l9.style.marginLeft=Math.max(0,Math.min(a-8,cw-520))+'px';return h('div',{cls:'fo9s'},l9,d9)};
 /* round 5: the hours between, as the day's clock has them, not only the two ends */
 const ticks=[];if(drawn.length){const st=[1,2,5,10,15,30,60,120,180].find(m=>(X(t0+m*MIN)-X(t0))>=90)||240;let q=new Date(t0);q.setSeconds(0,0);q=Math.ceil(q.getTime()/(st*MIN))*st*MIN;for(;q<now;q+=st*MIN)if(X(q)-X(t0)>110&&X(now)-X(q)>70)ticks.push(q)}
 const ax=drawn.length?h('div',{cls:'fo9ax'},(e=>{e.style.left=X(t0)+'px';return e})(h('span',{cls:'hr'},hm(t0))),...ticks.map(q=>{const e=h('span',{cls:'hr'},hm(q));e.style.left=X(q)+'px';e.style.transform='translateX(-50%)';return e}),(e=>{e.style.left=X(now)+'px';return e})(h('span',{cls:'hr now9'},hm(now)))):null;
 const earlier=older.length?h('div',{cls:'fo9old'},h('h3',{},'Earlier today'),h('ul',{},older.map(({s,here,all})=>h('li',{},h('button',{cls:'lnk',on:()=>s.person===me?HUD.nav.session(s.id):P9.openTheirs(s)},s.label),`, ${s.person===me?'you':s.person}, ${s.start<midnight()?'from yesterday '+hm(s.start)+' to '+hm(s.end):hm(s.start)===hm(s.end)?hm(s.start):hm(s.start)+' to '+hm(s.end)}, ${plural(all,'file')} here`,...(()=>{const n=s.person!==me&&(s.near9||s.meet9?.[0]);if(!n)return[];const r=P9.nearLine(s)||P9.meetLine(s);return r?['. ',r]:[]})())))):null;
 const swept=d.swept?.length?h('p',{cls:'held9'},`Also through here, in changes of over 40 files (not near): ${list(d.swept.map(x=>`${x.who===me?'your':x.who+'\u2019s'} ${x.label} (${plural(x.n,'file')})`))}.`):null;
 const dd=t=>t>=midnight()?'today '+hm(t):t>=midnight()-DAY?'yesterday':date(t);
 /* round 4: the days held before today, so the page does not stop halfway: one line a session, the latest first */
 const pastL=(d.past||[]).filter(x=>!d.today.some(t=>t.id===x.id));
 /* round 5: eight, then the rest behind "and N more", never a list that stops with nothing said (34 sessions touched one folder) */
 const pastS=FO.pastAll?pastL:pastL.slice(0,8);
 const past=pastL.length?h('div',{cls:'fo9old fo9past'},h('h3',{},'Before today'),h('ul',{},pastS.map(x=>h('li',{},h('button',{cls:'lnk',on:()=>x.who===me?HUD.nav.session(x.id):P9.openTheirs({id:x.id})},x.label),`, ${x.who===me?'you':x.who}, ${dd(x.end)} ${hm(x.start)===hm(x.end)?hm(x.start):hm(x.start)+' to '+hm(x.end)}, ${plural(x.n,'file')} here`+(x.sweep?`, part of a ${x.nf}-file change`:'')))),
  pastL.length>8?h('p',{cls:'fa9m'},FO.pastAll?'':`and ${plural(pastL.length-8,'more session')}, back to ${date(Math.min(...pastL.map(x=>x.start)))}. `,h('button',{cls:'lnk',on:()=>{FO.pastAll=!FO.pastAll;C.redraw()}},FO.pastAll?'Fold them':'Show them')):null):null;
 const today=h('section',{cls:'fo9t'},h('h2',{},'Today'),ax,...drawn.map(row),earlier,swept,!ss.length&&!swept?h('p',{cls:'fo9none'},'Nothing today.'):null,past);
 /* who knows it (LEAD3 6): teammates first, latest first, each with what and when; git's regulars only when no teammate
    is known. Never an order by amount, never hours */
 const tm=d.lately.filter(e=>e.who!==me);
 const who=tm.length?(FO.whoAll?tm:tm.slice(0,5)).map(e=>h('li',{},h('b',{},e.who),h('span',{cls:'g9w'},`, ${e.label}, ${dd(e.at)}${e.live?', open now':''}${e.n>1?`, and ${e.n-1} earlier ${e.n-1===1?'session':'sessions'} here`:''}, `),h('button',{cls:'lnk',on:()=>C.openSide?.({w9:1,to:e.who})},'Write')))
  :(d.git||[]).slice(0,4).map(g=>h('li',{},h('b',{},g.who),h('span',{cls:'g9w'},`, in git ${dd(g.last)}${g.person?'':', not in this team'}`)));
 const owners=d.owners,docs=d.docs||[];
 const know=h('section',{cls:'fo9k'},h('h2',{},'Who knows it'),d.checkout?null:h('p',{},`${repo} is not checked out on this computer, so git and CODEOWNERS are not read.`),
  who.length?h('ul',{cls:'fo9who'},who):h('p',{},'No teammate\u2019s agent changed it in the days held, and nobody changed it twice in git in 90 days.'),
  tm.length>5?h('p',{cls:'held9'},FO.whoAll?'':`and ${plural(tm.length-5,'more teammate')}. `,h('button',{cls:'lnk',on:()=>{FO.whoAll=!FO.whoAll;C.redraw()}},FO.whoAll?'Fold them':'Show them')):null,
  h('p',{cls:'held9'},tm.length?'Teammates whose agents changed it, the latest first; not a change of over 40 files with only a few here.':'Nobody in the team changed it in the days held; these changed it in git in 90 days, the latest first.'),
  owners?h('p',{},`CODEOWNERS names ${owners}.`):null,heldLine(d.held));
 /* the way down: the folders right under this one where work was held, each its own page; the latest first. From the
    daemon's list (subs), else from what changed here today */
 const kids=(()=>{const ks=Array.isArray(d.kids)?d.kids:Array.isArray(d.subs)?d.subs:null;if(ks)return ks.map(k=>({dir:k.dir,n:k.n||0,last:k.at??k.last??null,who:k.who||k.people||[]}));const by=new Map,pre=FO.dir?FO.dir+'/':'';for(const x of d.today)for(const p of x.here){if(!p.startsWith(pre))continue;const rest=p.slice(pre.length),i=rest.indexOf('/');if(i<0)continue;const k=pre+rest.slice(0,i);const e=by.get(k)||{dir:k,n:0,files:new Set,last:0};e.files.add(p);by.set(k,e)}return[...by.values()].map(e=>({dir:e.dir,n:e.files.size,last:null}))})().sort((a,b)=>(b.last||0)-(a.last||0)||b.n-a.n);
 const down=kids.length?h('section',{cls:'fo9c fo9dn'},h('h2',{},'Folders in it'),h('ul',{},(FO.kidsAll?kids:kids.slice(0,8)).map(k=>h('li',{},h('button',{cls:'lnk mono',title:k.dir+'/',on:()=>P9.openFolder(repo,k.dir)},k.dir.split('/').pop()+'/'),h('span',{cls:'g9w'},`, ${plural(k.n,'file')} changed${(k.who||[]).length?' by '+list(k.who.map(w=>w===ME()?'you':w)):''}${k.last?', the latest '+dd(k.last):''}`)))),
  kids.length>8?h('p',{cls:'held9'},FO.kidsAll?'':`and ${plural(kids.length-8,'more folder')}. `,h('button',{cls:'lnk',on:()=>{FO.kidsAll=!FO.kidsAll;C.redraw()}},FO.kidsAll?'Fold them':'Show them')):null):null;
 const code=docs.length?h('section',{cls:'fo9c'},h('h2',{},'In the code'),h('p',{},docs.flatMap((p,i)=>[i?', ':'',h('span',{cls:'mono'},p)]))):null;
 const start=h('button',{cls:'k o',on:()=>{HUD.nav.project();setTimeout(()=>HUD.screens.day?.startHere?.(P),200)}},'Start a session here');
 m.replaceChildren(h('div',{cls:'fo9w'},h('h1',{},name),paths,awayP,lead,h('div',{cls:'fo9g'},today,h('aside',{cls:'fo9r'},know,down,code,h('div',{cls:'row9'},start)))))}};

/* ---------- Find ---------- */
const FIND={r:null,seq:0};
/* round 4: at a half-screen width the header has no room for a sixth word (it wrapped to a line of its own, where today's
   page keeps one line): Find then stands at the end of the day's line of people, and "/" opens it everywhere */
function findBtn(){if(!busy())return;const nav=$('#zoom');if(!nav)return;/* (narrow too: one Find, in the header, never a second among the people) */if(document.getElementById('find9'))return;const b=HUD.kit.ib('find','Find',openFind,{key:'hd:find9',keys:'/'});b.id='find9';b.classList.add('f9b');b.setAttribute('aria-keyshortcuts','/');nav.after(b)}
addEventListener('resize',()=>{if(busy())findBtn()});
function openFind(){S9.findOn=true;$('header').classList.add('finding9');let f=$('#find9f');if(!f){f=h('input',{id:'find9f',type:'search',placeholder:'A folder, a file, a person or a session','aria-label':'Find a folder, a file, a person or a session',autocomplete:'off',spellcheck:'false'});f.oninput=()=>{S9.find=f.value;S9.sel=0;S9.fall=null;ask();C.redraw()};f.onkeydown=keys;$('#zoom').after(f)}
 f.value=S9.find;f.hidden=false;f.focus();ask()}
function closeFind(back=true){S9.findOn=false;S9.find='';FIND.r=null;{const i=$('#zoom i');if(i){i.style.transition='none';requestAnimationFrame(()=>requestAnimationFrame(()=>i.style.transition=''))}}$('header').classList.remove('finding9');$('#find9f')?.remove();HUD.kit.leave($('#find9a'),'drop');$('#find9a')?.remove();if(back)$('#find9')?.focus();C.redraw()}
async function ask(){const q=S9.find.trim(),my=++FIND.seq;if(q.length<2){FIND.r=null;answers();return}const r=await get('find',{q});if(my!==FIND.seq)return;FIND.r=r||{folders:[],files:[],sessions:[],people:[],held:null,old:1};answers()}
const opens=[];
function answers(){let a=$('#find9a');const r=FIND.r;if(!S9.findOn||!r){a?.remove();return}if(!a){a=h('section',{id:'find9a','aria-label':'Answers',role:'listbox'});$('header').after(a);queueMicrotask(()=>HUD.kit.come(a))}opens.length=0;
 const q=S9.find.trim(),me=ME(),lim=t=>S9.fall?.has(t)?40:6,/* round 4: "and 34 more" opens them (up to 40), never grey words with no press */grp=(t,items,more)=>items.length?h('div',{cls:'fa9g'},h('h3',{},t),h('ul',{},items),more>0?h('p',{cls:'fa9m'},S9.fall?.has(t)?`and ${more} more: another word finds them.`:h('button',{cls:'lnk',on:()=>{(S9.fall??=new Set).add(t);answers()}},`and ${more} more`)):null):null;
 /* places: the daemon's true totals where it gives them (its lists are capped) */const tot=(k,len)=>Math.max(len,r[k+'_n']??len);
 const it=(go,...k)=>{const i=opens.push(go)-1;return h('li',{},h('button',{cls:'fa9i'+(i===S9.sel?' on':''),role:'option','aria-selected':String(i===S9.sel),on:go},...k))};
 const repo=C.view()?.sessions[0]?.repo||'';
 /* each folder its own answer, by its whole path: two folders of one name are two places (LEAD3 1) */const fs9=r.folders.flatMap(w=>w.folders||[w]);const fol=fs9.slice(0,lim('Folders')).map(f=>it(()=>{closeFind(false);P9.openFolder(f.repo,f.dir)},h('b',{},f.dir.split('/').pop()),' in ',h('span',{cls:'mono'},...slb(R.say(f.dir.split('/').slice(0,-1).join('/'),f.repo)))));
 let fl=r.files;const fileItems=fl.length>8?R.rows(fl.map(f=>({path:f.path,at:f.at})),5).rows.map(rw=>it(()=>{closeFind(false);P9.openFolder(repo,rw.dir)},h('b',{},plural(rw.n,'file')),` with ${q} in ${rw.n===1?'its':'their'} path `,...(rw.rest?[`in ${rw.rest} more folders of `,h('span',{cls:'mono'},...slb(R.say(rw.dir)))]:['in ',h('span',{cls:'mono'},...slb(rw.words.replace(/ itself$/,'')))]))):fl.slice(0,5).map(f=>it(()=>{closeFind(false);f.who===me?HUD.nav.session(f.session):P9.openTheirs({id:f.session},f.path)},h('b',{},base(f.path)),' in ',h('span',{cls:'mono'},...slb(R.say(R.folder(f.path)))),`, changed ${f.at>=midnight()?'today':f.at>=midnight()-DAY?'yesterday':date(f.at)} ${hm(f.at)} in ${f.who===me?'your':f.who+'\u2019s'} ${f.label}`));
 const ses=r.sessions.slice(0,lim('Sessions')).map(s=>it(()=>{closeFind(false);s.who===me&&C.view().sessions.some(x=>x.id===s.id)?HUD.nav.session(s.id):P9.openTheirs({id:s.id},s.file||undefined)},h('b',{},s.label),`, ${s.who===me?'you':s.who}, ${dayOf(s.start)} ${hm(s.start)}${s.end?(s.end-s.start>20*36e5?' to '+date(s.end)+' '+hm(s.end):hm(s.end)===hm(s.start)?'':' to '+hm(s.end)):', running'}`,s.n?[s.nfiles&&s.nfiles!==s.n?`, ${s.n} of its ${s.nfiles} files ${s.n===1?'has':'have'} ${q} in ${s.n===1?'its':'their'} path: `:s.n===1?`, 1 file, with ${q} in its path: `:`, ${plural(s.n,'file')}, all with ${q} in their path: `,h('span',{cls:'mono'},/* round 5: a long path breaks after a slash, never inside a name */...String(fromWord(s.file,q)).split(/(?<=\/)/).flatMap((x,i)=>i?[h('wbr'),x]:[x])),s.n>1?` and ${s.n-1} more`:'']:s.nfiles!=null?`, ${plural(s.nfiles,'file')} changed`:''));
 const ppl=r.people.slice(0,5).map(p=>it(()=>{closeFind(false);C.openSide?.({who:p})},h('b',{},p)));
 const none=!fol.length&&!fileItems.length&&!ses.length&&!ppl.length;
 const H=r.held;
 a.replaceChildren(...[none&&!r.old?h('p',{cls:'fa9n'},`No path or session name with ${list(words(q))} in what this computer holds. Huddle sees paths and session names, not what anyone wrote.`):null,grp('Folders',fol,tot('folders',fs9.length)-fol.length),grp('Files',fileItems,fl.length>8?tot('files',fl.length)-fl.length:tot('files',fl.length)-Math.min(5,fl.length)),grp('Sessions',ses,tot('sessions',r.sessions.length)-ses.length),grp('People',ppl,r.people.length-ppl.length),
  HUD.search?.more?.(q),r.old?h('p',{cls:'fa9h'},'This Huddle is older than the page and cannot search what it holds.'):H?.from?h('p',{cls:'fa9h'},`Searched paths and session names this computer holds: teammates\u2019 work from ${date(H.from)}, yours from ${date(C.view().me_since||H.from)}.${(H.away||[]).map(x=>` ${x.person}\u2019s computer is away since ${date(x.since)} ${hm(x.since)}.`).join('')}`):null].filter(Boolean));
 place()}
/* the answers stand in the page, under the header, from the page's left edge: no card, no shadow, the day pushed down */
function place(){const a=$('#find9a');if(!a)return;const hl=a.querySelector('.fa9h');if(hl&&innerWidth<560)a.prepend(hl)}
addEventListener('resize',place);
function keys(e){if(e.key==='Escape'){e.preventDefault();closeFind();return}if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(!opens.length)return;S9.sel=(S9.sel+(e.key==='ArrowDown'?1:-1)+opens.length)%opens.length;answers();$('#find9a .fa9i.on')?.scrollIntoView({block:'nearest'});return}if(e.key==='Enter'){e.preventDefault();opens[S9.sel]?.()}}
addEventListener('keydown',e=>{if(e.key==='/'&&!S9.findOn&&busy()&&!/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName||'')&&!document.activeElement?.isContentEditable){e.preventDefault();openFind()}
 else if(e.key==='Escape'&&!S9.findOn&&/^(folder|theirs)$/.test(HUD.nav.where()||'')){e.preventDefault();HUD.nav.project()}});
P9.head=()=>{if(busy())findBtn();else $('#find9')?.remove();if(busy())askAway()};
P9.findOn=()=>S9.findOn;P9.closeFind=closeFind;
/* round 5: while the Session or Turn scrolls under its sticky band, the band keeps a strip of page under it, so no line is cut in half */
{const sc=document.getElementById('scroll');if(sc)sc.addEventListener('scroll',()=>{const m=document.getElementById('map');if(m)m.classList.toggle('sc9',sc.scrollTop>40)},{passive:true})}
/* Team (5.8): one grey line at the left of its axis when the store or an away computer cuts a teammate's 14 days */
{const T=HUD.screens.team;if(T&&T.draw){const d0=T.draw;T.draw=function(...a){const r=d0.apply(this,a);try{const H=V()?.held,ax=document.querySelector('#p9 .tm-top');document.querySelector('#p9 .tmh9')?.remove();/* only where the team is older than what is held here: a team begun today has nothing before it. (Who is away stands on their own rows.) */if(H&&ax&&H.from>Date.now()-13.5*DAY&&H.from-(this.since?.()||H.from)>DAY){const l=heldLine({from:H.from});if(l){l.classList.add('tmh9');ax.after(l)}}}catch(e){}return r}}}
/* a teammate's session you are not in: its files, from its paths, on a busy project or when it changed more than 12 */
/* when this computer's holding of teammates' work starts, when that is within the 14 days kept (Team draws from there) */
P9.heldFrom=()=>{const H=V()?.held;return H?.from&&H.from>Date.now()-13.5*DAY?H.from:0};
P9.canTheirs=s=>!!V()?.busy&&(busy()||(s.nfiles9??(s.files||[]).length)>12);
P9.theirsLink=s=>P9.canTheirs(s)?[' ',h('button',{cls:'tk',on:()=>P9.openTheirs(s)},'The files it changed')]:null;
})();
