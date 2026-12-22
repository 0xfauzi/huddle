// A stub of Huddle's daemon for the page's harness: it serves src/web/ the way src/daemon/web.rs does (the same CSP and
// headers, the boot data in the page) and answers every route in docs/page-api.md from a sample world held in memory.
// Several "computers" run in one process, one port each, and share the world, so that two people can start a team,
// join it and meet in a live session. Nothing here is the daemon's logic; it is just enough to drive every screen.
//
// Control routes (for the harness only, never called by the page): POST /__confirm {code} types a code into "the
// window"; POST /__world {scenario} resets; GET /__world reads; POST /__stop and /__start stop and start this computer.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const WEB = path.join(__dirname, '..', '..', 'src', 'web');
const ASSETS = { 'page.css': 'text/css; charset=utf-8', 'host.woff2': 'font/woff2', 'mono.woff2': 'font/woff2', 'hyphen.woff2': 'font/woff2' };
for (const f of fs.readdirSync(WEB)) if (f.endsWith('.js')) ASSETS[f] = 'text/javascript; charset=utf-8';
const hex = () => crypto.randomBytes(16).toString('hex');
const csp = (n) => `default-src 'none'; script-src ${n ? `'nonce-${n}'` : "'none'"}; style-src 'self'; font-src 'self'; connect-src 'self'; img-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
const MIN = 60000, HOUR = 3600000, DAY = 86400000;
const now = () => Date.now();
const code4 = () => { const A = 'ACDEFGHJKMNPQRTUVWXY3479'; let s = ''; for (let i = 0; i < 4; i++) s += A[crypto.randomInt(A.length)]; return s; };
const WORDS = ['amber', 'lantern', 'orbit', 'cedar', 'violet', 'harbor', 'sparrow', 'quartz', 'meadow', 'copper', 'tundra', 'willow'];
const four = () => ['plum', 'tiger', 'lake', 'orbit', 'maple', 'river', 'cloud', 'seven'].sort(() => Math.random() - .5).slice(0, 4).join('-');
// text that would run if a page ever read it as HTML
const BAD = '<img src=x onerror="window.__ran=1"><script>window.__ran=1</script>';

/* ---------------- the world ---------------- */
let W;
function agentsFor(kind) {
  const all = [
    { id: 'claude-code', name: 'Claude Code', files: [{ path: '~/.claude/settings.json', what: 'adds Huddle\u2019s hooks' }, { path: '~/.claude.json', what: 'adds Huddle\u2019s tools' }] },
    { id: 'codex', name: 'Codex', files: [{ path: '~/.codex/config.toml', what: 'adds Huddle\u2019s tools' }, { path: '~/.codex/hooks.json', what: 'adds Huddle\u2019s hooks' }] },
    { id: 'gemini', name: 'Gemini CLI', files: [{ path: '~/.gemini/settings.json', what: 'adds Huddle\u2019s tools and hooks' }], note: 'Gemini CLI runs Huddle only in folders it trusts: type /permissions trust there.' },
    { id: 'opencode', name: 'opencode', files: [{ path: '~/.config/opencode/opencode.json', what: 'adds Huddle\u2019s tools' }] },
    { id: 'cursor', name: 'Cursor' }, { id: 'antigravity', name: 'Antigravity' }, { id: 'pi', name: 'pi' }, { id: 'hermes', name: 'Hermes' },
  ];
  const st = kind === 'used' ? { 'claude-code': 'connected', codex: 'unfinished', gemini: 'found', opencode: 'found' } : { 'claude-code': 'found', codex: 'found', gemini: 'found' };
  return all.map(a => ({ ...a, state: st[a.id] || 'missing', days: st[a.id] === 'connected' ? [1, 0, 3, 0, 2, 5, 0, 1, 4, 0, 2, 3, 0, 6] : [], note: st[a.id] === 'unfinished' ? 'No Codex session has reached Huddle yet. If you have run Codex since connecting it, type /hooks there and trust Huddle\u2019s two entries.' : a.note || null, connected_at: st[a.id] === 'connected' ? now() - 20 * DAY : null }));
}
function settings() {
  return { inbound: 'hold', inbound_people: {}, share_paths: false, share_unmanaged: false, activity_capture: true, lan: true, folders_off: [], grants_max_hours: 8, activity_keep_days: 14, max_events: 50000, overlap_minutes: 120, history_keep_days: 30, relay: null, port: null, debug_log: false, tray: null };
}
function computer(port, machine, o = {}) {
  return { port, machine, os: o.os || 'linux', service: o.service !== false, app: !!o.app, person: o.person || null, team: o.team || null, key: o.key || '4F2A 91C0', tokens: new Set(), resume: new Map(), down: false, agents: agentsFor(o.agents), settings: settings(), folders_seen: ['~/code/web', '~/notes'], history_bytes: 212e6, gate_here: true, confirms: new Map(), streams: new Set(), suggest: o.suggest || machine.split('-')[0] };
}
function scenario(name, ports) {
  W = { teams: {}, comps: {}, sessions: [], grants: [], words: {}, compared: {}, waiting: {}, doctor: {}, seq: 1, approvals: [] };
  if (name === 'pair') {
    W.comps[ports[0]] = computer(ports[0], 'ana-laptop', { suggest: 'ana' });
    W.comps[ports[1]] = computer(ports[1], 'ben-desk', { suggest: 'ben', os: 'mac', app: true });
    return;
  }
  // a full sample team, seen from alice's computer; `big` adds fifteen more people
  const t0 = now() - 50 * DAY, d = n => t0 + n * DAY;
  const m = (name, joined, by, o = {}) => ({ name, joined, by, port: null, online: o.on !== false, since: o.on === false ? now() - 3 * HOUR : null, via: o.via || 'direct' });
  const people = [
    { name: 'alice', joined: d(0), by: null, machines: [m('alice-laptop', d(0), null), m('alice-studio', d(18), 'alice-laptop', { on: false })] },
    { name: 'bob', joined: d(2), by: 'alice', machines: [m('bob-mbp', d(2), 'alice-laptop'), m('bob-studio', d(43), null, { via: 'through the relay' })] },
    { name: 'carol', joined: d(7), by: 'bob', machines: [m('carol-linux', d(7), 'bob-mbp', { via: 'through the relay' })] },
    { name: 'dana', joined: d(19), by: 'alice', machines: [m('dana-desktop', d(19), 'alice-laptop', { on: false })] },
    { name: 'eli', joined: d(40), by: 'alice', machines: [m('eli-laptop', d(40), 'alice-laptop')] },
  ];
  if (name === 'big') {
    const N = ['fay', 'gus', 'hana', 'ivo', 'jun', 'kai', 'lea', 'max', 'nia', 'oto', 'pia', 'ray', 'sol', 'tess', 'uma'];
    N.forEach((n, i) => { const by = [...people].reverse().find(p => p.joined < d(4 + i * 3))?.name || 'alice'; people.push({ name: n, joined: d(4 + i * 3), by, machines: [m(n + '-laptop', d(4 + i * 3), by + '-x', { on: i % 4 !== 1 })] }); });
  }
  W.comps[ports[0]] = computer(ports[0], 'alice-laptop', { person: 'alice', team: 'acme', agents: 'used', os: 'mac', app: true });
  W.comps[ports[0]].settings.folders_off = ['~/personal'];
  W.comps[ports[0]].settings.inbound_people = { eli: 'accept' };
  W.comps[ports[0]].settings.tray = true;
  W.comps[ports[0]].folders_seen = ['~/code/payments', '~/code/storefront', `~/notes/${BAD}`];
  people[0].machines[0].port = ports[0];
  W.teams.acme = { name: 'acme', since: t0, link: 'hd1-' + hex() + hex(), people, projects: [
    { name: 'payments-api', owner: 'alice', admins: ['alice', 'bob'], people: ['alice', 'bob', 'carol', 'dana', 'eli'], repos: ['acme/payments', 'acme/payments-docs'], waiting: [{ machine: 'bob-studio', person: 'bob' }], gate: { tools: 'changes', approvers: ['dana', 'bob'], wait_s: 300 } },
    { name: 'storefront', owner: 'eli', admins: ['eli'], people: ['eli', 'alice'], repos: ['acme/web'], waiting: [], gate: null },
  ] };
  W.compared.alice = new Set(['bob-mbp', 'dana-desktop', 'eli-laptop']);
  W.grants.push({ grant: 'g1', from: 'alice', to: 'bob', right: 'drive', project: 'payments-api', session: null, until: now() + 3 * HOUR },
    { grant: 'g2', from: 'alice', to: 'bob', right: 'watch-full', project: 'payments-api', session: null, until: now() + 3 * HOUR },
    { grant: 'g3', from: 'bob', to: 'alice', right: 'watch-full', project: 'payments-api', session: null, until: now() + 4 * HOUR },
    { grant: 'g4', from: 'alice', to: 'dana', right: 'approve', project: 'payments-api', session: null, until: now() + 4 * HOUR, pending: true });
  const s = (id, label, person, machine, start, end, text, o = {}) => ({ id, label, person, machine, agent: o.agent || 'claude-code', project: o.project || 'payments-api', repo: 'acme/payments', start, end, live: !!o.live, guests: [], text, online: o.online !== false });
  W.sessions.push(s('s1', 'retry-timeouts', 'alice', 'alice-laptop', now() - 5 * HOUR, null, 'Make 409 final, and add a test that fails without the change.'),
    s('s2', `faster-ci ${BAD}`, 'eli', 'eli-laptop', now() - 4 * HOUR, now() - 30 * MIN, `Changed ci.yml ${BAD}`),
    s('s3', 'rate-limits', 'bob', 'bob-mbp', now() - 3 * HOUR, null, 'Count requests per key.', { live: true }));
  W.waiting.alice = [
    { kind: 'approval', id: 'w1', session: 's3', from: 'bob/rate-limits', text: `rm -rf target/ ${BAD}`, at: now() - 5 * MIN },
    { kind: 'gate', id: 'w2', session: 's1', from: 'alice/retry-timeouts', text: 'git push origin error-pages', at: now() - 2 * MIN, approvers: [{ name: 'dana', online: false, since: now() - 3 * HOUR }, { name: 'bob', online: true }], deadline: now() + 4 * MIN },
  ];
  W.doctor.alice = 'fine';
  W.approvals = [
    { at: now() - 20 * MIN, person: 'dana', where: 'dana\u2019s Codex in refund-emails', cmd: 'git push origin refunds', answer: 'Yes, from you' },
    { at: now() - 40 * MIN, person: 'alice', where: 'Your Claude in retry-timeouts', cmd: `cargo test --all ${BAD}`, answer: 'Yes, from dana' },
    { at: now() - 2 * HOUR, person: 'bob', where: 'bob\u2019s Claude in rate-limits', cmd: 'rm -rf target/', answer: 'Refused by you: \u201cUse cargo clean.\u201d', refused: true },
    { at: now() - DAY - HOUR, person: 'eli', where: 'eli\u2019s Claude in faster-ci', cmd: 'git push origin ci-cache', answer: 'Yes, from you' },
  ];
}

/* ---------------- helpers on the world ---------------- */
const team = c => c.team && W.teams[c.team];
const me = c => c.person;
const person = (t, n) => t.people.find(p => p.name === n);
const online = p => p.machines.some(m => m.online);
function change(c) { for (const x of Object.values(W.comps)) for (const s of x.streams) { s.write(JSON.stringify({ k: 'view' }) + '\n'); } pushLive(); }
function confirmFor(c, apply, said) { const t = hex().slice(0, 16), code = code4(); c.confirms.set(t, { code, state: 'pending', apply, said }); return { confirm: { code, ticket: t } }; }
function restart(c, after) {
  const code = hex(), answer = hex(); c.resume.set(code, answer); c.down = true;
  for (const s of c.streams) { s.write(JSON.stringify({ k: 'restart', code, answer }) + '\n'); s.end(); } c.streams.clear();
  setTimeout(() => { c.tokens.clear(); c.down = false; after && after(); change(c); }, 1500);
  return { code, answer };
}
function err(text, why, more) { return { error: text, why: why || null, ...(more || {}) }; }
const refused = (text, kind, more) => ({ error: text, refusal: { kind, ...(more || {}) } });
function liveMsg(c, s) {
  const role = s.person === me(c) ? 'host' : s.guests.includes(me(c)) ? 'guest' : null;
  if (!role || !s.live) return null;
  const info = { session: s.id, label: s.label, repo: s.repo, agent: s.agent, host: s.person, machine: s.machine, folder: s.folder || '', mode: 'default', driver: s.person, version: 1, people: [s.person, ...s.guests].map(n => ({ name: n, connected: true })), running: null, pending: 0, state: 'idle' };
  return { k: 'live', s: s.id, role, acting: role === 'host', bound: role === 'host', ended: false, lost: false, label: s.label, info, items: [{ seq: 1, at: s.start, event: { e: 'info', info } }], earlier: 0 };
}
function pushLive() { for (const c of Object.values(W.comps)) for (const st of c.streams) for (const s of W.sessions) { const m = liveMsg(c, s); if (m) st.write(JSON.stringify(m) + '\n'); } }

/* ---------------- what each route answers ---------------- */
// GET /api/team, as src/daemon/web/lifecycle.rs answers it
function teamNow(c) {
  const t = team(c), live = t ? t.people.filter(p => !p.removed) : [];
  return { team: t ? { name: t.name, people: live.length, computers: live.reduce((a, p) => a + p.machines.length, 0), others: live.some(p => p.name !== me(c)) } : null, me: c.person || c.suggest, machine: c.machine, default_name: c.suggest };
}
function teamView(c) {
  const t = team(c); if (!t) return err('This computer is in no team.', 'no-team');
  const cmp = W.compared[me(c)] || new Set();
  return { name: t.name, since: t.since, pending_me: c.inviteMe && !c.inviteMe.used ? { words: c.inviteMe.words, hours: 24 } : null,
    people: t.people.map(p => ({ name: p.name, me: p.name === me(c), joined: p.joined, by: p.by, removed: p.removed || null,
      machines: p.machines.map(m => ({ name: m.name, joined: m.joined, by: m.by, online: m.online, since: m.since, via: m.via, here: m.port === c.port, compared: cmp.has(m.name) })) })) };
}
function view(c, q) {
  const t = team(c), P = me(c);
  const projects = t ? t.projects.filter(p => !p.archived && p.people.includes(P)) : [];
  const may = (n, pr) => W.grants.filter(g => g.to === n && g.project === pr && g.until > now()).map(g => ({ right: g.right, words: g.right, grantor: g.from, grantee: g.to, grant: g.grant, session: g.session, until: g.until, mine: g.from === P }));
  const vis = W.sessions.filter(s => projects.some(p => p.name === s.project) || s.person === P);
  const sv = s => ({ id: s.id, label: s.label, person: s.person, machine: s.machine, agent: s.agent, repo: s.repo, branch: 'main', projects: [s.project], role: s.person === P ? (s.live ? 'host' : 'host') : s.guests.includes(P) ? 'guest' : null, mine: s.person === P, start: s.start, end: s.end, last_at: s.end || now(), online: s.online, live: s.live, line: { kind: 'status', text: s.text }, bucket_ms: 10 * MIN, activity: [[0, 3], [4, 6], [9, 2]], files: ['src/a.rs'], also_changing: [], messages: 0, strand: { drivers: [], marks: s.guests.map(g => ({ kind: 'joined', person: g, at: s.joinedAt || now() })), turns: [], older_turns: 0 } });
  const v = { person: P, machine: c.machine, now: now(), since: +q.since || 0, until: now(), keep_days: 30,
    projects: projects.map(p => ({ id: p.name, name: p.name, repos: p.repos, mine: p.owner === P, live_others: W.sessions.filter(s => s.project === p.name && s.live && s.person !== P).length,
      people: p.people.map(n => ({ name: n, me: n === P, online: t && person(t, n) ? online(person(t, n)) : true, machines: [], may: may(n, p.name) })) })),
    sessions: vis.map(sv), earlier: [], messages: [], waiting: (W.waiting[P] || []) };
  if (q.session) { const s = W.sessions.find(x => x.id === q.session); if (s) v.detail = { session: s.id, role: s.person === P ? 'host' : 'guest', turns: [], older_turns: 0 }; }
  return { team: team(c) ? team(c).name : null, view: v, live: vis.filter(s => s.live && (s.person === P || s.guests.includes(P))).map(s => ({ session: s.id, role: s.person === P ? 'host' : 'guest' })), ready: {} };
}
function computerView(c) {
  return { machine: c.machine, os: c.os, key: c.key, team: c.team, service: c.service, app: c.app, version: '0.1.0', agents: c.agents.map(a => ({ id: a.id, name: a.name, state: a.state, note: a.note, files: a.files || [], days: a.days, connected_at: a.connected_at })),
    days_from: now() - 13 * DAY, settings: c.settings, folders_seen: c.folders_seen, history_bytes: c.history_bytes };
}
function doctor(c) {
  const k = W.doctor[me(c)] || 'fine', at = now() - 12 * MIN;
  if (c.checking) return { running: true, done: 6, total: 12, step: 'can this computer reach dana-desktop?', checks: [] };
  const ok = [['service', 'Huddle runs in the background', 'It starts when you log in.'], ['claude', 'Claude Code has Huddle', 'Tools and hooks in place.'], ['peer-bob', 'This computer reaches bob-mbp', 'Directly.'], ['record', 'The record of approvals checks out', 'Every signature good.'], ['window', 'Windows can open here', 'For codes and approvals.']];
  const checks = ok.map(([id, title, detail]) => ({ id, title, detail, state: 'ok' }));
  if (k === 'problems') { checks[1] = { id: 'claude', title: 'Claude Code lost Huddle\u2019s hooks', detail: `Something rewrote ~/.claude/settings.json at 11:02. ${BAD}`, state: 'problem', fix: true, fix_label: 'Put them back' }; checks.push({ id: 'peer-dana', title: 'dana-desktop did not answer', detail: 'It is offline, so this says nothing about the network.', state: 'unknown' }); }
  return { at, running: false, checks };
}
function rights(c, who) {
  const P = me(c), t = team(c), shared = t.projects.filter(p => p.people.includes(P) && p.people.includes(who) && !p.archived);
  const g = x => ({ grant: x.grant, right: x.right, project: x.project, session: x.session, until: x.until, pending: !!x.pending });
  return { gave: W.grants.filter(x => x.from === P && x.to === who && x.until > now()).map(g), got: W.grants.filter(x => x.from === who && x.to === P && x.until > now()).map(g),
    max_hours: c.settings.grants_max_hours, projects: shared.map(p => p.name), sessions: W.sessions.filter(s => s.person === P && shared.some(p => p.name === s.project)).map(s => ({ id: s.id, label: s.label, project: s.project })),
    inbound: c.settings.inbound_people[who] || c.settings.inbound, inbound_default: c.settings.inbound,
    waiting: who === 'dana' ? [{ text: 'A request of your Claude in retry-timeouts. bob may answer it too.' }] : [] };
}

/* ---------------- POST routes ---------------- */
// POST /api/team/<what>, as src/daemon/web/lifecycle.rs answers it
function teamPost(c, what, b) {
  const t = team(c);
  const holds = text => { const tm = Object.values(W.teams).find(x => x.link === text); if (tm) return { kind: 'link', team: tm.name, computers: Math.min(3, tm.people.reduce((a, p) => a + p.machines.length, 0)), own_relay: false };
    if (Object.values(W.teams).some(x => (x.old || []).includes(text))) return refused('this team link was replaced; ask for the new one', 'old');
    if (/^[a-z]+(-[a-z]+){3}$/.test(text)) return { kind: 'words' };
    return refused('that is not a Huddle invite', 'bad'); };
  const here = () => teamNow(c).team;
  switch (what) {
    case 'start': {
      if (c.team) return { error: `already in team '${c.team}'` };
      if (!/^[a-z0-9][a-z0-9-]{0,31}$/i.test(b.name || '')) return { error: 'a team name needs letters or digits' };
      const person = b.person || c.suggest;
      return { team: b.name, person, machine: c.machine, restart: restart(c, () => { W.teams[b.name] = { name: b.name, since: now(), link: 'hd1-' + hex() + hex(), people: [{ name: person, joined: now(), by: null, machines: [{ name: c.machine, joined: now(), by: null, port: c.port, online: true, since: null, via: null }] }], projects: [] }; c.team = b.name; c.person = person; W.compared[person] = new Set(); }) };
    }
    case 'read': { const r = holds(String(b.link || '').trim()); return r.error ? r : { ...r, here: here() }; }
    case 'join': {
      const text = String(b.link || '').trim(), r = holds(text); if (r.error) return r;
      const w = r.kind === 'words' ? W.words[text] : null;
      if (r.kind === 'words' && (!w || w.used)) return refused('this invite was already used; ask for a new one', 'unanswered');
      const tm = w ? W.teams[w.team] : W.teams[r.team];
      if (c.team && !b.leave) return refused(`already in team '${c.team}'`, 'other');
      if (W.offline) return refused("couldn't reach any machine on the link", w ? 'unanswered' : 'offline');
      const person = b.person || c.suggest;
      if (!/[a-z0-9]/i.test(person)) return refused('a name needs letters or digits', 'name');
      if (w && w.kind === 'me' && person !== w.person) return refused(`this invite is for ${w.person}'s own machines`, 'theirs', { person: w.person });
      if (!(w && w.kind === 'me') && person && tm.people.some(p => p.name === person)) return refused(`'${person}' is already in this team; join with another name (--as)`, 'taken');
      const host = Object.values(W.comps).find(x => x.team === tm.name && x.port !== c.port);
      return { team: tm.name, person, machine: c.machine, left: null, restart: restart(c, () => {
        if (w) w.used = true;
        const mm = { name: c.machine, joined: now(), by: host ? host.machine : null, port: c.port, online: true, since: null, via: 'direct' };
        if (w && w.kind === 'me') { tm.people.find(p => p.name === person).machines.push(mm); if (host) host.inviteMe = null; }
        else { const inviter = host ? host.person : tm.people[0].name; tm.people.push({ name: person, joined: now(), by: inviter, machines: [mm] }); }
        c.team = tm.name; c.person = person; W.compared[person] = W.compared[person] || new Set();
      }) };
    }
    case 'leave': {
      if (!b.force && !t.people.some(p => p.name !== me(c) && p.machines.some(m => m.online))) return { error: 'no teammate is online to hear that you left; leave anyway with --force' };
      return { said: `Left ${t.name}.`, restart: restart(c, () => { const p = person(t, me(c)); p.machines = p.machines.filter(m => m.port !== c.port); c.team = null; c.person = null; }) };
    }
    case 'link': if (b.new) { t.old = [...(t.old || []), t.link]; t.link = 'hd1-' + hex() + hex(); change(c); } return { team: t.name, link: t.link, line: `huddle join ${t.link}` };
    case 'words': {
      if (b.me) return { confirm: confirmFor(c, () => { const words = four(); W.words[words] = { kind: 'me', team: t.name, person: me(c) }; c.inviteMe = { words }; }, 'The words are made.').confirm };
      const words = four(); W.words[words] = { kind: 'words', team: t.name }; return { kind: 'words', words, link: words, hours: b.hours || 24 };
    }
  }
  return null;
}
// POST /api/people: proposed (docs/page-api.md)
function peoplePost(c, b) {
  const t = team(c), p = person(t, b.person); if (!p) return err('No one of that name.');
  if (b.machine) { p.machines = p.machines.filter(m => m.name !== b.machine); change(c); return { said: `${b.machine} is out of ${t.name}.` }; }
  p.removed = now(); t.projects.forEach(pr => { pr.people = pr.people.filter(n => n !== p.name); }); change(c); return { said: `${p.name} is out of ${t.name}.` };
}
function post(c, url, b) {
  const t = team(c), P = me(c);
  switch (url) {
    case '/api/people': return peoplePost(c, b);
    case '/api/keys': {
      if (b.act === 'compare') { if (W.noWindow) return err('Huddle could not open its window. It needs a desktop session; on Linux it also needs zenity or kdialog, and neither was found.', 'no-window'); return confirmFor(c, () => { for (const m of person(t, b.person).machines) W.compared[P].add(m.name); }, `Compared. ${b.person}\u2019s computers count as checked here.`); }
      if (b.act === 'forget') { for (const m of person(t, b.person).machines) W.compared[P].delete(m.name); change(c); return { said: 'Forgotten.' }; }
      break;
    }
    case '/api/rights': {
      if (b.act === 'drop') { W.grants = W.grants.filter(g => g.grant !== b.grant); change(c); return { said: 'Dropped.' }; }
      if (b.act === 'revoke-all') { W.grants = W.grants.filter(g => !(g.from === P && g.to === b.person)); change(c); return { said: 'Everything taken back.' }; }
      break;
    }
    case '/api/grant': return confirmFor(c, () => { W.grants.push({ grant: 'g' + (W.seq++), from: P, to: b.to, right: b.right, project: b.project, session: b.session || null, until: now() + b.minutes * MIN }); }, `Given to ${b.to}.`);
    case '/api/view-act': {
      const a = b.action;
      if (a.act === 'revoke') { W.grants = W.grants.filter(g => g.grant !== a.grant); change(c); return { said: 'Taken back.' }; }
      if (a.act === 'refuse') { W.waiting[P] = (W.waiting[P] || []).filter(w => w.id !== a.id); return { said: `Refused. ${a.note ? 'Your note went with it.' : ''}`.trim() }; }
      if (a.act === 'ask') return { said: `Asked. ${a.person} sees it now.` };
      if (a.act === 'approval') return confirmFor(c, () => { W.waiting[P] = (W.waiting[P] || []).filter(w => w.id !== a.id); }, 'Approved.');
      return { said: 'Done.' };
    }
    case '/api/settings': {
      const s = c.settings, raise = { 'inbound.default': v => v === 'accept', 'inbound.people': v => v === 'accept', share_paths: v => v, share_unmanaged: v => v, 'activity.capture': v => v, lan: v => v, 'grants.max_hours': v => v > s.grants_max_hours, 'folders.on': () => true };
      const apply = () => {
        if (b.key === 'inbound.default') s.inbound = b.value; else if (b.key === 'inbound.people') s.inbound_people[b.person] = b.value;
        else if (b.key === 'folders.off') s.folders_off.push(b.value); else if (b.key === 'folders.on') s.folders_off = s.folders_off.filter(f => f !== b.value);
        else { const k = { 'grants.max_hours': 'grants_max_hours', 'activity.capture': 'activity_capture', 'activity.keep_days': 'activity_keep_days', 'activity.max_events': 'max_events', 'activity.overlap_minutes': 'overlap_minutes', 'history.keep_days': 'history_keep_days' }[b.key] || b.key; s[k] = b.key === 'relay' && b.value === 'default' ? null : b.value; }
      };
      if (b.key === 'relay') return confirmFor(c, () => { apply(); }, 'Huddle starts again to use the new relay.');
      if (raise[b.key] && raise[b.key](b.value)) return confirmFor(c, apply, 'Saved.');
      apply(); return { said: b.key === 'folders.off' ? `Saved. Sessions in ${b.value} stay off the network.` : 'Saved.' };
    }
    case '/api/computer': {
      if (b.act === 'connect') return confirmFor(c, () => { for (const a of c.agents) if (b.agents.includes(a.id)) { a.state = a.id === 'codex' ? 'unfinished' : 'connected'; a.days = a.days.length ? a.days : Array(14).fill(0); a.connected_at = now(); if (a.id === 'codex') a.note = 'No Codex session has reached Huddle yet. If you have run Codex since connecting it, type /hooks there and trust Huddle\u2019s two entries.'; } c.service = b.service; }, 'Connected.');
      if (b.act === 'remove') return { said: 'Huddle came out of your agents and no longer starts when you log in. You can close this page.' };
      if (b.act === 'history-clear') { c.history_bytes = 0; return { said: 'Deleted. Nothing is kept now.' }; }
      break;
    }
    case '/api/doctor': {
      if (b.act === 'run') { c.checking = true; setTimeout(() => { c.checking = false; }, 600); return { said: 'Checking.' }; }
      if (b.act === 'fix') return confirmFor(c, () => { W.doctor[P] = 'fine'; }, 'Put back.');
      if (b.act === 'peer') return { said: `Reached ${b.person}\u2019s computers directly.` };
      if (b.act === 'relay') return { said: 'This computer reached the relay, and bob-studio through it.' };
      if (b.act === 'report') return { said: 'Saved as huddle-report.txt in Downloads. Read it before you send it to anyone.' };
      break;
    }
    case '/api/approvals': {
      if (b.act === 'export') return { said: `Saved as huddle-approvals${b.redact ? '-redacted' : ''}.json in Downloads.` };
      if (b.act === 'check') { let ok = true; try { JSON.parse(b.text); } catch (e) { ok = false; } return { ok, checks: [{ ok, title: ok ? 'The chain is whole' : 'It is not a record', detail: ok ? `4 requests. None is missing or changed. ${BAD}` : 'Huddle could not read it as a record of approvals.' }, { ok, title: 'Every signature is good', detail: 'Signed by keys this computer knows.' }] }; }
      break;
    }
    case '/api/project': {
      const pr = t.projects.find(p => p.name === b.name);
      if (b.act === 'create') { if (pr) return err('There is a project of that name.'); t.projects.push({ name: b.name, owner: P, admins: [P], people: [P], repos: b.repos, waiting: [], gate: null }); change(c); return { said: `${b.name} is made.` }; }
      if (b.act === 'add') return confirmFor(c, () => { pr.people.push(b.person); }, `${b.person} is in ${b.name}.`);
      if (b.act === 'remove') { pr.people = pr.people.filter(n => n !== b.person); change(c); return { said: `${b.person} is out of ${b.name}.` }; }
      if (b.act === 'let') return confirmFor(c, () => { pr.waiting = pr.waiting.filter(w => w.machine !== b.machine); }, `${b.machine} is in.`);
      if (b.act === 'admin') { if (b.on) return confirmFor(c, () => pr.admins.push(b.person), 'Done.'); pr.admins = pr.admins.filter(n => n !== b.person); return { said: 'Taken back.' }; }
      if (b.act === 'repo') { if (b.on) return confirmFor(c, () => pr.repos.push(b.repo), 'Added.'); pr.repos = pr.repos.filter(r => r !== b.repo); return { said: 'Taken out.' }; }
      if (b.act === 'archive') { pr.archived = true; change(c); return { said: `${b.name} ended.` }; }
      break;
    }
    case '/api/gate': {
      if (b.act === 'off') return confirmFor(c, () => { c.gate_here = false; }, 'Off here.');
      if (b.act === 'on') { c.gate_here = true; return { said: 'On here.' }; }
      const pr = t.projects.find(p => p.name === b.project), g = pr.gate || { tools: 'off', approvers: [], wait_s: 300 };
      const order = ['off', 'push', 'commands', 'changes', 'all'], looser = order.indexOf(b.tools) < order.indexOf(g.tools) || b.wait_s > g.wait_s || b.approvers.some(a => !g.approvers.includes(a));
      const apply = () => { pr.gate = { tools: b.tools, approvers: b.approvers, wait_s: b.wait_s }; };
      if (looser) return confirmFor(c, apply, 'Saved.'); apply(); return { said: 'Saved. Stricter rules apply at once.' };
    }
    case '/api/folders': { const p = String(b.path || ''); if (!p.startsWith('/') && !p.startsWith('~')) return { ok: false, why: 'A full path starts with / or ~.' }; return { ok: true, repo: p.includes('web') ? 'acme/web' : null, in_project: p.includes('web') }; }
    case '/api/start-new': return confirmFor(c, () => {
      const id = 's' + (W.seq++), label = path.basename(b.folder) + '-' + id;
      W.sessions.push({ id, label, person: P, machine: c.machine, agent: b.agent, project: b.project, repo: t.projects.find(p => p.name === b.project)?.repos[0], start: now(), end: null, live: true, guests: [], text: 'Started live from the page.', online: true, folder: b.folder });
    }, 'Started. People in the project can join.');
    case '/api/join': {
      const s = W.sessions.find(x => (x.label === b.session || x.id === b.session) && x.person === b.host);
      if (!s) return err('No such session.');
      const ok = W.grants.some(g => g.from === b.host && g.to === P && g.right === 'watch-full' && g.until > now());
      if (!ok) return { joined: { joined: false, why: `${b.host} has not let you watch in full` } };
      if (!s.guests.includes(P)) { s.guests.push(P); s.joinedAt = now(); }
      change(c); return { joined: { joined: true } };
    }
    case '/api/act': {
      const a = b.action; if (a.act === 'leave') { const s = W.sessions.find(x => x.id === b.session); if (s) s.guests = s.guests.filter(g => g !== P); change(c); return { said: 'You left.' }; }
      return { said: 'Done.' };
    }
    case '/api/start': case '/api/bind': return err('Nothing to do here in the stub.');
  }
  return null;
}
function get(c, url, q) {
  switch (url) {
    case '/api/team': return teamNow(c);
    case '/api/people': return teamView(c);
    case '/api/keys': { const t = team(c); const p = person(t, q.person); const cmp = W.compared[me(c)] || new Set(); return { words: WORDS, mine: person(t, me(c)).machines.map(m => ({ machine: m.name, key: c.key })), theirs: p.machines.map(m => ({ machine: m.name, key: 'C2A8 5E10', compared: cmp.has(m.name) })) }; }
    case '/api/rights': return rights(c, q.person);
    case '/api/computer': return computerView(c);
    case '/api/doctor': return doctor(c);
    case '/api/approvals': { const days = []; for (const e of W.approvals) { const d = new Date(e.at).toDateString() === new Date().toDateString() ? 'Today' : 'Yesterday'; let x = days.find(y => y.day === d); if (!x) days.push(x = { day: d, entries: [] }); x.entries.push(e); } return { count: 112, since: now() - 50 * DAY, days }; }
    case '/api/licence': return { text: fs.readFileSync(path.join(WEB, 'OFL.txt'), 'utf8') };
    case '/api/projects': { const t = team(c); return { projects: t.projects.filter(p => !p.archived && p.people.includes(me(c))), gate_here: c.gate_here, repos_seen: ['acme/payments-worker', 'acme/web', `acme/${BAD}`] }; }
    case '/api/folders': return { folders: [{ path: '~/code/payments', repo: 'acme/payments', sessions: 12, last: now() - HOUR, days: [1, 0, 1, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1, 1] }, { path: '~/code/payments-docs', repo: 'acme/payments-docs', sessions: 3, last: now() - 3 * DAY, days: [0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0] }, { path: `~/work/${BAD}`, repo: 'acme/payments', sessions: 1, last: now() - 13 * DAY, days: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }] };
    case '/api/week': return { days: [{ day: 'Mon 21 Dec', sessions: [{ person: 'alice', from: 9, to: 12.5 }, { person: 'bob', from: 9.5, to: 11 }, { person: 'dana', from: 10, to: 15 }], count: 3, files: 31, top: `config.rs ${BAD}` }, { day: 'Fri 18 Dec', sessions: [{ person: 'eli', from: 11, to: 16 }], count: 1, files: 12, top: null }] };
    case '/api/view': return view(c, q);
    case '/api/confirm': { const x = c.confirms.get(q.ticket); if (!x) return { state: 'gone', message: 'The window is closed.' }; return x.state === 'pending' ? { state: 'pending' } : { state: x.state, message: x.said }; }
  }
  return null;
}

/* ---------------- the server ---------------- */
function serve(port) {
  const srv = http.createServer((req, res) => {
    const c = W.comps[port], u = new URL(req.url, 'http://127.0.0.1'), q = Object.fromEntries(u.searchParams);
    const send = (status, type, body, extra = {}) => { res.writeHead(status, { 'content-type': type, 'content-security-policy': csp(extra.nonce), 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY' }); res.end(body); };
    const json = o => send(200, 'application/json', JSON.stringify(o));
    let body = ''; req.on('data', d => { body += d; if (body.length > 32768) req.destroy(); });
    req.on('end', () => {
      try {
        if (u.pathname.startsWith('/__')) { // the harness's own controls
          const b = body ? JSON.parse(body) : {};
          if (u.pathname === '/__confirm') { for (const x of Object.values(W.comps)) for (const [, v] of x.confirms) if (v.code === b.code && v.state === 'pending') { v.state = 'confirmed'; v.apply(); change(x); return json({ ok: true }); } return json({ ok: false }); }
          if (u.pathname === '/__world' && req.method === 'POST') { scenario(b.scenario, b.ports); if (b.set) Object.assign(W, b.set); if (b.doctor) W.doctor.alice = b.doctor; if (b.agents) for (const c2 of Object.values(W.comps)) c2.agents = agentsFor(b.agents); return json({ ok: true }); }
          if (u.pathname === '/__world') return json({ teams: W.teams, sessions: W.sessions, grants: W.grants });
          if (u.pathname === '/__stop') { c.down = true; for (const s of c.streams) s.end(); c.streams.clear(); return json({ ok: true }); }
          if (u.pathname === '/__start') { c.down = false; return json({ ok: true }); }
        }
        if (u.pathname === '/open') { // what /claim does: a page with a nonce, a key and the boot data
          const tok = hex(), nonce = hex(), key = hex(); c.tokens.add(tok); c.key9 = key;
          const boot = JSON.stringify({ token: tok, me: c.person, machine: c.machine, join: null }).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
          const html = fs.readFileSync(path.join(WEB, 'page.html'), 'utf8').split('{{NONCE}}').join(nonce).split('{{KEY}}').join(key).split('{{BOOT}}').join(boot);
          return send(200, 'text/html; charset=utf-8', html, { nonce });
        }
        const a = u.pathname.match(/^\/a\/([0-9a-f]{32})\/([\w.]+)$/);
        if (a && ASSETS[a[2]]) return send(200, ASSETS[a[2]], fs.readFileSync(path.join(WEB, a[2])));
        if (c.down) { res.writeHead(503); return res.end(); }
        if (u.pathname === '/resume') { const b = JSON.parse(body || '{}'); if (!c.resume.has(b.code)) { res.writeHead(403); return res.end(); } const answer = c.resume.get(b.code); c.resume.delete(b.code); const tok = hex(); c.tokens.add(tok); return json({ token: tok, answer, me: c.person, machine: c.machine }); }
        const tok = req.headers['x-huddle-token'];
        if (!tok || !c.tokens.has(tok)) { res.writeHead(403); return res.end(); }
        if (req.method === 'POST' && (req.headers['content-type'] !== 'application/json' || req.headers.origin !== `http://127.0.0.1:${port}`)) { res.writeHead(403); return res.end(); }
        if (u.pathname === '/events') {
          res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' }); res.write(JSON.stringify({ k: 'hello' }) + '\n');
          c.streams.add(res); for (const s of W.sessions) { const m = liveMsg(c, s); if (m) res.write(JSON.stringify(m) + '\n'); }
          res.on('close', () => c.streams.delete(res)); return;
        }
        const r = req.method === 'POST' ? (u.pathname.startsWith('/api/team/') ? teamPost(c, u.pathname.slice(10), JSON.parse(body || '{}')) : post(c, u.pathname, JSON.parse(body || '{}'))) : get(c, u.pathname, q);
        if (r == null) { res.writeHead(404); return res.end(); }
        return json(r);
      } catch (e) { console.error(e); res.writeHead(500); res.end(); }
    });
  });
  srv.listen(port, '127.0.0.1');
  return srv;
}
module.exports = { serve, scenario, world: () => W };
if (require.main === module) {
  const ports = process.argv.slice(3).map(Number).filter(Boolean);
  const ps = ports.length ? ports : [47801, 47802];
  scenario(process.argv[2] || 'team', ps); ps.forEach(serve);
  console.log('stub on', ps.map(p => `http://127.0.0.1:${p}/open`).join(' '));
}
