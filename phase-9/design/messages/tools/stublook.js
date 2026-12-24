// Look at the real page with the stub's sample team (read only: the page files come from the p9 worktree).
const stub=require('/home/user/huddle-p9-page/tests/web/stub.js');
const {chromium}=require('playwright');
const out=process.argv[2]||'.';
(async()=>{const P=48731;const d=new Date();d.setHours(14,20,0,0);const AT=d.getTime();
 stub.scenario("pair",[P]);const srv=stub.serve(P);await fetch(`http://127.0.0.1:${P}/__world`,{method:'POST',body:JSON.stringify({scenario:'team',ports:[P],at:AT})});
 const b=await chromium.launch();
 for(const [w,dark] of [[1440,0],[400,0]]){const c=await b.newContext({viewport:{width:w,height:900},deviceScaleFactor:1,colorScheme:dark?'dark':'light'});const p=await c.newPage();
 await p.addInitScript(`Date.now=()=>${AT}`);
 await p.goto(`http://127.0.0.1:${P}/open`);await p.waitForTimeout(2500);await p.screenshot({path:`${out}/stub-team-${w}.png`});
 await p.getByRole('button',{name:'Project'}).first().click();await p.waitForTimeout(2500);await p.screenshot({path:`${out}/stub-project-${w}.png`});
 const t=await p.evaluate(()=>[...document.querySelectorAll('button')].map(b=>b.textContent.trim()).filter(Boolean).slice(0,60).join(' | '));console.log(t);
 await c.close()}
 await b.close();srv.close();process.exit(0)})();
