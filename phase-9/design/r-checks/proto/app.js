'use strict';
/* The prototype: every state by name (?s=NAME), light or dark (?dark=1), without this bar for pictures (?clean=1).
   Each state is [scenario, ui, change to the data]. */
{
const q = new URLSearchParams(location.search), CK = HUD.ck;
if (q.get('dark')) document.documentElement.dataset.theme = 'dark';
const S = {
  /* arrival */
  'well': ['well'], 'checking': ['well', { checking: true }], 'inked': ['well', { anim: { ink: true } }], 'first': ['first'], 'long': ['long'], 'twenty': ['twenty'], 'twenty-open': ['twenty', { fold: false }],
  'report-copied': ['well', { copied: 'report' }],
  /* breaks: where, what, one press */
  'hooks': ['hooks'], 'hooks-code': ['hooks', { code: { key: 'hooks', code: 'K7QM' } }], 'hooks-refused': ['hooks', { code: { key: 'hooks', refused: true } }],
  'hooks-done': ['hooks', { done: 'hooks', anim: { mend: true } }], 'hooks-open': ['hooks', { open: 'agent:claude' }],
  'nowindow': ['nowindow'], 'nowindow-hooks': ['hooks', {}, d => { d.noWindow = true; d.state.window = { ok: false, why: 'no one is logged in at this Mac\u2019s screen' } }],
  'codex': ['codex'], 'rules': ['rules'], 'rules-done': ['rules', { done: 'rules' }], 'login': ['login'], 'login-done': ['login', { done: 'login' }],
  'offline': ['offline'], 'relay': ['relay'], 'relay-copied': ['relay', { copied: 'relay' }], 'relay-done': ['relay', { done: 'relay' }],
  'none': ['none'], 'none-ways': ['none', { open: 'net', relayEdit: { kind: null, url: '', test: null } }], 'port': ['port', { open: 'net' }], 'many': ['many'],
  /* places, opened */
  'open-agent': ['well', { open: 'agent:claude' }], 'open-codex': ['well', { open: 'agent:codex' }], 'open-huddle': ['well', { open: 'huddle' }], 'open-out': ['well', { open: 'out' }],
  'open-net': ['well', { open: 'net' }], 'open-team': ['well', { open: 'team' }], 'checks-raw': ['hooks', { open: 'agent:claude', raw: true }],
  /* settings, every state from first sight to undone */
  'pick-inbound': ['well', { open: 'team' }, null, 'Messages from'], 'held-saved': ['well', { open: 'team', saved: { key: 'inbound', text: 'Saved.', undo: true }, anim: { team: true } }, d => { d.M.settings.inbound = 'refuse' }],
  'undo-code': ['well', { open: 'team', code: { key: 'inbound', code: 'K7QM' } }, d => { d.M.settings.inbound = 'refuse' }], 'undone': ['well', { open: 'team', saved: { key: 'inbound', text: 'Back as it was.' } }],
  'paths-code': ['well', { open: 'out', code: { key: 'share_paths', code: '4R2X' } }], 'paths-less': ['well', { open: 'out', saved: { key: 'share_paths', text: 'Saved.' }, anim: { cap: true } }],
  'folders': ['well', { open: 'out', folders: true, folderPick: '~/code/storefront' }], 'folder-saved': ['well', { open: 'out', saved: { key: 'folder', text: 'Saved: sessions in ~/code/storefront stay here.', undo: true }, anim: { stub: true } }, d => d.M.settings.folders_off.push('~/code/storefront')],
  'keep': ['well', { open: 'huddle', more: true }], 'turns-sure': ['well', { open: 'huddle', sure: 'turns' }],
  'relay-change': ['well', { open: 'net', relayEdit: { kind: 'own', url: 'relay2.acme.dev', test: null } }], 'relay-test': ['well', { open: 'net', relayEdit: { kind: 'own', url: 'relay2.acme.dev', test: 'ok' } }],
  'relay-code': ['well', { open: 'net', relayEdit: { kind: 'own', url: 'relay2.acme.dev', test: 'ok' }, code: { key: 'relay', code: '4R2X' } }], 'relay-restart': ['well', { restarting: true }],
  'gemini': ['well', { connecting: 'gemini', open: 'agent:gemini' }], 'gemini-code': ['well', { connecting: 'gemini', open: 'agent:gemini', code: { key: 'agent:gemini', code: 'P6JR' } }],
  'gemini-done': ['well', { anim: { joined: true } }, d => Object.assign(d.M.agents[2], { state: 'connected', days: Array(14).fill(0), last: null, today: 0 })],
  'peer-trying': ['well', { open: 'team', peer: 'trying' }], 'peer-none': ['well', { open: 'team', peer: 'none' }],
  'take-out': ['well', { open: 'agent:codex', sure: 'out:codex' }], 'leave': ['well', { open: 'team', sure: 'leave', preview: 'leave' }], 'remove': ['well', { open: 'huddle', sure: 'remove', preview: 'remove' }],
};
HUD.states = S;
const name = q.get('s') || 'well';
function go(n, keep) {
  const [sc, o = {}, edit, pick] = S[n] || S.well;
  const d = HUD.sample.scenario(sc);
  if (edit) edit(d);
  HUD.state = d.state;
  CK.reset(JSON.parse(JSON.stringify(o)));
  CK.render(d, { after: () => { if (pick) { const b = [...document.querySelectorAll('button.pick')].find(e => (e.getAttribute('aria-label') || '').startsWith(pick)); b?.click() } } });
  if (!keep) history.replaceState(null, '', '?' + new URLSearchParams({ ...Object.fromEntries(q), s: n }));
  document.querySelectorAll('#proto button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.s === n)));
}
HUD.go = go;
HUD.redraw = () => CK.draw();
if (!q.get('clean')) { const bar = document.createElement('nav'); bar.id = 'proto'; bar.setAttribute('aria-label', 'Prototype states');
  for (const n of Object.keys(S)) { const b = document.createElement('button'); b.textContent = n; b.dataset.s = n; b.onclick = () => go(n); bar.append(b) }
  const t = document.createElement('button'); t.textContent = 'light/dark'; t.onclick = () => { const r = document.documentElement; r.dataset.theme = r.dataset.theme === 'dark' ? 'light' : 'dark' }; bar.append(t); document.body.append(bar) }
let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => CK.draw(), 120) });
document.fonts?.ready.then(() => CK.draw());
go(name, true);
}
