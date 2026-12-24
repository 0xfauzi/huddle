'use strict';
/* The prototype's stand-in for page.js's HUD.core: the same names (h, sv, hm, say, list, plural, dayWord, marked, me,
   view, redraw, CODES, still), so that draw.js, clock.js and the Team files run unchanged. The prototype's clock is
   fixed: Date.now() is Tuesday 22 December 2026, 14:20, local time. Nothing in this file is part of the design. */
window.HUD={screens:{},nav:{colours(){},place(){},session(){},project(){}}};
{
const NOW=new Date(2026,11,22,14,20,0).getTime();
const q=new URLSearchParams(location.search);
const SHIFT=+(q.get('t')||0)*60000;/* ?t=minutes: the clock later, for motion frames */
Date.now=()=>NOW+SHIFT+(window.__tick||0);
const $=(s,r=document)=>r.querySelector(s),NS='http://www.w3.org/2000/svg';
const h=(t,o={},...k)=>{const e=document.createElement(t);for(const[a,v]of Object.entries(o||{})){if(v==null||v===false)continue;if(a==='on')e.onclick=v;else if(a==='cls')e.className=v;else if(a==='css')e.style.cssText=v;else e.setAttribute(a,v)}e.append(...k.flat(9).filter(x=>x!=null&&x!==false).map(x=>typeof x==='number'?String(x):x));return e};
const sv=(t,o={})=>{const e=document.createElementNS(NS,t);for(const[a,v]of Object.entries(o))a==='style'?e.style.cssText=v:e.setAttribute(a,v);return e};
const two=n=>String(n).padStart(2,'0'),hm=ms=>{const d=new Date(ms);return two(d.getHours())+':'+two(d.getMinutes())};
const AG={'claude-code':'Claude Code',codex:'Codex',gemini:'Gemini CLI'};
const agentName=a=>AG[a]||a;
const list=a=>a.length>1?a.slice(0,-1).join(', ')+' and '+a[a.length-1]:a[0]||'';
const plural=(n,w)=>`${n} ${w}${n===1?'':'s'}`;
const still=matchMedia('(prefers-reduced-motion:reduce)');
const dayWord=ms=>{const d=new Date(ms),t=new Date(Date.now());t.setHours(0,0,0,0);const days=Math.round((t-new Date(d).setHours(0,0,0,0))/86400000);return days===1?'yesterday':days<7?d.toLocaleDateString('en-GB',{weekday:'long'}).toLowerCase():d.toLocaleDateString('en-GB',{day:'numeric',month:'long'})};
const say=t=>{const e=$('#tell');e.textContent='';requestAnimationFrame(()=>e.textContent=t)};
const marked=s=>String(s);
const CODES=new Map();
const showCode=(k,code,said)=>{CODES.set(k,{code,said});HUD.redraw&&HUD.redraw()};
HUD.core={$,h,sv,hm,two,agentName,list,plural,still,dayWord,say,marked,CODES,showCode,me:()=>'alice',view:()=>null,col:n=>'var(--p0)',redraw:()=>HUD.redraw&&HUD.redraw()};
HUD.state={window:{ok:q.get('nowin')?false:true,why:'Huddle cannot open its window on this computer: it has no screen.'}};
}
