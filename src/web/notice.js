'use strict';
/* What of a project reaches this computer's screen (issue 23), in the project's panel under "Before an agent acts".
   Four choices, as sentences with the chosen words underlined: what waits for the person (requests, held messages, a
   guest's suggestion), a session of theirs that finished its turn, someone who asks them to look or to join, and
   what became of work they asked a teammate for. Then quiet
   hours, every day, in this computer's time, and Mute. All of it is this person's, on this computer only (config.toml,
   [notify.projects.<name>]; settings.rs), and only the screen: the page shows everything whatever is chosen, and no
   request, deadline, right or window depends on it (foryou.rs, gate). The defaults are what Huddle did before. */
{
const C=HUD.core,D=HUD.draw,API=HUD.api,{h}=C;
const N={};HUD.notice=N;
const got=new Map/* project -> {at, v} */,ui={said:null,bad:null,typed:{}};
let reading=null;
function load(name,force){const g=got.get(name);if(!force&&g&&Date.now()-g.at<15000||reading)return g?.v||null;
 reading=API.projectNotify(name).then(v=>{got.set(name,{at:Date.now(),v});reading=null;C.redraw()},e=>{got.set(name,{at:Date.now()-10000,v:null,err:e.message});reading=null;C.redraw()});return g?.v||null}
async function set(name,what,value){ui.said=null;ui.bad=null;const r=await D.ask('ntf:'+name+':'+what,API.setting(`notify.projects.${name}.${what}`,value));
 if(r.ok){ui.said={name,what};const g=got.get(name);if(g?.v)g.v={...g.v,[what]:value}}else ui.bad={name,t:r.error};load(name,true);C.redraw()}
const YN=[[true,'shows'],[false,'does not show']];
const sw=b=>b?'shows':'does not show';
/* a time of day, typed where it lives in the sentence: 22:00; empty is none */
function time(name,what,val,label){const k=name+':'+what,typed=ui.typed[k];let done=false;
 const i=h('input',{cls:'num9 w tm9',value:typed!=null?typed:val,placeholder:what==='quiet_from'?'22:00':'08:00',inputmode:'numeric',maxlength:5,'aria-label':label,'data-k':'ntf:'+k});
 const commit=()=>{if(done)return;const v=i.value.trim();delete ui.typed[k];if(v===val)return;
  const m=/^(\d{1,2})[:.]?(\d{2})$/.exec(v);if(v&&(!m||+m[1]>23||+m[2]>59)){ui.bad={name,t:`${v} is not a time of day: write it as 22:00.`};i.value=val;C.say(ui.bad.t);C.redraw();return}
  done=true;set(name,what,v?`${m[1].padStart(2,'0')}:${m[2]}`:'')};
 i.oninput=()=>{ui.typed[k]=i.value};i.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'){commit();i.blur()}};i.onchange=commit;return i}

/* the panel's part: a heading and its sentences (ended: nothing to choose) */
N.section=(P,o={})=>{if(o.ended)return[];const name=P.name,v=load(name),g=got.get(name);
 const out=[h('h3',{cls:'h9'},'On this computer\u2019s screen')];
 if(!v){out.push(D.say(g?.err||'Reading what you chose here\u2026','m'));return out}
 const said=w=>ui.said&&ui.said.name===name&&ui.said.what===w?h('span',{cls:'did9 blk',role:'status'},'Saved.'):null;
 const pk=(what,label)=>D.pick(sw(v[what]),YN,x=>set(name,what,x),label);
 const box=h('div',{cls:'ntf9'+(v.mute?' muted':'')});out.push(box);
 if(v.mute)box.append(h('p',{cls:'give'},`Nothing of ${name} shows on this computer\u2019s screen. `,D.lnk('Show it again',()=>set(name,'mute',false)),said('mute')));
 else{
  box.append(h('p',{cls:'give'},'What waits for you here, a request to answer or a message held for you, ',pk('waits','What waits for you'),'.',said('waits')),
   h('p',{cls:'give'},'A session of yours that finishes its turn ',pk('finished','A session of yours that finishes its turn'),'.',said('finished')),
   h('p',{cls:'give'},'Someone who asks you to look at a session, or to join one, ',pk('asks','Someone who asks you to look or to join'),'.',said('asks')),
   h('p',{cls:'give'},'Work you asked a teammate for ',pk('answers','Work you asked a teammate for'),' when it is blocked, finished or declined.',said('answers')),
   h('p',{cls:'give'},'Quiet every day from ',time(name,'quiet_from',v.quiet_from,'Quiet from'),' to ',time(name,'quiet_to',v.quiet_to,'Quiet until'),'.',said('quiet_from')||said('quiet_to'),
    v.quiet_from&&v.quiet_to&&v.quiet_from!==v.quiet_to?null:h('span',{cls:'m'},' None yet.')),
   D.row(D.lnk(`Mute ${name}`,()=>set(name,'mute',true))));
 }
 if(ui.bad&&ui.bad.name===name)out.push(D.bad(ui.bad.t,true));
 /* what this does not change, said once */
 out.push(D.say(`Yours, on this computer only. What does not show here still waits on this page, and finished turns are in What happened today. Requests, their deadlines and Huddle\u2019s window do not change.${v.show==='off'?' This computer shows nothing on its screen at all now (This computer, What is for you).':v.quiet_until>Date.now()?` This computer is quiet until ${C.hm(v.quiet_until)}.`:''}`,'m'));
 return out};
}
