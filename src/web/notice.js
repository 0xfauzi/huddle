'use strict';
/* What of a project reaches this computer's screen (issue 23), in the project's panel: one switch for all of it, and under
   it what waits for the person (requests, held messages, a guest's suggestion), someone who asks them to look or to join,
   a session of theirs that finished its turn, what became of work they asked a teammate for, and the quiet hours, every
   day, in this computer's time. All of it is this person's, on this computer only (config.toml, [notify.projects.<name>];
   settings.rs), and only the screen: the page shows everything whatever is chosen, and no request, deadline, right or
   window depends on it (foryou.rs, gate). The defaults are what Huddle did before. */
{
const C=HUD.core,D=HUD.draw,API=HUD.api,{h}=C;
const N={};HUD.notice=N;
const got=new Map/* project -> {at, v} */,ui={bad:null};
let reading=null;
function load(name,force){const g=got.get(name);if(!force&&g&&Date.now()-g.at<15000||reading)return g?.v||null;
 reading=API.projectNotify(name).then(v=>{got.set(name,{at:Date.now(),v});reading=null;C.redraw()},e=>{got.set(name,{at:Date.now()-10000,v:null,err:e.message});reading=null;C.redraw()});return g?.v||null}
/* read ahead while the day is looked at: the panel then opens whole, in one step */
N.ahead=name=>{load(name)};
async function set(name,what,value){ui.bad=null;const r=await D.ask('ntf:'+name+':'+what,API.setting(`notify.projects.${name}.${what}`,value));
 if(r.ok){const g=got.get(name);if(g?.v)g.v={...g.v,[what]:value}}else ui.bad={name,t:r.error};load(name,true);C.redraw();return r.ok}
/* the panel's part: a heading and its switches (ended: nothing to choose) */
N.section=(P,o={})=>{if(o.ended)return[];const name=P.name,v=load(name),g=got.get(name);
 const out=[],K=HUD.kit;
 if(!v){out.push(h('h3',{cls:'h9'},'On this computer\u2019s screen'));out.push(D.say(g?.err||'Reading what you chose here.',g?.err?'m':'m slow3r'));return out}
 const sw=(what,icon,word)=>K.sw({key:`ntf:${name}:${what}`,icon,word,on:v[what],set:x=>set(name,what,x)}),quiet=!!(v.quiet_from&&v.quiet_to&&v.quiet_from!==v.quiet_to);
 /* the two ends of the quiet hours are kept one after the other, the second only when the first was */
 const hours=async(a,b)=>{if(a!==v.quiet_from&&!await set(name,'quiet_from',a))return;if(b!==v.quiet_to)await set(name,'quiet_to',b)};
 out.push(h('div',{cls:'ntf9'},h('h3',{cls:'h9'},K.sw({key:`ntf:${name}:mute`,head:1,word:'On this computer\u2019s screen',on:!v.mute,set:x=>set(name,'mute',!x)})),
  K.fold(`ntf:${name}:all`,!v.mute,sw('waits','hold','Something waits for you'),sw('asks','invite','Someone asks you to look or to join'),sw('finished','end','A turn of yours ends'),sw('answers','flag','Work you asked for moves on'),
   K.sw({key:`ntf:${name}:quiet`,icon:'moon',word:'Quiet hours',on:quiet,set:x=>x?hours('22:00','08:00'):hours('','')}),
   K.fold(`ntf:${name}:hours`,quiet,K.span({key:`ntf:${name}:span`,label:'Quiet hours',from:v.quiet_from,to:v.quiet_to,set:hours})))));
 if(ui.bad&&ui.bad.name===name)out.push(D.bad(ui.bad.t,true));
 /* what this does not change, said once something that waits is off (a turn's end waits for no one; quiet for an hour is on This computer) */
 if(v.show==='off'||v.quiet_until>Date.now()||v.mute||quiet||['waits','asks','answers'].some(k=>!v[k]))out.push(D.say(v.show==='off'?'This computer shows nothing on its screen at all now: This computer, What is for you.':v.quiet_until>Date.now()?`This computer is quiet until ${C.hm(v.quiet_until)}.`:v.mute?`Nothing of ${name} shows. It still waits on this page.`:'What is off still waits on this page.','m'));
 return out};
}
