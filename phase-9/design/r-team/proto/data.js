'use strict';
/* Sample teams for the prototype. Every name, time, prompt and count is sample data, shaped exactly like what the page
   reads from Huddle (GET /api/people, /api/view, /api/team/days; see DESIGN.md, "What is drawn from which data").
   Now is Tuesday 22 December 2026, 14:20. */
{
const NOW=Date.now(),MIN=60000,HOUR=3600000,DAY=86400000;
const mid=(back=0)=>{const d=new Date(NOW);d.setHours(0,0,0,0);d.setDate(d.getDate()-back);return d.getTime()};
const T=(hh,mm=0,back=0)=>mid(back)+hh*HOUR+mm*MIN;/* a time today, or `back` days ago */
let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return(seed-1)/2147483646};
const pick=a=>a[Math.floor(rnd()*a.length)];
/* moments of work in a session: a tool call every few minutes, denser at the start of each turn */
const moments=(a,b,every=6)=>{const out=[];for(let t=a+2*MIN;t<b-MIN;t+=(every*(.5+rnd()))*MIN)out.push(t);return out};
/* 13 days of work in shared projects: one bead a day between first and last moment, most weekdays */
const history=(name,o={})=>{const hist=Array(13).fill(null),tog=Array(13).fill(null);
 for(let i=0;i<13;i++){const back=13-i,at=mid(back),wd=new Date(at).getDay();if(o.from!=null&&back>o.from)continue;if(o.upto!=null&&back<o.upto)continue;
  const p=wd===0||wd===6?(o.weekend||.08):(o.rate||.72);if(rnd()>p)continue;
  const a=at+(8+rnd()*3)*HOUR,b=a+(1.2+rnd()*6)*HOUR;hist[i]=[[a,b]];
  if(o.tog&&rnd()<o.tog){const ta=a+(b-a)*rnd()*.4,tb=ta+(b-a)*(.25+rnd()*.4);tog[i]=[[ta,Math.min(b,tb)]]}}
 return{hist,tog}};
const M={};HUD.data=M;
const mach=(name,online=true,o={})=>({name,online,seen:o.seen??null,compared:o.compared??null,joined:o.joined??mid(20),by_machine:o.by||null,here:!!o.here});
const person=(name,o)=>{const H=history(name,o.h||{});return{name,me:name==='alice',online:o.online??true,last:o.last??null,joined:o.joined??mid(40),by:o.by??'alice',removed:o.removed??null,machines:o.machines||[mach(name+'-laptop',o.online??true,{compared:true})],hist:o.hist||H.hist,tog:o.tog||H.tog,solos:o.solos||[]}};
const solo=(id,label,text,a,b,agent='claude-code',every=6)=>({id,label,text,start:a,end:b,ended:b!=null,live:b==null,agent,moments:moments(a,b??NOW,every)});

/* ---- 5 people, a working Tuesday ---- */
M.five=()=>{seed=11;const P=[
 person('alice',{joined:mid(60),machines:[mach('alice-laptop',true,{here:true}),mach('alice-studio',false,{seen:T(9,12)})],h:{rate:.8,tog:.5}}),
 person('bob',{joined:mid(52),machines:[mach('bob-mbp',true,{compared:true,joined:mid(48)}),mach('bob-studio',true,{compared:false,joined:mid(2),by:'bob-mbp'})],h:{rate:.75,tog:.55},
  solos:[solo('s-ledger','ledger-export','Export the ledger as CSV for finance.',T(8,12),T(9,31))]}),
 person('carol',{joined:mid(44),machines:[mach('carol-linux',true,{compared:false})],h:{rate:.6,tog:.3},
  solos:[solo('s-flaky','flaky-checkout','Find why the checkout test fails on Fridays.',T(8,34),T(10,2))]}),
 person('dana',{joined:mid(40),online:false,last:T(11,40),machines:[mach('dana-desktop',false,{seen:T(11,40),compared:true})],h:{rate:.8,tog:.15},
  solos:[solo('s-refund','refund-emails','Send one email per refund, not per item.',T(8,50),T(11,40),'codex',5)]}),
 person('eli',{joined:mid(10),machines:[mach('eli-laptop',true,{compared:true})],h:{rate:.7,from:10,tog:.1},
  solos:[solo('s-ci','faster-ci','Cache the cargo registry between CI runs.',T(11,50),null,'claude-code',4)]})];
 const rope={id:'s-retry',label:'retry-timeouts',text:'Make 409 final, and add a test that fails without the change.',host:'alice',agent:'claude-code',start:T(9,4),end:null,
  members:[{name:'alice',joined:T(9,4)},{name:'bob',joined:T(9,40)},{name:'carol',joined:T(10,12),watch:true}],
  drive:[[T(9,4),'alice'],[T(11,2),'bob'],[T(11,48),'alice'],[T(13,25),'bob']],until:{bob:T(17,0)},
  turns:[T(9,4),T(9,40),T(10,20),T(11,2),T(11,30),T(11,48),T(12,40),T(13,5),T(13,25),T(13,52),T(14,6)]};
 rope.moments=moments(rope.start,NOW,4);
 return{name:'acme',now:NOW,people:P,ropes:[rope],
  msgs:[{from:'s-refund',to:'s-retry',at:T(10,5),held:true,who:'dana',id:'m1',text:'refund-emails changes src/config.rs too: the retry limit there is read by the refund job. Keep the name RETRY_LIMIT or tell me.'},
        {from:'s-ci',to:'s-retry',at:T(13,50),held:false,who:'eli'}],
  files:[{a:'s-retry',b:'s-refund',at:T(11,5),file:'src/config.rs'}],
  waits:[{kind:'held',who:'dana',agent:'Codex',where:'retry-timeouts',at:T(10,5),msg:'m1'},{kind:'new-computer',who:'bob',machine:'bob-studio'}]}};

/* ---- two people, first day: nobody in a session yet ---- */
M.twoNew=(day=1)=>{seed=3;const P=[
 person('alice',{joined:T(17,3,day),machines:[mach('alice-laptop',true,{here:true})],hist:Array(13).fill(null),tog:Array(13).fill(null)}),
 person('bob',{joined:T(18,3,day),machines:[mach('bob-xps',true,{compared:false,joined:T(18,3,day)})],hist:Array(13).fill(null),tog:Array(13).fill(null)})];
 if(day===2){/* the second day: each had a session alone yesterday, outside any project, so only your own shows */
  P[0].hist[12]=[[T(9,10,1),T(12,40,1)]];P[0].joined=T(17,3,2);P[1].joined=T(18,3,2)}
 return{name:'acme',now:NOW,people:P,ropes:[],msgs:[],files:[],waits:[],young:true,project:false}};

/* ---- only you ---- */
M.alone=()=>({name:'acme',now:NOW,people:[person('alice',{joined:T(14,18),machines:[mach('alice-laptop',true,{here:true})],hist:Array(13).fill(null),tog:Array(13).fill(null)})],ropes:[],msgs:[],files:[],waits:[],young:true,project:false});

/* ---- two people deep in one session together ---- */
M.twoDeep=()=>{seed=5;const P=[
 person('alice',{joined:mid(12),machines:[mach('alice-laptop',true,{here:true})],h:{rate:.85,from:12,tog:.8}}),
 person('bob',{joined:mid(12),machines:[mach('bob-xps',true,{compared:true})],h:{rate:.85,from:12,tog:.8}})];
 const rope={id:'s-onboard',label:'onboarding-flow',text:'A trial with no card, and a card only when it ends.',host:'bob',agent:'claude-code',start:T(8,41),end:null,
  members:[{name:'bob',joined:T(8,41)},{name:'alice',joined:T(8,55)}],
  drive:[[T(8,41),'bob'],[T(9,55),'alice'],[T(11,10),'bob'],[T(12,30),'alice']],until:{alice:T(16,0)},
  turns:[T(8,41),T(9,2),T(9,30),T(9,55),T(10,30),T(11,10),T(11,35),T(12,5),T(12,30),T(13,20),T(13,52),T(14,14)],
  asks:[[T(8,41),'bob','Let a new customer sign up without a card.'],[T(9,55),'alice','Ask for the card when the trial ends, not before.'],[T(11,10),'bob','Write the email that says three days are left.'],[T(12,30),'alice','Make the tests pass, then show what changed.']]};
 rope.moments=moments(rope.start,NOW,3);
 return{name:'acme',now:NOW,people:P,ropes:[rope],msgs:[],files:[],waits:[]}};

/* ---- 20 and 50 people ---- */
const NAMES=['bob','carol','dana','eli','farid','grace','hiro','ines','jon','kemal','lena','mo','nadia','oskar','priya','quinn','rosa','sven','tomasz-wisniewski-kowalczyk','uma','viktor','wen','xavi','yara','zeno','abel','bea','cyrus','dalia','emre','fen','gus','hana','ivan','jun','kim','lior','maya','nils','olu','pia','raj','sol','tess','ugo','vera','wim','yusuf','zoe'];
const TOPICS=[['search-index','Rank search results by stock.'],['image-resize','Serve images at the size the page asks for.'],['deploy-checks','Run the smoke test after every deploy.'],['onboarding-copy','Say in plain words why a card is needed.'],['flaky-tests','Find what makes the cart test fail at midnight.'],['invoice-pdf','Put the tax number on every invoice.'],['rate-limits','Limit each customer to ten calls a second.'],['cache-headers','Let the browser keep pictures for a day.'],['sso-login','Sign in with the company account.'],['audit-log','Keep who changed a price, and when.'],['dark-charts','Draw the charts in dark mode too.'],['tz-bugs','Show times in the shop\u2019s own zone.']];
M.big=n=>{seed=n;const base=M.five();const P=[...base.people];const ropes=[...base.ropes],msgs=[...base.msgs],files=[...base.files];
 let ti=0;
 /* a second session with three people in it, none of them you */
 const g=['farid','grace','hiro'];for(const name of g)P.push(person(name,{joined:mid(20),machines:[mach(name+'-mbp',true,{compared:true})],h:{rate:.7}}));
 for(let i=4;i<NAMES.length&&P.length<n;i++){const name=NAMES[i],r=rnd(),joined=mid(4+Math.floor(rnd()*40));
  if(g.includes(name)){continue}
  if(r<.34){const [l,t]=TOPICS[ti++%TOPICS.length],a=T(8+Math.floor(rnd()*4),Math.floor(rnd()*59)),b=rnd()<.6?null:Math.min(NOW-20*MIN,a+(1+rnd()*3)*HOUR);
   P.push(person(name,{joined,machines:[mach(name+'-'+pick(['laptop','mbp','xps','desktop']),true,{compared:rnd()<.7})],h:{rate:.6},solos:[solo('s-'+name,l,t,a,b,pick(['claude-code','claude-code','codex']))]}))}
  else if(r<.78)P.push(person(name,{joined,machines:[mach(name+'-'+pick(['laptop','mbp','xps']),true,{compared:rnd()<.6})],h:{rate:.5}}))
  else{const back=Math.floor(1+rnd()*9),last=T(9+Math.floor(rnd()*8),Math.floor(rnd()*59),back);P.push(person(name,{joined,online:false,last,machines:[mach(name+'-desktop',false,{seen:last,compared:rnd()<.5})],h:{rate:.5,upto:back}}))}}
 P.find(p=>p.name==='farid').solos=[solo('s-farid','sso-login','Sign in with the company account.',T(8,20),T(9,10))];
 const r2={id:'s-checkout',label:'checkout-tax',text:'Charge the right tax for shops in two countries.',host:'grace',agent:'codex',start:T(9,30),end:null,members:[{name:'grace',joined:T(9,30)},{name:'farid',joined:T(10,40)},{name:'hiro',joined:T(12,5),watch:true}],drive:[[T(9,30),'grace'],[T(12,15),'farid']],turns:[T(9,30),T(10,10),T(10,40),T(11,30),T(12,15),T(13,10),T(13,55)]};
 r2.moments=moments(r2.start,NOW,5);ropes.push(r2);
 const w=P.find(p=>p.solos[0]&&p.solos[0].live&&!['alice','bob','carol','dana','eli'].includes(p.name));if(w)files.push({a:'s-checkout',b:w.solos[0].id,at:T(13,30),file:'src/tax/rates.rs'});
 return{name:'acme',now:NOW,people:P.slice(0,n),ropes,msgs,files,waits:base.waits}};

/* ---- dana away for a week: last seen last Tuesday ---- */
M.away=()=>{const W=M.five();const d=W.people.find(p=>p.name==='dana');d.last=T(17,5,7);d.machines[0].seen=d.last;d.solos=[];for(let i=6;i<13;i++){d.hist[i]=null;d.tog[i]=null}
 W.msgs=W.msgs.filter(m=>m.who!=='dana');W.files=[];W.waits=W.waits.filter(w=>w.kind!=='held');W.waits.unshift({kind:'ask',t:'Your Claude Code in retry-timeouts asks to push to main. It has waited since 13:58.',b:'Look at it'});return W};
}
