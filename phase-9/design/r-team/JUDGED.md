# Team: what failed, against the 12 points of the bar

Two rounds of judging.
- **Round 1** is the first designer's version (v1). Its code is kept in `judge/v1-proto/` and its pictures in `judge/v1-final/`.
- **Round 2** is my rework, which is now in `proto/` and `final/`.

Every picture was looked at in three ways:
- beside the approved picture at the same width, using the sheets `judge/v1-*.png` and `final/r-team-sheet-team*.png`;
- at 200%, using `zoom/`;
- by `measure.js`, at 1440, 720 and 400, in light and dark.

The approved pictures are 07-team, 08-person, 12-guest-arrives, x-team-400, x-team-720, x-team-of-20, x-team-of-20-400, x-team-dark, x-team-first-day, x-team-two, x-team-joined, x-team-panel-away and x-team-panel-new-computer.

## Round 1: v1, which failed

### five-1440 (`judge/v1-five.png`, beside 07-team)
- **Point 1 (a shape, not a stack): passes.**
- **Point 9 (alignment, crossings, kinks): fails.**
  - The rope is a flat slab of even height, so it reads as a progress bar. The driver's colour change is the only rhythm in it, and next to 07's braid it has no weight.
  - After now, the fan to the names is steep. carol drops about 175px in 62px, close to a kink.
  - At 10:00, four marks fight in one place: the held bar, carol's join ring, bob's ring and dana's message line.
  - eli's message line runs past the "bob 13:25" handover label with no gap.
- **Point 5 (empty space): fails.** When bob and carol move into the rope, the rows they leave stay empty. Holes are left between You and eli.
- **Point 7 (nothing said twice): fails.** The legend is three lines that explain the drawing. Half of it repeats what the rope already shows.

### twenty-1440 and fifty-1440 (`judge/v1-twenty.png`, beside x-team-of-20)
- **Point 11 (each person keeps their colour): fails, and in light too.**
  - The palette has 8 colours. eli, dana, hiro and lena all came out olive.
  - grace came out in your blue. In checkout-tax, grace's and farid's strands could not be told apart.
- **Point 9 (crossings): fails.** Message and file lines from people working alone run across 6 to 12 unrelated rows to reach a rope. Each one crosses strands and labels.
- **Point 3 (rows that look alike with a status word each): fails at 50.**
  - 14 rows read "alone since …".
  - 6 rows read "here, X ended …".
  - The rows are the same height and the same word: a list of statuses.
- **Point 7 (nothing said twice): fails.** search-index and sso-login each appear twice as labels, with no sign that they are one project.

### two-new-1440 (`judge/v1-first.png`, beside x-team-first-day)
- **Point 2 (no new panel; the feature goes on the strand): fails.** A block of explanation sits between the two strands: "Nothing joins your strands yet. Share a project with bob, and …". It has a filled button floating in the drawing. It is the onboarding form again, moved into the picture.
- **Point 9 (no broken dashes): fails.** The "Whoever you invite" hair was dotted.
- **Point 5 (empty space): fails.**
  - The clock ran from yesterday 17:00 through the night, so 21 hours of empty night take half the width.
  - The lower 40% of the screen is empty.

### two-deep-1440 (beside x-team-two and 12-guest-arrives)
- **Point 5 (empty space): fails.** The lower half of 1440x900 is empty. The brief asks for who drove when, yet the drawing shows only eight colour changes and none of what each driver asked for.
- **Point 9 (kinks): fails.** At now, a big blue wedge forms where the fan meets the rope.

### five-400 and twenty-400 (`judge/v1-400.png`, beside x-team-400)
- **Point 10 (400 redrawn for 400): partly fails.** The fans after now are near vertical, and the rope label sits on its fan.

### five-open-person-bob-1440 (`judge/v1-person.png`, beside 08-person)
- **Point 7 (names whole): fails.** "bob-mbp" breaks at its hyphen ("bob-" / "mbp").
- **Point 9: fails.** The rights line wraps and leaves "them" alone on a line.

### Dark (`judge/v1-dark.png`, beside x-team-dark)
- **Point 11 (dark keeps colour and weight): passes for colour and weight.** The olive collisions are the same as in light.

### Its own open list, confirmed
- Sessions with no name show as "Claude Code kzgq".
- Find a person does not dim the session labels.

## Round 2: my rework, judged the same way

### Round 2a: I drew it again, judged it again, and these still failed
- **two-new and alone, round 2a: fail on points 5 and 9.**
  - What I drew: hairs leaning into an open ring after now.
  - The "Make a project with bob" button covered You's second line.
  - The strands were bare hairlines across a clock of empty hours.
  - **Fixed in 2b:**
    - The clock is the team's own life: the first day from when the team began, each later day from 08:00, a line in each night, and no night drawn.
    - A newcomer's strand leaves the strand of the computer that let them in, at the moment they came, and is named "bob-xps, let in by alice-laptop". This is the approved join-done language.
    - The step is placed clear of both names' words, and the ring moves to the button's middle (`zoom/ring-step.png`, `zoom/let-in-hair.png`).
- **alone, round 2b: fails on point 5.** "14:18" to "14:20" was stretched across 900px.
  - **Fixed in 2c:** a team minutes old gets the day from 08:00, and its strand is a short stub at now, as in x-team-first-day.
- **two-new, round 2b: fails on point 9.** "Add bob to a project you have" wrapped and touched "bob".
  - **Fixed in 2c:** "Use one you have". It fits in the row, and its aria-label keeps the full words.
- **The person panel: fails on point 7.** "by bob-mbp" was empty in round 2a: the page already uses the class `.nw` for an absolutely placed marker, and my nowrap span used the same class. In 2b the span showed as a block.
  - **Fixed in 2c:** a new span, `span.tg-keep`, set inline (`zoom/panel-computer-name.png`).
- **fifty: fails on point 3.** Six rows still said "here".
  - **Fixed:**
    - In a team over 8 the word goes, and the aria-label keeps "here, deploy-checks ended 11:23".
    - Rows with nothing live take 0.5 of the pitch (0.6 at 20).
    - Rows of people working alone take 0.62 of the pitch.

### The final, point by point (`final/`)

1. **No stack of text where the thing has a shape: passes.**
   - Sessions are ropes, joins are strands rising in, and handovers are crossings.
   - With two people in one session, what each driver asked for hangs over the stretch they drove. Those are two tiers of asks in two-deep, as in 12-guest-arrives. They are not a list.
2. **No new panel when it belongs on the strand: passes.**
   - The first-day step sits where the two strands would meet.
   - The held message is a black bar on the rope.
   - The new computer is a black tick on bob's row.
3. **No rows that look alike with a status word each: passes.**
   - At 20 and 50, people alone carry only their name; the session label on their strand says the rest.
   - People with nothing today, and people away, are two sentences of names.
4. **No browser defaults: passes.** The page's own buttons, links, input and focus rings are used.
5. **No empty space from having nothing to say: passes, with one exception kept on purpose.**
   - two-deep fills the drawing with the asks.
   - The young-team clock draws no night.
   - In the five, the rows bob and carol left close up, because the braid is centred in their band.
   - The exception: alone at 1440 still has empty hours left of now. This matches the approved x-team-first-day, and nothing else is true to draw there.
6. **One thing leads, one filled button: passes.** Each screen has one filled button: "Read it", the first-day step, or "Copy the team link". The second wait is an outline button.
7. **No ellipsis, no raw ids, nothing said twice: passes.**
   - In a person's computer line, computer names never break.
   - "changed in both" replaces "changed by both".
   - The legend is still three lines (see Open).
8. **Every state covered: passes.**
   - The states: first day, second day, alone, deep, five, 20, 50, away a week, joined, drive, removed, passed, compared, held, person, invite, find, and no window.
   - Every state is measured at 1440, 720 and 400.
9. **Alignment, no label over a strand, no kinks: passes.**
   - The fan after now is 72px (48 narrow, 40 at 400), with no wedge.
   - Handover times sit under the bottom lane and skip any stretch that has an ask.
   - Message lines from people alone are short, because those people are ordered right under the rope they talk to.
   - measure.js found no text over a strand or over text.
10. **400 redrawn for 400: passes.**
    - The first-day step stands under the drawing.
    - The asks give way to the handover times.
    - Quiet names wrap with their commas.
11. **Dark keeps colour and weight: passes.**
    - The colour pass never puts a colour within two rows of itself.
    - Where order cannot part two people (farid beside hiro at 20), the later strand carries the page's second cue, a fine broken line along its middle (`zoom/pattern-cue.png`).
12. **Motion short, once, from where to where, none with reduced motion: passes.** The four strips are in `final/motion-*.png`.

**measure.js, final:**
- 57 light pictures and 24 dark pictures, at 1440, 720 and 400: 0 problems.
- The young states, measured again after the last fix: 9 light and 4 dark, with 0 problems.
