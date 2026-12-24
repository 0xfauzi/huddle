'use strict';
/* This computer, drawn as the way its work goes: the agents' fibres knot at Huddle, one strand in your colour leaves
   this computer, and teammates' computers branch off it, directly before the relay ring and through it after. All well,
   that line is the screen. Something broken is a black cut at the place where work stops, with what it means and the
   one press that mends it in a block that hangs from that place. Every setting and every check belongs to one place on
   the line: pressing the place opens it under the line, on the same hair. */
{
const C = HUD.core, D = HUD.draw, K = HUD.clock, WAY = HUD.way, { h, sv } = C;
const CK = {}; HUD.ck = CK;
let data = null, way = null, ui = {}, opts = {};
const fresh = () => ({ open: null, code: null, saved: null, done: null, checking: false, copied: null, raw: false, sure: null, relayEdit: null, folders: false, folderPick: null,
  connecting: null, peer: null, restarting: false, preview: null, more: false, anim: {}, fold: true });
CK.reset = o => { ui = Object.assign(fresh(), o || {}) };
CK.ui = () => ui;
CK.render = (d, o = {}) => { data = d; opts = o; D.TEAM = d.state.colours; D.LOOK = {}; CK.draw(); if (o.after) requestAnimationFrame(o.after) };
const redraw = () => CK.draw();
const set = (k, v) => { ui[k] = v; redraw() };

/* ---------- measuring words before they are placed ---------- */
const cv = document.createElement('canvas').getContext('2d');
const tw = (t, f = '400 15px Host') => { cv.font = f; return cv.measureText(t).width };
const B17 = '600 17px Host', R15 = '400 15px Host', R14 = '400 14px Host', M13 = '400 13px Spline';

/* ---------- geometry ---------- */
const bez = (x1, y1, x2, y2, f) => { const dx = (x2 - x1) * f; return [[x1, y1], [x1 + dx, y1], [x2 - dx, y2], [x2, y2]] };
const at = (P, t) => { const u = 1 - t; return [0, 1].map(i => u * u * u * P[0][i] + 3 * u * u * t * P[1][i] + 3 * u * t * t * P[2][i] + t * t * t * P[3][i]) };
const split = (P, t) => { const L = (a, b) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const a = L(P[0], P[1]), b = L(P[1], P[2]), c = L(P[2], P[3]), ab = L(a, b), bc = L(b, c), m = L(ab, bc); return [[P[0], a, ab, m], [m, bc, c, P[3]]] };
const pd = P => `M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}C${P.slice(1).map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ')}`;
const tAtX = (P, x) => { let a = 0, b = 1; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (at(P, m)[0] < x) a = m; else b = m } return (a + b) / 2 };
const ME = 'var(--p0)', HAIR = 'var(--life)';
const cut = (x, y, o = {}) => sv('rect', { x: x - 2, y: y - 11, width: 4, height: 22, rx: 2, class: 'ck-cut' + (o.fade ? ' ck-fadeout' : '') });

/* ---------- the screen ---------- */
CK.draw = () => {
  if (!data) return;
  way = WAY.read(data);
  const root = C.$('#p9'), Wd = Math.max(300, C.$('#scroll').clientWidth - (C.$('#scroll').clientWidth <= 480 ? 32 : 56)), narrow = Wd < 820;
  const sec = h('section', { id: 'ck', cls: narrow ? 'nar' : 'wide' });
  const M = data.M;
  sec.append(h('h1', { cls: 'lede c ck-h' }, M.machine));
  const lead = h('p', { cls: 'lead9 ck-lead' }, `This computer, a Mac, in acme as alice. Key `, h('span', { cls: 'mono' }, M.key), '.');
  if (ui.restarting) { sec.append(lead, restarting(Wd, narrow)); D.mount(sec); return }
  sec.append(h('div', { cls: 'ck-hd' }, lead, h('div', { cls: 'ck-top', role: 'group', 'aria-label': 'Huddle\u2019s checks' }, statusLine())));
  const box = narrow ? rail(Wd) : wide(Wd);
  sec.append(box);
  D.mount(sec);
  after(box, Wd, narrow);
};

/* the one line above the drawing: when Huddle last checked, and the two things a person or a helper does with that */
function statusLine() {
  const at = C.hm(data.Doc.at), n = way.breaks.filter(b => b.key !== ui.done).length;
  const words = ui.checking ? h('span', { role: 'status' }, 'Checking the agents, Huddle, the relay and ' + way.rows.length + ' computers\u2026')
    : h('span', {}, `Checked ${at}.`, n ? ' ' : '', n ? h('b', {}, n === 1 ? 'One thing waits for you, under the line.' : `${n} things wait for you, under the line.`) : '');
  const copy = ui.copied === 'report' ? h('span', { cls: 'did9 ck-copied', role: 'status' }, 'Copied. Paste it to whoever helps you.') : D.lnk('Copy the report', () => { navigator.clipboard?.writeText(WAY.report(way)).catch(() => {}); set('copied', 'report') }, { 'aria-describedby': 'ck-rep' });
  return [words, ui.checking ? null : D.lnk('Check again', checkAgain), copy, h('span', { cls: 'sr', id: 'ck-rep' }, 'Every check Huddle made on this computer, in its own words, for someone who helps you from afar. Nothing your sessions said.')];
}
function checkAgain() { ui.checking = true; ui.copied = null; redraw(); setTimeout(() => { ui.checking = false; ui.anim.ink = true; redraw() }, C.still.matches ? 300 : 1300) }

/* ---------- wide: the line runs left to right ---------- */
function wide(Wd) {
  const box = h('div', { cls: 'ck-way', role: 'img', 'aria-label': way.sentence });
  const fr = h('div', { cls: 'ck-frame' }); box.append(fr);
  const AG = way.agents, PA = 96, P = way.rows.length > 9 && !ui.fold ? 46 : 80;
  /* rows of teammates' computers: directly reached above the strand (outer first), through the relay below (inner
     first), then those that cannot be reached, then those away; a person's computers lie next to each other */
  let rows = way.rows.slice();
  const both = new Set(rows.filter(r => r.way === 'relay').map(r => r.person).filter(p => rows.some(r => r.person === p && r.way === 'direct')));
  let folded = null;
  if (rows.length > 9 && ui.fold) {
    const quiet = rows.filter(r => r.state === 'ok'), keep = rows.filter(r => r.state !== 'ok');
    const fd = quiet.filter(r => r.way === 'direct'), fr2 = quiet.filter(r => r.way === 'relay');
    folded = true;
    rows = [...(fd.length ? [{ fold: 'direct', list: fd, way: 'direct', state: 'ok' }] : []), ...(fr2.length ? [{ fold: 'relay', list: fr2, way: 'relay', state: 'ok' }] : []), ...keep];
  }
  const live = r => r.state === 'ok' || r.state === 'cut-relay' || r.state === 'cut-norelay' || r.state === 'cut-here';
  let up = rows.filter(r => live(r) && r.way === 'direct').sort((a, b) => (both.has(a.person) ? 1 : 0) - (both.has(b.person) ? 1 : 0));
  let lowR = rows.filter(r => live(r) && r.way === 'relay').sort((a, b) => (both.has(b.person) ? 1 : 0) - (both.has(a.person) ? 1 : 0));
  const away = rows.filter(r => !live(r));
  let lowD = [];
  while (up.length > lowR.length + away.length + 1) lowD.push(up.shift());
  const low = [...lowR, ...lowD.reverse(), ...away];
  /* the words at each row's end */
  const nameW = Math.max(0, ...rows.map(r => r.fold ? 0 : tw(r.person, B17))) + 12;
  const rowW = Math.max(...rows.map(r => r.fold ? tw(foldWords(r), R15) : nameW + Math.max(tw(r.machine, R15), tw(rowSub(r) || '', R14))), 150);
  const NW = Math.min(Math.max(rowW + 8, 190), Wd * .27);
  const LW = Math.min(Math.max(...AG.map(g => Math.max(tw(g.name, B17), tw(g.fact, R14))), 90), Wd * .16);
  const ax = LW + 22, ex = Wd - NW - 18;
  const kx = ax + Math.max(96, Math.min(230, (ex - ax) * .19));
  const nBefore = up.length + lowD.length, nAfter = lowR.length;
  const rx = kx + (ex - kx) * (nAfter ? .72 : .8);
  /* where the strand is: high enough for the rows above, the agents, and the check line */
  const nu = up.length, nl = low.length;
  const Y = Math.max(40 + P * .62 + Math.max(0, nu - 1) * P, 60 + (AG.length - 1) / 2 * PA, 96);
  const yUp = i => Y - P * .62 - (nu - 1 - i) * P, yLow = j => Y + P * .62 + j * P;
  const svg = D.svg(Wd, 10); fr.append(svg);
  const gH = sv('g', { class: 'ck-hairs' }), gR = sv('g', { class: 'ck-fibres' }), gF = sv('g', { class: 'ck-fibres' }), gM = sv('g', { class: 'ck-marks' }); svg.append(gH, gR, gF, gM);
  const anchors = {};
  const label = (node, x, y, o) => { fr.append(D.at(node, x, y, o)); return node };

  /* agents: their fibres knot at Huddle */
  AG.forEach((g, i) => {
    const y = Y + (i - (AG.length - 1) / 2) * PA;
    const nm = h('button', { cls: 'ck-an' + (g.state === 'found' ? ' off' : '') + (ui.open === 'agent:' + g.id ? ' on' : ''), 'aria-expanded': String(ui.open === 'agent:' + g.id), on: () => toggle('agent:' + g.id) }, g.name);
    const sub = g.state === 'found' ? (ui.connecting === g.id ? h('span', { cls: 'ck-af' }, 'connecting') : D.win(D.lnk('Connect', () => { ui.connecting = g.id; ui.open = 'agent:' + g.id; ui.anim.open = 'agent:' + g.id; redraw() }, { 'aria-label': 'Connect ' + g.name })))
      : h('span', { cls: 'ck-af' }, g.state === 'cut' && ui.done === 'hooks' ? 'back since 14:22' : g.fact);
    label(h('div', { cls: 'ck-agent' }, nm, sub), 0, y - 13, { w: LW + 4 });
    const P0 = bez(ax, y, kx, Y, .62);
    anchors['agent:' + g.id] = { x: ax - 9, y: y + 6, from: 'agent' };
    if (g.state === 'found') {
      if (ui.connecting === g.id) { gF.append(D.fibre(pd(P0), HAIR, 1.5)); gM.append(D.ring(ax, y, ME, 4.6)) }
      else gM.append(sv('circle', { cx: ax, cy: y, r: 4, class: 'ck-found' }));
      return;
    }
    if (g.state === 'quiet' || g.state === 'open') { gF.append(D.fibre(pd(P0), HAIR, 1.5)); gM.append(D.ring(ax, y, ME, 4.6)); return }
    gM.append(sv('circle', { cx: ax, cy: y, r: 4.5, style: `fill:${ME}` }));
    if (g.state === 'cut') {
      const t = tAtX(P0, ax + (kx - ax) * .5), [A, Bq] = split(P0, t), [cx, cy] = at(P0, t);
      const mended = ui.done === 'hooks';
      gF.append(D.fibre(pd(A), ME, 2.5));
      if (mended) { gF.append(D.fibre(pd(Bq), HAIR, 1.5)); const f = D.fibre(pd(Bq), ME, 2.5); gF.append(ui.anim.mend ? D.drawIn(f) : f); if (ui.anim.mend) gM.append(cut(cx, cy, { fade: true })) }
      else { gF.append(D.fibre(pd(Bq), HAIR, 1.5)); gM.append(cut(cx, cy)) }
      anchors['break:hooks'] = { x: cx, y: cy + 14, from: 'cut' };
      return;
    }
    const f = D.fibre(pd(P0), ME, 2.5); gF.append(g.id === 'gemini' && ui.anim.joined ? D.drawIn(f) : f);
    if (g.rules) { const t = .72, [rx2, ry2] = at(P0, t); if (ui.done !== 'rules') { gM.append(D.ring(rx2, ry2, 'var(--ink)', 5.5)); anchors['break:rules'] = { x: rx2, y: ry2 + 10, from: 'cut' } } }
  });

  /* Huddle: the knot. Its words below it: what it is, and whether it starts by itself */
  const knot = sv('circle', { cx: kx, cy: Y, r: 7, style: `fill:${ME}` }); gM.append(knot);
  if (!way.login && ui.done !== 'login') gM.append(sv('circle', { cx: kx, cy: Y, r: 12.5, class: 'ck-ring-k' }));
  const hcap = !way.window ? 'cannot open its window here' : way.login || ui.done === 'login' ? 'starts when you log in' : 'does not start when you log in';
  const hl = label(h('div', { cls: 'ck-st', 'data-a': 'huddle' }, h('button', { cls: 'ck-sn' + (ui.open === 'huddle' ? ' on' : ''), 'aria-expanded': String(ui.open === 'huddle'), on: () => toggle('huddle') }, 'Huddle'),
    h('span', { cls: 'ck-sc' + (!way.login && ui.done !== 'login' ? ' bk' : '') }, hcap)), kx - 7, Y + 17);
  anchors.huddle = { x: kx - 7 + 1, node: hl, from: 'label' };
  anchors['break:login'] = anchors.huddle; anchors['note:nowindow'] = anchors.huddle;

  /* what leaves this computer: the strand, labelled with what it carries; folders kept here end at a stub below it */
  const off = ui.preview === 'remove' ? [] : way.folders;
  const capOut = data.M.settings.share_paths ? 'Teammates see the full path of each session' : 'Teammates see the last folder and the branch';
  const sx0 = kx + 30;
  const outB = h('button', { cls: 'ck-cap' + (ui.open === 'out' ? ' on' : ''), 'aria-expanded': String(ui.open === 'out'), on: () => toggle('out') }, capOut);
  label(h('div', { cls: 'ck-capw' + (ui.anim.cap ? ' ck-swap' : '') }, outB), sx0, Y - 32);
  const hlW = Math.max(tw('Huddle', B17), tw(hcap, R15));
  let fx = kx - 7 + hlW + 34;
  const rlW0 = Math.max(tw(way.relay.kind === 'none' ? 'no relay yet' : way.relay.url || '', way.relay.kind === 'none' ? R15 : M13), tw('where acme would meet', R14));
  const foldEnd = off.length ? fx + 44 + Math.max(...off.map(f => tw(f, M13) + tw(' stays here', R15))) : 0;
  const fy0 = foldEnd > rx - rlW0 ? Y + 74 : Y + 30;
  off.forEach((f, i) => {
    const x1 = fx, x2 = x1 + 34, y2 = fy0 + i * 26;
    const p = D.fibre(D.curve(x1 - 22, Y, x2, y2, .7), ME, 2.5, { cls: 'ck-stub' }); gF.append(ui.anim.stub && i === off.length - 1 ? D.drawIn(p) : p);
    gM.append(sv('line', { x1: x2, x2: x2, y1: y2 - 5, y2: y2 + 5, class: 'ck-end' }));
    label(h('button', { cls: 'ck-fo', on: () => toggle('out') }, h('span', { cls: 'mono' }, f), ' stays here'), x2 + 10, y2 - 11);
  });
  anchors.out = off.length ? { x: fx + 34 + 1, y: fy0 + (off.length - 1) * 26 + 16, from: 'label' } : { x: sx0 + 40, y: Y + 6, from: 'strand' };

  /* the relay ring sits on the strand; computers reached directly branch off before it, through the relay after it */
  const relayCut = way.relay.down, noRelay = way.relay.kind === 'none', offline = way.offline, leaving = ui.preview === 'leave' || ui.preview === 'remove';
  const before = [...up.map((r, i) => ({ r, side: -1, y: yUp(i), o: i })), ...lowD.map(r => ({ r, side: 1, y: yLow(low.indexOf(r)), o: -low.indexOf(r) }))].sort((a, b) => a.o - b.o);
  const afterR = lowR.map(r => ({ r, side: 1, y: yLow(low.indexOf(r)) })).sort((a, b) => b.y - a.y);
  const capEnd = kx + 30 + tw(data.M.settings.share_paths ? 'Teammates see the full path of each session' : 'Teammates see the last folder and the branch', R15) + 24;
  const gap = Math.max(10, Math.min(44, (rx - 64 - capEnd) / Math.max(1, before.length - 1)));
  before.forEach((b, i) => b.x = rx - 64 - (before.length - 1 - i) * gap);
  afterR.forEach((b, i) => b.x = rx + 56 + i * gap);
  const sEnd = afterR.length ? afterR[afterR.length - 1].x : (before.length ? Math.max(before[before.length - 1].x, rx) : rx);
  const offX = kx - 7 + Math.max(tw('Huddle', B17), tw(!way.window ? 'cannot open its window here' : 'starts when you log in', R15)) + 4;
  /* the strand: cut after the knot when this computer has no network; grey past the ring when the relay is down */
  const dead = offline || leaving;
  if (dead) {
    gF.append(D.fibre(`M${kx} ${Y}H${offX}`, ME, 5, { cls: leaving ? 'ck-going' : '' }));
    gF.append(D.fibre(`M${offX} ${Y}H${sEnd}`, HAIR, 1.5));
    if (offline) { gM.append(cut(offX + 6, Y)); anchors['break:offline'] = { x: offX + 6, y: Y + 14, from: 'cut' } }
  } else {
    const toR = Math.min(rx, sEnd);
    gF.append(D.fibre(`M${kx} ${Y}H${toR}`, ME, 5, { cls: ui.anim.ink ? 'ck-ink' : '' }));
    if (sEnd > rx) gF.append(relayCut || noRelay ? D.fibre(`M${rx} ${Y}H${sEnd}`, HAIR, 1.5) : D.fibre(`M${rx} ${Y}H${sEnd}`, ME, 5));
  }
  /* the ring and its words */
  const ringBlack = (relayCut && ui.done !== 'relay') || (noRelay && way.rows.some(r => r.state === 'cut-norelay'));
  gM.append(sv('circle', { cx: rx, cy: Y, r: 7.5, class: 'ck-relay' + (ringBlack ? ' bk' : '') + (dead ? ' dim' : '') }));
  if (relayCut && ui.done !== 'relay') gM.append(cut(rx + 16, Y));
  const rName = noRelay ? 'no relay yet' : way.relay.url, rCap = noRelay ? 'where acme would meet' : 'where acme meets';
  const rl = h('div', { cls: 'ck-rl' }, h('button', { cls: 'ck-sn mono' + (noRelay ? ' none' : '') + (ui.open === 'net' ? ' on' : ''), 'aria-expanded': String(ui.open === 'net'), on: () => toggle('net') }, rName), h('span', { cls: 'ck-sc' }, rCap));
  const rlW = Math.max(tw(rName, noRelay ? R15 : M13), tw(rCap, R14));
  label(rl, rx + 10 - rlW, Y + 17, { w: rlW + 2 });
  anchors.net = { x: rx + 10 - rlW + 1, node: rl, from: 'label' };
  anchors['break:relay'] = relayCut ? { x: rx + 16, y: Y + 14, from: 'cut' } : anchors.net;
  anchors['break:none'] = anchors.net; anchors['break:offline'] = anchors['break:offline'] || anchors.net;

  /* teammates' computers */
  const ends = [];
  const drawRow = (b, viaAfter) => {
    const r = b.r, col = r.fold ? 'var(--mid)' : D.col(r.person), y = b.y;
    const run = Math.min(150, (ex - b.x) * .62), P0 = [[b.x, Y], [b.x + run * .5, Y], [b.x + run * .5, y], [b.x + run, y]], tail = `M${b.x + run} ${y}H${ex}`;
    const reach = r.state === 'ok' && !dead && !(viaAfter && (relayCut || noRelay));
    if (reach) { const f = D.fibre(pd(P0) + tail.replace('M', 'L').replace(/^L[^H]*/, ''), col, 2.5); gR.append(f); gM.append(sv('circle', { cx: ex, cy: y, r: 4.5, style: `fill:${col}` })) }
    else { gR.append(D.fibre(pd(P0) + tail.replace(/^M[^H]*/, ''), HAIR, 1.5)); gM.append(D.ring(ex, y, col, 4.6)) }
    ends.push({ r, y });
  };
  before.forEach(b => drawRow(b, false)); afterR.forEach(b => drawRow(b, true));
  /* away: not connected now, so no fibre reaches them: a short hair to an open ring in their colour */
  away.forEach(r => { const y = yLow(low.indexOf(r)); gR.append(D.fibre(`M${ex - 70} ${y}H${ex - 5}`, HAIR, 1.5)); gM.append(D.ring(ex, y, D.col(r.person), 4.6)); ends.push({ r, y }) });
  /* their words: the person once, then each computer */
  let lastP = null;
  ends.sort((a, b) => a.y - b.y).forEach(({ r, y }) => {
    if (r.fold) { label(h('div', { cls: 'ck-row' }, h('span', { cls: 'ck-rm' }, foldWords(r)), h('span', { cls: 'ck-rs' }, D.lnk('Show them', () => set('fold', false), { cls: 'lnk ck-show' }))), ex + 14, y - 11, { w: NW }); return }
    const sub = rowSub(r), first = r.person !== lastP; lastP = r.person;
    label(h('div', { cls: 'ck-row' + (r.state === 'ok' ? '' : ' gone') }, h('b', { cls: 'ck-rp', style: null }, first ? r.person : ''), h('span', { cls: 'ck-rm' }, r.machine), sub ? h('span', { cls: 'ck-rs' }, sub) : null), ex + 14, y - 11, { w: NW });
  });
  fr.querySelectorAll('.ck-rp').forEach(e => e.style.width = nameW + 'px');
  /* what teammates' agents may do here: the words under the last row */
  const IN = { accept: 'are delivered to your agents', hold: 'are held for you', refuse: 'are refused' };
  const lastY = Math.max(Y + 20, ...ends.map(e => e.y));
  const teamCap = way.rows.length ? `Their agents\u2019 messages ${IN[data.M.settings.inbound]}` : 'Nobody else is in acme yet';
  const tl = label(h('div', { cls: 'ck-st' }, h('button', { cls: 'ck-cap' + (ui.open === 'team' ? ' on' : '') + (ui.anim.team ? ' ck-swap' : ''), 'aria-expanded': String(ui.open === 'team'), on: () => toggle('team') }, teamCap)), ex + 14, lastY + 34, { w: NW });
  anchors.team = { x: ex + 14 + 1, node: tl, from: 'label' };
  if (!way.rows.length) { gF.append(D.fibre(D.curve(sEnd, Y, ex, Y, .5), HAIR, 1.5)); gM.append(D.ring(ex, Y, 'var(--mid)', 4.6)) }

  const H = Math.max(lastY + 66, (off.length ? fy0 + 50 : Y + 80) + Math.max(0, off.length - 1) * 26, Y + (AG.length - 1) / 2 * PA + 44);
  svg.setAttribute('height', H); fr.style.height = H + 'px';
  box._anchors = anchors; box._H = H; box._svg = svg;
  box.append(band(Wd, false));
  return box;
}
const foldWords = r => { const n = new Set(r.list.map(x => x.person)).size; return `${n} more${n === r.list.length ? '' : `, on ${r.list.length} computers`}, ${r.fold === 'direct' ? 'directly' : 'through the relay'}` };
const rowSub = r => r.state === 'away' ? 'away since ' + C.hm(r.seen) : r.state === 'cut-relay' ? 'not reached now' : r.state === 'cut-norelay' ? 'needs a relay' : r.state === 'cut-here' ? null : null;

/* ---------- narrow: the same way, top to bottom, down a rail at the left ---------- */
function rail(Wd) {
  const box = h('div', { cls: 'ck-way rail', role: 'img', 'aria-label': way.sentence });
  const list = h('div', { cls: 'ck-list' }); box.append(list);
  const items = [];
  const row = (kind, node, o = {}) => { const e = h('div', { cls: 'ck-r ' + kind }, node); e._k = kind; Object.assign(e, { _o: o }); list.append(e); items.push(e); return e };
  for (const g of way.agents) {
    const sub = g.state === 'found' ? (ui.connecting === g.id ? h('span', { cls: 'ck-af' }, 'connecting') : D.win(D.lnk('Connect', () => { ui.connecting = g.id; ui.open = 'agent:' + g.id; redraw() }, { 'aria-label': 'Connect ' + g.name }))) : h('span', { cls: 'ck-af' }, g.state === 'cut' && ui.done === 'hooks' ? 'back since 14:22' : g.fact);
    row('agent', h('div', {}, h('button', { cls: 'ck-an' + (g.state === 'found' ? ' off' : '') + (ui.open === 'agent:' + g.id ? ' on' : ''), 'aria-expanded': String(ui.open === 'agent:' + g.id), on: () => toggle('agent:' + g.id) }, g.name), sub), { g });
    inline('agent:' + g.id);
  }
  const hcap = !way.window ? 'cannot open its window here' : way.login || ui.done === 'login' ? 'starts when you log in' : 'does not start when you log in';
  row('knot', h('div', {}, h('button', { cls: 'ck-sn' + (ui.open === 'huddle' ? ' on' : ''), 'aria-expanded': String(ui.open === 'huddle'), on: () => toggle('huddle') }, 'Huddle'), h('span', { cls: 'ck-sc' + (!way.login && ui.done !== 'login' ? ' bk' : '') }, hcap)));
  inline('huddle');
  row('cap', h('button', { cls: 'ck-cap' + (ui.open === 'out' ? ' on' : ''), on: () => toggle('out') }, data.M.settings.share_paths ? 'Teammates see the full path of each session' : 'Teammates see the last folder and the branch'));
  for (const f of (ui.preview === 'remove' ? [] : way.folders)) row('stub', h('button', { cls: 'ck-fo', on: () => toggle('out') }, h('span', { cls: 'mono' }, f), ' stays here'));
  inline('out');
  if (way.offline) row('cutrow', h('span', { cls: 'ck-sc bk' }, 'no network'));
  const live = r => r.state !== 'away';
  const direct = way.rows.filter(r => live(r) && r.way === 'direct'), relayed = way.rows.filter(r => live(r) && r.way === 'relay'), away = way.rows.filter(r => !live(r));
  let lastP = null;
  const tm = (r, via) => { const first = r.person !== lastP; lastP = r.person; row('tm', h('div', {}, h('b', { cls: 'ck-rp' }, first ? r.person : ''), h('span', { cls: 'ck-rm' }, r.machine), rowSub(r) ? h('span', { cls: 'ck-rs' }, rowSub(r)) : null), { r, via }) };
  const foldN = way.rows.length > 9 && ui.fold;
  if (foldN) { const fd = direct.filter(r => r.state === 'ok'); row('tm', h('div', {}, h('span', { cls: 'ck-rm' }, foldWords({ list: fd, fold: 'direct' })), ' ', D.lnk('Show them', () => set('fold', false))), { r: { state: 'ok', fold: 'direct' } }); direct.filter(r => r.state !== 'ok').forEach(r => tm(r, false)) }
  else direct.forEach(r => tm(r, false));
  const noRelay = way.relay.kind === 'none';
  row('ring', h('div', {}, h('button', { cls: 'ck-sn mono' + (noRelay ? ' none' : '') + (ui.open === 'net' ? ' on' : ''), 'aria-expanded': String(ui.open === 'net'), on: () => toggle('net') }, noRelay ? 'no relay yet' : way.relay.url), h('span', { cls: 'ck-sc' }, noRelay ? 'where acme would meet' : 'where acme meets')));
  inline('net');
  if (foldN) { const fr2 = relayed.filter(r => r.state === 'ok'); row('tm', h('div', {}, h('span', { cls: 'ck-rm' }, foldWords({ list: fr2, fold: 'relay' }))), { r: { state: 'ok', fold: 'relay' }, via: true }); relayed.filter(r => r.state !== 'ok').forEach(r => tm(r, true)) }
  else relayed.forEach(r => tm(r, true));
  away.forEach(r => tm(r, null));
  if (!way.rows.length) row('tm', h('div', {}, h('span', { cls: 'ck-rm' }, 'Nobody else is in acme yet.')), { r: { state: 'none' } });
  const IN = { accept: 'are delivered to your agents', hold: 'are held for you', refuse: 'are refused' };
  if (way.rows.length) row('cap', h('button', { cls: 'ck-cap' + (ui.open === 'team' ? ' on' : ''), on: () => toggle('team') }, `Their agents\u2019 messages ${IN[data.M.settings.inbound]}`));
  inline('team');
  function inline(place) { const its = bandItems().filter(it => it.place === place); for (const it of its) { const e = h('div', { cls: 'ck-r inl' }, it.node); e._k = 'inl'; list.append(e); items.push(e) } }
  box._items = items;
  return box;
}

/* ---------- the band: what hangs from the line (breaks, soft notes, a mended break, the place that is open) ---------- */
function bandItems() {
  const out = [];
  let filled = false;
  for (const b of way.breaks) {
    if (ui.done === b.key) { out.push({ place: b.place, key: 'done:' + b.key, at: 'break:' + b.key, node: doneNode(b) }); continue }
    const f = !filled && !!b.press && !ui.sure; if (f) filled = true;
    out.push({ place: b.place, key: 'break:' + b.key, at: 'break:' + b.key, node: breakNode(b, f) });
  }
  for (const n of way.notes) out.push({ place: n.place, key: 'note:' + n.key, at: n.place === 'huddle' ? 'huddle' : n.place, node: h('div', { cls: 'ck-n' }, h('p', { cls: 'ck-bt' }, n.title), h('p', { cls: 'ck-bb' }, n.body)) });
  if (ui.open) { const ex = out.find(o => o.place === ui.open); const node = placeNode(ui.open, !filled); if (ex) ex.node = h('div', {}, ex.node, node); else out.push({ place: ui.open, key: 'place:' + ui.open, at: ui.open, node }) }
  if (ui.sure === 'leave' || ui.sure === 'remove') { const s = sureNode(); const t = out.find(o => o.place === (ui.sure === 'leave' ? 'team' : 'huddle')); if (t) t.node = h('div', {}, t.node, s); else out.push({ place: ui.sure === 'leave' ? 'team' : 'huddle', key: 'sure', at: ui.sure === 'leave' ? 'team' : 'huddle', node: s }) }
  return out;
}
function band(Wd) {
  const b = h('div', { cls: 'ck-band' });
  for (const it of bandItems()) { const e = h('div', { cls: 'ck-item' + (ui.anim.open === it.place || ui.anim.open === it.key ? ' ck-rise' : '') }, it.node); e._it = it; b.append(e) }
  return b;
}

/* a break: where, what it means for you, and the one press that mends it */
function breakNode(b, filled) {
  const code = ui.code && ui.code.key === b.key ? ui.code : null;
  const e = h('div', { cls: 'tm-wait ck-b', role: 'group', 'aria-label': b.title }, h('p', { cls: 'ck-bt' }, b.title), h('p', { cls: 'ck-bb' }, b.body));
  if (code && code.refused) e.append(h('p', { cls: 'ck-bb bk', role: 'status' }, 'Huddle has opened its window 3 times in the last 10 minutes, so it does not open it again until 14:29. Nothing was changed: ', h('b', {}, b.press.label), ' works again then.'));
  else if (code) e.append(D.wcode(code.code, b.press.what, () => set('code', null)), D.row(D.btn('I typed it', () => { ui.code = null; ui.done = b.key; ui.anim.mend = true; redraw() }, 'k o s')));
  else if (b.press && !(b.key === 'none' && ui.relayEdit)) {
    const press = () => { if (b.press.window) { ui.code = { key: b.key, code: 'K7QM' }; redraw(); requestAnimationFrame(() => C.$('#p9 .wc strong')?.focus?.()) } else if (b.press.act === 'relaychoose') { ui.relayEdit = { kind: null, url: '', test: null }; ui.open = 'net'; ui.anim.open = 'net'; redraw() } else if (b.press.act === 'relaytest') { ui.done = 'relay'; redraw() } else { ui.done = b.key; ui.anim.mend = true; redraw() } };
    const btn = D.btn(b.press.label, press, filled ? 'k' : 'k o');
    e.append(D.row(b.press.window ? D.win(btn) : btn, b.more ? (ui.copied === 'relay' ? h('span', { cls: 'did9', role: 'status' }, 'Copied. It says what this computer saw, and when.') : D.lnk(b.more.label, () => set('copied', 'relay'))) : null));
  }
  return e;
}
function doneNode(b) {
  const T = { hooks: ['Claude Code reaches Huddle again.', `Its sessions from 11:02 to 14:22 did not reach ${C.list(way.people.filter(p => way.rows.some(r => r.person === p && r.state === 'ok')))}. From now on they do.`],
    rules: ['The rules hold again in payments-api.', 'Changes and commands from Claude Code wait for dana or bob again.'],
    login: ['Huddle starts by itself when you log in.', 'Nothing else changed.'],
    relay: [`${way.relay.url} answers again.`, 'bob-studio and carol-linux reach you through it.'] }[b.key] || ['Mended.', ''];
  return h('div', { cls: 'ck-d', role: 'status' }, h('p', { cls: 'ck-bt' }, T[0]), h('p', { cls: 'ck-bb' }, T[1], ' ', D.lnk('Check again', checkAgain)));
}

/* ---------- each place, opened: its settings as sentences, and Huddle's own checks of it ---------- */
const PLACE_T = { huddle: 'Huddle on this computer', out: 'What leaves this computer', net: 'The relay and this network', team: 'Teammates\u2019 computers' };
function placeNode(p, mayFill) {
  const s = data.M.settings, e = h('div', { cls: 'ck-p', role: 'region', 'aria-label': PLACE_T[p] || p.slice(6) });
  const head = h('div', { cls: 'ck-ph' }, h('h2', { cls: 'ck-pt', tabindex: '-1' }, PLACE_T[p] || way.agents.find(g => 'agent:' + g.id === p)?.name), D.lnk('Close', () => { ui.open = null; ui.relayEdit = null; ui.folders = false; redraw() }));
  e.append(head);
  const saved = k => ui.saved && ui.saved.key === k ? h('span', { cls: 'did9 ck-sv', role: 'status' }, ui.saved.text, ' ', ui.saved.undo ? D.lnk('Undo', () => { ui.saved = null; if (k === 'inbound') { ui.code = { key: 'inbound', code: 'K7QM' } } redraw() }) : null) : null;
  const code = (k, what) => ui.code && ui.code.key === k ? D.wcode(ui.code.code, what, () => set('code', null)) : null;
  const S = (...k) => h('p', { cls: 'sent2 ck-s' }, ...k);
  if (p.startsWith('agent:')) {
    const g = way.agents.find(x => 'agent:' + x.id === p), a = g.a;
    if (g.state === 'found') {
      const cd = ui.code && ui.code.key === 'agent:' + g.id;
      e.append(S(`${g.name} is on this computer and not connected. Connecting it changes one file:`), h('ul', { cls: 'chg ck-chg' }, (a.files || []).map(f => h('li', {}, h('code', { cls: 'mono' }, f.path), h('span', {}, f.what)))), a.note ? h('p', { cls: 'ck-bb' }, a.note) : null);
      e.append(cd ? [D.wcode(ui.code.code, `Once connected, teammates in your projects see ${g.name}\u2019s sessions and can write to them.`, () => set('code', null)), D.row(D.btn('I typed it', () => { ui.code = null; ui.connecting = null; ui.open = null; data.M.agents.find(x => x.id === g.id).state = 'connected'; Object.assign(data.M.agents.find(x => x.id === g.id), { days: Array(14).fill(0), last: null, today: 0 }); ui.anim.joined = true; redraw() }, 'k o s'))]
        : D.row(D.win(D.btn('Connect ' + g.name, () => { ui.code = { key: 'agent:' + g.id, code: 'P6JR' }; redraw() }, mayFill ? 'k' : 'k o')), D.lnk('Not now', () => { ui.connecting = null; ui.open = null; redraw() })));
      return e;
    }
    if (a.days) e.append(strip(a.days), h('p', { cls: 'ck-bb' }, a.days.some(Boolean) ? `Sessions on ${a.days.filter(Boolean).length} of the last 14 days${a.today ? ', ' + (a.today === 1 ? 'one' : a.today) + ' today' : ''}. Teammates in your projects see them.` : 'No session has reached Huddle yet. Send one prompt there and it shows here.'));
    if (g.id === 'claude') e.append(S('Its sessions started without Huddle are ', D.pick(s.share_unmanaged ? 'shown' : 'not shown', [[false, 'not shown'], [true, 'shown']], v => { s.share_unmanaged = v; redraw() }, 'Sessions started without Huddle'), ' to teammates.'));
    e.append(checksNode(way.agentChecks[g.id] || [], g.name), way.missing.length ? h('p', { cls: 'ck-bb ck-nf' }, 'Not found here: ' + way.missing.join(', ') + '.') : null);
    e.append(ui.sure === 'out:' + g.id ? D.sure(`Take Huddle out of ${g.name}?`, `Its sessions stop reaching teammates. You can connect it again here.`, 'Take it out', () => { ui.sure = null; redraw() }, 'Keep it', () => { ui.sure = null; redraw() }) : h('p', { cls: 'ck-foot' }, D.lnk(`Take Huddle out of ${g.name}`, () => set('sure', 'out:' + g.id))));
    return e;
  }
  if (p === 'huddle') {
    e.append(h('p', { cls: 'ck-bb' }, `Huddle ${data.M.version} runs here since ${C.hm(data.M.up_since)}${way.login ? ' and starts when you log in' : ''}.`));
    e.append(keepDrawing());
    e.append(S('It keeps what sessions did for ', D.num(s.activity_keep_days, 'Days kept of what sessions did', v => { s.activity_keep_days = v; redraw() }, { min: 1, max: 90 }), ' days, and the turns of sessions you were in for ', D.num(s.history_keep_days, 'Days kept of turns', v => { s.history_keep_days = v; redraw() }, { min: 0, max: 365 }), ' days.'));
    if (ui.sure === 'turns') e.append(D.sure('Delete the turns kept here now?', '212 MB of turns of sessions you were in. What sessions did, and the record of approvals, stay.', 'Delete the turns', () => { ui.sure = null; ui.saved = { key: 'turns', text: 'Deleted.' }; redraw() }, 'Keep them', () => set('sure', null)));
    e.append(h('p', { cls: 'ck-foot' }, D.lnk('Delete the turns now', () => set('sure', 'turns')), D.lnk('The record of approvals', () => {}), D.lnk(ui.more ? 'Fewer' : 'More', () => set('more', !ui.more), { 'aria-expanded': String(!!ui.more) })), saved('turns'));
    if (ui.more) e.append(S('At most ', D.num(s.max_events, 'Most events kept', v => { s.max_events = v; redraw() }, { min: 1000, max: 500000, wide: true }), ' events. Two sessions change the same file when they touch it within ', D.num(s.overlap_minutes, 'Minutes', v => { s.overlap_minutes = v; redraw() }, { min: 5, max: 600 }), ' minutes.'),
      S('A debug log is ', D.pick(s.debug_log ? 'written' : 'not written', [[false, 'not written'], [true, 'written']], v => { s.debug_log = v; redraw() }, 'Debug log'), '. Huddle shows in the menu bar: ', D.pick(s.tray ? 'yes' : 'no', [[true, 'yes'], [false, 'no']], v => { s.tray = v; redraw() }, 'Menu bar'), '.'));
    e.append(checksNode(way.checks.huddle, 'Huddle'));
    if (ui.sure !== 'remove') e.append(h('p', { cls: 'ck-foot' }, D.lnk('Take Huddle off this computer', () => { ui.sure = 'remove'; ui.preview = 'remove'; redraw() })));
    return e;
  }
  if (p === 'out') {
    e.append(S('Teammates see ', D.pick(s.share_paths ? 'the full path' : 'the last folder and the branch', [[false, 'the last folder and the branch'], [true, 'the full path']], v => { if (v) { ui.code = { key: 'share_paths', code: '4R2X' }; redraw() } else { s.share_paths = false; ui.saved = { key: 'share_paths', text: 'Saved.' }; ui.anim.cap = true; redraw() } }, 'What teammates see'), ' of where your sessions run.', saved('share_paths')), code('share_paths', 'The full path shows teammates in your projects every folder above your repositories.'));
    e.append(S('What your sessions do, the tools and files but never the text, is ', D.pick(s.activity_capture ? 'shown' : 'not shown', [[true, 'shown'], [false, 'not shown']], v => { s.activity_capture = v; redraw() }, 'What sessions do'), ' to people who may see the session.'));
    if (ui.folders) e.append(foldersNode());
    else e.append(S(way.folders.length ? ['Sessions in ', ...way.folders.flatMap((f, i) => [i ? ' and ' : '', h('span', { cls: 'mono' }, f)]), ' stay on this computer. '] : 'Every folder\u2019s sessions can leave this computer. ', D.lnk(way.folders.length ? 'Change' : 'Keep a folder here', () => { ui.folders = true; redraw() })), saved('folder'));
    e.append(checksNode(way.checks.out, 'what leaves'));
    return e;
  }
  if (p === 'net') {
    const kind = way.relay.kind;
    if (ui.relayEdit) e.append(relayWays());
    else e.append(S('When two of acme\u2019s computers cannot reach each other directly, they meet at ', D.pick(kind === 'none' ? 'no relay yet' : `${way.relay.url}, our own server`, [['x', 'Change it']], () => { ui.relayEdit = { kind: kind === 'none' ? null : 'own', url: way.relay.url || '', test: null }; redraw() }, 'The team\u2019s relay'), '. This is for the whole team.'));
    e.append(S('Huddle ', D.pick(s.lan ? 'looks' : 'does not look', [[true, 'looks'], [false, 'does not look']], v => { s.lan = v; redraw() }, 'Local network'), ' for teammates on this local network. Teammates reach this computer on ', D.pick(data.portTaken ? 'port 41642' : 'any free port', [[null, 'any free port'], ['41641', 'port 41641']], () => redraw(), 'Port'), '.'),
      data.portTaken ? h('p', { cls: 'ck-bb' }, 'It is on port 41642 since 09:02, because 41641 was taken. Teammates find it all the same.') : null);
    e.append(checksNode(way.checks.net, 'the network'));
    return e;
  }
  if (p === 'team') {
    const IN = { accept: 'delivered', hold: 'held for you', refuse: 'refused' };
    const ex = Object.entries(s.inbound_people || {}).filter(([, v]) => v !== s.inbound);
    e.append(S('Messages from teammates\u2019 agents to yours are ', D.pick(IN[s.inbound], Object.entries(IN), v => { const was = s.inbound; s.inbound = v; if (v === 'accept' && was !== 'accept') { s.inbound = was; ui.code = { key: 'inbound', code: 'K7QM' } } else { ui.saved = { key: 'inbound', text: 'Saved.', undo: true }; ui.anim.team = true } redraw() }, 'Messages from teammates\u2019 agents'), '.', ex.length ? ' ' + ex.map(([n, v]) => `${n}\u2019s are ${IN[v]}.`).join(' ') : '', saved('inbound')), code('inbound', 'Delivered means teammates\u2019 agents reach yours without asking you first.'));
    e.append(S('Access you give lasts at most ', D.num(s.grants_max_hours, 'Longest access, in hours', v => { s.grants_max_hours = v; redraw() }, { min: 1, max: 24 }), ' hours.'));
    const aw = way.rows.find(r => r.state === 'away');
    if (aw) e.append(h('p', { cls: 'ck-bb' }, `${aw.person} is away since ${C.hm(aw.seen)}: ${aw.machine} is off or asleep, which is not a fault here. `, ui.peer === 'trying' ? h('span', { role: 'status' }, `Trying ${aw.machine}\u2026`) : ui.peer === 'none' ? h('span', { role: 'status' }, `${aw.machine} did not answer in 10 s.`) : D.lnk(`Try to reach ${aw.person} now`, () => { set('peer', 'trying'); setTimeout(() => set('peer', 'none'), 1500) })));
    e.append(checksNode(way.checks.team, 'teammates\u2019 computers'));
    if (ui.sure !== 'leave') e.append(h('p', { cls: 'ck-foot' }, D.lnk('Leave acme', () => { ui.sure = 'leave'; ui.preview = 'leave'; redraw() })));
    return e;
  }
  return e;
}

/* Huddle's own checks of a place: a mark and a plain name each; the helper's words (Huddle's own) on request */
function checksNode(list, what) {
  if (!list.length) return null;
  const bad = list.filter(c => c.mark === 'bad').length, unk = list.filter(c => c.mark === 'unknown').length;
  const ul = h('ul', { cls: 'ck-cl', 'aria-label': 'Huddle\u2019s checks of ' + what });
  for (const c of list) {
    const m = D.svg(14, 14); m.setAttribute('class', 's9 ck-mk');
    m.append(c.mark === 'bad' ? sv('rect', { x: 5, y: 1, width: 4, height: 12, rx: 2, style: 'fill:var(--ink)' }) : c.mark === 'unknown' ? sv('circle', { cx: 7, cy: 7, r: 4, style: 'fill:none;stroke:var(--mid);stroke-width:1.6' }) : c.mark === 'fact' ? sv('circle', { cx: 7, cy: 7, r: 2, style: 'fill:var(--dot)' }) : sv('circle', { cx: 7, cy: 7, r: 3.6, style: 'fill:var(--p0)' }));
    ul.append(h('li', { cls: c.mark }, m, h('span', { cls: 'sr' }, c.mark === 'bad' ? 'does not work: ' : c.mark === 'unknown' ? 'not checked: ' : c.mark === 'fact' ? 'fact: ' : 'works: '), h('span', { cls: 'ck-cn' }, c.name), h('span', { cls: 'ck-cp' }, c.plain), ui.raw ? h('span', { cls: 'ck-raw mono' }, c.raw.what + ': ' + c.raw.detail) : null));
  }
  const sum = (list.length === 1 ? 'Huddle checked one thing here' : `Huddle checked ${list.length} things here`) + (bad ? `: ${bad} ${bad === 1 ? 'does' : 'do'} not work.` : unk ? `: ${unk} could not be checked.` : list.length === 1 ? ', and it works.' : ', and they work.');
  return h('div', { cls: 'ck-chk' }, h('p', { cls: 'ck-cs' }, sum, ' ', D.lnk(ui.raw ? 'Plain words' : 'Huddle\u2019s own words', () => set('raw', !ui.raw), { 'aria-pressed': String(!!ui.raw) })), ul);
}

/* the 14 days of an agent on this computer, as on Team: a bead a day it ran */
function strip(days) {
  const w = 300, s = D.svg(w, 22), cell = (w - 6) / 14; s.setAttribute('class', 's9 ck-strip');
  s.append(D.fibre(`M3 11H${w - 3}`, ME, 1.2, { op: .45 }));
  days.forEach((n, i) => { if (n) s.append(D.fibre(`M${3 + i * cell + cell / 2 - Math.min(cell / 2 - 3, 2 + n * 1.6)} 11H${3 + i * cell + cell / 2 + Math.min(cell / 2 - 3, 2 + n * 1.6)}`, ME, 6)) });
  return h('div', { cls: 'ck-stw' }, s, h('div', { cls: 'ck-stx' }, h('span', {}, D.day(data.now - 13 * 864e5)), h('span', {}, 'Today')));
}
/* what this computer keeps, against the days: three threads back from today, each to its limit */
function keepDrawing() {
  const s = data.M.settings, w = 360, span = 60, x = d => w - 4 - d / span * (w - 8), rows = [['What sessions did', s.activity_keep_days], ['Turns you were in', s.history_keep_days], ['The record of approvals', 50]];
  const g = D.svg(w, 96); g.setAttribute('class', 's9 ck-keep');
  rows.forEach(([t, d], i) => { const y = 18 + i * 30; g.append(D.fibre(`M4 ${y}H${w - 4}`, HAIR, 1.2), D.fibre(`M${x(d)} ${y}H${w - 4}`, ME, 3), sv('line', { x1: x(d), x2: x(d), y1: y - 6, y2: y + 6, class: 'ck-end' })) });
  const lab = h('div', { cls: 'ck-kl' }, rows.map(([t, d], i) => h('span', { style: null }, h('b', {}, t), ' ', i === 2 ? 'since 2 Nov, never trimmed' : d + ' days')));
  lab.querySelectorAll('span').forEach((e, i) => e.style.top = (i * 30) + 'px');
  return h('div', { cls: 'ck-kw' }, lab, g);
}
function foldersNode() {
  const seen = data.M.folders_seen.filter(f => !way.folders.includes(f));
  return h('div', { cls: 'ck-fold' }, h('p', { cls: 'sent2 ck-s' }, 'Keep a folder on this computer. Its sessions never leave it, and teammates never see them.'),
    h('div', { cls: 'opts9 big', role: 'group', 'aria-label': 'Folders your sessions ran in' }, seen.map(f => h('button', { 'aria-pressed': String(ui.folderPick === f), cls: 'mono', on: () => set('folderPick', f) }, f))),
    D.field('sm code', 'Or type a folder', { placeholder: 'or type a folder, such as ~/clients' }),
    D.row(D.btn('Keep it here', () => { if (!ui.folderPick) return; data.M.settings.folders_off.push(ui.folderPick); ui.saved = { key: 'folder', text: `Saved: sessions in ${ui.folderPick} stay here.`, undo: true }; ui.folders = false; ui.anim.stub = true; redraw() }, 'k o', { disabled: ui.folderPick ? null : 'true' }), D.lnk('Cancel', () => set('folders', false))));
}
/* the relay's three ways, as the Start screen draws them: a fork from the ring */
function relayWays() {
  const r = ui.relayEdit;
  const W3 = [['ours', 'One of our computers', 'Huddle on it carries traffic for acme\u2019s computers, and only theirs. It must stay on, where everyone can reach it.'], ['own', 'Our own server', 'A relay set up once for everyone, for example in your cloud. You paste its address.'], ['none', 'None yet', 'Only computers that reach each other directly connect: on one network, or over one VPN.']];
  const box = h('div', { cls: 'ck-ways' }, h('p', { cls: 'sent2 ck-s' }, 'Where acme\u2019s computers meet when they cannot reach each other directly. A relay sees which computers connect and when, never what they say. Huddle uses no public relay.'));
  const fork = h('div', { cls: 'ck-fork' }); box.append(fork);
  for (const [k, t, d] of W3) fork.append(h('button', { cls: 'ck-way3' + (r.kind === k ? ' on' : ''), 'aria-pressed': String(r.kind === k), on: () => { r.kind = k; r.test = null; redraw() } }, h('b', {}, t), h('span', {}, d)));
  if (r.kind === 'own') {
    box.append(h('label', { cls: 'ck-addr' }, h('span', {}, 'Its address'), D.field('sm code', 'Its address', { value: r.url, input: v => { r.url = v } })));
    if (r.test === 'ok') box.append(h('p', { cls: 'ck-bb', role: 'status' }, h('b', {}, `Reached ${r.url} in 41 ms.`), ' It answers as Huddle\u2019s relay.'));
    const cd = ui.code && ui.code.key === 'relay';
    box.append(cd ? [D.wcode(ui.code.code, `Using ${r.url} restarts Huddle here; teammates move to it as they connect.`, () => set('code', null)), D.row(D.btn('I typed it', () => { ui.code = null; ui.restarting = true; redraw() }, 'k o s'))]
      : D.row(r.test === 'ok' ? D.win(D.btn('Use it', () => { ui.code = { key: 'relay', code: '4R2X' }; redraw() })) : D.btn('Test it', () => { r.test = 'ok'; redraw() }, 'k o'), D.lnk('Cancel', () => { ui.relayEdit = null; redraw() })));
  } else if (r.kind) box.append(D.row(D.win(D.btn(r.kind === 'none' ? 'None yet, for now' : 'Choose a computer', () => {}, 'k o')), D.lnk('Cancel', () => { ui.relayEdit = null; redraw() })));
  return box;
}
function sureNode() {
  if (ui.sure === 'leave') return D.sure('Leave acme on this computer?', 'bob, carol, dana and eli stop seeing alice-laptop and its sessions, and your sessions stop reaching them. alice-studio stays in acme. To come back here you need the link or four words.', 'Leave acme', () => {}, 'Stay', () => { ui.sure = null; ui.preview = null; redraw() });
  return D.sure('Take Huddle off this computer?', 'Huddle comes out of Claude Code and Codex and no longer starts when you log in. This page closes. Your team stays on this computer: set Huddle up again and it is back as it was.', 'Take Huddle off', () => {}, 'Keep it', () => { ui.sure = null; ui.preview = null; redraw() });
}
function restarting(Wd, narrow) {
  const box = h('div', { cls: 'ck-restart' });
  const svg = D.svg(Math.min(Wd, 900), 80); svg.append(D.fibre('M4 40H300', ME, 5), cut(316, 40), D.fibre('M330 40H' + (Math.min(Wd, 900) - 4), HAIR, 1.5), sv('circle', { cx: Math.min(Wd, 900) * .6, cy: 40, r: 6, class: 'ck-wait' }));
  box.append(svg, h('p', { cls: 'sent2', role: 'status' }, 'Huddle is starting again on this computer, to use relay2.acme.dev. This page comes back by itself.'));
  return box;
}
const toggle = p => { ui.open = ui.open === p ? null : p; ui.relayEdit = null; ui.folders = false; ui.anim = { open: p }; redraw(); if (ui.open) requestAnimationFrame(() => C.$('#p9 .ck-pt')?.focus({ preventScroll: true })) };

/* ---------- after layout: place the band under its places, and draw the hairs that hang them there ---------- */
function after(box, Wd, narrow) {
  if (narrow) return railAfter(box, Wd);
  const items = [...box.querySelectorAll('.ck-item')], A = box._anchors, H = box._H, svg = box._svg, fr = box.querySelector('.ck-frame');
  const w = Math.min(460, Math.max(340, Wd * .31)), gapX = 36;
  /* what the drawing already covers: every word and every strand; a block hangs as close under its place as that allows */
  const o = fr.getBoundingClientRect(), busy = [];
  for (const e of fr.children) if (e.tagName !== 'svg') { const r = e.getBoundingClientRect(); busy.push([r.left - o.left, r.top - o.top, r.right - o.left, r.bottom - o.top]) }
  for (const p of svg.querySelectorAll('.ck-fibres path,.ck-marks *')) { const b = p.getBBox(); busy.push([b.x - 4, b.y - 4, b.x + b.width + 4, b.y + b.height + 4]) }
  for (const a of Object.values(A)) if (a.node) a.y = a.node.offsetTop + a.node.offsetHeight + 4;
  const placed = items.map(e => { const a = A[e._it.at] || A[e._it.place] || { x: 0, y: H }; return { e, a, x: Math.max(0, Math.min(Wd - w, a.x - 1)) } }).sort((p, q) => p.a.x - q.a.x);
  for (let i = 1; i < placed.length; i++) placed[i].x = Math.max(placed[i].x, placed[i - 1].x + w + gapX);
  for (let i = placed.length - 1; i >= 0; i--) { const lim = i === placed.length - 1 ? Wd - w : placed[i + 1].x - w - gapX; if (placed[i].x > lim) placed[i].x = Math.max(0, lim) }
  /* one band: every block starts at the same height, the first height under the drawing that is free for all of them,
     so that no hair crosses another block on its way down */
  const free = (x, hh, t0) => { let t = t0, moved = true; while (moved) { moved = false; for (const r of busy) if (r[0] < x + w + 10 && r[2] > x - 10 && r[3] > t - 14 && r[1] < t + hh + 14) { t = r[3] + 22; moved = true } } return t };
  let top = 0, prevEnd = -gapX;
  for (const p of placed) {
    p.e.style.width = w + 'px';
    const hh = p.e.offsetHeight;
    /* where it is free highest: under its place, or a little to the left of it (the hair bends there) */
    let best = null;
    for (let x = p.x; x >= Math.max(prevEnd + gapX, p.a.x - w * .75, 0) - .1; x -= 24) { const t = free(x, hh, p.a.y + 26); if (!best || t < best.t - 8) best = { x, t } }
    if (!best) best = { x: p.x, t: free(p.x, hh, p.a.y + 26) };
    p.x = best.x; prevEnd = p.x + w; p.e.style.left = p.x + 'px'; top = Math.max(top, best.t);
  }
  let bottom = H;
  for (const p of placed) { p.top = top; p.e.style.top = top + 'px'; bottom = Math.max(bottom, top + p.e.offsetHeight) }
  box.style.height = (bottom + 36) + 'px';
  for (const p of placed) {
    const k = p.e.querySelector('.tm-wait,.ck-n,.ck-d,.ck-p'), cls = k?.classList.contains('ck-d') ? 'ck-h b' : 'ck-h';
    const x2 = p.x + 1.5, y2 = p.top + 2, y1 = p.a.y;
    const d = Math.abs(x2 - p.a.x) < 2 ? `M${p.a.x} ${y1}V${y2}` : `M${p.a.x} ${y1}V${Math.max(y1, y2 - 40)}C${p.a.x} ${y2 - 16} ${x2} ${y2 - 24} ${x2} ${y2}`;
    const hair = sv('path', { d, class: cls }); box.querySelector('.ck-hairs').append(hair);
    if (ui.anim.open && ui.anim.open === p.e._it.place) D.drawIn(hair);
  }
  if (ui.checking) box.classList.add('ck-checking');
  /* a question that follows a press is brought into view, with its answer button */
  if (ui.sure) C.$('#p9 .sure')?.scrollIntoView({ block: 'nearest' });
  /* checked again: the ink comes back from left to right, the way work goes */
  if (ui.anim.ink && !C.still.matches) for (const e of svg.querySelectorAll('.ck-fibres path,.ck-marks circle')) { const bb = e.getBBox(); e.style.animationDelay = Math.round(bb.x / Wd * 520) + 'ms'; e.classList.add('ck-ink') }
  ui.anim = {};
}
function railAfter(box, Wd) {
  const list = box.querySelector('.ck-list'), rows = box._items, SX = 12, DX = 30;
  const Hh = list.offsetHeight, svg = D.svg(Wd, Hh); svg.setAttribute('class', 's9 ck-rsvg'); box.prepend(svg);
  const gH = sv('g', { class: 'ck-hairs' }), gF = sv('g', {}), gM = sv('g', {}); svg.append(gH, gF, gM);
  const y = e => e.offsetTop + Math.min(16, e.offsetHeight / 2);
  const knot = rows.find(e => e._k === 'knot'), ky = y(knot);
  const ring = rows.find(e => e._k === 'ring'), ry = y(ring);
  const tms = rows.filter(e => e._k === 'tm');
  const lastLive = [...tms].reverse().find(e => e._o.r.state !== 'away' && e._o.r.state !== 'none');
  const endY = lastLive ? Math.max(y(lastLive), ry) : ry;
  const dead = way.offline || ui.preview, relayCut = way.relay.down, noRelay = way.relay.kind === 'none';
  /* the rail: from Huddle down to the last computer reached; grey where nothing flows */
  const cutY = way.offline ? ky + 40 : null;
  if (dead) { gF.append(D.fibre(`M${SX} ${ky}V${ky + 30}`, ME, 5), D.fibre(`M${SX} ${ky + 30}V${endY}`, HAIR, 1.5)); if (way.offline) gM.append(cut(SX, ky + 44)) }
  else { gF.append(D.fibre(`M${SX} ${ky}V${ry}`, ME, 5)); if (endY > ry) gF.append(relayCut || noRelay ? D.fibre(`M${SX} ${ry}V${endY}`, HAIR, 1.5) : D.fibre(`M${SX} ${ry}V${endY - 14}`, ME, 5)) }
  if (way.offline) { const c = gM.lastChild; c.setAttribute('transform', `rotate(90 ${SX} ${ky + 44})`) }
  gM.append(sv('circle', { cx: SX, cy: ky, r: 7, style: `fill:${ME}` }));
  if (!way.login && ui.done !== 'login') gM.append(sv('circle', { cx: SX, cy: ky, r: 12, class: 'ck-ring-k' }));
  const ringBlack = (relayCut && ui.done !== 'relay') || (noRelay && way.rows.some(r => r.state === 'cut-norelay'));
  gM.append(sv('circle', { cx: SX, cy: ry, r: 7.5, class: 'ck-relay' + (ringBlack ? ' bk' : '') }));
  if (relayCut && ui.done !== 'relay') { const c = cut(SX, ry + 18); c.setAttribute('transform', `rotate(90 ${SX} ${ry + 18})`); gM.append(c) }
  for (const e of rows) {
    const yy = y(e);
    if (e._k === 'agent') {
      const g = e._o.g, d = `M${DX} ${yy}C${SX} ${yy} ${SX} ${yy} ${SX} ${Math.min(ky, yy + 30)}V${ky}`;
      if (g.state === 'found') { if (ui.connecting === g.id) { gF.append(D.fibre(d, HAIR, 1.5)); gM.append(D.ring(DX, yy, ME, 4.6)) } else gM.append(sv('circle', { cx: DX, cy: yy, r: 4, class: 'ck-found' })); continue }
      if (g.state === 'quiet' || g.state === 'open') { gF.append(D.fibre(d, HAIR, 1.5)); gM.append(D.ring(DX, yy, ME, 4.6)); continue }
      if (g.state === 'cut' && ui.done !== 'hooks') { gF.append(D.fibre(`M${DX} ${yy}C${SX} ${yy} ${SX} ${yy} ${SX} ${yy + 26}`, ME, 2.5), D.fibre(`M${SX} ${yy + 26}V${ky}`, HAIR, 1.5)); const c = cut(SX, yy + 32); c.setAttribute('transform', `rotate(90 ${SX} ${yy + 32})`); gM.append(c) }
      else gF.append(D.fibre(d, ME, 2.5));
      gM.append(sv('circle', { cx: DX, cy: yy, r: 4.5, style: `fill:${ME}` }));
      if (g.rules && ui.done !== 'rules') gM.append(D.ring(SX + 6, yy + 20, 'var(--ink)', 5));
    }
    if (e._k === 'stub') { gF.append(D.fibre(`M${SX} ${yy - 18}C${SX} ${yy} ${SX} ${yy} ${DX} ${yy}`, ME, 2.5)); gM.append(sv('line', { x1: DX, x2: DX, y1: yy - 5, y2: yy + 5, class: 'ck-end' })) }
    if (e._k === 'tm') {
      const r = e._o.r, col = r.fold ? 'var(--mid)' : r.person ? D.col(r.person) : 'var(--mid)';
      if (r.state === 'away' || r.state === 'none') { gH.append(D.fibre(`M${DX - 12} ${yy}H${DX - 5}`, HAIR, 1.5)); gM.append(D.ring(DX, yy, col, 4.6)); continue }
      const from = e._o.via ? Math.max(ry + 10, yy - 26) : Math.min(yy - 26, ry - 10), d = `M${SX} ${from}C${SX} ${yy} ${SX} ${yy} ${DX} ${yy}`;
      const reach = r.state === 'ok' && !dead && !(e._o.via && (relayCut || noRelay));
      if (reach) { gF.append(D.fibre(d, col, 2.5)); gM.append(sv('circle', { cx: DX, cy: yy, r: 4.5, style: `fill:${col}` })) } else { gF.append(D.fibre(d, HAIR, 1.5)); gM.append(D.ring(DX, yy, col, 4.6)) }
    }
  }
  ui.anim = {};
}

}
