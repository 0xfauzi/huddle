'use strict';
/* Ask to look at a teammate's session from the page (DESIGN of working together, moments 1 and 10; the act `look` of
   docs/together.md). Where a session of theirs cannot be joined yet, the page's box offers "Ask to look": a few words
   (they read them first) and "Ask bob". Huddle sends the act `look`: with a right to watch it already, this person
   looks at once; otherwise bob reads "alice asks to look at web-bob with you" with Share it and Not now (room.js), and
   what became of the ask shows under it here, from the strip's `asked`. page.js hands the box over with one call
   (`at`), which gives null on a page whose Huddle has no strip: then it draws what it drew before. Words are text. */
{
const C=HUD.core,h=(...a)=>C.h(...a);const L={again:new Set};HUD.lookask=L;
const btn=(t,on,c='k o s',o={})=>h('button',{cls:c,on,...o},t);
/* (docs/look.md) an action is the kit's icon with its word, never an underlined word; one that goes to a place stays a link */
const ICON9=t=>/^Open |^and \d|^and [a-z]+ more/.test(t)?null:/^Take (it )?back|^Withdraw/.test(t)?'back':/^Not now|^Do not send|^Decline/.test(t)?'no':/^Stop/.test(t)?'stop':/^Follow/.test(t)?'see':/^Done/.test(t)?'ok':/^Hide/.test(t)?'off':/^End/.test(t)?'end':/^Copy/.test(t)?'copy':/^Let .*see/.test(t)?'see':/^Let /.test(t)?'hand':/join|^Join/.test(t)?'into':/^Host/.test(t)?'start':/^(?:Write|Edit) alone/.test(t)?'pen':/^(?:Write|Edit) together/.test(t)?'team':/^Write unseen/.test(t)?'off':/^(?:Show|Share)/.test(t)?'see':/^Cancel/.test(t)?'x':null;
const kl9=(pre,t,on,o={})=>{const i=typeof t==='string'?ICON9(t):null;if(!i)return null;const b=HUD.kit.act(i,t,on,{key:pre+':'+(o['aria-label']||t),label:o['aria-label'],more:o['aria-expanded']});for(const k of ['id','title'])if(o[k])b[k]=o[k];return b};
const lnk=(t,on,o={})=>kl9('la',t,on,o)||h('button',{cls:'lnk',on,...o},t);
/* the form open, by session, and its words: in this page's memory only */
const open=new Set,words=new Map;
const asked=S=>(HUD.room?.strip?.asked||[]).filter(o=>o.kind==='share'&&o.to===S.host&&o.session===S.sid);
/* How far this person's ask has got, for the drawing (draw.js, reach): their strand comes from the right of now and its end
   stands as far from the host's as Huddle knows it is. {key, gap, ring, still, said, live}, or null when nothing was asked.
   An ask by message (Ask to join, invited.js) is drawn the same; its words come from there */
L.way=S=>{const st=HUD.room?.strip;if(!S?.host||S.host===C.me?.()||S.live||S.s?.end)return null;const p=(st?.people||[]).find(x=>x.name===S.host),host=S.host,his=C.poss?C.poss(host):`${host}\u2019s`,off=S.s?S.s.online===false:p&&!p.online,o=asked(S).find(x=>(x.can||[]).length||x.stage==='not_now'||x.stage==='expired');
 if(!o)return null;const at=o.since?C.hm(o.since):'',k={key:'look:'+o.id,live:o};
 return o.stage==='asking'?{...k,gap:190,still:true,said:'Huddle\u2019s window asks you first. Nothing has gone out yet.'}
  :o.stage==='sending'?off?{...k,gap:190,still:true,said:`Goes when ${his} computer is back`}:{...k,gap:190,said:'On its way'}
  :o.stage==='arrived'?{...k,gap:104,still:off,said:off?`On ${his} computer since ${at}. It is away now.`:`On ${his} computer, not seen yet`}
  :o.stage==='shown'?{...k,gap:66,still:off,said:off?`Shown to ${host} at ${at}. Their computer is away now.`:`Shown to ${host} at ${at}, not answered yet`}
  :o.stage==='shared'||o.stage==='looking'?{...k,gap:0,said:`${host} shared it`}
  :o.stage==='not_now'?{...k,gap:190,still:true,over:true,said:`${host} said not now, at ${at}`}
  :o.stage==='expired'?{...k,gap:190,still:true,over:true,said:`${host} did not answer in time`}:null};
/* the strand goes back the way it came as the ask is taken back */
const back9=()=>{const l=document.querySelector('#map .rch9 .rch-l'),e=document.querySelector('#map .rch9 .rch-e');if(l&&!C.still?.matches){l.ownerSVGElement.classList.add('rest9');l.animate([{strokeDashoffset:getComputedStyle(l).strokeDashoffset},{strokeDashoffset:parseFloat(l.style.strokeDasharray)+'px'}],{duration:280,easing:'cubic-bezier(.4,0,.8,.4)',fill:'forwards'});e?.animate([{opacity:1},{opacity:1,offset:.9},{opacity:0}],{duration:280,fill:'forwards'})}};
L.at=(S,o9a={})=>{const st=HUD.room?.strip;if(!st||!S?.host||S.host===C.me?.())return null;const host=S.host,lab=S.s?.label||S.label||'this session';
 const p=(st.people||[]).find(x=>x.name===host);if(p?.huddle==='old')return null;const ask9=()=>{open.add(S.sid);C.redraw();requestAnimationFrame(()=>HUD.kit.come?.(document.querySelector('.la9f')));setTimeout(()=>document.getElementById('la9w')?.focus(),30)};
 /* out again: an ask that says you are looking at it is over, whatever its stage; it is not shown */const mine=asked(S).filter(o=>!o9a.again||!/^(shared|looking)$/.test(o.stage||'')),live=mine.find(o=>(o.can||[]).length);
 const way=o9a.again?null:L.way(S);
 if(way&&(live||way.over)&&!open.has(S.sid))return h('div',{cls:'la9 la9w'},h('b',{},`You asked ${host} to let you look`),o9a.stub?HUD.draw.reach({key:way.key,to:host,w:o9a.stub,stub:true,gap:way.gap*.6,ring:way.ring,still:way.still}):null,h('p',{cls:'say9',role:'status'},way.said),way.over?btn('Ask again',ask9,'k o',{'aria-label':`Ask ${host} again to look at ${lab} with you`}):lnk('Withdraw',()=>{back9();HUD.room.act({act:'withdraw',id:live.id})}));
 if(live)return h('div',{cls:'la9'},h('p',{cls:'say9 ink'},o9(live)),lnk('Withdraw',()=>HUD.room.act({act:'withdraw',id:live.id})));
 if(!open.has(S.sid))return h('div',{cls:'la9'},mine[0]?h('p',{cls:'say9'},o9(mine[0])):null,btn(o9a.again?'Ask to look again':`Ask to look`,ask9,'k o',{'aria-label':`Ask ${host} to look at ${lab} with you`}));
 const ta=document.getElementById('la9w')||h('textarea',{id:'la9w',maxlength:500,rows:1,placeholder:'What should you look at together?','aria-label':`Why (${host} reads it first)`});
 ta.value=words.get(S.sid)||'';ta.oninput=()=>{words.set(S.sid,ta.value);ta.style.height='0';ta.style.height=ta.scrollHeight+'px'};
 const send=()=>HUD.room.act({act:'look',host,session:S.s?.label||S.sid,words:(words.get(S.sid)||'').trim()},()=>{open.delete(S.sid);words.delete(S.sid);/* asked again after the right was taken back: once it is given, the page comes back in by itself (follow.js) */if(o9a.again)L.again.add(S.sid)});
 /* closed: the words are kept, and the keyboard is on the button that opened it */const shut=()=>up9(()=>{open.delete(S.sid);C.redraw();setTimeout(()=>document.querySelector('.la9>button')?.focus({preventScroll:true}),0)});
 ta.onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();send()}else if(e.key==='Escape')shut();e.stopPropagation()};
 /* under the drawing (page.js puts the box there) it is as the box to write in: the words beside their label, Ask at their end */const q9=`Ask ${host} to look at ${lab} together`;
 return h('div',{cls:o9a.again?'ask9 room9f la9f':'la9 la9f',role:'group','aria-label':q9},o9a.again?h('h3',{},q9):null,h('label',{cls:'lbx',for:'la9w'},`Note (${host} sees this first)`),ta,
  p&&!p.online?h('p',{cls:'say9'},`${host} is offline. Queued for ${host}\u2019s machine.`):null,
  h('div',{cls:'btns9'},btn(`Ask ${host}`,send,'k s'),lnk('Cancel',shut)))};
/* it closes the way it came, and what stands there next comes after it */
const up9=f=>{const e=document.querySelector('.la9f');if(!e||matchMedia('(prefers-reduced-motion:reduce)').matches)return f();e.animate([{clipPath:'inset(0 0 0 0)'},{clipPath:'inset(0 0 100% 0)'}],{duration:120,easing:'cubic-bezier(.4,0,.8,.4)',fill:'forwards'});setTimeout(f,140)};
/* how an ask stands, as the strip says it, in the asker's words */
const o9=o=>String(o.line||`Asked ${o.to} to share ${o.label}.`);
}
