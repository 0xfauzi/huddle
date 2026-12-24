// Builds proto/src/stubb.js: the product's own test stub (tests/web/stub.js and proto.js, copied) made to run in a
// browser, so that the real page can be served from static files with no server. Only node's modules are replaced.
const fs=require('fs'),path=require('path');
const T=__dirname,OUT=path.join(T,'..','proto','src','stubb.js');
const stub=fs.readFileSync(path.join(T,'stub.js'),'utf8'),proto=fs.readFileSync(path.join(T,'proto.js'),'utf8');
const ofl=fs.readFileSync(path.join(T,'..','proto','src','OFL.txt'),'utf8');
const js=fs.readdirSync(path.join(T,'..','proto','src')).filter(f=>f.endsWith('.js'));
const out=`'use strict';
/* tests/web/stub.js and proto.js of the product, copied unchanged and wrapped for a browser (built by tool/bundle.js) */
const STUB=(function(){
const hexb=n=>{let s='';for(let i=0;i<n;i++)s+=Math.floor(Math.random()*256).toString(16).padStart(2,'0');return s};
const hash=s=>{let h=2166136261;for(const c of String(s)){h^=c.charCodeAt(0);h=Math.imul(h,16777619)>>>0}return (h.toString(16).padStart(8,'0')).repeat(8)};
const M={http:{createServer:()=>({listen(){}})},path:{join:(...a)=>a.join('/')},
 fs:{readdirSync:()=>${JSON.stringify(js)},readFileSync:p=>/OFL/.test(p)?${JSON.stringify(ofl)}:''},
 crypto:{randomBytes:n=>({toString:()=>hexb(n)}),randomInt:n=>Math.floor(Math.random()*n),createHash:()=>({s:'',update(x){this.s+=x;return this},digest(){return hash(this.s)}})}};
const process={env:{}},__dirname='';
const pm={exports:{}};
(function(module,exports){${proto}
})(pm,pm.exports);
M['./proto']=pm.exports;
const require=n=>M[n];
const module={exports:{}};
${stub}
module.exports.inner={get,post,teamPost,liveMsg,change,W:()=>W,setAt:x=>{AT=x},ses,mach};
return module.exports;
})();
`;
fs.writeFileSync(OUT,out);console.log('wrote',OUT,out.length);
