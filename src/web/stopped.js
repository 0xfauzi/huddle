'use strict';
/* Everywhere: Huddle on this computer stopped, or starts again on purpose (after a team is made or joined, a leave,
   a new relay). A bar comes over whatever page is open; the page behind fades. The page looks for Huddle every few
   seconds; nothing moves while it waits. */
{
const C=HUD.core,D=HUD.draw,API=HUD.api,{h}=C;
const col=()=>HUD.state?.team?D.mine():'var(--p0)';
let bar=null,timer=0,planned=null,since=0,said=null;
/* what is true on this computer about Huddle coming back, from what Huddle said of itself */
HUD.stoppedHow=()=>{const s=HUD.state||{},os=s.os,svc=s.service;
 /* (an agent here that uses Huddle, Claude Code say, starts it again when it needs it: said, so "stopped" is not taken for "stays stopped") */
 const by=os==='windows'?'On Windows Huddle does not start again by itself, only when an agent on this computer that uses Huddle asks for it.':svc?'It starts again by itself, and this page comes back with it.':'An agent on this computer that uses Huddle starts it again when it needs it.';
 const open=svc&&os!=='windows'?'':s.app?(os==='windows'?' Open Huddle from the Start menu to start it again: this page comes back with it.':' Open Huddle from your applications to start it again: this page comes back with it.'):/* nothing starts it but the person: how, the one place the page names a terminal (it starts Huddle) */' To start it yourself, type huddle in a terminal and press Enter: this page comes back with it.';return by+open};
function show(title,text,o={}){/* (back: the bar that stood says it, as high as it was) */const high=o.back&&bar?.offsetHeight;bar?.remove();document.body.classList.add('stopped9');const s=D.svg(300,20);s.classList.add('hstrand');s.append(D.fibre('M3 10H160',col(),5));
 if(o.back)s.append(D.drawIn(D.fibre('M160 10H297',col(),5)));else s.append(D.fibre('M168 10H178',col(),5,{op:.45}),D.fibre('M188 10H192',col(),5,{op:.3}));
 bar=h('div',{id:'halt',role:'alert'},s,h('h2',{},title),D.say(text,'m'),o.back||o.dead||o.upd?null:D.row(HUD.kit.btn('again','Try now',()=>look(true),{key:'halt:now',open:true}),h('span',{cls:'say m'},'This page looks for it every few seconds.')),o.dead?D.row(HUD.kit.btn('again','Look again',()=>look(true),{key:'halt:again',open:true})):null,o.upd?D.row(HUD.kit.btn('pass','Go on with this page',hide,{key:'halt:on',open:true})):null);
 if(high)bar.style.minHeight=high+'px';document.body.append(bar);bar.querySelector('button')?.focus({preventScroll:true})}
function hide(){bar?.remove();bar=null;document.body.classList.remove('stopped9')}
/* One look at a time, and none that waits for ever: a Huddle that does not answer (its computer asleep) holds a
   request open, and "Try now" pressed again and again would pile them up, all answered at once when it wakes. */
let looking=false;
async function look(now){if(looking)return;looking=true;clearTimeout(timer);let a;try{a=await API.alive(6000)}finally{looking=false}
 /* the old Huddle still answers this page's token: a restart it said it does has not happened yet */
 if(a===true&&!planned){cameBack(null);return}
 if(a==='other')return taken();
 /* the other program let the port go: Huddle is still stopped, and this page can come back */
 if(a===false&&bar?.dataset.taken)show(`Huddle on this computer stopped at ${C.hm(said||Date.now())}.`,'Nothing reaches this page now. '+HUD.stoppedHow());
 /* Huddle answers, but not to this page's token: it started again, and the code this page holds brings it back */
 if(a==='refused'){if(await API.resume(planned)){const p=planned;planned=null;cameBack(p);return}if(!planned||Date.now()-since>45000)return dead()}
 if(planned&&Date.now()-since>60000){const p=planned;planned=null;if(HUD.nav.where()==='start'){HUD.screens.start.failed();return}show('Huddle did not come back.',HUD.stoppedHow(),{});timer=setTimeout(look,3000);return}
 timer=setTimeout(look,now?3000:planned?1000:3000)}
function dead(){if(API.late())return;show('Huddle is back, but not for this page.','It started again without a way back for pages opened before. Open Huddle again to get a new page.',{dead:true})}
/* another program took this page's address while Huddle was stopped: Huddle cannot come back here while it holds it */
/* said once: a bar drawn anew every 5 s would move and take the focus each time */
function taken(){if(bar?.dataset.taken){timer=setTimeout(look,5000);return}show('Another program now uses this page\u2019s address.','Huddle cannot come back to this page while it does. Open Huddle again to get a new page.',{dead:true});bar.dataset.taken=1;timer=setTimeout(look,5000)}
function cameBack(p){HUD.back();if(p&&HUD.nav.where()==='start'){hide();HUD.screens.start.resumed();return}
 /* taken out of the team while it was down (or just before it went: the page may have heard that already) */{const was=HUD.state?.team?.name;API.state().then(st=>{const team=was||st?.removed?.team;if(st&&!st.team&&team&&HUD.nav.where()!=='start'){HUD.state=st;hide();HUD.nav.place('start',{left:HUD.screens.start?.outLeft?.(team,st)||{team,others:[],out:true}})}}).catch(()=>{})}
 HUD.screens[HUD.nav.where()]?.refresh?.();show('Huddle is back.','This page is live again.',{back:true});
 /* Huddle came back as a newer build (an update while this page was open): this page is the old one, said until put away */
 const was=HUD.state?.version;API.state().then(st=>{if(!st||!was||!st.version||st.version===was)return;HUD.state={...HUD.state,version:st.version};
  show('Huddle was updated while this page was open.',`Huddle on this computer is ${st.version} now, and this page is from ${was}: some of it may not work. Open Huddle again ${st.app?'from your applications ':''}to get the page that goes with it.`,{upd:true})}).catch(()=>{});
 /* The bar goes up as it came, and the page stands clear under it: its words never lie over a page one can use. Until then
    the page is what it was before the stop, pale, and is read again meanwhile. Any key or press sends it up at once */
 const b=bar,W=['pointerdown','keydown'],up=()=>{for(const w of W)removeEventListener(w,up,true);if(bar!==b)return;HUD.kit.leave(b,'drop');hide()};for(const w of W)addEventListener(w,up,true);setTimeout(up,900)}
const S=at=>{if(planned)return;since=Date.now();said=at;show(`Huddle on this computer stopped at ${C.hm(at)}.`,'Nothing reaches this page now. '+HUD.stoppedHow());timer=setTimeout(look,3000)};
S.silent=at=>{if(planned)return;since=Date.now();said=at;show(`Huddle on this computer stopped answering at ${C.hm(at)}.`,'Nothing reaches this page while it does not answer: its computer may be asleep. This page comes back by itself once it answers.');timer=setTimeout(look,3000)};
S.restart=r=>{planned=r||{code:null};since=Date.now();if(!(HUD.nav.where()==='start'&&HUD.screens.start.restarting()))show('Huddle is starting again.','This page comes back by itself.');clearTimeout(timer);timer=setTimeout(look,800)};
S.retry=()=>{if(!planned)planned={code:null};since=Date.now();look(true)};
S.help=()=>{C.alert9(HUD.stoppedHow())};
HUD.screens.stopped=S;
}
