'use strict';
/* Team (design: the agreed prototype, design3 ?p9=team; docs/page.md, "Team"). Each person is a strand on their own row
   of the Team clock (clock.js), all rows at one even pitch: the 13 days before today as pills on a hair, today as a
   strand that swells with the work of their sessions, your own session as the full thick band. People in one session
   together stand on neighbouring rows; the session is a braid between those rows (draw.js D.braid): whoever drives is
   thick, and where the wheel changes hands the two strands change rows, crossing with a clean gap. Those who only watch
   stay on their own row, from an open ring where they joined. At now every strand is on its own row again and runs on
   to its name. Someone away ends in an open ring where Huddle last saw them; someone taken out ends in a bar. Black
   only where something waits for you.

   draw(M, o) -> {stage, place, nowX, nameX, endX, Y, P, clock, strand, R, svg, gTop, gHair, todayX0, Hgt, axisH}.
   M (team.js reads it from Huddle): {name, now, t0 (today's first moment on the clock), young, from, people [{name, me, online, last, joined, by, removed,
   machines [{name, online, seen, compared, joined, by_machine}], hist[13], tog[13], solos [{id, label, text, start,
   end, live, agent, moments, turns}], say}], ropes [{id, label, text, host, agent, start, end, members [{name, joined,
   left, watch}], drive [[at, name]], until {name: at}, turns [at], moments}], msgs [{id, from, to, at, held, passed,
   who}], files [{a, b, at, file}]}.
   o: {width, narrow, tiny, panel, focus, who, flash, groups, onName, onSession}. */
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,{h,sv}=C,hm=C.hm;
const G={};HUD.teamdraw=G;const T=G;
const MIN=60000,BIG=8;

/* The rows of one session over the day (the prototype's lanes). Rows are slots: 0 is the driver's row, the others lie
   above (-1) and under it (1, 2, ...). The host starts on -1 when anyone else ever comes in, so that the first guest
   comes in on 0, the row of the wheel. Whoever takes the wheel from a row next to it changes rows with the one on it:
   one crossing, two strands, the braid. From further away (eight in one session, a driver three rows
   down) nobody changes rows: the wheel goes over in the strands' weight, so that no crossing runs through the rows of
   others and nobody ends far from where they came in; everyone else keeps their row. keep: people who stay on their row after leaving (taken out:
   their strand ends where they were). A slot someone left is not given to anyone who comes in later: the stretch of one
   who left is drawn on their slot, and two people on one slot would put carol's time in the session on dana's row.
   Returns {kf: [[at, {name: slot}]], at: {name: slot} at the end}. */
G.lanes=(r,keep=new Set())=>{const evs=[],ever=new Set(r.members.map(m=>m.name)).size;
 for(const m of r.members){evs.push([m.name===r.host?Math.min(r.start,m.joined??r.start):m.joined,1,m.name]);if(m.left&&!keep.has(m.name))evs.push([m.left,0,m.name])}
 for(const[t,n]of r.drive)evs.push([t,2,n]);
 evs.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 const pos={},kf=[],last={};let first=true;
 /* two rows are next to each other when no one in the session is on a row between them */
 const next=(a,b)=>{const lo=Math.min(a,b),hi=Math.max(a,b);return!Object.values(pos).some(v=>v>lo&&v<hi)};

 evs.forEach(([t,k,n],i)=>{
  if(k===1&&pos[n]==null){const s=first&&ever>1?-1:(()=>{const used=new Set([...Object.values(pos),...Object.values(last)]);for(const q of[0,1,2,3,4,5,6,7,8,9,10,11,12,-1,-2,-3])if(!used.has(q))return q;return 13})();pos[n]=s;first=false}
  else if(k===0&&pos[n]!=null){last[n]=pos[n];delete pos[n]}
  else if(k===2&&pos[n]!=null&&pos[n]!==0&&next(pos[n],0)){const o=Object.keys(pos).find(q=>pos[q]===0);if(o!=null){pos[o]=pos[n];pos[n]=0}}
  if(i===evs.length-1||evs[i+1][0]!==t)kf.push([t,{...pos}])});
 return{kf,at:{...last,...pos}}};

/* left a session because their computer went away (stopped, asleep, gone from the network): they left within two
   minutes of when Huddle last saw them and are still away. They stay on their row beside the session, and their strand
   stops where they were, with the ring of away, never a curve back to a row */
G.wentAway=(m,p)=>!!(m.left&&p&&!p.online&&!p.removed&&p.last!=null&&m.left>=p.last-2*MIN);
/* someone who came in just now, after you (the team's founder is never new to the one who joined them), with no
   session yet and none shared with anyone today */
G.fresh=(M,p)=>{const mj=M.people.find(q=>q.me)?.joined||0;return!p.me&&!p.removed&&!!p.joined&&p.joined>=M.now-15*MIN&&p.joined>mj&&!p.solos.length&&!M.ropes.some(r=>r.members.some(m=>m.name===p.name))};
/* who is where at now: the order of rows, and the groups that order makes */
G.order=(M,me)=>{const by=Object.fromEntries(M.people.map(p=>[p.name,p])),used=new Set(),groups=[],big=M.people.length>BIG;
 const ropes=[...M.ropes].sort((a,b)=>(b.members.some(m=>m.name===me)?1:0)-(a.members.some(m=>m.name===me)?1:0)||a.start-b.start);
 for(const r of ropes){const stays=m=>!m.left||G.wentAway(m,by[m.name])||(by[m.name]?.removed&&m.left>=by[m.name].removed-MIN&&m.left>=K.midnight(M.now));
  const keep=new Set(r.members.filter(m=>m.left&&stays(m)).map(m=>m.name)),L=G.lanes(r,keep);
  /* the rows of the session are its slots at the end, top to bottom */
  const names=r.members.filter(m=>stays(m)&&by[m.name]&&!used.has(m.name)).map(m=>m.name).sort((a,b)=>(L.at[a]??99)-(L.at[b]??99));
  names.forEach(n=>used.add(n));if(names.length)groups.push({kind:'rope',rope:r,names})}
 if(!used.has(me)&&by[me]){groups.unshift({kind:'one',names:[me]});used.add(me)}
 const fresh=p=>G.fresh(M,p);
 const rest=M.people.filter(p=>!used.has(p.name)&&!p.removed&&!fresh(p));
 const alone=rest.filter(p=>p.solos.some(s=>s.end==null)).sort((a,b)=>a.solos.find(s=>s.end==null).start-b.solos.find(s=>s.end==null).start);
 const today=rest.filter(p=>!alone.includes(p)&&p.solos.length);
 const here=rest.filter(p=>!alone.includes(p)&&!today.includes(p)&&p.online).sort((a,b)=>(a.joined||0)-(b.joined||0)||(a.name<b.name?-1:1));
 const away=rest.filter(p=>!alone.includes(p)&&!today.includes(p)&&!p.online).sort((a,b)=>(a.joined||0)-(b.joined||0)||(a.name<b.name?-1:1));
 const gone=M.people.filter(p=>p.removed&&!used.has(p.name)),neu=M.people.filter(p=>fresh(p)&&!used.has(p.name));
 /* someone working on their own sits right under the session their work touches (a message, a file both change), so
    the line between them crosses as few others as possible; the more such lines, the closer; then the earlier one */
 const ropeIds=groups.filter(g=>g.kind==='rope').map(g=>g.rope.id),links=[...(M.msgs||[]).map(m=>[m.from,m.to,m.at]),...(M.files||[]).map(f=>[f.a,f.b,f.at])];
 const link=p=>{const ids=new Set(p.solos.map(s=>s.id));let best=1e9,n=0,t=1e18;
  for(const l of links)for(const[a,b]of[[l[0],l[1]],[l[1],l[0]]])if(ids.has(a)){const i=ropeIds.indexOf(b);if(i>=0){if(i<best){best=i;n=0;t=1e18}if(i===best){n++;t=Math.min(t,l[2])}}}
  return{l:best,n,t}};
 const ones=[...alone,...today].map((p,i)=>({p,...link(p),i}));ones.sort((a,b)=>a.l-b.l||b.n-a.n||a.t-b.t||a.i-b.i);
 /* two people whose sessions share a file or a message lie next to each other */
 for(let i=0;i<ones.length;i++){const a=ones[i],ids=new Set(a.p.solos.map(s=>s.id));const j=ones.findIndex((o,k)=>k>i+1&&o.l===a.l&&o.p.solos.some(s=>links.some(l=>(l[0]===s.id&&ids.has(l[1]))||(l[1]===s.id&&ids.has(l[0])))));if(j>0){const[o]=ones.splice(j,1);ones.splice(i+1,0,o)}
  /* a pair a stitch or a thread ties together stands in the order they joined the team (the prototype's gus over hana) */
  const b=ones[i+1];if(b&&b.l===a.l&&b.p.solos.some(s=>links.some(l=>(l[0]===s.id&&ids.has(l[1]))||(l[1]===s.id&&ids.has(l[0]))))&&(D.RANK[b.p.name]??99)<(D.RANK[a.p.name]??99)){ones[i]=b;ones[i+1]=a;i++}}
 const out0=[];let ri=0;for(const g of groups){out0.push(g);if(g.kind==='rope'){for(const o of ones.filter(o=>o.l===ri))out0.push({kind:'one',names:[o.p.name],tier:'l'+ri});ri++}}
 for(const o of ones.filter(o=>o.l>=ropeIds.length))out0.push({kind:'one',names:[o.p.name],tier:alone.includes(o.p)?'alone':'today'});
 groups.length=0;groups.push(...out0);
 /* a big team sets those with nothing today apart, under a word; a small one keeps them in the one rhythm */
 if(here.length)groups.push({kind:'one',head:big?'here':null,names:here.map(p=>p.name)});
 if(away.length)groups.push({kind:'one',head:big?'away':null,names:away.map(p=>p.name)});
 if(gone.length)groups.push({kind:'one',head:null,names:gone.map(p=>p.name)});
 if(neu.length)groups.push({kind:'one',head:'new',names:neu.map(p=>p.name)});
 /* a group of 'one' with several names is several rows of their own; the first keeps the group's word */
 const out=[];for(const g of groups){if(g.kind==='one'&&g.names.length>1)g.names.forEach((n,i)=>out.push({kind:'one',head:i?null:g.head,names:[n],tier:g.head||g.tier}));else out.push(g)}
 /* from the ninth person on colours repeat: two rows next to each other never share one. A row of its own changes
    place with a later row of the same kind when it would sit right beside its colour */
 const colOf=n=>D.col(n);
 for(let pass=0;pass<3;pass++){const F=out;for(let i=1;i<F.length;i++){const a=F[i-1],b=F[i];if(b.kind!=='one'||b.head)continue;
  if(!a.names.some(n=>colOf(n)===colOf(b.names[0])))continue;/* (only right beside: a row between keeps them apart, and the order means something) */
  for(let j=i+1;j<F.length;j++){const c=F[j];if(c.kind!=='one'||c.tier!==b.tier||c.head)continue;const cc=colOf(c.names[0]);
   if([F[i-1],F[i+1]].some(q=>q&&q!==c&&q.names.some(n=>colOf(n)===cc)))continue;out[i]=c;out[j]=b;break}}}
 /* what order cannot part gets the page's second cue: a fine broken line along the later strand (never the first five) */
 const rowsF=out.flatMap(g=>g.names);for(const n of rowsF)if(D.LOOK[n])D.LOOK[n].pat=0;
 rowsF.forEach((n,i)=>{const near=[rowsF[i-1],rowsF[i-2]].filter(x=>x&&colOf(x)===colOf(n));if(near.length&&D.LOOK[n]&&!D.plain(n)){const taken=new Set(near.map(x=>D.LOOK[x]?.pat||0));D.LOOK[n].pat=[1,2,0].find(q=>!taken.has(q))}});
 return out};

/* A young team's clock (its first three days): the team's own days, from its first moment to now, each day from 08:00
   (the first from when the team began) to midnight, with a fine line in each night. Nothing is drawn where nothing was.
   Today's part starts at the day's first work (the team's start, a join, a session) a little before it, but never less
   than twenty minutes before now (?p9=team-first's 14:00 to 14:20), so three minutes of work are short, not stretched
   over the page; and today always keeps the prototype's share of the width, the days before it what the 13 days take
   on an older team's clock (DECISIONS 19), however long or early they were. */
G.young=(M,nowX,tiny,full)=>{const HOUR=3600000,now=M.now,m0=K.midnight(now),start=Math.min(...M.people.map(p=>p.joined)),segs=[];
 const evs=[...M.people.map(p=>p.joined),...M.people.flatMap(p=>p.solos.map(s=>s.start)),...M.ropes.map(r=>r.start)].filter(t=>t&&t>=Math.max(m0,start)&&t<now);
 /* (only you, and nothing done yet: the prototype's first minutes, a short strand on today's hour) */
 const some=M.people.length>1||M.people.some(p=>p.solos.length)||M.ropes.length;
 for(let d=K.midnight(start);d<=m0;d=K.midnight(d+30*HOUR)){const first=d===K.midnight(start),today=d===m0;
  /* the first day from the hour the team began (the prototype's: 14:00 for a team begun at 14:18) */
  let a=first?Math.floor(start/HOUR)*HOUR:d+8*HOUR;for(const p of M.people)for(const r of p.hist||[])for(const[f]of r||[])if(f>=d&&f<a&&f>=start)a=Math.floor(f/HOUR)*HOUR;
  if(today&&evs.length&&some){const e=Math.min(...evs);if(e<a)a=Math.floor(e/HOUR)*HOUR;if(e-a>(now-a)*.16)a=Math.max(a,K.lead(e,now,K.TODAY))}
  /* a day before today ends an hour after its last known moment, never at a midnight nobody saw: a session of eight
     minutes at 00:49, and both computers off after it, is eight minutes on the drawing, not a dot at one end of an
     empty day (DECISIONS 36) */
  let e=null;for(const p of M.people){if(p.joined>=d&&p.joined<d+24*HOUR)e=Math.max(e??0,p.joined);for(const r of[...(p.hist||[]),...(p.tog||[])])for(const[,t]of r||[])if(t>=d&&t<d+24*HOUR)e=Math.max(e??0,t)}
  const b=today?now:e==null?d+24*HOUR:Math.min(d+24*HOUR,Math.max(a+2*HOUR,Math.ceil(e/HOUR)*HOUR+HOUR));segs.push([Math.min(a,b-(today?Math.max(10000,Math.min(K.TODAY,evs.length?1.08*(now-Math.min(...evs)):K.TODAY)):10000)),b])}/* (today never longer than 8% more than what happened in it, nor shorter than ten seconds: DESIGN-BAR 13) */
 const GAP=tiny?16:26,room=nowX-GAP*(segs.length-1),tl=segs.length-1,Ht=segs[tl][1]-segs[tl][0],Hp=segs.slice(0,tl).reduce((v,[a,b])=>v+(b-a),0);
 const wT=tl?room-Math.min(full,room*.4):room,ks=segs.map((_,i)=>i===tl?wT/Ht:(room-wT)/Hp),xs=[];let x=0;segs.forEach(([a,b],i)=>{xs.push(x);x+=(b-a)*ks[i]+GAP});
 const gaps=xs.slice(1).map(v=>v-GAP/2),k=ks[tl];
 const X=ms=>{if(ms<=segs[0][0])return 0;for(let i=0;i<segs.length;i++){const[a,b]=segs[i];if(ms<=b)return ms>=a?xs[i]+(ms-a)*ks[i]:gaps[i-1];}return nowX};
 return{x0:0,x1:nowX,now,days:K.days(now),cell:[],histW:0,gapW:0,tx0:0,nowX,gx:null,T0:segs[0][0],X,XD:X,XA:X,segs,xs,gaps,k,ks,some}};
G.yaxis=(ax,c,tiny)=>{const{h}=C,placed=[],m0=K.midnight(c.now);
 const ind=matchMedia('(max-width:899px)').matches?0:26;/* (a first label stands 26 px in, as the prototype's "9 Dec": page.css .st) */
 const lab=(x,t,cl,w)=>{const al=/st/.test(cl)?0:/en/.test(cl)?1:.5,a=x-w*al+(/st/.test(cl)?ind:0),b=a+w;if(placed.some(([p,q])=>a<q+6&&b>p-6))return;placed.push([a,b]);ax.append(D.at(h('span',{cls:'tm-t '+cl,'aria-hidden':'true'},t),x,4))};
 const wd=t=>t.length*(/\d/.test(t)?7.6:8.6)+4;lab(c.nowX,hm(c.now),'now',wd('00:00'));
 c.segs.forEach(([a,b],i)=>{const d=K.midnight(a),n=Math.round((m0-d)/86400000),t=n===0?'Today':n===1?'Yesterday':new Date(a).toLocaleDateString('en-GB',{weekday:'long'});lab(c.xs[i],t,'st',wd(t))});
 c.segs.forEach(([a,b],i)=>{const pxh=c.ks[i]*3600000,st=pxh<(tiny?40:56)&&pxh*.5<(tiny?64:112)?2*3600000:c.some?K.step(pxh,tiny,15):3600000,o0=new Date(a).getTimezoneOffset()*60000;
  for(let t=Math.ceil((a-o0)/st)*st+o0;t<b;t+=st){const x=c.X(t);if(t-a<Math.min(3600000*.6,(b-a)*.12)||c.nowX-x<(tiny?34:52)||c.now-t<st*.5&&c.nowX-x<140||hm(t)===hm(c.now))continue;lab(x,hm(t),'',wd('00:00'))}})};
/* what the marks of a drawing mean: one quiet line under it, which opens the words for whoever wants them */
const HOW=new Set();G.how=(key,...words)=>{const K=HUD.kit,on=HOW.has(key);return h('div',{cls:'tm-how'},K.act('see','What the marks mean',()=>{on?HOW.delete(key):HOW.add(key);C.redraw()},{key:'how:'+key,cls:'q',more:String(on)}),K.fold('how:'+key+':w',on,words.filter(Boolean).map(w=>w.nodeType?w:h('p',{},w))))};
/* the one thing to do in the line under a name: the kit's icon with its word */
G.step=([word,f,label],n)=>HUD.kit.act(/^(Compare|Verify|Re-verify)/.test(word)?'same':/^Take/.test(word)?'x':'pass',word,f,{key:'step:'+word+':'+n,label,cls:'tm-step'});
/* a panel that comes in comes in whole: what is read meanwhile is drawn once it stands */
G.still=async()=>{const a=document.querySelector('#side9')?.getAnimations?.().find(q=>q.playState==='running');if(a)await a.finished.catch(()=>{})};
/* a page that is being read draws its lines in: a row for each person of the team (Huddle knows how many before it knows who),
   yours first and in your colour. Nothing shows for what is there within a moment. A drawing made meanwhile goes on from there */
let READ=0;/* (its words and its lines come a moment later, once: counted from when the wait began) */G.since=e=>{if(!document.querySelector('.read9'))READ=READ&&performance.now()-READ<300?READ:performance.now();e.style.animationDelay=300-(performance.now()-READ)+'ms';return e};
let ROWS=0,MORE=0;/* (a team read before its people: the lines that come once they are known are drawn in then) */G.lines=(s,x0,x1,ys)=>{const on=!!document.querySelector('.read9');G.since(s);if(!on)ROWS=MORE=ys.length;else if(ys.length>MORE&&performance.now()-READ>300){ROWS=MORE;MORE=ys.length;G.late=performance.now()}else MORE=Math.max(MORE,ys.length);const ago=performance.now()-READ;ys.forEach((y,i)=>{const d=`M${x0} ${y}H${x1}`,mk=(c,t)=>{const e=sv('path',{d,pathLength:100,class:c});e.style.animationDelay=t-ago+'ms';if(!i)e.style.stroke=D.mine();s.append(e)};mk('rd-l',i>=ROWS&&G.late>READ?G.late-READ+(i-ROWS)*90:i*90);if(!i)mk('rd-b',1200)});s.classList.add('read9')};
G.reading=(id,words)=>{const narrow=D.narrow(),W=D.width()-(narrow?32:56),nx=narrow?W-(W<528?14:22)-84:W-394,n=Math.max(1,Math.min(8,HUD.state?.team?.people||1)),P=narrow?52:80,s=D.svg(W,46+56+(n-1)*P+40);
 s.append(sv('line',{x1:nx,x2:nx,y1:40,y2:46+56+(n-1)*P+26,class:'tm-gap'}));G.last=s;G.lines(s,2,nx,[...Array(n)].map((_,i)=>102+i*P));
 return h('section',{id,'aria-busy':'true'},h('div',{cls:'tm-top'},G.since(h('h1',{cls:'tm-lede read9w',role:'status',tabindex:'-1'},h('span',{},words)))),h('div',{cls:'tm-stage'},s))};
/* the same in a panel: a line where each row will stand; the words are for a screen reader */
G.rows=(words,n=3)=>{const W=Math.min(352,D.width()-32),s=D.svg(W,n*40);G.lines(s,1,W-2,[...Array(n)].map((_,i)=>20+i*40));return h('div',{cls:'readin',role:'status','aria-label':words},s)};
/* the first drawing after such a wait comes in from the left, along its lines */
G.read=(st,Y)=>{const r=!!G.last&&READ&&performance.now()-READ>450,o=r&&st&&G.last;/* (a panel beside it that still reads keeps its own count) */if(!document.querySelector('#side9 .read9'))READ=0;G.last=null;C.$('#proj').hidden&&C.$('#boot9')?.remove();
 if(o)queueMicrotask(()=>{if(!st.isConnected)return;/* (the lines that stood for them go out under the real ones, from the same first line) */const c=o.cloneNode(true);c.setAttribute('class','read9 rdout9');c.setAttribute('aria-hidden','true');for(const e of[c,...c.querySelectorAll('*')])e.style.animationDelay='';c.style.top=Math.min(...Object.values(Y))-102+'px';st.append(c);setTimeout(()=>c.remove(),420)});return r};
G.shown=new Map();G.saidOf=new Map();/* the newcomers whose thread is drawn in, and since when: a drawing made meanwhile goes on from there */
/* how a line that leaves a strand at jx comes down to its row and runs level to its end */
const THREAD=(jx,y0,yn,endX)=>{const rr=Math.max(2,Math.min(16,endX-jx-2,Math.abs(yn-y0)-2));return`M${jx} ${y0.toFixed(1)}V${(yn-(yn>y0?rr:-rr)).toFixed(1)}Q${jx} ${yn} ${(jx+rr).toFixed(1)} ${yn}H${endX}`};
/* an invitation nobody has used: a line with nobody on it. It leaves the strand of who made it at that moment, comes down
   to a row of its own and runs on to now, where its end stands open. Now and then a swell runs along it, then it rests.
   `o.open`: {at, took}; `took`: when somebody came in with it: the line gives way towards now, where theirs begins */
const openLine=(d,o,r)=>{const g=sv('g',{class:'tm-open'}),age=Date.now()-(o.took||o.at),mk=(t,a)=>{const e=sv(t,a);e.dataset.moves='';e.style.animationDelay=a.class==='tm-or'?`${500-age}ms, ${-age}ms`:-age+'ms';return e};g.dataset.moves='';g.style.setProperty('--mine9',o.by&&o.by!==C.me()?D.col(o.by):D.mine());
 g.append(mk('path',{d,pathLength:100,class:'tm-ol'}));if(!o.took)g.append(mk('path',{d,pathLength:100,class:'tm-ob'}),mk('circle',{cx:r.x,cy:r.y,r:r.r,class:'tm-or'}));if(o.took)g.classList.add('took');return g};
const INV='\u0000invite';
G.draw=(M,o)=>{
 const Wd=o.width,narrow=o.narrow,tiny=o.tiny,me=C.me(),by=Object.fromEntries(M.people.map(p=>[p.name,p])),big=M.people.length>BIG;
 const groups=o.groups||G.order(M,me),rows=groups.flatMap(g=>g.names);
 const two=!narrow&&!big;/* a second line under each name: wide, and a team of eight or fewer */
 const stage=h('div',{cls:'tm-stage tg'});stage.style.width=Wd+'px';
 /* the prototype's measures: the names' column, now, where the strands end */
 /* (narrow, a long name takes two lines broken after a hyphen, a size smaller: the column is as wide as the longest
    name needs for that, never three lines, which would reach the next row) */
 const two9=n=>{const cx=G.cx??=document.createElement('canvas').getContext('2d');cx.font='600 15px Host';const w=t=>cx.measureText(t).width,p=String(n).split(/(?<=-)/);let b=w(n);for(let i=1;i<p.length;i++)b=Math.min(b,Math.max(w(p.slice(0,i).join('')),w(p.slice(i).join(''))));return b+4};
 const need=narrow?Math.max(0,...rows.filter(n=>n!==me).map(two9)):0;
 const nameW=tiny?Math.max(Math.min(104,Wd*.25),Math.min(need,Wd*.45)):narrow?Math.max(84,Math.min(need+12,Wd*.34)):360/* (the page's right column, docs/look.md: a panel stands over it) */;
 const nameX=Wd-nameW,nowX=nameX-(tiny?14:narrow?22:34),endX=nowX;/* (every strand ends at the now line, none runs on past it into the names) */
 /* the 13 days, or the days since a team younger than that began, each as wide as one of the 13 would be */
 const nd=M.from?K.days(M.now).filter(d=>d.end>M.from).length:13,full=tiny?Wd*.27:narrow?Wd*.24:Math.min(380,Wd*.25);
 const histW=!M.young&&nd&&M.people.some(p=>p.hist.some(Boolean))?Math.round(full*Math.min(1,Math.max(nd,2.5)/13)):0,gapW=histW?(tiny?10:narrow?16:30):0;
 const starts=[];for(const p of M.people)for(const s of p.solos)starts.push(s.start);for(const r of M.ropes)starts.push(r.start);
 const c=M.young?G.young(M,nowX,tiny,full):K.make(0,nowX,{now:M.now,hist:histW,gap:gapW,t0:o.t0??M.t0??K.first(M.now,starts,{floor:K.TODAY}),from:M.from,tiny}),X=c.X,todayX0=c.tx0;

 /* the height a name with buttons under it takes (its line, the words under it, two lines at most, the buttons, a
    little air), so the buttons never stand on the next name: from the name's line to the next row (css .tm-r) */
 const actsH=s=>{const cx=G.cx3??=document.createElement('canvas').getContext('2d');cx.font='400 15px Host';const w=s.x?cx.measureText(s.x+(s.xl?' '+s.xl[0]:'')).width:0,n=w?Math.min(2,Math.ceil(w/Math.max(80,nameW-6))):0;cx.font='500 14px Host';const bw=(s.acts||[]).reduce((v,[t])=>v+cx.measureText(t).width+34,0)+10*Math.max(0,(s.acts||[]).length-1),b=bw>nameW?2:1;/* (a narrow column, a panel open: the buttons take two lines) */
  return 28+(n?19+n*21:0)+12+34*b+8*(b-1)+24};
 /* ---- rows: one even pitch; a word over a group that is set apart ---- */
 const P=big?(narrow?34:44):narrow?(tiny?44:52):80,axisH=tiny?40:big&&!narrow?64/* (the field that finds a person stands over the names) */:46;
 const Y={},heads=[];let y=axisH+(M.ropes.length||M.people.some(p=>p.solos.length)?(narrow?40:56):26);
 groups.forEach((g,gi)=>{
  if(gi&&g.head){y+=narrow?36:50;heads.push([g.head,y-(narrow?30:40)])}
  else if(gi&&g.kind==='rope')y+=narrow?24:40;/* room for the session's name over it */
  /* someone of the session drawn on a row of their own elsewhere (they left the team, or came back) still had a lane in
     it above the rows of this group: room for it, so the braid never reaches up into the axis */
  if(g.kind==='rope'){const r=g.rope,keep=new Set(r.members.filter(m=>m.left&&(by[m.name]?.removed&&m.left>=by[m.name].removed-MIN||G.wentAway(m,by[m.name]))).map(m=>m.name)),L=G.lanes(r,keep),sl=g.names.map(n=>L.at[n]).filter(v=>v!=null);
   if(sl.length){const lo=Math.min(...sl),top=Math.min(lo,...L.kf.flatMap(([,ln])=>Object.entries(ln).filter(([n])=>by[n]).map(([,v])=>v)));if(top<lo)y+=(lo-top)*P}}
  for(const n of g.names){Y[n]=y;y+=P;if(two&&by[n].say?.acts)y+=Math.max(0,actsH(by[n].say)-P)}});/* (the pitch alone sets the rows: a line of words under a name never pushes them apart) */
 /* the row of an invitation nobody has used, under everyone, set apart as a newcomer's is */
 const inv=o.invite&&!big?o.invite:null;if(inv&&!inv.took){y+=narrow?16:26;Y[INV]=y;y+=P}else if(inv)Y[INV]=Y[inv.who];
 const Hgt=y-P+(two?40:28);stage.style.height=Hgt+'px';
 const svg=sv('svg',{width:Wd,height:Hgt,'aria-hidden':'true',class:'tm-ink'});stage.append(svg);
 const gBack=sv('g',{}),gHair=sv('g',{}),gMid=sv('g',{}),gDrv=sv('g',{}),gTop=sv('g',{});svg.append(gBack,gHair,gMid,gDrv,gTop);
 const ax=h('div',{cls:'tm-axis'});stage.append(ax);
 if(c.segs)G.yaxis(ax,c,tiny);else K.axis(ax,c,{tiny,least:15,today:true});
 K.lines(gBack,c,axisH-6,Hgt-(two?14:6));
 if(c.segs)for(const g of c.gaps)gBack.append(D.gap(g,axisH-6,Hgt-(two?14:6)));

 /* ---- weights (draw.js D.HAND, from the prototype's team()); where rows are closer, the braid is thinner ---- */
 const MH=D.M(tiny?'tiny':narrow?'narrow':'wide'),kb=P<60&&!tiny?.8:1;
 const hair=MH.hair,SW=MH.sw,BG=MH.drive*kb,TH=MH.in,HW=MH.pill,ramp=MH.ramp,JW=MH.join,CUTG=3.5;/* a strand cut by a decision ends this far before the centre of its bar: a clean gap of paper, as the prototype */

 /* ---- each session with more than one person: a braid between its people's rows (draw.js D.braid) ---- */
 const R={},span={};/* span: name -> the stretches of their strand a braid draws */
 for(const r0 of M.ropes){const gr=groups.find(g=>g.kind==='rope'&&g.rope===r0);
  /* someone in two sessions at once (alice hosts api-claude and watches dana's web-claude) has one row, in the braid of
     the first: the other braid draws no lane of theirs, which would lie on someone else's row (their line says it) */
  const twice=n=>gr&&!gr.names.includes(n)&&groups.some(g=>g!==gr&&g.kind==='rope'&&g.names.includes(n));
  const r=r0.members.some(m=>!m.left&&twice(m.name))?{...r0,members:r0.members.filter(m=>m.left||!twice(m.name)),drive:r0.drive.map(([t,n])=>[t,twice(n)?r0.host:n])}:r0;
  const keep=new Set(r.members.filter(m=>m.left&&by[m.name]?.removed&&m.left>=by[m.name].removed-MIN).map(m=>m.name)),L=G.lanes(r,new Set([...keep,...r.members.filter(m=>G.wentAway(m,by[m.name])).map(m=>m.name)]));
  const mem=r.members.filter(m=>Y[m.name]!=null);if(!mem.length)continue;
  /* a slot that is a row at now lies on that row; one in between lies between them; one beyond, a row further */
  const known={};for(const n of gr?gr.names:[])if(L.at[n]!=null&&Y[n]!=null)known[L.at[n]]=Y[n];
  /* one who was in it and is drawn on a row of another group (they left it, or work in a session of their own now) keeps
     their slot on their own row: never a lane worked out past the host's, a line floating over someone else's strand */
  for(const m of mem)if(L.at[m.name]!=null&&known[L.at[m.name]]==null&&!(gr?.names||[]).includes(m.name))known[L.at[m.name]]=Y[m.name];
  if(!Object.keys(known).length)known[L.at[r.host]??0]=Y[r.host]??Y[mem[0].name];
  const ks=Object.keys(known).map(Number).sort((a,b)=>a-b);
  const lane=s=>{if(known[s]!=null)return known[s];let lo=null,hi=null;for(const k of ks){if(k<s)lo=k;else if(hi==null)hi=k}
   if(lo!=null&&hi!=null)return known[lo]+(known[hi]-known[lo])*(s-lo)/(hi-lo);return lo!=null?known[lo]+(s-lo)*P:known[hi]-(hi-s)*P};
  /* (taken out while in it: their strand ends there; a session that had ended before ends as for anyone) */
  const members=mem.map(m=>{const n=m.name,p=by[n],rem=keep.has(n)||p.removed&&!m.left&&(r.end==null||r.end>=p.removed-MIN);
   const away=!rem&&!m.left&&r.end==null&&!p.online&&p.last!=null?Math.max(todayX0,c.XA(p.last)):null;
   let to=rem?null:m.left?X(m.left):r.end!=null?X(r.end):null,stop=rem&&p.removed?Math.min(nowX,c.XA(p.removed))-CUTG:away;
   /* left so near now that the curve back to their row would run on past now into the names (a computer stopped,
      so it left the session as it went away): the strand stops there instead, flat, and away is said with a ring */
   if(m.left&&!rem&&to!=null&&(to>endX-JW||G.wentAway(m,p))){stop=Math.min(to,nowX);to=null}
   return{name:n,from:Math.max(todayX0,X(n===r.host?r.start:m.joined)),to,stop,row:Y[n]}});
  /* two crossings may meet with no level run between them, as the prototype's braid beside an open panel: where the runs
     are close the crossings draw in a little, so opening a panel does not turn the braid into pieces */
  const CX=(()=>{const c=Math.min(MH.cross,P*.42),d=r.drive.filter(q=>Y[q[1]]!=null).map(q=>X(q[0])),g=d.slice(1).map((x,i)=>x-d[i]).filter(v=>v>=40);return Math.min(c,Math.max(22,Math.min(...g,1e9)/2+2))})();
  const B=D.braid({start:X(r.start),end:endX,now:nowX,members,drive:r.drive.filter(d=>Y[d[1]]!=null).map(([t,n])=>[X(t),n]),
   lanes:L.kf.map(([t,ln])=>[X(t),Object.fromEntries(Object.entries(ln).filter(([n])=>Y[n]!=null))]),turns:(r.turns||[]).map(X)},
   {lane,M:MH,drive:BG,in:TH,cross:CX,join:JW,brief:2*CX-6});
  /* what has just happened moves once: the stretch of who just came in, or who just took the wheel */
  for(const e of B.els){const w=e.dataset?.who;if(o.flash==='join'&&o.who===w&&e.classList.contains('tm-s'))e.classList.add('tg-in');if(o.flash==='drive'&&o.who===w&&e.classList.contains('tm-over'))e.classList.add('tg-in')}
  gDrv.append(...B.els);
  for(const n in B.pts){const q=B.pts[n];if(q.length)(span[n]||(span[n]=[])).push([q[0].x,q[q.length-1].x])}
  R[r.id]={r:r0,B,members};
  /* a session you are no longer in that waits for you to join again (told.js): a black bar across its host's lane, from when it waits again */
  {const t=HUD.told?.joinOf(r.id),q=t&&B.pts[r.host],was=r.members.find(m=>m.name===C.me())?.left||0;if(q?.length){const x=Math.min(Math.max(X(Math.max(t.at||0,was,r.start)),q[0].x+ramp),Math.min(nowX,q.at(-1).x)-3),z=q.reduce((u,v)=>Math.abs(v.x-x)<Math.abs(u.x-x)?v:u,q[0]);gTop.append(D.wait(x,z.y,{M:MH,hw:Math.max(z.w/2,SW/2)}))}}}

 /* ---- each person's own strand, sampled from left to right, where no braid draws it ---- */
 const strand={},obs=[],bars=[];/* bars: the black bars drawn, which nothing may cover */
 const ribbon=(pts,col,g,flat,who,cls)=>{if(pts.length<2)return null;const e=sv('path',{d:D.ribbonPath(pts,{flat}),style:`fill:${col}`,class:'tm-s'+(cls?' '+cls:'')});e.dataset.who=who||'';g.append(e);
  /* a second cue where colour alone cannot part two rows: the hair is broken, a swell stays a whole bell */
  const pat=D.LOOK[who]?.pat||0;if(pat){let run=[];const out=()=>{if(run.length>1)brk('M'+run.map(z=>`${z.x.toFixed(1)} ${z.y.toFixed(1)}`).join('L'),pat,g);run=[]};
   for(const z of pts){if(z.w<=hair+.3)run.push(z);else out()}out()}return e};
 /* the broken hair: short paper gaps across it, long dashes or short ones */
 const brk=(d,pat,g)=>g.append(sv('path',{d,class:'tm-pat','stroke-dasharray':['','0 9 2.4 0','0 3.2 2.2 0'][pat]}));
 for(const n of rows){const p=by[n],yh=Y[n],col=D.col(n),mine=n===me;
  const xj=p.joined>c.days[0].at?c.XA(p.joined):0,xs=Math.max(0,xj);
  const xl=p.online||p.removed?null:p.last!=null?(p.last<c.days[0].at?0:c.XA(p.last)):null;
  const xr=p.removed?Math.min(nowX,c.XA(p.removed)):null,stop=xr!=null?xr-CUTG:endX;
  /* the days before today: a hair from the day they came, a pill over the hours of each day with work */
  /* (a strand that runs on into today is one path from the day they came to now, so the hair has one weight and one
     shade across the gap; one that stopped before today ends there) */
  const fresh=groups.some(g=>g.head==='new'&&g.names.includes(n))||groups.some(g=>g.names.includes(n)&&g.tier==='new');
  const onePath=!fresh&&xs<todayX0-ramp&&(xl==null||xl>=todayX0-ramp)&&(xr==null||xr>=todayX0);
  if(xs<todayX0-ramp&&!onePath){const x1=Math.min(todayX0-ramp,xl??1e9);gHair.append(D.hair(xs,x1,yh,n,{M:MH,w:hair}));if(D.LOOK[n]?.pat)brk(`M${xs.toFixed(1)} ${yh}H${x1.toFixed(1)}`,D.LOOK[n].pat,gHair)}
  if(!histW&&M.young)p.hist.forEach(r=>{for(const[f,t]of r||[]){if(f<c.T0)continue;const a=X(f),b=Math.max(X(t),a+HW);gMid.append(...D.pill(a,b,yh,n,{M:MH,h:HW}));obs.push([a-1,yh-HW/2-1,b+1,yh+HW/2+1])}});
  if(histW)p.hist.forEach((r,i)=>{if(!r)return;for(const[f,t]of r){if(xl!=null&&c.XD(f)>xl)continue;const a=Math.max(c.XD(f),xs),b=Math.max(c.XD(t),a+HW*.9);
    gMid.append(...D.pill(a,b,yh,n,{M:MH,h:HW}));obs.push([a-1,yh-HW/2-1,b+1,yh+HW/2+4])}
   /* the line of your colour under it: at least 3 px, so that a short hour together is seen at 400 too (the
      prototype's rule), and never past the bead's own end */
   const pe=r.length?Math.max(...r.map(([f,t])=>{const a=Math.max(c.XD(f),xs);return Math.max(c.XD(t),a+HW*.9)})):1e9;
   for(const[f,t]of p.tog[i]||[]){let a=Math.max(c.XD(f),xs);const b=Math.min(Math.max(Math.min(c.XD(t),xl??1e9),a+3),pe);if(b-a<3)a=b-3;/* (an afternoon together on a phone: the last 3 px of the bead) */if(b<xs+3)continue;gMid.append(D.under(a,b,yh,{M:MH,h:HW,me}))}});
  if(fresh){strand[n]=[];continue}/* someone who has just joined: their thread comes from whoever let them in (below) */
  /* today: a hair that swells over each session's work; your own session is the full thick band */
  const pts=[],x0=Math.max(xs,todayX0-ramp);
  for(const s of p.solos)s.xs=s.xs||s.moments.map(X);
  if(onePath)for(let x=xs;x<x0-.01;x+=1.5)pts.push({x,y:yh,w:hair});
  for(let x=x0;x<=stop+.01;x+=1.5){let w=hair;
   for(const s of p.solos){const b=s.end!=null?X(s.end):1e9,open=s.end==null||b>=nowX-.5,hairIn=xs<todayX0-ramp;
    /* (a session that begins where the strand begins, with no room for the hair and the swell up before it: it is at
       its full weight from the strand's first point, so its round end is the band's own height, never a smaller knob
       butted against it; where the hair of the days before runs into it, it swells up from that hair, never cut square) */
    const a=hairIn?Math.max(X(s.start),x0+ramp):X(s.start),full=!hairIn&&(s.start<c.T0||a-x0<ramp);
    if(x>=a-ramp&&x<=b+ramp){const u=Math.min(full?1:K.sst((x-a)/ramp+1),open?1:K.sst((b-x)/ramp+1));
     if(mine){w=Math.max(w,hair+(BG-hair)*u);continue}
     const bump=x>=a&&x<=Math.min(b,nowX)?K.bumps(x,s.xs,narrow||big?3.5:5,narrow||big?4:5)*(full?1:K.sst((x-a)/ramp))*(open?1:K.sst((b-x)/ramp)):0;
     w=Math.max(w,hair+(SW-hair)*u+bump)}}
   pts.push({x,y:yh,w})}
  if(pts.length&&pts[pts.length-1].x<stop)pts.push({x:stop,y:yh,w:pts[pts.length-1].w});
  strand[n]=pts;
  /* the stretches a braid draws are cut out; each piece meets the braid flat, at the braid's own ends */
  const cut=(span[n]||[]).sort((a,b)=>a[0]-b[0]),live=xl==null?pts:pts.filter(q=>q.x<=xl-4.5),pieces=[];let cur=[],fs=x0>xs+.5||xs<todayX0-ramp,cs=false;
  const at=(x)=>{const q=live.reduce((u,v)=>Math.abs(v.x-x)<Math.abs(u.x-x)?v:u,live[0]);return{x,y:yh,w:q?q.w:hair}};
  for(const q of live){const inn=cut.find(([a,b])=>q.x>a&&q.x<b);
   if(inn){if(cur.length){cur.push(at(inn[0]));pieces.push([cur,fs,true,cs])}cur=[];fs=null}
   else{if(fs===null){const e=cut.filter(([a,b])=>b<=q.x).pop();cur=[at(e[1])];fs=true;cs=true}cur.push(q)}}
  if(cur.length)pieces.push([cur,fs,false,cs]);
  /* where a braid takes the row over, the strand meets it at a hair, as the braid itself meets the row: a band (your own
     session) ends round before it and starts round after it, a thinner strand eases down and up; a weight changes along
     a curve, never in a step, and a sliver left between the braid's end and now is not drawn as a knob */
  for(const[pc0,f0,f1,c0]of pieces){if(!pc0.length)continue;const x0=pc0[0].x,x1=pc0[pc0.length-1].x,len=x1-x0,yy=pc0[0].y;if(c0&&len<3)continue;
   let pc=pc0,e0=f0,e1=f1;const fat=q=>q&&q.w>TH+2;
   if(f1&&fat(pc[pc.length-1])){const xb=x1-pc[pc.length-1].w/2-2;pc=pc.filter(q=>q.x<=xb);ribbon([{x:Math.max(x0,xb-4),y:yy,w:hair},{x:x1,y:yy,w:hair}],col,gMid,'both',n);e1=false}
   if(c0&&fat(pc[0])){const xb=x0+pc[0].w/2+2;pc=pc.filter(q=>q.x>=xb);ribbon([{x:x0,y:yy,w:hair},{x:Math.min(x1,xb+4),y:yy,w:hair}],col,gMid,'both',n);e0=false}
   if(pc.length<2)continue;const p0=pc[0].x,p1=pc[pc.length-1].x,T=Math.max(1,Math.min(2*ramp,(p1-p0)/(e1&&c0&&e0?2:1)));
   pc=pc.map(q=>{let w=q.w;if(e1&&f1)w=hair+(w-hair)*K.sst(Math.min(1,(p1-q.x)/T));if(c0&&e0)w=hair+(w-hair)*K.sst(Math.min(1,(q.x-p0)/T));return{...q,w}});
   const flat=e0&&e1?'both':e0?'start':e1?'end':'';ribbon(pc,col,gMid,flat,n)}
  /* your own session: a fine seam across the band where a request went in */
  if(mine)for(const s of p.solos){const a=X(s.start)+ramp,b=Math.min(s.end!=null?X(s.end):nowX,nowX)-3;let last=-1e9;for(const t of s.turns||[]){const x=X(t);if(x<a||x>b||x-last<3.5||cut.some(([u,v])=>x>u&&x<v))continue;gTop.append(D.turn(x,yh,BG,{M:MH}));last=x}}
  /* a session of theirs that waits for you to join (told.js): a black bar across their strand where it began to wait */
  if(!mine)for(const t of HUD.told?.joins()||[]){const s=t.from===n&&p.solos.find(q=>q.id===t.session&&q.end==null);if(!s)continue;const x=Math.min(Math.max(X(Math.max(t.at||0,s.start)),X(s.start)+ramp),nowX-3);if(!cut.some(([u,v])=>x>u&&x<v)){const wm=D.wait(x,yh,{M:MH,hw:SW/2});gTop.append(wm);/* (no label on it: the drawings never let a word touch a mark; its drawn height, with air) */const bb=wm.getBBox?.();obs.push(bb&&bb.height?[bb.x-4,bb.y-5,bb.x+bb.width+4,bb.y+bb.height+3]:[x-5,yh-14,x+5,yh+14])}}
  /* away where they began (joined and last seen the same day): the ring alone stands there, no pin fused into it */
  const ringOnPin=xl!=null&&xj>0&&xl-xs<2*MH.ring+MH.ringW+3;
  /* (where a braid ends at last seen, the braid says away: one ring, one grey hair) */
  if(xl!=null&&!(span[n]||[]).some(([,b])=>b>=xl-6)){const aw=D.away(Math.max(xl,xs+(ringOnPin?0:4)),yh,n,{M:MH,to:endX}),ring=aw.pop();gHair.append(...aw);gTop.append(ring)}
  if(xr!=null&&!(span[n]||[]).length)gTop.append(D.cut(xr-2,yh,{half:9}));
  /* (your own band that begins at full weight where your strand begins: its round end is the start, no pin sticking
     out of it as a smaller knob) */
  const bandAt=mine&&xs>=todayX0-ramp&&p.solos.some(s=>X(s.start)-x0<ramp&&X(s.start)>=x0-1&&(s.end==null||X(s.end)-X(s.start)>BG));
  if(xj>0&&!ringOnPin&&!bandAt)gTop.append(D.pin(xs,yh,n,{M:MH}));
  /* a computer let in since you compared words: a black bar on the day it came */
  for(const m of p.machines||[])if(m.compared===false&&p.machines.some(z=>z.compared)&&m.joined>c.days[0].at&&histW){const x=c.XA(m.joined);gTop.append(D.wait(x,yh,{M:MH,hw:11-MH.waitOver,w:5}));bars.push({x,y:yh,w:5})}}
 /* taken out while in a session: the braid's strand ends flat where they were taken out, with a bar */
 for(const id in R){const{B,members}=R[id];for(const m of members)if(m.stop!=null&&by[m.name].removed){const e=D.cut(m.stop+CUTG-2,B.laneY(m.name,m.stop),{half:9});if(o.flash==='out')e.classList.add('tg-cutin');gTop.append(e)}
  /* in a session and away: the ring where Huddle last saw them, a grey hair on to their name */
  for(const m of members)if(m.stop!=null&&!by[m.name].removed&&!by[m.name].online){const yy=B.laneY(m.name,m.stop),aw=D.away(m.stop,yy,m.name,{M:MH,to:endX}),ring=aw.pop();gHair.append(...aw);gTop.append(ring)}}

 /* ---- someone who has just joined: their thread leaves the strand of whoever let them in, at now, comes down to
    their row and runs to their name (the prototype's team-joined) ---- */
 for(const g of groups)if(g.head==='new'||g.tier==='new')for(const n of g.names){const p=by[n],src=Y[p.by]!=null?p.by:me,yn=Y[n];if(Y[src]==null)continue;
  /* (where they joined, on today's axis: at now only when that is where it was, so that on a clock of minutes the
     thread leaves at its own time and their strand runs from there to now) */
  const jx=Math.round(Math.max(todayX0,Math.min(nowX,p.joined?X(p.joined):nowX)));
  const sp=strand[src]||[],q=sp.length?sp.reduce((u,v)=>Math.abs(v.x-jx)<Math.abs(u.x-jx)?v:u):{y:Y[src],w:hair};
  let sy=q.y,sw=q.w;for(const id in R){const B=R[id].B;if(B.pts[src]?.length){sy=B.laneY(src,jx);sw=B.width(src,jx)}}
  /* (one path: down from the ring, a bend that arrives level, and level on to its end short of the name; the bend never
     runs past that end, so no piece doubles back on itself at 400) */
  const y0=sy+(yn>sy?1:-1)*(sw/2+1),rr=Math.max(2,Math.min(16,endX-jx-2,Math.abs(yn-y0)-2)),d=THREAD(jx,y0,yn,endX);
  const halo=D.halo(d,6),th=sv('path',{d,class:'tm-hair tm-in',style:`fill:none;stroke-linecap:round;stroke:${D.col(n)};stroke-width:1.8`}),ring=D.ring(jx,y0,n,{M:MH,r:tiny?3.6:4.6});gTop.append(halo,th,ring);
  /* drawn in once, the first time the page shows them (none when less motion is asked for) */
  if(!G.shown.has(n))G.shown.set(n,Date.now());const ago=Date.now()-G.shown.get(n);if(ago<2000&&!matchMedia('(prefers-reduced-motion: reduce)').matches){for(const e of[th,halo,ring]){e.dataset.moves='';e.style.setProperty('--ago',-ago+'ms')}ring.classList.add('tm-pop');requestAnimationFrame(()=>{if(!th.isConnected)return;const L=th.getTotalLength();for(const e of[th,halo]){e.style.setProperty('--len',L);e.classList.add('tm-draw')}})}strand[n]=[{x:jx+rr,y:yn,w:1.8},{x:endX,y:yn,w:1.8}]}

 /* it leaves the strand of who made it */const iw=inv?.by&&Y[inv.by]!=null?inv.by:me;if(inv&&Y[INV]!=null&&Y[iw]!=null){const jx=Math.round(Math.max(todayX0,Math.min(nowX-24,X(inv.at)))),sp=strand[iw]||[],q=sp.length?sp.reduce((u,v)=>Math.abs(v.x-jx)<Math.abs(u.x-jx)?v:u):{y:Y[iw],w:hair};let sy=q.y,sw=q.w;for(const id in R){const B=R[id].B;if(B.pts[iw]?.length){sy=B.laneY(iw,jx);sw=B.width(iw,jx)}}
  const rr=tiny?3.6:4.6;gHair.append(openLine(THREAD(jx,sy+sw/2+1,Y[INV],endX-(inv.took?0:rr*2+3)),inv,{x:endX-rr-2,y:Y[INV],r:rr}))}
 /* ---- marks between strands ---- */
 const ownerOf=id=>{if(R[id])return{rope:R[id]};for(const p of M.people)if(p.solos.some(s=>s.id===id))return{who:p.name};return null};
 const onStrand=(id,x)=>{const o2=ownerOf(id);if(!o2)return null;
  if(o2.rope){/* a session of several: where its driver is at that moment; the edges as the band stands in this column
    (on a slope a band reaches further up and down than half its width) */const B=o2.rope.B,d=B.driverAt(x);if(!d||!B.pts[d])return null;
   const w=B.width(d,x)/2;let top=1e9,bot=-1e9;for(let u=-w;u<=w;u+=.5){const yy=B.laneY(d,x+u),r=Math.sqrt(Math.max(0,w*w-u*u))*B.width(d,x+u)/(2*w||1);top=Math.min(top,yy-r);bot=Math.max(bot,yy+r)}
   return{y:(top+bot)/2,top,bot,hw:(bot-top)/2,d,B,who:d}}
  const pts=strand[o2.who]||[];if(!pts.length)return null;let b=pts[0];for(const q of pts)if(Math.abs(q.x-x)<Math.abs(b.x-x))b=q;const hw=Math.max(b.w/2,SW/2);return{y:b.y,top:b.y-hw,bot:b.y+hw,hw,who:o2.who}};
 /* a thread leaves its sender where the strand lies level (as the prototype's leaves where a crossing has ended): 12 px
    before it reaches the receiver, or the first level point after that */
 const level=(id,x)=>{let x0=Math.max(todayX0,x-12);const o2=ownerOf(id);if(!o2?.rope)return x0;const B=o2.rope.B;
  for(;x0<x;x0+=1){const d=B.driverAt(x0);if(!d||Math.abs(B.laneY(d,x0+1)-B.laneY(d,x0-1))<.15)break}return Math.min(x0,x)};
 /* where the sender's ink begins: their strand's first point and its round end (or the pin), a braid's first point */
 const inkFrom=id=>{const o2=ownerOf(id);if(!o2)return-1e9;if(o2.rope){const B=o2.rope.B;return Math.min(...Object.values(B.pts).filter(q=>q.length).map(q=>q[0].x))}
  const q=strand[o2.who]||[];return q.length?q[0].x+Math.max(q[0].w/2,MH.pin)+4:-1e9};/* (past the pin, so the thread's paper edge never bites it) */
 /* the foot stands where the sender's strand has its session weight: at a narrow width the hair after the pin and the
    ramp up from it are thinner than the thread's own edge, so a foot there would sit on a hair. On a strand that swells
    before the thread reaches the receiver, the foot moves on to where it has; one that stays a hair keeps it */
 const past=(id,x0,x)=>{const o2=ownerOf(id);if(!o2||o2.rope)return x0;const q=strand[o2.who]||[];
  const at=q.reduce((u,v)=>Math.abs(v.x-x0)<Math.abs(u.x-x0)?v:u,q[0]);if(!at||at.w>=SW-.01)return x0;
  const f=q.find(v=>v.x>x0&&v.x<=x&&v.w>=SW-.01);return f?f.x+1.5:x0};
 /* the rings where people joined a session: a line passing over their row steps aside, nearest first, never across one */
 const joins=Object.values(R).flatMap(({r,B,members})=>members.filter(m=>m.from>X(r.start)+.5&&m.from<nowX).map(m=>({x:m.from,y:B.laneY(m.name,m.from+1)}))),clear=MH.ring+MH.ringW/2+3.5;
 const hits=(x,lo,hi)=>joins.some(q=>q.y>lo+1&&q.y<hi-1&&Math.abs(q.x-x)<clear);
 const aside=(x,lo,hi,min=todayX0,max=nowX)=>{if(!hits(x,lo,hi))return x;for(let k=1;k<=40;k++)for(const t of[x+k/2,x-k/2])if(t>=min&&t<=max&&!hits(t,lo,hi))return t;return x};
 for(const l of M.msgs){let x1=level(l.from,X(l.at));const xa=Math.min(nowX,Math.max(X(l.at),x1+12)),ra=onStrand(l.from,x1),rb=onStrand(l.to,xa),x=ra&&rb?aside(xa,Math.min(ra.y,rb.y),Math.max(ra.y,rb.y)):xa,x0=(x1=Math.min(x1,x-12),past(l.from,Math.min(x,Math.max(x1,inkFrom(l.from))),x)),a0=onStrand(l.from,x0),ax=a0&&a0.hw>4?onStrand(l.from,x):null,a=ax?.hw>4?ax:a0,b=onStrand(l.to,x);if(!a||!b||X(l.at)<todayX0)continue;
  /* (from a wide band the thread stands straight on its edge, so the edge is the one at the thread's own x: a crossing may still be closing at x0) */
  /* (a message sent in a session's first minute, where the strand begins at or after the moment the thread would
     leave it: the thread's foot is set on the strand's first ink, never in the air left of it, and never past the bar) */
  /* the message thread (draw.js): from the edge of the sender's strand to the receiver's; held, a bar across it */
  /* (the sender's height and width at the x where the thread leaves, so that it leaves the strand's edge on a crossing too) */
  const held=l.held&&!l.passed&&l.forMe!==false,Tm=D.thread({x:x0,y:a.y,hw:a.hw},{x,y:b.y,hw:b.hw},l.who,{M:MH,held});
  if(held)bars.push({x,y:b.y,w:MH.wait});Tm.line[1].dataset.msg=l.id||'';if(held?o.flash==='held':l.passed&&o.flash==='passed')Tm.end[0].classList.add('tg-pop');gTop.append(...Tm.line,...Tm.end)}
 const fileLabs=[];
 /* each file changed in two sessions or more is its own grey stitch, straight through the strands of every session that
    changed it, a knot on each (three sessions on src/lib.rs: one stitch, three knots, not three stitches). Stitches at
    one moment step apart by a knot and a gap, and none stands over a black bar of a row it crosses (it steps aside,
    nearest first) */
 const sx=[],step=2*MH.knot+4,byFile=[];
 for(const f of M.files){const x1=X(f.at);if(x1<todayX0)continue;const g=byFile.find(q=>q.file===f.file&&Math.abs(q.x1-x1)<3*step);
  if(g){for(const id of[f.a,f.b])if(!g.ids.includes(id))g.ids.push(id)}else byFile.push({file:f.file,x1,ids:[f.a,f.b]})}
 for(const g of byFile){let x=null,on=null;
  for(let k=0;k<12&&x==null;k++){const t=g.x1+(k%2?-1:1)*Math.ceil(k/2)*step;if(t<todayX0||t>nowX-2)continue;
   const ps=g.ids.map(id=>onStrand(id,t)).filter(Boolean);if(ps.length<2)continue;
   const lo=Math.min(...ps.map(p=>p.y))-MH.knot-2,hi=Math.max(...ps.map(p=>p.y))+MH.knot+2;
   if(sx.some(u=>Math.abs(u-t)<step-.5)||hits(t,lo,hi)||bars.some(w=>w.y>=lo&&w.y<=hi&&Math.abs(w.x-t)<MH.knot+w.w/2+3))continue;x=t;on=ps}
  if(x==null)continue;sx.push(x);on.sort((a,b)=>a.y-b.y);const ys=[...new Set(on.map(p=>Math.round(p.y*10)/10))];if(ys.length<2)continue;
  for(let k=0;k+1<ys.length;k++)gTop.append(...D.stitch(x,ys[k],ys[k+1],{M:MH}));
  const top=on[0],bot=on[on.length-1];
  if(!tiny)fileLabs.push({x,y1:top.bot,y2:bot.top,file:g.file,n:ys.length,who:[...new Set(on.map(p=>p.who).filter(Boolean))]})}

 /* ---- names of sessions: a braid's above where it begins, large; a strand's just above where it begins ---- */
 const labs=[];
 const sesLab=(s,x,yy,big2)=>{const e=D.title(s.label,s.text&&!narrow?s.text:null,{big:big2,key:'sn:'+s.id,on:()=>o.onSession&&o.onSession(s.id),ended:s.end!=null,aria:`${s.who?(s.who===me?'Your':s.who+'\u2019s')+' session':'Session'} ${s.label}, ${s.end!=null?`${C.hm(s.start)} to ${C.hm(s.end)}`:`since ${C.hm(s.start)}`}${s.text?', '+s.text:''}`});
  D.at(e,Math.max(todayX0,x),yy);stage.append(e);labs.push(e);e.dataset.xe=s.nx!=null?s.nx-10:nowX-6;/* the last place its words may begin: inside its own session, so late in the day no name stands over another one */e.dataset.x1=s.end!=null?Math.max(todayX0,x,X(s.end)):nowX;if(big2)e.dataset.big='1';if(s.short)e.dataset.short=s.short;return e};
 if(!tiny)for(const id in R){const{r,B,members}=R[id],x=X(r.start),on=members.filter(m=>m.from<nowX),hn=on.some(m=>m.name===r.host)?r.host:on[0]?.name;if(hn==null)continue;const yy=B.laneY(hn,x+1);/* (the host may have no row here: taken out, or not shown; a clock set back may put the session after now) */const e=sesLab(r,x,yy-BG/2-(narrow?24:50),true);e.dataset.bot=yy-BG/2-(narrow?3:5)}
 /* (an ended session's words may run on over its hair, up to where the same person's next session begins) */
 /* (a session followed closely on the same strand by another of the same name is named once, by the later) */
 /* (sessions of one person that run at the same time lie on one strand: one name for them, which says both and where
    each runs, never two names run together as if one) */
 const atOnce=(L,many)=>{const out=[];for(const s of L){const q=out.at(-1);if(q&&s.start<(q.end??M.now)){q.all.push(s);q.end=q.end==null||s.end==null?null:Math.max(q.end,s.end)}else out.push({...s,all:[s]})}
  return out.map(g=>{if(g.all.length<2)return g.all[0];const ls=[...new Set(g.all.map(x=>x.label))],ms=many?[...new Set(g.all.map(x=>x.machine).filter(Boolean))]:[],last=g.all.reduce((a,b)=>b.start>a.start?b:a);
   return{...g,id:last.id,short:ls.length>1?`${ls[0]} +${ls.length-1}`:null,label:ls.length>1?C.list(ls):`two ${ls[0]} sessions`,text:ms.length>1?`On ${C.list(ms)}.`:ms.length?`Both on ${ms[0]}.`:null}})};
 if(!tiny)for(const n of rows){const p=by[n],sl=atOnce(p.solos,(p.machines||[]).length>1);for(const s of sl){if(sl.some(q=>q!==s&&q.start>s.start&&q.label===s.label&&X(q.start)-X(s.end??M.now)<90))continue;s.nx=Math.min(...sl.filter(q=>q.start>s.start).map(q=>X(q.start)),1e9);if(s.nx>=1e9)s.nx=null;if(s.end!=null&&X(s.end)-X(s.start)<4&&sl.length>6)continue;/* my session now, when I share none: named as a shared session is, large over its band (the prototype's two friends) */
  if(n===me&&s.end==null&&!Object.values(R).some(({r})=>r.end==null)){const e=sesLab({...s,who:n},X(s.start),Y[n]-BG/2-(narrow?24:50),true);e.dataset.bot=Y[n]-BG/2-(narrow?3:5);continue}
  sesLab({...s,who:n},X(s.start),Y[n]-(narrow?22:27)-(n===me?BG/2-SW/2:0))}}

 /* ---- the names, and what is true of each now; a word over a group that is set apart ---- */
 const HEAD={here:'Online, no project activity today',away:'Offline',new:`New to ${M.name}`};
 for(const[t,yy]of heads){const e=D.at(h('p',{cls:'tm-gh'},HEAD[t]||t),nameX,yy);if(t==='new'){const ago=Math.min(1e9,...[...G.shown].filter(([n])=>rows.includes(n)).map(([,q])=>Date.now()-q));if(ago<1600){e.classList.add('tm-namein');e.style.animationDelay=600-ago+'ms';e.dataset.moves=''}}stage.append(e);
  /* (at the names' x, just above the first name it heads; where the name column is too narrow for it on one line, a
     phone, at the drawing's left edge over the strands, as the prototype's at 400: see place) */}
 const names=[];
 rows.forEach(n=>{const p=by[n],s=p.say||{},yy=Y[n];const off=!p.online||p.removed;
  const r=D.who(n,narrow?'':s.d||'',{off,x:two?s.x:null,xb:s.xb,act:!narrow&&s.act?s.act:null,on:()=>o.onName&&o.onName(n),open:o.focus===n,aria:s.aria,you:n===me,cls:[two?'two':'',R[ropeOfName(n)]?'rope':'',n===rows[rows.length-1]?'last':''].filter(Boolean).join(' ')});
  /* what is true of a person changed while you look (away, back, in a session): the new words come in, once */
  {const dd=r.querySelector('.d'),k=(p.online?'on ':'off ')+(s.dt||''),was=G.saidOf.get(n),t=performance.now();if(!was||was.k!==k)G.saidOf.set(n,{k,at:was?t:-1e9});const ago=t-G.saidOf.get(n).at;if(ago<320)for(const e of[dd,r.querySelector('.nm')])if(e){e.classList.add('tm-chg');e.style.animationDelay=-ago+'ms'}}
  {const dd=r.querySelector('.d');if(dd&&s.ds&&s.ds!==s.d){dd.dataset.short=s.ds;dd.dataset.whole=s.d;dd.title=s.d}}
  if(two&&s.xl){let x=r.querySelector(':scope>.x');if(!x){r.classList.add('two');r.append(x=h('p',{cls:'x'}))}else x.append(' ');x.append(G.step(s.xl,n))}
  /* your ask to join a session of theirs: under the name, in its row, as far as it has got; the name says whom you asked */
  if(two&&s.door){let e=s.door(nameW);/* (what is said and the line stand on one line; a note is added from the panel) */
   if(e){const tx=q=>{const cx=G.cx4??=document.createElement('canvas').getContext('2d');cx.font='500 14px Host';return cx.measureText(q).width},t=e.querySelector('[role=status]').textContent,go=e.querySelector('.door9l>button:not([data-k^=door-note])'),w=Math.max(56,nameW-tx(t)-(go?tx(go.textContent)+(go.classList.contains('k')?40:16):0)-16);e=s.door(w,Math.min(.6,w/300));e.classList.add('row9d');e.querySelector('[data-k^=door-note]')?.remove()}
   if(e){r.querySelector(':scope>.x')?.remove();r.classList.add('two','asks9');e.querySelector('b')?.remove();e.setAttribute('role','group');e.setAttribute('aria-label',`You asked ${n} to let you in`);r.append(e)}}
  if(two&&s.acts)r.append(D.row(...s.acts.map(([t,f],i)=>D.btn(t,f,i?'k o s':'k s'))));
  {const mx=r.querySelector('.x .mwd9');if(mx)mx.closest('.x').title=mx.closest('.x').textContent}
  /* (someone just in: their name comes when their line has come to it) */{const ago=G.shown.has(n)?Date.now()-G.shown.get(n):1e9;if(ago<1600){r.classList.add('tm-namein');r.style.animationDelay=600-ago+'ms';r.dataset.moves=''}}
  if(nameW<360)r.classList.add('x3');D.at(r,nameX,yy,{w:nameW});stage.append(r);names.push(r)});
 if(inv&&!inv.took&&Y[INV]!=null){const r=h('div',{cls:'tm-r off tm-nob9'+(two?' two':''),'data-k':'row:invite'},h('div',{cls:'l1'},h('button',{cls:'nm','data-k':'nm:invite','aria-label':`Nobody has come in yet. ${inv.say} Open Invite`,on:inv.go},'Nobody yet')),two?h('p',{cls:'x'},inv.say):null);if(nameW<360)r.classList.add('x3');D.at(r,nameX,Y[INV],{w:nameW});stage.append(r);names.push(r)}
 function ropeOfName(n){for(const id in R)if(R[id].members.some(m=>m.name===n))return id;return null}

 /* ---- every word keeps clear of the ink ---- */
 const place=()=>{const gh=[...stage.querySelectorAll('.tm-gh')];if(gh.some(e=>e.offsetHeight>27))for(const e of gh)e.style.left='0px';const sb=stage.getBoundingClientRect();
  /* a name longer than its column is never cut: it takes a second line, broken after a hyphen, a size smaller */
  for(const r of names){const nm=r.querySelector('.nm');if(!nm)continue;const rg=document.createRange();rg.selectNodeContents(nm);if(rg.getBoundingClientRect().width>r.clientWidth+.5)r.classList.add('wrap')}
  /* a phrase that would be cut beside a long name is said shorter, never cut (DECISIONS 14) */
  for(const r of names){r.classList.remove('l1w');const dd=r.querySelector('.d[data-short]');if(dd){dd.textContent=dd.dataset.whole;if(dd.scrollWidth>dd.clientWidth+1)dd.textContent=dd.dataset.short}
   /* and where even the short of it does not fit beside the name, it goes under the name, whole */const d1=r.querySelector('.d');if(d1&&d1.scrollWidth>d1.clientWidth+1)r.classList.add('l1w')}
  /* the line under a name says as much as the room to the next name holds (one line, or two where there is room), so a row never runs into the one under it */
  {const rs=[...names].filter(r=>r.offsetParent).sort((a,b)=>a.offsetTop-b.offsetTop);rs.forEach((r,i)=>{const x=r.querySelector(':scope>.x'),l1=r.querySelector('.l1');if(!x||!l1)return;const bt=r.querySelector(':scope>.row9'),room=(rs[i+1]?rs[i+1].offsetTop:r.offsetTop+200)-r.offsetTop-l1.offsetHeight-16-(bt?bt.offsetHeight+12:0),lh=parseFloat(getComputedStyle(x).lineHeight)||21;x.style.webkitLineClamp=String(Math.max(1,Math.min(r.classList.contains('last')?3:2,Math.floor(room/lh))))})}
  /* where the one thing to do, shown on hover, would stand over the phrase, the phrase gives way to it whole */
  for(const r of names){const a=r.querySelector('.tm-do'),dd=r.querySelector('.d');if(a&&dd)r.classList.toggle('tight',dd.getBoundingClientRect().right>a.getBoundingClientRect().left-4)}
  for(const n in strand)for(const q of strand[n])obs.push([q.x-.8,q.y-q.w/2-1,q.x+.8,q.y+q.w/2+1]);
  for(const id in R)for(const n in R[id].B.pts)for(const q of R[id].B.pts[n])obs.push([q.x-.8,q.y-q.w/2-1,q.x+.8,q.y+q.w/2+1]);
  for(const e of gTop.querySelectorAll('.tm-msg,.tm-file')){const L=e.getTotalLength();for(let t=0;t<=L;t+=3){const q=e.getPointAtLength(t);obs.push([q.x-2,q.y-2,q.x+2,q.y+2])}}
  for(const e of gTop.querySelectorAll(':scope>circle,:scope>rect')){const r=e.getBoundingClientRect();if(r.width)obs.push([r.left-sb.left-1,r.top-sb.top-1,r.right-sb.left+1,r.bottom-sb.top+1])}
  const free=(x0,y0,x1,y1)=>!obs.some(q=>q[2]>x0&&q[0]<x1&&q[3]>y0&&q[1]<y1);
  labs.sort((a,b)=>(b.dataset.big?1:0)-(a.dataset.big?1:0)||a.offsetLeft-b.offsetLeft);
  /* a label stays over its own strand: where the strand begins, else just left of it, else in the first clear stretch
     along the strand; a braid's name may take two lines to find a clear stretch; else it is left out */
  for(const lb of labs){const r=lb.getBoundingClientRect(),x0=r.left-sb.left,b=lb.querySelector('b'),sp=lb.querySelector('span'),xe=Math.min(nowX-6,+lb.dataset.xe||nowX-6);let ok=false;
   const scan=(w,y0,y1,from)=>{for(let x=from;x+w<=xe&&x<=+lb.dataset.x1;x+=6)if(free(x-3,y0,x+w+3,y1))return x;return null};
   /* a braid's ask under its name only where it stands on one line: where the drawing is narrower than the ask (a
      panel open), the name stands alone, as in the prototype, and the ask shows on hover or focus */
   if(lb.dataset.big&&sp){lb.style.maxWidth=Math.max(120,nowX-x0-8)+'px';const lh=parseFloat(getComputedStyle(sp).lineHeight);if(sp.offsetHeight>lh*1.5){lb.classList.add('lone');lb.dataset.bot=+lb.dataset.bot-lh}}/* (alone, the name keeps its height over the strand: the line's room stays air) */
   if(lb.dataset.big){for(const mw of[nowX-x0-8,420,320,240]){lb.style.maxWidth=Math.max(120,mw)+'px';lb.style.left=x0+'px';const hh=lb.offsetHeight,y0=+lb.dataset.bot-hh,w=lb.offsetWidth;lb.style.top=y0+'px';
     const x=scan(w,y0,y0+hh,x0);if(x!=null){lb.style.left=x+'px';ok=true;break}}
    if(!ok&&sp){sp.remove();const hh=lb.offsetHeight,y0=+lb.dataset.bot-hh,w=lb.offsetWidth;lb.style.top=y0+'px';const x=scan(w,y0,y0+hh,x0);if(x!=null){lb.style.left=x+'px';ok=true}}
    /* a session begun just before now: its name ends where now is, over the hair that leads to it */
    if(!ok){/* whole again: the widths tried above cut it, and there is room before now */lb.style.maxWidth=Math.max(120,Math.min(420,xe-todayX0))+'px';lb.style.left=todayX0+'px';const hh=lb.offsetHeight,y0=+lb.dataset.bot-hh,w=lb.offsetWidth,x=Math.min(x0,xe-w);if(x>=todayX0&&free(x-3,y0,x+w+3,y0+hh)){lb.style.left=x+'px';lb.style.top=y0+'px';ok=true}
     /* a line comes in just after it begins: the name ends beside that line, still over the session's start */
     for(let q=Math.min(x0,xe-w);!ok&&q>=todayX0&&q+w>=x0-2;q-=3)if(free(q-3,y0,q+w+3,y0+hh)){lb.style.left=q+'px';lb.style.top=y0+'px';ok=true}}}
   else{/* the box's last pixels are under the letters, so a strand's swell may touch them */const y0=r.top-sb.top,y1=r.bottom-sb.top-2;
    /* whole where it begins (or a little before, when a line crosses just after); else the name alone there; else
       the name just left of where it begins; else in the first clear stretch along the strand */
    const tryAt=w=>{if(free(x0-3,y0,x0+w+3,y1)&&x0+w<=xe)return x0;for(let d=6;d<=30;d+=6)if(x0-d>=todayX0&&free(x0-d-3,y0,x0-d+w+3,y1)&&x0-d+w<=xe)return x0-d;return null};
    /* how wide a clear stretch is from x on, at this label's height */
    const room=x=>{let w=0;while(x+w+4<=xe&&free(x-3,y0,x+w+7,y1))w+=4;return w};
    let x=sp?tryAt(lb.scrollWidth+2):null;
    /* else the name whole and most of its line, cut with dots to the clear stretch where it begins */
    if(x==null&&sp){const rm=room(x0),left=rm-b.getBoundingClientRect().width-10;if(left>=Math.max(120,.7*sp.getBoundingClientRect().width)){lb.style.maxWidth=rm+'px';lb.classList.add('cut');x=x0}}
    if(x==null){if(sp){sp.remove();b.classList.add('only')}let w=lb.scrollWidth+2;x=tryAt(w);
     /* two names at once that find no room: the first of them whole, and how many more */
     if(x==null&&lb.dataset.short){b.textContent=lb.dataset.short;w=lb.scrollWidth+2;x=tryAt(w)}
     /* else still above its own strand, as every other name stands: moved left until it ends by now, before it is
        put on the other side of where the work begins (two names on two sides read as two rules) */
     if(x==null)for(let q=Math.min(x0,xe-w);q>=todayX0-(lb.dataset.short?gapW-6:0)&&q+w>x0;q-=3)if(free(q-3,y0,q+w+3,y1)){x=q;break}
     if(x==null){const nx=x0-w-8;if(nx>=todayX0+4&&free(nx-3,y0,x0-4,y1)){x=nx;lb.classList.add('lft')}}
     /* else the name itself cut with dots where its strand begins, as the prototype's "refund-emai..."; else in the
        first clear stretch along the strand */
     if(x==null){const rm=room(x0);if(rm>=Math.min(w,64)){lb.style.maxWidth=rm+'px';lb.classList.add('cut');x=x0}}
     if(x==null)x=scan(w,y0,y1,x0+6)}
    if(x!=null){lb.style.left=x+'px';ok=true}}
   if(!ok){lb.remove();continue}
   const q=lb.getBoundingClientRect();obs.push([q.left-sb.left,q.top-sb.top,q.right-sb.left,q.bottom-sb.top])}
  /* the file two sessions change: its name beside the stitch, in the first free gap, right side first */
  const said=new Set();/* a file several stitches share is named once, beside the first that has room */
  for(const f of fileLabs){if(said.has(f.file))continue;/* who changed it, by name (keyboard.json 17: 'changed by both' said not who) */const ws=[...f.who.filter(w=>w!==me),...f.who.filter(w=>w===me).map(()=>'you')];const t=D.stitchWords(f.file,ws.length>1?`edited by ${C.list(ws)}`:f.n>2?`edited by all ${['','','two','three','four','five','six','seven','eight'][f.n]||f.n}`:'edited by both');stage.append(t);
   const gaps=[];for(let g=f.y2-P/2;g>f.y1;g-=P)gaps.push(g);gaps.push((f.y1+f.y2)/2,f.y2+P/2,f.y1-P/2);let done=false;
   /* two lines where a gap is tall enough; else one; else the file's name alone, as the prototype's src/cache.ts
      between rows 39 px apart; left out only where not even that fits */
   for(const form of[...(P<60?[]:['two']),'one','file']){t.classList.toggle('one',form!=='two');if(form==='file')t.querySelector('span+span')?.remove();const w=t.offsetWidth,hh=t.offsetHeight;
    out:for(const g of gaps)for(const side of[1,-1]){const x0=side>0?f.x+10:f.x-10-w;if(x0<todayX0||x0+w>nowX-4||g-hh/2<axisH)continue;
     if(free(x0-4,g-hh/2-3,x0+w+4,g+hh/2+3)){D.at(t,x0,g);if(side<0)t.classList.add('lft');done=true;break out}}if(done)break}
   if(!done)t.remove();else{said.add(f.file);const q=t.getBoundingClientRect();obs.push([q.left-sb.left,q.top-sb.top,q.right-sb.left,q.bottom-sb.top])}}};
 return{stage,place,nowX,nameX,endX,Y,P,clock:c,strand,R,svg,gTop,gHair,todayX0,Hgt,axisH,names}};

/* A person's 13 days and today, larger, for their panel and for narrow screens. One column a day (weekend days half as
   wide, as on the Team clock), a fine tick at each midnight; under the columns the weekday's letter, and the dates of
   the first day, each Monday and yesterday. A bead over the hours (06:00 to 22:00) of each day with work in projects
   you share; your colour under it where you were in one session together. o.labels false: the beads alone, for a row
   under a shared header (T.daysHead). */
const W3=['S','M','T','W','T','F','S'],MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const stripClock=(W,now,from,soFar,firsts=[])=>{const days=K.days(now).filter(d=>!from||d.end>from),m0=K.midnight(now),units=days.reduce((s,d)=>s+(d.wk?.5:1),0)+1.4,u=W/units,cell=[];let x=0;
 /* today's cell, as far as today has gone: from 06:00, or from the hour today's first work began when that was
    earlier (a session since 04:58 seen at 05:00), and when that work is minutes old, from where it stands two thirds
    across, so that today's pill is drawn where it is and not clamped onto the cell's edge */
 const H6=m0+6*3600000,e=Math.min(...firsts.filter(t=>t>=m0&&t<now));let td0=Math.max(m0,Math.min(H6,isFinite(e)?Math.floor((e-m0)/3600000)*3600000+m0:H6,Math.floor((now-3600000-m0)/3600000)*3600000+m0));
 if(isFinite(e)&&e>td0+(now-td0)*2/3)td0=Math.max(td0,Math.min(3*e-2*now,now-4*60000));
 /* a team begun today has no day before to show: today's cell is the whole strip, from just before the team's first
    moment, as the Team drawing's clock of a young team has it (never two thirds of empty hair before a pill) */
 if(!days.length&&from&&from>=m0&&from<now)td0=Math.max(m0,from-Math.max(10000,(now-from)*.03));
 for(const d of days){const w=(d.wk?.5:1)*u;cell.push([x,x+w]);x+=w}cell.push([x,W]);
 const all=[...days,{at:m0,end:m0+86400000,today:true}];
 /* by the moment alone (i is not needed): a day before the first one shown sits at its left edge */
 const XD=(_,ms)=>{let i=all.findIndex(d=>ms<d.end);if(i<0)i=all.length-1;if(ms<all[0].at)return 0;const[a,b]=cell[i],pad=Math.min(1.5,(b-a)/6),t0=soFar&&all[i].today?td0:all[i].at+6*3600000,span=soFar&&all[i].today?Math.max(4*60000,now-t0):16*3600000,v=Math.max(0,Math.min(1,(ms-t0)/span));return a+pad+(b-a-2*pad)*v};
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
/* o.named: as a person's panel has it (design3 daysStrip): the first day and the Mondays named under the beads, and
   Today; no ticks between the days; today's cell runs from 06:00 to now, so that today's work reaches Today */
T.strip=(p,W,now,o={})=>{const c=stripClock(W,now,o.from,!!o.named,[...(p.solos||[]).map(x=>x.start),p.joined||0]),named=!!o.named,labels=o.labels!==false&&!named,H=named?62:labels?66:16,y=named?20:labels?12:8;
 const s=sv('svg',{width:W,height:H,'aria-hidden':'true',class:'tm-days'}),col=D.col(p.name),me=C.me();
 /* midnights: fine ticks, so that each day can be told from the next */
 if(!named)for(let i=1;i<c.cell.length;i++)s.append(sv('line',{x1:c.cell[i][0],x2:c.cell[i][0],y1:y-7,y2:y+7,class:'tm-dt'}));
 const j=p.joined||0,ji=c.days.findIndex(d=>j<d.end),x0=j>c.days[0].at&&ji>=0?c.XD(ji,j):0;
 const xr=p.removed?c.XD(c.days.findIndex(d=>p.removed<d.end),p.removed):W;
 s.append(D.hair(x0,xr,y,p.name,{w:1.25}));
 const bead=(i,f,t)=>{const a=Math.max(c.XD(i,f),x0);s.append(...D.pill(a,Math.max(c.XD(i,t),a+6),y,p.name,{h:8}))};
 p.hist.forEach((r,i)=>{for(const[f,t]of r||[])bead(i,f,t);
  for(const[f,t]of p.tog[i]||[])s.append(D.under(c.XD(i,f),c.XD(i,t),y,{h:8,gap:2,me}))});
 /* today: the sessions of today, as beads over their hours; nothing drawn for being online */
 /* (one pill for what lies together: a session and the time in another's session at the same hours are one stretch
    of work, never a dot fused into a pill; what is still on reaches now, where the hair ends) */
 const ti=c.days.length-1,tl=(p.solos||[]).map(x=>[Math.max(x.start,c.days[ti].at),x.end??now]).filter(([f,t])=>t>=c.days[ti].at).sort((u,v)=>u[0]-v[0]),mg=[];
 for(const[f,t]of tl){const L=mg[mg.length-1];if(L&&c.XD(ti,f)-Math.max(c.XD(ti,L[1]),c.XD(ti,L[0])+6)<9)L[1]=Math.max(L[1],t);else mg.push([f,t])}
 for(const[f,t]of mg){if(t>=now-60000&&!p.removed){const a=Math.max(c.XD(ti,f),x0);s.append(...D.pill(Math.min(a,W-8),W,y,p.name,{h:8}))}else bead(ti,f,t)}
 /* the dot where their strand begins, unless a pill begins right there (one shape, never a dot fused into a pill) */
 if(x0&&!mg.some(([f])=>Math.abs(Math.max(c.XD(ti,f),x0)-x0)<8))s.append(D.pin(x0,y,p.name,{r:2.6}));
 if(labels){const hd=T.daysHead(W,now,{from:o.from}),g=sv('g',{transform:`translate(0 ${y+12})`});g.append(...hd.childNodes);s.append(g)}
 if(named){const DW=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],n=c.days.length-1,tx=c.cell[n][0],put=(x,t,cls,al)=>{const e=sv('text',{x,y:54,class:'tm-dl'+(cls?' '+cls:''),'text-anchor':al||'start'});e.textContent=t;s.append(e)};
  c.days.forEach((d,i)=>{if(i===n)return;const g=new Date(d.at),[a,b]=c.cell[i],pad=Math.min(1.5,(b-a)/6)+(b-a)*.1;if(i===0||(g.getDay()===1&&a<tx-70&&a-c.cell[0][0]>70))put(a+pad,`${DW[g.getDay()]} ${g.getDate()}`)});
  put(W,'Today','now','end')}
 return s};
}
