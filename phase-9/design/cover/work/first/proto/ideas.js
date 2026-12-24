'use strict';
/* PROTOTYPE ONLY: the two ideas not chosen, drawn on the same data, so that the choice could be made by looking.
   A, "people on the clock": one row per person, as Team draws them, over the week.
   B, "where it went": people flow into the pieces of work, and the work flows into the files it changed. */
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,W=HUD.coverModel,CV=HUD.cover,SC=HUD.coverScreen,{h,sv}=C;
const STEP=300000,M=t=>HUD.time.midnight(t);
const top=(Md)=>{const L=SC.lede(Md);return h('div',{cls:'tm-top cv-top'},h('h1',{cls:'tm-lede cv-lede'},L.ink,' ',h('span',{},L.grey)),h('div',{cls:'tm-waits'},SC.waits(Md)))};
HUD.ideas={
/* A: a row per person; their thread swells where they worked, whatever the work; the work's name sits where it begins */
A(Md,Wd){const RW=300,GR=56,DW=Wd-RW-GR,c=CV.clock(Md,0,DW,{}),X=c.X,P=92,ax=40;const people=Md.people;
 const Y={};people.forEach((p,i)=>Y[p.person]=ax+44+i*P);const Hh=ax+44+people.length*P;
 const st=h('div',{cls:'cv-stage'});st.style.height=Hh+'px';const s=sv('svg',{width:DW,height:Hh,class:'cv-ink'});st.append(s);const axd=h('div',{cls:'cv-axis'});st.append(axd);
 c.days.forEach((d,i)=>{const b=h('span',{cls:'cv-day'},W.dayShort(d));D.at(b,c.cell[i][0],0);axd.append(b);if(i)s.append(sv('path',{d:`M${c.cell[i][0]-c.gap/2} 26V${Hh}`,class:'tm-gap'}))});
 const maxN=CV.maxN(Md);
 for(const p of people){const y=Y[p.person],col=D.col(p.person);s.append(sv('path',{d:`M0 ${y}H${DW}`,style:`stroke:${col};stroke-width:1.2;fill:none`}));
  const seen=new Set();
  for(const x of p.sits){const pts=[];const n=Math.max(2,Math.ceil((X(x.to)-X(x.from))/1.5));for(let i=0;i<=n;i++){const t=x.from+(x.to-x.from)*i/n;let v=0;for(const[b,k]of x.beats){const u=(t-b-STEP/2)/(STEP*3.2);if(u>-3&&u<3)v+=k*Math.exp(-u*u*.9)}v/=Math.sqrt(3.2);pts.push({x:X(t),y,w:x.guest?(x.drove?5:2.4):1.3+8*Math.sqrt(Math.min(1,v/maxN))})}
   s.append(sv('path',{d:K.ribbon(pts,{round:true}),style:`fill:${col}`}));
   if(!seen.has(x.track.key)&&!x.guest){seen.add(x.track.key);const l=h('span',{cls:'cv-fl'},h('span',{},x.track.label));l.style.color='var(--ink)';l.style.fontWeight='600';D.at(l,X(x.from),y-30);st.append(l)}}}
 for(const m of Md.stitches){const x1=X(m.a.at),x2=X(m.b.at),ya=Y[m.a.person],yb=Y[m.b.person],d=`M${x1} ${ya}C${x1} ${(ya+yb)/2} ${x2} ${(ya+yb)/2} ${x2} ${yb}`;s.append(sv('path',{d,class:'tm-halo2'}),sv('path',{d,class:'cv-stitch'}),sv('circle',{cx:x1,cy:ya,r:3.3,class:'tm-knot'}),sv('circle',{cx:x2,cy:yb,r:3.3,class:'tm-knot'}));const l=h('span',{cls:'cv-fl'},h('span',{cls:'mono'},m.file));D.at(l,x2+8,(ya+yb)/2-10);st.append(l)}
 for(const m of Md.asks){const x1=X(m.at),ya=Y[m.from.person],yb=Y[m.to.person],x2=x1+14,d=`M${x1} ${ya}C${x1} ${(ya+yb)/2} ${x2} ${(ya+yb)/2} ${x2} ${yb}`;s.append(sv('path',{d,class:'tm-halo2'}),sv('path',{d,class:'tm-msg',style:`stroke:${D.col(m.from.person)}`}));s.append(m.answered?sv('circle',{cx:x2,cy:yb,r:4.4,class:'tm-dot',style:`fill:${D.col(m.answer.person)}`}):sv('rect',{x:x2-2.5,y:yb-9,width:5,height:18,rx:2,class:'tm-blk'}))}
 const pc=h('div',{cls:'cv-people'});D.at(pc,DW+GR,ax+44-14,{w:RW});pc.style.gap='0';
 for(const p of people){const b=h('div',{cls:'cv-p'},h('span',{cls:'l1'},h('b',{},W.Who(p.person)),h('span',{cls:'d'},W.span(p.ms,true))),h('span',{cls:'x'},C.list(p.tracks.slice(0,3).map(x=>x.t.label))));b.style.height=P+'px';pc.append(b)}
 st.append(pc);return[top(Md),h('div',{cls:'cv-d'},st)]},

/* B: people on the left, the work in the middle, the files on the right; each band as wide as the hours (people to
   work) or the changes (work to files), in the colour of the person */
B(Md,Wd){const DW=Wd,Hh=560,st=h('div',{cls:'cv-stage'});st.style.height=Hh+'px';const s=sv('svg',{width:DW,height:Hh,class:'cv-ink'});st.append(s);
 const x0=150,x1=Math.round(DW*.46),x2=Math.round(DW*.8),gap=14,tot=Md.total,scale=(Hh-60-gap*Md.tracks.length)/tot;
 /* nodes */
 const PY={},TY={},FY={};let y=20;for(const p of Md.people){PY[p.person]={y,h:p.ms*scale,used:0};y+=p.ms*scale+gap+8}
 y=20;const tr=[...Md.tracks].sort((a,b)=>b.ms-a.ms);for(const t of tr){TY[t.key]={y,h:t.ms*scale,used:0,out:0};y+=t.ms*scale+gap}
 const FS=Md.files.slice(0,9),ftot=FS.reduce((n,f)=>n+f.n,0),fs=(Hh-60-gap*FS.length)/ftot;y=20;for(const f of FS){FY[f.file]={y,h:f.n*fs,used:0};y+=f.n*fs+gap}
 const band=(xa,ya,ha,xb,yb,hb,col,op)=>{const m=(xa+xb)/2;s.append(sv('path',{d:`M${xa} ${ya}C${m} ${ya} ${m} ${yb} ${xb} ${yb}L${xb} ${yb+hb}C${m} ${yb+hb} ${m} ${ya+ha} ${xa} ${ya+ha}Z`,style:`fill:${col};opacity:${op}`}))};
 for(const t of tr)for(const l of t.lanes){const p=PY[l.person],q=TY[t.key],hh=l.ms*scale;band(x0,p.y+p.used,hh,x1-8,q.y+q.used,hh,D.col(l.person),.55);p.used+=hh;q.used+=hh}
 for(const t of tr){const q=TY[t.key];s.append(sv('rect',{x:x1-8,y:q.y,width:8,height:q.h,style:'fill:var(--ink)'}));const n=t.files.reduce((a,f)=>a+f.n,0)||1;
  for(const f of t.files){const F2=FY[f.file];if(!F2)continue;for(const[p,k]of Object.entries(f.by)){const hh=k*fs*.92,ha=q.h*k/n;band(x1,q.y+q.out,ha,x2,F2.y+F2.used,hh,D.col(p),.45);q.out+=ha;F2.used+=hh}}}
 for(const p of Md.people){const P=PY[p.person];s.append(sv('rect',{x:x0-6,y:P.y,width:6,height:P.h,style:`fill:${D.col(p.person)}`}));const l=h('div',{cls:'cv-p'},h('span',{cls:'l1'},h('b',{},W.Who(p.person)),h('span',{cls:'d'},W.span(p.ms,true))));D.at(l,0,P.y+P.h/2-14,{w:x0-14});st.append(l)}
 for(const t of tr){const q=TY[t.key];const l=h('div',{cls:'cv-fl'},h('span',{},t.label));l.style.color='var(--ink)';l.style.fontWeight='600';D.at(l,x1+6,q.y+q.h/2-10);st.append(l)}
 const ov=new Set(Md.stitches.map(s=>s.file));
 for(const f of FS){const F2=FY[f.file];s.append(sv('rect',{x:x2,y:F2.y,width:6,height:F2.h,style:'fill:var(--mid)'}));const l=h('div',{cls:'cv-fl'},h('span',{cls:'mono'},f.file),ov.has(f.file)?h('span',{},'changed by two people close together'):null);D.at(l,x2+14,F2.y+F2.h/2-(ov.has(f.file)?18:9));st.append(l)}
 return[top(Md),h('div',{cls:'cv-d'},st)]}};
}
