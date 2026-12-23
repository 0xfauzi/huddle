// The sample world of the two agreed prototypes, copied as they hold it, so that tests/web/stub.js can serve it to the
// real page in the real routes' shapes (scenarios proto and proto8) and the page can be stood beside the prototype
// (the theme's compare). design3/full (every screen, ?p9=STATE) and design10/site (the project day, a session, a turn,
// a file). Nothing here is the page's or the daemon's; the page ships none of it.
'use strict';
/* ---------------- design10/site: the project day and the session retry-timeouts ---------------- */
const PEOPLE=['alice','bob','carol'],FILES=['src/webhook/client.rs','src/webhook/retry.rs','tests/webhook.rs','docs/webhooks.md','src/main.rs','src/config.rs','src/db.rs','src/error.rs','src/routes/mod.rs','src/routes/charge.rs','src/routes/refund.rs','src/routes/health.rs','src/charge/mod.rs','src/charge/amount.rs','src/charge/state.rs','src/refund/mod.rs','src/webhook/mod.rs','src/webhook/sign.rs','src/webhook/queue.rs','src/log.rs','src/limits.rs','tests/charge.rs','tests/refund.rs','tests/config.rs','migrations/004_events.sql','migrations/005_tries.sql','docs/setup.md','docs/errors.md','Cargo.toml','.github/ci.yml'];

const PAST=[["a","09:04","Send an event to the customer's server when a charge succeeds.","Each successful charge now sends one event.",["12@20 pub fn succeed(&mut self) {~+    self.events.push(Event::Succeeded);~ }","0@1+pub struct Client {~+    url: Url,~+}"],"4 passed"],["a","09:09","Keep the address in the config, not in the code.","The address is read from the config file.",["5@8 pub struct Config {~+    pub webhook_url: Url,","0@12-    let url = \"http://localhost:9000\";~+    let url = &config.webhook_url;"],"4 passed"],["a","09:13","Which events do we store today?","None. They are sent and then forgotten.",["6@30 pub fn open(path: &Path) -> Db {"],""],["a","09:15","Store every event before we send it.","Events go into a new table first.",["24@1+create table events (~+  id text primary key,~+  body text not null~+);","6@44+pub fn save(&self, e: &Event) -> Result<()> {~+    self.insert(\"events\", e)~+}"],"5 passed"],["a","09:22","Add a test for that.","The test stores an event and reads it back.",["21@60+#[test]~+fn stores_the_event() {~+    assert_eq!(db().events().len(), 1);~+}"],"6 passed"],["b","09:31","Why is the amount a float?","It should not be. Floats lose cents.",["13@4 pub struct Amount(f64);"],""],["b","09:33","Make it whole cents everywhere.","Amounts are whole cents now, in five files.",["13@4-pub struct Amount(f64);~+pub struct Amount(i64);","9@22-    let amount: f64 = body.amount;~+    let amount = Amount::cents(body.amount);","10@18-    let amount: f64 = body.amount;~+    let amount = Amount::cents(body.amount);","21@14-    charge(10.00);~+    charge(1000);","22@12-    refund(5.00);~+    refund(500);"],"2 failed"],["b","09:41","Fix the two tests that broke.","Both tests compared floats. They compare cents now.",["22@20-    assert_eq!(left, 4.99);~+    assert_eq!(left, 499);","21@31-    assert_eq!(total, 9.99);~+    assert_eq!(total, 999);"],"7 passed"],["b","09:46","Refuse a negative amount.","A negative amount is an error with its own name.",["13@12+    if cents < 0 {~+        return Err(Error::NegativeAmount);~+    }","7@9+    NegativeAmount,"],"8 passed"],["b","09:50","And zero?","Zero is refused too.",["13@12-    if cents < 0 {~+    if cents <= 0 {"],"8 passed"],["a","10:02","Sign the events so the customer can check they are from us.","Each event carries a signature made with the customer's key.",["17@1+pub fn sign(key: &Key, body: &[u8]) -> String {~+    hex(hmac_sha256(key, body))~+}","0@24+        .header(\"Signature\", sign(&self.key, &body))","28@14+hmac = \"0.12\""],"9 passed"],["a","10:08","Put the time in the signature, so an old event cannot be sent again.","The time is part of what is signed.",["17@1-pub fn sign(key: &Key, body: &[u8]) -> String {~+pub fn sign(key: &Key, at: u64, body: &[u8]) -> String {"],"9 passed"],["a","10:13","Write a test with a signature we worked out by hand.","The test uses a fixed key, time and body.",["2@8+#[test]~+fn signature_matches_known_value() {~+    assert_eq!(sign(&KEY, 1700000000, b\"{}\"), KNOWN);~+}"],"10 passed"],["a","10:20","Explain the signature in the docs.","There is a new part on checking the signature.",["3@1+## Check the signature~+~+Every event has a Signature header."],""],["a","10:24","The key must never reach the log.","The key prints as three stars.",["19@16+impl Debug for Key {~+    fn fmt(&self, f: &mut Formatter) -> fmt::Result {~+        f.write_str(\"***\")~+    }~+}"],"10 passed"],["a","10:31","Is the key anywhere else in plain text?","Yes, in the setup guide. It is an example key.",["26@22 key = \"test_key\"","5@14 pub key: Key,"],""],["a","10:33","Say so in the guide.","The guide says the key is only an example.",["26@22+# An example. Make your own with the command below."],""],["b","10:45","The health route answers yes even when the database is down.","It now asks the database first.",["11@5-    Ok(\"yes\")~+    db.ping()?;~+    Ok(\"yes\")"],"10 passed"],["b","10:51","Return 503, not 500.","The route answers 503 when the database is down.",["11@6-    db.ping()?;~+    db.ping().map_err(|_| Error::Unavailable)?;","7@14+    Unavailable,"],"11 passed"],["c","10:58","Should the health check time out? Ours waits forever.","Yes. It gives up after one second.",["11@6+    let ping = timeout(Duration::from_secs(1), db.ping());"],"11 passed"],["b","11:04","List every error we return, in the docs.","There is a table with every error and its code.",["27@1+# Errors~+~+| Code | Meaning |","7@1 pub enum Error {"],""],["b","11:10","Check in CI that the table is complete.","CI fails when an error is missing from the table.",["29@18+      - run: cargo run --bin check-errors","27@9+| 503 | The database is down |"],"1 failed"],["b","11:14","What is missing?","NegativeAmount was missing. I added it.",["27@10+| 422 | The amount is zero or less |"],"12 passed"],["a","11:26","Send the events from a queue, not inside the request.","The request stores the event. A worker sends it.",["18@1+pub struct Queue {~+    db: Db,~+}~+~+pub async fn work(queue: Queue) {~+    while let Some(e) = queue.next().await {~+        client.deliver(&e).await;~+    }~+}","9@40-    client.post(&event).await?;~+    queue.add(event)?;","4@22+    tokio::spawn(work(queue));"],"12 passed"],["a","11:35","What happens to the queue when the server restarts?","It reads the events that were not sent from the database.",["18@12+    let waiting = db.unsent()?;","6@52+pub fn unsent(&self) -> Result<Vec<Event>> {~+    self.select(\"events where sent is null\")~+}"],"12 passed"],["a","11:41","Test it: stop in the middle, start again, nothing is lost.","The test stops the worker after one of three events.",["2@20+#[test]~+fn nothing_is_lost_on_restart() {~+    assert_eq!(sent_after_restart(3), 3);~+}"],"13 passed"],["a","11:47","Could an event be sent twice?","Yes, if we stop after sending and before saving.",["18@14 client.deliver(&e).await;"],""],["a","11:50","Give each event an id, so the customer can ignore the second one.","Each event has an id that never changes.",["0@25+        .header(\"Event-Id\", &event.id)","3@9+Each event has an id. Ignore an id you have seen."],"13 passed"],["c","11:56","Can two workers pick up the same event?","They could. Now a worker marks the event first.",["18@16+        if !db.claim(&e.id)? {~+            continue;~+        }","6@60+pub fn claim(&self, id: &str) -> Result<bool> {"],"14 passed"],["a","12:03","Move the state of a charge out of the big file.","The states are in their own file.",["14@1+pub enum State {~+    Waiting,~+    Paid,~+    Refunded,~+}","12@4-pub enum State {~-    Waiting,~-    Paid,~-    Refunded,~-}"],"14 passed"],["b","12:12","A refund can be larger than the charge.","It is refused now.",["15@18+    if amount > charge.amount {~+        return Err(Error::RefundTooLarge);~+    }","7@16+    RefundTooLarge,","27@11+| 422 | The refund is larger than the charge |"],"14 passed"],["b","12:18","And two refunds that together are larger?","I add up the earlier refunds first.",["15@18-    if amount > charge.amount {~+    if amount + charge.refunded()? > charge.amount {"],"14 passed"],["b","12:22","Test both.","Two tests, one for each case.",["22@34+#[test]~+fn refund_cannot_exceed_charge() {~+    assert!(refund(1001).is_err());~+}"],"16 passed"],["b","12:27","Send an event for a refund too.","A refund sends an event of its own.",["15@26+    queue.add(Event::Refunded)?;","16@8+    Refunded,"],"16 passed"],["b","12:31","Add it to the docs.","The docs list the new event.",["3@14+- `refunded`: money went back to the buyer."],""],["a","12:44","One customer can fill the queue for everyone.","Each customer gets a limit of 100 waiting events.",["20@1+pub const WAITING: usize = 100;~+~+pub fn allow(customer: &Id) -> bool {~+    waiting(customer) < WAITING~+}","18@10+    if !allow(&e.customer) {~+        return Err(Error::Full);~+    }"],"16 passed"],["a","12:49","Make the limit a setting.","The limit is in the config, and 100 is the default.",["5@18+    pub max_waiting: usize,","20@1-pub const WAITING: usize = 100;","23@6+#[test]~+fn limit_defaults_to_100() {~+    assert_eq!(Config::default().max_waiting, 100);~+}"],"17 passed"],["a","12:55","What does the customer see at the limit?","The charge works. The event is dropped, and we log it.",["18@11 return Err(Error::Full);"],""],["a","12:57","Do not drop it. Keep it and slow down.","Events over the limit wait and go out more slowly.",["18@11-        return Err(Error::Full);~+        sleep(Duration::from_millis(200)).await;","20@4-pub fn allow(customer: &Id) -> bool {~+pub fn full(customer: &Id) -> bool {"],"17 passed"],["b","13:05","Log how long each event waited.","The log has the waiting time in milliseconds.",["19@24+    info!(waited_ms = e.waited(), \"sent\");","18@20+        log::sent(&e);"],"17 passed"],["b","13:09","The setup guide does not run. Try it from an empty folder.","Two steps were out of order. I swapped them.",["26@8-1. Start the server~-2. Make the database~+1. Make the database~+2. Start the server"],""],["b","13:14","Run the guide in CI.","CI follows the guide in an empty folder.",["29@24+      - run: ./scripts/follow-guide.sh"],"18 passed"],["a","13:18","Split the routes: one file for each.","Each route has its own file.",["8@1+pub mod charge;~+pub mod health;~+pub mod refund;","4@14-    let app = routes();~+    let app = routes::all();","9@1+use super::prelude::*;","10@1+use super::prelude::*;","11@1+use super::prelude::*;"],"18 passed"],["a","13:22","Any code left that nothing uses?","Two functions. I removed both.",["6@70-pub fn all_events(&self) -> Vec<Event> {~-    self.select(\"events\")~-}","12@30-fn old_total() -> f64 {"],"18 passed"],["b","13:25","Count the tries for each event.","There is a new column for the number of tries.",["25@1+alter table events~+  add column tries integer not null default 0;","6@66+pub fn tried(&self, id: &str) -> Result<()> {"],"18 passed"],["b","13:28","Show the count in the log.","The log line has the number of tries.",["19@24-    info!(waited_ms = e.waited(), \"sent\");~+    info!(waited_ms = e.waited(), tries = e.tries, \"sent\");"],"18 passed"],["a","13:30","Which answers from the customer count as success?","Any answer from 200 to 299.",["0@60 if status.is_success() {"],""],["a","13:31","Move that decision to its own file.","There is a new file for it, with one function.",["1@1+use crate::webhook::Answer;~+~+/// Whether an answer is worth another try.~+#[must_use]~+fn should_retry(status: u16) -> bool {~+    status >= 400 && status != 404~+}","16@3+mod retry;"],"18 passed"],["b","13:33","Name the webhook types once, not in three files.","The types are in one place.",["16@12+pub type Answer = Response<Bytes>;","0@3-type Answer = Response<Bytes>;","18@3-type Answer = Response<Bytes>;"],"18 passed"],["b","13:34","Update the packages.","Four packages are newer. The tests pass.",["28@9-tokio = \"1.38\"~+tokio = \"1.40\""],"18 passed"],["a","13:35","Read the client once more. What worries you?","It gives up after one timeout, and it never waits.",["0@86 pub async fn deliver(&self, event: &Event) -> Result<Answer> {"],""],["b","13:37","Is there a test for a timeout?","No. The tests only cover answers.",["2@1 use payments::webhook::*;"],""],["b","13:38","Add a fake server that never answers.","The tests can start a server that never answers.",["2@4+fn silent_server() -> Url {~+    listen(|_| pending())~+}"],"18 passed"],["a","13:39","Good. Use it for what comes next.","I will use it for the retries.",["2@4 fn silent_server() -> Url {"],""]];


let OFF=0;const T=()=>[
{id:1,by:'alice',at:'13:41',text:'The webhook client gives up after one timeout. Make it try three times.',steps:'reeo',d:{0:D(`
86 0|pub async fn deliver(&self, event: &Event) -> Result<Answer> {
88+1|    let mut tries = 0;
89-0|    self.post(event).await
89+1|    loop {
90+1|        tries += 1;
91+1|        match self.post(event).await {
92+1|            Err(e) if e.is_timeout() && tries < 3 => continue,
93+1|            other => return other,
94+1|        }
95+1|    }
96 0|}`)},ran:['cargo test webhook','11 passed'],said:'The client now tries up to three times when a call times out. Any other error still returns at once.'},
{id:2,by:'alice',at:'13:52',text:'Wait longer between tries.',steps:'eo',d:{0:D(`
91 1|        match self.post(event).await {
92-1|            Err(e) if e.is_timeout() && tries < 3 => continue,
92+2|            Err(e) if e.is_timeout() && tries < 3 => {
93+2|                sleep(Duration::from_secs(1 << tries)).await;
94+2|            }
95 1|            other => return other,`)},ran:['cargo test webhook','11 passed'],said:'It waits 2 seconds after the first timeout and 4 seconds after the second.'},
{id:3,by:'bob',at:'14:04',text:'Why do we not retry a 404?',steps:'rr',d:{1:D(`
41 0|fn should_retry(status: u16) -> bool {
42 0|    status >= 400 && status != 404
43 0|}`)},said:'A 404 means the address does not exist. Trying again gives the same answer. Every other status from 400 up is retried, and that includes 409.'},
{id:4,by:'alice',at:'14:07',text:'Write these rules down in the docs.',steps:'re',d:{3:D(`
12+4|## When we try again
13+4|
14+4|A call that times out is tried three times.
15+4|We wait 2 seconds, then 4 seconds.
16+4|
17+4|An answer of 404 is final.
18+4|Any other answer from 400 up is tried again.`)},said:'The rules are now in the docs, under “When we try again”.'},
{id:5,by:'bob',at:'14:12',text:'Also try again when the connection is refused.',steps:'eo',d:{0:D(`
91 1|        match self.post(event).await {
92-2|            Err(e) if e.is_timeout() && tries < 3 => {
92+5|            Err(e) if (e.is_timeout() || e.is_connect()) && tries < 3 => {
93 2|                sleep(Duration::from_secs(1 << tries)).await;
94 2|            }`)},ran:['cargo test webhook','11 passed'],said:'A refused connection now counts like a timeout. It gets three tries, with the same waits.'},
{id:6,by:'bob',at:'14:15',text:'Make 409 final, and add a test that fails without the change.',steps:'reeo',st:'asks',d:{1:D(`
41 0|fn should_retry(status: u16) -> bool {
42-0|    status >= 400 && status != 404
42+6|    let last = matches!(status, 404 | 409);
43+6|    status >= 400 && !last
44 0|}`),2:D(`
118+6|#[test]
119+6|fn conflict_is_final() {
120+6|    assert!(!should_retry(409));
121+6|}`)},said:'A 409 now ends the retries, and the new test covers it. I want to run the tests to be sure.'}];

const BUSY={long:["A refused connection now counts like a timeout, so the client tries again instead of giving up.","The library reports both as the same kind of error, with a flag for each. The client only looked at the timeout flag. I checked the four other places that send requests. None of them retries, so nothing else changes.","I also looked at what happens when the customer's server is down for a long time. Each event is tried three times over about six seconds and is then marked as failed. That is what the docs already say.","One thing I did not change: a name that cannot be found is also reported as a refused connection. We will now try those three times too. If you would rather stop at once, that is a small change in should_retry."],
 did:[['Read','src/webhook/client.rs'],['Read','src/webhook/retry.rs'],['Search','is_timeout','4 places'],['Read','4 more files'],['Search','is_connect','none'],['Web','docs.rs, reqwest Error'],['Read','3 more files'],['Run','cargo test webhook','failed',"error[E0599]: no method named `is_refused` found\n  --> src/webhook/client.rs:21:42"],['Edit','src/webhook/client.rs'],['Read','src/webhook/client.rs'],['Run','cargo test webhook','worked','running 3 tests\ntest webhook::retry_after_timeout ... ok\ntest webhook::retry_after_refused ... ok\ntest result: ok. 3 passed; 0 failed'],['Search','send(','5 places'],['Read','2 more files'],['Edit','src/webhook/client.rs'],['Run','cargo test','worked','test result: ok. 11 passed; 0 failed; finished in 0.42s'],['Read','2 more files'],['Edit','src/webhook/client.rs'],['Run','cargo clippy','worked','Finished in 3.10s']]};

const PROJECTS=[{name:'payments-api',people:['alice','bob','carol','dana','eli'],days:[['Today',[
 {id:'retry-timeouts',host:'alice',on:'Claude Code'},
 {id:'rate-limits',host:'alice',on:'Claude Code',mine:'ready',from:'13:10',segs:[['alice','13:10']],to:'13:52',files:['src/limits.rs'],ev:['13:21','13:44'],ask:'Limit each customer to ten calls a second.',doing:'Ready'},
 {id:'error-pages',host:'alice',on:'Claude Code',mine:'open',from:'12:20',segs:[['alice','12:20']],to:'14:20',files:['src/error.rs'],ev:['12:41','13:30'],ask:'Say what went wrong, in plain words.',doing:'Open in a terminal'},
 {id:'refund-emails',host:'dana',on:'Codex',live:1,from:'11:52',segs:[['dana','11:52'],['eli','12:31'],['dana','13:04'],['eli','13:48']],to:'14:20',files:['refund/mod.rs','config.rs','tests/refund.rs'],ev:['11:58','12:09','12:20','12:44','13:01','13:20','13:36','14:02','14:13'],ask:'Send the buyer an email when a refund is paid.',doing:'eli drives',also:'Also changing config.rs'},
 {id:'faster-ci',host:'eli',on:'Claude Code',from:'09:20',segs:[['eli','09:20'],['bob','09:58'],['eli','10:24']],to:'14:05',files:['.github/ci.yml','Cargo.toml'],ev:['09:31','09:47','10:12','10:40','12:58','13:30','14:01'],ask:'Cache the packages between runs.',doing:'Ended 14:05'}]],
 ['Yesterday',[{id:'charge-states',host:'alice',on:'Claude Code',from:'10:10',segs:[['alice','10:10'],['dana','11:20'],['alice','12:02'],['dana','13:15']],to:'14:02',files:['charge/state.rs','docs/errors.md'],ev:['10:32','11:40','12:30','13:41'],ask:'Draw every state a charge can be in.',doing:'Ended 14:02'},
 {id:'docs-pass',host:'carol',on:'Antigravity',from:'09:15',segs:[['carol','09:15']],to:'10:04',files:['docs/setup.md'],ev:['09:28','09:44','09:57'],ask:'Read the setup guide as if you were new.',doing:'Ended 10:04'}]]]},
 {name:'storefront',people:['alice','carol','dana'],days:[['Today',[{id:'cart-on-phones',host:'carol',on:'Claude Code',live:1,from:'12:40',segs:[['carol','12:40'],['dana','13:22'],['carol','13:51']],to:'14:20',files:['cart/total.tsx','cart/list.tsx'],ev:['12:52','13:10','13:35','14:06'],ask:'Keep the total in view while the list scrolls.',doing:'carol drives'}]],['Yesterday',[{id:'image-sizes',host:'dana',on:'Codex',from:'11:05',segs:[['dana','11:05']],to:'12:30',files:['ui/image.tsx'],ev:['11:20','11:58','12:17'],ask:'Do not load an image larger than it is shown.',doing:'Ended 12:30'}]]]},
 {name:'infra-tools',people:['alice','eli'],days:[['Friday',[{id:'backup-check',host:'eli',on:'Claude Code',from:'10:30',segs:[['eli','10:30'],['alice','11:12']],to:'12:05',files:['backup/check.sh'],ev:['10:44','11:30','11:51'],ask:'Restore last night\u2019s backup and compare it.',doing:'Ended 12:05'}]]]}];

const MSG=[
 {id:1,at:'12:36',from:'refund-emails',to:'retry-timeouts',text:'Do you also read webhook_url from config.rs? I am about to rename it.',st:'answered'},
 {id:2,at:'12:39',from:'retry-timeouts',to:'refund-emails',text:'Yes, in client.rs and in main.rs. Rename it, and I will follow.',st:'given'},
 {id:3,at:'13:33',from:'error-pages',to:'refund-emails',text:'A failed refund now has its own error. It is called RefundFailed.',st:'given'},
 {id:4,at:'14:05',from:'refund-emails',to:'retry-timeouts',text:'It is now called hook_url. The tests pass here.',st:'given'},
 {id:5,at:'14:13',from:'retry-timeouts',to:'faster-ci',text:'Can the build run the new retry test as well?',st:'away'}];
const GIVE={bob:[['Watch your sessions in full','until 17:00',1],['Drive when you let them','until 17:00',1],['Approve commands','not given']],carol:[['Watch your sessions in full','until 18:00',1],['Drive when you let them','not given'],['Approve commands','not given']],dana:[['Watch your sessions in full','not given'],['Drive when you let them','not given'],['Approve commands','every git push, until 17:30',1]]};
const D=(s)=>s.trim().split('\n').map(r=>{const m=r.match(/^\s*(\d+)([ +-])(\d+)\|(.*)$/);return{n:+m[1],t:m[2],w:+m[3]?+m[3]+OFF:0,s:m[4]}});

const older=()=>PAST.map(([p,at,text,said,files,ran],i)=>{const id=i+1,d={};for(const f of files){const m=f.match(/^(\d+)@(\d+)([^]*)$/);let n=+m[2];d[m[1]]=m[3].split('~').map(x=>{const y={n,t:x[0],w:x[0]==='+'?id:0,s:x.slice(1)};if(x[0]!=='-')n++;return y})}
 const k=Object.keys(d);return{id,by:{a:'alice',b:'bob',c:'carol'}[p],via:p==='c'?1:0,at,text,said,d,steps:'r'+k.filter(f=>d[f].some(x=>x.t!==' ')).map(()=>'e').join('')+(ran?'o':''),ran:ran?['cargo test',ran]:null}});
/* the session's turns as the prototype builds them for 6 or 60 (its reset()) */
function turns8(n){OFF=n===60?54:0;const ts=OFF?[...older(),...T().map(t=>({...t,id:t.id+OFF}))]:T();const b=ts.find(t=>t.id===5+OFF);Object.assign(b,BUSY,{steps:'rrsrrrrsrwrrroerorsrreoerrsoreo'});return ts}

/* ---------------- design3/full: every screen ---------------- */
const NOWT='14:20',ME='alice',DAYS=50;
const mins=t=>{const[a,b]=t.split(':').map(Number);return a*60+b};
function fmt(m){return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')}
const PPL=[
 {n:'alice',join:0,by:null,pcs:[{n:'alice-laptop',from:0,on:1,here:1},{n:'alice-studio',from:18,on:0,since:'09:12'}]},
 {n:'bob',join:2,by:'alice',pcs:[{n:'bob-mbp',from:2,on:1,via:'direct'},{n:'bob-studio',from:43,on:1,via:'through the relay'}],cmp:1,changed:1},
 {n:'carol',join:7,by:'bob',pcs:[{n:'carol-linux',from:7,on:1,via:'through the relay'}]},
 {n:'dana',join:19,by:'alice',pcs:[{n:'dana-desktop',from:19,on:0,since:'11:40'}],cmp:1},
 {n:'eli',join:40,by:'alice',pcs:[{n:'eli-laptop',from:40,on:1,via:'direct'}],cmp:1}];

const KEYS={'alice-laptop':'4F2A 91C0','alice-studio':'77DE 0B13','bob-mbp':'C2A8 5E10','bob-studio':'0D9F 33B7','carol-linux':'C91A 2207','dana-desktop':'5B40 E7A2','eli-laptop':'A611 9C04'};
const WORDS=['amber','lantern','orbit','cedar','violet','harbor','sparrow','quartz','meadow','copper','tundra','willow'];
const LINK='hd1-7Kq2mXv9RtLw4ZpN0aYc3HsB8eJdUf6GkQi1oVxM5nTbCr2WyEgA9lPsDh4Kj',LINK2='hd1-Qe5RtY8uI2oP4aSd6Fg0Hj1Kl3Zx7Cv9Bn2Mq4Wr6Ty8Ui0Op1As3Df5Gh7';
const RIGHTS={bob:{gave:[['Drive your sessions when you let them','payments-api, until 17:00'],['Watch your sessions in full','payments-api, until 17:00']],got:[['Watch bob\u2019s sessions in full','payments-api, until 18:00']]},
 carol:{gave:[['Suggest in your live sessions','payments-api, until 16:30']],got:[]},dana:{gave:[['Approve commands','payments-api, until 18:00']],got:[]},eli:{gave:[],got:[['Watch eli\u2019s sessions in full','storefront, until 17:30']]}};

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

const WAITS5=[
 {t:'dana\u2019s Codex wrote to retry-timeouts at 10:05. It is held for you.',b:'Read it',go:'held'},
 {t:'bob-studio is new since you compared words with bob.',b:'Compare again',go:'compare'}];

const CC_HIST={9:['09:20','17:10'],10:['08:50','18:30'],11:['09:40','13:00'],13:['10:30','12:00'],14:['08:30','17:50'],15:['09:10','18:20'],16:['10:00','16:00'],17:['09:00','17:30'],18:['09:30','12:40'],21:['08:40','17:20']};
const OKS=[['Huddle runs in the background','It starts when you log in.'],['Claude Code has Huddle','Tools and hooks in place.'],['Codex has Huddle','Tools and hooks written. No Codex session has reached Huddle yet.'],['This computer reaches bob-mbp','Directly.'],['This computer reaches carol-linux','Through the relay.'],['The record of approvals checks out','Every signature good.'],['Windows can open here','For codes and approvals.']];
const REPOS=[
 {n:'acme/billing',c:'6 sessions here',hist:{14:['10:00','12:30'],15:['09:30','11:00'],17:['14:00','17:20'],21:['10:10','12:00']},today:[['11:10','12:40']],on:1},
 {n:'acme/payments',c:'31 sessions here, in payments-api',hist:CC_HIST,today:[['09:00',null],['12:10',null]],on:0},
 {n:'acme/web',c:'4 sessions here',hist:{9:['13:00','15:10'],10:['09:00','10:30'],16:['15:00','17:40']},today:[],on:0}];

const E=[['Today',[['14:11','dana','alice','dana\u2019s Codex in refund-emails','git push origin refunds','Yes, from you'],['13:52','alice','dana','Your Claude in retry-timeouts','cargo test --all','Yes, from dana'],['12:40','bob',null,'bob\u2019s Claude in rate-limits','rm -rf target/','Refused by you: \u201cUse cargo clean.\u201d'],['10:05','alice','bob','Your Claude in error-pages','edit src/text.rs','Yes, from bob']]],
  ['Yesterday',[['17:20','eli','alice','eli\u2019s Claude in faster-ci','git push origin ci-cache','Yes, from you'],['15:02','alice','','Your Claude in charge-states','npm publish','No answer in 5 minutes: refused']]]];

// design3's This week (project payments-api): day of December, then [person, from hour, to hour]
const WEEK=[[21,[['alice',9,12.5],['bob',9.5,11],['alice',13,17.5],['dana',10,15],['bob',14,18],['alice',15.5,16.5]]],
 [18,[['alice',10,12],['eli',11,16],['alice',14,15.5]]],
 [17,[['bob',8.5,12],['carol',9,10.5],['dana',11,17],['alice',13,18],['carol',14,16],['bob',15,17],['alice',9,10],['dana',9.5,10.5]]],
 [16,[['alice',10,11.5]]],
 [15,[['dana',9,13],['bob',10,12],['dana',14,17],['bob',15,18.5]]]];

module.exports={FILES,WORDS,turns8,PROJECTS,MSG,GIVE,PPL,KEYS,LINK,LINK2,RIGHTS,PEOPLE5,RT,SOLO5,LINKS5,SAY5,XP,LAST20,PCS20,big,WAITS5,CC_HIST,OKS,REPOS,E,NOWT,mins,fmt,WEEK};
