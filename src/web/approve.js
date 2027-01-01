/* Approving with the one who knows (DESIGN.md moment 8; docs/page.md, "Approving with the one who knows").
   - The handed way: a host lets one named teammate answer the deletes, commits and pushes Claude asks to run in one
     live session (Huddle's window, once; taking it back is at once). Such a request then waits for that teammate, not
     the host: the host sees who answers it, with Deny; the teammate sees it in black with the command whole, the prompt
     it came from and the turn so far (their Huddle's word), with Open the window (only the window allows) and Deny
     with a word; anyone else in the session sees it in grey. Who answered shows where the request stood.
   - The plain way (a guest tells the host "it is fine" at a request that waits for the host) is drawn by `fine`, and
     only when both Huddles can carry it: until then the guest reads what they read before.
   Text from people and agents is shown as text, never as markup. */
'use strict';
{
const C=HUD.core,A=HUD.api,h=(...a)=>C.h(...a);
const RULES='deletes, commits and pushes';
/* what Huddle says of a session, by its id: who answers its risky calls, and what led to the requests asked of this person */
const ST=new Map();
async function load(sid){try{const r=await A.approveState(sid);const was=JSON.stringify(ST.get(sid)?.d??null);ST.set(sid,{d:r,at:Date.now()});if(JSON.stringify(r)!==was)C.redraw()}catch(e){}}
/* the session in view is asked again every two seconds while the page is in front: a window answered elsewhere, or a right that ended, shows without waiting for the next draw */
let LAST=null;setInterval(()=>{if(LAST&&!document.hidden&&C.live(LAST))load(LAST)},2000);
function state(sid,fresh){LAST=sid;const s=ST.get(sid);if(!s||fresh||Date.now()-s.at>3000){ST.set(sid,{d:s?.d??null,at:Date.now()});load(sid)}return ST.get(sid)?.d||null}
const lnk=(t,on,x={})=>h('button',{cls:'lnk',on,...x},t);
const btn=(t,on,cls='k o s',x={})=>h('button',{cls,on,...x},t);
const ofWho=(e,p)=>{e.style.setProperty('--who',C.col(p));return e};
let busy=false;
async function hand(S,to){if(busy)return;busy=true;try{const r=await A.hand(S.sid,to);if(r.confirm)C.showCode(S.sid,r.confirm,r.said,{hand:to});else if(r.said)C.say(r.said)}catch(e){C.alert9(e.message)}finally{busy=false;state(S.sid,true)}}
async function unhand(S){if(busy)return;busy=true;try{const r=await A.unhand(S.sid);C.say(r.said||'Taken back.')}catch(e){C.alert9(e.message)}finally{busy=false;state(S.sid,true);C.redraw()}}
async function openWin(S,id){try{const r=await A.viewAct({act:'approval',id});if(r.confirm)C.showCode(S.sid,r.confirm,r.said,{approval:id});else if(r.said)C.say(r.said)}catch(e){C.alert9(e.message)}}
const NOTE=new Map();
async function refuse(S,id){try{const r=await A.refuse(id,(NOTE.get(id)||'').trim());C.say(r.said||'Refused.');NOTE.delete(id);C.refetch?.(200)}catch(e){C.alert9(e.message)}}

HUD.approve={
 /* for the band at a person's row (page.js): who answers now, who is asked for in Huddle's window, and the two changes */
 handed(S){const d=state(S.sid),cd=C.CODES.get(S.sid);return{to:d?.hand?.to||null,wait:cd?.hand||null}},
 hand:(S,p)=>hand(S,p),unhand:S=>unhand(S),
 /* the host's live session, under its people: hand the answering of risky calls to one guest, or take it back */
 /* who answered the last request a teammate was let answer, where it stood, for ten minutes: "alice allowed it at 17:20" */
 last(S){const it=S.L?.items||[];for(let i=it.length-1;i>=0;i--){const e=it[i].event;if(e?.e!=='gate_settled')continue;if(!e.by||Date.now()-it[i].at>600000)return null;const g=it.slice(0,i).reverse().find(x=>x.event?.e==='gate'&&x.event.request===e.request)?.event;const who=e.by===C.me()?'You':e.by;
  return h('p',{cls:'did9 blk ap9d'},`${who} ${e.outcome==='approved'?'allowed':'did not allow'} it at ${C.hm(it[i].at)}.`,g?h('span',{cls:'mono all9'},String(g.shown||'')):null)}return null},
 todo(S,o){if(!S.live)return[];const done=HUD.approve.last(S);if(!o.me)return done?[done]:[];const d=state(S.sid),cd=C.CODES.get(S.sid);const out=[];
  if(done)out.push(done);
  if(cd?.hand)out.push(h('div',{cls:'cw9b ap9c',role:'status'},h('strong',{cls:'mono'},cd.code),h('p',{},`Enter this code in Huddle\u2019s confirmation dialog. ${cd.hand} will then approve ${RULES} that Claude requests here.`)));
  const band9=!!S.info?.together;
  if(d?.hand&&band9&&(S.info?.writers||[]).some(w=>w.person===d.hand.to))return out;
  if(d?.hand){const p=d.hand.to;out.push(ofWho(h('div',{cls:'q ap9h'},h('p',{},`${p} approves ${RULES} that ${S.ag} requests here until this session ends or ${C.hm(d.hand.until)}. You can still deny any request yourself.`),h('div',{},HUD.kit.act('back','Revoke',()=>unhand(S),{key:'ap9u:'+S.sid}))),p));return out}
  if(cd?.hand)return out;
  /* the window closed without a yes: said here, where it was asked and where its code stood */if(C.ANSWERED?.get(S.sid)?.hand){const no=C.winNoEl(S.sid);if(no)out.push(no)}
  const guests=(S.info?.people||[]).filter(q=>q.name!==S.host&&q.connected!==false).map(q=>q.name).filter(p=>!band9||(S.info?.older||[]).includes(p)/* (the others: the band at their row) */).slice(0,2);
  if(guests.length)out.push(h('div',{cls:'ap9l'},...guests.map(p=>HUD.kit.act('hand',`Let ${p} approve`,()=>hand(S,p),{key:`ap9h:${S.sid}:${p}`,tip:`${p} approves ${RULES} that Claude requests here`}))));
  return out},
 /* a request the host let a teammate answer (Event::Gate of a handed session): null for one this does not draw */
 gate(S,q,o){const who=q.who,all=q.all||[who];if(!all.includes(who))return null;const d=state(S.sid);
  const cmd=()=>h('div',{cls:'cmd mono ap9cmd',tabindex:0,'aria-label':'The whole request'},C.units9?C.units9(String(q.cmd||'')):String(q.cmd||''));
  /* a rule of the project asks them, the host handed nothing over: page.js draws it, with how long it waits */if(o.me&&!q.handed)return null;
  if(o.me){/* the host: who answers it, and Deny, which is always there */
   /* drawn as the drawing (8b): in black, as the request it is, with Deny, which is always there; taking the right back stays under the people once it is answered */
   return h('section',{id:'stop',cls:'stop ap9a ap9g','aria-label':`Request for ${who} to approve`},h('h3',{},`Waiting for ${who} to approve.`),cmd(),h('div',{cls:'btns ap9b'},btn('Deny',()=>o.act({act:'answer',request:q.id,hash:'',answer:{decision:'deny',message:''}}),'k o',{id:'no'})),h('p',{cls:'also'},`You delegated approvals in ${S.L?.label||S.s?.label||'this session'} to ${who} until the session ends. You can still deny this request yourself.`))}
  if(!all.includes(C.me()))return null;
  /* the one asked: in black, with what led to it, as the host's Huddle says; only the window allows */
  const ask=(C.view()?.waiting||[]).find(w=>w.kind==='approval'&&w.session===S.sid)||(C.view()?.waiting||[]).find(w=>w.kind==='approval'&&String(w.from).startsWith(S.host+'/'));
  const ctx=ask?(d?.asks||[]).find(a=>a.id===ask.id):null;const turn=S.turns.at(-1),own=turn?.by===C.me();
  const cd=C.CODES.get(S.sid),win=ask&&cd?.approval===ask.id;
  const nt=h('input',{cls:'f9 sm ap9n','aria-label':`Optional note for ${S.host}`,placeholder:`Optional note for ${S.host} if denying`,maxlength:500});if(ask){nt.value=NOTE.get(ask.id)||'';nt.oninput=()=>NOTE.set(ask.id,nt.value);nt.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')refuse(S,ask.id)}}
  const left=q.deadline?Math.max(0,Math.round((q.deadline-Date.now())/60000)):0;
  /* data-fy: shown here, so the line of what waits (told.js) does not say it a second time */
  return h('section',{id:'stop',cls:'stop ap9a','aria-label':'Approval request for you',...(ask?{'data-fy':`approval:${ask.id}`}:{})},
   h('h3',{},`${S.host}\u2019s ${S.ag} wants to run this (${own?'your':(turn?.by||S.host)+'\u2019s'} turn)`),cmd(),
   /* one paragraph, as drawn: whose prompt it came from, then what the turn did before it */
   ctx?.prompt||ctx?.so_far?.length?h('p',{cls:'ln1'},[ctx?.prompt?`Prompt: ${ctx.prompt} (${own?'yours':turn?.by||S.host})`:null,ctx?.so_far?.length?`Turn so far: ${ctx.so_far.join(', ')}.`:null].filter(Boolean).join(' ')):null,
   ctx?.reason?h('p',{cls:'ln1'},`${S.ag}\u2019s reason: ${ctx.reason}`):null,
   win?h('div',{cls:'cw9b',role:'status'},h('strong',{cls:'mono'},cd.code),h('p',{},`Enter this code in Huddle\u2019s confirmation dialog. It shows the full command and triggering prompt. Any note you add is sent to ${S.host}.`)):null,
   ask&&C.ANSWERED?.get(S.sid)?.approval===ask.id?C.winNoEl(S.sid):null,/* (the window closed without an answer: said here, where it was asked) */
   win?null:ask?h('div',{cls:'btns ap9b'},btn('Open dialog',()=>openWin(S,ask.id),'k',{id:'yes'}),btn('Deny',()=>refuse(S,ask.id),'k o',{id:'no'})):h('p',{cls:'inherit'},'Waiting for the request to reach your machine\u2026'),
   ask&&!win?nt:null,
   h('p',{cls:'also'},left>=1?`Auto-denies in ${left} minute${left===1?'':'s'} if unanswered.`:'Auto-denies shortly if unanswered.'))},
 /* who answered a handed request, for the line where it stood (a GateSettled the session's stream kept) */
 said(g){if(!g?.by)return null;return g.outcome==='approved'?`${g.by===C.me()?'You':g.by} approved it.`:`${g.by===C.me()?'You':g.by} denied it.`}
};
}
