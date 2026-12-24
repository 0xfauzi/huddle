READY 22:49

# The first minutes: the Team page, drawn as it comes true

Read WHY.md first (three sentences). This file is for the builder. Everything in final/ is this version; the first
designer's version is kept apart in judge/first/ and is not to be built.

## The idea

From the first opening to the first session together, the start screen is the Team page's own drawing:

- Before there is a team (first, name, relay, starting; for the one who joins: paste, read, joining and every refusal)
  the approved composition stays: your strand comes in from the left with your name over it and forks at about 36% of the
  width into what can be chosen. The team's name, once typed, is where your strand goes; the relay ways branch from it;
  the computer a link names is a grey hair to an open ring (or to a cut when it refuses).
- From the moment the team exists the screen has the Team page's rows: one strand per person on a clock that runs from
  the first opening of Huddle on this computer to now (minute ticks, a pause over four minutes drawn as a fine gap), and
  the names stand right of now with one grey phrase. Each thing that comes true is drawn at its minute:
  - agents: thin hooks above your strand, named in the left gutter; they lean to the step's ring while found, settle
    into your strand at the minute they connect, end in an open ring short of it when one step is left (Codex), end in a
    cut when the window cannot open here. The names are switches (aria-pressed) to leave one out; left out is grey.
  - the link: a grey hair from your strand at now down to the ring; once copied, the hair leaves your strand at the
    minute of copying and ends in a grey open ring ("link copied 14:18"). A replaced link ends in a cut.
  - the friend: their strand leaves yours at the minute they joined (on their page: a fine line of their colour leaves
    alice's strand, "let in by alice-laptop"), with "bob-desktop directly, 7 ms" by it.
  - words compared, the project: stitches between the two strands at their minute (the Team page's .tm-file line with
    knots), labelled "words compared", "billing".
  - the session: the host's strand swells into the session (title and folder over it); when the friend joins, both lie
    in one rope centred between their rows, host thick on top, guest thin under with an open ring of their colour where
    they came in, fanning back to their names at now. This last picture is the Team page (07-team, r-team).
- The one next step is always the same mark: a black open ring after now, where the strands it is about would meet
  (above your strand for agents, below for the link, between the two rows for anything done together), with one
  sentence, one filled button and at most one link beside it in the name column. A step that waits on someone else
  draws a grey ring and has no filled button. At 720 and 400 the step stands under the headline with the Team page's
  black rule (.tm-wait), and the ring stays in the drawing.
- The headline says what is now true in black and what follows in grey (.tm-lede); the mark says the team and how many.

## Files

- proto/index.html, page.css, draw.js, clock.js (copied unchanged from src/web), core.js (stand-in for the page's core).
- proto/first.js: truth (what is true at each state), clock, layout, drawing, label placement, motion. Moves into the
  page as the start section's renderer; it uses only D (draw.js), K (clock.js: ribbon, sst) and core's h/sv/hm.
- proto/words.js: every headline, phrase and step (HUD.firstWords, firstPhrase, firstSub, firstStep, firstWhere,
  firstQuiet). Words are final.
- proto/first.css: to be appended to page.css (only page variables; light and dark from page.css).
- proto/data.js, boot.js, proto.css: prototype only (sample data, ?s=STATE&theme=dark&shot=1, arrow keys walk).
- tools/: shoot.js (all states x widths x themes), measure.js, sanity.js, zoom.js, motion.js (node + playwright).
- final/: <state>-<1440|720|400>[-dark].png, 360 pictures. proof/: sheets beside approved pictures, zoom, ideas,
  measure.txt. motion/: frames of nine changes, reduced motion, idle check.

## States (60)

For the one who starts (alice-laptop): first, name-empty, name, name-bad, relay, relay-here, relay-own,
relay-own-testing, relay-own-ok, relay-own-key, relay-own-bad, relay-none, working, restart, fail, started, agents-out,
agents-code, agents-cancelled, agents-limit, agents-nowin, agents-none, link, link-words, waiting, waiting-later,
link-new, arrived, compare, compare-code, compare-not, compared, project-name, project-code, project-made, session-code,
session-live, together, left, taken-out.

For the one who joins (bob-desktop): b-first, b-paste, b-not-link, b-read, b-words, b-joining, b-restart, b-taken,
b-old, b-used, b-unanswered, b-offline, b-other, b-joined, b-compare, b-compared, b-agents-code, b-added, b-session,
b-together.

How start.js's states map: name taken = b-taken (field offers bob-r), old link = b-old, used words = b-used, words no
one answered = b-unanswered, nobody online = b-offline (Try again; says when it was tried), no window here =
agents-nowin (the step moves on to the link; agents are connected from a computer with a screen), window three times in
ten minutes = agents-limit (button idle until 14:27, says so), Huddle starting again = restart / b-restart (the only
thing that moves while idle is the pulsing ring), did not come back = fail (Open Huddle from your applications).

## Motion

Elements carry data-k. On a change: what was there moves from its old place (paths by CSS d, circles by cx/cy, words by
transform; 0.6 s); new paths draw in along their direction (0.9 s after 0.45 s); new words fade in (0.5 s). Nothing moves
while idle (motion/ idle frames equal). prefers-reduced-motion: none of it; the pulse and spinner stop too.

## What the daemon must give the page

Times are what the drawing is made of. Needed, each as a timestamp:
- this computer's first opening of Huddle (first_opened_at);
- the team's start (team.since) and the computer that started it;
- per agent: found, connected_at, state (connected, one step left, left out, no window);
- the link: copied_at (or made_at), replaced_at; four words: made_at, expires;
- per member: joined_at and the computer that let them in, how they reach this computer (directly, relay, ms);
- compared_at per pair; project created_at and its members; session started_at, host, title, folder; joined_at per
  person in the session.
Most exist (DESIGN-P9 lists compared_at, last_seen, joined). first_opened_at, link copied_at and "let in by" are new.

## Measured

proof/measure.txt: 360 pictures, no text over a strand or text, no sideways scroll, contrast 4.5:1, targets 24 px (44 at
400), main action above 900 at 1440. Real page walked (proof/real-page-walk.log, PASS: no script error, no CSP report, no request to
another host); the prototype follows the page's CSP rules: no inline style attributes in markup, no handlers in HTML, no
outside request (styles set through the DOM, as draw.js does).

## Open questions

1. The clock starts at the first opening of Huddle on this computer: the daemon does not keep that time yet.
2. "let in by alice-laptop": the join record must keep which computer let the newcomer in.
3. Waiting two hours (waiting-later) compresses the pause into a fine gap; after a day the first minutes should give way
   to the Team page's days. Where that line is (end of the first session together, or the next day) is not decided.
4. At 400 the settled agent hooks are left out once a friend is in; the Team page at 400 should agree.
5. In one-row states at 1440x900 about a fifth of the screen stays white under the drawing, as in the approved
   q-after-start-done; a larger drawing would push the step below the fold at 720.
