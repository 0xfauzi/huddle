// What page_screens.py measures on a screen that stands still, run in the page; it answers with what is wrong: the page
// scrolled sideways, words over other words or over a strand, words cut off, contrast under 4.5:1 that is not faded on
// purpose, and a name or text that became markup.
(function measure() {
  const out = { scroll: null, overlap: [], cut: [], contrast: [], ran: !!window.__ran, foreign: [], csp: window.__csp || [] };
  const vw = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > vw + 1) out.scroll = `page is ${document.documentElement.scrollWidth}px wide in ${vw}`;
  const sc = document.getElementById('scroll');
  if (sc && sc.scrollWidth > sc.clientWidth + 1) out.scroll = `#scroll is ${sc.scrollWidth}px wide in ${sc.clientWidth}`;
  for (const el of document.querySelectorAll('img,iframe,object,embed,script:not([nonce]),[onerror],[onclick],[onload]')) out.foreign.push(el.outerHTML.slice(0, 80));
  const vis = el => { for (let e = el; e && e !== document; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0 || e.hidden) return false; } return true; };
  const faded = el => { for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const s = getComputedStyle(e); if (+s.opacity < 1 || e.classList.contains('dimmed') || e.disabled || e.getAttribute('aria-disabled') === 'true') return true; } return false; };
  const fixedOf = el => { for (let e = el; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).position === 'fixed') return e; return null; };
  const sr = el => !!el.closest('.sr,.file9,svg,#boot,script,style,title');
  // what a scrolling box hides is not on screen: only the part inside it counts
  // every box that clips (a scrolling box, a clamp to two lines) hides what is outside it: only what shows counts
  const clipOf = el => { let b = { left: -1e9, right: 1e9, top: -1e9, bottom: 1e9 }; for (let e = el; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); if (s.overflowY !== 'visible' || s.overflowX !== 'visible') { const r = e.getBoundingClientRect(); b = { left: Math.max(b.left, r.left), right: Math.min(b.right, r.right), top: Math.max(b.top, r.top), bottom: Math.min(b.bottom, r.bottom) }; } } return b; };
  const clip = (r, b) => { const x = { left: Math.max(r.left, b.left), right: Math.min(r.right, b.right), top: Math.max(r.top, b.top), bottom: Math.min(r.bottom, b.bottom) }; return x.right - x.left > 1 && x.bottom - x.top > 1 ? x : null; };
  const texts = [];
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = tw.nextNode());) {
    if (!n.data.trim() || sr(n.parentElement) || !vis(n.parentElement)) continue;
    const r = document.createRange(); r.selectNodeContents(n); const whole = [...r.getClientRects()].filter(x => x.width > 0), box = clipOf(n.parentElement); const rects = [...r.getClientRects()].filter(x => x.width > 0 && x.height > 0).map(x => clip(x, box)).filter(Boolean);
    if (!rects.length) continue;
    texts.push({ n, el: n.parentElement, rects, whole, fixed: fixedOf(n.parentElement) });
  }
  for (const el of document.querySelectorAll('input:not([type=file]),textarea')) if (vis(el) && !sr(el)) { const q = el.getBoundingClientRect(), k = el.tagName === 'INPUT' ? Math.max(0, (q.height - parseFloat(getComputedStyle(el).fontSize) * 1.3) / 2) : 0; // a field's line of text, not its press area
    const r = clip({ left: q.left, right: q.right, top: q.top + k, bottom: q.bottom - k }, clipOf(el.parentElement)); if (r) texts.push({ n: el, el, rects: [r], fixed: fixedOf(el) }); }
  const label = t => (t.n.data || t.n.value || t.n.placeholder || t.el.getAttribute('aria-label') || '').trim().slice(0, 40);
  // a box with its own ground that lies on the other's words hides them
  const ground = el => { for (let e = el; e && e !== document.body; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c && !/rgba\(.*, 0(\.\d+)?\)|transparent/.test(c)) return e; } return null; };
  const hides = (a, b, x, y) => { const top = document.elementFromPoint(x, y); return [[a, b], [b, a]].some(([u, v]) => { const g = ground(u.el); return g && !g.contains(v.el) && g.contains(top); }); };
  // text over other text
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
    const a = texts[i], b = texts[j];
    if (a.el === b.el || a.el.contains(b.n) || b.el.contains(a.n)) continue;
    if (!!a.fixed !== !!b.fixed) continue; // a panel that stays put covers what scrolls under it
    let hit = false;
    for (const p of a.rects) for (const q of b.rects) { const w = Math.min(p.right, q.right) - Math.max(p.left, q.left), h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top); if (w > 2 && h > 3 && !hides(a, b, Math.max(p.left, q.left) + w / 2, Math.max(p.top, q.top) + h / 2)) hit = true; }
    if (hit) out.overlap.push(`"${label(a)}" and "${label(b)}"`);
  }
  // text over a strand or a message line of a drawing: points along each line, against each word's box
  out.ink = [];
  const inks = [...document.querySelectorAll('#team .tm-ink path.tm-s, #team .tm-ink path.tm-msg, #team .tm-ink path.tm-file, #threads path.f, #cv .sess svg path, #knots rect, #team .tm-ink .tm-blk')].filter(p => vis(p) && p.getTotalLength);
  // a word on a box with its own background (a header that stays put, a panel) covers the drawing under it: not counted
  const cover = el => { for (let e = el; e && e !== document.body; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return e; } return null; };
  const words = texts.filter(t => !t.el.closest('button.over') && t.el.tagName !== 'INPUT').map(t => ({ ...t, cv: cover(t.el) }));
  for (const p of inks) {
    const L = p.getTotalLength(), m = p.getScreenCTM(), cb = clipOf(p.closest('svg').parentElement); if (!m || !L) continue;
    for (let d = 0; d <= L; d += 4) {
      const q = p.getPointAtLength(d), x = m.a * q.x + m.c * q.y + m.e, y = m.b * q.x + m.d * q.y + m.f;
      if (x < cb.left || x > cb.right || y < cb.top || y > cb.bottom) continue; // scrolled out of its box: not on screen
      const t = words.find(w => (!w.cv || w.cv.contains(p)) && w.rects.some(r => x > r.left + 2 && x < r.right - 2 && y > r.top + 3 && y < r.bottom - 3));
      if (t) { out.ink.push(`"${label(t)}" and ${p.dataset.who || p.getAttribute('class') || 'a line'}`); break; }
    }
  }
  // text cut by its box or by the window
  for (const t of texts) {
    for (const r of t.rects) if (r.left < -1 || r.right > vw + 1) { out.cut.push(`"${label(t)}" runs outside the window`); break; }
    for (let e = t.el; e && e !== document.body; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (e.id === 'scroll' || e.id === 'side9' || e.id === 'side' || e.tagName === 'PRE' || e.classList.contains('lic9')) break;
      if ((s.overflowX !== 'visible' || s.textOverflow === 'ellipsis') && e.scrollWidth > e.clientWidth + 1 && e.tagName !== 'INPUT' && !(e.classList.contains('cut') && s.textOverflow === 'ellipsis') // a title cut with dots where its strand has no room, as agreed; it is whole on hover
        && (t.whole || t.rects).some(r => { const b = e.getBoundingClientRect(); return r.right > b.right + 1 || r.left < b.left - 1; })) { // the words themselves, not a press area made larger around them
         out.cut.push(`"${label(t)}" is cut by ${e.tagName.toLowerCase()}.${e.className}`); break; }
      if (s.position === 'absolute' || s.position === 'fixed') break;
    }
  }
  // contrast
  const rgba = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1]; };
  const lum = ([r, g, b]) => { const f = x => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  // the kit's choice of a few (K.one) draws the chosen one's ground on its mark, a sibling that slides under it: read that
  const bgOf = el => { const layers = []; for (let e = el; e; e = e.parentElement) { const mk = e.matches?.('.ko9>[role=radio][aria-checked=true]') ? e.parentElement.querySelector(':scope>.mk') : null; const c = rgba(getComputedStyle(mk || e).backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; } } let base = rgba(getComputedStyle(document.documentElement).backgroundColor); if (!base || base[3] === 0) base = matchMedia('(prefers-color-scheme: dark)').matches ? [16, 17, 19, 1] : [255, 255, 255, 1]; for (const c of layers.reverse()) base = [0, 1, 2].map(i => c[i] * c[3] + base[i] * (1 - c[3])).concat(1); return base; };
  const seen = new Set();
  for (const t of texts) {
    if (seen.has(t.el) || faded(t.el)) continue; seen.add(t.el);
    if (t.n.placeholder !== undefined && !t.n.value) continue;
    const s = getComputedStyle(t.el), fg = rgba(s.color), bg = bgOf(t.el);
    if (!fg) continue;
    const f = [0, 1, 2].map(i => fg[i] * fg[3] + bg[i] * (1 - fg[3]));
    const L1 = lum(f), L2 = lum(bg), ratio = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05);
    if (ratio < 4.5) out.contrast.push(`"${label(t)}" ${ratio.toFixed(2)}:1`);
  }
  return out;
})()
