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
