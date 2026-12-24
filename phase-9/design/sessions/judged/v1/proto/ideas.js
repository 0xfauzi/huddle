'use strict';
/* The three ideas, each drawn on the same moment: 14:20, alice hosts refund-emails (Codex in her terminal) since
   13:40; bob joined 13:44 and drives until 15:05; carol joined 13:52; carol's suggestion of 14:16 waits. */
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,{h,sv,hm,col,tint}=C,S=HUD.sess,L=()=>S.lib;
const I={};HUD.ideas=I;
const mount=(head,where)=>{document.querySelector('h1').textContent=head;document.getElementById('where').textContent=where;const p9=document.getElementById('p9');p9.hidden=false;p9.replaceChildren();return p9};
const zoom=lv=>{document.querySelectorAll('[data-z]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.z===lv)));const z=document.querySelector(`[data-z=${lv}]`);document.querySelector('#zoom i').style.transform=`translateX(${z.offsetLeft}px) scaleX(${z.offsetWidth/100})`};
const tag=(p9,t)=>p9.prepend(h('p',{cls:'idea9'},t));

/* Idea 1: the door. The session on its own clock; what waits runs black from its mark to the door at now. */
function one(){const p9=mount('refund-emails','payments-api, Codex in your terminal, ~/code/payments');zoom('session');S.state='waits';S.render();tag(p9,'Idea 1: the door')}

/* Idea 2: the sleeve on the day. No view of its own: on the project day, the session's strand gets a sleeve of fine
   hairs, one per guest, from the minute they joined; what waits is a black stop at the strand's end, with its words
   in the end column. */
function two(){const{line,dot,at,ribbon,axis,REFUND,T,MIN,P}=L();const p9=mount('payments-api','storefront  1 live    infra-tools');zoom('project');tag(p9,'Idea 2: the sleeve on the day');
 const W=p9.clientWidth-56,root=h('div',{cls:'fo'});p9.append(root);const stage=h('div',{cls:'fo-stage'});root.append(stage);const ink=sv('svg',{class:'fo-ink'});stage.append(ink);
 const EW=360,endX=W-EW,nowX=endX-28,t0=T(9,0),now=T(14,20),X=t=>(Math.max(t0,Math.min(now,t))-t0)/(now-t0)*nowX;
 const ax=h('div',{cls:'fo-ax'});stage.append(ax);axis(ax,{first:[{x:nowX,t:'14:20',cl:'now',al:1}],X,t0,now,pxh:nowX/5.3});
 const rows=[{label:'rate-limits',q:'Run the load test and keep the numbers in docs/limits.md.',sub:'Claude Code on your computer',from:T(11,2),p:'alice'},
  {label:'error-pages',q:'Say what went wrong, in plain words.',sub:'Claude Code on your computer',from:T(13,40),p:'alice'},
  {label:'refund-emails',q:'When the mail server answers 421, try once more.',sub:'Codex in your terminal. Hosted since 13:40',from:T(13,2),p:'alice',host:true},
  {label:'faster-ci',q:'Cache the cargo registry between runs.',sub:'Claude Code on eli\u2019s computer',from:T(9,40),to:T(14,5),p:'eli'}];
 let y=96;for(const r of rows){const lx=X(r.from),late=lx>nowX*.45;const lb=h('div',{cls:'fo-dl'+(late?' late':'')},h('b',{},r.label),h('p',{},r.q),h('small',{},r.sub));stage.append(lb);
  if(late){lb.style.right=(W-lx+18)+'px';lb.style.top=(y-22)+'px';lb.style.textAlign='right'}else{at(lb,lx,y-74)}
  const yy=y;const ms=[];for(let t=r.from+4*MIN;t<(r.to||now);t+=(9+((t/MIN)%7))*MIN)ms.push(t);
  const dr=r.host?[{p:'alice',from:r.from},{p:'bob',from:T(14,5)}]:[{p:r.p,from:r.from}];
  if(r.host){/* the sleeve: guests' hairs alongside, from when they joined */
   const g=[['bob',T(13,44),-12],['carol',T(13,52),12]];for(const[p,t,dy]of g){ink.append(P(`M${X(t)} ${yy}C${X(t)+16} ${yy} ${X(t)+16} ${yy+dy} ${X(t)+32} ${yy+dy}L${nowX} ${yy+dy}`,'',`fill:none;stroke:${col(p)};stroke-width:2;stroke-linecap:round`));ink.append(D.ring(X(t),yy,col(p),3.4))}
   ink.append(line(X(T(13,40)),yy-22,X(T(13,40)),yy+22,'fo-fine'));
   ink.append(P(`M${X(T(14,16))} ${yy+12}L${nowX+10} ${yy+12}`,'fo-blk'));ink.append(dot(X(T(14,16)),yy+12,col('carol'),3.6));
   const pts=[];for(let x=nowX;x<=nowX+20;x+=3)pts.push({x,y:yy-12,w:7});ink.append(P(K.ribbon(pts,{flatStart:true}),'tm-s',`fill:${tint('bob')}`))}
  const Y=()=>yy;ribbon(ink,{X,Y,drive:dr.map(d=>({...d})),moments:ms,x1:X(r.to||now),cr:4,amp:5,bw:6,sig:6});
  if(r.host){const e=h('div',{cls:'fo-endl blk',css:`--ew:${EW-20}px`},h('b',{},'carol suggests, 14:16'),h('q',{},'Back off before trying again: 2 seconds, then 4, then give up and log it.'),D.row(D.btn('Copy for Codex',()=>0,'k'),D.btn('Drop',()=>0,'k o')),h('p',{cls:'cap'},'bob drives until 15:05. carol is in it too.'));at(e,endX,yy+12);stage.append(e)}
  y+=r.host?200:150}
 ink.append(line(nowX,24,nowX,y-80,'fo-now'));stage.style.height=y+'px';ink.setAttribute('width',W);ink.setAttribute('height',y)}

/* Idea 3: the leases. What each person may do, as bars on a clock that runs on past now: hosting (open-ended, while
   a page is open), each guest's right to watch in full (until it ends), the wheel lent to bob (until 15:05), and
   what they used of it. The session itself is only a row of ticks. What waits is a black dot at now. */
function three(){const{line,dot,at,axis,T,MIN,P}=L();const p9=mount('refund-emails','payments-api, Codex in your terminal, ~/code/payments');zoom('session');tag(p9,'Idea 3: the leases');
 const W=p9.clientWidth-56,root=h('div',{cls:'fo'});p9.append(root);
 root.append(h('div',{cls:'fo-top'},h('p',{cls:'fo-lede'},'Who may do what in refund-emails, ',h('span',{},'and until when.'))));
 const stage=h('div',{cls:'fo-stage'});root.append(stage);const ink=sv('svg',{class:'fo-ink'});stage.append(ink);
 const LW=150,EW=360,x0=LW,x1=W-EW-30,t0=T(13,0),t1=T(17,30),now=T(14,20),X=t=>x0+(t-t0)/(t1-t0)*(x1-x0),nowX=X(now);
 const ax=h('div',{cls:'fo-ax'});stage.append(ax);
 const lab=(x,t,c)=>{const e=h('span',{cls:'tm-t '+(c||'')},t);ax.append(at(e,x,0))};
 for(const H of[13,14,15,16,17])lab(X(T(H,0)),H+':00');lab(nowX,'14:20','now');
 const rows=[{n:'Codex',sub:'the session',y:70},{n:'You',sub:'host',y:140},{n:'bob',sub:'drives until 15:05',y:220},{n:'carol',sub:'in it since 13:52',y:300}];
 for(const r of rows){const e=h('div',{cls:'fo-hl'},h('b',{},r.n),' ',r.sub);at(e,0,r.y);e.style.width=LW+'px';e.style.whiteSpace='normal';stage.append(e)}
 /* the session: ticks for turns */
 ink.append(line(X(T(13,2)),70,nowX,70,'',`stroke:var(--mid);stroke-width:2`));for(const t of[T(13,2),T(13,31),T(13,59),T(14,12)])ink.append(line(X(t),62,X(t),78,'',`stroke:var(--ink);stroke-width:2`));
 /* hosting: from 13:40, open-ended */
 ink.append(line(X(T(13,40)),140,nowX,140,'',`stroke:${col('alice')};stroke-width:8;stroke-linecap:round`));
 for(let i=0;i<6;i++)ink.append(line(nowX+8+i*22,140,nowX+20+i*22,140,'',`stroke:${col('alice')};stroke-width:8;opacity:${.6-i*.1}`));
 const hl=h('span',{cls:'fo-hl'},'while a Huddle page is open here');at(hl,nowX+150,140);stage.append(hl);
 /* bob: may watch in full until 17:00; in it since 13:44; drives 14:05 to 15:05 */
 ink.append(line(X(T(11,0)),220,X(T(17,0)),220,'fo-hair'));ink.append(line(X(T(13,44)),220,nowX,220,'',`stroke:${col('bob')};stroke-width:3`));
 const pts=[];for(let x=X(T(14,5));x<=X(T(15,5));x+=3)pts.push({x,y:220,w:12});ink.append(P(K.ribbon(pts,{}),'tm-s',`fill:${tint('bob')}`));
 const pts2=[];for(let x=X(T(14,5));x<=nowX;x+=3)pts2.push({x,y:220,w:12});ink.append(P(K.ribbon(pts2,{flatStart:false}),'tm-s',`fill:${col('bob')}`));
 const b1=h('span',{cls:'fo-hl'},'may watch in full until 17:00');at(b1,X(T(15,15)),206);stage.append(b1);
 /* carol */
 ink.append(line(X(T(11,0)),300,X(T(16,0)),300,'fo-hair'));ink.append(line(X(T(13,52)),300,nowX,300,'',`stroke:${col('carol')};stroke-width:3`));
 const c1=h('span',{cls:'fo-hl'},'may watch in full until 16:00');at(c1,X(T(14,40)),286);stage.append(c1);
 ink.append(dot(X(T(14,16)),300,'var(--ink)',5));ink.append(line(X(T(14,16)),300,nowX,300,'fo-blk'));
 ink.append(line(nowX,24,nowX,340,'fo-now'));
 const e=h('div',{cls:'fo-endl blk',css:`--ew:${EW-20}px`},h('b',{},'carol suggests, 14:16'),h('q',{},'Back off before trying again: 2 seconds, then 4, then give up and log it.'),D.row(D.btn('Copy for Codex',()=>0,'k'),D.btn('Drop',()=>0,'k o')));at(e,W-EW+10,300);stage.append(e);
 stage.style.height='420px';ink.setAttribute('width',W);ink.setAttribute('height',420)}
I.render=n=>[one,two,three][n-1]();
}
