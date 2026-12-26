// The browser side of web.py: one Chromium, driven by one JSON command per line on standard input, one JSON answer
// per line on standard output. Pages are named; each has its own browser context (its own storage, as two people's
// browsers would). Nothing here decides a check: web.py does.
//
//   {"id":1,"cmd":"open","page":"alice","file":"/path/launch.html","width":1440,"height":900,"dark":false}
//   {"id":2,"cmd":"eval","page":"alice","js":"document.title"}
//   {"id":3,"cmd":"click","page":"alice","sel":"#send"}             (a real pointer click)
//   {"id":4,"cmd":"type","page":"alice","sel":"#msg","text":"hello"}
//   {"id":5,"cmd":"wait","page":"alice","js":"!!document.querySelector('#stop')","ms":20000}
//   {"id":6,"cmd":"shot","page":"alice","path":"/tmp/x.png","full":false}
//   {"id":7,"cmd":"size","page":"alice","width":400,"height":860,"dark":true}
//   {"id":8,"cmd":"close","page":"alice"}
//   {"id":9,"cmd":"log","page":"alice"}  (console errors, CSP reports, requests to other hosts, dialogs)
const { chromium } = require('playwright');
const readline = require('readline');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const pages = {};
  const evidence = process.env.HUDDLE_WEB_SHOTS;
  let trace = 0;
  async function close(name) {
    const rec = pages[name];
    if (!rec) return;
    if (rec.trace) await rec.ctx.tracing.stop({ path: rec.trace });
    await rec.ctx.close();
    delete pages[name];
  }
  const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
  const rl = readline.createInterface({ input: process.stdin });
  const get = (n) => { const p = pages[n]; if (!p) throw new Error('no page ' + n); return p; };
  let queue = Promise.resolve();
  rl.on('line', (line) => {
    queue = queue.then(async () => {
      let m;
      try { m = JSON.parse(line); } catch (e) { return; }
      try {
        out({ id: m.id, ok: true, value: await run(m) });
      } catch (e) {
        out({ id: m.id, ok: false, error: String(e && e.message || e).slice(0, 2000) });
      }
    });
  });
  rl.on('close', async () => { await queue; for (const name of Object.keys(pages)) await close(name); await browser.close(); process.exit(0); });

  async function run(m) {
    switch (m.cmd) {
      case 'open': {
        await close(m.page);
        const ctx = await browser.newContext({ viewport: { width: m.width || 1440, height: m.height || 900 },
          deviceScaleFactor: m.scale || 2, colorScheme: m.dark ? 'dark' : 'light',
          reducedMotion: m.still ? 'reduce' : 'no-preference' });
        // `rewrite`: [[from, to], ...] applied to the text of every /api/view reply, to give the page data no daemon
        // sends (a name holding markup).
        if (m.rewrite) {
          await ctx.route(/\/api\/view/, async (route) => {
            const r = await route.fetch();
            let t = await r.text();
            for (const [a, b] of m.rewrite) t = t.split(a).join(b);
            await route.fulfill({ response: r, body: t });
          });
        }
        const page = await ctx.newPage();
        const rec = { ctx, page, log: [], requests: [] };
        page.on('console', (c) => { if (c.type() === 'error' || c.type() === 'warning') rec.log.push(c.type() + ': ' + c.text()); });
        page.on('pageerror', (e) => rec.log.push('pageerror: ' + e.message));
        page.on('dialog', (d) => { rec.log.push('dialog: ' + d.message()); d.accept(); });
        page.on('request', (r) => rec.requests.push({ url: r.url(), method: r.method(), headers: r.headers() }));
        pages[m.page] = rec;
        // Some managed browsers block file navigation. Submit the same single-use launch form.
        if (process.env.HUDDLE_E2E_INLINE_LAUNCH === '1') {
          await page.setContent(require('node:fs').readFileSync(m.file, 'utf8'), { waitUntil: 'commit' });
        } else await page.goto('file://' + m.file);
        await page.waitForURL(/^http:\/\/127\.0\.0\.1:\d+\/claim$/, { timeout: 15000 });
        await page.waitForLoadState('domcontentloaded');
        if (evidence) {
          require('node:fs').mkdirSync(evidence, { recursive: true });
          await ctx.tracing.start({ screenshots: true, snapshots: true });
          rec.trace = require('node:path').join(evidence, m.page + '-' + (++trace) + '.zip');
        }
        return page.url();
      }
      case 'eval': return await get(m.page).page.evaluate(m.js);
      case 'click': {
        const p = get(m.page).page;
        await p.locator(m.sel).first().click({ timeout: m.ms || 10000, force: !!m.force });
        return true;
      }
      case 'hover': await get(m.page).page.locator(m.sel).first().hover({ timeout: m.ms || 10000 }); return true;
      case 'type': {
        const l = get(m.page).page.locator(m.sel).first();
        await l.click({ timeout: m.ms || 10000 });
        await l.fill(m.text);
        return true;
      }
      case 'keys': await get(m.page).page.keyboard.type(m.text, { delay: m.delay || 0 }); return true;
      case 'press': await get(m.page).page.keyboard.press(m.key); return true;
      case 'wait': {
        // Polled with evaluate: waitForFunction would compile the text in the page, which its CSP forbids.
        const p = get(m.page).page, end = Date.now() + (m.ms || 20000);
        let last;
        for (;;) {
          try { if (await p.evaluate(m.js)) return true; last = null; } catch (e) { last = e; }
          if (Date.now() > end) throw new Error('timed out' + (last ? ': ' + last.message : ''));
          await new Promise((r) => setTimeout(r, 100));
        }
      }
      case 'shot': {
        const p = get(m.page).page;
        await p.screenshot({ path: m.path, fullPage: !!m.full, animations: 'disabled' });
        return m.path;
      }
      case 'size': {
        const p = get(m.page).page;
        await p.setViewportSize({ width: m.width, height: m.height || 900 });
        if (m.dark != null) await p.emulateMedia({ colorScheme: m.dark ? 'dark' : 'light' });
        return true;
      }
      case 'reload': {
        const p = get(m.page).page;
        await p.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
        return p.url();
      }
      case 'log': { const r = get(m.page); return { log: r.log, requests: r.requests }; }
      case 'frames_start':
        // Records the gaps between animation frames until frames_stop: the longest, and how many frames ran.
        return await get(m.page).page.evaluate(() => {
          const r = window.__frames = { gaps: [], n: 0, on: true, last: performance.now() };
          const f = (t) => { r.gaps.push(t - r.last); r.last = t; r.n++; if (r.on) requestAnimationFrame(f); };
          requestAnimationFrame(f);
          return true;
        });
      case 'frames_stop':
        return await get(m.page).page.evaluate(() => {
          const r = window.__frames; r.on = false;
          return { frames: r.n, longest: Math.max(0, ...r.gaps.slice(1)) };
        });
      case 'draws': {
        // How many times the page drew in `ms` (a MutationObserver on the page's main parts): 0 while nothing happens.
        return await get(m.page).page.evaluate(async (ms) => {
          let n = 0; const what = []; const o = new MutationObserver((l) => { n += l.length; for (const r of l) if (what.length < 8) what.push(r.type + ' ' + (r.target.id || r.target.className || r.target.nodeName) + ' ' + (r.attributeName || '')); });
          for (const e of document.querySelectorAll('#map,#proj,header')) o.observe(e, { childList: true, subtree: true, attributes: true, characterData: true });
          await new Promise((r) => setTimeout(r, ms)); o.disconnect(); return n ? { n, what } : 0;
        }, m.ms || 3000);
      }
      case 'close': await close(m.page); return true;
      default: throw new Error('unknown command ' + m.cmd);
    }
  }
})();
