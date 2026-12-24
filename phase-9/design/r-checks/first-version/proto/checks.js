'use strict';
/* This computer, drawn as the way its work goes: the agents' fibres come in from the left and knot at this computer;
   one strand leaves it for the network and opens, at the right, into a fibre for each teammate's computer, in that
   person's colour, straight when it is reached directly and dipping through the relay when it is not. When all is
   well that is the whole picture: one quiet line. A break is a black cut at the place where work stops, and the words
   and the one press that mends it stand under that place. Settings stand under the part of the way they change. Every
   check hangs, on a hair, from the place it is about. Wide (900 and up): the line runs across and its four places
   head four columns. Narrow: it runs down the left edge and the places stack. */
{
const C = HUD.core, D = HUD.draw, { h, sv, hm } = C;
const CK = {}; HUD.ck = CK;
const ME = 'var(--p0)', LIFE = 'var(--life)';
let ui = {}, lastD = null;
CK.ui = () => ui;
CK.reset = o => { ui = { ...o } };

const colOf = (w, p) => `var(--p${w.st.colours[p] ?? 0})`;
const cut = (x, y, vertical = true) => sv('rect', vertical ? { x: x - 2, y: y - 11, width: 4, height: 22, rx: 2, class: 'ck9cut' } : { x: x - 11, y: y - 2, width: 22, height: 4, rx: 2, class: 'ck9cut' });
const dot = (x, y, c, r = 4) => sv('circle', { cx: x, cy: y, r, style: `fill:${c}` });
const lbl = (cls, ...k) => h('span', { cls: 'ck9l ' + cls }, ...k);
const tt = s => s.replace(/^./, c => c.toUpperCase());

/* ------------------------------------------------------------------ the line, across (900 and up) */
let ctx2;
const tw = (t, f = '600 16px Host') => { ctx2 = ctx2 || document.createElement('canvas').getContext('2d'); ctx2.font = f; return ctx2.measureText(t).width };
function across(w, box) {
  const Wb = box.clientWidth, G = 40, cw = (Wb - 3 * G) / 4, cx = [0, 1, 2, 3].map(i => i * (cw + G)), P = 26;
  const pre = ui.preview; /* what an "are you sure" would leave, drawn as it would be */
  const dead = pre === 'remove', gone = pre === 'leave' || dead, off = w.offline || gone;
  /* teammates: a row per person; with many, the people with nothing to say fold into one row */
  let rows = w.people.map(p => ({ ...p }));
  const fine = rows.filter(p => p.kind === 'direct' || p.kind === 'mixed' || p.kind === 'relay');
  if (rows.length > 7) rows = [{ agg: true, list: fine }, ...rows.filter(p => !fine.includes(p))];
  const A = w.agents, n = A.length, half = Math.max(rows.length, n, 1) - 1;
  const Y = Math.max(58, half * P / 2 + 30), kx = cx[1] + 7, sx = cx[2] + 7, ex = cx[3] - 16;
  const back = sv('g', {}), ink = sv('g', { class: 'ck9ink' }), top = sv('g', {}), L = [];
  /* agents: a row each, its name at the left, its fibre running into the knot */
  const ax = Math.min(cw * .55, Math.max(0, ...A.map(a => tw(a.name))) + 14);
  A.forEach((a, i) => {
    const y = Y + (i - (n - 1) / 2) * P, c = dead ? LIFE : ME, f = D.curve(ax, y, kx, Y, .62), mid = ax + (kx - ax) * .36;
    const name = h('span', { cls: 'ck9l pr' + (a.state === 'ok' || a.state === 'cut' ? '' : ' off') }, h('b', {}, a.name));
    L.push(D.at(name, 0, y - 11));
    if (a.state === 'cut') {
      const fore = D.curve(ax, y, kx, Y, .62);
      if (ui.mend) { back.append(D.fibre(fore, LIFE, 1.5)); ink.append(D.drawIn(D.fibre(fore, c, 2.5))); const cb = cut(mid, y); cb.classList.add('ck9fade'); top.append(cb) }
      else { ink.append(D.fibre(`M${ax} ${y}H${mid - 6}`, c, 2.5)); back.append(D.fibre(D.curve(mid + 6, y, kx, Y, .62), LIFE, 1.5)); top.append(cut(mid, y)) }
      top.append(dot(ax, y, c, 4.5));
    } else if (a.state === 'open' || a.state === 'quiet') {
      back.append(D.fibre(f, LIFE, 1.5)); top.append(D.ring(ax, y, a.state === 'open' ? c : 'var(--mid)'));
    } else {
      ink.append(D.fibre(f, c, 2.5)); top.append(dot(ax, y, c, 4.5));
      if (a.rules) top.append(sv('circle', { cx: mid, cy: y, r: 5.5, class: 'ck9gate' }));
    }
  });
  if (!n) { back.append(D.fibre(`M${ax} ${Y}H${kx}`, LIFE, 1.5)); top.append(D.ring(ax, Y, 'var(--mid)')); L.push(D.at(lbl('pr off', h('b', {}, 'No agent yet')), 0, Y - 11)) }
  /* this computer: the knot, and the one strand that leaves it */
  top.append(sv('circle', { cx: kx, cy: Y, r: 7, class: 'ck9knot' + (dead ? ' off' : '') }));
  L.push(D.at(lbl('sta', 'Huddle'), kx + 14, Y - 32));
  /* what Huddle here needs besides the strand: its window, and starting at login; each hangs below the knot, cut when it fails */
  const below = [!w.window && 'its window', w.breaks.some(b => b.key === 'login') && 'when you log in'].filter(Boolean);
  below.forEach((t, i) => { const x = kx + i * 120; back.append(D.fibre(i ? D.curve(kx, Y + 8, x, Y + 34, .3) : `M${kx} ${Y + 9}V${Y + 34}`, LIFE, 1.5)); top.append(cut(x, Y + 36, false)); L.push(D.at(lbl('sml', t), x + 18, Y + 27)) });
  if (w.offline) { ink.append(D.fibre(`M${kx} ${Y}H${kx + 44}`, ME, 5)); back.append(D.fibre(`M${kx + 56} ${Y}H${sx}`, LIFE, 2)); top.append(cut(kx + 50, Y)) }
  else ink.append(D.fibre(`M${kx} ${Y}H${sx}`, gone ? LIFE : ME, gone ? 2 : 5));
  L.push(D.at(lbl('sta', 'The network'), cx[2] - 120, Y - 32));
  const rowY = rows.map((_, i) => Y + (i - (rows.length - 1) / 2) * P);
  const lowest = Math.max(Y + 16, ...rowY, ...A.map((_, i) => Y + (i - (n - 1) / 2) * P)), rx = sx + (ex - sx) * .48, ry = Math.max(...rowY, Y) + 40;
  const relayUsed = w.M.machines.some(m => m.way === 'relay');
  const route = (m, ty, c) => {
    if (off) return back.append(D.fibre(D.curve(sx, Y, ex, ty, .5), LIFE, 1.5));
    if (m.way === 'relay') {
      const a = D.curve(sx, Y, rx, ry, .6), b = D.curve(rx, ry, ex, ty, .55), ab = a + b.replace(/^M[^C]+/, '');
      if (w.relay.kind === 'none') return back.append(D.fibre(a, LIFE, 1.5));
      if (!w.relay.ok) { ink.append(D.fibre(a, c, 2.5)); back.append(D.fibre(b, LIFE, 1.5)); return }
      return m.online ? ink.append(D.fibre(ab, c, 2.5)) : back.append(D.fibre(ab, LIFE, 1.5));
    }
    const p = D.curve(sx, Y, ex, ty, .5);
    m.online ? ink.append(D.fibre(p, c, 2.5)) : back.append(D.fibre(p, LIFE, 1.5));
  };
  rows.forEach((r, i) => {
    const y = rowY[i];
    if (r.agg) {
      const ms = r.list.flatMap(p => p.ms.map(m => ({ ...m, c: colOf(w, p.person) }))), k = ms.length;
      ms.forEach((m, j) => route(m, y + (j - (k - 1) / 2) * Math.min(1.6, 16 / k), m.c));
      L.push(D.at(h('span', { cls: 'ck9l pr' }, h('b', {}, `${r.list.length} people`), ` reached, on ${k} computers`), cx[3], y - 11));
      return;
    }
    const c = colOf(w, r.person);
    for (const m of r.ms) route(m, y, c);
    const reached = !off && r.on.length && (w.relay.ok || r.on.some(m => m.way === 'direct'));
    top.append(reached ? dot(ex, y, c, 4.5) : D.ring(ex, y, c));
    const got = r.ms.filter(m => m.online && (m.way === 'direct' || w.relay.ok)).length;
    const word = off ? '' : r.kind === 'away' ? `away since ${hm(r.seen)}` : !reached ? 'not reached now' : got < r.ms.length ? `${got} of ${r.ms.length} computers` : r.ms.length > 1 ? `${r.ms.length} computers` : '';
    L.push(D.at(h('span', { cls: 'ck9l pr' + (reached ? '' : ' off') }, h('b', {}, r.person), word ? ' ' + word : ''), cx[3], y - 11));
  });
  if (!rows.length) { back.append(D.fibre(`M${sx} ${Y}H${ex}`, LIFE, 1.5)); top.append(D.ring(ex, Y, 'var(--mid)')); L.push(D.at(lbl('pr off', h('b', {}, 'Nobody else yet')), cx[3], Y - 11)) }
  if (relayUsed && w.relay.kind !== 'none' && !off) {
    top.append(D.ring(rx, ry, w.relay.ok ? 'var(--mid)' : 'var(--ink)', 6));
    if (!w.relay.ok) top.append(cut(rx + 16, ry));
    L.push(D.at(lbl('rel mono', w.relay.name), rx, ry + 12));
  }
  if (w.relay.kind === 'none' && relayUsed && !off) { top.append(D.ring(rx, ry, 'var(--ink)', 6)); L.push(D.at(lbl('rel', 'no relay yet'), rx, ry + 12)) }
  const H = Math.max(lowest + 30, relayUsed && !off ? ry + 40 : 0, Y + 46);
  /* every check: each place lets a hair down to its column */
  const hx = [6, kx, sx, ex], hy = [Y + (n - 1) / 2 * P + 14, Y + 10, Y + 6, Math.max(...rowY, Y) + 8];
  if (ui.every) hx.forEach((x, i) => back.append(sv('line', { x1: x, x2: x, y1: hy[i], y2: H, class: 'ck9hair' })));
  const svg = D.svg(Wb, H); svg.append(back, ink, top);
  /* checking: each part inks again as it answers, so the ink comes back from the agents towards the teammates */
  if (ui.checking) { svg.classList.add('ck9run'); for (const pa of ink.children) pa.style.animationDelay = Math.round(+(pa.getAttribute('d') || 'M0').slice(1).split(/[ ,]/)[0] / Wb * 900) + 'ms' }
  box.replaceChildren(svg, ...L); box.style.height = H + 'px';
  return { cx, hx, cw };
}

/* ------------------------------------------------------------------ the columns: what each place says */
const B = (w, i) => w.breaks.filter(b => b.st === i);
function breakBlock(b) {
  const done = ui.done === b.key, code = ui.code?.key === b.key;
  if (done) return h('div', { cls: 'ck9ok', role: 'status' }, h('p', {}, b.press.done), D.lnk('Check again', () => CK.act('check')));
  const e = h('div', { cls: 'tm-wait ck9w' + (b.soft ? ' soft' : ''), 'data-k': 'b:' + b.key }, h('p', {}, b.title), h('p', { cls: 'm' }, b.body));
  if (code && ui.code.refused) e.append(h('p', { cls: 'ck9ref', role: 'status' }, `Huddle has opened its window 3 times in the last 10 minutes, so it does not open it again until 14:29. Nothing was changed: ${b.press.label} works again then.`));
  else if (code) e.append(D.wcode(ui.code.code, b.press.what, () => CK.act('hide')), D.lnk('I typed it', () => CK.act('confirm', b.key)));
  else if (b.press) e.append(h('div', { cls: 'row9' }, (b.press.window ? D.win : x => x)(D.btn(b.press.label, () => CK.act('press', b.key), b.lead ? 'k' : 'k o s')), b.more ? D.lnk(ui.copied ? 'Copied' : b.more, () => CK.act('copy')) : null));
  if (b.key === 'none' && ui.relayEdit) e.append(relayWays());
  return e;
}
const said = k => ui.saved?.key === k ? h('span', { cls: 'ck9saved', role: 'status' }, ui.saved.text, ' ', ui.saved.undo ? D.lnk('Undo', () => CK.act('undo', k)) : null) : null;
const codeFor = k => ui.code?.key === k ? D.wcode(ui.code.code, ui.code.what, () => CK.act('hide')) : null;
const S = (...k) => h('p', { cls: 'ck9s' }, ...k);

function colAgents(w) {
  const out = [...B(w, 0).map(breakBlock)];
  for (const a of w.agents) {
    if (a.state === 'cut' && !ui.done) continue;
    const days = (a.days || []).filter(Boolean).length;
    out.push(S(h('b', {}, a.name), ' ', a.state === 'open' ? null : h('span', { cls: 'm' }, a.state === 'quiet' ? 'Connected. No session has reached Huddle yet: send one prompt there.' : `Sessions on ${days} of the last 14 days${a.last ? `, the last at ${hm(a.last)}` : ''}.`)));
  }
  for (const a of w.found) {
    if (ui.connecting === a.id) {
      const cd = ui.code?.key === 'agent:' + a.id;
      out.push(h('div', { cls: 'ck9con' }, S(h('b', {}, a.name), ' ', h('span', { cls: 'm' }, 'Connecting changes one file:')), h('ul', { cls: 'ck9chg' }, a.files.map(f => h('li', {}, h('span', { cls: 'mono' }, f.path), ' ' + f.what))),
        cd ? [D.wcode(ui.code.code, `Once connected, teammates in your projects see ${a.name}\u2019s sessions and can write to them.`, () => CK.act('hide')), D.lnk('I typed it', () => CK.act('confirm', 'agent:' + a.id))]
          : h('div', { cls: 'row9' }, D.win(D.btn(`Connect ${a.name}`, () => CK.act('connect-go', a.id), w.breaks.some(b => b.lead) ? 'k o s' : 'k s')), D.lnk('Not now', () => CK.act('connect-no')))));
    } else out.push(S(h('span', { cls: 'm' }, `${a.name} is here too. `), D.win(D.lnk('Connect it', () => CK.act('connect', a.id), { 'aria-label': 'Connect ' + a.name }))));
  }
  if (ui.saved?.key === 'gemini') out.push(S(said('gemini')));
  const s = w.M.settings;
  out.push(S('Claude Code sessions started without Huddle are ', D.pick(s.share_unmanaged ? 'shown' : 'not shown', [[false, 'not shown'], [true, 'shown']], v => CK.set('share_unmanaged', v), 'Sessions started without Huddle'), ' to teammates.', said('share_unmanaged')), codeFor('share_unmanaged'));
  if (w.missing.length) out.push(h('p', { cls: 'ck9nf' }, `Not found here: ${w.missing.map(a => a.name).join(', ')}.`));
  return out;
}
function colHere(w) {
  const s = w.M.settings, out = [...B(w, 1).map(breakBlock)], ver = `Huddle ${w.M.version}`;
  if (w.M.service && !w.offline) out.push(S(h('span', { cls: 'm' }, `${ver} runs here and starts when you log in.`)));
  if (ui.folders) out.push(folders(w));
  else out.push(S(s.folders_off.length ? ['Sessions in ', ...s.folders_off.flatMap((f, i) => [i ? ', ' : '', h('span', { cls: 'mono' }, f)]), ' stay on this computer. '] : 'Every folder\u2019s sessions can reach teammates. ', D.lnk(s.folders_off.length ? 'Change' : 'Keep one here', () => CK.act('folders')), said('folder')), codeFor('folder'));
  out.push(S('It keeps what sessions did for ', D.num(s.activity_keep_days, 'Days what sessions did is kept', v => CK.set('activity.keep_days', v), { min: 1, max: 365 }), ' days, and the turns of sessions you were in for ', D.num(s.history_keep_days, 'Days the turns are kept', v => CK.set('history.keep_days', v), { min: 0, max: 3650 }), ` days: ${size(w.M.history_bytes)} now. `, ui.keep ? null : D.lnk('More', () => CK.act('keep')), said('keep')));
  if (ui.keep) out.push(h('div', { cls: 'ck9fold' },
    S('At most ', D.num(s.max_events, 'Events kept', v => CK.set('activity.max_events', v), { min: 1000, max: 1000000, wide: 1 }), ' events. Two sessions are changing the same file when they touch it within ', D.num(s.overlap_minutes, 'Minutes', v => CK.set('activity.overlap_minutes', v), { min: 1, max: 1440 }), ' minutes.'),
    S('A debug log is ', D.pick(s.debug_log ? 'written' : 'not written', [[false, 'not written'], [true, 'written']], v => CK.set('debug_log', v), 'Debug log'), '.', said('debug_log')),
    w.st.os === 'mac' ? S('Huddle shows in the menu bar: ', D.pick(s.tray ? 'yes' : 'no', [[true, 'yes'], [false, 'no']], v => CK.set('tray', v), 'Menu bar'), '.') : null,
    ui.sure === 'turns' ? D.sure('Delete the turns of every session you were in, from this computer?', 'Copies on teammates\u2019 computers stay.', 'Delete them', () => CK.act('turns-go'), 'Keep them', () => CK.act('sure-no'))
      : S(D.lnk('Delete the turns now', () => CK.act('turns'))), D.lnk('Less', () => CK.act('keep'))));
  out.push(S(h('span', { cls: 'm' }, `The record of approvals: ${w.M.record.count} requests since ${D.day(w.M.record.since)}, each signed. `), D.lnk('Read it', () => {})));
  return out;
}
function colNet(w) {
  const s = w.M.settings, R = w.relay, out = [...B(w, 2).map(breakBlock)];
  const rcode = ui.code?.key === 'relay';
  if (R.kind !== 'none' || !w.breaks.some(b => b.key === 'none')) {
    const now = R.kind === 'own' ? [D.lnk(R.name, () => CK.act('relay'), { cls: 'pick mono', 'aria-label': `The team\u2019s relay: ${R.name}. Change` }), ', our own server'] : R.kind === 'here' ? [h('span', { cls: 'mono' }, R.name), ', one of our computers'] : ['no relay: they do not connect'];
    out.push(S('When two of acme\u2019s computers cannot reach each other directly, they meet at ', ...now, '. This is for the whole team.', said('relay')));
  }
  if (ui.relayEdit && R.kind !== 'none') out.push(relayWays());
  if (rcode) out.push(D.wcode(ui.code.code, `Every computer in acme goes through ${ui.relayEdit?.url || 'this relay'} when it cannot reach another directly. Huddle starts again to use it.`, () => CK.act('hide')), D.lnk('I typed it', () => CK.act('confirm', 'relay')));
  if (ui.restarting) out.push(h('div', { cls: 'ck9ok', role: 'status' }, h('p', {}, 'Huddle is starting again on this computer, to use relay2.acme.dev. This page comes back by itself.')));
  out.push(S('Huddle ', D.pick(s.lan ? 'looks' : 'does not look', [[true, 'looks'], [false, 'does not look']], v => CK.set('lan', v), 'Local network'), ' for teammates on this local network.', said('lan')), codeFor('lan'));
  out.push(w.d.portTaken ? S(h('span', { cls: 'm' }, `Teammates reach this computer on port ${w.M.udp + 1}: ${w.M.udp} was taken. `), D.lnk('Choose a port', () => {}))
    : S(h('span', { cls: 'm' }, `Teammates reach this computer on ${s.port ? 'port ' + s.port : 'any free port'}. `), D.lnk(s.port ? 'Use any free port' : 'Choose a port', () => {})));
  return out;
}
function colTeam(w) {
  const s = w.M.settings, out = [...B(w, 3).map(breakBlock)];
  const IN = { accept: 'delivered', hold: 'held for you', refuse: 'refused' }, ex = Object.entries(s.inbound_people || {}).filter(([, v]) => v !== s.inbound);
  out.push(S('Messages from teammates\u2019 agents to yours are ', D.pick(IN[s.inbound], Object.entries(IN), v => CK.set('inbound', v), 'Messages from teammates\u2019 agents'), '.', ex.length ? ' ' + ex.map(([n, v]) => `${n}\u2019s are ${IN[v]}.`).join(' ') : '', said('inbound')), codeFor('inbound'));
  out.push(S('Teammates see ', D.pick(s.share_paths ? 'the full path' : 'the last folder and the branch', [[false, 'the last folder and the branch'], [true, 'the full path']], v => CK.set('share_paths', v), 'What teammates see'), ' of where your sessions run.', said('share_paths')), codeFor('share_paths'));
  out.push(S('Access you give lasts at most ', D.num(s.grants_max_hours, 'Longest access, in hours', v => CK.set('grants.max_hours', v), { min: 1, max: 24 }), ' hours.', said('grants.max_hours')), codeFor('grants.max_hours'));
  const away = w.people.filter(p => p.kind === 'away');
  if (away.length && !w.offline) {
    const p = away[0], tr = ui.peer;
    out.push(S(h('span', { cls: 'm' }, `${p.person} is away since ${hm(p.seen)}: that is ${p.person}\u2019s computer, not a fault here. `),
      tr === 'trying' ? h('span', { cls: 'm', role: 'status' }, `Trying ${p.ms[0].machine}\u2026`) : tr === 'none' ? h('span', { cls: 'did9', role: 'status' }, `${p.ms[0].machine} did not answer in 10 s.`) : D.lnk(`Try to reach ${p.person} now`, () => CK.act('peer'))));
  }
  if (!w.people.length) out.push(S(h('span', { cls: 'm' }, 'Nobody else is in acme yet. '), D.lnk('Invite someone', () => {})));
  return out;
}
const size = b => !b ? 'nothing' : b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b >= 1e6 ? Math.round(b / 1e6) + ' MB' : Math.round(b / 1e3) + ' KB';

/* the folder kept on this computer */
function folders(w) {
  const s = w.M.settings, seen = w.M.folders_seen.filter(f => !s.folders_off.includes(f));
  return h('div', { cls: 'ck9fold' }, S('Sessions in these folders stay on this computer: ', ...s.folders_off.flatMap((f, i) => [i ? ', ' : '', h('span', { cls: 'mono' }, f)]), '.'),
    S(h('span', { cls: 'm' }, 'Keep another one here:')),
    h('div', { cls: 'opts9 big', role: 'group', 'aria-label': 'Folders your sessions ran in' }, seen.map(f => h('button', { cls: 'mono', 'aria-pressed': String(ui.folderPick === f), on: () => CK.act('folder-pick', f) }, f))),
    D.field('sm mono', 'A folder\u2019s full path', { placeholder: 'or type its full path', max: 4096 }),
    h('div', { cls: 'row9' }, D.btn('Keep it here', () => CK.act('folder-go'), 'k s'), D.lnk('Done', () => CK.act('folders'))));
}
/* the team's meeting point: one of our computers, our own server, or none yet */
function relayWays() {
  const r = ui.relayEdit, O = [['here', 'One of our computers', 'Huddle on it carries the traffic of acme\u2019s computers, and only theirs. It must stay on, where everyone can reach it.'], ['own', 'Our own server', 'A relay set up once for everyone. Paste its address.'], ['none', 'None yet', 'Only computers that reach each other directly connect.']];
  const box = h('div', { cls: 'ck9ways', role: 'radiogroup', 'aria-label': 'The team\u2019s relay' });
  const svg = D.svg(22, 10); box.append(svg);
  for (const [k, t, m] of O) box.append(h('button', { role: 'radio', 'aria-checked': String(r.kind === k), cls: 'ck9opt' + (r.kind === k ? ' on' : ''), on: () => CK.act('way', k) }, h('b', {}, t), h('span', {}, m)));
  if (r.kind === 'own') box.append(h('div', { cls: 'ck9addr' }, S('Its address: ', D.field('sm mono ra9in', 'The relay\u2019s address', { value: r.url, placeholder: 'relay.example.org' }), ' ', D.btn('Test it', () => CK.act('relay-test'), 'k o s')),
    r.test === 'ok' ? h('p', { cls: 'did9', role: 'status' }, `Reached ${r.url} in 41 ms. It answers as Huddle\u2019s relay.`) : r.test === 'bad' ? h('p', { cls: 'bad', role: 'status' }, `${r.url} did not answer.`) : null));
  if (r.kind === 'here') box.append(S('Teammates reach it at ', D.field('sm mono ra9in', 'The address teammates reach it at', { value: '203.0.113.7:3340' }), '.'));
  const ok = r.kind && !(r.kind === 'own' && r.test !== 'ok');
  box.append(h('div', { cls: 'row9' }, ok ? D.win(D.btn('Use it', () => CK.act('relay-use'), 'k s')) : null, D.lnk('Cancel', () => CK.act('relay'))));
  requestAnimationFrame(() => { const bs = [...box.querySelectorAll('.ck9opt')]; if (!bs.length) return; const b0 = box.getBoundingClientRect(), ys = bs.map(b => b.getBoundingClientRect().top - b0.top + 13), Hh = ys.at(-1) + 4; svg.setAttribute('height', Hh); svg.replaceChildren(...bs.map((b, i) => D.fibre(`M2 2C2 ${ys[i] - 6} 6 ${ys[i]} 20 ${ys[i]}`, r.kind === O[i][0] ? ME : 'var(--bar)', r.kind === O[i][0] ? 2.5 : 1.2)), dot(2, 2, 'var(--mid)', 2.5)) });
  return box;
}

/* ------------------------------------------------------------------ every check, hanging from its place */
const KIND = { ok: 'works', info: 'a fact', unknown: 'could not be checked', problem: 'does not work' };
function checkList(w, i) {
  const cs = w.checks[i], ul = h('ul', { cls: 'ck9cl', 'aria-label': ['Checks of the agents', `Checks of ${w.machine}`, 'Checks of the network', 'Checks of teammates\u2019 computers'][i] });
  let group = null;
  for (const c of cs) {
    const g = c.agent || c.person || null;
    if (g && g !== group) { ul.append(h('li', { cls: 'ck9g' }, h('b', {}, g))); group = g }
    const st = c.state === 'problem' && c.person ? 'unknown' : c.state; /* a teammate's computer that does not answer is not a fault here */
    ul.append(h('li', { cls: 'ck9c ' + st, 'data-st': st, 'data-c': c.person ? colOf(w, c.person) : null }, h('span', { cls: 'sr' }, KIND[st] + ': '), h('b', {}, c.name + (c.sub ? ' ' : ''), c.sub ? h('span', { cls: 'mono' }, c.sub) : null), h('span', { cls: 'sr' }, '. '), h('span', { cls: 'mono d' }, c.detail)));
  }
  return ul;
}
/* the marks of a list, on the hair, once laid out */
function marks(ul, colour) {
  const svg = D.svg(14, 10); svg.classList.add('ck9marks'); ul.prepend(svg);
  requestAnimationFrame(() => { const r0 = ul.getBoundingClientRect(), ink = [];
    for (const li of ul.querySelectorAll('.ck9c')) { const y = li.getBoundingClientRect().top - r0.top + 11, s = li.dataset.st;
      ink.push(s === 'ok' ? dot(7, y, li.dataset.c || colour, 3.6) : s === 'info' ? dot(7, y, 'var(--dot)', 2.4) : s === 'unknown' ? D.ring(7, y, 'var(--mid)', 4) : cut(7, y, false)) }
    svg.setAttribute('height', r0.height); svg.replaceChildren(sv('line', { x1: 7, x2: 7, y1: 0, y2: r0.height, class: 'ck9hair' }), ...ink) });
}

/* ------------------------------------------------------------------ the screen */
CK.render = (d, o = {}) => {
  lastD = d;
  const w = HUD.way.read(d), root = C.$('#p9'), narrow = root.clientWidth < 900;
  const sec = h('section', { id: 'comp', cls: 'ck9' + (narrow ? ' n' : '') + (ui.every ? ' every' : '') });
  const nb = w.breaks.filter(b => !b.soft && ui.done !== b.key).length;
  sec.append(h('h1', { cls: 'lede c' }, w.machine));
  sec.append(h('p', { cls: 'lead9' }, `This computer, a Mac, in acme as alice. Key `, h('span', { cls: 'mono' }, w.M.key), '.'));
  const chk = ui.checking ? h('span', { role: 'status' }, 'Checking\u2026') : h('span', {}, `Checked ${hm(d.Doc.at)}. `, h('span', { cls: nb ? 'w' : '' }, nb ? (nb === 1 ? 'One thing waits for you, under the line.' : `${nb} things wait for you, under the line.`) : w.breaks.length ? 'Everything else works.' : 'Everything works.'));
  const tools = [D.lnk('Check again', () => CK.act('check')), D.lnk(ui.every ? 'Back to the settings' : 'Every check', () => CK.act('every'), { 'aria-expanded': String(!!ui.every) })];
  if (ui.every) tools.push(D.lnk(ui.copied === 'report' ? 'Copied' : 'Copy the report', () => CK.act('report')));
  sec.append(h('p', { cls: 'ck9chk' }, chk, ...tools));
  if (ui.every) sec.append(h('p', { cls: 'ck9help' }, ui.copied === 'report' ? 'The report is copied: paste it to whoever helps you. It names this computer, its agents and teammates\u2019 computers, and the addresses they reach it at; nothing of what your sessions said.' : 'Each check hangs from the part of the way it is about. The words under each name are Huddle\u2019s own, for whoever helps you.'));
  const cols = [colAgents, colHere, colNet, colTeam];
  if (!narrow) {
    const way = h('div', { cls: 'ck9way', role: 'img', 'aria-label': describe(w) }); sec.append(way);
    const grid = h('div', { cls: 'ck9cols' }); sec.append(grid);
    root.replaceChildren(sec);
    const g = across(w, way);
    grid.style.gridTemplateColumns = `repeat(4, ${g.cw}px)`;
    cols.forEach((f, i) => {
      const c = h('div', { cls: 'ck9col', 'data-col': i });
      if (ui.every) { const ul = checkList(w, i); c.append(...B(w, i).map(breakBlock), ul); c.style.marginLeft = (g.hx[i] - g.cx[i] - 7) + 'px'; marks(ul, ME) }
      else c.append(...f(w));
      grid.append(c);
    });
  } else {
    root.replaceChildren(sec);
    down(w, sec, cols);
  }
  sec.append(foot(w));
  if (o.after) o.after();
};
/* the line, said in words, for a screen reader: where it goes and where it stops */
function describe(w) {
  const ok = w.agents.filter(a => a.state === 'ok'), t = [ok.length ? `${C.list(ok.map(a => a.name))} ${ok.length > 1 ? 'reach' : 'reaches'} Huddle on ${w.machine}` : `No agent reaches Huddle on ${w.machine} yet`];
  for (const b of w.breaks) t.push(b.title);
  t.push(w.offline ? 'This computer reaches no teammate.' : `${w.machine} reaches ${w.people.filter(p => p.on.length).map(p => p.person).join(', ') || 'no teammate'}${w.relay.kind === 'own' ? `, some through ${w.relay.name}` : ''}.`);
  return t.join('. ').replace(/\.\./g, '.');
}
function foot(w) {
  const f = h('div', { cls: 'ck9foot' });
  if (ui.sure === 'leave') f.append(D.sure('Leave acme on this computer?', `Teammates stop seeing ${w.machine} and its sessions; the line ends here, as drawn. To come back you need the link or four words.`, 'Leave acme', () => {}, 'Stay', () => CK.act('sure-no')));
  else if (ui.sure === 'remove') f.append(D.sure('Take Huddle off this computer?', 'Huddle comes out of Claude Code and Codex and no longer starts when you log in. This page closes. Your team stays on this computer: set Huddle up again and it is back as it was.', 'Take Huddle off', () => {}, 'Keep it', () => CK.act('sure-no')));
  else f.append(h('p', {}, D.lnk('Leave acme', () => CK.act('leave')), D.lnk('Take Huddle off this computer', () => CK.act('remove')), h('span', { cls: 'm' }, `Huddle ${w.M.version}. Type: Host Grotesk and Spline Sans Mono, SIL Open Font License 1.1.`)));
  return f;
}

/* ------------------------------------------------------------------ the line, down (under 900) */
function down(w, sec, cols) {
  const wrap = h('div', { cls: 'ck9down' }), svg = D.svg(40, 10); svg.classList.add('ck9gut'); wrap.append(svg); sec.append(wrap);
  const stations = [];
  /* 0: the agents, a row each */
  const s0 = h('div', { cls: 'ck9st', 'data-st': 0 });
  s0.append(h('ul', { cls: 'ck9ag' }, w.agents.map(a => h('li', { 'data-a': a.id, cls: a.state }, h('b', {}, a.name)))));
  stations.push(s0);
  const s1 = h('div', { cls: 'ck9st', 'data-st': 1 }, h('h2', { cls: 'ck9sh' }, 'Huddle')); stations.push(s1);
  const s2 = h('div', { cls: 'ck9st', 'data-st': 2 }, h('h2', { cls: 'ck9sh' }, w.relay.kind === 'none' ? 'The network' : h('span', {}, 'The network, and ', h('span', { cls: 'mono' }, w.relay.name)))); stations.push(s2);
  const s3 = h('div', { cls: 'ck9st', 'data-st': 3 });
  const rows = w.people.length > 7 ? [{ agg: true, list: w.people.filter(p => p.kind !== 'away' && p.kind !== 'cut') }, ...w.people.filter(p => p.kind === 'away' || p.kind === 'cut')] : w.people;
  s3.append(h('ul', { cls: 'ck9pp' }, rows.length ? rows.map(r => r.agg ? h('li', { 'data-agg': 1 }, h('b', {}, `${r.list.length} people`), ` ${r.list.reduce((n, p) => n + p.ms.length, 0)} computers`)
    : h('li', { 'data-p': r.person, cls: r.kind }, h('b', {}, r.person), ' ', h('span', {}, w.offline ? '' : r.kind === 'away' ? `away since ${hm(r.seen)}` : r.kind === 'cut' || (!w.relay.ok && r.kind === 'relay') ? 'not reached now' : r.ms.map(m => m.machine + (m.way === 'relay' ? ' through the relay' : '')).join(', ')))) : h('li', { cls: 'away' }, h('b', {}, 'Someone new'))));
  stations.push(s3);
  stations.forEach((s, i) => { if (ui.every) { const ul = checkList(w, i); s.append(...B(w, i).map(breakBlock), ul); marks(ul, ME) } else s.append(...cols[i](w)); wrap.append(s) });
  /* the gutter, once laid out */
  requestAnimationFrame(() => {
    const r0 = wrap.getBoundingClientRect(), Y = e => e.getBoundingClientRect().top - r0.top, X = 12, gx = 30, back = sv('g', {}), ink = sv('g', {}), top = sv('g', {});
    const agY = [...s0.querySelectorAll('.ck9ag li')].map(li => Y(li) + 13), yk = Y(s1.querySelector('.ck9sh')) + 15, y2 = Y(s2.querySelector('.ck9sh')) + 14;
    const pr = [...s3.querySelectorAll('.ck9pp li')].map(li => ({ y: Y(li) + 12, li }));
    const yEnd = pr.length ? pr.at(-1).y : y2 + 40;
    const na = w.agents.length;
    w.agents.forEach((a, i) => {
      const ay = agY[i], x = X + (i - (na - 1) / 2) * 6, into = `C${x} ${yk - 8} ${X} ${yk - 6} ${X} ${yk}`;
      const head = `M${gx} ${ay}C${x + 8} ${ay} ${x} ${ay + 2} ${x} ${ay + 12}`, f = head + `V${yk - 20}` + into;
      if (a.state === 'cut') {
        if (ui.mend) { back.append(D.fibre(f, LIFE, 1.5)); ink.append(D.drawIn(D.fibre(f, ME, 2.5))); const cb = sv('rect', { x: x - 7, y: ay + 18, width: 14, height: 4, rx: 2, class: 'ck9cut ck9fade' }); top.append(cb) }
        else { ink.append(D.fibre(head + `V${ay + 16}`, ME, 2.5)); back.append(D.fibre(`M${x} ${ay + 26}V${yk - 20}` + into, LIFE, 1.5)); top.append(sv('rect', { x: x - 7, y: ay + 18, width: 14, height: 4, rx: 2, class: 'ck9cut' })) }
        top.append(dot(gx, ay, ME, 4.5));
      } else if (a.state === 'open' || a.state === 'quiet') { back.append(D.fibre(f, LIFE, 1.5)); top.append(D.ring(gx, ay, a.state === 'quiet' ? 'var(--mid)' : ME)) }
      else { ink.append(D.fibre(f, ME, 2.5)); top.append(dot(gx, ay, ME, 4.5)); if (a.rules) top.append(sv('circle', { cx: x, cy: (ay + yk) / 2, r: 5, class: 'ck9gate' })) }
    });
    top.append(sv('circle', { cx: X, cy: yk, r: 7, class: 'ck9knot' }));
    if (w.offline) { ink.append(D.fibre(`M${X} ${yk}V${yk + 34}`, ME, 5)); back.append(D.fibre(`M${X} ${yk + 44}V${yEnd - 26}`, LIFE, 2)); top.append(cut(X, yk + 39, false)) }
    else ink.append(D.fibre(`M${X} ${yk}V${Math.max(y2, yEnd - 26)}`, ME, 5));
    if (w.relay.kind !== 'none') { back.append(D.fibre(`M${X} ${y2 - 18}C${X} ${y2 - 4} ${gx - 6} ${y2} ${gx - 6} ${y2}`, 'var(--bar)', 1.2)); top.append(D.ring(gx - 6, y2, w.relay.ok && !w.offline ? 'var(--mid)' : 'var(--ink)', 5)) }
    pr.forEach(({ y, li }, i) => {
      const p = w.people.find(q => q.person === li.dataset.p), c = p ? colOf(w, p.person) : ME, from = Math.max(yk + 10, y - 30);
      const f = `M${X} ${from}C${X} ${y - 6} ${X + 6} ${y} ${gx} ${y}`;
      const okp = p && !w.offline && p.on.length && (w.relay.ok || p.on.some(m => m.way === 'direct'));
      if (li.dataset.agg) { ink.append(D.fibre(f, ME, 2.5)); top.append(dot(gx, y, ME)); return }
      if (!okp) { back.append(D.fibre(f, LIFE, 1.5)); top.append(D.ring(gx, y, p ? c : 'var(--mid)')); return }
      ink.append(D.fibre(f, c, 2.5)); top.append(dot(gx, y, c, 4.5));
      if (p.ms.some(m => m.way === 'relay')) top.append(D.ring(X + 6, y - 9, 'var(--mid)', 3));
    });
    const Hh = wrap.offsetHeight; svg.setAttribute('height', Hh); svg.replaceChildren(back, ink, top);
  });
}

/* ------------------------------------------------------------------ what presses do (in the prototype: change the sample) */
const RAISE = { inbound: v => v === 'accept', share_paths: v => v, share_unmanaged: v => v, lan: v => v, 'grants.max_hours': (v, o) => v > o };
const KEYOF = { 'activity.keep_days': 'keep', 'history.keep_days': 'keep', 'activity.max_events': 'keep', 'activity.overlap_minutes': 'keep' };
const FIELD = { inbound: 'inbound', share_paths: 'share_paths', share_unmanaged: 'share_unmanaged', lan: 'lan', 'grants.max_hours': 'grants_max_hours', 'activity.keep_days': 'activity_keep_days', 'history.keep_days': 'history_keep_days', 'activity.max_events': 'max_events', 'activity.overlap_minutes': 'overlap_minutes', debug_log: 'debug_log', tray: 'tray' };
const WHAT = { inbound: 'Delivered means teammates\u2019 agents reach yours without asking you first.', share_paths: 'The full path shows teammates in your projects every folder above your repositories.', share_unmanaged: 'Shown means teammates in your projects see sessions you started without Huddle.', lan: 'Looking shows this computer to others on this local network. Keys are still needed to reach it.', 'grants.max_hours': 'Longer access lets teammates act in your sessions for longer.' };
CK.set = (k, v) => {
  const s = lastD.M.settings, f = FIELD[k], old = s[f];
  if (RAISE[k] && RAISE[k](v, old)) { ui.code = { key: k, code: 'K7QM', what: WHAT[k], set: () => { s[f] = v } }; ui.saved = null; return CK.draw() }
  s[f] = v; ui.code = null; ui.saved = { key: KEYOF[k] || k, text: 'Saved.', undo: () => { s[f] = old } }; CK.draw();
};
CK.act = (a, k) => {
  const d = lastD;
  if (a === 'press') { const b = HUD.way.read(d).breaks.find(x => x.key === k); if (b.key === 'none') { ui.relayEdit = { kind: null, url: '', test: null }; return CK.draw() } if (b.press.window) ui.code = { key: k, code: 'K7QM', what: b.press.what }; else if (b.key === 'relay') { ui.checking = true; CK.draw(); setTimeout(() => { ui.checking = false; CK.draw() }, 1800); return } else ui.done = k; }
  if (a === 'confirm') { const c = ui.code; ui.code = null; if (c?.set) { c.set(); ui.saved = { key: c.key, text: 'Saved.', undo: null } } else if (k === 'relay') { ui.relayEdit = null; ui.restarting = true } else if (k?.startsWith('agent:')) { ui.connecting = null; ui.saved = { key: 'gemini', text: 'Gemini CLI is connected. Restart its open sessions.' }; const g = d.M.agents.find(x => x.id === 'gemini'); g.state = 'connected'; g.days = Array(14).fill(0); g.last = null } else { ui.done = k; ui.mend = true } }
  if (a === 'hide') ui.code = null;
  if (a === 'undo') { ui.saved?.undo?.(); ui.saved = { key: k, text: 'Back as it was.', undo: null } }
  if (a === 'every') { ui.every = !ui.every; ui.copied = null }
  if (a === 'report' || a === 'copy') ui.copied = a === 'report' ? 'report' : true;
  if (a === 'check') { ui.checking = true; ui.done = null; ui.mend = null; CK.draw(); setTimeout(() => { ui.checking = false; CK.draw() }, 1600); return }
  if (a === 'folders') { ui.folders = !ui.folders; ui.folderPick = null }
  if (a === 'folder-pick') ui.folderPick = k;
  if (a === 'folder-go') { const f = ui.folderPick || '~/code/storefront'; d.M.settings.folders_off.push(f); ui.folders = false; ui.saved = { key: 'folder', text: `Saved: sessions in ${f} stay here.`, undo: () => {} } }
  if (a === 'keep') ui.keep = !ui.keep;
  if (a === 'turns') ui.sure = 'turns';
  if (a === 'turns-go') { ui.sure = null; d.M.history_bytes = 0; ui.saved = { key: 'keep', text: 'Deleted. Copies on teammates\u2019 computers stay.' } }
  if (a === 'relay') ui.relayEdit = ui.relayEdit ? null : { kind: 'own', url: d.state.relay.url || '', test: null };
  if (a === 'way') { ui.relayEdit = { ...ui.relayEdit, kind: k, test: null } }
  if (a === 'relay-test') { ui.relayEdit.url = 'relay2.acme.dev'; ui.relayEdit.test = 'ok' }
  if (a === 'relay-use') ui.code = { key: 'relay', code: '4R2X' };
  if (a === 'connect') ui.connecting = k;
  if (a === 'connect-no') ui.connecting = null;
  if (a === 'connect-go') ui.code = { key: 'agent:' + ui.connecting, code: 'P6JR' };
  if (a === 'peer') { ui.peer = 'trying'; CK.draw(); setTimeout(() => { ui.peer = 'none'; CK.draw() }, 1800); return }
  if (a === 'leave' || a === 'remove') { ui.sure = a; ui.preview = a }
  if (a === 'sure-no') { ui.sure = null; ui.preview = null }
  CK.draw();
};
CK.draw = () => { if (lastD) CK.render(lastD) };
/* what opens takes the focus, so keyboard and screen reader land where the page changed */
const OPENS = { press: '.wc strong, .ck9ways button, .ck9ok .lnk', confirm: '.ck9ok .lnk, .ck9saved .lnk, .ck9saved', relay: '.ck9ways button', folders: '.opts9 button', connect: '.ck9con button', 'connect-go': '.ck9con .wc strong', 'relay-use': '.wc strong', leave: '.sure .k.o', remove: '.sure .k.o', turns: '.sure .k.o', keep: '.ck9fold input', every: '.ck9cl' };
const act0 = CK.act;
CK.act = (a, k) => { act0(a, k); const q = OPENS[a]; if (!q) return; const e = document.querySelector('#comp ' + q.split(', ').join(', #comp ')); if (e) { if (!e.matches('button,input,a')) e.tabIndex = -1; e.focus({ preventScroll: false }) } };
}
