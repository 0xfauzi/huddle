'use strict';
/* The session screen, built as page.js builds it: main#map.session as a grid (a gutter, one column per turn, the right
   column), the same classes, so page.css gives it the page's own type, sizes and buttons. The braid is draw.js's
   D.braid; rings, waits, threads and names are draw.js's marks. What is new in the design (people's states at the
   ends of their strands, words as written, writing marks, knocks, points, the endings of suggestions, asking for the
   wheel, "Since you left") is drawn with the same classes and marks, never with a mark of its own. */
const ROOM={};
{
const C=HUD.core,{h,sv,col,tint}=C,D=HUD.draw;
const TINY=()=>innerWidth<560,NARROW=()=>innerWidth<900;
const f1=v=>(+v).toFixed(1);
const H1=165;

/* ---- small builders the moments use ---- */
ROOM.btn=(t,c='k o s',o={})=>h('button',{cls:c,...o},t);
ROOM.lnk=(t,o={})=>h('button',{cls:'lnk',...o},t);
ROOM.mono=t=>h('span',{cls:'mono'},t);
/* a black box: what waits for you (the page's .stop: Claude's request is the same kind of thing) */
ROOM.stop=({lab,p,h3,cmd,more,btns,note,label,form})=>h('section',{cls:'stop','aria-label':label||'Waits for you'},
 lab?h('p',{},lab):null,h3?h('h3',{},h3):null,p?h('p',{cls:'morex'},p):null,cmd?h('div',{cls:'cmd mono'},cmd):null,more?h('p',{cls:'morex'},more):null,form||null,
 btns&&btns.length?h('div',{cls:'btns'},btns):null,note?h('p',{cls:'inherit'},note):null);
/* a teammate's words in the right column, behind a rule of their colour (the page's .q, suggestions) */
ROOM.q=(who,{small,p,code,small2,btns,links,cls})=>{const e=h('div',{cls:'q'+(cls?' '+cls:'')},small?h('small',{},small):null,code?h('pre',{cls:'code9q mono'},code):null,p?h('p',{},p):null,btns&&btns.length?h('div',{},btns):null,links&&links.length?h('div',{cls:'lk9'},links):null,small2?h('small',{cls:'s2'},small2):null);e.style.setProperty('--who',col(who));return e};
/* a quiet line of words, grey: what happened, said once */
ROOM.said=(t,o={})=>h('p',{cls:'say9'+(o.ink?' ink':'')},t);
/* the code for Huddle's window, as draw.js shows it */
ROOM.wcode=(code,what)=>D.wcode(code,what);

/* ---- the layout ---- */
/* columns: px widths of the gutter, each turn, the right column (and on a phone the names' column) */
function columns(v){const W=innerWidth,tiny=TINY(),narrow=NARROW();const pad=narrow?16:28;const total=W-pad;
 const gut=tiny?16:narrow?120:172,right=tiny?146:narrow?250:340,n=v.turns.length;
 const area=total-gut-right;
 /* the newest turn is wide; in the Session view the two before it are columns of their own, read whole (never cut
    with dots); every earlier turn, and on a phone or in the Turn view every turn before the newest, is a narrow strip */
 const wideOld=(tiny||v.level==='turn')?0:Math.min(2,n-1);
 const strip=v.turns.map((t,i)=>i<n-1&&i<n-1-wideOld);
 const nS=strip.filter(Boolean).length,sw=nS?Math.min(tiny?22:30,(area*.3)/nS):0,ow=wideOld?Math.min(220,((area-sw*nS)*.55)/wideOld):0;
 let ws=v.turns.map((t,i)=>i===n-1?0:strip[i]?sw:ow);
 /* a phone: a turn in which nothing happens on the strands is a sliver; one with a handover, someone coming or going, or
    a suggestion has the room its marks need, so no crossing is squeezed and no ring sits in another */
 if(tiny&&n>1){const need=v.turns.map(()=>5),add=(i,w)=>{if(i!=null&&i<n-1)need[i]+=w};for(const d of v.drives)add(d.turn,12);for(const g of v.gaps||[]){add(g.from.turn,15);if(g.to)add(g.to.turn,15)}for(const m of v.members)add(m.turn,8);for(const b of v.bells||[])add(b.turn,v.drives.some((d,j)=>j&&d.turn===b.turn)?16:9);
  /* the newest turn is wide enough for its own marks, more so when the wheel went back in it */
  const N=n-1,late=64+(v.drives.some((d,j)=>j&&d.turn===N)?10:0)+(v.bells||[]).filter(b=>b.turn===N).length*14+(v.gaps||[]).filter(g=>g.from.turn===N).length*8;
  const all=need.slice(0,-1).reduce((a,b)=>a+b,0),k=Math.min(1.25,(area-late)/all);ws=need.map((w,i)=>i===n-1?0:w*k)}
 /* wider: the narrow strips share their room by what happens in them, so that someone leaving and coming back, or taking
    the wheel, has the space its marks need and no two rings touch */
 if(!tiny&&nS>1){const need=ws.map(()=>20),add=(i,w)=>{if(i!=null&&strip[i])need[i]+=w};for(const d of v.drives)add(d.turn,14);for(const g of v.gaps||[]){add(g.from.turn,16);if(g.to)add(g.to.turn,16)}for(const m of v.members)add(m.turn,6);for(const b of v.bells||[])add(b.turn,10);
  const all=need.reduce((a,b,i)=>a+(strip[i]?b:0),0),k=Math.min(1.15,area*.3/all);ws=ws.map((w,i)=>strip[i]?need[i]*k:w)}
 let used=ws.reduce((a,b)=>a+b,0);
 /* the newest column opens when its turn begins: it slides in from nothing (v.open, 0 to 1) */
 const op=v.open??1;if(n>1&&op<1){const last=area-used;ws[n-2]=ws[n-2]+last*(1-op);used=ws.reduce((a,b)=>a+b,0)}
 ws[n-1]=area-used;
 return{gut,right,ws,pad,strip}}
/* a command, said in a cell: each word kept whole on its line, so "--durations=5" never breaks at its hyphens */
const cmdWords=s=>String(s).split(' ').flatMap((w,i)=>[i?' ':null,h('span',{cls:'nb9'},w)]).filter(x=>x!=null);
/* the width of a number in the band's type (600 12px Host), as page.js measures it */
const ruler=document.createElement('canvas').getContext('2d');const wide12=t=>{ruler.font='600 12px Host';return ruler.measureText(t).width};

ROOM.render=(root,v0)=>{let v=v0;
 const tiny=TINY(),narrow=NARROW();C.setMe(v.me);
 document.title=v.tab||'Huddle';
 /* header */
 const H=root.querySelector('header');H.replaceChildren(
  h('h1',{},v.title),
  h('p',{id:'where'},v.project?h('button',{id:'up'},v.project):null,v.where||'',v.whereLnk?[' ',h('button',{cls:'lnk wl9'},v.whereLnk)]:null),
  v.leave?h('button',{id:'leave'},v.leave):null,
  h('nav',{id:'zoom','aria-label':'Zoom'},['Team','Project','Session','Turn','File'].map(z=>h('button',{'data-z':z.toLowerCase(),'aria-pressed':String(z===(v.zoom||'Session'))},z))));
 const M=root.querySelector('#map');M.replaceChildren();M.className='session'+(tiny?' tiny':'')+(v.level==='turn'?' turn9':'');
 const L=columns(v),n=v.turns.length,last=n+2;/* grid column of the right column */
 /* row 1 is one height in every moment and for everyone: the box as it stands empty (label, two lines, its buttons),
    which is what page.css gives the agreed session-1440. Titles stand on its foot, right over the strands. What anyone
    writes never moves the strands: the box grows upwards by one line, then scrolls inside itself (THEME 3). Only the
    Turn, whose title is the headline, takes the height of its words, as the agreed turn-1440 does */
 M.style.gridTemplateRows=tiny?'minmax(126px,auto) 140px repeat(calc(var(--n) + 2),auto) 1fr':`${v.level==='turn'?`minmax(${H1}px,auto)`:H1+'px'} 140px repeat(var(--n),auto) 1fr`;
 M.style.gridTemplateColumns=[L.gut,...L.ws,...(tiny?[L.right]:[L.right])].map(x=>x+'px').join(' ');
 /* a row stands only where a column that is read has something in it (THEME: no empty rows) */
 const says=v.turns.some((t,i)=>!L.strip[i]&&(t.said||t.saidEl)),runs=v.turns.some((t,i)=>!L.strip[i]&&t.ran);
 const nf=v.files.length,ROWS=nf+(says?1:0)+(runs?1:0)+(v.msgs?1:0);
 M.style.setProperty('--n',String(ROWS+(tiny?2:0)));
 const r0=tiny?5:3;/* first row under the braid */
 const at=(e,r,c,r2,c2)=>{e.style.gridArea=`${r} / ${c}${r2!=null||c2!=null?` / ${r2??'auto'}`:''}${c2!=null?` / ${c2}`:''}`;return e};
 /* x of each turn's column in the drawing */
 const X=[];{let x=L.gut;for(const w of L.ws){X.push([x,x+w]);x+=w}}
 const right0=L.gut+L.ws.reduce((a,b)=>a+b,0);

 /* row 1: what was asked, each turn over its column; the newest large */
 v.turns.forEach((t,i)=>{const nw=i===n-1,strip=L.strip[i];
  const b=h('button',{cls:'ask'+(nw?(v.level==='turn'?' now open':' now'):'')+(strip?' strip dot':''),'aria-label':`${t.by}: ${t.text}`},
   h('small',{},h('em',{},t.by===v.me?'You':t.by),' ',t.at,t.note?h('span',{cls:'an9'},' '+t.note):null),h('b',{},t.text));
  b.style.setProperty('--who',col(t.by));
  const c=h('div',{cls:'c'},b);at(c,1,i+2);if(tiny&&!nw)return;/* a phone: the newest question alone, on the page's one left edge */if(tiny){c.style.gridColumn='1 / -1';c.style.paddingLeft='16px'}M.append(c)});

 /* the right column: the box, at the top (a phone: under what waits) */
 if(v.next){const x=v.next,ta=h('textarea',{id:'msg',placeholder:x.placeholder||'What should Claude do?','aria-label':x.placeholder||'What should Claude do?',readonly:'readonly'});ta.value=x.text||'';
  const nx=h('div',{cls:'nowc'+(x.cls?' '+x.cls:''),id:'next'},h('label',{for:'msg'},x.label||'You, next'),ta,
   h('div',{cls:'act'},x.key==null&&tiny?null:/* a phone has no such keys */h('span',{cls:'key'},x.key??'Ctrl Enter'),x.btns||h('button',{cls:'k'+((x.text||'').trim()?' o':' idle'),id:'send'},x.btn||'Send to Claude')),
   x.under&&tiny?h('div',{cls:'un9'},x.under):null);
  if(x.under&&!tiny)v=Object.assign({},v,{todo:[...(v.todo||[]),h('div',{cls:'un9 unx9'},x.under)]});
  nx.style.setProperty('--mine',col(x.mine||v.me));
  if(tiny)at(nx,4,1,null,-1);else at(nx,1,last);M.append(nx);
  /* the box grows with what is in it, as page.js's fit() does */
  requestAnimationFrame(()=>{ta.style.height='0';const full=ta.scrollHeight;ta.style.height=Math.min(tiny?116:90,Math.max(64,full))+'px';ta.classList.toggle('three9',!tiny&&full>64);ta.scrollTop=ta.scrollHeight})}

 /* rows: one per file, then what Claude said, then what was run */
 const rowLine=r=>M.append(at(h('div',{cls:'row'}),r,1,'auto',tiny?-1:last));
 v.files.forEach((f,j)=>{const r=r0+j;rowLine(r);const k=f.lastIndexOf('/'),g=h('div',{cls:'c gut'},h('button',{cls:'cell g'},k>0?f.slice(0,k+1):'',h('b',{},k>0?f.slice(k+1):f)));at(g,r,1,null,tiny?-1:null);M.append(g);
  v.turns.forEach((t,i)=>{const sh=t.files&&t.files[f];if(!sh)return;const nw=i===n-1,wd=L.ws[i];
   const svg=sv('svg',{width:'100%',height:String(Math.max(14,sh.length*6.02)),'aria-hidden':'true'});
   if(L.strip[i]){svg.setAttribute('width','8');svg.append(sv('rect',{x:'1.9',y:'3.5',width:'5',height:'9',rx:'2.5',style:`fill:${col(t.drv||t.by)}`}))}
   else sh.forEach(([ind,len,s],k)=>svg.append(sv('rect',{x:f1(Math.min(ind*5,wd*.4)),y:f1(k*6.02),width:f1(Math.max(4,Math.min(len*3.4,wd*.8-ind*5))),height:'3.5',rx:'.875',style:`fill:${s==='-'?'var(--bar)':col(t.drv||t.by)}`})));
   const c=h('div',{cls:'c'},h('div',{cls:'cell'+(nw?' now':'')+(L.strip[i]?' strip dot':'')},h('button',{cls:'shape'},svg)));at(c,r,i+2);M.append(c)})});
 const rs=r0+nf,rr=rs+(says?1:0);
 if(says)rowLine(rs);if(says)M.append(at(h('div',{cls:'c gut'},h('div',{cls:'cell g'},'What Claude said')),rs,1,null,tiny?-1:null));
 v.turns.forEach((t,i)=>{const nw=i===n-1;if(!t.said&&!t.saidEl)return;if(L.strip[i])return;
  const cell=h('div',{cls:'cell'+(nw?' now':'')+(nw&&v.level==='turn'?' open':'')});
  if(t.saidEl&&(nw||!t.said))cell.append(t.saidEl);else{const p=h('p',{cls:'said'+(t.live?' live9':'')},t.said);cell.append(p)}
  const c=h('div',{cls:'c'+(t.live?' lv9':'')},cell);at(c,rs,i+2);if(nw&&tiny)c.style.gridColumn=`2 / -1`;M.append(c)});
 if(runs)rowLine(rr);if(runs)M.append(at(h('div',{cls:'c gut'},h('div',{cls:'cell g'},'What was run')),rr,1,null,tiny?-1:null));
 v.turns.forEach((t,i)=>{if(!t.ran||L.strip[i])return;const c=h('div',{cls:'c'},h('div',{cls:'cell'},h('div',{cls:'ran'},h('b',{},cmdWords(t.ran)))));at(c,rr,i+2);if(tiny)c.style.gridColumn='2 / -1';M.append(c)});
 if(v.msgs){const rm=rr+1;rowLine(rm);M.append(at(h('div',{cls:'c gut'},h('div',{cls:'cell g'},'Messages')),rm,1));
  for(const m of v.msgs){const c=h('div',{cls:'c'},h('div',{cls:'cell msg9'},m.el));c.style.setProperty('--who',col(m.by));at(c,rm,m.turn+2);M.append(c)}}

 /* what waits, under the names (a phone: across, under the braid) */
 if(v.todo&&v.todo.length){const td=h('div',{id:'todo'},v.todo);td.style.setProperty('--mine',col(v.me));/* a field one writes in has one's own colour under it */if(tiny)at(td,3,1,'auto',-1);else at(td,3,last,-1);M.append(td)}

 /* row 2: the braid and the names at the ends of the strands */
 const B=sv('svg',{id:'braid'});M.append(at(B,2,1,null,-1));B.style.gridColumn='1 / -1';
 const ends=h('div',{cls:'nowc',id:'ends'});at(ends,2,last);M.append(ends);
 requestAnimationFrame(()=>braid(B,ends,v,X,right0,L));
 /* a number and its unit stay together on one line ("3.1 s", "0.01 s") */
 {const tw=document.createTreeWalker(M,NodeFilter.SHOW_TEXT);for(let n;(n=tw.nextNode());)if(/\d (s|seconds?|minutes?)\b/.test(n.data))n.data=n.data.replace(/(\d) (s|seconds?|minutes?)\b/g,'$1\u00a0$2')}
 /* words being written fade at the top only when older ones have left there */
 for(const e of root.querySelectorAll('.said.live9:not(.wholex)')){let hgt=0;for(const k of e.children)hgt+=k.getBoundingClientRect().height+6;if(hgt<=(tiny?214:250))e.classList.add('all9')}
 pointer(root,v);
};

/* the hand of whoever's screen this is, just before and while it presses something, so that no change comes from nowhere:
   an arrow at 1440, a soft spot of a finger on a phone. Not part of the page's look, as the stage's frame is not */
let lastSpot=null;
function pointer(root,v){root.querySelector('#hand9')?.remove();const p=v.press;if(!p){lastSpot=null;return}
 requestAnimationFrame(()=>requestAnimationFrame(()=>{if(root.querySelector('#hand9'))return;const e=[...root.querySelectorAll('button')].filter(b=>b.textContent===p.on&&b.offsetParent).pop();
  if(e&&!p.done){const r=e.getBoundingClientRect();lastSpot={x:r.left+Math.min(r.width-10,Math.max(r.width*.62,16)),y:r.top+r.height*.62};if(p.down)e.classList.add('dn9')}
  if(!lastSpot)return;const s=sv('svg',{id:'hand9',width:40,height:40,viewBox:'0 0 40 40','aria-hidden':'true',class:p.down?'down':''});
  s.append(TINY()?sv('circle',{cx:20,cy:20,r:p.down?13:16}):sv('path',{d:'M20 20v17.2l4.2-4 2.7 6.3 3.1-1.3-2.7-6.2h5.8z'}));s.style.left=(lastSpot.x-20)+'px';s.style.top=(lastSpot.y-20)+'px';root.append(s)}))}

/* the braid: D.braid with the session page's measures (the driver 22 px, the others 5 at 1440; 14 and 4 on a phone) */
function braid(B,ends,v,X,right0,L){const tiny=TINY(),Hh=140,mid=70,off=46.2,DW0=tiny?14:22;
 if(!B.parentElement)return;const W=B.parentElement.clientWidth;B.setAttribute('width',W);B.setAttribute('height',Hh);
 const er=ends.getBoundingClientRect(),mr=B.getBoundingClientRect();
 const xEnd=(tiny?er.left:er.left)-mr.left-14;/* strands run to the names */
 const x00=tiny?DW0/2+2:L.gut-20;const xs=(i,f)=>{if(i<0)return x00;const[a,b]=X[Math.min(i,X.length-1)];if(b-a<60){/* a narrow strip uses its whole width */const p=Math.min(2,(b-a)*.1);return a+p+Math.max(0,Math.min(1,f??0))*(Math.min(b,xEnd)-a-2*p)}return a+8+Math.max(0,Math.min(1,f??0))*(Math.max(a+9,Math.min(b,xEnd)-8)-a-8)};
 const LINKS=[];const people=v.lanes;/* top to bottom */const nP=people.length;
 /* lane y by place in the order shown: two people at mid +- off/2, three at off apart */
 const yOf=k=>nP===1?mid+off/2:/* the driver's band keeps its height when someone comes in or is expected */nP===2?mid+(k-.5)*off:mid+(k-1)*off;
 const DW=tiny?14:22,IW=tiny?4:5,M=D.M();
 const drv=v.drives.map(d=>[d.x!=null?d.x:xs(d.turn,d.f),d.name]);
 /* D.braid puts the driver on lane 0: here every lane is a person's own place, so lanes are given per person as kept */
 const lanes=[];const seq=v.laneSeq||[[-1e9,Object.fromEntries(people.map((p,k)=>[p,k]))]];
 for(const[x,Lk]of seq)lanes.push([x===-1e9?-1e9:(typeof x==='number'?x:xs(x.turn,x.f)),Lk]);
 const mem=v.members.map(m=>({name:m.name,from:m.from==='start'?x00:xs(m.turn,m.f),to:m.to!=null?xs(m.to.turn,m.to.f):null}));
 const turns=v.turns.map((t,i)=>X[i][0]+2).slice(1);
 const R=D.braid({start:x00,end:xEnd,now:xEnd,members:mem,drive:drv,lanes,turns},{M,lane:i=>yOf(i),drive:DW,in:IW,cross:tiny?16:26,minRun:9,upright:true,crowd:.45});
 R.els.forEach(e=>B.append(e));
 /* where each turn's own marks begin on the band: its ring, then what it did (drawn below) */
 const markAt=i=>{const[a,b]=X[i];let stop=Math.min(b-10,xEnd-12);let q=Math.max(a,i===0?x00+DW:a)+12;while(q+4<=stop&&R.width(R.driverAt(q+4),q+4)<DW*.97)q+=2;/* and they end where the band begins to give way to the next driver */{const d=R.driverAt(q+4);let e=q+4;while(e<stop&&R.driverAt(e+2)===d&&R.width(d,e+2)>=DW*.97&&Math.abs(R.laneY(d,e+2)-R.laneY(d,q+4))<.5)e+=2;stop=Math.min(stop,e)}return{q,stop,room:(b-a>=70||i===X.length-1)&&!L.strip[i]&&q+10<=stop}};
 /* a suggestion is the soft bell of its sender's strand (page.js: the strand leans towards the driver's band). Sent, a
    thread of the sender's colour runs on from the bell into the ring of the turn it became. Set aside, the strand runs
    on level and the bell stands open under it, an outline: offered, not taken up */
 /* the room a bell has at x: how far its strand runs level to both sides, clear of crossings, rings and its own start */
 const free=(n,x)=>{const y=yOf(Math.max(0,people.indexOf(n))),g=[...(v.gaps||[]).filter(a=>a.name===n).flatMap(a=>[xs(a.from.turn,a.from.f),a.to?xs(a.to.turn,a.to.f):1e9]),...v.members.filter(m=>m.name===n&&m.turn!=null).map(m=>xs(m.turn,m.f))];
  let u=0;while(u<40&&Math.abs(R.laneY(n,x-u-1)-y)<.3&&Math.abs(R.laneY(n,x+u+1)-y)<.3&&!g.some(q=>Math.abs(q-x)<u+(tiny?6:8)))u++;return u};
 for(const b of v.bells||[]){let x=xs(b.turn,b.f);{/* where a phone leaves it none, it stands at the nearest place that has some */const want=tiny?8:12;let best=x,bu=free(b.name,x);for(let k=1;k<=18&&bu<want;k++)for(const c of[x-k,x+k]){if(c<x00+10||c>xEnd-8)continue;const u=free(b.name,c);if(u>bu){best=c;bu=u}}x=best}const y=R.laneY(b.name,x),d=R.driverAt(x),yd=R.laneY(d,x),g=Math.sign(yd-y)||1,cw=X[b.turn][1]-X[b.turn][0],near=free(b.name,x)-2,H=Math.max(tiny?3:6,Math.min(tiny?16:38,cw*(cw>100?.18:.42),near))/* clear of crossings and rings beside it */,deep=Math.min(Math.abs(yd-y)-DW/2-IW/2-(tiny?5:7),H*.62),aside=b.kind==='aside',pts=[];
  if(tiny&&near<3)continue;/* fourteen turns on a phone: no speck where a bell has no room; the words under the strands say it */
  {const n=Math.ceil(H*2);pts.push({x:x-H-1.5,y,w:IW});for(let k=0;k<=n;k++){const u=-H+2*H*k/n;pts.push({x:x+u,y:y+g*deep*D.sst(1-Math.abs(u)/H),w:IW})}pts.push({x:x+H+1.5,y,w:IW})}/* it leaves the strand level and comes back level, so nothing shows where they join */
  if(aside)B.append(D.hair(0,0,y,b.name,{M,w:tiny?1.4:1.8,d:'M'+pts.map(p=>f1(p.x)+' '+f1(p.y)).join('L')}));
  else{B.append(sv('rect',{x:f1(x-H),y:f1(y-IW/2-1),width:f1(2*H),height:IW+2,style:'fill:var(--bg)'}));B.append(D.ribbon(pts,b.name,{flat:'both'}))}
  if(b.kind==='sent'&&b.to!=null&&X[b.to]){const m=markAt(b.to);if(m.room){const x1=x,y1=y+g*(deep+IW/2-1.6),x2=m.q-4,y2=R.laneY(R.driverAt(m.q),m.q),k=(x2-x1)*.5,p=`M${f1(x1)} ${f1(y1)}C${f1(x1+k)} ${f1(y1)} ${f1(x2-k)} ${f1(y2)} ${f1(x2)} ${f1(y2)}`;
   if(x2-x1>(tiny?14:48))LINKS.push(D.hair(0,0,y,b.name,{M,w:tiny?1.8:2.2,d:p}))}}}
 /* where someone points (a line, a step of a turn): a message thread of their colour from their strand to the driver's
    band at that turn. It runs into the band and ends on its dot there, one piece (the thread's paper edge is for
    crossing other strands; here it crosses none) */
 for(const p of v.points||[]){const x=xs(p.turn,p.f),d=R.driverAt(x),th=D.thread({x,y:R.laneY(p.name,x),hw:R.width(p.name,x)/2},{x,y:R.laneY(d,x),hw:0},p.name,{M});B.append(D.hair(0,0,0,p.name,{M,w:tiny?1.8:2.2,d:`M${f1(x)} ${f1(R.laneY(p.name,x))}V${f1(R.laneY(d,x))}`}));th.end.forEach(e=>{e.setAttribute('class','');e.setAttribute('r',tiny?3:4.2);/* edged with paper, as every mark that lies on another's colour */const g=e.cloneNode();g.setAttribute('r',tiny?4.6:6);g.setAttribute('style','fill:var(--bg)');B.append(g,e)})}
 /* the work inside each turn, on the driver's band (DECISIONS 6, as page.js and the agreed session-1440): a ring where
    its prompt came, the number of tools it used, a bar and the number of files it changed; pointing at them says it in
    words. While the turn runs, the step it is on stands after its ring. Only where the band is whole and the column has
    room (70 px), never on a strip or a crossing */
 LINKS.forEach(e=>B.append(e));
 v.turns.forEach((t,i)=>{const mk=markAt(i),stopAt=mk.stop;let q=mk.q;if(!mk.room)return;
  const d=R.driverAt(q+4),on=C.onc(R.holds(q+4)),my=R.laneY(d,q+4),G=sv('g',{});
  const nF=Object.values(t.files||{}).filter(sh=>sh.some(l=>l[2]!=='=')).length,nT=t.tools??(1+(t.ran?1:0)+nF);
  const tt=sv('title',{});tt.textContent=`${t.by===v.me?'Your':t.by+'\u2019s'} prompt at ${t.at}. `+(t.live?'Working now.':`${nT} tool${nT===1?'':'s'}. ${nF?nF+' file'+(nF===1?'':'s')+' changed':'No file changed'}.`);G.append(tt);
  {const rg=D.ring(q,my,on,{r:4,sw:2.2});rg.style.fill='none';/* on a band the ring is open to the band's own colour (page.js mark9) */G.append(rg)}q+=10;
  const num=(n,x)=>{const e=sv('text',{x:f1(x),y:f1(my+4.2),style:`font:600 12px Host;fill:${on}`});e.textContent=n;return e};
  if(t.live){if(t.steps&&!tiny)for(const st of t.steps){const w=wide12(st);if(q+w>stopAt)break;G.append(num(st,q));q+=w+14}}
  else{if(nT){const w=wide12(String(nT));if(q+w<=stopAt){G.append(num(nT,q));q+=w+10}}
   if(nF){const w=wide12(String(nF));if(q+16+w<=stopAt){G.append(sv('rect',{x:f1(q),y:f1(my-2.2),width:12,height:4.4,rx:1,style:`fill:${on}`}),num(nF,q+16))}}}
  B.append(G)});
 /* away: the strand stops where Huddle last saw them, a ring there and a grey hair on, to where they came back (a ring,
    and their strand again) or to now */
 for(const a of v.gaps||[]){const x=xs(a.from.turn,a.from.f),x1=a.to?xs(a.to.turn,a.to.f):xEnd,y=yOf(Math.max(0,people.indexOf(a.name)));/* who is away does not drive: their own upper lane, level */B.append(sv('rect',{x:f1(x),y:f1(y-8),width:f1(x1-x+(a.to?0:8)),height:'16',style:'fill:var(--bg)'}));D.away(x,y,a.name,{to:x1,M}).forEach(e=>B.append(e));if(a.to)B.append(D.ring(x1,y,a.name,{M}))}
 /* the turns that stand as narrow strips are counted over the strands, as the agreed session-1440 counts them */
 if(!tiny&&L.strip.filter(Boolean).length>4){const top=yOf(0)-19;let lastX=-99;v.turns.forEach((t,i)=>{if(!L.strip[i]||(i&&(i+1)%5))return;const x=X[i][0]+2;if(x-lastX<26)return;lastX=x;const e=sv('text',{x:f1(x),y:f1(top),style:'font:400 13px Host;fill:var(--mid)'});e.textContent=String(i+1);B.append(e)})}
 /* Claude stopped to ask: the driver's strand ends at a black post that rises from the box (the page's own stop) */
 if(v.post&&!tiny){const x=right0-34,y=R.laneY(R.driverAt(xEnd-1),xEnd-1);B.append(sv('rect',{x:f1(x-4),y:f1(y-DW/2-1),width:f1(xEnd-x+8),height:DW+2,style:'fill:var(--bg)'}),sv('path',{d:`M${f1(x)} ${Hh+1}V${f1(y-15)}a5 5 0 0 1 10 0V${Hh-14}a14 14 0 0 0 14 14v1z`,style:'fill:var(--ink)'}))}
 /* expected: an open ring at now on their own lane, nobody's strand yet */
 for(const e of v.expected||[]){const y=yOf(people.indexOf(e.name));B.append(D.ring(xEnd-6,y,e.name,{M}))}
 /* a name at the left only for a strand that begins at the drawing's start (DECISIONS 34) */
 for(const m of v.members)if(m.from==='start'&&!tiny){const y=R.laneY(m.name,L.gut-10);const e=h('div',{cls:'end lft9'},h('b',{},m.name===v.me?'You':m.name));e.style.top=y+'px';B.parentElement.append(e);e.style.gridArea='2 / 1';e.style.paddingLeft='0'}
 /* the names: where each strand ends, what is true now grey after it, what can be done to it at its right */
 for(const p of v.ends){const k=people.indexOf(p.name);const y=k<0?mid:(v.expected||[]).some(e=>e.name===p.name)?yOf(k):R.laneY(p.name,xEnd-1);
  const dr=p.drives;const e=h('div',{cls:'end'+(dr?' d':'')+(p.off?' gone':'')},h('b',{},p.name===v.me?'You':p.name),p.phrase&&!(tiny&&p.btn)?h('span',{},p.phrase):null,p.btn||null);
  e.style.top=y+'px';e.style.paddingLeft='22px';ends.append(e)}
 /* where someone points: a dot of their colour on the strand of the turn they point at, a thread up from it to their own strand */
 if(v.after2)v.after2(B,R,xs,xEnd)}
}
