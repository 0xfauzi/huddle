'use strict';
/* The Team clock, which every screen with days to show reuses: the 13 days before today (weekend days half as wide), a
   fine gap, then today from its first hour until now. Days are this computer's days: local midnights, so a day can be
   23 or 25 hours long and a clock that is changed only moves where "now" is. Also the ink every thread is made of: a
   ribbon whose width follows the work, round where it starts and flat where it stops at now. */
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
   hours before now; never before midnight */
K.first=(now,starts=[])=>{const m=K.midnight(now);let t=m+8*HOUR;for(const s of starts)if(s>=m&&s<t)t=Math.floor((s-m)/HOUR)*HOUR+m;return Math.max(m,Math.min(t,Math.floor((now-2*HOUR-m)/HOUR)*HOUR+m))};
/* The clock from x0 to x1 (x1 is now). o.hist: the width of the 13 days (0: none), o.gap: the gap after them,
   o.t0: the first moment of today's part, o.from: a team younger than 13 days shows only the days since it began. */
K.make=(x0,x1,o={})=>{const now=o.now,all=K.days(now),kept=all.filter(d=>!o.from||d.end>o.from),days=kept.length?kept:all,histW=kept.length?o.hist||0:0,gapW=histW?(o.gap??26):0;
 const units=days.reduce((s,d)=>s+(d.wk?.5:1),0),cell=[];let cx=x0;
 for(const d of days){const w=(d.wk?.5:1)*histW/units;cell.push([cx,cx+w]);cx+=w}
 const T0=o.t0??K.first(now),tx0=x0+histW+gapW,span=Math.max(60000,now-T0);
 /* today: linear in time; anything later than now (a clock set back) sits at now */
 const X=ms=>tx0+(Math.max(T0,Math.min(now,ms))-T0)/span*(x1-tx0);
 /* a past day: its hours from 06:00 to 22:00 across its cell; earlier or later sits at the cell's edge */
 const XD=ms=>{const i=K.dayOf(days,ms);if(i<0)return x0;if(i>12)return x0+histW;const[a,b]=cell[i],pad=Math.min(1.5,(b-a)/6),u=Math.max(0,Math.min(1,(ms-days[i].at-6*HOUR)/(16*HOUR)));return a+pad+(b-a-2*pad)*u};
 /* any moment: in the days, in the gap (between the last day and today's first hour), or today */
 const XA=ms=>ms>=T0?X(ms):ms>=days[0].at&&histW?(ms>=days[days.length-1].end?x0+histW+gapW/2:XD(ms)):x0;
 return{x0,x1,now,days,cell,histW,gapW,tx0,nowX:x1,gx:x0+histW+gapW/2,T0,X,XD,XA}};
/* The clock's words along y: the first day ("9 Dec"), each Monday and the last day before today (their dates), the
   hours of today, and now. Labels that would touch are left out, the first day's and now's last of all. */
K.axis=(box,c,o={})=>{const{h}=HUD.core,hm=HUD.core.hm,placed=[];
 const lab=(x,t,cl,w)=>{const al=/st/.test(cl)?0:/en/.test(cl)?1:.5,a=x-w*al,b=a+w;if(placed.some(([p,q])=>a<q+8&&b>p-8))return;placed.push([a,b]);box.append(HUD.draw.at(h('span',{cls:'tm-t '+cl},t),x,o.y||0))};
 const wd=t=>t.length*(o.em||7.6)+2;
 lab(c.nowX,o.nowText||hm(c.now),'now en',wd(hm(c.now)));
 if(c.histW){const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const first=c.days[0],f=new Date(first.at),ft=f.getDate()+' '+MON[f.getMonth()];lab(c.cell[0][0],ft,'st',wd(ft));
  const L=c.days.length-1,last=c.days[L],lt=String(new Date(last.at).getDate());if(L)lab(c.cell[L][1],lt,'en',wd(lt));
  c.days.forEach((d,i)=>{if(i&&i<L&&new Date(d.at).getDay()===1){const t=String(new Date(d.at).getDate());lab(c.cell[i][0],t,'st',wd(t))}})}
 else lab(c.tx0,o.startText||'Today','st',wd(o.startText||'Today'));
 const pxh=(c.nowX-c.tx0)/((c.now-c.T0)/HOUR),step=pxh<26?4:pxh<(o.tiny?44:60)?2:1;
 const m0=K.midnight(c.now);for(let t=Math.ceil((c.T0-m0)/HOUR)*HOUR+m0;t<c.now;t+=step*HOUR){const x=c.X(t);if(x-c.tx0<(c.histW?4:wd('Today')+20))continue;lab(x,hm(t),'',wd('00:00'))}
 /* the widths above are estimates: once laid out, an hour that still touches the first label or now gives way */
 requestAnimationFrame(()=>{const keep=[...box.querySelectorAll('.tm-t.st,.tm-t.now')].map(e=>e.getBoundingClientRect());for(const e of box.querySelectorAll('.tm-t')){if(e.matches('.st,.now'))continue;const q=e.getBoundingClientRect();if(keep.some(r=>q.left<r.right+8&&q.right>r.left-8))e.hidden=true}})};
/* the now line and the fine line between the days and today */
K.lines=(g,c,y0,y1)=>{const sv=HUD.core.sv;g.append(sv('line',{x1:c.nowX,x2:c.nowX,y1:y0,y2:y1,class:'tm-now'}));if(c.histW)g.append(sv('line',{x1:c.gx,x2:c.gx,y1:y0,y2:y1,class:'tm-gap'}))};
/* A ribbon through sampled points {x, y, w}: a round cap where it starts; where it ends, round (o.round) or flat.
   Flat is how every thread meets now: work is still going on there. */
K.ribbon=(pts,o={})=>{const L=[],R=[];for(let i=0;i<pts.length;i++){const a=pts[Math.max(0,i-1)],b=pts[Math.min(pts.length-1,i+1)];let dx=b.x-a.x,dy=b.y-a.y;const l=Math.hypot(dx,dy)||1;dx/=l;dy/=l;const w=pts[i].w/2;L.push([pts[i].x-dy*w,pts[i].y+dx*w]);R.push([pts[i].x+dy*w,pts[i].y-dx*w])}
 const f=p=>p[0].toFixed(1)+' '+p[1].toFixed(1),e=pts[pts.length-1],s=pts[0],r=q=>(q.w/2).toFixed(2);
 const end=o.round?`A${r(e)} ${r(e)} 0 0 1 `:'L',start=o.flatStart?'L':`A${r(s)} ${r(s)} 0 0 1 `;
 return'M'+L.map(f).join('L')+end+f(R[R.length-1])+'L'+R.reverse().map(f).join('L')+start+f(L[0])+'Z'};
/* bumps of work at moments xs; where they crowd (a narrow clock) they merge into one swell instead of adding up */
K.bumps=(x,xs,a,s)=>Math.min(a,xs.reduce((v,b)=>v+a*Math.exp(-(((x-b)/s)**2)),0));
/* moments of work from an activity list [[bucket, count]] and its bucket length */
K.moments=(start,bucket,activity)=>{const out=[];for(const[i,n]of activity||[])if(n>0)out.push(start+(i+.5)*bucket);return out};
}
