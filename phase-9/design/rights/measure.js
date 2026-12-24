// node measure.js : the script checks the design bar asks for, over every state, width and theme
const {chromium}=require('/opt/node-tools/node_modules/playwright');
const fs=require('fs');const ST=[...new Set([...fs.readFileSync('proto/proto.js','utf8').matchAll(/'([a-z0-9-]+)':\(\)=>/g)].map(x=>x[1]))].filter(x=>!x.startsWith('idea')&&x!=='access-cut-motion');
(async()=>{const b=await chromium.launch();const out=[];
 for(const theme of['light','dark'])for(const w of[1440,720,400]){const c=await b.newContext({viewport:{width:w,height:w<500?860:900},colorScheme:theme,reducedMotion:'reduce'});const p=await c.newPage();
  for(const s of ST){await p.goto('file://'+__dirname+'/proto/index.html?s='+s);await p.waitForSelector('body[data-ready]');await p.waitForTimeout(250);
   const r=await p.evaluate(({w})=>{const lum=c=>{const m=c.match(/[\d.]+/g).map(Number);const f=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4};return[.2126*f(m[0])+.7152*f(m[1])+.0722*f(m[2]),m[3]??1]};
    const bg=getComputedStyle(document.body).backgroundColor,[Lb]=lum(bg);const ratio=(a,b2)=>(Math.max(a,b2)+.05)/(Math.min(a,b2)+.05);
    const vis=e=>{let o=1;for(let x=e;x&&x!==document.body;x=x.parentElement){const cs=getComputedStyle(x);o*=+cs.opacity;if(cs.visibility==='hidden'||cs.display==='none')return 0}return o};
    const main=document.querySelector('#p9');const texts=[...main.querySelectorAll('*')].filter(e=>[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())&&!e.closest('svg,.sr'));
    const boxes=[];let low=[];
    for(const e of texts){const o=vis(e);if(o<.9)continue;const rg=document.createRange();for(const n of e.childNodes){if(n.nodeType!==3||!n.textContent.trim())continue;rg.selectNodeContents(n);for(const q of rg.getClientRects())if(q.width>1)boxes.push({e,q:{l:q.left,r:q.right,t:q.top,b:q.bottom},t:n.textContent.trim().slice(0,24)})}
     const cs=getComputedStyle(e);const[Lc,a]=lum(cs.color);if(a<.99)continue;let L2=Lb;for(let x=e;x;x=x.parentElement){const bc=getComputedStyle(x).backgroundColor;const[lb2,ab]=lum(bc);if(ab>.9){L2=lb2;break}}const k=ratio(Lc,L2);if(k<4.5&&!e.closest('.dim,.rg-day,.old,.tm-axis'))low.push(e.textContent.trim().slice(0,24)+' '+k.toFixed(2))}
    let over=[];for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const A=boxes[i].q,B=boxes[j].q;if(boxes[i].e.contains(boxes[j].e)||boxes[j].e.contains(boxes[i].e))continue;const ox=Math.min(A.r,B.r)-Math.max(A.l,B.l),oy=Math.min(A.b,B.b)-Math.max(A.t,B.t);if(ox>2&&oy>3)over.push(boxes[i].t+' / '+boxes[j].t)}
    /* text over a strand: points along every drawn line and thread, against every text box */
    const pts=[];for(const g of main.querySelectorAll('svg path,svg line')){if(g.closest('.rg-hits')||g.classList.contains('rg-halo')||g.classList.contains('rg-hit')||vis(g)<.9||g.closest('.rg-day'))continue;let L=0;try{L=g.getTotalLength()}catch(e){continue}const M=g.getScreenCTM();if(!M)continue;for(let d=0;d<=L;d+=3){const q=g.getPointAtLength(d);pts.push([M.a*q.x+M.c*q.y+M.e,M.b*q.x+M.d*q.y+M.f,g.getAttribute('class')||'line'])}}
    const crossed=new Set();for(const B of boxes){if(B.e.closest('.dim,.rg-ghost'))continue;for(const[x,y,c]of pts)if(x>B.q.l+1&&x<B.q.r-1&&y>B.q.t+2&&y<B.q.b-2){crossed.add(B.t+' x '+c);break}}
    over.push(...[...crossed].map(x=>'STRAND '+x));
    const sc=document.querySelector('#scroll');const side=sc.scrollWidth>sc.clientWidth+1||document.documentElement.scrollWidth>innerWidth+1;
    const min=w<500?44:24;const small=[...document.querySelectorAll('#p9 button,#p9 a,#p9 label,#p9 .lnk')].filter(e=>vis(e)>.9).map(e=>{const q=e.getBoundingClientRect();return{t:e.textContent.trim().slice(0,20),h:q.height,w:q.width}}).filter(q=>q.w>0&&(q.h<min&&q.w<min||q.h<(w<500?24:20)));
    const lead=document.querySelector('#p9 .k:not(.o):not(.s)');const fold=lead?Math.round(lead.getBoundingClientRect().bottom):null;
    return{side,over:over.slice(0,6),low:[...new Set(low)].slice(0,5),small:small.slice(0,5).map(q=>q.t+' '+Math.round(q.w)+'x'+Math.round(q.h)),nSmall:small.length,fold}},{w});
   out.push({s,w,theme,...r})}
  await c.close()}
 fs.writeFileSync('shots/measure.json',JSON.stringify(out,null,1));
 const bad=out.filter(r=>r.side||r.over.length||r.low.length||(r.w===1440&&r.fold&&r.fold>900));
 console.log('runs',out.length,'with a problem',bad.length);
 for(const r of bad)console.log(r.s,r.w,r.theme,r.side?'SIDEWAYS':'',r.over.length?'OVER '+r.over.join(' | '):'',r.low.length?'LOW '+r.low.join(' | '):'',r.fold>900?'FOLD '+r.fold:'');
 const sm={};for(const r of out)if(r.nSmall)sm[r.w]=(sm[r.w]||new Set()),r.small.forEach(x=>sm[r.w].add(x));for(const k in sm)console.log('small targets at',k,[...sm[k]].slice(0,12).join(' | '));
 await b.close()})();
