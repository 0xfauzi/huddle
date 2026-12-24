// node motion.js : frames of each change, paused at fixed times, into shots/mo/
const {chromium}=require('/opt/node-tools/node_modules/playwright');
const M=[['access-cut-motion',[0,140,280,420,640],'.rg-stage'],['give-done',[0,200,450,700,950],'.rg-stage'],['person-reach-trying',[0,250,500,800],'.rg-reach'],['give-slide-motion',[0,80,160,320],'.rg-stage']];
(async()=>{const b=await chromium.launch();const c=await b.newContext({viewport:{width:1440,height:900},deviceScaleFactor:2});const p=await c.newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 for(const[s,ts,sel]of M){await p.goto('file://'+__dirname+'/proto/index.html?s='+s);await p.waitForSelector('body[data-ready]');await p.waitForTimeout(60);
  const n=await p.evaluate(()=>{const a=document.getAnimations();a.forEach(x=>x.pause());return a.length});
  for(const t of ts){await p.evaluate(t=>document.getAnimations().forEach(x=>{x.currentTime=t}),t);await p.waitForTimeout(30);
   const el=await p.$(sel);const bb=await el.boundingBox();const clip=s==='person-reach-trying'?{x:bb.x-10,y:bb.y-10,width:Math.min(400,bb.width+20),height:bb.height+20}:{x:bb.x,y:bb.y+40,width:Math.min(bb.width,1000),height:260};
   await p.screenshot({path:`shots/mo/${s}-${String(t).padStart(4,'0')}.png`,clip})}
  console.log(s,n,'animations')}
 console.log(errs.join('\n')||'no errors');await b.close()})();
