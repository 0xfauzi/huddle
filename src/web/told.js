/* Being told what is for you (docs/page.md, "Being told"). Huddle on this computer keeps what waits for its person
   (someone wrote to them, a session they may join runs, they are asked to approve, a guest suggests something or asks
   to join) and what happened that is theirs (the wheel given or taken back, a guest who came in, what became of a
   suggestion). This page hears it on its stream ({k:'foryou'}) and:
   - says in the tab how many things wait: "(2) Huddle", and an icon of the person's strand in their colour with one
     black bar while anything waits;
   - draws it at once where it belongs (the screens read Huddle again now, not at their next look);
   - has a screen reader say it once, in the words the computer's own notification uses, gathered (at most one line in
     five seconds: "bob wrote to you, three times"), unless the screen in view says it itself (the wheel, on the
     session's page);
   - tells Huddle where it is, whether it is in front, and which of what waits it draws in view now (each such thing
     carries its keys in data-fy), so that the computer's own notification does not repeat what this page shows
     (POST /api/front);
   - opened by a press on a notification, opens at the place it was about (boot.go), with the keyboard on what waits. */
'use strict';
{
const C=HUD.core,A=HUD.api,h=(...a)=>C.h(...a);
const T={waits:[],left:[],news:[]/* new and not read, waiting for nothing: work asked for that is finished or declined */,said:0,quiet:null,seen:false};HUD.told=T;

/* where this page is, in Huddle's words: team, project, or session:<id> */
function place(){const p=HUD.nav.where();if(p==='team')return'team';if(p==='sess')return'session:'+(HUD.screens.sess?.shownId?.()||'');if(p)return p;const s=HUD.nav.shown();return s?'session:'+s:'project'}
/* the keys of what waits that the screen draws in view now: what carries data-fy, shown, and within the window's height
   (a line that folds some away, "2 more wait for you", carries theirs too: it says they are there). `own` leaves out
   the header's line (pill), which stands for what the screen does not draw. */
function drawn(own){const out=new Set,H=innerHeight;for(const e of document.querySelectorAll('[data-fy]')){if(own&&e.closest('#waits'))continue;const r=e.getBoundingClientRect();/* what the session page's own column draws counts as shown, scrolled out of view or not (the column is the place for it) */const col9=!!e.closest('#todo');if(!r.width&&!r.height||!col9&&(r.bottom<=0||r.top>=H))continue;/* what is dimmed or faded out (an open panel steps the day back) is not shown: what waits there is in the line, or its count. An entrance (an animation running) counts as shown: the line is read again each second */{let o=1;for(let a=e;a&&a!==document.body;a=a.parentElement)if(!a.getAnimations?.().length)o*=+getComputedStyle(a).opacity;if(o<.5)continue}for(const k of e.dataset.fy.split(' '))if(k)out.add(k)}
 /* a session's own page draws what its agent asks of its host and what guests suggest there (follow.js) */
 const pl=place();if(pl.startsWith('session:'))for(const w of C.view()?.waiting||[])if(w.session===pl.slice(8)&&/^(permission|suggestion|hosted)$/.test(w.kind))out.add(`${w.kind==='hosted'?'suggestion':w.kind}:${w.id}`);
 /* and who asks it for the wheel (wheel.js); and the same requests and suggestions as this page is told of them, a second before the day is read again: the line in the header came and went for what the page already showed */
 if(pl.startsWith('session:'))for(const t of all())if(/^(drive-ask|longer-ask|permission|suggestion)$/.test(t.kind)&&sidOf(t)===pl.slice(8))out.add(t.key);
 /* and, to one who may join it, its Join (the right column's first words) */
 if(pl.startsWith('session:')&&document.querySelector('#next,#todo'))out.add('join:'+pl.slice(8));
 return[...out].sort()}
let sent='',sentAt=0;
let pillAt=null;/* the place whose header the line of what waits was last drawn on */
function front(force){const f=document.visibilityState==='visible'&&document.hasFocus(),ks=f?drawn():[],k=f+' '+place()+' '+ks.join(' ');if(!force&&k===sent&&Date.now()-sentAt<30000)return;sent=k;sentAt=Date.now();A.front(f,place(),ks).catch(()=>{sent=''})}
T.front=()=>front(true);setInterval(front,1000);addEventListener('focus',()=>front());addEventListener('blur',()=>front());addEventListener('scroll',()=>setTimeout(front,150),{passive:true});document.addEventListener('visibilitychange',()=>front());addEventListener('pagehide',()=>{try{A.front(false,place(),[])}catch(e){}});

/* the tab: how many things wait, in its title; in its icon, the person's strand in their colour, and one bar while
   anything waits (web/foryou.rs, icon) */
let inkOf='',ink='';
function myInk(){const me=HUD.boot?.me,c=me?C.col(me):'',dark=matchMedia('(prefers-color-scheme: dark)').matches,k=c+dark;if(k===inkOf)return ink;inkOf=k;const e=document.createElement('i');e.style.color=c;document.body.append(e);const m=getComputedStyle(e).color.match(/[\d.]+/g);e.remove();ink=me&&m?m.slice(0,3).map(x=>Math.round(+x).toString(16).padStart(2,'0')).join(''):'';return ink}
/* what someone wrote to this person waits as one thing per writer, as Team draws it and the notification says it ("bob wrote to you, three times") */
/* (an answer is one thing and a plain message another: "bob answered you" never counts what bob only wrote) */
const gkey=t=>t.kind==='message'?'m:'+(t.from||t.title)+(/ answered you/.test(t.title||'')?':a':''):t.key;
const groups=ws=>{const m=new Map;for(const t of ws){const k=gkey(t);m.set(k,(m.get(k)||0)+1)}return m};
/* (a computer taken out of its team, or no team yet: nothing waits for its person here, whatever was heard before) */
const teamless=()=>!!HUD.state&&!HUD.state.team;
/* what waits, with the knocks of the room (room.js): a knock is one thing that waits, as a message is */
/* (a session one may join because a knock brought the right is the knock: said once) */
const all=()=>{const k=teamless()?[]:HUD.room?.told?.()||[],ks=new Set(k.map(x=>x.session));return[...T.waits.filter(t=>!(t.kind==='join'&&ks.has(t.session))),...k]};
function tab(){const n=teamless()?0:groups(all()).size;if(teamless())T.waits=T.news=[];document.title=n?`(${n}) Huddle`:'Huddle';const k=Math.min(n,3),c=myInk();for(let i=0;i<4;i++){const l=document.getElementById('ic'+i);if(!l)continue;const was=l.getAttribute('href'),u=was.replace(/icon-\d(-[0-9a-f]{6})?\.svg$/,`icon-${i}${c?'-'+c:''}.svg`);if(u!==was)l.setAttribute('href',u);/* the one icon in use; the others are not loaded */if(l.getAttribute('rel')!==(i===k?'icon':'x-off'))l.setAttribute('rel',i===k?'icon':'x-off')}}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change',tab);

/* what the screen in view says itself: the wheel, on the session's own page (follow.js) */
const saysItself=t=>t.kind==='wheel'&&document.visibilityState==='visible'&&t.places.includes(place());

/* numbers in words, as the computer's own notification says them */
const NW=['no','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'];
const nw=n=>NW[n]??String(n),Nw=n=>{const w=nw(n);return w[0].toUpperCase()+w.slice(1)};
/* one line for what came: the same words from the same teammate once, with how many times */
function line(q){const g=[];for(const t of q){const x=g.find(x=>x.title===t.title);if(x){x.n++;x.last=t}else g.push({title:t.title,n:1,last:t})}
 if(g.length===1)return g[0].n===1?`${g[0].title}.${g[0].last.body?' '+g[0].last.body:''}`:`${g[0].title}, ${nw(g[0].n)} times.`;
 const rest=g.slice(3).reduce((s,x)=>s+x.n,0);return`${Nw(q.length)} things for you. ${g.slice(0,3).map(x=>x.n>1?`${x.title}, ${nw(x.n)} times`:x.title).join('. ')}.${rest?` And ${nw(rest)} more.`:''}`}
/* what was said of things that wait: once none of them waits any more (answered, seen), the words leave the screen
   reader's line too, so that it never reads one as still waiting */
let saidOf=null;
/* at most one line in five seconds: what comes meanwhile is gathered into the next, and what was answered meanwhile
   is not said. The same words said twice in the last minute (one teammate writing again and again) wait a minute
   after the last line, as the computer's own notification gathers them (foryou.rs, BUSY_GAP) */
const GAP=5000,AGAIN=60000;let srAt=-AGAIN,srQ=[],srT=0,srLog=[];
function sr(q){srQ.push(...q);if(srT)return;const t0=Date.now();srLog=srLog.filter(x=>t0-x.at<AGAIN);
 const again=srQ.every(t=>srLog.filter(x=>x.titles.includes(t.title)).length>=2);
 srT=setTimeout(()=>{srT=0;spoke=T.said;const now=srQ.filter(t=>!t.waits||T.waits.some(w=>w.key===t.key));srQ=[];if(!now.length)return;srAt=Date.now();srLog.push({at:srAt,titles:now.map(t=>t.title)});const said=line(now);C.say(said);saidOf=now.every(t=>t.waits)?{keys:now.map(t=>t.key),said}:null},Math.max(0,srAt+(again?AGAIN:GAP)-t0))}

/* WHAT HAPPENED ONCE (who came in, the wheel, what became of a suggestion) is told to the pages open then. A page loaded
   again, or whose link to Huddle broke, asks for what was told meanwhile: the number of the last one a page of this tab
   said goes with what a reload comes back to (page.js, API.keep), and counts for a minute. What waits needs none of it:
   a page opened says what waits. */
let spoke=0,known9=false;{const l=HUD.boot?.again?.told;if(l&&Number.isInteger(l.seq)&&Date.now()-l.at<60000){T.said=spoke=l.seq;known9=true}}
T.kept=()=>({seq:spoke,at:Date.now()});
const named9=L=>(L||[]).map(t=>t.named?{...t,title:t.named}:t);
/* where the screen in view draws it, its words are there to read: the title is said, not the words again */
const words9=L=>{const here=t=>document.visibilityState==='visible'&&t.places.includes(place());
 return L.filter(t=>!saysItself(t)).map(t=>here(t)?{...t,body:t.kind==='join'?'It waits for you to join.':''}:t.kind==='join'?{...t,body:'It runs now and waits for you to join.'}:t)};
const missed9=async(from,first,had)=>{const r=await A.foryou(from).catch(()=>null);if(!r)return;
 /* (what came on the stream meanwhile has a later number, and is said from there) */const L=words9(named9(r.new).filter(t=>t.seq<=T.said&&!had.has(t.seq)&&!(first&&t.waits)));
 if(L.length)sr(L);else if(!srT)spoke=T.said};

T.got=m=>{
 /* on the page a thing may be named by more than the computer's own screen says (the task's title) */const nm=named9;m={...m,waits:nm(m.waits),new:nm(m.new)};T.left=m.waits.filter(t=>t.left)/* a session one left oneself: its row offers the way back, and it waits nowhere */;T.waits=m.waits.filter(t=>!t.left);T.news=nm(m.news);T.quiet=m.quiet_until||null;tab();/* the header's line first: Huddle then hears it is drawn */pill();
 if(saidOf&&!T.waits.some(w=>saidOf.keys.includes(w.key))){const el=document.getElementById('tell');if(el&&el.textContent.includes(saidOf.said.slice(0,40)))el.textContent='';saidOf=null}
 /* (Huddle started again counts from one again) */if((m.seq||0)<T.said)T.said=spoke=0;
 const fresh=(m.new||[]).filter(t=>t.seq>T.said),from=T.said,first=!T.heard,gap=(known9||!first)&&(m.seq||0)-from>fresh.length;T.said=Math.max(T.said,m.seq||0);
 if(gap)missed9(from,first,new Set(fresh.map(t=>t.seq)));
 /* a page opened, or loaded again, says once what waits now: what was said on the page before is not lost with it */
 if(!T.heard){T.heard=true;for(const t of T.waits)if(!fresh.some(x=>x.key===t.key))fresh.push(t)}
 const say=words9(fresh);if(say.length)sr(say);else if(!gap&&!srT)spoke=T.said;
 /* drawn at once: the screen in view reads Huddle again now; then Huddle hears what it draws */
 C.refetch(0);HUD.screens[HUD.nav.where()]?.refresh?.();for(const ms of[300,800,1100])setTimeout(()=>front(true),ms)
};

/* what waits for this person to join, for the screens that list what waits (team.js, page.js) */
T.joins=()=>T.waits.filter(t=>t.kind==='join');
T.joinOf=sid=>[...T.waits,...T.left].find(t=>t.kind==='join'&&t.session===sid);
T.join=async t=>{C.say(`Asking to join ${t.label||'the session'}\u2026`);try{const r=await A.joinSession(t.from,t.label||t.session);if(r.joined&&!r.joined.joined){C.say(`Not joined: ${r.joined.why||'no reason given'}.`);return}C.say(`You joined ${t.label||'the session'}.`);HUD.nav.session(t.session)}catch(e){C.say(e.message)}};

/* opened by a press on a notification: at the place it was about, the keyboard on the button of what it was about
   (else of the first thing that waits there), once the screen has drawn it */
T.boot=g0=>{if(!g0)return;const[go,key]=String(g0).split(' ');if(go==='team')HUD.nav.place('team');else if(go==='project')HUD.nav.project();else if(go.startsWith('project:'))HUD.nav.project(go.slice(8));else if(go.startsWith('session:'))HUD.nav.session(go.slice(8));keyOn(key)};
function keyOn(key){let n=0;const put=()=>{const L=key?[...document.querySelectorAll('[data-fy]')].filter(e=>!e.closest('#waits')&&e.dataset.fy.split(' ').includes(key)):[],at=L[0];if(at)at.scrollIntoView?.({block:'nearest'});/* its main step (a pill: Answer, Let in, Look at it), not a link in its words *//* never one that sends an answer by itself (Yes, Later, No): Answer beside them opens the field */const pick=e=>e&&(e.querySelector('.qa9 [data-k*=":ans:"]:not([disabled])')||e.querySelector('button.k:not([disabled])')||e.querySelector('button:not([disabled])'));const b=(at||n>=8)&&(pick(at)||document.querySelector('[data-fy]:not(#waits *) button.k:not([disabled])')||document.querySelector('[data-fy]:not(#waits *) button:not([disabled])'));if(b){b.focus();/* a screen that puts the keyboard at its start once drawn does not take it from here */setTimeout(()=>{const a=document.activeElement;if(b.isConnected){if(a!==b&&!b.closest('#waits'))b.focus()}else if((!a||a===document.body)&&++n<20)put()/* (drawn anew meanwhile, as when what it reads has just come: the button that stands there now) */},700);return}if(++n<20)setTimeout(put,250)};setTimeout(put,300)}

/* WHAT WAITS, ON EVERY SCREEN: Team, Project, Session, Turn, File, and with any panel open. Where the screen in view does
   not draw a thing that waits in sight (a session's page, a panel over the day, a row scrolled away), one line in the
   header says it, in the words of the computer's own notification, with the day where it came on another, and goes
   where it is answered. Asked to approve with a deadline comes first and says until when; someone asking to join has
   Let them watch it beside it. Never more than one line: the rest are counted. It takes no room of the page's own. */
const RANK=['approval','permission','asks','drive-ask','longer-ask','knock','join','task','suggestion','held','answer','message'];
const rank=t=>{const i=RANK.indexOf(t.kind);return i<0?9:i};
const sidOf=t=>t.session||(t.places||[]).find(p=>p.startsWith('session:'))?.slice(8)||null;
/* a time as a person says it: today the clock, else the day too ("yesterday at 18:48") */
T.when=ms=>HUD.draw?.when?HUD.draw.when(ms):C.hm(ms);
const dayOf=t=>/ (yesterday|on [A-Z0-9]\w*) /.test(t.title||'')?'':`, ${T.when(t.at)}`;
function go(t){const sid=sidOf(t);
 if(sid&&/^(approval|asks|join|held)$/.test(t.kind)&&HUD.nav.wait){HUD.nav.wait(sid);keyOn(t.key);return}
 /* a request to approve is answered on the project day, where its window opens */
 if(t.kind==='approval'){HUD.nav.project();keyOn(t.key);return}
 /* work asked of the person: at its row, on its project's day (tasks.js) */
 if(t.kind==='task'||t.kind==='answer'){HUD.nav.project(t.label);keyOn(t.key);return}
 T.boot(`${t.go||'team'} ${t.key}`)}
T.go=go;
let pillKey='';
let goT=0;
/* a row that stood in sight a moment ago and is drawn no more, on the same screen, was answered there: Huddle's own list of
   what waits follows a second later, and the line does not say it once more meanwhile */
const SEEN=new Map;const went=seen=>{const t=Date.now(),at=()=>place()+'|'+(C.$('#proj')?.dataset.p||'')+'|'+!!C.side?.(),w=at();for(const k of seen)SEEN.set(k,{t,w});
 return k=>{const x=SEEN.get(k);return!!x&&t-x.t<2600&&x.w===w&&![...document.querySelectorAll('[data-fy]')].some(e=>!e.closest('#waits')&&e.dataset.fy.split(' ').includes(k))}};
let T9='';
/* what stood in sight as Find was opened is still known to the person: the line does not come for it while they search, which
   moved the field under their fingers. What arrives meanwhile still shows. */
let stood=new Set();
function pill(sure){const b=document.getElementById('waits');if(!b)return;
 const on=HUD.boot?.me&&!(HUD.nav.where?.()==="start"),seen=new Set(on?drawn(true):[]),finding=!!document.querySelector('header.finding9');if(finding)for(const k of stood)seen.add(k);else stood=new Set(seen);
 const gone=went(seen),out=on?[...all(),...T.news].filter(t=>!seen.has(t.key)&&!gone(t.key)).sort((a,c)=>rank(a)-rank(c)||(a.kind==='message'?c.at-a.at:a.at-c.at)):[];
 if(!b.hidden&&out.length)pillAt=place();
 if(!out.length){if(!b.hidden){/* a row that only passes through the screen as things glide to their place takes nothing off the line */const to=place();if(sure!==true&&(to===pillAt||pillAt==null)){if(!goT)goT=setTimeout(()=>{goT=0;pill(true)},270);return}/* (another place draws it itself: the line goes with the place it stood on) */HUD.kit?.leave?.(b,to!==pillAt?'fade':'drop',to!==pillAt?120:160);b.hidden=true;b.replaceChildren();b.removeAttribute('data-fy');pillKey=T9=''}return}
 const G=groups(out),t=out[0],n1=G.get(gkey(t)),more=G.size-1,dl=t.until?`, answer by ${C.hm(t.until)}`:'',words=`${t.title}${n1>1?`, ${nw(n1)} times`:''}${dl||dayOf(t)}`;
 const let9=t.kind==='asks'&&t.session&&HUD.screens.write?.letIn?.(t.from,t.session),k=[words,more,let9?.dataset?.k||'',let9?.textContent||''].join('|');
 if(k===pillKey&&!b.hidden)return;
 /* the keyboard on a control of the line stays on it when the line is drawn again */
 const a=document.activeElement,had=b.contains(a)?(a.dataset.k||a.textContent):null;const was9=pillKey;pillKey=k;
 /* a message says its first words too, as far as the line has room: then it is shown on this page, and its writer hears so */
 const said=(t.kind==='message'||t.kind==='suggestion'||t.kind==='answer')&&t.body?String(t.body).replace(/\s+/g,' ').trim():'';/* a suggestion says its words too, as its notification does */
 /* an ask names its session; on that session's own page the name can go when the line is short of room (fit) */
 const nm=t.kind==='asks'&&t.label&&t.session&&place()==='session:'+t.session?t.title.lastIndexOf(' '+t.label):-1,title=nm>0?[t.title.slice(0,nm),h('span',{cls:'wnm9'},t.title.slice(nm))]:t.title;
 /* a knock is answered in the line itself: Look joins in one press (room.js) */
 if(t.kind==='knock'&&HUD.room){const w=t.w,R9=HUD.room,kk='knock|'+t.key+'|'+more;pillKey=kk;/* (the same line stands: drawn anew each second, a press on it could be lost) */if(kk===was9&&!b.hidden)return;const come9=()=>{if(T9!==t.title){T9=t.title;HUD.kit?.come(b.querySelector('.kn9'))}};if(HUD.askp?.pill(b,t,more,nw)){b.dataset.fy=out.map(x=>x.key).join(' ');b.hidden=false;come9();fit(b);return}b.replaceChildren(h('span',{cls:'k s kn9'},h('span',{cls:'t9'},t.title),t.body?h('span',{cls:'b9'},`: ${t.body}`):null),h('button',{cls:'k s kl9',on:()=>w.kind==='share'?R9.act({act:'answer',id:w.id,answer:'share'}):R9.look(w)},w.kind==='share'?'Share it':'Look'),/* (the kit's controls stand in a span of their own, never straight in the pill: drawn again, they stay) */h('span',{cls:'told9a'},w.kind==='share'?null:HUD.kit.act('clock','In 10 minutes',()=>R9.act({act:'answer',id:w.id,answer:'later'}),{key:'told:later:'+w.id}),HUD.kit.ib('x','Not now',()=>R9.act({act:'answer',id:w.id,answer:'not_now'}),{key:'told:nn:'+w.id,cls:'q'}),more?HUD.kit.act('more',`+${more}`,()=>HUD.nav.place('team'),{key:'told:more',label:`And ${nw(more)} more: what waits for you, on the team page`,cls:'told9m'}):null));b.dataset.fy=out.map(x=>x.key).join(' ');b.hidden=false;come9();fit(b);return}
 b.replaceChildren(h('button',{cls:'k s',on:()=>go(t),'aria-label':T.label(words,said,more)},h('span',{cls:'t9'},title),/* what was said follows who said it, in quotes, and the time comes last (not "alice answered you, 18:08: later") */said?h('span',{cls:'b9','data-w':said},`: \u201c${said}\u201d`):null,h('span',{cls:'d9'+(dl?' dl9':'')},`${n1>1?`, ${nw(n1)} times`:''}${dl||dayOf(t)}`)),h('span',{cls:'told9a'},more?HUD.kit.act('more',`+${more}`,()=>HUD.nav.place('team'),{key:'told:more',label:`And ${nw(more)} more: what waits for you, on the team page`,cls:'told9m'}):null),let9||null);
 /* another thing waits now: it comes down from the header's edge, as everything under it does (a count or a time that moved on does not) */if(T9!==t.title){T9=t.title;HUD.kit?.come(b.querySelector('.k'))}
 b.dataset.fy=out.map(x=>x.key).join(' ');b.hidden=false;/* an ask to join is shown whole in the line too */if((said||t.kind==='asks')&&t.key.startsWith('shown:'))HUD.screens.write?.toldShown?.([t.key.slice(6)]);
 if(had){const n=[...b.querySelectorAll('button')].find(x=>(x.dataset.k||x.textContent)===had);n?.focus({preventScroll:true})}
 fit(b)}
/* the line stays on the header's one row, beside the tabs (docs/look.md, the frame): first the window's words get shorter,
   then an ask leaves out the name of the session whose page this is, then the header's own words about the session give way,
   then the pill's. How many more wait is always said. */
/* the words in quotes, cut at a whole word with the closing quote kept (a cut by the browser loses the quote and leaves
   a gap before the comma: "I am stepping away for te\u2026 , 23:46") */
function cut9(b){const s=b.querySelector('.b9[data-w]');if(!s)return;const w=s.dataset.w,ok=()=>s.scrollWidth<=s.clientWidth+1;s.textContent=`: \u201c${w}\u201d`;if(ok())return;
 const ws=w.split(' ');for(let n=ws.length-1;n>=1;n--){s.textContent=`: \u201c${ws.slice(0,n).join(' ').replace(/[,.;:!?]+$/,'')}\u2026\u201d`;if(ok())return}}
function fit(b){if(b.hidden)return;queueMicrotask(()=>cut9(b));b.classList.remove('f1','f2','f3');const hd=b.closest('header'),ow=e=>!!e&&e.scrollWidth>e.clientWidth+1,
 over=()=>{const w=document.querySelector('#where .wt9');return ow(hd)||ow(b)||!!w&&w.clientWidth<Math.min(w.scrollWidth,150)};
 for(const f of['f1','f2','f3']){if(!over())return;b.classList.add(f)}}
addEventListener('resize',()=>{const b=document.getElementById('waits');if(b)fit(b)});
/* the header's own words can come after the line does (the session's address, End): the line is fitted again to them, before
   that frame is drawn */
{const b=document.getElementById('waits'),hd=b?.closest('header');if(hd)new MutationObserver(L=>{if(L.some(m=>!b.contains(m.target)))fit(b)}).observe(hd,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['hidden']})}
/* the first thing that waits and the words of its line, for a screen that draws its own header (the start screen once
   this computer is in a team: a message can come before Team is ever opened) */
/* the line's words for a screen reader: what, its first words, how many more, then where a press goes; each part's own
   end stop is left off, so that no two stops stand together ("... then., and one more") */
const stop=x=>String(x).replace(/[\s.!?,:;]+$/,'');
T.label=(words,said,more)=>`${stop(words)}${said?`: ${stop(said.slice(0,200))}`:''}${more?`, and ${nw(more)} more`:''}. Go to it`;
T.first=()=>{const out=[...T.waits].sort((a,c)=>rank(a)-rank(c)||(a.kind==='message'?c.at-a.at:a.at-c.at));if(!out.length)return null;const t=out[0],dl=t.until?`, answer by ${C.hm(t.until)}`:'';
 return{t,more:out.length-1,when:dl||dayOf(t),said:t.kind==='message'&&t.body?String(t.body).replace(/\s+/g,' ').trim():'',keys:out.map(x=>x.key),go:()=>go(t),nw}};
T.pill=()=>pill();T.room=()=>{tab();pill()};setInterval(()=>pill(),1000);setInterval(()=>{if(teamless()&&T.waits.length)tab()},1000);for(const k of['scroll','resize'])addEventListener(k,()=>requestAnimationFrame(()=>pill()),{passive:true,capture:true});
}
