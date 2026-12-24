'use strict';
/* Every state, each at index.html?s=NAME (add &theme=dark). Without ?s: the list. The page builds these states from
   the daemon's answers; here they are set up from data.js. Pressing works for the main path: take a session out or put
   it back, choose who in the sentence, send, write another; the rest are reached by their name. */
{
const C=HUD.core,D=HUD.draw,M=HUD.msg,B=HUD.back,SM=HUD.sample,{h}=C;
const q=new URLSearchParams(location.search),ST=q.get('s');
if(q.get('theme'))document.documentElement.dataset.theme=q.get('theme');
const P_ALL=['alice/error-pages','alice/retry-timeouts','bob/cache-warmup','carol/webhook-docs','dana/refund-emails','eli/faster-ci'];
const ID={'alice/error-pages':'ep','alice/retry-timeouts':'rt','bob/cache-warmup':'cw','carol/webhook-docs':'wd','dana/refund-emails':'re','eli/faster-ci':'fc'};
const at=m=>SM.T(14,m);
const base=x=>({mode:'write',how:'project',chosen:new Set(P_ALL),text:'',files:[],fyi:false,notify:false,check:SM.WILL,phase:'draft',...x});
const RES1={'alice/error-pages':{st:'given',at:at(21)},'alice/retry-timeouts':{st:'given',at:at(21)},'bob/cache-warmup':{st:'given',at:at(21)},'carol/webhook-docs':{st:'inbox',at:at(21)},'dana/refund-emails':{st:'offline',machine:'dana-desktop',since:SM.T(11,40)},'eli/faster-ci':{st:'held',at:at(21)}};
const RES2={...RES1,'alice/retry-timeouts':{st:'answered',at:at(23),text:'Understood. I stay on fix/409-final and do not push to main.'},'carol/webhook-docs':{st:'given',at:at(22)},'eli/faster-ci':{st:'given',at:at(23)}};
const BOB={from:'bob/terminal',person:'bob',agent:null,machine:'bob-mbp',at:SM.SHOWN.at,text:SM.SHOWN.text,to:'screen'};
const BOBAG={from:'bob/cache-warmup',person:'bob',agent:'claude-code',session:'cache-warmup',machine:'bob-mbp',at:SM.ASKED.at,text:SM.ASKED.text,to:'retry-timeouts'};
const W1=()=>M.waitShown(SM.SHOWN),WH=()=>M.waitHeld(),WC=()=>M.waitCompare();
const sentArrive={ep:'dot',rt:'dot',cw:'dot',wd:'ring',re:'ring',fc:'bar'};
const H0=x=>({chosen:new Set(SM.HELD.map(m=>m.id)),phase:'held',...x});

/* name: [title, page, what goes in the panel, options] */
const S={
 'idea-fork':['A. The fork: your strand forks to each session, its end says what happens','project',()=>M.compose(base({text:SM.TEXT}))],
 'idea-day':['B. On the day: your strand runs down beside now and turns into each session','idea-day',null],
 'idea-clock':['C. When it arrives: a column for each moment it can reach the agent','idea-clock',null],
 'w-open':['Write, first sight: everyone in payments-api, what will happen at each','project',()=>M.compose(base({motion:'draw'}))],
 'w-asking':['Write, while Huddle asks each computer','project',()=>M.compose(base({check:null}))],
 'w-ready':['Written, ready to send to six','project',()=>M.compose(base({text:SM.TEXT}))],
 'w-pick':['Who gets it: the choices in the sentence','project',()=>M.compose(base({text:SM.TEXT})),{after:r=>r.querySelector('.wr9to .pick')?.click()}],
 'w-leftout':['eli\u2019s faster-ci taken out by pressing it','project',()=>M.compose(base({text:SM.TEXT,chosen:new Set(P_ALL.filter(a=>a!=='eli/faster-ci'))}))],
 'w-outside':['Sessions you choose: outside the project too','project',()=>M.compose(base({text:SM.TEXT,how:'choose',chosen:new Set([...P_ALL,'bob/ledger-export'])}))],
 'w-person':['Everything bob runs','project',()=>M.compose(base({how:'person:bob',text:'Before 15:00, stop anything that asks the payments database more than once a minute.',chosen:new Set(['bob/cache-warmup','bob/ledger-export'])}))],
 'w-one':['One session, and shown on bob\u2019s screen too','project',()=>M.compose(base({how:'choose',notify:true,text:'Your warmup asks the payments database for every key every 2 seconds. Please make it every 30 seconds before 15:00.',chosen:new Set(['bob/cache-warmup']),motion:'notify'}))],
 'w-pause':['Not woken: each agent gets it at its next pause','project',()=>M.compose(base({fyi:true,text:'For when you next stop: main is green again since 14:40.'}))],
 'w-files':['With two files: eli-laptop takes no files','project',()=>M.compose(base({text:'The new retry table. Use these limits from now on; timeouts.toml replaces the old values.',files:SM.FILES}))],
 'w-file-bad':['A file that cannot go','project',()=>M.compose(base({text:'The new retry table. Use these limits from now on.',files:SM.FILES.slice(0,1),fileErr:'deploy.zip is not a text file. Only text goes with a message: code, notes, logs, settings.'}))],
 'w-none':['No session to write to is running','project-empty',()=>M.compose(base({none:true,chosen:new Set()}))],
 'w-sending':['Sending to six','project',()=>M.compose(base({text:SM.TEXT,phase:'sending'}))],
 'w-sent':['Sent: what happened at each','project',()=>M.compose(base({text:SM.TEXT,phase:'sent',sentAt:at(21),result:RES1,motion:'send'})),{arrive:sentArrive}],
 'w-sent-later':['Two minutes later: an answer, eli passed it on, carol\u2019s took it','project',()=>M.compose(base({text:SM.TEXT,phase:'sent',sentAt:at(21),result:RES2})),{arrive:{...sentArrive,wd:'dot',fc:'dot'}}],
 'w-sent-files':['Sent with files: eli\u2019s was refused','project',()=>M.compose(base({text:'The new retry table. Use these limits from now on; timeouts.toml replaces the old values.',files:SM.FILES,phase:'sent',sentAt:at(21),result:{...RES1,'eli/faster-ci':{st:'refused',why:'eli-laptop runs an older Huddle that takes no files.'}}}))],
 'w-error':['Huddle did not answer: nothing sent, the text kept','project',()=>M.compose(base({text:SM.TEXT,err:'Huddle on this computer did not answer. Nothing was sent; what you wrote is still here.'}))],
 'a-wait':['Team: bob wants you to see this','team',null,{waits:()=>[W1(),WH(),WC()],marks:{bob:[{kind:'shown',at:SM.SHOWN.at}],alice:[{kind:'held',at:SM.T(10,5)}]}}],
 'a-answer':['Answer bob','team',()=>M.compose({mode:'answer',reply:BOB,chosen:new Set(['bob/terminal']),text:'Yes, at 14:40. retry-timeouts does not need every key; every 30 seconds is fine.',check:{'bob/terminal':{will:'now'}},phase:'draft'}),{waits:()=>[W1(),WH(),WC()],panel:1}],
 'a-answered':['Answered: it waits on bob\u2019s page','team',()=>M.compose({mode:'answer',reply:BOB,chosen:new Set(['bob/terminal']),text:'Yes, at 14:40. retry-timeouts does not need every key; every 30 seconds is fine.',phase:'sent',sentAt:at(22),result:{'bob/terminal':{st:'inbox',at:at(22)}},motion:'send'}),{waits:()=>[WH(),WC()],panel:1}],
 'a-bob':['bob\u2019s page: alice answered','team-bob',null,{waits:()=>[M.waitShown({from:'alice/terminal',at:at(22),text:'Yes, at 14:40. retry-timeouts does not need every key; every 30 seconds is fine.'},{answered:1})]}],
 'a-agent':['Answer bob\u2019s Claude Code, which asked you','project',()=>M.compose({mode:'answer',reply:BOBAG,chosen:new Set(['bob/cache-warmup']),text:'No: retry-timeouts pins 4.x for the pool timeout. Stay on 4.x until I move it, tomorrow.',check:{'bob/cache-warmup':{will:'now'}},phase:'draft'})],
 'a-seen':['After Seen: the wait is gone','team',null,{waits:()=>[WH(),WC()]}],
 'h-panel':['Four held for you, at once','team',()=>M.held(H0()),{waits:()=>[WH(),WC()],panel:1,marks:{alice:[{kind:'held',at:SM.T(10,5)},{kind:'held',at:SM.T(11,32)},{kind:'held',at:SM.T(13,50)}]}}],
 'h-leftout':['One left out of the four','team',()=>M.held(H0({chosen:new Set(['m1','m3','m4'])})),{waits:()=>[WH(),WC()],panel:1}],
 'h-code':['Passing on: the code for Huddle\u2019s window','team',()=>M.held(H0({phase:'code'})),{waits:()=>[WH(),WC()],panel:1}],
 'h-passed':['Passed on: the bar goes, each thread runs on','team',()=>M.held(H0({phase:'passed',motion:1})),{waits:()=>[WC()],panel:1}],
 'h-sure':['Refuse all four?','team',()=>M.held(H0({phase:'sure'})),{waits:()=>[WH(),WC()],panel:1}],
 'h-refused':['Refused: their senders were told','team',()=>M.held(H0({phase:'refused'})),{waits:()=>[WC()],panel:1}],
 'h-limit':['Too many windows in 10 minutes','team',()=>M.held(H0({phase:'limit'})),{waits:()=>[WH(),WC()],panel:1}],
 'h-nowin':['No window can open on this computer','team',()=>M.held(H0({nowin:1})),{waits:()=>[WH(),WC()],panel:1,nowin:1}],
 'h-program':['Refused by a program, not on a page','team',null,{waits:()=>[M.waitProgram(true),WC()]}],
};
HUD.states=S;

/* ---------- the page around it ---------- */
const nar=()=>document.documentElement.clientWidth<900;
function header(pg){const h1=C.$('header h1'),w=C.$('#where');
 if(/^team|^a-bob/.test(pg)){h1.textContent='acme';w.textContent='5 people, 4 here'}else{h1.textContent='payments-api';w.replaceChildren('storefront 1 live')}
 const z=/^team/.test(pg)?'team':'project';for(const b of document.querySelectorAll('#zoom button'))b.setAttribute('aria-pressed',String(b.dataset.z===z));
 requestAnimationFrame(()=>{const b=C.$(`#zoom [data-z=${z}]`),n=C.$('#zoom'),i=C.$('#zoom i');i.style.width='1px';i.style.transform=`translateX(${b.offsetLeft}px) scaleX(${b.offsetWidth})`})}
function people(root){root.append(h('ul',{cls:'pp9','aria-label':'People in this project'},[['bob','can drive, lets you watch'],['carol',''],['dana','can approve, away'],['eli','']].map(([p,t])=>{const li=h('li',{},h('b',{},p),t?' '+t:'');li.style.setProperty('--who',C.col(p));return li}),h('li',{},h('button',{cls:'lnk'},'acme/payments, acme/payments-docs')),h('li',{},h('button',{cls:'lnk','aria-label':'Write to the sessions in payments-api'},'Write to them'))))}

let O=null;
function draw(){const s=S[ST];const root=C.$('#p9');root.replaceChildren();C.$('#side9')?.remove();
 if(!s){contents(root);return}
 const[title,pg,panel,opt={}]=s;header(pg);
 const side=panel?h('aside',{id:'side9','aria-label':'Panel',cls:nar()?'in':''}):null;
 if(side){HUD.msg.last=null;side.append(panel())}
 if(opt.nowin)root.append(h('div',{cls:'nw9',role:'note',id:'nw9'},h('p',{},h('b',{},'Huddle cannot open its window on this computer.'),' It runs on a server with no screen.'),h('p',{},'Passing on held messages is confirmed only in that window, by whoever is at this computer. It is marked \u201cNeeds Huddle\u2019s window\u201d and cannot be done from this page here. Refusing works.')));
 root.classList.toggle('withside9',!!side&&!nar());
 if(pg==='project'||pg==='project-empty'){people(root);if(side&&nar())root.append(side);
  const L=HUD.msg.last,chosen=L?.chosen&&L.mode!=='answer'?new Set([...L.chosen].map(a=>ID[a]).filter(Boolean)):L?.mode==='answer'?new Set(['rt','cw']):null;
  if(pg==='project-empty'){const e=h('p',{cls:'big dy9e'},'Nobody has worked in payments-api yet. A session started in acme/payments shows here.');root.append(e)}else
  B.day(root,{right:side&&!nar()?360:0,dim:pg==='project-empty'?new Set():side?chosen:null,arrive:opt.arrive,motion:!!opt.arrive});
  if(side&&!nar())document.body.append(side)}
 else if(pg==='idea-day'){people(root);HUD.ideas.day(root)}
 else if(pg==='idea-clock'){people(root);HUD.ideas.clock(root)}
 else{if(side&&nar()){root.append(side)}
  const wrap=h('div',{cls:'tmw'+(side&&!nar()?' withside':'')});root.append(wrap);
  B.team(wrap,{waits:opt.waits?opt.waits():[],col:side&&!nar(),marks:opt.marks||{alice:[{kind:'held',at:SM.T(10,5)}]},bob:pg==='team-bob'});
  if(side&&!nar()){document.body.append(side);wrap.classList.add('dim')}}
 if(opt.after)requestAnimationFrame(()=>requestAnimationFrame(()=>opt.after(document)))}

/* pressing, for the main path */
function wire(o){if(!o||o.nodeType)return;}
function contents(root){C.$('header h1').textContent='Messages';C.$('#where').textContent='every state';
 root.append(h('ol',{cls:'toc9'},Object.entries(S).map(([k,v])=>h('li',{},h('a',{href:'?s='+k},k),' ',v[0]))))}

/* the composer is rebuilt from its state, so pressing can be tried */
const panelOf=S[ST]?.[2];
if(panelOf){const make=panelOf;S[ST][2]=()=>{const el=make();return el}}
draw();
let lastW=innerWidth;addEventListener('resize',()=>{if(innerWidth!==lastW){lastW=innerWidth;draw()}});
}
