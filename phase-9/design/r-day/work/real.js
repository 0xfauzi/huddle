// node real.js world.json who outdir steps.json : opens the real page; each step {name,w,h,dark,js,wait,full,text}
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
(async () => {
  const [wf, who, dir, specs] = process.argv.slice(2);
  const w = JSON.parse(fs.readFileSync(wf));
  const env = { ...process.env, ...w.people[who].env };
  const lines = execFileSync('/home/user/huddle-p9-page/target/debug/huddle', ['page', '--print'], { env }).toString().trim().split('\n');
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  p.on('pageerror', e => console.log('pageerror ' + e.message));
  await p.goto('file://' + lines[lines.length - 1].trim());
  await p.waitForURL(/^http:\/\/127\.0\.0\.1:\d+\/claim$/, { timeout: 20000 });
  await p.waitForTimeout(2500);
  for (const s of JSON.parse(fs.readFileSync(specs))) {
    await p.setViewportSize({ width: s.w || 1440, height: s.h || 900 });
    await p.emulateMedia({ colorScheme: s.dark ? 'dark' : 'light' });
    if (s.js) { try { const r = await p.evaluate(s.js); if (r !== undefined) console.log('== ' + s.name + ' ' + JSON.stringify(r)); } catch (e) { console.log('ERR ' + s.name + ' ' + e.message); } }
    await p.waitForTimeout(s.wait || 1200);
    if (s.shot !== false) await p.screenshot({ path: `${dir}/${s.name}.png`, fullPage: !!s.full });
    if (s.text) console.log('== ' + s.name + '\n' + (await p.evaluate(() => document.body.innerText)).slice(0, 4000));
  }
  await b.close();
})();
