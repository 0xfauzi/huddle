# Messages: what fails, judged against the twelve points of the bar

Sheets of the first version: `judge/v1-write-1440.png` (beside 11-project-people), `judge/v1-400.png` (beside x-team-400),
`judge/v1-zoom.png` (200%). The present page, run with page_story.py (live part, 29 of 29 checks), is in `look/now/`:
there a message is a thread in the sender's colour that curves down onto the session's end, with a black bar when it is
held for you. Every message picture has to keep that language.

## The first version (the fork), every state at 1440, 720, 400, light and dark

The idea is right in kind (one message, many ends, what happens at each before you send) and wrong in scale and in
what leads. Seen beside 11-project-people it reads as a list of six people with a status sentence each, and a hairline
hook at its left. The approved People drawing beside it is a confident drawing 200 px wide; the fork is 60 px wide and
its differences are 5 px marks. Point by point:

1. **Shape drawn, words label it: fails.** The shape of the question (how far it gets at each session) is drawn at 60 px:
   every branch is nearly the same length (stops at x 36 to 60). In the first second the eye reads six rows of text, not
   "three go through, three stop". The marks (a 4.6 px dot, a ring, a 22 px bar) carry the difference; the length does
   not.
2. **Belongs on the strand: half.** The panel is the approved place, but the day beside it already draws all six
   sessions; after sending, the day gets curves that start in mid air above each strand (w-sent: hooks at 14:20 with
   no start), not the page's own arriving thread. Before sending the day says nothing about who is chosen except dimming.
3. **Rows that look alike with a status word each: fails.** "Gets it now." three times, "Given at 14:21." three times,
   "Given to your retry-timeouts at 14:21." four times in h-passed. Six rows of name + sentence.
4. **Browser defaults: passes.** No select, checkbox or file input.
5. **Empty space from nothing to say: fails at 400 and in held.** h-panel at 1440: a 100 px empty gutter between the bar
   and the text. h-panel at 400: text starts at x 124 of 400. w-open 720: the panel's text starts 24 px right of the
   page's left edge for no reason.
6. **One thing leads: passes** (one filled button), but the drawing does not lead the panel; the text does.
7. **Same fact twice: fails.** Per-row status repeats (above). w-sent says "To everyone in payments-api: six sessions of
   five people." and the rows say it again. Session names are not cut (good).
8. **States: mostly there, some wrong.** Asking is a dotted branch (the approved design removed broken dashes: "no
   broken dashes anywhere"). An away computer is a dotted strand: same fault. No state for 20 sessions, none for a very
   long session name, none for "shown on bob's screen" failing ("bob-mbp has no desktop to show it on"), none for
   `waits` (a session not running), none for a choice that reaches nobody (`choices[i].why`).
9. **Alignment: fails in places.** Session stubs are 30 px pieces square at both ends (a strand that ends square without
   meaning). The trunk's top hook pokes left of the panel's text edge. At 400 the trunk sits 13 px left of the text
   column and the heading "Write" 48 px right of the page edge: three left edges in one column. w-sent 400: "To everyone
   in payments-api: six sessions" then a 22 px hole, then "of five people." (46 px line height meant for targets
   applied to a whole sentence).
10. **Narrow: fails.** At 400 the sticky Send row covers the last row ("Three more run outside payments-" is cut in
   half in w-open-400, eli's row in w-sent-400). The held panel at 400 keeps the 1440 gutter. Team at 400 squeezes.
11. **Dark: passes for colours**; the black held bar becomes the light ink, which is right. The dotted dana strand nearly
   vanishes in dark.
12. **Motion: partly.** Draw-in and staggered marks exist; taking a row out is specified but not drawn; the held bar
   "lifts" but the threads run 40 px. The w-sent day hooks draw in from nowhere.

Also: "Write to them" sits on its own line under the people line at 1440 where the line has room; the stand-in day
labels sit left of strands where the approved day right-aligns late sessions (stand-in only, but it is in every picture).

**Verdict: rework.** Keep: the panel as the place, the pick inside a sentence, one button that says how many, the
words of the daemon's outcomes, the held / shown waits. Change the idea's scale and grammar: the length of each line is
the answer (how far the message gets), words appear only for what does not go now, said once, and the day receives
the message in the page's own way.

## The rework (how far it goes), judged the same way

Sheets: `messages-sheet-write.png` (w-ready beside 11-project-people), `messages-sheet-held.png` (h-panel beside
x-team-held), `messages-sheet-sent.png` (w-sent beside 08-person), `messages-sheet-400.png` (beside x-team-400, light and
dark), `messages-sheet-zoom.png` (200%, beside the approved People drawing). Rounds of the panels: `judge/r2-*.png`,
`judge/r3-*.png`. Each fault found in a round is listed with what changed.

1. **Shape drawn, words label it: passes.** The length of your line is the answer, from 30 px (cut) to 165 px (through)
   at 360 wide; in one look the eye reads "four run through, one stops half way, one stops at a bar, one is cut".
   Labels sit over the joint, as the approved People drawing puts names next to strands.
2. **Belongs on the strand: passes.** Each row ends in that session's own strand (its ribbon, its colour, flat at now);
   after sending, the day receives the message the page's way: a thread from a start dot that curves onto each
   strand's end, with the same mark. Round 1 fault: the arrival ran along the now line in a hook; now one bend.
3. **Rows alike with a status word each: passes.** Rows that get it now carry no words; the summary says once "Three get
   it now."; words come only under lines that do not run through. h-passed says "Your agents have them since 14:21."
   once.
4. **Browser defaults: passes.**
5. **Empty space from nothing to say: passes.** Held rows start at the panel's edge; the label column is the joint.
   Round 2 fault: w-one listed "left out" after five names (words where the faint strand already says it): removed.
6. **One thing leads: passes.** The drawing leads the panel; one filled button names the count.
7. **Same fact twice: passes.** Round 2 faults: w-person showed four sessions as "left out" that are not bob's (now only
   bob's are listed, "Seven more you can reach. Show them"); a-answer said "To bob." above a row that said bob again
   (the To line is gone in answers); w-one-sent said "Also on bob's screen." above "Not on bob's screen: …" (the To line
   now claims the screen only when it was shown).
8. **States: passes.** Added: twenty sessions (dense rows), a long session name, a session not running (`waits`), a
   choice that reaches nobody (`choices[].why`), the screen failing, file limits, Huddle not answering, a refusal by a
   program. Asking is a grey hair, away is a hair with a ring: no broken dashes anywhere.
9. **Alignment: passes.** One left edge for the text column (22 inside the trunk) at every width; the trunk meets the
   underline with no corner (round 4: at 200% a corner showed under the underline, now straight); strands are ribbons
   with a round start and flat end. Round 1 fault: a page class (`.rt9`) took the rows out of the flow and drew the
   summary over the first label; every class is now prefixed so it cannot clash (`mw9 mh9 mr9 mt9`).
10. **Narrow: passes.** At 400 the panel is in the flow above the day, the action row is sticky and the measure skips
   nothing under it wrongly; every target is 44 by hit testing (round 3 fault: "Add files" and the picks were 37 and 30
   tall because hit areas overlapped; the sentence lines are now 44 tall with 24 above).
11. **Dark: passes.** The bar that waits for you turns to the light ink; holder bars keep the holder's colour; hairs and
   rings stay visible (contrast of every word at least 4.5:1, measured).
12. **Motion: passes.** Open: trunk then branches draw in 55 ms apart, marks pop after their line. Send: each line runs
   out to where it stops. Held: bars lift, lines run on. Taking a row out draws its line back. Nothing moves while
   idle; reduced motion shows the end state. Strips: `final/motion-*.png`.

The idea itself, checked against the other two (DESIGN.md, "Other ideas"): the fork failed on scale, the day alone
cannot hold twenty sessions, files or the Team view. How far it goes reads the same for one session and for twenty, and
the same drawing turned round is the held panel.

Measured: `tools/measure.js`, all 37 states at 1440, 720, 400, light and dark: 222 of 222 pass (`shots/measure.txt`).
Nothing fails.
