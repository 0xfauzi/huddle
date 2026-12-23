/* Being told what is for you (docs/page.md, "Being told"). Huddle on this computer keeps what waits for its person
   (someone wrote to them, a session they may join runs, they are asked to approve, a guest suggests something) and
   what happened that is theirs (the wheel given or taken back, a guest who came in, what became of a suggestion). This
   page hears it on its stream ({k:'foryou'}) and:
   - says in the tab how many things wait: "(2) Huddle", and an icon of the person's strand with a black bar for each;
   - draws it at once where it belongs (the screens read Huddle again now, not at their next look);
   - has a screen reader say it once, in the words the computer's own notification uses, unless the screen in view
     says it itself (the wheel, a guest who came in);
   - tells Huddle where it is and whether it is in front, so that the computer's own notification does not repeat what
     this page shows (POST /api/front);
   - opened by a press on a notification, opens at the place it was about (boot.go). */
'use strict';
{
const C=HUD.core,A=HUD.api;
const T={waits:[],said:0,quiet:null,seen:false};HUD.told=T;

/* where this page is, in Huddle's words: team, project, or session:<id> */
function place(){const p=HUD.nav.where();if(p==='team')return'team';if(p==='sess')return'session:'+(HUD.screens.sess?.shownId?.()||'');if(p)return p;const s=HUD.nav.shown();return s?'session:'+s:'project'}
let sent='',sentAt=0;
function front(){const f=document.visibilityState==='visible'&&document.hasFocus(),k=f+' '+place();if(k===sent&&Date.now()-sentAt<30000)return;sent=k;sentAt=Date.now();A.front(f,place()).catch(()=>{sent=''})}
setInterval(front,1000);addEventListener('focus',front);addEventListener('blur',front);document.addEventListener('visibilitychange',front);addEventListener('pagehide',()=>{try{A.front(false,place())}catch(e){}});

/* the tab: how many things wait, in its title and its icon */
function tab(){const n=T.waits.length;document.title=n?`(${n}) Huddle`:'Huddle';const k=Math.min(n,3);for(let i=0;i<4;i++){const l=document.getElementById('ic'+i);/* the one icon in use; the others are not loaded */if(l&&l.getAttribute('rel')!==(i===k?'icon':'x-off'))l.setAttribute('rel',i===k?'icon':'x-off')}}

/* what the screen in view says itself: the wheel and a guest who came in, where they are drawn */
const saysItself=t=>(t.kind==='wheel'||t.kind==='came')&&document.visibilityState==='visible'&&t.places.includes(place());

/* what was said of things that wait: once none of them waits any more (answered, seen), the words leave the screen
   reader's line too, so that it never reads one as still waiting */
let saidOf=null;
T.got=m=>{
 T.waits=m.waits||[];T.quiet=m.quiet_until||null;tab();
 if(saidOf&&!T.waits.some(w=>saidOf.keys.includes(w.key))){const el=document.getElementById('tell');if(el&&el.textContent.includes(saidOf.title))el.textContent='';saidOf=null}
 const fresh=(m.new||[]).filter(t=>t.seq>T.said);T.said=Math.max(T.said,m.seq||0);
 /* where the screen in view draws it, its words are there to read: the title is said, not the words again */
 const here=t=>document.visibilityState==='visible'&&t.places.includes(place());
 const say=fresh.filter(t=>!saysItself(t)).map(t=>here(t)?{...t,body:t.kind==='join'?'It waits for you to join.':''}:t.kind==='join'?{...t,body:'It runs now and waits for you to join.'}:t);
 if(say.length&&say.every(t=>t.waits))saidOf={keys:say.map(t=>t.key),title:say[0].title};else if(say.length)saidOf=null;
 if(say.length)C.say(say.length===1?`${say[0].title}.${say[0].body?' '+say[0].body:''}`:`${say.length} things for you. ${say.slice(0,3).map(t=>t.title).join('. ')}.${say.length>3?` And ${say.length-3} more.`:''}`);
 /* drawn at once: the screen in view reads Huddle again now */
 C.refetch(0);HUD.screens[HUD.nav.where()]?.refresh?.()
};

/* what waits for this person to join, for the screens that list what waits (team.js) */
T.joins=()=>T.waits.filter(t=>t.kind==='join');
T.join=async t=>{C.say(`Asking to join ${t.label||'the session'}\u2026`);try{const r=await A.joinSession(t.from,t.label||t.session);if(r.joined&&!r.joined.joined){C.say(`Not joined: ${r.joined.why||'no reason given'}.`);return}C.say(`You joined ${t.label||'the session'}.`);HUD.nav.session(t.session)}catch(e){C.say(e.message)}};

/* opened by a press on a notification: at the place it was about */
T.boot=go=>{if(!go)return;if(go==='team')HUD.nav.place('team');else if(go==='project')HUD.nav.project();else if(go.startsWith('session:'))HUD.nav.session(go.slice(8))};
}
