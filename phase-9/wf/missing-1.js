export const meta = {
  name: 'huddle-p9-missing-1',
  description: 'Missing on the page: sessions not live, messages. Each lane: build it by using the real program, then someone else uses it as a stranger would, fixes and lands it.',
  phases: [{ title: 'Build', detail: 'one agent for each lane, in its own worktree' }, { title: 'Use', detail: 'fresh eyes: use it, break it, fix it, land it' }],
}
const M = 'MODEL'
const P = '$SCRATCH/p9/par'
const LANES = [
 {
  "key": "sessions",
  "wt": "/home/user/huddle-l-sessions",
  "br": "claude/p9-sessions",
  "first": "New: sessions that are not live. Files src/web/follow.js, src/daemon/web/follow.rs (new).",
  "task": "Today only the terminal can do these; build them into the page where a person needs them (beside the session they are about, not on a page of leftovers):\n(1) hosting a session that is not live (`huddle host SESSION`: other agents, forward mode): start and stop it through the window; a guest's suggestion shows with Copy (to paste into the agent) and Drop (`turn`, `ignore`); let someone drive for a chosen time, take it back (`pass`, `take`). The connection that opened it holds it today: decide what happens when the page closes or the computer sleeps, and say it on the page.\n(2) resuming after a take-back outside a live session (`huddle resume`): lets tool calls run again, so through the window; shows as waiting for this person.\n(3) processes a restart left over (`huddle live status`): say what is there and let the person end it, only those that are Huddle's own, checked.\n(4) following in full a session that is not live, for someone with the right to watch in full (`huddle watch`), with what happens as it happens.\nUse Codex's stand-in for the other agent where a real one cannot run; the real Claude Code for (2) and (4)."
 },
 {
  "key": "messages",
  "wt": "/home/user/huddle-l-messages",
  "br": "claude/p9-messages",
  "first": "New: writing to many, and all held at once. Files src/web/write.js, src/daemon/web/write.rs (new).",
  "task": "Today only the terminal can do these; build them into the page where a person needs them:\n(1) write to one session, several, everything a person runs, or everyone in a project (`huddle send` to `person/*`, `repo:`, `*`; the page shows people and sessions, never those codes), with \"show it on their screen\" (--notify), \"do not wake the agent\" (--fyi), files attached (--file: in a browser chosen by the person and sent to the daemon with its limits and path checks), and as an answer to a message. Before it is sent the page says who gets it and what will happen there (delivered, held, refused, offline); after, what did happen for each.\n(2) all held messages at once: pass on all (one window that lists them) or refuse all; refusing needs no window by the rule \"less at once\": change phase 8's choice openly in docs/page.md, and check that an agent on this computer cannot use it to hide messages from its person without a trace.\n(3) incoming \"show it on their screen\" messages, and a person's answer to them, on the page.\nUse it as two people, with a real Claude Code session receiving."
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
