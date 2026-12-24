'use strict';
/* The few helpers of page.js that draw.js, clock.js and the message screens use, copied so the prototype runs
   without a daemon. In the page these are HUD.core (page.js); nothing here is new. */
window.HUD={screens:{}};
{
const $=(s,r=document)=>r.querySelector(s),NS='http://www.w3.org/2000/svg';
const h=(t,o={},...k)=>{const e=document.createElement(t);for(const[a,v]of Object.entries(o)){if(v==null||v===false)continue;if(a==='on')e.onclick=v;else if(a==='cls')e.className=v;else if(/^on/i.test(a)||a==='style')throw new Error('no '+a);else e.setAttribute(a,v)}e.append(...k.flat(9).filter(x=>x!=null&&x!==false).map(x=>typeof x==='number'?String(x):x));return e};
const sv=(t,o)=>{const e=document.createElementNS(NS,t);for(const[a,v]of Object.entries(o))a==='style'?e.style.cssText=v:e.setAttribute(a,v);return e};
const two=n=>String(n).padStart(2,'0'),hm=ms=>{const d=new Date(ms);return two(d.getHours())+':'+two(d.getMinutes())};
const list=a=>a.length>1?a.slice(0,-1).join(', ')+' and '+a.at(-1):a[0]||'';
/* the five people of the sample team keep the colours of the approved pictures */
const COL={alice:0,bob:1,carol:2,dana:3,eli:4};
const col=p=>`var(--p${COL[p]??0})`;
const marked=s=>String(s).split(/(\[U\+[0-9A-F]{4,6}\])/).map((x,i)=>i%2?h('mark',{cls:'hid'},x.slice(1,-1)):x);
const still=matchMedia('(prefers-reduced-motion:reduce)');
const play=(e,k,o)=>still.matches||!e?null:e.animate(k,{easing:'cubic-bezier(.16,1,.3,1)',fill:'backwards',...o});
const say=t=>{$('#tell').textContent='';requestAnimationFrame(()=>$('#tell').textContent=String(t))};
const CODES=new Map();
const AGENTS={'claude-code':'Claude Code',codex:'Codex',gemini:'Gemini CLI'};
HUD.core={$,h,sv,hm,two,list,col,marked,still,play,say,CODES,agentName:a=>AGENTS[a]||a,
 me:()=>'alice',showCode:(k,c,s)=>CODES.set(k,{code:c,said:s}),redraw:()=>HUD.redraw?.()};
}
