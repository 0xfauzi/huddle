/* Phase 9 layer: every screen the page needs to stand in for the terminal.
   It sits on top of the phase 8 prototype (same document, same type, colours and words) and adds a Team level,
   This computer, the start, and the project, session and everywhere states that were missing. Sample data. */
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)],NS='http://www.w3.org/2000/svg';
const h=(t,o={},...k)=>{const e=document.createElement(t);for(const[a,v]of Object.entries(o||{})){if(v==null||v===false)continue;if(a==='on')e.onclick=v;else if(a==='cls')e.className=v;else if(a==='css')e.style.cssText=v;else if(a==='html')e.innerHTML=v;else e.setAttribute(a,v===true?'':v)}e.append(...k.flat(9).filter(x=>x!=null&&x!==false));return e};
const sv=(t,o={},...k)=>{const e=document.createElementNS(NS,t);for(const[a,v]of Object.entries(o))if(v!=null)a==='style'?e.style.cssText=v:e.setAttribute(a,v);e.append(...k);return e};
const RM=matchMedia('(prefers-reduced-motion: reduce)').matches;
const Q=new URLSearchParams(location.search);let K=Q.get('p9')||'';

/* ---------- the states, grouped as the select shows them ---------- */
const G=[
 ['First start, no team',[
  ['first','Start or join'],['start-name','Name the team'],['start-relay','The relay: asked once'],['start-relay-pc','The relay: one of our computers'],['start-relay-own','The relay: our own server, its address'],['start-relay-ok','The relay: our own server, test passes'],['start-relay-bad','The relay: our own server, test fails'],['start-relay-none','The relay: none yet'],['start-working','Starting'],
  ['start-restart','Huddle starting again'],['start-fail','Huddle did not come back'],
  ['start-done','Started: agents and the link'],['start-words','Started: four words instead of the link'],['agents-code','Connect agents: code in a window'],['agents-done','Connect agents: done']]],
 ['Join a team',[
  ['join-paste','Join: paste a link'],['join-read','Join: the link is read'],['join-joining','Join: joining'],['join-done','Join: in'],
  ['join-agents','Join: connect agents'],['join-compare','Join: compare words'],
  ['join-bad','Join: not a link'],['join-old','Join: a replaced link'],['join-used','Join: used words'],['join-taken','Join: name taken'],
  ['join-other','Join: already in another team'],['join-offline','Join: nobody answered'],
  ['second','Second computer: four words'],['second-done','Second computer: in'],['second-agents','Second computer: connect agents']]],
 ['Team',[
  ['team','The team: five people'],['team-first','The team: only you, first day'],['team-two','The team: two people'],['team-20','The team: twenty people'],['team-joined','The team: someone just joined'],['held','A message held for you'],['team-bob','A person: a new computer to compare'],['person-gus','A person: someone working alone'],
  ['compare','Compare the 12 words'],['compare-code','Compare: code in a window'],
  ['compare-nowin','Compare: no window can open'],['compare-done','Compare: done'],['give','Give access'],['give-code','Give access: code in a window'],
  ['offline','A teammate who is offline'],['remove','Take someone out'],['removed','Taken out'],
  ['invite','Invite'],['invite-new','Invite: a new link'],['invite-friend','Invite: four words for one person'],
  ['invite-me','Another computer: code in a window'],['invite-me-words','Another computer: waiting for it'],['invite-me-joined','Another computer: in']]],
 ['This computer',[
  ['computer','This computer'],['computer-first','This computer on the first day'],['agent-connect','Connect one more agent'],
  ['setting-raise','A setting that shares more'],['setting-saved','A setting that shares less'],['folders','Folders kept off the network'],
  ['health-run','Health: checking'],['health-problems','Health: problems and repair'],['health-all','Health: every check'],
  ['more','Less often: network, storage, menu bar'],['setting-restart','The relay: change it, Huddle restarts'],['relay-test','The relay: test it'],['relay-unset','The relay: a team made before the question'],['history-clear','Delete what is kept'],
  ['record','The record of approvals'],['record-check','Check a record someone sent you'],
  ['leave','Leave the team'],['left','After leaving'],['uninstall','Take Huddle off this computer']]],
 ['Project',[
  ['proj-none','No project yet'],['proj-new','Make a project'],['proj-made','A new, empty project'],['proj-add','Add a person: code in a window'],
  ['proj-panel','The project: people, repositories, rules'],['proj-let','A new computer of a member: let it in'],
  ['proj-repo','Add a repository'],['gate','Rules for tool calls'],['gate-loosen','Looser rules: code in a window'],
  ['proj-end','End a project'],['new-session','Start a session'],['new-session-folder','Start a session: choose the folder'],['week','This week'],['refuse','Refuse a request, with a note'],
  ['approver-offline','The approver is offline']]],
 ['Session',[['arrive','A guest arrives: from the start'],['arrive-open','A guest arrives: earlier turns unfolded'],['arrive-getting','A guest arrives: getting the turns'],['arrive-none','A guest arrives: shared from now']]],
 ['Everywhere',[['stopped','Huddle on this computer stopped'],['stopped-back','Huddle is back']]]];
const grp=k=>/^(first|start|agents|join|second|left)/.test(k)?'start':/^(proj|gate|new-session|week|refuse|approver)/.test(k)?'proj':/^arrive/.test(k)?'arrive':/^(computer|agent-|setting|folders|health|more|relay|history|record|leave|uninstall)/.test(k)?'comp':k?'team':'';
const HASH={refuse:'#st=approve'};
const go=k=>{if(grp(k)!==grp(K)||grp(k)==='proj'||(HASH[k]||'')!==location.hash){location.href=location.pathname+(k?'?p9='+k:'')+(HASH[k]||'');return}K=k;history.replaceState(null,'','?p9='+k+location.hash);render(true)};

/* the foot bar of the prototype gets one more choice */
const demo=$('#demo'),sel=h('select',{id:'p9s','aria-label':'Phase 9 screens'},h('option',{value:''},'The day (phase 8)'),G.map(([t,l])=>h('optgroup',{label:t},l.map(([v,n])=>h('option',{value:v},n)))));
demo.insertBefore(h('label',{for:'p9s'},'New screens'),$('#again'));demo.insertBefore(sel,$('#again'));sel.value=K;sel.onchange=()=>go(sel.value);

/* the Team level, before Project */
const zoom=$('#zoom'),tb=h('button',{'data-z':'team','aria-pressed':'false'},'Team');zoom.prepend(tb);
tb.addEventListener('click',e=>{e.stopPropagation();go('team')});
zoom.addEventListener('click',e=>{const z=e.target.dataset?.z;if(!z||z==='team'||!document.body.classList.contains('p9'))return;e.stopPropagation();location.href=location.pathname+(z==='project'?'':'#session')},true);
addEventListener('keydown',e=>{if(document.body.classList.contains('p9')&&/^(Escape|-|\+|=|ArrowLeft|ArrowRight|Enter)$/.test(e.key))e.stopImmediatePropagation()},true);
const under=b=>{const i=$('#zoom i');if(!i||!b)return;$$('#zoom button').forEach(x=>x.setAttribute('aria-pressed',x===b));i.style.transform=`translateX(${b.offsetLeft}px) scaleX(${b.offsetWidth/100})`};

/* ---------- sample data ---------- */
const ME='alice',DAYS=50,OS='mac';
const day=d=>{const t=new Date(2026,10,2+d);return t.getDate()+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][t.getMonth()]};
/* who let whom in and when: each admission is signed by the machine that let the new one in, with a time (team.rs Signed.by, Member.ts) */
const PPL=[
 {n:'alice',join:0,by:null,pcs:[{n:'alice-laptop',from:0,on:1,here:1},{n:'alice-studio',from:18,on:0,since:'09:12'}]},
 {n:'bob',join:2,by:'alice',pcs:[{n:'bob-mbp',from:2,on:1,via:'direct'},{n:'bob-studio',from:43,on:1,via:'through the relay'}],cmp:1,changed:1},
 {n:'carol',join:7,by:'bob',pcs:[{n:'carol-linux',from:7,on:1,via:'through the relay'}]},
 {n:'dana',join:19,by:'alice',pcs:[{n:'dana-desktop',from:19,on:0,since:'11:40'}],cmp:1},
 {n:'eli',join:40,by:'alice',pcs:[{n:'eli-laptop',from:40,on:1,via:'direct'}],cmp:1}];
const P=n=>PPL.find(p=>p.n===n);
const KEYS={'alice-laptop':'4F2A 91C0','alice-studio':'77DE 0B13','bob-mbp':'C2A8 5E10','bob-studio':'0D9F 33B7','carol-linux':'C91A 2207','dana-desktop':'5B40 E7A2','eli-laptop':'A611 9C04'};
const WORDS=['amber','lantern','orbit','cedar','violet','harbor','sparrow','quartz','meadow','copper','tundra','willow'];
/* on a narrow screen the link is shown by its two ends; Copy copies all of it */
const shortL=L=>innerWidth<560?L.slice(0,12)+'\u2026'+L.slice(-10):L;
const LINK='hd1-7Kq2mXv9RtLw4ZpN0aYc3HsB8eJdUf6GkQi1oVxM5nTbCr2WyEgA9lPsDh4Kj',LINK2='hd1-Qe5RtY8uI2oP4aSd6Fg0Hj1Kl3Zx7Cv9Bn2Mq4Wr6Ty8Ui0Op1As3Df5Gh7';
const RIGHTS={bob:{gave:[['Drive your sessions when you let them','payments-api, until 17:00'],['Watch your sessions in full','payments-api, until 17:00']],got:[['Watch bob\u2019s sessions in full','payments-api, until 18:00']]},
 carol:{gave:[['Suggest in your live sessions','payments-api, until 16:30']],got:[]},dana:{gave:[['Approve commands','payments-api, until 18:00']],got:[]},eli:{gave:[],got:[['Watch eli\u2019s sessions in full','storefront, until 17:30']]}};
/* every person has a colour; twenty of them are chosen in tools/pal2.py to stay apart in light and in dark */
const C=n=>`var(--${n})`;

/* ---------- shared pieces ---------- */
const btn=(t,f,c='k')=>h('button',{cls:c,on:f},t);
const lnk=(t,f)=>h('button',{cls:'lnk',on:f},t);
const proto=(t,f)=>h('button',{cls:'proto',on:f,title:'Only in the prototype'},'Prototype: '+t);
const say=(t,c)=>h('p',{cls:'say'+(c?' '+c:'')},t);
const pick=(val,opts,onPick)=>{const s=h('span',{});const b=h('button',{cls:'pick','aria-expanded':'false'},val);b.onclick=()=>{b.setAttribute('aria-expanded','true');s.replaceChildren(h('span',{cls:'opts9',role:'group'},opts.map(o=>h('button',{'aria-pressed':String(o===val),on:()=>{onPick?onPick(o):0;if(!onPick){b.textContent=o;s.replaceChildren(b);b.setAttribute('aria-expanded','false')}}},o))))};s.append(b);return s};
/* the code for Huddle's window, next to what was pressed */
const wcode=(code,what,cancel,ok)=>h('div',{cls:'wc'},h('strong',{},code),h('p',{},h('b',{},'Type this code into the window Huddle opened.'),' ',what,' ',lnk('Cancel',cancel)),ok?proto('confirmed',ok):null);
/* an action that takes effect at once: the words that replace it */
const atOnce=(t,said)=>lnk(t,e=>{e.target.replaceWith(h('span',{cls:'did9'},said))});
const tell=t=>{const s=$('#tell');if(s)s.textContent=t};

/* strands */
const fibre=(d,col,w,o={})=>sv('path',{d,style:`fill:none;stroke-linecap:round;stroke:${col};stroke-width:${w}${o.dash?';stroke-dasharray:'+o.dash:''}${o.op?';opacity:'+o.op:''}`,class:o.cls||null});
const halo=(d,w,skip=0)=>sv('path',{d,style:`fill:none;stroke-linecap:round;stroke:var(--bg);stroke-width:${w}${skip?`;stroke-dasharray:0 ${skip} 99999`:''}`});
const ring=(x,y,col,r=4.4)=>sv('circle',{cx:x,cy:y,r,style:`fill:var(--bg);stroke:${col};stroke-width:2.2`});
const drawIn=(p,late)=>{if(RM)return p;requestAnimationFrame(()=>{const L=p.getTotalLength();p.style.setProperty('--len',L);p.classList.add('drawin');if(late)p.classList.add('late')});return p};
const curve=(x1,y1,x2,y2,f=.58)=>{const dx=(x2-x1)*f;return`M${x1} ${y1}C${x1+dx} ${y1} ${x2-dx} ${y2} ${x2} ${y2}`};

/* ---------- mount ---------- */
const scroll=$('#scroll');const root=h('main',{id:'p9'});scroll.append(root);
let side=null;
const setSide=(...k)=>{side?.remove();side=null;document.body.classList.toggle('side9on',!!k.length);if(!k.length)return;side=h('aside',{id:'side9','aria-label':'Details'},...k);(innerWidth<900?root:document.body).append(side);if(innerWidth<900)setTimeout(()=>side.scrollIntoView({block:'start',behavior:RM?'auto':'smooth'}),60)};
const head=(title,sub,on)=>{const pl=$('#plist');$$('.p9t',pl).forEach(x=>x.remove());if(title)pl.prepend(h('button',{cls:'p9t','aria-pressed':'true',on:on||(()=>go('team'))},h('b',{},title),sub?h('span',{},sub):null))};

function render(moved){
 const g=grp(K);document.body.classList.toggle('p9',!!g&&g!=='proj');document.body.classList.toggle('bare',g==='start');
 document.body.classList.toggle('stopped9',/^stopped/.test(K));$('#halt')?.remove();
 root.replaceChildren();setSide();
 if(g==='team'){head('acme',teamData(K).count);under(tb);team();if(/^stopped/.test(K))halt()}
 else if(g==='comp'){head('acme','5 people, 4 here');under(tb);computer()}
 else if(g==='start'){head();start()}
 else if(g==='arrive'){head();under($('#zoom [data-z=session]'));arrive()}
 else if(g==='proj'){proj()}
 if(moved)scroll.scrollTop=0;
 const t=document.querySelector('[data-scrollto]');if(t)setTimeout(()=>{const y=t.getBoundingClientRect().top+scroll.scrollTop-(innerWidth<900?40:110);scroll.scrollTo({top:y,behavior:'auto'})},40);
}
