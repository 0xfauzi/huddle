'use strict';
/* The three ideas, each a real picture on the same data, at the same two moments: the first opening, and the moment
   bob has just come in (alice's page, 14:21). A is first.js. B and C are drawn here. */
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,F=HUD.first,{h,sv}=C,DATA=HUD.data;
const I={};HUD.ideas=I;
const mark=(T)=>h('p',{cls:'mark'},T?h('b',{},'acme'):'Huddle',h('span',{},'On this computer, alice-laptop'));
I.render=(idea,m,root)=>{const st=DATA.STATES.find(s=>s.k===m);
 if(idea==='A')return F.render(st,root);
 const T=F.truth(st),W=root.clientWidth;const sec=h('section',{id:'start',cls:'f1 wide'});root.replaceChildren(sec);
 if(idea==='B')ideaB(T,sec,W);else ideaC(T,sec,W)};
/* B: the Team page from the first second. Rows on the Team clock (13 days, then today); the steps are what waits for
   you, top right, as on Team. */
function ideaB(T,sec,W){const first=T.step==='first';
 const top=h('div',{cls:'tm-top'});sec.append(h('p',{cls:'mark'},first?'Huddle':h('b',{},'acme'),h('span',{},first?'On this computer, alice-laptop':'2 people, both here')),top);
 top.append(h('div',{},h('h1',{cls:'lede'},first?'Only you, so far.':'bob is in acme.'),h('p',{cls:'lede2'},first?'This is where your team will be: one row each, two weeks and today. Start a team, or join one.':'bob is new: no day of work behind the row yet.')));
 const waits=h('div',{cls:'tm-waits'});top.append(waits);
 if(first)waits.append(h('div',{cls:'tm-wait'},h('p',{},'Start a team and send the link.'),D.btn('Start a team',()=>{})),h('div',{cls:'tm-wait'},h('p',{},'Or join a team someone sent you.'),D.btn('Join a team',()=>{},'k o')));
 else waits.append(h('div',{cls:'tm-wait'},h('p',{},'bob-desktop joined at 14:21. Compare words to know it is bob.'),D.btn('Compare words',()=>{})),h('div',{cls:'tm-wait'},h('p',{},'Codex needs one step: type /hooks there and trust Huddle\u2019s two entries.')));
 const dw=h('div',{cls:'f1d',css:'margin-top:46px'});sec.append(dw);const xN=Math.round(W*.66),svg=D.svg(W,320);dw.append(svg);
 const c=K.make(0,xN,{now:T.now,hist:xN*.36,t0:K.first(T.now)});const ax=h('div',{cls:'f1ax'});dw.append(ax);K.axis(ax,c,{y:0});const g=sv('g',{});K.lines(g,c,26,300);svg.append(g);
 const rows=first?[['alice',T.opened]]:[['alice',DATA.ALICE.since],['bob',DATA.ALICE.people[0].joined]];
 rows.forEach(([n,t],i)=>{const y=80+i*92,x=c.X(t);svg.append(D.fibre(`M${x} ${y}H${xN}`,F.col(n),4),sv('circle',{cx:x,cy:y,r:3.5,style:`fill:${F.col(n)}`}));
  dw.append(D.at(h('div',{cls:'f1lab bname'},h('b',{},n==='alice'?'You':n),h('span',{},i?'joined at 14:21, on bob-desktop':first?'on alice-laptop, no team yet':'started acme at 14:17')),xN+24,y-16))});
 const yN=80+rows.length*92;svg.append(D.fibre(`M${xN-60} ${yN}H${xN-6}`,'var(--bar)',2),D.ring(xN,yN,'var(--dot)',4.5));dw.append(D.at(h('div',{cls:'f1lab bname m'},h('b',{},first?'Your team':'Someone new')),xN+24,yN-14));
 dw.style.minHeight=yN+80+'px'}
/* C: the computers, and how they reach each other. This computer is a knot; its agents come into it; each computer
   that joins is a strand to it, labelled with how it is reached; the relay is a point under them. */
function ideaC(T,sec,W){const first=T.step==='first';
 sec.append(mark(!first),h('h1',{cls:'lede'},first?'This computer, on its own.':'bob-desktop reaches this computer.'),h('p',{cls:'lede2'},first?'Huddle connects the computers of the people you work with, and the coding agents on them.':'Directly, in 7 ms. Compare words with bob to know it is bob.'));
 const dw=h('div',{cls:'f1d'});sec.append(dw);const svg=D.svg(W,460);dw.append(svg);const cx=W*.36,cy=180,ac=F.col('alice'),bc=F.col('bob');
 /* the computer: a short thick bar, its name under it */
 svg.append(D.fibre(`M${cx} ${cy-34}V${cy+34}`,ac,12));
 dw.append(D.at(h('div',{cls:'f1lab bname'},h('b',{},'alice-laptop'),h('span',{},first?'this computer':'this computer, the relay')),cx-60,cy+50));
 const ags=first?[['Claude Code',1],['Codex',1]]:[['Claude Code',2],['Codex',3]];
 ags.forEach(([n,s],i)=>{const y=cy-22+i*44,x0=cx-330;svg.append(s===1?D.fibre(`M${x0+110} ${y}H${cx-120}`+D.curve(cx-120,y,cx-12,cy-14+i*28).replace(/^M[^C]*/,''),'var(--bar)',2):D.fibre(`M${x0+110} ${y}H${cx-120}`+D.curve(cx-120,y,cx-12,cy-14+i*28).replace(/^M[^C]*/,''),ac,3.5));
  if(s===3)svg.append(D.ring(cx-40,cy-14+i*28,ac,4.5));dw.append(D.at(h('div',{cls:'f1lab f1ag'},h('b',{},n)),x0,y-11))});
 if(first){svg.append(D.fibre(`M${cx+6} ${cy}H${cx+240}`,'var(--bar)',2),D.ring(cx+248,cy,'var(--dot)',5));dw.append(D.at(h('div',{cls:'f1lab bname m'},h('b',{},'Another computer'),h('span',{},'start a team, or join one')),cx+266,cy-16))}
 else{const bx=W*.7;svg.append(D.fibre(D.curve(cx+6,cy-20,bx,cy-70),bc,5),D.fibre(`M${bx} ${cy-104}V${cy-36}`,bc,12));
  dw.append(D.at(h('div',{cls:'f1lab bname'},h('b',{},'bob-desktop'),h('span',{},'bob, since 14:21')),bx+20,cy-88),D.at(h('div',{cls:'f1lab f1ev m'},'directly, 7 ms'),(cx+bx)/2-30,cy-70));
  svg.append(D.fibre(D.curve(cx+6,cy+20,bx-40,cy+80),'var(--bar)',2),D.ring(bx-34,cy+80,'var(--dot)',5));dw.append(D.at(h('div',{cls:'f1lab bname m'},h('b',{},'Someone else'),h('span',{},'the link waits')),bx-14,cy+64))}
 dw.style.minHeight='420px'}
}
