'use strict';
/* The plain way of approving with the one who knows (DESIGN of working together, moment 8; src/daemon/fine.rs).
   - A guest, at a request that waits for the host in the live session: "Tell bob it is fine", "Tell bob to deny",
     and a word for bob if they like. It gives no right: bob still answers alone. Once said, the guest reads what
     they said instead. An older Huddle on bob's computer is named plainly and nothing is sent.
   - The host, at the same request: "alice says: fine, I asked for it.", the quiet lines the session's stream
     carries (notices of kind `fine`) since the request came.
   page.js hands both over with one call each (`at` for the guest's line, `said` for the host's box). The strip
   carries the guest's side as a wait of kind `fine`, drawn here, never in the column or the header (room.js).
   Words are text, never markup. */
{
const C=HUD.core,h=(...a)=>C.h(...a);const F={};HUD.fine=F;
F.is=w=>w?.kind==='fine';
/* what this person writes for the host: in memory only, by the request */
const draft=new Map;
const strip=()=>HUD.room?.strip||null;
const wait=id=>(strip()?.waits||[]).find(w=>F.is(w)&&w.id===id)||null;
let busy=false;
async function tell(id,fine,input){if(busy)return;busy=true;const was=draft.get(id)||'';try{const r=await HUD.room.act({act:'tell_fine',request:id,fine,words:(draft.get(id)||'').trim()});if(r&&r.ok!==false){const x=C.rest(draft.get(id)||'',was);draft.set(id,x);if(input)input.value=x}}finally{busy=false}}
/* whether the guest can tell the host something now: then the box is black, as what waits for them is */
F.acts=(S,q)=>{const st=strip();if(!st||!q?.id||q.kind==='question'||q.kind==='plan'||q.kind==='gate')return false;const w=wait(q.id);return!w?.old&&!w?.away&&!w?.said};
/* the guest's part of the request box, or null when this page's Huddle has no strip (it draws what it drew before) */
F.at=(S,q,o={})=>{const st=strip();if(!st||!q?.id||q.kind==='question'||q.kind==='plan')return null;const host=S.host,w=wait(q.id);
 if(w?.old)return h('p',{cls:'inherit'},`Only ${host} can answer. ${host}\u2019s Huddle is too old to take your word here: tell ${host} yourself.`);
 /* not reached on a link that takes it right now (asleep, or the link is being made again): nothing is said of its age */
 if(w?.away)return h('p',{cls:'inherit'},`Only ${host} can answer. ${host}\u2019s computer is being reached again: you can tell ${host} once it is.`);
 /* told: one line, as the prototype's moment 8 says it (an older Huddle's line as it gives it) */
 if(w?.said)return h('div',{cls:'fine9'},h('p',{cls:'morex fine9s'},w.fine!=null?`You told ${host} ${w.fine?'it is fine':'to deny it'}. ${S.ag} waits for ${host}.`:w.said));
 const id='fine9-'+q.id,inp=document.getElementById(id)||h('input',{id,cls:'fl9 inv9',maxlength:300,placeholder:`A word for ${host}, if you like`,'aria-label':`A word for ${host}`});
 inp.value=draft.get(q.id)||'';inp.oninput=()=>{draft.set(q.id,inp.value);inp.classList.toggle('on9',!!inp.value)};inp.classList.toggle('on9',!!inp.value);
 inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();tell(q.id,true,inp)}e.stopPropagation()};
 /* the word is behind a link after the buttons, as drawn: open once asked for, or once something was written */
 const open=OPEN.has(q.id)||!!inp.value,add=h('button',{cls:'say add9',on:()=>{OPEN.add(q.id);add.replaceWith(inp);inp.focus()}},`Add a word for ${host}`);
 const where=o.terminal?`in ${S.ag==='Claude'?'Claude Code':S.ag} on ${host}\u2019s computer`:`on ${host}\u2019s computer`;
 return h('div',{cls:'fine9'},h('div',{cls:'btns'},h('button',{cls:'k s',on:()=>tell(q.id,true,inp)},`Tell ${host} it is fine`),h('button',{cls:'k o s',on:()=>tell(q.id,false,inp)},`Tell ${host} to deny`),open?null:add),open?inp:null,
  h('p',{cls:'inherit'},`${host} answers ${where}. Your word goes to ${host}, not to ${S.ag}.${o.since?` Waiting since ${o.since}.`:''}`))};
const OPEN=new Set;
/* what guests said of request q since it came, the newest of each person: for everyone in the session, the host first */
F.said=(S,q,mine)=>{const it=S.L?.items||[];if(!q?.id)return null;let i=it.findLastIndex(x=>x.event?.e==='ask'&&x.event.request===q.id);if(i<0)return null;const by=new Map;
 for(const x of it.slice(i+1)){const e=x.event;if(e?.e==='answered'&&e.request===q.id)return null;if(e?.e==='notice'&&e.kind==='fine'){const who=String(e.text||'').split(' says: ')[0];by.set(who,String(e.text||''))}}
 if(!by.size||!mine)return null;return h('p',{cls:'morex fine9h'},[...by.values()].join(' '))};
}
