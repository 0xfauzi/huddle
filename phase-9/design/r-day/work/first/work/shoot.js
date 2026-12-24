// node shoot.js OUTDIR dsf state:width:theme[:height][:full] ...
const { chromium } = require('playwright');
const path = require('path');
const PROTO = 'file://' + path.resolve(__dirname, '../proto/index.html');
(async () => {
  const [out, dsf, ...specs] = process.argv.slice(2);
  const b = await chromium.launch();
  const errs = [];
  for (const spec of specs) {
    const [s, w, theme = 'light', hh, full] = spec.split(':');
    const ctx = await b.newContext({ viewport: { width: +w, height: +(hh || 900) }, deviceScaleFactor: +dsf, reducedMotion: 'reduce', colorScheme: theme });
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(spec + ': ' + e.message + ' ' + (e.stack||'').split('\n')[1]));
    p.on('console', m => { if (m.type() === 'error') errs.push(spec + ': ' + m.text()); });
    await p.goto(`${PROTO}?s=${s}&theme=${theme}`);
    await p.waitForTimeout(450);
    const name = `${s}-${w}${theme === 'dark' ? '-dark' : ''}${full ? '-full' : ''}.png`;
    if (full) { await p.addStyleTag({ content: 'html,body{height:auto!important}#scroll{overflow:visible!important}' }); await p.waitForTimeout(150); }
    await p.screenshot({ path: path.join(out, name), fullPage: !!full });
    await ctx.close();
  }
  await b.close();
  if (errs.length) console.log(errs.join('\n'));
})();
