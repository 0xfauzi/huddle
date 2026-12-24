// Motion: frames of the mend (hooks -> confirm) and of Check again, from the real presses.
const { chromium } = require('playwright'); const path = require('path');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const url = 'file://' + path.resolve('../proto/index.html') + '?clean=1&s=hooks-code';
  await p.goto(url); await p.waitForTimeout(500);
  await p.getByRole('button', { name: 'I typed it' }).click();
  for (const t of [0, 250, 600, 1200]) { await p.waitForTimeout(t ? t - (t === 250 ? 0 : t === 600 ? 250 : 600) : 30); await p.screenshot({ path: `../final/r-checks-motion-mend-${t}.png`, clip: { x: 0, y: 200, width: 1440, height: 520 } }) }
  await p.goto('file://' + path.resolve('../proto/index.html') + '?clean=1&s=well'); await p.waitForTimeout(400);
  await p.getByRole('button', { name: 'Check again' }).first().click();
  for (const t of [80, 500, 1000, 1800]) { await p.waitForTimeout(t === 80 ? 80 : t === 500 ? 420 : t === 1000 ? 500 : 800); await p.screenshot({ path: `../final/r-checks-motion-check-${t}.png`, clip: { x: 0, y: 160, width: 1440, height: 300 } }) }
  await b.close() })();
