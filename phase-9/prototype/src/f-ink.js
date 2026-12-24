/* =================================================================== INK
   The Team clock, reused by every screen that has days to show: 13 days (weekend days half as wide), a fine gap, today
   until now. A thread is a hair that swells over the hours of each day with work and along today's stretches. */
function clock9(x0,x1,o={}){
 const tiny=innerWidth<560,W=x1-x0,histW=Math.round(W*(o.hist??.42)),gapW=tiny?10:o.gap??26;
 const units=HDAYS.reduce((s,d)=>s+(WKND.has(d)?.5:1),0),cell={};let cx=x0;
 for(const d of HDAYS){const w=(WKND.has(d)?.5:1)*histW/units;cell[d]=[cx,cx+w];cx+=w}
 const T0=mins(o.t0||'08:00'),TN=mins(NOWT),tx0=x0+histW+gapW;
 const X=t=>tx0+(mins(t)-T0)/(TN-T0)*(x1-tx0);
 const XD=(d,t)=>{const[a,b]=cell[d],u=tiny?(mins(t)<13*60?0:1):Math.max(0,Math.min(1,(mins(t)-8*60)/(12*60)));return a+1.5+(b-a-3)*u};
 return{x0,x1,cell,X,XD,histW,gapW,tx0,nowX:x1,gx:x0+histW+gapW/2,T0,TN,tiny};
}
/* the clock's words: the first day and each Monday, the hours of today, and now */
function axis9(box,c,y,o={}){
 const lab=(x,t,cl='')=>box.append(h('span',{cls:'tm-t '+cl,css:`left:${x}px;top:${y}px`},t));
 lab(c.cell[9][0],'9 Dec','st');
 for(const d of HDAYS)if(DOW(d)==='Mon'&&c.cell[d][0]-c.x0>(c.tiny?40:56)&&c.cell[d][0]<c.x0+c.histW-30)lab(c.cell[d][0],String(d),'st');
 const pxh=(c.nowX-c.tx0)/((c.TN-c.T0)/60),step=pxh<26?4:pxh<(c.tiny?44:60)?2:1;
 for(let m=Math.ceil(c.T0/60)*60;m<c.TN;m+=60*step){const x=c.X(fmt(m));if(c.nowX-x>(c.tiny?34:50)&&x-c.tx0>(o.first??-1))lab(x,fmt(m))}
 lab(c.nowX,o.now||NOWT,'now');
}
/* the now line and the fine line between the days and today */
function lines9(g,c,y0,y1){g.append(sv('line',{x1:c.nowX,x2:c.nowX,y1:y0,y2:y1,class:'tm-now'}),sv('line',{x1:c.gx,x2:c.gx,y1:y0,y2:y1,class:'tm-gap'}))}
/* one thread. hist: day -> [first, last]; today: [[from, to or null, [moments]]]; stop: x where Huddle stopped seeing it */
function thread9(g,c,y,o){
 const hair=o.hair??(c.tiny?1:1.25),HW=o.HW??(c.tiny?4.6:7),SW=o.SW??4,ramp=9,col=o.col;
 const from=o.from??c.x0,to=o.to??c.nowX,pts=[];
 for(let x=from;x<=to+.01;x+=1.5){let w=hair;
  for(const s of o.today||[]){const a=c.X(s[0]),b=s[1]?c.X(s[1]):1e9;if(x>=a-ramp&&x<=b+ramp){const u=Math.min(sst((x-a)/ramp+1),s[1]?sst((b-x)/ramp+1):1);w=Math.max(w,hair+(SW-hair)*u+(s[2]&&x>=a&&x<=b?bumps9(x,s[2].map(c.X),3.5,5)*sst((x-a)/ramp)*(s[1]?sst((b-x)/ramp):1):0))}}
  pts.push({x,y,w})}
 /* past days: one bead with round ends over the hours of each day with sessions */
 if(o.hist)for(const d of HDAYS){const r=o.hist[d];if(!r||!c.cell[d])continue;const a=Math.max(c.XD(d,r[0]),from),b=Math.max(c.XD(d,r[1]),a+HW*.9);if(o.stop!=null&&a>o.stop)continue;
  g.append(sv('rect',{x:a,y:y-HW/2,width:b-a,height:HW,rx:HW/2,style:`fill:${col}`,class:'tm-s'}))}
 const live=o.stop==null?pts:pts.filter(q=>q.x<=o.stop-3);
 if(live.length>1)g.append(sv('path',{d:ribbon9(live),style:`fill:${col}`,class:'tm-s'}));
 if(o.stop!=null){const rest=pts.filter(q=>q.x>=o.stop+3).map(q=>({...q,w:hair}));if(rest.length>1)g.append(sv('path',{d:ribbon9(rest),style:'fill:var(--life)',class:'tm-s'}))}
 return pts;
}
/* a hair that leaves one point and settles on a row, as the Team's threads do */
const settle9=(x1,y1,x2,y2)=>{const dx=Math.max(30,(x2-x1)*.55);return`M${x1} ${y1}C${x1+dx} ${y1} ${x2-dx} ${y2} ${x2} ${y2}`};

/* =================================================================== REPOSITORIES (or folders) on this computer
   Each is a thread of your own sessions in it, on the Team clock. In "make a project" the chosen ones bend into one
   strand, the project, whose name is typed where that strand runs; the others stay hairs that end at now. */
const REPOS=[
 {n:'acme/billing',c:'6 sessions here',hist:{14:['10:00','12:30'],15:['09:30','11:00'],17:['14:00','17:20'],21:['10:10','12:00']},today:[['11:10','12:40']],on:1},
 {n:'acme/payments',c:'31 sessions here, in payments-api',hist:CC_HIST,today:[['09:00',null],['12:10',null]],on:0},
 {n:'acme/web',c:'4 sessions here',hist:{9:['13:00','15:10'],10:['09:00','10:30'],16:['15:00','17:40']},today:[],on:0}];
function repoDraw(W,mode,rows=REPOS,o={}){
 const narrow=innerWidth<900,tiny=innerWidth<560,box=h('div',{cls:'rp9'});
 const labW=narrow?0:250,nowX=o.now||(narrow?W-(mode==='none'?16:70):Math.round(W*(mode==='none'?.6:.56))),knot=o.knot||nowX+(narrow?40:110);
 const c=clock9(labW,nowX,{hist:.45});
 const P=narrow?74:72,y0=narrow?86:62,Hh=y0+(rows.length-1)*P+(narrow?40:46);
 const svg=sv('svg',{width:W,height:Hh,'aria-hidden':'true',class:'tm-ink'});box.append(svg);box.style.height=Hh+'px';
 const gB=sv('g',{}),gM=sv('g',{}),gT=sv('g',{});svg.append(gB,gM,gT);
 axis9(box,c,0);lines9(gB,c,24,Hh-10);
 const yP=y0+(rows.length-1)*P/2;
 const draw=()=>{gM.replaceChildren();gT.replaceChildren();
  rows.forEach((r,i)=>{const y=y0+i*P,ty=narrow?y+18:y,on=mode!=='project'||r.on;
   thread9(gM,c,ty,{col:on?C(ME):'var(--bar)',hist:r.hist,today:r.today,SW:on?4.5:2.5,HW:on?7:4});
   if(mode==='project'&&r.on){if(o.one)rows.forEach(q=>{if(q!==r)q.on=0});const d=`M${c.nowX} ${ty}C${c.nowX+(knot-c.nowX)*.55} ${ty} ${knot-(knot-c.nowX)*.45} ${yP} ${knot} ${yP}`;gM.append(sv('path',{d,class:'tm-halo'}),fibre(d,C(ME),3))}
  });
  if(mode==='project'){const n=rows.filter(r=>r.on).length;if(n&&o.slot){gM.append(fibre(`M${knot} ${yP}H${o.slot-8}`,C(ME),1.5));gT.append(ring(o.slot,yP,C(ME),5.5))}else if(n){gM.append(fibre(`M${knot} ${yP}H${W-4}`,C(ME),6));gT.append(sv('circle',{cx:knot,cy:yP,r:4,style:`fill:${C(ME)}`}))}}
 };
 if(o.slotLabel&&o.slot)box.append(h('span',{cls:'kl',css:`left:${o.slot+12}px;top:${yP-10}px`},h('b',{},o.slotLabel)));
 rows.forEach((r,i)=>{const y=y0+i*P;
  const b=h('button',{cls:'rp9-r'+(mode==='project'&&!r.on?' off':''),css:`left:0;top:${y-(narrow?22:23)}px`,'aria-pressed':mode==='project'?String(!!r.on):null,on:mode==='project'?()=>{if(o.one)rows.forEach(q=>q.on=0);r.on=o.one?1:!r.on;$$('.rp9-r',box).forEach((x,j)=>{x.classList.toggle('off',!rows[j].on);x.setAttribute('aria-pressed',String(!!rows[j].on))});draw();o.pick&&o.pick(r)}:null},h('b',{cls:'mono'},r.n),h('span',{},r.c));
  box.append(b)});
 draw();
 return{box,knot,yP,nowX,Hh};
}

/* who came in through you, and the open slot for the next one: a hair of your own from 2 Nov to now; each person or
   computer you let in leaves it at the day they came (signed, with a time) and settles on a row with its name */
function admit9(items,slot,o={}){
 const W=o.W||340,P=24,Hh=22+items.length*P,box=h('div',{cls:'adm9',css:`height:${Hh}px`});
 const svg=sv('svg',{width:W,height:Hh,'aria-hidden':'true',class:'tm-ink'});box.append(svg);
 const xe=W-150,X=d=>4+d/DAYS*(xe-4),y0=9;
 svg.append(fibre(`M4 ${y0}H${xe-6}`,C(ME),o.mine?3:1.5));
 /* newest on top, so no branch crosses another */
 [...items].sort((a,b)=>b[1]-a[1]).forEach(([n,d,t,col],i)=>{const y=y0+(i+1)*P,x=X(d),cc=col||C(n),x2=Math.min(x+44,xe-4);svg.append(fibre(settle9(x,y0,x2,y)+`H${xe}`,cc,2.2),sv('circle',{cx:x,cy:y0,r:2.6,style:`fill:${cc}`}));
  box.append(h('span',{cls:'kl',css:`left:${xe+10}px;top:${y-9}px`},h('b',{},n),' ',t))});
 if(slot){svg.append(ring(xe,y0,slot[1]||'var(--dot)',4.2));box.append(h('span',{cls:'kl',css:`left:${xe+10}px;top:${y0-9}px`},slot[0]))}
 return box;
}

/* =================================================================== THE RELAY: asked once, by whoever starts the team
   Three ways, nothing chosen until the person chooses. Each is a hair from one point; the chosen one is inked and its one
   follow-up opens under the three. No public relay exists anywhere in Huddle: the words say so once, in the lede. */
const RELAY_OPT=[
 ['pc','One of our computers','Huddle on it carries traffic for acme\u2019s computers, and only theirs. It must stay on, where everyone can reach it.'],
 ['own','Our own server','A relay set up once for everyone, for example in your cloud. You paste its address.'],
 ['none','None yet','Only computers that reach each other directly connect: on one network, or over one VPN.']];
function relayAsk(o){
 const narrow=innerWidth<720,L=narrow?40:64,P=narrow?118:84,box=h('div',{cls:'ra9',css:`height:${3*P-14}px`}),col=C(ME);
 const svg=sv('svg',{width:L,height:3*P,'aria-hidden':'true',class:'tm-ink'});box.append(svg);
 const ys=[0,1,2].map(i=>i*P+14),yc=ys[1],paths=[];
 RELAY_OPT.forEach(([key,t,x],i)=>{const on=o.choice===key;
  const p=fibre(settle9(5,yc,L-12,ys[i]),on?col:'var(--bar)',on?3:1.5);paths.push(p);svg.append(p);
  const b=h('button',{cls:'opt'+(o.choice&&!on?' off':''),css:`left:${L}px;top:${ys[i]-14}px`,'aria-pressed':String(on),on:()=>o.onPick(key)},h('b',{},t),h('span',{},x));
  b.onmouseenter=b.onfocus=()=>{if(!on){p.style.stroke=col;p.style.strokeWidth=3}};b.onmouseleave=b.onblur=()=>{if(!on){p.style.stroke='var(--bar)';p.style.strokeWidth=1.5}};
  box.append(b)});
 if(!o.lead)svg.append(sv('circle',{cx:5,cy:yc,r:4,style:`fill:${col}`}));
 const f=h('div',{cls:'ra9f',css:`margin-left:${L}px`}),go2=o.done;
 const mark=(kind)=>{const s=sv('svg',{width:34,height:14,'aria-hidden':'true',class:'ra9m'});s.append(fibre('M2 7H'+(kind==='ok'?26:20),kind==='ok'?col:'var(--life)',kind==='ok'?3:1.5));
  if(kind==='ok')s.append(sv('circle',{cx:28,cy:7,r:4,style:`fill:${col}`}));else s.append(sv('line',{x1:24,x2:24,y1:1,y2:13,class:'tm-cut'}));return s};
 if(o.choice==='pc')f.append(
  h('p',{cls:'sent2'},'Run it on ',pick('alice-laptop, this computer',['alice-laptop, this computer']),'. Teammates reach it at ',h('input',{cls:'f9 sm mono ra9in',value:'alice-laptop.tail4f2a.ts.net','aria-label':'The address teammates reach it at'}),'.'),
  say(o.ctx==='start'?'Only acme\u2019s computers are let in. Whether teammates reach it shows when the first one joins; if they cannot, the Team page says who.':'Only acme\u2019s computers are let in. While it sleeps, computers that need it cannot connect.','m'));
 if(o.choice==='own'){const inp=h('input',{cls:'f9 sm mono ra9in',value:'relay.acme.dev','aria-label':'The relay\u2019s address'});
  f.append(h('p',{cls:'sent2'},'Its address: ',inp,' ',o.test?null:btn('Test it',()=>o.onTest&&o.onTest('ok'),'k o s'),' ',o.test||!o.onTest?null:proto('the test fails',()=>o.onTest('bad'))));
  if(o.test==='ok')f.append(h('p',{cls:'ra9r'},mark('ok'),h('span',{},h('b',{},'Reached relay.acme.dev in 38 ms.'),' It is a Huddle relay, and it lets in only computers of teams set to use it.')));
  if(o.test==='bad')f.append(h('p',{cls:'ra9r'},mark('bad'),h('span',{},h('b',{},'relay.acme.dev did not answer.'),' Nothing answered at that address on port 443. Check the address, that the server runs, and that its firewall lets computers in.')),h('div',{cls:'row9'},btn('Test again',()=>o.onTest&&o.onTest('ok'),'k o'),lnk('None yet, for now',()=>o.onPick('none'))))}
 if(o.choice==='none')f.append(say('Computers that cannot reach each other directly do not connect, and the Team page says which. You can add a relay later, on This computer.','m'));
 const ready=o.choice&&!(o.choice==='own'&&o.test!=='ok');
 if(o.ctx==='start'&&ready)f.append(h('div',{cls:'row9'},btn('Start acme',go2)));
 if(o.ctx==='more'&&ready&&o.extra)f.append(o.extra);
 return h('div',{},o.q?h('p',{cls:'say',css:`margin:0 0 0 ${L}px;font-weight:600`},o.q):null,box,f);
}
