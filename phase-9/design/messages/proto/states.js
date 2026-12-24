'use strict';
/* Every state, each at index.html?s=NAME (add &theme=dark). Without ?s: the list. The page builds these states from
   the daemon's answers; here they start from data.js, and then pressing works: take a session out or put it back,
   choose who in the sentence, not woken, shown on a screen, show the sessions outside, send, write another; for held
   ones, leave one out, pass on, refuse. */
{
const C=HUD.core,D=HUD.draw,M=HUD.msg,B=HUD.back,SM=HUD.sample,{h}=C;
const q=new URLSearchParams(location.search),ST=q.get('s');
if(q.get('theme'))document.documentElement.dataset.theme=q.get('theme');
const P_ALL=['alice/error-pages','alice/retry-timeouts','bob/cache-warmup','carol/webhook-docs','dana/refund-emails','eli/faster-ci'];
const ID={'alice/error-pages':'ep','alice/retry-timeouts':'rt','bob/cache-warmup':'cw','carol/webhook-docs':'wd','dana/refund-emails':'re','eli/faster-ci':'fc'};
const at=m=>SM.T(14,m);
const HOW={project:'everyone in payments-api',all:'every session you can reach',choose:'sessions you choose','person:alice':'everything you run'};
const howWords=k=>HOW[k]||`everything ${k.split(':')[1]} runs`;
const base=x=>({mode:'write',how:'project',chosen:new Set(P_ALL),text:'',files:[],fyi:false,notify:false,check:SM.WILL,phase:'draft',...x});
const RES1={'alice/error-pages':{st:'given',at:at(21)},'alice/retry-timeouts':{st:'given',at:at(21)},'bob/cache-warmup':{st:'given',at:at(21)},'carol/webhook-docs':{st:'inbox',at:at(21)},'dana/refund-emails':{st:'offline',machine:'dana-desktop',since:SM.T(11,40),at:at(21)},'eli/faster-ci':{st:'held',at:at(21)}};
const RES2={...RES1,'alice/retry-timeouts':{st:'answered',at:at(23),text:'Understood. I stay on fix/409-final and do not push to main.'},'carol/webhook-docs':{st:'given',at:at(22)},'eli/faster-ci':{st:'given',at:at(23)}};
const BOB={from:'bob/terminal',person:'bob',agent:null,machine:'bob-mbp',at:SM.SHOWN.at,text:SM.SHOWN.text,to:'screen'};
const BOBAG={from:'bob/cache-warmup',person:'bob',agent:'claude-code',session:'cache-warmup',machine:'bob-mbp',at:SM.ASKED.at,text:SM.ASKED.text,to:'retry-timeouts'};
const ANSWER='Yes, at 14:40. retry-timeouts does not need every key; every 30 seconds is fine.';
const W1=()=>M.waitShown(SM.SHOWN),WH=()=>M.waitHeld(),WC=()=>M.waitCompare();
const sentArrive={ep:'dot',rt:'dot',cw:'dot',wd:'ring',fc:'bar'};
const H0=x=>({chosen:new Set(SM.HELD.map(m=>m.id)),phase:'held',...x});
const MANY=x=>base({sessions:SM.MANY,inP:()=>true,check:SM.MANYWILL,how:'all',chosen:new Set(SM.MANY.map(s=>s.address)),text:'Main is green again since 14:40. Rebase on it before you push.',...x});
const ONE={'bob/cache-warmup':{will:'now'}};

/* name: [title, page, the panel's first state (write or held), options] */
const S={
 'idea-route':['A. How far it goes (kept): each line runs as far as the message gets','project',()=>base({text:SM.TEXT})],
 'idea-fork':['B. The fork (the first version): small ends on a hook','v1',null],
 'idea-day':['C. On the day: your strand turns into each session (the first version\u2019s study)','v1',null],
 'w-open':['First sight: everyone in payments-api, and how far it goes at each','project',()=>base({motion:'draw'})],
 'w-asking':['While Huddle asks each computer','project',()=>base({check:null,text:SM.TEXT})],
 'w-ready':['Written, ready to send to six','project',()=>base({text:SM.TEXT})],
 'w-pick':['Who gets it: the choices open in the sentence','project',()=>base({text:SM.TEXT}),{after:r=>r.querySelector('.mw9to .pick')?.click()}],
 'w-leftout':['eli\u2019s faster-ci taken out by pressing it','project',()=>base({text:SM.TEXT,how:'choose',chosen:new Set(P_ALL.filter(a=>a!=='eli/faster-ci')),motion:'out:eli/faster-ci'})],
 'w-outside':['Sessions you choose: one outside the project too','project',()=>base({text:SM.TEXT,how:'choose',chosen:new Set([...P_ALL,'bob/ledger-export'])})],
 'w-person':['Everything bob runs','project',()=>base({how:'person:bob',text:'Before 15:00, stop anything that asks the payments database more than once a minute.',chosen:new Set(['bob/cache-warmup','bob/ledger-export']),open:{outside:true}})],
 'w-nobody':['Everything dana runs: none of dana\u2019s agents runs now','project',()=>base({how:'person:dana',text:'',chosen:new Set(),nobody:'None of dana\u2019s agents runs with Huddle now: dana-desktop is away since 11:40.'})],
 'w-one':['One session, and on bob\u2019s screen too','project',()=>base({how:'choose',notify:true,check:ONE,text:'Your warmup asks the payments database for every key every 2 seconds. Please make it every 30 seconds before 15:00.',chosen:new Set(['bob/cache-warmup'])})],
 'w-one-sent':['Sent to one: shown on bob\u2019s screen, or not','project',()=>base({how:'choose',notify:true,check:ONE,text:'Your warmup asks the payments database for every key every 2 seconds. Please make it every 30 seconds before 15:00.',chosen:new Set(['bob/cache-warmup']),phase:'sent',sentAt:at(21),result:{'bob/cache-warmup':{st:'given',at:at(21)}},screen:{'bob/cache-warmup':{shown:false,why:'bob-mbp has no desktop to show it on'}},howWords:'bob\u2019s cache-warmup',motion:'send'}),{arrive:{cw:'dot'}}],
 'w-pause':['Not woken: each at its next pause','project',()=>base({fyi:true,text:'For when you next stop: main is green again since 14:40.'})],
 'w-files':['With two files: eli-laptop takes no files','project',()=>base({text:'The new retry table. Use these limits from now on; timeouts.toml replaces the old values.',files:SM.FILES})],
 'w-file-bad':['A file that cannot go','project',()=>base({text:'The new retry table. Use these limits from now on.',files:SM.FILES.slice(0,1),fileErr:'deploy.zip is not a text file. Only text goes with a message: code, notes, logs, settings.'})],
 'w-file-big':['Files over the limits','project',()=>base({text:'The full log of the 14:05 failure, and the retry table.',files:[{name:'migration-14-05.log',size:317440},{name:'retry-limits.md',size:3210}],fileErr:'migration-14-05.log is 310 KB; a file can be at most 256 KB. Take it off, or send a part of it.'})],
 'w-many':['Twenty sessions: every one you can reach','project',()=>MANY({})],
 'w-none':['No session to write to has run in the project','project-empty',()=>base({none:true,chosen:new Set()})],
 'w-sending':['Sending to six','project',()=>base({text:SM.TEXT,phase:'sending'})],
 'w-sent':['Sent: how far it went at each','project',()=>base({text:SM.TEXT,phase:'sent',sentAt:at(21),result:RES1,motion:'send'}),{arrive:sentArrive}],
 'w-sent-later':['Two minutes later: an answer, eli passed it on, carol\u2019s took it','project',()=>base({text:SM.TEXT,phase:'sent',sentAt:at(21),result:RES2}),{arrive:{...sentArrive,wd:'dot',fc:'dot'}}],
 'w-sent-files':['Sent with files: eli\u2019s was refused','project',()=>base({text:'The new retry table. Use these limits from now on; timeouts.toml replaces the old values.',files:SM.FILES,phase:'sent',sentAt:at(21),result:{...RES1,'eli/faster-ci':{st:'refused',at:at(21),why:'eli-laptop runs an older Huddle that takes no files.'}}}),{arrive:{...sentArrive,fc:null}}],
 'w-error':['Huddle did not answer: nothing sent, the text kept','project',()=>base({text:SM.TEXT,err:'Huddle on this computer did not answer. Nothing was sent; what you wrote is still here.'})],
 'a-wait':['Team: bob wants you to see this','team',null,{waits:()=>[W1(),WH(),WC()],shown:{bob:SM.SHOWN.at},marks:{alice:[{kind:'held',at:SM.T(10,5)}]}}],
 'a-answer':['Answer bob','team',()=>({mode:'answer',reply:BOB,chosen:new Set(['bob/terminal']),text:ANSWER,check:{'bob/terminal':{will:'now'}},phase:'draft'}),{waits:()=>[W1(),WH(),WC()],panel:1,shown:{bob:SM.SHOWN.at}}],
 'a-answered':['Answered: the wait is gone; it waits on bob\u2019s page','team',()=>({mode:'answer',reply:BOB,chosen:new Set(['bob/terminal']),text:ANSWER,phase:'sent',sentAt:at(22),result:{'bob/terminal':{st:'given',at:at(22)}},motion:'send'}),{waits:()=>[WH(),WC()],panel:1,answered:at(22)}],
 'a-bob':['bob\u2019s page: alice answered','team-bob',null,{waits:()=>[M.waitShown({from:'alice/terminal',at:at(22),text:ANSWER},{answer:true})],shownToBob:at(22)}],
 'a-agent':['Answer bob\u2019s Claude Code, which asked you','project',()=>({mode:'answer',reply:BOBAG,chosen:new Set(['bob/cache-warmup']),text:'No: retry-timeouts pins 4.x for the pool timeout. Stay on 4.x until I move it, tomorrow.',check:{'bob/cache-warmup':{will:'now'}},phase:'draft'})],
 'a-seen':['After Seen: the wait is gone','team',null,{waits:()=>[WH(),WC()]}],
 'h-panel':['Four held for you, at once','team',()=>H0(),{waits:()=>[WC()],panel:1,marks:{alice:[{kind:'held',at:SM.T(10,5)},{kind:'held',at:SM.T(11,32)},{kind:'held',at:SM.T(12,41)},{kind:'held',at:SM.T(13,50)}]}}],
 'h-leftout':['One left out of the four','team',()=>H0({chosen:new Set(['m1','m3','m4'])}),{waits:()=>[WC()],panel:1}],
 'h-code':['Passing on: the code for Huddle\u2019s window','team',()=>H0({phase:'code'}),{waits:()=>[WC()],panel:1}],
 'h-passed':['Passed on: the bars lift, each line runs on','team',()=>H0({phase:'passed',motion:1}),{waits:()=>[WC()],panel:1}],
 'h-sure':['Refuse all four?','team',()=>H0({phase:'sure'}),{waits:()=>[WC()],panel:1}],
 'h-refused':['Refused: their senders were told','team',()=>H0({phase:'refused'}),{waits:()=>[WC()],panel:1}],
 'h-limit':['Too many windows in 10 minutes','team',()=>H0({phase:'limit'}),{waits:()=>[WC()],panel:1}],
 'h-nowin':['No window can open on this computer','team',()=>H0({nowin:1}),{waits:()=>[WC()],panel:1,nowin:1}],
 'h-program':['Refused by a program, not on a page','team',null,{waits:()=>[M.waitProgram(true),WC()]}],
};
HUD.states=S;

/* ---------- the page around it ---------- */
const nar=()=>document.documentElement.clientWidth<900;
function header(pg){const h1=C.$('header h1'),w=C.$('#where');
 if(/^team/.test(pg)){h1.textContent='acme';w.textContent='5 people, 4 here'}else{h1.textContent='payments-api';w.replaceChildren('storefront 1 live')}
 const z=/^team/.test(pg)?'team':'project';for(const b of document.querySelectorAll('#zoom button'))b.setAttribute('aria-pressed',String(b.dataset.z===z));
 requestAnimationFrame(()=>{const b=C.$(`#zoom [data-z=${z}]`),i=C.$('#zoom i');i.style.width='1px';i.style.transform=`translateX(${b.offsetLeft}px) scaleX(${b.offsetWidth})`})}
function people(root,open){root.append(h('ul',{cls:'pp9','aria-label':'People in this project'},[['bob','can drive, lets you watch'],['carol',''],['dana','can approve, away'],['eli','']].map(([p,t])=>{const li=h('li',{},h('b',{},p),t?' '+t:'');li.style.setProperty('--who',C.col(p));return li}),h('li',{},h('button',{cls:'lnk'},'acme/payments, acme/payments-docs')),h('li',{},h('button',{cls:'lnk'+(open?' wr':''),'aria-label':'Write to the sessions in payments-api','aria-expanded':String(!!open)},'Write to them'))))}

/* the panel's state lives here, so pressing redraws it */
let st=null,side=null;
function panelNode(){return st.held?M.held(st.o):M.compose(st.o)}
function redraw(motion){if(!side)return;st.o.motion=motion||null;side.replaceChildren(panelNode());dayAgain()}
let dayAgain=()=>{};
function wire(o){o.on={
 toggle:a=>{const was=o.chosen.has(a);was?o.chosen.delete(a):o.chosen.add(a);o.how='choose';redraw(was?'out:'+a:a)},
 how:v=>{o.how=v;const L=o.sessions||SM.TO.sessions;o.chosen=new Set(L.filter(s=>v==='all'||v==='choose'?(v==='all'||o.chosen.has(s.address)):v==='project'?/acme\/payments/.test(s.repo):s.person===v.split(':')[1]).filter(s=>s.live||s.person==='dana'||v==='project').map(s=>s.address));
  if(v.startsWith('person:dana')){o.chosen=new Set();o.nobody='None of dana\u2019s agents runs with Huddle now: dana-desktop is away since 11:40.'}else o.nobody=null;redraw('draw')},
 fyi:v=>{o.fyi=v;redraw()},notify:v=>{o.notify=v;redraw()},outside:()=>{o.open={...o.open,outside:true};redraw()},
 unfile:n=>{o.files=o.files.filter(f=>f.name!==n);o.fileErr=null;redraw()},file:()=>{},
 send:()=>{if(!o.chosen.size)return;o.phase='sending';redraw();setTimeout(()=>{o.phase='sent';o.sentAt=at(21);o.howWords=howWords(o.how);o.result=Object.fromEntries([...o.chosen].map(a=>{const w=(o.check||{})[a]||{will:'now'};return[a,w.will==='now'||w.will==='pause'?{st:o.fyi?'pause':'given',at:at(21)}:w.will==='offline'?{st:'offline',machine:w.machine,since:w.since,at:at(21)}:{st:w.will,at:at(21),why:w.why}]}));redraw('send')},700)},
 again:()=>{Object.assign(o,{phase:'draft',text:'',files:[],result:null,fileErr:null,err:null});redraw('draw')},close:()=>{}}}
function wireHeld(o){o.on={toggle:id=>{o.chosen.has(id)?o.chosen.delete(id):o.chosen.add(id);redraw()},pass:()=>{o.phase='code';redraw()},refuse:()=>{o.phase='sure';redraw()}}}

function draw(){const s=S[ST];HUD.state=s?.[3]?.nowin?{window:{ok:false,why:'Huddle cannot open its window on this computer: it runs on a server with no screen.'}}:{};const root=C.$('#p9');root.replaceChildren();C.$('#side9')?.remove();side=null;
 if(!s){contents(root);return}
 const[title,pg,panel,opt={}]=s;header(pg);
 if(pg==='v1'){root.append(h('p',{cls:'say m'},'The first version\u2019s pictures: ',h('a',{href:'../judge/first/final/'+(ST==='idea-fork'?'idea-fork':'idea-day')+'-1440.png'},'open')));return}
 if(panel){const o=panel();st={held:!!o.phase&&/held|code|sure|passed|refused|limit/.test(o.phase)&&!o.mode,o};if(st.held)wireHeld(o);else wire(o);
  side=h('aside',{id:'side9','aria-label':'Panel',cls:nar()?'in':''});side.append(panelNode())}
 if(opt.nowin)root.append(D.winNote());
 root.classList.toggle('withside9',!!side&&!nar());
 if(pg==='project'||pg==='project-empty'){people(root,!!side);if(side&&nar())root.append(side);
  const dayBox=h('div',{});root.append(dayBox);
  dayAgain=()=>{const L=st?.o,chosen=L&&L.mode!=='answer'&&!st.held?new Set([...L.chosen].map(a=>ID[a]).filter(Boolean)):L?.mode==='answer'?new Set(['cw']):null;
   dayBox.replaceChildren();if(pg==='project-empty'){dayBox.append(h('p',{cls:'big dy9e'},'Nobody has worked in payments-api yet. A session started in acme/payments shows here.'));return}
   const arrive=L?.phase==='sent'?(opt.arrive||Object.fromEntries([...L.chosen].map(a=>[ID[a],'dot']).filter(x=>x[0]))):null;
   B.day(dayBox,{right:side&&!nar()?360:0,dim:side?chosen:null,arrive,motion:L?.motion==='send'})};
  dayAgain();if(side&&!nar())document.body.append(side)}
 else{if(side&&nar())root.append(side);
  const wrap=h('div',{cls:'tmw'+(side&&!nar()?' withside':'')});root.append(wrap);
  B.team(wrap,{waits:opt.waits?opt.waits():[],col:side&&!nar(),marks:opt.marks||{alice:[{kind:'held',at:SM.T(10,5)}]},bob:pg==='team-bob',shown:opt.shown,answered:opt.answered,shownToBob:opt.shownToBob});
  if(side&&!nar()){document.body.append(side);wrap.classList.add('dim')}}
 if(opt.after)requestAnimationFrame(()=>requestAnimationFrame(()=>opt.after(document)))}

function contents(root){C.$('header h1').textContent='Messages';C.$('#where').textContent='every state';
 root.append(h('ol',{cls:'toc9'},Object.entries(S).map(([k,v])=>h('li',{},h('a',{href:'?s='+k},k),' ',v[0]))))}
draw();
let lastW=innerWidth;addEventListener('resize',()=>{if(innerWidth!==lastW){lastW=innerWidth;draw()}});
}
