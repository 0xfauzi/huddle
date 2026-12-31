// node tests/e2e/look.js world.json person [port] [folder for pictures]: one person's page of a kept world, kept open, to
// look at and use. Keep a world with `HUDDLE_PAGE_FILES=$PWD/src/web python3 tests/e2e/page_day.py --keep busy` (it prints
// where world.json is; end it with a file `stop` beside it): the page's files are then read from src/web, so a change shows
// after `await p.reload()`. Send this a script, and it answers with what the script returns and any error of the page:
//   curl -s --noproxy '*' --data-binary @- http://127.0.0.1:9401/ <<<'await p.keyboard.press("Escape"); await shot("team")'
// p is Playwright's page. shot(name, {sizes, dark}) writes pictures of what is on the screen: 1440 by default; `all` for the
// three sizes of docs/look.md, light and dark. jumps(press) says what moved on the screen while and after `press` ran.
const { chromium } = require('playwright'), { execFileSync } = require('child_process'), fs = require('fs'), http = require('http');
(async () => {
  const [wf, who, port = '9401', dir = require('os').tmpdir() + '/huddle-look'] = process.argv.slice(2);
  const env = { ...process.env, ...JSON.parse(fs.readFileSync(wf)).people[who].env };
  const said = execFileSync(process.env.HUDDLE_BIN || __dirname + '/../../target/debug/huddle', ['page', '--print'], { env }).toString().trim().split('\n');
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }), p = await ctx.newPage(), logs = [];
  p.setDefaultTimeout(6000); fs.mkdirSync(dir, { recursive: true });
  p.on('console', c => c.type() === 'error' && logs.push(c.text())); p.on('pageerror', e => logs.push('pageerror ' + e.message));
  await p.goto('file://' + said.at(-1).trim()); await p.waitForURL(/127\.0\.0\.1:\d+\/claim$/);
  const three = [['1440', 1440, 900], ['1280', 1280, 640], ['720', 720, 900]];
  const shot = async (n, o = {}) => {
    const all = o === 'all', was = p.viewportSize();
    for (const [t, width, height] of all ? three : o.sizes || [['1440', 1440, 900]]) for (const d of all ? [false, true] : o.dark ? [true] : [false]) {
      await p.setViewportSize({ width, height }); await p.emulateMedia({ colorScheme: d ? 'dark' : 'light' }); await p.waitForTimeout(o.wait || 700);
      await p.screenshot({ path: `${dir}/${n}-${t}${d ? '-dark' : ''}.png` });
    }
    await p.setViewportSize(was); await p.emulateMedia({ colorScheme: 'light' });
  };
  // where every word and control stands, before and for a second after a press: what is still there and stands elsewhere
  const spots = () => p.evaluate(() => { const o = {}; for (const e of document.querySelectorAll('button,a,h1,h2,h3,input,textarea,svg,p,li,b')) {
    const r = e.getBoundingClientRect(); if (!r.width || !e.checkVisibility()) continue; e.spot9 ||= (window.spotN9 = (window.spotN9 || 0) + 1);
    const k = e.dataset.k || (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 50) + ' ' + e.tagName; if (!(k in o)) o[k] = [Math.round(r.x), Math.round(r.y)]; } return o; });
  const jumps = async (press, ms = 1000) => { const a = await spots(), out = {}; await press(); const t0 = Date.now(); let last;
    while (Date.now() - t0 < ms) { last = await spots(); await p.waitForTimeout(60); }
    for (const k in a) if (last[k] && Math.hypot(last[k][0] - a[k][0], last[k][1] - a[k][1]) > 1) out[k] = [a[k], last[k]]; return out; };
  http.createServer((q, r) => { let s = ''; q.on('data', d => s += d).on('end', async () => {
    let v; try { v = JSON.stringify(await new Function('p', 'ctx', 'shot', 'jumps', `return (async()=>{${s}\n})()`)(p, ctx, shot, jumps) ?? null); } catch (e) { v = 'ERROR ' + e.message; }
    r.end(v + (logs.length ? '\nTHE PAGE SAID ' + logs.splice(0).join('\n') : '') + '\n'); }); }).listen(+port, '127.0.0.1');
  console.log('ready on ' + port);
})();
