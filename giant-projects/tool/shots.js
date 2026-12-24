// every state and size at scale 2 into ../pictures
const {chromium}=require('playwright');const path=require('path');
const B='file://'+path.resolve(__dirname,'../proto/screen.html');
const fold="(()=>{const e=document.querySelector('section.fold9 .lb'),s=document.querySelector('#scroll');if(e)s.scrollTop+=e.getBoundingClientRect().top-s.getBoundingClientRect().top-(innerWidth<900?60:300)})()";
const sess=t=>`[...document.querySelectorAll('#cv .nm9')].find(b=>b.textContent==='${t}').click()`;
const S=[
 // name, query, width, actions
 ['day-twenty-alice','world=twenty',[] ],
 ['day-twenty-alice-fold-a','world=twenty',[['js',fold]]],
 ['day-twenty-alice-shown','world=twenty',[['js',fold],['js',"document.querySelector('section.fold9 .fo9t9').click()"],['wait',1200],['js',fold]]],
 ['day-twenty-alice-first','world=twenty&first=1',[]],
 ['day-twenty-alice-lead','world=twenty&lead=1',[['js',fold]]],
 ['day-twenty-alice-held','world=twenty&held=1',[['js',fold]]],
 ['day-twenty-alice-earlier','world=twenty',[['js',"(()=>{const e=document.querySelector('#past'),s=document.querySelector('#scroll');if(e)s.scrollTop+=e.getBoundingClientRect().top-s.getBoundingClientRect().top-120})()"]]],
 ['day-twenty-gus-nothing-near','world=twenty&as=gus',[]],
 ['day-five-dana-lead','world=five&as=dana',[]],
 ['day-five-alice','world=five',[]],
 ['day-agreed','world=agreed',[]],
 ['day-two-friends','world=two',[]],
 ['away-twenty-eli','world=twenty&as=eli',[]],
 ['away-twenty-eli-shown','world=twenty&as=eli',[['js',"document.querySelector('.aw9 .lnk').click()"]]],
 ['find-inbox','world=twenty',[['key','/'],['type','inbox'],['wait',500]]],
 ['find-token','world=twenty',[['key','/'],['type','token'],['wait',500]]],
 ['find-nothing','world=twenty',[['key','/'],['type','zzq handler'],['wait',500]]],
 ['folder-inbox','world=twenty',[['js',"document.querySelector('.meta9 .tk[title*=index]').click()"],['wait',800],['js',"document.querySelector('.th9f').click()"]]],
 ['folder-dashboards','world=twenty',[['js',"HUD.parts.openFolder('acme/sentry','static/app/views/dashboards')"]]],
 ['theirs-quinn','world=twenty',[['js',"document.querySelector('.meta9 .tk[title*=index]').click()"]]],
 ['session-508','world=twenty',[['js',sess('seer-content')]]],
 ['session-508-open','world=twenty',[['js',sess('seer-content')],['wait',900],['js',"document.querySelectorAll('#map button.cell.g')[1].click()"],['wait',600],['js',"document.querySelectorAll('#map .cell.g')[1].scrollIntoView({block:'start'})"]]],
 ['turn-38','world=twenty',[['js',sess('seer-content')],['wait',900],['js',"[...document.querySelectorAll('#zoom button')].find(b=>b.textContent==='Turn').click()"]]],
 ['team-held','world=twenty&held=1',[['js',"[...document.querySelectorAll('#zoom button')].find(b=>b.textContent==='Team').click()"]]],
];
const only=process.argv[2]?new RegExp(process.argv[2]):null;
(async()=>{const b=await chromium.launch();
for(const theme of ['light','dark'])for(const w of [1440,400])for(const [n,q,acts] of S){
 // dark: the main screens only, at both widths
 if(theme==='dark'&&!/^(day-twenty-alice|day-twenty-alice-fold-a|day-twenty-alice-shown|session-508|folder-inbox|folder-dashboards|find-token|away-twenty-eli-shown)$/.test(n))continue;
 if(w===400&&/team-held|session-508-open/.test(n))continue;
 const name=`${n}-${w}${theme==='dark'?'-dark':''}`;if(only&&!only.test(name))continue;
 const c=await b.newContext({viewport:{width:w,height:w===400?860:900},deviceScaleFactor:2,timezoneId:'UTC'});const p=await c.newPage();const er=[];p.on('pageerror',e=>er.push(e.message));
 await p.goto(B+'?hold=1&theme='+theme+'&'+q);await p.waitForFunction(()=>document.fonts.status==='loaded');await p.waitForTimeout(1600);
 for(const[k,v]of acts){if(k==='js')await p.evaluate(v).catch(e=>er.push('act: '+e.message.split('\n')[0]));else if(k==='key')await p.keyboard.press(v);else if(k==='type')await p.keyboard.type(v);else if(k==='wait')await p.waitForTimeout(v);await p.waitForTimeout(700)}
 await p.waitForTimeout(500);await p.screenshot({path:path.resolve(__dirname,'../pictures/'+name+'.png')});console.log(name,er.length?JSON.stringify(er.slice(0,2)):'');await c.close()}
await b.close()})();
