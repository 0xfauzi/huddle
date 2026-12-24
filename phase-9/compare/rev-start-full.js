// The work of theme/compare: one browser, one stub with two computers, a share of the states. For each state and width
// it opens the prototype and the real page with the same world and clock, shoots both, and runs theme/check.js on the
// real one. --merge gathers the parts into pairs/results.json. See ./compare for the command.
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { theme } = require('./check.js');
const R = require('./reach.js');
const OUT = path.join(__dirname, 'rev-start', 'fullo'), RAW = path.join(__dirname, 'rev-start', 'full');
const P9 = 'file://$SCRATCH/p9/design3/full/index.html';
const P8 = 'file://$SCRATCH/p8/design10/site/index.html';
const AT = new Date(2026, 11, 22, 14, 20).getTime(); // the prototypes' now: Tuesday 22 December 2026, 14:20
const argv = process.argv.slice(2), opt = k => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const want = argv.filter((a, i) => !a.startsWith('--') && !(i && ['--part', '--widths', '--lanes'].includes(argv[i - 1])));
const WIDTHS = (opt('--widths') || '1440,400').split(',').map(Number);
const tall = async (p, w, f) => { const h = await p.evaluate(() => Math.max(document.documentElement.scrollHeight, ...[...document.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)).map(e => e.scrollHeight + e.getBoundingClientRect().top))); await p.setViewportSize({ width: w, height: Math.min(6000, Math.max(900, Math.ceil(h))) }); await new Promise(r => setTimeout(r, 400)); await p.screenshot({ path: f, fullPage: true }); await p.setViewportSize({ width: w, height: 900 }); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const pick = all => want.length ? all.filter(s => want.some(w => s.key === w || s.key.startsWith(w + '/') || new RegExp('^' + w.replace(/\*/g, '.*') + '$').test(s.key))) : all;

if (argv.includes('--merge')) {
  const all = {}; for (const f of fs.readdirSync(OUT).filter(f => /^part\d+\.json$/.test(f))) Object.assign(all, JSON.parse(fs.readFileSync(path.join(OUT, f))));
  const old = fs.existsSync(path.join(OUT, 'results.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'results.json'))) : {};
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ ...old, ...all }, null, 1));
  for (const f of fs.readdirSync(OUT).filter(f => /^part\d+\.json$/.test(f))) fs.unlinkSync(path.join(OUT, f));
  const bad = Object.entries(all).filter(([, v]) => v.error);
  console.log(`${Object.keys(all).length} shots, ${bad.length} not reached:`); for (const [k, v] of bad) console.log('  ', k, v.error);
  process.exit(0);
}
const [me, of] = (opt('--part') || '0/1').split('/').map(Number);
const LANES = +(opt('--lanes') || 8);
process.env.HUDDLE_PAGE_FILES = path.join(process.env.CMP_FROM || '/home/user/huddle-p9-page', 'src', 'web');
const STUB = process.env.CMP_STUB || '/home/user/huddle-l-compare/tests/web/stub.js';
// each lane has a stub of its own (the stub keeps one world per module): a fresh copy of the module, two ports
const freshStub = () => { for (const k of Object.keys(require.cache)) if (/tests\/web\/(stub|proto)\.js$/.test(k)) delete require.cache[k]; return require(STUB); };
const free = () => new Promise(ok => { const srv = require('net').createServer(); srv.listen(0, '127.0.0.1', () => { const p = srv.address().port; srv.close(() => ok(p)); }); });

(async () => {
  const browser = await chromium.launch();
  const jobs = [];
  for (const s of pick(R.states())) for (const w of WIDTHS) { jobs.push({ s, w, dark: false }); if (s.dark && w === 1440) jobs.push({ s, w, dark: true }); }
  const mine = jobs.filter((_, i) => i % of === me).sort((a, b) => (b.s.slow || 0) - (a.s.slow || 0)), res = {};
  const t0 = Date.now();
  const lane = async li => {
    const ports = [await free(), await free()], stub = freshStub();
    stub.scenario('pair', ports); const servers = ports.map(p => stub.serve(p));
    for (let j; (j = mine.shift());) await shoot(j, ports, res);
    servers.forEach(s => s.close());
  };
  const shoot = async (j, ports, res) => {
    const key = `${j.s.key.replace(/\//g, '-')}-${j.w}${j.dark ? '-dark' : ''}`, r = res[key] = { state: j.s.key, width: j.w, dark: j.dark, how: j.s.how || '' };
    const ctx = async () => { const c = await browser.newContext({ viewport: { width: j.w, height: 900 }, deviceScaleFactor: 2, colorScheme: j.dark ? 'dark' : 'light', timezoneId: 'UTC', permissions: ['clipboard-read', 'clipboard-write'] }); const p = await c.newPage(); await p.clock.setFixedTime(AT); return [c, p]; };
    // the prototype
    try {
      const [c, p] = await ctx();
      await p.goto(j.s.proto.startsWith('p8') ? P8 + (j.s.proto.slice(2) || '') : P9 + j.s.proto);
      await p.waitForFunction(() => document.fonts.status === 'loaded'); await sleep(700);
      if (j.s.protoDo) await j.s.protoDo(p, sleep);
      await p.addStyleTag({ content: '#demo,.proto,#p9s{display:none!important}' }); await sleep(200);
      await tall(p, j.w, path.join(RAW, `proto-${key}.png`)); await c.close();
    } catch (e) { r.protoError = e.message.split('\n')[0]; }
    // the real page
    if (!j.s.real) { r.error = j.s.why || 'does not exist'; r.missing = true; return; }
    let rc = null, rp = null;
    try {
      const w = j.s.world || {};
      await fetch(`http://127.0.0.1:${ports[0]}/__world`, { method: 'POST', body: JSON.stringify({ scenario: w.scenario || 'proto', ports, at: AT, ...w }) });
      const [c, p] = await ctx(); rc = c; rp = p; p.__errs = []; p.on('pageerror', e => p.__errs.push(e.message));
      await p.goto(`http://127.0.0.1:${ports[w.port || 0]}/open`);
      await p.waitForFunction(() => document.fonts.status === 'loaded'); await sleep(700);
      if (j.dark) await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
      await j.s.real(R.helpers(p, ports, sleep));
      await sleep(j.s.settle ?? 600);
      await tall(p, j.w, path.join(RAW, `real-${key}.png`)); fs.rmSync(path.join(RAW, `stuck-${key}.png`), { force: true });
      try { const t = await theme(p); r.foreign = t.foreign.map(f => `${f.kind}: ${f.what} x${f.n}`); r.inks = t.inks.length; } catch (e) { r.foreign = ['check: ' + e.message.split('\n')[0]]; }
      if (p.__errs.length) r.pageErrors = p.__errs.slice(0, 3);
      await c.close();
    } catch (e) { r.error = 'recipe: ' + e.message.split('\n')[0].slice(0, 200); if (rp) await rp.screenshot({ path: path.join(RAW, `stuck-${key}.png`) }).catch(() => {}); if (rc) await rc.close().catch(() => {}); }
  };
  const n = mine.length; await Promise.all([...Array(LANES)].map((_, i) => lane(i)));
  fs.writeFileSync(path.join(OUT, `part${me}.json`), JSON.stringify(res));
  console.log(`part ${me}: ${n} shots in ${Math.round((Date.now() - t0) / 1000)} s`);
  await browser.close(); process.exit(0);
})();
