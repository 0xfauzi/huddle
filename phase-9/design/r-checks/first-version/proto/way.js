'use strict';
/* The way the work of this computer goes, read from what Huddle says (GET /api/computer, GET /api/health,
   HUD.state): four stations along one line, and every check placed at the station it is about.

     0 agents        the agents connected here, each a fibre      Agents, Sessions seen (by agent name)
     1 this computer Huddle here, its window, what it keeps       Huddle, Confirmation window, Remote workspace,
                                                                  Approval record
     2 the network   addresses, port, this network, the relay     Network: relay, daemon's relay, addresses,
                                                                  discovery, UDP port, lookup
     3 teammates     each teammate's computers, by person         Network: person/machine

   A break is a place on the way where work stops; it is said once, under that place, with the one press that mends
   it. Something that is only true (a teammate away, a port that moved) is not a break. */
{
const C = HUD.core;
const W = {}; HUD.way = W;

/* plain names for the doctor's checks; the doctor's own words stay as the detail, for whoever helps */
const NAME = {
  'program': 'Found here', 'hooks': 'Huddle\u2019s hooks', 'MCP entry': 'Huddle\u2019s tools', 'status line': 'Status line',
  'trust': 'Trusted in Codex', 'last hook': 'Last heard from', 'hosted by': 'Runs in', 'approval gate': 'Rules before it acts',
  'version': 'Huddle', 'daemon': 'Running', 'daemon version': 'Same version as the program', 'login service': 'Starts when you log in',
  'folders off': 'Folders kept here', 'config.toml': 'Settings file', 'helper': 'Huddle\u2019s window', 'state': 'Kept in', 'screen': 'Screen',
  'page': 'This page', 'daemon\u2019s relay': 'This computer on the relay', 'address lookup': 'Address lookup', 'direct addresses': 'Addresses teammates reach',
  'local-network discovery': 'Looks on this network', 'UDP port': 'Port', 'team': 'Team', 'relay': 'Relay', 'hook events': 'Sessions heard from',
  'Approval record': 'The record of approvals', 'not found here': 'Not found here',
};
const AGENT = /^(Claude Code|Codex|Gemini CLI|Antigravity|Copilot CLI|Cursor|Command Code|Grok CLI|opencode|pi|ZCode Desktop|Hermes|Reason|DeepSeek Harness): (.+)$/;
/* the doctor's detail as a fact: no backticks, no "run ..." */
const fact = s => String(s || '').replace(/`/g, '').replace(/\s*\((huddle|codex|`)[^)]*\)\s*$/, '');

/* which station a check is about, and its name there */
W.place = (c, section) => {
  const m = AGENT.exec(c.what);
  if (m) return { st: 0, agent: m[1], name: NAME[m[2]] || m[2] };
  if (section === 'Agents' || section === 'Sessions seen') return c.what === 'Approval record' ? { st: 1, name: NAME[c.what] } : { st: 0, name: NAME[c.what] || c.what };
  if (section === 'Network') {
    if (/^relay /.test(c.what)) return { st: 2, name: 'The team\u2019s relay', sub: c.what.replace(/^relay (https?:\/\/)?/, '').replace(/\/$/, '') };
    if (/\//.test(c.what) && !/ /.test(c.what)) { const [p, mc] = c.what.split('/'); return { st: 3, person: p, machine: mc, name: mc } }
    if (c.what === 'team') return { st: 3, name: 'Team' };
    return { st: 2, name: NAME[c.what] || c.what };
  }
  return { st: 1, name: NAME[c.what] || c.what };
};

/* The way, from the data. Returns {agents, found, missing, here, net, people, machines, breaks, checks[4]} */
W.read = d => {
  const M = d.M, st = d.state, now = d.now;
  const secs = d.Doc?.sections || [];
  const checks = [[], [], [], []];
  for (const s of secs) for (const c of s.checks) { const p = W.place(c, s.title); checks[p.st].push({ ...c, ...p, detail: fact(c.detail) }) }
  const agents = M.agents.filter(a => a.state === 'connected' || a.state === 'unfinished').map(a => ({ ...a, state: d.hooksLost && a.id === 'claude' ? 'cut' : a.state === 'unfinished' ? 'open' : d.first && !a.last ? 'quiet' : 'ok', rules: d.rulesLost && a.id === 'claude' }));
  const found = M.agents.filter(a => a.state === 'found'), missing = M.agents.filter(a => a.state === 'missing');
  const col = n => st.colours[n] ?? 0;
  const byP = new Map();
  for (const m of M.machines) { if (!byP.has(m.person)) byP.set(m.person, []); byP.get(m.person).push(m) }
  const people = [...byP].map(([p, ms]) => {
    const on = ms.filter(m => m.online), lost = ms.filter(m => !m.online && m.lost);
    const kind = on.length === 0 ? (lost.length ? 'cut' : 'away') : ms.every(m => m.online && m.way === 'direct') ? 'direct' : ms.every(m => m.way === 'relay') ? 'relay' : 'mixed';
    return { person: p, col: col(p), ms, on, kind, seen: Math.max(...ms.map(m => m.seen || 0)) };
  });
  /* rows top to bottom so that the ways through the relay, which run below, cross nothing: direct, both, through the
     relay, cut, away */
  const order = { direct: 0, mixed: 1, relay: 2, cut: 3, away: 4 };
  people.sort((a, b) => order[a.kind] - order[b.kind] || (a.person < b.person ? -1 : 1));
  const relay = st.relay.kind === 'own' ? { kind: 'own', name: st.relay.url, ok: !d.relayDown } : st.relay.kind === 'here' ? { kind: 'here', name: st.relay.address, ok: !d.relayDown } : { kind: 'none', ok: false };
  const B = [];
  const cc = agents.find(a => a.id === 'claude');
  const T = C.hm;
  if (d.hooksLost) B.push({ key: 'hooks', st: 0, at: 'agent:claude', title: `Claude Code has not reached Huddle since ${T(d.brokeAt)}.`,
    body: 'Huddle\u2019s hooks are gone from ~/.claude/settings.json: something rewrote it. Until they are back, teammates do not see Claude Code\u2019s sessions, and the rules before it acts do not hold.',
    press: { label: 'Put them back', window: true, what: 'Putting them back writes Huddle\u2019s two hooks into ~/.claude/settings.json again.', done: 'Claude Code reaches Huddle again. Its sessions from 11:02 to 14:22 did not reach teammates; from now on they do.' } });
  if (d.rulesLost) B.push({ key: 'rules', st: 0, at: 'agent:claude', title: 'In payments-api, the rules before Claude Code acts do not hold here.',
    body: 'Huddle\u2019s entry is gone from Claude Code\u2019s settings, so its changes and commands no longer wait for dana or bob to say yes.',
    press: { label: 'Put the rules back', window: false, done: 'The rules hold again: Claude Code\u2019s changes and commands in payments-api wait for dana or bob.' } });
  for (const a of agents) if (a.state === 'open') B.push({ key: 'codex', st: 0, at: 'agent:' + a.id, soft: true, title: `${a.name} has not reached Huddle since it was connected on 16 Dec.`, body: `If you have run ${a.name} since, type /hooks there and trust Huddle\u2019s two entries.` });
  if (d.offline) B.push({ key: 'offline', st: 1, at: 'net', title: `${M.machine} reaches no one.`, body: 'This computer has no network connection now. Your sessions go on here, and teammates see them again when it is back. Huddle tries again by itself.', press: null });
  if (d.noWindow) B.push({ key: 'window', st: 1, at: 'window', title: 'Huddle cannot open its window here.', body: 'No one is logged in at this Mac\u2019s screen. Giving rights, comparing words and connecting agents are confirmed only in that window, so they wait until someone is.' });
  if (!M.service) B.push({ key: 'login', st: 1, at: 'here', title: 'Huddle does not start by itself when you log in.', body: 'It runs now. After a restart, teammates stop reaching this computer until Huddle is opened again.',
    press: { label: 'Start Huddle when I log in', window: false, done: 'Huddle starts when you log in from now on.' } });
  const viaRelay = M.machines.filter(m => m.way === 'relay');
  if (d.relayDown && relay.kind !== 'none') { const lostM = viaRelay.map(m => m.machine), still = M.machines.filter(m => m.way === 'direct' && m.online).map(m => m.machine);
    B.push({ key: 'relay', st: 2, at: 'relay', title: `${relay.name} does not answer.`, body: `${C.list(lostM)} reach this computer only through it, so they cannot now.${still.length ? ` ${C.list(still)} still connect directly.` : ''} It is acme\u2019s own server: whoever runs it can see why.`,
      press: { label: 'Test it again', window: false }, more: 'Copy a note for whoever runs it' }) }
  if (relay.kind === 'none' && M.machines.some(m => m.lost === 'norelay')) B.push({ key: 'none', st: 2, at: 'relay', title: 'acme has no relay yet.', body: `${C.list(M.machines.filter(m => m.lost === 'norelay').map(m => m.machine))} cannot reach this computer directly, so they do not connect. A relay is the team\u2019s meeting point; Huddle uses no public one.`, press: { label: 'Choose one', window: false } });
  /* the first break along the way gets the one filled button */
  B.sort((a, b) => a.st - b.st || !!a.soft - !!b.soft);
  const lead = B.find(b => b.press);
  if (lead) lead.lead = true;
  return { d, M, st, now, agents, found, missing, people, relay, breaks: B, checks, machine: M.machine, offline: !!d.offline, window: !d.noWindow, cc };
};
}
