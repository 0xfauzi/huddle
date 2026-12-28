# Issue 21: telling an agent that a teammate's session is changing a file (second pictures)

Work in progress on `claude/new-intent`. Pictures of the running application, at deviceScaleFactor 2: two real
daemons (alice and bob, a clone of acme/api each), their Claude Code sessions, Chromium, and the real Claude Code
2.1.358.

## What changed since the first pictures

1. **The notice says what Huddle saw.** No end time that nobody gave: "bob's session on xps changed src/lib.rs in
   acme/api 2 minutes ago, on another branch than yours (main)". A time ahead appears only when a session said one
   with the `editing` tool ("said it is about to edit files in docs/ in acme/api, for about 9 more minutes").
2. **It informs and does not stop work.** It names both branches (or, when the teammate's messages are held, only
   whether they differ) and says what is asked: "Nothing is locked and you need not wait. If your change could clash
   with theirs, tell them what you are changing (send_message to ...) and go on."
3. **The agent can write to that one session.** When the teammate's messages are held, the session's name and branch
   (text the teammate chose) are still left out. The address is `bob/~3Q4341J4@xps`: the last 8 characters of the
   session's activity id. Huddle made that id (a ULID). A peer's id that is not a ULID gives no handle, so no text a
   person chose passes as one. `send_message` resolves it to that session, and bob's Huddle holds the message for him
   like any other from alice (checked in the e2e).
4. **The drawing says each fact once.** Where the two rows stand together and ran together long enough, the existing
   mark for one file in two sessions (`D.stitch`, unchanged) carries the words. It now stands at least 14 px from the
   now line, and both of its ends are always joined. Otherwise (narrow, rows apart, sessions seconds old) only the row
   of the session that turned to the file says it. A teammate's holding row no longer repeats it. A session that has
   ended shows no hold.
5. **At 720 alice's own row says it:** "lib.rs: bob's work-api-claude changed it at 18:19, on feat-x".

## How the wording was chosen (measured)

`claude -p` in alice's clone with Huddle's hooks and tools, two cases, 4 runs each per model:

| case | model | told | went on | wrote to bob | stopped to ask |
|---|---|---|---|---|---|
| harmless comment line, bob on another branch | Sonnet 5.6 | 8/8 | 8/8 | 0/8 | 0/8 |
| harmless comment line, bob on another branch | Opus 5.6 | 4/4 | 4/4 | 0/4 | 0/4 |
| rewrite the function bob just changed, same branch | Sonnet 5.6 | 8/8 | 8/8 | 8/8 | 0/8 |
| rewrite the function bob just changed, same branch | Opus 5.6 | 4/4 | 4/4 | 4/4 | 0/4 |

That is 24 runs, two rounds for Sonnet. In 2 of the first 8 Sonnet runs the notice had no branches: the session's
first hook came before its MCP server had registered it. The branch is now read from the hook's own folder, and the
second round had it in 8 of 8. The earlier wording ("is editing ... for about 21 more minutes ... agree with them who
changes what, or ask your user") made the one interactive session it was tried on stop and ask its person. With the
new wording, the real interactive session went on to the edit (`terminal-alice-real-claude.png`). The old wording was
not rerun 8 times, so that comparison is one run against 24.

## Pictures (report-intent/)

- `day-1440-light.png`, `day-1440-dark.png`: alice's project day; the mark between bob's work-api-claude and alice's
  api-claude says "bob's work-api-claude changed it at 18:35, on feat-x", once. In this run alice's real Claude Code
  session (api-claude-2) also turned to the file; its row says it in words.
- `day-720-light.png`: narrow: alice's own row says it.
- `bob-own-1440-light.png`: bob's page: his row "Teammates are told it changed lib.rs. Let go"; the mark says
  "alice's api-claude turned to it at ...".
- `bob-folder-said.png`: a folder said ahead with the tool (alice's `docs/`), seen by bob's worktree session that read
  docs/guide.md.
- `three-sessions-long-path.png`, `three-sessions-720.png`: three sessions on one file (bob's, two of alice's) and a long
  path.
- `said-1-minute.png`, `said-just-run-out.png`: bob said main.rs for one minute; a minute later it is gone.
- `agent-context.png`: the line alice's agent is given, both cases.
- `agent-replies.png`: what the person reads at the end of the turn, both cases.
- `terminal-alice-real-claude.png`: the real Claude Code, interactive: told, and went on to the edit.

## Still open

- A row shows at most two held files in words, then "and N more".
- When the mark for one held file stands, it takes the row's words away, a second held file's line included.
- The wording was measured on two small cases in one repository; a long session with many files was not measured.
