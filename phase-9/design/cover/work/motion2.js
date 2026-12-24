// node motion2.js OUTDIR WIDTH : each motion slowed 6 times, pictures taken while it runs, then one strip per motion.
const { chromium } = require('playwright'); const path = require('path');
const PROTO = 'file://' + path.resolve(__dirname, '../proto/index.html');
const M = [
  ['step', 'week', p => p.click('text=The week before')],
  ['zoom', 'week', p => p.click('.cv-day[aria-label="Open Thursday 17 December"]')],
  ['follow', 'week', p => p.click('.cv-pp[data-who=bob]')],
  ['open-lane', 'week', p => p.click('.cv-ln[aria-label^=retry-timeouts]')],
  ['close-lane', 'unfold', p => p.click('.cv-det >> text=Close')],
  ['open-ask', 'week', p => p.click('.cv-hit[aria-label^="carol"]')],
  ['unfold', 'twenty', p => p.click('.cv-ln.fold')],
];
(async () => {
  const out = process.argv[2], w = +(process.argv[3] || 1440), b = await chromium.launch();
  for (const [name, s, act] of M) {
    const p = await b.newPage({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1 });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(`${PROTO}?s=${s}&slow=6`); await p.waitForTimeout(700);
    await p.screenshot({ path: path.join(out, `m-${name}-${w}-0.png`) });
    const t0 = Date.now(); await act(p);
    for (const t of [150, 500, 900, 1400, 2600]) { const wt = t0 + t - Date.now(); if (wt > 0) await p.waitForTimeout(wt); await p.screenshot({ path: path.join(out, `m-${name}-${w}-${t}.png`) }) }
    if (errs.length) console.log(name, errs.join(' | '));
    await p.close();
  }
  await b.close();
})();
