# Lane project: the project page, places, a new session. Report

Branch `claude/last-project` (head fc93831, p10-together merged in). Changes: `src/web/page.js`, `src/web/day.js`, `src/web/page.css`
(section "last-project"), and two tests that pressed the old words (`tests/e2e/page_back.py`, `tests/web/run.js`). No daemon code changed.

How I saw it: lab with alice and bob (debug build of 2df4805, page files live), project `web`, two sessions started from the page
("New session", Check it, Start in, Huddle's window), a third told only by Claude Code hooks (`huddle hook claude-code ...`, no add-on)
and then hosted with `huddle host`, bob writing to alice's agent (`huddle send alice/web-claude ... --from bob/terminal`, held).
Drawing: /home/user/designs/giant-projects/proto, world "two", taken at the same width (1440, 720; light, dark).
`cargo test web::`: 45 passed. node --check on page.js and day.js. `cargo clippy`/`fmt` not run: no Rust changed.
The kit has no `pagelint` (bin/ holds winlint only), so pagelint was not run.

## Sheets (drawing left, program right)
- `project-sheet-day-1440-light.png`, `-1440-dark`, `-720-light`, `-720-dark`: alice's day.
- `project-sheet-day-bob-1440-light.png`: bob's day.
- `project-sheet-newsession-checked-1440.png`: the folder list open, a folder outside the project checked.
- `project-before-scroll-fix-1440.png`: the header 10 px too high, before the fix.

## Fixed
1. **The day scrolled by 10 px.** `#proj` (min-height 100%) plus the people line's collapsed top margin made the day 10 px taller than the
   window, so any focus (pressing Start a session, Start it) moved header, people line and clock 10 px up (people line at 68 px, clock at
   106 px, against 78 and 116 in the drawing). `#proj{display:flow-root}`. Measured: scrollHeight = clientHeight = 844, `#who` top 66 px, as in the prototype.
2. **Held message: one pair of words.** The day said "Pass it on / Refuse", Team says "Give it to Claude Code / Not now". The day now says,
   as moment 7 draws it: "bob wrote to your Claude Code", the words, an outlined "Give it to Claude Code", "Answer bob" (opens the writing
   field to bob for that session, as on Team), "Not now", and "Claude Code gets it only if you give it." Before: "bob wrote to your agent. You hold
   what teammates write to your agents." over two lines. At 1440 the three answers fit one line in the 322 px column (measured); at 720 heading,
   words, answers and note each have their line.
3. **A row's accessible name had an empty part** ("web-claude, , Claude Code on your computer" when the session has no line). Now only the
   parts it has, joined by commas. Measured on the page: "web-claude, Claude Code on your computer".
4. **A session with no name of its own said "Claude Code" twice** (title "Claude Code", line under it "Claude Code on your computer").
   The line under it now says "On your computer". The title itself is unchanged (DECISIONS 37 chose the agent's name for it).
5. **A checked folder's sentence was said twice** (under the New session heading and under the field), and once corrected the heading said
   "bob can join" while the field said bob could not see it. With the list open the sentence stands only under the field; the heading says
   "Live from the start." for a folder outside the project.
6. **First open blank: measured.** On a warm reload in the lab the day's largest paint came at 464, 576, 500 ms. Cause: the page waits for
   `/api/agents` twice in a row before it draws (once in the boot's `API.state()`, again inside the first `load()`). `/api/agents` runs
   `setup::detect` and `agent_checks` on every call (src/daemon/web/computer.rs:343): 0.2 s here with the stand-in agents, more where the
   real agents are found. The second call is skipped when the team was read under 5 s before: 316, 360, 380 ms after. One wait on
   `/api/agents` stays before the first drawing; caching it in the daemon is outside this lane (computer.rs). The 1 to 2 s on a cold first
   open was not reproduced here (warm lab only): untested.

## Listed faults, seen
- "Two Start buttons after Check it": not seen. With no folder rows and with one row, after Check it there is one Start ("Start in ~/code/...").
  Already guarded in day.js by an earlier round; nothing changed for it.
- "A running add-on session titled Claude Code and told 'Open in a terminal. Type /exit there to go live.' though shared": the title, see
  fixed 4. The sentence I could not bring about: a hook-only session hosted with `huddle host` shows "Live now, hosted since 23:04. Open it"
  with or without my change (I checked both). I added a guard (no "Open in a terminal" for a hosted session that has not ended): **untested**
  on the real add-on path, which needs the real Claude Code with the add-on sharing in place.
- The 720 fold of the day, light and dark: looked at, see the sheets. Remaining differences below.

## Does not match the drawing yet
1. The people line says "bob Write   acme/web   Write to the sessions"; the drawing says "bob   acme/ruff   Write to bob". Two writing
   links where the drawing has one. Left: they are the message lane's links (write.js) and remove a way to write to the sessions.
2. "Last 15 minutes / Today" (zoom.js) stands in the right column on the clock's line, and at 720 on a row of its own above the clock. Not in the drawing.
3. The held message's black bar stands where the message arrived (23:00) inside the band, not at the band's end at now. This is draw.js's
   thread end for a held message (one hand); the drawing's live band ends in a ring at now. Not changed.
4. alice's own live bands end square-round with no ring at now; the drawing's live band has a ring with a dot at its end.
5. Two friends with no history: everything under "Before today" is blank (one sentence), against rows of earlier days in the drawing.
   Lab data, not the page; rule 13 not judged.
6. The empty day ("Nothing ran in web today ... Start a session") has no New session row with its strand until Start a session is pressed. The
   drawing has no empty state to compare.
7. The typed path in the folder field wraps at its own hyphen ("/home\n-alice/...").
8. On bob's day, alice's hosted terminal session says "alice in Claude Code" in the right column and offers no Ask to join, while her other
   hosted session says "alice hosts it" with Ask to join. Comes from follow.js's dayWords (session lane): written here, not fixed.

## Not looked at
Places of a big project (the five and twenty worlds: folders, Find, a folder's page): not run on the real program. Long names, 20 sessions,
offline, refused. The real Claude Code add-on. Phone width (400). The theme check script (`par/theme/check.js` is not in this kit) and contrast/target
measurements by script were not run; sizes were read from the DOM only where named above.
