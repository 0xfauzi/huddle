'use strict';
/* What a day or a week came to: the drawing (moves into sum.js). Each piece of work is a track across the period; the
   people who worked in it lie on it as strands of their colour, as long as they worked and as thick as what their
   agents did in each five minutes; a guest who watched is a thin strand beside the host's, one who drove a fuller one.
   A file two people changed close together is a stitch between their strands. What one session asked another is a
   thread from the asker to the asked that ends in a dot of the answerer's colour, or in an open ring while it has no
   answer (black when it waits for you). What an agent asked a person to allow is a short flag on its strand: a dot of
   the colour of who said yes, a cut for a refusal, an open ring for no answer. After each track ends: who carried it
   and what it came to. Nothing is drawn that Huddle does not keep. */
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,W=HUD.coverModel,{h,sv}=C;
const DAY=86400000,STEP=300000,HOUR=3600000;
const M=t=>HUD.time.midnight(t);
const CV={};HUD.cover=CV;

/* ---------- measuring words before placing them ---------- */
const ctx=document.createElement('canvas').getContext('2d');
const tw=(t,font)=>{ctx.font=font;return ctx.measureText(t).width};
const F={name:'600 17px Host',text:'400 15px Host',small:'400 14px Host',mono:'400 13.5px Spline',nameT:'600 16px Host',textT:'400 14px Host'};

/* ---------- the clock ---------- */
/* A week: its days side by side (Saturday and Sunday half as wide, and a day this computer keeps nothing of too), each
   from the first hour anyone worked to the last. A day: its hours from the first to the last, today until now. */
CV.clock=(Md,x0,x1,o)=>{const P=Md.P,now=Md.now,days=P.kind==='week'?P.days:[P.from];
 const sits=Md.tracks.flatMap(t=>t.lanes.flatMap(l=>l.sits));
 const hrs=sits.flatMap(s=>[(s.from-M(s.from))/HOUR,(s.to-M(s.to-1))/HOUR]);
 let h0=hrs.length?Math.floor(Math.min(...hrs)):9,h1=hrs.length?Math.ceil(Math.max(...hrs)):18;
 if(P.kind==='day'&&P.live)h1=Math.max((now-P.from)/HOUR,h0+.5);
 const minSpan=P.kind==='day'?6:9;if(h1-h0<minSpan){if(P.kind==='day'&&P.live)h0=Math.max(0,Math.floor(h1-minSpan));else{const m=(h0+h1)/2;h0=Math.max(0,Math.floor(m-minSpan/2));h1=Math.min(24,h0+minSpan)}}
 const anyWk=days.some(d=>{const g=new Date(d).getDay();return g>0&&g<6});
 const kn=d=>d+DAY>Md.kept_from;
 const wt=days.map(d=>{const g=new Date(d).getDay();return(!kn(d)?.4:1)*((g===0||g===6)&&anyWk&&days.length>1?.5:1)});
 const gap=days.length>1?(o.tiny?8:o.narrow?12:20):0,unit=(x1-x0-gap*(days.length-1))/wt.reduce((a,b)=>a+b,0);
 const cell=[];let cx=x0;wt.forEach(w=>{cell.push([cx,cx+w*unit]);cx+=w*unit+gap});
 const X=t=>{const dd=M(t);let i=days.indexOf(dd);if(i<0)return t<days[0]?x0:x1;const[a,b]=cell[i];let u=((t-dd)/HOUR-h0)/(h1-h0);u=Math.max(0,Math.min(1,u));return a+(b-a)*u};
 return{days,cell,gap,h0,h1,X,x0,x1,kn,live:P.live,nowX:P.live?X(now):null}};

/* ---------- a strand ---------- */
/* how much an agent did around a moment: its beats, smoothed over the five minutes either side */
const smooth=(beats,t,sg=1)=>{let v=0;for(const[b,n]of beats){const u=(t-(b+STEP/2))/(STEP*sg);if(u>-3&&u<3)v+=n*Math.exp(-u*u*.9)}return v/Math.sqrt(sg)};
CV.sg=Md=>Md.P.kind==='week'?3.2:1.3;
CV.maxN=Md=>{let m=1;const sg=CV.sg(Md);for(const t of Md.tracks)for(const l of t.lanes)for(const s of l.sits)for(const[b]of s.beats)m=Math.max(m,smooth(s.beats,b+STEP/2,sg));return m*.85};
/* one sitting as a ribbon: a hair where the agent was quiet, up to mw where it did most */
function sitting(s,X,y,mw,maxN,o){const hair=o.tiny?1.1:1.3,pts=[],a=s.from,b=s.to,live=o.live&&b>=o.now-STEP;
 if(s.guest){const w=s.drove?mw*.52:o.tiny?1.8:2.2;for(const t of[a,b])pts.push({x:X(t),y,w});if(pts[1].x-pts[0].x<1)pts[1].x=pts[0].x+1;return{d:K.ribbon(pts,{round:!live}),w}}
 const n=Math.max(2,Math.ceil((X(b)-X(a))/1.5));let wmax=hair;
 for(let i=0;i<=n;i++){const t=a+(b-a)*i/n,x=X(t),e=Math.min(K.sst((t-a)/(STEP*.8)),live?1:K.sst((b-t)/(STEP*.8))),v=smooth(s.beats,t,o.sg),w=hair+(mw-hair)*Math.sqrt(Math.min(1,v/maxN))*e;wmax=Math.max(wmax,w);
  if(pts.length&&Math.abs(pts.at(-1).x-x)<.6){pts.at(-1).w=Math.max(pts.at(-1).w,w);continue}pts.push({x,y,w:Math.max(hair,w)})}
 if(pts.length<2)pts.push({x:pts[0].x+1.5,y,w:pts[0].w});
 return{d:K.ribbon(pts,{round:!live}),w:wmax}}

/* ---------- the stage ---------- */
/* Md: the model. o: {width, narrow, tiny, focus (a person), open ({kind,i}), unfold (track key), fold (true: fold the
   small tracks), people (draw the people column), onTrack, onPerson, onDay, onMark}. Returns {node, place} */
CV.stage=(Md,o)=>{const Wd=o.width,tiny=o.tiny,narrow=o.narrow,wide=!narrow,me=C.me(),wk=Md.P.kind==='week';
 const RW=wide&&o.people!==false?(Md.people.length>9?260:310):0,GR=RW?56:0,DW=Wd-RW-GR;
 const mw=wk?(tiny?8:12):(tiny?11:15),LP=wk?(tiny?10:14):(tiny?13:18);
 const stage=h('div',{cls:'cv-stage'+(o.focus?' cv-dim':'')});stage.style.width=Wd+'px';
 const c=CV.clock(Md,0,DW,o),X=c.X,maxN=CV.maxN(Md);
 /* the tracks shown: the biggest, and the rest folded into one when there are more than fit */
 const cap=tiny?7:narrow?8:10;let tracks=Md.tracks,folded=null;
 if(o.fold!==false&&tracks.length>cap){const keep=new Set([...tracks].sort((a,b)=>b.ms-a.ms).slice(0,cap-1));folded=tracks.filter(t=>!keep.has(t));tracks=tracks.filter(t=>keep.has(t))}
 /* rows */
 const axisH=tiny?30:34,rows=[];let y=axisH+(tiny?18:22);const occ=[];
 const blocked=(r)=>occ.some(q=>r.x<q.x+q.w&&r.x+r.w>q.x&&r.y<q.y+q.h&&r.y+r.h>q.y);
 const nameF=tiny?F.nameT:F.name,textF=tiny?F.textT:F.text;
 const lay=(t,isFold)=>{const unf=o.unfold===t.key&&!isFold;const lanes=unf?t.sessions.flatMap(s=>[{person:s.person,sess:s,sits:[...t.lanes.find(l=>l.person===s.person).sits.filter(x=>!x.guest&&s.beats.some(([b])=>b>=x.from&&b<x.to))]},...[...new Set(s.with.map(w=>w.person))].map(p=>({person:p,sess:s,guestOf:s,sits:s.with.filter(w=>w.person===p).map(w=>({from:w.from,to:w.to,beats:[],guest:true,drove:w.drove}))}))]):t.lanes;
  const sx=X(t.first),name=isFold?`${t.label}`:t.label,text=isFold?t.text:(t.text||'');
  const nw=tw(name,nameF)+12,txw=text?tw(text,textF):0;
  const lx=Math.max(0,Math.min(sx,DW-nw-Math.min(txw,DW*.5)));
  /* the name on one line with its task, or the task under it on as many lines as it takes */
  const oneLine=!tiny&&lx+nw+txw<=DW,avail=tiny?DW-lx:Math.min(Math.max(160,DW-lx),390),lines=text?Math.ceil(txw*1.06/avail):0;
  const headH=oneLine?24:(tiny?22:24)+lines*(tiny?20:22);
  const top=y,bandTop=top+headH+(tiny?16:20)+(unf?22:0);
  const ly={};lanes.forEach((l,i)=>{ly[i]=bandTop+mw/2+i*LP+(unf?i*30:0)});
  const bandBot=bandTop+mw+(lanes.length-1)*LP+(unf?(lanes.length-1)*30:0);
  /* who carried it, and what it came to: after its end, or under it when there is no room */
  const ex=X(t.last)+(tiny?8:12);
  const who=t.lanes.map(l=>[W.Who(l.person),W.span(l.ms,true)]),came=cameTo(t,Md);
  const w1=tw(who.map(x=>x.join(' ')).join(', ')+'. '+came,F.small)+8,w2=Math.max(tw(who.map(x=>x.join(' ')).join(', '),F.small),tw(came,F.small))+8;
  /* one line after the end; or two lines after it; or two lines under the strands */
  const after=!tiny&&!unf&&ex+w1<=DW,after2=!after&&!tiny&&!unf&&ex+w2<=DW,ww=after?w1:Math.min(w2,DW);
  const ctY=after?(bandTop+bandBot)/2-10:after2?(bandTop+bandBot)/2-19:bandBot+8,ctX=after||after2?ex:Math.max(0,Math.min(Math.max(lx,ex-ww),DW-ww));
  const rowEnd=after?Math.max(bandBot,ctY+20):after2?Math.max(bandBot,ctY+38):bandBot+8+(tiny?40:38);
  rows.push({t,isFold,unf,lanes,ly,top,bandTop,bandBot,lx,oneLine,headH,name,text,ctX,ctY,after,after2,who,came,ww});
  occ.push({x:lx,y:top,w:oneLine?nw+txw:Math.max(nw,Math.min(txw,DW-lx)),h:headH},{x:ctX,y:ctY,w:ww,h:after?20:38},{x:sx,y:bandTop-2,w:X(t.last)-sx,h:bandBot-bandTop+4});
  y=rowEnd+(tiny?20:18);
  /* an opened mark makes room for what it says under the lower of its tracks, and the tracks below move down */
  if(o.room&&o.room.key===t.key&&!isFold){roomY=y-4;y+=o.room.h+(tiny?16:20)}};
 let roomY=null;
 for(const t of tracks)lay(t,false);
 if(folded){const ft=foldTrack(folded,Md);lay(ft,true)}
 /* what changed most */
 const FS=Md.files.slice(0,tiny?4:5),fileH=tiny?46:30;let fy0=0;
 if(RW&&o.people!==false){const many=Md.people.length>9,ph=axisH+18+Md.people.reduce((n,p)=>n+(many?24:26+(Md.P.kind==='week'?22:0)+21*Math.ceil(tw(C.list(p.tracks.slice(0,3).map(x=>x.t.label)),F.small)/RW)+14),0);y=Math.max(y,ph+8)}
 if(FS.length&&o.files!==false){y+=tiny?10:14;fy0=y+(tiny?28:30);y=fy0+FS.length*fileH}
 const Hgt=y+10;stage.style.height=Hgt+'px';
 const svg=sv('svg',{width:DW,height:Hgt,'aria-hidden':'true',class:'cv-ink'});stage.append(svg);
 const gBack=sv('g',{}),gHair=sv('g',{}),gStr=sv('g',{class:'cv-str'}),gTop=sv('g',{}),gPath=sv('g',{});svg.append(gBack,gHair,gStr,gTop,gPath);
 const ax=h('div',{cls:'cv-axis'});stage.append(ax);
 axis(ax,gBack,c,Md,o,Hgt,DW);

 /* the strands */
 const LY={};/* track key + person -> y of their lane */
 for(const r of rows){const t=r.t,g=sv('g',{class:'cv-tr','data-k':t.key});gStr.append(g);
  r.lanes.forEach((l,i)=>{const yy=r.ly[i],col=D.col(l.person),lg=sv('g',{'data-who':l.person,class:'cv-ln'});g.append(lg);
   if(!LY[t.key+'|'+l.person])LY[t.key+'|'+l.person]=yy;
   const sits=l.sits;let prev=null;
   for(const s of sits){
    if(prev&&!s.guest&&!prev.guest){const x1=X(prev.to),x2=X(s.from);if(x2-x1>2){const same=M(prev.from)===M(s.from);lg.append(sv('path',{d:`M${x1} ${yy}H${x2}`,class:same?'cv-hair':'cv-quiet',style:same?`stroke:${col}`:''}))}}
    const rb=sitting(s,X,yy,r.isFold?mw*.6:mw,maxN,{tiny,live:c.live,now:Md.now,sg:CV.sg(Md)});
    const e=sv('path',{d:rb.d,class:'tm-s',style:`fill:${col}`});lg.append(e);
    const pat=D.LOOK[l.person]?.pat;if(pat&&rb.w>=3.5&&!s.guest)lg.append(sv('path',{d:`M${X(s.from)+3} ${yy}H${X(s.to)-3}`,class:'tm-pat','stroke-dasharray':pat===1?'10 3':'3 3'}));
    if(!s.guest)prev=s}
   /* an opened track: each session on its own lane, each guest on one under it; what each is, said after its end */
   if(r.unf){const s=l.sess,last=l.sits.at(-1),days=[...new Set(l.sits.map(x=>W.dow(x.from)))],dr=l.sits.some(x=>x.drove);
    const words=l.guestOf?[`${W.Who(l.person)} ${dr&&l.sits.every(x=>x.drove)?'drove':dr?'watched, and drove':'watched'}`,`, ${C.list(days)}`]:[`${W.Who(s.person)==='You'?'Your':W.whose(s.person)} ${C.agentName(s.agent)} on ${s.machine}`,`, ${C.plural(s.prompts,'prompt')}. Open`];
    const lab=l.guestOf?h('span',{cls:'cv-sl g'},words[0],h('span',{},words[1])):h('button',{cls:'cv-sl',on:()=>o.onSession&&o.onSession(s),'aria-label':`${words[0]}${words[1]} it`},words[0],h('span',{},words[1]));
    const lw=tw(words.join(''),F.small)+10;let lx2=X(last.to)+10,ly2=yy-12;if(tiny||lx2+lw>DW){lx2=Math.max(0,Math.min(X(l.sits[0].from),DW-lw));ly2=yy-mw/2-26}
    D.at(lab,lx2,ly2);stage.append(lab);occ.push({x:lx2,y:ly2,w:lw,h:24})}})}
 /* the track names, and what each came to */
 for(const r of rows){const t=r.t;
  const nb=h('button',{cls:'cv-tn'+(r.isFold?' fold':'')+(tiny?' cv-tt':''),'aria-expanded':wk||r.isFold?String(r.unf||false):null,on:()=>r.isFold?o.onFold&&o.onFold():o.onTrack&&o.onTrack(t),'aria-label':trackSay(t,Md,r.isFold)},h('b',{},r.name),r.text?h('span',{cls:r.oneLine?'':'cv-two'},r.text):null);
  D.at(nb,r.lx,r.top);if(!r.oneLine)nb.style.maxWidth=Math.max(160,DW-r.lx)+'px';stage.append(nb);
  const ct=h('div',{cls:'cv-ct'+(r.after?' one':r.after2?'':' under'),'aria-hidden':'true'},h('p',{},r.who.map(([n,s],i)=>[i?', ':'',h('b',{},n),' ',s]),r.after?'. ':null,r.after?r.came:null),r.after?null:h('p',{cls:'m'},r.came));
  D.at(ct,r.ctX,r.ctY);stage.append(ct);
  if(t.beganBefore&&!r.isFold){const x=X(Math.max(Md.P.from,Md.kept_from)),l=r.lanes[0],yy=r.ly[0],xs=X(l.sits[0].from);
   if(xs-x>6)gStr.prepend(sv('path',{d:`M${x} ${yy}H${xs}`,class:'cv-quiet'}));gTop.append(sv('path',{d:`M${x} ${yy-mw/2-4}V${yy+mw/2+4}`,class:'cv-cut'}))}}
 const laneY=(tk,p)=>LY[tk.key+'|'+p];

 /* stitches: a file two people changed close together */
 Md.stitches.forEach((s,i)=>{const ya=laneY(s.A,s.a.person),yb=laneY(s.B,s.b.person);if(ya==null||yb==null)return;
  const x1=X(s.a.at),x2=X(s.b.at),ym=(ya+yb)/2,d=`M${x1} ${ya}C${x1} ${ym} ${x2} ${ym} ${x2} ${yb}`;
  gTop.append(sv('path',{d,class:'tm-halo2'}),sv('path',{d,class:'cv-stitch'}),sv('circle',{cx:x1,cy:ya,r:3.3,class:'tm-knot'}),sv('circle',{cx:x2,cy:yb,r:3.3,class:'tm-knot'}));
  /* a file named once: a second stitch on the same file is drawn, and named only in what it says when pressed */
  const named=tiny||Md.stitches.slice(0,i).some(x=>x.file===s.file),fn=tiny?W.base(s.file):s.file,fl=h('div',{cls:'cv-fl','aria-hidden':'true'},h('span',{cls:'mono'},fn));
  const fw=tw(fn,F.mono)+8,fh=20;
  const xm=(x1+x2)/2,y1=Math.min(ya,yb),y2=Math.max(ya,yb);let spot=null;
  for(const yy of[ym-fh/2,y1+8,y2-fh-8,y1+14,y2-fh-14,...rows.map(r=>r.top-fh-4).filter(v=>v>y1&&v<y2),y2+8,y1-fh-8])for(const xx of[xm+10,xm-10-fw]){const r={x:xx,y:yy,w:fw,h:fh};if(xx>=0&&xx+fw<=DW&&yy>axisH&&!blocked(r)){spot=r;break}if(spot)break}
  for(let k=0;!spot&&k<40;k++){const yy=ym-fh/2+(k%2?1:-1)*Math.ceil(k/2)*7;for(const xx of[xm+10,xm-10-fw,x2+10,x1-10-fw]){const r={x:xx,y:yy,w:fw,h:fh};if(xx>=0&&xx+fw<=DW&&yy>axisH&&!blocked(r)){spot=r;break}}}
  if(!spot)spot={x:Math.min(DW-fw,Math.max(0,xm+10)),y:y2+8,w:fw,h:fh};if(!named){occ.push(spot);D.at(fl,spot.x,spot.y);stage.append(fl)}
  stage.append(hit(x2,yb,tiny,`${s.file}: changed by ${W.who(s.a.person)} in ${s.a.label} at ${W.dw(s.a.at)} ${C.hm(s.a.at)}, and by ${W.who(s.b.person)} in ${s.b.label} at ${C.hm(s.b.at)}. Show both`,()=>o.onMark&&o.onMark('stitch',i),o.open?.kind==='stitch'&&o.open.i===i))});

 /* what one session asked another, and the answer */
 Md.asks.forEach((m,i)=>{const ya=laneY(m.A,m.from.person),yb=laneY(m.B,m.to.person);if(ya==null||yb==null)return;
  const x1=X(m.at),x2=x1+(tiny?8:14),ym=(ya+yb)/2,d=`M${x1} ${ya}C${x1} ${ym} ${x2} ${ym} ${x2} ${yb}`,col=D.col(m.from.person);
  gTop.append(sv('path',{d,class:'tm-halo2'}),sv('path',{d,class:'tm-msg',style:`stroke:${col}`}),sv('circle',{cx:x1,cy:ya,r:2.8,style:`fill:${col}`,class:'tm-dot'}));
  const waitsMe=!m.answered&&m.to.person===me;
  if(m.answered)gTop.append(sv('circle',{cx:x2,cy:yb,r:4.6,class:'tm-dot',style:`fill:${D.col(m.answer.person)}`}));
  else if(waitsMe)gTop.append(sv('rect',{x:x2-2.5,y:yb-9,width:5,height:18,rx:2,class:'tm-blk'}));
  else gTop.append(D.ring(x2,yb,D.col(m.to.person),4.4));
  stage.append(hit(x2,yb,tiny,`${W.cap(W.whose(m.from.person))} ${m.from.label} asked ${W.whose(m.to.person)} ${m.to.label}, ${W.dw(m.at)} ${C.hm(m.at)}. ${m.answered?`${W.Who(m.answer.person)} answered ${W.span(m.answer.at-m.at)} later`:'No answer yet'}. Read it`,()=>o.onMark&&o.onMark('ask',i),o.open?.kind==='ask'&&o.open.i===i))});

 /* what an agent asked a person to allow */
 Md.approvals.forEach((r,i)=>{const ya=laneY(r.A,r.person);if(ya==null)return;const x=X(r.at),y1=ya-mw/2-2,y2=ya-mw/2-(tiny?12:15),col=D.col(r.person);
  gTop.append(sv('path',{d:`M${x} ${y1}V${y2}`,class:'tm-halo2'}),sv('path',{d:`M${x} ${y1}V${y2}`,style:`stroke:${col};stroke-width:2;stroke-linecap:round`}));
  if(r.answer==='allowed')gTop.append(sv('circle',{cx:x,cy:y2-3,r:3.6,class:'tm-dot',style:`fill:${D.col(r.by)}`}));
  else if(r.answer==='refused')gTop.append(sv('path',{d:`M${x-5} ${y2-1}H${x+5}`,class:'cv-no'}));
  else gTop.append(D.ring(x,y2-3,'var(--mid)',3.4));
  stage.append(hit(x,y2-2,tiny,`${W.cap(W.whose(r.person))} agent in ${r.where} asked to run ${r.summary}, ${W.dw(r.at)} ${C.hm(r.at)}. ${answerSay(r)}. Show it`,()=>o.onMark&&o.onMark('approval',i),o.open?.kind==='approval'&&o.open.i===i,true))});

 /* what changed most: each file a row on the same clock, a mark of its person's colour at each change */
 if(FS.length&&o.files!==false){const hd=h('h3',{cls:'cv-fh'},'What changed most',Md.filesChanged>FS.length?h('span',{},`, of ${C.plural(Md.filesChanged,'file')}`):null);D.at(hd,0,fy0-(tiny?30:34));stage.append(hd);
  FS.forEach((f,i)=>{const yy=fy0+i*fileH+(tiny?30:fileH/2);svg.append(sv('path',{d:`M0 ${yy}H${DW}`,class:'cv-frow'}));
   for(const[t,p]of f.at){const x=X(t);svg.append(sv('rect',{x:x-1.3,y:yy-6,width:2.6,height:12,rx:1.2,style:`fill:${D.col(p)}`,'data-who':p,class:'cv-tick'}))}
   for(const s of Md.stitches.filter(s=>s.file===f.file)){const x1=X(s.a.at),x2=X(s.b.at);svg.append(sv('path',{d:`M${x1} ${yy+10}H${x2}`,class:'cv-stitch'}),sv('circle',{cx:x1,cy:yy+10,r:2.6,class:'tm-knot'}),sv('circle',{cx:x2,cy:yy+10,r:2.6,class:'tm-knot'}))}
   const cut=f.file.lastIndexOf('/')+1,ppl=Object.entries(f.by).sort((a,b)=>b[1]-a[1]);
   const nm=h('div',{cls:'cv-fn'+(RW?'':' in'),'aria-label':`${f.file}: ${C.plural(f.n,'change')}, ${ppl.map(([p,n])=>`${W.who(p)} ${n}`).join(', ')}`},h('code',{cls:'mono'},h('span',{},f.file.slice(0,cut)),h('b',{},f.file.slice(cut))),h('small',{},` ${C.plural(f.n,'change')}`));
   if(RW)D.at(nm,DW+GR,yy-10,{w:RW});else D.at(nm,0,yy-(tiny?30:fileH-4));stage.append(nm)})}

 /* the people: who worked how long, level with the tracks on the right; under the drawing when narrow */
 if(RW){const pc=h('div',{cls:'cv-people'+(Md.people.length>9?' many':'')});D.at(pc,DW+GR,axisH+(tiny?18:22)-4,{w:RW});pc.append(...peopleList(Md,o));stage.append(pc)}

 /* one person's path through the period: a hair from each of their stretches to the next, where they moved */
 if(o.focus){const P=Md.people.find(p=>p.person===o.focus);if(P){const col=D.col(P.person);let prev=null;
  for(const s of P.sits.filter(x=>!x.guest||true)){const yy=laneY(s.track,P.person);if(yy==null)continue;
   if(prev&&prev.track!==s.track){const x1=X(prev.to),y1=laneY(prev.track,P.person),x2=X(s.from);if(x2>=x1+6){const d=`M${x1} ${y1}C${x1+(x2-x1)*.6} ${y1} ${x2-(x2-x1)*.6} ${yy} ${x2} ${yy}`;gPath.append(sv('path',{d,class:'tm-halo2'}));gPath.append(D.drawIn(sv('path',{d,class:'cv-path',style:`stroke:${col}`})))}}
   prev=s}}
  for(const g of stage.querySelectorAll('.cv-ln'))if(g.dataset.who===o.focus)g.classList.add('keep');for(const g of stage.querySelectorAll('.cv-tick'))if(g.dataset.who===o.focus)g.classList.add('keep')}
 return{node:stage,DW,RW,GR,c,rows,X,height:Hgt,laneY,roomY}};

/* a target to press over a small mark: 24 px, 44 at 400 */
function hit(x,y,tiny,label,on,open,up){const s=tiny?44:24,b=h('button',{cls:'cv-hit','aria-label':label,'aria-expanded':String(!!open),on});D.at(b,x-s/2,y-s/2);b.style.width=b.style.height=s+'px';return b}
const answerSay=r=>r.answer==='allowed'?`${W.Who(r.by)} allowed it`:r.answer==='refused'?`${W.Who(r.by)} refused it${r.note?`: \u201c${r.note}\u201d`:''}`:r.answer==='timeout'?'Nobody answered in 5 minutes, so it was refused':'No answer yet';
CV.answerSay=answerSay;
function cameTo(t,Md,full){const P=Md.P,wk=P.kind==='week',live=P.live&&!t.ended&&t.last>=Md.now-40*60000;
 const f=W.names(t.files.slice(0,2).map(x=>x.file));
 const thisWk=W.period('week',Md.now,Md.now).from,nxt=t.goesOn&&(wk?(t.goesOn>=thisWk?'into this week':'in a later week'):(M(t.goesOn)===Md.P.to?'the next day':`on ${W.dow(t.goesOn)}`));
 const end=t.cutOff?`Not read after ${wk?W.dw(Md.cut)+' ':''}${C.hm(Md.cut)}`:live?'Still going':t.goesOn?`Went on ${nxt}`:t.ended?`Ended ${wk&&!full?W.dow(t.endedAt):(wk?W.dw(t.endedAt)+' ':'')+C.hm(t.endedAt)}`:`Quiet since ${wk&&!full?W.dow(t.last):(wk?W.dw(t.last)+' ':'')+C.hm(t.last)}`;
 /* a week names the day it ended; the files it changed most are in "What changed most" and in its name, said */
 if(wk&&!full)return`${end}.`;
 return`${end}.${f.length?` Most changed: ${C.list(f)}.`:' Nothing changed.'}`}
CV.cameTo=cameTo;
function trackSay(t,Md,fold){const who=C.list(t.lanes.map(l=>`${W.who(l.person)} ${W.span(l.ms)}`));
 if(fold)return`${t.label}: ${t.text}. ${W.cap(who)}. Show them`;
 return`${t.label}${t.text?`, ${t.text.replace(/\.$/,'')}`:''}. ${W.cap(who)}. ${cameTo(t,Md,true)} ${Md.P.kind==='week'?'Show its sessions':'Open the session'}`}
/* the small pieces of work, as one */
function foldTrack(ts,Md){const lanes=new Map();for(const t of ts)for(const l of t.lanes){const e=lanes.get(l.person)||{person:l.person,sits:[],ms:0};e.sits.push(...l.sits.filter(x=>!x.guest));e.ms+=l.ms;lanes.set(l.person,e)}
 for(const l of lanes.values()){l.sits.sort((a,b)=>a.from-b.from)}
 const ls=[...lanes.values()].sort((a,b)=>b.ms-a.ms).slice(0,6);
 return{key:'__fold',label:`${W.cap(W.count(ts.length))} smaller pieces of work`,text:`${ts.length>3?`${ts.slice(0,2).map(t=>t.label).join(', ')} and ${ts.length-2} more`:C.list(ts.map(t=>t.label))}: ${W.span(ts.reduce((n,t)=>n+t.ms,0))}`,lanes:ls,sessions:ts.flatMap(t=>t.sessions),first:Math.min(...ts.map(t=>t.first)),last:Math.max(...ts.map(t=>t.last)),ended:true,endedAt:Math.max(...ts.map(t=>t.endedAt)),files:[],ms:ts.reduce((n,t)=>n+t.ms,0)}}

/* the clock's words: each day (a button that opens it) or the hours, and now */
function axis(ax,g,c,Md,o,Hgt,DW){const wk=Md.P.kind==='week';
 if(wk){c.days.forEach((d,i)=>{const[a,b]=c.cell[i],kn=c.kn(d),g6=new Date(d).getDay(),t=o.tiny?(g6===0||g6===6?String(new Date(d).getDate()):`${W.dw(d).charAt(0)} ${new Date(d).getDate()}`):W.dayShort(d);
   const bt=h('button',{cls:'cv-day'+(kn?'':' nk')+(o.tiny?' cv-tt':''),on:()=>o.onDay&&o.onDay(d),'aria-label':`Open ${W.dayFull(d)}`},t);D.at(bt,a,o.tiny?null:0,{w:o.tiny?Math.max(24,b-a):null});ax.append(bt);
   if(i)g.append(sv('path',{d:`M${a-c.gap/2} ${26}V${Hgt-4}`,class:'tm-gap'}));
   if(!kn){const nt=h('span',{cls:'cv-nk'},'Not kept');D.at(nt,a,o.tiny?44:52);ax.append(nt)}})}
 else{const span=c.h1-c.h0,step=span>12?3:span>(o.tiny?6:9)?2:1;let last=-1e9;
  for(let hh=Math.ceil(c.h0);hh<=Math.floor(c.h1);hh+=step){const x=c.X(c.days[0]+hh*HOUR);if(c.live&&c.nowX-x<(o.tiny?44:60))continue;if(x-last<44)continue;last=x;const t=h('span',{cls:'tm-t'+(hh===Math.ceil(c.h0)?' st':x>DW-30?' en':'')},`${String(hh).padStart(2,'0')}:00`);D.at(t,x,0);ax.append(t);g.append(sv('path',{d:`M${x} 26V${Hgt-4}`,class:'cv-hr'}))}}
 if(c.live){const x=c.nowX;g.append(sv('path',{d:`M${x} 26V${Hgt-4}`,class:'tm-now'}));const t=h('span',{cls:'tm-t now en'},C.hm(Md.now));D.at(t,x,0);t.style.transform=x>DW-30?'translateX(-100%)':'translateX(-50%)';ax.append(t)}
 /* where this computer's memory begins */
 if(Md.unknown&&!Md.unknown.all){const x=c.X(Md.kept_from);g.append(sv('path',{d:`M${x} 30V${Hgt-4}`,class:'cv-cutl'}))}
 if(Md.cut){const x=c.X(Md.cut);g.append(sv('path',{d:`M${x} 30V${Hgt-4}`,class:'cv-cutl'}),sv('path',{d:`M${x-5} ${Hgt-10}L${x+5} ${Hgt}`,class:'cv-cut'}));const l=h('span',{cls:'cv-nk'},`Not read after ${C.hm(Md.cut)}`);D.at(l,x+8,34);ax.append(l)}}

/* the people column: name, hours, and where the hours went */
function peopleList(Md,o){const many=Md.people.length>9;
 return Md.people.map(p=>{const on=o.focus===p.person;
  let strip=null;if(!many&&Md.P.kind==='week'&&o.strip!==false){const SW=o.stripW||220,c=CV.clock(Md,0,SW,{tiny:true}),s=D.svg(SW,12);s.classList.add('cv-strip');
   for(const x of p.sits){const a=c.X(x.from),b2=Math.max(a+1.6,c.X(x.to));s.append(D.fibre(`M${a} 6H${b2}`,D.col(p.person),x.guest?2:5,{dash:D.dash(p.person)}))}
   c.cell.slice(1).forEach(([a])=>s.append(sv('path',{d:`M${a-c.gap/2} 0V12`,class:'tm-gap'})));strip=h('span',{cls:'cv-sw'},s);strip.style.width=SW+'px'}
  const b=h('button',{cls:'cv-p'+(on?' on':''),'aria-pressed':String(on),on:()=>o.onPerson&&o.onPerson(p.person),'aria-label':`${W.Who(p.person)}: ${W.span(p.ms)}, in ${C.list(p.tracks.map(x=>x.t.label))}. ${on?'Show everyone again':'Follow '+(p.person===C.me()?'yourself':p.person)}`},
   h('span',{cls:'l1'},many?h('span',{cls:'cv-sw2'},(()=>{const g=D.svg(18,10);g.append(D.fibre('M1 5H17',D.col(p.person),4,{dash:D.dash(p.person)}));return g})()):null,h('b',{},W.Who(p.person)),h('span',{cls:'d'},W.span(p.ms,true))),strip,many?null:h('span',{cls:'x'},C.list(p.tracks.slice(0,3).map(x=>x.t.label))+(p.tracks.length>3?` and ${p.tracks.length-3} more`:'')));
  b.style.setProperty('--who',D.col(p.person));return b})}
CV.peopleList=peopleList;
}
