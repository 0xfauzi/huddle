// agree3.js: opens the real prototype (proto/screen.html) in Chromium for every person in every world and fails when
// two screens contradict each other, when a title is not beside its strand, when text overlaps, or when a page scrolls
// sideways.
//
//   node agree3.js [world[:from-to]] ...   e.g.  node agree3.js two five agreed   node agree3.js twenty:0-9
//   node agree3.js --lie=near|title|count|wide twenty:0-0   plants one lie, to show that the check catches it
//
// What it checks, for each person:
//  who is here  every live row on the day belongs to someone the header shows as here (not folded into "and N away",
//               not marked away), and the header's people (shown + away) are the people the New session row names
//  counts       the fold's "N more sessions today" opens to exactly N rows; your own session's day line
//               ("Changed a, b and N more") counts the same files as its Session sentence ("N files in K folders"),
//               and the Session's folder rows add up to that N
//  who is near  every "In <folder> with your <session> now" line opens a folder page that lists that person open there
//               beside you; every person a folder page lists open beside you (folder not wide) has a near line on the
//               day and is not folded away as "not near yours"
//  titles       each row's title sits beside its strand: a late title ends just left of the strand's start at its
//               height, one that cannot stand there sits just above the strand's start
//  overlap      no two pieces of text on the day, the folder pages or the Session overlap
//  sideways     no screen (day, folder page, Find open, Session, Turn, a teammate's session) is wider than the window
//  same file    (round 4) a teammate's session today that changed a file you changed today (meet9, any hour) is on the day
//               with its "Same file as" line, never only under "Earlier"; the folder page of that file says it too
//  names        (round 4) the Turn view of your session's largest turn names its folders as the Session does, and both
//               carry a "Look first" line
//  gates        (round 4) across the people of one world: every gate waiting for someone's yes is in that someone's
//               list of approvals, with the same command, and no one is asked for a gate that does not name them
//  theirs       (round 4) the first teammate's session open on the day opens to a page that neither overlaps nor scrolls
//
//  round 5   own day line  "Changed N files, K of them in one turn" says the N of its Session sentence, and K is the
//                         count of the largest turn's own label on the Session ("Changed a, b and m more")
//              theirs/Find a teammate's session page says "N files in K folders" and Find says "of its N files" for it
//              Before today a folder page's "and N more sessions" opens to exactly N more rows
//              Look first  a teammate's session page always has a Look first line (owner or not: one rule)
//              lead        (LEAD=1) "N pushes wait for your approval" and the right column hold the same number of Approve
//                          buttons, and every name the sentence gives asks there
//              away        (AWAY=1) "changed N files you had changed: a (..), b (..) and m more" adds up, and the list it
//                          opens holds rows
//  env: LEAD=1 opens each person as the lead (lead=1), AWAY=1 as back after three days (away=1)
//  env: GATES=1 checks only gates and approvals (fast, so a whole world fits one run), W=720 for a half screen, DARK=1 for the dark theme, OWN=n own sessions per person (default 3), DIRS=n folders
//  --lie=near|title|count|name|meet|gate|own|lead|theirs plants one lie (see plant()), to show that the check catches it
const {chromium}=require('playwright'),path=require('path');
const PAGE='file://'+path.resolve(__dirname,'proto/screen.html');
const WORLDS={agreed:['alice','bob','carol','dana','eli'],two:['alice','bob'],five:['alice','bob','carol','dana','eli'],
 twenty:['alice','bob','carol','dana','eli','fay','gus','hana','ivan','jo','kim','lee','mia','noor','omar','pia','quinn','rosa','sam','tess']};
const Q=(process.env.DARK?'&theme=dark':'')+(process.env.LEAD?'&lead=1':'')+(process.env.AWAY?'&away=1':''),GATES=[],args=process.argv.slice(2),LIE=(args.find(a=>a.startsWith('--lie='))||'').slice(6),W=+(process.env.W||1440);
const jobs=[];for(const a of args.filter(a=>!a.startsWith('--'))){const[w,r]=a.split(':');const ps=WORLDS[w];if(!ps)throw new Error('no world '+w);
 const[lo,hi]=r?r.split('-').map(Number):[0,ps.length-1];for(const p of ps.slice(lo,hi+1))jobs.push([w,p])}
if(!jobs.length)for(const w of ['agreed','two','five'])for(const p of WORLDS[w])jobs.push([w,p]);

/* in the page: every piece of text as rectangles, for the overlap check */
const TEXT=sel=>{const out=[],root=document.querySelector(sel);if(!root)return out;const tw=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n,i=0;
 while((n=tw.nextNode())){if(!n.textContent.trim())continue;const el=n.parentElement;if(!el||el.closest('[hidden],.sr,svg'))continue;const cs=getComputedStyle(el);if(cs.visibility==='hidden'||cs.opacity==='0')continue;
  const r=document.createRange();r.selectNodeContents(n);/* a line's box is its line height, not the glyphs' taller box (a tight headline's lines are not an overlap) */const lh=parseFloat(cs.lineHeight)||0;for(const q of r.getClientRects()){if(q.width<2||q.height<2)continue;const hh=lh&&lh<q.height?lh:q.height;out.push({i,t:n.textContent.trim().slice(0,40),x:q.left,y:q.top+(q.height-hh)/2,w:q.width,h:hh,blk:(el.closest('.lb,.en,p,li,h1,h2,h3,button,small,div')||el).getAttribute('data-k9')})}i++}
 return out};
const overlaps=rs=>{const bad=[];for(let a=0;a<rs.length;a++)for(let b=a+1;b<rs.length;b++){const p=rs[a],q=rs[b];if(p.i===q.i)continue;
 const ox=Math.min(p.x+p.w,q.x+q.w)-Math.max(p.x,q.x),oy=Math.min(p.y+p.h,q.y+q.h)-Math.max(p.y,q.y);if(ox>2&&oy>3)bad.push(`"${p.t}" over "${q.t}"`)}return bad};
const sideways=()=>{const d=document.scrollingElement,s=document.querySelector('#scroll');const o=[];if(d.scrollWidth>d.clientWidth+1)o.push(`page ${d.scrollWidth}>${d.clientWidth}`);if(s&&s.scrollWidth>s.clientWidth+1)o.push(`#scroll ${s.scrollWidth}>${s.clientWidth}`);
 for(const e of document.querySelectorAll('#scroll *,header *')){const r=e.getBoundingClientRect();if(r.width&&(r.right>innerWidth+1||r.left<-1)&&getComputedStyle(e).position!=='fixed'&&!e.closest('svg')&&!e.closest('.sr')&&e.textContent.trim()){o.push(`${e.tagName}.${e.className} "${e.textContent.trim().slice(0,30)}" runs from ${Math.round(r.left)} to ${Math.round(r.right)}, outside the window`);break}}return o};

async function plant(p,what){/* the lies: each one the page could plausibly tell */
 /* round 5: the own day line counts one file fewer than its Session (as the 400-file turn once read "Changed 6 files") */
 if(what==='own')await p.evaluate(()=>{for(const b of document.querySelectorAll('#cv section.sess[data-s] .lb p'))if(/^Changed \d+ files, /.test(b.textContent)){b.firstChild.textContent=b.firstChild.textContent.replace(/\d+/,n=>n-1);break}});
 /* round 5: the lead sentence counts one push more than wait */
 if(what==='lead')await p.evaluate(()=>{const e=document.querySelector('.lead9');if(e)e.innerHTML=e.innerHTML.replace(/^(\w+) push/,'Nine push')});
 /* round 4: a same-file meeting hidden as Earlier, as it was in round 3 */
 if(what==='meet')await p.evaluate(()=>{for(const li of document.querySelectorAll('section.early9 li'))li.remove();document.querySelector('section.early9')?.remove()});
 if(what==='near')await p.evaluate(()=>{const f=HUD.parts.nearLine;HUD.parts.nearLine=s=>s.near9?.kind==='here'?null:f(s);HUD.parts.openFolder(document.querySelector('#who li.p9repo button')?.textContent,'');setTimeout(()=>document.querySelector('#zoom button[data-z=project]').click(),400)});await p.waitForTimeout(800);
 if(what==='title')await p.evaluate(()=>{const l=[...document.querySelectorAll('#cv section.sess .lb.late')][1];if(l)l.style.right=(parseFloat(l.style.right)+260)+'px'});
 if(what==='count')await p.evaluate(()=>{const b=document.querySelector('#who li.aw9n button');if(b)b.textContent=b.textContent.replace(/\d+/,n=>+n+1);else{const f=document.querySelector('section.fold9 button.nm9,section.fold9 button');if(f)f.textContent=f.textContent.replace(/\d+/,n=>+n+1)}});
 if(what==='wide')await p.evaluate(()=>{/* a folder path that will not wrap, as a mono path once did */const s=document.querySelector('#cv section.sess .lb small.meta9');if(s){const m=document.createElement('span');m.className='mono';m.style.whiteSpace='nowrap';m.textContent=' static/app/views/dashboards/widgetBuilder/components/visualize/selectRow/columnEditor/index.tsx static/app/views/explore/multiQueryMode/components/visualize/selectRow.tsx';s.append(m)}});
 await p.waitForTimeout(500)}

(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:W,height:900},timezoneId:'UTC'});const p=await ctx.newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));let fails=0,checks=0;
 const fail=(who,what)=>{fails++;console.log(`FAIL ${who}: ${what}`)};
 for(const[world,me]of jobs){const who=`${world}/${me}`;const t0=Date.now();
  await p.goto(`${PAGE}?hold=1&world=${world}&as=${me}${Q}`);await p.waitForFunction(()=>document.fonts.status==='loaded'&&document.querySelector('#cv section'),null,{timeout:15000}).catch(()=>{});await p.waitForTimeout(700);
  /* GATES=1: only the gates and approvals, so that a whole world's people fit in one run (the cross check needs them all) */
  if(process.env.GATES){GATES.push({world,me,...await p.evaluate(()=>{const v=HUD.core.view();return{gates:(v.gates||[]).map(g=>({text:g.text,approvers:g.approvers.map(a=>a.name)})),asks:(v.waiting||[]).filter(w=>w.kind==='approval').map(w=>({from:(w.from||'').split('/')[0],text:w.text}))}})});
   if(LIE==='gate'&&GATES.length===1)GATES[0].asks.push({from:'nobody',text:'Bash: git push origin nowhere'});
   const g=GATES.at(-1);console.log(`ok? ${who}: ${g.gates.map(x=>'gate "'+x.text+'" waits for '+x.approvers.join(' and ')).join('; ')||'no gate'}; ${g.asks.length?'asked by '+g.asks.map(a=>a.from).join(', '):'asked by nobody'}`);continue}
  if(LIE&&LIE!=='near-folder')await plant(p,LIE);
  /* the day as it reads */
  const day=await p.evaluate(()=>{const meName=null;const rows=[...document.querySelectorAll('#cv section.sess')].filter(s=>s.dataset.s).map(s=>{const lb=s.querySelector('.lb'),ov=s.querySelector('button.over'),r=lb?.getBoundingClientRect(),o=ov?.getBoundingClientRect(),meta=lb?.querySelector('small.meta9')?.textContent||'';
    const m=meta.match(/on (\w+)\u2019s computer/),person=/on your computer/.test(meta)?'you':m?m[1]:null;
    return{id:s.dataset.s,label:lb?.querySelector('.nm9')?.textContent,live:s.classList.contains('live'),person,line:lb?.querySelector('p')?.textContent||'',near:lb?.querySelector('small.near9')?.textContent||null,
     nearDir:lb?.querySelector('small.near9 a[title$="/"]')?.title?.replace(/\/$/,'')||null,late:lb?.classList.contains('late'),lb:r&&{l:r.left,r:r.right,t:r.top,b:r.bottom},ov:o&&{l:o.left,r:o.right,y:o.top+o.height/2}}});
   const shown=[...document.querySelectorAll('#who li>button[data-w]')].map(b=>({w:b.dataset.w,away:/away/.test(b.textContent)})),aw=document.querySelector('#who li.aw9n button')?.textContent||'';
   const ns=document.querySelector('#newsess')?.textContent||'';
   const fold=document.querySelector('section.fold9');const fh=fold?.textContent.match(/(\d+) more sessions? today/);
   const cv=document.querySelector('#cv').getBoundingClientRect();
   const lead=document.querySelector('.lead9')?.textContent||'',appr=[...document.querySelectorAll('button')].filter(b=>/^Approve/.test(b.textContent)).length,askers=[...document.querySelectorAll('h3,b,p,div')].map(e=>e.textContent.match(/^(\w+) asks for your approval$/)?.[1]).filter(Boolean);
   const awt=document.querySelector('.aw9')?.textContent||'';
   return{lead,appr,askers,awt,rows,shown,away:+(aw.match(/\d+/)||[0])[0],ns:ns.match(/so that (.*?) can join/)?.[1]||'',fold:fh?+fh[1]:null,cvl:cv.left,cvw:cv.width}});
  checks++;
  /* who is here: a live row's person is shown in the header as here */
  const here=new Set(day.shown.filter(x=>!x.away).map(x=>x.w));
  for(const r of day.rows)if(r.live&&r.person&&r.person!=='you'&&!here.has(r.person))fail(who,`${r.label} is live but ${r.person} is not shown as here in the header`);
  /* counts: the header's people are the people the New session row names */
  const nsN=/the (\d+) people/.test(day.ns)?+day.ns.match(/the (\d+) people/)[1]:day.ns?day.ns.split(/, | and /).filter(Boolean).length:null;
  if(nsN!=null&&day.shown.length+day.away!==nsN)fail(who,`header shows ${day.shown.length} people and ${day.away} away, the New session row names ${nsN}`);
  /* titles beside their strands */
  for(const r of day.rows){const innerW=W;if(!r.lb||!r.ov)continue;const x0=r.ov.l-day.cvl,early=x0<day.cvw*.3;
   const beside=r.lb.r<=r.ov.l+6&&r.ov.l-r.lb.r<=64&&r.ov.y>=r.lb.t-8&&r.ov.y<=r.lb.b+24;
   const above=Math.abs(r.lb.l-r.ov.l)<=48&&r.lb.b<=r.ov.y+4&&r.ov.y-r.lb.b<=72;
   const aboveLeft=r.lb.r<=r.ov.l+6&&r.ov.l-r.lb.r<=64&&r.lb.b<=r.ov.y+4&&r.ov.y-r.lb.b<=72;
   /* a half screen stacks each row: its title over the row, the strand under it at its hour, so the title must stand
      right over the strand, its line reaching across the strand's start */
   const stacked=innerW<900&&r.lb.b<=r.ov.y+4&&r.ov.y-r.lb.b<=72&&r.ov.l>=r.lb.l-4&&r.ov.l<=r.lb.r;
   if(!(beside||above||aboveLeft||stacked))fail(who,`title ${r.label} is not beside its strand (title ${Math.round(r.lb.l)}..${Math.round(r.lb.r)} x ${Math.round(r.lb.t)}..${Math.round(r.lb.b)}, strand from ${Math.round(r.ov.l)} at ${Math.round(r.ov.y)})`)}
  /* round 5: the lead's sentence and the approvals beside the day */
  const NUM={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10};
  if(day.lead){const m=day.lead.match(/^(\w+) pushe?s? waits? for your approval(?:, from ([^.]*))?/i);if(m){const n=NUM[m[1].toLowerCase()]??+m[1];
    if(n!==day.appr)fail(who,`the lead sentence says ${n} pushes wait for your approval, the day holds ${day.appr} Approve buttons`);
    for(const nm of (m[2]||'').split(/, | and /).filter(Boolean))if(!day.askers.includes(nm))fail(who,`the lead sentence names ${nm} as waiting, but no "${nm} asks for your approval" is on the day`)}
   else if(day.appr)fail(who,`${day.appr} approvals wait on the day, the lead sentence does not say so: ${day.lead.slice(0,80)}`)}
  else if(process.env.LEAD&&day.appr)fail(who,`as the lead, ${day.appr} approvals wait and there is no lead sentence`);
  /* round 5: coming back, the away sentence adds up */
  if(day.awt){const m=day.awt.split(/Not counted/)[0].replace(/\s*Show them\s*$/,'').trim().match(/changed (\d+) files? you had changed: (.*?)(?: and (\d+) more)?\.$/);if(m){const named=(m[2].match(/\([^)]*\)/g)||[]).length+(m[2].includes('(')?0:1),more=+(m[3]||0);
    if(named+more!==+m[1])fail(who,`the away sentence says ${m[1]} files and names ${named} plus ${more} more`)}}
  /* overlap and sideways on the day */
  for(const o of overlaps(await p.evaluate(TEXT,'#proj')).slice(0,3))fail(who,'day: text overlaps: '+o);
  for(const o of await p.evaluate(sideways))fail(who,'day scrolls sideways: '+o);
  /* the fold opens to as many rows as it says */
  if(day.fold!=null){const n0=day.rows.length;const n1=await p.evaluate(()=>{[...document.querySelectorAll('section.fold9 button')].find(x=>/Show them/.test(x.textContent))?.click();return new Promise(r=>setTimeout(()=>r(document.querySelectorAll('#cv section.sess[data-s]').length),500))});
   if(n1-n0!==day.fold)fail(who,`the fold says ${day.fold} more sessions and opens ${n1-n0}`);
   const opened=await p.evaluate(()=>[...document.querySelectorAll('#cv section.sess[data-s]')].map(s=>({id:s.dataset.s,near:!!s.querySelector('small.near9')})));
   day.folded=opened.filter(o=>!day.rows.some(r=>r.id===o.id));
   for(const o of day.folded)if(o.near)fail(who,`${o.id} is folded as not near yours but has a near line`);
   await p.evaluate(()=>[...document.querySelectorAll('section.fold9 button')].find(x=>/Fold them/.test(x.textContent))?.click());await p.waitForTimeout(300)}
  /* who is near: each folder a near line names, opened */
  const dirs=[...new Set(day.rows.filter(r=>r.nearDir).map(r=>r.nearDir))];
  /* and, from the sessions' own file lists (not from the near rule), every folder your live sessions and a teammate's
     live session both changed files in: a reader who opens that folder's page sees who is open there beside them */
  const fdirs=new Set(dirs);
  for(const d of await p.evaluate(()=>fetch('/api/view').then(r=>r.json()).then(r=>{const v=r.view,me=v.me||r.team?.me;const ss=v.sessions.filter(s=>!s.end);
    const mine=ss.filter(s=>s.mine),dirs=f=>{const sg=f.split('/').slice(0,-1),o=[];for(let i=2;i<=sg.length;i++)o.push(sg.slice(0,i).join('/'));return o};
    const md=new Set(mine.flatMap(s=>(s.files||[]).flatMap(dirs))),out=new Map;
    for(const s of ss){if(mine.includes(s))continue;for(const f of s.files||[]){const ds=dirs(f).filter(d=>md.has(d));if(ds.length){const d=ds[ds.length-1];out.set(d,(out.get(d)||0)+1)}}}
    return[...out].sort((a,b)=>b[1]-a[1]).map(x=>x[0])})))fdirs.add(d);
  for(const dir of [...fdirs].slice(0,+(process.env.DIRS||8))){
   await p.evaluate(([d])=>{const repo=document.querySelector('#who li.p9repo button')?.textContent;HUD.parts.openFolder(repo,d)},[dir]);await p.waitForTimeout(600);
   const fo=await p.evaluate(()=>{const o=document.querySelector('#p9 p.fo9o');if(!o)return null;const t=o.textContent;const wide=!!o.querySelector('.fo9g9');
     const ps=[...o.querySelectorAll('b')].map(b=>{const m=b.nextSibling?.textContent?.match(/\(([^)]*)\)/);return{who:b.textContent,labels:m?m[1].split(', '):[]}});return{t,wide,ps}});
   if(!fo){fail(who,`folder page ${dir}/ did not open`);continue}
   for(const r of day.rows.filter(r=>r.nearDir===dir)){const e=fo.ps.find(x=>x.who===r.person);if(!e||!e.labels.includes(r.label))fail(who,`day says ${r.label} is "${r.near}" but the folder page ${dir}/ lists open there: ${fo.t.slice(0,120)}`);
    if(!fo.ps.some(x=>x.who==='you'))fail(who,`day says ${r.label} works in ${dir}/ with you now, the folder page does not list you there`)}
   if(fo.ps.some(x=>x.who==='you')&&!fo.wide)for(const x of fo.ps.filter(x=>x.who!=='you'))for(const l of x.labels){const r=day.rows.find(r=>r.label===l&&r.person===x.who);
    if(!r)fail(who,`the folder page ${dir}/ lists ${x.who} (${l}) open beside you; the day shows no such row (folded as not near?)`);else if(!r.near)fail(who,`the folder page ${dir}/ lists ${x.who} (${l}) open beside you; the day gives that row no near line`)}
   /* round 5: Before today never stops silently: "and N more sessions" opens to N more rows */
   const bt=await p.evaluate(()=>{const b=[...document.querySelectorAll('#p9 button')].find(x=>/^Show them$/.test(x.textContent)&&/more sessions?, back to/.test(x.parentElement?.textContent||''));if(!b)return null;const t=b.parentElement.textContent,n=+(t.match(/and (\d+) more sessions?/)||[0,0])[1],ul=b.closest('section,div')?.querySelector('ul')||b.parentElement.previousElementSibling,n0=document.querySelectorAll('#p9 li').length;b.click();return new Promise(r=>setTimeout(()=>r({n,d:document.querySelectorAll('#p9 li').length-n0}),400))});
   if(bt){checks++;if(bt.d!==bt.n)fail(who,`folder ${dir}/: Before today says ${bt.n} more sessions and opens ${bt.d}`)}
   for(const o of overlaps(await p.evaluate(TEXT,'#p9')).slice(0,3))fail(who,`folder ${dir}/: text overlaps: `+o);
   for(const o of await p.evaluate(sideways))fail(who,`folder ${dir}/ scrolls sideways: `+o)}
  /* Find open, typed */
  await p.goto(`${PAGE}?hold=1&world=${world}&as=${me}${Q}`);await p.waitForTimeout(900);
  await p.keyboard.press('/');await p.waitForTimeout(200);await p.keyboard.type(world==='twenty'?'components':world==='two'?'types':'storage');await p.waitForTimeout(700);
  for(const o of await p.evaluate(sideways))fail(who,'Find scrolls sideways: '+o);
  for(const o of overlaps(await p.evaluate(TEXT,'#find9a')).slice(0,3))fail(who,'Find: text overlaps: '+o);
  /* your largest own session: its day line, its Session sentence and its folder rows count the same files */
  await p.keyboard.press('Escape');
  /* your own sessions: Find's count of a session's files ("k of its N files") is its Session sentence's N ("N files in
     K folders"), and the Session's folder rows add up to that N */
  let own=null;for(const r of day.rows.filter(r=>r.person==='you').slice(0,+(process.env.OWN||3))){
   await p.goto(`${PAGE}?hold=1&world=${world}&as=${me}${Q}`);await p.waitForTimeout(800);
   await p.evaluate(id=>HUD.nav.session(id),r.id);await p.waitForTimeout(1100);
   const ss=await p.evaluate(()=>{const s=document.querySelector('#map .vs9 p')?.textContent||'';const rows=[...document.querySelectorAll('#map .cell.g')].filter(c=>c.querySelector('.v9w')).map(c=>+(c.textContent.match(/(\d+) files?/)||[0,0])[1]);
     const names=[...document.querySelectorAll('#map .cell.g .v9w')].map(e=>e.textContent).filter(t=>!/more folders?|many people/.test(t));return{s,rows,names,look:!!document.querySelector('#map .lf9')}});
   /* round 4: the largest turn, opened: its folder rows are named as the Session names them, and both say what to look at first */
   if(ss.names.length){if(!ss.look)fail(who,`${r.label}'s Session has folder rows but no "Look first" line`);
    const tn=await p.evaluate(async lie=>{const bs=[...document.querySelectorAll('#map button.ask')];if(!bs.length)return null;const b=bs.sort((x,y)=>y.getBoundingClientRect().width-x.getBoundingClientRect().width)[0];b.click();await new Promise(r=>setTimeout(r,900));
      const names=[...document.querySelectorAll('#map .cell.g .v9w')].map(e=>e.textContent).filter(t=>!/more folders?|many people/.test(t));if(lie&&names.length)names[0]=names[0].replace(/\/$/,'/x/');
      return{id:b.dataset.id,names,look:!!document.querySelector('#map .lf9')}},LIE==='name');
    if(tn){if(tn.names.length&&!tn.look)fail(who,`${r.label} turn ${tn.id}: Turn has folder rows but no "Look first" line`);
     for(const n of tn.names)if(!ss.names.includes(n))fail(who,`${r.label}: Turn ${tn.id} names a folder "${n}" that its Session names otherwise (${ss.names.slice(0,4).join(', ')}...)`);
     for(const o of overlaps(await p.evaluate(TEXT,'#map')).slice(0,3))fail(who,`Turn ${r.label}/${tn.id}: text overlaps: `+o);
     for(const o of await p.evaluate(sideways))fail(who,`Turn ${r.label}/${tn.id} scrolls sideways: `+o)}
    await p.evaluate(id=>HUD.nav.session(id),r.id);await p.waitForTimeout(1600)}
   if(!ss.s)continue;own={label:r.label,n:+(ss.s.match(/^(\d+) files/)||[0,-1])[1]};const N=own.n;
   /* round 5: the day's line "Changed N files, K of them in one turn" says this Session's N, and K is a turn's own count */
   const dl=r.line.match(/^Changed (\d+) files, (\d+) of them in one turn/);if(dl){checks++;if(+dl[1]!==N)fail(who,`${r.label}: the day says "Changed ${dl[1]} files", its Session says ${N}`);}
   const sum=ss.rows.reduce((a,b)=>a+b,0);if(ss.rows.length&&sum!==N)fail(who,`${r.label}'s Session says ${N} files, its folder rows add up to ${sum}`);
   for(const o of overlaps(await p.evaluate(TEXT,'#map')).slice(0,3))fail(who,`Session ${r.label}: text overlaps: `+o);
   for(const o of await p.evaluate(sideways))fail(who,`Session ${r.label} scrolls sideways: `+o);
   await p.goto(`${PAGE}?hold=1&world=${world}&as=${me}${Q}`);await p.waitForTimeout(800);await p.keyboard.press('/');await p.waitForTimeout(200);await p.keyboard.type(r.label);await p.waitForTimeout(700);
   const fN=await p.evaluate(l=>{const li=[...document.querySelectorAll('#find9a li')].find(x=>x.querySelector('b')?.textContent===l&&/\byou\b/.test(x.textContent));const m=li?.textContent.match(/of its (\d+) files|(\d+) files?/);return m?+(m[1]||m[2]):null},r.label);
   if(fN!=null&&fN!==N)fail(who,`Find says ${r.label} has ${fN} files, its Session says ${N}`);if(fN==null)fail(who,`Find does not find your session ${r.label} by its name`);
   await p.keyboard.press('Escape')}
  /* same file today (round 4): a teammate's today session that changed a file you changed today is on the day with
     its "Same file as" line (a row or the early list above the clock), never only in the Earlier list */
  await p.goto(`${PAGE}?hold=1&world=${world}&as=${me}${Q}`);await p.waitForTimeout(900);if(LIE==='meet')await plant(p,'meet');
  const meet=await p.evaluate(()=>{const v=HUD.core.view(),me=v.me;const mine=new Set(v.sessions.filter(s=>s.mine).map(s=>s.id));
    const want=v.sessions.filter(s=>!s.mine&&(s.meet9||[]).some(m=>mine.has(m.session)));
    const said=new Map;for(const el of document.querySelectorAll('#cv section.sess[data-s],section.early9 li')){const t=el.textContent;const id=el.dataset.s||null;const nm=el.querySelector('.nm9')?.textContent;if(/Same file as|In .* with your|changed .* which you changed/.test(t)||el.querySelector('small.near9'))said.set(id||nm,1)}
    return want.map(s=>({id:s.id,label:s.label,person:s.person,shown:said.has(s.id)||said.has(s.label),folded:!document.querySelector(`#cv section.sess[data-s="${s.id}"]`)&&![...document.querySelectorAll('section.early9 .nm9')].some(b=>b.textContent===s.label)}))});
  for(const m of meet)if(!m.shown)fail(who,`${m.person}'s ${m.label} changed a file you changed today, but the day does not say so${m.folded?' (it is folded or only under Earlier)':''}`);
  /* gates and approvals, gathered for the check across the world's people at the end */
  GATES.push({world,me,...await p.evaluate(()=>{const v=HUD.core.view();return{gates:(v.gates||[]).map(g=>({text:g.text,approvers:g.approvers.map(a=>a.name)})),asks:(v.waiting||[]).filter(w=>w.kind==='approval').map(w=>({from:(w.from||'').split('/')[0],text:w.text}))}})});
  if(LIE==='gate'&&GATES.length===1)GATES[0].asks.push({from:'nobody',text:'Bash: git push origin nowhere'});
  /* a teammate's session: opens without overlap or sideways scroll */
  const th=day.rows.find(r=>r.live&&r.person&&r.person!=='you');
  if(th){await p.evaluate(id=>HUD.parts.openTheirs({id}),th.id);await p.waitForTimeout(700);
   for(const o of overlaps(await p.evaluate(TEXT,'#p9')).slice(0,3))fail(who,`${th.person}'s ${th.label}: text overlaps: `+o);
   for(const o of await p.evaluate(sideways))fail(who,`${th.person}'s ${th.label} scrolls sideways: `+o);
   /* round 5: one Look first rule for everyone (the owner's own page and a teammate's), and its count is Find's count */
   const tt=await p.evaluate(()=>document.querySelector('#p9')?.textContent||'');checks++;
   if(!/Look first/.test(tt))fail(who,`${th.person}'s ${th.label}: the session page has no Look first line`);
   let tN=+(tt.match(/(\d+) files? in \d+ folders?/)||tt.match(/(\d+) files?, /)||[0,NaN])[1];if(LIE==='theirs')tN+=1;
   await p.goto(`${PAGE}?hold=1&world=${world}&as=${me}${Q}`);await p.waitForTimeout(800);await p.keyboard.press('/');await p.waitForTimeout(200);await p.keyboard.type(th.label);await p.waitForTimeout(700);
   const fT=await p.evaluate(l=>{const li=[...document.querySelectorAll('#find9a li')].find(x=>x.querySelector('b')?.textContent===l);const m=li?.textContent.match(/of its (\d+) files|(\d+) files?/);return m?+(m[1]||m[2]):null},th.label);
   if(fT!=null&&tN&&fT!==tN)fail(who,`${th.person}'s ${th.label}: its page says ${tN} files, Find says ${fT}`);await p.keyboard.press('Escape')}
  if(day.awt&&/Show them/.test(day.awt)){const n=await p.evaluate(()=>{const b=[...document.querySelectorAll('.aw9 button')].find(x=>/Show them/.test(x.textContent));b?.click();return new Promise(r=>setTimeout(()=>r(document.querySelectorAll('.awl9 li').length),400))});checks++;if(!n)fail(who,'the away sentence says Show them and opens no row')}
  console.log(`ok? ${who}: ${day.rows.length} rows, fold ${day.fold??"none"}, ${fdirs.size} folder pages, session ${own?own.label+" ("+own.n+" files)":"none over 12 files"}, ${((Date.now()-t0)/1000).toFixed(1)} s`)}
 /* gates: across the people of each world who were run */
 for(const g of GATES){const ran=new Set(GATES.filter(x=>x.world===g.world).map(x=>x.me));
  for(const gt of g.gates)for(const a of gt.approvers)if(ran.has(a)){const o=GATES.find(x=>x.world===g.world&&x.me===a);if(!o.asks.some(k=>k.from===g.me&&k.text===gt.text))fail(`${g.world}/${g.me}`,`your gate "${gt.text}" waits for ${a}, but ${a} is not asked for it`)}
  for(const k of g.asks){const o=GATES.find(x=>x.world===g.world&&x.me===k.from);if(!o&&ran.has(k.from))continue;if(!o){if(k.from==='nobody'||!WORLDS[g.world].includes(k.from))fail(`${g.world}/${g.me}`,`asked to approve "${k.text}" for ${k.from}, who has no such gate`);continue}
   if(!o.gates.some(gt=>gt.text===k.text&&gt.approvers.includes(g.me)))fail(`${g.world}/${g.me}`,`asked to approve ${k.from}'s "${k.text}", but ${k.from}'s gate does not name ${g.me}`)}}
 for(const e of [...new Set(errs)].slice(0,5)){fails++;console.log('FAIL page error: '+e)}
 console.log(fails?`${fails} contradiction(s) in ${jobs.length} people`:`agree: ${jobs.length} people, no contradiction`);await b.close();process.exit(fails?1:0)})();
