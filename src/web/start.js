'use strict';
/* Start: this computer is in no team yet. Your strand comes in from the left and forks: start a team, or join one.
   Every step has a headline that is true for that step. Also: joining as another computer of yours, and the first
   run right after (connect your agents, send the link). */
{
const C=HUD.core,D=HUD.draw,API=HUD.api,{h}=C;
const ui={relay:null,relayAddr:null,relayUrl:'',relayTest:null,relayMsg:null,step:'first',name:null,team:'',text:'',read:null,err:null,agents:null,service:true,link:null,words:null,tried:null,joinName:null,left:null,from:null,machine:''};
const S={};HUD.screens.start=S;
/* what a step places by what it measures: once it stands on the page, before it is seen (a frame later it would jump there) */
const AFTER=[],after9=f=>AFTER.push(f);
/* a name as Huddle keeps it in the team (util.rs, slug): small letters, digits and dashes, so "Kofi Mensah" is kofi-mensah.
   Said before Join or Start, never found out after; letters with no plain form here are left as typed (Huddle says the rest). */
const slug9=s=>C.slug(s)||String(s||'').trim();
/* a name asked for and then typed: the line that asked goes */
const named9=()=>{if(/name/i.test(ui.err?.msg||'')&&!ui.err.name){ui.err=null;for(const b of document.querySelectorAll('#p9 p.bad'))if(/name/i.test(b.textContent))b.remove()}};
/* a name shown back that is wider than its place before the fork: set a little smaller, down to 15 px, so no letter is cut. A field that is typed in keeps its size and its letters': a longer name moves along inside it, as in any field, and its end gives way to an ellipsis once the keyboard leaves it */
/* what Huddle will call a person: a typed name with accents, capitals or spaces is kept as its plain form (util::slug), so the page says that form before Start or Join */
const seeAs=v=>{const t=String(v||'').trim(),sl=C.slug(t),first=ui.step==='first'&&!ui.left?.people?.length;return sl&&sl!==t?(first?`Your name. They see you as ${sl}.`:`Teammates see you as ${sl}.`):first?'Your name, as they see it.':'Teammates see it.'};
/* a name that can be changed says so: a pencil just after its letters (grey; ink on hover and focus), which puts the caret there */
const penBy=(nm,me)=>{const pen=h('label',{cls:'pen9',for:'nm9','aria-hidden':'true','data-k':'pen9'},HUD.kit.icon('pen',{size:20}));me.append(pen);
 const at=()=>{if(!nm.isConnected)return;const cs=getComputedStyle(nm),c=penBy.c||(penBy.c=document.createElement('canvas').getContext('2d'));c.font=cs.font;const t=nm.value||nm.placeholder||'',w=c.measureText(t).width+(parseFloat(cs.letterSpacing)||0)*t.length+(parseFloat(cs.paddingLeft)||0);
  pen.style.left=Math.min(w+10,nm.clientWidth-22)+'px';pen.style.top=(nm.offsetTop+nm.offsetHeight/2-10)+'px'};
 nm.addEventListener('input',at);after9(at)};
const seeAsEl=v=>h('span',{cls:'seeas9'},seeAs(v));
const seeAsSet=(nm,v)=>{const e=nm.closest('.me9')?.querySelector('.seeas9');if(e)e.textContent=seeAs(v)};
/* a team's name is the words its people use for it (accents, spaces): Huddle keeps it as typed */
const okTeam=t=>/^(?=.*[\p{L}\p{N}])[\p{L}\p{M}\p{N} ._'&-]{1,32}$/u.test(t);
const fitName=(nm,px=22)=>{if(!nm.disabled)return;after9(()=>{if(!nm.isConnected||!nm.clientWidth)return;nm.style.fontSize='';nm.style.height='';const cs=getComputedStyle(nm),c=fitName.c||(fitName.c=document.createElement('canvas').getContext('2d'));c.font=cs.font;/* the letters' own width: scrollWidth rounds, and a name a pixel too wide still loses its end */const t=nm.value||nm.placeholder||'',sw=c.measureText(t).width+(parseFloat(cs.letterSpacing)||0)*t.length,w=nm.clientWidth-2,ht=nm.offsetHeight;if(sw>w){nm.style.height=ht+'px';const fs=Math.floor(px*w/sw*10)/10;nm.style.fontSize=Math.max(15,fs)+'px';
  /* a name shown back (the field is done with) that does not fit even at the smallest size: its whole self, on two lines, never cut */if(nm.disabled&&fs<15){const s=h('span',{cls:nm.className+' ro9',role:'textbox','aria-readonly':'true','aria-label':nm.getAttribute('aria-label')},nm.value);nm.replaceWith(s)}}})};
/* when a teammate took this computer out, as they signed it: today at 21:12, yesterday at 21:12, on Monday at 21:12 */
const outAt=ms=>{const d=new Date(ms),t=new Date();t.setHours(0,0,0,0);const n=Math.round((t-new Date(ms).setHours(0,0,0,0))/86400000);return (n<=0?'':n===1?'yesterday ':`on ${C.dayWord(ms)} `)+'at '+C.hm(ms)};
/* what joining shows, said once, under the headline */
const shows9=()=>`Joining shows you to everyone in ${ui.read.team} and them to you. Nothing else is shared until a project includes you.`;
const HEAD={
 first:()=>['Work with someone in Claude Code.','You both see what Claude does, and you can both tell it what to do.'],
 left:()=>ui.left.out?[`This computer is no longer in ${ui.left.team}.`,`${ui.left.by?`${ui.left.by} took it out`:`Someone in ${ui.left.team} took it out`}${ui.left.when?` ${outAt(ui.left.when)}`:''}${ui.left.session?`, and with it this computer left ${ui.left.session.host}\u2019s session ${ui.left.session.label}`:''}. Start a new team, or join one with a new link.`]:ui.left.ended?[`${ui.left.team} is deleted.`,'Nobody else was in it. This computer is on its own again, with its own sessions. Start a new team, or join one.']:[`You left ${ui.left.team}.`,ui.left.others?.length?`This computer is on its own again. ${C.list(ui.left.others)} ${ui.left.others.length===1?'is':'are'} still in ${ui.left.team}. Start a new team, or join one.`:'This computer is on its own again. Start a new team, or join one.'],
 name:()=>['Name the team.','Teammates see the name. This computer is the first in it.'],
 relay:()=>[`How ${ui.team} connects.`,`On one network, or on one VPN, computers reach each other directly. In different places they need a VPN or a relay of your own: Huddle uses no public one. A relay sees which computers connect and when, never what they say.`],
 working:()=>[`Starting ${ui.team}.`,'Making the team on this computer.'],
 restart:()=>['Huddle is starting again.',`It restarts once to join the network as ${ui.team||ui.read?.team||'the team'}. This page comes back by itself.`],
 fail:()=>['Huddle did not come back.',`${ui.team||ui.read?.team} was made before Huddle stopped. ${HUD.stoppedHow?.()||''}`],
 done:()=>[`${ui.team} has started.`,'Connect your agents, then send the link to the people you work with.'],
 'agents-done':()=>[ui.connected?.length?(ui.connected.length===1?`${ui.connected[0]} is connected.`:`${cap1(['two','three','four','five','six','seven','eight','nine'][ui.connected.length-2]||String(ui.connected.length))} agents are connected.`):`${ui.team} has started.`,ui.unfinished?.length?`${C.list(ui.unfinished)} ${ui.unfinished.length===1?'needs':'need'} one more step there. Then send the link.`:'Send the link to the people you work with.'],
 paste:()=>['Open an invitation.','Paste the line someone sent you, or their whole message. A team link or four words work here too.'],
 read:()=>ui.read.kind==='me'?[ui.read.team?`Add this computer to ${ui.read.team}.`:`Add this computer as ${ui.read.name}.`,'Type the four words your other computer showed. This computer joins as you, not as a new person.']:ui.read.kind==='words'?(ui.read.team?[`The words are for ${ui.read.team}.`,shows9()]:['Four words.','Joining asks the computer that made them. Who is in the team shows once you are in.']):[`The link is for ${ui.read.team}.`,shows9()],
 joining:()=>[ui.read.team?`Joining ${ui.read.team}.`:'Joining.',ui.read.kind==='link'?`Asking the computers on the link to let ${HUD.state?.machine||'this computer'} in.`:`Asking the computer that made the words to let ${HUD.state?.machine||'this computer'} in.`],
 /* a link cut short (a message wrapped it, a copy stopped early) starts with hd1- too: Huddle says it is damaged */
 /* what is wrong is said at the field, where it is mended: the headline stays the step's own */
 'not-link':()=>['Open an invitation.','Paste the line someone sent you, or their whole message. A team link or four words work here too.'],
 old:()=>['That link was replaced.',`Someone in ${ui.read?.team||'the team'} made a newer link, or the computer that made this one left. It no longer lets anyone in.`],
 used:()=>['Those words were used.','Four words let in one computer, once, within the hours they were made for.'],
 taken:()=>[`${ui.read.team||'The team'} has ${/^[aeiou]/i.test(ui.err.name)?'an':'a'} ${ui.err.name} already.`,`Names in a team are unique. Pick another, or join as the ${ui.err.name} you already are.`],
 other:()=>{const o=(HUD.state?.people||[]).filter(n=>n!==HUD.state?.me);return[`This computer is in ${ui.err.other}${o.length?`, with ${C.list(o.length>3?[...o.slice(0,3),`${o.length-3} more`]:o)}`:''}.`,'A computer is in one team at a time.']},
 unanswered:()=>ui.peeked?['Nobody answered these words.','Check each word with the person who gave them: a word misheard reaches no computer.']:['Those words failed.','Four words let in one computer, once.'],
 'name-bad':()=>['That name cannot be used.','A name needs letters or digits. Type another.'],
 offline:()=>[`No one in ${ui.read.team} answered.`,`Huddle asked the ${count(ui.read.computers,'computer')} the link names. None answered: they may be asleep or offline.`],
 joined:()=>mineToo()?[`This computer is in ${ui.read?.team||ui.teamData?.name||'the team'}.`,`It is one of ${C.me()||'your'}’s computers. ${ui.by||'Your other computer'} let it in, so your projects count it as yours.`]:[`You are in ${ui.read?.team||ui.team}.`,`${ui.byWho||ui.by||'Someone in the team'} let you in. ${inProj().length?`${projSaid()} The sessions in it show there.`:'Nothing is shared yet: a project decides who sees whose sessions.'}`]};
/* the projects this person is in now (someone may add them while this page is open) */
const inProj=()=>(C.view()?.projects||[]).filter(p=>p.people?.some(q=>q.me));
const projSaid=()=>{const L=inProj(),o=[...new Set(L.flatMap(p=>p.people.filter(q=>!q.me).map(q=>q.name)))];return`You are in ${C.list(L.map(p=>p.name))}${o.length?` with ${C.list(o)}`:''}.`};
const cutOff=()=>/cut off/.test(ui.err?.msg||'');
/* this computer joined as one more of a person's computers: the words said so, or, once in, its person has another */
const mineToo=()=>ui.read?.kind==='me'||!!ui.teamData?.people?.find(p=>p.me)?.machines.some(m=>!m.here)&&!!ui.teamData.people.find(p=>p.me).machines.find(m=>m.here);
/* a count in words, as a person says it: three computers */
const NUMW=['no','one','two','three','four','five','six','seven','eight','nine'],count=(n,w)=>n>=0&&n<10?`${NUMW[n]} ${w}${n===1?'':'s'}`:C.plural(n,w),cap1=t=>t.charAt(0).toUpperCase()+t.slice(1);
/* o.left: this computer just left a team. o.join: someone in a team asks to join another one (This computer, Team):
   the paste step, and joining says which team it leaves first */
S.open=o=>{if(o.left){ui.left={...o.left,people:o.left.people||(HUD.state?.people||[]).filter(n=>n!==HUD.state?.me)};ui.step='first';ui.from='left'}if(o.join){ui.left=null;ui.from=null;ui.read=null;ui.text='';ui.err=null;ui.step='paste'}};
S.head=()=>{};
/* what waits for this person, heard while a screen of a team shows (told.js): drawn again only when it changed */
const inTeam9=()=>!!HUD.state?.team&&['joined','done','agents-done'].includes(ui.step);
S.refresh=()=>{if(!inTeam9())return;const k=JSON.stringify(HUD.told?.first?.()?.keys||[]);if(k!==ui.waitKey){ui.waitKey=k;C.redraw()}};
/* the line of what waits, in this screen's own header (the page's header, where it stands on every other screen, is
   not shown here): the same words and the same way to it, the first thing only, the rest counted */
function waitLine(){const fw=inTeam9()&&HUD.told?.first?.();if(!fw)return null;const t=fw.t;
 if(fw.said&&t.key.startsWith('shown:'))HUD.screens.write?.toldShown?.([t.key.slice(6)]);
 return h('span',{cls:'jw9',role:'region','aria-label':'What waits for you','data-fy':fw.keys.join(' ')},
  h('button',{cls:'k s',on:fw.go,'aria-label':HUD.told.label(t.title+fw.when,fw.said,fw.more)},h('span',{cls:'t9'},t.title),h('span',{cls:'d9'},fw.when),fw.said?h('span',{cls:'b9'},`: ${fw.said}`):null),
  fw.more?HUD.kit.act('more',`${fw.more} more`,()=>HUD.nav.place('team'),{key:'st:more',label:`${fw.more} more things for you`}):null)}
/* the way back stands where it does on every screen: the first thing in the header's row. None where there is nowhere to
   go back to (the first screen); while Huddle works or its window waits for the code it stays in its place and does nothing */
const back9ok=()=>{const k=ui.step,to=(s,o)=>['Back',()=>go(s,{err:null,...o})],pre={name:'first',relay:'name'}[k];if(pre)return ui.making?null:to(pre);
 if(['paste','not-link','other'].includes(k))return['Back',home];
 if(['read','inv-no','invited','taken','offline','name-bad','unanswered'].includes(k))return to('paste',{inv:null,read:null});
 if(['old','used'].includes(k))return to('paste',{inv:null,read:null,text:''});
 if(k!=='session')return null;if(ui.wRun?.done&&ui.wSlow)return['Back',()=>{wayFresh();if(HUD.state?.team)HUD.nav.project();else go('first',{err:null})}];
 if(D.code('invited')||ui.wRun&&!ui.wFail)return['Back',()=>{},true];if(!HUD.state?.team)return to('first');
 return[ui.wBack?`Back to ${ui.wBack}`:'Back',()=>{ui.wPreset=ui.wRepo=null;ui.wFolder=null;ui.wst=null;if(ui.wBack)HUD.nav.project(ui.wBack);else HUD.nav.project()}]};
const home=()=>{if(HUD.state?.team){ui.read=null;ui.text='';ui.err=null;HUD.nav.place('team')}else go('first',{read:null,text:'',err:null})};
/* a step before the team exists, and what was typed in it, outlive a reload of the page (this tab only): a reload
   in the middle of naming the team does not start again from the first screen */
const KEEP9=['name','relay','paste','session'],keep9=()=>{try{if(KEEP9.includes(ui.step))sessionStorage.setItem('huddle.start',JSON.stringify({step:ui.step,name:ui.name,team:ui.team,relay:ui.relay,relayAddr:ui.relayAddr,relayUrl:ui.relayUrl,text:ui.text}));else sessionStorage.removeItem('huddle.start')}catch(e){}};
/* an invitation, a team link or four words pasted anywhere on the first screen is opened there and then: the step with the
   field for it is only for who does not know that */
const LINK9=/\bhd[12]-[A-Za-z0-9_-]{8,}/,open9=t=>{if(!nameOk9())return;go('paste',{text:t,err:null});read()};
/* four words written with spaces could be a name: Huddle reads them (here, asking nobody), and what was typed in the field
   they were pasted into comes back before they are opened */
addEventListener('paste',e=>{if(HUD.nav.where()!=='start'||ui.step!=='first'||!e.clipboardData)return;const t=e.clipboardData.getData('text').trim();
 if(LINK9.test(t)||/^[a-z]+(-[a-z]+){3}$/i.test(t)){e.preventDefault();e.stopPropagation();open9(t);return}
 if(t.length>400||(t.match(/[a-z]+/gi)||[]).length<4)return;const f=e.target.closest?.('input,textarea'),was=f?.value,name=ui.name;
 API.readLink(t).then(r=>{if(r.kind!=='words'||ui.step!=='first'||HUD.nav.where()!=='start')return;if(f?.isConnected){f.value=was;ui.name=name}open9(t)},()=>{})},true);
addEventListener('pagehide',keep9);let back9=false;const comeBack9=()=>{if(back9)return;back9=true;let v=null;try{v=JSON.parse(sessionStorage.getItem('huddle.start')||'null')}catch(e){}
 if(v&&KEEP9.includes(v.step)&&ui.step==='first'&&!ui.left&&!ui.from&&!HUD.state?.team){const{step,...rest}=v;for(const[k2,x]of Object.entries(rest))if(x!=null)ui[k2]=x;ui.step=step}};
/* the steps before a team exists are the browser's too: Back and Forward move between them inside this page, where
   before Back left the page (and Forward came back to a page that had closed). Once there is a team they do nothing
   here. Each entry is pushed by a press, as the browser asks. */
const HIST9=['first','name','relay','paste','not-link','session'];let popping9=false;
S.pasting=()=>['paste','not-link','read'].includes(ui.step);
const mark9=()=>{if(popping9||!HIST9.includes(ui.step)||HUD.state?.team)return;try{const was=window.history.state?.start;if(was===ui.step)return;
 if(was)window.history.pushState({start:ui.step},'');else window.history.replaceState({start:ui.step},'')}catch(e){}};
addEventListener('popstate',e=>{const to=e.state?.start;if(!to||!HIST9.includes(to)||HUD.state?.team||HUD.nav.where()!=='start')return;
 popping9=true;try{go(to==='not-link'?'paste':to,{err:null})}finally{popping9=false}});
const go=(step,o={})=>{Object.assign(ui,o);ui.step=step;keep9();mark9();C.redraw();if(['name','paste','read'].includes(step))readAhead();requestAnimationFrame(()=>{const f=C.$('#p9 [data-first]'),t=C.$('#p9 h1');/* the keyboard starts where the step's work is; a screen reader still hears a new headline, once */if(f){f.focus({preventScroll:true});if(t&&t.innerText!==ui.said9)C.say(t.innerText)}else t?.focus({preventScroll:true});ui.said9=t?.innerText})};
/* your colour. Nobody is drawn in ink: black is only for what waits for you. In a team: the team's. Before: the colour
   the first screen gave this computer (the first colour, which the first person in a team takes), kept while starting
   or joining; for words of one's own other computer, that person's colour: the computer that made the words says
   where they stand in the order people joined, and the first eight take the first eight colours (D.teamColours), so
   it is known before the team answers; a later one's colour depends on the whole team and keeps the first colour until
   it answers. Joining a team
   someone else started, the colour follows the order people joined: the team's computers say how many did, asked as soon
   as the link or the words are read (an older Huddle does not say). Until then it is the second, which is right for two
   people; it is never the first colour, which is that of whoever started the team. */
const JOIN9=['paste','read','not-link','old','used','taken','other','offline','unanswered','name-bad','inv-no','joining'],mine=()=>{const me=HUD.state?.me,own=ui.read?.kind==='me'?ui.read.name:null,rank=ui.read?.kind==='me'?ui.read.rank:null;/* (the team is there a moment before this person's place in it: the colour stays until the join is over) */if((!HUD.state?.team||ui.step==='joining')&&!own&&rank==null&&JOIN9.includes(ui.step)&&ui.read?.kind!=='me'){const n=ui.read?.people;return n>=1&&n<8?`var(--p${n})`:'var(--p1)'};return me&&D.LOOK[me]?D.col(me):own&&D.LOOK[own]?D.col(own):rank!=null&&rank<8?`var(--p${rank})`:'var(--p0)'};
/* motion comes once, on the first draw of a step: a redraw soon after (the team read again, a resize) goes on from where
   the motion is, never from its start, and later ones draw still */
const anim={t:0},since=()=>performance.now()-anim.t;
/* Your strand is one from step to step: on a new step it grows (or draws back) from the length, width and height it had on
   the one before, and is not drawn anew. `x0`..`x1` level at `y`, `w` wide; false when there was none before it */
let CARRY=null,LAST9=null;const carry=(p,x0,x1,y,w,still)=>{const st=ui.step,o=LAST9;if(o&&o.st!==st)CARRY={...o,st,t:performance.now()};
 if(!still)p.dataset.moves='';after9(()=>{LAST9={st,g:{x1,y,w},top:p.ownerSVGElement.getBoundingClientRect().top}});const c=CARRY,e=c?performance.now()-c.t:0;if(!c||c.st!==st)return false;if(still||e>420||C.still.matches)return true;
 p.style.vectorEffect='non-scaling-stroke';p.style.transformOrigin=`${x0}px ${y}px`;after9(()=>{const dy=c.top+c.g.y-(p.ownerSVGElement.getBoundingClientRect().top+y);p.animate([{transform:`translateY(${dy}px) scaleX(${(c.g.x1-x0)/(x1-x0)})`,strokeWidth:c.g.w+'px'},{transform:'none',strokeWidth:w+'px'}],{duration:420,delay:-e,easing:'cubic-bezier(.2,.75,.2,1)'})});return true};
const inOnce=(p,dur=1200)=>{const e=since();if(e>=dur||C.still.matches)return p;D.drawIn(p);if(e>40)p.style.animationDelay=`-${Math.round(e)}ms`;return p};

/* ---------- the restart: Huddle stops and starts again on purpose when it leaves a team or changes from one to another
   (and, before 0.1.6, whenever a team was made or joined) ---------- */
/* only a restart this screen asked for (a team started or joined here) is told as one: any other is told as itself */
S.restarting=()=>{if(!ui.making&&!['working','joining','restart'].includes(ui.step))return false;if(ui.step==='restart')return true;
 /* one wait, one screen: "Starting" stays through the restart (about five seconds), and it is told as a restart only when it takes longer than one does */
 if(ui.from!=='join'&&ui.making||ui.step==='working'){if(ui.step!=='working')go('working');setTimeout(()=>{if(HUD.nav.where()==='start'&&ui.step==='working')go('restart')},9000)}else go('restart');return true};
/* taken out of the team: by whom, the session this computer was in then, and what was being written in it, as Huddle kept them */
S.outLeft=(was,st)=>{const r=st?.removed&&st.removed.team===was?st.removed:null,se=r?.session||null,dr=se?C.drafts?.().find(d=>d.label===se.label&&d.host===se.host)?.text:null;return{team:was,others:[],out:true,by:r?.by||null,when:r?.when||null,session:se,draft:dr||null}};
S.resumed=async()=>{/* the team this page showed: HUD.state may already be the one without it (the day read again on the news, before the restart) */const shown=['done','agents-done','joined'].includes(ui.step);let was=HUD.state?.team?.name||(shown?ui.teamData?.name:null)||null;let st=null;try{st=await API.state(true)}catch(e){}if(st){HUD.state=st;HUD.nav.setMe(st.me)}
 if(!was&&shown&&st?.removed?.team)was=st.removed.team;
 /* back in no team, though this page knew one and did not leave it: a teammate took this computer out */
 if(st&&!st.team&&was&&ui.from!=='left'){go('first',{left:S.outLeft(was,st),from:'left'});return}
 if(ui.from==='left'){go('first');return}
 /* the team was made or joined from another window of this page: told from what is true, not from this window's steps */
 if(st?.team&&ui.from!=='start'&&ui.from!=='join'){ui.team=st.team.name;ui.read=null;ui.err=null;ui.from=null}
 await HUD.screens.team.prime?.();
 if(ui.from==='start'){/* (read at once and drawn once: the link does not come into its place a moment after the rest) */const[t,l]=await Promise.all([API.people().catch(()=>null),API.link(false).catch(()=>null)]);ui.agents=ui.agents||[];if(t){D.setTeam(t.people);ui.teamData=t}if(l)ui.link=l.link;
  const ag=ui.agents;if(ag.length&&!ag.some(a=>a.state==='found'))allOn();else go('done');watchTeam()}else{let t=null;try{t=await API.people()}catch(e){}ui.teamData=t;
  /* colours are the team's, the same on every screen: someone the Team screen had not read yet gets theirs now */
  if(t)D.setTeam(t.people);const me=t?.people.find(p=>p.me),here=me?.machines.find(m=>m.here);ui.by=here?.by_machine||null;/* the person whose computer it was, named as a person */ui.byWho=t?.people.find(p=>!p.me&&p.machines.some(m=>m.name===ui.by))?.name||null;
  /* no one let this computer in, and it was first: it started the team */
  if(!ui.from&&me&&!ui.by&&!t.people.some(p=>!p.me&&(p.joined||0)<(me.joined||0))){ui.from='start';go('done');loadFirstRun();return}
  if(t)peopleKey=pkey(t);go('joined');watchTeam()}};
S.failed=()=>go('fail');
/* Huddle went into a team without starting again: a page that asked for it goes on by the answer it gets; any other page
   (another tab, or a command did it) is told here */
S.entered=()=>{if(ui.making||ui.from||['working','joining','inv-joining','session'].includes(ui.step))return;S.resumed()};

/* the agents of this computer: the ones found here first, each included until left out; the ones not found, by name */
const readAgents=c=>{ui.agents=c.agents.filter(a=>a.state!=='missing').map(a=>({...a,on:true}));ui.missing=c.agents.filter(a=>a.state==='missing').map(a=>a.name);ui.service=c.service!==false};
const allOn=()=>{const ag=ui.agents;go('agents-done',{connected:ag.filter(a=>a.state==='connected').map(a=>a.name),unfinished:ag.filter(a=>a.state==='unfinished').map(a=>a.name)})};
async function loadFirstRun(){try{readAgents(await API.computer())}catch(e){ui.agents=ui.agents||[]}
 /* every agent here is connected already (Huddle set up from a workspace's start, or before): nothing to ask */
 const ag=ui.agents||[];if(ui.step==='done'&&ag.length&&!ag.some(a=>a.state==='found'))allOn();else C.redraw();
 try{ui.link=(await API.link(false)).link}catch(e){}C.redraw();watchTeam()}
/* Someone joins while this page is open: their strand comes in where the link waits. Read every few seconds while the
   first run shows, and drawn again only when what is true changed. */
let watchT=0,peopleKey='';
const pkey=t=>JSON.stringify(t.people.map(p=>[p.name,p.removed,p.online,p.keys,p.machines.map(m=>[m.name,m.online,m.via,m.compared])]));
async function readPeople(){let t=null;try{t=await API.people()}catch(e){t=null}
 /* no team to read, or one without this computer: a teammate may have taken it out while this screen shows, and the
   restart that tells the page so may have come and gone unseen (a busy computer): Huddle's state decides, at once */
 if(!t||!t.people?.some(p=>p.me)){if(!['done','agents-done','joined'].includes(ui.step))return;let st=null;try{st=await API.state()}catch(e){}if(st&&!st.team&&HUD.nav.where()==='start')await S.resumed();return}
 D.setTeam(t.people);ui.teamData=t;
 const k=pkey(t);if(k!==peopleKey){peopleKey=k;C.redraw()}}
function watchTeam(){clearTimeout(watchT);if(!['done','agents-done','joined'].includes(ui.step)||HUD.nav.where()!=='start')return;
 (document.hidden?Promise.resolve():readPeople().then(readProjects)).then(()=>{watchT=setTimeout(watchTeam,4000)})}
/* Someone adds this person to a project while the joined screen shows: the projects are read again, so that the
   screen says so (joined, inProj) within seconds, without a reload */
async function readProjects(){if(ui.step!=='joined'||HUD.nav.where()!=='start')return;try{await C.load()}catch(e){return}
 const ps=(C.view()?.projects||[]).filter(p=>p.people?.some(q=>q.me)).map(p=>p.name).join('|');if(ui.projAt!==ps){ui.projAt=ps;C.redraw()}}

/* an emptied name stays empty (ui.name ''), and the step says a name is needed: never the old one back unsaid */function toRelay(){const name=(ui.name??HUD.state?.suggest??'').trim(),team=ui.team.trim();if(!name){ui.err={msg:'Your name is empty. Type it on the line at the left: teammates see it.'};C.redraw();requestAnimationFrame(()=>C.$('#p9 [aria-label="Your name"]')?.focus());return}
 if(!okTeam(team)){ui.err={msg:'A team name is up to 32 letters, numbers, spaces and dashes.'};C.redraw();return}
 /* a Huddle that takes no relay choice (before the relay work) is asked none: the step would offer what it cannot do */
 if(!HUD.state?.relays){create();return}
 /* a test from an earlier visit says nothing about the relay now: tested again, when one was made */
 if(ui.relay==='own'&&ui.relayTest&&ui.relayTest!=='testing'){ui.relayTest=null;ui.relayMsg=null}
 go('relay',{err:null})}
/* the line that starts a relay server for the team, listening where the team will look for it: the port of the
   address typed, when it is not the relay's own 3340 (as relay::serve_line has it) */
const serveLine=(k,u)=>{const p=(/^\w+:\/\/[^/]*?:(\d+)/.exec(u||'')||/^[^/:]+:(\d+)/.exec(u||'')||[])[1];return`huddle relay serve --team ${k}${p&&p!=='3340'?` --listen 0.0.0.0:${p}`:''}`};
/* a command broken only between its words: --listen never splits at its dashes */
const cmdWords=t=>t.split(' ').flatMap((w,i)=>[i?' ':'',/^-/.test(w)?h('span',{cls:'nwr9'},w):w]);
const relayOf=()=>ui.relay==='pc'?{kind:'here',address:(ui.relayAddr||'').trim()}:ui.relay==='own'?{kind:'own',url:ui.relayUrl.trim()}:ui.relay==='none'||ui.relay==='vpn'?{kind:'none'}:null;
async function create(){const name=(ui.name??HUD.state?.suggest??'').trim(),team=ui.team.trim();if(!name){ui.err={msg:'Your name is empty. Type it on the line at the left: teammates see it.'};C.redraw();return}
 if(!/[\p{L}\p{N}]/u.test(name)){ui.err={msg:'That name cannot be used: a name needs letters or digits. Type another on the line at the left.'};C.redraw();return}
 if(!okTeam(team)){ui.err={msg:'A team name is up to 32 letters, numbers, spaces and dashes.'};C.redraw();return}
 if(ui.making)return;ui.making=true;ui.err=null;ui.from='start';D.grownAway('make');/* most often it is made before a person could read that it is: said when it takes longer; until then the dot under the button says it is at work */const sayIt=setTimeout(()=>{if(['name','relay'].includes(ui.step))go('working')},700),r=await D.ask('start',API.createTeam(team,name,false,relayOf()));if(r.ok&&!r.restart)await S.resumed();clearTimeout(sayIt);ui.making=false;if(r.ok&&!r.restart)return;if(r.ok&&!['working','restart'].includes(ui.step))go('working');
 /* the relay chosen would not take the team: said on the relay step, with what to do there, not on the name */
 if(!r.ok&&ui.relay==='own'&&/does not serve this team/.test(r.error||'')){ui.relayTest='key';go('relay',{err:null});return}
 if(!r.ok&&ui.relay&&/\brelay\b/i.test(r.error||'')){ui.relayTest=null;go('relay',{err:{msg:r.error}});return}
 if(!r.ok)go('name',{err:{msg:r.error}})}
let readT=0,readN=0;
/* Reading tells only what the link holds: the team's name and how many computers it names. Four words hold nothing to
   show before joining. */
/* what was pasted, as Huddle reads it: a team link a mail program wrapped (a space or a line break inside it) is one
   link still, so the spaces in it go; four words keep theirs (Skit Equal Scrap Cycle) */
const pasted9=()=>{const t=String(ui.text||'').trim();return/^hd1-/i.test(t)?t.replace(/\s+/g,''):t};
async function read(){clearTimeout(readT);if(invLine(ui.text))return readInv();const t=pasted9();/* the field shows the link as it is read: whole, without the space a mail program put in it */if(t!==String(ui.text||'').trim()&&/^hd1-/i.test(t))ui.text=t;if(!t)return;const n=++readN;/* quiet: what was wrong is said once, in the page's words, by the step it goes to (not the daemon's) */const r=await quiet(API.readLink(t));if(n!==readN)return;
 if(!r.ok){const why=r.why==='bad'?'not-link':r.why;go(['old','used'].includes(why)?why:'not-link',{read:null,err:{msg:r.error}});return}
 ui.read={team:r.kind==='link'?r.team:null,computers:r.computers||0,kind:r.kind,name:null,here:r.here||null,vpn:!!r.vpn};
 /* a computer already in a team is asked first whether to leave it, before anything else */
 if(r.here?.name&&r.here.name!==ui.read.team){go('other',{err:{other:r.here.name}});return}ui.err=null;
 /* four words: the computer that made them says, before joining, which team and whether they are for another computer
    of one person's (then this one joins as them, with no name to type); nothing is used by asking */
 if(r.kind==='words'&&API.peekWords){ui.read.asking=true;go('read');const p=await quiet(API.peekWords(t));if(n!==readN||ui.step!=='read')return;ui.read.asking=false;
  if(p.ok){ui.read.team=p.team||null;ui.read.people=p.people||null;if(p.person){ui.read.kind='me';ui.read.name=p.person;ui.read.rank=Number.isInteger(p.rank)?p.rank:null}go('read')}
  else if(p.why==='used'||p.why==='old')go(p.why,{read:null,err:{msg:p.error}});
  /* nobody answered: most often a word misheard (those words reach no computer), so no Join is offered for words not read */
  else if(p.why==='unanswered')go('unanswered',{tried:Date.now(),peeked:true});else go('read',{err:p.error?{msg:p.error}:null});return}
 go('read');
 /* how many joined before, for this person's colour; nothing waits for it, and no answer changes nothing */
 if(r.kind==='link'){const p=await quiet(API.peekWords(t));if(n===readN&&p.ok&&p.people>1&&ui.read&&!ui.read.people){ui.read.people=p.people;if(ui.step==='read')C.redraw()}}}
/* a refusal here has its own step that says it in the page's words: Huddle's own sentence is not announced over it */
const quiet=async p=>{try{const r=await p;if(r.restart)HUD.screens.stopped?.restart(r.restart);return{ok:true,...r}}catch(e){return{ok:false,error:e.message,why:e.why||null,answer:e.data||null}}};
/* Each refusal is told apart by Huddle (src/invite.rs, Refusal), and each has its own step here. */
/* the name to join as, and the button that says it: changed as the name is typed, not only once it is drawn again */
/* an emptied name stays empty (??): it is asked for, never put back */
/* the name on the first screen, before a way is taken: asked for where it is typed when it is empty or has no letter
   or digit, with the keyboard put there */
const nameOk9=()=>{const n=(ui.name??HUD.state?.suggest??'').trim(),msg=!n?'Type the name teammates will see, on the line at the left.':/[\p{L}\p{N}]/u.test(n)?null:'That name cannot be used: a name needs letters or digits. Type another on the line at the left.';
 if(!msg)return true;ui.err={msg,name9:1};C.redraw();requestAnimationFrame(()=>C.$('#p9 [aria-label="Your name"]')?.focus());return false};
const joinAs=()=>slug9((ui.joinName??ui.name??HUD.state?.suggest??'').trim());
const joinLabel=r=>{const n=joinAs();return n?(r?.team?`Join ${r.team} as ${n}`:`Join as ${n}`):(r?.team?`Join ${r.team}`:'Join')};
function joinWords(){const sp=document.querySelector('[data-k=join-name]'),b=document.querySelector('[data-k=join-read]');if(sp)sp.textContent=joinAs()||'the name above';const yo=document.querySelector('[data-k=join-you]');if(yo)yo.textContent=joinAs()||'you';if(b)b.textContent=joinLabel(ui.read)}
async function join(leave){const name=(ui.read.kind==='me'?ui.read.name:ui.joinName??ui.name??HUD.state?.suggest??'').trim();if(!name){ui.err={msg:'Type the name teammates will see, on the line at the left.'};C.redraw();requestAnimationFrame(()=>C.$('#p9 [aria-label="Your name"]')?.focus());return}
 if(ui.making)return;ui.making=true;ui.from='join';ui.joinCol=mine();/* (most often in at once: said when it takes longer) */const at9=ui.step,sayIt=setTimeout(()=>{if(ui.step===at9)go('joining')},700);const r=await quiet(API.joinTeam(pasted9(),name,leave,false,ui.read.kind==='me'?(ui.machine||'').trim()||null:null));
 if(r.ok){if(r.team)ui.read.team=r.team;if(!r.restart)await S.resumed();else if(ui.step===at9)go('joining');clearTimeout(sayIt);ui.making=false;return}clearTimeout(sayIt);ui.making=false;
 const w=r.why;
 if(w==='taken')go('taken',{err:{name,msg:r.error}});
 else if(w==='theirs'){ui.read.kind='me';ui.read.name=r.answer.refusal.person;go('read',{err:null})}
 else if(w==='other')go('other',{err:{other:ui.read.here?.name||'another team',msg:r.error}});
 else if(w==='offline'||w==='unanswered')go(w,{tried:Date.now(),peeked:false});
 else if(w==='old'||w==='used')go(w,{err:{msg:r.error}});
 else if(w==='bad')go('not-link',{err:{msg:r.error}});
 else if(w==='name')go('name-bad',{err:{msg:r.error}});
 else go('read',{err:{msg:r.error}})}

/* ---------- drawing ---------- */
/* the drawing's width: the page's, inside its own margins as they stand */
const innerW=narrow=>{const p=C.$('#p9'),cs=p&&getComputedStyle(p),w=p&&p.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight);return w>200?Math.floor(w):D.width()-(narrow?32:56)};
/* a computer's name (alice-studio-2) is never broken at its hyphens: each hyphenated word of a heading keeps whole */
const whole=t=>typeof t!=='string'?[t]:t.split(/([A-Za-z0-9]+(?:-[A-Za-z0-9]+)+)/).map((x,i)=>i%2&&x.length<=18?h('span',{cls:'nwr9'},x):x).filter(x=>x!=='');/* (a long name, as a team name of 32 letters can be, breaks after its hyphens rather than run out of the page) */
S.draw=()=>{const sc=C.$('#scroll'),top9=S.shown===ui.step&&sc?sc.scrollTop:0;draw9();/* the drawing is shorter until it is measured, and a page scrolled down would slip up */if(top9&&sc.scrollTop<top9)sc.scrollTop=top9};
const draw9=()=>{if(HUD.state){comeBack9();if(!window.history.state?.start)mark9()}/* a page opened after a teammate took this computer out while its Huddle was stopped: it says so first, as the page that was open does */if(ui.step==='first'&&!ui.left&&!ui.from&&HUD.state?.removed?.team&&!HUD.state.team){ui.left=S.outLeft(HUD.state.removed.team,HUD.state);ui.left.people=[];ui.from='left'}
 const k=ui.step,narrow=D.narrow(),W=innerW(narrow),st=HUD.state||{};
 /* a new step is a new page: it opens at its top, not where the button of the step before was pressed */
 if(S.shown!==k){const was=S.shown;S.shown=k;anim.t=performance.now();/* an answer to what was just pressed (a taken name, an old link) stays where it was pressed */if(was&&!['name-bad','taken','other','old','used','not-link','unanswered','offline','inv-no'].includes(k))requestAnimationFrame(()=>{for(const e of[C.$('#scroll'),document.scrollingElement])if(e)e.scrollTop=0})}
 const tight=['done','agents-done','joined','joining'].includes(k)||(k==='restart'&&ui.from==='join'),sec=h('section',{id:'start',cls:tight?'tight':WAY9.includes(k)&&!ui.left?'way9':''});
 const L=(HEAD[k]||HEAD.first)();const head=ui.left&&k==='first'?HEAD.left():L;
 const bk=back9ok();sec.append(h('div',{cls:'mark'},bk?HUD.kit.ib('toback',bk[0],bk[1],{key:'st:back',off:bk[2]}):null,h('b',{},'Huddle'),st.machine?h('span',{},`On ${ui.read?.kind==='me'||k==='joined'&&mineToo()?'a new':'this'} computer, `,h('span',{cls:'nwr9'},st.machine)):null,waitLine()),h('h1',{cls:'lede',tabindex:-1},...whole(head[0])),head[1]!=null?h('p',{cls:'lede2'},...whole(head[1])):null,/* what was being written in that session, kept to copy while this page is open */ui.left?.draft&&k==='first'?h('p',{cls:'lede2'},'What you had written there: ',h('code',{cls:'mono'},ui.left.draft)):null,['first','name','relay','paste','read','done','joined'].includes(k)?D.winNote():null);
 const dw=h('div',{id:'sdraw'});sec.append(dw);const svg=D.svg(W,440);dw.append(svg);const B=[],F=[];
 if(k==='done'||k==='agents-done')firstRun(dw,svg,B,F,W,narrow);
 else if(k==='joined'||k==='joining'||(k==='restart'&&ui.from==='join'))joinedDraw(dw,svg,B,F,W,narrow);
 else if(k==='relay')relayStep(dw,svg,B,F,W,narrow);
 else if(k==='session')sessionStep(dw,svg,B,F,W,narrow);
 else if((k==='invited'||k==='inv-joining')&&ui.inv)invitedStep(dw,svg,B,F,W,narrow);
 else fork(dw,svg,B,F,W,narrow);
 svg.append(...B,...F);D.mount(sec);for(const f of AFTER.splice(0))f()};

function fork(dw,svg,B,F,W,narrow){const k=ui.step,col=mine(),joinish=['paste','read','not-link','old','used','taken','other','offline','unanswered','name-bad','inv-no'].includes(k),choose=k==='first',startPath=['name','working','restart','fail'].includes(k);
 /* (a team nobody else was in leaves no lines behind: the first screen as it always is) */const LF=!!(choose&&ui.left?.people?.length),sp=narrow&&startPath,ch=narrow&&choose,lp=LF?(ui.left.people||[]).slice(0,4):[],gapL=narrow?9:12,
  /* after leaving: the name and its caption first, at the left edge; the faded lines of the team under them; the fork's row under those */
  meH=narrow?92:70,ybT=meH+16,ybB=ybT+Math.max(0,lp.length)*gapL,y0=LF?ybB+(narrow?38:26):narrow&&joinish?110:150,fx=sp?W*.28:ch?W*.36:narrow?W*.08:W*.34,ex=sp?W*.46:ch?W*.5:narrow?W*.2:W*.47,yu=y0-(narrow?70:100),yd=y0+(narrow?70:100);
 /* After leaving (the prototype's left): the team you left stays behind, faded, a line for each of its people in their
    colours, and this computer's strand is one of them at the left edge, then sweeps down and out of them, with a paper
    gap where it passes over the lines under it, and runs level to the fork, as on the first screen. Your name and its
    caption stand above the lines on the page's one left edge, so no line runs through a word. On a phone the lines
    run to the fork's joint, not as ticks. */
 const xb=LF?(narrow?fx-14:Math.max(240,fx*.5)):0,xn=0;
 /* who you are: typed where your name will stand, on your strand; what it is for under the strand, clear of its branches */
 /* words for another computer of one person's: the name is theirs and stands fixed */
 const own=joinish&&ui.read?.kind==='me';
 if(choose||startPath||joinish){const nm=D.field('mid','Your name',{value:own?ui.read.name:k==='taken'?ui.err.name:ui.name??HUD.state?.suggest??'',placeholder:'Type your name',input:v=>{ui.name=v;ui.joinName=v;seeAsSet(nm,v);joinWords();if(v.trim())named9()},max:32});if(startPath&&k!=='name'||k==='taken'||own)nm.disabled=true;
  /* as it will stand in the team, once typed */nm.id='nm9';nm.addEventListener('blur',()=>{const v=slug9(nm.value.trim());if(v&&v!==nm.value&&!nm.disabled){nm.value=v;ui.name=v;ui.joinName=v;seeAsSet(nm,v);joinWords()}});
  const cap=own?[h('span',{},`Your name in ${ui.read.team||'the team'}.`),' ',h('span',{},'This computer joins as you.')]:choose?[seeAsEl(nm.value)]:[h('span',{},'Your name.'),' ',seeAsEl(nm.value)];
  const nw=narrow?(joinish?W*.62-20:LF?W*.46:fx-10-xn):Math.min(fx-30-xn,320),me=D.at(h('div',{cls:'me9'+(LF?' lf9':' on9')+(narrow&&!joinish&&!LF?' wr':'')},nm,h('label',{cls:'cap',for:'nm9'},...cap)),xn,LF?0:y0-42,{w:nw});me.style.setProperty('--mine',col);dw.append(me);fitName(nm);if(!nm.disabled)penBy(nm,me)}
 if(LF){const n=lp.length,gap=narrow?9:12;
  const s0=Math.floor(n/2),ys=ybT+s0*gapL,xs=narrow?14:40,xe=narrow?Math.min(xb-10,xs+120):xs+230,d=`M4 ${ys}H${xs}`+D.curve(xs,ys,xe,y0,.55).replace(/^M[^C]*/,'')+`H${fx}`;
  lp.forEach((p,i)=>B.push(D.fibre(`M0 ${ybT+(i<s0?i:i+1)*gapL}H${xb}`,D.col(p),narrow?2.4:3,{op:.3})));
  B.push(D.halo(d,narrow?10:14),D.fibre(d,col,narrow?6:8))}
 else if(!startPath){const l=D.fibre(`M2 ${y0}H${fx}`,col,8);carry(l,2,fx,y0,8,!choose/* (it goes on in a bend there: the two would come apart) */);B.push(l)}
 /* on a phone the way not taken bends down late, so it stays clear of the caption under your name */
 const up=D.curve(fx-6,y0,ex,yu,.55),dn=D.curve(fx-6,y0,ex,yd,.55);/* both leave from under the strand's round end */
 if(choose){const pu=D.fibre(up,'var(--bar)',1.5),pd=D.fibre(dn,'var(--bar)',1.5);B.unshift(pu,pd);
  /* the two ways: filled, each with its icon that moves (docs/look.md); the strand to each lights as it is pointed at */
  const K=HUD.kit,way=(ic,word,f,key)=>{const b=K.btn(ic,word,f,{key,open:key==='way:open'});b.classList.add('fork');return b};
  const fu=D.at(way('start','Start a session',()=>{/* a team is started as someone: with no name (a workspace knows none), said here, where it is typed; a name
   Huddle cannot keep (no letter, no digit: "!!!") is said here too, never three steps on at Start */if(!nameOk9())return;wayFresh();go('session',{err:null})},'way:start'),ex+22,yu),fd=D.at(way('into','Open an invitation',()=>{if(nameOk9())go('paste',{err:null})},'way:open'),ex+22,yd);fu.dataset.first=1;
  const hov=(b,p)=>{b.onmouseenter=()=>{p.style.stroke=col;p.style.strokeWidth=5};b.onfocus=()=>{if(b.matches(':focus-visible'))b.onmouseenter()};b.onmouseleave=b.onblur=()=>{p.style.stroke='var(--bar)';p.style.strokeWidth=1.5}};hov(fu,pu);hov(fd,pd);
  if(narrow){fu.style.left=fd.style.left=ex+14+'px';}
  const cp=D.at(h('p',{cls:'cap fk9p'},'Or paste it anywhere on this page.'),ex+(narrow?14:22),yd+(narrow?32:38));dw.append(fu,fd,cp);if(ui.err)dw.append(D.at(D.bad(ui.err.msg),0,narrow?y0+64:y0+46,{w:narrow?fx-16:Math.min(fx-30,400)}));dw.style.minHeight=yd+80+'px';svg.setAttribute('height',yd+80);return}
 if(startPath){const cut=k==='restart'||k==='fail';
  if(cut){const xc=ex-(narrow?14:34);B.push(D.sweep(-2,y0,fx,xc+4,yu,null,{col}),D.fibre(`M${xc+7} ${yu-11}V${yu+11}`,col,2.5));if(k==='fail')B.push(D.fibre(`M${xc+22} ${yu}H${ex+4}`,'var(--life)',1.5));else/* the other end is away: broken off and still, until it is back */F.push(D.ring(ex+2,yu,col,6))}
  /* at work: your strand stops short of the team, whose line is not inked yet: they meet once it is made */
  else if(k==='working'){const d=`M0 ${y0}H${fx}`+D.curve(fx,y0,ex+4,yu,.55).replace(/^M[^C]*/,'')+`H${ex+30}`,to=(fx+(ex-fx)*.35)/D.long(d);B.push(D.fibre(d,'var(--bar)',1.5),D.grow('make',d,col,8,to,{ms:300,from:1}),D.light(d,8,{col,to,age:since(),after:500}))}
  else{const sw=D.sweep(-2,y0,fx,ex+4,yu,null,{col,w1:2});B.push(sw,D.fibre(`M${ex+3} ${yu}H${ex+30}`,col,2))}
  /* (it runs into the line the team's name stands on) */
  /* the other way, while it can still be taken: its words stand where it ends */if(k==='name')B.unshift(D.fibre(dn,'var(--life)',1.5));
  /* the field ends inside the page's margin, as the team's filled field on the relay step does */
  const fw=Math.min(520,W-ex-40),f=D.at(h('div',{cls:'step9'}),ex+28,yu-BIG(),{w:fw});f.style.setProperty('--mine',k==='working'?'var(--bar)':col);
  const tn=D.field('big','Team name',{placeholder:'Team name',value:ui.team,input:v=>{ui.team=v},enter:toRelay,max:32});if(k!=='name')tn.disabled=true;else tn.dataset.first=1;f.append(tn);fitName(tn,30);onStrand9(f,tn,svg,yu);
  if(k==='name'){f.append(ui.err?D.bad(ui.err.msg):null,D.row(D.btn(HUD.state?.relays?'Next':'Start the team',toRelay)));
   /* the other way stays where its branch ends */
   dw.append(D.at(SA('into','Join a team instead',()=>go('paste',{err:null})),ex+22,yd-10))}
  if(k==='restart')f.append(h('p',{cls:'cap st9look'},'Looking for Huddle every second.'));
  if(k==='fail')f.append(D.row(D.btn('Try again',()=>{go('restart');HUD.screens.stopped.retry()},'k o'),SA('file','Read what to do',()=>HUD.screens.stopped.help())));
  dw.append(f);const need=yd+(narrow?160:120);dw.style.minHeight=need+'px';svg.setAttribute('height',need);return}
 joinField(dw,B,F,{W,y0,fx,ex,yd,col,narrow})}

/* The relay, asked once by whoever starts the team. Four ways, none chosen until the person chooses: each a fine
   thread from one point under the team's strand; the chosen one is inked and its one follow-up opens under the four.
   The strand keeps one width from your name to the team's, so it bends without a kink; the team's name sits clear above
   it; the choice and Start stay in the first screen at 1440 by 900. */
const RELAY_OPT=[['pc','One of our computers',t=>`Huddle on it carries traffic for ${C.poss(t)} computers, and only theirs. It must stay on, where everyone can reach it.${HUD.state?.window?.ok===false?' This one has no screen: if it is a workspace that sleeps, pick a server instead.':''}`],
 ['own','Our own server',()=>'A relay set up once for everyone, in your cloud for example. You paste its address.'],
 ['vpn','We use a VPN, such as Tailscale',()=>'Computers on it reach each other directly. Every teammate has to be on it.'],
 ['none','None yet',()=>'Only computers on one network connect. A relay or a VPN can come later.']];
/* A VPN is no relay of Huddle's: the team's computers connect directly over it. What this computer can see of it is
   said (an address on a VPN, or none), and what a VPN such as Tailscale does through servers of its own. `mark` draws the
   short thread beside what was found; `look` reads this computer's addresses again. The row of buttons
   stands between what was found and the note. Used on This computer too. */
HUD.vpnSays=(team,mark,look)=>{const A=(HUD.state?.relayAddresses||[]).filter(a=>a.kind==='vpn'),v=A.find(a=>!a.address.includes(':'))||A[0];
 return{found:h('p',{cls:'ra9r',role:'status'},mark(!!v),v?h('span',{},h('b',{},'This computer is on a VPN, at ',h('span',{cls:'mono'},v.address),'. '),'Teammates turn on the same one before they open the team link.')
   :h('span',{},h('b',{},'Huddle sees no VPN on this computer. '),'Turn it on, then look again. Some company VPNs look like any other network: if yours is on, go ahead.',/* each look is seen, also when it finds the same */HUD.vpnLooked?` Looked again at ${C.hm(HUD.vpnLooked)}: still none.`:'')),
  look:v?null:D.btn('Look again',async()=>{await look();HUD.vpnLooked=Date.now();C.redraw()},'k o'),
  note:D.say('Tailscale\u2019s servers introduce your computers, and carry their traffic, encrypted, when two cannot connect directly. Headscale is a version you run yourself.','m')}};
/* how far the line under the team's name is below the top of its field, whatever the size of the letters */
/* the team's field lies on the strand: once drawn, its line (2px, at the bottom of the input) is moved onto y in the drawing, measured, so no step shows where the strand meets it (a rounded height leaves a pixel or so) */
const onStrand9=(el,inp,svg,y)=>after9(()=>{if(!el.isConnected||!svg.isConnected)return;const d=svg.getBoundingClientRect().top+y-(inp.getBoundingClientRect().bottom-1);if(Math.abs(d)>.01&&Math.abs(d)<6)el.style.top=(parseFloat(el.style.top)||0)+d+'px'});
const BIG=()=>{const p=D.at(h('div',{cls:'step9'}),0,0),q=h('div',{id:'start',css:'position:absolute;visibility:hidden;left:0;top:0'},p);p.append(D.field('big','',{value:'a'}));document.body.append(q);const r=p.firstChild.getBoundingClientRect().bottom-p.getBoundingClientRect().top-1;q.remove();return Math.round(r)};
function relayStep(dw,svg,B,F,W,narrow){const col=mine(),team=ui.team.trim();/* (the team's name rises beside the words, not under them: what a way asks, and the button, fit without a scroll) */if(!narrow)dw.style.marginTop='0';
 /* as on the step before: your name on your strand, which rises into the team's name; the way not taken fades down */
 const y0=150,fx=narrow?W*.28:W*.34,ex=narrow?W*.46:W*.47,yu=y0-(narrow?70:100);
 const nm=D.field('mid','Your name',{value:ui.name??HUD.state?.suggest??''});nm.disabled=true;
 const me=D.at(h('div',{cls:'me9 on9'+(narrow?' wr':'')},nm,h('span',{cls:'cap'},h('span',{},'Your name.'),' ',seeAsEl(nm.value))),0,y0-42,{w:narrow?fx-10:Math.min(fx-30,320)});me.style.setProperty('--mine',col);dw.append(me);fitName(nm);
 B.push(D.sweep(-2,y0,fx,ex+4,yu,null,{col,w1:2}),D.fibre(`M${ex+3} ${yu}H${ex+30}`,col,2));
 const tf=D.at(h('div',{cls:'step9'}),ex+28,yu-BIG(),{w:Math.min(640,W-ex-40)});tf.style.setProperty('--mine',col);const tn=D.field('big','Team name',{value:team});tn.disabled=true;tf.append(tn);dw.append(tf);fitName(tn,30);onStrand9(tf,tn,svg,yu);
 /* the four ways under the team's name (narrow: under the drawing), the team's strand bending down into them */
 const xt=narrow?-28:ex,yl=narrow?y0+80:yu;
 const box=D.at(h('div',{cls:'ra9'}),xt+28,yl+30,{w:narrow?W:Math.min(640,W-ex-40)});dw.append(box);box.style.setProperty('--mine',col);
 const L=narrow?40:64;{const q=h('p',{cls:'ra9q'},`When two of ${C.poss(team)} computers cannot reach each other directly:`);q.style.marginLeft=L+'px';box.append(q)}
 const opts=h('div',{cls:'ra9o'});opts.style.paddingLeft=L+'px';box.append(opts);
 const s2=D.svg(L,10);opts.append(s2);const paths=[],btns=[];
 RELAY_OPT.forEach(([key,t,x])=>{const on=ui.relay===key,p=D.fibre('M0 0',on?col:'var(--bar)',on?3:1.5);paths.push(p);s2.append(p);
  const b=h('button',{cls:'opt9'+(ui.relay&&!on?' off':''),'aria-pressed':String(on),'data-k':'relay:'+key,on:()=>{ui.relay=key;ui.relayTest=null;ui.relayMsg=null;ui.err=null;C.redraw();/* what the chosen way asks, and the button that starts the team, come into sight below it *//* measured once the drawing has placed it (place(true) runs a frame later), and again once what it reads (this
   computer's addresses) has come */const into=()=>{const r=C.$('#p9 .ra9f'),sc=C.$('#scroll'),over=r?r.getBoundingClientRect().bottom+36-innerHeight:0;if(sc&&over>0)sc.scrollBy({top:over,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})};setTimeout(into,80);setTimeout(into,700)}},h('b',{},t),h('span',{},x(team)));btns.push(b);
  /* once a way is chosen, another under the pointer shows thin: only the chosen one is drawn full */b.onmouseenter=b.onfocus=()=>{if(!on){p.style.stroke=col;p.style.strokeWidth=ui.relay?1.5:3}};b.onmouseleave=b.onblur=()=>{if(!on){p.style.stroke='var(--bar)';p.style.strokeWidth=1.5}};opts.append(b)});
 /* one stem leaves the team's strand where it runs into the name's line, and each way hangs from it on a soft bend */
 const lay=()=>{const ys=btns.map(b=>b.offsetTop+13),H=opts.offsetHeight,top=box.offsetTop+opts.offsetTop,y9=narrow?-14:yu-top;s2.setAttribute('height',H);s2.style.overflow='visible';
  /* the chosen way lies over the stem the others share */
  paths.forEach((p,i)=>{p.setAttribute('d',narrow?D.limb(4,y9,ys[i],L-12):D.drop(-26,y9,4,ys[i]-24)+D.limb(4,ys[i]-24,ys[i],L-12).replace(/^M[^V]*V[^C]*/,''));if(RELAY_OPT[i][0]===ui.relay)s2.append(p)});
  s2.querySelector('.join9')?.remove();s2.querySelector('circle')?.remove();
  /* narrow: the team's strand comes down to the ways, to the right of your name, above the question, then down the stem: no loose end */
  if(narrow){const r2=s2.getBoundingClientRect(),rs=svg.getBoundingClientRect(),q=box.querySelector('.ra9q')?.getBoundingClientRect(),sx=rs.left+ex+44-r2.left,sy=rs.top+yu-r2.top,hy=q?q.top-r2.top-12:y9-30,R=Math.min(20,Math.max(4,(hy-sy)/2));
   if(q&&hy-sy>2*R&&sx>4+2*R){const j=D.fibre(`M${sx} ${sy}V${hy-R}Q${sx} ${hy} ${sx-R} ${hy}H${4+R}Q4 ${hy} 4 ${hy+R}V${y9}`,col,2);j.classList.add('join9');s2.prepend(j)}else s2.append(C.sv('circle',{cx:4,cy:y9,r:4,style:`fill:${col}`}))}};
 after9(lay);
 const f=h('div',{cls:'ra9f'});f.style.marginLeft=L+'px';box.append(f);
 const st0=HUD.state||{},mark=(ok,half)=>{const m=D.svg(34,14);if(ok==='going'){m.append(D.fibre('M2 7H22','var(--bar)',1.5),D.fibre('M2 7H14',col,3),D.light('M2 7H14',3,{col,after:500,age:performance.now()-(ui.testAt||0)}),D.ring(28,7,'var(--bar)',4));return m}m.append(D.fibre('M2 7H'+(ok?26:20),ok?col:'var(--life)',ok?3:1.5,half?{dash:'1 6'}:{}));m.append(ok?half?D.ring(28,7,col,4):C.sv('circle',{cx:28,cy:7,r:4,style:`fill:${col}`}):C.sv('line',{x1:24,x2:24,y1:1,y2:13,class:'tm-cut'}));return m};
 if(ui.relay==='pc'){const mc=st0.machine||'this computer',A=st0.relayAddresses||[];if(ui.relayAddr==null)ui.relayAddr=A[0]?.address||st0.relayAddress||'';
  const KIND={network:'this network',vpn:'a VPN',public:'the internet',name:'the name used before'};
  /* as agreed: one sentence with the address in it; a list only when this computer has several addresses to choose from */
  const one=A.length<=1,fld=()=>D.field('sm mono ra9in','The address teammates reach it at',{value:ui.relayAddr,placeholder:'a name or address',input:v=>{ui.relayAddr=v;const sp=C.$('#p9 [data-k=relay-port]');if(sp)sp.textContent=`, TCP port ${port9()}.`},/* Enter starts the team, as Enter on the name went on */enter:()=>begin()});
  /* the port too: it is what a firewall must let in (a port typed with the address is the one used) */
  const port9=()=>{const m=/^[^:\s]+:(\d{1,5})$/.exec((ui.relayAddr||'').trim().replace(/^\w+:\/\//,''));return m?+m[1]:st0.relayPort||3340};
  f.append(h('p',{cls:'sent2'},'Run it on ',h('b',{},`${mc}, this computer`),/* the address ends the sentence, and the port follows the field */one?['. Teammates reach it at ',fld(),h('span',{'data-k':'relay-port'},`, TCP port ${port9()}.`)]:`. Teammates reach it on TCP port ${port9()}, at one of these:`));
  if(!one){const g=h('div',{cls:'ad9',role:'radiogroup','aria-label':'Addresses of this computer'});
   const typed=!A.some(x=>x.address===ui.relayAddr);
   A.slice(0,5).forEach(x=>{const on=ui.relayAddr===x.address;g.append(h('button',{cls:'ad9o',role:'radio','aria-checked':String(on),/* one stop for the group: the arrows move inside it */tabindex:on||typed&&x===A[0]?null:'-1','data-k':'addr:'+x.address,on:()=>{ui.relayAddr=x.address;ui.err=null;C.redraw()}},h('i',{'aria-hidden':'true'}),h('code',{cls:'mono'},x.address),h('span',{},`on ${KIND[x.kind]||x.kind}${x.interface?` (${x.interface})`:''}`)))});
   const other=h('div',{cls:'ad9o ad9t'+(typed?' on':'')},h('i',{'aria-hidden':'true'}),D.field('sm mono ra9in','The address teammates reach it at',{value:typed?ui.relayAddr:'',placeholder:'another address or name',input:v=>{const was=A.some(x=>x.address===ui.relayAddr);ui.relayAddr=v;if(was||!v)C.redraw()},enter:()=>begin()}));g.append(other);f.append(g)}
  f.append(D.say(one?`Only ${C.poss(team)} computers are let in. Whether teammates reach it shows when the first one joins; if they cannot, the Team page says who.`:`The right one is an address every teammate\u2019s computer reaches: on the same network, or over a VPN you all use. Only ${C.poss(team)} computers are let in.`,'m'))}
 if(ui.relay==='own'){const test=async()=>{const u=ui.relayUrl.trim();if(!u){ui.relayMsg='Type the relay\u2019s address first.';ui.relayTest='bad';C.redraw();return}ui.relayTest='testing';ui.testAt=performance.now();C.redraw();
   try{const r=await API.relayTest(u);ui.relayKey=r.key||null;ui.relayServes=r.serves===true;ui.relayMs=r.ms??null;ui.relayTest=r.ok?'ok':r.serves===false?'key':r.answered?'refused':'bad';ui.relayMsg=r.said||null;ui.relayWhy=r.why||null}catch(e){ui.relayTest='bad';ui.relayMsg=e.why==='missing'?'This Huddle cannot test a relay yet. It is tried when Huddle starts again.':e.message}C.redraw()};
  f.append(h('p',{cls:'sent2','data-k':'relay-at'/* (the same line, whatever stands beside the field) */},'Its address: ',D.field('sm mono ra9in','The relay\u2019s address',{value:ui.relayUrl,placeholder:'relay.example.org',input:v=>{ui.relayUrl=v;if(ui.relayTest){ui.relayTest=null;ui.relayMsg=null;C.redraw()}},enter:test}),' ',['ok','bad','refused'].includes(ui.relayTest)?null:ui.relayTest==='testing'?null:D.btn(ui.relayTest&&ui.relayTest!=='testing'?'Test again':'Test it',test,'k o s')));
  const u=ui.relayUrl.trim();
  if(ui.relayTest==='testing')f.append(h('p',{cls:'ra9r',role:'status'},mark('going'),h('span',{},`Asking ${u}.`)));
  if(ui.relayTest==='ok')f.append(h('p',{cls:'ra9r',role:'status'},mark(true),h('span',{},h('b',{},`Reached ${u}${ui.relayMs!=null?` in ${ui.relayMs} ms`:''}. `),ui.relayServes?'It is a Huddle relay, and it lets in only computers of teams set to use it.':(ui.relayMsg||'').replace(/^It answered[,.] ?/,''))));
  /* a Huddle relay that answers, and lets in only the teams it was given: it needs this team's key */
  if(ui.relayTest==='key'){const k=ui.relayKey||'',line=serveLine(k,u);f.append(h('p',{cls:'ra9r',role:'status'},mark(true,true),h('span',{},h('b',{},`It answered, and does not let ${team} in yet. `),`It is a Huddle relay, and lets in only the teams given to it, by key. Where it runs, add ${C.poss(team)} key (this computer\u2019s, the same once ${team} starts), after a comma if it serves other teams:`)),
   h('pre',{cls:'cmd9 mono'},...cmdWords(line)),D.row(copyBtn(k,'Copy the key','k o s'),copyBtn(line,'Copy the line','k o s')),D.say('Then test again here.','m'))}
  /* each way a test fails, told apart by Huddle (relay_test_why in computer.rs), in the page's words */
  const thatAddr=t=>[u,host].filter(Boolean).reduce((x,a)=>x.split(' at '+a).join(' at that address'),t).replace(/that address:\d+/,'that address');
  const host=u.replace(/^\w+:\/\//,'').replace(/[:/].*$/,''),SAID={tls:[`${u} answered, but not over https.`,'If the relay runs without TLS, write http:// before its address. If it has TLS, check the port.'],
   cert:[`${u} answered, with a certificate this computer does not trust.`,'If it is your company\u2019s own certificate, install the company\u2019s certificate authority on this computer; otherwise give the relay a certificate from a public authority.'],
   'not-relay':[`Something answered at ${u}, and it is not a Huddle relay.`,'Check the port, and that huddle relay serve runs there.'],
   address:['That is not an address.','A relay\u2019s address looks like relay.example.org, or http://10.0.0.5:3340 on your own network.'],
   name:[`No computer answers to the name ${host}.`,'Check the spelling. On a VPN, this computer needs to be connected to it.'],
   nothing:[`Nothing answered at ${u}.`,'Check that the server runs, the port, and that its firewall lets computers in.'],
   slow:[`${u} did not answer in time.`,'A firewall may drop what it does not let in. Check that it lets computers in on that port.']}[ui.relayWhy];
  if(ui.relayTest==='refused')f.append(h('p',{cls:'ra9r',role:'alert'},mark(true,true),h('span',{},h('b',{},SAID?SAID[0]+' ':`${u} answered, and said no. `),SAID?SAID[1]:(ui.relayMsg||'').slice(0,200))),D.row(D.btn('Test again',test,'k o'),SA('pass','None yet, for now',()=>{ui.relay='none';ui.relayTest=null;C.redraw()})));
  if(ui.relayTest==='bad')f.append(h('p',{cls:'ra9r',role:'alert'},mark(false),h('span',{},h('b',{},SAID?SAID[0]+' ':`${u||'The relay'} did not answer. `),SAID?SAID[1]:[/* the address is said once: in what Huddle found it is that address */thatAddr(ui.relayMsg||''),' Check the address, that the server runs, and that its firewall lets computers in.'].join(''))),D.row(D.btn('Test again',test,'k o'),SA('pass','None yet, for now',()=>{ui.relay='none';ui.relayTest=null;C.redraw()})));
  /* a relay that is not running yet is started with this team's key, which only this page can give before the team
     exists: said where the person finds out that nothing answers (docs/relay-server.md, step 1) */
  if(ui.relayTest==='bad'&&ui.relayKey&&['nothing','slow','name',undefined,null].includes(ui.relayWhy)){const k=ui.relayKey,line=serveLine(k,u);
   f.append(h('p',{cls:'say m m9t'},`Not set up yet? A Huddle relay lets in only the teams whose key it is given. Start it on the server with ${C.poss(team)} key (this computer\u2019s, the same once ${team} starts):`),h('pre',{cls:'cmd9 mono'},...cmdWords(line)),D.row(copyBtn(k,'Copy the key','k o s'),copyBtn(line,'Copy the line','k o s')))}}
 const V=ui.relay==='vpn'?HUD.vpnSays(team,ok=>mark(ok),async()=>{try{HUD.state=await API.state()||HUD.state}catch(e){}C.redraw()}):null;if(V)f.append(V.found);
 if(ui.relay==='none')f.append(D.say(`The Team page says which computers cannot connect. You add a relay later on This computer.`,'m'));
 const ready=ui.relay&&!(ui.relay==='own'&&ui.relayTest!=='ok'),begin=()=>{if(ui.relay==='pc'&&!(ui.relayAddr||'').trim()){ui.err={msg:'Type the address teammates reach this computer at first.'};C.redraw();return}create()};
 f.append(ui.err?D.bad(ui.err.msg):null,D.row(ready?D.btn(`Start ${team}`,begin):null,V?.look),V?V.note:'');
 after9(()=>{const t=Math.max(yl+30,tf.offsetTop+tf.offsetHeight+(narrow?0:18));if(!narrow&&t>yl+30){box.style.top=t+'px';lay()}const need=Math.max(box.offsetTop+box.offsetHeight+20,y0+(narrow?110:140));dw.style.minHeight=need+'px';svg.setAttribute('height',need)})}

/* the field where the link is put, and what the link says before joining */
function joinField(dw,B,F,o){const{W,y0,fx,ex,yd,col,narrow}=o,k=ui.step,r=ui.read,showTeam=r&&r.team&&r.kind==='link'&&['read','taken','offline'].includes(k),off=k==='offline';
 /* between a phone and a wide window (720 px): the team stands beside the form, as in a wide one, and is never under
    the window's end; on a phone it stands under the form */
 const mid=narrow&&W>=600,fieldTop=narrow?y0+60:yd+24,bx=mid?W*.66:narrow?56:W*.56,by=mid?y0-22:narrow?fieldTop+(k==='read'?430:300):y0-40;
 if(mid){const meet=showTeam&&!off,yT=meet?by+Math.max(1,Math.min(3,r.computers||1))*22:y0;B.push(D.fibre(meet&&yT!==y0?`M2 ${y0}H${W*.5}C${W*.57} ${y0} ${W*.57} ${yT} ${bx-16} ${yT}`:`M2 ${y0}H${W*.62}`,col,8));F.push(D.ring(meet?bx-8:W*.62+8,yT,col,5.5))}
 else if(narrow){B.push(D.fibre(`M2 ${y0}H${W*.62}`,col,8));F.push(D.ring(W*.62+8,y0,col,5.5))}else{/* once the link is read, the strand runs to its place in the team, the thin line under the team's computers, and
   its ring stands where that line begins: the name at the strand's start says whose it is */
  const meet=showTeam&&!off,yT=meet?by+Math.max(1,Math.min(3,r.computers||1))*22:yd,xe=meet?bx-8:bx-62;
  if(meet||off){B.push(D.fibre(`M${fx} ${y0}C${fx+60} ${y0} ${ex-70} ${yT} ${ex} ${yT}H${xe-8}`,col,8));F.push(D.ring(xe,yT,col,5.5))}
  /* nothing read yet, or not a link: the strand comes down to the end of the field's line, where what is pasted goes,
     and waits there in an open ring (placed again once the field stands, at its line) */
  else{const fw=Math.min(630,bx-40),xr=fw+16,at=y=>`M${fx} ${y0}C${fx+90} ${y0} ${xr-90} ${y} ${xr-8} ${y}`,y1=fieldTop+34,fb=D.fibre(at(y1),col,8),rg=D.ring(xr,y1,col,5.5);B.push(fb);F.push(rg);
   after9(()=>{const i=dw.querySelector('.step9 input'),st=dw.querySelector('.step9');if(!i||!st)return;const y=Math.round(st.offsetTop+i.offsetTop+i.offsetHeight-1);
    for(const e of fb.tagName==='path'?[fb]:fb.querySelectorAll('path'))e.setAttribute('d',at(y));rg.setAttribute('cy',y)})}}
 const mv=[];/* narrow: the team stands under the form, moved down when the form runs long */
 if(showTeam){/* only what the link holds: the team's name and the computers it names, without names */
  const tb=D.at(h('div',{cls:'team9'},h('div',{cls:'nmb'},r.team),h('small',{},off?`None of the ${count(r.computers,'computer')} on the link answered.`:r.kind==='me'?'Your other computer made these words.':`${cap1(count(r.computers,'computer'))} on the link. Their people show once you are in.`)),narrow&&!mid?0:bx,by-(mid?116:narrow?110:130),mid?{w:W-bx}:undefined);dw.append(tb);mv.push(tb);
  const n=Math.max(1,Math.min(3,r.computers||1));for(let i=0;i<n;i++){const y=by+i*22;const l=D.fibre(`M${bx} ${y}H${W-(off?22:4)}`,off?'var(--life)':'var(--dot)',off?1.5:3);B.push(l);mv.push(l);if(off){const rg=D.ring(W-14,y,'var(--dot)');F.push(rg);mv.push(rg)}}
  if(!off){const y=by+n*22,l=D.fibre(`M${bx} ${y}H${W-4}`,col,1.5);B.push(l);mv.push(l);
   /* narrow: the strand stops short, under the form, so the line is named; wide, the strand itself comes into it */
   if(narrow&&!mid){const yo=D.at(h('div',{cls:'pn','aria-hidden':'true'},h('span',{'data-k':'join-you'},joinAs()||'you')),null,y,{right:W-bx+12});dw.append(yo);mv.push(yo)}}}
 const f=D.at(h('div',{cls:'step9'}),0,fieldTop,{w:Math.min(630,mid&&showTeam?bx-36:narrow?W:bx-40)});f.style.setProperty('--mine',col);dw.append(f);
 const inp=D.field('code','Invitation, team link or four words',{placeholder:'hd2-\u2026 or the whole message',value:ui.text,max:2000,input:v=>{ui.text=v;clearTimeout(readT);/* read when typing pauses (a paste is read at once), never on each key */if(v.trim().length>12)readT=setTimeout(read,v.length-(ui.typed9||0)>8?150:1200);ui.typed9=v.length},enter:read});inp.dataset.first=1;f.append(inp);
 if(k==='paste')f.append(ui.invAsking?h('p',{cls:'cap m9t',role:'status'},'Asking the computer that made it what it is for. Nothing is used by asking.'):null,JR(JB('see','Read it',read,'jn:read',1)));
 if(k==='inv-no'){const kd=ui.err?.kind,tried=kd==='offline';f.append(D.bad((INV_NO[kd]||INV_NO.bad)()[1]),ui.err?.msg&&!INV_NO[kd]?D.say(ui.err.msg,'m'):null,JR(tried?JB('again','Try again',ui.inv?joinInv:read,'jn:again',1):JB('see','Read it',read,'jn:read',1)),tried&&ui.tried?h('p',{cls:'cap m9t'},`Tried at ${C.hm(ui.tried)}.`):null)}
 if(k==='read'&&r.kind!=='me')f.append(h('p',{cls:'say st9m'},'You join as ',h('span',{'data-k':'join-name'},joinAs()||'the name above'),', with this computer, ',h('span',{cls:'nwr9'},HUD.state?.machine||'this computer'),'.',r.team?null:' Joining shows you to everyone in the team and them to you. Nothing else is shared until a project includes you.',r.here&&!r.here.others?` This computer leaves ${r.here.name}, where it is alone.`:''),/* the link's computer is on a VPN and the team has no relay: said before joining fails, unless this computer is on one */
  r.vpn&&!(HUD.state?.relayAddresses||[]).some(a=>a.kind==='vpn')?h('p',{cls:'say st9m'},h('b',{},`${r.team||'This team'} connects over a VPN, and Huddle sees none on this computer. `),'Turn it on before you join, unless you are on the same network as whoever sent the link.'):null,r.asking?h('p',{cls:'cap m9t'},'Asking the computer that made them which team they are for.'):null,ui.err?D.bad(ui.err.msg):null,JR(/* no Join for words not read yet: the computer that made them answers first */r.asking?null:JB('into',joinLabel(r),()=>join(false),'join-read'),SA('x','Not now',()=>home())));
 /* as one more of a person's computers: the one sentence, and this computer's name in the team, which may be changed */
 if(k==='read'&&r.kind==='me'){if(ui.machine==null||ui.machineFor!==ui.text){ui.machine=HUD.state?.machine||'';ui.machineFor=ui.text}
  const mn=D.field('mid','This computer\u2019s name',{value:ui.machine,input:v=>{ui.machine=v},enter:()=>join(false),max:32});
  f.append(h('p',{cls:'say st9m'},`They let this computer into ${r.team||'the team'} as ${r.name}, as one more of your computers.`),h('div',{cls:'mt2 mc9'},mn,h('span',{cls:'cap'},`This computer\u2019s name in ${r.team||'the team'}.`)),ui.err?D.bad(ui.err.msg):null,JR(JB('into',`Join as ${r.name}`,()=>join(false),'join-me'),SA('x','Not now',()=>home())))}
 if(k==='unanswered')f.append(ui.peeked?D.say('If every word is right, their time is over or the computer that made them is offline. Ask for new words, made while that computer is online, or for the team link.','m'):[D.bad('Huddle cannot tell whether a word is misheard, their time is over, or their computer is offline.'),D.say('Check each word with the person who gave them. Or ask for new words, made while that computer is online, or for the team link.','m')],JR(ui.peeked?JB('again','Read them again',()=>{ui.peeked=false;read()},'jn:again',1):JB('again','Try again',()=>join(false),'jn:again',1)),h('p',{cls:'cap m9t'},`Tried at ${C.hm(ui.tried)}.`));
 if(k==='name-bad'){const nm=D.field('mid','Another name',{value:'',input:v=>{ui.joinName=v;ui.name=v},max:32,placeholder:'Another name'});nm.dataset.first=1;
  f.append(h('div',{cls:'mt2'},nm,h('span',{cls:'cap m9t'},'Teammates will see this name.')),JR(JB('into','Join',()=>join(false),'jn:join')))}
 if(k==='not-link')f.append(cutOff()?[D.bad('The link looks cut off: it starts as a team link does, but its end is missing.'),D.say('Copy the whole link from the message: it is one long line. If the message itself ends there, ask the person who sent it to send the link again.','m')]:/^\s*[a-z]+([\s\-]+[a-z]+){3}\s*$/i.test(ui.text||'')?[D.bad('Huddle does not know these four words.'),D.say('One of them may be misspelled. Check them with the person who sent them.','m')]:[D.bad(/^\s*https?:\/\//i.test(ui.text||'')?'This looks like a link to a chat, not an invitation.':'That is not an invitation, a team link or four words.'),D.say('An invitation starts with hd2-, a team link with hd1-, and four words look like plum-tiger-lake-orbit. Copy the whole message it came in, and paste it here.','m')],JR(JB('see','Read it',read,'jn:read',1)));
 if(k==='old')f.append(D.bad('Ask the person who sent it for the new link, and paste it here.'));
 if(k==='used')f.append(D.bad('These were used, or their hours are over.'),D.say('Ask the person who gave them to you for new ones.','m'));
 if(k==='taken'){const nm=D.field('mid',`Your name in ${r.team}`,{value:ui.joinName===ui.err.name?'':ui.joinName,input:v=>{ui.joinName=v},max:32,placeholder:'Another name'});
  nm.dataset.first=1;inp.removeAttribute('data-first');nm.oninput=()=>{ui.joinName=nm.value;const b=f.querySelector('[data-k=join-as] span');if(b)b.textContent=nm.value.trim()&&nm.value.trim()!==ui.err.name?`Join ${r.team} as ${nm.value.trim()}`:`Join ${r.team}`};
  f.append(D.say(ui.read?.kind==='words'?`If that ${ui.err.name} is you on another computer, these words are for a new person: on that computer, open Invite someone on Team, make the words under Another computer of yours, and type those here instead.`:`If that ${ui.err.name} is you on another computer, use four words from that computer instead of the link.`,'m m9t'),h('div',{cls:'mt2'},nm,h('span',{cls:'cap m9t'},`Your name in ${r.team}.`)),JR(JB('into',ui.joinName&&ui.joinName!==ui.err.name?`Join ${r.team} as ${ui.joinName}`:`Join ${r.team}`,()=>{if(!ui.joinName?.trim()||ui.joinName.trim()===ui.err.name){nm.focus();return}join(false)},'join-as')))}
 if(k==='other')f.append(D.bad(`Leave ${ui.err.other} to join ${r.team}?`),D.say(`Joining ${r.team||'that team'} takes this computer out of ${ui.err.other}: ${(()=>{const o=(HUD.state?.people||[]).filter(n=>n!==HUD.state?.me);return o.length===1?`${o[0]} stops`:o.length?C.list(o.length>3?[...o.slice(0,3),'the others']:o)+' stop':`${ui.err.other}\u2019s people stop`})()} seeing it, and you leave its projects. Coming back takes a new link from ${ui.err.other}.`,'m'),JR(JB('out',`Leave ${ui.err.other} and join ${r.team}`,()=>join(true),'jn:leave'),JB('team',`Stay in ${ui.err.other}`,()=>home(),'jn:stay',1)));
 if(k==='offline')f.append(r.vpn?D.say(`${r.team} connects over a VPN: check that it is on here.`,'m'):null,D.say('Ask the person who sent it to open Huddle on their computer, or for a new link made while they are online. Then try again.','m'),JR(JB('again','Try again',()=>join(false),'jn:again',1)),h('p',{cls:'cap m9t'},`Tried at ${C.hm(ui.tried)}.`));
 const need=Math.max(fieldTop+(narrow?380:320),by+120);dw.style.minHeight=need+'px';dw.querySelector('svg').setAttribute('height',need);
 if(narrow&&!mid&&mv.length)after9(()=>{const d=Math.max(0,f.offsetTop+f.offsetHeight+56-(by-110));if(!d)return;for(const e of mv){if(e instanceof SVGElement)e.setAttribute('transform',`translate(0 ${d})`);else e.style.top=parseFloat(e.style.top)+d+'px'}const n2=need+d;dw.style.minHeight=n2+'px';dw.querySelector('svg').setAttribute('height',n2)})}

/* the first run after starting: the agents found here join this computer's strand; the link waits on a thread for
   someone new, and whoever joins comes in on that thread, in their own colour */
/* The first run (the prototype's startDone): the agents found here at the left, each tied in with a hairline to where
   this computer's strand runs (yours when connected); what to do now just above where they meet; under the strand's
   start a hair to an open ring, where someone new comes in with the link. Whoever joined since branches from there
   too, in their own colour. */
/* one the window was asked to connect, and Huddle could not: why, in its words */
const notIn=(asked,said)=>{ui.notIn={};for(const a of ui.agents||[])if(asked.has(a.id)&&a.state==='found'){const p=a.name+': skipped (',l=String(said||'').split('\n').find(x=>x.startsWith(p));ui.notIn[a.id]=l?l.slice(p.length,-1):'Huddle wrote its settings, and they do not read back'}};
const files=a=>{const ls=(ui.files?.[a.id]||[]).map(l=>(String(l).match(/(~?\/[^\s;,]+|[A-Za-z]:\\[^\s;,]+)/)||[])[1]).filter(Boolean),out=[];
 for(const p of ls){const prev=out.length?ls[out.length-1]:null,d=q=>q.replace(/[\\/][^\\/]*$/,'');out.push(prev&&d(prev)===d(p)?p.slice(d(p).length+1):p)}return out.length?C.list(out):null};
/* the link on one line at every width: whole when it fits the column, else cut in its middle, as hd1-25ED9d6L\u2026ch0938SL4Q.
   Measured where it stands; the title and Copy the link keep it whole. */
const fitLink=(el,L)=>{if(!el||!L||!el.isConnected)return;el.textContent=L;const w=el.clientWidth;if(!w||el.scrollWidth<=w)return;
 const cw=el.scrollWidth/L.length,n=Math.max(16,Math.floor(w/cw)-1),a=Math.ceil((n-1)*.55);el.textContent=L.slice(0,a)+'\u2026'+L.slice(L.length-(n-1-a))};
/* the agents keep one order on every screen, the order they were found in: what is true of each is said in its row */
function firstRun(dw,svg,B,F,W,narrow){const col=mine(),done=ui.step==='agents-done',cd=D.code('agents'),AG=ui.agents||[],st=HUD.state||{},lock=done||!!cd||!!ui.busy9,tiny=D.width()<560;
 const noWin=st.window&&st.window.ok===false,pitch=narrow?78:70,xj=Math.round(narrow?W*.95:W*.44),xlW=Math.round(narrow?W*.7:420);
 if(!ui.agents)dw.append(D.at(D.say('Looking for agents on this computer.','m'),0,0));
 if(ui.agents&&!ui.files&&!ui.filesAsked&&AG.some(a=>a.state==='found')){ui.filesAsked=true;API.agentFiles().then(f=>{ui.files=f;C.redraw()},()=>{ui.files={}})}
 /* the agents, one under another */
 /* Every fibre ties into the trunk at one joint (xj). At 1440, as the prototype: each runs level from its name to one x,
    then one curve, level at both ends, into the joint; one with a step left stops short of it, level, in an open ring.
    On a phone there is no room for that curve: each fibre runs level from its name, bends down softly, falls in a lane
    of its own and arrives along the trunk at the joint, on an arc as wide as its lane is far from the joint. The lanes
    nest (a lower row's lane further left), so no fibre crosses another; one with a step left curls level off its lane
    short of the trunk, its ring clear of the lane inside it. A row's words stop short of every lane that passes it. */
 const onF=AG.filter(a=>a.on),isLoose=a=>done&&a.state==='unfinished',LN=new Map(),CU=new Map(),
  /* one with a step left that has a fibre that is in under it would end inside the bundle: it curls off level at its own row */
  curlOff=a=>isLoose(a)&&onF.slice(onF.indexOf(a)+1).some(q=>!isLoose(q)),LF=onF.filter(a=>!curlOff(a)),hL=tiny?26:30,rc=tiny?10:12,rt=tiny?16:20;
 if(narrow){const g0=tiny?12:16,wide=(R,h)=>R<=h?R:Math.sqrt(R*R-(R-h)*(R-h));let R=0;
  LF.forEach((a,j)=>{if(!j)R=tiny?30:40;else{const Rp=LN.get(LF[j-1]);R=Rp+g0;
    /* past a loose end: wide enough to clear its curl */if(isLoose(LF[j-1]))while(wide(R,hL+rc)<Rp+10)R+=2;
    /* a loose end: its ring clear of the arc inside it */if(isLoose(a))R=Math.max(R,Math.ceil(wide(Rp,hL))+rc+22)}
   LN.set(a,R)});
  /* one that curls off at its row: its ring clear of the lanes above it, its words short of its curl */
  for(const a of onF.filter(curlOff)){const up=Math.max(0,...AG.slice(0,AG.indexOf(a)).filter(q=>LN.has(q)).map(q=>LN.get(q))),xe=xj-up-17;CU.set(a,{xs:xe-30,xe})}}
 const laneMax=i=>Math.max(0,...AG.slice(0,i+1).filter(a=>LN.has(a)).map(a=>LN.get(a))),clear=R=>Math.round(xj-R-(tiny?14:18));
 const rowW=a=>CU.has(a)?Math.min(xlW,CU.get(a).xs-10):narrow&&laneMax(AG.indexOf(a))?Math.min(xlW,clear(laneMax(AG.indexOf(a)))):xlW,allW=narrow&&onF.length?clear(laneMax(AG.length)):1e9;
 const rows=AG.map((a,i)=>{const txt=a.on?(done?(a.state==='unfinished'?stepLeft(a):/* restarting is asked only of sessions that are open: Claude Code's are known, the others' are not */(a.open===0?'Connected.':a.open>0?`Connected. Restart its ${a.open===1?'open session':a.open+' open sessions'}: they get Huddle once they start again.`:'Connected. Sessions of it already open get Huddle once they start again.')):ui.busy9==='doing'||cd?.doing?STEP9[stepOf(a)]:a.state==='connected'?'Connected already.':a.state==='unfinished'?stepLeft(a):files(a)||'Found on this computer.')
   :(done&&ui.notIn?.[a.id]?`Not connected: ${ui.notIn[a.id]}.`:done?'Left out. Connect it later from This computer.':lock?'Left out.':'Left out. Press to include.');
  const nb=D.at(h(lock?'div':'button',{cls:'agp'+(a.on?'':' out')+(done&&a.on&&a.state==='unfinished'?' w':''),'aria-pressed':lock?null:String(!!a.on),'data-k':'ag:'+a.id,on:lock?null:()=>{a.on=!a.on;C.redraw()}},h('b',{},a.name),h('span',{},txt)),0,0,{w:rowW(a)});
  if(!lock&&i===0)nb.dataset.first=1;dw.append(nb);return{a,nb,txt}});
 /* the agents not found here: one line under the ones found */
 const miss=ui.missing||[];let mi=null;
 if(miss.length&&!done){const few=ui.missAll||miss.length<=3,names=few?miss:miss.slice(0,2);
  mi=D.at(h('p',{cls:'ag9miss'},AG.length?'Not found here: ':'Huddle works with ',C.list(few?names:[...names,`${miss.length-2}\u00a0more`]),few?'.':'',few?null:' ',few?null:h('span',{cls:'nwr9'},SA('more','Name them',()=>{ui.missAll=true;C.redraw()}))),0,0,{w:narrow?Math.min(xlW,allW):Math.max(xlW,Math.min(500,xj-60))});dw.append(mi)}
 if(AG.length===0&&ui.agents){mi=mi||D.at(h('p',{cls:'ag9miss'}),0,0,{w:Math.min(560,W)});if(!mi.isConnected)dw.append(mi);mi.prepend('No agent was found on this computer. Install one, then connect it from This computer. ')}
 /* what to do now */
 const cz=D.at(h('div',{cls:'cz'}),narrow?0:xj+34,0,{w:narrow?Math.min(Math.round(W*.74),allW):Math.min(560,W-xj-40)});dw.append(cz);
 const on=AG.filter(a=>a.on&&a.state==='found');
 if(done)cz.append(h('div',{cls:'row9 jn-b'},D.btn('Open the team',()=>HUD.nav.place('team'),'k o'),SA('plus','Make a project',()=>HUD.screens.day.newProject())));
 else if(ui.busy9==='doing'||cd?.doing){const q=AG.filter(a=>a.on),n=q.filter(a=>stepOf(a)==='in').length;follow9('agents');cz.append(D.doing('Connecting your agents.',saidIn(n,q.length),true))}
 else if(ui.busy9)cz.append(D.doing('Looking at your agents\u2019 settings.','Huddle\u2019s window opens in a moment.',true));
 else if(cd)cz.append(D.wcode(cd.code,'It lists the same files. Nothing is written until you confirm there.',()=>D.hide('agents')));
 else cz.append(ui.agentsNo?h('p',{cls:'say m',role:'status'},ui.agentsNo):null,h('div',{cls:'row9 jn-b'},D.win(D.btn(on.length?'Connect '+(on.length>2?`all ${['three','four','five','six','seven','eight','nine'][on.length-3]||on.length}`:C.list(on.map(a=>a.name))):'Connect nothing yet',connect),'screen'),noWin?SA('pass','Go on without them',()=>go('agents-done',{connected:[],unfinished:[]})):null),
   noWin?null:h('div',{cls:'m9t'},HUD.kit.sw({key:'st:service',word:'Start Huddle when you log in',sub:'In the background',on:!!ui.service,set:v=>{ui.service=v;C.redraw()}})));
 /* this computer's strand, in the team since it began */
 const pn=h('div',{cls:'pn'},ui.team+' ',h('span',{},`since ${C.hm(st.team?.since||ui.teamData?.since||Date.now())}, ${st.machine||ui.machine||'this computer'}`));dw.append(pn);
 /* whoever joined since, then someone new with the link: each branches from the strand's start to an open ring */
 const x1=Math.round(W*.06),xr=Math.round(narrow?W*.16:W*.14),bx=xr+(narrow?16:22),bw=narrow?W-bx:Math.min(760,W-bx-8),lead=others().length>0,cdC=D.code('compare-run');
 const joined=others().map(p=>{const pc=D.col(p.name),m=p.machines[0]||{},onl=p.machines.some(x=>x.online);
  const via=D.way(m,Date.now());
  const blk=D.at(h('div',{cls:'lk9 jn9'},h('b',{},p.name),h('span',{},`joined at ${C.hm(p.joined)} on ${p.machines.map(x=>x.name).join(' and ')}. `,onl?(via?`Reached ${via}.`:'Here now.'):`Away since ${C.hm(m.since||m.seen||p.joined)}.`,p.keys==='verified'?' Words compared.':'')),bx,0,{w:bw});
  if(ui.cmpWho===p.name&&ui.cmp&&!cdC)blk.append(h('p',{cls:'say b m9t'},`Compare words with ${p.name}, by voice or in person.`),...wordsBlock(ui.cmp,p.name),D.row(D.btn('They all match',async()=>{await D.ask('compare-run',API.compare(p.name,ui.cmp.digest))}),D.btn('They do not',()=>{ui.cmpBad=true;C.redraw()},'k o'),SA('clock','Later',()=>{ui.cmp=null;C.redraw()})),ui.cmpBad?h('div',{cls:'sure'},h('p',{},`Then someone may be in ${ui.team} as ${p.name}. Tell ${p.name} another way, and give no one access until you know.`)):null);
  else if(cdC&&ui.cmpWho===p.name)blk.append(D.wcode(cdC.code,'The window shows the words and computers again.',()=>D.hide('compare-run')));
  else blk.append(D.row(D.btn(`Make a project with ${p.name}`,()=>HUD.screens.day.newProject(p.name)),p.keys!=='verified'?D.win(D.btn(`Compare words with ${p.name}`,async()=>{try{ui.cmp=await API.keys(p.name);ui.cmpWho=p.name;ui.cmpBad=false;C.redraw()}catch(e){C.alert9(e.message)}},'k o')):null),
   h('p',{cls:'say m m9t'},`A project decides who sees whose sessions: until one includes you both, ${p.name} sees only that you are in ${ui.team}.`));
  dw.append(blk);return{blk,pc,name:p.name,onl}});
 const lk=D.at(h('div',{cls:'lk9'}),bx,0,{w:bw});dw.append(lk);lk.append(h('b',{cls:'nmn'},lead?'Someone else':'Someone new'));
 /* words work once: retired here the moment someone comes in with them, as on Team (team.js), with new ones a press away */
 {const by=ui.words?.id?others().find(q=>q.machines.some(m=>m.invite===ui.words.id)):null;if(by){ui.wordsUsed={name:by.name,at:(by.machines.find(m=>m.invite===ui.words.id)||{}).joined||Date.now()};ui.words=null}}
 if(!ui.words&&ui.wordsUsed)lk.append(D.say(`${ui.wordsUsed.name} used the four words at ${C.hm(ui.wordsUsed.at)}. They worked once and no longer do.`,'m'),D.row(SA('again','Four new words',async()=>{const r=await D.ask('words',API.invite(false,24));if(r.ok&&r.words){ui.words={words:r.words,hours:r.hours||24,id:r.id||null};ui.wordsUsed=null;C.redraw()}})));
 if(ui.words)lk.append(h('p',{cls:'code9b w mono'},ui.words.words),D.say(`Give these to one person. They work once, within ${ui.words.hours} hours, while this computer is online.`,'m'),D.row(copyBtn(ui.words.words,'Copy the words','k o'),SA('link','The link instead',()=>{ui.words=null;C.redraw()})));
 else lk.append(h('p',{cls:'link9 one mono',title:ui.link||null,'data-link':ui.link||null},ui.link||'Getting the link.'),D.row(ui.link?copyBtn(ui.link,'Copy the link',done&&!lead?'k':'k o'):null,SA('person','Four words for one person instead',async()=>{const r=await D.ask('words',API.invite(false,24));if(r.ok&&r.words){ui.words={words:r.words,hours:r.hours||24,id:r.id||null};ui.wordsUsed=null;C.redraw()}})),D.say(`Anyone with it can join ${ui.team}, so send it privately.${ui.relay==='vpn'?' They turn on your VPN first.':''}`,'m'));
 /* placed from the heights: estimated first, measured once they stand */
 const g=C.sv('g',{}),gf=C.sv('g',{});B.push(g);F.push(gf);
 const place=m=>{g.replaceChildren();gf.replaceChildren();let yy=18;const ys=[];
  for(const r of rows){ys.push(yy);r.nb.style.top=yy-16+'px';yy+=Math.max(pitch,(m?r.nb.offsetHeight:28+20*Math.ceil(r.txt.length*7.4/(xlW-10)))+22)}
  if(mi){mi.style.top=yy-16+'px';yy+=(m?mi.offsetHeight:24)+22}
  const czH=m?cz.offsetHeight:cd?110:90,up=cd&&!cd.doing?44:0;let yS;
  if(narrow){cz.style.top=yy+'px';yS=yy+czH+70}else{yS=Math.max(yy+(rows.length?72:40),czH+40+up);/* the code stands clear of the team's name, as agreed */cz.style.top=yS-26-czH-up+'px'}
  const fib=rows.map((r,i)=>({r,y:ys[i]})).filter(f=>f.r.a.on),K=.5523;
  fib.forEach(f=>{f.x0=(m?f.r.nb.querySelector('b').offsetWidth:f.r.a.name.length*12)+18});
  const xl=Math.max(Math.min(xlW+20,xj-160),...fib.map(f=>f.x0+40));
  const i9=f=>fib.indexOf(f),path=f=>{const y=f.y,x0=f.x0;
   if(!narrow){if(!isLoose(f.r.a))return{d:`M${x0} ${y}H${xl}`+D.curve(xl,y,xj,yS,.6).replace(/^M[^C]*/,'')};
    if(curlOff(f.r.a)){const xe=xl+36,ye=y+28;return{d:`M${x0} ${y}H${xl}C${xl+22} ${y} ${xe-22} ${ye} ${xe} ${ye}`,ring:[xe+2,ye]}}
    /* two with a step left stop one beside the other */const xe=xj-84-fib.filter(q=>isLoose(q.r.a)).indexOf(f)*26,ye=yS-30;return{d:`M${x0} ${y}H${xl}C${xl+(xe-xl)*.6} ${y} ${xe-50} ${ye} ${xe} ${ye}`,ring:[xe+2,ye]}}
   if(CU.has(f.r.a)){const{xs,xe}=CU.get(f.r.a),ye=y+24;return{d:`M${x0} ${y}H${xs}C${xs+18} ${y} ${xe-18} ${ye} ${xe} ${ye}`,ring:[xe+2,ye]}}
   const R=LN.get(f.r.a),xv=xj-R,r1=Math.min(rt,Math.max(4,xv-x0-6)),top=`M${x0} ${y}H${xv-r1}C${xv-r1+K*r1} ${y} ${xv} ${y+r1-K*r1} ${xv} ${y+r1}`;
   if(isLoose(f.r.a)){const yc=yS-hL-rc;return{d:top+`V${yc}C${xv} ${yc+K*rc} ${xv+rc-K*rc} ${yS-hL} ${xv+rc} ${yS-hL}`,ring:[xv+rc+2,yS-hL]}}
   return{d:top+`V${yS-R}C${xv} ${yS-R+K*R} ${xj-K*R} ${yS} ${xj} ${yS}`}};
  fib.forEach(f=>{const a=f.r.a,{d,ring}=path(f);
   if(ring){const l=D.fibre(d,col,3);l.dataset.g='grow:ag:'+a.id;g.append(D.halo(d,8,20),l);gf.append(D.ring(ring[0],ring[1],col,{r:5}))}
   /* no paper edge round these: they never cross, and run into the team's line together */
   else if(done||a.state==='connected'){const l=D.fibre(d,col,4);l.dataset.g='grow:ag:'+a.id/* (the same strand it was while it grew) */;g.append(done&&m&&!ui.grew?inOnce(l):l)}
   else if(ui.busy9==='doing'||cd?.doing){/* confirmed: every line stands thin in your colour, as with the code. The one Huddle is at draws itself in over it,
       slower the longer it takes, and reaches the team's line only once it is connected; one that waits its turn stays thin */
    const s=stepOf(a),on={waits:.3,read:.4,turn:.5,write:.75,in:1}[s];
    g.append(D.fibre(d,'var(--bar)',1.4));if(on)g.append(D.grow('ag:'+a.id,d,col,4,on,{ms:s==='in'?420:280,wait:s==='in'?i9(f)*90:0}));
    if(s==='write'||s==='read')g.append(D.light(d,4,{col,to:on,age:performance.now()-(ui.writes??=performance.now()),after:700}))}
   /* asked: your strands set out for the team and stop well short of it: Huddle's window has to be answered first */
   else if(ui.busy9||cd)g.append(D.fibre(d,'var(--bar)',1.4),D.grow('ag:'+a.id,d,col,4,cd?.3:.15,{ms:280,wait:i9(f)*60}),cd?D.light(d,4,{col,to:.3,after:900,age:performance.now()-(ui.asks9??=performance.now())}):'');
   else g.append(D.fibre(d,'var(--bar)',1.4))});
  g.append(D.fibre(`M6 ${yS}H${W-4}`,col,6));gf.append(D.pin(6,yS,null,{r:5,col}));pn.style.top=yS-22+'px';/* a long team name: when and where go under it, so the label stays inside the page and clear of the lines coming down to the strand */after9(()=>{if(pn.isConnected&&pn.offsetLeft+pn.offsetWidth>W-150){pn.classList.add('two');pn.style.top=yS-12+'px'}});
  let yN=yS+(narrow?70:96);/* each branch leaves the trunk at a joint of its own, never on another: the one that goes deepest (Someone else)
     leaves first, each one above it a step further right, so the curves nest and never cross */
  const nB=joined.length+1,x1b=narrow&&nB>1?14:x1,stB=nB>1?Math.min(24,(xr-6-x1b)*.5/(nB-1)):0,jx=r=>x1b+(nB-1-r)*stB;
  const branch=(y,c,w,r)=>{/* from under the trunk, which stays whole */g.prepend(D.fibre(D.curve(jx(r),yS,xr-6,y,.5),c,w))};
  const ends=[];for(const j of joined){j.blk.style.top=yN-15+'px';ends.push([yN,j]);yN+=(m?j.blk.offsetHeight:150)+46}
  lk.style.top=yN-15+'px';branch(yN,'var(--dot)',1.5,nB-1);gf.append(D.ring(xr,yN,'var(--dot)'));
  ends.forEach(([y,j],r)=>{branch(y,j.pc,2.4,r);gf.append(D.ring(xr,y,j.name,{r:5}))})
  const Hh=Math.max(yN-15+(m?lk.offsetHeight:150)+30,yS+60);svg.setAttribute('height',Hh);dw.style.minHeight=Hh+'px'};
 place(false);after9(()=>{fitLink(lk.querySelector('.link9.one'),ui.link);place(true)})}
/* an agent connected with a step left: the step, as the checks say to do it */
/* after the colon the sentence goes on in lower case, unless it begins with a name (Codex, Claude Code, Huddle) */
const lc1=t=>/^(If|In|Start|Type|Open|Run|Restart|Choose|Press|Then|Once|When|Quit|Close|Go|Add|Allow|Trust|Approve|Use)\b/.test(t)?t[0].toLowerCase()+t.slice(1):t;
const stepLeft=a=>{const t=a.problems?.[0]?.todo;return t&&!/`/.test(t)?`One step left: ${lc1(t.replace(/\.$/,''))}.`:a.note||'One step left there.'};
/* the people in the team besides you, in the order they joined */
const others=()=>(ui.teamData?.people||[]).filter(p=>!p.me&&!p.removed).sort((a,b)=>(a.joined||0)-(b.joined||0));
const saidIn=(n,all)=>n?n===all?'Done. Reading them back.':`${cap1(NUMW[n]||String(n))} of ${NUMW[all]||all} connected.`:'Huddle writes each one\u2019s settings and reads them back.';
/* how far one being connected is, as Huddle says it (`/api/agents/progress`), asked while the connecting goes on */
const STEP9={waits:'Next.',read:'Reading its settings.',turn:'Settings read.',write:'Connecting.',in:'Connected.',not:'Not connected.'},/* until Huddle's first answer the first one asked for is the one it is at: its words never change for one frame */
 stepOf=a=>a.state==='connected'?'in':ui.steps?.[a.id]||(!Object.keys(ui.steps||{}).length&&a===(ui.agents||[]).find(x=>x.on&&x.state==='found')?'read':'waits');
let following9=false;async function follow9(where){if(following9)return;following9=true;ui.steps={};const t0=Date.now();
 while(Date.now()-t0<120000&&(ui.busy9==='doing'||D.code(where)?.doing)){const x=await API.connectProgress().catch(()=>null);if(x&&JSON.stringify(x)!==JSON.stringify(ui.steps)){ui.steps=x;ui.grew=true;C.redraw()}await new Promise(f=>setTimeout(f,120))}following9=false}
async function connect(){ui.grew=false;ui.writes=ui.asks9=null;D.grownAway('ag:');ui.agentsNo=null;const ids=(ui.agents||[]).filter(a=>a.on&&a.state==='found').map(a=>a.id);if(!ids.length){go('agents-done',{connected:[],unfinished:[]});return}
 ui.busy9='ask';C.redraw();const r=await D.ask('agents',API.connectAgents(ids,ui.service?true:null));ui.busy9=null;if(r.ok&&!r.confirm)afterConnect();else{if(!r.ok)ui.agentsNo=r.error||null;C.redraw()}}
/* read again once Huddle has written the agents' files; until then the screen says it is connecting. One asked for that
   still reads as only found is read twice more, and is then said not to be connected, with why: never left out */
async function afterConnect(said){ui.busy9='doing';C.redraw();const asked=new Set((ui.agents||[]).filter(a=>a.on&&a.state==='found').map(a=>a.id));
 for(let i=0;i<3;i++){try{const c=await API.computer();ui.agents=c.agents.filter(a=>a.state!=='missing').map(a=>({...a,on:a.state!=='found'}))}catch(e){}
  if(!(ui.agents||[]).some(a=>asked.has(a.id)&&a.state==='found'))break;await new Promise(r=>setTimeout(r,250))}
 ui.busy9=null;notIn(asked,said);const ag=ui.agents||[];go('agents-done',{connected:ag.filter(a=>a.state==='connected').map(a=>a.name),unfinished:ag.filter(a=>a.state==='unfinished').map(a=>a.name)})}
S.confirmed=(where,s)=>{/* not connected: said on the screen, beside the button to try again */const no=s.state!=='confirmed'?String(s.message||'The window was closed.').replace(/^Nothing was recorded/,'Not connected'):null;if(where==='agents'||where==='agents-join')ui.agentsNo=no;if(where==='agents'&&s.state==='confirmed')afterConnect(s.message);else if(where==='agents-join'&&s.state==='confirmed')joinedConnected(s.message);else if(where==='compare-join'&&s.state==='confirmed'){ui.compared=true;ui.cmp=null;C.redraw()}else if(where==='compare-run'&&s.state==='confirmed'){ui.cmp=null;readPeople().then(C.redraw)}else C.redraw();/* said here, at the agents' row: the page does not say it again under the button */return!!no&&(where==='agents'||where==='agents-join')};
/* the same on the joined screen */
async function joinedConnected(said){const asked=new Set((ui.agents||[]).filter(a=>a.state==='found').map(a=>a.id));ui.busy9='doing';C.redraw();try{readAgents(await API.computer())}catch(e){}ui.busy9=null;notIn(asked,said);ui.joinedAgents=true;C.redraw()}
const onSaid=()=>{const A=ui.agents||[],on=A.filter(a=>a.state==='connected'||a.state==='unfinished'),no=A.filter(a=>ui.notIn?.[a.id]);return[on.length?`${C.list(on.map(a=>a.name))} ${on.length===1?'is':'are'} connected`:'',...no.map(a=>`${a.name} is not connected: ${ui.notIn[a.id]}`)].filter(Boolean).join('. ')};
/* A link shown shortened (fitLink, Team's twoLines) carries its whole text: when the browser does not let the page copy,
   it stands whole where it was, selected, so one key copies it; and copying any part of the shortened one copies it whole. */
const whole9=text=>{const el=[...document.querySelectorAll('[data-link]')].find(x=>x.dataset.link===text&&x.offsetParent);if(!el)return false;
 el.textContent=text;el.classList.remove('one');el.classList.add('whole9');const r=document.createRange();r.selectNodeContents(el);const s=getSelection();s.removeAllRanges();s.addRange(r);return true};
document.addEventListener('copy',e=>{const s=getSelection(),el=s?.anchorNode&&(s.anchorNode.nodeType===1?s.anchorNode:s.anchorNode.parentElement)?.closest?.('[data-link]');
 if(el&&el.contains(s.focusNode)&&el.textContent!==el.dataset.link){e.clipboardData.setData('text/plain',el.dataset.link);e.preventDefault()}});
const copyBtn=(text,label,cls)=>D.btn(label,e=>{const b=e.currentTarget;const no=()=>{const w=whole9(text);b.textContent=w?(HUD.state?.os==='mac'?'Press Command C':'Press Control C'):'Select it and copy';C.say(w?'This browser did not let the page copy. It is selected whole: press Control C, or Command C on a Mac.':'This browser did not let the page copy. Select the text and copy it.')};
 if(!navigator.clipboard?.writeText){no();return}navigator.clipboard.writeText(text).then(()=>{b.textContent='Copied';C.say('Copied');/* true for a moment, then the button is itself again */setTimeout(()=>{if(b.textContent==='Copied')b.textContent=label},4000)},no)},cls);
D.copyBtn=copyBtn;

/* joining: your strand goes into the team, through the computer that let it in */
/* In the team (the prototype's joinIn): what Huddle knows of a team the moment you are in it. Each computer is a line
   from when it joined (who let whom in is signed, with a time); a person's lines meet at the name. A computer that is
   away ends in an open ring where it was last seen, then a grey hair to now. Yours comes in now, from above, touching
   the computer that let it in. The clock fits the team: its days and then today for a team older than a day and a
   half, the hours for a younger one, so a team that began ten minutes ago is not drawn as one point. */
function joinedTime(dw,svg,B,F,W,narrow){const t=ui.teamData,second=mineToo(),st=HUD.state||{},now=Date.now(),tiny=D.width()<560;
 const live=t.people.filter(p=>!p.removed),meP=live.find(p=>p.me),here=meP?.machines.find(m=>m.here),comes=!!here;
 const inv=here?.by_machine?live.find(p=>p.machines.some(m=>m.name===here.by_machine)):null;
 /* in the order they joined; you right under the person whose computer let you in */
 let ps=live.slice().sort((a,b)=>(a.joined||0)-(b.joined||0));
 if(!second&&meP&&inv&&inv!==meP){ps=ps.filter(p=>p!==meP);ps.splice(ps.indexOf(inv)+1,0,meP)}
 const lines=p=>p.machines.filter(m=>!(comes&&m.here)),seen=m=>m.online||m.here?null:(m.since||m.seen||null);
 const all=live.flatMap(p=>[p.joined,...p.machines.flatMap(m=>[m.joined,seen(m)])]).filter(Boolean);
 const t0=all.length?Math.min(now,...all):now,DAY=864e5,long=now-t0>1.5*DAY;
 const nameW=tiny?110:narrow?190:Math.min(420,Math.round(W*.3)),nameX=W-nameW,nowX=nameX-(narrow?26:44),meetX=nameX-(narrow?10:16),x0=8;
 const date=ms=>new Date(ms).toLocaleDateString('en-GB',{day:'numeric',month:'short'}),mid0=new Date(now).setHours(0,0,0,0);
 const when=ms=>ms>=mid0?C.hm(ms):date(ms),xa=nowX-(tiny?56:narrow?96:140);
 /* the words over where your strand starts: no date of the clock under them */
 /* one more of your own computers starts just above your own row, wherever that is, and crosses nobody's */
 const own=second&&comes?ps.indexOf(meP):0,evW=comes&&!(own>0)?(narrow||!here.by_machine?here.name.length*8:(here.name.length+here.by_machine.length+18)*6.4):0,clear=comes&&!(own>0)?xa-12-evW-30:1e9;
 /* the clock */
 let X,gapX=null,tS=null;const L=[[nowX,C.hm(now),'now']];
 if(long){const TW=tiny?60:narrow?100:150,tx0=nowX-TW,todayEv=all.filter(ms=>ms>=mid0);
  const tA=Math.max(mid0,Math.min(mid0+8*36e5,now-36e5,...todayEv)),xd1=tx0-(narrow?12:22);
  const XD=ms=>x0+Math.max(0,ms-t0)/Math.max(1,tA-t0)*(xd1-x0),XT=ms=>tx0+(ms-tA)/Math.max(1,now-tA)*TW;
  X=ms=>ms>=tA?XT(ms):Math.min(xd1,XD(ms));gapX=tx0-(narrow?6:11);
  L.push([XD(t0),date(t0),'st']);if(!tiny)L.push([tx0,'Today','st']);
  const days=(tA-t0)/DAY,step=[1,2,7,14,28,56,91,182,365,730].find(s=>(xd1-x0)*s/days>=(narrow?90:130))||730,d0=new Date(t0).setHours(0,0,0,0);
  for(let k=1;;k++){const ms=new Date(d0).setDate(new Date(d0).getDate()+k*step);if(ms>=tA)break;const x=XD(ms);if(x<Math.min(clear,tx0-(narrow?60:90)))L.push([x,date(ms)])}}
 else{/* a young team: the clock runs from just before the first join to now, whatever that is, so a team of a
     few seconds fills the width as a team of a few hours does. The first label is the first join itself. */
  /* the clock starts just before the first join, however young the team: a team of a few seconds starts its line at the left edge too */const span=Math.max(1000,now-t0);let tA=t0-span*.06;
  const tz=new Date(t0).getTimezoneOffset()*60000,M=60000,step=[1,2,5,10,15,20,30,60,120,180,240,360,720].find(s=>(nowX-x0)*s*M/(now-tA)>=(narrow?80:110))||720;
  /* the clock is one scale: every time written stands at that time (a 22:55 written where it is really 22:55:40,
     beside a 22:56, makes the minutes look unequal). So it starts on a whole minute of its step where that costs
     little width, and is written there; else its start is not written, and the ticks and now carry the clock */
  const g=Math.floor((t0-tz)/(step*M))*step*M+tz,onGrid=t0-g<=span*.5;if(onGrid)tA=Math.min(tA,g);tS=tA;X=ms=>x0+(Math.max(tA,ms)-tA)/(now-tA)*(nowX-x0);
  const room=narrow?76:90,ticks=[];for(let ms=Math.ceil((t0-tz+1)/(step*M))*step*M+tz;ms<now;ms+=step*M){const l=new Date(ms),mn=!l.getHours()&&!l.getMinutes(),x=X(ms),tx=mn?date(ms):C.hm(ms);
   if(x-X(onGrid?g:t0)>room&&nowX-x>room&&tx!==C.hm(now)&&tx!==C.hm(onGrid?g:t0))ticks.push([x,tx])}
  if(onGrid&&C.hm(g)!==C.hm(now))L.push([X(g),C.hm(g),'st']);L.push(...ticks)}
 /* the rows */
 /* few people get the room of the prototype's five: rows further apart (at most twice), so two people fill the screen as five do */
 const n=ps.length,few=n<=2,P0=narrow?58:66,P=n<5?Math.min(2*P0,Math.round(P0*4/Math.max(1,n-1))):n<=8?P0:Math.max(tiny?50:44,Math.round(P0*8/n)),ex0=few?(narrow?30:56):0,y0=(comes&&!(own>0)?(narrow?100:104):(narrow?50:54))+ex0,Y={};
 /* a person's computers fan out further when there are few people, so their lines read as lines, not as one */
 const SP=(k)=>few?Math.min(narrow?16:28,56/Math.max(1,k-1)):Math.min(narrow?5:6,k>1?24/(k-1):6),lastK=ps.length?lines(ps[ps.length-1]).length:1;
 ps.forEach((p,i)=>Y[p.name]=y0+i*P);const Hh=y0+(n-1)*P+(lastK-1)/2*SP(lastK)+(second?SP(lastK)+6:0)+(narrow?40:30);
 const ax=h('div',{cls:'tm-axis'});dw.append(ax);D.axis(ax,L,{y:4});
 /* a young team's clock is one straight scale, from tS at x0 to now at nowX: written down, so that page_start.py holds the drawing to it */if(tS!=null)ax.dataset.scale=[tS,now,x0,nowX].join(' ');
 B.push(D.now(nowX,26,Hh));if(gapX!=null)B.push(D.gap(gapX,0,Hh));
 const gM=C.sv('g',{}),gT=C.sv('g',{}),YY={};let rings=0;
 for(const p of ps){const y=Y[p.name],ms=lines(p),k=ms.length,dim=second&&!p.me?.45:null,w=second&&!p.me?2.2:2.6,c=D.col(p.name),mx=nowX+(meetX-nowX)*.5;
  const sp=SP(k);
  ms.forEach((m,j)=>{const yy=y+(j-(k-1)/2)*sp;YY[m.name]=yy;const xs=m.joined?X(m.joined):x0,on=m.online||m.here,ls=seen(m);
   if(on)gM.append(D.fibre(`M${xs} ${yy}H${nowX}`,c,w,{op:dim,who:p.name}));
   else if(ls){const xl=Math.max(xs,X(ls));if(xl-5>xs)gM.append(D.fibre(`M${xs} ${yy}H${xl-5}`,c,w,{op:dim,who:p.name}));gM.append(D.fibre(`M${xl+5} ${yy}H${nowX}`,'var(--life)',1.25));gT.append(D.ring(xl,yy,p.name,{r:3.6,sw:2.2}));rings++}
   else gM.append(D.fibre(`M${xs} ${yy}H${nowX}`,'var(--life)',1.25));
   /* the pin keeps its full colour when the lines fade: who is there stays plain */if(m.joined)gT.append(D.pin(xs,yy,p.name,{r:2.6}))
   gM.append(D.fibre(`M${nowX} ${yy}C${mx} ${yy} ${mx} ${y} ${meetX} ${y}`,on?c:'var(--life)',on?w:1.25,{op:dim}))})}
 /* you, now: from above, touching the computer that let you in, then settling on your row */
 let ev=null;
 if(comes){const c=D.col(meP.name),ya=inv&&YY[here.by_machine]!=null?YY[here.by_machine]:null,km=lines(meP).length,sp=SP(km);
  /* one more of your computers: it comes in from above, so its line settles just above your others and runs with them into your name */const yr=second?Y[meP.name]-(km-1)/2*sp-(narrow?6:8):Y[meP.name],yE=second?Y[meP.name]:yr,xt=second||!inv?nowX-(narrow?14:24):/* it touches the strand of who let it in at the time it was let in, as the axis reads, wherever that is */Math.max(x0+2,Math.min(nowX-(narrow?6:10),X(here.joined||now))),yt=own>0?Y[meP.name]-Math.min(50,Math.round(P*.6)):y0-50-ex0,mx=nowX+(meetX-nowX)*.5,ya9=second?null:ya,yb=ya9??yr;
  /* the words of the joint: measured, then where they stand decides where the strand comes in from. It comes in level
     from the left of the joint (the prototype's run of about 100 px, at least 60, so that it bends softly); its words end before it. Where a
     joint early on the clock leaves no room for them there, they stand after the joint, at the height it comes from */
  const by=here.by_machine;ev=h('span',{cls:'jn-t',title:by?`${here.name} let in by ${ui.byWho||by} at ${C.hm(here.joined||now)}`:null},here.name,narrow||!by?null:h('span',{},` let in by ${ui.byWho||by} at ${C.hm(here.joined||now)}`));
  /* measured in the page itself (the drawing is not in it yet), then put in the drawing */
  document.body.append(ev);const ew=Math.ceil(ev.getBoundingClientRect().width)||evW;dw.append(ev);const run=narrow?56:100,lw=ew+14;let xa1=xa,evAt=null;
  if(ya9!=null){const a=Math.max(x0,xt-run),soft=narrow?40:60;xa1=Math.min(xt-soft,Math.max(a,lw));
   if(xa1<lw||xa1<x0){xa1=a;evAt=xt+14+ew<=nowX-8?{left:xt+14}:{right:W-xa1+12}}else evAt={right:W-xa1+12}}
  else evAt={right:W-xa+12};
  /* each curve leaves and arrives level, its pulls inside its own span, so a narrow screen gets no wobble; one that
     must fall far in little width falls straight (D.fall) */const late=!second&&inv&&nowX-xt<30,xs=Math.min(nowX,xt+(narrow?64:110)),tail=p=>p.replace(/^M[^HC]*/,'');
  /* after the touch it settles on its own row as it came in, then runs level to now as every computer's line does */
  const d=`${D.fall(xa1,yt,xt,yb,.8)}${late?tail(D.curve(xt,yb,meetX,yE,.55)):tail(D.fall(xt,yb,xs,yr,.2))+(xs<nowX?`H${nowX}`:'')+`C${mx} ${yr} ${mx} ${yE} ${meetX} ${yE}`}`;
  /* the colour the joining screens gave this computer turns to yours once, strand, pin and touch together, as the
     strand comes in; a redraw meanwhile goes on from where the change is */
  const e=since(),c0=ui.joinCol&&ui.joinCol!==c&&!C.still.matches&&e<1100?ui.joinCol:null;
  const yp=D.fibre(d,c0||c,3.4,{who:meP.name}),touch=ya9!=null?C.sv('circle',{cx:xt,cy:ya9,r:3.2,class:'jn-touch',style:`stroke:${c0||c}`}):null,pin=D.pin(xa1,yt,meP.name,{r:3.2,col:c0||c});
  if(c0)requestAnimationFrame(()=>requestAnimationFrame(()=>{const dl=`${Math.round(350-since())}ms`;for(const[el,pr]of[[yp,'stroke'],[touch,'stroke'],[pin,'fill']])if(el){el.style.transition=`${pr} .45s ease`;el.style.transitionDelay=dl;el.style[pr]=c}}));
  gM.append(D.halo(d,8,30),inOnce(yp));
  /* (no dot where the strand comes in from above: that place is not a time; the touch is) */if(touch)gT.append(touch);else gT.append(pin);
  D.at(ev,evAt.left??null,yt-10,evAt);ev.style.maxWidth=Math.max(60,evAt.left!=null?nowX-8-evAt.left:W-evAt.right)+'px'}
 B.push(gM,gT);
 /* the names */
 for(const p of ps){const ms=p.machines,k=ms.length,away=ms.filter(m=>!m.online&&!m.here).length,mine=p.me,onl=mine||away<k;
  const one=ms[0],ls=one&&seen(one);
  const b=mine&&!second&&comes?(tiny?'just now':`${here.name}, in since ${C.hm(here.joined||now)}`)
   :k>1?(tiny?`${k} computers`:`${k} computers, ${!away?(k===2?'both here':'all here'):away===k?(k===2?'both away':'all away'):`${away} away`}`)
   :!away?'here':ls?`away since ${when(ls)}`:'not reached yet';
  dw.append(D.at(h('div',{cls:'jn-r'+(mine?' me':'')+(onl?'':' off'),'data-who':p.name},h('b',{},mine?'You':p.name),h('span',{},b)),nameX,Y[p.name],{w:nameW}))}
 /* what comes next: under the drawing, from your row's side; the key at the left where the drawing leaves room */
 const nz=D.at(h('div',{cls:'cz jn-next'}),narrow?0:nameX,Hh+26,{w:narrow?W:nameW});dw.append(nz);
 const key=D.at(h('p',{cls:'say m jn-key'},`Each line is a computer, from the ${long?'day':'moment'} it joined ${t.name}. Lines end at the name of the person they belong to.${rings?' An open ring is the last time an offline computer was seen.':''}`),0,Hh+26,{w:narrow?W:Math.min(560,nameX-60)});
 const cdA=D.code('agents-join'),cdC=D.code('compare-join'),found=(ui.agents||[]).filter(a=>a.state==='found'),who=inv&&!inv.me?inv.name:null;
 const cmpOpen=ui.cmp&&!cdC||cdC&&ui.cmp;
 if(cmpOpen){const cw=D.at(h('div',{cls:'jn-cmp'}),0,Hh+26,{w:narrow?W:nameX-60});dw.append(cw);cw.dataset.k='cmp';
  cw.append(h('p',{cls:'say b'},`Compare words with ${who}, by voice or in person.`),...wordsBlock(ui.cmp,who),
   cdC?D.wcode(cdC.code,'The window shows the words and computers again.',()=>D.hide('compare-join'))
   :D.row(D.btn('They all match',async()=>{await D.ask('compare-join',API.compare(who,ui.cmp.digest))}),D.btn('They do not',()=>{ui.cmpBad=true;C.redraw()},'k o'),SA('clock','Later',()=>{ui.cmp=null;C.redraw()})),
   ui.cmpBad?h('div',{cls:'sure'},h('p',{},`Then someone may be in ${t.name} as ${who}, or as you. Tell ${who} another way, and give no one access until you know.`)):null)}
 else if(!narrow)dw.append(key);
 if(ui.busy9||cdA?.doing){const q=ui.agents?.filter(a=>ui.steps?.[a.id])||[],n=q.filter(a=>stepOf(a)==='in').length;follow9('agents-join');nz.append(D.doing('Connecting your agents.',saidIn(n,q.length)))}
 else if(cdA)nz.append(D.wcode(cdA.code,connectsSaid(found),()=>D.hide('agents-join')));
 else if(cdC&&!ui.cmp)nz.append(D.wcode(cdC.code,'The window shows the words and computers again.',()=>D.hide('compare-join')));
 else if(!cmpOpen){const agentsBtn=found.length&&!ui.joinedAgents,cmpBtn=who&&!second&&!ui.compared&&inv.keys!=='verified',fn=C.list(found.map(a=>a.name)),
   /* what is connected, said by name, and what could not be */onS=onSaid();
  const conn=()=>D.win(D.btn(!second?'Connect your agents':found.length>2?`Connect all ${NUMW[found.length]||found.length}`:`Connect ${fn}`,async()=>{const r=await D.ask('agents-join',API.connectAgents(found.map(a=>a.id),null));if(r.ok&&!r.confirm)joinedConnected()}),'screen');
  const team=SA('team','Open the team',()=>HUD.nav.place('team'));
  if(second)nz.append(h('p',{cls:'say'},ui.joinedAgents&&onS?`${onS} here.`:found.length?`${fn} ${found.length===1?'was':'were'} found here.`:'Your projects let it in.'),D.row(agentsBtn?conn():null,team));
  else{nz.append(agentsBtn||cmpBtn?h('div',{cls:'row9 jn-b'},agentsBtn?conn():null,cmpBtn?D.win(D.btn(`Compare words with ${who}`,async()=>{try{ui.cmp=await API.keys(who);ui.cmpBad=false;C.redraw()}catch(e){C.alert9(e.message)}},agentsBtn?'k o':'k')):null):null,
   h('p',{cls:'say m'+(agentsBtn||cmpBtn?' m9t':'')},onS&&(ui.joinedAgents||!found.length)?`${onS}. `:found.length?`${fn} ${found.length===1?'was':'were'} found on this computer. `:'',ui.compared&&who?`Words compared with ${who}. `:'',
    inProj().length?projSaid():`Ask ${C.list(ps.filter(p=>!p.me).slice(0,3).map(p=>p.name)).replace(/ and ([^ ]+)$/,' or $1')||'someone in the team'} to add you to a project, or make one.`),
   D.row(inProj().length?SA('folder',`Open ${inProj()[0].name}`,()=>HUD.nav.project(inProj()[0].name)):SA('plus','Make a project',()=>HUD.screens.day.newProject()),team))}}
 after9(()=>{const bot=Math.max(Hh,...[...dw.children].filter(c=>c!==svg&&!c.classList.contains('tm-axis')).map(c=>c.offsetTop+c.offsetHeight));svg.setAttribute('height',Hh+10);dw.style.minHeight=(bot+30)+'px'});
 svg.setAttribute('height',Hh+10);dw.style.minHeight=(Hh+200)+'px'}
function joinedDraw(dw,svg,B,F,W,narrow){const k=ui.step,again=k==='restart',joining=k==='joining'||again,second=ui.read?.kind==='me',t=ui.teamData,col=mine();
 if(!joining&&t?.people?.length){joinedTime(dw,svg,B,F,W,narrow);return}
 const bx=narrow?W*.36:W*.5,by=narrow?120:96,xm=bx+(W-bx)*(narrow?.2:.16),row=22;
 const by_=ui.by,inv=t?.people.find(p=>p.machines.some(m=>m.name===by_));
 const others=joining?[null,null,null].slice(0,Math.max(1,Math.min(3,ui.read?.computers||1))):(t?.people||[]).filter(p=>!p.me||second).map(p=>p.name);
 const team=joining?[others[0],'_',...others.slice(1)]:[inv?.name||others[0],'_',...others.filter(n=>n!==(inv?.name||others[0]))];
 team.forEach((p,i)=>{const y=by+i*row;if(p==='_')return;B.push(D.fibre(`M${bx} ${y}H${W-4}`,p?D.col(p):'var(--bar)',p?4:3,{dash:p?D.dash(p):null,who:p||undefined}));if(p)dw.append(D.at(h('div',{cls:'pn'},p),null,y,{right:W-bx+12}))});
/* your strand: level, then one smooth S that crosses the team's first line with a paper gap and arrives level on its
    own row; the team's label stands clear above where the strand passes, never under it */
 const y0=by-64,ye=by+row,sx=bx-(narrow?90:180),xe=bx+(narrow?100:200),dx=(xe-sx)*.55,yAt=x=>{let lo=0,hi=1;for(let n=0;n<28;n++){const m=(lo+hi)/2,u=1-m;if(u*u*u*sx+3*u*u*m*(sx+dx)+3*u*m*m*(xe-dx)+m*m*m*xe<x)lo=m;else hi=m}const u=1-lo;return u*u*u*y0+3*u*u*lo*y0+3*u*lo*lo*ye+lo*lo*lo*ye};
 const d=`M2 ${y0}H${sx}C${sx+dx} ${y0} ${xe-dx} ${ye} ${xe} ${ye}H${W-4}`;
 if(joining)dw.append(D.at(h('div',{cls:'pn'},(ui.read?.team||'')+' ',h('span',{},ui.read?.kind==='link'?C.plural(ui.read.computers,'computer')+' on the link':'the computer that made the words')),bx,Math.min(by-34,yAt(bx)-21)));
 if(joining){/* on your way: your strand stops short of theirs, and they meet when you are in. While Huddle starts again it lies still */const to=D.long(`M2 ${y0}H${sx}`)/D.long(d);B.push(D.fibre(d,'var(--bar)',1.5),D.grow('join',d,col,5,to,{from:to}));if(!again)B.push(D.light(d,5,{col,to,age:since(),after:700}))}else B.push(D.halo(d,10,60),D.fibre(d,col,5));
 dw.append(D.at(h('div',{cls:'pn'},second?(HUD.state?.machine||'this computer'):(C.me()||ui.joinName||'you')+' ',second?null:h('span',{},'you')),null,ye,{right:W-bx+12}));
 if(joining){/* after a join Huddle starts again: the same drawing, and what the page does meanwhile */if(again)dw.append(D.at(h('p',{cls:'cap'},'Huddle is starting again in the team. Looking for it every second.'),bx,by+team.length*row+24,{w:narrow?W-bx:Math.min(520,W-bx)}));
  const Hh=by+5*row+40;svg.setAttribute('height',Hh);dw.style.minHeight=Hh+'px';return}
 const nz=D.at(h('div',{cls:'cz'}),narrow?0:bx,by+team.length*row+24,{w:narrow?W:Math.min(720,W-bx)});dw.append(nz);
 const cdA=D.code('agents-join'),cdC=D.code('compare-join'),found=(ui.agents||[]).filter(a=>a.state==='found'),who=inv?.name;
 if(ui.busy9||cdA?.doing){const q=ui.agents?.filter(a=>ui.steps?.[a.id])||[],n=q.filter(a=>stepOf(a)==='in').length;follow9('agents-join');nz.append(D.doing('Connecting your agents.',saidIn(n,q.length)))}
 else if(cdA)nz.append(D.wcode(cdA.code,connectsSaid(found),()=>D.hide('agents-join')));
 else if(ui.cmp&&!cdC){nz.append(h('p',{cls:'say b'},`Compare words with ${who}, by voice or in person.`),wordsBlock(ui.cmp,who),D.row(D.btn('They all match',async()=>{await D.ask('compare-join',API.compare(who,ui.cmp.digest))}),D.btn('They do not',()=>{ui.cmpBad=true;C.redraw()},'k o'),SA('clock','Later',()=>{ui.cmp=null;C.redraw()})),ui.cmpBad?h('div',{cls:'sure'},h('p',{},`Then someone may be in ${t?.name} as ${who}, or as you. Tell ${who} another way, and give no one access until you know.`)):null);nz.dataset.k='cmp'}
 else if(cdC)nz.append(D.wcode(cdC.code,'The window shows the words and computers again.',()=>D.hide('compare-join')));
 else nz.append(D.row(found.length&&!ui.joinedAgents?D.btn('Connect your agents',async()=>{const r=await D.ask('agents-join',API.connectAgents(found.map(a=>a.id),null));if(r.ok&&!r.confirm)joinedConnected()}):null,
   who&&!second&&!ui.compared?D.btn(`Compare words with ${who}`,async()=>{try{ui.cmp=await API.keys(who);ui.cmpBad=false;C.redraw()}catch(e){C.alert9(e.message)}},found.length&&!ui.joinedAgents?'k o':'k'):null,SA('team','Open the team',()=>HUD.nav.place('team'))),
   h('p',{cls:'say m m9t'},ui.joinedAgents&&onSaid()?onSaid()+'. ':found.length?`${C.list(found.map(a=>a.name))} ${found.length===1?'was':'were'} found on this computer. `:'',ui.compared&&who?`Words compared with ${who}. `:'',second?'Your projects let it in.':`Ask ${C.list((t?.people||[]).filter(p=>!p.me).slice(0,3).map(p=>p.name))||'someone in the team'} to add you to a project.`));
 const Hh=by+team.length*row+(ui.cmp?380:150);svg.setAttribute('height',Hh);dw.style.minHeight=Hh+'px'}
/* the twelve words, and both people's computers with their keys (in fours, as people read them out) */
/* grouped as Team and This computer group it */const key4=k=>{const t=String(k||'').toUpperCase(),n=t.length,g=[4,5,3].find(q=>n%q===0)||4;return t.replace(new RegExp(`(.{${g}})(?=.)`,'g'),'$1 ')};
const wordsBlock=(K,who)=>[h('ol',{cls:'words n9 mono','aria-label':'The twelve words'},K.words.map(w=>h('li',{},w))),h('div',{cls:'keys9'},h('div',{},h('span',{},'Yours'),h('span',{},K.mine.map(m=>h('span',{cls:'kl'},m.machine+' ',h('code',{cls:'mono'},key4(m.key)))))),h('div',{},h('span',{},`${who}\u2019s`),h('span',{},K.theirs.map(m=>h('span',{cls:'kl'},m.machine+' ',h('code',{cls:'mono'},key4(m.key)),m.compared===false&&K.theirs.some(x=>x.compared)?h('b',{},' new since you compared'):null)))))];
D.wordsBlock=wordsBlock;
/* the joined screen reads this computer's agents again when the person comes back to it, and every ten seconds while one is
   found and not connected: connected meanwhile from a terminal (huddle setup), it no longer offers to connect it */
let agentsAt=-1e9;const agentsAgain=async()=>{if(ui.step!=='joined'||document.hidden||Math.abs(performance.now()-agentsAt)<4000||!ui.agents)return;agentsAt=performance.now();try{const c=await API.computer(true),was=JSON.stringify(ui.agents.map(a=>[a.id,a.state]));if(ui.step!=='joined')return;readAgents(c);if(JSON.stringify(ui.agents.map(a=>[a.id,a.state]))!==was)C.redraw()}catch(e){}};
addEventListener('focus',agentsAgain);document.addEventListener('visibilitychange',agentsAgain);setInterval(()=>{if(ui.agents?.some(a=>a.state==='found'))agentsAgain()},10000);
/* The agents of this computer, and the files connecting them would change (asked of the agents themselves: seconds), are
   read while the person still names the team or reads the link. Nothing waits for the files: their line comes when it is known. */
let aheadAt=-1e9,ahead=null;const readAhead=()=>{if(performance.now()-aheadAt>20000){aheadAt=performance.now();ahead=API.computer().then(readAgents,()=>{})}
 return ahead.then(()=>{if(!ui.files&&!ui.filesAsked&&ui.agents?.some(a=>a.state==='found')){ui.filesAsked=true;API.agentFiles().then(f=>{ui.files=f;if(['done','joined'].includes(ui.step))C.redraw()},()=>{ui.files={}})}})};
S.joinedAgentsLoad=()=>readAhead();
/* what the window will change, as the prototype says it: the files of each agent it connects */
const connectsSaid=found=>{const fs=found.map(a=>[a.name,files(a)]);if(!fs.length)return'It connects the agents found on this computer.';
 if(fs.length===1)return`It connects ${fs[0][0]}, found on this computer${fs[0][1]?`: ${fs[0][1]}`:''}.`;
 return`It connects ${C.list(fs.map(x=>x[0]))}, found on this computer${fs.some(x=>x[1])?`: ${fs.filter(x=>x[1]).map(x=>`${x[1]} for ${x[0]}`).join('; ')}`:''}.`};
const _res=S.resumed;S.resumed=async()=>{await S.joinedAgentsLoad();return _res()};
/* the steps drawn as the way in's pictures have them: the page starts higher */
const WAY9=['first','session','paste','not-link','inv-no','invited','inv-joining'];
/* ---------- the way in (journey/CONTRACT.md): start a session with someone, or open their invitation ----------
   One sentence with its choices in place, one window with one code, then each step as Huddle does it; then the
   session opens by itself. The person invited pastes the line or the whole message, sees who invites them into what,
   types their name and joins: no window, and nothing of their own agents is touched or asked about. */
/* what Huddle found here for it (GET /api/invited/start), read when the step opens and on Look again */
const wayLoad=async again=>{if(ui.wLoading)return;ui.wLoading=true;if(again)ui.wLooked=Date.now();try{ui.wst=await API.invitedStart();ui.wNo=null}catch(e){ui.wNo={msg:e.message,why:e.why||null}}ui.wLoading=false;ui.wAsk=0;wayPick();C.redraw()};
/* the choices Huddle makes for the person, each one changeable in the sentence: the folder Claude Code last worked in
   (or the one the project page came from), write to Claude too, and how they reach each other from what was seen */
let wayT=0;const wayPick=()=>{const s=ui.wst;if(!s)return;const F=s.folders||[];
 if(ui.wFolder==null){ui.wFolder=ui.wPreset||(ui.wRepo&&F.find(f=>f.repo===ui.wRepo)?.path)||F[0]?.path||null;if(ui.wFolder&&!F.some(f=>f.path===ui.wFolder)){ui.wOther=true;ui.wTyped=ui.wFolder}}
 if(!F.length)ui.wOther=true;ui.wMay??='write';
 if(ui.wReach==null)ui.wReach=s.reach?.vpn?'vpn':s.reach?.relay?'relay':'near'};
/* the screen as it is on a first visit: nothing of a session started before it (its steps, its end, what was found on
   this computer then: a team that is gone since, a folder), so a person who comes back to it can start another */
const wayFresh=()=>{clearTimeout(wayT);wayT=0;Object.assign(ui,{wRun:null,wFail:null,wTicket:null,wGo:null,wSlow:false,wst:null,wNo:null,wAsk:0,wFolder:null,wOther:false,wTyped:'',wReach:null,wChk:null,wAddr:null,wAddrNo:null})};
/* the repository's address, asked for only where the folder's has none (`no_remote`): a folder of the list says so itself,
   a typed one is asked about when the typing rests, and always before Start */
const wayLack=()=>{const f=wayFolder();if(!f)return null;return(ui.wOther?ui.wChk?.path===f?ui.wChk.no:null:(ui.wst?.folders||[]).find(x=>x.path===f)?.no_remote)||null};
const wayAddr=()=>String(ui.wAddr??wayLack()?.other?.url??'').trim();
let chkT=0;const wayCheck=async()=>{clearTimeout(chkT);const f=wayFolder();if(!ui.wOther||!f||ui.wChk?.path===f)return;let no=null;try{no=(await API.folderCheck(f)).no_remote||null}catch(e){/* no such folder: Start says so */}
 if(wayFolder()!==f)return;const was=!!wayLack();ui.wChk={path:f,no};if(was!==!!no)C.redraw()};
const wayFolder=()=>ui.wOther?String(ui.wTyped||'').trim():ui.wFolder;
const wayReach=()=>ui.wReach==='vpn'?'vpn':ui.wReach==='relay'?{relay:String(ui.wst?.reach?.relay||ui.wRelay||'').trim()}:'near';
/* what stops it here, said in this screen with what to do: no Claude Code, no window, no folder, no way to reach them */
const wayBlocks=()=>{const s=ui.wst,out=[];if(!s)return out;
 if(s.claude&&!s.claude.found)out.push({k:'claude',b:'Claude Code is not on this computer.',t:'Install Claude Code and open it once, then look again. Huddle starts the session in it.'+(/* Huddle joins a Codex session, and cannot start one */(HUD.state?.agentsFound||[]).includes('codex')?` Codex is here, and starts in its own terminal: ${s.team?'run it in your repository there, then go live from its session\u2019s page.':'start a team without a session, run Codex in your repository there, then go live from its session\u2019s page.'}`:''),look:true});
 if(s.window===false)out.push({k:'window',b:'Huddle cannot open its window on this computer.',t:`${String(s.why_not||'').replace(/^Huddle cannot open its window on this computer[:.]?\s*/,'').replace(/^./,c=>c.toUpperCase())} Starting a session with someone needs that window, once. A computer without a screen keeps the way it has today: start a team, and confirm with your passkey.`.trim()});
 if(!wayFolder())out.push({k:'folder',b:(s.folders||[]).length?'Type the folder first.':'Huddle found no folder Claude Code worked in on this computer.',t:'Type the full path of the folder Claude Code should work in, such as the checkout of your repository.',quiet:true});
 const no=wayLack();if(no&&!no.git)out.push({k:'folder',b:'There is no git repository in this folder.',t:'Huddle shares a session through the project of its repository. Pick the folder that holds yours.'});
 else if(no&&!wayAddr())out.push({k:'addr',quiet:true});
 if(ui.wReach==='relay'&&!s.reach?.relay&&!/^\w+:\/\/\S+|^[\w.-]+:\d+$/.test(String(ui.wRelay||'').trim()))out.push({k:'relay',quiet:true});
 return out};
const wayReady=()=>!!ui.wst&&!wayBlocks().length&&!ui.wNo;
/* Start: the person's name, before anything; then Huddle's window (the code takes the button's place) */
async function wayBegin(){if(!wayReady()||D.code('invited'))return;const person=(HUD.state?.me||ui.name||HUD.state?.suggest||'').trim();
 if(!person){ui.err={msg:'Type your name first, on the screen before this one.'};go('first');return}
 ui.wRun=null;ui.wFail=null;ui.err=null;/* a folder typed just now: what it lacks is asked for here, not refused after */await wayCheck();if(!wayReady()){C.redraw();requestAnimationFrame(()=>C.$('#p9 [data-k^="f:The repository"]')?.focus());return}
 /* an address that is none is said under its line, before any window */
 if(wayLack()?.git){const no=await API.folderCheck(wayFolder(),wayAddr()).then(r=>r.remote_no||null,()=>null);if(no){ui.wAddrNo=no;C.redraw();requestAnimationFrame(()=>C.$('#p9 [data-k^="f:The repository"]')?.focus());return}}
 const r=await D.ask('invited',API.invitedBegin(wayFolder(),ui.wMay,wayReach(),slug9(person),wayLack()?.git?wayAddr():null));
 if(!r.ok){ui.wFail={msg:r.error};C.redraw()}}
/* while Huddle does it: each step as it stands, read from the window's ticket */
/* (the ticket says each step's state while Huddle works: drawn as it is, never ahead of it) */
const wayPlan=()=>{const st=ui.wst||{};return[!st.team&&'team',!st.claude?.connected&&'connect',wayLack()&&'remote','project','session','invitation'].filter(Boolean)};
/* a tick moves once: a later redraw draws it still */
const still9=run=>setTimeout(()=>{for(const x of run.steps)x.now=false},800);
const wayWatch=async()=>{clearTimeout(wayT);const c=D.code('invited');if(!c||ui.step!=='session')return;ui.wTicket=c.ticket;
 /* each step as the ticket says it stands (waiting, doing, done, failed, skipped), redrawn when it moves; a Huddle
    whose ticket says no steps: every step to do is under way until the end, and none is said done before it is */
 try{const s=await API.confirm(c.ticket);if(s.answered)c.doing=true;
  const now=Array.isArray(s.steps)&&s.steps.length?s.steps.map(x=>({step:x.step,state:x.state,said:x.said||null})):s.answered&&!ui.wRun?wayPlan().map(step=>({step,state:'doing'})):null;
  const was=ui.wRun?.steps||[],key=v=>JSON.stringify(v.map(x=>[x.step,x.state,x.said]));
  /* a step that is done since the last look draws its tick (now) */
  if(now&&key(now)!==key(was)){let n=0;const run=ui.wRun={steps:now.map(x=>x.state==='done'&&(was.find(y=>y.step===x.step)?.state!=='done')?{...x,now:true,at:40*n++}:{...x,now:false})};C.redraw();
   still9(run)}}catch(e){}
 wayT=setTimeout(wayWatch,c.doing?200:1200)};
/* the window's end: the session opens by itself, or the step that failed is said with what stays */
const STAY9={team:'your team',claude:'Claude Code connected',connect:'Claude Code connected',remote:'the repository\u2019s address',project:'the project',session:'the session'};
const wayDone=async s=>{const seen=HUD.ticketSteps?.ticket===ui.wTicket&&HUD.ticketSteps.steps.length?HUD.ticketSteps.steps.map(x=>({step:x.step,state:x.state,said:x.said||null})):null,
  had=ui.wRun?.steps&&!(seen&&seen.length>ui.wRun.steps.length&&!ui.wRun.steps.some(x=>x.said))?ui.wRun.steps:seen||ui.wRun?.steps;
 /* the ticket's own end: the session, or the step that failed and the sentence of what stays */
 /* done: the session opens at once. Steps the page had not yet seen done are ticked together as it goes, 40 ms
    apart at most: motion shows what happened, and never holds up what is there */
 if(s?.session){let n=0;const cur=(had||wayPlan().map(step=>({step,state:'waiting'}))).map(x=>x.state==='done'||x.state==='skipped'?{...x,now:false}:{...x,state:'done',now:true,at:40*n++});
  still9(ui.wRun={steps:cur,done:true});C.redraw();await wayOpen(s.session);return true}
 if(s?.state==='failed'&&s.step&&had){ui.wRun={steps:had.map(x=>x.step===s.step?{...x,state:'failed'}:x.state==='doing'?{...x,state:'waiting'}:x)};
  ui.wFail={step:s.step,msg:String(s.message||'It stopped.'),stays:s.stays?`${s.stays} Try again goes on from here.`:'Nothing was made. Try again starts it again.'};C.redraw();return true}
 const plan=wayPlan();let d=null;for(let i=0;i<4&&!d&&ui.wTicket;i++){try{d=(await API.invitedStart(ui.wTicket)).done||null}catch(e){}if(!d)await new Promise(f=>setTimeout(f,400))}
 if(d?.session){ui.wRun={steps:plan.map(step=>({step,state:'done'})),done:true};C.redraw();await wayOpen(d.session);return true}
 if(d?.failed){const stays=(d.stays||[]).filter(x=>STAY9[x]);ui.wRun={steps:plan.map(step=>({step,state:stays.includes(step)?'done':step===d.failed?'failed':'waiting'}))};
  ui.wFail={step:d.failed,msg:String(d.why||'It stopped.'),stays:stays.length?`What was done stays: ${C.list(stays.map(x=>STAY9[x]))}. Try again goes on from here.`:'Nothing was made. Try again starts it again.'};C.redraw();return true}
 ui.wRun=null;ui.wFail=s.state==='confirmed'?null:{msg:String(s.message||'The window was closed. Nothing was started.'),window:true};C.redraw();return true};
/* into the session: Huddle (maybe started again in a team) is read, then the session is opened as any other */
/* (each read has three seconds: the session opens without what a slow computer has not answered yet, and the page reads
   it again there. After four, this screen says so and offers the session and the way back: it never holds anyone.) */
const within=(p,ms)=>Promise.race([p,new Promise(f=>setTimeout(f,ms,null))]);
const wayOpen=async id=>{ui.wGo=id;ui.wSlow=false;setTimeout(()=>{if(ui.wGo===id&&HUD.nav.where()==='start'){ui.wSlow=true;C.redraw()}},4000);
 try{const st=await within(API.state(),3000);if(st){HUD.state=st;if(st.me)HUD.nav.setMe(st.me)}}catch(e){}
 try{await within(C.load(),3000)}catch(e){}if(HUD.nav.where()!=='start'||ui.wGo!==id)return;wayGo(id)};
/* there: what this screen holds of it goes with it */
const wayGo=id=>{HUD.stream?.();HUD.nav.session(id);wayFresh()};
const WSTEP9={team:['Your team','Making your team','Your team'],claude:['Claude Code connected to Huddle','Connecting Claude Code to Huddle','Claude Code'],reach:['A way to reach them','Setting up the way to reach them','The way to reach them'],connect:['Claude Code connected to Huddle','Connecting Claude Code to Huddle','Claude Code'],remote:['The repository\u2019s address','Adding the repository\u2019s address','The repository\u2019s address'],project:['The project','Making the project','The project'],session:['The session, live','Claude Code is starting','The session'],invitation:['The invitation','Making the invitation','The invitation']};
/* an action off the main way: its icon and its word, never an underlined word (docs/look.md) */
/* the way in's own buttons: an icon and its word, filled (or open), on one row with room between them */
const JB=(ic,t,f,key,open)=>HUD.kit.btn(ic,t,f,{key,open:!!open}),JR=(...k)=>h('div',{cls:'row9 jr9'},...k);
const SA=(ic,t,f,o={})=>HUD.kit.act(ic,t,f,{key:'st:'+t,...o});
const stepWords=x=>{const w=WSTEP9[x.step]||[x.step,x.step,x.step];return x.state==='doing'&&WSTEP9[x.step]?w[1]:x.said||(x.state==='failed'?`${w[2]}: it stopped here`:w[x.state==='done'||x.state==='skipped'?0:x.state==='waiting'?2:1])};
/* a step's line: a hair while it waits, the light along it while Huddle does it, your colour once done, cut where it failed */
/* a step: its own icon, grey while it waits, in ink while Huddle works at it; done, a tick in your colour; stopped, a cross */
const STEPI={team:'team',reach:'relay',claude:'link',connect:'link',remote:'folder',project:'folder',session:'start',invitation:'invite'};
const stepLine=(x,col)=>{const K=HUD.kit,done=x.state==='done'||x.state==='skipped',ic=K.icon(done?'ok':x.state==='failed'?'no':STEPI[x.step]||'more',{size:20});ic.classList.add('st9i',x.state);if(x.now){ic.classList.add('now');if(x.at)ic.style.setProperty('--at',x.at+'ms')}if(done)ic.style.color=col;return ic};

function sessionStep(dw,svg,B,F,W,narrow){const col=mine(),s=ui.wst,F0=s?.folders||[],c=D.code('invited'),run=ui.wRun,fail=ui.wFail,busy=!!c||!!run&&!fail;
 if(!s&&!ui.wNo){/* said only when the answer is slow: a quick one never flashes it */if(!ui.wAsk){ui.wAsk=Date.now();setTimeout(()=>{if(!ui.wst&&!ui.wNo)C.redraw()},320)}wayLoad();if(Date.now()-ui.wAsk>=300)dw.before(h('p',{cls:'way9n m',role:'status'},'Looking at this computer.'));dw.style.minHeight='200px';return}
 /* the sentence: what will be true, each choice underlined in place */
 const lock=busy,pk=(v,o,f,l)=>lock?h('b',{cls:'pk9 on'},v):D.pick(v,o,f,l);
 const fShown=ui.wOther?(ui.wTyped?.trim()?'this folder':'a folder'):(F0.find(f=>f.path===ui.wFolder)?.shown||ui.wFolder);
 const fOpts=[...F0.map(f=>[f.path,f.shown]),['\u0000other',F0.length?'another folder':'a folder']];
 const l1=h('span',{},'Claude Code works in ',F0.length||!ui.wOther?pk(fShown,fOpts,v=>{ui.wAddr=ui.wAddrNo=null;if(v==='\u0000other'){ui.wOther=true;C.redraw();requestAnimationFrame(()=>C.$('#p9 [data-k="f:Folder, as its full path"]')?.focus())}else{ui.wOther=false;ui.wFolder=v;C.redraw()}},'The folder'):h('b',{cls:'pk9 on'},'a folder'),' on this computer.');
 /* a choice of two or three stands open, all in view (docs/look.md); only the folder opens a list */
 const K=HUD.kit,one=(key,label,at,opts,set)=>lock?h('b',{cls:'pk9 on'},opts.find(x=>x[0]===at)?.[1]):K.one({key,label,at,opts,set});
 const mayT={write:'write to Claude too',watch:'only watch'},l2=h('span',{},'The person I invite can ',one('way:may','What they can do',ui.wMay,[['write',mayT.write,'pen'],['watch',mayT.watch,'see']],v=>{ui.wMay=v;C.redraw()}),lock?'.':null);
 const vpn=s?.reach?.vpn?.name||null,rel=s?.reach?.relay||null,far=ui.wReach!=='near',how=[vpn&&['vpn',vpn],['relay',rel?'our relay':'a relay of our own']].filter(Boolean);
 const meet=w=>w==='vpn'?`we both use ${vpn}`:`we meet at ${rel?'our relay':'a relay of our own'}`;
 const l3=h('span',{},'They are ',one('way:far','Where they are',far?'far':'near',[['near','on my network','computer'],['far','somewhere else','relay']],v=>{ui.wReach=v==='near'?'near':vpn?'vpn':'relay';C.redraw()}),
  far?[', and ',how.length>1?one('way:how','How you reach each other',ui.wReach,how.map(([v])=>[v,meet(v)]),v=>{ui.wReach=v;C.redraw()}):h('b',{cls:'pk9 on'},meet(ui.wReach)),how.length>1&&!lock?null:'.']:lock?'.':null);
 const sent=[h('p',{cls:'way9s'},l1),h('p',{cls:'way9s rest9'},l2,l3)];
 /* what Huddle chose for the person, and why: one grey line */
 const fromRan=!ui.wOther&&!ui.wPreset&&F0[0]&&ui.wFolder===F0[0].path,saw=ui.wReach==='vpn'&&vpn?`saw ${vpn} on this computer`:ui.wReach==='relay'&&rel?`found your relay, ${rel.replace(/^\w+:\/\//,'')}`:null;
 const byRepo=!ui.wOther&&!ui.wPreset&&ui.wRepo&&F0.find(f=>f.path===ui.wFolder)?.repo===ui.wRepo;
 const said=[byRepo?`picked the folder that holds ${ui.wRepo}`:fromRan?'picked the folder Claude Code last worked in':ui.wPreset&&!ui.wOther?'took the folder of the project you came from':null,saw].filter(Boolean);
 const note=said.length?h('p',{cls:'way9n'},`Huddle ${said.join(', and ')}.`):null;
 /* the folder typed, under the line that names it */
 const fld=ui.wOther&&!lock?h('div',{cls:'way9f'},D.field('code','Folder, as its full path',{value:ui.wTyped||'',placeholder:'~/code/api',max:1000,input:v=>{const was=!!wayFolder();ui.wTyped=v;ui.wAddr=ui.wAddrNo=null;clearTimeout(chkT);chkT=setTimeout(wayCheck,600);if(!!v.trim()!==was)C.redraw()}})):null;
 /* a repository with no address: what is missing, and the line to give it in; Start adds it, after Huddle's window */
 const lk=!lock&&wayLack()?.git?wayLack():null,addr=lk?h('div',{cls:'way9w'},h('p',{},h('b',{},'This repository has no address yet. '),'Huddle tells repositories apart by the address they are cloned from. Give it here: Start adds it to the repository on this computer, and sends nothing there.'),
  h('div',{cls:'way9f'},D.field('code','The repository\u2019s address',{value:ui.wAddr??lk.other?.url??'',placeholder:'https://github.com/acme/api',max:300,input:v=>{const was=wayReady();ui.wAddr=v;const no=ui.wAddrNo;ui.wAddrNo=null;if(no||wayReady()!==was)C.redraw()}})),
  ui.wAddrNo?D.bad(ui.wAddrNo):null,
  lk.other&&wayAddr()===lk.other.url?h('p',{cls:'cap'},`It is the address of ${lk.other.name}, which the repository has already.`):null):null;
 /* far, and no way known: the two ways said plainly, and a relay of their own to paste */
 const two=far&&!vpn&&!rel&&!lock?h('div',{cls:'way9w'},h('p',{},h('b',{},'Huddle sees no VPN on this computer, and your team has no relay. '),'Two computers in different places reach each other in one of two ways: the same VPN, such as Tailscale, turned on on both; or a relay of your own that both can reach. Huddle never sends your session through anyone else\u2019s.'),
  h('div',{cls:'row9'},D.field('code','Your relay\u2019s address',{value:ui.wRelay||'',placeholder:'https://relay.example.com',max:300,input:v=>{const was=wayReady();ui.wRelay=v;if(wayReady()!==was)C.redraw()}}),HUD.kit.act('again','Look again',()=>wayLoad(true),{key:'way-look1'})),
  ui.wLooked?h('p',{cls:'cap'},`Looked again at ${C.hm(ui.wLooked)}.`):null):null;
 /* what stops it here, with what to do */
 const bk=wayBlocks().filter(b=>b.b&&!(b.quiet&&ui.wOther&&b.k==='folder'&&F0.length)),say9=bl=>bl.length&&!lock?h('div',{cls:'way9w',role:'note'},bl.map(b=>h('p',{},h('b',{},b.b+' '),b.t)),bl.some(b=>b.look)?D.row(HUD.kit.act('again','Look again',()=>wayLoad(true),{key:'way-look2'}),ui.wLooked?h('span',{cls:'cap'},`Looked again at ${C.hm(ui.wLooked)}.`):null):null):null,isF=b=>b.k==='folder';
 const no=ui.wNo?h('div',{cls:'way9w',role:'alert'},h('p',{},h('b',{},'Huddle could not say what this computer has. '),ui.wNo.why==='missing'?'This Huddle cannot start a session with someone yet: update it.':ui.wNo.msg),D.row(HUD.kit.act('again','Look again',()=>wayLoad(true),{key:'way-look3'}))):null;
 dw.before(...[sent[0],fld,say9(bk.filter(isF)),addr,sent[1],note,two,say9(bk.filter(b=>!isF(b))),no].filter(Boolean));dw.classList.add('way9d');
 /* the drawing: your strand, the full band of a live session to be; a hair from it to an open ring, the person invited */
 const xs=narrow?W-2:Math.round(W*.746),y=46,xr=narrow?110:284,yr=y+76;
 dw.append(D.at(h('div',{cls:'wnm9'},'You'),0,y-46));
 const band=`M11 ${y}H${xs-11}`,bl=D.fibre(band,col,22);B.push(carry(bl,11,xs-11,y,22)?bl:inOnce(bl));
 if(c?.doing&&!fail&&!run?.done)B.push(D.light(band,22,{col,age:c.at9||(c.at9=performance.now())}));
 B.push(inOnce(D.fibre(`M${xr-102} ${y+14}C${xr-52} ${y+14} ${xr-62} ${yr} ${xr-6} ${yr}`,'var(--bar)',1.5),1400));F.push(D.ring(xr,yr,'var(--bar)',{r:5,sw:2.5}));
 const watch=ui.wMay==='watch';
 dw.append(D.at(h('div',{cls:'way9p'},h('b',{},'The person you invite'),h('span',{},watch?'Sees the session from its start, in full, and only watches. Permission requests come only to you.':'Sees the session from its start, in full. Permission requests come only to you.')),xr+18,yr-13,{w:narrow?W-xr-18:Math.min(620,xs-xr-30)}));
 /* at the strand's end: Start; the window's code; each step; or the step that failed, with what stays */
 const xb=narrow?0:xs+30,yb=narrow?yr+80:y-20,wb=narrow?W:W-xb,side=D.at(h('div',{cls:'way9b'}),xb,yb,{w:wb});
 if(fail&&!fail.window){const sp=run?.steps;side.style.top=(narrow?yb:y-42)+'px';side.append(h('p',{cls:'way9t'},'It stopped.'),sp?h('ol',{cls:'way9l'},sp.map(x=>h('li',{cls:x.state},stepLine(x,col),h('span',{},stepWords(x))))):null,D.bad(fail.msg),fail.stays?D.say(fail.stays,'m'):null,D.row(D.win(HUD.kit.btn('again','Try again',()=>{ui.wFail=null;ui.wRun=null;wayBegin()},{key:'way-again'})),HUD.kit.act('pen','Change it',()=>{ui.wFail=null;ui.wRun=null;C.redraw()},{key:'way-change'})))}
 else if(c&&!c.doing&&!run){side.style.top=(narrow?yb:y-42)+'px';side.append(h('div',{cls:'way9c',role:'status'},h('strong',{cls:'mono','aria-label':'Code '+c.code.split('').join(' ')},c.code),h('p',{},'Type this into the window Huddle opened. It is the only one until you both work.')))}
 else if(busy){side.style.top=(narrow?yb:y-42)+'px';const sp=run?.steps;side.append(h('p',{cls:'way9t',role:'status'},run?.done?'Opening the session.':'Confirmed. Huddle is starting it.'),sp?h('ol',{cls:'way9l'},sp.map(x=>h('li',{cls:x.state},stepLine(x,col),h('span',{},stepWords(x))))):h('p',{cls:'cap'},'Each step is safe to do again if one stops.'),
  ...(run?.done&&ui.wSlow&&ui.wGo?[h('p',{cls:'cap'},'It is live, and slow to open here.'),JR(JB('into','Open it now',()=>wayGo(ui.wGo),'way-now'))]:[]))}
 else{const b=D.win(HUD.kit.btn('start','Start, and get the invitation',wayBegin,{key:'way-start'}));const bt=b.tagName==='BUTTON'?b:b.querySelector('button');if(!wayReady()){bt.disabled=true;bt.setAttribute('aria-disabled','true')}
  side.append(b,fail?.window?D.bad(fail.msg):h('p',{cls:'cap way9u'},'Huddle asks you once, in a window of its own.'))}
 dw.append(side);if(c&&!c.doing)wayWatch();else if(c?.doing&&!wayT)wayWatch();
 /* a team alone, as before: someone who only wants that, or one more computer of theirs, goes the old way */
 const low=narrow?yb+124:yr+100;if(!HUD.state?.team&&!busy&&!fail)dw.append(D.at(h('p',{cls:'way9q'},HUD.kit.act('team','Start a team without a session',()=>go('name',{err:null}),{key:'way-team'})),0,low));
 const need=low+60;dw.style.minHeight=need+'px';svg.setAttribute('height',need)}

/* ---- the person invited ---- */
const invLine=t=>(String(t||'').match(/hd2-[A-Za-z0-9_-]{8,}/)||[])[0]||null;
/* what the invitation says, asked of the computer that made it (nothing is used by asking) */
async function readInv(){clearTimeout(readT);const t=String(ui.text||'').trim(),line=invLine(t);if(!line)return;const n=++readN;ui.invAsking=true;C.redraw();const r=await quiet(API.invitedRead(t));ui.invAsking=false;if(n!==readN)return;if(!r.ok)r.why=r.answer?.kind||r.why;
 if(!r.ok){if(r.why&&r.why!=='bad')ui.text=line;go('inv-no',{inv:null,tried:Date.now(),err:{kind:r.why||'bad',msg:r.error}});return}ui.text=line;go('invited',{inv:{...r,text:t},err:null})}
const may9=r=>r.may==='watch'?'watch':'write';
const INV_NO={bad:()=>['That is not an invitation.','An invitation is one line that starts with hd2-. Copy that whole line, or the whole message it came in, and paste it again.'],
 used:()=>['This invitation was opened already.','An invitation lets in one computer, once. Ask the person who sent it for a new one.'],
 late:()=>['This invitation ran out.','An invitation works for a day at most. Ask the person who sent it for a new one.'],
 taken_back:()=>['This invitation was taken back.','The person who sent it took it back. Ask them for a new one if you still want to join.'],
 ended:()=>['That session has ended.','The invitation was for that session only. Ask for a new one into the next.'],
 offline:()=>['Their computer does not answer.','The invitation is read on the computer that made it, and it is offline or Huddle is not open there. Nothing was used: ask them to open Huddle, then try again.'],
 too_old:()=>['Their Huddle is too old for this.','The computer that made the invitation answered, and its Huddle does not know invitations. Nothing was used: ask the person who sent it to update Huddle and make a new one.'],
 changed:()=>['What the invitation gave is not true any more.','The project or what its maker may give changed since it was made. Nothing was used: ask for a new one.'],
 other_team:()=>[`This computer is in ${HUD.state?.team?.name||'another team'}.`,`The invitation is into another team, and a computer is in one team at a time. Open it on a computer of yours in no team, or leave ${HUD.state?.team?.name||'this team'} on This computer first.`]};
HEAD['inv-no']=()=>[(INV_NO[ui.err?.kind]||INV_NO.bad)()[0],null];
HEAD.invited=()=>{const r=ui.inv;return[`${r.from} invites you into ${C.agentName(r.agent||'claude-code')}.`,`On ${r.project||r.session}, on ${C.poss(r.from)} computer. You see it from its start${r.started?` at ${C.hm(r.started)}`:''}, ${may9(r)==='write'?`and you can write to ${claudeOf(r)} too.`:`and you only watch: ${r.from} writes to ${claudeOf(r)}.`}`]};
HEAD['inv-joining']=()=>HEAD.invited();
HEAD.session=()=>['Start a session.',null];
const claudeOf=r=>/codex/i.test(r.agent||'')?'Codex':'Claude';
const invAs=()=>ui.inv?.mine||slug9((ui.joinName??ui.name??HUD.state?.me??HUD.state?.suggest??'').trim());
async function joinInv(){const r=ui.inv,person=invAs();if(!person){ui.err={msg:'Type your name: they see it.'};C.redraw();requestAnimationFrame(()=>C.$('#p9 [aria-label="Your name"]')?.focus());return}
 ui.from='invited';ui.invGo=null;go('inv-joining',{err:null});const x=await quiet(API.invitedJoin(r.text,person));if(!x.ok)x.why=x.answer?.kind||x.why;
 /* opened: into the session, once Huddle has started again as a member when this computer was not one */
 if(x.ok){if(x.session){ui.invGo={session:x.session,host:x.host,label:x.label};C.redraw();if(!x.restart)await invEnter()}return}
 /* a name someone in the team has: the free one Huddle offers stands in the field, and nothing joins until Join is pressed */
 if(x.why==='taken'&&x.answer?.refusal?.free){const fr=String(x.answer.refusal.free);ui.joinName=ui.name=fr;go('invited',{err:{msg:`${person} is taken in this team. ${fr} is free: press Join as ${fr}, or type another name.`}});requestAnimationFrame(()=>C.$('#p9 [aria-label="Your name"]')?.focus());return}
 if(x.why==='taken'||x.why==='name'){go('invited',{err:{msg:x.error}});requestAnimationFrame(()=>C.$('#p9 [aria-label="Your name"]')?.focus());return}
 go(x.why&&INV_NO[x.why]?'inv-no':'invited',{tried:Date.now(),err:x.why&&INV_NO[x.why]?{kind:x.why,msg:x.error}:{msg:x.error}})}
/* joining the session the invitation opened: as any join (the host and the session), tried again while the two
   computers find each other after a restart; then the session opens */
async function invEnter(){const g=ui.invGo;if(!g)return;let last=null;
 for(let i=0,t0=Date.now();Date.now()-t0<12000&&ui.invGo===g;i++){try{const r=await API.joinSession(g.host,g.label||g.session);if(!r?.joined||r.joined.joined!==false){await wayOpen(g.session);ui.invGo=null;return}last=r.joined.why||null}catch(e){last=e.message}/* (the two computers find each other within a few hundred ms, most often) */await new Promise(f=>setTimeout(f,Math.min(1000,100*1.5**i)))}
 if(ui.invGo!==g)return;ui.invGo=null;go('invited',{err:{msg:`You are in ${C.poss(g.host)} team, but the session did not open: ${last||'no answer'}. Open it from the project.`}})}
function invitedStep(dw,svg,B,F,W,narrow){const r=ui.inv,k=ui.step,joining=k==='inv-joining',host=r.mine&&D.LOOK[r.from]?D.col(r.from):'var(--p0)',me=r.mine&&D.LOOK[r.mine]?D.col(r.mine):'var(--p1)';
 const xs=narrow?W-2:Math.round(W*.746),y=80,xj=narrow?Math.round(W*.42):Math.round(W*.442),xr=narrow?Math.round(W*.6):Math.round(W*.538),yb=y+104;
 dw.append(D.at(h('div',{cls:'wnm9'},r.from),0,y-46));{const l=D.fibre(`M11 ${y}H${xs-11}`,host,22);l.dataset.moves='';/* (it is drawn once for one invitation: not again when Join is pressed or refused) */if(joining)r.seen9=1;B.push(r.seen9?l:inOnce(l))}
 const branch=`M${xj} ${y+14}C${xj+72} ${y+14} ${xr-78} ${yb} ${xr} ${yb}H${xs-4}`,mineL=`M${xs-4} ${yb}H${xr}C${xr-78} ${yb} ${xj+72} ${y+14} ${xj} ${y+14}`,own=(xs-4-xr)/D.long(mineL);/* your strand comes from the right, where what has not happened is: up to the ring while you read; past it once you press Join, further once their Huddle let you in, and it meets theirs where the session opens */
 B.push(D.fibre(branch,'var(--bar)',1.5),D.grow('inv',mineL,me,4,joining?own+(1-own)*(ui.invGo?.75:.35):own,{ms:joining?420:700}));if(joining)B.push(D.light(mineL,4,{col:me,to:own+(1-own)*(ui.invGo?.75:.35),age:since(),after:700}));F.push(D.ring(xr,yb,me,{r:5.5,sw:2.5}));
 /* your name, typed where it will stand; fixed when this computer is that person in the team already */
 const nm=D.field('mid','Your name',{value:r.mine||ui.joinName||ui.name||HUD.state?.me||HUD.state?.suggest||'',placeholder:'Type your name',max:32,input:v=>{ui.joinName=v;ui.name=v;const b=C.$('#p9 [data-k=inv-join] span');if(b)b.textContent=`Join as ${invAs()||'you'}`},enter:joinInv});
 if(r.mine||joining)nm.disabled=true;nm.id='nm9';nm.style.setProperty('--mine',me);
 nm.addEventListener('blur',()=>{const v=slug9(nm.value.trim());if(v&&v!==nm.value&&!nm.disabled){nm.value=v;ui.name=ui.joinName=v}});
 const who=D.at(h('div',{cls:'me9 inv9me'},nm,h('label',{cls:'cap',for:'nm9'},r.mine?`You are ${r.mine} in ${C.poss(r.from)} team.`:`Your name, as ${r.from} sees it.`)),0,yb-46,{w:narrow?W*.4:Math.min(xj-40,360)});who.style.setProperty('--mine',me);dw.append(who);fitName(nm);if(!nm.disabled)penBy(nm,who);
 const xb=narrow?0:xs+30,bt=narrow?yb+70:yb-20,side=D.at(h('div',{cls:'way9b'}),xb,bt,{w:narrow?W:W-xb});
 const jb=joining?h('p',{cls:'say b',role:'status'},`Joining ${C.poss(r.from)} session.`):JB('into',`Join as ${invAs()||'you'}`,joinInv,'inv-join');if(r.mine&&!joining)jb.dataset.first=1;
 side.append(JR(jb,joining?null:SA('x','Not now',()=>go('paste',{inv:null,text:'',err:null}))),ui.err?.msg?D.bad(ui.err.msg):null);
 dw.append(side);
 /* what they see of you, and what stays yours */
 const yi=narrow?bt+130:yb+116,cw=narrow?W:320;
 dw.append(D.at(h('div',{cls:'inv9i'},h('small',{},`${r.from} sees`),h('p',{},`Your name, this computer\u2019s name, ${HUD.state?.machine||'this computer'}, and what you write in the session.`)),0,yi,{w:cw}),
  D.at(h('div',{cls:'inv9i'},h('small',{},'Not shared'),h('p',{},`Your own code, your own ${C.agentName(r.agent||'claude-code')} and its sessions. Nothing is installed in it.`)),narrow?0:352,narrow?yi+96:yi,{w:cw}));
 if(!r.mine&&!joining)requestAnimationFrame(()=>{if(document.activeElement===document.body||!document.activeElement)C.$('#p9 [data-k=inv-join]')?.focus({preventScroll:true})});
 const need=(narrow?yi+200:yi+110);dw.style.minHeight=need+'px';svg.setAttribute('height',need)}
/* the page came back after Huddle started again (in a team now): the session it was going to opens */
{const _r=S.resumed;S.resumed=async()=>{if(ui.invGo&&ui.step==='inv-joining'){await invEnter();return}if(ui.wGo&&ui.step==='session'){await wayOpen(ui.wGo);return}return _r()}}
/* the window for a session with someone: its end comes here before the page says anything */
{const _c=S.confirmed;S.confirmed=(where,s)=>{if(where==='invited'){clearTimeout(wayT);wayT=0;wayDone(s);return true}return _c(where,s)}}
/* opened from a project (Start a session there): the same screen, with that folder filled in */
{const _o=S.open;S.open=o=>{if(o?.session){ui.wPreset=o.session.folder||null;ui.wRepo=o.session.repo||null;ui.wBack=o.session.back||null;wayFresh();ui.step='session';return}if(o?.invitation){ui.text=o.invitation;ui.step='paste';return}return _o(o)}}
}
