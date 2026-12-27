// Random edits under delay, duplication and loss, with the page's own text code (src/web/writing.js).
const fs=require('fs');const src=fs.readFileSync(process.argv[2],'utf8');
global.HUD={core:{h:()=>({}),me:()=>'x'},api:{}};global.document={};
eval(src);const {Doc,runs}=HUD.writing;
let seedv=1;const rnd=n=>{seedv=(seedv*1103515245+12345)%2147483648;return n?seedv%n:0};
let fails=0;
for(let seed=1;seed<=400;seed++){seedv=seed*7919;const n=2+rnd(4),names=[...Array(n)].map((_,i)=>'p'+i),docs=names.map(()=>new Doc());let fl=[];const mine=names.map(()=>[]);
 for(let step=0;step<250;step++){const w=rnd(n),d=docs[w],v=d.shown(),ops=[];const k=rnd(10);
  if(k<6){const at=rnd(v.length+1),s=[...Array(1+rnd(4))].map(()=>String.fromCharCode(97+rnd(26))).join('');ops.push({o:'i',i:d.next(names[w],s.length),a:at?v[at-1].id:null,s})}
  else if(k<9&&v.length){const at=rnd(v.length),m=1+rnd(Math.min(5,v.length-at));ops.push({o:'v',r:runs(v.slice(at,at+m).map(c=>c.id)),on:false,t:d.next(names[w],1)})}
  else{const own=mine[w].filter(o=>o.o==='i');if(!own.length)continue;const o=own[rnd(own.length)];ops.push({o:'v',r:[[o.i[0],o.i[1],[...o.s].length]],on:rnd(2)===0,t:d.next(names[w],1)})}
  for(const op of ops){d.apply(op);mine[w].push(op);for(let to=0;to<n;to++){if(to===w)continue;const r=rnd(10);if(r===0)continue;if(r===1){fl.push([step+1,to,op],[step+9,to,op])}else fl.push([step+rnd(12),to,op])}}
  const now=fl.filter(f=>f[0]<=step);fl=fl.filter(f=>f[0]>step);for(const[,to,op]of now)docs[to].apply(JSON.parse(JSON.stringify(op)))}
 for(const[,to,op]of fl)docs[to].apply(op);
 for(let a=0;a<n;a++){const w=docs[a].whole();for(let b=0;b<n;b++)if(a!==b)docs[b].merge(w)}
 const t=docs[0].text();if(!docs.every(d=>d.text()===t&&d.wait.length===0)){fails++;console.log('seed',seed,'differs')}}
console.log(fails?`FAILED ${fails}`:'400 random runs of 2 to 5 writers, 250 changes each, late, twice and lost: all the same text');
