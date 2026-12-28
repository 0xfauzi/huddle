// node page_r_team_browser.js world.json person outdir specs-json
// Opens the person's page as `huddle page` hands it, on the world's clock (the browser's clock is set to the clock the
// world's Huddles run on), then for each spec: the size and colours, clicks by name, its js, a picture (scale 2), and
// what its eval returns. Prints `== name value` lines; LOGS with any script error, CSP report or outside request.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
(async () => {
  const [wf, who, dir, specs] = process.argv.slice(2);
  const w = JSON.parse(fs.readFileSync(wf));
  const env = { ...process.env, ...w.people[who].env };
  const shift = Number(fs.readFileSync(w.dir + '/clock').readBigInt64LE(0));
  const lines = execFileSync(process.env.HUDDLE_BIN, ['page', '--print'], { env }).toString().trim().split('\n');
  const b = await chromium.launch();
  const S = JSON.parse(specs);
  const ctx = await b.newContext({ viewport: { width: S[0]?.w || 1440, height: S[0]?.h || 900 }, deviceScaleFactor: +(process.env.RT_SCALE || 2), reducedMotion: process.env.RT_MOTION ? 'no-preference' : 'reduce' });
  const p = await ctx.newPage();
  await p.clock.install({ time: Date.now() + shift });
  await p.clock.resume();
  const logs = [];
  p.on('console', c => { if (c.type() === 'error') logs.push(c.text()); });
  p.on('pageerror', e => logs.push('pageerror ' + e.message));
  p.on('request', r => { if (!/^(http:\/\/127\.0\.0\.1|file:|data:|blob:)/.test(r.url())) logs.push('request ' + r.url()); });
  await p.goto('file://' + lines[lines.length - 1].trim());
  await p.waitForURL(/^http:\/\/127\.0\.0\.1:\d+\/claim$/, { timeout: 20000 });
  await p.waitForTimeout(2500);
  await p.getByRole('button', { name: 'Team', exact: true }).click().catch(() => {});
  await p.waitForTimeout(1500);
  for (const s of S) {
    await p.setViewportSize({ width: s.w || 1440, height: s.h || (s.w < 500 ? 860 : 900) });
    await p.emulateMedia({ colorScheme: s.dark ? 'dark' : 'light', reducedMotion: s.motion ? 'no-preference' : 'reduce' });
    for (const c of s.clicks || []) {
      const [name, role] = Array.isArray(c) ? c : [c, 'button'];
      await (role === 'text' ? p.getByText(name, { exact: true }) : p.getByRole(role, { name, exact: true })).first().click({ timeout: 8000 }).catch(e => logs.push('click ' + name + ': ' + e.message.split('\n')[0]));
      await p.waitForTimeout(s.step || 700);
    }
    if (s.js) await p.evaluate(s.js);
    if (s.confirm) {
      // Huddle's window (the debug build's stand-in): the person types the code the page shows into it
      const hh = env.HUDDLE_HOME;
      let code = null;
      for (let i = 0; i < 40 && !code; i++) {
        code = await p.evaluate(() => { if (window.__code) return window.__code; const m = document.body.innerText.match(/Type ([A-Z0-9]{4}) into the window/); if (m) return m[1]; const s = [...document.querySelectorAll('[role=status] strong')].map(e => e.textContent.trim()).filter(t => /^[A-Z0-9]{4}$/.test(t)); return s.pop() || null; });
        if (!code) await p.waitForTimeout(250);
      }
      if (s.shootCode) await p.screenshot({ path: `${dir}/${s.shootCode}.png` });
      for (let i = 0; i < 40 && !fs.existsSync(hh + '/confirm-text'); i++) await p.waitForTimeout(250);
      try { fs.unlinkSync(hh + '/confirm-text'); } catch (e) {}
      fs.writeFileSync(hh + '/confirm-answer.part', s.confirm === 'cancel' ? 'cancel\n' : 'confirm\n' + (code || ''));
      fs.renameSync(hh + '/confirm-answer.part', hh + '/confirm-answer');
      if (!code) logs.push('no code on the page for ' + s.name);
      await p.waitForTimeout(2500);
    }
    await p.waitForTimeout(s.wait || 1200);
    if (s.frames) {
      for (let i = 0; i < s.frames.length; i++) {
        if (i) await p.waitForTimeout(s.frames[i] - s.frames[i - 1]);
        await p.screenshot({ path: `${dir}/${s.name}-f${i}.png`, clip: s.clip });
      }
    } else if (s.name) {
      const full = s.full !== false;
      if (full) {
        const H = await p.evaluate(() => Math.max(document.querySelector('#scroll').scrollHeight + 40, innerHeight));
        if (H > (s.h || 900)) await p.setViewportSize({ width: s.w || 1440, height: Math.min(H, 4000) });
        await p.waitForTimeout(400);
      }
      await p.screenshot({ path: `${dir}/${s.name}.png`, clip: s.clip });
    }
    if (s.text) console.log('== ' + s.name + '.text ' + JSON.stringify(await p.evaluate(() => document.querySelector('#scroll').innerText)));
    if (s.measure) console.log('== ' + s.name + '.measure ' + JSON.stringify(await p.evaluate(require('./page_r_team_measure.js'), s.w || 1440)));
    if (s.eval) console.log('== ' + s.name + ' ' + JSON.stringify(await p.evaluate(s.eval)));
  }
  if (logs.length) console.log('LOGS', logs.join('\n'));
  await b.close();
})();
