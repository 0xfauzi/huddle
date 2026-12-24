# The first version, judged

Judged on its pictures in the first `final/` (moved to `work/first/final/`), at 1440, 720 and 400, light and dark,
beside the approved pictures at the same width (sheets in `work/judge/`: `s1-week.png` beside 11-project-people,
`s2-week400.png` beside x-team-400, `s3-dark.png` beside the dark Team), and zoomed to 200% (`work/judge/z1.png`). The
lead's own note on it (VERDICT.md) agreed with the ambition and named three faults; all three are in the list below.

The stranger test fails at once: set beside 11-project-people, the approved drawing has weight and rhythm (full
strands, a braid where two people work in one session, labels that sit before the strand); the first version is a
staircase of headings with short broken worms under each, and a column of the same facts on the right.

## The twelve points

1. **Stack of headings and sentences: FAILS.** Every track is the same four parts: a heading, a task sentence, a row of
   short strands, a status sentence ("bob 10 h 30. Ended Tuesday."). Eight times down the page. The shape of the week (who
   went from what to what, who handed over to whom) is not drawn: a person's work is cut into separate pieces on separate
   tracks, so bob's week (rate-limits, then driving in retry-timeouts, then ledger-export) is three unrelated orange
   fragments. The page's own rule, one strand per person, is broken.
2. **A feature in a new panel: PARTLY.** The people column is a second, separate drawing (a strip per person) of the same
   sittings already drawn on the tracks. "What changed most" is a separate block of ticks with no tie to the collisions
   drawn above it.
3. **Rows that look alike with a status word each: FAILS.** "Ended Tuesday.", "Ended Wednesday.", "Ended Thursday.",
   "Ended Friday." four times; hours given on each track AND in the people column AND (for the largest) in the sentence.
4. **Browser defaults: passes.** The page's picks and links are used.
5. **Empty space with nothing to say: FAILS.** At 1440 Saturday and Sunday are 270 px of empty columns; the area right of
   the tracks and left of the people column is empty from Thursday down; the right half beside the four-line sentence is
   empty under the black block. The quiet, none and notkept states are a sentence and a thin line on an empty page.
6. **Different weight, same treatment: FAILS.** The 40-minute charge-states track has the same heading size and the same
   space as the 33-hour retry-timeouts. Five kinds of mark (strand, stitch, thread, flag, hair) are all drawn at hairline
   weight, and the key needs five sentences to tell them apart (the lead: "too many kinds of mark").
7. **Same fact twice: FAILS.** Hours per person in the track ledgers, again in the people column; "config.rs 29 minutes
   apart" in the sentence and "src/config.rs" in the drawing and again in the files block; the question in the black block
   and as a thread. Raw times ("Ended 17:02") where a person said what it came to.
8. **States: passes on paper** (none, notkept, partial, twenty, solo, cut, older, loading are all there), but the ones without
   work are an empty page with one line: they say "nothing" without showing what is known around it.
9. **Alignment and joints: FAILS.** Zoomed (`z1.png`): threads and stitches are cut to stumps where they pass behind a title
   ("retry-timeouts" cuts the config.rs stitch; the faster-ci thread stops above "ledger-export"); flags are cut in half by
   the strand halo; ribbon edges are jagged at week scale (sampled bumps read as scribble, not as a strand); a guest's
   strand floats as a separate bar under the host instead of running with it; each track's heading starts at a new x.
10. **Narrow width: FAILS.** At 400 the week is the 1440 drawing squeezed: seven 45 px day columns with dashes 6 px long,
   the headings wrap to two lines above each, the people column moves under everything and says the hours again.
11. **Dark: passes** for colour and weight (the page's own palette), but the hairline marks vanish against the dark.
12. **Motion: passes in part.** The left-to-right reveal on first sight means nothing (time does not "arrive" in a week
   that is over); the zoom from a week cell into a day is right.

## Is the idea a form in disguise?

Half. Tracks for pieces of work are the right thing to name (the screen's question is "what did the time go into"),
but drawing each track as its own block, with its people as separate pieces, is a list of blocks. The better idea keeps
the pieces of work as the rows and gives back each person their one strand: **the week as a loom**. Pieces of work are
lanes, labelled once at the left as on the project day; each person is one continuous strand that moves from lane to lane
as their work moved, thick where their agents were busy, a hair where they were not, crossing over at night. Who carried
what, who handed over, who worked together (strands side by side, braided where they shared a live session) and where
they collided are all one picture. Questions and approvals become one mark, a line from who asked to who answered, as the
record of approvals already draws them. The people column becomes the place each strand ends, as the project panel's
people bundle ends. This rework is that idea (see DESIGN.md, "Why this one").

## The rework (the loom), judged on the same twelve points

The sheets are in `final/cover-sheet-*.png`, beside 11-project-people, 12-guest-arrives, 08-person, x-team-400,
x-team-dark, q-after-record, x-team-of-20 and 09-this-computer. The 200% looks are in `final/zoom-200-*.png`. The
measurements are in `work/m-*.txt` (28 states × 1440, 720 and 400 × light and dark), and the keyboard run in
`work/keys-result.txt`.

1. **One question, answered in the first second: passes.** The lede says where the week went, in ink. Under it,
   the lanes show the same thing, largest first.
2. **One strand per person, the same colour everywhere: passes.** Each person is a single strand from the first
   lane to their name. Guests run beside their host, and nobody is cut into pieces.
3. **Black only for what waits for you: passes.** The black block with Answer carol and the black bar on the mark
   are both the one question to you. Nothing else is black.
4. **One filled button: passes.** In the opened question, the second button is outlined.
5. **No cards, no lists of statuses: passes.** The opened detail is a left rule with words, in the lanes' column.
6. **Marks: passes.** Only two kinds of mark are on the strands (a stitch, and something asked), and the key says
   only what is on screen.
7. **Nothing cut: passes.** No title sits on the drawing, and no detail covers it (at 1100 and up it opens in the
   lanes' column; under 1100 it opens under the last lane). Ask lines go through to their end mark.
8. **States without work: passes.** Nobody worked, a quiet day, a week not kept, a week partly kept, the event cut,
   loading and an older Huddle each draw their own picture and give a way on.
9. **Edges and joints at 200%: passes.** Labels are placed clear of strands and targets, measured by hit-testing
   every line of text against the painted svg (0 found). Hour and day labels are thinned so that none touch.
10. **Narrow: passes.** At 400 the drawing keeps the same idea: names only, the people's hours as a sentence, day
    letters, and 44px targets.
11. **Dark: passes**, with the page's own palette. Dimmed names go to `--mid`, so the text stays at 4.5:1.
12. **Motion: passes.**
    * Nothing moves on first sight or while idle.
    * A step slides from its side, and a day widens out of its cell.
    * Following draws the person's path in.
    * The room for an opened detail grows with the loom drawn again at each frame, so the strands stay whole.
    * With reduced motion, nothing moves.

Is the idea a form in disguise? No. Nothing on the screen is a field to read across. Each mark stands where the
thing happened, and the order of a person's work is the shape of their strand.
