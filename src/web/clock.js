'use strict';
/* The Team clock, which every screen with days to show reuses: the 13 days before today (weekend days half as wide), a
   fine gap, then today from its first hour until now. Days are this computer's days: local midnights, so a day can be
   23 or 25 hours long and a clock that is changed only moves where "now" is. The marks themselves (the ribbon, the
   bumps, the now line, where the labels go) are draw.js's: clock.js only says where on the clock things fall. */
{
const DAY=86400000,HOUR=3600000;
const K={};HUD.clock=K;
/* smoothstep, 0 to 1 */
K.sst=u=>u<=0?0:u>=1?1:u*u*(3-2*u);
/* local midnight of the day `ms` is in, `back` days earlier */
K.midnight=(ms,back=0)=>{const d=new Date(ms);d.setHours(0,0,0,0);if(back)d.setDate(d.getDate()-back);return d.getTime()};
const weekend=ms=>{const g=new Date(ms).getDay();return g===0||g===6};
/* the 13 days before today, oldest first: {at (local midnight), end (next midnight), wk} */
K.days=now=>{const out=[];for(let b=13;b>=1;b--){const at=K.midnight(now,b),end=K.midnight(now,b-1);out.push({at,end,wk:weekend(at)})}return out};
/* which of those days `ms` falls in (-1: before them, 13: today or later) */
K.dayOf=(days,ms)=>{if(ms<days[0].at)return-1;for(let i=0;i<days.length;i++)if(ms<days[i].end)return i;return 13};
/* the first hour today's part shows: 08:00, earlier if something today started earlier, and never less than two
   hours before now. A day does not end at midnight: a session that began the evening before (at 18:00 or later) and
   is still on the clock pulls the first hour back to its own, so that at 00:25 a session begun at 21:40 is seen whole;
   otherwise never before midnight. And the drawing is the page: today's first work (a session, a join, the team's
   start) stands near the left of today's part, never two hours of empty hair with every strand crowded at now. When
   it all began minutes ago (three sessions since 03:59, at 04:00) the part starts just before it, a clock of minutes. */
K.lead=(e,now,floor=10000)=>{const MIN=60000,m=K.midnight(now),span=Math.max(10000,Math.min(floor,(now-e)*1.08),(now-e)*1.05),need=Math.min(e-Math.min(MIN/4,(now-e)*.04),now-span);
 const q=span<12*MIN?0:span<HOUR?5*MIN:span<3*HOUR?15*MIN:HOUR;return q?Math.floor((need-m)/q)*q+m:need};
/* o.floor: the shortest today's part may be. The Team's was twenty minutes (?p9=team-first, DECISIONS 19); DESIGN-BAR 13
   (two friends, one evening) puts above it that what happened fills at least half of the axis: K.lead never makes the part longer
   than 8% more than what happened (the lead, rounds 3 and 4: the width is used, the first dot near the left), and K.TODAY (two minutes) is only the cap for a team seconds old */
K.TODAY=2*60000;
K.first=(now,starts=[],o={})=>{const m=K.midnight(now),eve=m-6*HOUR;let t=m+8*HOUR,lo=m,e=null;
 for(const s of starts)if(s>=eve&&s<now)e=e==null?s:Math.min(e,s);
 for(const s of starts)if(s>=eve&&s<t&&s<now){t=Math.floor((s-m)/HOUR)*HOUR+m;if(s<m)lo=Math.min(lo,t)}
 let t0=Math.max(lo,Math.min(t,Math.floor((now-2*HOUR-m)/HOUR)*HOUR+m));
 if(e!=null&&e>=t0&&(e-t0)>(now-t0)*.16)t0=Math.max(t0,K.lead(e,now,o.floor));
 return t0};
/* the steps of today's labels: whole hours (every 2 or 4 where they crowd), or, on a clock of minutes, the first of
   1, 2, 5, 10, 15 or 30 minutes that leaves room between them */
K.step=(pxh,tiny,least=1)=>{const gap=tiny?64:112;if(pxh*.5<gap)return pxh<22?4*HOUR:pxh<(tiny?44:64)?2*HOUR:HOUR;
 for(const s of[1,2,5,10,15,30].filter(s=>s>=least))if(pxh*s/60>=gap)return s*60000;return HOUR};
/* The clock from x0 to x1 (x1 is now). o.hist: the width of the 13 days (0: none), o.gap: the gap after them,
   o.t0: the first moment of today's part, o.from: a team younger than 13 days shows only the days since it began,
   o.tiny: a phone's clock, whose past days are too narrow for hours (each bead a morning or an afternoon). */
K.make=(x0,x1,o={})=>{const now=o.now,all=K.days(now),kept=all.filter(d=>!o.from||d.end>o.from),days=kept.length?kept:all,histW=kept.length?o.hist||0:0,gapW=histW?(o.gap??26):0;
 const units=days.reduce((s,d)=>s+(d.wk?.5:1),0),cell=[];let cx=x0;
 for(const d of days){const w=(d.wk?.5:1)*histW/units;cell.push([cx,cx+w]);cx+=w}
 const T0=o.t0??K.first(now),tx0=x0+histW+gapW,span=Math.max(60000,now-T0);
 /* today: linear in time; anything later than now (a clock set back) sits at now */
 const X=ms=>tx0+(Math.max(T0,Math.min(now,ms))-T0)/span*(x1-tx0);
 /* a past day: its hours from 08:00 to 20:00 across its cell, earlier or later at the cell's edge; on a phone a moment
    before 13:00 at the cell's start and after it at its end, so that a day's work is a bead and not a dot (the
    prototypes' XD, b-team.js and f-ink.js) */
 const XD=ms=>{const i=K.dayOf(days,ms);if(i<0)return x0;if(i>12)return x0+histW;const[a,b]=cell[i],pad=Math.min(o.tiny?1.2:1.5,(b-a)/6),h=ms-days[i].at,u=o.tiny?(h<13*HOUR?0:1):Math.max(0,Math.min(1,(h-8*HOUR)/(12*HOUR)));return a+pad+(b-a-2*pad)*u};
 /* any moment: in the days, in the gap (between the last day and today's first hour), or today */
 const XA=ms=>ms>=T0?X(ms):ms>=days[0].at&&histW?(ms>=days[days.length-1].end?x0+histW+gapW/2:XD(ms)):x0;
 return{x0,x1,now,days,cell,histW,gapW,tx0,nowX:x1,gx:x0+histW+gapW/2,T0,X,XD,XA}};
/* The clock's words along y: the first day ("9 Dec"), each Monday (its date), the hours of today, and now. Labels that would touch are left out, the first day's and now's last of all. */
K.axis=(box,c,o={})=>{const hm=HUD.core.hm,D=HUD.draw,L=[];
 L.push([c.nowX,o.nowText||hm(c.now),o.nowAt||'now']);/* centred on the now line, as in the prototype */
 if(c.histW){const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const first=c.days[0],f=new Date(first.at),ft=f.getDate()+' '+MON[f.getMonth()];L.push([c.cell[0][0],ft,'st']);
  /* each Monday, with room to the first day and to the gap (the prototype's axis) */
  c.days.forEach((d,i)=>{const x=c.cell[i][0];if(i&&new Date(d.at).getDay()===1&&x-c.x0>(o.tiny?40:56)&&x<c.x0+c.histW-(o.tiny?20:44))L.push([x,String(new Date(d.at).getDate()),'st'])})}
 else L.push([c.tx0,o.startText||'Today','st']);
 /* o.today: a short today (under two hours, early in the day) is named where it begins, as ?p9=team-first (DECISIONS 19) */
 if(c.histW&&o.today&&c.now-c.T0<2*HOUR)L.push([c.tx0,'Today','st']);
 const wd=t=>t.length*(o.em||7.6)+2,pxh=(c.nowX-c.tx0)/((c.now-c.T0)/HOUR),step=K.step(pxh,o.tiny,o.least);
 /* a clock that reaches back past midnight names the midnight by its date; an hour a few minutes before now is not
    named beside now ("23:00 23:02" reads as two clocks) */
 const m0=K.midnight(c.now);for(let t=Math.ceil((c.T0-m0)/step)*step+m0;t<c.now;t+=step){const x=c.X(t);if(x-c.tx0<(c.histW?o.first??(o.tiny?14:-1):wd('Today')+20)||c.nowX-x<(o.tiny?34:52)||c.now-t<step*.5&&c.nowX-x<140||hm(t)===hm(c.now))continue;L.push([x,t===m0&&c.T0<m0?D.day(t):hm(t),''])}
 /* a clock of minutes has no hour inside it: its first moment is named where today's part begins */
 if(c.now-c.T0<HOUR&&c.histW&&step>=HOUR&&!o.today)L.push([c.tx0,hm(c.T0),'st']);
 /* placed by draw.js: labels that would touch are left out, the first day's and now's last of all */
 D.axis(box,L,{y:o.y??4,em:o.em})};
/* the now line and the fine line between the days and today */
K.lines=(g,c,y0,y1)=>{const D=HUD.draw;g.append(D.now(c.nowX,y0,y1));if(c.histW)g.append(D.gap(c.gx,y0,y1))};
/* A ribbon through sampled points {x, y, w}: a round cap where it starts; where it ends, round (o.round) or flat.
   Flat is how every thread meets now: work is still going on there. Drawn by draw.js (one hand). */
K.ribbon=(pts,o={})=>HUD.draw.ribbonPath(pts,{flat:o.flatStart&&!o.round?'both':o.flatStart?'start':o.round?'':'end'});
/* bumps of work at moments xs; where they crowd (a narrow clock) they merge into one swell instead of adding up */
K.bumps=(x,xs,a,s)=>HUD.draw.bumps(x,xs,a,s);
/* moments of work from an activity list [[bucket, count]] and its bucket length */
K.moments=(start,bucket,activity)=>{const out=[];for(const[i,n]of activity||[])if(n>0)out.push(start+(i+.5)*bucket);return out};
}
