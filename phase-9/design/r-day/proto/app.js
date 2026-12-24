'use strict';
/* PROTOTYPE ONLY: the states, the header, before today, and the motion between states. index.html?s=STATE&theme=dark.
   In the page, the screen is drawn into #p9 by day.js with pday.js. */
{
const C=HUD.core,D=HUD.draw,PD=HUD.pday,S=HUD.sample,{h,sv}=C;
const q=new URLSearchParams(location.search),STATE=q.get('s')||'busy';
if(q.get('theme'))document.documentElement.dataset.theme=q.get('theme');
D.LOOK={alice:{c:0,pat:0},bob:{c:1,pat:0},carol:{c:2,pat:0},dana:{c:3,pat:0},eli:{c:4,pat:0}};
C.setMe('alice');
C.agentName=(a,short)=>({'claude-code':['Claude Code','Claude'],codex:['Codex','Codex'],gemini:['Gemini CLI','Gemini']}[a]||[a,a])[short?1:0];
const MIN=60000;
const NOTE='Wait for the release notes first, please.',ANSWER='Only the words. Keep the code in the page title.',WRITE='bob\u2019s deploy-fix changes ci.yml too. Leave the deploy job to bob, please.';
/* ---------- the states ---------- */
const ST={
 busy:{},focus:{focus:'r-retry',hover:false},
 'approve-code':{w:{'w-approval':'code'}},'approve-done':{resolved:{'w-approval':'yes'}},
 refusing:{w:{'w-approval':'refusing'},note:NOTE,filled:'none'},refused:{resolved:{'w-approval':'no'}},late:{resolved:{'w-approval':'late'}},
 answer:{w:{'w-question':'typing'},answer:ANSWER,filled:'w-question'},answered:{resolved:{'w-approval':'yes','w-question':'yes'},answer:ANSWER},decide:{resolved:{'w-approval':'yes','w-question':'skip'}},
 'held-read':{w:{'w-held':'read'},resolved:{'w-approval':'yes','w-question':'yes'},answer:ANSWER,active:'w-held'},
 'held-passed':{resolved:{'w-approval':'yes','w-question':'yes','w-held':'yes'},answer:ANSWER,just:'held'},
 'held-refused':{resolved:{'w-approval':'yes','w-question':'yes','w-held':'no'},answer:ANSWER},
 write:{write:{sid:'r-ci',text:WRITE},filled:'write'},'write-sent':{write:{sid:'r-ci',phase:'sent',text:WRITE}},'write-held':{write:{sid:'r-ci',phase:'sent',held:true,text:WRITE}},
 stitch:{stitch:'.github/workflows/ci.yml'},
 'new-folders':{newS:'folders'},'new-code':{newS:'code'},'new-started':{newS:'started'},
 calm:{resolved:{'w-approval':'yes','w-question':'yes','w-held':'yes'},answer:ANSWER},
 ends:{ends:'r-ci'},joined:{joined:'eli'},
 open:{open:'r-ci'},nowindow:{nowin:true},
 quiet:{data:'quiet'},one:{data:'one'},none:{data:'none'},fresh:{data:'none',fresh:true,proj:2},store:{data:'storefront',proj:1},crowd:{data:'crowd'},long:{data:'long'},
};
const ui={w:{},resolved:{},...JSON.parse(JSON.stringify(ST[STATE]||{}))};
if(ui.nowin)HUD.state.window={ok:false,why:'Huddle cannot open its window on this computer: it runs without a screen.'};
const world=S[ui.data||'busy']();
const P=S.PROJECTS[ui.proj||0];
const M0={...world,now:S.NOW,project:ui.fresh?{...P,name:'infra-tools',repos:['acme/infra']}:P};
function live(){let ss=M0.sessions;
 if(ui.ends)ss=ss.map(s=>s.id===ui.ends?{...s,end:S.NOW-MIN,turns:s.turns.filter(t=>t[0]<S.NOW-3*MIN)}:s);
 if(ui.newS==='started')ss=[...ss,{id:'r-new',label:'new session',intent:'',person:'alice',agent:'claude-code',repo:'acme/payments',start:S.NOW-MIN,end:null,fresh:true,turns:[[S.NOW-MIN,1,.4]],files:[]}];
 return ss}
function model(){const ss=live();return{...M0,sessions:ss,allWaits:M0.waits,waits:M0.waits.filter(w=>!ui.resolved[w.id]&&ss.find(s=>s.id===w.session)?.end==null)}}
/* the order of the rows is set when the page opens; it does not change by itself */
ui.order=PD.order({...M0,sessions:M0.sessions}).map(s=>s.id);
const firstWait=()=>{const M=model();for(const id of ui.order){const w=M.waits.find(x=>x.session===id);if(w)return w.id}return null};

/* ---------- the header, as the page draws it ---------- */
function header(){C.$('h1').hidden=true;C.$('#plist')?.remove();
 const nav=h('nav',{id:'plist','aria-label':'Projects'},S.PROJECTS.map((p,i)=>{const on=i===(ui.proj||0);const n=on?0:i===0?3:(p.waiting||0);
  return h('button',{'aria-pressed':String(on),'aria-label':`${p.name}${n?`, ${n} for you`:''}`},h('b',{},p.name),n?h('span',{cls:'pd-pw'},`${n} for you`):null)}),h('button',{cls:'lnk pd-np'},'New project'));
 C.$('#where').before(nav);
 for(const b of document.querySelectorAll('#zoom button'))b.setAttribute('aria-pressed',String(b.dataset.z==='project'));
 const on=C.$('#zoom button[aria-pressed=true]'),z=C.$('#zoom');requestAnimationFrame(()=>{const r=on.getBoundingClientRect(),qq=z.getBoundingClientRect();C.$('#zoom i').style.transform=`translateX(${r.left-qq.left}px) scaleX(${r.width/100})`})}

/* ---------- the line under the header: which day, with whom ---------- */
function bar(M){const ppl=M.project.people.filter(p=>p!==C.me());
 return h('div',{cls:'pd-bar'},h('p',{},D.pick('Today',['Today','Yesterday','This week','Last week'],(v)=>C.say(`Opening ${v.toLowerCase()}.`),'Which days'),h('span',{},', Tuesday 22 December'),' with ',
  ppl.map((p,i)=>[h('span',{cls:'pd-ppl'},D.swatch(p,22),h('b',{},p)),i<ppl.length-2?', ':i===ppl.length-2?' and ':''])),
  h('nav',{cls:'pd-links','aria-label':'This project'},D.lnk('The day before',()=>C.say('Opening yesterday.')),D.lnk('People and rules',()=>C.say('Opening the project.'))))}

/* ---------- before today: the cover's entry (design/cover), drawn here from the same sums ---------- */
function before(Wd){const B=S.BEFORE;const sec=h('section',{cls:'pd-before','aria-label':'Before today'},h('h2',{},'Before today'));
 sec.append(h('p',{cls:'pd-bs'},D.lnk('Last week',()=>C.say('Opening last week.')),` went mostly into ${B.week.top}: ${B.week.hours}, by ${C.list(B.week.by)}. `,h('span',{},B.week.stitch+' '),D.lnk('Yesterday',()=>C.say('Opening yesterday.')),` ${C.list(B.yesterday.people)} worked ${B.yesterday.hours}, the most in ${B.yesterday.top}.`));
 /* the last eight days, Monday 14 to yesterday: a cell a day, weekend cells narrower, each piece of work a row of hairlines */
 const days=['Mon 14','Tue 15','Wed 16','Thu 17','Fri 18','Sat 19','Sun 20','Yesterday'],wk=[1,1,1,1,1,.55,.55,1],gap=Wd<560?6:12,unit=(Wd-gap*7)/wk.reduce((a,b)=>a+b,0);
 const cell=[];let x=0;for(const w of wk){cell.push([x,x+w*unit]);x+=w*unit+gap}
 const hh=8+B.lanes.length*7,s=sv('svg',{width:Wd,height:hh,'aria-hidden':'true'}),bm=h('div',{cls:'pd-bm'});bm.style.height=(hh+30)+'px';
 const X=(d,t)=>{const[a,b]=cell[d];return a+(b-a)*Math.max(0,Math.min(1,(t-8)/11))};
 B.lanes.forEach(([lab,sit],i)=>{const y=6+i*7;for(const[p,d,a,b]of sit)s.append(D.fibre(`M${X(d,a)} ${y}H${Math.max(X(d,a)+2,X(d,b))}`,D.col(p),3))});
 cell.forEach(([a,b],i)=>{if(i)s.append(sv('line',{x1:a-gap/2,x2:a-gap/2,y1:0,y2:hh,class:'tm-gap'}));const t=Wd<560?(i===7?'Mon':days[i].charAt(0)):days[i];const btn=h('button',{cls:'pd-bd'+(i===7?' cur':''),'aria-label':`Open ${days[i]}`},t);D.at(btn,a,0,{w:Math.max(24,b-a)});bm.append(btn)});
 bm.append(s);sec.append(bm,h('p',{cls:'pd-older'},D.lnk('The week before',()=>C.say('Opening the week of 7 December.'))));return sec}

/* ---------- the screen ---------- */
let afterDraw=null;
function snap(){const m=new Map();for(const e of document.querySelectorAll('.pd-stage [data-s]')){m.set(key(e),e.getBoundingClientRect())}return m}
const key=e=>(e.dataset.s||'')+'|'+e.tagName+'|'+(e.className.baseVal??e.className).replace(/ ?(on|pd-in|pd-grow)/g,'');
/* what moved goes from where it was to where it is, once; what is new fades in; nothing when less motion is asked for */
function flip(before){if(!before||C.still.matches)return;for(const e of document.querySelectorAll('.pd-stage [data-s]')){const a=before.get(key(e));const b=e.getBoundingClientRect();
 if(!a){e.animate([{opacity:0},{opacity:1}],{duration:260,easing:'ease-out'});continue}const dx=a.left-b.left,dy=a.top-b.top;if(Math.abs(dx)+Math.abs(dy)<1)continue;e.animate([{transform:`translate(${dx}px,${dy}px)`},{transform:'none'}],{duration:340,easing:'cubic-bezier(.2,.7,.2,1)'})}}
function render(o={}){const was=o.still?null:snap();const sc=C.$('#scroll'),top0=sc.scrollTop,win0=scrollY;header();const root=C.$('#p9');root.hidden=false;root.className='pd';
 const Wd=C.$('#scroll').clientWidth-(C.$('#scroll').clientWidth<900?32:56);const M=model();
 if(!ui.filled)ui.filled=firstWait()||'none';else if(ui.filled!=='write'&&ui.filled!=='none'&&!M.waits.find(w=>w.id===ui.filled))ui.filled=firstWait()||'none';
 const run=PD.order(M),ended=M.sessions.filter(s=>s.end!=null);
 const top=h('div',{cls:'pd-top'},bar(M),PD.lede(M,run,ended,{fresh:ui.fresh}));
 root.replaceChildren(top);
 /* narrow: what waits stands above the drawing, each with its session's name and the end of its strand */
 if(Wd<1000&&M.waits.length){const L=h('div',{cls:'pd-waits'});for(const id of ui.order){const s=M.sessions.find(x=>x.id===id);if(!s)continue;for(const w of PD.waitsOf(M,s).filter(w=>!ui.resolved[w.id])){
   const sw=sv('svg',{width:34,height:14,'aria-hidden':'true'});sw.append(D.fibre('M2 7H28',D.col(s.person),4),sv('rect',{x:28,y:0,width:4,height:14,rx:1,class:'pd-wall'}));
   L.append(h('div',{},h('p',{cls:'pd-wh'},sw,h('b',{},s.label),' ',s.person===C.me()?'yours':s.person+'\u2019s'),PD.wait(M,s,w,ui,act,{filled:ui.filled===w.id})))}}
  for(const s of M.sessions)for(const w of M0.waits.filter(w=>w.session===s.id&&ui.resolved[w.id]&&ui.justDone===w.id))L.append(PD.done(M,s,w,ui));
  root.append(L)}
 if(M.sessions.length||true){const out=PD.draw(Wd,M,ui,act);root.append(out.stage);PD.unclutter(out.stage)}
 root.append(before(Wd));
 sc.scrollTop=top0;if(scrollY!==win0)scrollTo(0,win0);/* what is drawn again stays where the person was looking */
 flip(was);
 if(afterDraw){const f=afterDraw;afterDraw=null;requestAnimationFrame(f)}}

/* ---------- what the person does ---------- */
function act(o){
 if('focus' in o){if(ui.hover===false)return;ui.focus=o.focus;const st=C.$('.pd-stage');if(!st)return;st.classList.toggle('focus',!!o.focus);for(const e of st.querySelectorAll('.on'))e.classList.remove('on');if(o.focus)for(const e of st.querySelectorAll('[data-s]'))if(e.dataset.s.split(' ').includes(o.focus))e.classList.add('on');return}
 if(o.w){ui.w[o.w]=o.st;ui.active=o.st?o.w:null;if(o.st==='code')C.say('Type the code into the window Huddle opened.');render();return}
 if(o.resolve){ui.resolved[o.resolve]=o.how;ui.justDone=o.resolve;ui.just=o.resolve==='w-held'?'held':null;C.say(o.how==='no'?'Refused.':'Done.');render();return}
 if('write' in o){ui.write=o.write?{sid:o.write,text:o.ask?'May I join this session? I would watch only.':''}:null;ui.filled=o.write?'write':null;const sid=o.write;render();if(sid)C.$('.pd-ta')?.focus();else C.$('.pd-tn')?.focus();return}
 if(o.send){ui.write={...ui.write,phase:'sent',text:C.$('.pd-ta')?.value||ui.write.text};ui.filled=null;render();return}
 if('newS' in o){ui.newS=o.newS;if(o.folder)ui.folder=o.folder;render();return}
 if(o.folder){ui.folder=o.folder;render();return}
 if('open' in o){ui.open=o.open;render();return}
 if(o.stitch){ui.stitch=ui.stitch===o.stitch?null:o.stitch;render();return}
}
/* Escape: whatever is open closes, and focus goes back to what opened it */
addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(ui.write&&ui.write.phase!=='sent'){act({write:null});return}for(const k of Object.keys(ui.w))if(ui.w[k]){act({w:k,st:null});return}if(ui.newS){act({newS:null});return}if(ui.open){act({open:null})}});
HUD.app={ui,render,act};
/* a picture of a state shows where the person is looking in it */
const LOOK={write:'.pd-ta','write-sent':'[data-s="r-ci"].pd-words','write-held':'[data-s="r-ci"].pd-words','held-read':'[data-w="w-held"]','held-passed':'[data-s="r-retry"].pd-words','held-refused':'[data-s="r-retry"].pd-words','new-folders':'.pd-folders','new-code':'.pd-new','new-started':'[data-s="r-new"]',open:'.pd-open',ends:'.pd-endw',joined:'[data-s="r-retry"].pd-words',stitch:'.pd-stx'};
document.fonts.ready.then(()=>{render({still:true});const L=LOOK[STATE];if(L){const e=document.querySelector(L);if(e)e.scrollIntoView({block:'center'})}let t;addEventListener('resize',()=>{clearTimeout(t);t=setTimeout(()=>render({still:true}),80)})});
}
