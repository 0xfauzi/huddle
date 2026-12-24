'use strict';
/* The words of each step (the headline says what is now true, the line under it the one next step) and the block at
   the tip: what the step needs, its one action on the strand, and at most one way back. */
{
const C=HUD.core,D=HUD.draw,F=HUD.first,{h}=C;
const L=(a,b)=>[a,b];
const MISS=n=>`Not found here: ${n.slice(0,2).join(', ')} and ${n.length-2} more.`;
const two=(link)=>link.slice(0,12)+'\u2026'+link.slice(-8);
F.words=T=>{const k=T.step,u=T.ui,tn=T.team?.name||T.teamName||'acme',bob=T.people?.[0]?.name||'bob',P=T.P;
 if(T.who==='alice')switch(k){
  case'first':return T.left?T.left.out?L(`This computer is no longer in ${T.left.team}.`,`Someone in ${T.left.team} took it out. Start a new team, or join one with a new link.`):L(`You left ${T.left.team}.`,`This computer is on its own again. ${C.list(T.left.others)} ${T.left.others.length===1?'is':'are'} still in ${T.left.team}.`)
   :L('Nobody else is here yet.','Huddle lets your team\u2019s coding agents and people work in the same sessions. Start a team and send the link, or join a team someone sent you.');
  case'name':return L('Name the team.','Teammates see the name. This computer is the first in it.');
  case'relay':return L(`How ${tn} connects.`,'When two computers cannot reach each other directly, a relay carries their traffic. It sees which computers connect, never what they say. Huddle has no public relay: you choose.');
  case'working':return L(`Starting ${tn}.`,'Making the team on this computer.');
  case'restart':return L('Huddle is starting again.',`It restarts once to join the network as ${tn}. This page comes back by itself.`);
  case'fail':return L('Huddle did not come back.',`${tn} was made before Huddle stopped. Open Huddle from your applications and this page comes back with it.`);
  case'agents':if(u.code)return L('Type the code in Huddle\u2019s window.','The window lists the same files. Nothing is written until you type the code there.');
   if(u.cancelled)return L('Nothing was connected.','The window was closed without the code, so no file was changed. Connect them again, or send the link first.');
   if(u.limit)return L('Huddle\u2019s window opened three times in ten minutes.',`It opens again at ${u.limit}, so that no page can ask for it over and over. Nothing was written.`);
   if(u.nowin)return L(`${tn} has started.`,'Huddle cannot open its window on this computer, and connecting agents is confirmed there. Send the link now; connect them from a computer with a screen.');
   if(u.none)return L(`${tn} has started.`,'No agent was found on this computer. Send the link now, and connect one from This computer once it is installed.');
   return L(`${tn} has started.`,'Connect your agents, so that their sessions in your projects reach your teammates.');
  case'link':return u.words?L('Four words for one person.','They let in one computer, once, within 24 hours, while this computer is online.'):L('Claude Code is connected.','Codex needs one step in Codex. Now send the link to someone you work with.');
  case'waiting':if(u.old)return L('A new link is copied.',`The one copied at ${C.hm(u.old)} stopped at ${C.hm(u.copied)}: it lets no one in now. Send this one.`);
   return T.now-u.copied>30*60000?L('No one has opened the link yet.',`You copied it at ${C.hm(u.copied)}. Whoever opens it comes in here, along it, the moment they join.`):L('The link is copied.','Send it the way you talk to them. Whoever opens it comes in here, along it, the moment they join.');
  case'arrived':return L(`${bob} is in ${tn}.`,`${P.people[0].machine} joined at ${C.hm(P.people[0].joined)} and reaches this computer directly. Compare words with ${bob} to know it is ${bob}.`);
  case'compare':if(u.code)return L('Type the code in Huddle\u2019s window.',`The window shows the twelve words and both computers again.`);
   if(u.not)return L(`Do not share anything with ${bob} yet.`,`If one word differs, someone may be in ${tn} as ${bob}. Tell ${bob} another way, and take the computer out until you know.`);
   return L(`Compare words with ${bob}.`,`Read them to each other, by voice or in person. If all twelve match, no one is in between.`);
  case'project':if(u.code)return L('Type the code in Huddle\u2019s window.',`billing is made. The window asks to add ${bob}, who then sees its sessions.`);
   if(u.name)return L('Make a project.','A project shares the sessions of some repositories with some people.');
   return L(`You and ${bob} compared words.`,`Now make a project: it decides which sessions ${bob} sees.`);
  case'session':if(u.code)return L('Type the code in Huddle\u2019s window.','It starts Claude Code in ~/code/billing, live, for billing.');
   return L(`You and ${bob} share billing.`,`Start a session in it, live from the start, so that ${bob} can join.`);
  case'live':return L('Your session is live.',`${bob} sees it now and can join.`);
  case'together':return L(`${bob} is in your session.`,`${bob} watches and can suggest. From here the Team page shows these same lines.`)}
 else switch(k){
  case'first':return L('Nobody else is here yet.','Huddle lets your team\u2019s coding agents and people work in the same sessions. Start a team and send the link, or join a team someone sent you.');
  case'paste':return L('Join a team.','Paste the link someone sent you, or four words from a teammate.');
  case'not-link':return L('That is not a team link.','A team link starts with hd1-. Four words have dashes between them.');
  case'read':return u.words?L('Four words.','Joining asks the computer that made them. Who is in the team shows once you are in.'):L('The link is for acme.','It names one computer in acme to ask. Who is in acme shows once you are in.');
  case'joining':return L('Joining acme.',`Asking the computer on the link to let ${T.machine} in.`);
  case'restart':return L('Huddle is starting again.','It restarts once to join the network as acme. This page comes back by itself.');
  case'taken':return L(`acme has a ${u.taken} already.`,`Names in a team are unique: pick another. If that ${u.taken} is you on another computer, join with four words made there instead.`);
  case'old':return L('That link was replaced.','Someone in acme made a newer link, or the computer that made this one left. Ask for the new one.');
  case'used':return L('Those words were used.','Four words let in one computer, once, within the hours they were made for. Ask for new ones.');
  case'other':return L(`This computer is in ${u.other}, with ${C.list(u.with)}.`,`A computer is in one team at a time. Joining acme takes it out of ${u.other}.`);
  case'offline':return L('No one in acme answered.','Huddle asked the computer the link names. It did not answer: it may be asleep or offline.');
  case'unanswered':return L('No computer answered the words.','The words were used, their hours are over, or the computer that made them is offline. From here these look the same.');
  case'joined':return L('You are in acme.','alice-laptop let you in. Nothing is shared yet: a project decides who sees whose sessions.');
  case'compare':return L('Compare words with alice.','Read them to each other, by voice or in person. If all twelve match, no one is in between.');
  case'bwait':return u.code?L('Type the code in Huddle\u2019s window.','It lists the files connecting Claude Code changes. Nothing is written until you type the code there.'):L('You and alice compared words.','Connect your agent while alice makes a project. It shows here the moment it includes you.');
  case'badded':return L('alice added you to billing.','You see its sessions now, and alice sees yours in acme/billing.');
  case'bjoin':return L('alice started a session in billing.','Join it to watch, and suggest what Claude does next.');
  case'together':return L('You are in alice\u2019s session.','alice\u2019s Claude Code works on Make refunds idempotent. You watch and can suggest.')}
 return L('','')};

/* ---------- the block at the tip ---------- */
const act=(...k)=>h('div',{cls:'f1act'},...k);
const above=(...k)=>h('div',{cls:'f1above'},...k);
const below=(...k)=>h('div',{cls:'f1below'},...k);
const B=(t,c='k',o={})=>D.btn(t,()=>{},c,o);
const lnk=t=>D.lnk(t,()=>{});
const code=(c,what)=>h('div',{cls:'f1code',role:'status'},h('strong',{cls:'mono','aria-label':'Code '+c.split('').join(' ')},c),h('p',{},what));
const sents=(...k)=>h('p',{cls:'f1s'},...k);
const WORDS=['blank','april','slush','civil','rover','fifty','gloss','ride','lady','sneer','lift','chair'];
F.step=(T,o)=>{const k=T.step,u=T.ui,mc=F.col(T.me),tn=T.team?.name||T.teamName||'acme',bob='bob',blk=(...x)=>({block:h('div',{cls:'f1blk'},...x)});
 const P=T.P;
 if(k==='first')return{fork:true};
 if(T.who==='alice')switch(k){
  case'name':{const f=D.field('big','Team name',{placeholder:'Your team\u2019s name',value:u.team,max:32});f.dataset.first=1;f.style.setProperty('--mine',mc);
   return blk(h('div',{cls:'f1on'},f),u.err?h('p',{cls:'bad',role:'alert'},u.err):null,act(u.team?B('Next'):h('button',{cls:'k idle','aria-disabled':'true'},'Next'),lnk('Join a team instead')))}
  case'relay':return{block:relayBlock(T,u,mc,tn)};
  case'working':return blk(act(h('button',{cls:'k idle',disabled:'','aria-disabled':'true'},`Starting ${tn}`)));
  case'restart':return blk(act(h('p',{cls:'f1s m'},'Looking for Huddle every second.')));
  case'fail':return blk(act(B('Try again','k o'),lnk('What to do')));
  case'agents':{const on=(T.agents||[]).filter(a=>a.on);
   if(u.code)return blk(act(code(u.code,'The window opened on this computer, beside this page.'),lnk('Cancel')));
   if(u.limit)return blk(above(sents('Three windows in ten minutes is the most Huddle opens on one computer.')),act(h('button',{cls:'k idle',disabled:'','aria-disabled':'true'},`Connect again at ${u.limit}`),lnk('Send the link first')));
   if(u.nowin)return blk(act(B('Send the link')),below(sents(h('span',{cls:'m'},'Found here: Claude Code and Codex.'))));
   if(u.none)return blk(act(B('Send the link')),below(sents(h('span',{cls:'m'},'Huddle works with Claude Code, Codex, Gemini CLI and 10 more.'))));
   return blk(above(sents(h('span',{cls:'m'},`Huddle adds its tools and hooks to `),on.map((a,i)=>[i?h('span',{cls:'m'},i===on.length-1?' and ':', '):null,h('span',{cls:'mono'},a.files)]),h('span',{cls:'m'},'. Press a name to leave it out.'))),
    act(D.btn(on.length?'Connect '+C.list(on.map(a=>a.name)):'Connect nothing yet',()=>{}),u.cancelled?null:null),
    below(sents(h('span',{cls:'m'},'Huddle also starts when you log in: '),D.pick('yes',['yes','no'],null,'Start when you log in'),'.'),h('p',{cls:'f1s m'},MISS(P.missing))))}
  case'link':if(u.words)return blk(above(h('p',{cls:'f1words mono'},u.words)),act(B('Copy the words'),lnk('The link instead')));
   return blk(above(h('p',{cls:'f1link mono',title:P.link},h('span',{},P.link.slice(0,14)),h('i',{},'\u2026'),h('span',{},P.link.slice(-10)))),act(B('Copy the link'),lnk('Four words for one person instead')),below(sents(h('span',{cls:'m'},`Anyone with it can join ${tn}, so send it privately.`))));
  case'waiting':return blk(act(B('Copy it again','k o'),lnk('Make a new link')),below(sents(h('span',{cls:'m'},'A new link stops this one at once.'))));
  case'arrived':return blk(act(B(`Compare words with ${bob}`),lnk('Later')));
  case'compare':if(u.code)return blk(act(code(u.code,'The window opened on this computer, beside this page.'),lnk('Cancel')));
   if(u.not)return blk(h('div',{cls:'sure'},h('p',{},h('b',{},`Take ${P.people[0].machine} out of ${tn}?`),` ${bob} can join again with the link once you know it is ${bob}.`),h('div',{cls:'row9 r0'},B(`Take ${P.people[0].machine} out`),B('Keep it for now','k o'))));
   return blk(above(h('ol',{cls:'words mono','aria-label':'The twelve words'},WORDS.map(w=>h('li',{},w))),h('div',{cls:'keys9'},h('div',{},h('span',{},'Yours'),h('span',{},'alice-laptop ',h('code',{cls:'mono'},'371f 53f4 8d'))),h('div',{},h('span',{},'bob\u2019s'),h('span',{},'bob-desktop ',h('code',{cls:'mono'},'3870 b927 11'))))),act(B('They all match'),B('They do not','k o')));
  case'project':if(u.code)return blk(act(code(u.code,`Adding ${bob} to billing.`),lnk('Cancel')));
   if(u.name)return{block:projBlock(T,u,mc)};
   return blk(act(B(`Make a project with ${bob}`),lnk('Later')));
  case'session':if(u.code)return blk(act(code(u.code,'Starting Claude Code in ~/code/billing.'),lnk('Cancel')));
   return blk(above(h('p',{cls:'sent2'},'Start ',D.pick('Claude Code',['Claude Code','Codex'],null,'Agent'),' in ',D.pick('~/code/billing',['~/code/billing','~/code/billing-web'],null,'Folder'),'.')),act(B('Start it')),below(sents(h('span',{cls:'m'},`Live from the start: ${bob} can watch every turn, and suggest.`))));
  case'live':return blk(act(B('Open the session'),lnk('Open the team')));
  case'together':return blk(act(B('Open the session'),lnk('Open the team')))}
 else switch(k){
  case'paste':case'not-link':{const f=D.field('code','Team link or four words',{placeholder:'hd1-\u2026 or four words',value:u.text||'',max:2000});f.dataset.first=1;f.style.setProperty('--mine',mc);
   return blk(h('div',{cls:'f1on'},f),k==='not-link'?h('p',{cls:'bad',role:'alert'},'Open the message it came from and copy the hd1- link inside it.'):null,act(B(k==='paste'?'Read it':'Read it again','k o'),lnk('Back')))}
  case'read':return blk(above(sents(u.words?`${T.machine} joins as bob. The computer that made the words lets it in.`:`You join as bob, with this computer, ${T.machine}. Joining shows you to everyone in acme and them to you. Nothing else is shared until a project includes you.`)),act(B(u.words?'Join as bob':'Join acme as bob'),lnk('Not now')));
  case'joining':return blk(act(h('button',{cls:'k idle',disabled:'','aria-disabled':'true'},'Joining acme')));
  case'restart':return blk(act(h('p',{cls:'f1s m'},'Looking for Huddle every second.')));
  case'taken':{const f=D.field('mid','Your name in acme',{placeholder:'Another name',value:'bob-r',max:32});f.dataset.first=1;f.style.setProperty('--mine',mc);return blk(h('div',{cls:'f1on'},f),act(B('Join acme as bob-r'),lnk('Back')))}
  case'old':case'used':{const f=D.field('code','Team link or four words',{value:u.words||'hd1-7Kq2mXv9RtLw4ZpN0aYc3HsB8eJdUf6GkQi1oVxM5nTbCr2WyEgA9lPsDh4Kj',max:2000});f.style.setProperty('--mine',mc);return blk(h('div',{cls:'f1on'},f),act(B('Read it','k o'),lnk('Back')))}
  case'other':return blk(h('div',{cls:'sure'},h('p',{},h('b',{},`Leave ${u.other} to join acme?`),` ${C.list(u.with)} stop seeing this computer, and you leave ${u.other}\u2019s projects. Coming back takes a new link from ${u.other}.`),h('div',{cls:'row9 r0'},B(`Leave ${u.other} and join acme`),B(`Stay in ${u.other}`,'k o'))));
  case'offline':case'unanswered':return blk(above(sents(h('span',{cls:'m'},k==='offline'?'Ask the person who sent it to open Huddle on their computer, or for a new link made while they are online.':'Ask for new words, made while that computer is online, or for the team link.'))),act(B('Try again','k o'),h('span',{cls:'f1s m'},`Tried at ${C.hm(u.tried)}.`)));
  case'joined':return blk(act(B('Compare words with alice'),lnk('Later')));
  case'compare':return blk(above(h('ol',{cls:'words mono','aria-label':'The twelve words'},WORDS.map(w=>h('li',{},w))),h('div',{cls:'keys9'},h('div',{},h('span',{},'Yours'),h('span',{},'bob-desktop ',h('code',{cls:'mono'},'3870 b927 11'))),h('div',{},h('span',{},'alice\u2019s'),h('span',{},'alice-laptop ',h('code',{cls:'mono'},'371f 53f4 8d'))))),act(B('They all match'),B('They do not','k o')));
  case'bwait':if(u.code)return blk(act(code(u.code,'The window opened on this computer, beside this page.'),lnk('Cancel')));
   return blk(above(sents(h('span',{cls:'m'},'Huddle adds its tools and hooks to '),h('span',{cls:'mono'},'~/.claude/settings.json'),h('span',{cls:'m'},' and '),h('span',{cls:'mono'},'~/.claude.json'),h('span',{cls:'m'},'.'))),act(B('Connect Claude Code'),lnk('Later')));
  case'badded':return blk(act(B('Start a session in billing','k o'),lnk('Open billing')));
  case'bjoin':return blk(above(h('p',{cls:'f1q'},'\u201c',T.session.prompt,'\u201d'),sents(h('span',{cls:'m'},'alice asked at 14:25.'))),act(B('Join alice\u2019s session'),lnk('Not now')));
  case'together':return blk(act(B('Open the session'),lnk('Open the team')))}
 return{}};
/* the relay: the tip forks into three ways */
function relayBlock(T,u,mc,tn){const W=[['here','One of our computers',`Huddle on it carries traffic for ${tn}\u2019s computers, and only theirs. It must stay on, where everyone can reach it.`],['own','Our own server','A relay set up once for everyone, for example in your cloud. You paste its address.'],['none','None yet','Only computers that reach each other directly connect: on one network, or over one VPN.']];
 const b=h('div',{cls:'f1blk f1relay'});const opts=h('div',{cls:'f1ways',role:'radiogroup','aria-label':`How ${tn} connects`});
 for(const[key,t,x]of W){const on=u.relay===key,off=u.relay&&!on;opts.append(h('button',{cls:'opt9 f1way'+(off?' off':''),role:'radio','aria-checked':String(on),'data-way':key},h('b',{},t),off?null:h('span',{},x)))}
 b.append(opts);const f=h('div',{cls:'f1foll'});b.append(f);
 if(u.relay==='here'){f.append(h('p',{cls:'sent2'},'Teammates reach ',h('b',{},'alice-laptop'),' at ',D.pick('192.168.1.20',['192.168.1.20','10.8.0.4'],null,'Address'),h('span',{cls:'m'},' on this network.')))}
 if(u.relay==='own'){f.append(h('p',{cls:'sent2'},'Its address: ',D.field('sm mono ra9in','The relay\u2019s address',{value:u.url}),' ',u.test==='ok'?null:D.btn(u.test==='testing'?'Testing\u2026':u.test?'Test again':'Test it',()=>{},'k o s')));
  const mk=(ok,half)=>{const m=D.svg(34,14);m.append(D.fibre('M2 7H'+(ok?26:20),ok?mc:'var(--bar)',ok?3:1.5));m.append(ok?half?D.ring(28,7,mc,4):C.sv('circle',{cx:28,cy:7,r:4,style:`fill:${mc}`}):C.sv('line',{x1:24,x2:24,y1:1,y2:13,class:'tm-cut'}));return m};
  if(u.test==='ok')f.append(h('p',{cls:'ra9r',role:'status'},mk(true),h('span',{},h('b',{},`Reached ${u.url} in ${u.ms} ms. `),`It is a Huddle relay, and it lets ${tn} in.`)));
  if(u.test==='key')f.append(h('p',{cls:'ra9r',role:'status'},mk(true,true),h('span',{},h('b',{},`It answered, and does not let ${tn} in yet. `),`It lets in only the teams given to it. Where it runs, add ${tn}\u2019s key: `,h('code',{cls:'mono'},'9F3C 2A71 0B4E'),'.')),h('div',{cls:'row9'},D.btn('Copy the key',()=>{},'k o s')));
  if(u.test==='bad')f.append(h('p',{cls:'ra9r',role:'alert'},mk(false),h('span',{},h('b',{},`${u.url} did not answer. `),'Check the address, that the server runs, and that its firewall lets computers in.')))}
 if(u.relay==='none')f.append(h('p',{cls:'f1s m'},'You can add a relay later, on This computer. The Team page says who cannot connect.'));
 const ready=u.relay&&!(u.relay==='own'&&u.test!=='ok');
 b.append(act(ready?D.btn(`Start ${tn}`,()=>{}):h('button',{cls:'k idle',disabled:'','aria-disabled':'true'},`Start ${tn}`),D.lnk('Back',()=>{})));
 return b}
/* a project: the name typed on the strand the two of you will share; its repositories pressed from those seen here */
function projBlock(T,u,mc){const f=D.field('big','Project name',{value:u.name,max:40});f.style.setProperty('--mine',mc);
 const repos=[['acme/billing','6 sessions here'],['acme/web','4 sessions here']];
 return h('div',{cls:'f1blk'},above(h('div',{cls:'f1repos',role:'group','aria-label':'Its repositories'},repos.map(([r,s])=>h('button',{cls:'f1repo','aria-pressed':String(u.repos.includes(r))},h('b',{cls:'mono'},r),h('span',{},s))))),h('div',{cls:'f1on'},f),act(D.btn('Make billing with bob',()=>{}),D.lnk('Cancel',()=>{})),below(sents(h('span',{cls:'m'},'Adding bob opens Huddle\u2019s window once.'))))}
}
