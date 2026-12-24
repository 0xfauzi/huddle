'use strict';
/* The prototype's stand-in for page.js: the same HUD.core helpers the screens use (copied from src/web/page.js), a
   fixed "now" (22 Dec 2026, 14:20), and no daemon. Only this file and proto.js are prototype; rights.js and rights.css
   are written to be moved into src/web as they are. */
var HUD={api:{},boot:{},screens:{}};
{
const NOW=new Date(2026,11,22,14,20,0,0).getTime();
let skew=0;const RD=Date;window.Date=class extends RD{constructor(...a){super(...(a.length?a:[NOW+skew]))}static now(){return NOW+skew}};HUD.skew=ms=>{skew=ms};
const $=(s,r=document)=>r.querySelector(s),NS='http://www.w3.org/2000/svg';
const vis=x=>x;
const h=(t,o={},...k)=>{const e=document.createElement(t);for(const[a,v]of Object.entries(o)){if(v==null||v===false)continue;if(a==='on')e.onclick=v;else if(a==='cls')e.className=v;else if(a==='css')e.style.cssText=v;else if(/^on/i.test(a)||a==='style')throw new Error('no '+a);else e.setAttribute(a,v)}e.append(...k.flat(9).filter(x=>x!=null&&x!==false).flatMap(x=>typeof x==='number'?String(x):vis(x)));return e};
const sv=(t,o)=>{const e=document.createElementNS(NS,t);for(const[a,v]of Object.entries(o))a==='style'?e.style.cssText=v:e.setAttribute(a,v);return e};
const say=t=>{const e=$('#tell');e.textContent='';requestAnimationFrame(()=>e.textContent=String(t))};
const two=n=>String(n).padStart(2,'0'),hm=ms=>{const d=new Date(ms);return two(d.getHours())+':'+two(d.getMinutes())};
const plural=(n,w)=>`${n} ${w}${n===1?'':'s'}`;
const list=a=>a.length>1?a.slice(0,-1).join(', ')+' and '+a.at(-1):a[0]||'';
const still=matchMedia('(prefers-reduced-motion:reduce)');
const play=(e,k,o)=>still.matches||!e?null:e.animate(k,{easing:'cubic-bezier(.16,1,.3,1)',fill:'backwards',...o});
const dayWord=ms=>{const d=new Date(ms),t=new Date(Date.now());t.setHours(0,0,0,0);const days=Math.round((t-new Date(d).setHours(0,0,0,0))/86400000);return days===1?'yesterday':days<7?d.toLocaleDateString('en-GB',{weekday:'long'}).toLowerCase():d.toLocaleDateString('en-GB',{day:'numeric',month:'long'})};
const CODES=new Map();
let drawQ=0;const redraw=()=>{if(drawQ)return;drawQ=requestAnimationFrame(()=>{drawQ=0;HUD.draw9?.()})};
const showCode=(key,c)=>{CODES.set(key,c);redraw()};
HUD.core={$,h,sv,say,vis,vist:x=>x,marked:s=>[String(s)],hm,two,plural,list,base:p=>String(p).split('/').pop(),agentName:a=>({'claude-code':'Claude Code',codex:'Codex'}[a]||a),col:p=>'var(--p0)',tint:()=>'',alert9:say,showCode,CODES,still,play,dayWord,
 me:()=>'alice',view:()=>null,redraw,refetch:()=>{},load:()=>{}};
HUD.nav={place(){},project(){},session(){},colours(){},where:()=>'rights'};
HUD.state={machine:'alice-laptop',window:{ok:true}};
}
