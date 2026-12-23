'use strict';
/* This computer: one screen at 1440x900 with nothing open. The agents feeding this computer's strand (each line is
   that agent's last 14 days here, from the activity log), the settings people change, health in one line, and the
   rare things behind "Less often". Settings are sentences with the changeable words underlined. */
{
const C=HUD.core,D=HUD.draw,API=HUD.api,{h}=C;
const S={};HUD.screens.computer=S;
let M=null,Doc=null,Rec=null,err=null,loading=null;
const ui={open:null,saved:null,connecting:null,sure:null,folders:false,folderTyped:'',folderPick:null,relayTyped:'',reach:'',said:{},check:null,range:'today and yesterday',licence:null,gone:false};
async function load(){if(loading)return loading;loading=(async()=>{try{const[m,st]=await Promise.all([API.computer(),API.state().catch(()=>null)]);M=m;if(st)HUD.state=st;err=null}catch(e){err=e.message}try{Doc=await API.doctor()}catch(e){Doc=null}loading=null;C.redraw()})();return loading}
/* another window or another person may change this computer's settings: while this screen is in view they are read
   again every few seconds, and when the window comes back to the front. Drawn again only when something changed,
   and never under a field being typed in. */
async function quiet(){if(document.visibilityState!=='visible'||!document.querySelector('#comp')||!M||loading)return;
 const[m,st]=await Promise.all([API.computer().catch(()=>null),API.state().catch(()=>null)]);if(!m)return;
 const busy=/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName||'');
 const same=JSON.stringify(m)===JSON.stringify(M)&&(!st||JSON.stringify(st.relay)===JSON.stringify(HUD.state?.relay)&&JSON.stringify(st.window)===JSON.stringify(HUD.state?.window));
 if(same||busy)return;M=m;if(st)HUD.state=st;C.redraw()}
setInterval(quiet,5000);addEventListener('focus',()=>quiet());document.addEventListener('visibilitychange',()=>quiet());
S.open=o=>{ui.open=o.open||null;ui.sure=null;load()};
S.refresh=()=>load();
S.head=()=>{const t=HUD.state?.team;C.$('#where').before(h('nav',{id:'plist','aria-label':'Team'},h('button',{'aria-pressed':'false',on:()=>HUD.nav.place('team')},h('b',{},t?.name||'Team'),h('span',{},'This computer'))))};
S.confirmed=(where,s)=>{if(where.startsWith('set:')&&s.state==='confirmed')ui.saved=where.slice(4);if(where.startsWith('agent:'))ui.connecting=null;if(where==='fix')Doc=null;load()};
const said=(k,t)=>{ui.said[k]=t;C.redraw()};
async function set(key,value){const r=await D.ask('set:'+key,API.setting(key,value));if(r.ok&&!r.confirm&&!r.restart){ui.saved=key;await load()}else C.redraw()}
const saved=k=>ui.saved===k?h('span',{cls:'did9 blk',role:'status'},'Saved.'):null;
const code=(k,what)=>{const cd=D.code('set:'+k);return cd?D.wcode(cd.code,what,()=>D.hide('set:'+k)):null};
/* a sentence; what in it needs Huddle's window where it cannot open is said once, after it */
const sent=(...b)=>{const p=h('p',{cls:'sent2'},...b);if(NW.length){const v=NW.length>1||/^more /.test(NW[0])?'need':'needs';p.append(h('span',{cls:'nwn'},NWsaid?`${cap(NW.join(' or '))} ${v} the window too.`:`${cap(NW.join(' or '))} ${v} Huddle\u2019s window, which cannot open on this computer.`));NWsaid=true;NW=[]}return p};
/* Where Huddle's window cannot open here, what would show teammates more cannot be chosen, and the sentence says so
   before anything is pressed: the choice that needs the window is left out, and a number cannot be raised. */
const NOWIN=()=>HUD.state?.window?.ok===false;
let NW=[],NWsaid=false;const needs=t=>{if(!NW.includes(t))NW.push(t);return null};
const pickW=(val,opts,onPick,label,more)=>{if(!NOWIN())return D.pick(val,opts,onPick,label);const cur=opts.find(o=>o[1]===val);
 if(cur&&cur[0]===more)return D.pick(val,opts,onPick,label);const left=opts.filter(o=>o[0]!==more);
 needs(cap(opts.find(o=>o[0]===more)?.[1]||'That'));return left.length>1?D.pick(val,left,onPick,label):h('b',{cls:'nwv'},val)};
const numW=(val,label,onSave,o)=>{if(!NOWIN())return D.num(val,label,onSave,o);needs('more '+(o.more||'than this'));return D.num(val,label,onSave,{...o,max:val})};

S.draw=()=>{NWsaid=false;if(ui.gone){D.mount(h('section',{id:'comp'},h('h1',{cls:'lede c'},'Huddle is off this computer.'),h('p',{cls:'lead9'},ui.gone)));return}
 if(!M){D.mount(h('section',{id:'comp'},h('p',{cls:'lead9'},err||'Reading this computer\u2026')));if(!err&&!loading)load();return}
 const s=M.settings,team=HUD.state?.team?.name||M.team,me=C.me(),os=HUD.state?.os;
 const sec=h('section',{id:'comp'});
 sec.append(h('h1',{cls:'lede c'},M.machine),NOWIN()?h('p',{cls:'sr',id:'nw9'},'Huddle cannot open its window on this computer'+(HUD.state.window.why?': '+String(HUD.state.window.why).replace(/^Huddle cannot open its window on this computer:\s*/,''):'.')):null,h('p',{cls:'lead9'},`This computer${os==='mac'?', a Mac':os==='windows'?', a Windows computer':os==='linux'?', a Linux computer':''}, in ${team} as ${me}. Key `,h('span',{cls:'mono'},M.key),'. ',M.service?'Huddle starts in the background when you log in.':'Huddle does not start by itself when you log in.'));
 const grid=h('div',{cls:'cgrid'}),L=h('div',{cls:'c9l'}),R=h('div',{cls:'c9r'});grid.append(L,R);sec.append(grid);
 L.append(h('h2',{cls:'h9'},'Agents on this computer'),agents());
 /* the settings people change */
 R.append(h('h2',{cls:'h9'},'How Huddle behaves here'));
 const IN={accept:'delivered',hold:'held for you',refuse:'refused'},ex=Object.entries(s.inbound_people||{}).filter(([,v])=>v!==s.inbound);
 R.append(sent('Messages from teammates\u2019 agents to yours are ',pickW(IN[s.inbound],Object.entries(IN),v=>set('inbound.default',v),'Messages from teammates\u2019 agents','accept'),'.',ex.length?' '+ex.map(([n,v])=>`${n}\u2019s are ${IN[v]}.`).join(' '):'',saved('inbound.default')),code('inbound.default','Delivered means teammates\u2019 agents reach yours without asking you first.'));
 R.append(sent('Teammates see ',pickW(s.share_paths?'the full path':'the last folder and the branch',[[false,'the last folder and the branch'],[true,'the full path']],v=>set('share_paths',v),'What teammates see',true),' of where your sessions run.',saved('share_paths')),code('share_paths','The full path shows teammates in your projects every folder above your repositories.'));
 if(ui.folders)R.append(folders());
 else R.append(sent(s.folders_off.length?['Sessions in ',...s.folders_off.flatMap((f,i)=>[i?', ':'',h('span',{cls:'mono'},f)]),' stay off the network. ']:'Every folder\u2019s sessions can reach the network. ',D.lnk(s.folders_off.length?'Change':'Keep a folder off',()=>{ui.folders=true;C.redraw()})));
 R.append(sent('Access you give lasts at most ',numW(s.grants_max_hours,'Longest access, in hours',v=>set('grants.max_hours',v),{min:1,max:24,more:'hours'}),' hours.',saved('grants.max_hours')),code('grants.max_hours','Longer access lets teammates act in your sessions for longer.'));
 {const pk=HUD.passkey?.section();if(pk)R.append(pk)}
 R.append(h('h2',{cls:'h9 mt4'},'Health'),health());
 const less=h('div',{cls:'less9'},h('h2',{cls:'h9'},'Less often'),h('p',{},D.lnk('Network, storage'+(os==='mac'?' and the menu bar':''),()=>toggle('more'),{'aria-expanded':String(ui.open==='more')}),D.lnk('The record of approvals',()=>toggle('record'),{'aria-expanded':String(/^record/.test(ui.open||''))}),HUD.screens.relaykeys?D.lnk('Keys for a relay server',()=>HUD.nav.place('relaykeys')):null,D.lnk('Join another team',()=>HUD.nav.place('start',{join:true})),D.lnk(`Leave ${team}`,()=>{ui.sure='leave';C.redraw()}),D.lnk('Take Huddle off this computer',()=>{ui.sure='remove';C.redraw()})));
 R.append(less);
 const mine=(HUD.state?.mine||[]).filter(m=>m!==M.machine);
 if(ui.sure==='leave'&&ui.leaveErr)less.append(h('div',{cls:'sure'},D.bad(ui.leaveErr),D.row(D.btn('Leave anyway',()=>leave(true)),D.lnk('Stay',()=>{ui.sure=null;ui.leaveErr=null;C.redraw()}))));
 else if(ui.sure==='leave'&&HUD.state?.team&&!HUD.state.team.others)less.append(D.sure(`Leave ${team} on this computer?`,`Nobody else is in ${team}, so leaving ends it: no link or words can bring this computer back, and whoever you sent its link to can no longer join. Your own sessions stay on this computer.`,`Leave ${team}`,()=>leave(false),'Stay',()=>{ui.sure=null;C.redraw()}));
 else if(ui.sure==='leave')less.append(D.sure(`Leave ${team} on this computer?`,`Teammates stop seeing ${M.machine} and its sessions.${mine.length?` ${C.list(mine)} ${mine.length===1?'stays':'stay'} in ${team}.`:''} To come back here you need the link or four words.`,`Leave ${team}`,()=>leave(false),'Stay',()=>{ui.sure=null;C.redraw()}));
 if(ui.sure==='remove')less.append(D.sure('Take Huddle off this computer?',`Huddle comes out of ${C.list(M.agents.filter(a=>a.state!=='found'&&a.state!=='missing').map(a=>a.name))||'your agents'} and no longer starts when you log in. This page closes. Your team stays on this computer: set Huddle up again and it is back as it was.`,'Take Huddle off',uninstall,'Keep it',()=>{ui.sure=null;C.redraw()}));
 if(ui.open==='more')sec.append(more());
 if(/^record/.test(ui.open||''))sec.append(record());
 if(ui.open==='health')sec.append(healthAll());
 D.mount(sec);if(ui.scrollTo){const t=C.$('#p9 [data-scroll]');ui.scrollTo=false;if(t)t.scrollIntoView({block:'start'})}};
const toggle=k=>{ui.open=ui.open===k?null:k;ui.scrollTo=!!ui.open;if(k==='record')Rec=null;if(k==='health'&&!Doc)checkAgain();C.redraw()};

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
  if(a.state==='found'&&!conn)box.append(D.at(h('div',{},D.win(D.btn('Connect',()=>{ui.connecting=a.id;C.redraw()},'k o s',{'aria-label':'Connect '+a.name}))),narrow?null:xs,y-(narrow?32:17),narrow?{right:0}:{}));
  if(conn){const c=D.at(h('div',{cls:'agc'},h('ul',{cls:'chg'},(a.files||[]).map(f=>h('li',{},h('code',{cls:'mono'},f.path),h('span',{},f.what)))),a.note?D.say(a.note,'m'):null,
    cd?D.wcode(cd.code,`Once connected, teammates in your projects see ${a.name}\u2019s sessions and can write to them.`,()=>{D.hide('agent:'+a.id);ui.connecting=null}):D.row(D.btn(`Connect ${a.name}`,async()=>{const r=await D.ask('agent:'+a.id,API.connectAgents([a.id],null));if(r.ok&&!r.confirm){ui.connecting=null;load()}}),D.lnk('Not now',()=>{ui.connecting=null;C.redraw()}))),0,yy+16,{w:Math.min(narrow?Lw:xe,680)});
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
 for(const f of s.folders_off){const k='folder:'+f,cd=D.code('set:'+k);b.append(h('p',{cls:'fl'},h('span',{cls:'mono'},f),' ',cd?D.wcode(cd.code,`Sessions in ${f} would show to teammates in your projects again.`,()=>D.hide('set:'+k)):NOWIN()?h('span',{cls:'nwn'},'Putting it back needs Huddle\u2019s window, which cannot open on this computer.'):D.lnk('Put it back',async()=>{const r=await D.ask('set:'+k,API.folderOn(f));if(r.ok&&!r.confirm)load()},{'aria-label':`Put ${f} back on the network`})))}
 const seen=(M.folders_seen||[]).filter(f=>!s.folders_off.includes(f));
 b.append(h('p',{cls:'sent2 m9t'},'Keep another folder off.'+(seen.length?' Folders your sessions ran in:':'')));
 if(seen.length)b.append(h('div',{cls:'opts9 big',role:'group','aria-label':'Folders your sessions ran in'},seen.map(f=>h('button',{cls:'mono','aria-pressed':String(ui.folderPick===f),on:()=>{ui.folderPick=f;ui.folderTyped='';C.redraw()}},f))));
 b.append(D.field('sm mono mw','A folder\u2019s full path',{placeholder:'or type the folder\u2019s full path',value:ui.folderTyped,input:v=>{ui.folderTyped=v;ui.folderPick=null},max:4096}));
 b.append(ui.said.folder?D.done(ui.said.folder):null,D.row(D.btn('Keep it off',async()=>{const f=ui.folderPick||ui.folderTyped.trim();if(!f){C.say('Choose a folder first.');return}const r=await D.ask('set:folder',API.folderOff(f));if(r.ok){ui.folderPick=null;ui.folderTyped='';said('folder',r.said||`Saved. Sessions in ${f} stay off the network.`);load()}},'k s'),D.lnk('Done',()=>{ui.folders=false;ui.said.folder=null;C.redraw()})));
 return b}

/* health: one line unless something waits. Huddle checks when asked: reading the checks runs them. */
function health(){const b=h('div',{});if(!Doc)return D.say(loading?'Checking\u2026':'Not checked yet.','m');
 const bad=Doc.checks.filter(c=>c.state==='problem'),un=Doc.checks.filter(c=>c.state==='unknown');
 const all=D.lnk('See every check',()=>toggle('health'),{'aria-expanded':String(ui.open==='health')});
 if(bad.length){b.append(h('ul',{cls:'hl9'},bad.map(c=>h('li',{cls:'no'},h('i',{'aria-hidden':'true'}),h('div',{},h('b',{},whose(c.title)?`${whose(c.title)}\u2019s ${name(c.title)}`:name(c.title)),h('span',{},plain(c.detail)),c.todo&&!c.fix?h('span',{cls:'todo'},plain(c.todo)+'.'):null,fixFor(c))))),
  sent(`Checked ${C.hm(Doc.at)}. ${C.plural(Doc.checks.length-bad.length,'other check')}: ${un.length?`${un.length} could not be made, the rest work.`:'they work.'} `,D.lnk('Check again',checkAgain),' ',all));return b}
 b.append(sent(`Checked ${C.hm(Doc.at)}. Everything works${un.length?`, but ${C.plural(un.length,'check')} could not be made`:''}. `,D.lnk('Check again',checkAgain),' ',all));return b}
const fixBtn=c=>{if(!c.fix)return null;const cd=D.code('fix:'+c.id);return cd?D.wcode(cd.code,'Putting it back writes Huddle\u2019s entries into the agent\u2019s settings again.',()=>D.hide('fix:'+c.id)):D.row(D.win(D.btn(c.fix_label||'Put it back',async()=>{const r=await D.ask('fix:'+c.id,API.fix(c.fix));if(r.ok&&!r.confirm)load()},'k s')))};
async function checkAgain(peer){Doc=null;C.redraw();try{Doc=await API.doctor(typeof peer==='string'?peer:null)}catch(e){C.say(e.message)}C.redraw()}
/* Every check, drawn. Each part of Huddle the checks look at is one thread of this computer's colour, read from left to
   right; each check is a mark on it, named above it. A bead: it works. A small dot: a fact, neither good nor bad. An
   open ring: it could not be checked (no answer is not a fault). A black bar: something is wrong; what to do is said
   under the thread, with the button that does it where the page can. Pressing a mark reads it under its thread. */
/* the doctor's words, as a person would say them: no paths of config files, no short units */
const AGO={s:'second',m:'minute',h:'hour',d:'day'};
const plain=t=>String(t||'').replace(/~\/\.claude\/settings\.json/g,'Claude Code\u2019s settings').replace(/~\/\.codex\/config\.toml/g,'Codex\u2019s settings').replace(/~\/\.gemini\/settings\.json/g,'Gemini CLI\u2019s settings').replace(/\b(\d+)([smhd]) ago\b/g,(_,n,u)=>C.plural(+n,AGO[u])+' ago').replace(/\s*[(:,]?\s*[^.;:()]*`huddle[^`]*`[^.;)]*\)?/g,'').replace(/`([^`]*)`/g,'$1').replace(/\s+([.,;])/g,'$1').replace(/\bthe daemon\b/g,'Huddle').replace(/\b1 rows\b/g,'1 row').trim();
const cap=t=>String(t||'').replace(/^./,c=>c.toUpperCase());
/* a check about a teammate's computer is named "person/computer": it is drawn in that person's colour, named by the computer */
const whose=t=>{const m=/^([^/\s]+)\/(\S+)$/.exec(String(t||''));return m&&(HUD.state?.people||[]).includes(m[1])?m[1]:null};
/* a check's name in plain words: what it is about, not how Huddle is built */
const NAMES={'daemon':'Huddle running','daemon version':'version running','udp port':'port for direct links','mcp entry':'link to Huddle','helper':'window helper','last hook':'last event seen','hosted by':'started by'};
const plainName=t=>String(t).replace(/(^|: )([^:]+)$/,(m,a,b)=>a+(NAMES[b.trim().toLowerCase()]||b));
const name=t=>whose(t)?String(t).split('/')[1]:cap(plainName(t));
function healthAll(){const s=h('section',{cls:'sec9 hcx','data-scroll':1},h('h2',{cls:'h9b'},'Every check'));
 if(!Doc?.sections){s.append(h('p',{cls:'lead9'},'Checking\u2026'));return s}
 const all=Doc.checks,bad=all.filter(c=>c.state==='problem'),un=all.filter(c=>c.state==='unknown');
 s.append(h('p',{cls:'lead9'},`Checked ${C.hm(Doc.at)}, on ${M.machine}. `,bad.length?h('b',{},`${C.plural(bad.length,'problem')}: ${C.list(bad.map(c=>whose(c.title)?`${whose(c.title)}\u2019s ${name(c.title)}`:name(c.title)))}.`):'Everything that could be checked works.',un.length?` ${C.plural(un.length,'check')} could not be made.`:''));
 const narrow=D.narrow(),W=Math.min(D.width()-(narrow?32:56),1180),lw=narrow?0:180,x0=lw+(narrow?6:24),gap=narrow?92:118,per=Math.max(2,Math.floor((W-x0-20)/gap));
 const col='var(--p0)';
 for(const sc of Doc.sections){const checks=all.filter(c=>c.section===sc.title);if(!checks.length)continue;
  const sbad=checks.filter(c=>c.state==='problem');
  const row=h('div',{cls:'hc9r'+(sbad.length?' bad':'')});s.append(row);
  row.append(h('h3',{cls:narrow?'':'side'},sc.title,h('span',{},sbad.length?C.plural(sbad.length,'problem'):checks.some(c=>c.state==='unknown')?'not all checked':'works')));
  const lines=[];for(let i=0;i<checks.length;i+=per)lines.push(checks.slice(i,i+per));
  const read=h('div',{cls:'hc9d',role:'status'});if(!narrow)read.style.marginLeft=(x0-8)+'px';
  const show=c=>{ui.hc=c.id;const dt=plain(c.detail);read.replaceChildren(h('b',{},name(c.title)),' ',dt?dt.replace(/([^.])$/,'$1.'):'',c.state==='problem'&&c.todo&&!c.fix?h('span',{cls:'todo'},' '+plain(c.todo)+'.'):null,c.state==='problem'?fixFor(c):null);
   for(const m of row.querySelectorAll('.hc9m'))m.setAttribute('aria-pressed',String(m.dataset.id===c.id))};
  lines.forEach((ln,li)=>{const L=h('div',{cls:'hc9l'});row.append(L);const sp=Math.min(gap*1.4,(W-x0-20)/Math.max(1,ln.length)),x1=x0+sp*(ln.length-.4);
   const svg=D.svg(W,64);L.append(svg);svg.append(D.fibre(`M${li?x0-14:x0-(narrow?0:24)} 44H${x1+(li<lines.length-1?24:0)}`,col,2.5));
   ln.forEach((c,i)=>{const x=x0+sp*i,who=whose(c.title),cc=who?D.col(who):col;
    if(c.state==='problem')svg.append(C.sv('rect',{x:x-3,y:31,width:6,height:26,rx:3,class:'tm-blk'}));
    else if(c.state==='unknown')svg.append(D.ring(x,44,cc,5));
    else if(c.state==='info')svg.append(C.sv('circle',{cx:x,cy:44,r:3,class:'hc9i'}));
    else svg.append(D.fibre(`M${x-6} 44H${x+6}`,cc,8));
    const m=h('button',{cls:'hc9m '+c.state,'data-id':c.id,'aria-pressed':'false','aria-label':`${name(c.title)}: ${c.state==='problem'?'a problem':c.state==='unknown'?'could not be checked':c.state==='info'?'a fact':'works'}. ${plain(c.detail)}`,on:()=>show(c)},name(c.title));
    D.at(m,x-8,0,{w:sp-10});L.append(m)})});
  row.append(read);
  /* the first problem of the thread is read out at once; else what was pressed last */
  const first=checks.find(c=>c.id===ui.hc)||sbad[0];if(first)show(first)}
 s.append(h('p',{cls:'say m m9t'},'A bead works; a small dot is a fact; an open ring could not be checked; black is wrong. Press a mark to read it.'));
 const people=(HUD.state?.people||[]).filter(n=>n!==C.me());if(!ui.reach&&people.length)ui.reach=people[0];
 if(people.length)s.append(sent('Try to reach ',D.pick(ui.reach,people,v=>{ui.reach=v;C.redraw()},'Who'),'\u2019s computers now. ',D.lnk('Try',()=>checkAgain(ui.reach))));
 s.append(sent(D.lnk('Check again',checkAgain),' ',D.lnk('Save the report',()=>{if(HUD.screens.report){HUD.nav.place('report');return}saveFile(`huddle-report-${M.machine}.txt`,Doc.report||'','text/plain');said('report','Saved to your downloads.')}),ui.said.report?[' ',h('span',{cls:'did9',role:'status'},ui.said.report)]:null));
 return s}
/* what the page can do about a problem itself: put the agents' entries back, start Huddle at login, choose a relay */
function fixFor(c){if(c.fix)return fixBtn(c);
 if(/login service/i.test(c.title)){const cd=D.code('service');return cd?D.wcode(cd.code,'Huddle starts in the background each time you log in.',()=>D.hide('service')):D.row(D.win(D.btn('Start Huddle when I log in',async()=>{const r=await D.ask('service',API.connectAgents([],true));if(r.ok&&!r.confirm)load()},'k s')))}
 if(/relay/i.test(c.title)&&HUD.state?.relays)return D.row(D.lnk('Choose a relay',()=>{ui.open='more';ui.relayEdit=true;ui.rel={kind:null,url:'',address:HUD.state?.relayAddress||'',test:null};ui.scrollTo=true;C.redraw()}));
 return null}
/* a file made here, saved by the browser to its downloads */
function saveFile(name,text,type){const u=URL.createObjectURL(new Blob([text],{type}));const a=h('a',{href:u,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000)}

/* the rare settings */
function more(){const s=M.settings,os=HUD.state?.os,sec=h('section',{cls:'sec9','data-scroll':1},h('h2',{cls:'h9b'},'Less often'));const g=t=>h('h3',{cls:'h9 mt5'},t);
 sec.append(g('What teammates see'));
 sec.append(sent('Claude Code sessions started without Huddle are ',pickW(s.share_unmanaged?'shown':'not shown',[[false,'not shown'],[true,'shown']],v=>set('share_unmanaged',v),'Sessions started without Huddle',true),' to teammates.',saved('share_unmanaged')),code('share_unmanaged','Shown means teammates in your projects see sessions you started without Huddle.'));
 sec.append(sent('What your sessions do, the tools and files but never the text, is ',pickW(s.activity_capture?'shown':'not recorded',[[true,'shown'],[false,'not recorded']],v=>set('activity.capture',v),'What sessions do',true),' to people who may see the session.',saved('activity.capture')),code('activity.capture','Shown sends which tools and files your sessions use to people in your projects.'));
 sec.append(sent('Huddle ',pickW(s.lan?'looks':'does not look',[[true,'looks'],[false,'does not look']],v=>set('lan',v),'Local network',true),' for teammates on this local network.',saved('lan')),code('lan','Looking shows this computer to others on this local network. Keys are still needed to reach it.'));
 sec.append(g('What this computer keeps'));
 sec.append(sent('What sessions did: ',numW(s.activity_keep_days,'Days kept',v=>set('activity.keep_days',v),{min:1,max:365,more:'days'}),' days, at most ',numW(s.max_events,'Events kept',v=>set('activity.max_events',v),{min:1000,max:1000000,wide:1,more:'events'}),' events. Two sessions are changing the same file when they touch it within ',D.num(s.overlap_minutes,'Minutes',v=>set('activity.overlap_minutes',v),{min:1,max:1440}),' minutes.',saved('activity.keep_days')||saved('activity.max_events')||saved('activity.overlap_minutes')));
 sec.append(sent('The turns of sessions you were in: ',numW(s.history_keep_days,'Days the turns are kept',v=>set('history.keep_days',v),{min:0,max:3650,more:'days'}),' days, on this computer only. ',M.history_bytes!=null?`${size(M.history_bytes)} now. `:'',ui.sure==='history'?null:D.lnk('Delete them now',()=>{ui.sure='history';C.redraw()}),saved('history.keep_days')));
 if(ui.said.history)sec.append(D.done(ui.said.history));
 if(ui.sure==='history')sec.append(D.sure('Delete the turns of every session you were in, from this computer?','Copies on teammates\u2019 computers stay.','Delete them',async()=>{const r=await D.ask('history',API.historyClear());ui.sure=null;if(r.ok){said('history',r.said||'Deleted. Nothing is kept now.');load()}},'Keep them',()=>{ui.sure=null;C.redraw()}));
 if(HUD.state?.relays)sec.append(g('Network'),relayBlock());
 sec.append(sent('Teammates reach this computer on ',s.port?['port ',D.num(s.port,'Port',v=>set('port',v),{min:1024,max:65535,wide:1})]:'any free port','. ',D.lnk(s.port?'Use any free port':'Choose a port',()=>set('port',s.port?null:41641)),saved('port')));
 sec.append(sent('A debug log is ',D.pick(s.debug_log?'written':'not written',[[false,'not written'],[true,'written']],v=>set('debug_log',v),'Debug log'),'.',saved('debug_log')));
 if(os==='mac'&&s.tray!=null){sec.append(g('This Mac'),sent('Huddle shows in the menu bar: ',D.pick(s.tray?'yes':'no',[[true,'yes'],[false,'no']],v=>set('tray',v),'Menu bar'),'.',saved('tray')))}
 sec.append(h('p',{cls:'about9'},`Huddle${M.version?' '+M.version:''}. Type: Host Grotesk and Spline Sans Mono, SIL Open Font License 1.1. `,ui.licence?null:D.lnk('Read the licence',async()=>{try{const l=await API.licence();ui.licence=l?.text||'This Huddle does not include the licence text. It is the SIL Open Font License, version 1.1.';C.redraw()}catch(e){C.say(e.message)}})));
 if(ui.licence)sec.append(h('pre',{cls:'lic9 mono',tabindex:0,'aria-label':'The fonts\u2019 licence'},ui.licence));
 return sec}
const size=b=>b>=1e9?(b/1e9).toFixed(1)+' GB':b>=1e6?Math.round(b/1e6)+' MB':b>=1e3?Math.round(b/1e3)+' KB':b+' bytes';

/* the relay the team goes through, for the whole team: one of the team's computers, its own server, or none yet */
function relayBlock(){const me=C.me(),R=HUD.state?.relay||{kind:'unset'},team=HUD.state?.team?.name||M.team,b=h('div',{cls:'rl9b'});
 /* the window's code goes once the team's relay is no longer the one it was asked from: answered, and Huddle started again */
 const was=R.kind+' '+(R.url||'');if(D.code('relay')&&ui.relayFrom!=null&&ui.relayFrom!==was)D.hide('relay');const cd=D.code('relay');
 /* whose computer carries it, when Huddle knows that from the addresses teammates' computers are reached at; else
    the address alone, and who chose it: never "a server" when it may be someone's computer */
 const pc=R.computer,by=R.chosen_by,url=h('span',{cls:'mono'},String(R.url||'').replace(/^https?:\/\//,''));
 const now=R.kind==='here'?[`this computer, ${M.machine}, at `,h('span',{cls:'mono'},R.address||''),'.']
  :R.kind==='own'?(pc?[pc.person===me&&pc.machine===M.machine?`this computer, ${pc.machine}, at `:`${pc.machine}, ${pc.person===me?'your':pc.person+'\u2019s'} computer, at `,url,'.']:['the relay at ',url,'.',by?` ${by.person===me?'You':by.person} chose it, on ${by.machine}.`:''])
  :R.kind==='none'?'none':null;
 b.append(now?sent(...(now==='none'?[`${team} has no relay: two of its computers that cannot reach each other directly do not connect.`]:[`When two of ${team}\u2019s computers cannot reach each other directly, they go through `,now]),' This is for the whole team. ',ui.relayEdit?null:NOWIN()&&!HUD.passkey?.ready()?needs('changing it'):D.lnk('Change',()=>{ui.relayEdit=true;ui.rel={kind:R.kind==='unset'?null:R.kind,url:R.url||'',address:R.address||HUD.state?.relayAddress||'',test:null};C.redraw()}))
  :h('div',{cls:'tm-wait'},h('p',{},`${team} has no relay chosen yet. Computers that cannot reach each other directly do not connect.`),ui.relayEdit?null:NOWIN()&&!HUD.passkey?.ready()?h('p',{cls:'nwn'},'Choosing one needs Huddle\u2019s window, which cannot open on this computer, or your passkey.'):D.btn('Choose',()=>{ui.relayEdit=true;ui.rel={kind:null,url:'',address:HUD.state?.relayAddress||'',test:null};C.redraw()},'k s')));
 if(R.kind==='here'&&!ui.relayEdit)b.append(D.say(`While ${M.machine} is off, computers of ${team} that cannot reach each other directly do not connect.`,'m'));
 if(cd)b.append(D.wcode(cd.code,`Every computer in ${team} goes through this relay when it cannot reach another directly. Huddle starts again to use it.`,()=>D.hide('relay')));
 else if(ui.relayEdit){const r=ui.rel,O=[['here',`This computer, ${M.machine}`],['own','A server or another computer of ours'],['none','None yet']];
  b.append(h('p',{cls:'sent2'},'Use ',D.pick(r.kind?O.find(o=>o[0]===r.kind)[1]:'choose one',O,v=>{r.kind=v;r.test=null;C.redraw()},'Relay'),'.'));
  if(r.kind==='here')b.append(sent('Teammates reach it at ',D.field('sm mono ra9in','The address teammates reach it at',{value:r.address,input:v=>{r.address=v}})));
  if(r.kind==='own'){const test=async()=>{try{const x=await API.relayTest(r.url.trim());r.test=x.ok?'ok':'bad';r.said=x.said}catch(e){r.test='bad';r.said=e.why==='missing'?'This Huddle cannot test a relay yet.':e.message}C.redraw()};
   b.append(sent('Its address: ',D.field('sm mono ra9in','The relay\u2019s address',{value:r.url,placeholder:'relay.example.org',input:v=>{r.url=v;r.test=null},enter:test}),' ',D.btn('Test it',test,'k o s')),r.test?h('p',{cls:r.test==='ok'?'say did9':'bad',role:'status'},r.said||''):null)}
  if(r.kind==='none')b.append(D.say('Computers that cannot reach each other directly do not connect, and the Team page says which.','m'));
  const ok=r.kind&&!(r.kind==='own'&&r.test!=='ok')&&!(r.kind==='here'&&!r.address.trim());
  b.append(D.row(ok?D.win(D.btn('Use it',async()=>{const rel=r.kind==='own'?{kind:'own',url:r.url.trim()}:r.kind==='here'?{kind:'here',address:r.address.trim()}:{kind:'none'};ui.relayFrom=was;const x=await D.ask('relay',API.relay(rel));if(x.ok){ui.relayEdit=false;C.redraw()}},'k s'),r.kind!=='here'):null,D.lnk('Cancel',()=>{ui.relayEdit=false;C.redraw()})))}
 return b}

/* the signed record of approvals on this computer: rows to read where Huddle gives them; a copy to save and check */
const RANGE={'today and yesterday':2,'this week':7,'everything':0};
function record(){const sec=h('section',{cls:'sec9','data-scroll':1},h('h2',{cls:'h9b'},'The record of approvals'));
 if(ui.open==='record-check')return check(sec);
 if(Rec===null){Rec=false;API.approvals(RANGE[ui.range]).then(r=>{Rec=r||{missing:true};C.redraw()},e=>{Rec={error:e.message};C.redraw()})}
 if(!Rec){sec.append(D.say('Reading\u2026','m'));return sec}
 if(Rec.error)sec.append(D.bad(Rec.error));
 else if(Rec.missing)sec.append(h('p',{cls:'lead9'},'Every request asked and answered on this computer, each signed. This Huddle does not show the rows on this page yet: save a copy to keep or send it.'));
 else{sec.append(h('p',{cls:'lead9'},`Every request asked and answered on this computer, each signed. ${C.plural(Rec.count,'request')} since ${D.day(Rec.since)}.`));
  sec.append(sent('Showing ',D.pick(ui.range,Object.keys(RANGE),v=>{ui.range=v;Rec=null;C.redraw()},'Showing'),'.'));
  if(!Rec.rows.length)sec.append(D.say('Nothing in this time.','m'));
  const byDay=new Map();for(const e of[...Rec.rows].sort((a,b)=>b.at-a.at)){const k=D.today(e.at)?'Today':C.dayWord(e.at).replace(/^./,c=>c.toUpperCase());if(!byDay.has(k))byDay.set(k,[]);byDay.get(k).push(e)}
  const AN={allowed:'allowed',refused:'refused',timeout:'no answer in time','no-approver':'no one could answer',busy:'refused: too many waiting',withdrawn:'withdrawn'};
  for(const[d,es]of byDay){sec.append(h('h3',{cls:'h9 m9t'},d));const ul=h('ul',{cls:'rec9'});sec.append(ul);
   for(const e of es)ul.append(h('li',{},h('span',{cls:'t'},C.hm(e.at)),D.swatch(e.person,24),h('div',{},h('span',{},`${e.person}, ${e.where}`),e.summary!=null?h('code',{cls:'mono'},e.summary):h('span',{cls:'nt'},'Without the command: this copy left it out.'),e.note?h('span',{cls:'nt'},e.note):null),h('span',{cls:e.answer==='allowed'?'a':'a no'},e.answer==null?'waits':(AN[e.answer]||e.answer)+(e.by?` by ${e.by===C.me()?'you':e.by}`:''))))}}
 sec.append(ui.said.export?D.done(ui.said.export):null,D.row(D.btn('Save a copy',()=>exportRec(false),'k o s'),D.btn('Save a copy without commands and paths',()=>exportRec(true),'k o s'),D.lnk('Check a copy someone sent you',()=>{if(HUD.screens.recordcheck){HUD.nav.place('recordcheck');return}ui.open='record-check';ui.check=null;C.redraw()})));
 return sec}
async function exportRec(redact){try{const b=await API.approvalsExport(redact);saveFile(`huddle-approvals-${M.machine}${redact?'-without-commands':''}.json`,JSON.stringify(b,null,1),'application/json');said('export','Saved to your downloads.')}catch(e){said('export',e.message)}}
function check(sec){sec.append(h('h3',{cls:'h9 m9t'},'Check a copy someone sent you'));
 const f=h('input',{type:'file',accept:'.json,application/json',id:'rec9f','aria-label':'A record of approvals',cls:'file9'});
 f.onchange=()=>{const x=f.files[0];if(!x)return;if(x.size>8e6){ui.check={name:x.name,error:'That file is larger than any record Huddle writes.'};C.redraw();return}const r=new FileReader();r.onload=async()=>{let copy;try{copy=JSON.parse(String(r.result))}catch(e){ui.check={name:x.name,error:'That file is not a record of approvals: it is not JSON.'};C.redraw();return}
  try{ui.check={name:x.name,...await API.approvalsCheck(copy)}}catch(e){ui.check={name:x.name,error:e.message}}C.redraw()};r.readAsText(x)};
 sec.append(h('p',{cls:'sent2'},h('label',{for:'rec9f',cls:'lnk'},ui.check?'Choose another file':'Choose the file'),f,ui.check?[' ',h('span',{cls:'mono'},ui.check.name)]:null));
 const R=ui.check?.report;
 if(ui.check?.error)sec.append(D.bad(ui.check.error));
 else if(R){sec.append(h('p',{cls:'sent2 did9'},R.ok?`It checks out: ${C.plural(R.rows||0,'row')}, each signed and in order${ui.check.person?`, from ${ui.check.person}`:''}.`:'It does not check out.'));
  const fs=[...(R.failures||[]).map(x=>({...x,no:1})),...(R.warnings||[])];
  if(fs.length)sec.append(h('ul',{cls:'hl9'},fs.map(c=>h('li',{cls:c.no?'no':'un'},h('i',{'aria-hidden':'true'}),h('div',{},h('b',{},c.check),h('span',{},c.detail))))));
  if(ui.check.held_to_this_team===false)sec.append(D.say('It is not a record of this team: its signatures were checked, not who signed them.','m'))}
 sec.append(D.say('The check runs on this computer. Nothing is sent.','m m9t'),D.row(D.lnk('Back to the record',()=>{ui.open='record';C.redraw()})));return sec}

/* Leaving restarts Huddle. Huddle refuses when no teammate is online to hear it, or when the restart would end live
   sessions: the page says which, and leaving anyway is one more press. */
async function leave(anyway){const team=HUD.state?.team?.name,mine=(HUD.state?.mine||[]).filter(m=>m!==M.machine);const r=await D.ask('leave',API.leaveTeam(!!anyway,!!anyway));if(!r.ok){ui.leaveErr=r.error;C.redraw();return}ui.sure=null;ui.leaveErr=null;
 if(HUD.state)HUD.state={...HUD.state,team:null};HUD.nav.place('start',{left:{team,others:mine}})}
async function uninstall(){const r=await D.ask('remove',API.uninstall());if(!r.ok)return;ui.sure=null;ui.gone=r.said||'Huddle came out of your agents and no longer starts when you log in. You can close this page.';C.redraw()}
}
