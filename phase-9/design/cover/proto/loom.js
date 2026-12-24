'use strict';
/* What a day or a week came to: the loom (moves into sum.js). The pieces of work are lanes, named once at the left; each
   person is one strand that runs through the lanes in the order their work went, thick where their agents were busy, a
   hair where they were not, curving across to the next piece of work where they moved. People in one live session run
   side by side (the guest thin while watching, fuller while driving). A grey stitch joins two changes to one file; a
   line in the asker's colour goes from whoever asked to whoever was asked, and ends in how it was answered: a dot in the
   answerer's colour, a cut for a refusal, an open ring for no answer, a black bar where it waits for you. At the right
   every strand settles into its person, with their hours. Under the lanes, on the same clock, the files changed most. */
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,W=HUD.coverModel,{h,sv}=C;
const DAY=86400000,HOUR=3600000,M=t=>HUD.time.midnight(t);
const CV={};HUD.cover=CV;
/* a strand along a straight line: its width follows the work; round at both ends, flat where it meets now */
CV.ribbon=(pts,flatEnd)=>{const f=v=>v.toFixed(1),T=pts.map(p=>[p.x,p.y-p.w/2]),B=pts.map(p=>[p.x,p.y+p.w/2]).reverse(),e=pts.at(-1),s0=pts[0];
 return'M'+T.map(q=>f(q[0])+' '+f(q[1])).join('L')+(flatEnd?'L':`A${f(e.w/2)} ${f(e.w/2)} 0 0 1 `)+f(B[0][0])+' '+f(B[0][1])+'L'+B.map(q=>f(q[0])+' '+f(q[1])).join('L')+`A${f(s0.w/2)} ${f(s0.w/2)} 0 0 1 `+f(T[0][0])+' '+f(T[0][1])+'Z'};

/* ---------- measuring words before they are placed ---------- */
const cnv=document.createElement('canvas').getContext('2d');
const tw=(s,px,wt=400,fam='Host')=>{cnv.font=`${wt} ${px}px ${fam}`;return cnv.measureText(s).width};
/* lines of a text in a width, broken at spaces (and after hyphens, when a word does not fit whole) */
CV.wrap=(s,px,wd,wt=400)=>{const out=[];let cur='';for(const word of String(s).split(' ')){const tryw=cur?cur+' '+word:word;if(tw(tryw,px,wt)<=wd){cur=tryw;continue}
  if(cur)out.push(cur);cur='';let rest=word;while(tw(rest,px,wt)>wd&&rest.includes('-')){const parts=rest.split('-');let k=parts.length-1;while(k>0&&tw(parts.slice(0,k).join('-')+'-',px,wt)>wd)k--;if(k<=0)break;out.push(parts.slice(0,k).join('-')+'-');rest=parts.slice(k).join('-')}cur=rest}
 if(cur)out.push(cur);return out};

/* ---------- the clock ---------- */
/* A week: seven days side by side, each from the first to the last hour anyone worked that week (at least 08:00 to
   19:00), a gap for each night. A Saturday or Sunday nobody worked in is narrower. A day: its hours, at least six;
   today ends at now. */
CV.clock=(Md,x0,x1,o={})=>{const P=Md.P,wk=P.kind==='week',sits=Md.lanes.flatMap(t=>t.people.flatMap(p=>p.sits));
 const hr=t=>(t-M(t))/HOUR;
 if(!wk){let a=sits.length?Math.floor(Math.min(...sits.map(x=>hr(x.from)))):9,b=sits.length?Math.ceil(Math.max(...sits.map(x=>hr(x.to)))):17;
  if(P.live)b=Math.max(hr(Md.now),a+1);else{a=Math.max(0,a-.5);b=Math.min(24,b+.5)}
  if(b-a<6){if(P.live)a=Math.max(0,b-6);else{const m=(a+b)/2;a=Math.max(0,m-3);b=Math.min(24,a+6)}}
  const T0=P.from+a*HOUR,T1=P.from+b*HOUR,X=t=>x0+(Math.max(T0,Math.min(T1,t))-T0)/(T1-T0)*(x1-x0);
  return{wk:false,X,T0,T1,cells:[{day:P.from,a:x0,b:x1}],gap:0,x0,x1,pxh:(x1-x0)/(b-a),h0:a,h1:b,nowX:P.live?X(Md.now):null}}
 let a=8,b=19;for(const x of sits){a=Math.min(a,Math.floor(hr(x.from)));b=Math.max(b,M(x.to-1)===M(x.from)?Math.ceil(hr(x.to)):24)}
 const days=P.days.length?P.days:P.all,gap=o.gap??20,busy=d=>sits.some(x=>M(x.from)===d);
 const wt=days.map(d=>{const g=new Date(d).getDay();return(g===0||g===6)&&!busy(d)?.42:1});
 const tot=wt.reduce((s,x)=>s+x,0),avail=x1-x0-gap*(days.length-1);let cx=x0;
 const cells=days.map((d,i)=>{const w=avail*wt[i]/tot,c={day:d,a:cx,b:cx+w};cx+=w+gap;return c});
 const X=t=>{const d=M(t);let i=cells.findIndex(c=>c.day===d);if(i<0)return t<cells[0].day?x0:x1;const c=cells[i],u=Math.max(0,Math.min(1,(hr(t)-a)/(b-a)));return c.a+u*(c.b-c.a)};
 return{wk:true,X,cells,gap,x0,x1,h0:a,h1:b,pxh:(cells[0].b-cells[0].a)/(b-a),nowX:P.live?X(Md.now):null}};

/* ---------- the shape of the screen at a width ---------- */
CV.size=Wd=>Wd>=1100?{mode:'wide',LW:300,LG:28,SW:64,PW:196}:Wd>=560?{mode:'mid',LW:146,LG:20,SW:40,PW:112}:{mode:'tiny',LW:86,LG:12,SW:20,PW:54};
const SIZES={wide:{week:[13,19],day:[17,24],nm:18,tk:14},mid:{week:[8.5,13.5],day:[12,18],nm:16,tk:14},tiny:{week:[6.5,10.5],day:[9,14],nm:14,tk:14}};

/* ---------- the loom ---------- */
/* o: {width, focus, open, room:{key,h}, fold, onLane, onDay, onPerson, onMark} */
CV.stage=(Md,o)=>{const Wd=o.width,S=CV.size(Wd),Z=SIZES[S.mode],wk=Md.P.kind==='week',me=C.me();
 const[MAXW,PITCH]=wk?Z.week:Z.day,HAIR=1.3;
 const LX=0,DX0=S.LW+S.LG,DX1=Wd-S.PW-S.SW,PX=Wd-S.PW;
 const c=CV.clock(Md,DX0,DX1,{gap:S.mode==='tiny'?8:S.mode==='mid'?12:20});
 /* lanes, folded where there are many */
 const maxL=S.mode==='wide'?9:8;let lanes=Md.lanes,folded=null;
 if(o.fold!==false&&lanes.length>maxL){const keep=lanes.slice(0,maxL-1),rest=lanes.slice(maxL-1);
  const by=new Map();for(const t of rest)for(const p of t.people){const e=by.get(p.person)||{person:p.person,sits:[],ms:0,host:true};e.sits.push(...p.sits);e.ms+=p.ms;by.set(p.person,e)}
  const ppl=[...by.values()].sort((a,b)=>b.ms-a.ms);ppl.forEach((p,i)=>p.slot=i);
  folded={key:'__fold',fold:true,label:`${W.Count(rest.length)} smaller pieces of work`,names:rest.map(t=>t.label),people:ppl,ms:rest.reduce((n,t)=>n+t.ms,0),first:Math.min(...rest.map(t=>t.first)),last:Math.max(...rest.map(t=>t.last)),sessions:rest.flatMap(t=>t.sessions),rest};
  lanes=[...keep,folded]}
 const laneOf=t=>lanes.includes(t)?t:folded;
 /* the words at the left of each lane, measured */
 const nmPx=Z.nm,tkPx=Z.tk,LW=S.LW;
 const multi=S.mode==='wide'&&Md.scope.kind==='person'&&new Set(lanes.map(t=>t.project)).size>1;
 const L=lanes.map(t=>{const name=CV.wrap(t.label,nmPx,LW,600);const hrs=W.span(t.ms,true)+(multi&&t.project?`, ${t.project}`:'');
  const hrsInline=S.mode==='wide'&&name.length===1&&tw(name[0]+'  '+hrs,nmPx,600)<=LW;
  const task=S.mode==='wide'&&t.text?CV.wrap(t.text,tkPx,LW-10).slice(0,3):[];
  const nameH=name.length*(nmPx+6),hrsH=hrsInline?0:20,taskH=task.length*20+(task.length?3:0);
  const slots=t.people.length,inner=11+(slots-1)*PITCH+MAXW/2+6;
  return{t,name,hrs,hrsInline,task,labelH:nameH+hrsH+taskH,h:Math.max(nameH+hrsH+taskH+10,inner)}});
 /* vertical places: the axis, then the lanes, with room made under an opened lane */
 const AX=S.mode==='tiny'?38:34,GAPL=S.mode==='wide'?26:20;let y=AX+14;
 const roomHere=o.room&&S.mode==='wide';
 for(const l of L){l.y0=y;l.sy=k=>l.y0+11+k*PITCH;y+=l.h;if(roomHere&&o.room.key===l.t.key){l.roomY=Math.min(y+6,l.y0+l.labelH+16);y=Math.max(y,l.roomY+o.room.h)+12}y+=GAPL}
 let lanesEnd=y-GAPL,endRoomY=null;
 if(o.room&&!roomHere){endRoomY=lanesEnd+30;lanesEnd=endRoomY+o.room.h}
 const slotY=(t,person)=>{const l=L.find(q=>q.t===laneOf(t)),p=l.t.people.find(q=>q.person===person);return l.sy(p?p.slot:0)};
 /* each person's stations, in time order */
 const paths=Md.people.map(p=>{const st=p.sits.map(x=>({...x,lane:laneOf(x.lane),y:slotY(x.lane,p.person),xa:c.X(x.from),xb:c.X(x.to)})).sort((a,b)=>a.from-b.from);return{person:p.person,p,st}});
 /* the busiest five minutes anywhere: the widest strand */
 const SIG=wk?50*60000:14*60000;
 const val=(beats,t)=>{let v=0;for(const[b,n]of beats){const d=(t-b-150000)/SIG;if(d>-3&&d<3)v+=n*Math.exp(-d*d)}return v};
 let busiest=1;for(const pp of paths)for(const x of pp.st)if(!x.guest)for(const[b]of x.beats)busiest=Math.max(busiest,val(x.beats,b+150000));
 const widthAt=(x,t)=>x.guest?(x.drove?MAXW*.62:Math.max(2.6,MAXW*.26)):(wk?MAXW*(.6+.4*Math.sqrt(Math.min(1,val(x.beats,t)/busiest))):HAIR*1.6+(MAXW-HAIR*1.6)*Math.sqrt(Math.min(1,val(x.beats,t)/busiest)));
 /* where a person's strand is at a time: on a sitting, on the hair after it, or on the curve to the next */
 const DXC=wk?(S.mode==='tiny'?16:S.mode==='mid'?26:40):(S.mode==='tiny'?24:56);
 for(const pp of paths){const st=pp.st;pp.segs=[];
  for(let i=0;i<st.length;i++){const A=st[i],B=st[i+1];if(!B)break;
   const xe=B.xa,ya=A.y,yb=B.y;
   if(Math.abs(ya-yb)<.5){if(xe>A.xb+.5)pp.segs.push({k:'hair',x1:A.xb,x2:xe,y:ya});continue}
   let xs=Math.max(A.xb,xe-DXC);if(xs>xe-10)xs=xe-Math.min(DXC,Math.max(10,(xe-A.xa)*.8));
   if(xs>A.xb+.5)pp.segs.push({k:'hair',x1:A.xb,x2:xs,y:ya});
   pp.segs.push({k:'curve',x1:xs,y1:ya,x2:xe,y2:yb})}
  const last=st.at(-1);pp.endX=last.xb;pp.endY=last.y;
  pp.yAt=t=>{const x=c.X(t);for(const s of pp.segs)if(s.k==='curve'&&x>=s.x1&&x<=s.x2){const u=K.sst((x-s.x1)/(s.x2-s.x1));return s.y1+(s.y2-s.y1)*u}
   let y=st[0].y;for(const q of st){if(q.from<=t)y=q.y}return y}}
 const pathOf=p=>paths.find(x=>x.person===p);
 /* the people at the right: each row as near its strand's end as the rows above allow */
 const rowPitch=Md.people.length>9||S.mode!=='wide'?(S.mode==='tiny'?22:26):34;
 const rows=[...paths].sort((a,b)=>a.endY-b.endY||b.p.ms-a.p.ms);let ry=AX+14;
 for(const r of rows){r.ry=Math.max(ry,r.endY);ry=r.ry+rowPitch}
 const rowsEnd=ry;
 /* the files changed most, on the same clock */
 const nF=S.mode==='tiny'?3:S.mode==='mid'?4:5,files=Md.files.slice(0,nF),FP=S.mode==='tiny'?40:44;
 const FY=Math.max(lanesEnd,S.mode==='wide'?rowsEnd-10:lanesEnd)+(files.length?52:0),fileY=i=>FY+(S.mode==='tiny'?42:50)+i*FP;
 const H=files.length?fileY(files.length-1)+30:Math.max(lanesEnd,rowsEnd)+18;
 /* ---------- ink ---------- */
 const box=h('div',{cls:'cv-stage'+(o.focus?' cv-focus':'')});box.style.height=H+'px';
 const s=D.svg(Wd,H);s.classList.add('cv-ink');box.append(s);
 const g=(cls)=>{const e=sv('g',{class:cls||''});s.append(e);return e};
 const gGrid=g('cv-grid'),gHair=g(),gStrand=g(),gMark=g(),gFile=g();
 const hstep=[1,2,3,4,6].find(k=>c.pxh*k>=(S.mode==='tiny'?50:46))||6;
 /* the days: a fine line for each night, and the period's edges */
 if(c.wk)c.cells.slice(1).forEach(cl=>gGrid.append(sv('line',{x1:cl.a-c.gap/2,x2:cl.a-c.gap/2,y1:AX,y2:H-6,class:'tm-gap'})));
 else{for(let t=Math.ceil(c.T0/HOUR)*HOUR;t<=c.T1;t+=HOUR*hstep){const x=c.X(t);if(x>DX0+2&&x<DX1-2)gGrid.append(sv('line',{x1:x,x2:x,y1:AX,y2:H-6,class:'tm-gap'}))}}
 if(c.nowX!=null)gGrid.append(sv('line',{x1:c.nowX,x2:c.nowX,y1:AX-4,y2:H-6,class:'tm-now'}));
 const keptX=Md.unknown&&!Md.unknown.all?c.X(Md.kept_from):null;if(keptX!=null)gGrid.append(sv('line',{x1:keptX,x2:keptX,y1:AX-4,y2:H-6,class:'cv-kept'}));
 const cutX=Md.cut?c.X(Md.cut):null;if(cutX!=null)gGrid.append(sv('line',{x1:cutX,x2:cutX,y1:AX-4,y2:H-6,class:'cv-kept'}));
 /* the strands */
 const occ=[];/* what labels must not touch */
 const ribbon=(x,col,who)=>{const xa=x.xa,xb=Math.max(x.xa+.1,x.xb),n=Math.max(2,Math.ceil((xb-xa)/1.6)),pts=[];
  for(let i=0;i<=n;i++){const u=i/n,t=x.from+(x.to-x.from)*u;pts.push({x:xa+(xb-xa)*u,y:x.y,w:widthAt(x,t)})}
  const wmax=Math.max(...pts.map(p=>p.w));occ.push([xa-2,x.y-wmax/2-2,xb+2,x.y+wmax/2+2]);
  if(xb-xa<wmax){const r=sv('circle',{cx:(xa+xb)/2,cy:x.y,r:Math.max(wmax/2,1.8),style:`fill:${col}`});r.dataset.who=who;return r}
  const live=c.nowX!=null&&Math.abs(xb-c.nowX)<2;const p=sv('path',{d:CV.ribbon(pts,live),style:`fill:${col}`});p.dataset.who=who;return p};
 for(const pp of paths){const col=D.col(pp.person),who=pp.person;
  for(const sg of pp.segs){const d=sg.k==='hair'?`M${sg.x1} ${sg.y}H${sg.x2}`:D.curve(sg.x1,sg.y1,sg.x2,sg.y2,.5);
   gHair.append(D.fibre(d,col,HAIR,{who}));
   if(sg.k==='hair')occ.push([sg.x1,sg.y-3,sg.x2,sg.y+3]);else for(let u=0;u<=1;u+=.05){const x=sg.x1+(sg.x2-sg.x1)*u,yy=sg.y1+(sg.y2-sg.y1)*K.sst(u);occ.push([x-3,yy-3,x+3,yy+3])}}
  /* before the period: a grey hair from the edge, cut where what is known begins */
  const f=pp.st[0];if(f&&f.lane.began&&f.from-Md.P.from<DAY*1.2&&!f.guest){const x0=keptX??DX0;if(f.xa-x0>4){gHair.append(sv('path',{d:`M${x0} ${f.y}H${f.xa}`,class:'cv-quiet'}));gHair.append(sv('path',{d:`M${x0} ${f.y-6}V${f.y+6}`,class:'cv-cut'}))}}
  /* after its last sitting, a hair to the end of the period, then into the person's row */
  const endX=c.nowX??DX1;if(endX>pp.endX+.5){const cx=cutX!=null&&cutX>pp.endX&&cutX<endX?cutX:endX;gHair.append(D.fibre(`M${pp.endX} ${pp.endY}H${cx}`,col,HAIR,{who}));if(cx<endX)gHair.append(sv('path',{d:`M${cx} ${pp.endY}H${endX}`,class:'cv-quiet','data-who':who}))}
  occ.push([pp.endX,pp.endY-3,endX,pp.endY+3]);const d2=D.curve(endX,pp.endY,PX-10,pp.ry,.55);gHair.append(D.fibre(d2,col,HAIR,{who,cls:'cv-settle'}));
  for(const x of pp.st)gStrand.append(ribbon(x,col,who))}
 /* when the period was cut at the event limit: each strand that went on ends in a cut there */
 if(cutX!=null)for(const t of L)for(const p of t.t.people)if(p.sits.some(x=>x.to>=Md.cut-6e5)){const yy=t.sy(p.slot);gMark.append(sv('path',{d:`M${cutX+5} ${yy-6}V${yy+6}`,class:'cv-cut'}))}
 /* stitches: two changes to one file, a grey line between the two strands where they were made */
 const marks=[];
 Md.stitches.forEach((st,i)=>{const pa=pathOf(st.a.person),pb=pathOf(st.b.person);if(!pa||!pb)return;
  const xa=c.X(st.a.at),xb=c.X(st.b.at),ya=slotY(st.A,st.a.person),yb=slotY(st.B,st.b.person);
  const d=`M${xa} ${ya}C${xa} ${(ya+yb)/2} ${xb} ${(ya+yb)/2} ${xb} ${yb}`;
  const on=o.open&&o.open.kind==='stitch'&&o.open.i===i;
  const gm=sv('g',{'data-who':`${st.a.person} ${st.b.person}`,'data-mk':'stitch'+i});gMark.append(gm);
  gm.append(D.halo(d,5.5));gm.append(sv('path',{d,class:'cv-stitch'+(on?' on':'')}));
  for(const[x,yy]of[[xa,ya],[xb,yb]])gm.append(sv('circle',{cx:x,cy:yy,r:3.1,class:'tm-knot'}));
  for(let u=0;u<=1;u+=.05){const yy=ya+(yb-ya)*u,x=xa+(xb-xa)*K.sst(u);occ.push([x-3,yy-3,x+3,yy+3])}
  marks.push({kind:'stitch',i,x:(xa+xb)/2,y:(ya+yb)/2,y1:Math.min(ya,yb),y2:Math.max(ya,yb),it:st})});
 /* asks: a line in the asker's colour from where they asked to whoever was asked, and how it ended */
 const gMarks=gMark;Md.asks.forEach((a,i)=>{const pa=pathOf(a.from);if(!pa)return;const x=c.X(a.at),y0=pa.yAt(a.at),col=D.col(a.from),on=o.open&&o.open.kind==='ask'&&o.open.i===i;
  const gMark=sv('g',{'data-who':`${a.from} ${a.to||a.by||''}`.trim(),'data-mk':'ask'+i});gMarks.append(gMark);
  const target=a.kind==='approval'?null:pathOf(a.to);
  let xe,ye,yT=null;if(target&&target!==pa){xe=x+(wk?9:14);yT=target.yAt(a.at);ye=yT+(yT<y0?-(MAXW/2+9):MAXW/2+9)}else{xe=x+(wk?5:8);ye=y0-(MAXW/2+13)}
  const d=Math.abs(xe-x)<1?`M${x} ${y0}V${ye}`:`M${x} ${y0}C${x} ${(y0+ye)/2} ${xe} ${(y0+ye)/2} ${xe} ${ye}`;
  gMark.append(D.halo(d,6));gMark.append(D.fibre(d,col,on?2.6:1.8,{who:a.from,cls:'cv-ask'}));
  gMark.append(sv('circle',{cx:x,cy:y0,r:2.6,style:`fill:${col};stroke:var(--bg);stroke-width:1.2`}));
  const up=ye<y0;if(yT!=null)gMark.append(sv('circle',{cx:xe,cy:yT,r:2.4,style:`fill:${col};stroke:var(--bg);stroke-width:1.2`}));
  if(a.end==='dot')gMark.append(sv('circle',{cx:xe,cy:ye,r:5,style:`fill:${D.col(a.kind==='question'?a.answer.person:a.by)};stroke:var(--bg);stroke-width:2`}));
  else if(a.end==='wait')gMark.append(sv('rect',{x:xe-3,y:ye-9,width:6,height:18,rx:1.5,class:'cv-wait'}));
  else if(a.end==='cut')gMark.append(sv('path',{d:`M${xe-6} ${ye+(up?-1:1)}H${xe+6}`,class:'cv-no'}));
  else gMark.append(D.ring(xe,ye+(target?0:-1),target?D.col(a.to):'var(--mid)',4.6));
  if(a.kind==='approval'&&a.end==='cut')gMark.lastChild.setAttribute('class','cv-no');
  for(let u=0;u<=1;u+=.05){const yy=y0+(ye-y0)*u,xx=x+(xe-x)*K.sst(u);occ.push([xx-4,yy-4,xx+4,yy+4])}
  marks.push({kind:'ask',i,x:xe,y:ye,y1:Math.min(y0,ye),y2:Math.max(y0,ye),it:a})});
 /* ---------- words ---------- */
 /* the axis: the days (each opens its day) or the hours */
 const ax=h('div',{cls:'cv-axis'});box.append(ax);
 if(c.wk)c.cells.forEach((cl,i)=>{const d=cl.day,wdth=cl.b-cl.a+c.gap,g=new Date(d).getDay(),we=g===0||g===6;
  const full=W.dayShort(d),t=c.cells.every(q=>tw(W.dayShort(q.day),14)+6<=q.b-q.a+c.gap)?full:c.cells.every(q=>tw(W.dw(q.day),14)+6<=q.b-q.a+c.gap)?W.dw(d):W.dw(d).charAt(0);
  const nk=Md.unknown&&d+DAY<=Md.kept_from;
  const b=h('button',{cls:'cv-day'+(nk?' nk':''),'aria-label':nk?`${W.dayFull(d)}: not kept on this computer`:`Open ${W.dayFull(d)}`,on:nk?null:()=>o.onDay&&o.onDay(d),disabled:nk?'':null},t,nk&&S.mode==='wide'?h('small',{},'Not kept'):null);
  D.at(b,cl.a,0,{w:Math.max(24,wdth-4)});ax.append(b)});
 else{const step=hstep;let pe=-1e9;for(let t=Math.ceil(c.T0/HOUR)*HOUR;t<=c.T1+1;t+=HOUR*step){const x=c.X(t);if(c.nowX!=null&&Math.abs(x-c.nowX)<50)continue;if(x<DX0-1)continue;const a0=x<DX0+20?x:x-21;if(a0<pe+10)continue;pe=a0+42;const e=h('span',{cls:'tm-t'+(x<DX0+20?' st':'')},C.hm(t));D.at(e,x,8);ax.append(e)}
  if(c.nowX!=null){const e=h('span',{cls:'tm-t now'},C.hm(Md.now));D.at(e,c.nowX,8);ax.append(e)}}
 const side=(x,txt)=>{const w=tw(txt,14,500)+4,e=h('span',{cls:'cv-kl'},txt);D.at(e,x+8+w>PX-6?x-8-w:x+8,AX-2);box.append(e)};
 if(keptX!=null)side(keptX,S.mode==='tiny'?'Kept from here':`Kept from ${W.dw(Md.kept_from)} ${C.hm(Md.kept_from)}`);
 if(cutX!=null)side(cutX,S.mode==='tiny'?`Not read after ${C.hm(Md.cut)}`.replace('Not read after','Cut at'):`Not read after ${C.hm(Md.cut)}`);
 /* the lanes' names: each opens what the lane holds */
 for(const l of L){const t=l.t,ex=o.room&&o.room.key===t.key&&o.room.lane;
  const say=t.fold?`${t.label}: ${C.list(t.names.slice(0,3))}${t.names.length>3?` and ${t.names.length-3} more`:''}, ${W.span(t.ms)}. Show them`:`${t.label}${t.text?', '+t.text:''}. ${W.span(t.ms)}, by ${C.list(t.people.map(p=>W.who(p.person)))}. ${wk?'Show its sessions':'Open the session'}`;
  const b=h('button',{cls:'cv-ln'+(t.fold?' fold':'')+(S.mode!=='wide'?' sm':''),'aria-label':say,'aria-expanded':wk||t.fold?String(!!ex):null,on:()=>t.fold?o.onFold&&o.onFold():o.onLane&&o.onLane(t)},
   h('span',{cls:'l1'+(l.hrsInline?'':' bl')},h('b',{},l.name.map((n,i)=>[i?h('br'):null,n])),h('span',{cls:'lh'},l.hrs)),l.task.length?h('span',{cls:'tk'},t.text):null);
  D.at(b,LX,l.y0-2,{w:S.LW});box.append(b)}
 /* the people: each strand ends in its person */
 for(const r of rows){const p=r.p,sole=Md.people.length===1;
  const b=h('button',{cls:'cv-pp'+(S.mode!=='wide'?' sm':'')+(o.focus===p.person?' on':''),'aria-pressed':String(o.focus===p.person),'aria-label':`${W.Who(p.person)}: ${W.span(p.ms)}, in ${C.list(p.lanes.map(x=>x.t.label))}. ${o.focus===p.person?'Show everyone':'Follow '+W.who(p.person)}`,on:()=>o.onPerson&&o.onPerson(p.person)},
   h('b',{},W.Who(p.person)),S.mode==='tiny'?null:h('span',{},W.span(p.ms,true)));
  b.dataset.who=p.person;D.at(b,PX,r.ry-(S.mode==='wide'&&Md.people.length<=9?14:12),{w:S.PW});box.append(b)}
 /* stitch names: the file, once, beside its line where nothing is */
 const T=S.mode==='tiny'?44:24;for(const m of marks)occ.push([m.x-T/2,m.y-T/2,m.x+T/2,m.y+T/2]);
 const named=new Set(),labs=[];
 const free=(r)=>!occ.some(q=>r[0]<q[2]&&r[2]>q[0]&&r[1]<q[3]&&r[3]>q[1])&&!labs.some(q=>r[0]<q[2]+6&&r[2]+6>q[0]&&r[1]<q[3]&&r[3]>q[1])&&r[2]<DX1+S.SW-4&&r[0]>DX0-4;
 for(const m of marks.filter(m=>m.kind==='stitch')){const st=m.it,f=W.base(st.file);if(named.has(st.file)||S.mode==='tiny')continue;
  const w1=tw(f,13.5,400,'Spline')+2,w2=tw(`${st.mins} minutes apart`,14),wd=Math.max(w1,w2),hh=38;
  const tries=[];for(let yy=m.y-hh/2;yy>m.y1-hh;yy-=10)tries.push([m.x+9,yy],[m.x-9-wd,yy]);for(let yy=m.y-hh/2;yy<m.y2;yy+=10)tries.push([m.x+9,yy],[m.x-9-wd,yy]);
  const at=tries.find(([x,yy])=>free([x,yy,x+wd,yy+hh]));if(!at)continue;named.add(st.file);labs.push([at[0],at[1],at[0]+wd,at[1]+hh]);
  const e=h('span',{cls:'cv-sn'+(at[0]<m.x?' l':''),'data-who':`${st.a.person} ${st.b.person}`,'data-mk':'stitch'+m.i},h('code',{cls:'mono'},f),h('span',{},`${st.mins} minutes apart`));D.at(e,at[0],at[1],{w:wd+4});box.append(e)}
 /* every mark can be pressed: a target on its end */
 for(const m of marks){const it=m.it;let say;
  if(m.kind==='stitch')say=`${it.file}: changed by ${W.who(it.a.person)} in ${it.a.label} ${W.dw(it.a.at)} ${C.hm(it.a.at)}, and by ${W.who(it.b.person)} in ${it.b.label} at ${C.hm(it.b.at)}, ${it.mins} minutes later. Show both`;
  else if(it.kind==='question')say=`${W.cap(W.whose(it.from))} ${it.A.label} asked ${it.to===me?'your':W.whose(it.to)} ${it.label}, ${W.dw(it.at)} ${C.hm(it.at)}: ${it.answer?'answered':it.end==='wait'?'it waits for you':'no answer'}. Show it`;
  else say=`${W.cap(W.whose(it.from))} agent in ${it.A.label} asked to run ${it.summary}, ${W.dw(it.at)} ${C.hm(it.at)}: ${it.end==='dot'?'yes, from '+W.who(it.by):it.end==='cut'?'refused by '+W.who(it.by):'nobody answered'}. Show it`;
  const on=o.open&&o.open.kind===m.kind&&o.open.i===m.i;
  const b=h('button',{cls:'cv-hit','aria-label':say,'aria-expanded':String(!!on),'data-mk':m.kind+m.i,on:()=>o.onMark&&o.onMark(m.kind,m.i)});
  D.at(b,m.x-T/2,m.y-T/2,{w:T});b.style.height=T+'px';box.append(b)}
 /* the files changed most */
 if(files.length){const hd=h('h3',{cls:'cv-fh'},'What changed most',h('span',{},S.mode==='tiny'?'':`, of ${Md.files.length} files`));D.at(hd,0,FY,{w:S.LW+S.LG+200});box.append(hd);
  const stAt=new Set(Md.stitches.flatMap(st=>[st.a.at,st.b.at]));
  files.forEach((f,i)=>{const yy=fileY(i);gFile.append(sv('line',{x1:DX0,x2:DX1,y1:yy,y2:yy,class:'cv-frow'}));
   const ticks=[...f.at].sort((a,b)=>a[0]-b[0]);for(const[t,p]of ticks){const x=c.X(t);gFile.append(sv('line',{x1:x,x2:x,y1:yy-7,y2:yy+7,style:`stroke:${D.col(p)};stroke-width:2.2`,'data-who':p}))}
   for(const st of Md.stitches)if(st.file===f.file){const xa=c.X(st.a.at),xb=c.X(st.b.at);gFile.append(sv('path',{d:`M${xa} ${yy-10}V${yy-14}H${xb}V${yy-10}`,class:'cv-brk'}))}
   const lab=h('p',{cls:'cv-fn'+(S.mode==='tiny'?' sm':'')},S.mode==='tiny'?null:h('span',{},W.dir(f.file)),h('b',{},W.base(f.file)));D.at(lab,0,yy-(S.mode==='tiny'?10:20),{w:S.LW});box.append(lab);
   const by=[...f.by].sort((a,b)=>b[1]-a[1]).map(x=>W.who(x[0]));
   const cnt=h('p',{cls:'cv-fc'},`${f.n}`,S.mode==='tiny'?null:h('span',{},' changes'));D.at(cnt,S.mode==='wide'?PX:DX1+8,yy-10,{w:S.mode==='wide'?S.PW:S.PW+S.SW-8});box.append(cnt)})}
 /* where an opened mark's words go */
 const roomL=L.find(l=>l.roomY!=null);
 return{node:box,svg:s,c,X:c.X,H,DX0,DX1,PX,S,roomY:roomL?.roomY??endRoomY,roomW:roomHere?S.LW+S.LG-8:Math.min(DX1-8,600),lanes:L,rows,marks,paths}};

/* the small loom for the project day: lanes squeezed to a few pixels, no words */
CV.mini=(Md,wd,hh)=>{const s=D.svg(wd,hh),c=CV.clock(Md,0,wd,{gap:6}),n=Md.lanes.length,pitch=Math.min(6,(hh-8)/Math.max(1,n));
 const sl=t=>4+Md.lanes.indexOf(t)*pitch;
 if(c.wk)c.cells.slice(1).forEach(cl=>s.append(sv('line',{x1:cl.a-3,x2:cl.a-3,y1:0,y2:hh,class:'tm-gap'})));
 for(const p of Md.people){const st=p.sits.map(x=>({...x,y:sl(x.lane)+0,xa:c.X(x.from),xb:c.X(x.to)})).sort((a,b)=>a.from-b.from),col=D.col(p.person);
  for(let i=0;i+1<st.length;i++){const A=st[i],B=st[i+1];s.append(D.fibre(A.y===B.y?`M${A.xb} ${A.y}H${B.xa}`:D.curve(Math.max(A.xb,B.xa-10),A.y,B.xa,B.y,.5),col,.9,{op:.6}))}
  for(const x of st)s.append(D.fibre(`M${x.xa} ${x.y}H${Math.max(x.xa+.5,x.xb)}`,col,x.guest?1.4:3))}
 return s};
}
