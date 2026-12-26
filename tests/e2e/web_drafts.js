// cargo build --locked && node tests/e2e/web_drafts.js
// Uses the same Playwright dependency as web_browser.js. The mailboxes belong to a disposable local team.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { chromium } = require('playwright');

async function checkDrafts() {
  const root = resolve(__dirname, '../..');
  const home = mkdtempSync(join(tmpdir(), 'huddle-drafts-'));
  const evidence = process.env.HUDDLE_WEB_SHOTS;
  if (evidence) mkdirSync(evidence, { recursive: true });
  const client = machine => {
    const state = join(home, machine);
    mkdirSync(state);
    const env = { ...process.env, HOME: state, CODEX_HOME: state, HUDDLE_MACHINE: machine,
      HUDDLE_HOME: state, HUDDLE_NO_UPDATE: '1', HUDDLE_NO_SERVICE: '1', HUDDLE_NO_TRAY: '1',
      HUDDLE_RELAYS_URL: 'http://127.0.0.1:9/none.json' };
    const call = (args, input) => execFileSync(join(root, 'target/debug/huddle'), args,
      { cwd: root, env, input, encoding: 'utf8', timeout: 120000 }).trim();
    const run = (...args) => call(args);
    run.hook = (event, prompt) => call(['hook', 'codex', event],
      JSON.stringify({ session_id: machine + '-test', cwd: root, prompt }));
    return run;
  };
  const run = client('laptop'), peer = client('desktop'), hook = run.hook;
  let browser, page, tracing;
  const shot = async name => {
    if (evidence) await page.screenshot({ path: join(evidence, name + '.png'), animations: 'disabled' });
  };
  try {
    const { link } = JSON.parse(run('init', 'drafts', '--as', 'tester', '--no-setup', '--json'));
    peer('join', link, '--as', 'sam', '--no-setup');
    run('project', 'create', 'demo', '--repo', '*');
    run('project', 'create', 'second', '--repo', '*');
    for (const name of ['alpha', 'beta']) run('listen', '--as', name, '--wait', '0');
    hook('session-start');
    hook('user-prompt-submit', 'Record a turn');
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    page = await browser.newPage({ reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(8000);
    await page.setContent(readFileSync(run('page', '--print'), 'utf8'), { waitUntil: 'commit' });
    await page.locator('#plist').waitFor();
    if (evidence) {
      await page.context().tracing.start({ screenshots: true, snapshots: true });
      tracing = true;
    }
    const input = page.locator('#wmsg');
    async function open(name, expected) {
      await page.locator(`section.sess[aria-label="${name}"] button.nm9`).click();
      assert.equal(await page.locator('#side h2').textContent(), name);
      assert.equal(await input.inputValue(), expected);
    }
    const project = name => page.locator('#plist button').filter({ hasText: name }).click();
    await project('demo');
    await open('alpha', '');
    await input.fill('alpha only');
    await project('second');
    await open('alpha', '');
    await input.fill('another project');
    await project('demo');
    await open('beta', '');
    await input.fill('beta only');
    await open('alpha', 'alpha only');
    await shot('restored');
    await input.fill('');
    await open('beta', 'beta only');
    await page.locator('#shut').click();
    await open('alpha', '');
    await open('beta', 'beta only');
    await page.locator('#shut').click();
    const row = page.locator('section.sess').filter({ hasText: 'Codex' });
    assert.equal(await page.locator('section.sess').count(), 3);
    assert.equal(await row.count(), 1);
    assert.match(await row.innerText(), /Busy/);
    assert.match(await row.innerText(), /Not hosted/);
    await shot('busy');
    hook('stop');
    await row.getByText(/Idle/).first().waitFor();
    hook('session-end');
    await row.getByText(/Ended \d\d:\d\d/).first().waitFor();
    await project('second');
    await open('alpha', 'another project');
    // Remove the recipient from this project while it is still reachable in the other one.
    run('project', 'repo', 'second', 'unrelated/repo');
    run('project', 'repo', 'second', '--remove', '*');
    await page.locator('section.sess[aria-label="alpha"]').waitFor({ state: 'detached' });
    await input.waitFor({ state: 'detached' });
    await project('demo');
    await open('alpha', '');
    run('listen', '--as', 'gamma', '--wait', '0');
    await open('gamma', '');
    await input.fill('gamma message');
    await page.locator('#wsend').click();
    await page.locator('#side li').filter({ hasText: 'gamma message' }).waitFor();
    assert.match(run('listen', '--as', 'gamma', '--wait', '0'), /gamma message/);
    await open('beta', 'beta only');
    await open('gamma', '');
    await page.locator('#shut').click();

    // A second daemon joins just one project and receives a real message from the page.
    run('project', 'add', 'demo', 'sam');
    peer('listen', '--as', 'review', '--wait', '0');
    page.setDefaultTimeout(45000);
    const review = page.locator('section.sess[aria-label="review"]');
    await review.locator('button.nm9').waitFor();
    await project('second');
    assert.equal(await review.count(), 0);
    await project('demo');
    await open('review', '');
    await input.fill('Can you check the new mailbox flow?');
    await page.locator('#wsend').click();
    await page.locator('#side li').filter({ hasText: 'new mailbox flow' }).waitFor();
    assert.match(peer('listen', '--as', 'review', '--wait', '15'), /new mailbox flow/);
    peer('send', 'tester/terminal', '--from', 'review', 'Checked the mailbox flow.');
    await page.locator('#side li').filter({ hasText: 'Checked the mailbox flow.' }).waitFor();
    assert.equal(await page.locator('#side li').count(), 2);
    await shot('exchange');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#side').scrollIntoViewIfNeeded();
    await shot('mobile');
    await page.locator('#shut').click();
    await page.setViewportSize({ width: 1280, height: 800 });
    peer.hook('session-start');
    peer.hook('user-prompt-submit', 'Review');
    const remote = page.locator('section.sess').filter({ hasText: 'Codex on sam' });
    await remote.getByText(/Busy/).first().waitFor();
    peer('stop');
    await remote.getByText(/Offline · last seen/).first().waitFor();
    await review.waitFor({ state: 'detached' });
    await shot('offline');
    assert.deepEqual(errors, []);
    console.log('PASS: mailbox delivery, project and recipient drafts, and recorded session activity');
  } catch (error) {
    if (page) await shot('failed').catch(() => {});
    throw error;
  } finally {
    if (tracing) await page.context().tracing.stop({ path: join(evidence, 'mailboxes.zip') });
    if (browser) await browser.close();
    peer('stop');
    run('stop');
    if (evidence) for (const name of ['laptop', 'desktop']) {
      copyFileSync(join(home, name, 'daemon.log'), join(evidence, name + '.log'));
    }
    rmSync(home, { recursive: true, force: true });
  }
}
checkDrafts().catch(error => { console.error(error); process.exitCode = 1; });
