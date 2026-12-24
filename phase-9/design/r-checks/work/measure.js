// Measures every state: text over a strand, text over text, sideways scroll, contrast 4.5:1, target sizes, main action above the fold.
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
(async () => {
  const page = path.resolve('../proto/index.html'), b = await chromium.launch(), out = [], only = process.argv[2];
  const first = await (await b.newPage()).goto('file://' + page + '?clean=1');
  const p0 = await b.newPage(); await p0.goto('file://' + page + '?clean=1'); const states = await p0.evaluate(() => Object.keys(HUD.states)); await p0.close();
  for (const W of [1440, 720, 400]) for (const dark of [0, 1]) { if (only && dark) continue;
    const ctx = await b.newContext({ viewport: { width: W, height: W === 400 ? 860 : 900 } }); const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    for (const s of states) {
      await p.goto('file://' + page + '?clean=1&s=' + s + (dark ? '&dark=1' : '')); await p.waitForTimeout(s === 'checking' || s.startsWith('peer') ? 300 : 1400);
      const r = await p.evaluate(({ W, s }) => {
        const bad = [], R = e => e.getBoundingClientRect();
        const lum = c => { const m = c.match(/[\d.]+/g).map(Number); const f = v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; return [.2126 * f(m[0]) + .7152 * f(m[1]) + .0722 * f(m[2]), m[3] ?? 1] };
        const bgOf = e => { for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x).backgroundColor; if (!/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c } return getComputedStyle(document.body).backgroundColor };
        const sec = document.querySelector('#ck');
        // sideways scroll
        const sc = document.querySelector('#scroll'); if (sc.scrollWidth > sc.clientWidth + 1 || document.documentElement.scrollWidth > W + 1) bad.push('sideways scroll ' + sc.scrollWidth);
        // text leaves (elements with own text)
        const texts = [...sec.querySelectorAll('*')].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.sr'));
        // contrast
        for (const e of texts) { const cs = getComputedStyle(e); const [lf] = lum(cs.color), [lb] = lum(bgOf(e)); const op = +cs.opacity; const k = (Math.max(lf, lb) + .05) / (Math.min(lf, lb) + .05); if (k < 4.5 && op > .5) bad.push(`contrast ${k.toFixed(2)} "${e.textContent.trim().slice(0, 30)}"`) }
        // no strand through any text: every point of every drawn line against every line of text
        const paths = [...sec.querySelectorAll('.ck-way svg path')];
        const pts = []; for (const pa of paths) { const cs = getComputedStyle(pa); if (cs.stroke === 'none' || +cs.opacity === 0) continue; const sw = parseFloat(cs.strokeWidth) || 1; const L = pa.getTotalLength(), m = pa.getScreenCTM(); for (let i = 0; i <= L; i += 2) { const q = pa.getPointAtLength(i); pts.push([m.a * q.x + m.c * q.y + m.e, m.b * q.x + m.d * q.y + m.f, sw]) } }
        const blk0 = n => n.parentElement.closest('p,li,div,h1,h2,label,button');
        const tw0 = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT); let n0;
        while ((n0 = tw0.nextNode())) { if (!n0.textContent.trim() || n0.parentElement.closest('.sr')) continue; const rg = document.createRange(); rg.selectNodeContents(n0); for (const a of rg.getClientRects()) { if (a.width < 2) continue; for (const [x, y, sw] of pts) if (x > a.left - sw / 2 && x < a.right + sw / 2 && y > a.top + 3 - sw / 2 && y < a.bottom - 3 + sw / 2) { bad.push(`strand through "${n0.textContent.trim().slice(0, 24)}"`); break } } }
        // text over text: every line of every text node, against every other, unless they share a paragraph
        const blk = n => n.parentElement.closest('p,li,div,h1,h2,label,button');
        const tn = []; const tw = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT); let n; while ((n = tw.nextNode())) { if (!n.textContent.trim() || n.parentElement.closest('.sr')) continue; const rg = document.createRange(); rg.selectNodeContents(n); for (const r of rg.getClientRects()) if (r.width > 1) tn.push([n, blk(n), r]) }
        for (let i = 0; i < tn.length; i++) for (let j = i + 1; j < tn.length; j++) { const [n1, b1, a] = tn[i], [n2, b2, c] = tn[j]; if (b1 === b2 || b1.contains(b2) || b2.contains(b1)) continue; const ox = Math.min(a.right, c.right) - Math.max(a.left, c.left), oy = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top); if (ox > 2 && oy > 4) bad.push(`text over text "${n1.textContent.trim().slice(0, 20)}" / "${n2.textContent.trim().slice(0, 20)}"`) }
        // targets
        const min = W <= 520 ? 44 : 24;
        for (const e of sec.querySelectorAll('button,input,a')) { const a = R(e); if (!a.width) continue; if (a.height < min - .5 || a.width < 24) bad.push(`target ${Math.round(a.width)}x${Math.round(a.height)} "${(e.textContent || e.getAttribute('aria-label') || '').slice(0, 24)}"`) }
        // main action above the fold
        const fill = [...sec.querySelectorAll('button.k:not(.o)')].filter(e => R(e).width);
        if (fill.length > 1) bad.push('filled buttons: ' + fill.length);
        if (W === 1440 && fill[0] && R(fill[0]).bottom > 900 && !/leave|remove|turns|relay-test|relay-code|keep|checks-raw|open-/.test(s)) bad.push('main action below the fold ' + Math.round(R(fill[0]).bottom));
        return bad;
      }, { W, s });
      if (errs.length) r.push('script error ' + errs.splice(0).join(' | '));
      out.push(`${s} ${W}${dark ? ' dark' : ''}: ${r.length ? [...new Set(r)].join('; ') : 'ok'}`);
    }
    await ctx.close();
  }
  await b.close(); fs.writeFileSync('measure.txt', out.join('\n') + '\n'); console.log(out.filter(l => !/: ok$/.test(l)).join('\n') || 'all ok'); console.log(out.length, 'checked');
})();
