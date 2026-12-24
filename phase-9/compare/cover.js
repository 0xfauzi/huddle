// cover.js STATE... : the cover prototype (design/cover/proto ?s=STATE) beside the real sum.js on the stub's proto world,
// same clock (22 Dec 2026 14:20), at 1440 and 400, scale 2, full page. raw/proto-K.png, raw/real-K.png in pairs/.
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const OUT = path.join(__dirname, 'pairs'), RAW = path.join(OUT, 'raw'); fs.mkdirSync(RAW, { recursive: true });
const PROTO = 'file://$SCRATCH/p9/par/design/cover/proto/index.html';
const FROM = process.env.CMP_FROM || '/home/user/huddle-p9-page';
process.env.HUDDLE_PAGE_FILES = path.join(FROM, 'src', 'web');
const stub = require(path.join(FROM, 'tests/web/stub.js'));
const AT = new Date(2026, 11, 22, 14, 20).getTime(), D = 86400000, d = (m, dd) => new Date(2026, m, dd).getTime();
const MON = d(11, 14), MON2 = d(11, 21), THU = d(11, 17), SUN = d(11, 20), SAT = d(11, 19), TUE2 = d(11, 22);
const P = 'payments-api', sc = { kind: 'project', project: P };
const S = {
  week: { o: { kind: 'week', from: MON, scope: sc } }, thisweek: { o: { kind: 'week', from: MON2, scope: sc } },
  today: { o: { kind: 'day', from: TUE2, scope: sc } }, yesterday: { o: { kind: 'day', from: MON2, scope: sc } }, day: { o: { kind: 'day', from: THU, scope: sc } },
  quiet: { o: { kind: 'day', from: SUN, scope: sc } }, none: { o: { kind: 'day', from: SAT, scope: sc } },
  notkept: { o: { kind: 'week', from: d(10, 30), scope: sc } }, partial: { o: { kind: 'week', from: d(11, 7), scope: sc } },
  person: { o: { kind: 'week', from: MON, scope: { kind: 'person', person: 'bob' } } }, all: { o: { kind: 'week', from: MON, scope: { kind: 'all' } } },
  focus: { o: { kind: 'week', from: MON, scope: sc, focus: 'bob' } }, 'focus-day': { o: { kind: 'day', from: THU, scope: sc, focus: 'bob' } },
  twenty: { v: 'twenty', o: { kind: 'week', from: MON, scope: sc } },
  stitch: { o: { kind: 'week', from: MON, scope: sc }, click: '.cv-hit[data-mk^="stitch"]' },
  ask: { o: { kind: 'week', from: MON, scope: sc }, click: '.cv-hit[data-mk^="ask"]' },
  unfold: { o: { kind: 'week', from: MON, scope: sc }, laneBtn: true },
};
const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(S);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const free = () => new Promise(ok => { const srv = require('net').createServer(); srv.listen(0, '127.0.0.1', () => { const p = srv.address().port; srv.close(() => ok(p)); }); });
(async () => {
  const browser = await chromium.launch(); const res = {};
  const ports = [await free(), await free()]; stub.scenario('pair', ports); const servers = ports.map(p => stub.serve(p));
  for (const k of want) for (const w of [1440, 400]) {
    const st = S[k], key = `${k}-${w}`, r = res[key] = {};
    const ctx = async () => { const c = await browser.newContext({ viewport: { width: w, height: +(process.env.VH || 900) }, deviceScaleFactor: 2, timezoneId: 'UTC' }); const p = await c.newPage(); await p.clock.setFixedTime(AT); return [c, p]; };
    try { const [c, p] = await ctx(); await p.goto(`${PROTO}?s=${k}`); await p.waitForFunction(() => document.fonts.status === 'loaded'); await sleep(1500);

      await p.screenshot({ path: path.join(RAW, `proto-${key}.png`), fullPage: true }); await c.close(); } catch (e) { r.protoError = e.message.split('\n')[0]; }
    try {
      await fetch(`http://127.0.0.1:${ports[0]}/__world`, { method: 'POST', body: JSON.stringify({ scenario: 'proto', ports, at: AT, v: st.v }) });
      const [c, p] = await ctx(); const errs = [];
      /* MARKS=1: the stub's world holds no messages and no shared files, so lay some over its answer */
      if (process.env.MARKS) await p.route('**/api/sum?*', async r => { const res = await r.fetch(), j = await res.json();
        for (const b of [j, ...Object.values(j.projects || {})]) { if (!b.sessions) continue; const ss = b.sessions.filter(s => s.last - s.first > 40 * 60000), M = [], V = [];
          ss.forEach((s, i) => { const at = s.first + (s.last - s.first) * .45, o = ss.find((q, n) => (n * 7 + i) % 3 === 0 && q.person !== s.person && q.first < at && q.last > at + 60000); if (!o) return;
            const e = x => ({ person: x.person, machine: x.machine, label: x.label, session: x.id });
            if (i % 2) M.push({ id: 'm' + i, at, kind: 'question', from: e(s), to: e(o), body: 'Does the retry keep the same key?', answer: i % 4 === 1 ? { at: at + 9e5, person: o.person, body: 'Yes.' } : null });
            else V.push({ at, file: 'src/auth/session.rs', repo: '', a: { ...e(s), at }, b: { ...e(o), at: at + 25 * 60000 } }); });
          b.messages = M; b.overlaps = V; }
        await r.fulfill({ response: res, json: j }); }); p.on('pageerror', e => errs.push(e.message));
      await p.goto(`http://127.0.0.1:${ports[0]}/open`); await p.waitForFunction(() => document.fonts.status === 'loaded'); await sleep(1200);
      await p.evaluate(o => HUD.nav.place('sum', o), st.o); await sleep(2500);
      if (st.click) { const n = await p.locator(st.click).count(); r.clickN = n; if (n) await p.locator(st.click).first().click({ force: true }); await sleep(1500); }
      if (st.laneBtn) { const b = p.locator('.cv-ln').first(); r.lane = await b.count(); if (r.lane) await b.click(); await sleep(1500); }
      r.text = (await p.evaluate(() => document.body.innerText)).slice(0, 3000);
      await p.screenshot({ path: path.join(RAW, `real-${key}.png`), fullPage: true }); r.errs = errs; await c.close();
    } catch (e) { r.error = e.message.split('\n')[0]; }
    console.log(key, JSON.stringify({ ...r, text: undefined }));
  }
  fs.writeFileSync(path.join(OUT, 'cover-results.json'), JSON.stringify(res, null, 1));
  servers.forEach(s => s.close()); await browser.close(); process.exit(0);
})();
