/* Sessions that are not live: hosting them, a guest's words, the wheel lent and taken back, a halt, a process a
   restart left over, and following a teammate's session in full (design: design/sessions, DESIGN.md).

   A session that is not live is the same thing to a person as a live one, so it is drawn by the live session's own
   drawing (page.js: its turns as columns, the braid of the people in it with the driver thick, the files each turn
   changed, what was said and run, the names at the strands' ends with what can be done to them, the column at the
   right). This file feeds that drawing (S.feed): who is in it and since when, who drives, which turn was whose, what
   waits, and the words of the column. What only a session that is not live has is drawn on the same braid: a halt and
   a process left over as the black request box, a restart as a fine line, who may join as an open ring. Every mark is
   what Huddle says (GET /api/hosting, /api/follow, /api/view, /api/access): nothing is sample.

   Who holds hosting from the page: Huddle does, not this page. A reload does not end it; with no Huddle page open on
   this computer for half a minute it ends; a computer that sleeps keeps hosting, and its guests are dropped after about
   half a minute and join again. The page says this where hosting starts and while it lasts. */
'use strict';
{
const C=HUD.core,D=HUD.draw,A=HUD.api,{h,sv,hm}=C;
const MIN=60000,TTL=15;
const S={};HUD.screens.sess=S;
let ME=null;
const me=()=>ME||C.me();
const col=p=>D.col(p);
const sleep=ms=>new Promise(f=>setTimeout(f,ms));
const NUM=['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten'];
const ago=ms=>{const m=Math.round(ms/MIN);return m<1?'less than a minute':m===1?'a minute':m<60?m+' minutes':m<120?'an hour':Math.round(m/60)+' hours'};
const dur=m=>m===30?'half an hour':m===60?'an hour':m%60===0?`${NUM[m/60]?.toLowerCase()||m/60} hours`:`${m} minutes`;

/* ================================================================ what Huddle says, kept here */
let H=null,ROWS=[],HCUR=0,ACC=null,ACCAT=0,ACCOK=0,UP=null,polling=false,HKEY='';
const FOL=new Map();/* "person/sid" -> {person, sid, on, at, events, content, cur, until, host, ended, why, err, lostAt} */
/* what this page remembers for the day: a process left running, the last hosting of a session (to draw its guests'
   strands cut where it ended), the driver's lease. It lives as long as the page: what a reload must keep is read again
   from Huddle's rows */
const MEM={halt:new Map(),left:new Map(),last:new Map(),lease:new Map(),gone:new Map(),past:new Map(),msg:new Map()};
const UI={sid:null,pick:null,all8:false,msg:MEM.msg,busy:false,box:'',sent:new Map(),err:null,joinErr:null};

const sessOf=sid=>C.view()?.sessions?.find(s=>s.id===sid)||null;
const hostedOf=sid=>H?.hosted?.find(x=>x.session===sid)||null;
const hostableOf=sid=>H?.hostable?.find(x=>x.session===sid)||null;
const haltOf=sid=>{const x=hostedOf(sid)?.halt;if(x)return{why:x.why,at:x.at,running:true};const y=H?.halts?.find(z=>z.session===sid);return y?{why:y.why,at:y.at,running:y.running}:null};
const leftOf=sid=>H?.leftovers?.find(x=>x.session===sid)||null;
const joinedOf=sid=>H?.joined&&H.joined.session===sid?H.joined:null;
const rowsOf=sid=>ROWS.filter(r=>r.session===sid);
/* a guest's side: when this person joined, and since when they drive, from the rows Huddle wrote them */
const inOut=sid=>{const r=ROWS.filter(r=>r.session===sid&&r.kind==='note'),i=[...r].reverse().find(x=>/^joined /.test(x.note||''));if(!i)return null;const o=r.find(x=>x.at>=i.at&&/no longer in|stopped hosting|hosting ended|you left/i.test(x.note||''));return{from:i.at,to:o?.at||null,why:o?.note||''}};
const joinedAt=sid=>[...ROWS].reverse().find(r=>r.session===sid&&r.kind==='note'&&/^joined /.test(r.note||''))?.at||joinedOf(sid)?.epoch||Date.now();
const driveUntil=j=>j?.drive_until||(ACC?.grants||[]).find(g=>g.id===j?.drive_grant)?.expires_at||null;
const drivesAt=sid=>[...ROWS].reverse().find(r=>r.session===sid&&r.kind==='driver'&&/^you drive/.test(r.note||''))?.at||null;
const backFrom=sid=>{const d=drivesAt(sid);return d?ROWS.find(r=>r.session===sid&&r.kind==='driver'&&r.at>=d&&!/^you drive/.test(r.note||''))||null:null};
/* why a guest is out, in words a person knows: the daemon's reason ("your watch-full grant ended: it was taken back") is
   matched, never shown */
const plainWhy=(w,host,label)=>{w=String(w||'');if(/taken back/.test(w))return `${host} no longer shares ${label} with you.`;if(/ran out/.test(w))return `The time ${host} shared ${label} with you for is over.`;if(/grant ended/.test(w))return `${host} no longer shares ${label} with you.`;return w.replace(/^./,c=>c.toUpperCase())+(/\.$/.test(w)?'':'.')};
/* the watch-full grants this person got, by whom; and those they gave, with who watches now */
const gotWatch=(person,s)=>(ACC?.grants||[]).filter(g=>g.got&&g.live&&(!g.expires_at||g.expires_at>Date.now())&&g.right==='watch-full'&&g.grantor===person&&(!g.session||g.session===s?.id||g.label===s?.label)&&(!g.project||(s?.projects||[]).includes(g.project)));
const gaveWatch=s=>(ACC?.grants||[]).filter(g=>g.mine&&g.live&&g.right==='watch-full'&&(!g.session||g.session===s?.id||g.label===s?.label)&&(!g.project||(s?.projects||[]).includes(g.project)));

/* Huddle's answers, as they come: the hosting state waits up to a few seconds for a row; the grants are read now and
   then (they change through the window, rarely) */
async function hloop(){if(polling)return;polling=true;let fails=0;
 for(;;){try{const want=!H?0:place()?4:12;/* the first answer at once: until it comes, the page cannot tell which screen a session belongs on */const r=await A.hosting(HCUR,want);fails=0;took(r)}catch(e){if(++fails>2&&H){H=null;changed()}await sleep(e.why==='missing'?60000:3000)}
  if(Date.now()-ACCAT>(place()?8000:30000)){ACCAT=Date.now();const t0=ACCAT;A.access().then(a=>{ACCOK=t0;/* who is in the project counts too: a person who came in is offered at once */const key=x=>JSON.stringify([x?.grants,x?.people?.map(p=>p.person)]);if(key(a)!==key(ACC)){ACC=a;changed()}else ACC=a}).catch(()=>{})}}}
/* Huddle here stopped and is back: whether the agent it started still runs is asked at once, not at the next long look */
let HPEEK=0;const peekH=at=>{const n=Date.now();if(n-HPEEK<3000||n-(at||0)>120000)return;HPEEK=n;A.hosting(HCUR,0).then(took).catch(()=>{})};
let LEFTK='';function took(r){/* a process left over came or went: whether the session can go live again is read again */{const k=(r.leftovers||[]).map(x=>x.session).join();if(k!==LEFTK){LEFTK=k;C.refetch?.(300)}}if(r.cursor<HCUR)ROWS=[];for(const x of r.rows||[])if(!ROWS.some(y=>y.id===x.id))ROWS.push(x);HCUR=Math.max(r.cursor||0,HCUR);if(r.up_since)UP=r.up_since;
 for(const x of r.hosted||[]){MEM.last.set(x.session,{since:x.since,guests:x.guests,label:x.label,agent:x.agent});MEM.gone.delete(x.session);MEM.past.set(x.session,ROWS.filter(y=>y.session===x.session));if(x.driver)MEM.lease.set(x.session,{...x.driver})}
 for(const[sid]of MEM.last)if(!(r.hosted||[]).some(x=>x.session===sid)&&!MEM.gone.has(sid))MEM.gone.set(sid,Date.now());
 const k=JSON.stringify({...r,rows:null,cursor:0,pages_open:0,windows:{...r.windows,free_at:0}})+ROWS.length;if(k===HKEY){H=r;return}H=r;HKEY=k;changed()}
/* the session on the page is one of these: draw it again; another place of the page only when it shows */
function changed(){if(place()||!document.hidden)C.redraw()}
const place=()=>!!UI.sid&&HUD.nav.shown?.()===UI.sid;

/* following: the events of the last hour, then each step in full from the minute this page began, as they come */
async function floop(F){while(F.on){let r=null;try{r=await A.follow(F.person,F.sid,F.cur,15)}catch(e){
   if(e.why==='no-grant'){F.on=false;F.ended={at:Date.now(),why:'taken'};A.followStop().catch(()=>{});C.redraw();break}
   F.fails=(F.fails||0)+1;if(F.fails>1&&!F.lostAt){F.lostAt=Date.now();C.redraw()}await sleep(3000);continue}
  if(!F.on)break;F.fails=0;const was=F.lostAt;if(r.host&&r.host.online===false){if(!F.lostAt)F.lostAt=Date.now()}else F.lostAt=null;
  const n0=F.events.length+F.content.length;
  for(const e of r.events||[])if(!F.events.some(x=>x.id===e.id))F.events.push(e);for(const c of r.content||[])if(!F.content.some(x=>x.id===c.id))F.content.push(c);
  F.cur=r.cursor||F.cur;F.until=r.until;F.host=r.host;F.from=F.from||r.from;
  if(F.events.length+F.content.length!==n0||was!==F.lostAt||!F.seen){F.seen=1;C.redraw()}}}
/* following again (after a stop, or once hosting ended): what this page already saw in full stays seen, so those turns keep
   their words and are not "before you followed" */
function follow(person,sid){const k=person+'/'+sid;let F=FOL.get(k);if(F&&F.on)return F;const old=F;F={person,sid,on:true,at:Date.now(),events:old?old.events.slice():[],content:old?old.content.slice():[],cur:null,ended:null};FOL.set(k,F);for(const[k2,G]of FOL)if(k2!==k&&G.on){G.on=false;G.ended={at:Date.now(),why:'other'}}floop(F);return F}
function unfollow(F){F.on=false;F.ended={at:Date.now(),why:'you'};A.followStop().then(r=>C.say(r.said||'You no longer follow it.')).catch(()=>{});C.redraw()}

/* ================================================================ reading a session's turns */
/* what was copied in reaches the agent framed as its sender's; the page shows it as theirs */
const FRAME=/^<huddle-turn from="([^"]+)" role="([^"]+)"[^>]*>\n?([\s\S]*?)\n?<\/huddle-turn>/;
const unframe=t=>{const m=FRAME.exec(String(t||''));return m?{by:m[1],via:m[2]==='driver'?'prompt':'suggest',q:m[3].trim()}:null};
/* what came of a turn, in a sentence or two of plain words: the agent's marks for code and lists are not words */
const plain=t=>String(t||'').replace(/```[\s\S]*?```/g,' ').replace(/`([^`]*)`/g,'$1').replace(/\*\*([^*]+)\*\*/g,'$1').replace(/^\s*(#+|[-*]|\d+\.)\s+/gm,'').replace(/\s+/g,' ').trim();
/* a command's option (`ls -a`, `--nocapture`) never breaks at its hyphen: a word joiner after each, which nobody sees */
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

/* the live drawing's turn: who asked, when, the words, what the agent said, its steps (r read, s search, e edit, o run,
   w web) with what each was given and gave back, the files it changed, and who drove it */
const KIND={Read:'r',NotebookRead:'r',Grep:'s',Glob:'s',LS:'r',Edit:'e',MultiEdit:'e',Write:'e',NotebookEdit:'e',Bash:'o',WebFetch:'w',WebSearch:'w'};
const WORD={r:'Read',s:'Search',e:'Edit',o:'Run',w:'Web'};
const CLASS={read:'r',edit:'e',write:'e',shell:'o',search:'s',web:'w'};
const kindOf=(tool,cls)=>KIND[tool]||CLASS[cls]||(/bash|shell|exec|command/i.test(tool||'')?'o':/edit|write|patch/i.test(tool||'')?'e':'r');
const turn9=(o)=>({id:0,ms:o.at,at:hm(o.at),by:o.by,via:o.via==='suggest'?1:0,text:o.text||'',said:C.unframe(o.said),d:{},n:{},steps:'',did:[],ran:null,st:o.run?'works':'',drv:o.drv||o.by,how:o.how||null,...o.x});

/* a teammate's session followed: events before this page began to follow (what was done), content since (what was
   said and run, in full). A turn that ended before the page followed has what was done and not its words: it says so */
function followTurns(F,St){const ev=F.events.filter(e=>e.kind!=='overlap').sort((a,b)=>a.seq-b.seq),out=[];let t=null;
 const files=St.files,fi=p=>{let i=files.indexOf(p);if(i<0){files.push(p);i=files.length-1}return i};
 const open=e=>{t={by:F.person,at:e.at,seq:e.seq,ev:[],steps:[],grey:true,q:null};out.push(t)};
 for(const e of ev){if(e.kind==='prompt'||(!t||t.end)&&e.kind!=='start'&&e.kind!=='stop'&&e.kind!=='end')open(e);if(!t)continue;
  if(e.kind==='tool')t.ev.push(e);if(e.kind==='stop'||e.kind==='end')t.end=e.at}
 const bySeq=q=>[...out].reverse().find(x=>x.seq<=q);
 for(const c of F.content.slice().sort((a,b)=>a.seq-b.seq)){let tt=c.kind==='prompt'?out.find(x=>x.seq===c.seq):bySeq(c.seq);
  if(!tt){tt={by:F.person,at:c.at,seq:c.seq,ev:[],steps:[],q:null};out.push(tt);out.sort((a,b)=>a.seq-b.seq)}
  if(c.kind==='prompt'){const f=unframe(c.prompt);tt.q=f?.q||c.prompt;tt.grey=false;if(f){tt.by=f.by;tt.via=f.via}}
  else if(c.kind==='stop'){tt.end=tt.end||c.at;if(c.reply)tt.reply=c.reply}
  else if(c.kind==='tool'){const ev1=ev.find(e=>e.seq===c.seq&&e.kind==='tool');tt.steps.push({at:c.at,seq:c.seq,tool:c.tool||ev1?.tool||'Tool',cls:ev1?.class,target:ev1?.target,out0:c.output,w:stepWords(c.tool,c.command??c.input,c.output,ev1?.target,files)});tt.full=1}}
 /* what this person sent and the host copied in is theirs, with their words, though it came before they followed */
 for(const r of ROWS)if(r.session===F.sid&&(r.kind==='suggestion'||r.kind==='prompt')&&r.text){const rc=ROWS.find(x=>x.kind==='receipt'&&x.code===r.code&&x.state==='released');if(!rc)continue;
  const tt=out.find(x=>x.at>=rc.at-2000&&x.at-rc.at<10*MIN&&(!x.q||/^!\s*huddle turn/.test(x.q)));if(tt){tt.grey=false;tt.q=r.text;tt.by=me();tt.via=r.kind==='prompt'?'prompt':'suggest'}}
 const ag=C.agentName(sessOf(F.sid)?.agent||F.host?.agent);
 return out.map((x,i)=>{const run=i===out.length-1&&!x.end;
  /* steps: in full where the page followed, else what the events say (the tool and its target, no output) */
  const st=x.steps.length?x.steps:x.ev.map(e=>({at:e.at,tool:e.tool||'Tool',cls:e.class,target:e.target,w:{t:e.target||e.tool||'',out:null}}));
  const T=turn9({at:x.at,by:x.by,via:x.via,run,drv:x.via==='prompt'?x.by:F.person,
   text:x.grey?'':x.q,said:x.reply||'',x:{grey:x.grey&&!x.q,end:x.end}});
  for(const s of st){const k=kindOf(s.tool,s.cls);T.steps+=k;const bad=/"(is_error|interrupted)"\s*:\s*true/.test(String(s.out0||''));T.did.push([WORD[k]||s.tool,s.w.t||s.target||s.tool,s.w.out!=null?(bad?'failed':'worked'):'',s.w.out,null]);if(k==='o'&&(x.steps.length||s.w.t&&s.w.t!==s.tool))T.ran=[s.w.t,s.w.out==null?'Ran':bad?'Failed':'Worked',''];
   if(k==='e'&&s.target){const j=fi(s.target);T.n[j]=T.n[j]||{a:0,r:0,bin:false,seen:1}}}
  if(!T.ran&&T.did.length&&(x.steps.length||T.did.at(-1)[1]!==T.did.at(-1)[0])){const d=T.did.at(-1);T.ran=[`${{Read:'Read',Search:'Searched',Web:'Looked up',Edit:'Edited'}[d[0]]||'Used'} ${split(d[1])[1]||d[1]}`,'Did','']}
  /* before this page followed: what was done, never what was said */
  if(T.grey){const n=st.length;T.text=F.auto?'Before you joined':'Before you followed';T.sub=n?`${NUM[n]||n} step${n===1?'':'s'}`:x.end?'It answered':null;T.said='';T.before=1}
  else if(!T.said&&x.end&&x.end<F.at)T.before=1;
  const bk=backFrom(F.sid),nx=out[i+1]?.seq??Infinity,lastAt=nx<Infinity?0:Math.max(x.at,...ev.filter(e=>e.seq>=x.seq).map(e=>e.at));
  /* tools ran again (a later turn ended with its steps): the halt is over. A turn the halt ended, with turns after it, stays so; the newest turn is halted only while no turn has run its tools since */const later=out.some(y=>y.at>x.at),freed=bk&&out.some(y=>y!==x&&y.at>bk.at&&(!later||y.at<x.at)&&y.end&&y.steps.length);
  if(!x.end&&bk&&!freed&&ag==='Claude Code'&&x.steps.length&&x.steps.at(-1).w.out!=null&&x.at>=bk.at-60000){T.st='';T.how='halted';T.ran=[x.steps.at(-1).w.t,'Stopped',`Huddle ended this turn after its tool call: ${F.person} had taken the wheel back.`]}
  /* what it does now, only while its last step has not come back: once the run row says how it went, one state */
  if(T.st==='works'&&x.steps.length&&st.at(-1).w.out==null)T.doing=(st.at(-1).tool==='Bash'?'Running ':'')+String(st.at(-1).w.t||'').slice(0,60);
  return T})}

/* ================================================================ the model of one session, as the drawing shows it */
/* the host's own session (alice): the turns are this computer's (page.js read them); here only whose each was */
function hostModel(sid,St){
 const s=sessOf(sid),Hh=hostedOf(sid),Hs=hostableOf(sid),ht=haltOf(sid),lo=leftOf(sid),last=MEM.last.get(sid),now=Date.now(),ag=C.agentName(s?.agent||Hh?.agent||Hs?.agent||lo?.agent);
 {const was=MEM.halt.get(sid);if(ht&&(!was||was.until))MEM.halt.set(sid,{at:ht.at,until:null});else if(!ht&&was&&!was.until){MEM.halt.set(sid,{...was,until:now});UI.msg.set(sid,{kind:'resumed',at:now})}}
 const live=rowsOf(sid),past=MEM.past.get(sid)||[],rows=Hh||!past.length?live:[...past,...live.filter(x=>!past.some(y=>y.id===x.id&&y.at===x.at))],hostAt=Hh?.since??last?.since??null;
 /* `! huddle turn CODE` brought a teammate's words in: the words go in as the output of a shell line, which is no
    prompt of its own, so the turn that starts as Huddle releases them is theirs, with their words */
 const relAt=t=>{const r=rows.filter(r=>r.kind==='receipt'&&r.state==='released'&&r.at>=t-90000&&r.at<=t+10000).at(-1);return r?[0,r.code]:null};
 const byCode=c=>rows.find(r=>r.code===c&&(r.kind==='suggestion'||r.kind==='prompt'));
 const hw=MEM.halt.get(sid);
 for(const t of St.turns){const bang=/^!\s*huddle turn\s+(\w+)/.exec(t.text||'')||(!t.text&&relAt(t.ms)),br=bang&&byCode(bang[1]),f=br?{by:br.person,q:br.text,via:br.kind==='prompt'?'prompt':'suggest'}:unframe(t.text);
  if(f){t.by=f.by;t.text=f.q;t.via=f.via==='suggest'?1:0;t.drv=f.via==='prompt'?f.by:me()}else t.drv=me();
  /* a turn Huddle ended at its first tool call while the wheel was taken back has no end of its own: say so */
  if((lo||said(sid)?.kind==='ended-left')&&t.st==='works'){t.st='';t.doing=null;t.ran=[t.ran?.[0]||'','Not seen',`Huddle has not seen what it did since it started again${UP?' at '+hm(UP):''}.`]}
  const nxt=St.turns.find(x=>x.ms>t.ms)?.ms??Infinity,hr=rows.find(r=>r.kind==='halt'&&/ended/.test(r.note||'')&&r.at>=t.ms&&r.at<nxt);
  if(t.did.length&&(hr||t.st==='works'&&hw&&!hw.until&&t.ms<hw.at+30*MIN)){const k=t.did.at(-1);t.st='';t.how='halted';t.ran=[k[1],'Stopped',`Huddle ended this turn after its tool call: you had taken the wheel back.`]}}
 /* let go on: said for ten minutes, also after a reload */
 {const rs=[...rows].reverse().find(r=>r.kind==='halt'&&/resumed/.test(r.note||''));if(rs&&!(UI.msg.get(sid)?.at>=rs.at)&&now-rs.at<10*MIN)UI.msg.set(sid,{kind:'resumed',at:rs.at})}
 /* when hosting ended, and why: the last "hosting ended" row after it began, or the page saw it go */
 const endRow=[...rows].reverse().find(r=>r.kind==='note'&&/^hosting ended/.test(r.note||'')&&(!hostAt||r.at>=hostAt));
 const hostEnd=Hh?null:endRow?endRow.at:MEM.gone.get(sid)||null;
 const endWhy=endRow?.note?.replace(/^hosting ended:\s*/,'')||'';
 /* who is in it: the host, then each guest in the order they came, then whoever may join */
 const lanes=[{p:me(),from:s?.start||St.turns[0]?.ms||now}],seen=new Set([me()]);
 for(const r of rows.filter(r=>r.kind==='joined'&&r.person&&(!hostAt||r.at>=hostAt-1000))){if(seen.has(r.person))continue;seen.add(r.person);const lv=rows.find(x=>x.kind==='left'&&x.person===r.person&&x.at>r.at);const g=Hh?.guests?.find(x=>x.person===r.person);
  lanes.push({p:r.person,from:g?.since||r.at,to:g?null:lv?lv.at:!Hh&&hostEnd?hostEnd:null,cut:!g&&!lv&&!Hh&&!!hostEnd})}
 for(const g of Hh?.guests||[])if(!seen.has(g.person)){seen.add(g.person);lanes.push({p:g.person,from:g.since})}
 if(!Hh&&last&&hostEnd)for(const g of last.guests||[])if(!seen.has(g.person)){seen.add(g.person);lanes.push({p:g.person,from:g.since,to:hostEnd,cut:1})}
 const may=(Hh?.may_join||Hs?.may_join||[]).filter(m=>!seen.has(m.person));
 /* who may come in: a strand from the minute they began to follow, else an open ring where it would be */
 const fb=followedBy(s);
 if(Hh||Hs?.ok&&!hostEnd)for(const m of may){const f=fb.find(x=>x.p===m.person);lanes.push(f?{p:m.person,from:f.since,follow:1,until:m.until}:{p:m.person,may:Hh?'host':'offer',until:m.until})}
 /* the wheel: who drove from when, from the rows; the lease now */
 const drive=[];for(const r of rows)if(r.kind==='driver'&&r.person&&(!hostAt||r.at>=hostAt-1000))drive.push([r.at,/^you took back|ended|expired/i.test(r.note||'')||r.person===me()?me():r.person]);
 if(Hh?.driver&&!drive.some(([,p])=>p===Hh.driver.person))drive.push([Hh.driver.since,Hh.driver.person]);
 drive.sort((a,b)=>a[0]-b[0]);
 /* what was sent: each guest's words, with what became of them */
 const marks=[];
 for(const r of rows){if((r.kind==='suggestion'||r.kind==='prompt')&&r.code&&r.person){const rc=rows.find(x=>x.kind==='receipt'&&x.code===r.code&&x.at>=r.at);const wt=Hh?.waiting?.find(w=>w.code===r.code);
  marks.push({p:r.person,at:r.at,role:r.kind==='prompt'?'prompt':'suggest',fate:wt?'wait':rc?.state==='released'?'copied':rc?.state==='ignored'?'dropped':rc?'expired':now-r.at>=TTL*MIN-5000?'expired':'dropped',q:r.text,code:r.code})}}
 return{kind:'host',dWho:[...drive].reverse().find(([,p])=>p!==me())?.[1]||null,rows,sid,s,ag,label:s?.label||Hh?.label||Hs?.label||lo?.label||'',lanes,drive,marks,hostAt,hostEnd,endWhy,Hh,Hs,lo,ht,now,
  agentEnd:s?.end&&!lo?s.end:null}}

const pastIn=s=>{const ms=(s?.strand?.marks||[]).filter(m=>m.person===me()&&/^(joined|left)$/.test(m.kind)),a=ms.find(m=>m.kind==='joined');if(!a)return null;const z=ms.at(-1);return{from:a.at,to:z.kind==='left'?z.at:C.liveEnd?.(s.id)?.at||Date.now()}};

/* a teammate's session: joined as a guest (hosted), or followed in full, or one this person may follow */
function guestModel(sid,St,F){
 if(joinedOf(sid)?.you==='driver'&&!driveUntil(joinedOf(sid))&&Date.now()-ACCAT>1500)ACCAT=0;
 const J0=joinedOf(sid)?.joined?joinedAt(sid)-1000:inOut(sid)?inOut(sid).from-1000:0;
 if(F?.auto&&F.on&&joinedOf(sid)?.joined===false){F.on=false;F.ended={at:Date.now(),why:'hosting'};A.followStop().catch(()=>{})}
 const s=sessOf(sid),j=joinedOf(sid),now=Date.now(),host=s?.person||j?.host||F?.person,ag=C.agentName(s?.agent||j?.agent);
 let turns=F?followTurns(F,St):[];
 if(!turns.length&&s){/* not followed: what the team's day has, the stretches it worked in, each with its count of steps (no words) */
  const bm=s.bucket_ms||0,act=(s.activity||[]).filter(x=>x[1]>0).sort((a,b)=>a[0]-b[0]),runs=[];for(const[i,n]of act){const r=runs.at(-1);if(r&&i-r.b<=1){r.b=i;r.n+=n}else runs.push({a:i,b:i,n})}
  const one=(a,b,n)=>turn9({at:a,by:host,x:{grey:true,before:1}}),when=(a,b)=>b-a>=MIN&&hm(a)!==hm(b)?`Worked ${hm(a)} to ${hm(b)}`:`Worked at ${hm(a)}`;
  if(bm&&runs.length>1)for(const r of runs.slice(-6)){const a=s.start+r.a*bm,b=Math.min(s.last_at||now,s.start+(r.b+1)*bm),T=one(a,b,r.n);T.text=when(a,b);turns.push(T)}
  else{const n=runs.reduce((a,x)=>a+x.n,0),T=one(s.start);T.text=n?when(s.start,s.last_at||s.start):'Nothing yet';turns.push(T)}}
 const lanes=[{p:host,from:s?.start||turns[0]?.ms||now}];
 if(j&&j.joined!==false){for(const g of j.guests||[])if(g!==host)lanes.push({p:g,from:g===me()?joinedAt(sid):(ROWS.find(r=>r.session===sid&&r.kind==='joined'&&r.person===g)?.at||joinedAt(sid))})}
 else if(j&&j.joined===false&&(inOut(sid)||UI.sent.get('joinedAt:'+sid))){const io=inOut(sid);lanes.push({p:me(),from:io?.from||UI.sent.get('joinedAt:'+sid),to:io?.to||UI.sent.get('leftAt:'+sid)||now,was:1,cut:/stopped hosting|hosting ended/i.test(io?.why||j.why||'')})}
 const out=/grant ended/i.test(C.liveEnd?.(sid)?.why||''),g0=!j?.joined&&!F?.on&&!out&&gotWatch(host,s)[0];/* in it until the right to watch was taken back: the time in it stays drawn */if(out&&!lanes.some(l=>l.p===me())){const e=C.liveEnd(sid),f=UI.sent.get('joinedAt:'+sid)||inOut(sid)?.from;if(f&&e.at)lanes.push({p:me(),from:f,to:e.at,was:1})}if(g0&&!lanes.some(l=>l.p===me()))lanes.push({p:me(),may:'offer',until:g0.expires_at,/* was in it before (it stopped, or they left) and may come in again: what they did in it stays drawn, up to where they left */past:pastIn(s)});
 if(F&&!lanes.some(l=>l.p===me()))lanes.push({p:me(),from:F.at,follow:1,to:F.ended?F.ended.at:null});
 const drive=[];for(const r of ROWS)if(r.session===sid&&r.kind==='driver'&&r.at>=J0){if(/^you drive/.test(r.note||''))drive.push([r.at,me()]);else{const w=/^(\S+) drives now/.exec(r.note||'');if(w)drive.push([r.at,w[1]])}}
 if(!j?.joined&&!inOut(sid))drive.length=0;
 if(j?.driver&&j.driver!==host&&!drive.some(d=>d[1]===j.driver))drive.push([drivesAt(sid)||now-1000,j.driver]);
 const mineRows=ROWS.filter(r=>r.session===sid&&(r.kind==='suggestion'||r.kind==='prompt')&&r.person===me()&&r.at>=J0);for(const x of UI.sent.get('rows:'+sid)||[])if(!mineRows.some(r=>r.code===x.code))mineRows.push(x);
 return{kind:F&&!j?'follow':'guest',sid,s,ag,host,label:s?.label||j?.label||F?.host?.label||'',turns,lanes,drive,mine:mineRows,now,j,F,
  lost:(j&&j.host_online===false)||(F&&F.lostAt)?(F?.lostAt||now):null}}

/* ================================================================ the column at the right */
/* its pieces, in the live session's own words and look: a small line, the sentence, what it means in grey, and what can
   be done, at the right (the one filled button only for what waits) */
const btn=(t,f,c='k',o)=>D.btn(t,f,c,o);
/* (docs/look.md) an action is the kit's icon with its word, never an underlined word; one that goes to a place stays a link */
const ICON9=t=>/^Open |^and \d|^and [a-z]+ more/.test(t)?null:/^Take (it )?back|^Withdraw/.test(t)?'back':/^Not now|^Do not send/.test(t)?'no':/^Stop/.test(t)?'stop':/^Follow/.test(t)?'see':/^Done/.test(t)?'ok':/^Hide/.test(t)?'off':/^End/.test(t)?'end':/^Copy/.test(t)?'copy':/^Let .*see/.test(t)?'see':/^Let /.test(t)?'hand':/join|^Join/.test(t)?'into':/^Host/.test(t)?'start':/^Write alone/.test(t)?'pen':/^Write together/.test(t)?'team':/^Write unseen/.test(t)?'off':/^Show/.test(t)?'see':/^Cancel/.test(t)?'x':null;
const kl9=(pre,t,on,o={})=>{const i=typeof t==='string'?ICON9(t):null;if(!i)return null;const b=HUD.kit.act(i,t,on,{key:pre+':'+(o['aria-label']||t),label:o['aria-label'],more:o['aria-expanded']});for(const k of ['id','title'])if(o[k])b[k]=o[k];return b};
const lnk=(t,f,o={})=>kl9('fo',t,f,o||{})||D.lnk(t,f,o);
const box=(small,big,sub,...acts)=>({small,big,sub,acts:acts.flat().filter(Boolean)});
const code=sid=>C.CODES.get('sx:'+sid)||null;
const setWhat=(sid,what,o={})=>{const c=C.CODES.get('sx:'+sid);if(c)Object.assign(c,{what,...o});UI.lastWhat={sid,what,...o};C.redraw()};
/* a live session this page was a guest in, ended in the last 20 minutes, and not joined or followed since */
const liveEnd=M=>{const e=C.liveEnd?.(M.sid);/* following since before it ended (Huddle follows for a guest who may) does not hide how it ended; following chosen after it does */if(!e||e.role!=='guest'||M.j?.joined||M.F?.on&&(M.F.at||0)>(e.at||0)||Date.now()-(e.at||0)>20*MIN)return null;return e};
const said=sid=>{const m=UI.msg.get(sid);return m&&Date.now()-m.at<20*MIN?m:null};
const note=(sid,kind,o={})=>{UI.msg.set(sid,{kind,at:Date.now(),...o});C.redraw()};
/* what the window allows here now: it cannot open (no screen), or it opened three times in ten minutes */
function winNow(){const w=H?.windows;if(!w)return null;if(w.ok===false)return{kind:'none',why:w.why};if(w.left===0)return{kind:'limit',at:w.free_at};if(w.open)return{kind:'open'};return null}
async function ask(sid,p,then){if(UI.busy)return;UI.busy=true;UI.err=null;try{const r=await D.ask('sx:'+sid,p);if(!r.ok){UI.err={sid,text:r.error,why:r.why};C.redraw()}else{then?.(r);HKEY=''}return r}finally{UI.busy=false;C.redraw()}}
const holdWords=Hh=>Hh.held_by==='terminal'?'You host it from outside this page; it ends when that stops.':'Hosting lasts while a Huddle page is open on this computer: with none open for half a minute, it ends. If this computer sleeps, it goes on when it wakes, and guests join again.';
const hostBtn=(M,t,c)=>btn(t,()=>ask(M.sid,A.host(M.sid)).then(r=>{if(r?.confirm)setWhat(M.sid,'host')}),c);

/* the host's column (alice) */
function hostSide(M){const{sid,ag,label,Hh,Hs,lo,ht,now}=M,c=code(sid),w=winNow(),m=said(sid),err=UI.err?.sid===sid?UI.err:null,bad=err?err.text:null;
 const mayP=C.list(M.lanes.filter(l=>l.may).map(l=>l.p));
 /* the code for Huddle's window, where it was asked for */
 if(c){const what=c.what==='host'?`Host ${label}: ${mayP||'teammates who may watch it in full'} could join it and read it as it happens.`:c.what==='pass'?`Let ${UI.pick?.p||'them'} drive until ${hm(Date.now()+(UI.pick?.min||60)*MIN)}: each prompt waits here for you to copy it into ${ag}.`:c.what==='resume'?`Let ${ag} in ${label} run tool calls again, starting with the one it stopped at.`:c.what==='watch'?`Let ${c.p} watch your sessions in ${(M.s?.projects||[])[0]||'this project'} in full again.`:'';
  return{code:c.code,small:'Huddle\u2019s window asks you first',sub:[`Type this code into the window Huddle opened. ${what}`],acts:[lnk('Hide the code',()=>{C.CODES.delete('sx:'+sid);C.redraw()})]}}
 /* a process a restart left over: what to do is in the black box on its strand */
 if(lo){if(MEM.left.has(sid))return box(`Left running at ${hm(MEM.left.get(sid))}`,`${ag} runs ${label} on its own.`,['Huddle does not watch it or answer it, and does not ask you again.'],lnk('End it after all',()=>{MEM.left.delete(sid);endLeft(sid)}));
  return box(UP?`Huddle started again at ${hm(UP)}`:'Huddle started again',`Nobody sees what ${ag} does now.`,[])}
 if(m?.kind==='ended-left')return box(`Ended at ${hm(m.at)}`,`${ag} for ${label} has ended.`,['What it changed stays.']);
 /* a halt: what to do is in the black box on the strand */
 if(ht&&!Hh)return box(ht.at?`Since ${hm(ht.at)}`:'From before Huddle started again',`${ag} stops at each tool call.`,[Hh?holdWords(Hh):null]);
 if(m?.kind==='resumed'&&now-m.at<10*MIN&&!Hh)return box(`Since ${hm(m.at)}`,`${ag} uses its tools again.`,[`${ag} is not told: if it says it still cannot use its tools, tell it that it can.`]);
 /* hosted */
 if(Hh){
  if(UI.pick&&UI.pick.sid===sid&&Hh.driver?.person===UI.pick.p)UI.pick=null;
  if(UI.pick&&UI.pick.sid===sid)return pickBox(M);
  const W=Hh.waiting||[];
  const small=`You host it since ${hm(Hh.since)}`;
  if(m?.kind==='copied'&&!ROWS.some(r=>r.kind==='receipt'&&r.code===m.code&&r.state==='released'))return box(small,m.copied===false?`Copy it from here, then paste it into ${ag}.`:`Copied. Paste it into ${ag}${m.line?' and press Enter':''}.`,[m.line?`It is one line that brings ${m.p}\u2019s words in, marked as theirs; ${ag} acts on it because you typed it. ${m.p} sees that you took it once it runs.`:`It is framed as ${m.p}\u2019s, so ${ag} knows who asked. ${m.p} sees that you took it.`],m.copied===false?lnk('Copy it',()=>navigator.clipboard?.writeText(m.text).then(()=>C.say('Copied.')).catch(()=>{})):null);
  if(m?.kind==='dropped'&&!W.length)return box(small,`Dropped at ${hm(m.at)}.`,[`Nothing of ${m.p}\u2019s words reached ${ag}. ${m.p} sees that you did not take it.`]);
  if(m?.kind==='resumed'&&now-m.at<10*MIN&&!W.length)return box(small,`${ag} uses its tools again, since ${hm(m.at)}.`,[`${ag} is not told: if it says it still cannot use its tools, tell it that it can.`,bad]);
  if(W.length)return box(small,W.length===1?`${W[0].person} ${W[0].role==='prompt'?'drives, and wrote':'suggests'}. It waits for you.`:`${NUM[W.length]||W.length} wait for you.`,[`Nothing reaches ${ag} unless you copy it in.`,bad]);
  const ex=M.marks.filter(x=>x.fate==='expired'&&x.at>=Hh.since).at(-1);if(ex&&now-ex.at<TTL*MIN+10*MIN&&!m)return box(small,`${ex.p}\u2019s words dropped by themselves at ${hm(ex.at+TTL*MIN)}.`,[`They waited ${TTL} minutes. ${ex.p} was told they did not reach ${ag}: ask ${ex.p} to send them again if you want them now.`]);
  const tb=[...M.rows].reverse().find(r=>r.kind==='driver');const tm=m?.kind==='taken'?m:tb&&/^you took back/.test(tb.note||'')&&now-tb.at<30*MIN?{at:tb.at,p:tb.person,dropped:+(/(\d+) waiting prompt/.exec(tb.note)?.[1]||0)}:null;
  if(tm&&!Hh.driver)return box(small,`You took the wheel back at ${hm(tm.at)}.`,[`${tm.dropped?`${tm.p}\u2019s ${tm.dropped===1?'prompt':'prompts'} that waited ${tm.dropped===1?'was':'were'} dropped, and ${tm.p} was told. `:''}${tm.p} may still suggest, and may drive again when you let them.`],lnk(`Take back ${tm.p}\u2019s right to drive`,()=>ask(sid,A.hostTake(sid,true),r=>{C.say(r.said||'');UI.msg.delete(sid)})));
  if(Hh.driver){const others=C.list(M.lanes.filter(l=>!l.may&&l.p!==me()&&l.p!==Hh.driver.person&&!l.to).map(l=>l.p));return box(small,`${Hh.driver.person} drives until ${hm(Hh.driver.until)}.`,[`Each prompt ${Hh.driver.person} writes waits here for you to copy into ${ag}.${others?` ${others} may still suggest.`:''}`,bad])}
  const ended=MEM.lease.get(sid);if(ended&&ended.until<=now+60000&&now-ended.until<30*MIN)return box(small,`${ended.person}\u2019s ${ended.until-ended.since>=55*MIN&&ended.until-ended.since<=65*MIN?'hour':'time'} ended at ${hm(ended.until)}.`,[`You drive again. ${ended.person} may still suggest.`],lnk(`Let ${ended.person} drive again`,()=>{UI.pick={sid,p:ended.person,min:60};C.redraw()}));
  const gs=Hh.guests||[],lastJ=gs.slice().sort((a,b)=>b.since-a.since)[0];
  if(gs.length&&now-lastJ.since<10*MIN)return box(small,`${lastJ.person} joined at ${hm(lastJ.since)}.`,[`${C.list(gs.map(g=>g.person))} ${gs.length===1?'reads':'read'} ${label} as it happens and may suggest. What they suggest waits here for you; nothing reaches ${ag} unless you copy it in.`,bad]);
  if(gs.length)return box(small,`${C.list(gs.map(g=>g.person))} ${gs.length===1?'is':'are'} in it.`,[`Nothing reaches ${ag} unless you copy it in. ${holdWords(Hh)}`,bad]);
  const fb=followedBy(M.s);if(fb.length)return box(small,`${C.list(fb.map(x=>x.p))} ${fb.length>1?'follow':'follows'} it; nobody has joined yet.`,[`${fb.length>1?'They':fb[0].p} can join it from their page now. ${holdWords(Hh)}`,bad]);
  return box(small,(Hh.may_join||[]).length?'Nobody has joined yet.':'Nobody may join it yet.',[holdWords(Hh),bad])}
 /* not hosted (any more) */
 if(M.hostEnd&&now-M.hostEnd<60*MIN){const gone=M.lanes.filter(l=>l.to&&l.p!==me()),who=C.list(gone.map(l=>l.p));
  const why=M.endWhy,agentGone=/session ended|agent|stopped running|ended$/i.test(why)&&M.s?.end;
  if(agentGone)return box(`Ended at ${hm(M.s.end)}`,`${ag} stopped, and hosting with it.`,[`${who?who+' '+(gone.length===1?'was':'were')+' told. ':''}There is nothing left to host.`]);
  const page=/page/i.test(why),rst=/start|restart/i.test(why),you=m?.kind==='stopped'||/you stopped|stopped hosting|you no longer/i.test(why);
  const mj=Hs?.may_join||[];
  return box(`Not hosted since ${hm(M.hostEnd)}`,you?'You stopped hosting.':rst?'Hosting ended when Huddle started again.':'Hosting ended.',
   [you?`${who?who+' '+(gone.length>1?'were':'was')+' told, and '+(gone.length>1?'are':'is')+' no longer in it. ':''}${mj.length?`${C.list(mj.map(x=>x.person))} may still follow it in full.`:`Only you see ${label} in full again.`}`:page?`No Huddle page was open on this computer for half a minute.${who?` ${who} ${gone.length>1?'were':'was'} told.`:''}`:rst?`Hosting does not outlive Huddle.${who?` ${who} ${gone.length>1?'were':'was'} told.`:''} ${ag} itself went on, on your computer.`:`${why?why.replace(/^./,c=>c.toUpperCase())+'.':''}${who?` ${who} ${gone.length>1?'were':'was'} told.`:''}`],
   Hs?.ok?hostBtn(M,'Host it again','k o'):null)}
 if(Hs){const mj=Hs.may_join||[],fb=followedBy(M.s);
  if(!Hs.ok)return box('Not hosted',mj.length?`Only you write to ${label}.`:`Only you see ${label} in full.`,[Hs.said||Hs.why||'']);
  if(w?.kind==='none')return box('Not hosted',`Huddle cannot host ${label} on this computer.`,['Hosting lets teammates read a session in full, and only Huddle\u2019s window may allow it, by whoever sits at this computer. There is no screen here for it.']);
  if(!mj.length)return box('Not hosted',`Only you see ${label} in full.`,ACC&&!(ACC.people||[]).some(p=>p.person!==me())?[`Nobody else is in ${(M.s?.projects||[])[0]||'this project'} yet.`]:[/* (who could be let in, and the way to it, stand under it as soon as they are known; while that is being read nothing is said about it) */ACC||Date.now()-ACCAT<5000?null:`Nobody in ${(M.s?.projects||[])[0]||'this project'} may watch your sessions in full, so nobody could join it yet.`],ACC?letWatch(M):null);
  /* a teammate follows it already: who, since when; taking that back is one word away */
  if(fb.length){const f=fb[0],more=fb.slice(1).map(x=>x.p);return box('Not hosted',`${C.list([f.p,...more])} ${fb.length>1?'follow':'follows'} it in full.`,[`${fb.length>1?'They see':f.p+' sees'} each step as it happens, since ${hm(Math.max(Math.min(...fb.map(x=>x.since)),M.s?.start||0))}, and only you write to it. Host it, and ${fb.length>1?'they':f.p} can join it and suggest.`],w?.kind==='limit'?null:hostBtn(M,`Host it`,'k o'),fb.slice(0,2).map(x=>lnk(`Take back ${x.p}\u2019s right`,()=>ask(sid,A.revoke(x.grant.id),()=>{note(sid,'unwatched',{p:x.p});ACCAT=0}))))}
  const um=m?.kind==='unwatched'?m:null;
  if(w?.kind==='limit'){const mins=Math.max(1,Math.ceil((w.at-now)/MIN));return box('Not hosted',`Only you write to ${label}.`,[`Huddle\u2019s window opened three times in ten minutes. It can open again at ${hm(w.at)}, ${mins===1?'a minute':mins+' minutes'} from now; that keeps a page from asking you again and again.`],btn(`Host it`,()=>0,'k o idle',{disabled:'',title:`Huddle\u2019s window opens again at ${hm(w.at)}`}))}
  return box('Not hosted',`Only you write to ${label}.`,[um?`${um.p} no longer watches your sessions in full: taken back at ${hm(um.at)}.`:null,`${C.list(mj.map(x=>x.person))} may follow it in full until ${hm(Math.max(...mj.map(x=>x.until||0)))}. Host it, and ${mj.length>1?'they':mj[0].person} can join it and suggest; nothing reaches ${ag} unless you copy it in.`,bad],hostBtn(M,`Host it`,'k o'))}
 if(M.agentEnd)return box(`Ended at ${hm(M.agentEnd)}`,`${ag} in ${label} stopped.`,['There is nothing to host.']);
 return box('Not live',`Only you see ${label} in full.`,[H?'':'Reading what Huddle says\u2026'])}
function letWatch(M){const ppl=(ACC?.people||[]).map(p=>p.person).filter(p=>p!==me());if(!ppl.length)return null;UI.watchP=UI.watchP&&ppl.includes(UI.watchP)?UI.watchP:ppl[0];
 return h('p',{cls:'sub lw9'},'Let ',D.pick(UI.watchP,ppl,v=>{UI.watchP=v;C.redraw()},'Who'),' watch your sessions in full, then host it. ',lnk('Let them',()=>ask(M.sid,A.grant(UI.watchP,'watch-full',(M.s?.projects||[])[0]||null,8*60,null)).then(r=>{if(r?.confirm)setWhat(M.sid,'watch',{p:UI.watchP})})))}
/* letting someone drive: for how long, in a sentence */
const LEN=[[30,'half an hour'],[60,'an hour'],[120,'two hours'],[240,'four hours'],[480,'eight hours']];
/* a drive right given before and still live: passing the wheel again uses it, so its end is the end, not a new time */
const liveDrive=(sid,p)=>(ACC?.grants||[]).find(g=>g.given&&g.live&&g.right==='drive'&&g.grantee===p&&(g.session===sid||!g.session)&&g.expires_at>Date.now());
function pickBox(M){const P=UI.pick,ag=M.ag,w=winNow(),old=liveDrive(M.sid,P.p),until=old?old.expires_at:Date.now()+P.min*MIN;
 return{small:`Let ${P.p} drive`,big:old?`Let ${P.p} drive again, until ${hm(until)}.`:h('span',{},`Let ${P.p} drive for `,D.pick(dur(P.min),LEN,v=>{P.min=v;C.redraw()},`How long ${P.p} drives`),`, until ${hm(until)}.`),
  sub:[old?`The right you gave at ${hm(old.issued_at)} still runs until then.`:null,`Each prompt ${P.p} writes waits here, as a suggestion does, and goes to ${ag} only when you copy it in. You can take the wheel back at once.`,w?.kind==='limit'?`Huddle\u2019s window opened three times in ten minutes. It can open again at ${hm(w.at)}.`:null,UI.err?.sid===M.sid?UI.err.text:null],
  acts:[lnk('Not now',()=>{UI.pick=null;C.redraw()}),btn(`Let ${P.p} drive`,()=>ask(M.sid,A.hostPass(M.sid,P.p,P.min)).then(r=>{if(r?.confirm)setWhat(M.sid,'pass')}),'k o',w?.kind==='limit'||w?.kind==='none'?{disabled:''}:{})]}}
/* Claude Code and Codex act on a teammate's words only when the person typed the line that brings them in (`!` runs
   it in the session's shell, and Huddle releases the words then, framed as the teammate's); pasting the framed words
   themselves is refused there. So for them Copy gives that one line, and the words wait until it runs. */
const BANG=new Set(['claude-code','codex']);
async function copyIt(M,w){if(UI.busy)return;UI.busy=true;try{const line=BANG.has(M.s?.agent||M.Hh?.agent);const r=line?{text:`! huddle turn ${w.code}`}:await A.hostCopy(w.code);let ok=true;try{await navigator.clipboard.writeText(r.text)}catch(e){ok=false}
  note(M.sid,'copied',{p:w.person,wat:w.at,q:w.text,role:w.role,text:r.text,code:w.code,copied:ok,line});C.say(ok?(line?`Copied. Paste it into ${M.ag} and press Enter.`:`Copied. Paste it into ${M.ag}.`):`Copy it from the page: the browser did not let Huddle copy it.`)}
 catch(e){UI.err={sid:M.sid,text:e.message,why:e.why};C.say(e.message)}finally{UI.busy=false;HKEY='';C.redraw()}}
async function dropIt(M,w){if(UI.busy)return;UI.busy=true;try{const r=await A.hostDrop(w.code);note(M.sid,'dropped',{p:w.person,wat:w.at,q:w.text,role:w.role,code:w.code});C.say(r.said||'Dropped.')}catch(e){UI.err={sid:M.sid,text:e.message,why:e.why};C.say(e.message)}finally{UI.busy=false;HKEY='';C.redraw()}}
async function endLeft(sid){const r=await ask(sid,A.leftoverEnd(sid));if(r?.ok){note(sid,'ended-left');MEM.left.delete(sid)}}
async function take(M){const lease=M.Hh?.driver;const r=await ask(M.sid,A.hostTake(M.sid,false));if(r?.ok){const n=+(/(\d+) waiting prompt/.exec(r.said||'')?.[1]||0);note(M.sid,'taken',{p:lease?.person,dropped:n});MEM.lease.set(M.sid,{...lease,until:lease?.until});C.say(r.said||'You drive again.')}}

/* the black box on the strand: what waits for this person and only that (a halt, a process left over) */
function blackBox(M){const{sid,ag,label,lo,ht,now}=M,w=winNow(),err=UI.err?.sid===sid?UI.err:null;
 const sec=(...k)=>h('section',{id:'stop',cls:'stop x9b','aria-label':'What waits for you'},...k);
 if(lo&&!MEM.left.has(sid)){
  if(lo.checked===false||err?.why==='unchecked')return sec(h('p',{},`Since Huddle started again${UP?' at '+hm(UP):''}, ${ag} may still run ${label} on its own.`),h('h3',{},'Huddle cannot tell here whether that program is still the one it started, so it does not end it.'),h('p',{},`If it still runs, quit ${ag} as you quit any program on this computer, then say so here.`),h('div',{cls:'btns'},btn('I have ended it',()=>{UI.endTry=sid;endLeft(sid)},'k'),btn('Leave it running',()=>{MEM.left.set(sid,Date.now());note(sid,'left')},'k o')),
   err&&(err.why!=='unchecked'||UI.endTry===sid)?h('p',{cls:'warn',role:'alert'},err.why==='unchecked'?`${ag} still runs: Huddle still sees that program.`:err.text):null);
  /* the head above already says when Huddle started again: the box says what runs, and since when */
  return sec(h('p',{},lo.started_at?`Huddle started it at ${hm(lo.started_at)}, before the restart.`:'Huddle started it, before the restart.'),h('h3',{},`${ag} still runs `,h('span',{cls:'nb9'},label),', on its own.')/* the name stays whole, never broken at its hyphen */,h('p',{},'Huddle checked it is the one it started. Nobody sees what it does or answers what it asks. Ending it stops what it is doing now; what it changed stays.'),
   h('div',{cls:'btns'},btn('End it',()=>endLeft(sid),'k'),btn('Leave it running',()=>{MEM.left.set(sid,Date.now());note(sid,'left');C.say(`${ag} runs on, on its own.`)},'k o')),
   err?h('p',{cls:'warn',role:'alert'},err.why==='gone'?'Huddle did not end it: that process had already stopped. Nothing is left running.':err.why==='unchecked'?'Huddle cannot check here that it is still the one it started, so it did not end it. Quit it as you quit any program, then press Leave it running.':err.text):null)}
 if(ht){const c=code(sid);return sec(h('p',{},!ht.at?'Since before Huddle started again:':!ht.why||/ took back the driver right$/.test(ht.why)?`Since ${hm(ht.at)}${M.dWho?', when you took the wheel back from '+M.dWho:', when you took the wheel back'}:`:/* the wheel came back without anyone taking it: why, in this person's words */`Since ${hm(ht.at)}, when ${(n=>ht.why.split(n+'\u2019s ').join('your ').split(n+"'s ").join('your '))(me())}:`),h('h3',{},`${ag} stops at each tool call.`),
  h('p',{},ht.at?`Huddle stopped it at its next tool call, so nothing ${M.dWho||'a guest'} started goes on without you. What you type into it yourself still goes in; it ends each turn at its first tool call.`:`You took the wheel back before Huddle started again, and that outlives the restart.${ht.running?'':` ${ag} is not running now: when it starts again in this folder, it stops at its first tool call too.`}`),
  c&&c.what==='resume'?h('div',{cls:'cw9b',role:'status'},h('strong',{cls:'mono'},c.code),h('p',{},`Type this code into the window Huddle opened, and ${ag} runs tool calls again.`)):
  w?.kind==='none'?h('p',{cls:'warn'},'Huddle cannot open its window on this computer, and only that window may let it go on.'):
  h('div',{cls:'btns'},btn('Let it use its tools again',()=>ask(sid,A.letToolsRun(sid)).then(r=>{if(r?.confirm)setWhat(sid,'resume')}),'k',w?.kind==='limit'?{disabled:''}:{})),
  w?.kind==='limit'?h('p',{cls:'warn'},`Huddle\u2019s window opened three times in ten minutes. It can open again at ${hm(w.at)}.`):null,err?h('p',{cls:'warn',role:'alert'},err.text):null)}
 return null}

/* the guest's column (bob): may follow; follows; joined, suggesting or driving; hosting stopped */
function guestSide(M,St){const{sid,ag,host,label,j,F,now}=M,err=UI.joinErr?.sid===sid?UI.joinErr:null;
 /* a live session this page was in has just ended: why, in its own words, before anything else is offered */
 const le=liveEnd(M);if(le){const may=gotWatch(host,M.s)[0],at=le.at||now,why=le.why;
  /* the right to watch was taken back or ran out: the session goes on without this person, so it did not end, and
     nothing is offered that the right no longer allows (as the live page says it, page.js over 'out') */
  const out=!le.restart&&/grant ended/i.test(why||'');
  /* a right given again counts only as this page heard of it after the taking back: until then it asks at once */
  const again=out&&may&&ACCOK>at+500;if(out&&!(ACCAT>at+500))ACCAT=0;
  if(out)return box(`Since ${hm(at)}`,plainWhy(why,host,label),
   [`You can read what you saw until you close this page. Nothing new comes to you, and nothing you write goes to ${ag}.`,again&&M.s?.hosted?`${host} lets you watch it again: join it to go on.`:null,err?.text],again&&M.s?.hosted?HUD.kit.btn('into','Join again',()=>joinIt(M),{key:'join9:'+M.sid,open:1}):null);
  const big=le.restart?`Huddle on this computer stopped at ${hm(at)}.`:/machine restarted|^Huddle on .* stopped/.test(why)?`Huddle on ${host}\u2019s computer stopped at ${hm(at)}.`:/ ended it$/.test(why)?`${host} ended it at ${hm(at)}.`:/^Claude Code exited|^Codex/.test(why)?`${ag} stopped on ${host}\u2019s computer.`:/stopped hosting|hosting ended/.test(why)?`${host} stopped hosting ${label}.`:'The live session ended.';
  const sub=le.restart?`Your link to ${label} was lost with it, not what you saw: that stays on this page until you leave it.`:/machine restarted|^Huddle on .* stopped/.test(why)?`The live session ended with it. What you saw stays on this page until you leave it.`:/ ended it$/.test(why)?`What you saw stays on this computer for as long as your rule on This computer keeps the turns you were in.`:/^Claude Code exited|^Codex/.test(why)?`It stopped at ${hm(at)}, and the live session ended with it. What you saw stays on this page until you leave it.`:`The live session ended at ${hm(at)}. What you saw stays on this page until you leave it.`;
  /* the host runs it live again: that is the news; how it ended before is the past */
  if(M.s?.hosted&&!le.restart)return box('Live again',`${host} runs ${label} live again.`,[big.replace(/\.$/,'')+', and the live session ended with it. What you saw then stays on this page until you leave it.',`Join it to go on.`,err?.text],null,HUD.kit.btn('into','Join again',()=>joinIt(M),{key:'join9:'+M.sid,open:1}));
  return box(`Since ${hm(at)}`,big,[sub,M.F?.on?`You still follow it: each step ${ag} takes shows here.`:null,M.s?.hosted?`${host} runs it live now: join it to go on.`:`When ${host} runs it live again, you can join it.`,err?.text],M.F?.on?lnk('Stop following',()=>unfollow(M.F)):may&&!M.s?.hosted&&!M.s?.end&&!/^Claude Code exited|^Codex/.test(why)/* nothing to follow once its agent stopped; one whose Huddle stopped mostly took the agent with it, and word of that comes later: only a session that has done something since goes on */&&(!/machine restarted|^Huddle on .* stopped/.test(why)||(M.s?.last_at||0)>at)?HUD.kit.act('see','Follow',()=>{follow(host,sid);C.redraw()},{key:'follow9:'+sid,label:'Follow it'}):null,M.s?.hosted?HUD.kit.btn('into','Join again',()=>joinIt(M),{key:'join9:'+M.sid,open:1}):null)}
 if(j&&j.joined){
  /* the host left the team: the session ended with it, and there is nothing to join again */
  if((j.host_online===false||M.lost)&&HUD.state?.people?.length&&!HUD.state.people.includes(host))return box(hm(M.lost||now),`${host} left ${HUD.state?.team?.name||'the team'}, and ${label} ended with it.`,['What you saw stays on this page until you leave it.']);
  if(j.host_online===false||M.lost&&!F?.lostAt)return box(hm(M.lost||now),`The link to ${host}\u2019s computer closed.`,[`Nothing new reaches you, and what you write does not reach ${host}. Huddle tries again when you join again.`],HUD.kit.btn('into','Join again',()=>joinIt(M),{key:'join9:'+M.sid,open:1}));
  return{box:suggestBox(M),err:err?.text}}
 if(j&&j.joined===false&&!F?.on&&(F?.ended?.why==='hosting'||UI.sent.get('leftAt:'+sid)||inOut(sid)?.to)){const at=inOut(sid)?.to||F?.ended?.at||now,stop=/stopped hosting/.test(j.why||''),may=gotWatch(host,M.s)[0];
  /* asked to look again, and the host said yes: in again at once, as the ask promised */if(may&&HUD.lookask?.again?.has(sid)){HUD.lookask.again.delete(sid);setTimeout(()=>joinIt(M),0)}
  return box(`Since ${hm(at)}`,stop?`${host} stopped hosting ${label}.`:`You are not in ${label} now.`,[stop?`You are no longer in it, and nothing you write reaches ${ag}. What you saw stays on this page until you leave it.${may?' You may still follow it in full.':''}`:plainWhy(j.why,host,label),err?.text],
   stop&&may?[lnk('Try to join again',()=>joinIt(M)),btn('Follow it',()=>{follow(host,sid);C.redraw()},'k o')]:/grant ended/.test(j.why||'')&&!may?/* the right is gone: joining cannot work; asking to look can, and comes back in once the host says yes */(HUD.lookask?.at?.({host,sid,s:M.s,label},{again:1})||null):[may?HUD.kit.act('see','Follow',()=>{follow(host,sid);C.redraw()},{key:'follow9:'+sid,label:'Follow it'}):null,HUD.kit.btn('into','Join again',()=>joinIt(M),{key:'join9:'+M.sid,open:1})])}
 if(F){
  if(F.ended)return box(`Since ${hm(F.ended.at)}`,F.ended.why==='taken'?`${host} took back your right to watch in full.`:'You stopped following.',[F.ended.why==='taken'?`You no longer follow ${label}. What you saw stays on this page until you leave it.`:`${host} was told. What you saw stays on this page until you leave it; Huddle does not keep it.`],F.ended.why!=='taken'?btn('Follow it again',()=>{follow(host,sid);C.redraw()},'k o'):null);
  if(F.lostAt)return box(`Since ${hm(F.lostAt)}`,`${host}\u2019s computer does not answer.`,[`It may be asleep. You still follow ${label}: what happens there shows here once it answers again.`],btn('Stop following',()=>unfollow(F),'k o'));
  const lt=St.turns.at(-1);
  if(M.s?.hosted&&!j?.joined)return box(`You follow it since ${hm(F.at)}`,`${host} hosts ${label} now.`,[`Join it, and you read what ${ag} says too and may suggest; ${host} copies into ${ag} what ${host} wants.`,err?.text],lnk('Stop following',()=>unfollow(F)),btn('Join it',()=>joinIt(M),'k'));
  return box(`You follow it since ${hm(F.at)}`,lt&&!lt.before&&lt.st!=='works'&&lt.text?`${ag} waits for ${host}.`:`You follow ${label} in full.`,
   [`Each step ${ag} takes shows here as it happens, while this page is open, and ${host} sees that you follow. Following shows what ${ag} does, not what it says.`,M.s?.hosted&&!j?.joined?`${host} hosts it now: join it to suggest.`:`When ${host} hosts it, you can join it: then you read what ${ag} says too, and may suggest.`,err?.text],
   M.s?.hosted&&!j?.joined?lnk(`Join it`,()=>joinIt(M)):null,btn('Stop following',()=>unfollow(F),'k o'))}
 /* may watch in full, not following */
 const g=gotWatch(host,M.s)[0];
 if(g&&M.s?.hosted)return box(`You may join it until ${hm(g.expires_at)}`,`${host} hosts ${label} now.`,[`Join it, and you read it as it happens and may suggest; ${host} copies into ${ag} what ${host} wants. Or follow it: you see each step, and write nothing.`,err?.text],HUD.kit.act('see','Follow',()=>{follow(host,sid);C.redraw()},{key:'follow9:'+sid,label:'Follow it'}),btn(`Join it`,()=>joinIt(M),'k'));
 if(g)return box(`You may follow it until ${hm(g.expires_at)}`,`Follow ${label} in full?`,[`You see each step as it happens and write nothing; ${host} sees that you follow. When ${host} hosts it, you can join it and suggest.`,err?.text],btn('Follow it',()=>{follow(host,sid);C.redraw()},'k'));
 return box('Not live',`${host} has not let you watch ${label} in full.`,[`You see when it ran and what it changed. Ask ${host} if you want to follow it.`])}
/* the guest's box, as the live session's: what you suggest (or, driving, your prompt), and who sends it on */
function suggestBox(M){const drives=M.j?.you==='driver',ta=h('textarea',{id:'sx-ta',maxlength:16000,placeholder:`What should ${M.ag} do?`,'data-k':'sx-box:'+M.sid});
 /* back in: what was written and not sent before is in the box again */if(!UI.box&&C.draft?.(M.sid)?.trim()){UI.box=C.draft(M.sid);C.dropDraft?.(M.sid)}
 ta.value=UI.box;const fit=()=>{ta.style.height='0';ta.style.height=ta.scrollHeight+ta.offsetHeight-ta.clientHeight+'px';ta.closest('#next')?.querySelector('.k')?.classList.toggle('idle',!ta.value.trim())};
 ta.oninput=()=>{UI.box=ta.value;fit()};ta.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();sendIt(M,ta)}if(e.key==='Escape')ta.blur()};requestAnimationFrame(fit);
 return{label:drives?(driveUntil(M.j)?`You drive until ${hm(driveUntil(M.j))}`:'You drive'):'Your suggestion',ta,key:(/Mac/.test(navigator.platform)?'Cmd':'Ctrl')+' Enter',send:btn(drives?`Send to ${M.host}`:`Suggest to ${M.host}`,()=>sendIt(M,ta),'k'+(UI.box.trim()?'':' idle'))}}
async function sendIt(M,ta){const v=ta.value.trim();if(!v){ta.focus();return}if(UI.busy)return;UI.busy=true;const was=ta.value;try{const r=await A.suggest(v,M.j?.you==='driver'?'drive':'suggest',M.sid);const k='rows:'+M.sid;UI.sent.set(k,[...(UI.sent.get(k)||[]),r.row]);UI.box=ta.value=C.rest(UI.box,was);C.say(`Sent to ${M.host}.`)}catch(e){UI.joinErr={sid:M.sid,text:e.message};C.say(e.message)}finally{UI.busy=false;C.redraw()}}
async function joinIt(M){UI.joinErr=null;C.say(`Asking to join ${M.label}\u2026`);try{const r=await A.joinSession(M.host,M.sid);const j=r.joined;if(j&&j.joined){UI.sent.set('joinedAt:'+M.sid,Date.now());UI.sent.delete('leftAt:'+M.sid);H&&(H.joined=j);follow(M.host,M.sid).auto=true;C.say(`You joined ${M.label}.`)}else{UI.joinErr={sid:M.sid,text:/not hosting/i.test(j?.why||'')?`${M.host} does not host ${M.label} now: you can follow it, not write to it.`:`Not joined: ${j?.why||'no reason given'}.`};C.say(UI.joinErr.text)}}catch(e){UI.joinErr={sid:M.sid,text:e.message};C.say(e.message)}HKEY='';C.redraw()}
/* what this guest sent, as the live session's notes stand under its box: the words, and what became of them */
function guestNotes(M){const out=[],{host,ag,now}=M;const rcOf=x=>ROWS.filter(r=>r.kind==='receipt'&&r.code===x?.code).at(-1);
 const recent=M.mine.slice().sort((a,b)=>a.at-b.at).filter(x=>{const rc=rcOf(x);return!rc||rc.state==='queued'||rc.state==='sent'?now-x.at<TTL*MIN:now-rc.at<10*MIN}).slice(-3);
 for(const x of recent){const rc=rcOf(x),tb=/took back/.test(rc?.note||''),ex=/expired|by itself|minutes/.test(rc?.note||'');
  const st=!rc||rc.state==='sent'?`On its way to ${host}\u2019s computer. It drops by itself at ${hm(x.at+TTL*MIN)} if ${host} does nothing.`:rc.state==='queued'?`Waiting for ${host}. It drops by itself at ${hm(x.at+TTL*MIN)} if ${host} does nothing.`:rc.state==='released'?`${host} copied it into ${ag} at ${hm(rc.at)}, as your words.`:rc.state==='ignored'?`${host} did not take it, at ${hm(rc.at)}. Nothing of it reached ${ag}.`:tb?`${host} took the wheel back at ${hm(rc.at)}, so it was dropped. You may still suggest.`:ex?`It dropped by itself at ${hm(rc.at)}. Nothing of it reached ${ag}.`:rc.state==='refused'?'Huddle refused it.':`It did not reach ${ag}.`;
  out.push(noteEl({by:me(),at:x.at,role:x.kind==='prompt'?'prompt':'suggest',text:x.text},[h('small',{},st)]))}
 /* the wheel taken back from this guest, and what that did to the turn that ran for them */
 const tb=backFrom(M.sid);
 if(tb&&M.j?.joined&&M.j?.you!=='driver'&&now-tb.at<30*MIN){const ran=/expired|ran out|ended/i.test(tb.note||''),e=h('div',{cls:'q'},h('p',{},ran?`Your time to drive ran out at ${hm(tb.at)}.`:`${host} took the wheel back at ${hm(tb.at)}.`),
  h('small',{},`${!ran&&(M.s?.agent||M.j?.agent)==='claude-code'&&!M.turns.some(t=>t.ms>tb.at&&t.did.some(d=>d[2]==='worked')&&!t.how)?`What ${ag} was doing then ended at its next tool call, and it stops at each tool call until ${host} lets it go on. `:''}You may still suggest.`));e.style.setProperty('--who',col(host));out.unshift(e)}
 return out}
/* one person's words in the column, as the live session's note: who, when, the words, then what can be done or what
   became of them */
/* what someone wrote, its hidden characters marked; a command's option stays with its command ("ls -a" never breaks at the dash) */
const op9=t=>C.marked(t).flatMap(x=>typeof x==='string'?x.split(/((?<=^|[\s(])[^\s(]{1,12}(?: -{1,2}(?=[\w-])[^\s]*)+)/).map((y,i)=>i%2?h('span',{cls:'nb9'},y):y):[x]);
function noteEl(n,tail){const e=h('div',{cls:'q'},h('small',{},`${n.by===me()?'You':n.by}${n.role==='prompt'?(n.by===me()?' wrote':' drives, and wrote'):n.by===me()?' suggested':' suggests'}, ${hm(n.at)}${n.count?'  \u00b7  '+n.count:''}`),h('p',{},op9(n.text)),...tail);e.style.setProperty('--who',col(n.by));return e}
/* the host's waiting inputs: Copy (the one filled button) and Drop */
function waitNote(M,w,first,count){const ag=M.ag,left=w.expires_at||w.at+TTL*MIN;
 return noteEl({by:w.person,at:w.at,role:w.role==='prompt'?'prompt':'suggest',text:w.text,count},[h('div',{},D.btn(`Copy for ${ag}`,()=>copyIt(M,w),first?'k s':'k o s'),D.btn('Drop',()=>dropIt(M,w),'k o s')),first?h('small',{},`It drops by itself at ${hm(left)} if you do nothing. ${w.person} is told either way.`):null])}

/* who is in it, at the strands' ends: since when, what they do now, and the one thing that can be done to them */
function hostEnd(M,p){const Hh=M.Hh,d=Hh?.driver?.person,l=M.lanes.find(x=>x.p===p);if(!l)return null;
 if(p===me()){if(M.lo)return{phrase:MEM.left.has(M.sid)?'left it running':'started it live, before the restart',off:1};
  {const e=said(M.sid);if(e?.kind==='ended-left')return{phrase:`ended it at ${hm(e.at)}`,off:1}}
  return{phrase:Hh?(d?'host it':M.ht?'host it and drive again':'host it and drive'):M.agentEnd?'ended it':'drive',d:!d}}
 /* who may come in: whether they follow it now, in two or three words; until when is said in the column */
 if(l.follow)return{phrase:`follows, since ${hm(l.from)}`};
 /* a person is written to from the head's "Write to bob" (their own Huddle page, this session as the place): not again at the
    strand's end, where it pushed the state ("can suggest") into dots and ran over it */
 const wr=null;
 if(l.may)return{phrase:l.may==='host'?'may join, not in it now':'may follow, not watching now',off:1,act:wr};
 if(l.to)return{phrase:`was in it ${hm(l.from)} to ${hm(l.to)}`,off:1,act:wr};
 if(d===p)return{phrase:`drives until ${hm(Hh.driver.until)}`,d:1,act:btn('Take back',()=>take(M),'k o s')};
 const md=Hh?.may_drive?.find(x=>x.person===p),was=M.drive.filter(([,q])=>q===p),w1=was.at(-1),w2=w1&&(M.drive.find(([t,q])=>t>w1[0]&&q!==p)?.[0]||M.now);
 const act=!Hh||Hh.driver||UI.pick?.sid===M.sid&&UI.pick.p===p?null:md&&!md.why?btn(`Let ${p} drive`,()=>{UI.pick={sid:M.sid,p,min:60};UI.err=null;UI.msg.delete(M.sid);C.redraw()},'k o s'):null;
 /* with its pill the end keeps to two words, whole: since when stands in the column */
 /* a guest is a person: writing to them, on their own Huddle page, from this session, beside Let drive (not instead) */
 return{phrase:was.length||act||M.now-l.from>=10*MIN?'can suggest':`since ${hm(l.from)}, can suggest`,act:act&&wr?h('div',{cls:'acts9'},wr,act):act||wr}}
function guestEnd(M,p){const{host,j,F}=M,dr=j?.driver,l=M.lanes.find(x=>x.p===p);if(!l)return null;const hosted=M.s?.hosted&&!(j&&j.joined===false&&/stopped hosting|hosting ended/.test(j.why||''));
 const le=liveEnd(M);/* hosting again: that is what is true now */if(p===host&&le&&!M.s?.hosted)return{phrase:/ ended it$/.test(le.why)?`ended it at ${hm(le.at)}`:`hosted it until ${hm(le.at)}`,off:1};
 if(p===host)return{phrase:j?.joined?(dr&&dr!==host?'hosts it':'hosts it and drives'):M.lost?`not reached since ${hm(M.lost)}`:hosted?'hosts it':M.s?.end?(e0=>e0&&!/ ended it$/.test(e0.why)?`hosted it until ${hm(e0.at||M.s.end)}`:`ended it at ${hm(M.s.end)}`)(C.liveEnd?.(M.sid)):'drives',d:!dr||dr===host,off:!!M.lost};
 if(l.may)return{phrase:hosted?'may join':'may follow',off:1};
 if(p===me()){/* the right to watch was taken back: nothing is followed any more, whatever the follow state says yet */if(le&&!le.restart&&/grant ended/i.test(le.why||'')&&!F?.ended)return{phrase:`watched until ${hm(le.at||M.now)}`,off:1};if(l.follow)return F?.ended?{phrase:`followed ${hm(F.at)} to ${hm(F.ended.at)}`,off:1}:{phrase:'follow'};
  if(l.to)return{phrase:`were in it ${hm(l.from)} to ${hm(l.to)}`,off:1};
  if(j?.you==='driver')return{phrase:driveUntil(j)?`drive until ${hm(driveUntil(j))}`:'drive now',d:1};
  const d0=M.drive.find(d=>d[1]===me()),d1=d0&&M.drive.find(d=>d[0]>d0[0]&&d[1]!==me());
  if(d0&&d1)return{phrase:hm(d0[0])===hm(d1[0])?`drove at ${hm(d0[0])}, can suggest`:`drove ${hm(d0[0])} to ${hm(d1[0])}, can suggest`};
  return{phrase:`since ${hm(l.from)}, can suggest`}}
 return{phrase:dr===p?'drives':'in it, can suggest',d:dr===p}}

let RULER=null;
/* a phone's width: the strand's end has room for two or three words */
const SHORT=[[/^(drives?) until/,'$1'],[/^(follows?), since/,'$1'],[/^may follow/,'may follow'],[/^may join/,'may join'],[/^(was|were) in it/,'$1 in it'],[/can suggest$/,'can suggest'],
 [/^host it and drive/,'host it'],[/^hosts it and drives/,'hosts it'],[/^started it live/,'started it, before the restart'],[/^not reached/,'not reached'],[/^ended it/,'ended it'],[/^followed /,'followed']];
const short=t=>{for(const[rx,w]of SHORT){const m=rx.exec(t||'');if(m)return w.replace('$1',m[1]||'')}return t};
/* the host's view of a teammate who follows (alice): from the grants given, who watches now */
function followedBy(s){const out=[];if(!s)return out;for(const g of gaveWatch(s))for(const w of g.watching||[])out.push({p:g.grantee,since:w.since,grant:g});return out}

/* ================================================================ feeding the live session's drawing */
/* a session that is not live: one of this person's own here that Huddle hosts, could host, holds up (a halt) or left
   over; or a teammate's this person joined, follows, or may watch in full */
S._dbg=()=>({F:[...FOL.values()].map(F=>({content:F.content.map(c=>({...c,output:String(c.output??"").slice(0,80),input:String(c.input??"").slice(0,80)})),evs:F.events,p:F.person,sid:F.sid,on:F.on,ended:F.ended,ev:F.events.length,lost:F.lostAt})),sid:UI.sid});
S.joined=sid=>!!joinedOf(sid)?.joined;S.knows=()=>!!H;
/* who may join a session of this person's that Huddle runs live, and is not in it (the live page lists them, each with Write) */
S.mayJoin=sid=>(hostedOf(sid)?.may_join||hostableOf(sid)?.may_join||[]).map(m=>({person:m.person,until:m.until}));
 S.takes=sid=>{if(!sid)return false;/* live here (again): the live page has it, whatever was said of it before */if(C.live?.(sid))return false;/* one's own live session that just ended here: the live page says how it ended, and offers to go live again */if(C.liveEnd?.(sid)?.role==='host'){if(!H)hloop();else if(C.liveEnd(sid).restart&&!leftOf(sid))peekH(C.liveEnd(sid).at);if(!leftOf(sid))return false}/* (unless the agent it ran still runs, on its own: what to do with it comes first) */if(said(sid)?.kind==='ended-left')return true;const s=sessOf(sid);if(!H&&s?.mine&&!s.live)hloop();/* asked before Huddle said what it hosts: ask now, not after the fonts */if(!s&&!leftOf(sid)&&!joinedOf(sid))return false;if(s?.live||C.live?.(sid))return false;
 if(s&&s.mine)return!!(hostedOf(sid)||hostableOf(sid)||haltOf(sid)||leftOf(sid)||MEM.last.has(sid));
 if(leftOf(sid)||haltOf(sid))return true;
 /* a teammate's session this computer was in as a guest, ended: the live drawing shows what it kept of it */
 if(C.liveEnd?.(sid)?.role==='guest'&&C.stale9?.(sid))return false;
 if(s&&s.role==='guest'&&s.end&&!s.hosted&&!joinedOf(sid)?.joined)return false;
 return!!(joinedOf(sid)||[...FOL.values()].some(F=>F.sid===sid)||s&&gotWatch(s.person,s).length)};
S.open=o=>{{const j=joinedOf(o.sid);if(j?.joined&&![...FOL.values()].some(F=>F.sid===o.sid&&F.on))follow(j.host,o.sid).auto=true}if(o.sid&&o.sid!==UI.sid){UI.sid=o.sid;UI.pick=null;UI.all8=false;UI.err=null;UI.joinErr=null;UI.box=''}if(o.follow){const s=sessOf(o.sid);if(s)follow(s.person,o.sid)}hloop()};
/* St: the live drawing's session (page.js model()); its turns are this computer's (the host's) or none (a guest's) */
S.feed=St=>{ME=C.me();const sid=St.sid,s=sessOf(sid),own=s?s.mine:!!leftOf(sid);
 const F=[...FOL.values()].find(F=>F.sid===sid&&(F.on||F.ended))||null;
 /* one's own session: its turns are read as the live session's are, once Huddle said it belongs here */
 if(own&&!St.turns.length&&Date.now()-(UI.loadAt||0)>3000){UI.loadAt=Date.now();C.load?.()}
 const M=own?hostModel(sid,St):guestModel(sid,St,F);
 /* a Claude Code that has ended is written to no more: the head line drops Write to it */
 if(own&&(said(sid)?.kind==='ended-left'||M.agentEnd))St.end=St.end||M.agentEnd||said(sid).at;
 if(!own){/* a live session this page was in, ended: what it saw stays (DESIGN: "What you saw stays on this page until you leave it"), and what the team view or following adds comes after it */const le0=C.liveEnd?.(sid),last=le0?.role==='guest'&&St.turns.length?Math.max(...St.turns.map(t=>t.ms)):null;St.turns=last!=null?[...St.turns,...M.turns.filter(t=>t.ms>last+1000&&!t.grey)]:M.turns;St.host=M.host;St.isHost=false}
 St.turns.sort((a,b)=>a.ms-b.ms).forEach((t,i)=>{t.id=i+1});
 /* who is in it, the host first, and since when; who drives now */
 St.people=M.lanes.map(l=>l.p);
 /* the strands' row as tall as its lanes at the prototype's pitch (46 px, 24 over the top lane and under the lowest, as p8's three), so
    the first lane stands as far under the words over it as in a live session, with two people or eight */
 C.$('#map')?.style.setProperty('--br9',Math.round(Math.max(60,48+(St.people.length-1)*46.2))+'px')/* (one strand: the drawing's own least height) */;St.joined={};for(const l of M.lanes)if(l.p!==M.lanes[0].p&&(!l.may||l.past))St.joined[l.p]=l.past?.from??l.from;
 St.was=new Map(M.lanes.filter(l=>l.past).map(l=>[l.p,l.past.to]));
 const lease=own?M.Hh?.driver?.person:M.j?.joined?M.j.driver:null;St.driver=lease&&St.people.includes(lease)?lease:M.lanes[0].p;
 St.ag=C.agentName(own?(M.s?.agent||M.Hh?.agent||M.Hs?.agent||M.lo?.agent):(M.s?.agent||M.j?.agent),1);
 /* who drove from when, the host first: the braid crosses where the wheel changed hands, also between two turns */
 St.drives=[[St.turns[0]?.ms||0,M.lanes[0].p],...M.drive.map(([at,p])=>[at,St.people.includes(p)?p:M.lanes[0].p])];
 /* what waits for the host: the guests' words, as the live session's suggestions; a halt or a process left over, as its
    request, the only black */
 const W=own?(M.Hh?.waiting||[]).slice().sort((a,b)=>a.at-b.at):[];
 St.notes=own?W.map(w=>({id:w.code,by:w.person,text:w.text,code:w.code,st:'open',w})):[];/* a guest's own words stand under the box, with what became of them (guestNotes) */
 const bb=own?blackBox(M):null;St.req=bb?{x9:bb,id:'x9'+(M.lo?'lo':'ht')+sid,kind:'x9',at:M.ht?.at||UP||Date.now(),turn:null}:null;
 St.pend=[];
 const runs=p=>{const l=M.lanes.find(x=>x.p===p);if(!l||l.may||l.to||(l.follow&&F?.ended))return false;if(own)return p===me()?!M.agentEnd:l.follow?true:!!M.Hh;return p===M.host?!M.s?.end&&!M.lost:!!(M.j?.joined||F?.on)};
 St.x9={kind:M.kind,
  runs,skip:p=>(l=>!!l?.may&&!l.past)(M.lanes.find(x=>x.p===p)),
  /* ended by a decision (a process left over, ended from the page): the strand runs on to now like the others and stands cut there (D.cut) */
  cut:p=>own&&p===me()&&said(sid)?.kind==='ended-left',
  end:p=>{const r=own?hostEnd(M,p):guestEnd(M,p);if(r&&innerWidth<560)r.phrase=short(r.phrase);return r},
  where:()=>null,
  /* each guest's words at the minute they were written, the bell of the sender's strand (DECISIONS 35): waiting, sent or copied in
     their colour; dropped, refused or run out, grey */
  bells:()=>bells(M),
  /* a phone's width: the room the longest strand end needs on one line (its name, 6 px, its words, the dots before) */
  endW:()=>{const R=RULER||(RULER=document.createElement('canvas').getContext('2d'));let m=0;for(const l of M.lanes){const r=St.x9.end(l.p);if(!r||!r.phrase&&!r.act)continue;R.font='600 17px Host';const a=R.measureText(l.p===me()?'You':l.p).width;/* with a pill, a phone shows the name and the pill, not the words */if(r.act){R.font='600 15px Host';m=Math.max(m,a+10+R.measureText(r.act.textContent||'').width+36)}else{R.font='400 15px Host';m=Math.max(m,a+6+R.measureText(r.phrase).width)}}return m?m+56:0},
  leave:()=>M.j?.joined?['Leave',async()=>{try{const r=await A.guestLeave();UI.sent.set('leftAt:'+sid,Date.now());C.say(r.said||'You left.')}catch(e){C.say(e.message)}HKEY='';C.redraw()}]
   :own&&M.Hh?['Stop hosting',()=>ask(M.sid,A.hostEnd(M.sid),r=>{note(M.sid,'stopped');MEM.gone.set(M.sid,Date.now());C.say(r.said||'')})]:null,
  note:n=>own&&n.w?waitNote(M,n.w,W.indexOf(n.w)===0,W.length>1?`${W.indexOf(n.w)+1} of ${W.length}`:null):noteEl({by:n.by,at:n.at||Date.now(),text:n.text},[h('small',{},`Waiting for ${M.host||'the host'}`)]),
  side:(N,X)=>side(M,St,N,X),
  marks:k=>marks(M,St,k)}}

/* the column: as the live session's, the small line, the sentence, its grey words and the actions at the right */
function side(M,St,N,X){const own=M.kind==='host',b=own?hostSide(M):guestSide(M,St);N.classList.toggle('code',!!b.code);
 if(b.box){/* a guest in it: the box the live session gives a guest */const x=b.box;N.classList.remove('msgs');N.style.setProperty('--mine',col(me()));
  const was=document.activeElement?.id==='sx-ta'?[document.activeElement.selectionStart,document.activeElement.selectionEnd]:null;
  N.replaceChildren(h('label',{for:'sx-ta'},x.label),x.ta,h('div',{cls:'act'},h('span',{cls:'key',title:x.key+' sends'},x.key),x.send),b.err?h('p',{cls:'sub bad',role:'alert'},b.err):null);
  if(was)requestAnimationFrame(()=>{const t=C.$('#sx-ta');if(t){t.focus({preventScroll:true});try{t.setSelectionRange(...was)}catch(e){}}});
  X.push(...guestNotes(M));return}
 const all=(b.sub||[]).filter(Boolean),top=b.code||(all.length===1&&String(all[0]).length<=96)?all:[],subs=top.map(t=>h('p',{cls:'sub'},t));
 /* the rest stands under the names, where the live session's notes stand, so the words never push the strands down */
 for(const t of all)if(!top.includes(t))X.push(h('p',{cls:'sub x9s'},t));
 /* a code for Huddle's window: the letters big, as the live session shows its own, read out where it is said */
 N.replaceChildren(h('label',{},b.small||''),...(b.code?[h('div',{role:'status'},h('p',{cls:'big'},h('strong',{'aria-label':'Code '+String(b.code).split('').join(' ')},b.code)),subs)]:[h('p',{cls:'big'},b.big),subs]),/* a sentence with its choice in it is a line of the words, never pushed to the right */...(b.acts||[]).filter(x=>x.tagName==='P'),(b.acts=(b.acts||[]).filter(x=>x.tagName!=='P')).length?h('div',{cls:'act'},/* a link and a button stand at the two ends, as Ctrl Enter and Send do; one alone stands at the right */b.acts.length>1&&b.acts.some(x=>x.classList?.contains('lnk'))?null:h('span',{}),...b.acts.filter(x=>x.classList?.contains('lnk')),...b.acts.filter(x=>!x.classList?.contains('lnk'))):null);
 if(own&&M.Hh){const W=M.Hh.waiting||[];/* eight is as many as wait at once */if(W.length>=8)X.push(h('p',{cls:'notice9'},`Eight is as many as wait at once: what anyone sends now is refused, and they are told. Each drops by itself ${TTL} minutes after it came.`))}
 /* what this person wrote and did not send stays in sight, as the live session keeps it */{const dr=C.draft?.(M.sid);if(dr&&dr.trim()&&(own||!UI.box))X.push(h('div',{cls:'kept'},h('small',{},'What you wrote is kept'),dr))}
 if(!own)X.push(...guestNotes(M))}

function bells(M){const out=[];
 if(M.kind==='host'){for(const m of M.marks)out.push({p:m.p,ms:m.at,grey:m.fate!=='wait'&&m.fate!=='copied'})}
 else for(const x of M.mine){const rc=ROWS.filter(r=>r.kind==='receipt'&&r.code===x.code).at(-1);out.push({p:me(),ms:x.at,grey:!!rc&&rc.state!=='queued'&&rc.state!=='sent'&&rc.state!=='released'})}
 return out.filter(b=>M.lanes.some(l=>l.p===b.p&&!l.may))}
const ss=u=>u<=0?0:u>=1?1:u*u*u*(u*(6*u-15)+10);
/* on the braid: who may come in and is not here now stands as an open ring (expected) at the end of their lane, the
   ring of draw.js. A restart is said in the column and the black box, not drawn across the turns. */
function marks(M,St,k){const{Q,C:cols,lab,mid,endOf,yy,ww,tx}=k;
 /* ended by a decision (the host ended it; hosting stopped, which put its guests out): a cut at the strand's end (D.cut) */
 for(const l of M.lanes.filter(l=>St.x9.cut(l.p)||l.cut)){const e=endOf?.[l.p];if(!e||e[1]<=e[0])continue;const r=ww(l.p,e[1])/2;Q.append(D.cut(e[1]+r+2,yy(l.p,e[1]),{half:r+5}))}
 /* who may come in: their own lane, a grey hair from when they were let watch to an open ring at now (known and quiet, expected) */
 for(const l of M.lanes.filter(l=>l.may)){const e=C.$(`#ends [data-p="${CSS.escape(l.p)}"]`),y=e?parseFloat(e.style.top):NaN;if(!isFinite(y))continue;
  const g=(ACC?.grants||[]).filter(g=>g.live&&g.right==='watch-full'&&g.grantee===l.p).map(g=>g.issued_at).filter(Boolean),x0=l.past&&endOf?.[l.p]?endOf[l.p][1]+8:Math.max(cols[0][0],g.length?tx(Math.min(...g)):cols.at(-1)[0]),rx=lab-4,R=D.M().ring;
  if(rx-R-x0>12)Q.append(D.hair(x0,rx-R,y,l.p,{life:true}));Q.append(D.ring(rx,y,l.p))}
 /* who left of their own accord (or a host Huddle no longer reaches): a ring just past the round end of their strand */
 for(const l of M.lanes.filter((l,i)=>!l.may&&!l.cut&&(i||M.lost)&&!St.x9.runs(l.p))){const e=endOf?.[l.p];if(!e||e[1]<=e[0])continue;const x=e[1]+ww(l.p,e[1])/2+6;Q.append(...D.away(x,yy(l.p,x),l.p,{}))}
 /* words that did not reach the agent: the same bell, grey, over the sender's level strand */
 for(const b of bells(M).filter(b=>b.grey)){const c=k.bell(b);if(!c)continue;let d='';for(let x=c[0]-c[1];x<=c[0]+c[1]+.01;x+=2){const y0=yy(b.p,x),y=y0+(mid-y0)*.52*(c[2]??1)*ss(1-Math.abs(x-c[0])/c[1]);d+=`${d?'L':'M'}${x.toFixed(1)} ${y.toFixed(2)}`}
  Q.append(D.hair(0,0,0,b.p,{d,life:true,w:ww(b.p,c[0])}))}}

/* the zoom row presses Session while this screen is shown */
/* a minute passes: the times on the page are drawn again, once a minute, not while idle or typing */
setInterval(()=>{if(place()&&!document.hidden&&!UI.busy&&!document.activeElement?.matches?.('textarea,input'))C.redraw()},60000);

/* ================================================================ the project day: first sight */
/* the session's line on the day says it in words, with one link for what can be done there */
/* what is said of a session beside its row, and (`acts`) what one can do with it there, as the kit draws actions */
S.dayWords=s=>{if(!H&&!ACC||s.agent==='shell'/* no conversation to host or follow */)return null;const sid=s.id,Hh=hostedOf(sid),Hs=hostableOf(sid),out=[],A9=out.acts=[],K=HUD.kit,open=()=>K.act('see','Open it',()=>HUD.nav.session(sid),{key:'dw9:open:'+sid});
 if(s.mine&&Hh){const d=Hh.driver;out.push(`, hosted since ${hm(Hh.since)}. `,d?`${d.person} drives until ${hm(d.until)}.`:Hh.guests?.length?`${C.list(Hh.guests.map(g=>g.person))} ${Hh.guests.length===1?'is':'are'} in it. `:'');A9.push(open())}
 else if(s.mine&&Hs?.ok&&!s.live&&!s.end)A9.push(K.act('invite','Host it',()=>HUD.nav.session(sid),{key:'dw9:host:'+sid,label:'Host it: only you see it in full now'}));
 else if(s.mine&&!s.end/* what ended sends nothing more */){const fb=followedBy(s);if(fb.length){out.push(`. ${fb[0].p} follows it in full since ${hm(Math.max(fb[0].since,s.start||0))/* not before it began */}. `);A9.push(K.act('back','Take back',()=>A.revoke(fb[0].grant.id).then(r=>{C.say(r.said||'Taken back.');ACCAT=0}).catch(e=>C.say(e.message)),{key:'dw9:back:'+sid,label:`Take back ${fb[0].p}\u2019s right`}))}}
 else if(!s.live&&!s.end){const j=joinedOf(sid),g=gotWatch(s.person,s)[0];if(j?.joined){out.push('. You are in it. ');A9.push(open())}else if(g){out.push(`. You may watch it in full until ${hm(g.expires_at)}. `);A9.push(K.act('see','Follow it',()=>{follow(s.person,sid);HUD.nav.session(sid)},{key:'dw9:follow:'+sid}))}}
 if(haltOf(sid))out.push(' It stops at each tool call.');
 /* where a question its agent asked a teammate stands, and the answer: said here too, for who is not in the session */
 for(const t of s.mine&&HUD.askp?.lines?.(sid)||[])out.push(' ',h('span',{cls:'askp9l'},t));
 return out.length||A9.length?out:null};
/* what waits for this person on the day, at the end of the strand, as the day draws the rest */
S.dayWait=(w,s)=>{const sid=w.session,ag=C.agentName(s?.agent),b9=(t,on,o)=>h('button',{cls:'k s'+(o||''),on},t),open=()=>HUD.nav.session(sid);
 if(w.kind==='hosted'){const Hh=hostedOf(sid),x=Hh?.waiting?.find(z=>z.code===w.id);const M={sid,ag,s,Hh};return[h('b',{},`${w.from} ${x?.role==='prompt'?'drives, and wrote':'suggests'}`),h('q',{},op9(w.text)),h('span',{cls:'two'},b9(`Copy for ${ag}`,()=>x?copyIt(M,x).then(()=>HUD.nav.session(sid)):open()),b9('Drop',()=>x?dropIt(M,x):open(),' o')),x?h('span',{},`It drops by itself at ${hm(x.expires_at)}.`):null]}
 if(w.kind==='halt'){const why=haltOf(sid)?.why||'';/* why it stops, in the words of what happened: not everyone took the wheel back */return[h('b',{},`${ag} stops at each tool call`),h('span',{},!why||/ took back the driver right$/.test(why)?'You took the wheel back.':(t=>t[0].toUpperCase()+t.slice(1)+'.')(why.split(me()+'\u2019s ').join('your ').split(me()+"'s ").join('your '))),b9('Let it use its tools again',open)]}
 if(w.kind==='leftover')return[h('b',{},`${ag} still runs ${s?.label||''}, on its own`),h('span',{},'since Huddle started again.'),h('span',{cls:'two'},b9('End it',()=>endLeft(sid).then(()=>C.refetch(200))),b9('Open it',open,' o'))];
 return null};

/* Huddle's window answered: what was asked is now true (or not); the screen says so */
S.confirmed=(where,s)=>{if(!String(where).startsWith('sx:'))return;const sid=where.slice(3),ok=s.state==='confirmed';HKEY='';ACCAT=0;
 const w=UI.lastWhat?.sid===sid?UI.lastWhat.what:null;
 if(ok&&w==='pass')UI.pick=null;else if(ok&&w==='resume')note(sid,'resumed');
 C.redraw()};
/* starts once the page knows this computer's team */
document.fonts.ready.then(()=>setTimeout(()=>{if(HUD.state?.team)hloop();else{const t=setInterval(()=>{if(HUD.state?.team){clearInterval(t);hloop()}},3000)}},800));
}
