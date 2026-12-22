'use strict';
/* This computer: one screen at 1440x900 with nothing open. The agents feeding this computer's strand (each line is
   that agent's last 14 days here, from the activity log), the settings people change, health in one line, and the
   rare things behind "Less often". Settings are sentences with the changeable words underlined. */
{
const C=HUD.core,D=HUD.draw,API=HUD.api,{h}=C;
const S={};HUD.screens.computer=S;
let M=null,Doc=null,Rec=null,err=null,loading=null;
const ui={open:null,saved:null,connecting:null,sure:null,folders:false,folderTyped:'',folderPick:null,relayTyped:'',reach:'',said:{},check:null,range:'today and yesterday',licence:null,gone:false};
async function load(){if(loading)return loading;loading=(async()=>{try{M=await API.computer();err=null}catch(e){err=e.message}try{Doc=await API.doctor()}catch(e){Doc=null}loading=null;C.redraw()})();return loading}
S.open=o=>{ui.open=o.open||null;ui.sure=null;load()};
S.refresh=()=>load();
S.head=()=>{const t=HUD.state?.team;C.$('#where').before(h('nav',{id:'plist','aria-label':'Team'},h('button',{'aria-pressed':'false',on:()=>HUD.nav.place('team')},h('b',{},t?.name||'Team'),h('span',{},'This computer'))))};
S.confirmed=(where,s)=>{if(where.startsWith('set:')&&s.state==='confirmed')ui.saved=where.slice(4);if(where.startsWith('agent:'))ui.connecting=null;if(where==='fix')Doc=null;load()};
const said=(k,t)=>{ui.said[k]=t;C.redraw()};
async function set(key,value){const r=await D.ask('set:'+key,API.setting(key,value));if(r.ok&&!r.confirm&&!r.restart){ui.saved=key;await load()}else C.redraw()}
const saved=k=>ui.saved===k?h('span',{cls:'did9 blk',role:'status'},'Saved.'):null;
const code=(k,what)=>{const cd=D.code('set:'+k);return cd?D.wcode(cd.code,what,()=>D.hide('set:'+k)):null};
const sent=(...b)=>h('p',{cls:'sent2'},...b);

S.draw=()=>{if(ui.gone){D.mount(h('section',{id:'comp'},h('h1',{cls:'lede c'},'Huddle is off this computer.'),h('p',{cls:'lead9'},ui.gone)));return}
 if(!M){D.mount(h('section',{id:'comp'},h('p',{cls:'lead9'},err||'Reading this computer\u2026')));if(!err&&!loading)load();return}
 const s=M.settings,team=HUD.state?.team?.name||M.team,me=C.me(),os=M.os;
 const sec=h('section',{id:'comp'});
 sec.append(h('h1',{cls:'lede c'},M.machine),h('p',{cls:'lead9'},`This computer${os==='mac'?', a Mac':os==='windows'?', a Windows computer':os==='linux'?', a Linux computer':''}, in ${team} as ${me}. Key `,h('span',{cls:'mono'},M.key),'. ',M.service?'Huddle starts in the background when you log in.':'Huddle does not start by itself when you log in.'));
 const grid=h('div',{cls:'cgrid'}),L=h('div',{cls:'c9l'}),R=h('div',{cls:'c9r'});grid.append(L,R);sec.append(grid);
 L.append(h('h2',{cls:'h9'},'Agents on this computer'),agents());
 /* the settings people change */
 R.append(h('h2',{cls:'h9'},'How Huddle behaves here'));
 const IN={accept:'delivered',hold:'held for you',refuse:'refused'},ex=Object.entries(s.inbound_people||{}).filter(([,v])=>v!==s.inbound);
 R.append(sent('Messages from teammates\u2019 agents to yours are ',D.pick(IN[s.inbound],Object.entries(IN),v=>set('inbound.default',v),'Messages from teammates\u2019 agents'),'.',ex.length?' '+ex.map(([n,v])=>`${n}\u2019s are ${IN[v]}.`).join(' '):'',saved('inbound.default')),code('inbound.default','Delivered means teammates\u2019 agents reach yours without asking you first.'));
 R.append(sent('Teammates see ',D.pick(s.share_paths?'the full path':'the last folder and the branch',[[false,'the last folder and the branch'],[true,'the full path']],v=>set('share_paths',v),'What teammates see'),' of where your sessions run.',saved('share_paths')),code('share_paths','The full path shows teammates in your projects every folder above your repositories.'));
 if(ui.folders)R.append(folders());
 else R.append(sent(s.folders_off.length?['Sessions in ',...s.folders_off.flatMap((f,i)=>[i?', ':'',h('span',{cls:'mono'},f)]),' stay off the network. ']:'Every folder\u2019s sessions can reach the network. ',D.lnk(s.folders_off.length?'Change':'Keep a folder off',()=>{ui.folders=true;C.redraw()})));
 R.append(sent('Access you give lasts at most ',D.num(s.grants_max_hours,'Longest access, in hours',v=>set('grants.max_hours',v),{min:1,max:24}),' hours.',saved('grants.max_hours')),code('grants.max_hours','Longer access lets teammates act in your sessions for longer.'));
 R.append(h('h2',{cls:'h9 mt4'},'Health'),health());
 const less=h('div',{cls:'less9'},h('h2',{cls:'h9'},'Less often'),h('p',{},D.lnk('Network, storage'+(os==='mac'?' and the menu bar':''),()=>toggle('more'),{'aria-expanded':String(ui.open==='more')}),D.lnk('The record of approvals',()=>toggle('record'),{'aria-expanded':String(/^record/.test(ui.open||''))}),D.lnk(`Leave ${team}`,()=>{ui.sure='leave';C.redraw()}),D.lnk('Take Huddle off this computer',()=>{ui.sure='remove';C.redraw()})));
 R.append(less);
 const mine=(HUD.state?.mine||[]).filter(m=>m!==M.machine);
 if(ui.sure==='leave'&&ui.leaveErr)less.append(h('div',{cls:'sure'},D.bad(ui.leaveErr),D.row(D.btn('Leave anyway',()=>leave(true)),D.lnk('Stay',()=>{ui.sure=null;ui.leaveErr=null;C.redraw()}))));
 else if(ui.sure==='leave')less.append(D.sure(`Leave ${team} on this computer?`,`Teammates stop seeing ${M.machine} and its sessions.${mine.length?` ${C.list(mine)} ${mine.length===1?'stays':'stay'} in ${team}.`:''} To come back here you need the link or four words.`,`Leave ${team}`,()=>leave(false),'Stay',()=>{ui.sure=null;C.redraw()}));
 if(ui.sure==='remove')less.append(D.sure('Take Huddle off this computer?',`Huddle comes out of ${C.list(M.agents.filter(a=>a.state!=='found'&&a.state!=='missing').map(a=>a.name))||'your agents'} and no longer starts when you log in. This page closes. Your team stays on this computer: set Huddle up again and it is back as it was.`,'Take Huddle off',uninstall,'Keep it',()=>{ui.sure=null;C.redraw()}));
 if(ui.open==='more')sec.append(more());
 if(/^record/.test(ui.open||''))sec.append(record());
 if(ui.open==='health')sec.append(healthAll());
 D.mount(sec);if(ui.scrollTo){const t=C.$('#p9 [data-scroll]');ui.scrollTo=false;if(t)t.scrollIntoView({block:'start'})}};
const toggle=k=>{ui.open=ui.open===k?null:k;ui.scrollTo=!!ui.open;if(k==='record')Rec=null;C.redraw()};

/* agents: each line is that agent's last 14 days on this computer; they feed this computer's strand */
function agents(){const narrow=D.narrow(),box=h('div',{cls:'agd'}),me='var(--p0)',A=M.agents.filter(a=>a.state!=='missing'),miss=M.agents.filter(a=>a.state==='missing');
 const Lw=Math.min(D.width()-(narrow?32:56),narrow?9e9:Math.max(420,(D.width()-56)*.55)),xs=narrow?0:150,xe=Lw-(narrow?40:96),lane=(xe-xs)/14;
 const svg=D.svg(Lw,10);box.append(svg);
 if(A.some(a=>a.state==='connected'))box.append(D.at(h('span',{cls:'tax first'},D.day(M.days_from)),xs,0),D.at(h('span',{cls:'tax now'},'Today'),xe,0));
 let y=narrow?58:40;const B=[],F=[],joins=[];
 for(const a of A){const yy=narrow?y+26:y,cd=D.code('agent:'+a.id),conn=ui.connecting===a.id||cd;
  box.append(D.at(h('div',{cls:'agn'},h('b',{cls:a.state==='found'?'off':''},a.name)),0,y-(narrow?28:13)));
  let txt=null,hgt=narrow?64:52;
  if(a.state==='connected'){const days=a.days||[],n=days.filter(Boolean).length;
   days.forEach((c,d)=>{if(c)B.push(D.fibre(`M${xs+d*lane+3} ${yy}H${xs+d*lane+3+Math.min(1,.35+c/8)*(lane-10)}`,me,6))});
   B.push(D.fibre(`M${xs} ${yy}H${xe}`,me,1.5,{op:.45}));joins.push(yy);
   txt=a.note||(n?`Sessions on ${n} of the last 14 days. Teammates in your projects see them.`:`Connected${a.connected_at?' at '+D.when(a.connected_at):''}. No session yet.`)}
  if(a.state==='unfinished'||conn){B.push(D.fibre(`M${xs} ${yy}H${xe-10}`,me,2.5,{dash:'1 8'}));F.push(D.ring(xe-4,yy,me,5));if(a.state==='unfinished')txt=a.note}
  if(txt){const tp=D.at(h('p',{cls:'agt'+(a.state==='unfinished'?' w':'')},txt),0,yy+(narrow?12:16),{w:narrow?Lw-10:xe});box.append(tp);hgt=(narrow?38:16)+(Math.ceil(txt.length*8.6/(narrow?Lw-10:xe))*22)+(narrow?52:22)}
  if(a.state==='found'&&!conn)box.append(D.at(h('div',{},D.btn('Connect',()=>{ui.connecting=a.id;C.redraw()},'k o s',{'aria-label':'Connect '+a.name})),narrow?null:xs,y-(narrow?32:17),narrow?{right:0}:{}));
  if(conn){const c=D.at(h('div',{cls:'agc'},h('ul',{cls:'chg'},(a.files||[]).map(f=>h('li',{},h('code',{cls:'mono'},f.path),h('span',{},f.what)))),a.note?D.say(a.note,'m'):null,
    cd?D.wcode(cd.code,`Once connected, teammates in your projects see ${a.name}\u2019s sessions and can write to them.`,()=>{D.hide('agent:'+a.id);ui.connecting=null}):D.row(D.btn(`Connect ${a.name}`,async()=>{const r=await D.ask('agent:'+a.id,API.connectAgents([a.id],M.service));if(r.ok&&!r.confirm){ui.connecting=null;load()}}),D.lnk('Not now',()=>{ui.connecting=null;C.redraw()}))),0,yy+16,{w:Math.min(narrow?Lw:xe,680)});
   box.append(c);hgt=Math.max(hgt,(narrow?38:16)+40*(a.files?.length||1)+150)}
  y+=hgt}
 const yB=y+8;B.push(D.fibre(`M${xs} ${yB}H${Lw-4}`,me,7));
 for(const yy of joins){const d=`M${xe} ${yy}C${xe+40} ${yy} ${Lw-70} ${yB} ${Lw-30} ${yB}`;B.push(D.halo(d,8,20),D.fibre(d,me,3))}
 box.append(D.at(h('div',{cls:'agn'},h('b',{},M.machine)),0,yB-13));
 const nf=D.at(h('p',{cls:'agt'},miss.length?`Not found here: ${miss.map(a=>a.name).join(', ')}.`:''),0,yB+20,{w:narrow?Lw:xe});box.append(nf);
 svg.setAttribute('height',yB+20);box.style.height=yB+20+Math.ceil((nf.textContent.length*8.4)/(narrow?Lw:xe))*22+30+'px';svg.append(...B,...F);return box}

/* folders kept off the network */
function folders(){const s=M.settings,b=h('div',{cls:'fold9'});
 b.append(h('p',{cls:'sent2'},s.folders_off.length?'Sessions in these folders stay off the network:':'No folder is kept off the network.'));
 for(const f of s.folders_off){const k='folder:'+f,cd=D.code('set:'+k);b.append(h('p',{cls:'fl'},h('span',{cls:'mono'},f),' ',cd?D.wcode(cd.code,`Sessions in ${f} would show to teammates in your projects again.`,()=>D.hide('set:'+k)):D.lnk('Put it back',async()=>{const r=await D.ask('set:'+k,API.folderOn(f));if(r.ok&&!r.confirm)load()},{'aria-label':`Put ${f} back on the network`})))}
 const seen=(M.folders_seen||[]).filter(f=>!s.folders_off.includes(f));
 b.append(h('p',{cls:'sent2 m9t'},'Keep another folder off.'+(seen.length?' Folders your sessions ran in:':'')));
 if(seen.length)b.append(h('div',{cls:'opts9 big',role:'group','aria-label':'Folders your sessions ran in'},seen.map(f=>h('button',{cls:'mono','aria-pressed':String(ui.folderPick===f),on:()=>{ui.folderPick=f;ui.folderTyped='';C.redraw()}},f))));
 b.append(D.field('sm mono mw','A folder\u2019s full path',{placeholder:'or type the folder\u2019s full path',value:ui.folderTyped,input:v=>{ui.folderTyped=v;ui.folderPick=null},max:4096}));
 b.append(ui.said.folder?D.done(ui.said.folder):null,D.row(D.btn('Keep it off',async()=>{const f=ui.folderPick||ui.folderTyped.trim();if(!f){C.say('Choose a folder first.');return}const r=await D.ask('set:folder',API.folderOff(f));if(r.ok){ui.folderPick=null;ui.folderTyped='';said('folder',r.said||`Saved. Sessions in ${f} stay off the network.`);load()}},'k s'),D.lnk('Done',()=>{ui.folders=false;ui.said.folder=null;C.redraw()})));
 return b}

/* health: one line unless something waits */
function health(){const b=h('div',{});if(!Doc)return D.say('Not checked yet.','m');
 if(Doc.running){const s=D.svg(300,20);s.classList.add('hstrand');const f=Math.max(.05,(Doc.done||0)/Math.max(1,Doc.total||1));s.append(D.fibre(`M3 10H${3+294*f}`,'var(--p0)',5),D.fibre(`M${3+294*f} 10H297`,'var(--bar)',3,{dash:'1 8'}));b.append(s,sent(`Checking, ${Doc.done||0} of ${Doc.total||0}.${Doc.step?' Now: '+Doc.step:''}`),D.row(D.lnk('Look again',()=>load())));return b}
 const bad=Doc.checks.filter(c=>c.state==='problem'),un=Doc.checks.filter(c=>c.state==='unknown');
 if(bad.length||un.length){b.append(h('ul',{cls:'hl9'},[...bad,...un].map(c=>{const cd=D.code('fix:'+c.id);return h('li',{cls:c.state==='problem'?'no':'un'},h('i',{'aria-hidden':'true'}),h('div',{},h('b',{},c.title),h('span',{},c.detail),c.fix?(cd?D.wcode(cd.code,c.fix_what||'Putting it back gives teammates in your projects what they had before.',()=>D.hide('fix:'+c.id)):D.row(D.btn(c.fix_label||'Put it back',async()=>{const r=await D.ask('fix:'+c.id,API.fix(c.id));if(r.ok&&!r.confirm)load()},'k s'))):null))})),
  sent(`Checked ${C.hm(Doc.at)}. ${Doc.checks.length-bad.length-un.length?'Everything else works. ':''}`,D.lnk('Check again',checkAgain),D.lnk('See every check',()=>toggle('health'),{'aria-expanded':String(ui.open==='health')})));return b}
 b.append(sent(`Checked ${C.hm(Doc.at)}. Everything works. `,D.lnk('Check again',checkAgain),' ',D.lnk('See every check',()=>toggle('health'),{'aria-expanded':String(ui.open==='health')})));return b}
async function checkAgain(){const r=await D.ask('doctor',API.checkAgain());if(r.ok){Doc={running:true,done:0,total:Doc?.checks?.length||0};C.redraw();setTimeout(load,1200)}}
function healthAll(){const s=h('section',{cls:'sec9','data-scroll':1},h('h2',{cls:'h9b'},'Every check'),h('p',{cls:'lead9'},Doc?`Checked ${C.hm(Doc.at)}.`:'Not checked yet.'));
 if(Doc?.checks)s.append(h('ul',{cls:'hl9'},Doc.checks.map(c=>h('li',{cls:c.state==='problem'?'no':c.state==='unknown'?'un':''},h('i',{'aria-hidden':'true'}),h('div',{},h('b',{},c.title),h('span',{},c.detail))))));
 const people=(HUD.state?.people||[]).filter(n=>n!==C.me());if(!ui.reach&&people.length)ui.reach=people[0];
 if(people.length)s.append(sent('Try to reach ',D.pick(ui.reach,people,v=>{ui.reach=v;C.redraw()},'Who'),' now. ',ui.said.reach?h('span',{cls:'did9',role:'status'},ui.said.reach):D.lnk('Try',async()=>{const r=await D.ask('reach',API.reach(ui.reach));said('reach',r.ok?r.said:r.error)})));
 s.append(sent(ui.said.report?h('span',{cls:'did9',role:'status'},ui.said.report):D.lnk('Save the report',async()=>{const r=await D.ask('report',API.report());said('report',r.ok?r.said:r.error)})));return s}

/* the rare settings */
function more(){const s=M.settings,os=M.os,sec=h('section',{cls:'sec9','data-scroll':1},h('h2',{cls:'h9b'},'Less often'));const g=t=>h('h3',{cls:'h9 mt5'},t);
 sec.append(g('What teammates see'));
 sec.append(sent('Claude Code sessions started without Huddle are ',D.pick(s.share_unmanaged?'shown':'not shown',[[false,'not shown'],[true,'shown']],v=>set('share_unmanaged',v),'Sessions started without Huddle'),' to teammates.',saved('share_unmanaged')),code('share_unmanaged','Shown means teammates in your projects see sessions you started without Huddle.'));
 sec.append(sent('What your sessions do, the tools and files but never the text, is ',D.pick(s.activity_capture?'shown':'not recorded',[[true,'shown'],[false,'not recorded']],v=>set('activity.capture',v),'What sessions do'),' to people who may see the session.',saved('activity.capture')),code('activity.capture','Shown sends which tools and files your sessions use to people in your projects.'));
 sec.append(sent('Huddle ',D.pick(s.lan?'looks':'does not look',[[true,'looks'],[false,'does not look']],v=>set('lan',v),'Local network'),' for teammates on this local network.',saved('lan')),code('lan','Looking shows this computer to others on this local network. Keys are still needed to reach it.'));
 sec.append(g('What this computer keeps'));
 sec.append(sent('What sessions did: ',D.num(s.activity_keep_days,'Days kept',v=>set('activity.keep_days',v),{min:1,max:365}),' days, at most ',D.num(s.max_events,'Events kept',v=>set('activity.max_events',v),{min:1000,max:1000000,wide:1}),' events. Two sessions are changing the same file when they touch it within ',D.num(s.overlap_minutes,'Minutes',v=>set('activity.overlap_minutes',v),{min:1,max:1440}),' minutes.',saved('activity.keep_days')||saved('activity.max_events')||saved('activity.overlap_minutes')));
 sec.append(sent('The turns of sessions you were in: ',D.num(s.history_keep_days,'Days the turns are kept',v=>set('history.keep_days',v),{min:0,max:3650}),' days, on this computer only. ',M.history_bytes!=null?`${size(M.history_bytes)} now. `:'',ui.sure==='history'?null:D.lnk('Delete them now',()=>{ui.sure='history';C.redraw()}),saved('history.keep_days')));
 if(ui.said.history)sec.append(D.done(ui.said.history));
 if(ui.sure==='history')sec.append(D.sure('Delete the turns of every session you were in, from this computer?','Copies on teammates\u2019 computers stay.','Delete them',async()=>{const r=await D.ask('history',API.historyClear());ui.sure=null;if(r.ok){said('history',r.said||'Deleted. Nothing is kept now.');load()}},'Keep them',()=>{ui.sure=null;C.redraw()}));
 sec.append(g('Network'));
 const own=!!s.relay,cdR=D.code('set:relay');
 sec.append(sent('When two computers cannot reach each other directly, they go through ',D.pick(own?'your team\u2019s relay':'Huddle\u2019s test relay',[[false,'Huddle\u2019s test relay'],[true,'your team\u2019s relay']],v=>{if(!v){if(own)set('relay','default')}else{ui.relayEdit=true;C.redraw()}},'Relay'),own?[' at ',h('span',{cls:'mono'},s.relay)]:'','. This is for the whole team. ',D.lnk('Test the relay',async()=>{const r=await D.ask('relay-test',API.relayTest());said('relay',r.ok?r.said:r.error)})));
 if(ui.said.relay)sec.append(D.done(ui.said.relay));
 if(!own&&!ui.said.relay)sec.append(D.say('The test relay is for trying Huddle out. Nobody has agreed to carry a team\u2019s traffic on it.','m'));
 if(ui.relayEdit||cdR)sec.append(h('div',{cls:'m9t'},D.field('sm mono mw','Your team\u2019s relay',{placeholder:'The relay\u2019s address, as your team got it',value:ui.relayTyped,input:v=>{ui.relayTyped=v},max:300}),cdR?D.wcode(cdR.code,`Every computer in ${HUD.state?.team?.name||'the team'} will go through this relay when it cannot reach another directly. Huddle starts again to use it.`,()=>D.hide('set:relay')):D.row(D.btn('Use this relay',()=>{/* Huddle checks the address and says what is wrong with it */const u=ui.relayTyped.trim();if(!u){C.say('Type the relay\u2019s address first.');return}set('relay',u)},'k s'),D.lnk('Cancel',()=>{ui.relayEdit=false;C.redraw()}))));
 sec.append(sent('Teammates reach this computer on ',s.port?['port ',D.num(s.port,'Port',v=>set('port',v),{min:1024,max:65535,wide:1})]:'any free port','. ',D.lnk(s.port?'Use any free port':'Choose a port',()=>set('port',s.port?null:41641)),' A debug log is ',D.pick(s.debug_log?'written':'not written',[[false,'not written'],[true,'written']],v=>set('debug_log',v),'Debug log'),'.',saved('port')||saved('debug_log')));
 if(os==='mac'&&s.tray!=null){sec.append(g('This Mac'),sent('Huddle shows in the menu bar: ',D.pick(s.tray?'yes':'no',[[true,'yes'],[false,'no']],v=>set('tray',v),'Menu bar'),'.',saved('tray')))}
 sec.append(h('p',{cls:'about9'},`Huddle ${M.version}. Type: Host Grotesk and Spline Sans Mono, SIL Open Font License 1.1. `,ui.licence?null:D.lnk('Read the licence',async()=>{try{ui.licence=(await API.licence()).text;C.redraw()}catch(e){C.say(e.message)}})));
 if(ui.licence)sec.append(h('pre',{cls:'lic9 mono',tabindex:0,'aria-label':'The fonts\u2019 licence'},ui.licence));
 return sec}
const size=b=>b>=1e9?(b/1e9).toFixed(1)+' GB':b>=1e6?Math.round(b/1e6)+' MB':b>=1e3?Math.round(b/1e3)+' KB':b+' bytes';

/* the signed record of approvals on this computer */
function record(){const sec=h('section',{cls:'sec9','data-scroll':1},h('h2',{cls:'h9b'},'The record of approvals'));
 if(!Rec){API.approvals(ui.range).then(r=>{Rec=r;C.redraw()},e=>{Rec={error:e.message};C.redraw()});sec.append(D.say('Reading\u2026','m'));return sec}
 if(Rec.error){sec.append(D.bad(Rec.error));return sec}
 sec.append(h('p',{cls:'lead9'},`Every request asked and answered on this computer, each signed. ${Rec.count} since ${D.day(Rec.since)}.`));
 if(ui.open==='record-check')return check(sec);
 sec.append(sent('Showing ',D.pick(ui.range,['today and yesterday','this week','everything'],v=>{ui.range=v;Rec=null;C.redraw()},'Showing'),'.'));
 if(!Rec.days.length)sec.append(D.say('Nothing in this time.','m'));
 for(const d of Rec.days){sec.append(h('h3',{cls:'h9 m9t'},d.day));const ul=h('ul',{cls:'rec9'});sec.append(ul);
  for(const e of d.entries)ul.append(h('li',{},h('span',{cls:'t'},C.hm(e.at)),D.swatch(e.person,24),h('div',{},h('span',{},e.where),h('code',{cls:'mono'},e.cmd)),h('span',{cls:e.refused?'a no':'a'},e.answer)))}
 sec.append(ui.said.export?D.done(ui.said.export):null,D.row(D.btn('Save a copy',async()=>{const r=await D.ask('export',API.approvalsExport(false));said('export',r.ok?r.said:r.error)},'k o s'),D.btn('Save a copy without commands and paths',async()=>{const r=await D.ask('export',API.approvalsExport(true));said('export',r.ok?r.said:r.error)},'k o s'),D.lnk('Check a copy someone sent you',()=>{ui.open='record-check';ui.check=null;C.redraw()})));
 return sec}
function check(sec){sec.append(h('h3',{cls:'h9 m9t'},'Check a copy someone sent you'));
 const f=h('input',{type:'file',accept:'.json,application/json',id:'rec9f','aria-label':'A record of approvals',cls:'file9'});
 f.onchange=()=>{const x=f.files[0];if(!x)return;if(x.size>8e6){ui.check={name:x.name,error:'That file is larger than any record Huddle writes.'};C.redraw();return}const r=new FileReader();r.onload=async()=>{try{const a=await API.approvalsCheck(String(r.result));ui.check={name:x.name,...a}}catch(e){ui.check={name:x.name,error:e.message}}C.redraw()};r.readAsText(x)};
 sec.append(h('p',{cls:'sent2'},h('label',{for:'rec9f',cls:'lnk'},ui.check?'Choose another file':'Choose the file'),f,ui.check?[' ',h('span',{cls:'mono'},ui.check.name)]:null));
 if(ui.check?.error)sec.append(D.bad(ui.check.error));
 else if(ui.check)sec.append(h('p',{cls:'sent2 did9'},ui.check.ok?'It checks out.':'It does not check out.'),h('ul',{cls:'hl9'},ui.check.checks.map(c=>h('li',{cls:c.ok?'':'no'},h('i',{'aria-hidden':'true'}),h('div',{},h('b',{},c.title),h('span',{},c.detail))))));
 sec.append(D.say('The check runs on this computer. Nothing is sent.','m m9t'),D.row(D.lnk('Back to the record',()=>{ui.open='record';C.redraw()})));return sec}

/* Leaving restarts Huddle. Huddle refuses when no teammate is online to hear it, or when the restart would end live
   sessions: the page says which, and leaving anyway is one more press. */
async function leave(anyway){const team=HUD.state?.team?.name,mine=(HUD.state?.mine||[]).filter(m=>m!==M.machine);const r=await D.ask('leave',API.leaveTeam(!!anyway,!!anyway));if(!r.ok){ui.leaveErr=r.error;C.redraw();return}ui.sure=null;ui.leaveErr=null;
 if(HUD.state)HUD.state={...HUD.state,team:null};HUD.nav.place('start',{left:{team,others:mine}})}
async function uninstall(){const r=await D.ask('remove',API.uninstall());if(!r.ok)return;ui.sure=null;ui.gone=r.said||'Huddle came out of your agents and no longer starts when you log in. You can close this page.';C.redraw()}
}
