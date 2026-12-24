'use strict';
/* PROTOTYPE ONLY: sample days. Every name, time, text and count is made up. The shapes are those the page reads:
   GET /api/view (sessions, turns, guests, drivers, waits, messages, overlaps), GET /api/projects and GET /api/sum
   for what earlier days came to (see DESIGN.md, "Data"). */
{
const day=(y,m,d)=>new Date(y,m,d).getTime();
const TODAY=day(2026,11,22),MIN=60000,HOUR=3600000;
const T=(s,base=TODAY)=>{const[h,m]=s.split(':').map(Number);return base+h*HOUR+m*MIN};
const NOW=T('14:20');
/* A session's turns: a person or another agent asks, the agent works for some minutes, then waits. Each turn is
   [start, minutes, how busy 0..1]. Seeded, so every picture shows the same day. */
function turns(a,b,seed=1,o={}){let s=seed*9301+49297;const r=()=>{s=(s*9301+49297)%233280;return s/233280};
 const out=[];let t=a+MIN*(1+r()*3);const gap=o.gap||14,len=o.len||8;
 while(t<b-2*MIN){const L=Math.max(2,len*(.45+r()*1.1));const e=Math.min(b,t+L*MIN);out.push([t,(e-t)/MIN,.45+r()*.55]);t=e+MIN*(2+r()*gap*1.4)}
 return out}

/* ---------- the busy day: payments-api, 5 people, 3 repositories, 16 sessions ---------- */
function busy(){const S=[];const s=o=>{const e=o.end??(o.waitFrom||NOW);S.push({turns:turns(o.start,e,S.length+3,o),files:[],agent:'claude-code',...o});return S.at(-1)};
 /* ended today */
 s({id:'r-ledger',label:'ledger-export',intent:'Export the ledger as CSV for finance.',person:'bob',agent:'codex',repo:'acme/ledger',start:T('07:52'),end:T('09:50'),files:[[T('08:40'),'src/ledger.rs'],[T('09:30'),'src/csv.rs']]});
 s({id:'r-schema',label:'schema-check',intent:'Check the refunds table against the schema.',person:'dana',agent:'codex',repo:'acme/payments',start:T('08:02'),end:T('08:58'),files:[[T('08:40'),'src/db.rs']]});
 s({id:'r-rate',label:'rate-limits',intent:'Limit each customer to ten calls a second.',person:'alice',repo:'acme/payments',start:T('08:10'),end:T('09:35'),files:[[T('09:05'),'src/db.rs'],[T('09:20'),'src/limits.rs']]});
 s({id:'r-lint',label:'lint-rules',intent:'Turn on the lints the team agreed.',person:'eli',repo:'acme/payments',start:T('08:20'),end:T('09:02'),files:[[T('08:50'),'clippy.toml']]});
 s({id:'r-hooks',label:'webhook-docs',intent:'Write the webhook rules down in the docs.',person:'carol',repo:'acme/payments-docs',start:T('08:31'),end:T('10:05'),files:[[T('09:40'),'docs/webhooks.md']]});
 s({id:'r-bench',label:'bench-baseline',intent:'Keep a baseline for the benchmarks.',person:'eli',repo:'acme/payments',start:T('09:12'),end:T('10:40'),files:[[T('10:20'),'benches/charge.rs']]});
 s({id:'r-cols',label:'csv-columns',intent:'Name the CSV columns the way finance does.',person:'bob',agent:'codex',repo:'acme/ledger',start:T('10:02'),end:T('11:15'),files:[[T('10:50'),'src/csv.rs']]});
 s({id:'r-sdk',label:'sdk-examples',intent:'One example for each webhook.',person:'carol',agent:'codex',repo:'acme/payments-docs',start:T('11:20'),end:T('12:10'),files:[[T('11:50'),'docs/examples.md']]});
 s({id:'r-charge',label:'charge-fix',intent:'Keep a failed charge from charging twice.',person:'alice',repo:'acme/payments',start:T('12:05'),end:T('12:31'),files:[[T('12:20'),'src/charge.rs']]});
 s({id:'r-pass',label:'docs-pass',intent:'Read the docs once as a new customer.',person:'carol',repo:'acme/payments-docs',start:T('13:00'),end:T('13:41'),files:[[T('13:30'),'docs/setup.md']]});
 s({id:'r-flaky',label:'flaky-test',intent:'Find why the refund test fails one time in ten.',person:'eli',agent:'codex',repo:'acme/payments',start:T('13:28'),end:T('13:56'),files:[[T('13:50'),'tests/refund.rs']]});
 /* running */
 s({id:'r-deploy',label:'deploy-fix',intent:'Make the deploy script stop at the first error.',person:'bob',repo:'acme/payments',start:T('12:40'),end:null,waitFrom:T('14:16'),gap:8,files:[[T('13:10'),'deploy/run.sh'],[T('13:31'),'.github/workflows/ci.yml']]});
 s({id:'r-errors',label:'error-pages',intent:'Say what went wrong, in plain words.',person:'alice',repo:'acme/payments',start:T('10:30'),end:null,waitFrom:T('14:12'),files:[[T('11:40'),'src/errors.rs'],[T('13:20'),'templates/402.html']]});
 s({id:'r-retry',label:'retry-timeouts',intent:'Make 409 final, and add a test that fails without the change.',person:'alice',repo:'acme/payments',start:T('09:04'),end:null,live:true,gap:10,len:10,
  drivers:[[T('09:04'),'alice'],[T('13:25'),'bob']],guests:[['bob',T('09:40')],['carol',T('10:12')]],
  files:[[T('09:50'),'src/webhook/client.rs'],[T('11:05'),'src/config.rs'],[T('13:40'),'tests/webhook.rs']]});
 s({id:'r-ci',label:'faster-ci',intent:'Cache cargo between jobs, so a pull request is checked in five minutes.',person:'eli',repo:'acme/payments',start:T('11:50'),end:null,files:[[T('12:30'),'Cargo.toml'],[T('13:48'),'.github/workflows/ci.yml']]});
 s({id:'r-refund',label:'refund-emails',intent:'Send a receipt when a refund settles.',person:'dana',agent:'codex',repo:'acme/payments',start:T('09:20'),end:null,away:T('11:40'),gap:9,files:[[T('10:42'),'src/config.rs'],[T('11:20'),'src/refund.rs']]});
 /* the away session's turns stop where Huddle last saw it */
 const rf=S.find(x=>x.id==='r-refund');rf.turns=rf.turns.filter(t=>t[0]<T('11:36'));
 const waits=[
  {id:'w-approval',kind:'approval',session:'r-deploy',at:T('14:16'),by:'bob',agent:'claude-code',command:'git push origin deploy-fix',deadline:T('14:25')},
  {id:'w-question',kind:'question',session:'r-errors',at:T('14:12'),agent:'claude-code',text:'Show the 402 code on the page as well, or only the words?'},
  {id:'w-held',kind:'held',session:'r-retry',from:'r-refund',at:T('10:25'),by:'dana',agent:'codex',text:'config.rs now reads RETRY_MAX from the environment. Keep your default at 3, so that refunds do not wait longer.'}];
 const messages=[
  {from:'r-lint',to:'r-rate',at:T('08:45'),done:T('08:47'),text:'Is the limit per key or per customer?'},
  {from:'r-retry',to:'r-ci',at:T('12:20'),done:T('12:21'),text:'The new test needs the webhook mock; keep it in the cache.'},
  {from:'r-hooks',to:'r-retry',at:T('09:52'),done:T('09:53'),text:'Is 2 then 4 seconds the final schedule? I am writing it down.'}];
 const overlaps=[
  {file:'.github/workflows/ci.yml',a:'r-deploy',b:'r-ci',ta:T('13:31'),tb:T('13:48')},
  {file:'src/config.rs',a:'r-refund',b:'r-retry',ta:T('10:42'),tb:T('11:05')},
  {file:'src/db.rs',a:'r-schema',b:'r-rate',ta:T('08:40'),tb:T('09:05')},
  {file:'src/csv.rs',a:'r-ledger',b:'r-cols',ta:T('09:30'),tb:T('10:50')}];
 return{sessions:S,waits,messages,overlaps}}

/* ---------- the other projects and days ---------- */
function storefront(){const S=[];const s=o=>{S.push({turns:turns(o.start,o.end??NOW,S.length+5,o),files:[],agent:'claude-code',...o});return S.at(-1)};
 s({id:'s-cart',label:'cart-totals',intent:'Add the totals up in the customer\u2019s currency.',person:'bob',repo:'acme/web',start:T('08:40'),end:T('11:30'),files:[[T('09:15'),'src/cart.ts']]});
 s({id:'s-nav',label:'header-nav',intent:'The header nav on small screens.',person:'alice',repo:'acme/web',start:T('09:15'),end:T('11:10'),files:[[T('10:30'),'src/nav.tsx']]});
 s({id:'s-check',label:'checkout-flow',intent:'One page checkout.',person:'carol',agent:'codex',repo:'acme/web',start:T('09:20'),end:T('12:00'),files:[[T('09:50'),'src/cart.ts'],[T('11:00'),'src/checkout.tsx']]});
 s({id:'s-a11y',label:'a11y-pass',intent:'Labels and focus on every button.',person:'carol',repo:'acme/web',start:T('12:30'),end:null,files:[[T('13:10'),'src/button.tsx']]});
 s({id:'s-img',label:'img-lazy',intent:'Load product images as they scroll in.',person:'eli',repo:'acme/web',start:T('13:05'),end:null,files:[[T('13:40'),'src/image.tsx']]});
 return{sessions:S,waits:[{id:'w-s-q',kind:'question',session:'s-nav2',at:T('13:58'),agent:'claude-code',text:'Keep the old menu behind a flag for a week?'}].filter(()=>false),
  messages:[{from:'s-cart',to:'s-nav',at:T('10:05'),done:T('10:06'),text:'I changed how cart.ts adds up the totals. Rebase before you touch it.'},{from:'s-img',to:'s-a11y',at:T('13:50'),done:T('13:51'),text:'image.tsx sets alt text itself now.'}],
  overlaps:[{file:'src/cart.ts',a:'s-cart',b:'s-check',ta:T('09:15'),tb:T('09:50')}]}}
function quiet(){return{sessions:[
  {id:'q-pass',label:'docs-pass',intent:'Read the docs once as a new customer.',person:'carol',agent:'claude-code',repo:'acme/payments-docs',start:T('09:40'),end:T('10:55'),turns:turns(T('09:40'),T('10:55'),2),files:[[T('10:20'),'docs/setup.md']]},
  {id:'q-fix',label:'typo-fix',intent:'Fix the typos carol found.',person:'alice',agent:'claude-code',repo:'acme/payments',start:T('11:30'),end:T('11:52'),turns:turns(T('11:30'),T('11:52'),3,{gap:4,len:5}),files:[[T('11:45'),'docs/setup.md']]}],
 waits:[],messages:[{from:'q-pass',to:'q-fix',at:T('10:50'),done:T('11:31'),text:'Four typos in setup.md, listed at the end of the file.'}],overlaps:[]}}
function one(){return{sessions:[{id:'o-rel',label:'release-script',intent:'A script that tags a release.',person:'alice',agent:'claude-code',repo:'acme/payments',start:T('14:04'),end:null,turns:[[T('14:05'),6,.8],[T('14:13'),4,.6]],files:[[T('14:10'),'scripts/release.sh']]}],waits:[],messages:[],overlaps:[]}}
function none(){return{sessions:[],waits:[],messages:[],overlaps:[]}}
/* a crowded day: 34 sessions, 9 running */
function crowd(){const b=busy(),S=[...b.sessions];
 const names=['tax-rounding','idempotency','refund-ui','ledger-tests','fx-rates','dunning','card-expiry','payout-batch','audit-log','pdf-receipts','retry-jitter','queue-drain','metrics','sentry-tags','statement-dates','vat-ids','search-index','admin-roles'];
 const who=['bob','carol','dana','eli','alice'];
 names.forEach((n,i)=>{const st=T('07:30')+((i*37)%330)*MIN,len=(20+((i*53)%110))*MIN,run=i%5===4;const e=run?null:Math.min(st+len,NOW-8*MIN);
  S.push({id:'c'+i,label:n,intent:'',person:who[i%5],agent:i%3?'claude-code':'codex',repo:'acme/payments',start:st,end:e,turns:turns(st,e??NOW,i+20),files:[]})});
 return{...b,sessions:S}}
function long(){const b=busy();return{...b,sessions:b.sessions.map(s=>s.id==='r-ci'?{...s,label:'faster-ci-with-a-cache-for-every-target-and-the-docs-build',
 intent:'Cache cargo between jobs for every target we build, the docs build and the wasm build too, so that a pull request is checked in five minutes instead of twenty-five.'}:s)}}

const PEOPLE={alice:0,bob:1,carol:2,dana:3,eli:4};
const PROJECTS=[
 {name:'payments-api',repos:['acme/payments','acme/payments-docs','acme/ledger'],people:['alice','bob','carol','dana','eli'],folders:[['~/code/payments',12],['~/code/payments-docs',3],['~/code/ledger',4]]},
 {name:'storefront',repos:['acme/web'],people:['alice','bob','carol','eli'],folders:[['~/code/web',9]],waiting:1},
 {name:'infra-tools',repos:['acme/infra'],people:['alice','dana'],folders:[['~/code/infra',2]]}];

/* What the days before today came to (the cover's /api/sum, design/cover): last week's pieces of work, each with
   the people who worked in it and their sittings, by day (0 = Monday 14, 7 = Monday 21, yesterday). */
const BEFORE={
 week:{label:'Last week',top:'retry-timeouts',hours:'33 hours 50',by:['you','bob','carol'],stitch:'You and dana changed config.rs 29 minutes apart on Tuesday.'},
 yesterday:{label:'Yesterday',people:['dana','eli','bob'],hours:'13 hours 20',top:'refund-emails'},
 lanes:[
  ['retry-timeouts',[['alice',0,9.2,12.5],['alice',0,13.4,16],['alice',1,9,11.5],['bob',1,10.4,15.5],['alice',3,9.2,12],['bob',3,13,15.6],['alice',3,13,16.4],['carol',2,14,17.5]]],
  ['ledger-export',[['bob',2,10,12.4],['bob',3,9.5,11.8],['bob',4,10,14]]],
  ['faster-ci',[['eli',1,9,12],['eli',2,9.4,11.5],['eli',3,10,15],['eli',4,9,13.5],['eli',7,10,15.2]]],
  ['refund-emails',[['dana',0,9.4,13],['dana',1,9,12.6],['dana',2,13,15.5],['dana',7,9,16.4]]],
  ['error-pages',[['alice',2,9.5,13],['alice',4,11,14.5]]],
  ['charge-states',[['alice',6,14.6,15.3]]],
  ['deploy-fix',[['bob',7,13,17.5]]]]};

HUD.sample={TODAY,NOW,MIN,HOUR,T,turns,busy,storefront,quiet,one,none,crowd,long,PEOPLE,PROJECTS,BEFORE};
}
