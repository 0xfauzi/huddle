'use strict';
/* What a day or a week came to: the screen around the drawing (moves into sum.js). The period and the scope as one
   sentence with its changeable words underlined; what it came to in two sentences; what waits for you, in black; the
   drawing; the key. Then the states: reading, an older Huddle, a period this computer keeps nothing of, nobody worked. */
{
const C=HUD.core,D=HUD.draw,W=HUD.coverModel,CV=HUD.cover,{h,sv}=C;
const DAY=86400000,M=t=>HUD.time.midnight(t);
const SC={};HUD.coverScreen=SC;

/* ---------- the words of what it came to ---------- */
SC.lede=(Md)=>{const P=Md.P,pw=W.periodWords(P,Md.now),wk=P.kind==='week',sc=Md.scope,me=C.me();
 const where=sc.kind==='project'?` in ${sc.project}`:'';
 const ppl=Md.people.map(p=>p.person),total=Md.total,top=[...Md.tracks].sort((a,b)=>b.ms-a.ms)[0];
 const When=pw.subject;
 let ink,grey=[];
 if(sc.kind==='person'){const p=Md.people.find(x=>x.person===sc.person);const projs=[...new Set(Md.tracks.filter(t=>t.lanes.some(l=>l.person===sc.person)).map(t=>t.project))];
  ink=`${W.Who(sc.person)} worked ${W.span(p?p.ms:0)} ${pw.short}, in ${W.count(p?p.tracks.length:0)} piece${p?.tracks.length===1?'':'s'} of work${projs.length>1?` across ${C.list(projs)}`:` in ${projs[0]}`}.`;
  const lead=p?.tracks[0];const others=[...new Set(Md.tracks.flatMap(t=>t.lanes.some(l=>l.person===sc.person)?t.lanes.map(l=>l.person):[]))].filter(x=>x!==sc.person);
  if(lead)grey.push(`Most of it in ${lead.t.label}.`);
  const drove=Md.tracks.filter(t=>t.lanes.some(l=>l.person===sc.person&&l.drove));
  if(drove.length)grey.push(`${W.Who(sc.person)} drove in ${C.list(drove.map(t=>`${W.whose(t.lanes.find(l=>l.host)?.person)} ${t.label}`))}.`);
  else if(others.length)grey.push(`In one session with ${C.list(others.map(W.who))}.`)}
 else if(ppl.length===1){const p=Md.people[0];ink=`Only ${W.who(p.person)} worked${where} ${pw.short}: ${W.span(p.ms)}${p.tracks.length===1?` in ${p.tracks[0].t.label}`:`, most of it in ${p.tracks[0].t.label}`}.`}
 else{const share=top.ms/total;
  ink=share>=.25?`${When} went mostly into ${top.label}: ${W.span(top.ms)}, by ${C.list(top.lanes.map(l=>W.who(l.person)))}.`:`${W.cap(W.count(ppl.length))} people worked ${W.span(total)}${where} ${pw.short}, the most in ${top.label}.`;
  if(false)grey.push(`${W.cap(W.count(ppl.length))} people, ${W.span(total)} in ${W.count(Md.tracks.length)} pieces of work.`)}
 const st=Md.stitches;if(st.length){const pair=s=>[s.a.person,s.b.person].sort((x,y)=>x===me?-1:y===me?1:0).map(W.who),a=pair(st[0]);
  grey.push(st.length===2?`${W.cap(a[0])} and ${a[1]} changed ${W.base(st[0].file)} ${C.plural(Math.round(Math.abs(st[0].b.at-st[0].a.at)/60000),'minute')} apart${wk?` on ${W.dow(st[0].at)}`:''}, and ${C.list(pair(st[1]))} did the same with ${W.base(st[1].file)}.`
   :`${W.cap(a[0])} and ${a[1]} changed ${W.base(st[0].file)} ${C.plural(Math.round(Math.abs(st[0].b.at-st[0].a.at)/60000),'minute')} apart${wk?` on ${W.dow(st[0].at)}`:''}${st.length>2?`, and ${W.count(st.length-1)} more files were changed like that`:''}.`)}
 /* questions: only what the black block above does not already say */
 const ak=Md.asks,open=ak.filter(m=>!m.answered),mine=open.filter(m=>m.to.person===me);
 if(ak.length&&!st.length)grey.push(ak.length===1?(open.length&&!mine.length?`${W.cap(W.whose(ak[0].from.person))} question to ${W.who(ak[0].to.person)} has no answer.`:mine.length?'':'One question went between sessions, and was answered.'):`${W.cap(W.count(ak.length))} questions went between sessions${open.length>mine.length?`; ${W.count(open.length-mine.length)} ${open.length-mine.length===1?'has':'have'} no answer`:mine.length?'':', all answered'}.`);
 if(ppl.length===1&&sc.kind==='project'){const ap=Md.approvals.find(r=>r.answer!=='allowed');if(ap)grey.push(`${W.cap(W.whose(ap.person))} ${ap.summary} ${ap.answer==='timeout'?'asked for an approval; nobody answered in 5 minutes, so it did not run':'was refused'}.`)}
 if(Md.team.length===1)grey.push(`Nobody else is in ${sc.project} yet.`);
 return{ink,grey:grey.filter(Boolean).slice(0,2).join(' ')}};

/* what waits for you: a question to you with no answer */
SC.waits=Md=>Md.asks.filter(m=>!m.answered&&m.to.person===C.me()).map(m=>h('div',{cls:'tm-wait'},h('p',{},`${W.cap(W.whose(m.from.person))} ${m.from.label} asked your ${m.to.label} ${W.when(m.at,Md.now)}: \u201c${m.body}\u201d It has no answer.`),D.btn(`Answer ${m.from.person}`,()=>C.say(`Writing to ${m.from.person}\u2019s ${m.from.label}.`))));

/* ---------- the bar: which days, of what ---------- */
SC.bar=(Md,ui,go)=>{const P=Md.P,pw=W.periodWords(P,Md.now),wk=P.kind==='week',now=Md.now,t0=M(now);
 const prev=wk?M(P.from-3*DAY):M(P.from-DAY/2),next=wk?M(P.from+9*DAY):M(P.from+DAY*1.5),hasNext=next<=t0;
 const PO=[['today','Today'],['yesterday','Yesterday'],['thisweek','This week'],['lastweek','Last week']];
 const per=D.pick(pw.name,PO.map(([v,t])=>[v,t]),v=>go({period:v}),'Which days');
 const sc=Md.scope,SO=[...Object.keys(ui.projects).map(p=>[`p:${p}`,p]),['all','all projects'],...ui.team.map(p=>[`u:${p}`,p===C.me()?'you':p])];
 const scw=sc.kind==='project'?sc.project:sc.kind==='all'?'all projects':W.who(sc.person);
 const scope=D.pick(scw,SO,v=>go({scope:v}),'Of what');
 const bar=h('nav',{cls:'cv-bar','aria-label':'Which days, of what'},
  h('p',{cls:'cv-say'},per,h('span',{cls:'cv-date'},pw.date===pw.name?', ':`, ${pw.date}, `),sc.kind==='person'?['for ',scope]:['in ',scope]),
  ui.older?null:h('span',{cls:'cv-steps'},D.lnk(wk?'The week before':'The day before',()=>go({from:prev,dir:-1})),hasNext?D.lnk(wk?'The week after':'The day after',()=>go({from:next,dir:1})):null,
   wk?null:D.lnk(`All of ${W.periodWords(W.period('week',P.from,now),now).short}`,()=>go({kind:'week',from:P.from,dir:0,zoomOut:P.from})),
   !Md.tracks.length||ui.loading||ui.older?null:D.lnk(ui.copied?'Copied':'Copy it as text',()=>go({copy:true}),{'aria-live':'polite',cls:'lnk cv-copy'+(ui.copied?' cv-done':'')})));
 return bar};

/* ---------- plain text, for a standup or a note ---------- */
SC.text=Md=>{const L=SC.lede(Md),pw=W.periodWords(Md.P,Md.now),out=[`${pw.name}, ${pw.date}${Md.scope.kind==='project'?`, ${Md.scope.project}`:''}`,'',L.ink+(L.grey?' '+L.grey:''),''];
 for(const t of Md.tracks)out.push(`${t.label}: ${C.list(t.lanes.map(l=>`${W.who(l.person)} ${W.span(l.ms,true)}`))}. ${CV.cameTo(t,Md)}`);
 if(Md.asks.length){out.push('');for(const m of Md.asks)out.push(`${W.dw(m.at)} ${C.hm(m.at)} ${m.from.person} asked ${m.to.person}: ${m.body}${m.answered?` Answered: ${m.answer.body}`:' No answer yet.'}`)}
 return out.join('\n')};

/* ---------- a mark, opened ---------- */
/* What a mark says when pressed: built first, measured, and then the drawing makes room for it under the lower of
   the mark's tracks (CV.stage o.room). Returns the node, the track it opens under, and where it points. */
SC.detail=(Md,open,tiny,close)=>{let node=null,at=0,col='var(--mid)',key=null;
 const lower=(A,B)=>Md.tracks.indexOf(A)>Md.tracks.indexOf(B)?A:B;
 if(open.kind==='stitch'){const s=Md.stitches[open.i];at=Math.max(s.a.at,s.b.at);key=lower(s.A,s.B).key;
  node=[h('code',{cls:'mono'},s.file),h('p',{},`${W.Who(s.a.person)} changed it ${W.when(s.a.at,Md.now)}, in ${s.a.label}.`),h('p',{},`${W.Who(s.b.person)} changed it at ${C.hm(s.b.at)}, in ${s.b.label}: ${C.plural(Math.round((s.b.at-s.a.at)/60000),'minute')} later.`),D.row(D.lnk('See both changes',()=>C.say('Opening the file.')),D.lnk('Close',close))]}
 else if(open.kind==='ask'){const m=Md.asks[open.i];at=m.at;key=lower(m.A,m.B).key;col=D.col(m.from.person);
  node=[h('small',{},h('b',{},`${W.cap(W.whose(m.from.person))} ${m.from.label}`),` asked ${m.to.person===C.me()?'your':W.whose(m.to.person)} ${m.to.label} ${W.when(m.at,Md.now)}${m.held?', held, then passed on':''}`),h('q',{},m.body),
   m.answered?[h('small',{},h('b',{},W.Who(m.answer.person)),` answered ${W.span(m.answer.at-m.at)} later`),h('q',{},m.answer.body)]:h('p',{cls:'cv-b'},'No answer yet.'),D.row(m.answered||m.to.person!==C.me()?null:D.btn(`Answer ${m.from.person}`,()=>C.say('Writing.'),'k o'),D.lnk('Close',close))]}
 else if(open.kind==='approval'){const r=Md.approvals[open.i];at=r.at;key=r.A.key;col=D.col(r.person);
  const said=CV.answerSay(r);node=[h('small',{},h('b',{},`${W.cap(W.whose(r.person))} agent`),` in ${r.where}, ${W.when(r.at,Md.now)}, asked to run`),h('code',{cls:'mono'},r.summary),h('p',{},/[.\u201d]$/.test(said)?said:said+'.'),D.row(D.lnk('The record of approvals',()=>C.say('Opening the record.')),D.lnk('Close',close))]}
 const box=h('div',{cls:'cv-det',role:'group','aria-label':open.kind==='stitch'?'Two changes to one file':open.kind==='ask'?'A question between sessions':'A request for approval'},node);box.style.setProperty('--who',col);
 return{box,key,at}};
}
