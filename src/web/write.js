'use strict';
/* Writing to one session or many (with files, as an answer, shown on a screen), all held messages at once, and a
   message that waits for this person. One drawing for all of it: HOW FAR IT GOES (the design: docs/page.md, "Writing
   to many, and all held at once").

   Each session that would get the message is a row. Its name sits above its own strand (their colour, at the right,
   flat where it meets now). Your line (your colour) leaves your strand, which comes down from the line under what you
   write, and runs toward theirs. How far it runs is the answer:
     all the way, a dot on the joint ..... it gets it now
     all the way, an open ring ........... it is there, read at the agent's next check or pause
     to a bar in the holder's colour ...... its person holds it (black only when the holder is you)
     to an open ring, their strand a hair . the session is not running; it waits there
     not half way, an open ring ........... their computer is away: it waits on yours
     cut at the start ..................... not sent, and why
   Words appear only for what does not go now; what most rows share is said once, above them.
   Held for you is the same row turned round: their line comes in from the left in their colour, stops at a black bar,
   and your session's strand waits after it.

   Everything comes from Huddle (src/daemon/web/write.rs): writeTo, writeCheck, writeSend, writeSent, heldList, held,
   refused, seen. The page never shows or builds an address: it sends the choices and session keys Huddle gave. */
{
const C=HUD.core,D=HUD.draw,API=HUD.api,{h,sv}=C;
const W={};HUD.screens.write=W;
const WORDS=['no','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen','twenty'];
const words=n=>WORDS[n]||String(n),cap=t=>String(t).replace(/^./,c=>c.toUpperCase());
const me=()=>C.me(),Who=p=>p===me()?'You':p,whose=p=>p===me()?'your':p+'\u2019s',Whose=p=>p===me()?'Your':whose(p);/* names keep their own case, as the design writes them */
const col=p=>D.col(p);
const AG=a=>a==='person'?'Huddle page':C.agentName(a);
const kb=n=>n<1024?`${n} bytes`:`${Math.ceil(n/1024)} KB`;
const MIN=60000;
/* the people taken out of the team (or who left): a message they wrote that is still held cannot be given or answered */
const OUT=new Set();let outAt=0,outT=0;
/* (read again at most every 15 s while a held message is drawn: a person taken out meanwhile is said so without a reload) */
const outOf=n=>{clearTimeout(outT);outT=setTimeout(()=>C.redraw(),15500);if(Date.now()-outAt>15000){outAt=Date.now();API.people().then(r=>{const o=(r.people||[]).filter(p=>p.removed).map(p=>p.name).sort().join('\n');if(o!==[...OUT].sort().join('\n')){OUT.clear();for(const x of o.split('\n'))if(x)OUT.add(x);C.redraw()}},()=>{})}return OUT.has(n)};
HUD.outOfTeam=outOf;

/* ---------- state: one draft, kept across redraws and closes ---------- */
const ui={open:null,mode:'write',how:'project',proj:null,chosen:new Set(),touched:false,text:'',files:[],fileErr:null,fyi:false,notify:false,
 phase:'draft',check:null,checkKey:'',checking:false,why:null,notifyOk:null,sentAt:0,sent:null,result:{},err:null,outside:false,reply:null,motion:null,showAll:false,
 to:null,toAt:0,toLoading:null};
const held={list:null,at:0,loading:null,chosen:null,phase:'held',done:null,doneAt:0,err:null,motion:null,refused:null,refusedAt:0,program:new Set()};

/* ---------- what Huddle says ---------- */
/* read ahead, once the day stands: who can get a message, and what would happen at each session of the project, so that
   Write opens whole (docs/look.md, 5) instead of in three steps */
const CK=new Map,AHEAD=new Map;let aheadT=0;
function ahead(proj){if(ui.open||Date.now()-(AHEAD.get(proj)||0)<45000)return;clearTimeout(aheadT);aheadT=setTimeout(async()=>{if(ui.open||document.hidden)return;AHEAD.set(proj,Date.now());
 try{const to=await API.writeTo();if(ui.open)return;ui.to=to;ui.toAt=Date.now();const L=offered(proj,'project').filter(s=>s.inP);if(L.length)await ask9(keyOf(L,'write',false,false,[]),L.map(s=>({kind:'session',session:s.session})),{fyi:false,notify:false,files:[],reply:null});
  /* and each person's own page */access9('');for(const p of(projOf(proj)?.people||[]).filter(p=>p!==me()).slice(0,6))await ask9(keyOf([{session:p+'/terminal'}],'write',false,false,[]),[{kind:'page',person:p}],{fyi:false,notify:false,files:[],reply:null})}catch(e){}},500)}
const keyOf=(L,...x)=>JSON.stringify([L.map(s=>s.session),...x]);
async function ask9(key,to,o){const r=await API.writeCheck(to,o);CK.set(key,{r,at:Date.now()});if(CK.size>20)CK.delete(CK.keys().next().value);return r}
async function loadTo(force){if(ui.toLoading)return ui.toLoading;if(!force&&ui.to&&Date.now()-ui.toAt<8000)return ui.to;
 ui.toLoading=(async()=>{try{const had=ui.proj&&projOf(ui.proj);ui.to=await API.writeTo();ui.toAt=Date.now();if(had&&!projOf(ui.proj)&&ui.mode==='write'&&ui.phase==='draft')lose();ui.err=ui.err&&/did not answer/.test(ui.err)?null:ui.err}catch(e){if(!ui.to)ui.err='Huddle on this computer did not answer. Nothing was sent; what you wrote is still here.'}ui.toLoading=null;settle();C.redraw()})();return ui.toLoading}
/* taken out of the project while writing: its sessions are out of reach; what is still reachable stays chosen */
function lose(){ui.lost=ui.proj;ui.proj=null;if(ui.how==='project'){ui.how='choose';ui.touched=true}const ok=new Set((ui.to?.sessions||[]).filter(offerable).map(s=>s.session));ui.chosen=new Set([...ui.chosen].filter(k=>ok.has(k)));ui.check=null;ui.checkKey='';C.say(`You are no longer in ${ui.lost}.`)}
const projOf=name=>(ui.to?.projects||[]).find(p=>p.project===name);
const inProj=(s,name)=>{const p=projOf(name||ui.proj);return!!p&&!!s.repo&&p.repos.some(r=>r===s.repo||String(s.repo).endsWith('/'+String(r).split('/').pop())&&String(r).includes(String(s.repo)))};
/* the sessions offered: running ones, and those that wait on a computer that is away (they get it when it is back) */
const away=s=>{const c=(ui.to?.people||[]).flatMap(p=>p.computers||[]).find(m=>m.machine===s.machine&&m.person===s.person);return c?!c.online:false};
const offerable=s=>s.status!=='offline'||away(s)||s.session===ui.one;
function offered(proj=ui.proj,how=ui.how){if(ui.mode==='answer'&&how===ui.how)return[answerRec()];if(how==='pages')return pageRecs();
 const L=(ui.to?.sessions||[]).filter(offerable).map(s=>({...s,inP:proj?inProj(s,proj):true}));
 /* in the project first, yours first, then each teammate's in the order of the people line */
 const rank=s=>(s.inP?0:1000)+(s.person===me()?0:100);return L.sort((a,b)=>rank(a)-rank(b)||(a.person<b.person?-1:a.person>b.person?1:0)||(a.name<b.name?-1:1))}
const pageRecs=()=>(ui.pages||[]).map(p=>{const comp=(ui.to?.people||[]).find(x=>x.person===p)?.computers||[],on=comp.find(c=>c.online),last=[...comp].sort((a,b)=>(b.last_seen||0)-(a.last_seen||0))[0];return{session:`${p}/terminal`,person:p,name:null,agent:'person',machine:(on||last)?.machine||'',inP:true,status:on?'live':'offline',since:on?null:last?.last_seen||null,page:1}});
function answerRec(){const r=ui.reply;return{session:'reply:'+r.id,person:r.person,name:r.agent?r.session:null,agent:r.agent||'person',machine:r.machine,inP:true,status:'live'}}
/* which sessions a choice picks */
function pickFor(how){const L=offered();
 if(how==='project')return L.filter(s=>s.inP);
 if(how==='all')return L;
 if(how.startsWith('person:')){const p=how.slice(7);return L.filter(s=>s.person===p&&s.status!=='offline')}
 if(how.startsWith('one:'))return L.filter(s=>s.session===how.slice(4));
 return L.filter(s=>ui.chosen.has(s.session))}
function choose(how){if(how.startsWith('page:')){toPage([how.slice(5)]);return}ui.how=how;if(how!=='choose')ui.chosen=new Set(pickFor(how).map(s=>s.session));ui.touched=true;ui.check=null;ui.checkKey='';ui.motion='draw';settle()}
function picks(){const ppl=[...new Set([me(),...(ui.to?.people||[]).filter(p=>!p.me).map(p=>p.person)])].filter(Boolean);
 const projectPeople=ui.proj?projOf(ui.proj)?.people:null;const shown=projectPeople?ppl.filter(p=>p===me()||projectPeople.includes(p)):ppl;
 /* the person first: each one's own Huddle page, which reaches them whatever runs; then their agents */
 return[...shown.filter(p=>p!==me()).map(p=>['page:'+p,`${p}’s Huddle page`]),...(ui.proj&&projOf(ui.proj)?[['project',`everyone in ${ui.proj}`]]:[]),...shown.map(p=>['person:'+p,p===me()?'everything you run':`everything ${p} runs`]),['all','every session you can reach'],['choose','sessions you choose']]}
const howWords=()=>{const k=ui.how;if(k==='pages')return`${C.list(ui.pages)}\u2019s Huddle page${ui.pages.length>1?'s':''}`;if(k==='project')return`everyone in ${ui.proj}`;if(k==='all')return'every session you can reach';if(k.startsWith('person:'))return k.slice(7)===me()?'everything you run':`everything ${k.slice(7)} runs`;
 const L=offered().filter(s=>ui.chosen.has(s.session));return L.length===1?`${whose(L[0].person)} ${L[0].name}`:'the sessions you chose'};

/* ask Huddle what would happen at each, whenever who, how or the files change; never a reason to wait to send */
let checkT=0;
function settle(){if(!ui.open||ui.phase!=='draft'||!ui.to&&ui.mode!=='answer')return;const L=chosenList();
 const files=ui.files.map(f=>({name:f.name,bytes:f.size}));
 const key=keyOf(L,ui.mode,ui.fyi,ui.notify,files);if(key===ui.checkKey)return;ui.checkKey=key;
 const nobodyAsk=ui.mode!=='answer'&&!L.length&&ui.how.startsWith('person:')?[{kind:'person',person:ui.how.slice(7)}]:null;
 const take=r=>{const m={};for(const x of r.recipients||[])m[ui.mode==='answer'?'reply:'+ui.reply.id:x.session]=x;ui.check=m;ui.why=nobodyAsk?(r.choices||[]).map(c=>c.why).filter(Boolean).join(' ').replace(/'/g,'\u2019'):null;
   ui.notifyOk=r.notify?.ok??null;ui.fileErr=fileWords(r.files)||ui.fileErr;if(ui.mode==='answer'&&r.recipients?.[0])ui.replyRec=r.recipients[0]};
 /* what Huddle said of the same a moment ago stands until it answers again */
 const was=CK.get(key);if(was&&!nobodyAsk&&Date.now()-was.at<60000)take(was.r);
 clearTimeout(checkT);checkT=setTimeout(async()=>{if(key!==ui.checkKey)return;
  const to=ui.mode==='answer'?[]:L.map(s=>s.page?{kind:'page',person:s.person}:{kind:'session',session:s.session});
  if(!to.length&&!nobodyAsk&&ui.mode!=='answer'){ui.check={};ui.why=null;C.redraw();return}
  try{const r=await ask9(key,nobodyAsk||to,{notify:ui.notify&&L.length===1,fyi:ui.fyi,files,reply:ui.mode==='answer'?ui.reply.id:null});if(key!==ui.checkKey)return;take(r)}
  catch(e){if(key===ui.checkKey)ui.check={}}
  C.redraw()},ui.check?140:0)}
const chosenList=()=>ui.mode==='answer'?[answerRec()]:ui.how==='pages'?pageRecs():offered().filter(s=>ui.chosen.has(s.session));
function fileWords(f){if(!f||f.ok)return null;const bad=(f.each||[]).find(x=>!x.ok);
 if(bad)return/large|KB|at most/i.test(bad.why||'')?`${bad.name} is ${kb(bad.bytes)}; a file can be at most ${kb((ui.to?.limits?.file_bytes)||262144)}. Take it off, or send a part of it.`:bad.why;return f.why}

/* ---------- what will happen at one session, and what did ---------- */
/* Each outcome: where the line stops, the mark, the words under the row (`say`), and the same words for several rows
   at once (`pl`), which the sentence over the rows says instead when every row would say them. */
const machineOf=s=>s.machine||'that computer';
/* a person's computers, as many as they have: one computer is "their computer", never "one of theirs" */
const awayOf=(p,since)=>{const c=compsOf(p),one=c.length===1;return{away:one?`${whose(p)} computer, ${c[0]}, is away${since?' since '+D.when(since):''}.`:`${whose(p)} computers are away${since?' since '+D.when(since):''}.`,back:one?'when it is back':'when one of them is back',theirs:one?'their computer is back':'one of their computers is back'}};
/* a person's computers by name ("mbp and air"), as this computer knows them */
const compsOf=p=>((ui.to?.people||[]).find(x=>x.person===p)?.computers||[]).map(c=>c.machine).filter(Boolean);
/* what a message to a person's own page says before it goes: where it goes, and when it shows */
const pageBefore=p=>{const c=compsOf(p);return`It goes to ${whose(p)} ${c.length>1?'computers':'computer'}${c.length?', '+C.list(c)+',':''} and shows on ${whose(p)} Huddle page: at once if it is open, or when ${p} opens Huddle.`};
/* the stages of a message to a person, only what is known: on their computer, told on their screen, shown on their
   open page, seen, answered */
function pageStage(st,t,p,mach){switch(st){
  case'replied':return{stop:'through',end:'ans',kind:'given',say:`${p} answered at ${t}.`};
  case'seen':return{stop:'through',end:'dot',kind:'given',say:`${p} saw it at ${t}.`};
  case'shown':return{stop:'through',end:'ring',kind:'given',say:`Shown on ${whose(p)} Huddle page at ${t}. Not seen yet.`};
  /* Huddle on their computer put it on their screen (a notification): told, not yet seen on a page */
  case'told':return{stop:'through',end:'ring',kind:'given',say:`${p} was told on their screen at ${t}${mach?` (${mach})`:''}. Not seen yet.`};
  case'accepted':case'handed_to_agent':return{stop:'through',end:'ring',kind:'given',say:`On ${whose(p)} computer since ${t}${mach?` (${mach})`:''}. Not shown on ${whose(p)} Huddle page yet.`/* (whether their page is open, this computer does not know: its words come in when the page shows them) */};
  default:return null}}
function before(s){const w=ui.check?.[s.session];
 if(!w)return{stop:'ask'};
 /* when it is read there, in the words huddle who and list_team say too (reach.rs) */
 const o=before0(s,w);if(w.words&&s.agent!=='person'&&w.will!=='refused'&&w.will!=='offline')o.say=w.words;return o}
function before0(s,w){
 /* a person's own page: where it goes and when it shows, whether their page is open or not (this computer cannot tell) */
 if(s.agent==='person'&&w.will!=='offline'&&w.will!=='refused')return{stop:'through',end:'ring',kind:'now',say:pageBefore(s.person)};
 const ag=AG(s.agent);
 switch(w.will){
  case'now':return ui.fyi?{stop:'through',end:'ring',kind:'pause'}:{stop:'through',end:'dot',kind:'now'};
  case'pause':return{stop:'through',end:'ring',kind:'pause'};
  /* a live session that Huddle runs takes no message between turns: its next turn, which its host or driver starts, shows it */
  case'turn':return{stop:'through',end:'ring',kind:'pause',say:`A live session: ${ag} takes it in a turn of its own as soon as it is free, or in the next turn while someone else drives.`};
  case'inbox':return{stop:'through',end:'ring',kind:'inbox',say:`In its inbox. ${Whose(s.person)} ${ag} reads it when it next checks.`,pl:`Each waits in its inbox until ${ag} next checks.`};
  case'held':return{stop:'held',kind:'held',holder:s.person,say:`Held until ${s.person} passes it on.`};
  case'waits':return{stop:'wait',kind:'waits',hair:1,say:s.mine?'Not running now. Huddle keeps it here for a day.':`Not running now. It waits on ${machineOf(s)} for the next run.`,pl:s.mine?'Not running now. Huddle keeps it here for a day.':`Not running now. Each waits on ${machineOf(s)} for its next run.`};
  case'offline':{/* a person: whichever of their computers is back first takes it */if(s.agent==='person'){const A=awayOf(s.person,s.since);return{stop:'away',kind:'offline',hair:1,say:`${A.away} It waits on yours and goes ${A.back}.`,pl:`${A.away} Each waits on yours.`}}
   const aw=s.since?`${machineOf(s)} is away since ${D.when(s.since)}.`:`${machineOf(s)} is away.`;return{stop:'away',kind:'offline',hair:1,say:`${aw} It goes when it is back.`,pl:`${aw} Each goes when it is back.`}}
  case'refused':return{stop:'cut',kind:'refused',say:'Not sent: '+(w.why||'Huddle refused it.'),strong:1};
  case'unknown':return{stop:'through',end:'ring',kind:'pause'};
  default:return s.agent==='person'?{stop:'through',end:'ring',kind:'now',say:pageBefore(s.person)}:{stop:'through',end:'dot',kind:'now'}}}
/* after: what Huddle said at once, then each stage a teammate's computer tells it later. The newest stage wins: a
   message held at first and then passed on is no longer held. */
function after(s){const r=ui.result[s.session];if(!r)return before(s);const at=r.stage_at||r.at,t=C.hm(at),late=Math.floor(at/MIN)!==Math.floor(ui.sentAt/MIN),w=ui.check?.[s.session]?.will,page=s.agent==='person';
 const ans=r.id?answerOf(r.id):null;
 if(ans)return{stop:'through',end:'ans',kind:'given',say:`Answered at ${C.hm(ans.at)}:`,q:ans.body,read:ans};
 if(r.state==='refused')return{stop:'cut',kind:'refused',say:'Not sent: '+(r.note||'Huddle refused it.'),strong:1};
 const st=r.stage||r.state,moved=(r.stage_at||0)>(r.at||0)+1500;
 if(page){const x=pageStage(st,t,s.person,r.machine||String(r.to||'').split('@')[1]||s.machine);if(x)return x;
  /* not yet on any computer of theirs: it waits on this one, said so, never "its inbox" */
  if(st==='queued'||st==='offline'||w==='offline')return{stop:'away',kind:'offline',hair:1,say:`Waits on your computer since ${C.hm(r.at)}. It goes to ${s.person} when ${awayOf(s.person).theirs}.`,pl:`Each waits on your computer since ${C.hm(r.at)}.`}}
 switch(st){
  case'handed_to_agent':case'replied':return r.state==='held'||w==='held'?{stop:'through',end:'dot',kind:'given',say:`${s.person} gave it to ${C.agentName(s.agent)||'their agent'} at ${t}.`,pl:`${s.person} gave them to ${C.agentName(s.agent)||'their agent'} at ${t}.`}:{stop:'through',end:'dot',kind:'given',say:late?`Given at ${t}.`:null};
  case'held':return{stop:'held',kind:'held',holder:s.person,say:`Shown to ${s.person} at ${t}. It reaches ${C.agentName(s.agent)||'their agent'} only if ${s.person} gives it.`};
  case'seen':return{stop:'through',end:'dot',kind:'given',say:`${s.person} saw it at ${t}.`,pl:`Seen at ${t}.`};
  case'rejected':return{stop:'cut',kind:'refused',say:moved?`${s.person} said not now at ${t}.`:`${s.person} refused it at ${t}.`,strong:1};
  case'expired':return{stop:'cut',kind:'refused',say:'Not given: it waited a day.',strong:1};
  case'accepted':
   /* their computer has it: on a person's own page it waits for them there (a ring, as what is read later); seen, a
      dot; answered, the answer's mark */
   if(page)return{stop:'through',end:'ring',kind:'given',say:late?`On ${whose(s.person)} Huddle page since ${t}.`:null,pl:late?`On their Huddle pages since ${t}.`:null};
   if(r.state==='held'||w==='held')return{stop:'through',end:ui.fyi?'ring':'dot',kind:'given',say:`${s.person} passed it on at ${t}.`,pl:`${s.person} passed them on at ${t}.`};
   if(w==='offline'&&moved)return{stop:'through',end:ui.fyi?'ring':'dot',kind:'given',say:`${machineOf(s)} was back at ${t}.`};
   if(w==='inbox')return{stop:'through',end:'ring',kind:'inbox',say:`In its inbox since ${C.hm(r.at)}.`,pl:`Each is in its inbox since ${C.hm(r.at)}.`};
   if(w==='turn')return{stop:'through',end:'ring',kind:'pause',say:`On ${whose(s.person)} computer since ${t}. ${AG(s.agent)} takes it as soon as it is free.`};
   if(w==='pause'&&!moved)return{stop:'through',end:'ring',kind:'pause',say:'Waits for its next pause.',pl:'Each waits for its next pause.'};
   return{stop:'through',end:ui.fyi?'ring':'dot',kind:ui.fyi?'pause':'given',say:ui.fyi?'Waits for its next pause.':null,pl:ui.fyi?'Each waits for its next pause.':null};
  default:
   if(w==='offline'&&s.agent==='person')return{stop:'away',kind:'offline',hair:1,say:(A=>`Waits on yours: ${A.away.replace(/^./,x=>x.toLowerCase())} It goes ${A.back}.`)(awayOf(s.person,s.since))};
   if(w==='offline')return{stop:'away',kind:'offline',hair:1,say:s.since?`Waits for ${machineOf(s)}, away since ${D.when(s.since)}.`:`Waits for ${machineOf(s)}, which is away.`};
   if(w==='waits')return{stop:'wait',kind:'waits',hair:1,say:'Waits for its next run.',pl:'Each waits for its next run.'};
   if(w==='turn')return{stop:'through',end:'ring',kind:'pause',say:`Waits for its next turn of the live session, since ${C.hm(r.at)}.`};
   /* reached by hooks alone (or asked not to wake it): it reads it at its next pause, as the check said before */
   if(w==='pause'||ui.fyi)return{stop:'through',end:'ring',kind:'pause',say:'Waits for its next pause.',pl:'Each waits for its next pause.'};
   if(w==='inbox'||st==='queued')return{stop:'through',end:'ring',kind:'inbox',say:`In its inbox since ${C.hm(r.at)}.`,pl:`Each is in its inbox since ${C.hm(r.at)}.`};
   return{stop:'through',end:'dot',kind:'given',say:null,pl:null}}}
/* an answer to what was sent: a message to this person that answers it */
const answerOf=id=>(C.view()?.messages||[]).find(m=>m.dir==='received'&&m.reply_to===id)||(C.view()?.shown||[]).find(m=>m.reply_to===id&&m.text)&&(x=>({at:x.at,body:x.text,id:x.id}))((C.view()?.shown||[]).find(m=>m.reply_to===id))||null;
/* the words every row would say, said once over them */
const sharedSay=outs=>outs.length>1&&outs[0].say&&!outs[0].q&&outs.every(x=>x.say===outs[0].say)?(outs[0].pl||outs[0].say):null;

/* the one sentence over the rows: who, and what most of them share */
function summary(L,outs){const n=L.length,ppl=[...new Set(L.map(s=>s.person))],people=ppl.length;
 if(!n)return null;
 const sent=ui.phase==='sent',k=outs.filter(x=>sent?/^(given|inbox|pause)$/.test(x.kind):x.kind===(ui.fyi?'pause':'now')).length;/* sent: in its inbox counts as had */
 if(n===1&&ui.mode==='answer'){const s=L[0],x=outs[0];if(s.agent==='person')return x.say?null:sent?`It shows on ${whose(s.person)} Huddle page since ${C.hm(ui.sentAt)}.`:`It will show on ${whose(s.person)} Huddle page${s.status==='offline'?' when they are back':' once sent'}.`;
  /* the row says what is not plain (not running, away, held): the sentence is said once, not twice */
  if(x.say||x.stop==='ask')return null;return`${Whose(s.person)} ${AG(s.agent)} ${sent?'has it since '+C.hm(ui.sentAt):'gets it at its next pause'}.`}
 if(outs.some(x=>x.stop==='ask'))return`${cap(words(n))} session${n>1?'s':''}. Asking each computer what would happen\u2026`;
 const pages=L.every(s=>s.agent==='person');
 const head=n===1?(pages?`${Whose(L[0].person)} Huddle page`:`${Whose(L[0].person)} ${L[0].name}`):pages?`${cap(C.list(ppl.map(whose)))} Huddle pages`:people===1?`${Whose(ppl[0])} ${words(n)} sessions`:`${cap(words(n))} sessions of ${words(people)} people`;
 if(n===1){const x=outs[0];if(x.say)return null;/* the words under the one row say it */
  return pages?(sent?`It shows on ${n===1?head:C.list(ppl.map(whose))+' Huddle pages'} since ${C.hm(ui.sentAt)}.`:`It will show on ${head} ${L[0].status==='offline'?'when they are back':'once sent'}.`):x.kind==='now'?`${head} gets it now.`:x.kind==='pause'?`${head} gets it at its next pause.`:x.kind==='given'?`${head} has it since ${C.hm(ui.sentAt)}.`:`${head}.`}
 const sh=sharedSay(outs);if(sh)return`${head}. ${sh}`;
 const verb=k===1?(sent?'has it':ui.fyi?'gets it at its next pause, without waking':'gets it now'):(sent?'have it':ui.fyi?'get it at their next pause, without waking':'get it now');
 const howAll=sent?'Each has it':ui.fyi?'Each gets it at its next pause, without waking':'Each gets it now';
 /* none goes now: say what happens to most of them instead */
 if(k===0){const by={};for(const x of outs)by[x.kind]=(by[x.kind]||0)+1;const[kind,m]=Object.entries(by).sort((a,b)=>b[1]-a[1])[0],w=m===n?(n===2?'Both':'All '+words(n)):cap(words(m)),one=m===1;
  const what={held:one?'is held for its person to pass on':'are held for their person to pass on',inbox:one?'waits in its inbox':'wait in their inboxes',waits:one?'waits for its next run':'wait for their next run',offline:one?'waits for its computer to be back':'wait for their computers to be back',refused:one?'is not sent':'are not sent',pause:one?'gets it at its next pause':'get it at their next pause'}[kind];
  return what?`${head}. ${w} ${what}.`:`${head}.`}
 return k===n?`${head}. ${howAll}.`:`${head}. ${cap(words(k))} ${verb}.`}

/* ---------- one row: a name over a strand, and a line that runs as far as it goes ---------- */
function row(o){const li=h('li',{cls:'mr9','data-stop':o.stop||'off','data-end':o.end||'','data-who':o.who,'data-line':o.line||me(),'data-strand':o.strand||o.who,'data-holder':o.holder||'','data-hair':o.hair?'1':'','data-k':o.k||''});
 li.style.setProperty('--who',col(o.who));if(o.faint)li.classList.add('off');
 const label=h('span',{cls:'mr9n'},o.label),slot=h('span',{cls:'mr9s','aria-hidden':'true'}),said=o.say||o.q?h('span',{cls:'mr9w'+(o.strong?' mg':'')+(o.weak?' wf':''),'data-seen':o.seen||null,'data-seen-by':o.seen?o.who:null},o.say||null,o.q?h('q',{},C.marked(o.q)):null,o.read?h('button',{cls:'lnk',on:e=>{e.stopPropagation();o.read()}},'Read it'):null):null;
 const body=[o.pre||null,label,slot,said,o.more||null,o.after||null];
 const el=o.press?h('button',{cls:'mr9b','aria-pressed':String(!o.faint),'aria-label':o.aria,'data-k':'row:'+o.k,on:e=>{FOCUS.k='row:'+o.k;FOCUS.at=Date.now();o.press(e)}},body):h('div',{cls:'mr9b','aria-label':o.aria,role:'group'},body);
 /* the panel is drawn again after a press (and again when Huddle answers): the key stays on the row pressed */
 if(o.press&&FOCUS.k==='row:'+o.k&&Date.now()-FOCUS.at<4000)requestAnimationFrame(()=>{const a=document.activeElement;if(el.isConnected&&(!a||a===document.body))el.focus()});
 li.append(el);return li}
const FOCUS={k:null,at:0};
const lab=(p,rest)=>[h('b',{},Who(p)),rest?h('span',{},rest):null];

/* ---------- writing ---------- */
/* what was typed belongs to those it was written to: another recipient (or another message answered) finds an empty field,
   and going back finds the words again. Never one person's words before another's Send (issue 11) */
const DK=new Map(),dkey=()=>ui.mode==='answer'?'a:'+ui.reply?.id:ui.how==='pages'?`p:${[...ui.pages||[]].sort()}|${ui.proj}|${ui.place?.session||''}`:`s:${/^one:/.test(ui.how)?ui.how:''}|${ui.proj}`;
function stash(){if(ui.phase!=='draft')return;const k=dkey();if(ui.text.trim()||ui.files.length)DK.set(k,{text:ui.text,files:ui.files,given:ui.given});else DK.delete(k);Object.assign(ui,{text:'',files:[],given:'',fileErr:null})}
function unstash(){Object.assign(ui,DK.get(dkey())||{text:'',files:[],given:''});const ta=C.$('#wtext9');if(ta&&ta.value!==ui.text){ta.value=ui.text;ta.dispatchEvent(new Event('input'))}}
/* a reload brings the words back (not the files), as it does those of a session's box: kept by the tab, gone with it. What was sent is not kept */
try{for(const[k,text]of JSON.parse(sessionStorage.getItem('huddle.write')||'[]'))DK.set(k,{text,files:[],given:''})}catch(e){}
addEventListener('pagehide',()=>{const m=new Map([...DK].map(([k,d])=>[k,d.text]));if(ui.phase==='draft'&&ui.text.trim())m.set(dkey(),ui.text);else m.delete(dkey());try{const l=[...m].filter(([,t])=>t.trim());if(l.length)sessionStorage.setItem('huddle.write',JSON.stringify(l));else sessionStorage.removeItem('huddle.write')}catch(e){}});
W.open=(o={})=>{const fresh=ui.phase==='sent';if(fresh)again(false);ui.lost=null;stash();
 ui.where=o.where||'project';ui.proj=o.proj!==undefined?o.proj:ui.proj;ui.mode=o.reply?'answer':'write';ui.reply=o.reply||null;ui.one=o.one||null;
 if(o.reply){ui.answering=o.reply.id;ui.fyi=false;ui.notify=false;ui.check=null;ui.checkKey='';
  /* answered already, maybe on another computer of this person's: read the exchange afresh before offering the field */
  ui.again=false;ui.replyFresh=false;const p=o.reply.person,b=BT[p];if(b)b.at=0;const L=loadBetween(p);
  const done=()=>{if(!ui.replyFresh&&ui.reply?.id===o.reply.id){ui.replyFresh=true;C.redraw()}};(L.loading||Promise.resolve()).then(done,done);setTimeout(done,2000)}
 else if(o.how){ui.how=o.how;ui.touched=false}
 /* Write to the sessions, after a person's own page was written to: the sessions again, not that person */else if(ui.how==='pages')ui.touched=false;
 if(!o.reply&&!o.how&&!ui.touched)ui.how=ui.proj&&(!ui.to||projOf(ui.proj))?'project':'all';
 unstash();ui.open=ui.where;ui.motion='draw';ui.err=null;
 loadTo().then(()=>{if(!ui.touched&&ui.mode==='write'){if(ui.how==='project'&&!projOf(ui.proj))ui.how='all';ui.chosen=new Set(pickFor(ui.how).map(s=>s.session))}settle()});
 if(ui.to&&!ui.touched&&ui.mode==='write'){ui.chosen=new Set(pickFor(ui.how).map(s=>s.session))}
 settle();
 /* the place to write is where the keyboard goes, once the panel is drawn */
 ui.wantFocus=Date.now()};
W.close=()=>{ui.open=null;ui.place=null;clearDim();/* what was said of the sending goes with the panel: it is not read again on the screen it closes to */const tl=C.$('#tell');if(tl&&/^Sent to /.test(tl.textContent))tl.textContent=''};
W.isOpen=()=>!!ui.open;
/* what the open panel is about, and whether anything is written in it (invited.js closes an empty note about joining once in) */
W.about=()=>ui.open?{place:ui.place,written:!!ui.text.trim()&&ui.text!==ui.given}:null;
function again(draw=true){Object.assign(ui,{phase:'draft',text:'',files:[],result:{},fileErr:null,err:null,sent:null,check:null,checkKey:'',motion:'draw',notify:false,reply:ui.mode==='answer'?null:ui.reply});if(ui.mode==='answer'){ui.mode='write';ui.reply=null}if(draw){settle();C.redraw();requestAnimationFrame(()=>C.$('#wtext9')?.focus())}}

/* the files: chosen in the browser's own dialog, read here, sent as text; Huddle holds them to its limits */
let fileInput=null;
function addFiles(){if(!fileInput){fileInput=h('input',{type:'file',multiple:'multiple',cls:'sr','aria-label':'Files that go with it',tabindex:-1});document.body.append(fileInput);
  fileInput.onchange=async()=>{const fs=[...fileInput.files];fileInput.value='';const lim=ui.to?.limits||{files:10,file_bytes:262144,total_bytes:524288};ui.fileErr=null;
   for(const f of fs){if(ui.files.some(x=>x.name===f.name))continue;let content=null,bad=null;
    if(f.size>lim.file_bytes)bad=`${f.name} is ${kb(f.size)}; a file can be at most ${kb(lim.file_bytes)}. Take it off, or send a part of it.`;
    else{const buf=new Uint8Array(await f.arrayBuffer());if(buf.includes(0))bad=`${f.name} is not a text file. Only text goes with a message: code, notes, logs, settings.`;else{try{content=new TextDecoder('utf-8',{fatal:true}).decode(buf)}catch(e){bad=`${f.name} is not a text file. Only text goes with a message: code, notes, logs, settings.`}}}
    ui.files.push({name:f.name,size:f.size,content,bad})}
   limits();ui.checkKey='';settle();C.redraw()}}
 fileInput.click()}
function limits(){const lim=ui.to?.limits||{files:10,file_bytes:262144,total_bytes:524288};const bad=ui.files.find(f=>f.bad);
 ui.fileErr=bad?bad.bad:ui.files.length>lim.files?`At most ${words(lim.files)} files.`:ui.files.reduce((a,f)=>a+f.size,0)>lim.total_bytes?`These files come to ${kb(ui.files.reduce((a,f)=>a+f.size,0))}; all together can be at most ${kb(lim.total_bytes)}.`:null}
const unfile=n=>{ui.files=ui.files.filter(f=>f.name!==n);limits();ui.checkKey='';settle();C.redraw();requestAnimationFrame(()=>C.$('.mw9fa .lnk')?.focus())};

async function send(){if(ui.phase!=='draft')return;const L=chosenList(),text=ui.text.trim();
 if(!text){C.$('#wtext9')?.focus();C.say('Write something first.');return}
 if(!L.length||ui.fileErr)return;
 ui.phase='sending';ui.err=null;C.redraw();
 const files=ui.files.map(f=>({name:f.name,content:f.content}));
 try{const r=ui.mode==='answer'?await API.writeSend([],text,{reply:ui.reply.id,fyi:ui.fyi}):await API.writeSend(L.map(s=>s.page?{kind:'page',person:s.person}:{kind:'session',session:s.session}),text,{notify:ui.notify&&L.length===1,fyi:ui.fyi,files,place:ui.how==='pages'&&ui.place?.session?ui.place:null});
  ui.sentAt=Date.now();ui.result={};const rs=r.recipients||[];
  if(ui.mode==='answer'){if(rs[0])ui.result['reply:'+ui.reply.id]=rs[0];if(ui.reply.wait)C.refetch?.(100);if(!ui.reply.agent&&ui.reply.person)seenBefore(ui.reply.person,ui.reply.at||Date.now())}
  else for(const x of rs)ui.result[x.session]=x;
  const place9=ui.how==='pages'&&ui.place?.session?ui.place:null;ui.place=null;ui.sent={place:place9,ids:r.ids||[],text,how:howWords(),files:ui.files.map(f=>({name:f.name,size:f.size})),notify:ui.notify,quiet:[...new Set(rs.map(x=>x.quiet).filter(Boolean))]};ui.chosen=new Set(L.map(s=>s.session));ui.sentList=L;
  ui.phase='sent';ui.motion='send';const n=rs.length,held1=rs.filter(x=>x.state==='held').length,wait1=rs.filter(x=>x.state==='queued').length,ref=rs.filter(x=>x.state==='refused').length;
  /* only what is known: what waits on this computer (queued: not yet taken by theirs, which can be a moment) or was refused is not said to be sent */const gone=n-wait1-ref;
  C.say([gone?`Sent to ${words(gone)}.`+(held1?` ${cap(words(held1))} held.`:''):'',wait1?(n===1?'It waits on this computer until theirs takes it.':`${cap(words(wait1))} ${wait1===1?'waits':'wait'} on this computer until theirs takes ${wait1===1?'it':'them'}.`):'',ref?(n===1?'Not sent.':`${cap(words(ref))} not sent.`):''].filter(Boolean).join(' '));
  follow();C.refetch?.(300);C.redraw();requestAnimationFrame(()=>C.$('[data-k=again]')?.focus())}
 catch(e){ui.phase='draft';ui.err=e.message&&!/fetch|network|Failed|does not answer/i.test(e.message)?(/no longer reach/.test(e.message)?'Huddle on this computer started again, so this page cannot reach it. Nothing was sent; what you wrote is still here.':e.message):'Huddle on this computer did not answer. Nothing was sent; what you wrote is still here.';C.say(ui.err);C.redraw()}}
/* what happened then: the stages a teammate's computer tells this one */
let followT=0;
function follow(){clearTimeout(followT);if(ui.phase!=='sent'||!ui.sent?.ids?.length)return;const start=ui.sentAt;
 followT=setTimeout(async()=>{if(ui.phase!=='sent'||ui.sentAt!==start)return;try{const r=await API.writeSent(ui.sent.ids);let ch=false;
   for(const m of r.messages||[]){const k=Object.keys(ui.result).find(k=>ui.result[k].id===m.id);if(!k)continue;const x=ui.result[k];if(x.stage!==m.stage){x.stage=m.stage;x.stage_at=m.stage_at;x.changed=1;ch=true}}
   if(ch){ui.motion='later';C.redraw()}}catch(e){}
  if(Date.now()-start<30*MIN)follow()},Date.now()-start<MIN?1500:5000)}

/* what this person already answered to it: on this computer or another of theirs (newest last) */
function answeredOf(r){const M=BT[r.person]?.data?.messages||[],mine=M.filter(x=>x.dir==='sent'&&x.reply_to===r.id).sort((a,b)=>a.at-b.at),rec=M.find(x=>x.id===r.id);
 if(mine.length){const a=mine.at(-1);return{at:a.at,text:a.text,on:a.sent_here?null:String(a.from).split('@')[1]||null,n:mine.length}}
 return rec?.stage==='replied'?{at:rec.stage_at||rec.at,text:null,on:null,n:1}:null}
W.panel=(o={})=>{if(!ui.open)return null;const sent=ui.phase==='sent';
 const sec=h('section',{cls:'mw9','aria-label':ui.mode==='answer'?'Answer':'Write to sessions'});sec.style.setProperty('--mine',col(me()));
 const L=ui.mode==='answer'?[answerRec()]:sent?(ui.sentList||[]):offered(),chosen=sent?L:L.filter(s=>ui.chosen.has(s.session)||ui.mode==='answer'),n=chosen.length;
 const R=ui.reply,toAg=ui.mode==='answer'&&R.agent;
 const head=ui.mode==='answer'?(sent?`Answered at ${C.hm(ui.sentAt)}`:toAg?[`Answer ${R.person}\u2019s ${AG(R.agent)} in `,/* a session's name is one word: never cut at its hyphen */h('span',{cls:'nwrap9'},R.session)]:`Answer ${R.person}`):sent?`Sent at ${C.hm(ui.sentAt)}`:'Write';
 sec.append(h('div',{cls:'mw9h'},h('h2',{tabindex:-1},head),(b=>(b.id='shut9',b))(HUD.kit.ib('x','Close',()=>o.close?.(),{key:'side-shut'}))));
 /* quiet on their computer, where they let writers know (This computer): it waits on their page, not on their screen */
 if(sent)for(const q of ui.sent.quiet||[])sec.append(h('p',{cls:'mw9qt'},q+'.'));
 if(ui.mode==='answer'){sec.append(quoteOf(R));
  /* an agent's: the answer goes back to it, in its session */
  if(toAg)sec.append(h('p',{cls:'as mw9ag'},`${R.person} sees it on the session\u2019s page, not as a message to ${R.person}.`));
  if(!sent&&!ui.replyFresh){sec.append(h('p',{cls:'mw9sum'},`Reading what you and ${R.person} wrote\u2026`));return sec}
  const A=!sent&&!ui.again?answeredOf(R):null;
  if(A){const t=C.hm(A.at),said=`You answered${A.on?' on '+A.on:''} at ${t}${A.n>1?`, and ${words(A.n-1)} more ${A.n===2?'time':'times'} before`:''}.`;
   const q=A.text?h('div',{cls:'mw9r mw9mine'},h('small',{},h('b',{},'You'),A.on?` on ${A.on}`:'',` at ${t}`),h('p',{},C.marked(A.text))):null;if(q)q.style.setProperty('--who',col(me()));
   sec.append(h('p',{cls:'mw9sum',role:'status'},said),q,h('div',{cls:'mw9a'},D.btn('Answer again',()=>{ui.again=true;ui.wantFocus=Date.now();C.redraw()},'k o',{'data-k':'again9'})));
   return sec}}
 if(sent)sec.append(h('blockquote',{cls:'mw9q'},C.marked(ui.sent.text)));
 else{const ta=h('textarea',{id:'wtext9',rows:2,maxlength:20000,'data-k':'wmsg','aria-label':'What you write','aria-describedby':'mw9who',placeholder:ui.mode==='answer'?(toAg?`Your answer to ${R.person}\u2019s ${AG(R.agent)}`:`Your answer to ${ui.reply.person}`):'What should they know?'});if(Date.now()-(ui.wantFocus||0)<1500)requestAnimationFrame(()=>{if(ta.isConnected&&!C.$('#side9 :focus,#side :focus')?.matches('input,textarea,button[aria-pressed]'))ta.focus()});ta.value=ui.text;
  const fit=()=>{ta.style.height='0';ta.style.height=(ui.taH=Math.max(56,ta.scrollHeight))+'px'};/* drawn anew as tall as it was: what stands under it does not move and come back */ta.style.height=(ui.text&&ui.taH||56)+'px';
  ta.addEventListener('input',()=>{const h0=ta.offsetHeight;ui.text=ta.value;fit();/* Send is ghosted while there is nothing to send (DECISIONS 28) */C.$('#side9 [data-k="send"],#side [data-k="send"],#p9 [data-k="send"]')?.classList.toggle('idle',!ui.text.trim()||ui.fileErr||!chosenList().length);if(ta.offsetHeight!==h0)routes(sec,{})});
  ta.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();o.close?.()}else if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();send()}});
  sec.append(h('div',{cls:'write mw9w'},ta));queueMicrotask(fit)}
 sec.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();send()}else if(e.key==='Escape'&&e.target.id!=='wtext9'){e.preventDefault();const g=e.target.closest('.opts9');if(g){(g.querySelector('[aria-pressed=true]')||g.firstChild)?.click();return}o.close?.()}});
 const fk=h('div',{cls:'mw9k'});sec.append(fk);
 /* files ride on your strand */
 const fl=sent?ui.sent.files:ui.files;
 if(fl.length)fk.append(h('ul',{cls:'mw9f','aria-label':'Files that go with it'},fl.map(f=>h('li',{},h('span',{cls:'mono'},f.name),h('small',{},kb(f.size)),sent?null:h('button',{cls:'lnk','aria-label':`Take ${f.name} off`,on:()=>unfile(f.name)},'Take off')))));
 if(!sent&&ui.fileErr)fk.append(h('p',{cls:'bad mw9fe',role:'alert'},ui.fileErr));
 if(!sent&&ui.mode!=='answer')fk.append(h('p',{cls:'mw9fa'},HUD.kit.act('file',fl.length?'Add a file':'Add files',addFiles,{key:'mw9:files'})));
 const nobody=!sent&&ui.mode==='write'&&!n&&ui.how.startsWith('person:')&&ui.to?ui.how.slice(7):null;
 const none=!sent&&ui.mode==='write'&&ui.to&&ui.how==='project'&&!L.some(s=>s.inP);
 if(ui.lost&&!sent&&ui.mode==='write')fk.append(h('p',{cls:'mw9lost'},`You are no longer in ${ui.lost}, so its sessions are out of reach.`));
 const tl=toLine(chosen,L);if(tl)fk.append(tl);
 const outs=chosen.map(s=>sent?after(s):before(s)),sum=summary(chosen,outs);ui.shared=chosen.length>1?sharedSay(outs):null;
 if(sum&&!none&&!nobody)fk.append(h('p',{cls:'mw9sum',id:'mw9sum'},sum));
 /* about a live session of theirs: whether they let you watch it yet, and Join once they do (the row's Join is under this panel) */if(sent&&ui.sent.place){const po=placeOpen(ui.sent.place,'You');if(po)fk.append(po)}
 if(!ui.to&&ui.mode==='write')fk.append(h('p',{cls:'mw9sum'},'Asking Huddle who can get it\u2026'));
 const listAll=!sent&&ui.mode==='write'&&(ui.how==='project'||ui.how==='choose'||ui.how==='all'||ui.how.startsWith('one:')),shown=s=>listAll||ui.chosen.has(s.session)||ui.mode==='answer'||sent;
 const inside=L.filter(s=>(s.inP||ui.mode==='answer'||!ui.proj)&&shown(s)),outside=ui.proj?L.filter(s=>!s.inP&&ui.mode!=='answer'&&shown(s)):[],rest=L.filter(s=>!shown(s));
 if(none){const ppl=(projOf(ui.proj)?.people||[]).filter(p=>p!==me());fk.append(h('p',{cls:'mw9none'},`No session in ${ui.proj} runs now where Huddle can reach it, so none can take a message.`,ppl.length?[' ',h('button',{cls:'lnk',on:()=>toPage(ppl)},`Write to ${C.list(ppl)}`),' instead: it shows on their Huddle page.']:null))}
 else if(nobody){const p=nobody,comp=(ui.to.people||[]).find(x=>x.person===p)?.computers||[],aw=comp.filter(c=>!c.online);
  const why=(ui.why||(p===me()?'None of your agents runs with Huddle now.':`None of ${p}\u2019s agents runs with Huddle now.`)).replace(/\.$/,'')+(aw.length&&aw.length===comp.length?`: ${C.list(aw.map(c=>c.machine))} ${aw.length>1?'are':'is'} away${aw[0].last_seen?' since '+D.when(aw[0].last_seen):''}.`:'.');
  fk.append(h('p',{cls:'mw9none'},why,p===me()?null:[' ',h('button',{cls:'lnk',on:()=>toPage([p])},`Write to ${p}`),` instead: it shows on ${p}\u2019s Huddle page${aw.length===comp.length&&comp.length?' when '+p+' is back':''}.`]))}
 else if(ui.to||ui.mode==='answer'){fk.append(rows(inside,sent));
  if(outside.length){const show=sent||!listAll||ui.outside||ui.how==='all'||outside.some(s=>ui.chosen.has(s.session));
   if(show)fk.append(h('p',{cls:'mw9out'},`Outside ${ui.proj}`),rows(outside,sent));
   else fk.append(h('p',{cls:'mw9out'},`${cap(words(outside.length))} more run${outside.length===1?'s':''} outside ${ui.proj}. `,h('button',{cls:'lnk','aria-expanded':'false',on:()=>{ui.outside=true;C.redraw()}},'Show them')))}
  if(!listAll&&!sent&&rest.length&&ui.mode==='write')fk.append(h('p',{cls:'mw9out'},`${cap(words(rest.length))} more you can reach. `,h('button',{cls:'lnk',on:()=>{ui.how='choose';ui.touched=true;C.redraw()}},'Show them')));
  if(!sent&&ui.mode==='write'&&listAll&&L.length>1)fk.append(h('p',{cls:'mw9hint'},'Press a session to take it out or put it back.'))}
 /* one button that says what it does */
 const act=h('div',{cls:'mw9a'});sec.append(act);
 const allCut=n&&outs.every(x=>x.stop==='cut');
 if(sent){const cut=chosen.filter((s,i)=>outs[i].stop==='cut'&&/files/.test(outs[i].say||''));
  if(cut.length&&ui.sent.files.length)act.append(D.btn(`Send it to ${C.list([...new Set(cut.map(s=>s.person))])} without the files`,()=>{const t=ui.sent.text,keep=new Set(cut.map(s=>s.session));again(false);ui.text=t;ui.how='choose';ui.touched=true;ui.chosen=keep;settle();C.redraw()},'k'));
  act.append(D.btn(ui.mode==='answer'?'Close':'Write another',ui.mode==='answer'?()=>o.close?.():()=>again(),'k o',{'data-k':'again'}))}
 else{const label=ui.phase==='sending'?(n===1?'Sending\u2026':`Sending to ${words(n)}\u2026`):!n?'Choose who gets it':allCut?'No one can get it':ui.mode==='answer'?'Send the answer':n===1?(chosen[0].person===me()?'Send to your session':`Send to ${chosen[0].person}`):`Send to ${words(n)} sessions`;
  const b=D.btn(label,send,'k'+(!n||allCut||ui.fileErr||!ui.text.trim()&&ui.phase==='draft'?' idle':''),{'aria-describedby':'mw9who mw9sum','data-k':'send'});if(!n||allCut||ui.phase==='sending'||ui.fileErr)b.disabled=true;act.append(b);
  act.append(h('span',{cls:'mw9key'},/Mac/.test(navigator.platform)?'Cmd Enter':'Ctrl Enter'))}
 if(ui.err)act.prepend(h('p',{cls:'bad',role:'alert'},ui.err));
 sec.append(h('p',{cls:'as mw9as'},ui.mode==='answer'?'It comes from you, and joins what it answers.':'It comes from you, not from one of your agents.'));
 const motion=ui.motion;ui.motion=null;later(sec,{motion,sent});return sec};

/* write to people's own Huddle pages instead (none of their agents runs) */
/* from elsewhere on the page: a few words to one person's Huddle page (a wait at the gate: Ask bob) */
/* (the words given, such as "Can I join api-claude?", go in unless the person has words of their own in the field: an
   empty field, or the words an earlier press put there, take them) */
W.toPerson=(p,proj,text,place)=>{/* asking to join sends at once (invited.js); asked already, this writes a note about it */if(place?.ask&&HUD.invited?.askFrom?.(p,proj,place))return;/* (all of it is set before the panel is drawn: it is drawn once) */W.open({where:'project',proj});stash();ui.how='pages';ui.pages=[p];ui.place=place||null;unstash();const put=text&&(!ui.text.trim()||ui.text===ui.given);if(put){ui.text=text;ui.given=text}ui.err=null;pages([p]);C.openSide({w9:1});
 /* the field drawn by start() is kept through the redraw with what it held (draw.js graft): the words go in it too */
 if(put){const ta=C.$('#wtext9');if(ta&&ta.value!==text){ta.value=text;ta.dispatchEvent(new Event('input'))}}};
/* the person themselves, first: their own Huddle page, which no agent of theirs reads (on Team, a person, a session, a
   guest). `place`: where on this page it is written from (a session, a turn of it), so that they can open it there with
   the rights they already have. Their agents are the other choice in the sentence's pick. */
W.writeTo=(ppl,o={})=>{W.open({where:o.where||'team',proj:o.proj});ui.place=o.place||null;toPage([].concat(ppl))};
/* from a session's own messages panel: the person's line there sends at once, with the session as its place */
W.sendToPerson=async(p,text,place)=>{const r=await API.writeSend([{kind:'page',person:p}],text,{place:place?.session?place:null});const x=(r.recipients||[])[0];
 if(x?.state==='refused')throw new Error(x.note||'Huddle refused it.');W.betweenAgain(p);loadBetween(p);C.refetch?.(300);return r};
W.beforeWords=(p,about)=>{if(!ui.to)loadTo();return`${pageBefore(p)}${about?` It points to ${about}.`:''} It comes from you, not from one of your agents.`};
/* the last thing you wrote to them, how far it went, and the way to all of it on their place */
W.lastTo=(p,o={})=>{const b=loadBetween(p);b.drawn=Date.now();const M=b.data?.messages||[],m=[...M].reverse().find(x=>x.dir==='sent'&&!x.by_my_agent&&x.sent_here);if(!m)return null;
 const r=reachOf(m,p,M);return h(o.tag||'p',{cls:'as mw9last'},`You ${o.verb||'wrote'} at ${C.hm(m.at)}. ${r.say||''} `,h('button',{cls:'lnk',on:()=>HUD.nav.place('team',{person:p})},`Read what you and ${p} wrote`))};
function pages(ppl){ui.how='pages';ui.pages=ppl;ui.touched=true;ui.chosen=new Set(ppl.map(p=>p+'/terminal'));ui.check=null;ui.checkKey='';ui.motion='draw';settle()}
function toPage(ppl){pages(ppl);C.redraw()}

const later=(sec,o)=>{queueMicrotask(()=>{if(sec.isConnected)routes(sec,o)});
 if(window.ResizeObserver){let k0='';new ResizeObserver(e=>{const r=e[0].contentRect,k=Math.round(r.width)+'x'+Math.round(r.height);if(k0&&k!==k0)routes(sec,{});k0=k}).observe(sec)}};

function toLine(chosen,L){const p=h('p',{cls:'mw9to',id:'mw9who'}),n=chosen.length;
 const pl=ui.how==='pages'&&ui.place?.session&&ui.phase!=='sent'?placeWords(ui.place):null;
 /* answering: no choice to make; the sentence under it says what happens, from the session's real state */
 if(ui.mode==='answer')return null;
 if(ui.phase==='sent'){const sc=Object.values(ui.result).map(x=>x.screen).filter(Boolean);p.append(`To ${ui.sent.how}.`);if(ui.fyi)p.append(' Not woken.');if(ui.sent.notify&&!sc.some(x=>x.shown===false))p.append(` Also on ${whose(chosen[0]?.person)} screen.`);return p}
 const pk=picks(),k1=ui.how==='pages'&&ui.pages.length===1?'page:'+ui.pages[0]:ui.how;if(ui.how==='pages'&&!pk.some(x=>x[0]===k1))pk.unshift([k1,`${C.list(ui.pages)}\u2019s Huddle page${ui.pages.length>1?'s':''}`]);const cur=pk.find(x=>x[0]===k1)||['choose','sessions you choose'];
 p.append(h('span',{cls:'mw9l1'},'To ',D.pick(cur[1],pk,v=>choose(v),'Who gets it'),h('span',{cls:'mw9dot'},'.')),' ');
 if(pl){p.append(h('span',{cls:'mw9l2'},ui.place.ask?`It asks to join `:`It points to `,/* (a session's name is one word) */...pl.split(/(\S*-\S*)/).map((x,i)=>i%2&&x.length<=30?h('span',{cls:'nwrap9'},x):x),'. ',h('button',{cls:'lnk',on:()=>{ui.place=null;C.redraw()}},'Leave it out')));const lw=ui.pages?.length===1?letWatchLine(ui.place,ui.pages[0]):null;if(lw)p.append(lw);/* a note after an ask sent on one press (invited.js): when it was asked, and how far it went */const la=ui.pages?.length===1&&HUD.invited?.asked?.(ui.place.session)?W.lastTo(ui.pages[0],{tag:'span',verb:'asked'}):null;if(la)p.append(' ',la)}
 if(n&&!chosen.every(s=>s.agent==='person')){const one=n===1,ok1=one&&ui.notifyOk!==false&&chosen[0].agent!=='person';
  /* a live session wakes for nothing but its host's or driver's prompt: no choice to offer */
  if(one&&ui.check?.[chosen[0].session]?.will==='turn'){p.append(h('span',{cls:'mw9l2'},'It waits for its next turn.'));return p}
  /* waking is offered only where Huddle can wake one of them: an agent reached by hooks alone reads it at its next pause, whatever is chosen (the check says so per row) */
  const outs0=chosen.map(s=>ui.check?.[s.session]),cant=!ui.fyi&&outs0.every(w=>w&&(w.will==='pause'||w.will==='inbox'||w.will==='turn'));
  if(cant){if(ok1)p.append(h('span',{cls:'mw9l2'},'It ',D.pick(ui.notify?`also shows on ${whose(chosen[0].person)} screen`:`shows on no one\u2019s screen`,[`shows on no one\u2019s screen`,`also shows on ${whose(chosen[0].person)} screen`],(v,t)=>{ui.notify=/also/.test(t);ui.checkKey='';settle();C.redraw()},'Shown on a screen'),'.'));return p}
  p.append(h('span',{cls:'mw9l2'},'It ',D.pick(ui.fyi?(one?'waits for its next pause':'waits for each one\u2019s next pause'):(one?'wakes the agent':'wakes each agent'),one?['wakes the agent','waits for its next pause']:['wakes each agent','waits for each one\u2019s next pause'],(v,t)=>{ui.fyi=/pause/.test(t);ui.checkKey='';settle();C.redraw()},'How agents get it'),
   ok1?[' and ',D.pick(ui.notify?`also shows on ${whose(chosen[0].person)} screen`:`shows on no one\u2019s screen`,[`shows on no one\u2019s screen`,`also shows on ${whose(chosen[0].person)} screen`],(v,t)=>{ui.notify=/also/.test(t);ui.checkKey='';settle();C.redraw()},'Shown on a screen')]:null,'.'))}
 return p}

/* (what is answered stands whole in the panel, by Huddle's key: the header's line of what waits does not say it again) */
const quoteOf=r=>{const b=h('div',{cls:'mw9r','data-fy':r.id?'shown:'+r.id:null},h('small',{},h('b',{},r.agent?`${r.person}\u2019s ${AG(r.agent)}`:r.person),r.agent?` in ${r.session} asked you at ${C.hm(r.at)}`:` at ${C.hm(r.at)}`),h('p',{},C.marked(r.text)));b.style.setProperty('--who',col(r.person));return b};

function rows(list,sent){const ul=h('ul',{cls:'mw9l'+(offered().length>8&&ui.mode==='write'?' dense':'')});
 const items=list.map(s=>{const on=ui.chosen.has(s.session)||ui.mode==='answer'||sent,m0=on?(sent?after(s):before(s)):{stop:'off'},m={...m0,full:m0.say};return{s,on,m}});
 /* what every row would say stands once in the sentence over them; the same words for rows one after another are
    said once, under the last of them. A screen reader hears each row's own words in full. */
 for(const it of items)if(ui.shared&&it.on&&it.m.say&&(it.m.pl||it.m.say)===ui.shared)it.m.say=null;
 items.forEach((it,i)=>{const nx=items[i+1];if(it.m.say&&nx&&nx.m.say===it.m.say&&!it.m.q){it.m.say=null;nx.m.plural=1}});
 for(const{s,on,m}of items){const name=s.agent==='person'?'Huddle page':s.name;
  const r=ui.result[s.session],sc=sent&&r?.screen;const more=sc&&sc.shown!=null?h('span',{cls:'mr9x'},sc.shown?`Shown on ${whose(s.person)} screen.`:`Not on ${whose(s.person)} screen: ${String(sc.why||'it could not be shown').replace(/\.$/,'')}.`):null;
  const press=sent||ui.mode==='answer'?null:()=>{const was=ui.chosen.has(s.session);was?ui.chosen.delete(s.session):ui.chosen.add(s.session);ui.how='choose';ui.touched=true;ui.motion=was?'out:'+s.session:s.session;settle();C.redraw()};
  ul.append(row({k:s.session,who:s.person,label:lab(s.person,name),stop:m.stop,end:m.end,holder:m.holder,hair:m.hair,faint:!on||m.stop==='cut',say:m.say&&m.plural&&m.pl?m.pl:m.say,q:m.q,read:m.read?()=>readAnswer(m.read):null,seen:m.read?.id||null,strong:m.strong,more,
   aria:`${Who(s.person)}, ${name}${s.agent!=='person'?', '+AG(s.agent):''}. ${on?(m.full||(m.stop==='ask'?'Asking Huddle.':m.kind==='pause'?'At its next pause.':sent?'Has it.':'Gets it now.')):'Left out.'}`,press}))}
 return ul}
function readAnswer(m){const s=(C.view()?.sessions||[]).find(x=>x.id===m.from_session);/* reading the answer is having seen it: the pill and the title let it go */seenIds([m.id]);if(s)HUD.nav.session(s.id);else C.say(m.body)}
/* seen, on both sides: what this person read in full (the whole exchange, an answer opened) or answered. Each once. */
function seenIds(ids,p){const go=ids.filter(id=>id&&!seenNow.has(id));if(!go.length)return;for(const id of go)seenNow.add(id);C.redraw();
 Promise.all(go.map(id=>API.seen(id).catch(()=>{}))).then(()=>{if(p)W.betweenAgain(p);C.refetch?.(100)})}
/* READ IN VIEW IS SEEN. What was written to this person and stands whole in an open conversation (the exchange with
   someone, a receipt's answer) carries data-seen; a moment in view on a page in front, it is seen, on both sides,
   whether it was there when the conversation opened or came in while it was open. One watcher for every screen. */
let inView={};
function seenInView(){if(document.visibilityState!=='visible'||!document.hasFocus()){inView={};return}const now=Date.now(),H=innerHeight,W0=innerWidth,cur={};
 for(const e of document.querySelectorAll('[data-seen]')){const id=e.dataset.seen;if(!id||seenNow.has(id))continue;/* an ask to join is never seen by being read: it waits until it is answered */if(HUD.told?.waits?.some(t=>t.kind==='asks'&&t.key==='shown:'+id))continue;const r=e.getBoundingClientRect();if(!r.height||r.top<0||r.bottom>H||r.left<0||r.right>W0)continue;
  /* on top where it stands, not under a panel or scrolled out of its box */const at=document.elementFromPoint(r.left+Math.min(r.width/2,40),r.top+Math.min(r.height/2,12));if(!at||!(e===at||e.contains(at)))continue;
  cur[id]={t:inView[id]?.t||now,p:e.dataset.seenBy||null}}
 inView=cur;const go=Object.entries(cur).filter(([,x])=>now-x.t>=900);if(!go.length)return;
 for(const p of new Set(go.map(([,x])=>x.p)))seenIds(go.filter(([,x])=>x.p===p).map(([id])=>id),p||undefined)}
setInterval(seenInView,500);addEventListener('blur',()=>{inView={}});
/* answered: what that person wrote to you before it is seen too */
const seenBefore=(p,at)=>seenIds((C.view()?.shown||[]).filter(m=>String(m.from).split('/')[0]===p&&m.at<=at).map(m=>m.id),p);

/* ---------- the drawing ---------- */
/* geometry, in px from the section's left edge: your strand at TX; their strands from S to the right edge */
const TX=4;
W.S=(Wd,dense)=>dense?Math.round(Math.max(120,Math.min(Wd-210,Wd*.36))):Math.round(Math.max(150,Math.min(Wd-170,Wd*.47)));
/* where a thing stands in the section, whatever moves it there meanwhile (a glide): never read off the screen */
const topIn=(e,sec)=>{let y=0;for(let n=e;n&&n!==sec;n=n.offsetParent)y+=n.offsetTop;return y};
function routes(sec,o){if(!sec.isConnected)return;sec.querySelector(':scope>svg.mw9g')?.remove();
 const box0=sec.getBoundingClientRect(),dense=!!sec.querySelector('.dense'),S=fitS(sec,box0.width,dense),Wd=sec.offsetWidth,c=col(me()),sent=o.sent||ui.phase==='sent'||ui.phase==='sending',LW=sent?3:2;
 const svg=sv('svg',{class:'mw9g','aria-hidden':'true',width:Wd,height:sec.offsetHeight}),back=sv('g',{}),front=sv('g',{});svg.append(back,front);
 const under=sec.querySelector('.mw9w textarea,.mw9q');if(!under){sec.prepend(svg);return}
 const y0=topIn(under,sec)+under.offsetHeight-1;let yEnd=y0+14;
 for(const li of sec.querySelectorAll('.mw9f li')){const y=topIn(li,sec)+li.offsetHeight/2;yEnd=Math.max(yEnd,y);back.append(D.fibre(`M${TX} ${y-8}C${TX} ${y-2} ${TX+3} ${y} ${TX+9} ${y}H${17}`,c,LW))}
 let i=0;
 for(const li of sec.querySelectorAll('.mr9')){const sl=li.querySelector('.mr9s'),y=topIn(sl,sec)+sl.offsetHeight/2,b=sv('g',{'data-g':'b:'+li.dataset.k}),f=sv('g',{'data-g':'f:'+li.dataset.k});back.append(b);front.append(f);
  drawRow(b,f,li,{y,S,W:Wd,x0:TX,LW,from:'trunk',motion:o.motion,i:i++,mark:o.motion==='send'||o.motion==='draw'});
  if(li.dataset.stop!=='off')yEnd=Math.max(yEnd,y-16)}
 const nn=sec.querySelector('.mw9none');if(nn){const yn=topIn(nn,sec)+11;yEnd=yn-6;front.append(D.ring(TX+.5,yn,c,4.4))}
 const trunk=D.fibre(`M${TX} ${y0}V${yEnd}`,c,LW,{cls:'mw9tr'});back.prepend(trunk);
 if(o.motion==='draw')D.drawIn(trunk);
 sec.prepend(svg)}

/* Where the joints stand: the designer's measure, moved left (down to their minimum, 150; 120 when dense) when the
   longest name over a strand would not fit on one line beside it. Real names are longer than the samples were. */
function fitS(sec,Wd,dense){const S0=W.S(Wd,dense),min=dense?120:Math.min(150,S0);let need=0;
 const m=fitS.c||(fitS.c=document.createElement('canvas').getContext('2d'));
 for(const n of sec.querySelectorAll('.mw9l:not(.dense) .mr9n')){const b=n.querySelector('b'),sp=n.querySelector('span');const fs=getComputedStyle(n);
  m.font=`600 ${fs.fontSize} Host`;let w=b?m.measureText(b.textContent).width+8:0;m.font=`400 ${fs.fontSize} Host`;w+=sp?m.measureText(sp.textContent).width:0;need=Math.max(need,w+2)}
 const S=Math.round(Math.max(min,Math.min(S0,Wd-need)));sec.style.setProperty('--s',S+'px');return S}
/* one row's line, mark and strand. from: 'trunk' (a branch off your strand at x0) or 'left' (held: from the edge) */
function drawRow(back,front,li,g){const{y,S,W:Wd,x0,LW}=g,stop=li.dataset.stop,end=li.dataset.end,them=col(li.dataset.strand),line=col(li.dataset.line),faint=li.classList.contains('off');
 const hair=li.dataset.hair==='1',E=li.closest('.dense')?S+30:Wd;
 const st=hair?D.fibre(`M${S+8} ${y}H${E}`,them,1.6,{cls:'mr9st'}):sv('path',{d:HUD.clock.ribbon([{x:S,y,w:6},{x:E,y,w:6}]),class:'mr9st',style:`fill:${them}`});
 if(faint)st.classList.add('faint');back.append(st);
 if(hair)front.append(D.ring(S+4,y,them,3.6));
 if(stop==='off'){
  /* just taken out: the line it had draws back toward your strand, then is gone */
  if(g.motion==='out:'+li.dataset.k&&!C.still.matches&&g.from==='trunk'){const b=D.fibre(`M${x0} ${y-18}C${x0} ${y-6} ${x0+4} ${y} ${x0+14} ${y}H${S}`,line,LW,{cls:'mr9ln'});back.append(b);
   requestAnimationFrame(()=>{b.style.setProperty('--len',b.getTotalLength());b.classList.add('drawout')});b.addEventListener('animationend',()=>b.remove())}
  return}
 const span=S-x0,X={through:S,held:S-24,wait:S-8,away:x0+Math.max(46,span*.4),cut:g.from==='left'?S-46:x0+30,ask:S-8}[stop];
 const d=g.from==='left'?`M${x0} ${y}H${X}`:`M${x0} ${y-18}C${x0} ${y-6} ${x0+4} ${y} ${x0+14} ${y}H${X}`;
 const ln=D.fibre(d,stop==='ask'?'var(--bar)':line,stop==='ask'?1.6:LW,{cls:'mr9ln'});if(stop==='cut')ln.style.strokeLinecap='butt';
 back.append(ln);
 const moves=g.motion==='draw'||g.motion==='send'||g.motion===li.dataset.k||g.motion==='later'&&li.dataset.changed;
 if(moves){ln.style.setProperty('--d',(g.motion==='later'?0:g.i*55)+'ms');ln.classList.add('stg');D.drawIn(ln)}
 const mk=sv('g',{class:'mr9mk'});front.append(mk);
 if(stop==='through'){if(end==='dot')mk.append(sv('circle',{cx:S,cy:y,r:4.6,style:`fill:${line};stroke:var(--bg);stroke-width:2.2`}));
  else if(end==='ans'){mk.append(sv('circle',{cx:S,cy:y,r:8.2,style:`fill:var(--bg);stroke:${line};stroke-width:2.2`}));mk.append(sv('circle',{cx:S,cy:y,r:4.4,style:`fill:${them}`}))}
  else if(end==='ring')mk.append(D.ring(S,y,line,4.8))}
 else if(stop==='held'){const hc=li.dataset.holder===me()?'var(--ink)':col(li.dataset.holder);mk.append(sv('rect',{x:X-2,y:y-11,width:6,height:22,rx:3,class:'mr9bar',style:`fill:${hc}`}))}
 else if(stop==='wait'||stop==='away')mk.append(D.ring(X+4.4,y,line,4.4));
 else if(stop==='cut')mk.append(sv('path',{d:`M${X} ${y-8}V${y+8}`,style:'stroke:var(--ink);stroke-width:2.4'}));
 if(g.mark||moves&&g.motion!=='draw'){mk.style.setProperty('--d',(g.motion==='later'?300:g.i*55+(stop==='through'?560:420))+'ms');mk.classList.add('pop')}}

/* ---------- held for you, all at once ---------- */
async function loadHeld(force){if(held.loading)return held.loading;if(!force&&held.list&&Date.now()-held.at<5000)return held.list;
 held.loading=(async()=>{try{API.inboundRule().then(x=>{held.rule=x;C.redraw()}).catch(()=>{});const r=await API.heldList();held.list=r.held||[];held.at=Date.now();if(!held.chosen)held.chosen=new Set(held.list.map(m=>m.id));for(const m of held.list)if(!held.seen?.has(m.id)){held.seen=held.seen||new Set();held.seen.add(m.id);held.chosen.add(m.id)}}catch(e){held.err=e.message}held.loading=null;C.redraw()})();return held.loading}
W.openHeld=()=>{held.phase='held';held.done=null;held.err=null;held.chosen=null;held.seen=null;held.motion=null;held.focus='head';held.focusUntil=Date.now()+3000;loadHeld(true)};
const agentOf=m=>m.by_person?null:C.agentName(m.from_agent||'');
/* one name for one sender, everywhere: "bob's Claude Code" (the agent its session runs), "bob's agent" only when no session of theirs here says which */
const senderAg=(from,fs)=>{const a=String(from||'').split('@')[0],[p,box]=a.split('/'),S=C.view()?.sessions||[],s=S.find(x=>x.id===fs)||S.find(x=>x.person===p&&(x.label===box||x.id===box));return s?.agent?C.agentName(s.agent):'agent'};
const toName=m=>{const s=(C.view()?.sessions||[]).find(x=>x.id===m.session);return s?.label||String(m.to).split('@')[0].split('/')[1]||'your session'};
function heldCode(){return D.code('held9')}
/* the rule that held them, as the person set it: who is held, and who is let through */
function ruleWords(){const r=held.rule;if(!r)return'You hold what teammates write to your agents.';const P=Object.entries(r.inbound_people||{}),pos=x=>`${x}\u2019s`;
 if(r.inbound==='hold'){const ex=P.filter(([,v])=>v!=='hold').map(([p])=>pos(p));return`You hold what teammates write to your agents${ex.length?`, except ${C.list(ex)}`:''}.`}
 const hp=P.filter(([,v])=>v==='hold').map(([p])=>p);return hp.length?`You hold what ${C.list(hp)} ${hp.length===1?'writes':'write'} to your agents.`:'You no longer hold what teammates write to your agents.'}
/* One message written to several of your sessions at once (Write to everyone in a project) is one row: one sender,
   one text, the sessions it went to. Pressing it leaves all of them out or puts them back; Huddle's window lists it once. */
const sameFiles=(a,b)=>(a.files||[]).join('\n')===(b.files||[]).join('\n');
function groupsOf(L){const G=[];for(const m of L){const g=G.find(g=>g.m.from===m.from&&g.m.text===m.text&&sameFiles(g.m,m)&&Math.abs(g.m.at-m.at)<5000&&!g.list.some(x=>x.to===m.to));if(g){g.ids.push(m.id);g.list.push(m)}else G.push({m,ids:[m.id],list:[m],k:m.id})}return G}
W.heldPanel=(o={})=>{const sec=h('section',{cls:'mh9','aria-label':'Messages held for you'});sec.style.setProperty('--mine',col(me()));
 const shut=HUD.kit.ib('x','Close',()=>o.close?.(),{key:'held:close'});shut.id='shut9';
 let L=held.list;if(!L){sec.append(h('div',{cls:'mw9h'},h('h2',{tabindex:-1},'Held for you'),shut),D.say('Reading what is held\u2026','m'));if(!held.loading)loadHeld(true);return sec}
 if(held.done)L=held.done.list;else if(held.phase==='code'&&held.pendingList)L=held.pendingList;
 const G=groupsOf(L),done=held.phase==='passed'||held.phase==='refused',ids=done?new Set(held.done.ids):held.chosen,isOn=g=>g.ids.every(i=>ids.has(i)),on=G.filter(isOn),n=on.length,ppl=[...new Set(on.map(g=>g.m.from_person))],at=done?C.hm(held.done.at):'';
 const head=held.phase==='passed'?`Passed on ${words(n)}`:held.phase==='refused'?`Refused ${words(n)}`:G.length?`${cap(words(G.length))} held for you`:'Nothing is held for you';
 const h2=h('h2',{tabindex:-1,'data-k':'held:head'},head);sec.append(h('div',{cls:'mw9h'},h2,shut));/* what it shows waits no more out of sight: told.js's line leaves it out */sec.dataset.fy=[...new Set(L.map(m=>'held:'+String(m.from).split('/')[0]))].join(' ');
 sec.append(h('p',{cls:'mh9s'},held.phase==='passed'?`Your agents have ${n===1?'it':'them'} since ${at}.`:held.phase==='refused'?`${C.list(ppl)} ${ppl.length===1?'was':'were'} told at ${at}. A refused message cannot be passed on later.`:G.length?[`Your agents have not seen ${G.length===1?'it':'them'}. ${ruleWords()} `,o.change?h('button',{cls:'lnk',on:o.change},'Change'):null]:'Nothing waits for you to pass it on.'));
 const ul=h('ul',{cls:'mh9l'});sec.append(ul);
 for(const g of G){const m=g.m,p=m.from_person,in1=isOn(g),ag=agentOf(m),to=C.list(g.list.map(toName));
  const label=[h('b',{},ag?`${p}\u2019s ${ag}`:p),h('span',{},` ${D.when(m.at)}, to `,h('span',{cls:'mto'},g.list.map((x,i,A)=>[i?(i===A.length-1?' and ':', '):null,h('span',{},toName(x))])))];
  const stop=done&&in1?(held.phase==='passed'?'through':'cut'):'held';
  const say=done&&!in1?'Still held.':!in1?'Left out of this. It stays held.':null;
  const txt=String(m.text).trim(),end=/[.!?]$/.test(txt)?'':'.';
  ul.append(row({k:g.k,who:p,line:p,strand:me(),holder:me(),label,stop,end:stop==='through'?'dot':'',faint:!in1&&!done||stop==='cut',say,weak:1,
   after:[h('q',{cls:'mh9q'},C.marked(m.text)),m.files?.length?h('small',{cls:'mh9f mono'},m.files.join(', ')):null],
   aria:`${ag?p+'\u2019s '+ag:p} to your ${to} at ${C.hm(m.at)}: ${txt}${end}${in1?'':' Left out.'}`,press:done||held.phase==='code'?null:()=>{for(const i of g.ids)in1?held.chosen.delete(i):held.chosen.add(i);C.redraw()}}))}
 const act=h('div',{cls:'mw9a mh9a'});sec.append(act);const all=n===G.length;
 if(!G.length&&!done)act.append(h('div',{cls:'row9 r0'},D.btn('Close',()=>o.close?.(),'k o')));
 else if(held.phase==='held'||held.phase==='limit'){const them=all&&n===2?'both':all?`all ${words(n)}`:words(n),pass=D.btn(n===1?'Pass it on':`Pass on ${them}`,passOn,'k'),ref=D.btn(n===1?'Refuse it':`Refuse ${them}`,()=>{held.phase='sure';C.redraw();requestAnimationFrame(()=>C.$('.mh9a .sure .k.o')?.focus())},'k o',{'data-k':'refuse'});if(!n){pass.disabled=true;ref.disabled=true;pass.classList.add('idle')}
  act.append(h('div',{cls:'row9 r0'},D.win(pass),ref));
  if(held.err)act.append(D.bad(held.err));
  act.append(h('p',{cls:'as'},all?(G.length>1?'Press one to leave it out.':''):`${cap(words(G.length-n))} left out ${G.length-n===1?'stays':'stay'} held.`))}
 else if(held.phase==='code'){const cd=heldCode(),pg=groupsOf(held.pendingList.filter(m=>held.pending.includes(m.id))).length;act.append(cd?D.wcode(cd.code,`It lists the ${pg===1?'message':words(pg)+' messages'}. Only that window passes ${pg===1?'it':'them'} on.`,()=>{D.hide('held9');held.phase='held';C.redraw()}):D.say('Asking Huddle\u2026','m'))}
 else if(held.phase==='sure'){const who=C.list(ppl),them=n===1?'it':all&&n===2?'both':`${all?'all ':''}${words(n)}`;act.append(D.sure(`Refuse ${them}?`,`${who} ${ppl.length===1?'is':'are'} told. Nothing of ${n===1?'it reaches':'them reaches'} your agents, and a refused message cannot be passed on later.`,`Refuse ${them}`,refuseAll,n===1?'Keep it':'Keep them',()=>{held.phase='held';C.redraw();requestAnimationFrame(()=>C.$('[data-k=refuse]')?.focus())}))}
 else{/* what was left out is still held: it can be passed on or refused from here, as before */
  const now=new Set((held.list||[]).map(m=>m.id)),rest=G.filter(g=>!isOn(g)&&g.ids.some(i=>now.has(i))),rids=rest.flatMap(g=>g.ids.filter(i=>now.has(i))),k=rest.length,them=k===1?'it':k===2?'both':`all ${words(k)}`;
  const again=()=>{held.done=null;held.chosen=new Set(rids);held.phase='held'};
  if(k)act.append(h('div',{cls:'row9 r0'},D.win(D.btn(k===1?'Pass it on':`Pass on ${them}`,()=>{again();passOn()},'k')),D.btn(k===1?'Refuse it':`Refuse ${them}`,()=>{again();held.phase='sure';C.redraw();requestAnimationFrame(()=>C.$('.mh9a .sure .k.o')?.focus())},'k o'),D.lnk('Close',()=>o.close?.())));
  else act.append(h('div',{cls:'row9 r0'},D.btn('Close',()=>o.close?.(),'k o')))}
 const motion=held.motion;held.motion=null;
 queueMicrotask(()=>heldDraw(sec,{phase:held.phase,motion}));
 if(window.ResizeObserver){let k0='';new ResizeObserver(e=>{const r=e[0].contentRect,k=Math.round(r.width)+'x'+Math.round(r.height);if(k0&&k!==k0)heldDraw(sec,{phase:held.phase});k0=k}).observe(sec)}
 /* the keyboard: to the heading when the list has come, to Close when it is done */
 /* the list is read again just after, and drawn again: for a moment each new drawing takes the keyboard back if it fell */
 const f=held.focus;if(f&&Date.now()<held.focusUntil&&(held.phase!=='code'))requestAnimationFrame(()=>{const a=document.activeElement,t=f==='close'?shut:h2;if(t.isConnected&&(!a||a===document.body||!a.isConnected||a===t)){const top=f==='head'&&a!==t&&D.narrow();t.focus({preventScroll:top});if(top)sec.scrollIntoView({block:'start'})}else if(t.isConnected)held.focus=null})
 return sec};
async function passOn(){const ids=[...held.chosen],list=held.list.filter(m=>held.chosen.has(m.id));held.err=null;
 try{const r=await API.held(true,ids.length===held.list.length?[]:ids);if(r.confirm){C.showCode('held9',r.confirm,r.said);/* another page of this computer may have passed on or refused some just now: the window lists what is still held */
   try{await loadHeld(true)}catch(e){}const now=new Set((held.list||[]).map(m=>m.id)),still=ids.filter(i=>now.has(i));held.phase='code';held.pending=still.length?still:ids;held.pendingList=still.length?held.list.slice():list;held.focus=null;C.redraw();requestAnimationFrame(()=>{const a=document.activeElement;if(!a||a===document.body||!a.isConnected)C.$('.mh9a .wc button')?.focus()})}
  else{held.phase='passed';held.done={ids,at:Date.now(),list:held.list.slice()};held.motion=1;held.focus='close';held.focusUntil=Date.now()+3000;C.refetch?.(100);C.redraw()}}
 catch(e){held.err=e.message;held.phase='held';C.redraw()}}
async function refuseAll(){const ids=[...held.chosen],list=held.list.slice(),n=groupsOf(list.filter(m=>held.chosen.has(m.id))).length;
 try{const r=await API.held(false,ids.length===held.list.length?[]:ids);held.phase='refused';held.done={ids:r.ids||ids,at:Date.now(),list};mark('here',r.ids||ids);held.focus='close';held.focusUntil=Date.now()+3000;C.say(`Refused ${words(n)}. ${n===1?'Its sender was':'Their senders were'} told.`);loadHeld(true);C.refetch?.(100);C.redraw()}
 catch(e){held.err=e.message;held.phase='held';C.redraw()}}
W.heldReset=()=>{held.phase='held';held.done=null};
/* Huddle's window answered (the page reads its state): passed on, or not, and the list read again */
W.heldConfirmed=st=>{if(held.phase!=='code')return;
 if(st.state==='confirmed'){const n=groupsOf(held.pendingList.filter(m=>held.pending.includes(m.id))).length;mark('passed',held.pending);held.phase='passed';held.done={ids:held.pending,at:Date.now(),list:held.pendingList};held.motion=1;held.focus='close';held.focusUntil=Date.now()+3000;C.say(`Passed on ${words(n)}.`)}
 else{held.phase='held';held.err=st.state==='unavailable'?(st.message||'Huddle could not open its window, so nothing was done.'):(held.pending?.length&&groupsOf(held.pendingList.filter(m=>held.pending.includes(m.id))).length===1?'The window was closed. It stays held.':'The window was closed. They stay held.')}
 loadHeld(true);C.refetch?.(100);C.redraw()};

/* Their lines come in from the left in their colours, each stops at a black bar (what waits for you), and your session's
   strand waits after it. Passed on: the bars lift and each line runs on into your strand. Refused: each line is cut. */
function heldDraw(sec,o){if(!sec.isConnected)return;sec.querySelector(':scope>svg.mw9g')?.remove();const box=sec.getBoundingClientRect(),Wd=box.width,S=W.S(Wd);
 sec.style.setProperty('--s',S+'px');
 const svg=sv('svg',{class:'mw9g','aria-hidden':'true',width:Wd,height:sec.offsetHeight}),back=sv('g',{}),front=sv('g',{});svg.append(back,front);
 [...sec.querySelectorAll('.mr9')].forEach((li,i)=>{const sl=li.querySelector('.mr9s'),y=topIn(sl,sec)+sl.offsetHeight/2;
  drawRow(back,front,li,{y,S,W:Wd,x0:0,LW:3,from:'left',motion:o.phase==='passed'&&o.motion?'send':null,i,mark:o.phase==='passed'&&o.motion});
  if(o.phase==='passed'&&o.motion&&li.dataset.stop==='through'&&!C.still.matches){const b=sv('rect',{x:S-26,y:y-11,width:6,height:22,rx:3,class:'mh9gone',style:'fill:var(--ink)'});b.style.setProperty('--d',(i*55)+'ms');front.append(b)}});
 sec.prepend(svg)}

/* ---------- where a message was written from: a session, a turn of it ---------- */
const sessOf=id=>(C.view()?.sessions||[]).find(x=>x.id===id);
function placeWords(pl){const s=sessOf(pl.session);if(!s)return'a session';const t=+pl.turn;return`${whose(s.person)} ${s.label||'session'}${t>0?`, the turn at ${C.hm(t)}`:''}`}
/* Open (or Join, a live session its host hosts) only where this person may already see that session: the page never
   offers a way in that their rights do not give; otherwise the words say which it was */
/* whether `who` may watch session s in full by its host's grant, as the project's people say it (the grant names the
   session, by name or id, or none: all of the host's sessions in the project) */
/* in the session now: their last joined/left mark on its strand is a join */
const inNow=(s,who)=>{let k=null;for(const m of s?.strand?.marks||[])if(m.person===who&&(m.kind==='joined'||m.kind==='left'))k=m;return k?.kind==='joined'?k:null};
const mayWatch=(s,who,grantor)=>(C.view()?.projects||[]).some(P=>(s.projects||[]).includes(P.name)&&P.people.find(q=>who?q.name===who:q.me)?.may?.some(m=>m.grantor===grantor&&m.right==='watch-full'&&(!m.session||m.session===s.label||m.session===s.id)));
/* in a live session now: this page streams it (the join view's own record may not be read yet) */
const inLive=id=>C.live?.(id)||HUD.screens.sess?.joined?.(id);
/* why a right can or cannot go to each person from here, in Huddle's words (access: words compared, why_not), read
   once a while; and on the other side, whether this person compared words with the host */
const ACC9={at:0,rows:null,busy:0};
const again9=()=>{if(!ACC9.again)ACC9.again=setTimeout(()=>{ACC9.again=0;C.redraw()},1600)};
function access9(p){/* someone it does not name yet (new in the team): read again soon */const known=ACC9.rows?.some(x=>x.person===p);if(!ACC9.busy&&Date.now()-ACC9.at>(known?8000:1500)){ACC9.busy=1;ACC9.at=Date.now();API.access().then(r=>{const k=JSON.stringify(r.people||[]);if(k!==JSON.stringify(ACC9.rows||[])){ACC9.rows=r.people||[];C.redraw()}},()=>{}).finally(()=>{ACC9.busy=0})}return(ACC9.rows||[]).find(x=>x.person===p)||null}
/* (a passkey confirms it where no window opens: passkey.js) */
const winNo=()=>HUD.state?.window&&HUD.state.window.ok===false&&!HUD.passkey?.ready();
/* Come and look: before it is sent, from one of your sessions to a person, whether they can already watch it, and if not
   the way to let them (the ordinary right, through Huddle's window), in the same place; where that cannot be done from
   here, exactly why and what to do, on which computer */
function letWatchLine(pl,p){const s=sessOf(pl.session);if(!s||s.person!==me()||s.end||p===me())return null;const live=s.hosted,nm=s.label||'it',key='letin:'+p+':'+s.id,c=D.code(key);
 const P=(C.view()?.projects||[]).find(P=>(s.projects||[]).includes(P.name)&&P.people.some(q=>q.name===p));
 if(mayWatch(s,p,me())){const j=live&&inNow(s,p);return h('span',{cls:'mw9l2 mw9lw'},j?`${p} is in it since ${C.hm(j.at)}.`:live?`${p} may watch it, so they can join it from what you write.`:`${p} may watch it, so they can follow it.`)}
 if(!P)return h('span',{cls:'mw9l2 mw9lw'},`${p} is not in ${(s.projects||[])[0]||'its project'}, so they cannot watch it: add them to the project first.`);
 if(c)return h('span',{cls:'mw9l2 mw9lw'},D.wcode(c.code,`It lets ${p} watch ${nm} in full, for an hour.`,()=>D.hide(key)));
 const a=access9(p),why=a?.why_not;const here=HUD.state?.machine||'this computer';
 if(why?.kind==='words')return h('span',{cls:'mw9l2 mw9lw'},`${p} cannot watch it yet. You can let them once you have compared words with ${p} here, on ${here}: together, by voice or in person. `,h('button',{cls:'lnk',on:()=>HUD.nav.place('team',{who:p})},`Compare words with ${p}`));
 if(why)return h('span',{cls:'mw9l2 mw9lw'},`${p} cannot watch it yet: ${String(why.words||'').replace(/^./,x=>x.toLowerCase())}`);
 if(winNo())return h('span',{cls:'mw9l2 mw9lw'},`${p} cannot watch it yet, and you cannot let them from here: Huddle cannot open its window on ${here}, where ${nm} runs. What you write still reaches ${p}.`);
 return h('span',{cls:'mw9l2 mw9lw'},live?`${p} cannot join it until you let them watch it. `:`${p} cannot follow it until you let them watch it. `,D.lnk(`Let ${p} watch it`,()=>D.ask(key,API.grant(p,'watch-full',P.name,60,s.id)).then(()=>C.refetch?.(100)),{'data-k':key}))}
function placeOpen(pl,from,p){if(!pl?.session)return null;const s=sessOf(pl.session);
 /* (one of another day, or one this person may not see: the page cannot tell which) */if(!s)return h('small',{cls:'mx9p'},`It points to a session this page does not show.`);
 const t=+pl.turn,label=`${whose(s.person)} ${s.label||'session'}${t>0?`, the turn at ${C.hm(t)}`:''}`,host=s.person,live=s.hosted&&!s.end;
 /* about a live session the reader hosts, from someone who may not watch it yet: the one answer there is, letting them
    watch that session in full (Huddle's window), where the asking stands
    (also one that runs in a terminal, not live: watching it, they follow it, and join it once it goes live) */
 if(p&&host===me()&&!s.end&&p!==me()){const P=(C.view()?.projects||[]).find(P=>(s.projects||[]).includes(P.name)&&P.people.some(q=>q.name===p)),key='letin:'+p+':'+s.id,c=D.code(key);
  if(mayWatch(s,p,me())){const j=live&&inNow(s,p);return h('small',{cls:'mx9p'},j?`About your ${s.label||'session'}. ${p} joined it at ${C.hm(j.at)}.`:live?`About your ${s.label||'session'}. ${p} may watch it, so they can join it.`:`About your ${s.label||'session'}. ${p} may watch it.`)}
  if(P)return h('div',{cls:'mx9p'},h('small',{},live?`About your ${s.label||'session'}, live now. ${p} cannot join it until you let them.`:`About your ${s.label||'session'}. ${p} cannot follow it until you let them watch it.`),c?D.wcode(c.code,`It names ${p} and ${s.label||'this session'}, for an hour.`,()=>D.hide(key)):D.row(D.win(D.btn(live?`Let ${p} join`:`Let ${p} watch it`,()=>D.ask(key,API.grant(p,'watch-full',P.name,60,s.id)).then(()=>C.refetch?.(100)),'k s o',{'data-letin':1}))))}
 /* about a live session of theirs, written by you: whether you may join it now */
 if(from==='You'&&live&&host!==me()){if(!mayWatch(s,null,host))return h('small',{cls:'mx9p'},`About ${label}. ${host} has not let you watch it yet.`);
  if(inLive(s.id))return h('small',{cls:'mx9p'},`About ${label}. You are in it. `,h('button',{cls:'lnk',on:()=>HUD.nav.session(s.id)},'Open'));
  return h('small',{cls:'mx9p'},`About ${label}. ${host} lets you watch it now. `,h('button',{cls:'lnk',on:()=>HUD.nav.join(host,s.label||s.id)},'Join'))}
 const join=live&&host!==me()&&mayWatch(s,null,host)&&!inLive(s.id);
 /* from its host, about a live session of theirs this person may not watch yet: never an Open that leads to a door; the
    one next step that works from here (compare words with them, or ask to be let in), said before anything is pressed */
 if(live&&host!==me()&&host===p&&!mayWatch(s,null,host)&&!inLive(s.id)){const a=access9(host),proj=(s.projects||[])[0];
  if(a&&a.words!=='verified')return h('small',{cls:'mx9p'},`About ${label}, live now. ${host} can let you join it once you two have compared words. `,h('button',{cls:'lnk',on:()=>HUD.nav.place('team',{who:host})},`Compare words with ${host}`));
  return h('small',{cls:'mx9p'},`About ${label}, live now. ${host} has not let you watch it yet. `,h('button',{cls:'lnk',on:()=>HUD.invited?HUD.invited.askAct(host,s,proj):W.toPerson(host,proj,`Can I join ${s.label||'it'}?`,{session:s.id,ask:true})},HUD.invited?.asked(s.id)?'Add a note':`Ask ${host} to let you in`))}
 return h('small',{cls:'mx9p'},`It points to ${label}. `,h('button',{cls:'lnk',on:()=>join?HUD.nav.join(host,s.label||s.id):HUD.nav.session(s.id,t>0?t:null)},join?'Join':'Open'))}

/* ---------- what two people wrote to each other: one exchange, both sides, on the person's place ---------- */
/* Each message hangs on its writer's colour (the left rule, as a message quoted in Answer). Under each of yours, how
   far it went, drawn as the panel draws it: your line runs to their Huddle page and its mark says where it is (a ring:
   on their computer; a dot: seen; the answer's mark: answered; short, with a ring, their strand a hair: it waits here
   for their computer). What they wrote that you have not seen has Answer and Seen. */
const BT={};
function loadBetween(p){const b=BT[p]||(BT[p]={at:0,key:'',data :null,loading:null});if(b.loading||Date.now()-b.at<4000)return b;
 b.loading=API.writeBetween(p).then(r=>{b.at=Date.now();b.loading=null;b.err=null;const k=JSON.stringify(r.messages||[]);if(k!==b.key){b.key=k;b.data=r;C.redraw()}}).catch(e=>{b.at=Date.now();b.loading=null;if(!b.data){b.err=e.message;C.redraw()}});return b}
W.betweenAgain=p=>{if(BT[p])BT[p].at=0};
/* drawn lately: read again while it shows, so that what the other computer of yours did (seen, answered) shows here */
setInterval(()=>{if(document.visibilityState!=='visible')return;for(const[p,b]of Object.entries(BT))if(Date.now()-(b.drawn||0)<6000)loadBetween(p)},4000);
/* a page of this person's drew these, which were written to them and not yet seen: their writer hears it once */
const SHOWNTOLD=new Set();let shownT=0;W.toldShown=ids=>told(ids);
function told(ids){if(document.visibilityState!=='visible')return;const n=ids.filter(i=>i&&!SHOWNTOLD.has(i));if(!n.length)return;n.forEach(i=>SHOWNTOLD.add(i));
 clearTimeout(shownT);shownT=setTimeout(()=>{const all=[...SHOWNTOLD].filter(i=>!SHOWNTOLD.sent?.has(i));SHOWNTOLD.sent=SHOWNTOLD.sent||new Set();all.forEach(i=>SHOWNTOLD.sent.add(i));if(all.length)API.writeShown(all.slice(0,100)).catch(()=>{all.forEach(i=>{SHOWNTOLD.delete(i);SHOWNTOLD.sent.delete(i)})})},600)}
/* opened from a wait ("Read what you and alice wrote"): the panel goes to the exchange, the message that waits in view */
let FOCUSBT=null;W.focusBetween=(p,msg)=>{FOCUSBT={p,msg:msg||null,at:Date.now()}};
const fromWords=(m,p)=>{if(m.by_my_agent){const s=sessOf(m.from_session),box=String(m.from).split('@')[0].split('/')[1];return[h('b',{},`Your ${AG(s?.agent||'claude-code')}`),` in ${s?.label||box}`]}
 if(m.dir==='sent'){const to=String(m.to).split('@')[0].split('/')[1];return to&&to!=='terminal'?[h('b',{},'You'),` to ${p}’s ${AG(sessOf(m.to_session)?.agent||'claude-code')} in ${sessOf(m.to_session)?.label||to}`]:[h('b',{},'You')]}
 if(m.by_person)return[h('b',{},p)];const s=sessOf(m.from_session);return[h('b',{},`${p}’s ${AG(s?.agent||'claude-code')}`),` in ${s?.label||m.agent_session}`]};
function reachOf(m,p,M=[]){const t=C.hm(m.stage_at||m.at),to=String(m.to).split('@')[0].split('/')[1],mach=String(m.to).split('@')[1]||'';
 if(m.by_my_agent&&m.stage==='rejected')return{stop:'cut',say:`Refused by ${p} at ${t}: ${p} refuses messages from your agents. You can still write to ${p}.`};
 if(!m.sent_here&&!m.by_my_agent){const on=String(m.from).split('@')[1];return{stop:'off',say:on?`Written on ${on}: how far it went shows there.`:'Written on another computer of yours: how far it went shows there.'}}
 if(to&&to!=='terminal'){const ag=AG(sessOf(m.to_session)?.agent||'claude-code');
  return m.stage==='handed_to_agent'||m.stage==='replied'?{stop:'through',end:'dot',say:`${p}’s ${ag} has it since ${t}.`}:m.stage==='rejected'?{stop:'cut',say:(m.stage_at||0)>(m.at||0)+1500?`${p} said not now at ${t}. ${ag} did not get it.`:`${p} refused it at ${t}.`}:m.stage==='held'?{stop:'held',say:`Shown to ${p} at ${t}. ${p}’s ${ag} gets it only if ${p} gives it.`}:m.stage==='queued'?{stop:'away',hair:1,say:`Waits here for ${mach||'their computer'}. It goes when it is back.`}:{stop:'through',end:'ring',say:`On ${p}’s computer since ${t}.`}}
 /* answered: the newest answer, and how many there are (answered on two computers is two answers) */
 const ans=M.filter(x=>x.dir!=='sent'&&x.reply_to===m.id).sort((a,b)=>a.at-b.at);
 if(ans.length)return{stop:'through',end:'ans',say:ans.length>1?`${p} answered ${words(ans.length)} times, the newest at ${C.hm(ans.at(-1).at)}.`:`${p} answered at ${C.hm(ans[0].at)}.`};
 const x=pageStage(m.stage,t,p,mach);if(x)return x;
 switch(m.stage){
  case'held':return{stop:'held',say:`Shown to ${p} at ${t}.`};
  case'rejected':return{stop:'cut',say:`${p}’s computer refused it at ${t}.`};
  case'expired':return{stop:'cut',say:`${mach||'Their computer'} was away for a day, so it was not given.`};
  default:{const c=(ui.to?.people||[]).find(x=>x.person===p)?.computers?.find(x=>x.machine===mach);
   return{stop:'away',hair:1,say:(A=>`Waits here: ${A.away} It goes ${A.back}.`)(awayOf(p,c?.last_seen))}}}}
/* the line under one of yours: from your rule, as far as it went, to their strand */
function reachLine(r,p){const svg=sv('svg',{class:'mx9g','aria-hidden':'true',height:22});const draw=()=>{if(!svg.isConnected)return;const Wd=svg.parentNode.getBoundingClientRect().width+19,S=Math.round(Math.max(120,Math.min(Wd-90,Wd*.62))),y=11,c=col(me()),them=col(p);
  svg.setAttribute('width',Wd);svg.replaceChildren();if(r.stop==='off')return;
  const X={through:S,held:S-24,away:Math.max(46,S*.4),cut:30}[r.stop]??S;
  svg.append(r.hair?D.fibre(`M${S+8} ${y}H${Wd}`,them,1.6):sv('path',{d:HUD.clock.ribbon([{x:S,y,w:6},{x:Wd,y,w:6}]),style:`fill:${them}`}));
  if(r.hair)svg.append(D.ring(S+4,y,them,3.6));
  const ln=D.fibre(`M2.5 0C2.5 ${y-4} 6 ${y} 14 ${y}H${X}`,c,2.4);if(r.stop==='cut')ln.style.strokeLinecap='butt';svg.append(ln);
  if(r.stop==='through'){if(r.end==='dot')svg.append(sv('circle',{cx:S,cy:y,r:4.6,style:`fill:${c};stroke:var(--bg);stroke-width:2.2`}));
   else if(r.end==='ans'){svg.append(sv('circle',{cx:S,cy:y,r:8.2,style:`fill:var(--bg);stroke:${c};stroke-width:2.2`}),sv('circle',{cx:S,cy:y,r:4.4,style:`fill:${them}`}))}
   else svg.append(D.ring(S,y,c,4.8))}
  else if(r.stop==='held')svg.append(sv('rect',{x:X-2,y:y-11,width:6,height:22,rx:3,style:`fill:${them}`}));
  else if(r.stop==='away')svg.append(D.ring(X+4.4,y,c,4.4));
  else if(r.stop==='cut')svg.append(sv('path',{d:`M${X} ${y-8}V${y+8}`,style:'stroke:var(--ink);stroke-width:2.4'}))};
 requestAnimationFrame(draw);if(window.ResizeObserver)requestAnimationFrame(()=>svg.parentNode&&new ResizeObserver(draw).observe(svg.parentNode));return svg}
const SHOWN={};
W.between=(p,o={})=>{const b=loadBetween(p),M=b.data?.messages||[],out=[];b.drawn=Date.now();
 /* what waits for this person changed (seen or answered on another computer of theirs): read the exchange again now */
 const wk=(C.view()?.shown||[]).filter(m=>String(m.from).split('/')[0]===p).map(m=>m.id).join();if(b.wk!==wk){b.wk=wk;b.at=0;loadBetween(p)}
 /* the exchange goes on where it stands: to them, on their Huddle page */
 const more=()=>D.row(D.lnk(`Write to ${p}`,()=>{W.writeTo(p,{where:'team'});HUD.screens.team?.openWrite?.()}));
 const h3=h('h3',{tabindex:-1,id:'mx9h'},`You and ${p}`);out.push(h3);
 if(!b.data){out.push(D.say(b.err?`Huddle could not read what you and ${p} wrote: ${b.err}`:'Reading what you wrote to each other…','m'));return out}
 if(!M.length){out.push(D.say(`Nothing yet. What you write to ${p} shows on ${p}’s Huddle page, on each of their computers, and stays here with the answer.`,'m'),more());return out}
 const all=SHOWN[p]||!!(FOCUSBT?.p===p&&FOCUSBT.msg&&M.slice(-6).every(x=>x.id!==FOCUSBT.msg)&&M.some(x=>x.id===FOCUSBT.msg)),L=all?M:M.slice(-6),ol=h('ol',{cls:'mx9','aria-label':`What you and ${p} wrote`});
 if(M.length>6)out.push(h('p',{cls:'mx9e'},h('button',{cls:'lnk','aria-expanded':String(!!all),on:()=>{SHOWN[p]=!all;C.redraw()}},all?'Only the last six':`${cap(words(M.length-6))} earlier`)));
 /* what they wrote that you have not seen: Answer and Seen once, on the newest of it */
 /* (what they answered an agent of yours went to that agent: nothing for you to answer or see) */
 const agIds=new Set(M.filter(x=>x.by_my_agent).map(x=>x.id)),forAg=x=>x.dir!=='sent'&&agIds.has(x.reply_to);
 const lastTheirs=[...M].reverse().find(x=>x.dir!=='sent'&&!forAg(x));
 const replyOf=m=>{const s=sessOf(m.from_session),agent=!m.by_person;return{id:m.id,person:p,agent:agent?(s?.agent||'claude-code'):null,session:s?.label||m.agent_session||'terminal',machine:String(m.from).split('@')[1]||'',at:m.at,text:m.text,screen:false,wait:1}};
 const lastUnseen=[...M].reverse().find(x=>x.dir!=='sent'&&!forAg(x)&&x.stage!=='replied'&&!x.seen_at&&!seenNow.has(x.id));
 const toAgent=new Map(M.filter(x=>x.by_my_agent).map(x=>[x.id,x]));let wantLi=null;
 /* what of theirs it shows that you have not seen: read in view, it is seen (the watcher, seenInView) */
 const unseen0=new Set(L.filter(x=>x.dir!=='sent'&&!forAg(x)&&x.stage!=='replied'&&!x.seen_at&&!seenNow.has(x.id)).map(x=>x.id));
 for(const m of L){const mine=m.dir==='sent',li=h('li',{cls:mine?'me':null,'data-m':m.id,'data-seen':unseen0.has(m.id)?m.id:null,'data-seen-by':unseen0.has(m.id)?p:null});li.style.setProperty('--who',col(mine?me():p));
  /* their answer to an agent of yours went back to that agent */
  const ag=!mine&&toAgent.get(m.reply_to),agS=ag&&sessOf(ag.from_session);
  li.append(h('small',{},...fromWords(m,p),ag?` to your ${AG(agS?.agent||'claude-code')} in ${agS?.label||String(ag.from).split('/')[1]}`:'',`, ${D.when(m.at)}`),h('p',{},C.marked(m.text)));
  if(m.files?.length)li.append(h('small',{cls:'mono'},m.files.join(', ')));
  const pl=placeOpen(m.place,mine?'You':p,mine?null:p);if(pl)li.append(pl);
  if(ag)li.append(h('span',{cls:'mx9w'},m.stage==='waiting'?`It waits for your ${AG(agS?.agent||'claude-code')} to read it.`:`Your ${AG(agS?.agent||'claude-code')} has it.`));
  else if(mine){const r=reachOf(m,p,M);li.append(r.stop==='off'?'':h('div',{cls:'mx9r'},reachLine(r,p)),h('span',{cls:'mx9w'+(r.stop==='cut'?' mg':'')},r.say))}
  /* answered: when, and on which computer of yours when not this one */
  else if(m.stage==='replied'||M.some(x=>x.dir==='sent'&&x.reply_to===m.id)){const a=[...M].reverse().find(x=>x.dir==='sent'&&x.reply_to===m.id),on=a&&!a.sent_here&&String(a.from).split('@')[1];li.append(h('span',{cls:'mx9w'},a?`You answered at ${C.hm(a.at)}${on?` on ${on}`:''}.`:'You answered it.'))}
  else if(m.seen_at||seenNow.has(m.id))li.append(h('span',{cls:'mx9w'},`Seen at ${C.hm(m.seen_at||Date.now())}. `,m===lastTheirs&&o.answer?h('button',{cls:'lnk',on:()=>o.answer(replyOf(m))},'Answer'):null));
  else if(m!==lastUnseen){li.append(h('span',{cls:'mx9w wf'},'Not seen yet.'));told([m.id])}
  /* the one that waits: Answer outlined (the page's one filled button is elsewhere), Seen a word */
  /* (drawn here in full: by Huddle's key, so the header's line of what waits does not say it again) */
  else{const reply=replyOf(m);told([m.id]);wantLi=li;li.dataset.fy='shown:'+m.id;
   li.append(h('div',{cls:'row9 r0'},D.btn('Answer',()=>o.answer?.(reply),'k s o'),h('button',{cls:'lnk mx9seen',on:async()=>{seenNow.add(m.id);C.redraw();try{await API.seen(m.id);W.betweenAgain(p);C.refetch?.(100)}catch(e){seenNow.delete(m.id);C.say(e.message);C.redraw()}}},'Seen')))}
  ol.append(li)}
 out.push(ol,more());
 /* the whole exchange in front of this person is read: what it shows of theirs is seen, on both sides (Answer stays on the
    last of it), by the one watcher of what is read in view (seenInView), also what comes in while it is open */
 /* (the panel is drawn again as what it reads comes in: the keyboard is put back on each drawing, for a moment) */
 if(FOCUSBT?.p===p&&Date.now()-FOCUSBT.at<2500&&b.data){/* a message asked for by its id (a found one): that message, in the middle of the view */const hit=FOCUSBT.msg&&[...ol.querySelectorAll('li[data-m]')].find(x=>x.dataset.m===FOCUSBT.msg);if(hit){FOCUSBT=null;setTimeout(()=>{if(!hit.isConnected)return;hit.tabIndex=-1;hit.classList.add('mx9hit');hit.focus({preventScroll:true});hit.scrollIntoView({block:'center'})},80);return out}const li=wantLi;setTimeout(()=>{if(!h3.isConnected)return;h3.focus({preventScroll:true});h3.scrollIntoView({block:'start'});if(li?.isConnected){const r=li.getBoundingClientRect(),sc=h3.closest('#side9,#side,.tm-side')||document.scrollingElement;if(r.bottom>innerHeight)li.scrollIntoView({block:'end'})}},80)}
 return out};

/* ---------- what waits for this person: on Team, and above the day ---------- */
/* a message on their screen, or written to their own page: the page's wait with the text quoted, Answer and Seen */
const seenNow=new Set(),WHOLE=new Set();
/* a wait that goes once answered or seen hands the keyboard on to the wait that takes its place, else the one above it,
   never to whatever stands below the waits */
function nextWait(b){const w=b?.closest?.('.tm-wait,.en,[data-fy]');const box=w?.parentElement;if(!box)return;const i=[...box.children].indexOf(w),sel=box.id?'#'+CSS.escape(box.id):box.className?'.'+[...box.classList].map(c=>CSS.escape(c)).join('.'):null;
 let n=0;const put=()=>{const now=sel&&document.querySelector(sel)||box;if(!now.isConnected){if(++n<6)requestAnimationFrame(put);return}const ks=[...now.children].filter(e=>!seenNow.has(e.dataset?.shown));const t=ks[Math.min(i,ks.length-1)];const f=t&&[...t.querySelectorAll('button:not([disabled])')].find(x=>x.offsetParent);if(f)f.focus({preventScroll:true});else if(++n<6)requestAnimationFrame(put)};
 requestAnimationFrame(put)}
/* held messages, one written to several of your sessions at once as one (as in the held panel) */
const heldAs=H=>{const G=[];for(const w of[...H].sort((x,y)=>x.at-y.at)){const g=G.find(g=>g.from===w.from&&g.ws[0].text===w.text&&Math.abs(g.at-w.at)<5000&&!g.ws.some(x=>x.session===w.session));if(g)g.ws.push(w);else G.push({from:w.from,at:w.at,ws:[w]})}return G};
/* one held message, as the prototype's moment 7 draws it; xs: the same words to several sessions of yours, one answer */
function heldWait(xs,o){const x=xs[0],ids=xs.map(v=>v.id);const[who,rest='']=String(x.from).split('@')[0].split('/'),byPerson=rest==='terminal'||!rest,S=C.view()?.sessions||[],to=xs.map(v=>S.find(q=>q.id===v.session)),ags=[...new Set(to.map(s=>C.agentName(s?.agent||'claude-code')||'agent'))],ag=ags.length===1?ags[0]:'agents',names=[...new Set(to.map(s=>s?.label).filter(Boolean))],all=xs.length===1?ag:xs.length===2?'both':`all ${words(xs.length)}`;
 const by=byPerson?who:`${who}\u2019s ${senderAg(x.from)}`,key='give:'+x.id,c=D.code(key);
 const give=async()=>{const r=await D.ask(key,API.held(true,ids));if(r.ok&&!r.confirm){ids.forEach(i=>MEM.passed.add(i));C.say(r.said||`Given to ${xs.length===1?'your '+ag:all}.`);C.refetch?.(100)}C.redraw()};
 const notNow=async()=>{const r=await D.ask('notnow:'+x.id,API.held(false,ids));if(r.ok){C.say(`Not now. ${who} is told.`);C.refetch?.(100)}};
 const reply={id:x.id,person:who,agent:byPerson?null:'claude-code',session:rest||'terminal',machine:String(x.from).split('@')[1]||'',at:x.at,text:x.text,screen:false,wait:1};
 const w=h('div',{cls:'tm-wait mt9 hw9','data-fy':'held:'+who},h('p',{},`${by} wrote to your ${ag}${names.length?' in '+C.list(names):''}, ${D.when(x.at)}.`),h('q',{},C.marked(x.text)),
  ...(outOf(who)?[h('div',{cls:'row9 r0 qa9'},h('button',{cls:'lnk',on:async()=>{const r=await D.ask('notnow:'+x.id,API.held(false,ids));if(r.ok){C.say('Set aside.');C.refetch?.(100)}}},'Set it aside')),
   h('small',{cls:'hw9n'},`${who} is no longer in the team, so it cannot be given or answered. Your ${ag} has not seen it.`)]:[
  c?h('small',{cls:'cw9'},`Type ${c.code} into the window Huddle opened. Once you do, this page gives with one press while it is open.`):null,
  h('div',{cls:'row9 r0 qa9'},D.win(D.btn(`Give it to ${all}`,give,'k s')),HUD.kit.ib('pen',`Answer ${who}`,()=>o.answer(reply),{key:'hw:answer:'+x.id,cls:'q'}),HUD.kit.ib('clock','Not now',notNow,{key:'hw:later:'+x.id,cls:'q'})),
  h('small',{cls:'hw9n'},xs.length===1?`${ag} gets it only if you give it.`:'They get it only if you give it.')]));
 w.style.setProperty('--who',col(who));return w}
/* the one-word answers and their keys */
const QUICK=[['y','yes'],['l','later'],['n','no']];
async function quickAnswer(m,p,word,earlier=[]){const ids=[m.id,...earlier.map(x=>x.id)];ids.forEach(i=>seenNow.add(i));C.redraw();
 try{const r=await API.writeSend([],word,{reply:m.id});const x=r?.recipients?.[0];if(x?.state==='refused'){ids.forEach(i=>seenNow.delete(i));C.say(`Not sent: ${x.note||'refused'}`);C.redraw();return}
  QA.set(m.id,{p,word,at:Date.now()});for(const i of earlier.map(x=>x.id))await API.seen(i).catch(()=>{});C.say(`You answered ${p}: ${word}`);W.betweenAgain(p);C.refetch?.(100)}
 catch(e){ids.forEach(i=>seenNow.delete(i));C.say(e.message);C.redraw()}}
/* what this page answered in a word, said where the wait stood for a while: You answered bob: yes */
const QA=new Map;W.quickAnswered=()=>{const now=Date.now();for(const[k,v]of QA)if(now-v.at>10*MIN)QA.delete(k);return[...QA.values()]};
function shownWait(m,o,earlier=[]){told([m.id]);const p=String(m.from).split('/')[0],box=String(m.from).split('/')[1]?.split('@')[0]||'terminal',agent=box!=='terminal';
 const s=(C.view()?.sessions||[]).find(x=>x.id===m.from_session);const ag=agent?C.agentName(s?.agent||'claude-code'):null;
 const ask=HUD.told?.waits.find(t=>t.kind==='asks'&&t.key==='shown:'+m.id);const lead=agent?`${p}\u2019s ${ag} in ${s?.label||box} ${m.answers||m.reply_to?'answered':'wrote to'} you, ${D.when(m.at)}.`:m.answers||m.reply_to?`${p} answered you, ${D.when(m.at)}.`:ask?`${p} asks to join ${ask.label||'your session'}, ${D.when(m.at)}.`/* as the notification says (foryou.rs) */:`${p} wrote to you, ${D.when(m.at)}.`/* one wording with the notification, asked to be shown on the screen or not */;
 const reply={id:m.id,person:p,agent:agent?(s?.agent||'claude-code'):null,session:s?.label||box,machine:String(m.from).split('@')[1]||'',at:m.at,text:m.text,screen:m.why==='screen',wait:1};
 /* a long one is cut at about four lines, so that the day stays on the first screen; the rest is a press away */
 const long=String(m.text||'').length>260||String(m.text||'').split('\n').length>4,whole=WHOLE.has(m.id);
 const quick=!(m.answers||m.reply_to);
 const w=h('div',{cls:'tm-wait mt9','data-shown':m.id},h('p',{},lead),m.answers?.text?h('small',{cls:'mt9a'},`To your \u201c${String(m.answers.text).replace(/\s+/g,' ').slice(0,90)}${String(m.answers.text).length>90?'\u2026':''}\u201d`):null,h('q',{cls:long&&!whole?'mt9c':null},C.marked(m.text)),
  long?h('p',{cls:'mt9m'},h('button',{cls:'lnk','aria-expanded':String(whole),on:()=>{whole?WHOLE.delete(m.id):WHOLE.add(m.id);C.redraw()}},whole?'Less':'Read all of it')):null,
  m.files?.length?h('small',{cls:'mt9f mono'},m.files.join(', ')):null,placeOpen(m.place,p,p),
  /* one word answers it (moment 7): yes, later, no, sent at once as the answer, by a press or its key while the wait
     has the keyboard; Answer writes more. Only for what a person or agent wrote, not for an answer to you */
  quick&&!ask?h('div',{cls:'row9 r0 qa9'},...QUICK.map(([k,word])=>D.btn(cap(word),()=>quickAnswer(m,p,word,earlier),'k s o',{title:`Answer ${word} (key ${k})`})),HUD.kit.ib('pen','Answer',()=>o.answer(reply),{key:'wt:ans:'+m.id,cls:'q'}),HUD.kit.ib('ok',earlier.length?'Seen, all of them':'Seen',async e=>{const ids=[m.id,...earlier.map(x=>x.id)];ids.forEach(i=>seenNow.add(i));nextWait(e?.currentTarget);C.redraw();try{for(const i of ids)await API.seen(i);W.betweenAgain(p);C.refetch?.(100)}catch(e){ids.forEach(i=>seenNow.delete(i));C.say(e.message);C.redraw()}},{key:'wt:seen:'+m.id,cls:'q'})):
  h('div',{cls:'row9 r0'},D.btn('Answer',()=>o.answer(reply),'k s'),D.btn(earlier.length?'Seen, all of them':'Seen',async e=>{const ids=[m.id,...earlier.map(x=>x.id)];ids.forEach(i=>seenNow.add(i));nextWait(e?.currentTarget);C.redraw();try{for(const i of ids)await API.seen(i);W.betweenAgain(p);C.refetch?.(100)}catch(e){ids.forEach(i=>seenNow.delete(i));C.say(e.message);C.redraw()}},'k s o')));
 /* letting them in is the answer the asking waits for: it leads the row, filled; Answer and Seen follow, outlined */
 const li=w.querySelector('[data-letin]');if(li){const row=w.querySelector(':scope>.row9'),hold=li.closest('.row9');row.querySelectorAll('button').forEach(b=>b.className='k s o');li.className='k s';row.prepend(li.closest('.nw9b')||li);hold.remove()}
 if(quick&&!ask)w.addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.altKey||/INPUT|TEXTAREA/.test(e.target.tagName))return;const q=QUICK.find(([k])=>k===e.key.toLowerCase());if(q){e.preventDefault();quickAnswer(m,p,q[1],earlier)}});
 w.style.setProperty('--who',col(p));return w}
/* on the project day: what someone wrote to you about one of your live sessions (Can I join it?) waits at that session's
   row, as it waits on Team, in the day's own form (who, the words, what to do); seen or answered in either place, it is
   gone from both */
W.asked=()=>{const V=C.view()||{};return(V.shown||[]).filter(m=>{const s=m.place?.session&&sessOf(m.place.session);return m.place?.ask&&s&&s.person===me()&&!s.end&&!seenNow.has(m.id)&&(String(m.from).split('/')[1]||'terminal').split('@')[0]==='terminal'}).map(m=>({...m,kind:'asked',session:m.place.session}))};
/* comparing words from an ask (W.askedWait): the twelve words and both computers' keys, They all match through Huddle's
   window; then the access is read again until it says verified, and the ask offers to let them in */
const CMPA=new Map;
function cmpStep(p){const st=CMPA.get(p),key='cmpask:'+p,c=D.code(key);
 if(c)return h('span',{cls:'cw9'},`Type ${c.code} into the window Huddle opened`);
 if(st?.K)return h('div',{cls:'cmp9'},h('span',{},`Compare words with ${p}, by voice or in person.`),...D.wordsBlock(st.K,p),
  h('span',{cls:'two'},D.win(D.btn('They all match',async()=>{const r=await D.ask(key,API.compare(p,st.K.digest));if(r?.ok)cmpWait(p)},'k s')),D.btn('They do not',()=>{st.bad=true;C.redraw()},'k s o'),h('button',{cls:'lnk',on:()=>{CMPA.delete(p);C.redraw()}},'Later')),
  st.bad?h('span',{cls:'cmp9w'},`Then someone may be in the team as ${p}. Tell ${p} another way, and let no one in until you know.`):null);
 return h('span',{},`${p} cannot join it until you let them watch it, and you two have not compared words yet. First compare them; then let ${p} watch it.`,
  h('span',{cls:'two'},D.btn(`Compare words with ${p}`,async()=>{try{CMPA.set(p,{K:await API.keys(p)});C.redraw()}catch(e){C.say(e.message)}},'k s')))}
function cmpWait(p){let n=0;const t=setInterval(()=>{ACC9.at=0;const a=access9(p);if(a?.words==='verified'||++n>200){clearInterval(t);CMPA.delete(p);C.redraw()}},1500)}
W.askedWait=(m,proj)=>{/* drawn on the day: shown on this page, and its writer hears so */told([m.id]);const p=String(m.from).split('/')[0],s=sessOf(m.session),P=(C.view()?.projects||[]).find(P=>(s?.projects||[]).includes(P.name)&&P.people.some(q=>q.name===p)),key='letin:'+p+':'+m.session,c=D.code(key),may=s&&mayWatch(s,p,me());
 const reply={id:m.id,person:p,agent:null,session:'terminal',machine:String(m.from).split('@')[1]||'',at:m.at,text:m.text,screen:false,wait:1};
 const answer=D.btn('Answer',()=>W.start({reply,where:'project',proj}),may||!P?'k s':'k s o');
 /* (as Team and the line of what waits name it: an ask while they may not watch it; a session not live is followed, not joined) */const live=!!s?.hosted,a9=!may&&P?access9(p):null,unv=!!a9&&a9.words!=='verified',/* not read yet whether the words were compared: letting them in is offered once it is known */unk=!may&&!!P&&!a9;if(unk)again9();
 return[h('b',{},`${p} ${!may&&P?'asks to join':'wrote to you'}, ${D.when(m.at)}`),h('q',{},C.marked(m.text)),
  /* words never compared: letting them in would be refused, so the ask says the first step from the start, and the
     words are compared here, in the ask; once they match the let-in step is the button (CMPA) */
  unv?cmpStep(p):
  c?h('span',{cls:'cw9'},`Type ${c.code} into the window Huddle opened`):may?h('span',{},(j=>j&&live?`${p} joined it at ${C.hm(j.at)}.`:live?`${p} may watch it, so they can join it.`:`${p} may watch it.`)(inNow(s,p))):P?h('span',{},live?`${p} cannot join it until you let them.`:`${p} cannot follow it until you let them watch it.`):null,
  /* an ask to join stays until it is answered: Let them watch it, or Not now (which marks it seen); Answer writes back */
  (()=>{const ask9=!may&&!!P,seen9=D.btn(ask9?'Not now':'Seen',async()=>{seenNow.add(m.id);C.redraw();try{await API.seen(m.id);W.betweenAgain(p);C.refetch?.(100)}catch(e){seenNow.delete(m.id);C.say(e.message);C.redraw()}},'k s o');
   return h('span',{cls:'two'},!unv&&!unk&&!c&&ask9?D.win(D.btn(live?`Let ${p} join`:`Let ${p} watch it`,()=>D.ask(key,API.grant(p,'watch-full',P.name,60,s.id)).then(()=>C.refetch?.(100)),'k s')):null,ask9&&!unv?seen9:null,answer,ask9&&!unv?null:seen9)})()]};
/* someone asks to join a live session of this person's: Let them watch it, for the line of what waits on every screen
   (told.js), with the code of Huddle's window in its place once asked; nothing where they may watch it already */
/* a request this person answered (Allow or Refuse in Huddle's window): one line where it stood, the receipt that it was
   answered, from this computer's own record of approvals (it stays through a reload); the newest of the day only */
const ANS={at:0,rows:[],busy:0,gone:new Set};
function answered(){const V=C.view()||{},now=Date.now(),ws=new Set((V.waiting||[]).filter(w=>w.kind==='approval').map(w=>w.id));
 /* one that waited a moment ago and waits no more: read the record now, not at the next look */
 const left=[...ANS.gone].some(id=>!ws.has(id)&&!ANS.rows.some(r=>r.id===id));for(const id of ws)ANS.gone.add(id);
 if(!ANS.busy&&(left||now-ANS.at>30000)){ANS.busy=1;ANS.at=now;const d=new Date();d.setHours(0,0,0,0);
  API.approvalsSince(d.getTime()).then(r=>{const rows=(r?.rows||[]).filter(x=>x.by===me()&&x.answered_at);const k=JSON.stringify(rows.map(x=>x.id)),was=JSON.stringify(ANS.rows.map(x=>x.id));ANS.rows=rows;for(const x of rows)ANS.gone.delete(x.id);if(k!==was)C.redraw()},()=>{}).finally(()=>{ANS.busy=0})}
 return ANS.rows}
W.answeredLine=sid=>{if(!sid)return null;const V=C.view()||{},rows=answered();if((V.waiting||[]).some(w=>w.kind==='approval'&&w.session===sid))return null;
 const r=rows.filter(x=>x.session===sid).sort((a,b)=>a.answered_at-b.answered_at).at(-1);if(!r)return null;
 const cmd=String(r.summary||'').replace(/^\$\s+/,'');
 return h('p',{cls:'did9 blk','data-at':r.answered_at},`You ${r.answer==='allowed'?'allowed':'refused'} it at ${C.hm(r.answered_at)}${r.note?`: ${r.note}`:'.'}`,cmd?C.cmdAll(cmd):null)};
W.letIn=(p,sid)=>{const s=sessOf(sid);if(!s||mayWatch(s,p,me()))return null;const P=(C.view()?.projects||[]).find(P=>(s.projects||[]).includes(P.name)&&P.people.some(q=>q.name===p));if(!P)return null;
 /* words never compared: letting them in would be refused; the first step instead, done in the ask on the day */
 {const a=access9(p);/* (not read yet: offered once it is known) */if(!a){again9();return null}if(a.words!=='verified')return h('button',{cls:'lnk',on:async()=>{try{CMPA.set(p,{K:await API.keys(p)})}catch(e){C.say(e.message)}if(HUD.nav.project)HUD.nav.project(P.name);else C.redraw()}},`Compare words with ${p}`)}
 const key='letin:'+p+':'+sid,c=D.code(key);if(c)return h('span',{cls:'cw9','data-k':key},`Type ${c.code} into the window`,h('span',{cls:'w9l'},' Huddle opened'));
 return D.win(D.lnk(s.hosted&&!s.end?`Let ${p} join`:`Let ${p} watch it`,()=>D.ask(key,API.grant(p,'watch-full',P.name,60,s.id)).then(()=>C.refetch?.(100)),{'data-k':key}))};
/* held messages refused by a program on this computer, or by another page: a trace the person sees */
async function loadRefused(){if(Date.now()-held.refusedAt<15000)return;held.refusedAt=Date.now();try{const r=await API.refused(Date.now()-7*86400000);const rows=(r.rows||[]).filter(x=>x.by==='program'||x.by==='page_unseen'||x.by==='other_page');
  const key=JSON.stringify(rows.map(x=>x.id));if(key!==JSON.stringify((held.refused||[]).map(x=>x.id))){held.refused=rows;C.redraw()}}catch(e){}}
/* What this page refused itself, and the traces the person said they saw: kept while the page is open, never in the
   browser's storage (the page keeps nothing there). A trace that comes back after a reload says "another Huddle page"
   truthfully: that page is gone, and only the person knows it was theirs. */
const MEM={here:new Set(),seen:new Set(),passed:new Set()},stored=k=>MEM[k],dismissed=()=>MEM.seen;
function mark(k,ids){for(const i of ids)MEM[k].add(i)}
function refusedWaits(){const seen=dismissed(),here=stored('here'),rows=(held.refused||[]).filter(r=>!seen.has(r.id)&&!(r.by==='other_page'&&here.has(r.id)));if(!rows.length)return[];
 /* DECISIONS 12: no false alarm. Refusals made on another Huddle page of this computer (often the person's own, before a
    reload) or by a program here are one quiet grey line for all of them, true and findable, away once read: never a
    black wait. Reading them shows each, who wrote it and when, and what refused it. */
 const M=groupsOf(rows.map(x=>({...x,files:[]}))),n=M.length,ppl=[...new Set(rows.map(r=>r.from_person))],ts=[...new Set(M.map(({m})=>C.hm(m.at)))],open=held.program.has('all');
 const byP=rows.every(r=>r.by!=='other_page'),how=byP?'A program here':'You or a program here',from=ppl.length<=3?C.list(ppl):'teammates';
 const said=`${how} refused ${n===1?'a held message':words(n)+' held messages'} from ${from}, ${ts.length<=3?C.list(ts):'the first at '+ts[0]}. `;
 const where=r=>r.by==='other_page'?'on another Huddle page of this computer':r.by==='page_unseen'?'by a program using a Huddle page that nobody opened':'by a program on this computer, not on a Huddle page';
 const w=h('div',{cls:'mt9q','data-quiet':'1'},h('p',{},said,h('button',{cls:'lnk','aria-expanded':String(open),on:()=>{if(open){held.program.delete('all');mark('seen',rows.map(x=>x.id))}else held.program.add('all');C.redraw()}},open?'Done':n===1?'Read it':'Read them')),
  open?h('ul',{cls:'mt9l'},M.map(({m:x,list})=>h('li',{},h('small',{},`${x.from_person} to your ${C.list(list.map(toName))}, ${C.hm(x.at)}, refused ${where(x)}. ${x.from_person} was told.`),x.text?h('q',{},C.marked(x.text)):h('small',{},'Its words are no longer kept.')))):null);
 return[w]}
/* The waits the Team page shows from this lane: messages on this person's screen, all that is held, refusals by a
   program. `o.answer(reply)` opens the answer; `o.held()` opens the held panel. */
W.waits=(o)=>{loadRefused();const V=C.view()||{},out=[];
 /* what one writer wrote to you that you have not seen is one wait: the newest, with how many more wait under it, which
    open where you and they wrote to each other (on Team, their place) */
 /* while a person's own panel is open, what they wrote waits there, not here too */
 const G=new Map;for(const m of(V.shown||[]).filter(m=>!seenNow.has(m.id)&&String(m.from).split('/')[0]!==o.personOpen&&!(o.answerOpen&&ui.mode==='answer'&&ui.reply?.id===m.id))){const k=m.why==='screen'?m.id:String(m.from).split('@')[0];if(!G.has(k))G.set(k,[]);G.get(k).push(m)}
 /* a person's own words first, then what agents wrote; the newest first in each */
 const byPerson=g=>/\/terminal$/.test(String(g[0].from).split('@')[0])?0:1;
 const GS=[...G.values()].map(g=>g.sort((a,b)=>a.at-b.at)).sort((a,b)=>byPerson(a)-byPerson(b)||b.at(-1).at-a.at(-1).at);
 for(const g of GS){const m=g.at(-1),w=shownWait(m,o,g.slice(0,-1));
  w.dataset.fy=g.map(x=>'shown:'+x.id).join(' ');
  const n=g.length-1,p=String(m.from).split('/')[0];if(n&&o.person)w.querySelector('.row9').before(h('p',{cls:'mt9m'},`${cap(words(n))} earlier ${n===1?'waits':'wait'} too. `,h('button',{cls:'lnk',on:()=>{W.focusBetween(p);o.person(p)}},`Read what you and ${p} wrote`)));
  out.push(w)}
 for(const a of W.quickAnswered())out.push(h('p',{cls:'mt9m qa9d'},`You answered ${a.p}: ${a.word}`));
 const H=(V.waiting||[]).filter(w=>w.kind==='held');
 /* up to three held messages each wait on their own (moment 7): who wrote to which agent of yours, the words, Give it
    to Claude (once in Huddle's window from this page, then one press while it is open), Answer them, Not now */
 const HG=heldAs(H);if(HG.length&&HG.length<=3&&!o.heldOpen){for(const g of[...HG].sort((a,b)=>b.at-a.at))out.push(heldWait(g.ws,o));H.length=0}
 if(H.length>1&&!o.heldOpen){
  const old=Math.min(...H.map(w=>w.at)),ppl=[...new Set(H.map(w=>String(w.from).split('/')[0]))],byAg=H.every(w=>!/\/terminal(@|$)/.test(String(w.from)));
  /* each writer as they wrote: "bob's agent" for one message of one agent of theirs, "bob's agents" for more */
  const agOf=p=>{const mine=HG.filter(g=>String(g.from).split('/')[0]===p),ks=[...new Set(mine.map(g=>senderAg(g.from)))],one=new Set(mine.map(g=>String(g.from).split('@')[0])).size===1;return ks.length===1&&ks[0]!=='agent'?`${p}\u2019s ${ks[0]}`:p+(one?'\u2019s agent':'\u2019s agents')};
  const from=ppl.length<=3?(byAg?C.list(ppl.map(agOf)):C.list(ppl)):(byAg?'teammates\u2019 agents':'teammates');
  const ss=new Map((V.sessions||[]).map(s=>[s.id,s.label||s.id]));
  const from1=byAg&&ppl.length===1?agOf(ppl[0]):from;
  const t=HG.length===1?`${from1} wrote to your ${C.list([...new Set(HG[0].ws.map(w=>ss.get(w.session)||'session'))])} at ${D.when(HG[0].at)}. It is held for you.`:`${cap(words(HG.length))} messages from ${from} are held for you, the oldest since ${D.when(old)}.`;
  out.push(h('div',{cls:'tm-wait','data-fy':ppl.map(p=>'held:'+p).join(' ')},h('p',{},t),D.btn(G.length===1?'Read it':'Read them',o.held,'k s')))}
 /* a message that waits in a session of yours for your agent to read it (it reads it at its next pause): said here
    too, so a message to your agent is known on Team as well as on the day; one line for all of them */
 {const mine=new Map((V.sessions||[]).filter(x=>x.person===C.me()&&(x.live||x.end==null)).map(x=>[x.id,x]));
  const Q=(V.messages||[]).filter(m=>m.dir==='received'&&m.stage==='waiting'&&mine.has(m.to_session)&&!seenNow.has('q:'+m.id)&&!MEM.passed.has(m.id)&&!m.seen_at/* passed on by this person, on any page: they read it to do so *//* passed on by this person here a moment ago: they know, it does not come back as a new wait */);
  if(Q.length){const m=Q[Q.length-1],s=mine.get(m.to_session),[who]=String(m.from||'').split('/'),ag=C.agentName(s.agent)||'agent';
   const by=/\/terminal(@|$)/.test(String(m.from))?who:`${who}\u2019s ${senderAg(m.from,m.from_session)}`;const t=Q.length===1?`${by} wrote to your ${ag} in ${s.label||'session'} at ${C.hm(m.at)}. It waits there for its next pause.`:`${cap(words(Q.length))} messages wait for your agents to read them, the last from ${who} at ${C.hm(m.at)}.`;
   out.push(h('div',{cls:'tm-wait'},h('p',{},t),h('div',{cls:'row9 r0'},D.btn('Look at it',()=>HUD.nav.session(s.id),'k s'),D.btn('Seen',()=>{for(const x of Q)seenNow.add('q:'+x.id);C.redraw()},'k s o'))))}}
 out.push(...refusedWaits());return out};
/* the messages held for one session of yours, as moment 7 draws them in that session's column (page.js) */
W.heldFor=(sid,o)=>heldAs((C.view()?.waiting||[]).filter(w=>w.kind==='held'&&w.session===sid)).map(g=>heldWait(g.ws,o));
W.heldCount=()=>(C.view()?.waiting||[]).filter(w=>w.kind==='held').length;

/* ---------- on the project's day ---------- */
/* While Write is open the day dims the strands of sessions that would not get it. After sending, the message arrives
   the page's way: the day's own weave draws it (a thread from where it was written onto the end of each session that
   has it, with what happened there), so nothing is drawn twice. */
function clearDim(){document.querySelectorAll('#cv .sess.mw9dim').forEach(e=>e.classList.remove('mw9dim'));C.$('#mw9arr')?.remove()}
const sessFor=s=>{const V=C.view()?.sessions||[];return s.session&&V.find(v=>v.id===s.activity)||V.find(v=>v.person===s.person&&(v.label===s.name||v.id===s.name))||null};
W.after=(P,V,g)=>{const who=C.$('#who',V);if(!P.loose&&P.people?.some(q=>!q.me))ahead(P.name);
 /* the person first: beside each name, writing to them, on their own Huddle page (whatever runs or not) */
 if(who)for(const li of who.querySelectorAll(':scope>li')){const n=li.querySelector('button[data-w]')?.dataset.w;if(!n||li.querySelector('.mw9p'))continue;
  li.append(h('button',{cls:'lnk mw9p','aria-label':`Write to ${n}, on ${n}’s Huddle page`,title:`Write to ${n}`,on:()=>W.toPerson(n,P.name,'')},'Write'))}
 /* then, second: to the sessions that run in the project */
 if(who&&!P.loose&&P.people?.some(q=>!q.me)&&!who.querySelector('.mw9go')){/* only where someone else is in the project */const open=ui.open==='project'&&ui.how!=='pages'&&C.side()?.w9;who.append(h('li',{cls:'mw9go'},HUD.kit.act('msg','Write',()=>ui.open==='project'&&ui.how!=='pages'&&C.side()?.w9?C.closeSide():W.start({where:'project',proj:P.name}),{key:'hd:write',label:`Write to the sessions in ${P.name}`,more:String(!!open)})))}
 if(!C.side()?.w9){if(ui.open==='project')ui.open=null;return}
 const cv=C.$('#cv',V);if(!cv)return;const L=ui.phase==='sent'?(ui.sentList||[]):offered().filter(s=>ui.chosen.has(s.session)),ids=new Set(L.map(sessFor).filter(Boolean).map(v=>v.id));
 for(const e of cv.querySelectorAll(':scope>section.sess'))e.classList.toggle('mw9dim',!ids.has(e.dataset.s));};


/* How a live Claude Code asks before it acts, under the box, where Claude Code itself has it: an icon and its words;
   pressed, the four ways open over it. Tighter works at once; looser is confirmed in Huddle's window, whose code stands
   in the same place. The element is kept per session, so that a draw neither shuts it nor takes the keyboard. */
W.MODES=[['plan','see','plans before it acts','Changes nothing until you agree to its plan.'],['default','msg','asks before edits and commands','You answer each request your settings do not allow.'],['acceptEdits','pen','edits files without asking','It still asks before commands.'],['auto','run','decides itself what to ask','Claude Code judges each call and stops only at risky ones.']];
const MM=new Map;
/* the control itself: `at` the way it is in now, `choose(way)` what a press does (a promise of whether it waits for Huddle's window) */
W.modeBox=(id,ag,at,choose,anew,MO=W.MODES)=>{const cur=MO.find(m=>m[0]===at)||['','msg',at+' mode',''],key='mode:'+id,cd=C.CODES.get(key);
 /* `anew`: a screen that draws itself whole each time: open stays open, and the keyboard goes to the twin of what it was on */const was=anew&&MM.get(id),fk=was?.k9||null;if(was){document.removeEventListener('pointerdown',was.away,true);MM.delete(id)}
 let b=MM.get(id);if(!b){MM.set(id,b={open:false,wait:null});b.el=h('div',{cls:'md9'});b.btn=h('button',{cls:'md9b','aria-haspopup':'true','aria-expanded':'false','data-k':'mode:'+id,on:()=>set(!b.open,true)});b.list=h('div',{cls:'md9l',role:'radiogroup','aria-label':MO.label||`How ${ag} asks`});b.code=h('span',{cls:'md9c',role:'status'});b.el.append(b.btn,b.code,b.list);/* what in it has the keyboard (a screen may have taken it out before this is asked) */b.el.addEventListener('focusin',e=>{b.k9=e.target.dataset.k});b.el.addEventListener('focusout',()=>queueMicrotask(()=>{if(b.el.isConnected&&!b.el.contains(document.activeElement))b.k9=null}));
  const set=(on,foc)=>{if(b.open===on)return;b.open=on;/* over it, or under it where there is no room above */if(on)b.el.classList.toggle('dn9',b.btn.isConnected?(r=>{const up=r.top-72,dn=innerHeight-r.bottom,n=b.list.offsetHeight+14;return n>up&&dn>up})(b.btn.getBoundingClientRect()):!!was?.el.classList.contains('dn9'));b.el.classList.toggle('open',on);b.btn.setAttribute('aria-expanded',String(on));if(on){b.fill();requestAnimationFrame(()=>foc&&(b.list.querySelector('[aria-checked=true]')||b.list.firstChild)?.focus({preventScroll:true}));document.addEventListener('pointerdown',b.away,true)}else{document.removeEventListener('pointerdown',b.away,true);if(foc)b.btn.focus({preventScroll:true})}};
  b.away=e=>{if(!b.el.contains(e.target))set(false)};b.set=set;
  b.fill=()=>{const had=b.list.contains(document.activeElement)?document.activeElement.dataset.m:null;b.list.replaceChildren(...b.MO.map(([v,ic,w,sub,say])=>h('button',{role:'radio','aria-checked':String(v===b.at),tabindex:v===b.at?'0':'-1','data-m':v,'data-k':`mode:${id}:${v}`,on:()=>pick(v)},HUD.kit.icon(ic),h('span',{},h('b',{},say||w[0].toUpperCase()+w.slice(1)),h('small',{},sub)))));if(had)b.list.querySelector(`[data-m=${had}]`)?.focus({preventScroll:true})};
  const pick=async v=>{set(false,true);if(v===b.at)return;b.wait=v;b.show();if(await b.choose(v)===false){b.wait=null;b.show()}};
  b.list.addEventListener('keydown',e=>{const L=[...b.list.children],i=L.indexOf(document.activeElement),d=/^Arrow(Down|Right)$/.test(e.key)?1:/^Arrow(Up|Left)$/.test(e.key)?-1:0;if(d){e.preventDefault();L[(i+d+L.length)%L.length].focus()}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();set(false,true)}else if(e.key==='Tab')set(false)});
  b.show=()=>{const c=C.CODES.get(key),m=(b.wait&&!c&&b.MO.find(x=>x[0]===b.wait))||b.cur,k=b.ag+m[1]+m[2]+(b.wait&&!c?1:0);if(b.k!==k){b.k=k;b.btn.replaceChildren(HUD.kit.icon(m[1]),h('span',{},`${b.ag} ${m[2]}`),h('i',{cls:'cv9','aria-hidden':'true'}));b.btn.classList.toggle('wt',!!(b.wait&&!c))}
   const ck=c?c.code:'';if(b.ck!==ck){b.ck=ck;b.code.replaceChildren(...(c?['Type ',h('strong',{cls:'mono','aria-label':'Code '+c.code.split('').join(' ')},c.code),' into the window Huddle opened.']:[]));b.el.classList.toggle('cd',!!c)}}}
 b.ag=ag;b.cur=cur;b.MO=MO;b.choose=choose;if(b.at!==at){b.at=at;b.wait=null;if(b.open)b.fill()}/* the window was closed without a yes */if(!cd&&b.had)b.wait=null;b.had=!!cd;b.show();if(was?.open)b.set(true);b.k9=fk;if(fk)requestAnimationFrame(()=>{const a=document.activeElement;/* (or on the one drawn before, set aside until this one is in) */if(b.el.isConnected&&!b.el.contains(a)&&(a===document.body||a.dataset?.k===fk))b.el.querySelector(`[data-k="${CSS.escape(fk)}"]`)?.focus({preventScroll:true})});if(anew)return b.el;
 /* drawn again: the keyboard stays where it was in it */
 const f=b.el.contains(document.activeElement)?document.activeElement:null;if(f)queueMicrotask(()=>{if(f.isConnected&&document.activeElement!==f)f.focus({preventScroll:true})});return b.el};
W.mode=S=>{const sid=S.sid;return W.modeBox(sid,C.agentName(S.agent),S.info?.mode||'default',async mode=>{try{const r=await API.act(sid,{act:'mode',mode});if(r.confirm)C.showCode('mode:'+sid,r.confirm,r.said);else C.say(r.said)}catch(e){C.alert9(e.message);return false}})};

/* The box under the drawing of a session of one's own that is not live: what is written there goes to its agent as a
   message, as Write does, and stands in the drawing at once. The same place and the same keys as a live session's box,
   so that a session's page is one page whether it is live or not. When its agent reads it is said beside it. The element
   is kept per session: a draw never takes the words, the caret or the keyboard. */
const MB=new Map;
W.box=(S,ended)=>{const s=S?.s;if(!s||S.live||S.over||ended||s.box||!(s.mine||s.person===me())||!s.online&&s.online!==undefined||['shell','cli','person'].includes(S.agent))return null;
 let b=MB.get(S.sid);if(!b){MB.set(S.sid,b={sid:S.sid,to:null,at:0,busy:false,said:'',err:''});
  const ag=C.agentName(S.agent),ta=b.ta=h('textarea',{id:'mbox9',maxlength:20000,rows:1,placeholder:`Write to this ${ag}`,'aria-label':`Write to this ${ag}`,'aria-describedby':'mhow9'}),
   go=b.go=HUD.kit.go(`Send to ${ag}`,()=>sendBox(b),{key:'sendm9:'+S.sid,live:1,keys:(/Mac/.test(navigator.platform)?'Cmd':'Ctrl')+' Enter'});go.id='send';
  b.how=h('span',{cls:'key mhow9',id:'mhow9'});b.no=h('p',{cls:'bad',role:'alert',hidden:true});
  b.el=h('div',{cls:'nowc',id:'mail9'},h('label',{for:'mbox9'},'You'),ta,h('div',{cls:'act'},b.how,go),b.no);
  const fit=b.fit=()=>{ta.style.height='0';ta.style.height=ta.scrollHeight+ta.offsetHeight-ta.clientHeight+'px';go.classList.toggle('idle',!ta.value.trim());go.classList.toggle('on',!!ta.value.trim())};
  ta.oninput=()=>{if(b.said){b.said='';how(b)}b.no.hidden=true;fit()};
  ta.onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();sendBox(b)}if(e.key!=='Escape')e.stopPropagation();else ta.blur()};requestAnimationFrame(fit)}
 b.el.style.setProperty('--mine',C.col(me()));if(Date.now()-b.at>15000)asks(b);return b.el};
const how=b=>{const t=b.said||b.will||'';if(b.how.textContent!==t)b.how.textContent=t};
/* which session it is to a message, and when its agent reads one: asked as the page opens, and again now and then */
async function asks(b){b.at=Date.now();try{await loadTo();const s=(ui.to?.sessions||[]).find(x=>x.activity===b.sid);b.to=s||null;if(!s){b.will='Huddle cannot reach its agent now.';how(b);return}const w=(await API.writeCheck([{kind:'session',session:s.session}],{})).recipients?.[0]||{};b.will=w.words||before0(s,w).say||'';how(b)}catch(e){}}
async function sendBox(b){const t=b.ta.value.trim();if(!t){b.ta.focus();return}if(b.busy)return;b.busy=true;const no=m=>{b.no.textContent=m;b.no.hidden=false};
 try{if(!b.to){ui.toAt=0;await asks(b)}if(!b.to){no('Not sent: Huddle cannot reach its agent now. What you wrote is still here.');return}
  const x=(await API.writeSend([{kind:'session',session:b.to.session}],t,{})).recipients?.[0]||{};
  if(x.state==='refused'){no('Not sent: '+(x.note||'Huddle refused it.'));return}
  if(b.ta.value.trim()===t)b.ta.value='';b.no.hidden=true;b.said=`Sent at ${C.hm(Date.now())}.${b.will?' '+b.will:''}`;how(b);b.fit();C.say(b.said);C.refetch?.(50)}
 catch(e){no(e.message&&!/fetch|network|Failed|does not answer/i.test(e.message)?e.message:'Huddle on this computer did not answer. Nothing was sent; what you wrote is still here.')}finally{b.busy=false}}

/* From a session's page: Write on its project, with only that session chosen. */
W.writeIt=async(id,proj,only)=>{await loadTo();const v=(C.view()?.sessions||[]).find(x=>x.id===id),s=(ui.to?.sessions||[]).find(x=>x.activity===id)||v&&(ui.to?.sessions||[]).find(x=>x.person===v.person&&x.name===v.label);if(!s){C.say('Huddle cannot reach that session now.');return false}ui.touched=false;const o={where:'project',proj:proj||ui.proj,how:'one:'+s.session,one:s.session};if(only)W.open(o);else W.start(o);return true};
/* Open Write: where it opens (the project's panel, or Team's), with the choice made. */
W.start=o=>{W.open(o);if(o.where==='team')HUD.screens.team?.openWrite?.();else C.openSide({w9:1})};
setInterval(()=>{if(ui.open&&document.visibilityState==='visible'&&ui.phase==='draft'){loadTo(true).then(()=>{ui.checkKey='';settle()})}},10000);
}
