'use strict';
/* The words of every state: the headline says what is now true (black) and what follows from it (grey); the step says
   the one next thing, with its one button. Rules: plain words, no dashes between clauses, no "please", a name is said once. */
{
const C=HUD.core,D=HUD.draw,{h}=C,DATA=HUD.data,EV=DATA.EV,hm=C.hm;
const TN='acme';
/* where the step's ring sits */
HUD.firstWhere=T=>{const k=T.k;if(T.pre)return null;if(T.past)return'tip';
 if(T.who==='alice'){if(T.lv===4)return'above-me';if(T.lv>=5&&T.lv<7)return'below-me';if(T.lv>=7&&T.lv<=14)return'between';return null}
 if(k==='b-joined'||k==='b-compare')return'between';if(k==='b-compared'||k==='b-agents-code')return'above-me';if(k==='b-added'||k==='b-session'||k==='b-together')return'between';return null};
/* a step that waits on someone else draws a grey ring, not a black one */
HUD.firstQuiet=T=>['waiting','waiting-later','link-new','session-live','b-added'].includes(T.k)||!!T.u.code;
const agentsOn=T=>(T.agents||[]).filter(a=>a.state==='found');
const pressAg=e=>{};
/* the words after each name, in the name column */
HUD.firstPhrase=(T,r,mode)=>{const n=mode==='narrow',s=T.session;
 if(T.past)return r.me?'on your own again':`in ${TN}, not seen here`;
 if(r.me){if(s&&T.who==='alice')return s.in?(n?'host':'host, bob watches'):(n?'host':'host, alone so far');
  if(s&&T.who==='bob')return s.in?(n?'watches':'watches since '+hm(s.in)):(n?'here':'bob-desktop');
  if(T.who==='alice')return n?hm(T.team.since):`alice-laptop, since ${hm(T.team.since)}`;
  return n?hm(T.joined):`bob-desktop, in since ${hm(T.joined)}`}
 if(T.who==='alice'){if(s&&s.in)return n?'watches':'watches since '+hm(s.in);return n?'here':`in since ${hm(r.start)}`}
 if(s)return n?'host':'host';return n?'here':'alice-laptop, here'};
HUD.firstSub=(T,r,mode)=>{if(mode==='narrow')return null;const ags=T.agents||[];
 if(r.me&&T.lv>=5&&T.who==='alice'&&!T.session&&!T.past){const c=ags.filter(a=>a.state==='connected').map(a=>a.name),u=ags.filter(a=>a.state==='unfinished').map(a=>a.name);
  if(T.k==='agents-none')return'No coding agent found here.';if(T.k==='agents-nowin')return'Agents connect from a computer with a screen.';
  return[c.length?`With ${C.list(c)}.`:'',u.length?` ${C.list(u)} needs one step there: type /hooks and trust Huddle\u2019s two entries.`:''].join('')||null}
 if(r.me&&T.who==='bob'&&T.lv>=8&&!T.session)return'With Claude Code.';
 if(!r.me&&T.compared&&!T.session)return'Words compared.';
 return null};
HUD.firstWords=T=>{const k=T.k,u=T.u,who=T.who;
 const n=T.who==='alice'?1+(T.people?.length||0):2,count=n===1?'1 person':'2 people, both here';
 const W=(h1,lede)=>({h1,lede,count});
 switch(k){
  case'first':case'b-first':return W('Nobody else is here yet.','Huddle lets your team\u2019s coding agents and people work in the same sessions. Start a team and send the link, or join a team someone sent you.');
  case'name-empty':case'name':case'name-bad':return W('Name the team.','Teammates see the name. This computer is the first in it.');
  case'relay':case'relay-here':case'relay-own':case'relay-own-testing':case'relay-own-ok':case'relay-own-key':case'relay-own-bad':case'relay-none':
   return W(`How ${TN} connects.`,'Most computers reach each other directly. When two cannot, a relay carries what they send: it sees which computers connect, never what they say. Huddle has no public relay, so you choose one.');
  case'working':return W(`Starting ${TN}.`,'Making the team on this computer.');
  case'restart':case'b-restart':return W('Huddle is starting again.',`It restarts once to join the network as ${TN}. This page comes back by itself.`);
  case'fail':return W('Huddle did not come back.',`${TN} was made before Huddle stopped. Open Huddle from your applications, and this page comes back with it.`);
  case'started':case'agents-out':case'agents-code':return W(`${TN} has started.`,'Only you are in it.');
  case'agents-cancelled':return W('Nothing was connected.','The window was closed without the code, so no file changed.');
  case'agents-limit':return W('Huddle\u2019s window opened three times in ten minutes.','So that no page can ask for it over and over, it opens again at 14:27.');
  case'agents-nowin':return W(`${TN} has started.`,'Huddle cannot open its window on this computer, and connecting agents is confirmed there.');
  case'agents-none':return W(`${TN} has started.`,'No coding agent was found on this computer. Send the link now; agents can be connected later.');
  case'link':case'link-words':return W('Claude Code is connected.','Codex needs one step in Codex.');
  case'waiting':return W('The link is copied.','Nobody has opened it yet.');
  case'waiting-later':return W('Nobody has opened the link yet.',`You copied it at ${hm(EV.copied)}, two hours ago.`);
  case'link-new':return W('A new link is copied.',`The one copied at ${hm(EV.copied)} stopped working at 15:52.`);
  case'arrived':return W('bob is in acme.','bob-desktop reaches this computer directly.');
  case'compare':case'b-compare':return W(`Compare words with ${T.other}.`,'Read them to each other by voice or in person. If all twelve match, no one is in between.');
  case'compare-code':return W('They match.','Huddle\u2019s window asks you to confirm it.');
  case'compare-not':return W('The words do not match.','Someone may be between you and bob.');
  case'compared':return W('You and bob compared words.','Nothing is shared yet: a project decides who sees whose sessions.');
  case'project-name':case'project-code':return W('Make a project.','Sessions in its repositories reach everyone in it.');
  case'project-made':return W('You and bob share billing.','Sessions in acme/billing reach you both.');
  case'session-code':return W('Start a session in billing.','Live from the start, so that bob can join it.');
  case'session-live':return W('Your session is live.','bob sees it and can join.');
  case'together':return W('bob is in your session.','bob watches and can suggest. From now on the Team page shows these same strands.');
  case'left':return W(`You left ${TN}.`,'This computer is on its own again. bob is still in acme.');
  case'taken-out':return W(`This computer is no longer in ${TN}.`,'Someone in acme took it out. Start a new team, or join one with a new link.');
  case'b-paste':return W('Join a team.','Paste the link someone sent you, or four words from a teammate.');
  case'b-not-link':return W('That is not a team link.','A team link starts with hd1-. This one is a chat link: open the message it came from and copy the hd1- link inside it.');
  case'b-read':return W(`The link is for ${TN}.`,'It names alice-laptop as the computer to ask. Who else is in acme shows once you are in.');
  case'b-words':return W('Four words.','Joining asks the computer that made them. Who is in the team shows once you are in.');
  case'b-joining':return W(`Joining ${TN}.`,'Asking alice-laptop to let bob-desktop in.');
  case'b-taken':return W(`${TN} has a bob already.`,'Names in a team are unique. If that bob is you on another computer, join with four words made there instead.');
  case'b-old':return W('That link was replaced.','Someone in acme made a newer link, or the computer that made this one left. It lets no one in now.');
  case'b-used':return W('Those words were used.','Four words let in one computer, once, within the hours they were made for.');
  case'b-unanswered':return W('No computer answered the words.','They were used, their hours are over, or the computer that made them is offline. From here these look the same.');
  case'b-offline':return W(`No one in ${TN} answered.`,'Huddle asked alice-laptop, the computer the link names. It may be asleep or offline.');
  case'b-other':return W('This computer is in northwind, with mia and theo.','A computer is in one team at a time. Joining acme takes it out of northwind.');
  case'b-joined':return W('You are in acme.','alice-laptop let you in. Nothing is shared yet: a project decides who sees whose sessions.');
  case'b-compared':return W('You and alice compared words.','Connect your agents, so that their sessions reach alice once a project includes you.');
  case'b-agents-code':return W('You and alice compared words.','Connect your agents, so that their sessions reach alice once a project includes you.');
  case'b-added':return W('alice added you to billing.','Sessions in acme/billing reach you both. Claude Code is connected.');
  case'b-session':return W('alice started a session in billing.','Make refunds idempotent, with Claude Code on alice-laptop.');
  case'b-together':return W('You are in alice\u2019s session.','You watch and can suggest. From now on the Team page shows these same strands.')}
 return W(k,'')};

/* ---------- the step: one sentence, one button ---------- */
const say=(t,c='')=>h('p',{cls:'f1say '+c},t);
const more=t=>h('p',{cls:'f1more'},t);
const btn=(t,o={})=>h('button',{cls:'k'+(o.o?' o':'')+(o.idle?' idle':''),'data-ring':o.o||o.idle?null:'',disabled:o.dis?'disabled':null,'data-go':o.go||null},t);
const lnk=(t,o={})=>h('button',{cls:'lnk','data-go':o.go||null},t);
const row=(...k)=>h('div',{cls:'row9 f1act'},...k);
const code=(c,what)=>h('div',{cls:'wc f1wc',role:'status','data-ring':''},h('strong',{cls:'mono','aria-label':'Code '+c.split('').join(' ')},c),h('p',{},h('b',{},'Type this code into the window Huddle opened.'),' ',what));
const way=(t,sub,o={})=>h('button',{cls:'f1way'+(o.on?' on':'')+(o.off?' off':''),'data-tie':o.tie||'tip','data-key':t,'aria-pressed':o.press==null?null:String(!!o.press),'data-go':o.go||null},h('b',{},t),sub?h('span',{},sub):null);
const linkText=()=>DATA.LINK.slice(0,14)+'\u2026'+DATA.LINK.slice(-10);
const wordsGrid=(T)=>h('div',{cls:'f1words'},h('ol',{cls:'words mono','aria-label':'The twelve words'},DATA.WORDS.map(w=>h('li',{},w))),
 h('p',{cls:'f1keys'},h('span',{},'Yours: ',T.machine,' ',h('code',{cls:'mono'},DATA.KEYS[T.machine])),h('span',{},`${T.other}\u2019s: `,T.who==='alice'?'bob-desktop':'alice-laptop',' ',h('code',{cls:'mono'},DATA.KEYS[T.who==='alice'?'bob-desktop':'alice-laptop']))));
HUD.firstStep=(T,Wd)=>{const k=T.k,u=T.u,m=T.mode,S=(...k)=>h('div',{cls:'f1st'},...k);
 const nameField=(v,lab,o={})=>{const f=D.field('big f1team',lab,{value:v,placeholder:o.ph||null,max:32});f.style.setProperty('--mine',F.col(T.me));f.dataset.tie=o.tie||'tip-ink';f.dataset.key='team';return f};
 const F=HUD.first;
 switch(k){
  case'first':case'b-first':return S(way('Start a team','and send the link',{go:k==='first'?'name':null}),way('Join a team','with a link, or four words',{go:k==='b-first'?'b-paste':null}));
  case'name-empty':return S(nameField('','Team name',{ph:'Your team\u2019s name'}),row(btn('Next',{idle:true,dis:true}),lnk('Join a team instead')));
  case'name':return S(nameField('acme','Team name'),row(btn('Next'),lnk('Join a team instead')));
  case'name-bad':return S(nameField('acme team!','Team name'),h('p',{cls:'bad',role:'alert'},'A team name is letters, numbers and dashes, up to 32.'),row(btn('Next',{idle:true,dis:true}),lnk('Join a team instead')));
  case'relay':case'relay-here':case'relay-own':case'relay-own-testing':case'relay-own-ok':case'relay-own-key':case'relay-own-bad':case'relay-none':{
   const r=u.relay,pick=(id,t,sub)=>way(t,r===id?sub:r?null:sub,{tie:r===id?'team-ink':'team',on:r===id,off:r&&r!==id,press:r===id,go:'relay-'+id});
   const title=h('p',{cls:'f1tn','data-tie':'team-name','data-key':'acme'},TN);
   const ways=[pick('here','One of our computers','Huddle on it carries what acme\u2019s computers send, and only theirs. It must stay on where everyone can reach it.'),pick('own','Our own server','A relay you run once for everyone. You paste its address.'),pick('none','None yet','Only computers that reach each other directly connect: on one network, or over one VPN.')];
   const tail=[];
   if(!r)tail.push(row(btn('Start acme',{idle:true,dis:true})));
   if(r==='here')tail.push(h('p',{cls:'f1line'},'Teammates reach ',h('b',{},'alice-laptop'),' at ',D.field('code sm f1addr','The address teammates reach it at',{value:'192.168.1.20:7300'})),more('Whether they can is known when the first one joins. Team says who could not.'),row(btn('Start acme',{go:'working'}),lnk('Back')));
   if(r==='own'){const t=u.test;tail.push(h('p',{cls:'f1line'},'Its address ',D.field('code sm f1addr','Relay address',{value:u.url})));
    if(!t)tail.push(row(btn('Test it',{go:'relay-own-testing'}),btn('Start acme',{idle:true,dis:true})));
    if(t==='testing')tail.push(h('p',{cls:'f1res',role:'status'},h('i',{cls:'f1spin','aria-hidden':'true'}),'Reaching relay.acme.dev\u2026'),row(btn('Start acme',{idle:true,dis:true})));
    if(t==='ok')tail.push(h('p',{cls:'f1res ok',role:'status'},h('b',{},'Reached relay.acme.dev in 38 ms.'),' It is a Huddle relay, and it lets in only computers of teams set to use it.'),row(btn('Start acme',{go:'working'})));
    if(t==='key')tail.push(h('p',{cls:'f1res',role:'status'},h('b',{},'It answered, and does not let acme in yet.'),' Where it runs, add acme\u2019s key ',h('code',{cls:'mono'},'9F3C 2A71 0B4E'),', then test again.'),row(btn('Test again',{go:'relay-own-ok'}),lnk('Copy the key')));
    if(t==='bad')tail.push(h('p',{cls:'f1res bad',role:'alert'},h('b',{},'relay.acme.dev did not answer.'),' Check the address, that the relay runs, and that its port is open.'),row(btn('Test again'),lnk('None yet, for now',{go:'relay-none'})))}
   if(r==='none')tail.push(more('Computers that cannot reach each other directly do not connect, and the Team page says which. You can choose a relay later.'),row(btn('Start acme',{go:'working'}),lnk('Back')));
   return S(title,h('div',{cls:'f1ways'},ways),...tail)}
  case'working':return S(h('p',{cls:'f1tn','data-tie':'team-name'},TN),h('p',{cls:'f1res',role:'status','data-tie':'wait'},'Making the team on this computer.'));
  case'restart':case'b-restart':{T.u.pulse=true;T.u.cut=true;return S(h('p',{cls:'f1tn','data-tie':'team-name'},TN),h('p',{cls:'f1res',role:'status','data-tie':'wait'},'Looking for Huddle every few seconds.'))}
  case'fail':{T.u.cut=true;return S(h('p',{cls:'f1tn','data-tie':'team-name'},TN),h('p',{cls:'f1res','data-tie':'stop'},h('b',{},'Not back after a minute.'),' Open Huddle from your applications.'),row(btn('Try again')))}
  /* in the team: the agents */
  case'started':return S(say('Connect Claude Code and Codex, so that their sessions in your projects reach your teammates.'),row(btn('Connect Claude Code and Codex',{go:'agents-code'})),more('Huddle adds its hooks to their settings, after you confirm it in Huddle\u2019s window. Press a name on the left to leave it out or put it in.'));
  case'agents-out':return S(say('Connect Claude Code, so that its sessions in your projects reach your teammates.'),row(btn('Connect Claude Code',{go:'agents-code'})),more('Codex and Gemini CLI are left out. Press a name on the left to put it in.'));
  case'agents-code':return S(code('K7QM','The window lists the files Huddle changes. Nothing is written until you type the code there.'),row(lnk('Hide the code')));
  case'agents-cancelled':return S(say('Connect Claude Code and Codex again, or send the link first.'),row(btn('Connect them again',{go:'agents-code'}),lnk('Send the link first',{go:'link'})));
  case'agents-limit':return S(say('Connect them at 14:27, or send the link first.'),row(btn('Connect at 14:27',{idle:true,dis:true}),lnk('Send the link first',{go:'link'})));
  /* the link */
  case'agents-nowin':case'agents-none':case'link':return S(say('Send the link to the people you work with.'),h('p',{cls:'f1link mono'},linkText(m)),row(btn('Copy the link',{go:'waiting'}),lnk('Four words for one person',{go:'link-words'})),more('Anyone with it can join acme, so send it privately.'));
  case'link-words':return S(say('Send these four words to one person.'),h('p',{cls:'f1four mono','data-ring':''},u.words),row(btn('Copy the words',{go:'waiting'}),lnk('The link instead',{go:'link'})),more('They let in one computer, once, within 24 hours, while this computer is online.'));
  case'waiting':return S(say('When someone opens the link, their strand starts here.','q'),row(lnk('Copy it again'),lnk('Make a new link')));
  case'waiting-later':return S(say('The link still works while this computer is online.','q'),row(lnk('Copy it again'),lnk('Make a new link',{go:'link-new'})));
  case'link-new':return S(say('Only the new link lets anyone in now.','q'),row(lnk('Copy it again')));
  /* the friend */
  case'arrived':case'b-joined':return S(say(`Compare words with ${T.other}, so that you both know it is ${T.other}.`),row(btn(`Compare words with ${T.other}`,{go:k==='arrived'?'compare':'b-compare'}),lnk('Later')),more('Twelve words, read to each other by voice or in person.'));
  case'compare':case'b-compare':return S(wordsGrid(T),row(btn('They all match',{go:k==='compare'?'compare-code':'b-compared'}),btn('They do not',{o:true,go:k==='compare'?'compare-not':null})));
  case'compare-code':return S(code('4R2X','Then bob-desktop counts as bob on this computer.'),row(lnk('Hide the code')));
  case'compare-not':return S(h('div',{cls:'sure',role:'group','aria-label':'Take bob-desktop out of acme?'},h('p',{},h('b',{},'Take bob-desktop out of acme?'),' bob can join again with a new link, and you compare then.'),h('div',{cls:'row9 r0'},btn('Take it out'),btn('Keep it for now',{o:true}))));
  case'compared':return S(say('Make a project with bob, so that you see each other\u2019s sessions in it.'),row(btn('Make a project with bob',{go:'project-name'})),more('A project shares the sessions of some repositories with some people.'));
  case'project-name':{const f=D.field('big f1team','Project name',{value:'billing',max:40});f.style.setProperty('--mine',F.col(T.me));
   return S(f,h('p',{cls:'f1line'},'Sessions in ',D.pick('acme/billing',['acme/billing','acme/web','acme/infra'],null,'Repository'),' reach you and ',D.pick('bob',['bob'],null,'People'),'.'),row(btn('Make billing',{go:'project-code'}),lnk('Cancel')))}
  case'project-code':return S(code('P6JR','Then billing is made, and bob is in it.'),row(lnk('Hide the code')));
  case'project-made':return S(say('Start a session in billing, live from the start, so that bob can join it.'),h('p',{cls:'f1line'},'Start ',D.pick('Claude Code',['Claude Code','Codex'],null,'Agent'),' in ',D.pick('~/code/billing',['~/code/billing'],null,'Folder'),'.'),row(btn('Start it',{go:'session-code'})));
  case'session-code':return S(code('Q5NA','Then Claude Code starts in ~/code/billing, live.'),row(lnk('Hide the code')));
  case'session-live':return S(say('bob is told your session is live. When bob joins, both strands lie together here.','q'),row(lnk('Open the session')));
  case'together':case'b-together':return S(row(btn('Open the session'),lnk('Open the team')));
  case'left':case'taken-out':return S(way('Start a team','and send the link'),way('Join a team','with a link, or four words'));
  /* bob before joining */
  case'b-paste':return S(D.field('code f1paste','Team link or four words',{placeholder:'hd1-\u2026 or four words'}),row(btn('Read it',{idle:true,dis:true}),lnk('Start a team instead')),Object.assign(h('span',{'data-tie':'tip-ink','data-key':'paste',cls:'f1anchor'}),{}));
  case'b-not-link':return S(D.field('code f1paste','Team link or four words',{value:u.text}),h('p',{cls:'bad',role:'alert'},'Not a team link.'),row(btn('Read it',{idle:true,dis:true}),lnk('Start a team instead')),h('span',{'data-tie':'tip-ink','data-key':'paste',cls:'f1anchor'}));
  case'b-read':case'b-words':case'b-taken':{const nm=k==='b-taken'?'bob-r':'bob';const f=D.field('mid f1jn','Your name in acme',{value:nm,max:32});f.style.setProperty('--mine',F.col('bob'));
   return S(h('p',{cls:'f1tn'},TN),k==='b-words'?h('p',{cls:'f1ghost','data-tie':'ghost'},h('span',{cls:'mono'},u.words),' made on a computer in acme'):h('p',{cls:'f1ghost','data-tie':'ghost'},h('b',{},'alice-laptop'),' on the link'),
    h('div',{cls:'f1jrow'},f),row(h('button',{cls:'k','data-tie':'ring','data-ring':'','data-go':'b-joining'},k==='b-words'?`Join as ${nm}`:`Join acme as ${nm}`),lnk('Not now')),more('Joining shows you to them and them to you. Nothing else is shared until a project includes you.'))}
  case'b-joining':return S(h('p',{cls:'f1tn'},TN),h('p',{cls:'f1ghost','data-tie':'ghost'},h('b',{},'alice-laptop'),' on the link'),h('p',{cls:'f1res',role:'status','data-tie':'wait'},'Asking alice-laptop to let bob-desktop in.'));
  case'b-old':case'b-used':case'b-unanswered':return S(h('p',{cls:'f1tn'},k==='b-old'?TN:'four words'),h('p',{cls:'f1ghost','data-tie':'ghost','data-end':'cut'},k==='b-old'?h('b',{},'replaced'):h('span',{cls:'mono'},'maple-orbit-quiet-lantern'),k==='b-old'?' the link no longer lets anyone in':' refused'),
   say(k==='b-old'?'Ask the person who sent it for the new link.':'Ask for four new words, or for the team link.'),D.field('code f1paste','Team link or four words',{placeholder:'hd1-\u2026 or four words'}),row(btn('Read it',{idle:true,dis:true})),h('span',{'data-tie':'stop',cls:'f1anchor'}));
  case'b-offline':return S(h('p',{cls:'f1tn'},TN),h('p',{cls:'f1ghost','data-tie':'ghost'},h('b',{},'alice-laptop'),' did not answer at 14:20'),say('Ask alice to open Huddle on their computer, then try again.'),row(h('button',{cls:'k','data-tie':'ring','data-ring':'','data-go':'b-joining'},'Try again')));
  case'b-other':return S(h('p',{cls:'f1tn'},TN),h('p',{cls:'f1ghost','data-tie':'ghost'},h('b',{},'alice-laptop'),' on the link'),h('div',{cls:'sure',role:'group','aria-label':'Leave northwind and join acme?','data-tie':'ring'},h('p',{},h('b',{},'Leave northwind and join acme?'),' northwind\u2019s people stop seeing this computer, and you leave its projects.'),h('div',{cls:'row9 r0'},btn('Leave and join acme',{go:'b-joining'}),btn('Stay in northwind',{o:true}))));
  /* bob in the team */
  case'b-compared':return S(say('Connect Claude Code, so that its sessions reach alice once a project includes you.'),row(btn('Connect Claude Code',{go:'b-agents-code'})),more('Huddle adds its hooks to its settings, after you confirm it in Huddle\u2019s window.'));
  case'b-agents-code':return S(code('H3TW','The window lists the files Huddle changes. Nothing is written until you type the code there.'),row(lnk('Hide the code')));
  case'b-added':return S(say('When alice starts a session in billing, it shows here and you can join it.','q'),row(lnk('Start one yourself')));
  case'b-session':return S(say('Join alice\u2019s session. You watch and can suggest; alice can let you drive.'),row(btn('Join alice\u2019s session',{go:'b-together'}),lnk('Not now')))}
 return null};
}
