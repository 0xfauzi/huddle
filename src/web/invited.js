'use strict';
/* The invitation inside a live session, on the host's side (journey/CONTRACT.md, pictures 4 and 6). While nobody has
   opened it, its row stands under the host's strand, as the drawing has it: a hair from the strand to an open ring,
   "The person you invited", how long it works, Copy the invitation, Take it back, and what they get, word for word.
   Once someone opens it they arrive (their strand is the session's own drawing, page.js); here it says who came, by
   which computer, and the column at the right gains "Check that this is bob" (the twelve words, an extra check in their
   own time, on both screens) and "Invite someone else" (a new invitation, through Huddle's window). Nothing is drawn
   for a guest's own sessions, and nothing from another person goes in as markup. page.js calls I.place once per draw
   of a live session. */
{
const C=HUD.core,A=HUD.api,D=HUD.draw,h=(...a)=>C.h(...a);
const I={drawn:new Set,lists:new Map,texts:new Map,read:new Map,gone:new Map,copied:null,err:null,open:null,check:null,keys:new Map,people:null,peopleAt:0,busy:false};HUD.invited=I;
const K=()=>HUD.kit;
const hm=ms=>C.hm(ms);
/* until when it works, as a person says it: "until 18:34", "until tomorrow at 18:34" */
const until=ms=>{const d=new Date(ms),t=new Date();t.setHours(0,0,0,0);const n=Math.round((new Date(ms).setHours(0,0,0,0)-t)/86400000);return n<=0?`until ${hm(ms)}`:n===1?`until tomorrow at ${hm(ms)}`:`until ${C.dayWord(ms)} at ${hm(ms)}`};

/* ---- what Huddle says of this session's invitations: read when the session is drawn, again while one waits ---- */
const read=async sid=>{const was=I.read.get(sid);if(was&&performance.now()-was<(waiting(sid)||C.CODES.has('invite:'+sid)?3000:15000))return;I.read.set(sid,performance.now());
 try{const r=await A.invitedList(sid),L=(r.invitations||[]).filter(x=>x.session===sid||!x.session),old=JSON.stringify(I.lists.get(sid)||null);I.lists.set(sid,L);
  for(const x of L)if(x.state==='waiting'&&!I.texts.has(x.id))A.invitedText(x.id).then(t=>{I.texts.set(x.id,t);C.redraw()}).catch(()=>{});
  if(JSON.stringify(L)!==old){if(L.some(x=>x.state==='opened'&&JSON.stringify(old).indexOf(`"${x.id}"`)>=0&&!/"opened"/.test(old)))C.say(arrived(L.find(x=>x.state==='opened')));C.redraw()}}
 catch(e){/* an older Huddle has no invitations: nothing is drawn */if(e.why==='missing')I.lists.set(sid,[])}};
const waiting=sid=>(I.lists.get(sid)||[]).some(x=>x.state==='waiting');
setInterval(()=>{const sid=HUD.nav.shown();if(!sid||document.hidden)return;if(I.lists.has(sid))read(sid);/* the words are open: whether they were compared is read again, so the page says so once the window was answered */if(I.check)people()},3200);
const arrived=x=>x?.by?`${x.by.person} came in by your invitation, from ${x.by.machine}, at ${hm(x.by.at)}.`:'';
/* the people of the team, for whether words were compared: read now and then, not at every draw */
const people=async()=>{if(performance.now()-I.peopleAt<(I.check?3000:10000))return I.people;I.peopleAt=performance.now();try{I.people=await A.people();C.redraw()}catch(e){}return I.people};
/* true: words compared for every computer of theirs; false: not; null: not known yet */
const compared=p=>{const q=(I.people?.people||[]).find(x=>x.name===p);if(!q)return null;return q.machines?.length?q.machines.every(m=>m.compared===true):q.keys==='verified'};

/* ---- the message they get: Huddle's own words, drawn as text: the address grey, the line in the type for codes ---- */
const message=t=>{const L=String(t?.text||'').split('\n');return h('p',{cls:'iv9msg'},L.map((l,i)=>[i?h('br'):null,/^\s*hd2-/.test(l)?h('span',{cls:'mono iv9line'},l.trim()):l.split(/(\b(?:https?:\/\/)?github\.com\/\S+)/).map((x,j)=>j%2?h('span',{cls:'iv9addr'},x):x)]))};
/* copy: the whole message; where the browser does not let the page copy, the message is selected and the button says what to press */
const copy=async x=>{const t=I.texts.get(x.id)?.text;if(!t)return;try{await navigator.clipboard.writeText(t);I.copied={id:x.id,at:Date.now()};C.say('Copied. Send it to the person you want in the session.');C.redraw();setTimeout(()=>{if(I.copied?.id===x.id&&Date.now()-I.copied.at>=4000){I.copied=null;C.redraw()}},4200)}
 catch(e){const m=document.querySelector(`[data-iv="${CSS.escape(x.id)}"] .iv9msg`);if(m){const r=document.createRange();r.selectNodeContents(m);const s=getSelection();s.removeAllRanges();s.addRange(r)}const k=HUD.state?.os==='mac'?'Command C':'Ctrl C';/* the button says it, through the kit: it stays the same control */I.press={id:x.id,k};C.redraw();C.say(`This browser did not let the page copy it. The message is selected: press ${k}.`)}};
/* taking it back: at once, no window */
const back=async x=>{if(I.busy)return;I.busy=true;try{const r=await A.invitedBack(x.id);I.gone.set(x.id,Date.now());setTimeout(()=>C.redraw(),30100);C.say(r.said||'Taken back. Nobody can open it now.');I.read.delete(x.session);await read(x.session)}catch(e){I.err={id:x.id,t:e.message};C.say(e.message)}I.busy=false;C.redraw()};
/* another invitation into the same session: the window says what it gives, as the first one did */
const make=async(sid,may)=>{if(I.busy)return;I.busy=true;I.err=null;try{const r=await A.invitedMake(sid,may);if(r.confirm)C.showCode('invite:'+sid,r.confirm,r.said)}catch(e){I.err={id:'make:'+sid,t:e.message};C.say(e.message)}I.busy=false;I.open=null;C.redraw()};
I.confirmed=(where,s)=>{if(where.startsWith('invite:')){const sid=where.slice(7);I.read.delete(sid);read(sid);return true}if(where.startsWith('iv-check:')){I.check=null;I.peopleAt=0;people();return false}return false};

/* ---- the row under the strand (no turn yet) or in the column at the right (once turns stand there) ---- */
const rowOf=(S,x,wide)=>{const t=I.texts.get(x.id),cp=I.copied?.id===x.id,watch=x.may==='watch';
 return h('div',{cls:'iv9'+(wide?' w':''),'data-iv':x.id,role:'group','aria-label':'Your invitation'},
  h('b',{cls:'iv9who'},'The person you invited'),
  h('span',{cls:'iv9sub'},`Has not opened it yet. It works once, ${until(x.expires)}.${watch?' They can watch, and not write to Claude.':''}`),
  /* its two controls in one small place (docs/look.md): copy, and take back, which is at once */
  h('div',{cls:'iv9act'},K().btn('copy',cp?'Copied':I.press?.id===x.id?`Press ${I.press.k}`:'Copy the invitation',()=>copy(x),{key:'iv-copy',off:!t}),K().act('x','Take it back',()=>back(x),{key:'iv-back'})),
  I.err?.id===x.id?D.bad(I.err.t):null,
  t?[h('small',{cls:'iv9h'},'What they get'),message(t)]:null)};
/* how it ended, when nobody opened it: one grey line, and the way to another. Taken back here, it is said for half a minute
   (they did it themselves); run out, for an hour (it may be news): then the column says nothing of it */
const endOf=x=>x.state==='taken_back'?Date.now()-(I.gone.get(x.id)||0)<30000&&'You took the invitation back. Nobody can open it now.':x.state==='late'&&Date.now()-x.expires<36e5?`The invitation ran out at ${hm(x.expires)}; nobody opened it.`:null;

/* the hair from the host's strand to the ring, drawn once the row stands and again while the session scrolls under the strand */
/* the host's strand, as it is drawn: the shape on the line of their name; where it starts, and how thick it is a little after that */
const strandOf=host=>{const e=document.querySelector(`#ends .end[data-p="${CSS.escape(host||'')}"]`)?.getBoundingClientRect();if(!e)return null;const y=e.top+e.height/2;let to=null;
 for(const p of document.querySelectorAll('#braid path')){const r=p.getBoundingClientRect(),sw=p.getAttribute('stroke-width')?parseFloat(p.getAttribute('stroke-width')):0;if(r.width<60||Math.abs(r.top+r.height/2-y)>4||to&&to.x<=r.left-sw/2)continue;
  const m=p.getScreenCTM(),in9=d=>p.isPointInFill(new DOMPoint(r.left+24,y+d).matrixTransform(m.inverse()));to={x:r.left-sw/2,y:r.top+r.height/2,t:sw?sw/2:in9(r.height/2-2)?r.height/2:2}}return to};
function hairNow(cell){const st=strandOf(cell.dataset.h),ring=cell.querySelector('.iv9who'),was=cell.querySelector('.iv9hair'),top=document.getElementById('scroll')?.scrollTop||0;if(!st)return was?.remove();
 /* the ring stands 76 px under the strand, as drawn: the row's top space is set from where the strand is, and kept while the session is scrolled (the strand stands still then) */const k=cell.dataset.iv;if(top<1){const rr=ring.getBoundingClientRect(),d=st.y+76-(rr.top+rr.height/2);if(Math.abs(d)>.5)cell.style.paddingTop=Math.max(0,parseFloat(getComputedStyle(cell).paddingTop)+d)+'px';I.pad=[k,cell.style.paddingTop]}else if(I.pad?.[0]===k&&cell.style.paddingTop!==I.pad[1])cell.style.paddingTop=I.pad[1];
 const cr=cell.getBoundingClientRect(),rr=ring.getBoundingClientRect(),sy=st.y-cr.top,rx=rr.left-cr.left-18,y0=10+st.t+3,y1=rr.top+rr.height/2-st.y+10,a=st.x-cr.left+24;
 /* (gone up to the strand or under it: nothing is between the two any more) */if(y1<y0+22)return was?.remove();
 const s=D.svg(Math.ceil(rx+10),Math.ceil(y1+10));s.classList.add('iv9hair');s.style.top=`${sy-10}px`;s.style.left='0px';
 const p=D.fibre(`M${a} ${y0}C${a+50} ${y0} ${rx-58} ${y1} ${rx-6} ${y1}`,'var(--bar)',1.5);/* drawn in once for each invitation, not at every draw of the session */if(!I.drawn.has(k)){I.drawn.add(k);D.drawIn(p)}s.append(p,D.ring(rx,y1,'var(--bar)',{r:5,sw:2.5}));was?.remove();cell.prepend(s)}
const hair=(cell,host)=>{cell.dataset.h=host;requestAnimationFrame(()=>{if(cell.isConnected)hairNow(cell)})};
document.addEventListener('scroll',()=>{for(const c of document.querySelectorAll('#map .iv9.w'))hairNow(c)},{capture:true,passive:true});

/* the column at the right: who came by the invitation (and whether you checked it is them), another invitation */
const column=(S,L,todo,inRow)=>{const sid=S.sid,opened=L.filter(x=>x.state==='opened'&&x.by),cd=C.CODES.get('invite:'+sid),out=[];
 if(!inRow)for(const x of L.filter(x=>x.state==='waiting'))out.push(rowOf(S,x,false));
 for(const x of L.filter(x=>x.state==='taken_back'||x.state==='late').slice(-1))if(!L.some(y=>y.state==='waiting'||y.state==='opened'&&y.made>x.made)){const e=endOf(x);if(e)out.push(h('p',{cls:'iv9end'},e))}
 for(const x of opened){const p=x.by.person;if(!S.people.includes(p))continue;heard(S,p);const cmp=compared(p);if(cmp==null||I.check?.person===p)people();if(cmp&&I.check?.person===p)I.check=null;
  out.push(h('div',{cls:'iv9chk'},cmp?h('p',{cls:'iv9said'},`You compared words with ${p}.`):[K().act('same',`Check that this is ${p}`,()=>openCheck(p,sid),{key:'iv-check:'+p,more:String(I.check?.person===p)}),h('small',{},I.check?.person===p?null:'You have not compared words yet.')],I.check?.person===p&&!cmp?checkBox(p,true):null))}
 /* another person into this session */
 if(cd)out.push(h('div',{cls:'cw9b',role:'status'},h('strong',{cls:'mono'},cd.code),h('p',{},'Type this code into the window Huddle opened. It makes one more invitation into this session.')));
 else if(I.open===sid){const may=I.openMay||'write';out.push(h('div',{cls:'iv9mk',role:'group','aria-label':'Invite someone else'},h('p',{},'The next person can'),K().one({key:'iv-may',label:'What they can do',at:may,opts:[['write','write to Claude too','pen'],['watch','only watch','see']],set:v=>{I.openMay=v;C.redraw()}}),D.row(D.win(K().btn('invite','Get the invitation',()=>make(sid,may),{key:'iv-make'})),K().ib('x','Not now',()=>{I.open=null;C.redraw()},{key:'iv-notnow',cls:'q'}))))}
 else if(!L.some(x=>x.state==='waiting'))out.push(h('p',{cls:'iv9more'},K().act('invite',opened.length?'Invite someone else':'Invite someone',()=>{I.open=sid;I.openMay='write';C.redraw();requestAnimationFrame(()=>document.querySelector('.iv9mk [role=radio][aria-checked=true]')?.focus())},{key:'iv-more',more:'false'})));
 if(I.err?.id==='make:'+sid)out.push(D.bad(I.err.t));
 if(out.length)todo.append(h('section',{cls:'iv9col','aria-label':'Invitations'},out))};

/* Check that this is bob: the twelve words, the same on both screens; read aloud, and They all match goes through the window */
/* opening them tells the other person's page, which opens its own words for you beside the same session: both screens at
   once (a message with the session as its place and `check`, at most one in five minutes; it carries no words) */
I.told=new Map;I.heard=new Set;
const tell=(p,sid)=>{const t=I.told.get(p+'|'+sid);if(t&&Date.now()-t<300000)return;I.told.set(p+'|'+sid,Date.now());const me=HUD.state?.me||'Your teammate',lab=C.view()?.sessions?.find(x=>x.id===sid)?.label||'the session';
 HUD.screens.write?.sendToPerson?.(p,`${me} opened the twelve words to compare with you, in ${lab}. Yours are on your screen beside it: read them to each other.`,{session:sid,check:true}).catch(()=>{I.told.delete(p+'|'+sid)})};
const openCheck=async(p,sid,theirs)=>{if(I.check?.person===p&&!theirs){I.check=null;C.redraw();return}if(I.check?.person===p)return;I.check={person:p,keys:null};C.redraw();if(sid&&!theirs)tell(p,sid);
 try{I.check={person:p,keys:await A.keys(p)}}catch(e){I.check={person:p,err:e.message}}C.redraw()};
/* the other person opened theirs, about this session, in the last five minutes: yours open beside it, once */
const heard=(S,p)=>{const now=Date.now();for(const m of C.view()?.shown||[]){if(I.heard.has(m.id)||!m.place?.check||m.place.session!==S.sid||String(m.from).split('/')[0]!==p||now-m.at>300000)continue;/* (not known yet whether words were compared: asked, and read again at the next draw) */const cmp=compared(p);if(cmp==null){people();return}I.heard.add(m.id);if(cmp===false)openCheck(p,S.sid,true)}};
const checkBox=(p,host)=>{const k=I.check?.keys,cd=C.CODES.get('iv-check:'+p);if(I.check?.err)return D.bad(I.check.err);if(!k)return h('p',{cls:'iv9said',role:'status'},'Reading the words.');
 return h('div',{cls:'iv9w'},h('ol',{cls:'words n9 mono','aria-label':'The twelve words'},k.words.map(w=>h('li',{},w))),
  h('p',{},`The same twelve words are on ${C.poss(p)} screen now, beside this session. Read yours aloud, or ask ${p} to read theirs. One word wrong means another computer: then ${host?`take ${p} out of the session`:'leave the session, and tell '+p+' another way'}.`),
  cd?h('div',{cls:'cw9b',role:'status'},h('strong',{cls:'mono'},cd.code),h('p',{},'Type this code into the window Huddle opened.')):D.row(D.win(K().btn('same','They all match',async()=>{try{const r=await A.compare(p,k.digest);if(r.confirm)C.showCode('iv-check:'+p,r.confirm,r.said)}catch(e){C.say(e.message)}},{key:'iv-match:'+p})),K().ib('x','Not now',()=>{I.check=null;C.redraw()},{key:'iv-close:'+p,cls:'q'})))};

/* the guest who came in by an invitation: the same check from their side, in their own time */
const guestCheck=(S,todo)=>{const host=S.host;if(!host||S.isHost)return;const cmp=compared(host);if(cmp==null||I.check?.person===host)people();if(cmp==null)return;if(cmp){if(I.check?.person===host)I.check=null;return}
 todo.append(h('section',{cls:'iv9col','aria-label':'Check'},h('div',{cls:'iv9chk'},K().act('same',`Check that this is ${host}`,()=>openCheck(host,S.sid),{key:'iv-check:'+host,more:String(I.check?.person===host)}),I.check?.person===host?checkBox(host,false):h('small',{},'You have not compared words yet.'))))};

/* Ask to join (walk "new", 9): one press sends the ask, to the host's own page with the session as its place, never to
   their agent. Then the writing panel opens to the host about that session, empty, for a note if they want one; it shows
   the ask and how far it went. The host answers with "Let bob join" (write.js). */
I.asks=new Map;
I.asked=sid=>I.asks.get(sid)?.at?I.asks.get(sid):null;
const W=()=>HUD.screens.write;
/* write: the panel opens beside the project day; called from the panel's own way in (toPerson), it opens there at once */
I.askJoin=async(host,sx,proj,here)=>{const lab=sx.label||'it';if(I.asks.get(sx.id)?.busy)return;I.asks.set(sx.id,{busy:1,at0:Date.now(),host,proj});C.redraw();
 try{await W().sendToPerson(host,`Can I join ${lab}?`,{session:sx.id,ask:true});I.asks.set(sx.id,{at:Date.now(),host,proj});C.say(`Asked ${host} to let you join ${lab}.`)}
 catch(e){I.asks.delete(sx.id);C.say(`Not asked: ${e.message}`);C.failed?.('ask:'+sx.id,`Not asked: ${e.message}`);C.redraw();return}
 if(here)W().toPerson(host,proj,'',{session:sx.id});C.refetch?.(60);C.redraw()};
/* The ask on the project's day, in the row of the session it is about, and nothing opens over it: this person's strand comes
   from the right of now and stands as far from the host's as the ask has got (draw.js, reach). What is said is what the host's
   computer told: that it is there, that the host was told, that they saw it. A "Not now" is told as seen, no more */
I.askHere=(sx,proj,b,right)=>{const r=b?.getBoundingClientRect();I.from=r?.width?{sid:sx.id,t:performance.now(),w:r.width,h:r.height,right}:null;I.askJoin(sx.person,sx,proj)};
I.lastAsk=sx=>(C.view()?.messages||[]).filter(m=>m.dir==='sent'&&m.place?.ask&&m.place.session===sx.id).sort((a,b)=>b.at-a.at)[0]||null;
I.door=(sx,o)=>{const a=I.asks.get(sx.id),m=I.lastAsk(sx);if(!a&&!m||sx.end)return null;const p=sx.person,st=a?.busy?null:m?.stage,t=m?.stage_at?C.hm(m.stage_at):'',ans=m&&(st==='replied'||(C.view()?.messages||[]).some(q=>q.reply_to===m.id)),away=!sx.online||st==='offline';
 const[gap,said]=o.join?[0,'It runs now']:ans?[30,`${p} answered${t?' at '+t:''}`]:st==='seen'?[30,`${p} saw it at ${t}`]:away&&!['accepted','told','shown','handed_to_agent'].includes(st)?[190,`Goes when ${C.poss(p)} computer is back`]:st==='shown'?[66,`On ${C.poss(p)} Huddle page, not seen yet`]:st==='told'?[66,`${p} was told, and has not seen it yet`]:st==='accepted'||st==='handed_to_agent'?[104,`On ${C.poss(p)} computer, not seen yet`]:st==='rejected'||st==='expired'?[190,st==='expired'?'Nobody answered it for a day':`${C.poss(p)} Huddle did not take it`]:[190,'On its way'];
 const el=I.from?.sid===sx.id?performance.now()-I.from.t:1e9,f=el<760?{w:I.from.w,h:I.from.right?4:I.from.h,dy:I.from.right?0:13,right:I.from.right,ago:el}:null,new9=el<700,box=h('div',{cls:'door9'+(new9?' new9':'')+(o.stub?' sm9':''),'data-ask':st||(a?.busy?'going':'sent')},h('b',{},o.join?`${p} lets you in`:`You asked ${p} to let you in`),D.reach({key:'ask:'+sx.id,to:p,w:o.w,lead:o.lead,stub:o.stub,gap:o.stub?gap*.6:o.k?gap*o.k/* (a short row) */:gap,ring:gap===30,still:away||st==='rejected'||st==='expired',from:f}),
  h('div',{cls:'door9l'},h('span',{role:'status'},said),o.join?h('button',{cls:'k s','data-k':'door-join:'+sx.id,on:o.join},'Join'):a?.busy?null:ans?h('button',{cls:'lnk','data-k':'door-read:'+sx.id,on:()=>C.openSide({talk:sx.id})},'Read it'):st==='rejected'||st==='expired'||st==='seen'&&Date.now()-(m.stage_at||0)>36e5/* seen an hour ago and not answered: a "Not now" is not told, so asking once more is the way on */?h('button',{cls:'lnk','data-k':'door-again:'+sx.id,'aria-label':`Ask ${p} again to let you join ${sx.label||'the session'}`,on:()=>I.askHere(sx,o.proj)},'Ask again'):h('button',{cls:'lnk','data-k':'door-note:'+sx.id,'aria-label':`Add a note to your ask to join ${sx.label||'the session'}`,on:()=>{if(!I.asks.get(sx.id))I.asks.set(sx.id,{at:m.at,host:p,proj:o.proj});I.note(sx,o.proj)}},'Add a note')));if(new9)box.style.setProperty('--d9',`${Math.round(240-el)}ms`);return box};
/* the note goes to the same person about the same session: it points to it, and does not ask a second time */
I.note=(sx,proj)=>{const a=I.asks.get(sx.id);if(!a?.host)return;HUD.nav.project(proj||a.proj);requestAnimationFrame(()=>HUD.core.openSide({talk:sx.id,ask:1}))};
/* every way to ask through the writing panel (the project day's row, a person's panel) comes here first */
I.askFrom=(host,proj,place)=>{if(!W()?.sendToPerson)return false;const sx=(C.view()?.sessions||[]).find(x=>x.id===place.session)||{id:place.session,label:null};
 if(I.asks.get(sx.id)?.busy)return true;if(I.asks.get(sx.id)?.at){W().toPerson(host,proj,'',{session:sx.id});return true}I.askJoin(host,sx,proj,true);return true};
/* the button where Ask to join stood: Ask to join, Asking, or (asked) Add a note */
I.askLabel=(sx,one,nm)=>{const a=I.asks.get(sx.id);return a?.busy?'Asking':a?(one?'Add a note':`Add a note about ${nm}`):(one?'Ask to join':`Ask to join ${nm}`)};
I.askAct=(host,sx,proj)=>{const a=I.asks.get(sx.id);if(a?.busy)return;if(a)I.note(sx,proj);else{HUD.nav.project(proj);I.askJoin(host,sx,proj)}};

/* page.js, once per draw of a live session: o = {at, todo, kids, tiny, me, n} */
/* whether another invitation can be made now, as the press that opens the form for it (room.js: Ask someone in, Someone new) */
I.can=sid=>{const L=I.lists.get(sid);return L&&!L.some(x=>x.state==='waiting')?()=>{I.open=sid;I.openMay='write';requestAnimationFrame(()=>document.querySelector('.iv9mk [role=radio][aria-checked=true]')?.focus())}:null};
I.place=(S,o)=>{if(!S?.live||!S.sid)return;const sid=S.sid;if(o.me)read(sid);
 if(!o.me){if(S.host)heard(S,S.host);/* in now: an empty note asking to join this session has nothing left to say, and would stand over the session's own field */const ab=W()?.about?.();if(ab?.place?.session===sid&&!ab.written){I.asks.delete(sid);requestAnimationFrame(()=>{W().close();C.redraw()})}guestCheck(S,o.todo);return}
 const L=I.lists.get(sid);if(!L)return;const w=L.filter(x=>x.state==='waiting'),row=!S.turns.length&&!o.tiny&&w.length===1;
 /* no turn yet and one invitation waits: its row under your strand, and the words of the first cell say what comes */
 if(row){const none=o.kids.map(k=>k.querySelector?.('.none9 .said')).find(Boolean);if(none)none.textContent=`Ask ${S.ag||'Claude'} something, or wait for the person you invited.`;
  const cell=rowOf(S,w[0],true);o.at(cell,'2/-2',3);hair(cell,S.host)}
 column(S,L,o.todo,row)};
}
