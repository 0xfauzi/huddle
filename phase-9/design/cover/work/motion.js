// node motion.js OUTDIR : frames of each motion, taken by holding the page's animations at set times.
const { chromium } = require('playwright'); const path = require('path');
const PROTO = 'file://' + path.resolve(__dirname, '../proto/index.html');
const M = [
  ['first', 'week', null, [0, 250, 500, 800, 1100]],
  ['step', 'week', p => p.click('text=The week before'), [0, 80, 160, 320]],
  ['zoom', 'week', p => p.click('.cv-day >> text=Thu 17'), [0, 130, 260, 520, 700]],
  ['focus', 'week', p => p.click('.cv-p >> text=bob'), [0, 60, 120, 400, 700]],
  ['unfold', 'week', p => p.click('.cv-tn >> text=retry-timeouts'), [0, 100, 220, 420, 520]],
  ['open', 'week', p => p.click('[aria-label^="carol\u2019s webhook-docs asked"]'), [0, 60, 120, 180]],
];
(async () => {
  const out = process.argv[2], w = +(process.argv[3] || 1440), b = await chromium.launch();
  for (const [name, s, act, times] of M) {
    const p = await b.newPage({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1 });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(`${PROTO}?s=${s}`); await p.waitForTimeout(act ? 1600 : 30);
    if (act) await act(p);
    await p.evaluate(() => document.getAnimations().forEach(a => a.pause()));
    for (const t of times) {
      await p.evaluate(t => document.getAnimations().forEach(a => { a.currentTime = t }), t);
      await p.waitForTimeout(40);
      await p.screenshot({ path: path.join(out, `m-${name}-${w}-${String(t).padStart(4, '0')}.png`) });
    }
    if (errs.length) console.log(name, errs.join(' | '));
    await p.close();
  }
  await b.close();
})();
