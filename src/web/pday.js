'use strict';
/* The project day: one clock that ends at now. Each running session is a strand, as thick as its agent was busy; what
   waits for you stops the strand at now against a black wall, and the words to answer it stand right after the wall,
   on the strand's own line. What ended today lies small under it on the same clock. Meant to move over as it is
   (it uses only HUD.core, HUD.draw and HUD.clock). PD.screen at the end feeds it what Huddle on this computer says. */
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
/* what waited for you in a session: still waiting, or done here while the page is open (its words say what you did) */
PD.waitsOf=(M,s)=>M.allWaits.filter(w=>w.session===s.id);
const KIND={approval:0,question:1,held:2};
/* running sessions, in the order of what waits for you: an approval (it runs out), a question, a held message; then
   your live sessions with guests, then everyone else's, then those whose computer is away. Set once, when the page opens. */
PD.order=M=>{const run=M.sessions.filter(s=>s.end==null);const rank=s=>{const w=M.waits.filter(x=>x.session===s.id);if(w.length)return Math.min(...w.map(x=>KIND[x.kind]));if(s.away)return 9;if(s.live)return 4;if(s.person===ME())return 5;return 6};
 return run.map((s,i)=>[s,rank(s),i]).sort((a,b)=>a[1]-b[1]||a[0].start-b[0].start).map(x=>x[0])};

/* ---------- the sentence at the top ---------- */
PD.lede=(M,run,ended,o={})=>{const waits=M.waits,n=waits.length;const ink=[],grey=[];
 if(!M.sessions.length){return h('h2',{cls:'tm-lede pd-lede'},o.fresh?`Nothing has run in ${M.project.name} yet.`:`Nothing has run in ${M.project.name} today.`,' ',
  h('span',{},o.fresh?`Start an agent in ${C.list(M.project.repos)}, here or on your own computer, and its session shows here as it runs.`:o.yest?`Yesterday ${C.list(o.yest.map(p=>who(p)))} worked here; what it came to is below.`:'Start a session below; it shows here as it runs.'))}
 if(n===1){const w=waits[0];ink.push(w.kind==='approval'?`${whose(w.by,1)} ${C.agentName(w.agent)} waits for your yes.`:w.kind==='question'?'Your Claude asks you something.':`${whose(w.by,1)} ${C.agentName(w.agent)} wrote; it is held for you.`)}
 else if(n>1)ink.push(`${num(n)} things wait for you.`);
 const live=run.find(s=>s.live&&s.guests?.some(x=>x[2]==null));
 if(live){const g=live.guests.filter(x=>x[2]==null).map(x=>x[0]).filter(p=>p!==ME());if(live.person===ME())ink.push(`${C.list(g)} ${g.length>1?'are':'is'} in ${live.label} with you`);else ink.push(`You are in ${who(live.person)}\u2019s ${live.label}`)}
 const ov=M.overlaps.filter(v=>run.some(s=>s.id===v.a)&&run.some(s=>s.id===v.b));
 if(ov.length){const v=ov[0],a=M.sessions.find(s=>s.id===v.a),b=M.sessions.find(s=>s.id===v.b);ink.push(a.person!==b.person?`${who(a.person)} and ${who(b.person)} both change ${base(v.file)}`:`${base(v.file)} changes in two sessions`)}
 const away=run.filter(s=>s.away);for(const s of away)grey.push(`${s.person} has been away since ${hm(s.away)}.`);
 if(!run.length&&ended.length){const ppl=[...new Set(ended.map(s=>s.person))].sort((a,b)=>(b===ME())-(a===ME()));const tot=ended.reduce((a,s)=>a+(s.end-s.start),0);
  return h('h2',{cls:'tm-lede pd-lede'},`Nothing runs in ${M.project.name} now.`,' ',h('span',{},`${C.list(ppl.map(p=>who(p))).replace(/^./,c=>c.toUpperCase())} worked here today: ${ended.length===1?'one session':num(ended.length).toLowerCase()+' sessions'}, ${dur(tot)} in all.`))}
 if(run.length===1&&!n&&!ended.length){const s=run[0];return h('h2',{cls:'tm-lede pd-lede'},`${whose(s.person,1)} ${s.label} started at ${hm(s.start)}.`,' ',h('span',{},`Nobody else has worked in ${M.project.name} today.`))}
 if(!n&&!live&&!ov.length)ink.push(`${C.list(run.map(s=>who(s.person))).replace(/^./,c=>c.toUpperCase())} ${run.length>1?'run':'runs'} ${run.length===1?'one session':num(run.length).toLowerCase()+' sessions'} here now`);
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
 const sand=h('div',{cls:'pd-stage pd-sand','aria-hidden':'true'});(document.getElementById('proj')||document.body).append(sand);
 const measure=(e,w)=>{e.style.position='absolute';e.style.left='0';e.style.top='0';if(w)e.style.width=w+'px';sand.append(e);const r=e.getBoundingClientRect();e.remove();return r.height};
 const colOf=p=>D.col(p);
 const AX=Z.nowX+Z.G;/* where the words start, after the wall */
 let y=44;const Y={},rows={};
 const focus=ui.focus;

 /* --- 1. the rows of running sessions: words first, measured, so that the strand can stand on their first line --- */
 const waitsFirst=[];/* narrow: the words of what waits go above the drawing */
 run.forEach((s,i)=>{const ws=PD.waitsOf(M,s);
  const lanesBelow=s.live?(s.guests||[]).length:0;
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
   const people=[s.person,...s.guests.map(x=>x[0])];const left=p=>s.guests.find(x=>x[0]===p)?.[2]??now;
   const join=p=>p===s.person?s.start:(s.guests.find(x=>x[0]===p)?.[1]??(now-2*MIN));
   const drv=t=>{let d=s.drivers[0]?.[1]??s.person;for(const[tt,p]of s.drivers)if(t>=tt)d=p;return d};
   const slot=(p,t)=>{const d=drv(t);if(p===d)return 0;const others=people.filter(q=>q!==d&&join(q)<=Math.max(t,join(q)));return 1+others.indexOf(p)};
   const SW=Z.wide?26:16;/* half the width of a crossing, in px */
   const ofs=(p,t,x)=>{let v=slot(p,t);for(const[tt]of s.drivers.slice(1)){const xc=X(tt);if(Math.abs(x-xc)<SW){const a=slot(p,tt-MIN),b=slot(p,tt+MIN);v=a+(b-a)*K.sst((x-xc+SW)/(2*SW))}}return v*Z.lane};
   const order=[...people].sort((a,b)=>(drv(now)===a)-(drv(now)===b));
   for(const p of order){const j=join(p),P=pts(X,s,Math.max(j,s.start),p===s.person?now:Math.max(j+MIN,left(p)),(t,x)=>yy+ofs(p,t,x),t=>{const d=drv(t);const xc=s.drivers.slice(1).map(q=>X(q[0]));const near=xc.some(x0=>Math.abs(X(t)-x0)<SW*1.2);return p===d&&!near?Math.max(3.6,wd(t)):p===d?3.6:2.4});
    const d=K.ribbon(P,{round:p!==s.person&&left(p)<now});g.append(haloRib(d),rib(d,colOf(p)));if(p!==s.person){const r=D.ring(P[0].x,P[0].y,colOf(p),3.4);g.append(r);if(ui.joined?.has(s.id+' '+p)&&!C.still.matches){r.classList.add('pd-in')}}}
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
  else if(state==='yes'){const p=`M${x} ${yf}C${x} ${(yf+yr)/2} ${x} ${yr} ${x+18} ${yr}H${c.nowX-14}C${c.nowX-6} ${yr} ${c.nowX-6} ${yy} ${c.nowX} ${yy}`;gc.append(D.halo(p,5));const f=D.fibre(p,col,1.6,{cls:'pd-heldh'});gc.append(f);if(ui.just===w.id)D.drawIn(f);gt.append(sv('circle',{cx:c.nowX,cy:yy,r:4.4,style:`fill:${colOf(ME())};stroke:var(--bg);stroke-width:1.5`}))}
  else{const p=`M${x} ${yf}C${x} ${(yf+yr)/2} ${x} ${yr} ${x+18} ${yr}H${c.nowX}`;gc.append(D.halo(p,5),D.fibre(p,col,1.6,{cls:'pd-heldh'}))}
  gc.lastChild.dataset.s=w.session}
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
  if(ui.newS==='folders'&&Z.wide){M.project.folders.forEach(([f,n,starts],i)=>{const fy=nsY+57+i*44;/* level with the folder's name in the words */const chosen=f===(ui.folder||M.project.folders[0][0]);
    /* only your own sessions, the ones that ran in that folder on this computer */
    const mine=M.sessions.filter(s=>s.person===ME()&&(starts||[]).some(t=>Math.abs(t-s.start)<90000));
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
   const b=h('button',{cls:'pd-nl','data-s':s.id,'aria-expanded':String(ui.open===s.id),on:()=>act({expand:ui.open===s.id?null:s.id})},h('b',{},nm),' ',h('span',{},sub));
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
  h('p',{cls:'pd-say'},`${whose(a.person,1)} ${a.label} changed it at ${hm(v.ta)}, ${whose(s.person)} ${s.label} at ${hm(v.tb)}.${a.end==null&&s.end==null?' Both still run.':''}`),
  h('p',{cls:'pd-acts l'},s.person===ME()?null:D.lnk(`Write to ${whose(s.person)} ${C.agentName(s.agent,1)}`,()=>act({write:s.id})),D.lnk('Close',()=>act({stitch:v.file})))))}
 return box};
/* narrow, once mounted: a name that found no free place keeps it, and the lines that would cross it step aside
   (they stay in the wide drawing and in the session) */
PD.unclutter=stage=>{const names=[...stage.querySelectorAll('.pd-nl[data-crowded]')].map(e=>e.getBoundingClientRect());if(!names.length)return;
 for(const p of stage.querySelectorAll('.pd-s g:nth-child(2) > path')){const L=p.getTotalLength(),m=p.getScreenCTM();let hit=false;
  for(let t=0;t<=L&&!hit;t+=3){const q=p.getPointAtLength(t),x=m.a*q.x+m.e,y=m.d*q.y+m.f;hit=names.some(r=>x>r.left&&x<r.right&&y>r.top&&y<r.bottom)}
  if(hit){const k=p.dataset.s;p.remove();if(k)for(const e of stage.querySelectorAll(`.pd-s [data-s="${k}"]`))e.remove()}}
 for(const p of [...stage.querySelectorAll('.pd-s g:nth-child(2) > path')])if(p.getAttribute('style')?.includes('var(--bg)')){const nx=p.nextSibling;if(!nx||nx.getAttribute('style')?.includes('var(--bg)'))p.remove()}};

/* ---------- the words of what waits, the same at every width: a black rule (the wall's), what it is, and how to answer ---------- */
const askWord=w=>!w.tool||w.tool==='Bash'||/shell|exec|command/i.test(w.tool)?'to run':`to use ${w.tool}`;
PD.wait=(M,s,w,ui,act,o={})=>{const st=ui.w[w.id]||'',k=o.filled?'k':'k o';const b=h('div',{cls:'pd-wait tm-wait','data-w':w.id,role:'group','aria-label':'Waits for you'});
 const ag=C.agentName(w.agent),ag1=C.agentName(w.agent,1);
 if(w.kind==='approval'){const cd=D.code('approval:'+w.id);
  b.append(h('p',{},`${whose(w.by,1)} ${ag} asks ${askWord(w)}`),h('code',{cls:'pd-cmd mono'},C.marked(w.command)));
  if(cd){b.append(D.wcode(cd.code,`It asks to let ${whose(w.by)} ${ag} ${askWord(w).replace(/^to /,'')} this, once.${cd.said?' '+cd.said:''}`),h('p',{cls:'pd-acts'},D.lnk('Hide the code',()=>act({hide:'approval:'+w.id}))));return b}
  if(st==='refusing'){const f=D.field('sm pd-note','A note for '+whose(w.by)+' '+ag1,{placeholder:`A note for ${whose(w.by)} ${ag1}, if you want`,value:ui.note[w.id]||'',input:v=>{ui.note[w.id]=v},enter:()=>act({refuse:w.id}),max:2000});f.dataset.k='note:'+w.id;
   b.append(h('small',{cls:'pd-sm'},'It does not run. The note goes with the refusal.'),f,h('p',{cls:'pd-acts'},D.btn('Refuse it',()=>act({refuse:w.id}),'k'),D.lnk('Keep it waiting',()=>act({w:w.id,st:null}))));return b}
  b.append(h('small',{cls:'pd-sm'},w.deadline?`Asked at ${hm(w.at)}; refused at ${hm(w.deadline)} if nobody answers.`:`Asked at ${hm(w.at)}.`),
   h('p',{cls:'pd-acts'},D.win(D.btn('Open the window',()=>act({approve:w.id}),k)),D.lnk('Refuse',()=>act({w:w.id,st:'refusing'}))));return b}
 if(w.kind==='question'){const cd=D.code('ask:'+w.id);b.append(h('p',{},`Your ${ag1} asks you, since ${hm(w.at)}`),h('q',{cls:'pd-q'},C.marked(w.text)));
  if(cd){b.append(D.wcode(cd.code,ui.answer[w.id]?.trim()?`It sends your answer: \u201c${ui.answer[w.id].trim()}\u201d`:`It lets ${ag1} decide.`),h('p',{cls:'pd-acts'},D.lnk('Hide the code',()=>act({hide:'ask:'+w.id}))));return b}
  const f=D.field('sm pd-ans','Your answer',{placeholder:'Your answer',value:ui.answer[w.id]||'',input:v=>{ui.answer[w.id]=v},enter:()=>act({answer:w.id}),max:2000});f.dataset.k='ans:'+w.id;
  b.append(f,h('p',{cls:'pd-acts'},D.win(D.btn('Answer',()=>act({answer:w.id}),k)),D.lnk(`Let ${ag1} decide`,()=>act({answer:w.id,skip:1}))));return b}
 if(w.kind==='held'){const cd=D.code('held:'+w.id);
  b.append(h('p',{},w.byPerson?`${w.by} wrote to your ${C.agentName(s.agent,1)} at ${hm(w.at)}. It is held for you.`:`${whose(w.by,1)} ${ag} wrote to this session at ${hm(w.at)}. It is held for you.`));
  if(cd){b.append(h('q',{cls:'pd-q'},C.marked(w.text)),D.wcode(cd.code,`It passes this on to your ${C.agentName(s.agent,1)}.`),h('p',{cls:'pd-acts'},D.lnk('Hide the code',()=>act({hide:'held:'+w.id}))));return b}
  if(st==='read'){const fs=M.sessions.find(x=>x.id===w.from);b.append(h('q',{cls:'pd-q'},C.marked(w.text)),h('small',{cls:'pd-sm'},`${fs?`From ${fs.label}, on`:'From'} ${w.by}\u2019s computer. Your ${C.agentName(s.agent,1)} has not seen it.`),
   h('p',{cls:'pd-acts'},D.win(D.btn('Pass it on',()=>act({held:w.id,pass:true}),k)),D.lnk('Refuse it',()=>act({held:w.id,pass:false})),D.lnk('Not now',()=>act({w:w.id,st:null}))));return b}
  b.append(h('p',{cls:'pd-acts'},D.btn('Read it',()=>act({w:w.id,st:'read'}),k)));return b}
 if(w.kind==='permission'){b.append(h('p',{},`Your ${ag} asks ${askWord(w)}`),h('code',{cls:'pd-cmd mono'},C.marked(w.command)),h('small',{cls:'pd-sm'},`Since ${hm(w.at)}. You answer it in the session, where all of it shows.`),h('p',{cls:'pd-acts'},D.btn('Open the session',()=>act({open:s.id,go:1}),k)));return b}
 if(w.kind==='suggestion'){b.append(h('p',{},`${w.by} suggests, since ${hm(w.at)}`),h('q',{cls:'pd-q'},C.marked(w.text)),h('p',{cls:'pd-acts'},D.btn('Open the session',()=>act({open:s.id,go:1}),k)));return b}
 b.append(h('p',{},`${w.by} asks you`),h('q',{cls:'pd-q'},C.marked(w.text)));return b};
/* what was done about it, in place of the buttons */
PD.done=(M,s,w,ui)=>{const d=ui.done[w.id],t=hm(d.at),ag=C.agentName(w.agent),ag1=C.agentName(w.agent,1);let t2;
 if(w.kind==='approval')t2=d.how==='yes'?`You said yes at ${t}. ${whose(w.by,1)} ${ag} may run it now.`:d.how==='late'?`Nobody answered by ${hm(w.deadline||d.at)}, so it was refused.`:d.how==='no'?`You refused at ${t}. ${whose(w.by,1)} ${ag} got ${d.text?'your note':'your no'}.`:d.how==='else'?`It was answered elsewhere, by ${t}.`:d.text||`The window said no at ${t}.`;
 else if(w.kind==='question')t2=d.how==='skip'?`You let ${ag1} decide, at ${t}. It goes on.`:d.how==='yes'?`You answered at ${t}: \u201c${d.text}\u201d ${ag1} goes on.`:d.how==='else'?`It was answered elsewhere, by ${t}.`:d.text||'It was not answered.';
 else if(w.kind==='held')t2=d.how==='yes'?`You passed it on at ${t}. Your ${C.agentName(s.agent,1)} has it now.`:d.how==='no'?`You refused it at ${t}. ${w.byPerson?w.by:whose(w.by,1)+' '+ag} is told.`:d.how==='else'?`It was passed on or refused elsewhere, by ${t}.`:d.text||'';
 else t2=`Answered by ${t}.`;
 return h('p',{cls:'pd-did',role:'status'},t2)};
/* what is true now, and what you can do: write, join, open */
PD.status=(M,s,ui,act,quiet)=>{const out=h('div',{cls:'pd-st9'});
 let line;
 if(s.live&&s.guests?.length){const g=s.guests.map(([p,t,l])=>{if(l!=null&&l<M.now)return`${who(p)} left at ${hm(l)}`;const d=[...s.drivers].reverse().find(x=>x[1]===p);return d&&d[0]>=t?`${who(p)} ${p===ME()?'drive':'drives'} since ${hm(d[0])}`:`${who(p)} ${p===ME()?'watch':'watches'} since ${hm(t)}`});line=`${s.person===ME()?'You host':s.person+' hosts'}; ${C.list(g)}.`}
 else if(s.away)line=`${s.person} has been away since ${hm(s.away)}: ${s.machine||s.person+'\u2019s computer'} is offline, so Huddle has seen nothing of this session since.`;
 else if(s.fresh)line=`Started at ${hm(s.start)}. Nothing asked yet.`;
 else line=quiet?null:s.intent;/* while something waits, the words are about that */
 if(line)out.append(h('p',{cls:'pd-say'},C.marked(line)));
 if(s.notIn&&ui.said1===s.id)out.append(h('p',{cls:'pd-say'},'You are not in this session. Huddle shows only when it ran and what it changed.'));
 if(s.ready)out.append(s.ready);
 const wr=ui.write&&ui.write.sid===s.id?ui.write:null,to=whose(s.person)+' '+C.agentName(s.agent,1);
 if(wr){if(wr.phase==='sent'){out.append(h('p',{cls:'pd-did',role:'status'},wr.said))}
  else{const f=h('textarea',{cls:'f9 sm pd-ta','aria-label':`Write to ${to}`,rows:'2',maxlength:'20000',placeholder:`What should ${to} know?`,'data-k':'write'});f.value=wr.text||'';f.oninput=()=>{wr.text=f.value};
   f.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape')act({write:null});if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();act({send:1})}};
   out.append(f,h('p',{cls:'pd-acts'},D.btn(wr.phase==='sending'?'Sending\u2026':'Send',()=>act({send:1}),ui.filled==='write'?'k':'k o'),D.lnk('Cancel',()=>act({write:null}))),wr.error?h('p',{cls:'pd-did no9',role:'alert'},wr.error):h('small',{cls:'pd-sm'},`Sent as you. ${s.person===ME()?`It goes to your ${C.agentName(s.agent,1)}.`:s.person+' sees it with the session.'}`))}}
 else if(!quiet||s.live){const L=[];
  if(s.addr&&!s.notWrite)L.push(D.lnk(s.person===ME()?`Write to your ${C.agentName(s.agent,1)}`:`Write to ${to}`,()=>act({write:s.id})));
  if(s.canJoin)L.push(D.lnk('Join',()=>act({join:s.id})));else if(s.canAsk)L.push(D.lnk('Ask to join',()=>act({write:s.id,ask:1})));
  if(s.talk)L.push(D.lnk(ui.talk===s.id?'Close the messages':C.plural(s.talk,'message'),()=>act({talk:s.id}),{'aria-expanded':String(ui.talk===s.id)}));
  if(L.length)out.append(h('p',{cls:'pd-acts l'},L))}
 if(ui.talk===s.id)out.append(PD.talk(M,s));
 return out};
/* the messages of a session of yours, in place: who wrote, when, what came of it */
PD.talk=(M,s)=>{const L=(C.msgs?.()||[]).filter(m=>m.fs===s.id||m.ts===s.id).slice(-8);const box=h('ol',{cls:'pd-talk','aria-label':`Messages with ${s.label}`});
 for(const m of L){const li=h('li',{},h('small',{},h('b',{},m.fromHost===ME()?'You':m.fromHost),`, ${hm(m.at)}`),h('p',{},C.marked(m.text)),h('small',{},({answered:'Answered',given:'Given to the agent',waiting:'Waits',held:m.dir==='sent'?`Held by ${m.toHost}`:'Held for you',going:'On its way',refused:'Refused',expired:'Not delivered in time'})[m.st]||''));li.style.setProperty('--by',D.col(m.fromHost));box.append(li)}
 return box};
PD.newWords=(M,ui,act)=>{const b=h('div',{cls:'pd-words pd-new','data-s':'__new'});const F=M.project.folders,folder=ui.folder||F[0]?.[0]||null;const others=M.project.people.filter(p=>p!==ME());const cd=D.code('new:'+M.project.name);
 b.append(h('p',{cls:'pd-nm'},h('b',{},'New session')));
 if(cd){b.append(h('p',{cls:'pd-say ink'},`Claude Code in `,h('span',{cls:'mono'},folder||''),', live.'),D.wcode(cd.code,'It shows the folder and who may join. Nothing has started yet.'),h('p',{cls:'pd-acts'},D.lnk('Hide the code',()=>act({hide:'new:'+M.project.name}))));return b}
 b.append(h('p',{cls:'pd-say ink'},'Start ',h('b',{},'Claude Code'),' in ',h('button',{cls:'pick mono','aria-expanded':String(ui.newS==='folders'),on:()=>act({newS:ui.newS==='folders'?null:'folders'})},folder||'a folder'),'.'));
 if(ui.newS==='folders'){const L=h('div',{cls:'pd-folders',role:'group','aria-label':'Folders your sessions ran in'});
  F.forEach(([f,n,,repo,last])=>L.append(h('button',{cls:'pd-fo','aria-pressed':String(f===folder),on:()=>act({folder:f,newS:'folders'})},h('span',{cls:'mono'},f),h('small',{},`${repo?repo+'. ':''}${C.plural(n,'session')}${last?`, the last ${D.when(last)}`:''}`))));
  if(!F.length)L.append(h('small',{cls:'pd-sm'},M.project.foldersRead?`None of your sessions ran in a repository of ${M.project.name} yet. Type the folder.`:'Reading the folders\u2026'));
  L.append(D.field('sm pd-path mono','Or type the full path',{placeholder:'or type the full path',value:ui.typed,input:v=>{ui.typed=v},enter:()=>{if(ui.typed.trim())act({folder:ui.typed.trim(),newS:null})},max:4096}));b.append(L)}
 b.append(h('small',{cls:'pd-sm'},`Live from the start${others.length?`, so that ${C.list(others)} can join`:''}. It runs on this computer.`),h('p',{cls:'pd-acts'},D.win(D.btn('Start it',()=>act({start:1}),M.waits.length||ui.write||M.sessions.some(x=>x.end==null)?'k o':'k'))));
 return b};
PD.endedWords=(M,ended,act)=>{const tot=ended.reduce((a,s)=>a+(s.end-s.start),0);const files={};for(const s of ended)for(const f of s.files||[])files[f]=(files[f]||0)+1;const top=Object.entries(files).sort((a,b)=>b[1]-a[1])[0];
 const sum=HUD.screens.sum?.openDay;
 return h('div',{cls:'pd-words pd-endw'},h('p',{cls:'pd-nm'},h('b',{},`${ended.length===1?'One session':(NUM[ended.length]||ended.length)+' sessions'} ended today`)),h('p',{cls:'pd-say'},`${dur(tot)} of agents\u2019 work.${top&&top[1]>1?` Most changed: ${base(top[0])}.`:''}`),sum?h('p',{cls:'pd-acts l'},D.lnk('What today came to',()=>sum({project:M.project.name}))):null)};

/* ---------- the screen in the page: what Huddle on this computer says, as the drawing reads it ---------- */
const API=HUD.api;
const ui={opened:{},w:{},done:{},resolved:{},note:{},answer:{},order:{},focus:null,hover:null,open:null,stitch:null,newS:null,folder:null,typed:'',write:null,talk:null,said1:null,just:null,filled:null,active:null,joined:new Set(),seenGuests:new Set(),t0:Date.now()};
const KN=new Map();/* every wait seen while the page is open: its words stay once it has gone */
const FOLD=new Map(),DAYS={at:0,r:null,busy:false},PEOPLE={at:0,r:null};
const lab=s=>s?.label||(s?.id?`${C.agentName(s.agent)} ${String(s.id).slice(-4).toLowerCase()}`:'');
/* a tool call as the gate shows it ("Bash: $ git push origin deploy-fix"): the tool, and the call itself */
const callOf=t=>{const m=String(t).match(/^([^:\n]{1,40}):\s*([\s\S]*)$/);return{tool:m?m[1]:null,command:(m?m[2]:String(t)).split('\n')[0].replace(/^\$\s+/,'')}};
/* how busy the agent was: Huddle's events per minute, as turns [start, minutes, 0..1] */
function turnsOf(s,now){const out=[];let cur=null;
 for(const[m,n]of s.beats||[]){const t=s.start+m*MIN;if(cur&&t-cur.e<=3*MIN){cur.e=t+MIN;cur.n+=n}else{if(cur)out.push(cur);cur={a:t,e:t+MIN,n}}}if(cur)out.push(cur);
 let T=out.map(x=>{const m=(x.e-x.a)/MIN;return[x.a,m,Math.min(1,.42+.58*Math.min(1,x.n/(m*1.6)))]});
 if(!T.length)for(const[i,n]of s.activity||[])T.push([s.start+i*s.bucket_ms,s.bucket_ms/MIN,Math.min(1,.35+n/12)]);
 if(!T.length)for(const t of s.strand?.turns||[])T.push([t.at,Math.max(1,((t.end??now)-t.at)/MIN),Math.min(1,.45+(t.tools||0)/16)]);
 return T}
function folders(P,repos){const k=P.name+'|'+repos.join(',');if(!FOLD.has(k)){FOLD.set(k,null);API.folders().then(r=>{
  const f=(r.ran||[]).filter(x=>!(r.off||[]).includes(x.folder)&&x.repo&&repos.includes(x.repo)).map(x=>[x.folder,(x.sessions||[]).length,x.sessions||[],x.repo,Math.max(0,...(x.sessions||[]))]).sort((a,b)=>b[4]-a[4]);
  FOLD.set(k,f);C.redraw()},()=>{FOLD.set(k,[]);C.redraw()})}return FOLD.get(k)}
function days(){if(!DAYS.busy&&Date.now()-DAYS.at>60000){DAYS.busy=true;API.days().then(r=>{DAYS.r=r;DAYS.at=Date.now();DAYS.busy=false;C.redraw()},()=>{DAYS.at=Date.now();DAYS.busy=false})}return DAYS.r}
const WT={at:0,r:null};
function reach(s){if(Date.now()-WT.at>20000){WT.at=Date.now();API.writeTo().then(r=>{WT.r=r;C.redraw()},()=>{})}
 const L=WT.r?.sessions||[];return L.find(q=>q.activity&&q.activity===s.id)||L.find(q=>!q.mine&&q.person===s.person&&q.name===s.label)||null}
/* the waits the day draws and answers; others in view.waiting (a session hosted elsewhere, a halt, a leftover process) belong to the session screens */
const FOR_YOU=['held','question','approval','permission','suggestion','gate'];
function people(){if(Date.now()-PEOPLE.at>30000){PEOPLE.at=Date.now();API.people().then(r=>{PEOPLE.r=r;C.redraw()},()=>{})}return PEOPLE.r}
/* when a person's computer was last seen, where Huddle knows it */
const lastSeen=(p,machine)=>{const q=people()?.people?.find(x=>x.name===p);const m=q?.computers?.find(c=>c.name===machine)||q?.computers?.find(c=>!c.online);return m&&!m.online&&m.last_seen?m.last_seen:null};

PD.model=P=>{const V=C.view(),now=Date.now(),since=K.midnight(now),me=ME(),LV=C.live(),RD=C.ready(),vp=(V.projects||[]).find(p=>p.name===P.name);
 const mineP=P.people?.find(q=>q.me),repos=vp?.repos||[];
 const byAddr=new Map();for(const s of V.sessions){if(s.label)byAddr.set(`${s.person}/${s.label}`,s);byAddr.set(`${s.person}/${s.id}`,s)}
 const raw=P.sessions.filter(s=>s.start>=since||s.end==null||s.end>=since);
 const sessions=raw.map(s=>{const L=LV.get(s.id),hostMe=s.person===me,live=!!(s.live||(L&&!L.ended));
  const closed=hostMe&&!s.live&&s.agent==='claude-code'&&RD[s.id]?.state==='ready';
  /* away: its computer is offline, so the history closes it at the last thing seen; it still runs as far as anyone knows */
  let end=s.away||L&&!L.ended?null:s.end??(closed&&s.last_at?Math.max(s.start,s.last_at):null);
  const x={id:s.id,label:lab(s),person:s.person,agent:s.agent,repo:s.repo,machine:s.machine,start:Math.max(s.start,since-0),end,live,files:s.files||[],turns:turnsOf(s,now),
   intent:s.line?.kind==='files'||!s.line?(s.files?.length?'Changed '+C.list(s.files.slice(0,3).map(base))+'.':''):s.line.text,notIn:!s.role&&!L,addr:null};
  /* whom Huddle can write to: a session it reaches now (GET /api/write/to), by its activity id or its person and name */
  const wt=reach(s);if(wt){x.addr=`${s.person}/${wt.name}`;x.key=wt.session}
  if(end==null&&s.away){x.away=Math.max(lastSeen(s.person,s.machine)||0,s.last_at||0);x.turns=x.turns.filter(t=>t[0]<=s.last_at)}
  /* a live session: who drove when, who joined and when, and who is in it now */
  if(live||s.strand?.drivers?.length){const st=s.strand||{},inNow=new Set((L?.info?.people||[]).map(q=>q.name)),g=new Map();
   for(const m of st.marks||[]){if(m.person===s.person)continue;if(m.kind==='joined'){const q=g.get(m.person);if(!q||q[2]!=null)g.set(m.person,[m.person,q?q[1]:m.at,null])}else if(m.kind==='left'&&g.has(m.person))g.get(m.person)[2]=m.at}
   for(const p of inNow)if(p!==s.person){if(!g.has(p))g.set(p,[p,now-2*MIN,null]);g.get(p)[2]=null}
   x.guests=[...g.values()];x.drivers=[[s.start,s.person],...(st.drivers||[]).map(([at,p])=>[Math.max(s.start,at),p||s.person])];
   const d=L?.info?.driver;if(d&&x.drivers.at(-1)[1]!==d)x.drivers.push([Math.max(x.drivers.at(-1)[0]+MIN,now-MIN),d]);
   if(!x.guests.length&&x.drivers.length<2){delete x.guests}
   for(const q of x.guests||[]){const k=s.id+' '+q[0];if(!ui.seenGuests.has(k)){ui.seenGuests.add(k);if(Date.now()-ui.t0>3000)ui.joined.add(k)}}}
  const out9=x.notIn||!live,may=mineP?.may||[];
  x.canJoin=!hostMe&&out9&&end==null&&s.online&&may.some(m=>m.grantor===s.person&&m.right==='watch-full'&&(!m.session||m.session===s.label||m.session===s.id));
  x.canAsk=!hostMe&&!x.canJoin&&out9&&end==null&&s.online&&!!x.key;
  x.talk=(C.msgs?.()||[]).filter(m=>m.fs===s.id||m.ts===s.id).length;
  x.fresh=hostMe&&end==null&&s.start>ui.t0-60000&&now-s.start<10*MIN&&x.turns.length<3;
  if(hostMe&&!live&&RD[s.id]&&end==null){const r=RD[s.id],cd=C.CODES.get(s.id);x.ready=cd?D.wcode(cd.code,'It shows who may join. Nothing is shared yet.'):r.state==='ready'?h('p',{cls:'pd-acts l'},D.win(D.lnk('Go live',()=>C.goLive(s.id))),h('small',{cls:'pd-sm'},'so that teammates can join')):null}
  return x});
 const ids=new Set(sessions.map(s=>s.id));
 /* what waits for you, and what waited while the page was open */
 const W=(V.waiting||[]).filter(w=>FOR_YOU.includes(w.kind)).map(w=>{const s=V.sessions.find(x=>x.id===w.session),addr=String(w.from).replace(/@[^/]*$/,''),fromS=byAddr.get(addr),by=addr.split('/')[0],box=addr.split('/')[1]||'';
  const o={id:w.id,kind:w.kind,session:w.session&&ids.has(w.session)?w.session:null,at:w.at,deadline:w.deadline,text:w.text,by,agent:w.agent||fromS?.agent||s?.agent};
  if(w.kind==='held'){o.from=fromS&&ids.has(fromS.id)?fromS.id:null;o.byPerson=!box||box==='terminal'}
  if(w.kind==='question'||w.kind==='permission')o.agent=s?.agent||o.agent;
  if(w.kind==='approval'||w.kind==='permission')Object.assign(o,callOf(w.text));
  if(!o.session)o.stray=true;return o});
 /* away: seen no later than the last thing its computer sent, a held message included */
 for(const x of sessions)if(x.away)x.away=Math.max(x.away,...W.filter(w=>w.from===x.id).map(w=>w.at));
 const live=new Set(W.map(w=>w.id));
 for(const w of W)KN.set(w.id,w);
 /* a wait that went without this page: refused when its time ran out, else answered elsewhere */
 for(const[id,w]of KN)if(!live.has(id)&&!ui.done[id])ui.done[id]=w.deadline&&now>=w.deadline-2000?{how:'late',at:w.deadline}:{how:'else',at:now};
 ui.resolved=Object.fromEntries(Object.entries(ui.done).map(([k,v])=>[k,v.how]));
 const all=[...KN.values()].filter(w=>w.session&&ids.has(w.session));
 const run=id=>sessions.find(s=>s.id===id)?.end==null;
 const waits=all.filter(w=>!ui.done[w.id]&&run(w.session));
 /* given messages between sessions of this day */
 const messages=(C.msgs?.()||[]).filter(m=>m.fs&&m.ts&&ids.has(m.fs)&&ids.has(m.ts)&&(m.st==='given'||m.st==='answered')).map(m=>({from:m.fs,to:m.ts,at:m.at,done:m.at+MIN/2}));
 /* collisions: one file changed in two sessions; each knot where its own session changed it */
 const ov=[],seen=new Set();
 for(const s of raw)for(const o of s.overlaps||[]){if(!ids.has(o.session))continue;const key=[s.id,o.session].sort().join('|')+'|'+o.file;if(seen.has(key))continue;seen.add(key);
  const back=raw.find(x=>x.id===o.session)?.overlaps?.find(q=>q.session===s.id&&q.file===o.file);const ta=o.here_at??o.at,tb=back?.here_at??o.at;
  ov.push(ta<=tb?{file:o.file,a:s.id,b:o.session,ta,tb}:{file:o.file,a:o.session,b:s.id,ta:tb,tb:ta})}
 const F=P.loose?[]:folders(P,repos);
 return{now,sessions,waits,allWaits:all,stray:W.filter(w=>w.stray&&!ui.done[w.id]),messages,overlaps:ov,canStart:!P.loose,
  project:{name:P.name,loose:!!P.loose,repos,people:(P.people||[]).map(q=>q.name),folders:F||[],foldersRead:F!=null}}};

/* ---------- the header: the projects, with what waits for you in each ---------- */
function header(P){const nav=C.$('#plist');if(!nav)return;const V=C.view(),me=ME(),ps=C.proj();
 const forYou=name=>(V.waiting||[]).filter(w=>FOR_YOU.includes(w.kind)).filter(w=>{const s=V.sessions.find(x=>x.id===w.session);return s&&s.projects.includes(name)}).length;
 nav.replaceChildren(...ps.map(p=>{const on=p.name===P.name,n=on?0:forYou(p.name);return h('button',{'aria-pressed':String(on),'aria-label':`${p.name}${n?`, ${n} for you`:''}`,on:()=>HUD.nav.project(p.name)},h('b',{},p.name),n?h('span',{cls:'pd-pw'},`${n} for you`):null)}),
  HUD.state?.team?h('button',{cls:'lnk pd-np',on:()=>HUD.nav.place('newproj')},'New project'):null)}
/* ---------- the line under the header: which day, with whom ---------- */
function bar(M,P){const ppl=M.project.people.filter(p=>p!==ME()),d=new Date(M.now),SUM=HUD.screens.sum;
 const day=d.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});
 const pick=SUM?.open?D.pick('Today',['Today','Yesterday','This week','Last week'],v=>{if(v!=='Today')SUM.open({period:v,project:P.name})},'Which days'):h('b',{},'Today');
 return h('div',{cls:'pd-bar'},h('p',{},pick,h('span',{},', '+day),ppl.length?' with ':null,
  ppl.map((p,i)=>[h('button',{cls:'pd-ppl','aria-label':`${p}: what you may do in each other\u2019s sessions`,on:()=>HUD.nav.place('team',{who:p})},D.swatch(p,22),h('b',{},p)),i<ppl.length-2?', ':i===ppl.length-2?' and ':''])),
  h('nav',{cls:'pd-links','aria-label':'This project'},SUM?.open?D.lnk('The day before',()=>SUM.open({period:'Yesterday',project:P.name})):null,P.loose?null:D.lnk('People and rules',()=>C.side()?.p9?C.closeSide():C.openSide({p9:P.name}),{'aria-expanded':String(!!C.side()?.p9)})))}

/* ---------- before today: the cover's entry. The cover draws it (sum.js) where it is there; until then, the same
   sentence and the last eight days from each person's days (GET /api/team/days), as one small loom ---------- */
const span=ms=>{const m=Math.round(ms/MIN),hh=Math.floor(m/60),mm=m%60;return hh?`${hh} hour${hh>1?'s':''}${mm?' '+mm:''}`:`${mm} minutes`};
function sums(P,r){const DAY=86400000,t0=K.midnight(Date.now()),me=ME(),ss=(r?.sessions||[]).filter(s=>P.loose?!s.project:(s.projects||[s.project]).includes(P.name));
 const cut=(a,b)=>ss.map(s=>({...s,a:Math.max(a,s.start),b:Math.min(b,s.end??Date.now())})).filter(s=>s.b>s.a);
 const ofs=L=>{const by={},pp={};for(const s of L){by[lab(s)]=(by[lab(s)]||0)+(s.b-s.a);(pp[lab(s)]||(pp[lab(s)]=new Set)).add(s.person)}const top=Object.entries(by).sort((a,b)=>b[1]-a[1])[0];
  const people=[...new Set(L.map(s=>s.person))];return{total:L.reduce((a,s)=>a+s.b-s.a,0),top:top&&{label:top[0],ms:top[1],people:[...pp[top[0]]]},people}};
 const mon=K.midnight(t0-((new Date(t0).getDay()+6)%7)*DAY);
 return{week:ofs(cut(mon-7*DAY,mon)),yest:ofs(cut(t0-DAY,t0)),eight:cut(t0-8*DAY,t0),t0,ss}}
function before(P,Wd){const SUM=HUD.screens.sum;if(SUM?.before)return SUM.before({project:P.name,width:Wd});
 const r=days();const sec=h('section',{cls:'pd-before','aria-label':'Before today'},h('h2',{},'Before today'));
 if(!r){sec.append(h('p',{cls:'pd-bs'},h('span',{},DAYS.at?'This Huddle does not keep each person\u2019s days.':'Reading what came before\u2026')));return sec}
 const S=sums(P,r),DAY=86400000,cap=t=>t.replace(/^./,c=>c.toUpperCase());
 if(!S.eight.length&&!S.week.people.length){sec.append(h('p',{cls:'pd-bs'},h('span',{},`Nothing ran in ${P.name} in the last eight days that this computer keeps.`)));return sec}
 const wk=S.week,y=S.yest;
 sec.append(h('p',{cls:'pd-bs'},wk.top?[h('b',{},'Last week'),` went mostly into ${wk.top.label}: ${span(wk.top.ms)}, by ${C.list(wk.top.people.map(p=>who(p)))}. `]:h('span',{},'Nothing ran here last week. '),
  y.top?[h('b',{},'Yesterday'),` ${C.list(y.people.map(p=>who(p)))} worked ${span(y.total)}, the most in ${y.top.label}.`]:h('span',{},'Nothing ran yesterday.')));
 /* the last eight days: a cell a day, weekend cells narrower; each piece of work a lane, each person's sitting a short strand */
 const ds=[...Array(8)].map((_,i)=>K.midnight(S.t0-(8-i)*DAY+DAY/2)),wkd=ds.map(t=>{const g=new Date(t).getDay();return g===0||g===6?.55:1}),gap=Wd<560?6:12,unit=(Wd-gap*7)/wkd.reduce((a,b)=>a+b,0);
 const cell=[];let x=0;for(const w of wkd){cell.push([x,x+w*unit]);x+=w*unit+gap}
 const lanes=[...new Set(S.eight.sort((a,b)=>a.a-b.a).map(s=>lab(s)))].slice(0,8),hh=Math.min(64,8+lanes.length*6),pitch=Math.min(6,(hh-8)/Math.max(1,lanes.length));
 const sg=sv('svg',{width:Wd,height:hh,'aria-hidden':'true'}),bm=h('div',{cls:'pd-bm'});bm.style.height=(hh+30)+'px';
 const X=(d,t)=>{const[a,b]=cell[d];return a+(b-a)*Math.max(0,Math.min(1,(t-ds[d]-8*3600000)/(11*3600000)))};
 cell.forEach(([a],i)=>{if(i)sg.append(sv('line',{x1:a-gap/2,x2:a-gap/2,y1:0,y2:hh,class:'tm-gap'}))});
 const byP={};for(const s of S.eight){const d=ds.findIndex((t,i)=>s.a>=t&&s.a<(ds[i+1]??S.t0));if(d<0||!lanes.includes(lab(s)))continue;(byP[s.person]||(byP[s.person]=[])).push({y:4+lanes.indexOf(lab(s))*pitch,xa:X(d,s.a),xb:X(d,Math.min(s.b,ds[d]+DAY))})}
 for(const[p,L]of Object.entries(byP)){L.sort((a,b)=>a.xa-b.xa);for(let i=0;i+1<L.length;i++){const A=L[i],B=L[i+1];if(B.xa>A.xb)sg.append(D.fibre(A.y===B.y?`M${A.xb} ${A.y}H${B.xa}`:D.curve(Math.max(A.xb,B.xa-10),A.y,B.xa,B.y,.5),D.col(p),.9,{op:.6}))}for(const q of L)sg.append(D.fibre(`M${q.xa} ${q.y}H${Math.max(q.xa+1.5,q.xb)}`,D.col(p),3))}
 const name=t=>new Date(t).toLocaleDateString('en-GB',{weekday:'short',day:'numeric'}).replace(',','');
 cell.forEach(([a,b],i)=>{const t=Wd<560?(i===7?'Y':name(ds[i]).charAt(0)):i===7?'Yesterday':name(ds[i]);const lbl=new Date(ds[i]).toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});
  const n=S.eight.filter(s=>s.a>=ds[i]&&s.a<(ds[i+1]??S.t0)).length;
  const btn=h(SUM?.open?'button':'span',{cls:'pd-bd'+(i===7?' cur':''),'aria-label':`${lbl}: ${C.plural(n,'session')}`,on:SUM?.open?()=>SUM.open({day:ds[i],project:P.name}):null},t);D.at(btn,a,0,{w:Math.max(24,b-a)});bm.append(btn)});
 sg.style.position='absolute';sg.style.top='28px';sg.style.left='0';bm.append(sg);sec.append(bm);
 if(SUM?.open)sec.append(h('p',{cls:'pd-older'},D.lnk('The week before',()=>SUM.open({period:'The week before',project:P.name}))));
 return sec}
/* earlier sessions of the project, as the page listed them: a line each */
function earlier(P){const V=C.view(),me=ME(),past=(V.earlier||[]).filter(e=>P.loose?!e.projects?.length:e.projects?e.projects.includes(P.name):e.person===me).slice(0,12);if(!past.length)return null;
 return h('section',{id:'past',cls:'pd-past'},h('h2',{},'Earlier'),h('ul',{},past.map(x=>{const li=h('li',{cls:'was','data-s':x.id},h('b',{},lab(x)),h('span',{},C.marked(x.line?.text||'')),h('span',{},`${x.person===me?'You':x.person}, ${C.dayWord(x.start)}, ${hm(x.start)} to ${hm(x.end)}`));li.style.setProperty('--who',D.col(x.person));return li})))}

/* ---------- one draw of the screen ---------- */
let LAST=null;/* the project last drawn, for act() */
const key=e=>(e.dataset.s||'')+'|'+e.tagName+'|'+(e.className.baseVal??e.className).replace(/ ?(on|pd-in|pd-grow)\b/g,'');
function snap(){const m=new Map();for(const e of document.querySelectorAll('#proj .pd-stage [data-s]'))m.set(key(e),e.getBoundingClientRect());return m}
/* what moved goes from where it was to where it is, once; what is new fades in; nothing when less motion is asked for */
function flip(before){if(!before||C.still.matches)return;for(const e of document.querySelectorAll('#proj .pd-stage [data-s]')){const a=before.get(key(e));const b=e.getBoundingClientRect();
 if(!a){e.animate([{opacity:0},{opacity:1}],{duration:260,easing:'ease-out'});continue}const dx=a.left-b.left,dy=a.top-b.top;if(Math.abs(dx)+Math.abs(dy)<1)continue;e.animate([{transform:`translate(${dx}px,${dy}px)`},{transform:'none'}],{duration:340,easing:'cubic-bezier(.2,.7,.2,1)'})}}
function noProject(V){V.className='';V.replaceChildren(h('div',{cls:'pbox'},h('h1',{cls:'lede'},'You are in no project yet.'),h('p',{cls:'lede2'},`A project shares the sessions of some repositories with some people. Make one, or ask someone in ${HUD.state.team.name} to add you to theirs.`),D.row(D.btn('Make a project',()=>HUD.nav.place('newproj')),D.lnk('Open the team',()=>HUD.nav.place('team')))))}
PD.show=(P,V,o={})=>{LAST=P;header(P);
 const mineAny=(C.view()?.projects||[]).some(p=>p.people.some(q=>q.me));
 if(P.loose&&!mineAny&&HUD.state?.team&&!P.sessions.length){noProject(V);return}
 const sc=C.$('#scroll'),top0=sc.scrollTop,was=o.entering?null:snap();
 /* where the person was typing stays where it was */
 const ae=document.activeElement,fk=ae?.dataset?.k&&V.contains(ae)?ae.dataset.k:null,sel=fk&&ae.selectionStart!=null?[ae.selectionStart,ae.selectionEnd]:null;
 const sm=sc.clientWidth<900,Wd=sc.clientWidth-(sm?32:56)-(C.side()?.p9&&!sm?432:0);/* the people panel takes the right */const M=PD.model(P);
 if(!ui.order[P.name])ui.order[P.name]=PD.order(M).map(s=>s.id);else for(const s of PD.order(M))if(!ui.order[P.name].includes(s.id))ui.order[P.name].push(s.id);
 const order=ui.order[P.name],firstWait=()=>{for(const id of order){const w=M.waits.find(x=>x.session===id);if(w)return w.id}return null};
 /* one filled button: what is being written, else the wait being answered, else the first that waits */
 ui.filled=ui.write&&ui.write.phase!=='sent'?'write':(ui.active&&M.waits.some(w=>w.id===ui.active)?ui.active:firstWait())||'none';
 const U2={...ui,order};
 const run=PD.order(M),ended=M.sessions.filter(s=>s.end!=null);
 const r=days(),S=r?sums(P,r):null,fresh=!M.sessions.length&&r&&!S.ss.length;
 const top=h('div',{cls:'pd-top'},bar(M,P),PD.lede(M,run,ended,{fresh,yest:S?.yest.people.length?S.yest.people:null}));
 const nodes=[top];
 const note=D.winNote();if(note&&(M.waits.length||M.canStart))nodes.push(note);
 /* waits with no strand of this day (an agent that closed): first, as blocks */
 const stray=[...M.stray];
 /* narrow: what waits stands above the drawing, each with its session's name and the end of its strand */
 if(Wd<1000&&M.waits.length||stray.length){const L=h('div',{cls:'pd-waits'});
  if(Wd<1000)for(const id of order){const s=M.sessions.find(x=>x.id===id);if(!s)continue;for(const w of PD.waitsOf(M,s).filter(w=>!ui.resolved[w.id])){
   const sw=sv('svg',{width:34,height:14,'aria-hidden':'true'});sw.append(D.fibre('M2 7H28',D.col(s.person),4),sv('rect',{x:28,y:0,width:4,height:14,rx:1,class:'pd-wall'}));
   L.append(h('div',{},h('p',{cls:'pd-wh'},sw,h('b',{},s.label),' ',s.person===ME()?'yours':s.person+'\u2019s'),PD.wait(M,s,w,U2,act,{filled:ui.filled===w.id})))}}
  for(const w of stray){const s={id:'',label:'',person:w.by,agent:w.agent};L.append(h('div',{},h('p',{cls:'pd-wh'},h('b',{},w.kind==='question'?'A session that is not drawn here':`${w.by}\u2019s ${w.kind==='held'?'message':'request'}`)),PD.wait(M,s,w,U2,act,{filled:false})))}
  nodes.push(L)}
 const out=PD.draw(Wd,M,U2,act);nodes.push(out.stage);
 nodes.push(before(P,Wd));const ea=earlier(P);if(ea)nodes.push(ea);
 if(C.side()?.p9)HUD.screens.day.load?.();
 if(C.side()?.p9)nodes.push(h('aside',{id:'side',cls:sm?'in':''},h('button',{id:'shut','aria-label':'Close',on:()=>C.closeSide()},'Close'),HUD.screens.day.panel(P,sm)));
 V.className='pd';V.replaceChildren(...nodes);PD.unclutter(out.stage);
 sc.scrollTop=top0;
 if(fk){const f=V.querySelector(`[data-k="${CSS.escape(fk)}"]`);if(f){f.focus({preventScroll:true});if(sel)try{f.setSelectionRange(sel[0],sel[1])}catch(e){}}}
 flip(was);ui.just=null;ui.joined.clear()};

/* ---------- what the person does ---------- */
const sOf=id=>LAST&&PD.model(LAST).sessions.find(s=>s.id===id);
const PENDING=new Map();/* a window's code key -> what it does once confirmed */
const fail=e=>C.alert9(e?.message||String(e));
async function act(o){const P=LAST;if(!P)return;const now=()=>Date.now();
 /* when each thing was opened, for Escape */
 for(const[k,on]of[['write',o.write],['newS',o.newS],['stitch',o.stitch],['talk',o.talk],['w:'+o.w,o.w&&o.st],['open',o.expand]])if(on)ui.opened[k]=performance.now();
 if('focus' in o){if(ui.hover===false)return;ui.focus=o.focus;const st=C.$('#proj .pd-stage');if(!st)return;st.classList.toggle('focus',!!o.focus);for(const e of st.querySelectorAll('.on'))e.classList.remove('on');if(o.focus)for(const e of st.querySelectorAll('[data-s]'))if(e.dataset.s.split(' ').includes(o.focus))e.classList.add('on');return}
 if(o.w){ui.w[o.w]=o.st;ui.active=o.st?o.w:null;C.redraw();if(o.st==='refusing')requestAnimationFrame(()=>C.$(`[data-k="note:${CSS.escape(o.w)}"]`)?.focus());if(o.st==='read')requestAnimationFrame(()=>C.$(`[data-w="${CSS.escape(o.w)}"] .k`)?.focus());return}
 if(o.hide){D.hide(o.hide);PENDING.delete(o.hide);C.redraw();return}
 if(o.approve){try{const r=await API.viewAct({act:'approval',id:o.approve});if(r.confirm){PENDING.set('approval:'+o.approve,{id:o.approve,how:'yes'});C.showCode('approval:'+o.approve,r.confirm,r.said)}else{C.say(r.said||'Done.');C.refetch(100)}}catch(e){fail(e)}return}
 if(o.refuse){const note=(ui.note[o.refuse]||'').trim();try{const r=await API.refuse(o.refuse,note);ui.done[o.refuse]={how:'no',at:now(),text:note};ui.w[o.refuse]=null;C.say(r.said||'Refused.');C.redraw();C.refetch(300)}catch(e){fail(e)}return}
 if(o.answer){const w=KN.get(o.answer),text=(ui.answer[o.answer]||'').trim();
  if(!o.skip&&!text){C.say('Write your answer first.');C.$(`[data-k="ans:${CSS.escape(o.answer)}"]`)?.focus();return}
  const no=!o.skip&&/^no[.!]?$/i.test(text),note=o.skip?`Decide as you think best.`:no?'':text;
  try{const r=await API.viewAct({act:'answer',id:o.answer,approve:!no,note});if(r.confirm){PENDING.set('ask:'+o.answer,{id:o.answer,how:o.skip?'skip':'yes',text:o.skip?'':text});if(o.skip)ui.answer[o.answer]='';C.showCode('ask:'+o.answer,r.confirm,r.said)}else{ui.done[o.answer]={how:o.skip?'skip':'yes',at:now(),text};C.say(r.said||'Answered.');C.refetch(100)}}catch(e){fail(e)}void w;return}
 if(o.held){try{const r=await API.viewAct({act:'held',id:o.held,pass:!!o.pass});if(r.confirm){PENDING.set('held:'+o.held,{id:o.held,how:'yes'});C.showCode('held:'+o.held,r.confirm,r.said)}else{ui.done[o.held]={how:o.pass?'yes':'no',at:now()};ui.just=o.held;C.say(r.said||(o.pass?'Passed on.':'Refused.'));C.redraw();C.refetch(200)}}catch(e){fail(e)}return}
 if('write' in o){const s=o.write&&sOf(o.write);ui.write=s?{sid:s.id,text:o.ask?`Please ask ${s.person} whether I can join this session.`:'',phase:'typing'}:null;C.redraw();
  requestAnimationFrame(()=>{if(s){const t=C.$('#proj .pd-ta');if(t){t.focus({preventScroll:true});t.setSelectionRange(t.value.length,t.value.length);t.scrollIntoView({block:'nearest'})}}else C.$(`#proj .pd-words[data-s="${CSS.escape(o.from||'')}"] .lnk`)?.focus()});return}
 if(o.send){const wr=ui.write,s=wr&&sOf(wr.sid);if(!s)return;const body=(C.$('#proj .pd-ta')?.value||wr.text||'').trim();if(!body){C.$('#proj .pd-ta')?.focus();return}wr.text=body;wr.phase='sending';wr.error=null;C.redraw();
  const to=`${whose(s.person)} ${C.agentName(s.agent,1)}`;
  try{if(!s.key)throw new Error(`${to} cannot take messages now.`);
   const r=await API.writeSend([{kind:'session',session:s.key}],body),rc=r.recipients?.[0]||{},state=rc.state||'pushed',note=rc.note||'';
   if(state==='refused')throw new Error(note||'It was refused.');
   wr.phase='sent';wr.said=state==='held'?`Sent at ${hm(now())}. ${s.person} holds what teammates write, so it waits for ${s.person}.`:state==='queued'?`Sent at ${hm(now())}. ${to} sees it the next time it looks for messages.`:`Given to ${to} at ${hm(now())}.`;
   C.say(wr.said);C.redraw();C.refetch(300)}catch(e){wr.phase='typing';wr.error=e.message||String(e);C.redraw()}return}
 if(o.join){const s=sOf(o.join);if(s)C.joinSession(s.person,s.label||s.id);return}
 if(o.talk){ui.talk=ui.talk===o.talk?null:o.talk;C.redraw();return}
 if('newS' in o){ui.newS=o.newS;if(o.folder)ui.folder=o.folder;C.redraw();if(o.newS==='folders')requestAnimationFrame(()=>C.$('#proj .pd-fo[aria-pressed=true],#proj .pd-fo,#proj .pd-path')?.focus({preventScroll:true}));return}
 if(o.start){const M=PD.model(P),f=ui.folder||M.project.folders[0]?.[0];if(!f){ui.newS='folders';C.redraw();return}const r=await D.ask('new:'+P.name,API.startNew(f));if(r.ok){if(r.confirm)PENDING.set('new:'+P.name,{start:true});else C.refetch(100)}C.redraw();return}
 if(o.expand!==undefined){ui.open=o.expand;C.redraw();return}
 if(o.open){const s=sOf(o.open);if(!s)return;if(!s.notIn||C.live().has(s.id)){C.openSession(s.id);return}ui.said1=ui.said1===s.id?null:s.id;if(D.width()<1000)ui.open=s.id;C.say(`You are not in ${s.label}. Huddle shows only when it ran and what it changed.`);C.redraw();return}
 if(o.stitch){ui.stitch=ui.stitch===o.stitch?null:o.stitch;C.redraw();return}}
/* a window answered: what it was for is done */
{const prev=HUD.screens.day?.confirmed;HUD.screens.day&&(HUD.screens.day.confirmed=(where,st)=>{const p=PENDING.get(where);PENDING.delete(where);
 if(p&&p.id){if(st?.state==='confirmed'){ui.done[p.id]={how:p.how,at:Date.now(),text:p.text};if(where.startsWith('held:'))ui.just=p.id}else ui.done[p.id]=null}
 if(p&&p.start&&st?.state==='confirmed')ui.t0=Math.min(ui.t0,Date.now()-1000);
 for(const k of Object.keys(ui.done))if(!ui.done[k])delete ui.done[k];prev?.(where,st)})}
/* Escape: whatever is open closes, and focus goes back to what opened it */
addEventListener('keydown',e=>{if(e.key!=='Escape'||C.$('#proj')?.hidden||!C.$('#proj.pd'))return;
 /* the last thing opened closes first */
 const open=[ui.write&&ui.write.phase!=='sent'&&['write',()=>act({write:null,from:ui.write.sid})],ui.newS&&['newS',()=>act({newS:null})],ui.stitch&&['stitch',()=>act({stitch:ui.stitch})],ui.talk&&['talk',()=>act({talk:ui.talk})],
  ...Object.keys(ui.w).filter(k=>ui.w[k]).map(k=>['w:'+k,()=>act({w:k,st:null})]),ui.open&&['open',()=>act({expand:null})]].filter(Boolean);
 if(!open.length)return;open.sort((a,b)=>(ui.opened[b[0]]||0)-(ui.opened[a[0]]||0));open[0][1]()});
HUD.screens.pday=PD;
}
