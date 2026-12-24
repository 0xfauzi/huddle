// node motion.js OUT : frames of the changes, with motion on: approval said yes, held passed on, session ends, eli joins, new session starts.
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const out = process.argv[2]; const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const runs = [
    ['yes', 'busy', 'HUD.app.act({resolve:"w-approval",how:"yes"})', null],
    ['passed', 'held-read', 'HUD.app.act({resolve:"w-held",how:"yes"})', '[data-w="w-held"]'],
    ['ends', 'calm', 'HUD.app.ui.ends="r-ci";HUD.app.render()', '[data-s="r-ci"].pd-words'],
    ['joined', 'calm', 'HUD.app.ui.joined="eli";HUD.app.render()', '[data-s="r-retry"].pd-words'],
    ['started', 'new-code', 'HUD.app.ui.newS="started";HUD.app.render()', '.pd-new'],
  ];
  for (const [n, st, js, look] of runs) {
    await p.emulateMedia({ reducedMotion: 'no-preference' });
    await p.goto('file://' + path.resolve(__dirname, '../proto/index.html') + '?s=' + st); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
    if (look) await p.evaluate(l => document.querySelector(l)?.scrollIntoView({ block: 'center' }), look);
    await p.screenshot({ path: `${out}/motion-${n}-0.png` });
    await p.evaluate(js);
    for (const t of [120, 300, 900]) { await p.waitForTimeout(t === 120 ? 120 : t === 300 ? 180 : 600); await p.screenshot({ path: `${out}/motion-${n}-${t}.png` }); }
  }
  await b.close();
})();
