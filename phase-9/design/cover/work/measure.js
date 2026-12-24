// node measure.js state:width:theme ...   Measures what DESIGN-BAR asks to be measured by script.
const { chromium } = require('playwright');
const path = require('path');
const PROTO = 'file://' + path.resolve(__dirname, '../proto/index.html');
(async () => {
  const b = await chromium.launch(); const out = [];
  for (const spec of process.argv.slice(2)) {
    const [s, w, theme = 'light'] = spec.split(':');
    const ctx = await b.newContext({ viewport: { width: +w, height: 900 }, reducedMotion: 'reduce', colorScheme: theme, bypassCSP: true });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(`${PROTO}?s=${s}&theme=${theme}`); await p.waitForTimeout(400); await p.addStyleTag({ content: '.s9,.s9 *{pointer-events:visiblePainted!important}' });
    const r = await p.evaluate((W) => {
      const root = document.querySelector('#p9'), sc = document.querySelector('#scroll');
      const lum = c => { const m = c.match(/[\d.]+/g).map(Number); const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }; return .2126 * f(m[0]) + .7152 * f(m[1]) + .0722 * f(m[2]) };
      const bg = getComputedStyle(document.body).backgroundColor;
      const ratio = (a, c) => { const x = lum(a), y = lum(c); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05) };
      // text nodes: one rect per element that holds text directly
      const texts = [];
      for (const e of root.querySelectorAll('*')) {
        if (e.closest('svg')) continue;
        const own = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
        if (!own) continue; const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
        const range = document.createRange();
        for (const n of e.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { range.selectNodeContents(n); for (const q of range.getClientRects()) if (q.width > 1) texts.push({ e, r: q, t: n.textContent.trim().slice(0, 30), c: cs.color, bg: (()=>{let a=e;while(a&&a!==document.documentElement){const b=getComputedStyle(a).backgroundColor;if(b&&!/rgba\(0, 0, 0, 0\)|transparent/.test(b))return b;a=a.parentElement}return bg})() }) }
      }
      const hit = (a, c) => a.left < c.right - 1 && a.right > c.left + 1 && a.top < c.bottom - 2 && a.bottom > c.top + 2;
      const over = [];
      for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) { const A = texts[i], B = texts[j]; if (A.e === B.e || A.e.contains(B.e) || B.e.contains(A.e)) continue; if (hit(A.r, B.r)) over.push(`${A.t} / ${B.t}`) }
      // strands, stitches and asks: any painted line under a letter, found by hit-testing points over each line of text
      const onStrand = [], skip = /tm-gap|cv-frow|cv-kept|tm-now|cv-quiet/;
      const opaque = e => { let a = e; while (a && a !== root) { const b = getComputedStyle(a).backgroundColor; if (b && !/rgba\(0, 0, 0, 0\)|transparent/.test(b)) return true; a = a.parentElement } return false };
      for (const T of texts) { if (opaque(T.e)) continue; let found = null;
        for (let x = T.r.left + 1; x < T.r.right - 1 && !found; x += 2) for (let y = T.r.top + 3; y < T.r.bottom - 2 && !found; y += 2) {
          for (const el of document.elementsFromPoint(x, y)) { if (!(el instanceof SVGElement) || el.tagName === 'svg' || el.tagName === 'g') continue; const c = (el.getAttribute('class') || ''); if (skip.test(c) || el.closest('.dim')) continue; found = el.tagName + '.' + c; break } }
        if (found) onStrand.push(T.t + ' (' + found + ')') }
      const low = []; for (const T of texts) { const k = ratio(T.c, T.bg); if (k < 4.5) low.push(`${T.t} ${k.toFixed(2)}`) }
      const need = W <= 400 ? 44 : 24, small = [];
      for (const e of root.querySelectorAll('button,a,[role=button]')) { const q = e.getBoundingClientRect(); if (!q.width) continue; const inline = e.closest('p') && !e.classList.contains('k'); if (inline) { if (q.height < 20) small.push(`${e.textContent.trim().slice(0, 24)} ${q.width | 0}x${q.height | 0} (inline)`); continue } if (q.width < need && q.height < need || Math.min(q.width, q.height) < 24) small.push(`${e.textContent.trim().slice(0, 24) || e.getAttribute('aria-label')?.slice(0, 30)} ${q.width | 0}x${q.height | 0}`) }
      const side = Math.max(document.documentElement.scrollWidth, sc ? sc.scrollWidth : 0) > innerWidth + 1;
      const act = [...root.querySelectorAll('.tm-wait .k')][0]; const fold = act ? Math.round(act.getBoundingClientRect().bottom) : null;
      return { ph: Math.round(sc ? sc.scrollHeight : document.documentElement.scrollHeight), texts: texts.length, over, onStrand: [...new Set(onStrand)], low: [...new Set(low)], small, side, fold };
    }, +w);
    out.push({ spec, errs, ...r }); await ctx.close();
  }
  await b.close();
  for (const o of out) {
    const bad = o.errs.length + o.over.length + o.onStrand.length + o.low.length + o.small.length + (o.side ? 1 : 0);
    console.log(`${bad ? 'LOOK' : 'ok  '} ${o.spec.padEnd(22)} texts ${o.texts}  overlaps ${o.over.length}  on strand ${o.onStrand.length}  contrast<4.5 ${o.low.length}  small targets ${o.small.length}  sideways ${o.side ? 'YES' : 'no'}  main action bottom ${o.fold ?? '-'}  page height ${o.ph}`);
    for (const k of ['errs', 'over', 'onStrand', 'low', 'small']) if (o[k].length) console.log(`     ${k}: ${o[k].slice(0, 8).join(' | ')}`);
  }
})();
