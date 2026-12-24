'use strict';
/* The places the message screens live, drawn plainly so the screens can be seen where they will be: the project day
   (payments-api, as final/11-project-people) and Team (as final/07-team). These are stand-ins for page.js's day and
   team.js's rows, not designs: the builder puts the message screens into the real ones. */
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,{h,sv}=C,S=HUD.sample;
const B={};HUD.back=B;
const MIN=60000,HOUR=3600000;
const narrow=()=>document.documentElement.clientWidth<900;

/* ---------- the project day ---------- */
/* o.right: width kept free at the right (the panel); o.dim: set of session ids drawn at full ink, the rest faded;
   o.arrive: id -> mark ('dot','ring','bar','cut','held-you') where a message from you reaches that session now */
B.day=(root,o={})=>{
 const nar=narrow(),pad=nar?16:28,right=o.right||0,W=root.clientWidth-2*pad,x0=0,x1=W-right-(nar?0:(right?40:(o.en??330)));
 const t0=S.T(8),now=S.NOW,X=ms=>x0+(Math.max(t0,Math.min(now,ms))-t0)/(now-t0)*(x1-x0);
 const top=nar?56:60,pitch=nar?118:98,H=top+S.DAY.length*pitch+20;
 const box=h('div',{cls:'dy9'});box.style.height=H+'px';root.append(box);
 /* hours, and now */
 for(let t=S.T(nar?10:8);t<now-20*MIN;t+=(nar?2:1)*HOUR){const s=h('span',{cls:'hr'},C.hm(t));s.style.left=X(t)+'px';box.append(s)}
 const nw=h('i',{cls:'nw'},h('b',{},C.hm(now)));nw.style.left=X(now)+'px';if(X(now)>W-24)nw.classList.add('edge9');nw.style.top='0';nw.style.height=H+'px';box.append(nw);
 const svg=sv('svg',{width:W,height:H,class:'dy9s','aria-hidden':'true'});box.append(svg);const ys={};
 S.DAY.forEach(([id,p,name,status,line,a,b,braid,away],i)=>{
  const y=top+i*pitch+(nar?62:46);ys[id]=y;const g=sv('g',{class:'dy9g'});svg.append(g);const on=!o.dim||o.dim.has(id);if(!on)g.classList.add('off');
  const end=b??now,xa=X(a),xb=X(end),col=C.col(p);
  const pts=[];for(let x=xa;x<=xb;x+=3){const u=(x-xa)/Math.max(1,xb-xa);pts.push({x,y,w:braid?12:4+5*Math.abs(Math.sin(x*.07+i))*(.6+.4*Math.sin(x*.013))})}pts.push({x:xb,y,w:braid?12:6});
  if(braid){/* retry-timeouts: you drive, then bob from 13:25 (the driver thick, the other thin above); carol watches from 10:12 */
   const xs=X(S.T(13,25)),sw=u=>K.sst((u-xs+22)/44),bl=[],or=[];
   for(let x=xa;x<=xb;x+=2){const k=sw(x);bl.push({x,y:y-10*k,w:12-9*k});if(x>=X(S.T(9,40)))or.push({x,y:y-10*(1-k),w:3+9*k})}
   g.append(sv('path',{d:K.ribbon(or),style:`fill:${C.col('bob')}`}));g.append(sv('path',{d:K.ribbon(bl),style:`fill:${C.col('alice')}`}));
   g.append(D.fibre(`M${X(S.T(10,12))} ${y+12}H${xb}`,C.col('carol'),3));g.append(D.ring(X(S.T(10,12)),y+12,C.col('carol'),3.6))}
  else g.append(sv('path',{d:K.ribbon(pts,{round:!!b}),style:`fill:${col}`}));
  if(away)g.append(D.ring(xb+6,y,col));
  /* the session's words where its strand begins, or before it when it begins late */
  const late=xa>x0+(x1-x0)*.5&&!nar,lb=h('div',{cls:'lb'+(late?' late':''),'data-s':id},h('button',{cls:'nm9'},name),h('p',{},status),h('small',{},line));
  if(on)lb.classList.add('on');else lb.classList.add('off');
  if(late){lb.style.right=(W-xa+18)+'px';lb.style.top=y+'px'}else{lb.style.left=(nar?x0:Math.max(x0,xa-4))+'px';lb.style.top=(y-(braid?16:12))+'px'}
  box.append(lb);
  /* a message from you, as the day draws every message: a thread in your colour from a dot (where it was written,
     now) that curves down onto the session's end, and what happened there: it joins (given), an open ring (in its
     inbox), a bar in the holder's colour (held). Nothing for a computer that is away: it has not arrived. */
  const m=o.arrive?.[id];if(m&&!b){const xe=X(now)-3,xs=xe-58,ys=y-40,c=C.col('alice');
   const p=D.fibre(`M${xs} ${ys}C${xs+26} ${ys} ${xe-10} ${y-24} ${xe-10} ${y}`,c,2.4,{cls:'dy9m'});g.append(p);
   g.append(sv('circle',{cx:xs,cy:ys,r:3.4,style:`fill:${c}`}));if(o.motion)D.drawIn(p);
   const mk=sv('g',{});g.append(mk);
   if(m==='ring')mk.append(D.ring(xe-10,y,c,4.6));else if(m==='bar')mk.append(sv('rect',{x:xe-13,y:y-11,width:6,height:22,rx:3,style:`fill:${C.col(id==='fc'?'eli':'alice')}`}));else if(m==='dot')mk.append(sv('circle',{cx:xe-10,cy:y,r:4.2,style:`fill:${c};stroke:var(--bg);stroke-width:2`}));
   if(o.motion){mk.style.setProperty('--d','.6s');mk.classList.add('mr9mk','pop')}}
 });
 return{H,X,x0,x1,ys,box,svg}};

/* ---------- Team ---------- */
/* the top (one sentence, and what waits for you at its right), then a row per person on one clock */
B.team=(root,o={})=>{
 const nar=narrow(),top=h('div',{cls:'tm-top'+(o.col?' tm-col':'')});root.append(top);
 top.append(h('h1',{cls:'tm-lede'},'bob and carol are in retry-timeouts with you. ',h('span',{},'eli works in faster-ci. dana has been away since 11:40.')));
 const waits=h('div',{cls:'tm-waits'});top.append(waits);(o.waits||[]).forEach(w=>waits.append(w));
 const W=root.clientWidth-(nar?32:56),names=nar?170:(o.col?300:400),x0=0,x1=W-names-(nar?14:30),hist=nar?Math.round(x1*.3):Math.round(x1*.34);
 const c=K.make(x0,x1,{now:S.NOW,hist,t0:S.T(8)}),rows=[['alice',o.bob?'alice':'You',o.bob?'hosts retry-timeouts':'host retry-timeouts'],['bob',o.bob?'You':'bob',o.bob?'drive since 13:25':'drives since 13:25'],['carol','carol','watches since 10:12'],['dana','dana','away since 11:40'],['eli','eli','alone since 11:50']];
 const pitch=nar?62:78,H=40+rows.length*pitch;const st=h('div',{cls:'tm-stage dy9t'});st.style.height=H+'px';root.append(st);
 const ax=h('div',{cls:'tm-axis'});st.append(ax);K.axis(ax,c,{});
 const svg=sv('svg',{width:W,height:H,class:'dy9s','aria-hidden':'true'});st.append(svg);K.lines(svg,c,30,H);
 rows.forEach(([p,nm,ph],i)=>{const y=56+i*pitch,col=C.col(p),g=sv('g',{});svg.append(g);
  const start=p==='eli'?c.cell[3][0]:x0;g.append(D.fibre(`M${start} ${y}H${p==='dana'?c.X(S.T(11,40)):x1}`,col,1.6));
  c.days.forEach((d,k)=>{if(d.wk||(k+i)%3===1||k<(p==='eli'?3:0))return;const[a,b]=c.cell[k],m=(a+b)/2,w=Math.max(4,(b-a)*.42*(.5+((k*7+i*3)%5)/8));g.append(sv('rect',{x:m-w/2,y:y-4,width:w,height:8,rx:4,style:`fill:${col}`}))});
  const a0={alice:S.T(9,4),bob:S.T(9,40),carol:S.T(10,12),dana:S.T(8,40),eli:S.T(11,50)}[p],b0=p==='dana'?S.T(11,40):S.NOW;
  const pts=[];for(let x=c.X(a0);x<=c.X(b0);x+=3)pts.push({x,y,w:p==='alice'||p==='bob'?11:4+4*Math.abs(Math.sin(x*.08+i))});g.append(sv('path',{d:K.ribbon(pts,{round:p==='dana'}),style:`fill:${col}`}));
  if(p==='dana')g.append(D.ring(c.X(S.T(11,40))+7,y,col));
  (o.marks?.[p]||[]).forEach(m=>{const x=c.X(m.at);if(m.kind==='held')g.append(sv('rect',{x:x-2.75,y:y-11,width:5.5,height:22,rx:2.7,style:'fill:var(--ink)'}));else if(m.kind==='shown')g.append(sv('circle',{cx:x,cy:y,r:5.2,style:'fill:var(--ink);stroke:var(--bg);stroke-width:2'}))});
  if(o.shown&&o.shown[p]){const x=c.X(o.shown[p]),yy=56;g.append(D.fibre(`M${x-16} ${y}C${x-4} ${y} ${x} ${y-14} ${x} ${y-30}V${yy+16}C${x} ${yy+6} ${x+4} ${yy} ${x+14} ${yy}`,col,2.2));g.append(sv('circle',{cx:x+14,cy:yy,r:5.6,style:'fill:var(--ink);stroke:var(--bg);stroke-width:2.2'}))}
  if(o.answered&&p==='alice'){const x=c.X(o.answered),yb=56+pitch;g.append(D.fibre(`M${x-16} ${y}C${x-4} ${y} ${x} ${y+14} ${x} ${y+30}V${yb-16}C${x} ${yb-6} ${x+4} ${yb} ${x+14} ${yb}`,col,2.2));g.append(sv('circle',{cx:x+14,cy:yb,r:4.2,style:`fill:${col};stroke:var(--bg);stroke-width:2`}))}
  if(o.shownToBob&&p==='alice'){const x=c.X(o.shownToBob),yb=56+pitch;g.append(D.fibre(`M${x-16} ${y}C${x-4} ${y} ${x} ${y+14} ${x} ${y+30}V${yb-16}C${x} ${yb-6} ${x+4} ${yb} ${x+14} ${yb}`,col,2.2));g.append(sv('circle',{cx:x+14,cy:yb,r:5.6,style:'fill:var(--ink);stroke:var(--bg);stroke-width:2.2'}))}
  const r=h('div',{cls:'tm-r dy9r'},h('div',{cls:'l1'},h('span',{cls:'nm'},nm),h('span',{cls:'d'},ph)));r.style.left=(x1+(nar?14:30))+'px';r.style.top=(y-14)+'px';r.style.setProperty('--who',col);if(p==='dana')r.classList.add('tm-dim');st.append(r)});
 return{c,H}};
}
