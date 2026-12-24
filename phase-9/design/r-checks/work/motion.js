// Frames of what moves when something changes: a place opens, a break is mended, Huddle checks again, Gemini joins.
const { chromium } = require('playwright'); const path = require('path');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const url = s => 'file://' + path.resolve('proto/index.html') + '?clean=1&s=' + s;
  const run = async (name, s, act, times) => { await p.goto(url(s)); await p.waitForTimeout(600); await p.evaluate(act); const t0 = Date.now();
    for (const t of times) { const w = t - (Date.now() - t0); if (w > 0) await p.waitForTimeout(w); await p.screenshot({ path: `work/motion/${name}-${String(t).padStart(4, '0')}.png`, clip: { x: 0, y: 160, width: 1440, height: 700 } }) } };
  await run('open', 'well', () => [...document.querySelectorAll('.ck-cap')].find(b => /messages/.test(b.textContent)).click(), [0, 120, 260, 600]);
  await run('mend', 'hooks-code', () => [...document.querySelectorAll('button')].find(b => b.textContent === 'I typed it').click(), [0, 200, 450, 900]);
  await run('check', 'well', () => [...document.querySelectorAll('button.lnk')].find(b => b.textContent === 'Check again').click(), [100, 700, 1350, 1700]);
  await run('join', 'gemini-code', () => [...document.querySelectorAll('button')].find(b => b.textContent === 'I typed it').click(), [0, 250, 500, 900]);
  await b.close() })();
