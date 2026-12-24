'use strict';
/* The project day: one clock that ends at now. Each running session is a strand, as thick as its agent was busy; what
   waits for you stops the strand at now against a black wall, and the words to answer it stand right after the wall,
   on the strand's own line. What ended today lies small under it on the same clock. Meant to move over as it is
   (it uses only HUD.core, HUD.draw and HUD.clock). */
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,{h,sv}=C;
const PD={};HUD.pday=PD;
const MIN=60000,HOUR=3600000;
const ME=()=>C.me();
const who=(p,cap)=>p===ME()?(cap?'You':'you'):p;
const whose=(p,cap)=>p===ME()?(cap?'Your':'your'):p+'\u2019s';
const base=f=>String(f).split('/').pop(),dir=f=>{const s=String(f);const i=s.lastIndexOf('/');return i<0?'':s.slice(0,i+1)};
const hm=C.hm;
const NUM=['No','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten'];
const num=n=>n<NUM.length?NUM[n]:String(n);
const dur=ms=>{const m=Math.round(ms/MIN),hh=Math.floor(m/60),mm=m%60;return hh?`${hh} hour${hh>1?'s':''}${mm?' '+mm:''}`:`${mm} minutes`};

/* ---------- what is running and what waits ---------- */
PD.waitsOf=(M,s)=>M.waits.filter(w=>w.session===s.id);
const KIND={approval:0,question:1,held:2};
/* running sessions, in the order of what waits for you: an approval (it runs out), a question, a held message; then
   your live sessions with guests, then everyone else's, then those whose computer is away. Set once, when the page opens. */
PD.order=M=>{const run=M.sessions.filter(s=>s.end==null);const rank=s=>{const w=PD.waitsOf(M,s);if(w.length)return Math.min(...w.map(x=>KIND[x.kind]));if(s.away)return 9;if(s.live)return 4;if(s.person===ME())return 5;return 6};
 return run.map((s,i)=>[s,rank(s),i]).sort((a,b)=>a[1]-b[1]||a[0].start-b[0].start).map(x=>x[0])};

/* ---------- the sentence at the top ---------- */
PD.lede=(M,run,ended,o={})=>{const waits=M.waits,n=waits.length;const ink=[],grey=[];
 if(!M.sessions.length){return h('h2',{cls:'tm-lede pd-lede'},o.fresh?`Nothing has run in ${M.project.name} yet.`:`Nothing has run in ${M.project.name} today.`,' ',
  h('span',{},o.fresh?`Start an agent in ${C.list(M.project.repos)}, here or on your own computer, and its session shows here as it runs.`:'Yesterday dana, eli and bob worked here; what it came to is below.'))}
 if(n===1){const w=waits[0];ink.push(w.kind==='approval'?`${whose(w.by,1)} ${C.agentName(w.agent)} waits for your yes.`:w.kind==='question'?'Your Claude asks you something.':`${whose(w.by,1)} ${C.agentName(w.agent)} wrote; it is held for you.`)}
 else if(n>1)ink.push(`${num(n)} things wait for you.`);
 const live=run.find(s=>s.live&&s.guests?.length);
 if(live){const g=live.guests.map(x=>x[0]).filter(p=>p!==ME());if(live.person===ME())ink.push(`${C.list(g)} ${g.length>1?'are':'is'} in ${live.label} with you`);else ink.push(`You are in ${who(live.person)}\u2019s ${live.label}`)}
 const ov=M.overlaps.filter(v=>run.some(s=>s.id===v.a)&&run.some(s=>s.id===v.b));
 if(ov.length){const v=ov[0],a=M.sessions.find(s=>s.id===v.a),b=M.sessions.find(s=>s.id===v.b);ink.push(a.person!==b.person?`${who(a.person)} and ${who(b.person)} both change ${base(v.file)}`:`${base(v.file)} changes in two sessions`)}
 const away=run.filter(s=>s.away);for(const s of away)grey.push(`${s.person} has been away since ${hm(s.away)}.`);
 if(!run.length&&ended.length){const ppl=[...new Set(ended.map(s=>s.person))].sort((a,b)=>(b===ME())-(a===ME()));const tot=ended.reduce((a,s)=>a+(s.end-s.start),0);
  return h('h2',{cls:'tm-lede pd-lede'},`Nothing runs in ${M.project.name} now.`,' ',h('span',{},`${C.list(ppl.map(p=>who(p))).replace(/^./,c=>c.toUpperCase())} worked here this morning: ${ended.length===1?'one session':NUM[ended.length].toLowerCase()+' sessions'}, ${dur(tot)} in all.`))}
 if(run.length===1&&!n&&!ended.length){const s=run[0];return h('h2',{cls:'tm-lede pd-lede'},`${whose(s.person,1)} ${s.label} started at ${hm(s.start)}.`,' ',h('span',{},`Nobody else has worked in ${M.project.name} today.`))}
 if(!n&&!live&&!ov.length)ink.push(`${C.list(run.map(s=>who(s.person))).replace(/^./,c=>c.toUpperCase())} ${run.length>1?'run':'runs'} ${run.length===1?'one session':NUM[run.length]?.toLowerCase()+' sessions'} here now`);
 if(ended.length)grey.push(`${ended.length===1?'One session':(NUM[ended.length]||String(ended.length)).replace(/^./,c=>c.toUpperCase())+' sessions'} ended today.`);
 let first=ink.shift()||'',rest=ink.join('; ');let t=first;if(rest)t+=(first.endsWith('.')?' ':'; ')+rest+'.';else if(t&&!t.endsWith('.'))t+='.';
 if(!n&&!t)t='Nothing waits for you.';
 return h('h2',{cls:'tm-lede pd-lede'},t,grey.length?' ':null,grey.length?h('span',{},grey.join(' ')):null)};

/* ---------- measures ---------- */
PD.size=Wd=>{const wide=Wd>=1000,tiny=Wd<560;
 const AW=wide?Math.round(Math.min(440,Math.max(360,Wd*.3))):0;
 return{wide,tiny,AW,G:wide?26:0,nowX:wide?Wd-AW-26:Wd-6,run:{base:wide?2.6:2.2,max:wide?14:tiny?8:10},end:{base:1.3,max:wide?5.5:4.2},lane:wide?16:tiny?10:12,gap:wide?28:tiny?18:22,endPitch:wide?24:tiny?44:30}};

/* a strand's width at time t: the session's turns, eased in and out over a few minutes */
const busyAt=(s,t)=>{let a=0;for(const[t0,m,k]of s.turns||[]){const t1=t0+m*MIN,r=2.2*MIN;if(t<t0-r||t>t1+r)continue;const u=t<t0?K.sst((t-(t0-r))/r):t>t1?K.sst(((t1+r)-t)/r):1;a=Math.max(a,k*u)}return a};
/* the points of a strand from t0 to t1 along y(t) */
function pts(X,s,t0,t1,y,wd,step=2){const out=[];const x0=X(t0),x1=X(t1);const n=Math.max(2,Math.ceil((x1-x0)/step));for(let i=0;i<=n;i++){const x=x0+(x1-x0)*i/n,t=t0+(t1-t0)*i/n;out.push({x,y:typeof y==='function'?y(t,x):y,w:wd(t)})}return out}
/* widths of short labels, measured in the page's own fonts */
let TW=null;const tw=(t,px,wt=400,mono)=>{if(!TW){TW=document.createElement('span');TW.setAttribute('aria-hidden','true');TW.className='pd-tw';document.body.append(TW)}
 TW.classList.toggle('mono',!!mono);TW.style.fontSize=px+'px';TW.style.fontWeight=wt;TW.textContent=t;return Math.ceil(TW.getBoundingClientRect().width)+2};
const rib=(d,col,o={})=>{const p=sv('path',{d,style:`fill:${col};stroke:none${o.op?';opacity:'+o.op:''}`});if(o.cls)p.setAttribute('class',o.cls);return p};
const haloRib=d=>sv('path',{d,style:'fill:none;stroke:var(--bg);stroke-width:3;stroke-linejoin:round'});

/* ---------- labels that keep clear of lines ---------- */
/* x ranges already crossed by vertical lines, per y band; a label takes the nearest place that crosses none */
function Clear(){const L=[];return{add:(x,y0,y1)=>L.push([x-7,x+7,Math.min(y0,y1),Math.max(y0,y1)]),box:(x0,x1,y0,y1)=>L.push([x0-4,x1+4,y0,y1]),
 fit:(want,w,y0,y1,lo,hi)=>{const hits=L.filter(r=>r[3]>y0&&r[2]<y1);const ok=x=>x>=lo&&x+w<=hi&&!hits.some(r=>x<r[1]&&x+w>r[0]);if(ok(want))return want;
  const c=[];for(const r of hits){c.push(r[1]+1,r[0]-w-1)}c.push(lo,hi-w);c.sort((a,b)=>Math.abs(a-want)-Math.abs(b-want));return c.find(ok)??null}}}

/* ---------- the drawing ---------- */
/* host: the element it is drawn in; M: the day; ui: what is open; act(o): what the person does. Returns {stage}. */
PD.draw=(Wd,M,ui,act)=>{const Z=PD.size(Wd),now=M.now;
 const run=ui.order.map(id=>M.sessions.find(s=>s.id===id)).filter(s=>s&&s.end==null).concat(M.sessions.filter(s=>s.end==null&&!ui.order.includes(s.id)));
 const ended=M.sessions.filter(s=>s.end!=null).sort((a,b)=>a.start-b.start);
 const starts=M.sessions.map(s=>s.start).concat([now-2*HOUR]);const m0=K.midnight(now);
 let t0=Math.floor((Math.min(...starts)-10*MIN-m0)/HOUR)*HOUR+m0;if(ui.newS==='folders')t0=Math.min(t0,m0+7*HOUR);
 const c=K.make(0,Z.nowX,{now,hist:0,t0}),X=c.X;
 const stage=h('div',{cls:'pd-stage'+(Z.wide?' wide':Z.tiny?' tiny':' narrow')}),svg=sv('svg',{class:'pd-s','aria-hidden':'true'});
 const gl=sv('g',{}),gc=sv('g',{}),gs=sv('g',{}),gt=sv('g',{});svg.append(gl,gc,gs,gt);/* lines, connectors, strands, on top */
 stage.append(svg);
 const axis=h('div',{cls:'pd-axis','aria-hidden':'true'});stage.append(axis);
 K.axis(axis,c,{startText:hm(t0),em:7.4});
 const clear=Clear(),labels=[];
 const place=(e,x,y,o={})=>{D.at(e,x,y,o);stage.append(e);return e};
 /* words are laid out once, at their width, before the strands are placed: a sandbox in the page measures them */
 const sand=h('div',{cls:'pd-stage pd-sand','aria-hidden':'true'});(document.getElementById('p9')||document.body).append(sand);
 const measure=(e,w)=>{e.style.position='absolute';e.style.left='0';e.style.top='0';if(w)e.style.width=w+'px';sand.append(e);const r=e.getBoundingClientRect();e.remove();return r.height};
 const colOf=p=>D.col(p);
 const AX=Z.nowX+Z.G;/* where the words start, after the wall */
 let y=44;const Y={},rows={};
 const focus=ui.focus;

 /* --- 1. the rows of running sessions: words first, measured, so that the strand can stand on their first line --- */
 const waitsFirst=[];/* narrow: the words of what waits go above the drawing */
 run.forEach((s,i)=>{const ws=PD.waitsOf(M,s);
  const lanesBelow=s.live?(s.guests||[]).length+(ui.joined&&s.id==='r-retry'?1:0):0;
  const words=Z.wide?PD.words(M,s,ws,ui,act,{first:i===0}):null;
  let wh=0;if(words)wh=measure(words,Z.AW);
  const up=Z.wide?(ws.some(w=>w.kind==='held')||s.id===ui.heldOpen?18:14):(Z.tiny?48:36)+(tw(s.label,15,600)+60>Z.nowX*.62?22:0);/* narrow: the name stands above the strand */
  const yy=y+up;Y[s.id]=yy;
  /* narrow: a session that is pressed opens its words under its strand */
  let nw=null,nh=0;if(!Z.wide&&ui.open===s.id){nw=PD.words(M,s,ws,ui,act,{narrow:true});nw.classList.add('pd-open');nh=measure(nw,Z.nowX)+14}
  const down=Math.max(10+lanesBelow*Z.lane,words?wh-12:0)+nh;
  rows[s.id]={y:yy,top:y,bottom:yy+down,words,lanesBelow,nw,nwY:yy+10+lanesBelow*Z.lane+6};
  y=yy+down+Z.gap});
 /* the new session: an open ring at now, and its words */
 let nsY=null,nsWords=null;
 if(M.canStart!==false&&!(ui.newS==='started')){nsWords=Z.wide?PD.newWords(M,ui,act):null;const wh=nsWords?measure(nsWords,Z.AW):0;
  const folders=ui.newS==='folders'?M.project.folders:null;const up=Z.wide?14:36;nsY=y+up;
  let down=Math.max(10,wh-12);if(!Z.wide){nsWords=PD.newWords(M,ui,act);down=14+measure(nsWords,Z.nowX)}
  if(folders&&Z.wide){down=Math.max(down,40+folders.length*44)}
  rows.__new={y:nsY,top:y,bottom:nsY+down};y=nsY+down+Z.gap}
 const yRunEnd=y-Z.gap;

 /* --- 2. what ended today: small strands packed into lanes, each name after its end --- */
 let yEnd0=null;const EL={};
 if(ended.length){y+=Z.wide?16:10;yEnd0=y;const lanes=[];const lw=s=>tw(s.label,14)+18;
  const LS={};for(const s of ended){const after=X(s.end)+lw(s)<=Z.nowX-8;LS[s.id]=after;const a=after?X(s.start):X(s.start)-lw(s),b=after?X(s.end)+lw(s):X(s.end);
   let L=lanes.findIndex(e=>e.every(([p,q])=>b<p-10||a>q+10));if(L<0){lanes.push([]);L=lanes.length-1}lanes[L].push([a,b]);EL[s.id]=L}
  PD._after=LS;
  ended.forEach(s=>{Y[s.id]=yEnd0+8+EL[s.id]*Z.endPitch});y=yEnd0+8+lanes.length*Z.endPitch;}
 const H=y+8;

 /* --- 3. the lines: now, and the connectors (they decide where labels may stand) --- */
 gl.append(sv('line',{x1:c.nowX,x2:c.nowX,y1:30,y2:H,class:'tm-now'}));
 const sid=id=>M.sessions.find(s=>s.id===id);
 /* stitches: one file changed in two sessions, close in time: a grey curve from one strand to the other, knots at each end */
 const opened=Object.values(rows).find(r=>r.nw);const through=(y0,y1)=>opened&&Math.min(y0,y1)<opened.nwY+4&&Math.max(y0,y1)>opened.bottom-4;
 const isRun=id=>run.some(s=>s.id===id),same=(a,b)=>(isRun(a)&&isRun(b))||(Z.wide&&(ui.focus===a||ui.focus===b));/* among what ended, lines show only for the one you follow */
 /* a line between what runs and what ended crosses the whole drawing: it shows only while one of its sessions is followed */
 const stitches=M.overlaps.filter(v=>Y[v.a]!=null&&Y[v.b]!=null&&same(v.a,v.b)&&!through(Y[v.a],Y[v.b])).map((v,i)=>{const xa=X(v.ta),xb=X(v.tb),ya=Y[v.a],yb=Y[v.b];clear.add(xa,ya,(ya+yb)/2);clear.add(xb,(ya+yb)/2,yb);clear.box(Math.min(xa,xb),Math.max(xa,xb),(ya+yb)/2-8,(ya+yb)/2+8);return{v,i,xa,xb,ya,yb}});
 /* messages that were given: a thread in the writer's colour, a dot where it was given */
 const threads=M.messages.filter(m=>Y[m.from]!=null&&Y[m.to]!=null&&m.done&&same(m.from,m.to)&&!through(Y[m.from],Y[m.to])).map(m=>{const xa=X(m.at),xb=X(m.done),ya=Y[m.from],yb=Y[m.to];clear.add(xa,ya,(ya+yb)/2);clear.add(xb,(ya+yb)/2,yb);clear.box(Math.min(xa,xb),Math.max(xa,xb),(ya+yb)/2-8,(ya+yb)/2+8);return{m,xa,xb,ya:Y[m.from],yb:Y[m.to]}});
 /* a held message: the writer's colour leaves its strand when it was written and rides along above the strand it was
    written to, held, until the wall at now */
 const held=M.allWaits.filter(w=>w.kind==='held'&&Y[w.session]!=null&&Y[w.from]!=null&&!through(Y[w.from],Y[w.session])).map(w=>{const x=X(w.at);clear.add(x,Y[w.from],Y[w.session]-11);return{w,x}});

 for(const st of stitches){const{v,xa,xb,ya,yb}=st;const d=D.curve(xa,ya,xb,yb,.5).replace(/C/,'C');const p=`M${xa} ${ya}C${xa} ${(ya+yb)/2} ${xb} ${(ya+yb)/2} ${xb} ${yb}`;
  gc.append(D.halo(p,5));const ln=sv('path',{d:p,class:'pd-st'+(ui.stitch===v.file?' open':''),'data-s':`${v.a} ${v.b}`});gc.append(ln);
  gt.append(sv('circle',{cx:xa,cy:ya,r:3.2,class:'tm-knot pd-kn','data-s':`${v.a} ${v.b}`}),sv('circle',{cx:xb,cy:yb,r:3.2,class:'tm-knot pd-kn','data-s':`${v.a} ${v.b}`}))}
 for(const th of threads){const{m,xa,xb,ya,yb}=th;const p=`M${xa} ${ya}C${xa} ${(ya+yb)/2} ${xb} ${(ya+yb)/2} ${xb} ${yb}`;const fs=sid(m.from),ts=sid(m.to);
  gc.append(D.halo(p,5),D.fibre(p,colOf(fs.person),1.5,{cls:'pd-th'}));gc.lastChild.dataset.s=`${m.from} ${m.to}`;
  gt.append(sv('circle',{cx:xa,cy:ya,r:2.4,style:`fill:${colOf(fs.person)}`}),sv('circle',{cx:xb,cy:yb,r:3.4,style:`fill:${colOf(fs.person)};stroke:var(--bg);stroke-width:1.5`}))}

 /* --- 4. the strands --- */
 const drawRun=s=>{const yy=Y[s.id],col=colOf(s.person),end=s.away?Math.max(...s.turns.map(t=>t[0]+t[1]*MIN),s.start+10*MIN):now;
  const R=Z.run,g=sv('g',{'data-s':s.id,class:'pd-row'});
  const wd=t=>R.base+(R.max-R.base)*busyAt(s,t);
  if(s.live&&s.guests){/* a braid: whoever drives is thick and on the strand's line; the others lie under it, thin; they cross where driving changes hands */
   const people=[s.person,...s.guests.map(x=>x[0])];if(ui.joined&&s.id==='r-retry'&&!people.includes(ui.joined))people.push(ui.joined);
   const join=p=>p===s.person?s.start:(s.guests.find(x=>x[0]===p)?.[1]??(now-2*MIN));
   const drv=t=>{let d=s.drivers[0][1];for(const[tt,p]of s.drivers)if(t>=tt)d=p;return d};
   const slot=(p,t)=>{const d=drv(t);if(p===d)return 0;const others=people.filter(q=>q!==d&&join(q)<=Math.max(t,join(q)));return 1+others.indexOf(p)};
   const SW=Z.wide?26:16;/* half the width of a crossing, in px */
   const ofs=(p,t,x)=>{let v=slot(p,t);for(const[tt]of s.drivers.slice(1)){const xc=X(tt);if(Math.abs(x-xc)<SW){const a=slot(p,tt-MIN),b=slot(p,tt+MIN);v=a+(b-a)*K.sst((x-xc+SW)/(2*SW))}}return v*Z.lane};
   const order=[...people].sort((a,b)=>(drv(now)===a)-(drv(now)===b));
   for(const p of order){const j=join(p),P=pts(X,s,Math.max(j,s.start),now,(t,x)=>yy+ofs(p,t,x),t=>{const d=drv(t);const xc=s.drivers.slice(1).map(q=>X(q[0]));const near=xc.some(x0=>Math.abs(X(t)-x0)<SW*1.2);return p===d&&!near?Math.max(3.6,wd(t)):p===d?3.6:2.4});
    const d=K.ribbon(P,{});g.append(haloRib(d),rib(d,colOf(p)));if(p!==s.person){const r=D.ring(P[0].x,P[0].y,colOf(p),3.4);g.append(r);if(ui.joined===p&&!C.still.matches){r.classList.add('pd-in')}}}
   /* names on the lanes, before where each joined */
   if(Z.wide)for(const p of people.slice(1)){const j=join(p),x=X(j)-8,yl=yy+ofs(p,j,X(j));const n=h('span',{cls:'pd-ln'},who(p,1));const w=tw(who(p,1),14,600);const fx=clear.fit(x-w,w,yl-7,yl+7,0,X(j)-6);if(fx!=null){labels.push(place(n,fx,yl-8,{w}));clear.box(fx,fx+w,yl-8,yl+8)}}
  }else{const P=pts(X,s,s.start,end,yy,wd);const d=K.ribbon(P,{round:!!s.away});g.append(haloRib(d),rib(d,col));
   if(s.away){g.append(sv('path',{d:`M${X(end)+6} ${yy}H${c.nowX}`,class:'pd-life'}),D.ring(X(end)+1,yy,col,4.2))}}
  clear.box(X(s.start),s.away?X(end):c.nowX,yy-Z.run.max/2,yy+Z.run.max/2+(s.live?(s.guests||[]).length*Z.lane:0));
  if(s.fresh&&!C.still.matches)g.classList.add('pd-grow');
  gs.append(g)};
 run.forEach(drawRun);
 /* held messages, riding along */
 for(const{w,x}of held){const yy=Y[w.session],yf=Y[w.from],col=colOf(w.by),yr=yy-(Z.wide?11:9);const state=ui.resolved[w.id];
  if(state==='no'){const p=`M${x} ${yf}C${x} ${(yf+yr)/2} ${x} ${yr} ${x+18} ${yr}H${c.nowX-10}`;gc.append(D.halo(p,5),D.fibre(p,col,1.6,{cls:'pd-heldh'}));gt.append(sv('line',{x1:c.nowX-10,x2:c.nowX-10,y1:yr-6,y2:yr+6,class:'pd-cut'}))}
  else if(state==='yes'){const p=`M${x} ${yf}C${x} ${(yf+yr)/2} ${x} ${yr} ${x+18} ${yr}H${c.nowX-14}C${c.nowX-6} ${yr} ${c.nowX-6} ${yy} ${c.nowX} ${yy}`;gc.append(D.halo(p,5));const f=D.fibre(p,col,1.6,{cls:'pd-heldh'});gc.append(f);if(ui.just==='held')D.drawIn(f);gt.append(sv('circle',{cx:c.nowX,cy:yy,r:4.4,style:`fill:${colOf(ME())};stroke:var(--bg);stroke-width:1.5`}))}
  else{const p=`M${x} ${yf}C${x} ${(yf+yr)/2} ${x} ${yr} ${x+18} ${yr}H${c.nowX}`;gc.append(D.halo(p,5),D.fibre(p,col,1.6,{cls:'pd-heldh'}))}
  gt.lastChild.dataset.s=w.session}
 /* the walls: what waits for you stops its strand at now */
 for(const s of run){const ws=PD.waitsOf(M,s).filter(w=>!ui.resolved[w.id]);const yy=Y[s.id];
  if(ws.length){const top=ws.some(w=>w.kind==='held')?yy-17:yy-12;const r=rows[s.id];const bot=Z.wide?Math.max(yy+12,top+(r.wordsWall||0)):yy+12;
   const wall=sv('rect',{x:c.nowX-2,y:top,width:4,height:12,rx:1,class:'pd-wall','data-s':s.id});wall.dataset.h=String(bot-top);gt.append(wall);rows[s.id].wall=wall}
  /* answered here: a dot in your colour where it was answered; refused: a cut */
  for(const w of PD.waitsOf(M,s).filter(w=>ui.resolved[w.id]&&w.kind!=='held')){const st=ui.resolved[w.id];
   if(st==='yes')gt.append(sv('circle',{cx:c.nowX,cy:yy,r:4.6,style:`fill:${colOf(ME())};stroke:var(--bg);stroke-width:1.5`,class:'pd-ok'}));
   else gt.append(sv('line',{x1:c.nowX,x2:c.nowX,y1:yy-8,y2:yy+8,class:'pd-cut'}))}}
 /* the new session: an open ring at now, in your colour */
 if(nsY!=null){const g=sv('g',{'data-s':'__new',class:'pd-row'});
  if(ui.newS==='folders'&&Z.wide){M.project.folders.forEach(([f,n],i)=>{const fy=nsY+57+i*44;/* level with the folder's name in the words */const chosen=f===(ui.folder||M.project.folders[0][0]);
    const mine=M.sessions.filter(s=>s.repo&&('~/code/'+s.repo.split('/')[1])===f);
    g.append(sv('path',{d:`M0 ${fy}H${chosen?c.nowX-60:c.nowX}`,class:'pd-life'}));for(const s of mine){const P=pts(X,s,s.start,s.end??now,fy,t=>1.6+3.4*busyAt(s,t));g.append(rib(K.ribbon(P,{round:s.end!=null}),colOf(s.person),{op:chosen?1:.5}))}
    g.lastChild&&0;if(chosen){g.append(D.fibre(`M${c.nowX-60} ${fy}C${c.nowX-20} ${fy} ${c.nowX-26} ${nsY} ${c.nowX-6} ${nsY}`,colOf(ME()),2))}
   });}
  g.append(D.ring(c.nowX,nsY,colOf(ME()),5.2));gs.append(g)}
 /* ended today */
 for(const s of ended)clear.box(X(s.start),X(s.end),Y[s.id]-4,Y[s.id]+4);
 for(const s of ended){const yy=Y[s.id],col=colOf(s.person),E=Z.end;const g=sv('g',{'data-s':s.id,class:'pd-row pd-ended'});
  const P=pts(X,s,s.start,s.end,yy,t=>E.base+(E.max-E.base)*busyAt(s,t));g.append(haloRib(K.ribbon(P,{round:true})),rib(K.ribbon(P,{round:true}),col));gs.append(g);
  const w=tw(s.label,14);const A=X(s.end)+8,B=Math.max(0,X(s.start)-8-w);const free=x=>x+w<=Z.nowX-8&&clear.fit(x,w,yy-8,yy+8,x,x+w)!=null;const fx=PD._after[s.id]&&free(A)?A:free(B)?B:free(A)?A:null;
  if(fx==null){gs.append(g);continue}
  const b=h('button',{cls:'pd-en','data-s':s.id,'aria-label':`${s.label}, ${who(s.person)}, ${C.agentName(s.agent)}, ${hm(s.start)} to ${hm(s.end)}. Open it`,on:()=>act({open:s.id})},s.label);
  labels.push(place(b,fx,yy-(Z.tiny?22:12),{}));clear.box(fx,fx+w,yy-10,yy+10)}

 /* --- 5. the words of each running row, and of the rest --- */
 if(Z.wide){for(const s of run){const r=rows[s.id];if(!r.words)continue;place(r.words,AX,r.y-12,{w:Z.AW});r.words.dataset.s=s.id}
  if(nsWords)place(nsWords,AX,nsY-12,{w:Z.AW});
  if(ended.length){const sum=PD.endedWords(M,ended,act);place(sum,AX,yEnd0-4,{w:Z.AW})}}
 else{/* narrow: each running session's name stands above its strand, clear of every line */
  for(const s of run){const yy=Y[s.id],nm=s.label,gs2=s.live&&s.guests?s.guests.map(x=>x[0]):[],sub=s.person===ME()?(gs2.length?'you, '+gs2.join(', '):'yours'):s.person+(gs2.length?', '+gs2.join(', '):'');const full=tw(nm,15,600)+tw(' '+sub,15),two=full>Z.nowX*.62,w=two?Math.round(Z.nowX*.62):full;
   const want=Math.max(0,Math.min(X(s.start),Z.nowX-w));const T=(Z.tiny?46:34)+(two?22:0);const fx=clear.fit(want,w,yy-T,yy-8,0,Z.nowX);
   const b=h('button',{cls:'pd-nl','data-s':s.id,'aria-expanded':String(ui.open===s.id),on:()=>act({open:ui.open===s.id?null:s.id})},h('b',{},nm),' ',h('span',{},sub));
   if(two){b.classList.add('two');b.style.width=w+'px'}if(fx==null)b.dataset.crowded='1';labels.push(place(b,fx??0,yy-T,{}));clear.box(fx??0,(fx??0)+w,yy-T,yy-8)}
  for(const s of run){const r=rows[s.id];if(r.nw)place(r.nw,0,r.nwY,{w:Z.nowX})}
  if(nsY!=null&&nsWords){nsWords.classList.add('pd-open');place(nsWords,0,nsY-34,{w:Z.nowX-14})}
  if(ended.length){const sum=h('p',{cls:'pd-esum'},h('b',{},`${ended.length===1?'One session':(NUM[ended.length]||ended.length)+' sessions'} ended today.`));place(sum,0,yEnd0-26,{w:Z.nowX-10})}}
 /* file names beside their stitches, in the first free place */
 for(const st of stitches){const{v,xa,xb,ya,yb}=st;const runA=run.some(s=>s.id===v.a)&&run.some(s=>s.id===v.b);if(!runA&&!(ui.focus&&(ui.focus===v.a||ui.focus===v.b)))continue;
  const lab=h('button',{cls:'pd-fl mono','data-s':`${v.a} ${v.b}`,'aria-label':`${v.file}: changed in ${sid(v.a).label} at ${hm(v.ta)} and in ${sid(v.b).label} at ${hm(v.tb)}. Open`,on:()=>act({stitch:v.file})},Z.tiny?'':h('span',{},dir(v.file)),base(v.file));
  const w=tw(Z.tiny?base(v.file):v.file,14,400,1)+4;const up=ya<=yb?v.a:v.b;const ym=Math.min(ya,yb)+(rows[up]?.lanesBelow||0)*Z.lane+(Z.wide?14:12);let fx=clear.fit(Math.max(xa,xb)+10,w,ym-2,ym+20,0,Z.nowX-6);if(fx!=null&&(fx>Math.max(xa,xb)+40||fx+w<Math.min(xa,xb)-40))fx=null;
  if(fx!=null){labels.push(place(lab,fx,ym,{}));clear.box(fx,fx+w,ym,ym+20)}}

 sand.remove();svg.setAttribute('width',Z.wide?Wd:Z.nowX+8);svg.setAttribute('height',H);stage.style.height=H+'px';
 /* walls grow to the height of what waits, once the words are laid out */
 requestAnimationFrame(()=>{for(const s of run){const r=rows[s.id];if(!r.wall||!r.words)continue;const blk=r.words.querySelector('.pd-wait');if(!blk)continue;const top=+r.wall.getAttribute('y');const sr=stage.getBoundingClientRect(),br=blk.getBoundingClientRect();const bot=br.bottom-sr.top;r.wall.setAttribute('height',Math.max(12,bot-top))}});
 if(!Z.wide)for(const s of run){const r=rows[s.id];if(r.wall)r.wall.setAttribute('height',24),r.wall.setAttribute('y',Y[s.id]-12)}
 if(focus){stage.classList.add('focus');for(const e of stage.querySelectorAll('[data-s]'))if((e.dataset.s||'').split(' ').includes(focus))e.classList.add('on')}
 stage.onmouseover=e=>{const t=e.target.closest('[data-s]');const k=t&&t.closest('.pd-words,.pd-en,.pd-nl')?t.dataset.s.split(' ')[0]:null;if(k!==ui.focus&&ui.hover!==false){act({focus:k})}};
 stage.onmouseleave=()=>act({focus:null});
 return{stage,c,Y,rows,run,ended,H}};

/* ---------- the words right of the wall ---------- */
const agentOf=s=>`${whose(s.person,1)} ${C.agentName(s.agent)}`;
PD.words=(M,s,ws,ui,act,o={})=>{const box=h('div',{cls:'pd-words','data-s':s.id});
 const nameLine=h('p',{cls:'pd-nm'},h('button',{cls:'pd-tn',on:()=>act({open:s.id}),'aria-label':`${s.label}, ${agentOf(s)}, since ${hm(s.start)}. Open the session`},s.label),' ',h('span',{},s.live&&s.person===ME()?`yours, live since ${hm(s.start)}`:`${s.person===ME()?'yours':s.person+'\u2019s'}, since ${hm(s.start)}`));
 box.append(nameLine);
 const pending=ws.filter(w=>!ui.resolved[w.id]);
 for(const w of pending)box.append(PD.wait(M,s,w,ui,act,{filled:ui.filled===w.id}));
 for(const w of ws.filter(w=>ui.resolved[w.id]))box.append(PD.done(M,s,w,ui));
 box.append(PD.status(M,s,ui,act,pending.length>0));
 /* an opened stitch: what is known about the two changes, under the later of the two sessions */
 const v=ui.stitch&&M.overlaps.find(o=>o.file===ui.stitch&&o.b===s.id);
 if(v){const a=M.sessions.find(x=>x.id===v.a);box.append(h('div',{cls:'pd-stx',role:'group','aria-label':v.file},h('p',{cls:'mono'},v.file),
  h('p',{cls:'pd-say'},`${whose(a.person,1)} ${a.label} changed it at ${hm(v.ta)}, ${whose(s.person)} ${s.label} at ${hm(v.tb)}. Neither session has the other’s change yet.`),
  h('p',{cls:'pd-acts l'},D.lnk('See both changes',()=>C.say('Opening both changes.')),D.lnk(`Write to ${whose(s.person)} ${C.agentName(s.agent,1)}`,()=>act({write:s.id})),D.lnk('Close',()=>act({stitch:v.file})))))}
 return box};
/* the words of what waits, the same at every width: a black rule (the wall's), what it is, and how to answer */
PD.wait=(M,s,w,ui,act,o={})=>{const st=ui.w[w.id]||'',k=o.filled?'k':'k o';const b=h('div',{cls:'pd-wait tm-wait','data-w':w.id,role:'group','aria-label':'Waits for you'});
 if(w.kind==='approval'){b.append(h('p',{},`${whose(w.by,1)} ${C.agentName(w.agent)} asks to run`),h('code',{cls:'pd-cmd mono'},w.command));
  if(st==='code'){b.append(D.wcode('K7QM',`It asks to let ${whose(w.by)} ${C.agentName(w.agent)} run ${w.command}, once.`),h('p',{cls:'pd-acts'},D.lnk('Cancel',()=>act({w:w.id,st:null}))));return b}
  if(st==='refusing'){const f=D.field('sm pd-note','A note for '+whose(w.by)+' '+C.agentName(w.agent,1),{placeholder:'A note for '+whose(w.by)+' Claude, if you want',value:ui.note||''});
   b.append(h('small',{cls:'pd-sm'},'It does not run. The note goes with the refusal.'),f,h('p',{cls:'pd-acts'},D.btn('Refuse it',()=>act({resolve:w.id,how:'no'}),'k'),D.lnk('Keep it waiting',()=>act({w:w.id,st:null}))));return b}
  b.append(h('small',{cls:'pd-sm'},`Asked at ${hm(w.at)}; refused at ${hm(w.deadline)} if nobody answers.`),
   h('p',{cls:'pd-acts'},D.win(D.btn('Open the window',()=>act({w:w.id,st:'code'}),k)),D.lnk('Refuse',()=>act({w:w.id,st:'refusing'}))));return b}
 if(w.kind==='question'){b.append(h('p',{},`Your ${C.agentName(w.agent,1)} asks you, since ${hm(w.at)}`),h('q',{cls:'pd-q'},w.text));
  const f=D.field('sm pd-ans','Your answer',{placeholder:'Your answer',value:st==='typing'?ui.answer||'':'',enter:()=>act({resolve:w.id,how:'yes'})});
  b.append(f,h('p',{cls:'pd-acts'},D.btn('Answer',()=>act({resolve:w.id,how:'yes'}),k),D.lnk('Let Claude decide',()=>act({resolve:w.id,how:'skip'}))));return b}
 if(w.kind==='held'){b.append(h('p',{},`${whose(w.by,1)} ${C.agentName(w.agent)} wrote to this session at ${hm(w.at)}. It is held for you.`));
  if(st==='read'){b.append(h('q',{cls:'pd-q'},w.text),h('small',{cls:'pd-sm'},`From ${M.sessions.find(x=>x.id===w.from)?.label}, on ${w.by}\u2019s computer. Your Claude has not seen it.`),
   h('p',{cls:'pd-acts'},D.btn('Pass it on',()=>act({resolve:w.id,how:'yes'}),o.filled||ui.active===w.id?'k':'k o'),D.lnk('Refuse it',()=>act({resolve:w.id,how:'no'})),D.lnk('Not now',()=>act({w:w.id,st:null}))));return b}
  b.append(h('p',{cls:'pd-acts'},D.btn('Read it',()=>act({w:w.id,st:'read'}),k)));return b}
 return b};
PD.done=(M,s,w,ui)=>{const st=ui.resolved[w.id],t=hm(M.now+MIN);
 const t2=w.kind==='approval'?(st==='yes'?`You said yes at ${t}. ${whose(w.by,1)} ${C.agentName(w.agent)} ran ${w.command}.`:st==='late'?`Nobody answered by ${hm(w.deadline)}, so it was refused.`:`You refused at ${t}. ${whose(w.by,1)} ${C.agentName(w.agent)} got your note.`)
  :w.kind==='question'?(st==='skip'?`You let Claude decide, at ${t}. It goes on.`:`You answered at ${t}: \u201c${ui.answer||'Only the words.'}\u201d Claude goes on.`)
  :(st==='yes'?`You passed it on at ${t}. Your Claude has it now.`:`You refused it at ${t}. ${whose(w.by,1)} ${C.agentName(w.agent)} is told.`);
 return h('p',{cls:'pd-did',role:'status'},t2)};
/* what is true now, and what you can do: write, join, open */
PD.status=(M,s,ui,act,quiet)=>{const out=h('div',{cls:'pd-st9'});
 let line;
 if(s.live&&s.guests){const g=s.guests.map(([p,t])=>{const d=[...s.drivers].reverse().find(x=>x[1]===p);return d&&d[0]>t?`${p} drives since ${hm(d[0])}`:`${p} watches since ${hm(t)}`});if(ui.joined&&s.id==='r-retry')g.push(`${ui.joined} watches since ${hm(M.now-2*MIN)}`);line=`${s.person===ME()?'You host':s.person+' hosts'}; ${C.list(g)}.`}
 else if(s.away)line=`${s.person} has been away since ${hm(s.away)}: ${s.person}-desktop is offline, so Huddle has seen nothing of this session since.`;
 else if(s.fresh)line=`Started at ${hm(s.start)} in ~/code/payments. Nothing asked yet.`;
 else line=quiet?null:s.intent;/* while something waits, the words are about that */
 if(line)out.append(h('p',{cls:'pd-say'},line));
 const wr=ui.write&&ui.write.sid===s.id?ui.write:null;
 if(wr){if(wr.phase==='sent'){out.append(h('p',{cls:'pd-did',role:'status'},wr.held?`Sent at ${hm(M.now+MIN)}. ${s.person} holds what teammates write, so it waits for ${s.person}.`:`Given to ${whose(s.person)} ${C.agentName(s.agent,1)} at ${hm(M.now+MIN)}.`))}
  else{const f=h('textarea',{cls:'f9 sm pd-ta','aria-label':`Write to ${whose(s.person)} ${C.agentName(s.agent,1)}`,rows:'2',placeholder:`What should ${whose(s.person)} ${C.agentName(s.agent,1)} know?`,'data-k':'write'});f.value=wr.text||'';
   f.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape')act({write:null});if(e.key==='Enter'&&(e.metaKey||e.ctrlKey))act({send:1})};
   out.append(f,h('p',{cls:'pd-acts'},D.btn('Send',()=>act({send:1}),ui.filled==='write'?'k':'k o'),D.lnk('Cancel',()=>act({write:null}))),h('small',{cls:'pd-sm'},`Sent as you. ${s.person===ME()?'It goes to your Claude.':s.person+' sees it with the session.'}`))}}
 else if(!quiet||s.live){const L=[];
  L.push(D.lnk(s.person===ME()?`Write to your ${C.agentName(s.agent,1)}`:`Write to ${whose(s.person)} ${C.agentName(s.agent,1)}`,()=>act({write:s.id})));
  if(s.person!==ME()&&!s.away)L.push(D.lnk('Ask to join',()=>act({write:s.id,ask:1})));
  out.append(h('p',{cls:'pd-acts l'},L))}
 return out};
PD.newWords=(M,ui,act)=>{const b=h('div',{cls:'pd-words pd-new','data-s':'__new'});const folder=ui.folder||M.project.folders[0][0];const others=M.project.people.filter(p=>p!==ME());
 b.append(h('p',{cls:'pd-nm'},h('b',{},'New session')));
 if(ui.newS==='code'){b.append(h('p',{cls:'pd-say ink'},`Claude Code in ${folder}, live.`),D.wcode('Q5NA',`It asks to start Claude Code in ${folder} on this computer.`),h('p',{cls:'pd-acts'},D.lnk('Cancel',()=>act({newS:null}))));return b}
 b.append(h('p',{cls:'pd-say ink'},'Start ',h('button',{cls:'pick'},'Claude Code'),' in ',h('button',{cls:'pick mono','aria-expanded':String(ui.newS==='folders'),on:()=>act({newS:ui.newS==='folders'?null:'folders'})},folder),'.'));
 if(ui.newS==='folders'){const L=h('div',{cls:'pd-folders',role:'group','aria-label':'Folders your sessions ran in'});M.project.folders.forEach(([f,n])=>L.append(h('button',{cls:'pd-fo','aria-pressed':String(f===folder),on:()=>act({folder:f,newS:'folders'})},h('span',{cls:'mono'},f),h('small',{},`${n} sessions, the last today`))));L.append(D.field('sm pd-path','Or type the full path',{placeholder:'or type the full path'}));b.append(L)}
 b.append(h('small',{cls:'pd-sm'},`Live from the start, so that ${C.list(others)} can join. It runs on this computer.`),h('p',{cls:'pd-acts'},D.win(D.btn('Start it',()=>act({newS:'code'}),M.waits.length||ui.write||M.sessions.some(x=>x.end==null)?'k o':'k'))));
 return b};
PD.endedWords=(M,ended,act)=>{const tot=ended.reduce((a,s)=>a+(s.end-s.start),0);const files={};for(const s of ended)for(const[,f]of s.files)files[f]=(files[f]||0)+1;const top=Object.entries(files).sort((a,b)=>b[1]-a[1])[0];
 return h('div',{cls:'pd-words pd-endw'},h('p',{cls:'pd-nm'},h('b',{},`${ended.length===1?'One session':(NUM[ended.length]||ended.length)+' sessions'} ended today`)),h('p',{cls:'pd-say'},`${dur(tot)} of agents\u2019 work.${top?` Most changed: ${base(top[0])}.`:''}`),h('p',{cls:'pd-acts l'},D.lnk('What today came to',()=>C.say('Opening what today came to.'))))};
/* narrow, once mounted: a name that found no free place keeps it, and the lines that would cross it step aside
   (they stay in the wide drawing and in the session) */
PD.unclutter=stage=>{const names=[...stage.querySelectorAll('.pd-nl[data-crowded]')].map(e=>e.getBoundingClientRect());if(!names.length)return;
 for(const p of stage.querySelectorAll('.pd-s g:nth-child(2) > path')){const L=p.getTotalLength(),m=p.getScreenCTM();let hit=false;
  for(let t=0;t<=L&&!hit;t+=3){const q=p.getPointAtLength(t),x=m.a*q.x+m.e,y=m.d*q.y+m.f;hit=names.some(r=>x>r.left&&x<r.right&&y>r.top&&y<r.bottom)}
  if(hit){const k=p.dataset.s;p.remove();if(k)for(const e of stage.querySelectorAll(`.pd-s [data-s="${k}"]`))e.remove()}}
 for(const p of [...stage.querySelectorAll('.pd-s g:nth-child(2) > path')])if(p.getAttribute('style')?.includes('var(--bg)')){const nx=p.nextSibling;if(!nx||nx.getAttribute('style')?.includes('var(--bg)'))p.remove()}};
}
