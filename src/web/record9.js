/* Leaving, coming back and the record of a session together (docs/page.md, "Leaving, coming back, the record").
   In the session's right column, under what waits:
   - "While you were away, 15:02 to 15:14": once one comes back into a session one left, what happened meanwhile, in order and
     short: who drove how many turns, what was decided, one's suggestions set aside and why, who came and went; and
     "Read the record". It stays for the visit, until the record is read or the session is left again.
   - "Write down a decision" (the host of a live session): a decision in one's own words, which everyone in the session
     sees and every computer keeps in its record. Never an agent's summary.
   - Decisions written down, each with who and when.
   - "Read the record" once the session is over (or from "Since you left"): counted from what this computer kept of it
     (src/daemon/decide.rs), with "Copy" and "Save as text". Found again from the project's day: the session's own page
     has it.
   And as the page closes, it says goodbye (POST /api/bye), so a session it was in hears "left" at once, not after
   half a minute (src/daemon/leave.rs).
   Everything people wrote is drawn as text, never as markup. */
'use strict';
{
const C=HUD.core,A=HUD.api,h=(...a)=>C.h(...a),{hm,list}=C;
const R={recs:new Map(),want:new Map(),form:null,text:'',open:null,gone:new Set(),err:null,busy:false};HUD.rec9=R;

/* the record of `sid`, read again when the session moved (a new event on its stream) or after a while */
function rec(sid,mark,redraw){const r=R.recs.get(sid),now=Date.now();if(r&&r.mark===mark&&now-r.at<15000)return r.rec;
 if(R.want.get(sid)===mark&&r&&now-r.at<1500)return r?.rec||null;R.want.set(sid,mark);
 A.record9(sid).then(x=>{R.recs.set(sid,{rec:x.record,mark,at:Date.now()});redraw()}).catch(()=>{R.recs.set(sid,{rec:null,mark,at:Date.now()})});
 return r?.rec||null}

/* decisions: what the record keeps, and those on the live stream it has not read yet (said at once) */
function decisions(r,items){const out=(r?.decided||[]).map(d=>({at:d.at,by:d.by,text:d.text,agreed:d.agreed||[]}));
 for(const it of items||[]){const e=it.event;if(e?.e!=='notice'||e.kind!=='decided')continue;const i=String(e.text).indexOf(' decided: ');if(i<1)continue;const by=e.text.slice(0,i),text=e.text.slice(i+10);
  if(!out.some(d=>d.by===by&&d.text===text&&Math.abs(d.at-it.at)<5000))out.push({at:it.at,by,text,agreed:[]})}
 return out.sort((a,b)=>a.at-b.at)}

/* this person's last leaving and coming back: {left, back} when they came back after leaving */
function cameBack(r){const m=r?.mine||[];let left=null,back=null;for(const x of m){if(x.kind==='left'){left=x.at;back=null}else if(x.kind==='joined'&&left!=null)back=x.at}return left!=null&&back!=null?{left,back}:null}

const q=t=>`\u201c${t}\u201d`;
const turnsW=n=>`${n} turn${n===1?'':'s'}`;

/* "Since you left": what happened between leaving and coming back, in order */
function since(r,cb,me,items){const T=(r.turns||[]).filter(t=>t.at>cb.left&&t.at<=cb.back+2000),L=[];
 const by=new Map;for(const t of T)by.set(t.by,(by.get(t.by)||0)+1);
 if(!T.length)L.push('Nobody asked anything new.');else L.push(...[...by].map(([p,n])=>`${p===me?'You':p} drove ${turnsW(n)}.`));
 for(const g of(r.aside||[]).filter(a=>a.at>cb.left&&a.at<=cb.back+2000/* (one set aside later is said where it was written) */&&a.by===me))L.push(`Your suggestion ${g.text}.`);
 for(const d of decisions(r,items).filter(d=>d.at>cb.left&&d.at<=cb.back+2000))L.push(`Decided: ${d.text.replace(/[.!?]$/,'')}.`);
 for(const o of(r.others||[]).filter(o=>o.at>cb.left&&o.at<=cb.back+2000&&o.person!==r.host))L.push(`${o.person} ${o.kind==='joined'?'came in':'left'} at ${hm(o.at)}.`);
 return /* a leaving and a computer that slept or lost its link look the same here: the time is said, not why */h('section',{cls:'since9','aria-label':'While you were away'},h('h3',{},hm(cb.left)===hm(cb.back)?`While you were away, at ${hm(cb.left)}`:`While you were away, ${hm(cb.left)} to ${hm(cb.back)}`),...L.map(t=>h('p',{},t)),
  h('div',{cls:'btns9'},HUD.kit.act('file','Read the record',()=>{R.open=r.session;R.gone.add(r.session+':'+cb.back);C.redraw()},{key:'rec:read:'+r.session})))}

/* the record, as the prototype reads it: what, then the lines under it */
function record(r,me){const L=[],row=(t,...d)=>{d=d.filter(Boolean);if(d.length)L.push(h('dt',{},t),...d.map(x=>h('dd',{},x)))};
 const span=(a,b,n)=>n===1||hm(a)===hm(b)?hm(a):`${hm(a)} to ${hm(b)}`;
 row(`${r.label}, ${hm(r.from)} to ${hm(r.to)}`,r.people.map(p=>p===me?'you':p).join(', ').replace(/^you/,'You'));
 row('Turns',r.by.length?r.by.map(b=>`${b.name===me?'you':b.name} ${b.n} (${span(b.first,b.last,b.n)})`).join(', ').replace(/^you/,'You'):'None');
 /* the drawing's words: sent changed, sent as written, set aside and why (an older Huddle gives no split: "sent") */
 const Q=t=>`\u201c${t}\u201d`,per=new Map;for(const s of r.sent||[])per.set(s.name,{c:s.changed??0,w:s.changed==null?0:s.n-s.changed,s:s.changed==null?s.n:0,a:0});for(const a of r.aside||[]){const x=per.get(a.by)||{c:0,w:0,s:0,a:0};x.a++;per.set(a.by,x)}
 row('Suggestions',...[...per].map(([p,x])=>`${p===me?'You':p} ${x.c+x.w+x.s+x.a}: ${[x.c?`${x.c} sent changed`:null,x.w?`${x.w} sent as written`:null,x.s?`${x.s} sent`:null,x.a?`${x.a} set aside`:null].filter(Boolean).join(', ')}`),...(r.aside||[]).map(a=>h('span',{cls:'as9'},a.words!=null?`${Q(a.words)}${a.why?`: ${a.why}`:''}`:a.text)));
 row('Allowed for someone',...(r.allowed||[]).map(a=>`${a.by===me?'You':a.by} allowed ${String(a.what).split('\n')[0]} (${hm(a.at)}${a.note?`, ${a.fine&&a.fine!==a.by?`${a.fine===me?'you':a.fine}: `:''}${Q(a.note)}`:''})`));
 row('Decided',...decisions(r).map(d=>`${d.text} (${d.by===me?'you':d.by}, ${hm(d.at)}${d.agreed.length?`; ${list(d.agreed.map(p=>p===me?'you':p))} agreed`:''})`));
 row('Open',...(r.open||[]).map(o=>`${o.by===me?'Your':`${o.by}\u2019s`} suggestion ${Q(o.text)} has no answer`));
 row('Changed',(r.changed||[]).map(c=>`${c.path.split('/').pop()} +${c.added}${c.removed?` \u2212${c.removed}`:''}`).join(', '));
 const save=()=>{const text=r.text,type='text/plain;charset=utf-8',name=`${String(r.label).replace(/[^\w.-]+/g,'-')}-${new Date(r.from).toISOString().slice(0,10)}.txt`;const u=URL.createObjectURL(new Blob([text],{type}));const a=h('a',{href:u,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000)};
 return h('section',{cls:'rec9','aria-label':'The record'},h('dl',{cls:'rec9p'},L),h('p',{cls:'say9'},`Counted from what happened; kept on this computer.`),
  h('div',{cls:'btns9'},HUD.kit.act('copy',R.copied===r.session?'Copied':'Copy',()=>{navigator.clipboard?.writeText(r.text).then(()=>{R.copied=r.session;C.redraw()}).catch(()=>{})},{key:'rec:copy'}),HUD.kit.act('save','Save as text',save,{key:'rec:save'}),HUD.kit.ib('x','Close',()=>{R.open=null;R.copied=null;C.redraw()},{key:'rec:close',cls:'q'})))}

/* the form: a decision in one's own words */
function form(S,redraw){const ta=h('textarea',{cls:'fl9',rows:'2','data-k':'dec9','aria-label':'What did you decide?',placeholder:'What did you decide?',maxlength:'400'});ta.value=R.text;
 ta.oninput=()=>{R.text=ta.value;go.className='k s'+(ta.value.trim()?'':' idle')};
 const send=async()=>{const was=R.text,t=was.trim();if(!t||R.busy)return;R.busy=true;try{const x=await A.decide9(S.sid,t);R.text=C.rest(R.text,was);if(!R.text.trim())R.form=null;R.err=null;C.say(x.said||'Written down.');R.recs.delete(S.sid)}catch(e){R.err=e.message}R.busy=false;redraw()};
 ta.onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();send()}if(e.key==='Escape'){R.form=null;redraw()}};
 const go=h('button',{cls:'k s'+(R.text.trim()?'':' idle'),on:send},'Write it down');
 if(!R.form)return null;requestAnimationFrame(()=>{if(R.form===S.sid&&document.activeElement!==ta&&ta.isConnected&&!R.focused){R.focused=1;ta.focus()}});
 return h('section',{cls:'ask9','aria-label':'Write down what you decided'},h('h3',{},'Write down what you decided'),ta,R.err?h('p',{cls:'warn',role:'alert'},R.err):null,
  h('p',{cls:'say9'},'Everyone in the session sees it, and each computer keeps it in the record.'),h('div',{cls:'btns9'},go,HUD.kit.ib('x','Not now',()=>{R.form=null;R.err=null;redraw()},{key:'rec:notnow',cls:'q'})))}

/* the hook: page.js draws the session's right column (#todo) and hands it here, with what it knows of the session */
R.todo=(S,todo,x)=>{if(!S?.sid||S.box)return;const me=x.me,L=x.live,redraw=x.redraw,sid=S.sid;
 const mark=(L?.items?.length||0)+':'+(L?.ended?1:0)+':'+(S.s?.last_at||0),r=rec(sid,mark,redraw);
 const live=!!S.live&&!S.over,host=x.host,items=L?.items||[];
 if(R.form&&R.form!==sid){R.form=null;R.focused=0}
 /* the record open: it alone under the people, as the prototype draws it (moment 9): what the column said before is
    put out of sight while it is open, and Close brings it back */
 if(R.open===sid&&r){for(const c of todo.children)c.hidden=true;/* (the ending's box above, #next, is put out of sight by page.css while the record is open) */const el=record(r,me);todo.append(el);
  if(R.shown!==sid){R.shown=sid;requestAnimationFrame(()=>el.isConnected&&el.scrollIntoView({block:'nearest',behavior:C.still?.matches?'auto':'smooth'}))}return}
 if(R.shown===sid)R.shown=null;
 const cb=r&&S.role==='guest'&&live?cameBack(r):null;
 if(cb&&!R.gone.has(sid+':'+cb.back)&&Date.now()-cb.back<2*3600000)todo.append(since(r,cb,me,items));
 const ds=decisions(r,items);
 if(ds.length&&!(cb&&!R.gone.has(sid+':'+cb.back)))todo.append(h('div',{cls:'dec9'},...ds.slice(-3).map(d=>/* the time inside the sentence, so that it never stands alone on a line after the decision's last word */h('p',{},h('b',{},d.by===me?'You':d.by),` decided at ${hm(d.at)}: ${String(d.text).replace(/\s+$/,'')}${/[.!?]$/.test(String(d.text).trim())?'':'.'}`))));
 if(R.form===sid)todo.append(form(S,redraw));
 else if(live&&(host||S.role==='guest'))todo.append(h('div',{cls:'un9'},HUD.kit.act('pen','Write down a decision',()=>{R.form=sid;R.focused=0;redraw()},{key:'rec:write'})));
 if(!live&&r&&(r.turns||[]).length)todo.append(h('div',{cls:'un9'},HUD.kit.act('file','Read the record',()=>{R.open=sid;redraw()},{key:'rec:open:'+sid})))};

/* as the page goes (not when the browser only keeps it aside): goodbye, so its sessions hear "left" at once */
addEventListener('pagehide',e=>{if(!e.persisted)A.bye()});
}
