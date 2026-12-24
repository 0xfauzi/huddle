# The first minutes: one line that grows

For the builder of `src/web/start.js`. The prototype is `proto/index.html` (open it from disk; `?s=STATE`, `?theme=dark`;
arrow keys or the filled button walk the story with its motion). It uses the page's own `page.css`, `draw.js`,
`clock.js` and fonts unchanged; everything new is in `proto/first.css`, `proto/first.js` (the drawing) and
`proto/steps.js` (words and the block at the tip). `proto/core.js`, `data.js`, `boot.js`, `proto.css` and `ideas.js` are
prototype only.

## The idea in three sentences

Your strand runs on real minutes from the moment this computer first opened Huddle to now, and everything that became
true is drawn on it at the minute it did: the team's name, your agents coming in from above, the link going down, the
friend coming back along it in their own colour, the ring of compared words, the project bundle, the session swelling.
At the tip, at now, is the one next step, and nothing else; doing it adds one mark, the minutes slide left and the new
mark draws itself in. The person who joins sees the same drawing from their side: the team's strand was there before
theirs, and the link ties them in at the minute they were let in.

## What the person sees in the first second, and why this idea

I drew three ideas on the same data at the same two moments (first opening, and the friend just arrived):
`ideas/first-three.png`, `ideas/first/idea{A,B,C}-1440.png`, `ideas/arrived/idea{A,B,C}-1440.png`.

| Idea | What it draws | First second | Verdict |
|---|---|---|---|
| A. One line in minutes (chosen) | Your strand from your first minute to now; true things as marks at their minute; the step at the tip | "This is me, this is how far I have come, and the next thing is right there" | Chosen: the drawing is the story, so it grows instead of being replaced each step |
| B. The Team page from the first second | The Team clock (13 days and today) with your row, an empty open ring for "your team", the steps as black waits | An empty two-week clock and a dot. The person's first ten minutes are a sliver at its right end | Rejected: it repeats the verdict's fault (an empty page that explains instead of shows); the two weeks are not true for anyone yet |
| C. Computers and how they reach each other | This computer as a short thick bar, agents wired into it, other computers as bars joined by "directly, 7 ms" | A machine diagram | Rejected: it leaves the person-strand language (a strand is a person, not a computer), has no time, and cannot carry a project or a session. Its words "directly, 7 ms" are kept in A, on the friend's label |

Also rejected: the present page (`real/01..24`, from the real daemons): every step is its own picture, so nothing
grows; the agents' fibres are dotted (broken dashes); the link wraps onto three lines; Claude Code's fibre crosses Codex's;
on the joiner's page three times "21:09" sit at equal distances (not a time axis), and a legend explains the drawing.

## The drawing (measures at 1440 x 900; content width W = 1384)

- Time. Linear from the first opening (`opened`) to now. A pause longer than 4 min collapses to 56 px with its length
  over it ("2 h", "10 min"). Minute labels every 1, 2, 5, 10, 15, 30 or 60 min, the smallest step with at least 78 px
  (60 at 400) between labels; no label within 72 px of now or 56 px of a pause; under 100 s of history, only now.
  Now is the bold `.tm-t.now` over a 1 px `.tm-now` line (`--bar`) from the clock to the last row.
- Columns (wide, W >= 980): gutter `x0 = max(64, widest name + 18)` (the names of what was there from the first
  second: you, your agents); the strand runs `x0 .. xN`, `xN = W - RC - 44`, `RC = clamp(400, 0.34 W, 520)`; the step
  block sits at `xN + 40` (`xN + 76` when it holds ways), width to the right edge.
- Mid (560 <= W < 980) and narrow (< 560): the step block is in the flow between the line under the headline and the
  drawing, so the main action is always in the first screen; the drawing runs `x0 .. W - 40` (`W - 30` narrow).
- Rows. Your strand at `Ys`; agents above it every `agS` (40 px, up to 50 when the screen has room; 46 at narrow, where the names are 44 px targets); people below every
  `pitch` (104, up to 151 when the screen has room: rows spread to fill the height, never past 1.45x). `Ys` is at least
  100, enough for the agents, the project words (36) and the session words (62), and enough that the step's action row,
  centred on `Ys`, keeps its own words above it.
- Strands. You: 8 px in your colour (`--p0` alice, `--p1` bob) over a 14 px `--bg` halo. Others: 6 px over a 12 px halo.
  Agents: a 2 px `--bar` hair while found; 3.5 px in your colour from where it bends down to land. The link and the
  team a link names: 2 px `--bar` hairs. Open ring: `D.ring` r 5 in `--dot` (expected). Cut: `.tm-cut` 2 px, 14-18 px
  long (a limit: left out, replaced, used, no answer, left). Team knot: a `--bg` dot r 2.6 on your strand.
- Joints land at their minute: an agent's fibre reaches your strand at the minute it was connected (agents connected
  in the same window land 26 px apart, the upper one later, so no fibre crosses another); a person enters the project
  bundle at the minute they were added (the turn is the 80 px before it) and runs 22 px under you; they tighten to 13 px
  at the minute they joined your session (the 40 px before it). The session is a ribbon in the driver's colour from 8 to
  18 px (6 to 16 on the joiner's page, where the other person drives), swelling over its first 36 px; it ends in a round
  cap at now.
- Words. Names sit before a strand starts (in the gutter, right-aligned 12 px before it). Event words sit beside their
  mark, never on ink: each label has places to try in order, then its short form, then the nearest free place around
  its first (steps of 22 px up and down, 30 to 150 px sideways), else, if what it says is said elsewhere, it is left
  out. Measured: no text touches a strand in any state at any width (see Proof).
- Type. Your name 22 px/600 (18 narrow); agent names 18 px/600 (14 narrow); event words 15 px `--mid` with the name
  17 px/600 `--ink`; project 20 px; session label 20 px with "agent, folder" 14 px under it; minutes 14 px.
- Ways. Where the step is a choice (the first screen; the relay), the tip forks: a 2 px `--bar` hair from now to each
  way's name; the chosen way's hair is 5 px in your colour (the line goes on into it); on hover or focus a way's hair
  becomes 8 px in your colour.

## What each mark is drawn from (data)

| Mark | Data | New for the daemon? |
|---|---|---|
| Your strand start | the first time this computer opened Huddle | yes: `first_opened` (store once) |
| Team knot and its words | team created / this computer let in, with by whom | joined time exists; `let_in_by` exists in members |
| Agent hair start | when Huddle first found the agent here | yes: `found_at` per agent (first scan) |
| Agent landing | when it was connected (the window's code typed) | yes: `connected_at` per agent |
| Ring "one step left in Codex" | agent hooks not trusted yet | exists (agent state) |
| Link hair | when the link was last copied on this page, else when it was made | yes: `link_copied_at` (page reports a copy), `link_made_at` |
| Old link cut | when a new link replaced it | yes: `link_replaced_at` |
| Friend's strand and words | member joined time, computer, direct or relay, round trip in ms | `rtt` exists in presence |
| Words compared ring | when the words were confirmed | `compared_at` (added earlier this round) |
| Project words and bundle | project created; each member's `added_at` | yes: `added_at` per project member |
| Session ribbon and words | session start, label (first prompt, cut), agent, folder; each person's `joined_at` | `joined_at` per person in a session |
| Team the link names (joiner) | team name and computer to ask, from reading the link | exists (read) |
| A team you left | team name, your time in it, its people's times, when you left | yes: keep the last team's times after leaving |

## Every state: picture, words, action

Pictures: `final/STATE-{1440,720,400}[-dark].png` at deviceScaleFactor 2. The exact words of every state, as the
prototype renders them (headline, line, the step's words, every target, the drawing's words and what a screen reader
hears for the drawing) are in `words.md`, generated from the prototype (`tools/words.js`). The table says what is true
and what the one next step is.

### The person who starts (alice)

| State | What is now true (drawing) | The one next step | Undo / failure |
|---|---|---|---|
| `first` | your strand alone; your name before it, editable (`Your name`) | the tip forks: Start a team / Join a team | |
| `name`, `name-empty`, `name-bad` | same | the team name field at the tip; `Next` is idle until it has a name | bad name: one sentence in `.bad`, field kept |
| `relay` and `relay-here`, `-own`, `-own-testing`, `-own-ok`, `-own-key`, `-own-bad`, `-none` | same | three ways fork from the tip: One of our computers / Our own server / None yet; the chosen way's hair inks; under it its one question (address; test result with a small mark: reached = filled dot, answered but not let in = open ring, no answer = cut) | `Start acme` stays idle until the choice is complete |
| `working` | same | idle `Starting acme` | |
| `restart` | your strand cut 34 px before now; an open ring at now pulses (only here) | "Looking for Huddle every second." | |
| `fail` | the same cut; the ring stops, in `--dot` | `Try again` (outline), `What to do` | never sends anyone to a terminal |
| `started` | team knot "acme 14:17"; Claude Code and Codex as hairs from your first minute, bending toward the tip | `Connect Claude Code and Codex`; the names in the drawing are the switches (press to leave out) | |
| `agents-out` | Codex's hair stops at a cut, "left out" | `Connect Claude Code` | press the name again to include it |
| `agents-code` | same | the code K7QM, 44 px mono, "The window opened on this computer, beside this page." | `Cancel` |
| `agents-cancelled` | same | "Nothing was connected." and the same button | (undone) |
| `agents-limit` | same | idle `Connect again at 14:27`; `Send the link first` | the window refused: three in ten minutes |
| `agents-nowin` | same | `Send the link`; connect from a computer with a screen | no window here |
| `agents-none` | no agent rows | `Send the link` | |
| `link` | the agents land in your strand at 14:18 (Codex in a ring: "one step left in Codex"); a hair leaves at the team's start and waits in an open ring at now, "the link, not sent yet" | the link, cut in the middle (`hd1-7Kq2mXv9Rt…A9lPsDh4Kj`, the whole link in its title), `Copy the link` | `Four words for one person instead` |
| `link-words` | same | `maple-orbit-quiet-lantern`, `Copy the words` | `The link instead` |
| `waiting`, `waiting-later` | the hair now leaves at the minute it was copied: "copied at 14:18, not opened yet"; later, a "2 h" pause | `Copy it again` (outline) | `Make a new link` |
| `link-new` | the old hair ends in a cut: "copied at 14:18, stopped at 15:52"; the new one waits | same | (undone: the old link lets no one in) |
| `arrived` | bob's strand continues the hair in orange from 14:21, "bob 14:21, bob-desktop, directly, 7 ms" | `Compare words with bob` | `Later` |
| `compare` | same | the twelve words in three columns, both keys; `They all match` / `They do not` | |
| `compare-code` | same | the code 4R2X | `Cancel` |
| `compare-not` | same | black-rule `.sure`: take bob-desktop out? | `Keep it for now` |
| `compared` | a ring in your colour round bob's strand at 14:22 | `Make a project with bob` | `Later` |
| `project-name`, `project-code` | same | repositories as toggles, the name on the field, `Make billing with bob`; then the code P6JR | `Cancel` |
| `project-made` | "billing acme/billing" at 14:24; bob's strand turns up and runs 22 px under yours from 14:24:40 | the sentence "Start Claude Code in ~/code/billing." and `Start it` | |
| `session-code` | same | Q5NA | `Cancel` |
| `session-live` | your strand swells from 14:25:30: "Make refunds idempotent, Claude Code, ~/code/billing" | `Open the session` | `Open the team` |
| `together` | bob tightens under the swell at 14:26:10 | `Open the session` | `Open the team` |
| `left`, `taken-out` | the team behind you: "acme 14:17 to 14:31", bob's faded strand ending in a cut; your strand goes on | the tip forks again | (undone) |

### The person who joins (bob)

| State | What is now true | The one next step | Undo / failure |
|---|---|---|---|
| `b-first` | bob's strand alone | the fork | |
| `b-paste`, `b-not-link` | same | the field `Team link or four words`, `Read it` | not a link: "Open the message it came from and copy the hd1- link inside it." |
| `b-read`, `b-words` | under bob, a grey hair from before bob's first minute ending in an open ring at now: "acme on the link: ask alice-laptop" | `Join acme as bob` | `Not now` |
| `b-joining` | the hair bends up toward bob's tip | idle `Joining acme` | |
| `b-restart` | bob's strand cut, the ring pulses | | |
| `b-taken` | same as read | name field `bob-r`, `Join acme as bob-r` | name taken |
| `b-old`, `b-used`, `b-unanswered` | the hair ends in a cut: "a replaced link", "four words, used", "four words, no answer" | the field again, `Read it` / `Try again` | old link; used words; no answer |
| `b-offline` | the hair ends in a cut: "acme alice-laptop did not answer at 14:20" | `Try again`, "Tried at 14:20." | nobody online |
| `b-other` | mia's and theo's strands run beside bob's: "northwind with mia and theo" | black-rule `.sure`: Leave northwind and join acme / Stay in northwind | in another team |
| `b-joined` | alice's strand from 14:17 below; a hair from hers ties into bob's at 14:21: "acme 14:21, let in by alice-laptop"; bob's Claude Code hair from bob's first minute | `Compare words with alice` | `Later` |
| `b-compare`, `b-compared`, `b-agents-code` | the ring round alice's strand | words; then `Connect Claude Code`; then H3TW | |
| `b-added` | alice's strand turns up and runs under bob's from 14:24:40: "billing acme/billing" | `Start a session in billing` (outline) | `Open billing` |
| `b-session` | alice's strand swells from 14:25:30 (alice drives) | alice's first prompt in quotes, `Join alice's session` | `Not now` |
| `b-together` | bob's strand and alice's swell run tight | `Open the session` | |

## Words: rules kept

At most one filled button per screen. No emoji, no em dashes, no gendered pronouns. The page never sends anyone to a
terminal ("Open Huddle from your applications"). Anything that gives more rights goes through Huddle's window with a
4-character code; taking back is at once. The window refused after three in ten minutes, and the page says when it
opens again.

## Keyboard and screen reader

- Order: mark, headline (`h1#f1h`, `tabindex=-1`, focused after every step so the new truth is read first), line, then
  the step (first target `data-first`), then the drawing's own targets (agent switches during `started`), then the
  rest. In wide mode the step comes first in the DOM order of `#sdraw` children that matter: the block is appended before
  the words of the drawing.
- The drawing is one `svg` with no role; its facts are a visually hidden paragraph after it ("The drawing: alice, on
  alice-laptop, since 14:16. acme since 14:17. Claude Code connected at 14:18. ... Now 14:26.").
- Agent switches: `button[aria-pressed]` with `aria-label` "Codex: left out. Press to include it".
- Ways: `role=radiogroup` of `role=radio` with `aria-checked`; the fork's two ways are buttons.
- Codes: `role=status`, read letter by letter ("Code K 7 Q M"). Failures: `role=alert`.
- Disabled buttons are `aria-disabled` and say why in their own words ("Connect again at 14:27").

## Motion

- A step moves the drawing from what was true to what is true (`first.js`, `morph`): every keyed mark that was drawn
  before moves to its new place along the minutes in 0.6 s (`cubic-bezier(.3,.7,.2,1)`), using the CSS `d` property
  for paths, `cx`/`cy` for dots, `left`/`top` for words.
- What is new draws itself in along its own direction (`.f1in`, 0.9 s after a 0.25 s wait) or fades in (`.f1new`, words
  and the session swell, 0.5 s after 0.45 s). What is no longer true leaves at once.
- The ring at now pulses only while Huddle restarts. Nothing moves while idle: frames 1.5 s apart after settling are
  identical (`tools/motion.js`, "idle still: true").
- Reduced motion: no transition or animation at all; everything is in its place.
- Frames: `motion/waiting-to-arrived-*.png`, `motion/compared-to-project-made-*.png`,
  `motion/project-made-to-session-live-*.png`, and the sheets `motion/waiting-to-arrived.png`,
  `motion/project-made-to-session-live.png`.

## Proof

- `proof/measure.txt` (`tools/measure.js`, every state x 1440/720/400 x light/dark = 360 checks): no word touches a
  strand, and no word or target box overlaps another; no sideways scroll; every text 4.5:1 or more against what is behind it (3:1 for large); every target 24 px or
  more, 44 px at 400 (words inside a sentence exempt); the main action ends above 900 px at 1440 x 900. All pass.
- `tools/clash.js`: no label fell back onto ink at any width.
- `proof/sheet-beside-approved.png`: `started` beside approved 03-start-done; `b-joined` beside 06-join-done;
  `together` beside 07-team.
- `proof/zoom-200-joints.png`: the 2x picture at 1:1 around the agents' landing, the bundle turn, the session's end and
  the team knot. Found and fixed there: the project start was a white tick across the strand (read as a break; removed),
  the swell ended flat with the strand's round cap poking out past it and past now (now the strand stops where the swell takes over, and the swell ends in a round cap exactly on now, on both pages).
- `real/01..24`: the present page with real daemons (`tools/walk.py`), the "before".

## Open questions

1. `first_opened`, `found_at`, `connected_at`, `link_copied_at`, `link_replaced_at`, project `added_at` and session
   `joined_at` per person are new or not yet sent to the page; without them the joints have no minute. The fallback is to
   place a mark at the minute the page first saw it true, and say so in the code.
2. Two agents connected by one window land 26 px apart; at very small spans (seconds) that is a few seconds of drawing
   error. Acceptable, or draw them as one fibre that splits?
3. At 400 the step is above the drawing. A vertical drawing (time down) would keep the step at the tip on phones too;
   it is a second drawing to build and was not done here.
4. On the Team page the names sit at the end of the rows (07-team); here they sit before the strands start, because the
   step lives at the end. When the first minutes end, the names move to the end of the rows; that move is not drawn yet.
5. Motion, `project-made` to `session-live`: your strand now stops where the swell begins, and the swell fades in after
   the move, so for about 0.3 s there are a few pixels of nothing before now (`motion/project-made-to-session-live-0350.png`).
   The builder should start the swell's fade with the move, or keep the strand to now until the swell is in.
