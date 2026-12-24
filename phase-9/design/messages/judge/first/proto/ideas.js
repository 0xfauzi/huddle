'use strict';
/* The two ideas not kept, drawn on the same data as the fork, so the three can be judged side by side. */
{
const C=HUD.core,D=HUD.draw,{h,sv}=C,SM=HUD.sample;
const I={};HUD.ideas=I;
const ID={'alice/error-pages':'ep','alice/retry-timeouts':'rt','bob/cache-warmup':'cw','carol/webhook-docs':'wd','dana/refund-emails':'re','eli/faster-ci':'fc'};
const OUT={now:['join','Gets it now.'],inbox:['on','In its inbox. Gemini CLI reads it when it next checks.'],offline:['short','dana-desktop is away since 11:40. It goes when it is back.'],held:['bar','Held until eli passes it on.']};

/* B. On the day. What you write sits at the top of the column right of now; your strand runs down beside the now line
   and, at each session that gets it, turns into that session's strand where it ends now. What will happen is said in
   the right column, level with the session. Sessions outside the project are not on the day: a sentence names them. */
I.day=(root)=>{
 const wrap=h('div',{cls:'idb'});root.append(wrap);
 const d=HUD.back.day(wrap,{en:360});
 const xv=d.x1+20,c=C.col('alice');
 const box=h('div',{cls:'idb-w'},h('div',{cls:'write'},h('textarea',{rows:2,'aria-label':'What you write'})),h('p',{cls:'wr9to'},'To ',h('button',{cls:'pick'},'everyone in payments-api'),'.'),h('div',{cls:'row9 r0'},D.btn('Send to six sessions',null,'k')));
 box.querySelector('textarea').value=SM.TEXT;box.style.left=(xv+18)+'px';box.style.top='-14px';box.style.setProperty('--mine',c);d.box.append(box);
 const ids=Object.entries(ID),last=Math.max(...ids.map(([a,id])=>d.ys[id]));
 d.svg.append(D.fibre(`M${xv} 112V${last-26}`,c,1.8));
 for(const[a,id]of ids){const y=d.ys[id],[mk,say]=OUT[SM.WILL[a].will],end=d.x1+6;
  const t=D.fibre(`M${xv} ${y-26}C${xv} ${y-8} ${xv-4} ${y} ${xv-12} ${y}H${end+(mk==='short'?18:mk==='bar'?10:0)}`,c,1.8);d.svg.append(t);
  if(mk==='join')d.svg.append(sv('circle',{cx:end,cy:y,r:4.4,style:`fill:${c};stroke:var(--bg);stroke-width:2.2`}));
  else if(mk==='on')d.svg.append(D.ring(end,y,c));else if(mk==='short')d.svg.append(D.ring(end+14,y,c));
  else d.svg.append(sv('rect',{x:end+4,y:y-11,width:5.5,height:22,rx:2.7,style:`fill:${C.col('eli')}`}));
  const w=h('p',{cls:'idb-say'},say);w.style.left=(xv+18)+'px';w.style.top=(y-11)+'px';d.box.append(w)}
 const out=h('p',{cls:'idb-out'},'Also bob\u2019s ledger-export, carol\u2019s search-ranking and eli\u2019s dns-cutover, outside payments-api: they are not on this day. ',h('button',{cls:'lnk'},'Add them'));root.append(out)};

/* C. When it arrives. One row per session, a column for each moment it can reach the agent, from now to never: your
   strand runs right until the moment it arrives there. */
I.clock=(root)=>{
 const wrap=h('div',{cls:'idc'});root.append(wrap);
 const left=h('div',{cls:'idc-l'},h('h2',{},'Write'),h('div',{cls:'write'},h('textarea',{rows:3,'aria-label':'What you write'})),h('p',{cls:'wr9to'},'To ',h('button',{cls:'pick'},'everyone in payments-api'),'.'),h('div',{cls:'row9 r0'},D.btn('Send to six sessions',null,'k')));
 left.querySelector('textarea').value=SM.TEXT;left.style.setProperty('--mine',C.col('alice'));wrap.append(left);
 const cols=['Now','At its next check','When its computer is back','When its person passes it on','Never'],ix={now:0,inbox:1,offline:2,held:3},W=root.clientWidth<900?root.clientWidth-32:Math.min(860,root.clientWidth-560),cx=i=>200+i*(W-240)/(cols.length-1);
 const ch=h('div',{cls:'idc-c'});ch.style.width=W+'px';wrap.append(ch);
 const svg=sv('svg',{width:W,height:440,class:'dy9s','aria-hidden':'true'});ch.append(svg);
 cols.forEach((t,i)=>{svg.append(sv('line',{x1:cx(i),x2:cx(i),y1:44,y2:420,style:'stroke:var(--rule);stroke-width:1'}));const l=h('span',{cls:'idc-h'},t);l.style.left=cx(i)+'px';ch.append(l)});
 Object.entries(ID).forEach(([a,id],k)=>{const s=SM.TO.sessions.find(x=>x.address===a),y=80+k*58,i=ix[SM.WILL[a].will],c=C.col('alice'),x=cx(i);
  svg.append(D.fibre(`M170 ${y}H${x-(i===0?0:6)}`,c,i===0?3:1.8,{dash:i===0?null:'1 6'}));
  if(i===0)svg.append(sv('circle',{cx:x,cy:y,r:4.4,style:`fill:${c}`}));else if(i===3)svg.append(sv('rect',{x:x-2.75,y:y-11,width:5.5,height:22,rx:2.7,style:`fill:${C.col(s.person)}`}));else svg.append(D.ring(x,y,c));
  const n=h('p',{cls:'idc-n'},h('b',{},s.person===C.me()?'You':s.person),' ',h('span',{},s.name));n.style.top=(y-12)+'px';ch.append(n)})};
}
