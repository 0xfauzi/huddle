const {chromium}=require('playwright'),{theme}=require('./check.js'),{spawn}=require('child_process');
(async()=>{const b=await chromium.launch();const p=await(await b.newContext({viewport:{width:1440,height:900}})).newPage();
for(const s of ['team','computer','first'])await p.goto('file://$SCRATCH/p9/design3/full/index.html?p9='+s).then(()=>p.waitForTimeout(900)).then(async()=>{const r=await theme(p);console.log('prototype',s,'foreign',r.foreign.length)});
for(const u of process.argv.slice(2)){await p.goto(u);await p.waitForTimeout(2500);const r=await theme(p);console.log('\nreal',await p.title(),(await p.evaluate(()=>document.body.innerText.slice(0,60))).replace(/\n/g,' | '),'foreign',r.foreign.length,'inks',r.inks.length);for(const f of r.foreign.slice(0,14))console.log('  ',f.kind,f.what,'x'+f.n,JSON.stringify(f.ex))}
await b.close()})()
