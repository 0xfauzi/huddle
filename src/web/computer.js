'use strict';
/* This computer. What a person comes here for fills the window in two columns: at the left whether everything works and the
   agents that reach Huddle (each line is that agent's last 14 days here), at the right the settings people change. What
   is rare stands behind one door at the foot of them: a list in the right column, and what was chosen of it at the left. */
{
const C=HUD.core,D=HUD.draw,API=HUD.api,{h}=C;
const S={};HUD.screens.computer=S;
/* nobody else in the team: leaving it on this computer ends it, so the action is called what it does */
const alone9=()=>!!HUD.state?.team&&!HUD.state.team.others;
/* Leave (or Delete) asked from elsewhere (Team): the one question, among the rare things */
S.leave=()=>HUD.nav.place('computer',{sure:'leave'});S.alone=alone9;
let M=null,Doc=null,Rec=null,err=null,loading=null,BORN=null;/* (when Huddle began here, as the strand above reads it) */
const ui={nf:null,will:{},open:null,saved:null,connecting:null,sure:null,folders:false,folderTyped:'',folderPick:null,relayTyped:'',reach:'',said:{},check:null,range:'today and yesterday',licence:null,gone:false};
/* this computer is read and drawn at once; the checks, which take seconds (they reach teammates' computers), run beside
   it and are drawn when they end. A saved setting reads the computer again, not the checks. */
let docLoading=null;/* what the checks found stands, with its time, when one comes back to this screen; they run by themselves only when that is
   old, and at once with Check again */const CHECKED9=30*60*1000;
async function load(checks=true){if(!loading)loading=(async()=>{try{const done=[...FLY].filter(([,x])=>x.at==='done'),[m,st]=await Promise.all([API.computer(),API.state().catch(()=>null),M||!HUD.boxes?null:HUD.boxes.load()]);M=m;for(const[k,x]of done)if(FLY.get(k)===x)FLY.delete(k);readAt=Date.now();if(st)HUD.state=st;err=null}catch(e){err=e.message}loading=null;C.redraw()})();const l=loading;if(checks||!Doc)runChecks();return l}
function runChecks(){if(docLoading)return docLoading;docLoading=(async()=>{let d=null;try{d=await following(API.doctor())}catch(e){}if(loading)await loading;Doc=d?tidy(d):null;docLoading=null;C.redraw()})();return docLoading}
/* another window or another person may change this computer's settings: while this screen is in view they are read
   again every few seconds, and when the window comes back to the front. Drawn again only when something changed,
   and never under a field being typed in. */
let readAt=0;/* when how the computers answer was last read */
async function quiet(){if(document.visibilityState!=='visible'||!document.querySelector('#comp')||!M||loading)return;
 const[m,st]=await Promise.all([API.computer().catch(()=>null),API.state().catch(()=>null)]);if(!m)return;readAt=Date.now();
 const busy=/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName||'');
 const same=JSON.stringify(m)===JSON.stringify(M)&&(!st||JSON.stringify(st.relay)===JSON.stringify(HUD.state?.relay)&&JSON.stringify(st.window)===JSON.stringify(HUD.state?.window));
 if(same||busy)return;M=m;if(st)HUD.state=st;C.redraw()}
setInterval(quiet,5000);addEventListener('focus',()=>quiet());document.addEventListener('visibilitychange',()=>quiet());
/* `ui.open` is what of the rare things is open: null (none: the first screen), 'list' (their list, with the first of them
   where there is room), or one by its name (RARE) */
S.open=o=>{ui.open=o.sure==='leave'?'leave':o.open||null;ui.sure=null;ui.sureNew=ui.open==='leave';ui.leaveErr=null;load(!(Doc?.at>Date.now()-CHECKED9)).then(()=>readRec())};S.ready=()=>!!(M||err);
/* the browser's Back goes from the rare things to the first screen, whichever of them was read last; a page loaded again
   comes back to the one that was open */
let last9=HUD.boot?.again?.rare||'list';S.keep=()=>{if(ui.open)last9=ui.open;return{v:ui.open?'rare':''}};S.last=()=>last9;
S.again=a=>{let k=last9;if(k==='remove'||k==='leave')k='list';HUD.nav.place('computer',{open:a?.v?k:null})};
S.refresh=()=>{HUD.boxes?.load();return load(false)};
/* the head as on the Team page: the team, how many are in it and how many are here; pressing it goes back to the Team */
S.head=()=>{const t=HUD.state?.team,P=M?.people,n=P?.n,here=P?.here;C.$('#where').before(h('nav',{id:'plist','aria-label':'Team'},h('button',{cls:'c9h','aria-pressed':'false',on:()=>HUD.nav.place('team')},h('b',{},t?.name||'Team'),h('span',{cls:'sr'},', '),h('span',{},!n?'This computer':n===1?'1 person':`${n} people, ${here===n?(n===2?'both':'all')+' here':here+' here'}`))))};
S.confirmed=(where,s)=>{/* the relay change refused after the window (a teammate could not reach it): said where it was asked, with who */if(where==='relay'){if(s.state==='confirmed'){ui.relayEdit=false;ui.rel=null;ui.relaySaid=null}
  /* Huddle starts again by itself once the team's relay changed, and its window goes with it: whether the window was
     answered first is read from the relay the team uses now (true: this screen says it itself) */
  else if(s.state==='unavailable'&&ui.rel?.kind){relayAfter(ui.rel);return true}else ui.relaySaid=s.message||null}if(where.startsWith('set:')&&s.state==='confirmed'){ui.saved=where.slice(4);ui.less=false;FLY.set(ui.saved,{at:'ok'})}if(where.startsWith('set:')&&s.state!=='confirmed')ui.saved=null;/* not connected (a wrong code, Cancel, a closed window): said where the code stood, with Try again */if(where.startsWith('agent:')){const no=s.state==='confirmed'&&/: skipped \((.*)\)$/m.exec(s.message||'');if(no)ui.said[where]=`Not connected: ${no[1]}.`;else if(s.state==='confirmed')ui.connecting=null;else ui.said[where]=String(s.message||'The window was closed.').replace(/^Nothing was recorded/,'Not connected')}if(where.startsWith('set:')&&s.state!=='confirmed'&&s.message)ui.said[where]=String(s.message).replace(/^Nothing was recorded/,'Not changed');if(where==='fix')Doc=null;C.redraw();reread(where==='fix'||where==='service'||where.startsWith('agent:'));/* said at the agent's row (or the setting's): not again under the button */return s.state!=='confirmed'&&(where.startsWith('agent:')||where.startsWith('set:')&&!!s.message)};
const said=(k,t)=>{ui.said[k]=t;C.redraw()};
/* a change starts: the last note goes, as it no longer says what is true. What shares less, or nothing, is so at the
   press (taken back in words if Huddle says no); what shares more waits, said on its control, until Huddle's window was
   answered. Saved at once, a setting that shares something says so; confirmed in the window, it says Saved. A window
   that cannot open now is said under the sentence. FLY: what was pressed and not yet read back: 'ask', 'ok' or 'done' */
const FLY=new Map;
async function set(key,value){(ui.ask||(ui.ask={}))[key]=value;ui.saved=null;ui.said['set:'+key]=null;const me={at:'ask'};FLY.set(key,me);C.redraw();const r=await D.ask('set:'+key,API.setting(key,value));
 if(FLY.get(key)!==me)return;if(r.ok&&!r.confirm&&!r.restart){ui.saved=key;ui.less=SHARING.has(key);me.at='ok';C.say(savedSaid(key));C.redraw();await reread()}else{if(r.restart)me.at='ok';else FLY.delete(key);if(!r.ok)ui.said['set:'+key]=winSaid(r.error);C.redraw()}}
/* what was saved is read back: from a reading that began after it, never one under way */
async function reread(checks){if(loading)await loading;for(const x of FLY.values())if(x.at==='ok')x.at='done';return load(!!checks)}
/* Huddle's window refused to open: why, in the page's words, so the person knows what to do */
const winSaid=e=>/Another confirmation window is open/i.test(e||'')?'Huddle\u2019s window is already open for another change. Answer or close it first.':/confirmation windows were opened/i.test(e||'')?'Huddle\u2019s window opened three times in the last 10 minutes. Wait a few minutes, then try again.':String(e||'Huddle could not open its window.')
/* a setting that shares something saved without Huddle's window: it shares less, and says so (as agreed) */
const SHARING=new Set(['inbound.default','share_paths','share_unmanaged','activity.capture','lan','grants.max_hours']);
/* what was pressed: a number as typed; a choice or a switch only when it does not wait for the window (waitsFor says that) */
const RANK={accept:2,hold:1,refuse:0},WINDOW=new Set(['share_paths','share_unmanaged','activity.capture','lan','notify.tell_quiet']);
const flown=k=>ui.ask&&k in ui.ask&&(FLY.has(k)||D.code('set:'+k)),more9=(k,cur)=>FLY.get(k)?.at!=='ok'&&FLY.get(k)?.at!=='done'&&(k==='inbound.default'?RANK[ui.ask[k]]>RANK[cur]:WINDOW.has(k)&&ui.ask[k]===true&&!cur);
const asked=(k,cur)=>flown(k)&&!more9(k,cur)?ui.ask[k]:cur,waitsFor=(k,cur)=>flown(k)&&more9(k,cur)?ui.ask[k]:null;
/* what was saved is said where the setting's own line stands (a switch), or in the room under it: nothing moves for a word that comes and goes */
const savedSaid=k=>ui.less&&SHARING.has(k)?'Saved. Sharing less applies at once.':'Saved.',saved=k=>ui.saved===k?h('span',{cls:'did9 blk',role:'status'},savedSaid(k)):null;
const code=(k,what)=>{const cd=D.code('set:'+k);return cd?D.wcode(cd.code,what,()=>D.hide('set:'+k)):ui.said['set:'+k]?h('p',{cls:'say m c9no',role:'status'},ui.said['set:'+k]):null};
/* a sentence; what in it needs Huddle's window where it cannot open is said once, after it */
const sentC=(cls,...b)=>{b=b.filter((x,i)=>!(typeof x==='string'&&x.trim()==='.'&&b[i-1]?.classList?.contains('ko9')));const p=h('p',{cls:'sent2'+(cls?' '+cls:'')},...b),line=LINE;LINE=null;sentNW(p);if(!line)return p;const f=document.createDocumentFragment();f.append(p,line);return f};
const sent=(...b)=>sentC('',...b);
const sentNW=p=>{if(NW.length){const v=NW.length>1||/^more /.test(NW[0])?'need':'needs';p.append(h('span',{cls:'nwn'},NWsaid?`${cap(NW.join(' or '))} ${v} the window too.`:`${cap(NW.join(' or '))} ${v} Huddle\u2019s window, which cannot open on this computer.`));NWsaid=true;NW=[]}};
/* Where Huddle's window cannot open here, what would show teammates more cannot be chosen, and the sentence says so
   before anything is pressed: the choice that needs the window is left out, and a number cannot be raised. */
const NOWIN=()=>HUD.state?.window?.ok===false&&!HUD.passkey?.ready(),NOSCR=()=>HUD.state?.window?.ok===false;/* (connecting agents: only at a screen) */
let NW=[],NWsaid=false;/* the window is named in full once on the screen; after that, "needs the window too" */const nwSay=t=>{const w=NWsaid?`${t} needs the window too.`:`${t} needs Huddle\u2019s window, which cannot open on this computer.`;NWsaid=true;return w};const needs=t=>{if(!NW.includes(t))NW.push(t);return null};
/* A choice in a sentence: the chosen words underlined. Pressed, the other choices stand on their own line under the
   sentence, as underlined words, so the sentence keeps its period beside the value. Open, it stays open when the screen
   is drawn again, until the person chooses or presses the words again (Escape closes it). */
let LINE=null;
const pick9=(val,opts,onPick,label,wait)=>{const key=label,on=ui.pk===key,O=opts.map(o=>Array.isArray(o)?o:[o,o]);
 /* four choices or fewer stand open in the sentence, the one in force marked (docs/look.md); a longer list opens as before */
 if(O.length<=4){const at=O.find(([v,t])=>t===val||v===val);return HUD.kit.one({key:'pick:'+key,label,at:at?String(at[0]):null,wait,opts:O.map(([v,t,ic])=>[String(v),t,ic]),set:x=>{const o=O.find(([v])=>String(v)===x);if(o&&o!==at)onPick(o[0],o[1])}})}
 const b=h('button',{cls:'pick','aria-expanded':String(on),'aria-label':`${label}: ${val}. Change`,'data-k':'pick:'+key,on:()=>{ui.pk=on?null:key;ui.pkFocus=on?'b'+key:'o';C.redraw()}},val);
 /* focus goes back to the words of the choice that closed, not the first one drawn */
 if(ui.pkFocus==='b'+key&&!on){ui.pkFocus=null;requestAnimationFrame(()=>{const x=C.$(`#comp [data-k="pick:${CSS.escape(key)}"]`);x?.focus()})}
 if(!on)return b;
 const g=h('span',{cls:'opts9 c9o',role:'group','aria-label':label},O.map(([v,t])=>h('button',{'aria-pressed':String(v===val||t===val),'data-k':`pick:${key}:${t}`,on:()=>{ui.pk=null;ui.pkFocus='b'+key;if(v===val||t===val)C.redraw();else onPick(v,t)}},t)));
 g.addEventListener('keydown',e=>{const L=[...g.children],i=L.indexOf(document.activeElement);if(e.key==='ArrowRight'||e.key==='ArrowDown'||e.key==='ArrowLeft'||e.key==='ArrowUp'){e.preventDefault();L[(i+(/Right|Down/.test(e.key)?1:L.length-1))%L.length]?.focus()}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();ui.pk=null;ui.pkFocus='b'+key;C.redraw()}});
 LINE=h('p',{cls:'sent2 c9ol'},g);
 if(ui.pkFocus==='o'){ui.pkFocus=null;requestAnimationFrame(()=>{(g.querySelector('[aria-pressed=true]')||g.firstChild)?.focus()})}
 return b};
const pickW=(val,opts,onPick,label,more,wait)=>{if(!NOWIN())return pick9(val,opts,onPick,label,wait);const cur=opts.find(o=>o[1]===val||o[0]===val);
 if(cur&&cur[0]===more)return pick9(val,opts,onPick,label);const left=opts.filter(o=>o[0]!==more);
 needs(cap(opts.find(o=>o[0]===more)?.[1]||'That'));return left.length>1?pick9(val,left,onPick,label):h('b',{cls:'nwv'},cur?cur[1]:val)};
/* a setting that is on or off: a switch (docs/look.md). On is the side that shows teammates more: where Huddle's window
   cannot open here, it cannot be turned on, and what is said under it says why (as pickW does for a choice) */
const swW=(key,icon,word,sub,on,fn,more=true,need,wait)=>{const no=more&&NOWIN()&&!on;if(no)needs(need||word);return K9.sw({key:'sw:'+key,icon,word,sub:ui.saved===key?savedSaid(key):sub,on:!!on,wait:!!wait,off:no,set:fn})};
/* a setting: its control, then what was saved, the window's code and what needs the window, under it */
const blk=(...b)=>{const d=h('div',{cls:'c9set'},...b.filter(x=>x!=null&&x!==''));if(NW.length){const p=h('p',{cls:'c9nw'});sentNW(p);d.append(p)}return d};
/* an action: its icon and its word, never an underlined word (docs/look.md) */
const A9=(ic,t,f,o={})=>HUD.kit.act(ic,t,f,{key:'c9:'+t,...o});
const numW=(val,label,onSave,o)=>{if(!NOWIN())return D.num(val,label,onSave,o);needs('more '+(o.more||'than this'));return D.num(val,label,onSave,{...o,max:val})};

/* what needs its room measured is drawn once the screen is on the page, in the same drawing: no frame shows it empty, and
   what moved is told from where it stood */
let LAY=[];const lay=()=>{for(let f;f=LAY.shift();)f()};
S.draw=()=>{NWsaid=false;LAY=[];if(ui.gone){D.mount(h('section',{id:'comp'},h('h1',{cls:'lede c'},'Huddle is off this computer.'),h('p',{cls:'lead9'},ui.gone)));return}
 if(!M){D.mount(h('section',{id:'comp'},h('p',{cls:'lead9'},err||'Reading this computer.')));if(!err&&!loading)load();return}
 const team=HUD.state?.team?.name||M.team,rare=!!ui.open,narrow=D.narrow();
 const sec=h('section',{id:'comp',cls:rare?'rare9':null});
 const top=h('div',{cls:'c9top'});top.append(h('h1',{cls:'lede c'},M.machine),NOWIN()?h('p',{cls:'sr',id:'nw9'},'Huddle cannot open its window on this computer'+(HUD.state.window.why?': '+String(HUD.state.window.why).replace(/^Huddle cannot open its window on this computer:\s*/,''):'.')):null,h('p',{cls:'lead9'},`This computer, in ${team} as ${C.me()}. `,M.service?'Huddle starts in the background when you log in.':M.byUp?'Huddle starts each time this workspace starts.':'Huddle does not start by itself when you log in.'));
 const grid=h('div',{cls:'cgrid'}),L=h('div',{cls:'c9l'}),R=h('div',{cls:'c9r'});sec.append(grid);/* the headline stands in the left column: the right one begins beside it, as on Team */
 if(!rare){grid.append(L,R);L.append(top);
  /* whether it all works is said first, always in the same place: a problem has its one filled button there */
  L.append(h('section',{cls:'c9hl'},h('h2',{cls:'sr'},'Health'),health()));
  {const pk=HUD.passkey?.section();if(pk)L.append(pk)}
  L.append(h('h2',{cls:'sr'},'Agents on this computer'),agents());R.append(...settings())}
 else if(narrow){/* one column: what is open stands under its own line of the list */grid.append(R);R.append(top,...doors(ui.open,ui.open==='list'?null:h('div',{cls:'c9in'},...rareIn(ui.open))))}
 else{const at=ui.open==='list'?'more':ui.open;grid.append(L,R);L.append(top,h('div',{cls:'c9in'},...rareIn(at)));R.append(...doors(at,null))}
 /* while the person reads what is open, it stays put when what is above it changes height */
 const was=!ui.scrollTo&&!held&&C.$('#p9 [data-scroll]')?.getBoundingClientRect().top,sc=C.$('#scroll');
 D.mount(sec);lay();held?.put();if(was!=null&&was!==false&&was<innerHeight/2&&sc){const t=C.$('#p9 [data-scroll]')?.getBoundingClientRect().top;if(t!=null&&Math.abs(t-was)>1)sc.scrollTop+=t-was}
 if(ui.scrollTo){const t=C.$('#p9 [data-scroll]');ui.scrollTo=false;if(t&&sc)keepAt(t,sc);else if(sc)sc.scrollTop=0}
 /* a question just asked: in view with its two buttons, and the keyboard on its words, never on the yes */
 if(ui.sureNew){ui.sureNew=false;const q=C.$('#comp .sure');if(q){q.scrollIntoView({block:'nearest'});const p=q.querySelector('p');p.tabIndex=-1;p.focus({preventScroll:true})}}};

/* ---------- the settings people change ---------- */
const grp=(t,...b)=>h('section',{cls:'c9g'},h('h2',{cls:'h9'},t),...b);
function settings(){const s=M.settings;return[grp('What reaches you',...reaches(s)),grp('What teammates see',...shows(s)),
 h('div',{cls:'c9ft'},K9.act('more',RARE_NAME,()=>open9('list'),{key:'c9-more'}))]}
function reaches(s){const IN={accept:'delivered',hold:'held for you',refuse:'refused'},cur=asked('inbound.default',s.inbound),ex=Object.entries(s.inbound_people||{}).filter(([,v])=>v!==cur);
 return[blk(h('p',{cls:'c9h'},'Messages from teammates\u2019 agents to yours'),pickW(cur,Object.keys(IN).map(k=>[k,cap(IN[k]),{accept:'pass',hold:'hold',refuse:'no'}[k]]),v=>set('inbound.default',v),'Messages from teammates\u2019 agents','accept',waitsFor('inbound.default',s.inbound)),ex.length?h('p',{cls:'say m'},ex.map(([n,v])=>`${n}\u2019s are ${IN[v]}.`).join(' ')):null,
   /* holding is for agents writing to agents: what a teammate, or their agent, writes to you yourself is never held */
   cur!=='accept'||ex.length?h('p',{cls:'say m'},'What is written to you yourself is never held.'):null,saved('inbound.default')),code('inbound.default','Delivered means teammates\u2019 agents reach yours without asking you first.'),...told(s)].filter(Boolean)}
function shows(s){return[
 blk(swW('share_paths','folder','The full path','Off: the last folder and the branch',asked('share_paths',s.share_paths),v=>set('share_paths',v),true,'the full path',waitsFor('share_paths',s.share_paths))),code('share_paths','The full path shows teammates in your projects every folder above your repositories.'),
 blk(swW('activity.capture','see','What sessions do','Tools and files, never the text',asked('activity.capture',s.activity_capture),v=>set('activity.capture',v),true,'showing what they do',waitsFor('activity.capture',s.activity_capture))),code('activity.capture','Shown sends which tools and files your sessions use to people in your projects.'),
 blk(swW('share_unmanaged','sessions','Sessions started without Huddle','Claude Code sessions',asked('share_unmanaged',s.share_unmanaged),v=>set('share_unmanaged',v),true,'showing them',waitsFor('share_unmanaged',s.share_unmanaged))),code('share_unmanaged','Shown means teammates in your projects see sessions you started without Huddle.'),
 ui.folders?folders():h('div',{cls:'c9set c9w'},s.folders_off.length?h('p',{cls:'say m'},'Sessions in ',...s.folders_off.flatMap((f,i)=>[i?', ':'',h('span',{cls:'mono'},f)]),' stay off the network.'):null,K9.act(s.folders_off.length?'pen':'off',s.folders_off.length?'Change which folders':'Keep a folder off',()=>{ui.folders=true;C.redraw()},{key:'c9-folders'})),
 blk(sent('Access you give lasts at most ',numW(asked('grants.max_hours',s.grants_max_hours),'Longest access, in hours',v=>set('grants.max_hours',v),{min:1,max:24,more:'hours',unit:'hours'}),' hours.'),saved('grants.max_hours')),code('grants.max_hours','Longer access lets teammates act in your sessions for longer.')].filter(Boolean)}

/* ---------- what is rare ----------
   Each has a name, an icon, and what stands at the left when it is open; three go to a screen of their own. */
const K9=HUD.kit,RARE_NAME='Network, storage, leaving';
const RARE=()=>{const team=HUD.state?.team?.name||M.team,mac=HUD.state?.os==='mac'&&M.settings.tray!=null;return[
 [['more','relay','Network',network],['keep','save','What this computer keeps',keeps],HUD.boxes?['boxes','msg','Your mailboxes here',()=>[HUD.boxes.part()]]:null,mac?['mac','computer','The menu bar',menuBar]:null],
 [['health','ok','Every check',()=>[healthAll()]],['record','file','The record of approvals',()=>[record()]],['about','flag','About this Huddle',about]],
 [HUD.guide?['c9-guide','see','Show the guide',null,()=>HUD.guide.show()]:null,HUD.screens.relaykeys?['c9-keys','key','Keys for a relay server',null,()=>HUD.nav.place('relaykeys')]:null,['c9-join','into','Join another team',null,()=>HUD.nav.place('start',{join:true})]],
 [['leave',alone9()?'bin':'out',`${alone9()?'Delete':'Leave'} ${team}`,()=>[leaving()]],['remove','off','Take Huddle off this computer',()=>[removing()]]]].map(g=>g.filter(Boolean))};
const same9=k=>k==='record-check'?'record':k;
function doors(at,under){const out=[h('h2',{cls:'sr'},RARE_NAME)];
 for(const g of RARE()){const ul=h('ul',{cls:'c9ds'});out.push(ul);
  for(const[k,ic,word,has,go]of g){const on=!!has&&k===same9(at),b=K9.act(ic,word,go||(()=>open9(k)),{key:go?k:'c9-'+k,cls:on?'on':null});if(on)b.setAttribute('aria-current','true');ul.append(h('li',{'data-scroll':on&&under?1:null},b,on?under:null))}}
 return out}
function rareIn(at){const x=RARE().flat().find(r=>r[0]===same9(at)&&r[3]);return x?x[3]():network()}
/* one of them is opened, from the list, from a problem that is put right there, or from another screen */
function open9(k){ui.open=k;ui.sure=null;ui.leaveErr=null;ui.sureNew=k==='leave'||k==='remove';ui.scrollTo=k!=='list'||!D.narrow();if(k==='record')readRec();if(k==='health'&&!Doc)checkAgain();
 if(k==='list')C.$('#scroll').scrollTop=0;C.redraw()}
const h2=t=>h('h2',{cls:'h9b'},t),stay=()=>{open9('list')};
function leaving(){const team=HUD.state?.team?.name||M.team,mine=(HUD.state?.mine||[]).filter(m=>m!==M.machine);
 if(ui.leaveErr)return h('div',{cls:'sure'},D.bad(ui.leaveErr),D.row(D.btn('Leave anyway',()=>leave(true)),A9('back','Stay',stay)));
 if(alone9())return D.sure(`Delete ${team}?`,`Nobody else is in ${team}, so leaving ends it: no link or words can bring this computer back, and whoever you sent its link to can no longer join. Your own sessions stay on this computer.`,`Delete ${team}`,()=>leave(false),'Stay',stay);
 return D.sure(`Leave ${team} on this computer?`,`Teammates stop seeing ${M.machine} and its sessions.${mine.length?` ${C.list(mine)} ${mine.length===1?'stays':'stay'} in ${team}.`:''} To come back here you need the link or four words.`,`Leave ${team}`,()=>leave(false),'Stay',stay)}
function removing(){return D.sure('Take Huddle off this computer?',`Huddle comes out of ${C.list(M.agents.filter(a=>a.state!=='found'&&a.state!=='missing').map(a=>a.name))||'your agents'} and no longer starts when you log in. This page closes. Your team stays on this computer: set Huddle up again and it is back as it was.`,'Take Huddle off',uninstall,'Keep it',stay)}
/* the opened section stays where it was put while what is above it is still being drawn or read (the agents' lines,
   the health check), until the person scrolls or touches the page, or eight seconds pass */
let held=null;
function keepAt(t,sc){if(held)held.stop();const hd=Math.max(...['header','#waits'].map(q=>{const r=C.$(q)?.getBoundingClientRect();return r&&r.height?r.bottom:0})),off=Math.max(D.narrow()?40:110,hd+16),/* never under the header and its tabs */IN=['wheel','touchstart','keydown','pointerdown'];let run=true;
 /* found again each frame: a redraw replaces the section */
 const put=()=>{const x=run&&C.$('#p9 [data-scroll]');if(x){const d=x.getBoundingClientRect().top-off;if(Math.abs(d)>1)sc.scrollTop+=d}},go=()=>{if(!run)return;put();requestAnimationFrame(go)};
 const stop=()=>{run=false;clearTimeout(tm);for(const e of IN)sc.removeEventListener(e,stop);held=null};
 for(const e of IN)sc.addEventListener(e,stop,{passive:true});const tm=setTimeout(stop,8000);held={stop,put};go()}
/* what shows on this computer's screen of what is for its person: nothing, or with how much of it (by default no one's
   words: a message, a suggestion, the command to approve stay on the page); quiet for an hour or until tomorrow; and
   whether teammates who write meanwhile are told so */
const SHOW=[['plain','No names'],['names','Names'],['words','Names and words']];
function told(s){const q=asked('notify.quiet_until',s.quiet_until),quiet=q>Date.now(),v=asked('notify.show',s.notify_show),on=v!=='off';if(on)ui.showWas=SHOW.some(x=>x[0]===v)?v:'names';
 const morning=()=>{const d=new Date();d.setDate(d.getDate()+1);d.setHours(8,0,0,0);return d.getTime()},far=quiet&&Math.abs(q-morning())<6e4,tq=asked('notify.tell_quiet',s.tell_quiet);
 return[blk(swW('notify.show','bell','What is for you, on this screen','Off: it waits on your page',on,x=>set('notify.show',x?ui.showWas||'names':'off'),false),
  K9.fold('c9-told',on,h('div',{cls:'c9f'},K9.one({key:'pick:What shows on this screen',label:'What shows on this screen',at:on?SHOW.some(x=>x[0]===v)?v:'names':ui.showWas||'names',opts:SHOW,set:k=>set('notify.show',k)}),
   h('div',{cls:'c9qr'},h('p',{cls:'c9h'},'Quiet',quiet?h('span',{},` until ${C.hm(q)}${new Date(q).getDate()!==new Date().getDate()?' tomorrow':''}`):null),K9.one({key:'pick:Quiet',label:'Quiet',at:!quiet?'no':far?'day':'hour',opts:[['no','No'],['hour','An hour'],['day','Until tomorrow']],set:k=>set('notify.quiet_until',k==='no'?0:k==='hour'?Date.now()+3600000:morning())})),
   /* a turn that ends in a project is that project's to show (its panel, notice.js) */swW('notify.finished','end','A turn of yours ends','In a session of no project',asked('notify.finished',s.notify_finished),x=>set('notify.finished',x),false),
   swW('notify.tell_quiet','msg','Tell who writes while it is quiet','Until when, and no more',tq,k=>set('notify.tell_quiet',k),true,'telling them',waitsFor('notify.tell_quiet',s.tell_quiet)),code('notify.tell_quiet','Teammates learn when you are away from this screen.'))))]}

/* The agents on this computer, each a thread on the Team clock: its sessions here over the 13 days before today (a
   bead over each day's hours) and today (a swell over each session, a bell at each prompt). The threads of the
   connected agents fall into this computer's dot. A Codex that runs no hooks yet: a hair from the day it was
   connected to an open ring at now. Nothing reaching Huddle any more (its hooks went): a black bar where the last
   event came, grey after it, and its fall grey. Measured after layout, as the prototype is, so no line runs through
   a sentence or a button at any width. The rows stand at the prototype's pitch and the fall keeps its height,
   whatever opens in the right column beside them; a short left column stays short (DECISIONS 27). */
function agents(){const box=h('div',{cls:'agd'});LAY.push(()=>agentsLay(box));return box}
const lostIds=()=>new Set((Doc?.repairs||[]).filter(r=>r.id==='agents').flatMap(r=>r.agents||[]));
function agentsLay(box){box.replaceChildren();
 const K=HUD.clock,narrow=D.narrow(),tiny=D.size()==='tiny',me=C.me(),now=Date.now(),Lw=box.clientWidth,nameW=narrow?0:150,knot=narrow?Lw-14:Lw-26,xe=knot-(narrow?50:86);
 const A=M.agents.filter(a=>a.state!=='missing'),miss=M.agents.filter(a=>a.state==='missing'),lost=lostIds();
 const starts=A.flatMap(a=>(a.spans||[]).map(s=>s.start));
 /* today is a day, in whole hours: from 08:00, earlier for work that began earlier, and never less than the three hours
    before now, so a session of a minute does not zoom the clock to minutes */
 const HR=3600000,m0=K.midnight(now),any=A.some(a=>(a.spans||[]).length);
 /* agents that came today (a new computer): the clock starts when the first was connected, as ?p9=computer-first,
    with no days and no hours from before any of them existed; its hours are named on the hour only */
 const known=A.filter(a=>a.connected_at||(a.spans||[]).length),born=BORN=Math.min(...known.map(a=>a.connected_at||Infinity),...starts),
  young=any&&known.every(a=>a.connected_at&&a.connected_at>=m0)&&born>=m0&&born<now;
 /* never shorter than the Team's young clock (twenty minutes, DECISIONS 19): a session of seconds is not stretched over
    the page; the time before the first agent came is blank, with no label in it */
 const t0=young?Math.min(born,now-K.TODAY):m0+Math.floor((Math.min(K.first(now,starts),now-3*HR)-m0)/HR)*HR;
 /* (no session yet anywhere: no clock is named, so no line parts days that are not drawn; it would stand alone through the words) */
 const W=xe-nameW,c=K.make(nameW,xe,{now,hist:young||!any?0:Math.round(W*(narrow?.3:.4)),gap:tiny?10:26,t0});
 const svg=D.svg(Lw,10);svg.dataset.s='c9';/* (known from one drawing to the next, whatever drawing stands before it) */const gB=C.sv('g',{}),gM=C.sv('g',{}),gT=C.sv('g',{});svg.append(gB,gM,gT);box.append(svg);
 if(any){K.axis(box,c,{y:0,tiny,last:false,first:-1,nowMid:true,...young?{startText:C.hm(born),least:60}:{}});
  /* today is named on whole hours only (a wide clock would step in half hours); a day's label stands clear of the one
     before it, 24 px at least, so two dates never read as one ("10 Dec 14"); an hour just after the gap that would
     touch a day's label or now gives way */
  LAY.push(()=>{const L=[...box.querySelectorAll('.tm-t')],R=e=>e.getBoundingClientRect();
   for(const e of L)if(!e.matches('.st,.now')&&/^\d\d:\d\d$/.test(e.textContent)&&!/:00$/.test(e.textContent))e.hidden=true;
   let prev=null;for(const e of L.filter(e=>e.matches('.st')).sort((a,b)=>R(a).left-R(b).left)){if(prev&&R(e).left-R(prev).right<24){e.hidden=true;continue}prev=e}
   if(young){const bx=box.getBoundingClientRect().left+c.X(born)-4;for(const e of L)if(!e.matches('.now')&&(R(e).left<bx||e.matches('.st')&&(t0<born||e.textContent===C.hm(now))))e.hidden=true}
   const keep=L.filter(e=>e.matches('.st,.now')&&!e.hidden).map(R);for(const e of L){if(e.matches('.st,.now')||e.hidden)continue;const q=R(e);if(keep.some(r=>q.left<r.right+8&&q.right>r.left-8))e.hidden=true}})}else box.append(D.at(h('span',{cls:'tm-t now'},C.hm(now)),c.nowX,0));
 const SW=5.5,HW=7.5,live=s=>!s.ended&&now-s.last<30*60000;
 /* where words stand under a strand: [from x, to x, from y, to y] */const clear=[];
 const joins=[];let lastY=0,y=narrow?62:58;
 for(const a of A){const ty=narrow?y+30:y,cd=D.code('agent:'+a.id),conn=a.state==='found'&&(ui.connecting===a.id||cd)&&ui.open!=='health'/* with Every check open, its row holds the code */,sp=a.spans||[];
  const broke=lost.has(a.id)||a.state==='found'&&sp.length>0,state=conn?'conn':broke?'on':a.state==='connected'?'on':a.state==='unfinished'?(sp.length?'on':'half'):'found';
  const nm=D.at(h('div',{cls:'agn'},h('b',{cls:state==='found'?'off':''},a.name)),0,y-13);box.append(nm);
  let below=ty+18,txt=null;if(state!=='found')lastY=ty;
  if(state==='on'){const stopAt=broke?(a.last_hook||Math.max(0,...sp.map(s=>s.last)))||null:null,stop=stopAt?c.XA(stopAt):null;
   const from=a.connected_at&&a.connected_at>c.days[0].at?c.XA(a.connected_at):c.x0;
   /* the 13 days: one bead over the hours of each day with sessions */
   const byDay=new Map();for(const s of sp){const i=K.dayOf(c.days,s.start);if(i<0||i>12)continue;const r=byDay.get(i)||[s.start,s.last];byDay.set(i,[Math.min(r[0],s.start),Math.max(r[1],Math.min(s.last,c.days[i].end-1))])}
   for(const[i,[s0,s1]]of byDay){const x0=Math.max(c.XD(s0),from),x1=Math.max(c.XD(s1),x0+HW*.9);if(stop!=null&&x0>stop)continue;gM.append(...D.pill(x0,x1,ty,me,{h:HW}))}
   /* today: a swell over each session, a bell at each prompt */
   /* a session in which no prompt was seen (claude -p, one that ended at once) still keeps its whole bell where it
      began, as draw.js keeps a minute's: never a flat hair beside "Sessions on 1 of the last 14 days". Its bell stands
      clear of the strand's start and of now, so it is seen whole */
   const end=stop!=null?stop-3:c.nowX,BW=9;let x0=from;
   const work=sp.filter(s=>s.last>=c.T0).map(s=>{let a=c.X(s.start),b=live(s)&&!broke?null:c.X(s.last);const xs=(s.turns||[]).filter(t=>t>=c.T0).map(c.X),thin=(b??end)-a<2*BW;
    if(xs.length&&!thin)return{a,b,xs:/* a prompt at the strand's very start keeps its whole bell, clear of the end (in the middle of a strand too short for that) */xs.map(x=>Math.max(x,from+Math.min(2.4*BW,(end-from)*.55)))};
    /* shorter than its own swell (with prompts or none), it keeps one whole: the session's weight over 2 x 9 px with
       soft shoulders, ending before the fall and with a hair between it and the strand's pin */
    const m=Math.max(Math.min(Math.max(a,from+2.4*BW),end-2.4*BW),c.tx0+2.4*BW);x0=Math.min(x0,m-2.4*BW);
    if(thin){a=m-BW;if(b!=null)b=m+BW}return{a,b,xs:[m]}});
   /* a strand still reaching Huddle goes on into its fall as one path (drawn with the fall, below) */
   const st=D.strand(x0,end,ty,me,{work,sw:SW,amp:3.5,spread:5});if(stop!=null)gM.append(...st.els);
   if(stop!=null){gM.append(D.hair(stop+3,c.nowX,ty,null,{life:true}));gT.append(D.wait(stop,ty,{hw:2}))}
   if(a.connected_at&&a.connected_at>c.days[0].at)gT.append(D.pin(x0,ty,me,{r:3.2}));
   joins.push([ty,stop==null,stop==null?st.pts:null]);
   const days=new Set(sp.map(s=>K.midnight(s.start))).size;
   txt=sp.length?broke?`Sessions on ${days} of the last 14 days. None reached Huddle since ${stopAt?D.when(stopAt):'then'}.`:reach(a).trim()||'Teammates in your projects see its sessions.'
    :`Connected${a.connected_at?(D.today(a.connected_at)?' at ':' on ')+D.when(a.connected_at):''}.`+(a.health?reach(a):' No session yet.')}
  if(state==='half'){const kn=a.connected_at&&a.connected_at>c.days[0].at,xf=kn?c.XA(a.connected_at):c.x0;gM.append(D.hair(xf,c.nowX-6,ty,me));if(kn)gT.append(D.pin(xf,ty,me,{r:3.2}));gT.append(D.ring(c.nowX,ty,me,{r:4.6}));
   txt=(a.connected_at?`Connected ${D.today(a.connected_at)?'at':'on'} ${D.when(a.connected_at)}. `:'')+unfinished(a)}
  if(state==='conn'){gM.append(D.hair(c.nowX-60,c.nowX-6,ty,null,{col:'var(--bar)'}));gT.append(D.ring(c.nowX,ty,me,{r:4.6}))}
  const cnt=t=>NOSCR()?h('span',{cls:'nwn'},nwSay('Connecting')):K9.act('plus',t,()=>{ui.connecting=a.id;connect(a)},{label:'Connect '+a.name,key:'c9-connect:'+a.id});
  if(state==='found'){nm.append(h('span',{cls:'agx'},cnt('Connect')));below=y+44}
  /* Look again stands beside the agent's name, not at the end of a sentence */
  if(txt&&!broke&&state==='on'&&/^prompt/.test(a.health?.next||''))nm.append(HUD.kit.act('again','Look again',()=>load(false),{key:'c9-look:'+a.id,cls:'agl9'}));
  if(txt){const look=null;
   const tp=D.at(h('p',{cls:'agt'+(state==='half'?' w':'')},h('span',{},txt,broke&&a.state==='found'?[' Huddle\u2019s entries are gone from its settings. ',cnt('Connect it again')]:look)),c.x0,ty+12,{w:Math.min(560,xe-c.x0,Math.max(240,c.nowX-c.x0-20))});box.append(tp);below=ty+12+tp.offsetHeight;clear.push([c.x0,c.x0+tp.offsetWidth,ty+8,below+4])}
  if(state==='conn'){const rows=willRows(a,ui.will[a.id]),cc=D.at(h('div',{cls:'agc'},rows.length?h('ul',{cls:'chg'},rows.map(([c,t])=>h('li',{},h('code',{cls:'mono'},c),h('span',{},t)))):null,
    cd?D.wcode(cd.code,`Once connected, teammates in your projects see ${a.name}\u2019s sessions and can write to them.`,()=>{D.hide('agent:'+a.id);ui.connecting=null}):ui.said['agent:'+a.id]?h('p',{cls:'say m c9no',role:'status'},ui.said['agent:'+a.id],' ',A9('again','Try again',()=>connect(a)),' ',A9('x','Not now',()=>{ui.connecting=null;ui.said['agent:'+a.id]=null;C.redraw()})):D.say('Opening Huddle\u2019s window','m')),c.x0,ty+14,{w:Math.min(xe-c.x0,620)});
   box.append(cc);below=ty+14+cc.offsetHeight;clear.push([c.x0,c.x0+cc.offsetWidth,ty+10,below+4])}
  y=below+(narrow?34:30)+(state==='found'?0:6)}
 /* where the connected agents meet: this computer */
 const yB=Math.max(y-10,joins.length?joins[joins.length-1][0]+60:y);
 /* each bends once and runs straight down to this computer; the ones in use lie over the others */
 for(const[yy,on,lead]of[...joins].sort((p,q)=>(p[1]?1:0)-(q[1]?1:0))){const d=D.drop(c.nowX-1,yy,knot,yB),w=on?3:1.5,x=on?{}:{col:'var(--life)'};gM.append(D.halo(d,8,16),D.fibre(d,on?D.col(me):'var(--life)',w));
  /* its strand of today comes down to the weight of the bend over its last px, so the two are one line */
  if(lead?.length)gM.append(D.ribbon(lead.map(q=>({...q,w:w+(q.w-w)*D.sst((c.nowX-q.x)/14)})),on?me:null,{flat:'end',...x}))}
 gT.append(D.pin(knot,yB,me,{r:5}));
 /* now and the gap between the past days and today: each one line from under the axis to the fall, which gives way to the
    words under a strand and goes on below them: no line runs through a sentence */
 const down=(f,x,y1)=>{let y0=22;for(const[a,b,p,q]of clear)if(x>a-6&&x<b+6){if(p>y0)gB.append(f(x,y0,p));y0=Math.max(y0,q)}if(y1>y0)gB.append(f(x,y0,y1))};
 down(D.now,c.nowX,yB+8);/* (the days end with the last strand) */if(c.histW)down(D.gap,c.gx,lastY+10);
 const kl=D.at(h('div',{cls:'agk'},h('span',{},'this computer')),null,yB-9,{right:Lw-knot+14});box.append(kl);
 const yN=netFan(box,svg,{x0:c.x0,knot,yB,narrow});
 /* each name says where Huddle looked, and what to do (walks/day.md finding 10) */
 const nfo=miss.find(a=>a.name===ui.nf);
 const nf=D.at(h('p',{cls:'agt'},/* folded: a new person never needs the agents that are not here; opened, each name is a chip that says where Huddle looked */
 ...(miss.length?['Not found here: ',...(ui.nfOpen||ui.nf?[h('span',{cls:'nf9'},...miss.flatMap((a,i)=>[i?' ':'',h('button',{'aria-expanded':String(ui.nf===a.name),'data-k':'c9-nf:'+a.name,on:()=>{ui.nf=ui.nf===a.name?null:a.name;C.redraw()}},a.name)]))]:[HUD.kit.act('more',C.plural(miss.length,'other agent'),()=>{ui.nfOpen=true;C.redraw();requestAnimationFrame(()=>C.$('#comp .nf9 button')?.focus())},{key:'c9-nf-open',more:'false'})]),
   nfo?h('span',{cls:'agt9'},` Huddle looked for ${nfo.looked||'its program and its settings folder'}, and found neither. The checks here are about the agents it found. If you use ${nfo.name} on this computer, install it or start it once, then `,HUD.kit.act('again','check again',()=>{ui.nf=null;load()},{key:'c9-nf'}),'.'):null]:[])),0,yN,{w:Math.min(Lw,640)});box.append(nf);
 svg.setAttribute('height',yN);box.style.height=(yN+nf.offsetHeight+20)+'px'}
/* and from this computer on to the team's other computers: a strand to each that is reached now, in its person's colour,
   with a ring on it where it goes through the relay; grey to a ring one that is offline, to a bar one it cannot reach.
   At most six, what is wrong first; Network has them all. Where the drawing ends is given back. */
function netFan(box,svg,{x0,knot,yB,narrow}){const N=ways(),L=N.slice(0,N.length>6?5:6);if(!N.length)return yB+60;
 const P=narrow?72:52,y1=yB+(narrow?86:66),rows=L.map((c,i)=>[c,y1+i*P]);
 for(const[c,y]of[...rows].reverse()){const on=c.way==='direct'||c.way==='here'||c.way==='relay',r=Math.min(150,knot-x0-90),d=`M${knot} ${yB}C${knot} ${yB+(y-yB)*.72} ${knot-r*.35} ${y} ${knot-r} ${y}H${x0+(on?4:c.way==='cut'?8:9)}`;
  svg.append(D.halo(d,7,14),D.fibre(d,on?D.col(c.person):'var(--life)',on?2.4:1.25));
  svg.append(c.way==='off'?D.ring(x0+4,y,c.person,{r:4}):c.way==='cut'?D.cut(x0+2,y,{half:8}):D.pin(x0+4,y,c.person,{r:4}));
  if(c.way==='relay')svg.append(D.halo(`M${(x0+knot-r)/2} ${y}h.1`,16),D.ring((x0+knot-r)/2,y,null,{r:6,col:'var(--mid)'}));
  const words=`${C.poss(c.person===C.me()?'your':c.person)}, ${c.way==='off'?`offline${c.since?` since ${D.when(c.since)}`:''}`:c.way==='cut'?'cannot connect':(c.way==='relay'?'through the relay':c.way==='here'?'through this computer\u2019s relay':'directly')+D.ms(c,readAt)}`.replace(/^your\u2019s/,'yours');
  box.append(D.at(h('div',{cls:'agn agm',title:c.machine},h('b',{},c.machine)),0,narrow?y-36:y-13,narrow?{}:{w:140}),D.at(h('p',{cls:'agt agw'},words),x0,y+8))}
 svg.append(D.pin(knot,yB,C.me(),{r:5}));let end=y1+(L.length-1)*P+44;
 if(N.length>L.length){box.append(D.at(K9.act('more',`${N.length-L.length} more computers`,()=>open9('more'),{key:'c9-net'}),0,end-6));end+=40}
 return end+10}
/* how each other computer of the team is reached now */
const ways=()=>{const R=HUD.state?.relay||{kind:'unset'},no=R.kind==='unset'||R.kind==='none',ORD={cut:0,direct:1,here:2,relay:2,off:3};
 return(M.net||[]).map(c=>({...c,way:!c.online?'off':c.via==='relay'?(no?'cut':R.kind==='here'?'here':'relay'):'direct'})).sort((a,b)=>ORD[a.way]-ORD[b.way])};
/* lane reach: what reaches Huddle from an agent, after what its row says: its last event and when (and whether that
   came before Huddle last started), its sessions with Huddle's tools now, and the one thing to do, in sentences. Never
   a word of state: what Huddle cannot know is said as not known, what is broken as what to do. */
const reach=a=>{const x=a.health;if(!x)return'';const l=x.last,n=x.connected,t=[];
 const LASTAT={start:'Its last session began',prompt:'Its last prompt came',tool:'Its last tool call came',stop:'Its last turn ended',end:'Its last session ended'};
 if(!l)t.push(x.program?`Nothing has come from it yet: start ${a.name} in a project folder${/^(claude|gemini)$/.test(a.id)?', say yes if it asks to trust the folder,':''} and send one prompt.`:`Nothing has come from it, and its program is not on this computer\u2019s PATH: start ${a.name} the way you usually do and send one prompt.`);
 else{const said=`${LASTAT[l.event]||'Huddle last heard from it'} ${D.today(l.at)?'at ':''}${D.when(l.at)}`;
  t.push(l.before_start?`${said}, before Huddle started again at ${D.when(x.started_at)}. Whether it still reaches Huddle is not known until its next prompt.`:said+'.')}
 if(x.hooks_only&&!n)t.push(`${x.hooks_only>1?x.hooks_only+' of its sessions reach':'A session of it reaches'} Huddle without Huddle\u2019s tools: start ${x.hooks_only>1?'them':'it'} again${a.id==='claude'?' (/exit, then claude --continue)':''}.`);
 else if(n)t.push(`${n>1?n+' of its sessions have had':'Its open session has had'} Huddle\u2019s tools${x.since?` since ${D.when(x.since)}`:''}.`);
 return' '+t.join(' ')};
/* what is not finished about an agent, in a sentence or two: what is missing and what to do, the doctor's detail only
   when there is nothing to do here */
const unfinished=a=>{const p=(a.problems||[])[0];if(!p)return a.note||'Huddle\u2019s entries are written, but nothing has reached Huddle yet.';
 const what=cap(plain(p.what)).replace(/ yet$/,a.connected_at?' since':' yet'),todo=p.todo&&!/`/.test(p.todo)?plain(p.todo):null;
 return(what+'. '+(todo?cap(todo):plain(p.detail))).replace(/([^.])$/,'$1.').replace(/\.\./g,'.')};
/* What connecting changes, as the prototype pairs it: the name of what changes in mono (a settings file, or the agent
   itself for what its own command adds), and in plain words what it gets. The installer's own lines are never shown:
   the window lists them. A settings file holds the hooks; where the agent's own command adds Huddle's server, the file
   gets the hooks and the agent runs Huddle in every folder. */
function willRows(a,w){if(!w)return[];const lines=(w.changes||[]).flatMap(x=>x.files||[]),files=lines.filter(l=>/^[~/]/.test(l)),mcp=lines.some(l=>/MCP server \(user scope\)/i.test(l)),out=[];
 /* Huddle's own copy out of a passing folder, as the window lists it */for(const l of lines){const m=/^would copy (\S+) to ([^,\s]+)/.exec(l);if(m)out.push([m[2],'a copy of Huddle, which agents start'])}
 files.forEach((f,i)=>out.push([f,mcp?'adds Huddle\u2019s hooks':i?'gets Huddle\u2019s entries':'adds Huddle\u2019s tools and hooks']));
 if(mcp)out.push([a.name,'runs Huddle in every folder']);
 /* a note of the agent's own (Gemini CLI runs Huddle only in folders it trusts): said after its name, lower case, in
    plain words */
 for(const n of w.notes||[]){const t=plain(n);if(!t.startsWith(a.name+' '))continue;out.push([a.name,t.slice(a.name.length+1).replace(/\s*\((\/[^)]*)\)/,': type $1 there').replace(/"([^"]*)"/g,'\u201c$1\u201d').replace(/\.$/,'')])}
 if(!out.length&&lines.length)out.push([a.name,'gets Huddle\u2019s tools and hooks']);
 return out}
/* Connect: Huddle's window opens at once with what connecting writes, and its code shows here beside the files */
async function connect(a){ui.said['agent:'+a.id]=null;C.redraw();const r=await D.ask('agent:'+a.id,API.connectAgents([a.id],null));
 if(r.ok&&r.will)ui.will[a.id]=r.will;if(!r.ok){ui.said['agent:'+a.id]=winSaid(r.error);/* the keyboard stays where the press was: at what can be done now */requestAnimationFrame(()=>{const t=[...document.querySelectorAll('#p9 .lnk')].find(b=>b.textContent==='Try again'&&b.offsetParent);if(t&&!/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName))t.focus({preventScroll:true})})}else if(!r.confirm){ui.connecting=null;load()}C.redraw()}

/* folders kept off the network */
function folders(){const s=M.settings,b=h('div',{cls:'fold9'});
 if(s.folders_off.length)b.append(h('p',{cls:'sent2'},'Sessions in these folders stay off the network:'));
 for(const f of s.folders_off){const k='folder:'+f,cd=D.code('set:'+k);b.append(h('p',{cls:'fl'},h('span',{cls:'mono'},f),' ',cd?D.wcode(cd.code,`Sessions in ${f} would show to teammates in your projects again.`,()=>D.hide('set:'+k)):NOWIN()?h('span',{cls:'nwn'},nwSay('Putting it back')):A9('back','Put it back',async()=>{const r=await D.ask('set:'+k,API.folderOn(f));if(r.ok&&!r.confirm)load(false)},{label:`Put ${f} back on the network`,key:'c9:back:'+f})))}
 const seen=(M.folders_seen||[]).filter(f=>!s.folders_off.includes(f));
 b.append(h('p',{cls:'sent2'+(s.folders_off.length?' m9t':'')},s.folders_off.length?'Keep another folder off.'+(seen.length?' Folders your sessions ran in:':''):'Keep a folder off the network'+(seen.length?'. Folders your sessions ran in:':':')));
 if(seen.length)b.append(h('div',{cls:'opts9 big',role:'group','aria-label':'Folders your sessions ran in'},seen.map(f=>h('button',{cls:'mono','aria-pressed':String(ui.folderPick===f),on:()=>{ui.folderPick=f;ui.folderTyped='';C.redraw()}},f))));
 b.append(D.field('sm mono mw','A folder\u2019s full path',{placeholder:'or type the folder\u2019s full path',value:ui.folderTyped,input:v=>{ui.folderTyped=v;ui.folderPick=null},max:4096}));
 b.append(ui.said.folder?D.done(ui.said.folder):null,D.row(D.btn('Keep it off',async()=>{const f=ui.folderPick||ui.folderTyped.trim();if(!f){C.say('Choose a folder first.');return}const r=await D.ask('set:folder',API.folderOff(f));if(r.ok){ui.folderPick=null;ui.folderTyped='';said('folder',r.said||`Saved. Sessions in ${f} stay off the network.`);load(false)}},'k s'),A9('ok','Done',()=>{ui.folders=false;ui.said.folder=null;C.redraw()})));
 return b}

/* health: one line unless something waits. Huddle checks when asked: reading the checks runs them. */
function health(){const b=h('div',{});
 /* while Every check is open, the run is drawn there, and here the last answer stays */
 if(!Doc){if(!docLoading&&!ui.checking)return D.say('Not checked yet.','m');b.append(checkingNow());return b}
 const again=ui.checking&&ui.open!=='health';/* checked again: how far it is stands where the verdict was, over what was found last */
 if(again)b.classList.add('again9');
 const bad=Doc.checks.filter(c=>c.state==='problem'),un=Doc.checks.filter(c=>c.state==='unknown');
 const P0=bad.length>0,all=HUD.kit.act('more','See every check',()=>open9('health'),{key:'c9-checks',cls:P0?'k0':null});
 /* something waits: the verdict, each problem behind the black rule with what puts it right, then what could not be
    checked, said as why (an offline computer says nothing about the network) */
 const P=problems(bad);
 if(P.length){b.append(again?checkingNow():h('p',{cls:'sent2 hv9'},`Checked ${C.hm(Doc.at)}. ${waits(P.length)} for you.`));
  for(const[i,x]of P.entries()){/* one filled button: the first problem's */if(i)for(const k of x.btn?.querySelectorAll?.('.k')||[])k.classList.add('o');b.append(h('div',{cls:'tm-wait hw9'},h('p',{},...x.say),x.btn))}
  const low=t=>/^(It|Its|This|That|The|They)\b/.test(t)?t[0].toLowerCase()+t.slice(1):t;
  const said=un.slice(0,3).map(c=>UNSAID[String(c.title).toLowerCase()]||(()=>{const dt=plain(c.detail);/* the workspace's state folder: where it is, and what is not known of it */if(/^state$/i.test(c.title))return`Huddle keeps its state in ${dt.replace(/;\s*/,'. ').replace(/^(.)/,'$1')}`.replace(/\. ([a-z])/,(m,x)=>'. '+x.toUpperCase()).replace(/([^.])$/,'$1.');return(name(c.title)+(dt?(whose(c.title)?' ':'; ')+low(dt):'')).replace(/([^.])$/,'$1.')})()).join(' ')+(un.length>3?` ${C.plural(un.length-3,'other check')} could not be made either.`:'');
  const fact=h('p',{cls:'sent2 m hr9'},said?said+' ':'',bad.length+un.length<Doc.checks.length?'Everything else works. ':'',all,' ',/* what was put right is seen here to be right */(()=>{const l=HUD.kit.act('again','Check again',checkAgain,{key:'c9-check'});if(ui.checking)l.style.visibility='hidden';/* (its room stays) */return l})());b.append(again?checkingLine():fact);return b}
 b.append(again?checkingNow():sent(`Checked ${C.hm(Doc.at)}. Everything works${un.length?`, but ${C.plural(un.length,'check')} could not be made`:''}.`),again?checkingLine():h('p',{cls:'sent2 m6 hr9'},HUD.kit.act('again','Check again',checkAgain,{key:'c9-check',cls:'k0'}),' ',all));if(!again)b.firstChild.classList.add('hv9');return b}
/* The problems, each once, as the prototype says them: a sentence with its one button. An agent's checks (its hooks, its
   link to Huddle) are one problem of that agent; whether its hooks are trusted is its own. */
const agentOf=c=>{const m=/^(.+?): (.+)$/.exec(String(c.title||''));return m&&(M?.agents||[]).find(a=>a.name===m[1])||null};
function problems(bad){const out=[],by=new Map();
 for(const c of bad){const a=agentOf(c);if(a&&!/hooks trusted|: connected$/i.test(c.title)){if(!by.has(a))by.set(a,[]);by.get(a).push(c);continue}
  /* the rules turned off here: what it means, and the button that turns them on (walks/day.md finding 8) */
  if(/^approval gate$/i.test(c.title||'')&&/off on this machine/.test(c.detail||'')){const n=+(/\((\d+) polic/.exec(c.detail)||[])[1]||0;
   out.push({say:[`The rules for tool calls are off on this computer, as you chose. ${n?`The rules of ${n===1?'one project':n+' projects'} ask no one here until they are on again.`:'A project\u2019s rule asks no one here until they are on again.'}`],btn:fixFor({...c,gateOff:true})});continue}
  const[say,todo,nofix]=problemSaid(c),fx=nofix?null:fixFor(c);out.push({say:[say,todo?' '+todo:c.todo&&!c.fix&&!fx?' '+cap(plain(c.todo))+'.':''],btn:fx})}
 return[...[...by].map(([a,cs])=>agentSaid(a,cs)),...out]}
/* "Claude Code lost Huddle's hooks. They are no longer in ~/.claude/settings.json. Nothing from it has reached Huddle
   since 11:02. Until they are back, its sessions do not reach teammates." with Put them back: through Huddle's window,
   as connecting is. When Huddle lost them is not known; when the agent last reached it is. */
/* the count in words, alike in Health and in Every check */
const waits=n=>n===1?'One problem waits':(['','','Two','Three','Four','Five','Six','Seven','Eight','Nine'][n]||n)+' problems wait';
function agentSaid(a,cs,inAll){const part=c=>String(c.title).replace(/^.+?: /,'').toLowerCase();
 const hooks=cs.some(c=>/^hooks/.test(part(c))),link=cs.some(c=>/^mcp/.test(part(c))),other=cs.filter(c=>!/^(hooks|mcp)/.test(part(c)));
 const what=[hooks?'Huddle\u2019s hooks':null,link?'its link to Huddle':null,...other.map(c=>plainName(part(c)))].filter(Boolean),they=what.length>1||hooks;
 const where=cs.map(c=>/^not in (\S+?)\.?$/.exec(plain(c.detail,true))?.[1]).find(Boolean),sp=a.spans||[],last=a.last_hook||(sp.length?Math.max(...sp.map(x=>x.last)):null);
 const say=[`${a.name} lost ${C.list(what)}.`,where?` ${they?'They are':'It is'} no longer in `:'',where?h('span',{cls:'mono'},where):null,where?'.':'',last?` Nothing from it has reached Huddle since ${D.when(last)}.`:'',` Until ${they?'they are':'it is'} back, its sessions do not reach teammates.`];
 const fixed=cs.find(c=>c.fix),cd=D.code('agent:'+a.id);
 const btn=fixed?fixBtn(fixed):cd?(a.state==='found'&&!inAll?null:D.wcode(cd.code,'Putting them back writes Huddle\u2019s entries into the agent\u2019s settings again.',()=>{D.hide('agent:'+a.id);ui.connecting=null})):
  ui.said['agent:'+a.id]&&a.state!=='found'?h('p',{cls:'say c9no',role:'status'},ui.said['agent:'+a.id]):NOSCR()?null:D.row(D.btn(they?'Put them back':'Put it back',()=>{ui.connecting=a.id;connect(a)},'k s'));
 return{say,btn}}
/* a problem as a person says it: whose, what is wrong, what to do. The doctor's own lines name a check and its state
   ("login service", "not installed: ..."); a few are said here as sentences, the rest joined as the doctor wrote them */
const problemSaid=c=>{const ti=String(c.title||''),t=whose(ti)?`${whose(ti)}\u2019s ${name(ti)}`:name(ti),dt=plain(c.detail,true);let m;
 if(/^login service$/i.test(ti))return['Huddle does not start by itself when you log in.',null];
 if((m=/^(.+): connected$/i.exec(ti)))return[`A session of ${m[1]} reaches Huddle without Huddle\u2019s tools.`,'Start that session again, and it gets them.',true];
 if((m=/^(.+): hooks trusted in (.+)$/i.exec(ti)))return[`${m[1]} skips Huddle\u2019s hooks until they are trusted in ${m[2]}.`,`Start ${m[2]} and choose \u201cTrust all and continue\u201d.`,true];
 return[(t+(dt?(/^[a-z]/.test(dt)?': ':'. ')+dt:'')).replace(/([^.])$/,'$1.'),null]};
/* The doctor's checks as the page reads them. A teammate's computer that is off waits for nobody: it is what could not
   be checked, said with when it went (as agreed: "dana-desktop did not answer; it is offline since 11:40, so that says
   nothing about the network"), never black. Who started a session Huddle saw before it last started is a fact with
   nothing to do, kept for the report. */
function tidy(d){if(!d?.checks)return d;for(const c of d.checks){const t=String(c.title||''),ag=agentOf(c);
  if(ag&&ag.state==='found'&&!(ag.spans||[]).length&&!ag.last_hook){c.state='info';continue}
  /* what came last from an agent, its trust and its sessions with Huddle's tools: not known is said on the agent's row */
  if(c.state==='unknown'&&/^[^\/]+: (folder trusted|last event|connected)$/.test(t)){c.state='info';continue}
  /* no agent here is connected yet: that none has reached Huddle is no news, and the agents' rows say Connect */
  if(/^hook events$/i.test(t)&&c.state==='unknown'&&!(M?.agents||[]).some(a=>a.state==='connected'||a.state==='unfinished'||(a.spans||[]).length)){c.state='info';continue}
  if(c.state==='problem'&&whose(t)&&/^not connected/.test(String(c.detail||''))){const mc=t.split('/')[1],n=(M?.net||[]).find(x=>x.machine===mc);
   const rl=HUD.state?.team?.relay||HUD.state?.relay,cut=n?.lastVia==='relay'&&rl&&rl.kind!=='none'&&rl.reached===false;
   c.state='unknown';c.todo=null;c.detail=cut?`not reached: it came through the relay, which this computer cannot reach now`:`did not answer; it is offline${n?.since?` since ${C.hm(n.since)}`:''}, so that says nothing about the network`}
  else if(c.state==='unknown'&&/: hosted by$/i.test(t))c.state='info';
  /* the daemon's relay is off because the relay's own line above is a problem: that line says it, once */
  else if(c.state==='problem'&&/^daemon.s relay$/i.test(t)&&d.checks.some(k=>k.state==='problem'&&/^relay /i.test(String(k.title||''))))c.state='info'}
 return d}
/* what could not be checked, said as why */
const UNSAID={'hook events':'No agent here has sent Huddle anything yet: one prompt in any of them shows that it reaches Huddle.'};
const fixBtn=c=>{if(!c.fix)return null;const cd=D.code('fix:'+c.id);return cd?D.wcode(cd.code,'Putting it back writes Huddle\u2019s entries into the agent\u2019s settings again.',()=>D.hide('fix:'+c.id)):D.row(D.win(D.btn(c.fix_label||'Put it back',async()=>{const r=await D.ask('fix:'+c.id,API.fix(c.fix));if(r.ok&&!r.confirm)load()},'k s'),'screen'))};
/* Check again: the checks take a moment, so the last answer stays read while they run; reaching one teammate's computers
   takes as long as an offline one keeps Huddle waiting, so the page says whom it is trying */
async function checkAgain(peer){peer=typeof peer==='string'?peer:null;ui.checking=peer||true;ui.prog=null;ui.hv=document.querySelector('#comp .hv9')?.offsetHeight||0;ui.hr=(e=>e?[e.offsetHeight,getComputedStyle(e).margin]:null)(document.querySelector('#comp .hr9'));D.grownAway('go:health');ui.tried=null;const t0=performance.now();C.redraw();try{const x9=tidy(await following(API.doctor(peer)));/* (often it is done in a tenth of a second: what is being done stands long enough to be read, and does not flicker) */await new Promise(f=>setTimeout(f,Math.max(0,600-(performance.now()-t0))));Doc=x9;/* Try says what came of it beside itself: the list above may read as it did before */const pc=peer&&(Doc?.checks||[]).find(c=>/^peer /.test(String(c.title||''))&&String(c.title).includes(peer));if(pc){const t=pc.state==='ok'?`Answered at ${C.hm(Date.now())}${/direct/.test(pc.detail||'')?', directly':/relay/.test(pc.detail||'')?', through the relay':''}.`:`Did not answer at ${C.hm(Date.now())}.`;ui.tried={who:peer,t};C.say(`${peer}: ${t}`)}}catch(e){C.say(e.message)}ui.checking=false;ui.prog=null;C.redraw()}
/* while the checks run, Huddle says how far they are and which it is on: read every 300 ms, and only the checking
   line is drawn again (an older Huddle says nothing: the line says what is checked) */
async function following(p){let on=true;const tick=async()=>{if(!on)return;const x=await API.healthProgress().catch(()=>null);if(!on)return;
  if(x&&x.now&&JSON.stringify(x)!==JSON.stringify(ui.prog)){ui.prog=x;for(const e of document.querySelectorAll('#comp .hrun9'))e.replaceWith(checkingNow());for(const e of document.querySelectorAll('#comp .hgo9'))e.replaceWith(checkingLine())}setTimeout(tick,300)};
 setTimeout(tick,150);try{return await p}finally{on=false}}
const checkingSaid=()=>{const x=ui.prog,p=typeof ui.checking==='string'?ui.checking:null,ms=p?(M?.net||[]).filter(c=>c.person===p).map(c=>c.machine):[];
 if(x?.now)return`Checking${x.all?`, ${x.done} of ${x.all}`:''}: ${x.now}`;
 return p?`Checking. Now: can this computer reach ${ms.length?C.list(ms):p+'\u2019s computers'}?`:Doc?'Checking again.':'Checking: Huddle here, its agents, and each teammate\u2019s computer it can reach.'}
/* as the prototype: the grey hair of all the checks, and this computer's strand grown along it as far as they are */
const checkFar=()=>{const x=ui.prog;return D.going('health',x?.all?Math.min(1,x.done/x.all):0)};
function checkingLine(){const b=h('div',{cls:'hgo9'},checkFar());if(ui.hr){b.style.height=ui.hr[0]+'px';b.style.margin=ui.hr[1]}return b}
function checkingNow(){const b=h('div',{cls:'hrun9'},h('p',{cls:'sent2',role:'status'},checkingSaid()));
 if(!Doc||ui.open==='health')b.append(checkFar());/* as high as the verdict it stands for: nothing below moves */else if(ui.hv)b.style.minHeight=ui.hv+'px';return b}
/* Every check, drawn. Each part of Huddle the checks look at is one thread of this computer's colour, read from left to
   right; each check is a mark on it, named above it. A bead: it works. A small dot: a fact, neither good nor bad. An
   open ring: it could not be checked (no answer is not a fault). A black bar: something is wrong; what to do is said
   under the thread, with the button that does it where the page can. Pressing a mark reads it under its thread. */
/* the doctor's words, as a person would say them: no paths of config files, no short units */
const AGO={s:'second',m:'minute',h:'hour',d:'day'};
const plain=(t,paths)=>String(t||'').replace(/~\/\.claude\/settings\.json/g,m=>paths?m:'Claude Code\u2019s settings').replace(/~\/\.codex\/config\.toml/g,m=>paths?m:'Codex\u2019s settings').replace(/~\/\.gemini\/settings\.json/g,m=>paths?m:'Gemini CLI\u2019s settings').replace(/\b(\d+)([smhd]) ago\b/g,(_,n,u)=>C.plural(+n,AGO[u])+' ago').replace(/\s*[(:,]?\s*[^.;:()]*`huddle[^`]*`[^.;)]*\)?/g,'').replace(/`([^`]*)`/g,'$1').replace(/\s+([.,;])/g,'$1').replace(/\bthe daemon\b/g,'Huddle').replace(/\b1 rows\b/g,'1 row').replace(/(\w)'(\w)/g,'$1\u2019$2').trim();
const cap=t=>String(t||'').replace(/^./,c=>c.toUpperCase());
/* a check about a teammate's computer is named "person/computer": it is drawn in that person's colour, named by the computer */
const whose=t=>{const m=/^([^/\s]+)\/(\S+)$/.exec(String(t||''));return m&&(HUD.state?.people||[]).includes(m[1])?m[1]:null};
/* a check's name in plain words: what it is about, not how Huddle is built */
const LAST={start:'Its last session began',prompt:'Its last prompt came',tool:'Its last tool call came',stop:'Its last turn ended',end:'Its last session ended'};
const NAMES={'daemon':'Huddle running','daemon version':'version running','udp port':'port for direct links','mcp entry':'link to Huddle','helper':'window helper','last hook':'last event seen','hosted by':'started by','daemon\'s relay':'the relay this computer is on'};
const plainName=t=>String(t).replace(/(^|: )([^:]+)$/,(m,a,b)=>a+(NAMES[b.trim().toLowerCase()]||b));
/* capitalised, unless it begins with a computer's or a person's name (dana-desktop, bob) */
const name=t=>whose(t)?String(t).split('/')[1]:/^[a-z0-9]+[-_.][a-z0-9]/.test(String(t))||(HUD.state?.people||[]).includes(String(t).split(/[\s\u2019']/)[0])?plainName(t):cap(plainName(t));
/* Every check as the prototype lists them: what is true, said as a person would ("Claude Code has Huddle", "This
   computer reaches bob-mbp"), one line under it. The doctor's checks are many and named as it is built (an agent's
   program, hooks and link are three); here they are one row per thing a person knows: Huddle in the background, each
   agent, each teammate's computer, the record, the window. Facts that are neither good nor bad (versions, paths,
   addresses) stay in the report. A check not known here keeps the doctor's name and words. */
const sentence=t=>{t=cap(plain(t,true));return t&&t.replace(/([^.?])$/,'$1.')};
function listed(all){const out=[],agents=new Map(),worst=(a,b)=>({problem:0,unknown:1,ok:2,info:3}[a]??2)<=({problem:0,unknown:1,ok:2,info:3}[b]??2)?a:b;let m;
 const svc=all.find(c=>/^login service$/i.test(c.title)),run=all.find(c=>/^daemon$/i.test(c.title));
 for(const c of all){const t=String(c.title||''),lt=t.toLowerCase(),d=String(c.detail||'');
  if(c===run){out.push({c,state:c.state,title:c.state==='ok'?'Huddle runs in the background':'Huddle is not running',line:svc?.state==='ok'?'It starts when you log in.':c.state==='ok'?'It answers.':sentence(d)});continue}
  if(c===svc){if(c.state!=='ok'&&c.state!=='info')out.push({c,state:c.state,title:'Huddle does not start when you log in',line:'Until it does, teammates reach this computer only while this page or a command has started Huddle.'});continue}
  if(lt==='daemon version'){if(c.state!=='ok')out.push({c,state:c.state,title:'Another version of Huddle is running',line:sentence(d)});continue}
  if(c.state==='info')continue;
  /* the last event each agent sent, and where its session ran: one row, "Claude Code reaches Huddle", said as a person
     would ("Its last session ended 3 minutes ago, in a terminal"); where it ran is said only when Huddle knows it */
  if((m=/^(.+): last (?:hook|event)$/i.exec(t))){const e=/^(\w+) at (?:(\d{4}-\d\d-\d\d) )?(\d\d:\d\d)/.exec(plain(d)),w=e&&LAST[e[1].toLowerCase()];
   out.push({c,state:c.state,reach:m[1],title:`${m[1]} reaches Huddle`,line:e?`${w||'It last reached Huddle'} ${e[2]?`on ${D.day(new Date(e[2]+'T12:00').getTime())} `:''}at ${e[3]}.`:sentence(d)});continue}
  if(/: (folder trusted|connected)$/i.test(t)&&c.state!=='problem')continue
  if((m=/^(.+): hosted by$/i.exec(t))){const r=out.find(x=>x.reach===m[1]),where=d.replace(/\s*\[[^\]]*\]$/,'').replace(/\s*\([^)]*\)$/,'').replace(/^headless or the SDK$/,'run headless').replace(/^an editor extension$/,'an editor');
   if(r&&c.state==='ok'&&where)r.line=r.line.replace(/\.$/,/^run /.test(where)?'; it ran headless.':`, ${/SDK/.test(where)?'from '+where:'in '+where}.`);continue}
  if((m=/^(Claude Code|Codex|Gemini CLI|opencode|[A-Z][\w .-]+?): (.+)$/.exec(t))&&(/agent/i.test(c.section||'')||c.section===m[1])){const a=agents.get(m[1])||{c,state:'ok',bad:null};a.state=worst(c.state,a.state);if(c.state==='problem'&&!a.bad)a.bad=c;if(!agents.has(m[1])){agents.set(m[1],a);out.push(a);a.name=m[1]}continue}
  if(whose(t)||/^peer /i.test(t)){const mc=t.replace(/^peer /i,'').split('/')[1]||t,way=/relay/.test(d)?'Through the relay.':/direct/.test(d)?'Directly.':sentence(d);
   const had=out.find(r=>r.machine===mc);const r={c,state:c.state,machine:mc,title:c.state==='ok'?`This computer reaches ${mc}`:c.state==='unknown'?(/^not reached/.test(d)?`${mc} is not reached`:`${mc} did not answer`):`This computer did not reach ${mc}`,line:c.state==='ok'?way:sentence(c.state==='unknown'?d.replace(/^did not answer;\s*/,''):d)};
   if(had){if(worst(c.state,had.state)===c.state)Object.assign(had,r)}else out.push(r);continue}
  if(/^state$/i.test(t)&&/workspace/i.test(c.section||'')){const[at,...rest]=plain(d).split(/;\s*/);out.push({c,state:c.state,title:'Where Huddle keeps its state',line:`${at}.${rest.length?' '+rest.join('; ').replace(/^./,x=>x.toUpperCase()).replace(/([^.])$/,'$1.').replace(/is not known\.$/,'is not known here.'):''}`});continue}
  if(/^approval record$/i.test(t)){out.push({c,state:c.state,title:c.state==='ok'?'The record of approvals checks out':'The record of approvals does not check out',line:c.state==='ok'?'Every row is signed, and the chain is whole.':sentence(d)});continue}
  /* the rules turned off here is the person's own choice: said as it is, with the button that turns them on (walks/day.md finding 8) */
  if(/^approval gate$/i.test(t)&&/off on this machine/.test(d)){const n=+(/\((\d+) polic/.exec(d)||[])[1]||0;out.push({c:{...c,gateOff:true},state:'info',title:'The rules for tool calls are off here',line:`You turned them off on this computer${n?`: the rules of ${n===1?'one project':n+' projects'} ask no one until they are on again`:''}.`});continue}
  if(/^approval gate$/i.test(t)){out.push({c,state:c.state,title:'The rules for tool calls',line:/no policy/.test(d)?'None set on this computer.':sentence(d)});continue}
  if(/^hook events$/i.test(t)){out.push({c,state:c.state,title:c.state==='unknown'?'No agent has reached Huddle yet':'Agents reach Huddle',line:c.state==='unknown'?'One prompt in any of them shows that it works.':sentence(d)});continue}
  if(/^helper$/i.test(t)&&/window/i.test(c.section||'')){out.push({c,state:c.state,title:c.state==='ok'?'Windows can open here':c.state==='info'?'No window opens here':'Huddle\u2019s window cannot open here',line:c.state==='ok'?'For codes and approvals.':c.state==='info'?'There is no screen here. Codes, approvals and grants are confirmed on a computer of yours that has one.':sentence(d)});continue}
  if(/^local-network discovery$/i.test(t)){out.push({c,state:c.state,title:'Teammates on this network find this computer',line:sentence(d)==='On.'?'Huddle looks for them here.':sentence(d)});continue}
  if(/^udp port$/i.test(t)){out.push({c,state:c.state,title:c.state==='ok'?'Teammates can reach this computer':'Teammates cannot reach this computer',line:sentence(d.replace(/\s*\(random\)/,', chosen when Huddle started').replace(/^UDP port/,'On port'))});continue}
  out.push({c,state:c.state,title:name(t),line:sentence(d)+(c.state==='unknown'&&!/could not (be )?check/i.test(d)?' Huddle could not check this.':'')})}
 for(const a of out.filter(r=>r.name)){a.c=a.bad||a.c;a.title=a.state==='problem'?(/: connected$/.test(a.c.title)?`${a.name} has a session without Huddle\u2019s tools`:/trusted/.test(a.c.title)?`${a.name} does not run Huddle\u2019s hooks yet`:`${a.name} lost part of Huddle`):a.state==='unknown'?`${a.name}: not all could be checked`:`${a.name} has Huddle`;a.line=a.state==='problem'?problemSaid(a.c)[0]:'Tools and hooks in place.'}
 return out}
function healthAll(){const s=h('section',{cls:'hcx'},h('h2',{cls:'h9b'},'Every check'));
 if(!Doc?.sections){s.append(h('p',{cls:'lead9'},'Checking.'));return s}
 const one9=typeof ui.checking==='string';if(ui.checking&&!one9)s.append(checkingNow());
 const all=Doc.checks,bad=all.filter(c=>c.state==='problem');
 const nb=problems(bad).length;s.append(h('p',{cls:'lead9'},`Checked ${C.hm(Doc.at)}.`,nb?` ${waits(nb)} for you.`:''));
 /* each check as the prototype lists them: a grey dot that works, a black bar that is wrong (with what to do), an open
    ring that could not be checked; the problems first */
 const ord={problem:0,unknown:1,ok:2,info:3},ul=h('ul',{cls:'hl9'});s.append(ul);
 /* in the prototype's order: Huddle itself, the agents, the other computers, the record, then the rest */
 const sec=r=>String(r.c?.section||''),rank=r=>/^Huddle /.test(r.title)?0:r.name||r.reach?1:r.machine?2:/record of approvals/.test(r.title)?3:/^Windows|window/.test(r.title)?4:/^agents?$/i.test(sec(r))?1:/network/i.test(sec(r))?2:5;
 for(const r of listed(all).sort((a,b)=>(ord[a.state]??2)-(ord[b.state]??2)||rank(a)-rank(b))){const c=r.c,ag=r.name&&r.state==='problem'&&!/trusted/.test(c.title)?agentOf(c):null;
  if(ag&&!/: connected$/.test(c.title)){const x=agentSaid(ag,all.filter(k=>k.state==='problem'&&agentOf(k)===ag&&!/hooks trusted|: connected$/i.test(k.title)),true);ul.append(h('li',{cls:'no'},h('i',{'aria-hidden':'true'}),h('div',{},h('b',{},r.title),h('span',{},...x.say),x.btn)));continue}
  const sd=r.state==='problem'?problemSaid(c):null;
  ul.append(h('li',{cls:r.state==='problem'?'no':r.state==='unknown'?'un':''},h('i',{'aria-hidden':'true'}),h('div',{},h('b',{},r.title),h('span',{},r.line,sd?.[1]?' '+sd[1]:r.state==='problem'&&c.todo&&!fixFor(c)?' '+cap(plain(c.todo))+'.':''),(r.state==='problem'||r.c?.gateOff)&&!sd?.[2]?fixFor(r.c||c):null)))}
 const people=(HUD.state?.people||[]).filter(n=>n!==C.me());if(!ui.reach&&people.length)ui.reach=people[0];
 if(people.length)s.append(one9?checkingNow():/* (one computer tried: said where Try was pressed) */sentC('hl9t',...(people.length>1?['Try to reach ',pick9(ui.reach,people,v=>{ui.reach=v;C.redraw()},'Who'),people.length>4?' now. ':null]:[]),A9('again',people.length>1?'Try now':`Try to reach ${people[0]} now`,()=>checkAgain(ui.reach),{cls:people.length>4?null:'k0'}),ui.tried?.who===ui.reach?h('span',{cls:'did9',role:'status'},' '+ui.tried.t):null));
 s.append(h('p',{cls:'sent2'},A9('save','Save the report',()=>{if(HUD.screens.report){HUD.nav.place('report');return}saveFile(`huddle-report-${M.machine}.txt`,Doc.report||'','text/plain');said('report','Saved in your downloads. Read it before you send it to anyone.')},{cls:'k0'}),ui.said.report?[' ',h('span',{cls:'did9',role:'status'},ui.said.report)]:null));
 return s}
/* what the page can do about a problem itself: put the agents' entries back, start Huddle at login, choose a relay */
function fixFor(c){if(c.fix)return fixBtn(c);
 if(c.gateOff){const cd=D.code('gate-on');return cd?D.wcode(cd.code,'The rules count again on this computer.',()=>D.hide('gate-on')):D.row(D.btn('Turn the rules on again',async()=>{const r=await D.ask('gate-on',API.gateHere(true));if(r.ok&&!r.confirm)load()},'k s o'))}
 if(/login service/i.test(c.title)){const cd=D.code('service');return cd?D.wcode(cd.code,'Huddle starts in the background each time you log in.',()=>D.hide('service')):D.row(D.win(D.btn('Start Huddle when I log in',async()=>{const r=await D.ask('service',API.connectAgents([],true));if(r.ok&&!r.confirm)load()},'k s'),'screen'))}
 const tr=HUD.state?.relay,own=tr?.kind==='own'&&tr.url&&String(c.title).replace(/^relay\s+/i,'').replace(/\/$/,'')===tr.url.replace(/\/$/,'');
 /* the team's own server does not answer: it is started again where it runs, with the team's key (Keys for a relay
    server shows the line); choosing another relay is for the team, and said second */
 if(own&&c.state==='problem')return h('div',{},h('p',{cls:'say m'},/refused/.test(String(c.detail||''))?'The server answers, but no relay runs on that port. Whoever runs it starts it again there, with the line in Keys for a relay server.':'Whoever runs the team\u2019s relay server checks that it runs and that this computer may reach it; the line that starts it is in Keys for a relay server.'),D.row(A9('key','Keys for a relay server',()=>HUD.nav.place('relaykeys')),A9('relay','Choose another relay',()=>{ui.relayEdit=true;ui.rel={kind:null,url:'',address:HUD.state?.relayAddress||'',test:null};open9('more')})));
 if(/relay/i.test(c.title)&&HUD.state?.relays)return D.row(A9('relay','Choose a relay',()=>{ui.relayEdit=true;ui.rel={kind:null,url:'',address:HUD.state?.relayAddress||'',test:null};open9('more')}));
 return null}
/* a file made here, saved by the browser to its downloads */
function saveFile(name,text,type){const u=URL.createObjectURL(new Blob([text],{type}));const a=h('a',{href:u,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000)}

/* The network: how this computer reaches each teammate's computer now, drawn; the relay; and the rest of it */
function network(){const s=M.settings,net=h('div',{cls:'net9'});LAY.push(()=>netDraw(net));
 return[h2('Network'),net,HUD.state?.relays?relayBlock():null,
  h('div',{cls:'c9pt'},sent('Teammates reach this computer on ',asked('port',s.port)?['port ',D.num(asked('port',s.port),'Port',v=>set('port',v),{min:1024,max:65535,wide:1})]:pick9('any free port',['any free port','port 41641'],v=>{if(v!=='any free port')set('port',41641)},'Port'),'. ',asked('port',s.port)?A9('again','Use any free port',()=>set('port',0)):null,saved('port'),/* the relay this computer runs is reached on a port of its own, which a firewall must let in */HUD.state?.relay?.kind==='here'?` As ${C.poss(HUD.state.team?.name||'the team')} relay, it is reached at ${HUD.state.relay.address}, TCP port ${HUD.state.relay.port}.`:null),code('port','')),
  blk(swW('lan','find','Look for teammates on this local network','They see this computer there too',asked('lan',s.lan),v=>set('lan',v),true,'looking',waitsFor('lan',s.lan))),code('lan','Looking shows this computer to others on this local network. Keys are still needed to reach it.'),
  blk(swW('debug_log','file','Write a debug log','For whoever looks into a fault',asked('debug_log',s.debug_log),v=>set('debug_log',v),false)),code('debug_log','')].filter(Boolean)}
/* what this computer keeps, how far back, drawn; and the numbers that say so */
function keeps(){const s=M.settings,keep=h('div',{cls:'keep9'});LAY.push(()=>keepDraw(keep));
 return[h2('What this computer keeps'),keep,
  sent('What sessions did: ',numW(asked('activity.keep_days',s.activity_keep_days),'Days kept',v=>set('activity.keep_days',v),{min:1,max:365,more:'days',unit:'days'}),' days, at most ',numW(asked('activity.max_events',s.max_events),'Events kept',v=>set('activity.max_events',v),{min:1000,max:1000000,wide:1,more:'events',unit:'events'}),' events.',saved('activity.keep_days')||saved('activity.max_events')),/* (more of it needs Huddle's window: its code stands here) */code('activity.keep_days','Teammates who may see a session of yours can read what it did for longer: tools and files, never the text.'),code('activity.max_events','Teammates who may see a session of yours can read further back in what it did: tools and files, never the text.'),
  sent('Two sessions are changing the same file when they touch it within ',D.num(asked('activity.overlap_minutes',s.overlap_minutes),'Minutes',v=>set('activity.overlap_minutes',v),{min:1,max:1440}),' minutes.',saved('activity.overlap_minutes')),code('activity.overlap_minutes',''),
  sent('The turns of sessions you were in: ',numW(asked('history.keep_days',s.history_keep_days),'Days the turns are kept',v=>set('history.keep_days',v),{min:0,max:3650,more:'days',unit:'days'}),' days, on this computer only.',saved('history.keep_days')),code('history.keep_days','People who join a live session of yours, shared from its start, can read its turns further back.'),
  ui.said.history?D.done(ui.said.history):null,
  ui.sure==='history'?D.sure('Delete the turns of every session you were in, from this computer?','Copies on teammates\u2019 computers stay.','Delete them',async()=>{const r=await D.ask('history',API.historyClear());ui.sure=null;if(r.ok){said('history',r.said||'Deleted. Nothing is kept now.');load(false)}},'Keep them',()=>{ui.sure=null;C.redraw()}):h('p',{cls:'c9pt'},A9('bin','Delete these turns now',()=>{ui.sure='history';C.redraw()}))].filter(Boolean)}
function menuBar(){const s=M.settings;return[h2('The menu bar'),blk(swW('tray','computer','Show Huddle in the menu bar','What waits for you, and this page',asked('tray',s.tray),v=>set('tray',v),false))]}
function about(){return[h2('About this Huddle'),h('p',{cls:'sent2'},`Huddle${M.version?' '+M.version:''}, on ${M.machine}.`),h('p',{cls:'say m'},'Type: Host Grotesk and Spline Sans Mono, SIL Open Font License 1.1.'),
 ui.licence?h('pre',{cls:'lic9 mono',tabindex:0,'aria-label':'The fonts\u2019 licence'},ui.licence):h('p',{cls:'c9pt'},A9('file','Read the licence',async()=>{try{const l=await API.licence();ui.licence=l?.text||'This Huddle does not include the licence text. It is the SIL Open Font License, version 1.1.';C.redraw()}catch(e){C.say(e.message)}}))]}
const size=b=>b>=1e9?(b/1e9).toFixed(1)+' GB':b>=1e6?Math.round(b/1e6)+' MB':b>=1e3?Math.round(b/1e3)+' KB':b+' bytes';
/* What this computer keeps, drawn: one thread per kind of thing on a ruler of days back to now. The inked part is what
   is kept; a short bar where keeping stops. The ruler is as long as the longest of them needs, a little longer. */
function keepDraw(keep){keep.replaceChildren();const s0=M.settings,/* (more days are drawn once the window said yes) */so=(k,c)=>{const v=asked(k,c);return v>c&&!/ok|done/.test(FLY.get(k)?.at)?c:v},s={...s0,activity_capture:asked('activity.capture',s0.activity_capture),activity_keep_days:so('activity.keep_days',s0.activity_keep_days),history_keep_days:so('history.keep_days',s0.history_keep_days)},me=C.me(),DAY=864e5,now=Date.now();
 const W=Math.max(280,Math.min(620,keep.getBoundingClientRect().width||420)),xs=8,xe=W-8;
 const rec=M.record,recD=rec?.since?Math.max(1,Math.ceil((now-rec.since)/DAY)):0,hb=ui.sure==='history'||ui.said.history?0:M.history_bytes;/* asked to delete: the turns drawn as they would be, on the same ruler */
 const turnsNow=M.history_bytes===0||!s.history_keep_days?0:s.history_keep_days;
 const T=[['What sessions did',s.activity_capture?s.activity_keep_days:0,s.activity_capture?'shared as times, tools and files':'not recorded'],
  ['Turns you were in',hb===0||!s.history_keep_days?0:s.history_keep_days,hb===0?'nothing kept now':`${hb!=null?size(hb)+', ':''}this computer only`],
  ['The record of approvals',recD,rec?.since?`since ${D.day(rec.since)}, never trimmed`:'nothing asked yet']];
 const B=Math.max(30,Math.min(400,Math.ceil(Math.max(Math.min(turnsNow,400),...T.map(t=>Math.min(t[1],400)))*1.2/10)*10)),X=d=>xs+(B-Math.min(d,B))/B*(xe-xs);
 const svg=D.svg(W,200);svg.style.position='relative';keep.append(svg);keep.style.height='210px';
 T.forEach(([t,d,x],i)=>{const y=56+i*50,xd=X(d);
  svg.append(D.hair(xs,xe,y,null,{life:true}));if(d>0)svg.append(D.band(xd,xe,y,me,{w:5}));if(d>0&&d<B)svg.append(D.cut(xd-2,y,{half:9}));
  const kl=D.at(h('span',{cls:'kl'},h('b',{},t),' ',x),d>0?xd:null,y-30,d>0?{}:{right:keep.clientWidth-xe});keep.append(kl);
  if(kl.offsetLeft+kl.offsetWidth>W){kl.style.left='auto';kl.style.right=(keep.clientWidth-xe)+'px'}});
 D.axis(keep,[[xe,'Today','now en'],[X(B),D.day(now-B*DAY),'st'],[X(Math.round(B*.73)),D.day(now-Math.round(B*.73)*DAY),''],[X(Math.round(B/2)),D.day(now-Math.round(B/2)*DAY),'']],{y:0});
 svg.append(D.now(xe,20,190))}
/* How this computer reaches each other computer of the team now: directly, through the relay (down to it and back
   up), or not: offline (a ring), or no relay to go through (a short bar). In each person's colour. */
function netDraw(net){net.replaceChildren();const me=C.me(),R=HUD.state?.relay||{kind:'unset'},N=M.net||[];
 if(!N.length){net.style.height='0';return}
 const noRelay=R.kind==='unset'||R.kind==='none',W=Math.max(300,Math.min(620,net.getBoundingClientRect().width||420)),xn=W-(R.kind==='here'&&N.some(c=>c.online&&c.via==='relay')?250:210);
 /* through the relay on this computer: it comes straight here, but not directly (its own network does not reach this one) */
 const ORD={direct:0,here:1,relay:1,cut:2,off:3},L=N.map(c=>({...c,way:!c.online?'off':c.via==='relay'?(noRelay?'cut':R.kind==='here'?'here':'relay'):'direct'})).sort((a,b)=>ORD[a.way]-ORD[b.way]);
 const P=L.length>10?24:34,y0=20+(L.length-1)*P/2,yR=20+L.length*P,thru=L.some(c=>c.way==='relay'),Hn=20+L.length*P+(thru?46:0);
 net.style.height=(Hn+10)+'px';const svg=D.svg(W,Hn);svg.style.position='relative';net.append(svg);
 /* this computer's name stands under its dot and ends at it, so no way leaving the dot runs through it */
 const lab=h('span',{cls:'kl'},h('b',{},M.machine));net.append(lab);const lw=lab.offsetWidth,ox=Math.max(70,lw-4),xr=ox+(xn-ox)*.45;D.at(lab,ox+4-lw,y0+12);
 const cv=(x1,y1,x2,y2)=>D.curve(x1,y1,x2,y2,.55);
 L.forEach((c,i)=>{const y=20+i*P;
  if(c.way==='off')svg.append(D.fibre(cv(ox,y0,xn-14,y),'var(--life)',1.25),D.ring(xn-8,y,c.person,{r:4}));
  else if(c.way==='direct'||c.way==='here')svg.append(D.fibre(cv(ox,y0,xn,y),D.col(c.person),2.4));
  else if(c.way==='cut')svg.append(D.fibre(cv(ox,y0,xn-18,y),'var(--life)',1.25),D.cut(xn-14,y,{half:8}));
  else svg.append(D.fibre(cv(ox,y0,xr,yR),D.col(c.person),2.4),D.fibre(cv(xr,yR,xn,y),D.col(c.person),2.4));
  net.append(D.at(h('span',{cls:'kl'},h('b',{},c.machine),' ',c.way==='off'?'offline':c.way==='cut'?'cannot connect':(c.way==='relay'?'through the relay':c.way==='here'?'through this computer\u2019s relay':'directly')+D.ms(c,readAt)),xn+12,y-9))});
 if(thru){svg.append(D.ring(xr,yR,null,{r:6,col:'var(--mid)'}));const host=R.kind==='own'?(R.computer?R.computer.machine:String(R.url||'').replace(/^https?:\/\//,'').replace(/\/+$/,'')):'';
  /* as wide as the address needs (a mono letter is about 9 px), centred under the relay's ring */
  const hw=Math.max(140,host.length*9+8);if(host)net.append(D.at(h('span',{cls:'kl c'},h('span',{cls:'mono'},host)),xr-hw/2,yR+10,{w:hw}))}
 svg.append(D.pin(ox,y0,me,{r:5}))}

/* The relay the team goes through, for the whole team: one of the team's computers, its own server, or none yet. Said
   in one sentence with the choice underlined; choosing another way opens the four ways, drawn as in the first
   minutes. Whose computer carries it is said when Huddle knows it; never "a server" when it may be someone's computer. */
const RELAY_OPT=t=>[['here','One of our computers',`Huddle on it carries traffic for ${C.poss(t)} computers, and only theirs. It must stay on, where everyone can reach it.`],
 ['own','Our own server','A relay set up once for everyone, in your cloud for example. You paste its address.'],
 ['vpn','We use a VPN, such as Tailscale','Computers on it reach each other directly. Every teammate has to be on it.'],
 ['none','None yet','Only computers on one network connect. A relay or a VPN can come later.']];
function relayBlock(){const me=C.me(),R=HUD.state?.relay||{kind:'unset'},team=HUD.state?.team?.name||M.team,b=h('div',{cls:'rl9b'});
 /* the window's code goes once the team's relay is no longer the one it was asked from: answered, and Huddle started again */
 /* the relay is moved with a passkey where no window opens here (docs/workspaces.md) */
 const NOR=NOWIN;
 const was=R.kind+' '+(R.url||'');if(ui.relayFrom!=null&&ui.relayFrom!==was){if(D.code('relay'))D.hide('relay');/* and the choice it was made in closes: the sentence says the new way */ui.relayEdit=false;ui.rel=null;ui.relayFrom=null}
 const pc=R.computer,host=String(R.url||'').replace(/^https?:\/\//,'').replace(/\/+$/,'');
 const now=R.kind==='here'?`this computer, ${M.machine}`:R.kind==='own'?(pc?(pc.person===me&&pc.machine===M.machine?`this computer, ${pc.machine}`:`${pc.machine}, ${pc.person===me?'your':pc.person+'\u2019s'} computer`):`our own server, ${host}`):R.kind==='none'?'none':null;
 const open=k=>{ui.relayEdit=true;ui.rel={kind:k,url:k==='own'&&R.kind==='own'?R.url||'':'',address:R.address||HUD.state?.relayAddress||'',test:null};C.redraw()};
 if(R.kind==='unset'){const cut=(M.net||[]).filter(c=>c.online&&c.via==='relay').map(c=>c.machine);
  b.append(D.waitWords(cut.length?`${team} has no relay yet, so ${C.list(cut)}, which cannot reach this computer directly, ${cut.length===1?'does':'do'} not connect now.`:`${team} has no relay yet. Computers that cannot reach this one directly do not connect now.`),
   h('p',{cls:'sent2'},`Choose how ${C.poss(team)} computers connect when they cannot reach each other directly. A relay sees which computers connect and when, never what they say. Huddle uses no public relay.`));
  b.append(NOR()?h('p',{cls:'nwn'},nwSay('Choosing one')):relayAsk(team,false));return b}
 if(ui.relayEdit){b.append(h('p',{cls:'sent2'},'Use another way for the whole team:'),relayAsk(team,true));return b}
 /* the way now; Change opens the four ways, drawn as in the first minutes, under the sentence */
 const val=R.kind==='none'?'no relay':now;
 const way=()=>h('b',{cls:'nwv'},val),change=NOR()?null:K9.act('pen','Change',()=>{ui.relayFocus=true;open(null)},{key:'pick:relay',label:`How computers connect: ${val}. Change`});
 b.append(sent(...(R.kind==='none'?['When two computers cannot reach each other directly, they do not connect: ',team,' has ',way(),'. This is for the whole team. ']:['When two computers cannot reach each other directly, they go through ',way(),'. This is for the whole team. ']),NOR()?needs('changing it'):null),h('div',{cls:'c9q'},change,R.kind==='own'&&!ui.relayTest?A9('run','Test it',()=>testNow(R.url)):null));
 if(ui.relayTest)b.append(testLine(ui.relayTest,true));
 if(R.kind==='here')b.append(D.say(`While ${M.machine} is off, computers of ${team} that cannot reach each other directly do not connect.`,'m'));
 return b}
/* the result of a test, beside a short mark: inked to a dot where the relay answered, a grey stub with a bar where not */
const okMark=ok=>{const s=D.svg(34,14);s.classList.add('ra9m');if(ok)s.append(D.fibre('M2 7H26',D.col(C.me()),3),D.pin(28,7,C.me(),{r:4}));else s.append(D.fibre('M2 7H20','var(--life)',1.5),D.cut(22,7,{half:6}));return s};
function testLine(x,current){const host=String(x.url||'').replace(/^https?:\/\//,'').replace(/\/+$/,'');
 /* on its way: this computer's strand stops short of the relay until it answers */
 if(x.going){const s=D.svg(34,14),col=D.col(C.me());s.classList.add('ra9m');s.append(D.fibre('M2 7H22','var(--bar)',1.5),D.fibre('M2 7H14',col,3),D.light('M2 7H14',3,{col,after:500,age:performance.now()-x.going}),D.ring(28,7,'var(--bar)',4));return h('p',{cls:'ra9r',role:'status'},s,h('span',{},`Asking ${host}.`))}
 const thru=(M.net||[]).filter(c=>c.online&&c.via==='relay').map(c=>c.machine);
 /* each way a test fails, told apart by Huddle (relay_test_why in computer.rs): what it means and what to do, never the raw error */
 const SAID=!x.ok&&{cert:[`${host} answered, with a certificate this computer does not trust.`,'If it is your company\u2019s own certificate, install the company\u2019s certificate authority on this computer; otherwise give the relay a certificate from a public authority.'],
  tls:[`${host} answered, but not over https.`,'If the relay runs without TLS, write http:// before its address. If it has TLS, check the port.'],
  'not-relay':[`Something answered at ${host}, and it is not a Huddle relay.`,'Check the port, and that the relay runs there.'],
  address:['That is not an address.','A relay\u2019s address looks like relay.example.org, or http://10.0.0.5:3340 on your own network.'],
  name:[`No computer answers to the name ${host.replace(/[:/].*$/,'')}.`,'Check the spelling. On a VPN, this computer needs to be connected to it.'],
  nothing:[`Nothing answered at ${host}.`,'Check that the server runs, the port, and that its firewall lets this computer in.'],
  slow:[`${host} did not answer in time.`,'A firewall may drop what it does not let in. Check that it lets this computer in on that port.']}[x.why];
 if(!x.ok&&x.serves===false)return h('p',{cls:'ra9r',role:'status'},okMark(false),h('span',{},h('b',{},`${host} answered, and does not serve ${HUD.state?.team?.name||M.team||'the team'} yet.`),' Whoever runs it adds the team\u2019s key; Keys for a relay server has the line.'));
 if(!x.ok)return h('p',{cls:'ra9r',role:'status'},okMark(false),h('span',{},h('b',{},SAID?SAID[0]:`${host} did not answer.`),' ',SAID?SAID[1]:x.said||''));
 const rest=String(x.said||'').replace(/^Reached [^.]*\.\s*/,'');
 return h('p',{cls:'ra9r',role:'status'},okMark(true),h('span',{},h('b',{},`This computer reached ${host}${x.ms?` in ${x.ms} ms`:''}${current&&thru.length?',':'.'}`),current&&thru.length?` and ${C.list(thru)} through it.`:'',rest&&!(current&&thru.length)?' '+rest:''))}
async function testNow(url){ui.relayTest={going:performance.now(),url};C.redraw();try{const x=await API.relayTest(String(url||'').trim());ui.relayTest={...x,url}}catch(e){ui.relayTest={ok:false,url,said:e.why==='missing'?'This Huddle cannot test a relay yet.':e.message}}C.redraw()}
/* the four ways, each a hair from one point; the chosen one inked, its one follow-up under them */
const bare=u=>String(u||'').trim().replace(/^[a-z]+:\/\//i,'').replace(/\/+$/,'').toLowerCase();
async function relayAfter(want){ui.relaySaid=null;C.say('Huddle on this computer was started again, and its window closed with it.');
 for(let i=0;i<10;i++){await new Promise(f=>setTimeout(f,1500));let st=null;try{st=await API.state()}catch(e){}if(!st)continue;HUD.state=st;const R=st.relay||{},team=st.team?.name||'The team';
  const done=want.kind==='own'?R.kind==='own'&&bare(R.url)===bare(want.url):want.kind==='here'?R.kind==='here':R.kind==='none'||R.kind==='unset';
  if(done){ui.relayEdit=false;ui.rel=null;C.say(`The window was answered before Huddle started again: ${team} uses ${want.kind==='own'?bare(want.url):want.kind==='here'?'this computer':'no relay'} now.`)}
  else ui.relaySaid='Huddle on this computer was started again, and its window closed with it. Nothing was changed: use it again to open a new window.';
  load(false);return}}
function relayAsk(team,cancel){const r=ui.rel||(ui.rel={kind:null,url:'',address:HUD.state?.relayAddress||'',test:null}),narrow=D.width()<720,Lx=narrow?40:64,P=narrow?118:84,col=D.col(C.me());
 if(ui.relayFocus){ui.relayFocus=false;requestAnimationFrame(()=>C.$('#comp .cra9 .opt')?.focus())}
 const box=h('div',{cls:'ra9 cra9'});box.style.height=(4*P-14)+'px';const svg=D.svg(Lx,4*P);svg.style.overflow='visible';box.style.marginTop='22px';box.append(svg);let over=null;/* the chosen way lies over the stem the others share */
 const ys=[0,1,2,3].map(i=>i*P+14),y9=-10,noRelay=HUD.state?.relay?.kind==='none';
 RELAY_OPT(team).forEach(([key,t,x],i)=>{const on=r.kind===key,p=D.fibre(D.limb(5,y9,ys[i],Lx-12),on?col:'var(--bar)',on?3:1.5);if(on)over=p;else svg.append(p);
  const bt=D.at(h('button',{cls:'opt'+(r.kind&&!on?' off':''),'aria-pressed':String(on),on:()=>{r.kind=key;r.test=null;C.redraw()}},h('b',{},t),h('span',{},x)),Lx,ys[i]-14);
  bt.onmouseenter=bt.onfocus=()=>{if(!on){p.style.stroke=col;p.style.strokeWidth=3}};bt.onmouseleave=bt.onblur=()=>{if(!on){p.style.stroke='var(--bar)';p.style.strokeWidth=1.5}};box.append(bt)});
 if(over)svg.append(over);svg.append(D.pin(5,y9,C.me(),{r:4}));
 const f=h('div',{cls:'ra9f'});f.style.marginLeft=Lx+'px';const cd=D.code('relay');
 if(r.kind==='here')f.append(h('p',{cls:'sent2'},'Run it on ',h('b',{},`${M.machine}, this computer`),'. Teammates reach it at ',D.field('sm ra9in','The address teammates reach it at',{value:r.address,input:v=>{r.address=v;if(ui.relaySaid){ui.relaySaid=null;C.redraw()}}}),`, TCP port ${HUD.state?.relay?.kind==='here'&&HUD.state.relay.port||HUD.state?.relayPort||3340}.`),
  D.say(`Only ${C.poss(team)} computers are let in. While it sleeps, computers that need it cannot connect.`,'m'));
 if(r.kind==='own'){const test=async()=>{r.test='going';r.res={going:performance.now(),url:r.url.trim()};C.redraw();try{const x=await API.relayTest(r.url.trim());r.test=x.ok?'ok':'bad';r.res={...x,url:r.url.trim()}}catch(e){r.test='bad';r.res={ok:false,url:r.url.trim(),said:e.why==='missing'?'This Huddle cannot test a relay yet.':e.message}}C.redraw()};
  f.append(h('p',{cls:'sent2','data-k':'c9-relay-at'},'Its address: ',D.field('sm ra9in','The relay\u2019s address',{value:r.url,placeholder:'relay.example.org',input:v=>{r.url=v;/* a result, or a refusal, said of the address before goes with it */if(r.test||ui.relaySaid){r.test=null;r.res=null;ui.relaySaid=null;C.redraw()}},enter:test}),' ',r.test?null:D.btn('Test it',test,'k o s')));
  if(r.test)f.append(testLine(r.res,false));if(r.test==='bad')f.append(D.row(D.btn('Test again',test,'k o s')))}
 const V=r.kind==='vpn'?HUD.vpnSays(team,okMark,()=>load(false)):null;if(V)f.append(V.found);
 /* a team without a relay connects directly already: over a VPN, or on one network, there is nothing to change */
 if(noRelay&&(r.kind==='vpn'||r.kind==='none'))f.append(D.done(`${team} has no relay now, so there is nothing to change.`));
 else if(r.kind==='none')f.append(D.say('Computers that cannot reach each other directly do not connect, and the Team page says which.','m'));
 const ok=r.kind&&!(r.kind==='own'&&r.test!=='ok')&&!(r.kind==='here'&&!r.address.trim())&&!(noRelay&&(r.kind==='vpn'||r.kind==='none'));
 const target=r.kind==='here'?M.machine:r.kind==='own'?String(r.url||'').trim().replace(/^https?:\/\//,'').replace(/\/+$/,''):null;
 if(cd)f.append(D.wcode(cd.code,target?`Every computer in ${team} will go through ${target} when it cannot reach another directly.${r.kind==='here'||/^(https?:\/\/)?(10|127|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(target||'')?' First every teammate\u2019s computer that is online tries to reach it; if one cannot, nothing changes.':''} Huddle starts again to use it.`:r.kind==='vpn'?`${team} will use no relay: its computers connect directly, over your VPN. Huddle starts again.`:`Computers of ${team} that cannot reach each other directly will not connect. Huddle starts again.`,()=>D.hide('relay')));
 else if(r.kind||cancel)f.append(D.row(ok?D.win(D.btn('Use it',async()=>{const rel=r.kind==='own'?{kind:'own',url:r.url.trim()}:r.kind==='here'?{kind:'here',address:r.address.trim()}:{kind:'none'};ui.relayFrom=(HUD.state?.relay?.kind||'unset')+' '+(HUD.state?.relay?.url||'');ui.relaySaid=null;const x=await D.ask('relay',API.relay(rel));if(x.ok&&!x.confirm){ui.relayEdit=false;ui.rel=null}else if(!x.ok)ui.relaySaid=winSaid(x.error);C.redraw()},'k s'),r.kind!=='here'):null,V?.look,cancel?A9('x','Cancel',()=>{ui.relayEdit=false;ui.rel=null;ui.relaySaid=null;C.redraw()}):null));
 if(V&&!cd)f.append(V.note);
 if(!cd&&ui.relaySaid)f.append(h('p',{cls:'say m c9no',role:'status'},ui.relaySaid));
 return h('div',{},box,f)}

/* the signed record of approvals on this computer: the whole record drawn as one thread that swells with each day's
   requests, the days shown below inked; each request a line from the agent that asked, in its person's colour, to
   how it ended; a copy to save and check */
const RANGE={'today and yesterday':2,'this week':7,'everything':0};
const midnightBack=n=>{const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-(n-1));return d.getTime()};
/* this computer's key, in groups that read aloud */
const keyW=k=>/^[0-9a-f]{8,}$/i.test(k||'')?k.toUpperCase().match(new RegExp(`.{1,${[4,5,3].find(q=>k.length%q===0)||4}}`,'g')).join(' '):k;
let recN=0;async function readRec(){const i=++recN,n=RANGE[ui.range];let r;try{r=await API.approvalsSince(n?midnightBack(n):0)||{missing:true}}catch(e){r={error:e.message}}if(i!==recN)return;const same=JSON.stringify(r)===JSON.stringify(Rec);Rec=r;if(!same&&ui.open==='record')C.redraw()}
function record(){const sec=h('section',{cls:'c9rec recs9'},h('h2',{cls:'h9b'},'The record of approvals'));
 if(ui.open==='record-check')return check(sec);
 if(Rec===null)readRec();
 if(!Rec){sec.append(D.say('Reading.','m'));return sec}
 if(Rec.error)sec.append(D.bad(Rec.error));
 else if(Rec.missing)sec.append(h('p',{cls:'sent2'},'This Huddle does not show the rows on this page yet: save a copy to keep or send it.'));
 else if(!Rec.count)sec.append(h('p',{cls:'sent2 rec9s'},'Nothing asked yet.'));
 else{/* a range is offered only where it shows less than everything: a record begun today is never "today and yesterday" */
  const keys=Object.keys(RANGE).filter(k=>k==='everything'||midnightBack(RANGE[k])>Rec.since),cap=k=>k.replace(/^./,c=>c.toUpperCase());
  if(!keys.includes(ui.range)&&ui.range!=='everything')ui.range='everything';
  sec.append(h('p',{cls:'sent2 rec9s'},`${C.plural(Rec.count,'request')} since ${D.today(Rec.since)?'Huddle began here today at '+C.hm(Rec.since):D.day(Rec.since)+', when Huddle began here'}.`));
  if(keys.length>1)sec.append(HUD.kit.one({key:'rec9:range',label:'Showing',opts:keys.map(k=>[k,cap(k)]),at:ui.range,set:v=>{ui.range=v;readRec();C.redraw()}}));
  /* the days drawn, where there is more than one */
  if(Rec.hours?.length&&!D.today(Rec.since)){const strip=h('div',{cls:'rec-strip'});sec.append(strip);LAY.push(()=>recStrip(strip))}
  if(!Rec.rows.length)sec.append(D.say('Nothing asked in this time.','m'));
  const byDay=new Map();for(const e of[...Rec.rows].sort((a,b)=>b.at-a.at)){const k=D.today(e.at)?'Today':C.dayWord(e.at).replace(/^./,c=>c.toUpperCase());if(!byDay.has(k))byDay.set(k,[]);byDay.get(k).push(e)}
  for(const[d,es]of byDay){sec.append(h('h3',{cls:'h9 rec9d'},d));const ul=h('ul',{cls:'rec9'});sec.append(ul);for(const e of es)ul.append(recRow(e))}
  if(Rec.cut)sec.append(D.say('Only the latest requests are shown here; a saved copy has all of them.','m'))}
 sec.append(h('div',{cls:'row9 rec9b'},A9('save','Save a copy',()=>exportRec(false)),A9('save','Save a copy without commands and paths',()=>exportRec(true)),A9('pass','Check a copy someone sent you',()=>{ui.open='record-check';ui.check=null;ui.scrollTo=true;C.redraw()})),ui.said.export?D.done(ui.said.export):null);
 /* what the record is, last: read once */
 const L9=HUD.screens.day?.settingsLinks?.()||[];
 sec.append(h('p',{cls:'say m rec9f'},'Every request a project\u2019s rule made wait for an approver, asked or answered on this computer. What you allow on your own page is not in it.',...(L9.length?[' The rules: ',...L9,'.']:[]),...(M?.key?[' Signed with this computer\u2019s key, ',h('span',{cls:'mono'},keyW(M.key)),'.']:[])));
 return sec}
/* one request: when, the line from who asked to how it ended (a dot in the colour of who said yes, a bar where someone
   refused, an open ring where no one answered), who asked and what, and the answer in words */
function recRow(e){const me=C.me(),you=p=>p===me?'you':p,st=D.svg(60,22);st.style.position='static';
 st.append(D.fibre('M3 11H40',D.col(e.person),2.4));
 if(e.answer==='allowed')st.append(D.pin(47,11,e.by||e.person,{r:5}));else if(e.answer==="refused")st.append(D.cut(43,11,{half:8}));else st.append(D.ring(47,11,null,{r:4.5,col:'var(--mid)'}));
 const ag=C.agentName(e.agent,1),who=e.person===me?`Your ${ag}`:`${e.person}\u2019s ${ag}`;
 const q=s=>s?` \u201c${String(s).replace(/[.\s]*$/,'.')}\u201d`:'';
 const ans=e.answer==null?(e.asked_here||(C.view()?.waiting||[]).some(w=>w.kind==='approval'&&w.session===e.session)?'Waits for an answer':'Not answered here'):/* (its wait is over: whoever asked keeps what came of it) */e.answer==='allowed'?`Yes, from ${you(e.by)}`:e.answer==='refused'?`Refused${e.by?' by '+you(e.by):''}${e.note?':'+q(e.note):''}`:
  e.answer==='timeout'?'No answer in time: refused':e.answer==='no-approver'?'No one could answer: refused':e.answer==='busy'?'Refused: too many were waiting':e.answer==='withdrawn'?'Withdrawn':e.answer;
 return h('li',{},h('span',{cls:'t'},C.hm(e.at)),st,h('div',{},h('span',{},who+(e.where?' in '+e.where:'')),e.summary!=null?h('code',{cls:'mono rec9w'},e.whole||e.summary):h('span',{cls:'nt'},'Without the command: this copy left it out.')),h('span',{cls:/refused|Refused/.test(ans)?'a no':'a'},ans))}
/* the whole record since its first request: a thread that swells with each day's requests; the days shown are inked */
function recStrip(strip){strip.replaceChildren();const me=C.me(),HR=36e5,
 /* a record begun today (Huddle came to this computer today) is drawn over today's hours, from when it began to now:
    never an axis of days before Huddle was here; an older one over its days, two weeks at least */
 begun=Rec.since??(isFinite(BORN)?BORN:null),hourly=!!begun&&begun>=midnightBack(1),U=hourly&&Date.now()-begun<3*HR?6e5:HR/* (ten minutes while it is younger than three hours) */,DAY=hourly?U:864e5,t0=hourly?Math.floor(Date.now()/U)*U:midnightBack(1),
 first=new Date(hourly?Math.min(Math.floor(begun/U)*U,t0-U):Rec.count?Math.min(Rec.since,midnightBack(14)):midnightBack(50));if(!hourly)first.setHours(0,0,0,0);
 const N=Math.max(1,Math.round((t0-first.getTime())/DAY)+1),B=Math.max(N-1,hourly?1:13),cnt=new Array(N).fill(0);
 for(const[at,n]of Rec.hours||[]){const d=new Date(hourly?Math.floor(at/U)*U:at);if(hourly);else d.setHours(0,0,0,0);const i=N-1-Math.round((t0-d.getTime())/DAY);if(i>=0&&i<N)cnt[i]+=n}
 const W=Math.min(980,strip.getBoundingClientRect().width||900),X=d=>6+(d+B-(N-1))/B*(W-12),y=34,big=Math.max(...cnt),k=big>6?6/big:1;
 const pts=[];for(let x=X(0);x<=W-6;x+=1.5){const d=(x-6)/(W-12)*B-(B-(N-1));let w=1.25;cnt.forEach((n,i)=>{if(n)w=Math.max(w,1.25+n*k*1.5*Math.exp(-(((d-i)*1.5)**2)))});pts.push({x,y,w})}
 const n=hourly?null:RANGE[ui.range],cut=n?X(N-n-.5):-1,svg=D.svg(W,56);svg.style.position='relative';strip.append(svg);
 const a=pts.filter(q=>q.x<cut),b=pts.filter(q=>q.x>=cut);if(a.length>1)svg.append(D.ribbon(a,null,{col:'var(--bar)'}));if(b.length>1)svg.append(D.ribbon(b,me));
 const lab=t=>hourly?C.hm(t):D.day(t),step=Math.max(1,Math.round(B/3.6)),L=[[X(0),lab(first.getTime()),'st']];for(let d=step;d<N-1;d+=step)if(W-X(d)>110&&X(d)-X(0)>90)L.push([X(d),lab(first.getTime()+d*DAY),'']);L.push([X(N-1),hourly?'Now':'Today','en now']);
 D.axis(strip,L,{y:0})}
async function exportRec(redact){try{const b=await API.approvalsExport(redact);saveFile(`huddle-approvals-${M.machine}${redact?'-without-commands':''}.json`,JSON.stringify(b,null,1),'application/json');said('export','Saved to your downloads.')}catch(e){said('export',e.message)}}
/* What the check of a copy found, in a person's words: each finding of the verifier (approval.rs, its check and detail)
   as a title and a line, the same finding on many rows one row of the list. A finding not known here keeps its words,
   made into a sentence. */
const FIND={
 bundle:()=>['Huddle cannot read it','It is not a record of approvals this Huddle reads.'],
 seal:n=>[n>1?`${C.plural(n,'row')} are not sealed by the computer that wrote them`:'A row is not sealed by the computer that wrote it',n>1?'They were changed after they were written.':'It was changed after it was written.'],
 chain:(n,d)=>{const k=+(/^(\d+) missing/.exec(d)||[])[1];return k>0?[k>1?`${C.plural(k,'row')} are missing`:'A row is missing',k>1?'The rows around them are there; they are not.':'The rows before and after it are there; it is not.']:['Rows are out of order','A row does not follow the one before it.']},
 hash:n=>[n>1?`${C.plural(n,'row')} were changed`:'A row was changed',n>1?'They no longer match what was signed.':'It no longer matches what was signed.'],
 body:()=>['A row is not as Huddle writes it','Something was put into the record by hand.'],
 head:(n,d,bad)=>!bad?['Its end could not be checked','The computer that saved it was in no team then, so nothing signs where it ends.']:/cut or added/.test(d)?['Rows were cut from its end, or added',(m=>m?`It was saved ending at row ${m[1]}; it now ends at row ${m[2]}.`:'It does not end where it was saved.')(/names row (\d+), but the last row is (\d+)/.exec(d))]:['Its end is not signed','Rows could have been cut from its end.'],
 clock:()=>['It says it was saved later than now','Its date is later than this computer\u2019s clock allows: one of the two clocks is wrong.'],
 request:(n,d)=>[n>1?`${C.plural(n,'request')} do not check out`:'A request does not check out',/signature does not match/.test(d)?(n>1?'Their signatures do not match.':'Its signature does not match.'):/origin/.test(d)?(n>1?'They were not asked on the computer whose record this is.':'It was not asked on the computer whose record this is.'):/columns/.test(d)?(n>1?'The rows do not name the requests they hold.':'The row does not name the request it holds.'):sentence(d)],
 policy:(n,d)=>/outside/.test(d)?['A rule was changed outside Huddle','A request was judged under rules that no earlier row holds.']:['A rule was changed','A row of the rules does not match the rules it names.'],
 'policy cleared':(n,d)=>['Rules were cleared for a while',(m=>m?`Nothing they cover waited for an answer, from row ${m[1]} to row ${m[2]}.`:'Nothing they cover waited for an answer meanwhile.')(/from row (\d+) to row (\d+)/.exec(d))],
 received:n=>[n>1?`${C.plural(n,'answer')} do not check out`:'An answer does not check out',n>1?'They are not the answers that were sent.':'It is not the answer that was sent.'],
 'single use':(n,d)=>[/allowed answer/.test(d)?'A tool call was allowed twice':/guest turn/.test(d)?'A guest\u2019s prompt went in twice':/no earlier request/.test(d)?'An answer has no request before it':'A request has two answers',/no earlier request/.test(d)?'Its request is not in the record.':'Each may count only once.'],
 binding:(n,d,bad)=>bad?[n>1?`${C.plural(n,'answer')} do not match their requests`:'An answer does not match its request',/request column/.test(d)?(n>1?'They name other requests than their rows.':'It names another request than its row.'):sentence(d)]:/^text/.test(d)?[n>1?`${C.plural(n,'guest prompt')} came without their words`:'A guest\u2019s prompt came without its words',n>1?'Their signatures were checked, not the words themselves.':'Its signature was checked, not the words themselves.']:[n>1?`${C.plural(n,'request')} came without their commands`:'A request came without its command',n>1?'Their signatures were checked, not the commands themselves.':'Its signature was checked, not the command itself.'],
 'approver signature':n=>[n>1?`${C.plural(n,'answer')} are not signed by their approver`:'An answer is not signed by its approver',n>1?'They are not signed by the computers the rows name.':'It is not signed by the computer the row names.'],
 roster:(n,d)=>['Whoever answered is not shown to be in the team',/another team/.test(d)?'The proof in the row is of another team.':sentence(d)],
 grant:(n,d)=>['Whoever answered had no right to',sentence(d)],
 'team pin':()=>['It is a record of another team','The team it names is not the team this computer is in.'],
 'approver pin':()=>['An answer is signed by a key not known for its approver','It is in their name; another computer signed it.'],
 'guest pin':()=>['A guest\u2019s prompt is signed by a key not known for them','It is in their name; another computer signed it.'],
 'guest signature':()=>['A guest\u2019s prompt is not signed by their computer','It is not signed by the computer the row names.'],
 'guest turn':(n,d)=>['A guest\u2019s prompt does not check out',/another host/.test(d)?'It was for another person or computer than this record\u2019s.':/columns/.test(d)?'The row does not name the prompt it holds.':/unknown way/.test(d)?'It went in by a way Huddle does not know.':sentence(d)],
 driver:(n,d)=>['A guest\u2019s prompt went in while they were not driving',(m=>m?`The record does not show ${m[1]} driving then.`:sentence(d))(/^(.+?)'s prompt/.exec(d))],
 'ran changed':()=>['A command ran with other input than was allowed','What ran is not what was approved.'],
 'ran after deny':()=>['A command ran that was refused','It ran though the answer was no.'],
 ungated:(n,d,bad)=>{const tool=(/^an? (\S+) call/.exec(d)||[])[1]||'tool';return bad?[n>1?`${C.plural(n,'call')} ran without asking`:'A call ran without asking',`${n>1?tool+' calls':'A '+tool+' call'} the rules hold ran with no request: ${/gate was off/.test(d)?'the rules were off.':/pre-tool hook/.test(d)?'the agent did not ask (a mode that skips asking, or Huddle taken out of it).':sentence(d.replace(/^.*?: /,'')).replace(/^./,c=>c.toLowerCase())}`]:['A call ran while its rule was cleared',`A ${tool} call ran that its rule held before.`]},
 'gate off':(n,d)=>['The rules were off for a while',(m=>m?(m[2]?`From row ${m[1]} to row ${m[2]}.`:`From row ${m[1]} to the end of the record.`):sentence(d))(/from row (\d+) to (?:row (\d+)|the end)/.exec(d))],
 settings:(n,d)=>['An agent\u2019s settings let calls past the rules',(m=>m?`${m[1]}: ${/disableAllHooks/.test(m[2])?'its hooks were turned off.':/missing/.test(m[2])?'Huddle\u2019s entry was not there.':/does not block/.test(m[2])?'Huddle\u2019s entry did not hold calls when it failed.':/changed/.test(m[2])?'Huddle\u2019s entry was changed by hand.':sentence(m[2]).replace(/^./,c=>c.toLowerCase())}`:sentence(d))(/^([^:]+): (.*)$/.exec(d))],
 heartbeat:(n,d)=>['Huddle was not running for a while, or rows were cut',(m=>m?`No row for ${C.plural(+m[1],'hour')}${/after this one/.test(d)?' before it was saved':''}, while rules were set.`:sentence(d))(/no row for (\d+) h/.exec(d))],
 team:(n,d)=>['Rows of another team',(m=>m?`${C.plural(+m[1],'row')} are of another team, so who answered them could not be checked here.`:sentence(d))(/^(\d+) rows/.exec(d))],
 identity:(n,d)=>['Who answered is known from the record alone',(m=>m?`Only the record\u2019s own proof says the computer that answered is ${m[1]}\u2019s.`:sentence(d))(/ is ([^:]+?)'s:/.exec(d))]};
function found(list,bad){const ch=list.filter(c=>c.check==='chain');
 /* a row taken out breaks the chain twice (its number, and the next row's link back): one row of the list, saying how many are gone */
 if(ch.length)list=[{check:'chain',detail:`${ch.reduce((k,c)=>{const m=/row (\d+) follows row (\d+)/.exec(c.detail);return k+(m?Math.max(0,m[1]-m[2]-1):0)},0)} missing`},...list.filter(c=>c.check!=='chain')];
 const rows=new Map(),said=(c,n)=>{const f=FIND[c.check];return f?f(n,String(c.detail||''),bad):[cap(c.check),sentence(c.detail)]};
 for(const c of list){const k=c.check+'\u0000'+said(c,1)[0];(rows.get(k)||rows.set(k,[]).get(k)).push(c)}
 return[...rows.values()].map(cs=>{const ls=[...new Set(cs.map(c=>said(c,cs.length)[1]))];
  return[said(cs[0],cs.length)[0],ls.slice(0,2).join(' ')+(ls.length>2?` And ${ls.length-2} more like it.`:'')]})}
/* a copy someone sent, checked here: whether its chain is whole, every signature good, and it is of this team */
function check(sec){sec.append(h('h3',{cls:'h9 rec9d'},'Check a copy someone sent you'));
 const f=h('input',{type:'file',accept:'.json,application/json',id:'rec9f','aria-label':'A record of approvals',cls:'file9'});
 f.onchange=()=>{const x=f.files[0];if(!x)return;if(x.size>8e6){ui.check={name:x.name,error:'That file is larger than any record Huddle writes.'};C.redraw();return}const r=new FileReader();r.onload=async()=>{let copy;try{copy=JSON.parse(String(r.result))}catch(e){ui.check={name:x.name,error:'That file is not a record of approvals: it is not JSON.'};C.redraw();return}
  if(!copy||copy.kind!=='huddle-approval-record'||!Array.isArray(copy.rows)){ui.check={name:x.name,error:'That file is not a record of approvals. Ask for the file their Huddle saved with \u201cSave a copy\u201d.'};C.redraw();return}
  const at=copy.rows.map(r=>r&&r.at).filter(Boolean);ui.check={name:x.name,checking:true};C.redraw();
  try{ui.check={name:x.name,lo:at.length?Math.min(...at):null,hi:at.length?Math.max(...at):null,...await API.approvalsCheck(copy)}}catch(e){ui.check={name:x.name,error:e.message}}C.redraw()};r.readAsText(x)};
 sec.append(h('p',{cls:'sent2'},ui.check?[h('span',{cls:'mono'},ui.check.name),' ']:null,h('label',{for:'rec9f',cls:'lnk'},ui.check?'Choose another file':'Choose the file'),f));
 const X=ui.check,R=X?.report,li=(b,t,no)=>h('li',{cls:no==null?'':no?'no':'un'},h('i',{'aria-hidden':'true'}),h('div',{},h('b',{},b),h('span',{},t)));
 if(X?.checking)sec.append(D.say('Checking.','m'));
 else if(X?.error)sec.append(D.bad(X.error));
 else if(R){/* (a record may hold only answers given here to other computers' requests: its rows are counted then) */const own=R.counts?.requests||0,n=own||+R.rows||0,span=X.lo==null?'':D.day(X.lo)===D.day(X.hi)?`, on ${D.day(X.lo)}`:`, ${D.day(X.lo)} to ${D.day(X.hi)}`;
  const known=new Set([M.machine,...(M.net||[]).map(c=>c.machine)]),sg=X.signers||[],team=HUD.state?.team?.name||M.team;
  const fails=R.failures||[],warns=R.warnings||[],teamBad=fails.some(c=>c.check==='team'||c.check==='team pin');
  /* a copy with no requests: nothing to check, and no date or signature to name */
  if(R.ok&&!n){sec.append(h('p',{cls:'sent2 did9'},'The copy holds no requests yet.'),h('p',{cls:'sent2 m'},'Nothing in it to sign or to check.',X.held_to_this_team&&!teamBad?` It names ${team}, the team this computer is in.`:''))}
  const ul=h('ul',{cls:'hl9'});
  if(n||!R.ok){sec.append(h('p',{cls:'sent2 did9'},R.ok?'It checks out.':'It does not check out.'),ul)}
  if(R.ok&&n){ul.append(li('The chain is whole',`${own?C.plural(n,'request'):n===1?'1 entry':n+' entries'}${span}. None is missing or changed.${X.commands_left_out?' Its commands were left out by whoever saved it; the rest is whole.':''}`),
    li('Every signature is good',sg.length?`Answers are signed by ${C.list(sg)}${sg.every(x=>known.has(x))?`, keys this computer knows${sg.every(x=>x===M.machine||(M.net||[]).find(c=>c.machine===x)?.compared===true)?' and compared':''}`:''}.`:'Every row is signed by the computer that wrote it.'));
   if(X.held_to_this_team&&!teamBad)ul.append(li(`It is a record of ${team}`,'The team it names is the team this computer is in.'))}
  /* a copy saved without its commands: said once, by the chain row when it checks out, else by a row of its own; the
     verifier's note on each such row is not said again */
  const out=c=>X.commands_left_out&&c.check==='binding'&&/not in the bundle/.test(c.detail);
  for(const[t,l]of found(fails,true))ul.append(li(t,l,1));for(const[t,l]of found(warns.filter(c=>!out(c)),false))ul.append(li(t,l,0));
  if(!R.ok&&warns.some(out))ul.append(li('Its commands were left out','By whoever saved it. Each request was checked by its signature, not against its command.',0));
  if(X.held_to_this_team===false)sec.append(D.say('This computer is in no team, so who signed was not held to one: its signatures were checked, not who signed them.','m'))}
 sec.append(D.say('The check runs on this computer. Nothing is sent.','m rec9n'),h('div',{cls:'row9'},A9('back','Back to the record',()=>{ui.open='record';ui.check=null;C.redraw()})));return sec}

/* Leaving restarts Huddle. Huddle refuses when no teammate is online to hear it, or when the restart would end live
   sessions: the page says which, and leaving anyway is one more press. */
async function leave(anyway){const ended=alone9(),team=HUD.state?.team?.name,mine=(HUD.state?.mine||[]).filter(m=>m!==M.machine);const r=await D.ask('leave',API.leaveTeam(!!anyway,!!anyway));if(!r.ok){ui.leaveErr=r.error;C.redraw();return}ui.sure=null;ui.leaveErr=null;
 if(HUD.state)HUD.state={...HUD.state,team:null};HUD.nav.place('start',{left:{team,others:mine,ended}})}
async function uninstall(){const r=await D.ask('remove',API.uninstall());if(!r.ok)return;ui.sure=null;/* (never the installer's own lines; an agent it could not come out of is named) */const no=/^(.+): skipped \((.*)\)$/m.exec(r.said||'');ui.gone=(no?`Huddle did not come out of ${no[1]}: ${no[2]}. It`:'Huddle came out of your agents and')+' no longer starts when you log in. You can close this page.';C.redraw()}
}
