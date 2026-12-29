// node timeline_browser.js world.json person outdir: the project day's clock on the sparse world (timeline.py), at 1440
// and 720: the last 15 minutes, the keys on the hours, a drag into the past that stays there while the page redraws,
// a session opened and closed with the window kept, back to now; the one-minute session's target; no sideways scroll,
// no words over each other. Prints one line per check; exits 1 on the first that fails.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const fail = m => { console.log('FAIL ' + m); process.exit(1); };
(async () => {
  const [wf, who, dir] = process.argv.slice(2);
  const w = JSON.parse(fs.readFileSync(wf));
  const env = { ...process.env, ...w.people[who].env };
  const lines = execFileSync(process.env.HUDDLE_BIN, ['page', '--print'], { env }).toString().trim().split('\n');
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const logs = [];
  p.on('pageerror', e => logs.push(e.message));
  await p.goto('file://' + lines[lines.length - 1].trim());
  await p.waitForURL(/^http:\/\/127\.0\.0\.1:\d+\/claim$/, { timeout: 20000 });
  await p.waitForSelector('#cv .zr9b', { timeout: 20000 });
  const hours = () => p.evaluate(() => [...document.querySelectorAll('#cv>.hr,#cv>.nw:not([hidden]) b')].map(e => e.textContent));
  const look = () => p.evaluate(() => {
    const r = e => e.getBoundingClientRect(), cv = document.querySelector('#cv');
    const boxes = [...cv.querySelectorAll('.lb,.en,.zr9')].filter(e => r(e).height > 0).map(e => ({ c: e.className, b: r(e) }));
    const hits = [];
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i].b, c = boxes[j].b;
      if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) hits.push(boxes[i].c + ' / ' + boxes[j].c);
    }
    const ov = [...cv.querySelectorAll('section.sess .over')].filter(e => !e.hidden).map(e => r(e).width);
    return { hits, wide: document.documentElement.scrollWidth <= innerWidth, minTarget: Math.min(...ov), rows: cv.querySelectorAll('section.sess').length };
  });
  const shot = n => p.screenshot({ path: `${dir}/timeline-${n}.png` });
  const radio = t => p.locator("#cv .zr9").getByRole("radio", { name: t, exact: true }).click();  // (one of a few: the kit's)
  let g = await look();
  if (g.hits.length || !g.wide) fail('the day at 1440: ' + JSON.stringify(g));
  if (g.minTarget < 27.5) fail('a session target narrower than 28 px: ' + g.minTarget);
  console.log('PASS the day: rows', g.rows, 'smallest target', g.minTarget.toFixed(0), 'px, hours', (await hours()).join(' '));
  await shot('day-1440');
  await radio('Last 15 minutes'); await p.waitForTimeout(700);
  const h15 = await hours();
  g = await look();
  if (g.hits.length || !g.wide) fail('the last 15 minutes: ' + JSON.stringify(g));
  if (!(await p.textContent('#cv .zout9, .zout9').catch(() => ''))?.includes('typo')) fail('the one-minute session is not named outside the window');
  console.log('PASS the last 15 minutes:', h15.join(' '), '| rows', g.rows);
  await shot('15-1440');
  // the keys on the hours: zoom out, then move into the past
  await p.focus('#cv .zh9'); await p.keyboard.press('-'); await p.waitForTimeout(500); await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(700);
  if (!(await p.$('#cv .zr9now'))) fail('after ArrowLeft the window does not stand in the past');
  const past = await hours();
  console.log('PASS keys: minus then ArrowLeft:', past.join(' '));
  // the page redraws (a new event, the clock): the window stays
  await p.waitForTimeout(65000 - 1200);
  const later = await hours();
  if (later.join() !== past.join()) fail(`the window moved by itself: ${past} then ${later}`);
  console.log('PASS a minute later the window has not moved');
  // the one-minute session, brought into the window by its name
  await p.click('.zout9 button:text-is("typo")').catch(() => {});
  await p.waitForTimeout(800);
  if (!(await p.$('#cv section.sess[data-s] .nm9:text-is("typo")'))) fail('the one-minute session is not drawn after pressing its name');
  const typo = await p.evaluate(() => { const s = [...document.querySelectorAll('#cv section.sess')].find(e => e.querySelector('.nm9')?.textContent === 'typo'); const pa = [...s.querySelectorAll('svg path')].map(e => e.getBBox()).sort((a, b) => b.width - a.width)[0]; return { w: pa.width, ov: s.querySelector('.over').getBoundingClientRect().width }; });
  console.log('PASS the one-minute session drawn', typo.w.toFixed(0), 'px wide, target', typo.ov.toFixed(0), 'px');
  await shot('typo-1440');
  const before = await hours();
  // open a session and come back
  await p.click('#cv .nm9:text-is("typo")'); await p.waitForTimeout(1200); await p.keyboard.press('Escape'); await p.waitForTimeout(1200);
  const after = await hours();
  if (after.join() !== before.join()) fail(`the window changed across a session: ${before} then ${after}`);
  console.log('PASS the window is kept across opening a session');
  await p.click('#cv .zr9now'); await p.waitForTimeout(800);
  if (await p.$('#cv .zr9now')) fail('Back to now left the window in the past');
  console.log('PASS back to now:', (await hours()).join(' '));
  await p.setViewportSize({ width: 720, height: 900 }); await p.waitForTimeout(900);
  g = await look();
  if (g.hits.length || !g.wide) fail('720: ' + JSON.stringify(g));
  await shot('720');
  console.log('PASS 720: no words over each other, no sideways scroll');
  if (logs.length) fail('page errors: ' + logs.join(' | '));
  await b.close();
})();
