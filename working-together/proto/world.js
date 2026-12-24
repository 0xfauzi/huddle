'use strict';
/* The story the prototype plays, as ONE LIST OF EVENTS (WORLD.EV): who typed what when, sent, took in, set aside with
   its why, answered, allowed, left. alice (senior), bob (junior) and carol in project web (acme/web). bob's session
   web-bob is Claude Code on bob's computer; alice's own is web-alice. Moments 1 to 9 are one session, 12:51 to its end:
   each starts from everything the moments before it left behind.
   WORLD.state(moment, t, me) reads the list up to t as `me` can know it: another person's act (and Claude's work on
   another person's computer) reaches you 0.25 s later (NET), and what happens in a session while you are not in it
   reaches you when you come back. moments.js draws that state; no screen has words of its own.
   Times follow what was measured today: 0.2 to 0.3 s between two Huddles, Claude's first words 1.5 s after a prompt
   and 250 words in 3.2 s after that, a window 3 to 5 s. lab/agree.js checks both screens against the list. */
const WORLD={moments:{}};
{
const NET=.25,hms=s=>{const[a,b,c]=s.split(':').map(Number);return a*3600+b*60+(c||0)},hm=c=>String(Math.floor(c/3600)).padStart(2,'0')+':'+String(Math.floor(c/60)%60).padStart(2,'0');
const ease=u=>u<=0?0:u>=1?1:1-(1-u)**3;
/* retry.py as it is when the story begins */
const RETRY=['import time','','def retry(call, tries=5, base=0.1):','    last = None','    for i in range(tries):','        try:','            return call()','        except Exception as e:','            last = e','            time.sleep(base * 2 ** i)','    return call()'];
const EV=[];let K=null,C0=0;
/* one event: t is seconds into its moment (before 0: between two moments), c the clock on the wall */
const ev=(t,by,act,o={})=>{EV.push({m:K,t,by,act,c:C0+Math.max(0,t),...o});return t};
const moment=(k,clock,f)=>{K=k;C0=hms(clock);f()};
/* between two moments: the same events, at a clock time, all of it past when the next moment begins */
const past=(clock,by,act,o={})=>ev(-1,by,act,{c:hms(clock),...o});
/* someone types into a box ('web-bob', 'web-alice' or 'field', the form that is open): at `at` characters, or the end */
const type=(t,by,box,text,cps=14,o={})=>{ev(t,by,'type',{box,text,cps,...o});return t+text.length/cps};
/* Claude's side of a turn, on the host's computer: steps as they start, words as written, the end. Returns when it ends */
const words=(s,wps)=>s.split(/\s+/).length/wps;
const claude=(t,host,s,o)=>{const run=(d,act,x)=>ev(t<0?t:t+d,'claude',act,{host,s,...(o.c?{c:hms(o.c)}:{}),...x});
 for(const[d,label,x]of o.steps||[])run(d,'step',{label,...x});
 const f=o.first??1.5,w=o.wps??78;if(o.said)run(f,'words',{text:o.said,wps:w,code:o.code});
 if(o.stop)return;const e=(o.end??f+words((o.code?RETRY.join(' ')+' ':'')+(o.said||''),w)+.3);run(e,'end',{});return t+e};
const send=(t,by,s,o)=>{const host=s==='web-bob'?'bob':'alice';ev(t,by,'send',{s,on:s==='web-bob'||by==='alice'?'Send to Claude':null,...o.send});return claude(t+(by===host?0:NET),host,s,o)};
const done=(clock,by,s,text,o)=>{past(clock,by,'send',{s,text,...o.send});claude(-1,s==='web-bob'?'bob':'alice',s,{...o,c:clock})};

/* ================= the list ================= */
moment('1','13:02:00',()=>{
 past('12:51','bob','start',{s:'web-bob'});past('12:38','alice','start',{s:'web-alice'});
 done('12:40','alice','web-alice','List the open pull requests that touch client.py.',{steps:[[0,'Run gh pr list',{tool:1}]],said:'Two: #212 renames get() to http_get, #215 adds a timeout to fetch().'});
 done('12:55','alice','web-alice','Read the review notes on #212 and say what is left.',{steps:[[0,'Run gh pr view 212',{tool:1}]],said:'One note is left: fetch() must keep its signature until the callers move.'});
 done('12:51','bob','web-bob','Read retry.py and say what it does.',{steps:[[0,'Read retry.py',{tool:1}]],said:'retry() calls call() up to five times and sleeps 0.1, 0.2, 0.4, 0.8 and 1.6 seconds after each failure.'});
 done('12:58','bob','web-bob','Why does test_retry.py take so long when every call fails?',{steps:[[0,'Read test_retry.py',{tool:1}],[0,'Run pytest -q',{tool:1,run:'pytest -q'}]],said:'After the fifth failure it still sleeps 1.6 seconds, then calls once more outside the loop.'});
 const why='the last retry calls twice, why?';
 type(.5,'alice','web-alice','Which callers of fetch() pass a timeout?',9);
 ev(1.4,'bob','form',{form:'ask',on:'Ask someone in'});ev(2.4,'bob','pick',{to:'alice',on:'alice'});let t=type(3,'bob','field',why,16);
 t=ev(t+.9,'bob','window',{code:'7QK4',what:'Let alice watch web-bob until it ends? alice sees your prompts, Claude\u2019s steps and words, and the shape of changed lines, not the files.',on:'Ask alice'});
 t=ev(t+3.4,'bob','knock',{to:'alice',s:'web-bob',why});ev(t+NET+.4,'alice','knock-shown',{});
 ev(t+NET+9,'alice','look',{s:'web-bob',f:.86,on:'Look'})});

moment('2','13:03:00',()=>{
 let t=type(0,'bob','web-bob','Show me retry.py and say which line makes the extra call.',22);
 t=send(t+.6,'bob','web-bob',{code:true,steps:[[.8,'Read retry.py',{tool:1}]],said:'Line 11 makes the extra call. After the fifth failure the loop has slept, and return call() calls once more, outside the try.'});
 ev(t+1.3,'alice','zoom',{z:'Turn',on:'Turn'});const p=ev(t+3.6,'alice','form',{form:'point',line:11,on:'Point here'});ev(t+2.4,'alice','hover',{line:11});
 let u=type(p+.6,'alice','field','this return runs after the last sleep',14);u=ev(u+.9,'alice','point',{s:'web-bob',file:'retry.py',line:11,f:.45,on:'Point'});
 u=ev(u+NET+4.5,'bob','put',{s:'web-bob',on:'Put in my prompt'});u=type(u+.8,'bob','web-bob','why is it there?',9);
 u=u+.8;send(u,'bob','web-bob',{said:'It was meant as one last try. The loop already makes all five, so it is a sixth, and nothing catches its error.',steps:[[.8,'Read retry.py',{tool:1}]]});
 ev(u+.9,'alice','zoom',{z:'Session',on:'Session'})});

moment('3','13:05:00',()=>{
 type(0,'bob','web-bob','Fix line 11 so it ',8);const a=type(2,'alice','web-bob','re-raise the last error instead of calling again',7.5);
 ev(5.2,'alice','share',{s:'web-bob',on:'Show the words'});
 let t=ev(a+2.4,'bob','takein',{s:'web-bob',from:'alice',on:'Take in'});t=type(t+1.1,'bob','web-bob','s',3,{at:'Fix line 11 so it re-raise'.length});
 t=t+1.8;const e=send(t,'bob','web-bob',{steps:[[.8,'Edit retry.py',{tool:1,file:'retry.py',diff:['-    return call()','+    raise last']}]],said:'Line 11 now raises the last error. The test still waits 1.6 seconds after the fifth try: that sleep comes after the loop\u2019s last one.'});
 ev(e+4,'alice','clear',{box:'web-bob'})});

moment('4','13:06:00',()=>{
 const S1='Also add a test that retry waits longer each time';let t=type(.4,'alice','web-bob',S1,14);
 t=ev(t+.8,'alice','suggest',{s:'web-bob',id:'s1',f:.55,on:'Suggest'});
 t=ev(t+NET+3.2,'bob','takesug',{s:'web-bob',id:'s1',on:'Take into my prompt'});
 t=ev(t+1,'bob','erase',{box:'web-bob',n:'retry waits longer each time'.length,cps:40});t=type(t+.9,'bob','web-bob','the waits grow 0.1, 0.2, 0.4',14);
 t=send(t+.9,'bob','web-bob',{send:{sug:'s1'},steps:[[.8,'Edit test_retry.py',{tool:1,file:'test_retry.py',diff:['+def test_waits_grow(monkeypatch):','+    waits = []','+    monkeypatch.setattr(time, "sleep", waits.append)','+    with pytest.raises(ValueError):','+        retry(fails)','+    assert waits == [0.1, 0.2, 0.4, 0.8, 1.6]']}],[1.6,'Run pytest -q',{tool:1,run:'pytest -q'}]],said:'Added test_waits_grow: it records each sleep and checks 0.1, 0.2, 0.4, 0.8 and 1.6. All pass.',first:2.2});
 t=type(t+2,'alice','web-bob','should retry log each failure?',14);t=ev(t+.8,'alice','suggest',{s:'web-bob',id:'s2',f:.6,on:'Suggest'});
 t=ev(t+NET+2.8,'bob','form',{form:'aside',id:'s2',on:'Not now'});t=type(t+.6,'bob','field','it can wait until the fix lands',14);
 ev(t+.9,'bob','aside',{s:'web-bob',id:'s2',on:'Set aside'})});

moment('5','13:07:00',()=>{
 let t=type(0,'bob','web-bob','Run the tests and say how long each takes.',20);
 const e=send(t+.6,'bob','web-bob',{steps:[[.6,'Run pytest --durations=5',{tool:1,run:'pytest -q --durations=5'}]],said:'test_gives_up takes 3.1 s, the five sleeps; the others take under 0.01 s.',first:9.4,wps:8});
 ev(4.2,'alice','askdrive',{s:'web-bob',on:'Ask to drive'});t=ev(4.2+NET+2.8,'bob','window',{code:'3HW8',what:'Let alice drive web-bob?',on:'Let alice drive'});
 ev(t+3.5,'bob','grant',{s:'web-bob',to:'alice'});ev(e,'claude','wheel',{host:'bob',s:'web-bob',to:'alice',f:.72});
 t=type(e+NET+1.2,'alice','web-bob','Skip the sleep after the last try and run the tests.',16);t=t+.7;
 send(t,'alice','web-bob',{stop:true,steps:[[.8,'Edit retry.py',{tool:1,file:'retry.py',diff:['-            time.sleep(base * 2 ** i)','+            if i < tries - 1:','+                time.sleep(base * 2 ** i)']}]],said:'Line 10 now sleeps only when another try follows. Next, the tests.',first:1.9,wps:14});
 type(t+1.6,'bob','web-bob','Show me that change, then run the tests.',15);type(t+3.2,'alice','web-bob','Then commit the fix and',14);
 t=ev(t+5.6,'bob','takeback',{s:'web-bob',f:.62,on:'Take back'});
 let w=type(t+1,'bob','field','I want to read that change before anything runs',18);w=ev(w+.8,'bob','why',{to:'alice',on:'Send to alice'});
 send(w+3.4,'bob','web-bob',{steps:[[.7,'Read retry.py',{tool:1}],[1.4,'Edit test_retry.py',{tool:1,file:'test_retry.py',diff:['-    assert waits == [0.1, 0.2, 0.4, 0.8, 1.6]','+    assert waits == [0.1, 0.2, 0.4, 0.8]']}],[2,'Run pytest -q',{tool:1,run:'pytest -q'}]],said:'Line 10 sleeps only when another try follows. test_waits_grow expected a fifth sleep; I took that out. 6 passed in 1.5 s.',first:2.6})});

moment('6','13:10:00',()=>{
 past('13:09','alice','leave',{s:'web-bob',f:.55});past('13:09','alice','open',{s:'web-alice'});
 past('13:09','alice','send',{s:'web-alice'});claude(-1,'alice','web-alice',{c:'13:09',steps:[[0,'Run rg "fetch\\("',{tool:1}]],said:'None. sync.py calls it twice and cli.py once, all with the default.'});
 type(.5,'alice','web-alice','Draft the reply to the #212 review.',9);
 let t=type(0,'bob','web-bob','Ask alice how many retries our team allows at most.',18);t=t+.5;ev(t,'bob','send',{s:'web-bob',on:'Send to Claude'});
 ev(t+1.5,'claude','step',{host:'bob',s:'web-bob',label:'Wants to ask alice',tool:1});const q=ev(t+1.5,'claude','askperson',{host:'bob',to:'alice',q:'How many retries does the team allow at most?'});
 t=ev(q+2.8,'bob','askpass',{on:'Send to alice'});t=type(t+NET+3,'alice','field','5 at most, it is the team\u2019s rule',12);
 t=ev(t+.9,'alice','answer',{on:'Answer'});
 claude(t+NET,'bob','web-bob',{said:'alice says the team allows 5 tries at most. retry() uses tries=5, so it keeps to the rule; I changed nothing.',first:.8})});

moment('7','13:12:00',()=>{
 past('13:11','alice','send',{s:'web-alice'});claude(-1,'alice','web-alice',{c:'13:11',steps:[[0,'Read notes',{tool:1}]],said:'Drafted: fetch() keeps its signature for now; the callers move next week.'});
 ev(1.2,'bob','form',{form:'write',to:'alice',on:'Write to alice'});let t=type(1.8,'bob','field','can you pair at 3?',14);
 t=ev(t+.9,'bob','msg',{id:'m1',to:'alice',on:'Send'});ev(t+NET,'alice','msg-shown',{id:'m1'});t=ev(t+NET+3.2,'alice','reply',{id:'m1',text:'yes',on:'Yes'});
 ev(t+NET+2,'bob','form',{form:'write',to:'alice\u2019s Claude',on:'Write to alice\u2019s Claude'});t=type(t+NET+2.6,'bob','field','Please add a comment above fetch() that its signature stays as it is',18);
 t=ev(t+.9,'bob','msg',{id:'m2',to:'alice',agent:true,on:'Send'});ev(t+NET,'alice','msg-shown',{id:'m2'});
 t=ev(t+NET+3.6,'alice','give',{id:'m2',into:'web-alice',on:'Give it to Claude'});
 const e=claude(t,'alice','web-alice',{steps:[[.8,'Edit client.py',{tool:1,file:'client.py',diff:['+# the signature stays as it is until the callers move']}]],said:'Added a comment above fetch(): its signature stays as it is until the callers move.'});
 ev(e,'claude','msg-done',{host:'alice',id:'m2'})});

moment('8','13:14:00',()=>{
 past('13:13','alice','look',{s:'web-bob',f:.05});past('13:13','alice','askdrive',{s:'web-bob'});past('13:13','bob','grant',{s:'web-bob',to:'alice'});past('13:13','claude','wheel',{host:'bob',s:'web-bob',to:'alice',f:.86});
 let t=type(0,'alice','web-bob','Commit the fix and its test.',16);t=t+.6;
 ev(t,'alice','send',{s:'web-bob',on:'Send to Claude'});ev(t+NET+.7,'claude','step',{host:'bob',s:'web-bob',label:'Run git status',tool:1,run:'git status'});
 t=ev(t+NET+2,'claude','request',{host:'bob',s:'web-bob',who:'bob',short:'git commit',cmd:'git add retry.py test_retry.py && git commit -m "Raise the last error instead of calling again"'});
 t=ev(t+NET+3.6,'alice','fine',{words:'fine, I asked for it',on:'Tell bob it is fine'});t=ev(t+NET+3.6,'bob','allow',{});
 claude(t,'bob','web-bob',{steps:[[.2,'Run git commit',{tool:1,run:'git commit'}]],said:'Committed the two files: Raise the last error instead of calling again.',first:1.6})});

moment('8b','13:16:00',()=>{
 past('13:15','bob','mayallow',{s:'web-bob',to:'alice'});
 let t=type(0,'alice','web-bob','Now clean the caches.',14);t=t+.6;
 ev(t,'alice','send',{s:'web-bob',on:'Send to Claude'});ev(t+NET+.7,'claude','step',{host:'bob',s:'web-bob',label:'Run git status --ignored',tool:1,run:'git status --ignored'});
 t=ev(t+NET+2,'claude','request',{host:'bob',s:'web-bob',who:'alice',short:'rm -rf .pytest_cache __pycache__',cmd:'rm -rf .pytest_cache __pycache__'});
 t=ev(t+NET+4.4,'alice','window',{code:'9TJ2',note:true,what:'Allow this command in web-bob, on bob\u2019s computer? The window shows it whole, with the prompt it came from.',on:'Open the window'});
 t=type(t+1.2,'alice','field','caches only, fine',12);t=ev(t+1.8,'alice','allow',{});
 claude(t+NET,'bob','web-bob',{steps:[[.2,'Run rm -rf',{tool:1,run:'rm -rf .pytest_cache __pycache__'}]],said:'Removed .pytest_cache and __pycache__.',first:1.6})});

moment('9','13:18:00',()=>{
 past('13:17','alice','giveback',{s:'web-bob',f:.38});
 let t=type(.4,'alice','web-bob','say in the changelog that retry() raises now',16);ev(t+.8,'alice','suggest',{s:'web-bob',id:'s3',f:.76,on:'Suggest'});
 ev(6,'alice','leave',{s:'web-bob',f:.97,on:'Leave'});
 /* from here the clock jumps: what bob did in the twelve minutes alice was away */
 const J=9.5,then=(clock,by,act,o)=>ev(J,by,act,{c:hms(clock),...o}),turn=(clock,text,o)=>{then(clock,'bob','send',{s:'web-bob',text,...o.send});for(const x of o.steps)then(clock,'claude','step',{host:'bob',s:'web-bob',...x});then(clock,'claude','words',{host:'bob',s:'web-bob',text:o.said,wps:1e9});then(clock,'claude','end',{host:'bob',s:'web-bob'})};
 turn('13:21','Add a cap of 30 seconds to the total wait.',{steps:[{label:'Edit retry.py',tool:1,file:'retry.py',diff:['-def retry(call, tries=5, base=0.1):','+def retry(call, tries=5, base=0.1, max_wait=30):','+            if waited + base * 2 ** i > max_wait:','+                break']},{label:'Run pytest -q',tool:1,run:'pytest -q'}],said:'retry() takes max_wait=30 and stops once the next sleep would pass it. 6 passed.'});
 then('13:23','bob','aside',{s:'web-bob',id:'s3',why:'the changelog comes with the release'});
 turn('13:26','Commit the cap and write the pull request text.',{steps:[{label:'Run git commit',tool:1,run:'git commit'},{label:'Run git diff main',tool:1,run:'git diff main'}],said:'Committed. The text says: retry() raises the last error, never sleeps after the last try, and waits 30 seconds at most.'});
 C0=hms('13:29:44')-J;
 ev(10.6,'bob','form',{form:'decide',on:'Write down a decision'});t=type(11.2,'bob','field','no change to fetch()\u2019s signature today',14);
 ev(t+.9,'bob','decide',{s:'web-bob',on:'Write it down'});
 ev(20,'alice','look',{s:'web-bob',f:.62,on:'Look again'});
 t=ev(28,'bob','form',{form:'end',on:'End session'});t=ev(t+2.6,'bob','close',{s:'web-bob',on:'End it'});ev(t+NET+3.4,'alice','record',{s:'web-bob',on:'Read the record'})});

/* after the session, 13:40: nobody has the page open (term.js draws these) */
moment('10','13:40:00',()=>{
 type(1.2,'carol','codex','tell everyone in web I am renaming get() to http_get today; please do not change fetch()\u2019s signature',30);ev(5,'carol','prompt',{});
 ev(7,'carol','heads-up',{words:'renaming get() to http_get today; please do not change fetch()\u2019s signature'});ev(20,'bob','ok',{});
 type(27.4,'alice','cc','/look bob can we look at your retry.py change together?',22);ev(30,'alice','asklook',{s:'web-bob',words:'can we look at your retry.py change together?'});
 ev(35,'bob','window',{code:'M4XD',what:'Let alice watch web-bob until it ends.'});ev(38.5,'bob','share-in-place',{s:'web-bob'});
 ev(45,'alice','give-heads-up',{});ev(47.4,'claude','noted',{host:'alice'})});
/* moment 1 again, alice in the Antigravity command line */
moment('1ag','13:02:00',()=>{
 type(.2,'bob','cc','/knock alice the last retry calls twice, why?',26);ev(2.1,'bob','knock',{to:'alice',s:'web-bob',why:'the last retry calls twice, why?'});
 ev(7.5,'alice','key',{});type(7.6,'alice','agy','! huddle look bob',8);ev(10.2,'alice','look-cmd',{});ev(11.6,'alice','look',{s:'web-bob'})});

/* ================= what a person can know at a moment ================= */
const ORDER=['1','2','3','4','5','6','7','8','8b','9'];
const lagOf=(e,me)=>(e.by==='claude'?e.host:e.by)===me?0:NET;
const AFTER=EV.map((e,i)=>({e,i}));
function list(k,me){const n=ORDER.indexOf(k);return AFTER.filter(({e})=>ORDER.indexOf(e.m)>=0&&ORDER.indexOf(e.m)<=n).map(({e,i})=>({e,i,o:ORDER.indexOf(e.m)*1e4+(e.t<0?-1:e.t+lagOf(e,me))})).sort((a,b)=>a.o-b.o||a.i-b.i).map(x=>x.e)}
const cache={};
function state(k,t,me){const L=cache[k+me]||(cache[k+me]=list(k,me));
 const S={k,t,me,at:{},s:{},box:{},field:{},ui:{},win:{},zoom:{},hover:{},knock:null,wheel:null,sug:[],points:[],ask:null,msgs:[],req:null,why:null,lines:[],since:null,record:false,held:[],may:null,press:null,log:[]};
 for(const e of L){const now=e.m===k,tt=now?(e.t<0?1e9:t-lagOf(e,me)):1e9;
  /* the pointer: my own next press, from .9 s before it to just after it */
  if(now&&e.by===me&&e.on&&e.t>=0&&t>=e.t-.9&&t<e.t+.2)S.press={on:e.on,down:t>=e.t-.18,done:t>=e.t};
  if(tt<e.t)continue;
  const s=e.s&&S.s[e.s];
  if(s&&e.by!==me&&s.host!==me&&!inside(s,me)&&e.act!=='start'&&e.act!=='open'&&e.to!==me){S.held.push(e);continue}
  if(e.act==='look'&&e.by===me){const h=S.held;S.held=[];S.quiet=true;for(const x of h)if(x.s===e.s)apply(S,x,1e9);else S.held.push(x);S.quiet=false}
  apply(S,e,tt)}
 return S}
const inside=(s,n)=>s.host===n||s.members[n]&&!s.members[n].left;
const cur=s=>s.turns.length-1;
const box=(S,n,b)=>S.box[n+'@'+b]||(S.box[n+'@'+b]={text:''});
const live=s=>{const t=s.turns[cur(s)];return t&&t.live?t:null};
function apply(S,e,tt){const s=e.s&&S.s[e.s],me=S.me,by=e.by,mine=by===me,at=hm(e.c),shows=e.m===S.k&&e.t>=0&&!S.quiet;
 const line=(key,text,ink)=>{if(!shows)return;S.lines=S.lines.filter(l=>l.key!==key);if(text)S.lines.push({key,text,ink})};
 S.log.push(e);
 switch(e.act){
 case'start':S.s[e.s]={name:e.s,host:by,c:e.c,turns:[],lanes:[by],members:{},drives:[{x:0,name:by}],driver:by,decided:[],allowed:[]};S.at[by]=e.s;break;
 case'open':S.at[by]=e.s;break;
 case'type':{const b=e.box==='field'?S.field[by]||(S.field[by]={text:''}):box(S,by,e.box),x=e.text.slice(0,Math.max(0,Math.floor((tt-e.t)*e.cps+1e-6))),p=e.at??b.text.length;b.text=b.text.slice(0,p)+x+b.text.slice(p);b.used=false;break}
 case'erase':{const b=box(S,by,e.box);b.text=b.text.slice(0,b.text.length-Math.min(e.n,Math.floor((tt-e.t)*e.cps)));break}
 case'clear':S.box[by+'@'+e.box]={text:''};line('sent',null);break;
 case'form':S.ui[by]={...e};S.field[by]={text:''};break;
 case'pick':S.ui[by]={...S.ui[by],to:e.to};break;
 case'window':S.win[by]=e;S.ui[by]=null;S.field[by]={text:''};break;
 case'zoom':S.zoom[by]=e.z;break;
 case'hover':S.hover[by]=e.line;break;
 /* asking someone in, looking, leaving */
 case'knock':S.win[by]=null;S.field[by]={text:''};S.knock={by,to:e.to,s:e.s,why:e.why,at,shown:false};break;
 case'knock-shown':S.knock.shown=true;break;
 case'look':{const m=s.members[by],h=s.host;S.at[by]=e.s;S.zoom[by]='Session';
  if(!m){s.members[by]={at:{turn:cur(s),f:e.f},spans:[]};if(!s.lanes.includes(by))s.lanes.unshift(by);
   if(S.knock&&S.knock.to===by){S.knock=null}
   line('here',mine?`You follow ${e.s} from the start. Its newest turn is open.`:`${by} is looking at ${e.s}, from the start.`,!mine)}
  else{m.spans.push({from:m.left,to:{turn:cur(s),f:e.f}});const since=S.log.filter((x,i)=>i>m.leftLog&&x.s===e.s&&x.by!==by&&x!==e);
   if(mine&&shows)S.since={minutes:Math.round((e.c-m.leftC)/60),host:h,turns:since.filter(x=>x.act==='send').length,aside:since.filter(x=>x.act==='aside').map(x=>S.sug.find(g=>g.id===x.id)).filter(g=>g.by===by),decided:since.filter(x=>x.act==='decide').map(x=>S.s[e.s].decided.find(d=>d.e===x))};
   m.left=null;line('here',mine?null:`${by} is back.`,true)}break}
 case'leave':{const m=s.members[by];m.left={turn:cur(s),f:e.f};m.leftAt=at;m.leftC=e.c;m.leftLog=S.log.length-1;if(S.points)S.points=S.points.filter(p=>p.by!==by);S.box[by+'@'+e.s]={text:''};S.lines=[];
  line('here',mine?`You left ${e.s} at ${at}.`:null,true);break}
 /* a turn */
 case'send':case'give':{const s=S.s[e.s||e.into],b=box(S,by,e.s||e.into),msg=e.act==='give'?S.msgs.find(m=>m.id===e.id):null,g=e.sug&&S.sug.find(x=>x.id===e.sug),text=msg?msg.text:e.text||b.text.trim();
  const T={by,at,c:e.c,text,live:true,steps:[],runs:[],files:{},tools:0,words:'',said:'',drv:s.driver,t0:e.t,new:e.m===S.k&&e.t>=0};
  if(g){g.state='sent';g.to=s.turns.length;g.changed=g.text!==text;g.became=text;T.note=`from ${g.by}\u2019s suggestion${g.changed?', changed':''}`;
   line('sug:'+g.id,mine?(g.changed?`Sent. ${g.by} reads that you changed it.`:`Sent. ${g.by} reads that you sent it as written.`):g.by===me?(g.changed?`${by} sent your suggestion, changed: ${text}`:`${by} sent your suggestion as you wrote it.`):null,!mine)}
  if(b.from){T.note=`with ${b.from}\u2019s words`;const o=box(S,b.from,e.s);o.used=true;o.shown=false;line('words',mine?`Sent, with ${b.from}\u2019s words.`:`${by} sent it, with your words.`,true)}
  if(msg){msg.state='given';msg.givenAt=at;T.note=`${msg.by} wrote this to ${mine?'your':by+'\u2019s'} Claude; ${mine?'you':by} gave it`;line('give',mine?`Given to Claude. ${msg.by} sees that you gave it.`:null);if(!mine)break}
  else S.box[by+'@'+e.s]={text:''};
  if(!msg&&s.driver===by)S.kept=null;
  s.turns.push(T);break}
 case'step':{const T=s.turns[cur(s)];T.steps=[e.label];T.tools+=e.tool||0;if(T.run){T.runs.push(T.run);T.run=null}if(e.run)T.run=e.run;if(e.file)(T.files[e.file]=T.files[e.file]||[]).push(...e.diff);T.words='';break}
 case'words':{const T=s.turns[cur(s)];if(T.stopped)break;if(T.run){T.runs.push(T.run);T.run=null}T.full=e.text;T.code=!!e.code;const w=((e.code?CODE_AS_WORDS+' ':'')+e.text).split(/(?<=\s)/);T.steps=[];T.words=w.slice(0,Math.floor((tt-e.t)*e.wps)+1).join('');break}
 case'end':{const T=s.turns[cur(s)];if(T.run){T.runs.push(T.run);T.run=null}T.live=false;T.said=T.full;T.steps=[];const n=cur(s);const gone=S.points.filter(p=>p.s===e.s&&n>p.turn);if(gone.length){S.points=S.points.filter(p=>!gone.includes(p));for(const p of gone)line('point',p.by===me?`Your point at line ${p.line} has faded: ${by==='claude'?s.host:by}\u2019s next turn has ended.`:null)}break}
 /* pointing */
 case'point':S.points=[...S.points,{by,s:e.s,file:e.file,line:e.line,why:S.field[by].text,turn:cur(s),f:e.f}];S.ui[by]=null;S.field[by]={text:''};S.hover[by]=null;break;
 case'put':{const p=S.points[0],b=box(S,by,e.s);p.put=true;b.text=`${p.file} line ${p.line} (${RETRY[p.line-1].trim()}): `;break}
 /* writing together */
 case'share':box(S,by,e.s).shown=true;break;
 case'takein':{const o=box(S,e.from,e.s),b=box(S,by,e.s);b.text+=o.text;b.from=e.from;o.used=true;line('words',mine?'':`${by} took your words into the prompt.`);break}
 /* suggesting */
 case'suggest':{const b=box(S,by,e.s);S.sug.push({id:e.id,by,to:s.driver,text:b.text,state:'waits',turn:cur(s),f:e.f});S.box[by+'@'+e.s]={text:''};break}
 case'takesug':{const g=S.sug.find(x=>x.id===e.id);g.state='taken';box(S,by,e.s).text=g.text;line('sug:'+g.id,mine?`${g.by}\u2019s suggestion is in your prompt.`:g.by===me?`${by} took your suggestion into the prompt.`:null);break}
 case'aside':{const g=S.sug.find(x=>x.id===e.id);g.state='aside';g.why=e.why||S.field[by].text;if(!e.why){S.ui[by]=null;S.field[by]={text:''}}line('sug:'+g.id,mine?`Set aside: \u201c${g.text}\u201d, ${g.why}. ${g.by} reads why${inside(s,g.by)?'':' on coming back'}.`:g.by===me?`${by} set your suggestion aside, \u201c${g.text}\u201d: ${g.why}.`:null,!mine);break}
 /* the wheel */
 case'askdrive':S.wheel={by,s:e.s,state:'asked'};break;
 case'grant':S.win[by]=null;S.wheel={by:e.to,s:e.s,state:'given'};break;
 case'wheel':case'takeback':case'giveback':{const to=e.act==='wheel'?e.to:s.host,was=s.driver;s.driver=to;s.drives.push({turn:cur(s),f:e.f,name:to});S.wheel=null;
  if(e.act==='takeback'){const T=live(s);if(T){T.live=false;T.stopped=true;T.run=null;const f=Object.keys(T.files);T.said=T.full=`Stopped by ${by} at ${at}. ${f.length?f.join(' and ')+' was changed; the':'The'} tests did not run.`;T.steps=[]}
   const mineLeft=box(S,was,e.s).text;line('wheel',mine?`You drive again. ${was}\u2019s turn stopped; what was changed stays.`:`${by} took the wheel back.${mineLeft?' What you were writing is still here.':''}`,!mine);if(shows)S.ui[by]={act:'form',form:'why',to:was};S.field[by]={text:''}}
  if(e.act==='giveback')line('wheel',mine?`You gave the wheel back to ${s.host}.`:'You drive again.');break}
 case'why':S.why={by,to:e.to,text:S.field[by].text};S.ui[by]=null;S.field[by]={text:''};break;
 /* the agent asks a person */
 case'askperson':S.ask={by:e.host,to:e.to,q:e.q,state:'held'};break;
 case'askpass':S.ask.state='sent';{const w=S.s['web-bob'],T=S.ask.by===me&&live(w);if(T)T.steps=[`Asks ${S.ask.to}, waits`]}break;
 case'answer':S.ask.state='answered';S.ask.a=S.field[by].text;S.field[by]={text:''};{const w=S.s['web-bob'],T=S.ask.by===me&&live(w);if(T)T.steps=[`${by} answered`]}line('ask',mine?`Answered ${S.ask.by}\u2019s Claude.`:null);break;
 /* messages */
 case'msg':S.msgs.push({id:e.id,by,to:e.to,agent:!!e.agent,text:S.field[by].text,at,state:'sent',now:e.m===S.k});S.ui[by]=null;S.field[by]={text:''};break;
 case'msg-shown':{const m=S.msgs.find(x=>x.id===e.id);m.state='shown';m.shownAt=at;break}
 case'reply':{const m=S.msgs.find(x=>x.id===e.id);m.state='answered';m.answer=e.text;m.answerBy=by;line('msg',mine?`You answered ${m.by}: ${e.text}`:null);break}
 case'msg-done':{const m=S.msgs.find(x=>x.id===e.id);m.state='done';const w=S.s['web-alice'];m.answer=w&&w.turns.length&&w.turns[cur(w)].full||EV.find(x=>x.m===e.m&&x.act==='words'&&x.host===e.host&&x.t>=0).text;m.answerBy=e.host+'\u2019s Claude';line('give',e.host===me?`Claude\u2019s answer went to ${m.by}.`:null);break}
 /* allowing */
 case'request':{const T=s.turns[cur(s)];if(T.run){T.runs.push(T.run);T.run=null}T.steps=[`Waits for ${e.who} to allow`];S.req={cmd:e.cmd,short:e.short,who:e.who,host:e.host,s:e.s,turn:cur(s),said:null,state:'waits'};break}
 case'fine':S.req.said={by,words:e.words};line('req',mine?`You told ${S.req.who} it is fine. Claude waits for ${S.req.who}.`:null);break;
 case'allow':{const note=S.field[by]&&S.field[by].text;S.req.state='allowed';S.req.by=by;S.req.at=at;S.req.note=note||null;S.win[by]=null;S.field[by]={text:''};const w=S.s[S.req.s];if(w){w.allowed.push({...S.req,forSomeone:by!==w.host});const T=live(w);if(T)T.steps=[]}
  if(by===S.req.host)line('req',mine?`You allowed it in Claude Code, ${at}. ${S.req.said?S.req.said.by:'alice'} sees that you did.`:`${by} allowed it, ${at}.`,!mine);else line('req',mine?`You allowed it, ${at}: ${note}.`:null,true);break}
 case'mayallow':S.may=e.to;break;
 case'decide':{const d={text:S.field[by].text,by,at,e};s.decided.push(d);S.ui[by]=null;S.field[by]={text:''};line('decide',mine?`Written down, ${at}: ${d.text}.`:`${by} decided, ${at}: ${d.text}.`);break}
 case'close':s.ended={by,at};S.ui[by]=null;S.since=null;S.lines=[];{const o=Object.keys(s.members).filter(n=>!s.members[n].left);line('end',mine?`You ended it at ${at}${o.length?'; '+o.join(' and ')+' was following':''}.`:`${by} ended sharing ${e.s} at ${at}. The record stays with you.`,true);if(mine)line('end2',`${e.s} is no longer shared. Your Claude Code goes on as before.`)}break;
 case'record':if(mine)S.record=true;break;
 }}
const CODE_AS_WORDS='Here is retry.py: '+RETRY.map(l=>l.trim()||'\u00b6').join(' ');
/* the record of a session, counted from the list as this person has it */
WORLD.record=(S,name)=>{const s=S.s[name],T=s.turns,who=[...new Set(T.map(t=>t.drv))],out={from:hm(s.c),to:s.ended?s.ended.at:null,people:[s.host,...Object.keys(s.members)]};
 out.turns=who.map(n=>{const l=T.filter(t=>t.drv===n);return{name:n,n:l.length,first:l[0].at,last:l[l.length-1].at}});
 out.sug=[...new Set(S.sug.map(g=>g.by))].map(n=>({name:n,all:S.sug.filter(g=>g.by===n)}));out.allowed=s.allowed.filter(a=>a.forSomeone);out.decided=s.decided;out.open=S.sug.filter(g=>g.state==='waits'||g.state==='taken');
 const ch={};for(const t of T)for(const[f,d]of Object.entries(t.files)){const c=ch[f]||(ch[f]=[0,0]);for(const l of d)c[l[0]==='+'?0:1]++}out.changed=ch;return out};
Object.assign(WORLD,{EV,ORDER,NET,hm,hms,RETRY,CODE_AS_WORDS,state,inside,cur,box,live,ease});
}
