// Drives the prototype by keyboard: open a stitch, Escape, follow a person, open a day; reports focus and what was said.
const { chromium } = require('playwright'); const path = require('path');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../proto/index.html') + '?s=week'); await p.waitForTimeout(1500);
  const said = () => p.evaluate(() => document.querySelector('#tell').textContent);
  const foc = () => p.evaluate(() => (document.activeElement.getAttribute('aria-label') || document.activeElement.className).slice(0, 60));
  await p.focus('[aria-label^="src/config.rs"]'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  console.log('open stitch, focus on:', await foc(), '| group:', await p.evaluate(() => !!document.querySelector('.cv-det')));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  console.log('escape, focus on:', await foc(), '| group:', await p.evaluate(() => !!document.querySelector('.cv-det')));
  await p.focus('[aria-label$="Follow bob"]'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  console.log('follow:', await said(), await p.evaluate(() => document.querySelector('.cv-p[aria-pressed=true]')?.textContent.slice(0, 20)));
  await p.focus('[aria-label="Open Thursday 17 December"]'); await p.keyboard.press('Enter'); await p.waitForTimeout(800);
  console.log('day:', await said(), '|', await p.evaluate(() => document.querySelector('.cv-say').textContent));
  await p.click('text=All of last week'); await p.waitForTimeout(600);
  console.log('back to week:', await p.evaluate(() => document.querySelector('.cv-say').textContent));
  await p.click('text=Copy it as text'); await p.waitForTimeout(200); console.log('copy:', await said());
  console.log('errors:', errs.length ? errs : 'none'); await b.close() })();
