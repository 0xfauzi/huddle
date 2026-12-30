'use strict';
/* The states the prototypes never showed, each drawn only with draw.js's marks, in the team's measures (and, last, the
   project day's row): a session of one minute, forty turns, five handovers in ten minutes, eight people, a session that
   runs over midnight. marks.html?view=more draws them; at 400 px and in dark they are the same calls. */
{
const C=HUD.core,D=HUD.draw,{h,sv}=C;
const NAMES=['alice','bob','carol','dana','eli','fay','gus','hana'];
const hm=m=>{m=((m%1440)+1440)%1440;return C.two(Math.floor(m/60))+':'+C.two(m%60)};
/* one panel: its caption, an axis from t0 to t1 (minutes, may pass 24:00), rows of names at the right */
function panel(root,W,cap,t0,t1,rows,draw){
 const narrow=innerWidth<900,tiny=innerWidth<560,size=tiny?'tiny':narrow?'narrow':'wide',M=D.M(size);
 const P=tiny?44:narrow?52:80,nameW=tiny?78:narrow?Math.min(170,W*.26):Math.min(300,W*.28),nowX=W-nameW-(tiny?14:narrow?22:34),x0=tiny?6:12;
 const X=m=>x0+(m-t0)/(t1-t0)*(nowX-x0),axisH=tiny?40:46,y0=axisH+(tiny?26:40),Y=i=>y0+i*P,Hgt=y0+(rows.length-1)*P+(tiny?24:36);
 root.append(h('p',{cls:'say'},cap));
 const stage=h('div',{cls:'tm-stage',css:`width:${W}px;height:${Hgt}px;margin-bottom:${tiny?28:44}px`});root.append(stage);
 const svg=sv('svg',{width:W,height:Hgt,'aria-hidden':'true',class:'tm-ink'});stage.append(svg);
 const ax=h('div',{cls:'tm-axis'});stage.append(ax);
 /* the hours, and the date where a day turns: a day does not end at midnight */
 const L=[[nowX,hm(t1),'now']],step=(nowX-x0)/((t1-t0)/60)<(tiny?44:64)?2:1;
 for(let m=Math.ceil(t0/60)*60;m<t1;m+=60*step){const x=X(m);if(nowX-x>(tiny?34:52)&&x-x0>(tiny?14:24))L.push([x,m%1440===0?'24 Dec':hm(m)])}
 D.axis(ax,L);svg.append(D.now(nowX,axisH-6,Hgt-6));
 rows.forEach(([n,phrase],i)=>{const r=D.who(n,tiny?null:phrase,{you:n==='alice'});r.style.position='absolute';r.style.left=(W-nameW)+'px';r.style.top=Y(i)+'px';r.style.width=nameW+'px';stage.append(r)});
 const g=sv('g',{});svg.append(g);draw({g,X,Y,M,P,nowX,size,tiny,narrow});}

function more(root,W){
 /* 1. a session of one minute, beside a past day of one minute and a live band of one minute */
 panel(root,W,'A session of one minute: a strand, a past day and a live band, each one minute long.',600,720,[['alice','one minute at 11:58'],['bob','one minute at 10:30'],['carol','live since 11:59']],({g,X,Y,M})=>{
  const S=D.strand(X(600),X(720),Y(0),'alice',{M,work:[{a:X(718),b:X(719),xs:[X(718.5)]}]});g.append(...S.els);
  g.append(D.strand(X(600),X(720),Y(1),'bob',{M}).els[0],...[D.pill(X(630),X(631),Y(1),'bob',{M})].flat());
  g.append(D.strand(X(600),X(719),Y(2),'carol',{M}).els[0],D.band(X(719),X(720),Y(2),'carol',{M}))});
 /* 2. forty turns in one driving run */
 panel(root,W,'Forty turns in two hours: a seam for each, none closer than the eye can part.',540,700,[['alice','drives since 09:20']],({g,X,Y,M})=>{
  const turns=Array.from({length:40},(_,i)=>X(570+i*3.1));
  const B=D.braid({start:X(560),end:X(700),members:[{name:'alice',from:X(560)}],drive:[[X(560),'alice']],turns},{M,lane:()=>Y(0)});g.append(...B.els)});
 /* 3. five handovers in ten minutes */
 panel(root,W,'Five handovers in ten minutes: the strands still cross whole, each with its clean gap.',600,720,[['alice','host'],['bob','drives since 11:50']],({g,X,Y,M})=>{
  const drive=[[X(605),'alice'],[X(700),'bob'],[X(702),'alice'],[X(704),'bob'],[X(706),'alice'],[X(708),'bob'],[X(710),'alice'],[X(712),'bob']];
  const B=D.braid({start:X(605),end:X(720),members:[{name:'alice',from:X(605)},{name:'bob',from:X(640),row:Y(1)}],drive,turns:[X(620),X(650),X(690)]},{M,lane:i=>i===0?Y(1):Y(0)});g.append(...B.els)});
 /* 4. eight people in one session */
 panel(root,W,'Eight people in one session: eight lanes, the driver on top, each joining with its ring.',540,720,NAMES.map((n,i)=>[n,i?'watches':'drives']),({g,X,Y,M})=>{
  const B=D.braid({start:X(545),end:X(720),members:NAMES.map((n,i)=>({name:n,from:X(545+i*12),row:i?Y(i):null})),drive:[[X(545),'alice'],[X(640),'dana'],[X(690),'alice']]},{M,lane:i=>Y(i)});g.append(...B.els)});
 /* 5. over midnight: 21:40 to 00:25, seen whole */
 panel(root,W,'A session that began at 21:40, seen at 00:25: the day goes on past midnight.',1290,1465,[['alice','drives since 23:10'],['bob','with you since 21:40']],({g,X,Y,M})=>{
  const B=D.braid({start:X(1300),end:X(1465),members:[{name:'alice',from:X(1300)},{name:'bob',from:X(1300)}],drive:[[X(1300),'bob'],[X(1390),'alice']],turns:[X(1320),X(1350),X(1410),X(1440)]},{M,lane:i=>Y(i)});g.append(...B.els)});
 /* 6. the project day's row, five handovers in ten minutes */
 root.append(h('p',{cls:'say'},'The same five handovers in a project day row, and a past session of one minute.'));
 {const k=1,box=h('div',{css:'position:relative;height:110px'}),s=sv('svg',{width:W,height:60*k+44,'aria-hidden':'true',class:'tm-ink'}),M=D.M('wide'),X=m=>20+(m-600)/120*(W-60),mid=30;
  const drive=[[X(600),'alice'],[X(700),'bob'],[X(702),'alice'],[X(704),'bob'],[X(706),'alice'],[X(708),'bob'],[X(710),'alice'],[X(712),'bob']];
  const B=D.braid({start:X(600),end:X(718),members:[{name:'alice',from:X(600)},{name:'bob',from:X(650)}],drive},{M,lane:i=>i===0?mid:mid-18,in:3.4,drive:16.6,cross:19,crowd:.4,minRun:9,upright:true});
  s.append(...B.els,D.band(X(640),X(641),mid+40,'carol',{M,w:16.6}));box.append(s);root.append(box)}}
window.MARKS.more=more;
}
