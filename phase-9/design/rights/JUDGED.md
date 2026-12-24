# The first version, judged

Judged by someone who did not make it, from its pictures in `final/` (all 342, the main states zoomed in), beside the
approved pictures at the same width (`judge/old-sheet-access.png`, `judge/old-sheet-person.png`, `judge/s400a.png`,
`judge/s1440a.png`), and against what the daemon of the rights lane really answers (`/home/user/huddle-l-rights`,
`src/daemon/web/rights.rs`, `docs/page-api.md` "Rights and checks") and what the built program really writes
(`huddle doctor --report`, `huddle approvals export` and `verify` run in a home of my own).

The twelve points of the bar are numbered as in DESIGN-BAR.md. "Fails" means the screen does not pass as it is.

## The idea

A right is a lease, drawn as a thread on a clock that runs past now to a ring where it runs out. That is the right
idea and it is kept: crossing the now line says "can still reach in" and the length past it says "for how long",
without a word. Ideas B (rights along sessions) and C (fuses, no clock) were rightly rejected. It is not a form in
disguise. But the way it uses the clock wastes it, and the narrow width turns it back into a list.

## What fails, screen by screen

### Who may do what (`access` and its states)
- **5, empty space.** A quarter of the width at 1440 is the 13 days before today, holding a few grey specks
  (`rg-old`) that no one can read: a dash and a dot under "watch all of payments-api", two dots under "watch
  retry-timeouts". They are true but unreadable, so they say nothing. Right of the last ring (17:40) the clock runs
  empty to 22:20: four hours of white across every row, because the stretch always runs to now + 8 hours. Between them
  the part that matters (09:00 to 17:40) gets less than half the drawing.
- **Beside 07-team (sheet), the drawing is weak.** Rows are 95 px apart where Team's are 67; the strands are 1.25 px
  hairs and most threads 3.6 px, so the page reads grey and empty where Team reads as ink. A stranger can tell which
  one the designer made.
- **9, alignment.** The underline of "Team" in the zoom line runs 40 px past the word (proto.css fixes it at 62 px
  wide); the header's "5 people, 4 here" is 19 px where the page's is 16 and sits further from "acme".
- **8, states forgotten.** Taking back answers `late` in the daemon (bob-studio has not heard yet and stops when it
  does, at 17:00 at the latest): not drawn. Giving refused because 64 rights are already on (`many`), because the
  session works in a repository the project does not list (`session`), or because it is in two projects with them
  (`which`): not drawn. A right a teammate dropped (`ended_by` is them): drawn as "taken back", as if you had.
- **3 and 7, `access-none`.** Five identical rows, each "nothing given either way", and at 400 each row says it twice
  ("nothing given either way" / "Nothing given either way."). Then three numbered steps in boxes below the fold.
- **6.** `access-all-sure` puts a second black button ("Take them all back") on a screen that already has "Give a right"
  filled: two filled buttons.
- **12.** Running out by itself has no motion (right: nothing moves while idle), but `access-ranout` shows a thread that
  rejoined the strand with no way to see when it did: kept, with the time in words.

### Giving (`give`, `give-*`)
- **9, text over a strand.** The grey preview hook rises from carol's strand at now straight through carol's own label
  "14:32" (zoom: the hair crosses the "1" and the "4"). The preview is a 30 px hook and a ring at the lane's end: it
  does not read as "a new thread from now to 15:20".
- **Words untrue to the daemon.** "approve tool calls" (the daemon and its window say "approve commands"); "Let carol
  watch in full retry-timeouts" (the window says "watch in full" a session). "It reached carol-linux" after giving: the
  daemon's answer says nothing of the kind; the grant reaches the grantee's computers when they next hear.
- `give-limit` says "waits until 14:27", true to `windows.free_at`; kept.

### At 400 (every Who may do what and give state)
- **3 and 10, a list.** Each right is a line of words, "until 17:00", and a "Take back" button on every line, with a
  4 px bar under it. It is a table of rights with a status each; the drawing is squeezed into the bars. Team's own
  rule (07-team, x-team-400) is that "Take back" shows on press or focus, not on every row.
- **9.** At 400 bob's strand starts at x = 120, after his name, not at the left edge; eli's grey "taken back" thread is
  a 14 px stub with a cut that touches the next line's words.

### A person (`person`, `person-*`)
- **9.** "Watch in full all of payments-api until 17:40" wraps "Take back" alone onto the next line, at a new x; the
  short clock's labels "09:00 14:20 18:00" sit 20 px off the threads' ends.
- **7.** The panel and the drawing behind it both say "bob drives until 17:00": kept, because the drawing is dimmed,
  but the panel's three headings ("Rights, today", "bob may, in your sessions") are a stack of headings for two lines.
- Messages: the drawing (their agents above, yours below, a curve per message ending in a dot, a black bar or a cut)
  is good and kept. "the next" is a grey curve at now: it says what the choice does. Kept.
- Reaching computers: good, kept. The failure words were the designer's ("Offline since 11:40"); the daemon's are
  "No answer in 10 seconds. It may be asleep, off, or on a network yours cannot reach without a relay."

### The report (`report`, `report-saved`)
- **Untrue, the worst fault found.** The right column says "Names of people and computers: 6 people and 9 computers
  are counted, not named" and "Keys: none". The real report (run here) names the team, its people and computers,
  this computer's id, and the addresses teammates reach it at; the daemon's `holds` says so. What it leaves out is
  `removed: [{what, count}]`: the home folder, the account's name, email addresses. A person who trusts the first
  version would send names they believed were left out.
- **The file is not the real file.** The real lines are `  ok       daemon: running, and it answers` with `-> run
  `huddle setup`` lines under problems; the first version shows invented, shorter lines.
- **1.** A big heading, a paragraph, then the file: the verdict (what leaves this computer if you send it) is not said.
- **3.** "Left out" is four ruled rows with a bold title each.

### Checking a record (`check`, `check-*`)
- **Untrue.** `check-bad` says "Rows 32 to 84 cannot be checked: each row is signed together with the one before it."
  I changed one row of a real record and ran `huddle approvals verify`: it reports that one row ("its hash does not
  match its columns: the row was changed") and checks the others. The drawing greys everything after row 31.
- **1 and 7.** Two headlines stacked: "Check a record someone sent you" (with a three-line paragraph) and then the
  verdict, which is the one that matters.
- **3.** The facts are four ruled rows with a bold start each; `check-ok` claims "under rights that were live when
  each was given", which the check does not return per answer.
- `check-unreadable` and the empty drop line are good; kept.

### The keys (`keys`)
- **The key a relay needs comes second.** A relay server of the team's own is started with acme's key. The page may
  show a command for running a server (the brief's one exception), and the daemon sends it (`serve`). The first
  version leads with this computer's key, buries acme's key under the relay ring, and never says how to start the
  relay with it.
- **5.** The bottom 40% of the screen is a paragraph and white.

### The project (`proj`, `proj-*`)
- **9.** The repositories' grey curves rise through bob-studio's waiting hair to reach the bundle: two crossings, one
  right at bob-studio's ring.
- **7.** `proj-ended` says it ended twice ("Ended at 14:22. Its sessions are no longer shared, and its rules are gone."
  at the top and "payments-api has ended." with a paragraph at the bottom), and its bottom paragraph is cut by the
  window's edge.
- **Words untrue to the daemon.** The window's words for ending are "End project payments-api. Its rules before an
  agent acts go: ..." and "Rules others in it set on their own computers stop counting there too."; the first version
  leaves out that second sentence, which is the one a person would not guess.
- The bundle with "changes it" and the rules bar are good; kept.

## Proof that was missing
- The sheets beside the approved pictures were looked at but, by their own report, not acted on: the density
  difference above is plain on the sheet.
- measure.js passes text over text, but not text over a strand, which is exactly the give preview's fault.

## What I keep
The lease idea; the person panel's messages and reaching drawings; the record's empty drop line; the project bundle;
the three motions (cut, ink, slide); the measure, shoot and motion scripts (extended).

## Second version: how each failure was met

- Empty history column and 4 hours of white: no days before today; the clock runs on past now only to the last ring, and the future is drawn (pale bands to rings).
- Zoom underline: placed under the pressed tab by the prototype, as the page does.
- Missing states: late (`access-cut-late`, `person-late`), many (`give-many`, `access-many`), session and which refusals, ended by others ("carol took it back 10:35").
- access-none: bare strands, no repeated rows, no numbered steps, no list or key.
- Two filled buttons: Give a right is outlined; only Give it, Take them all back and the window's actions are filled.
- Give preview crossing "14:32": it takes the lane nearest the strand and the others move out; words after ended threads never cross now.
- Untrue words replaced with the daemon's sentences (take, reach, refusals, loosens); the report shows the real `huddle doctor` text and says only what is taken out; the check fails only the changed row.
- 400: Team's narrow list with one sentence per person; Take back appears only after a right is pressed.
- Person panel: flow rows, words wrap, now line only through threads.
- Keys: the serve command and acme's key lead.
- Project: the waiting computer sits above the bundle; "ended" said once; loosen words in full.
- measure.js now checks text against strands; last run 0 problems in 396.
