/* =================================================================== SESSION: a guest arrives (built in cd33e9e: live-earlier-v1) */
/* paths never break inside a word */
const txt=s=>s.split(/(\S*[\/.]\S*\w)/).map((p,i)=>i%2?h('span',{cls:'nw9'},p):p);
function arrive(){
 const k=K,narrow=innerWidth<900,none=k==='arrive-none',get=k==='arrive-getting',open=k==='arrive-open';
 const H1=$('header h1'),WH=$('#where'),LV=$('#leave');H1.textContent='retry-timeouts';H1.hidden=false;WH.textContent='payments-api, Claude Code on alice\u2019s computer';LV.textContent='Leave';LV.hidden=false;$('#plist').style.display='none';document.body.classList.add('arr');
 const TT=[['alice','09:04','Send an event to the customer\u2019s server when a charge succeeds.','Each successful charge now sends one event.',[0,4]],['alice','09:40','Keep the address in the config, not in the code.','The address is read from the config file.',[1]],['carol','10:12','Why do we not retry a 404?','A 404 means the address does not exist. Trying again gives the same answer.',[]],['alice','11:30','Try three times when a call times out.','It waits 2 seconds, then 4 seconds.',[0,2]],['carol','13:05','Write these rules down in the docs.','The rules are in docs/webhooks.md.',[3]],['alice','14:02','Make 409 final, and add a test that fails without the change.','Working on it.',[0,2]]];
 const n=TT.length,fold=open||none||get?0:innerWidth<500?5:innerWidth<900?4:3;
 const wrap=h('div',{id:'arrive'});root.append(wrap);
 const W=root.clientWidth-(narrow?32:56),rightW=narrow?W:360,lab=narrow?84:118;
 const vis=narrow?Math.max(0,W-lab-40):W-rightW-48-lab;
 /* widths: the folded turns in one column, the others wide enough for a question of a dozen words */
 const avail=narrow?W:W-396,foldW=fold?(narrow?170:230):0,colW=open||innerWidth<500?(avail-lab-2)/(Math.max(1,Math.floor((avail-lab-2)/(narrow?200:240)))+.3)/* whole columns fill the view, so none is cut at its edge */:(avail-lab-foldW-2)/(n-fold+.3),tail=colW*.3;
 const cw=lab+foldW+colW*(n-fold)+tail;
 const sc=h('div',{cls:'arsc'});wrap.append(sc);
 const cols=[`${lab}px`];if(fold)cols.push(`${foldW}px`);for(let i=fold;i<n;i++)cols.push(`${colW}px`);cols.push(`${tail}px`);
 const grid=h('div',{cls:'ar9',css:`grid-template-columns:${cols.join(' ')};width:${cw}px`});sc.append(grid);
 if(cw>sc.clientWidth+4||narrow)requestAnimationFrame(()=>{sc.scrollLeft=sc.scrollWidth});
 /* x of each turn: inside the fold, the folded turns share its width */
 const x=i=>i<fold?lab+16+i*(foldW-40)/fold:lab+foldW+colW*(i-fold);const jx=lab+foldW+colW*(n-fold),end=jx+tail;
 grid.append(h('div',{cls:'lab9'}));
 if(fold)grid.append(h('div',{cls:'col fold'},h('small',{},'09:04 to '+TT[fold-1][1]),h('b',{},['','One','Two','Three','Four','Five'][fold]+' earlier turns'),h('ul',{},TT.slice(0,fold).map(([by,at,q])=>h('li',{css:`--who:${C(by)}`},h('em',{},by),' ',at,' ',h('span',{},q.split(' ').slice(0,4).join(' ')+'\u2026')))),lnk('Unfold them',()=>go('arrive-open'))));
 if(none)grid.append(h('div',{css:`grid-column:2/${n+2};align-self:center;padding-right:40px`},h('p',{cls:'say',css:'font-size:19px;line-height:26px;max-width:40ch'},'alice shares this session from now on, so the turns before you came stay on alice\u2019s computer.'),h('p',{cls:'say m',css:'margin-top:8px'},'That is alice\u2019s choice when going live. When alice\u2019s Huddle keeps no turns, it reads the same.')));
 else for(let i=fold;i<n;i++){const[by,at,q,said]=TT[i];const c=h('div',{cls:'col'+(i===n-1?' now':''),css:`--who:${C(by)}`});
  if(get)c.append(h('small',{},h('em',{css:'opacity:.3'},'')),h('div',{cls:'bar9',css:'width:80%'}),h('div',{cls:'bar9',css:'width:60%'}));
  else{c.append(h('small',{},h('em',{},by),' '+at),h('b',{},...txt(q)));if(i<n-1)c.append(h('p',{cls:'said'},...txt(said)))}grid.append(c)}
 grid.append(h('div'));
 /* the braid: the driver thick; alice drove, carol came at 10:12 and drove at 13:05; you arrive now */
 const bh=104,svg=sv('svg',{width:cw,height:bh,style:'display:block;overflow:visible'});const yD=36,y1=64,y2=86;
 const B=[],sw=22,L=[];
 if(!none&&!get){
  B.push(fibre(`M${x(0)} ${yD}H${x(4)-sw}`,C('alice'),16));
  B.push(fibre(`M${x(4)-sw} ${yD}C${x(4)} ${yD} ${x(4)-6} ${y1} ${x(4)+20} ${y1}H${x(5)-20}C${x(5)+6} ${y1} ${x(5)} ${yD} ${x(5)+sw} ${yD}`,C('alice'),4));
  B.push(fibre(`M${x(5)+sw} ${yD}H${end}`,C('alice'),16));
  const cd=`M${x(2)} ${y1}H${x(4)-20}C${x(4)+6} ${y1} ${x(4)} ${yD} ${x(4)+sw} ${yD}`;B.push(halo(cd,9,30),fibre(cd,C('carol'),4));
  B.push(fibre(`M${x(4)+sw} ${yD}H${x(5)-sw}`,C('carol'),16));
  const cb=`M${x(5)-sw} ${yD}C${x(5)} ${yD} ${x(5)-6} ${y1} ${x(5)+20} ${y1}H${end}`;B.push(halo(cb,9,30),fibre(cb,C('carol'),4));
  B.push(ring(x(2),y1,C('carol')));L.push(['alice',x(0),yD],['carol',x(2),y1]);
 }else{B.push(fibre(`M${jx-60} ${yD}H${end}`,C('alice'),16),fibre(`M${jx-60} ${y1}H${end}`,C('carol'),4));L.push(['alice',jx-60,yD],['carol',jx-60,y1])}
 const yb=`M${jx} ${y2}H${end}`;const pb=fibre(yb,C('bob'),4);B.push(pb,ring(jx,y2,C('bob'),5));drawIn(pb);L.push(['You',jx,y2]);
 svg.append(...B);
 const br=h('div',{cls:'braid9',css:`height:${bh}px`},svg);grid.append(br);
 /* every strand named where it starts, to its left */
 for(const[t,xx,yy]of L)br.append(h('span',{cls:'sl9',css:`right:${cw-xx+12}px;top:${yy-11}px`},t));
 /* files: the shape of each change */
 const FL=[['src/webhook/','client.rs'],['src/','config.rs'],['tests/','webhook.rs'],['docs/','webhooks.md'],['src/','routes/charge.rs']];
 FL.forEach(([d,f],fi)=>{grid.append(h('div',{cls:'fr lab9'},d,h('b',{},f)));
  const cell=(is,by,w,seed)=>{const c=h('div',{cls:'fr'});if(!none&&!get&&is.length){const s=sv('svg',{width:w-20,height:26});is.forEach((i,m)=>{for(let j=0;j<2+((i+fi)%3);j++)s.append(sv('rect',{x:m*14+(j%2)*8,y:j*6,width:Math.max(16,(w-50)*(.25+((i*7+j*3+fi)%5)/9)),height:3.5,rx:1,style:`fill:${C(TT[i][0])}`}))});c.append(s)}return c};
  if(fold)grid.append(cell([...Array(fold).keys()].filter(i=>TT[i][4].includes(fi)),null,foldW));
  for(let i=fold;i<n;i++)grid.append(cell(TT[i][4].includes(fi)?[i]:[],null,colW));grid.append(h('div',{cls:'fr'}))});
 /* where you came in, and what came before, over the whole stretch */
 grid.append(h('div',{cls:'joinmark',css:`left:${jx}px;--who:${C('bob')}`}));
 if(!none)grid.prepend(h('div',{cls:'before9'+(open||narrow?' rt':''),css:`left:${lab}px;width:${jx-lab-8}px`},h('span',{},get?'Before you joined: getting it from alice\u2019s computer':'Before you joined, from alice\u2019s computer')));
 /* the right column */
 const R=h('div',{cls:'arr9',css:narrow?'':`left:${W-rightW}px;width:${rightW}px`});wrap.append(R);
 const st=none?['You joined at 14:20.','For you this session starts now.']:get?['You joined at 14:20.','Getting the turns before that from alice\u2019s computer.']:['You joined at 14:20.','Everything from 09:04 is here, from alice\u2019s computer: each question, the last answer, the tools and the files changed.'];
 R.append(h('p',{cls:'say',css:'font-weight:600'},st[0]),say(st[1],'m'));
 R.append(h('div',{css:'margin-top:26px;--mine:'+C('bob')},h('label',{cls:'cap',css:'margin-bottom:5px'},'Your suggestion'),h('textarea',{cls:'f9 mid',rows:2,placeholder:'What should Claude do next?',css:'resize:none;height:62px'}),h('div',{cls:'row9',css:'justify-content:space-between;margin-top:10px'},h('span',{cls:'say m'},'alice can send it to Claude.'),btn('Suggest to alice',()=>{},'k idle'))));
 R.append(h('div',{cls:'inses'},[['alice','hosts and drives'],['carol','since 10:12'],['You','since 14:20, can suggest']].map(([a,b])=>h('p',{},h('b',{},a),' ',h('span',{},b)))));
}

/* =================================================================== PROJECT: added to the day of phase 8 */
function proj(){
 const k=K;const wait=(f,n=0)=>{const ok=$('#cv .sess')&&$('#plist button');if(ok||n>60)setTimeout(f,60);else setTimeout(()=>wait(f,n+1),50)};
 wait(()=>{
  const pl=$('#plist');pl.append(h('button',{cls:'p9n',on:()=>go('proj-new')},'New project'));
  const who=$('#who');if(who&&!/^proj-(new|none|made|add)/.test(k))who.append(h('li',{cls:'p9repo'},h('button',{cls:'lnk',on:()=>go('proj-panel')},'acme/payments, acme/payments-docs')));
  if(/^proj-(none|new|made|add)$/.test(k)){
   $$('button:not(.p9n)',pl).forEach(b=>/made|add/.test(k)?b.setAttribute('aria-pressed','false'):b.style.display='none');
   const cv=$('#cv'),past=$('#past');cv.style.display='none';if(past)past.style.display='none';who.style.display='none';
   const box=h('div',{cls:'pbox'});cv.before(box);$('.p9n')?.remove();
   if(k==='proj-none'){box.append(h('h1',{cls:'lede'},'You are in no project yet.'),h('p',{cls:'lede2'},'These are your own sessions on this computer, by repository. Only you see them. A project shares the sessions of some repositories with some people.'));
    const W=scroll.clientWidth-(innerWidth<900?32:56),R=repoDraw(W,'none',REPOS.map(r=>({...r,c:r.c.replace(', in payments-api','')})));R.box.style.marginTop='44px';box.append(R.box);
    if(innerWidth>=900)R.box.append(h('div',{cls:'rp9-side',css:`left:${R.nowX+60}px;top:${R.yP-60}px;width:${W-R.nowX-60}px`},h('p',{cls:'say'},'acme/billing ran here today. Make it a project, and the people you add see its sessions as you do theirs.'),h('div',{cls:'row9'},btn('Make a project of acme/billing',()=>go('proj-new')),lnk('Open the team',()=>go('team')))));
    else box.append(h('div',{cls:'row9',css:'margin-top:20px'},btn('Make a project',()=>go('proj-new')),lnk('Open the team',()=>go('team'))))}
   if(k==='proj-new'){
    box.append(h('h1',{cls:'lede'},'Make a project.'),h('p',{cls:'lede2'},'Press the repositories it holds. Sessions in them belong to the project. These ran on this computer.'));
    const W=scroll.clientWidth-(innerWidth<900?32:56),R=repoDraw(W,'project');R.box.style.marginTop='44px';box.append(R.box);
    const nb=h('div',{cls:'rp9-name',css:innerWidth>=900?`left:${R.knot+26}px;top:${R.yP-62}px;width:${W-R.knot-30}px;--mine:${C(ME)}`:`--mine:${C(ME)}`},h('input',{cls:'f9 big','aria-label':'Project name',placeholder:'Name it',value:'billing'}));
    const after=h('div',{cls:'rp9-after',css:innerWidth>=900?`left:${R.knot+26}px;top:${R.yP+22}px;width:${W-R.knot-30}px`:''},h('p',{cls:'say m'},'Only you are in it until you add people.'),h('div',{cls:'row9'},btn('Make billing',()=>go('proj-made')),lnk('Cancel',()=>{location.href=location.pathname})));
    if(innerWidth>=900)R.box.append(nb,after);else box.append(nb,after);
    box.append(h('div',{css:'margin-top:26px;max-width:420px'},h('input',{cls:'f9 sm mono',placeholder:'Another repository: owner/name','aria-label':'Repository'})))}
   if(/made|add/.test(k)){pl.prepend(h('button',{'aria-pressed':'true'},h('b',{},'billing')));box.append(h('p',{cls:'say',css:'font-size:19px;line-height:26px;max-width:46ch'},'Nothing ran in billing today. Start an agent in acme/billing and its session shows here.'),h('div',{cls:'row9',css:'margin-top:18px'},btn('Start a session',()=>go('new-session'),'k o')));projPanel(k)}
   return}
  if(/^new-session/.test(k)){const past=$('#past'),ns=newSession(k);past.before(ns);if(k==='new-session-folder')setTimeout(()=>ns.scrollIntoView({block:'center'}),120)}
  if(k==='week'){const past=$('#past');past.prepend(week());past.dataset.scrollto=1;setTimeout(()=>past.scrollIntoView({block:'start'}),100)}
  if(k==='refuse'){const ob=$$('#cv button').find(b=>/Open the window/.test(b.textContent));if(ob){const row=h('div',{css:'display:flex;gap:8px;align-items:center;margin-top:6px'},h('input',{cls:'f9 sm',value:'Push after the tests pass, please.','aria-label':'Why, for dana\u2019s agent',css:'flex:1;font-size:15px'}),btn('Refuse',()=>{row.replaceWith(h('span',{css:'display:block;margin-top:6px;font-weight:600;font-size:15px'},'Refused. dana\u2019s agent got your note.'))},'k s'),lnk('Cancel',()=>{row.replaceWith(ob)}));ob.replaceWith(row)}}
  if(k==='approver-offline'){const cb=$$('#cv button').find(b=>/Check again/.test(b.textContent));if(cb){const en=cb.parentNode;en.replaceChildren(h('span',{css:'color:var(--ink)'},'Waits for dana\u2019s approval'),h('span',{cls:'mono'},'git push origin error-pages'),h('span',{css:'font-size:14px;line-height:19px'},'dana is offline since 11:40. bob may answer too. If no one does by 14:25, it is refused.'),btn('Ask bob',e=>{e.target.replaceWith(h('span',{cls:'did9'},'Asked. bob sees it now.'))},'k s o'))}}
  if(/^(proj-panel|proj-let|proj-repo|gate|proj-end)/.test(k))projPanel(k);
 });
}
/* the project's people as strands that join its bundle */
function projDraw(people,waiting,onPick){
 const Wp=340,rowH=30,yb=people.length*rowH/2+10,xb=230,svg=sv('svg',{width:Wp,height:people.length*rowH+(waiting?rowH:0)+10,'aria-hidden':'true',style:'overflow:visible'});
 const box=h('div',{cls:'pd9',css:`height:${people.length*rowH+(waiting?rowH:0)+10}px`},svg);
 people.forEach(([p,label,state],i)=>{const y=12+i*rowH,dy=yb+(i-(people.length-1)/2)*6;
  const d=`M96 ${y}C${xb-70} ${y} ${xb-60} ${dy} ${xb} ${dy}H${Wp}`;
  if(state==='out'){svg.append(fibre(`M96 ${y}H130`,C(p),3,{op:.5}))}
  else if(state==='adding'){svg.append(fibre(d,'var(--life)',1.5),ring(102,y,C(p),4.5))}
  else{const f=fibre(d,C(p),state==='new'?4:3.5);svg.append(halo(d,7,30),f);if(state==='new')drawIn(f)}
  box.append(h('button',{cls:'pdn'+(state==='out'?' out':''),css:`top:${y-11}px`,on:()=>onPick&&onPick(p)},label))});
 if(waiting){const[p,label]=waiting,y=12+people.length*rowH;svg.append(fibre(`M96 ${y}C${xb-90} ${y} ${xb-90} ${y} ${xb-40} ${y}`,'var(--life)',1.5),ring(xb-34,y,C(p),4.5));box.append(h('span',{cls:'pdn w',css:`top:${y-11}px`},label))}
 return box;
}
function projPanel(k){
 const own=/^proj-(made|add)$/.test(k),b=$('#who button');if(!own&&b&&!$('#side'))b.click();
 setTimeout(()=>{const s=own?null:$('#side');const box=s||h('aside',{id:'side9'});if(!s)(innerWidth<900?$('.pbox'):document.body).append(box);
  const who=$('#who');if(who&&!own&&!$('.p9repo'))who.append(h('li',{cls:'p9repo'},h('button',{cls:'lnk'},'acme/payments, acme/payments-docs')));
  const name=own?'billing':'payments-api';const S=[];
  S.push(h('button',{id:'shut',on:()=>{location.href=location.pathname}},'Close'),h('h2',{},name),h('p',{cls:'as'},own?'Yours. Made just now.':'Yours. bob may change it too.'));
  S.push(h('h3',{cls:'h9'},'People'));
  if(own){
   const add=k==='proj-add';
   S.push(projDraw([['alice','You'],['eli','eli',add?'adding':'out'],['bob','bob','out'],['carol','carol','out'],['dana','dana','out']],null,p=>{if(p!=='alice')go('proj-add')}));
   if(add)S.push(h('p',{cls:'give'},'Add ',h('b',{},'eli'),' to billing.'),wcode('P6JR','eli would see the sessions of billing and could write to them.',()=>go('proj-made'),()=>go('proj-made')));
   else S.push(say('Press a name to add that person. They see the sessions of billing and can write to them. Huddle asks in its window first.','m'));
  }else{
   const let_=k==='proj-let',info=h('div',{cls:'pinfo'});
   const pick9=p=>{const t={alice:['You own payments-api.'],bob:['bob may change the project.',lnk('Take that back',()=>{})],carol:['carol sees the sessions of payments-api and can write to them.',atOnce('Take carol out','carol is out of payments-api.')],dana:['dana approves pushes here.',atOnce('Take dana out','dana is out of payments-api.')],eli:['eli is away today.',atOnce('Take eli out','eli is out of payments-api.')]}[p];info.replaceChildren(h('p',{cls:'say'},t[0],' ',t[1]||null),h('div',{cls:'row9'},lnk('Let someone change the project',()=>{})))};
   S.push(projDraw([['alice','You'],['bob','bob'],['carol','carol'],['dana','dana'],['eli','eli']],['bob','bob-studio'],pick9));
   S.push(h('p',{cls:'say w9'},'bob-studio is not in yet. It joined with the team link, so payments-api does not count it as bob\u2019s by itself.'));
   if(let_)S.push(wcode('L8QC','bob-studio would see the sessions of payments-api and could write to them.',()=>go('proj-panel'),()=>go('proj-panel')));
   else S.push(h('div',{cls:'row9'},btn('Let bob-studio in',()=>go('proj-let'),'k s')));
   S.push(info,say('Press a name to see what that person may do here.','m'));
   S.push(h('h3',{cls:'h9'},'Repositories'),h('p',{cls:'repo9'},['acme/payments','acme/payments-docs'].map(r=>h('span',{},h('code',{},r),' ',atOnce('Take out','Taken out.')))));
   if(k==='proj-repo')S.push(h('p',{cls:'say m'},'Seen on this computer:'),h('div',{cls:'opts9 big'},['acme/payments-worker','acme/web'].map(r=>h('button',{cls:'mono',on:e=>{e.target.parentNode.replaceWith(wcode('R2PX',r+' would show its sessions to everyone in payments-api.',()=>go('proj-panel'),()=>go('proj-panel')))}},r))),h('input',{cls:'f9 sm mono',placeholder:'or type owner/name',css:'margin-top:10px'}));
   else S.push(h('div',{cls:'row9'},lnk('Add a repository',()=>go('proj-repo'))));
   S.push(h('h3',{cls:'h9'},'Before an agent acts'));
   const loose=k==='gate-loosen';
   S.push(h('p',{cls:'give'},'In payments-api, ',pick(loose?'git push':'changes and commands',['every tool call','changes and commands','commands','git push','files in migrations/'],o=>go(o==='git push'||o==='commands'||o==='files in migrations/'?'gate-loosen':'gate')),' wait for ',pick('dana or bob',['dana or bob','dana','anyone you let approve']),' to say yes. A call waits up to ',pick('5 minutes',['30 seconds','2 minutes','5 minutes','9 minutes']),', then it is refused.'));
   if(loose)S.push(wcode('W3LC','Fewer calls would wait for dana or bob.',()=>go('gate'),()=>go('gate')));
   S.push(h('p',{cls:'say m'},'Stricter rules apply at once. Looser ones ask in Huddle\u2019s window. On this computer the rules are on. ',lnk('Turn them off here',e=>{e.target.replaceWith(wcode('G5OF','Calls on this computer would run without asking anyone.',()=>go('gate'),()=>go('gate')))})));
   if(k==='proj-end')S.push(h('div',{cls:'sure',css:'margin-top:26px'},h('p',{},h('b',{},'End payments-api?'),' Its sessions stop being shared with bob, carol, dana and eli. Nothing is deleted from anyone\u2019s computer.'),h('div',{cls:'row9',css:'margin-top:0'},btn('End payments-api',()=>{location.href=location.pathname}),btn('Keep it',()=>go('proj-panel'),'k o'))));
   else S.push(h('div',{css:'margin-top:30px'},lnk('End this project',()=>go('proj-end'))));
  }
  box.replaceChildren(...S);if(/^gate/.test(k))setTimeout(()=>box.querySelector('.give')?.scrollIntoView({block:'center'}),50);if(k==='proj-end')setTimeout(()=>box.scrollTop=box.scrollHeight,50);
 },160);
}
function newSession(k){
 const w=$('#cv').clientWidth,nx=parseFloat($('#cv .nw')?.style.left)||w*.72,narrow=innerWidth<900,fold=k==='new-session-folder';
 const s=sv('svg',{width:w,height:30,style:'position:absolute;left:0;top:'+(narrow?92:52)+'px;overflow:visible'});s.append(fibre(`M${nx-190} 15H${nx-16}`,C(ME),1.5),ring(nx-9,15,C(ME),5.5));
 const lab=h('div',{cls:'ns9',css:narrow?'left:0;top:0;right:0':`right:${w-nx+210}px;top:30px;text-align:right`},h('b',{cls:'nm9',css:'display:block'},'New session'),h('p',{},'Start ',pick('Claude Code',['Claude Code','Codex']),' in ',h('button',{cls:'pick',on:()=>go('new-session-folder')},'~/code/payments'),'.'),h('small',{},'Live from the start, so that bob and carol can join.'));
 const act=h('div',{cls:'ns9',css:narrow?'left:0;top:136px;right:0':`left:${nx+36}px;top:40px;width:330px`},btn('Start it',e=>{act.replaceChildren(wcode('Q5NA','It shows the folder and who may join.',()=>go('new-session'),()=>{location.href=location.pathname}))},'k o'),h('small',{},'Codex starts in its own terminal: open one in the folder and run codex there.'));
 const sec=h('section',{cls:'nsec','data-scrollto':fold?1:null,css:`height:${(narrow?230:150)+(fold?(narrow?260:150):0)}px`},lab,s,act);
 if(fold){/* a browser cannot hand the page a folder's full path, so: the folders your sessions ran in, each a thread of
   those sessions on the Team clock, the chosen one bending into the new session; or a typed path */
  const F=[{n:'~/code/payments',c:'12 sessions',hist:CC_HIST,today:[['09:00',null],['12:10',null]],on:1},{n:'~/code/payments-docs',c:'3 sessions',hist:{10:['14:00','15:20'],16:['09:30','10:10']},today:[],on:0},{n:'~/work/payments-old',c:'1 session, 9 Dec',hist:{9:['11:00','12:30']},today:[],on:0}];
  const R=repoDraw(w,'project',F,{one:1,slotLabel:narrow?null:'the new session',slot:narrow?w-14:nx-9,now:narrow?null:nx-150,knot:narrow?null:nx-60,pick:r=>{const p=$('.ns9 .pick+button,.ns9 button.pick:not([aria-expanded])',sec);const b=$$('.ns9 p button.pick',sec)[1];if(b)b.textContent=r.n}});
  const fw=h('div',{cls:'nsf9',css:`top:${narrow?236:150}px`},h('p',{cls:'say m',css:'margin-bottom:6px'},'Folders your sessions ran in, in repositories of payments-api. Press one.'),R.box,h('input',{cls:'f9 sm mono',placeholder:'or type the full path','aria-label':'Folder',css:'max-width:420px;margin-top:14px'}));
  sec.append(fw);sec.style.height=((narrow?236:150)+R.Hh+110)+'px';
  s.style.display='none';
 }
 return sec;
}
function week(){
 const D=[['Mon 21 Dec',[['alice',9,12.5],['bob',9.5,11],['alice',13,17.5],['dana',10,15],['bob',14,18],['alice',15.5,16.5]],'6 sessions. 31 files changed, most often config.rs.'],
  ['Fri 18 Dec',[['alice',10,12],['eli',11,16],['alice',14,15.5]],'3 sessions. 12 files changed.'],
  ['Thu 17 Dec',[['bob',8.5,12],['carol',9,10.5],['dana',11,17],['alice',13,18],['carol',14,16],['bob',15,17],['alice',9,10],['dana',9.5,10.5]],'8 sessions. 44 files changed, most often refund.rs.'],
  ['Wed 16 Dec',[['alice',10,11.5]],'1 session. 2 files changed.'],
  ['Tue 15 Dec',[['dana',9,13],['bob',10,12],['dana',14,17],['bob',15,18.5]],'4 sessions. 9 files changed.']];
 const narrow=innerWidth<900,box=h('div',{cls:'wk9'},h('h2',{},'This week'),h('p',{cls:'say m'},'From what this computer keeps. Counts are sample data.'));
 const ul=h('ul',{});box.append(ul);const SW=narrow?Math.min(300,innerWidth-40):300,X=t=>(t-8)/11*SW;
 for(const[d,ss,t]of D){const s=sv('svg',{width:SW,height:26,style:'display:block;overflow:visible'});const lanes=[];
  for(const[p,a,b]of ss){let l=0;while(lanes[l]!=null&&lanes[l]>a)l++;lanes[l]=b;s.append(fibre(`M${X(a)} ${4+l*6}H${X(b)}`,C(p),3.2))}
  ul.append(h('li',{},h('b',{},d),s,h('span',{},t),lnk('Open the day',()=>{})))}
 return box;
}

/* =================================================================== EVERYWHERE */
function halt(){
 const back=K==='stopped-back';
 const s=sv('svg',{width:300,height:20,class:'hstrand'});s.append(fibre('M3 10H160',C(ME),5));if(back){const p=fibre('M160 10H297',C(ME),5);s.append(p);drawIn(p)}else s.append(fibre('M168 10H178',C(ME),5,{op:.4}),fibre('M188 10H192',C(ME),5,{op:.2}));
 /* launchd and systemd start it again (KeepAlive, Restart=always); the Windows Run key does not */
 const again=OS==='mac'?'On this Mac it starts again by itself, and this page comes back with it. If it does not, open Huddle from Applications.':OS==='linux'?'Its service starts it again by itself, and this page comes back with it. If it does not, open Huddle from your applications.':'On Windows it does not start again by itself. Open Huddle from the Start menu.';
 const b=h('div',{id:'halt',role:'status'},s,back?h('h2',{},'Huddle is back.'):h('h2',{},'Huddle on this computer stopped at 14:22.'),
  back?say('This page is live again.','m'):say('Nothing reaches this page now. '+again,'m'),
  back?null:h('div',{cls:'row9'},btn('Try now',()=>go('stopped-back'),'k o'),h('span',{cls:'say m'},'Looking for it every few seconds.')));
 document.body.append(b);if(back)setTimeout(()=>{b.style.transition='opacity .6s';b.style.opacity='0';document.body.classList.remove('stopped9')},1600);
}

addEventListener('resize',()=>{if(grp(K)&&grp(K)!=='proj'){clearTimeout(window.__p9r);window.__p9r=setTimeout(()=>render(),120)}});
if(K){if(document.readyState==='complete')render();else addEventListener('load',()=>setTimeout(render,30))}
