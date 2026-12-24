'use strict';
/* One person's screen. ?m=moment&who=alice&t0=epoch ms (shared by both screens, so they play in step)&at=seconds (hold
   at that moment, for pictures)&theme=light|dark. It draws again ten times a second, only when the moment's view of
   this person has changed; every motion is a function of the moment's time, so a picture at a time shows what the
   moving screen shows then. */
{
const q=new URLSearchParams(window.name),m=q.get('m')||'1',who=q.get('who')||'alice',t0=+q.get('t0')||Date.now(),hold=q.get('at');
if(q.get('theme'))document.documentElement.dataset.theme=q.get('theme');
const S=WORLD.moments[m];let key='';
let now=+(hold||0);addEventListener('message',e=>{if(e.source===parent&&typeof e.data==='number'){now=e.data;draw()}});const T=()=>now;
const draw=()=>{const t=T(),v=S.view(t,who);if(!v)return;const k=JSON.stringify(v,(a,b)=>b instanceof Node?(b.outerHTML||b.textContent):typeof b==='function'?String(b).length:b)+innerWidth;if(k===key)return;key=k;ROOM.render(document.body,v);if(v.focus)requestAnimationFrame(()=>requestAnimationFrame(()=>{const e=document.querySelector(v.focus);const S=document.getElementById('scroll');if(e&&S){const r=e.getBoundingClientRect(),q=S.getBoundingClientRect();if(r.bottom>q.bottom-12||r.top<q.top)S.scrollTop+=r.top-q.top-Math.max(12,(q.height-r.height)*.3)}}))};
document.fonts.ready.then(()=>{draw();if(hold==null)setInterval(draw,100);addEventListener('resize',()=>{key='';draw()})});
window.__ready=()=>document.fonts.status==='loaded';
}
