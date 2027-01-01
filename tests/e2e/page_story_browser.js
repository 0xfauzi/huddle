// The browser side of page_story.py: one Chromium, driven by one JSON command per line on standard input, one JSON
// answer per line on standard output. Each named page has its own browser context (its own storage, as two people's
// browsers would). A person's actions are found the way a person finds them: a button or field by its role and its
// accessible name (its words or its label), never by a class or an id. Nothing here decides a check: page_story.py
// does.
//
//   {"id":1,"cmd":"open","page":"alice","file":"/path/launch.html","width":1440,"height":900}
//   {"id":2,"cmd":"click","page":"alice","role":"button","name":"Start acme"}     (a real pointer click)
//   {"id":3,"cmd":"click","page":"alice","text":"Copy"}                          (a visible text, clicked)
//   {"id":4,"cmd":"fill","page":"alice","label":"Your name","text":"alice"}      (focused, cleared, typed)
//   {"id":5,"cmd":"press","page":"alice","key":"Enter"}
//   {"id":6,"cmd":"see","page":"alice","text":"Only you are in acme","ms":20000} (waits until that text shows)
//   {"id":7,"cmd":"text","page":"alice"}                                         (what the page says, as text)
//   {"id":8,"cmd":"eval","page":"alice","js":"..."}                               (reading only, for checks)
//   {"id":9,"cmd":"shot","page":"alice","path":"/tmp/x.png"}
//   {"id":10,"cmd":"log","page":"alice"}  (console errors, CSP reports, requests to other hosts, dialogs)
//   {"id":11,"cmd":"upload","page":"alice","text":"Choose the file","path":"/tmp/x.json"}  (a file picked)
//   {"id":12,"cmd":"download","page":"bob","role":"button","name":"Save it","path":"/tmp/y.txt"}
//   {"id":13,"cmd":"reload","page":"alice"}                 (the browser's reload, as F5)
//   {"id":14,"cmd":"tab","page":"alice","as":"alice2"}      (its address copied into a second tab of that browser)
// What a person reads on the page: the words shown, then the names of the controls in view. An icon says its name on
// hover and focus, and to a screen reader (docs/look.md), so a control named "Send to Claude" reads as those words.
const SHOWN = () => document.body.innerText + '\n' + [...document.querySelectorAll('button[aria-label],a[aria-label],[role=switch][aria-label]')]
  .filter((e) => (e.checkVisibility ? e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : e.offsetParent) && !e.innerText.includes(e.getAttribute('aria-label')))
  .map((e) => e.getAttribute('aria-label')).join('\n');
const playwright = require('playwright');
// HUDDLE_BROWSER=webkit: the same in Safari's engine. It gives a script no right to the clipboard, so what the page copies
// is kept beside it there, and read from that.
const ENGINE = process.env.HUDDLE_BROWSER || 'chromium', CHROME = ENGINE === 'chromium';
const readline = require('readline');

(async () => {
  // HUDDLE_STORY_RESOLVE: host names mapped as a workspace provider's DNS would (a page opened at another address)
  const rules = process.env.HUDDLE_STORY_RESOLVE ? ['--no-proxy-server', `--host-resolver-rules=${process.env.HUDDLE_STORY_RESOLVE}`] : [];
  const browser = await playwright[ENGINE].launch(CHROME ? { args: rules } : {});
  const pages = {};
  const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
  const rl = readline.createInterface({ input: process.stdin });
  const get = (n) => { const p = pages[n]; if (!p) throw new Error('no page ' + n); return p; };
  let queue = Promise.resolve();
  rl.on('line', (line) => {
    queue = queue.then(async () => {
      let m;
      try { m = JSON.parse(line); } catch (e) { return; }
      try {
        m.al = []; await alias(m); out({ id: m.id, ok: true, value: await run(m), al: m.al });
      } catch (e) {
        out({ id: m.id, ok: false, error: String(e && e.message || e).slice(0, 2000) });
      }
    });
  });
  rl.on('close', async () => { await queue; await browser.close(); process.exit(0); });

  // The thing a person means: by role and name (exact unless `loose`; `pressed` and `checked` as the kit's controls say), by label, or by its visible words. With
  // `within`, inside the element whose accessible name or text holds those words (a dialog, a panel, a row).
  function find(m) {
    let p = get(m.page).page;
    let root = p;
    // `withinRole`: the element of that role named `within` (a list, a region); else the innermost part holding those words
    // that shows (a view the page hid keeps its rows, and is never where a person presses)
    if (m.within) root = m.withinRole ? p.getByRole(m.withinRole, { name: m.within }) : p.locator('li,section,aside,dialog,[role=dialog],form,fieldset,div').filter({ hasText: m.within, visible: true }).last();
    let l;
    if (m.sel) l = root.locator(m.sel);
    else if (m.role) l = root.getByRole(m.role, { name: m.name, exact: !m.loose, ...(m.pressed != null ? { pressed: m.pressed } : {}), ...(m.checked != null ? { checked: m.checked } : {}) });
    else if (m.label) l = root.getByLabel(m.label, { exact: !m.loose });
    else if (m.placeholder) l = root.getByPlaceholder(m.placeholder);
    else l = root.getByText(m.text, { exact: !!m.exact });
    return m.nth != null ? l.nth(m.nth) : (m.last ? l.last() : l.first());
  }

  const AL = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'alias.json'), 'utf8')), NQ = (s) => s.replace(/\u2019/g, "'");
  for (const t of AL.t) try { t[0] = new RegExp(t[0]); } catch { t[0] = /^\x00$/; }
  const alts = (w) => { const d = NQ(w), o = [...(AL.ex[d] || [])]; for (const [r, names, parts] of AL.t) { const g = r.exec(d); if (g) o.push(parts.map((x) => typeof x === 'string' ? x : g[1 + names.indexOf(x.h)]).join('')); } return [...new Set(o)].filter((x) => x !== w); };
  async function alias(m) {
    const key = m.cmd === 'see' ? (m.not || m.re ? null : 'text') : /^(click|fill|count|visible|enabled|check|hold|hover)$/.test(m.cmd) && !m.sel ? (m.role ? 'name' : m.label ? 'label' : m.cmd !== 'fill' && m.text ? 'text' : null) : null;
    if (!key || typeof m[key] !== 'string') return;
    const now = m.cmd === 'count' || m.cmd === 'visible' || m.cmd === 'enabled', end = Date.now() + (now ? 0 : m.ms || 15000), p = get(m.page).page;
    const ws = [m[key], ...alts(m[key])], ins = m.within ? [m.within, ...alts(m.within)] : [undefined];
    if (ws.length * ins.length < 2) return;
    for (;;) {
      const t = m.cmd === 'see' ? await p.evaluate(SHOWN).catch(() => '') : '';
      for (const i of ins) for (const w of ws) {
        const c = { ...m, [key]: w, ...(i ? { within: i } : {}) };
        const hit = m.cmd === 'see' ? t.includes(w) : now ? await find(c).count().catch(() => 0) : await find(c).isVisible().catch(() => false);
        if (hit) { if (w !== m[key]) { m.al.push([key, m[key], w]); m[key] = w; } if (i !== m.within) { m.al.push(['within', m.within, i]); m.within = i; } return; }
      }
      if (Date.now() >= end) return;
      await new Promise((r) => setTimeout(r, 120));
    }
  }

  async function run(m) {
    const ms = m.ms || 15000;
    switch (m.cmd) {
      case 'open': {
        if (pages[m.page]) await pages[m.page].ctx.close();
        const ctx = await browser.newContext({ viewport: { width: m.width || 1440, height: m.height || 900 },
          deviceScaleFactor: m.scale || 1, colorScheme: m.dark || process.env.HUDDLE_FILM_DARK ? 'dark' : 'light', ...(CHROME ? { permissions: ['clipboard-read', 'clipboard-write'] } : {}),
          ignoreHTTPSErrors: !!m.origin,
          // HUDDLE_FILM=<folder>: a film of the page, to judge how it moves
          ...(process.env.HUDDLE_FILM ? { recordVideo: { dir: process.env.HUDDLE_FILM, size: { width: m.width || 1440, height: m.height || 900 } } } : {}) });
        if (!CHROME) await ctx.addInitScript(() => { navigator.clipboard.writeText = async (t) => { window.copied9 = String(t); }; });
        // `shift`: the page's clock runs this many ms from the real one (a world on another day: page_back_live.py)
        if (m.shift) await ctx.clock.install({ time: Date.now() + m.shift });
        // `init`: a script that runs before the page's own (firstrun.py records every painted frame from the first)
        if (m.init) await ctx.addInitScript(m.init);
        const page = await ctx.newPage();
        const rec = { ctx, page, log: [], requests: [] };
        // WebKit only: Playwright puts one <style> of its own in the page for each picture, which the page's CSP refuses:
        // that one report is not the page's. All others are.
        page.on('console', (c) => { if (rec.shooting && c.text().startsWith('Refused to apply a stylesheet')) { rec.shooting = false; return; } if (c.type() === 'error' || c.type() === 'warning') rec.log.push(c.type() + ': ' + c.text()); });
        // The page draws again in the same frame when the window's width changes, so that no frame is drawn for the old
        // width. Every browser notes that; only WebKit's driver calls the note an error.
        page.on('pageerror', (e) => { if (!/^ResizeObserver loop completed/.test(e.message)) rec.log.push('pageerror: ' + e.message); });
        page.on('dialog', (d) => { rec.log.push('dialog: ' + d.message()); d.dismiss(); });
        // `origin`: the page is served at another address too (a workspace's forwarded port or the provider's address)
        page.on('request', (r) => { if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+\//.test(r.url()) && !(m.origin && r.url().startsWith(m.origin + '/')) && !r.url().startsWith('file:') && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) rec.requests.push(r.url()); });
        pages[m.page] = rec;
        // HUDDLE_STORY_WEB=<folder>: the page's own files are read from there (src/web, while they are worked on)
        if (process.env.HUDDLE_STORY_WEB) await ctx.route(/\/a\/[^/]+\/[\w-]+\.(js|css)$/, async (r) => {
          const f = require('path').join(process.env.HUDDLE_STORY_WEB, r.request().url().split('/').pop());
          if (!require('fs').existsSync(f)) return r.continue();
          await r.fulfill({ contentType: f.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8', headers: { 'cache-control': 'no-store' }, body: require('fs').readFileSync(f) });
        });
        await page.goto(m.url || 'file://' + m.file);
        await page.waitForURL(m.origin ? new RegExp('^' + m.origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/(claim)?$') : /^http:\/\/(127\.0\.0\.1|localhost):\d+\/claim$/, { timeout: 20000 });
        await page.waitForLoadState('domcontentloaded');
        return page.url();
      }
      case 'click': {
        const l = find(m);
        await l.scrollIntoViewIfNeeded({ timeout: ms }).catch(() => {});
        // nobody presses a button within a quarter of a second of its coming to stand there (page.js, SLID)
        await l.waitFor({ timeout: ms });
        await new Promise(d => setTimeout(d, 260));
        // held as long as a person holds a press: what redraws the page in between must not lose it
        // A row that slides while the button is held: the page gives the press to the button all the same (page.js, pressLand)
        // and goes on, while Playwright saw it land beside it and would look for the button until its time is out.
        const page = get(m.page).page, end = Date.now() + ms;
        await page.evaluate(() => { if (!window.__landed) { window.__landed = []; addEventListener('click', (e) => { const b = !e.isTrusted && e.target.closest?.('button,a,summary,[role=button]'); if (b) window.__landed.push((b.getAttribute('aria-label') || b.textContent).trim()); }, true); } window.__landed.length = 0; }).catch(() => {});
        for (;;) {
          try { await l.click({ timeout: Math.max(1, Math.min(3000, end - Date.now())), delay: +(process.env.HUDDLE_PRESS_MS ?? 100) }); return true; } catch (e) {
            if (/intercepts pointer events/.test(e.message) && m.name && (await page.evaluate(() => window.__landed || []).catch(() => [])).some((n) => m.loose ? n.includes(m.name) : n === m.name)) return true;
            if (Date.now() >= end - 50 || !/Timeout/.test(e.message)) throw e;
          }
        }
      }
      // a press held `ms` long, while `js` runs in the page once a frame (what redraws it meanwhile)
      case 'hold': {
        const page = get(m.page).page;
        let b = null;
        for (let i = 0; i < 50 && !b; i++) { b = await find(m).boundingBox().catch(() => null); if (!b) await page.waitForTimeout(100); }
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await page.mouse.down();
        await page.evaluate(`new Promise((done) => { const end = performance.now() + ${+m.ms};
          const go = () => { ${m.js || ''}; performance.now() < end ? requestAnimationFrame(go) : done(); }; go(); })`);
        await page.mouse.up();
        return true;
      }
      // a slow computer: every answer to the page (not its event stream) comes `ms` later; 0 ends it
      case 'slow': {
        const c = get(m.page).ctx;
        await c.unroute('**/api/**').catch(() => {});
        if (m.wait) await c.route('**/api/**', async (r) => { if (/event-stream/.test(r.request().headers().accept || '') || /\/api\/(stream|events)/.test(r.request().url())) return r.continue(); await new Promise((d) => setTimeout(d, m.wait)); await r.continue().catch(() => {}); });
        return true;
      }
      case 'fill': {
        const l = find(m);
        await l.click({ timeout: ms });
        await l.fill('');
        await l.pressSequentially(m.text, { delay: 0 });
        return true;
      }
      case 'check': { await find(m).check({ timeout: ms }); return true; }
      // a file chosen in the file picker a label or button opens, as a person picks one
      case 'upload': { const [fc] = await Promise.all([get(m.page).page.waitForEvent('filechooser', { timeout: ms }), find(m).click({ timeout: ms })]); await fc.setFiles(m.path); return true; }
      // a press that saves a file: where the browser put it, copied to m.path
      case 'download': { const [d] = await Promise.all([get(m.page).page.waitForEvent('download', { timeout: ms }), find(m).click({ timeout: ms })]); await d.saveAs(m.path); return d.suggestedFilename(); }
      case 'choose': { await find(m).selectOption(m.value, { timeout: ms }); return true; }
      // (the mouse alone, at a point: no waiting for anything to stand still)
      case 'mouse': { const mouse = get(m.page).page.mouse; if (!m.dx) { await mouse.click(m.x, m.y, { delay: m.delay || 0 }); return true; }
        /* pressed, pulled dx to the side, let go */ await mouse.move(m.x, m.y); await mouse.down(); await mouse.move(m.x + m.dx, m.y, { steps: 4 }); await mouse.up(); return true; }
      case 'press': await get(m.page).page.keyboard.press(m.key); return true;
      // (the pointer moved to a point and left there)
      case 'point': { await get(m.page).page.mouse.move(m.x, m.y); await get(m.page).page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); return true; }
      case 'hover': { const l = m.css ? get(m.page).page.locator(m.css).first() : find(m); await l.scrollIntoViewIfNeeded({ timeout: ms }).catch(() => {}); await l.hover({ timeout: ms }); return true; }
      case 'size': await get(m.page).page.setViewportSize({ width: m.width, height: m.height || 900 }); return true;
      case 'dark': await get(m.page).page.emulateMedia({ colorScheme: m.dark || process.env.HUDDLE_FILM_DARK ? 'dark' : 'light' }); return true;
      case 'enabled': return await find(m).isEnabled({ timeout: ms });
      case 'visible': return await find(m).isVisible();
      case 'count': return await find(m).count();
      case 'see': {
        // Polled with evaluate: waitForFunction would compile text in the page, which its CSP forbids.
        const p = get(m.page).page, end = Date.now() + ms;
        for (;;) {
          // what shows, and the names of the controls that show: an icon says its name on hover and focus, and to a
          // screen reader (docs/look.md), so a control named "Send to Claude" is seen as those words
          const t = await p.evaluate(SHOWN).catch(() => '');
          const hit = m.re ? new RegExp(m.re).test(t) : t.includes(m.text);
          if (m.not ? !hit : hit) return true;
          if (Date.now() > end) throw new Error((m.not ? 'still shows ' : 'never showed ') + (m.re || m.text) + '\n--- the page said:\n' + t.slice(0, 2400));
          await new Promise((r) => setTimeout(r, 150));
        }
      }
      case 'wait': {
        const p = get(m.page).page, end = Date.now() + ms;
        let last;
        for (;;) {
          try { if (await p.evaluate(m.js)) return true; last = null; } catch (e) { last = e; }
          if (Date.now() > end) throw new Error('timed out' + (last ? ': ' + last.message : ''));
          await new Promise((r) => setTimeout(r, 150));
        }
      }
      case 'text': return await get(m.page).page.evaluate(SHOWN);
      case 'eval': return await get(m.page).page.evaluate(m.js);
      case 'focused': return await get(m.page).page.evaluate(() => { const e = document.activeElement; return e ? (e.getAttribute('aria-label') || e.innerText || e.value || e.tagName).slice(0, 200) : null; });
      case 'clipboard': return await get(m.page).page.evaluate((c) => c ? navigator.clipboard.readText() : window.copied9 || '', CHROME);
      case 'shot': {
        const r = get(m.page); r.shooting = !CHROME;
        try { await r.page.screenshot({ path: m.path, fullPage: !!m.full, animations: 'disabled' }); } finally { r.shooting = false; }
        return m.path;
      }
      // what moves, frame by frame (docs/look.md, "Motion"): `filmon` before the press, `filmoff` puts the frames since
      // then on one sheet, each with its time from `t0` (the clock of this machine)
      case 'filmon': {
        const r = get(m.page), cdp = await r.page.context().newCDPSession(r.page); r.film = { cdp, F: [] };
        cdp.on('Page.screencastFrame', (f) => { r.film.F.push([f.metadata.timestamp * 1000, f.data]); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
        await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80, everyNthFrame: 1 });
        return true;
      }
      case 'filmoff': {
        const r = get(m.page), { cdp, F } = r.film; await cdp.send('Page.stopScreencast'); await cdp.detach();
        const from = m.from ?? 0, to = m.to ?? 1e9, G = F.filter((f) => f[0] >= m.t0 - 40 + from && f[0] <= m.t0 + to), most = m.most || 12, cols = m.cols || 4;
        const pick = G.filter((_, i) => i % Math.max(1, Math.ceil(G.length / most)) === 0 || i === G.length - 1), v = r.page.viewportSize();
        const c = m.clip || [0, 0, v.width, v.height], w = Math.round(1920 / cols), k = w / c[2], hh = Math.round(c[3] * k), q = await r.page.context().newPage();
        await q.setViewportSize({ width: 1920, height: (hh + 22) * Math.max(1, Math.ceil(pick.length / cols)) });
        await q.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},${w}px);font:14px monospace">` + pick.map((f) => `<div style="height:${hh + 22}px;outline:1px solid #c07;overflow:hidden">${Math.round(f[0] - m.t0)} ms<div style="height:${hh}px;overflow:hidden;position:relative"><img style="position:absolute;left:${-c[0] * k}px;top:${-c[1] * k}px;width:${v.width * k}px" src="data:image/jpeg;base64,${f[1]}"></div></div>`).join(''));
        await q.screenshot({ path: m.path }); await q.close();
        return G.map((f) => Math.round(f[0] - m.t0));
      }
      case 'log': { const r = get(m.page); return { log: r.log, requests: r.requests }; }
      // the browser's own reload (F5), and the page's address copied into a second tab of the same browser (`as`)
      // (`slow`: the page takes that many milliseconds more to claim its place again, as on a busy computer)
      case 'reload': {
        const p = get(m.page).page, late = async r => { if (r.request().method() === 'POST') await new Promise(d => setTimeout(d, m.slow)); await r.continue().catch(() => {}); };
        if (m.slow) await p.route('**/claim', late);
        await p.reload({ waitUntil: 'domcontentloaded', timeout: ms });
        if (m.slow) { await p.waitForSelector('#ends .end', { timeout: ms + m.slow }).catch(() => {}); await p.unroute('**/claim', late); }
        return p.url();
      }
      case 'tab': {
        const r = get(m.page), page = await r.ctx.newPage(), rec = { ctx: r.ctx, page, log: [], requests: [], tab: true };
        page.on('pageerror', (e) => rec.log.push('pageerror: ' + e.message));
        page.on('dialog', (d) => { rec.log.push('dialog: ' + d.message()); d.dismiss(); });
        pages[m.as] = rec;
        await page.goto(m.url || r.page.url(), { waitUntil: 'domcontentloaded' });
        return page.url();
      }
      case 'close': { const r = pages[m.page]; if (r) { await (r.tab ? r.page.close() : r.ctx.close()); delete pages[m.page]; } return true; }
      default: throw new Error('unknown command ' + m.cmd);
    }
  }
})();
