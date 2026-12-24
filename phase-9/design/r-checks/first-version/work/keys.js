const { chromium } = require('playwright'); const path = require('path');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto('file://' + path.resolve('../proto/index.html') + '?clean=1&s=hooks'); await p.waitForTimeout(500);
  console.log('line label:', await p.evaluate(() => document.querySelector('.ck9way').getAttribute('aria-label')));
  const seen = []; for (let i = 0; i < 16; i++) { await p.keyboard.press('Tab'); seen.push(await p.evaluate(() => { const e = document.activeElement; return (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 40) })) }
  console.log('tab order:', seen.join(' | '));
  await p.getByRole('button', { name: 'Every check' }).click(); await p.waitForTimeout(300);
  console.log('lists:', await p.evaluate(() => [...document.querySelectorAll('.ck9cl')].map(u => u.getAttribute('aria-label') + ' ' + u.children.length).join(' / ')));
  console.log('first problem read as:', await p.evaluate(() => document.querySelector('.ck9c.problem').textContent));
  await b.close() })();
