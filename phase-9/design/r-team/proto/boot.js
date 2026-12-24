'use strict';
/* The prototype's states: index.html?s=STATE (&theme=dark). Not part of the design. */
{
const q=new URLSearchParams(location.search),C=HUD.core,S=HUD.team2,DA=HUD.data;
if(q.get('theme'))document.documentElement.dataset.theme=q.get('theme');
const ST={
 five:()=>DA.five(),
 alone:()=>DA.alone(),
 'two-new':()=>DA.twoNew(1),
 'two-second':()=>DA.twoNew(2),
 'two-deep':()=>DA.twoDeep(),
 twenty:()=>DA.big(20),
 fifty:()=>DA.big(50),
 away:()=>DA.away(),
 /* the actions, on the five: each is the moment just after it happened */
 joined:()=>{const W=DA.five(),e=W.people.find(p=>p.name==='eli'),r=W.ropes[0],at=W.now-6*60000;e.solos[0].end=at-60000;r.members.push({name:'eli',joined:at,watch:true});S.ui.flash='join';S.ui.who=null;S.ui.flashWho='eli';return W},
 drive:()=>{const W=DA.five(),r=W.ropes[0];r.drive.push([W.now-2*60000,'alice']);r.turns.push(W.now-60000);delete r.until.bob;S.ui.flash='drive';return W},
 removed:()=>{const W=DA.five(),c=W.people.find(p=>p.name==='carol'),r=W.ropes[0],at=W.now-60000;c.removed=at;c.online=false;r.members.find(m=>m.name==='carol').left=at;S.ui.flash='out';S.ui.flashWho='carol';return W},
 passed:()=>{const W=DA.five();W.msgs.find(m=>m.held).passed=true;S.ui.passedHeld=true;S.ui.flash='passed';return W},
 compared:()=>{const W=DA.five(),b=W.people.find(p=>p.name==='bob');b.machines.forEach(m=>m.compared=true);W.waits=W.waits.filter(w=>w.kind!=='new-computer');S.ui.flash='compared';return W},
};
let M=null,cur=null;
HUD.go=k=>{cur=k;const base=k.split(':')[0];M=(ST[base]||ST.five)();HUD.redraw()};
HUD.redraw=()=>{const ps=M.people.filter(p=>!p.removed),here=ps.filter(p=>p.online).length;document.getElementById('cnt').textContent=ps.length===1?'1 person':`${ps.length} people, ${here===ps.length?(ps.length===2?'both':'all')+' here':here+' here'}`;
 if(q.get('idea'))HUD.ideas.draw(q.get('idea'),M);else S.draw(M)};
const s=q.get('s')||'five';
const [base,...rest]=s.split(':');HUD.go(base);
for(const a of rest){const[k,v]=a.split('=');if(k==='open')S.open(v.split('~')[0],v.split('~')[1]);if(k==='find'){S.ui.find=v;HUD.redraw()}
 if(k==='done'){S.ui.done=S.ui.panel==='compare'?`Words compared at 14:20. bob-mbp and bob-studio are both bob\u2019s.`:'Done.';HUD.redraw()}
 if(k==='click'){const t=decodeURIComponent(v).replace(/~/g,' ');const e=[...document.querySelectorAll('#p9 button,#side9 button')].find(b=>b.textContent.trim()===t);if(e)e.click()}}
document.fonts.ready.then(()=>HUD.redraw());
addEventListener('resize',()=>HUD.redraw());
}
