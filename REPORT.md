# Lane project: the project page, places, a new session. Report, round 2

Branch `claude/last-project`, head 087a65e (p10-together merged; nothing new on it since). Round 1 was fc93831 (merged by the lead).
Round 2 files: `src/web/page.js`, `day.js`, `draw.js`, `page.css` (section "last-project"), `src/daemon/web/computer.rs`, and
`#[derive(Clone)]` on `setup::Found` and `setup::AgentChecks`.
Checks: `cargo test web::` 45 passed; `cargo clippy --all-targets` no warnings; `cargo fmt` applied; `pagelint`: fine; `node --check` on the three scripts.

How I saw it:
- Two people: lab alice and bob on the round-2 build. Both sessions were started from the page. A third session was told only by Claude Code
  hooks and then hosted with `huddle host`. bob writes to alice's agent from his terminal, and the message is held.
- Places: `tests/e2e/places.py --keep` with `HUDDLE_PAGE_FILES` pointing at my worktree. That is five people, 1,200 files, 17 sessions today
  and 2,259 edits. Opened in my own Chromium as alice.
- The drawings: giant-projects/proto (worlds "two" and "five", plus "twenty" for the fold), taken at the same widths.

## Sheets (drawing left, program right)
Two people: `project-sheet-day-1440-light`, `-1440-dark`, `-720-light`, `-720-dark`, `project-sheet-day-bob-1440-light`,
`project-sheet-newsession-path-1440`.
Places: `places-sheet-day-1440-light`, `-1440-dark`, `-720-light`, `places-sheet-find-1440-light`, `places-sheet-folder-1440-light`,
`-1440-dark`, `-720-light`.

## Fixed in round 2 (the lead's list)
- **2a. The held message's line.** A message written from a terminal started with a dot in the air under bob's strand. It now starts on
  the strand of the writer's session that ran at that moment. A held or open line came in level into a thick band, so its visible end
  stopped about 15 px left of its bar. It now comes down onto its own mark, the bar or the ring, as a given one already did (draw.js
  `thread`, level form). Seen in the alice and bob 1440 sheets.
- **2b.** "Live now / hosted since 23:04. Open it" now reads "Live since 23:13. Open it" on one line.
- **2c. The ring at a live band's end.** In the drawings that ring with its dot is the landing mark of a message that is still open (the
  sender's colour inside it), not a mark for live. The program draws the same: an open message ends on a ring. A message held for you ends
  on the black bar (THEME 2: black bar = waits for you). So no separate ring at now was added. A live band with no message has no ring in
  the drawings either (five world, storage-server-3 without its thread).
- **3. People line.** With one teammate it reads "bob  acme/web  Write to bob", as drawn. There is no "Write" beside each name any more,
  as in both drawings; the name opens that person's panel. With several teammates it reads "bob carol dana eli  acme/web  Write to the
  sessions".
- **3. Zoom words.** They stay in the right column at 1440. At 720 they stand at the right end of the people line, not on a row of their
  own. With five people they wrap to a second line of the people line.
- **3. Path field.** After Check it the field says the folder from `~` (`~/code/other-long-folder-name-here`). The field stays on one
  line and scrolls. A path inside a sentence breaks only after a slash, never at a hyphen; seen with a missing folder and with a found one.
- **3 / item 8. Ask to join an unnamed hosted session.** A hosted session no longer reads "alice in Claude Code" on a teammate's day: it
  says "alice hosts it", which is what the row is about. "Ask to join" no longer needs a session name once the session is hosted. In this
  run bob's daemon listed alice's hook-only session as not hosted (`hosted:false`), so bob still saw "alice in Claude Code" and no Ask to
  join. My change is right only once hosted reaches bob; **untested** with a hosted state that reached him.
- **4. `/api/agents` keeps its answer for 10 s.** Changes made from the page (connect, disconnect, take off) forget it.
  - Measured on a fresh lab, first open of the page: largest paint at **436 ms**, with `/api/agents` taking 164 ms cold.
  - Warm reloads: **180 to 184 ms**. Round 1 was 316 to 380 ms, and before round 1 it was 464 to 576 ms.
  - This is with the stand-in agents. The real Claude Code's detection can be slower: not measured here.

## Places on the real program, against the drawing
**Day by folder (five people), 1440 light and dark.**
- What matches the drawing: the header, the clock at 06:00–23:14, and the near session (bob's ledger-rules) above my own with its
  grey same-file stitch "cache.py and 1 more changed in both". The right column says "bob in ledger-rules / Also changing cache.py and
  settings.py, as your ledger-limits does / Ask to join". After that come the New session row and Before today.
- **Differs:** the 15 sessions that are not near are folded into "15 more sessions today". That block is a five-line paragraph with two
  mono file names and "37 more pairs", above a row of short coloured dashes. In the drawing's twenty world the fold is not this heavy a
  paragraph. Not changed: it is the fold's own design (parts.js) and needs a designer's pass, not a quick edit.

**Find ("ledger" against "storage").**
- Matches: the field in the header, then the Folders column, the result columns, and the line on what was searched.
- **Differs:** with no file results the Sessions column takes the middle place, where the drawing has three columns.

**A folder's own page (services/ledger), 1440 light and dark.**
- Laid out as the drawing: the title, the path line with "Up to services/", "Open here now: you (...) and bob (...)", Today with its
  clock, the rows with Open and Ask to join, and Before today. The right column has "Who knows it", the CODEOWNERS line and "Start a
  session here".
- **Differs:**
  - The two sessions started at the first minute of the clock, so their names stand above the strands instead of beside their starts. That is the rule, with this data.
  - The program adds "Folders in it" and "In the code".
  - At 720 "Back to the day" is a line of its own under the title. The drawing has none at 720. Left: it is the only way back on that width besides the Project tab.

## Still not matching (two people)
- With no history the half under Before today is blank. That is the lab's data.
- The empty day has no New session strand until "Start a session" is pressed. The drawing has no empty state to compare with.

## Not looked at
- Long names and 20 sessions on the day: not run (the places world has 17 sessions, 15 of them folded).
- The twenty world on the real program.
- The real Claude Code add-on (shared in place).
- Phone width.
- The theme check script and the contrast and target measurements.
- Places at 720 dark.
