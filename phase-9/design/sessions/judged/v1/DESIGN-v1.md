# Sessions that are not live: hosting, waiting words, the wheel, halts, leftovers, following

For the builder of lane "sessions" (worktree huddle-l-sessions). Read WHY.md first: who opens this, and what they must see in the first second.
The prototype is `proto/index.html?s=<state>` (add `&theme=dark`). It loads the page's own `page.css`, `draw.js`, `clock.js` and a stand-in `core.js` with the same `HUD.core` names, so `s.js` and `s.css` can move into `src/web/` almost as they are.
Every picture is in `final/` at device scale 2: `<state>-1440.png`, `-720.png`, `-400.png`, and `-1440-dark.png`, `-400-dark.png`.

## The idea, in three sentences

A session that is not live is drawn as its own strand on its own clock, ending at a door at now, and everyone in it is a strand of their own colour; the driver's strand is the thick one, so who holds the wheel, and when it changed hands, reads from the shape.
Whatever waits for you leaves its sender's strand as a black line, runs to the door at now and turns down into the words; Copy carries their thread into the agent's strand, Drop cuts it off where it ended.
Time you lent runs on past now as a pale band up to a cut at the minute it comes back, so "bob drives until 15:05" is a length you see; a halt is a stop bar on the strand; a process left over is the black line going on past a restart.

Picked by "what does the person see in the first second?": in Idea 1 it is the black line leaving carol's strand and reaching the words "Back off before trying again" with Copy beside them. Ideas 2 and 3 are in `final/idea-2-sleeve-1440.png` and `final/idea-3-leases-1440.png`; why they lost is at the end.

## Where it lives

Not a new panel. It is the Session view (the zoom's "Session") for a session that is not live, and the end of the session's strand on the Project day (the 11-project-people picture). On the day, only the end of a strand changes: a black block when something waits for you, otherwise a plain sentence; "Open it" goes to the Session view. Compare `final/sheet-beside-11-project-people.png` and `final/sheet-beside-12-guest-arrives.png`.

## Layout and measures (at 1440; the code is `hostView()` in `proto/s.js`)

- Lede: `.fo-lede`, clamp(26px, 2.9vw, 42px)/1.12, weight 500, max 21em. First clause in ink, the rest in `--mid`. It is the one sentence that says what the picture is about; it is focused (tabindex -1) and announced through `HUD.core.say` after every change.
- People column on the right: `EW = min(360, W*0.25)`, starting at `namesX = W - EW`. Each person: name 23/28 weight 600, then one grey phrase (15px), then at most one sentence and one action. A wait block sits inside its sender's entry.
- Drawing: from `x0 = 190` (file names gutter) to `nowX = namesX - 30 - futW`, `futW = 132` when time ahead is shown (a lease or its preview), else 28. Turn labels band above it: 112px; each label is who and when (dot in their colour) and the prompt clamped to 3 lines, width `min(280, gap to next turn - 18)`.
- Rows: one per person, in the order You, then guests by join time. Pitch at least 78px, more if the entry is taller (rows follow the entries, so the black line never has to climb).
- The session ribbon: `HUD.clock.ribbon`, width 6.5, bumps (`amp 7`) at each tool call from the activity rows; it lies on the driver's row and crosses over in an S, `cr = max(110px, 8 minutes)`, when the driver changes. Guests' strands are 2px in their colour from the join ring; "may join" is a grey hair from hosting start. The now line is `--bar` 1px.
- Files: under the strands, one row per file the turns changed (name in 16px 600, folder above in `--mid`), a 3px stroke where a tool call changed it, in the colour of whoever drove at that minute.
- Black: `--ink`, 2.5px. From the mark (lifted 11px, one more 7px per extra wait from the same person), along to `namesX - 14`, then down as the wait block's left rule to its foot.
- 720 (600-1099): the same drawing full width, names in a 64px gutter left of the strands, the people's words in two columns under the drawing, files on one line each above their strokes, wait blocks under the lede (above the drawing) with the black rule, and the black line ends in a 3px door bar at now.
- 400 (<600): as 720, names gutter 52px, one column, the last 80 minutes, no turn labels, no files (they are on the Turn view), targets 44px (buttons `min-height: 44px`, marks 44px, inline links reach 44px with an `::after` hit area).

## States (first sight to undone). Picture names are `final/<state>-<width>.png`.

Words below are exact. "You" is the person at the page; their own name is never shown to them.

### 1. Hosting (forward mode: guests' words go through your hands)

| state | lede | what is drawn | what you can do |
|---|---|---|---|
| `offer` | refund-emails runs in Codex, in your terminal. **Only you see it in full.** | Your strand only; nobody else is drawn. | Entry: "Host it, and bob and carol can join: they see it in full and may suggest. Nothing they write reaches Codex unless you copy it in." Button **Host it** (filled). Names come from watch-full grants you gave. |
| `offer-code` | Host refund-emails? **Huddle's window asks you first.** | same | `D.wcode('K7QM', 'It lets bob and carol join refund-emails and see it in full.')` with "Hide the code". POST /api/host opens the window. |
| `offer-nowin` | same as offer | same | "**Huddle cannot open its window on this computer,** so it cannot ask you. Hosting needs that window: it lets teammates see the session in full." No button. |
| `offer-none` | same as offer | same | "Nobody may watch your sessions in full yet, so nobody could join." link "Let someone watch in full" (to the grants place on Person). |
| `hosted` | You host refund-emails. **bob and carol may join. Nobody has yet.** | "hosted 13:40" on the time axis; bob and carol as open rings at now with grey hairs. | "Hosted while a Huddle page is open on this computer." link **Stop hosting**. Each guest: "May watch your sessions in full until 17:00." |
| `joined` | bob and carol are in refund-emails with you. **They see it in full and may suggest.** | Each join: the ring fills, the strand in their colour from the join minute (drawn in, 520ms). | bob: link "Let bob drive for a while". |
| `stopped` | You no longer host refund-emails. **bob and carol were let go at 14:29.** | Guests' strands end with a cut at 14:29; "hosted" axis label stays. | "You stopped it. bob and carol were told." link **Host it again**. Guests: "was in it from 13:44 to 14:29". |
| `ended-page` | Hosting ended at 14:29. **No Huddle page was open on this computer for half a minute.** | same | Same entry, reason first. Data: hosting held by the daemon's connection, `PAGE_GRACE_MS = 30 s`. |
| `ended-restart` | Hosting ended at 14:29, **when Huddle started again on this computer.** | same | "Huddle started again on this computer, and hosting does not outlive that." |

### 2. A guest's words wait for you

| state | lede | drawn | do |
|---|---|---|---|
| `waits` | carol suggests something for Codex. **bob drives until 15:05.** | Dot on carol's strand at 14:16; black line to the door and down into the block in carol's entry. | Block: "carol suggests, 14:16" / the words in 19px / **Copy for Codex** (filled) **Drop** (outline) / "Copy it, then paste it into Codex. carol is told either way." |
| `waits-many` | Three things wait for you to copy into Codex. **The oldest is first.** | One black line per waiting thing, lifted 7px apart, each into its own block. | Each block has its own Copy/Drop; "1 of 2" when one person sent more than one. A prompt from the driver says "bob drives and asks Codex, 14:18". |
| `copied` | Copied. Paste it into Codex. **carol sees that you took it.** | The black and the block close (240ms); carol's thread draws into the ribbon at 14:21 (520ms). | Nothing to do: the text is on the clipboard (POST /api/host/copy returns it and marks it released). |
| `copied-turn` | Codex is on carol's suggestion. **bob drives until 15:05.** | The new turn label "carol 14:22" rises in (560ms). | |
| `dropped` | Dropped. **carol sees that you did not take it. Nothing reached Codex.** | carol's thread hooks up and stops at a grey cut at 14:21 (fade 500ms). | POST /api/host/drop. Undo is not offered: carol is already told; carol can send it again. |

The marks are buttons (24px, 44px at 400) with labels like "carol, 13:55: Could lettre retry this for us? Dropped." and a tip on focus/hover.

### 3. Letting someone drive for a while, and taking it back

| state | lede | drawn | do |
|---|---|---|---|
| `drive-pick` | Let bob drive for a while? **You still copy in each prompt.** | Preview: a grey hair from now to an open ring at 15:04 on bob's row (no colour yet: nothing is given). | "Let bob drive for `an hour`, until 15:04. Each prompt waits for you to copy it in." The amount is `D.pick` in the sentence: half an hour, an hour, two hours, four hours, eight hours. **Let bob drive** (outline), "Not now". |
| `drive-code` | Let bob drive until 15:04? **Huddle's window asks you first.** | same | `D.wcode('4R2X', 'bob drives until 15:04. Each prompt bob writes waits for you to copy it in.')`. POST /api/host/pass {session, person, minutes}. |
| `driving` | bob drives refund-emails until 15:05. **Each prompt bob writes waits here for you.** | The ribbon crosses to bob's row at 14:05; a pale band in bob's tint runs past now to a cut at 15:05 (grows in, 520ms). "15:05" on the axis. | bob: "drives until 15:05" / link **Take the wheel back** (works at once, no window: taking back never asks). |
| `taken` | You drive again. **bob's prompts no longer wait for you; bob may still suggest.** | The pale band goes back into now (480ms); the ribbon crosses back to your row; grey cut at 14:24 on bob's row. | "Took the wheel back at 14:24. bob may still suggest, and may watch your sessions in full until 17:00." link "Let bob drive again". POST /api/host/take {session}. |
| `lease-ended` | bob's hour ended at 15:05. **You drive again.** | Cut in bob's colour at 15:05, ribbon back on your row. | "Drove from 14:05 to 15:05: the hour you gave ended." |

### 4. A session that stands still after a take-back (halt)

Only a Claude Code session in direct mode halts. Reasons come from `halts[].why`.

| state | lede | drawn | do |
|---|---|---|---|
| `halt` | error-pages stands still. **It waits for you to let it go on.** | Ribbon ends in a black stop bar at 14:31 on the row where it stopped; black line from the bar to the door and down into the block under the last entry (a session-level wait, not anyone's). | Block: "Stands still since 14:31" / "You took the wheel back while bob drove, so Claude Code stops at each tool call in error-pages." / **Let it go on** (filled) / "Or type to Claude Code yourself: your own prompt lets it go on too." bob: "Drove from 14:20 to 14:31, prompts going in by themselves." |
| `halt-code` | same | same | `D.wcode('W3LC', 'It lets Claude Code use its tools again in error-pages.')`. POST /api/resume opens the window: letting it go on gives tools back, so it is confirmed there. |
| `halt-gone-on` | error-pages goes on. **Claude Code may use its tools again.** | The stand still is kept as a grey bar and an empty stretch 14:31-14:35; the ribbon goes on from your row. | nothing |

Other reasons, same block, first line changes: "bob's drive grant ended, so Claude Code stops at each tool call in error-pages." / "Huddle started again on this computer while bob drove, so ...".

### 5. Agent processes a restart left behind (leftovers)

| state | lede | drawn | do |
|---|---|---|---|
| `leftover` | Claude Code still runs for rate-limits. **Huddle started again at 14:28 and no longer holds it.** | A grey vertical line at 14:28, "Huddle started again" at its foot; the ribbon stops there and goes on as black to the block. | Block: "Still runs, process 48211" / "Huddle started it for you at 11:02. Nobody sees it now or answers what it asks." / **End it** (filled) **Leave it running** / "Ending it stops what it is doing now. What it changed stays." |
| `leftover-ended` | Claude Code for rate-limits has ended. **It ran on its own from 14:28 to 14:53.** | The black becomes a grey hair ending in a grey dot at 14:53. | POST /api/leftover/end. |
| `leftover-refused` | same as leftover | same | Under the block, role=alert, the daemon's own words: "Huddle cannot check here that process 48211 is still the Claude Code it started for rate-limits, so it does not end it." then "Type /exit in it, or end it as you end any program." and "Leave it running". |

"Leave it running" removes the block until the next restart; the strand keeps its grey hair. (Needs a small `dismiss` on the daemon side or a page-side memory; see open items.)

### 6. Following a teammate's session in full (not live)

`followView()`: one column of what happened since you began following, in full, beside narrower columns for the turns before, which carry only what Claude Code did (the activity metadata): "Asked something. 7 tool calls, in src/errors.rs, templates/502.html ...". The vertical line in your colour marks 14:12; under the strand "You follow from 14:12", and on the left "Before: what Claude Code did, not what was said" (720: "Before: what was done").

| state | lede | right side |
|---|---|---|
| `follow` | You follow alice's error-pages in full. **Claude Code is editing src/main.rs.** | "You see it in full since 14:12, as it happens." / "Before that, Huddle has only what Claude Code did, not what was said: those turns are grey." / "alice sees that you follow. You may watch alice's sessions in full until 17:00." / **Stop following** / "alice does not host it, so you cannot suggest. If alice hosts it, you can join." |
| `follow-quiet` | You follow error-pages in full. **Claude Code has done nothing since 14:12.** | The column says "Nothing yet. Each question, command, what it printed and each change shows here as it happens." |
| `follow-ended` | alice took back your right to watch in full at 14:40. **What you saw stays here until you leave.** | "You no longer follow it." ... **Leave**. The strand after 14:40 is thin and ends in a cut. |
| `follow-joined` | You are in error-pages with alice. **You see it in full and may suggest.** | "alice hosts it." / "What you suggest waits for alice to copy it into Claude Code." / textarea "Suggest something to alice" / **Suggest to alice** / "Leave". |
| `follow-drive` | You drive error-pages until 15:05. **Each prompt waits for alice to copy it in.** | textarea "What should Claude Code do next?" / **Send to alice**. |

Each step row: time (46px, tabular), tool name in 600, target in mono, then the output in a `pre`; a long output should stop at about 8 lines with a way into the Turn view (not built in the prototype). The last row ends "now" and its dot fades twice (1.2s each), then rests: nothing moves while idle.

### 7. First sight on the Project day

`day-offer`, `day-waits`, `day-halt`, `day-leftover`, `day-follow`, `day-followed`: the day as approved; a session that started late has its name and last prompt right-aligned before its strand. What is new sits at the strand's end at now:
- waits: black block "carol suggests, 14:16" / the words / **Open it**; carol's hair joins the strand and a black line runs to the block.
- halt: "Stands still since 14:31" / "You took the wheel back. Claude Code stops at each tool call until you let it go on." / **Open it**.
- leftover: "Still runs, nobody holds it" / "Huddle started again at 14:28. Its Claude Code goes on alone." / **Open it**.
- offer: "Only you see it in full" / "bob and carol may watch your sessions in full: host it, and they can join." / **Host it** (outline: nothing waits).
- follow (bob's page): "alice works in it now" / "You may watch alice's sessions in full until 17:00." / **Follow it in full**; and on a hosted one "alice hosts it" / "carol is in it." "Join to suggest".
- followed (alice's page): "bob follows it in full" / "since 14:12: each question, command and change." "Take back bob's right". This is where the grantor's WatchingRow shows.

## What is drawn from which data

- Turns, tool-call bumps, files: the session's activity rows (last turn per prompt; tool calls with target).
- Who is in it, since when, who drives, until when: `GET /api/hosting` `hosted[].guests[{person, role, since}]`, `driver`, the drive grant's end (pass minutes), `epoch`; joins and leaves from `rows[]` kinds `joined`, `left`, `driver`.
- Waiting words: `hosted[].waiting[{id, person, role suggestion|prompt, text, at}]`; their fate from `rows[]` kinds `receipt` (copied/dropped, with `at`).
- Halt: `halts[{session, why}]` and `hosted[].halt`; the stop minute from the `halt` row.
- Leftovers: `leftovers[{session, label, folder, pid}]`; the restart minute from the daemon's start time.
- Following: `GET /api/follow?person&session&events&content&wait`: `events` for the grey columns, `content` rows (prompt, tool, command, input, output, reply) for the full column. Content is kept only on the page, never stored.
- Grants ("may watch until 17:00"): the watch-full grants list.
Long-poll with `wait` on both routes; the page redraws only when the cursor moves.

## Keyboard and screen reader

- The SVG is `aria-hidden`; everything it says is also in words: the entries, the lede, and one button per mark (label "carol, 14:16: Back off before trying again ... Waiting for you." / "... Copied at 14:21." / "... Dropped at 14:21.").
- Tab order: lede (focus target after every change), marks left to right, then entries top to bottom, wait blocks oldest first. Copy is the first button in a block.
- Each wait block is `role=group` named "carol suggests, waiting for you". A refusal is `role=alert`. After each action the lede is focused and read through `HUD.core.say` (`#tell`, polite).
- `D.pick` for the drive length is a button that opens the choice list in place; it behaves as `D.pick` does elsewhere on the page. Codes use `D.wcode` as everywhere else.
- Targets: 24px at 1440/720, 44px at 400 (measured).

## Motion (all off under prefers-reduced-motion)

Frames: `final/motion-copy.png`, `motion-drop.png`, `motion-lend.png`, `motion-take-back.png`, `motion-join.png`, `motion-let-go-on.png`, `motion-end-leftover.png`.
- Something arrives: block opens downward (clip, 460ms, cubic-bezier(.16,1,.3,1)) while its black line draws in (`D.drawIn`).
- Copy / Drop: block shuts (260ms) and the black fades (220ms); then carol's thread draws into the ribbon, or the cut fades in.
- Lend: pale band grows from now to the cut (520ms). Take back: it shrinks back into now (480ms).
- Join: the ring fills and the strand draws in. New turn: label rises in (560ms).
- Follow: the newest step's dot fades twice, then stops.

## Proof

- Measured by `measure.js` on all 36 states at 1440, 720, 400, light and dark (216 pictures): no sideways scroll, no text over text, no text over a strand, contrast at least 4.5:1 for every text node, targets 24px (44px at 400), main action above the fold at 1440x900. Last run: 0 problems.
- 200% zoom (1440 at 200% is the 720 layout at scale 2): corrections made there: the people's entries leave the right column and go under the drawing in two columns; wait blocks move above the drawing; file names go on one line; the follow view keeps one earlier column; labels that started late in the day no longer run into the now line.
- Sheets beside the approved pictures: `final/sheet-beside-12-guest-arrives.png`, `final/sheet-beside-11-project-people.png`.

## Rejected

- **Idea 2, the sleeve on the day** (`final/idea-2-sleeve-1440.png`): guests as hairs alongside the session strand on the Project day, the waiting words at the strand's end. At day scale 40 minutes is about 150px: marks, copies and the lease cannot be told apart, and a person managing the session needs minutes. Kept as first sight on the day (section 7).
- **Idea 3, the leases** (`final/idea-3-leases-1440.png`): a bar per right (hosting, watch in full, drive) through the afternoon. It reads as rows of status; the session's own work shrinks to ticks; what waits for you is a small dot; it needed dashes to show "until". Kept: time ahead drawn past now, as the pale lease band.
- A list of pending suggestions with Copy buttons (the builder's quick screen): words without who or when in the session; nothing says which wait came during whose drive.
- A modal for halts and leftovers: they belong to a session's moment, so they sit on its strand.

## Open items for the builder

1. `POST /api/host/pass` has no `direct` flag, so from the page a pass is always forward and a halt can only come from the CLI (`huddle pass --direct`) or a restart while a direct driver drove. Proposed: a `direct` boolean for Claude Code sessions, offered in the drive sentence as a second pick ("bob's prompts `wait for you` / `go in by themselves`"), going through the window.
2. "Leave it running" for a leftover needs somewhere to be remembered (daemon field or page memory) so the block does not come back every load.
3. The pale band past now uses its own scale (132px for whatever is left, labelled by the end time) when the lease ends hours away; the builder should keep the end label and not draw a linear future.
4. The grantor's notice "bob follows it in full" is drawn at the strand's end on the day; it should also appear on Person (watch-full grants) with the same "Take back bob's right".
5. The approved 12-guest-arrives keeps rows 25px apart and names at the strand starts; here rows follow the people's entries (78px or more) because each entry holds words and actions. If the builder wants the approved density, the entries must move under the drawing as at 720.
