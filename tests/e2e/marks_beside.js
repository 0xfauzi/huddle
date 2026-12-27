// The proof of the one hand (src/web/draw.js): each mark cut from the approved prototypes and set beside the same mark
// drawn by draw.js, at 200%, light and dark; then the states the prototypes never showed.
//
//   HUD_PROTO_TEAM=…/design3/full/index.html HUD_PROTO_DAY=…/p8/design10/site/index.html \
//   NODE_PATH=$(npm root -g) node tests/e2e/marks_beside.js OUT.png [MORE.png]
//
// The Team drawing: the prototype's own page (?p9=team) and tests/e2e/marks.html?view=team, which lays out the same
// data with the prototype's own team() code but draws every mark with draw.js. The project day: a copy of design10 that
// records what its small() and weave() were given (made in a fresh temporary folder, removed after), and marks.html
// ?view=rows, which draws those rows with draw.js. Both at the same widths, deviceScaleFactor 2, in both colour schemes.
// It serves the repository on a free local port (nothing leaves this computer) and fails on any page error.
'use strict';
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..', '..');
const TEAM = process.env.HUD_PROTO_TEAM, DAY = process.env.HUD_PROTO_DAY;
const OUT = process.argv[2], MORE = process.argv[3];
if (!TEAM || !DAY || !OUT) { console.error('usage: HUD_PROTO_TEAM=… HUD_PROTO_DAY=… node marks_beside.js OUT.png [MORE.png]'); process.exit(2); }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json' };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hud-marks-'));
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  const f = u.startsWith('/tmp/') ? path.join(tmp, path.basename(u)) : path.join(ROOT, path.normalize(u));
  if (!f.startsWith(ROOT) && !f.startsWith(tmp)) { r.writeHead(403); return r.end(); }
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(d); });
});
const errs = [];
const watch = (pg, who) => { pg.on('pageerror', e => errs.push(who + ': ' + e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(who + ': ' + m.text()); }); };

/* a copy of design10 beside its fonts, its small() made to note what it was given */
function dayCopy() {
  const dir = path.dirname(DAY), d = path.join(tmp, 'day'); fs.mkdirSync(d);
  for (const f of fs.readdirSync(dir)) if (/\.(woff2|css|js)$/.test(f)) fs.copyFileSync(path.join(dir, f), path.join(d, f));
  let s = fs.readFileSync(DAY, 'utf8'); const head = 'function small(x,W,X,k=1){', i = s.indexOf(head), j = s.indexOf('return s}', i);
  if (i < 0 || j < 0) throw new Error('design10 has no small() to record');
  s = s.slice(0, i) + head + 'const __r={x:JSON.parse(JSON.stringify(x)),W,k,x0:X(0),kx:X(1)-X(0)};(window.__rec||=[]).push(__r);' + s.slice(i + head.length, j) + '__r.s=s;return s}' + s.slice(j + 9);
  fs.writeFileSync(path.join(d, 'index.html'), s); return path.join(d, 'index.html');
}
/* what the project day drew: the rows, the threads' ends, the titles, the words at the right and the hours */
function record() {
  window.__rec = []; project();
  return new Promise(ok => setTimeout(() => {
    const cv = document.querySelector('#cv'), c = cv.getBoundingClientRect(), R2 = e => { const r = e.getBoundingClientRect(); return [r.left - c.left, r.top - c.top, r.width, r.height]; };
    const rows = __rec.filter(r => r.s.isConnected).map(r => { const q = r.s.getBoundingClientRect(); return { x: r.x, W: r.W, k: r.k, x0: r.x0, kx: r.kx, left: q.left - c.left, top: q.top - c.top }; });
    const thr = [...document.querySelectorAll('#threads g[data-m]')].map(g => { const f = g.querySelector('.f'), K = document.querySelector(`#knots g[data-m="${g.dataset.m}"]`), e = K && K.firstElementChild;
      return { d: f.getAttribute('d'), col: f.style.stroke, free: !!g.querySelector('circle'), end: !e ? '' : e.tagName === 'rect' ? 'held' : e.tagName === 'circle' ? 'open' : 'given', at: e && e.tagName === 'path' ? +e.getAttribute('d').split(' ')[1].split('H')[0] : null }; });
    const lbs = [...cv.querySelectorAll('.lb')].map(e => ({ name: e.querySelector('.nm9').textContent, line: e.querySelector('p')?.textContent, meta: [...(e.querySelector('small')?.childNodes || [])].map(n => n.nodeType === 3 ? n.textContent : { tk: n.textContent }), late: e.classList.contains('late'), box: R2(e) }));
    const ens = [...cv.querySelectorAll('.en b, .en button.k, .en>span, .en p')].filter(e => e.textContent.trim()).map(e => ({ tag: e.tagName.toLowerCase(), cls: e.className, text: e.textContent, box: R2(e) }));
    const ax = [...cv.querySelectorAll('*')].filter(e => !e.children.length && /^\d\d:\d\d$/.test(e.textContent.trim()) && R2(e)[1] < 30).map(e => ({ text: e.textContent.trim(), box: R2(e), now: e.tagName === 'B' }));
    ok({ w: c.width, h: c.height, rows, thr, lbs, ens, ax, box: [c.left, c.top, c.width, c.height] });
  }, 1500));
}
/* the marks, as boxes in each picture's own pixels (deviceScaleFactor 2) */
const TEAM_MARKS = [
  ['Strand with swells (someone else\'s session)', [762, 655, 1309, 714]],
  ['Past-day pills, and the line under a day together', [0, 178, 690, 226], [0, 333, 690, 387]],
  ['Live band (the driver alone), with its turns', [904, 178, 1119, 226]],
  ['Handover braid, two people', [1107, 178, 1964, 393]],
  ['Join: the guest curves in, a ring where it joins', [1040, 490, 1250, 553], [1040, 330, 1150, 380]],
  ['Away: the strand stops, a hair and a ring', [1309, 655, 1476, 714]],
  ['Waits: a message held, the bar across the strand', [1071, 321, 1202, 405]],
  ['Message thread', [1071, 357, 1190, 702]],
  ['Shared-file thread, with its words', [1285, 357, 1595, 702]],
  ['Axis, now line, and the title with its line', [690, 0, 1975, 178]],
  ['Name at a strand', [1975, 178, 2768, 476]],
  ['Underlined words', [1975, 559, 2618, 619]],
];
const DAY_MARKS = [
  ['Project day: title with its line, and a live band', [970, 132, 1911, 265]],
  ['Project day: handover braid, five handovers in a few minutes, and what waits', [0, 940, 2087, 1088]],
  ['Project day: message threads between sessions', [1102, 441, 2087, 1279]],
  ['Project day: someone else\'s session', [147, 1294, 2000, 1382]],
  ['Buttons and the words beside them', [2117, 132, 2768, 1102]],
];
(async () => {
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok)); const base = `http://127.0.0.1:${srv.address().port}`;
  const b = await chromium.launch(), shots = {};
  const day = dayCopy();
  try {
    for (const theme of ['light', 'dark']) for (const w of [1440, 400]) {
      const p = await b.newPage({ viewport: { width: w, height: 900 }, deviceScaleFactor: 2, colorScheme: theme }); watch(p, 'prototype team');
      await p.goto('file://' + TEAM + '?p9=team'); await p.waitForTimeout(1500); await p.addStyleTag({ content: '#demo{display:none!important}' });
      shots[`pt-${w}-${theme}`] = await (await p.$('.tm-stage')).screenshot();
      const m = await b.newPage({ viewport: { width: w, height: 900 }, deviceScaleFactor: 2, colorScheme: theme }); watch(m, 'one hand team');
      await m.goto(`${base}/tests/e2e/marks.html?view=team&theme=${theme}`); await m.waitForSelector('body[data-ready="1"]');
      shots[`mt-${w}-${theme}`] = await (await m.$('.tm-stage')).screenshot(); await p.close(); await m.close();
    }
    for (const theme of ['light', 'dark']) {
      const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: theme }); watch(p, 'prototype day');
      await p.goto('file://' + day); await p.waitForTimeout(2500); await p.addStyleTag({ content: '#demo{display:none!important} *{animation:none!important;transition:none!important}' });
      const R = await p.evaluate(record); fs.writeFileSync(path.join(tmp, `rows-${theme}.json`), JSON.stringify(R));
      shots[`pd-${theme}`] = await p.screenshot({ clip: { x: R.box[0], y: R.box[1], width: R.box[2], height: R.box[3] } });
      const m = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: theme }); watch(m, 'one hand day');
      await m.goto(`${base}/tests/e2e/marks.html?view=rows&theme=${theme}&data=/tmp/rows-${theme}.json`); await m.waitForSelector('body[data-ready="1"]');
      shots[`md-${theme}`] = await (await m.$('.rows')).screenshot(); await p.close(); await m.close();
    }
    if (MORE) for (const [w, theme] of [[1440, 'light'], [1440, 'dark'], [400, 'light'], [400, 'dark']]) {
      const m = await b.newPage({ viewport: { width: w, height: 900 }, deviceScaleFactor: 2, colorScheme: theme }); watch(m, 'one hand more');
      await m.goto(`${base}/tests/e2e/marks.html?view=more&theme=${theme}`); await m.waitForSelector('body[data-ready="1"]');
      shots[`more-${w}-${theme}`] = await m.screenshot({ fullPage: true }); await m.close();
    }
    /* the sheet: one row per mark, prototype then one hand, light then dark; the pictures cut in the browser */
    const sheet = async (rows, file) => {
      const pg = await b.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 1 }); watch(pg, 'sheet');
      await pg.setContent('<!DOCTYPE html><body style="margin:0;background:#fff"></body>');
      const data = Object.fromEntries(Object.entries(shots).map(([k, v]) => [k, 'data:image/png;base64,' + v.toString('base64')]));
      await pg.evaluate(async ([rows, data]) => {
        const img = {}; await Promise.all(Object.entries(data).map(([k, u]) => new Promise(ok => { const i = new Image(); i.onload = () => { img[k] = i; ok(); }; i.src = u; })));
        const PAD = 24, GAP = 16, LAB = 36, cells = rows.map(r => r.cells.map(c => { const i = img[c.key], bx = c.box ? [c.box[0], c.box[1], Math.min(c.box[2], i.naturalWidth), Math.min(c.box[3], i.naturalHeight)] : [0, 0, i.naturalWidth, i.naturalHeight]; return { ...c, box: bx, w: bx[2] - bx[0], h: bx[3] - bx[1] }; }));
        const W = Math.max(...cells.map(cs => cs.reduce((s, c) => s + c.w + GAP, 0))) + 2 * PAD, H = cells.reduce((s, cs) => s + LAB + Math.max(...cs.map(c => c.h)) + 2 * GAP, PAD);
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H; document.body.append(cv); const g = cv.getContext('2d');
        g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); let y = PAD;
        rows.forEach((r, i) => { g.fillStyle = '#111'; g.font = '600 22px sans-serif'; g.fillText(r.label, PAD, y + 24); y += LAB; let x = PAD;
          for (const c of cells[i]) { g.fillStyle = '#888'; g.font = '14px sans-serif'; g.fillText(c.tag, x, y + 14);
            g.drawImage(img[c.key], c.box[0], c.box[1], c.w, c.h, x, y + 20, c.w, c.h); g.strokeStyle = '#ddd'; g.strokeRect(x - .5, y + 19.5, c.w + 1, c.h + 1); x += c.w + GAP; }
          y += Math.max(...cells[i].map(c => c.h)) + 2 * GAP + 4; });
        cv.style.display = 'block';
      }, [rows, data]);
      const c = await pg.$('canvas'); await c.screenshot({ path: file }); await pg.close();
    };
    const pair = (k1, k2, box) => ['light', 'dark'].flatMap(t => [{ key: `${k1}-${t}`, box, tag: 'prototype, ' + t }, { key: `${k2}-${t}`, box, tag: 'draw.js, ' + t }]);
    const rows = [];
    for (const [label, ...boxes] of TEAM_MARKS) for (const box of boxes) rows.push({ label, cells: pair('pt-1440', 'mt-1440', box) });
    for (const [label, box] of DAY_MARKS) rows.push({ label, cells: pair('pd', 'md', box) });
    rows.push({ label: 'The Team drawing whole, at 400 px', cells: pair('pt-400', 'mt-400', null) });
    await sheet(rows, OUT);
    if (MORE) await sheet([{ label: 'Never shown in the prototypes: one minute, forty turns, five handovers in ten minutes, eight people, over midnight', cells: [{ key: 'more-1440-light', tag: '1440, light' }, { key: 'more-1440-dark', tag: '1440, dark' }] },
      { label: 'The same at 400 px', cells: [{ key: 'more-400-light', tag: '400, light' }, { key: 'more-400-dark', tag: '400, dark' }] }], MORE);
  } finally { await b.close(); srv.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
  if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
  console.log('wrote', OUT, MORE || '');
})().catch(e => { console.error(e); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(1); });
