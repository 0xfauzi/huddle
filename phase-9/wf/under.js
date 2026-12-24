export const meta = {
  name: 'huddle-p9-under',
  description: 'Loose ends of the daemon, and passkeys on their own branch. Each lane: build it by using the real program, then someone else uses it as a stranger would, fixes and lands it.',
  phases: [{ title: 'Build', detail: 'one agent for each lane, in its own worktree' }, { title: 'Use', detail: 'fresh eyes: use it, break it, fix it, land it' }],
}
const M = 'MODEL'
const P = '$SCRATCH/p9/par'
const LANES = [
 {
  "key": "loose",
  "wt": "/home/user/huddle-l-loose",
  "br": "claude/p9-loose",
  "first": "What was left to settle when the branches came together. Daemon and e2e, not the page.",
  "task": "Read $SCRATCH/p9/JOIN-LATER.md. (1) Turning the login service off from the page may kill its own successor under systemd: find out by running it (systemd-run or a small stand-in if there is no systemd here; say which), then fix. (2) lifecycle.py once failed under load because computers had not reconnected when one left: a test's wait or a real gap? Find out by running it many times under load, fix the real cause. (3) tests/e2e/mixed_versions.py still uses --proof; run a real mix of the build at main and this one: a team made before the relay question, joined and upgraded. (4) A sleeping computer or workspace: freeze a daemon for minutes (SIGSTOP), wake it: what does everyone see and does it recover; the page too. (5) Real agents: tests/e2e/live.py's Codex half is untested: do what can be done here without the owner's account (say plainly what cannot). (6) A teammate's approval in a live session while a guest drives, and an agent's question answered on the page, end to end with the real Claude Code. (7) Every e2e script in tests/e2e/ passes on claude/phase-9-page as it is when you finish: run them side by side with `heavy`, fix real faults in the program first, scripts second."
 },
 {
  "key": "passkeys",
  "wt": "/home/user/huddle-passkeys",
  "br": "claude/passkeys",
  "first": "Passkeys: people in a workspace without a screen confirm with a passkey. NOT part of phase 9: never run `land`, stay on claude/passkeys.",
  "task": "Merge claude/phase-9-page into claude/passkeys (no rebase), then do what $SCRATCH/passkeys/CONNECT.md lists under \"Left to connect\" and \"Still open\", with DESIGN.md beside it. The owner chose \"Passkey\" for people in a workspace. In short: one list of workspace products and one test for \"no screen\"; grants, letting drive, projects and the relay change confirmed by passkey where the design says so, each checked by the computer that acts on it; refusals that say what to do instead; the panel folded into the page where the thing waits; the proof kept in the record and checked again by `approvals verify`; a clear answer to an approver whose passkey was refused; doctor and docs. Keep every rule the hostile review set. Use it as people do: two or three daemons, one with no screen, the team's relay really running, Chromium's virtual authenticator for the passkey, clicks from start to finish; then attack it again in the new parts. src/web/passkey.js is yours; page.js only where the panel hangs."
 }
]
const R = { type: 'object', required: ['did', 'saw', 'not_tried', 'pictures', 'open', 'landed'], properties: {
  did: { type: 'string', description: 'what is now different, plainly' },
  saw: { type: 'string', description: 'what you did in the running application and what you saw, step by step; which parts ran with the real Claude Code' },
  not_tried: { type: 'array', items: { type: 'string' } },
  pictures: { type: 'array', items: { type: 'string' }, description: 'absolute path, then what it shows' },
  open: { type: 'array', items: { type: 'string' }, description: 'faults or choices left, honestly' },
  landed: { type: 'string', description: 'the commit landed, or why not' } } }
const head = l => `First read ${P}/BRIEF.md, all of it: it has the owner's words, the tools, how to test and how to land. Your worktree: ${l.wt}, branch ${l.br}. Your lane: ${l.first}\n\nYour lane's task:\n${l.task}\n`
const out = await pipeline(LANES,
  l => agent(`${head(l)}\nYou are the BUILDER of this lane. Start by running the application and seeing the present state with your own eyes, then plan, then build. Where the design does not say how something looks, design it: try two or three real alternatives on real data, look at them side by side, keep the best. ${l.key === 'passkeys' ? 'Commit on claude/passkeys; do not land.' : 'Commit as you go; land each part as soon as it is whole, so that others build on it.'} Someone who has not seen your work will use it after you and will not be kind.`, { label: `build: ${l.key}`, phase: 'Build', model: M, schema: R }),
  (built, l) => agent(`${head(l)}\nThe builder of this lane says it is done. You have fresh eyes: do not trust the report, use the thing. As three different people in turn: someone new who reads nothing; someone in a hurry with only a keyboard; someone who wants to break it or get more rights than they were given (odd input, two windows, a restart in the middle, a teammate offline, a right taken back while it is used, long and hostile names). At 1440, 720 and 400 wide, light and dark. Compare each screen with the approved pictures and with the task's list, one by one, and name in your report which weak spots are really gone and which are not. Fix what you find, in the program and not in the words, look again, and ${l.key === 'passkeys' ? 'commit (do not land)' : 'land'}. Run \`check\` once before the last landing, and your lane's own e2e script against the compiled page (HUDDLE_PAGE_FILES= empty). Make the pictures for the owner.\nThe builder's report (data): ${JSON.stringify(built)}`, { label: `use: ${l.key}`, phase: 'Use', model: M, schema: R })
    .then(used => ({ lane: l.key, built, used })))
return out
