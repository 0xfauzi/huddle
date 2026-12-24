const {chromium}=require('playwright');
// node zoom.js state width x y w h out [dark]
const [st,w,x,y,cw,ch,out,dark]=process.argv.slice(2);
(async()=>{const b=await chromium.launch();const c=await b.newContext({viewport:{width:+w,height:+w<500?860:900},deviceScaleFactor:2,colorScheme:dark?'dark':'light',reducedMotion:'reduce'});const p=await c.newPage();
const q=st.startsWith('idea')?'idea='+st.slice(4)+'&s=five':'s='+encodeURIComponent(st);
await p.goto('file://'+__dirname+'/proto/index.html?'+q);await p.waitForTimeout(500);
const H=await p.evaluate(()=>Math.max(document.querySelector('#scroll').scrollHeight+70,innerHeight));if(H>900)await p.setViewportSize({width:+w,height:Math.min(H,3200)});await p.waitForTimeout(200);
await p.screenshot({path:out,clip:{x:+x,y:+y,width:+cw,height:+ch}});await b.close()})();
