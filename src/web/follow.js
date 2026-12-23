/* Sessions that are not live: hosting them, a guest's words, the wheel lent and taken back, a halt, a process a
   restart left over, and following a teammate's session in full (design: design/sessions, DESIGN.md).

   A session that is not live is drawn as the guest's arrival draws a session (design3 12-guest-arrives): its turns as
   columns (who asked, when, the question, what came of it), under them the braid of the people in it (the wheel is the
   top lane; whoever holds it lies thick there), under that the files each turn changed. Everything here is a mark on
   that drawing at its minute: a teammate's words are the held message of 07-team, a curve from their lane that lands
   on the agent's strand with a black bar while it waits for you; the wheel lent is a hollow band past now to the minute
   it comes back; a halt is a black bar where the thick strand stops; a restart is a fine line across, and a process
   left over runs past it in black. What waits for you stands at the top right, under a black rule, with one filled
   button. Every mark is what Huddle says (GET /api/hosting, /api/follow, /api/view, /api/access): nothing is sample.

   Who holds hosting from the page: Huddle does, not this page. A reload does not end it; with no Huddle page open on
   this computer for half a minute it ends; a computer that sleeps keeps hosting, and its guests are dropped after about
   half a minute and join again. The page says this where hosting starts and while it lasts. */
'use strict';
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,A=HUD.api,{h,sv,hm}=C;
const MIN=60000,TTL=15;
const RIB=(pts,o={})=>K.ribbon(pts,o);
const S={};HUD.screens.sess=S;
let ME=null;
const me=()=>ME||C.me();
const col=p=>D.col(p),nm=p=>p===me()?'You':p,poss=p=>p===me()?'your':p+'\u2019s';
const sleep=ms=>new Promise(f=>setTimeout(f,ms));
const NUM=['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten'];
const ago=ms=>{const m=Math.round(ms/MIN);return m<1?'less than a minute':m===1?'a minute':m<60?m+' minutes':m<120?'an hour':Math.round(m/60)+' hours'};
const dur=m=>m===30?'half an hour':m===60?'an hour':m%60===0?`${NUM[m/60]?.toLowerCase()||m/60} hours`:`${m} minutes`;

/* ================================================================ what Huddle says, kept here */
let H=null,ROWS=[],HCUR=0,ACC=null,ACCAT=0,UP=null,polling=false,HKEY='';
const DET=new Map();/* sid -> {turns, at} */
const FOL=new Map();/* "person/sid" -> {person, sid, on, at, events, content, cur, until, host, ended, why, err, lostAt} */
/* what this page remembers for the day: what became of a teammate's words it saw, a process left running, the last
   hosting of a session (to draw its guests' lanes cut where it ended), and the driver's lease */
const MEM={halt:new Map(),left:new Map(),last:new Map(),lease:new Map(),gone:new Map(),past:new Map(),msg:new Map()};
/* kept for this tab only (a reload is not leaving): Huddle forgets a hosting's rows when it ends */
/* what this page saw lives as long as the page: what a reload must keep is read again from Huddle's rows */
const save=()=>{};
const UI={sid:null,pick:null,all8:false,unfold:false,msg:MEM.msg,anim:null,busy:false,box:'',sent:new Map(),err:null,joinErr:null};

const sessOf=sid=>C.view()?.sessions?.find(s=>s.id===sid)||null;
const hostedOf=sid=>H?.hosted?.find(x=>x.session===sid)||null;
const hostableOf=sid=>H?.hostable?.find(x=>x.session===sid)||null;
const haltOf=sid=>{const x=hostedOf(sid)?.halt;if(x)return{why:x.why,at:x.at,running:true};const y=H?.halts?.find(z=>z.session===sid);return y?{why:y.why,at:y.at,running:y.running}:null};
const leftOf=sid=>H?.leftovers?.find(x=>x.session===sid)||null;
const joinedOf=sid=>H?.joined&&H.joined.session===sid?H.joined:null;
const rowsOf=sid=>ROWS.filter(r=>r.session===sid);
/* a guest's side: when this person joined, and since when they drive, from the rows Huddle wrote them */
const joinedAt=sid=>[...ROWS].reverse().find(r=>r.session===sid&&r.kind==='note'&&/^joined /.test(r.note||''))?.at||joinedOf(sid)?.epoch||Date.now();
const driveUntil=j=>j?.drive_until||(ACC?.grants||[]).find(g=>g.id===j?.drive_grant)?.expires_at||null;
const drivesAt=sid=>[...ROWS].reverse().find(r=>r.session===sid&&r.kind==='driver'&&/^you drive/.test(r.note||''))?.at||null;
/* the watch-full grants this person got, by whom; and those they gave, with who watches now */
const gotWatch=(person,s)=>(ACC?.grants||[]).filter(g=>g.got&&g.live&&g.right==='watch-full'&&g.grantor===person&&(!g.session||g.session===s?.id||g.label===s?.label)&&(!g.project||(s?.projects||[]).includes(g.project)));
const gaveWatch=s=>(ACC?.grants||[]).filter(g=>g.mine&&g.live&&g.right==='watch-full'&&(!g.session||g.session===s?.id||g.label===s?.label)&&(!g.project||(s?.projects||[]).includes(g.project)));

/* Huddle's answers, as they come: the hosting state waits up to a few seconds for a row; the grants are read now and
   then (they change through the window, rarely) */
async function hloop(){if(polling)return;polling=true;let fails=0;
 for(;;){try{const want=!H?0:place()?4:12;/* the first answer at once: until it comes, the page cannot tell which screen a session belongs on */const r=await A.hosting(HCUR,want);fails=0;took(r)}catch(e){if(++fails>2&&H){H=null;changed()}await sleep(e.why==='missing'?60000:3000)}
  if(Date.now()-ACCAT>(place()?8000:30000)){ACCAT=Date.now();A.access().then(a=>{const k=JSON.stringify(a.grants);if(k!==JSON.stringify(ACC?.grants)){ACC=a;changed()}else ACC=a}).catch(()=>{})}}}
function took(r){if(r.cursor<HCUR)ROWS=[];for(const x of r.rows||[])if(!ROWS.some(y=>y.id===x.id))ROWS.push(x);HCUR=Math.max(r.cursor||0,HCUR);if(r.up_since)UP=r.up_since;
 for(const x of r.hosted||[]){MEM.last.set(x.session,{since:x.since,guests:x.guests,label:x.label,agent:x.agent});MEM.gone.delete(x.session);MEM.past.set(x.session,ROWS.filter(y=>y.session===x.session));if(x.driver)MEM.lease.set(x.session,{...x.driver})}
 for(const[sid]of MEM.last)if(!(r.hosted||[]).some(x=>x.session===sid)&&!MEM.gone.has(sid))MEM.gone.set(sid,Date.now());save();
 const k=JSON.stringify({...r,rows:null,cursor:0,pages_open:0,windows:{...r.windows,free_at:0}})+ROWS.length;if(k===HKEY){H=r;return}H=r;HKEY=k;changed()}
function changed(){if(place())C.redraw();else if(!document.hidden)C.redraw()}
const place=()=>HUD.nav.where()==='sess';

/* a session's turns, from what this computer keeps (the host's own sessions); refreshed as rows and the view change */
async function detail(sid){const d=DET.get(sid);if(d&&Date.now()-d.at<2500)return;DET.set(sid,{...(d||{turns:null}),at:Date.now()});
 try{const v=await A.view(Date.now()-30*86400000,sid);const t=v.view?.detail?.turns||[];const k=JSON.stringify(t);if(k!==d?.key){DET.set(sid,{turns:t,at:Date.now(),key:k});if(place())C.redraw()}}catch(e){}}

/* following: the events of the last hour, then each step in full from the minute this page began, as they come */
async function floop(F){while(F.on){let r=null;try{r=await A.follow(F.person,F.sid,F.cur,15)}catch(e){
   if(e.why==='no-grant'){F.on=false;F.ended={at:Date.now(),why:'taken'};A.followStop().catch(()=>{});C.redraw();break}
   F.fails=(F.fails||0)+1;if(F.fails>1&&!F.lostAt){F.lostAt=Date.now();C.redraw()}await sleep(3000);continue}
  if(!F.on)break;F.fails=0;const was=F.lostAt;if(r.host&&r.host.online===false){if(!F.lostAt)F.lostAt=Date.now()}else F.lostAt=null;
  const n0=F.events.length+F.content.length;
  for(const e of r.events||[])if(!F.events.some(x=>x.id===e.id))F.events.push(e);for(const c of r.content||[])if(!F.content.some(x=>x.id===c.id))F.content.push(c);
  F.cur=r.cursor||F.cur;F.until=r.until;F.host=r.host;F.from=F.from||r.from;
  if(F.events.length+F.content.length!==n0||was!==F.lostAt||!F.seen){F.seen=1;C.redraw()}}}
function follow(person,sid){const k=person+'/'+sid;let F=FOL.get(k);if(F&&F.on)return F;F={person,sid,on:true,at:Date.now(),events:[],content:[],cur:null,ended:null};FOL.set(k,F);for(const[k2,G]of FOL)if(k2!==k&&G.on){G.on=false;G.ended={at:Date.now(),why:'other'}}floop(F);return F}
function unfollow(F){F.on=false;F.ended={at:Date.now(),why:'you'};A.followStop().then(r=>C.say(r.said||'You no longer follow it.')).catch(()=>{});C.redraw()}

/* ================================================================ reading a session's turns */
/* what was copied in reaches the agent framed as its sender's; the page shows it as theirs */
const FRAME=/^<huddle-turn from="([^"]+)" role="([^"]+)"[^>]*>\n?([\s\S]*?)\n?<\/huddle-turn>/;
const unframe=t=>{const m=FRAME.exec(String(t||''));return m?{by:m[1],via:m[2]==='driver'?'prompt':'suggest',q:m[3].trim()}:null};
/* what came of a turn, in a sentence or two of plain words: the agent's marks for code and lists are not words */
const plain=t=>String(t||'').replace(/```[\s\S]*?```/g,' ').replace(/`([^`]*)`/g,'$1').replace(/\*\*([^*]+)\*\*/g,'$1').replace(/^\s*(#+|[-*]|\d+\.)\s+/gm,'').replace(/\s+/g,' ').trim();
const brief=(t,n=200)=>{const p=plain(t);if(p.length<=n)return p;const cut=p.slice(0,n),e=Math.max(cut.lastIndexOf('. '),cut.lastIndexOf('? '),cut.lastIndexOf('! '));return e>n*.45?cut.slice(0,e+1):cut.replace(/\s+\S*$/,'')+'\u2026'};
const split=p=>{const i=String(p).lastIndexOf('/');return i<0?['',p]:[p.slice(0,i+1),p.slice(i+1)]};
/* a step as a person reads it: what the tool was given, without the agent's own wrapping, a path as the session
   folder sees it (known: the files Huddle counted; else its last parts), and what came back, read the same way */
const shortPath=(p,known=[])=>{p=String(p);if(!p.startsWith('/'))return p;const k=known.find(x=>x&&p.endsWith('/'+x));if(k)return k;const s=p.split('/');return s.length>4?'\u2026/'+s.slice(-3).join('/'):p};
function stepWords(tool,input,output,target,known){let t=target||'',o=output;
 /* a command reads in full; a path as the session folder sees it */
 if(input!=null&&/^\s*\{/.test(input)){try{const c=JSON.parse(input).command;if(typeof c==='string')t=c}catch(e){}}else if(input!=null&&/bash|shell|exec/i.test(tool||''))t=String(input);
 if(!t&&input!=null){let j=null;try{j=typeof input==='string'&&/^\s*\{/.test(input)?JSON.parse(input):null}catch(e){}
  if(j&&typeof j==='object'){const v=j.command??j.file_path??j.notebook_path??j.path??j.pattern??j.url??j.query??j.description??Object.values(j).find(x=>typeof x==='string');t=/path$/.test(Object.keys(j).find(k=>j[k]===v)||'')?shortPath(v,known):String(v??'')}
  else t=String(input)}
 if(o!=null){let j=null;try{j=JSON.parse(o)}catch(e){}
  if(typeof j==='string')o=j;
  else if(j&&typeof j==='object'){const sp=j.structuredPatch;
   o=Array.isArray(sp)?sp.flatMap(x=>x.lines||[]).filter(l=>/^[+-]/.test(l)).join('\n')
    :j.file?.content!=null?String(j.file.content)
    :j.output??j.stdout??(j.stderr||null)??(Array.isArray(j.filenames)?j.filenames.map(x=>shortPath(x,known)).join('\n'):null)??(typeof j.content==='string'?j.content:null)}}
 return{t:String(t).split('\n')[0],out:o==null?null:String(o)}}
const lines=n=>Math.max(1,Math.min(4,Math.ceil(Math.sqrt(n||1))));
const doingOf=(t,ag)=>{const x=(t.tools||[]).at(-1);if(!x)return`${ag} is working on it.`;const w=String(x.shown||'').split('\n')[0];return x.name==='Bash'?`${ag} is running ${w.slice(0,60)}.`:/Edit|Write/.test(x.name)?`${ag} is changing ${w.slice(0,80)}.`:`${ag} is reading ${split(w)[1]||w}.`};
function hostTurns(sid,s){const d=DET.get(sid)?.turns;if(!d){detail(sid);return null}const ag=C.agentName(s?.agent);
 /* `! huddle turn CODE` brought a teammate's words in: the turn is theirs, with their words */
 /* the words go in as the output of a shell line, which is no prompt of its own: the turn that starts as Huddle
    releases them is theirs */
 const relAt=t=>{const r=[...ROWS,...(MEM.past.get(sid)||[])].filter(r=>r.kind==='receipt'&&r.state==='released'&&r.at>=t-90000&&r.at<=t+10000).at(-1);return r?[0,r.code]:null};
 const byCode=c=>[...ROWS,...(MEM.past.get(sid)||[])].find(r=>r.code===c&&(r.kind==='suggestion'||r.kind==='prompt'));
 return d.map((x,i)=>{const T=x.turn,bang=/^!\s*huddle turn\s+(\w+)/.exec(T.prompt||'')||(!T.prompt&&relAt(T.started_at)),br=bang&&byCode(bang[1]),f=br?{by:br.person,q:br.text,via:br.kind==='prompt'?'prompt':'suggest'}:unframe(T.prompt),by=f?.by||T.suggested_by||T.by||s?.person,running=!T.ended_at&&!T.how&&i===d.length-1&&!s?.end;
  return{by,at:T.started_at,end:T.ended_at,q:f?.q||T.prompt||'',via:f?.via||(T.suggested_by?'suggest':T.source==='guest'?'prompt':null),said:running?doingOf(x,ag):brief(T.reply),reply:running?null:T.reply,run:running,how:T.how,tools:x.tools,
   files:(x.files||[]).map(z=>{const[a,b]=split(z.path);return[a,b,lines((z.added||0)+(z.removed||0))]})}})}
/* a teammate's session followed: events before this page began to follow (what was done), content since (what was said) */
function followTurns(F){const ev=F.events.filter(e=>e.kind!=='overlap').sort((a,b)=>a.seq-b.seq),out=[];let t=null;
 const open=(e)=>{t={by:F.person,at:e.at,seq:e.seq,ev:[],files:[],grey:true};out.push(t)};
 for(const e of ev){if(e.kind==='prompt'||(!t||t.end)&&e.kind!=='start'&&e.kind!=='stop'&&e.kind!=='end')open(e);if(!t)continue;
  if(e.kind==='tool'){t.ev.push(e);if(e.target&&/edit|write/i.test(e.class||'')){const[a,b]=split(e.target),f=t.files.find(f=>f[0]+f[1]===e.target);if(f)f[2]=Math.min(4,f[2]+1);else t.files.push([a,b,1])}}
  if(e.kind==='stop'||e.kind==='end')t.end=e.at}
 const bySeq=q=>[...out].reverse().find(x=>x.seq<=q);
 for(const c of F.content.slice().sort((a,b)=>a.seq-b.seq)){let tt=c.kind==='prompt'?out.find(x=>x.seq===c.seq):bySeq(c.seq);
  if(!tt){tt={by:F.person,at:c.at,seq:c.seq,ev:[],files:[]};out.push(tt);out.sort((a,b)=>a.seq-b.seq)}
  if(c.kind==='prompt'){const f=unframe(c.prompt);tt.q=f?.q||c.prompt;tt.grey=false;tt.steps=tt.steps||[];if(f){tt.by=f.by;tt.via=f.via}}
  else if(c.kind==='stop'){tt.end=tt.end||c.at;if(c.reply){tt.reply=c.reply;tt.said=brief(c.reply)}}
  else if(c.kind==='tool'){tt.steps=tt.steps||[];const ev1=ev.find(e=>e.seq===c.seq&&e.kind==='tool'),w=stepWords(c.tool,c.command??c.input,c.output,ev1?.target,tt.files.map(f=>f[0]+f[1])),o=w.out,L=String(o??'').replace(/\s+$/,'').split('\n');
   tt.steps.push({at:c.at,tool:c.tool||'Tool',t:w.t,out:o&&o.trim()?L.slice(0,4).join('\n'):null,more:o&&o.trim()?Math.max(0,L.length-4):0});if(!tt.q)tt.grey=true}}
 /* what this person sent and the host copied in is theirs, with their words, though it came before they followed */
 for(const r of ROWS)if(r.session===F.sid&&(r.kind==='suggestion'||r.kind==='prompt')&&r.text){const rc=ROWS.find(x=>x.kind==='receipt'&&x.code===r.code&&x.state==='released');if(!rc)continue;
  const tt=out.find(x=>x.grey&&x.at>=rc.at-2000&&x.at-rc.at<10*MIN);if(tt){tt.grey=false;tt.q=r.text;tt.by=me();tt.via=r.kind==='prompt'?'prompt':'suggest'}}
 const ag=C.agentName(sessOf(F.sid)?.agent||F.host?.agent);
 for(const t of out){if(t.grey){const n=t.ev.length;const tg=[...new Set(t.ev.map(e=>e.target).filter(x=>x&&!t.files.some(f=>f[0]+f[1]===x)))].slice(0,2);t.did=n?`${NUM[n]||n} tool call${n===1?'':'s'}${tg.length&&!t.files.length?': '+tg.join(', '):''}`:'No tool calls';t.q=null}
  else if(!t.said){const st=t.steps?.at(-1);if(st)t.said=t.steps.length>1?`${ag} ran ${t.steps.length} steps, the last ${st.t}.`:`${ag} ran ${st.t}.`;else if(t.ev.length)t.said=`${ag} ran ${t.ev.at(-1).target||t.ev.at(-1).tool}.`}}
 for(const t of out)if(!t.grey&&!t.said&&!t.steps?.length&&t.end&&t.end<F.at)t.said=`It ended at ${hm(t.end)}, before you followed: what ${ag} answered is not here.`;
 const last=out.at(-1);if(last&&!last.end){last.run=true;if(last.steps?.length)last.steps.at(-1).now=true}
 return out}

/* ================================================================ the model of one session, as the screen draws it */
const L=(p,from,o={})=>({p,from,...o});
const R=(p,phrase,act,o={})=>({p,phrase,act,...o});
const lnk=(t,f)=>D.lnk(t,f);
const btn=(t,f,c='k',o)=>D.btn(t,f,c,o);
const stat=(b,m)=>h('p',{cls:'sx-st'},h('b',{},b),m||null);
const wait=o=>{const w=h('div',{cls:'sx-w'+(o.cls?' '+o.cls:''),role:o.role||null},o.small?h('small',{},o.small):null,o.q?h('q',{},C.marked(o.q)):null,o.p?h('p',{},o.p):null,o.m?h('p',{cls:'m'},o.m):null,o.acts?D.row(...o.acts):null,o.after||null);if(o.who)w.style.setProperty('--who',col(o.who));return w};
const from=(p,at,what)=>h('span',{},h('b',{},nm(p)),` ${what}, ${hm(at)}`);
const acts=(...k)=>h('div',{cls:'sx-acts'},...k);
const said=sid=>{const m=UI.msg.get(sid);return m&&Date.now()-m.at<20*MIN?m:null};
const note=(sid,kind,o={})=>{UI.msg.set(sid,{kind,at:Date.now(),...o});save();UI.anim={sid,kind,at:Date.now()};C.redraw()};
const code=sid=>C.CODES.get('sx:'+sid)||null;
const setWhat=(sid,what,o={})=>{const c=C.CODES.get('sx:'+sid);if(c)Object.assign(c,{what,...o});UI.lastWhat={sid,what,...o};C.redraw()};
const winBlock=(sid,what,back)=>D.wcode(code(sid).code,what,()=>{C.CODES.delete('sx:'+sid);back?.();C.redraw()});
/* what the window allows here now: it cannot open (no screen), or it opened three times in ten minutes */
function winNow(){const w=H?.windows;if(!w)return null;if(w.ok===false)return{kind:'none',why:w.why};if(w.left===0)return{kind:'limit',at:w.free_at};if(w.open)return{kind:'open'};return null}
async function ask(sid,p,then,what){if(UI.busy)return;UI.busy=true;UI.err=null;try{const r=await D.ask('sx:'+sid,p);if(!r.ok){UI.err={sid,text:r.error,why:r.why};C.redraw()}else{then?.(r);H&&(HKEY='');}return r}finally{UI.busy=false;C.redraw()}}

/* the host's own session (alice) */
function hostModel(sid){
 const s=sessOf(sid),Hh=hostedOf(sid),Hs=hostableOf(sid),ht=haltOf(sid),lo=leftOf(sid),last=MEM.last.get(sid),now=Date.now(),ag=C.agentName(s?.agent||Hh?.agent||Hs?.agent);
 /* a turn Huddle ended at its first tool call while the wheel was taken back has no end of its own: say so */
 {const was=MEM.halt.get(sid);if(ht&&(!was||was.until)){MEM.halt.set(sid,{at:ht.at,until:null});save()}else if(!ht&&was&&!was.until){MEM.halt.set(sid,{...was,until:now});save()}}
 const turns=(hostTurns(sid,s)||[]).map(t=>{const hw=MEM.halt.get(sid),x=(t.tools||[]).at(-1);if(t.run&&hw&&x&&x.at>hw.at&&(!hw.until||x.at<hw.until)){const w=String(x.shown||'').split('\n')[0].slice(0,60);return{...t,run:false,end:x.at,halted:true,reply:null,said:`Huddle ended this turn at ${w}: you had taken the wheel back.`}}return t});if(!turns.length&&s)turns.push({by:me(),at:s.start,q:s.line?.text||'',said:'',files:[]});
 const live=rowsOf(sid),rows=Hh||!MEM.past.get(sid)?.length?live:[...MEM.past.get(sid),...live.filter(x=>!MEM.past.get(sid).some(y=>y.id===x.id&&y.at===x.at))],hostAt=Hh?.since??last?.since??null;
 /* when hosting ended, and why: the last "hosting ended" row after it began, or the page saw it go */
 const endRow=[...rows].reverse().find(r=>r.kind==='note'&&/^hosting ended/.test(r.note||'')&&(!hostAt||r.at>=hostAt));
 const hostEnd=Hh?null:endRow?endRow.at:MEM.gone.get(sid)||null;
 const endWhy=endRow?.note?.replace(/^hosting ended:\s*/,'')||'';
 /* lanes: the host, then each guest in the order they came, then whoever may join */
 const lanes=[L(me(),s?.start||turns[0]?.at||now)],seen=new Set([me()]);
 const joins=rows.filter(r=>r.kind==='joined'&&r.person&&(!hostAt||r.at>=hostAt-1000));
 for(const r of joins){if(seen.has(r.person))continue;seen.add(r.person);const lv=rows.find(x=>x.kind==='left'&&x.person===r.person&&x.at>r.at);const g=Hh?.guests?.find(x=>x.person===r.person);
  lanes.push(L(r.person,g?.since||r.at,{to:lv?lv.at:!Hh&&hostEnd?hostEnd:null,fresh:UI.anim?.kind==='join'&&UI.anim.p===r.person}))}
 for(const g of Hh?.guests||[])if(!seen.has(g.person)){seen.add(g.person);lanes.push(L(g.person,g.since))}
 if(!Hh&&last&&hostEnd)for(const g of last.guests||[])if(!seen.has(g.person)){seen.add(g.person);lanes.push(L(g.person,g.since,{to:hostEnd}))}
 const may=(Hh?.may_join||Hs?.may_join||[]).filter(m=>!seen.has(m.person));
 if(Hh)for(const m of may)lanes.push(L(m.person,Hh.since,{may:'host',until:m.until}));
 else if(Hs&&Hs.ok&&!hostEnd)for(const m of may)lanes.push(L(m.person,null,{may:'offer',until:m.until}));
 /* the wheel: who drove from when, from the rows; the lease now */
 const drive=[];for(const r of rows)if(r.kind==='driver'&&r.person&&(!hostAt||r.at>=hostAt-1000))drive.push([r.at,/^you took back|ended|expired/i.test(r.note||'')||r.person===me()?me():r.person]);
 if(Hh?.driver&&!drive.some(([,p])=>p===Hh.driver.person))drive.push([Hh.driver.since,Hh.driver.person]);
 drive.sort((a,b)=>a[0]-b[0]);
 const lease=Hh?.driver?{p:Hh.driver.person,from:Hh.driver.since,until:Hh.driver.until}:null;
 const lastL=MEM.lease.get(sid),backNow=!lease&&UI.anim?.sid===sid&&UI.anim.kind==='taken'&&now-UI.anim.at<3000&&lastL?{p:lastL.person,until:lastL.until}:null;
 /* what was sent: each guest's words, with what became of them */
 const marks=[];
 for(const r of rows){if((r.kind==='suggestion'||r.kind==='prompt')&&r.code&&r.person){const rc=rows.find(x=>x.kind==='receipt'&&x.code===r.code&&x.at>=r.at);const wt=Hh?.waiting?.find(w=>w.code===r.code);
  const fate=wt?'wait':rc?.state==='released'?'copied':rc?.state==='ignored'?'dropped':rc?'expired':now-r.at>=TTL*MIN-5000?'expired':'dropped';
  marks.push({p:r.person,at:r.at,role:r.kind==='prompt'?'prompt':'suggest',fate,q:r.text,code:r.code,self:r.kind==='prompt',fresh:UI.anim?.code===r.code})}}
 for(const w of Hh?.waiting||[])if(!marks.some(m=>m.code===w.code))marks.push({p:w.person,at:w.at,role:w.role==='prompt'?'prompt':'suggest',fate:'wait',q:w.text,code:w.code,self:w.role==='prompt'});
 /* a halt: from when it held, and when it was let go on */
 let halt=null;if(ht)halt={at:ht.at||(hostEnd||now-60000),why:ht.why,running:ht.running};else{const rr=[...rows].reverse().find(r=>r.kind==='halt'&&/resumed/.test(r.note||''));const r0=rr&&[...rows].reverse().find(r=>r.kind==='halt'&&r.at<rr.at&&!/resumed/.test(r.note||''));if(rr&&r0)halt={at:r0.at,until:rr.at}}
 const restart=lo||ht&&ht.at==null?{at:UP?Math.max(UP,s?.start||0):null,x:UP?null:Math.max(lo?.started_at||0,s?.start||0)}:null;
 return{kind:'host',dWho:[...drive].reverse().find(([,p])=>p!==me())?.[1]||null,rows,sid,s,ag,label:s?.label||Hh?.label||Hs?.label||lo?.label||'',turns,lanes,drive,lease,back:backNow,marks,halt,restart,hostAt,hostEnd,endWhy,Hh,Hs,lo,ht,now,
  left:lo?{state:MEM.left.has(sid)?'left':'runs',unchecked:lo.checked===false,at:lo.started_at}:null,agentEnd:s?.end&&!lo?s.end:null}}

/* a teammate's session: joined as a guest (hosted), or followed in full */
function guestModel(sid,F){if(joinedOf(sid)?.you==='driver'&&!driveUntil(joinedOf(sid))&&Date.now()-ACCAT>1500)ACCAT=0;const J0=joinedOf(sid)?.joined?joinedAt(sid)-1000:0;if(F?.auto&&F.on&&joinedOf(sid)?.joined===false){F.on=false;F.ended={at:Date.now(),why:'hosting'};A.followStop().catch(()=>{})}const s=sessOf(sid),j=joinedOf(sid),now=Date.now(),host=s?.person||j?.host||F?.person,ag=C.agentName(s?.agent||j?.agent);
 const turns=F?followTurns(F):[];if(!turns.length&&s){
  /* not followed: what the team's day has, the stretches it worked in, each with its count of steps (no words) */
  const bm=s.bucket_ms||0,act=(s.activity||[]).filter(x=>x[1]>0).sort((a,b)=>a[0]-b[0]),runs=[];for(const[i,n]of act){const r=runs.at(-1);if(r&&i-r.b<=1){r.b=i;r.n+=n}else runs.push({a:i,b:i,n})}
  if(bm&&runs.length>1)for(const r of runs.slice(-4)){const a=s.start+r.a*bm,b=Math.min(s.last_at||now,s.start+(r.b+1)*bm);turns.push({by:host,at:a,grey:true,did:`${NUM[r.n]||r.n} step${r.n===1?'':'s'}, ${hm(a)} to ${hm(b)}`,files:[]})}
  else{const n=runs.reduce((a,x)=>a+x.n,0);turns.push({by:host,at:s.start,grey:true,did:n?`${NUM[n]||n} ${n===1?'step':'steps'} so far, the last at ${hm(s.last_at||s.start)}`:'Nothing yet',files:[]})}}
 const lanes=[L(host,s?.start||turns[0]?.at||now)];
 if(j&&j.joined!==false){for(const g of j.guests||[])if(g!==host)lanes.push(L(g,joinedAt(sid)))}
 else if(j&&j.joined===false&&UI.sent.get('joinedAt:'+sid))lanes.push(L(me(),UI.sent.get('joinedAt:'+sid),{to:UI.sent.get('leftAt:'+sid)||now}));
 const followAt=F?F.at:null;
 const g0=!j?.joined&&!F?.on&&gotWatch(host,s)[0];if(g0&&!lanes.some(l=>l.p===me()))lanes.push(L(me(),null,{may:'offer',until:g0.expires_at}));
 if(F&&!lanes.some(l=>l.p===me()))lanes.push(L(me(),F.at,{follow:1,to:F.ended?F.ended.at:null}));
 const drive=[];for(const r of ROWS)if(r.session===sid&&r.kind==='driver'&&r.at>=J0){if(/^you drive/.test(r.note||''))drive.push([r.at,me()]);else{const w=/^(\S+) drives now/.exec(r.note||'');if(w)drive.push([r.at,w[1]])}}
 if(!j?.joined)drive.length=0;
 if(j?.driver&&j.driver!==host&&!drive.some(d=>d[1]===j.driver))drive.push([drivesAt(sid)||now-1000,j.driver]);
 const mineRows=ROWS.filter(r=>r.session===sid&&(r.kind==='suggestion'||r.kind==='prompt')&&r.person===me()&&r.at>=J0);for(const x of UI.sent.get('rows:'+sid)||[])if(!mineRows.some(r=>r.code===x.code))mineRows.push(x);
 const marks=[];if(j?.joined||F)for(const x of mineRows){const rc=ROWS.filter(r=>r.kind==='receipt'&&r.code===x.code).at(-1);marks.push({p:me(),at:x.at,role:x.kind==='prompt'?'prompt':'suggest',fate:rc?.state==='released'?'copied':rc?.state==='ignored'||rc?.state==='dropped'?'dropped':rc&&rc.state!=='queued'?'expired':'sent',q:x.text,code:x.code,self:x.kind==='prompt',lost:j&&!j.joined,rc})}
 return{kind:F&&!j?'follow':'guest',sid,s,ag,host,label:s?.label||j?.label||F?.host?.label||'',turns,lanes,drive,marks,now,j,F,followAt,
  lease:j?.you==='driver'&&driveUntil(j)?{p:me(),until:driveUntil(j)}:null,lost:(j&&j.host_online===false)||(F&&F.lostAt)?(F?.lostAt||now):null}}

/* ================================================================ the right column: what is true now, what waits */
function hostSide(M){const{sid,ag,label,Hh,Hs,lo,ht,now}=M,c=code(sid),out=[],w=winNow(),m=said(sid),err=UI.err?.sid===sid?UI.err:null;
 const bad=err?D.bad(err.why==='windows'?`${err.text}`:err.text):null;
 /* the code for Huddle's window, where it was asked for */
 if(c){const what=c.what==='host'?`${C.list(M.lanes.filter(l=>l.may).map(l=>l.p))||'Teammates who may watch it in full'} could join ${label} and read it as it happens.`:c.what==='pass'?`${UI.pick?.p||'They'} would drive until ${hm(Date.now()+(UI.pick?.min||60)*MIN)}: each prompt waits here for you to copy it into ${ag}.`:c.what==='resume'?`${ag} in ${label} would run tool calls again, starting with the one it stopped at.`:c.what==='watch'?`${c.p} could watch your sessions in ${(M.s?.projects||[])[0]||'this project'} in full again.`:'';
  out.push(stat(c.what==='host'?`Host ${label}?`:c.what==='pass'?`Let ${UI.pick?.p} drive until ${hm(Date.now()+(UI.pick?.min||60)*MIN)}?`:c.what==='resume'?`Let ${ag} use its tools again?`:'Huddle\u2019s window asks you first.',c.what==='host'?`Huddle\u2019s window asks you first, because ${C.list(M.lanes.filter(l=>l.may).map(l=>l.p))||'they'} would see the session in full.`:'Huddle\u2019s window asks you first.'),acts(winBlock(sid,what)));return out}
 /* a process a restart left over */
 if(lo){const ran=`Huddle started it live at ${hm(lo.started_at||M.s?.start||now)}.`;
  if(MEM.left.has(sid)){out.push(stat(`${ag} for ${label} runs on, on its own.`,`You left it running at ${hm(MEM.left.get(sid))}. Huddle does not watch it or answer it, and does not ask you again.`),acts(h('div',{},D.row(lnk('End it after all',()=>{MEM.left.delete(sid);endLeft(sid)})))));return out}
  if(lo.checked===false){out.push(acts(wait({small:M.restart.at?'since '+hm(M.restart.at):null,p:`${ag} may still run ${label}, on its own.`,m:`${ran} On this computer Huddle cannot tell whether that program is still the one it started, so it will not end it. If you know it is, quit ${ag} in your computer\u2019s list of running programs.`,acts:[btn('I have ended it',()=>{MEM.left.set(sid,Date.now());C.redraw()},'k o')]})));return out}
  out.push(acts(wait({small:M.restart.at?'since '+hm(M.restart.at):null,p:`${ag} still runs ${label}, on its own.`,m:`${ran} Huddle checked it is the one it started. Since Huddle started again${M.restart.at?' at '+hm(M.restart.at):''}, nobody sees what it does or answers what it asks. Ending it stops what it is doing now; what it changed stays.`,
   acts:[btn('End it',()=>endLeft(sid)),btn('Leave it running',()=>{MEM.left.set(sid,Date.now());note(sid,'left');C.say(`${ag} runs on, on its own.`)},'k o')],after:err?h('p',{cls:'bad',role:'alert'},err.why==='gone'?`Huddle did not end it: that process had already stopped. Nothing is left running.`:err.text):null})));return out}
 if(m?.kind==='ended-left'){out.push(stat(`${ag} for ${label} has ended.`,`It ran on its own until ${hm(m.at)}. What it changed stays.`));return out}
 /* a halt: Claude Code after a take-back */
 if(ht){const when=ht.at?hm(ht.at):null;out.push(acts(wait({small:when?'since '+when:'from before Huddle started again',p:`${ag} in ${label} stops at each tool call.`,
   m:ht.at?`You took the wheel back${M.dWho?' while '+M.dWho+' drove':''}, so Huddle stopped it at its next tool call: nothing ${M.dWho||'your guest'} started goes on without you. What you type into it yourself still goes in; it ends each turn at its first tool call.`:`You took the wheel back before Huddle started again, and the halt outlives the restart. ${ht.running?'':`${ag} is not running now: when it starts again in this folder, it stops at its first tool call too.`}`,
   acts:[w?.kind==='none'?null:w?.kind==='limit'?btn('Let it use its tools again',()=>0,'k idle',{disabled:''}):btn('Let it use its tools again',()=>ask(sid,A.letToolsRun(sid)).then(r=>{if(r?.confirm)setWhat(sid,'resume')}))],
   after:[w?.kind==='limit'?h('p',{cls:'m'},`Huddle\u2019s window opened three times in ten minutes. It can open again at ${hm(w.at)}.`):w?.kind==='none'?h('p',{cls:'m'},'Huddle cannot open its window on this computer, and only that window may let it go on.'):null,bad]})));
  if(Hh)return out}
 if(m?.kind==='resumed'&&!ht&&now-m.at<10*MIN){out.push(stat(`${ag} uses its tools again since ${hm(m.at)}.`,M.halt?.until&&M.halt.at?`It stood still for ${ago(M.halt.until-M.halt.at)}. The gap stays on its strand. ${ag} is not told: if it says it still cannot use its tools, tell it that it can.`:`The gap stays on its strand. ${ag} is not told: if it says it still cannot use its tools, tell it that it can.`))}
 /* hosted */
 if(Hh){const W=(Hh.waiting||[]).slice().sort((a,b)=>a.at-b.at),n=W.length;
  if(n){const blocks=[];const shown=UI.all8?W:n>=8?W.slice(0,1):W.slice(0,3);shown.forEach((x,i)=>blocks.push(waitBlock(M,x,i===0,n>1?`${i+1} of ${n}`:null)));
   if(n>=8&&!UI.all8)blocks.push(wait({cls:'more',small:`${n-1} more, the newest at ${hm(W.at(-1).at)}`,p:'Eight is as many as wait at once: what anyone sends now is refused, and they are told.',m:`Each drops by itself ${TTL} minutes after it came.`,acts:[lnk('Show all eight',()=>{UI.all8=true;C.redraw()})]}));
   else if(n>3&&!UI.all8)blocks.push(wait({cls:'more',small:`${n-3} more`,p:`${n-3} more wait, the newest at ${hm(W.at(-1).at)}.`,acts:[lnk(`Show all ${NUM[n]?.toLowerCase()||n}`,()=>{UI.all8=true;C.redraw()})]}));
   out.push(acts(...blocks));if(bad)out.push(bad);return out}
  if(m?.kind==='copied'&&!ROWS.some(r=>r.kind==='receipt'&&r.code===m.code&&r.state==='released')){out.push(acts(h('div',{cls:'sx-in'},wait({cls:'calm',who:m.p,small:from(m.p,m.wat,m.role==='prompt'?'drives, and wrote':'suggested'),q:m.q,p:m.copied===false?`Copy it from here, then paste it into ${ag}: the browser did not let Huddle copy it.`:`Copied. Paste it into ${ag}.`,m:(m.line?`It is one line that brings ${m.p}\u2019s words in, marked as theirs; ${ag} acts on it because you typed it. ${m.p} sees that you took it once it runs.`:`It is framed as ${m.p}\u2019s, so ${ag} knows who asked. ${m.p} sees that you took it.`),acts:m.copied!==false?null:[lnk('Copy it',()=>{navigator.clipboard?.writeText(m.text).then(()=>C.say('Copied.')).catch(()=>{})})]}))));return out}
  if(m?.kind==='dropped'){out.push(acts(h('div',{cls:'sx-in'},wait({cls:'calm',who:m.p,small:from(m.p,m.wat,m.role==='prompt'?'drives, and wrote':'suggested'),q:m.q,p:`Dropped. Nothing of it reached ${ag}.`,m:`${m.p} sees that you did not take it.`}))));return out}
  if(UI.pick&&UI.pick.sid===sid){out.push(pickBlock(M));return out}
  const ex=M.marks.filter(x=>x.fate==='expired'&&x.at>=Hh.since).at(-1);if(ex&&now-ex.at<TTL*MIN+10*MIN&&!m){out.push(acts(wait({cls:'calm',who:ex.p,small:from(ex.p,ex.at,ex.role==='prompt'?'drives, and wrote':'suggested'),q:ex.q,p:`It dropped by itself at ${hm(ex.at+TTL*MIN)}, after ${TTL} minutes.`,m:`${ex.p} was told it did not reach ${ag}. Ask ${ex.p} to send it again if you want it now.`})));return out}
  /* the wheel */
  if(UI.pick&&UI.pick.sid===sid){out.push(pickBlock(M));return out}
  const tb=[...M.rows].reverse().find(r=>r.kind==='driver');const tm=m?.kind==='taken'?m:tb&&/^you took back/.test(tb.note||'')&&now-tb.at<30*MIN?{kind:'taken',at:tb.at,p:tb.person,dropped:+(/(\d+) waiting prompt/.exec(tb.note)?.[1]||0)}:null;
  if(tm&&!Hh.driver&&!(m?.kind==='resumed'&&m.at>tm.at)){const m=tm;out.push(stat(`You took the wheel back at ${hm(m.at)}.`,`${m.dropped?`${m.p}\u2019s ${m.dropped===1?'prompt':'prompts'} that waited ${m.dropped===1?'was':'were'} dropped, and ${m.p} was told. `:''}${m.p} may still suggest, and may drive again when you let them.`),acts(h('div',{},D.row(lnk(`Take back ${m.p}\u2019s right to drive`,()=>ask(sid,A.hostTake(sid,true),r=>{C.say(r.said||'');UI.msg.delete(sid)}))))));return out}
  if(m?.kind==='resumed'&&!ht&&!Hh.driver&&now-m.at<10*MIN)return out;
  if(Hh.driver){out.push(stat(`${Hh.driver.person} drives ${label} until ${hm(Hh.driver.until)}.`,`Each prompt ${Hh.driver.person} writes waits here for you to copy into ${ag}. ${C.list(M.lanes.filter(l=>!l.may&&l.p!==me()&&l.p!==Hh.driver.person&&!l.to).map(l=>l.p))?C.list(M.lanes.filter(l=>!l.may&&l.p!==me()&&l.p!==Hh.driver.person&&!l.to).map(l=>l.p))+' may still suggest.':''}`));if(bad)out.push(bad);return out}
  const ended=MEM.lease.get(sid);if(ended&&ended.until<=now+60000&&now-ended.until<30*MIN){out.push(stat(`${ended.person}\u2019s ${ended.until-ended.since>=55*MIN&&ended.until-ended.since<=65*MIN?'hour':'time'} ended at ${hm(ended.until)}.`,`You drive again. ${ended.person} may still suggest.`),acts(h('div',{},D.row(lnk(`Let ${ended.person} drive again`,()=>{UI.pick={sid,p:ended.person,min:60};C.redraw()})))));return out}
  const gs=Hh.guests||[],lastJ=gs.slice().sort((a,b)=>b.since-a.since)[0];
  if(gs.length&&now-lastJ.since<10*MIN)out.push(stat(`${lastJ.person} joined at ${hm(lastJ.since)}.`,`${C.list(gs.map(g=>g.person))} ${gs.length===1?'reads':'read'} ${label} as it happens and may suggest. What they suggest waits here for you; nothing reaches ${ag} unless you copy it in.`));
  else if(gs.length)out.push(stat(`You host ${label} since ${hm(Hh.since)}.`,`${C.list(gs.map(g=>g.person))} ${gs.length===1?'is':'are'} in it. Nothing reaches ${ag} unless you copy it in. ${holdWords(Hh)}`));
  else out.push(stat(`You host ${label} since ${hm(Hh.since)}.`,`${(Hh.may_join||[]).length?'Nobody has joined yet. ':'Nobody may join it yet. '}${holdWords(Hh)}`));
  if(bad)out.push(bad);return out}
 /* not hosted (any more) */
 if(M.hostEnd&&now-M.hostEnd<60*MIN&&!lo){const who=C.list(M.lanes.filter(l=>l.to&&l.p!==me()).map(l=>l.p));const told=who?` ${who} ${M.lanes.filter(l=>l.to&&l.p!==me()).length===1?'was':'were'} told.`:'';
  const why=M.endWhy;const agentGone=/session ended|agent|stopped running|ended$/i.test(why)&&M.s?.end;
  if(agentGone){out.push(stat(`${ag} stopped at ${hm(M.s.end)}, and hosting with it.`,`${told.trim()} There is nothing left to host.`));return out}
  const page=/page/i.test(why),rst=/start|restart/i.test(why),you=m?.kind==='stopped'||/you stopped|stopped hosting|you no longer/i.test(why);
  out.push(stat(you?`You stopped hosting at ${hm(M.hostEnd)}.`:rst?`Hosting ended at ${hm(M.hostEnd)}, when Huddle started again.`:`Hosting ended at ${hm(M.hostEnd)}.`,you?`${who?who+' '+(who.includes(' and ')?'were':'was')+' told, and '+(who.includes(' and ')?'are':'is')+' no longer in it. ':''}${(Hs?.may_join||[]).length?`${C.list(Hs.may_join.map(x=>x.person))} may still follow it in full, as you let ${Hs.may_join.length>1?'them':Hs.may_join[0].person}.`:`Only you see ${label} in full again.`}`:page?`No Huddle page was open on this computer for half a minute.${told}`:rst?`Hosting does not outlive Huddle.${told} ${ag} itself went on, on your computer.`:`${why?why.replace(/^./,c=>c.toUpperCase())+'.':''}${told}`));
  if(Hs?.ok)out.push(acts(h('div',{},D.row(hostBtn(M,'Host it again','k o')))));return out}
 if(Hs){const mj=Hs.may_join||[];/* who may watch in full sees it already, hosted or not: hosting is what lets them write */const only=mj.length?`Only you write to ${label}.`:`Only you see ${label} in full.`;
  if(!Hs.ok){out.push(stat(only,Hs.said||Hs.why||''));return out}
  if(w?.kind==='none'){out.push(stat(only,`It runs in ${ag}, on your computer.`),acts(wait({cls:'calm',p:`Huddle cannot open its window on this computer, so it cannot host ${label}.`,m:'Hosting lets teammates read a session in full, and only that window may allow it, by whoever sits at this computer. There is no screen here for it.'})));return out}
  if(!mj.length){out.push(stat(only,`It runs in ${ag}, on your computer. Nobody in ${(M.s?.projects||[])[0]||'this project'} may watch your sessions in full, so nobody could join it yet.`),acts(letWatch(M)));return out}
  if(w?.kind==='limit'){const mins=Math.max(1,Math.ceil((w.at-now)/MIN));out.push(stat(only,`It runs in ${ag}, on your computer.`),acts(h('div',{},D.row(btn(`Host ${label}`,()=>0,'k idle',{disabled:'',title:`Huddle\u2019s window opens again at ${hm(w.at)}`})),h('p',{cls:'sx-key'},h('b',{cls:'b'},'Huddle\u2019s window opened three times in ten minutes. '),`It can open again at ${hm(w.at)}, ${mins===1?'a minute':mins+' minutes'} from now. That limit keeps a page from asking you again and again.`))));return out}
  out.push(stat(only,`It runs in ${ag}, on your computer. ${C.list(mj.map(x=>x.person))} may follow it in full now. Host it, and ${mj.length>1?'they':mj[0]?.person} can join: they read along and may suggest. Nothing they write reaches ${ag} unless you copy it in.`),
   acts(h('div',{},D.row(hostBtn(M,`Host ${label}`,'k')),h('p',{cls:'sx-key'},'Hosting lasts while a Huddle page is open on this computer: with none open for half a minute, it ends. If this computer sleeps, it goes on when it wakes, and guests join again.'),bad)));return out}
 if(M.agentEnd){out.push(stat(`${ag} in ${label} stopped at ${hm(M.agentEnd)}.`,'There is nothing to host.'));return out}
 out.push(stat(`Only you see ${label} in full.`,H?'':'Reading what Huddle says\u2026'));return out}
const holdWords=Hh=>Hh.held_by==='terminal'?'You host it from outside this page; it ends when that stops.':'While you host it, a Huddle page must be open on this computer: close the last one and hosting ends after half a minute. If the computer sleeps, hosting goes on when it wakes; until then guests see that it does not answer.';
const hostBtn=(M,t,c)=>btn(t,()=>ask(M.sid,A.host(M.sid)).then(r=>{if(r?.confirm)setWhat(M.sid,'host')}),c);
function letWatch(M){const ppl=(ACC?.people||[]).map(p=>p.person).filter(p=>p!==me());if(!ppl.length)return h('p',{cls:'sx-key'},'Nobody else is in this project yet.');UI.watchP=UI.watchP&&ppl.includes(UI.watchP)?UI.watchP:ppl[0];
 return h('p',{cls:'sx-sent2'},'Let ',D.pick(UI.watchP,ppl,v=>{UI.watchP=v;C.redraw()},'Who'),' watch your sessions in full, then host it. ',lnk('Let them',()=>ask(M.sid,A.grant(UI.watchP,'watch-full',(M.s?.projects||[])[0]||null,8*60,null)).then(r=>{if(r?.confirm)setWhat(M.sid,'watch',{p:UI.watchP})})))}
/* a waiting input, at the top right: who, when, the words, Copy (the one filled button) and Drop */
function waitBlock(M,w,first,count){const ag=M.ag,left=w.expires_at||w.at+TTL*MIN,p=w.person;
 return wait({who:p,small:h('span',{},h('b',{},p),` ${w.role==='prompt'?'drives, and wrote':'suggests'}, ${hm(w.at)}${count?'  \u00b7  '+count:''}`),q:w.text,
  acts:[D.btn(`Copy for ${ag}`,()=>copyIt(M,w),first?'k':'k o'),D.btn('Drop',()=>dropIt(M,w),'k o')],
  m:first?`It drops by itself at ${hm(left)} if you do nothing. ${p} is told either way.`:null})}
/* Claude Code and Codex act on a teammate's words only when the person typed the line that brings them in (`!` runs
   it in the session's shell, and Huddle releases the words then, framed as the teammate's); pasting the framed words
   themselves is refused there. So for them Copy gives that one line, and the words wait until it runs. */
const BANG=new Set(['claude-code','codex']);
async function copyIt(M,w){if(UI.busy)return;UI.busy=true;try{const line=BANG.has(M.s?.agent||M.Hh?.agent);const r=line?{text:`! huddle turn ${w.code}`}:await A.hostCopy(w.code);let ok=true;try{await navigator.clipboard.writeText(r.text)}catch(e){ok=false}
  note(M.sid,'copied',{p:w.person,wat:w.at,q:w.text,role:w.role,text:r.text,code:w.code,copied:ok,line});C.say(ok?(line?`Copied. Paste it into ${M.ag} and press Enter.`:`Copied. Paste it into ${M.ag}.`):`Copy it from the page: the browser did not let Huddle copy it.`)}
 catch(e){UI.err={sid:M.sid,text:e.message,why:e.why};C.say(e.message)}finally{UI.busy=false;HKEY='';C.redraw()}}
async function dropIt(M,w){if(UI.busy)return;UI.busy=true;try{const r=await A.hostDrop(w.code);note(M.sid,'dropped',{p:w.person,wat:w.at,q:w.text,role:w.role,code:w.code});C.say(r.said||'Dropped.')}catch(e){UI.err={sid:M.sid,text:e.message,why:e.why};C.say(e.message)}finally{UI.busy=false;HKEY='';C.redraw()}}
async function endLeft(sid){const r=await ask(sid,A.leftoverEnd(sid));if(r?.ok){note(sid,'ended-left');MEM.left.delete(sid)}}
/* letting someone drive: for how long, in a sentence; the band is previewed past now */
const LEN=[[30,'half an hour'],[60,'an hour'],[120,'two hours'],[240,'four hours'],[480,'eight hours']];
/* a drive right given before and still live: passing the wheel again uses it, so its end is the end, not a new time */
const liveDrive=(sid,p)=>(ACC?.grants||[]).find(g=>g.given&&g.live&&g.right==='drive'&&g.grantee===p&&(g.session===sid||!g.session)&&g.expires_at>Date.now());
function pickBlock(M){const P=UI.pick,ag=M.ag,w=winNow(),old=liveDrive(M.sid,P.p),until=old?old.expires_at:Date.now()+P.min*MIN;
 return acts(h('div',{},old?h('p',{cls:'sx-sent2'},`Let ${P.p} drive again, until ${hm(until)}: the right you gave at ${hm(old.issued_at)} still runs until then.`):h('p',{cls:'sx-sent2'},`Let ${P.p} drive for `,D.pick(dur(P.min),LEN,v=>{P.min=v;C.redraw()},`How long ${P.p} drives`),`, until ${hm(until)}.`),
  h('p',{cls:'sx-key'},`Each prompt ${P.p} writes waits here, as a suggestion does, and goes to ${ag} only when you copy it in. You can take the wheel back at once.`),
  w?.kind==='limit'?h('p',{cls:'sx-key'},h('b',{},'Huddle\u2019s window opened three times in ten minutes. '),`It can open again at ${hm(w.at)}.`):null,
  D.row(btn(`Let ${P.p} drive`,()=>ask(M.sid,A.hostPass(M.sid,P.p,P.min)).then(r=>{if(r?.confirm){setWhat(M.sid,'pass');UI.anim={sid:M.sid,kind:'lend',at:Date.now()}}}),'k o',w?.kind==='limit'||w?.kind==='none'?{disabled:''}:{}),lnk('Not now',()=>{UI.pick=null;C.redraw()})),UI.err?.sid===M.sid?D.bad(UI.err.text):null))}
function hostWho(M){const out=[],Hh=M.Hh,d=Hh?.driver?.person,ht=M.ht;
 if(M.lo)return[R(me(),`started it live at ${hm(M.lo.started_at||M.s?.start||M.now)}${M.lo.folder?', in '+M.lo.folder:''}`)];
 out.push(R(me(),Hh?(d?'host it':ht?'host it and drive again':M.drive.length?'host it and drive':'host it'):`${M.ag} on your computer`,Hh?lnk('Stop hosting',()=>ask(M.sid,A.hostEnd(M.sid),r=>{note(M.sid,'stopped');MEM.gone.set(M.sid,Date.now());C.say(r.said||'')})):null));
 for(const l of M.lanes.slice(1)){const md=Hh?.may_drive?.find(x=>x.person===l.p),g=Hh?.guests?.find(x=>x.person===l.p);
  if(l.may){out.push(R(l.p,`may join, until ${hm(l.until)}`,null,{off:1}));continue}
  if(l.to){out.push(R(l.p,`was in it ${hm(l.from)} to ${hm(l.to)}`,null,{gone:1}));continue}
  if(d===l.p){out.push(R(l.p,`drives until ${hm(Hh.driver.until)}`,lnk('Take the wheel back',()=>take(M))));continue}
  const was=M.drive.filter(([,p])=>p===l.p);const w1=was.at(-1),w2=w1&&(M.drive.find(([t,p])=>t>w1[0]&&p!==l.p)?.[0]||M.now),phrase=was.length?`drove ${was.length>1?(was.length===2?'twice':was.length+' times')+', last ':''}${hm(w1[0])===hm(w2)?'at '+hm(w2)+', for less than a minute':hm(w1[0])+' to '+hm(w2)}`:`since ${hm(l.from)}`;
  out.push(R(l.p,phrase,!Hh||UI.pick?.sid===M.sid&&UI.pick.p===l.p||Hh?.driver?null:md&&!md.why?lnk(was.length?`Let ${l.p} drive again`:`Let ${l.p} drive`,()=>{UI.pick={sid:M.sid,p:l.p,min:60};UI.err=null;UI.msg.delete(M.sid);C.redraw()}):md?.why&&!d?h('span',{},`may not drive: ${md.why}`):null))}
 return out}
async function take(M){const lease=M.Hh?.driver;const r=await ask(M.sid,A.hostTake(M.sid,false));if(r?.ok){const n=+(/(\d+) waiting prompt/.exec(r.said||'')?.[1]||0);note(M.sid,'taken',{p:lease?.person,dropped:n});MEM.lease.set(M.sid,{...lease,until:lease?.until});C.say(r.said||'You drive again.')}}

/* the guest's side (bob): joined, suggesting, driving; or following in full */
function guestSide(M){const{sid,ag,host,label,j,F,now}=M,out=[],err=UI.joinErr?.sid===sid?UI.joinErr:null;
 const J0=j?.joined?joinedAt(sid)-1000:0,mine=ROWS.filter(r=>r.session===sid&&(r.kind==='suggestion'||r.kind==='prompt')&&r.person===me()&&r.at>=J0),last=[...mine,...(UI.sent.get('rows:'+sid)||[]).filter(x=>!mine.some(r=>r.code===x.code))].sort((a,b)=>a.at-b.at).at(-1);const rcOf=x=>ROWS.filter(r=>r.kind==='receipt'&&r.code===x?.code).at(-1);
 if(j&&j.joined){if(j.host_online===false||M.lost&&!F?.lostAt){out.push(acts(wait({cls:'calm',small:hm(M.lost||now),p:`The link to ${host}\u2019s computer closed.`,m:`Nothing new reaches you${last&&(!rcOf(last)||rcOf(last).state==='sent')?`, and what you sent at ${hm(last.at)} has not reached ${host}`:''}. Huddle tries again when you join again.`,acts:[btn('Join again',()=>joinIt(M),'k o')]})));return out}
  const drives=j.you==='driver';const box=suggestBox(M,drives?`What should ${ag} do?`:`What should ${ag} do next?`,drives?`Send to ${host}`:`Suggest to ${host}`);
  const rc=rcOf(last);
  if(last&&(!rc||rc.state==='queued'||rc.state==='sent')&&now-last.at<TTL*MIN)out.push(acts(wait({cls:'calm',who:me(),small:from(me(),last.at,last.kind==='prompt'?'wrote':'suggested'),q:last.text,p:rc?.state==='queued'?`It waits on ${host}\u2019s computer for ${host} to copy it in.`:`It is on its way to ${host}\u2019s computer.`,m:`It drops by itself at ${hm(last.at+TTL*MIN)} if ${host} does nothing. You are told either way.`})),box);
  else if(drives&&(!rc||rc.at<(drivesAt(sid)||now)))out.push(stat(`${host} lets you drive${driveUntil(j)?' until '+hm(driveUntil(j)):''}.`,`What you send waits on ${host}\u2019s computer and goes to ${ag} when ${host} copies it in. ${host} can take the wheel back at any time.`),box);
  else if(rc?.state==='released'&&now-rc.at<10*MIN)out.push(stat(`${host} copied your ${last.kind==='prompt'?'prompt':'suggestion'} into ${ag} at ${hm(rc.at)}.`,`${ag} is on it now, as your words.`),box);
  else if(rc?.state==='ignored'&&now-rc.at<10*MIN)out.push(acts(h('div',{cls:'sx-in'},wait({cls:'calm',who:me(),small:from(me(),last.at,last.kind==='prompt'?'wrote':'suggested'),q:last.text,p:`${host} did not take it, at ${hm(rc.at)}.`,m:`Nothing of it reached ${ag}.`}))),box);
  else if(rc&&rc.state!=='released'&&rc.state!=='ignored'&&now-rc.at<10*MIN){const tb=/took back/.test(rc.note||''),ex=/expired|by itself|minutes/.test(rc.note||'');out.push(acts(wait({cls:'calm',who:me(),small:from(me(),last.at,last.kind==='prompt'?'wrote':'suggested'),q:last.text,p:tb?`${host} took the wheel back at ${hm(rc.at)}, so it was dropped.`:ex?`It dropped by itself at ${hm(rc.at)}.`:rc.state==='refused'?'Huddle refused it.':`It did not reach ${ag}.`,m:`Nothing of it reached ${ag}.${tb?' You may still suggest.':''}`})),box)}
  else if(drives)out.push(stat(`${host} lets you drive${driveUntil(j)?' until '+hm(driveUntil(j)):''}.`,`What you send waits on ${host}\u2019s computer and goes to ${ag} when ${host} copies it in. ${host} can take the wheel back at any time.`),box);
  else out.push(stat(`You joined at ${hm(joinedAt(sid))}.`,`${M.turns.some(t=>t.grey)?`What ${ag} did since ${hm(M.turns[0]?.at||now)} is here, from ${host}\u2019s computer; what was said shows from ${hm(joinedAt(sid))} on.`:`Everything from ${hm(M.turns[0]?.at||now)} is here, from ${host}\u2019s computer.`} ${host}\u2019s ${ag} runs on ${host}\u2019s computer: what you suggest waits there until ${host} copies it in.`),box);
  return out}
 if(j&&j.joined===false&&(F?.ended?.why==='hosting'||UI.sent.get('leftAt:'+sid))){const at=[...ROWS].reverse().find(r=>r.session===sid&&r.kind==='note'&&/stopped hosting|hosting ended|ended/i.test(r.note||''))?.at||F?.ended?.at||now,stop=/stopped hosting/.test(j.why||'');
  out.push(stat(stop?`${host} stopped hosting ${label} at ${hm(at)}.`:`You are not in ${label} now.`,stop?`You are no longer in it, and nothing you write reaches ${ag} now. What you saw stays on this page until you leave it.${gotWatch(host,M.s)[0]?' You may still follow it in full.':''}`:String(j.why||'').replace(/^./,c=>c.toUpperCase())+(/\.$/.test(j.why||'')?'':'.')),
   acts(h('div',{},/* hosting stopped: following is what is open to this person now; joining works only once the host hosts it again */stop&&gotWatch(host,M.s)[0]&&!F?.on?D.row(btn('Follow it',()=>{FOL.delete(host+'/'+sid);follow(host,sid);C.redraw()},'k o'),lnk('Try to join again',()=>joinIt(M))):D.row(btn('Join again',()=>joinIt(M),'k o'),gotWatch(host,M.s)[0]&&!F?.on?lnk('Follow it',()=>{FOL.delete(host+'/'+sid);follow(host,sid);C.redraw()}):null),err?D.bad(err.text):null)));return out}
 if(F&&F.ended?.why==='hosting')return out;
 if(F){const until=F.until?hm(F.until):null;
  if(F.ended){out.push(stat(F.ended.why==='taken'?`${host} took back your right to watch in full, at ${hm(F.ended.at)}.`:`You stopped following at ${hm(F.ended.at)}.`,F.ended.why==='taken'?`You no longer follow ${label}. What you saw stays on this page until you leave it.`:`${host} was told. What you saw stays on this page until you leave it; Huddle does not keep it.`));
   if(F.ended.why!=='taken')out.push(acts(h('div',{},D.row(lnk('Follow it again',()=>{FOL.delete(F.person+'/'+sid);follow(host,sid);C.redraw()})))));return out}
  if(F.lostAt){out.push(acts(wait({cls:'calm',small:'since '+hm(F.lostAt),p:`${host}\u2019s computer does not answer.`,m:`It may be asleep. You still follow ${label}: what happens there shows here once it answers again.`})));return out}
  const lt=M.turns.at(-1),quiet=lt&&lt.end&&!lt.grey;
  if(quiet)out.push(stat(`${ag} waits for ${host} since ${hm(lt.end)}.`,`Its last turn ended at ${hm(lt.end)}. You follow it in full since ${hm(F.at)}; the next turn shows here as it starts.`));
  else out.push(stat(`You follow ${label} in full since ${hm(F.at)}.`,`Each step shows as it happens, from ${host}\u2019s computer, while this page is open. Before ${hm(F.at)} Huddle has what ${ag} did, not what was said. ${host} sees that you follow.`));
  out.push(acts(h('div',{},D.row(btn('Stop following',()=>unfollow(F),'k o')),j?.joined?null:h('p',{cls:'sx-key'},M.s?.hosted?[`Following, you read it and write nothing. ${host} hosts it now: join it to suggest. `,lnk('Join it',()=>joinIt(M))]:`Following, you read it and write nothing. When ${host} hosts it, you can join it and suggest.`),err?D.bad(err.text):null)));return out}
 /* may watch in full, not following */
 const g=gotWatch(host,M.s)[0];
 if(g&&M.s?.hosted)out.push(stat(`${host} hosts ${label} now.`,`You may join it until ${hm(g.expires_at)}: you read it as it happens and may suggest; ${host} copies into ${ag} what ${host} wants. Or follow it: you see each step, and write nothing.`),acts(h('div',{},D.row(btn(`Join ${label}`,()=>joinIt(M),'k'),lnk('Follow it',()=>{follow(host,sid);C.redraw()})),err?D.bad(err.text):null)));
 else if(g)out.push(stat(`You may follow ${label} in full until ${hm(g.expires_at)}.`,`You see each step as it happens, from ${host}\u2019s computer, while this page is open, and write nothing. ${host} does not host it now; when ${host} does, you can join it and suggest.`),acts(h('div',{},D.row(btn('Follow it',()=>{follow(host,sid);C.redraw()},'k')),err?D.bad(err.text):null)));
 else out.push(stat(`${host} has not let you watch ${label} in full.`,`You see when it ran and what it changed. Ask ${host} if you want to follow it.`));
 return out}
function suggestBox(M,ph,label){const ta=h('textarea',{id:'sx-ta',placeholder:ph,rows:'2','data-k':'sx-box:'+M.sid,maxlength:16000});ta.value=UI.box;ta.oninput=()=>{UI.box=ta.value};ta.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'&&(e.metaKey||e.ctrlKey))sendIt(M,ta)};
 const b=h('div',{cls:'sx-box'},h('label',{for:'sx-ta'},M.j?.you==='driver'?'Your prompt':'Your suggestion'),ta,D.row(D.btn(label,()=>sendIt(M,ta),'k o')));return b}
async function sendIt(M,ta){const v=ta.value.trim();if(!v){ta.focus();return}if(UI.busy)return;UI.busy=true;try{const r=await A.suggest(v,M.j?.you==='driver'?'drive':'suggest');const k='rows:'+M.sid;UI.sent.set(k,[...(UI.sent.get(k)||[]),r.row]);UI.box='';ta.value='';C.say(`Sent to ${M.host}.`)}catch(e){UI.joinErr={sid:M.sid,text:e.message};C.say(e.message)}finally{UI.busy=false;C.redraw()}}
async function joinIt(M){UI.joinErr=null;C.say(`Asking to join ${M.label}\u2026`);try{const r=await A.joinSession(M.host,M.sid);const j=r.joined;if(j&&j.joined){UI.sent.set('joinedAt:'+M.sid,Date.now());UI.anim={sid:M.sid,kind:'join',p:me(),at:Date.now()};H&&(H.joined=j);follow(M.host,M.sid).auto=true;C.say(`You joined ${M.label}.`)}else{UI.joinErr={sid:M.sid,text:/not hosting/i.test(j?.why||'')?`${M.host} does not host ${M.label} now: you can follow it, not write to it.`:`Not joined: ${j?.why||'no reason given'}.`};C.say(UI.joinErr.text)}}catch(e){UI.joinErr={sid:M.sid,text:e.message};C.say(e.message)}HKEY='';C.redraw()}
function guestWho(M){const{host,j,F}=M,out=[];const dr=j?.driver,stopped=j&&j.joined===false&&/stopped hosting|not hosting/i.test(j.why||'');
 out.push(R(host,j?.joined?(dr&&dr!==host?'hosts it':'hosts it and drives'):(M.s?.hosted&&!stopped?`hosts it, in ${M.ag}`:`drives, in ${M.ag}`)+(M.lost?`; not reached since ${hm(M.lost)}`:''),null,{off:!!M.lost}));
 for(const l of M.lanes.slice(1)){if(l.may){out.push(R(l.p,stopped?`may follow it in full, until ${hm(l.until)}`:`may join, until ${hm(l.until)}`,null,{off:1}));continue}if(l.p===me()){if(l.follow)out.push(R(me(),F?.ended?`followed ${hm(F.at)} to ${hm(F.ended.at)}`:`follow${F?.until?', until '+hm(F.until):''}`,null,{gone:!!F?.ended}));if(l.follow)continue;{const d0=M.drive.find(d=>d[1]===me()),d1=d0&&M.drive.find(d=>d[0]>d0[0]&&d[1]!==me());if(j?.you!=='driver'&&d0&&d1){out.push(R(me(),d1[0]-d0[0]<MIN?`drove at ${hm(d0[0])}, for less than a minute; can suggest`:`drove ${hm(d0[0])} to ${hm(d1[0])}; can suggest`));continue}}out.push(R(me(),j?.you==='driver'?(driveUntil(j)?`drive until ${hm(driveUntil(j))}`:'drive now'):`since ${hm(l.from)}, can suggest`));continue}
  out.push(R(l.p,dr===l.p?'drives':'in it, can suggest'))}
 return out}

/* the host's view of a teammate who follows (alice): from the grants given, who watches now */
function followedBy(M){const out=[];for(const g of gaveWatch(M.s))for(const w of g.watching||[])out.push({p:g.grantee,since:w.since,grant:g});return out}

/* ================================================================ the Session level */
function holderAt(st,t){let d=st.host;for(const[at,p]of st.drive)if(at<=t)d=p;return d}
function sessView(st){
 const W=D.width(),pad=W<900?16:28,CW=W-2*pad;
 const wide=W>=1100,mid=!wide&&W>=600,nar=W<600;
 const RW=wide?Math.round(Math.max(300,Math.min(356,CW*.257))):0,DW=wide?CW-RW-44:CW;
 const root=h('div',{cls:'sx'+(wide?'':' one')});if(wide)root.style.setProperty('--rw',RW+'px');
 const side=h('div',{cls:'sx-side'}),draw=h('div',{cls:'sx-draw'});
 if(wide)root.append(draw,side);else root.append(side,draw);
 side.append(...st.side);
 D.mount(root);
 const FG=nar?58:wide?118:104;
 const ahead=st.lease||st.preview||st.back;
 const FUT=ahead?(wide?140:mid?118:92):(wide?36:mid?30:20);
 const nowX=DW-FUT,avail=nowX-FG;
 const turns=st.turns,n=turns.length,now=st.now;
 let cols=[];
 const curMin=nar?avail:st.follow&&!st.follow.other?(wide?Math.max(420,avail*.5):Math.max(330,avail*.56)):(()=>{const t=turns.at(-1),big=String(t?.q||'').length>110||String(t?.reply||'').length>240||t?.steps?.length||t?.tools?.length;return wide?Math.max(290,Math.min(big?560:440,avail*(big?.5:.34))):Math.max(230,avail*(big?.55:.42))})();
 /* two friends, a few turns: each earlier turn keeps its column (and its words) at a little less width before any fold */
 const MINC=(wide?205:180)-(turns.length<=4?35:0);
 const k=nar?0:Math.max(0,Math.floor((avail-curMin)/MINC));
 let past=turns.slice(0,-1),fold=[];
 if(!UI.unfold&&past.length>k){const f=k>=1?past.length-k+1:past.length;fold=past.slice(0,f);past=past.slice(f)}
 else if(UI.unfold&&past.length>k&&k>0){/* unfolded: the earliest ones go first if even unfolded they cannot be read */}
 const pastN=past.length+(fold.length?1:0);
 const pw=pastN?(nar?Math.round(avail*.32):Math.min(wide?300:240,(avail-curMin)/pastN)):0;
 let x=FG;
 if(fold.length){cols.push({x,w:pw,a:fold[0].at,b:(past[0]||turns[n-1]).at,fold});x+=pw}
 past.forEach((t,i)=>{cols.push({x,w:pw,a:t.at,b:(past[i+1]||turns[n-1]).at,t});x+=pw});
 cols.push({x,w:nowX-x,a:turns[n-1].at,b:Math.max(now,turns[n-1].at+1),t:turns[n-1],cur:true});
 /* within a column, time runs from its turn to the next; what happened in it (the wheel changing hands, words sent, a
    halt, someone joining) gets room of its own, half by time and half by order, so that a minute of news is never
    squeezed into a pixel at now */
 const keys=[...st.drive.map(d=>d[0]),...st.marks.map(m=>m.at),st.halt?.at,st.halt?.until,st.restart?.at,st.follow?.at,...st.lanes.map(l=>l.from),...st.lanes.map(l=>l.to)].filter(t=>t!=null);
 for(const c of cols){const ks=[...new Set(keys.filter(t=>t>c.a&&t<c.b))].sort((p,q)=>p-q).filter((t,i,a)=>!i||t-a[i-1]>1500),pts=[c.a,...ks,c.b],n2=pts.length-1,tot=Math.max(1,c.b-c.a);let acc=0;c.map=pts.map((t,i)=>{if(i){acc+=.5*(t-pts[i-1])/tot+.5/n2}return[t,acc]});
  /* two marks a few seconds apart still need room for the strand to bend between them */
  {const g=Math.min(.4,(4*(W<600?14:22)+20)/Math.max(1,c.w),.9/Math.max(1,c.map.length-1));for(let i=1;i<c.map.length-1;i++)if(c.map[i][1]<c.map[i-1][1]+g)c.map[i][1]=c.map[i-1][1]+g;const n=c.map.length;if(n>2&&c.map[n-2][1]>.92){c.map[n-2][1]=.92;for(let i=n-3;i>0;i--)c.map[i][1]=Math.min(c.map[i][1],c.map[i+1][1]-g);for(let i=1;i<n-1;i++)c.map[i][1]=Math.max(c.map[i][1],c.map[i-1][1]+.02)}}
  if(c.cur&&ks.length){/* the last news keeps some room before now */const last=c.map.at(-2);if(1-last[1]<.12){const k=.88/last[1];c.map=c.map.map(([t,u],i)=>[t,i===c.map.length-1?1:u*k])}}}
 const X=t=>{if(t<=cols[0].a)return cols[0].x;for(const c of cols)if(t<c.b||c.cur){if(t>=c.b)return c.x+c.w;const m=c.map;for(let i=1;i<m.length;i++)if(t<=m[i][0]){const u=m[i-1][1]+(m[i][1]-m[i-1][1])*(t-m[i-1][0])/Math.max(1,m[i][0]-m[i-1][0]);return c.x+u*c.w}return c.x+c.w}return nowX};
 const ends=[st.lease?.until,st.preview?.until,st.back?.until].filter(Boolean),fEnd=ends.length?Math.max(...ends):now+3600000;
 const XF=t=>t<=now?X(t):nowX+Math.min(1,(t-now)/Math.max(1,fEnd-now))*(FUT-(wide?62:mid?56:40));
 const colEls=[];
 const anyGrey=turns.some(t=>t.grey);
 const colNode=c=>{
  if(c.fold){const e=h('div',{cls:'sx-col fold'},h('small',{},`${hm(c.fold[0].at)} to ${hm(c.b)}`),h('p',{cls:'sx-q'},c.fold.length===1?'One earlier turn':`${NUM[c.fold.length]||c.fold.length} earlier turns`),
    h('ul',{},c.fold.slice(-6).map(t=>{const li=h('li',{},h('b',{},nm(t.by)),h('span',{},hm(t.at)));li.style.setProperty('--who',t.grey?'var(--dot)':col(t.by));return li})),c.fold.length>6?h('p',{cls:'m'},`and ${c.fold.length-6} before`):null,lnk('Unfold them',()=>{UI.unfold=true;HUD.nav.place('sess',{sid:st.sid,tab:'turn'})}));return e}
  const t=c.t,e=h('div',{cls:'sx-col'+(c.cur?' cur':'')+(t.grey?' grey':'')+(t.fresh?' fresh':'')});e.style.setProperty('--who',col(t.by));
  e.append(h('small',{},h('b',{},nm(t.by)),' '+hm(t.at)+(t.via==='suggest'?(t.by===me()?', your suggestion':', suggested'):'')));
  if(t.grey){e.append(h('p',{cls:'sx-q'},t.did+(t.files.length?', in':'.')),t.files.length?h('p',{cls:'s'},t.files.slice(0,3).map((f,i,a)=>[h('span',{cls:'mono'},f[0]+f[1]),i<a.length-1?', ':t.files.length>3?`, and ${t.files.length-3} more.`:'.'])):null)}
  else{const q=String(t.q||'');e.append(h('p',{cls:'sx-q'+(c.cur&&q.length>110?' long':'')},C.marked(c.cur?q:brief(q,180))));
   const stp=t.steps?.length?t.steps:c.cur&&t.tools?.length?t.tools.map(x=>({at:x.at,tool:x.name,t:stepWords(x.name,x.shown,null,null,(t.files||[]).map(f=>f[0]+f[1])).t,out:null,more:0})):null;
   /* at 400 the open turn says it all; wider, what was answered and what was run stand in their rows under the braid,
      as on the agreed session, and the column keeps the question (and, for a turn that runs, what it does now) */
   if(stp&&c.cur&&(nar||st.follow))e.append(steps(stp,nar));
   if(nar){if(c.cur&&t.reply&&!t.run){const r=String(t.reply);e.append(h('div',{cls:'s sx-said sx-reply'},r.length<=1400?C.md(r):[h('p',{},brief(r,600)),h('p',{},'The whole answer is in the Turn view.')]))}
    else if(t.said&&(!stp||!c.cur))e.append(h('p',{cls:'s sx-said'+(c.cur&&t.run?' ink':'')},C.marked(t.said)))}
   else if(t.run&&t.said&&!(stp&&st.follow))e.append(h('p',{cls:'s sx-said ink'},C.marked(t.said)));
   if(nar&&c.cur&&t.files?.length)e.append(h('p',{cls:'s'},'Changed ',C.list(t.files.map(f=>f[1])),'.'))}
  return e};
 if(nar){const box=h('div',{cls:'sx-stack'});
  if(cols.length>1){const ff=[...(cols[0].fold||[]),...cols.filter(c=>c.t&&!c.cur).map(c=>c.t)];
   const e=h('div',{cls:'sx-col fold'},h('p',{cls:'sx-q'},`${NUM[ff.length]||ff.length} earlier turn${ff.length>1?'s':''}`),h('ul',{},ff.slice(-5).map(t=>{const li=h('li',{},h('b',{},nm(t.by)),h('span',{},hm(t.at)+(t.grey?', '+t.did:'')));li.style.setProperty('--who',t.grey?'var(--dot)':col(t.by));return li})));
   e.style.position='static';box.append(e)}
  const cur=colNode(cols.at(-1));cur.style.position='static';cur.style.marginTop='18px';box.append(cur);draw.append(box)}
 else for(const c of cols){const e=colNode(c);D.at(e,c.x,0,{w:c.w});draw.append(e);colEls.push([c,e])}
 let topPad=(anyGrey||st.header==='guest')&&!nar?34:0,colH=0;
 if(nar){colH=draw.firstChild.offsetHeight+6}
 else{for(const[,e]of colEls)colH=Math.max(colH,e.offsetHeight);/* the people beside the braid stand level with their lanes: the braid comes down to where what is said beside it ends */if(wide&&side.offsetHeight-40-colH<=140)colH=Math.max(colH,side.offsetHeight-40);for(const[,e]of colEls)e.style.top=(topPad+(anyGrey?0:colH-e.offsetHeight))+'px';colH+=topPad}
 const BG=nar?11:wide?15:13,TH=nar?2.6:3.2,LP=30,TW=nar?14:22;
 const L0=colH+(nar?50:62);
 const lanes=st.lanes,home={};lanes.forEach((l,i)=>home[l.p]=i);
 const laneAt=(p,t)=>{const d=holderAt(st,t);if(p===d)return 0;if(p===st.host&&d!==st.host)return home[d]??home[p];return home[p]};
 const hand=st.drive.map(([t])=>t);
 const ease=(kf,x,wd)=>{let v=kf[0][1];for(let i=1;i<kf.length;i++)v+=(kf[i][1]-kf[i-1][1])*K.sst((x-kf[i][0])/(2*wd)+.5);return v};
 const KF={},WK={};
 for(const l of lanes){KF[l.p]=[[-1e9,laneAt(l.p,0)],...hand.map(t=>[X(t),laneAt(l.p,t)])];WK[l.p]=[[-1e9,holderAt(st,0)===l.p?1:0],...hand.map(t=>[X(t),holderAt(st,t)===l.p?1:0])]}
 const laneY=(p,x)=>L0+LP*ease(KF[p],x,TW);
 const drives=(p,x)=>{let v=ease(WK[p],x,8);if(st.halt&&holderAt(st,st.halt.at)===p){const a=X(st.halt.at),b=st.halt.until?X(st.halt.until):1e9;if(x>a-1&&x<b+1)v*=1-K.sst(Math.min(x-a+1,b+1-x)/TW)}return v};
 const nL=lanes.length,BOT=L0+LP*(nL-1)+BG/2;
 const files=[];const fi={};
 cols.forEach((c,ci)=>{const ts=c.fold||[c.t];for(const t of ts)for(const[d,f,k2]of t.files||[]){const key=d+f;if(!(key in fi)){fi[key]=files.length;files.push({d,f,by:[]})}files[fi[key]].by.push({ci,k:k2,who:t.grey?null:t.by,j:ts.indexOf(t)})}});
 const FR=wide?52:48,FMAX=wide?5:4,FT=BOT+(nar?0:44);
 const shown=nar?[]:files.slice(0,FMAX);
 let Hgt=nar?BOT+28:FT+shown.length*FR+(files.length>FMAX?FR*.6:0)+8;
 draw.style.height=Hgt+'px';
 const svg=sv('svg',{width:DW,height:Hgt,class:'sx-ink','aria-hidden':'true'});draw.prepend(svg);
 const gB=sv('g',{}),gM=sv('g',{}),gD=sv('g',{}),gT=sv('g',{});svg.append(gB,gM,gD,gT);
 const AN=st.anim||{};
 const myLane=lanes.find(l=>l.p===me()&&me()!==st.host&&!l.may&&!l.follow);
 if(st.header==='guest'&&myLane&&!nar){const xj=X(myLane.from),bef=cols.filter(c=>c.a<myLane.from&&!c.cur);
  if(bef.length){const a0=bef[0].x,b0=Math.max(a0+300,bef.at(-1).x+bef.at(-1).w-16);draw.append(D.at(h('div',{cls:'sx-before'},bef.some(c=>c.t?.grey||c.fold?.some(t=>t.grey))?`Before you joined: what ${st.ag} did, from ${st.host}\u2019s computer`:`Before you joined, from ${st.host}\u2019s computer`),a0,2,{w:b0-a0}))}
  const inText=cols.some(c=>xj>c.x-10&&xj<c.x+c.w);gB.append(sv('line',{x1:xj,x2:xj,y1:inText?colH+10:topPad,y2:L0+LP*home[me()]-6,style:`stroke:${col(me())};stroke-width:1.5`}))}
 if(anyGrey&&!nar&&st.header!=='guest'&&st.follow){const g0=cols.filter(c=>c.t&&c.t.grey||c.fold);if(g0.length){const a=g0[0].x,b=g0.at(-1).x+g0.at(-1).w-16;draw.append(D.at(h('div',{cls:'sx-before'},`Before you followed: what ${st.ag} did, not what was said`),a,2,{w:Math.max(120,b-a)}))}}
 const run=(pts,c,g,cls,rs)=>{if(pts.length<2)return null;const p=sv('path',{d:RIB(pts,{flatStart:!rs}),class:'tm-s'+(cls?' '+cls:''),style:`fill:${c}`});g.append(p);return p};
 const strand={};
 for(let l of lanes){
  const c=col(l.p),isHost=l.p===st.host;
  if(l.may){const y=L0+LP*home[l.p];
   if(l.may==='host'){const a=X(l.from);const pth=sv('path',{d:`M${a} ${y}H${nowX-5}`,class:'sx-hair sx-life'});gB.append(pth);if(AN.in)D.drawIn(pth)}
   gT.append(sv('circle',{cx:nowX,cy:y,r:nar?3.4:4.4,class:'tm-ring',style:`stroke:${c}`}));
   lab(draw,l.p,(l.may==='host'?X(l.from):nowX)-12,y,true);continue}
  if(st.lost&&l.to==null&&l.p!==me())l={...l,lost:st.lost};
  const xs=X(l.from),xe=l.to!=null?X(l.to):l.lost!=null?X(l.lost):(isHost&&st.restart&&st.left)?X(st.restart.at??st.restart.x):(isHost&&st.agentEnd)?X(st.agentEnd):nowX;
  const pts=[];for(let x=xs;x<=xe+.01;x+=2){const y=laneY(l.p,x),dv=drives(l.p,x),w=l.follow?TH*.85:TH+(BG-TH)*dv;pts.push({x,y,w})}
  if(!pts.length)pts.push({x:xs,y:laneY(l.p,xs),w:TH});
  if(pts.at(-1).x<xe)pts.push({x:xe,y:laneY(l.p,xe),w:pts.at(-1).w});
  strand[l.p]=pts;
  const ever=pts.some(q=>q.w>(TH+BG)/2);const p0=run(pts,c,ever?gD:gM,ever?'tm-drv':'',isHost);if(p0&&l.fresh)p0.classList.add('sx-in');
  if(!isHost){const r=sv('circle',{cx:xs,cy:pts[0].y,r:nar?3.4:4.4,class:'tm-ring',style:`stroke:${c}`});gT.append(r);if(l.fresh)r.classList.add('sx-pop')}
  lab(draw,l.p,isHost?FG-14:xs-12,pts[0].y,false);
  if(l.to!=null){const y=pts.at(-1).y,cut=sv('line',{x1:xe+3,x2:xe+3,y1:y-8,y2:y+8,class:'tm-cut'});gT.append(cut);if(AN.stop)cut.classList.add('sx-in')}
  if(l.lost!=null){const y=pts.at(-1).y;gB.append(sv('path',{d:`M${xe} ${y}H${nowX}`,class:'sx-hair sx-life'}));gT.append(sv('circle',{cx:nowX,cy:y,r:4.4,class:'tm-ring',style:`stroke:${c}`}))}
  if(isHost&&st.agentEnd){const y=pts.at(-1).y;gT.append(sv('line',{x1:xe+3,x2:xe+3,y1:y-11,y2:y+11,class:'tm-cut'}))}
 }
 cols.forEach((c,i)=>{if(!i)return;const x=c.x,d=holderAt(st,c.a);if(!strand[d])return;if(drives(d,x)<.98)return;const y=laneY(d,x);if(Math.abs((y-L0)/LP-Math.round((y-L0)/LP))>.01)return;
  gT.append(sv('line',{x1:x,x2:x,y1:y-BG/2+2.5,y2:y+BG/2-2.5,class:'tm-turn'}))});
 if(st.follow&&!nar){const who=st.follow.other||me(),x=X(st.follow.at),c=col(who),inText=cols.some(c2=>x>c2.x-10&&x<c2.x+c2.w);if(home[who]!=null)gB.append(sv('line',{x1:x,x2:x,y1:inText?colH+10:topPad-2,y2:L0+LP*home[who]-6,style:`stroke:${c};stroke-width:1.5`}))}
 for(const m of st.marks.filter(m=>m.at<=now+1000)){
  const x=X(m.at),self=m.self||holderAt(st,m.at)===m.p;const y0=L0;
  const yEdge=y0+BG/2,c=col(m.p),gone=m.fate==='dropped'||m.fate==='expired';
  if(m.fate==='copied'&&m.self)continue;
  if(!self&&strand[m.p]&&x>=strand[m.p][0].x-1){
   const sy=laneY(m.p,x)-(drives(m.p,x)>.5?BG/2:TH/2),end=m.fate==='wait'&&me()===st.host?yEdge+7:gone?yEdge+1:m.fate==='sent'||m.fate==='wait'?yEdge+(nar?3.2:4):yEdge-1;
   /* words sent the moment one joined leave from the ring, not through the name before it */const xa=Math.min(x,Math.max(x-12,strand[m.p][0].x+5)),k2=(end-sy)*.5,d=`M${xa} ${sy}C${xa} ${sy+k2} ${x} ${end-k2} ${x} ${end}`;
   const halo=sv('path',{d,class:'tm-halo'}),p=sv('path',{d,class:'tm-msg',style:`stroke:${gone?'var(--dot)':c}`});gT.append(halo,p)}
  if(m.fate==='wait'&&me()===st.host){gT.append(sv('rect',{x:x-2.5,y:y0-BG/2-7,width:5,height:BG+14,rx:2.5,class:'tm-blk'}))}
  else if(m.fate==='wait'||m.fate==='sent'){gT.append(sv('circle',{cx:x,cy:self?y0:yEdge,r:nar?3.2:4,class:'tm-ring',style:`stroke:${m.lost?'var(--dot)':c}`}))}
  else if(m.fate==='copied'){const d2=sv('circle',{cx:x,cy:y0,r:nar?2.8:3.4,class:'tm-dot',style:`fill:${c}`});gT.append(d2);if(m.fresh&&AN.copy){d2.classList.add('sx-pop');gT.append(sv('rect',{x:x-2.5,y:y0-BG/2-7,width:5,height:BG+14,rx:2.5,class:'tm-blk sx-out'}))}}
  else if(gone){if(self)gT.append(sv('line',{x1:x,x2:x,y1:y0-BG/2-6,y2:y0+BG/2+6,class:'tm-cut'}));else if(m.fresh&&AN.drop)gT.append(sv('rect',{x:x-2.5,y:y0-BG/2-7,width:5,height:BG+14,rx:2.5,class:'tm-blk sx-out'}))}
 }
 if(st.halt){const x=X(st.halt.at)-(st.drive.some(([t])=>Math.abs(t-st.halt.at)<2000)?TW+6:0),y=L0;gT.append(sv('rect',{x:x-2.5,y:y-BG/2-7,width:5,height:BG+14,rx:2.5,class:st.halt.until?'':'tm-blk',style:st.halt.until?'fill:var(--dot)':''}));
  if(st.halt.until&&AN.resume)gT.append(sv('rect',{x:x-2.5,y:y-BG/2-7,width:5,height:BG+14,rx:2.5,class:'tm-blk sx-out'}))}
 if(st.restart){const x=X(st.restart.at??st.restart.x);gB.append(sv('line',{x1:x,x2:x,y1:colH+8,y2:Hgt-4,class:'sx-rst'}));/* near the left edge the words go right of the line, not off the page */const left=x<190,t=h('span',{cls:'sx-tl'+(left?' st':'')},'Huddle started again',st.restart.at?[' ',h('b',{},hm(st.restart.at))]:null);D.at(t,left?x+8:x-8,colH+30);draw.append(t)}
 if(st.left){const xa=X(st.restart.at??st.restart.x),y=L0;
  if(st.left.state==='ended'){const xb=X(st.left.at);const p=sv('path',{d:`M${xa} ${y}H${xb}`,class:'sx-gone'});gM.append(p);gT.append(sv('circle',{cx:xb,cy:y,r:3.4,style:'fill:var(--dot)'}));if(AN.end){gT.append(sv('path',{d:`M${xa} ${y}H${nowX}`,class:'sx-blk sx-out'}));p.classList.add('sx-in')}}
  else if(st.left.state==='left'){gM.append(sv('path',{d:`M${xa} ${y}H${nowX}`,class:'sx-gone'}));gT.append(sv('circle',{cx:nowX,cy:y,r:4.4,class:'tm-ring',style:'stroke:var(--mid)'}))}
  else{gM.append(sv('path',{d:`M${xa} ${y}H${nowX-3}`,class:'sx-blk'}));gT.append(sv('rect',{x:nowX-2.5,y:y-BG/2-7,width:5,height:BG+14,rx:2.5,class:'tm-blk'}))}}
 const band=(o,cls,lbl)=>{const p=o.p,x2=Math.max(nowX+BG,XF(o.until)),y=L0,r=BG/2;const d=`M${nowX} ${y-r}H${x2-r}A${r} ${r} 0 0 1 ${x2-r} ${y+r}H${nowX}`;
  const e=sv('path',{d,class:'sx-band'+(cls?' '+cls:''),style:`stroke:${col(p)}`});gT.append(e);
  if(lbl){const t=h('span',{cls:'sx-tl'},hm(o.until));D.at(t,x2,y-r-8);draw.append(t);
   if(x2-nowX>=84){const n0=h('span',{cls:'sx-tl c'},h('b',{},hm(now)));D.at(n0,nowX,y-r-8);draw.append(n0)}else t.textContent='until '+hm(o.until)}
  return e};
 if(st.lease)band(st.lease,AN.lend?'sx-grow':'',1);
 if(st.preview){const e=band(st.preview,'',1);e.style.opacity='.6'}
 if(st.back){const e=band(st.back,'sx-shrink',null);if(C.still.matches)e.remove()}
 shown.forEach((f,i)=>{const y=FT+i*FR+FR/2;const lb=h('div',{cls:'sx-fl'+(f.d?'':' one')},f.d?f.d:null,h('b',{},f.f));D.at(lb,0,y,{w:FG-14});draw.append(lb);
  for(const b of f.by){const c=cols[b.ci],x0=c.x+(c.fold?b.j*10:0),cw=Math.min(c.w*.6,wide?180:130),cc=b.who?col(b.who):'var(--dot)';
   for(let j=0;j<b.k;j++){const hh=(f.f.length*7+j*13+b.ci*5)%10/10,len=Math.max(26,cw*(.35+.6*hh)),ind=j%2?10:0,yy=y-((b.k-1)*5)/2+j*5;
    gM.append(sv('line',{x1:x0+ind,x2:x0+ind+len,y1:yy,y2:yy,class:'sx-file',style:`stroke:${cc}`}))}}});
 if(files.length>FMAX&&!nar){const t=h('div',{cls:'sx-fl one'},`and ${files.length-FMAX} more`);D.at(t,0,FT+FMAX*FR+10,{w:FG+200});draw.append(t)}
 /* what was answered and what was run, each turn's under its column (the agreed session's rows): with two people and a
    few turns this is most of what there is to read, so it reads at the size of words, not of a footnote */
 if(!nar){let y=shown.length?Hgt+14:BOT+48;const known=t=>(t.files||[]).map(f=>f[0]+f[1]);
  const saidOf=c=>{const t=c.t;if(!t||t.grey||t.run)return null;const r=t.reply&&String(t.reply).trim();
   if(t.halted)return h('p',{cls:c.cur?'ink':''},C.marked(t.said));
   if(r)return h('div',{cls:'sx-reply'+(c.cur?' ink':'')},r.length<=900?C.md(r):[h('p',{},brief(r,420)),h('p',{cls:'m'},'The whole answer is in the Turn view.')]);
   if(st.follow&&!st.follow.other&&t.end&&(t.steps?.length||c.cur))return h('p',{cls:'m'},`What ${st.ag} answered stays on ${st.host}\u2019s computer: following shows what was asked and run.`);
   if(st.header==='guest'&&t.end&&(t.steps?.length||c.cur))return h('p',{cls:'m'},`${st.ag} answered before you joined: that stays on ${st.host}\u2019s computer.`);
   if(t.said&&!t.steps?.length&&!t.tools?.length)return h('p',{cls:'m'},C.marked(t.said));return null};
  const runOf=c=>{const t=c.t;if(!t||t.grey||(c.cur&&st.follow&&t.steps?.length))return null;
   const L=t.steps?.length?t.steps.map(x=>[x.tool,x.t,x.out,x.more]):(t.tools||[]).map(x=>[x.name,stepWords(x.name,x.shown,null,null,known(t)).t]);if(!L.length)return null;
   /* what came back, where Huddle has it (a guest, a follower): its first lines */
   const ol=h('ol',{cls:'sx-ran'},L.slice(0,4).map(([a,b,o,more])=>h('li',{},h('b',{},a),' ',h('span',{cls:'mono'},C.marked(String(b||'').slice(0,160))),o?h('pre',{},C.marked(o)):null,more?h('span',{cls:'m'},` and ${more} more line${more===1?'':'s'}`):null)));
   if(L.length>4)ol.append(h('li',{cls:'m'},`and ${L.length-4} more, in the Turn view`));return ol};
  for(const[name,of]of[[`What ${st.ag} said`,saidOf],['What was run',runOf]]){const cells=cols.map(c=>[c,c.fold?null:of(c)]).filter(([,e])=>e);if(!cells.length)continue;
   const rule=h('div',{cls:'sx-rule'});D.at(rule,0,y,{w:DW});draw.append(rule);
   /* the row's name in the gutter; where the gutter is narrow (720) it stands over the row instead of in three lines */
   const few=cols.length<=4;const lb=h('div',{cls:'sx-rl'+(few&&wide?' few':'')},name);D.at(lb,0,y+12,wide?{w:FG-18}:{});draw.append(lb);const top=wide?y+12:y+12+lb.offsetHeight+6;let hh=wide?lb.offsetHeight:0;
   for(const[c,e]of cells){const cell=h('div',{cls:'sx-cell'+(c.cur?' cur':'')+(few?' few':'')},e);D.at(cell,c.x,top,{w:Math.max(120,c.w-24)});draw.append(cell);hh=Math.max(hh,cell.offsetHeight+top-y-12)}
   y+=hh+(few?40:30)}
  if(y>Hgt){Hgt=y;draw.style.height=Hgt+'px';svg.setAttribute('height',Hgt)}}
 const who=st.who;
 const ul=h('ul',{cls:'sx-who','aria-label':'Who is in it'});
 for(const r of who){const li=h('li',{cls:'sx-r'},h('b',{cls:r.off?'off':r.gone?'gone':''},nm(r.p)),' '+r.phrase+(r.act?' ':''),r.act||null);li.style.setProperty('--who',col(r.p));li.dataset.p=r.p;ul.append(li)}
 if(wide){side.append(ul);const sideTop=[...side.children].filter(e=>e!==ul).reduce((m,e)=>Math.max(m,e.offsetTop+e.offsetHeight),0);
  const ys=who.map(r=>{const pts=strand[r.p];if(pts)return pts.at(-1).y;const l=lanes.find(z=>z.p===r.p);return l?L0+LP*home[r.p]:null});
  const room=ys.every(y=>y!=null)&&Math.min(...ys)-14>sideTop;
  if(room){const ord=[...ul.children].map((li,i)=>[li,ys[i]]).sort((a,b)=>a[1]-b[1]);ord.forEach(([li,y])=>{li.style.top=y+'px';ul.append(li)});
   let last=-1e9;[...ul.children].forEach(li=>{const hh=li.offsetHeight;let c=parseFloat(li.style.top);if(c-hh/2<last+8)c=last+8+hh/2;li.style.top=c+'px';last=c+hh/2})}
  else ul.classList.add('flow');
  side.style.minHeight=Hgt+'px'}
 else{ul.classList.add('list');root.append(ul)}
 if(st.key)root.append(h('p',{cls:'sx-key'},st.key));
 return root}
function steps(list,nar){const ol=h('ol',{cls:'sx-steps','aria-label':'Steps, as they happen'});
 for(const s of list.slice(-8)){const li=h('li',{cls:s.now?'now':''},h('i',{},hm(s.at)),h('span',{},h('b',{},s.tool),h('span',{cls:'mono'},C.marked(s.t||'')),s.now?' now':''));
  if(s.out)li.append(h('pre',{},C.marked(s.out)));if(s.more)li.append(h('span',{cls:'more'},`and ${s.more} more line${s.more===1?'':'s'}, in the Turn view`));ol.append(li)}
 if(list.length>8)ol.prepend(h('li',{cls:'more'},h('i',{}),h('span',{},`${list.length-8} steps before these, in the Turn view`)));
 return ol}
function lab(draw,p,x,y,off){const e=h('span',{cls:'sx-ln'+(off?' off':'')},nm(p));draw.append(e);const w=e.offsetWidth;D.at(e,Math.max(0,x-w),y);return e}

/* ================================================================ which sessions this screen draws */
/* a session that is not live: one of this person's own here that Huddle hosts, could host, holds up (a halt) or left
   over; or a teammate's this person joined, follows, or may watch in full */
/* the zoom row presses Session while this screen is shown */
S.zoom=()=>'session';
S.joined=sid=>!!joinedOf(sid)?.joined;
S.takes=sid=>{const s=sessOf(sid);if(!H&&s?.mine&&!s.live)hloop();/* asked before Huddle said what it hosts: ask now, not after the fonts */if(!s&&!leftOf(sid)&&!joinedOf(sid))return false;if(s?.live||C.live?.(sid))return false;
 if(s&&s.mine)return!!(hostedOf(sid)||hostableOf(sid)||haltOf(sid)||leftOf(sid)||MEM.last.has(sid));
 if(leftOf(sid)||haltOf(sid))return true;
 return!!(joinedOf(sid)||[...FOL.values()].some(F=>F.sid===sid)||s&&gotWatch(s.person,s).length)};
S.open=o=>{{const j=joinedOf(o.sid);if(j?.joined&&![...FOL.values()].some(F=>F.sid===o.sid&&F.on))follow(j.host,o.sid).auto=true}if(o.sid&&o.sid!==UI.sid){UI.sid=o.sid;UI.pick=null;UI.all8=false;UI.unfold=false;UI.err=null;UI.joinErr=null;UI.box=''}if(o.follow){const s=sessOf(o.sid);if(s)follow(s.person,o.sid)}hloop()};
S.head=()=>{const s=sessOf(UI.sid),j=joinedOf(UI.sid),lo=leftOf(UI.sid),h1=C.$('h1');h1.hidden=false;h1.textContent=C.vist(s?.label||j?.label||lo?.label||'');
 const w=C.$('#where'),host=s?.person||j?.host||me(),ag=C.agentName(s?.agent||j?.agent||lo?.agent);const proj=(s?.projects||[])[0];
 w.replaceChildren(proj?h('button',{id:'up',on:()=>HUD.nav.project(proj)},proj):null,`${proj?', ':''}${ag} ${host===me()?'on your computer':'on '+host+'\u2019s computer'}`,j?.joined?' ':null,j?.joined?D.lnk('Leave',async()=>{try{const r=await A.guestLeave();UI.sent.set('leftAt:'+UI.sid,Date.now());C.say(r.said||'You left.')}catch(e){C.say(e.message)}HKEY='';C.redraw()}):null)};
function model(){const sid=UI.sid,s=sessOf(sid),now=Date.now();
 if((s&&s.mine)||leftOf(sid)&&!s){const M=hostModel(sid);
  const st={sid,host:me(),ag:M.ag,now,turns:M.turns,lanes:M.lanes,drive:M.drive,lease:M.lease,back:M.back,marks:M.marks,halt:M.halt,restart:M.restart,left:M.left,agentEnd:M.agentEnd,
   preview:UI.pick&&UI.pick.sid===sid&&!code(sid)?{p:UI.pick.p,until:liveDrive(sid,UI.pick.p)?.expires_at||now+UI.pick.min*MIN}:null,anim:animFor(sid)};
  /* a teammate follows it: their lane from the minute they began, in their colour */
  /* who watches in full now: Huddle knows it by the right given, not by the session (one right covers the project's
     sessions), so the page says it of the right, on each session it covers, and draws no lane it cannot place */
  const fb=M.hostEnd&&Date.now()-M.hostEnd<10*MIN||M.Hh?[]:followedBy({s});
  let side=hostSide(M);
  if(fb.length&&!M.lo&&!M.ht&&!code(sid)){const f=fb[0],more=fb.slice(1).map(x=>x.p),proj=(s?.projects||[])[0];side=[stat(`${C.list([f.p,...more])} ${fb.length>1?'watch':'watches'} your sessions${proj?' in '+proj:''} in full since ${hm(Math.min(...fb.map(x=>x.since)))}.`,`${fb.length>1?'They see':f.p+' sees'} each step as it happens, in ${M.label} too: you let ${fb.length>1?'them':f.p} watch until ${hm(f.grant.expires_at)}. Nobody can write to it: you do not host it.`),acts(h('div',{},D.row(...fb.slice(0,2).map((x,k)=>btn(`Take back ${x.p}\u2019s right`,()=>ask(sid,A.revoke(x.grant.id),r=>{note(sid,'unwatched',{p:x.p});ACCAT=0}),k?'lnk':'k o')),M.Hs?.ok?hostBtn(M,'Host it','lnk'):null)))]}
  const um=said(sid);if(um?.kind==='unwatched'&&!fb.length&&!code(sid))side=[stat(`${um.p} no longer watches your sessions in full.`,`Taken back at ${hm(um.at)}. ${um.p} was told, and stopped following ${M.label} at once.`),acts(h('div',{},D.row(lnk(`Let ${um.p} watch again`,()=>ask(sid,A.grant(um.p,'watch-full',(s?.projects||[])[0]||null,8*60,null)).then(r=>{if(r?.confirm)setWhat(sid,'watch',{p:um.p})})))))];
  st.side=side;st.who=hostWho(M).map(r=>{const f=fb.find(x=>x.p===r.p);return f?{...r,phrase:`watches in full, until ${hm(f.grant.expires_at)}`,off:0}:r});
  st.who=st.who.map(r=>r.p===me()&&fb.length&&/on your computer/.test(r.phrase)?{...r,phrase:`drive, in ${M.ag}`}:r);
  return st}
 const F=[...FOL.values()].find(F=>F.sid===sid&&(F.on||F.ended))||null,M=guestModel(sid,F);
 const st={sid,host:M.host,ag:M.ag,now,turns:M.turns,lanes:M.lanes,drive:M.drive,lease:M.lease,marks:M.marks,lost:M.lost,header:M.j?.joined?'guest':F?'follow':null,
  follow:F&&!M.j?.joined?{at:F.at,lost:!!F.lostAt}:null,quiet:F&&M.turns.at(-1)?.end&&!M.turns.at(-1)?.grey,anim:animFor(sid)};
 if(st.header==='guest'&&F)for(const t of st.turns)if(t.grey&&t.at<F.at){}/* earlier turns of a joined session are drawn as they were said where Huddle has them */
 st.side=guestSide(M);st.who=guestWho(M);
 
 return st}
function animFor(sid){const a=UI.anim;if(!a||a.sid!==sid||Date.now()-a.at>1500||C.still.matches)return{};return{[a.kind==='copied'?'copy':a.kind==='dropped'?'drop':a.kind==='taken'?'back':a.kind==='stopped'?'stop':a.kind==='ended-left'?'end':a.kind]:1}}
S._model=()=>model();S.draw=()=>{ME=C.me();if(!UI.sid){D.mount(h('p',{cls:'say m'},'No session chosen.'));return}const s=sessOf(UI.sid);/* it went live (a session often shows here a moment before Huddle knows it is live): the live view draws it */if(s?.live||C.live?.(UI.sid)){HUD.nav.session(UI.sid);return}if(s?.mine)detail(UI.sid);
 if(!H&&!s){D.mount(h('p',{cls:'say m'},'Reading what Huddle says\u2026'));return}
 const st=model();if(!st.turns.length){D.mount(h('p',{cls:'say m'},'Reading the session\u2026'));return}sessView(st)};
/* a minute passes: the times on the page and the band past now are drawn again, once a minute, not while idle */
setInterval(()=>{if(place()&&!document.hidden&&!UI.busy&&!document.activeElement?.matches?.('textarea,input'))C.redraw()},60000);

/* ================================================================ the project day: first sight */
/* the session's line on the day says it in words, with one link for what can be done there */
S.dayWords=s=>{if(!H&&!ACC)return null;const sid=s.id,Hh=hostedOf(sid),Hs=hostableOf(sid),out=[];
 if(s.mine&&Hh){const d=Hh.driver;out.push(`, hosted since ${hm(Hh.since)}. `,d?`${d.person} drives until ${hm(d.until)}.`:Hh.guests?.length?`${C.list(Hh.guests.map(g=>g.person))} ${Hh.guests.length===1?'is':'are'} in it. `:'',' ',D.lnk('Open it',()=>HUD.nav.session(sid)))}
 else if(s.mine&&Hs?.ok&&!s.live&&!s.end)out.push('. Only you see it in full. ',D.lnk('Host it',()=>HUD.nav.session(sid)));
 else if(s.mine){const fb=followedBy({s});if(fb.length)out.push(`. ${fb[0].p} follows it in full since ${hm(fb[0].since)}. `,D.lnk(`Take back ${fb[0].p}\u2019s right`,()=>A.revoke(fb[0].grant.id).then(r=>{C.say(r.said||'Taken back.');ACCAT=0}).catch(e=>C.say(e.message))))}
 else if(!s.live&&!s.end){const j=joinedOf(sid),g=gotWatch(s.person,s)[0];if(j?.joined)out.push('. You are in it. ',D.lnk('Open it',()=>HUD.nav.session(sid)));else if(g)out.push(`. You may watch it in full until ${hm(g.expires_at)}. `,D.lnk('Follow it',()=>{follow(s.person,sid);HUD.nav.session(sid)}))}
 if(haltOf(sid))out.push(' It stops at each tool call.');
 return out.length?out:null};
/* what waits for this person on the day, at the end of the strand, as the day draws the rest */
S.dayWait=(w,s)=>{const sid=w.session,ag=C.agentName(s?.agent),b9=(t,on,o)=>h('button',{cls:'k s'+(o||''),on},t),open=()=>HUD.nav.session(sid);
 if(w.kind==='hosted'){const Hh=hostedOf(sid),x=Hh?.waiting?.find(z=>z.code===w.id);const M={sid,ag};return[h('b',{},`${w.from} ${x?.role==='prompt'?'drives, and wrote':'suggests'}`),h('q',{},C.marked(w.text)),h('span',{cls:'two'},b9(`Copy for ${ag}`,()=>x?copyIt(M,x).then(()=>HUD.nav.session(sid)):open()),b9('Drop',()=>x?dropIt(M,x):open(),' o')),x?h('span',{},`It drops by itself at ${hm(x.expires_at)}.`):null]}
 if(w.kind==='halt')return[h('b',{},`${ag} stops at each tool call`),h('span',{},'You took the wheel back.'),b9('Let it use its tools again',open)];
 if(w.kind==='leftover')return[h('b',{},`${ag} still runs ${s?.label||''}, on its own`),h('span',{},'since Huddle started again.'),h('span',{cls:'two'},b9('End it',()=>endLeft(sid).then(()=>C.refetch(200))),b9('Open it',open,' o'))];
 return null};

/* Huddle's window answered: what was asked is now true (or not); the screen says so and moves once */
S.confirmed=(where,s)=>{if(!String(where).startsWith('sx:'))return;const sid=where.slice(3),ok=s.state==='confirmed';HKEY='';ACCAT=0;
 const w=UI.lastWhat?.sid===sid?UI.lastWhat.what:null;
 if(ok&&w==='pass'){UI.pick=null;UI.anim={sid,kind:'lend',at:Date.now()+1200}}else if(ok&&w==='host')UI.anim={sid,kind:'in',at:Date.now()+1200};else if(ok&&w==='resume')note(sid,'resumed');
 C.redraw()};
/* starts once the page knows this computer's team */
document.fonts.ready.then(()=>setTimeout(()=>{if(HUD.state?.team)hloop();else{const t=setInterval(()=>{if(HUD.state?.team){clearInterval(t);hloop()}},3000)}},800));
}
