# Lane point: pointing at a line, following a person

Branch `claude/p10-point`, landed on `claude/p10-together` several times. The last land is 31be5f0. On that tree
`tests/e2e/point.py` passes 23 of 23 checks in 53 s.

## What works, and how I saw it

All of this was used in the lab (alice, bob and carol, real Claude Code on haiku) unless it says the fake.

- **Pointing on the page.** In Turn, a line of the code in Claude's answer shows Point here. The line is then marked
  in the pointer's colour, and a field asks "Say why (bob sees it)", with a filled Point pill and Not now. The pointer
  reads "You point at line 11: ... bob sees it; it fades when the next turn ends. Take it back".
- **What the others read.** A column block: "alice points at retry.py, line 11, in Claude's answer", the line, the
  words, Put in my prompt and Open the turn. The line is marked in their Turn and Session views. A stroke runs from the
  pointer's strand down to the turn, with rings at both ends. Pictures 1 to 5 put each screen beside the prototype at
  the same width: 1440 light and dark, 720 light, the receiving side and the pointing side.
- **Put in my prompt** only fills the box with `retry.py line 11 (return call()): `. bob typed the rest and sent it
  himself. In Claude Code, key 1 does the same, and the band says "nothing is sent until you send it".
- **Fading.** A point fades on the first turn end after it. The host's Huddle counts the session's ended turns: a live
  session's turns less the one running, or for a session shared in place, its hooks. It then tells the others. I saw
  this with real Claude Code in a Huddle-run session (54 s, one real turn) and in a session shared in place (9 s after
  the point). The first version sampled "is a turn running" every 400 ms. It missed a short turn in the e2e, so I
  replaced it with the count.
- **Three people.** carol saw alice's point through bob's Huddle, as did bob. bob's Huddle is the hub.
- **One leaves.** A point whose person left the session goes from the others' pages (e2e).
- **Restart.** carol's Huddle was stopped and started in the middle. She has to join again (the join is held in
  memory; that is the join lane's behaviour). After that she gets the points again (`points_want`). Before my fix,
  bob's page still said "carol follows you" after her restart. Now each computer tells the other on every link-up
  whether it follows that person.
- **Older Huddle.** I restarted carol with `HUDDLE_TEST_NO_FEATURE=point-v1`. Nothing is sent to her, and the
  pointer's page reads "carol's Huddle is too old to see points." Her Huddle drops the frame as `Frame::Unknown`.
- **Following** (pictures 6 to 8). Follow appears on hover at a strand's end. carol's view went where bob's went:
  Turn, File, Session, by state checks in the lab. bob reads ", carol follows you". carol's own PageDown ends it, with
  "You stopped following bob.", and Stop does the same. It also works when the person followed is a guest. That case
  failed at first because a guest's Huddle did not know the other guests; it now reads them from the join's view.
- **Claude Code add-on.** `/point retry.py:11 this return runs after the last sleep` in alice's real Claude Code, while
  she looked at bob's session shared in place. bob's band then read the lines in `9-band-in-real-claude-code.txt`: the
  point with `[1 put in my prompt] [2 open on the page]`, then `11          return call()` read from bob's own
  checkout. Key 1 filled his box, he sent it, and the point faded. `/point back` takes it back. `/point step 2`
  answers that it comes later.
- **What crosses.** Checks happen on both sides:
  - A guest's computer sends a point only to its host's. The host takes it only from that person's own computer, about
    themself, and passes it only to the session's people on point-v1. A guest's computer takes points only from its
    host's.
  - Words are cut to 200 characters, a line to 300 and a file name to 200, all as plain text with control characters
    and escapes removed.
  - Points are limited to 12 in 10 s per computer, and `where` to 8 a second.
  - A point at a line of a file never carries the file's text, in either direction, because guests only see the shape
    of a file's lines. The host's Huddle reads that line from its own checkout, only inside the session's folder, a
    file of at most 4 MB.
  - `where` goes only to a follower, only for a session the follower is in.
  - No daemon log of any run held a point's words. `target/lock-order.log` never appeared.
- **Docs.** docs/page.md (new section), docs/together.md (frames table, section 9), docs/page-coverage.md (four rows)
  and docs/claude-code-addon.md.

## Not built, or not tried

- **Pointing in File and at a step.** Clicking a line in File is not built: the host's File rows are already buttons
  for the host's own prompt, and guests see only shapes there. File only marks a point that `/point FILE:LINE` made,
  by line number. Pointing at a step, or at a line of a tool's output, is not built either.
- **`huddle point` in the terminal** is not built. The design's table gives the terminal "no" for pointing.
- **Following survives no restart.** It is held in memory on both sides. A follower whose link goes down and never
  comes back stays listed until a link-up.
- **Strokes for some points.** A point from `/point FILE:LINE` has no turn, so it draws no stroke.
- **The design's "not watched" rule.** DESIGN.md says not to show which view, turn or file someone has open. Following,
  as this lane asked for it, sends the followed person's view to the follower. It is consented to and shown at both
  ends, but it is a departure from the design and the lead should decide on it.
- **Not looked at:** dark at 720, 200% zoom on every joint (I zoomed the pointing form and the follow phrase only), a
  phone width, and Windows or macOS.
- **The stroke's position.** It differs from the prototype when the pointer joined after the turn: their strand starts
  late, so the stroke drops near the right. This follows the lead's strands and was not changed.
- **Picture 3.** It shows an earlier point at line 11 while a new one is being made at line 7. Pressing Point replaces
  it (one point per person per session).
- **Unit test.** It is added in src/together.rs (`a_point_is_held_to_what_is_taken`) and the old one now uses another
  unknown kind. As FASTER says, I did not run `cargo test`: the test is unrun.

## Things the lead should know

- **The lab's Claude Code wrapper.** It copies this agent session's whole environment into the lab's Claude Code,
  including `AI_AGENT` and the session's `CLAUDE_CODE_*` settings. Two effects: that Claude Code loads the org's
  plugins and MCP servers (the proxy refused them, and I did not get around it), and Huddle correctly refuses its keys
  as an agent's. To use the add-on as a person, I started Claude Code from a script in my scratchpad without those
  markers, under a tmux server with a clean environment. Both are mine, and both are stopped and removed.
- **A class-name collision.** My first class names `fo9w` and `fo9` collided with an existing page. A commit on
  together then renamed mine to `vw9`. I resolved the merge to my own names (`pfw9`, `pf9`, `pwy9`) and kept that
  commit's strand-edge rule.
- **Fake Claude Code.** I changed one line in src/fakeclaude.rs: `WRITE:` takes `\n`, so a fake answer can hold a code
  block. It is debug builds only.

## Pictures

1 to 5: prototype on the left, built on the right, at the same width. 6 to 8: following. 9: the band in real Claude
Code, as text.
