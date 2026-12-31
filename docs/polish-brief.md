# The polish round before 0.1.11 (this file goes when the round is merged)

The owner: "The UI must be extremely polished, which means you'll probably find things we haven't seen before. Fix them all,
redesign things, add things, remove things. This code is yours to do whatever you please to make this the best possible
product for its defined goals." Earlier: "Things aren't placed correctly, things aren't animated correctly, there are places
where long pauses of nothing happening after a click"; "the page jumps around a lot"; "too much text on the right side and not
enough icons"; "don't be careless with your UI changes, be very meticulous". Huddle is for a small team, for instance a senior
and a junior, working live in the same coding-agent session. Primarily a desktop application.

You have one area. You are its designer and its engineer. Read docs/look.md (the frame, the rules, the kit), docs/page.md and
docs/follow-ups.md first.

## The follow-ups round (added 31 December)
The owner: "Do the followup list now." Everything in docs/follow-ups.md that can be done is done, in five areas: rights, live
session, day and team, the way in and the tests, messages and notices. Your prompt names your lines. For each line:
1. See the fault first, in a running Huddle. If it is no longer there, take the line out and say how you looked.
2. Repair the cause, not the case. A line that turns out to be a choice and not a fault: say so in the report with the reason,
   and leave the line.
3. Prove the repair in the running application, with the check that would have caught it added to an e2e script where one fits.
4. Take the line out of docs/follow-ups.md. Touch no other area's line there.
Not to be built: replaying a finished session, the page on another device, "None yet" chosen beforehand for the relay, and
whether `huddle send` from an agent's shell goes out as the agent. Older Huddles must go on working with this one: a new field
or frame is optional, and is announced as the others are. Commit and push each line on its own as soon as it holds, so that a
finished one does not wait for the rest. "The orchestrator is changing the header" below is no longer so.

## How to work
1. **Use it first.** Build (`CARGO_INCREMENTAL=0 cargo build`), keep a world, open it with `tests/e2e/look.js` (its head says
   how; `NODE_PATH=$(npm root -g)`), and go through every screen and state of your area as each person who meets it: first
   time, busy, empty, very long names, very many, waiting, failed, offline, ended, taken back. Look at every picture at full
   size, 1440x900, 1280x640 and 720x900, light and dark. Write down everything that is wrong: placement, alignment, empty
   halves, words that repeat what is seen, words that are not true, anything that jumps, a press without an answer within a
   tenth of a second, a control that does nothing, a name cut while there is room, two ways to draw one thing.
2. **Then decide what the screen is for**, and what a person there needs in the first two seconds. Remove what does not serve
   it. Redesign where patching would leave it mediocre. Keep to the agreed theme: strands, one typeface, ink on paper, colour
   is a person, large quiet headlines, 28 px margins. No cards, boxes, shadows, badges or gradients.
3. **Measure, do not judge by eye**: `jumps()` in look.js for each thing that opens, closes, sends or arrives; alignment with
   getBoundingClientRect; time from press to first change. Look also at a recording frame by frame where something moves.
4. **Look again** after each change, all three sizes, both colours, next to the picture from before. A change that is not
   clearly better is taken out again.

5. **Motion is half of the work** (the owner again, 31 December: "Don't forget motion and extreme polish"). Read "Motion" in
   docs/look.md. List every change of state in your area (opens, closes, sends, arrives, is answered, is refused, starts, ends,
   goes away, comes back) and look at a `film()` of each, frame by frame. For each say what stays itself, where it comes from
   and where it goes. A thing that pops in, vanishes, jumps, flashes white, fades through other words or starts over because
   the screen was drawn again is a fault, as much as a wrong word. So is something under way that stands still.

## What holds
- Controls only from `src/web/kit.js`. A shared fault in the kit, header, frame or `page.css` base: tell the orchestrator's
  branch owner in your report if you cannot fix it safely in place. The orchestrator is changing the header (`#waits`, tabs,
  the side's button), the panel over the right column, the width of the right column and Find's opening on `claude/polish`:
  do not change those; merge `origin/claude/polish` into your branch often and take what is there.
- Six areas change the page at once. Stay in your files; in page.css add to your area's part and delete rules nothing uses.
  Class names that end in 9 are short and shared: grep before you add one.
- Never loosen a safety rule or a guard test. What gives more rights is confirmed in Huddle's own window; taking back is at
  once. Page files never use innerHTML, outerHTML or localStorage; no `url` in an inline style; the page's CSP stays.
- No emoji, no em dash, no pronoun but they for people. Few words, plain ones, no name of a command on the page.
- This repository is public: no private information in it, and no way through a safety rule described in a commit.
- When a test looks for words you changed, change the test to the new words, never to look for less. Every command still has
  its way in the page (docs/page-coverage.md; `tests/e2e/page_cover.py`).
- When you start Huddle, a script or an agent, unset CLAUDE_CODE_MESSAGING_SOCKET, CLAUDE_CODE_MESSAGING_TOKEN,
  CLAUDE_CODE_SESSION_ID, CLAUDE_CODE_REMOTE_SESSION_ID, CLAUDECODE, AI_AGENT and GITHUB_ACTIONS in the same command. Do not
  install Playwright. Stop only what you started.
- No pull request, no tag, no push to main or to another area's branch, no force-push. Small commits, pushed to your branch.
- Take what you fixed out of docs/follow-ups.md; put in only what you decided to leave, with the reason.

## Before you say it is done
`cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test`, the e2e scripts that meet your screens (several
at once where they do not depend on each other), and one last walk through the whole area with fresh eyes as a stranger to
it. Commit before-and-after pictures nowhere; describe them. Your report: what you found, what you changed and why, what you
measured, what is not checked, what you left. Short and plain. Do not say it is polished: say what a critic would still say.
