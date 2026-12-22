/* The confirm page: shows one record, and gives the page that opened it an assertion over exactly that record. */
let R = null, RB = null;
const creds = (F.get('c') || '').split(',').filter(c => /^[A-Za-z0-9_-]{1,1400}$/.test(c));
const who = c => c === 'team' ? 'every computer of the team' : (c && c.machine ? `${c.person}/${c.machine}` : '?');
const templates = {
  'approval-allow': (r, w) => {
    $('title').textContent = 'Allow a teammate\'s agent to run a tool';
    $('body').replaceChildren(
      el('p', 'big', 'Allow ', b(w.owner), '\'s agent (', b(w.agent), ') in session ', b(w.label), ' on ', b(`${w.owner}/${r.checker.machine}`), ' to run ', b(w.tool), ':'),
      el('p', '', 'Rule: ', b(w.rule), ' · Folder: ', el('span', 'mono', shown(w.cwd)), w.repo ? ' · Repository: ' : '', w.repo ? b(w.repo) : '', ` · Answer by ${hhmm(w.deadline)}`));
    return true;
  },
};
try {
  RB = unb64u(F.get('r') || '');
  R = readRecord(RB);
} catch {
  fail('This page got no record it can show. Start again from your Huddle page.');
}
if (R) {
  if (R.v !== 1 || R.rp !== location.origin) fail('This record is for another confirm page. Nothing was confirmed.');
  else if (typeof R.expires_at !== 'number' || R.expires_at < Date.now()) fail('This record has expired. Start again from your Huddle page.');
  else if (!templates[R.action]) fail('This page is older than your Huddle: ask whoever runs your team\'s relay to update it.');
  else {
    head(R, who(R.checker));
    foot(`${R.person}/${R.from.machine}`);
    templates[R.action](R, R.what || {});
    if (R.action === 'approval-allow') {
      if (!window.opener || !OPENER_OK) {
        fail('An approval can be confirmed only from the Huddle page that opened this one.');
      } else {
        let got = false;
        addEventListener('message', async e => {
          if (got || done || e.source !== window.opener || e.origin !== O) return;
          got = true;
          const t = e.data && e.data.huddle === 'input' && typeof e.data.input === 'string' ? e.data.input : null;
          if (t === null || hex(await sha256(enc(t))) !== R.what.input_sha256) return fail('The call your Huddle page sent is not the one in the record. Nothing was confirmed.');
          $('input').hidden = false;
          $('inbox').textContent = shown(t);
          ready = true;
          arm();
        });
        window.opener.postMessage({ huddle: 'ready', nonce: R.nonce }, O);
      }
    } else {
      ready = true;
      arm();
    }
  }
}
$('go').onclick = async () => {
  if (done || !ready) return;
  if (location.hash !== START) return fail('This page was changed while it was open. Start again from your Huddle page.');
  $('go').disabled = true;
  say('Waiting for your passkey.');
  try {
    const challenge = await challengeFor('huddle confirm v1', RB);
    const c = await navigator.credentials.get({ publicKey: { challenge, rpId: location.hostname, userVerification: 'required', timeout: 120000,
      allowCredentials: creds.map(id => ({ type: 'public-key', id: unb64u(id) })) } });
    done = true;
    send({ huddle: 'answer', nonce: R.nonce, assertion: assertionOf(c) }, 'Confirmed: sent to your Huddle page.');
  } catch (e) {
    say(`Your passkey gave no answer (${e.name}). Nothing was confirmed.`);
    arm();
  }
};
