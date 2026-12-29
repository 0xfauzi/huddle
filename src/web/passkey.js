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
/* what the page shows from the daemon is at most 15 s old when it is drawn again: a teammate's passkey taken away shows */
const fresh = () => { if (S && !loading && Date.now() - loadedAt > 15000) load(); };
const load = () => loading || (loading = API.passkeys().then(s => { S = s && s.in_team ? s : null; loadedAt = Date.now(); }, () => {}).finally(() => { loading = null; redraw(); }));
const ready = () => !!(S && S.no_screen && S.passkeys > 0 && !S.why_not);

/* One confirmation: the relay's page opened inside the click, then the answer. Resolves as a Huddle answer does
   (`{said}`), or throws its refusal in plain words. */
/* why a waiting call can no longer be allowed here, in a person's words */
const cannotSay = w => w && w.cannot ? ({ 'the grant was revoked': `${w.owner} took back your right to approve`, 'the grant has expired': 'your right to approve has run out' }[w.cannot] || w.cannot) : null;
function confirm(ask) {
  if (flow) return Promise.reject(new Error('A confirm page is open already: finish there, or close it.'));
  const gone = ask.request && cannotSay((S?.waiting || []).find(x => x.id === ask.request));
  if (gone) return Promise.reject(new Error(`You can no longer allow it: ${gone}. Nothing ran.`));
  // a new window each time: one still open from before (the register page stays open with its words) would only get
  // a new #fragment, which does not load the page again
  return answered(() => API.passkeyBegin(ask, location.origin), ask);
}
/* opens the relay's confirm page `begin` gives, and waits for its answer */
function answered(begin, ask) {
  if (flow) return Promise.reject(new Error('A confirm page is open already: finish there, or close it.'));
  const w = window.open('about:blank', 'huddle-passkey-' + Date.now());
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
    begin().then(r => {
      if (!flow) return;
      flow.r = r; w.location.assign(r.url);
      C()?.say?.('Confirm with your passkey on the page that opened. It names exactly what you confirm.');
    }, x => { try { w.close(); } catch (y) {} done(reject, x); });
  });
}

/* what Huddle's window would ask on a computer with a screen (going live, a setting that shares more): the daemon made
   the confirm page's record already, and this page adds the address the answer comes back to */
API.passkeyInstead(p => answered(async () => ({ ...p, url: `${p.url}&o=${location.origin}` }), {}));

/* api.js asks here first: a passkey confirms it only on a computer without a screen whose person has one */
API.passkeyRoute(ask => {
  if (!ready()) return null;
  return confirm(ask);
});

const h = (...a) => C().h(...a);
const btn = (t, f, o) => h('button', { cls: 'k s' + (o ? ' o' : ''), on: f, type: 'button' }, t);
let said = null, adding = false;
const ui = { sure: null };
let waitT = 0, pollT = 0;
const wsaid = {};
/* while a window's code shows, read again every 2 seconds: the wait goes once the window was answered */
const poll = () => { if (!pollT) pollT = setTimeout(() => { pollT = 0; load(); }, 2000); };
const act = async (p, ok) => { said = null; try { const r = await p; said = { t: (r && r.said) || ok, bad: false }; } catch (e) { said = { t: e.message, bad: true }; } load(); redraw(); };

/* registering a passkey: the relay's register page makes it there, and the record and its answer come back here */
function register() {
  if (flow) return;
  const w = window.open('about:blank', 'huddle-passkey-' + Date.now());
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

/* passkeys of `person` taken away lately, in a sentence: by which computer and when */
const removedSay = (person, mine) => {
  const rs = (S?.removed?.[person] || []).slice().sort((a, b) => b.at - a.at);
  if (!rs.length) return null;
  const D = HUD.draw, r = rs[0], at = D.today(r.at) ? 'today at ' + new Date(r.at).toTimeString().slice(0, 5) : 'on ' + D.day(r.at);
  const by = !r.by ? 'a computer no longer in the team' : r.by[0] === person ? (mine ? `your ${r.by[1]}` : `${person}\u2019s ${r.by[1]}`) : `${r.by[0]}\u2019s ${r.by[1]}`;
  return `${mine ? 'A passkey of yours' : `A passkey of ${person}\u2019s`} was taken away by ${by} ${at}${rs.length > 1 ? `, and ${rs.length - 1} more this week` : ''}.`;
};
const plural = (n, one, more) => `${n} ${n === 1 ? one : more}`;

const LATER = new Set();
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
  /* in place of Allow and Refuse, on a call this person can no longer answer (a right taken back while it waited) */
  cannot(id) {
    const w = (S?.waiting || []).find(x => x.id === id), gone = cannotSay(w);
    return gone ? h('span', { cls: 'pkey9n', role: 'status' }, `You can no longer answer it: ${gone}. Nothing ran. It ends by itself at ${new Date(w.deadline).toTimeString().slice(0, 5)}.`) : null;
  },
  /* the note on a page whose window cannot open here: what the passkey covers, or how to have one */
  note() {
    if (!S || !S.no_screen) return null;
    if (S.why_not) return h('p', {}, S.why_not);
    if (!S.passkeys) return h('p', {}, 'Going live, giving rights, letting someone drive, allowing teammates\u2019 calls and comparing words need that window, or your passkey. You have none yet. ', HUD.nav.where() === 'computer' ? 'Add one under Your passkey.' : h('button', { cls: 'lnk', on: () => HUD.nav.place('computer') }, 'Add one on This computer'), ' Connecting agents needs a computer of yours with a screen.');
    return h('p', {}, 'What Huddle would ask in that window you confirm with your passkey instead: going live, giving rights, letting someone drive, letting people into a project. Connecting agents needs a computer of yours with a screen.');
  },
  /* the Computer page's part: on a computer without a screen, the person's passkeys, each as who bound it and when,
     with a way to take it away at once (a lost phone); never a credential id */
  section() {
    fresh();
    if (!S || !S.no_screen) return null;
    const D = HUD.draw;
    /* what was said on adding a passkey (bind it) is old once a teammate bound it */
    if (said && !said.bad && said.n != null && ((S.passkeys || 0) > said.n || (S.asked || []).length)) said = null;
    const keys = S.keys || [], who = x => x ? (x[0] === C().me() ? `your ${x[1]}` : `${x[0]} on ${x[1]}`) : 'a computer no longer in the team';
    const when = t => D.today(t) ? 'today at ' + new Date(t).toTimeString().slice(0, 5) : 'on ' + D.day(t);
    const sec = h('section', { cls: 'pkey9', id: 'pkey9', 'aria-labelledby': 'pkey9h' }, h('h2', { cls: 'h9 mt4', id: 'pkey9h' }, keys.length > 1 ? 'Your passkeys' : 'Your passkey'));
    if (S.why_not) { sec.append(h('p', { cls: 'bad' }, S.why_not)); return sec; }
    const until = Math.max(0, ...(S.asked || []).filter(t => t > Date.now()));
    if (!keys.length && until) {
      sec.append(h('p', {}, h('b', {}, 'Your passkey waits for a teammate to bind it'), `, until ${new Date(until).toTimeString().slice(0, 5)}. On their Huddle page they press Bind it beside your name; read them the six words from the relay\u2019s page that opened, not from here.`),
        h('p', { cls: 'pkn9' }, 'Closed that page, or the time ran out? Make it again: you get new words.'),
        D.row(adding ? h('p', { cls: 'say', role: 'status' }, 'Make your passkey on the page that opened.') : HUD.kit.act('again', 'Make it again', register, { key: 'pk:again' })));
      /* the end of the wait is drawn once more when it comes */
      if (!waitT) waitT = setTimeout(() => { waitT = 0; load(); }, Math.min(until - Date.now() + 500, 6e5));
    } else if (!keys.length) {
      sec.append(h('p', {}, 'Agents here act as you, so a click here proves nothing to your teammates\u2019 computers. A passkey does: you confirm on your team\u2019s relay, and their computers check it themselves. Add it here; then a teammate with a screen binds it while you read them six words.'));
      if (!S.binders) sec.append(h('p', { cls: 'bad' }, 'Nobody can bind a passkey of yours yet: no teammate\u2019s computer is known to have a screen. The laptop that made the team is, and others once a teammate confirms them. If the team was made here, in this workspace, make it again on a laptop and join it from here.'));
      else sec.append(D.row(adding ? h('p', { cls: 'say', role: 'status' }, 'Make your passkey on the page that opened.') : btn('Add a passkey', register)));
    } else {
      const ul = h('ul', { cls: 'pkl9' });
      keys.forEach((k, i) => {
        const sure = ui.sure === k.credential;
        ul.append(h('li', {}, h('span', {}, h('b', {}, keys.length > 1 ? `Passkey ${i + 1}` : 'Your passkey'), ` counts, bound by ${who(k.by)} ${when(k.at)}.`),
          sure ? D.sure('Take it away?', keys.length > 1 ? 'Your other passkeys still count.' : 'Until a teammate binds a new one, nothing here can be confirmed.', 'Take it away',
            () => { ui.sure = null; act(API.passkeyRemove(k.credential), 'It no longer counts.'); }, 'Keep it', () => { ui.sure = null; redraw(); })
            : HUD.kit.act('bin', 'Take it away', () => { ui.sure = k.credential; redraw(); }, { key: 'pk:away:' + k.credential, label: `Take away the passkey bound by ${who(k.by)} ${when(k.at)}` })));
      });
      sec.append(ul, h('p', { cls: 'pkn9' }, 'Allowing teammates\u2019 calls, giving rights, letting someone drive, letting people into a project, moving the relay and comparing words you confirm with it, on your team\u2019s relay. It does not stop an agent with a shell from what it can do on this computer.'));
      if (keys.length < 8) sec.append(D.row(adding ? h('p', { cls: 'say', role: 'status' }, 'Make your passkey on the page that opened.') : HUD.kit.act('plus', 'Add another passkey', register, { key: 'pk:add' })));
    }
    { const r = removedSay(C().me(), true), last = Math.max(0, ...(S.removed?.[C().me()] || []).map(x => x.at)), since = (S.keys || []).some(k => k.at > last);
      if (r) sec.append(h('p', { cls: 'pkn9' }, r, since ? ' If you did not do it, an agent here may have: tell your teammates.' : ' If you did not do it, an agent here may have: bind a new one, and tell your teammates.')); }
    for (const u of S.unconfirmed || []) sec.append(h('p', { cls: 'bad' }, `Your change to project ${u.project} does not count on your teammates\u2019 computers: ${u.why}. Make it again; you confirm it with your passkey.`));
    if (S.checking && S.not_checking?.length) sec.append(h('p', { cls: 'pkn9' }, `${C().list(S.not_checking)} ${S.not_checking.length === 1 ? 'runs' : 'run'} an older Huddle that does not check passkeys.`));
    if (said) sec.append(h('p', { cls: said.bad ? 'bad' : 'say', role: said.bad ? 'alert' : 'status' }, said.t));
    return sec;
  },
  /* in a teammate's panel on the Team page: whether they confirm from a computer without a screen with a passkey,
     and who bound it, so a binding nobody remembers making is seen */
  person(name) {
    fresh();
    const ks = S?.people?.[name] || [], gone = removedSay(name, false);
    if (!ks.length) return gone ? h('p', { cls: 'say m pkp9' }, gone) : null;
    const D = HUD.draw, me = C().me();
    const by = x => !x ? 'a computer no longer in the team' : x[0] === me ? `you, on ${x[1]}` : x[0] === name ? `${name}, on ${x[1]}` : `${x[0]}, on ${x[1]}`;
    const from = [...new Set(ks.map(k => k.from ? k.from[1] : null).filter(Boolean))];
    return h('p', { cls: 'say m pkp9' }, `On ${C().list(from) || 'a computer without a screen'}, ${name} confirms with ${ks.length === 1 ? 'a passkey' : ks.length + ' passkeys'}, ${ks.length === 2 && new Set(ks.map(k => `${by(k.by)} ${D.today(k.at) ? 'today' : 'on ' + D.day(k.at)}`)).size === 1 ? ' both' : ''} bound by ${C().list([...new Set(ks.map(k => `${by(k.by)} ${D.today(k.at) ? 'today' : 'on ' + D.day(k.at)}`))])}.`, gone ? ' ' + gone : '');
  },
  /* the Team page's list of what waits for you: a teammate's passkey to bind, a teammate's screen to confirm */
  waits() {
    fresh();
    const out = [], D = HUD.draw;
    /* each wait shows, beside itself, the code its window asks for, then what came of it (refused, or done) */
    const one = (key, t, b, ask, what) => {
      const cd = D.code(key), r = wsaid[key];
      if (cd) poll();
      out.push({ t: [...t, cd ? D.wcode(cd.code, what, () => D.hide(key)) : null, !cd && r ? h('span', { cls: r.bad ? 'bad pkr9' : 'say pkr9', role: r.bad ? 'alert' : 'status' }, r.t) : null], b: cd ? null : b,
        go: async () => { delete wsaid[key]; const x = await D.ask(key, ask()); if (x.error || x.ok === false) wsaid[key] = { t: x.error || 'Nothing changed.', bad: true }; redraw(); } });
    };
    /* a laptop of this person's that the team does not count as one with a screen yet, once the team checks: what it
       changes in projects does not count on teammates' computers, and the way out is drawn here */
    if (S && S.checks && !S.no_screen && !S.screen) {
      const lost = (S.unconfirmed || []).map(u => u.project), me = HUD.state?.machine || 'This computer';
      const what = lost.length ? `What you changed in ${C().list(lost)} does not count on your teammates\u2019 computers` : 'What you change in projects does not count on your teammates\u2019 computers';
      if (S.declared !== 'screen') one('pk:screen', [`${what} now: since a teammate confirms with a passkey, Huddle counts only computers known to have a screen, and ${me} is not known yet. Show it in Huddle\u2019s window here; then a teammate confirms it.`],
        'Open the window', () => API.passkeyScreen(), 'Then tell a teammate, in person or by voice, to confirm it on their Team page.');
      else out.push({ t: `${what} until a teammate confirms that ${me} has a screen. Ask them, in person or by voice, to press Confirm it on their Team page.` });
    }
    for (const a of S?.asks || []) one('pk:' + a.ask, [`${a.person} wants to confirm from ${a.machine}, a computer without a screen, with a passkey. Bind it only while ${a.person} reads you these six words from the relay\u2019s page, in person or by voice:`, h('span', { cls: 'pkw9' }, a.words)],
      'Bind it', () => API.passkeyBind(a.ask), `The window shows the same six words. Once it is bound, ${a.person} confirms with it what your computers act on.`);
    /* what confirming allows, and "Not now", which puts it away while this page stays open (walks/day.md finding 11;
       the page keeps nothing in the browser's storage) */
    const later = k => { LATER.add(k.endpoint); redraw(); };
    const put = k => LATER.has(k.endpoint);
    for (const k of (S?.kinds || []).filter(k => !put(k))) {
      one('pk:' + k.endpoint, [`${k.person}\u2019s ${k.machine} says it is a laptop or desktop that only ${k.person} uses. Confirming it lets what ${k.person} confirms in Huddle\u2019s window there count without a passkey, and lets ${k.machine} bind passkeys for anyone in the team. Confirm it only if ${k.person} told you so, in person or by voice; until someone does, what ${k.person} changes in projects from ${k.machine} does not count on teammates\u2019 computers.`],
        'Confirm it', () => API.passkeyKind(k.endpoint), `Then ${k.machine} counts as a computer with a screen.`);
      out[out.length - 1].later = () => later(k);
    }
    return out;
  },
};
load();
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
})();
