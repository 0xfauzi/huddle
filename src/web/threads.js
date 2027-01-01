/* Questions and their answers in one conversation (docs/page.md, "Several questions at once"). A message carries the
   message it answers (`reply_to`); here the messages of one conversation are put together by it.
   - A thread is a message and every answer under it, to any depth. Its answers stand after it, whatever their clocks
     say (two computers' clocks differ: an answer is never drawn above what it answers).
   - Only what was mixed up is put together: a thread is folded when a message of another thread, or one answering
     nothing, came between its first and its last. A plain back and forth stays as it was, message after message.
   - A folded thread stands where its newest message would stand. Closed, it shows the question, the last answer, how
     many answers there are, and where the last one got to (its own line, as every message has); open, every answer
     stands in place under the question.
   - An answer whose question this computer does not have (cleared, gone with the days kept, or written on another
     computer) says so; answers to one such question stay together.
   The page keeps which threads are open in memory only, per conversation. */
'use strict';
{
const C=HUD.core,OPEN=new Set;
/* the key of the thread a message is in: its first question here, or the missing message its answers answer */
function group(L){
 const by=new Map(L.map(m=>[String(m.id),m])),up=m=>m.reply!=null&&String(m.reply)!==String(m.id)?String(m.reply):null;
 const key=new Map,root=m=>{if(key.has(m))return key.get(m);let x=m,n=0;const seen=new Set;while(n++<200){seen.add(x);const p=up(x);if(!p)break;const q=by.get(p);if(!q||seen.has(q)){key.set(m,q&&seen.has(q)?String(x.id):'gone:'+p);return key.get(m)}x=q}key.set(m,String(x.id));return key.get(m)};
 /* an answer stands after what it answers: its place is the later of its own time and just after its question's */
 const eff=new Map,at=m=>{if(eff.has(m))return eff.get(m);eff.set(m,m.at);const q=up(m)&&by.get(up(m));if(q&&q!==m)eff.set(m,Math.max(m.at,at(q)+1));return eff.get(m)};
 const order=L.map((m,i)=>[m,i]).sort((a,b)=>at(a[0])-at(b[0])||a[1]-b[1]).map(x=>x[0]);
 const T=new Map;order.forEach((m,i)=>{const k=root(m);let t=T.get(k);if(!t)T.set(k,t={key:k,items:[],first:i,last:i,gone:k.startsWith('gone:')});t.items.push(m);t.last=i});
 for(const t of T.values()){t.q=t.gone?null:t.items[0];t.answers=t.gone?t.items:t.items.slice(1);
  /* mixed: something of another thread came between its first and its last */
  t.mixed=t.answers.length>0&&order.slice(t.first+1,t.last).some(m=>root(m)!==t.key)}
 const out=[];order.forEach((m,i)=>{const t=T.get(root(m));if(t.mixed){if(i===t.last)out.push({t})}else out.push({m,gone:t.gone&&m===t.items[0]})});
 return{entries:out,threads:T,keyOf:id=>{const m=by.get(String(id));return m?root(m):null}};
}
/* the conversation's list: `one(m)` is the page's own drawing of one message (an li); `conv` names the conversation,
   `at` a message to bring into view (its thread opens), `answer(m)` what pressing Answer does for a thread whose
   newest message from the other side is m, `last` how many entries show before "N earlier" */
function list(L,one,o={}){const {h}=C,G=group(L),conv=o.conv||'',ok=k=>OPEN.has(conv+'\n'+k);
 if(o.at!=null){const k=G.keyOf(o.at);if(k&&G.threads.get(k)?.mixed)OPEN.add(conv+'\n'+k)}
 const E=G.entries,all=o.all||o.at!=null&&E.findIndex(e=>e.m?String(e.m.id)===String(o.at):e.t.items.some(m=>String(m.id)===String(o.at)))<E.length-(o.last||6),shown=all?E:E.slice(-(o.last||6));
 const gone=li=>{li.append(h('small',{cls:'gone9'},'It answers a message this computer does not have.'));return li};
 /* (only once the whole conversation as kept is read: until then its question may simply be older than the day) */
 const draw=e=>{if(e.m)return e.gone&&o.whole!==false?gone(one(e.m)):one(e.m);const t=e.t,open=ok(t.key),n=t.answers.length,last=t.answers[n-1],
   tg=(ev,low)=>{const was=OPEN.has(conv+'\n'+t.key),sc=scroller(ev?.currentTarget);if(was)OPEN.delete(conv+'\n'+t.key);else OPEN.add(conv+'\n'+t.key);o.redraw?.(t.key);
    /* closed from the button under the answers: the last answer ends where that button was, so the place is kept */
    if(was&&low&&sc)requestAnimationFrame(()=>{const n=[...document.querySelectorAll('li.th9')].find(x=>x.dataset.th===t.key),a=n&&[...n.querySelectorAll(':scope>.ans9>.a9')].pop();if(a)sc.scrollTop+=a.getBoundingClientRect().bottom-y0})};
   const li=h('li',{cls:'th9'+(open?' open':''),'data-th':t.key});
   const q=t.q?dot(one(t.q,'q')):h('li',{cls:'q9 none'},h('small',{},h('i',{cls:'dt9 no9','aria-hidden':'true'}),o.whole===false?'An earlier message':'A message this computer does not have'));q.classList.add('q9');
   const ans=(open?t.answers:[last]).map(m=>{const a=dot(one(m,'a'));a.classList.add('a9');return a});
   const more=n>1?h('li',{cls:'m9'},HUD.kit.act(open?'less':'more',open?'Show the last answer only':n===2?'Show both answers':`Show all ${n} answers`,tg,{key:`th9:more:${conv}:${t.key}`,more:String(open)})):null,
   /* a long thread open: it can be closed from under its answers too */
   less=open&&n>3?h('li',{cls:'m9 lo9'},HUD.kit.act('less','Show the last answer only',e=>tg(e,true),{key:`th9:low:${conv}:${t.key}`,more:'true'})):null;
   /* the button stays where it was pressed: above the answers, open or closed */
   const ol=h('ol',{cls:'ans9'},more,...ans,less);
   const them=o.answerTo?.(t);
   li.append(q,ol,them?h('p',{cls:'an9'},HUD.kit.act('msg',o.answerWords?.(them)||'Answer',()=>o.answer(them,t),{key:`th9:ans:${conv}:${t.key}`})):'');/* the asker's colour; a question not here: its asker is who its answers went to, when they all went to one person,
      else no one's (grey), never the answerer's */
   const to=t.q?null:[...new Set(t.items.filter(m=>'gone:'+String(m.reply)===t.key).map(m=>m.toHost||''))];
   li.style.setProperty('--th',t.q?C.col(t.q.fromHost):to.length===1&&to[0]?C.col(to[0]):'var(--mid)');
   RO?.observe(li);li.setAttribute('aria-label',`${t.q?'A question':'Answers'} and ${n===1?'its answer':`${n} answers`}`);return li};
 return{earlier:E.length-shown.length,count:E.length,all,ol:h('ol',{cls:G.entries.some(e=>e.t)?'mix9':null},shown.map(draw)),group:G}}
/* the field of a conversation answers one thread at a time: which, and the message the answer goes back to; it stops
   answering when that message is no longer there (cleared, or gone with the days kept) */
const ANS=new Map;
/* the thread's line, drawn once its thread is laid out and again when its size changes: from the question's dot into
   each answer's dot (draw.js D.branch). A thread whose question is not here starts at the top. */
/* (from the layout, not from where they are on the screen: rows that still glide to their place would give a line that misses its dots for good) */
const at=(e,li)=>{let x=e.offsetWidth/2,y=e.offsetHeight/2;for(let n=e;n&&n!==li;n=n.offsetParent){x+=n.offsetLeft;y+=n.offsetTop}return{x,y}};
const now=(e,li)=>{const a=e.getBoundingClientRect(),b=li.getBoundingClientRect();return{x:a.left+a.width/2-b.left,y:a.top+a.height/2-b.top}};
const line=(li,moving)=>{li.querySelector(':scope>svg.br9')?.remove();const as=[...li.querySelectorAll(':scope>.ans9>.a9 i.dt9')];if(!as.length||!HUD.draw?.branch)return;
 const q=li.querySelector(':scope>.q9 i.dt9'),w=moving?now:at,e=as.map(x=>w(x,li)),top=q?w(q,li):{x:4,y:0},g=HUD.draw.branch(top,e,'var(--th)',li.offsetWidth,li.offsetHeight);g.classList.add('br9');li.prepend(g)};
/* while its rows glide to their place (kit.js) the line goes with them: drawn each frame through the dots where they are,
   and once more from the layout when the last has come to rest */
const GO=new WeakSet,moves=li=>li.getAnimations({subtree:true}).some(a=>a.glide&&a.playState==='running'),
 follow=li=>{if(GO.has(li))return;GO.add(li);const step=()=>{const on=li.isConnected&&moves(li);if(li.isConnected)line(li,on);if(on)requestAnimationFrame(step);else GO.delete(li)};step()};
const RO=typeof ResizeObserver==='function'?new ResizeObserver(es=>{for(const x of es){if(!x.target.isConnected){RO.unobserve(x.target);continue}follow(x.target)}}):null;
/* a message's dot as an element of its own, so that the line meets it exactly */
const dot=li=>{const b=li.querySelector('small>b');if(b&&!b.querySelector('i.dt9'))b.prepend(C.h('i',{cls:'dt9','aria-hidden':'true'}));return li};
/* the scrolling box a node is in */
const scroller=n=>{for(let e=n?.parentElement;e;e=e.parentElement){const y=getComputedStyle(e).overflowY;if((y==='auto'||y==='scroll')&&e.scrollHeight>e.clientHeight)return e}return document.scrollingElement};
const answering=(conv,L)=>{const a=ANS.get(conv);if(!a)return null;const m=(L||[]).find(x=>String(x.id)===String(a.id));if(!m){ANS.delete(conv);return null}return{key:a.key,to:m}};
HUD.threads={group,list,isOpen:(conv,k)=>OPEN.has(conv+'\n'+k),answering,answer:(conv,key,m)=>ANS.set(conv,{key,id:m.id}),leave:conv=>ANS.delete(conv)};
}
