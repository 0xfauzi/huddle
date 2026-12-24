'use strict';
/* Sample data, in the shapes the daemon gives (src/daemon/web/write.rs in the messages lane, /api/view). The team and
   the project are the approved pictures' (acme, payments-api); every name, time and text is sample data. */
{
const T=(h,m=0)=>{const d=new Date();d.setHours(h,m,0,0);return d.getTime()};
const NOW=T(14,20);
/* GET /api/write/to: the agent sessions this person can write to */
const TO={me:'alice',sessions:[
 {address:'alice/error-pages',person:'alice',machine:'alice-laptop',name:'error-pages',agent:'claude-code',repo:'acme/payments',live:true,mine:true},
 {address:'alice/retry-timeouts',person:'alice',machine:'alice-laptop',name:'retry-timeouts',agent:'claude-code',repo:'acme/payments',live:true,mine:true},
 {address:'bob/cache-warmup',person:'bob',machine:'bob-mbp',name:'cache-warmup',agent:'claude-code',repo:'acme/payments',live:true,mine:false},
 {address:'carol/webhook-docs',person:'carol',machine:'carol-air',name:'webhook-docs',agent:'gemini',repo:'acme/payments-docs',live:true,mine:false},
 {address:'dana/refund-emails',person:'dana',machine:'dana-desktop',name:'refund-emails',agent:'codex',repo:'acme/payments',live:false,mine:false},
 {address:'eli/faster-ci',person:'eli',machine:'eli-laptop',name:'faster-ci',agent:'claude-code',repo:'acme/payments',live:true,mine:false},
 /* outside payments-api */
 {address:'bob/ledger-export',person:'bob',machine:'bob-mbp',name:'ledger-export',agent:'claude-code',repo:'acme/ledger',live:true,mine:false},
 {address:'carol/search-ranking',person:'carol',machine:'carol-air',name:'search-ranking',agent:'claude-code',repo:'acme/storefront',live:true,mine:false},
 {address:'eli/dns-cutover',person:'eli',machine:'eli-laptop',name:'dns-cutover',agent:'codex',repo:'acme/infra',live:true,mine:false}]};
/* POST /api/write/check: what would happen at each (will: now, pause, inbox, held, waits, offline, refused) */
const WILL={
 'alice/error-pages':{will:'now'},'alice/retry-timeouts':{will:'now'},'bob/cache-warmup':{will:'now'},
 'carol/webhook-docs':{will:'inbox'},'dana/refund-emails':{will:'offline',machine:'dana-desktop',since:T(11,40)},
 'eli/faster-ci':{will:'held',nofiles:true,machine:'eli-laptop'},'bob/ledger-export':{will:'now'},'carol/search-ranking':{will:'now'},'eli/dns-cutover':{will:'held',nofiles:true,machine:'eli-laptop'}};
/* held for alice: the messages of /api/view waiting with kind 'held' */
const HELD=[
 {id:'m1',from:'dana/refund-emails',agent:'codex',to:'retry-timeouts',at:T(10,5),text:'The refund emails now read the retry limit from src/config.rs. Please keep the key name max_retries.'},
 {id:'m2',from:'dana/refund-emails',agent:'codex',to:'retry-timeouts',at:T(11,32),text:'I moved the refund queue to its own worker. Nothing for you to change; this is so you know.'},
 {id:'m3',from:'bob/cache-warmup',agent:'claude-code',to:'error-pages',at:T(12,41),text:'The warmup now asks for /errors/404 every minute. If you rename that page, tell me the new path.'},
 {id:'m4',from:'carol/webhook-docs',agent:'gemini',to:'retry-timeouts',at:T(13,50),text:'docs/webhooks.md says a call is tried three times. Is it five now, after your change?'}];
const TEXT='CI is red on main since 14:05: the payments migration test fails. Do not push to main until I write again; work on a branch.';
const FILES=[{name:'retry-limits.md',size:3210},{name:'timeouts.toml',size:842}];
/* every session alice can reach on a busy afternoon: twenty, one with a very long name */
const MANY=[['alice','error-pages','claude-code','acme/payments'],['alice','retry-timeouts','claude-code','acme/payments'],['alice','rate-limits-v2','codex','acme/payments'],
 ['bob','cache-warmup','claude-code','acme/payments'],['bob','ledger-export','claude-code','acme/ledger'],['bob','ledger-export-backfill-for-the-november-statements','codex','acme/ledger'],['bob','pg-upgrade','claude-code','acme/infra'],
 ['carol','webhook-docs','gemini','acme/payments-docs'],['carol','search-ranking','claude-code','acme/storefront'],['carol','storefront-copy','claude-code','acme/storefront'],['carol','sitemap','gemini','acme/storefront'],
 ['dana','refund-emails','codex','acme/payments'],['dana','refund-queue','codex','acme/payments'],['dana','chargeback-export','codex','acme/ledger'],
 ['eli','faster-ci','claude-code','acme/payments'],['eli','dns-cutover','codex','acme/infra'],['eli','runner-images','claude-code','acme/infra'],['eli','flaky-tests','claude-code','acme/payments'],['eli','cost-report','codex','acme/infra'],['eli','oncall-notes','claude-code','acme/infra']]
 .map(([p,n,a,r])=>({address:p+'/'+n,person:p,machine:{alice:'alice-laptop',bob:'bob-mbp',carol:'carol-air',dana:'dana-desktop',eli:'eli-laptop'}[p],name:n,agent:a,repo:r,live:p!=='dana',mine:p==='alice'}));
const MANYWILL=Object.fromEntries(MANY.map(s=>[s.address,s.person==='dana'?{will:'offline',machine:'dana-desktop',since:T(11,40)}:s.person==='eli'?{will:'held',machine:'eli-laptop'}:s.agent==='gemini'?{will:'inbox'}:s.name==='pg-upgrade'?{will:'waits'}:{will:'now'}]));
HUD.sample={T,NOW,TO,WILL,HELD,TEXT,FILES,MANY,MANYWILL,
 /* a message that asked to be shown on alice's screen, and one written to alice herself */
 SHOWN:{id:'m7',from:'bob/terminal',at:T(14,12),text:'Can you look at cache-warmup before 15:00? It asks the payments database for every key every 2 seconds, and I cannot tell whether retry-timeouts needs that.',notify:true},
 ASKED:{id:'m8',from:'bob/cache-warmup',agent:'claude-code',at:T(14,16),text:'May I raise the Redis client to 5.2? retry-timeouts pins 4.x in Cargo.toml, and 5.2 fixes the reconnect bug I keep hitting.',notify:true},
 /* sessions of today's payments-api day, for the backdrop: [id, person, name, status, agent line, start, end, braid] */
 DAY:[
  ['rl','alice','rate-limits','Limit each customer to ten calls a second.','Claude Code on your computer',T(9,10),T(12,58)],
  ['ep','alice','error-pages','Say what went wrong, in plain words.','Claude Code on your computer',T(10,30),null],
  ['rt','alice','retry-timeouts','Make 409 final, and add a test that fails without the change.','Claude Code on your computer, bob drives',T(9,4),null,'bob'],
  ['cw','bob','cache-warmup','Warm the cache before the morning peak.','Claude Code on bob\u2019s computer',T(11,10),null],
  ['wd','carol','webhook-docs','Write the retry rules down in the docs.','Gemini CLI on carol\u2019s computer',T(12,2),null],
  ['re','dana','refund-emails','Changed mod.rs, config.rs and refund.rs','Codex on dana\u2019s computer, away since 11:40',T(8,40),T(11,40),null,'away'],
  ['fc','eli','faster-ci','Changed ci.yml and Cargo.toml','Claude Code on eli\u2019s computer',T(9,30),null]]};
}
