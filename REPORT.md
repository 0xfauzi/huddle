# Lane team: report, round 4 (claude/last-team at 62595d6, merged with claude/p10-together)

Pictures in `pics/r4/`, from new parts of `tests/e2e/page_team_last.py`: `r4` (record and header), `r4b` (restart),
`r4c` (leave and join again), `r4d` (mailbox, This computer), and `one`. On the merged tree: `cargo test` 957 passed,
0 failed; clippy no warnings; fmt clean; pagelint fine. I looked at every picture named below at full size.

## 2. The record against the timeline (run on two Huddles)

Run `r4`: alice drives ("Say hello", then "Look at the sources" which runs `ls src`: alice presses Allow once in her
own turn); alice lets bob drive; bob sends "Look at the tests" (`ls tests`: alice presses Allow once in bob's turn);
bob writes to alice's Claude Code from his terminal, it is held, alice presses Give it to Claude Code; the session ends.

- Timeline (alice, `timeline-alice.png`): You 00:53 Say hello; You 00:54 Look at the sources, "ls src worked";
  From bob "Please print the version"; bob 00:54 Look at the tests, "ls tests worked".
- alice's record: "Turns: You 2 (00:53 to 00:54), bob 1 (00:54)"; "Allowed for someone: You allowed ls tests
  (00:54)". bob's: "alice 2, you 1"; "alice allowed ls tests". Both match the timeline (`record-alice.png`,
  `record-bob.png`, `record-alice-720.png`, `record-bob-dark.png`).
- `ls src`, allowed in alice's own turn, is not in the record: the section is drawn as "Allowed for someone". If it
  should list her own allows too, that is a change to the drawing; I did not make it.
- NOT shown: a turn that came of a given message. The given message reached Claude ("From bob" in the timeline), but
  the stand-in agent took it without starting a turn of its own, so the record could not be checked for that case.
  This needs a real agent, or a stand-in that turns a given message into a turn.
- In the first two runs, pressing Allow once at the moment the box appeared did nothing. The test now waits about 2 s
  before pressing, and then it works. I did not find out whether a person can press too early the same way.

## 3. The header line (looked at)

`header-long-dark-720-short.png`, from the top: dark 1440 `bob wrote to you: “I am stepping away for…”, 00:54`; 720
with more words; light 1440 short `bob wrote to you: “Back”, two times, 00:54`. The closing quote is kept, there is no
space before the comma, and only "bob wrote to you:" is bold. On Team the header line is not shown: Team shows the
message in full in its own box.

## 4. Restart and joining again (run)

- `r4b`: bob is in alice's live api-claude (`restart-bob-before.png`: "alice is in api-claude with you"). I killed
  alice's Huddle (kill -9) and started it again. After it, both Team pages say "You were in api-claude together until
  00:49", and neither says "with you" (`restart-alice.png`, `restart-bob.png`). The session had ended with the
  restart, so there was no Join for bob; this part does not cover a session that outlives a restart.
- `r4c`: bob leaves and joins the same live session again 66 s later, at 00:52. alice's page says "since 00:52",
  his second join (`rejoin-alice-panel.png`, `rejoin-bob.png`). The check passes.

## Mailboxes, This computer, Health (used for real, looked at)

`r4d`: alice ran `huddle listen --as reviewer`; bob sent two messages to alice/reviewer. This computer, at 1440, dark
and 720 (`computer-720.png`, `computer-dark.png`, `boxes-dark.png`, `boxes-720.png`):
- Health comes first: "One problem waits for you. Huddle does not start by itself when you log in." with its button.
- Mailboxes: "reviewer, last used just now, nothing unread." Rename, Put away, Retire. That is TRUE: bob's two
  messages never arrived. Both of his `huddle send alice/reviewer ...` calls failed with "no session called
  'alice/reviewer'", and they kept failing when retried for 40 s, while alice's `huddle mailbox` listed
  "reviewer  last used just now". (A first version of this report said the messages were held: that was wrong, I had
  not read the send output.)
- FAULT, NOT FIXED, mailboxes (my lane): a mailbox that `huddle listen --as NAME` made cannot be written to by a
  teammate once the listen has ended, although `huddle listen --help` says it is "reachable as <you>/<name>" and This
  computer lists it as a mailbox. Where it fails: directory.rs `pick` finds no candidate for `alice/reviewer` on bob's
  computer. I did not find out whether alice's presence leaves the mailbox out or whether bob's computer had not yet
  had it. So I could not show "an agent's mailbox with two messages": that needs this fixed, or a mailbox that is
  listening while it is written to.
- I did not compare these pictures with a drawing.

## Team, five people at 720; the young team

- `team-five-720.png`: the names stand beside the drawing, as in the prototype. The world was built hours earlier,
  so all but alice show as away. "ledger-exp…" is cut where the prototype shows no such label.
- The young team (`young-team-bob.png`): the axis now starts 8% of the elapsed time before the first event, so the
  strands begin at x≈100 (were 220 in round 3, 500 before). The remaining 45 px after "Today" hold the start dots.

## Not looked at, this round

Five people with today's activity (the world is stale); phones; `fine`, `out` and `ask` after the merge; a turn of
a given message; Health with no problem; the mailbox of an agent that is listening now.

# Round 3 (claude/last-team at fa8eb86, merged with claude/p10-together at f084707)

Pictures are in `pics/r3/`, from `tests/e2e/page_team_last.py` parts `one` and `ask` (new). On the merged tree:
`cargo test` 957 passed, 0 failed (the drive.rs failure of round 2 is gone after the merge); `cargo test web::` 45/45;
clippy no warnings; fmt clean; pagelint fine; `node --check` on every changed script. E2E parts `one`, `three`, `rec`
and `ask` pass. `fine` and `out` were not run again after this round's changes.

## 1. The ask to join that disappeared (fixed, run for real)

Cause, as far as I found it: the ask is a message, and an open conversation marks what it shows whole as seen
("read in view is seen", write.js). bob's panel, opened to compare words, shows the ask whole under "You and bob", so
the ask was marked seen and left Team, the header and the project day, unanswered. Now an ask to join is never seen by
being read; it waits until it is answered. After a finished comparison with its asker, the page goes to the ask
(told.js `go`, the same press as the header line).

Run (part `ask`): bob asks "Can I join api-claude?" from the project day; alice opens bob on Team (the ask stands in
the panel for over 30 s), presses Compare words, then They all match, through Huddle's window. After it the ask is
still among what waits and alice is on the project day with "bob asks to join, 00:26" and its three buttons:
`pics/r3/ask-before.png`, `ask-compare.png`, `ask-after-compare.png`. bob's side of the comparison (`huddle verify`)
was started but I did not check that it finished on bob's computer.

## 2. The record and the timeline: one name for a turn (changed, not run end to end)

decide.rs `turn_person` now names the person the timeline names: the turn's `by` for any source but the person's own
(`own`, `terminal`). So a turn that came of bob's message counts as bob's in "Turns". An allowed tool use now counts as
"for someone" also when the turn was someone else's, so alice allowing `ls src` in a turn that came of bob's message
gives an Allowed line. The unit tests pass. NOT checked: I did not run the given-message case on two pages and did not
look at that record. If alice allowed `ls src` in a turn of her own, there is still no Allowed line: the section is
drawn as "allowed for someone", and I did not change that.

## 3. The header line (changed, not looked at)

told.js: the quoted words are now cut at a whole word by the page, ending in `…”`, so the closing quote stays and no
space stands before the comma; the time after quoted words is not bold (page.css `#waits>.k .b9~.d9`). I did not take
a picture of a long message in the header after the change.

## 4. "is in api-claude with you" (changed, not run)

team.js: a session together counts as now only while the host's own Huddle runs it (live or hosted) when this page
is the host's; a restart that ends it with no end written no longer leaves "bob is in api-claude with you". The person
panel's "since" is now the latest join (`m.since`), as the row beside the name already had it. I did not run a
restart or a second join.

## 5. The young team (fixed, looked at)

- Width: today's axis is now at most a quarter longer than what happened (was twice). bob's strands start at x≈220
  of 990 (were at 500): `pics/r3/young-team-bob-before.png` and `young-team-bob.png`. About 170 px stay empty after
  "Today", where the axis's minimum of ten seconds and the label's 26 px are. Not a match yet with the drawings, which
  fill from the left edge.
- The black waiting mark: the label now keeps clear of its drawn box; "api-claude" stands to its left, not on it.
- The pointed start of bob's band: the prototype's two-person band (`?p9=team-two`) starts with the same taper on its
  hair, so I left it. If the lead means another drawing, I have not found it.

## Not pressed or not looked at, this round

Mailboxes beyond one's own; phones; dark and 720 of the ask (taken, not compared with a drawing); the header after
the change; the restart and re-join of item 4; the record of item 2 on a page; the `fine` and `out` parts after the
merge. Still in the session lane, as in round 2: page.js:1124 offers "Pass it on" for a removed person's message
(the daemon refuses it), and a driver's own prompt reading "It did not reach Claude."

# Round 2 (claude/last-team at cd6c21e, merged with claude/p10-together at 186e9c8)

Sheets are in `pics/r2/`: the prototype on the left, the program on the right, same width, 1:1. I looked at each one at
full size. The program pictures come from `tests/e2e/page_team_last.py`. The parts are `one` (moments 1 and 6, Team),
`three`, `rec` (new: the record), `fine` (new) and `out` (new: a real removal). The Team pictures of five people and
of two people come from the `page_r_team.py` worlds. The final run, on the merged tree: `rec`, `fine` and `one` pass all
their checks. `out` passes every daemon check and fails one page check, which is named in section 4.
Rust checks on the merged tree: `cargo test` gives 956 passed and 1 FAILED, `cargo test web::` 45/45,
`cargo clippy --all-targets` gives no warnings, and `cargo fmt --check` is clean. The kit's `pagelint` says fine, and
every changed page file passes `node --check`. The failing test is
`daemon::drive::tests::the_status_line_shows_who_joined_who_drives_and_the_halt`: the status line now has a key `next`
that the test does not expect. My diff against claude/p10-together touches neither drive.rs nor that key. Before the
merge, all 957 passed on my branch. I did not run the test on claude/p10-together alone, so I have not confirmed that it
fails there.

## 1. Team page (r2/team-two-live*.png, team-two*.png, team-five*.png)
Fixed:
- The bands now end at the now line. Before, `endX` was 20 px past it. Note that the prototype (?p9=team, team-two)
  also runs them about 18 px past now. I followed your instruction over the prototype. To undo it, put back
  `endX=nameX-(tiny?6:14)` in teamdraw.js:146.
- The axis: today's part is never longer than twice the time in which something happened (K.lead in clock.js, and the
  young-team clock in teamdraw.js). The old fixed floor of 20 minutes (DECISIONS 19) is now only a cap of 2 minutes,
  for a team that is seconds old. Measured by eye on the pictures (pixel positions, not a script): in the live
  two-person team, about 1 minute old, the work covers about 51 % of the axis (it was about 37 %). In the two-person
  world, 28 minutes old, it covers all of it. The five-person day is unchanged.
- bob's strand: his curl now leaves alice's strand at the time he joined, not at now. So his start dot, the thin line,
  the swelling and the black wait bar no longer sit on top of each other.
- Labels: a strand's label now stays above its own strand. Before, at 720, it moved to the left of where the work
  begins. Both people's labels are now on the same side, at 1440 and at 720.
- In the headline, "retry-timeouts-claude" no longer breaks (the non-breaking limit went from 16 to 28 characters).
Still differs: with two people and no project between them, the prototype shows "Make a project with bob". The program
shows the session that waits for alice to join instead. That is different data, not a different drawing.

## 2. The record (r2/record*.png, record-allowed.png)
The record is opened after a real session. In it, bob's suggestions were sent as written, sent changed, set aside with a
why, and one was left with no answer. A decision was written down. In `fine`, a request was allowed after the guest's word.
Daemon data added. Everything is bounded, everything is text, and an older Huddle simply leaves it out:
- `sent[].changed` comes from turns.changed. The page then says "1 sent changed, 1 sent as written". An older Huddle
  gives no split, so the page says "N sent".
- Set aside: a history note of kind `aside` is now written, with the words (cut to 300) and the why (cut to 240). This
  happens on the host (suggest.rs suggestion_aside and joined.rs ignore) and on the guest when the receipt comes
  (take_guest_receipt). Before this, no `aside` note was ever written.
- Open: a suggestion that still waits when hosting ends is kept as a note of kind `open`. While the session is hosted,
  the record also lists the ones that wait now. The guest keeps its own when the receipt says "dropped". At most 20.
- Allowed for someone: the guest's word from `fine` is kept as a note of kind `fine`, on both sides. A request allowed
  after it is listed as "You allowed rm -rf ... (23:39, bob: "caches only")". This holds even when the host answered it.
- record_text (Copy, Save as text) has the same sections. There is a unit test for it, including an older record.
Page: the record now replaces the column under the people rows, as in moment 9. The column's earlier boxes and the
"Ended / Go live again" block are hidden while it is open (record9.js, plus one page.css rule). It scrolls into view.
Still differs:
- The people rows read only "bob" / "You". The drawing has "You followed", "bob ended it 13:30". This is page.js (the
  session lane).
- The program adds Copy, Save as text and Close. The drawing has none.
- "Changed" is empty because the stand-in agent changes no files. I did not see it filled in this run.

## 3. fine (r2/fine-guest*.png, fine-host*.png)
bob drives, and a request waits for alice. bob says it is fine, with a word, and alice allows it. Then bob says to deny
a second one, with a why, and alice refuses it. I looked at both sides, light, dark and 720.
- Fixed: after telling, the guest read two lines ("You told alice it is fine: caches only" / "Only alice can answer.
  Claude waits until alice does."). It now reads one line, as drawn: "You told alice it is fine. Claude waits for
  alice." (fine.js)
- The host's line "bob says: fine, caches only." matches the drawing.
Still differs (page.js request box, session lane): the drawing heads the box "Claude waits for bob to allow" in large
white type. The program heads it "Claude has been waiting for alice's answer since 23:38. It wants to run this on alice's
computer:" in small grey. The guest has a field "A word for alice, if you like", which the drawing does not show. I kept
it, because without it there is no way to say why not.
New fault after the merge, not mine to fix: under bob's own prompt a box says "It did not reach Claude.", but it did
reach Claude (r2/fine-guest-told.png at 720 shows it). Before the merge, in the same place, it read "alice sent it, with
your words." for a prompt bob sent himself while driving. My guess, not checked: both come from showing a 'released' row.
In round 1 I unhid 'released' rows for the follower in page.js, and the session lane changed that code since (cd83ea93).
A row whose note is DIRECT_RELEASED (the driver's own prompt) is probably being shown as a suggestion's fate.

## 4. Someone taken out while their message is held (r2/out-*.png)
This was run for real: bob writes to alice's Codex, it is held, and alice runs `huddle remove bob` and confirms in the window.
- The daemon now refuses to pass the message on, on every path I found, before any window opens. The four paths are:
  the page's "Pass it on" (view act, history.rs), "pass all" and "pass these" (write.rs write_held), the settlement
  itself (mail.rs settle_by), and `huddle approve <id>`. Each one answers "bob is no longer in the team, so it cannot be
  passed on. Set it aside instead." The message stays held. All of this is checked in `out`.
- The Team page says it right: "bob is out of acme. bob's strand ends where you took bob out.", and the held box offers
  only "Set it aside" (r2/out-team.png). The page now reads who is out again every 15 s while a held message is shown.
  Before, it read it only when something else redrew the page.
- FAULT, not mine to fix: the Project page's held box (page.js:1124) still offers "Pass it on / Refuse" for bob
  (r2/out-project.png). It needs the same `HUD.outOfTeam(fp)` guard that write.js has. The daemon refuses the pass anyway.

## 5. This computer and Mailboxes (r2/computer*.png)
Fixed:
- The line under the name was indented 28 px past the name, in ink, at 19 px, and 980 px wide. A later global .lead9
  rule meant for the places page was overriding it. It is back to the prototype's style: grey, flush with the name,
  17 px, 62ch (page.css, scoped to #comp).
- With a problem waiting, the column ran past 900 px, and its one filled button (Start Huddle when I log in) was at
  y=1108 in the picture, below the fold. Health now leads the column while a problem waits. The button is now at
  y=335 in the picture. With no problem, the order is as in the prototype.
Still differs: the right column has more sentences than the prototype's four (quiet, "with who and what", "not told so",
and mailboxes). These are features added after it. Below the agents the left side is empty, because the world has only
one agent (DESIGN-BAR point 5). Grey lines under Health look taller in line height than the other grey lines (seen, not
measured).
Mailboxes: I saw only the person's own mailbox ("Your own, where teammates write to you: nothing unread. Last used
52 days ago."), in light, dark and 720. NOT SEEN: several mailboxes, a listen waiting, unread mail, and the change and
bring-back flows. No world has them.
Note: K.TODAY (now 2 minutes) is also used by computer.js:152 for a young team's clock, so that clock can now be shorter.
I did not look at a young team's This computer.

## Not looked at in round 2
Five people over a full day on Team beyond the world picture, phones (400), Mailboxes with more than one box, the record's
"Changed" row filled, and the guest's record at 1440 dark.

---

# Round 1 (claude/last-team at 3186480, merged with claude/p10-together at 244f518)

The program was run as two people. Each picture comes from `tests/e2e/page_team_last.py` (new; `one` = moments 1 and 6
plus the Team page, `three` = moment 3, a guest's decision and the header line), using two real Huddles and the
stand-in for Claude Code. Each sheet in `pics/` puts the drawing on the left and the program on the right, both at
1440x900 and 1:1. I looked at every one at full size. Both parts passed (no script error, no CSP report, no request to
another host). `cargo test web::` 45/45, `cargo test together` 10/10, `cargo clippy` with no warnings, `cargo fmt`
applied. On the page files I changed: `node --check`, and pagelint with my own eslint setup (no-undef, browser
globals). That setup found 3 hits, all in parts.js and where.js, which I did not touch.

The drawings name the people and sessions web-alice/web-bob with retry.py data. The program's are api-claude/api-claude-bob,
with the stand-in's "fake reply to:". Data differences of that kind are left out below.

## Moment 1, the knock (pics/m1-receiver.png, m1-asker.png, m1-alice-dark.png, m1-alice-720.png)
Fixed:
- The box offered four answers (Look, In 10 minutes, On my way, Not now), so "Not now" wrapped onto a second line. It
  now has the three in the drawing. "On my way" is still in the band and in `huddle look`. (room.js)
- The session's name broke with a hyphen across two lines ("api-" / "claude-bob"). It now stays whole and moves to the
  next line, as "web-bob" does in the drawing. (room.js, page.css)
- The asker read "Asked 23:00. It shows where alice is.", which is not plain English. The drawing has "On alice's
  computer since 13:02.", and the program now says exactly that. (together.rs stage_line; the "after 2 minutes" variant
  and its constant are gone; tests/e2e/together.py check updated)
Still differs:
- On the receiver's side, a line "bob may join until 00:10 Write to bob" stands above the box and pushes it 60 px lower
  than drawn. That line comes from the rights in this test (alice had given bob watch and drive). It is true, so I left it.
- On the asker's side, the second line ("On alice's computer since") is grey. In the drawing it looks ink. I am not
  sure, so I left it.
- The header's black pill on both sides ("alice lets you join...") comes from this test's rights. The drawing has none.

## Moment 3, writing at the same time (pics/m3-follower.png, m3-driver.png, m3-bob-dark.png, m3-alice-720.png)
Fixed:
- A suggestion sent as written was headed as the suggester's turn ("bob 22:55", in bob's colour). The drawing and
  DESIGN.md ("bob, with alice's words") head it as the driver's turn. It now reads "You 22:58 with bob's words" for the
  driver and "alice 22:58 with your words" for the follower, in the driver's colour. A changed suggestion still says
  "from bob's suggestion, changed". (page.js: turn `by` is the driver; suggest.js `from`)
- The right column said nothing once the suggestion was sent. It now reads "Sent, with bob's words." for the driver
  and "alice sent it, with your words." for the follower, as drawn, for ten minutes. (page.js notes, suggest.js fate)
Still differs (session lane's drawing code, not changed):
- The follower's thin strand starts at its join ring, where the drawing starts it at the session's start. A stroke
  hangs from it to the turn the suggestion became. The drawing has no stroke.
- The host has a "Let drive" pill and links under it ("Ask someone in", "Write to bob", ...). The drawing has neither.
- At 720 the column is too narrow for "with bob's words", so it is left out (the threshold is 200 px).

## Moment 6, bob's Claude asks alice (pics/m6-asked.png, m6-asker.png, m6-alice-dark.png, m6-alice-720.png)
Fixed:
- "Answer" before anything is written was an outlined pill at 45 % opacity, which read as dark grey on black. The
  drawing has a filled grey pill. It is now #8e8e96 with dark text (contrast about 6:1). (page.css .stop .k.idle)
- The hint under the buttons stood 14 px below them. It is now 8 px, as drawn.
- The asker's lines are now "Sent to alice, from your Claude." in ink, with "On alice's computer since 23:04." under
  it, as drawn (they were "Your Claude asked alice: ..." with "Sent to alice, from your Claude, 23:04. It shows where
  alice is."). (askperson.rs, askperson.js) The band line still starts "Sent to alice, from your Claude", so its e2e
  check still holds.
Still differs:
- The answer field: the drawing indents the placeholder by about 20 px with no line under it, which looks like a
  browser-default input. I kept the program's underlined field, which matches every other box in the theme.
- The drawing's second line for the asker is "alice is in web-alice.". The program says where the question is, not
  where alice is.
- NOT SEEN in bob's own session: in this test, the stand-in's MCP call creates its own session id
  (01MAWW4X...), not bob's live session's id, so the asker's lines attach to "this session" and do not appear in his
  column (pics/m6-asker.png shows his column without them). I confirmed the words from the strip's JSON
  (`Sent to alice, from your Claude. On alice's computer since 23:04.`), not from a picture. With the real Claude Code
  this should match. Untested.

## The listed faults
- Header line "alice answered you, 18:08: later": it now reads `bob answered you: "later", 22:08`, with the words in
  quotes and the time last (pics/header-answer.png). The wait was put into the page's own list (`HUD.told.waits`)
  rather than sent by a real person, so the drawing is real but the message is staged. (told.js)
- A held message from someone taken out of the team: Give/Answer/Not now are replaced by "Set it aside" and "bob is
  no longer in the team, so it cannot be given or answered." on Team's waits (write.js, which reads /api/people), and
  "Pass it on" is replaced the same way in Team's held panel (team.js). UNTESTED in the running program: no part takes
  anyone out. The daemon still accepts a pass for such a message. Only the page stops it.
- Knock with exactly three answers: done (above). The header's black line already had three.
- The record's sections: NOT FIXED. The prototype has Suggestions ("1 sent changed, 1 sent as written, set aside:
  why"), Allowed for someone (with the note), Decided, Open, Changed. The program (decide.rs record_of, record9.js) has
  no "Open" row (it keeps no list of unanswered suggestions), does not tell "sent as written" from "sent changed", and
  leaves out the allowed note. It needs daemon data. I did not open the record panel at all.
- `fine` (say it is fine): NOT LOOKED AT. It needs a guest driving and a request waiting for the host. I did not
  stage that.
- A guest's decision written down: looked at, light and 720 (pics/decided-bob.png, decided-bob-720.png). Fixed: the
  time stood alone on a line after the decision's last word ("...as it is today / 23:07"). It now reads "You decided at
  23:11: We keep fetch() as it is today." (record9.js) Dark mode not looked at for the decision.

## Outside my lane, written down and not fixed
- page.js, room.js and suggest.js belong to the session lane, but the fixes for moments 1 and 3 had to go in there:
  lines 200, 213, 266, 267 and 699 of page.js, plus the knock box in room.js. The lead should expect overlap with the
  session lane's branch.
- Team page with two friends (pics/team-alice.png): the axis covers about 17 minutes, and both strands sit in the
  last 60 px at the right. The left two-thirds of 1440 are empty. That is DESIGN-BAR point 13, not fixed.
- In dark mode the knock box is a light box on the dark page (pics/m1-alice-dark.png). There is no dark drawing to
  compare it with.

## Not looked at
Mailboxes (boxes.js), computer.js, the record panel, `fine`, dark mode for the decision and the Team page, phones (400).
