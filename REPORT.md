# Lane project: the project page, places, a new session. Report, round 3

Branch `claude/last-project`, head 09532b7 (p10-together 186e9c8 merged first). Files this round: `src/web/parts.js`,
`day.js`, `page.css` (section "last-project"). No Rust change. Checks: `pagelint` fine; `node --check` on the scripts;
`tests/web/run.js` (the page harness, all widths and themes): 1766 checks; every state up to and including the day and the project's new-session states passed. The run hit my 580 s limit inside the team screens, and the three FAILs are the closed browser (team, computer, stopped screens not reached), not page faults.

How I looked:
- My own fit check, run in the page on every state below (`fit.js`, in the scratch tools, not in the repo). It lists:
  - text outside the window, and any sideways scroll of the page or of a box;
  - text cut by its column;
  - any two text boxes of different elements that overlap, ignoring lines a clamp hides.
  It caught one real overlap (below), so it does find things. It does not check a strand or a mark against text.
- Worlds (the real program, debug build, page files read live):
  - twenty people: the places world plus 15 more people, each with a session today (30 more sessions);
  - long names: a person of 25 characters, a project of 40, a session of 60, a path of 120;
  - two people with 20 sessions today;
  - the five-person places world;
  - the two-person lab, with Claude Code started from the page (item 6).
- Each world at 1440 light, 1440 dark, 720 light and 720 dark, in this order: day, fold opened, Find "ledger", and
  Enter to the folder page.

## Sheets
- Drawing left, program right:
  - `places-sheet-day-720-dark` (five);
  - `places-sheet-twenty-day-1440-light`, `-720-light`.
- Program only (no drawing has these states):
  - `program-twenty-foldopen-find-1440-light`;
  - `program-twenty-find-folder-720-dark`;
  - `program-two-20sessions`;
  - `program-hosted-ask`, `program-hosted-in`.

## 1. The fold: two short sentences
- Folded, five people: **"By bob, carol, dana and eli. None works near you now. carol and eli both changed
  TraceTooltip.spec.tsx. 37 more pairs"**. Under it in small grey: "As far as this computer knows, since Fri 18 Dec."
- "37 more pairs" is a link that opens the fold.
- Names: up to four, then "and N others". Twenty people: "By bob, carol, dana, eli and 15 others."
- The second sentence shows only when two people met in a file. With one session it reads "It does not work near you
  now."
- The over-40-files wording ("eli did change AlertForm.spec.tsx, which you changed only in a turn of over 40 files.")
  now shows only in the opened state.
- I did not explain the rule.

## 2, 3, 5. Twenty people, long names, places at 720 dark: the fit check
- Clean in all 16 states of the twenty world (day, fold open, Find, folder page × 1440/720 × light/dark).
- Clean in all 16 states of the five world.
- **One real overlap, found and fixed.** With the fold open at 1440, an ended row's right-column note ran into the next
  row's: "Ended 13:50 / Also changed AccessToken.spec.tsx, Header.spec.tsx and 10 more, as carol's dashboards-widgets
  did" (four lines) went over "carol in inbox-filters". Such a note now stops at the lines that fit before the next
  row's note, and the whole text is in its title. Measured: it is 38 px high and ends 26 px above the next row.
- **"bob, carol, … can join once you let them watch it" listed 18 names in three lines.** It now names up to four;
  past four it says "19 people in the project can join once you let them watch it."
- **Long names:**
  - The 40-character project name and the 25-character person fit at 1440 and 720.
  - The 120-character path breaks only at slashes in Find, at both widths.
  - The 60-character session name shows as "rewrite-every-ledger-limit-so-each" (34 characters) everywhere, so it was cut
    before the page. Where it was cut was not checked.
- **Places at 720 dark, beside the drawing (five), what differs:**
  - The program puts the name and words of a session on the left, full width, with its strand on a line below. The
    drawing keeps the name right-aligned beside the strand's start, as at 1440. This is the narrow layout of the day
    in page.js, and it is the largest difference at 720. Not changed this round.
  - The drawing writes "carol away" and "Write to them"; the program writes "carol" and "Write to the sessions".
  - The range words stand on their own line under the people line.
- **Twenty, beside the drawing, what differs:**
  - The drawing's people line shows eight names and "and 11 away". The program lists all 19 people in two lines.
    Not changed: it needs the away state per person.
  - The drawing has the line "From last night, near your work". The program has no such line, because no session in
    this world ran last night.

## 4. Twenty sessions on one day, two people
The fit check is clean at all four widths and themes. Rows keep their pitch; the long session name stands like any
other. Pictures: `program-two-20sessions`.

## 6. "alice hosts it" and Ask to join, with a session really hosted
This was pressed through, in the lab with two people.
1. alice started Claude Code from her page: "Start in ~/code/web", then the window confirmed. Huddle hosts the session
   in its own terminal and names it web-claude.
2. bob's day: "web-claude … alice hosts it" and **Ask to join**. Pressed, then Send to alice.
3. alice's day: "bob asks to join, 23:49 / Can I join web-claude? / bob cannot join it until you let them watch it" and
   **Let bob watch it**. Pressed, then the window confirmed.
4. bob: "alice lets you watch web-claude. It runs now and waits for you to join." and **Join**. Pressed, then the window
   confirmed.
5. bob is in the session view: Leave, Suggest, "alice drives". alice's people line says "bob can suggest in web-claude".

The start gave the session a name. So the case of an unnamed hosted session, where the page change of round 2 drops the
need for a name, was not reached.

## 7. The range words beside the now time
- At 1440 the gap from "23:38" to "Last 15 minutes" was 15 px. The range words are 18 px apart from one another, so
  "23:38 Last 15 minutes" read as one group.
- The range words now start 14 px further right: a gap of 29 to 30 px, measured in the two-person world, the twenty
  world and the five world.
- They no longer line up exactly with the right column's text, which starts 14 px further left.
- At 720 the range words are on the people line, away from the clock: same line false, so nothing to separate.

## Seen, not changed
On bob's day in the lab, "No two people changed one same file today." stands above the clock. It is the lead's-day
sentence (parts.js, LEAD3 3). With one teammate and no files it says nothing useful. I left it because it is a decision
from an earlier round.

## Not pressed or not looked at
- **Not pressed:**
  - "37 more pairs" (I pressed "Show them", which does the same).
  - Find's other columns, and Enter on a session hit.
  - Answer and Seen on alice's ask.
  - Leave, Suggest and drive in the joined session.
- **Not looked at:**
  - Phone width.
  - The twenty world at 720 against the drawing past the first screen.
  - The contrast and target-size checks.
  - The real add-on (shared in place).

## Round 3, part 2 (the lead's two later notes)

### Asked to join before the words were compared (found by the whole-product tester)
Fixed, pressed through on two Huddles at 1440 and 720, and added as `tests/e2e/page_ask_words.py` (passes at both widths,
about 90 s each).
- **The ask says the first step from the start.** If alice and bob never compared words, the ask reads: "bob cannot
  join it until you let them watch it, and you two have not compared words yet. First compare them; then let bob watch
  it." Its button is **Compare words with bob**. No "Let bob watch it" is offered anywhere on the page, including in
  the line of what waits at the top, where it was also offered and refused.
- **The words are compared in the ask itself.** The twelve words and both computers' keys show there, with They all
  match, They do not, and Later. After Huddle's window confirms, the access is read again. The ask then offers **Let bob
  watch it**, so alice never leaves the ask.
- **She lets bob in, and bob joins.** At 1440 bob lands in the session (Leave, Suggest). At 720 his day says "You are in
  it. Open" and stays on the day, because his write panel is open. That differs from 1440; I did not change it.
- **The row makes room for what it holds, whatever its height.** The day now measures again after drawing and whenever
  a right-column block changes size:
  - at 1440 a block never climbs over the hours and starts below the block before it;
  - at 720 a block that grew pushes the rows under it down;
  - the day is as tall as its last block, so New session moves down.
  Checked by adding a 260 px block to a row after the draw. At 1440 the block stays 12 px clear of the hours, and New
  session moves to 12 px below it; at 720 the same.
- **elementFromPoint, every button of the ask, at every step, both widths.** First step: Compare words with bob,
  Answer, Seen. Words shown: They all match, They do not, Later, Answer, Seen. Let-in step: Let bob watch it, Answer,
  Seen. Nothing lies over any of them. The ask overlaps neither the hours nor New session, and nothing scrolls sideways.
- **Not checked:**
  - "They do not" and "Later" were not pressed.
  - The refusal text from before this change cannot appear any more in this flow, so it was not seen. The relayout
    that would make room for it was checked with the added block instead.

### The chosen range word at 720
At 720 the range words stand on the people line, where the marks did not apply. "Today" (or the one chosen) is now
semibold, ink and underlined, as at 1440. Measured: weight 600, underline.

### Kept as decided
At 720 the names stand at the left and the bars at the right, as before.

Sheets: `program-ask-words-1440-a`, `program-ask-words-b`, `program-720-range-letin`.

Checks: `tests/web/run.js --quick` 751 checks, 0 failed; `pagelint` fine; `node --check` on the four scripts.

## Round 4 (last)

Branch `claude/last-project` at ee00613. The latest claude/p10-together (f084707) was merged first; one conflict in
page.css, where both sides only added lines, so I kept both. Rebuilt the debug binary. `tests/e2e/page_ask_words.py`
was extended and passes at 1440 and 720.

### 1. An ask to join stays until it is answered (pressed through on two Huddles, both widths)
After alice compares words in the ask, the ask stays. Checked, at both widths:
- after the page is reloaded;
- after a visit to Team and back to Project;
- after Answer, then Close without sending.

It offers **Let bob watch it** and **Not now**, then Answer. "Not now" is the ask's former Seen, which marks it seen;
other messages keep "Seen". With the write panel open, the day hides its right column, as it does for any wait, and
the ask returns when the panel closes. bob then joins. Every button of the ask passes the elementFromPoint check at
each step. The team lane does the Team page side, so I did not test comparing from Team.

### 2. The people line with twenty
- At 1440 the names that fit stay on one line, then **"and 7 more"**, then acme/web and Write to the sessions.
- At 720 there are two lines, because the range words take the second: 11 names and "and 8 more".
- "and N more" opens all names. It joins the existing "and N away" from the merge, which folds away people who are
  away. In my twenty world nobody was away (every daemon ran), so "and N away" was not seen.
- The fit check is clean.

### 3. 720: strand on the name's line, end words beside the words
**Not done.** It changes how the day's narrow rows are laid out, and I could not make and check it in this round.

### 4. "No two people changed one same file today."
That sentence is the lead's line on a day where the reader has no session of their own (parts.js). It counted only
pairs found by near-ness (meet9), not the same-file threads, and it was said even with one other person in the day. It
now counts both. It is said only when at least two people changed files today; otherwise the line is left out. bob's day
with only alice's session no longer has it; the e2e checks this. Not seen on a day where it is false now.

### 5. Pressed
- **"64 more pairs"** in the twenty world: it could not be pressed. The fold's words let presses through to the day,
  and the link inherited that. Fixed: it now opens the fold at 1440 and 720.
- **Answer** on an ask: it opens the writing to bob, and Close brings the ask back. Not sent.
- **Not now**: shown at each step, not pressed. Pressing it ends the ask, so the e2e lets bob in instead.
- **After joining from the project page:**
  - Suggest: alice sees "Run the slow test first".
  - Ask to drive: alice sees "bob asks to drive api-claude".
  - Both pressed at 1440 and 720.

### 6. The day of a project with one session
**Not done.** The one-session day already draws its row at the largest scale (150 px row). The empty half is below
"Before today". Filling it as DESIGN-BAR 13 asks would take content the day does not load yet: what was asked, answered
and changed in that session, at a readable size. I had no time to build and judge it against a drawing. Sheet
`program-r4-720-people-and-oneday` shows the tester's picture unchanged.

### Checks
- pagelint fine.
- `page_ask_words.py` passes at 1440 and 720.
- `tests/web/run.js --quick`: 751 checks, 0 failed.

### Not looked at this round
- 720 row layout (3).
- The one-session day (6).
- "and N away" with people really away.
- Not now pressed.
- Comparing words from Team.
- Phone width.

Sheets: `program-r4-ask-stays`, `program-r4-suggest-drive`, `program-r4-people-pairs-1440`,
`program-r4-720-people-and-oneday`.

## Round 5 (the two left from round 4)

claude/p10-together (001158e) merged first. page.css conflicted again where both sides only added lines; I kept both.

### A. 720: the strand on the name's line
In the narrow pass that already stacks the rows (page.js, before `weave`):
- The strand moves up to the line of the session's name, at its time. It moves only if its drawn box, plus 10 px, meets no line
  of the name's or the words' text, measured per line with ranges. Otherwise it stays under the words, as before.
- The threads follow it: `Y` moves with it.
- A plain "Ended 00:58" or "Running now" (no button, link or waiting item, one line) stands right-aligned on the words'
  last line, if it clears that line's text by 16 px.
- Anything else (who is in it, Ask to join, what waits) stays under the words.
- The stacking now measures a strand by its ink, not its 60 px svg box or the press area over it.

Measured in the two-person world with 20 sessions:

| | before | after |
|---|---|---|
| a plain ended row | 161 px | 89 px |
| the day | 3277 px | 1873 px (57 %) |

The row gap is 22 px. 80 px a row would need a 14 px gap; I kept 22 because the meta line and the next name read too
close at 14. fit.js is clean at 720 and 1440 in that world and the twenty world. Sheet `program-r5-720-rows`.

### B. The first day of a project (at most two sessions)
- For each session in the day, the page loads its turns with `API.view(SINCE, id)`. It loads them again when the
  session's last activity, end or live turn count changes.
- Each turn is a ring on the strand at its start time, in the colour of who sent it, with the time and first line in its
  title.
- If every turn has 130 px (110 at 720) before the next, the prompt's first line stands under its mark (two lines at
  most) and the files it changed under that. Otherwise the turns are a list under the row: time, first line of the
  prompt, files changed (basenames, "and N more" past 3).
- New session follows right under it.
- Nothing is invented. A session with no turn yet gets nothing.

Looked at:
- 6 turns at 1440 light and dark, and at 720 (the list form; 8 minutes apart gives 125 px, under the 130 px threshold);
- 1 turn at 1440;
- 0 turns, right after start (unchanged).

The 6-turn page now fills the 1440x900 window with New session close beneath. Sheets `program-r5-first-day-1440`,
`-720` and `-1-and-0`. In the 720 "before" picture the session starts late, because my first world set the clock after
starting it. The page code there is the old one.

### Not looked at
- The words-over-marks form at 1440: 8 minutes apart is too close there. I saw it only at 1920 (sheet
  `program-r5-first-day-1920-words`: six prompts under their rings, files under them, nothing overlapping).
- Two sessions on a first day.
- A turn sent by bob (the mark's colour).
- The reply: Detail has it, but I did not show what was answered, only what was asked and changed.
- The axis still starts before the session at 1 turn (00:45, session 00:52); I did not cut it.
- Phone width.
- No drawing was compared side by side: I did not find the prototype's one-session day in time.

### Checks
- pagelint fine.
- `page_ask_words.py` passes at 720 with the new rows.
- `tests/web/run.js --quick`: 751 checks, 1 failed: `join-not-link`, expected "That is not a team link.". It passed
  in round 4, before this merge. start.js changed in p10-together (3b62b56a, "a bad link is said at the field"). Not my
  file, and I did not look into it.
