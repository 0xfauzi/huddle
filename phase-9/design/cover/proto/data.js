'use strict';
/* PROTOTYPE ONLY. Believable sample data in the shape GET /api/sum gives (src/daemon/web/sum.rs in the cover lane), with
   the fields this design adds marked NEW in DESIGN.md: each session's task (`text`), who was in a live session and
   when (`with`), the messages between sessions and whether they were answered (`messages`), and the projects and
   people the "all" and "person" scopes read. Today is Tuesday 22 December 2026, 14:20, as in the approved pictures. */
{
const DAY=86400000,STEP=300000;
const NOW=new Date(2026,11,22,14,20).getTime();
const d=(m,dd,hh=0,mm=0)=>new Date(2026,m,dd,hh,mm).getTime();
const at=(day,t)=>{const[a,b]=t.split(':').map(Number);const x=new Date(day);x.setHours(a,b,0,0);return x.getTime()};
/* a small seeded random, so the sample is the same every time */
const rnd=seed=>{let s=0;for(const c of seed)s=(s*31+c.charCodeAt(0))>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296}};
const D14=[...Array(9)].map((_,i)=>d(11,14+i));/* Mon 14 .. Tue 22 */
const MON=D14[0],TUE=D14[1],WED=D14[2],THU=D14[3],FRI=D14[4],SAT=D14[5],SUN=D14[6],MON2=D14[7],TUE2=D14[8];

/* sess(person, label, agent, machine, repo, text, spans [[day,'HH:MM','HH:MM',k]], files {file:n}, with [[person,day,'HH:MM','HH:MM',drove]]) */
function sess(person,label,agent,machine,repo,text,spans,files={},withs=[]){const r=rnd(person+label);const beats=new Map();
 for(const[day,a,b,k]of spans){const t0=at(day,a),t1=Math.min(at(day,b),NOW);for(let t=t0-t0%STEP;t<t1;t+=STEP){const z=r();if(z<.16&&t>t0+STEP&&t<t1-STEP*2)continue;const n=Math.max(1,Math.round(k*(.25+r()*1.1)));beats.set(t,(beats.get(t)||0)+n)}}
 const bt=[...beats].sort((x,y)=>x[0]-y[0]),first=Math.min(...spans.map(s=>at(s[0],s[1]))),last=Math.min(NOW,Math.max(...spans.map(s=>at(s[0],s[2]))));
 /* the times each file changed: spread over the busier steps */
 const changes=[];const tot=bt.reduce((s,x)=>s+x[1],0);
 for(const[f,n]of Object.entries(files)){for(let i=0;i<n;i++){let u=r()*tot,j=0;while(j<bt.length-1&&u>bt[j][1]){u-=bt[j][1];j++}changes.push([bt[j][0]+Math.floor(r()*STEP),person,f])}}
 const prompts=Math.max(1,Math.round(bt.length/7)),tools=Math.round(tot*.55);
 return{id:(label+person).replace(/[^a-z]/g,'').slice(0,6).toUpperCase()+String(first%9973),person,machine,label,agent,repo,text,first,last,ended:last<NOW-40*60000,prompts,tools,beats:bt,
  edited:Object.entries(files).sort((a,b)=>b[1]-a[1]),changes,spans:spans.map(([day,a,b])=>[at(day,a),Math.min(NOW,at(day,b))]),
  with:withs.map(([p,day,a,b,dr])=>({person:p,from:at(day,a),to:Math.min(NOW,at(day,b)),drove:!!dr}))}}

/* ---------- payments-api, the week of 14 December, and this week so far ---------- */
const PAY=[
 sess('alice','retry-timeouts','claude-code','alice-laptop','acme/payments','Make 409 final, and add a test that fails without the change.',
  [[MON,'09:04','12:30',4],[MON,'13:40','17:50',5],[TUE,'09:10','12:20',5],[TUE,'13:30','18:05',6],[WED,'09:30','11:20',3],[THU,'09:00','12:10',4],[THU,'13:00','17:02',5]],
  {'src/config.rs':14,'src/webhook/client.rs':9,'tests/webhook.rs':7,'src/retry.rs':5},
  [['bob',TUE,'13:30','18:05',1],['carol',WED,'09:30','11:20',0],['bob',THU,'14:10','17:02',1]]),
 sess('dana','refund-emails','codex','dana-desktop','acme/payments','Send a receipt when a refund settles.',
  [[MON,'10:20','12:40',4],[MON,'14:00','18:30',4],[TUE,'09:40','16:10',5],[WED,'10:00','15:40',3]],
  {'src/refund.rs':11,'src/config.rs':4,'templates/receipt.txt':6,'src/mail.rs':5}),
 sess('bob','rate-limits','claude-code','bob-mbp','acme/payments','Limit each customer to ten calls a second.',
  [[MON,'09:30','12:50',5],[MON,'14:10','17:40',4],[TUE,'09:00','12:40',4]],
  {'src/limit.rs':12,'src/routes/charge.rs':5,'tests/limit.rs':6}),
 sess('eli','faster-ci','claude-code','eli-laptop','acme/payments','Cache cargo between jobs, so a pull request is checked in five minutes.',
  [[TUE,'11:00','13:00',3],[TUE,'14:00','17:30',3],[WED,'09:20','12:00',2],[WED,'15:00','18:10',3],[THU,'10:00','16:30',3],[FRI,'09:40','17:40',4]],
  {'.github/workflows/ci.yml':16,'Cargo.toml':5,'scripts/cache.sh':4}),
 sess('alice','error-pages','claude-code','alice-laptop','acme/payments','Say what went wrong, in plain words.',
  [[WED,'12:30','18:20',5],[FRI,'09:15','12:40',4],[FRI,'13:30','16:50',3]],
  {'src/text.rs':10,'templates/error.html':8,'src/routes/charge.rs':3}),
 sess('carol','webhook-docs','claude-code','carol-linux','acme/payments-docs','Write the webhook rules down in the docs.',
  [[THU,'09:40','12:30',3],[THU,'13:30','15:10',2]],
  {'docs/webhooks.md':9,'docs/retries.md':4}),
 sess('bob','ledger-export','claude-code','bob-mbp','acme/payments','Export the ledger as CSV for finance.',
  [[WED,'13:10','17:30',4],[THU,'09:10','13:40',5],[FRI,'10:00','15:20',4]],
  {'src/ledger.rs':13,'src/export/csv.rs':9,'Cargo.toml':2}),
 sess('alice','charge-states','claude-code','alice-studio','acme/payments','Draw every state a charge can be in.',
  [[SUN,'14:40','15:20',2]],
  {'docs/charge-states.md':3}),
 /* this week so far */
 sess('alice','retry-timeouts','claude-code','alice-laptop','acme/payments','Make 409 final, and add a test that fails without the change.',
  [[TUE2,'09:04','14:20',5]],{'src/config.rs':6,'src/webhook/client.rs':4,'tests/webhook.rs':3},
  [['carol',TUE2,'10:12','14:20',0],['bob',TUE2,'13:25','14:20',1]]),
 sess('dana','refund-emails','codex','dana-desktop','acme/payments','Send a receipt when a refund settles.',
  [[MON2,'10:00','16:30',4],[TUE2,'09:10','11:40',4]],{'src/refund.rs':5,'src/config.rs':2,'src/mail.rs':3}),
 sess('eli','faster-ci','claude-code','eli-laptop','acme/payments','Cache cargo between jobs, so a pull request is checked in five minutes.',
  [[MON2,'13:00','17:00',3],[TUE2,'11:50','14:20',3]],{'.github/workflows/ci.yml':5}),
 sess('bob','ledger-export','claude-code','bob-mbp','acme/payments','Export the ledger as CSV for finance.',
  [[MON2,'09:20','12:10',4],[TUE2,'09:30','12:40',3]],{'src/ledger.rs':4,'src/export/csv.rs':3}),
];
/* two people changed the same file within the project's 120 minutes */
const OVER=[
 {file:'src/config.rs',repo:'acme/payments',at:at(TUE,'14:31'),a:{person:'dana',label:'refund-emails',at:at(TUE,'14:02')},b:{person:'alice',label:'retry-timeouts',at:at(TUE,'14:31')}},
 {file:'Cargo.toml',repo:'acme/payments',at:at(THU,'15:20'),a:{person:'bob',label:'ledger-export',at:at(THU,'13:35')},b:{person:'eli',label:'faster-ci',at:at(THU,'15:20')}},
 {file:'src/config.rs',repo:'acme/payments',at:at(TUE2,'11:05'),a:{person:'dana',label:'refund-emails',at:at(TUE2,'10:40')},b:{person:'alice',label:'retry-timeouts',at:at(TUE2,'11:05')}},
];
/* what one session asked another, and the answer */
const MSG=[
 {at:at(MON,'15:10'),from:{person:'dana',label:'refund-emails'},to:{person:'alice',label:'retry-timeouts'},body:'Does a 409 stay final after a retry? The receipt goes out on the first success.',held:true,answer:{at:at(MON,'15:36'),person:'alice',body:'Yes. 409 is final from today; retries stop there.'}},
 {at:at(WED,'16:20'),from:{person:'eli',label:'faster-ci'},to:{person:'bob',label:'ledger-export'},body:'Which crates does the export add? I want them in the cache key.',answer:{at:at(THU,'09:14'),person:'bob',body:'Only csv 1.3, in Cargo.toml.'}},
 {at:at(THU,'11:00'),from:{person:'carol',label:'webhook-docs'},to:{person:'alice',label:'retry-timeouts'},body:'Is 2 then 4 seconds the final schedule? I am writing it down.',answer:null},
 {at:at(TUE2,'10:05'),from:{person:'dana',label:'refund-emails'},to:{person:'alice',label:'retry-timeouts'},body:'I changed the timeout in config.rs too. Keep mine or yours?',held:true,answer:null},
];
const ASKED=[
 {at:at(MON,'12:40'),person:'bob',where:'rate-limits',tool:'Bash',summary:'rm -rf target/',answer:'refused',by:'alice',note:'Use cargo clean.'},
 {at:at(TUE,'13:52'),person:'alice',where:'retry-timeouts',tool:'Bash',summary:'cargo test --all',answer:'allowed',by:'dana'},
 {at:at(WED,'14:05'),person:'alice',where:'error-pages',tool:'Edit',summary:'edit src/text.rs',answer:'allowed',by:'bob'},
 {at:at(FRI,'17:20'),person:'eli',where:'faster-ci',tool:'Bash',summary:'git push origin ci-cache',answer:'allowed',by:'alice'},
 {at:at(SUN,'15:02'),person:'alice',where:'charge-states',tool:'Bash',summary:'npm publish',answer:'timeout',by:null},
 {at:at(TUE2,'11:21'),person:'dana',where:'refund-emails',tool:'Bash',summary:'git push origin refunds',answer:'allowed',by:'alice'},
];

/* ---------- other projects, for "all projects" and one person ---------- */
const STORE=[
 sess('bob','checkout-copy','claude-code','bob-mbp','acme/storefront','Make the checkout page say the total before the button.',[[MON,'18:00','19:10',3],[FRI,'15:40','18:30',4]],{'web/checkout.tsx':8,'web/copy.ts':5}),
 sess('carol','cart-totals','claude-code','carol-linux','acme/storefront','Round cart totals the way the ledger does.',[[MON,'09:20','16:40',4],[TUE,'09:30','17:10',4],[WED,'13:00','17:20',3],[FRI,'10:00','16:00',4]],{'web/cart.ts':12,'web/money.ts':6}),
 sess('eli','cart-totals','claude-code','eli-laptop','acme/storefront','Round cart totals the way the ledger does.',[[MON,'10:00','11:40',2]],{'web/money.ts':3}),
];
const INFRA=[
 sess('dana','runner-images','codex','dana-desktop','acme/infra','Build the CI runner image once a day, not per job.',[[THU,'09:00','17:30',4],[FRI,'09:30','16:00',4]],{'images/runner.Dockerfile':9,'images/build.sh':5}),
 sess('eli','runner-images','claude-code','eli-laptop','acme/infra','Build the CI runner image once a day, not per job.',[[MON,'14:00','17:20',2]],{'images/runner.Dockerfile':2}),
];
const OVER2=[{file:'web/money.ts',repo:'acme/storefront',at:at(MON,'11:20'),a:{person:'eli',label:'cart-totals',at:at(MON,'10:50')},b:{person:'carol',label:'cart-totals',at:at(MON,'11:20')}}];

/* ---------- a team of twenty: a busy week in payments-api ---------- */
const N20=['alice','bob','carol','dana','eli','farah','gus','hana','ivo','jun','kit','lea','milo','nadia','omar','pia','quinn','rui','sana','tomas'];
const WORK20=['retry-timeouts','refund-emails','rate-limits','faster-ci','error-pages','ledger-export','webhook-docs','charge-states','idempotency-keys','fraud-score','payout-batches','sca-flow','currency-rounding','audit-log','api-v3-docs','dead-letters','tax-lines','slow-queries','pdf-invoices','retry-budget','card-updater','dispute-evidence','partner-sandbox','feature-flags'];
function team20(){const r=rnd('twenty'),out=[];const days=[MON,TUE,WED,THU,FRI];
 WORK20.forEach((w,i)=>{const big=i<9,host=N20[i%14],n=big?2+Math.floor(r()*3):1,ds=days.filter(()=>r()<(big?.75:.3));if(!ds.length)ds.push(days[i%5]);
  const spans=ds.flatMap(day=>{const s=8.5+r()*2.5,e=s+(big?4+r()*4:1+r()*2.5);const f=x=>`${String(Math.floor(x)).padStart(2,'0')}:${String(Math.floor((x%1)*60)).padStart(2,'0')}`;return[[day,f(s),f(Math.min(19.5,e)),big?3+Math.floor(r()*3):2]]});
  const files={};files[`src/${w.split('-')[0]}.rs`]=3+Math.floor(r()*(big?12:5));if(big)files['src/config.rs']=1+Math.floor(r()*4);files[`tests/${w.split('-')[0]}.rs`]=1+Math.floor(r()*5);
  const withs=[];for(let k=1;k<n;k++){const p=N20[(i*3+k*5)%20];if(p===host)continue;const sp=spans[Math.floor(r()*spans.length)];withs.push([p,sp[0],sp[1],sp[2],r()<.4?1:0])}
  out.push(sess(host,w,r()<.2?'codex':'claude-code',host+'-laptop','acme/payments','',spans,files,withs))});
 return out}

function twentyOver(){const ss=team20(),out=[];for(let i=0;i<ss.length;i++)for(let j=i+1;j<ss.length;j++){const a=ss[i],b=ss[j];if(a.person===b.person)continue;for(const[ta,,fa]of a.changes)if(fa==='src/config.rs'){const hit=b.changes.find(([tb,,fb])=>fb===fa&&Math.abs(tb-ta)<100*60000&&tb>ta);if(hit&&out.length<5&&!out.some(o=>o.a.label===a.label||o.b.label===b.label)){out.push({file:fa,repo:'acme/payments',at:hit[0],a:{person:a.person,label:a.label,at:ta},b:{person:b.person,label:b.label,at:hit[0]}});break}}}return out}
function twentyMsg(){const ss=team20(),f=l=>ss.find(s=>s.label===l);const out=[];const pairs=[['fraud-score','payout-batches','Do payouts wait for the fraud score, or go out and get pulled back?',1],['sca-flow','retry-timeouts','Is a 409 after the challenge final too?',0],['audit-log','ledger-export','Which ledger fields are safe to log?',1]];
 for(const[a,b,body,ans]of pairs){const A=f(a),B=f(b);if(!A||!B)continue;const t=A.beats[Math.floor(A.beats.length/2)][0];out.push({at:t,from:{person:A.person,label:a},to:{person:B.person,label:b},body,answer:ans?{at:t+40*60000,person:B.person,body:'Answered.'}:null})}return out}
HUD.sample={twentyOver,twentyMsg,NOW,DAY,STEP,MON,TUE,WED,THU,FRI,SAT,SUN,MON2,TUE2,at,d,
 projects:{'payments-api':{repos:['acme/payments','acme/payments-docs'],sessions:PAY,overlaps:OVER,messages:MSG,asked:ASKED},
  storefront:{repos:['acme/storefront'],sessions:STORE,overlaps:OVER2,messages:[],asked:[]},
  'infra-tools':{repos:['acme/infra'],sessions:INFRA,overlaps:[],messages:[],asked:[]}},
 team5:['alice','bob','carol','dana','eli'],team20:N20,twenty:team20,
 keep_days:14,kept_from:NOW-14*DAY,overlap_minutes:120};
}
