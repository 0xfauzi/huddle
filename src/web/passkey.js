'use strict';
/* Passkeys on the Huddle page (DESIGN.md, "Passkeys"): on a computer without a screen, confirm a teammate's approval
   request with a passkey on the team relay's confirm page, and add a passkey; on a computer with a screen, bind a
   teammate's passkey through a window. Kept apart from page.js; it runs first and reads the page's token from the boot block, which page.js then removes. */
(() => {
  const A = HUD.api;
  const api = async (path, body) => {
    try {
      if (path === '/api/passkey/state') return await A.passkeys();
      if (path === '/api/passkey/begin') return await A.passkeyBegin({ request: body.request }, body.opener);
      if (path === '/api/passkey/finish') return await A.passkeyFinish(body.nonce, body.assertion);
      if (path === '/api/passkey/register/begin') return await A.passkeyRegister(body.opener);
      if (path === '/api/passkey/register/finish') return await A.passkeyRegistered(body.nonce, body.record, body.assertion);
      if (path === '/api/passkey/bind') return await A.passkeyBind(body.ask);
      if (path === '/api/passkey/kind') return await A.passkeyKind(body.endpoint);
    } catch (e) { return { error: e.message }; }
    return { error: 'unknown' };
  };
  const mk = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
  const box = mk('section', '');
  box.id = 'passkeys';
  box.setAttribute('aria-label', 'Passkeys');
  Object.assign(box.style, { position: 'fixed', right: '16px', bottom: '16px', maxWidth: 'min(420px, calc(100vw - 32px))', maxHeight: '60vh',
    overflow: 'auto', background: 'var(--bg)', color: 'var(--ink)', boxShadow: '0 0 0 1px var(--rule), 0 8px 28px rgba(0,0,0,.12)',
    borderRadius: '12px', padding: '14px 16px', zIndex: '50', display: 'none' });
  document.body.append(box);
  const out = mk('p', '');
  out.id = 'pk-out';
  out.setAttribute('role', 'status');
  let pending = null, last = '';
  const say = t => { out.textContent = t || ''; };
  const btn = (label, on, o) => { const b = mk('button', 'k s' + (o ? ' o' : ''), label); b.type = 'button'; b.onclick = on; return b; };
  const row = (...kids) => { const d = mk('div', ''); Object.assign(d.style, { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', margin: '8px 0' }); d.append(...kids); return d; };

  /* Opens the relay's page inside the click (browsers allow a popup there), then sends it where the daemon says. */
  const open = async (path, body, kind, extra) => {
    const w = window.open('about:blank', 'huddle-passkey');
    const r = await api(path, Object.assign({ opener: location.origin }, body));
    if (r.error) { if (w) w.close(); return say(r.error); }
    pending = Object.assign({ win: w, nonce: r.nonce, origin: r.origin, input: r.input ?? null, kind, sent: false }, extra || {});
    if (w) { w.location.href = r.url; say('Confirm on the page that opened, then come back here.'); }
    else {
      const a = mk('a', '', 'Open the confirm page');
      a.href = r.url; a.target = '_blank'; a.rel = 'opener';
      a.onclick = () => { setTimeout(() => { pending.win = null; }, 0); };
      say(''); out.append('Your browser blocked the new window. ', a);
    }
  };
  addEventListener('message', async e => {
    if (!pending || e.origin !== pending.origin || (pending.win && e.source !== pending.win)) return;
    const d = e.data || {};
    if (d.nonce !== pending.nonce) return;
    if (d.huddle === 'ready' && pending.input !== null && !pending.sent) {
      pending.sent = true;
      e.source.postMessage({ huddle: 'input', input: pending.input }, pending.origin);
    } else if (d.huddle === 'answer' && pending.kind === 'approval') {
      const p = pending; pending = null;
      const r = await api('/api/passkey/finish', { nonce: p.nonce, assertion: d.assertion });
      say(r.error || r.said); last = ''; refresh();
    } else if (d.huddle === 'registered' && pending.kind === 'register') {
      const p = pending; pending = null;
      const r = await api('/api/passkey/register/finish', { nonce: p.nonce, record: d.record, assertion: d.assertion });
      say(r.error || r.said); last = ''; refresh();
    }
  });
  /* An answer copied from a confirm page that lost its opener (not for approvals: their call reaches the page only by
     message). */
  const paste = () => {
    const t = mk('textarea', 'mono');
    Object.assign(t.style, { width: '100%', minHeight: '64px' });
    t.setAttribute('aria-label', 'Answer copied from the relay page');
    return [t, btn('Use the copied answer', async () => {
      let d; try { d = JSON.parse(t.value); } catch { return say('That is not an answer from the relay page.'); }
      if (!pending || d.nonce !== pending.nonce || d.huddle !== 'registered') return say('That answer is not for what this page asked.');
      const p = pending; pending = null;
      const r = await api('/api/passkey/register/finish', { nonce: p.nonce, record: d.record, assertion: d.assertion });
      say(r.error || r.said); last = ''; refresh();
    }, true)];
  };
  const render = s => {
    const parts = [];
    if (s.no_screen) {
      parts.push(mk('h2', '', 'Confirm with a passkey'));
      if (s.why_not) parts.push(mk('p', '', s.why_not));
      else {
        parts.push(mk('p', '', 'This computer has no screen that only you reach, and agents here act as you. Your passkey confirms what your teammates\' computers act on; they check it themselves. It does not stop an agent with a shell from what it can do on this computer.'));
        if (!s.passkeys) parts.push(row(btn('Add a passkey', () => open('/api/passkey/register/begin', {}, 'register'))), ...paste());
        else parts.push(mk('p', '', `${s.passkeys} passkey${s.passkeys > 1 ? 's' : ''} of yours count${s.passkeys > 1 ? '' : 's'}.`));
      }
      for (const w of s.waiting) {
        const until = new Date(w.deadline).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        parts.push(mk('p', '', mk('b', '', `${w.owner} asks for your approval`), `: run ${w.tool} in session ${w.label} on ${w.owner}/${w.machine}, until ${until}.`));
        if (s.passkeys && !s.why_not) parts.push(row(btn('Allow with your passkey', () => open('/api/passkey/begin', { request: w.id }, 'approval'))));
      }
    }
    for (const a of s.asks || []) {
      parts.push(mk('p', '', mk('b', '', `${a.person} asks to bind a passkey`), ` from ${a.person}/${a.machine}. Bind it only when ${a.person} reads you the same six words from the relay's page: `, mk('b', '', a.words)));
      parts.push(row(btn('Bind with a window', async () => {
        const r = await api('/api/passkey/bind', { ask: a.ask });
        say(r.error || `Type ${r.confirm.code} into the window Huddle opened, after you compared the words.`);
      })));
    }
    for (const k of s.kinds || []) {
      parts.push(mk('p', '', mk('b', '', `${k.person}/${k.machine} says it has a screen`), `. It counts as one only once a teammate confirms it. Confirm only if ${k.person} told you, in person or by voice, that it is a laptop or desktop only they use.`));
      parts.push(row(btn('Confirm with a window', async () => {
        const r = await api('/api/passkey/kind', { endpoint: k.endpoint });
        say(r.error || `Type ${r.confirm.code} into the window Huddle opened.`);
      })));
    }
    if (s.checks && !s.checking) parts.push(mk('p', '', 'Your team checks passkeys, and no confirm origin counts now: allows from computers without a screen are refused until a teammate with a screen binds a passkey again.'));
    if (s.checking && s.not_checking && s.not_checking.length) parts.push(mk('p', '', `Not checking passkeys yet (an older Huddle): ${s.not_checking.join(', ')}.`));
    if (!parts.length) { box.style.display = 'none'; return; }
    parts.push(out);
    box.replaceChildren(...parts);
    box.style.display = 'block';
  };
  const refresh = async () => {
    // A confirm page closed without an answer gives the panel back.
    if (pending && pending.win && pending.win.closed) { pending = null; last = ''; say('The confirm page was closed; nothing was sent.'); }
    if (pending) return;
    const s = await api('/api/passkey/state').catch(() => null);
    if (!s || !s.in_team) return;
    const key = JSON.stringify(s);
    if (key !== last) { last = key; render(s); }
  };
  refresh();
  setInterval(refresh, 3000);
})();
