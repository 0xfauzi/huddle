'use strict';
/* PROTOTYPE ONLY: sample days. Every name, time, text and count is made up; the shapes are those GET /api/view,
   GET /api/team/days and GET /api/projects give (see DESIGN.md, "What is drawn from which data"). */
{
const day=(y,m,d)=>new Date(y,m,d).getTime();
const TODAY=day(2026,11,22),MIN=60000,HOUR=3600000;
const T=(s,base=TODAY)=>{const[h,m]=s.split(':').map(Number);return base+h*HOUR+m*MIN};
const NOW=T('14:20');
/* beats: moments of activity (the activity log's buckets), spread over a span with a rhythm of its own */
function beats(a,b,every=9,seed=1){const out=[];let t=a+4*MIN,i=seed;while(t<b-2*MIN){out.push([t,1+((i*7)%5)]);i++;t+=((every+((i*13)%11)-5)|0)*MIN}return out}

/* ---------- the busy day: payments-api, 5 people, 3 repositories, 16 sessions ---------- */
function busy(){const S=[];const s=(o)=>{S.push({beats:beats(o.start,o.end??NOW,o.every||9,S.length+3),files:[],...o});return S.at(-1)};
 /* ended */
 s({id:'r-ledger',label:'ledger-export',intent:'Export the ledger as CSV for finance.',person:'bob',agent:'codex',repo:'acme/ledger',start:T('07:55'),end:T('09:50'),files:[[T('08:40'),'src/ledger.rs'],[T('09:30'),'src/csv.rs']]});
 s({id:'r-schema',label:'schema-check',intent:'Check the refunds table against the schema.',person:'dana',agent:'codex',repo:'acme/payments',start:T('08:00'),end:T('08:55'),files:[[T('08:40'),'src/db.rs']]});
 s({id:'r-rate',label:'rate-limits',intent:'Limit each customer to ten calls a second.',person:'alice',agent:'claude-code',repo:'acme/payments',start:T('08:10'),end:T('09:35'),files:[[T('09:05'),'src/db.rs'],[T('09:20'),'src/limits.rs']],mine:true});
 s({id:'r-lint',label:'lint-rules',intent:'Turn on the lints the team agreed.',person:'eli',agent:'claude-code',repo:'acme/payments',start:T('08:20'),end:T('09:00'),files:[[T('08:50'),'clippy.toml']]});
 s({id:'r-hooks',label:'webhook-docs',intent:'Write the webhook rules down in the docs.',person:'carol',agent:'claude-code',repo:'acme/payments-docs',start:T('08:30'),end:T('10:05'),files:[[T('09:40'),'docs/webhooks.md']]});
 s({id:'r-bench',label:'bench-baseline',intent:'Keep a baseline for the benchmarks.',person:'eli',agent:'claude-code',repo:'acme/payments',start:T('09:10'),end:T('10:40'),files:[[T('10:20'),'benches/charge.rs']]});
 s({id:'r-cols',label:'csv-columns',intent:'Name the CSV columns the way finance does.',person:'bob',agent:'codex',repo:'acme/ledger',start:T('10:00'),end:T('11:15'),files:[[T('10:50'),'src/csv.rs']]});
 s({id:'r-sdk',label:'sdk-examples',intent:'One example for each webhook.',person:'carol',agent:'codex',repo:'acme/payments-docs',start:T('11:20'),end:T('12:10'),files:[[T('11:50'),'docs/examples.md']]});
 s({id:'r-charge',label:'charge-fix',intent:'Keep a failed charge from charging twice.',person:'alice',agent:'claude-code',repo:'acme/payments',start:T('12:05'),end:T('12:30'),files:[[T('12:20'),'src/charge.rs']],mine:true});
 s({id:'r-pass',label:'docs-pass',intent:'Read the docs once as a new customer.',person:'carol',agent:'claude-code',repo:'acme/payments-docs',start:T('13:00'),end:T('13:40'),files:[[T('13:30'),'docs/setup.md']]});
 s({id:'r-flaky',label:'flaky-test',intent:'Find why the refund test fails one time in ten.',person:'eli',agent:'codex',repo:'acme/payments',start:T('13:30'),end:T('13:55'),files:[[T('13:50'),'tests/refund.rs']]});
 /* running */
 s({id:'r-retry',label:'retry-timeouts',intent:'Make 409 final, and add a test that fails without the change.',person:'alice',agent:'claude-code',repo:'acme/payments',start:T('09:04'),end:null,live:true,mine:true,
  drivers:[[T('09:04'),'alice'],[T('13:25'),'bob']],guests:{bob:T('09:40'),carol:T('10:12')},roles:{bob:'drives since 13:25',carol:'watches since 10:12'},
  files:[[T('09:50'),'src/webhook/client.rs'],[T('11:05'),'src/config.rs'],[T('13:40'),'tests/webhook.rs']]});
 s({id:'r-refund',label:'refund-emails',intent:'Send a receipt when a refund settles.',person:'dana',agent:'codex',repo:'acme/payments',start:T('09:20'),end:null,away:T('11:40'),every:6,files:[[T('10:42'),'src/config.rs'],[T('11:20'),'src/refund.rs']]});
 s({id:'r-errors',label:'error-pages',intent:'Say what went wrong, in plain words.',person:'alice',agent:'claude-code',repo:'acme/payments',start:T('10:30'),end:null,mine:true,files:[[T('11:40'),'src/errors.rs'],[T('13:20'),'templates/402.html']]});
 s({id:'r-ci',label:'faster-ci',intent:'Cache cargo between jobs, so a pull request is checked in five minutes.',person:'eli',agent:'claude-code',repo:'acme/payments',start:T('11:50'),end:null,files:[[T('12:30'),'Cargo.toml'],[T('13:48'),'.github/workflows/ci.yml']]});
 s({id:'r-deploy',label:'deploy-fix',intent:'Make the deploy script stop at the first error.',person:'bob',agent:'claude-code',repo:'acme/payments',start:T('12:40'),end:null,every:7,files:[[T('13:10'),'deploy/run.sh'],[T('13:31'),'.github/workflows/ci.yml']]});
 const waits=[
  {id:'w-approval',kind:'approval',session:'r-deploy',at:T('14:16'),from:'bob',by:'bob',agent:'claude-code',command:'git push origin deploy-fix',deadline:T('14:25')},
  {id:'w-question',kind:'question',session:'r-errors',at:T('14:12'),agent:'claude-code',text:'Show the 402 code on the page as well, or only the words?'},
  {id:'w-held',kind:'held',session:'r-retry',from:'r-refund',at:T('10:25'),by:'dana',agent:'codex',text:'config.rs now reads RETRY_MAX from the environment. Keep your default at 3, so refunds do not wait longer.'}];
 const messages=[
  {from:'r-lint',to:'r-rate',at:T('08:45'),done:T('08:47'),text:'Is the limit per key or per customer?',state:'given'},
  {from:'r-retry',to:'r-ci',at:T('12:20'),done:T('12:21'),text:'The new test needs the webhook mock; keep it in the cache.',state:'given'},
  {from:'r-refund',to:'r-retry',at:T('10:25'),text:waits[2].text,state:'held'}];
 const overlaps=[
  {file:'.github/workflows/ci.yml',a:'r-deploy',b:'r-ci',at:T('13:48'),ta:T('13:31'),tb:T('13:48')},
  {file:'src/config.rs',a:'r-refund',b:'r-retry',at:T('11:05'),ta:T('10:42'),tb:T('11:05')},
  {file:'src/db.rs',a:'r-schema',b:'r-rate',at:T('09:05'),ta:T('08:40'),tb:T('09:05')}];
 return{sessions:S,waits,messages,overlaps}}

/* ---------- the other projects ---------- */
function storefront(){const S=[];const s=o=>{S.push({beats:beats(o.start,o.end??NOW,o.every||10,S.length+5),files:[],...o});return S.at(-1)};
 s({id:'s-nav',label:'header-nav',intent:'The header nav on small screens.',person:'alice',agent:'claude-code',repo:'acme/web',start:T('09:15'),end:T('11:10'),mine:true,files:[[T('10:30'),'src/nav.tsx']]});
 s({id:'s-cart',label:'cart-totals',intent:'Add the totals up in the customer\u2019s currency.',person:'bob',agent:'claude-code',repo:'acme/web',start:T('08:40'),end:T('11:30'),files:[[T('09:15'),'src/cart.ts']]});
 s({id:'s-check',label:'checkout-flow',intent:'One page checkout.',person:'carol',agent:'codex',repo:'acme/web',start:T('09:15'),end:T('12:00'),files:[[T('09:50'),'src/cart.ts'],[T('11:00'),'src/checkout.tsx']]});
 s({id:'s-img',label:'img-lazy',intent:'Load product images as they scroll in.',person:'eli',agent:'claude-code',repo:'acme/web',start:T('13:05'),end:null,files:[[T('13:40'),'src/image.tsx']]});
 s({id:'s-a11y',label:'a11y-pass',intent:'Labels and focus on every button.',person:'carol',agent:'claude-code',repo:'acme/web',start:T('12:30'),end:null,files:[[T('13:10'),'src/button.tsx']]});
 const waits=[{id:'w-s-held',kind:'held',session:'s-a11y',to:'s-a11y',from:'s-img',at:T('13:50'),by:'eli',agent:'claude-code',text:'I changed how image.tsx sets alt text. Rebase before you touch it.',theirs:true}];
 return{sessions:S,waits:[],messages:[{from:'s-cart',to:'s-nav',at:T('10:05'),done:T('10:06'),text:'I changed how cart.ts adds up the totals. Rebase before you touch it.',state:'given'}],overlaps:[{file:'src/cart.ts',a:'s-cart',b:'s-check',at:T('09:50'),ta:T('09:15'),tb:T('09:50')}]}}
function quiet(){return{sessions:[
  {id:'q-pass',label:'docs-pass',intent:'Read the docs once as a new customer.',person:'carol',agent:'claude-code',repo:'acme/payments-docs',start:T('09:40'),end:T('10:55'),beats:beats(T('09:40'),T('10:55'),11,2),files:[[T('10:20'),'docs/setup.md']]},
  {id:'q-fix',label:'typo-fix',intent:'Fix the typos carol found.',person:'alice',agent:'claude-code',repo:'acme/payments',start:T('11:30'),end:T('11:52'),mine:true,beats:beats(T('11:30'),T('11:52'),6,3),files:[[T('11:45'),'docs/setup.md']]}],
 waits:[],messages:[{from:'q-pass',to:'q-fix',at:T('10:50'),done:T('10:51'),text:'Four typos in setup.md, listed at the end of the file.',state:'given'}],overlaps:[]}}
function one(){return{sessions:[{id:'o-rel',label:'release-script',intent:'A script that tags a release.',person:'alice',agent:'claude-code',repo:'acme/payments',start:T('14:14'),end:null,mine:true,beats:[[T('14:15'),2],[T('14:18'),3]],files:[[T('14:18'),'scripts/release.sh']]}],waits:[],messages:[],overlaps:[]}}
function none(){return{sessions:[],waits:[],messages:[],overlaps:[]}}
/* a crowded day: 34 sessions, 7 still running */
function crowd(){const b=busy(),S=[...b.sessions];const names=['tax-rounding','idempotency','refund-ui','ledger-tests','fx-rates','dunning','card-expiry','payout-batch','audit-log','pdf-receipts','retry-jitter','queue-drain','metrics','sentry-tags','statement-dates','vat-ids','search-index','admin-roles'];
 const who=['bob','carol','dana','eli','alice'];names.forEach((n,i)=>{const st=T('07:30')+((i*37)%360)*MIN,len=(20+((i*53)%110))*MIN,run=i%6===5;const e=run?null:Math.min(st+len,NOW-8*MIN);
  S.push({id:'c'+i,label:n,intent:'',person:who[i%5],agent:i%3?'claude-code':'codex',repo:'acme/payments',start:st,end:e,beats:beats(st,e??NOW,10,i),files:[],mine:who[i%5]==='alice'})});
 return{...b,sessions:S}}
/* long words: a name and an intent much longer than usual */
function long(){const b=busy();const S=b.sessions.map(s=>s.id==='r-ci'?{...s,label:'faster-ci-with-a-cache-for-every-target-and-the-docs-build',intent:'Cache cargo between jobs for every target we build, including the docs build and the wasm build, so that a pull request is checked in five minutes instead of twenty-five.'}:s.id==='r-deploy'?{...s,label:'deploy-fix'}:s);return{...b,sessions:S}}

const PEOPLE={alice:{c:0},bob:{c:1},carol:{c:2},dana:{c:3},eli:{c:4}};
const PROJECTS=[
 {name:'payments-api',repos:['acme/payments','acme/payments-docs','acme/ledger'],people:['alice','bob','carol','dana','eli'],may:{bob:'can drive',carol:'can suggest',dana:'approves pushes',eli:''}},
 {name:'storefront',repos:['acme/web'],people:['alice','bob','carol','eli'],may:{}},
 {name:'infra-tools',repos:['acme/infra'],people:['alice','dana'],may:{}}];
/* what earlier days came to: the cover's sums (design/cover), read from GET /api/team/days */
const EARLIER={
 yesterday:{label:'Yesterday',date:'Monday 21 December',say:['Monday went mostly into retry-timeouts: 6 hours 40, by you and bob.',' carol and eli changed Cargo.toml 40 minutes apart.'],
  sessions:[['alice','09:10','12:40',1],['bob','09:40','16:20',1],['carol','10:00','11:30',0],['eli','10:20','13:10',0],['dana','13:00','15:40',0],['alice','13:30','17:20',0],['eli','14:00','15:00',0],['bob','16:40','17:50',0]]},
 week:{label:'Last week',date:'14 to 20 December',say:['Last week went mostly into retry-timeouts: 33 hours 50, by you, bob and carol.',' You and dana changed config.rs 29 minutes apart on Tuesday.'],
  days:[['Mon',[['alice',5],['bob',3],['dana',4],['eli',2]]],['Tue',[['alice',6],['bob',4],['carol',2],['dana',5],['eli',3]]],['Wed',[['alice',4],['bob',2],['dana',3],['eli',4]]],['Thu',[['alice',7],['bob',5],['carol',4],['eli',6]]],['Fri',[['alice',3],['bob',4],['eli',5]]],['Sat',[]],['Sun',[['eli',1]]]]}};

HUD.sample={TODAY,NOW,MIN,HOUR,T,busy,storefront,quiet,one,none,crowd,long,PEOPLE,PROJECTS,EARLIER};
}
