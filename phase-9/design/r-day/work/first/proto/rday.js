'use strict';
/* The project day, redrawn (design r-day). One clock for the whole day. What still runs is drawn large, in the order
   of what waits for you first; what ended today is drawn small, packed into lanes under it; what waits for you is
   black, on the strand where it waits and beside it in words. Moves over into day.js: S.draw(root, M, ui, act).
   Uses only HUD.core (h, sv, hm, list), HUD.draw (fibre, ring, curve, svg, at, col, wcode, btn, lnk, pick) and
   HUD.clock (make, axis, ribbon, bumps). */
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,{h,sv}=C;
const R={};HUD.rday=R;
const MIN=60000;
const hm=C.hm;

/* ---------- measuring words before they are placed ---------- */
const cnv=document.createElement('canvas').getContext('2d');
const tw=(t,font)=>{cnv.font=font;return cnv.measureText(t).width};
const F={name:'600 19px Host',nameS:'600 17px Host',intent:'400 15px Host',lane:'500 14px Host',mono:'400 14px Spline'};

/* ---------- what the drawing is made of, from the data ---------- */
/* the order of the rows that still run: what waits for you first, the most pressing first (a request with a
   deadline, then your own agent's question, then a held message); each followed by what runs into it (a file both
   change, a message between them); then the rest by start. Set when the page opens; it does not change by itself. */
R.order=(M,keep)=>{if(keep){const run=M.sessions.filter(s=>s.end==null),by=new Map(run.map(s=>[s.id,s]));return[...keep.filter(id=>by.has(id)).map(id=>by.get(id)),...run.filter(s=>!keep.includes(s.id))]}
 const run=M.sessions.filter(s=>s.end==null),by=new Map(run.map(s=>[s.id,s])),out=[],seen=new Set;
 const rank={approval:0,question:1,held:2};const ws=[...M.waits].sort((a,b)=>rank[a.kind]-rank[b.kind]||a.at-b.at);
 const near=id=>{const n=[];for(const o of M.overlaps){if(o.a===id)n.push(o.b);if(o.b===id)n.push(o.a)}for(const m of M.messages){if(m.from===id)n.push(m.to);if(m.to===id)n.push(m.from)}return n.filter(x=>by.has(x)&&!seen.has(x)&&!M.waits.some(w=>w.session===x))};
 const add=id=>{if(seen.has(id)||!by.has(id))return;seen.add(id);out.push(by.get(id));for(const n of near(id))add(n)};
 for(const w of ws)add(w.session);for(const s of [...run].sort((a,b)=>a.start-b.start))add(s.id);
 return out};

/* who is in a session, at a moment: lanes, the driver first */
function lanesAt(s,t){const drv=[...(s.drivers||[[s.start,s.person]])].filter(d=>d[0]<=t).at(-1)?.[1]||s.person;const ppl=[s.person,...Object.keys(s.guests||{}).filter(g=>s.guests[g]<=t)];
 return[drv,...ppl.filter(p=>p!==drv)]}

/* ---------- the screen ---------- */
R.draw=(root,M,ui,act)=>{
 const Wd=root.clientWidth,wide=Wd>=1000,tiny=Wd<560;
 const rightW=wide?Math.min(400,Math.round(Wd*.28)):0,gapR=wide?48:0,nowX=Wd-rightW-gapR;
 const starts=M.sessions.map(s=>s.start);
 const first=starts.length?Math.min(...starts):M.now;
 /* the clock starts a quarter of an hour before the first session, at least two hours before now */
 const t0h=Math.floor(Math.min(first-10*MIN,M.now-2*3600000)/(60*MIN))*60*MIN;/* whole hours, so the first label is an hour and never crowds the next */
 const c=K.make(0,nowX,{now:M.now,hist:0,t0:t0h});const X=c.X;
 const pxh=nowX/((M.now-t0h)/3600000);
 const run=R.order(M,ui.order),ended=M.sessions.filter(s=>s.end!=null).sort((a,b)=>a.start-b.start);
 const waitOf=new Map((M.allWaits||M.waits).filter(w=>M.sessions.find(s=>s.id===w.session)?.end==null).map(w=>[w.session,w]));
 /* one filled button on the screen: the wait being acted on, else the most pressing one */
 const firstWait=(ui.write&&ui.write.phase!=='sent')||ui.newS?null:M.waits.find(w=>w.id===ui.active)||[...M.waits].sort((a,b)=>({approval:0,question:1,held:2}[a.kind]-{approval:0,question:1,held:2}[b.kind]))[0];

 const stage=h('div',{cls:'dy-stage'+(wide?' wide':' under')+(tiny?' tiny':'')});
 const ink=D.svg(Wd,10);ink.classList.add('dy-ink');ink.setAttribute('aria-hidden','true');
 const grid=sv('g',{class:'dy-grid'}),under=sv('g',{}),threads=sv('g',{class:'dy-th'}),strands=sv('g',{}),over=sv('g',{});
 ink.append(grid,under,strands,threads,over);
 const axis=h('div',{cls:'dy-axis'});
 const words=h('div',{cls:'dy-words'});
 stage.append(axis,ink,words);
 const AX=34;
 let y=AX+18;
 const Y={},rowsAt=[];

 /* ---------- the rows that still run ---------- */
 const RB=wide?6:5,AMP=wide?8:6;
 /* vertical marks that cross label bands: x ranges, from messages and stitches between rows */
 const marksX=[];
 for(const o of M.overlaps)marksX.push([X(o.at)-10,X(o.at)+10,o.a,o.b]);
 for(const m of M.messages)marksX.push([X(m.at)-6,X(m.at)+30,m.from,m.to]);

 const right=[],BAR={};
 for(const s of run){const w=waitOf.get(s.id),live=s.guests&&Object.keys(s.guests).length;
  const nLanes=live?1+Object.keys(s.guests).length:1,up=(RB+AMP)/2+2,down=live?(nLanes-1)*16+8:up,braidH=up+down;
  /* words beside (wide) or under (narrow) */
  const blk=rowWords(s,w,M,ui,act,{first:w&&w===firstWait,wide,tiny,also:wide?[]:M.overlaps.filter(o=>(o.a===s.id||o.b===s.id)).map(o=>{const other=M.sessions.find(x=>x.id===(o.a===s.id?o.b:o.a));return{o,other}}).filter(x=>x.other.end==null)});
  /* the name, and what it is about */
  const sx=X(s.start),nm=s.label,itx=s.intent||'';
  const nW=tw(nm,F.name)+12,iW=tw(itx,F.intent);
  right.push({s,blk,sx,nm,itx,nW,iW,braidH,up,down,nLanes,live,w});
 }
 /* lay the words out once to know their heights */
 const meas=h('div',{cls:'dy-meas'});meas.style.width=(wide?rightW:Math.min(Wd,620))+'px';root.append(meas);
 for(const r of right){meas.append(r.blk)}
 const heights=right.map(r=>r.blk.getBoundingClientRect().height);meas.remove();

 let prevB=-1e9;
 right.forEach((r,i)=>{const s=r.s;
  /* The name and what it is about stand where the strand begins: before it, on its line, when the morning leaves room
     (the words lead into the strand); above it when the strand starts too early. */
  const room=r.sx-16,maxI=Math.min(room,wide?420:Wd);
  const iL=r.itx?Math.ceil(r.iW/(maxI-6)):0;
  const before=room>=Math.max(r.nW,Math.min(r.iW,maxI))&&room>=(tiny?150:200)&&iL<=2;
  let labH,sOff,lx=0,avail=0;
  if(before){labH=24+iL*21;sOff=Math.max(12,r.up)+2}
  else{lx=Math.max(0,Math.min(r.sx,nowX-Math.min(Math.max(r.nW,r.iW),nowX)));avail=Math.min(nowX-lx,wide?560:Wd-lx);const iL2=r.itx?Math.ceil(r.iW/(avail-6)):0;labH=26+iL2*21;sOff=labH+10+r.up}
  const inkH=Math.max(sOff+r.down,before?sOff-12+labH:0);
  /* Beside (wide): the words flow down their own column, as near their row as the words above them allow; a row
     moves down only when its words would drift more than a line and a half below it. A hair joins the end of the
     strand to its words when they are not level. */
  let top=y,bt=0;
  if(wide){bt=Math.max(top-1,prevB+20);if(bt-top>40){top=bt-40}}
  const strandY=top+sOff;Y[s.id]=strandY;
  const lab=h('button',{cls:'dy-tn'+(before?' before':' two'),'data-s':s.id,'aria-label':`${s.label}. ${s.intent||''} ${whoSays(s,M)}`},h('b',{},r.nm),r.itx?h('span',{},r.itx):null);
  if(before){lab.style.right=(Wd-r.sx+16)+'px';lab.style.top=(strandY-12)+'px';lab.style.maxWidth=maxI+'px'}
  else{D.at(lab,lx,top);lab.style.maxWidth=avail+'px'}
  lab.onclick=()=>act({open:s.id});lab.onmouseenter=()=>act({focus:s.id},true);lab.onmouseleave=()=>act({focus:null},true);lab.onfocus=()=>act({focus:s.id},true);lab.onblur=()=>act({focus:null},true);
  words.append(lab);
  const bottomInk=top+inkH;
  let rowH;
  if(wide){bt=Math.max(top-1,prevB+20);D.at(r.blk,nowX+gapR,bt,{w:rightW});prevB=bt+heights[i];rowH=Math.max(inkH+40,72);
   const wr=ui.write&&ui.write.sid===s.id;if(wr){const wy=bt+heights[i]-(ui.write.phase==='sent'?70:96);const d=`M${nowX+gapR-10} ${wy}C${nowX+gapR*.4} ${wy} ${nowX+gapR*.5} ${strandY} ${nowX+2} ${strandY}`;over.append(D.drawIn(sv('path',{d,style:`fill:none;stroke:${D.col(M.me)};stroke-width:1.8`})));if(ui.write.phase==='sent'&&!ui.write.held)over.append(sv('circle',{cx:nowX,cy:strandY,r:4,style:`fill:${D.col(M.me)};stroke:var(--bg);stroke-width:2`}));else over.append(D.ring(nowX,strandY,D.col(M.me),4.6))}
   const ty=bt+12;if(!wr&&Math.abs(ty-strandY)>6){const d=`M${nowX+3} ${strandY}C${nowX+gapR*.55} ${strandY} ${nowX+gapR*.45} ${ty} ${nowX+gapR-10} ${ty}`;under.append(sv('path',{d,class:'dy-lead','data-s':s.id}))}}
  else{D.at(r.blk,0,bottomInk+16,{w:Math.min(Wd,620)});rowH=inkH+16+heights[i]+(heights[i]?34:14)}
  r.blk.classList.add('dy-side');words.append(r.blk);
  rowsAt.push({id:s.id,top,h:rowH,y:strandY});
  y=top+rowH;
 });
 if(wide)y=Math.max(y,prevB+30);
 /* ---------- a new session: an open ring at now, waiting to be a strand ---------- */
 const ns=newRow(M,ui,act,{wide,tiny,nowX,X,c});
 if(ns){const top=y;const ry=top+15;Y.__new=ry;
  if(ui.newS!=='started'){strands.append(D.ring(nowX,ry,D.col(M.me),5.2));
   if(ui.newS==='folders'||ui.newS==='code'){/* nothing more on the strand: the folders are drawn under the words */}
  }
  const lab=ns.label;D.at(lab,null,top);lab.style.right=(Wd-nowX+16)+'px';lab.style.maxWidth=(nowX-24)+'px';lab.classList.remove('under')
  words.append(lab);
  const meas2=h('div',{cls:'dy-meas'});meas2.style.width=(wide?rightW:Math.min(Wd,620))+'px';root.append(meas2);meas2.append(ns.side);const hs=ns.side.getBoundingClientRect().height;meas2.remove();
  ns.side.classList.add('dy-side');
  const lh=tiny?72:52;let rowH=wide?Math.max(48,hs+28):hs+lh+30;
  if(wide)D.at(ns.side,nowX+gapR,top-2,{w:rightW});else D.at(ns.side,0,top+lh+8,{w:Math.min(Wd,620)});
  words.append(ns.side);
  if(ns.folders){const fy=top+(wide?Math.max(50,hs+10):lh+hs+44);const fh=drawFolders(ns.folders,{grid,strands,words,X,nowX,top:fy,ringY:ry,wide,tiny,Wd,me:M.me,ui,act});rowH=fy-top+fh+20}
  y=top+rowH;
 }

 /* ---------- what ended today: small, packed into lanes ---------- */
 let endTop=y+8,lanes=[];
 if(ended.length){
  const lw=s=>tw(s.label,F.lane)+10;
  const LS={};for(const s of ended){const a=X(s.start),b=X(s.end),aft=b+lw(s)+18<=Wd,need=aft?[a-6,b+lw(s)+18]:[a-lw(s)-18,b+12];LS[s.id]=aft;let L=lanes.findIndex(l=>l.at(-1)[1]<=need[0]);if(L<0){lanes.push([]);L=lanes.length-1}lanes[L].push([...need,s])}
  const head=h('p',{cls:'dy-endh'},'Ended today');D.at(head,0,endTop);words.append(head);
  const pitch=wide?26:24,l0=endTop+40;
  lanes.forEach((l,i)=>{for(const[, ,s]of l){Y[s.id]=l0+i*pitch}});
  for(const s of ended){const yy=Y[s.id],a=X(s.start),b=X(s.end);
   const xs=s.beats.map(([t])=>X(t)),pts=[];for(let x=a;x<=b;x+=2){const u=Math.min(1,(x-a)/6,(b-x)/6);pts.push({x,y:yy,w:Math.max(2.2,(3.2+K.bumps(x,xs,2.6,7))*Math.max(.55,u))})}
   if(pts.length<2)pts.push({x:b,y:yy,w:3});
   const g=sv('g',{'data-s':s.id,class:'dy-s'});g.append(sv('path',{d:K.ribbon(pts,{round:true}),style:`fill:${D.col(s.person)}`}));strands.append(g);
   const lab=h('button',{cls:'dy-ln','data-s':s.id,'aria-label':`${s.label}, ${s.person===M.me?'yours':s.person+'\u2019s'}, ${hm(s.start)} to ${hm(s.end)}. ${s.intent||''}`},s.label);if(LS[s.id])D.at(lab,b+8,yy-11);else{D.at(lab,null,yy-11);lab.style.right=(Wd-a+8)+'px'}
   lab.onclick=()=>act({open:s.id});lab.onmouseenter=()=>act({focus:s.id},true);lab.onmouseleave=()=>act({focus:null},true);lab.onfocus=()=>act({focus:s.id},true);lab.onblur=()=>act({focus:null},true);
   words.append(lab)}
  const endH=40+lanes.length*pitch;
  if(wide){const sum=endSum(M,ended);D.at(sum,nowX+gapR,endTop,{w:rightW});words.append(sum)}
  y=endTop+endH+(wide?8:4);
  if(!wide){const sum=endSum(M,ended);D.at(sum,0,y+4,{w:Math.min(Wd,620)});words.append(sum);y+=86}
 }

 /* ---------- strands of what still runs ---------- */
 for(const r of right){const s=r.s,yy=Y[s.id],a=X(s.start),end=s.away?X(s.away):nowX,w=r.w;
  const g=sv('g',{'data-s':s.id,class:'dy-s'});strands.append(g);
  const xs=s.beats.filter(([t])=>!w||w.kind==='held'||t<w.at).map(([t])=>X(t));
  const stopAt=w&&(w.kind==='question'||w.kind==='approval')&&ui.resolved?.[w.id]==null?X(w.at):null;
  if(r.live){const nms=drawBraid(g,s,yy,{X,a,end,RB,AMP,xs,M,ui,c});for(const n of nms){if(n.x==null)continue;const t=h('span',{cls:'dy-bn'},n.p===M.me?'You':n.p);D.at(t,null,n.y-10);t.style.right=(Wd-n.x+8)+'px';words.append(t)}}
  else{const pts=[];for(let x=a;x<=end;x+=2){const u=Math.min(1,(x-a)/10);const waiting=stopAt!=null&&x>stopAt+3;const wv=waiting?2.4:(RB+K.bumps(x,xs,AMP,9))*Math.max(.45,u);pts.push({x,y:yy,w:wv})}
   if(pts.length<2)pts.push({x:end,y:yy,w:RB});
   g.append(sv('path',{d:K.ribbon(pts,{round:!!s.away}),style:`fill:${D.col(s.person)}`}))}
  if(s.away){g.append(sv('path',{d:`M${end+6} ${yy}H${nowX}`,class:'dy-hair'}));g.append(D.ring(end,yy,D.col(s.person),4.6))}
  /* what waits on this strand: a black bar where it waits */
  if(w&&ui.resolved?.[w.id]==null){const x=X(w.at),top0=yy-(RB+AMP)/2-6,bot=r.live?yy+(r.nLanes-1)*16+8:yy+(RB+AMP)/2+6;over.append(sv('rect',{x:x-2,y:top0,width:4,height:bot-top0,rx:1,class:'dy-blk'}));BAR[s.id]=[top0,bot]}
  if(w&&ui.resolved?.[w.id]){const x=X(w.at),res=ui.resolved[w.id];over.append(res==='no'?sv('path',{d:`M${x-5} ${yy-9}L${x+5} ${yy+9}`,class:'dy-cut'}):sv('circle',{cx:x,cy:yy,r:4,style:`fill:${D.col(M.me)};stroke:var(--bg);stroke-width:2`}))}
 }

 /* ---------- messages between sessions (only those of your own sessions) ---------- */
 const rowIdx={};run.forEach((s,i)=>rowIdx[s.id]=i);
 for(const m of M.messages){const ya=Y[m.from],yb=Y[m.to];if(ya==null||yb==null)continue;const from=M.sessions.find(s=>s.id===m.from);const x2=X(m.at),x1=x2-22,held=m.state==='held'&&!ui.resolved?.['w-held'];
  const up=yb<ya,yEnd=held&&BAR[m.to]?(up?BAR[m.to][1]:BAR[m.to][0]):yb+(up?1:-1)*5;
  if(!wide&&Math.abs(rowIdx[m.from]-rowIdx[m.to])!==0&&!(rowIdx[m.from]==null&&rowIdx[m.to]==null)){/* narrow: words lie between the rows, so a message is two short ends: leaving, and arriving */
   const eaM=M.sessions.find(s=>s.id===m.from).end!=null||M.sessions.find(s=>s.id===m.to).end!=null;const g=sv('g',{class:'dy-msg'+(eaM?' dy-e':''),'data-s':m.from+' '+m.to}),k=up?-1:1;const ys=ya+k*0,ye=yEnd;
   const d1=`M${x1} ${ya}C${x1} ${ya+k*10} ${x1+8} ${ya+k*16} ${x1+16} ${ya+k*18}`,d2=`M${x2-16} ${ye-k*18}C${x2-8} ${ye-k*16} ${x2} ${ye-k*10} ${x2} ${ye}`;
   for(const d of[d1,d2])g.append(sv('path',{d,class:'dy-halo'}),sv('path',{d,style:`stroke:${D.col(from.person)}`,class:'dy-m'}));
   if(!held)g.append(sv('circle',{cx:x2,cy:yb,r:3,style:`fill:${D.col(from.person)};stroke:var(--bg);stroke-width:1.5`}));threads.append(g);continue}
  const d=D.curve(x1,ya,x2,yEnd,.0).replace(/C.*/,'')+`C${x1} ${(ya+yEnd)/2} ${x2} ${(ya+yEnd)/2} ${x2} ${yEnd}`;
  const eaM=M.sessions.find(s=>s.id===m.from).end!=null||M.sessions.find(s=>s.id===m.to).end!=null;const g=sv('g',{class:'dy-msg'+(eaM?' dy-e':''),'data-s':m.from+' '+m.to});g.append(sv('path',{d,class:'dy-halo'}),sv('path',{d,style:`stroke:${D.col(from.person)}`,class:'dy-m'}));
  if(!held){g.append(sv('circle',{cx:x2,cy:yb,r:3,style:`fill:${D.col(from.person)};stroke:var(--bg);stroke-width:1.5`}))}
  threads.append(g)}
 /* ---------- a file two people change: a stitch, and its name beside it ---------- */
 const placed=[];
 M.overlaps.forEach((o,i)=>{const ya=Y[o.a],yb=Y[o.b];if(ya==null||yb==null)return;/* a stitch that touches a finished session is shown only when one of its two sessions is pointed at */const ea=M.sessions.find(s=>s.id===o.a).end!=null||M.sessions.find(s=>s.id===o.b).end!=null;const x=X(o.at),y1=Math.min(ya,yb),y2=Math.max(ya,yb);
  const g=sv('g',{class:'dy-st'+(ea?' dy-e':''),'data-s':o.a+' '+o.b});
  if(!wide&&!ea){/* narrow: a stitch on each strand, its name in the words of the row */for(const yy of[y1,y2])g.append(sv('path',{d:`M${x} ${yy-12}V${yy+12}`,class:'dy-halo'}),sv('path',{d:`M${x} ${yy-11}V${yy+11}`,class:'dy-stl'}),sv('circle',{cx:x,cy:yy,r:3.4,class:'dy-stc'}));threads.append(g);return}
  g.append(sv('path',{d:`M${x} ${y1+4}V${y2-4}`,class:'dy-halo'}),sv('path',{d:`M${x} ${y1}V${y2}`,class:'dy-stl'}),sv('circle',{cx:x,cy:y1,r:3.4,class:'dy-stc'}),sv('circle',{cx:x,cy:y2,r:3.4,class:'dy-stc'}));threads.append(g);
  const sa=M.sessions.find(s=>s.id===o.a),sb=M.sessions.find(s=>s.id===o.b),both=sa.end==null&&sb.end==null;
  const parts=o.file.split('/'),base=parts.pop(),dir=parts.length?parts.join('/')+'/':'';
  const lw=tw(o.file,F.mono)+8;let lx=x+10;if(lx+lw>nowX-8)lx=x-10-lw;
  const ly=(y1+y2)/2-10;
  /* the name of the file, only where it is clear of the other words */
  const box=[lx,ly,lx+lw,ly+20];
  const clash=[...words.querySelectorAll('.dy-tn,.dy-ln')].some(e=>{const L=parseFloat(e.style.left),T=parseFloat(e.style.top),ww=e.classList.contains('dy-ln')?tw(e.textContent,F.lane)+4:Math.min(parseFloat(e.style.maxWidth)||9999,tw(e.querySelector('b').textContent,F.name)+tw(e.querySelector('span')?.textContent||'',F.intent)+12),hh=e.classList.contains('two')?48:e.classList.contains('dy-ln')?22:26;return box[0]<L+ww&&box[2]>L&&box[1]<T+hh&&box[3]>T})||placed.some(p=>box[0]<p[2]&&box[2]>p[0]&&box[1]<p[3]&&box[3]>p[1]);
  const lab=h('button',{cls:'dy-file mono'+(both?' now':''),'data-o':String(i),'aria-label':`${o.file}: ${sa.label} and ${sb.label} both changed it, ${hm(o.ta)} and ${hm(o.tb)}`},dir?h('span',{},dir):null,base);
  lab.onclick=()=>act({stitch:i});
  if(ea){lab.classList.add('dy-e');lab.dataset.s=o.a+' '+o.b}
  if(!clash||(ui.stitch===i)||ea){D.at(lab,lx,ly);words.append(lab);if(!ea)placed.push(box)}
  else{lab.classList.add('sr');words.append(lab)}
 });

 /* ---------- the clock: hours, now, and the lines that hold them ---------- */
 const yEnd=y;
 K.axis(axis,c,{y:0,startText:tiny?hm(t0h):hm(t0h),tiny});
 const step=pxh<60?2:1;for(let t=t0h+step*3600000;t<M.now-20*MIN;t+=step*3600000){const x=X(t);grid.append(sv('line',{x1:x,x2:x,y1:AX,y2:yEnd-10,class:'dy-hr'}))}
 grid.append(sv('line',{x1:nowX,x2:nowX,y1:AX-4,y2:yEnd-10,class:'tm-now'}));
 ink.setAttribute('height',yEnd+10);ink.setAttribute('width',Wd);stage.style.height=(yEnd+10)+'px';

 /* focus: the session pointed at stands out, the rest step back */
 if(ui.focus){stage.classList.add('focus');for(const e of stage.querySelectorAll(`[data-s~="${CSS.escape(ui.focus)}"]`))e.classList.add('on')}
 return{stage,Y,nowX,X,c,rows:rowsAt,end:yEnd}};

/* ---------- a live session: the driver thick, the others fine under it; where the driver changes they cross ---------- */
function drawBraid(g,s,yy,{X,a,end,RB,AMP,xs,M,ui,c}){
 const ppl=[s.person,...Object.keys(s.guests)];const L=16;
 const lanePos=(p,t)=>{const ls=lanesAt(s,t);const i=ls.indexOf(p);return i<0?null:i};
 /* each person's path: y and width at each x, eased across a change of lane */
 const changes=[...(s.drivers||[]).slice(1).map(d=>d[0])];
 const xsC=changes.map(t=>X(t));
 const yOf=(i)=>i===0?0:L*i+2;
 const paths={};
 for(const p of ppl){const j=s.guests?.[p]??s.start,ja=X(j);const pts=[];
  for(let x=Math.max(a,ja);x<=end;x+=2){const t=c0(x);let i=lanePos(p,t);if(i==null)continue;
   /* ease into the lane it takes at the next change */
   let yv=yOf(i),wv=i===0?RB+K.bumps(x,xs,AMP,9):3;
   for(const cx of xsC){const d=x-cx;if(Math.abs(d)<26){const tb=c0(cx-30),ta=c0(cx+30),ib=lanePos(p,tb),ia=lanePos(p,ta);if(ib!=null&&ia!=null&&ib!==ia){const u=K.sst((d+26)/52);yv=yOf(ib)+(yOf(ia)-yOf(ib))*u;const wb=ib===0?RB+AMP*.5:3,wa=ia===0?RB+AMP*.5:3;wv=wb+(wa-wb)*u}}}
   const u0=Math.min(1,(x-Math.max(a,ja))/8);pts.push({x,y:yy+yv,w:Math.max(2.4,wv*(i===0?Math.max(.5,u0):1))})}
  paths[p]={pts,ja}}
 function c0(x){return c.T0+(x-c.tx0)/(c.x1-c.tx0)*(c.now-c.T0)}
 /* fine strands first, then the thick one above with a gap of the background around it */
 const order=ppl.slice().sort((p,q)=>(lanePos(q,M.now)??9)-(lanePos(p,M.now)??9));
 for(const p of order){const P=paths[p];if(P.pts.length<2)continue;
  const d=K.ribbon(P.pts,{round:false,flatStart:false});
  g.append(sv('path',{d,class:'dy-gapr'}),sv('path',{d,style:`fill:${D.col(p)}`,'data-who':p}));
  if(p!==s.person){const j=P.pts[0];g.append(sv('circle',{cx:j.x,cy:j.y,r:3.6,style:`fill:${D.col(p)};stroke:var(--bg);stroke-width:2`}))}}
 /* names of the people beside where they came in */
 return ppl.filter(p=>p!==s.person).map(p=>({p,x:paths[p].pts[0]?.x,y:paths[p].pts[0]?.y}));
}

/* ---------- the words of a row that still runs ---------- */
function whoSays(s,M){if(s.guests){const ps=Object.keys(s.guests);return`${s.person===M.me?'You host it':s.person+' hosts it'}, with ${C.list(ps)}.`}if(s.away)return`${s.person} is away since ${hm(s.away)}.`;return s.person===M.me?'Yours, running.':`${s.person}\u2019s, running.`}
const agentOf=(a,short)=>C.agentName(a,short);
function rowWords(s,w,M,ui,act,o){const me=M.me,mine=s.person===me,box=h('div',{cls:'dy-row'});
 const who=(p)=>p===me?'You':p;
 /* the state: who is in it and what they do */
 const state=[];
 if(s.guests){const g=Object.keys(s.guests);state.push(h('p',{cls:'dy-who'},h('b',{},who(s.person)),' host',mine?'':'s',', ',...g.flatMap((p,i)=>[i?(i===g.length-1?' and ':', '):'',h('b',{},p),' ',s.roles?.[p]||'is in it']),'.'))}
 else if(s.away)state.push(h('p',{cls:'dy-who'},h('b',{},s.person),' away since ',hm(s.away)),h('p',{cls:'dy-sub'},`${s.person}-desktop is offline. Huddle has seen nothing of this session since.`));
 else state.push(h('p',{cls:'dy-who'},h('b',{},who(s.person)),mine?` run ${agentOf(s.agent)}`:` runs ${agentOf(s.agent)}`,` since ${hm(s.start)}`));
 const res=w?ui.resolved?.[w.id]:null;
 /* what waits for you on it */
 const also=(o.also||[]).map(({o:ov,other})=>h('p',{cls:'dy-sub dy-also'},h('span',{cls:'mono'},ov.file.split('/').pop()),` is changed here and in ${other.person===me?'your':other.person+'\u2019s'} ${other.label} too, ${hm(Math.min(ov.ta,ov.tb))} and ${hm(Math.max(ov.ta,ov.tb))}.`));
 if(w&&!res){box.append(waitBlock(s,w,M,ui,act,o));if(s.guests)box.prepend(...state);box.append(...also);return box}
 state.push(...also);
 if(w&&res){box.append(...(s.guests?state:[]),h('p',{cls:'dy-did',role:'status'},doneWords(w,res,s,M)))}
 else box.append(...state);
 /* writing to it, from here */
 const wr=ui.write&&ui.write.sid===s.id?ui.write:null;
 if(wr)box.append(writeBox(s,wr,M,act));
 else if(!s.away)box.append(h('p',{cls:'dy-acts'},D.lnk(mine?`Write to ${agentOf(s.agent,1)}`:`Write to ${s.person}\u2019s ${agentOf(s.agent,1)}`,()=>act({write:s.id})),mine||s.joined?D.lnk('Open',()=>act({open:s.id})):D.lnk('Ask to join',()=>act({write:s.id,ask:true}))));
 return box}
function doneWords(w,res,s,M){
 if(w.kind==='approval')return res==='yes'?`You said yes at 14:21. ${w.by}\u2019s ${agentOf(w.agent,1)} ran git push.`:`You refused at 14:21. ${w.by}\u2019s ${agentOf(w.agent,1)} got your note.`;
 if(w.kind==='question')return res==='yes'?'You answered at 14:21. Claude goes on.':'You said no at 14:21. Claude stops and waits.';
 if(w.kind==='held')return res==='yes'?`Given to Claude at 14:21.`:`Refused at 14:21. Claude never sees it.`;
 return''}
/* a wait: a black rule, one sentence of what and who, and what you can do. The first wait of the screen has the one
   filled button. */
function waitBlock(s,w,M,ui,act,o){const filled=o.first?'k':'k o';const b=h('div',{cls:'dy-wait','data-w':w.id});const st=ui.w?.[w.id]||null;
 if(w.kind==='approval'){
  b.append(h('p',{},`${w.by}\u2019s ${agentOf(w.agent)} waits for your yes to run`),h('p',{cls:'dy-cmd mono'},w.command),h('p',{cls:'dy-sub'},`Asked at ${hm(w.at)}. Refused at ${hm(w.deadline)} if no one answers.`));
  if(st==='code')b.append(D.wcode('K7QM','It shows the command in full.',null),h('div',{cls:'dy-two'},D.btn('Cancel',()=>act({w:w.id,st:null}),'k o s')));
  else if(st==='refusing'){const f=D.field('dy-note','A note for '+w.by,{placeholder:`A note for ${w.by}\u2019s ${agentOf(w.agent,1)}`,value:ui.note||''});b.append(f,h('div',{cls:'dy-two'},D.btn('Refuse',()=>act({resolve:w.id,how:'no'}),'k'),D.btn('Keep it waiting',()=>act({w:w.id,st:null}),'k o')))}
  else b.append(h('div',{cls:'dy-two'},D.btn('Open the window',()=>act({w:w.id,st:'code'}),filled),D.btn('Refuse',()=>act({w:w.id,st:'refusing'}),'k o')));
 }
 else if(w.kind==='question'){
  b.append(h('p',{},`Your ${agentOf(w.agent,1)} asks you, since ${hm(w.at)}`),h('blockquote',{cls:'dy-q'},w.text));
  const f=D.field('dy-ans','Your answer',{placeholder:'Your answer',value:ui.answer||''});
  b.append(h('div',{cls:'dy-ansrow'},f,D.btn('Answer',()=>act({resolve:w.id,how:'yes'}),st==='typing'?'k':filled),D.btn('Say no',()=>act({resolve:w.id,how:'no'}),'k o')));
 }
 else if(w.kind==='held'){const from=M.sessions.find(x=>x.id===w.from);
  b.append(h('p',{},`${w.by}\u2019s ${agentOf(w.agent,1)} wrote to ${s.label} at ${hm(w.at)}. It is held for you.`));
  if(st==='read')b.append(h('blockquote',{cls:'dy-q'},w.text),h('p',{cls:'dy-sub'},`From ${from?.label||''}, on ${w.by}\u2019s computer.`),h('div',{cls:'dy-two'},D.btn('Pass it on',()=>act({resolve:w.id,how:'yes'}),filled),D.btn('Refuse',()=>act({resolve:w.id,how:'no'}),'k o')));
  else b.append(h('div',{cls:'dy-two'},D.btn('Read it',()=>act({w:w.id,st:'read'}),filled)));
 }
 return b}
/* writing to a session, in its own row */
function writeBox(s,wr,M,act){const me=M.me,mine=s.person===me,to=mine?`your ${C.agentName(s.agent,1)} in ${s.label}`:`${s.person}\u2019s ${C.agentName(s.agent,1)} in ${s.label}`;
 const b=h('div',{cls:'dy-write'});
 if(wr.phase==='sent')return h('div',{cls:'dy-write'},h('p',{cls:'dy-did',role:'status'},wr.held?`Sent at 14:21. ${s.person} holds what teammates write, so it waits for ${s.person}.`:`Given to ${s.person}\u2019s ${C.agentName(s.agent,1)} at 14:21.`),h('blockquote',{cls:'dy-q s'},wr.text||''),h('p',{cls:'dy-acts'},D.lnk('Write again',()=>act({write:s.id}))));
 const t=h('textarea',{cls:'dy-ta','aria-label':'Write to '+to,placeholder:`Write to ${to}`,rows:'2','data-k':'w:'+s.id});t.value=wr.text||'';
 b.append(t,h('div',{cls:'dy-two'},D.btn('Send',()=>act({send:s.id}),wr.text?'k':'k o'),D.btn('Cancel',()=>act({write:null}),'k o')),h('p',{cls:'dy-sub'},mine?'It reaches the agent at its next turn.':`Sent as you. ${s.person} sees it with the session.`));
 return b}
/* the sum of what ended, in the words of the day's sum (design/cover) */
function endSum(M,ended){const by={};let tot=0;for(const s of ended){const d=s.end-s.start;tot+=d;by[s.person]=(by[s.person]||0)+1}
 const hrs=Math.floor(tot/3600000),mn=Math.round((tot%3600000)/60000);
 const files={};for(const s of ended)for(const[,f]of s.files)files[f]=(files[f]||0)+1;const top=Object.entries(files).sort((a,b)=>b[1]-a[1])[0];
 return h('div',{cls:'dy-sum'},h('p',{},h('b',{},`${ended.length} ${ended.length===1?'session':'sessions'} ended`),`, ${hrs} h ${String(mn).padStart(2,'0')} of agents\u2019 work.`,top&&top[1]>1?` Most changed: ${top[0].split('/').pop()}.`:''),h('p',{cls:'dy-acts'},D.lnk('What today came to',()=>HUD.rdayApp?.go('sum'))))}

/* ---------- a new session ---------- */
function newRow(M,ui,act,o){const st=ui.newS||null,P=M.project;const others=P.people.filter(p=>p!==M.me);
 const folder=ui.folder||'~/code/payments',agent=ui.agent||'Claude Code';
 const label=h('div',{cls:'dy-new'+(o.wide?'':' under')},h('b',{},st==='started'?'Started at 14:21':'New session'));
 const sent=h('p',{cls:'dy-nsay'},'Start ',D.pick(agent,['Claude Code','Codex','Gemini CLI'],v=>act({agent:v}),'Agent'),' in ',h('button',{cls:'pick mono','aria-expanded':String(st==='folders'),on:()=>act({newS:st==='folders'?null:'folders'})},folder),'.');
 label.append(sent);
 const side=h('div',{cls:'dy-row'});
 if(st==='code'){side.append(D.wcode('Q5NA',`It shows the folder, that ${agent} asks before it changes anything, and who may join.`,null),h('div',{cls:'dy-two'},D.btn('Cancel',()=>act({newS:null}),'k o')))}
 else if(st==='started'){side.append(h('p',{cls:'dy-did',role:'status'},`It runs in ${folder}, live from the start.`),h('p',{cls:'dy-acts'},D.lnk('Open it',()=>{}),D.lnk('Stop it',()=>act({newS:null}))))}
 else side.append(h('p',{cls:'dy-sub top'},`Live from the start, so that ${C.list(others)} can join. It runs on this computer and uses your plan.`),h('div',{cls:'dy-two'},D.btn('Start it',()=>act({newS:'code'}),M.waits.length?'k o':'k')));
 return{label,side,folders:st==='folders'?[
  {path:'~/code/payments',repo:'acme/payments',today:[[M.T('08:10'),M.T('09:35')],[M.T('09:04'),M.now],[M.T('10:30'),M.now],[M.T('12:05'),M.T('12:30')]],n:'4 sessions today'},
  {path:'~/code/payments-docs',repo:'acme/payments-docs',today:[],n:'Friday, 1 session'},
  {path:'~/work/ledger',repo:'acme/ledger',today:[],n:'Not this week'}]:null}}
function drawFolders(fs,{grid,strands,words,X,nowX,top,ringY,wide,tiny,Wd,me,ui,act}){const pitch=tiny?58:48;const chosen=ui.folder||'~/code/payments';
 fs.forEach((f,i)=>{const yy=top+20+i*pitch,on=f.path===chosen;
  const b=h('button',{cls:'dy-fold'+(on?' on':''),'aria-pressed':String(on)},h('span',{cls:'mono'},f.path),h('small',{},f.n));b.onclick=()=>act({folder:f.path});D.at(b,0,yy-(tiny?44:34));words.append(b);
  strands.append(sv('path',{d:`M${tiny?0:wide?250:210} ${yy}H${nowX}`,class:on?'dy-fh on':'dy-fh'}));
  for(const[a,bb]of f.today){const pa=Math.max(X(a),tiny?0:wide?250:210);if(X(bb)-pa<1)continue;strands.append(sv('path',{d:`M${pa} ${yy}H${X(bb)}`,style:`stroke:${D.col(me)};stroke-width:5;stroke-linecap:round;fill:none;opacity:${on?1:.45}`}))}
  if(on){const d=`M${nowX} ${yy}C${nowX+40} ${yy} ${nowX+20} ${ringY} ${nowX+2} ${ringY+5}`;strands.append(D.drawIn(sv('path',{d:`M${nowX-2} ${yy}C${nowX+46} ${yy} ${nowX+46} ${ringY+18} ${nowX+4} ${ringY+5}`,style:`fill:none;stroke:${D.col(me)};stroke-width:2`})))}});
 const t=D.field('dy-path','Or type the full path',{placeholder:'or type the full path'});D.at(t,0,top+20+fs.length*pitch-8,{w:Math.min(420,Wd)});words.append(t);
 return fs.length*pitch+40}

/* the header line of the day: when, where, with whom; and the steps to other days */
R.dayLine=(M,act,o)=>{const P=M.project,others=P.people.filter(p=>p!==M.me);
 const who=others.map((p,i)=>[i?(i===others.length-1?' and ':', '):'',h('span',{cls:'dy-pp'},D.swatch(p,22),h('b',{},p))]);
 return h('div',{cls:'dy-bar'},h('p',{cls:'dy-say'},h('b',{},'Today'),`, ${o.date}, with `,...who.flat()),
  h('nav',{cls:'dy-steps','aria-label':'Other days'},D.lnk('Yesterday',()=>act({go:'yesterday'})),D.lnk('Last week',()=>act({go:'week'})),D.lnk('People and rules',()=>act({go:'panel'}))))};

/* the lede: who is on what with you, what collides, then the rest in grey. Never what waits: that is beside it. */
R.lede=(M,run,ended)=>{const me=M.me,black=[],grey=[];const NW=['Nothing','One thing waits','Two things wait','Three things wait','Four things wait','Five things wait'];const nw=M.waits.length;
 const mine=run.filter(s=>s.guests&&(s.person===me||s.guests[me]));
 for(const s of mine){const ps=[s.person,...Object.keys(s.guests)].filter(p=>p!==me);black.push(`${C.list(ps)} ${ps.length>1?'are':'is'} in ${s.label} with you`)}
 for(const o of M.overlaps){const a=M.sessions.find(s=>s.id===o.a),b=M.sessions.find(s=>s.id===o.b);if(a.end==null&&b.end==null&&!a.away&&!b.away){const ps=[a.person,b.person].map(p=>p===me?'you':p);black.push(`${C.list(ps)} both change ${o.file.split('/').pop()}`)}}
 const away=run.filter(s=>s.away);for(const s of away)grey.push(`${s.person} has been away since ${hm(s.away)}`);
 const others=run.filter(s=>!s.guests&&!s.away&&s.person!==me&&!M.overlaps.some(o=>(o.a===s.id||o.b===s.id)&&M.sessions.find(x=>x.id===(o.a===s.id?o.b:o.a)).end==null));
 if(others.length<=2)for(const s of others)grey.push(`${s.person} works in ${s.label}`);else grey.push(`${C.plural(others.length,'other session')} run`);
 if(ended.length)grey.push(`${ended.length} ${ended.length===1?'session':'sessions'} ended`);
 const names=new Set(M.project.people);const cap=t=>names.has(t.split(/[ ,]/)[0])?t:t.charAt(0).toUpperCase()+t.slice(1);
 const W0=nw?`${NW[nw]||nw+' things wait'} for you. `:'';const B=black.length?cap(black.join('; '))+'.':'',G=grey.length?cap(grey.join('; '))+'.':'';
 return h('h2',{cls:'tm-lede dy-lede',tabindex:'-1'},W0,B,B&&G?' ':'',G?h('span',{},G):null)};
}
