# The first version, judged

I judged the first designer's 99 pictures (now in `first-version/final/`) against the twelve points of DESIGN-BAR.md. I put
them beside 09-this-computer, q-after-health-problems, q-after-more, x-relay-unset, x-this-computer-dark and
x-this-computer-400 at the same width, and looked at them at 200%. I also used the real page as alice for ten minutes,
with two real daemons. I broke it (bob's daemon stopped, Claude Code's hooks taken out of its settings) and shot it
(`look2/real-*.png`).

## What the real page does today (look2/)
- With Claude Code's hooks gone, the agent row says "Connect" again, as if it had never been connected. The fault shows
  only as a third black item under Health: "Claude Code: hooks / not in ~/.claude/settings.json / Connect it again
  here to finish". The agent line does not say WHERE the work stops.
- bob's laptop being shut gets the same black bar as the two real faults ("Bob/bob-mbp / not connected; last seen 4s
  ago"). Raw ids show: "Bob/bob-mbp", "Key fd637a103a", "Login service".
- Every check is 26 names on six lines of equal weight ("Daemon version", "UDP port", "Claude Code: MCP entry"). That is
  the list of statuses VERDICT.md failed.
- "Access you give lasts at most  hours" was read with an empty number while the page loaded.

## The first version: the idea
The cable is a good shape. Agents knot at Huddle, one strand goes out, and it opens into one fibre per teammate's
computer. In the broken states the eye goes to the one black cut, and that answers "where". I keep that part.

What hangs from it is a form in disguise. Under the line, four equal columns of 12 to 16 sentences, inputs and links
are always open, in every state, all well or not. The line is a header over a four-column settings page. The brief
asks for "one quiet line and nothing more" when all is well. Here, all well is 1500 px of settings. "Every check" swaps
the columns for 30 mono check lines under four hairs: the list of statuses again, laid out in columns.

## Point by point (the number is the bar's)
1. **Shape drawn as text.** The settings are drawn as nothing. "~/personal stays on this computer", "teammates see the
   last folder and the branch", "messages are held", "keeps 14 days" and "the relay is where they meet" each have a
   place on the way, but they are written as sentences in a column. The strand from Huddle to the network is 600 px of
   blue with no data, and two grey words float above it at no mark ("Huddle", "The network"). FAILS.
2. **New section where it belongs on the strand.** "Every check" is a second page in four columns. The relay's three
   ways open at the foot of column 3, under three sentences that have nothing to do with them (relay-change: "Test it"
   and "Cancel" sit below the fold). FAILS.
3. **Form with every option visible.** All settings stay open in every state: 5 inputs, 6 picks and 9 links before
   anything is pressed. In Every check, each row is a status word under a name. FAILS.
4. **Browser defaults.** None seen. Passes.
5. **Empty space, one small thing at the left.** The line is 110 px tall in a 1440 px wide screen, and its middle third
   is empty blue. In `well`, the lower half is a text wall. At 400 the line shrinks to a 12 px gutter at the left
   edge, and everything else is text. FAILS.
6. **One thing leads.** In `well`, about 40 texts share three weights, and nothing leads. In `many`, "Put them back" is
   filled, but the three break blocks are the same size, and so is the settings text under them. "Codex Sessions
   on 4 ..." is set in the same size as the settings. Weak.
7. **Cut text, raw ids, the same fact twice.** Every check shows raw doctor output: "acme (this machine:
   alice/alice-laptop, id 4f2a91c0e7); 5 other machine(s)", "huddle 0.1.0 on macos aarch64", "UDP port 41641 (random)",
   "1 folder(s)". dana is said twice: "dana away since 11:40" at the line end, then "dana is away since 11:40: that is
   dana's computer, not a fault here" in column 4. "Huddle 0.1.0" appears twice. FAILS.
8. **States.** Many are there (refused, no window, offline, twenty, undone). Missing: a long agent name or a long machine
   name; Codex unfinished together with a break; a computer that is offline AND needs the relay; what a found agent
   that is connecting looks like ON the line (gemini adds a third fibre only after "done"); a held message waiting. The
   "checking" motion greys the ink, and the pictures show it, but the words do not say what is being checked. Weak.
9. **Alignment by accident.** dana's grey hair crosses the relay's green and orange fibres (well, hooks, relay). In
   `twenty` the 15-person bundle crosses four grey hairs, and the away hairs cross the relay fibres. The "Huddle" label
   sits 30 px right of the knot, and "The network" sits at no mark. The cut on Claude Code's fibre is drawn at x = 375,
   an arbitrary point of the fibre. At 400 the Claude Code and Codex dots stack 6 px apart on the gutter. FAILS.
10. **Narrow as an afterthought.** At 400 the drawing becomes a left gutter, and every column is stacked between its
    stations. The page is 4600 px tall, the line is never seen whole, and the break in `hooks-400` is a 10 px dash at
    the top left. This is squeezed, not redrawn. FAILS.
11. **Dark as inversion.** Colours keep their person and their weight. Passes. The relay's grey ring reads weak in dark.
12. **Motion.** check and mend frames exist. Opening Every check, a saved setting, a relay change and a new agent
    have no motion on the line, although the line is what changed. Leave and Take Huddle off redraw the line greyed at
    once, with no change shown. Weak.

## Beside the approved pictures
- With 09-this-computer at 1440: the approved one has one drawing that fills the left 60% and a short right column
  of sentences. The first version has a thin drawing and a wall of four columns. A stranger would pick the approved one
  as the designer's.
- With q-after-health-problems: the approved one puts the fault ON the agent's thread (it stops at 11:02 with a black
  bar and goes on grey). The first version keeps that, which is right. The words are good too. But the block stands among
  12 other sentences.
- With x-this-computer-400: the approved one keeps the drawing whole at 400 and lets the strand drop down the right
  side into "alice-laptop". The first version loses the drawing.
- With q-after-more and x-relay-unset: the approved network drawing has every computer as its own fibre, direct or
  through the relay ring, with its name at the end. The first version folds bob's two computers into one dot
  ("bob 2 computers"), so it can no longer show that one of bob's computers goes through the relay and the other
  does not.

## What fails, in one list (to be fixed in the rework)
1. All well is not quiet: settings are always open, so the line is a header over a form.
2. Every check is a list of statuses in raw doctor words.
3. The strand between Huddle and the network carries no data. Its labels float at no mark.
4. One dot per person hides which of their computers goes which way.
5. Grey hairs of away people cross the relay fibres. The 20-person bundle crosses hairs.
6. 400 is squeezed: the drawing is lost, and the cut is 10 px.
7. The same facts are said twice (away, version). Raw ids are shown in checks.
8. The relay change opens at the foot of a column, below the fold, far from the relay ring.
9. Changes to settings and to agents do not show on the line, and they do not move.

# The rework, judged the same way (final/)

The idea stays the way with stations, but nothing hangs open under it. The settings became words at their places on the
line, and each opens under its place on a hair. Every check moved into the place it checks, in plain words, with
Huddle's own words one press away and the whole report one press away at the top. Two other ideas were drawn on the same
data (ideas/, WHY.md) and lost.

The nine fails, one by one:
1. All well (`well-1440`) is the line, the header and one line of words at the top right. Nothing else. Fixed.
2. The checks sit at the foot of the place they check, as a mark, a plain name and a plain answer: "Huddle's hooks in
   its settings: there". The raw words are behind `Huddle's own words` and in `Copy the report`. Fixed.
3. The strand carries its caption ("Teammates see the last folder and the branch") and the kept folders as stubs that end
   flat. Huddle's words sit under the knot, the relay's under the ring. Fixed.
4. Each computer is its own row. bob-mbp branches off before the ring and bob-studio after it, and the name "bob" is
   written once. Fixed.
5. Away computers are an open ring with a short hair that joins nothing. In `twenty` the reached computers fold into two
   grey rows, and only away or broken rows stay named. `twenty-open` fans 19 rows with no crossing. Fixed.
6. At 720 and 400 the line is redrawn as a rail, top to bottom, with the same order and the same marks. The cut is a
   bar across the rail, and its block comes right after it. Fixed (sheet-400).
7. dana is said once (the row), and the team place says what away means. The version is said once (Huddle place).
   Keys are written as the people see them (4F2A 91C0). Fixed.
8. The relay change opens under the relay's words, high on the page, with its three ways, Test it and Use it (code).
   Fixed (relay-change-1440).
9. Mends draw in on the line and the cut fades. Check again re-inks left to right. A saved setting crossfades its
   caption, and a new folder draws its stub. A connected agent draws its fibre in. Leave and Take Huddle off fade the
   line after the knot while the question is open. Fixed (motion frames).

Point by point on the final pictures: 1 drawn, passes; 2 each section opens at its place, passes; 3 nothing open until
pressed and one place at a time, passes; 4 passes; 5 the drawing fills the width and the empty space under it is the
band, passes; 6 one black block with the only filled button leads (many: one filled, two outlined), passes; 7 passes;
8 57 states, including long names, twenty, refused, no window together with a break, unfinished Codex, offline, and no
relay, passes; 9 measured by script (no strand through text, no text over text) and checked at 200% (zoom-*), passes; 10
rail, passes; 11 dark keeps person colours, and the relay ring reads at 4.5:1, passes; 12 passes.

Measured by work/measure.js on every state at 1440, 720 and 400, light and dark (work/measure.txt): no strand through
text, no text over text, no sideways scroll, contrast 4.5:1, targets 24 px (44 px at 400), at most one filled button,
and the main action above the fold at 1440x900.

What still reads weaker than the approved pictures: the 14 days of each agent are no longer on the screen at first sight.
They open with the agent (open-agent). The approved 09 showed them at once. I chose the place over the history, because
the brief asks where it breaks, and a break in time is still in the block's words ("since 11:02").
