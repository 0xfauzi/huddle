# The last round before the redesign goes into main (27 Dec, 23:00 UTC). Where this differs from BRIEF.md, this counts

The owner, again tonight: "ensure you are not getting lazy when it comes to the UI. I am seeing some things that don't
particularly look high quality or considered or meticulous." The redesign does not go into main until the built screens
match the agreed drawings. Four of you work side by side, each on your own screens. The old clock in BRIEF.md is void.

Start: fetch claude/p10-together and claude/p10-kit; branch claude/last-<your lane> from claude/p10-together; build
(`cargo build`, about 11 minutes from nothing). Read this file, DESIGN-BAR.md, THEME.md. The agreed drawings are
drawings/ here: the number is the moment, then width, light or dark.

How:
1. For each of your moments, bring the real program into that state with two or three Huddles (tests/e2e/page_story.py's
   Part; tests/e2e/page_ask.py is a small, complete example: a story, pictures at 1440 light, 1440 dark and 720).
2. Put the picture beside the drawing and look at both at full size. Write down each difference: position, spacing, size,
   weight, colour, words, what is missing, what is extra. A picture at half size hides faults.
3. Fix it in the program and take the picture again. Where the program is better than the drawing, keep it and say why.
4. Then the listed faults of your lane. See each first; if it is gone, say so.
5. After every change to a page script: `node --check` and the kit's pagelint. The page rules are guarded by
   src/daemon/web/tests.rs and words.rs: run those (`cargo test web::`), and `cargo clippy` and `cargo fmt` once at the end.
6. Commit small, push often, only to claude/last-<lane>. Merge claude/p10-together into yours before you finish. Do not
   push to claude/p10-together or main: the lead looks at every screen and merges.
7. A fault outside your lane: write it in the report, do not fix it. No new features.
8. Report within 75 minutes of starting, whatever is done: branch claude/report-last-<lane> with REPORT.md and the
   side-by-side pictures (drawing left, program right), then one short message to the lead: what matches, what was fixed,
   what does not match yet, what you did not look at. Untested is written as untested.

## Lane session: the live session page
Moments 2, 5, 7. Files: page.js, follow.js, room.js, point.js, writing.js.
- The line about the guest's OWN box ("When you write, alice sees that you are writing...") stands under the HOST's box.
- At 720 the links "Write unseen. / Show the words. / Write together" wrap one per line, each with a hanging dot.
- A cursor's name tag covers the caption above the box, and written together it covers the host's words.
- "Write to bob, or to it" in the host's head: "to it" says nothing.
- The host's "What was run" shows `find…` cut to one word; the guest sees the whole command.
- After bob joins from the page his strand's end reads "bob" with no word after it.
- alice's box stays open to bob ("Take in") after the wheel passes to him: two boxes while he drives.
- "sees that you are writing" stands under an empty box.

## Lane agents: Claude Code, its band and commands
Moments 4, 8, 8b, 10, 1ag. Files: the add-on, band and bandcmds, approve.js.
- The band at 80 columns. The status line "hosting, nobody joined".
- With the real Claude Code (`realclaude`): (a) the wheel handed over while a turn runs in a terminal session takes effect
  when that turn ends; (b) a guest dropped because their right ended is told so and sees no more. Both are proven only
  by unit tests today. If this machine cannot sign in to the real Claude Code, say so and use the stand-in.

## Lane project: the project page, places, new session
Files: day.js, where.js, places, start of a session. Compare with DESIGN-BAR.md and the built Phase 9 screens; designs
branch, giant-projects/proto, for places.
- A running add-on session is titled "Claude Code" and says "Open in a terminal. Type /exit there to go live." though shared.
- A session row's accessible name has an empty part. Two Start buttons show after "Check it".
- A held message offers "Pass it on"/"Refuse" here and "Give it to Claude Code"/"Not now" on Team: one pair of words.
- The 720 fold of the day, light and dark. The first open shows a blank page for 1 to 2 s: measure it and say why.

## Lane team: the team page, messages, mailboxes, the record
Moments 1, 3, 6. Files: team.js, write.js, boxes.js, computer.js, fine.js, askperson.js.
- The header's line "alice answered you, 18:08: later" reads like a log line.
- A held message from someone who was taken out of the team can still be acted on.
- A knock (moment 1) with exactly three answers. The record's sections: Suggestions, Allowed, Open, Changed.
- `fine` (say it is fine) and a guest's decision written down: look at both, light, dark, 720.
