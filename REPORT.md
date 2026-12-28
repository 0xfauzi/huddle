# Issue 21: saying what one is about to edit (first pictures)

Work in progress on `claude/new-intent`. These are pictures of the running application: two real daemons (alice and
bob, a clone of acme/api each), their Claude Code sessions, Chromium, and once the real Claude Code 2.1.358.

## What the measurement decided

20 real Claude Code sessions (Sonnet 5.6 and Opus 5.6, 12 coding tasks on a clone of this repository, every hook
recorded) edited 76 files:

- 75 of the 76 were read before their first edit, a median 37 s before it (p25 22 s, p75 57 s, longest 80 s).
- No edit was named in a todo list or plan first (0 of 76): a plan gives nothing.
- A pre-edit hook runs 0.08 s before the post-edit hook: nothing gained by adding one.
- Only 46% of the files read were then edited: a read is too weak to announce, but it is the right moment to be told.

Today's warning reaches a Claude Code agent never, and another agent only at its next prompt, after both have edited.
So the automatic form: an edit holds the file (20 minutes after the session's last edit of it), and a teammate's
session that reads or edits a held file is told at that hook, once per file and pair of sessions. The explicit form
(`editing` tool: files or a folder, for some minutes, let go) is second.

## Pictures

- `report-intent/day-1440-light.png`, `day-1440-dark.png`: alice's project day. bob's session's row says
  "Editing lib.rs on feat-x until 17:58"; the grey thread joins it to alice's session that turned to the file, with an
  open ring on hers (expected: it may change it too) and the words "bob's work-api-claude edits it until 17:58".
- `report-intent/day-720-light.png`: narrow, words only (no thread, as overlaps on a narrow page).
- `report-intent/bob-own-1440-light.png`: bob's own session: "Teammates see it editing lib.rs until 17:56. Let go".
- `report-intent/agent-context.png`: the one line alice's agent is given at its first read.
- `report-intent/terminal-alice-real-claude.png`: the real Claude Code, asked to change src/lib.rs while bob's session
  holds it: it read the file, said bob is editing it, did not edit, and asked alice whether to check with bob first.

## Found so far

- With the default inbound policy (hold), the agent is not given the other session's name or branch (as the existing
  overlap note), so the real Claude Code said it could not tell which of bob's sessions to write to.
- A session only a few seconds old is a dot at now on the day: no thread is drawn until it has run a little.
