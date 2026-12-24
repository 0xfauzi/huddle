# The first version, judged against the bar

Judged picture by picture at 1440, 720 and 400, light and dark, beside the approved pictures at the same width
(design3/full/final/12-guest-arrives, 11-project-people, 07-team, x-team-720, x-team-400, x-team-dark), and zoomed to 200%.
The pictures cited are kept in `judged/` (they are the first version, not the design). Everything listed here is
reworked in the second version (DESIGN.md, `final/`); the last section says how.

## The idea itself

The first version kept the right instinct from the approved pictures (a session is a strand, people braid into it, black is
what waits for you) but put it on a new grammar that the approved Session picture does not use, and the difference shows.

- **It invents a clock for the Session level.** 12-guest-arrives draws a session as columns of turns (who asked, when, the
  question, what came of it) above the braid, and the files each turn changed under it. The first version drew a time axis
  (13:00, "hosted 13:40", 14:00, 14:20, 15:05), with the turns hung over it as narrow captions, cut with an ellipsis
  ("refund: the...", "errors.toml, and loa..."). Beside 12 it reads as a second, poorer project day.
- **The braid does not braid.** The driver's thick ribbon slides once from your row down to bob's row and stays there; it
  never crosses back (halt-1440: after the take-back at 14:31 your strand is a hair while bob's row stays thick to the
  stop bar). In driving-1440 the hand-over is a thick diagonal stub that ends in mid-air at now. 12 and 07 swap lanes with
  an S on both strands, so who holds the wheel is always the thick one in the top lane.
- **What waits for you is a bracket, not a mark.** A black line leaves carol's row, runs past now, turns a square corner
  and drops down the left edge of a text block in the right column (waits-1440, halt-1440, leftover-1440). It is a
  connector drawn to link a list entry to a drawing; it carries no information of its own, ends square, and at 720 and 400
  it becomes a black hook over carol's row (waits-720, waits-400). In 07 a held message is a curve from the sender that
  lands on the strand it was for, with a black bar there, and the words wait at the top right: the first version did not
  use the grammar it had been given.
- **The people are a list of entries.** The right column is a stack of name, grey status phrase, a sentence, a link
  ("You host it, since 13:40 / Hosted while a Huddle page is open... Stop hosting / bob drives until 15:05 / Each prompt bob
  writes waits... / carol in it since 13:52"), each entry 78 px or more apart, so the drawing's rows are spread three
  times wider than 12's and the braid has no shape left.

So the answer to "is it a form in disguise" is: half. The strands are real, but every action lives in a column of
entries
beside them. The second version starts again from 12's grammar.

## The twelve points

| # | Point | What fails in the first version |
|---|---|---|
| 1 | Shape drawn, words label it | Turns are captions on a time axis instead of columns; the people are a list of status entries; the follow view is a transcript table (time, verb, path, output box) with the strand put underneath it as a separate band (follow-1440). |
| 2 | Not a new panel or section | The wait, the halt and the left-over process each become a block in the right column joined by a bracket (waits, halt, leftover). On the project day the wait is a block hanging off the strand at now with a second bracket (day-waits-1440). |
| 3 | No rows of alike things with a status word | The right column: "You host it, since 13:40", "bob drives until 15:05", "carol in it since 13:52", each with a paragraph. |
| 4 | No browser defaults | Passed. |
| 5 | No empty space from having nothing to say | offer-1440: the drawing is one strand and four file rows; the lower 40% of the screen and the right column under "Host it" are empty, although Huddle knows who could join (may_join) and could draw them. halt-1440 and leftover-1440 leave the lower third empty. |
| 6 | One thing leads; one filled button | Passed for buttons. But in waits-1440 the lede ("carol suggests something for Codex") and the block repeat each other, and the lede is the largest text on a Session page where 12 gives that place to the turn. |
| 7 | No ellipsis on what matters, no raw ids, no fact said twice | Prompts cut with "..." in waits, driving, halt, offer. "Still runs, process 48211": a raw id. "bob drives until 15:05" is said three times on one screen (lede, entry, axis label 15:05). |
| 8 | States | The guest's side of hosting is missing: a teammate who joined, suggests and sees it queued, copied in, dropped, or dropped by itself after 15 minutes (the daemon's receipts: queued, released, ignored, dropped). Missing too: a suggestion that drops by itself (QUEUE_TTL 15 min), the windows limit (3 in 10 minutes), a teammate who may drive but why not now (`may_drive.why`), a left-over Huddle cannot check (`checked: false`), "Leave it running" afterwards, a halt kept from before a restart, the host's computer offline for a guest or follower, a session that Codex itself ended, 8 waiting at once (MAX_WAITING_PROMPTS), long names. |
| 9 | Alignment | The ribbon kinks where it leaves your row (driving-1440, halt-1440); square black ends on the bracket; carol's join is a hook glyph with a tick ("o-.-/|") that reads as nothing; the file rows are rows of short dashes, which the page's rules forbid (dashes mean waiting); "hosted 13:40" sits in the hour axis as if it were an hour. |
| 10 | Narrow | waits-400: the drawing is the 1440 drawing squeezed; marks are 3 px; carol's black hook sits on the now line. follow-400-dark: output boxes run off the right edge (text cut at 400); earlier turns are hidden, not redrawn; the vertical follow line crosses the strand. |
| 11 | Dark | Colours hold; the pale band past now is close to the page in dark (bob's tint on #101113) and reads as a smear. |
| 12 | Motion | Frame strips exist; the copy motion moves a black line into a ribbon that does not exist at 1440 in that state, and the take-back motion has nothing to move back to because the ribbon never crossed. |

## Beside the approved pictures, zoomed

- waits-1440 beside 12-guest-arrives: 12's top third is the turns, big, readable; the first version's top third is a lede
  and an axis, and the turns are 15 px captions. A stranger picks the first version as not the designer's at once.
- day-waits-1440 beside 11-project-people: 11 ends a session with a black bar on the strand; the first version adds a
  bracket and a block standing in the drawing, to the right of now, where 11 has nothing.
- 200%: the black bracket's corner is a square join of two 2.5 px lines; the lease band ends in a 2 px coloured stick
  that does not line up with the band's top and bottom; carol's ring and dot overlap at 13:52 (two marks for one fact).

## What the second version does about it

One grammar, 12's: columns of turns over the braid, files under it, the next thing at the top right. A teammate's
suggestion is the approved held message (a curve from their lane that lands on the agent's strand, black bar while it
waits for you). The wheel is the top lane; lending it swaps lanes with an S and runs on past now as a band to the minute it
comes back. Halts and left-over processes are marks on the strand at their minute; their words are the approved black-rule
wait at the top right. People are named at the start of their lane and listed, level with where their lane is at now, in
the right column, as on 12. Lanes are 30 px apart, as in 12.

# The second version, judged the same way while it was made

Each failure below was found in a picture of the second version (at 1440, 720 or 400, light or dark, beside the approved
picture or at 200%) and fixed before the pictures in `final/` were taken. They are listed so the builder knows what to
watch for.

| Point | Found | Fixed |
|---|---|---|
| 9, 200% | Round strand ends bite into the strand: `K.ribbon` (clock.js) draws its round caps with sweep flag 1, so both caps curve inward (day view, every session's start). The page has the same bug wherever it asks for a round cap. | follow.js draws with sweep 0 (`RIB` in proto/s.js); DESIGN.md asks for the fix in clock.js. |
| 9, 200% | Where the wheel changes hands, the thick strand was cut into a driving and a not-driving piece, which leaves a white wedge inside the S. | One ribbon per person; whoever ever holds the wheel is drawn above, with the paper edge. |
| 9 | The halt's black bar sat on the S of the take-back (both at 14:31) and read as a mark on a crossing. | It sits at the end of the thick stretch, where the turn stood still. |
| 1, 9 | A dropped suggestion ended in a small grey cross-bar under the wheel: a glyph, read as "T". | A dropped or expired suggestion is the same curve in grey that reaches the strand with nothing on it; a copied one is in its sender's colour and ends in a dot; one that waits ends in the black bar. Colour against grey says taken or not. |
| 3, 9 | The roster in the right column followed the order of arrival while the lanes follow the wheel, so "You" sat level with bob's lane. Long rows ("bob drives until 15:05 Take the wheel back") wrapped and ran into the next. | Rows are ordered by where each lane is at now and pushed down by their real height. |
| 1, 9 | The vertical line in your colour where you joined crossed the current turn's question (guest-joined: 13:44 falls inside the 13:31 column). | It starts under the columns when it would cross words; over a column edge it runs from the top, as on 12. |
| 10 | 400: "14:20" over "15:05" at the band's end. | Under 84 px of band only "until 15:05" is written. |
| 10 | 400 and 720, day view: labels of the session lines ran over the now line and into the next session's lanes; the hosted session's guest lanes ran into the next label. | Labels stop 12 px short of now; at 400 each label sits above its strand, which takes the space it needs; the hosted session gets the room of its lanes. |
| 10 | 400: buttons 40 px high, links 19 to 21 px. | 44 px buttons and 24 px links in these views at 400 (the page's `.k` is 40 px everywhere; see DESIGN.md). |
| 8 | The guest's view had no "Before you joined, from alice's computer" rule and no line where you joined, both on 12. | Added. |
| 8 | A link to a computer that does not answer was drawn on the guest only; the host's lane went on as if seen. | Every lane but yours stops where nothing more came, then a grey hair to an open ring at now (guest-offline, follow-offline). |
| 7 | Sample text used a gendered pronoun for alice. | No gendered pronouns anywhere (checked with a search). |
| 3 | People who left after hosting stopped were drawn as open rings in the list (expected), as if they might come. | Grey dot: known, quiet. Open ring only for who may join and who is not reached. |
| 6 | Following: the earlier turns were bottom-aligned with a long current column, leaving a hole above them. | In the follow view the columns hang from the rule "Before you followed". |
| 2, 1 | The day view's strands were beads on every minute (bumps), a thing the approved 11 keeps for work, not for these sessions. | Plain strands as on 11; the black bar at the strand's end when something waits. |

The alternative "what waits as the next column" (`proto/index.html?s=waits&alt=next`) was drawn and rejected: see DESIGN.md.
