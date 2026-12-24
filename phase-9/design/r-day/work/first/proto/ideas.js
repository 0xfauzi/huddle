'use strict';
/* PROTOTYPE ONLY: the two ideas not taken, drawn on the same day so that they can be judged beside the one taken.
   B: one strand per person (the Team drawing, for one project and one day).
   C: the clock bends: the last hour and a half takes half the width, the morning is pressed to the left. */
{
const C=HUD.core,D=HUD.draw,K=HUD.clock,R=HUD.rday,{h,sv}=C;const MIN=60000,hm=C.hm;
const I={};HUD.ideas=I;
function frame(M,Wd,title){const run=R.order(M),ended=M.sessions.filter(s=>s.end!=null);
 const top=h('div',{cls:'dy-top'},R.dayLine(M,()=>{},{date:'22 December'}),R.lede(M,run,ended));return{top,run,ended}}
function waitWords(w,M){const s=M.sessions.find(x=>x.id===w.session);
 if(w.kind==='approval')return[h('p',{},`${w.by}\u2019s Claude Code waits for your yes to run`),h('p',{cls:'dy-cmd mono'},w.command),h('div',{cls:'dy-two'},D.btn('Open the window',()=>{},'k'),D.btn('Refuse',()=>{},'k o'))];
 if(w.kind==='question')return[h('p',{},`Your Claude asks you, since ${hm(w.at)}`),h('blockquote',{cls:'dy-q'},w.text),h('div',{cls:'dy-two'},D.btn('Answer',()=>{},'k o'))];
 return[h('p',{},`${w.by}\u2019s Codex wrote to ${s.label} at ${hm(w.at)}. It is held for you.`),h('div',{cls:'dy-two'},D.btn('Read it',()=>{},'k o'))]}

/* ---------- B: people ---------- */
I.B=(M,Wd)=>{const{top}=frame(M,Wd);const rightW=380,gapR=48,nowX=Wd-rightW-gapR;
 const t0=Math.floor((Math.min(...M.sessions.map(s=>s.start))-10*MIN)/(15*MIN))*15*MIN;const c=K.make(0,nowX,{now:M.now,hist:0,t0});const X=c.X;
 const stage=h('div',{cls:'dy-stage wide'}),ink=D.svg(Wd,10);ink.classList.add('dy-ink');const g=sv('g',{}),over=sv('g',{});ink.append(g,over);const axis=h('div',{cls:'dy-axis'}),words=h('div',{cls:'dy-words'});stage.append(axis,ink,words);
 const ppl=M.project.people,pitch=118,Y={};let y=70;
 const live=M.sessions.find(s=>s.guests);
 ppl.forEach((p,i)=>{const yy=y+i*pitch;Y[p]=yy});
 /* each person's sessions: on their line, a second lane when two run at once */
 for(const p of ppl){const ss=M.sessions.filter(s=>s.person===p).sort((a,b)=>a.start-b.start);const lanes=[];
  g.append(sv('path',{d:`M0 ${Y[p]}H${nowX}`,class:'dy-hair'}));
  for(const s of ss){let L=lanes.findIndex(e=>e<=s.start);if(L<0){lanes.push(0);L=lanes.length-1}lanes[L]=s.end??M.now+1;const yy=Y[p]+L*22-0,a=X(s.start),b=s.end?X(s.end):s.away?X(s.away):nowX,running=s.end==null;
   const xs=s.beats.map(([t])=>X(t)),pts=[];for(let x=a;x<=b;x+=2)pts.push({x,y:yy,w:(running?6:3)+K.bumps(x,xs,running?7:2.5,8)});if(pts.length<2)pts.push({x:b,y:yy,w:3});
   if(L){g.append(sv('path',{d:D.curve(a-30,Y[p],a,yy),style:`fill:none;stroke:${D.col(p)};stroke-width:1.6`}))}
   g.append(sv('path',{d:K.ribbon(pts,{round:!running}),style:`fill:${D.col(p)}`}));
   const lab=h('span',{cls:running?'dy-bn':'dy-ln'},s.label);D.at(lab,a,yy-(running?32:30));words.append(lab);
   const w=M.waits.find(w=>w.session===s.id);if(w){const x=X(w.at);over.append(sv('rect',{x:x-2,y:yy-12,width:4,height:24,class:'dy-blk'}))}}}
 /* guests ride the live session: their strand leaves their line and lies under the host's */
 if(live)for(const[p,t]of Object.entries(live.guests)){const x=X(t),yy=Y[live.person]+12+(p==='carol'?7:0);g.append(sv('path',{d:`M${x-40} ${Y[p]}C${x-10} ${Y[p]} ${x-20} ${yy} ${x} ${yy}H${nowX}`,style:`fill:none;stroke:${D.col(p)};stroke-width:2.6`}))}
 for(const o of M.overlaps){const a=M.sessions.find(s=>s.id===o.a),b=M.sessions.find(s=>s.id===o.b);const x=X(o.at);g.append(sv('path',{d:`M${x} ${Y[a.person]}V${Y[b.person]}`,class:'dy-stl'}))}
 let prevB=-1e9;ppl.forEach(p=>{const box=h('div',{cls:'dy-row'});const ws=M.waits.filter(w=>{const s=M.sessions.find(x=>x.id===w.session);return(w.kind==='approval'?w.by:s.person)===p});
  box.append(h('p',{cls:'dy-who'},h('b',{},p===M.me?'You':p),' ',M.sessions.filter(s=>s.person===p&&s.end==null).map(s=>s.label).join(', ')||'nothing running'));
  for(const w of ws)box.append(h('div',{cls:'dy-wait'},waitWords(w,M)));const m=h('div',{cls:'dy-meas'});m.style.width=rightW+'px';document.body.append(m);m.append(box);const bh=box.getBoundingClientRect().height;m.remove();
  const bt=Math.max(Y[p]-14,prevB+18);prevB=bt+bh;D.at(box,nowX+gapR,bt,{w:rightW});box.classList.add('dy-side');words.append(box)});
 K.axis(axis,c,{y:0});const end=70+ppl.length*pitch;g.prepend(sv('line',{x1:nowX,x2:nowX,y1:30,y2:end,class:'tm-now'}));ink.setAttribute('height',end+120);stage.style.height=(end+120)+'px';
 const host=h('div',{cls:'dy-host'},stage);return[top,host]};

/* ---------- C: the clock bends ---------- */
I.C=(M,Wd)=>{const{top,run,ended}=frame(M,Wd);const rightW=380,gapR=48,nowX=Wd-rightW-gapR;
 const t0=Math.floor((Math.min(...M.sessions.map(s=>s.start))-10*MIN)/(15*MIN))*15*MIN,knee=M.now-90*MIN,kx=nowX*.42;
 const X=t=>t<=knee?(t-t0)/(knee-t0)*kx:kx+(t-knee)/(M.now-knee)*(nowX-kx);
 const stage=h('div',{cls:'dy-stage wide'}),ink=D.svg(Wd,10);ink.classList.add('dy-ink');const g=sv('g',{}),over=sv('g',{});ink.append(g,over);const words=h('div',{cls:'dy-words'});stage.append(ink,words);
 for(const t of[t0,...[9,10,11,12].map(hh=>M.T(`${hh}:00`)),M.T('13:00'),M.T('13:30'),M.T('14:00'),M.now]){if(t<t0)continue;const x=X(t);const lab=h('span',{cls:'tm-t'+(t===M.now?' now en':'')},hm(t));D.at(lab,x,0);words.append(lab);g.append(sv('line',{x1:x,x2:x,y1:30,y2:1200,class:'dy-hr'}))}
 g.append(sv('rect',{x:kx,y:28,width:nowX-kx,height:4,style:'fill:var(--rule)'}));
 let y=70;const Y={};
 for(const s of run){const w=M.waits.find(w=>w.session===s.id);Y[s.id]=y+20;const a=X(s.start),b=s.away?X(s.away):nowX,xs=s.beats.map(([t])=>X(t)),pts=[];for(let x=a;x<=b;x+=2)pts.push({x,y:Y[s.id],w:6+K.bumps(x,xs,8,7)});g.append(sv('path',{d:K.ribbon(pts,{round:!!s.away}),style:`fill:${D.col(s.person)}`}));
  const lab=h('span',{cls:'dy-tn'},h('b',{},s.label),h('span',{},s.intent));D.at(lab,Math.max(kx,Math.min(a,nowX-420)),y-14);lab.style.maxWidth='560px';words.append(lab);
  if(w){over.append(sv('rect',{x:X(w.at)-2,y:Y[s.id]-12,width:4,height:24,class:'dy-blk'}));const box=h('div',{cls:'dy-wait dy-side'},waitWords(w,M));D.at(box,nowX+gapR,y-10,{w:rightW});words.append(box);y+=Math.max(96,w.kind==='question'?150:118)}else y+=74}
 y+=10;for(const s of ended.sort((a,b)=>b.end-a.end)){const yy=y;const a=X(s.start),b=X(s.end);g.append(sv('path',{d:`M${a} ${yy}H${b}`,style:`stroke:${D.col(s.person)};stroke-width:3.4;stroke-linecap:round;fill:none`}));const lab=h('span',{cls:'dy-ln'},s.label);D.at(lab,b+8,yy-11);words.append(lab);y+=20}
 g.append(sv('line',{x1:nowX,x2:nowX,y1:30,y2:y,class:'tm-now'}));ink.setAttribute('height',y+40);stage.style.height=(y+40)+'px';
 const key=h('p',{cls:'dy-sub'},'The clock bends at 12:50: the last hour and a half is drawn as wide as the morning.');D.at(key,kx,y+8);words.append(key);
 return[top,h('div',{cls:'dy-host'},stage)]};
}
