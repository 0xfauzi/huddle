'use strict';
/* Sessions that are not live: the door. One session on its own clock, ending at a door at now. People who joined are
   strands that braid into it (the driver thick). What they send is a mark on their strand; while it waits for you, a
   black line runs from the mark to the door and on into the words at the right, as long as it has waited. Copy carries
   it through the door; Drop cuts it. The wheel is lent for a time: the driver's strand runs on past now, pale, to the
   minute it comes back.
   Uses only HUD.core (h, sv, hm), HUD.draw (ring, curve, btn, lnk, pick, wcode) and HUD.clock (ribbon, bumps). */
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,{h,sv,hm,col,tint}=C;
const MIN=60000,T=(H,M)=>new Date(2026,11,22,H,M).getTime();
const ME='alice',nm=p=>p===ME?'You':p,Nm=p=>p===ME?'you':p;
const S={};HUD.sess=S;

/* ================================================================ sample data
   Every name, time and text is sample data. Where a number is Huddle's default it says so. */
/* tool calls of a turn: minutes after its start (what the activity log has of it), for the swelling */
const tools=(at,mins)=>mins.map(m=>at+m*MIN);
const REFUND={id:'refund',label:'refund-emails',agent:'codex',project:'payments-api',machine:'alice-laptop',folder:'~/code/payments',start:T(13,2),
 turns:[{at:T(13,2),by:'alice',text:'Send a refund email when a charge is refunded.',tools:tools(T(13,2),[1,2,4,5,7,9,12,14,15,19,22])},
  {at:T(13,31),by:'alice',text:'Use the template in templates/refund.txt, not a string in the code.',tools:tools(T(13,31),[1,2,3,6,8,11,14,16])},
  {at:T(13,59),by:'bob',via:true,text:'Add a test for a partial refund: the email must say the amount refunded, not the whole charge.',tools:tools(T(13,59),[1,3,4,5,7,9,10])},
  {at:T(14,12),by:'bob',via:true,drive:true,text:'When the mail server answers 421, try once more.',tools:tools(T(14,12),[1,2,3,5,6])}]};
/* which files each turn's tool calls changed (the activity log's targets), minutes after the turn began */
REFUND.files=[['src/mail/','refund.rs',[[13,4],[13,9],[13,15],[13,33],[13,42],[14,2],[14,14],[14,17]]],['templates/','refund.txt',[[13,33],[13,37]]],['tests/','refund.rs',[[14,3],[14,6],[14,9],[14,15]]],['src/mail/','send.rs',[[13,12],[14,14],[14,16],[14,18]]]];
const CAROL_W={p:'carol',at:T(14,16),text:'Back off before trying again: 2 seconds, then 4, then give up and log it.'};
const BOB_W={p:'bob',at:T(14,18),role:'prompt',text:'Then run the mail tests and show me what failed.'};
const CAROL_W2={p:'carol',at:T(14,19),text:'And keep the 421 in the log line, it helps support.'};
const DROPPED={p:'carol',at:T(13,55),fate:'dropped',fateAt:T(13,56),text:'Could lettre retry this for us?'};
const COPIED1={p:'bob',at:T(13,58),fate:'copied',fateAt:T(13,59),text:REFUND.turns[2].text};
const COPIED2={p:'bob',at:T(14,11),role:'prompt',fate:'copied',fateAt:T(14,12),text:REFUND.turns[3].text};
const ERRP={id:'errp',label:'error-pages',agent:'claude-code',project:'payments-api',machine:'alice-laptop',folder:'~/code/payments',start:T(13,40),
 turns:[{at:T(13,40),by:'alice',text:'Say what went wrong, in plain words, on the 502 page.',tools:tools(T(13,40),[1,2,4,5,8,10,12])},
  {at:T(14,0),by:'alice',text:'Same for 503 and 504. Keep the request id at the foot.',tools:tools(T(14,0),[1,2,3,5,7,9])},
  {at:T(14,22),by:'bob',direct:true,text:'Move the three texts into one file, errors.toml, and load it once at start.',tools:tools(T(14,22),[1,2,3,5,6,8])}]};
const RATE={id:'rate',label:'rate-limits',agent:'claude-code',project:'payments-api',machine:'alice-laptop',folder:'~/code/payments',start:T(11,2),
 turns:[{at:T(11,2),by:'alice',text:'Limit each customer to ten calls a second.',tools:tools(T(11,2),[2,4,7,9,13,17,22,26,31])},
  {at:T(12,10),by:'alice',text:'Answer 429 with Retry-After, in seconds.',tools:tools(T(12,10),[3,5,9,14,20,28,35,44])},
  {at:T(13,40),by:'alice',text:'Run the load test and keep the numbers in docs/limits.md.',tools:tools(T(13,40),[3,9,15,22,30,38,44])}]};

ERRP.files=[['templates/','502.html',[[13,42],[13,45]]],['templates/','503.html',[[14,2],[14,5]]],['src/','errors.rs',[[13,48],[14,8],[14,25],[14,28]]],['','errors.toml',[[14,24],[14,27]]]];
RATE.files=[['src/','limits.rs',[[11,6],[11,15],[11,24],[12,14],[12,30]]],['src/routes/','charge.rs',[[11,30],[12,20],[12,44]]],['docs/','limits.md',[[13,50],[14,10],[14,22]]]];
/* ================================================================ states
   Each state: what Huddle says (data) and what this page did (codes it shows, what it copied). The design is drawn
   from these alone. */
const base=(o)=>Object.assign({view:'host',s:REFUND,now:T(14,20),t0:T(13,0),host:null,rows:[],marks:[],turns:null,drive:[],lease:null,preview:null},o);
const hosting={at:T(13,40),page:true};
const G_BOB={p:'bob',since:T(13,44)},G_CAROL={p:'carol',since:T(13,52)};
const DRIVE_BOB=[{p:'alice',from:T(13,2)},{p:'bob',from:T(14,5)}];
const STATES={
/* ---- hosting a session of yours that is not live ---- */
'offer':()=>base({now:T(13,38),t0:T(13,0),turns:REFUND.turns.slice(0,2),drive:[{p:'alice',from:T(13,2)}],may:['bob','carol'],
  lede:['refund-emails runs in Codex, in your terminal. ',['Only you see it in full.']]}),
'offer-code':()=>Object.assign(STATES['offer'](),{code:'host',lede:['Host refund-emails? ',['Huddle\u2019s window asks you first.']]}),
'offer-nowin':()=>Object.assign(STATES['offer'](),{nowin:true}),
'offer-none':()=>Object.assign(STATES['offer'](),{may:[]}),
'hosted':()=>base({now:T(13,41),turns:REFUND.turns.slice(0,2),drive:[{p:'alice',from:T(13,2)}],host:hosting,may:['bob','carol'],anim:{rings:1},
  lede:['You host refund-emails. ',['bob and carol may join. Nobody has yet.']]}),
'joined':()=>base({now:T(13,53),turns:REFUND.turns.slice(0,2),drive:[{p:'alice',from:T(13,2)}],host:hosting,guests:[G_BOB,G_CAROL],anim:{join:'carol'},
  lede:['bob and carol are in refund-emails with you. ',['They see it in full and may suggest.']]}),
'waits':()=>base({turns:REFUND.turns,drive:DRIVE_BOB,host:hosting,guests:[G_BOB,G_CAROL],lease:{p:'bob',from:T(14,5),until:T(15,5)},
  marks:[DROPPED,COPIED1,COPIED2],wait:[CAROL_W],anim:{come:1},
  lede:['carol suggests something for Codex. ',['bob drives until 15:05.']]}),
'waits-many':()=>base({turns:REFUND.turns,drive:DRIVE_BOB,host:hosting,guests:[G_BOB,G_CAROL],lease:{p:'bob',from:T(14,5),until:T(15,5)},
  marks:[DROPPED,COPIED1,COPIED2],wait:[CAROL_W,BOB_W,CAROL_W2],
  lede:['Three things wait for you to copy into Codex. ',['The oldest is first.']]}),
'copied':()=>base({now:T(14,21),turns:REFUND.turns,drive:DRIVE_BOB,host:hosting,guests:[G_BOB,G_CAROL],lease:{p:'bob',from:T(14,5),until:T(15,5)},
  marks:[DROPPED,COPIED1,COPIED2,{...CAROL_W,fate:'copied',fateAt:T(14,21),fresh:true}],copied:CAROL_W,anim:{copy:'carol'},
  lede:['Copied. Paste it into Codex. ',['carol sees that you took it.']]}),
'copied-turn':()=>base({now:T(14,22),turns:[...REFUND.turns,{at:T(14,22),by:'carol',via:true,text:CAROL_W.text,fresh:true}],drive:DRIVE_BOB,host:hosting,guests:[G_BOB,G_CAROL],lease:{p:'bob',from:T(14,5),until:T(15,5)},
  marks:[DROPPED,COPIED1,COPIED2,{...CAROL_W,fate:'copied',fateAt:T(14,22)}],
  lede:['Codex is on carol\u2019s suggestion. ',['bob drives until 15:05.']]}),
'dropped':()=>base({now:T(14,21),turns:REFUND.turns,drive:DRIVE_BOB,host:hosting,guests:[G_BOB,G_CAROL],lease:{p:'bob',from:T(14,5),until:T(15,5)},
  marks:[DROPPED,COPIED1,COPIED2,{...CAROL_W,fate:'dropped',fateAt:T(14,21),fresh:true}],droppedNote:CAROL_W,
  lede:['Dropped. ',['carol sees that you did not take it. Nothing reached Codex.']]}),
/* ---- the wheel ---- */
'drive-pick':()=>base({now:T(14,4),turns:REFUND.turns.slice(0,3),drive:[{p:'alice',from:T(13,2)}],host:hosting,guests:[G_BOB,G_CAROL],marks:[DROPPED,COPIED1],
  pick:{p:'bob',mins:60},preview:{p:'bob',until:T(15,4)},lede:['Let bob drive for a while? ',['You still copy in each prompt.']]}),
'drive-code':()=>Object.assign(STATES['drive-pick'](),{code:'pass',lede:['Let bob drive until 15:04? ',['Huddle\u2019s window asks you first.']]}),
'driving':()=>base({now:T(14,6),turns:REFUND.turns.slice(0,3),drive:DRIVE_BOB,host:hosting,guests:[G_BOB,G_CAROL],marks:[DROPPED,COPIED1],
  lease:{p:'bob',from:T(14,5),until:T(15,5)},anim:{lease:1},lede:['bob drives refund-emails until 15:05. ',['Each prompt bob writes waits here for you.']]}),
'taken':()=>base({now:T(14,27),turns:REFUND.turns,drive:[...DRIVE_BOB,{p:'alice',from:T(14,24)}],host:hosting,guests:[G_BOB,G_CAROL],marks:[DROPPED,COPIED1,COPIED2,{...CAROL_W,fate:'copied',fateAt:T(14,21)}],
  backLease:{p:'bob',from:T(14,5),until:T(15,5)},anim:{back:1},taken:{p:'bob',at:T(14,24)},
  lede:['You drive again. ',['bob\u2019s prompts no longer wait for you; bob may still suggest.']]}),
'lease-ended':()=>base({now:T(15,12),t0:T(13,0),turns:REFUND.turns,drive:[...DRIVE_BOB,{p:'alice',from:T(15,5)}],host:hosting,guests:[G_BOB,G_CAROL],marks:[DROPPED,COPIED1,COPIED2,{...CAROL_W,fate:'copied',fateAt:T(14,21)}],
  ended:{p:'bob',at:T(15,5)},lede:['bob\u2019s hour ended at 15:05. ',['You drive again.']]}),
/* ---- halt: a Claude Code session after a take-back ---- */
'halt':()=>base({s:ERRP,now:T(14,34),t0:T(13,30),turns:ERRP.turns,drive:[{p:'alice',from:T(13,40)},{p:'bob',from:T(14,20)},{p:'alice',from:T(14,31)}],host:hosting,guests:[{p:'bob',since:T(14,14)}],
  halt:{at:T(14,31),why:'you took the wheel back while bob drove'},direct:true,
  lede:['error-pages stands still. ',['It waits for you to let it go on.']]}),
'halt-code':()=>Object.assign(STATES['halt'](),{code:'resume'}),
'halt-gone-on':()=>base({s:ERRP,now:T(14,42),t0:T(13,30),turns:ERRP.turns,drive:[{p:'alice',from:T(13,40)},{p:'bob',from:T(14,20)},{p:'alice',from:T(14,36)}],host:hosting,guests:[{p:'bob',since:T(14,14)}],
  halted:{at:T(14,31),until:T(14,35)},direct:true,anim:{resume:1},lede:['error-pages goes on. ',['Claude Code may use its tools again.']]}),
/* ---- hosting stops ---- */
'stopped':()=>base({now:T(14,29),turns:REFUND.turns,drive:[...DRIVE_BOB,{p:'alice',from:T(14,24)}],host:{...hosting,until:T(14,29),why:'you'},guests:[{...G_BOB,until:T(14,29)},{...G_CAROL,until:T(14,29)}],marks:[DROPPED,COPIED1,COPIED2,{...CAROL_W,fate:'copied',fateAt:T(14,21)}],
  anim:{stop:1},lede:['You no longer host refund-emails. ',['bob and carol were let go at 14:29.']]}),
'ended-page':()=>Object.assign(STATES['stopped'](),{host:{...hosting,until:T(14,29),why:'page'},lede:['Hosting ended at 14:29. ',['No Huddle page was open on this computer for half a minute.']]}),
'ended-restart':()=>Object.assign(STATES['stopped'](),{host:{...hosting,until:T(14,29),why:'restart'},lede:['Hosting ended at 14:29, ',['when Huddle started again on this computer.']]}),
/* ---- a process a restart left ---- */
'leftover':()=>base({s:RATE,view:'host',now:T(14,52),t0:T(11,0),turns:RATE.turns,drive:[{p:'alice',from:T(11,2)}],wasLive:true,restart:{at:T(14,28)},
  left:{pid:48211,since:T(11,2)},lede:['Claude Code still runs for rate-limits. ',['Huddle started again at 14:28 and no longer holds it.']]}),
'leftover-ended':()=>Object.assign(STATES['leftover'](),{now:T(14,53),leftEnded:T(14,53),left:null,anim:{end:1},lede:['Claude Code for rate-limits has ended. ',['It ran on its own from 14:28 to 14:53.']]}),
'leftover-refused':()=>Object.assign(STATES['leftover'](),{leftRefused:true}),
/* ---- your guest's side and following in full ---- */
'follow':()=>({view:'follow'}),
'follow-quiet':()=>({view:'follow',quiet:true}),
'follow-ended':()=>({view:'follow',ended:true}),
'follow-joined':()=>({view:'follow',joined:true}),
'follow-drive':()=>({view:'follow',joined:true,drives:true}),
/* ---- first sight: the project day ---- */
'day-offer':()=>({view:'day',k:'offer'}),
'day-waits':()=>({view:'day',k:'waits'}),
'day-halt':()=>({view:'day',k:'halt'}),
'day-leftover':()=>({view:'day',k:'leftover'}),
'day-follow':()=>({view:'day',k:'follow',me:'bob'}),
'day-followed':()=>({view:'day',k:'followed'}),
};
S.STATES=Object.keys(STATES);

/* ================================================================ drawing helpers */
const P=(d,cls,style)=>{const p=sv('path',{d});if(cls)p.setAttribute('class',cls);if(style)p.style.cssText=style;return p};
const line=(x1,y1,x2,y2,cls,style)=>P(`M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`,cls,style);
const dot=(x,y,c,r=4.2)=>sv('circle',{cx:x,cy:y,r,style:`fill:${c};stroke:var(--bg);stroke-width:1.5`});
const at=(e,x,y)=>{e.style.left=x+'px';e.style.top=y+'px';return e};
const sst=K.sst;

/* the ribbon of the session's work: it lies on the row of whoever drives, swells with the agent's tool calls, and
   crosses (an S over `cr` px) to the next driver's row. Returns one path per driver, each in that person's colour. */
function ribbon(g,o){const{X,Y,drive,moments,x1,cr}=o,segs=[];
 drive.forEach((d,i)=>{const a=X(d.from),b=i+1<drive.length?X(drive[i+1].from):x1;if(b>a)segs.push({p:d.p,a,b,prev:i?drive[i-1].p:null})});
 const ms=moments.map(X),bw=o.bw??6.5,amp=o.amp??7;
 const out=[];
 segs.forEach((s,i)=>{const pts=[],yA=s.prev?Y(s.prev):Y(s.p),yB=Y(s.p),xs=Math.max(s.a-cr/2,segs[0].a),xe=s.b+(i+1<segs.length?cr/2:0);
  for(let x=xs;x<=xe+.01;x+=2.5){const u=s.prev?sst((x-(s.a-cr/2))/cr):1,y=yA+(yB-yA)*u;const calm=s.prev&&x<s.a+cr/2?sst(Math.abs(x-s.a)/(cr/2)):1;const w=bw+K.bumps(x,ms,amp,o.sig??7)*Math.min(calm,i+1<segs.length&&x>s.b-cr/2?sst(Math.abs(x-s.b)/(cr/2)):1);
   /* thin to the row's line where the next driver takes over */
   const v=i+1<segs.length?1-sst((x-(s.b-cr/2))/cr):1,vin=s.prev?sst((x-(s.a-cr/2))/(cr*.6)):1;pts.push({x,y,w:Math.max(2.5,w*(.35+.65*v)*(.3+.7*vin))})}
  const d=K.ribbon(pts,{flatStart:true});
  const p=P(d,'tm-s',`fill:${col(s.p)}`);g.append(p);out.push({p,s});
  /* a round start where the session began */
  if(i===0)g.append(sv('circle',{cx:pts[0].x,cy:pts[0].y,r:pts[0].w/2,style:`fill:${col(s.p)}`}))});
 return out}

/* where on the axis: hours that do not touch the labels already placed */
function axis(box,o){const placed=[];const lab=(x,t,cl,w,al=.5)=>{if(x-w*al<0){al=0;cl=(cl||'')+' st'}const a=x-w*al,b=a+w;if(placed.some(([p,q])=>a<q+10&&b>p-10))return false;placed.push([a,b]);const e=h('span',{cls:'tm-t '+(cl||'')},t);box.append(at(e,x,0));return true};
 const W=t=>t.length*7.6+4;
 for(const k of o.first||[])lab(k.x,k.t,k.cl,k.w||W(k.t),k.al??.5);
 const step=o.pxh<40?2:1;const m0=new Date(o.t0);m0.setMinutes(0,0,0);for(let t=m0.getTime();t<o.now;t+=step*3600000){if(t<o.t0)continue;const x=o.X(t);lab(x,hm(t),'',W('00:00'))}}

/* ================================================================ the host's view of one session */
function hostView(st,W){
 const wide=W>=1100,mid=W>=600&&!wide,nar=W<600;
 const s=st.s,now=st.now;
 const root=h('div',{cls:'fo'});document.getElementById('p9').append(root);
 /* the lede: the state in one sentence, the person's next step after it in grey */
 const top=h('div',{cls:'fo-top'},h('p',{cls:'fo-lede',id:'lede',tabindex:'-1'},st.lede[0],h('span',{},st.lede[1])));
 root.append(top);
 const stage=h('div',{cls:'fo-stage'});root.append(stage);
 /* ---- geometry ---- */
 const EW=wide?Math.min(360,Math.round(W*.25)):0;const stack=!wide;
 const ahead=st.lease||st.preview||st.backLease;
 const futW=ahead?(wide?132:mid?88:58):(wide?28:16);
 const namesX=wide?W-EW:W;
 const nowX=Math.round(namesX-(wide?30:0)-futW);
 const t0=nar?Math.max(st.t0,now-80*MIN):st.t0;
 const x0=wide?190:mid?64:52;
 const X=t=>x0+(Math.max(t0,Math.min(now,t))-t0)/(now-t0)*(nowX-x0);
 const aEnd=ahead?(ahead.until):null;
 const XF=t=>t<=now?X(t):nowX+Math.min(1,(t-now)/(aEnd-now))*(futW-18);
 const people=[ME,...(st.guests||[]).map(g=>g.p)];
 if(st.may&&st.host)for(const p of st.may)if(!people.includes(p))people.push(p);
 /* the wait block(s): what waits for you, on the row of whoever it waits from */
 const waits=[];
 const turnsH=nar?0:(wide?112:100);
 const TOP=30+turnsH;
 /* ---- entries: name, one grey phrase, and what belongs to that person ---- */
 const entry={};
 const ag=C.agentName(s.agent,1);
 const g=st.guests||[];const gp=p=>g.find(x=>x.p===p);
 const driver=st.drive.length?st.drive.at(-1).p:ME;
 const rows=people.map(p=>{const e={p,phrase:'',more:[],wait:null,dim:false};
  if(p===ME){
   if(st.wasLive){e.phrase=st.left?'started it live at 11:02':'started it live at 11:02';}
   else if(st.host&&st.host.until)e.phrase=`hosted it from ${hm(st.host.at)} to ${hm(st.host.until)}`;
   else if(st.host)e.phrase=driver===ME?(st.drive.length>2?`host it, and drive again since ${hm(st.halted?st.halted.at:st.drive.at(-1).from)}`:`host it and drive, since ${hm(st.host.at)}`):`host it, since ${hm(st.host.at)}`;
   else e.phrase=`${ag} in your terminal`;
  } else {
   const G=gp(p);
   if(G&&G.until){e.phrase=`was in it from ${hm(G.since)} to ${hm(G.until)}`;e.dim=true}
   else if(G){e.phrase=driver===p?(st.lease?`drives until ${hm(st.lease.until)}`:'drives'):`in it since ${hm(G.since)}`}
   else {e.phrase='may join';e.dim=true}
  }
  return e});
 const R=Object.fromEntries(rows.map(r=>[r.p,r]));
 /* what each entry holds, by state */
 const ME_E=R[ME];
 const stopL=D.lnk('Stop hosting',()=>S.go('stopped'));
 const holds=h('span',{},'Hosted while a Huddle page is open on this computer. ');
 if(st.wasLive){ME_E.more.push(h('p',{cls:'more'},`On this computer, in ${s.folder}.`))}
 else if(!st.host){
  if(st.code==='host')ME_E.wait={kind:'code',node:D.wcode('K7QM',`It lets ${C.list(st.may)} join refund-emails and see it in full.`,()=>S.go('offer'))};
  else if(st.nowin)ME_E.more.push(h('p',{cls:'more'},h('b',{},'Huddle cannot open its window on this computer, '),'so it cannot ask you. Hosting needs that window: it lets teammates see the session in full.'));
  else if(!st.may.length)ME_E.more.push(h('p',{cls:'more'},'Nobody may watch your sessions in full yet, so nobody could join. ',D.lnk('Let someone watch in full',()=>0)));
  else ME_E.more.push(h('p',{cls:'more'},`Host it, and ${C.list(st.may)} can join: they see it in full and may suggest. Nothing they write reaches ${ag} unless you copy it in.`),D.row(D.btn('Host it',()=>S.go('offer-code'),'k')));
 } else if(st.host.until){
  ME_E.more.push(h('p',{cls:'more'},st.host.why==='page'?'No Huddle page was open on this computer for half a minute, so hosting ended. ':st.host.why==='restart'?'Huddle started again on this computer, and hosting does not outlive that. ':'You stopped it. ','bob and carol were told. ',D.lnk('Host it again',()=>S.go('offer-code'))));
 } else {
  ME_E.more.push(h('p',{cls:'more'},holds,stopL));
 }
 /* guests */
 for(const r of rows){if(r.p===ME)continue;const G=gp(r.p);
  if(!G&&st.host&&!st.host.until)r.more.push(h('p',{cls:'more'},`May watch your sessions in full until ${r.p==='bob'?'17:00':'16:00'}.`));
  if(!G)continue;if(G.until)continue;
  if(st.pick&&st.pick.p===r.p){
   if(st.code==='pass')r.wait={kind:'code',node:D.wcode('4R2X',`bob drives until 15:04. Each prompt bob writes waits for you to copy it in.`,()=>S.go('drive-pick'))};
   else {const opts=[[30,'half an hour'],[60,'an hour'],[120,'two hours'],[240,'four hours'],[480,'eight hours']];
    r.more.push(h('p',{cls:'more fo-pick'},`Let ${r.p} drive for `,D.pick(opts.find(o=>o[0]===st.pick.mins)[1],opts,()=>0,`How long ${r.p} drives`),`, until ${hm(st.preview.until)}. Each prompt waits for you to copy it in.`),D.row(D.btn(`Let ${r.p} drive`,()=>S.go('drive-code'),'k o'),D.lnk('Not now',()=>S.go('joined'))))}
  } else if(driver===r.p&&st.lease){r.more.push(h('p',{cls:'more'},`Each prompt ${r.p} writes waits for you to copy it in. `,D.lnk('Take the wheel back',()=>S.go('taken'))))}
  else if(st.taken&&st.taken.p===r.p)r.more.push(h('p',{cls:'more'},`Took the wheel back at ${hm(st.taken.at)}. ${r.p} may still suggest, and may watch your sessions in full until 17:00. `,D.lnk(`Let ${r.p} drive again`,()=>S.go('drive-pick'))));
  else if(st.ended&&st.ended.p===r.p)r.more.push(h('p',{cls:'more'},`Drove from 14:05 to ${hm(st.ended.at)}: the hour you gave ended. `,D.lnk(`Let ${r.p} drive again`,()=>S.go('drive-pick'))));
  else if(r.p==='bob'&&!st.lease&&!st.halt&&!st.halted&&!st.pick&&!st.code)r.more.push(h('p',{cls:'more'},D.lnk('Let bob drive for a while',()=>S.go('drive-pick'))));
  if(st.halt&&r.p==='bob')r.more.push(h('p',{cls:'more'},`Drove from 14:20 to 14:31, prompts going in by themselves.`));
 }
 /* what waits: from a guest (their words) or from the session itself (a halt, a process left over) */
 for(const w of st.wait||[]){const r=R[w.p];if(!r)continue;(r.waits=r.waits||[]).push(w)}
 let SW=null;if(st.halt)SW={kind:'halt'};
 if(st.left||st.leftRefused)SW={kind:'left'};
 /* ---- lay the entries out, top to bottom, and give each row its y ---- */
 const ink=sv('svg',{class:'fo-ink','aria-hidden':'true'});stage.append(ink);
 const gBack=sv('g',{}),gFront=sv('g',{}),gBlk=sv('g',{});ink.append(gBack,gFront,gBlk);
 const ax=h('div',{cls:'fo-ax'});stage.append(ax);
 const entries=[];const list=h('div',{cls:'fo-list'});
 rows.forEach(r=>{
  const e=h('div',{cls:'fo-e'+(r.dim?' dim':''),role:'group','aria-label':nm(r.p)});
  e.style.setProperty('--ew',(wide?EW:W)+'px');
  e.append(h('div',{cls:'l1'},h('span',{cls:'nm'},nm(r.p)),h('span',{cls:'ph'},r.phrase)),r.more);
  /* the wait block: in the entry when there is room, else above the drawing */
  const blocks=[];
  for(const w of r.waits||[])blocks.push(waitBlock(st,w,(r.waits||[]).indexOf(w),(r.waits||[]).length));
  if(r.wait)blocks.push(waitOf(st,r.wait,ag));
  if(wide)e.append(blocks);else waits.push(...blocks);
  r.el=e;r.blocks=blocks;if(stack){/* at 400 the facts go under the drawing, as on Team; the strand keeps a short name */e.classList.add('nar');list.append(e);stage.append(r.nl=h('span',{cls:'fo-nl'+(r.dim?' dim':''),'aria-hidden':'true'},nm(r.p)))}else stage.append(e);entries.push(e)});
 if(!wide){/* above the drawing, under the lede: the first thing seen */
  for(const b of waits){b.classList.add('top9');top.after(b)}}
 /* measure */
 let y=nar?62:TOP;const pitch=wide?78:mid?70:nar?74:70;
 rows.forEach((r,i)=>{r.y=y;const e=r.el;
  if(stack){at(r.nl,0,y);y+=mid?60:56;return}at(e,namesX,y-14);
  const hgt=e.offsetHeight;y=Math.max(y+pitch,y-14+hgt+30)});
 if(stack){y+=pitch-56;root.append(list)}
 /* what waits from the session itself (a halt, a process left over): under the last row, so rows stay close */
 let swEl=null;if(SW){swEl=waitOf(st,SW,ag);if(wide){const box=h('div',{cls:'fo-e'});box.style.setProperty('--ew',EW+'px');box.append(swEl);stage.append(box);const eb=Math.max(...rows.map(r=>r.el.offsetTop+r.el.offsetHeight))+18;at(box,namesX,eb);y=Math.max(y,eb+box.offsetHeight+pitch)}else{swEl.classList.add('top9');top.after(swEl)}}
 /* the files the turns changed, under the strands (as a guest sees them in 12-guest-arrives) */
 const lastY=rows.at(-1).y;let fy=lastY+70;const FR=[];
 if(!nar&&s.files){if(mid)fy+=10;for(const[dir,name,ts]of s.files){FR.push({dir,name,ts,y:fy});fy+=mid?46:50}}
 const H=Math.max(y-pitch+60,fy+10);
 const Y=p=>R[p]?.y??TOP;
 stage.style.height=H+'px';ink.setAttribute('width',W);ink.setAttribute('height',H);
 /* ---- the clock ---- */
 const first=[{x:nowX,t:hm(now),cl:'now',al:.5}];
 if(ahead){const u=st.backLease?null:ahead.until;if(u)first.push({x:XF(u),t:hm(u),cl:'ahead',al:.5})}
 if(st.restart)first.push({x:X(st.restart.at),t:'Huddle started again '+hm(st.restart.at),al:.5,w:210});
 if(st.host&&!nar)first.push({x:X(st.host.at),t:'hosted '+hm(st.host.at),al:.5,w:110});
 const pxh=(nowX-x0)/((now-t0)/3600000);
 axis(ax,{first,X,t0,now,pxh});
 gBack.append(line(nowX,nar?24:TOP-8,nowX,H-20,'fo-now'));
 if(st.restart){const rx=X(st.restart.at);gBack.append(line(rx,TOP-8,rx,H-20,'fo-rs'));const rl=h('span',{cls:'fo-hl'},'Huddle started again');stage.append(rl);at(rl,rx+6+rl.offsetWidth>W?rx-6-rl.offsetWidth:rx+6,H-6);stage.style.height=(H+18)+'px'}
 /* ---- strands: hairs, rings, people's lines ---- */
 const endX=p=>{const G=gp(p);if(G&&G.until)return X(G.until);if(p===ME&&st.host&&st.host.until)return nowX;return nowX};
 for(const r of rows){const p=r.p,yy=r.y;
  if(p===ME){/* your own line under the ribbon */gBack.append(line(X(s.start),yy,nowX,yy,'',`stroke:${col(p)};stroke-width:3;stroke-linecap:round`));continue}
  const G=gp(p);
  if(!G){/* may join: a grey hair from when hosting began, to an open ring at now */
   if(st.host&&!st.host.until){const a=X(st.host.at);const hp=line(a,yy,nowX-6,yy,'fo-hair');gBack.append(hp);const rg=D.ring(nowX,yy,col(p));gFront.append(rg);if(st.anim?.rings&&!C.still.matches){hp.classList.add('fo-grow');rg.classList.add('fo-fade')}}
   else{gBack.append(line(X(st.t0),yy,nowX,yy,'fo-hair',''))}
   continue}
  const a=X(G.since),b=endX(p);
  if(st.host)gBack.append(line(X(st.host.at),yy,a-5,yy,'fo-hair'));
  const pl=line(a+4,yy,b,yy,'',`stroke:${col(p)};stroke-width:3;stroke-linecap:round`);gBack.append(pl);
  gFront.append(D.ring(a,yy,col(p)));
  if(G.until){gFront.append(line(b,yy-8,b,yy+8,'fo-cut'))}
  if(st.anim?.join===p&&!C.still.matches)D.drawIn(pl)}
 /* ---- the session's work: the ribbon ---- */
 const moments=(st.turns||[]).flatMap(t=>t.tools||[]).filter(t=>t<=now);
 let rEnd=nowX;if(st.halt)rEnd=X(st.halt.at);if(st.restart)rEnd=X(st.restart.at);
 const drive=st.drive.filter(d=>d.from<=now);
 const rb=ribbon(gFront,{X,Y,drive,moments:st.halt?moments.filter(t=>t<st.halt.at):moments,x1:rEnd,cr:Math.max(nar?60:110,(nowX-x0)/((now-t0)/MIN)*8),amp:nar?5:7,bw:nar?5.5:6.5,sig:nar?5:7});
 /* files: a short stroke where a tool call changed it, in the colour of whoever drove then */
 const drvAt=t=>{let p=drive[0].p;for(const d of drive)if(d.from<=t)p=d.p;return p};
 for(const f of FR){const lb=h('div',{cls:'fo-fl'+(mid?' one':'')},f.dir?h('span',{},f.dir):null,h('b',{},f.name));at(lb,0,mid?f.y-20:f.y);if(!mid)lb.style.width=(x0-16)+'px';stage.append(lb);
  const seen={};for(const[Hh,Mm]of f.ts){const t=T(Hh,Mm);if(t>now||t<t0)continue;const x=X(t),k=Math.round(x/24);seen[k]=(seen[k]||0)+1;const yy=(mid?f.y+2:f.y-8)+(seen[k]-1)*6;if(seen[k]>4)continue;gBack.append(line(Math.min(x,nowX-12),yy,Math.min(nowX,x+16+((Mm*7)%11)),yy,'',`stroke:${col(drvAt(t))};stroke-width:3;stroke-linecap:round`))}}
 /* each turn: a fine cut across the ribbon where it began */
 const dY=t=>{let p=drive[0].p;for(const d of drive)if(d.from<=t)p=d.p;return Y(p)};
 for(const t of st.turns||[]){if(t.at>now||t.at<=s.start)continue;const x=X(t.at),yy=dY(t.at);gFront.append(line(x,yy-7,x,yy+7,'fo-tick'))}
 /* a halt: the ribbon ends in a stop, the session stands still as a hair; the black runs on to your words */
 if(st.halt){const x=X(st.halt.at),yy=dY(st.halt.at-MIN);gFront.append(sv('rect',{x:x-2,y:yy-9,width:5,height:18,rx:1.5,class:'fo-stop'}));gBack.append(line(x+4,yy,nowX,yy,'fo-hair'))}
 if(st.halted){/* it stood still from the halt until you let it go on: a hair inside the ribbon's span */
  const a=X(st.halted.at),b=X(st.halted.until)-6,yy=dY(st.halted.at-MIN);gFront.append(sv('rect',{x:a,y:yy-5,width:Math.max(2,b-a),height:10,style:'fill:var(--bg)'}));gFront.append(line(a,yy,b,yy,'fo-hair'));gFront.append(sv('rect',{x:a-1.5,y:yy-8,width:4,height:16,rx:1.5,style:'fill:var(--mid)'}))}
 /* ---- the wheel lent for a time: the driver's strand runs on, pale, to when it comes back ---- */
 if(st.lease){const p=st.lease.p,yy=Y(p),b=XF(st.lease.until);const pts=[];for(let x=nowX;x<=b;x+=3)pts.push({x,y:yy,w:12});
  const band=P(K.ribbon(pts,{flatStart:true}),'tm-s',`fill:${tint(p)}`);gBack.append(band);const cut=line(b,yy-11,b,yy+11,'',`stroke:${col(p)};stroke-width:2.5;stroke-linecap:round`);gBack.append(cut);
  if(st.anim?.lease&&!C.still.matches){band.classList.add('fo-grow');cut.classList.add('fo-fade')}}
 if(st.backLease){/* taken back: the lent time goes back into now, once */const p=st.backLease.p,yy=Y(p),b=XF(st.backLease.until);const pts=[];for(let x=nowX;x<=b;x+=3)pts.push({x,y:yy,w:12});
  const band=P(K.ribbon(pts,{flatStart:true}),'tm-s',`fill:${tint(p)}`);if(!C.still.matches){band.classList.add('fo-back');gBack.append(band)}
  gFront.append(line(X(st.taken.at),yy-11,X(st.taken.at),yy+11,'fo-cut'))}
 if(st.ended){const yy=Y(st.ended.p);gFront.append(line(X(st.ended.at),yy-11,X(st.ended.at),yy+11,'',`stroke:${col(st.ended.p)};stroke-width:2.5;stroke-linecap:round`))}
 if(st.preview){const p=st.preview.p,yy=Y(p),b=XF(st.preview.until);gBack.append(line(nowX+6,yy,b-6,yy,'fo-hair'));gFront.append(D.ring(b,yy,col(p)))}
 /* ---- hosting stopped: everyone's line ends with a cut at that minute ---- */
 if(st.host&&st.host.until){const x=X(st.host.until);for(const r of rows){if(r.p===ME)continue;}}
 /* ---- what they sent: marks on their own strand ---- */
 const marks=[];
 for(const m of st.marks||[]){const x=X(m.at),yy=Y(m.p);
  if(m.fate==='copied'){const x2=X(m.fateAt),y2=dY(m.fateAt);if(Math.abs(y2-yy)>2){const th=P(D.curve(x,yy,x2,y2,.5),'tm-msg',`stroke:${col(m.p)}`);gBack.append(th);if(m.fresh&&!C.still.matches)D.drawIn(th)}}
  if(m.fate==='dropped'){const x2=Math.max(X(m.fateAt),x+16);gBack.append(P(`M${x} ${yy}C${x+6} ${yy} ${x+6} ${yy-10} ${x+12} ${yy-10}L${x2} ${yy-10}`,'tm-msg',`stroke:${col(m.p)}`));const ct=line(x2,yy-16,x2,yy-4,'fo-cut');gFront.append(ct);if(m.fresh&&!C.still.matches)ct.classList.add('fo-fade')}
  gFront.append(dot(x,yy,col(m.p)));marks.push({m,x,y:yy})}
 /* waiting for you: black, from the mark, along the strand, to the door and into the words */
 const blk=(x,yy,i,n,node,from)=>{const lift=11+i*7;const xd=wide?namesX-14:nowX+8;
  let d=from==='stop'?`M${x+3} ${yy}L${xd-12} ${yy}`:`M${x} ${yy}C${x+7} ${yy} ${x+7} ${yy-lift} ${x+16} ${yy-lift}L${xd-12} ${yy-lift}`;
  const yl=from==='stop'?yy:yy-lift;
  if(wide&&node){/* the black turns down into the rule of the words */const bt=node.offsetTop+(node.closest('.fo-e')?.offsetTop||0);const bb=bt+node.offsetHeight;
   d+=`Q${xd} ${yl} ${xd} ${yl+12}L${xd} ${bb}`;node.style.marginLeft=(xd-namesX+5)+'px';}
  else d+=`L${xd} ${yl}`;
  const p=P(d,'fo-blk');gBlk.append(p);if(!wide)gBlk.append(line(xd,yl-8,xd,yl+8,'fo-door'));return p};
 /* lay the entries' black rules after they have their place */
 rows.forEach(r=>{(r.waits||[]).forEach((w,i)=>{const x=X(w.at),yy=r.y;gFront.append(dot(x,yy,col(w.p)));const node=r.blocks[i];
   const p=blk(x,yy,i,(r.waits||[]).length,wide&&i===0?node:null);if(st.anim?.come&&!C.still.matches)D.drawIn(p);marks.push({m:{...w,fate:'waiting'},x,y:yy})})});
 if(st.halt){const x=X(st.halt.at),yy=dY(st.halt.at-MIN);blk(x,yy,0,1,wide?swEl:null,'stop')}
 if(st.left||st.leftRefused){const x=X(st.restart.at),yy=Y(ME);blk(x,yy,0,1,wide?swEl:null,'stop')}
 if(st.leftEnded){const x=X(st.restart.at),x2=X(st.leftEnded),yy=Y(ME);gBack.append(line(x+3,yy,x2,yy,'fo-hair'));gFront.append(sv('circle',{cx:x2,cy:yy,r:3.5,style:'fill:var(--mid)'}))}
 if(st.copied){/* copied: the black is gone, carol's thread reaches the door; Codex takes it once you paste it */}
 /* ---- turns: who asked and what, above the drawing ---- */
 if(!nar){const ts=(st.turns||[]).filter(t=>t.at<=now);ts.forEach((t,i)=>{const x=X(t.at),nx=i+1<ts.length?X(ts[i+1].at):nowX+futW;const tw=Math.min(wide?280:220,nx-x-18,i+1<ts.length?1e9:nowX+futW-x-8);if(tw<70)return;
   const who=t.by===ME?'You':t.by;const sm=h('small',{},h('b',{css:`--who:${col(t.by)}`},who),' '+hm(t.at));
   const el=h('div',{cls:'fo-turn'+(t.fresh?' new':''),css:`--tw:${tw}px`},sm,h('p',{},t.text));at(el,x,TOP-14);stage.append(el)})}
 /* ---- every mark can be reached with the keyboard: what it was, when, what became of it ---- */
 for(const k of marks){const m=k.m;const fate=m.fate==='copied'?`copied in at ${hm(m.fateAt)}`:m.fate==='dropped'?`dropped at ${hm(m.fateAt)}`:'waits for you';
  const b=h('button',{cls:'fo-mk','aria-label':`${nm(m.p)}, ${hm(m.at)}: ${m.text.replace(/[.?!]$/,"")+(/[?!]$/.test(m.text)?m.text.slice(-1):".")} ${fate[0].toUpperCase()+fate.slice(1)}.`});at(b,k.x,k.y);
  b.onmouseenter=b.onfocus=()=>tip(stage,k,fate);b.onmouseleave=b.onblur=()=>stage.querySelector('.fo-tip')?.remove();stage.append(b)}
 /* hosting stopped: the guests' lines end */
 return root}

function tip(stage,k,fate){stage.querySelector('.fo-tip')?.remove();const m=k.m;const t=h('div',{cls:'fo-tip'},h('small',{},`${nm(m.p)}, ${hm(m.at)}${m.role==='prompt'?', driving':''}: ${fate}`),h('q',{},m.text));at(t,Math.min(k.x-20,stage.clientWidth-300),k.y+16);stage.append(t)}

/* a guest's words waiting for you */
function waitBlock(st,w,i,n){const ag=C.agentName(st.s.agent,1);
 const b=h('div',{cls:'fo-w'+(st.anim?.come?' come':''),role:'group','aria-label':`${w.p} ${w.role==='prompt'?'asks':'suggests'}, waiting for you`});
 const who=w.role==='prompt'?`${w.p} drives and asks ${ag}, ${hm(w.at)}`:`${w.p} suggests, ${hm(w.at)}`;
 b.append(h('small',{},h('b',{},who),n>1?`  ${i+1} of ${n}`:''));
 if(i===0){b.append(h('q',{},w.text),D.row(D.btn(`Copy for ${ag}`,()=>S.leave(b,'copied'),'k'),D.btn('Drop',()=>S.leave(b,'dropped'),'k o')),h('p',{cls:'cap'},`Copy it, then paste it into ${ag}. ${w.p} is told either way.`))}
 else b.append(h('q',{cls:'s'},w.text));
 return b}
/* what waits from the session or from Huddle's window */
function waitOf(st,w,ag){
 if(w.kind==='code'){const b=h('div',{cls:'fo-w fo-code'});b.append(w.node);return b}
 if(w.kind==='halt'){const b=h('div',{cls:'fo-w stand',role:'group','aria-label':'error-pages stands still'});
  if(st.code==='resume')b.append(D.wcode('W3LC','It lets Claude Code use its tools again in error-pages.',()=>S.go('halt')));
  else b.append(h('small',{},h('b',{},'Stands still since 14:31')),h('q',{},`You took the wheel back while bob drove, so Claude Code stops at each tool call in error-pages.`),D.row(D.btn('Let it go on',()=>S.go('halt-code'),'k')),h('p',{cls:'cap'},'Or type to Claude Code yourself: your own prompt lets it go on too.'));
  return b}
 if(w.kind==='left'){const b=h('div',{cls:'fo-w stand',role:'group','aria-label':'Claude Code still runs'});
  b.append(h('small',{},h('b',{},'Still runs, process 48211')),h('q',{},'Huddle started it for you at 11:02. Nobody sees it now or answers what it asks.'));
  if(st.leftRefused)b.append(h('p',{cls:'bad',role:'alert'},'Huddle cannot check here that process 48211 is still the Claude Code it started for rate-limits, so it does not end it.'),h('p',{cls:'cap'},'Type /exit in it, or end it as you end any program. ',D.lnk('Leave it running',()=>S.go('leftover'))));
  else b.append(D.row(D.btn('End it',()=>S.go('leftover-ended'),'k'),D.btn('Leave it running',()=>S.go('day-offer'),'k o')),h('p',{cls:'cap'},'Ending it stops what it is doing now. What it changed stays.'));
  return b}}

/* ================================================================ the follower's view: a teammate's session in full */
const FOLLOW={host:'alice',label:'error-pages',agent:'claude-code',since:T(14,12),now:T(14,20),until:T(17,0),
 before:[{at:T(13,40),by:'alice',tools:[['Read','src/errors.rs'],['Edit','templates/502.html'],['Edit','src/errors.rs'],['Bash','cargo test errors']],n:7},
         {at:T(14,0),by:'alice',tools:[['Read','templates/503.html'],['Edit','templates/503.html'],['Edit','templates/504.html'],['Bash','cargo test']],n:6}],
 after:[{at:T(14,13),by:'alice',q:'Move the three texts into one file, errors.toml, and load it once at start.',steps:[
   {at:T(14,13),t:'Read',a:'src/errors.rs'},{at:T(14,14),t:'Write',a:'errors.toml',out:'[502]\ntitle = "The payment service did not answer"\nbody = "Try again in a minute. Nothing was charged."'},
   {at:T(14,16),t:'Edit',a:'src/errors.rs',out:'+ static TEXTS: OnceLock<Texts> = OnceLock::new();'},{at:T(14,18),t:'Bash',a:'cargo test errors',out:'test result: ok. 14 passed; 0 failed'},
   {at:T(14,19),t:'Edit',a:'src/main.rs',now:true}],rep:null}]};
function followView(st,W){const F=FOLLOW,wide=W>=1100,nar=W<600;
 const root=h('div',{cls:'fo'});document.getElementById('p9').append(root);
 const lede=st.ended?['alice took back your right to watch in full at 14:40. ',['What you saw stays here until you leave.']]:st.joined?(st.drives?['You drive error-pages until 15:05. ',['Each prompt waits for alice to copy it in.']]:['You are in error-pages with alice. ',['You see it in full and may suggest.']]):st.quiet?['You follow error-pages in full. ',['Claude Code has done nothing since 14:12.']]:['You follow alice\u2019s error-pages in full. ',['Claude Code is editing src/main.rs.']];
 root.append(h('div',{cls:'fo-top'},h('p',{cls:'fo-lede'},lede[0],h('span',{},lede[1]))));
 const stage=h('div',{cls:'fo-stage fo-cols'});root.append(stage);
 const EW=wide?Math.min(360,Math.round(W*.25)):0;const CW=wide?W-EW-48:W;
 /* columns: two earlier turns (what the activity log has: when, which tools, which files: no words), then the turn
    since you follow, in full, then now */
 const cols=[];const nb=nar?1:W<1100?1:F.before.length;const wBefore=nar?0:W<1100?200:Math.min(230,CW*.2);
 let x=0;const ink=sv('svg',{class:'fo-ink','aria-hidden':'true'});stage.append(ink);
 const before=F.before.slice(F.before.length-nb);
 if(!nar)before.forEach(b=>{const c=h('div',{cls:'fo-col',css:`width:${wBefore-24}px`},h('small',{},h('b',{css:`--who:${col('alice')}`},'alice'),' '+hm(b.at)),h('p',{cls:'meta'},'Asked something. ',`${b.n} tool calls, in `,b.tools.slice(0,3).map((t,i)=>[i?', ':'',h('span',{cls:'mono'},t[1])]),'.'));at(c,x,0);stage.append(c);cols.push({x,w:wBefore,b});x+=wBefore});
 const followX=x;
 const A=F.after[0];const wA=CW-x;
 const c=h('div',{cls:'fo-col',css:`width:${wA}px`});
 if(!st.quiet){c.append(h('small',{},h('b',{css:`--who:${col('alice')}`},'alice'),' '+hm(A.at)),h('p',{cls:'q big'},A.q));
  const ul=h('ol',{cls:'fo-steps','aria-label':'What Claude Code did, as it happened'});for(const s of A.steps){if(st.ended&&s.at>T(14,18))continue;const li=h('li',{cls:s.now&&!st.ended?'now':''},h('span',{},hm(s.at)),h('b',{},s.t,' ',h('span',{cls:'mono'},s.a),s.now&&!st.ended?h('span',{cls:'fo-pulse'},'  now'):null));if(s.out)li.append(h('pre',{},s.out));ul.append(li)}c.append(h('div',{css:'margin-top:18px'},ul))}
 else c.append(h('p',{cls:'q',css:'color:var(--mid)'},'Nothing yet. Each question, command, what it printed and each change shows here as it happens.'));
 at(c,x+28,0);stage.append(c);
 stage.style.height='0px';
 /* the strand under the columns */
 const top=Math.max(...[...stage.querySelectorAll('.fo-col')].map(e=>e.offsetHeight))+40;
 const yA=top,yMe=top+46;const H=yMe+60;stage.style.height=H+'px';ink.setAttribute('width',W);ink.setAttribute('height',H);
 const xEnd=CW;
 if(!nar)ink.append(line(0,yA,followX,yA,'',`stroke:${col('alice')};stroke-width:7;stroke-linecap:round;opacity:.38`));
 const ribX=followX+(nar?0:6);ink.append(P(K.ribbon(Array.from({length:Math.ceil((xEnd-ribX)/3)+1},(_,i)=>({x:Math.min(xEnd,ribX+i*3),y:yA,w:st.ended?3:9+K.bumps(ribX+i*3,[ribX+60,ribX+160,ribX+260,xEnd-40],5,10)})),{}),'tm-s',`fill:${col('alice')}`));
 /* your mark: from here on you see it in full */
 ink.append(line(followX+14,-8,followX+14,yMe,'',`stroke:${col('bob')};stroke-width:1.5`));
 ink.append(line(followX+14,yMe,xEnd,yMe,'',`stroke:${col('bob')};stroke-width:${st.joined?3:1.5};stroke-linecap:round`));ink.append(D.ring(followX+14,yMe,col('bob')));
 if(st.ended)ink.append(line(xEnd,yMe-8,xEnd,yMe+8,'fo-cut'));
 const lab=h('span',{cls:'fo-hl'},h('b',{},'You'),st.joined?' joined at 14:12':' follow from 14:12');at(lab,followX+26,yMe+18);stage.append(lab);
 if(!nar){const l2=h('span',{cls:'fo-hl'},W<1100?'Before: what was done':'Before: what Claude Code did, not what was said');at(l2,0,yMe+18);l2.style.maxWidth=(followX-12)+'px';stage.append(l2)}
 /* the right column */
 if(wide||true){const side=h('div',{cls:'fo-side',css:`--ew:${wide?EW:W}px`});
  if(st.ended)side.append(h('p',{cls:'b'},'You no longer follow it.'),h('p',{},'alice took back your right to watch in full at 14:40. Nothing more reaches you. What reached you stays on this page until you leave it.'),D.row(D.btn('Leave',()=>0,'k o')));
  else if(st.joined){side.append(h('p',{cls:'b'},st.drives?'You drive until 15:05.':'alice hosts it.'),h('p',{},st.drives?'Each prompt you write waits for alice to copy it into Claude Code.':'What you suggest waits for alice to copy it into Claude Code.'),
    h('div',{cls:'write',css:`--mine:${col('bob')}`},h('textarea',{rows:'2','aria-label':st.drives?'Your prompt':'Your suggestion',placeholder:st.drives?'What should Claude Code do next?':'Suggest something to alice'})),D.row(D.btn(st.drives?'Send to alice':'Suggest to alice',()=>0,'k o'),D.lnk('Leave',()=>0)));
   side.append(h('ul',{cls:'fo-who'},h('li',{},h('b',{},'alice'),st.drives?' hosts':' hosts and drives'),h('li',{},h('b',{},'You'),st.drives?' drive until 15:05':' since 14:12, may suggest')))}
  else side.append(h('p',{cls:'b'},'You see it in full since 14:12, as it happens.'),h('p',{},'Before that, Huddle has only what Claude Code did, not what was said: those turns are grey.'),h('p',{},'alice sees that you follow. You may watch alice\u2019s sessions in full until 17:00.'),D.row(D.btn('Stop following',()=>0,'k o')),h('p',{cls:'cap',css:'margin-top:16px'},'alice does not host it, so you cannot suggest. If alice hosts it, you can join.'));
  if(wide){at(side,W-EW,0);side.style.left='auto';side.style.right='0'}else{side.style.position='static';side.style.marginTop='28px';root.append(side)}
  if(wide)stage.append(side)}
 return root}

/* ================================================================ first sight: the project day
   The day as it is (11-project-people): one strand per session, labelled before it starts. What is new is only at the
   end of a strand, in the end column at now: what is true of that session there, black when it waits for you. */
function dayView(st,W){const wide=W>=1100,nar=W<600;
 const root=h('div',{cls:'fo fo-day'});document.getElementById('p9').append(root);
 const EW=wide?Math.min(360,Math.round(W*.25)):nar?W:240;const endX=nar?0:W-EW;const nowX=nar?W-6:endX-30;const t0=nar?T(12,0):T(9,0),now=st.k==='halt'?T(14,34):st.k==='leftover'?T(14,52):T(14,20);
 const X=t=>(Math.max(t0,Math.min(now,t))-t0)/(now-t0)*nowX;
 const stage=h('div',{cls:'fo-stage'});root.append(stage);const ink=sv('svg',{class:'fo-ink','aria-hidden':'true'});stage.append(ink);
 const ax=h('div',{cls:'fo-ax'});stage.append(ax);axis(ax,{first:[{x:nowX,t:'14:20',cl:'now',al:nar?1:.5}],X,t0,now,pxh:nowX/((now-t0)/3600000)});
 const bob=st.me==='bob';const on=bob?'on alice\u2019s computer':'on your computer';
 const R=[{s:RATE,q:RATE.turns[2].text,sub:`Claude Code ${on}`,from:T(11,2),to:now,d:[{p:'alice',from:T(11,2)}]},
  {s:ERRP,q:st.k==='halt'?ERRP.turns[2].text:ERRP.turns[1].text,sub:`Claude Code ${on}`,from:T(13,40),to:now,d:st.k==='halt'?[{p:'alice',from:T(13,40)},{p:'bob',from:T(14,20)}]:[{p:'alice',from:T(13,40)}],stop:st.k==='halt'?T(14,31):null},
  {s:REFUND,q:REFUND.turns[st.k==='waits'?3:1].text,sub:bob?'Codex on alice\u2019s computer':'Codex in your terminal',from:T(13,2),to:now,d:[{p:'alice',from:T(13,2)},...(st.k==='waits'?[{p:'bob',from:T(14,5)}]:[])],guests:st.k==='waits'||st.k==='follow'?[['bob',T(13,44)],['carol',T(13,52)]].filter(g=>!(bob&&g[0]==='bob')):null},
  {s:{label:'faster-ci'},q:'Cache the cargo registry between runs.',sub:'Claude Code on eli\u2019s computer',from:T(9,40),to:T(14,5),d:[{p:'eli',from:T(9,40)}],ended:true}];
 if(st.k==='leftover'){R[0].restart=T(14,28);R[0].sub=`Claude Code ${on}, was live`}
 let y=nar?34:124;
 let prevB=nar?0:40;for(const r of R){const lx=X(r.from),late=!nar&&lx>nowX*.42;
  const lb=h('div',{cls:'fo-dl'+(late?' late':'')},h('b',{},r.s.label),h('p',{},r.q),h('small',{},r.sub));stage.append(lb);
  if(nar){lb.style.maxWidth=(nowX-14)+'px';y+=lb.offsetHeight+14;at(lb,0,y-lb.offsetHeight-14)}else if(late){lb.style.maxWidth=Math.min(440,lx-24)+'px';y=Math.max(y,prevB+24);lb.style.right=(W-lx+18)+'px';lb.style.top=(y-23)+'px';lb.style.textAlign='right';lb.style.maxWidth=Math.min(440,lx-24)+'px'}else{lb.style.maxWidth=(nowX-lx)+'px';y=Math.max(y,prevB+lb.offsetHeight+22);at(lb,lx,y-lb.offsetHeight-12)}
  const yy=y;r.y=yy;const ms=[];for(let t=r.from+4*MIN;t<(r.stop||r.restart||r.to);t+=(9+((t/MIN)%7))*MIN)ms.push(t);
  ribbon(ink,{X,Y:()=>yy,drive:r.d,moments:ms,x1:X(r.stop||r.restart||r.to),cr:6,amp:5,bw:6,sig:6});
  if(r.guests)for(const[p,t]of r.guests){const dy=p==='bob'?-12:12;ink.append(P(`M${X(t)} ${yy}C${X(t)+14} ${yy} ${X(t)+14} ${yy+dy} ${X(t)+28} ${yy+dy}L${nowX} ${yy+dy}`,'',`stroke:${col(p)};stroke-width:2;stroke-linecap:round`))}
  if(st.k==='waits'&&r.s.id==='refund'){const x=X(T(14,16));ink.append(P(`M${x} ${yy+12}C${x+6} ${yy+12} ${x+6} ${yy+22} ${x+12} ${yy+22}L${nar?nowX+4:endX+1.5} ${yy+22}`,'fo-blk'));ink.append(dot(x,yy+12,col('carol'),3.6))}
  if(r.stop){const x=X(r.stop);ink.append(sv('rect',{x:x-2,y:yy-9,width:5,height:18,rx:1.5,class:'fo-stop'}));ink.append(line(x+4,yy,nar?nowX+4:endX+1.5,yy,'fo-blk'))}
  if(r.restart){const x=X(r.restart);ink.append(line(x+2,yy,nar?nowX+4:endX+1.5,yy,'fo-blk'))}
  if(st.k==='followed'&&r.s.id==='errp'){const x=X(T(14,12));ink.append(P(`M${x} ${yy}C${x+14} ${yy} ${x+14} ${yy+12} ${x+28} ${yy+12}L${nowX} ${yy+12}`,'',`stroke:${col('bob')};stroke-width:1.5;stroke-linecap:round`));ink.append(D.ring(x,yy,col('bob'),3.4))}
  /* the end of the strand */
  let end=null;const id=r.s.id;
  if(st.k==='offer'&&id==='refund')end=h('div',{cls:'fo-endl'},h('b',{},'Only you see it in full'),'bob and carol may watch your sessions in full: host it, and they can join.',D.row(D.btn('Host it',()=>S.go('offer-code'),'k o')));
  if(st.k==='waits'&&id==='refund')end=h('div',{cls:'fo-endl blk'},h('b',{},'carol suggests, 14:16'),h('q',{},CAROL_W.text),D.row(D.btn('Open it',()=>S.go('waits'),'k')));
  if(st.k==='halt'&&id==='errp')end=h('div',{cls:'fo-endl blk'},h('b',{},'Stands still since 14:31'),'You took the wheel back. Claude Code stops at each tool call until you let it go on.',D.row(D.btn('Open it',()=>S.go('halt'),'k')));
  if(st.k==='leftover'&&id==='rate')end=h('div',{cls:'fo-endl blk'},h('b',{},'Still runs, nobody holds it'),'Huddle started again at 14:28. Its Claude Code goes on alone.',D.row(D.btn('Open it',()=>S.go('leftover'),'k')));
  if(st.k==='follow'&&id==='errp')end=h('div',{cls:'fo-endl'},h('b',{},'alice works in it now'),'You may watch alice\u2019s sessions in full until 17:00.',D.row(D.btn('Follow it in full',()=>S.go('follow'),'k o')));
  if(st.k==='follow'&&id==='refund')end=h('div',{cls:'fo-endl'},h('b',{},'alice hosts it'),'carol is in it. ',D.lnk('Join to suggest',()=>S.go('follow-joined')));
  if(st.k==='followed'&&id==='errp')end=h('div',{cls:'fo-endl'},h('b',{},'bob follows it in full'),'since 14:12: each question, command and change. ',D.lnk('Take back bob\u2019s right',()=>0));
  let grow=0;
  if(end){end.style.setProperty('--ew',(nar?nowX-14:EW)+'px');if(nar){stage.append(end);at(end,0,yy+30);end.style.transform='none';grow=end.offsetHeight+22}else{stage.append(end);at(end,endX,yy);grow=Math.max(0,end.offsetHeight/2-40)}}
  prevB=Math.max(yy+14,late?lb.offsetTop+lb.offsetHeight:0,end&&!nar?end.offsetTop+end.offsetHeight/2:0)+16;y+=Math.max(grow+(nar?44:126),late?lb.offsetHeight+70:0)}
 ink.append(line(nowX,24,nowX,y-70,'fo-now'));
 const H=y-30;stage.style.height=H+'px';ink.setAttribute('width',W);ink.setAttribute('height',H);
 return root}

/* ================================================================ the page */
S.lib={P,line,dot,at,ribbon,axis,hostView,STATES,REFUND,CAROL_W,DROPPED,COPIED1,COPIED2,T,MIN};
S.state='waits';
/* a wait that is answered closes first (its black goes with it), then the picture takes the answer */
S.leave=(el,k)=>{if(C.still.matches)return S.go(k);el.classList.add('gone');for(const p of document.querySelectorAll('.fo-blk'))p.classList.add('fo-out');setTimeout(()=>S.go(k),240)};
S.go=k=>{S.state=k;S.render();const l=document.getElementById('lede');if(l){l.focus({preventScroll:true});C.say&&C.say(l.textContent)}};
S.render=()=>{const st=STATES[S.state]();const p9=document.getElementById('p9');p9.hidden=false;
 const head=st.view==='day'?['payments-api','storefront  1 live    infra-tools']:st.view==='follow'?['error-pages','payments-api, Claude Code on alice\u2019s computer']:[st.s.label,`${st.s.project}, ${C.agentName(st.s.agent)} ${st.wasLive?'on your computer':'in your terminal'}, ${st.s.folder}`];
 document.querySelector('h1').textContent=head[0];document.getElementById('where').textContent=head[1];
 const lv=st.view==='day'?'project':'session';document.querySelectorAll('[data-z]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.z===lv)));
 const z=document.querySelector(`[data-z=${lv}]`);document.querySelector('#zoom i').style.transform=`translateX(${z.offsetLeft}px) scaleX(${z.offsetWidth/100})`;
 const W=p9.clientWidth-parseFloat(getComputedStyle(p9).paddingLeft)-parseFloat(getComputedStyle(p9).paddingRight);
 p9.replaceChildren();st.view==='day'?dayView(st,W):st.view==='follow'?followView(st,W):hostView(st,W)};
}
