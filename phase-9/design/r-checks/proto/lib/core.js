'use strict';
/* The few helpers of page.js (HUD.core) that draw.js, clock.js and this design use, copied as they are in
   src/web/page.js, so the design's code moves over unchanged. Only the prototype's own clock (a fixed "now") and its
   say() differ. */
window.HUD = { screens: {}, state: { window: { ok: true } } };
{
const $ = (s, r = document) => r.querySelector(s), NS = 'http://www.w3.org/2000/svg';
const h = (t, o = {}, ...k) => { const e = document.createElement(t); for (const [a, v] of Object.entries(o)) { if (v == null || v === false) continue; if (a === 'on') e.onclick = v; else if (a === 'cls') e.className = v; else if (/^on/i.test(a) || a === 'style') throw new Error('no ' + a); else e.setAttribute(a, v) } e.append(...k.flat(9).filter(x => x != null && x !== false).map(x => typeof x === 'number' ? String(x) : x)); return e };
const sv = (t, o) => { const e = document.createElementNS(NS, t); for (const [a, v] of Object.entries(o)) a === 'style' ? e.style.cssText = v : e.setAttribute(a, v); return e };
const two = n => String(n).padStart(2, '0'), hm = ms => { const d = new Date(ms); return two(d.getHours()) + ':' + two(d.getMinutes()) };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const list = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a.at(-1) : a[0] || '';
const still = matchMedia('(prefers-reduced-motion:reduce)');
const say = t => { const e = $('#tell'); if (!e) return; e.textContent = ''; requestAnimationFrame(() => e.textContent = String(t)) };
const play = (e, k, o) => still.matches || !e ? null : e.animate(k, { easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards', ...o });
const CODES = new Map();
HUD.core = { $, h, sv, say, hm, two, plural, list, still, play, CODES, col: () => 'var(--p0)', me: () => 'alice', redraw: () => HUD.redraw && HUD.redraw(), showCode: (k, c, s) => { CODES.set(k, { code: c, said: s }); HUD.redraw && HUD.redraw() } };
}
