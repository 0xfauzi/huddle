'use strict';
/* Sessions that are not live, at the Session level and on the project day.

   The Session level is drawn as the guest's arrival is (design3 12-guest-arrives): the turns as columns, who asked and
   when, the question, what came of it; under them the braid of the people in it, where the wheel is the top lane and
   whoever holds it lies thick there; under that, the files each turn changed. What a teammate sends is the approved held
   message: a curve from their lane that lands on the agent's strand at its minute, with a black bar while it waits for
   you. Past now only what is promised is drawn: the wheel lent until a minute, as a hollow band.

   Uses HUD.core (h, sv, hm), HUD.draw (btn, lnk, pick, wcode, drawIn, col) and HUD.clock (ribbon, sst). Every name, time
   and text below is sample data; where a number is Huddle's default it says so. */
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,{h,sv,hm}=C;
const MIN=60000,T=(H,M)=>new Date(2026,11,22,H,M).getTime();
const S={};HUD.sess=S;
/* K.ribbon draws its round caps with sweep flag 1, which bites into the strand instead of rounding it (see DESIGN.md,
   "for the builder"). This is K.ribbon with sweep 0, and the one follow.js should use until clock.js is fixed. */
const RIB=(pts,o={})=>K.ribbon(pts,o).replace(/A([\d.]+) ([\d.]+) 0 0 1 /g,'A$1 $2 0 0 0 ');
let ME='alice';C.me=()=>ME;
const col=p=>C.col(p),nm=p=>p===ME?'You':p,Nm=p=>p===ME?'you':p,poss=p=>p===ME?'your':p+'\u2019s';

/* ================================================================ sample sessions */
const F=(d,n,k)=>[d,n,k];
const REF={label:'refund-emails',project:'payments-api',agent:'codex',host:'alice',start:T(13,2),
 turns:[{by:'alice',at:T(13,2),q:'Send a refund email when a charge is refunded.',said:'refund() now sends one, with the amount and the last four digits of the card.',files:[F('src/mail/','refund.rs',4),F('src/mail/','send.rs',2)]},
  {by:'alice',at:T(13,31),q:'Use the template in templates/refund.txt, not a string in the code.',said:'The words are in templates/refund.txt; refund.rs fills in the amount and the date.',files:[F('templates/','refund.txt',3),F('src/mail/','refund.rs',2)]},
  {by:'bob',at:T(13,58),via:'suggest',q:'Add a test for a partial refund: the email must say the amount refunded, not the whole charge.',said:'tests/refund.rs has it. It failed first: refund.rs took the charge\u2019s amount. Now it takes the refund\u2019s.',files:[F('tests/','refund.rs',3),F('src/mail/','refund.rs',1)]},
  {by:'bob',at:T(14,9),via:'prompt',q:'When the mail server answers 421, try once more before giving up.',said:'Codex is changing src/mail/send.rs.',files:[F('src/mail/','send.rs',3)]}]};
const ERR={label:'error-pages',project:'payments-api',agent:'claude-code',host:'alice',start:T(13,40),
 turns:[{by:'alice',at:T(13,40),q:'Say what went wrong, in plain words, on the 502 page.',said:'templates/502.html says the payment service did not answer, and that nothing was charged.',files:[F('templates/','502.html',3),F('src/','errors.rs',2)]},
  {by:'alice',at:T(14,0),q:'Same for 503 and 504. Keep the request id at the foot.',said:'503 and 504 have their own words now; each page ends with the request id.',files:[F('templates/','503.html',3),F('templates/','504.html',3)]},
  {by:'bob',at:T(14,22),via:'prompt',q:'Move the three texts into one file, errors.toml, and load it once at start.',said:'errors.toml holds the three texts. It stopped at its next tool call, after you took the wheel back.',files:[F('','errors.toml',3),F('src/','errors.rs',2)]}]};
const RATE={label:'rate-limits',project:'payments-api',agent:'claude-code',host:'alice',start:T(11,2),live:true,
 turns:[{by:'alice',at:T(11,2),q:'Limit each customer to ten calls a second.',said:'src/limits.rs counts calls per customer in a one-second window.',files:[F('src/','limits.rs',4)]},
  {by:'alice',at:T(12,10),q:'Answer 429 with Retry-After, in seconds.',said:'charge.rs answers 429 with Retry-After; the test checks the header.',files:[F('src/routes/','charge.rs',3),F('src/','limits.rs',1)]},
  {by:'alice',at:T(13,40),q:'Run the load test and keep the numbers in docs/limits.md.',said:'It was running the load test, the third of five rounds, when Huddle stopped.',files:[F('docs/','limits.md',2)]}]};
/* error-pages as bob sees it while following: before 14:12 only what was done (events), from then on in full */
const ERRF={label:'error-pages',project:'payments-api',agent:'claude-code',host:'alice',start:T(13,40),
 turns:[{by:'alice',at:T(13,40),grey:true,did:'7 tool calls',files:[F('templates/','502.html',3),F('src/','errors.rs',2)]},
  {by:'alice',at:T(14,0),grey:true,did:'6 tool calls',files:[F('templates/','503.html',2),F('templates/','504.html',2)]},
  {by:'alice',at:T(14,13),q:'Move the three texts into one file, errors.toml, and load it once at start.',files:[F('','errors.toml',3),F('src/','errors.rs',2),F('src/','main.rs',1)],
   steps:[{at:T(14,13),tool:'Read',t:'src/errors.rs'},{at:T(14,14),tool:'Write',t:'errors.toml',out:'[502]\ntitle = "The payment service did not answer"\nbody = "Try again in a minute. Nothing was charged."',more:9},
    {at:T(14,16),tool:'Edit',t:'src/errors.rs',out:'+ static TEXTS: OnceLock<Texts> = OnceLock::new();'},{at:T(14,18),tool:'Bash',t:'cargo test errors',out:'test result: ok. 14 passed; 0 failed'},{at:T(14,19),tool:'Edit',t:'src/main.rs',now:true}]}]};

const CAROL_W={p:'carol',at:T(14,16),role:'suggest',q:'Back off before trying again: 2 seconds, then 4, then give up and log it.'};
const BOB_P={p:'bob',at:T(14,18),role:'prompt',q:'Then run the mail tests and show me what failed.'};
const CAROL_W2={p:'carol',at:T(14,19),role:'suggest',q:'Keep the 421 in the log line: support searches for it.'};
const OLD=[{p:'carol',at:T(14,1),role:'suggest',fate:'dropped',q:'Could the mail library retry this for us?'},{p:'bob',at:T(13,56),role:'suggest',fate:'copied'},{p:'bob',at:T(14,8),role:'prompt',fate:'copied',self:true}];
const TTL=15;/* minutes a guest's input waits before it drops by itself (joined.rs QUEUE_TTL_MS) */

/* ================================================================ states */
const st0=o=>Object.assign({view:'session',me:'alice',s:REF,now:T(14,20),drive:[],lanes:[],marks:[],side:()=>[],who:[]},o);
const L=(p,from,o={})=>({p,from,...o});
const hostLanes=(o={})=>[L('alice',REF.start),L('bob',T(13,44),o.bob),L('carol',T(13,52),o.carol)];
const lent=[[T(14,5),'bob']];
const ago=(a,b)=>{const m=Math.round((b-a)/MIN);return m<1?'just now':m===1?'a minute ago':m<60?m+' minutes ago':hm(a)};
/* words */
const lnk=(t,go)=>D.lnk(t,()=>go&&S.go(go));
const btn=(t,go,c='k')=>D.btn(t,()=>go&&S.go(go),c);
const stat=(b,m)=>h('p',{cls:'sx-st'},h('b',{},b),m||null);
const wait=(o)=>{const w=h('div',{cls:'sx-w'+(o.cls?' '+o.cls:''),role:o.role||null},o.small?h('small',{},o.small):null,o.q?h('q',{},o.q):null,o.p?h('p',{},o.p):null,o.m?h('p',{cls:'m'},o.m):null,o.acts?D.row(...o.acts):null,o.after||null);if(o.who)w.style.setProperty('--who',col(o.who));return w};
const from=(p,at,what)=>h('span',{},h('b',{},nm(p)),` ${what}, ${hm(at)}`);
const R=(p,phrase,act,o={})=>({p,phrase,act,...o});
const hostWho=(st,o={})=>{const out=[];const d=holderAt(st,st.now);
 out.push(R('alice',o.alice||(d==='alice'?'host it and drive':'host it'),o.aliceAct===undefined?lnk('Stop hosting','stopped'):o.aliceAct));
 for(const g of['bob','carol']){const ln=st.lanes.find(x=>x.p===g);if(!ln)continue;
  const ph=o[g]||(ln.may?'may join':d===g?(st.lease?`drives until ${hm(st.lease.until)}`:'drives'):`since ${hm(ln.from)}`);
  out.push(R(g,ph,o[g+'Act']!==undefined?o[g+'Act']:d===g?lnk('Take the wheel back','taken'):ln.may?null:lnk(`Let ${g} drive`,'drive-pick'),{off:!!ln.may||!!ln.to}))}
 return out};
const copyFor=(ag)=>`Copy for ${ag}`;

const STATES={
/* ---------------------------------------------------------------- hosting: before */
'offer':()=>st0({now:T(13,38),turns:REF.turns.slice(0,2),lanes:[L('alice',REF.start),L('bob',null,{may:'offer'}),L('carol',null,{may:'offer'})],
  side:()=>[stat('Only you see refund-emails in full.','It runs in Codex, in your terminal. Host it, and bob and carol can join: they read along and may suggest. Nothing they write reaches Codex unless you copy it in.'),
   h('div',{cls:'sx-acts'},h('div',{},D.row(btn('Host refund-emails','offer-code')),h('p',{cls:'sx-key'},'Hosting lasts while a Huddle page is open on this computer.')))],
  who:[R('alice','Codex in your terminal'),R('bob','may join, until 17:00',null,{off:1}),R('carol','may join, until 16:00',null,{off:1})]}),
'offer-code':()=>Object.assign(STATES.offer(),{side:()=>[stat('Host refund-emails?','Huddle\u2019s window asks you first, because bob and carol would see the session in full.'),
  h('div',{cls:'sx-acts'},D.wcode('K7QM','bob and carol could join refund-emails and read it as it happens.',()=>S.go('offer')))]}),
'offer-none':()=>st0({now:T(13,38),turns:REF.turns.slice(0,2),lanes:[L('alice',REF.start)],
  side:()=>[stat('Only you see refund-emails in full.','It runs in Codex, in your terminal. Nobody in payments-api may watch your sessions in full, so nobody could join it yet.'),
   h('div',{cls:'sx-acts'},h('p',{cls:'sx-sent2'},'Let ',D.pick('bob',['bob','carol','dana'],()=>0,'Who'),' watch your sessions in full, then host it. ',lnk('Let them','')))],
  who:[R('alice','Codex in your terminal')]}),
'offer-nowin':()=>Object.assign(STATES.offer(),{side:()=>[stat('Only you see refund-emails in full.','It runs in Codex, in your terminal.'),
  h('div',{cls:'sx-acts'},wait({cls:'calm',p:'Huddle cannot open its window on this computer, so it cannot host refund-emails.',m:'Hosting lets teammates read a session in full, and only that window may allow it, by whoever sits at this computer. There is no screen here for it.'}))]}),
'offer-windows':()=>Object.assign(STATES.offer(),{side:()=>[stat('Only you see refund-emails in full.','It runs in Codex, in your terminal.'),
  h('div',{cls:'sx-acts'},h('div',{},D.row(D.btn('Host refund-emails',()=>0,'k idle',{disabled:'',title:'Huddle\u2019s window opens again at 13:46'})),
   h('p',{cls:'sx-key'},h('b',{cls:'b'},'Huddle\u2019s window opened three times in ten minutes. '),'It can open again at 13:46, eight minutes from now. That limit keeps a page from asking you again and again.')))]}),
/* ---------------------------------------------------------------- hosting */
'hosted':()=>st0({now:T(13,41),turns:REF.turns.slice(0,2),hostAt:T(13,40),lanes:[L('alice',REF.start),L('bob',T(13,40),{may:'host'}),L('carol',T(13,40),{may:'host'})],anim:{in:1},
  side:()=>[stat('You host refund-emails since 13:40.','bob and carol may join. Nobody has yet. While you host it, a Huddle page must be open on this computer: with none open for half a minute, hosting ends.')],
  who:[R('alice','host it',lnk('Stop hosting','stopped')),R('bob','may join, until 17:00',null,{off:1}),R('carol','may join, until 16:00',null,{off:1})]}),
'joined':()=>st0({now:T(13,53),turns:REF.turns.slice(0,2),hostAt:T(13,40),lanes:[L('alice',REF.start),L('bob',T(13,44)),L('carol',T(13,52),{fresh:1})],marks:[OLD[0]],anim:{join:'carol'},
  side:()=>[stat('carol joined at 13:52.','bob and carol read refund-emails as it happens and may suggest. What they suggest waits here for you; nothing reaches Codex unless you copy it in.')],
  who:st=>hostWho(st)}),
'waits':()=>st0({turns:REF.turns,hostAt:T(13,40),lanes:hostLanes(),drive:lent,lease:{p:'bob',from:T(14,5),until:T(15,5)},marks:[...OLD,{...CAROL_W,fate:'wait'}],
  side:st=>[h('div',{cls:'sx-acts'},waitBlock(st,CAROL_W,true))],who:st=>hostWho(st)}),
'waits-many':()=>st0({turns:REF.turns,hostAt:T(13,40),lanes:hostLanes(),drive:lent,lease:{p:'bob',from:T(14,5),until:T(15,5)},marks:[...OLD,{...CAROL_W,fate:'wait'},{...BOB_P,fate:'wait'},{...CAROL_W2,fate:'wait'}],
  side:st=>[h('div',{cls:'sx-acts'},waitBlock(st,CAROL_W,true,'1 of 3'),waitBlock(st,BOB_P,false,'2 of 3'),waitBlock(st,CAROL_W2,false,'3 of 3'))],who:st=>hostWho(st)}),
'copied':()=>st0({now:T(14,21),turns:REF.turns,hostAt:T(13,40),lanes:hostLanes(),drive:lent,lease:{p:'bob',from:T(14,5),until:T(15,5)},marks:[...OLD,{...CAROL_W,fate:'copied',fresh:1}],anim:{copy:1},
  side:()=>[h('div',{cls:'sx-acts sx-in'},wait({cls:'calm',small:from('carol',T(14,16),'suggested'),q:CAROL_W.q,p:'Copied. Paste it into Codex.',m:'It is framed as carol\u2019s, so Codex knows who asked. carol sees that you took it.'}))],who:st=>hostWho(st)}),
'copied-turn':()=>st0({now:T(14,22),turns:[...REF.turns.slice(0,3),{...REF.turns[3],said:'Codex tries once more on a 421, then gives up.'},{by:'carol',at:T(14,22),via:'suggest',q:CAROL_W.q,said:'Codex is changing src/mail/send.rs.',files:[F('src/mail/','send.rs',2)],fresh:1}],hostAt:T(13,40),lanes:hostLanes(),drive:lent,lease:{p:'bob',from:T(14,5),until:T(15,5)},marks:[...OLD,{...CAROL_W,fate:'copied'}],anim:{turn:1},
  side:()=>[stat('Codex is on carol\u2019s suggestion.','You pasted it in at 14:22. bob drives until 15:05: anything bob writes waits here for you, as carol\u2019s did.')],who:st=>hostWho(st)}),
'dropped':()=>st0({now:T(14,21),turns:REF.turns,hostAt:T(13,40),lanes:hostLanes(),drive:lent,lease:{p:'bob',from:T(14,5),until:T(15,5)},marks:[...OLD,{...CAROL_W,fate:'dropped',fresh:1}],anim:{drop:1},
  side:()=>[h('div',{cls:'sx-acts sx-in'},wait({cls:'calm',small:from('carol',T(14,16),'suggested'),q:CAROL_W.q,p:'Dropped. Nothing of it reached Codex.',m:'carol sees that you did not take it.'}))],who:st=>hostWho(st)}),
'expired':()=>st0({now:T(14,33),turns:REF.turns,hostAt:T(13,40),lanes:hostLanes(),drive:lent,lease:{p:'bob',from:T(14,5),until:T(15,5)},marks:[...OLD,{...CAROL_W,fate:'expired'}],
  side:()=>[h('div',{cls:'sx-acts'},wait({cls:'calm',small:from('carol',T(14,16),'suggested'),q:CAROL_W.q,p:'It dropped by itself at 14:31, after 15 minutes.',m:'carol was told it did not reach Codex. Ask carol to send it again if you want it now.'}))],who:st=>hostWho(st)}),
'eight':()=>st0({turns:REF.turns,hostAt:T(13,40),lanes:hostLanes(),drive:lent,lease:{p:'bob',from:T(14,5),until:T(15,5)},
  marks:[...OLD,...[[14,12,'carol'],[14,13,'bob'],[14,14,'carol'],[14,15,'bob'],[14,16,'carol'],[14,17,'bob'],[14,18,'carol'],[14,19,'bob']].map(([H,M,p],i)=>({p,at:T(H,M),role:p==='bob'?'prompt':'suggest',fate:'wait',q:EIGHT[i]}))],
  side:st=>[h('div',{cls:'sx-acts'},waitBlock(st,{p:'carol',at:T(14,12),role:'suggest',q:EIGHT[0]},true,'1 of 8'),
   wait({cls:'more',small:'7 more, the newest at 14:19',p:'Eight is as many as wait at once: what bob or carol sends now is refused, and they are told.',m:'Each drops by itself 15 minutes after it came.',acts:[lnk('Show all eight','')]}))],who:st=>hostWho(st)}),
/* ---------------------------------------------------------------- the wheel */
'drive-pick':()=>st0({now:T(14,4),turns:REF.turns.slice(0,3),hostAt:T(13,40),lanes:hostLanes(),marks:OLD.slice(0,2),preview:{p:'bob',until:T(15,4)},
  side:()=>[h('div',{cls:'sx-acts'},h('div',{},h('p',{cls:'sx-sent2'},'Let bob drive for ',D.pick('an hour',[[30,'half an hour'],[60,'an hour'],[120,'two hours'],[240,'four hours'],[480,'eight hours']],()=>0,'How long bob drives'),', until 15:04.'),
   h('p',{cls:'sx-key'},'Each prompt bob writes waits here, as a suggestion does, and goes to Codex only when you copy it in. You can take the wheel back at once.'),D.row(btn('Let bob drive','drive-code','k o'),lnk('Not now','joined'))))],
  who:st=>hostWho(st,{bob:'since 13:44',bobAct:null,carol:'since 13:52',carolAct:h('span',{},'may not drive: watches until 16:00 only')})}),
'drive-code':()=>Object.assign(STATES['drive-pick'](),{side:()=>[stat('Let bob drive until 15:04?','Huddle\u2019s window asks you first.'),h('div',{cls:'sx-acts'},D.wcode('4R2X','bob\u2019s prompts would wait here for you to copy them into Codex.',()=>S.go('drive-pick')))]}),
'driving':()=>st0({now:T(14,9),turns:REF.turns.slice(0,3),hostAt:T(13,40),lanes:hostLanes(),marks:OLD.slice(0,2),drive:lent,lease:{p:'bob',from:T(14,5),until:T(15,5)},anim:{lend:1},
  side:()=>[stat('bob drives refund-emails until 15:05.','Each prompt bob writes waits here for you to copy into Codex. carol may still suggest.')],who:st=>hostWho(st)}),
'prompt':()=>st0({now:T(14,19),turns:REF.turns,hostAt:T(13,40),lanes:hostLanes(),drive:lent,lease:{p:'bob',from:T(14,5),until:T(15,5)},marks:[...OLD,{...BOB_P,fate:'wait'}],
  side:st=>[h('div',{cls:'sx-acts'},waitBlock(st,BOB_P,true))],who:st=>hostWho(st)}),
'taken':()=>st0({now:T(14,28),turns:REF.turns,hostAt:T(13,40),lanes:hostLanes(),drive:[...lent,[T(14,24),'alice']],back:{p:'bob',until:T(15,5)},marks:[...OLD,{...CAROL_W,fate:'copied'},{...BOB_P,fate:'dropped',why:'back'}],anim:{back:1},
  side:()=>[stat('You took the wheel back at 14:24.','bob\u2019s prompt that waited was dropped, and bob was told. bob may still suggest, and may drive again when you let them.'),h('div',{cls:'sx-acts'},h('div',{},D.row(lnk('Let bob drive again','drive-pick'),lnk('Take back bob\u2019s right to drive','')))),],
  who:st=>hostWho(st,{bob:'drove 14:05 to 14:24',bobAct:null})}),
'lease-ended':()=>st0({now:T(15,9),turns:[...REF.turns,{by:'bob',at:T(14,40),via:'prompt',q:'Then run the mail tests and show me what failed.',said:'All 31 mail tests pass. The 421 test waits 2 seconds, then 4.',files:[F('tests/','mail.rs',2)]}],hostAt:T(13,40),lanes:hostLanes(),drive:[...lent,[T(15,5),'alice']],marks:[...OLD,{...CAROL_W,fate:'copied'},{...BOB_P,at:T(14,39),fate:'copied'}],ended:{p:'bob',at:T(15,5)},
  side:()=>[stat('bob\u2019s hour ended at 15:05.','You drive again. bob may still suggest.'),h('div',{cls:'sx-acts'},h('div',{},D.row(lnk('Let bob drive again','drive-pick'))))],
  who:st=>hostWho(st,{bob:'drove 14:05 to 15:05',bobAct:null})}),
/* ---------------------------------------------------------------- a halt: Claude Code after a take-back */
'halt':()=>st0({s:ERR,now:T(14,34),turns:ERR.turns,hostAt:T(13,58),lanes:[L('alice',ERR.start),L('bob',T(14,2))],drive:[[T(14,20),'bob'],[T(14,31),'alice']],halt:{at:T(14,31)},marks:[{p:'bob',at:T(14,21),role:'prompt',fate:'copied',self:true}],
  side:()=>[h('div',{cls:'sx-acts'},wait({small:'since 14:31',p:'Claude Code in error-pages stops at each tool call.',m:'You took the wheel back while bob drove, so Huddle stopped it at its next tool call: nothing bob started goes on without you. What you type in its terminal still goes in; it ends each turn at its first tool call.',acts:[btn('Let it use its tools again','halt-code')]}))],
  who:st=>[R('alice','host it and drive again',lnk('Stop hosting','stopped')),R('bob','drove 14:20 to 14:31')]}),
'halt-code':()=>Object.assign(STATES.halt(),{side:()=>[stat('Let Claude Code use its tools again?','Huddle\u2019s window asks you first.'),h('div',{cls:'sx-acts'},D.wcode('W3LC','Claude Code in error-pages would run tool calls again, starting with the one it stopped at.',()=>S.go('halt')))]}),
'halt-gone':()=>st0({s:ERR,now:T(14,41),turns:[...ERR.turns,{by:'alice',at:T(14,37),q:'Go on, and check that a code missing from errors.toml falls back to the plain text.',said:'Claude Code is changing src/errors.rs.',files:[F('src/','errors.rs',2)],fresh:1}],hostAt:T(13,58),lanes:[L('alice',ERR.start),L('bob',T(14,2))],drive:[[T(14,20),'bob'],[T(14,31),'alice']],halt:{at:T(14,31),until:T(14,36)},marks:[{p:'bob',at:T(14,21),role:'prompt',fate:'copied',self:true}],anim:{resume:1},
  side:()=>[stat('Claude Code uses its tools again since 14:36.','It stood still for five minutes. The gap stays on its strand.')],
  who:st=>[R('alice','host it and drive',lnk('Stop hosting','stopped')),R('bob','drove 14:20 to 14:31',lnk('Let bob drive','drive-pick'))]}),
'halt-restart':()=>st0({s:ERR,now:T(14,34),turns:ERR.turns,lanes:[L('alice',ERR.start),L('bob',T(14,2),{to:T(14,28)})],drive:[[T(14,20),'bob'],[T(14,26),'alice']],halt:{at:T(14,26)},restart:{at:T(14,28)},hostAt:T(13,58),hostEnd:T(14,28),marks:[{p:'bob',at:T(14,21),role:'prompt',fate:'copied',self:true}],
  side:()=>[h('div',{cls:'sx-acts'},wait({small:'since 14:26',p:'Claude Code in error-pages stops at each tool call.',m:'You took the wheel back at 14:26, and the halt outlives the restart at 14:28. Claude Code is not running now: when it starts again in this folder, it stops at its first tool call too.',acts:[btn('Let it use its tools again','halt-code')]}))],
  who:st=>[R('alice','hosted it until 14:28',lnk('Host it again','offer-code')),R('bob','drove 14:20 to 14:26',null,{gone:1})]}),
/* ---------------------------------------------------------------- hosting ends */
'stopped':()=>st0({now:T(14,36),turns:REF.turns,hostAt:T(13,40),hostEnd:T(14,29),lanes:hostLanes({bob:{to:T(14,29)},carol:{to:T(14,29)}}),drive:[...lent,[T(14,24),'alice']],marks:[...OLD,{...CAROL_W,fate:'copied'}],anim:{stop:1},
  side:()=>[stat('You stopped hosting at 14:29.','bob and carol left with it, and were told. Only you see refund-emails in full again.'),h('div',{cls:'sx-acts'},h('div',{},D.row(btn('Host it again','offer-code','k o'))))],
  who:st=>[R('alice','Codex in your terminal'),R('bob','was in it 13:44 to 14:29',null,{gone:1}),R('carol','was in it 13:52 to 14:29',null,{gone:1})]}),
'ended-page':()=>Object.assign(STATES.stopped(),{side:()=>[stat('Hosting ended at 14:29.','No Huddle page was open on this computer for half a minute. bob and carol were told.'),h('div',{cls:'sx-acts'},h('div',{},D.row(btn('Host it again','offer-code','k o'))))]}),
'ended-restart':()=>Object.assign(STATES.stopped(),{restart:{at:T(14,29)},side:()=>[stat('Hosting ended at 14:29, when Huddle started again.','Hosting does not outlive Huddle. bob and carol were told. Codex itself went on in your terminal.'),h('div',{cls:'sx-acts'},h('div',{},D.row(btn('Host it again','offer-code','k o'))))]}),
'ended-agent':()=>Object.assign(STATES.stopped(),{agentEnd:T(14,29),side:()=>[stat('Codex stopped at 14:29, and hosting with it.','You closed it in your terminal. bob and carol were told. There is nothing left to host.')],
  who:st=>[R('alice','hosted it 13:40 to 14:29'),R('bob','was in it 13:44 to 14:29',null,{gone:1}),R('carol','was in it 13:52 to 14:29',null,{gone:1})]}),
/* ---------------------------------------------------------------- left over by a restart */
'leftover':()=>st0({s:RATE,now:T(14,52),turns:RATE.turns,lanes:[L('alice',RATE.start)],restart:{at:T(14,28)},left:{state:'runs'},
  side:()=>[h('div',{cls:'sx-acts'},wait({small:'since 14:28',p:'Claude Code still runs rate-limits, on its own.',m:'Huddle started it live at 11:02. Since Huddle started again at 14:28, nobody sees what it does or answers what it asks. Ending it stops what it is doing now; what it changed stays.',acts:[btn('End it','leftover-ended'),btn('Leave it running','leftover-left','k o')]}))],
  who:[R('alice','started it live at 11:02, in ~/code/payments')]}),
'leftover-ended':()=>Object.assign(STATES.leftover(),{now:T(14,53),left:{state:'ended',at:T(14,53)},anim:{end:1},side:()=>[stat('Claude Code for rate-limits has ended.','It ran on its own from 14:28 to 14:53. What it changed in ~/code/payments stays.'),h('div',{cls:'sx-acts'},h('div',{},D.row(lnk('Start a new session in ~/code/payments',''))))]}),
'leftover-left':()=>Object.assign(STATES.leftover(),{left:{state:'left'},side:()=>[stat('Claude Code for rate-limits runs on, on its own.','You left it running at 14:52. Huddle does not watch it or answer it, and does not ask you again.'),h('div',{cls:'sx-acts'},h('div',{},D.row(lnk('End it after all','leftover-ended'))))]}),
'leftover-refused':()=>Object.assign(STATES.leftover(),{side:()=>[h('div',{cls:'sx-acts'},wait({small:'since 14:28',p:'Claude Code still runs rate-limits, on its own.',m:'Huddle started it live at 11:02. Since Huddle started again at 14:28, nobody sees what it does or answers what it asks.',acts:[btn('End it','leftover-ended'),btn('Leave it running','leftover-left','k o')],
   after:h('p',{cls:'bad',role:'alert'},'Huddle did not end it: that process had already stopped at 14:52. Nothing is left running.')}))]}),
'leftover-unchecked':()=>Object.assign(STATES.leftover(),{left:{state:'runs',unchecked:true},side:()=>[h('div',{cls:'sx-acts'},wait({small:'since 14:28',p:'Claude Code may still run rate-limits, on its own.',m:'Huddle started it live at 11:02. On this computer Huddle cannot tell whether that program is still the one it started, so it will not end it. If you know it is, quit Claude Code in your computer\u2019s list of running programs.',acts:[btn('I have ended it','leftover-left','k o')]}))]}),
/* ---------------------------------------------------------------- the guest's side of hosting (bob) */
'guest-may':()=>st0({me:'bob',s:REF,now:T(13,43),turns:REF.turns.slice(0,2),hostAt:T(13,40),lanes:[L('alice',REF.start),L('bob',T(13,40),{may:'host'})],header:'guest',
  side:()=>[stat('alice hosts refund-emails since 13:40.','You may join it until 17:00: you read it as it happens and may suggest; alice copies into Codex what alice wants.'),h('div',{cls:'sx-acts'},h('div',{},D.row(btn('Join refund-emails','guest-joined'))))],
  who:[R('alice','hosts it, in Codex'),R('bob','may join, until 17:00',null,{off:1})]}),
'guest-joined':()=>st0({me:'bob',now:T(13,53),turns:REF.turns.slice(0,2),hostAt:T(13,40),lanes:[L('alice',REF.start),L('bob',T(13,44)),L('carol',T(13,52))],marks:[OLD[0]],header:'guest',
  side:()=>[stat('You joined at 13:44.','Everything from 13:02 is here, from alice\u2019s computer. alice\u2019s Codex runs in alice\u2019s terminal: what you suggest waits there until alice copies it in.'),suggestBox('What should Codex do next?','Suggest to alice')],
  who:[R('alice','hosts it and drives'),R('bob','since 13:44, can suggest'),R('carol','since 13:52')]}),
'guest-sent':()=>st0({me:'bob',now:T(13,57),turns:REF.turns.slice(0,2),hostAt:T(13,40),lanes:[L('alice',REF.start),L('bob',T(13,44)),L('carol',T(13,52))],marks:[OLD[0],{p:'bob',at:T(13,56),role:'suggest',fate:'sent'}],header:'guest',
  side:()=>[h('div',{cls:'sx-acts'},wait({cls:'calm',who:'bob',small:from('bob',T(13,56),'suggested'),q:REF.turns[2].q,p:'It waits on alice\u2019s computer for alice to copy it in.',m:'It drops by itself at 14:11 if alice does nothing. You are told either way.'})),suggestBox('What else should Codex do?','Suggest to alice')],
  who:[R('alice','hosts it and drives'),R('bob','since 13:44, can suggest'),R('carol','since 13:52')]}),
'guest-copied':()=>st0({me:'bob',now:T(13,59),turns:REF.turns.slice(0,3).map((t,i)=>i===2?{...t,said:'Codex is changing tests/refund.rs.',fresh:1}:t),hostAt:T(13,40),lanes:[L('alice',REF.start),L('bob',T(13,44)),L('carol',T(13,52))],marks:[OLD[0],{p:'bob',at:T(13,56),role:'suggest',fate:'copied',fresh:1}],header:'guest',anim:{copy:1},
  side:()=>[stat('alice copied your suggestion into Codex at 13:58.','Codex is on it now, as your words.'),suggestBox('What else should Codex do?','Suggest to alice')],
  who:[R('alice','hosts it and drives'),R('bob','since 13:44, can suggest'),R('carol','since 13:52')]}),
'guest-dropped':()=>st0({me:'bob',now:T(13,58),turns:REF.turns.slice(0,2),hostAt:T(13,40),lanes:[L('alice',REF.start),L('bob',T(13,44)),L('carol',T(13,52))],marks:[OLD[0],{p:'bob',at:T(13,56),role:'suggest',fate:'dropped',fresh:1}],header:'guest',anim:{drop:1},
  side:()=>[h('div',{cls:'sx-acts sx-in'},wait({cls:'calm',who:'bob',small:from('bob',T(13,56),'suggested'),q:REF.turns[2].q,p:'alice did not take it, at 13:58.',m:'Nothing of it reached Codex.'})),suggestBox('What should Codex do next?','Suggest to alice')],
  who:[R('alice','hosts it and drives'),R('bob','since 13:44, can suggest'),R('carol','since 13:52')]}),
'guest-drives':()=>st0({me:'bob',now:T(14,9),turns:REF.turns.slice(0,3),hostAt:T(13,40),lanes:[L('alice',REF.start),L('bob',T(13,44)),L('carol',T(13,52))],drive:lent,lease:{p:'bob',from:T(14,5),until:T(15,5)},marks:OLD.slice(0,2),header:'guest',anim:{lend:1},
  side:()=>[stat('alice lets you drive until 15:05.','What you send waits on alice\u2019s computer and goes to Codex when alice copies it in. alice can take the wheel back at any time.'),suggestBox('What should Codex do?','Send to alice')],
  who:[R('alice','hosts it'),R('bob','drives until 15:05'),R('carol','since 13:52')]}),
'guest-offline':()=>st0({me:'bob',now:T(14,23),turns:REF.turns,hostAt:T(13,40),lanes:hostLanes(),lost:T(14,22),drive:lent,lease:{p:'bob',from:T(14,5),until:T(15,5)},marks:[...OLD,{...CAROL_W,fate:'sent',other:1},{p:'bob',at:T(14,22),role:'prompt',fate:'sent',lost:1}],header:'guest',
  side:()=>[h('div',{cls:'sx-acts'},wait({cls:'calm',small:'14:22',p:'The link to alice\u2019s computer closed.',m:'Nothing new reaches you, and the prompt you sent at 14:22 has not reached alice. Huddle tries again when you join again.',acts:[btn('Join again','guest-drives','k o')]}))],
  who:[R('alice','hosts it; not reached since 14:22',null,{off:1}),R('bob','drives until 15:05'),R('carol','since 13:52')]}),
/* ---------------------------------------------------------------- following in full (bob) */
'follow':()=>st0({me:'bob',s:ERRF,now:T(14,20),turns:ERRF.turns,lanes:[L('alice',ERRF.start),L('bob',T(14,12),{follow:1})],follow:{at:T(14,12)},header:'follow',
  side:()=>[stat('You follow error-pages in full since 14:12.','Each step shows as it happens, from alice\u2019s computer. Before 14:12 Huddle has what Claude Code did, not what was said. alice sees that you follow.'),
   h('div',{cls:'sx-acts'},h('div',{},D.row(btn('Stop following','follow-ended','k o')),h('p',{cls:'sx-key'},'alice does not host it, so nothing you write reaches it.')))],
  who:[R('alice','drives, in Claude Code'),R('bob','follow, until 17:00')]}),
'follow-quiet':()=>Object.assign(STATES.follow(),{now:T(14,27),quiet:T(14,21),side:()=>[stat('Claude Code waits for alice since 14:21.','Its last turn ended at 14:21. You follow it in full since 14:12; the next turn shows here as it starts.'),h('div',{cls:'sx-acts'},h('div',{},D.row(btn('Stop following','follow-ended','k o'))))]}),
'follow-ended':()=>Object.assign(STATES.follow(),{lanes:[L('alice',ERRF.start),L('bob',T(14,12),{follow:1,to:T(14,20)})],followEnd:T(14,20),side:()=>[stat('You stopped following at 14:20.','alice was told. What you saw stays on this page until you leave it; Huddle does not keep it.')],who:[R('alice','drives, in Claude Code'),R('bob','followed 14:12 to 14:20',null,{gone:1})]}),
'follow-taken':()=>Object.assign(STATES.follow(),{lanes:[L('alice',ERRF.start),L('bob',T(14,12),{follow:1,to:T(14,20)})],followEnd:T(14,20),side:()=>[stat('alice took back your right to watch in full, at 14:20.','You no longer follow error-pages. What you saw stays on this page until you leave it.')],who:[R('alice','drives, in Claude Code'),R('bob','followed 14:12 to 14:20',null,{gone:1})]}),
'follow-offline':()=>Object.assign(STATES.follow(),{now:T(14,24),lost:T(14,20),follow:{at:T(14,12),lost:1},side:()=>[h('div',{cls:'sx-acts'},wait({cls:'calm',small:'since 14:20',p:'alice\u2019s computer does not answer.',m:'It may be asleep. You still follow error-pages: what happens there shows here once it answers again.'}))]}),
'followed':()=>st0({s:{...ERR,turns:null},now:T(14,20),turns:ERRF.turns.map(t=>t.grey?{...ERR.turns[t.at===T(13,40)?0:1],at:t.at}:{...t,steps:null,said:'Claude Code is changing src/main.rs.'}),lanes:[L('alice',ERRF.start),L('bob',T(14,12),{follow:1})],follow:{at:T(14,12),other:1},
  side:()=>[stat('bob follows error-pages in full since 14:12.','bob sees each step as it happens, because you let bob watch your sessions in full until 17:00. bob cannot write to it: you do not host it.'),h('div',{cls:'sx-acts'},h('div',{},D.row(btn('Take back bob\u2019s right','followed-back','k o'),lnk('Host it','offer-code'))))],
  who:[R('alice','drive, in Claude Code'),R('bob','follows, until 17:00')]}),
'followed-back':()=>Object.assign(STATES.followed(),{lanes:[L('alice',ERRF.start),L('bob',T(14,12),{follow:1,to:T(14,20)})],side:()=>[stat('bob no longer watches your sessions in full.','Taken back at 14:20. bob was told, and stopped following error-pages at once.'),h('div',{cls:'sx-acts'},h('div',{},D.row(lnk('Let bob watch again',''))))],who:[R('alice','drive, in Claude Code'),R('bob','followed 14:12 to 14:20',null,{gone:1})]}),
/* ---------------------------------------------------------------- first sight: the project day */
'day-offer':()=>({view:'day',k:'offer'}),
'day-hosted':()=>({view:'day',k:'hosted'}),
'day-waits':()=>({view:'day',k:'waits'}),
'day-halt':()=>({view:'day',k:'halt'}),
'day-leftover':()=>({view:'day',k:'leftover'}),
'day-follow':()=>({view:'day',k:'follow',me:'bob'}),
'day-followed':()=>({view:'day',k:'followed'}),
};
const EIGHT=['Back off before trying again: 2 seconds, then 4, then give up and log it.','Then run the mail tests and show me what failed.','Keep the 421 in the log line: support searches for it.','Name the retry count in the config, not in send.rs.','Show me the diff of send.rs before you go on.','Add a test where the server answers 421 twice.','Say in the commit why 421 and not 450.','Stop after the tests and wait for alice.'];
S.STATES=Object.keys(STATES);

/* a waiting input, at the top right: who, when, the words, Copy (the one filled button) and Drop */
function waitBlock(st,w,first,count){const ag=C.agentName(st.s.agent,1),left=w.at+TTL*MIN;
 return wait({who:w.p,small:h('span',{},h('b',{},w.p),` ${w.role==='prompt'?'drives, and wrote':'suggests'}, ${hm(w.at)}${count?'  \u00b7  '+count:''}`),q:w.q,
  acts:[D.btn(copyFor(ag),()=>S.go(first?'copied':''),first?'k':'k o'),D.btn('Drop',()=>S.go(first?'dropped':''),'k o')],
  m:first?`It drops by itself at ${hm(left)} if you do nothing. ${w.p} is told either way.`:null})}
function suggestBox(ph,label){const t=h('textarea',{'aria-label':ph,placeholder:ph,rows:'2'});
 return h('div',{cls:'sx-box'},h('label',{},'Your suggestion'),t,D.row(h('span',{},'alice can copy it into Codex.'),D.btn(label,()=>0,'k o')))}

/* ================================================================ the braid's model */
function holderAt(st,t){let d=st.s.host;for(const[at,p]of st.drive)if(at<=t)d=p;return d}

/* ================================================================ the Session level */
function sessView(st){
 const W=D.width(),pad=W<900?16:28,CW=W-2*pad;
 const wide=W>=1100,mid=!wide&&W>=600,nar=W<600;
 const RW=wide?Math.round(Math.max(300,Math.min(356,CW*.257))):0,DW=wide?CW-RW-44:CW;
 const root=h('div',{cls:'sx'+(wide?'':' one')});if(wide)root.style.setProperty('--rw',RW+'px');
 const side=h('div',{cls:'sx-side'}),draw=h('div',{cls:'sx-draw'});
 const NEXT=S.alt==='next'&&wide&&st.marks.some(m=>m.fate==='wait');
 /* the alternative compared on paper: what waits drawn as the next column, past now, where the curve lands */
 const sideNodes=NEXT?[stat('bob drives refund-emails until 15:05.','carol and bob may suggest.')]:st.side(st);
 if(wide)root.append(draw,side);else root.append(side,draw);
 side.append(...sideNodes);
 C.$('#p9').append(root);
 /* geometry */
 const FG=nar?58:wide?118:104;
 const ahead=st.lease||st.preview||st.back;
 const FUT=NEXT?330:ahead?(wide?140:mid?118:92):(wide?36:mid?30:20);
 const nowX=DW-FUT,avail=nowX-FG;
 const turns=st.turns,n=turns.length,now=st.now;
 /* columns: the last turn is the open one; earlier ones share the rest, folded when they would not fit */
 let cols=[];
 const curMin=nar?avail:st.follow&&!st.follow.other?(wide?Math.max(420,avail*.5):Math.max(330,avail*.56)):(wide?Math.max(290,Math.min(440,avail*.34)):Math.max(230,avail*.42));
 const MINC=wide?205:180;
 const k=nar?0:Math.max(0,Math.floor((avail-curMin)/MINC));
 let past=turns.slice(0,-1),fold=[];
 if(past.length>k){const f=k>=1?past.length-k+1:past.length;fold=past.slice(0,f);past=past.slice(f)}
 const pastN=past.length+(fold.length?1:0);
 const pw=pastN?(nar?Math.round(avail*.32):Math.min(wide?300:240,(avail-curMin)/pastN)):0;
 let x=FG;
 if(fold.length){cols.push({x,w:pw,a:fold[0].at,b:(past[0]||turns[n-1]).at,fold});x+=pw}
 past.forEach((t,i)=>{cols.push({x,w:pw,a:t.at,b:(past[i+1]||turns[n-1]).at,t});x+=pw});
 cols.push({x,w:nowX-x,a:turns[n-1].at,b:now,t:turns[n-1],cur:true});
 const X=t=>{if(t<=cols[0].a)return cols[0].x;for(const c of cols)if(t<c.b||c.cur){const u=Math.max(0,Math.min(1,(t-c.a)/Math.max(1,c.b-c.a)));return c.x+u*c.w}return nowX};
 const ends=[st.lease?.until,st.preview?.until,st.back?.until].filter(Boolean),fEnd=ends.length?Math.max(...ends):now+3600000;
 const XF=t=>t<=now?X(t):nowX+Math.min(1,(t-now)/(fEnd-now))*(FUT-(wide?62:mid?56:40));
 /* ---- the columns' words ---- */
 const colEls=[];
 const anyGrey=turns.some(t=>t.grey);
 const colNode=(c)=>{
  if(c.fold){const e=h('div',{cls:'sx-col fold'},h('small',{},`${hm(c.fold[0].at)} to ${hm(c.b)}`),h('p',{cls:'sx-q'},c.fold.length===1?'One earlier turn':`${['','One','Two','Three','Four','Five','Six','Seven','Eight'][c.fold.length]||c.fold.length} earlier turns`),
    h('ul',{},c.fold.map(t=>{const li=h('li',{},h('b',{},nm(t.by)),h('span',{},hm(t.at)));li.style.setProperty('--who',col(t.by));return li})),lnk('Unfold them',''));return e}
  const t=c.t,e=h('div',{cls:'sx-col'+(c.cur?' cur':'')+(t.grey?' grey':'')+(t.fresh?' fresh':'')});e.style.setProperty('--who',col(t.by));
  e.append(h('small',{},h('b',{},nm(t.by)),' '+hm(t.at)+(t.via==='suggest'?(t.by===ME?', your suggestion':', suggested'):'')));
  if(t.grey){e.append(h('p',{cls:'sx-q'},t.did+', in'),h('p',{cls:'s'},t.files.map((f,i)=>[h('span',{cls:'mono'},f[0]+f[1]),i<t.files.length-1?', ':'.'])))}
  else{e.append(h('p',{cls:'sx-q'},t.q));
   if(t.steps&&c.cur&&!st.quiet)e.append(steps(t.steps,nar));
   else if(t.said)e.append(h('p',{cls:'s'+(c.cur&&/is changing/.test(t.said)?' ink':'')},t.said));
   if(st.quiet&&c.cur)e.append(h('p',{cls:'s'},'errors.toml holds the three texts, loaded once at start. 14 tests pass.'));
   if(nar&&c.cur&&t.files)e.append(h('p',{cls:'s'},'Changed ',C.list(t.files.map(f=>f[1])),'.'))}
  return e};
 if(nar){/* at 400 the turns stack: the earlier ones in one line each, then the open one, full width */
  const box=h('div',{cls:'sx-stack'});
  if(cols.length>1){const ff=[...(cols[0].fold||[]),...cols.filter(c=>c.t&&!c.cur).map(c=>c.t)];
   const e=h('div',{cls:'sx-col fold'},h('p',{cls:'sx-q'},`${['','One','Two','Three','Four','Five'][ff.length]||ff.length} earlier turn${ff.length>1?'s':''}`),h('ul',{},ff.map(t=>{const li=h('li',{},h('b',{},nm(t.by)),h('span',{},hm(t.at)+(t.grey?', '+t.did:'')));li.style.setProperty('--who',col(t.by));return li})));
   e.style.position='static';box.append(e)}
  const cur=colNode(cols.at(-1));cur.style.position='static';cur.style.marginTop='18px';box.append(cur);draw.append(box)}
 else for(const c of cols){const e=colNode(c);D.at(e,c.x,0,{w:c.w});draw.append(e);colEls.push([c,e])}
 /* bottom-align the columns */
 let topPad=(anyGrey||st.header==='guest')&&!nar?34:0,colH=0;
 if(nar){colH=draw.firstChild.offsetHeight+6}
 else{for(const[,e]of colEls)colH=Math.max(colH,e.offsetHeight);for(const[,e]of colEls)e.style.top=(topPad+(anyGrey?0:colH-e.offsetHeight))+'px';colH+=topPad}
 /* ---- lanes ---- */
 const BG=nar?11:wide?15:13,TH=nar?2.6:3.2,LP=nar?30:wide?30:30,TW=nar?14:22;
 const L0=colH+(nar?50:62);
 const lanes=st.lanes,home={};lanes.forEach((l,i)=>home[l.p]=i);
 const laneAt=(p,t)=>{const d=holderAt(st,t);if(p===d)return 0;if(p===st.s.host&&d!==st.s.host)return home[d];return home[p]};
 const hand=st.drive.map(([t])=>t);
 const ease=(kf,x,wd)=>{let v=kf[0][1];for(let i=1;i<kf.length;i++)v+=(kf[i][1]-kf[i-1][1])*K.sst((x-kf[i][0])/(2*wd)+.5);return v};
 const KF={},WK={};
 for(const l of lanes){KF[l.p]=[[-1e9,laneAt(l.p,0)],...hand.map(t=>[X(t),laneAt(l.p,t)])];WK[l.p]=[[-1e9,holderAt(st,0)===l.p?1:0],...hand.map(t=>[X(t),holderAt(st,t)===l.p?1:0])]}
 const laneY=(p,x)=>L0+LP*ease(KF[p],x,TW);
 const drives=(p,x)=>{let v=ease(WK[p],x,8);if(st.halt&&holderAt(st,st.halt.at)===p){const a=X(st.halt.at),b=st.halt.until?X(st.halt.until):1e9;if(x>a-1&&x<b+1)v*=1-Math.min(1,Math.min(x-a+1,b+1-x)/5)}return v};
 const nL=lanes.length,BOT=L0+LP*(nL-1)+BG/2;
 /* ---- files ---- */
 const files=[];const fi={};
 cols.forEach((c,ci)=>{const ts=c.fold||[c.t];for(const t of ts)for(const[d,f,k2]of t.files||[]){const key=d+f;if(!(key in fi)){fi[key]=files.length;files.push({d,f,by:[]})}files[fi[key]].by.push({ci,k:k2,who:t.grey?null:t.by,j:ts.indexOf(t)})}});
 const FR=wide?52:48,FMAX=wide?5:4,FT=BOT+(nar?0:44);
 const shown=nar?[]:files.slice(0,FMAX);
 const Hgt=nar?BOT+28:FT+shown.length*FR+(files.length>FMAX?FR*.6:0)+8;
 draw.style.height=Hgt+'px';
 const svg=sv('svg',{width:DW,height:Hgt,class:'sx-ink','aria-hidden':'true'});draw.prepend(svg);
 const gB=sv('g',{}),gM=sv('g',{}),gD=sv('g',{}),gT=sv('g',{});svg.append(gB,gM,gD,gT);
 const A=st.anim||{};
 /* the rule over the turns before you joined, and your colour down to your lane where you came in (as on 12) */
 const myLane=lanes.find(l=>l.p===ME&&ME!==st.s.host&&!l.may&&!l.follow);
 if(st.header==='guest'&&myLane&&!nar){const xj=X(myLane.from),bef=cols.filter(c=>c.x+c.w<=xj+2);
  if(bef.length){const a0=bef[0].x,b0=bef.at(-1).x+bef.at(-1).w-16;draw.append(D.at(h('div',{cls:'sx-before'},`Before you joined, from ${st.s.host}\u2019s computer`),a0,2,{w:b0-a0}))}
  const inText=cols.some(c=>xj>c.x-10&&xj<c.x+c.w);gB.append(sv('line',{x1:xj,x2:xj,y1:inText?colH+10:topPad,y2:L0+LP*home[ME]-6,style:`stroke:${col(ME)};stroke-width:1.5`}))}
 /* the rule over what came before you followed */
 if(anyGrey&&!nar){const g0=cols.filter(c=>c.t&&c.t.grey||c.fold);const a=g0[0].x,b=g0.at(-1).x+g0.at(-1).w-16;const r=D.at(h('div',{cls:'sx-before'},'Before you followed: what Claude Code did, not what was said'),a,2,{w:b-a});draw.append(r)}
 /* ---- each person's strand ---- */
 const run=(pts,c,g,cls,rs)=>{if(pts.length<2)return null;const p=sv('path',{d:RIB(pts,{flatStart:!rs}),class:'tm-s'+(cls?' '+cls:''),style:`fill:${c}`});g.append(p);return p};
 const strand={};
 for(let l of lanes){
  const c=col(l.p),isHost=l.p===st.s.host;
  if(l.may){/* may join: a grey hair to an open ring at now (hosted), or only the ring and a hair ahead (not hosted yet) */
   const y=L0+LP*home[l.p];
   if(l.may==='host'){const a=X(l.from);const pth=sv('path',{d:`M${a} ${y}H${nowX-5}`,class:'sx-hair sx-life'});gB.append(pth);if(A.in)D.drawIn(pth)}
   gT.append(sv('circle',{cx:nowX,cy:y,r:nar?3.4:4.4,class:'tm-ring',style:`stroke:${c}`}));
   lab(draw,l.p,(l.may==='host'?X(l.from):nowX)-12,y,true);continue}
  if(st.lost&&l.to==null&&l.p!==ME)l={...l,lost:st.lost};
  const xs=X(l.from),xe=l.to!=null?X(l.to):l.lost!=null?X(l.lost):(isHost&&st.restart&&st.left)?X(st.restart.at):(isHost&&st.agentEnd)?X(st.agentEnd):nowX;
  const pts=[];for(let x=xs;x<=xe+.01;x+=2){const y=laneY(l.p,x),dv=drives(l.p,x),w=l.follow?TH*.85:TH+(BG-TH)*dv;pts.push({x,y,w})}
  if(pts.length&&pts.at(-1).x<xe)pts.push({x:xe,y:laneY(l.p,xe),w:pts.at(-1).w});
  strand[l.p]=pts;
  /* one ribbon per person, never cut where it thickens (a cut leaves a wedge at 200%); whoever ever holds the wheel is
     drawn above the others, with the paper edge, so the thick one crosses over the thin one */
  const ever=pts.some(q=>q.w>(TH+BG)/2);const p0=run(pts,c,ever?gD:gM,ever?'tm-drv':'',isHost);if(p0&&l.fresh&&A.join)p0.classList.add('sx-in');
  /* where it began: the host's strand from the session's start; anyone else from an open ring where they came in */
  if(!isHost){const r=sv('circle',{cx:xs,cy:pts[0].y,r:nar?3.4:4.4,class:'tm-ring',style:`stroke:${c}`});gT.append(r);if(l.fresh&&A.join)r.classList.add('sx-pop')}
  lab(draw,l.p,isHost?FG-14:xs-12,pts[0].y,false,isHost&&FG<70);
  /* where it ended: a cut */
  if(l.to!=null){const y=pts.at(-1).y,cut=sv('line',{x1:xe+3,x2:xe+3,y1:y-8,y2:y+8,class:'tm-cut'});gT.append(cut);if(A.stop)cut.classList.add('sx-in')}
  if(l.lost!=null){const y=pts.at(-1).y;gB.append(sv('path',{d:`M${xe} ${y}H${nowX}`,class:'sx-hair sx-life'}));gT.append(sv('circle',{cx:nowX,cy:y,r:4.4,class:'tm-ring',style:`stroke:${c}`}))}
  if(isHost&&st.agentEnd){const y=pts.at(-1).y;gT.append(sv('line',{x1:xe+3,x2:xe+3,y1:y-11,y2:y+11,class:'tm-cut'}))}
 }
 /* turns: fine cuts in the thick strand where a new prompt went in */
 cols.forEach((c,i)=>{if(!i)return;const x=c.x,d=holderAt(st,c.a);if(!strand[d])return;if(drives(d,x)<.98)return;const y=laneY(d,x);if(Math.abs((y-L0)/LP-Math.round((y-L0)/LP))>.01)return;
  gT.append(sv('line',{x1:x,x2:x,y1:y-BG/2+2.5,y2:y+BG/2-2.5,class:'tm-turn'}))});
 /* following: your colour from the minute you began, through the turns since (as where you joined, on 12) */
 if(st.follow&&!nar){const x=X(st.follow.at),c=col(st.follow.other?'bob':ME),inText=cols.some(c2=>x>c2.x-10&&x<c2.x+c2.w);gB.append(sv('line',{x1:x,x2:x,y1:inText?colH+10:topPad-2,y2:L0+LP*home[st.follow.other?'bob':ME]-6,style:`stroke:${c};stroke-width:1.5`}))}
 /* ---- what was sent: the approved held message ---- */
 const top0=x=>L0;
 for(const m of st.marks.filter(m=>m.at<=now)){
  const x=X(m.at),self=m.self||holderAt(st,m.at)===m.p;const y0=top0(x);
  const yEdge=y0+BG/2,c=col(m.p);
  if(m.fate==='copied'&&m.self)continue;/* a prompt of whoever drives: it is the turn itself */
  if(!self&&strand[m.p]){
   const sy=laneY(m.p,x)-(drives(m.p,x)>.5?BG/2:TH/2),end=m.fate==='wait'&&ME===st.s.host?yEdge+7:m.fate==='dropped'||m.fate==='expired'?yEdge+1:m.fate==='sent'?yEdge+6:yEdge-1;
   const xa=x-12,k2=(end-sy)*.5,d=`M${xa} ${sy}C${xa} ${sy+k2} ${x} ${end-k2} ${x} ${end}`;
   const halo=sv('path',{d,class:'tm-halo'}),p=sv('path',{d,class:'tm-msg'+(m.fate==='dropped'||m.fate==='expired'?' sx-gonemsg':''),style:`stroke:${m.fate==='expired'||m.fate==='dropped'?'var(--dot)':c}`});gT.append(halo,p)}
  if(m.fate==='wait'&&ME===st.s.host){const b=sv('rect',{x:x-2.5,y:y0-BG/2-7,width:5,height:BG+14,rx:2.5,class:'tm-blk'});gT.append(b);if(A.copy||A.drop)b.classList.add('sx-out')}
  else if(m.fate==='wait'||m.fate==='sent'){/* the guest sees their own words waiting: an open ring, expected, not yet */
   gT.append(sv('circle',{cx:x,cy:yEdge+(self?-BG/2:6),r:nar?3.2:4,class:'tm-ring',style:`stroke:${m.lost?'var(--dot)':c}`}))}
  else if(m.fate==='copied'){const d2=sv('circle',{cx:x,cy:y0,r:nar?2.8:3.4,class:'tm-dot',style:`fill:${c}`});gT.append(d2);if(m.fresh&&A.copy){d2.classList.add('sx-pop');const b=sv('rect',{x:x-2.5,y:y0-BG/2-7,width:5,height:BG+14,rx:2.5,class:'tm-blk sx-out'});gT.append(b)}}
  else if(m.fate==='dropped'||m.fate==='expired'){
   if(self){const ct=sv('line',{x1:x,x2:x,y1:y0-BG/2-6,y2:y0+BG/2+6,class:'tm-cut'});gT.append(ct)}
   else if(m.fresh&&A.drop){const b=sv('rect',{x:x-2.5,y:y0-BG/2-7,width:5,height:BG+14,rx:2.5,class:'tm-blk sx-out'});gT.append(b)}}
 }
 /* ---- the halt: a black bar where it stopped; the thick strand thins to a hair while it stands still ---- */
 if(st.halt){const x=X(st.halt.at)-(st.drive.some(([t])=>t===st.halt.at)?TW+6:0),y=L0;const b=sv('rect',{x:x-2.5,y:y-BG/2-7,width:5,height:BG+14,rx:2.5,class:st.halt.until?'':'tm-blk',style:st.halt.until?'fill:var(--dot)':''});gT.append(b);
  if(st.halt.until&&A.resume){const bb=sv('rect',{x:x-2.5,y:y-BG/2-7,width:5,height:BG+14,rx:2.5,class:'tm-blk sx-out'});gT.append(bb)}}
 /* ---- Huddle started again: a fine line across, named once ---- */
 if(st.restart){const x=X(st.restart.at);gB.append(sv('line',{x1:x,x2:x,y1:colH+8,y2:Hgt-4,class:'sx-rst'}));const t=h('span',{cls:'sx-tl'},'Huddle started again ',h('b',{},hm(st.restart.at)));D.at(t,x-8,colH+30);draw.append(t)}
 /* ---- left over: the process goes on past the restart, black while it waits for you ---- */
 if(st.left){const xa=X(st.restart.at),y=L0;
  if(st.left.state==='ended'){const xb=X(st.left.at);const p=sv('path',{d:`M${xa} ${y}H${xb}`,class:'sx-gone'});gM.append(p);gT.append(sv('circle',{cx:xb,cy:y,r:3.4,style:'fill:var(--dot)'}));if(A.end){const q=sv('path',{d:`M${xa} ${y}H${nowX}`,class:'sx-blk sx-out'});gT.append(q);p.classList.add('sx-in')}}
  else if(st.left.state==='left'){gM.append(sv('path',{d:`M${xa} ${y}H${nowX}`,class:'sx-gone'}));gT.append(sv('circle',{cx:nowX,cy:y,r:4.4,class:'tm-ring',style:'stroke:var(--mid)'}))}
  else{gM.append(sv('path',{d:`M${xa} ${y}H${nowX-3}`,class:'sx-blk'}));gT.append(sv('rect',{x:nowX-2.5,y:y-BG/2-7,width:5,height:BG+14,rx:2.5,class:'tm-blk'}))}}
 /* ---- past now: the wheel lent until a minute, as a hollow band; it shrinks back when taken back ---- */
 const band=(o,cls,lbl)=>{const p=o.p,x2=XF(o.until),y=L0,r=BG/2;const d=`M${nowX} ${y-r}H${x2-r}A${r} ${r} 0 0 1 ${x2-r} ${y+r}H${nowX}`;
  const e=sv('path',{d,class:'sx-band'+(cls?' '+cls:''),style:S.alt==='fill'?`stroke:none;fill:${C.tint?C.tint(p):col(p)}`:`stroke:${col(p)}`});gT.append(e);/* alt=fill: the alternative rejected, a filled band */
  if(lbl){const t=h('span',{cls:'sx-tl'},hm(o.until));D.at(t,x2,y-r-8);draw.append(t);
   if(x2-nowX>=84){const n0=h('span',{cls:'sx-tl c'},h('b',{},hm(now)));D.at(n0,nowX,y-r-8);draw.append(n0)}else t.textContent='until '+hm(o.until)}
  return e};
 if(st.lease){const e=band(st.lease,A.lend?'sx-grow':'',{t:'until '});}
 if(st.preview){const e=band(st.preview,'',{t:'until '});e.style.opacity='.6'}
 if(st.back){const e=band(st.back,'sx-shrink',null);if(C.still.matches)e.remove()}
 /* ---- files: a row each, a short stack of lines under the turn that changed it, in the colour of who asked ---- */
 shown.forEach((f,i)=>{const y=FT+i*FR+FR/2;const lb=h('div',{cls:'sx-fl'+(f.d?'':' one')},f.d?f.d:null,h('b',{},f.f));D.at(lb,0,y,{w:FG-14});draw.append(lb);
  for(const b of f.by){const c=cols[b.ci],x0=c.x+(c.fold?b.j*10:0),cw=Math.min(c.w*.6,wide?180:130),cc=b.who?col(b.who):'var(--dot)';
   for(let j=0;j<b.k;j++){const hh=(f.f.length*7+j*13+b.ci*5)%10/10,len=Math.max(26,cw*(.35+.6*hh)),ind=j%2?10:0,yy=y-((b.k-1)*5)/2+j*5;
    gM.append(sv('line',{x1:x0+ind,x2:x0+ind+len,y1:yy,y2:yy,class:'sx-file',style:`stroke:${cc}`}))}}});
 if(files.length>FMAX&&!nar){const t=h('div',{cls:'sx-fl one'},`and ${files.length-FMAX} more`);D.at(t,0,FT+FMAX*FR+10,{w:FG+200});draw.append(t)}
 if(NEXT){const w=st.side(st)[0].firstChild;w.classList.add('sx-next');D.at(w,nowX+26,0,{w:FUT-30});draw.append(w);w.style.top=Math.max(0,colH-w.offsetHeight)+'px'}
 /* ---- who is in it: level with their lanes at the right (wide), or a list under the drawing ---- */
 const who=(typeof st.who==='function'?st.who(st):st.who);
 const ul=h('ul',{cls:'sx-who'});
 for(const r of who){const li=h('li',{cls:'sx-r'},h('b',{cls:r.off?'off':r.gone?'gone':''},nm(r.p)),' '+r.phrase+(r.act?' ':''),r.act||null);li.style.setProperty('--who',col(r.p));li.dataset.p=r.p;ul.append(li)}
 if(wide){side.append(ul);const sideTop=[...side.children].filter(e=>e!==ul).reduce((m,e)=>Math.max(m,e.offsetTop+e.offsetHeight),0);
  const ys=who.map(r=>{const pts=strand[r.p];if(pts)return pts.at(-1).y;const l=lanes.find(z=>z.p===r.p);return l?L0+LP*home[r.p]:null});
  const room=ys.every(y=>y!=null)&&Math.min(...ys)-14>sideTop;
  if(room){const ord=[...ul.children].map((li,i)=>[li,ys[i]]).sort((a,b)=>a[1]-b[1]);ord.forEach(([li,y])=>{li.style.top=y+'px';ul.append(li)});/* rows closer than a line apart move down together */
   let last=-1e9;[...ul.children].forEach(li=>{const hh=li.offsetHeight;let c=parseFloat(li.style.top);if(c-hh/2<last+8)c=last+8+hh/2;li.style.top=c+'px';last=c+hh/2})}
  else ul.classList.add('flow');
  side.style.minHeight=Hgt+'px'}
 else{ul.classList.add('list');root.append(ul)}
 /* a word under the drawing, only where a mark needs one */
 const key=st.follow&&!st.follow.other?'Grey: the turns before you followed. Huddle had what Claude Code did in them, not what was said, and does not keep what you see now.':null;
 if(key)root.append(h('p',{cls:'sx-key'},key));
 return root}

function steps(list,nar){const ol=h('ol',{cls:'sx-steps'});
 for(const s of list){const li=h('li',{cls:s.now?'now':''},h('i',{},hm(s.at)),h('span',{},h('b',{},s.tool),h('span',{cls:'mono'},s.t),s.now?' now':''));
  if(s.out)li.append(h('pre',{},s.out));if(s.more)li.append(h('span',{cls:'more'},`and ${s.more} more lines, in the Turn view`));ol.append(li)}
 return ol}
function lab(draw,p,x,y,off,inGutter){const e=h('span',{cls:'sx-ln'+(off?' off':'')},nm(p));e.style.right=(draw.clientWidth||0)?'':'';draw.append(e);
 const w=e.offsetWidth;D.at(e,Math.max(0,x-w),y);return e}

/* ================================================================ the project day: first sight */
const DAYS={
 rate:{label:'rate-limits',q:'Run the load test and keep the numbers in docs/limits.md.',by:'alice',a:T(11,2),how:'Claude Code on your computer, live'},
 err:{label:'error-pages',q:'Move the three texts into one file, errors.toml, and load it once at start.',by:'alice',a:T(13,40),how:'Claude Code in your terminal'},
 ref:{label:'refund-emails',q:'When the mail server answers 421, try once more before giving up.',by:'alice',a:T(13,2),how:'Codex in your terminal'},
 ci:{label:'faster-ci',q:'Cache the cargo registry between runs.',by:'eli',a:T(9,20),e:T(14,2),how:'Claude Code on eli\u2019s computer'}};
function dayView(st){
 ME=st.me||'alice';const W=D.width(),pad=W<900?16:28,CW=W-2*pad,wide=W>=1100,nar=W<600;
 const k=st.k,now=k==='leftover'?T(14,52):k==='halt'?T(14,34):T(14,20),t0=T(9,0);
 const root=h('div',{});C.$('#p9').append(root);
 const ppl=h('ul',{cls:'sx-ppl'},[['bob','can drive'],['carol','can suggest'],['dana','approves pushes'],['eli','away']].filter(([p])=>p!==ME).map(([p,t])=>{const li=h('li',{},h('b',{},p),' '+t);li.style.setProperty('--who',col(p));return li}));
 root.append(ppl);
 const WW=wide?340:0,DW=wide?CW-WW-44:CW;
 const stage=h('div',{cls:'sx-day'});root.append(stage);
 /* what waits, first: at the top right (wide) or above the day (narrow) */
 const waits=[];
 if(k==='waits')waits.push(wait({who:'carol',small:h('span',{},h('b',{},'carol'),' suggests, in refund-emails, 14:16'),q:CAROL_W.q,acts:[D.btn('Copy for Codex',()=>0,'k'),D.btn('Drop',()=>0,'k o'),lnk('Open refund-emails','waits')],m:'It drops by itself at 14:31.'}));
 if(k==='halt')waits.push(wait({small:'error-pages, since 14:31',p:'Claude Code stops at each tool call in error-pages.',m:'You took the wheel back while bob drove.',acts:[btn('Let it use its tools again','halt-code'),lnk('Open error-pages','halt')]}));
 if(k==='leftover')waits.push(wait({small:'rate-limits, since 14:28',p:'Claude Code still runs rate-limits, on its own, since Huddle started again.',acts:[btn('End it','leftover-ended'),btn('Leave it running','leftover-left','k o')]}));
 /* the clock */
 const ax=h('div',{cls:'tm-axis'});stage.append(ax);
 const x0=0,x1=DW-(nar?18:30),X=t=>x0+(Math.max(t0,Math.min(now,t))-t0)/(now-t0)*(x1-x0);
 for(let H=9;H<=14;H+=nar?2:1){const x=X(T(H,0));if(x1-x<(nar?46:70))continue;ax.append(D.at(h('span',{cls:'tm-t'+(H===9?' st':'')},(H<10?'0':'')+H+':00'),x,0))}
 ax.append(D.at(h('span',{cls:'tm-t now'},hm(now)),x1,0));
 const rows=['rate','err','ref','ci'],RP=wide?128:132,Y0=nar?76:wide?110:150;
 const RY=[0,1,2,3.45].map(v=>Y0+v*RP);const Hgt=RY[3]+40;stage.style.height=Hgt+'px';
 const svg=sv('svg',{width:DW,height:Hgt,class:'sx-ink','aria-hidden':'true'});stage.prepend(svg);
 const gB=sv('g',{}),gM=sv('g',{}),gT=sv('g',{});svg.append(gB,gM,gT);
 const nowLine=sv('line',{x1:x1,x2:x1,y1:26,y2:Hgt-6,class:'tm-now'});gB.append(nowLine);
 if(k==='leftover'){const x=X(T(14,28));}
 let cur=Y0-40;
 rows.forEach((id,i)=>{const s=DAYS[id],a=X(s.a),e=s.e?X(s.e):x1,c=col(s.by);
  /* the label: name, what it does now, how it runs; a link only for what can be done here */
  const extra=[];
  if(id==='ref'){if(k==='offer')extra.push('. Only you see it in full. ',lnk('Host it','offer'));else if(k==='hosted')extra.push(', hosted since 13:40. bob and carol are in it. ',lnk('Stop hosting',''));else extra.push(`, hosted since 13:40. ${nm('bob')} ${ME==='bob'?'drive':'drives'} until 15:05.`)}
  if(id==='err'&&k==='follow')extra.push('. You may watch it in full until 17:00. ',lnk('Follow it','follow'));
  if(id==='err'&&k==='followed')extra.push('. bob follows it in full since 14:12. ',lnk('Take back bob\u2019s right','followed-back'));
  if(id==='err'&&k==='halt')extra.push('. bob drove it 14:20 to 14:31.');
  if(id==='rate'&&k==='leftover')extra.push('. Huddle started again at 14:28.');
  const how=ME!=='alice'&&s.by==='alice'?s.how.replace('your computer','alice\u2019s computer').replace('in your terminal','in alice\u2019s terminal'):s.how;
  const L=h('div',{cls:'sx-dl'},h('b',{},s.label),h('p',{},s.q),h('small',{},how,...extra));
  stage.append(L);let y;
  if(nar){D.at(L,0,cur,{w:Math.min(CW,x1-12)});L.style.transform='none';y=cur+L.offsetHeight+18;cur=y+(id==='ref'?62:44)}
  else{y=RY[i];const lw=Math.min(520,Math.max(260,a-24));
   if(a>300){L.classList.add('r');L.style.setProperty('--lw',lw+'px');D.at(L,Math.max(0,a-16-lw),y-6,{w:lw});L.style.transform='translateY(-50%)'}
   else D.at(L,a,y-16,{w:Math.min(x1-a-12,560)})}
  const BW=nar?11:wide?17:14,TH2=nar?2.4:3,LP2=nar?20:24,TW2=nar?10:16;
  const flat=(xa,xb,cc)=>{if(xb-xa<2)return;const pts=[];for(let x=xa;x<xb;x+=3)pts.push({x,y,w:BW});pts.push({x:xb,y,w:BW});gM.append(sv('path',{d:RIB(pts,{round:xb<x1-1}),style:`fill:${cc}`,class:'tm-s'}))};
  const blk=(x)=>gT.append(sv('rect',{x:x-2.5,y:y-BW/2-8,width:5,height:BW+16,rx:2.5,class:'tm-blk'}));
  let stop=e;
  if(id==='rate'&&k==='leftover')stop=X(T(14,28));
  if(id==='ref'&&k!=='offer'){/* hosted: who is in it joins under it; the wheel lent to bob since 14:05 swaps lanes */
   const sw=k==='hosted'?null:X(T(14,5)),ln={alice:0,bob:1,carol:2},from={alice:a,bob:X(T(13,44)),carol:X(T(13,52))};
   for(const p of['alice','bob','carol']){const pts=[];
    for(let x=from[p];x<=e+.01;x+=2){let l=ln[p],w=p==='alice'?BW:TH2;
     if(sw!=null&&(p==='alice'||p==='bob')){const u=K.sst((x-sw)/(2*TW2)+.5);l=p==='alice'?u:1-u;w=p==='alice'?BW+(TH2-BW)*u:TH2+(BW-TH2)*u}
     pts.push({x,y:y+LP2*l,w})}
    if(pts.length>1)gM.append(sv('path',{d:RIB(pts,{flatStart:p!=='alice'}),style:`fill:${col(p)}`,class:'tm-s'}));
    if(p!=='alice')gT.append(sv('circle',{cx:from[p],cy:y+LP2*ln[p],r:nar?3:3.8,class:'tm-ring',style:`stroke:${col(p)}`}))}
   if(k==='waits')blk(e)}
  else{flat(a,stop,c);
   if(id==='rate'&&k==='leftover'){gB.append(sv('line',{x1:stop,x2:stop,y1:y-BW,y2:y+BW,class:'tm-cut'}));gM.append(sv('path',{d:`M${stop+4} ${y}H${x1-3}`,class:'sx-blk'}));blk(x1)}
   if(id==='err'&&k==='halt')blk(e)}
  if(id==='err'&&(k==='follow'||k==='followed')){const xf=X(T(14,12));gM.append(sv('path',{d:`M${xf} ${y+LP2}H${x1}`,class:'sx-hair',style:`stroke:${col('bob')};stroke-width:${TH2}`}));gT.append(sv('circle',{cx:xf,cy:y+LP2,r:3.8,class:'tm-ring',style:`stroke:${col('bob')}`}))}
 });
 if(nar){stage.style.height=cur+'px';svg.setAttribute('height',cur);nowLine.setAttribute('y2',cur-6)}
 if(wide&&waits.length){const wb=h('div',{cls:'sx-dw sx-acts'},...waits);wb.style.setProperty('--ww',WW+'px');D.at(wb,DW+44,0);stage.append(wb)}
 else if(waits.length){root.insertBefore(h('div',{cls:'sx-acts'},...waits),ppl.nextSibling)}
 return root}

/* ================================================================ render, and go from one state to the next */
S.render=()=>{const name=S.state;const st=(STATES[name]||STATES.waits)();ME=st.me||'alice';
 const p9=C.$('#p9');p9.replaceChildren();document.body.classList.remove('bare');
 const day=st.view==='day';
 C.$('header h1').textContent=day?'payments-api':st.s.label;
 const where=C.$('#where');where.replaceChildren();
 if(day)where.append('storefront, infra-tools');
 else{const host=st.s.host,ag=C.agentName(st.s.agent);where.append(`${st.s.project}, ${ag} ${host===ME?(st.s.live?'on your computer':'in your terminal'):'in '+host+'\u2019s terminal'}`);
  if(st.header==='guest')where.append(' ',D.lnk('Leave',()=>0))}
 for(const b of C.$('#zoom').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.z===(day?'project':'session')));
 const on=C.$('#zoom [aria-pressed=true]'),bar=C.$('#zoom i');if(on){bar.style.width=on.offsetWidth+'px';bar.style.transform=`translateX(${on.offsetLeft}px)`}
 if(day)dayView(st);else sessView(st)};
S.go=name=>{if(!name||!STATES[name])return;S.state=name;S.render();const l=C.$('.sx-st b,.sx-w p');if(l)C.say(l.textContent)};
}
