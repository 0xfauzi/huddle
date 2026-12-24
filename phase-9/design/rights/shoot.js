// node shoot.js STATES WIDTHS THEMES [outdir] [full]
const {chromium}=require('/opt/node-tools/node_modules/playwright');
const [,,st,ws='1440',th='light',out='shots',full='']=process.argv;
(async()=>{const b=await chromium.launch();const errs=[];
 const states=st.split(','),W=ws.split(',').map(Number),T=th.split(',');
 for(const t of T)for(const w of W){const c=await b.newContext({viewport:{width:w,height:w<500?860:900},deviceScaleFactor:2,colorScheme:t==='dark'?'dark':'light'});
  await Promise.all(chunk(states,6).map(async part=>{const p=await c.newPage();p.on('pageerror',e=>errs.push(part[0]+': '+e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
   for(const s of part){await p.goto('file://'+__dirname+'/proto/index.html?s='+s);await p.waitForSelector('body[data-ready]');await p.waitForTimeout(s.includes('motion')?0:800);
    if(full){const H=await p.evaluate(()=>Math.max(document.querySelector('#scroll').scrollHeight+60,document.querySelector('#side9')?.scrollHeight+120||0));const vh=w<500?860:900;if(H>vh){await p.setViewportSize({width:w,height:Math.min(H,4000)});await p.waitForTimeout(500)}}
    await p.screenshot({path:`${out}/${s}-${w}${t==='dark'?'-dark':''}.png`});if(full)await p.setViewportSize({width:w,height:w<500?860:900})}
   await p.close()}));await c.close()}
 console.log(errs.join('\n')||'no errors');await b.close()})();
function chunk(a,n){const r=Array.from({length:n},()=>[]);a.forEach((x,i)=>r[i%n].push(x));return r.filter(x=>x.length)}
