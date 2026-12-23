'use strict';
/* The proof of draw.js's "one hand": the approved prototype's own drawings, laid out by the prototype's own code on its
   own sample data (proto-team.js; design3/full/src/b-team.js team(), design10 small() and weave()), but with every mark
   drawn by src/web/draw.js. tests/e2e/marks_beside.js photographs the prototype and this page at the same width and
   sets each mark beside its original. Then the states the prototypes never showed, drawn with the same functions:
   a session of one minute, forty turns, five handovers in ten minutes, eight people, a session over midnight, 400 px. */
{
const C=HUD.core,D=HUD.draw,{h,sv}=C;
for(const[i,n]of['alice','bob','carol','dana','eli','fay','gus','hana'].entries())D.LOOK[n]={c:i,pat:0};
const nm=n=>n===ME?'You':n;
const at=(e,x,y,w)=>{e.style.position='absolute';e.style.left=x+'px';e.style.top=y+'px';if(w!=null)e.style.width=w+'px';return e};

/* ---------- the Team drawing: team() of b-team.js, line for line where it lays out, draw.js where it draws ---------- */
function team(root,W,k='team'){
 const D9=teamData(k),Wd=W,narrow=innerWidth<900,tiny=innerWidth<560,size=tiny?'tiny':narrow?'narrow':'wide',M=D.M(size);
 const P=D9.big?(narrow?34:44):narrow?(tiny?44:52):80,two=!D9.big&&!narrow;
 const stage=h('div',{cls:'tm-stage',css:`width:${Wd}px`});root.append(stage);
 const nameW=tiny?78:narrow?Math.min(170,Wd*.26):Math.max(300,Math.min(400,Wd*.28));
 const nameX=Wd-nameW,nowX=nameX-(tiny?14:narrow?22:34);
 const noHist=!!D9.first;
 const histW=noHist?0:tiny?Math.round(Wd*.27):narrow?Math.round(Wd*.24):Math.round(Math.min(380,Wd*.25));
 const gapW=noHist?0:tiny?10:narrow?16:30;
 const t0=mins(D9.t0),tn=mins(NOWT),todayX0=histW+gapW;
 const X=t=>todayX0+(mins(t)-t0)/(tn-t0)*(nowX-todayX0);
 const units=HDAYS.reduce((s,d)=>s+(WKND.has(d)?.5:1),0),cell={};let cx=0;
 for(const d of HDAYS){const w=(WKND.has(d)?.5:1)*histW/units;cell[d]=[cx,cx+w];cx+=w}
 const XD=(d,t)=>{const[a,b]=cell[d],pad=tiny?1.2:1.5;const u=tiny?(mins(t)<13*60?0:1):Math.max(0,Math.min(1,(mins(t)-8*60)/(12*60)));return a+pad+(b-a-2*pad)*u};
 const axisH=tiny?40:46;let y=axisH+(D9.ses.length?(narrow?40:56):26);
 const Y={};D9.groups.forEach((g,gi)=>{if(gi)y+=P*.4;for(const n of g){Y[n]=y;y+=P}});
 const Hgt=y-P+(two?40:28);stage.style.height=Hgt+'px';
 const svg=sv('svg',{width:Wd,height:Hgt,'aria-hidden':'true',class:'tm-ink'});stage.append(svg);
 const gBack=sv('g',{}),gHair=sv('g',{}),gMid=sv('g',{}),gTop=sv('g',{});svg.append(gBack,gHair,gMid,gTop);
 /* the axis and the now line */
 const ax=h('div',{cls:'tm-axis'});stage.append(ax);const L=[[nowX,NOWT,'now']];
 if(!noHist){L.push([cell[9][0],'9 Dec','st']);for(const d of HDAYS)if(DOW(d)==='Mon'&&cell[d][0]>(tiny?40:56)&&cell[d][0]<histW-(tiny?20:44))L.push([cell[d][0],String(d),'st'])}
 const step=(nowX-todayX0)/((tn-t0)/60)<(tiny?44:64)?2:1;
 for(let m=Math.ceil(t0/60)*60;m<tn;m+=60*step){const x=X(fmt(m));if(nowX-x>(tiny?34:52)&&x-todayX0>(noHist?44:tiny?14:-1))L.push([x,fmt(m)])}
 D.axis(ax,L);
 gBack.append(D.now(nowX,axisH-6,Hgt-(two?14:6)));if(!noHist)gBack.append(D.gap(histW+gapW/2,axisH-6,Hgt-(two?14:6)));
 /* the braid */
 const braid=D9.ses[0],endX=nameX-(tiny?6:14);
 const atNow=braid?braid.lanes[braid.lanes.length-1][1]:{};
 const bY=braid?(Object.keys(atNow).length>1?Y[Object.keys(atNow).find(w=>atNow[w]===0)]:Y[braid.host]-atNow[braid.host]*P):0;
 let B=null;
 if(braid){const first={};for(const[t,l]of braid.lanes)for(const n in l)if(first[n]==null)first[n]=t;
  B=D.braid({start:X(braid.start),end:endX,now:nowX,members:Object.keys(first).map(n=>({name:n,from:X(first[n]),row:Y[n]})),drive:braid.drive.map(([t,n])=>[X(t),n]),lanes:braid.lanes.map(([t,l])=>[X(t),l]),turns:braid.turns.map(X)},{M,lane:i=>bY+P*i,in:tiny?2.6:3.6,drive:tiny?9:narrow?12:16,cross:Math.min(30,P*.42)});
  gMid.append(...B.els.filter(e=>!e.matches('.tm-over,.tm-edge,.tm-ring,.tm-turn')));gTop.append(...B.els.filter(e=>e.matches('.tm-over,.tm-edge,.tm-ring,.tm-turn')))}
 const inBraid=n=>B&&B.pts[n];
 const strandAt={};
 for(const p of D9.ppl){
  const yh=Y[p.n],solos=D9.solo.filter(s=>s.who===p.n);
  const xj=p.joined?.t?X(p.joined.t):p.joined?.x&&cell[+p.joined.x]?cell[+p.joined.x][0]+2:0,xs=Math.max(0,xj);
  const xl=p.last?(p.lastDay?XD(p.lastDay,p.last):X(p.last)):null;
  const upTo=inBraid(p.n)?B.pts[p.n][0].x+1:endX;
  const S=D.strand(xs,upTo,yh,p.n,{M,work:solos.map(s=>({a:X(s.start),b:s.end?X(s.end):null,xs:s.act.map(X)})),crowd:D9.big||narrow,away:xl??undefined});
  gMid.append(...S.els.filter(e=>!e.matches('.tm-ring')));gTop.append(...S.els.filter(e=>e.matches('.tm-ring')));
  strandAt[p.n]=inBraid(p.n)?[...S.pts,...B.pts[p.n]]:S.pts;
  /* the past days */
  for(const d of HDAYS){const r=p.hist?.[d];if(!r||cell[d][1]<xs)continue;const a=Math.max(XD(d,r[0]),xs),b=Math.max(XD(d,r[1]),a+M.pill*.9),t=p.tog?.[d];
   gMid.append(...D.pill(a,b,yh,p.n,{M,with:t?[XD(d,t[0]),XD(d,t[1])]:null}))}
  if(xj>0)gTop.append(D.pin(xs,yh,p.n,{M}));
  if(p.newpc)gTop.append(D.wait(XD(p.newpc.d,p.newpc.t),yh,{M,hw:2}));
 }
 /* messages and files */
 const onStrand=(id,x)=>{if(braid&&id===braid.id){const d=B.driverAt(x);return{y:B.laneY(d,x),hw:B.width(d,x)/2}}
  const s=D9.solo.find(q=>q.id===id);if(!s)return null;const pts=strandAt[s.who]||[];let best=pts[0];for(const q of pts)if(Math.abs(q.x-x)<Math.abs(best.x-x))best=q;return{y:best.y,hw:Math.max(best.w/2,M.sw/2)}};
 const fileLabs=[];
 for(const l of[...D9.links.filter(q=>q.t==='msg'),...D9.links.filter(q=>q.t!=='msg')]){
  if(l.t==='msg'){const x=X(l.at),xr=X(l.arr),a=onStrand(l.from,x),b=onStrand(l.to,xr);if(!a||!b)continue;const T=D.thread({x,...a},{x:xr,...b},l.who,{M,held:l.held});gTop.append(...T.line,...T.end)}
  else{const x=X(l.at),a=onStrand(l.a,x),b=onStrand(l.b,x);if(!a||!b)continue;const y1=Math.min(a.y,b.y),y2=Math.max(a.y,b.y);gTop.append(...D.stitch(x,y1,y2,{M}));if(!tiny)fileLabs.push({x,y1,y2,file:l.file})}}
 /* titles of sessions, where their strand begins; then every word keeps clear of the ink (team()'s own placing) */
 const labs=[];const sesLab=(name,st,x,yy,big)=>{const e=at(D.title(name,narrow?null:st,{big}),x,yy);if(st)e.title=st;stage.append(e);labs.push(e);return e};
 if(braid&&!tiny)sesLab(braid.name,braid.status,X(braid.start),Y[braid.host]-(tiny?9:narrow?12:16)/2-(narrow?24:50),true);
 for(const s of D9.solo){const yh=Y[s.who];if(yh==null||tiny)continue;const e=sesLab(s.name,s.status,X(s.start),yh-(narrow?22:27));if(s.end)e.dataset.ended=1}
 const obs=[];const sb=stage.getBoundingClientRect();
 for(const n in strandAt)for(const q of strandAt[n])obs.push([q.x-.8,q.y-q.w/2-1,q.x+.8,q.y+q.w/2+1]);
 for(const e of gTop.querySelectorAll('.tm-msg,.tm-file')){const Lg=e.getTotalLength();for(let t=0;t<=Lg;t+=3){const p=e.getPointAtLength(t);obs.push([p.x-2,p.y-2,p.x+2,p.y+2])}}
 for(const e of gTop.querySelectorAll(':scope>circle,:scope>rect')){const r=e.getBoundingClientRect();if(r.width)obs.push([r.left-sb.left-1,r.top-sb.top-1,r.right-sb.left+1,r.bottom-sb.top+1])}
 const free=(x0,y0,x1,y1)=>!obs.some(o=>o[2]>x0&&o[0]<x1&&o[3]>y0&&o[1]<y1);
 const firstHit=(x0,y0,y1,xmax)=>{let m=xmax;for(const o of obs)if(o[3]>y0&&o[1]<y1&&o[2]>x0&&o[0]<m)m=o[0];return m};
 for(const lb of labs){const r=lb.getBoundingClientRect(),x0=r.left-sb.left,y0=r.top-sb.top,y1=r.bottom-sb.top;
  const lim=firstHit(x0+1,y0,y1,nowX-6)-10,b=lb.querySelector('b'),sp=lb.querySelector('span');
  if(sp&&x0+(lb.classList.contains('b')?sp.scrollWidth:lb.scrollWidth)>lim)sp.style.display='none';
  if(b.offsetWidth>lim-x0){let lo=0;for(const o of obs)if(o[3]>y0&&o[1]<y1&&o[2]<=x0+1)lo=Math.max(lo,o[2]);
   const nx=lim-b.offsetWidth-14;if(nx>=lo+10&&nx>=todayX0-20&&!lb.dataset.ended){lb.style.left=nx+'px';lb.style.maxWidth=(b.offsetWidth+14)+'px'}else{lb.style.display='none';continue}}
  else lb.style.maxWidth=(lim-x0)+'px';
  const q=lb.getBoundingClientRect();obs.push([q.left-sb.left,q.top-sb.top,q.right-sb.left,q.bottom-sb.top])}
 for(const f of fileLabs){const t=D.stitchWords(f.file,'changed by both');stage.append(t);
  const gaps=[];for(let g=f.y2-P/2;g>f.y1;g-=P)gaps.push(g);gaps.push(f.y2+P/2,f.y1-P/2);let done=false;
  for(const one of[P<60,true,'name']){t.classList.toggle('one',!!one);if(one==='name')t.lastChild.style.display='none';const w=t.offsetWidth,hh=t.offsetHeight;
   place:for(const g of gaps)for(const side of[1,-1]){const x0=side>0?f.x+10:f.x-10-w;if(x0<todayX0||x0+w>nowX-4)continue;
    if(free(x0-4,g-hh/2-3,x0+w+4,g+hh/2+3)){t.style.left=x0+'px';t.style.top=g+'px';if(side<0)t.classList.add('lft');done=true;break place}}if(done)break}
  if(!done)t.style.display='none'}
 /* names, level with their rows */
 for(const p of D9.ppl){const s=D9.say[p.n]||{},r=D.who(p.n,narrow?null:s.d,{off:s.off,x:two?s.x:null,xl:s.xl?[s.xl[0],()=>{}]:null,act:s.act&&!narrow?[s.act[0],()=>{}]:null,on:()=>{}});
  if(two)r.classList.add('two');if(p===D9.ppl[D9.ppl.length-1])r.classList.add('last');stage.append(at(r,nameX,Y[p.n],nameW))}
 return stage}

/* ---------- the project day's rows: small() of design10, with the marks of draw.js ---------- */
/* x: the prototype's own argument to small() (recorded from it by marks_beside.js), X linear. */
function small(x,W,X,k=1){const H=60*k,mid=30*k,off=18*k,s=sv('svg',{width:W,height:H,'aria-hidden':'true'}),M=D.M('wide'),who=[...new Set([x.host,...x.segs.map(g=>g[0]),...(x.watch||[])])];
 const xa=X(mins9(x.from)),xb=X(mins9(x.to)),end=xb-(x.live&&!x.marks&&!x.asks||x.mine==='open'?8.3*k:0),cut=x.asks?end-9:end;
 const wait=()=>{if(x.asks)s.append(D.wait(end-3,mid,{M,hw:26*k-M.waitOver,w:6*k}))};
 /* someone else's session: their strand, a soft bell at each moment of work */
 if(x.marks){const S=D.strand(xa,end,mid,x.host,{M,hair:3.4*k,sw:3.4*k,work:[{a:xa,b:end,xs:x.marks.map(t=>X(mins9(t)))}],amp:12*k,spread:7*k,ramp:.01});s.append(...S.els);return s}
 /* yours, alone: the live band */
 /* design10 centres its round caps (r 8.3) on the start and on the end, so the band reaches half a width past each */
 if(who.length===1){s.append(D.band(xa-8.3*k,end+8.3*k,mid,x.host,{M,w:16.6*k}));wait();return s}
 /* with others: the handover braid */
 const segs=x.segs.map(([d,a],i)=>[i?X(mins9(a)):xa-8.3*k,d]),first=n=>segs.find(q=>q[1]===n)?.[0];
 const B=D.braid({start:xa-8.3*k,end:x.asks?cut+8*k:xb,members:who.map(n=>({name:n,stop:x.asks&&n===x.segs.at(-1)[0]?cut:null,from:n===x.host?xa-8.3*k:x.join?.[n]?X(mins9(x.join[n])):Math.max(xa,(first(n)??xa)-34)})),drive:segs},{M,lane:i=>i===0?mid:i===1?mid-off:mid+off,in:3.4*k,drive:16.6*k,cross:19,crowd:.4,minRun:9,upright:true,ahead:true});
 s.append(...B.els);wait();return s}
/* the project day's threads, from the ends the prototype's weave() computed */
function threads(box,R){const back=sv('svg',{id:'threads',width:R.w,height:R.h,'aria-hidden':'true'}),front=sv('svg',{id:'knots',width:R.w,height:R.h,'aria-hidden':'true'});
 for(const t of R.thr){const n=t.d.match(/-?[\d.]+/g).map(Number),free=t.free,ax=n[2],ya=n[1],bx=n[7],y2=n[8],who=t.col.replace(/var\(--(\w+)\)/,'$1');
  const T=D.thread({x:ax,y:ya},{x:bx,y:y2},who,{level:true,free,end:t.end,at:t.at});back.append(...T.line);front.append(...T.end)}
 box.prepend(back);box.append(front)}
const mins9=t=>typeof t==='number'?t:+t.slice(0,2)*60+ +t.slice(3);

window.MARKS={team,small,threads};
}
