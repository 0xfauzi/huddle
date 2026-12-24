'use strict';
/* The part of page.js that draw.js leans on (HUD.core), copied as page.js has it, so that draw.js runs unchanged here.
   Nothing reaches a daemon: the prototype plays its moments from world.js. */
const HUD={screens:{}};
{
const $=(s,r=document)=>r.querySelector(s),NS='http://www.w3.org/2000/svg';
const h=(t,o={},...k)=>{const e=document.createElement(t);for(const[a,v]of Object.entries(o)){if(v==null||v===false)continue;if(a==='on')e.onclick=v;else if(a==='cls')e.className=v;else if(a==='css')e.style.cssText=v;else if(/^on/i.test(a)||a==='style')throw new Error('no '+a);else e.setAttribute(a,v)}e.append(...k.flat(9).filter(x=>x!=null&&x!==false).map(x=>typeof x==='number'?String(x):x));return e};
const sv=(t,o)=>{const e=document.createElementNS(NS,t);for(const[a,v]of Object.entries(o))a==='style'?e.style.cssText=v:e.setAttribute(a,v);return e};
/* the first eight people in the order they joined take --p0 to --p7 (DECISIONS 1): alice, bob, carol */
const COL={alice:0,bob:1,carol:2};
const col=p=>`var(--p${COL[p]??3})`,tint=p=>`var(--p${COL[p]??3}-t)`,onc=p=>`var(--on-p${COL[p]??3})`;
const two=n=>String(n).padStart(2,'0'),hm=ms=>{const d=new Date(ms);return two(d.getHours())+':'+two(d.getMinutes())};
let ME='alice';
HUD.core={$,h,sv,col,tint,onc,hm,two,me:()=>ME,setMe:m=>{ME=m},still:matchMedia('(prefers-reduced-motion:reduce)'),say:()=>{},list:a=>a.join(', '),CODES:new Map,showCode:()=>{},redraw:()=>{}};
}
