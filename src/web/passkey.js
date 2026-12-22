'use strict';
/* Passkeys on the Huddle page (DESIGN.md, "Passkeys"). On a computer without a screen, once its person has a passkey,
   what Huddle's window confirms elsewhere (allowing a teammate's call, giving a right, letting someone drive, letting
   more into a project, moving the relay, comparing words) is confirmed with that passkey on the team relay's confirm
   page instead: api.js hands those calls here, and the button where the thing waits is the one the person presses.
   The page opens the relay's page inside that click, hands it what the agent wrote by message, and sends the answer
   back to Huddle, which checks it; the computers that act on it check it again. What this file draws itself: the
   passkeys part of the Computer page, a teammate's passkey or screen to confirm on the Team page's list, and why a
   call allowed with a passkey was not taken. Nothing here runs while the page is idle. */
(() => {
const API = HUD.api;
let S = null, loading = null, flow = null;
const C = () => HUD.core;
const redraw = () => { try { HUD.core?.redraw?.(); } catch (e) {} };
const seen = new Set();

/* what passkeys are like here; read when the page starts, when it comes back into view, and after each action */
let loadedAt = 0;
const load = () => loading || (loading = API.passkeys().then(s => { S = s && s.in_team ? s : null; loadedAt = Date.now(); }, () => {}).finally(() => { loading = null; redraw(); }));
const ready = () => !!(S && S.no_screen && S.passkeys > 0 && !S.why_not);

/* One confirmation: the relay's page opened inside the click, then the answer. Resolves as a Huddle answer does
   (`{said}`), or throws its refusal in plain words. */
function confirm(ask) {
  if (flow) return Promise.reject(new Error('A confirm page is open already: finish there, or close it.'));
  const w = window.open('about:blank', 'huddle-passkey');
  if (!w) return Promise.reject(new Error('Your browser kept the confirm page from opening. Let this page open pop-ups, then press again.'));
  return new Promise((resolve, reject) => {
    const done = (f, x) => { if (!flow) return; clearInterval(flow.watch); removeEventListener('message', flow.on); flow = null; f(x); load(); };
    flow = { w, on: null, watch: 0 };
    flow.on = async e => {
      const p = flow; if (!p || !p.r || e.origin !== p.r.origin || e.source !== w) return;
      const d = e.data || {};
      if (d.nonce !== p.r.nonce) return;
      if (d.huddle === 'ready' && p.r.input != null && !p.sent) { p.sent = true; w.postMessage({ huddle: 'input', input: p.r.input }, p.r.origin); return; }
      if (d.huddle !== 'answer' || p.finishing) return;
      p.finishing = true;
      try { const r = await API.passkeyFinish(p.r.nonce, d.assertion); try { w.close(); } catch (x) {} done(resolve, { said: r.said || 'Confirmed with your passkey.' });
        /* the owner's computer checks an allow itself: if it does not take it, the call comes back here with why */
        if (ask.request) for (const t of [2500, 8000]) setTimeout(() => { load(); C()?.refetch?.(0); }, t); }
      catch (x) { done(reject, x); }
    };
    addEventListener('message', flow.on);
    /* a page closed without an answer gives the button back; checked only while one is open */
    flow.watch = setInterval(() => { if (w.closed && flow && !flow.finishing) done(reject, new Error('The confirm page was closed. Nothing was confirmed.')); }, 700);
    API.passkeyBegin(ask, location.origin).then(r => {
      if (!flow) return;
      flow.r = r; w.location.assign(r.url);
      C()?.say?.('Confirm with your passkey on the page that opened. It names exactly what you confirm.');
    }, x => { try { w.close(); } catch (y) {} done(reject, x); });
  });
}

/* api.js asks here first: a passkey confirms it only on a computer without a screen whose person has one */
API.passkeyRoute(ask => {
  if (!ready()) return null;
  return confirm(ask);
});

const h = (...a) => C().h(...a);
const btn = (t, f, o) => h('button', { cls: 'k s' + (o ? ' o' : ''), on: f, type: 'button' }, t);
let said = null, adding = false;
const act = async (p, ok) => { said = null; try { const r = await p; said = { t: (r && r.said) || ok, bad: false }; } catch (e) { said = { t: e.message, bad: true }; } load(); redraw(); };

/* registering a passkey: the relay's register page makes it there, and the record and its answer come back here */
function register() {
  if (flow) return;
  const w = window.open('about:blank', 'huddle-passkey');
  if (!w) { said = { t: 'Your browser kept the page from opening. Let this page open pop-ups, then press again.', bad: true }; redraw(); return; }
  adding = true; redraw();
  flow = { w, watch: 0 };
  const end = t => { clearInterval(flow?.watch); removeEventListener('message', on); flow = null; adding = false; if (t) said = { ...t, n: S?.passkeys || 0 }; load(); redraw(); };
  const on = async e => {
    if (!flow?.r || e.origin !== flow.r.origin || e.source !== w) return;
    const d = e.data || {};
    if (d.nonce !== flow.r.nonce || d.huddle !== 'registered' || flow.finishing) return;
    flow.finishing = true;
    try { const r = await API.passkeyRegistered(flow.r.nonce, d.record, d.assertion); end({ t: r.said || 'Your passkey was added.', bad: false }); }
    catch (x) { end({ t: x.message, bad: true }); }
  };
  addEventListener('message', on);
  flow.watch = setInterval(() => { if (w.closed && flow && !flow.finishing) end({ t: 'The page was closed. No passkey was added.', bad: true }); }, 700);
  API.passkeyRegister(location.origin).then(r => { if (!flow) return; flow.r = r; w.location.assign(r.url); }, x => { try { w.close(); } catch (y) {} end({ t: x.message, bad: true }); });
}

const plural = (n, one, more) => `${n} ${n === 1 ? one : more}`;

HUD.passkey = {
  ready,
  refresh: load,
  /* the words for a button where the thing waits */
  label: kind => ready() ? (kind === 'approval' ? 'Allow with your passkey' : null) : null,
  /* why a call allowed with a passkey here did not count at its owner's computer, beside that call */
  notTaken(id) {
    const w = (S?.waiting || []).find(x => x.id === id);
    /* a call this page has not read about yet, or the page draws it again after a while (an allow its owner's computer
       did not take comes back as it was): read again, then draw again */
    if ((!w && S && !seen.has(id)) || Date.now() - loadedAt > 5000) { seen.add(id); load(); }
    if (!w || !w.not_taken) return null;
    return h('span', { cls: 'pkey9n', role: 'alert' }, `${w.owner}\u2019s computer did not take your allow: ${String(w.not_taken).replace(/^not taken:\s*/, '').replace(/[.\s]*$/, '.')} Nothing ran. Allow it again, or refuse it.`);
  },
  /* the note on a page whose window cannot open here: what the passkey covers, or how to have one */
  note() {
    if (!S || !S.no_screen) return null;
    if (S.why_not) return h('p', {}, S.why_not);
    if (!S.passkeys) return h('p', {}, 'With a passkey you confirm here what your teammates\u2019 computers act on: allowing their calls, giving rights, letting someone drive, letting people into a project. ', HUD.nav.where() === 'computer' ? 'Add one below, under Your passkey.' : h('button', { cls: 'lnk', on: () => HUD.nav.place('computer') }, 'Add one on the Computer page'));
    return h('p', {}, 'Allowing teammates\u2019 calls, giving rights, letting someone drive, letting people into a project, moving the relay and comparing words you confirm with your passkey instead. Connecting agents and making words for another computer of yours need a computer of yours with a screen.');
  },
  /* the Computer page's part: on a computer without a screen, the person's passkeys */
  section() {
    if (!S || !S.no_screen) return null;
    /* what was said on adding a passkey (bind it) is old once a teammate bound it */
    if (said && !said.bad && said.n != null && (S.passkeys || 0) > said.n) said = null;
    const sec = h('section', { cls: 'pkey9', id: 'pkey9', 'aria-labelledby': 'pkey9h' }, h('h2', { cls: 'h9 mt4', id: 'pkey9h' }, 'Your passkey'));
    sec.append(h('p', {}, 'This computer has no screen only you reach, and an agent here acts as you. What your teammates\u2019 computers act on you confirm with a passkey, on your team\u2019s relay; their computers check it themselves. It does not stop an agent with a shell from what it can do on this computer.'));
    if (S.why_not) sec.append(h('p', { cls: 'bad' }, S.why_not));
    else if (!S.passkeys) {
      sec.append(h('p', {}, 'You have no passkey yet. Add one here, then a teammate with a screen binds it: you read them six words from the relay\u2019s page, and they compare them in Huddle\u2019s window on their computer.'));
      sec.append(h('div', { cls: 'row9' }, adding ? h('p', { cls: 'say' }, 'Make your passkey on the page that opened.') : btn('Add a passkey', register)));
    } else {
      sec.append(h('p', {}, `${plural(S.passkeys, 'passkey of yours counts', 'passkeys of yours count')}. `, h('span', { cls: 'mono' }, S.mine.map(c => c.slice(0, 12)).join(', '))));
      sec.append(h('div', { cls: 'row9' }, adding ? h('p', { cls: 'say' }, 'Make your passkey on the page that opened.') : btn('Add another passkey', register, 1)));
    }
    for (const u of S.unconfirmed || []) sec.append(h('p', { cls: 'bad' }, `Your change to project ${u.project} does not count on your teammates\u2019 computers: ${u.why}. Make it again; you confirm it with your passkey.`));
    if (S.checking && S.not_checking?.length) sec.append(h('p', { cls: 'as' }, `${C().list(S.not_checking)} ${S.not_checking.length === 1 ? 'runs' : 'run'} an older Huddle that does not check passkeys.`));
    if (said) sec.append(h('p', { cls: said.bad ? 'bad' : 'say', role: said.bad ? 'alert' : 'status' }, said.t));
    return sec;
  },
  /* the Team page's list of what waits for you: a teammate's passkey to bind, a teammate's screen to confirm */
  waits() {
    const out = [];
    for (const a of S?.asks || []) out.push({ t: `${a.person} asks you to bind a passkey, from ${a.person}/${a.machine}. Bind it only while ${a.person} reads you these words from the relay\u2019s page, by voice or in person: ${a.words}.`, b: 'Bind it', go: () => act(API.passkeyBind(a.ask).then(r => { if (r.confirm) C().showCode('pk:' + a.ask, r.confirm, r.said); return r; }), 'Type the code into the window Huddle opened.') });
    for (const k of S?.kinds || []) out.push({ t: `${k.person}/${k.machine} says it is a computer with a screen only ${k.person} uses. Confirm it only if ${k.person} told you so in person or by voice.`, b: 'Confirm it', go: () => act(API.passkeyKind(k.endpoint).then(r => { if (r.confirm) C().showCode('pk:' + k.endpoint, r.confirm, r.said); return r; }), 'Type the code into the window Huddle opened.') });
    return out;
  },
};
load();
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
})();
