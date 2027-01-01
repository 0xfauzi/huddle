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
  fail('No valid passkey request found. Start again from your Huddle dashboard.');
}
if (B) {
  if (B.v !== 1 || B.action !== 'bind' || B.rp !== location.origin) fail('This request belongs to a different relay origin. Nothing was created.');
  else if (typeof B.expires_at !== 'number' || B.expires_at < Date.now()) fail('This request has expired. Start again from your Huddle dashboard.');
  else {
    head(B, '');
    foot(`${B.person}/${B.from.machine}`);
    $('body').replaceChildren(el('p', 'big', 'Create a passkey for ', b(B.person), ' on team ', b(B.team.name), '.'),
      el('p', '', 'Stored in your browser or device. Next, this page shows six words for a teammate to confirm before the passkey activates.'));
    ready = true;
    arm();
  }
}
$('go').onclick = async () => {
  if (done || !ready) return;
  if (location.hash !== START) return fail('This page changed while it was open. Start again from your Huddle dashboard.');
  $('go').disabled = true;
  say('Waiting for your browser…');
  try {
    const c = await navigator.credentials.create({ publicKey: {
      rp: { id: location.hostname, name: 'Huddle' },
      user: { id: unb64u(B.user_id), name: `${B.person} (${B.team.name})`, displayName: B.person },
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -8 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' }, attestation: 'none', timeout: 120000 } });
    const spki = c.response.getPublicKey && c.response.getPublicKey();
    if (!spki) return fail('Your browser didn\u2019t expose the new passkey\u2019s public key, so it can\u2019t be used here. Try another browser.');
    const record = Object.assign({}, B, { alg: c.response.getPublicKeyAlgorithm(), credential: c.id, key: b64u(spki) });
    const bytes = enc(canon(record));
    say('Verify your passkey once more to prove possession.');
    const a = await navigator.credentials.get({ publicKey: { challenge: await challengeFor('huddle bind v1', bytes), rpId: location.hostname,
      allowCredentials: [{ type: 'public-key', id: c.rawId }], userVerification: 'required', timeout: 120000 } });
    done = true;
    $('wordsbox').hidden = false;
    $('words').textContent = await wordsOf(spki);
    send({ huddle: 'registered', nonce: B.nonce, record: b64u(bytes), assertion: assertionOf(a) }, 'Passkey created.',
      'Keep this tab open until your teammate binds it (within 10 minutes), then close it.');
  } catch (e) {
    say(`Passkey creation cancelled or failed (${e.name}).`);
    arm();
  }
};
