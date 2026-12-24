'use strict';
/* Both people's screens, drawn from the state of the list (world.js): one screen for a session, whoever looks at it and
   whatever moment it is. What stands here is only how a state looks; who did what, and when, is in WORLD.EV. */
{
const C=HUD.core,{h}=C,R=ROOM,W=WORLD,{RETRY,inside,cur,live}=W;
const say=t=>R.said(t),ink=t=>R.said(t,{ink:true}),un=(...k)=>h('div',{cls:'un9'},...k),field=(t,ph,cls)=>h('div',{cls:'fl9'+(cls?' '+cls:'')},t||h('span',{cls:'phx'},ph));
const Q=t=>'\u201c'+t+'\u201d';

/* Claude's answer in a column: the words, and a file's lines when it shows one (o.point: the line someone points at) */
const HEAD='Here is retry.py:';
const code=(rows,point)=>h('div',{cls:'codex9'},rows.map(([n,l])=>h('div',{cls:'ln9'+(point===n?' pt9':'')},h('span',{cls:'n'},String(n)),h('span',{cls:'t'},l))));
const writing=T=>{if(!T.words)return null;if(!T.code)return h('div',{cls:'said live9'},h('p',{},T.words));
 let rest=T.words;const out=[h('p',{},rest.slice(0,HEAD.length))];rest=rest.slice(HEAD.length+1);const rows=[];
 for(let i=0;i<RETRY.length&&rest.length;i++){const l=RETRY[i],k=l.trim()||'\u00b6',got=rest.slice(0,k.length);rows.push([i+1,l.trim()?l.slice(0,l.length-l.trimStart().length)+got:'']);rest=rest.slice(k.length+1)}
 if(rows.length)out.push(code(rows));if(rest.length)out.push(h('p',{},rest));return h('div',{cls:'said live9'},out)};
const whole=(T,point)=>T.code?h('div',{cls:'said live9 wholex'},h('p',{},HEAD),code(RETRY.map((l,i)=>[i+1,l]),point),h('p',{},T.said)):null;
/* the shape of what a turn changed: indent, length and sign of each line */
const shape=d=>d.map(l=>{const t=l.slice(1);return[t.length-t.trimStart().length,t.trim().length,l[0]]});

/* ---- who is where, in words ---- */
const drafts=(S,n,s)=>{const b=S.box[n+'@'+s];return b&&b.text.trim()?b:null/* one rule: a box with words in it is a draft, whatever became of a copy of them */};
const waiting=(S,s)=>S.sug.filter(g=>g.state==='waits'&&s.name==='web-bob').length;
function ends(S,s,me){const tiny=innerWidth<560,L=[];
 const guests=S.knock&&S.knock.s===s.name&&!s.members[S.knock.to]?[S.knock.to]:[];
 for(const n of [...guests,...s.lanes]){const you=n===me,m=s.members[n],e={name:n};L.push(e);
  if(guests.includes(n)){e.phrase='expected';continue}
  if(s.ended){e.phrase=s.host===n?(tiny?'ended it':'ended it '+s.ended.at):m&&m.left?'left '+m.leftAt:you||tiny?'followed':'was following';e.off=n!==s.host&&!you;continue}
  if(m&&m.left){e.phrase='left '+m.leftAt;e.off=true;continue}
  const d=s.driver===n;e.drives=d;
  const parts=[you?(d?'drive':'follow'):(d?'drives':'follows')];
  if(!you&&drafts(S,n,s.name)&&inside(s,me)){if(tiny)parts.length=0;parts.push('is writing')}
  const w=d?waiting(S,s):0;/* a phone has room for one word: my own count stands right under it, as the suggestion itself */if(w&&tiny&&!you)parts.length=0;if(w&&!(tiny&&(you||parts.includes('is writing'))))parts.push(tiny?`${w} waits`:`${w} suggestion${w>1?'s':''} wait${w>1?'':'s'}`);
  e.phrase=parts.join(', ');
  if(you&&!d&&s.host===n)e.btn=R.btn('Take back','k o s');
  if(you&&!d&&s.host!==n&&!S.wheel)e.btn=R.lnk('Ask to drive')}
 return L}

/* ---- the box, and what it says about who sees the words ---- */
function next(S,s,me){if(s.ended||!inside(s,me))return null;const b=S.box[me+'@'+s.name],text=b?b.text:'',d=s.driver===me,host=s.host===me;
 const x=d?{label:'You, next',btn:'Send to Claude'}:host?{label:s.driver+' drives',placeholder:`Your words stay here while ${s.driver} drives`,btns:h('span'),key:'Taking back sends nothing.'}:{label:'Your suggestion',placeholder:'Suggest something to '+s.driver,btn:'Suggest'};
 Object.assign(x,{mine:me,text,who:me});
 const others=[s.host,...Object.keys(s.members)].filter(n=>n!==me&&inside(s,n));
 if(drafts(S,me,s.name)&&others.length){const o=others.join(' and ');x.under=b.shown?[say(`${o} sees your words as you write.`),h('p',{cls:'say9'},R.lnk('Hide them'))]:[say(`${o} sees that you are writing, not the words.`),h('p',{cls:'say9'},R.lnk('Write unseen'),' \u00b7 ',R.lnk('Show the words'))]}
 return x}

/* ---- the right column: what waits first, then what others said, the form that is open, then what came of things ---- */
function column(S,s,me){const T=[],f=(S.field[me]||{text:''}).text,ui=S.ui[me],win=S.win[me],bobs=s&&s.name==='web-bob';let waits=0,post=false;const stop=(o,p)=>{waits++;const e=R.stop(o);if(p){post=true;e.classList.add('pst9')}T.push(e)},q=(who,o,w)=>{if(w)waits++;T.push(R.q(who,o))};
 /* a new right: the code for Huddle's window. When it answers someone, they still wait until the code is typed */
 if(win){if(bobs&&(S.wheel&&S.wheel.state==='asked'&&s.host===me||S.req&&S.req.state==='waits'&&S.req.who===me))waits++;T.push(R.wcode(win.code,win.what));if(win.note)T.push(h('div',{cls:'ask9'},h('label',{cls:'lbx'},'Note for bob, in the window'),field(f,'bob reads it with your answer')))}
 /* the knock */
 if(S.knock&&S.knock.to===me)if(S.knock.shown)stop({h3:`${S.knock.by} asks you to look at ${S.knock.s}`,p:S.knock.why,btns:[R.btn('Look','k s'),R.btn('In 10 minutes'),R.lnk('Not now')]});
 if(S.knock&&S.knock.by===me)T.push(ink(`Asked ${S.knock.to} to look at ${S.knock.s}.`),say(S.knock.shown?`On ${S.knock.to}\u2019s computer since ${S.knock.at}.`:`Sending to ${S.knock.to}\u2019s computer.`),un(R.lnk('Take it back')));
 /* the wheel */
 if(bobs&&S.wheel&&S.wheel.state==='asked'){const w=S.wheel;if(s.host===me&&!win)stop({h3:`${w.by} asks to drive web-bob`,p:`${w.by}\u2019s prompts go into your Claude Code without you. Claude\u2019s requests still come to you. You can take the wheel back at once.`,btns:[R.btn(`Let ${w.by} drive`,'k s'),R.lnk('Not now')]});
  if(w.by===me)T.push(ink(`You asked ${s.host} for the wheel of web-bob.`),un(R.lnk('Withdraw')))}
 if(bobs&&S.wheel&&S.wheel.state==='given'){const w=S.wheel;T.push(w.by===me?ink(`${s.host} lets you drive. You drive when this turn ends.`):ink(`${w.by} drives when this turn ends.`))}
 /* Claude asks to run something */
 const rq=S.req;if(bobs&&rq&&rq.state==='waits'&&!win){const t=s.turns[rq.turn],own=t.by===me;
  if(rq.who===rq.host){if(me===rq.host)stop({h3:'Claude asks you, in your terminal',cmd:rq.cmd,more:rq.said?`${rq.said.by} says: ${rq.said.words}.`:null,note:`In ${t.by}\u2019s turn. ${t.by} sees it. Answer it in Claude Code; Huddle cannot answer it for you.`},1);
   else if(!rq.said)stop({h3:`Claude waits for ${rq.who} to allow`,cmd:rq.cmd,btns:[R.btn(`Tell ${rq.who} it is fine`,'k s'),R.btn(`Tell ${rq.who} to deny`)],note:`${rq.who} answers in Claude Code on ${rq.who}\u2019s computer. Your word goes to ${rq.who}, not to Claude.`},1)}
  else if(rq.who===me)stop({h3:`${rq.host}\u2019s Claude wants to run, in ${own?'your':t.by+'\u2019s'} turn`,cmd:rq.cmd,more:[h('span',{cls:'ln1'},`Asked for: ${Q(t.text)}`),h('span',{cls:'ln1'},`This turn so far: ran ${t.runs.join(' and ')}, worked.`)],btns:[R.btn('Open the window','k s'),R.btn('Deny')],note:'No answer in 3 minutes is a no.'},1);
  else{const e=h('div',{cls:'q rq9'},h('small',{},`${rq.who} answers this one. Claude waits.`),h('div',{cls:'cmd9 mono'},rq.cmd),h('div',{},R.btn('Deny')),h('small',{cls:'s2'},`You let ${rq.who} allow what Claude asks to run in web-bob until it ends. You can still deny it yourself.`));e.style.setProperty('--who',C.col(rq.who));T.push(e)}}
 /* the agent asks a person */
 const a=S.ask;if(a&&a.state!=='answered'){if(a.by===me&&a.state==='held')stop({h3:`Your Claude wants to ask ${a.to}`,p:a.q,btns:[R.btn(`Send to ${a.to}`,'k s'),R.lnk('Do not send')],note:`Claude waits for your answer. Nothing goes to ${a.to} until you send it.`},1);
  if(a.by===me&&a.state==='sent')T.push(ink(`Sent to ${a.to}, from your Claude.`),say(`${a.to} is in ${S.at[a.to]}.`));
  if(a.to===me&&a.state==='sent')stop({h3:`${a.by}\u2019s Claude asks you, for ${a.by}`,p:a.q,form:field(f,'Your answer','inv9'),btns:[R.btn('Answer','k s'),R.lnk('Not now')],note:`Your answer goes to ${a.by}\u2019s Claude, and ${a.by} sees it.`})}
 if(a&&a.state==='answered'&&a.by===me&&S.k==='6')q(a.to,{small:`${a.to} answered your Claude`,p:a.a});
 /* messages */
 for(const m of S.msgs.filter(m=>m.now)){if(m.to===me&&m.state==='shown')q(m.by,m.agent?{small:`${m.by} wrote to your Claude`,p:m.text,btns:[R.btn('Give it to Claude','k s'),R.lnk('Answer '+m.by),R.lnk('Not now')],small2:'Claude gets it only if you give it.'}:{small:`${m.by} writes to you`,p:m.text,btns:[R.btn('Yes'),R.btn('Later'),R.btn('No'),R.lnk('Answer')]},1);
  if(m.by===me){const to=m.to+(m.agent?'\u2019s Claude':''),e=h('div',{cls:'msg9 sent9'},h('small',{},`You to ${to}, ${m.at}`),m.text,m.answer?h('span',{cls:'ans9'},h('b',{},m.answerBy+': '),m.answer):h('small',{},m.state==='sent'?'Sending.':m.state==='given'?`${m.to} gave it to Claude ${m.givenAt}.`:m.agent?`Shown to ${m.to} ${m.shownAt}.`:`In ${m.to}\u2019s Huddle since ${m.shownAt}.`));e.style.setProperty('--who',C.col(me));T.push(e)}}
 /* suggestions that wait for me, and words someone shows as they write them */
 if(bobs&&!s.ended){for(const g of S.sug.filter(g=>g.state==='waits')){if(s.driver===me&&g.by!==me){const no=ui&&ui.form==='aside'&&ui.id===g.id;q(g.by,no?{small:`${g.by} suggests`,p:g.text,btns:[field(f,`Why (${g.by} sees it)`,'why9b'),R.btn('Set aside','k s')]}:{small:`${g.by} suggests`,p:g.text,btns:[R.btn(`Send ${g.by}\u2019s to Claude`,'k s'),R.btn('Take into my prompt')],links:[R.lnk('Answer '+g.by),R.lnk('Not now')]},1)}
   if(g.by===me)T.push(say(`Your suggestion waits for ${s.driver}${S.sug.filter(x=>x.by===me).length>1?': '+Q(g.text):''}.`))}
  if(s.driver===me)for(const n of Object.keys(s.members)){const b=S.box[n+'@'+s.name];if(b&&b.shown&&inside(s,n))q(n,b.used?{small:`${n}\u2019s words, in your prompt`,p:b.text}:{small:`${n} writes for web-bob; you see the words`,p:b.text||'\u2026',btns:[R.btn('Take in')]})}}
 /* points */
 for(const p of S.points)if(p.by!==me&&bobs)q(p.by,p.put?{small:`${p.by}\u2019s point, in your prompt`,code:`${p.line}  ${RETRY[p.line-1]}`,p:p.why,small2:'It stays until the next turn ends.'}:{small:`${p.by} points at ${p.file}, line ${p.line}, in Claude\u2019s answer`,code:`${p.line}  ${RETRY[p.line-1]}`,p:p.why,btns:[R.btn('Put in my prompt')],links:[R.lnk('Open the turn')]});
 if(S.why&&S.why.to===me&&S.k==='5')q(S.why.by,{small:`${S.why.by} says why`,p:S.why.text});
 if(rq&&rq.state==='allowed'&&rq.by!==rq.host&&me===rq.host&&S.k==='8b')q(rq.by,{small:`${rq.by} allowed it, ${rq.at}`,p:rq.note});
 /* the form I have open */
 const form=(title,ph,go,o={})=>T.push(h('div',{cls:'ask9'},title?h('h3',{},title):null,o.mid,o.lab?h('label',{cls:'lbx'},o.lab):null,field(f,ph,'bob9'),o.more?say(o.more):null,h('div',{cls:'btns9'},R.btn(go,f?'k s':'k s idle'),R.lnk('Not now'))));
 if(ui&&ui.form==='ask')form('Ask someone in to look at web-bob','What should they look at?',`Ask ${ui.to||'\u2026'}`,{lab:'Why (they read it first)',mid:h('div',{cls:'pp9'},['alice','carol'].map(n=>R.btn(n,'k o s'+(ui.to===n?' onx':''))))});
 if(ui&&ui.form==='write')form(`Write to ${ui.to}`,`To ${ui.to}`,'Send',{more:ui.to!=='alice'?'alice reads it first and decides whether Claude gets it.':null});
 if(ui&&ui.form==='decide')form('Write down what you decided','What did you decide?','Write it down');
 if(ui&&ui.form==='why')form(null,`${ui.to} reads it only if you send it`,`Send to ${ui.to}`,{lab:`Why, for ${ui.to} (optional)`});
 if(ui&&ui.form==='end')T.push(R.stop({/* my own question to myself: nobody waits, so the tab does not count it */h3:'End web-bob for everyone?',p:'alice keeps what they saw. Your Claude Code goes on as before.',btns:[R.btn('End it','k s'),R.lnk('Not now')]}));
 /* since you left; what came of things */
 if(S.since&&!S.record){const x=S.since;T.push(h('div',{cls:'since9'},h('h3',{},`Since you left (${x.minutes} minutes)`),h('p',{},`${x.host} drove ${x.turns} turn${x.turns===1?'':'s'}.`),x.aside.map(g=>h('p',{},`Your suggestion ${Q(g.text)} was set aside: ${g.why}.`)),x.decided.map(d=>h('p',{},`Decided: ${d.text}.`)),h('div',{cls:'btns9'},R.lnk('Read the record'))))}
 if(S.record)T.push(...record(S,s,me));else for(const l of S.lines)T.push(l.ink?ink(l.text):say(l.text));
 if(!S.record&&s.ended&&!ui)T.push(un(R.btn('Read the record')));
 if(!s.ended&&!inside(s,me))T.push(un(R.btn('Look again')));
 /* what I can start here, when nothing is open */
 if(bobs&&s.host===me&&!s.ended&&!T.length){if(S.k==='1')T.push(un(R.lnk('Ask someone in')));}
 if(bobs&&S.k==='9'&&s.host===me&&!s.ended&&!ui&&!s.decided.length)T.push(un(R.lnk('Write down a decision')))
 if(bobs&&S.k==='7'&&me==='bob'&&!ui){const to=S.msgs.some(m=>m.now);T.push(un(to?null:[R.lnk('Write to alice'),' \u00b7 '],S.msgs.filter(m=>m.now).length<2?R.lnk('Write to alice\u2019s Claude'):null))}
 return{T,waits,post}}
function record(S,s,me){const r=W.record(S,s.name),L=[],row=(t,...d)=>{if(d.length)L.push(h('dt',{},t),...d.map(x=>h('dd',{},x)))};
 const span=t=>t.n===1||t.first===t.last?t.first:`${t.first} to ${t.last}`,n=(k,w)=>k+' '+w;
 row(`${s.name}, ${r.from} to ${r.to}`,r.people.join(', '));
 row('Turns',r.turns.map(t=>`${t.name} ${t.n} (${span(t)})`).join(', '));
 row('Suggestions',...r.sug.map(x=>{const g=x.all,A=[],k=st=>g.filter(y=>y.state===st);const ch=k('sent').filter(y=>y.changed).length,w=k('sent').length-ch;if(ch)A.push(n(ch,'sent changed'));if(w)A.push(n(w,'sent as written'));const as=k('aside');if(as.length)A.push(`${as.length} set aside`);return`${x.name} ${g.length}: ${A.join(', ')}`}),...S.sug.filter(g=>g.state==='aside').map(g=>h('span',{cls:'as9'},`${Q(g.text)}: ${g.why}`)));
 row('Allowed for someone',...r.allowed.map(a=>`${a.by} allowed ${a.short} (${a.at}, ${Q(a.note)})`));
 row('Decided',...r.decided.map(d=>`${d.text} (${d.by}, ${d.at})`));
 row('Open',...r.open.map(g=>`${g.by}\u2019s suggestion ${Q(g.text)} has no answer`));
 row('Changed',Object.entries(r.changed).map(([f,[a,b]])=>`${f} +${a}${b?` \u2212${b}`:''}`).join(', '));
 return[h('dl',{cls:'rec9p'},L),say('Counted from what happened; kept on this computer.')]}

/* ---- the screen ---- */
function screen(k,t,me){const S=W.state(k,t,me),s=S.s[S.at[me]],host=s.host===me,turn=S.zoom[me]==='Turn'&&inside(s,me);
 const lagHost=host?0:W.NET;
 const col=column(S,s,me),turns=s.turns.map((T,i)=>{const nw=i===cur(s),pt=S.points.find(p=>p.turn===i&&(p.by===me||p.by!==me));
  let el=null;if(T.live)el=writing(T);else if(nw)el=whole(T,pt?pt.line:null);
  if(nw&&turn&&el&&T.code&&!T.live)pointing(el,S,me);
  return{by:T.by,at:T.at,text:T.text,note:T.note,live:T.live,steps:T.live&&T.steps.length?T.steps:null,said:T.live?'':T.said,saidEl:el,ran:T.runs.length?[...new Set(T.runs)].join(', ')+' worked':null,files:Object.fromEntries(Object.entries(T.files).map(([f,d])=>[f,shape(d)])),tools:T.tools,drv:T.drv}});
 const v={me,title:s.name,project:'web',where:`, Claude Code on ${host?'your':s.host+'\u2019s'} computer`,leave:s.ended||!inside(s,me)?null:host?'End session':'Leave',zoom:turn?'Turn':'Session',level:turn?'turn':null,turns,
  files:[...new Set(turns.flatMap(x=>Object.keys(x.files)))],lanes:[...(S.knock&&S.knock.s===s.name&&!s.members[S.knock.to]?[S.knock.to]:[]),...s.lanes],
  members:[{name:s.host,from:'start'},...Object.entries(s.members).map(([name,m])=>({name,turn:m.at.turn,f:m.at.f}))],
  gaps:Object.entries(s.members).flatMap(([name,m])=>[...m.spans.map(x=>({name,...x})),...(m.left?[{name,from:m.left,to:null}]:[])]),
  /* the driver's lane is the lower one: a handover is a crossing */
  drives:s.drives,ends:ends(S,s,me),expected:S.knock&&S.knock.s===s.name?[{name:S.knock.to}]:[],
  bells:s.name==='web-bob'?S.sug.map(g=>({name:g.by,turn:g.turn,f:g.f,kind:g.state,to:g.to})):[],
  points:s.name==='web-bob'?S.points.map(p=>({name:p.by,turn:p.turn,f:p.f})):[],
  next:next(S,s,me),todo:col.T,post:col.post,tab:col.waits?`(${col.waits}) Huddle`:'Huddle',press:S.press};
 v.laneSeq=s.drives.map((d,i)=>[i?{turn:d.turn,f:d.f}:-1e9,Object.fromEntries([...v.lanes.filter(n=>n!==d.name),d.name].map((n,j)=>[n,j]))]);
 /* the newest column opens when its turn begins; a session one comes into opens the same way */
 const N=s.turns[cur(s)],e=W.EV.filter(x=>x.m===k&&x.by===me&&x.act==='look'&&x.t>=0&&x.t<=t).pop();
 if(N&&N.new&&N.t0>=0&&!(k==='9'&&N.t0===9.5))v.open=W.ease((t-N.t0-(N.by===me?0:W.NET))/.6);
 if(S.record)v.focus='.rec9p';else if(turn)v.focus='.pw9,.why9,.ln9.hov9,.ln9.pt9';
return v}
/* the Turn view: "Point here" at the line under the pointer, then a field for why, then what was said */
function pointing(el,S,me){const l=[...el.querySelectorAll('.ln9')],ui=S.ui[me],p=S.points.find(x=>x.by===me),f=(S.field[me]||{text:''}).text;
 if(p){l[p.line-1].after(h('p',{cls:'say9 pw9'},`You point at line ${p.line}: ${Q(p.why)}. bob sees it${p.put?' and put it in the prompt':''}; it fades when the next turn ends.`));return}
 if(ui&&ui.form==='point'){l[ui.line-1].classList.add('pt9');l[ui.line-1].after(h('div',{cls:'why9'},field(f,'Say why (bob sees it)'),R.btn('Point',f?'k s':'k s idle')));return}
 if(S.hover[me]){const x=l[S.hover[me]-1];x.classList.add('hov9');x.append(h('button',{cls:'w lnk'},'Point here'))}}

const both=(alice,bob)=>({alice:'alice, on Huddle\u2019s page, '+alice,bob:'bob, on Huddle\u2019s page, '+bob}),M=W.moments;
/* length: until just after the last thing happens */
const lengthOf=k=>Math.ceil(Math.max(...W.EV.filter(e=>e.m===k&&e.t<1e6).map(e=>e.t+(e.act==='type'?e.text.length/e.cps:0)))+4.5);
const add=(k,title,people)=>{M[k]={title,people,length:lengthOf(k),view:(t,me)=>screen(k,t,me)}};
add('1','\u201cCome and look at this\u201d',both('in web-alice','in web-bob'));
add('2','Following along, and pointing at a line',both('follows web-bob','drives web-bob'));
add('3','Writing at the same time',both('follows','drives'));
add('4','Suggesting, and what becomes of it',both('follows','drives'));
add('5','Handing over the wheel, asking for it, taking it back',both('follows, then drives','drives, then takes back'));
add('6','Stuck, and bob\u2019s Claude asks alice',both('back in web-alice since 13:09','in web-bob'));
add('7','Messages, and how the answer finds its way back',both('in web-alice','in web-bob'));
add('8','Approving something risky for someone: the plain way',both('drives web-bob since 13:13','hosts web-bob'));
add('8b','Approving something risky for someone: the handed way',both('drives web-bob; bob lets alice allow commands since 13:15','hosts web-bob'));
add('9','Leaving, coming back, ending',both('leaves 13:18, comes back twelve minutes later','hosts web-bob'));
M['10']={title:'Three people: two in Claude Code, one in Codex, none on the page',length:52,w:880,h:640,
 people:{carol:'carol, in Codex (footer served by Huddle)',alice:'alice, in Claude Code (band and pane)',bob:'bob, in Claude Code (band)'},
 screen:{carol:'term.html',alice:'term.html',bob:'term.html'},view:()=>null};
M['1ag']={title:'Come and look, elsewhere: bob in Claude Code, alice in the Antigravity CLI',length:16,w:880,h:560,
 people:{bob:'bob, in Claude Code (band)','alice-agy':'alice, in the Antigravity CLI (its status line, served by Huddle)'},
 screen:{bob:'term.html','alice-agy':'term.html'},view:()=>null};
}
