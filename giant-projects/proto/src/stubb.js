'use strict';
/* tests/web/stub.js and proto.js of the product, copied unchanged and wrapped for a browser (built by tool/bundle.js) */
const STUB=(function(){
const hexb=n=>{let s='';for(let i=0;i<n;i++)s+=Math.floor(Math.random()*256).toString(16).padStart(2,'0');return s};
const hash=s=>{let h=2166136261;for(const c of String(s)){h^=c.charCodeAt(0);h=Math.imul(h,16777619)>>>0}return (h.toString(16).padStart(8,'0')).repeat(8)};
const M={http:{createServer:()=>({listen(){}})},path:{join:(...a)=>a.join('/')},
 fs:{readdirSync:()=>["api.js","clock.js","computer.js","day.js","draw.js","follow.js","page.js","rights.js","start.js","stopped.js","sum.js","team.js","teamdraw.js","told.js","write.js"],readFileSync:p=>/OFL/.test(p)?"Host Grotesk: Copyright 2023 The Host Grotesk Project Authors (https://github.com/Element-Type/HostGrotesk)\nSpline Sans Mono: Copyright 2022 The Spline Sans Mono Project Authors (https://github.com/SorkinType/SplineSansMono)\nHuddleHyphen (hyphen.woff2), a Modified Version of Host Grotesk: Copyright 2023 The Host Grotesk Project Authors\n\nThis Font Software is licensed under the SIL Open Font License, Version 1.1.\nThis license is copied below, and is also available with a FAQ at:\nhttps://openfontlicense.org\n\n\n-----------------------------------------------------------\nSIL OPEN FONT LICENSE Version 1.1 - 26 February 2007\n-----------------------------------------------------------\n\nPREAMBLE\nThe goals of the Open Font License (OFL) are to stimulate worldwide\ndevelopment of collaborative font projects, to support the font creation\nefforts of academic and linguistic communities, and to provide a free and\nopen framework in which fonts may be shared and improved in partnership\nwith others.\n\nThe OFL allows the licensed fonts to be used, studied, modified and\nredistributed freely as long as they are not sold by themselves. The\nfonts, including any derivative works, can be bundled, embedded,\nredistributed and/or sold with any software provided that any reserved\nnames are not used by derivative works. The fonts and derivatives,\nhowever, cannot be released under any other type of license. The\nrequirement for fonts to remain under this license does not apply\nto any document created using the fonts or their derivatives.\n\nDEFINITIONS\n\"Font Software\" refers to the set of files released by the Copyright\nHolder(s) under this license and clearly marked as such. This may\ninclude source files, build scripts and documentation.\n\n\"Reserved Font Name\" refers to any names specified as such after the\ncopyright statement(s).\n\n\"Original Version\" refers to the collection of Font Software components as\ndistributed by the Copyright Holder(s).\n\n\"Modified Version\" refers to any derivative made by adding to, deleting,\nor substituting -- in part or in whole -- any of the components of the\nOriginal Version, by changing formats or by porting the Font Software to a\nnew environment.\n\n\"Author\" refers to any designer, engineer, programmer, technical\nwriter or other person who contributed to the Font Software.\n\nPERMISSION & CONDITIONS\nPermission is hereby granted, free of charge, to any person obtaining\na copy of the Font Software, to use, study, copy, merge, embed, modify,\nredistribute, and sell modified and unmodified copies of the Font\nSoftware, subject to the following conditions:\n\n1) Neither the Font Software nor any of its individual components,\nin Original or Modified Versions, may be sold by itself.\n\n2) Original or Modified Versions of the Font Software may be bundled,\nredistributed and/or sold with any software, provided that each copy\ncontains the above copyright notice and this license. These can be\nincluded either as stand-alone text files, human-readable headers or\nin the appropriate machine-readable metadata fields within text or\nbinary files as long as those fields can be easily viewed by the user.\n\n3) No Modified Version of the Font Software may use the Reserved Font\nName(s) unless explicit written permission is granted by the corresponding\nCopyright Holder. This restriction only applies to the primary font name as\npresented to the users.\n\n4) The name(s) of the Copyright Holder(s) and the Author(s) of the Font\nSoftware shall not be used to promote, endorse or advertise any\nModified Version, except to acknowledge the contribution(s) of the\nCopyright Holder(s) and the Author(s) or with their explicit written\npermission.\n\n5) The Font Software, modified or unmodified, in part or in whole,\nmust be distributed entirely under this license, and must not be\ndistributed under any other license. The requirement for fonts to\nremain under this license does not apply to any document created\nusing the Font Software.\n\nTERMINATION\nThis license becomes null and void if any of the above conditions are\nnot met.\n\nDISCLAIMER\nTHE FONT SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND,\nEXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF\nMERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT\nOF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE\nCOPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,\nINCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL\nDAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING\nFROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM\nOTHER DEALINGS IN THE FONT SOFTWARE.\n":''},
 crypto:{randomBytes:n=>({toString:()=>hexb(n)}),randomInt:n=>Math.floor(Math.random()*n),createHash:()=>({s:'',update(x){this.s+=x;return this},digest(){return hash(this.s)}})}};
const process={env:{}},__dirname='';
const pm={exports:{}};
(function(module,exports){// The sample world of the two agreed prototypes, copied as they hold it, so that tests/web/stub.js can serve it to the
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

})(pm,pm.exports);
M['./proto']=pm.exports;
const require=n=>M[n];
const module={exports:{}};
// A stub of Huddle's daemon for the page's harness: it serves src/web/ the way src/daemon/web.rs does (the same CSP and
// headers, the boot data in the page) and answers the routes the page calls with the shapes the daemon gives them
// (src/daemon/web.rs, web/lifecycle.rs, web/actions.rs, web/computer.rs), and the new ones docs/page-api.md lists,
// from a sample world held in memory. Several "computers" run in one process, one port each, and share the world, so
// that two people can start a team, join it and meet in a live session. Nothing here is the daemon's logic; it is just
// enough to drive every screen. The sample data lives here only: the page ships none.
//
// Control routes (for the harness only, never called by the page): POST /__confirm {code} types a code into "the
// window"; POST /__world {scenario, ports, set, at} resets (at: the stub's clock, ms); GET /__world reads;
// POST /__stop and /__start stop and start this computer.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const PR = require('./proto');

const WEB = process.env.HUDDLE_PAGE_FILES || path.join(__dirname, '..', '..', 'src', 'web');
const ASSETS = { 'page.css': 'text/css; charset=utf-8', 'host.woff2': 'font/woff2', 'mono.woff2': 'font/woff2', 'hyphen.woff2': 'font/woff2' };
for (const f of fs.readdirSync(WEB)) if (f.endsWith('.js')) ASSETS[f] = 'text/javascript; charset=utf-8';
const hex = () => crypto.randomBytes(16).toString('hex');
// the tab's icon, as foryou.rs draws it: the strand, with a bar for each thing that waits (none to three)
const icon = (n) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><style>.s{stroke:#9a9690}.w{stroke:#111}@media (prefers-color-scheme:dark){.s{stroke:#8d8a85}.w{stroke:#f4f2ee}}</style><g fill="none" stroke-linecap="round"><line class="s" x1="4" y1="16" x2="28" y2="16" stroke-width="5"/>${[...Array(n)].map((_, i) => `<line class="w" x1="${24 - i * 8}" y1="6" x2="${24 - i * 8}" y2="26" stroke-width="4.5"/>`).join('')}</g></svg>`;
const csp = (n) => `default-src 'none'; script-src ${n ? `'nonce-${n}'` : "'none'"}; style-src 'self'; font-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
const MIN = 60000, HOUR = 3600000, DAY = 86400000;
let AT = null; // the stub's clock: fixed by the harness, so that the page's clock and this one agree
const now = () => AT ?? Date.now();
const midnight = (ms, back = 0) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - back); return d.getTime(); };
const at = (h, m = 0, back = 0) => { const d = new Date(midnight(now(), back)); d.setHours(h, m, 0, 0); return d.getTime(); };
const code4 = () => { const A = 'ACDEFGHJKMNPQRTUVWXY3479'; let s = ''; for (let i = 0; i < 4; i++) s += A[crypto.randomInt(A.length)]; return s; };
const WORDS = ['amber', 'lantern', 'orbit', 'cedar', 'violet', 'harbor', 'sparrow', 'quartz', 'meadow', 'copper', 'tundra', 'willow'];
const four = () => ['plum', 'tiger', 'lake', 'orbit', 'maple', 'river', 'cloud', 'seven'].sort(() => Math.random() - .5).slice(0, 4).join('-');
// text that would run if a page ever read it as HTML
const BAD = '<img src=x onerror="window.__ran=1"><script>window.__ran=1</script>';
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/* ---------------- the world ---------------- */
let W;
const AGENTS = [['claude', 'Claude Code'], ['codex', 'Codex'], ['gemini', 'Gemini CLI'], ['opencode', 'opencode']];
/* the whole record counted by the hour, as the daemon sends it: one day's requests at its noon */
const recHours = () => { const N = W.recN || []; const t0 = new Date(now()); t0.setHours(12, 0, 0, 0); return N.map((n, i) => [Math.floor((t0.getTime() - (N.length - 1 - i) * DAY) / 3600000) * 3600000, n]).filter(x => x[1]); };
function agentsFor(kind) {
  const st = kind === 'used' ? { claude: 'connected', codex: 'unfinished', gemini: 'found', opencode: 'found' } : kind === 'none' ? {} : { claude: 'found', codex: 'found', gemini: 'found' };
  const ag = AGENTS.filter(([id]) => st[id]).map(([id, name]) => ({ id, name, state: st[id], sessions: [], connected_at: null }));
  if (kind === 'used') { const cc = ag.find(a => a.id === 'claude'); for (let d = 13; d >= 0; d--) if (d === 0 || [1, 2, 4, 5, 6, 8, 9, 11, 12].includes(d)) for (let k = 0; k < 1 + (d % 3); k++) cc.sessions.push(at(9 + k * 2, 10, d)); }
  return { list: ag, missing: AGENTS.filter(([id]) => !st[id]).map(([, n]) => n).concat(['Cursor', 'pi']) };
}
function computer(port, machine, o = {}) {
  return { port, machine, person: o.person || null, team: o.team || null, key: o.key || '4f2a91c0', tokens: new Set(), resume: new Map(), resumeIds: new Map(), down: false, agents: agentsFor(o.agents), service: o.service !== false,
    settings: { 'inbound.default': 'hold', share_paths: false, share_unmanaged: false, 'activity.capture': true, 'activity.keep_days': 14, 'activity.max_events': 50000, 'activity.overlap_minutes': 120, 'grants.max_hours': 8, 'history.keep_days': 30, lan: true, port: 0, debug_log: false, tray: true },
    people_inbound: {}, folders_off: [], ran: [], history: { keep_days: 30, sessions: 41, turns: 388, messages: 12, db_bytes: 180e6, snapshot_bytes: 32e6, oldest: now() - 30 * DAY },
    gate_here: true, confirms: new Map(), streams: new Set(), suggest: o.suggest || machine.split('-')[0], health: 'fine', relayTest: 'ok' };
}
const mach = (name, joined, by, o = {}) => ({ name, joined, by, port: null, online: o.on !== false, seen: o.seen ?? (o.on === false ? now() - 3 * HOUR : null), link: o.link || 'direct', removed: null });
// a session: id, label, person, machine, project; start, end (null: running); live; guests [{name, at, left}]; drivers [[at, name or null]];
// turns [ms]; acts [ms] (what it did, for the swell); the status line; files; overlaps [{file, session, at}]
const ses = (id, label, person, machine, project, start, end, o = {}) => ({ id, label, person, machine, agent: o.agent || 'claude-code', project, repo: o.repo || 'acme/payments', start, end, live: !!o.live, guests: o.guests || [], drivers: o.drivers || [], turns: o.turns || [], acts: o.acts || [], text: o.text || null, online: o.online !== false, files: o.files || [], overlaps: o.overlaps || [], folder: o.folder || '~/code/payments' });
const every = (a, b, step) => { const o = []; for (let t = a + 2 * MIN; t < b - MIN; t += step + Math.round(rnd() * step)) o.push(t); return o; };

function scenario(name, ports, o = {}) {
  seed = 7;
  W = { teams: {}, comps: {}, sessions: [], grants: [], words: {}, compared: {}, waiting: {}, messages: [], hist: [], seq: 1, record: [], noWindow: !!o.noWindow };
  if (name === 'proto' || name === 'proto8') return protoWorld(name, ports, o);
  if (name === 'pair') {
    W.comps[ports[0]] = computer(ports[0], 'ana-laptop', { suggest: 'ana' });
    W.comps[ports[1]] = computer(ports[1], 'ben-desk', { suggest: 'ben', agents: 'none' });
    W.comps[ports[0]].ran = [{ folder: '~/code/web', repo: 'acme/web', sessions: [now() - DAY, now() - 3 * DAY] }];
    return;
  }
  const t0 = midnight(now(), 48), d = n => t0 + n * DAY + 10 * HOUR;
  if (name === 'alone') {
    W.comps[ports[0]] = computer(ports[0], 'alice-laptop', { person: 'alice', team: 'acme', agents: 'found' });
    W.comps[ports[0]].agents.list.forEach(a => { a.state = 'found'; });
    W.teams.acme = { name: 'acme', since: now() - 2 * MIN, link: 'hd1-' + hex() + hex(), relay: { kind: 'none' }, people: [{ name: 'alice', joined: now() - 2 * MIN, by: null, machines: [{ ...mach('alice-laptop', now() - 2 * MIN, null), port: ports[0] }] }], projects: [] };
    W.compared.alice = new Set();
    return;
  }
  const people = [
    { name: 'alice', joined: d(0), by: null, machines: [mach('alice-laptop', d(0), null), mach('alice-studio', d(18), 'alice/alice-laptop', { on: false, seen: at(9, 12) })] },
    { name: 'bob', joined: d(2), by: 'alice', machines: [mach('bob-mbp', d(2), 'alice/alice-laptop'), mach('bob-studio', midnight(now(), 2) + 16 * HOUR + 40 * MIN, 'bob/bob-mbp', { link: 'relay' })] },
    { name: 'carol', joined: d(7), by: 'bob', machines: [mach('carol-linux', d(7), 'bob/bob-mbp', { link: 'relay' })] },
    { name: 'dana', joined: d(19), by: 'alice', machines: [mach('dana-desktop', d(19), 'alice/alice-laptop', { on: false, seen: at(11, 40) })] },
    { name: `eli${name === 'team' ? '' : ''}`, joined: midnight(now(), 10) + 11 * HOUR, by: 'alice', machines: [mach('eli-laptop', midnight(now(), 10) + 11 * HOUR, 'alice/alice-laptop')] },
  ];
  if (name === 'big' || name === 'huge') {
    const N = name === 'huge'
      ? ['fay', 'gus', 'hana', 'ivo', 'jun', 'kai', 'lea', 'max', 'nia', 'oto', 'pia', 'ray', 'sol', 'tess', 'uma', 'vic', 'wen', 'xia', 'yan', 'zoe', 'abe', 'bea', 'cy', 'dov', 'eve', 'fin', 'gil', 'hal', 'ida', 'jo', 'ken', 'liv', 'mei', 'ned', 'ola', 'pat', 'quy', 'rob', 'sue', 'tom', 'ula', 'vera', 'will', 'xan', `maximilian-alexandros-${BAD.length}`]
      : ['fay', 'gus', 'hana', 'ivo', 'jun', 'kai', 'lea', 'max', 'nia', 'oto', 'pia', 'ray', 'sol', 'tess', 'uma'];
    N.forEach((n, i) => {
      const by = people[Math.floor(rnd() * people.length)].name, j = d(Math.min(46, 4 + i));
      const away = i % 5 === 1, gone = i % 9 === 4;
      people.push({ name: n, joined: j, by, machines: [mach(n + '-pc', j, `${by}/${by}-pc`, { on: !away && !gone, seen: gone ? now() - 130 * DAY : away ? at(17, 30, 1 + (i % 3)) : null })] });
    });
  }
  W.comps[ports[0]] = computer(ports[0], 'alice-laptop', { person: 'alice', team: 'acme', agents: 'used' });
  const A = W.comps[ports[0]];
  A.folders_off = ['~/personal']; A.people_inbound = { eli: 'accept' };
  A.ran = [
    { folder: '~/code/payments', repo: 'acme/payments', sessions: [] }, { folder: '~/code/billing', repo: 'acme/billing', sessions: [] },
    { folder: '~/code/web', repo: 'acme/web', sessions: [] }, { folder: `~/notes/${BAD}`, repo: null, sessions: [] }];
  for (let dd = 13; dd >= 0; dd--) A.ran.forEach((f, i) => { if ((dd + i) % (i + 2) === 0) f.sessions.push(at(9 + i, 15, dd)); });
  people[0].machines[0].port = ports[0];
  W.teams.acme = { name: 'acme', since: t0, link: 'hd1-' + hex() + hex(), relay: o.relay || { kind: 'own', url: 'relay.acme.dev' }, people, projects: [
    { name: 'payments-api', owner: 'alice', admins: ['alice', 'bob'], people: people.filter(p => p.name !== 'eli' || true).map(p => p.name).filter(n => n !== 'fay'), repos: ['acme/payments', 'acme/payments-docs'], left_out: ['bob/bob-studio'] },
    { name: 'storefront', owner: 'eli', admins: ['eli'], people: ['eli', 'alice'], repos: ['acme/web'], left_out: [] },
  ], gate: [{ project: 'payments-api', rules: ['writes', 'class:shell'], approvers: ['dana', 'bob'], wait_secs: 300 }] };
  W.compared.alice = new Set(['bob-mbp', 'dana-desktop', 'eli-laptop']);
  W.grants.push({ id: 'g1', grantor: 'alice', grantee: 'bob', right: 'drive', project: 'payments-api', session: null, issued_at: at(9, 30), expires_at: at(17) },
    { id: 'g2', grantor: 'alice', grantee: 'bob', right: 'watch-full', project: 'payments-api', session: null, issued_at: at(9, 30), expires_at: at(17) },
    { id: 'g3', grantor: 'bob', grantee: 'alice', right: 'watch-full', project: 'payments-api', session: null, issued_at: at(9), expires_at: at(18) },
    { id: 'g4', grantor: 'alice', grantee: 'dana', right: 'approve', project: 'payments-api', session: null, issued_at: at(14, 10), expires_at: at(18) },
    { id: 'g5', grantor: 'eli', grantee: 'alice', right: 'watch-full', project: 'storefront', session: null, issued_at: at(9), expires_at: at(17, 30) });
  // today
  const rtTurns = [[9, 14], [9, 31], [10, 5], [10, 22], [10, 57], [11, 12], [11, 47], [12, 8], [12, 55], [13, 10], [13, 42], [14, 0], [14, 12]].map(([h, m]) => at(h, m));
  W.sessions.push(
    ses('rt', 'retry-timeouts', 'alice', 'alice-laptop', 'payments-api', at(9), null, { live: true, text: 'Make 409 final, and add a test that fails without the change.', turns: rtTurns, acts: rtTurns.flatMap(t => [t + 2 * MIN, t + 5 * MIN]),
      guests: [{ name: 'bob', at: at(9, 40) }, { name: 'carol', at: at(10, 12) }], drivers: [[at(9, 52), 'bob'], [at(10, 40), null], [at(11, 30), 'bob'], [at(12, 40), null], [at(13, 25), 'bob']], files: ['src/config.rs', 'src/retry.rs'], overlaps: [{ file: 'src/config.rs', session: 're', at: at(11, 8) }] }),
    ses('le', 'ledger-export', 'bob', 'bob-mbp', 'payments-api', at(8, 31), at(9, 4), { text: 'Export last month\u2019s ledger as CSV.', acts: every(at(8, 31), at(9, 4), 4 * MIN) }),
    ses('re', 'refund-emails', 'dana', 'dana-desktop', 'payments-api', at(8, 12), at(11, 38), { agent: 'codex', text: 'Moving refund mails onto the queue.', acts: every(at(8, 12), at(11, 38), 8 * MIN), online: false, files: ['src/config.rs'], overlaps: [{ file: 'src/config.rs', session: 'rt', at: at(11, 8) }] }),
    ses('fc', `faster-ci ${BAD}`, 'eli', 'eli-laptop', 'storefront', at(11, 50), null, { live: true, repo: 'acme/web', text: `Changed ci.yml and Cargo.toml. ${BAD}`, acts: every(at(11, 50), now(), 9 * MIN) }));
  W.messages.push({ id: 'm1', dir: 'received', from: 'dana/refund-emails', to: 'alice/retry-timeouts', body: `The refund emails now read the retry limit from src/config.rs. Please keep the key name max_retries. ${BAD}`, at: at(10, 5), stage: 'held', from_session: 're', to_session: 'rt' },
    { id: 'm2', dir: 'sent', from: 'alice/retry-timeouts', to: 'eli/faster-ci', body: 'The retry test needs the new runner.', at: at(13, 36), stage: 'handed_to_agent', from_session: 'rt', to_session: 'fc' });
  W.waiting.alice = [
    { kind: 'held', id: 'm1', session: 'rt', from: 'dana/refund-emails', text: `The refund emails now read the retry limit from src/config.rs. Please keep the key name max_retries. ${BAD}`, at: at(10, 5) },
    { kind: 'approval', id: 'w1', session: 'rt', from: 'bob/retry-timeouts', text: `rm -rf target/ ${BAD}`, at: now() - 5 * MIN },
  ];
  // the days before today: each person's sessions, and the stretches alice was in them too
  for (const p of people) for (let back = 13; back >= 1; back--) {
    const day = new Date(midnight(now(), back)).getDay(), wk = day === 0 || day === 6;
    if (p.joined > midnight(now(), back - 1)) continue;
    const seen = p.machines.map(m => m.seen || now()).sort((a, b) => b - a)[0];
    if (!p.machines.some(m => m.online) && seen < midnight(now(), back)) continue;
    if (rnd() < (wk ? .78 : .28)) continue;
    const n = 1 + Math.floor(rnd() * (p.name === 'dana' ? 3 : 2));
    for (let k = 0; k < n; k++) {
      const s = at(8 + Math.floor(rnd() * 3) + k * 3, Math.floor(rnd() * 50), back), e = s + (40 + Math.floor(rnd() * 150)) * MIN;
      const together = p.name !== 'alice' && rnd() < .3 ? [[s + 20 * MIN, Math.min(e, s + 20 * MIN + (40 + Math.floor(rnd() * 80)) * MIN)]] : [];
      W.hist.push({ person: p.name, start: s, end: e, project: 'payments-api', together });
    }
  }
  // a session across last midnight, and one that is still running from yesterday
  W.hist.push({ person: 'carol', start: at(22, 40, 2), end: at(1, 30, 1), project: 'payments-api', together: [[at(23, 10, 2), at(0, 40, 1)]] });
  if (name === 'big' || name === 'huge') {
    // more people at work today: some alone, two who started at the same minute, one with thirty short sessions
    const extra = people.slice(5);
    extra.slice(0, 7).forEach((p, i) => { if (!p.machines[0].online) return; const st = i === 2 || i === 3 ? at(9, 5) : at(8 + i, 10 * i % 60); W.sessions.push(ses('x' + i, ['deploy-checks', 'search-index', 'image-resize', 'onboarding-copy', 'flaky-tests', 'docs-pass', 'cache-warm'][i], p.name, p.machines[0].name, 'payments-api', st, i === 4 ? at(9, 30) : null, { live: i !== 4, text: ['Run the smoke test after every deploy.', 'Rank search results by stock.', 'Changed cache.ts and resize.ts.', 'Shorter words on the first screen.', 'Changed ci.yml and retry_test.go.', 'Fix links in the guide.', 'Warm the cache at start.'][i], acts: every(st, i === 4 ? at(9, 30) : now(), 10 * MIN) })); });
    const busy = extra.find(p => p.machines[0].online && !W.sessions.some(s => s.person === p.name));
    if (busy) for (let k = 0; k < 30; k++) W.sessions.push(ses('b' + k, 'quick-' + k, busy.name, busy.machines[0].name, 'payments-api', at(8, 2) + k * 12 * MIN, at(8, 2) + k * 12 * MIN + 7 * MIN, { acts: [at(8, 4) + k * 12 * MIN] }));
  }
  W.record = [
    { at: now() - 20 * MIN, person: 'dana', where: 'refund-emails', tool: 'Bash', summary: 'git push origin refunds', answer: 'allowed', by: 'alice' },
    { at: now() - 40 * MIN, person: 'alice', where: 'retry-timeouts', tool: 'Bash', summary: `cargo test --all ${BAD}`, answer: 'allowed', by: 'dana' },
    { at: now() - 2 * HOUR, person: 'bob', where: 'rate-limits', tool: 'Bash', summary: 'rm -rf target/', answer: 'refused', by: 'alice', note: 'Use cargo clean.' },
    { at: now() - DAY - HOUR, person: 'eli', where: 'faster-ci', tool: 'Bash', summary: 'git push origin ci-cache', answer: 'timeout', by: null },
  ];
}

/* ---------------- the agreed prototypes' world ---------------- */
// retry.rs before line 41, as the prototype's File shows its lines 36 to 40 (the lines above them are the stub's own)
const RETRY_HEAD = ['use std::time::Duration;', '', '/// How long to wait before the next try.', 'pub fn backoff(try_no: u32) -> Duration {', '    Duration::from_secs(2u64.pow(try_no))', '}', '', 'use crate::webhook::Answer;', '', '/// Whether an answer is worth another try.', '/// The caller counts the tries.', '#[must_use]'];
// scenario('proto', ports, {v}) is the world of design3/full (every screen): v five (the default), first (only alice, her
// first minutes), two (alice and bob, one morning), twenty, joined (fay just came in), start (port 0 in no team yet),
// join (port 1, eli-laptop, joins alice's acme), second (port 1, alice-studio-2, joins as alice by four words), other
// (eli-laptop is in northwind), taken (eli-laptop, but acme has an eli), noproj (alice in no project yet: her own sessions by repository). scenario('proto8', ports, {n, st}) is the world of design10/site: the project day and the
// session retry-timeouts of n (6 or 60) turns, alice on port 0 and bob on port 1; st approve, held or asks adds what
// that state of the prototype adds; v noproj: alice in no project yet. Its data is the prototypes' own (tests/web/proto.js), in the routes' shapes; the
// harness sets the clock to their 14:20 on Tuesday 22 December 2026, and their times are kept as written.
const HM = (t, back = 0) => { const [hh, mm] = t.split(':').map(Number); return at(hh, mm, back); };
const DEC = (t, d) => HM(t, 22 - d); // a time on a day of December, the prototype's days
const BOX = { alice: 'alice-laptop', bob: 'bob-mbp', carol: 'carol-linux', dana: 'dana-desktop', eli: 'eli-laptop' };
const AGENT = { 'Claude Code': 'claude-code', Codex: 'codex', Antigravity: 'antigravity' };
function protoWorld(name, ports, o) {
  const nov = n => midnight(now(), 50 - n) + 10 * HOUR; // day n from 2 November (DAYS = 50)
  W.teams.acme = { name: 'acme', since: nov(0), link: PR.LINK, old: [PR.LINK2], relay: o.relay || { kind: 'own', url: 'relay.acme.dev' }, people: [], projects: [], gate: [{ project: 'payments-api', rules: ['writes', 'class:shell'], approvers: ['dana', 'bob'], wait_secs: 300 }] };
  const t = W.teams.acme;
  const people = PR.PPL.map(p => ({ name: p.n, joined: nov(p.join), by: p.by, machines: p.pcs.map((c, i) => ({ ...mach(c.n, c.n === 'bob-studio' ? DEC('16:40', 20) : nov(c.from), i ? `${p.n}/${p.pcs[0].n}` : p.by ? `${p.by}/${BOX[p.by]}` : null, { on: !!c.on, seen: c.since ? HM(c.since) : null, link: /relay/.test(c.via || '') ? 'relay' : 'direct' }) })) }));
  t.people = people;
  W.compared.alice = new Set(PR.PPL.filter(p => p.cmp).flatMap(p => p.pcs.filter(c => p.n !== 'bob' || c.n === 'bob-mbp').map(c => c.n)));
  const A = W.comps[ports[0]] = computer(ports[0], 'alice-laptop', { person: 'alice', team: 'acme', suggest: 'alice' });
  person(t, 'alice').machines[0].port = ports[0];
  A.folders_off = ['~/personal']; A.people_inbound = { eli: 'accept' };
  A.history = { keep_days: 30, sessions: 41, turns: 388, messages: 12, db_bytes: 212e6, snapshot_bytes: 0, oldest: nov(0) };
  A.agents = protoAgents(o.v === 'first', o.health === 'problems');
  // the folders sessions ran in: the prototype's folders (This computer) and those of payments-api (a new session)
  const cc = [], ce = []; for (const [d, [a, b]] of Object.entries(PR.CC_HIST)) { cc.push(DEC(a, +d)); ce.push(DEC(b, +d)); }
  // `ends` beside `sessions`, as the daemon sends them: each session's last event
  A.ran = [{ folder: '~/code/payments', repo: 'acme/payments', sessions: [...cc, HM('09:04'), HM('12:20')], ends: [...ce, HM('14:19'), HM('14:02')] }, { folder: '~/code/payments-docs', repo: 'acme/payments-docs', sessions: [DEC('14:00', 10), DEC('09:30', 16), DEC('10:10', 16)], ends: [DEC('15:10', 10), DEC('10:05', 16), DEC('11:40', 16)] },
    { folder: '~/work/payments-old', repo: 'acme/payments', sessions: [DEC('11:00', 9)], ends: [DEC('12:30', 9)] }, { folder: '~/code/storefront', repo: 'acme/web', sessions: [] }, { folder: '~/notes', repo: null, sessions: [] }];
  protoChecks(o.health === 'problems');
  W.record = PR.E.flatMap(([day, rows]) => rows.map(([tm, who, by, where, cmd, ans]) => ({ at: HM(tm, day === 'Today' ? 0 : 1), person: who, where: where.split(' in ').pop(), tool: 'Bash', agent: /Codex/.test(where) ? 'codex' : 'claude-code', summary: cmd, answer: /^Yes/.test(ans) ? 'allowed' : by === null ? 'refused' : 'timeout', by: by || (/by you/.test(ans) ? 'alice' : null), note: (ans.match(/\u201c(.*)\u201d/) || [])[1] || null })));
  W.recN = [0,1,0,3,4,2,0,0,2,3,1,4,5,0,0,3,2,4,1,2,0,0,5,3,2,4,3,0,0,1,2,3,3,2,0,0,4,5,3,2,4,0,0,2,3,5,4,3,0,4,4];
  W.recordCount = W.recN.reduce((a, b) => a + b, 0);
  if (name === 'proto8') return proto8(t, ports, o);
  t.projects = [
    { name: 'payments-api', owner: 'alice', admins: ['alice', 'bob'], people: ['alice', 'bob', 'carol', 'dana', 'eli'], repos: ['acme/payments', 'acme/payments-docs'], left_out: ['bob/bob-studio'] },
    { name: 'storefront', owner: 'eli', admins: ['eli'], people: ['eli', 'alice'], repos: ['acme/web'], left_out: [] }];
  const g = (id, grantor, grantee, right, project, until) => ({ id, grantor, grantee, right, project, session: null, issued_at: HM('09:30'), expires_at: HM(until) });
  W.grants.push(g('g1', 'alice', 'bob', 'drive', 'payments-api', '17:00'), g('g2', 'alice', 'bob', 'watch-full', 'payments-api', '17:00'), g('g3', 'bob', 'alice', 'watch-full', 'payments-api', '18:00'),
    g('g4', 'alice', 'carol', 'watch-full', 'payments-api', '16:30'), g('g5', 'alice', 'dana', 'approve', 'payments-api', '18:00'), g('g6', 'eli', 'alice', 'watch-full', 'storefront', '17:30'));
  // the team today: retry-timeouts as a braid, the sessions alone, the messages and the file both changed
  const R = PR.RT, rt = R.turns.map(x => HM(x));
  W.sessions.push(ses('rt', R.name, 'alice', 'alice-laptop', 'payments-api', HM(R.start), null, { live: true, text: R.status, turns: rt, acts: rt,
    guests: [{ name: 'bob', at: HM('09:40') }, { name: 'carol', at: HM('10:12') }], drivers: R.drive.slice(1).map(([tm, p]) => [HM(tm), p === 'alice' ? null : p]), files: ['src/config.rs'], overlaps: [{ file: 'src/config.rs', session: 're', at: HM('11:08') }] }));
  const proj9 = { le: 'payments-api', re: 'payments-api', fc: 'storefront' }, box = { bob: 'bob-mbp', dana: 'dana-desktop', eli: 'eli-laptop' };
  for (const x of PR.SOLO5) W.sessions.push(ses(x.id, x.name, x.who, box[x.who], proj9[x.id], HM(x.start), x.end ? HM(x.end) : null, { live: !x.end, agent: x.who === 'dana' ? 'codex' : 'claude-code', repo: x.id === 'fc' ? 'acme/web' : 'acme/payments', text: x.status, acts: x.act.map(a => HM(a)), online: x.who !== 'dana',
    files: x.id === 're' ? ['src/config.rs'] : [], overlaps: x.id === 're' ? [{ file: 'src/config.rs', session: 'rt', at: HM('11:08') }] : [] }));
  W.messages.push({ id: 'm1', dir: 'received', from: 'dana/refund-emails', to: 'alice/retry-timeouts', body: 'The refund emails now read the retry limit from src/config.rs. Please keep the key name max_retries.', at: HM('10:05'), stage: 'held', from_session: 're', to_session: 'rt' },
    { id: 'm2', dir: 'sent', from: 'alice/retry-timeouts', to: 'eli/faster-ci', body: 'Can the build run the new retry test as well?', at: HM('13:36'), stage: 'handed_to_agent', from_session: 'rt', to_session: 'fc' });
  W.waiting.alice = [{ kind: 'held', id: 'm1', session: 'rt', from: 'dana/refund-emails', text: W.messages[0].body, at: HM('10:05') }];
  // a call of retry-timeouts waits at the gate: bob was asked, dana holds approve but is offline (design3 offline)
  W.gates = { alice: [{ id: 'q9', session: 'rt', text: 'Bash: git push origin retry-timeouts', at: HM('14:16'), deadline: HM('14:25'), approvers: [{ name: 'bob', online: true }, { name: 'dana', online: false, since: HM('11:40') }] }] };
  // the 13 days before today: each person's first and last activity in projects you share, and the stretch in one session with you
  const hist = ps => { for (const p of ps) for (const [d, [a, b]] of Object.entries(p.hist || {})) { const tg = p.tog?.[d]; W.hist.push({ person: p.n, start: DEC(a, +d), end: DEC(b, +d), project: 'payments-api', together: tg ? [[DEC(tg[0], +d), DEC(tg[1], +d)]] : [] }); } };
  if (o.v === 'noproj') { // alice in no project yet: her own sessions on this computer, by repository (design3's REPOS)
    t.projects = []; t.gate = []; W.messages = []; W.waiting = {}; W.gates = {}; W.grants = [];
    W.sessions = PR.REPOS.flatMap((r, i) => r.today.map(([a, b], j) => ses(`r${i}${j}`, '', 'alice', 'alice-laptop', null, HM(a), b ? HM(b) : null, { live: !b, repo: r.n })));
    // the folders her sessions started in: one per repository, each start of the days before and of today
    A.ran = PR.REPOS.map(r => ({ folder: '~/code/' + r.n.split('/')[1], repo: r.n, sessions: [...Object.entries(r.hist).map(([d, [x]]) => DEC(x, +d)), ...r.today.map(([x]) => HM(x))] }));
    W.earlier = PR.REPOS.flatMap((r, i) => Object.entries(r.hist).map(([d, [a, b]]) => ({ id: `e${i}-${d}`, label: '', person: 'alice', agent: 'claude-code', role: 'own', repo: r.n, start: DEC(a, +d), end: b ? DEC(b, +d) : DEC(a, +d) + 40 * MIN, line: null, projects: [] })));
    return;
  }
  if (o.v === 'first' || o.v === 'start') {
    t.since = HM('14:18'); t.people = [{ ...people[0], joined: HM('14:18'), machines: [{ ...people[0].machines[0], joined: HM('14:18') }] }]; t.projects = []; t.gate = [];
    W.sessions = []; W.messages = []; W.waiting = {}; W.gates = {}; W.grants = []; W.compared.alice = new Set(); A.ran = []; A.history = { ...A.history, sessions: 0, turns: 0, messages: 0, db_bytes: 0, oldest: null };
    if (o.v === 'start') { A.team = null; A.person = null; delete W.teams.acme; W.protoLink = PR.LINK; A.agents = agentsFor('found'); }
    return;
  }
  if (o.v === 'two') {
    t.since = HM('09:12'); t.people = [{ name: 'alice', joined: HM('09:12'), by: null, machines: [{ ...mach('alice-laptop', HM('09:12'), null), port: ports[0] }] }, { name: 'bob', joined: HM('09:40'), by: 'alice', machines: [mach('bob-studio', HM('09:40'), 'alice/alice-laptop')] }];
    t.projects = []; t.gate = []; W.grants = []; W.messages = []; W.waiting = {}; W.gates = {}; W.compared.alice = new Set();
    const tw = ['09:44', '09:58', '10:31', '11:20', '12:05', '13:12', '13:50'].map(x => HM(x));
    W.sessions = [ses('rp', 'readme-pass', 'alice', 'alice-laptop', null, HM('09:31'), null, { live: true, text: 'Say in the readme how to run the tests.', turns: tw, acts: tw })];
    return;
  }
  if (o.v === 'twenty') {
    const B = PR.big(); hist(B.ppl);
    // Colours go by the order of joining (DECISIONS 1), the prototype's by name: so that alice to eli look as agreed and
    // gus, ivan and jun take the teal, ochre and olive the prototype gives them, eli joins before the 13 days and the
    // fifteen after eli, gus, ivan and jun first (their pins fall before the 13 days, as the prototype's November joins).
    const eli = t.people.find(p => p.name === 'eli'); eli.joined = nov(35); eli.machines[0].joined = nov(35);
    const first = ['gus', 'ivan', 'jun', 'hana', 'kim'], rank = p => { const i = first.indexOf(p.n); return i < 0 ? 5 + B.ppl.indexOf(p) : i; };
    for (const p of [...B.ppl.slice(5)].sort((a, b) => rank(a) - rank(b))) {
      const pc = p.pcs[0], off = p.lastDay != null, j = nov(35) + (1 + rank(p)) * HOUR;
      t.people.push({ name: p.n, joined: j, by: 'alice', machines: [mach(pc.n, j, 'alice/alice-laptop', { on: !off, seen: off ? DEC(p.last, p.lastDay) : null })] });
      if (pc.cmp) W.compared.alice.add(pc.n);
      t.projects[0].people.push(p.n);
    }
    for (const x of B.solo.slice(3)) W.sessions.push(ses(x.id, x.name, x.who, PR.PCS20[x.who], 'payments-api', HM(x.start), x.end ? HM(x.end) : null, { live: !x.end, text: x.status, acts: x.act.map(a => HM(a)) }));
    W.messages.push({ id: 'm3', dir: 'received', from: 'ivan/deploy-checks', to: 'alice/retry-timeouts', body: '', at: HM('12:58'), stage: 'given', from_session: 'ivan', to_session: 'rt' });
    for (const [a, b] of [['gus', 'hana'], ['hana', 'gus']]) W.sessions.find(s => s.id === a).overlaps.push({ file: 'src/cache.ts', session: b, at: HM('12:05') });
    return;
  }
  hist(PR.PEOPLE5);
  if (o.v === 'joined') t.people.push({ name: 'fay', joined: HM('14:20'), by: 'alice', machines: [mach('fay-laptop', HM('14:20'), 'alice/alice-laptop')] });
  if (o.v === 'join' || o.v === 'other' || o.v === 'taken') { // eli-laptop, not yet in acme, on port 1 (taken: acme has an eli already)
    if (o.v !== 'taken') { t.people = t.people.filter(p => p.name !== 'eli'); t.projects[0].people = t.projects[0].people.filter(n => n !== 'eli'); }
    W.comps[ports[1]] = computer(ports[1], 'eli-laptop', { suggest: 'eli' });
    if (o.v === 'other') { W.teams.northwind = { name: 'northwind', since: nov(30), link: 'hd1-' + 'n'.repeat(60), relay: { kind: 'none' }, people: [{ name: 'eli', joined: nov(30), by: null, machines: [{ ...mach('eli-laptop', nov(30), null), port: ports[1] }] }], projects: [], gate: [] }; Object.assign(W.comps[ports[1]], { team: 'northwind', person: 'eli' }); }
  }
  if (o.v === 'second') { W.comps[ports[1]] = computer(ports[1], 'alice-studio-2', { suggest: 'alice' }); W.words['maple-river-cloud-seven'] = { kind: 'me', team: 'acme', person: 'alice' }; }
}
function protoAgents(first, lost) {
  const cc = { id: 'claude', name: 'Claude Code', state: 'connected', sessions: [], connected_at: first ? HM('14:20') : null };
  if (!first) { // the prototype's Claude Code: a stretch on each past day with sessions, and today's three sessions
    cc.spans = Object.entries(PR.CC_HIST).map(([d, [a, b]]) => ({ start: DEC(a, +d), last: DEC(b, +d), ended: true, turns: [] }));
    cc.spans.push({ start: HM('09:00'), last: now(), ended: false, turns: PR.RT.turns.map(x => HM(x)) }, { start: HM('10:02'), last: HM('11:38'), ended: true, turns: [] }, { start: HM('12:10'), last: now(), ended: false, turns: [] });
    if (lost) cc.spans = cc.spans.filter(x => x.start < HM('11:02')).map(x => x.last > HM('11:02') ? { ...x, last: HM('11:02'), turns: x.turns.filter(t => t <= HM('11:02')) } : x); // nothing reached Huddle after its hooks went
    cc.sessions = cc.spans.map(x => x.start); cc.last_hook = lost ? HM('11:02') : now(); }
  return { list: [cc, { id: 'codex', name: 'Codex', state: 'unfinished', sessions: [], connected_at: DEC('15:10', 16) }, { id: 'gemini', name: 'Gemini CLI', state: 'found', sessions: [], connected_at: null }, { id: 'opencode', name: 'opencode', state: 'found', sessions: [], connected_at: null }],
    missing: ['Command Code', 'Grok CLI', 'Cursor', 'ZCode Desktop', 'Antigravity', 'Copilot CLI', 'pi', 'DeepSeek Harness', 'Reason', 'Hermes'] };
}
// the health checks of the prototype (OKS), in the route's sections; with problems, what health-problems says
function protoChecks(bad) {
  W.checks = () => {
    const k = ([what, detail], state = 'ok', todo = null) => ({ state, what, detail, todo }), O = PR.OKS;
    const s = [{ title: 'Huddle on this computer', checks: [k(O[0]), k(O[6])] },
      { title: 'Agents', checks: [bad ? k(['Claude Code lost Huddle\u2019s hooks at 11:02', 'Something rewrote ~/.claude/settings.json. Until they are back, its sessions do not reach teammates and the rules for tool calls do not hold there.'], 'problem', 'Put them back') : k(O[1]), k(O[2])] },
      { title: 'The team', checks: [k(O[5])] },
      { title: 'The network', checks: [k(O[3]), k(O[4]), ...(bad ? [k(['dana-desktop did not answer', 'It is offline since 11:40, so that says nothing about the network.'], 'unknown')] : [])] }];
    return { at: HM('14:02'), sections: s, report: 'Huddle report\n' + s.map(x => x.title + '\n' + x.checks.map(c => `  ${c.state}: ${c.what}`).join('\n')).join('\n'), repairs: bad ? [{ id: 'agents', agents: ['claude'], window: true }] : [] };
  };
}
// design10/site: the project day of payments-api, storefront and infra-tools, and retry-timeouts turn by turn
function proto8(t, ports, o) {
  const n = o.n === 6 ? 6 : 60, D8 = { Today: 0, Yesterday: 1, Friday: 4 };
  W.comps[ports[1]] = computer(ports[1], 'bob-mbp', { person: 'bob', team: 'acme', suggest: 'bob', agents: 'found' });
  person(t, 'bob').machines[0].port = ports[1];
  W.hist = PR.WEEK.flatMap(([d, ss]) => ss.map(([p, a, b]) => ({ person: p, start: midnight(now(), 22 - d) + a * HOUR, end: midnight(now(), 22 - d) + b * HOUR, project: 'payments-api', together: [] }))); // design3's This week
  // design10: everyone online but eli, away since 14:08
  for (const p of t.people) for (const m of p.machines) { m.online = p.name !== 'eli' && !/studio/.test(m.name); m.seen = p.name === 'eli' ? HM('14:08') : m.seen; }
  t.projects = PR.PROJECTS.map(p => ({ name: p.name, owner: 'alice', admins: ['alice', 'bob'], people: [...p.people], repos: p.name === 'payments-api' ? ['acme/payments', 'acme/payments-docs'] : p.name === 'storefront' ? ['acme/web'] : ['acme/infra'], left_out: p.name === 'payments-api' ? ['bob/bob-studio'] : [] })); // bob-studio waits to be let in (design3's proj-panel)
  for (const [to, rows] of Object.entries(PR.GIVE)) rows.filter(r => r[2]).forEach(([what, until], i) => W.grants.push({ id: `g${to}${i}`, grantor: 'alice', grantee: to, right: /Watch/.test(what) ? 'watch-full' : /Drive/.test(what) ? 'drive' : 'approve', project: 'payments-api', session: null, issued_at: HM('09:00'), expires_at: HM(until.split('until ').pop()) }));
  W.compared.alice = new Set(['bob-mbp', 'carol-linux', 'dana-desktop']); W.compared.bob = new Set(['alice-laptop']);
  W.earlier = []; W.ready = {};
  for (const P of PR.PROJECTS) for (const [day, list] of P.days) for (const x of list) {
    if (x.id === 'retry-timeouts') continue;
    const b = D8[day], from = HM(x.from, b), open = x.mine === 'open', end = x.live || open ? null : HM(x.to, b);
    if (b) { W.earlier.push({ id: x.id, label: x.id, person: x.host, agent: AGENT[x.on], role: x.segs.some(g => g[0] === 'alice') ? (x.host === 'alice' ? 'own' : 'guest') : null, start: from, end: HM(x.to, b), line: { kind: 'prompt', text: x.ask }, projects: [P.name] }); continue; }
    const guests = [...new Set(x.segs.map(g => g[0]).filter(p => p !== x.host))].map(p => ({ name: p, at: HM(x.segs.find(g => g[0] === p)[1]) }));
    const s = ses(x.id, x.id, x.host, BOX[x.host], P.name, from, end, { live: !!x.live, agent: AGENT[x.on], repo: t.projects.find(p => p.name === P.name).repos[0], text: x.ask, guests, drivers: x.segs.slice(1).map(([p, tm]) => [HM(tm), p === x.host ? null : p]), acts: x.ev.map(e => HM(e)), files: x.files, online: x.host !== 'eli' || !x.live });
    s.lineKind = 'files'; if (x.also) s.also = [x.also.replace('Also changing ', '')];
    if (x.mine) W.ready[x.id] = { state: x.mine, history: true, earlier: 2 };
    W.sessions.push(s);
  }
  // retry-timeouts: the prototype's turns, kept as the history keeps them, its lines as /api/diff gives them, live now
  const T = PR.turns8(n), sid = 'retry-timeouts', drv = q => q.via ? 'alice' : q.by, F = PR.FILES;
  const segs = T.reduce((a, q) => { if (a.at(-1)?.[0] !== drv(q)) a.push([drv(q), q.at]); return a; }, []); if (segs.at(-1)[0] !== 'bob') segs.push(['bob', '14:17']);
  const join = n === 60 ? { bob: '09:15', carol: '10:48' } : { bob: T[0].at, carol: '14:04' };
  const files = [...new Set(T.flatMap(q => Object.keys(q.d).map(k => F[k])))];
  const rt = ses(sid, sid, 'alice', 'alice-laptop', 'payments-api', HM(T[0].at), null, { live: true, text: T.at(-1).text, turns: T.map(q => HM(q.at)), acts: T.map(q => HM(q.at)), folder: '~/code/payments',
    guests: Object.entries(join).map(([p, tm]) => ({ name: p, at: HM(tm) })), drivers: segs.slice(1).map(([p, tm]) => [HM(tm), p === 'alice' ? null : p]), files });
  rt.lineKind = 'prompt'; W.sessions.push(rt);
  const KIND = { r: 'Read', e: 'Edit', o: 'Bash', s: 'Grep', w: 'WebFetch' }, NAME = { Read: 'Read', Search: 'Grep', Web: 'WebFetch', Run: 'Bash', Edit: 'Edit' };
  W.diffs = {};
  const full = T.map((q, i) => {
    const st = HM(q.at), next = T[i + 1], last = !next, ks = Object.keys(q.d);
    const tools = q.did ? q.did.map((d, j) => ({ call: `c${q.id}.${j}`, name: NAME[d[0]], shown: d[1], ok: d[2] === 'failed' ? false : true, at: st + j * 5000 }))
      : [...q.steps].map((c, j) => ({ call: `c${q.id}.${j}`, name: KIND[c], shown: c === 'o' ? q.ran?.[0] || (last ? 'cargo test webhook::retry -- --nocapture' : '') : F[ks[Math.min(j, ks.length - 1)]] || '', ok: c === 'o' && last && !q.ran ? null : c === 'o' && /failed/.test(q.ran?.[1] || '') ? false : true, at: st + j * 5000 }));
    for (const k of ks) W.diffs[`${sid}|${q.id}|${F[k]}`] = { lines: q.d[k].map(l => ({ n: l.n, t: l.t, s: l.s })), cut: false };
    W.firstLines ||= {}; for (const k of ks) W.firstLines[`${sid}|${F[k]}`] ||= q.d[k].filter(l => l.t !== '-' && l.t !== '~').map(l => l.s);
    return { turn: { id: q.id, session: sid, source: q.via || q.by === 'alice' ? 'host' : 'guest', by: q.via || q.by === 'alice' ? null : q.by, suggested_by: q.via ? q.by : null, started_at: st, ended_at: last ? null : Math.min(HM(next.at) - 30000, st + 4 * MIN), how: last ? null : 'done',
      prompt: q.text, reply: q.long ? q.long.join('\n\n') : q.said, lines: 'counted', snap_ms: 40, hidden_files: 0, more_files: 0, more_tools: 0 },
      tools, requests: [], files: ks.map(k => ({ path: F[k], added: q.d[k].filter(l => l.t === '+').length, removed: q.d[k].filter(l => l.t === '-').length, shape: shapeOf(q.d[k]), whole: wholeOf(T, i, k, F[k]) })) };
  });
  W.detail = { [sid]: P => ({ session: sid, role: P === 'alice' ? 'host' : 'guest', turns: full, older_turns: 0 }) };
  const L = T.at(-1), lat = HM(L.at), people = ['alice', 'bob', 'carol'];
  rt.liveFor = c => {
    const P = me(c), role = P === 'alice' ? 'host' : people.includes(P) ? 'guest' : null; if (!role) return null;
    const info = { session: sid, label: sid, repo: 'acme/payments', agent: 'claude-code', host: 'alice', machine: 'alice-laptop', folder: '~/code/payments', mode: 'default', driver: 'bob', version: 1, people: people.map(p => ({ name: p, connected: true })), running: { turn: 'L' + L.id, at: lat }, pending: 1, state: 'waiting' };
    const items = [{ seq: 1, at: rt.start, event: { e: 'info', info } }, { seq: 2, at: lat, event: { e: 'turn_started', turn: 'L' + L.id, at: lat, by: L.by, source: 'guest', text: L.text } },
      { seq: 3, at: now() - 4000, event: { e: 'ask', request: 'q1', turn: 'L' + L.id, tool: 'Bash', shown: 'cargo test webhook::retry -- --nocapture', kind: 'tool', hash: 'h1' } }];
    /* the suggestions that wait: the host's view with their codes, a guest's without (live.rs for_guest) */
    items.push({ seq: 4, at: now() - 60000, event: { e: 'waiting', items: [{ code: role === 'host' ? 'n1' : '', person: 'carol', text: 'About line 43 of src/webhook/retry.rs: 423 goes through the same branch. Is that one final too?', at: now() - 60000 }] } });
    return { k: 'live', s: sid, role, acting: role === 'host', bound: role === 'host', ended: false, lost: false, label: sid, info, items, earlier: 0 };
  };
  const st9 = { answered: ['replied', 'replied'], given: ['handed_to_agent', 'given'], away: ['queued', 'waiting'], held: ['held', 'held'] }, hostOf = id => W.sessions.find(s => s.id === id)?.person || 'alice';
  for (const m of PR.MSG) { const mine = hostOf(m.from) === 'alice'; W.messages.push({ id: 'm' + m.id, dir: mine ? 'sent' : 'received', from: `${hostOf(m.from)}/${m.from}`, to: `${hostOf(m.to)}/${m.to}`, body: m.text, at: HM(m.at), stage: st9[m.st][mine ? 0 : 1], from_session: m.from, to_session: m.to }); }
  W.waiting.alice = [];
  if (o.arrive) arrive8(o.arrive, rt, sid, people);
  if (o.v === 'noproj') t.projects = [];
  // a call of alice's error-pages waits at the gate for dana, who is offline since 11:40; bob was asked too (the view's gates)
  W.gates = o.st === 'offline' ? { alice: [{ id: 'q1', session: 'error-pages', text: 'Bash: git push origin error-pages', at: now() - 2 * MIN, deadline: HM('14:25'), approvers: [{ name: 'bob', online: true }, { name: 'dana', online: false, since: HM('11:40') }] }] } : {};
  if (o.st === 'approve') W.waiting.alice.push({ kind: 'approval', id: 'w1', session: 'refund-emails', from: 'dana/refund-emails', text: 'git push origin refund-emails', at: now() - 2 * MIN });
  if (o.st === 'asks') W.waiting.alice.push({ kind: 'question', id: 'w2', session: 'rate-limits', from: 'alice/rate-limits', text: 'dana wants the limit at 20 calls for refunds. Shall I do that?', at: now() - 2 * MIN });
  if (o.st === 'held') { W.messages.push({ id: 'm8', dir: 'received', from: 'eli/faster-ci', to: 'alice/error-pages', body: 'I moved the error texts to src/text.rs. Can you use the new names?', at: HM('14:02'), stage: 'held', from_session: 'faster-ci', to_session: 'error-pages' }); W.waiting.alice.push({ kind: 'held', id: 'm8', session: 'error-pages', from: 'eli/faster-ci', text: 'I moved the error texts to src/text.rs. Can you use the new names?', at: HM('14:02') }); }
}

// the whole file after turn i as the host's Huddle sends it (live.rs whole_shape): the lines of the stub's whole file
// (what /api/diff gives with whole), each said with the turn that wrote it, K turns back, or as from before
const wholeOf = (T, i, k, path) => {
  const d = T[i].d[k], kept = d.filter(l => l.t !== '-' && l.t !== '~'), first = kept[0]?.n || 1;
  const head = path.endsWith('retry.rs') ? RETRY_HEAD : T.slice(0, i).flatMap(q => (q.d[k] || []).filter(l => l.t !== '-' && l.t !== '~').map(l => l.s)).filter((x, j, a) => a.indexOf(x) === j && !kept.some(l => l.s === x));
  const pre = head.slice(-(first - 1)).map((s0, j, a) => ({ n: first - a.length + j, t: ' ', s: s0 })).filter(l => l.n > 0);
  const every = [...pre, ...kept], hot = every.filter(l => l.t === '+').map(l => l.n);
  const all = every.filter(l => hot.length ? hot.some(n => Math.abs(n - l.n) <= 6) : l.n <= 20).slice(0, 80); if (!all.length) return undefined;
  const back = w => { for (let j = i - 1; j >= Math.max(0, i - 8); j--) if ((T[j].d[k] || []).some(l => l.t === '+' && l.s.trim() === w)) return i - j; return 0; };
  const one = l => { const ind = Math.min(48, (l.s.match(/^\s*/)[0].replace(/\t/g, '    ')).length), len = Math.min(160, l.s.trim().length), b = l.t === '+' ? 0 : l.s.trim() ? back(l.s.trim()) : 0;
    return l.t === '+' ? `+${ind}.${len}` : b ? `^${b}.${ind}.${len}` : `=${ind}.${len}`; };
  return all.flatMap((l, j) => j === 0 || l.n !== all[j - 1].n + 1 ? [...(j ? ['~'] : []), `@${l.n}`, one(l)] : [one(l)]).join(' ');
};
// the shape of a change as the host's Huddle sends it (live.rs shape_of_diff): sign, indent and length of each line
// as the guest's Huddle keeps it (live.rs shape_of_diff): each part starts with where it starts in the file (@OLD.NEW)
const shapeOf = ls => ls.slice(0, 60).flatMap((l, i, a) => { const one = l.t === '~' ? '~' : `${l.t === '+' ? '+' : l.t === '-' ? '-' : '='}${Math.min(48, (l.s.match(/^\s*/)[0].replace(/\t/g, '    ')).length)}.${Math.min(160, l.s.trim().length)}`; return (i === 0 || a[i - 1].t === '~') && l.t !== '~' && l.n ? [`@${l.n}.${l.n}`, one] : [one]; }).join(' ') || undefined;
// design3's ?p9=arrive: bob joins retry-timeouts at 14:20 while alice drives; carol came at 10:12 (her question went in
// as a suggestion alice sent) and drove at 13:05.
// how: 'shared' (the six turns came from alice's computer), 'getting' (asked, none came yet), 'none' (alice shares only
// from when it went live: only the running turn)
function arrive8(how, rt, sid, people) {
  const TT = [['alice', '09:04', 'Send an event to the customer\u2019s server when a charge succeeds.', 'Each successful charge now sends one event.', [0, 4]], ['alice', '09:40', 'Keep the address in the config, not in the code.', 'The address is read from the config file.', [1]], ['carol', '10:12', 'Why do we not retry a 404?', 'A 404 means the address does not exist. Trying again gives the same answer.', []], ['alice', '11:30', 'Try three times when a call times out.', 'It waits 2 seconds, then 4 seconds.', [0, 2]], ['carol', '13:05', 'Write these rules down in the docs.', 'The rules are in docs/webhooks.md.', [3]], ['alice', '14:02', 'Make 409 final, and add a test that fails without the change.', '', [0, 2]]];
  const FL = ['src/webhook/client.rs', 'src/config.rs', 'tests/webhook.rs', 'docs/webhooks.md', 'src/routes/charge.rs'];
  // a change of a few lines, its shape made from numbers only (indent, length), different for each turn and file
  const shp = (i, f) => Array.from({ length: 3 + (i + f) % 4 }, (_, j) => `${j === 1 && (i + f) % 3 === 0 ? '-' : '+'}${4 * ((i * 7 + j * 3 + f) % 3)}.${14 + (i * 11 + j * 7 + f * 5) % 40}`).join(' ');
  const turns = TT.map(([by, at, q, said, fs], i) => ({ turn: { id: 100 + i, session: sid, source: by === 'alice' || i === 2 ? 'host' : 'guest', by: by === 'alice' || i === 2 ? null : by, suggested_by: i === 2 ? by : null, started_at: HM(at), ended_at: i < 5 ? HM(TT[i + 1][1]) - 60000 : null, how: i < 5 ? 'done' : null, prompt: q, reply: said, lines: 'remote', snap_ms: null, hidden_files: 0, more_files: 0, more_tools: 0 },
    tools: [], requests: [], files: fs.map(f => ({ path: FL[f], added: 2 + (i + f) % 4, removed: (i + f) % 3 === 0 ? 1 : 0, shape: shp(i, f) })) }));
  const L = turns.at(-1).turn, join = HM('14:20');
  rt.turnBy = turns.map(t => ({ source: t.turn.source, by: t.turn.by, suggested_by: t.turn.suggested_by, files: t.files.length })); rt.start = HM('09:04'); rt.text = L.prompt; rt.turns = TT.map(x => HM(x[1])); rt.acts = rt.turns; rt.files = FL;
  rt.guests = [{ name: 'carol', at: HM('10:12') }, { name: 'bob', at: join }]; rt.drivers = [[HM('13:05'), 'carol'], [HM('14:02'), null]];
  const state = { shared: null, getting: 'getting', none: 'from-now' }[how];
  const notes = { getting: 'Getting the earlier turns from alice\u2019s computer.', 'from-now': 'alice shares this session only from when it went live: earlier turns are not sent.' };
  W.detail[sid] = P => P === 'bob' ? { session: sid, role: 'guest', turns: how === 'shared' ? turns : [], older_turns: 0, ...(state ? { earlier_state: state, earlier: notes[state] } : {}) } : { session: sid, role: 'host', turns, older_turns: 0 };
  rt.liveFor = c => {
    const P = me(c), role = P === 'alice' ? 'host' : people.includes(P) ? 'guest' : null; if (!role) return null;
    const info = { session: sid, label: sid, repo: 'acme/payments', agent: 'claude-code', host: 'alice', machine: 'alice-laptop', folder: '~/code/payments', mode: 'default', driver: 'alice', version: 1, people: people.map(p => ({ name: p, connected: true })), running: { turn: 'L6', at: L.started_at }, pending: 0, state: 'working' };
    const items = [{ seq: 1, at: join, event: { e: 'info', info } }, { seq: 2, at: L.started_at, event: { e: 'turn_started', turn: 'L6', at: L.started_at, by: null, source: 'host', text: L.prompt } }];
    return { k: 'live', s: sid, role, acting: role === 'host', bound: role === 'host', ended: false, lost: false, label: sid, info, items, earlier: 0 };
  };
}

/* ---------------- helpers on the world ---------------- */
const team = c => c.team && W.teams[c.team];
const me = c => c.person;
const person = (t, n) => t.people.find(p => p.name === n);
const active = p => p.machines.filter(m => !m.removed);
const online = p => active(p).some(m => m.online);
function change() { for (const x of Object.values(W.comps)) for (const s of x.streams) s.write(JSON.stringify({ k: 'view' }) + '\n'); pushLive(); }
function confirmFor(c, apply, said) {
  if (W.noWindow) { const t = hex().slice(0, 16), code = code4(); c.confirms.set(t, { code, state: 'unavailable', apply: () => {}, said: 'Huddle could not open its window: this computer has no desktop session to show it in.' }); return { confirm: { code, ticket: t, secs: 120 } }; }
  const t = hex().slice(0, 16), code = code4(); c.confirms.set(t, { code, state: 'pending', apply, said }); return { confirm: { code, ticket: t, secs: 120 } };
}
function restart(c, after) {
  // As web.rs: the page first asks by `id` (which spends nothing) for the answer, then sends the code
  const code = hex(), id = hex(), answer = hex(); c.resume.set(code, answer); c.resumeIds.set(id, answer); c.down = true;
  for (const s of c.streams) { s.write(JSON.stringify({ k: 'restart', code, id, answer }) + '\n'); s.end(); } c.streams.clear();
  setTimeout(() => { c.tokens.clear(); c.down = false; after && after(); change(); }, 1500);
  return { code, id, answer };
}
const said = s => ({ said: s });
/* GET /api/hosting with nothing hosted, joined, halted or left over */
const HOSTING0 = () => ({ cursor: 0, rows: [], hosted: [], hostable: [], joined: null, halts: [], leftovers: [], pages_open: 1, windows: { ok: true, why: null, open: false, left: 3, free_at: null } });
const refused = (text, kind, more) => ({ error: text, refusal: { kind, ...(more || {}) } });
const no = text => ({ error: text });
function liveMsg(c, s) {
  if (s.liveFor) return s.liveFor(c);
  const P = me(c), role = s.person === P ? 'host' : s.guests.some(g => g.name === P && !g.left) ? 'guest' : null;
  if (!role || !s.live) return null;
  const drv = s.drivers.length ? s.drivers[s.drivers.length - 1][1] || s.person : s.person;
  const info = { session: s.id, label: s.label, repo: s.repo, agent: s.agent, host: s.person, machine: s.machine, folder: s.folder, mode: 'default', driver: drv, version: 1, people: [s.person, ...s.guests.filter(g => !g.left).map(g => g.name)].map(n => ({ name: n, connected: true })), running: null, pending: 0, state: 'idle' };
  return { k: 'live', s: s.id, role, acting: role === 'host', bound: role === 'host', ended: false, lost: false, label: s.label, info, items: [{ seq: 1, at: s.start, event: { e: 'info', info } }], earlier: 0 };
}
function pushLive() { for (const c of Object.values(W.comps)) for (const st of c.streams) for (const s of W.sessions) { const m = liveMsg(c, s); if (m) st.write(JSON.stringify(m) + '\n'); } }
const shared = (t, a, b) => t.projects.filter(p => !p.archived && p.people.includes(a) && p.people.includes(b));
const keyOf = n => (PR.KEYS[n] || '').replace(' ', '').toLowerCase() || crypto.createHash('sha256').update(n).digest('hex').slice(0, 8);

/* ---------------- GET routes ---------------- */
// GET /api/team (lifecycle.rs), with the relay work's fields (team.relay, relay_choices, relay_address) unless noRelayChoice
function teamNow(c) {
  const t = team(c), live = t ? t.people.filter(p => online(p) || active(p).length) : [];
  return { team: t ? { name: t.name, people: live.length, computers: live.reduce((a, p) => a + active(p).length, 0), others: live.some(p => p.name !== me(c)), relay: t.relay || { kind: 'unset' } } : null,
    me: c.person || c.suggest, machine: c.machine, default_name: c.suggest, version: '0.1.0', relay_choices: W.noRelayChoice ? undefined : ['here', 'own', 'none'], relay_address: W.noRelayChoice ? undefined : '192.168.1.20', window: W.noWindow ? { ok: false, why: 'This computer has no screen for Huddle\u2019s window: no desktop session is running.' } : { ok: true, why: null } };
}
// GET /api/people (actions.rs page_people)
function peopleNow(c) {
  const t = team(c), cmp = W.compared[me(c)] || new Set();
  return { team: t.name, me: me(c), machine: c.machine, people: t.people.map(p => {
    const act = active(p), ok = act.filter(m => cmp.has(m.name)).length;
    const keys = p.name === me(c) ? 'you' : !ok ? 'unverified' : ok === act.length ? 'verified' : 'changed';
    return { person: p.name, me: p.name === me(c), removed: !act.length, joined: p.joined, let_in_by: p.by, online: online(p), keys: act.length ? keys : null,
      computers: p.machines.map(m => ({ machine: m.name, key: keyOf(m.name), me: m.port === c.port, active: !m.removed, removed_at: m.removed, joined: m.joined, let_in_by: m.by ? { person: m.by.split('/')[0], machine: m.by.split('/')[1] } : null,
        online: m.online && !m.removed, link: m.online ? m.link : null, rtt_ms: m.online ? 24 : null, last_seen: m.online ? now() : m.seen, compared: p.name === me(c) ? null : cmp.has(m.name) })) };
  }) };
}
// GET /api/view (web.rs), the day's sessions with the strands of those this person is in
function view(c, q) {
  const t = team(c), P = me(c), since = +q.since || midnight(now());
  const projects = t ? t.projects.filter(p => !p.archived && p.people.includes(P)) : [];
  const may = (n, pr) => W.grants.filter(g => g.grantee === n && g.project === pr && g.expires_at > now()).map(g => ({ right: g.right, words: g.right === 'drive' ? 'can drive' : g.right === 'approve' ? 'can approve' : 'can watch in full', grantor: g.grantor, grantee: g.grantee, grant: g.id, session: g.session, until: g.expires_at, mine: g.grantor === P }));
  const vis = W.sessions.filter(s => (projects.some(p => p.name === s.project) || s.person === P) && (s.end == null || s.end >= since));
  const bucket = Math.max(60000, Math.round((now() - since) / 96));
  const sv = s => {
    const inIt = s.person === P || s.guests.some(g => g.name === P);
    const role = s.person === P ? (s.guests.length ? 'host' : 'own') : s.guests.some(g => g.name === P) ? 'guest' : null;
    const act = {}; for (const a of s.acts) if (a <= now()) { const i = Math.floor((a - s.start) / bucket); act[i] = (act[i] || 0) + 1; }
    return { id: s.id, label: s.label, person: s.person, machine: s.machine, agent: s.agent, repo: s.repo, branch: 'main', projects: s.project ? [s.project] : [], role, mine: s.person === P, start: s.start, end: s.end, last_at: s.end || now(), online: s.online, live: s.live,
      line: s.text ? { kind: s.lineKind ? (inIt ? 'prompt' : s.lineKind) : 'status', text: s.text } : null, bucket_ms: bucket, activity: Object.entries(act).map(([i, n]) => [+i, n]), files: s.files, also_changing: s.also || s.overlaps.map(o => o.file), overlaps: s.overlaps, messages: W.messages.filter(m => m.from_session === s.id || m.to_session === s.id).length,
      strand: inIt ? { drivers: s.drivers, marks: s.guests.flatMap(g => [{ at: g.at, kind: 'joined', person: g.name }, ...(g.left ? [{ at: g.left, kind: 'left', person: g.name }] : [])]), turns: s.turns.map((a, i) => ({ id: i + 1, source: 'host', by: null, suggested_by: null, at: a, end: a + 4 * MIN, how: 'done', lines: 'counted', files: 1, added: 3, removed: 1, tools: 4, failed: 0, ...(s.turnBy?.[i] || {}) })), older_turns: 0 } : undefined };
  };
  const v = { person: P, machine: c.machine, now: now(), since, until: now(), keep_days: 30,
    projects: projects.map(p => ({ id: p.name, name: p.name, repos: p.repos, mine: true, live_others: W.sessions.filter(s => s.project === p.name && s.live && s.person !== P).length,
      people: p.people.map(n => ({ name: n, me: n === P, online: t && person(t, n) ? online(person(t, n)) : true, machines: [], may: may(n, p.name) })) })),
    sessions: vis.map(sv), earlier: (W.earlier || []).filter(e => e.start >= since - 7 * DAY), messages: W.messages.filter(m => m.at >= since), waiting: W.waiting[P] || [], gates: (W.gates || {})[P] || [] };
  if (q.session && W.detail?.[q.session]) v.detail = W.detail[q.session](P);
  else if (q.session) { const s = W.sessions.find(x => x.id === q.session); if (s) v.detail = { session: s.id, role: s.person === P ? 'host' : 'guest', turns: [], older_turns: 0 }; }
  return { team: t ? t.name : null, view: v, live: vis.filter(s => s.live && (s.person === P || s.guests.some(g => g.name === P))).map(s => ({ session: s.id, role: s.person === P ? 'host' : 'guest' })), ready: W.ready || {} };
}
// GET /api/team/days: NEW (docs/page-api.md)
function days(c) {
  const t = team(c), P = me(c), from = midnight(now(), 13) - DAY;
  // someone taken out keeps the days from before, held to this computer's own projects (src/daemon/web/days.rs)
  const gone = n => { const q = person(t, n); return q && q.machines.length && q.machines.every(m => m.removed) ? Math.max(...q.machines.map(m => m.removed)) : null; };
  const ok = h => h.person === P || shared(t, P, h.person).some(p => p.name === h.project) || (gone(h.person) != null && h.start < gone(h.person) && t.projects.some(p => p.name === h.project && p.people.includes(P)));
  return { now: now(), from: Math.max(from, t.since), keep_days: 14, cut: false, sessions: W.hist.filter(h => ok(h) && h.end >= from).map((h, i) => ({ id: 'h' + i, person: h.person, machine: h.person + '-laptop', agent: 'claude-code', label: 'work-' + i, start: h.start, end: h.end, last_at: h.end, project: h.project, together: h.person === P ? [] : h.together })) };
}
// GET /api/sum: what a day or a week of a project came to (src/daemon/web/sum.rs, docs/page-api.md), made from the
// same history as days(): one stretch per session, a beat every five minutes, a few files, no requests or messages.
function sum(c, q) {
  const t = team(c), P = me(c), mine = p => !p.archived && p.people.includes(P);
  let prs, kind = q.project ? 'project' : q.person ? 'person' : 'all';
  if (q.project) { const pr = t.projects.find(p => p.name === q.project);
    if (!pr) return no(`There is no project called ${q.project} in your team.`);
    if (!pr.people.includes(P)) return no(`You are not in ${pr.name}: only its people see what it came to.`); prs = [pr]; }
  else if (q.person) { if (!person(t, q.person)) return no(`There is nobody called ${q.person} in your team.`);
    prs = t.projects.filter(p => mine(p) && p.people.includes(q.person));
    if (!prs.length && q.person !== P) return no(`You and ${q.person} share no project, so this computer holds nothing of what ${q.person} did.`); }
  else prs = t.projects.filter(mine);
  const from = +q.from, to = +q.to, STEP = 5 * MIN, FILES = ['src/auth/session.rs', 'src/routes/login.rs', 'README.md', `src/${BAD}.rs`];
  if (!(to > from) || to - from > 32 * DAY) return no('A summary covers a day, a week or up to 32 days, from its start to its end.');
  const block = pr => {
    const hs = W.hist.filter(h => h.project === pr.name && h.end > from && h.start < Math.min(to, now()));
    const sessions = hs.map((h, i) => { const a = Math.max(h.start, from), b = Math.min(h.end, to), beats = [];
      for (let x = a - a % STEP, k = 0; x < b; x += STEP, k++) beats.push([x, 1 + (k * 7 + i) % 9]);
      const f = FILES[i % 4];
      return { id: 'h' + i, person: h.person, machine: h.person + '-laptop', here: h.person === P, label: 'work-' + i, agent: 'claude-code', repo: pr.repos[0] || null,
        text: h.person === P ? 'Make the login keep its session across restarts.' : null, kept_here: h.person === P, first: a, last: b, started: h.start >= from, ended: h.end <= to,
        next: null, busy_ms: b - a, stretches: [[a, b]], prompts: 1 + i % 4, tools: 6 + i % 11, by_class: { edit: 3, read: 2, shell: 1 + i % 3 }, commands: { cargo: 1 + i % 3 },
        edited: [[f, 3 + i]], changes: [0, 1, 2].map(k => [a + (k + 1) * 10 * MIN, h.person, f]).filter(x => x[0] < b), beats, with: [] }; });
    const files = FILES.map((f, i) => { const ch = sessions.flatMap(s => s.changes).filter(x => x[2] === f), by = {};
      for (const [, w] of ch) by[w] = (by[w] || 0) + 1; return { file: f, repo: pr.repos[0] || '', by, total: ch.length, at: ch.map(([at, w]) => [at, w]).sort((x, y) => x[0] - y[0]) }; }).filter(f => f.total);
    return { repos: pr.repos, sessions, files, files_changed: files.length, overlaps: [], asked: [], messages: [] }; };
  const projects = Object.fromEntries(prs.map(p => [p.name, block(p)]));
  const names = [...new Set(prs.flatMap(p => p.people))]; if (!names.length) names.push(P);
  const people = names.sort().map(n => ({ person: n, me: n === P, computers: [{ machine: n + '-laptop', here: n === P, online: true, last_seen: now(), heard_until: now(), known_from: now() - 14 * DAY, log_full: false }] }));
  const out = { scope: { kind, project: q.project || null, person: q.person || null }, from, to, now: now(), step: STEP, quiet: 15 * MIN, kept_from: now() - 14 * DAY, keep_days: 14,
    overlap_minutes: 120, cut: null, known: { max_events: 50000, capture_here: true, messages_kept: true, record_here: true }, people, projects };
  return kind === 'project' ? { ...out, ...projects[prs[0].name], project: prs[0].name } : out;
}
function agentsNow(c) {
  const since = now() - 14 * DAY;
  return { agents: c.agents.list.map(a => ({ id: a.id, name: a.name, hint: '', connected: a.state !== 'found', finished: a.state === 'connected', problems: a.state === 'unfinished' ? [{ what: 'No Codex session has reached Huddle yet', detail: 'Codex has Huddle\u2019s entries, but runs hooks only once they are trusted.', todo: 'If you have run Codex, type /hooks there and trust Huddle\u2019s two entries' }] : [], sessions: a.sessions.filter(x => x >= since), spans: (a.spans || a.sessions.map(x => ({ start: x, last: x + 40 * MIN, ended: true, turns: [] }))).filter(x => x.last >= since), connected_at: a.connected_at || null, last_hook: a.last_hook || (a.sessions.length ? Math.max(...a.sessions) : null) })),
    not_found: c.agents.missing, service: c.service, since };
}
function health(c, peer) {
  if (W.checks) return W.checks(c, peer);
  const sec = (title, checks) => ({ title, checks: checks.map(([state, what, detail, todo]) => ({ state, what, detail, todo: todo || null })) });
  const bad = c.health === 'problems';
  const s = [
    sec('Huddle on this computer', [['ok', 'Huddle runs', 'Version 0.1.0, started at 08:02.'], ['ok', 'It starts when you log in', 'A systemd user service.'], ['ok', 'Windows can open here', 'zenity was found.']]),
    sec('Agents', [bad ? ['problem', 'Claude Code lost Huddle\u2019s hooks', `Something rewrote ~/.claude/settings.json at 11:02. ${BAD}`, 'Connect Claude Code again'] : ['ok', 'Claude Code has Huddle\u2019s tools and hooks', '~/.claude/settings.json and ~/.claude.json.'], ['problem', 'Codex runs no hooks yet', 'No Codex session has reached Huddle.', 'Type /hooks in Codex and trust Huddle\u2019s two entries'], ['ok', 'The approval gate is written', 'In Claude Code and Codex.']]),
    sec('The team', [['ok', 'In acme as alice', 'Five people, six computers.'], ['ok', 'The record of approvals checks out', 'Every row is signed and in order.']]),
    sec('The network', [['ok', 'bob-mbp answers', 'Directly, in 24 ms.'], ['ok', 'carol-linux answers', 'Through relay.acme.dev, in 61 ms.'], ['unknown', 'dana-desktop did not answer', 'It is offline, so this could not be checked.'], ...(peer ? [['ok', `${peer}\u2019s computers answer`, 'Directly.']] : [])]),
  ];
  return { at: now(), sections: s, report: `Huddle report\n${new Date(now()).toISOString()}\n` + s.map(x => x.title + '\n' + x.checks.map(k => `  ${k.state}: ${k.what}`).join('\n')).join('\n'), repairs: bad ? [{ id: 'agents', agents: ['claude'], window: true }] : [] };
}
/* GET /api/access: what was given and got, each teammate with whether a right can be given now, the sessions here */
function access(c, only) {
  const t = team(c), P = me(c), cfg = c.settings, def = cfg['inbound.default'] || 'hold';
  const st = g => g.ended_at ? 'revoked' : g.expires_at > now() ? 'live' : 'expired';
  const grants = W.grants.filter(g => (g.grantor === P || g.grantee === P) && (!only || g.grantor === only || g.grantee === only)).map(g => ({ id: g.id, grantor: g.grantor, grantee: g.grantee, right: g.right, project: g.project, session: g.session, label: g.session, machine: g.session ? c.machine : null, to: [], issued_at: g.issued_at, expires_at: g.expires_at, state: st(g), mine: g.grantor === P, watching: [], given: g.grantor === P, got: g.grantee === P, live: st(g) === 'live', ended_at: g.ended_at || (st(g) === 'expired' ? g.expires_at : null), ended_by: g.ended_by || null }));
  const people = t.people.filter(p => p.name !== P && active(p).length && (!only || p.name === only)).map(p => { const pr = shared(t, P, p.name).map(x => x.name), words = active(p).every(m => W.compared[P]?.has(m.name)) ? 'verified' : active(p).some(m => W.compared[P]?.has(m.name)) ? 'changed' : 'unverified';
    const why = words === 'changed' ? { kind: 'words', words: `${p.name} has a computer that came after you compared words. Compare words with ${p.name} again first.` } : words !== 'verified' ? { kind: 'words', words: `Compare words with ${p.name} first: a right goes only to someone whose words you compared.` } : !pr.length ? { kind: 'project', words: `You and ${p.name} are in no project together. A right is over sessions in a project you share.` } : null;
    return { person: p.name, words, projects: pr, can_give: !why, why_not: why, inbound: c.people_inbound[p.name] || def, inbound_own: p.name in c.people_inbound, held: 0, held_since: null }; });
  const sessions = W.sessions.filter(s => s.person === P && s.machine === c.machine).slice(0, 40).map(s => ({ id: s.id, label: s.label || '', name: s.label || 'Claude Code ' + String(s.id).slice(-4), agent: s.agent || 'claude-code', repo: s.repo || null, projects: s.project ? [s.project] : [], start: s.start || now() - 3600e3, end: s.end || null, last_at: s.end || now(), live: !!s.live, line: s.text || null }));
  return { now: now(), me: P, machine: c.machine, team: t.name, max_hours: cfg['grants.max_hours'] || 8, max_hours_cap: 168, live_given: grants.filter(g => g.given && g.live).length, max_live: 64,
    windows: { ok: !W.noWindow, why: W.noWindow ? 'no display is named' : null, open: false, left: 3, free_at: null }, inbound_default: def, grants, people, sessions };
}
function get(c, url, q) {
  const t = team(c), P = me(c);
  switch (url) {
    case '/api/team': return teamNow(c);
    case '/api/people': return t ? peopleNow(c) : no('This computer is in no team yet.');
    case '/api/people/words': { const p = person(t, q.person); if (!p) return no('No one of that name.'); return { person: p.name, words: WORDS, digest: 'ab'.repeat(32), status: peopleNow(c).people.find(x => x.person === p.name).keys, mine: active(person(t, P)).map(m => `${m.name} (${keyOf(m.name)})`), theirs: active(p).map(m => `${m.name} (${keyOf(m.name)})`), legacy: false }; }
    case '/api/team/days': return t ? days(c) : no('This computer is in no team yet.');
    case '/api/sum': return t ? sum(c, q) : no('This computer is in no team yet.');
    case '/api/rights': return W.grants.filter(g => (g.grantor === P || g.grantee === P) && !g.ended_at).map(g => ({ id: g.id, grantor: g.grantor, grantee: g.grantee, right: g.right, project: g.project, session: g.session, label: g.session, machine: null, to: [], issued_at: g.issued_at, expires_at: g.expires_at, state: g.expires_at > now() ? 'live' : 'expired', mine: g.grantor === P, watching: [] }));
    case '/api/settings': { const v = { ...c.settings }; for (const [n, x] of Object.entries(c.people_inbound)) v['inbound.people.' + n] = x; return { values: v, defaults: {}, restart: ['lan', 'port', 'debug_log', 'tray'], pending_restart: [], warning: null, menu_bar: false, file: '~/.config/huddle/config.toml' }; }
    case '/api/agents/files': { const F = { claude: ['updated ~/.claude/settings.json', 'updated ~/.claude.json'], codex: ['updated ~/.codex/config.toml', 'updated ~/.codex/hooks.json'], gemini: ['updated ~/.gemini/settings.json'] }; return { files: Object.fromEntries(c.agents.list.filter(a => a.state === 'found').map(a => [a.id, F[a.id] || ['updated ~/.' + a.id + '/config']])) }; }
    case '/api/agents': return agentsNow(c);
    // as folder.rs: the folder as this computer names it, and the repository its remote names (none for a plain folder)
    case '/api/folders/check': { const f = String(q.folder || '').trim(); if (!f) return no('Type a folder.'); const r = c.ran.find(x => x.folder === f); return { path: f, repo: r ? r.repo : null }; }
    case '/api/folders': return { off: c.folders_off, sessions_ran_in: c.ran.map(r => r.folder), odd: [], ran: c.ran };
    case '/api/history': return c.history;
    case '/api/health': return health(c, q.peer);
    // while it checks: twelve steps over the 3 s, as the daemon counts them (Huddle, the relay, each computer, each agent, the rest)
    case '/api/health/progress': { if (!c.healthSince) return {}; const Q = ['is Huddle running here?', 'can this computer reach relay.acme.dev?', 'can this computer reach bob-mbp?', 'can this computer reach bob-studio?', 'can this computer reach carol-linux?', 'can this computer reach eli-laptop?', 'can this computer reach dana-desktop?', 'does Claude Code have Huddle?', 'does Codex have Huddle?', 'have the agents reached Huddle?', 'can Huddle\u2019s window open here?', 'is Huddle\u2019s folder in order?'], done = Math.min(11, Math.floor((Date.now() - c.healthSince) / 250)); return { done, all: 12, now: Q[done] }; }
    case '/api/projects': return { projects: t.projects.filter(p => !p.archived && p.people.includes(P)).map(p => ({ id: p.name, name: p.name, repos: p.repos, people: Object.fromEntries(p.people.map(n => [n, active(person(t, n) || { machines: [] }).map(m => m.name)])), admins: p.admins, owner: p.owner, mine: true, left_out: p.left_out, keys: {} })), repos_seen_here: ['acme/payments', 'acme/billing', 'acme/web', `acme/${BAD}`] };
    case '/api/gate': return { on: c.gate_here, policies: (t?.gate || []).map(g => ({ project: g.project, name: g.project, rules: g.rules, approvers: g.approvers, wait_secs: g.wait_secs, hash: 'x' })), spec: null, settings: [] };
    case '/api/approvals': return { inbound: [], outbound: [] };
    case '/api/record': return { v: 1, kind: 'huddle-approval-record', machine: 'ab'.repeat(32), person: P, exported_at: now(), team: null, rows: [], head: null };
    case '/api/record/rows': return { count: W.recordCount || 112, since: now() - 50 * DAY, from: now() - 7 * DAY, cut: false, hours: recHours(), rows: W.record.map((r, i) => ({ agent: 'claude-code', id: 'r' + i, repo: 'acme/payments', asked_here: r.person === P, note: null, ...r })) };
    // rights and checks (src/daemon/web/rights.rs, docs/page-api.md "Rights and checks")
    case '/api/access': return t ? access(c, q.person) : no('This computer is in no team yet.');
    case '/api/keys': return { machine: c.machine, machine_key: 'cd'.repeat(32), team: t?.name || null, team_key: t ? 'ef'.repeat(32) : null, serve: t ? 'huddle relay serve --team ' + 'ef'.repeat(32) : null };
    case '/api/reach': { if (!t) return no('This computer is in no team yet.'); const p = person(t, q.person); if (!p) return no(`No one called ${q.person} is in ${t.name}.`); return { person: p.name, asked: q.person, at: now(), took_ms: 2400, machines: active(p).map((m, i) => i === 0 ? { machine: m.name, reached: true, link: 'direct', rtt_ms: 24, waited_ms: 310, was_online: true, last_seen: now(), said: 'Answered, directly.' } : { machine: m.name, reached: false, link: null, rtt_ms: null, waited_ms: 10000, was_online: false, last_seen: now() - 3 * 3600e3, said: 'No answer in 10 seconds. It may be asleep, off, or on a network yours cannot reach without a relay.' }) }; }
    case '/api/report': { const text = health(c).report; return { at: now(), text, lines: text.split('\n').length, bytes: text.length, removed: [{ what: 'home folder', count: 4 }, { what: 'account name', count: 2 }], file: 'huddle-doctor.txt', holds: ['the checks: Huddle\u2019s version, the network and how teammates\u2019 computers are reached, the agents connected, sessions, Huddle\u2019s window', 'the names of the team, its people and their computers, and the addresses teammates reach this computer at'] }; }
    case '/api/projects/loosens': { const g = (t?.gate || []).find(x => x.project === q.project); if (!g || (!q.repo && q.end !== '1')) return { window: false, lines: [] }; return { window: true, lines: [q.end === '1' ? `End project ${q.project}. Its rules before an agent acts go: in its repositories, ${g.rules.join(', ')} waited for someone to say yes. Your sessions there run their tool calls without asking anyone.` : `Take ${q.repo} out of project ${q.project}. The project\u2019s rules stop counting there: ${g.rules.join(', ')} waited for someone to say yes. Your sessions in it run their tool calls without asking anyone.`, 'Rules others in it set on their own computers stop counting there too.'] }; }
    case '/api/licence': return { text: fs.readFileSync(path.join(WEB, 'OFL.txt'), 'utf8') };
    case '/api/view': return view(c, q);
    case '/api/diff': { const d = W.diffs?.[`${q.session}|${q.turn}|${q.path}`]; if (!d) return no('That turn is not kept here.'); if (!q.whole || q.whole === '0') return d;
      // the whole file as the daemon gives it (history.rs turn_diff): every line after the turn, its added ones marked. The stub keeps no
      // files: the lines before the change are the prototype's own (retry.rs, lines 36 to 40), or what an earlier turn showed of the file
      const kept = d.lines.filter(l => l.t !== '-' && l.t !== '~'), first = kept[0]?.n || 1, head = q.path.endsWith('retry.rs') ? RETRY_HEAD : (W.firstLines?.[`${q.session}|${q.path}`] || []).filter(x => !kept.some(l => l.s === x));
      const pre = head.slice(-(first - 1)).map((s0, i, a) => ({ n: first - a.length + i, t: ' ', s: s0 })).filter(l => l.n > 0);
      return { lines: [...pre, ...kept.map(l => ({ n: l.n, t: l.t, s: l.s }))], cut: false }; }
    // sessions that are not live (docs/page-api.md): what a scenario put in W.hosting[person] and W.follow[person]
    case '/api/hosting': return { ...HOSTING0(), ...(W.hosting?.[P] || {}) };
    case '/api/follow': return W.follow?.[P]?.[q.session] || { error: `${q.person} has not let you watch this session in full, or no longer does.`, why: 'no-grant' };
    case '/api/confirm': { const x = c.confirms.get(q.ticket); if (!x) return { state: 'refused', message: 'The window is closed.' }; return x.state === 'pending' ? { state: 'pending', message: '' } : { state: x.state, message: x.said }; }
  }
  return null;
}

/* ---------------- POST routes ---------------- */
// POST /api/team/<what> (lifecycle.rs)
function teamPost(c, what, b) {
  const t = team(c);
  const holds = text => { const tm = Object.values(W.teams).find(x => x.link === text); if (tm) return { kind: 'link', team: tm.name, computers: Math.min(3, tm.people.reduce((a, p) => a + active(p).length, 0)), own_relay: !!tm.relay?.url };
    if (Object.values(W.teams).some(x => (x.old || []).includes(text))) return refused('this team link was replaced; ask for the new one', 'old');
    if (/^[a-z]+(-[a-z]+){3}$/.test(text)) return { kind: 'words' };
    return refused('that is not a Huddle invite', 'bad'); };
  const here = () => teamNow(c).team;
  switch (what) {
    case 'start': {
      if (c.team) return no(`already in team '${c.team}'`);
      if (!/^[a-z0-9][a-z0-9-]{0,31}$/i.test(b.name || '')) return no('a team name needs letters or digits');
      const p = b.person || c.suggest;
      return { team: b.name, person: p, machine: c.machine, restart: restart(c, () => { W.teams[b.name] = { name: b.name, since: now(), link: W.protoLink || 'hd1-' + hex() + hex(), relay: b.relay || { kind: 'unset' }, people: [{ name: p, joined: now(), by: null, machines: [{ ...mach(c.machine, now(), null), port: c.port }] }], projects: [], gate: [] }; c.team = b.name; c.person = p; W.compared[p] = new Set(); }) };
    }
    case 'read': { const r = holds(String(b.link || '').trim()); return r.error ? r : { ...r, here: here() }; }
    // four words read at the computer that made them: nobody made them here (no answer), used, or which team and whose
    case 'peek': { const text = String(b.link || '').trim(), w = W.words[text];
      if (!w || W.offline) return refused("couldn't reach the machine that made the invite (is it online?)", 'unanswered');
      if (w.used) return refused('this invite was already used; ask for a new one', 'used');
      // as Huddle: whose own computers they are for, and that person's place in the order people joined (their colour)
      const ps = [...(W.teams[w.team]?.people || [])].sort((a, b) => (a.joined || 0) - (b.joined || 0) || (a.name < b.name ? -1 : 1)), rank = ps.findIndex(p => p.name === w.person);
      return { team: w.team, person: w.kind === 'me' ? w.person : null, rank: w.kind === 'me' && rank >= 0 ? rank : null }; }
    case 'join': {
      const text = String(b.link || '').trim(), r = holds(text); if (r.error) return r;
      const w = r.kind === 'words' ? W.words[text] : null;
      if (r.kind === 'words' && (!w || w.used)) return refused('this invite was already used; ask for a new one', 'unanswered');
      const tm = w ? W.teams[w.team] : W.teams[r.team];
      if (c.team && !b.leave) return refused(`already in team '${c.team}'`, 'other');
      if (W.offline) return refused("couldn't reach any machine on the link", w ? 'unanswered' : 'offline');
      const p = b.person || c.suggest;
      if (!/[a-z0-9]/i.test(p)) return refused('a name needs letters or digits', 'name');
      if (w && w.kind === 'me' && p !== w.person) return refused(`this invite is for ${w.person}'s own machines`, 'theirs', { person: w.person });
      if (!(w && w.kind === 'me') && tm.people.some(x => x.name === p)) return refused(`'${p}' is already in this team; join with another name (--as)`, 'taken');
      const host = Object.values(W.comps).find(x => x.team === tm.name && x.port !== c.port);
      return { team: tm.name, person: p, machine: c.machine, left: null, restart: restart(c, () => {
        if (w) w.used = true;
        if (b.machine && /[a-z0-9]/i.test(b.machine)) c.machine = String(b.machine).trim();
        const mm = { ...mach(c.machine, now(), host ? `${host.person}/${host.machine}` : null), port: c.port };
        if (w && w.kind === 'me') person(tm, p).machines.push(mm);
        else tm.people.push({ name: p, joined: now(), by: host ? host.person : tm.people[0].name, machines: [mm] });
        c.team = tm.name; c.person = p; W.compared[p] = W.compared[p] || new Set();
      }) };
    }
    case 'leave': {
      if (!b.force && !t.people.some(p => p.name !== me(c) && online(p))) return no('no teammate is online to hear that you left; leave anyway with --force');
      return { said: `Left ${t.name}.`, restart: restart(c, () => { const p = person(t, me(c)); p.machines = p.machines.filter(m => m.port !== c.port); c.team = null; c.person = null; }) };
    }
    case 'link': if (b.new) { t.old = [...(t.old || []), t.link]; t.link = 'hd1-' + hex() + hex(); change(); } return { team: t.name, link: t.link, line: `huddle join ${t.link}` };
    case 'words': {
      if (b.me) return confirmFor(c, () => { const words = four(); W.words[words] = { kind: 'me', team: t.name, person: me(c) }; c.inviteMe = words; }, 'The words are maple-river-cloud-seven. Type them on your other computer within 24 hours.');
      const words = four(); W.words[words] = { kind: 'words', team: t.name }; return { kind: 'words', words, link: words, hours: b.hours || 24 };
    }
  }
  return null;
}
function post(c, url, b) {
  const t = team(c), P = me(c);
  switch (url) {
    case '/api/people/remove': {
      const [n, m] = String(b.who).split('/'), p = person(t, n); if (!p) return no('No one of that name.');
      return confirmFor(c, () => {
        if (m) { const x = p.machines.find(y => y.name === m); if (x) { x.removed = now(); x.online = false; } }
        else { p.machines.forEach(x => { x.removed = now(); x.online = false; }); t.projects.forEach(pr => { pr.people = pr.people.filter(y => y !== n); }); }
        change(); }, 'Done. The team link changed too: Invite someone shows the new one.');
    }
    case '/api/people/compare': return confirmFor(c, () => { for (const m of active(person(t, b.person))) W.compared[P].add(m.name); change(); }, `Compared. ${b.person}\u2019s computers count as checked here.`);
    case '/api/people/forget': { for (const m of person(t, b.person).machines) W.compared[P].delete(m.name); change(); return said('Forgotten.'); }
    case '/api/rights/give': return confirmFor(c, () => { W.grants.push({ id: 'g' + (W.seq++), grantor: P, grantee: b.to, right: b.right, project: b.project || 'payments-api', session: b.session || null, issued_at: now(), expires_at: now() + b.minutes * MIN }); change(); }, `Given to ${b.to}.`);
    case '/api/rights/take': { const hit = W.grants.filter(g => !g.ended_at && g.expires_at > now() && (g.grantor === P || g.grantee === P) && (b.grant ? g.id === b.grant : b.to ? g.grantor === P && g.grantee === b.to : b.all)); for (const g of hit) { g.ended_at = now(); g.ended_by = P; } change(); return { said: hit.length ? 'Taken back.' : 'Nothing to take back: it had already ended.', taken: hit.map(g => ({ id: g.id, right: g.right, grantor: g.grantor, grantee: g.grantee, late: [], would_have_ended: g.expires_at })) }; }
    case '/api/settings': {
      const k = Object.keys(b.changes)[0], v = b.changes[k], s = c.settings;
      const raise = k === 'inbound.default' || k.startsWith('inbound.people.') ? v === 'accept' : ['share_paths', 'share_unmanaged', 'activity.capture', 'lan'].includes(k) ? !!v : k === 'grants.max_hours' ? v > s['grants.max_hours'] : false;
      const apply = () => { if (k.startsWith('inbound.people.')) c.people_inbound[k.slice(15)] = v; else s[k] = v; };
      if (raise) return confirmFor(c, apply, 'Saved.');
      if (['lan', 'port', 'debug_log', 'tray'].includes(k)) { apply(); return { said: ['Saved. Huddle starts again to use it.'], restart: restart(c) }; }
      apply(); return { said: ['Saved.'] };
    }
    case '/api/agents': {
      const out = {};
      if (b.disconnect?.length || b.service === false) { for (const a of c.agents.list) if (b.disconnect?.includes(a.id)) a.state = 'found'; if (b.service === false) c.service = false; out.said = ['Done.']; }
      // what the window lists, as the daemon's dry run gives it: the files each agent's connecting changes, and its notes
      const FILES = { claude: ['~/.claude/settings.json', '~/.claude.json'], codex: ['~/.codex/config.toml'], gemini: ['~/.gemini/settings.json'], opencode: ['~/.config/opencode/opencode.json'] };
      if (b.connect?.length) out.will = { changes: c.agents.list.filter(a => b.connect.includes(a.id)).map(a => ({ agent: a.name, files: FILES[a.id] || [] })), notes: b.connect.includes('gemini') ? ['Gemini CLI only runs Huddle in trusted folders (`/permissions trust`).'] : b.connect.includes('codex') ? ['Codex asks once to trust Huddle\'s hooks: choose "Trust all and continue".'] : [] };
      if (b.connect?.length || b.service === true) Object.assign(out, confirmFor(c, () => { for (const a of c.agents.list) if (b.connect.includes(a.id)) a.state = a.id === 'codex' ? 'unfinished' : 'connected'; if (b.service) c.service = true; }, 'Connected.'));
      return out;
    }
    case '/api/agents/take-off': return { said: ['Huddle came out of Claude Code and Codex.'], stopping: true, next: 'Huddle\u2019s app entry and its login service go now, and Huddle stops here, so this page closes. Your team stays on this computer: setting Huddle up again brings it back as it was.' };
    case '/api/folders': {
      if (b.off) { c.folders_off.push(b.folder); return { said: `Sessions in ${b.folder} stay off the network.`, restart: restart(c) }; }
      return confirmFor(c, () => { c.folders_off = c.folders_off.filter(f => f !== b.folder); restart(c); }, 'Huddle starts again.');
    }
    case '/api/relay': return confirmFor(c, () => { t.relay = b.relay || (b.url ? { kind: 'own', url: b.url } : { kind: 'none' }); restart(c); }, 'Huddle starts again with the new relay.');
    case '/api/relay/test': return c.relayTest === 'ok' && !/fail|bad/.test(b.url) ? { ok: true, answered: true, serves: true, ms: 38, said: 'It answered, and it serves your team.' } : { ok: false, said: `Nothing answered at ${b.url} on port 443.` };
    case '/api/sessions/new': return confirmFor(c, () => { const id = 's' + (W.seq++); const repo = (c.ran.find(r => r.folder === b.folder) || {}).repo || 'acme/payments', pj = (t.projects.find(p => p.repos.includes(repo)) || { name: 'payments-api' }).name; W.sessions.push(ses(id, path.basename(b.folder) + '-' + id, P, c.machine, pj, now(), null, { live: true, folder: b.folder, repo, text: 'Started live from the page.' })); change(); }, 'Started. People in the project can join.');
    case '/api/history/clear': c.history = { ...c.history, sessions: 0, turns: 0, messages: 0, db_bytes: 0, snapshot_bytes: 0, oldest: null }; return { said: 'Deleted what was kept.', history: c.history };
    case '/api/health/repair': if (b.repairs.includes('agents')) return confirmFor(c, () => { c.health = 'fine'; }, 'Put back.'); return { said: 'The agents\u2019 settings were as they should be.' };
    case '/api/projects/create': {
      if (t.projects.some(p => p.name === b.name)) return no('There is a project of that name.');
      t.projects.push({ name: b.name, owner: P, admins: [P], people: [P], repos: b.repos, left_out: [] }); change();
      const out = { said: `Project ${b.name} is made. Only you are in it.`, project: b.name };
      if (b.people?.length) Object.assign(out, confirmFor(c, () => { t.projects.find(p => p.name === b.name).people.push(...b.people); change(); }, 'Added.'));
      return out;
    }
    case '/api/projects/change': {
      const pr = t.projects.find(p => p.name === b.project); if (!pr) return no('No such project.');
      const out = {};
      if (b.remove?.length || b.remove_repos?.length || b.remove_admins?.length || b.archive) { pr.people = pr.people.filter(n => !(b.remove || []).includes(n)); pr.repos = pr.repos.filter(r => !(b.remove_repos || []).includes(r)); pr.admins = pr.admins.filter(n => !(b.remove_admins || []).includes(n)); if (b.archive) pr.archived = true; change(); out.said = b.archive ? `${pr.name} ended.` : 'Taken out.'; }
      if (b.add?.length || b.add_repos?.length || b.add_admins?.length) Object.assign(out, confirmFor(c, () => { for (const n of b.add || []) { if (!pr.people.includes(n)) pr.people.push(n); pr.left_out = pr.left_out.filter(x => !x.startsWith(n + '/')); } pr.repos.push(...(b.add_repos || [])); pr.admins.push(...(b.add_admins || [])); change(); }, 'Added.'));
      return Object.keys(out).length ? out : no('Nothing to change.');
    }
    case '/api/gate/set': {
      const g = t.gate.find(x => x.project === b.project), keep = g && g.rules.every(r => b.rules.includes(r)) && (g.approvers.length ? b.approvers.length && b.approvers.every(a => g.approvers.includes(a)) : !b.approvers.length);
      const apply = () => { t.gate = t.gate.filter(x => x.project !== b.project).concat([{ project: b.project, rules: b.rules, approvers: b.approvers, wait_secs: b.wait_secs || 300 }]); change(); };
      if (!g || keep) { apply(); return { said: 'The agents\u2019 settings were as they should be.', gate: get(c, '/api/gate', {}) }; }
      return confirmFor(c, apply, 'The rules are set.');
    }
    case '/api/gate/clear': return confirmFor(c, () => { t.gate = t.gate.filter(x => x.project !== b.project); }, 'No rules now.');
    case '/api/gate/off': return confirmFor(c, () => { c.gate_here = false; }, 'The gate is off on this computer.');
    case '/api/gate/on': c.gate_here = true; return { said: 'The gate is on.', gate: get(c, '/api/gate', {}) };
    case '/api/approvals/refuse': W.waiting[P] = (W.waiting[P] || []).filter(w => w.id !== b.request); change(); return said(`Refused. ${b.note ? 'Your note went with it.' : ''}`.trim());
    case '/api/record/check': { const ok = Array.isArray(b.copy?.rows); return { report: { ok, rows: ok ? b.copy.rows.length : 0, failures: ok ? [] : [{ check: 'not a record', detail: `Huddle could not read it as a record of approvals. ${BAD}` }], warnings: [], counts: ok ? { requests: new Set(b.copy.rows.map(r => r.request)).size, allowed: new Set(b.copy.rows.map(r => r.request)).size, refused: 0, timed_out: 0 } : {} }, signers: ok ? ['dana-desktop', 'bob-mbp'] : [], held_to_this_team: true, person: b.copy?.person || '', machine: 'abcd1234', machine_name: PR.PPL.find(x => x.n === b.copy?.person)?.pcs[0]?.n || null, exported_at: b.copy?.exported_at || null }; } // as actions.rs page_record_check
    case '/api/grant': return confirmFor(c, () => { W.grants.push({ id: 'g' + (W.seq++), grantor: P, grantee: b.to, right: b.right, project: b.project, session: b.session || null, issued_at: now(), expires_at: now() + b.minutes * MIN }); change(); }, `Given to ${b.to}.`);
    case '/api/view-act': {
      const a = b.action;
      if (a.act === 'revoke') { W.grants = W.grants.filter(g => g.id !== a.grant); change(); return said('Taken back.'); }
      if (a.act === 'held') { W.waiting[P] = (W.waiting[P] || []).filter(w => w.id !== a.id); const m = W.messages.find(x => x.id === a.id); if (m) m.stage = a.pass ? 'given' : 'refused'; change(); return said(a.pass ? 'Passed on to your agent.' : 'Refused. The sender is told it was not passed on.'); }
      if (a.act === 'approval') return confirmFor(c, () => { W.waiting[P] = (W.waiting[P] || []).filter(w => w.id !== a.id); change(); }, 'Approved.');
      return said('Done.');
    }
    case '/api/host': return confirmFor(c, () => {}, 'You host it. Teammates you let watch it in full can join it now.');
    case '/api/host/pass': return confirmFor(c, () => {}, `${b.person} drives it now.`);
    case '/api/resume': return confirmFor(c, () => {}, 'It runs tool calls again: the halt is cleared.');
    case '/api/host/copy': return { text: `[a suggestion from a teammate]\n${b.code}`, session: '', label: '' };
    case '/api/host/end': return said('You no longer host it. Whoever had joined it is told.');
    case '/api/host/drop': return said('Dropped; its sender is told.');
    case '/api/host/take': return said('You drive it again.');
    case '/api/leftover/end': return said('Claude Code has ended.');
    case '/api/follow/stop': return said('You no longer follow it.');
    case '/api/guest/suggest': return { row: { id: 1, at: now(), kind: b.role === 'drive' ? 'prompt' : 'suggestion', session: '', person: P, code: hex(), text: b.text, state: 'sent', note: '' } };
    case '/api/guest/leave': return said('You left.');
    case '/api/join': {
      const s = W.sessions.find(x => (x.label === b.session || x.id === b.session) && x.person === b.host);
      if (!s) return no('No such session.');
      const ok = W.grants.some(g => g.grantor === b.host && g.grantee === P && g.right === 'watch-full' && g.expires_at > now());
      if (!ok) return { joined: { joined: false, why: `${b.host} has not let you watch in full` } };
      if (!s.guests.some(g => g.name === P)) s.guests.push({ name: P, at: now() });
      change(); return { joined: { joined: true } };
    }
    case '/api/act': {
      const a = b.action; if (a.act === 'leave') { const s = W.sessions.find(x => x.id === b.session); const g = s?.guests.find(x => x.name === P); if (g) g.left = now(); change(); return said('You left.'); }
      return said('Done.');
    }
    case '/api/start': case '/api/bind': return no('Nothing to do here in the stub.');
  }
  return null;
}

/* ---------------- the server ---------------- */
function serve(port) {
  const srv = http.createServer((req, res) => {
    const c = W.comps[port], u = new URL(req.url, 'http://127.0.0.1'), q = Object.fromEntries(u.searchParams);
    const send = (status, type, body, extra = {}) => { res.writeHead(status, { 'content-type': type, 'content-security-policy': csp(extra.nonce), 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY' }); res.end(body); };
    const json = o => send(200, 'application/json', JSON.stringify(o));
    let body = ''; req.on('data', d => { body += d; if (body.length > 65536) req.destroy(); });
    req.on('end', () => {
      try {
        if (u.pathname.startsWith('/__')) { // the harness's own controls
          const b = body ? JSON.parse(body) : {};
          if (u.pathname === '/__confirm') { for (const x of Object.values(W.comps)) for (const [, v] of x.confirms) if (v.code === b.code && v.state === 'pending') { v.state = 'confirmed'; v.apply(); change(); return json({ ok: true }); } return json({ ok: false }); }
          if (u.pathname === '/__world' && req.method === 'POST') { AT = b.at || null; scenario(b.scenario, b.ports, b); if (b.set) Object.assign(W, b.set); if (b.health) W.comps[b.ports[0]].health = b.health; if (b.relayTest) W.comps[b.ports[0]].relayTest = b.relayTest; if (b.agents) for (const c2 of Object.values(W.comps)) c2.agents = agentsFor(b.agents); return json({ ok: true }); }
          if (u.pathname === '/__world') return json({ teams: W.teams, sessions: W.sessions, grants: W.grants });
          if (u.pathname === '/__stop') { c.down = true; for (const s of c.streams) s.end(); c.streams.clear(); return json({ ok: true }); }
          if (u.pathname === '/__start') { c.down = false; return json({ ok: true }); }
        }
        if (u.pathname === '/open') { // what /claim does: a page with a nonce, a key and the boot data
          const tok = hex(), nonce = hex(), key = hex(); c.tokens.add(tok);
          const boot = JSON.stringify({ token: tok, me: c.person, machine: c.machine, join: null }).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
          const html = fs.readFileSync(path.join(WEB, 'page.html'), 'utf8').split('{{NONCE}}').join(nonce).split('{{KEY}}').join(key).split('{{BOOT}}').join(boot);
          return send(200, 'text/html; charset=utf-8', html, { nonce });
        }
        const a = u.pathname.match(/^\/a\/([0-9a-f]{32})\/([\w.]+)$/);
        if (a && ASSETS[a[2]]) return send(200, ASSETS[a[2]], fs.readFileSync(path.join(WEB, a[2])));
        if (a && /^icon-[0-3]\.svg$/.test(a[2])) return send(200, 'image/svg+xml', icon(+a[2][5])); // as foryou.rs: the tab's icon
        if (c.down) return req.socket.destroy(); // a stopped Huddle does not answer at all: no 503 from someone else
        if (u.pathname === '/resume') { const b = JSON.parse(body || '{}'); if (b.id && !b.code) { if (!c.resumeIds.has(b.id)) { res.writeHead(403); return res.end(); } return json({ answer: c.resumeIds.get(b.id) }); } if (!c.resume.has(b.code)) { res.writeHead(403); return res.end(); } const answer = c.resume.get(b.code); c.resume.delete(b.code); const tok = hex(); c.tokens.add(tok); return json({ token: tok, answer, me: c.person, machine: c.machine }); }
        const tok = req.headers['x-huddle-token'];
        if (!tok || !c.tokens.has(tok)) { res.writeHead(403, { 'content-security-policy': csp() }); return res.end(); } // as web.rs: every answer carries the policy
        if (req.method === 'POST' && (req.headers['content-type'] !== 'application/json' || req.headers.origin !== `http://127.0.0.1:${port}`)) { res.writeHead(403); return res.end(); }
        if (u.pathname === '/events') {
          res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' }); res.write(JSON.stringify({ k: 'hello' }) + '\n');
          c.streams.add(res); for (const s of W.sessions) { const m = liveMsg(c, s); if (m) res.write(JSON.stringify(m) + '\n'); }
          res.on('close', () => c.streams.delete(res)); return;
        }
        const r = req.method === 'POST' ? (u.pathname.startsWith('/api/team/') && u.pathname !== '/api/team/days' ? teamPost(c, u.pathname.slice(10), JSON.parse(body || '{}')) : post(c, u.pathname, JSON.parse(body || '{}'))) : get(c, u.pathname, q);
        if (r == null) { res.writeHead(404); return res.end(); }
        // checking again takes a moment, as the daemon's checks do (it reaches teammates' computers): the page shows it checking
        if (u.pathname === '/api/health' && (c.healthAsked = (c.healthAsked || 0) + 1) > 1) { c.healthSince = Date.now(); return setTimeout(() => { c.healthSince = null; json(r); }, 3000); }
        return json(r);
      } catch (e) { console.error(e); res.writeHead(500); res.end(); }
    });
  });
  srv.listen(port, '127.0.0.1');
  return srv;
}
module.exports = { serve, scenario, world: () => W };
if (require.main === module) {
  const ports = process.argv.slice(3).map(Number).filter(Boolean);
  const ps = ports.length ? ports : [47801, 47802];
  scenario(process.argv[2] || 'team', ps); ps.forEach(serve);
  console.log('stub on', ps.map(p => `http://127.0.0.1:${p}/open`).join(' '));
}

module.exports.inner={get,post,teamPost,liveMsg,change,W:()=>W,setAt:x=>{AT=x},ses,mach};
return module.exports;
})();
