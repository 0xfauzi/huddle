const { chromium } = require('playwright'); const path = require('path');
(async () => { const b = await chromium.launch(); const out = [];
 for (const s of ['week','day','unfold','ask','none','notkept','entry','focus','twenty','loading','older']) { const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); const m = [];
  p.on('console', x => m.push(x.type() + ': ' + x.text())); p.on('pageerror', e => m.push('error: ' + e.message)); p.on('request', r => { if (!r.url().startsWith('file:')) m.push('request: ' + r.url()) });
  await p.addInitScript(() => document.addEventListener('securitypolicyviolation', e => console.log('CSP ' + e.violatedDirective + ' ' + e.blockedURI)));
  await p.goto('file://' + path.resolve(__dirname, '../proto/index.html') + '?s=' + s); await p.waitForTimeout(600);
  const n = await p.evaluate(() => document.querySelectorAll('.cv-ink path, .cv-kr path').length);
  out.push(`${s}: paths ${n}; ${m.length ? m.join(' | ') : 'no CSP report, no error, no outside request'}`); await p.close() }
 console.log(out.join('\n')); await b.close() })();
