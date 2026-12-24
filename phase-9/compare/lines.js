// lines(page): every drawn line on the page, measured for careless drawing. Kinds:
//  back    a curve that turns back on itself sideways       step   two pieces of one line meet with a jump in width
//  words   a line runs through words                         gap    two pieces of one colour almost meet
//  over    a thinner line of another colour starts on top of a strand
//  corner  a sharp corner inside a line                      steep  a curve that is all but vertical over 40 px or more
module.exports.lines=page=>page.evaluate(()=>{
 const out=[],R=n=>Math.round(n*10)/10,vis=e=>{for(let p=e;p&&p.nodeType===1;p=p.parentElement){const s=getComputedStyle(p);if(s.display==='none'||s.visibility==='hidden'||+s.opacity<.05)return false}return true};
 const bg=getComputedStyle(document.body).backgroundColor,L=[];let z=0;
 for(const svg of document.querySelectorAll('svg')){if(!vis(svg))continue;for(const e of svg.querySelectorAll('path,line')){z++;if(!vis(e))continue;const s=getComputedStyle(e),m=e.getScreenCTM();if(!m)continue;
  let T=0;try{T=e.getTotalLength()}catch(x){continue}if(T<3)continue;
  const P=q=>{const p=e.getPointAtLength(q);return[p.x*m.a+p.y*m.c+m.e,p.x*m.b+p.y*m.d+m.f]},stroked=s.stroke!=='none'&&parseFloat(s.strokeWidth)>0;
  if(stroked){if(s.stroke===bg)continue;const n=Math.min(400,Math.max(8,Math.ceil(T/2))),pts=[];for(let i=0;i<=n;i++)pts.push(P(T*i/n));L.push({z,e,k:'line',w:parseFloat(s.strokeWidth)*Math.abs(m.a),c:s.stroke,pts,T,cap:s.strokeLinecap,closed:/z\s*$/i.test(e.getAttribute('d')||''),axis:e.tagName==='line'||/^M[-\d. ]+[HV][-\d.]+$/.test(e.getAttribute('d')||'')})}
  else if(s.fill!=='none'&&s.fill!==bg){const n=Math.min(500,Math.max(12,Math.ceil(T/3))),pts=[];for(let i=0;i<=n;i++)pts.push(P(T*i/n));L.push({z,e,k:'ribbon',c:s.fill,pts,T})}}}
 const at=(l,p)=>({kind:l,x:R(p[0]),y:R(p[1]+scrollY)}),add=(kind,p,why,e)=>out.push({...at(kind,p),why,el:(e.getAttribute('class')||e.closest('[id]')?.id||'')+' '+(e.getAttribute('d')||'line').slice(0,70)});
 for(const l of L.filter(l=>l.k==='line'&&!l.axis&&!l.closed)){const p=l.pts,n=p.length;
  const dx=p[n-1][0]-p[0][0];if(Math.abs(dx)>4){const s=Math.sign(dx);let hi=p[0][0],worst=0,wp=p[0];for(const q of p){if((q[0]-hi)*s>0)hi=q[0];else if((hi-q[0])*s>worst){worst=(hi-q[0])*s;wp=q}}if(worst>1.5)add('back',wp,`${R(worst)} px`,l.e)}
  for(let i=1;i<n-1;i++){const a=Math.atan2(p[i][1]-p[i-1][1],p[i][0]-p[i-1][0]),b=Math.atan2(p[i+1][1]-p[i][1],p[i+1][0]-p[i][0]);let d=Math.abs(b-a);if(d>Math.PI)d=2*Math.PI-d;if(d>.7){add('corner',p[i],`${Math.round(d*57.3)} deg`,l.e);break}}
  const dy=Math.abs(p[n-1][1]-p[0][1]);if(dy>40&&Math.abs(dx)<dy*.35)add('steep',p[n>>1],`${R(Math.abs(dx))} wide, ${R(dy)} high`,l.e)}
 const lines=L.filter(l=>l.k==='line'&&!l.closed),ends=[];for(const l of lines){const p=l.pts,n=p.length,k=Math.min(3,n-1);ends.push({l,p:p[0],d:[p[0][0]-p[k][0],p[0][1]-p[k][1]]},{l,p:p[n-1],d:[p[n-1][0]-p[n-1-k][0],p[n-1][1]-p[n-1-k][1]]})}
 const seen=new Set();for(let i=0;i<ends.length;i++)for(let j=i+1;j<ends.length;j++){const A=ends[i],B=ends[j];if(A.l===B.l||A.l.c!==B.l.c)continue;const g=Math.hypot(A.p[0]-B.p[0],A.p[1]-B.p[1]);if(g>14)continue;
  const cos=(A.d[0]*B.d[0]+A.d[1]*B.d[1])/((Math.hypot(...A.d)*Math.hypot(...B.d))||1);if(cos>-.75)continue;const r=Math.max(A.l.w,B.l.w)/Math.min(A.l.w,B.l.w);
  if(g>1.5+Math.max(A.l.w,B.l.w)/2)add('gap',A.p,`${R(g)} px between two ends`,A.l.e);else if(r>1.7)add('step',A.p,`${R(A.l.w)} to ${R(B.l.w)}`,A.l.e)}
 for(const e of ends)if(e.l.w<=2.2)for(const b of lines)if(b!==e.l&&b.c!==e.l.c&&b.w>=5&&b.z<e.l.z&&b.pts.some(q=>Math.hypot(q[0]-e.p[0],q[1]-e.p[1])<b.w/2)){add('over',e.p,`${R(e.l.w)} on ${R(b.w)}`,e.l.e);break}
 /* words: the box from x-height to baseline of every visible run of text */
 const W=[],w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let t;while(t=w.nextNode()){if(!t.data.trim())continue;const pe=t.parentElement;if(!vis(pe)||pe.closest('script,style,noscript'))continue;const fs=parseFloat(getComputedStyle(pe).fontSize),r=document.createRange();r.selectNodeContents(t);let cov=false;for(let q=pe,i=0;q&&i<3;q=q.parentElement,i++){const b=getComputedStyle(q).backgroundColor;if(b!=='rgba(0, 0, 0, 0)'&&q!==document.body&&q!==document.documentElement){cov=true;break}}if(cov)continue;for(const b of r.getClientRects())if(b.width>3)W.push({x0:b.left+1,x1:b.right-1,y0:(b.top+b.bottom)/2-fs*.27,y1:(b.top+b.bottom)/2+fs*.24,t:t.data.trim().slice(0,30)})}
 for(const f of document.querySelectorAll('input,textarea')){if(!vis(f)||!f.value)continue;const b=f.getBoundingClientRect(),s=getComputedStyle(f),fs=parseFloat(s.fontSize),c=document.createElement('canvas').getContext('2d');c.font=`${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;W.push({x0:b.left+1,x1:b.left+Math.min(b.width,c.measureText(f.value).width),y0:(b.top+b.bottom)/2-fs*.27,y1:(b.top+b.bottom)/2+fs*.24,t:f.value})}
 const hit=new Set;for(const l of L)for(const q of l.pts){const b=W.find(b=>q[0]>b.x0&&q[0]<b.x1&&q[1]>b.y0&&q[1]<b.y1);if(b){const k=l.z+b.t;if(!hit.has(k)){hit.add(k);add('words',q,`"${b.t}"`,l.e)}}}
 return out})
