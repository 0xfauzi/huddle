'use strict';
/* Team, "right now": each person is one row on the Team clock (clock.js), read from left to right. The 13 days before
   today: a bead over the hours of each day with work in projects you share, and a fine line of your colour under it
   where you were in one session together. Today: each session is a stretch where the thread swells with its work; the
   live session you are in is a braid, where the people in it share lanes and whoever drives lies thick in the middle
   one. Messages between sessions are curves that land on the strand they reached (a black mark where it is held for
   you), and a file two sessions both changed is a stitch between them. Then now, then each person's name and what is
   true of them now. Every mark is something Huddle keeps; nothing is drawn that it does not know.

   draw(M, o) builds the stage from a model that team.js reads from Huddle:
   M.people [{name, me, online, last (offline since, or null), joined, removed, hist[13] ([[from,to]] or null),
              tog[13], solos [{id,label,text,start,end,moments,ended}], say {d, x, xl, act}}]
   M.groups [{head, names}], M.braid {id,label,text,host,start,parts,kf [[at,{name:lane}]],drive [[at,name]],turns},
   M.msgs [{from,to,at,held,who}], M.files [{a,b,at,file}], M.hist (show the 13 days), M.now */
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,{h,sv}=C;
const T={};HUD.teamdraw=T;

T.draw=(M,o)=>{
 const Wd=o.width,narrow=o.narrow,tiny=o.tiny,big=M.people.length>12,me=C.me();
 const P=big?(narrow?34:44):narrow?(tiny?44:52):80,two=!big&&!narrow;
 const stage=h('div',{cls:'tm-stage'});stage.style.width=Wd+'px';
 const nameW=tiny?Math.min(120,Wd*.3):narrow?Math.min(190,Wd*.28):o.panel?Math.max(230,Wd*.3):Math.max(300,Math.min(400,Wd*.28));
 const nameX=Wd-nameW,nowX=nameX-(tiny?14:narrow?22:34);
 /* a team younger than the 13 days shows the days since it began, each as wide as one of the 13 would be */
 const nd=M.from?K.days(M.now).filter(d=>d.end>M.from).length:13,histW=M.hist&&!narrow&&nd?Math.round(Math.min(380,Wd*.25)*Math.min(1,Math.max(nd,2.5)/13)):0,gapW=histW?30:0;
 const starts=[];for(const p of M.people)for(const s of p.solos)starts.push(s.start);if(M.braid)starts.push(M.braid.start);
 const c=K.make(0,nowX,{now:M.now,hist:histW,gap:gapW,t0:K.first(M.now,starts),from:M.from});
 const X=c.X,todayX0=c.tx0;

 /* rows: one rhythm; groups set apart by half a row, or by their heading */
 const axisH=tiny?40:46;let y=axisH+(M.braid?(narrow?40:62):(M.people.some(p=>p.solos.length)?34:26));
 const Y={},headY=[];
 M.groups.forEach((g,gi)=>{if(gi){y+=g.head?(narrow?36:50):P*.4;if(g.head)headY.push([g.head,y-(narrow?30:40)])}for(const n of g.names){Y[n]=y;y+=P}});
 const Hgt=y-P+(two?44:30);stage.style.height=Hgt+'px';
 const svg=sv('svg',{width:Wd,height:Hgt,'aria-hidden':'true',class:'tm-ink'});stage.append(svg);
 const gBack=sv('g',{}),gHair=sv('g',{}),gMid=sv('g',{}),gDrv=sv('g',{}),gTop=sv('g',{});svg.append(gBack,gHair,gMid,gDrv,gTop);
 const ax=h('div',{cls:'tm-axis'});stage.append(ax);
 K.axis(ax,c,{tiny,startText:M.first?'Today':null});
 K.lines(gBack,c,axisH-6,Hgt-(two?14:6));

 /* ---- the braid: lanes are rows; 0 is the middle row; the driver lies there, thick ---- */
 const hair=tiny?1:1.25,SW=tiny?3:3.6,BG=tiny?9:narrow?12:16,TH=tiny?2.6:3.6,HW=tiny?4.6:narrow?6:8,ramp=tiny?6:9,TW=Math.min(30,P*.42);
 const B=M.braid&&M.braid.parts.every(n=>Y[n]!=null)?M.braid:null;
 const bY=B?Y[B.parts[Math.floor(B.parts.length/2)]]:0;
 const home=w=>(Y[w]-bY)/P;
 /* a value that changes at keyframes [x, v], eased over 2*TW around each */
 const ease=(kf,x,wd=TW)=>{let v=kf[0][1];for(let i=1;i<kf.length;i++)v+=(kf[i][1]-kf[i-1][1])*K.sst((x-kf[i][0])/(2*wd)+.5);return v};
 const laneKF=w=>[[-1e9,home(w)],...B.kf.map(([t,m])=>[X(t),w in m?m[w]:home(w)])];
 const inKF=w=>[[-1e9,0],...B.kf.map(([t,m])=>[X(t),w in m?1:0])];
 const LK={},IK={},DK={};
 if(B)for(const w of B.parts){LK[w]=laneKF(w);IK[w]=inKF(w);DK[w]=[[-1e9,0],...B.drive.map(([t,d])=>[X(t),d===w?1:0])]}
 const laneY=(w,x)=>bY+P*ease(LK[w],x);
 const driverAt=x=>{let d=B.host;for(const[t,n]of B.drive)if(X(t)<=x)d=n;return d};
 const drives=(w,x)=>ease(DK[w],x,8);

 /* ---- each person's thread, sampled from left to right ---- */
 const strand={},obs=[];const endX=nameX-(tiny?6:14);
 /* a strand whose colour stays close to a neighbour's also carries a pattern: a broken line along its middle */
 const PATD=['','10 3','3 3'];
 const run=(pts,col,g,o2={})=>{if(pts.length>1){const e=sv('path',{d:K.ribbon(pts,o2),style:`fill:${col}`,class:'tm-s'+(o2.cls?' '+o2.cls:'')});e.dataset.who=o2.who||'';const pat=D.LOOK[o2.who]?.pat||0;e.dataset.pat=pat||'';g.append(e);
  if(pat){const c=pts.filter(q=>q.w>=3.5);if(c.length>1)g.append(sv('path',{d:'M'+c.map(q=>`${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join('L'),class:'tm-pat','stroke-dasharray':PATD[pat]}))}return e}};
 for(const p of M.people){
  const yh=Y[p.name];if(yh==null)continue;
  const col=D.col(p.name),mine=p.name===me,ib=B&&B.parts.includes(p.name);
  /* where the thread starts: the day they came, if within these days */
  const xj=p.joined>c.days[0].at?c.XA(p.joined):0,xs=Math.max(0,xj);
  const xl=p.online||p.removed?null:p.last!=null?(p.last<c.days[0].at?0:c.XA(p.last)):null;
  const xr=p.removed?Math.min(nowX,c.XA(p.removed)):null;
  const stop=xr??nowX;
  const pts=[];
  for(let x=Math.max(xs,todayX0-ramp);x<=stop+.01;x+=1.5){
   let yy=yh,w=hair;
   for(const s of p.solos){const a=X(s.start),b=s.end!=null?X(s.end):1e9,open=s.end==null||b>=nowX-.5;
    if(x>=a-ramp&&x<=b+ramp){const u=Math.min(s.start<c.T0?1:K.sst((x-a)/ramp+1),open?1:K.sst((b-x)/ramp+1));
     const bump=x>=a&&x<=Math.min(b,nowX)?K.bumps(x,s.xs||(s.xs=s.moments.map(X)),big||narrow?3.5:5,big||narrow?4:5)*(s.start<c.T0?1:K.sst((x-a)/ramp))*(open?1:K.sst((b-x)/ramp)):0;
     w=Math.max(w,hair+(SW-hair)*u+bump)}}
   if(ib){const pr=ease(IK[p.name],x),ly=laneY(p.name,x);yy=yh+(ly-yh)*K.sst(pr*1.6-.3);const dw=TH+(BG-TH)*drives(p.name,x);w=w+(dw-w)*pr}
   pts.push({x,y:yy,w})}
  if(pts.length&&pts[pts.length-1].x<stop)pts.push({x:stop,y:pts[pts.length-1].y,w:pts[pts.length-1].w});
  strand[p.name]=pts;
  /* the days before today, from where they came to today's first hour: a hair */
  if(xs<todayX0-ramp){const d=`M${xs} ${yh}H${Math.min(todayX0-ramp+.5,xl??1e9)}`;gHair.append(sv('path',{d,class:'tm-hair',style:`stroke:${col};stroke-width:${hair}`}))}
  /* past days: one bead over the hours of each day with work in shared projects; together: your colour under it */
  if(histW)p.hist.forEach((r,i)=>{if(!r)return;for(const[f,t]of r){const a=Math.max(c.XD(f),xs),b=Math.max(c.XD(t),a+HW*.9);
    gMid.append(sv('rect',{x:a,y:yh-HW/2,width:b-a,height:HW,rx:HW/2,style:`fill:${col}`,class:'tm-s'}));obs.push([a-1,yh-HW/2-1,b+1,yh+HW/2+4])}
   for(const[f,t]of p.tog[i]||[]){const a=Math.max(c.XD(f),xs),b=Math.max(c.XD(t),a+3),th=tiny?1.6:2;
    gMid.append(sv('rect',{x:a,y:yh+HW/2+1.6,width:b-a,height:th,rx:th/2,style:`fill:${D.col(me)}`,class:'tm-s tm-tog'}))}});
  /* today. Offline: the thread is inked until they were last seen, then a hair of no one's colour */
  const live=xl==null?pts:pts.filter(q=>q.x<=xl-4.5);
  if(ib){/* the braid: the driving parts lie over everything else, edged with paper where they cross */
   let cur=[],drv=null;const flush=()=>{if(cur.length>1)run(cur,col,drv?gDrv:gMid,{who:p.name,cls:drv?'tm-drv':'',flatStart:true});cur=[cur[cur.length-1]]};
   for(const q of live){const d=drives(p.name,q.x)>.5&&ease(IK[p.name],q.x)>.5;if(drv!==null&&d!==drv){flush()}drv=d;cur.push(q)}
   if(cur.length>1)run(cur,col,drv?gDrv:gMid,{who:p.name,cls:drv?'tm-drv':'',flatStart:true})}
  else run(live,col,gMid,{who:p.name,flatStart:xs<todayX0-ramp});
  /* past now, a hair to the name: the same colour while they are here */
  if(!p.removed)gHair.append(sv('path',{d:`M${nowX} ${yh}H${endX}`,class:'tm-hair',style:`stroke:${xl==null?col:'var(--life)'};stroke-width:${hair}`}));
  if(xl!=null){gHair.append(sv('path',{d:`M${Math.max(xl,xs)} ${yh}H${nowX}`,class:'tm-hair',style:`stroke:var(--life);stroke-width:${hair}`}));
   gTop.append(sv('circle',{cx:Math.max(xl,xs+4),cy:yh,r:tiny?3:4.2,class:'tm-ring',style:`stroke:${col}`}))}
  if(xr!=null)gTop.append(sv('line',{x1:xr+2,x2:xr+2,y1:yh-8,y2:yh+8,class:'tm-cut'}));
  if(xj>0)gTop.append(sv('circle',{cx:xs,cy:yh,r:tiny?2.4:3.2,style:`fill:${col}`}));
  /* a guest in the braid: an open ring where they came in */
  if(ib&&p.name!==B.host){const j=B.kf.find(([,m])=>p.name in m);if(j){const xjb=X(j[0]);gTop.append(sv('circle',{cx:xjb,cy:laneY(p.name,xjb),r:tiny?3:4.2,class:'tm-ring',style:`stroke:${col}`}))}}
 }
 /* turns: fine cuts in the driving strand, where a new prompt went in, where the strand lies straight */
 if(B)for(const t of B.turns){const x=X(t);if(x<todayX0||x>nowX-2)continue;const d=driverAt(x);if(!LK[d]||Math.abs(drives(d,x)-1)>.02)continue;const yy=laneY(d,x);if(Math.abs((yy-bY)/P-Math.round((yy-bY)/P))>.01)continue;
  gTop.append(sv('line',{x1:x,x2:x,y1:yy-BG/2+2.5,y2:yy+BG/2-2.5,class:'tm-turn'}))}

 /* ---- marks between rows: messages and a file both changed; each lands on the strand it concerns ---- */
 const owner=id=>{if(B&&id===B.id)return'braid';for(const p of M.people)if(p.solos.some(s=>s.id===id))return p.name;return null};
 const onStrand=(id,x)=>{const w=owner(id);if(!w)return null;if(w==='braid'){const d=driverAt(x);return{y:laneY(d,x),hw:(TH+(BG-TH)*drives(d,x))/2}}
  const pts=strand[w]||[];if(!pts.length)return null;let best=pts[0];for(const q of pts)if(Math.abs(q.x-x)<Math.abs(best.x-x))best=q;return{y:best.y,hw:Math.max(best.w/2,SW/2)}};
 for(const l of M.msgs){const x=X(l.at),a=onStrand(l.from,x),b=onStrand(l.to,x);if(!a||!b||Math.abs(a.y-b.y)<2||x<todayX0)continue;
  const down=b.y>a.y,ys=a.y+(down?a.hw:-a.hw),ye=l.held?b.y+(down?-b.hw-7:b.hw+7):b.y+(down?-b.hw:b.hw),xa=Math.max(todayX0,x-10),k=(ye-ys)*.5;
  const d=`M${xa} ${ys}C${xa} ${ys+k} ${x} ${ye-k} ${x} ${ye}`;
  gTop.append(sv('path',{d,class:'tm-halo'}),sv('path',{d,class:'tm-msg',style:`stroke:${D.col(l.who)}`}));
  if(l.held)gTop.append(sv('rect',{x:x-2.5,y:b.y-b.hw-8,width:5,height:2*b.hw+16,rx:2.5,class:'tm-blk'}));
  else gTop.append(sv('circle',{cx:x,cy:b.y,r:tiny?2.2:3,class:'tm-dot',style:`fill:${D.col(l.who)}`}))}
 const fileLabs=[];
 for(const f of M.files){const x=X(f.at),a=onStrand(f.a,x),b=onStrand(f.b,x);if(!a||!b||x<todayX0||Math.abs(a.y-b.y)<2)continue;
  const y1=Math.min(a.y,b.y),y2=Math.max(a.y,b.y),d=`M${x} ${y1}V${y2}`;
  gTop.append(sv('path',{d,class:'tm-halo2'}),sv('path',{d,class:'tm-file'}));
  for(const yy of[y1,y2])gTop.append(sv('circle',{cx:x,cy:yy,r:tiny?2.4:3.2,class:'tm-knot'}));
  if(!tiny)fileLabs.push({x,y1,y2,file:f.file})}

 /* ---- session names, just above where their strand begins ---- */
 const labs=[];
 const sesLab=(s,x,yy,cls,who)=>{const e=h('button',{cls:'tm-sn'+(cls?' '+cls:''),'data-k':'sn:'+s.id,'aria-label':`${who?(who===me?'Your':who+'\u2019s')+' session':'Session'} ${s.label}, ${s.end!=null?`${C.hm(s.start)} to ${C.hm(s.end)}`:`since ${C.hm(s.start)}`}${s.text?', '+s.text:''}`,on:()=>o.onSession(s.id)},h('b',{},s.label),s.text&&!narrow?h('span',{},s.text):null);D.at(e,Math.max(todayX0,x),yy);stage.append(e);labs.push(e);if(s.ended)e.dataset.ended='1';return e};
 if(B&&!tiny){const top=Math.min(...B.parts.map(n=>Y[n]));sesLab(B,X(B.start),top-BG/2-(narrow?24:50),'b')}
 if(!tiny)for(const p of M.people){const yh=Y[p.name];if(yh==null)continue;for(const s of p.solos){if(B&&s.id===B.id)continue;if(s.end!=null&&X(s.end)-X(s.start)<4&&p.solos.length>6)continue;sesLab(s,X(s.start),yh-(narrow?22:27),'',p.name)}}

 /* a computer let in since you compared words with its person: black, as all that waits for you, and named */
 const fresh=[];for(const p of M.people){const yh=Y[p.name];if(yh==null)continue;for(const f of p.fresh||[]){const x=Math.min(nowX-3,Math.max(todayX0,c.XA(f.at)));
  gTop.append(sv('rect',{x:x-2.5,y:yh-9,width:5,height:18,rx:2.5,class:'tm-blk'}));
  if(!tiny){const e=h('button',{cls:'tm-new',on:()=>o.onFresh(p.name),'aria-label':`${f.name} is new since you compared words with ${p.name}: compare again`},h('b',{},f.name),' is new');fresh.push([e,x,yh]);stage.append(e)}}}
 /* a young team: where each person came, said beside the dot their thread starts at */
 if(!tiny)for(const p of M.people){if(!p.jl||Y[p.name]==null||!(p.joined>c.days[0].at))continue;const x=c.XA(p.joined),e=h('span',{cls:'tm-jl'},p.jl);D.at(e,x-4,Y[p.name]-(narrow?22:26));stage.append(e)}
 const names=[];
 for(const[t,yy]of headY)stage.append(narrow?D.at(h('p',{cls:'tm-gh nw'},t),0,yy+4):D.at(h('p',{cls:'tm-gh'},t),nameX,yy));
 M.people.forEach((p,i)=>{const s=p.say||{},yy=Y[p.name];if(yy==null)return;const off=!p.online||p.removed;
  const r=h('div',{cls:'tm-r'+(off?' off':'')+(two?' two':'')+(i===M.people.length-1?' last':''),'data-who':p.name});D.at(r,nameX,yy,{w:nameW});r.style.setProperty('--who',D.col(p.name));
  const nm=h('button',{cls:'nm','data-k':'nm:'+p.name,'aria-expanded':o.focus===p.name?'true':'false',on:()=>o.onName(p.name)},p.name===me?'You':p.name);
  const l1=h('div',{cls:'l1'},nm,narrow?null:h('span',{cls:'d'},s.d||''));r.append(l1);
  if(two&&s.x){const x=h('p',{cls:'x'},s.x);if(s.xl)x.append(' ',D.lnk(s.xl[0],s.xl[1]));r.append(x)}
  stage.append(r);names.push(r)});

 /* ---- every word keeps clear of the ink: a map of what is drawn, in the stage's coordinates ---- */
 const place=()=>{const sb=stage.getBoundingClientRect();
  /* a line that does not fit keeps its time and leaves the session's name to the drawing and the panel */
  for(const d of stage.querySelectorAll('.tm-r .d'))if(d.scrollWidth>d.clientWidth+1){const t=d.textContent,i=t.lastIndexOf(' since ');d.title=t;d.textContent=i>0?t.slice(i+1):'';if(d.scrollWidth>d.clientWidth+1)d.textContent=''}
  for(const n in strand)for(const q of strand[n])if(q.w>hair+.3)obs.push([q.x-.8,q.y-q.w/2-1,q.x+.8,q.y+q.w/2+1]);
  for(const e of gTop.querySelectorAll('.tm-msg,.tm-file')){const L=e.getTotalLength();for(let t=0;t<=L;t+=3){const q=e.getPointAtLength(t);obs.push([q.x-2,q.y-2,q.x+2,q.y+2])}}
  for(const e of gTop.querySelectorAll(':scope>circle,:scope>rect')){const r=e.getBoundingClientRect();if(r.width)obs.push([r.left-sb.left-1,r.top-sb.top-1,r.right-sb.left+1,r.bottom-sb.top+1])}
  const free=(x0,y0,x1,y1)=>!obs.some(q=>q[2]>x0&&q[0]<x1&&q[3]>y0&&q[1]<y1);
  const firstHit=(x0,y0,y1,xmax)=>{let m=xmax;for(const q of obs)if(q[3]>y0&&q[1]<y1&&q[2]>x0&&q[0]<m)m=q[0];return m};
  for(const e of stage.querySelectorAll('.tm-jl')){const over=e.offsetLeft+e.offsetWidth-(nowX-8);if(over>0)e.style.left=Math.max(0,e.offsetLeft-over)+'px'}
  /* a new computer's name: under its mark, ending at it, or starting there when there is no room to its left */
  for(const[e,x,yh]of fresh){const w=e.offsetWidth,l=x-w-8>=todayX0?x-w+2:Math.min(x-2,nowX-w);D.at(e,l,yh+12);const q=e.getBoundingClientRect();obs.push([q.left-sb.left,q.top-sb.top,q.right-sb.left,q.bottom-sb.top])}
  /* names of sessions first in time win; a name is moved left of the ink it would touch, or left out */
  labs.sort((a,b)=>a.offsetLeft-b.offsetLeft);
  for(const lb of labs){const r=lb.getBoundingClientRect(),x0=r.left-sb.left,y0=r.top-sb.top,y1=r.bottom-sb.top;
   const lim=firstHit(x0+1,y0,y1,nowX-6)-10,b=lb.querySelector('b'),sp=lb.querySelector('span');
   if(sp&&x0+lb.scrollWidth>lim){sp.remove()}
   if(b.offsetWidth>lim-x0){let lo=0;for(const q of obs)if(q[3]>y0&&q[1]<y1&&q[2]<=x0+1)lo=Math.max(lo,q[2]);
    const nx=Math.min(lim,nowX-6)-b.offsetWidth-14;if(nx>=lo+10&&nx>=todayX0-4&&!lb.dataset.ended){lb.style.left=nx+'px';lb.style.maxWidth=(b.offsetWidth+14)+'px'}else{lb.remove();continue}}
   else lb.style.maxWidth=Math.max(0,lim-x0)+'px';
   const q=lb.getBoundingClientRect();obs.push([q.left-sb.left,q.top-sb.top,q.right-sb.left,q.bottom-sb.top])}
  /* the file both changed: its name beside the stitch, in the first free gap, right side first */
  for(const f of fileLabs){const t=h('div',{cls:'tm-fl'},h('span',{cls:'mono'},f.file),h('span',{},'changed by both'));stage.append(t);
   const gaps=[];for(let g=f.y2-P/2;g>f.y1;g-=P)gaps.push(g);gaps.push(f.y2+P/2,f.y1-P/2);let done=false;
   for(const one of[P<60,true]){t.classList.toggle('one',!!one);const w=t.offsetWidth,hh=t.offsetHeight;
    out:for(const g of gaps)for(const side of[1,-1]){const x0=side>0?f.x+10:f.x-10-w;if(x0<todayX0||x0+w>nowX-4||g-hh/2<axisH)continue;
     if(free(x0-4,g-hh/2-3,x0+w+4,g+hh/2+3)){D.at(t,x0,g);if(side<0)t.classList.add('lft');done=true;break out}}if(done)break}
   if(!done)t.remove();else{const q=t.getBoundingClientRect();obs.push([q.left-sb.left,q.top-sb.top,q.right-sb.left,q.bottom-sb.top])}}};
 return{stage,place,nowX,nameX,Y,clock:c};
};

/* A person's 13 days and today, larger, for their panel and for narrow screens. One column a day (weekend days half as
   wide, as on the Team clock), a fine tick at each midnight; under the columns the weekday's letter, and the dates of
   the first day, each Monday and yesterday. A bead over the hours (06:00 to 22:00) of each day with work in projects
   you share; your colour under it where you were in one session together. o.labels false: the beads alone, for a row
   under a shared header (T.daysHead). */
const W3=['S','M','T','W','T','F','S'],MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const stripClock=(W,now,from)=>{const days=K.days(now).filter(d=>!from||d.end>from),m0=K.midnight(now),units=days.reduce((s,d)=>s+(d.wk?.5:1),0)+1.4,u=W/units,cell=[];let x=0;
 for(const d of days){const w=(d.wk?.5:1)*u;cell.push([x,x+w]);x+=w}cell.push([x,W]);
 const all=[...days,{at:m0,end:m0+86400000,today:true}];
 /* by the moment alone (i is not needed): a day before the first one shown sits at its left edge */
 const XD=(_,ms)=>{let i=all.findIndex(d=>ms<d.end);if(i<0)i=all.length-1;if(ms<all[0].at)return 0;const[a,b]=cell[i],pad=Math.min(1.5,(b-a)/6),v=Math.max(0,Math.min(1,(ms-all[i].at-6*3600000)/(16*3600000)));return a+pad+(b-a-2*pad)*v};
 return{days:all,cell,XD}};
T.daysHead=(W,now,o={})=>{const c=stripClock(W,now,o.from),s=sv('svg',{width:W,height:o.h||36,'aria-hidden':'true',class:'tm-days tm-dh'}),placed=[];
 const put=(x,t,y,cls,al)=>{const w=t.length*(cls.includes('wd')?6.4:7.2);const l=al==='end'?x-w:al==='middle'?x-w/2:x;if(placed.some(([a,b,yy])=>yy===y&&l<b+4&&l+w>a-4))return false;placed.push([l,l+w,y]);const e=sv('text',{x,y,class:'tm-dl '+cls,'text-anchor':al||'start'});e.textContent=t;s.append(e);return true};
 c.days.forEach((d,i)=>{const[a,b]=c.cell[i],g=new Date(d.at);if(!d.today)put((a+b)/2,W3[g.getDay()],13,'wd'+(d.wk?' wk':''),'middle')});
 const n=c.days.length-1;put(W,'Today',31,'now','end');
 /* yesterday first, so that it always has its date; then the first day, then the Mondays */
 const dl=(i,t)=>put(c.cell[i][0],t,31,'dt');const yd=new Date(c.days[Math.max(0,n-1)].at),fd=new Date(c.days[0].at);
 if(n>1)dl(n-1,String(yd.getDate()));if(n)dl(0,fd.getDate()+' '+MON[fd.getMonth()]);
 c.days.forEach((d,i)=>{if(i>0&&i<n-1&&new Date(d.at).getDay()===1)dl(i,String(new Date(d.at).getDate()))});
 return s};
T.strip=(p,W,now,o={})=>{const c=stripClock(W,now,o.from),labels=o.labels!==false,H=labels?66:16,y=labels?12:8;
 const s=sv('svg',{width:W,height:H,'aria-hidden':'true',class:'tm-days'}),col=D.col(p.name),me=C.me();
 /* midnights: fine ticks, so that each day can be told from the next */
 for(let i=1;i<c.cell.length;i++)s.append(sv('line',{x1:c.cell[i][0],x2:c.cell[i][0],y1:y-7,y2:y+7,class:'tm-dt'}));
 const j=p.joined||0,ji=c.days.findIndex(d=>j<d.end),x0=j>c.days[0].at&&ji>=0?c.XD(ji,j):0;
 const xr=p.removed?c.XD(c.days.findIndex(d=>p.removed<d.end),p.removed):W;
 if(x0)s.append(sv('circle',{cx:x0,cy:y,r:2.6,style:`fill:${col}`}));
 s.append(sv('path',{d:`M${x0} ${y}H${xr}`,style:`stroke:${col};stroke-width:1.25;fill:none`}));
 const bead=(i,f,t)=>{const a=Math.max(c.XD(i,f),x0),b=Math.max(c.XD(i,t),a+6);s.append(sv('rect',{x:a,y:y-4,width:b-a,height:8,rx:4,style:`fill:${col}`}))};
 p.hist.forEach((r,i)=>{for(const[f,t]of r||[])bead(i,f,t);
  for(const[f,t]of p.tog[i]||[]){const a=c.XD(i,f),b=Math.max(c.XD(i,t),a+3);s.append(sv('rect',{x:a,y:y+6,width:b-a,height:2.2,rx:1.1,style:`fill:${D.col(me)}`}))}});
 /* today: the sessions of today, as beads over their hours; nothing drawn for being online */
 const ti=c.days.length-1;for(const x of p.solos||[])bead(ti,x.start,x.end??now);
 if(labels){const hd=T.daysHead(W,now,{from:o.from}),g=sv('g',{transform:`translate(0 ${y+12})`});g.append(...hd.childNodes);s.append(g)}
 return s};
}
