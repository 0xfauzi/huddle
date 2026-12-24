export const meta = {
  name: 'huddle-p9-missing-2',
  description: 'Missing on the page: rights and checks, summary and coverage. Each lane: build it by using the real program, then someone else uses it as a stranger would, fixes and lands it.',
  phases: [{ title: 'Build', detail: 'one agent for each lane, in its own worktree' }, { title: 'Use', detail: 'fresh eyes: use it, break it, fix it, land it' }],
}
const M = 'MODEL'
const P = '$SCRATCH/p9/par'
const LANES = [
 {
  "key": "rights",
  "wt": "/home/user/huddle-l-rights",
  "br": "claude/p9-rights",
  "first": "New: rights and checks. Files src/web/rights.js, src/daemon/web/rights.rs (new).",
  "task": "Today only the terminal can do these, or the page does them only in part; build them where a person needs them (on the person, on the session, on the project):\n(1) give a right for ONE session as well as a project, for a length the person chooses up to grants.max_hours; everything given and got in one drawing, ended ones too; take back one, all to a person, all; drop one you got.\n(2) per person how their messages are handled here (deliver, hold, refuse) on the person's own panel.\n(3) try to reach one person's computers now (`doctor --peer`); save the report (`doctor --report`), with a look at what is in it before it is saved, nothing private in it.\n(4) check someone else's approval record from a file (`approvals verify`), and send your own with commands left out (`export --redact`).\n(5) this computer's key and the team's key where a relay server needs them.\n(6) a project: all that `huddle project` does (admins, repositories, machines not in yet, ending it) by clicks. Removing a repository or ending a project from the page drops its approval rules, which loosens: that must go through the window and say which rules go.\nUse everything as three people on real daemons, the third with no rights at all."
 },
 {
  "key": "cover",
  "wt": "/home/user/huddle-l-cover",
  "br": "claude/p9-cover",
  "first": "New: what a day or a week came to, and the proof that nothing is missing. Files src/web/sum.js, docs/page-coverage.md (new).",
  "task": "(1) What a day or a week came to (`huddle digest`): who worked on what, for how long, what changed most, what collided, what was asked and answered: a drawing in the design's language, not a table of numbers, true data only, reached from the project day; for days the page cannot know, say so.\n(2) docs/page-coverage.md: one row for every command and flag of the program (from the clap definition in src/main.rs), every setting in the config types, every question of the guided setup and every line of \"Screens and states the page needs\" in $SCRATCH/p9/MAP.md: where on the page it is done, or why it needs no screen (only: for agents and scripts, installing, or a server that has no page). Other lanes are building at this moment: sessions not live (follow.js), writing to many and held (write.js), rights, checks and projects (rights.js); mark those \"being built in lane X\"; the last workflow closes them. Check the other rows by USING the page on a real daemon, not by reading. Any gap that belongs to no lane is yours to build.\n(3) A check that keeps it complete: reads commands and settings from the code and fails when one has no row.\n(4) No words on the page, and no error the daemon gives the page, name a command or send a person to a terminal (except installing and running a server): find them by using the page and provoking errors, and by a search; correct them all."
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
