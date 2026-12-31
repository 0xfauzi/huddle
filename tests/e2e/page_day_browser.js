// node page_day_browser.js world.json person outdir specs-json: opens the person's page once, then for each spec sets the size and colours, runs its js, screenshots it (scale 2) and prints what its eval returns.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
(async () => {
  const [wf, who, dir, specs] = process.argv.slice(2);
  const w = JSON.parse(fs.readFileSync(wf));
  const env = { ...process.env, ...w.people[who].env };
  const lines = execFileSync(process.env.HUDDLE_BIN, ['page', '--print'], { env }).toString().trim().split('\n');
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  const logs = [];
  p.on('console', c => { if (c.type() === 'error') logs.push(c.text()); });
  p.on('pageerror', e => logs.push('pageerror ' + e.message));
  await p.goto('file://' + lines[lines.length - 1].trim());
  await p.waitForURL(/^http:\/\/127\.0\.0\.1:\d+\/claim$/, { timeout: 20000 });
  await p.waitForTimeout(3000);
  for (const s of JSON.parse(specs)) {
    await p.setViewportSize({ width: s.w || 1440, height: s.h || 900 });
    await p.emulateMedia({ colorScheme: s.dark ? 'dark' : 'light' });
    if (s.js) await p.evaluate(s.js);
    await p.waitForTimeout(s.wait || 1600);
    // what this screen is to show may come later on a slow computer; when it never does, the check says so
    // (asked with evaluate: waitForFunction would compile text in the page, which its CSP forbids)
    if (s.until) for (const t0 = Date.now(); Date.now() - t0 < 15000 && !(await p.evaluate(s.until)); ) await p.waitForTimeout(200);
    await p.screenshot({ path: `${dir}/${s.name}.png`, fullPage: !!s.full, animations: 'disabled' });
    if (s.text) console.log('== ' + s.name + '\n' + await p.evaluate(() => document.body.innerText));
    if (s.eval) console.log('== ' + s.name + ' ' + JSON.stringify(await p.evaluate(s.eval)));
  }
  if (logs.length) console.log('LOGS', logs.join('\n'));
  await b.close();
})();
