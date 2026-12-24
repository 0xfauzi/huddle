'use strict';
/* The three ideas, each drawn on the same data (data.js, five). ?idea=1, 2 or 3.
   1 Rows and a braid: the approved 07-team drawing, as the page draws it today (teamdraw.js), fed real-looking data.
   2 Gathered: people in one session lie in one rope (gather.js). The kept idea.
   3 Knots, now only: no clock. Each person a strand from their name into what they are in now; a session is a knot
     where its people's strands meet; whoever is alone runs into their own session; away people end in a ring. */
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,{h,sv}=C,hm=C.hm;
const I={};HUD.ideas=I;
const shell=(M,L,body,legend)=>{const sec=h('section',{id:'team'});const top=h('div',{cls:'tm-top'});
 top.append(h('h1',{cls:'tm-lede'},L[0],h('span',{},L[1])));
 top.append(h('div',{cls:'tm-waits'},h('div',{cls:'tm-wait'},h('p',{},'dana\u2019s Codex wrote to retry-timeouts at 10:05. It is held for you.'),D.btn('Read it',()=>{},'k s')),h('div',{cls:'tm-wait'},h('p',{},'bob-studio is new since you compared words with bob.'),D.btn('Compare again',()=>{},'k o s'))));
 sec.append(top,body);if(legend)sec.append(h('p',{cls:'tm-key'},legend));return sec};
const L5=['bob and carol are in retry-timeouts with you.',' eli works alone in faster-ci. dana has been away since 11:40.'];

/* ---- 1: rows and a braid (teamdraw.js as it is) ---- */
function idea1(M){const me='alice',r=M.ropes[0];
 const parts=[me,...r.members.map(m=>m.name).filter(n=>n!==me)],mid=Math.floor(parts.length/2),homeOf=w=>parts.indexOf(w)-mid;
 const ev=[...new Set([r.start,...r.members.map(m=>m.joined),...r.drive.map(d=>d[0])])].sort((a,b)=>a-b),kf=[];
 for(const t of ev){const present=r.members.filter(m=>m.joined<=t).map(m=>m.name);let d=r.host;for(const[at,n]of r.drive)if(at<=t)d=n;const lanes={};for(const p of present)lanes[p]=homeOf(p);if(lanes[d]!==0){const o=present.find(p=>lanes[p]===0);if(o)lanes[o]=lanes[d];lanes[d]=0}kf.push([t,lanes])}
 const B={id:r.id,label:r.label,text:r.text,host:r.host,start:r.start,parts,kf,drive:r.drive,turns:r.turns};
 const order=['alice','bob','carol','eli','dana'];
 const say={alice:{d:'host retry-timeouts',x:'On alice-laptop. alice-studio is offline since 09:12.'},bob:{d:'drives since 13:25',x:'May drive until 17:00.'},carol:{d:'watches since 10:12',x:'Words not compared.',xl:['Compare words',()=>{}]},eli:{d:'alone since 11:50',x:'On eli-laptop. Words compared.'},dana:{d:'away since 11:40',x:'dana-desktop is offline. Words compared.'}};
 const people=order.map(n=>{const p=M.people.find(q=>q.name===n);return{...p,solos:p.solos.map(s=>({...s})),say:say[n]}});
 const TM={now:M.now,people,groups:[{names:order}],braid:B,msgs:M.msgs,files:M.files,hist:true};
 D.LOOK=D.assign(order,{},D.TEAM);
 const W=D.width()-56,G=HUD.teamdraw.draw(TM,{width:W,onName(){},onSession(){}});
 const acts=h('div',{cls:'tm-acts'},D.lnk('Invite someone',()=>{}),D.lnk('This computer',()=>{}));D.at(acts,G.nameX,0);G.stage.querySelector('.tm-axis').append(acts);
 D.mount(shell(M,L5,G.stage,'Left of the line, the 13 days before today: a bead where someone worked in a project you share, and a line of your colour under it where you were in one session together.'));G.place()}

/* ---- 3: knots, now only ---- */
function idea3(M){const W=D.width()-56,me='alice',stage=h('div',{cls:'tm-stage i3'});stage.style.width=W+'px';
 const r=M.ropes[0],ppl=['alice','bob','carol','eli','dana'],by=Object.fromEntries(M.people.map(p=>[p.name,p]));
 const nameX=0,nameW=210,x0=nameW+20,kx=Math.round(W*.52),x1=W-430;
 const PY=92,y0=70,Y={};ppl.forEach((n,i)=>Y[n]=y0+i*PY);
 const Hgt=y0+ppl.length*PY;stage.style.height=Hgt+'px';
 const svg=sv('svg',{width:W,height:Hgt,class:'tm-ink','aria-hidden':'true'});stage.append(svg);
 const g1=sv('g',{}),g2=sv('g',{}),g3=sv('g',{});svg.append(g1,g2,g3);
 /* the knot of retry-timeouts: its people's strands meet in it, the driver's thick */
 const ky=Y.bob,members=['alice','bob','carol'],drv='bob',LG=7;
 const lane={bob:0,alice:-1,carol:1};
 for(const n of members){const yk=ky+lane[n]*LG,w=n===drv?13:4;
  const d=`M${x0} ${Y[n]}C${x0+(kx-x0)*.55} ${Y[n]} ${kx-(kx-x0)*.35} ${yk} ${kx} ${yk}H${x1}`;
  (n===drv?g2:g1).append(sv('path',{d,style:`fill:none;stroke:${D.col(n)};stroke-width:${w};stroke-linecap:round`,class:n===drv?'tm-drv':''}))}
 const lb=h('button',{cls:'tm-sn b'},h('b',{},r.label),h('span',{},r.text));D.at(lb,kx,ky-LG-62);stage.append(lb);
 stage.append(D.at(h('p',{cls:'i3-w'},'since 09:04. bob drives since 13:25, may until 17:00. carol watches since 10:12.'),kx,ky+LG+16));
 /* eli: alone, into faster-ci */
 g1.append(sv('path',{d:`M${x0} ${Y.eli}H${x1}`,style:`fill:none;stroke:${D.col('eli')};stroke-width:4;stroke-linecap:round`}));
 const le=h('button',{cls:'tm-sn'},h('b',{},'faster-ci'),h('span',{},'Cache the cargo registry between CI runs.'));D.at(le,kx,Y.eli-27);stage.append(le);
 /* dana: away, the strand stops in a ring where refund-emails was left */
 g1.append(sv('path',{d:`M${x0} ${Y.dana}H${kx-40}`,style:`fill:none;stroke:${D.col('dana')};stroke-width:2;stroke-linecap:round`}),sv('path',{d:`M${kx-40} ${Y.dana}H${x1}`,style:'fill:none;stroke:var(--life);stroke-width:1.25'}));
 g3.append(sv('circle',{cx:kx-40,cy:Y.dana,r:4.4,class:'tm-ring',style:`stroke:${D.col('dana')}`}));
 const ld=h('button',{cls:'tm-sn'},h('b',{},'refund-emails'),h('span',{},'left at 11:40')); D.at(ld,kx-30,Y.dana-27);stage.append(ld);
 /* dana's held message: from dana's strand to the knot, a black bar */
 const xm=kx+70;g3.append(sv('path',{d:`M${kx-60} ${Y.dana-2}C${kx-60} ${Y.dana-120} ${xm} ${ky+90} ${xm} ${ky+LG+9}`,style:`fill:none;stroke:${D.col('dana')};stroke-width:2`}),sv('rect',{x:xm-2.75,y:ky-LG-10,width:5.5,height:2*LG+20,rx:2.75,class:'tm-blk'}));
 for(const n of ppl){const p=by[n];const e=h('div',{cls:'tm-r'+(p.online?'':' off')},h('div',{cls:'l1'},h('button',{cls:'nm'},n===me?'You':n)));e.style.setProperty('--who',D.col(n));D.at(e,0,Y[n]);stage.append(e)}
 const body=h('div',{},stage);D.mount(shell(M,L5,body,'Each name runs into what that person is in now. Where strands meet, those people are in one session; the thick one drives.'))}

I.draw=(k,M)=>{D.setTeam(M.people.map(p=>({name:p.name,joined:p.joined,by:p.by})));if(k==='1')idea1(M);else if(k==='3')idea3(M);else HUD.team2.draw(M)};
}
