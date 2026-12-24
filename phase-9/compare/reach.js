// How each agreed state is reached: in the prototype (its own ?p9= key, or design10's controls) and in the real page
// (the world the stub serves, then what a person clicks). A state the real page does not have says why.
'use strict';
const fs = require('fs'), path = require('path');
const P9KEYS = 'first,start-name,start-relay,start-relay-pc,start-relay-own,start-relay-ok,start-relay-bad,start-relay-none,start-working,start-restart,start-fail,start-done,start-words,agents-code,agents-done,join-paste,join-read,join-joining,join-done,join-agents,join-compare,join-bad,join-old,join-used,join-taken,join-other,join-offline,second,second-done,second-agents,team,team-first,team-two,team-20,team-joined,held,team-bob,person-gus,compare,compare-code,compare-nowin,compare-done,give,give-code,offline,remove,removed,invite,invite-new,invite-friend,invite-me,invite-me-words,invite-me-joined,computer,computer-first,agent-connect,setting-raise,setting-saved,folders,health-run,health-problems,health-all,more,setting-restart,relay-test,relay-unset,history-clear,record,record-check,leave,left,uninstall,proj-none,proj-new,proj-made,proj-add,proj-panel,proj-let,proj-repo,gate,gate-loosen,proj-end,new-session,new-session-folder,week,refuse,approver-offline,arrive,arrive-open,arrive-getting,arrive-none,stopped,stopped-back'.split(',');
const DARK = new Set(['first', 'start-done', 'join-done', 'team', 'team-20', 'computer', 'proj-panel', 'p8/project/alice/60', 'p8/session/alice/60', 'p8/turn/alice/60']);
const LINK = 'hd1-7Kq2mXv9RtLw4ZpN0aYc3HsB8eJdUf6GkQi1oVxM5nTbCr2WyEgA9lPsDh4Kj', LINK2 = 'hd1-Qe5RtY8uI2oP4aSd6Fg0Hj1Kl3Zx7Cv9Bn2Mq4Wr6Ty8Ui0Op1As3Df5Gh7';

exports.helpers = (p, ports, sleep) => {
  const H = {
    p, sleep,
    press: async (name, o = {}) => { const all = p.getByRole(o.role || 'button', { name, exact: !!o.exact }), l = o.last ? all.last() : all.first(); await l.waitFor({ timeout: o.timeout || 4000 }); await l.click(); await sleep(o.wait ?? 500); },
    type: async (label, text) => { const l = p.getByLabel(label, { exact: true }).first(); await l.waitFor({ timeout: 4000 }); await l.fill(text); await sleep(250); },
    click: async (sel, o = {}) => { const l = p.locator(sel, o.has ? { hasText: o.has } : {}).first(); await l.waitFor({ timeout: 4000 }); await l.click(); await sleep(o.wait ?? 600); },
    text: async t => { await p.getByText(t, { exact: false }).filter({ visible: true }).first().waitFor({ timeout: 6000 }); },
    team: async () => { await H.click('[data-z=team]', { wait: 1200 }); },
    person: async n => { await H.team(); await H.click('#team .tm-r .nm', { has: n, wait: 900 }); },
    computer: async () => { await H.team(); await H.press('This computer', { wait: 1100 }); },
    code: async () => { const code = (await p.locator('.wc strong, .code9').first().textContent({ timeout: 5000 })).trim(); const r = await (await fetch(`http://127.0.0.1:${ports[0]}/__confirm`, { method: 'POST', body: JSON.stringify({ code }) })).json(); if (!r.ok) throw Error('the stub did not know the code ' + code); await sleep(1500); },
    stub: async (what, body = {}) => fetch(`http://127.0.0.1:${ports[0]}${what}`, { method: 'POST', body: JSON.stringify(body) }),
    stop: async () => fetch(`http://127.0.0.1:${ports[0]}/__stop`, { method: 'POST', body: '{}' }),
    start: async () => fetch(`http://127.0.0.1:${ports[0]}/__start`, { method: 'POST', body: '{}' }),
    open: async (sid = 'retry-timeouts') => { await H.click(`#proj [data-s="${sid}"] .nm9`, { wait: 1400 }); },
    zoom: async z => { await H.click(`[data-z=${z}]`, { wait: 1200 }); },
    // the day may draw itself again while it is found (its data comes in parts): find it again then
    scroll: async t => { for (let i = 0; ; i++) { try { const l = typeof t === 'string' || t instanceof RegExp ? p.getByText(t, { exact: false }).filter({ visible: true }).first() : t(p); await l.scrollIntoViewIfNeeded({ timeout: 3000 }); break; } catch (e) { if (i >= 5) throw e; await sleep(400); } } await sleep(300); },
  };
  return H;
};

/* ---------------- the states ---------------- */
const S = {};
const W9 = (v, o = {}) => ({ scenario: 'proto', v, ...o }), W8 = (o = {}) => ({ scenario: 'proto8', n: 60, ...o });
// first start, no team: port 0 is alice-laptop in no team yet
const startTo = async (H, upto) => {
  await H.type('Your name', 'alice'); await H.press('Start a team'); if (upto === 'name') return;
  await H.type('Team name', 'acme'); await H.press('Next'); if (upto === 'relay') return;
};
S.first = { world: W9('start'), real: async H => { await H.text('Nobody else is here yet.'); }, how: 'a computer in no team: the page opens on it' };
S['start-name'] = { world: W9('start'), real: async H => startTo(H, 'name'), how: 'Your name, Start a team' };
S['start-relay'] = { world: W9('start'), real: async H => startTo(H, 'relay'), how: 'then the team name, Next' };
S['start-relay-pc'] = { world: W9('start'), real: async H => { await startTo(H, 'relay'); await H.press(/^One of our computers/); }, how: 'then One of our computers' };
S['start-relay-own'] = { world: W9('start'), real: async H => { await startTo(H, 'relay'); await H.press(/^Our own server/); }, how: 'then Our own server' };
S['start-relay-ok'] = { world: W9('start'), real: async H => { await startTo(H, 'relay'); await H.press(/^Our own server/); await H.type('The relay\u2019s address', 'relay.acme.dev'); await H.press('Test it', { wait: 900 }); }, how: 'then its address, Test it' };
S['start-relay-bad'] = { world: W9('start'), real: async H => { await startTo(H, 'relay'); await H.press(/^Our own server/); await H.type('The relay\u2019s address', 'fail.acme.dev'); await H.press('Test it', { wait: 900 }); }, how: 'an address that does not answer, Test it' };
S['start-relay-none'] = { world: W9('start'), real: async H => { await startTo(H, 'relay'); await H.press(/^None yet/); }, how: 'then None yet' };
S['start-working'] = { world: W9('start'), real: async H => { await startTo(H, 'relay'); await H.press(/^None yet/); await H.p.route('**/api/team/start', () => {}); await H.press('Start acme', { wait: 300 }); }, how: 'Start acme, while the answer has not come (the browser holds the request)' };
S['start-restart'] = { world: W9('start'), settle: 0, real: async H => { await startTo(H, 'relay'); await H.press(/^None yet/); await H.press('Start acme', { wait: 300 }); await H.text('Huddle is starting again.'); }, how: 'Start acme, while Huddle restarts' };
S['start-fail'] = { world: W9('start'), slow: 1, real: async H => { await startTo(H, 'relay'); await H.press(/^None yet/); await H.press('Start acme', { wait: 200 }); await H.p.route(/\/(api|events|resume)/, r => r.abort()); await H.sleep(2500); await H.p.clock.setFixedTime(new Date(2026, 11, 22, 14, 21, 5)); await H.text('Huddle did not come back.'); }, how: 'Start acme, Huddle never answers again (the browser refuses its requests) and the clock moves past a minute: 14:21' };
S['start-done'] = { world: W9('start'), real: async H => { await startTo(H, 'relay'); await H.press(/^None yet/); await H.press('Start acme', { wait: 300 }); await H.text('acme has started.'); }, how: 'Start acme, once back' };
S['start-words'] = { world: W9('start'), real: async H => { await startTo(H, 'relay'); await H.press(/^None yet/); await H.press('Start acme', { wait: 300 }); await H.text('acme has started.'); await H.press('Four words for one person instead'); }, how: 'then Four words for one person instead' };
S['agents-code'] = { world: W9('start'), real: async H => { await startTo(H, 'relay'); await H.press(/^None yet/); await H.press('Start acme', { wait: 300 }); await H.text('acme has started.'); await H.press(/^Connect /); }, how: 'then Connect' };
S['agents-done'] = { world: W9('start'), real: async H => { await startTo(H, 'relay'); await H.press(/^None yet/); await H.press('Start acme', { wait: 300 }); await H.text('acme has started.'); await H.press(/^Connect /); await H.code(); }, how: 'then the code typed in the window' };
// join: port 1 is eli-laptop in no team; alice-laptop (port 0) holds acme
const J = (v = 'join') => W9(v, { port: 1 });
const joinTo = async (H, link, upto) => { await H.press('Join a team'); await H.type('Your name', 'eli'); if (upto === 'paste') return; await H.type('Team link or four words', link); await H.sleep(700); if (!/^hd1-[0-9A-Za-z]{40,}/.test(link) || upto === 'press') await H.press('Read it').catch(() => {}); };
S['join-paste'] = { world: J(), real: async H => joinTo(H, '', 'paste'), how: 'eli-laptop: Join a team' };
S['join-read'] = { world: J(), real: async H => { await joinTo(H, LINK); await H.text('The link is for acme.'); }, how: 'paste the team link' };
S['join-joining'] = { world: J(), real: async H => { await joinTo(H, LINK); await H.p.route('**/api/team/join', () => {}); await H.press(/^Join acme as/, { wait: 300 }); }, how: 'Join acme as eli, while the answer has not come (the browser holds the request)' };
S['join-done'] = { world: J(), real: async H => { await joinTo(H, LINK); await H.press(/^Join acme as/, { wait: 300 }); await H.text('You are in acme.'); }, how: 'once in' };
S['join-agents'] = { world: J(), real: async H => { await joinTo(H, LINK); await H.press(/^Join acme as/, { wait: 300 }); await H.text('You are in acme.'); await H.press(/^Connect/); }, how: 'then Connect' };
S['join-compare'] = { world: J(), real: async H => { await joinTo(H, LINK); await H.press(/^Join acme as/, { wait: 300 }); await H.text('You are in acme.'); await H.press(/^Compare words with/); await H.scroll('They all match'); }, how: 'then Compare words with alice (scrolled to the words, as the prototype is)' };
S['join-bad'] = { world: J(), real: async H => { await joinTo(H, 'https://acme.slack.com/archives/C04/p1766'); await H.text('That is not a team link.'); }, how: 'paste the prototype\u2019s chat link, Read it' };
S['join-old'] = { world: J(), real: async H => { await joinTo(H, LINK2); await H.sleep(800); }, how: 'paste a link acme replaced' };
S['join-used'] = { world: J(), real: async H => { await joinTo(H, 'plum-tiger-lake-orbit', 'press'); await H.press(/^Join as eli/, { wait: 900 }); }, how: 'the four words plum-tiger-lake-orbit (nobody made them here: the stub answers used), Read it, Join as eli' };
S['join-taken'] = { world: J('taken'), real: async H => { await joinTo(H, LINK); await H.press(/^Join acme as/, { wait: 900 }); await H.p.getByPlaceholder('Another name').fill('eli-r'); await H.sleep(300); }, how: 'acme has an eli: Join acme as eli, then the prototype\u2019s other name eli-r' };
S['join-other'] = { world: J('other'), real: async H => { await H.computer(); await H.press('Join another team'); await H.type('Team link or four words', LINK); await H.sleep(900); await H.text('northwind'); }, how: 'eli-laptop is in northwind: Team, This computer, Join another team, paste the acme link' };
S['join-offline'] = { world: { ...J(), set: { offline: true } }, real: async H => { await joinTo(H, LINK); await H.press(/^Join acme as/, { wait: 900 }); }, how: 'nobody answers (stub offline), Join acme as eli' };
const second = async (H, upto) => { await H.press('Join a team'); await H.type('Your name', 'alice'); await H.type('Team link or four words', 'maple-river-cloud-seven'); await H.press('Read it').catch(() => {}); if (upto === 'words') return; await H.press(/^Join|^Add/, { wait: 300 }); await H.text('is in acme'); };
S.second = { world: W9('second', { port: 1 }), real: async H => second(H, 'words'), how: 'alice-studio-2: Join a team, the four words' };
S['second-done'] = { world: W9('second', { port: 1 }), real: async H => second(H), how: 'then Join' };
S['second-agents'] = { world: W9('second', { port: 1 }), real: async H => { await second(H); await H.press(/^Connect/); }, how: 'then Connect' };
// the team
S.team = { world: W9('five'), real: async H => H.team(), how: 'Team' };
S['team-first'] = { world: W9('first'), real: async H => H.team(), how: 'Team, acme just started (world first)' };
S['team-two'] = { world: W9('two'), real: async H => H.team(), how: 'Team, alice and bob (world two)' };
S['team-20'] = { world: W9('twenty'), real: async H => H.team(), how: 'Team, twenty people' };
S['team-joined'] = { world: W9('joined'), real: async H => H.team(), how: 'Team, fay in at 14:20' };
S.held = { world: W9('five'), real: async H => { await H.team(); await H.press('Read it'); }, how: 'Team, Read it' };
S['team-bob'] = { world: W9('five'), real: async H => H.person('bob'), how: 'Team, bob' };
S['person-gus'] = { world: W9('twenty'), real: async H => H.person('gus'), how: 'Team (twenty), gus' };
const cmp = async H => { await H.person('carol'); await H.press('Compare words'); };
S.compare = { world: W9('five'), real: cmp, how: 'Team, carol, Compare words' };
S['compare-code'] = { world: W9('five'), real: async H => { await cmp(H); await H.press('They all match'); }, how: 'then They all match' };
S['compare-nowin'] = { world: W9('five', { noWindow: true }), real: cmp, how: 'no window can open: Team, carol, Compare words' };
S['compare-done'] = { world: W9('five'), real: async H => { await cmp(H); await H.press('They all match'); await H.code(); await H.team(); }, how: 'then the code typed, back on the team' };
S.give = { world: W9('five'), real: async H => { await H.person('eli'); await H.press(/^Give eli/); }, how: 'Team, eli, Give eli more' };
S['give-code'] = { world: W9('five'), real: async H => { await H.person('eli'); await H.press(/^Give eli/); await H.press(/^Give( it)?$/); }, how: 'then Give' };
S.offline = { world: W9('five'), real: async H => H.person('dana'), how: 'Team, dana' };
S.remove = { world: W9('five'), real: async H => { await H.person('carol'); await H.press(/^Take carol out/); await H.scroll('Keep carol'); }, how: 'Team, carol, Take carol out of acme (scrolled to the question, which comes low in the panel)' };
S.removed = { world: W9('five'), real: async H => { await H.person('carol'); await H.press(/^Take carol out/); await H.press('Take carol out', { exact: true }); await H.code().catch(() => {}); await H.team(); }, how: 'then Take carol out, Team' };
S.invite = { world: W9('five'), real: async H => { await H.team(); await H.press('Invite someone'); }, how: 'Team, Invite someone' };
S['invite-new'] = { world: W9('five'), real: async H => { await H.team(); await H.press('Invite someone'); await H.press('Make a new link'); }, how: 'then Make a new link' };
S['invite-friend'] = { world: W9('five'), real: async H => { await H.team(); await H.press('Invite someone'); await H.press('Make four words'); }, how: 'then Make four words' };
S['invite-me'] = { world: W9('five'), real: async H => { await H.team(); await H.press('Invite someone'); await H.press('Make the words'); }, how: 'then Make the words (another computer of yours)' };
S['invite-me-words'] = { world: W9('five'), real: async H => { await H.team(); await H.press('Invite someone'); await H.press('Make the words'); await H.code(); }, how: 'then the code typed' };
S['invite-me-joined'] = { why: 'the stub has no way to bring the other computer in while this page waits; the page shows it as the team after a restart, not as this state' };
// this computer
S.computer = { world: W9('five'), real: async H => H.computer(), how: 'Team, This computer' };
S['computer-first'] = { world: W9('first'), real: async H => H.computer(), how: 'world first: Team, This computer' };
S['agent-connect'] = { world: W9('five'), real: async H => { await H.computer(); await H.press('Connect Gemini CLI', { wait: 900 }); }, how: 'This computer, Gemini CLI\u2019s Connect (the window opens at once: the code)' };
S['setting-raise'] = { world: W9('five'), real: async H => { await H.computer(); await H.press('held for you'); await H.p.getByRole('button', { name: 'delivered', exact: true }).first().waitFor({ timeout: 4000 }); await H.press('delivered', { exact: true }); }, how: 'held for you, delivered' };
S['setting-saved'] = { world: W9('five'), real: async H => { await H.computer(); await H.press('held for you'); /* the choices are drawn under the sentence: wait for them */ await H.p.getByRole('button', { name: 'refused', exact: true }).first().waitFor({ timeout: 4000 }); await H.press('refused', { exact: true }); await H.text('Saved.'); }, how: 'held for you, refused' };
S.folders = { world: W9('five'), real: async H => { await H.computer(); await H.press('Change', { exact: true }); }, how: 'Change (folders kept off)' };
S['health-run'] = { world: W9('five'), settle: 100, real: async H => { await H.computer(); await H.press('Check again', { wait: 1600 }); }, how: 'Check again, shot while the checks run (about half of them done)' };
S['health-problems'] = { world: W9('five', { health: 'problems' }), real: async H => H.computer(), how: 'world with Claude Code\u2019s hooks lost' };
S['health-all'] = { world: W9('five'), real: async H => { await H.computer(); await H.press('See every check'); }, how: 'See every check' };
S.more = { world: W9('five'), real: async H => { await H.computer(); await H.press(/^Network, storage/); }, how: 'Network, storage' };
const relay = async H => { await H.computer(); await H.press(/^Network, storage/); };
S['setting-restart'] = { world: W9('five'), real: async H => { await relay(H); await H.press(/^How computers connect: /); await H.press(/^one of our computers/i); await H.press('Use it'); }, how: 'Network, storage, the relay: our own server, relay.acme.dev, one of our computers, Use it (the code)' };
S['relay-test'] = { world: W9('five'), real: async H => { await relay(H); await H.press('Test it', { wait: 900 }); }, how: 'Network, storage, the relay: Test it' };
S['relay-unset'] = { world: W9('five', { relay: { kind: 'unset' } }), real: async H => { await H.computer(); await H.press(/^Network, storage/); }, how: 'a team with no relay chosen: Network, storage' };
S['history-clear'] = { world: W9('five'), real: async H => { await H.computer(); await H.press(/^Network, storage/); await H.press('Delete them now'); }, how: 'Network, storage, Delete them now' };
S.record = { world: W9('five'), real: async H => { await H.computer(); await H.press('The record of approvals', { wait: 900 }); }, how: 'This computer, The record of approvals (it opens under the computer page, which scrolls to it)' };
S['record-check'] = { world: W9('five'), real: async H => { await H.computer(); await H.press('The record of approvals', { wait: 900 }); await H.press('Check a copy someone sent you'); /* the file field is drawn again once the record is read: wait for it */ await H.text('Choose the file'); await H.sleep(400); const dir = fs.mkdtempSync(require('path').join(require('os').tmpdir(), 'cmp-')), f = dir + '/dana-approvals.json'; const d0 = Date.UTC(2026, 10, 21, 9), rows = Array.from({ length: 48 }, (_, i) => ({ seq: i + 1, request: 'q' + i, at: d0 + Math.round(i * 29 / 47) * 86400000 + (i % 5) * 3600000 })); fs.writeFileSync(f, JSON.stringify({ v: 1, kind: 'huddle-approval-record', machine: '5b40e7a2'.repeat(8), person: 'dana', exported_at: Date.UTC(2026, 11, 20, 17), team: null, rows, head: null })); /* the prototype's copy: 48 requests from dana, 21 Nov to 20 Dec */ await H.p.locator('input[type=file]').first().setInputFiles(f); await H.text('checks out').catch(() => {}); fs.rmSync(dir, { recursive: true }); await H.sleep(400); }, how: 'The record of approvals, Check a copy someone sent you, a copy of 48 requests from dana (21 Nov to 20 Dec) written by the recipe' };
S.leave = { world: W9('five'), real: async H => { await H.computer(); await H.press('Leave acme'); }, how: 'Leave acme' };
S.left = { world: W9('five'), real: async H => { await H.computer(); await H.press('Leave acme'); await H.press('Leave acme', { exact: true, last: true, wait: 300 }); await H.text('You left acme.'); await H.p.getByText('Huddle is starting again').waitFor({ state: 'hidden', timeout: 12000 }).catch(() => {}); await H.sleep(400); }, how: 'Leave acme, Leave acme, then the restart ends' };
S.uninstall = { world: W9('five'), real: async H => { await H.computer(); await H.press('Take Huddle off this computer'); }, how: 'Take Huddle off this computer' };
// the project day (design10's day under it in the prototype too)
S['proj-none'] = { world: W9('noproj'), real: async H => { await H.zoom('project'); }, how: 'alice in no project yet (world noproj: her own sessions by repository), Project' };
S['proj-new'] = { world: W9('noproj'), real: async H => { await H.zoom('project'); await H.press(/^Make a project/); }, how: 'alice in no project yet, Project, Make a project' };
S['proj-made'] = { world: W9('noproj'), real: async H => { await H.zoom('project'); await H.press(/^Make a project/); await H.type('Project name', 'billing'); await H.press(/^acme\/billing/).catch(() => {}); await H.press(/^acme\/payments/).catch(() => {}); await H.press('Make billing', { wait: 1500 }); }, how: 'alice in no project yet, Project, Make a project: billing, its repository, Make billing' };
S['proj-add'] = { world: W9('noproj'), real: async H => { await H.zoom('project'); await H.press(/^Make a project/); await H.type('Project name', 'billing'); await H.press(/^acme\/billing/).catch(() => {}); await H.press(/^acme\/payments/).catch(() => {}); await H.press('Make billing', { wait: 1500 }); await H.press(/^eli, not in/, { wait: 900 }); }, how: 'then eli in the panel’s People (the code)' };
const panel = async H => { await H.press('acme/payments, acme/payments-docs', { wait: 900 }).catch(() => H.press(/The project payments-api/, { wait: 900 })); };
S['proj-panel'] = { world: W8(), real: panel, how: 'the project\u2019s repositories (acme/payments, acme/payments-docs)' };
S['proj-let'] = { world: W8({ set: {} }), real: async H => { await panel(H); await H.press('Let bob-studio in'); }, how: 'the project panel, Let bob-studio in (the code)' };
S['proj-repo'] = { world: W8(), real: async H => { await panel(H); await H.press('Add a repository'); }, how: 'the panel, Add a repository' };
S.gate = { world: W8(), real: async H => { await panel(H); await H.scroll('Before an agent acts'); }, how: 'the panel, Before an agent acts' };
S['gate-loosen'] = { world: W8(), real: async H => { await panel(H); await H.click('#side .give button', { has: 'changes and commands' }); await H.press('git push', { exact: true }).catch(() => H.press('commands only')); }, how: 'the panel, a looser rule: git push (the pick in the panel\u2019s sentence, not dana\u2019s word in the key)' };
S['proj-end'] = { world: W8(), real: async H => { await panel(H); await H.press(/^End (this project|payments-api)$/); }, how: 'the panel, End this project' };
S['new-session'] = { world: W8(), real: async H => { await H.scroll('New session'); }, how: 'the day, New session, under the strands' };
S['new-session-folder'] = { world: W8(), real: async H => { await H.press('~/code/payments', { wait: 700 }); await H.scroll('~/code/payments-docs').catch(() => {}); }, how: 'New session, the folder' };
S.week = { world: W8(), real: async H => { await H.scroll(p => p.locator('#proj .wk9 h2').first()); await H.sleep(800); }, how: 'This week under the project day (sum.js), scrolled to it' };
S.refuse = { world: W8({ st: 'approve' }), real: async H => { await H.press('Refuse'); }, how: 'dana asks approval (world approve), Refuse' };
S['approver-offline'] = { world: W8({ st: 'offline' }), real: async H => { await H.text('Waits for dana'); }, how: 'a call of error-pages waits at the gate for dana, offline since 11:40 (world offline: the view\u2019s gates)' };
// a guest arrives: bob, in retry-timeouts
S.arrive = { world: W8({ port: 1, arrive: 'shared' }), real: async H => { await H.open(); }, how: 'bob\u2019s page: retry-timeouts, joined at 14:20; the six earlier turns came from alice\u2019s computer' };
S['arrive-open'] = { world: W8({ port: 1, arrive: 'shared' }), real: async H => { await H.open(); await H.press('Unfold them'); }, how: 'then Unfold them' };
S['arrive-getting'] = { world: W8({ port: 1, arrive: 'getting' }), real: async H => { await H.open(); }, how: 'bob\u2019s page while the earlier turns are asked of alice\u2019s computer' };
S['arrive-none'] = { world: W8({ port: 1, arrive: 'none' }), real: async H => { await H.open(); }, how: 'bob\u2019s page when alice shares only from when it went live' };
S.stopped = { world: W9('five'), real: async H => { await H.team(); await H.stop(); await H.text('Looking for it every few seconds.'); }, how: 'Team, Huddle stops (the stub)' };
S['stopped-back'] = { world: W9('five'), real: async H => { await H.team(); await H.stop(); await H.text('Looking for it every few seconds.'); await H.start(); await H.press('Try now', { wait: 900 }); await H.text('Huddle is back.'); }, how: 'then it comes back, Try now' };

exports.states = () => {
  const out = P9KEYS.map(k => ({ key: k, proto: '?p9=' + k + (k === 'refuse' ? '#st=approve' : ''), dark: DARK.has(k), ...(S[k] || { why: 'no recipe' }) }));
  // design10: the project day, a session, a turn and a file, 6 and 60 turns, the host alice and the guest bob
  for (const lv of ['project', 'session', 'turn', 'file']) for (const who of ['alice', 'bob']) for (const n of [6, 60]) {
    const key = `p8/${lv}/${who}/${n}`;
    out.push({ key, proto: 'p8', dark: DARK.has(key), how: `${who}\u2019s page${lv === 'project' ? '' : ', retry-timeouts'}${lv === 'turn' ? ', Turn' : lv === 'file' ? ', File' : ''}`, world: { scenario: 'proto8', n, port: who === 'bob' ? 1 : 0 },
      protoDo: async (p, sleep) => { await p.click(`[data-v=${who}]`); await sleep(300); await p.click(`[data-n="${n}"]`); await sleep(600); if (lv !== 'project') { await p.click(`#zoom [data-z=${lv}]`); await sleep(1200); } },
      real: async H => { if (lv === 'project') return; await H.open(); await H.p.mouse.move(2, 2); await H.sleep(300); if (lv !== 'session') await H.zoom(lv); } });
  }
  return out;
};
