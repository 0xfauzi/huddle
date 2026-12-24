/* =================================================================== TEAM
   The team right now. Each person is one row on one clock, read from left to right:
   the last 13 days (a bead for each day with work in projects you share; your colour under it on days you were in one
   session together), then today, where sessions are strands and your own live session is a braid of who drove,
   then the person's name and what is true now. Rows keep one rhythm; groups are set apart by a half row.
   Every mark is something Huddle keeps: the activity log (14 days by default), who joined and drove a session this
   person hosts, messages to and from this person's sessions, two sessions changing one file, who is online and since
   when, who let whom in, which computers had their words compared. Sample data. */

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
 carol:{d:'watches since 10:12',x:'Words not compared.',xl:['Compare words','compare']},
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
  lede:['Only you are in acme.',' Send the link to the people you work with. Their rows start here.'],
  ppl:[{n:'alice',me:1,pcs:[{n:'alice-laptop',on:1}],joined:{t:'14:18'},hist:{}}],ses:[],solo:[],links:[],
  say:{alice:{d:'started acme at 14:18',x:'On alice-laptop. No session has reached Huddle yet.'}},
  groups:[['alice']],waits:[]};
 if(k==='team-two')return{count:'2 people, both here',t0:'09:00',
  lede:['bob joined acme at 09:40.',' Put the two of you in a project to see each other\u2019s sessions.'],
  ppl:[{n:'alice',me:1,pcs:[{n:'alice-laptop',on:1}],joined:{t:'09:12'},hist:{}},{n:'bob',pcs:[{n:'bob-studio',on:1}],joined:{t:'09:40',by:'alice'},hist:{}}],
  ses:[{id:'rp',kind:'braid',name:'readme-pass',host:'alice',start:'09:31',status:'Say in the readme how to run the tests.',lanes:[['09:31',{alice:0}]],drive:[['09:31','alice']],turns:['09:44','09:58','10:31','11:20','12:05','13:12','13:50']}],solo:[],links:[],
  say:{alice:{d:'started acme at 09:12',x:'On alice-laptop.'},bob:{d:'joined at 09:40',x:'You let bob in, with the team link. You share no project yet, so Huddle shows none of bob\u2019s sessions.',acts:[['Make a project with bob','proj-new'],['Compare words','compare']]}},
  groups:[['alice','bob']],waits:[]};
 if(k==='team-20'){const B=big();return{count:'20 people, 13 here',t0:'08:00',big:1,
  lede:['bob and carol are in retry-timeouts with you.',' Seven more people work in your projects today.'],
  ppl:B.ppl,ses:[RT],solo:B.solo,say:B.say,
  links:[...LINKS5,{t:'msg',from:'ivan',to:'rt',at:'12:58',arr:'13:08',who:'ivan'},{t:'file',a:'gus',b:'hana',at:'12:05',file:'src/cache.ts'}],
  groups:[['alice','bob','carol','dana','ivan','eli','gus','hana','jun','kim'],['lena','mo','noor','omar'],['pia','quinn','rosa','sam','tao','uma']],
  heads:[null,'Here, nothing in your projects today','Away'],waits:WAITS5}}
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
 {t:'bob-studio is new since you compared words with bob.',b:'Compare again',go:'compare'}];

/* ---------- the drawing ---------- */
const ribbon9=pts=>{const L=[],R=[];for(let i=0;i<pts.length;i++){const a=pts[Math.max(0,i-1)],b=pts[Math.min(pts.length-1,i+1)];let dx=b.x-a.x,dy=b.y-a.y;const l=Math.hypot(dx,dy)||1;dx/=l;dy/=l;const w=pts[i].w/2;L.push([pts[i].x-dy*w,pts[i].y+dx*w]);R.push([pts[i].x+dy*w,pts[i].y-dx*w])}
 const f=p=>p[0].toFixed(1)+' '+p[1].toFixed(1),e=pts[pts.length-1],s=pts[0];
 return'M'+L.map(f).join('L')+`A${(e.w/2).toFixed(2)} ${(e.w/2).toFixed(2)} 0 0 1 `+f(R[R.length-1])+'L'+R.reverse().map(f).join('L')+`A${(s.w/2).toFixed(2)} ${(s.w/2).toFixed(2)} 0 0 1 `+f(L[0])+'Z'};
/* activity bumps; where they crowd (a narrow clock) they merge into one swell instead of adding up */
const bumps9=(x,xs,a,s)=>Math.min(a,xs.reduce((v,b)=>v+a*Math.exp(-(((x-b)/s)**2)),0));

const HP=new URLSearchParams(location.search).get('hp')||'row';
/* the two weeks as a small column of beads at the end of a name line: placement study B */
function beads(p){const s=sv('svg',{width:118,height:14,class:'tm-bd','aria-hidden':'true'});let x=0;
 for(const d of HDAYS){const w=WKND.has(d)?5:10;if(p.hist?.[d]){if(p.tog?.[d])s.append(sv('rect',{x:x+1,y:7,width:w-2,height:5,rx:2.5,style:`fill:${C(ME)}`}));s.append(sv('rect',{x:x+1,y:2,width:w-2,height:p.tog?.[d]?6:8,rx:3,style:`fill:${C(p.n)}`}))}else s.append(sv('rect',{x:x+w/2-.75,y:6,width:1.5,height:1.5,style:'fill:var(--rule)'}));x+=w}
 return s}
function team(){
 const k=K,D=teamData(k),W=root.clientWidth-56;
 const narrow=innerWidth<900,tiny=innerWidth<560;
 const panelOpen=/^(team-bob|person-|compare(?!-done)|give|offline|remove$|invite|held$)/.test(k)&&!/^invite-me-(words|joined)/.test(k);
 const focus=k==='team-bob'?'bob':/^person-/.test(k)?k.slice(7):/^compare/.test(k)?'carol':/^give/.test(k)?'eli':k==='offline'?'dana':k==='remove'?'carol':null;
 const Wd=panelOpen&&!narrow?W-410:W;
 const P=D.big?(narrow?34:44):narrow?(tiny?44:52):80, two=!D.big&&!narrow; /* row pitch, and whether a row has a second line */
 const byN=Object.fromEntries(D.ppl.map(p=>[p.n,p]));
 const nm=n=>n==='alice'?'You':n;

 /* the words at the top: what is happening, and what waits for you */
 const top=h('div',{cls:'tm-top'+(panelOpen&&!narrow?' tm-col':''),css:panelOpen&&!narrow?`width:${Wd}px`:''});root.append(top);
 top.append(h('h1',{cls:'tm-lede'+(D.joined?' tm-rise':'')},D.lede[0],h('span',{},D.lede[1])));
 if(D.waits.length){const wl=h('div',{cls:'tm-waits'});top.append(wl);
  for(const w of D.waits)wl.append(h('div',{cls:'tm-wait'},h('p',{},w.t),btn(w.b,()=>go(w.go),'k s')))}

 /* the clock: 13 days, then today */
 const stage=h('div',{cls:'tm-stage',css:`width:${Wd}px`});root.append(stage);
 const nameW=tiny?78:narrow?Math.min(170,Wd*.26):panelOpen?Math.max(230,Wd*.3):Math.max(300,Math.min(400,Wd*.28));
 const nameX=Wd-nameW, nowX=nameX-(tiny?14:narrow?22:34);
 const noHist=D.first||HP!=='row'||!D.ppl.some(p=>p.hist&&Object.keys(p.hist).length);
 const histW=noHist?0:tiny?Math.round(Wd*.27):narrow?Math.round(Wd*.24):Math.round(Math.min(380,Wd*.25));
 const gapW=noHist?0:tiny?10:narrow?16:30;
 const t0=mins(D.t0),tn=mins(NOWT),todayX0=histW+gapW;
 const X=t=>todayX0+(mins(t)-t0)/(tn-t0)*(nowX-todayX0);
 /* each past day is a cell; weekend days are half as wide */
 const units=HDAYS.reduce((s,d)=>s+(WKND.has(d)?.5:1),0),cell={};let cx=0;
 for(const d of HDAYS){const w=(WKND.has(d)?.5:1)*histW/units;cell[d]=[cx,cx+w];cx+=w}
 /* at 400 a day is too narrow for its hours: a day with work is then one bead across the day */
 const XD=(d,t)=>{const[a,b]=cell[d],pad=tiny?1.2:1.5;const u=tiny?(mins(t)<13*60?0:1):Math.max(0,Math.min(1,(mins(t)-8*60)/(12*60)));return a+pad+(b-a-2*pad)*u};

 /* rows: one rhythm, groups set apart by half a row */
 const axisH=tiny?40:46;let y=axisH+(D.ses.length?(narrow?40:56):26);
 const Y={},headY=[];
 D.groups.forEach((g,gi)=>{if(gi){y+=D.heads?.[gi]?(narrow?36:50):P*.4;if(D.heads?.[gi])headY.push([D.heads[gi],y-(narrow?30:40)])}for(const n of g){Y[n]=y;y+=P}});
 const Hgt=y-P+(two?40:28);
 stage.style.height=Hgt+'px';
 const svg=sv('svg',{width:Wd,height:Hgt,'aria-hidden':'true',class:'tm-ink'});stage.append(svg);
 const gBack=sv('g',{}),gHair=sv('g',{}),gMid=sv('g',{}),gTop=sv('g',{});svg.append(gBack,gHair,gMid,gTop);

 /* axis */
 const ax=h('div',{cls:'tm-axis'});stage.append(ax);
 if(!noHist){
  const lab=(x,t,c='')=>ax.append(h('span',{cls:'tm-t '+c,css:`left:${x}px`},t));
  lab(cell[9][0],tiny?'9 Dec':'9 Dec','st');
  for(const d of HDAYS)if(DOW(d)==='Mon'&&cell[d][0]>(tiny?40:56)&&cell[d][0]<histW-(tiny?20:44))lab(cell[d][0],String(d),'st');
 }
 const step=(nowX-todayX0)/((tn-t0)/60)<(tiny?44:64)?2:1;
 for(let m=Math.ceil(t0/60)*60;m<tn;m+=60*step){const x=X(fmt(m));if(nowX-x>(tiny?34:52)&&x-todayX0>(noHist?44:tiny?14:-1))ax.append(h('span',{cls:'tm-t',css:`left:${x}px`},fmt(m)))}
 if(noHist)ax.append(h('span',{cls:'tm-t st',css:`left:${X(D.t0)}px`},'Today'));
 ax.append(h('span',{cls:'tm-t now',css:`left:${nowX}px`},NOWT));
 /* what you can do from here, level with the clock */
 const acts=h('div',{cls:'tm-acts',hidden:panelOpen&&!narrow,css:narrow?'':`left:${nameX}px`});if(narrow)root.insertBefore(acts,stage);else ax.append(acts);
 if(D.big){const f=h('input',{cls:'f9 sm tm-find',placeholder:'Find a person','aria-label':'Find a person'});acts.append(f);
  f.oninput=()=>{const q=f.value.trim().toLowerCase();$$('.tm-r,.tm-list li[data-who]',root).forEach(r=>r.classList.toggle('tm-miss',!!q&&!r.dataset.who.includes(q)));svg.classList.toggle('tm-q',!!q)};
  f.onkeydown=e=>{if(e.key==='Enter'){const r=$$('.tm-r:not(.tm-miss)',stage)[0];if(r)openP(r.dataset.who)}}}
 acts.append(lnk('Invite someone',()=>go('invite')));if(!tiny||!D.big)acts.append(lnk('This computer',()=>go('computer')));
 /* now */
 gBack.append(sv('line',{x1:nowX,x2:nowX,y1:axisH-6,y2:Hgt-(two?14:6),class:'tm-now'}));
 if(!noHist)gBack.append(sv('line',{x1:histW+gapW/2,x2:histW+gapW/2,y1:axisH-6,y2:Hgt-(two?14:6),class:'tm-gap'}));

 /* ---- each person's thread, sampled from left to right ---- */
 const hair=tiny?1:1.25,SW=tiny?3:3.6,BG=tiny?9:narrow?12:16,TH=tiny?2.6:3.6,HW=tiny?4.6:narrow?6:8,ramp=tiny?6:9,TW=Math.min(30,P*.42);
 const braid=D.ses[0];
 const atNow=braid?braid.lanes[braid.lanes.length-1][1]:{};
 const bY=braid?(Object.keys(atNow).length>1?Y[Object.keys(atNow).find(w=>atNow[w]===0)]:Y[braid.host]-atNow[braid.host]*P):0;
 const smooth=(kf,x)=>{let v=kf[0][1];for(let i=1;i<kf.length;i++)v+=(kf[i][1]-kf[i-1][1])*sst((x-kf[i][0])/(2*TW)+.5);return v};
 const laneY=(w,x)=>bY+P*smooth(braid.lanes.filter(q=>w in q[1]).map(q=>[X(q[0]),q[1][w]]),x);
 const laneAt=(w,t)=>{let v=null;for(const q of braid.lanes)if(mins(q[0])<=mins(t)&&w in q[1])v=q[1][w];return v};
 const crossing=t=>braid.lanes.some(q=>q[0]===t&&Object.keys(q[1]).some(w=>laneAt(w,fmt(mins(t)-1))!==null&&laneAt(w,fmt(mins(t)-1))!==q[1][w]));
 const drives=(w,x)=>{const kf=braid.drive.map(q=>[X(q[0]),q[1]===w?1:0,crossing(q[0])?TW:5]);let v=kf[0][1];for(let i=1;i<kf.length;i++)v+=(kf[i][1]-kf[i-1][1])*sst((x-kf[i][0])/(2*kf[i][2])+.5);return v};
 const driverAt=x=>{let d=braid.drive[0][1];for(const q of braid.drive)if(X(q[0])<=x)d=q[1];return d};
 const inBraid=w=>braid&&braid.lanes.some(q=>w in q[1]);
 const joinX=w=>X(braid.lanes.find(q=>w in q[1])[0]);
 const strandAt={};const endX=nameX-(tiny?6:14);
 const run=(pts,c,g,cls='tm-s')=>{if(pts.length>1)g.append(sv('path',{d:ribbon9(pts),style:`fill:${c}`,class:cls}))};
 /* split a sampled thread into runs, so that the driving part can sit over the rest */
 const runs=(pts,test)=>{const out=[];let cur=[],t=null;for(const q of pts){const v=test(q);if(t!==null&&v!==t){out.push([t,cur]);cur=[cur[cur.length-1]]}t=v;cur.push(q)}if(cur.length)out.push([t,cur]);return out};
 const obsB=[];
 for(const p of D.ppl){
  if(D.joined===p.n)continue;
  const yh=Y[p.n],col=C(p.n),me=p.n===ME;
  const solos=D.solo.filter(s=>s.who===p.n);
  const xj=p.joined?.t?X(p.joined.t):p.joined?.x&&cell[+p.joined.x]?cell[+p.joined.x][0]+2:0;
  const xs=Math.max(0,xj);
  const xl=p.last?(p.lastDay?XD(p.lastDay,p.last):X(p.last)):null;
  const gone=D.removed===p.n,ib=inBraid(p.n),xjb=ib?joinX(p.n):0;
  const pts=[],ply=[],plies=[];
  for(let x=xs;x<=endX;x+=1.5){
   let y=yh,w=hair,off=0,mine=0;
   /* the past days: the thread swells over the hours of each day with work in shared projects */
   /* (past days are drawn after the thread as beads with round ends: see below) */
   /* today, alone in a session */
   for(const s of solos){const a=X(s.start),b=s.end?X(s.end):1e9;
    if(x>=a-ramp&&x<=b+ramp){const u=Math.min(sst((x-a)/ramp+1),s.end?sst((b-x)/ramp+1):1);w=Math.max(w,hair+(SW-hair)*u+(x>=a&&x<=Math.min(b,nowX)?bumps9(x,s.act.map(X),D.big||narrow?3.5:5,D.big||narrow?4:5)*sst((x-a)/ramp)*(s.end?sst((b-x)/ramp):1):0))}}
   /* today, in your session: lanes are rows; the driver is thick */
   if(ib&&x>=xjb-(me?ramp:56)){const q=Math.max(x,xjb),ly=laneY(p.n,Math.min(q,nowX)),dw=TH+(BG-TH)*drives(p.n,Math.min(q,nowX));
    if(me){const u=sst((x-xjb)/ramp+1);y=ly;w=hair+(dw-hair)*u}
    else{const u=sst((x-(xjb-56))/56);y=yh+(ly-yh)*u;w=x<xjb?w:dw}}
   if(gone&&x>nowX-2)break;
   if(mine){ply.push({x,y:yh+w/4,w:w/2})}
   else if(ply.length&&ply[ply.length-1].x>x-2){plies.push(ply.splice(0))}
   pts.push({x,y,w});
  }
  if(ply.length)plies.push(ply);
  /* the past days: a bead over the hours of each day with work in shared projects; where you were in one session
     together, a fine line of your colour lies under the bead, for those hours only */
  for(const d of HDAYS){const r=p.hist?.[d];if(!r||cell[d][1]<xs)continue;const a=Math.max(XD(d,r[0]),xs),b=Math.max(XD(d,r[1]),a+HW*.9);
   gMid.append(sv('rect',{x:a,y:yh-HW/2,width:b-a,height:HW,rx:HW/2,style:`fill:${col}`,class:'tm-s'}));
   const t=p.tog?.[d];if(t){const c=Math.max(XD(d,t[0]),a),f=Math.min(Math.max(XD(d,t[1]),c+3),b);const th=tiny?1.6:2;
    gMid.append(sv('rect',{x:c,y:yh+HW/2+(tiny?1.2:1.6),width:f-c,height:th,rx:th/2,style:`fill:${C(ME)}`,class:'tm-s'}))}
   pts.push(...[]);obsB.push([a-1,yh-HW/2-1,b+1,yh+HW/2+4])}
  strandAt[p.n]=pts;
  const live=xl==null?pts:pts.filter(q=>q.x<=xl-4.5);
  run(live,col,gMid);
  for(const q of plies)run(q,C(ME),gMid);
  /* the driving parts of your session lie over everything, with a fine edge of paper where they cross */
  if(ib)for(const q of braid.lanes){if(!(p.n in q[1])||!crossing(q[0])||q[1][p.n]!==0)continue;const xc=X(q[0]);
   const id='cx'+p.n+q[0].replace(':','');const cp=sv('clipPath',{id});cp.append(sv('rect',{x:xc-TW-2,y:-50,width:2*TW+4,height:Hgt+100}));gTop.append(cp);
   const seg=live.filter(r=>r.x>xc-TW-14&&r.x<xc+TW+14),pa=sv('path',{d:ribbon9(seg),style:`fill:${col}`,class:'tm-s tm-drv','clip-path':`url(#${id})`});gTop.append(pa)}
  if(xl!=null){run(pts.filter(q=>q.x>=xl+4.5).map(q=>({...q,w:Math.min(q.w,hair)})),'var(--life)',gHair);
   gTop.append(sv('circle',{cx:xl,cy:yh,r:tiny?3:4.2,class:'tm-ring',style:`stroke:${col}`}))}
  if(gone){const e=pts[pts.length-1];gTop.append(sv('line',{x1:e.x+2,x2:e.x+2,y1:e.y-8,y2:e.y+8,class:'tm-cut'}))}
  /* where the thread starts, when the person came in during these two weeks or today */
  if(xj>0)gTop.append(sv('circle',{cx:xs,cy:yh,r:tiny?2.4:3.2,style:`fill:${col}`}));
  /* a guest in your session: an open ring where they came in */
  if(ib&&!me)gTop.append(sv('circle',{cx:xjb,cy:laneY(p.n,xjb),r:tiny?3:4.2,class:'tm-ring',style:`stroke:${col}`}));
  /* a computer let in during these two weeks whose words you have not compared: it waits for you, so it is black */
  if(p.newpc){const x=XD(p.newpc.d,p.newpc.t);gTop.append(sv('rect',{x:x-2.5,y:yh-10,width:5,height:20,rx:2.5,class:'tm-blk'}))}
 }
 /* the braid: turns are fine cuts in the driving strand, where a new prompt went in */
 if(braid)for(const t of braid.turns){const x=X(t),d=driverAt(x);if(Math.abs(drives(d,x)-1)>.02)continue;const yy=laneY(d,x);if(Math.abs(yy-Math.round((yy-bY)/P)*P-bY)>.5)continue;
  gTop.append(sv('line',{x1:x,x2:x,y1:yy-BG/2+2.5,y2:yy+BG/2-2.5,class:'tm-turn'}))}

 /* session names sit just above where their strand begins */
 const sesLab=(name,st,x,yy,cls='')=>{const e=h('button',{cls:'tm-sn '+cls,css:`left:${x}px;top:${yy}px`,title:st||null},h('b',{},name),st&&!narrow?h('span',{},st):null);stage.append(e);labs.push(e);return e};const labs=[];
  if(braid&&!tiny)sesLab(braid.name,braid.status,X(braid.start),Y[braid.host]-BG/2-(narrow?24:50),'b');
 for(const s of D.solo){const yh=Y[s.who];if(yh==null||tiny)continue;const e=sesLab(s.name,s.status,X(s.start),yh-(narrow?22:27));if(s.end)e.dataset.ended=1}

 /* ---- marks between rows: messages, and one file changed by two sessions; each lands on the strand it concerns ---- */
 const onStrand=(id,x)=>{
  if(braid&&id===braid.id){const d=driverAt(x);return{y:laneY(d,x),hw:(TH+(BG-TH)*drives(d,x))/2}}
  const s=D.solo.find(q=>q.id===id);if(!s)return null;const pts=strandAt[s.who]||[];let best=pts[0];for(const q of pts)if(Math.abs(q.x-x)<Math.abs(best.x-x))best=q;return{y:best.y,hw:Math.max(best.w/2,SW/2)}};
 const fileLabs=[];
 for(const l of [...D.links.filter(q=>q.t==='msg'),...D.links.filter(q=>q.t!=='msg')]){
  if(l.t==='msg'){
   const x=X(l.at),xr=X(l.arr),a=onStrand(l.from,x),b=onStrand(l.to,xr);if(!a||!b)continue;
   const down=b.y>a.y,ys=a.y+(down?a.hw:-a.hw);
   const ye=l.held?b.y+(down?-b.hw-7:b.hw+7):b.y+(down?-b.hw:b.hw);
   const k=(ye-ys)*.5,d=`M${x} ${ys}C${x} ${ys+k} ${xr} ${ye-k} ${xr} ${ye}`;
   gTop.append(sv('path',{d,class:'tm-halo'}),sv('path',{d,class:'tm-msg',style:`stroke:${C(l.who)}`}));
   if(l.held)gTop.append(sv('rect',{x:xr-2.5,y:b.y-b.hw-8,width:5,height:2*b.hw+16,rx:2.5,class:'tm-blk'}));
   else gTop.append(sv('circle',{cx:xr,cy:b.y,r:tiny?2.2:3,style:`fill:${C(l.who)};stroke:var(--bg);stroke-width:1.5`}));
  }
  if(l.t==='file'){
   const x=X(l.at),a=onStrand(l.a,x),b=onStrand(l.b,x);if(!a||!b)continue;
   const y1=Math.min(a.y,b.y),y2=Math.max(a.y,b.y),d=`M${x} ${y1}V${y2}`;
   gTop.append(sv('path',{d,class:'tm-halo2'}),sv('path',{d,class:'tm-file'}));
   for(const yy of [y1,y2])gTop.append(sv('circle',{cx:x,cy:yy,r:tiny?2.4:3.2,class:'tm-knot'}));
   if(!tiny)fileLabs.push({x,y1,y2,file:l.file});
  }
 }

 /* ---- every word keeps clear of the ink: a map of what is drawn, in the stage's coordinates ---- */
 const obs=[...obsB];const sb=stage.getBoundingClientRect();
 for(const n in strandAt)for(const q of strandAt[n])if(q.w>hair+.1||n)obs.push([q.x-.8,q.y-q.w/2-1,q.x+.8,q.y+q.w/2+1]);
 for(const e of gTop.querySelectorAll('.tm-msg,.tm-file,.tm-new')){const L=e.getTotalLength();for(let t=0;t<=L;t+=3){const p=e.getPointAtLength(t);obs.push([p.x-2,p.y-2,p.x+2,p.y+2])}}
 for(const e of gTop.querySelectorAll(':scope>circle,:scope>rect')){const r=e.getBoundingClientRect();if(r.width)obs.push([r.left-sb.left-1,r.top-sb.top-1,r.right-sb.left+1,r.bottom-sb.top+1])}
 const free=(x0,y0,x1,y1)=>!obs.some(o=>o[2]>x0&&o[0]<x1&&o[3]>y0&&o[1]<y1);
 const firstHit=(x0,y0,y1,xmax)=>{let m=xmax;for(const o of obs)if(o[3]>y0&&o[1]<y1&&o[2]>x0&&o[0]<m)m=o[0];return m};
 /* session names, and their own words when the words fit whole before the next ink */
 for(const lb of labs){const r=lb.getBoundingClientRect(),x0=r.left-sb.left,y0=r.top-sb.top,y1=r.bottom-sb.top;
  const lim=firstHit(x0+1,y0,y1,nowX-6)-10,b=lb.querySelector('b'),sp=lb.querySelector('span');
  if(sp&&x0+(lb.classList.contains("b")?sp.scrollWidth:lb.scrollWidth)>lim)sp.style.display="none";
  if(b.offsetWidth>lim-x0){let lo=0;for(const o of obs)if(o[3]>y0&&o[1]<y1&&o[2]<=x0+1)lo=Math.max(lo,o[2]);
   const nx=lim-b.offsetWidth-14;if(nx>=lo+10&&nx>=todayX0-20&&!lb.dataset.ended){lb.style.left=nx+'px';lb.style.maxWidth=(b.offsetWidth+14)+'px'}else{lb.style.display='none';continue}}
  else lb.style.maxWidth=(lim-x0)+'px';
  const q=lb.getBoundingClientRect();obs.push([q.left-sb.left,q.top-sb.top,q.right-sb.left,q.bottom-sb.top])}
 /* the file two sessions change: its name sits beside the stitch, in the first free gap, right side first */
 for(const f of fileLabs){
  const t=h('div',{cls:'tm-fl'},h('span',{cls:'mono'},f.file),h('span',{},'changed by both'));stage.append(t);
  const gaps=[];for(let g=f.y2-P/2;g>f.y1;g-=P)gaps.push(g);gaps.push(f.y2+P/2,f.y1-P/2);
  let done=false;
  for(const one of[P<60,true,'name']){t.classList.toggle('one',!!one);if(one==='name')t.lastChild.style.display='none';
   const w=t.offsetWidth,hh=t.offsetHeight;
   place:for(const g of gaps)for(const side of[1,-1]){const x0=side>0?f.x+10:f.x-10-w;if(x0<todayX0||x0+w>nowX-4)continue;
    if(free(x0-4,g-hh/2-3,x0+w+4,g+hh/2+3)){t.style.left=x0+'px';t.style.top=g+'px';if(side<0)t.classList.add('lft');done=true;break place}}
   if(done)break}
  if(!done)t.style.display='none';
  else{const q=t.getBoundingClientRect();obs.push([q.left-sb.left,q.top-sb.top,q.right-sb.left,q.bottom-sb.top])}}
 /* someone just joined: the new thread leaves your strand at now, comes down to its row, then runs to the name */
 if(D.joined){const n=D.joined,yn=Y[n],col=C(n),sy=laneY(ME,nowX)+TH/2+1,R=16;
  const d=`M${nowX} ${sy}V${yn-R}Q${nowX} ${yn} ${nowX+R} ${yn}H${endX}`;
  const halo=sv('path',{d,class:'tm-halo3'}),p=sv('path',{d,class:'tm-new',style:`stroke:${col}`});gTop.append(halo,p);
  gTop.append(sv('circle',{cx:nowX,cy:sy,r:4.6,class:'tm-ring tm-pop',style:`stroke:${col}`}));
  if(!RM){requestAnimationFrame(()=>{const L=p.getTotalLength();for(const e of[p,halo]){e.style.setProperty('--len',L);e.classList.add('tm-draw')}})}
 }
 /* compare words done: the words were compared just now */

 /* ---- names, level with their rows ---- */
 const openP=n=>{if(n===ME)return go('computer');go(n==='bob'?'team-bob':n==='carol'?'compare':n==='eli'?'give':n==='dana'?'offline':'person-'+n)};
 for(const[t,yy]of headY)stage.append(h('p',{cls:'tm-gh',css:`left:${narrow?0:nameX}px;top:${yy}px`},t));
 for(const p of D.ppl){
  const s=D.say[p.n]||{},yy=Y[p.n],off=s.off||D.removed===p.n;
  const r=h('div',{cls:'tm-r'+(off?' off':'')+(two?' two':'')+(p===D.ppl[D.ppl.length-1]?' last':'')+(D.joined===p.n?' tm-rise2':''),'data-who':p.n,css:`left:${nameX}px;top:${yy}px;width:${nameW}px;--who:${C(p.n)}`});
  const l1=h('div',{cls:'l1'},h('button',{cls:'nm',on:()=>openP(p.n)},nm(p.n)),narrow?null:h('span',{cls:'d'},s.d||''));
  r.append(l1);
  if(HP==='name'&&!tiny&&p.n!==D.joined)l1.append(beads(p));
  if(s.act&&!narrow)l1.append(h('button',{cls:'tm-do',on:()=>s.act[1]?go(s.act[1]):openP(p.n)},s.act[0]));
  if(two&&s.x){const x=h('p',{cls:'x'+(s.xq?' xq':'')+(s.now?' fadein':''),title:s.x},s.x);if(s.xl)x.append(' ',lnk(s.xl[0],()=>go(s.xl[1])));r.append(x)}
  else if(!two&&!tiny&&D.big){const one=s.xq?s.x:null;if(one){l1.querySelector('.d').remove();l1.append(h('span',{cls:'x1',title:one},one))}}
  if(s.acts&&two)r.append(h('div',{cls:'row9 tm-acts2'},s.acts.map(([a,g],i)=>btn(a,()=>go(g),i?'k o s':'k s'))));
  stage.append(r);
 }
 /* the key, in words, under the two weeks */
 const key=!noHist&&!panelOpen?h('p',{cls:'tm-key',css:narrow?'':`max-width:${Math.max(histW+gapW+140,380)}px`},'Left of the line, the 13 days before today: a bead where someone worked in a project you share, and a line of your colour under it where you were in one session together. Work outside your projects is not shown.'):null;
 /* the first day: one thing to do */
 if(D.first){const yy=Y.alice+P;stage.style.height=(yy+70)+'px';svg.setAttribute('height',yy+70);
  stage.append(h('div',{cls:'tm-r two',css:`left:${nameX}px;top:${yy}px;width:${nameW}px`},h('div',{cls:'row9',css:'margin-top:0'},btn('Invite someone',()=>go('invite'),'k s'),btn('Connect your agents',()=>go('computer-first'),'k o s'))))}

 if(key)root.append(key);
 /* narrow: the words that do not fit beside the drawing follow it */
 if(narrow&&!panelOpen){
  const ul=h('ul',{cls:'tm-list'});root.append(ul);
  D.groups.forEach((g,gi)=>{if(gi&&D.heads?.[gi])ul.append(h('li',{cls:'tm-lh'},h('span',{}),h('p',{},D.heads[gi])));for(const n of g){const s=D.say[n]||{},p=byN[n],big=D.big&&n!==ME&&!['bob','carol'].includes(n);
   const sw=sv('svg',{width:22,height:10,'aria-hidden':'true'});sw.append(sv('path',{d:'M2 5H20',style:`stroke:${C(n)};stroke-width:${s.off?1.5:4};stroke-linecap:round;fill:none`}));
   const li=h('li',{cls:s.off?'off':'','data-who':n},sw,h('div',{},h('p',{},h('button',{cls:'nm',on:()=>openP(n)},nm(n)),' ',h('span',{cls:'d'},s.d||'')),s.x&&!big?h('p',{cls:'x'},s.x,s.xl?[' ',lnk(s.xl[0],()=>go(s.xl[1]))]:null):null,
    s.act&&big?h('p',{cls:'x'},lnk(s.act[0],()=>s.act[1]?go(s.act[1]):openP(n))):s.act?h('div',{cls:'row9',css:'margin-top:6px'},btn(s.act[0],()=>s.act[1]?go(s.act[1]):openP(n),'k o s')):null,
    s.acts?h('div',{cls:'row9',css:'margin-top:8px'},s.acts.map(([a,g],i)=>btn(a,()=>go(g),i?'k o s':'k s'))):null));
   ul.append(li)}});
  if(tiny)ul.append(h('li',{},h('span',{}),h('div',{},lnk('This computer',()=>go('computer')))));
 }
 if(panelOpen){
  stage.classList.add('tm-dim');
  $$('.tm-r,.tm-list li[data-who]',root).forEach(r=>{if(r.dataset.who===focus)r.classList.add('keep')});
  teamPanel(k,focus,D);
 }
 if(D.joined&&!RM)requestAnimationFrame(()=>root.classList.add('tm-go'));
 team.data=D;
}

/* ---------- the panel at the right: the one open thing ---------- */
const code9=(code,what,cancel,ok)=>[h('p',{cls:'code9b mono'},code),h('p',{cls:'say'},h('b',{},'Type this code into the window Huddle opened.')),h('p',{cls:'say m',css:'margin-top:6px'},what),h('div',{cls:'row9'},lnk('Cancel',cancel)),ok?proto('the code was typed and confirmed',ok):null];
const pcRow=(name,col,on,t,w,act)=>{const s=sv('svg',{width:30,height:12,'aria-hidden':'true'});s.append(fibre(on?'M2 6H28':'M2 6H18',col,5));if(!on)s.append(ring(24,6,col,3.6));
 const li=h('li',{},s,h('div',{},h('b',{},name),h('span',{cls:w?'w':''},t),act||null));
 li.append(lnk('Take out',()=>{li.after(h('li',{cls:'sure9'},h('div',{cls:'sure'},h('p',{},h('b',{},`Take ${name} out of acme?`),` It stops reaching your computers and leaves every project. It can come back only with the link or four words.`),h('div',{cls:'row9',css:'margin-top:0'},btn(`Take ${name} out`,e=>{e.target.closest('li').replaceWith(h('li',{},h('span',{cls:'did9'},`${name} is out of acme.`)))}),btn('Keep it',e=>e.target.closest('li').remove(),'k o')))))}));
 return li};
/* a person's two weeks, larger: the same beads as the row, with the days named */
function daysStrip(p,W){
 const s=sv('svg',{width:W,height:62,'aria-hidden':'true',class:'tm-days'}),units=HDAYS.reduce((a,d)=>a+(WKND.has(d)?.5:1),0)+1.4;
 let x=0;const col=C(p.n),y=20;const cells=[];
 for(const d of HDAYS){const w=(WKND.has(d)?.5:1)*W/units;cells.push([d,x,w]);x+=w}
 const today=[ 'today',x+6,W-x-6];
 const x0=p.joined?.m==='Dec'?(cells.find(c=>c[0]===p.joined.d)||[0,0])[1]:0;if(x0)s.append(sv('circle',{cx:x0,cy:y,r:2.6,style:`fill:${col}`}));
 s.append(sv('path',{d:`M${x0} ${y}H${W}`,style:`stroke:${col};stroke-width:1.25;fill:none`}));
 for(const[d,a,w]of cells){const r=p.hist?.[d],pad=w*.1,XX=t=>a+pad+(w-2*pad)*(mins(t)-7*60)/(14*60);
  if(r)s.append(sv('rect',{x:XX(r[0]),y:y-4,width:Math.max(8,XX(r[1])-XX(r[0])),height:8,rx:4,style:`fill:${col}`}));
  /* together: a fine line of your colour under the bead, for those hours */
  if(r&&p.tog?.[d]){const[c,e]=p.tog[d];s.append(sv('rect',{x:XX(c),y:y+6,width:Math.max(3,XX(e)-XX(c)),height:2.2,rx:1.1,style:`fill:${C(ME)}`}))}
  if((DOW(d)==='Mon'&&a<x-70)||d===9){const t=sv('text',{x:a+pad,y:54,class:'tm-dl'});t.textContent=d===9?'Wed 9':'Mon '+d;s.append(t)}}
 s.append(sv('rect',{x:today[1],y:y-4,width:today[2],height:8,rx:4,style:`fill:${col}`}));
 const t=sv('text',{x:W,y:54,class:'tm-dl now','text-anchor':'end'});t.textContent='Today';s.append(t);
 return s;
}
function hist13(p,S){const n=p.n,days=HDAYS.filter(d=>p.hist?.[d]).length,tog=HDAYS.filter(d=>p.tog?.[d]).length;
 S.push(h('h3',{},'The last 13 days, in your projects'));
 const box=h('div',{});S.push(box);requestAnimationFrame(()=>box.append(daysStrip(p,box.clientWidth||330)));
 S.push(h('p',{cls:'say m'},days?`${n} worked in your projects on ${days} of the 13 days${tog?`, and was in one session with you on ${tog}. There your colour runs under ${n}\u2019s`:''}.`:`Nothing of ${n}\u2019s in your projects in these 13 days.`));}
function personPanel(n,D,S){
 const p=(D.ppl.find(q=>q.n===n))||{n,pcs:[],hist:{}},s=D.say[n]||{};
 const days=HDAYS.filter(d=>p.hist?.[d]).length,tog=HDAYS.filter(d=>p.tog?.[d]).length;
 S.push(h('p',{cls:'tm-pl'},n==='bob'?'In retry-timeouts with you since 09:40, and driving since 13:25. May drive until 17:00.':`${s.d?s.d[0].toUpperCase()+s.d.slice(1):''}. ${s.x||''}`));
 hist13(p,S);
}
function teamPanel(k,focus,D){
 const close=()=>go('team');const S=[];const top=(t,as)=>{S.push(h('button',{cls:'shut',on:close},'Close'),h('h2',{},t));if(as)S.push(h('p',{cls:'as'},as))};
 if(/^invite/.test(k)){
  top('Invite someone','Whoever joins sees names and computers. Projects decide the rest.');
  S.push(h('h3',{},'The team link'),admit9([['bob',2,'4 Nov'],['dana',19,'21 Nov'],['eli',40,'12 Dec']],['someone new'],{W:340}),h('p',{cls:'say m'},'The people this computer let in. Anyone with the link can be next.'));
  if(k==='invite-new')S.push(h('p',{cls:'link9',title:LINK2},shortL(LINK2)),h('p',{cls:'say did9'},'This is the new link. The old one stopped working; everyone already in stays.'),h('div',{cls:'row9'},btn('Copy the link',e=>{e.target.textContent='Copied'})));
  else S.push(h('p',{cls:'link9',title:LINK},shortL(LINK)),h('div',{cls:'row9'},btn('Copy the link',e=>{e.target.textContent='Copied';tell('Copied')}),lnk('Make a new link',()=>go('invite-new'))),h('p',{cls:'say m'},'Anyone with it can join. Send it privately.'));
  S.push(h('h3',{},'Four words for one person'),admit9([],[k==='invite-friend'?'one person, once, within 24 hours':'one person, once'],{W:340}));
  if(k==='invite-friend')S.push(h('p',{cls:'code9b w'},'plum-tiger-lake-orbit'),h('p',{cls:'say m'},'They work once, within 24 hours, while this computer is online.'),h('div',{cls:'row9'},btn('Copy the words',e=>{e.target.textContent='Copied'})));
  else S.push(h('div',{cls:'row9'},btn('Make four words',()=>go('invite-friend'),'k o')));
  S.push(h('h3',{},'Another computer of yours'),admit9([['alice-studio',18,'20 Nov',C(ME)]],['joins as you',C(ME)],{W:340,mine:1}));
  if(k==='invite-me')S.push(...code9('K7QM','These words let a computer in as you, so Huddle asks first. Nothing is made yet.',()=>go('invite'),()=>go('invite-me-words')));
  else S.push(h('div',{cls:'row9'},btn('Make the words',()=>go('invite-me'),'k o')));
 }
 else if(/^compare/.test(k)){
  top('Compare words with carol','By voice or in person.');
  if(k==='compare-code')S.push(...code9('4R2X','The window shows the words and computers again. Check them once more there.',()=>go('compare'),()=>go('compare-done')));
  else{
   S.push(h('div',{cls:'words'},WORDS.map((w,i)=>h('span',{},h('i',{},String(i+1)),w))));
   S.push(h('div',{cls:'keys9'},h('div',{},h('span',{},'Yours'),h('span',{},'alice-laptop ',h('code',{},KEYS['alice-laptop']),h('br'),'alice-studio ',h('code',{},KEYS['alice-studio']))),h('div',{},h('span',{},'carol\u2019s'),h('span',{},'carol-linux ',h('code',{},KEYS['carol-linux'])))));
   S.push(say('Read them to carol and listen to carol\u2019s. Both of you must see the same computers.','m'));
   if(k==='compare-nowin')S.push(h('p',{cls:'bad'},'Huddle could not open its window, so nothing was recorded.'),say('It needs a desktop session to show a window in. On Linux it also needs zenity or kdialog; neither was found. Install one, then press They all match again.','m'));
   S.push(h('div',{cls:'row9'},btn('They all match',()=>go('compare-code')),btn('They do not',e=>{e.target.parentNode.after(h('div',{cls:'sure'},h('p',{},'Then someone may be in acme as carol, or as you. Give carol nothing until you know. If carol does not know one of those computers, take it out.'),btn('Take out carol-linux',()=>go('removed'),'k o')))},'k o')));
  }
 }
 else if(k==='team-bob'||/^person-/.test(k)){
  const n=focus,p=D.ppl.find(q=>q.n===n);
  top(n,p?.joined?.m?`In acme since ${p.joined.d} ${p.joined.m}. ${p.joined.by==='You'?'You':p.joined.by} let ${n} in.`:null);
  personPanel(n,D,S);
  S.push(h('h3',{},'Computers'));
  if(n==='bob')S.push(h('ul',{cls:'pc9'},pcRow('bob-mbp',C('bob'),1,'Online. Words compared.'),pcRow('bob-studio',C('bob'),1,'Let in on 20 Dec, by bob-mbp. Words not compared yet.',1,h('div',{cls:'row9',css:'margin-top:8px'},btn('Compare again',()=>go('compare'),'k s')))));
  else S.push(h('ul',{cls:'pc9'},(p?.pcs||[]).map(c=>pcRow(c.n,C(n),c.on,(c.on?'Online.':'Offline '+(D.say[n]?.x||'')+'.').replace('..','.')+(c.cmp?' Words compared.':' Words not compared.')))));
  if(n==='bob')rightsBlock(S,'bob');
  else{S.push(h('h3',{},`${n} may, in your sessions`),say('Nothing.','m'),h('div',{cls:'row9'},lnk(`Give ${n} more`,()=>go('give'))));
   const ses=D.solo.find(s=>s.who===n&&!s.end);if(ses)S.push(h('h3',{},'Now'),say(`${n} works alone in ${ses.name}.`),h('div',{cls:'row9'},btn('Ask to join',e=>{e.target.replaceWith(h('span',{cls:'did9'},`Asked. ${n} sees it in ${ses.name}.`))},'k o s')))}
 }
 else if(k==='held'){
  top('A message held for you','dana\u2019s Codex in refund-emails wrote to your Claude in retry-timeouts at 10:05.');
  S.push(h('p',{cls:'give',css:'font-size:21px;line-height:29px;margin:18px 0 10px'},'The refund emails now read the retry limit from src/config.rs. Please keep the key name max_retries.'));
  S.push(say('Held until you pass it on. Your Claude has not seen it.','m'));
  const r=h('div',{cls:'row9'},btn('Pass it on',()=>r.replaceWith(h('p',{cls:'say did9'},'Passed on to your Claude in retry-timeouts.'))),btn('Refuse',()=>r.replaceWith(h('p',{cls:'say did9'},'Refused. dana\u2019s Codex is told it was not passed on.')),'k o'));S.push(r);
  S.push(h('h3',{},'Messages from dana\u2019s agents'),h('p',{cls:'say'},'Held for you, as for everyone but eli. ',pick('Change',['delivered','held for you','refused'])));
 }
 else if(/^give/.test(k)){
  top('eli','In acme since 12 Dec. You let eli in.');hist13(D.ppl.find(q=>q.n==='eli'),S);
  S.push(h('h3',{},'eli may, in your sessions'),say('Nothing yet.','m'));
  if(k==='give-code')S.push(h('h3',{},'Give eli more'),h('p',{cls:'give'},'Let eli ',h('b',{},'drive when you allow it'),' in ',h('b',{},'payments-api'),', ',h('b',{},'every session'),', for ',h('b',{},'4 hours'),'.'),...code9('9TQH','The window says what eli may do, where, and until when.',()=>go('give'),()=>go('team')));
  else S.push(h('h3',{},'Give eli more'),h('p',{cls:'give'},'Let eli ',pick('watch in full',['watch in full','suggest','approve commands','drive when you allow it']),' in ',pick('payments-api',['payments-api','storefront']),', ',pick('every session',['every session','retry-timeouts only']),', for ',pick('1 hour',['1 hour','4 hours','until 18:00','8 hours, the longest you allow']),'.'),h('div',{cls:'row9'},btn('Give',()=>go('give-code'))),say('Huddle asks in its window first. Taking it back works at once.','m'));
  S.push(h('h3',{},'You may, in eli\u2019s sessions'),h('ul',{cls:'l9'},h('li',{},h('div',{},h('b',{},'Watch in full'),h('span',{},'storefront, until 17:30')),atOnce('Drop','Dropped.'))));
  S.push(h('h3',{},'Messages from eli\u2019s agents'),h('p',{cls:'say'},'Delivered to your agents. ',pick('Change',['delivered','held for you','refused'])));
 }
 else if(k==='offline'){
  top('dana','In acme since 21 Nov. You let dana in.');hist13(D.ppl.find(q=>q.n==='dana'),S);
  S.push(h('h3',{},'Computers'),h('ul',{cls:'pc9'},pcRow('dana-desktop',C('dana'),0,'Offline since 11:40. Words compared.')));
  S.push(h('h3',{},'dana may, in your sessions'),h('ul',{cls:'l9'},h('li',{},h('div',{},h('b',{},'Approve commands'),h('span',{},'payments-api, until 18:00. Given 14:10: dana-desktop learns it when it is back.')),atOnce('Take back','Taken back.'))));
  S.push(h('h3',{},'Waiting for dana'),say('A request of your Claude in retry-timeouts. bob may answer it too. If no one does by 14:25, it is refused.','m'),h('div',{cls:'row9'},btn('See it in payments-api',()=>go('approver-offline'),'k o')));
 }
 else if(k==='remove'){
  top('carol','In acme since 9 Nov. bob let carol in.');
  rightsBlock(S,'carol',1);
  S.push(h('div',{cls:'sure',css:'margin-top:26px'},h('p',{},h('b',{},'Take carol out of acme?'),' carol\u2019s computers stop reaching yours and carol leaves every project. To come back carol needs the team link, so make a new one if carol has it.'),h('div',{cls:'row9',css:'margin-top:0'},btn('Take carol out',()=>go('removed')),btn('Keep carol',close,'k o'))));
 }
 setSide(...S);
}
function rightsBlock(S,n,noOut){
 const r=RIGHTS[n];if(!r)return;
 S.push(h('h3',{},`${n} may, in your sessions`),r.gave.length?h('ul',{cls:'l9'},r.gave.map(([a,b])=>h('li',{},h('div',{},h('b',{},a),h('span',{},b)),atOnce('Take back','Taken back.')))):say('Nothing.','m'));
 S.push(h('div',{cls:'row9'},lnk(`Give ${n} more`,()=>go('give')),r.gave.length?atOnce('Take back everything','Everything taken back.'):null));
 if(r.got.length)S.push(h('h3',{},`You may, in ${n}\u2019s sessions`),h('ul',{cls:'l9'},r.got.map(([a,b])=>h('li',{},h('div',{},h('b',{},a.replace(/ bob\u2019s sessions/,'')),h('span',{},b)),atOnce('Drop','Dropped.')))));
 S.push(h('h3',{},`Messages from ${n}\u2019s agents`),h('p',{cls:'say'},'Held for you, as for everyone. ',pick('Change',['delivered','held for you','refused'])));
 if(!noOut)S.push(h('div',{css:'margin-top:30px'},lnk(`Take ${n} out of acme`,e=>{e.target.parentNode.replaceWith(h('div',{cls:'sure',css:'margin-top:26px'},h('p',{},h('b',{},`Take ${n} out of acme?`),` ${n}\u2019s computers stop reaching yours and ${n} leaves every project.`),h('div',{cls:'row9',css:'margin-top:0'},btn(`Take ${n} out`,n==='carol'?()=>go('removed'):e=>{e.target.closest('.sure').replaceWith(h('p',{cls:'say did9'},`${n} is out of acme.`))}),btn(`Keep ${n}`,()=>go('team'),'k o'))))})));
}
