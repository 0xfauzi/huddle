# The first minutes: judged

Every picture was judged against the twelve points of DESIGN-BAR.md, beside the approved picture of the same width
(proof/r-first-sheet-*.png), and at 200% (proof/r-first-zoom-200.png). Part 1 is the first designer's version, kept
untouched in judge/first/. Part 2 is what failed in my own rounds and how it was fixed. Part 3 is what the last round
measured. The builder should read only DESIGN.md and final/.

## 1. The first version (judge/first/final), what fails

Sheets: work done beside 07-team, 12-guest-arrives, q-after-start-done(-400), q-after-join-done-400, 02-start-relay.

- Bar 1 / 3 (form in disguise): the relay states are an option list with a paragraph each, a field and three outline
  buttons stacked in the right column, with an idle "Start acme" under them. It is the settings form the bar forbids,
  drawn next to a line.
- Bar 2: the friend's strand runs below yours as a separate thing and never becomes a row of the Team page; in "together"
  bob's strand runs under yours instead of the two lying in one rope (07-team, r-team). At the end the picture has to
  change into the Team page, which is the change the brief asked to avoid.
- Bar 5: in every state at 1440 the drawing is about 350 px tall and the lower 40% and the right third are empty; the
  step stands alone at the tip in empty space.
- Bar 7: "Relay: alice-laptop" in the header says what the screen already drew; "acme 14:17" dot says the team's name a
  third time.
- Bar 9: "one step left in Codex" floats mid-drawing touching no strand; the blue ring of bob's arrival sits on bob's
  orange strand; names stand before the strands in a gutter (their own open question 4), unlike the Team page where
  names stand after now.
- Bar 10: 400 is the 1440 picture squeezed: the drawing is a 250 px box at the right, "Claude Code" floats, the lower 40%
  is empty.
- Bar 12: their own report names the motion glitch when a strand retracts.
- Started: the grey agent hairs start at the far left with no time; the axis shows one minute; ticks at equal distances
  read as a schedule (VERDICT, "three times 21:04 at equal distances is not a time axis").

Kept from it: the idea that the first minutes are one drawing that grows on real minutes, and its words for most failures.

## 2. My rounds, what failed and what changed

Round 1 (work pictures at 1440):
- started: the drawing hung at the bottom of the screen with 400 px of white above it (bar 5). The free height was
  given to the top; now it goes mostly between the rows, and at most 72 px above them.
- together: the guest's strand dropped straight into the rope at the minute they joined, a kink (bar 9). It now keeps
  the let-in curve from your strand and gathers into the rope over 64 px; the host's lane widens over 64 px too.
- axis: "14:17" printed twice when the team began in the first opening's minute; ticks closer than 22 px are dropped.
- b-read: the computer named by the link was a hair through its own words (bar 9, label on a strand). The hair now runs
  under the name to its open ring.
- link: the full link ran out of the column; it is shortened in the middle to its start and end (the copy button copies
  all of it; the link is a code, not something a person reads).
- "Gemini CLI" left out was struck through, which read as an error. Left out is now grey, as quiet things are on the
  Team page.

Round 2 (400 and 720):
- b-first at 400: "Your name. Teammates see it." ran under "Start a team" (text over text). At 400 that line is not shown;
  the lede says it.
- arrived at 400: the agents' hooks settled right next to their names, the curve touching "Claude" (bar 9). Hooks never
  settle closer than 52 px (400) or 70 px (wide) to their names.
- arrived at 400: "bob-desktop directly, 7 ms" was cut by the drawing's bottom. The drawing keeps 46 px under the last
  row when a let-in label may sit there.
- targets at 400: the relay ways (30 px) and the project's picks (26 px) were under 44 px. Fixed (measured below).
- dark: the headline kept the browser's focus ring after a step (bar 4). The headline is focused for screen readers
  only; the ring is gone.

Round 3 (sheets beside the approved pictures, zoom):
- relay: beside 02-start-relay the ways hung from a straight grey bar, no fork. The ways now branch from the team name
  in curves, the chosen one in your colour (zoom: relay-own-key-1440).
- together at 400 (zoom): the settled hooks crossed bob's let-in curve and the stitches; three marks in 40 px. At 400
  the hooks are drawn only while they are the subject (until a friend arrives); after that the row says it.
- together at 400 (final look): the guest's strand dropped from the let-in curve straight back up into the rope, a V
  (bar 9). The gather now starts only after the let-in curve has landed, so it is a U, and it never starts closer than
  24 px to the minute they joined.
- the now line ran 200 px past the last row into empty space; it ends 16 px under the last row.

## 3. The last round, by bar point

1. A shape, not headings and buttons: every state is the strand drawing; the step is one sentence and one button beside a
   ring, or under the headline at 720/400 with the Team page's black rule. Relay is a fork, not a list.
2. On the strand: agents are hooks on your strand, the link is a hair to a ring, the friend is a strand leaving yours,
   words and project are stitches, the session is the rope. No panel.
3. No status rows: each row has one name and one grey phrase; nothing is a table; the relay offers three ways with one
   line each, and only the chosen one opens.
4. No browser-default controls: page.css fields, buttons, picks and the window code; focus ring of the headline removed.
5. Space: the rows spread to the height of the screen (up to a limit); the drawing runs from the first opening to now,
   so it fills the width at every step. Pre-team states keep the approved composition (strand at left, fork at 36%).
   Remaining: below the drawing at 1440x900 there is still 15-25% white in one-row states, as in q-after-start-done.
6. One filled button per screen at most; waits on someone else draw a grey ring and have no filled button.
7. Nothing said twice: the team's name once in the mark, once in the headline when it is the news; the link is shown
   shortened in the middle, never the whole code; no ids.
8. States: 60 states (36 alice, 24 bob), none, one, many agents, refused, offline, waiting, two hours later, replaced
   link, used words, name taken, another team, window refused, window limit, no window, starting again, did not come
   back, left, taken out.
9. Joints at 200%: every curve is the page's settle curve; no square ends at joins; labels are placed against the ink
   by script and dropped to a short form or left out if they do not fit.
10. 400 is drawn for 400: names short ("You 14:17"), step under the headline, hooks only while they matter.
11. Dark uses the page's own dark colours (page.css), not an inversion; strands keep their hue.
12. Motion: what stays moves (0.6 s), what is new draws in along its direction (0.9 s); idle frames equal; reduced motion
    shows the new state at once (motion/reduced-*).

Measured by tools/measure.js on 360 pictures (60 states, 1440x900, 720x900, 400x860, light and dark), result in
proof/measure.txt: no text over a strand or other text, no sideways scroll, contrast 4.5:1 or more, targets 24 px or
more (44 at 400), the main action above 900 at 1440. tools/sanity.js proves the strand check fires when a name is moved
onto a strand.
