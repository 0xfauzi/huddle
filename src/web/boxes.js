'use strict';
/* Your own mailboxes on this computer, on This computer under how Huddle behaves here: the names a listen made, and
   terminal. Each is one sentence: its name, when it was last used, what is unread and from whom, whether a listen
   waits on it now; at the right, an icon for each thing that can be done to it. A change first says, in Huddle's own words, what
   happens to the mail in it and to mail sent to its name later (asked without `sure`), and is done by the button
   under that sentence. Bringing one back is done at once: nothing is lost by it. */
{
const C=HUD.core,D=HUD.draw,API=HUD.api,{h}=C;
let L=null,loading=null,err=null;
const ui={ask:null,will:null,typed:'',said:null,bad:null};
let again=null;async function load(){if(loading)return again||(again=loading.then(()=>{again=null;return load()}));loading=(async()=>{try{L=await API.mailboxes();err=null}catch(e){err=e.message}loading=null;C.redraw()})();return loading}
/* read again while in view (a listen starts or ends, mail comes), never while a change is being asked */
setInterval(()=>{if(document.visibilityState==='visible'&&document.querySelector('#comp .bx9')&&!ui.ask&&!loading){const was=JSON.stringify(L);API.mailboxes().then(l=>{if(JSON.stringify(l)!==was&&!ui.ask){L=l;C.redraw()}}).catch(()=>{})}},5000);
const ago=t=>{const s=Math.max(0,(Date.now()-t)/1000);if(s<60)return'just now';if(s<3600){const m=Math.round(s/60);return`${m} minute${m===1?'':'s'} ago`}if(s<86400){const n=Math.round(s/3600);return`${n} hour${n===1?'':'s'} ago`}const d=Math.round(s/86400);return d===1?'yesterday':`${d} days ago`};
const unread=b=>b.unread===0?'nothing unread':`${b.unread} unread${b.held?` (${b.held} held for you)`:''}${b.from.length?', from '+C.list(b.from):''}`;
const cancel=()=>{ui.ask=null;ui.will=null;ui.typed='';ui.bad=null;C.redraw()};
/* what a change would do, as Huddle says it; then the question with its button */
async function will(name,act,to){ui.bad=null;ui.said=null;ui.badFor=name;try{const r=await API.mailbox(name,act,to,false);ui.ask={name,act,to};ui.will=r.said}catch(e){ui.bad=e.message}C.redraw()}
async function act(name,act,to){ui.bad=null;ui.badFor=name;try{const r=await API.mailbox(name,act,to,true);ui.said=r.said;ui.ask=null;ui.will=null;ui.typed=''}catch(e){ui.bad=e.message}await load()}
const Q={rename:(n,to)=>[`Rename ${n} to ${to}?`,'Rename it',`Keep ${n}`],archive:n=>[`Put ${n} away?`,'Put it away','Keep it here'],retire:n=>[`Retire ${n}?`,'Retire it','Keep it']};
function asking(b){const a=ui.ask;if(!a||a.name!==b.name)return null;
 if(a.act==='rename'&&!ui.will){const go=()=>{const t=ui.typed.trim();if(!t){ui.bad='Type its new name first.';ui.badFor=b.name;C.redraw();return}will(b.name,'rename',t)};
  const f=D.field('sm mono','New name for '+b.name,{placeholder:'its new name',value:ui.typed,input:v=>{ui.typed=v},max:64,enter:go});requestAnimationFrame(()=>{if(f.isConnected&&!f.value)f.focus({preventScroll:true})});
  return h('div',{cls:'bx9f'},f,D.row(D.btn('Rename',go,'k o'),HUD.kit.ib('x','Cancel',cancel,{key:'bx:cancel',cls:'q'})))}
 if(!ui.will)return null;const[q,yes,keep]=Q[a.act](b.name,a.to);return D.sure(q,ui.will,yes,()=>act(b.name,a.act,a.to),keep,cancel)}
function one(b){const name=h('b',{},b.name),out=[];
 const L9=(i,t,f)=>HUD.kit.ib(i,`${t} ${b.name}`,f,{key:`bx:${t}:${b.name}`,cls:'q',tip:t});
 const doing=b.own?null:h('span',{cls:'bx9a'},...(b.away?[L9('toback','Bring back',()=>act(b.name,'restore')),L9('bin','Retire',()=>will(b.name,'retire'))]:[L9('pen','Rename',()=>{ui.ask={name:b.name,act:'rename'};ui.will=null;ui.typed='';ui.bad=null;C.redraw()}),L9('folder','Put away',()=>will(b.name,'archive')),L9('bin','Retire',()=>will(b.name,'retire'))]));
 const listen=b.listening?' A listen waits on it now.':'';
 if(b.own)out.push(h('p',{cls:'sent2'},h('b',{},'Your own'),`, where teammates write to you: ${unread(b)}. Last used ${ago(b.last_used)}.`,listen));
 else if(b.away)out.push(h('div',{cls:'bx9r'},h('p',{cls:'sent2'},'Put away: ',name,`, ${unread(b)}, kept. Last used ${ago(b.last_used)}.`),doing));
 else out.push(h('div',{cls:'bx9r'},h('p',{cls:'sent2'},name,`, last used ${ago(b.last_used)}, ${unread(b)}.`,listen),doing));
 const q=asking(b);if(q)out.push(q);if(ui.bad&&ui.badFor===b.name)out.push(D.bad(ui.bad));return out}
HUD.boxes={load,part(){if(!L&&!loading&&!err)load();const b=h('div',{cls:'bx9'},h('h2',{cls:'h9 mt4'},'Your mailboxes here'));
 if(!L){b.append(err?D.say(err,'m'):HUD.teamdraw.rows('Reading your mailboxes'));return b}
 const live=L.boxes.filter(x=>!x.away),away=L.boxes.filter(x=>x.away);
 if(L.boxes.length<2)b.append(h('p',{cls:'say m'},`A script or agent here with a name of its own gets one too: teammates write to ${L.person}/ and that name.`));
 for(const x of [...live,...away])b.append(...one(x));
 if(L.gone.length)b.append(h('p',{cls:'sent2 m'},'Names given up, which no session takes: ',...L.gone.flatMap((g,i)=>[i?'; ':'',h('b',{},g.name),g.to?`, now ${g.to}`:', retired']),'.'));
 if(ui.said)b.append(D.done(ui.said));return b}};
}
