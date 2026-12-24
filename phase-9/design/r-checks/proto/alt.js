'use strict';
/* Two other ideas for the same screen, drawn on the same data, for comparison only (?alt=days|trace&s=well|hooks). */
{
const C = HUD.core, D = HUD.draw, { h, sv } = C, q = new URLSearchParams(location.search);
if (q.get('dark')) document.documentElement.dataset.theme = 'dark';
const d = HUD.sample.scenario(q.get('s') || 'hooks'), way = HUD.way.read(d), ME = 'var(--p0)', HAIR = 'var(--life)';
D.TEAM = d.state.colours; D.LOOK = {};
const Wd = document.querySelector('#scroll').clientWidth - 56;
const sec = h('section', { id: 'ck' }, h('h1', { cls: 'lede c ck-h' }, d.M.machine), h('p', { cls: 'lead9 ck-lead' }, 'This computer, a Mac, in acme as alice.'));

if (q.get('alt') === 'days') {
  /* Idea B: the approved 09 picture, kept: 14 days of each agent's sessions curve into this computer; at the right, the
     settings as sentences; under them, Health as one sentence. The break is a cut on the day it happened. */
  const L = Math.round(Wd * .56), svg = D.svg(L, 360), fr = h('div', { cls: 'ck-frame alt-days' }); fr.append(svg);
  const x0 = 120, x1 = L - 120, cell = (x1 - x0) / 14, kx = L - 40, ky = 170;
  way.agents.filter(g => g.state !== 'found').forEach((g, i) => {
    const y = 60 + i * 110;
    fr.append(D.at(h('div', { cls: 'ck-agent' }, h('b', { cls: 'ck-an' }, g.name), h('span', { cls: 'ck-af' }, g.fact)), 0, y - 12, { w: 112 }));
    svg.append(D.fibre(`M${x0} ${y}H${x1}`, HAIR, 1.5));
    (g.a.days || []).forEach((n, k) => { if (n) svg.append(D.fibre(`M${x0 + k * cell + 3} ${y}H${x0 + (k + 1) * cell - 3}`, ME, Math.min(8, 2 + n))) });
    const cutDay = g.state === 'cut';
    svg.append(D.fibre(D.curve(x1, y, kx, ky, .6), cutDay ? HAIR : ME, cutDay ? 1.5 : 2.5));
    if (cutDay) svg.append(sv('rect', { x: x1 - 4, y: y - 11, width: 4, height: 22, rx: 2, class: 'ck-cut' }));
  });
  svg.append(sv('circle', { cx: kx, cy: ky, r: 7, style: `fill:${ME}` }));
  fr.append(D.at(h('div', { cls: 'ck-st' }, h('b', { cls: 'ck-sn' }, 'alice-laptop')), kx - 50, ky + 16));
  fr.style.height = '360px';
  const right = h('div', { cls: 'alt-right' },
    h('p', { cls: 'sent2' }, 'Teammates see ', h('u', {}, 'the last folder and the branch'), '. Sessions in ', h('span', { cls: 'mono' }, '~/personal'), ' stay here.'),
    h('p', { cls: 'sent2' }, 'Their agents\u2019 messages are ', h('u', {}, 'held for you'), '. acme meets at ', h('span', { cls: 'mono' }, 'relay.acme.dev'), '.'),
    h('p', { cls: 'sent2' }, 'Huddle keeps what sessions did for ', h('u', {}, '14'), ' days.'),
    h('p', { cls: 'h9' }, 'Health'), way.breaks.length ? h('div', { cls: 'tm-wait' }, h('p', {}, way.breaks[0].title), D.row(D.btn(way.breaks[0].press.label, () => {}))) : h('p', { cls: 'lead9' }, 'Everything Huddle checks works.'));
  sec.append(h('div', { cls: 'alt-cols' }, fr, right));
} else {
  /* Idea C: the trace of the last turn. One prompt's way from the agent to each teammate, with the time it passed each
     station; a break is where the trace stopped. */
  const svg = D.svg(Wd, 300), fr = h('div', { cls: 'ck-frame' }); fr.append(svg);
  const st = [['Claude Code', 'prompt sent', '14:18:04'], ['Huddle\u2019s hook', way.agents[0].state === 'cut' ? 'never called' : 'called', way.agents[0].state === 'cut' ? '' : '14:18:04'], ['Huddle', 'stored', ''], ['relay.acme.dev', 'passed', ''], ['bob-studio', 'received', '']];
  const cutAt = way.agents[0].state === 'cut' ? 1 : -1, xs = st.map((_, i) => 40 + i * (Wd - 200) / (st.length - 1)), y = 120;
  st.forEach(([n, w, t], i) => {
    const on = cutAt < 0 || i < cutAt;
    if (i) svg.append(D.fibre(`M${xs[i - 1]} ${y}H${xs[i]}`, on ? ME : HAIR, on ? 4 : 1.5));
    svg.append(on ? sv('circle', { cx: xs[i], cy: y, r: 6, style: `fill:${ME}` }) : D.ring(xs[i], y, 'var(--mid)', 5));
    fr.append(D.at(h('div', { cls: 'ck-st' }, h('b', { cls: 'ck-sn' }, n), h('span', { cls: 'ck-sc' }, on ? `${w} ${t || '14:18:04'}` : 'not reached')), xs[i] - 6, y + 16));
  });
  if (cutAt > 0) { const cx = (xs[cutAt - 1] + xs[cutAt]) / 2; svg.append(sv('rect', { x: cx - 2, y: y - 11, width: 4, height: 22, rx: 2, class: 'ck-cut' })) }
  fr.append(D.at(h('p', { cls: 'lead9' }, 'Your last prompt, at 14:18, on its way to the people in payments-api.'), 0, 30, { w: Wd }));
  fr.style.height = '300px';
  sec.append(fr);
  if (way.breaks.length) sec.append(h('div', { cls: 'tm-wait alt-b' }, h('p', {}, way.breaks[0].title), h('p', { cls: 'ck-bb' }, way.breaks[0].body), D.row(D.btn(way.breaks[0].press.label, () => {}))));
}
D.mount(sec);
}
