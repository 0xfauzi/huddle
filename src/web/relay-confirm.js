/* The confirm page: shows one record, and gives the page that opened it an assertion over exactly that record. */
let R = null, RB = null;
const creds = (F.get('c') || '').split(',').filter(c => /^[A-Za-z0-9_-]{1,1400}$/.test(c));
const who = c => c === 'team' ? 'all team machines' : (c && c.machine ? `${c.person}/${c.machine}` : '?');
const templates = {
  'approval-allow': (r, w) => {
    $('title').textContent = 'Approve teammate\u2019s tool call';
    $('body').replaceChildren(
      el('p', 'big', 'Allow ', b(w.owner), '\u2019s ', b(agentName(w.agent)), ' agent in session ', b(w.label), ' on ', b(`${w.owner}/${r.checker.machine}`), ' to run ', b(w.tool), ':'),
      el('p', '', 'Rule: ', b(w.rule), '\u00a0· Directory: ', el('span', 'mono', shown(w.cwd)), w.repo ? '\u00a0· Repo: ' : '', w.repo ? b(w.repo) : '', `\u00a0· Expires ${hhmm(w.deadline)}`));
    return true;
  },
  'grant': (r, w) => {
    const rights = { 'watch-full': 'watch everything in', 'approve': 'approve tool calls for', 'drive': 'send prompts into' };
    const scope = w.session ? ['your session ', el('span', 'mono', shown(String(w.session.session).slice(0, 12))), ' on ', b(`${r.person}/${w.session.machine}`)]
      : ['all of your sessions'];
    $('title').textContent = `Grant ${shown(w.grantee)} access`;
    $('body').replaceChildren(
      el('p', 'big', 'Allow ', b(w.grantee), ' to ', b(rights[w.right] || w.right), ' ', ...scope, ' in project ', b(w.project && w.project.name), ' until ', b(hhmm(w.expires_at)), '.'),
      el('p', '', `Machines receiving this grant: `, b((w.to || []).map(t => `${w.grantee}/${t.machine}`).join(', ')), '.'),
      el('p', '', 'Takes effect once verified by their machines. You can revoke access immediately at any time.'));
    return true;
  },
  /* what Huddle's window asks on a computer with a screen: its own words */
  'here': (r, w) => {
    $('title').textContent = shown(w.title);
    $('body').replaceChildren(
      ...(Array.isArray(w.says) ? w.says : []).map((t, i) => el('p', i ? '' : 'big', shown(t))),
      el('p', '', 'Only confirm if you just triggered this in Huddle. Applies only on ', b(`${r.person}/${r.from.machine}`), '.'));
    return true;
  },
  'project': (r, w) => {
    const a = w.adds || {}, list = (xs) => (xs || []).map(shown).join(', ');
    const adds = [];
    if ((a.people || []).length) adds.push(['members: ', b(list(a.people))]);
    if ((a.computers || []).length) adds.push(['machines: ', b(list(a.computers))]);
    if ((a.repos || []).length) adds.push(['repos: ', b(list(a.repos))]);
    if (a.every_repo) adds.push([b('every repository')]);
    if ((a.admins || []).length) adds.push(['admins: ', b(list(a.admins))]);
    if (a.unarchives) adds.push([b('restore from archive')]);
    $('title').textContent = `Update project ${shown(w.name)}`;
    const who = Object.entries(w.members || {}).map(([p, ms]) => `${p} (${(ms || []).map(m => `${p}/${m}`).join(', ') || 'no machines'})`);
    $('body').replaceChildren(
      el('p', 'big', 'Add to project ', b(w.name), ': ', ...adds.flatMap((x, i) => i ? ['; ', ...x] : x), '.'),
      el('p', '', 'Members can see and message shared sessions in this project. Resulting membership: ', b(who.join(', ')),
        '\u00a0· repos: ', b((w.repos || []).length ? list(w.repos) : 'every repository'), '\u00a0· admins: ', b(list(w.admins)), '.'));
    return true;
  },
  'verify': (r, w) => {
    $('title').textContent = `Verify ${shown(w.person)}\u2019s machines`;
    $('body').replaceChildren(
      el('p', 'big', 'Only confirm if you\u2019re verifying with ', b(w.person), ' over voice or in person and they read back these exact words:'),
      el('p', 'big mono', shown(w.words)),
      el('p', '', `${shown(w.person)}\u2019s machines: `, b((w.theirs || []).join(', ')), '. Yours: ', b((w.mine || []).join(', ')), '.'),
      el('p', '', 'Applies only on ', b(`${r.person}/${r.from.machine}`), '. Protects against unauthorized access to that machine\u2019s dashboard; local agents there still share your account.'));
    return true;
  },
  'remove': (r, w) => {
    const out = (w.out || []).filter(x => x && typeof x === 'object');
    const people = [...new Set(out.map(x => String(x.person)))];
    $('title').textContent = people.length === 1 ? `Remove ${shown(people[0])} from team` : 'Remove machines from team';
    $('body').replaceChildren(
      el('p', 'big', 'Remove ', b(out.map(x => `${x.person}/${x.machine}`).join(', ')), ' from team ', b(r.team.name), '.'),
      el('p', '', out.length === 1 ? 'This machine will lose access to all team peers and projects.' : 'These machines will lose access to all team peers and projects.',
        ' The team invite link will also rotate so older links stop working.'));
    return true;
  },
  'invite-me': (r, w) => {
    $('title').textContent = 'Link another machine';
    $('body').replaceChildren(
      el('p', 'big', 'Generate a one-time code to add another machine to ', b(r.team.name), ' as ', b(w.person), ' (valid for ', b(`${Number(w.hours) || 24} hours`), ').'),
      el('p', '', 'Only confirm if you\u2019re linking your own machine. It won\u2019t see projects until added, and won\u2019t be trusted as a screened machine until a teammate confirms it.'));
    return true;
  },
  'relay': (r, w) => {
    $('title').textContent = 'Switch team relay';
    $('body').replaceChildren(
      el('p', 'big', 'Move the whole team ', b(r.team.name), ' to ', w.relay ? ['relay ', b(w.relay)] : b('no relay (direct connections only)'), '.'),
      el('p', '', 'All team machines will switch to this setting. A relay can see which machines connect, never your encrypted traffic.'));
    return true;
  },
};
try {
  RB = unb64u(F.get('r') || '');
  R = readRecord(RB);
} catch {
  fail('No valid confirmation payload found. Start again from your Huddle dashboard.');
}
if (R) {
  if (R.v !== 1 || R.rp !== location.origin) fail('This confirmation belongs to a different relay origin. Nothing was confirmed.');
  else if (typeof R.expires_at !== 'number' || R.expires_at < Date.now()) fail('This confirmation request has expired. Start again from your Huddle dashboard.');
  else if (!templates[R.action]) fail('This relay confirmation page is outdated—ask your relay admin to update it.');
  else {
    head(R, who(R.checker));
    foot(`${R.person}/${R.from.machine}`);
    templates[R.action](R, R.what || {});
    if (R.action === 'approval-allow') {
      if (!window.opener || !OPENER_OK) {
        fail('Tool approvals can only be confirmed when opened directly from Huddle.');
      } else {
        let got = false;
        addEventListener('message', async e => {
          if (got || done || e.source !== window.opener || e.origin !== O) return;
          got = true;
          const t = e.data && e.data.huddle === 'input' && typeof e.data.input === 'string' ? e.data.input : null;
          if (t === null || hex(await sha256(enc(t))) !== R.what.input_sha256) return fail('Tool call mismatch: the payload sent by Huddle doesn\u2019t match this record. Nothing was confirmed.');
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
  if (location.hash !== START) return fail('This page changed while it was open. Start again from your Huddle dashboard.');
  $('go').disabled = true;
  say('Waiting for passkey…');
  try {
    const challenge = await challengeFor('huddle confirm v1', RB);
    const c = await navigator.credentials.get({ publicKey: { challenge, rpId: location.hostname, userVerification: 'required', timeout: 120000,
      allowCredentials: creds.map(id => ({ type: 'public-key', id: unb64u(id) })) } });
    done = true;
    send({ huddle: 'answer', nonce: R.nonce, assertion: assertionOf(c) }, 'Confirmed.');
  } catch (e) {
    say(`Passkey verification cancelled or failed (${e.name}). Nothing was confirmed.`);
    arm();
  }
};
