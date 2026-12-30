/* The register page: makes a passkey for the person, proves it holds it, shows its six words, and gives the page that
   opened it the bind record and the proof. */
const WORDS = __WORDS__;
const wordsOf = async spki => {
  const d = await sha256(cat(enc('huddle passkey words v1'), new Uint8Array([0]), new Uint8Array(spki)));
  let x = 0n;
  for (const v of d.slice(0, 16)) x = (x << 8n) | BigInt(v);
  const n = BigInt(WORDS.length), out = [];
  for (let i = 0; i < 6; i++) { out.push(WORDS[Number(x % n)]); x /= n; }
  return out.join(' ');
};
let B = null;
try {
  B = readRecord(unb64u(F.get('b') || ''));
} catch {
  fail('This page got no request it can show. Start again from your Huddle page.');
}
if (B) {
  if (B.v !== 1 || B.action !== 'bind' || B.rp !== location.origin) fail('This request is for another page. Nothing was made.');
  else if (typeof B.expires_at !== 'number' || B.expires_at < Date.now()) fail('This request has expired. Start again from your Huddle page.');
  else {
    head(B, '');
    foot(`${B.person}/${B.from.machine}`);
    $('body').replaceChildren(el('p', 'big', 'Make a passkey for ', b(B.person), ' in team ', b(B.team.name), '.'),
      el('p', '', 'Your browser or phone keeps it. Afterwards this page shows six words: a teammate compares them before the passkey counts.'));
    ready = true;
    arm();
  }
}
$('go').onclick = async () => {
  if (done || !ready) return;
  if (location.hash !== START) return fail('This page was changed while it was open. Start again from your Huddle page.');
  $('go').disabled = true;
  say('Waiting for your browser.');
  try {
    const c = await navigator.credentials.create({ publicKey: {
      rp: { id: location.hostname, name: 'Huddle' },
      user: { id: unb64u(B.user_id), name: `${B.person} (${B.team.name})`, displayName: B.person },
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -8 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' }, attestation: 'none', timeout: 120000 } });
    const spki = c.response.getPublicKey && c.response.getPublicKey();
    if (!spki) return fail('Your browser did not give the new passkey\'s key, so it cannot be used here. Try another browser.');
    const record = Object.assign({}, B, { alg: c.response.getPublicKeyAlgorithm(), credential: c.id, key: b64u(spki) });
    const bytes = enc(canon(record));
    say('Touch your passkey once more to show that you hold it.');
    const a = await navigator.credentials.get({ publicKey: { challenge: await challengeFor('huddle bind v1', bytes), rpId: location.hostname,
      allowCredentials: [{ type: 'public-key', id: c.rawId }], userVerification: 'required', timeout: 120000 } });
    done = true;
    $('wordsbox').hidden = false;
    $('words').textContent = await wordsOf(spki);
    send({ huddle: 'registered', nonce: B.nonce, record: b64u(bytes), assertion: assertionOf(a) }, 'Made. Read the six words above to your teammate from this page, by voice or in person.',
      'Keep it open until they have bound it, within 10 minutes. Then close it.');
  } catch (e) {
    say(`No passkey was made (${e.name}).`);
    arm();
  }
};
