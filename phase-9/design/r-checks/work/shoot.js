// node shoot.js OUTDIR page.html "state,state" "1440,720,400" [dark|light|both] [full] [scale]
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [out, page, states, widths, mode = 'light', full = '', scale = '2'] = process.argv.slice(2);
  const b = await chromium.launch();
  for (const w of widths.split(',').map(Number)) for (const dark of mode === 'both' ? [0, 1] : [mode === 'dark' ? 1 : 0]) {
    const ctx = await b.newContext({ viewport: { width: w, height: w === 400 ? 860 : 900 }, deviceScaleFactor: +scale, colorScheme: dark ? 'dark' : 'light' });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()) });
    for (const s of states.split(',')) {
      const [st, extra] = s.split('+');
      const url = 'file://' + path.resolve(page) + '?clean=1&s=' + st + (dark ? '&dark=1' : '') + (extra ? '&' + extra : '');
      await p.goto(url); await p.waitForTimeout(st.includes('idea') ? 400 : 1300);
      if (full) await p.evaluate(() => { const s = document.querySelector('#scroll'); document.body.style.height = 'auto'; s.style.overflow = 'visible'; });
      const name = `${st}${extra ? '-' + extra.replace(/[=&]/g, '') : ''}-${w}${dark ? '-dark' : ''}.png`;
      await p.screenshot({ path: path.join(out, name), fullPage: !!full });
      if (errs.length) { console.log(name, errs.join(' | ')); errs.length = 0 }
    }
    await ctx.close();
  }
  await b.close();
})();
