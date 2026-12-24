// theme check: what on a page is not in the agreed prototype's look. In a script: const {theme}=require('.../theme/check.js'); await theme(page) -> [{kind,what,n,ex}]
const fs=require('fs');const S=fs.readFileSync(__dirname+'/scan.js','utf8'),K=JSON.parse(fs.readFileSync(__dirname+'/tokens.json','utf8'));
const rgb=c=>c.replace(/\s/g,'');
const type=new Set(Object.keys(K.type)),size=new Set([...type].map(t=>t.replace(/\/\S+/,'')));
const PEOPLE=new Set(['--p0','--p1','--p2','--p3','--p4','--p5','--p6','--p7']);
const ks=k=>{const m=k.match(/^(\w+) ([\d.]+) (.+) (\w+)$/);return m&&{el:m[1],w:+m[2],c:m[3]}};
const weights={};for(const k in K.stroke){const s=ks(k);if(s)(weights[s.el]??=new Set()).add(s.w)}
exports.theme=async page=>{const r=await page.evaluate(S),out=[];if(!Object.keys(r.type).length)throw Error('theme check: nothing on this page (blank, or not loaded yet)');
 for(const[v,o]of Object.entries(r.type)){const big=+(v.match(/ ([\d.]+)\//)?.[1]||0)>=28;if(!big&&!type.has(v))out.push({kind:size.has(v.replace(/\/\S+/,''))?'line height':'type style',what:v,...o})}
 const near=[...type].filter(t=>/ (2[89]|[3-9]\d)/.test(t)).map(t=>t.split(' ').pop());for(const[v,o]of Object.entries(r.type))if(/ (2[89]|[3-9]\d)[\d.]*\//.test(v)&&!near.includes(v.split(' ').pop()))out.push({kind:'headline weight',what:v,...o});
 for(const[v,o]of Object.entries(r.stroke)){const s=ks(v);if(s&&weights[s.el]&&!weights[s.el].has(s.w))out.push({kind:'line weight',what:v,...o})}
 for(const[v,o]of Object.entries(r.radius))if(!K.radius[v]&&!/^0px border 0px/.test(v))out.push({kind:'button shape',what:v,...o});
 return{foreign:out.sort((a,b)=>b.n-a.n),inks:Object.keys(r.ink)}};
