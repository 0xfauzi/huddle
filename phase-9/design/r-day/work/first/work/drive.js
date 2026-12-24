// node drive.js world.json who outdir steps.json : opens the person's real page, runs steps [{w,h,dark,js,click,text,shot,full,wait,eval}]
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
(async () => {
  const [wf, who, dir, sf] = process.argv.slice(2);
  const w = JSON.parse(fs.readFileSync(wf));
  const env = { ...process.env, ...w.people[who].env };
  const lines = execFileSync('/home/user/huddle-p9-page/target/debug/huddle', ['page', '--print'], { env }).toString().trim().split('\n');
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const logs = [];
  p.on('pageerror', e => logs.push('pageerror ' + e.message));
  await p.goto('file://' + lines[lines.length - 1].trim());
  await p.waitForURL(/^http:\/\/127\.0\.0\.1:\d+\/claim$/, { timeout: 20000 });
  await p.waitForTimeout(2500);
  for (const s of JSON.parse(fs.readFileSync(sf))) {
    try {
      if (s.w) await p.setViewportSize({ width: s.w, height: s.h || 900 });
      if (s.dark != null) await p.emulateMedia({ colorScheme: s.dark ? 'dark' : 'light' });
      if (s.js) await p.evaluate(s.js);
      if (s.click) await p.getByText(s.click, { exact: !!s.exact }).first().click({ timeout: 4000 });
      if (s.type) await p.keyboard.type(s.type);
      if (s.key) await p.keyboard.press(s.key);
      await p.waitForTimeout(s.wait || 1200);
      if (s.shot) await p.screenshot({ path: `${dir}/${s.shot}.png`, fullPage: !!s.full });
      if (s.text) console.log('== ' + (s.shot||'') + '\n' + (await p.evaluate(() => document.body.innerText)).slice(0, s.text));
      if (s.eval) console.log('== ' + JSON.stringify(await p.evaluate(s.eval)));
    } catch (e) { console.log('STEP ERR', JSON.stringify(s), e.message.split('\n')[0]); }
  }
  if (logs.length) console.log('LOGS', logs.join('\n'));
  await b.close();
})();
