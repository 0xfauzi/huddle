// node measure.js state@w[@dark] ... : overlaps of text with text and with strands, sideways scroll, contrast, targets, filled buttons, fold.
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ deviceScaleFactor: 1 });
  let bad = 0;
  for (const sp of process.argv.slice(2)) {
    const [st, w, ...f] = sp.split('@'); const dark = f.includes('dark');
    await p.setViewportSize({ width: +w, height: +w < 600 ? 860 : 900 });
    await p.emulateMedia({ colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce' });
    await p.goto('file://' + path.resolve(__dirname, '../proto/index.html') + '?s=' + st + (dark ? '&theme=dark' : ''));
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
    const r = await p.evaluate((W) => {
      const out = [];
      const sc = document.querySelector('#scroll');
      if (sc.scrollWidth > sc.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1) out.push('sideways scroll ' + sc.scrollWidth);
      // text boxes: every text node's client rects
      const boxes = []; const tw = document.createTreeWalker(document.querySelector('#p9'), NodeFilter.SHOW_TEXT);
      while (tw.nextNode()) { const n = tw.currentNode; if (!n.textContent.trim()) continue; const e = n.parentElement; if (e.closest('.pd-tw,.pd-sand,.sr,[hidden]') || getComputedStyle(e).visibility === 'hidden') continue;
        const rg = document.createRange(); rg.selectNodeContents(n); for (const q of rg.getClientRects()) if (q.width > 1) boxes.push({ q, t: n.textContent.trim().slice(0, 24), e }); }
      const ov = (a, b, m = 1) => a.left < b.right - m && b.left < a.right - m && a.top < b.bottom - m && b.top < a.bottom - m;
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (boxes[i].e !== boxes[j].e && !(boxes[i].e.closest('h2,p,q,small') && boxes[i].e.closest('h2,p,q,small') === boxes[j].e.closest('h2,p,q,small')) && ov(boxes[i].q, boxes[j].q, 2)) out.push(`text over text: "${boxes[i].t}" / "${boxes[j].t}"`);
      // strands: sample svg paths in the stage and test points against text boxes
      const svg = document.querySelector('.pd-s'); if (svg) { for (const pth of svg.querySelectorAll('path,line,circle,rect')) { if (pth.getAttribute('style')?.includes('var(--bg)') || pth.classList.contains('tm-now')) continue;
        let pts = []; if (pth.tagName === 'path' && pth.getTotalLength) { const L = pth.getTotalLength(); for (let s = 0; s <= L; s += 3) pts.push(pth.getPointAtLength(s)); } else { const bb = pth.getBBox(); pts.push({ x: bb.x + bb.width / 2, y: bb.y + bb.height / 2 }); }
        const m = pth.getScreenCTM(); for (const pt of pts) { const x = m.a * pt.x + m.e, y = m.d * pt.y + m.f; const hit = boxes.find(bx => x > bx.q.left + 1 && x < bx.q.right - 1 && y > bx.q.top + 2 && y < bx.q.bottom - 2); if (hit) { out.push(`strand over text: "${hit.t}" (${pth.getAttribute('class') || pth.tagName})`); break; } } } }
      // contrast
      const lum = c => { const m = c.match(/[\d.]+/g).map(Number); const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }; return .2126 * f(m[0]) + .7152 * f(m[1]) + .0722 * f(m[2]) };
      const bg = lum(getComputedStyle(document.body).backgroundColor);
      const seen = new Set(); for (const bx of boxes) { const cs = getComputedStyle(bx.e); if (bx.e.closest('.k:not(.o)')) continue; const L = lum(cs.color); const cr = (Math.max(L, bg) + .05) / (Math.min(L, bg) + .05); if (cr < 4.5 && !seen.has(cs.color)) { seen.add(cs.color); out.push(`contrast ${cr.toFixed(2)} "${bx.t}"`); } }
      // targets
      const min = W < 560 ? 44 : 24; for (const e of document.querySelectorAll('#p9 button, #p9 a, #p9 textarea, #p9 input')) { const q = e.getBoundingClientRect(); if (q.width && q.height + .5 < min) out.push(`target ${Math.round(q.height)}px "${e.textContent.trim().slice(0, 20)}" ${e.className}`); }
      const filled = [...document.querySelectorAll('#p9 .k:not(.o)')].filter(e => e.offsetParent); if (filled.length > 1) out.push('filled buttons ' + filled.length);
      if (filled[0] && W >= 1200 && /^(busy|calm|quiet|one|none|fresh|store|crowd|long)$/.test(location.search.match(/s=([^&]*)/)[1]) && filled[0].getBoundingClientRect().bottom > 900) out.push('main action below the fold');
      return [...new Set(out)];
    }, +w);
    console.log(sp + (r.length ? '\n  ' + r.join('\n  ') : '  ok')); bad += r.length;
  }
  await b.close(); console.log('problems', bad);
})();
