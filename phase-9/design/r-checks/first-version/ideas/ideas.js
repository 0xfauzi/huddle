'use strict';
/* Three ideas of what to DRAW for This computer and its checks, on the same data. ?idea=a|b|c&s=well|hooks */
{
const C = HUD.core, D = HUD.draw, K = HUD.clock, { h, sv, hm } = C;
const q = new URLSearchParams(location.search), idea = q.get('idea') || 'a', sc = q.get('s') || 'hooks';
if (q.get('dark')) document.documentElement.dataset.theme = 'dark';
const d = HUD.sample.scenario(sc), w = HUD.way.read(d), NOW = d.now, at = HUD.sample.at;
const col = p => `var(--p${d.state.colours[p] ?? 0})`;
document.querySelector('header h1').textContent = 'acme';
document.querySelector('#where').textContent = 'This computer';
const root = document.querySelector('#p9'); root.hidden = false;
const sec = h('section', { id: 'comp', cls: 'idea9' }); root.append(sec);
const Wd = () => root.clientWidth - 56;
const tag = t => h('p', { cls: 'itag' }, t);

/* ---------- B: the day. Every part of the way is a thread on the Team clock: when it worked, when it stopped ---------- */
function ideaB() {
  sec.append(h('h1', { cls: 'lede c' }, d.M.machine), h('p', { cls: 'lead9' }, 'This computer, a Mac, in acme as alice. Checked 14:21.'));
  const box = h('div', { cls: 'ib' }); sec.append(box);
  const Wb = Wd(), nameW = 330, x0 = 150, x1 = Wb - nameW - 30, c = K.make(x0, x1, { now: NOW, hist: 210, t0: at(8, 0) });
  const rows = [
    { n: 'Claude Code', k: 'agent', cuts: d.hooksLost ? at(11, 2) : null, swell: [at(9, 10), at(9, 40), at(10, 20), at(10, 50)], hist: d.M.agents[0].days },
    { n: 'Codex', k: 'agent', swell: [at(13, 20)], hist: d.M.agents[1].days },
    { n: d.M.machine, k: 'here', sub: 'Huddle running since 07:58' },
    { n: 'relay.acme.dev', k: 'relay', sub: 'reached, 38 ms' },
    ...w.people.map(p => ({ n: p.person, k: 'p', p, sub: p.kind === 'away' ? `away since ${hm(p.seen)}` : p.ms.map(m => m.machine).join(', ') })),
  ];
  const Y0 = 70, pitch = 66, H = Y0 + rows.length * pitch;
  const svg = D.svg(Wb, H); box.append(svg); const ax = h('div', { cls: 'iax' }); box.append(ax); K.axis(ax, c, { y: 0 });
  const g = sv('g', {}); svg.append(g); K.lines(g, c, 30, H - 20);
  rows.forEach((r, i) => {
    const y = Y0 + i * pitch, cl = r.k === 'p' ? col(r.p.person) : 'var(--p0)';
    box.append(D.at(h('b', { cls: 'ibn' + (r.k === 'p' && r.p.kind === 'away' ? ' off' : '') }, r.n), 0, y - 11));
    if (r.hist) r.hist.slice(0, 13).forEach((n, j) => { if (n) { const [a, b] = c.cell[j]; g.append(D.fibre(`M${a + 3} ${y}H${Math.max(a + 4, b - 3)}`, cl, 5 + Math.min(4, n))) } });
    const start = r.k === 'agent' ? c.x0 : c.tx0, stop = r.cuts ? c.X(r.cuts) : r.k === 'p' && r.p.kind === 'away' ? c.X(r.p.seen) : c.nowX;
    g.append(D.fibre(`M${start} ${y}H${stop}`, cl, r.k === 'here' ? 5 : 2));
    if (r.swell) for (const s of r.swell) if (!r.cuts || s < r.cuts) g.append(D.fibre(`M${c.X(s)} ${y}H${c.X(s) + 26}`, cl, 9));
    if (r.cuts) { g.append(D.fibre(`M${stop} ${y}H${c.nowX}`, 'var(--life)', 2), sv('rect', { x: stop - 2, y: y - 12, width: 4, height: 24, rx: 2, style: 'fill:var(--ink)' })) }
    if (r.k === 'p' && r.p.kind === 'away') { g.append(D.fibre(`M${stop} ${y}H${c.nowX}`, 'var(--life)', 2), D.ring(stop, y, cl)) }
    const t = h('p', { cls: 'ibs' + (r.cuts ? ' w' : '') }, r.cuts ? 'No session has reached Huddle since 11:02.' : r.sub || (r.k === 'agent' ? 'Sessions reach Huddle.' : ''));
    box.append(D.at(t, x1 + 30, y - 12, { w: nameW }));
  });
  box.style.height = H + 'px';
  if (d.hooksLost) box.append(D.at(h('div', { cls: 'tm-wait' }, h('p', {}, 'Claude Code lost Huddle\u2019s hooks at 11:02. Until they are back, teammates do not see its sessions.'), D.btn('Put them back', () => {})), Wb - nameW, -84, { w: nameW }));
}

/* ---------- C: the map. This computer in the middle; agents on its left, teammates' computers on its right, as far
   away as they take to answer; the relay below, with the ways that go through it. ---------- */
function ideaC() {
  sec.append(h('h1', { cls: 'lede c' }, d.M.machine), h('p', { cls: 'lead9' }, 'This computer, a Mac, in acme as alice. Checked 14:21.'));
  const box = h('div', { cls: 'ic' }); sec.append(box);
  const Wb = Wd(), H = 560, cx = Wb * .42, cy = 250, svg = D.svg(Wb, H); box.append(svg);
  const g = sv('g', {}); svg.append(g);
  /* rings of answer time: 5, 50 ms */
  for (const [r, t] of [[150, '5 ms'], [300, '50 ms']]) { g.append(sv('circle', { cx, cy, r, style: 'fill:none;stroke:var(--rule);stroke-width:1' })); box.append(D.at(h('span', { cls: 'tm-t' }, t), cx + r * .72 + 6, cy - r * .7 - 18)) }
  const ag = w.agents; ag.forEach((a, i) => {
    const ang = Math.PI + (i - (ag.length - 1) / 2) * .5, R = 230, x = cx + Math.cos(ang) * R, y = cy + Math.sin(ang) * R;
    const dd = `M${x} ${y}L${cx} ${cy}`;
    if (a.state === 'cut') { const mx = x + (cx - x) * .55, my = y + (cy - y) * .55; g.append(D.fibre(`M${x} ${y}L${mx} ${my}`, 'var(--p0)', 3), D.fibre(`M${mx} ${my}L${cx} ${cy}`, 'var(--life)', 2), sv('rect', { x: mx - 2, y: my - 12, width: 4, height: 24, rx: 2, transform: `rotate(${ang * 180 / Math.PI + 90} ${mx} ${my})`, style: 'fill:var(--ink)' })) }
    else g.append(D.fibre(dd, 'var(--p0)', 3));
    g.append(sv('circle', { cx: x, cy: y, r: 5, style: 'fill:var(--p0)' }));
    box.append(D.at(h('b', { cls: 'icn' }, a.name), x - 128, y - 12, { w: 118 }));
  });
  const rx = cx + 60, ry = cy + 210;
  const ms = w.people.flatMap(p => p.ms.map(m => ({ ...m, p }))); ms.forEach((m, i) => {
    const ang = -Math.PI / 2.6 + i * (Math.PI / 1.3) / Math.max(1, ms.length - 1), R = m.online ? 120 + Math.log10(m.ms) * 120 : 330, x = cx + Math.cos(ang) * R, y = cy + Math.sin(ang) * R;
    const c = col(m.person);
    if (!m.online) { g.append(D.fibre(`M${cx} ${cy}L${x} ${y}`, 'var(--life)', 2), D.ring(x, y, c)) }
    else if (m.way === 'relay') { g.append(D.fibre(`M${cx} ${cy}Q${cx} ${ry} ${rx} ${ry}Q${x} ${ry} ${x} ${y}`, c, 2.5), sv('circle', { cx: x, cy: y, r: 5, style: `fill:${c}` })) }
    else { g.append(D.fibre(`M${cx} ${cy}L${x} ${y}`, c, 2.5), sv('circle', { cx: x, cy: y, r: 5, style: `fill:${c}` })) }
    box.append(D.at(h('span', { cls: 'icm' + (m.online ? '' : ' off') }, h('b', {}, m.machine), m.online ? ` ${m.ms} ms` : ` away since ${hm(m.seen)}`), x + 12, y - 11));
  });
  g.append(D.ring(rx, ry, 'var(--mid)', 7)); box.append(D.at(h('span', { cls: 'icr mono' }, 'relay.acme.dev'), rx - 60, ry + 12));
  g.append(sv('circle', { cx, cy, r: 9, style: 'fill:var(--p0);stroke:var(--bg);stroke-width:3' }));
  box.append(D.at(h('b', { cls: 'icn k9' }, d.M.machine), cx - 60, cy + 16));
  box.style.height = H + 'px';
  if (d.hooksLost) box.append(D.at(h('div', { cls: 'tm-wait' }, h('p', {}, 'Claude Code has not reached Huddle since 11:02: its hooks are gone.'), D.btn('Put them back', () => {})), Wb - 360, 20, { w: 360 }));
}

if (idea === 'a') HUD.ck.render(d, { idea: true }); else if (idea === 'b') ideaB(); else ideaC();
}
