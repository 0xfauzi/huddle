'use strict';
/* Sample data in the shapes the daemon gives today, with the few fields this design needs (marked NEW): GET
   /api/computer (M), GET /api/health (the doctor's own sections and check names, as `huddle doctor` writes them), and
   HUD.state (team, relay, people). Names, times, keys and counts are made up; numbers that are Huddle's defaults say so.
   "Now" is fixed so every picture agrees. */
{
const NOW = new Date(2026, 11, 22, 14, 21, 0).getTime(), MIN = 60000, HOUR = 3600000, DAY = 86400000;
const at = (h, m) => new Date(2026, 11, 22, h, m).getTime();
const ok = (what, detail) => ({ state: 'ok', what, detail }), info = (what, detail) => ({ state: 'info', what, detail });
const problem = (what, detail, todo) => ({ state: 'problem', what, detail, todo }), unknown = (what, detail, todo) => ({ state: 'unknown', what, detail, todo });

const base = () => ({
  now: NOW,
  state: {
    team: { name: 'acme' }, os: 'mac', window: { ok: true },
    relay: { kind: 'own', url: 'relay.acme.dev' },
    people: ['alice', 'bob', 'carol', 'dana', 'eli'],
    colours: { alice: 0, bob: 1, carol: 2, dana: 3, eli: 4 },
  },
  M: {
    machine: 'alice-laptop', team: 'acme', key: '4F2A 91C0', service: true, version: '0.1.0', up_since: at(9, 2), days_from: NOW - 13 * DAY,
    agents: [
      /* NEW: last (the last hook event from this agent), today (sessions today) */
      { id: 'claude', name: 'Claude Code', state: 'connected', days: [2, 3, 1, 0, 0, 2, 3, 2, 1, 2, 0, 3, 5, 6], last: NOW - 3 * MIN, today: 4, unmanaged: false },
      { id: 'codex', name: 'Codex', state: 'connected', connected_at: NOW - 6 * DAY, days: [0, 0, 0, 0, 0, 0, 0, 1, 0, 2, 0, 0, 1, 1], last: at(13, 29), today: 1 },
      { id: 'gemini', name: 'Gemini CLI', state: 'found',
        files: [{ path: '~/.gemini/settings.json', what: 'adds Huddle\u2019s hooks and its tools' }], note: 'Then type /permissions trust in Gemini CLI once.' },
      ...['Command Code', 'Grok CLI', 'Cursor', 'ZCode Desktop', 'Antigravity', 'Copilot CLI', 'opencode', 'pi'].map(n => ({ id: n, name: n, state: 'missing' })),
    ],
    settings: {
      inbound: 'hold', inbound_people: { eli: 'accept' }, share_paths: false, folders_off: ['~/personal'], grants_max_hours: 8,
      share_unmanaged: false, activity_capture: true, lan: true, activity_keep_days: 14, max_events: 50000, overlap_minutes: 120,
      history_keep_days: 30, port: null, debug_log: false, tray: true,
    },
    folders_seen: ['~/code/payments', '~/code/storefront', '~/personal', '~/code/infra-tools'],
    history_bytes: 212e6, record: { count: 112, since: new Date(2026, 10, 2).getTime() },
    /* NEW as fields (today only in the doctor's words): each teammate computer, online, its way, last seen */
    machines: [
      { person: 'eli', machine: 'eli-laptop', online: true, way: 'direct', ms: 3 },
      { person: 'bob', machine: 'bob-mbp', online: true, way: 'direct', ms: 5 },
      { person: 'bob', machine: 'bob-studio', online: true, way: 'relay', ms: 41 },
      { person: 'carol', machine: 'carol-linux', online: true, way: 'relay', ms: 38 },
      { person: 'dana', machine: 'dana-desktop', online: false, seen: at(11, 40) },
    ],
    addresses: ['192.168.1.24:41641', '10.8.0.3:41641'], udp: 41641,
  },
});

/* the doctor's sections for this computer, as the daemon would answer GET /api/health (names and words as `huddle doctor`) */
function sections(d) {
  const M = d.M, s = M.settings, S = d.state, cc = M.agents.find(a => a.id === 'claude'), cx = M.agents.find(a => a.id === 'codex' && a.state !== 'found');
  const hu = [info('version', `huddle ${M.version} on macos aarch64`), info('program', '~/.local/bin/huddle'), ok('daemon', 'running, and it answers'), ok('daemon version', `${M.version} (the same as this command)`)];
  hu.push(M.service ? ok('login service', 'installed') : problem('login service', 'not installed: the daemon does not start at login', 'run `huddle setup`'));
  if (s.folders_off.length) hu.push(info('folders off', `${s.folders_off.length} folder(s) kept off the network`));
  const net = [];
  if (S.relay.kind === 'own' || S.relay.kind === 'ours') net.push(d.relayDown ? problem(`relay https://${S.relay.url}`, 'not reached (directly: connection timed out after 5 s; no proxy set)', `check the internet connection and any firewall for ${S.relay.url}:443`)
    : ok(`relay https://${S.relay.url}`, 'answers as Huddle\u2019s own relay, which lets in only its teams\u2019 computers (directly: reached; no proxy set)'));
  if (S.relay.kind === 'own' || S.relay.kind === 'ours') net.push(d.relayDown ? problem('daemon\u2019s relay', 'on no relay (direct): connection timed out. Teammates are then reached only directly (this network, a VPN)', 'see the relay lines above for why') : ok('daemon\u2019s relay', `on https://${S.relay.url}/ (direct)`));
  if (S.relay.kind === 'none') net.push(info('relay', 'none yet: only computers on the same network or a VPN with this one connect.'));
  net.push(info('address lookup', 'none on public servers: teammates are found through the team\u2019s relay, the addresses teammates pass on, and this network'));
  net.push(d.offline ? problem('direct addresses', 'none: no network interface is up', 'connect this computer to a network') : info('direct addresses', `teammates reach this computer at ${M.addresses.join(', ')}`));
  net.push(s.lan ? ok('local-network discovery', 'on') : info('local-network discovery', 'off'));
  net.push(d.portTaken ? info('UDP port', `UDP port ${M.udp + 1} (${M.udp} was taken)`) : ok('UDP port', `UDP port ${M.udp} (random)`));
  net.push(info('team', `acme (this machine: alice/${M.machine}, id 4f2a91c0e7); ${M.machines.length} other machine(s)`));
  for (const m of M.machines) net.push(m.online ? ok(`${m.person}/${m.machine}`, `connected now, ${m.way === 'relay' ? 'relay' : 'direct'}, ${m.ms} ms`)
    : problem(`${m.person}/${m.machine}`, m.seen ? `not connected; last seen ${Math.max(1, Math.round((NOW - m.seen) / HOUR))}h ago` : 'not connected; never seen', 'check that their computer is on and runs `huddle doctor` without problems'));
  const ag = [];
  if (cc && cc.state !== 'found') {
    ag.push(ok('Claude Code: program', '~/.local/bin/claude (2.1.200 (Claude Code))'));
    ag.push(d.hooksLost ? problem('Claude Code: hooks', 'not in ~/.claude/settings.json', 'run `huddle setup`') : ok('Claude Code: hooks', 'installed and current'));
    ag.push(ok('Claude Code: MCP entry', 'user-scope `huddle` server runs this huddle'));
    ag.push(info('Claude Code: status line', 'Huddle\u2019s (`huddle statusline`)'));
  }
  if (cx) { ag.push(ok('Codex: program', '~/.npm-global/bin/codex (codex-cli 0.77.0)')); ag.push(ok('Codex: hooks', 'Huddle\u2019s two hooks are in ~/.codex/hooks.json')); ag.push(d.codexOpen ? info('Codex: trust', 'not trusted yet: type /hooks in Codex') : ok('Codex: trust', 'Huddle\u2019s two entries are trusted')) }
  if (M.agents.some(a => a.id === 'gemini' && a.state === 'connected')) { ag.push(ok('Gemini CLI: program', '~/.npm-global/bin/gemini (0.21.0)')); ag.push(ok('Gemini CLI: hooks', 'in ~/.gemini/settings.json')) }
  ag.push(info('not found here', M.agents.filter(a => a.state === 'missing').map(a => a.name).join(', ')));
  if (cc && cc.state !== 'found') ag.push(d.rulesLost ? problem('Claude Code: approval gate', 'payments-api: Huddle\u2019s PreToolUse entry missing', 'run `huddle gate` for the details') : ok('Claude Code: approval gate', 'payments-api: on, waits for dana or bob'));
  ag.push(ok('Approval record', `${M.record.count} rows, chain intact through row ${M.record.count}`));
  const se = [];
  if (d.first) se.push(unknown('hook events', 'none seen from any agent on this machine', 'send one prompt in the agent (or app) you want to check, then run `huddle doctor` again'));
  else { se.push(ok('Claude Code: last hook', d.hooksLost ? 'UserPromptSubmit event 3h 19m ago' : 'UserPromptSubmit event 3m ago')); if (!d.codexOpen && cx) se.push(ok('Codex: last hook', 'Stop event 52m ago')) }
  const win = [d.noWindow ? problem('helper', 'osascript, found at /usr/bin/osascript, as the daemon sees it: no one is logged in at this Mac\u2019s screen', 'without it `huddle verify`, grants and approvals cannot be confirmed here') : ok('helper', 'osascript, found at /usr/bin/osascript, as the daemon sees it; no window was opened')];
  const ws = [info('state', '~/.huddle (`huddle up` did not run here)'), ok('screen', 'a display answers'), ok('page', 'a port chosen when a page opens; at this computer\u2019s own addresses')];
  return [{ title: 'Huddle', checks: hu }, { title: 'Network', checks: net }, { title: 'Agents', checks: ag }, { title: 'Sessions seen', checks: se }, { title: 'Confirmation window', checks: win }, { title: 'Remote workspace', checks: ws }];
}

/* Each scenario is the base with one thing about the world changed: what the daemon would then say. */
const SC = {
  well: d => d,
  hooks: d => { d.hooksLost = true; Object.assign(d.M.agents[0], { last: at(11, 2), cut: at(11, 2) }); return d },
  codex: d => { d.codexOpen = true; Object.assign(d.M.agents[1], { state: 'unfinished', days: Array(14).fill(0), last: null, today: 0 }); return d },
  relay: d => { d.relayDown = true; d.M.machines.forEach(m => { if (m.way === 'relay') { m.online = false; m.seen = at(14, 2); m.lost = 'relay' } }); return d },
  offline: d => { d.offline = true; d.M.machines.forEach(m => { m.wasWay = m.way; m.online = false; m.seen = m.seen || at(14, 9); m.lost = 'here' }); return d },
  nowindow: d => { d.noWindow = true; d.state.window = { ok: false, why: 'no one is logged in at this Mac\u2019s screen' }; return d },
  login: d => { d.M.service = false; return d },
  rules: d => { d.rulesLost = true; return d },
  port: d => { d.portTaken = true; d.M.udp = 41641; return d },
  many: d => { SC.hooks(d); SC.relay(d); d.M.service = false; return d },
  first: d => { d.first = true; Object.assign(d.M.agents[0], { days: Array(14).fill(0), last: null, today: 0, connected_at: at(14, 18) }); d.M.agents.splice(1, 1); d.M.machines = []; d.state.people = ['alice']; d.M.record = { count: 0, since: NOW }; d.M.history_bytes = 0; d.M.settings.folders_off = []; return d },
  none: d => { d.state.relay = { kind: 'none' }; d.M.machines.forEach(m => { if (m.way === 'relay') { m.online = false; m.seen = null; m.lost = 'norelay' } }); return d },
  long: d => { d.M.machine = 'alice-macbook-pro-14-inch-2024'; d.M.agents[0].name = 'Claude Code'; d.M.agents.splice(2, 0, { id: 'deepseek', name: 'DeepSeek Harness', state: 'connected', days: Array(14).fill(0).map((_, i) => i % 3 ? 0 : 1), last: at(12, 50), today: 1 }); d.M.machines[3].machine = 'carol-thinkpad-x1-carbon-gen-11'; d.M.settings.folders_off = ['~/personal', '~/clients/northwind-confidential']; return d },
  twenty: d => {
    const P = [['bob', 1], ['carol', 2], ['dana', 3], ['eli', 4], ['farah', 5], ['gus', 6], ['hana', 7], ['ivan', 5], ['june', 1], ['kofi', 2], ['lena', 3], ['mo', 4], ['nia', 6], ['omar', 7], ['pia', 1], ['quinn', 2], ['rosa', 3], ['sam', 4], ['tove', 5]];
    d.state.people = ['alice', ...P.map(p => p[0])]; P.forEach(([n, c]) => d.state.colours[n] = c);
    d.M.machines = P.flatMap(([n], i) => { const one = { person: n, machine: n === 'tove' ? 'tove-thinkpad-x1-carbon-gen-11' : `${n}-${['mbp', 'linux', 'desktop', 'air'][i % 4]}`, online: i % 5 !== 3, way: i % 3 === 1 ? 'relay' : 'direct', ms: 3 + (i * 7) % 60, seen: at(9 + i % 5, (i * 13) % 60) }; return i % 6 === 0 ? [one, { ...one, machine: `${n}-studio`, way: 'relay', ms: 40, online: true }] : [one] });
    return d
  },
};
HUD.sample = { NOW, HOUR, MIN, DAY, at, scenario: (name, extra = {}) => { const d = SC[name](base()); Object.assign(d, extra); d.Doc = { at: at(14, 21), sections: sections(d) }; return d }, sections };
}
