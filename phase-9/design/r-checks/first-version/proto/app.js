'use strict';
/* The prototype: every state by name (?s=NAME), light or dark (?dark=1), without this bar for pictures (?clean=1). */
{
const q = new URLSearchParams(location.search), CK = HUD.ck;
if (q.get('dark')) document.documentElement.dataset.theme = 'dark';
const S = {
  'well': ['well'], 'checking': ['well', { checking: true }], 'every': ['well', { every: true }], 'every-copied': ['well', { every: true, copied: 'report' }],
  'hooks': ['hooks'], 'hooks-code': ['hooks', { code: { key: 'hooks', code: 'K7QM', what: 'Putting them back writes Huddle\u2019s two hooks into ~/.claude/settings.json again.' } }], 'hooks-done': ['hooks', { done: 'hooks', mend: true }],
  'every-hooks': ['hooks', { every: true }],
  'codex': ['codex'], 'rules': ['rules'], 'rules-done': ['rules', { done: 'rules' }], 'login': ['login'],
  'relay': ['relay'], 'relay-copied': ['relay', { copied: true }], 'none': ['none'], 'none-ways': ['none', { relayEdit: { kind: null, url: '', test: null } }],
  'offline': ['offline'], 'nowindow': ['nowindow'], 'port': ['port'], 'many': ['many'], 'first': ['first'], 'twenty': ['twenty'],
  'pick-inbound': ['well', {}, 'inbound'], 'held-saved': ['well', { saved: { key: 'inbound', text: 'Saved.', undo: () => {} } }, null, d => { d.M.settings.inbound = 'hold' }],
  'hooks-refused': ['hooks', { code: { key: 'hooks', refused: true } }],
  'undone': ['well', { saved: { key: 'inbound', text: 'Back as it was.', undo: null } }],
  'nowindow-hooks': ['hooks', {}, null, d => { d.noWindow = true; d.state.window = { ok: false, why: 'no one is logged in at this Mac\u2019s screen' } }],
  'undo-code': ['well', { code: { key: 'inbound', code: 'K7QM', what: 'Delivered means teammates\u2019 agents reach yours without asking you first.' } }],
  'paths-code': ['well', { code: { key: 'share_paths', code: '4R2X', what: 'The full path shows teammates in your projects every folder above your repositories.' } }],
  'folders': ['well', { folders: true, folderPick: '~/code/storefront' }], 'folder-saved': ['well', { saved: { key: 'folder', text: 'Saved: sessions in ~/code/storefront stay here.', undo: () => {} } }, null, d => d.M.settings.folders_off.push('~/code/storefront')],
  'keep': ['well', { keep: true }], 'turns-sure': ['well', { keep: true, sure: 'turns' }],
  'relay-change': ['well', { relayEdit: { kind: 'own', url: 'relay.acme.dev', test: null } }], 'relay-test': ['well', { relayEdit: { kind: 'own', url: 'relay2.acme.dev', test: 'ok' } }],
  'relay-code': ['well', { relayEdit: { kind: 'own', url: 'relay2.acme.dev', test: 'ok' }, code: { key: 'relay', code: '4R2X' } }], 'relay-restart': ['well', { restarting: true }],
  'gemini': ['well', { connecting: 'gemini' }], 'gemini-code': ['well', { connecting: 'gemini', code: { key: 'agent:gemini', code: 'P6JR' } }],
  'peer-trying': ['well', { peer: 'trying' }], 'peer-none': ['well', { peer: 'none' }],
  'leave': ['well', { sure: 'leave', preview: 'leave' }], 'remove': ['well', { sure: 'remove', preview: 'remove' }],
};
HUD.states = S;
const name = q.get('s') || 'well';
function go(n, keep) {
  const [sc, o = {}, pick, edit] = S[n] || S.well;
  const d = HUD.sample.scenario(sc);
  if (edit) edit(d);
  HUD.state = d.state;
  CK.reset(JSON.parse(JSON.stringify(o, (k, v) => typeof v === 'function' ? undefined : v)));
  Object.assign(CK.ui(), Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === 'object' && v && Object.values(v).some(x => typeof x === 'function'))));
  CK.render(d, { after: () => { if (pick) { const b = [...document.querySelectorAll('button.pick')].find(e => /Messages from/.test(e.getAttribute('aria-label') || '')); b?.click() } } });
  if (!keep) history.replaceState(null, '', '?' + new URLSearchParams({ ...Object.fromEntries(q), s: n }));
  document.querySelectorAll('#proto button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.s === n)));
}
HUD.redraw = () => CK.draw();
if (!q.get('clean')) { const bar = document.createElement('nav'); bar.id = 'proto'; bar.setAttribute('aria-label', 'Prototype states');
  for (const n of Object.keys(S)) { const b = document.createElement('button'); b.textContent = n; b.dataset.s = n; b.onclick = () => go(n); bar.append(b) }
  const t = document.createElement('button'); t.textContent = 'light/dark'; t.onclick = () => { const r = document.documentElement; r.dataset.theme = r.dataset.theme === 'dark' ? 'light' : 'dark' }; bar.append(t); document.body.append(bar) }
let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => CK.draw(), 120) });
go(name, true);
}
