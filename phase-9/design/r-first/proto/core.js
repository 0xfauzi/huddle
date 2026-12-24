'use strict';
/* The prototype's stand-in for page.js's HUD.core: the same h(), sv(), hm(), say() and names, so that draw.js and
   clock.js run unchanged and first.js moves over as it is. Nothing in this file is part of the design. */
window.HUD={screens:{},state:null};
{
const $=(s,r=document)=>r.querySelector(s),NS='http://www.w3.org/2000/svg';
const h=(t,o={},...k)=>{const e=document.createElement(t);for(const[a,v]of Object.entries(o)){if(v==null||v===false)continue;if(a==='on')e.onclick=v;else if(a==='cls')e.className=v;else if(a==='css')e.style.cssText=v;else if(/^on/i.test(a)||a==='style')throw new Error('no '+a);else e.setAttribute(a,v)}e.append(...k.flat(9).filter(x=>x!=null&&x!==false).map(x=>typeof x==='number'?String(x):x));return e};
const sv=(t,o)=>{const e=document.createElementNS(NS,t);for(const[a,v]of Object.entries(o))a==='style'?e.style.cssText=v:e.setAttribute(a,v);return e};
const two=n=>String(n).padStart(2,'0'),hm=ms=>{const d=new Date(ms);return two(d.getHours())+':'+two(d.getMinutes())};
const AGENTS={'claude-code':['Claude Code','Claude'],codex:['Codex','Codex'],gemini:['Gemini CLI','Gemini']};
const agentName=(a,short)=>(AGENTS[a]||[a,a])[short?1:0];
const list=a=>a.length>1?a.slice(0,-1).join(', ')+' and '+a.at(-1):a[0]||'';
const plural=(n,w)=>`${n} ${w}${n===1?'':'s'}`;
const still=matchMedia('(prefers-reduced-motion:reduce)');
const COL={alice:0,bob:1,carol:2,dana:3,eli:4};
const col=p=>`var(--p${COL[p]??0})`,tint=p=>`var(--p${COL[p]??0}-t)`;
const say=t=>{const e=$('#tell');e.textContent='';requestAnimationFrame(()=>e.textContent=t)};
const play=(e,k,o)=>still.matches||!e.animate?null:e.animate(k,o);
const CODES=new Map();
HUD.core={$,h,sv,hm,two,agentName,list,plural,still,col,tint,say,play,CODES,me:()=>HUD.state?.me||'alice',redraw:()=>HUD.redraw&&HUD.redraw(),
 showCode:(k,c)=>{CODES.set(k,{code:c});HUD.redraw&&HUD.redraw()},alert9:t=>say(t)};
}
