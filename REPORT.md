# Lane team: report (claude/last-team at 3186480, merged with claude/p10-together at 244f518)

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
