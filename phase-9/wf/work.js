export const meta = {
  name: 'huddle-p9-work',
  description: 'Weak spots: live session and project day. Each lane: build it by using the real program, then someone else uses it as a stranger would, fixes and lands it.',
  phases: [{ title: 'Build', detail: 'one agent for each lane, in its own worktree' }, { title: 'Use', detail: 'fresh eyes: use it, break it, fix it, land it' }],
}
const M = 'MODEL'
const P = '$SCRATCH/p9/par'
const LANES = [
 {
  "key": "live",
  "wt": "/home/user/huddle-l-live",
  "br": "claude/p9-live",
  "first": "The live session: the session part of src/web/page.js and joined sessions.",
  "task": "Weak spots the owner was shown and wants gone: (a) on the approval picture a full-width \"Stop Claude\" bar covers the page's header: find out what it is (a focused skip link, a sticky bar) and make it never cover anything. (b) The driver's strand ends in a square cut before three faint dots. (c) A black square on bob's strand has no explanation. (d) On a guest's page (live-watching) there are no strands beside \"You\" and \"alice\" though a turn is over: a frame of the animation or a fault? (e) Long folder paths fill the screen: show the part that tells folders apart, the whole on demand. (f) Colours differ between people's pages.\nThen use a real live session as two people with the REAL Claude Code: start it from the page in a small git repository, five or more turns that change files, bob joins late and sees it from its start, suggests, drives, asks for a permission that alice answers, alice takes the wheel back in the middle of a turn, a long answer, a question of Claude's with choices, a plan, a failed command, bob's connection lost and back, end. Everything that looks or feels wrong is yours. Also how it reads with 40 turns, and at 400 wide on a phone-sized page."
 },
 {
  "key": "day",
  "wt": "/home/user/huddle-l-day",
  "br": "claude/p9-day",
  "first": "The project day: the project part of src/web/page.js and src/web/day.js.",
  "task": "Weak spots the owner was shown and wants gone: (a) a project with one new session is a sliver at the \"now\" line and otherwise empty: the time axis must fit the day that exists. (b) At 400 wide rows overlapped. (c) Only the first thing that waits in a session shows; the approval behind a held message appears only after the message is passed on. (d) Ends of strands cut square.\nThe owner is owed a BUSY DAY: make a real one with real daemons: 5 people, 3 repositories, 15 or more sessions of different agents over a working day (through the hooks and stores Huddle itself uses, with their times, never by faking the page's data), held messages, an agent's question, an approval asked, two people changing the same file, one live session with guests, some sessions still going. Then a day with nothing, a day with one short session, yesterday and last week, and somebody in three projects. It must be readable in ten seconds: who is on what, what collides, what waits for me."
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
