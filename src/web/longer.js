/* Going on in a live session past the time a right was given for (src/daemon/longer.rs; docs/together.md, "When the time
   runs out"). Every right has an end; it is said only once it is near.
   - The host reads until when at the person's own row, with one press that lets them go on: Huddle's window, once, names
     every right it gives. One who asks to go on waits in black, as what waits does. One whose time ran out can be let
     back in as they were.
   - The guest reads until when, what they can still do after, and that what they wrote stays; and asks the host.
   Until when a guest may be in it comes from their own Huddle, so it is known with an older host too. */
'use strict';
{
const C=HUD.core,A=HUD.api,h=(...a)=>C.h(...a),L={};HUD.longer=L;
const ST=new Map;let LAST=null,busy=false;
async function load(sid){try{const r=await A.longer(sid),was=JSON.stringify(ST.get(sid)?.d??null);ST.set(sid,{d:r,at:Date.now()});if(JSON.stringify(r)!==was)C.redraw()}catch(e){}}
/* the session in view is read again every two seconds while the page is in front: an ask, a yes and an end show without a press */
setInterval(()=>{if(LAST&&!document.hidden)load(LAST)},2000);
const state=sid=>{LAST=sid;const s=ST.get(sid);if(!s||Date.now()-s.at>4000){ST.set(sid,{d:s?.d??null,at:Date.now()});load(sid)}return ST.get(sid)?.d||{}};
const act=(icon,word,f,key,o)=>HUD.kit.act(icon,word,f,{key:'lg:'+key,...o});
const soft=(...t)=>h('p',{cls:'wh9 soft9'},...t),row=(...k)=>h('p',{cls:'wh9u lg9r'},...k);
const label=S=>S.info?.label||S.s?.label||'this session';
async function send(S,what,p){if(busy)return;busy=true;try{const r=await A.goOn(S.sid,what,p||'');if(r.confirm)C.showCode(S.sid,r.confirm,r.said,{longer:p});else if(r.said)C.say(r.said)}catch(e){C.alert9(e.message)}finally{busy=false;load(S.sid);C.redraw()}}
const code=S=>C.CODES.get(S.sid);

/* away for a moment (src/daemon/away.rs): their row says until when what they had is held for them, so this end is said in the column */
const away=(S,p)=>(S.info?.away||[]).some(a=>a.person===p);

/* the person's own row, on the host's page: until when, and what lets them go on */
L.at=(S,p,host)=>{if(!host||!S.live||p===S.host)return null;const g=(state(S.sid).guests||[]).find(g=>g.person===p&&g.here&&g.until);
 if(!g?.soon||g.asked||code(S)?.longer===p||away(S,p))return null;
 return h('span',{cls:'lg9'},`until ${C.hm(g.until)}`,act('again','Extend',()=>send(S,'on',p),'on:'+p,{label:`Extend ${p}\u2019s access`}))};

/* one whose time ran out did not leave */
L.over=(S,p)=>(ST.get(S.sid)?.d?.guests||[]).some(g=>g.person===p&&g.over&&!g.here&&g.rights.includes('watch-full'));

/* the column beside the session: who asks to go on, whose time ran out; to a guest, until when they may be here */
L.lines=(S,host)=>{if(!S.live||!S.sid)return[];const d=state(S.sid),out=[];
 if(host){const cd=code(S),G=d.guests||[],who=[...new Set(G.map(g=>g.person))];
  if(cd?.longer)out.push(h('div',{cls:'cw9b lg9c',role:'status'},h('strong',{cls:'mono'},cd.code),h('p',{},`Enter this code in Huddle\u2019s confirmation dialog to extend ${cd.longer}\u2019s access.`)));
  for(const p of who){if(cd?.longer===p)continue;const g=G.find(g=>g.person===p&&g.until),o=G.find(g=>g.person===p&&g.over),asks=(o||g)?.asked;
   if(asks&&!o?.back){const t=`${p} asked to extend access in ${label(S)}`;out.push(h('section',{cls:'stop wh9s','aria-label':t},h('h3',{},t),h('p',{},o?`${p}\u2019s access expired at ${C.hm(o.over)}.`:`${p}\u2019s access expires at ${C.hm(g.until)}.`),h('div',{cls:'btns'},HUD.kit.btn('again',`Extend ${p}\u2019s access`,()=>send(S,'on',p),{key:'lg:yes:'+p}),HUD.kit.btn('no','Not now',()=>send(S,'no',p),{key:'lg:no:'+p,open:1}))));continue}
   if(!o){if(g?.soon&&away(S,p))out.push(soft(`${p}\u2019s access expires at ${C.hm(g.until)}.`),row(act('again',`Extend ${p}\u2019s access`,()=>send(S,'on',p),'on:'+p)));continue}
   if(o.back){if(!o.here)out.push(soft(`${p} can rejoin.`));continue}
   const wr=!o.rights.includes('watch-full');out.push(soft(wr?`${p}\u2019s write access expired at ${C.hm(o.over)}.`:`${p}\u2019s access expired at ${C.hm(o.over)}.`),row(act('again',wr?`Extend write access`:`Let ${p} back in`,()=>send(S,'on',p),'back:'+p),act('no','Not now',()=>send(S,'no',p),'rest:'+p,{label:`Not now: ${p}`})))}
  return out}
 const m=d.mine,me=C.me();if(!m)return out;const writes=S.driver===me||(S.info?.writers||[]).some(w=>w.person===me),w=m.watch||{},r=m.drive||{};
 let t=null;
 if(w.soon&&(!writes||!r.until||w.until<=r.until+60000))t=`Your access expires at ${C.hm(w.until)}. Everything you\u2019ve seen and drafted stays with you.`;
 else if(writes&&r.soon)t=`You can send prompts to ${S.ag} until ${C.hm(r.until)}, and suggest after that.`;
 else if(!writes&&r.ended&&r.ended>(S.joined?.[me]??Infinity))t=`Your write access to ${S.ag} expired at ${C.hm(r.ended)}. You can still suggest prompts.`;
 if(t)out.push(soft(t),...asking(S,m));
 return out};

/* a prompt that waited when one's time ran out: its words go back into the box, after what is in it */
const TOOK=new Set;L.took=c=>TOOK.has(c);
L.again=n=>act('back','Restore to prompt box',()=>{const ta=document.getElementById('msg');if(!ta)return;TOOK.add(n.back);ta.value=ta.value.trim()?ta.value.trimEnd()+'\n\n'+n.text:n.text;ta.dispatchEvent(new Event('input'));ta.focus();C.redraw()},'box:'+n.back);

/* asking the host, or what became of it */
const asking=(S,m)=>{const hs=m.host;
 if(m.asked&&!m.no)return[soft(`Asked ${hs} to extend at ${C.hm(m.asked)}.`)];
 if(m.takes==='old')return[soft(`Ask ${hs} directly to extend: ${hs}\u2019s Huddle is too old for in-app extension requests.`)];
 if(m.takes!=='yes')return m.no?[soft(`${hs} declined for now.`)]:[];
 return[m.no?soft(`${hs} declined for now.`):null,row(act('hand',m.no?'Ask again':`Ask ${hs} to extend`,()=>send(S,'ask'),'ask'))].filter(Boolean)};

/* the guest whose time ran out: asking to go on, and the way back in once the host let them */
L.out=(S,join)=>{const m=state(S.sid).mine;if(!m)return[];
 if(m.watch?.until)return[soft(`${m.host} extended your access until ${C.hm(m.watch.until)}.`),row(act('into','Join again',join,'join'))];
 return m.watch?.ended?asking(S,m):[]};
}
