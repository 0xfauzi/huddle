// proves the measure sees what it should: puts a name on a strand and two labels on each other
const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1440,height:900}});
await p.goto('file://'+require('path').resolve(__dirname,'../proto/index.html')+'?shot=1&s=arrived');await p.waitForTimeout(200);
const r=await p.evaluate(()=>{const svg=document.querySelector('.f1stage>svg'),so=svg.getBoundingClientRect();const ink=HUD.first.inkOf(svg);
 const row=document.querySelector('.f1row');row.style.left='300px';const q=row.getBoundingClientRect();
 const hit=ink.some(([x,y,r])=>x+so.left+r-4>q.left&&x+so.left-r+4<q.right&&y+so.top+r-4>q.top+3&&y+so.top-r+4<q.bottom-3);return{ink:ink.length,hitWhenMoved:hit}});
console.log(JSON.stringify(r));await b.close()})();
