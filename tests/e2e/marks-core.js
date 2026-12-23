'use strict';
/* What draw.js needs of page.js (HUD.core), for tests/e2e/marks.html only: the page's own h() and sv(), copied, and a
   person "ana" at this computer. Everything drawn on marks.html comes from the real src/web/draw.js and clock.js. */
window.HUD={screens:{}};
{
const NS='http://www.w3.org/2000/svg';
const h=(t,o={},...k)=>{const e=document.createElement(t);for(const[a,v]of Object.entries(o)){if(v==null||v===false)continue;if(a==='on')e.onclick=v;else if(a==='cls')e.className=v;else if(a==='css')e.style.cssText=v;else e.setAttribute(a,v)}e.append(...k.flat(9).filter(x=>x!=null&&x!==false).map(x=>typeof x==='number'?String(x):x));return e};
const sv=(t,o)=>{const e=document.createElementNS(NS,t);for(const[a,v]of Object.entries(o))a==='style'?e.style.cssText=v:e.setAttribute(a,v);return e};
const two=n=>String(n).padStart(2,'0'),hm=ms=>{const d=new Date(ms);return two(d.getHours())+':'+two(d.getMinutes())};
const still=matchMedia('(prefers-reduced-motion:reduce)');
HUD.core={$:(s,r=document)=>r.querySelector(s),h,sv,hm,two,still,me:()=>'alice',col:p=>'var(--p0)',list:a=>a.join(', '),say:()=>{}};
}
