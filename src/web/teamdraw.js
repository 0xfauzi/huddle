'use strict';
/* Team, "gathered" (design: docs/page.md, "Team"). Each person is a strand on the Team clock (clock.js): the 13 days
   before today as beads, today as a ribbon that swells with the work of their sessions. People in one session together
   are GATHERED: from the moment they join, their strands leave their own rows and lie in one braid in the middle of
   their rows, the driver thick on its top lane. Where the wheel changed hands the strands cross, with the time under
   the crossing; with three rows or fewer, what each driver asked hangs over the stretch they drove. At now the braid
   comes apart into the names of the people in it. Someone alone is a strand of their own; someone away ends in an open
   ring at the moment they were last seen. A team's first days are drawn on its own clock, each night a thin line, and a
   newcomer's strand leaves the strand of the computer that let them in. Black only where something waits for you.

   draw(M, o) -> {stage, place, nowX, nameX, endX, Y, P, clock, strand, R, svg, gTop, gHair, todayX0, Hgt, axisH}.
   M (team.js reads it from Huddle): {name, now, young, people [{name, me, online, last, joined, by, removed,
   machines [{name, online, seen, compared, joined, by_machine}], hist[13], tog[13], solos [{id, label, text, start,
   end, live, agent, moments}], say}], ropes [{id, label, text, host, agent, start, end, members [{name, joined, left,
   watch}], drive [[at, name]], until {name: at}, turns [at], moments, asks [[at, name, text]]}], msgs [{id, from, to,
   at, held, passed, who}], files [{a, b, at, file}]}.
   o: {width, narrow, tiny, panel, focus, who, flash, groups, room, extra, asks, onName, onSession}. */
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,{h,sv}=C,hm=C.hm;
const G={};HUD.teamdraw=G;const T=G;

/* who is where at now: the order of rows, and the groups that order makes */
G.order=(M,me)=>{const by=Object.fromEntries(M.people.map(p=>[p.name,p])),used=new Set(),groups=[];
 const live=r=>r.end==null;
 const ropes=[...M.ropes].sort((a,b)=>(b.members.some(m=>m.name===me)?1:0)-(a.members.some(m=>m.name===me)?1:0)||a.start-b.start);
 for(const r of ropes){const names=[r.host,...r.members.filter(m=>m.name!==r.host&&(!m.left||(by[m.name]?.removed&&m.left>=K.midnight(M.now)))).sort((a,b)=>a.joined-b.joined).map(m=>m.name)].filter(n=>by[n]&&!used.has(n));
  names.forEach(n=>used.add(n));if(names.length)groups.push({kind:'rope',rope:r,names})}
 if(!used.has(me)&&by[me]){groups.unshift({kind:'one',names:[me]});used.add(me)}
 const rest=M.people.filter(p=>!used.has(p.name)&&!p.removed);
 const alone=rest.filter(p=>p.solos.some(s=>s.end==null)).sort((a,b)=>a.solos.find(s=>s.end==null).start-b.solos.find(s=>s.end==null).start);
 const today=rest.filter(p=>!alone.includes(p)&&p.solos.length);
 const here=rest.filter(p=>!alone.includes(p)&&!today.includes(p)&&p.online).sort((a,b)=>(a.joined||0)-(b.joined||0)||(a.name<b.name?-1:1));
 const away=rest.filter(p=>!alone.includes(p)&&!today.includes(p)&&!p.online).sort((a,b)=>(b.last||0)-(a.last||0));
 const gone=M.people.filter(p=>p.removed&&!used.has(p.name));
 /* someone alone sits right under the session their work touches (a message, a file both change), so the line between
    them crosses as few others as possible; the rest follow, those with a session now first */
 const ropeIds=groups.filter(g=>g.kind==='rope').map(g=>g.rope.id),link=p=>{const ids=new Set(p.solos.map(s=>s.id));let best=1e9;
  for(const l of[...(M.msgs||[]).map(m=>[m.from,m.to]),...(M.files||[]).map(f=>[f.a,f.b])]){for(const[a,b]of[l,[l[1],l[0]]])if(ids.has(a)){const i=ropeIds.indexOf(b);if(i>=0&&i<best)best=i}}return best};
 const ones=[...alone,...today].map((p,i)=>({p,l:link(p),i}));ones.sort((a,b)=>a.l-b.l||a.i-b.i);
 const out0=[];let ri=0;for(const g of groups){out0.push(g);if(g.kind==='rope'){for(const o of ones.filter(o=>o.l===ri))out0.push({kind:'one',names:[o.p.name],tier:'l'+ri});ri++}}
 for(const o of ones.filter(o=>o.l>=ropeIds.length))out0.push({kind:'one',names:[o.p.name],tier:alone.includes(o.p)?'alone':'today'});
 groups.length=0;groups.push(...out0);
 const quiet=M.people.length>8;
 if(here.length)groups.push({kind:quiet?'quiet':'one',head:'here',names:here.map(p=>p.name)});
 if(away.length)groups.push({kind:quiet?'quiet':'one',head:'away',names:away.map(p=>p.name)});
 if(gone.length)groups.push({kind:'one',head:'gone',names:gone.map(p=>p.name)});
 /* a group of 'one' with several names is several rows of their own */
 const out=[];for(const g of groups){if(g.kind==='one'&&g.names.length>1)for(const n of g.names)out.push({kind:'one',head:g.head,names:[n],tier:g.head});else out.push(g)}
 /* eight colours for a whole team: two rows next to each other never share one. A row of its own changes place with a
    later row of the same kind when it would sit beside its colour. */
 const colOf=n=>HUD.draw.col(n),flat=()=>out.filter(g=>g.kind!=='quiet');
 for(let pass=0;pass<3;pass++){const F=flat();for(let i=1;i<F.length;i++){const a=F[i-1],b=F[i];if(b.kind!=='one')continue;
  const near=x=>[F[i-1],F[i+1]].concat(F[i-2]?[F[i-2]]:[]).some(q=>q&&q!==x&&q.names.some(n=>colOf(n)===colOf(x.names[0])));
  if(!a.names.some(n=>colOf(n)===colOf(b.names[0]))&&!(F[i-2]&&F[i-2].names.some(n=>colOf(n)===colOf(b.names[0]))))continue;
  for(let j=i+1;j<F.length;j++){const c=F[j];if(c.kind!=='one'||c.tier!==b.tier)continue;const cc=colOf(c.names[0]);
   if([F[i-1],F[i-2]].some(q=>q&&q.names.some(n=>colOf(n)===cc)))continue;const ia=out.indexOf(b),ib=out.indexOf(c);out[ia]=c;out[ib]=b;break}}}
 /* what order cannot part gets the page's second cue: a fine broken line along the middle of the later strand */
 const F2=flat(),rowsF=F2.flatMap(g=>g.names);for(const n of rowsF)if(HUD.draw.LOOK[n])HUD.draw.LOOK[n].pat=0;
 rowsF.forEach((n,i)=>{const near=[rowsF[i-1],rowsF[i-2]].filter(x=>x&&colOf(x)===colOf(n));if(near.length&&HUD.draw.LOOK[n]){const taken=new Set(near.map(x=>HUD.draw.LOOK[x]?.pat||0));HUD.draw.LOOK[n].pat=[1,2,0].find(q=>!taken.has(q))}});
 return out};

/* A young team's clock (its first three days): the team's own days, from its first moment to now, each day from 08:00
   (the first from when the team began) to midnight, with a fine line in each night. Nothing is drawn where nothing was. */
G.young=(M,nowX,tiny)=>{const HOUR=3600000,now=M.now,m0=K.midnight(now),start=Math.min(...M.people.map(p=>p.joined)),segs=[];
 for(let d=K.midnight(start);d<=m0;d=K.midnight(d+30*HOUR)){const first=d===K.midnight(start),today=d===m0;
  let a=first?(now-start<2*HOUR?Math.max(d+8*HOUR>start?d:d+8*HOUR,Math.floor((now-6*HOUR)/HOUR)*HOUR):Math.floor(start/HOUR)*HOUR):d+8*HOUR;for(const p of M.people)for(const r of p.hist||[])for(const[f]of r||[])if(f>=d&&f<a&&f>=start)a=Math.floor(f/HOUR)*HOUR;
  segs.push([a,today?now:d+24*HOUR])}
 const GAP=tiny?16:26,H=segs.reduce((v,[a,b])=>v+(b-a),0),k=(nowX-GAP*(segs.length-1))/H,xs=[];let x=0;for(const[a,b]of segs){xs.push(x);x+=(b-a)*k+GAP}
 const gaps=xs.slice(1).map(v=>v-GAP/2);
 const X=ms=>{if(ms<=segs[0][0])return 0;for(let i=0;i<segs.length;i++){const[a,b]=segs[i];if(ms<=b)return ms>=a?xs[i]+(ms-a)*k:gaps[i-1];}return nowX};
 return{x0:0,x1:nowX,now,days:K.days(now),cell:[],histW:0,gapW:0,tx0:0,nowX,gx:null,T0:segs[0][0],X,XD:X,XA:X,segs,xs,gaps,k}};
G.yaxis=(ax,c,tiny)=>{const{h}=C,placed=[],m0=K.midnight(c.now);
 const lab=(x,t,cl,w)=>{const al=/st/.test(cl)?0:/en/.test(cl)?1:.5,a=x-w*al,b=a+w;if(placed.some(([p,q])=>a<q+10&&b>p-10))return;placed.push([a,b]);ax.append(D.at(h('span',{cls:'tm-t '+cl},t),x,0))};
 const wd=t=>t.length*(/\d/.test(t)?7.6:8.6)+4;lab(c.nowX,hm(c.now),'now en',wd('00:00'));
 c.segs.forEach(([a,b],i)=>{const d=K.midnight(a),n=Math.round((m0-d)/86400000),t=n===0?'Today':n===1?'Yesterday':new Date(a).toLocaleDateString('en-GB',{weekday:'long'});lab(c.xs[i],t,'st',wd(t))});
 const step=c.k*3600000<(tiny?40:56)?2:1;c.segs.forEach(([a,b])=>{for(let t=Math.ceil(a/3600000/step)*3600000*step;t<b;t+=step*3600000){if(t-a<3600000*.6)continue;lab(c.X(t),hm(t),'',wd('00:00'))}})};
G.draw=(M,o)=>{
 const Wd=o.width,narrow=o.narrow,tiny=o.tiny,me=C.me(),by=Object.fromEntries(M.people.map(p=>[p.name,p]));
 const groups=o.groups||G.order(M,me),rows=groups.filter(g=>g.kind!=='quiet').flatMap(g=>g.names);
 const two=!narrow&&!o.panel;/* a second line under each name */
 const stage=h('div',{cls:'tm-stage tg'});stage.style.width=Wd+'px';
 const nameW=tiny?Math.min(132,Wd*.34):narrow?Math.min(210,Wd*.3):o.panel?Math.max(220,Wd*.28):Math.max(300,Math.min(380,Wd*.27));
 const FAN=(tiny?40:narrow?48:72)*(M.young&&!M.ropes.length?1.6:1);
 const nameX=Wd-nameW,endX=nameX-(tiny?8:14),nowX=nameX-FAN;
 /* a team younger than the 13 days shows the days since it began, each as wide as one of the 13 would be */
 const nd=M.from?K.days(M.now).filter(d=>d.end>M.from).length:13,histW=!M.young&&!narrow&&nd?Math.round((o.asks?Math.min(240,Wd*.16):Math.min(360,Wd*.24))*Math.min(1,Math.max(nd,2.5)/13)):0,gapW=histW?30:0;
 const starts=[];for(const p of M.people)for(const s of p.solos)starts.push(s.start);for(const r of M.ropes)starts.push(r.start);
 const c=M.young?G.young(M,nowX,tiny):K.make(0,nowX,{now:M.now,hist:histW,gap:gapW,t0:o.t0??K.first(M.now,starts),from:M.from}),X=c.X,todayX0=c.tx0;

 /* ---- rows. People gathered in a rope sit close (RP); everyone else at the row pitch (P). A small team with room
    to spare gets taller rows, up to 1.8 times: the drawing fills the screen, it does not float at its top ---- */
 const g0=groups.find(g=>g.kind!=='quiet'),axisH=tiny?40:46,top0=axisH+(tiny?40:narrow?56:76)-(g0&&g0.kind==='rope'&&g0.names.length>=3?(tiny?14:narrow?22:34):0),ropeGap=tiny?34:narrow?44:58;
 const Y={},isRope={},ropeOf={},rowH={},ropeBase={},ASKH=o.asks?180:0;let P,RP,y;
 const lay=k=>{P=(tiny?50:narrow?58:82)*k;RP=(tiny?44:narrow?40:46)*(rows.length<=3?k:Math.min(k,1.4));y=top0+(k-1)*40;
  groups.forEach((g,gi)=>{if(g.kind==='quiet')return;
   if(gi&&g.kind==='rope')y+=ropeGap;/* room for the rope's name above it */
   if(g.kind==='rope'&&o.asks&&g.rope.asks)y+=gi?ASKH:Math.max(0,ASKH-(k-1)*40-20);/* and for what each driver asked */
   if(g.kind==='rope')ropeBase[g.rope.id]=y;
   g.names.forEach((n,i)=>{Y[n]=y;if(g.kind==='rope'){isRope[n]=true;ropeOf[n]=g.rope}
    const last=i===g.names.length-1;const quietRow=M.people.length>8&&g.kind==='one'&&!by[n].solos.some(z=>z.end==null)&&!by[n].say?.x;const step=g.kind==='rope'&&!last?RP+(two&&by[n]?.say?.x?24:0):quietRow?P*(M.people.length>20?.5:.6):M.people.length>8&&!by[n].say?.x?P*(M.people.length>20?.62:.72):P;rowH[n]=step;y+=step})});
  y+=(o.extra||0)*P;return y-P+(two?54:34)};
 let Hgt=lay(1),K1=1;if(o.room&&o.room>Hgt&&rows.length<=6){K1=Math.min(M.young?1.9:rows.length<=3?1.7:1.5,1+(o.room-Hgt)/Math.max(1,Hgt-top0));Hgt=lay(K1)}
 /* someone who left a rope (or was taken out) still lay in it while they were there */
 for(const r of M.ropes)for(const m of r.members)if(Y[m.name]!=null&&!ropeOf[m.name])ropeOf[m.name]=r;
 const LG=tiny?1.6:narrow?2:2.6;stage.style.height=Hgt+'px';
 const svg=sv('svg',{width:Wd,height:Hgt,'aria-hidden':'true',class:'tm-ink'});stage.append(svg);
 const gBack=sv('g',{}),gHair=sv('g',{}),gMid=sv('g',{}),gDrv=sv('g',{}),gTop=sv('g',{});svg.append(gBack,gHair,gMid,gDrv,gTop);
 const ax=h('div',{cls:'tm-axis'});stage.append(ax);
 if(c.segs)G.yaxis(ax,c,tiny);else K.axis(ax,c,{tiny});
 K.lines(gBack,c,axisH-6,Hgt-(two?18:8));
 /* a young team: a line in each night between its days */
 if(c.segs)for(const g of c.gaps)gBack.append(sv('path',{d:`M${g} ${axisH-6}V${Hgt-(two?18:8)}`,class:'tm-gap'}));

 /* ---- widths ---- */
 const sk=Math.min(1.3,Math.sqrt(K1)),hair=tiny?1:1.25,SW=(tiny?3:3.6)*sk,TH=(tiny?2.6:narrow?3.2:3.8)*sk,BG=(tiny?8:narrow?11:14)*sk,HW=tiny?4.6:narrow?6:8,ramp=tiny?6:9,TW=tiny?14:narrow?22:30,JW=tiny?22:narrow?30:42,LP=(tiny?12:narrow?14:18)*sk;
 const G1=BG/2+TH/2+(tiny?3:narrow?4:5),GN=TH+(tiny?3:narrow?4:5),laneOff=l=>l<=1?l*G1:G1+(l-1)*GN;
 const ease=(kf,x,wd=TW)=>{let v=kf[0][1];for(let i=1;i<kf.length;i++)v+=(kf[i][1]-kf[i-1][1])*K.sst((x-kf[i][0])/(2*wd)+.5);return v};

 /* ---- each rope: lanes over time. Lane 0 is the host's row and belongs to whoever drives; the others lie under it
    in the order of their rows, so nobody crosses anybody without a reason ---- */
 const R={};
 for(const r of M.ropes){const gr=groups.find(g=>g.kind==='rope'&&g.rope===r);if(!gr&&Y[r.host]==null)continue;
  /* the braid lies in the middle of its people's rows: its top lane is the driver's */
  const gy=gr?gr.names.map(n=>Y[n]):[Y[r.host]],nL=Math.max(1,r.members.filter(m=>Y[m.name]!=null).length),base=(Math.min(...gy)+Math.max(...gy))/2-laneOff(nL-1)/2;
  const evs=[...new Set([r.start,...r.members.flatMap(m=>[m.joined,m.left].filter(Boolean)),...r.drive.map(d=>d[0]),...(r.end?[r.end]:[])])].sort((a,b)=>a-b);
  const kf={},inK={},dK={};const names=r.members.map(m=>m.name).filter(n=>Y[n]!=null);
  for(const n of names){kf[n]=[];inK[n]=[];dK[n]=[]}
  for(const t of evs){const present=names.filter(n=>{const m=r.members.find(q=>q.name===n);return m.joined<=t&&(!m.left||m.left>t)&&(!r.end||t<r.end)});
   let d=r.host;for(const[at,n]of r.drive)if(at<=t)d=n;if(!present.includes(d))d=present.includes(r.host)?r.host:present[0];
   const rest=present.filter(n=>n!==d).sort((a,b)=>Y[a]-Y[b]);const lane={};lane[d]=0;rest.forEach((n,i)=>lane[n]=i+1);
   for(const n of names){if(lane[n]!=null)kf[n].push([X(t),lane[n]]);inK[n].push([X(t),present.includes(n)?1:0]);dK[n].push([X(t),n===d?1:0])}}
  for(const n of names){/* before the first event a member sits in the lane it will join */const f=kf[n][0];kf[n].unshift([-1e9,f?f[1]:1]);inK[n].unshift([-1e9,0]);dK[n].unshift([-1e9,0])}
  R[r.id]={r,base,kf,inK,dK,names}}

 const laneY=(rr,n,x)=>rr.base+laneOff(ease(rr.kf[n],x));
 /* how far into the rope at x: 1 inside, eased over JW before the join (the strand arrives AT the join) */
 const inside=(rr,n,x)=>{const m=rr.r.members.find(q=>q.name===n);const xj=X(m.joined),xl=m.left?X(m.left):(rr.r.end?X(rr.r.end):1e9);
  if(n===rr.r.host&&m.joined<=rr.r.start&&Math.abs(Y[n]-rr.base)<1)return x<xj-.5?0:x>xl+JW?0:x>xl?1-K.sst((x-xl)/JW):1;
  return x<xj-JW?0:x<xj?K.sst((x-(xj-JW))/JW):x<=xl?1:x<xl+JW?1-K.sst((x-xl)/JW):0};
 const driving=(rr,n,x)=>ease(rr.dK[n],x,8);
 const driverAt=(rr,x)=>{let d=rr.r.host;for(const[t,n]of rr.r.drive)if(X(t)<=x)d=n;return d};

 /* ---- each person's strand, sampled from left to right ---- */
 const strand={},obs=[],jls=[];
 const PATD=['','10 3','3 3'];
 const run=(pts,col,g,o2={})=>{if(pts.length<2)return null;const e=sv('path',{d:K.ribbon(pts,o2),style:`fill:${col}`,class:'tm-s'+(o2.cls?' '+o2.cls:'')});e.dataset.who=o2.who||'';g.append(e);
  const pat=D.LOOK[o2.who]?.pat||0;if(pat){const q=pts.filter(z=>z.w>=3.5);if(q.length>1)g.append(sv('path',{d:'M'+q.map(z=>`${z.x.toFixed(1)} ${z.y.toFixed(1)}`).join('L'),class:'tm-pat','stroke-dasharray':PATD[pat]}))}return e};
 for(const n of rows){const p=by[n],yh=Y[n];const col=D.col(n),rr=ropeOf[n]?R[ropeOf[n].id]:null;
  const xj=p.joined>c.days[0].at?c.XA(p.joined):0,xs=Math.max(0,xj);
  const xl=p.online||p.removed?null:p.last!=null?(p.last<c.days[0].at?0:c.XA(p.last)):null;
  const xr=p.removed?Math.min(nowX,c.XA(p.removed)):null,stop=xr??nowX;
  const lead=M.young&&xj>0&&by[p.by]&&by[p.by]!==p&&Y[p.by]!=null?(tiny?48:narrow?80:110):0;const pts=[];const x0=Math.max(xs,todayX0-ramp)+lead;
  for(let x=x0;x<=stop+.01;x+=1.5){let yy=yh,w=hair;
   for(const s of p.solos){const a=X(s.start),b=s.end!=null?X(s.end):1e9,open=s.end==null||b>=nowX-.5;
    if(x>=a-ramp&&x<=b+ramp){const u=Math.min(s.start<c.T0?1:K.sst((x-a)/ramp+1),open?1:K.sst((b-x)/ramp+1));
     const bump=x>=a&&x<=Math.min(b,nowX)?K.bumps(x,s.xs||(s.xs=s.moments.map(X)),narrow?3.4:4.6,narrow?4:5)*(s.start<c.T0?1:K.sst((x-a)/ramp))*(open?1:K.sst((b-x)/ramp)):0;
     w=Math.max(w,hair+(SW-hair)*u+bump)}}
   if(rr){const pr=inside(rr,n,x);if(pr>0){const ly=laneY(rr,n,x),dw=TH+(BG-TH)*driving(rr,n,x);yy=yh+(ly-yh)*pr;w=w+(dw-w)*Math.min(1,pr*1.4)}}
   pts.push({x,y:yy,w})}
  if(pts.length&&pts[pts.length-1].x<stop)pts.push({x:stop,y:pts[pts.length-1].y,w:pts[pts.length-1].w});
  strand[n]=pts;
  /* the days before today: a hair from the day they came; a bead over the hours of each day with work */
  if(xs<todayX0-ramp)gHair.append(sv('path',{d:`M${xs} ${yh}H${Math.min(todayX0-ramp+.5,xl??1e9)}`,class:'tm-hair',style:`stroke:${col};stroke-width:${hair}`}));
  if(!histW&&M.young)p.hist.forEach(r=>{for(const[f,t]of r||[]){if(f<c.T0)continue;const a=X(f),b=Math.max(X(t),a+HW);gMid.append(sv('rect',{x:a,y:yh-HW/2,width:b-a,height:HW,rx:HW/2,style:`fill:${col}`,class:'tm-s'}));obs.push([a-1,yh-HW/2-1,b+1,yh+HW/2+1])}});
  if(histW)p.hist.forEach((r,i)=>{if(!r)return;for(const[f,t]of r){if(xl!=null&&c.XD(f)>xl)continue;const a=Math.max(c.XD(f),xs),b=Math.max(c.XD(t),a+HW*.9);
    gMid.append(sv('rect',{x:a,y:yh-HW/2,width:b-a,height:HW,rx:HW/2,style:`fill:${col}`,class:'tm-s'}));obs.push([a-1,yh-HW/2-1,b+1,yh+HW/2+4])}
   for(const[f,t]of p.tog[i]||[]){const a=Math.max(c.XD(f),xs),b=Math.max(c.XD(t),a+3),th=tiny?1.6:2.2;gMid.append(sv('rect',{x:a,y:yh+HW/2+1.6,width:b-a,height:th,rx:th/2,style:`fill:${D.col(me)}`,class:'tm-s tm-tog'}))}});
  const live=xl==null?pts:pts.filter(q=>q.x<=xl-4.5);
  if(rr){/* one ribbon; where this person takes the wheel, they cross over whoever had it, edged with paper there only */
   /* someone who has just come in: the stretch from their row into the rope unrolls once, left to right */
   const mj=rr.r.members.find(q=>q.name===n),xin=X(mj.joined)-JW;
   if(o.flash==='join'&&o.who===n&&xin>todayX0){run(live.filter(q=>q.x<=xin+1),col,gMid,{who:n,flatStart:true});const e=run(live.filter(q=>q.x>=xin),col,gMid,{who:n,flatStart:true,cls:'tg-in'});
    const tail=h('i');void tail}
   else run(live,col,gMid,{who:n,flatStart:true});
   for(const[t,d]of rr.r.drive){if(d!==n||t<=rr.r.start)continue;const xc=X(t),a=xc-2.4*TW,b=xc+2.4*TW;const seg=live.filter(q=>q.x>=a&&q.x<=b);if(seg.length<3)continue;
    const bell=q=>Math.sin(Math.PI*Math.max(0,Math.min(1,(q.x-a)/(b-a))));
    gDrv.append(sv('path',{d:K.ribbon(seg.map(q=>({x:q.x,y:q.y,w:q.w+3.6*bell(q)})),{flatStart:true}),style:'fill:var(--bg)',class:'tm-s'}));
    run(seg,col,gDrv,{who:n,flatStart:true,cls:o.flash==='drive'&&t>M.now-5*60000?'tg-in':''})}}
  else run(live,col,gMid,{who:n,flatStart:xs<todayX0-ramp});
  /* after now: the rope comes apart into the names; a strand alone runs straight to its name */
  if(!p.removed){const last=pts[pts.length-1]||{y:yh,w:hair},w0=xl==null?Math.max(2,Math.min(last.w,rr?last.w:2.4)):hair;
   if(xl==null&&Math.abs(last.y-yh)>.5){const f=[];for(let i=0;i<=24;i++){const u=i/24,x=nowX+(endX-nowX)*u,e=K.sst(u);f.push({x,y:last.y+(yh-last.y)*e,w:w0+(2.2-w0)*K.sst(u*1.2)})}run(f,col,last.w>TH+1?gDrv:gMid,{who:n,flatStart:true,round:true,cls:(o.flash==='join'&&o.who===n?' tg-in tg-late':'')})}
   else gHair.append(sv('path',{d:`M${nowX} ${yh}H${endX}`,class:'tm-hair',style:`stroke:${xl==null?col:'var(--life)'};stroke-width:${xl==null?Math.min(2.2,w0):hair}`}))}
  if(xl!=null){gHair.append(sv('path',{d:`M${Math.max(xl,xs)} ${yh}H${nowX}`,class:'tm-hair',style:`stroke:var(--life);stroke-width:${hair}`}));gTop.append(sv('circle',{cx:Math.max(xl,xs+4),cy:yh,r:tiny?3:4.2,class:'tm-ring',style:`stroke:${col}`}))}
  if(xr!=null){const lp=pts[pts.length-1]||{y:yh};gTop.append(sv('line',{x1:xr+2,x2:xr+2,y1:lp.y-9,y2:lp.y+9,class:'tm-cut'+(o.flash==='out'?' tg-cutin':'')}))}
  if((xj>0||M.young&&p.joined>=c.T0)&&!lead)gTop.append(sv('circle',{cx:Math.max(xs,3.2),cy:yh,r:tiny?2.4:3.2,style:`fill:${col}`}));
  /* a young team: each newcomer's strand leaves the strand of whoever let them in, at the moment they came, and the
     computer it came on is named where it starts */
  if(M.young&&p.joined>=c.T0){const bp=by[p.by],S=lead;
   if(S){const yb=Y[p.by];gHair.append(sv('path',{d:`M${xj} ${yb}C${xj+S*.45} ${yb} ${xj+S*.55} ${yh} ${xj+S} ${yh}`,class:'tm-hair',style:`stroke:${col};stroke-width:${hair}`}));gTop.append(sv('circle',{cx:xj,cy:yb,r:tiny?2.4:3.2,style:`fill:${col}`}))}
   if(!tiny){const m=(p.machines||[])[0],bm=S?(bp.machines||[])[0]:null;if(m){const e=h('span',{cls:'tm-jl tg-jl'},h('b',{},m.name),bm?`, let in by ${bm.name}`:'');D.at(e,xj+S+(S?6:0),yh-(narrow?24:28));stage.append(e);jls.push(e)}}}
  /* where someone came into the rope: an open ring of theirs on its lane */
  if(rr&&n!==rr.r.host){const m=rr.r.members.find(q=>q.name===n),xjb=X(m.joined);if(xjb>todayX0)gTop.append(sv('circle',{cx:xjb,cy:laneY(rr,n,xjb+1),r:tiny?2.6:3.6,class:'tm-ring',style:`stroke:${col}`}))}
  /* a computer let in since you compared words: a black tick on the day it came */
  for(const m of p.machines||[])if(m.compared===false&&p.machines.some(z=>z.compared)&&m.joined>c.days[0].at&&histW){const x=c.XA(m.joined);gTop.append(sv('rect',{x:x-2.5,y:yh-11,width:5,height:22,rx:2.5,class:'tm-blk'}))}
 }
 /* turns: fine cuts across the driving strand, where a prompt went in */
 for(const id in R){const rr=R[id];for(const t of rr.r.turns||[]){const x=X(t);if(x<todayX0+2||x>nowX-3)continue;const d=driverAt(rr,x);if(Math.abs(driving(rr,d,x)-1)>.02||inside(rr,d,x)<.99)continue;const yy=laneY(rr,d,x);if(Math.abs(yy-rr.base)>.3)continue;
  gTop.append(sv('line',{x1:x,x2:x,y1:yy-BG/2+2.4,y2:yy+BG/2-2.4,class:'tm-turn'}))}}

 /* ---- marks between strands ---- */
 const ownerOf=id=>{if(R[id])return{rope:R[id]};for(const p of M.people)if(p.solos.some(s=>s.id===id))return{who:p.name};return null};
 const onStrand=(id,x)=>{const o2=ownerOf(id);if(!o2)return null;if(o2.rope){const rr=o2.rope,ys=rr.names.filter(n=>inside(rr,n,x)>.98).map(n=>laneY(rr,n,x));if(!ys.length)return null;const top=Math.min(...ys),bot=Math.max(...ys);return{y:(top+bot)/2,top:top-BG/2,bot:bot+TH/2+.5,hw:(bot-top)/2+BG/2}}
  const pts=strand[o2.who]||[];if(!pts.length)return null;let b=pts[0];for(const q of pts)if(Math.abs(q.x-x)<Math.abs(b.x-x))b=q;return{y:b.y,top:b.y-Math.max(b.w/2,SW/2),bot:b.y+Math.max(b.w/2,SW/2),hw:Math.max(b.w/2,SW/2)}};
 for(const l of M.msgs){const x=X(l.at),a=onStrand(l.from,x),b=onStrand(l.to,x);if(!a||!b||x<todayX0)continue;
  const up=b.y<a.y,ys=up?a.top:a.bot,ye=up?(l.held?b.bot+7:b.bot):(l.held?b.top-7:b.top),xa=Math.max(todayX0,x-12),k=(ye-ys)*.5;
  const d=`M${xa} ${ys}C${xa} ${ys+k} ${x} ${ye-k} ${x} ${ye}`;
  const e=sv('path',{d,class:'tm-msg',style:`stroke:${D.col(l.who)}`});e.dataset.msg=l.id||'';
  gTop.append(sv('path',{d,class:'tm-halo'}),e);
  if(l.held&&!l.passed)gTop.append(Object.assign(sv('rect',{x:x-2.75,y:b.top-7,width:5.5,height:b.bot-b.top+14,rx:2.75,class:'tm-blk'+(o.flash==='held'?' tg-pop':'')}),{}));
  else gTop.append(sv('circle',{cx:x,cy:up?b.bot-1:b.top+1,r:tiny?2.2:3,class:'tm-dot'+(l.passed&&o.flash==='passed'?' tg-pop':''),style:`fill:${D.col(l.who)}`}))}
 const fileLabs=[];
 for(const f of M.files){const x=X(f.at),a=onStrand(f.a,x),b=onStrand(f.b,x);if(!a||!b||x<todayX0)continue;const y1=Math.min(a.bot,b.bot)===a.bot&&a.y<b.y?a.bot:b.bot,top=a.y<b.y?a:b,bot=a.y<b.y?b:a;
  const d=`M${x} ${top.bot}V${bot.top}`;gTop.append(sv('path',{d,class:'tm-halo2'}),sv('path',{d,class:'tm-file'}));
  for(const yy of[top.bot,bot.top])gTop.append(sv('circle',{cx:x,cy:yy,r:tiny?2.4:3.2,class:'tm-knot'}));
  if(!tiny)fileLabs.push({x,y1:top.bot,y2:bot.top,file:f.file,n:(f.who||[]).length})}

 /* ---- names of sessions: a rope's above it, large; a strand's above where it begins ---- */
 const labs=[];
 const sesLab=(s,x,yy,cls,big)=>{const e=h('button',{cls:'tm-sn'+(cls?' '+cls:''),'data-k':'sn:'+s.id,on:()=>o.onSession&&o.onSession(s.id),'aria-label':`${s.who?(s.who===me?'Your':s.who+'\u2019s')+' session':'Session'} ${s.label}, ${s.end!=null?`${C.hm(s.start)} to ${C.hm(s.end)}`:`since ${C.hm(s.start)}`}${s.text?', '+s.text:''}`},h('b',{},s.label),s.text&&!tiny?h('span',{},s.text):null);D.at(e,Math.max(todayX0,x),yy);stage.append(e);labs.push(e);if(s.end!=null)e.dataset.ended='1';e.dataset.xe=s.end!=null?X(s.end)+40:nowX-6;if(big)e.dataset.big='1';return e};
 for(const id in R){const rr=R[id];const e=sesLab(rr.r,X(rr.r.start),rr.base-BG/2-(tiny?30:narrow?42:52),'b',true);e.dataset.bot=rr.base-BG/2-(tiny?11:14)}
 if(!tiny)for(const n of rows){const p=by[n];for(const s of p.solos){if(s.end!=null&&X(s.end)-X(s.start)<4&&p.solos.length>6)continue;sesLab({...s,who:n},X(s.start),Y[n]-(narrow?26:27))}}

 /* what each driver asked, over the stretch they drove: in a session you are in, when there is room (a small team).
   It stands where the wheel changed hands, as the turns stand over the strands on the Session screen. */
 const asks=[];if(o.asks&&!narrow)for(const id in R){const rr=R[id],A=rr.r.asks;if(!A||!rr.names.includes(me))continue;
  /* two tiers, so that each ask may run on over the next stretch: the even ones on the braid, the odd ones over them */
  A.forEach(([t,n,txt],i)=>{const x=X(t),xe=i<A.length-2?X(A[i+2][0]):nowX;const w=Math.min(300,xe-x-22);if(w<118)return;
   const e=h('p',{cls:'tg-ask'},h('span',{cls:'tg-aw'},h('b',{},n===me?'You':n),' '+hm(t)),h('span',{cls:'tg-at'},txt));e.style.width=w+'px';D.at(e,x,rr.base-BG/2-12);e.dataset.rope=id;e.dataset.tier=i%2;
   stage.append(e);asks.push(e);(rr.asked||(rr.asked=new Set())).add(t)})}
 /* who took the wheel, and when: under the rope, where each driver change is */
 const hands=[];if(!tiny)for(const id in R){const rr=R[id];for(const[t,n]of rr.r.drive){if(t<=rr.r.start||X(t)>nowX-20)continue;
  /* an ask already stands where this driver took the wheel (its first turn comes a moment after) */
  if(rr.asked&&[...rr.asked].some(a=>a>=t-60000&&a-t<10*60000))continue;const k=rr.names.filter(q=>inside(rr,q,X(t))>.98).length,lo=rr.base+laneOff(Math.max(0,k-1))+(k>1?TH/2:BG/2)+6;
  const e=h('span',{cls:'tg-hand'},h('b',{},n===me?'You':n),hm(t));D.at(e,X(t),lo);e.dataset.x=X(t);stage.append(e);hands.push(e)}}
 /* ---- the names, and what is true of each now ---- */
 const names=[];
 rows.forEach((n,i)=>{const p=by[n],s=p.say||{},yy=Y[n];const off=!p.online||p.removed;
  const r=h('div',{cls:'tm-r'+(off?' off':'')+(two?' two':'')+(isRope[n]?' rope':''),'data-who':n});D.at(r,nameX,yy,{w:nameW});r.style.setProperty('--who',D.col(n));
  const nm=h('button',{cls:'nm','data-k':'nm:'+n,'aria-expanded':o.focus===n?'true':'false',on:()=>o.onName&&o.onName(n),'aria-label':s.aria||null},n===me?'You':n);
  r.append(h('div',{cls:'l1'},nm,h('span',{cls:'d'},tiny?(s.dt||s.d||''):s.d||'')));
  if(two&&s.x){const x=h('p',{cls:'x'+(s.xb?' b':'')},s.x);if(s.xl)x.append(' ',D.lnk(s.xl[0],s.xl[1]));r.append(x)}
  stage.append(r);names.push(r)});

 /* ---- every word keeps clear of the ink ---- */
 const place=()=>{const sb=stage.getBoundingClientRect();
  const handBox=[];
  for(const e of jls){const over=e.offsetLeft+e.offsetWidth-(nowX-8);if(over>0)e.style.left=Math.max(0,e.offsetLeft-over)+'px';const q=e.getBoundingClientRect();obs.push([q.left-sb.left,q.top-sb.top,q.right-sb.left,q.bottom-sb.top])}
  /* the asks stand on the braid; the rope's name goes above the tallest of them */
  const t0h=Math.max(0,...asks.filter(e=>e.dataset.tier==='0').map(e=>e.offsetHeight));for(const e of asks)if(e.dataset.tier==='1')e.style.top=(parseFloat(e.style.top)-t0h-14)+'px';
  for(const e of asks){const q=e.getBoundingClientRect();obs.push([q.left-sb.left-4,q.top-sb.top-4,q.right-sb.left+4,q.bottom-sb.top+2]);
   const lb=labs.find(l=>l.dataset.big&&l.dataset.k==='sn:'+e.dataset.rope);if(lb)lb.dataset.bot=Math.min(+lb.dataset.bot,q.top-sb.top-10)}
  for(const n in strand)for(const q of strand[n])obs.push([q.x-.8,q.y-q.w/2-1,q.x+.8,q.y+q.w/2+1]);
  for(const e of gTop.querySelectorAll('.tm-msg,.tm-file')){const L=e.getTotalLength();for(let t=0;t<=L;t+=3){const q=e.getPointAtLength(t);obs.push([q.x-2,q.y-2,q.x+2,q.y+2])}}
  for(const e of gTop.querySelectorAll(':scope>circle,:scope>rect')){const r=e.getBoundingClientRect();if(r.width)obs.push([r.left-sb.left-1,r.top-sb.top-1,r.right-sb.left+1,r.bottom-sb.top+1])}
  const free=(x0,y0,x1,y1)=>!obs.some(q=>q[2]>x0&&q[0]<x1&&q[3]>y0&&q[1]<y1);
  const firstHit=(x0,y0,y1,xmax)=>{let m=xmax;for(const q of obs)if(q[3]>y0&&q[1]<y1&&q[2]>x0&&q[0]<m)m=q[0];return m};
  /* a handover's words sit centred under it, or just right or left of it when a stitch or another handover is there */
  for(const e of hands){const x=+e.dataset.x,w=e.offsetWidth,q=e.getBoundingClientRect(),y0=q.top-sb.top,y1=q.bottom-sb.top;let ok=false;
   for(const dx of[0,w/2+5,-(w/2+5)]){const bx=[x+dx-w/2-3,y0,x+dx+w/2+3,y1];if(free(...bx)&&!handBox.some(z=>z[2]>bx[0]&&z[0]<bx[2])&&bx[2]<nowX-4){e.style.left=(x+dx)+'px';handBox.push(bx);ok=true;break}}
   if(!ok)e.remove()}
  for(const b of handBox)obs.push(b);
  labs.sort((a,b)=>(b.dataset.big?1:0)-(a.dataset.big?1:0)||a.offsetLeft-b.offsetLeft);
  /* a label stays over its own strand: where the strand begins, else just left of it, else in the first clear stretch
     along the strand; a rope's label may take two or three lines to find a clear stretch; else it is left out */
  for(const lb of labs){const r=lb.getBoundingClientRect(),x0=r.left-sb.left,b=lb.querySelector('b'),sp=lb.querySelector('span'),xe=Math.min(nowX-6,+lb.dataset.xe||nowX-6);let ok=false;
   const scan=(w,y0,y1,from)=>{for(let x=from;x+w<=xe;x+=6)if(free(x-3,y0,x+w+3,y1))return x;return null};
   if(lb.dataset.big){for(const mw of[nowX-x0-8,360,280,220]){lb.style.maxWidth=Math.max(120,mw)+'px';lb.style.left=x0+'px';const hh=lb.offsetHeight,y0=+lb.dataset.bot-hh,w=lb.offsetWidth;lb.style.top=y0+'px';
     const x=scan(w,y0,y0+hh,x0);if(x!=null){lb.style.left=x+'px';ok=true;break}}}
   else{/* the box's last pixels are under the letters, so a strand's swell may touch them */const y0=r.top-sb.top,y1=r.bottom-sb.top-2;
    for(const full of sp?[true,false]:[false]){if(!full&&sp){sp.remove();b.classList.add('only')}const w=lb.scrollWidth+2;
     if(free(x0-3,y0,x0+w+3,y1)&&x0+w<=xe){ok=true;break}
     /* a little before where the strand begins, still over it, when a line crosses just after */
     for(let d=6;d<=30&&!ok;d+=6)if(x0-d>=todayX0&&free(x0-d-3,y0,x0-d+w+3,y1)&&x0-d+w<=xe){lb.style.left=(x0-d)+'px';ok=true}if(ok)break
     const nx=x0-w-8;if(nx>=todayX0+4&&free(nx-3,y0,x0-4,y1)){lb.style.left=nx+'px';lb.classList.add('lft');ok=true;break}
     const x=scan(w,y0,y1,x0+6);if(x!=null){lb.style.left=x+'px';ok=true;break}}}
   if(!ok){lb.remove();continue}
   const q=lb.getBoundingClientRect();obs.push([q.left-sb.left,q.top-sb.top,q.right-sb.left,q.bottom-sb.top])}
  for(const f of fileLabs){const t=h('div',{cls:'tm-fl'},h('span',{cls:'mono'},f.file),h('span',{},'changed in both'));stage.append(t);
   const gaps=[];for(let g=f.y2-26;g>f.y1+10;g-=20)gaps.push(g);gaps.push((f.y1+f.y2)/2);let done=false;
   for(const one of[false,true]){t.classList.toggle('one',one);const w=t.offsetWidth,hh=t.offsetHeight;
    out:for(const g of gaps)for(const side of[1,-1]){const x0=side>0?f.x+10:f.x-10-w;if(x0<todayX0||x0+w>nowX-4||g-hh/2<axisH)continue;
     if(free(x0-4,g-hh/2-3,x0+w+4,g+hh/2+3)){D.at(t,x0,g);if(side<0)t.classList.add('lft');done=true;break out}}if(done)break}
   if(!done)t.remove();else{const q=t.getBoundingClientRect();obs.push([q.left-sb.left,q.top-sb.top,q.right-sb.left,q.bottom-sb.top])}}};
 return{stage,place,nowX,nameX,endX,Y,P,clock:c,strand,R,svg,gTop,gHair,todayX0,Hgt,axisH}};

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
