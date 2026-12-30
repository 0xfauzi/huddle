'use strict';
/* Shared by the confirm and register pages that the team's relay serves. Nothing here sends anything anywhere but to
   the page that opened this one, by postMessage; the policy forbids every request. */
const $ = id => document.getElementById(id);
const enc = s => new TextEncoder().encode(s);
const b64u = b => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = s => {
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) throw new Error('not base64url');
  const t = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4));
  return Uint8Array.from(t, c => c.charCodeAt(0));
};
const hex = b => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
const sha256 = async b => new Uint8Array(await crypto.subtle.digest('SHA-256', b));
const cat = (...parts) => { const n = parts.reduce((a, p) => a + p.length, 0), out = new Uint8Array(n); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; };
const challengeFor = (label, bytes) => sha256(cat(enc(label), new Uint8Array([0]), bytes));
/* The record's one written form: keys sorted, no spaces, as the daemon writes it (approval::canonical_json). */
const canon = v => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']'
  : (v !== null && typeof v === 'object') ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}'
  : JSON.stringify(v);
const plain = v => {
  if (v === null || typeof v === 'boolean') return true;
  if (typeof v === 'number') return Number.isSafeInteger(v);
  if (typeof v === 'string') return !/[\u0000-\u001f\u007f-\u009f]/.test(v);
  if (Array.isArray(v)) return v.every(plain);
  if (typeof v === 'object') return Object.keys(v).every(k => k.length > 0 && /^[\u0020-\u007e]+$/.test(k) && plain(v[k]));
  return false;
};
/* A record from its bytes, only in its one written form: duplicate keys, other spacing or a float are refused. */
const readRecord = bytes => {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const v = JSON.parse(text);
  if (v === null || typeof v !== 'object' || Array.isArray(v) || !plain(v) || canon(v) !== text) throw new Error('not canonical');
  return v;
};
/* Text from a record, with any character that could make it read otherwise shown as its code. */
const shown = s => String(s).replace(/[\p{Cc}\p{Cf}\p{Co}\p{Zl}\p{Zp}\p{Cs}]/gu, c => '<U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0') + '>');
const el = (tag, cls, ...kids) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k);
  return e;
};
const b = s => el('b', '', shown(s));
/* 24-hour, as the Huddle page writes times, so the two can be compared at a glance */
const hhmm = ms => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/* the agents' names as the Huddle page says them; any other id as it is */
const AGENTS = { 'claude-code': 'Claude Code', codex: 'Codex', 'gemini-cli': 'Gemini CLI', opencode: 'opencode', cursor: 'Cursor' };
const agentName = a => AGENTS[a] || a;
const F = new URLSearchParams(location.hash.slice(1));
const START = location.hash;
const O = F.get('o') || '';
const OPENER_OK = /^https?:\/\/[a-z0-9.-]+(:[0-9]{1,5})?$/.test(O);
let done = false;
const say = t => { $('out').textContent = t; };
const fail = why => { done = true; $('go').disabled = true; $('go').hidden = true; say(why); };
/* The page reads its data once, as it loads: an address changed later closes the matter. */
addEventListener('hashchange', () => fail('This page was changed while it was open. Start again from your Huddle page.'));
const foot = (from) => {
  $('foot').textContent = `This page comes from ${location.host}. Whoever runs that server could show you one thing here and have you confirm another, or, while you add a passkey, put a key of their own in its place. They can use that only together with something on your computer ${shown(from)}, such as an agent there. Compare what you see here with your Huddle page.`;
};
const head = (r, checker) => {
  const h = $('head');
  h.replaceChildren('Team ', b(r.team.name), ` (${String(r.team.id).slice(0, 8)})\u00a0· You: `, b(r.person), '\u00a0· Asked by your computer ',
    b(`${r.person}/${r.from.machine}`), ', where agents act as you', checker ? '\u00a0· Checked by ' : '', checker ? b(checker) : '', `\u00a0· Until ${hhmm(r.expires_at)}`);
};
/* Confirm is enabled only after the record has been on screen for 2 seconds with the page in front, again after each
   return to it. */
let ready = false, armT = null;
const arm = () => {
  clearTimeout(armT);
  $('go').disabled = true;
  if (!ready || done || document.visibilityState !== 'visible') return;
  armT = setTimeout(() => { if (!done) $('go').disabled = false; }, 2000);
};
addEventListener('focus', arm);
addEventListener('blur', () => { clearTimeout(armT); $('go').disabled = true; });
document.addEventListener('visibilitychange', arm);
/* `stay`: the page stays open after its answer went, with only a Close button (the register page: the person reads its
   six words to a teammate, maybe minutes later, and only from this page) */
const send = (msg, ok, stay) => {
  if (window.opener && OPENER_OK) {
    window.opener.postMessage(msg, O);
    if (stay) {
      say(ok + ' ' + stay);
      $('go').hidden = true;
      $('no').textContent = 'Close this page';
      $('no').onclick = () => window.close();
      return;
    }
    say(ok + ' This page closes now.');
    setTimeout(() => window.close(), 800);
  } else {
    $('paste').hidden = false;
    $('answer').value = JSON.stringify(msg);
    say('This page was not opened by your Huddle page. Copy the answer below into it.');
  }
};
const assertionOf = c => {
  const a = { id: c.id, client_data: b64u(c.response.clientDataJSON), authenticator_data: b64u(c.response.authenticatorData), signature: b64u(c.response.signature) };
  if (c.response.userHandle && c.response.userHandle.byteLength) a.user_handle = b64u(c.response.userHandle);
  return a;
};
$('no').onclick = () => { done = true; say('Cancelled. Nothing was confirmed.'); window.close(); };
$('copy').onclick = () => { $('answer').select(); navigator.clipboard?.writeText($('answer').value).catch(() => {}); };
