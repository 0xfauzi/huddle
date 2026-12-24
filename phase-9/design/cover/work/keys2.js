// Drives the loom by keyboard only: Tab order, open a lane, a stitch and a question, Escape back, follow, open a day, step, copy.
const { chromium } = require('playwright'); const path = require('path');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../proto/index.html') + '?s=week'); await p.waitForTimeout(900);
  const said = () => p.evaluate(() => document.querySelector('#tell').textContent);
  const foc = () => p.evaluate(() => { const a = document.activeElement; return ((a.getAttribute('aria-label') || a.textContent || a.className) + '').trim().slice(0, 70) });
  const order = []; for (let i = 0; i < 16; i++) { await p.keyboard.press('Tab'); order.push(await foc()) }
  console.log('tab order:\n  ' + order.join('\n  '));
  await p.focus('.cv-ln[aria-label^="retry-timeouts"]'); await p.keyboard.press('Enter'); await p.waitForTimeout(700);
  console.log('open lane -> focus:', await foc(), '| expanded:', await p.evaluate(() => document.querySelector('.cv-ln[aria-label^="retry-timeouts"]').getAttribute('aria-expanded')));
  await p.keyboard.press('Tab'); console.log('  tab inside:', await foc());
  await p.keyboard.press('Escape'); await p.waitForTimeout(700); console.log('escape -> focus:', await foc(), '| open:', await p.evaluate(() => !!document.querySelector('.cv-det')));
  await p.focus('.cv-hit[aria-label^="src/config.rs"]'); await p.keyboard.press('Enter'); await p.waitForTimeout(700);
  console.log('open stitch -> focus:', await foc(), '| text:', await p.evaluate(() => document.querySelector('.cv-det').textContent.slice(0, 90)));
  await p.keyboard.press('Escape'); await p.waitForTimeout(700); console.log('escape -> focus:', await foc());
  await p.focus('.cv-hit[aria-label^="carol"]'); await p.keyboard.press('Enter'); await p.waitForTimeout(700);
  console.log('open question -> focus:', await foc());
  await p.keyboard.press('Escape'); await p.waitForTimeout(700);
  await p.focus('.cv-pp[aria-label^="bob"]'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  console.log('follow:', await said(), '| pressed:', await p.evaluate(() => document.querySelector('.cv-pp[aria-pressed=true]')?.textContent));
  await p.keyboard.press('Enter'); await p.waitForTimeout(300); console.log('follow again:', await said());
  await p.focus('.cv-day[aria-label="Open Thursday 17 December"]'); await p.keyboard.press('Enter'); await p.waitForTimeout(900);
  console.log('day:', await said(), '|', await p.evaluate(() => document.querySelector('.cv-say').textContent));
  await p.click('text=All of last week'); await p.waitForTimeout(600); console.log('back:', await p.evaluate(() => document.querySelector('.cv-say').textContent));

  await p.click('text=Copy it as text'); await p.waitForTimeout(200); console.log('copy:', await said(), '|', await p.evaluate(() => document.querySelector('.cv-copy').textContent));
  await p.waitForTimeout(2200); console.log('after 2 s:', await p.evaluate(() => document.querySelector('.cv-copy').textContent));
  await p.click('text=The week before'); await p.waitForTimeout(600); console.log('step:', await p.evaluate(() => document.querySelector('.cv-say').textContent), '|', await p.evaluate(() => document.querySelector('h1.cv-lede').textContent));
  console.log('errors:', errs.length ? errs : 'none'); await b.close() })();
