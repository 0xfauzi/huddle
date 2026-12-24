READY 2026-12-22 22:20

# The project day

What the builder needs: proto/pday.js (the screen; uses only HUD.core, HUD.draw, HUD.clock), proto/pday.css (append under "the project day: later additions" in page.css), proto/data.js (the shape of the data it reads). proto/app.js is prototype only: states, the header, the cover's entry stand-in, motion. Open proto/index.html?s=STATE (add &theme=dark). Pictures in final/, named STATE-WIDTH[-dark][-full].png at device scale 2. Why: WHY.md. What failed and was corrected: JUDGED.md.

## The idea

One clock, from the first start of the day to now. Now is a vertical line two thirds across; right of it is not the future but the place where you act.

- **Running work** is a strand per session, in its person's colour, as thick as the agent was busy (2.6 to 14 px from its turns), round where it started and flat where it meets now.
- **What waits for you** stops the strand at now against a black wall (4 px, ink). The wall runs down the whole of the words that ask, which stand right after it on the strand's own line: the black rule of .tm-wait is the wall. Black is used for nothing else.
- **A live session with guests** is a braid: whoever drives is thick on the strand's line, the others lie 16 px under it, thin, from a small ring where they joined; the strands cross with an S where driving changed hands.
- **A held message** is a hair in the writer's colour that leaves their strand when it was written and rides 11 px above the strand it was written to, held, until the wall. Passed on: it bends into the strand at now and ends in a dot in your colour. Refused: it ends in a cut.
- **A stitch** (one file changed in two sessions close in time): a 1.5 px grey curve with knots, the path in mono beside it (folder mid, name ink), once. Pressed: the curve goes ink and what is known is written under the later session's words.
- **A given message**: a thread in the writer's colour ending in a dot where it was given.
- **Away**: the strand ends in an open ring when the computer was last seen, then a grey hair to now.
- **New session**: an open ring at now in your colour, its words after it. Choosing a folder draws the folders' hairs, level with their names, with the sessions that ran in each; the chosen hair bends up into the ring.
- **Ended today**: under the running rows, on the same clock, small strands (1.3 to 5.5 px) packed into lanes, each name after its end (or before its start near now). Their act line: "11 sessions ended today, 11 hours 41 of agents' work. Most changed: csv.rs. What today came to" (a link to the cover's day).
- **Before today**: the cover's entry (design/cover, its `before()`): one sentence with Last week and Yesterday, the mini loom of the last eight days with day buttons, The week before. The stand-in in app.js draws it from the same sums; use the cover's code.

## Order and weight

Read in ten seconds, top down: the day line ("Today" is a pick: Today, Yesterday, This week, Last week, the last two open the cover), the sentence (ink: what waits, who is with you, what collides; grey: who is away, how much ended), then the rows.

Rows are ordered once, when the page opens, and do not move by themselves: an approval (it runs out), a question, a held message, your live sessions, others' sessions, sessions whose computer is away; then New session; then Ended today; then Before today. When a wait is answered its row keeps its place; the row's words say what you did.

One filled button, "the next thing to press": the first wait's main action (Open the window for the approval), Send while writing, Start it only when nothing runs and nothing waits. Every other main action is outlined; second choices are links (Refuse, Let Claude decide, Keep it waiting, Not now, Cancel).

## Measures (wide, content 1000 px and more)

AW (act column) = clamp(360, 0.3 x width, 440); nowX = width - AW - 26; words at nowX + 26. Row: name line 24 px (name 19/600, then "bob's, since 12:40" 15 mid); the strand stands on the name line's middle. Row gap 28. Ended lanes 24 px. Lede clamp(24px, 2.35vw, 34px). Clock: K.make(0, nowX, {now, hist:0, t0}), t0 = the hour before the first start less 10 minutes, at least two hours before now; K.axis with startText.

## Narrow (under 1000 px) and 400

Like x-team-400: the sentence, then every wait as a .tm-wait block headed by its session's name and the end of its strand with its wall (a 34 px stub), then the drawing on one clock across the full width: names (15/600 plus who) above their strands, placed where no line runs; walls and stops at now; the braid; stitches named where they fit beside them. Pressing a name opens that session's words under its strand, in place (aria-expanded), and lines that would pass through the words step aside while they are open. New session and Ended today follow; then Before today. At 400 every target is 44 px; ended lanes are 44 px apart.

## States (all in final/, at 1440, 1440 dark, 720, 400)

busy; focus (hover follows one session, the rest step back to .22); approve-code (window code K7QM); approve-done; refusing (note, Refuse it filled, Keep it waiting); refused; late (nobody answered by 14:25); answer (typing); answered; decide (let Claude decide); held-read; held-passed; held-refused; write; write-sent; write-held (eli holds what teammates write); stitch (opened); new-folders; new-code (Q5NA); new-started (a new strand grows from now); calm (nothing waits); ends (faster-ci folds into Ended today); joined (eli's lane draws in); open (narrow: words in place); nowindow (the computer cannot open the window: says so); quiet; one; none; fresh (a project where nothing has run yet); store (storefront); crowd (29 sessions); long (59-character name, long intent). Full pages: busy-*-full, crowd-1440-full, long-400-full, open-400-full. Motion: motion-{yes,passed,ends,joined,started}-{0,120,300,900}.png.

## Motion

Only when something changed, once: what moved goes from where it was (FLIP, 340 ms, cubic-bezier(.2,.7,.2,1)); what is new fades in (260 ms); a hair that is passed on draws in (D.drawIn); a joined guest's ring scales in (500 ms); a started session grows from now (600 ms). Nothing moves while idle. prefers-reduced-motion: none of it. The scroll position is kept across a redraw.

## Keyboard and screen readers

Everything is a button or a field in reading order: per row, the name (opens the session), the wait's words and actions, then write/join. Escape closes what is open (write, refusing, window code, folders, an opened row) and returns focus to what opened it. Ctrl or Cmd + Enter sends. The svg is aria-hidden; every fact it shows is also in words: the sentence, the row's words, aria-labels on ended names ("ledger-export, bob, Codex, 07:52 to 09:50. Open it") and on stitch names ("ci.yml: changed in deploy-fix at 13:31 and in faster-ci at 13:48. Open"). Results are said in #tell (role=status).

## Data it needs (beyond /api/view)

Per session: turns as [start, minutes, intensity 0..1]; drivers [[time, person]] and guests [[person, joined]] for live sessions; away (last seen) when the computer is offline. Per wait: kind (approval, question, held), at, deadline for approvals, command, text, from-session and by for held messages. overlaps {file, a, b, ta, tb}; messages {from, to, at, done}. Project: folders with their session counts (start a session), people, repos. Before today: the cover's sums.

## Alternatives that differ in idea

1. **A column of what waits at the right of the drawing** (the first version, and the real page's right panel). Rejected: it is a form beside a picture; the eye has to join a card to a strand with a leader line, and writing to a session opens a third place.
2. **What waits first, as blocks above the drawing, at every width** (the narrow layout used at 1440 too). Rejected at wide: it repeats each session's name twice and leaves the drawing below the fold on a busy day; kept at narrow, where there is no room to the right of now.
3. **A river of bundles per repository** (sessions grouped by repo, stitches inside a bundle). Rejected: repositories are not what people ask about ("who is on what"), and three bundles hid the braid and made the collisions inside a bundle invisible.

The kept idea wins because the wall makes the most important thing on the page also the place where its strand ends: the eye that follows a strand to now finds the question there, and nothing else needs a place of its own.

## Open

- At 1440x900 on the busy day three of five running rows are above the fold; the other two are named in the sentence.
- The folder hair for a folder with many sessions reads as texture; the page may want only your sessions there.
- The cover's entry is a stand-in here; the cover's final pictures were being redone when this was made.
