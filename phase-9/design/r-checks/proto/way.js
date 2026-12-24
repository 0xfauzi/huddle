'use strict';
/* The way this computer's work goes, read from what Huddle says (GET /api/computer, GET /api/health, HUD.state):
   the agents, Huddle here, what leaves this computer, the relay, and each teammate's computer. Five places; each break,
   each setting and each of Huddle's own checks belongs to one of them. Nothing here draws. */
{
const W = {}; HUD.way = W;
const C = HUD.core;

/* Which place a doctor check is about, its plain name, and a plain word for what it found. The daemon should send a
   place and a stable id with each check (DESIGN.md, "Daemon"); until then the names are matched here. */
const PLAIN = [
  [/^version$/, 'huddle', 'Its version', c => c.detail.replace(/^huddle\s+/, '').replace(/ on .*/, '')],
  [/^program$/, 'huddle', 'Where it is installed', c => c.detail],
  [/^daemon$/, 'huddle', 'It runs', c => c.state === 'ok' ? 'runs and answers' : 'does not answer'],
  [/^daemon version$/, 'huddle', 'It runs the version installed', c => c.state === 'ok' ? 'the same' : 'an older one'],
  [/^login service$/, 'huddle', 'It starts when you log in', c => c.state === 'ok' ? 'yes' : 'no'],
  [/^helper$/, 'huddle', 'It can open its window', c => c.state === 'ok' ? 'yes' : 'no: no one is at this computer\u2019s screen'],
  [/^approval record$/i, 'huddle', 'The record of approvals is whole', c => c.state === 'ok' ? 'yes, every row signed' : 'no'],
  [/^state$/, 'huddle', 'Where it keeps its files', () => '~/.huddle'],
  [/^screen$/, 'huddle', 'A screen answers', c => c.state === 'ok' ? 'yes' : 'no'],
  [/^page$/, 'huddle', 'This page', () => 'at this computer\u2019s own addresses only'],
  [/^folders off$/, 'out', 'Folders that stay here', c => c.detail.replace(/ folder\(s\) kept off the network/, ' kept off the network')],
  [/^relay https?:\/\/(.*)$/, 'net', 'The team\u2019s relay answers', c => c.state === 'ok' ? 'yes, as Huddle\u2019s relay for acme only' : 'no: it did not answer in 5 s'],
  [/^daemon\u2019s relay$/, 'net', 'This computer is on the relay', c => c.state === 'ok' ? 'yes' : 'no'],
  [/^relay$/, 'net', 'The team\u2019s relay', () => 'none yet'],
  [/^address lookup$/, 'net', 'No public server is asked', () => 'none is'],
  [/^direct addresses$/, 'net', 'Addresses teammates reach', c => c.state === 'problem' ? 'none: no network' : c.detail.replace(/^teammates reach this computer at /, '')],
  [/^local-network discovery$/, 'net', 'It looks for teammates on this network', c => /on/.test(c.detail) ? 'yes' : 'no'],
  [/^UDP port$/, 'net', 'The port teammates reach', c => (c.detail.match(/port (\d+)/) || [])[1] + (/taken/.test(c.detail) ? ', because ' + c.detail.match(/\((\d+) was taken/)[1] + ' was taken' : '')],
  [/^team$/, 'team', 'In acme as alice', () => 'yes'],
  [/^([a-z]+)\/(.+)$/, 'team', null, null],
  [/^(.+): program$/, 'agent', 'It is installed', c => c.detail.replace(/ \(.*/, '')],
  [/^(.+): hooks$/, 'agent', 'Huddle\u2019s hooks in its settings', c => c.state === 'ok' ? 'there' : 'gone'],
  [/^(.+): MCP entry$/, 'agent', 'Huddle\u2019s tools', c => c.state === 'ok' ? 'there' : 'gone'],
  [/^(.+): status line$/, 'agent', 'Huddle\u2019s status line', () => 'shown'],
  [/^(.+): trust$/, 'agent', 'It trusts Huddle\u2019s hooks', c => c.state === 'ok' ? 'yes' : 'not yet'],
  [/^(.+): approval gate$/, 'agent', 'The rules before it acts', c => c.state === 'ok' ? 'hold in payments-api' : 'do not hold in payments-api'],
  [/^(.+): last hook$/, 'agent', 'Last heard from it', c => c.detail.replace(/^\w+ event /, '')],
  [/^(.+): hosted by$/, 'agent', 'Where it runs', c => c.detail],
  [/^not found here$/, 'agents', 'Not found here', c => c.detail],
  [/^hook events$/, 'agents', 'Any agent heard from', () => 'none yet'],
];
const AGENT_OF = { 'Claude Code': 'claude', Codex: 'codex', 'Gemini CLI': 'gemini' };
const markOf = s => s === 'ok' ? 'ok' : s === 'info' ? 'fact' : s === 'unknown' ? 'unknown' : 'bad';

W.read = d => {
  const M = d.M, S = d.state, s = M.settings, now = d.now, hm = C.hm;
  const way = { d, M, S, now, agents: [], rows: [], breaks: [], notes: [], checks: { agents: [], huddle: [], out: [], net: [], team: [] }, agentChecks: {} };
  const hooks = M.agents.find(a => a.id === 'claude');
  /* agents: connected or unfinished feed the knot; found ones stand apart, not joined */
  for (const a of M.agents) {
    if (a.state === 'missing') continue;
    const g = { id: a.id, name: a.name, a, state: a.state === 'found' ? 'found' : 'ok' };
    if (a.state === 'unfinished') g.state = 'open';
    else if (a.state === 'connected' && !a.last) g.state = 'quiet';
    if (a.cut) g.state = 'cut';
    if (a.id === 'claude' && d.rulesLost && g.state === 'ok') g.rules = true;
    g.fact = g.state === 'found' ? 'found here' : g.state === 'open' ? 'connected ' + (a.connected_at ? dayWord(a.connected_at, now) : '') : g.state === 'quiet' ? 'connected, no session yet'
      : g.state === 'cut' ? 'nothing since ' + hm(a.cut) : a.today ? (a.today === 1 ? 'a session today' : a.today + ' sessions today') : 'last at ' + hm(a.last);
    way.agents.push(g); way.agentChecks[a.id] = [];
  }
  way.missing = M.agents.filter(a => a.state === 'missing').map(a => a.name);
  way.folders = s.folders_off.slice();
  way.login = M.service; way.window = S.window?.ok !== false;
  way.offline = !!d.offline;
  way.relay = { kind: S.relay.kind, url: S.relay.url, down: !!d.relayDown };
  /* teammates' computers: one row each */
  for (const m of M.machines) way.rows.push({ person: m.person, machine: m.machine, way: m.online ? m.way : (m.lost === 'relay' || m.lost === 'norelay' ? 'relay' : m.wasWay || null),
    state: m.online ? 'ok' : m.lost === 'here' ? 'cut-here' : m.lost === 'relay' ? 'cut-relay' : m.lost === 'norelay' ? 'cut-norelay' : 'away', seen: m.seen, ms: m.ms });
  way.people = [...new Set(way.rows.map(r => r.person))];
  /* the checks, each at its place */
  for (const sec of d.Doc?.sections || []) for (const c of sec.checks) {
    const p = PLAIN.find(([re]) => re.test(c.what));
    if (!p) continue;
    const [re, place, name, word] = p, m = c.what.match(re), mark = markOf(c.state);
    if (place === 'team' && !name) { const r = way.rows.find(r => r.machine === m[2]); way.checks.team.push({ name: m[2], plain: r && r.state === 'ok' ? (r.way === 'relay' ? 'through the relay' : 'directly') + ', ' + r.ms + ' ms' : r && r.state === 'away' ? 'away since ' + hm(r.seen) + ', so not checked' : 'not reached now', mark: r && r.state === 'away' ? 'unknown' : mark, raw: c }); continue }
    const item = { name, plain: word ? word(c) : c.detail, mark, raw: c };
    if (place === 'agent') { const id = AGENT_OF[m[1]]; (way.agentChecks[id] = way.agentChecks[id] || []).push(item) }
    else way.checks[place].push(item);
  }
  /* breaks, in the order of the way (agents, Huddle, what leaves, the relay, teammates); each says where, what it means
     for you, and the one press that mends it (none where nothing on this computer can) */
  const lostRelay = way.rows.filter(r => r.state === 'cut-relay'), lostNone = way.rows.filter(r => r.state === 'cut-norelay');
  const reachable = way.rows.filter(r => r.state === 'ok').map(r => r.person), who = [...new Set(reachable)];
  for (const g of way.agents) {
    if (g.state === 'cut') way.breaks.push({ key: 'hooks', place: 'agent:' + g.id, at: g.id, title: `${g.name} has not reached Huddle since ${hm(g.a.cut)}.`,
      body: `Something rewrote ~/.claude/settings.json and took out Huddle\u2019s hooks. Until they are back, ${who.length ? C.list(who) + ' do not see' : 'teammates do not see'} ${g.name}\u2019s sessions, and the rules before it acts do not hold.`,
      press: { label: 'Put them back', act: 'hooks', window: true, what: 'Putting them back writes Huddle\u2019s two hooks into ~/.claude/settings.json again.' } });
    if (g.rules) way.breaks.push({ key: 'rules', place: 'agent:' + g.id, at: g.id, title: `In payments-api, the rules before ${g.name} acts do not hold here.`,
      body: `Its changes and commands go ahead without waiting for dana or bob. Something took Huddle\u2019s entry out of ~/.claude/settings.json.`, press: { label: 'Put the rules back', act: 'rules' } });
    if (g.state === 'open') way.notes.push({ key: 'codex', place: 'agent:' + g.id, at: g.id, title: `No ${g.name} session has reached Huddle since you connected it ${dayWord(g.a.connected_at, now)}.`,
      body: `If you have run ${g.name} since, type /hooks there and trust Huddle\u2019s two entries.` });
  }
  if (!way.login) way.breaks.push({ key: 'login', place: 'huddle', at: 'login', title: 'Huddle does not start by itself when you log in.',
    body: 'It runs now. After a restart, teammates stop reaching alice-laptop and your sessions stop reaching them, until you open Huddle again.', press: { label: 'Start Huddle when I log in', act: 'login' } });
  if (!way.window) way.notes.push({ key: 'nowindow', place: 'huddle', at: 'window', title: 'Huddle cannot open its window on this computer.',
    body: 'No one is logged in at this Mac\u2019s screen. Giving rights, comparing words and connecting agents are confirmed only in that window, so they wait until someone is at the screen. Everything else works.' });
  if (way.offline) way.breaks.push({ key: 'offline', place: 'net', at: 'out', title: 'alice-laptop has no network now.',
    body: `Your sessions go on here, and teammates see them again when it is back. Huddle tries again by itself. Nothing here can mend it: join a network, or check the cable or Wi-Fi.`, press: null });
  if (way.relay.down) way.breaks.push({ key: 'relay', place: 'net', at: 'relay', title: `${way.relay.url} does not answer.`,
    body: `${C.list(lostRelay.map(r => r.machine))} reach you only through it, so they cannot now. ${C.list(way.rows.filter(r => r.state === 'ok').map(r => r.machine))} still reach you directly. It is acme\u2019s own server: whoever runs it can see why.`,
    press: { label: 'Test it again', act: 'relaytest' }, more: { label: 'Copy a note for whoever runs it', act: 'relaynote' } });
  if (lostNone.length) way.breaks.push({ key: 'none', place: 'net', at: 'relay', title: 'acme has no relay yet.',
    body: `${C.list(lostNone.map(r => r.machine))} cannot reach this computer directly, so they do not connect. A relay is where acme\u2019s computers meet when they cannot reach each other.`, press: { label: 'Choose one', act: 'relaychoose' } });
  /* the one sentence for a screen reader: the drawing in words */
  const inA = way.agents.filter(g => g.state === 'ok' || g.state === 'quiet').map(g => g.name), cutA = way.agents.filter(g => g.state === 'cut');
  way.sentence = [inA.length ? `${C.list(inA)} ${inA.length > 1 ? 'reach' : 'reaches'} Huddle on ${M.machine}.` : '', ...cutA.map(g => `${g.name} has not reached Huddle since ${hm(g.a.cut)}.`),
    way.offline ? `${M.machine} has no network.` : who.length ? `Your sessions reach ${C.list(who)}${way.rows.some(r => r.state === 'ok' && r.way === 'relay') ? ', some through ' + way.relay.url : ''}.` : '',
    lostRelay.length ? `${C.list(lostRelay.map(r => r.machine))} cannot be reached: ${way.relay.url} does not answer.` : '',
    ...way.rows.filter(r => r.state === 'away').map(r => `${r.person} is away since ${hm(r.seen)}.`)].filter(Boolean).join(' ');
  return way;
};
function dayWord(ms, now) { const days = Math.round((HUD.clock.midnight(now) - HUD.clock.midnight(ms)) / 864e5); return days === 0 ? 'today' : days === 1 ? 'yesterday' : 'on ' + HUD.draw.day(ms) }
W.dayWord = dayWord;

/* The report for whoever helps from afar: every check, in Huddle's own words, under the plain name, by place. Nothing
   of what sessions said. */
W.report = way => {
  const L = [`Huddle on ${way.M.machine}, checked ${C.hm(way.d.Doc.at)} on ${HUD.draw.day(way.now)}.`, ''];
  const sec = (t, list) => { L.push(t); for (const c of list) L.push(`  ${c.mark === 'ok' ? 'works' : c.mark === 'fact' ? 'fact ' : c.mark === 'unknown' ? 'not checked' : 'DOES NOT WORK'}  ${c.name}: ${c.raw.what}: ${c.raw.detail}${c.raw.todo ? ' (' + c.raw.todo + ')' : ''}`); L.push('') };
  for (const g of way.agents) if (way.agentChecks[g.id]?.length) sec(g.name, way.agentChecks[g.id]);
  sec('Huddle', way.checks.huddle); sec('What leaves this computer', way.checks.out); sec('The network', way.checks.net); sec('Teammates\u2019 computers', way.checks.team);
  return L.join('\n');
};
}
