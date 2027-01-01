'use strict';
/* An agent asks a named person (DESIGN of working together, moment 6; src/daemon/askperson.rs). The strip carries it
   as waits of three kinds, drawn here in the room's own black box (room.js knockBox hands them over):
   - agent_ask: this person's own agent wants to ask a teammate. "Send to alice" lets it go; "Do not send" keeps it.
   - ask: a teammate's agent asks this person, for its person. They answer in words (the field is in this page's memory
     only), or say not now.
   - ask_late: the teammate answered after the agent stopped waiting. It never goes to the agent by itself: Copy, Done.
   What the asker's agent asked, and how it stands, is a line of the strip's `asked`, under the knocks (room.js).
   Words from people and agents are text, never markup. */
{
const C=HUD.core,h=(...a)=>C.h(...a);const P={};HUD.askp=P;
const btn=(t,on,c='k o s',o={})=>h('button',{cls:c,on,...o},t);
/* (docs/look.md) an action is the kit's icon with its word, never an underlined word; one that goes to a place stays a link */
const ICON9=t=>/^Open |^and \d|^and [a-z]+ more/.test(t)?null:/^Take (it )?back|^Withdraw/.test(t)?'back':/^Not now|^Do not send|^Decline/.test(t)?'no':/^Stop/.test(t)?'stop':/^Follow/.test(t)?'see':/^Done/.test(t)?'ok':/^Hide/.test(t)?'off':/^End/.test(t)?'end':/^Copy/.test(t)?'copy':/^Let .*see/.test(t)?'see':/^Let /.test(t)?'hand':/join|^Join/.test(t)?'into':/^Host/.test(t)?'start':/^(?:Write|Edit) alone/.test(t)?'pen':/^(?:Write|Edit) together/.test(t)?'team':/^Write unseen/.test(t)?'off':/^(?:Show|Share)/.test(t)?'see':/^Cancel/.test(t)?'x':null;
const kl9=(pre,t,on,o={})=>{const i=typeof t==='string'?ICON9(t):null;if(!i)return null;const b=HUD.kit.act(i,t,on,{key:pre+':'+(o['aria-label']||t),label:o['aria-label'],more:o['aria-expanded']});for(const k of ['id','title'])if(o[k])b[k]=o[k];return b};
const lnk=(t,on,o={})=>kl9('ap',t,on,o)||h('button',{cls:'lnk',on,...o},t);
P.is=w=>/^(ask|agent_ask|ask_late)$/.test(w?.kind||'');
P.title=w=>w.kind==='agent_ask'?`Your ${w.agent} wants to ask ${w.to}`:w.kind==='ask'?`${w.from}\u2019s ${w.agent} is asking you (on behalf of ${w.from})`:`${w.to} replied to your ${w.agent}`;
/* what this person writes as an answer: in memory only, by the question */
const draft=new Map;
const act=a=>HUD.room.act(a);
P.box=(w,col)=>{const title=P.title(w);let body,btns,note,form=null;
 if(w.kind==='agent_ask'){body=w.words;btns=[btn(`Send to ${w.to}`,()=>act({act:'answer',id:w.id,answer:'send'}),'k s'),lnk('Do not send',()=>act({act:'answer',id:w.id,answer:'hold'}))];
  note=`${w.agent} is waiting for your confirmation. Nothing is sent to ${w.to} until you send it.`}
 else if(w.kind==='ask'){body=w.words;const id='askp9-'+w.id;
  const ta=document.getElementById(id)||h('textarea',{id,cls:'fl9 inv9',maxlength:1000,rows:1,placeholder:'Your reply','aria-label':'Your reply'});ta.value=draft.get(w.id)||'';
  const go=()=>{const t=(draft.get(w.id)||'').trim();if(!t){ta.focus();return}act({act:'ask_answer',id:w.id,words:t}).then(r=>{if(r&&r.ok!==false)draft.delete(w.id)})};
  ta.oninput=()=>{draft.set(w.id,ta.value);sb.classList.toggle('idle',!ta.value.trim())};ta.onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();go()}e.stopPropagation()};
  const sb=btn('Reply',go,'k s'+(ta.value.trim()?'':' idle'));form=ta;
  btns=[sb,lnk('Not now',()=>act({act:'answer',id:w.id,answer:'not_now'}))];
  note=`Your reply goes to ${w.from}\u2019s ${w.agent}, and ${w.from} will see it too.`}
 else{body=w.words;btns=[btn('Copy',()=>{navigator.clipboard?.writeText(`${w.to} replied: ${w.words}`).then(()=>C.say('Copied.'),()=>{});act({act:'answer',id:w.id,answer:'done'})},'k s'),lnk('Done',()=>act({act:'answer',id:w.id,answer:'done'}))];
  note=`Your ${w.agent} stopped waiting and hasn\u2019t seen this reply. Original question: ${w.question||''}`}
 const e=h('section',{cls:'stop room9k askp9','aria-label':title,'data-fy':'knock:'+w.id},h('h3',{},title),body?h('p',{cls:'morex'},body):null,form,h('div',{cls:'btns'},btns),note?h('p',{cls:'room9s'},note):null);
 if(!col)e.classList.add('room9top');return e};
/* the header's black line: what it says, and where a press goes. A question is answered in a session's column: the
   newest session of this person's own on the page, else the asker's when it is on the page. */
P.pill=(b,t,more,nw)=>{const w=t.w;if(!P.is(w))return false;
 const go=()=>{const v=C.view(),ss=(v?.sessions||[]).filter(s=>s.mine&&!s.end),s=ss[0]||(v?.sessions||[]).find(s=>s.id===w.session);if(s)HUD.nav.session(s.id);else C.say('Open one of your sessions to answer it there.')};
 const lead=w.kind==='agent_ask'?btn(`Send to ${w.to}`,()=>act({act:'answer',id:w.id,answer:'send'}),'k s kl9'):btn(w.kind==='ask'?'Answer':'Read it',go,'k s kl9');
 b.replaceChildren(h('span',{cls:'k s kn9'},h('span',{cls:'t9'},P.title(w)),w.words?h('span',{cls:'b9'},`: ${w.words}`):null),lead,
  w.kind==='agent_ask'?lnk('Do not send',()=>act({act:'answer',id:w.id,answer:'hold'})):w.kind==='ask'?lnk('Not now',()=>act({act:'answer',id:w.id,answer:'not_now'})):lnk('Done',()=>act({act:'answer',id:w.id,answer:'done'})),
  h('span',{cls:'told9a'},more?HUD.kit.act('more',`+${more}`,()=>HUD.nav.place('team'),{key:'told:more',label:`And ${nw(more)} more: what waits for you, on the team page`,cls:'told9m'}):null));return true};
/* the same in one line each, for the session's row on the day; a long answer is whole in the session itself */
P.lines=sid=>(HUD.room?.strip?.asked||[]).filter(o=>o.kind==='ask'&&o.session===sid).slice(0,2).map(o=>o.line.length>180?o.line.slice(0,179).trimEnd()+'\u2026':o.line);
/* the asker's own lines: where the questions their agents asked stand (the strip's `asked`, kind ask) */
P.asked=sid=>{const S=HUD.room?.strip;if(!S)return[];return(S.asked||[]).filter(o=>o.kind==='ask'&&(!sid||o.session===sid)).slice(0,2).map(o=>{
 const e=h('div',{cls:'un9 askp9a','data-k':'asked:'+o.id},/* (as drawn, moment 6: "Sent to alice, from your Claude." in ink, where it is under it) */...(o.stage==='answered'?[h('p',{cls:'say9 ink'},`${o.to} answered your ${o.agent}`),h('p',{cls:'say9 ink askp9w'},o.answer)]:(m=>m?[h('p',{cls:'say9 ink'},m[1]),h('p',{cls:'say9'},m[2])]:[h('p',{cls:'say9 ink'},o.line)])(/^(Sent to [^.]*\.) (.+)$/.exec(o.line||''))));
 return e})};
}
