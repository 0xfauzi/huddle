// The page's harness. It serves src/web/ with the stub daemon (stub.js) and drives the page in Chromium by real clicks,
// from the first screen on: a new person starts a team, a second person joins, both reach a live session; then every
// other screen and state on a full sample team. In every state it checks, at 1440, 720 and 400 wide, light and dark:
// no sideways scroll, no text over other text, no cut text, contrast of 4.5:1 or more unless deliberately faded, no
// CSP or page error, and no markup from a name or text that ran. A sweep presses every control of the main states
// and fails on one that does nothing. It also measures people's colours side by side in the team, in light and dark and
// for protan, deutan and tritan vision, and fails where two neighbours are close and share the same pattern.
//
//   NODE_PATH=$(npm root -g) node tests/web/run.js            all of it
//   NODE_PATH=$(npm root -g) node tests/web/run.js --quick    one width and theme, no sweep
//   SHOTS=dir ...                                             also save a picture of each state (DPR=2 for sharp ones)
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const stub = require('./stub');

const QUICK = process.argv.includes('--quick');
const ONLY = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7);
const SHOTS = process.env.SHOTS || '';
const WIDTHS = QUICK ? [1440] : [1440, 720, 400];
const THEMES = QUICK ? ['light'] : ['light', 'dark'];
const BASE = 47900 + Math.floor(Math.random() * 50) * 3;
const A = BASE, B = BASE + 1;
const fails = [];
let checks = 0;
const fail = (where, what) => { fails.push(`${where}: ${what}`); console.log(`  FAIL ${where}: ${what}`); };
// one fixed moment for the stub and the page: today at 14:20 on this computer's clock
const AT = (() => { const d = new Date(); d.setHours(14, 20, 0, 0); return d.getTime(); })();
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------------- in the page: what each check measures ---------------- */
function measure() {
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
    const r = document.createRange(); r.selectNodeContents(n); const box = clipOf(n.parentElement); const rects = [...r.getClientRects()].filter(x => x.width > 0 && x.height > 0).map(x => clip(x, box)).filter(Boolean);
    if (!rects.length) continue;
    texts.push({ n, el: n.parentElement, rects, fixed: fixedOf(n.parentElement) });
  }
  for (const el of document.querySelectorAll('input:not([type=file]),textarea')) if (vis(el) && !sr(el)) { const q = el.getBoundingClientRect(), k = el.tagName === 'INPUT' ? Math.max(0, (q.height - parseFloat(getComputedStyle(el).fontSize) * 1.3) / 2) : 0; // a field's line of text, not its press area
    const r = clip({ left: q.left, right: q.right, top: q.top + k, bottom: q.bottom - k }, clipOf(el.parentElement)); if (r) texts.push({ n: el, el, rects: [r], fixed: fixedOf(el) }); }
  const label = t => (t.n.data || t.n.value || t.n.placeholder || t.el.getAttribute('aria-label') || '').trim().slice(0, 40);
  // text over other text
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
    const a = texts[i], b = texts[j];
    if (a.el === b.el || a.el.contains(b.n) || b.el.contains(a.n)) continue;
    if (!!a.fixed !== !!b.fixed) continue; // a panel that stays put covers what scrolls under it
    let hit = false;
    for (const p of a.rects) for (const q of b.rects) { const w = Math.min(p.right, q.right) - Math.max(p.left, q.left), h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top); if (w > 2 && h > 3) hit = true; }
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
        && t.rects.some(r => { const b = e.getBoundingClientRect(); return r.right > b.right + 1 || r.left < b.left - 1; })) { // the words themselves, not a press area made larger around them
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
}

/* ---------------- colours side by side in the team ---------------- */
const PAL = { light: ['#2350ff', '#ff5a1f', '#00a878', '#8a35f0', '#e0308a', '#0a8fb8', '#b07d00', '#5f7d14'], dark: ['#6d8dff', '#ff7a47', '#2cc896', '#b68cff', '#ff77b7', '#41c3ea', '#e6b43a', '#9fc24a'] };
// Machado, Oliveira and Fernandes 2009, severity 1
const CVD = { none: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], protan: [[.152286, 1.052583, -.204868], [.114503, .786281, .099216], [-.003882, -.048116, 1.051998]], deutan: [[.367322, .860646, -.227968], [.280085, .672501, .047413], [-.01182, .04294, .968881]], tritan: [[1.255528, -.076749, -.178779], [-.078411, .930809, .147602], [.004733, .691367, .3039]] };
const lin = x => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; };
const oklab = ([r, g, b]) => { const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b); return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s]; };
const parseRgb = c => { const m = c.match(/\d+(\.\d+)?/g).map(Number); return m.slice(0, 3).map(lin); };
const cvd = (k, v) => CVD[k].map(row => Math.max(0, Math.min(1, row[0] * v[0] + row[1] * v[1] + row[2] * v[2])));
const dist = (a, b, kinds = Object.keys(CVD)) => { let m = 1e9; for (const k of kinds) { const p = oklab(cvd(k, a)), q = oklab(cvd(k, b)); m = Math.min(m, 100 * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])); } return m; };
// as most people see: the first eight colours are the agreed ones and stand well apart; a team of twenty or fifty cannot
// give every pair of rows that, so there the bar is lower, and the name at every strand says whose it is
const NEAR = 10, FEW = 5;
async function colours(page, where) {
  const per = {};
  for (const theme of ['light', 'dark']) {
    await setTheme(page, theme);
    const got = await page.evaluate(() => { const o = {}; for (const p of document.querySelectorAll('#team .tm-ink path.tm-s[data-who]')) { const n = p.dataset.who; if (o[n]) continue; const s = getComputedStyle(p); o[n] = { c: s.fill, d: p.dataset.pat || '', dotted: s.strokeDasharray !== 'none' && s.strokeLinecap === 'round' && parseFloat(s.strokeDasharray) < 3 * parseFloat(s.strokeWidth) }; } const order = [...document.querySelectorAll('#team .tm-r')].map(l => ({ t: l.getBoundingClientRect().top, n: l.dataset.who })).sort((a, b) => a.t - b.t).map(x => x.n); return { o, order }; });
    per[theme] = got;
  }
  const order = per.light.order; let worst = 1e9, blind = 1e9, pairs = 0;
  for (let i = 1; i < order.length; i++) {
    const a = order[i - 1], b = order[i];
    for (const theme of ['light', 'dark']) {
      const x = per[theme].o[a], y = per[theme].o[b];
      if (!x || !y) continue;
      const d = dist(parseRgb(x.c), parseRgb(y.c), ['none']); pairs++; worst = Math.min(worst, d); blind = Math.min(blind, dist(parseRgb(x.c), parseRgb(y.c)));
      checks++;
      checks++; if (x.dotted) fail(where, `${a}'s strand is drawn dotted, which means waiting`);
      const near = order.length > 8 ? FEW : NEAR; if (d < near && x.d === y.d) fail(where, `${a} and ${b} side by side are ${d.toFixed(1)} apart in ${theme} (under ${near}) and share one pattern`);
    }
  }
  console.log(`  colours: ${order.length} people, ${pairs} neighbour pairs, closest ${worst.toFixed(1)}, with colour blindness ${blind.toFixed(1)} (every strand has its name at its row)`);
  await setTheme(page, 'light');
}

/* ---------------- the browser ---------------- */
let browser;
async function open(port, w = 1440) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: +(process.env.DPR || 1), permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript(() => {
    window.__csp = []; document.addEventListener('securitypolicyviolation', e => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
    window.__fetches = 0; const f = window.fetch; window.fetch = (...a) => { window.__fetches++; return f.apply(window, a); };
    window.__muts = 0; new MutationObserver(m => { window.__muts += m.length; }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(AT);
  page.__errs = [];
  page.on('pageerror', e => page.__errs.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/status of 403|status of 503|Failed to load resource|ERR_CONNECTION/.test(m.text())) page.__errs.push(`console: ${m.text()}`); });
  await page.goto(`http://127.0.0.1:${port}/open`);
  await page.waitForFunction(() => document.fonts.status === 'loaded');
  await sleep(700);
  return page;
}
async function setTheme(page, t) {
  await page.emulateMedia({ colorScheme: t });
  await page.evaluate(t => { document.documentElement.dataset.theme = t; }, t);
  await sleep(120);
}
async function audit(page, name) {
  if (ONLY && !name.includes(ONLY)) return;
  const size = page.viewportSize();
  for (const w of WIDTHS) for (const t of THEMES) {
    await page.setViewportSize({ width: w, height: 900 }); await setTheme(page, t); await sleep(w === size.width ? 150 : 450);
    const m = await page.evaluate(measure); const where = `${name} ${w} ${t}`; checks += 7;
    if (m.scroll) fail(where, `sideways scroll: ${m.scroll}`);
    for (const x of [...new Set(m.overlap)].slice(0, 4)) fail(where, `text over text: ${x}`);
    for (const x of [...new Set(m.cut)].slice(0, 4)) fail(where, `cut text: ${x}`);
    for (const x of [...new Set(m.ink)].slice(0, 4)) fail(where, `text over a strand: ${x}`);
    for (const x of [...new Set(m.contrast)].slice(0, 4)) fail(where, `contrast under 4.5: ${x}`);
    if (m.ran) fail(where, 'markup in a name or text ran');
    for (const x of m.foreign) fail(where, `markup from data became an element: ${x}`);
    for (const x of m.csp) fail(where, `CSP: ${x}`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-${w}-${t}.png`.replace(/[^\w.-]+/g, '-')), fullPage: true });
  }
  for (const e of page.__errs.splice(0)) fail(name, e);
  await page.setViewportSize(size); await setTheme(page, 'light'); await sleep(300);
}
// Press each control in turn, starting each time from the same state, and fail on one that changes nothing:
// no change to the page, no request, no announcement.
async function sweep(page, name, restore, skip = []) {
  if (QUICK || (ONLY && !name.includes(ONLY))) return;
  const list = await controls(page);
  let n = 0;
  for (const c of list) {
    if (skip.some(s => c.label.includes(s))) continue;
    if (LAST && LAST[0] !== 'pair') await world(...LAST);
    await restore();
    const now = await controls(page); const it = now.find(x => x.key === c.key);
    if (!it) continue;
    await page.evaluate(() => { window.__muts = 0; window.__fetches = 0; });
    const el = page.locator('[data-sweep]').nth(it.i);
    try { await el.click({ timeout: 2000 }); } catch (e) { fail(name, `cannot press "${c.label}": ${e.message.split('\n')[0]}`); continue; }
    await sleep(350);
    const did = await page.evaluate(() => window.__muts + window.__fetches);
    n++; checks++;
    if (!did) fail(name, `"${c.label}" does nothing`);
  }
  if (LAST && LAST[0] !== 'pair') await world(...LAST);
  await restore();
  console.log(`  swept ${n} controls in ${name}`);
  for (const e of page.__errs.splice(0)) fail(name, e);
}
async function controls(page) {
  return page.evaluate(() => {
    document.querySelectorAll('[data-sweep]').forEach(e => e.removeAttribute('data-sweep'));
    const out = []; let i = 0;
    for (const e of document.querySelectorAll('button,a,[role=radio],label[for],input[type=number]')) {
      const r = e.getBoundingClientRect(); if (!r.width || e.disabled || e.closest('[hidden],.sr') || getComputedStyle(e).visibility === 'hidden') continue;
      if (e.closest('#zoom')) continue;
      e.setAttribute('data-sweep', ''); const label = (e.getAttribute('aria-label') || e.textContent || e.htmlFor || '').trim().slice(0, 50);
      out.push({ i: i++, label, key: label + '|' + (e.closest('[id]')?.id || '') });
    }
    return out;
  });
}

/* ---------------- steps by real clicks ---------------- */
const press = async (page, text, o = {}) => { const all = page.getByRole(o.role || 'button', { name: text, exact: !!o.exact }), l = o.last ? all.last() : all.first(); try { await l.waitFor({ timeout: o.timeout || 5000 }); } catch (e) { if (process.env.DEBUG) await page.screenshot({ path: path.join(process.env.DEBUG, 'missing.png'), fullPage: true }); throw e; } await l.click(); await sleep(o.wait ?? 450); };
const type = async (page, label, text) => { const l = page.getByLabel(label, { exact: true }).first(); await l.fill(text); await sleep(200); };
// The window Huddle opens for a code: the harness types the code the page shows into it.
async function windowCode(page) {
  const code = (await page.locator('.wc strong').first().textContent({ timeout: 5000 })).trim();
  const r = await (await fetch(`http://127.0.0.1:${A}/__confirm`, { method: 'POST', body: JSON.stringify({ code }) })).json();
  if (!r.ok) throw new Error('the stub did not know the code ' + code);
  await sleep(1400);
}
let LAST = null; // the world as last set: a sweep puts it back before each press, so what one press changed never hides another
const world = (scenario, o = {}) => (LAST = [scenario, o], fetch(`http://127.0.0.1:${A}/__world`, { method: 'POST', body: JSON.stringify({ scenario, ports: [A, B], at: AT, ...o }) }));
const expectText = async (page, text, where) => { checks++; try { await page.getByText(text, { exact: false }).filter({ visible: true }).first().waitFor({ timeout: 6000 }); } catch (e) { fail(where, `expected to see "${text}"`); } };

/* the Team drawing: what it must never do, whatever the data */
async function drawing(page, where) {
  const d = await page.evaluate(() => {
    const out = { notch: 0, black: 0, held: 0, last: false, lab: [] };
    for (const p of document.querySelectorAll('#team .tm-ink path.tm-s')) { const a = (p.getAttribute('d').match(/A/g) || []).length; if (a > 1) out.notch++; }
    out.black = document.querySelectorAll('#team .tm-blk').length;
    // what waits for you, as the page says it at the top right: each block, and "One more waits" for the rest
    const more = (document.querySelector('.tm-waits')?.textContent.match(/(One|Two|Three|Four|Five|Six|\d+) more/) || [])[1];
    out.held = [...document.querySelectorAll('.tm-waits .k')].length + (more ? ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'].indexOf(more) > 0 ? ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'].indexOf(more) : +more : 0);
    const days = [...document.querySelectorAll('#team .tm-axis .tm-t')].map(e => e.textContent);
    // the days before today are named by their first day and their Mondays, as agreed
    out.last = !document.querySelector('#team .tm-gap') || days.some(t => /^\d+ [A-Z][a-z]+$/.test(t)) && days.some(t => /^\d+$/.test(t));
    out.lab = days;
    return out;
  });
  checks += 3;
  if (d.notch) fail(where, `${d.notch} strands end round where they meet now`);
  if (d.black > d.held) fail(where, `${d.black - d.held} black marks more than what waits for you`);
  if (!d.last) fail(where, `the days before today are not named (axis: ${d.lab.join(', ')})`);
}
/* the relay question: the choice and Start show without scrolling at 1440 by 900 */
async function relayFold(page, where) {
  const vp = page.viewportSize(); await page.setViewportSize({ width: 1440, height: 900 }); await sleep(400);
  const r = await page.evaluate(() => { const b = [...document.querySelectorAll('#p9 button')].find(x => /^Start /.test(x.textContent)); const t = document.querySelector('.rl9t'); const s = document.querySelector('#sdraw svg path'); return { start: b ? b.getBoundingClientRect().bottom : null, team: t ? t.getBoundingClientRect().bottom : null, line: s ? s.getBoundingClientRect().top : null }; });
  checks += 2;
  if (r.start == null || r.start > 900) fail(where, `Start is not in the first screen at 1440x900 (bottom ${r.start})`);
  if (r.team != null && r.line != null && r.team > r.line - 4) fail(where, 'the team name touches its strand');
  await page.setViewportSize(vp); await sleep(300);
}

async function story() {
  console.log('A new person starts a team, a second person joins, both reach a live session');
  await world('pair');
  const ana = await open(A);
  await expectText(ana, 'Work with someone in Claude Code.', 'start');
  await audit(ana, 'start-first');
  await sweep(ana, 'start-first', async () => { await ana.reload(); await sleep(900); });
  await type(ana, 'Your name', 'ana');
  await press(ana, 'Start a session');
  await press(ana, 'Start a team without a session');
  await expectText(ana, 'Name the team.', 'start-name');
  await type(ana, 'Team name', 'acme');
  await audit(ana, 'start-name');
  await press(ana, 'Next');
  await expectText(ana, 'How acme connects.', 'relay-ask');
  await audit(ana, 'relay-ask');
  await press(ana, /^Our own server/);
  await type(ana, 'The relay\u2019s address', 'fail.example.org');
  await press(ana, 'Test it');
  await expectText(ana, 'did not answer', 'relay-bad');
  await audit(ana, 'relay-bad');
  await type(ana, 'The relay\u2019s address', 'relay.acme.dev');
  await press(ana, 'Test it');
  await expectText(ana, 'Reached relay.acme.dev', 'relay-ok');
  await audit(ana, 'relay-ok');
  await relayFold(ana, 'relay-ok');
  await press(ana, /^One of our computers/);
  await audit(ana, 'relay-pc');
  await press(ana, /^None yet/);
  await audit(ana, 'relay-none');
  await relayFold(ana, 'relay-none');
  await press(ana, 'Start acme', { wait: 300 });
  await expectText(ana, 'Huddle is starting again.', 'start-restart');
  await audit(ana, 'start-restart');
  await expectText(ana, 'acme has started.', 'start-done');
  await sleep(800);
  await audit(ana, 'start-done');
  await press(ana, /^Connect (all|both|Claude|Codex)/);
  await audit(ana, 'start-agents-code');
  await windowCode(ana);
  await expectText(ana, 'connected', 'start-agents-done');
  await audit(ana, 'start-agents-done');
  const link = (await ana.locator('#p9').textContent()).match(/hd1-[0-9a-f]+/)?.[0];
  checks++; if (!link) { fail('start-agents-done', 'the team link is not on the page'); return; }

  const ben = await open(B);
  await press(ben, 'Open an invitation');
  await expectText(ben, 'Open an invitation.', 'join-paste');
  await type(ben, 'Your name', 'ben');
  await type(ben, 'Invitation, team link or four words', 'hd1-nothing');
  await press(ben, 'Read it');
  await expectText(ben, 'That is not a team link or four words.', 'join-not-link');
  await audit(ben, 'join-not-link');
  await type(ben, 'Invitation, team link or four words', link); // a long paste is read without pressing anything
  await expectText(ben, 'The link is for acme.', 'join-read');
  await audit(ben, 'join-read');
  await press(ben, /^Join acme as/, { wait: 300 });
  await expectText(ben, 'You are in acme.', 'join-joined');
  await sleep(800);
  await audit(ben, 'join-joined');
  await press(ben, /^Compare words with/);
  await expectText(ben, 'They all match', 'join-compare');
  await audit(ben, 'join-compare');
  await press(ben, 'They all match');
  await windowCode(ben);
  await press(ben, 'Open the team', { exact: true });
  await expectText(ben, 'ana', 'ben-team');
  await audit(ben, 'ben-team');

  // ana makes a project, adds ben, compares words, gives ben the right to watch, starts a session live
  await press(ana, 'Open the team', { exact: true }).catch(async () => { await ana.click('[data-z=team]'); await sleep(600); });
  await expectText(ana, 'ben', 'ana-team');
  await audit(ana, 'ana-team');
  await ana.click('[data-z=project]'); await sleep(900);
  await expectText(ana, 'You are in no project yet.', 'ana-no-project');
  await audit(ana, 'ana-no-project');
  await press(ana, 'Make a project');
  await type(ana, 'Project name', 'web');
  // "Make a project of acme/web" comes with acme/web chosen
  await ana.locator('.rp9-r[aria-pressed=true]', { hasText: 'acme/web' }).first().waitFor({ timeout: 3000 });
  await audit(ana, 'project-make');
  await press(ana, 'Make web', { wait: 1500 });
  await expectText(ana, 'Before an agent acts', 'project-panel');
  await audit(ana, 'project-panel-new');
  await press(ana, /^ben, not in /);
  await windowCode(ana);
  await ana.click('[data-z=team]'); await sleep(700);
  await ana.locator('#team .tm-r .nm', { hasText: 'ben' }).click(); await sleep(700);
  await press(ana, 'Compare words');
  await press(ana, 'They all match');
  await windowCode(ana);
  await expectText(ana, 'Words compared', 'ana-compared');
  await audit(ana, 'team-compared');
  await ana.locator('#team .tm-r .nm', { hasText: 'ben' }).click(); await sleep(700);
  await press(ana, 'Give ben more', { role: 'button' });
  await audit(ana, 'team-give');
  await press(ana, 'Give', { exact: true });
  await windowCode(ana);
  await expectText(ana, 'Given', 'team-given');
  await ana.click('[data-z=project]'); await sleep(900);
  await press(ana, 'Start a session');
  await press(ana, 'Start it');
  await audit(ana, 'new-session-code');
  await windowCode(ana);
  await sleep(1200);
  await expectText(ana, 'web-s', 'ana-live');
  await ben.click('[data-z=project]'); await sleep(1500);
  await audit(ben, 'ben-project');
  const joinBtn = ben.getByRole('button', { name: /^Join/ }).first();
  checks++;
  if (await joinBtn.count()) { await joinBtn.click(); await sleep(1500); } else fail('ben-project', 'no way to join ana\u2019s live session');
  const w = await (await fetch(`http://127.0.0.1:${A}/__world`)).json();
  const s = w.sessions.find(x => x.person === 'ana' && x.live);
  checks++;
  if (!s) fail('live', 'ana\u2019s session is not live');
  else if (!s.guests.some(g => (g.name || g) === 'ben')) fail('live', 'ben did not reach ana\u2019s live session');
  else console.log(`  ana and ben are both in ${s.label}`);
  await audit(ben, 'ben-live');
  await audit(ana, 'ana-live');
  await ana.context().close(); await ben.context().close();
}

async function team() {
  console.log('A full team: the day, requests, the project, a new session, the week');
  await world('team');
  const al = await open(A);
  await audit(al, 'day');
  await press(al, /^Give it to /);
  await expectText(al, 'asks for your approval', 'day-approval');
  await press(al, 'Refuse');
  await al.getByLabel(/^Why, for/).fill('Use cargo clean.');
  await audit(al, 'day-refuse');
  await al.locator('.row9 .k', { hasText: 'Refuse' }).click(); await sleep(500);
  await expectText(al, 'Refused.', 'day-refused');
  await press(al, 'acme/payments-docs', { role: 'button' }).catch(() => press(al, /The project payments-api/));
  await expectText(al, 'Before an agent acts', 'project-panel');
  await audit(al, 'project-panel');
  await sweep(al, 'project-panel', async () => { await al.reload(); await sleep(1000); await press(al, /The project payments-api/, { wait: 700 }); }, ['Close']);
  await al.reload(); await sleep(1000);
  await press(al, /The project payments-api/, { wait: 700 });
  await press(al, /^carol, in /);
  await audit(al, 'project-person');
  await press(al, /^What waits: changes and commands/);
  await press(al, 'every tool call');
  await expectText(al, 'every tool call', 'gate-stricter');
  await press(al, 'Turn them off here');
  await audit(al, 'gate-off-code');
  await press(al, 'End this project', { exact: true });
  await expectText(al, 'Nothing is deleted from anyone', 'project-end-sure');
  await audit(al, 'project-end-sure');
  await al.reload(); await sleep(1000);
  await press(al, '~/code/payments', { role: 'button' });
  await expectText(al, 'Folders your sessions ran in', 'folders');
  await audit(al, 'new-session-folders');
  await sweep(al, 'new-session-folders', async () => { await al.reload(); await sleep(1000); await press(al, '~/code/payments', { wait: 600 }); });
  await al.reload(); await sleep(1000);
  await press(al, '~/code/payments', { role: 'button' });
  await al.getByLabel('Another folder, as its full path').fill('~/code/web');
  await press(al, 'Check it');
  await expectText(al, '~/code/web holds acme/web', 'folder-typed'); // what Check it found there (folder.rs)
  await audit(al, 'new-session-typed');
  await press(al, 'Start in ~/code/web');
  await expectText(al, 'in ~/code/web', 'folder-chosen');
  await expectText(al, 'Before today', 'week');
  await audit(al, 'week');
  await sweep(al, 'day', async () => { await al.reload(); await sleep(1100); }, ['Close']);
  await al.context().close();
}

async function teamScreens() {
  console.log('The team: tree, people, compare, give, invite, remove');
  await world('team');
  const al = await open(A);
  await al.click('[data-z=team]'); await sleep(900);
  await audit(al, 'team');
  await colours(al, 'team');
  await drawing(al, 'team');
  await sweep(al, 'team', async () => { await al.reload(); await sleep(900); await al.click('[data-z=team]'); await sleep(800); }, []);
  const toTeam = async () => { await al.reload(); await sleep(900); await al.click('[data-z=team]'); await sleep(800); };
  await toTeam();
  await al.locator('#team .tm-r .nm', { hasText: 'bob' }).click(); await sleep(800);
  await audit(al, 'team-person');
  await sweep(al, 'team-person', async () => { await toTeam(); await al.locator('#team .tm-r .nm', { hasText: 'bob' }).click(); await sleep(800); }, ['Close']);
  await toTeam();
  await al.locator('#team .tm-r .nm', { hasText: 'bob' }).click(); await sleep(800);
  await press(al, 'Take bob-studio out');
  await audit(al, 'team-remove-machine');
  await press(al, 'Take bob-studio out', { exact: true });
  await audit(al, 'team-remove-machine-code');
  await windowCode(al);
  await press(al, 'Compare again').catch(() => {});
  await toTeam();
  await press(al, 'Compare words');
  await audit(al, 'team-compare');
  await press(al, 'They do not');
  await audit(al, 'team-compare-no');
  await world('team', { noWindow: true });
  await toTeam();
  await audit(al, 'team-no-window');
  await press(al, 'Compare words');
  // said where the step is, as agreed: why nothing can be recorded, and that pressing it tries the window again
  await expectText(al, 'Huddle cannot open its window on this computer', 'team-no-window');
  await expectText(al, 'press They all match again', 'team-no-window-again');
  await press(al, 'They all match');
  checks++; if (await al.getByText('Compared.', { exact: true }).count()) fail('team-no-window', 'the words count as compared though the window never opened');
  await audit(al, 'team-no-window-compare');
  await world('team');
  await toTeam();
  await press(al, 'Invite someone');
  await press(al, 'Make four words');
  await press(al, 'Make a new link', { role: 'button' });
  await audit(al, 'team-invite');
  await press(al, 'Make the words');
  await audit(al, 'team-invite-me-code');
  await windowCode(al);
  await expectText(al, 'maple-river-cloud-seven', 'team-invite-me');
  await audit(al, 'team-invite-me');
  await toTeam();
  await al.locator('#team .tm-r .nm', { hasText: 'eli' }).click(); await sleep(800);
  await press(al, 'Take eli out of acme', { role: 'button' });
  await audit(al, 'team-remove-sure');
  await press(al, 'Take eli out', { exact: true });
  await audit(al, 'team-remove-code');
  await windowCode(al);
  await toTeam();
  await expectText(al, 'Taken out', 'team-removed');
  await audit(al, 'team-removed');
  await al.context().close();
  console.log('A big team');
  for (const sc of ['big', 'huge']) {
    await world(sc);
    const big = await open(A);
    await big.click('[data-z=team]'); await sleep(1200);
    await audit(big, 'team-' + sc);
    await colours(big, 'team-' + sc);
    await drawing(big, 'team-' + sc);
    await big.context().close();
  }
  console.log('The first day alone');
  await world('alone');
  const one = await open(A);
  await one.click('[data-z=team]').catch(() => {}); await sleep(1000);
  await expectText(one, 'Only you are in acme.', 'team-alone');
  await expectText(one, 'Invite someone', 'team-alone-invite');
  await expectText(one, 'Connect your agents', 'team-alone-agents');
  await audit(one, 'team-alone');
  await sweep(one, 'team-alone', async () => { await one.reload(); await sleep(900); await one.click('[data-z=team]').catch(() => {}); await sleep(800); });
  await one.context().close();
  console.log('Before the team chose a relay');
  await world('team', { relay: { kind: 'unset' } });
  const un = await open(A);
  await un.click('[data-z=team]'); await sleep(700); await press(un, 'This computer', { wait: 900 });
  await press(un, /^Network, storage/);
  await expectText(un, 'acme has no relay yet', 'relay-unset');
  await audit(un, 'computer-relay-unset');
  await press(un, /^Our own server/);
  await audit(un, 'computer-relay-change');
  await un.context().close();
}

async function computerScreens() {
  console.log('This computer');
  await world('team', { health: 'problems' });
  const al = await open(A);
  const go = async () => { await al.reload(); await sleep(900); await al.click('[data-z=team]'); await sleep(700); await press(al, 'This computer', { wait: 900 }); };
  await go();
  await expectText(al, 'Agents on this computer', 'computer');
  await audit(al, 'computer');
  await sweep(al, 'computer', go, ['Take Huddle off', 'Leave acme']);
  await go();
  await press(al, 'Connect Gemini CLI');
  await audit(al, 'computer-connect');
  await windowCode(al);
  await press(al, 'Put them back');
  await windowCode(al);
  await press(al, 'delivered', { role: 'radio' });
  await audit(al, 'computer-setting-code');
  await windowCode(al);
  await expectText(al, 'Saved.', 'computer-saved');
  await press(al, 'Change', { exact: true });
  await audit(al, 'computer-folders');
  await al.getByLabel('A folder\u2019s full path').fill('~/secret');
  await press(al, 'Keep it off');
  await expectText(al, 'stay off the network', 'computer-folder-off');
  await press(al, 'See every check');
  await audit(al, 'computer-checks');
  await press(al, /^Network, storage/);
  await press(al, 'Read the licence');
  await audit(al, 'computer-more');
  await press(al, 'Delete them now');
  await press(al, 'Delete them', { exact: true });
  await expectText(al, 'Deleted what was kept.', 'history-cleared');
  await go();
  await press(al, 'The record of approvals');
  await expectText(al, 'made wait for an approver', 'record');
  await audit(al, 'computer-record');
  // how far back it shows: a record older than two days (a record begun today offers no choice)
  // the spans stand open beside Showing (K.one): today and yesterday is the one in force, this week is pressed
  checks++; if (!(await al.getByRole('radio', { name: 'today and yesterday', exact: true }).getAttribute('aria-checked', { timeout: 5000 }).catch(() => null) === 'true')) fail('record', 'today and yesterday is not the span shown');
  await press(al, 'this week', { exact: true, wait: 900, role: 'radio' });
  checks++; if (!(await al.getByRole('radio', { name: 'this week', exact: true }).getAttribute('aria-checked', { timeout: 5000 }).catch(() => null) === 'true')) fail('record-this-week', 'this week is not the span shown');
  await press(al, 'Check a copy someone sent you');
  const tmp = path.join(require('os').tmpdir(), 'huddle-record-check.json'); fs.writeFileSync(tmp, '{"a":1}');
  await al.locator('#rec9f').setInputFiles(tmp); await sleep(700);
  await expectText(al, 'That file is not a record of approvals.', 'record-check');
  await audit(al, 'computer-record-check');
  await go();
  await press(al, 'Leave acme');
  await audit(al, 'computer-leave-sure');
  await press(al, 'Leave acme', { exact: true, last: true, wait: 300 });
  await expectText(al, 'You left acme.', 'left');
  await audit(al, 'start-left');
  await al.context().close();
  await world('team');
  const al2 = await open(A);
  await al2.click('[data-z=team]'); await sleep(700); await press(al2, 'This computer', { wait: 900 });
  await press(al2, 'Take Huddle off this computer');
  await press(al2, 'Take Huddle off', { exact: true, last: true });
  await expectText(al2, 'Huddle is off this computer.', 'uninstalled');
  await audit(al2, 'computer-off');
  await al2.context().close();
}

async function stopped() {
  console.log('Huddle stops and comes back');
  await world('team');
  const al = await open(A);
  await fetch(`http://127.0.0.1:${A}/__stop`, { method: 'POST', body: '{}' });
  await expectText(al, 'Looking for it every few seconds.', 'stopped');
  await sleep(500);
  await audit(al, 'stopped');
  await fetch(`http://127.0.0.1:${A}/__start`, { method: 'POST', body: '{}' });
  await press(al, 'Try now', { wait: 800 });
  await expectText(al, 'Huddle is back.', 'back');
  await sleep(2200);
  await audit(al, 'back');
  // nothing moves while idle
  const a = await al.screenshot(); await sleep(1500); const b = await al.screenshot();
  checks++; if (!a.equals(b)) fail('idle', 'the page changed while nothing happened');
  await al.context().close();
}

(async () => {
  stub.scenario('pair', [A, B]);
  const servers = [stub.serve(A), stub.serve(B)];
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  browser = await chromium.launch();
  const t0 = Date.now();
  const PART = (process.argv.find(a => a.startsWith('--part=')) || '').slice(7);
  for (const part of [story, team, teamScreens, computerScreens, stopped].filter(f => !PART || PART.split(',').includes(f.name))) {
    try { await part(); } catch (e) { fail(part.name, `stopped: ${e.message.split("\n").slice(0,3).join(" ")} ${(e.stack||"").split("\n").find(l=>l.includes("run.js:"))}`); }
  }
  await browser.close(); servers.forEach(s => s.close());
  console.log(`\n${checks} checks in ${Math.round((Date.now() - t0) / 1000)} s, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})();
