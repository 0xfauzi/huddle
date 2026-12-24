const { chromium } = require('playwright'); const path = require('path');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  for (const [a, s] of [['days', 'hooks'], ['days', 'well'], ['trace', 'hooks'], ['trace', 'well']]) {
    await p.goto('file://' + path.resolve('proto/alt.html') + `?alt=${a}&s=${s}`); await p.waitForTimeout(700); await p.screenshot({ path: `ideas/r-checks-idea-${a}-${s}-1440.png` }) }
  await b.close() })();
