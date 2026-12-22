// The browser side of page_passkeys.py: page_story_browser.js's commands (one JSON command per line in, one answer per
// line out; a person's actions found by role and name), and what passkeys need besides: the TLS proxy in front of the
// team's relay (its https name, `confirm.huddle.test`, resolved to this computer inside Chromium only), and Chromium's
// virtual authenticator in every tab of a person's browser, present and verifying the person on every ask. The
// passkeys a person makes are kept for that person's later tabs, as one browser keeps them. A tab the page opens (the
// relay's confirm or register page) is named `<person>:relay` while it is open.
//
//   {"id":1,"cmd":"proxy","tls_port":4443,"relay_port":3340,"cert":"/c.pem","key":"/k.pem"}
//   {"id":2,"cmd":"relay","page":"alice","ms":20000}   (waits for the relay's tab the Huddle page opened; its address)
//   {"id":3,"cmd":"creds","page":"alice"}               (the person's passkeys, as the authenticator holds them)
const { chromium } = require('playwright');
const fs = require('fs'), http = require('http'), https = require('https');
const readline = require('readline');

(async () => {
  const browser = await chromium.launch({ args: ['--proxy-server=direct://', '--host-resolver-rules=MAP *.huddle.test 127.0.0.1'] });
  let relayPort = 0;
  const saved = {}; // person -> their passkeys
  const proxy = (port, cert, key) => new Promise((ok, no) => {
    const s = https.createServer({ cert, key }, (req, res) => {
      const up = http.request({ host: '127.0.0.1', port: relayPort, path: req.url, method: req.method, headers: req.headers }, r => {
        res.writeHead(r.statusCode, r.headers); r.pipe(res);
      });
      up.on('error', () => { res.writeHead(502); res.end(); });
      req.pipe(up);
    });
    s.on('error', no);
    s.listen(port, '127.0.0.1', () => ok(s));
  });
  const authenticator = async (who, ctx, page) => {
    const s = await ctx.newCDPSession(page);
    await s.send('WebAuthn.enable');
    const { authenticatorId } = await s.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal',
      hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
    for (const c of saved[who] || []) await s.send('WebAuthn.addCredential', { authenticatorId, credential: c }).catch(() => {});
    // what the person's authenticator holds, kept while the tab is open (a relay tab closes itself)
    const keep = async () => { try { const { credentials } = await s.send('WebAuthn.getCredentials', { authenticatorId }); if (credentials.length >= (saved[who] || []).length) saved[who] = credentials; } catch (e) {} };
    const t = setInterval(keep, 150);
    page.on('close', () => clearInterval(t));
    return keep;
  };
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
        out({ id: m.id, ok: true, value: await run(m) });
      } catch (e) {
        out({ id: m.id, ok: false, error: String(e && e.message || e).slice(0, 2000) });
      }
    });
  });
  rl.on('close', async () => { await queue; await browser.close(); process.exit(0); });

  // The thing a person means: by role and name (exact unless `loose`), by label, or by its visible words. With
  // `within`, inside the element whose accessible name or text holds those words (a dialog, a panel, a row).
  function find(m) {
    let p = get(m.page).page;
    let root = p;
    // `withinRole`: the element of that role named `within` (a list, a region); else the innermost part holding those words
    if (m.within) root = m.withinRole ? p.getByRole(m.withinRole, { name: m.within }) : p.locator('li,section,aside,dialog,[role=dialog],form,fieldset,div').filter({ hasText: m.within }).last();
    let l;
    if (m.role) l = root.getByRole(m.role, { name: m.name, exact: !m.loose });
    else if (m.label) l = root.getByLabel(m.label, { exact: !m.loose });
    else if (m.placeholder) l = root.getByPlaceholder(m.placeholder);
    else l = root.getByText(m.text, { exact: !!m.exact });
    return m.nth != null ? l.nth(m.nth) : (m.last ? l.last() : l.first());
  }

  async function run(m) {
    const ms = m.ms || 15000;
    switch (m.cmd) {
      case 'open': {
        if (pages[m.page]) await pages[m.page].ctx.close();
        const ctx = await browser.newContext({ viewport: { width: m.width || 1440, height: m.height || 900 }, ignoreHTTPSErrors: true,
          deviceScaleFactor: m.scale || 1, colorScheme: m.dark ? 'dark' : 'light', permissions: ['clipboard-read', 'clipboard-write'] });
        const page = await ctx.newPage();
        const who = m.page;
        await authenticator(who, ctx, page);
        ctx.on('page', async (pop) => {
          if (pop === page) return;
          const rr = { ctx, page: pop, log: [], requests: [], popup: true };
          pages[who + ':relay'] = rr;
          pop.on('pageerror', (e) => rr.log.push('pageerror: ' + e.message));
          pop.on('close', () => { if (pages[who + ':relay'] === rr) delete pages[who + ':relay']; });
          try { await authenticator(who, ctx, pop); } catch (e) { rr.log.push('authenticator: ' + e.message); }
        });
        const rec = { ctx, page, log: [], requests: [] };
        page.on('console', (c) => { if (c.type() === 'error' || c.type() === 'warning') rec.log.push(c.type() + ': ' + c.text()); });
        page.on('pageerror', (e) => rec.log.push('pageerror: ' + e.message));
        page.on('dialog', (d) => { rec.log.push('dialog: ' + d.message()); d.dismiss(); });
        page.on('request', (r) => { if (!/^http:\/\/127\.0\.0\.1:\d+\//.test(r.url()) && !/^https:\/\/confirm\.huddle\.test:\d+\//.test(r.url()) && !r.url().startsWith('file:') && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) rec.requests.push(r.url()); });
        pages[m.page] = rec;
        await page.goto('file://' + m.file);
        await page.waitForURL(/^http:\/\/127\.0\.0\.1:\d+\/claim$/, { timeout: 20000 });
        await page.waitForLoadState('domcontentloaded');
        return page.url();
      }
      case 'click': {
        const l = find(m);
        await l.scrollIntoViewIfNeeded({ timeout: ms }).catch(() => {});
        await l.click({ timeout: ms });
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
      case 'choose': { await find(m).selectOption(m.value, { timeout: ms }); return true; }
      case 'press': await get(m.page).page.keyboard.press(m.key); return true;
      case 'enabled': return await find(m).isEnabled({ timeout: ms });
      case 'visible': return await find(m).isVisible();
      case 'count': return await find(m).count();
      case 'see': {
        // Polled with evaluate: waitForFunction would compile text in the page, which its CSP forbids.
        const p = get(m.page).page, end = Date.now() + ms;
        for (;;) {
          const t = await p.evaluate(() => document.body.innerText).catch(() => '');
          const hit = m.re ? new RegExp(m.re).test(t) : t.includes(m.text);
          if (m.not ? !hit : hit) return true;
          if (Date.now() > end) throw new Error((m.not ? 'still shows ' : 'never showed ') + (m.re || m.text) + '\n--- the page said:\n' + t.slice(0, 1500));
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
      case 'text': return await get(m.page).page.evaluate(() => document.body.innerText);
      case 'eval': return await get(m.page).page.evaluate(m.js);
      case 'focused': return await get(m.page).page.evaluate(() => { const e = document.activeElement; return e ? (e.getAttribute('aria-label') || e.innerText || e.value || e.tagName).slice(0, 200) : null; });
      case 'clipboard': return await get(m.page).page.evaluate(() => navigator.clipboard.readText());
      case 'shot': {
        const p = get(m.page).page;
        await p.screenshot({ path: m.path, fullPage: !!m.full, animations: 'disabled' });
        return m.path;
      }
      case 'proxy': { relayPort = m.relay_port; await proxy(m.tls_port, fs.readFileSync(m.cert), fs.readFileSync(m.key)); return true; }
      case 'relay': {
        const end = Date.now() + ms;
        for (;;) {
          const r = pages[m.page + ':relay'];
          if (r && r.page.url().startsWith('https://')) { await r.page.waitForLoadState('domcontentloaded').catch(() => {}); return r.page.url(); }
          if (Date.now() > end) throw new Error('no relay page opened');
          await new Promise((r) => setTimeout(r, 100));
        }
      }
      case 'creds': return (saved[m.page] || []).map(c => c.credentialId);
      case 'size': { await get(m.page).page.setViewportSize({ width: m.width, height: m.height }); return true; }
      case 'log': { const r = get(m.page); return { log: r.log, requests: r.requests }; }
      case 'close': { const r = pages[m.page]; if (r) { await r.ctx.close(); delete pages[m.page]; } return true; }
      default: throw new Error('unknown command ' + m.cmd);
    }
  }
})();
