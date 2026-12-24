// node measure.js states widths [dark]  -> prints problems per state and width
// Checks: no sideways scroll; no text box over another text box; no text over a drawn strand;
// contrast of every text node >= 4.5:1 against the page; targets >= 24px (44px at 400);
// the main action (first filled button, else first button) above the fold at 1440x900.
const {chromium}=require('playwright');
const [st,ws,dark]=process.argv.slice(2);
(async()=>{const b=await chromium.launch();let bad=0,n=0;
for(const w of ws.split(',').map(Number)){const c=await b.newContext({viewport:{width:w,height:w<500?860:900},colorScheme:dark==='dark'?'dark':'light',reducedMotion:'reduce'});const p=await c.newPage();
 for(const k of st.split(' ')){await p.goto('file://'+__dirname+'/proto/index.html?'+(k.startsWith('idea')?'idea='+k.slice(4)+'&s=five':'s='+encodeURIComponent(k)));await p.waitForTimeout(300);
  const r=await p.evaluate((w)=>{const out=[];const D=document.documentElement;
   if(D.scrollWidth>innerWidth+1)out.push('sideways scroll '+D.scrollWidth);
   const lum=c=>{const m=c.match(/[\d.]+/g).map(Number);const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return [.2126*f(m[0])+.7152*f(m[1])+.0722*f(m[2]),m[3]===undefined?1:m[3]]};
   const bgOf=el=>{for(let e=el;e;e=e.parentElement){const c=getComputedStyle(e).backgroundColor;const m=c.match(/[\d.]+/g);if(m&&(m[3]===undefined||+m[3]>.5))return c}return getComputedStyle(document.body).backgroundColor};
   // text boxes: leaf elements with own text
   const T=[];const walker=document.createTreeWalker(document.querySelector('#p9')||document.body,NodeFilter.SHOW_TEXT);
   while(walker.nextNode()){const t=walker.currentNode;if(!t.data.trim())continue;const el=t.parentElement;const cs=getComputedStyle(el);if(cs.visibility==='hidden'||cs.display==='none'||+cs.opacity===0)continue;
    const rg=document.createRange();rg.selectNodeContents(t);const box=el.getBoundingClientRect();for(const q of rg.getClientRects()){if(q.width<2)continue;if(q.top>=box.bottom-1)continue;/* a clamped line that is not shown */{const lh=parseFloat(cs.lineHeight)||q.height,cut=Math.max(0,(q.height-lh)/2);T.push({el,q:{left:q.left,right:q.right,top:q.top+cut,bottom:q.bottom-cut},txt:t.data.trim().slice(0,30)})}}
    const [lf]=lum(cs.color),[lb]=lum(bgOf(el));const cr=(Math.max(lf,lb)+.05)/(Math.min(lf,lb)+.05);if(cr<4.5)out.push(`contrast ${cr.toFixed(2)} "${t.data.trim().slice(0,30)}"`)}
   for(let i=0;i<T.length;i++)for(let j=i+1;j<T.length;j++){const a=T[i].q,c=T[j].q;if(T[i].el===T[j].el||T[i].el.contains(T[j].el)||T[j].el.contains(T[i].el))continue;const ox=Math.min(a.right,c.right)-Math.max(a.left,c.left),oy=Math.min(a.bottom,c.bottom)-Math.max(a.top,c.top);if(ox>2&&oy>3)out.push(`text over text "${T[i].txt}" / "${T[j].txt}"`)}
   // strands: sample the drawn paths of the session picture
   const pts=[];for(const s of document.querySelectorAll('svg.tm-ink path:not(.tm-halo):not(.tm-halo2):not(.tm-gap), svg.tm-ink rect, svg.tm-ink line')){const sw=parseFloat(getComputedStyle(s).strokeWidth)||1;const fill=getComputedStyle(s).fill;if(s.closest('defs'))continue;let L=0;try{L=s.getTotalLength()}catch(e){}const m=s.getScreenCTM();if(!m||!L)continue;
    for(let d=0;d<=L;d+=4){const P=s.getPointAtLength(d);pts.push([m.a*P.x+m.c*P.y+m.e,m.b*P.x+m.d*P.y+m.f])}}
   for(const t of T){const q=t.q;if(t.el.closest('.tm-axis')&&false)continue;let hit=0;for(const[x,y]of pts)if(x>q.left+1&&x<q.right-1&&y>q.top+2&&y<q.bottom-2){hit++;if(hit>1)break}if(hit>1)out.push(`text over strand "${t.txt}"`)}
   const min=innerWidth<500?44:24;
   for(const e of document.querySelectorAll('#p9 button,#p9 a,#p9 [tabindex="0"],#p9 textarea')){const q0=e.getBoundingClientRect();if(!q0.width)continue;const af=getComputedStyle(e,'::after');const ex=af.content!=='none'&&af.position==='absolute'?-parseFloat(af.top)||0:0;const q={width:q0.width,height:q0.height+2*ex,bottom:q0.bottom};if(q.height<min-0.5&&!e.classList.contains('lnk')&&!e.classList.contains('pick'))out.push(`target ${Math.round(q.width)}x${Math.round(q.height)} "${e.textContent.trim().slice(0,20)}"`);
    if((e.classList.contains('lnk')||e.classList.contains('pick'))&&q.height<(innerWidth<500?24:18))out.push(`inline target ${Math.round(q.height)} "${e.textContent.trim().slice(0,20)}"`)}
   if(innerWidth>=1400){const k=document.querySelector('#p9 .k:not(.o)')||document.querySelector('#p9 .k');if(k){const q=k.getBoundingClientRect();if(q.bottom>innerHeight)out.push('main action below fold '+Math.round(q.bottom))}}
   return [...new Set(out)]},w);
  n++;if(r.length){bad++;console.log(`${k} @${w}${dark?' dark':''}:\n  `+r.slice(0,12).join('\n  '))}}
 await c.close()}
console.log(`${n} pictures measured, ${bad} with problems`);await b.close()})();
