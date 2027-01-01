// node page_feed_browser.js world.json dirs.json outdir: alice's page, driven by clicks and the wheel; the agents'
// hooks are run from here at each step (see page_feed.py). Prints PASS or FAIL per check.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const [wf, df, out] = process.argv.slice(2);
const W = JSON.parse(fs.readFileSync(wf)), DIRS = JSON.parse(fs.readFileSync(df)), BIN = process.env.HUDDLE_BIN;
const env = who => ({ ...process.env, ...W.people[who].env });
const T0 = Date.now();
let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}: [${((Date.now() - T0) / 1000).toFixed(1)}s] ${name}${ok ? '' : '\n      ' + String(detail ?? '').slice(0, 1500)}`); return ok; };
const cli = (who, args, cwd) => { try { return execFileSync(BIN, args, { env: env(who), cwd, timeout: 60000 }).toString(); } catch (e) { return String(e.stdout || '') + String(e.stderr || ''); } };
const hook = (who, sid, cwd, event, body) => execFileSync(BIN, ['hook', 'claude-code', event], { env: env(who), cwd, timeout: 60000, stdio: ['pipe', 'ignore', 'ignore'], input: JSON.stringify({ session_id: sid, cwd, hook_event_name: body.hook_event_name, ...body }) });
const A = {
  start: (who, sid, cwd) => hook(who, sid, cwd, 'session-start', { hook_event_name: 'SessionStart', source: 'startup' }),
  prompt: (who, sid, cwd, prompt) => hook(who, sid, cwd, 'user-prompt-submit', { hook_event_name: 'UserPromptSubmit', prompt }),
  edit: (who, sid, cwd, f) => { const p = `${cwd}/${f}`; fs.mkdirSync(require('path').dirname(p), { recursive: true }); fs.appendFileSync(p, 'y\n'); hook(who, sid, cwd, 'post-tool-use', { hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: p, old_string: 'x', new_string: 'y' } }); },
  stop: (who, sid, cwd) => hook(who, sid, cwd, 'stop', { hook_event_name: 'Stop' }),
};

(async () => {
  const lines = cli('alice', ['page', '--print']).trim().split('\n');
  const b = await chromium.launch();
  const SHOTS = !!process.env.FEED_SHOTS; // pictures at twice the pixels, and the late-news step (about 100 s more)
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const p = await ctx.newPage();
  const logs = [];
  p.on('console', c => { if (c.type() === 'error' && !/Failed to load resource/.test(c.text())) logs.push(c.text()); });
  p.on('pageerror', e => logs.push('pageerror ' + e.message));
  await p.goto('file://' + lines[lines.length - 1].trim());
  await p.waitForURL(/^http:\/\/127\.0\.0\.1:\d+\/claim$/, { timeout: 20000 });
  await p.waitForFunction(() => typeof HUD !== 'undefined' && HUD.nav && HUD.core?.view(), null, { timeout: 20000 });
  await p.evaluate(() => HUD.nav.project('web'));
  // what a person reads: nothing of a part that is hidden
  const text = sel => p.evaluate(s => { const e = document.querySelector(s); return e?.checkVisibility() ? e.innerText : ''; }, sel);
  const until = async (f, secs = 25) => { const end = Date.now() + secs * 1000; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await p.waitForTimeout(250); } };
  const acct = () => text('#feed9 .hap9a');
  // what is true now stands on the day's own rows: a session's by its name's row, and the people's line
  const row = re => p.evaluate(s => [...document.querySelectorAll('#cv .sess')].map(e => e.innerText.replace(/\s+/g, ' ')).filter(t => new RegExp(s).test(t)).join('\n'), re.source), people = () => text('#who');
  const shot = n => p.screenshot({ path: `${process.env.FEED_SHOTS || out}/${n}.png` });

  // ---- nothing yet ----
  check('nothing yet: the day says so, once, and no account stands there empty', await until(async () => /Nothing ran in web today/.test(await text('#proj')) && !(await acct()), 20), await text('#proj'));
  await shot('nothing');
  check('nothing yet: no session is said to run', !/Running now|Working|Idle/.test(await text('#proj')), await text('#proj'));
  // ---- only a mailbox ----
  cli('bob', ['listen', '--as', 'inbox', '--wait', '0'], DIRS.bob);
  check('only a mailbox: its row says that it is one, whose, and claims no work for it', await until(async () => /bob\u2019s terminal mailbox/.test(await row(/inbox/)), 30) && !/Running now|Working|Idle|[Cc]hanged|Last news|last news/.test(await row(/inbox/)), await row(/inbox/));
  await shot('mailbox');

  // ---- bob's session, as alice's page shows it ----
  A.start('bob', 'b1', DIRS.bob); A.prompt('bob', 'b1', DIRS.bob, 'SECRET-PROMPT-of-bob'); A.edit('bob', 'b1', DIRS.bob, 'src/cart.ts');
  A.start('bob', 'b2', DIRS.bob_other); A.edit('bob', 'b2', DIRS.bob_other, 'src/hidden-elsewhere.ts');
  check('bob\u2019s change reaches the account without a reload', await until(async () => /bob\u2019s .+ changed cart\.ts/.test(await acct()), 30), await acct());
  check('bob\u2019s row says that his session runs and what it changed', await until(async () => /(Running now|Working|Idle)/.test(await row(/bob\u2019s computer/)) && /Changed cart\.ts/.test(await row(/bob\u2019s computer/)), 20), await row(/./));
  // the account is one press away from the top of the day, which says how many of its lines are new
  check('at the top: What happened, which goes to the account', await until(async () => /What happened/.test(await people()), 20) && await p.evaluate(async () => { const b = document.querySelector('#who .hap9go button'), r0 = b.getBoundingClientRect(); b.click(); await new Promise(r => setTimeout(r, 900)); const r = document.querySelector('#feed9 .hap9l').getBoundingClientRect(); return r0.bottom < 140 && r.bottom <= innerHeight + 1; }), await people());
  check('nothing the day says is said a second time above it', !(await p.evaluate(() => !!document.querySelector('#hap9top,.hap9now'))), '');
  await shot('one-session');
  const body = await p.evaluate(() => document.body.innerText);
  check('bob\u2019s prompt never reaches alice\u2019s page', !body.includes('SECRET-PROMPT'), body.slice(0, 400));
  check('bob\u2019s session outside the project never reaches it', !body.includes('hidden-elsewhere'), '');

  // ---- alice's own prompt, and its line opens the turn ----
  A.start('alice', 'a1', DIRS.alice); A.prompt('alice', 'a1', DIRS.alice, 'fix the footer on small screens'); A.edit('alice', 'a1', DIRS.alice, 'src/footer.tsx');
  check('alice\u2019s prompt is a line with its words', await until(async () => /You (asked|started) .+: \u201c?fix the footer on small screens\u201d?/.test(await acct()), 30), await acct());
  await p.locator('#feed9 .hap9r', { hasText: /You (asked|started)/ }).locator('.hap9n').click();
  check('the line opens that turn', await until(() => p.evaluate(() => document.querySelector('#zoom [aria-pressed=true]')?.textContent === 'Turn'), 10), await text('#zoom'));
  await p.evaluate(() => HUD.nav.project('web'));
  await until(() => p.evaluate(() => !!document.querySelector('#feed9 .hap9l')), 10);

  // ---- following the newest, and holding still when scrolled up ----
  // the pointer rests on the list from before they come, as after a press in it
  await p.locator('#feed9 .hap9l').hover();
  for (let i = 0; i < 20; i++) { A.edit('bob', 'b1', DIRS.bob, `src/b${i}.ts`); A.prompt('alice', 'a1', DIRS.alice, `step ${i}`); }
  await until(async () => /step 19/.test(await acct()), 30);
  const atEnd = () => p.evaluate(() => { const l = document.querySelector('#feed9 .hap9l'); return l.scrollHeight - l.scrollTop - l.clientHeight < 6; });
  const bobs = await p.evaluate(() => [...document.querySelectorAll('#feed9 .hap9r .hap9c')].filter(e => /\bb\d+\.ts/.test(e.innerText)).length);
  check('what bob\u2019s session did within a minute is one line, not twenty', bobs >= 1 && bobs <= 2, String(bobs));
  check('every prompt line has its words, also when many come at once', !/ asked .+ something\s*$/m.test(await acct()), await acct());
  check('the account follows the newest', await until(atEnd, 10), '');
  check('with the pointer on it, lines in sight at its end are not called new', await until(async () => !/new below/.test(await text('#feed9 .hap9t')), 5), await text('#feed9 .hap9t'));
  await p.locator('#feed9 .hap9l').hover();
  await p.mouse.wheel(0, -2000);
  await p.mouse.move(5, 5);
  await p.waitForTimeout(600);
  check('the wheel scrolls the account up', !(await atEnd()), JSON.stringify(await p.evaluate(() => { const l = document.querySelector('#feed9 .hap9l'); return [l.scrollTop, l.scrollHeight, l.clientHeight, HUD.feed.state()]; })));
  for (const w of ['one more thing', 'and another', 'and the last one']) A.prompt('alice', 'a1', DIRS.alice, w);
  check('scrolled up, it holds still and counts what is new', await until(async () => /3 new events since you scrolled up/.test(await text('#feed9 .hap9t')), 20) && !(await atEnd()), await text('#feed9 .hap9t'));
  await p.evaluate(() => document.querySelector('#feed9 .hap9t').scrollIntoView({ block: 'end' }));
  await shot('held');
  await p.getByRole('button', { name: 'Jump to new' }).click();
  check('Jump to new goes to the newest and follows again', await until(async () => await atEnd() && !/scrolled up|Jump to/i.test(await text('#feed9 .hap9t')), 5), await text('#feed9 .hap9t'));

  // ---- nothing new: an open choice and the keyboard's place stay through the page's asking (people are asked every 16 s) ----
  // (a list that opens, where there is one; else the choices that stand open: the keyboard's place is what must stay)
  await p.evaluate(() => { const b = document.querySelector('#feed9 .pick'); if (b) { b.focus(); b.click(); window.__open = document.querySelector('#feed9 .opts9'); } else { document.querySelector('#feed9 .hap9f [aria-checked=true]').focus(); window.__open = true; } window.__at = document.activeElement; });
  await p.waitForTimeout(18000);
  const kept = await p.evaluate(() => ({ open: window.__open === true ? window.__at.isConnected : !!window.__open && window.__open === document.querySelector('#feed9 .opts9'), at: document.activeElement === window.__at, on: document.activeElement?.outerHTML.slice(0, 200) }));
  check('with nothing new, an open choice stays open and the keyboard keeps its place', kept.open && kept.at, JSON.stringify(kept));
  await p.keyboard.press('Escape');

  // ---- the day drawn anew: who reads below it stays where they are ----
  const jump = await p.evaluate(async () => { const sc = document.querySelector('#scroll'), was = [];
    for (let i = 0; i < 3; i++) { sc.scrollTop = sc.scrollHeight; const y = sc.scrollTop; HUD.core.redraw(); await new Promise(r => setTimeout(r, 300)); was.push([y, sc.scrollTop, sc.scrollHeight - sc.clientHeight]); await new Promise(r => setTimeout(r, 200)); }
    return was; });
  check('the day drawn anew leaves the page where it was scrolled to', jump.every(([y, z, m]) => y > 50 && z === Math.min(y, m)), JSON.stringify(jump));

  // ---- narrowing to one person ----
  // (whose sessions: the people stand open, in their colours; bob pressed, then pressed again for everyone)
  await p.getByRole('group', { name: 'Whose sessions' }).getByRole('button', { name: 'bob', exact: true }).click();
  await p.evaluate(() => document.querySelector('#feed9').scrollIntoView());
  await shot('narrowed');
  const whose = await p.evaluate(() => [...document.querySelectorAll('#feed9 .hap9r .hap9c')].map(e => e.innerText));
  check('narrowed to bob, every line is bob\u2019s', whose.length > 0 && whose.every(t => t.startsWith('bob\u2019s')), whose.join('\n'));
  await p.getByRole('group', { name: 'Whose sessions' }).getByRole('button', { name: 'bob', exact: true }).click();
  check('bob pressed again: everyone\u2019s lines again', await until(async () => (await p.evaluate(() => [...document.querySelectorAll('#feed9 .hap9r .hap9c')].map(e => e.innerText))).some(t => !t.startsWith('bob')), 5));

  // ---- narrowing by repository, branch and file, offered only where there is more than one ----
  // (what the filters say: their words and the names of their icons, as a person hears them)
  const says = () => p.evaluate(() => { const f = document.querySelector('#feed9 .hap9f'); return f ? (f.innerText + ' ' + [...f.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')).join(' | ')).toLowerCase() : ''; }), rowsNow = () => p.evaluate(() => [...document.querySelectorAll('#feed9 .hap9r .hap9c')].map(e => e.innerText));
  // (a choice of up to four stands open as one of a few; more opens a list)
  const choose = async (label, opt) => { const g = p.locator('#feed9 .hap9f [role=radiogroup]').filter({ has: p.locator('button') }).and(p.getByRole('radiogroup', { name: label }));
    if (await g.count()) await g.getByRole('radio').filter({ hasText: opt }).first().click();
    else { await p.getByRole('button', { name: new RegExp(label.source.replace(/\$$/, '') + '[^:]*: ') }).click(); await p.locator('#feed9 .opts9 button').filter({ hasText: opt }).first().click(); }
    await p.waitForTimeout(300); };
  const shots = async n => { if (!SHOTS) return; for (const [w, h] of [[1440, 900], [1280, 640], [720, 900]]) for (const dark of [false, true]) { await p.setViewportSize({ width: w, height: h }); await p.emulateMedia({ colorScheme: dark ? 'dark' : 'light' }); await p.waitForTimeout(700); await p.evaluate(() => document.querySelector('#feed9').scrollIntoView()); await p.waitForTimeout(300); await shot(`${n}-${w}${dark ? '-dark' : ''}`); } await p.setViewportSize({ width: 1440, height: 900 }); await p.emulateMedia({ colorScheme: 'light' }); await p.waitForTimeout(500); };
  check('one repository: no choice of repository; files: a choice', !/every repository/.test(await says()) && /any file/.test(await says()), await says());
  // (bob on a branch of their own; the docs on none, as in the middle of a rebase)
  execFileSync('git', ['-C', DIRS.bob, 'checkout', '-q', '-B', 'cart-fix']); execFileSync('git', ['-C', DIRS.alice_docs, '-c', 'user.name=a', '-c', 'user.email=a@example.com', 'commit', '-q', '--allow-empty', '-m', 'first']); execFileSync('git', ['-C', DIRS.alice_docs, 'checkout', '-q', '--detach']);
  A.edit('bob', 'b1', DIRS.bob, 'src/cart-fix.ts');
  execFileSync('git', ['-C', DIRS.alice, 'checkout', '-q', '-B', 'footer']);
  A.prompt('alice', 'a1', DIRS.alice, 'now on the footer branch'); A.edit('alice', 'a1', DIRS.alice, 'src/on-footer.tsx');
  A.start('alice', 'd1', DIRS.alice_docs); A.prompt('alice', 'd1', DIRS.alice_docs, 'write the guide'); A.edit('alice', 'd1', DIRS.alice_docs, 'src/cart.ts');
  check('two repositories and two branches: both can be chosen', await until(async () => /every repository/.test(await says()) && /every branch/.test(await says()), 30), await says());
  await shots('choices');
  await choose(/^In which repository$/, 'acme/docs');
  // (the prompt's line may come after the start's: wait for it, then read)
  await until(async () => (await rowsNow()).some(t => /write the guide/.test(t)), 20);
  let r9 = await rowsNow();
  check('narrowed to acme/docs, only its session is there', r9.length > 0 && r9.some(t => /write the guide/.test(t)) && !r9.some(t => /footer|^bob/.test(t)), r9.join('\n'));
  await p.getByRole('button', { name: 'Show everything' }).click();
  check('Show everything: all of it again, in one press', await until(async () => (await rowsNow()).some(t => /^bob/.test(t)) && !/show everything/.test(await says()), 5), await says());
  await choose(/^On which branch$/, /^footer$/);
  r9 = await rowsNow();
  check('narrowed to a branch: only what its turns did, not the turns before it on another', r9.some(t => /now on the footer branch/.test(t)) && r9.some(t => /on-footer\.tsx/.test(t)) && !r9.some(t => /small screens|^bob/.test(t)), r9.join('\n'));
  check('what has no branch known here is counted as left out', /whose branch is not known here (is|are) left out/.test(await says()), await says());
  // the strands above follow: a session with no line in the list steps back, and nothing moves
  const strands = () => p.evaluate(() => [...document.querySelectorAll('#cv>section.sess[data-s]')].filter(e => e.querySelector('.lb')).map(e => ({ who: e.querySelector('.lb').innerText.split('\n')[0], off: e.classList.contains('fdq9'), y: Math.round(e.querySelector('.lb').getBoundingClientRect().top + document.querySelector('#scroll').scrollTop) })));
  const st = await strands();
  check('narrowed to a branch: the strands with nothing on it step back, the others stand', st.some(s => s.off && /^bob/.test(s.who)) && st.some(s => !s.off && !/^bob/.test(s.who)), JSON.stringify(st));
  const letGo = () => p.evaluate(() => { const b = document.querySelector('#cv>section.sess.fdq9 .hold9 .ka9'); if (!b) return 'no row that stepped back has it'; let o = 1; for (let e = b; e.id !== 'cv'; e = e.parentElement) o *= +getComputedStyle(e).opacity; const m = document.createElement('i'); m.style.color = 'var(--mid)'; document.body.append(m); const same = getComputedStyle(b).color === getComputedStyle(m).color; m.remove(); return o === 1 && same ? '' : `opacity ${o}, ${getComputedStyle(b).color}`; });
  // (what bob holds may reach this page a moment after the strands step back)
  let act = await letGo(); await until(async () => (act = await letGo()) === '', 10);
  check('on a row that stepped back, Let go stays at full strength', act === '', act);
  await shots('branch');
  await choose(/^On which branch$/, /^cart-fix$/);
  r9 = await rowsNow();
  check('narrowed to bob\u2019s branch: what bob did on it, as their computer says, and nothing of before', r9.length > 0 && r9.every(t => /^bob/.test(t)) && r9.some(t => /cart-fix\.ts/.test(t)), r9.join('\n'));
  await choose(/^On which branch$/, 'a branch not known here');
  r9 = await rowsNow();
  check('what was done on no branch is said to be on one not known here, never on one', r9.some(t => /write the guide/.test(t)) && !r9.some(t => /footer branch|^bob/.test(t)), r9.join('\n'));
  await choose(/^On which branch$/, /^cart-fix$/);
  await choose(/^What$/, 'Turns');
  check('nothing matches: said so, not that nothing happened', await until(async () => /Nothing that happened in web today matches what you chose/.test(await acct()) && !/Nothing happened in web today/.test(await acct()), 5), await acct());
  await shots('no-match');
  await p.getByRole('button', { name: 'Show everything' }).click();
  await choose(/^Which file/, /web.*cart\.ts|^cart\.ts/);
  r9 = await rowsNow();
  check('narrowed to a file: only lines that changed it, one of one repository', r9.length > 0 && r9.every(t => /cart\.ts/.test(t)), r9.join('\n'));
  await shots('file');
  await p.getByRole('button', { name: 'Show everything' }).click();

  // ---- a lost link to Huddle: no line twice, in time order, the gap said ----
  await p.route('**/api/feed*', r => r.abort());
  await p.waitForTimeout(5000);
  A.edit('bob', 'b1', DIRS.bob, 'src/while-away-1.ts'); A.prompt('alice', 'a1', DIRS.alice, 'while the page could not hear');
  await p.waitForTimeout(5000);
  await p.unroute('**/api/feed*');
  check('after the link is back, what happened meanwhile is there', await until(async () => /while the page could not hear/.test(await acct()) && await p.evaluate(() => [...document.querySelectorAll('#feed9 .hap9w')].some(e => /while-away-1\.ts/.test(e.textContent + e.title))), 20), await acct());
  const order = await p.evaluate(() => { const ids = [...document.querySelectorAll('#feed9 .hap9r')].map(e => e.dataset.id), ts = [...document.querySelectorAll('#feed9 .hap9r time')].map(e => Date.parse(e.getAttribute('datetime'))); return { dup: ids.length - new Set(ids).size, sorted: ts.every((t, i) => !i || t >= ts[i - 1]), n: ids.length }; });
  check('no line twice', order.dup === 0, JSON.stringify(order));
  check('lines in time order', order.sorted, JSON.stringify(order));
  check('the gap is said as a gap', /could not reach Huddle from \d\d:\d\d to \d\d:\d\d/.test(await acct()), await acct());

  // ---- bob's computer away ----
  cli('bob', ['stop']);
  check('the people\u2019s line and bob\u2019s row say that bob is away', await until(async () => /bob.*away/.test(await people()) && /bob is away/.test(await row(/bob\u2019s computer/)), 50), await people() + await row(/./));
  await shot('away');

  // ---- long words: a long prompt and long file names stay on their lines ----
  A.prompt('alice', 'a1', DIRS.alice, 'Rename every component under src/components/checkout-and-payment-confirmation so that the names match the design system and nothing else changes');
  A.edit('alice', 'a1', DIRS.alice, 'src/components/checkout-and-payment-confirmation/PaymentConfirmationSummaryWithTaxBreakdown.tsx');
  check('a long prompt and file name stay inside the account', await until(async () => /PaymentConfirmationSummaryWithTaxBreakdown/.test(await acct()) && /and nothing else\u2026/.test(await acct()), 20) && await p.evaluate(() => { const l = document.querySelector('#feed9 .hap9l'); return l.scrollWidth <= l.clientWidth + 1; }), await acct());
  await p.evaluate(() => document.querySelector('#feed9').scrollIntoView());
  await shot('long');

  // ---- late news: alice's Huddle is stopped while bob's session works, and hears of it later ----
  if (SHOTS) {
    cli('alice', ['stop']);
    A.edit('bob', 'b1', DIRS.bob, 'src/late-news.ts');
    await p.waitForTimeout(100000);
    const l2 = cli('alice', ['page', '--print']).trim().split('\n');
    await p.goto('file://' + l2[l2.length - 1].trim());
    await p.waitForURL(/^http:\/\/127\.0\.0\.1:\d+\/claim$/, { timeout: 20000 });
    await p.waitForFunction(() => typeof HUD !== 'undefined' && HUD.nav && HUD.core?.view(), null, { timeout: 20000 });
    await p.evaluate(() => HUD.nav.project('web'));
    check('news that came late says when it came and from where', await until(async () => /late-news\.ts.*came at \d\d:\d\d, told by bob\u2019s xps/s.test(await acct()), 60), await acct());
    await p.evaluate(() => document.querySelector('#feed9').scrollIntoView());
    await shot('late');
  }

  check('no error on the page', !logs.length, logs.join('\n'));
  await b.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL: ' + e.stack); process.exit(1); });
