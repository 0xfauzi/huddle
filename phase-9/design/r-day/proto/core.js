'use strict';
/* PROTOTYPE ONLY. The few pieces of page.js that draw.js, clock.js and cover.js use, copied as they are in page.js, so
   that the prototype runs without a daemon. In the page these come from HUD.core; nothing here moves over. */
window.HUD={screens:{},state:{window:{ok:true}}};
{
const $=(s,r=document)=>r.querySelector(s),NS='http://www.w3.org/2000/svg';
const h=(t,o={},...k)=>{const e=document.createElement(t);for(const[a,v]of Object.entries(o)){if(v==null||v===false)continue;if(a==='on')e.onclick=v;else if(a==='cls')e.className=v;else if(/^on/i.test(a)||a==='style')throw new Error('no '+a);else e.setAttribute(a,v)}e.append(...k.flat(9).filter(x=>x!=null&&x!==false).map(x=>typeof x==='number'?String(x):x));return e};
const sv=(t,o)=>{const e=document.createElementNS(NS,t);for(const[a,v]of Object.entries(o))a==='style'?e.style.cssText=v:e.setAttribute(a,v);return e};
const two=n=>String(n).padStart(2,'0'),hm=ms=>{const d=new Date(ms);return two(d.getHours())+':'+two(d.getMinutes())};
const list=a=>a.length>1?a.slice(0,-1).join(', ')+' and '+a.at(-1):a[0]||'';
const plural=(n,w)=>`${n} ${w}${n===1?'':'s'}`;
const AGENTS={'claude-code':['Claude Code','Claude'],codex:['Codex','Codex'],gemini:['Gemini CLI','Gemini']};
const agentName=(a,short)=>(AGENTS[a]||[a||'An agent',a||'The agent'])[short?1:0];
const still=matchMedia('(prefers-reduced-motion:reduce)');
let ME='alice';
const tell=t=>{const e=$('#tell');if(e){e.textContent='';requestAnimationFrame(()=>{e.textContent=t})}};
HUD.core={$,h,sv,hm,list,plural,agentName,still,me:()=>ME,setMe:n=>{ME=n},say:tell,col:n=>'var(--p0)',marked:s=>[String(s)],CODES:new Map(),redraw:()=>HUD.redraw&&HUD.redraw()};
HUD.time={DAY:86400000,midnight:(ms,back=0)=>{const d=new Date(ms);d.setHours(0,0,0,0);if(back)d.setDate(d.getDate()-back);return d.getTime()}};
}
/* PROTOTYPE ONLY: two more pieces of page.js */
{const C=HUD.core;C.agentName=C.agentName;C.base=p=>String(p).split('/').pop();}
