'use strict';
/* The page as the room (docs/page.md, "The room"; DESIGN of working together, moments 1 and 2). Huddle keeps one state
   of working together, the strip (src/daemon/web/strip.rs, docs/together.md): who is in the team and online, the knocks
   that wait for this person and those this person sent, the sessions where someone looks or writes. This file reads it
   (GET at first, then each time it changes on the stream, {k:'strip'}) and draws it where it belongs:
   - a knock for this person: one black box in the session's column on a session's page, else the header's black line
     (told.js), with Look (joins in one press), In 10 minutes and Not now; the tab counts it;
   - on one's own session: "Ask someone in" under the strands, the form (a person, why), the window's code when the right
     is new, then the knock as it stands ("On alice's computer since 13:02") with Take it back and Ask carol instead;
   - at a person's strand: follows, is writing (the mark, never the words), expected (an open ring at now).
   An old Huddle without the strip shows nothing of it. Words from teammates are text, never markup. */
{
const C=HUD.core,A=HUD.api,h=(...a)=>C.h(...a);
const R={strip:null,form:null,busy:false,said:new Map,gone:false};HUD.room=R;
const me=()=>C.me();
const lnk=(t,on,o={})=>h('button',{cls:'lnk',on,...o},t);
const btn=(t,on,c='k o s',o={})=>h('button',{cls:c,on,...o},t);
const say=(t,ink)=>h('p',{cls:'say9'+(ink?' ink':'')},t);
const hm=ms=>C.hm(ms);

/* ---- the strip ---- */
let seq=-1;
R.got=m=>{if(!m||m.v!==1)return;if(m.seq===seq&&R.strip)return;seq=m.seq;R.strip=m;R.gone=false;HUD.told?.room?.();C.redraw()};
async function read(){try{R.got(await A.strip())}catch(e){/* an older Huddle: nothing of working together is drawn */if(e.why==='missing')R.gone=true}}
/* the stream brings it; read once at the start and again now and then, in case a stream from an older Huddle never does */
document.fonts.ready.then(()=>setTimeout(()=>{if(HUD.state?.team)read()},600));setInterval(()=>{if(HUD.state?.team&&!R.gone&&!document.hidden)read()},20000);

/* what can be done here is known: the strip came, or it will not */
const BORN=performance.now();R.known=sid=>(!!R.strip||R.gone)&&HUD.invited?.lists?.has(sid)||performance.now()-BORN>2000;
const S0=()=>R.strip||{people:[],sessions:[],waits:[],asked:[],notes:[]};
/* the strip's entry for a session the page shows (its id is the session's own, as on the page) */
R.sess=sid=>S0().sessions.find(s=>s.session===sid)||null;
const team=()=>S0().people||[];
const person=n=>team().find(p=>p.name===n);

async function act(a,ok){if(R.busy)return null;R.busy=true;let r=null;try{r=await A.together(a);if(r&&r.ok===false){C.say(r.words||'Action failed.');R.err={sid:a.session||null,t:r.words||''}}else{R.err=null;if(r?.window)C.showCode('room:'+(a.session||a.id||''),r.window,r.words);else if(r?.words)C.say(r.words);ok?.(r)}}catch(e){C.say(e.message);R.err={sid:a.session||null,t:e.message}}finally{R.busy=false}read();C.redraw();return r}

/* ---- a knock for this person: the black box ---- */
/* Look joins in one press: Huddle on this computer says it looks, and the page opens the session: joined, when it runs
   live; else followed in full, as the right the knock carried allows */
async function look(w,el){/* (back into a session one left: the side says so from the press on, and Join again does not come between) */const J=HUD.guestLeft?.(w.session)?HUD.rejoin.on(w.session,el):null;if(J)C.redraw();let ok=false;
 try{const r=await act({act:'answer',id:w.id,answer:'look'});if(!r||r.ok===false)return;const v=C.view(),s=v?.sessions?.find(x=>x.id===w.session);
  if(s&&!s.mine&&!s.end&&!(C.live(w.session)&&!HUD.guestLeft?.(w.session)))ok=await HUD.nav.join(w.host,s.label||w.label);HUD.nav.session(w.session)}finally{if(J)HUD.rejoin.off(J,ok)}}
function knockBox(w,col){if(HUD.askp?.is(w))return HUD.askp.box(w,col);const keys={look:e=>look(w,e?.currentTarget),later:()=>act({act:'answer',id:w.id,answer:'later'}),not_now:()=>act({act:'answer',id:w.id,answer:'not_now'}),on_my_way:()=>act({act:'answer',id:w.id,answer:'on_my_way'})};
 const title=w.kind==='share'?`${w.from} asks to look at ${w.label} with you`:`${w.from} asks you to look at ${w.label}`;
 const b=w.kind==='share'?[btn('Share',()=>act({act:'answer',id:w.id,answer:'share'}),'k s'),HUD.kit.ib('clock','Not now',keys.not_now,{key:'room:nn:'+w.id,cls:'q'})]
  /* three answers, as drawn (moment 1); "on my way" stays a word of the band and of `huddle look` */:[btn('Look',keys.look,'k s'),btn('In 10 minutes',keys.later),HUD.kit.ib('clock','Not now',keys.not_now,{key:'room:nn:'+w.id,cls:'q'})];
 const e=h('section',{cls:'stop room9k','aria-label':title,'data-fy':'knock:'+w.id},h('h3',{},w.kind==='share'?`${w.from} asks to look at `:`${w.from} asks you to look at `,h('span',{cls:'nwrap9'},w.label),w.kind==='share'?' with you':''),w.words?h('p',{cls:'morex'},w.words):null,h('div',{cls:'btns'},b),w.said?h('p',{cls:'room9s'},`You said: ${w.said}. ${w.from} sees it.`):null);
 if(!col)e.classList.add('room9top');return e}
R.waits=()=>(S0().waits||[]).filter(w=>!HUD.fine?.is(w)&&w.kind!=='wheel');

/* ---- one's own session: asking someone in ---- */
const teammates=()=>team().slice().sort((a,b)=>(b.online-a.online)||a.name.localeCompare(b.name));
function askForm(S){const f=R.form,lab=S.s?.label||S.label||'this session',ps=askable(S),to=f.to,inv=HUD.invited?.can?.(S.sid);
 const ta=document.getElementById('room9why')||h('textarea',{id:'room9why',maxlength:500,rows:1,placeholder:'What should they look at?','aria-label':'Note (shown to them first)'});ta.value=f.words||'';
 ta.oninput=()=>{f.words=ta.value;ta.style.height='0';ta.style.height=ta.scrollHeight+'px'};ta.onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&to){e.preventDefault();send()}e.stopPropagation()};
 const send=e=>{const r=e?.currentTarget?.getBoundingClientRect();R.from=r?{t:performance.now(),w:r.width,h:r.height}:null;act({act:'knock',to,session:S.sid,words:f.words||''},()=>{R.form=null})};
 const who=p=>{const b=btn(p.name,()=>{f.to=p.name;C.redraw();setTimeout(()=>document.getElementById('room9why')?.focus(),30)},'k o s'+(to===p.name?' onx':''),{'aria-pressed':String(to===p.name)});b.style.setProperty('--who',C.col(p.name));return b};
 const p=to&&person(to),old=p&&p.huddle==='old',off=p&&!p.online;
 return h('div',{cls:'ask9 room9f'},h('h3',{},'Ask someone in'),h('div',{cls:'pp9'},ps.map(who),/* someone who is not in the team: by an invitation, in the same place */inv?HUD.kit.act('plus','Someone new',()=>{R.form=null;R.err=null;inv();C.redraw()},{key:'room:new:'+S.sid,label:'Invite someone new'}):null),
  h('label',{cls:'lbx',for:'room9why'},'Note (shown to them first)'),ta,
  off?say(`${to} is offline. This invite stays queued for ${to}\u2019s machine until ${lab} ends.`):old?say(`${to}\u2019s Huddle version is too old for invites, so it will be sent as a message.`):null,
  R.err&&R.err.sid===S.sid?h('p',{cls:'say9 bad',role:'alert'},R.err.t):null,
  h('div',{cls:'btns9'},btn(to?`Ask ${to}`:'Ask\u2026',e=>to&&send(e),'k s'+(to?'':' idle'),{disabled:to?null:'disabled'}),HUD.kit.ib('x','Cancel',()=>{R.form=null;R.err=null;C.redraw()},{key:'room:close:'+S.sid,cls:'q'})))}
/* who could be asked in: not who was asked and waits, nor who follows now */
const askable=S=>{const s=R.sess(S.sid),x=[...R.expected(S),...(S0().asked||[]).filter(o=>o.session===S.sid&&(o.can||[]).length&&!/^(looking|shared)$/.test(o.stage)).map(o=>o.to)],f=s?.follows||[];return teammates().filter(p=>!x.includes(p.name)&&!f.includes(p.name)&&/* (who is in it already is not asked in) */!(S.people.includes(p.name)&&(!S.here||S.here.has(p.name))))};
/* the knock as it stands, for its asker: who, where it is, and what can still be done */
function askedLines(S){const out=[],now=Date.now();
 /* the newest knock to each person only (the strip lists the newest first): an older one that settled says nothing more */
 const seen=new Set;
 for(const o of(S0().asked||[]).filter(o=>o.session===S.sid&&o.kind==='knock'&&!seen.has(o.to)&&seen.add(o.to))){
  const live=(o.can||[]).length>0&&!/^(looking|shared)$/.test(o.stage),others=teammates().filter(p=>p.name!==o.to&&p.online);
  if(/^(looking|shared)$/.test(o.stage))continue;
  out.push(h('div',{cls:'un9 room9a','data-k':'asked:'+o.id},/^(looking|shared)$/.test(o.stage)?null:say(`Asked ${o.to} to look at ${o.label}.`,true),/* (docs/look.md) this person's strand, on its way to theirs: as near as Huddle knows it has got */HUD.draw.reach({key:'room:'+o.id,to:o.to,w:Math.min(300,(document.getElementById('todo')?.clientWidth||320)-22),stub:true,gap:{shown:40,later:40}[o.stage]??(o.stage==='arrived'?70:120),ring:o.stage==='later'/* (they answered: only then is it known that they saw it) */,from:R.from&&performance.now()-R.from.t<900&&Date.now()-(o.since||0)<5000?{w:R.from.w,h:R.from.h,dy:13}:null,still:!live||!teammates().find(p=>p.name===o.to)?.online}),o.line?say(o.line,/^(looking|shared)$/.test(o.stage)):null,
   live?h('p',{cls:'say9 ch9'},HUD.kit.act('back','Withdraw',()=>act({act:'withdraw',id:o.id}),{key:'room:back:'+o.id}),...(o.can.includes('instead')&&others.length&&/not_now|later|sending|arrived|shown/.test(o.stage)?[...others.slice(0,2).flatMap((p,i)=>[HUD.kit.act('relay',`Ask ${p.name}`,()=>act({act:'instead',id:o.id,to:p.name}),{key:`room:in:${o.id}:${p.name}`,label:`Ask ${p.name} instead`})])]:[])):null));
  if(!live&&now-(o.since||0)>10*60000)out.pop()}
 return out}

/* what the session's column carries of the room, after what the page put there itself (page.js, sessionDraw) */
R.column=S=>{if(!R.strip||!S?.sid)return[];R.cur=S.sid;const out=[];
 /* a knock for this person first, wherever they are: the one black box (the header's line leaves it out, told.js drawn()) */
 const w=R.waits()[0];if(w&&!HUD.rejoin.is(w.session)&&!document.querySelector('#todo .stop:not(.room9k)'))out.push(knockBox(w,true));
 const mine=S.s?S.s.mine:S.role!=='guest'&&S.host===me();
 if(mine&&!S.over&&!S.ended){const c=C.CODES.get('room:'+S.sid);
  if(c)out.push(h('div',{cls:'room9c',role:'status'},h('p',{cls:'big'},h('strong',{'aria-label':'Code '+c.code.split('').join(' ')},c.code)),h('p',{cls:'sub'},h('b',{},'Enter this code in Huddle\u2019s confirmation dialog.')),c.said?h('p',{cls:'sub'},String(c.said).replace(/^Huddle's window asks you: type \w+ there\.\s*/,'')):null));
  out.push(...askedLines(S),...(HUD.askp?.asked?.(S.sid)||[]));
  if(R.form&&R.form.sid===S.sid&&!c)out.push(askForm(S));
  else if(!c&&askable(S).length)out.push(h('div',{cls:'un9 room9i'},HUD.kit.act('invite','Ask someone in',()=>{R.form={sid:S.sid,to:askable(S).length===1?askable(S)[0].name:null,words:''};R.err=null;C.redraw();setTimeout(()=>document.getElementById('room9why')?.focus(),50)},{key:'room:ask:'+S.sid})))}
 return out};

/* ---- at a person's strand: follows, is writing, expected ---- */
/* what the strip adds to the words at a strand's end: never more than one or two words, and never what someone writes */
R.phrase=(sid,p,was)=>{const s=R.sess(sid);if(!s)return was;const parts=[];
  /* (writing says they are here: one phrase, so the end stays on one line at 720) */if(p!==me()&&(s.writing||[]).includes(p))parts.splice(0,parts.length,'typing');
 if(!parts.length)return was;const base=/^(since \d\d:\d\d, )?can suggest$|^in it, can suggest$|^$/.test(was||'')?'':was;return[base,...parts].filter(Boolean).join(', ')};
/* who was asked in and is not here yet: their name at their own lane, "expected", and the open ring of draw.js at now */
R.expected=S=>{const s=R.sess(S.sid);if(!s||!s.mine)return[];return[...new Set([...(s.asked||[]),...(s.follows||[])])].filter(p=>!S.people.includes(p))};
const inWord=(S,p)=>(R.sess(S.sid)?.follows||[]).includes(p)?'follows, joining':'expected';

/* page.js, sessionDraw: the words at each strand's end, and a row for who was asked in (placed by braid below) */
R.ends=(S,ends)=>{if(!R.strip||!S?.sid)return;for(const e of ends.querySelectorAll('.end[data-p]')){const p=e.dataset.p,sp=e.querySelector(':scope>span');if(!sp)continue;const w=R.phrase(S.sid,p,sp.textContent);if(w!==sp.textContent)sp.textContent=w}
 for(const p of R.expected(S)){const e=h('div',{cls:'end gone room9x','data-x':p},h('b',{},p),h('span',{},inWord(S,p)));ends.append(e)}};
/* page.js, braid: each row of who was asked in stands over the top strand, a lane's pitch apart, with draw.js's open ring at now */
R.braid=({Q,lab,ends})=>{writeLine();const xs=[...ends.querySelectorAll('.room9x')];if(!xs.length)return;const tops=[...ends.querySelectorAll('.end[data-p]')].map(e=>parseFloat(e.style.top)).filter(isFinite);const t0=tops.length?Math.min(...tops):Math.max(60,ends.getBoundingClientRect().height)*.5;
 xs.forEach((e,i)=>{const y=t0-41*(i+1);e.style.top=y+'px';e.style.paddingLeft='22px';Q.append(HUD.draw.ring(lab-4,y,e.dataset.x))})};

/* a guest who leaves the live session (the header's Leave, page.js endIt) looks no more: the host reads it at once */
document.addEventListener('click',e=>{if(!e.target.closest?.('#leave')||!R.cur)return;const s=R.sess(R.cur);if(s&&!s.mine&&s.state==='in')A.together({act:'stop_looking'}).catch(()=>{})},true);

/* ---- the mark that this person writes: who sees it, never the words ---- */
/* While this person types in the session's box, Huddle hears "on" (again each 700 ms, as long as they type) and "off"
   when they stop, send or leave the box; it never hears the words, there is no field for them. Over the box, one line
   says who sees the mark, as the strip says it. Only where someone else is in the session. */
let wOn=null,wAt=0,wT=null;
const wOff=()=>{clearTimeout(wT);R.wl=null;writeLine();if(wOn){const sid=wOn;wOn=null;A.together({act:'writing',session:sid,on:false}).catch(()=>{})}};
document.addEventListener('input',e=>{const t=e.target;if(t?.id!=='msg'||!R.strip||!R.cur||!t.closest('#next'))return;const sid=R.cur,s=R.sess(sid);
 if(!s||!((s.follows||[]).length||!s.mine)||S0().quiet)return;if(!t.value.trim())return wOff();
 const now=Date.now();if(wOn!==sid||now-wAt>700){if(wOn&&wOn!==sid)wOff();wOn=sid;wAt=now;A.together({act:'writing',session:sid,on:true}).then(r=>{/* (the strip may not come again for this person's own mark: the answer says who sees it) */const by=r?.ok&&r.seen_by||[];R.wl=wOn===sid&&by.length?{session:sid,seen_by:by,line:`${C.list(by)} can see you\u2019re typing, not what you write.`}:null;writeLine()}).catch(()=>{})}
 clearTimeout(wT);wT=setTimeout(wOff,1400)});
document.addEventListener('focusout',e=>{if(e.target?.id==='msg')wOff()});
function writeLine(){const n=document.getElementById('next');if(n?.querySelector('[data-k^="mode:sees:"]')){/* (the line over the box says it, writing.js) */n.querySelector('.room9w')?.remove();return}const w=S0().writing||(wOn?R.wl:null),on=w&&w.session===R.cur&&(w.seen_by||[]).length&&w.line;let e=n?.querySelector('.room9w');
 if(!n)return;if(!on){e?.remove();return}if(!e){/* in the box's own label line, so nothing moves when it comes and goes */e=h('span',{cls:'room9w','aria-live':'polite'});const l=n.querySelector('label[for=msg]');if(l)l.prepend(e);else n.prepend(e)}if(e.textContent!==w.line)e.textContent=w.line}

/* the header's black line (told.js) counts and says a knock where the screen in view does not draw it */
R.told=()=>R.waits().map(w=>({key:'knock:'+w.id,kind:'knock',title:HUD.askp?.is(w)?HUD.askp.title(w):w.kind==='share'?`${w.from} asks to look at ${w.label} with you`:`${w.from} asks you to look at ${w.label}`,body:w.words||'',at:w.at,from:w.from,session:w.session,places:[],w}));
R.go=t=>{/* on the project day or Team: the black box stands at the top of the page until it is answered */R.top=t.w.id;C.redraw();HUD.screens[HUD.nav.where()]?.refresh?.()};
R.look=look;R.act=act;R.box=knockBox;
}
