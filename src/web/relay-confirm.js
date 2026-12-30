/* The confirm page: shows one record, and gives the page that opened it an assertion over exactly that record. */
let R = null, RB = null;
const creds = (F.get('c') || '').split(',').filter(c => /^[A-Za-z0-9_-]{1,1400}$/.test(c));
const who = c => c === 'team' ? 'every computer of the team' : (c && c.machine ? `${c.person}/${c.machine}` : '?');
const templates = {
  'approval-allow': (r, w) => {
    $('title').textContent = 'Allow a teammate\u2019s agent to run a tool';
    $('body').replaceChildren(
      el('p', 'big', 'Allow ', b(w.owner), '\u2019s agent (', b(agentName(w.agent)), ') in session ', b(w.label), ' on ', b(`${w.owner}/${r.checker.machine}`), ' to run ', b(w.tool), ':'),
      el('p', '', 'Rule: ', b(w.rule), '\u00a0· Folder: ', el('span', 'mono', shown(w.cwd)), w.repo ? '\u00a0· Repository: ' : '', w.repo ? b(w.repo) : '', `\u00a0· Answer by ${hhmm(w.deadline)}`));
    return true;
  },
  'grant': (r, w) => {
    const rights = { 'watch-full': 'watch everything in', 'approve': 'answer approval requests from', 'drive': 'send prompts into' };
    const scope = w.session ? ['your session ', el('span', 'mono', shown(String(w.session.session).slice(0, 12))), ' on ', b(`${r.person}/${w.session.machine}`)]
      : ['every session of yours'];
    $('title').textContent = `Give ${shown(w.grantee)} a right`;
    $('body').replaceChildren(
      el('p', 'big', 'Give ', b(w.grantee), ' the right to ', b(rights[w.right] || w.right), ' ', ...scope, ' in project ', b(w.project && w.project.name), ' until ', b(hhmm(w.expires_at)), '.'),
      el('p', '', `${shown(w.grantee)}\u2019s computers that get it: `, b((w.to || []).map(t => `${w.grantee}/${t.machine}`).join(', ')), '.'),
      el('p', '', 'It counts once their computers check this confirmation. You can take it back at any time, at once.'));
    return true;
  },
  /* what Huddle's window asks on a computer with a screen: its own words */
  'here': (r, w) => {
    $('title').textContent = shown(w.title);
    $('body').replaceChildren(
      ...(Array.isArray(w.says) ? w.says : []).map((t, i) => el('p', i ? '' : 'big', shown(t))),
      el('p', '', 'Go on only if you just asked for this on your Huddle page. It counts only on ', b(`${r.person}/${r.from.machine}`), '.'));
    return true;
  },
  'project': (r, w) => {
    const a = w.adds || {}, list = (xs) => (xs || []).map(shown).join(', ');
    const adds = [];
    if ((a.people || []).length) adds.push(['people: ', b(list(a.people))]);
    if ((a.computers || []).length) adds.push(['computers: ', b(list(a.computers))]);
    if ((a.repos || []).length) adds.push(['repositories: ', b(list(a.repos))]);
    if (a.every_repo) adds.push([b('every repository')]);
    if ((a.admins || []).length) adds.push(['admins: ', b(list(a.admins))]);
    if (a.unarchives) adds.push([b('out of the archive')]);
    $('title').textContent = `Let more into project ${shown(w.name)}`;
    const who = Object.entries(w.members || {}).map(([p, ms]) => `${p} (${(ms || []).map(m => `${p}/${m}`).join(', ') || 'no computer'})`);
    $('body').replaceChildren(
      el('p', 'big', 'Project ', b(w.name), ' gets ', ...adds.flatMap((x, i) => i ? ['; ', ...x] : x), '.'),
      el('p', '', 'They see the sessions of this project that you and your teammates share, and can write to them. Then the project is: ', b(who.join(', ')),
        '\u00a0· repositories: ', b((w.repos || []).length ? list(w.repos) : 'every repository'), '\u00a0· admins: ', b(list(w.admins)), '.'));
    return true;
  },
  'verify': (r, w) => {
    $('title').textContent = `Mark ${shown(w.person)}\u2019s computers as verified`;
    $('body').replaceChildren(
      el('p', 'big', 'Go on only if you are comparing words with ', b(w.person), ' right now, by voice or in person, and they read you exactly these:'),
      el('p', 'big mono', shown(w.words)),
      el('p', '', `${shown(w.person)}\u2019s computers: `, b((w.theirs || []).join(', ')), '. Yours: ', b((w.mine || []).join(', ')), '.'),
      el('p', '', 'This counts only on ', b(`${r.person}/${r.from.machine}`), '. It keeps out someone else who reaches that computer\u2019s Huddle page; an agent there can still act as you there.'));
    return true;
  },
  'remove': (r, w) => {
    const out = (w.out || []).filter(x => x && typeof x === 'object');
    const people = [...new Set(out.map(x => String(x.person)))];
    $('title').textContent = people.length === 1 ? `Take ${shown(people[0])} out of the team` : 'Take computers out of the team';
    $('body').replaceChildren(
      el('p', 'big', 'Take ', b(out.map(x => `${x.person}/${x.machine}`).join(', ')), ' out of the team ', b(r.team.name), '.'),
      el('p', '', out.length === 1 ? 'That computer stops reaching every computer of the team and leaves every project.' : 'Those computers stop reaching every computer of the team and leave every project.',
        ' The team link changes too, so the one they have stops working. To come back they need a new link.'));
    return true;
  },
  'invite-me': (r, w) => {
    $('title').textContent = 'Let another computer of yours join';
    $('body').replaceChildren(
      el('p', 'big', 'Make words that let another computer join the team ', b(r.team.name), ' as ', b(w.person), ', once, within ', b(`${Number(w.hours) || 24} hours`), '.'),
      el('p', '', 'Go on only if you are about to use them on a computer of your own. It counts as yours in the team. It is in a project once it is let in there, and confirms nothing as a computer with a screen until a teammate confirms it has one.'));
    return true;
  },
  'relay': (r, w) => {
    $('title').textContent = 'Move the whole team to another relay';
    $('body').replaceChildren(
      el('p', 'big', 'Move the whole team ', b(r.team.name), ' to ', w.relay ? ['the relay ', b(w.relay)] : b('no relay (direct connections only)'), '.'),
      el('p', '', 'Every computer of the team then goes through it. Whoever runs it sees which computers talk, never what they say.'));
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
