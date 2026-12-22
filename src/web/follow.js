'use strict';
/* Sessions that are not live: hosting one of yours that runs in its own terminal (any agent), a guest's suggestions
   to copy in or drop, letting someone drive for a while and taking it back; letting a Claude Code session use tools
   again after a take-back; a Claude Code process left over from before Huddle restarted; and following a teammate's
   session in full, as it happens. Each is drawn beside the session it is about: at the end of its strand in the
   project day, and in the one panel at the right. Routes: src/daemon/web/follow.rs. */
{
const C=HUD.core,API=HUD.api,{h,marked,hm,agentName,col}=C;
const D=()=>HUD.draw;
/* what Huddle said of hosting here: {hosted:[], joined, halts:[], leftovers:[], rows:[]} */
let HS={hosted:[],joined:null,halts:[],leftovers:[],rows:[]},cursor=0,polling=false,lastKey='';
/* sessions followed: id -> {person,label,agent,items:Map(seq->row),cur,since,note,joined} (one at a time) */
const FOL=new Map();
/* what this page did, said where it was done: copy -> the text copied, by code; notes by session */
const COPIED=new Map(),NOTE=new Map(),DRAFT=new Map();
/* the time a guest may drive, per session (minutes) */
const FOR=new Map();
const label=s=>s?.label||(s?.id?`${agentName(s.agent)} ${String(s.id).slice(-4).toLowerCase()}`:'');
const b9=(t,on,o,extra)=>h('button',{cls:'k s'+(o||''),on,...(extra||{})},t);
const lnk=(t,on,extra)=>h('button',{cls:'lnk9',on,...(extra||{})},t);
const code=k=>C.CODES.get(k);
const typeIt=c=>h('span',{cls:'cw9'},`Type ${c.code} into the window Huddle opened`);
const until=ms=>{const d=new Date(ms),t=new Date();return d.toDateString()===t.toDateString()?hm(ms):d.toLocaleDateString('en-GB',{weekday:'long'})+' '+hm(ms)};
const plural=(n,w)=>`${n} ${w}${n===1?'':'s'}`;
const list=a=>a.length>1?a.slice(0,-1).join(', ')+' and '+a.at(-1):a[0]||'';

/* ---------- hearing Huddle ---------- */
async function poll(){if(polling)return;polling=true;let fails=0;
 for(;;){let r=null;try{r=await API.hosting(cursor,lastKey?20:0);fails=0}catch(e){if(++fails>3){polling=false;return}await new Promise(f=>setTimeout(f,3000));continue}
  cursor=r.cursor??cursor;const was=HS;HS={hosted:r.hosted||[],joined:r.joined||null,halts:r.halts||[],leftovers:r.leftovers||[],rows:(was.rows||[]).concat(r.rows||[]).slice(-300)};
  for(const x of r.rows||[])heard(x);
  /* nothing drawn again when nothing changed */
  const key=JSON.stringify([HS.hosted,HS.joined,HS.halts,HS.leftovers,(r.rows||[]).length?cursor:0]);if(key!==lastKey){lastKey=key;C.redraw()}
  joinedFollow()}}
/* what the screen reader hears, once */
function heard(r){if(r.kind==='suggestion'||r.kind==='prompt'){if(HS.hosted.some(x=>x.session===r.session))C.say(`${r.person} ${r.kind==='prompt'?'sent a prompt':'suggests'}: ${String(r.text||'').slice(0,140)}`)}
 else if(r.kind==='joined'&&r.person)C.say(`${r.person} joined ${HS.hosted.find(x=>x.session===r.session)?.label||'the session'}.`);
 else if(r.kind==='receipt'&&HS.joined?.session===r.session&&r.state&&r.state!=='pending')C.say(receiptWords(r))}
const receiptWords=r=>{const host=HS.joined?.host||'The host',ag=agentName(HS.joined?.agent,1);return r.state==='released'?`${host} copied it into ${ag}.`:r.state==='ignored'?`${host} dropped it.`:r.state==='dropped'||r.state==='failed'?String(r.note||'It was not sent.').replace(/^not sent: /,'Not sent: '):r.state==='queued'?`Waiting for ${host}.`:String(r.note||'')};
/* a join of a session that is not live: follow it, so the panel shows it in full */
function joinedFollow(){const j=HS.joined;if(j&&j.joined){const s=C.view()?.sessions.find(x=>x.id===j.session);if(!FOL.has(j.session))follow(j.session,j.host,j.label,j.agent,{quiet:true});FOL.get(j.session).joined=true}
 for(const[id,f]of FOL)if(f.joined&&(!j||j.session!==id||!j.joined)){f.joined=false;if(j&&j.session===id&&j.why)f.note=j.why}}

/* ---------- following a teammate's session in full ---------- */
async function follow(id,person,lab,agent,o={}){for(const k of FOL.keys())if(k!==id)FOL.delete(k);
 if(FOL.has(id))return FOL.get(id);const f={id,person,label:lab,agent,items:new Map(),cur:null,since:Date.now(),note:o.note||null,joined:false,on:true,gen:Math.random()};FOL.set(id,f);followLoop(f);return f}
async function followLoop(f){let fails=0;
 while(FOL.get(f.id)===f&&f.on){let r;try{r=await API.follow(f.person,f.id,f.cur,f.cur?20:0);fails=0}catch(e){if(FOL.get(f.id)!==f)return;f.note=e.message;f.on=false;C.redraw();return}
  if(FOL.get(f.id)!==f)return;f.cur=r.cursor;let news=false;
  for(const e of r.events||[]){const k=e.seq;const it=f.items.get(k)||{seq:k};Object.assign(it,{at:e.at,kind:e.kind,tool:e.tool||it.tool,target:e.target||it.target});f.items.set(k,it);news=true}
  for(const c of r.content||[]){const it=f.items.get(c.seq)||{seq:c.seq};Object.assign(it,{at:c.at,kind:c.kind,tool:c.tool||it.tool,prompt:c.prompt,command:c.command,input:c.input,output:c.output,reply:c.reply,full:true});f.items.set(c.seq,it);news=true;
   if(c.prompt)C.say(`${f.person}: ${c.prompt.slice(0,140)}`)}
  if(f.items.size>800){const ks=[...f.items.keys()].sort((a,b)=>a-b);for(const k of ks.slice(0,f.items.size-600))f.items.delete(k)}
  if(news&&C.side()?.follow===f.id)C.redraw()}}
async function stopFollowing(id){const f=FOL.get(id);FOL.delete(id);if(f?.joined){try{await API.guestLeave()}catch(e){}}try{await API.followStop()}catch(e){}if(C.side()?.follow===id)C.closeSide();else C.redraw()}

/* Join: a hosted session to suggest in; a session its host does not host is followed in full, and the page says
   why there is no box to suggest in. A live session is the live view's (page.js). */
async function join(s){const lab=label(s);C.say(`Asking to join ${lab}\u2026`);
 try{const r=await API.joinSession(s.person,s.label||s.id);if(r.joined&&!r.joined.joined)throw new Error(r.joined.why||'no reason given');
  C.refetch(300);
  /* live: page.js hears it on the live stream. Not live: hosting news names it, and it opens here */
  for(let i=0;i<20;i++){await new Promise(f=>setTimeout(f,250));if(HS.joined?.session===s.id){await follow(s.id,s.person,lab,s.agent);C.openSide({follow:s.id});C.say(`You joined ${lab}. You can suggest to ${s.person}.`);return}if(C.view()?.sessions.find(x=>x.id===s.id)?.role)return}
  C.say(`You joined ${lab}.`)}
 catch(e){const m=e.message||'';if(/not hosting/i.test(m)){await follow(s.id,s.person,lab,s.agent,{note:`${s.person} is not hosting it now, so you cannot suggest. You follow it in full.`});C.openSide({follow:s.id});C.say(`You follow ${lab} in full.`)}else C.alert9?C.alert9(m):alert(m)}}

/* ---------- the end of a strand: what is true now, or what waits for you ---------- */
function row(s,x,ctx){const H=HS.hosted.find(v=>v.session===s.id),halt=HS.halts.find(v=>v.session===s.id),left=HS.leftovers.find(v=>v.session===s.id);
 if(ctx.hostMe&&left)return{e:leftover(left),w:true};
 if(ctx.hostMe&&halt&&!x.live)return{e:halted(s,halt),w:true};
 if(ctx.hostMe&&H)return hosting(s,H);
 const f=FOL.get(s.id);
 if(!ctx.hostMe&&f)return{e:[h('b',{},f.joined?'You joined':'You follow it'),h('span',{},f.joined?`${s.person} hosts it. You can suggest.`:'In full, as it happens.'),h('span',{cls:'two'},b9('Open',()=>C.openSide({follow:s.id})),b9(f.joined?'Leave':'Stop following',()=>stopFollowing(s.id),' o'))]};
 if(ctx.hostMe&&!x.live&&!s.end&&!s.live){const c=code('host:'+s.id);
  if(c)return{e:[h('b',{},'Hosting it'),typeIt(c)]};
  /* a Claude Code session that may go live is page.js's (Go live): hosting is offered beside it only when it may not */
  if(READY()[s.id]?.state==='ready')return null;
  return{e:[h('b',{cls:'over9'},s.agent==='claude-code'&&READY()[s.id]?.state==='open'?'Open in your terminal':'Runs in your terminal'),
   h('span',{},'Host it, and teammates who may watch it in full can join and suggest.'),b9('Host',()=>host(s),' o')]}}
 return null}
const READY=()=>C.ready?.()||{};

function hosting(s,H){const ag=agentName(H.agent,1),guests=H.guests||[],w=(H.waiting||[]).filter(x=>x.state!=='released'),first=w[0];
 const ends=H.page?'Ends when no Huddle page is open here.':'Hosted from your terminal: ends when it stops there.';
 const out=[];
 if(first){const cp=COPIED.get(first.code);
  out.push(h('b',{},first.role==='prompt'?`${first.person}, who drives, asks ${ag}`:`${first.person} suggests`),h('q',{},marked(first.text)),
   cp?h('span',{cls:'cw9'},`Copied. Paste it into ${ag}.`):null,
   h('span',{cls:'two'},b9(cp?'Copy again':`Copy for ${ag}`,()=>copy(first)),b9('Drop',()=>drop(first),' o')),
   w.length>1?h('span',{},`${plural(w.length-1,'more')} after this one`):null);
  return{e:out,w:true}}
 const c=code('pass:'+H.session),cpass=c?typeIt(c):null;
 out.push(h('b',{},'You host it'),h('span',{},guests.length?`${list(guests.map(g=>g.person))} ${guests.length===1?'is':'are'} here`:'Nobody has joined yet'));
 if(H.driver){const g=guests.find(x=>x.person===H.driver);out.push(h('span',{},`${H.driver} drives: you copy in each prompt`),b9('Take back',()=>take(H)))}
 else if(guests.length&&cpass)out.push(cpass);
 else if(guests.length){const who=guests[0].person,m=FOR.get(H.session)||60,opts=[[30,'30 minutes'],[60,'an hour'],[240,'4 hours'],[480,'8 hours']];
  out.push(h('span',{cls:'drv9'},`Let ${who} drive for `,D().pick(opts.find(o=>o[0]===m)[1],opts,v=>{FOR.set(H.session,v);C.redraw()},`How long ${who} drives`)),b9(`Let ${who} drive`,()=>pass(H,who),' o'))}
 if(H.halt)out.push(h('span',{},`${ag} stops at each tool call.`),b9('Let tools run',()=>letRun(s.id),' o'));
 out.push(h('span',{cls:'as9'},ends),lnk('Stop hosting',()=>stopHosting(H)));
 const n=NOTE.get(H.session);if(n)out.push(h('span',{cls:'cw9'},n));
 return{e:out}}

function halted(s,halt){const c=code('resume:'+s.id);const why=String(halt.why||'the driver right was taken back');
 return[h('b',{},`${agentName(s.agent,1)} stops at each tool call`),h('span',{},`Since ${why}. It waits for you to let it use tools again.`),c?typeIt(c):b9('Let tools run',()=>letRun(s.id))]}
function leftover(l){return[h('b',{},'Claude Code still runs'),h('span',{},`Huddle started it for ${l.label} before Huddle started again (process ${l.pid}). It may be finishing a step.`),b9('End it',()=>endLeftover(l)),NOTE.get('left:'+l.session)?h('span',{cls:'cw9'},NOTE.get('left:'+l.session)):null]}
/* what has no strand in the day: shown above the drawing */
function stray(shown){const ids=new Set((shown||[]).map(s=>s.id));const out=[];
 for(const l of HS.leftovers)if(!ids.has(l.session))out.push(h('div',{cls:'en','data-w':1},leftover(l)));
 for(const x of HS.halts)if(x.session&&!ids.has(x.session)&&!HS.hosted.some(v=>v.session===x.session)&&isMine(x.session))out.push(h('div',{cls:'en','data-w':1},halted({id:x.session,agent:'claude-code'},x)));
 return out}
const isMine=id=>{const s=C.view()?.sessions.find(x=>x.id===id);return!s||s.person===C.me()};

/* ---------- acting ---------- */
async function ask(key,p,after){try{const r=await p;if(r.confirm){C.showCode(key,r.confirm,r.said);return r}if(r.said)C.say(r.said);after?.(r);lastKey='';kick();return r}catch(e){C.alert9(e.message);return null}}
const kick=()=>{cursor=Math.max(0,cursor);if(!polling)poll();C.redraw()};
const host=s=>ask('host:'+s.id,API.host(s.id));
const stopHosting=H=>ask(null,API.hostEnd(H.session));
const pass=(H,who)=>ask('pass:'+H.session,API.hostPass(H.session,who,FOR.get(H.session)||60));
const take=H=>ask(null,API.hostTake(H.session,false));
const letRun=id=>ask('resume:'+id,API.letToolsRun(id));
const endLeftover=l=>ask(null,API.leftoverEnd(l.session),r=>NOTE.set('left:'+l.session,r.said));
const drop=w=>ask(null,API.hostDrop(w.code));
async function copy(w){try{const r=await API.hostCopy(w.code);await navigator.clipboard.writeText(r.text).catch(()=>{});COPIED.set(w.code,r.text);
  const H=HS.hosted.find(x=>x.waiting?.some(y=>y.code===w.code));NOTE.set(H?.session,`Copied ${w.person}\u2019s ${w.role==='prompt'?'prompt':'suggestion'}: paste it into ${agentName(H?.agent,1)}. ${w.person} is told you sent it in.`);
  C.say(`Copied. Paste it into ${agentName(H?.agent,1)}.`);lastKey='';C.redraw()}
 catch(e){C.alert9(e.message)}}

/* ---------- the panel: one session, followed in full ---------- */
const WORD={Bash:'Ran',Read:'Read',Edit:'Edited',Write:'Wrote',MultiEdit:'Edited',Grep:'Searched',Glob:'Searched',WebFetch:'Fetched',WebSearch:'Searched the web',apply_patch:'Changed',shell:'Ran',exec_command:'Ran'};
function panel(id,sm){const f=FOL.get(id),s=C.view()?.sessions.find(x=>x.id===id),host=f?.person||s?.person||'',ag=agentName(f?.agent||s?.agent,1);
 if(!f)return[h('h2',{},label(s)||'The session'),h('p',{},'You no longer follow it.')];
 const items=[...f.items.values()].sort((a,b)=>a.seq-b.seq),full=items.filter(i=>i.full),before=items.filter(i=>!i.full&&i.at<f.since);
 const feed=h('ol',{cls:'fol9','aria-label':`What ${host}\u2019s ${ag} does`});feed.style.setProperty('--who',col(host));
 if(before.length){const tools=before.filter(i=>i.kind==='tool'),turns=before.filter(i=>i.kind==='prompt').length;
  const a=hm(before[0].at),z=hm(before.at(-1).at);feed.append(h('li',{cls:'was9'},h('small',{},a===z?`At ${a}, before you followed`:`${a} to ${z}, before you followed`),h('p',{},[turns?plural(turns,'turn'):null,tools.length?`${plural(tools.length,'tool')} used`:null].filter(Boolean).join(', ')||'It ran.',
   tools.length?': ':'',list([...new Set(tools.map(t=>t.target||t.tool).filter(Boolean))].slice(0,4))),h('small',{},'Huddle shows only what it shares with the team for that time. From now on, everything.')))}
 for(const i of items.filter(i=>i.at>=f.since||i.full))feed.append(item(i,host,ag));
 if(!items.some(i=>i.at>=f.since||i.full))feed.append(h('li',{cls:'now9'},h('small',{},hm(f.since)),h('p',{},`Nothing yet. What ${ag} does in it shows here as it happens.`)));
 const top=[h('h2',{},f.label||label(s)),h('p',{cls:'as'},`${host}\u2019s ${ag}, in full, as it happens. ${host}\u2019s computer is told that you follow it.`)];
 if(f.note)top.push(h('p',{cls:'note9'},f.note));
 const out=[...top,feed];
 if(f.joined)out.push(suggestBox(f,host,ag));
 out.push(h('div',{cls:'two9'},f.joined?b9('Leave',()=>stopFollowing(id),' o'):b9('Stop following',()=>stopFollowing(id),' o')));
 queueMicrotask(()=>{const p=document.getElementById('side');if(p&&p.dataset.fol!==String(items.length)){p.dataset.fol=String(items.length);const l=p.querySelector('.fol9 li:last-child');if(l&&!p.contains(document.activeElement)||document.activeElement===document.body)l?.scrollIntoView({block:'nearest'})}});
 return out}
function item(i,host,ag){const li=h('li',{cls:'i9'});const t=h('small',{},hm(i.at));
 if(i.reply){li.append(t,h('p',{cls:'rep9'},marked(i.reply)));return li}
 if(i.prompt){li.classList.add('pr9');const fr=frame(i.prompt);
  if(fr){li.append(h('small',{},h('b',{},fr.from),` ${fr.drive?'drove':'suggested'}, ${host} copied it in, `,hm(i.at)),h('p',{cls:'pt9'},marked(fr.text)));li.style.setProperty('--by',col(fr.from));li.classList.add('fr9');return li}
  li.append(h('small',{},h('b',{},host),' ',hm(i.at)),h('p',{cls:'pt9'},marked(i.prompt)));return li}
 if(i.kind==='tool'||i.tool){const w=WORD[i.tool]||i.tool||'Used a tool',what=i.command||i.target||(i.input?String(i.input).slice(0,300):'');
  li.append(t,h('p',{},h('span',{},w),' ',what?h('code',{cls:'mono'},marked(what)):null));
  if(i.output){const o=outText(i.output),lines=o.split('\n'),cut=lines.length>6||o.length>600;const pre=h('pre',{cls:'mono out9'},marked(cut?lines.slice(0,6).join('\n').slice(0,600):o));li.append(pre);
   if(cut){const more=lnk('All of it',()=>{pre.textContent='';pre.append(...[marked(o)].flat());more.remove()});li.append(more)}}
  return li}
 if(i.kind==='stop'){li.append(t,h('p',{cls:'as'},`${ag} finished.`));return li}
 if(i.kind==='start'){li.append(t,h('p',{cls:'as'},'It started.'));return li}
 if(i.kind==='end'){li.append(t,h('p',{cls:'as'},'It ended.'));return li}
 li.append(t,h('p',{cls:'as'},String(i.kind||'')));return li}
/* a guest's text as the host copied it in: Huddle's frame around it, which names who wrote it */
function frame(t){const m=/^\s*<huddle-(turn|drive) from="([^"]{1,64})"[^>]*>\s*([\s\S]*?)\s*<\/huddle-\1>/.exec(String(t));return m?{from:m[2],drive:m[1]==='drive',text:m[3]}:null}
/* a tool's output: its text, when the agent gave it as JSON around the text */
function outText(o){const s=String(o);if(!/^\s*\{/.test(s))return s;try{const j=JSON.parse(s);const t=[j.stdout,j.output,j.stderr,j.content,j.result].filter(x=>typeof x==='string'&&x.trim());return t.length?t.join('\n'):s}catch(e){return s}}
function suggestBox(f,host,ag){const mine=HS.rows.filter(r=>r.session===f.id&&(r.kind==='suggestion'||r.kind==='prompt'||r.kind==='receipt'));
 const said=new Map;for(const r of mine){const k=r.code||r.id;if(r.kind==='receipt'&&r.code)said.set(r.code,r);}
 const sent=mine.filter(r=>r.kind==='suggestion'||r.kind==='prompt').slice(-3);
 const drv=HS.joined?.you==='driver';
 const ta=h('textarea',{id:'fsug',rows:1,maxlength:16000,placeholder:drv?`What should ${ag} do next?`:`What should ${ag} do next?`,'aria-label':drv?`Your prompt for ${ag}`:`Suggest something to ${host}`});ta.value=DRAFT.get(f.id)||'';
 ta.oninput=()=>{DRAFT.set(f.id,ta.value);ta.style.height='0';ta.style.height=ta.scrollHeight+'px'};
 const go=async()=>{const v=ta.value.trim();if(!v){ta.focus();return}
  const no=/^[\/!]/.test(v)?`Text starting with ${v[0]} is for ${host} to type.`:/(^|\s)@\S/.test(v)?`A word starting with @ would attach a file from ${host}\u2019s computer. Write it without the @.`:'';
  document.getElementById('fno')?.remove();if(no){ta.after(h('p',{id:'fno',role:'alert',cls:'no9'},no));return}
  try{await API.suggest(v,drv?'drive':'suggest');DRAFT.set(f.id,'');ta.value='';C.say(`Sent to ${host}.`);lastKey='';C.redraw()}catch(e){ta.after(h('p',{id:'fno',role:'alert',cls:'no9'},e.message))}};
 ta.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();go()}};
 queueMicrotask(()=>{if(DRAFT.get(f.id)&&document.activeElement===document.body){const x=document.getElementById('fsug');x?.focus();x?.setSelectionRange(x.value.length,x.value.length)}});
 return h('section',{cls:'sug9','aria-label':drv?'Your prompt':'Your suggestion'},
  sent.map(r=>{const rc=said.get(r.code);const e=h('div',{cls:'im'},h('small',{},rc?receiptWords(rc):`Waiting for ${host}`),h('p',{},marked(r.text||'')));e.style.setProperty('--by',col(C.me()));return e}),
  h('div',{cls:'write'},ta),
  h('div',{cls:'wopt'},h('span',{},drv?`You drive: ${host} copies each prompt into ${ag}.`:`${host} can copy it into ${ag}, or drop it.`),b9(drv?'Send':`Suggest to ${host}`,go)))}

HUD.screens.follow={row,join,panel,stray};
/* once in a team, hear hosting news; nothing is asked before */
const start=()=>{if(HUD.state?.team&&!polling)poll();else setTimeout(start,1500)};setTimeout(start,800);
}
