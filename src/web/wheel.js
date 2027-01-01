/* The wheel, on a live session's page (docs/page.md, "The wheel"; DESIGN of working together, moment 5). What waits
   for this person about it comes first in the right column, in black (someone asks to drive, the wheel is offered to
   you); what is on its way follows as a quiet line ("alice drives when this turn ends", "You asked bob for the
   wheel"); the host's why, after a take-back, is the host's words in their colour. The host takes the wheel back
   at once with the button on the driver's row (page.js), and may then say why in one line. The guest who drives
   gives it back from their row, or sends one last prompt and gives it back once it has gone in.
   How it stands comes from the host's Huddle in the session's own state (info.wheel); nothing here is kept. */
'use strict';
{
const W={why:new Map()/* session -> the guest the host just took the wheel back from */,whyT:new Map()/* session -> what the host has typed of why */};HUD.wheel=W;
const C=()=>HUD.core,X=()=>HUD.wheelCtx,act=(a,then)=>X().act(a,then);
const h=(...a)=>C().h(...a);
/* (docs/look.md) each an icon with its word, from the kit: no underlined word that acts. The page's own ids stay */
const ICON=t=>/^Let .* drive$|^Ask to drive$|^Take it$/.test(t)?'hand':/^Not now$/.test(t)?'no':/^Withdraw$|^Keep the wheel$/.test(t)?'back':'pass';
const kact=(t,on,o={})=>{const b=HUD.kit.act(ICON(t),t,on,{key:'wh:'+t,label:o['aria-label']});if(o.id)b.id=o.id;return b};
const btn=(t,on,cls,o={})=>kact(t,on,o);
const lnk=(t,on,o={})=>kact(t,on,o);
/* in a black box: the same two pills as every other black box (Allow once, Do not allow) */const yes=(t,on)=>HUD.kit.btn(ICON(t),t,on,{key:'wh:'+t}),no=(t,on)=>HUD.kit.btn(ICON(t),t,on,{key:'wh:'+t,open:1});
const soft=t=>h('p',{cls:'wh9 soft9'},t);
const ink=t=>h('p',{cls:'wh9'},t);
/* a quote in someone's colour: what they said, or asked (the theme's mark for a person's words) */
const q=(who,small,p,...more)=>{const e=h('div',{cls:'q wh9q'},h('small',{},small),p&&h('p',{},p),...more);e.style.setProperty('--who',C().col(who));return e};
/* a black box: what waits for this person (the theme's one black thing) */
const stop=(h3,p,btns)=>h('section',{cls:'stop wh9s','aria-label':h3},h('h3',{},h3),p&&h('p',{},p),h('div',{cls:'btns'},...btns));
const label=S=>S.info?.label||S.s?.label||'this session';

/* The person's own row (page.js): the guest who follows may ask for the wheel there, as the prototype has it. Returns
   undefined to leave the row's own button as it is. */
W.row=(S,p,b,isHost)=>{const w=S.info?.wheel||{};/* the host: one the wheel goes to when this turn ends, or who was offered it, has no Let drive (the column says it) */if(isHost&&p!==S.host&&(w.next===p||w.offered===p||(w.asked||[]).includes(p)))return null;if(isHost||p!==HUD.boot?.me||p===S.driver||p===S.host||!S.live)return undefined;
 if(!S.info?.asks)return undefined;/* the host's Huddle does not take an ask (older): nothing offered that cannot work */
 if((w.asked||[]).includes(p)||w.offered===p||w.next===p)return null;
 return lnk('Ask to drive',()=>act({act:'wheel',what:'ask'}),{'aria-label':`Ask ${S.host} to let you drive`})};

/* The lines of the right column, after what waits for the box. */
W.lines=(S,isHost)=>{const out=[],w=S.info?.wheel||{},ME=HUD.boot?.me,ag=S.ag||'Claude',L=label(S),hs=S.host;if(!S.live)return out;
 if(isHost){
  if((w.asked||[]).length)W.why.delete(S.sid);/* (they ask again: the line why it was taken back is past) */
  for(const p of w.asked||[])out.push(stop(`${p} asks to drive ${L}`,`${p}\u2019s prompts will go straight to your ${ag==='Claude'?'Claude Code':ag}. Tool approvals still come to you, and you can take the wheel back anytime.`,
   [yes(`Let ${p} drive`,()=>act({act:'pass',person:p})),no('Not now',()=>act({act:'wheel',what:'not_now',person:p}))]));
  if(w.offered)out.push(soft(`You offered ${w.offered} the wheel. Control transfers once they accept.`),HUD.draw.reach({key:'offer:'+S.sid,to:w.offered,w:300,stub:true,gap:66}),h('p',{cls:'wh9u'},lnk('Withdraw',()=>act({act:'wheel',what:'withdraw'}))));
  if(w.next)out.push(ink(`${w.next} takes the wheel when this turn ends.`),h('p',{cls:'wh9u'},lnk('Keep the wheel',()=>act({act:'wheel',what:'cancel'}))));
  if(S.driver&&S.driver!==hs&&w.turns)out.push(ink(`${S.driver} is driving (turn ${Math.max(1,w.turns[0])} of ${w.turns[1]}). The wheel returns to you after the last turn.`));
  /* just taken back: why, in one line, for the one who drove (optional) */
  const to=W.why.get(S.sid);if(to&&(!S.driver||S.driver===hs)&&!w.offered&&!w.next&&!(w.asked||[]).length){const f=h('input',{cls:'why9',id:'why9','aria-label':`Reason for ${to} (optional)`,maxlength:300,placeholder:`Shown to ${to}`});/* what is typed stays through a redraw (the turn that was stopped ends a moment later, and the page draws again) */f.value=W.whyT.get(S.sid)||'';f.oninput=()=>W.whyT.set(S.sid,f.value);
   const send=()=>{const t=f.value.trim();if(!t)return;W.why.delete(S.sid);W.whyT.delete(S.sid);act({act:'why',text:t})};f.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();send()}e.stopPropagation()};
   out.push(h('div',{cls:'wh9w'},h('label',{cls:'wh9l',for:'why9'},`Reason for ${to} (optional)`),f,h('div',{cls:'wh9b'},btn(`Send to ${to}`,send,'k s'),lnk('Not now',()=>{W.why.delete(S.sid);X().redraw()}))))}
 }else{
  if(w.offered===ME)out.push(stop(`${hs} offers you the wheel of ${L}`,`Your prompts go straight to ${hs}\u2019s ${ag==='Claude'?'Claude Code':ag}. ${hs} can take the wheel back anytime.`,
   [yes('Take it',()=>act({act:'wheel',what:'take_it'})),no('Not now',()=>act({act:'wheel',what:'not_now'}))]));
  if((w.asked||[]).includes(ME))out.push(soft(`You asked ${hs} for the wheel of ${L}.`),HUD.draw.reach({key:'wheel:'+S.sid,to:hs,w:300,stub:true,gap:66}),h('p',{cls:'wh9u'},lnk('Withdraw',()=>act({act:'wheel',what:'withdraw'}))));
  if(w.next===ME)out.push(ink(`${hs} handed you the wheel. You\u2019ll take over when this turn ends.`));
  else if(w.next)out.push(ink(`${w.next} takes the wheel when this turn ends.`));
  if(S.driver===ME){out.push(ink(`You drive ${L}${w.turns?` (turn ${Math.max(1,w.turns[0])} of ${w.turns[1]})`:''}. Your prompts go straight to ${hs}\u2019s ${ag==='Claude'?'Claude Code':ag}, and ${hs} can take the wheel back anytime.`));
   /* one last prompt, then the wheel goes back: what is in the box is sent, and the wheel goes once it has gone in */
   out.push(h('p',{cls:'wh9u'},lnk('Send this, then give the wheel back',()=>{const t=(document.getElementById('msg')?.value||'').trim();if(!t){C().say('Write your prompt first.');return}const was=document.getElementById('msg').value,sid=S.sid;act({act:'give_back_after',text:t},()=>C().sentOut(sid,was))},{id:'giveafter'})))}
 }
 /* the host's why, to the one who drove: the newest, while nothing newer about the wheel came (no new driver) */
 const its=X().items(S.sid).filter(i=>i.event.e==='notice'&&(i.event.kind==='why'||i.event.kind==='wheel'||i.event.kind==='driver')&&Date.now()-(i.at||0)<10*60e3),it=its.map(i=>i.event);let last=it.at(-1);/* the why goes as soon as a newer turn begins, as "sent it, with your words" does */if(last?.kind==='why'&&(S.turns||[]).some(t=>t.ms>(its.at(-1).at||0)+1500))last=null;
 if(last?.kind==='why'){const m=String(last.text).match(/^(\S+) says why: ([\s\S]*)$/);if(m)out.push(m[1]===ME?ink(`Sent to ${S.people.filter(p=>p!==ME).join(' and ')}: ${m[2]}`):q(m[1],`${m[1]} says why`,m[2]))}
 else if(last?.kind==='wheel'&&!isHost&&S.driver!==ME&&!w.offered&&!w.next&&!(w.asked||[]).includes(ME))out.push(ink(String(last.text).replace(` said not now to ${ME}.`,' said not now.')));
 return out};

/* the host took the wheel back from `p`: the why line opens for them */
W.taken=(S,p)=>{if(p&&p!==S.host)W.why.set(S.sid,p)};
}
