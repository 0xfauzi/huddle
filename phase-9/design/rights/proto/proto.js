'use strict';
/* The prototype: opens a state from ?s=STATE (and ?theme=dark), and answers clicks the way Huddle would. */
{
const C=HUD.core,D=HUD.draw,SC=HUD.rightsScreens,DATA=HUD.sample,R=HUD.rights,HOUR=3600000;
D.LOOK={alice:{c:0,pat:0},bob:{c:1,pat:0},carol:{c:2,pat:0},dana:{c:3,pat:0},eli:{c:4,pat:0},frank:{c:5,pat:0},'maximilian-alexander':{c:6,pat:0},'eleonora-vasquez-whitfield':{c:7,pat:0}};
const q=new URLSearchParams(location.search),ST=q.get('s')||'access';
if(q.get('theme'))document.documentElement.dataset.theme=q.get('theme');
const clone=x=>JSON.parse(JSON.stringify(x));
const U={access:clone(DATA.access),people:clone(DATA.people)};
const G=id=>U.access.grants.find(g=>g.id===id);
let place='access';
/* POST /api/rights/take: what the daemon answers ("said"), one sentence per person and direction */
const RW={'drive':'drive','watch-full':'watch in full','approve':'approve commands'};
const take=(ids,late={})=>{const by=new Map(),lt=[];for(const id of ids){const g=G(id);g.state='revoked';g.live=false;g.ended_at=Date.now();g.ended_by='alice';if(late[id]){g.late=late[id];lt.push(...late[id])}
  const k=(g.grantor==='alice'?'1':'0')+(g.grantor==='alice'?g.grantee:g.grantor);if(!by.has(k))by.set(k,[]);if(!by.get(k).includes(RW[g.right]))by.get(k).push(RW[g.right])}
 const lines=[...by].map(([k,r])=>{const who=k.slice(1),rr=r.length===2?r.join(' or '):C.list(r);return k[0]==='1'?`${who} may no longer ${rr} in your sessions.`:`You dropped what ${who} gave you: you may no longer ${rr} in ${who}\u2019s sessions.`});
 if(lt.length)lines.push(`${C.list(lt)} ${lt.length>1?'have':'has'} not heard yet and ${lt.length>1?'stop':'stops'} when ${lt.length>1?'they':'it'} next ${lt.length>1?'hear':'hears'} from you, at the latest when it would have ended.`);
 return lines.join(' ')};
U.go=(what,v)=>{U.cutNow=null;U.inkNow=null;U.slideFrom=null;if(U.give&&/^give-(to|right|hours|where)$/.test(what)){U.give.err=null;U.give.errWhy=null}
 if(what==='person'){U.panel=v;U.give=null}
 else if(what==='close'){U.panel=null;U.give=null;U.panelGive=null}
 else if(what==='sel')U.sel=v||null;
 else if(what==='give'){U.give={to:'carol',right:'watch-full',project:'payments-api',label:'retry-timeouts',hours:1,state:'pick'};U.said=null}
 else if(what==='give-to')U.give.to=v;else if(what==='give-right')U.give.right=v;
 else if(what==='give-hours'){U.slideFrom=document.querySelector('.rg-th.give .rg-ring')?.getAttribute('cx');U.slideFrom=U.slideFrom?+U.slideFrom:null;U.give.hours=v}
 else if(what==='give-where'){if(String(v).startsWith('*')){U.give.label=null;U.give.project=v.slice(1)}else U.give.label=v}
 else if(what==='give-ask'){U.give.state='code';U.code='K7QM';setTimeout(()=>{if(U.give?.state==='code'){done();U.inkNow=U.lastId;redraw()}},2600)}
 else if(what==='give-cancel'){U.give.state='pick'}
 else if(what==='take'){U.said=take([v]);U.cutNow=v;U.sel=null}
 else if(what==='ptake'){U.panelSaid=take([v]);U.cutNow=v}
 else if(what==='sureall')U.sureAll=true;else if(what==='keepall')U.sureAll=false;
 else if(what==='takeall'){U.sureAll=false;U.said=take(U.access.grants.filter(g=>g.state==='live'&&g.grantor==='alice').map(g=>g.id));U.cutNow='*'}
 else if(what==='ptakeall'){U.panelSaid=take(U.access.grants.filter(g=>g.state==='live'&&g.grantor==='alice'&&g.grantee===U.panel).map(g=>g.id))}
 else if(what==='pol'){const a=U.access.people.find(p=>p.person===U.panel);if(v==='accept'){U.polCode='4R2X';U.polPending='accept'}else{a.inbound=v;a.inbound_own=true;U.polSaid=v==='hold'?`From now on what ${U.panel}\u2019s agents send waits for you.`:`From now on it is refused, and ${U.panel}\u2019s agent is told.`}}
 else if(what==='polcancel'){U.polCode=null;U.polPending=null}
 else if(what==='reach'){U.reach='trying';setTimeout(()=>{U.reach='done';redraw()},1800)}
 else if(what==='save')U.saved=true;
 else if(what==='copy')U.copied=v;
 else if(what==='pick')U.projPick=v;else if(what==='admin')U.proj='admin-code';else if(what==='end')U.proj='end-sure';else if(what==='end-ask')U.proj='end-code';else if(what==='repo-ask')U.proj='repo-code';
 else if(what==='pgive')U.panelGive={right:'watch-full',project:'payments-api',label:'retry-timeouts',hours:1};
 redraw()};
function done(){const g=U.give,now=Date.now(),id='G'+(U.access.grants.length+10);U.access.grants.push({id,grantor:'alice',grantee:g.to,right:g.right,project:g.project,label:g.label,session:g.label,issued_at:now,expires_at:now+g.hours*HOUR,state:'live',live:true,mine:true,ended_at:null,watching:[]});U.give.state='done';U.lastId=id}
const redraw=()=>{const r=place==='report'?SC.report(U):place==='check'?SC.check(U):place==='keys'?SC.keys(U):place==='project'?SC.project(U):place==='ideaB'?SC.ideaB(U):place==='ideaC'?SC.ideaC(U):SC.access(U);D.mount(...[r].flat());document.body.classList.toggle('side9on',!!document.querySelector('#side9'));zoomLine()};
HUD.draw9=redraw;
/* the zoom line's underline, placed as page.js places it */
function zoomLine(){const z=document.querySelector(place==='project'?'[data-z=project]':'[data-z=team]');for(const b of document.querySelectorAll('[data-z]'))b.setAttribute('aria-pressed',String(b===z));const i=document.querySelector('#zoom i');i.style.transform=`translateX(${z.offsetLeft}px) scaleX(${z.offsetWidth/100})`}
const giveAs=(o)=>{U.go('give');Object.assign(U.give,o)};
/* the states */
const S={
 'access':()=>{},
 'idea-a':()=>{},'idea-b':()=>{place='ideaB'},'idea-c':()=>{place='ideaC'},
 'access-hover':()=>{U.sel='G1'},
 'access-cut':()=>{U.said=take(['G1'])},
 'access-cut-motion':()=>{},
 'access-cut-late':()=>{U.said=take(['G8'],{G8:['dana-desktop']})},
 'access-dropped':()=>{U.said=take(['G6'])},
 'access-all-sure':()=>{U.sureAll=true},
 'access-all-done':()=>{U.said=take(U.access.grants.filter(g=>g.state==='live'&&g.grantor==='alice').map(g=>g.id))},
 'access-none':()=>{U.access.grants=[]},
 'access-ended':()=>{U.access.grants=U.access.grants.filter(g=>g.state!=='live')},
 'access-runout':()=>{HUD.skew(11*60000);U.access.now+=11*60000},
 'access-ranout':()=>{HUD.skew(13*60000);U.access.now+=13*60000;const g=G('G3');g.state='expired';g.live=false;g.ended_at=g.expires_at},
 'access-many':()=>{many()},
 'access-long':()=>{longNames()},
 'give':()=>{U.go('give')},
 'give-approve':()=>{giveAs({right:'approve',hours:2})},
 'give-drive':()=>{giveAs({right:'drive',hours:2})},
 'give-project':()=>{giveAs({label:null,hours:4})},
 'give-longest':()=>{giveAs({right:'approve',hours:8})},
 'give-pick':()=>{giveAs({right:'approve',hours:2});U.openPick='For how long'},
 'give-code':()=>{giveAs({right:'approve',hours:2,state:'code'});U.code='K7QM'},
 'give-done':()=>{giveAs({right:'approve',hours:2});done();U.inkNow=U.lastId},
 'give-slide-motion':()=>{giveAs({right:'approve',hours:1})},
 'give-closed':()=>{giveAs({right:'approve',hours:2,errWhy:'closed',err:'Nothing was given: the window was closed before the code was typed.'})},
 'give-limit':()=>{giveAs({right:'approve',hours:2,err:'Huddle opened its window 3 times in the last 10 minutes on this computer, so it waits until 14:27 to open it again. Nothing was given.'});U.access.windows={ok:false,why:'limit',open:false,left:0,free_at:Date.now()+7*60000}},
 'give-many':()=>{giveAs({right:'approve',hours:2,errWhy:'many',err:'You have 64 rights given that are still on. Take some back first.'})},
 'give-session':()=>{giveAs({to:'bob',label:'search-facets',project:'storefront'});const a=U.access.people.find(p=>p.person==='bob');a.can_give=true;a.why_not=null;a.words='verified';U.give.errWhy='session';U.give.err='search-facets works in acme/storefront, which no project of yours and bob lists.'},
 'give-words':()=>{giveAs({to:'bob'})},
 'give-unverified':()=>{giveAs({to:'frank'})},
 'give-noproject':()=>{giveAs({to:'dana'});U.access.people.find(p=>p.person==='dana').projects=['infra-tools']},
 'give-offline':()=>{giveAs({to:'dana',hours:2})},
 'person':()=>{U.panel='bob'},
 'person-take':()=>{U.panel='bob';U.panelSaid=take(['G1'])},
 'person-dana':()=>{U.panel='dana'},
 'person-late':()=>{U.panel='dana';U.panelSaid=take(['G8'],{G8:['dana-desktop']})},
 'person-drop':()=>{U.panel='dana';U.panelSaid=take(['G6'])},
 'person-give':()=>{U.panel='carol';U.panelGive={right:'watch-full',project:'payments-api',label:'retry-timeouts',hours:1}},
 'person-deliver-code':()=>{U.panel='bob';U.polCode='4R2X';U.polPending='accept'},
 'person-refuse':()=>{U.panel='bob';const a=U.access.people.find(p=>p.person==='bob');a.inbound='refuse';a.inbound_own=true;U.polSaid='From now on it is refused, and bob\u2019s agent is told.'},
 'person-eli':()=>{U.panel='eli'},
 'person-reach-trying':()=>{U.panel='bob';U.reach='trying'},
 'person-reach-done':()=>{U.panel='bob';U.reach='done'},
 'person-reach-fail':()=>{U.panel='dana';U.reach='done'},
 'person-frank':()=>{U.panel='frank'},
 'report':()=>{place='report'},'report-saved':()=>{place='report';U.saved=true},
 'check':()=>{place='check';U.check='choose'},'check-over':()=>{place='check';U.check='over'},'check-checking':()=>{place='check';U.check='checking'},
 'check-ok':()=>{place='check';U.check='ok'},'check-bad':()=>{place='check';U.check='bad'},'check-other':()=>{place='check';U.check='other'},'check-unreadable':()=>{place='check';U.check='unreadable'},
 'keys':()=>{place='keys'},'keys-copied':()=>{place='keys';U.copied='serve'},
 'proj':()=>{place='project'},'proj-pick':()=>{place='project';U.projPick='carol'},'proj-pick-admin':()=>{place='project';U.projPick='bob'},'proj-pick-wait':()=>{place='project';U.projPick='bob-studio'},
 'proj-admin-code':()=>{place='project';U.projPick='carol';U.proj='admin-code'},'proj-admin-done':()=>{place='project';U.projPick='carol';U.proj='admin-done'},
 'proj-repo-sure':()=>{place='project';U.proj='repo-sure'},'proj-repo-code':()=>{place='project';U.proj='repo-code'},'proj-repo-done':()=>{place='project';U.proj='repo-done'},
 'proj-end-sure':()=>{place='project';U.proj='end-sure'},'proj-end-code':()=>{place='project';U.proj='end-code'},'proj-ended':()=>{place='project';U.proj='ended'}};
HUD.states=Object.keys(S);
function many(){const names=['bob','carol','dana','eli','frank','gita','hugo','ines','jonas','kemal','lena','mateo','nadia','oskar','priya','quinn','rosa','sami','tomas','uma'];const now=Date.now();
 names.slice(5).forEach((n,i)=>{U.people.push({name:n,online:i%4!==0,last_seen:now-(i+1)*40*60000,joined:now-30*86400000,let_in_by:'alice',computers:[{name:n+'-laptop',online:i%4!==0,compared:true}]});U.access.people.push({person:n,words:'verified',projects:['payments-api'],can_give:true,why_not:null,inbound:'hold'});D.LOOK[n]={c:1+(i+4)%7,pat:0}});
 names.forEach((n,i)=>{if(i<5||i%3===0)return;const iss=now-(i*23%300+20)*60000,exp=iss+((i%5)+1)*HOUR;U.access.grants.push({id:'M'+i,grantor:i%2?'alice':n,grantee:i%2?n:'alice',right:['watch-full','approve','drive'][i%3],project:'payments-api',label:i%2?'retry-timeouts':null,issued_at:iss,expires_at:exp,state:exp>now?'live':'expired',ended_at:exp>now?null:exp,watching:[]})})}
function longNames(){const n='maximilian-alexander',m='eleonora-vasquez-whitfield',now=Date.now();
 U.people.push({name:n,online:true,joined:now-9*86400000,let_in_by:'bob',computers:[{name:'maximilians-thinkpad-x1-carbon',online:true,compared:true}]},{name:m,online:true,joined:now-9*86400000,let_in_by:'bob',computers:[{name:'eleonora-mbp',online:true,compared:true}]});
 U.access.people.push({person:n,words:'verified',projects:['payments-api'],can_give:true,inbound:'hold'},{person:m,words:'verified',projects:['payments-api'],can_give:true,inbound:'hold'});
 U.access.grants.push({id:'L1',grantor:'alice',grantee:n,right:'drive',project:'payments-api',label:'make-every-webhook-retry-idempotent-across-regions',issued_at:now-95*60000,expires_at:now+150*60000,state:'live',ended_at:null,watching:[]},
  {id:'L2',grantor:m,grantee:'alice',right:'watch-full',project:'payments-and-ledger-reconciliation',label:null,issued_at:now-200*60000,expires_at:now+60*60000,state:'live',ended_at:null,watching:[]})}
(S[ST]||S.access)();
document.fonts.ready.then(()=>{redraw();
 if(ST==='access-cut-motion'){U.go('take','G1')}
 if(ST==='give-slide-motion'){U.go('give-hours',4)}
 if(U.openPick)requestAnimationFrame(()=>document.querySelector(`.rg-give .pick[aria-label^="${U.openPick}"]`)?.click());
 document.body.dataset.ready='1'});
new ResizeObserver(()=>{if(document.body.dataset.ready)redraw()}).observe(document.querySelector('#scroll'));
}
