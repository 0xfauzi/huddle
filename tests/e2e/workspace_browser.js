// The browser side of workspace.py: one Chromium on "another computer", which reaches a workspace's Huddle page only
// through a proxy or a forwarded port. One JSON command per line on standard input, one JSON answer per line on
// standard output. Nothing here decides a check: workspace.py does.
//
//   {"id":1,"cmd":"goto","page":"bob","url":"https://huddle--main--ws--bob.apps.test:8443/#c=..."}
//   {"id":2,"cmd":"eval","page":"bob","js":"location.href"}
//   {"id":3,"cmd":"click","page":"bob","sel":"#send"}
//   {"id":4,"cmd":"type","page":"bob","sel":"#c","text":"..."}
//   {"id":5,"cmd":"wait","page":"bob","js":"...","ms":20000}
//   {"id":6,"cmd":"shot","page":"bob","path":"/tmp/x.png"}
//   {"id":7,"cmd":"log","page":"bob"}
//
// `resolve` (argv[2]) maps host names to 127.0.0.1, as the provider's DNS would to its proxy.
const { chromium } = require('playwright');
const readline = require('readline');

(async () => {
  // Straight to the proxy and the forwarded port on this computer, never through a proxy set for the machine.
  const rules = ['--no-proxy-server'].concat(process.argv[2] ? [`--host-resolver-rules=${process.argv[2]}`] : []);
  const browser = await chromium.launch({ args: rules });
  const pages = {};
  const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
  const get = (n) => { const p = pages[n]; if (!p) throw new Error('no page ' + n); return p; };
  const rl = readline.createInterface({ input: process.stdin });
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
  rl.on('close', async () => { await queue; await browser.close(); process.exit(0); });

  async function run(m) {
    switch (m.cmd) {
      case 'goto': {
        if (pages[m.page]) await pages[m.page].ctx.close();
        // The provider's certificate is a test one here.
        const ctx = await browser.newContext({ viewport: { width: m.width || 1440, height: m.height || 900 },
          deviceScaleFactor: 1, ignoreHTTPSErrors: true });
        const page = await ctx.newPage();
        const rec = { ctx, page, log: [], requests: [] };
        page.on('console', (c) => { if (c.type() === 'error') rec.log.push('error: ' + c.text()); });
        page.on('pageerror', (e) => rec.log.push('pageerror: ' + e.message));
        page.on('request', (r) => rec.requests.push({ url: r.url(), method: r.method(), headers: r.headers() }));
        page.on('response', (r) => { if (r.status() >= 400) rec.log.push(`status ${r.status()}: ${r.url()}`); });
        pages[m.page] = rec;
        await page.goto(m.url);
        if (m.until) await page.waitForURL(new RegExp(m.until), { timeout: 15000 });
        await page.waitForLoadState('domcontentloaded');
        return page.url();
      }
      case 'eval': return await get(m.page).page.evaluate(m.js);
      case 'click': await get(m.page).page.locator(m.sel).first().click({ timeout: m.ms || 10000 }); return true;
      case 'type': {
        const l = get(m.page).page.locator(m.sel).first();
        await l.click({ timeout: m.ms || 10000 });
        await l.fill(m.text);
        return true;
      }
      case 'wait': {
        const end = Date.now() + (m.ms || 20000);
        const p = get(m.page).page;
        while (Date.now() < end) {
          try { if (await p.evaluate(m.js)) return true; } catch (e) { /* navigating */ }
          await new Promise((r) => setTimeout(r, 200));
        }
        return false;
      }
      case 'shot': await get(m.page).page.screenshot({ path: m.path, fullPage: !!m.full }); return true;
      case 'log': { const r = get(m.page); return { log: r.log, requests: r.requests }; }
      case 'close': await get(m.page).ctx.close(); delete pages[m.page]; return true;
      default: throw new Error('unknown command ' + m.cmd);
    }
  }
})();
