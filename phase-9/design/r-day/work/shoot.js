// node shoot.js OUTDIR spec... ; spec = state@width[@dark][@full][@h=900]. Pictures at device scale 2.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [out, ...specs] = process.argv.slice(2);
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  p.on('pageerror', e => console.log('pageerror ' + e.message));
  p.on('console', c => { if (c.type() === 'error') console.log('console ' + c.text()); });
  for (const sp of specs) {
    const [st, w, ...f] = sp.split('@');
    const dark = f.includes('dark'), full = f.includes('full');
    const hh = +(f.find(x => x.startsWith('h=')) || 'h=900').slice(2);
    await p.setViewportSize({ width: +w, height: w < 600 ? 860 : w < 1000 ? 1000 : hh });
    await p.emulateMedia({ colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce' });
    await p.goto('file://' + path.resolve(__dirname, '../proto/index.html') + '?s=' + st + (dark ? '&theme=dark' : ''));
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(350);
    const name = `${st}-${w}${dark ? '-dark' : ''}${full ? '-full' : ''}.png`;
    if (full) { const H = await p.evaluate(() => document.querySelector('#scroll').scrollHeight + document.querySelector('header').offsetHeight); await p.setViewportSize({ width: +w, height: Math.max(600, H) }); await p.waitForTimeout(250); }
    await p.screenshot({ path: path.join(out, name) });
    console.log(name);
  }
  await b.close();
})();
