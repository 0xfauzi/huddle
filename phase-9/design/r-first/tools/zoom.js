// 200% crops of the joints, ends and labels the bar asks to look at.
const {chromium}=require('playwright');const path=require('path');const P=path.resolve(__dirname,'../proto/index.html');const out=path.resolve(__dirname,'../proof/zoom');
const CUTS=[['together',1440,'rope gathering and fanning to names',  sel=>'nowRope'],['arrived',1440,'friend leaving your strand, ring, step'],['link',1440,'hooks settling, unfinished ring'],['relay-own-key',1440,'fork into team name and ways'],['b-joined',1440,'let in by alice-laptop'],['together',400,'rope at 400'],['b-offline',1440,'grey hair to open ring'],['fail',1440,'cut on the strand']];
(async()=>{const b=await chromium.launch();require('fs').mkdirSync(out,{recursive:true});
 for(const [k,w,what] of CUTS){const p=await b.newPage({viewport:{width:w,height:w<500?860:900},deviceScaleFactor:2});await p.goto(`file://${P}?shot=1&s=${k}`);await p.waitForTimeout(250);
  const box=await p.evaluate(({k})=>{const s=document.querySelector('.f1stage').getBoundingClientRect();const r=[...document.querySelectorAll('.f1ring,[data-k=ring],[data-k^=in\\:],[data-k=letin-r],[data-k=cut],[data-k$=r]')][0];
   let x=r?r.getBoundingClientRect().left:s.left+s.width*.6,y=r?r.getBoundingClientRect().top:s.top+120;return{x:Math.max(0,x-260),y:Math.max(0,y-170)}},{k});
  await p.screenshot({path:`${out}/${k}-${w}.png`,clip:{x:box.x,y:box.y,width:Math.min(520,w-box.x),height:340}});await p.close()}
 await b.close()})();
