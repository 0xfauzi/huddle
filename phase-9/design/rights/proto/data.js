'use strict';
/* Sample data, in the shapes Huddle's routes answer (docs/page-api.md on the rights lane: GET /api/access, /api/team,
   /api/reach, /api/report, /api/keys, /api/projects, POST /api/record/check). Names, times and keys are made up.
   "Now" is Tuesday 22 Dec 2026, 14:20 (core.js). */
{
const T=(d,h,m=0,mo=11)=>new Date(2026,mo,d,h,m,0,0).getTime();
const D={};HUD.sample=D;
D.now=T(22,14,20);
/* GET /api/team, the people (shortened): who is here, their computers, words compared */
D.people=[
 {name:'alice',me:true,joined:T(2,9,0,10),online:true,computers:[{name:'alice-laptop',here:true,online:true},{name:'alice-studio',online:false,last_seen:T(22,9,12)}]},
 {name:'bob',joined:T(4,10,0,10),online:true,let_in_by:'alice',computers:[{name:'bob-mbp',online:true,compared:true,via:'direct'},{name:'bob-studio',online:true,compared:false,via:'relay',joined:T(22,13,50),let_in_by:{machine:'bob-mbp'}}]},
 {name:'carol',joined:T(14,11,0,10),online:true,let_in_by:'bob',computers:[{name:'carol-linux',online:true,compared:true,via:'relay'}]},
 {name:'dana',joined:T(21,11,0,10),online:false,last_seen:T(22,11,40),let_in_by:'alice',computers:[{name:'dana-desktop',online:false,compared:true,last_seen:T(22,11,40)}]},
 {name:'eli',joined:T(12,15,0),online:true,let_in_by:'alice',computers:[{name:'eli-laptop',online:true,compared:true,via:'direct'}]},
 {name:'frank',joined:T(22,9,30),online:true,let_in_by:'dana',computers:[{name:'frank-thinkpad',online:true,compared:false,via:'direct'}]}];
/* GET /api/access */
const g=(id,grantor,grantee,right,project,label,iss,exp,state,o={})=>({id,right,grantor,grantee,given:grantor==='alice',got:grantee==='alice',project,
 session:label?'s-'+label:null,label,machine:label?(grantor==='alice'?'alice-laptop':o.machine||null):null,to:o.to||[],issued_at:iss,expires_at:exp,state,live:state==='live',
 ended_at:state==='live'?null:(o.ended??exp),ended_by:o.by||null,mine:grantor==='alice',watching:o.watching||[]});
D.access={now:D.now,me:'alice',machine:'alice-laptop',team:'acme',max_hours:8,max_hours_cap:168,live_given:4,max_live:64,
 windows:{ok:true,why:null,open:false,left:3,free_at:null},inbound_default:'hold',
 grants:[
 g('G1','alice','bob','drive','payments-api','retry-timeouts',T(22,13,25),T(22,17,0),'live',{to:['bob-mbp (4c1e 77a0)'],watching:[{machine:'bob-mbp',since:T(22,13,25)}]}),
 g('G2','alice','bob','watch-full','payments-api',null,T(22,9,40),T(22,17,40),'live',{to:['bob-mbp (4c1e 77a0)']}),
 g('G3','alice','carol','watch-full','payments-api','retry-timeouts',T(22,10,12),T(22,14,32),'live',{to:['carol-linux (9d03 1b6e)'],watching:[{machine:'carol-linux',since:T(22,10,12)}]}),
 g('G8','alice','dana','watch-full','payments-api','error-pages',T(22,11,0),T(22,18,0),'live',{to:['dana-desktop (e81a 02c4)']}),
 g('G4','alice','dana','approve','payments-api',null,T(22,9,0),T(22,13,0),'expired'),
 g('G5','alice','eli','watch-full','payments-api','error-pages',T(22,11,5),T(22,15,5),'revoked',{ended:T(22,11,50),by:'alice'}),
 g('G6','dana','alice','approve','payments-api','refund-emails',T(22,10,0),T(22,16,0),'live',{machine:'dana-desktop',to:['alice-laptop (4f2a 91c0)']}),
 g('G7','eli','alice','watch-full','payments-api','faster-ci',T(22,11,50),T(22,15,50),'live',{machine:'eli-laptop',to:['alice-laptop (4f2a 91c0)']}),
 g('G9','carol','alice','drive','payments-api','ledger-export',T(22,9,10),T(22,11,10),'revoked',{machine:'carol-linux',ended:T(22,10,35),by:'carol'})],
 people:[
 {person:'bob',words:'changed',projects:['payments-api','storefront'],can_give:false,why_not:{kind:'words',words:'bob has a computer that came after you compared words. Compare words with bob again first.'},inbound:'hold',inbound_own:false,held:0,held_since:null},
 {person:'carol',words:'verified',projects:['payments-api'],can_give:true,why_not:null,inbound:'hold',inbound_own:false,held:0,held_since:null},
 {person:'dana',words:'verified',projects:['payments-api','infra-tools'],can_give:true,why_not:null,inbound:'hold',inbound_own:false,held:1,held_since:T(22,10,5)},
 {person:'eli',words:'verified',projects:['payments-api'],can_give:true,why_not:null,inbound:'accept',inbound_own:true,held:0,held_since:null},
 {person:'frank',words:'unverified',projects:['infra-tools'],can_give:false,why_not:{kind:'words',words:'Compare words with frank first: a right goes only to someone whose words you compared.'},inbound:'hold',inbound_own:false,held:0,held_since:null}],
 sessions:[
 {id:'s-retry-timeouts',label:'retry-timeouts',name:'retry-timeouts',agent:'claude-code',repo:'acme/payments',projects:['payments-api'],start:T(22,9,4),end:null,last_at:T(22,14,18),live:true,line:'Make 409 final, and add a test that fails without the change.'},
 {id:'s-error-pages',label:'error-pages',name:'error-pages',agent:'claude-code',repo:'acme/payments',projects:['payments-api'],start:T(22,10,30),end:null,last_at:T(22,14,12),live:true,line:'Say what went wrong, in plain words.'},
 {id:'s-rate-limits',label:'rate-limits',name:'rate-limits',agent:'claude-code',repo:'acme/payments',projects:['payments-api'],start:T(22,11,0),end:T(22,12,30),last_at:T(22,12,30),live:false,line:null},
 {id:'s-search-facets',label:'search-facets',name:'search-facets',agent:'codex',repo:'acme/storefront',projects:['storefront'],start:T(22,13,0),end:null,last_at:T(22,14,1),live:true,line:null}]};
/* messages from a person's agents to yours today (GET /api/view messages, their stage here) */
D.msgs={bob:[{at:T(22,10,41),stage:'passed'},{at:T(22,12,58),stage:'passed'},{at:T(22,13,47),stage:'passed'}],dana:[{at:T(22,10,5),stage:'held'}],eli:[{at:T(22,12,2),stage:'delivered'}],carol:[]};
/* GET /api/reach?person= */
D.reach={bob:{person:'bob',at:T(22,14,20),took_ms:2210,machines:[
  {machine:'bob-mbp',reached:true,link:'direct',rtt_ms:38,waited_ms:41,was_online:true,last_seen:null,said:'Answered, directly.'},
  {machine:'bob-studio',reached:true,link:'relay',rtt_ms:142,waited_ms:2210,was_online:true,last_seen:null,said:'Answered, through the relay.'}]},
 dana:{person:'dana',at:T(22,14,20),took_ms:10000,machines:[
  {machine:'dana-desktop',reached:false,link:null,rtt_ms:null,waited_ms:10000,was_online:false,last_seen:T(22,11,40),said:'No answer in 10 seconds. It may be asleep, off, or on a network yours cannot reach without a relay.'}]}};
/* GET /api/keys */
D.keys={machine:'alice-laptop',machine_key:'4f2a91c0e3b7d6a85c1f09e2b4d7a3c6e8f1b2d4a6c8e0f2a4b6c8d0e2f4a6b8',team:'acme',team_key:'b7e19d04c2a8f6e3d1c5b9a7e2f4d6c8a0b2e4f6a8c0d2e4f6a8b0c2d4e6f8a0',
 serve:'huddle relay serve --team b7e19d04c2a8f6e3d1c5b9a7e2f4d6c8a0b2e4f6a8c0d2e4f6a8b0c2d4e6f8a0'};
/* the network, as Less often draws it (GET /api/team machines: how each is reached) */
D.net=[['bob-mbp','bob','directly'],['eli-laptop','eli','directly'],['bob-studio','bob','through the relay'],['carol-linux','carol','through the relay'],['dana-desktop','dana','offline']];
/* GET /api/projects: payments-api */
D.project={id:'p1',name:'payments-api',owner:'alice',mine:true,admins:['alice','bob'],people:['alice','bob','carol','dana','eli'],waiting:[{person:'bob',machine:'bob-studio'}],repos:['acme/payments','acme/payments-docs'],gate:{rules:['writes'],approvers:['dana','bob'],wait_s:300}};
/* GET /api/projects/loosens: what ending it or taking a repository out drops (the window's own words) */
D.loosens={end:['End project payments-api. Its rules before an agent acts go: in its repositories (acme/payments and acme/payments-docs), changes and commands waited for dana or bob to say yes. Your sessions there run their tool calls without asking anyone.','Rules others in it set on their own computers stop counting there too.'],
 repo:['Take acme/payments-docs out of project payments-api. The project\u2019s rules stop counting there: changes and commands waited for dana or bob to say yes. Your sessions in it run their tool calls without asking anyone.','Rules others in it set on their own computers stop counting there too.']};
/* POST /api/record/check, and the rows of the file the page read (one count a day: requests answered that day) */
D.check={file:'carol-approvals-21-dec.huddle',person:'carol',machine_name:'carol-linux',exported_at:T(21,17,44),from:T(3,9,12,10),to:T(21,17,40),
 report:{ok:true,rows:212,failures:[],warnings:[],counts:{requests:84,allowed:71,refused:9,timed_out:4,no_approver:0,withdrawn:0,ran:71,ran_changed:0,ran_after_deny:0,ungated:0,gate_off_periods:0,guest_turns:6,driver_changes:2},team:['5c3e91d0','a1b2']},
 held_to_this_team:true,
 days:[0,2,3,0,0,4,1,2,3,1,0,0,2,4,3,2,1,0,0,1,3,2,4,2,0,0,3,1,2,5,3,1,0,0,2,3,1,2,4,0,0,1,2,3,2,4,1,0,0],
 bad:{seq:97,day:21,at:T(24,15,8,10),detail:'its hash does not match its columns: the row was changed',who:'carol',what:'an answer from bob, yes, to git push origin refunds'}};
/* GET /api/report: the file as it will be saved (real lines of `huddle doctor --report`), what was taken out first */
D.report={at:T(22,14,21),file:'huddle-doctor.txt',removed:[{what:'your home folder',count:3},{what:'your account\u2019s name',count:1}],
 holds:['the checks: Huddle\u2019s version, the network and how teammates\u2019 computers are reached, the agents connected, sessions, Huddle\u2019s window','the names of the team, its people and their computers, and the addresses teammates reach this computer at'],
 text:`huddle doctor, 14:21:07 2026-12-22: checks only; nothing was started, set up or repaired; this report is written to a file

Huddle
  -        version: huddle 0.1.0 on macOS 15.2 aarch64
  -        program: ~/Applications/Huddle.app/Contents/MacOS/huddle
  ok       daemon: running, and it answers
  ok       daemon version: 0.1.0 (the same as this command)
  ok       login service: installed: the daemon starts at login

Network
  ok       relay: the team's own, https://relay.acme.dev, answered in 38 ms
  -        address lookup: none on public servers: teammates are found through the team's relay, the addresses teammates pass on, and this network
  -        direct addresses: teammates reach this computer at 192.168.1.24:51820
  ok       local-network discovery: on
  -        team: acme (this machine: alice/alice-laptop, id 4f2a91c0e3); 8 other machine(s)
  unknown  dana/dana-desktop: did not answer; last seen 11:40

Agents
  ok       Claude Code: 2.1.354, hooks and MCP entry in place
  PROBLEM  Codex: 0.179.0, hooks not trusted yet: no Codex session reached Huddle since 16 Dec
           -> in Codex, type /hooks and trust Huddle's two entries
  -        not found here: Command Code, Grok CLI, Cursor, ZCode Desktop, Gemini CLI, Antigravity, Copilot CLI, opencode, pi, DeepSeek Harness, Reason, Hermes
  ok       Approval gate: payments-api: changes and commands wait for dana or bob
  ok       Approval record: 1148 rows, chain intact through row 1148

Sessions seen
  ok       hook events: the last at 14:18, from Claude Code

Confirmation window
  ok       helper: the system's own dialog

1 problem(s), 1 unknown. \`huddle doctor --report\` writes this to ~/huddle-doctor.txt to send to a teammate.`};
}
