'use strict';
/* What a day or a week came to: the words around the loom (moves into sum.js). The period and the scope as one sentence
   with its changeable words underlined; what it came to in one or two sentences; what waits for you, in black; and what
   an opened lane or mark says, in the room the loom makes under it. */
{
const C=HUD.core,D=HUD.draw,W=HUD.coverModel,{h}=C;
const DAY=86400000,M=t=>HUD.time.midnight(t);
const SC={};HUD.coverScreen=SC;
const mins=ms=>C.plural(Math.round(ms/60000),'minute');

/* ---------- what it came to, in words ---------- */
SC.lede=Md=>{const P=Md.P,pw=W.periodWords(P,Md.now),wk=P.kind==='week',sc=Md.scope,me=C.me();
 const where=sc.kind==='project'?` in ${sc.project}`:'';
 const ppl=Md.people,total=Md.total,top=Md.lanes[0];let ink,grey=[];
 if(sc.kind==='person'){const p=ppl.find(x=>x.person===sc.person);const projs=[...new Set(p.lanes.map(x=>x.t.project))];
  ink=`${W.Who(sc.person)} worked ${W.span(p.ms)} ${pw.short}, in ${W.count(p.lanes.length)} piece${p.lanes.length===1?'':'s'} of work${projs.length>1?` across ${C.list(projs)}`:` in ${projs[0]}`}.`;
  const drove=p.lanes.filter(x=>x.drove);
  grey.push(`Most of it in ${p.lanes[0].t.label}${drove.length?`, and ${W.who(sc.person)} drove in ${C.list(drove.map(x=>`${W.whose(x.t.people[0].person)} ${x.t.label}`))}`:''}.`)}
 else if(ppl.length===1){const p=ppl[0];ink=`Only ${W.who(p.person)} worked${where} ${pw.short}: ${W.span(p.ms)}${p.lanes.length===1?` in ${p.lanes[0].t.label}`:`, most of it in ${p.lanes[0].t.label}`}.`}
 else{const share=top.ms/total;
  ink=share>=.25?`${pw.subject} went mostly into ${top.label}: ${W.span(top.ms)}, by ${C.list(top.people.map(l=>W.who(l.person)))}.`:`${W.Count(ppl.length)} people worked ${W.span(total)}${where} ${pw.short}, the most in ${top.label}.`}
 const st=Md.stitches;if(st.length){const pair=s=>[s.a.person,s.b.person].sort((x,y)=>x===me?-1:y===me?1:0).map(W.who),a=pair(st[0]);
  grey.push(`${W.cap(a[0])} and ${a[1]} changed ${W.base(st[0].file)} ${mins(Math.abs(st[0].b.at-st[0].a.at))} apart${wk?` on ${W.dow(st[0].at)}`:''}${st.length>1&&!wk?`; ${C.list(pair(st[1]))} did the same with ${W.base(st[1].file)}`:''}.`)}
 const qs=Md.asks.filter(a=>a.kind==='question'),open=qs.filter(a=>!a.answer&&a.end!=='wait');
 if(qs.length&&!st.length&&sc.kind!=='person')grey.push(qs.length===1?(open.length?`${W.cap(W.whose(qs[0].from))} question to ${W.who(qs[0].to)} has no answer.`:qs[0].end==='wait'?'':'One question went between sessions, and was answered.')
  :`${W.Count(qs.length)} questions went between sessions${open.length?`; ${W.count(open.length)} ${open.length===1?'has':'have'} no answer`:qs.some(a=>a.end==='wait')?'':', all answered'}.`);
 if(ppl.length===1&&sc.kind==='project'){const ap=Md.asks.find(r=>r.kind==='approval'&&r.end!=='dot');if(ap)grey.push(`${W.cap(W.whose(ap.from))} ${ap.summary} ${ap.end==='ring'?'asked for a yes; nobody answered in 5 minutes, so it did not run':'was refused'}.`)}
 if(Md.team.length===1)grey.push(`Nobody else is in ${sc.project} yet.`);
 return{ink,grey:grey.filter(Boolean).slice(0,2).join(' ')}};

/* what waits for you: a question to you with no answer. The one black thing on the screen. */
SC.waits=Md=>Md.asks.filter(a=>a.end==='wait').map(a=>h('div',{cls:'tm-wait'},h('p',{},`${W.cap(W.whose(a.from))} ${a.A.label} asked your ${a.label} ${W.when(a.at,Md.now)}: \u201c${a.body}\u201d`),D.btn(`Answer ${a.from}`,()=>C.say(`Writing to ${a.from}\u2019s ${a.A.label}.`))));

/* ---------- the bar: which days, of what ---------- */
SC.bar=(Md,ui,go)=>{const P=Md.P,pw=W.periodWords(P,Md.now),wk=P.kind==='week',now=Md.now,t0=M(now);
 const prev=wk?M(P.from-3*DAY):M(P.from-DAY/2),next=wk?M(P.from+9*DAY):M(P.from+DAY*1.5),hasNext=next<=t0;
 const PO=[['today','Today'],['yesterday','Yesterday'],['thisweek','This week'],['lastweek','Last week']];
 const per=D.pick(pw.name,PO,v=>go({period:v}),'Which days');
 const sc=Md.scope,SO=[...Object.keys(ui.projects).map(p=>[`p:${p}`,p]),['all','all projects'],...ui.team.slice(0,8).map(p=>[`u:${p}`,p===C.me()?'you':p])];
 const scw=sc.kind==='project'?sc.project:sc.kind==='all'?'all projects':W.who(sc.person);
 const scope=D.pick(scw,SO,v=>go({scope:v}),'Of what');
 return h('nav',{cls:'cv-bar','aria-label':'Which days, of what'},
  h('p',{cls:'cv-say'},per,h('span',{cls:'cv-date'},pw.date===pw.name?', ':`, ${pw.date}, `),sc.kind==='person'?['for ',scope]:['in ',scope]),
  ui.older?null:h('span',{cls:'cv-steps'},D.lnk(wk?'The week before':'The day before',()=>go({from:prev,dir:-1})),hasNext?D.lnk(wk?'The week after':'The day after',()=>go({from:next,dir:1})):null,
   wk?null:D.lnk(`All of ${W.periodWords(W.period('week',P.from,now),now).short}`,()=>go({kind:'week',from:P.from,dir:0,zoomOut:P.from})),
   !Md.lanes.length||ui.loading?null:D.lnk(ui.copied?'Copied':'Copy it as text',()=>go({copy:true}),{cls:'lnk cv-copy'+(ui.copied?' cv-done':'')})))};

/* ---------- plain text, for a standup or a note ---------- */
SC.text=Md=>{const L=SC.lede(Md),pw=W.periodWords(Md.P,Md.now),out=[`${pw.name}, ${pw.date}${Md.scope.kind==='project'?`, ${Md.scope.project}`:''}`,'',L.ink+(L.grey?' '+L.grey:''),''];
 for(const t of Md.lanes)out.push(`${t.label}: ${C.list(t.people.map(l=>`${W.who(l.person)} ${W.span(l.ms,true)}`))}. ${SC.cameTo(t,Md)}`);
 if(Md.asks.length){out.push('');for(const a of Md.asks)out.push(a.kind==='question'?`${W.dw(a.at)} ${C.hm(a.at)} ${a.from} asked ${a.to}: ${a.body}${a.answer?` Answered: ${a.answer.body}`:' No answer yet.'}`:`${W.dw(a.at)} ${C.hm(a.at)} ${a.from}'s agent asked to run ${a.summary}: ${a.end==='dot'?'yes, from '+a.by:a.end==='cut'?'refused by '+a.by:'nobody answered'}.`)}
 return out.join('\n')};

/* how a piece of work ended, as of the period */
SC.cameTo=(t,Md)=>{const wk=Md.P.kind==='week';
 if(t.cutOff)return`Not read after ${C.hm(Md.cut)}.`;
 if(t.live)return'Still going.';
 if(t.goesOn)return wk?'Went on the week after.':'Went on the next day.';
 return wk?`Ended ${W.dow(t.last)} ${C.hm(t.last)}.`:`Ended ${C.hm(t.last)}.`};

/* ---------- what an opened lane or mark says ---------- */
/* Built first and measured, so the loom can make room for it under the lane it belongs to. */
const agentOf=s=>({'claude-code':'Claude Code',codex:'Codex',gemini:'Gemini CLI'})[s.agent]||'An agent';
const daysOf=xs=>{const ds=[...new Set(xs.map(x=>M(x)))].sort((a,b)=>a-b);return ds.length>2?`${W.dow(ds[0])} to ${W.dow(ds.at(-1))}`:C.list(ds.map(W.dow))};
SC.detail=(Md,open,close)=>{let node,key=null,at=0,col='var(--mid)',label;const me=C.me();
 const lower=(A,B)=>!B?A:Md.lanes.indexOf(A)<Md.lanes.indexOf(B)?A:B;/* the higher of the two lanes */
 if(open.kind==='lane'){const t=Md.lanes.find(x=>x.key===open.key);key=t.key;at=t.first;label=`What ${t.label} held`;
  const rows=t.sessions.map(s=>{const g=s.with.map(w=>`${W.who(w.person)} ${w.drove?'drove':'watched'} ${daysOf([w.from])}`);
   return h('li',{},h('p',{},h('b',{},`${W.cap(W.whose(s.person))} ${agentOf(s)}`),` on ${s.machine}, ${C.plural(s.prompts,'prompt')}, ${daysOf(s.beats.map(b=>b[0]))}.`,g.length?' '+W.cap(C.list(g))+'.':''),D.lnk('Open the session',()=>C.say(`Opening ${s.label}.`)))});
  node=[h('ul',{cls:'cv-ss'},rows),h('p',{cls:'cv-dm'},`${SC.cameTo(t,Md)} ${t.files.length?`Most changed: ${C.list(t.files.slice(0,2).map(W.base))}.`:''}`),D.row(D.lnk('Close',close))]}
 else if(open.kind==='stitch'){const s=Md.stitches[open.i];at=Math.max(s.a.at,s.b.at);key=lower(s.A,s.B).key;label='Two changes to one file';
  node=[h('code',{cls:'mono cv-df'},s.file),h('p',{},`${W.Who(s.a.person)} changed it ${W.when(s.a.at,Md.now)}, in ${s.a.label}.`),h('p',{},`${W.Who(s.b.person)} changed it at ${C.hm(s.b.at)}, in ${s.b.label}: ${mins(s.b.at-s.a.at)} later.`),D.row(D.lnk('See both changes',()=>C.say('Opening the file.')),D.lnk('Close',close))]}
 else if(open.kind==='ask'){const a=Md.asks[open.i];at=a.at;key=lower(a.A,a.B).key;col=D.col(a.from);
  if(a.kind==='question'){label='A question between sessions';
   node=[h('small',{},h('b',{},`${W.cap(W.whose(a.from))} ${a.A.label}`),` asked ${a.to===me?'your':W.whose(a.to)} ${a.label} ${W.when(a.at,Md.now)}${a.held?'. It was held, then passed on':''}`),h('q',{},a.body),
    a.answer?[h('small',{},h('b',{},W.Who(a.answer.person)),` answered ${W.span(a.answer.at-a.at)} later`),h('q',{},a.answer.body)]:h('p',{cls:'cv-b'},'No answer yet.'),
    D.row(a.end==='wait'?D.btn(`Answer ${a.from}`,()=>C.say('Writing.'),'k o'):null,D.lnk('Close',close))]}
  else{label='A request for a yes';const said=a.end==='dot'?`${W.Who(a.by)} said yes.`:a.end==='cut'?`${W.Who(a.by)} refused it${a.note?`: \u201c${a.note}\u201d`:'.'}`:'Nobody answered in 5 minutes, so it did not run.';
   node=[h('small',{},h('b',{},`${W.cap(W.whose(a.from))} agent`),` in ${a.A.label}, ${W.when(a.at,Md.now)}, asked to run`),h('code',{cls:'mono cv-df'},a.summary),h('p',{},said),D.row(D.lnk('The record of approvals',()=>C.say('Opening the record.')),D.lnk('Close',close))]}}
 const box=h('div',{cls:'cv-det',role:'group','aria-label':label,tabindex:'-1'},node);box.style.setProperty('--who',col);
 return{box,key,at}};
}
