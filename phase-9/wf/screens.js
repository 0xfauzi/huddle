export const meta = {
  name: 'huddle-p9-screens',
  description: 'Weak spots: first screens, Team, This computer. Each lane: build it by using the real program, then someone else uses it as a stranger would, fixes and lands it.',
  phases: [{ title: 'Build', detail: 'one agent for each lane, in its own worktree' }, { title: 'Use', detail: 'fresh eyes: use it, break it, fix it, land it' }],
}
const M = 'MODEL'
const P = '$SCRATCH/p9/par'
const LANES = [
 {
  "key": "start",
  "wt": "/home/user/huddle-l-start",
  "br": "claude/p9-start",
  "first": "The first minutes: src/web/start.js (and what it needs from the daemon).",
  "task": "Weak spots the owner was shown and wants gone (look at $SCRATCH/p9/early/ and par/shots0/):\n(a) \"acme has started\": every agent says \"Left out. Press to include.\", the one found on this computer too, as ten equal rows, and the button is below the fold at 1440x900. Agents found here come first and are included; the others fold into one line.\n(b) \"You are in acme\" gives alice and bob the same blue. Each person has one colour, the same on this screen, on Team, in a session, on BOTH people's pages; true before the Team screen was ever opened.\n(c) The first day alone, and with two people and no session yet, is nearly empty: make it the most useful and most beautiful minute of the product, from true data only.\n(d) The relay question (new): with \"One of our computers\" the address field is empty, since Huddle knows its addresses only once it is in a team (Daemon::relay_address in src/daemon/ownrelay.rs): find this computer's addresses before a team too, offer them, and say in one line what makes an address right (same network, VPN). The full stop hangs alone after the field. With \"Our own server\": a server that answers but does not serve this new team yet must say which team key to put on the server (POST /api/relay/test gives `said` and `key`; a team that does not exist yet has no key: solve it so a person can start a team on their own server from the page alone, on a real `huddle relay serve`), and must never read \"did not answer\".\n(e) Every state: a name taken, an old link, already in a team, four words, everyone offline, no window here (said before starting), Huddle starting again and coming back, opened from a workspace's launch page (`huddle up`)."
 },
 {
  "key": "team",
  "wt": "/home/user/huddle-l-team",
  "br": "claude/p9-team",
  "first": "Team, a person, This computer: src/web/team.js, teamdraw.js, computer.js.",
  "task": "Weak spots the owner was shown and wants gone: (a) a new Team is nearly blank: two people, one day old, no sessions must still be a screen worth looking at, from true data. (b) A black mark with no words for bob's new computer. (c) \"See every check\" was a status list. (d) The 13 days before today were unreadable at 400 and 720 and the last day had no label. (e) A teammate's computer that carries the relay reads as \"its own server\" for everyone else (team.relay kind \"own\" with a computer's address): say whose computer it is if the daemon can know it from true data, else word it neutrally. (f) No window here: said before a person starts something. (g) Words that send people to a terminal.\nRun REAL teams of 2, 5 and 20 computers for this (20 real daemons at about 30 MB each fit; start them side by side, wait for no fixed time), with different days of history (write the history the way Huddle's own store does, never by faking the page's data), someone offline, someone with two computers, long names. Then every setting on This computer, changed by clicks on a real daemon and still changed after a restart; the relay moved from none to a computer here, to a real `huddle relay serve`, and back to none, with a teammate connected."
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
