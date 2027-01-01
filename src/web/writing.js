'use strict';
/* Writing together in a live session (docs/page.md, "Writing together"; DESIGN.md moment 3).

   Under the box, while others are in the session, one line says who sees what of it, and the two ways to change
   that: "Show the words" (they see your words as you type them, in your colour, with your cursor) and "Write
   together" (they may type in your box too, each in their own colour). Off by default; "Hide them" ends it at once.
   Shown words appear in the others' column, under the names, with "Take in" for the one who drives; a box opened to
   you is a box you type in, in your colour, beside the writer's. Who sends is always the box's writer, as today: the
   driver sends to the agent, a guest offers it as a suggestion.

   The text of a box is the same list on every computer, whatever order changes come in (src/together_text.rs says
   how): each character has an id that never changes; typing sends only what changed, by those ids. An input method's
   composing is left alone until it ends; undo takes back this person's own last change, never another's. Nothing
   of a box that is not shown leaves this page: it is not sent, not kept. */
{
const C=HUD.core,A=HUD.api,{h}=C;
const W={};HUD.writing=W;
/* the box's owner sent it: what was in it goes from the box for everyone writing in it, not only from this page's field */
W.sent=ta=>{const b=ta?._w;if(b&&b.o===ME())local(b,ta)};
const ME=()=>C.me();

/* ---- the text (the same as together_text.rs) ---- */
const big=(a,b)=>a[0]!==b[0]?a[0]>b[0]:a[1]>b[1];
const same=(a,b)=>!!a&&!!b&&a[0]===b[0]&&a[1]===b[1];
function Doc(){this.ch=[];this.clock=0;this.wait=[]}
Doc.prototype={
 at(id){if(!id)return-1;for(let i=0;i<this.ch.length;i++){const c=this.ch[i];if(c.id[0]===id[0]&&c.id[1]===id[1])return i}return-1},
 text(){let s='';for(const c of this.ch)if(c.on)s+=c.c;return s},
 shown(){return this.ch.filter(c=>c.on)},
 top(op){return op.o==='i'?op.i[0]+[...op.s].length:op.t[0]},
 tryApply(op){
  if(op.o==='i'){let pos=0;if(op.a){const p=this.at(op.a);if(p<0)return false;pos=p+1}
   if(this.at(op.i)>=0)return true;
   [...op.s].forEach((c,k)=>{const id=[op.i[0]+k,op.i[1]];if(!k)while(pos<this.ch.length&&big(this.ch[pos].id,id))pos++;this.ch.splice(pos,0,{id,c,on:true,t:id});pos++});
  }else{const idx=[];for(const[c0,who,n]of op.r)for(let k=0;k<n;k++){const p=this.at([c0+k,who]);if(p<0)return false;idx.push(p)}
   for(const p of idx){const c=this.ch[p];if(big(op.t,c.t)){c.on=op.on;c.t=op.t}}}
  this.clock=Math.max(this.clock,this.top(op));return true},
 apply(op){if(!this.tryApply(op)){this.wait.push(op);if(this.wait.length>256)this.wait.shift();return}
  for(let took=true;took;){took=false;const w=this.wait;this.wait=[];for(const x of w){if(this.tryApply(x))took=true;else this.wait.push(x)}}},
 whole(){return this.ch.map(c=>[c.id[0],c.id[1],c.c,c.on,c.t[0],c.t[1]])},
 merge(w){let prev=null;for(const x of w||[]){const id=[x[0],x[1]];this.apply({o:'i',i:id,a:prev,s:x[2]});this.apply({o:'v',r:[[x[0],x[1],1]],on:x[3],t:[x[4],x[5]]});prev=id}},
 next(who,n){const id=[this.clock+1,who];this.clock+=Math.max(1,n);return id}};
/* ids as runs of consecutive counters of one writer */
const runs=ids=>{const out=[];for(const id of ids){const l=out[out.length-1];if(l&&l[1]===id[1]&&l[0]+l[2]===id[0])l[2]++;else out.push([id[0],id[1],1])}return out};
W.Doc=Doc;W.runs=runs;

/* ---- the boxes this page holds: key session + "\n" + whose ---- */
const BOX=new Map(),K=(s,o)=>s+'\n'+o;
/* this page's last word from Huddle about each session: who sees, whose Huddle is too old, who is not connected */
const SEES=new Map();
/* (who cannot see it changed: what is said of them is drawn again at once) */
const sees9=(sid,r)=>{const w=SEES.get(sid),k=x=>JSON.stringify([x?.old||[],x?.away||[]]);SEES.set(sid,{sees:r.sees||[],old:r.old||[],away:r.away||[],at:Date.now()});if(k(w)!==k(r))C.redraw()};
const box=(s,o)=>{let b=BOX.get(K(s,o));if(!b){b={s,o,doc:new Doc(),shown:false,open:false,carets:new Map(),undo:[],redo:[],view:[],els:new Set()};BOX.set(K(s,o),b)}return b};

/* what is sent: changes go at once; while one send is on its way, what follows waits and goes with the next, as one
   (so a busy Huddle never has a queue of single keys). A change Huddle did not get (it did not answer: busy, or
   starting again) goes again with the next: taken twice it changes nothing. */
const OUT=new Map();let busy=false,GOING=null;
const send=body=>{const k=K(body.session,body.owner);let o=OUT.get(k);if(!o){o={session:body.session,owner:body.owner,ops:[]};OUT.set(k,o)}
 if(body.shown!=null){o.shown=body.shown;o.open=body.open;o.whole=body.whole}
 if(body.ops)o.ops.push(...body.ops);if(body.caret){o.caret=body.caret;delete o.away}if(body.away){o.away=true;delete o.caret}
 return flush()};
async function flush(){if(busy)return;busy=true;try{while(OUT.size){const[k,o]=OUT.entries().next().value;OUT.delete(k);GOING=[k,o.ops];
  const body={session:o.session,owner:o.owner};if(o.shown!=null){body.shown=o.shown;body.open=o.open;body.whole=o.whole}if(o.ops.length)body.ops=o.ops;if(o.caret)body.caret=o.caret;if(o.away)body.away=true;
  try{const r=await A.writing(body);if(r&&(r.sees||r.old))sees9(body.session,r)}
  catch(e){if(!e.why&&/does not answer|not responding/.test(e.message)){/* again, before what came since */const n=OUT.get(k);OUT.delete(k);const m={...o,ops:[...o.ops,...(n?.ops||[])],caret:n?.caret||o.caret,away:n?.away||o.away};if(n?.shown!=null){m.shown=n.shown;m.open=n.open;m.whole=n.whole}const rest=[...OUT];OUT.clear();OUT.set(k,m);for(const[a,b]of rest)OUT.set(a,b);await new Promise(r=>setTimeout(r,500))}else C.say(e.message)}}}
 finally{busy=false;GOING=null}}
/* The box whole, as Huddle has it, in place of this page's copy. What this person wrote and Huddle does not have yet is
   put back into it, and the count of letters goes on from where it was: a letter is never given an id that another has
   (the two pages then never came to the same text again). */
const afresh=(k,b,whole)=>{const d=new Doc();d.merge(whole);for(const op of[...(GOING?.[0]===k?GOING[1]:[]),...(OUT.get(k)?.ops||[])])d.apply(op);d.clock=Math.max(d.clock,b.doc.clock);b.doc=d};

/* ---- a box someone types in: the textarea, and behind it the words in each writer's colour and the others' cursors ---- */
function viewOf(b){return b.doc.shown()}
function textOf(v){let s='';for(const c of v)s+=c.c;return s}
/* the cursor as ids: after the character before it */
const caretAt=(v,i)=>i>0&&v[i-1]?v[i-1].id:null;
const indexAfter=(v,id)=>{if(!id)return 0;const i=v.findIndex(c=>same(c.id,id));return i<0?null:i+1};
/* where a cursor stands when the character before it went: after the nearest one still shown before it */
function placeIn(b,id){const v=viewOf(b);if(!id)return 0;const i=indexAfter(v,id);if(i!=null)return i;const p=b.doc.at(id);for(let k=p-1;k>=0;k--){const c=b.doc.ch[k];if(c.on)return indexAfter(v,c.id)}return 0}

/* the person's own change of the box, read off the textarea: what differs from what it showed */
function local(b,ta){if(ta.dataset.ime==='1'||!b.shown&&b.o===ME())return;
 const was=b.view,from=textOf(was),to=ta.value;if(from===to)return;
 const A0=[...from],B0=[...to];let pre=0;while(pre<A0.length&&pre<B0.length&&A0[pre]===B0[pre])pre++;let suf=0;while(suf<A0.length-pre&&suf<B0.length-pre&&A0[A0.length-1-suf]===B0[B0.length-1-suf])suf++;
 const ops=[],gone=was.slice(pre,A0.length-suf).map(c=>c.id),ins=B0.slice(pre,B0.length-suf).join('');
 if(gone.length)ops.push({o:'v',r:runs(gone),on:false,t:b.doc.next(ME(),1)});
 if(ins){const a=pre?was[pre-1].id:null;ops.push({o:'i',i:b.doc.next(ME(),[...ins].length),a,s:ins})}
 for(const op of ops)b.doc.apply(op);
 /* undo: typing within a second is one step */
 const now=Date.now(),u=b.undo[b.undo.length-1],step={at:now,ins:ops.filter(o=>o.o==='i'),del:gone};
 if(u&&now-u.at<1000&&!gone.length&&!u.del.length){u.ins.push(...step.ins);u.at=now}else b.undo.push(step);b.redo=[];if(b.undo.length>200)b.undo.shift();
 b.view=viewOf(b);
 if(b.shown||b.o!==ME())send({session:b.s,owner:b.o,ops,caret:{a:caretAt(b.view,ta.selectionStart)}});
 paint(b)}

/* undo and redo: this person's own last change, taken back by ids; another's words stay */
function undo(b,ta,back){const st=back?b.undo.pop():b.redo.pop();if(!st)return;
 const mine=st.ins.flatMap(o=>[...o.s].map((_,k)=>[o.i[0]+k,o.i[1]]));
 const ops=[];if(mine.length)ops.push({o:'v',r:runs(mine),on:!back,t:b.doc.next(ME(),1)});if(st.del.length)ops.push({o:'v',r:runs(st.del),on:back,t:b.doc.next(ME(),1)});
 for(const op of ops)b.doc.apply(op);(back?b.redo:b.undo).push({...st,at:0});
 const v=viewOf(b),first=v.findIndex(c=>(back?st.del:mine).some(id=>same(id,c.id)));
 put(b,ta,first<0?null:first+(back?st.del:mine).length);
 if(b.shown||b.o!==ME())send({session:b.s,owner:b.o,ops,caret:{a:caretAt(b.view,ta.selectionStart)}})}

/* the doc into the textarea, keeping this person's cursor by ids (an input method's composing is never touched) */
function put(b,ta,at){if(ta.dataset.ime==='1'){b.dirty=true;return}
 const was=b.view,s0=ta.selectionStart,s1=ta.selectionEnd,a=caretAt(was,s0),z=caretAt(was,s1);
 b.view=viewOf(b);const t=textOf(b.view);
 if(ta.value!==t){ta.value=t;ta.oninput?.call(ta,{writing:true})}
 if(document.activeElement===ta){const i=at!=null?at:placeIn(b,a),j=at!=null?at:placeIn(b,z);try{ta.setSelectionRange(i,Math.max(i,j))}catch(e){}}
 paint(b)}

/* behind the textarea: each writer's words in their colour (yours in ink), and each other writer's cursor in their colour */
function paint(b){for(const e of b.els){if(!e.isConnected){b.els.delete(e);continue}const bk=e.querySelector('.wbk9');if(bk)fill(b,bk,e.querySelector('textarea'))}}
function fill(b,bk,ta){const v=b.view.length||!b.doc.ch.length?b.view:viewOf(b),me=ME(),now=Date.now();
 const marks=new Map();for(const[p,c]of b.carets){if(p===me||now-c.at>30000)continue;const i=placeIn(b,c.a);(marks.get(i)||marks.set(i,[]).get(i)).push(p)}
 const out=[];let run=null,who=null;const flush=()=>{if(run!=null){const s=h('span',{},run);if(who!==me)s.style.color=C.col(who);out.push(s);run=null}};
 /* no name over a cursor: over the first line it covered the caption above the box, over any other the words of the
    line above. The cursor and the words are in the writer's colour, and the line under the box names who writes in it */
 const named=()=>false;
 v.forEach((c,i)=>{if(marks.has(i)){flush();for(const p of marks.get(i))out.push(cur(p,named(p)))}if(c.id[1]!==who){flush();who=c.id[1]}run=(run||'')+c.c});
 flush();if(marks.has(v.length))for(const p of marks.get(v.length))out.push(cur(p,named(p)));out.push('\u200b');
 bk.replaceChildren(...out);
 /* with others' words or cursors in it, the textarea's own letters stand aside for the coloured ones behind */
 const many=v.some(c=>c.id[1]!==me)||marks.size>0;bk.hidden=!many;if(ta){/* an empty box keeps its own letters and its placeholder: only a cursor is drawn behind */ta.classList.toggle('wtx9',many&&v.length>0);if(many)match(ta,bk)}}
const cur=(p,named=true)=>{const e=h('i',{cls:'wcur9','aria-hidden':'true'},named?h('b',{},p):null);e.style.setProperty('--who',C.col(p));return e};
/* the coloured copy lies exactly under the letters typed */
function match(ta,bk){const s=getComputedStyle(ta);for(const k of['fontFamily','fontSize','fontWeight','lineHeight','letterSpacing','paddingTop','paddingRight','paddingBottom','paddingLeft','textIndent','wordSpacing'])bk.style[k]=s[k];bk.style.width=ta.clientWidth+'px';bk.style.height=ta.clientHeight+'px';bk.style.top=ta.offsetTop+'px';bk.style.left=ta.offsetLeft+'px';/* clipped only when the box scrolls: a cursor's name over the first line stays in sight */bk.style.overflow=ta.scrollHeight>ta.clientHeight+1?'hidden':'visible';bk.scrollTop=ta.scrollTop}

/* a textarea becomes a box written together: its changes go by ids, its undo is its writer's own */
function bind(b,ta){if(ta._w===b){return}ta._w=b;
 const on=()=>{if(ta._w===b)local(b,ta)};
 let mk=0,mkT=null;const mark=()=>{if(b.o!==ME()||QUIET.has(b.s))return;const now=Date.now();if(now-mk>1000){mk=now;A.writing({session:b.s,owner:ME(),writing:true}).catch(()=>{})}
  clearTimeout(mkT);mkT=setTimeout(()=>{mk=0;A.writing({session:b.s,owner:ME(),writing:false}).catch(()=>{})},1500)};
 ta.addEventListener('input',e=>{if(ta._w===b&&b.o===ME()&&(SEES.get(b.s)?.sees||[]).length)mark();if(e.isComposing)return;on()});
 ta.addEventListener('scroll',()=>{const bk=ta.parentElement?.querySelector(':scope>.wbk9');if(bk)bk.scrollTop=ta.scrollTop});
 ta.addEventListener('compositionstart',()=>{ta.dataset.ime='1'});
 ta.addEventListener('compositionend',()=>{ta.dataset.ime='';on();if(b.dirty){b.dirty=false;put(b,ta)}});
 ta.addEventListener('beforeinput',e=>{if(ta._w!==b||!b.shown&&b.o===ME())return;if(e.inputType==='historyUndo'||e.inputType==='historyRedo'){e.preventDefault();undo(b,ta,e.inputType==='historyUndo')}});
 ta.addEventListener('keydown',e=>{if(ta._w!==b||!b.shown&&b.o===ME())return;const z=(e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==='z',y=(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y';if(z||y){e.preventDefault();undo(b,ta,z&&!e.shiftKey)}});
 let last=0,tm=null;const caret=()=>{if(ta._w!==b||document.activeElement!==ta||!(b.shown||b.o!==ME()))return;const go=()=>{last=Date.now();tm=null;send({session:b.s,owner:b.o,caret:{a:caretAt(b.view,ta.selectionStart)}})};if(Date.now()-last>100)go();else if(!tm)tm=setTimeout(go,100)};
 document.addEventListener('selectionchange',caret);ta.addEventListener('focus',caret);
 ta.addEventListener('blur',()=>{if(ta._w===b&&(b.shown||b.o!==ME()))send({session:b.s,owner:b.o,away:true})})}

/* ---- Huddle says: a change, a cursor, a whole box, a box no longer shown ---- */
/* the marks that someone writes (never their words): who, until when; and the sessions where this person writes unseen */
const MARKS=new Map(),QUIET=new Set();
function marksPaint(){const ends=C.$('#ends');if(!ends)return;const now=Date.now();
 for(const e of ends.querySelectorAll('.end[data-p]')){const p=e.dataset.p,sp=e.querySelector(':scope>span');if(!sp)continue;const on=[...MARKS].some(([k,t])=>k.endsWith('\n'+p)&&t>now);
  const m=sp.querySelector('.wmk9'),f=sp.firstChild;/* "alice typing" while they type, in place of the plain "watching"/"follows" (prototype, moment 3); what else the row says stays */if(on&&!m){if(f?.nodeType===3&&/^(?:follows|watching)$/.test(f.data.trim())){sp._f9=f.data;f.data=''}sp.append(h('span',{cls:'wmk9'},sp.textContent.trim()?', typing':'typing'))}else if(!on&&m){m.remove();if(sp._f9&&sp.firstChild?.nodeType===3&&!sp.firstChild.data)sp.firstChild.data=sp._f9;sp._f9=null}}}
setInterval(marksPaint,1000);
W.got=m=>{if(m.mark!=null&&m.session&&m.who){const k=K(m.session,m.who);if(m.mark)MARKS.set(k,Date.now()+3500);else MARKS.delete(k);marksPaint();return}
 if(!m.session||!m.owner)return;const k=K(m.session,m.owner);
 if(m.gone){const b=BOX.get(k);if(b&&m.owner!==ME()){BOX.delete(k);C.redraw()}return}
 const b=box(m.session,m.owner),was=b.shown,wasOpen=b.open;
 if(m.whole){if(m.owner!==ME())afresh(k,b,m.whole);else b.doc.merge(m.whole);b.carets=new Map((m.carets||[]).map(x=>[x.who,{a:x.caret?.a||null,at:Date.now()}]))}
 for(const op of m.ops||[])b.doc.apply(op);
 if(m.by&&m.by!==ME()){if(m.away)b.carets.delete(m.by);else if(m.caret)b.carets.set(m.by,{a:m.caret.a||null,at:Date.now()})}
 /* what the writer lets others do comes from the box's writer (through the host), never from an echo of this person's own change */if(m.shown!=null&&(m.set||m.owner!==ME()&&m.by!==ME())){b.shown=!!m.shown;b.open=!!m.open}
 const ta=[...b.els].map(e=>e.querySelector('textarea')).find(Boolean)||(m.owner===ME()?C.$('#msg'):null);
 if(ta&&ta._w===b)put(b,ta);else{b.view=viewOf(b);paint(b)}
 for(const e of document.querySelectorAll('.wsh9'))if(e._w===b)words(b,e);
 const drawn=b.open?OPEN.get(k)?.isConnected:[...document.querySelectorAll('.wsh9')].some(e=>e._w===b);
 if(was!==b.shown||wasOpen!==b.open||b.shown&&m.owner!==ME()&&!drawn)C.redraw()};

/* the page opens a live session: what is shown in it now */
const asked=new Map();
function ask(sid){const t=asked.get(sid)||0;if(Date.now()-t<4000)return;asked.set(sid,Date.now());
 A.writingGet(sid).then(r=>{if(!r)return;sees9(sid,r);let ch=false;
  for(const x of r.boxes||[]){const b=box(sid,x.owner);if(x.owner===ME()&&b.shown)continue;afresh(K(sid,x.owner),b,x.whole);b.shown=!!x.shown;b.open=!!x.open;b.view=viewOf(b);ch=true;/* your own box, shown since before this page came: the box reads what they see */if(x.owner===ME()){const ta=C.$('#msg');if(ta&&ta._w===b){b.view=[];put(b,ta)}}}
  W.bytes={out:r.bytes_out,in:r.bytes_in,fout:r.frames_out,fin:r.frames_in};if(ch)C.redraw()}).catch(()=>{})}
W.stats=sid=>A.writingGet(sid);
/* every few seconds while boxes are shown: what this page holds is made whole with what Huddle holds (a change the
   stream did not bring is taken; nothing typed here is lost, the two are joined) */
setInterval(()=>{if(document.hidden)return;const S=new Set([...BOX.values()].filter(b=>b.shown||b.o!==ME()).map(b=>b.s));
 for(const sid of S)A.writingGet(sid).then(r=>{if(!r)return;if(r.sees||r.old)sees9(sid,r);
  for(const x of r.boxes||[]){const b=BOX.get(K(sid,x.owner));if(!b)continue;const t0=b.doc.text();b.doc.merge(x.whole);if(b.doc.text()!==t0){const ta=[...b.els].map(e=>e.querySelector('textarea')).find(Boolean);if(ta&&ta._w===b)put(b,ta);else{b.view=viewOf(b);paint(b)}for(const e of document.querySelectorAll('.wsh9'))if(e._w===b)words(b,e)}}}).catch(()=>{})},3000);

/* ---- what the session's page draws: who sees what of your box, on the line over it, and the others' shown boxes ---- */
/* S: the session as page.js has it; todo: its column of things to do; ta: your box (null when you cannot write) */
W.room=(S,todo,ta,line)=>{if(!S?.live||!S.sid)return;const sid=S.sid,me=ME();ask(sid);requestAnimationFrame(marksPaint);
 const here=(S.info?.people||[]).filter(p=>p.connected!==false).map(p=>p.name),others=here.filter(p=>p!==me);
 const drives=S.driver===me||!S.driver&&S.host===me;
 /* the others' boxes shown to you: under the line about your own box, never between it and your box. A box opened to
    write in together belongs to the one who drives: once the wheel has passed from its writer it is not drawn (its
    writer's page closes it) */
 const theirs=[];for(const b of BOX.values()){if(b.s!==sid||b.o===me||!b.shown||!here.includes(b.o))continue;if(b.open&&S.driver&&b.o!==S.driver)continue;theirs.push(b.open?openBox(S,b,drives):shownBox(S,b,drives))}
 const put0=(...e)=>{const f=todo.children[todo._w9at??0]||null;for(const x of e)todo.insertBefore(x,f)};
 if(!ta){put0(...theirs);return}
 const mine=box(sid,me);bind(mine,ta);if(!mine.shown){mine.view=[];}
 if(!others.length){if(mine.shown){mine.shown=false;mine.open=false}put0(...theirs);return}
 /* the wheel passed from you while your box was open to the others: it closes, so the one who drives has one box */
 if(mine.open&&!drives){set(S,ta,false,false);return}
 const sv=SEES.get(sid),old=(sv?.old||[]).filter(p=>others.includes(p)),sees=others.filter(p=>!old.includes(p)),who=C.list?C.list(sees):sees.join(' and ');
 /* one control, always there while someone else is in it, so that nothing comes and goes as one types: it says how much
    the others see of what is written, and opened, the four ways: none of it, that one writes, the words, or write in it too */
 const at=mine.open?'open':mine.shown?'words':QUIET.has(sid)?'none':'mark',one=sees.length===1,ns=sees.length>3?`${sees.length} people`:who,v=(a,b)=>one?a:b;
 if(sees.length&&line&&HUD.screens.write?.modeBox){/* (none of them is connected now) */const later=sees.every(p=>(sv?.away||[]).includes(p)),MO=[['none','off',v('can\u2019t see you typing','can\u2019t see you typing'),'Typing indicator hidden.','Typing hidden'],['mark','pen',v('sees when you\u2019re typing','see when you\u2019re typing'),'Text stays hidden.','Typing indicator only'],['words','see',later?v('will see your draft once back','will see your draft once back'):v('sees your draft as you type','see your draft as you type'),'Only you can send it.','Live draft visible'],
   ...(drives||mine.open?[['open','team',v('can edit this draft with you','can edit this draft with you'),'Each in their own color. Only you can send it.','Shared draft editing']]:[])];MO.label='Draft visibility for teammates';
  line.append(HUD.screens.write.modeBox('sees:'+sid,ns,at,async to=>{if(to==='none'){QUIET.add(sid);A.writing({session:sid,owner:me,writing:false}).catch(()=>{})}else QUIET.delete(sid);
   if(to==='words'||to==='open')await set(S,ta,true,to==='open');else if(mine.shown)await set(S,ta,false,false);C.redraw()},false,MO))}
 const L=old.length?[say(`${C.list?C.list(old):old.join(' and ')}\u2019s Huddle version is too old for live drafts\u2014they\u2019ll only see messages once sent.`)]:[];
 /* (not connected now: that says nothing of their Huddle's age) */const off=(sv?.away||[]).filter(p=>others.includes(p));if(off.length)L.push(say(off.includes(S.host)?`${S.host}\u2019s machine is offline\u2014nobody sees your draft until it reconnects.`:`${C.list(off)} ${off.length>1?'are':'is'} offline and will see your draft once back.`));
 /* (said when the words are shown; and where nobody can see them, in place of the control that is not there) */const un=L.length&&(mine.shown||mine.open||!sees.length)?h('div',{cls:'un9 unx9 wun9'},L):null;put0(...(un?[un]:[]),...theirs);
 /* your own box, when others type in it: their words in their colour behind your letters */
 const wrap=ta.parentElement;if(wrap&&(mine.open||mine.shown)){let bk=wrap.querySelector(':scope>.wbk9');if(!bk){bk=h('div',{cls:'wbk9','aria-hidden':'true'});wrap.insertBefore(bk,ta)}wrap.classList.add('wrel9');mine.els.add(wrap);requestAnimationFrame(()=>fill(mine,bk,ta))}};

const say=t=>h('p',{cls:'say9'},t);
/* two words one can do, as the prototype has them: "Write unseen · Show the words". Where the column is too narrow
   for both on one line, the second goes under the first and no dot is left at the end of a line (writing together
   is offered once the words are shown) */
const ch=(...L)=>{const p=h('p',{cls:'say9 ch9'},L.flatMap((x,i)=>i?[h('span',{cls:'dot9','aria-hidden':'true'},'\u00b7'),x]:[x]));
 const fit=()=>{if(!p.isConnected)return;for(const d of p.querySelectorAll('.dot9'))d.style.visibility=d.nextElementSibling.offsetTop>d.previousElementSibling.offsetTop+2?'hidden':''};
 requestAnimationFrame(fit);if(window.ResizeObserver)new ResizeObserver(fit).observe(p);return p};
/* (docs/look.md) an action is the kit's icon with its word, never an underlined word; one that goes to a place stays a link */
const ICON9=t=>/^Open |^and \d|^and [a-z]+ more/.test(t)?null:/^Take (it )?back|^Withdraw/.test(t)?'back':/^Not now|^Do not send|^Decline/.test(t)?'no':/^Stop/.test(t)?'stop':/^Follow/.test(t)?'see':/^Done/.test(t)?'ok':/^Hide/.test(t)?'off':/^End/.test(t)?'end':/^Copy/.test(t)?'copy':/^Let .*see/.test(t)?'see':/^Let /.test(t)?'hand':/join|^Join/.test(t)?'into':/^Host/.test(t)?'start':/^(?:Write|Edit) alone/.test(t)?'pen':/^(?:Write|Edit) together/.test(t)?'team':/^Write unseen/.test(t)?'off':/^(?:Show|Share)/.test(t)?'see':/^Cancel/.test(t)?'x':null;
const kl9=(pre,t,on,o={})=>{const i=typeof t==='string'?ICON9(t):null;if(!i)return null;const b=HUD.kit.act(i,t,on,{key:pre+':'+(o['aria-label']||t),label:o['aria-label'],more:o['aria-expanded']});for(const k of ['id','title'])if(o[k])b[k]=o[k];return b};
const lnk=(t,f)=>kl9('wr',t,f)||h('button',{cls:'lnk',on:f},t);
async function set(S,ta,shown,open){const b=box(S.sid,ME());
 if(shown&&!b.shown){/* the words as they stand become the box: from here on each change goes by ids */b.doc=new Doc();const t=ta.value;if(t)b.doc.apply({o:'i',i:b.doc.next(ME(),[...t].length),a:null,s:t});b.view=viewOf(b);b.undo=[];b.redo=[]}
 b.shown=shown;b.open=open;
 await send({session:S.sid,owner:ME(),shown,open,whole:shown?b.doc.whole():[]});
 if(!shown){b.doc=new Doc();b.view=[];b.carets.clear();const bk=ta.parentElement?.querySelector(':scope>.wbk9');bk?.remove();ta.classList.remove('wtx9')}
 C.say(!shown?'Your draft is private again.':open?'Teammates can now edit your draft with you.':'Teammates can see your draft as you type.');C.redraw()}

/* someone's words, shown to you: as they write them, in their colour, with their cursor */
function words(b,e){const v=viewOf(b),c=b.carets.get(b.o),i=c&&Date.now()-c.at<30000?placeIn(b,c.a):-1,t=textOf(v);
 const p=e.querySelector('p');p.replaceChildren(i<0?t||'\u2026':h('span',{},t.slice(0,[...t].slice(0,i).join('').length)),i<0?'':cur(b.o,false),i<0?'':t.slice([...t].slice(0,i).join('').length))}
function shownBox(S,b,drives){const e=h('div',{cls:'q wsh9'},h('small',{},`${b.o}\u2019s draft for ${S.label||'this session'} (live view)`),h('p',{}),
  drives?h('div',{},h('button',{cls:'k s',on:()=>takeIn(b)},'Pull in')):null);e.style.setProperty('--who',C.col(b.o));e._w=b;words(b,e);return e}
/* a box opened to you: you type in it, in your colour; its writer sends it */
const OPEN=new Map();
function openBox(S,b,drives){let e=OPEN.get(K(b.s,b.o));
 if(!e){const ta=h('textarea',{rows:1,maxlength:16000,'data-k':'wbox:'+b.o,'aria-label':`${b.o}\u2019s shared draft`,placeholder:`Edit with ${b.o}`});
  const wrap=h('div',{cls:'wrel9'},h('div',{cls:'wbk9','aria-hidden':'true'}),ta);
  e=h('div',{cls:'q wop9'},h('small',{},`${b.o}\u2019s shared draft. Your edits appear in your color; ${b.o} sends it.`),wrap,h('div',{cls:'wtk9'}));
  ta.onkeydown=ev=>ev.stopPropagation();const fit=()=>{ta.style.height='0';ta.style.height=ta.scrollHeight+'px'};ta.oninput=fit;
  bind(b,ta);b.els.add(wrap);OPEN.set(K(b.s,b.o),e)}
 e.style.setProperty('--who',C.col(b.o));e.style.setProperty('--mine',C.col(ME()));
 const ta=e.querySelector('textarea');b.els.add(e.querySelector('.wrel9'));
 const tk=e.querySelector('.wtk9');tk.replaceChildren(drives?h('button',{cls:'k s',on:()=>takeIn(b)},'Pull in'):'');
 requestAnimationFrame(()=>{put(b,ta);ta.oninput?.()});return e}
/* the driver takes someone's shown words into their own box (prototype: Take in) */
function takeIn(b){const ta=C.$('#msg');if(!ta)return;const t=b.doc.text();if(!t.trim())return;ta.focus();const v=ta.value,sep=v&&!/\s$/.test(v)?' ':'';ta.setSelectionRange(v.length,v.length);
 /* as if typed: so a box shown or written together sends it as this person's change */
 if(!document.execCommand||!document.execCommand('insertText',false,sep+t)){ta.value=v+sep+t;ta.dispatchEvent(new Event('input'))}C.say(`Added ${b.o}\u2019s draft to your input.`)}

/* while an input method composes, the session's page waits to draw again */
W.composing=()=>document.activeElement?.dataset?.ime==='1';
}
