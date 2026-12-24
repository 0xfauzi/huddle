// node measure.js STATES  -> checks each state at 1440, 720, 400, light and dark
// 1 no sideways scroll; 2 no text over other text or over a drawn line in the write/held drawing;
// 3 text contrast >= 4.5:1 in the panel and the waits; 4 targets >= 24px (44px at 400), measured by hit testing;
// 5 the filled button fully above the fold at 1440x900.
const {chromium}=require('playwright');const path=require('path');
const IDX='file://'+path.join(__dirname,'..','proto','index.html');
const [st]=process.argv.slice(2);
(async()=>{const b=await chromium.launch();let bad=0,checks=0;
for(const dark of [0,1])for(const w of [1440,720,400]){
 const c=await b.newContext({viewport:{width:w,height:w<500?860:900},colorScheme:dark?'dark':'light'});const p=await c.newPage();
 await p.addInitScript(()=>{const d=new Date();d.setHours(14,20,0,0);const T=d.getTime();const N=Date.now;Date.now=()=>T+(N()-window.__t0||0);window.__t0=N()});
 for(const s of st.split(',')){await p.goto(IDX+'?s='+s);await p.waitForTimeout(1500);
  const r=await p.evaluate(([w])=>{const out=[];const scope=[...document.querySelectorAll('#side9 .mw9,#side9 .mh9,.mt9,.tm-wait,#nw9')];
   // 1 sideways
   const se=document.querySelector('#scroll');if(document.documentElement.scrollWidth>innerWidth+1||(se&&se.scrollWidth>se.clientWidth+1))out.push('sideways scroll');
   // text boxes
   const boxes=[];for(const root of scope){const tw=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;while(n=tw.nextNode()){if(!n.data.trim())continue;const el=n.parentElement;if(el.closest('svg'))continue;const cs=getComputedStyle(el);if(cs.visibility==='hidden'||cs.display==='none')continue;
     const rg=document.createRange();rg.selectNodeContents(n);for(const q of rg.getClientRects()){if(q.width<2||q.height<2)continue;{const e=document.elementFromPoint(q.left+q.width/2,q.top+q.height/2),stk=e&&e.closest('.mw9a,.mh9a');if(stk&&!stk.contains(el))continue}boxes.push({el,q,t:n.data.trim().slice(0,30)})}}}
   // 2a text over text
   for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],c=boxes[j];if(a.el===c.el)continue;
     const ix=Math.min(a.q.right,c.q.right)-Math.max(a.q.left,c.q.left),iy=Math.min(a.q.bottom,c.q.bottom)-Math.max(a.q.top,c.q.top);
     if(ix>2&&iy>4)out.push(`text over text: "${a.t}" / "${c.t}"`)}
   // 2b text over a drawn line (only the drawing of this design)
   const geo=[...document.querySelectorAll('#side9 svg.mw9g path,#side9 svg.mw9g line,#side9 svg.mw9g circle,#side9 svg.mw9g rect')];
   for(const bx of boxes){if(bx.el.closest('.mw9a,.mh9a'))continue;let hit=null;
     for(const g of geo){const m=g.getScreenCTM();if(!m)continue;let inv;try{inv=m.inverse()}catch(e){continue}const sw=parseFloat(getComputedStyle(g).strokeWidth)||1;
       for(let x=bx.q.left+2;x<bx.q.right-1&&!hit;x+=4)for(let y=bx.q.top+3;y<bx.q.bottom-2&&!hit;y+=3){const pt=new DOMPoint(x,y).matrixTransform(inv);
         const sp=g.ownerSVGElement.createSVGPoint();sp.x=pt.x;sp.y=pt.y;if((g.isPointInStroke&&g.isPointInStroke(sp))||(g.tagName!=='path'&&g.tagName!=='line'&&g.isPointInFill(sp)))hit=g.tagName}
       if(hit)break}
     if(hit)out.push(`text over a drawn ${hit}: "${bx.t}"`)}
   // 3 contrast
   const lum=c=>{const m=c.match(/[\d.]+/g).map(Number);const [r,g,b]=m.slice(0,3).map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b};
   const bgOf=el=>{for(let e=el;e;e=e.parentElement){const c=getComputedStyle(e).backgroundColor;if(c&&!/rgba\(.*,\s*0\)$/.test(c)&&c!=='transparent')return c}return getComputedStyle(document.body).backgroundColor};
   const seen=new Set();for(const bx of boxes){if(seen.has(bx.el))continue;seen.add(bx.el);const cs=getComputedStyle(bx.el);let op=1;for(let e=bx.el;e;e=e.parentElement)op*=+getComputedStyle(e).opacity;
     const fg=cs.color,bg=bgOf(bx.el);if(/rgba/.test(fg)&&+fg.match(/[\d.]+/g)[3]<1)op*=+fg.match(/[\d.]+/g)[3];
     let L1=lum(fg),L2=lum(bg);L1=L1*op+L2*(1-op);const ratio=(Math.max(L1,L2)+.05)/(Math.min(L1,L2)+.05);
     if(ratio<4.5&&!(bx.el.closest('button:disabled')))out.push(`contrast ${ratio.toFixed(2)}: "${bx.t}"`)}
   // 4 targets by hit testing
   const need=w<500?44:24;
   for(const t of scope.flatMap(r=>[...r.querySelectorAll('button,a,textarea,[tabindex="0"]')])){if(t.disabled&&!t.closest('.wr9a'))continue;const q=t.getBoundingClientRect();if(!q.width)continue;
     if(q.top<0||q.bottom>innerHeight)continue;if(!t.closest('.mw9a,.mh9a')&&[...document.querySelectorAll('.mw9a,.mh9a')].some(s=>{const r=s.getBoundingClientRect();return r.top<q.bottom&&r.bottom>q.top&&r.left<q.right&&r.right>q.left}))continue;{const e=document.elementFromPoint(q.left+q.width/2,q.top+q.height/2),stk=e&&e.closest('.mw9a,.mh9a');if(stk&&!stk.contains(t))continue}
     const cx=q.left+q.width/2,cy=q.top+q.height/2;const hits=(x,y)=>{const e=document.elementFromPoint(x,y);return e&&(e===t||t.contains(e))};
     let up=0,dn=0,l=0,rr=0;while(up<40&&hits(cx,cy-up-1))up++;while(dn<40&&hits(cx,cy+dn+1))dn++;while(l<200&&hits(cx-l-1,cy))l++;while(rr<200&&hits(cx+rr+1,cy))rr++;
     const H=up+dn+1,W=l+rr+1;if(H<need-1||W<24)out.push(`target ${W}x${H}: "${(t.textContent||t.getAttribute('aria-label')||'').trim().slice(0,30)}"`)}
   // 5 the one filled button above the fold at 1440
   if(w===1440){const k=[...document.querySelectorAll('#side9 .k:not(.o)')].filter(e=>e.offsetParent);for(const e of k){const q=e.getBoundingClientRect();if(q.bottom>900)out.push(`main action below the fold: "${e.textContent}" at ${Math.round(q.bottom)}`)}}
   return out},[w]);
  checks++;if(r.length){bad++;console.log(`${s} ${w}${dark?' dark':''}:\n  `+[...new Set(r)].join('\n  '))}}
 await c.close()}
console.log(`${checks-bad}/${checks} state pictures pass`);await b.close()})();
