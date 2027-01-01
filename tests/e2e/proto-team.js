'use strict';
/* The approved prototype's sample data for the Team screen (design3/full/src/b-team.js, lines 10 to 119), copied as it is, so
   that tests/e2e/marks.html draws the prototype's own drawing with the marks of draw.js, to be set beside it. */
const ME='alice',C9=n=>`var(--${n})`;
const NOWT='14:20',HDAYS=[9,10,11,12,13,14,15,16,17,18,19,20,21],WKND=new Set([12,13,19,20]);
const DOW=d=>['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][new Date(2026,11,d).getDay()];
const mins=t=>{const[a,b]=t.split(':').map(Number);return a*60+b};
const sst=u=>u<=0?0:u>=1?1:u*u*(3-2*u);
const H=t=>t; /* times are kept as written */

/* ---------- sample data ---------- */
/* hist: day -> [first, last] activity in projects you share; tog: day -> [from, to] in one session with you */
const PEOPLE5=[
 {n:'alice',me:1,pcs:[{n:'alice-laptop',on:1},{n:'alice-studio',on:0,since:'09:12'}],
  hist:{9:['09:20','17:10'],10:['08:50','18:30'],11:['09:40','13:00'],14:['08:30','17:50'],15:['09:10','18:20'],16:['10:00','16:00'],17:['09:00','17:30'],18:['09:30','12:40'],21:['08:40','17:20']}},
 {n:'bob',pcs:[{n:'bob-mbp',on:1,cmp:1},{n:'bob-studio',on:1,since:'20 Dec',neu:1}],joined:{d:4,m:'Nov',by:'You'},
  hist:{9:['10:10','15:30'],10:['09:00','17:40'],11:['09:30','12:00'],14:['10:20','16:10'],15:['08:50','18:00'],17:['13:00','15:00'],18:['09:10','17:00'],20:['14:00','16:40'],21:['09:30','16:00']},
  tog:{10:['10:00','13:20'],11:['09:40','11:50'],15:['09:20','16:30'],18:['13:10','16:40'],21:['10:00','15:10']},newpc:{d:20,t:'16:40'}},
 {n:'carol',pcs:[{n:'carol-linux',on:1}],joined:{d:9,m:'Nov',by:'bob'},
  hist:{10:['13:00','16:00'],14:['09:00','12:30'],15:['10:10','15:20'],16:['14:00','17:00'],18:['09:20','11:40']},tog:{15:['11:00','14:10'],18:['09:40','11:10']}},
 {n:'dana',pcs:[{n:'dana-desktop',on:0,since:'11:40',cmp:1}],joined:{d:21,m:'Nov',by:'You'},last:'11:40',
  hist:{9:['08:20','16:50'],10:['08:10','17:30'],11:['08:30','15:10'],14:['08:15','16:40'],15:['08:20','12:30'],16:['08:00','17:10'],17:['08:40','16:20'],18:['08:10','12:00'],21:['08:30','16:30']},tog:{14:['13:00','15:30']}},
 {n:'eli',pcs:[{n:'eli-laptop',on:1,cmp:1}],joined:{d:12,m:'Dec',by:'You',x:'12'},
  hist:{14:['11:00','15:00'],15:['10:00','17:20'],16:['09:30','18:00'],17:['10:40','16:10'],18:['13:00','15:40'],21:['10:10','17:00']},tog:{16:['14:00','16:20']}}];

const RT={id:'rt',kind:'braid',name:'retry-timeouts',host:'alice',start:'09:00',
 status:'Make 409 final, and add a test that fails without the change.',where:'Claude Code on alice-laptop',
 /* lanes are rows: 0 is the middle, where the driver is once there are two; -1 above, 1 below. Who drove is kept apart */
 lanes:[['09:00',{alice:-1}],['09:40',{alice:-1,bob:0}],['10:12',{alice:-1,bob:0,carol:1}],['10:40',{alice:0,bob:-1,carol:1}],['11:30',{alice:-1,bob:0,carol:1}],['12:40',{alice:0,bob:-1,carol:1}],['13:25',{alice:-1,bob:0,carol:1}]],
 drive:[['09:00','alice'],['09:52','bob'],['10:40','alice'],['11:30','bob'],['12:40','alice'],['13:25','bob']],
 turns:['09:14','09:31','10:05','10:22','10:57','11:12','11:47','12:08','12:55','13:10','13:42','14:00','14:12']};
const SOLO5=[
 {id:'le',who:'bob',name:'ledger-export',status:'Export last month\u2019s ledger as CSV.',start:'08:31',end:'09:04',act:['08:36','08:43','08:49','08:55','09:01']},
 {id:'re',who:'dana',name:'refund-emails',status:'Moving refund mails onto the queue.',start:'08:12',end:'11:38',act:['08:16','08:24','08:33','08:47','09:02','09:14','09:39','09:52','10:03','10:31','10:52','11:20','11:34']},
 {id:'fc',who:'eli',name:'faster-ci',status:'Changed ci.yml and Cargo.toml.',start:'11:50',act:['11:55','12:10','12:31','12:48','13:20','13:44','13:58','14:11']}];
/* messages: sent, and given (or held) on the other side */
const LINKS5=[{t:'msg',from:'re',to:'rt',at:'09:58',arr:'10:05',who:'dana',held:1},{t:'file',a:'rt',b:'re',at:'11:08',file:'src/config.rs'},{t:'msg',from:'rt',to:'fc',at:'13:36',arr:'13:52',who:'alice'}];
const SAY5={
 alice:{d:'host retry-timeouts',x:'On alice-laptop. alice-studio is offline since 09:12.'},
 bob:{d:'drives since 13:25',x:'May drive until 17:00.',act:['Take back','give']},
 carol:{d:'watches since 10:12',x:'Not verified.',xl:['Compare words','compare']},
 dana:{d:'away since 11:40',x:'dana-desktop is offline. Words compared.',off:1},
 eli:{d:'alone since 11:50',x:'On eli-laptop. Words compared.',act:['Ask to join']}};

/* the large team: twenty people, the first five as above */
const XP=[
 ['ivan','deploy-checks','08:40',null,'Run the smoke test after every deploy.',{12:0,14:1,15:1,17:1,18:1,21:1},{14:1}],
 ['gus','search-index','09:05',null,'Rank search results by stock.',{9:1,10:1,15:1,16:1,17:1,21:1},{}],
 ['hana','image-resize','08:22',null,'Changed cache.ts and resize.ts.',{9:1,11:1,14:1,16:1,18:1,21:1},{11:1}],
 ['jun','onboarding-copy','12:55',null,'Shorter words on the first screen.',{10:1,15:1,16:1,17:1},{}],
 ['kim','flaky-tests','08:05','09:30','Changed ci.yml and retry_test.go.',{9:1,10:1,11:1,14:1,15:1,16:1,18:1,21:1},{9:1,16:1}],
 ['lena',null,null,null,null,{10:1,11:1,16:1},{}],['mo',null,null,null,null,{14:1,17:1,18:1},{17:1}],
 ['noor',null,null,null,null,{9:1,15:1},{}],['omar',null,null,null,null,{},{}],
 ['pia',null,null,null,null,{9:1,10:1,14:1,15:1,16:1,17:1,18:1,21:1},{}],['quinn',null,null,null,null,{9:1,10:1,11:1,14:1,15:1,16:1},{15:1}],
 ['rosa',null,null,null,null,{11:1,14:1,18:1,21:1},{}],['sam',null,null,null,null,{15:1,16:1,17:1,21:1},{}],
 ['tao',null,null,null,null,{9:1,14:1,16:1,17:1},{}],['uma',null,null,null,null,{10:1,14:1,15:1,16:1,18:1,21:1},{18:1}]];
const LAST20={pia:[21,'17:30','since yesterday 17:30'],quinn:[18,'16:10','since Friday 16:10'],rosa:[21,'19:05','since yesterday 19:05'],sam:[21,'20:10','since yesterday 20:10'],tao:[17,'15:00','since Thursday 15:00'],uma:[21,'16:12','since yesterday 16:12']};
const PCS20={ivan:'ivan-tower',gus:'gus-mbp',hana:'hana-air',jun:'jun-pc',kim:'kim-desk',lena:'lena-pc',mo:'mo-mbp',noor:'noor-desk',omar:'omar-air',pia:'pia-laptop',quinn:'quinn-pc',rosa:'rosa-mbp',sam:'sam-desk',tao:'tao-laptop',uma:'uma-air'};
function big(){
 let s=11;const rnd=()=>(s=(s*16807)%2147483647)/2147483647;
 const ppl=PEOPLE5.map(p=>({...p})),solo=[...SOLO5],say={...SAY5};
 for(const[n,ses,st,en,status,hd,tg]of XP){
  const hist={},tog={};
  for(const d in hd){const a=8*60+Math.round(rnd()*150),b=a+120+Math.round(rnd()*360);hist[d]=[fmt(a),fmt(Math.min(b,20*60))];if(tg[d]){const c=a+40,e=Math.min(c+100+Math.round(rnd()*80),b-20);tog[d]=[fmt(c),fmt(e)]}}
  const L=LAST20[n],p={n,pcs:[{n:PCS20[n],on:!L,cmp:rnd()>.45}],hist,tog,joined:{d:3+Math.round(rnd()*30),m:'Nov',by:'You'}};
  if(L){p.lastDay=L[0];p.last=L[1]}
  ppl.push(p);
  if(ses){const a=mins(st),e=en?mins(en):mins(NOWT),act=[];for(let t=a+4;t<e-3;t+=8+Math.round(rnd()*22))act.push(fmt(t));solo.push({id:n,who:n,name:ses,status,start:st,end:en,act});
   say[n]=en?{d:'online, on '+PCS20[n],x:''}:{d:'alone since '+st,x:'',act:['Ask to join']}}
  else if(L)say[n]={d:L[2],x:'Offline.',off:1};
  else say[n]={d:'on '+PCS20[n],x:`On ${PCS20[n]}. Nothing in your projects today.`};
 }
 say.dana={d:'away since 11:40',x:'',off:1};
 return{ppl,solo,say};
}
function fmt(m){return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')}

/* every state of the Team screen reads one of these */
function teamData(k){
 if(/^person-/.test(k)&&!PEOPLE5.some(p=>p.n===k.slice(7)))k='team-20';
 if(k==='team-first')return{count:'1 person',t0:'14:00',first:1,
  lede:['You\u2019re the only one on acme.',' Share the team link with teammates\u2014their timelines will appear here.'],
  ppl:[{n:'alice',me:1,pcs:[{n:'alice-laptop',on:1}],joined:{t:'14:18'},hist:{}}],ses:[],solo:[],links:[],
  say:{alice:{d:'started acme at 14:18',x:'On alice-laptop. No session has reached Huddle yet.'}},
  groups:[['alice']],waits:[]};
 if(k==='team-two')return{count:'2 people, both here',t0:'09:00',
  lede:['bob joined acme at 09:40.',' Add each other to a project to see each other\u2019s sessions.'],
  ppl:[{n:'alice',me:1,pcs:[{n:'alice-laptop',on:1}],joined:{t:'09:12'},hist:{}},{n:'bob',pcs:[{n:'bob-studio',on:1}],joined:{t:'09:40',by:'alice'},hist:{}}],
  ses:[{id:'rp',kind:'braid',name:'readme-pass',host:'alice',start:'09:31',status:'Say in the readme how to run the tests.',lanes:[['09:31',{alice:0}]],drive:[['09:31','alice']],turns:['09:44','09:58','10:31','11:20','12:05','13:12','13:50']}],solo:[],links:[],
  say:{alice:{d:'started acme at 09:12',x:'On alice-laptop.'},bob:{d:'joined at 09:40',x:'You let bob in, with the team link. You share no project yet, so Huddle shows none of bob\u2019s sessions.',acts:[['Make a project with bob','proj-new'],['Compare words','compare']]}},
  groups:[['alice','bob']],waits:[]};
 if(k==='team-20'){const B=big();return{count:'20 people, 13 here',t0:'08:00',big:1,
  lede:['bob and carol are in retry-timeouts with you.',' Seven more people work in your projects today.'],
  ppl:B.ppl,ses:[RT],solo:B.solo,say:B.say,
  links:[...LINKS5,{t:'msg',from:'ivan',to:'rt',at:'12:58',arr:'13:08',who:'ivan'},{t:'file',a:'gus',b:'hana',at:'12:05',file:'src/cache.ts'}],
  groups:[['alice','bob','carol','dana','ivan','eli','gus','hana','jun','kim'],['lena','mo','noor','omar'],['pia','quinn','rosa','sam','tao','uma']],
  heads:[null,'Online, no project activity today','Away'],waits:WAITS5}}
 const d={count:'5 people, 4 here',t0:'08:00',
  lede:['bob and carol are in retry-timeouts with you.',' eli works in faster-ci. dana has been away since 11:40.'],
  ppl:PEOPLE5.map(p=>({...p})),ses:[RT],solo:SOLO5,links:LINKS5,say:{...SAY5},groups:[['alice','bob','carol','dana','eli']],waits:WAITS5};
 if(k==='team-joined'){d.count='6 people, 5 here';d.joined='fay';
  d.lede=['fay joined acme just now.',' You let fay in, with the team link.'];
  d.ppl=[...d.ppl,{n:'fay',pcs:[{n:'fay-laptop',on:1}],joined:{t:'14:20',by:'alice'},hist:{},neu:1}];
  d.say={...d.say,fay:{d:'joined just now',x:'On fay-laptop. fay is in no project yet.',acts:[['Add fay to payments-api','proj-add'],['Compare words','compare']]}};
  d.groups=[['alice','bob','carol','dana','eli'],['fay']];d.heads=[null,'New in acme'];}
 if(k==='compare-done')d.say.carol={d:'watches since 10:12',x:'Words compared just now.',now:1};
 if(k==='removed'){d.count='4 people, 3 here';d.removed='carol';d.say.carol={d:'taken out at 14:20',x:'carol\u2019s computers no longer reach yours.',off:1};d.lede=['carol is out of acme.',' carol\u2019s strand ends where you took carol out.']}
 if(k==='invite-me-words')d.say.alice={d:'host retry-timeouts',x:'Waiting for your other computer: type maple-river-cloud-seven there within 24 hours.',now:1};
 if(k==='invite-me-joined')d.say.alice={d:'host retry-timeouts',x:'alice-studio-2 is in. alice-laptop let it in, so your projects count it as yours.',now:1};
 return d;
}
const WAITS5=[
 {t:'dana\u2019s Codex wrote to retry-timeouts at 10:05. It is held for you.',b:'Read it',go:'held'},
 {t:'bob-studio is new since you compared words with bob.',b:'Re-verify',go:'compare'}];
