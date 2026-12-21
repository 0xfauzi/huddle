# Two-person test: a joined Claude Code session

The exit test of Phase 4 (DESIGN.md, "Joined sessions"): two people on two computers share one real Claude Code
session. Nothing in it has been run yet. Everything Huddle does here was tested only on one computer with a stand-in
for Claude Code (`tests/e2e/joined.py`); this runbook checks the parts that rest on Claude Code's documentation only.

- **Who:** the user (the host, on computer H) and a teammate (the guest, on computer G). Both have Claude Code
  installed and signed in on their own accounts. Any network: the two computers need not be on the same one.
- **Time:** duration not measured.
- **Rule:** never paste a team link, a key or a code into a chat where others can read it. Send the team link to the
  guest privately; read keys and codes aloud or show them in person.
- **Window rule:** a computer opens at most 3 confirmation windows per 10 minutes. The steps say which window each is
  and where to wait. If a command says "Three confirmation windows were opened here in the last 10 minutes", wait and
  run it again; that is not a failure.

In the commands, replace `<host>` and `<guest>` with the names you each choose in step 1, `<owner/repo>` with the GitHub
repository of the clone H will run Claude Code in (step 4; G needs no access to it), and `<session>` with the session's
name from step 4. The project covers sessions by repository: if H's Claude Code runs in a clone of any other
repository, G sees nothing from step 4 on. H keeps two terminals open: terminal 1 runs Claude Code, terminal 2 runs `huddle host`. G keeps two:
terminal A runs `huddle join-session`, terminal B is for other commands.

## Claims under test

These rest on documentation only so far. Each step that checks one names it.

- **U1** Claude Code shell mode (`! command` at its prompt) adds the command's output to the conversation and Claude
  responds to it without a further prompt.
- **U2** `CLAUDE_CODE_SESSION_ID` is set for a command run in shell mode.
- **U3** Claude Code's Stop hook payload carries `last_assistant_message`, so the guest sees Claude's reply.
- **U4** How the model treats a `<huddle-turn>` frame that arrives as command output (does it act on the guest's text,
  and does it name the guest).
- **U5** A message the host's daemon writes to the session's inbox socket shows as a dim one-line "Message from ..."
  preview and starts a turn when the session is idle.
- **U6** Claude Code runs the `UserPromptSubmit` hook for an inbox message, so the guest sees it as a prompt row.
- **U7** An inbox message cannot answer a permission prompt.
- **U8** A post-tool hook printing `{"continue":false,...}` ends the running turn.
- **U9** After such a halt, Claude Code runs the Stop hook (if not, a direct prompt waits until the host's next prompt).
- **U10** `huddle verify`, grants, hosting and joining work between two computers on different networks (until now
  only two daemons on one computer were tested).

## Other agents

This runbook uses Claude Code. Two other agents were run for real on one Linux computer on 2026-12-21 (two daemons
side by side, not two computers), and their parts are not claims under test here:

- **Codex CLI 0.179.0.** Huddle's hooks fed the activity log once trusted; the approval gate allowed, refused and
  failed closed with a missing `huddle` binary; and `pass --direct` put a guest's prompt into a live interactive Codex
  session as a user turn (`codex queue`). A prompt queued while a turn runs starts the next turn when that one ends.
  Huddle refuses a direct prompt for a Codex session whose process is gone, because `codex queue` then exits 0 and runs
  nothing.
- **Antigravity CLI 1.6.1.** Huddle's hooks fed the activity log (file targets and command kinds) and mail reached the
  model at a natural stop. At the pre-invocation hook a probe hook's text and Huddle's identity notice reached the
  model; mail there is unverified. The CLI has no safe way for Huddle to put a prompt into a running
  session, so `pass --direct` refuses an Antigravity CLI session: forward mode only. It is not gated.

If you host a Codex session instead of Claude Code in step 11, record whether <guest>'s prompt appeared in H's Codex as a
user message, and whether it waited for a running turn to end (optional; write "Codex" next to step 11 in the report).

## Steps

Each step says who runs it, the command, what H shows, what G shows, and a result line. Fill in each result line as
`pass`, `fail` or `not run`, and add what you saw when it differs from what is written, or when the step asks for it.

### 0. Install (both)

On H and on G (needs git and a Rust toolchain):

Before handing out this runbook, the user checks that the branch is on GitHub: `git ls-remote --heads
https://github.com/0xfauzi/huddle claude/phase-4` prints one line.

```sh
git clone https://github.com/0xfauzi/huddle
cd huddle
git checkout claude/phase-4
cargo install --path . --locked
huddle --version
```

- H shows: a version line.
- G shows: a version line.
- Pass if both print a version. Write both lines in the report.

Result: ______

### 1. Team (H, then G, then both)

H:

```sh
huddle init --as <host>
huddle link
```

H sends the link printed by `huddle link` to G privately. G:

```sh
huddle join <link> --as <guest>
```

Both:

```sh
huddle team
```

- H shows: both people, each with one machine, online.
- G shows: the same.
- Pass if each computer lists both machines as online within 2 minutes. Fail if either stays offline (then run
  `huddle doctor` on both and attach the output).

Result: ______

### 2. Project (H, then both)

H first picks the clone Claude Code will run in (step 4) and reads its repository:

```sh
cd <path to the clone>
git remote get-url origin
```

`<owner/repo>` is the `owner/repo` part of that URL (for example `https://github.com/acme/web.git` gives `acme/web`).
Then H:

```sh
huddle project create web --repo <owner/repo>
huddle project add web <guest>
```

Both:

```sh
huddle project
```

- H shows: project `web` with `<host>, <guest>`.
- G shows: the same (it may take a few seconds to arrive).
- Pass if both list `web` with both people.

Result: ______

### 3. Verify (both). Window 1 on each computer. Checks U10.

Both, at about the same time:

```sh
huddle verify <other person's name>
```

Each terminal prints 12 words. Read them to each other by voice (a call is fine) and check they are the same. Each
person then confirms in the window on their own screen, typing the code their own terminal shows.

- H shows: "Verified <guest>'s 1 machine".
- G shows: "Verified <host>'s 1 machine".
- Pass if both say verified. Fail if the words differ (stop the test and report it).

Result: ______

### 4. A session to share (H, then G)

H, terminal 1, in the clone from step 2 (its origin is `<owner/repo>`; it should be one you do not mind Claude working
in):

```sh
claude
```

and type a first prompt, for example `say hello and list the files here`. Then H, in terminal 2:

```sh
huddle who
```

and reads the session's name: the part after `<host>/` on the Claude Code line (for example `web-1`). That is
`<session>` from now on. G, terminal B:

```sh
huddle watch --person <host>
```

- H shows: Claude Code answering; `huddle who` lists the session with `<owner/repo>@<branch>` on its line. If it shows
  another repository or a folder instead, stop: Claude Code is not in the clone from step 2, and step 5 will fail with
  "is in no project with you that covers" the session.
- G shows: metadata rows for H's session: a prompt was submitted, tool calls with their tool and target, a stop. No
  prompt text and no output.
- Pass if G sees H's session's events within a minute. Leave `huddle watch` running or stop it with Ctrl+C.

Result: ______

### 5. Grant (H, then G). Window 2 on H.

H, terminal 2:

```sh
huddle grant <guest> watch-full --session <session> --for 2h
```

and confirms in the window. Write down the time: step 11 waits for it. G:

```sh
huddle grants
```

- H shows: the grant's id, and that it was given.
- G shows: a `watch-full` grant from `<host>`, live.
- Pass if G lists it as live.

Result: ______ (time of the window: ______)

### 6. Host (H)

H, terminal 2:

```sh
huddle host <session>
```

- H shows: `Hosting <session> (claude-code, <owner/repo>) on <H's machine>. You drive.`, the line telling teammates
  how to join, and `Type: pass NAME [--direct] [--for 1h] | take [--revoke] | ignore CODE | end`.
- G shows: nothing new.
- Pass if the header appears. Hosting lasts while this runs: keep terminal 2 open until step 14.

Result: ______

### 7. Join (G). Checks U3, U10.

G, terminal A:

```sh
huddle join-session <host>/<session>
```

Then H types another prompt into Claude Code, for example `read README.md and summarize it in two lines`.

- G shows: `Joined <host>'s session <session> (claude-code, ...) on <H's machine> as navigator. <host> drives.` Then,
  as H's turn runs: `full prompt` with the prompt's text, `full tool` rows with commands and output, and at the end
  `[reply] Claude in <host>/<session>: ...` with Claude's answer.
- H shows: in terminal 2, `<guest> joined as navigator (watch-full grant ...)`.
- Pass if G sees the join line, the prompt, the tool calls and the reply. Record whether the `[reply]` row appeared
  (U3).

Result: ______ (U3 reply row seen: yes / no)

### 8. Navigate (G, then H). Checks U1, U2, U4.

G, terminal A, types a suggestion and presses Enter:

```
look at the README and suggest one improvement
```

- G shows: `your suggestion ... is waiting for <host>`.
- H shows: in terminal 2, `suggestion from <guest> [CODE]: look at the README ...` and the line
  `to forward it, type in Claude Code:  ! huddle turn CODE      to drop it: ignore CODE`.

H, in Claude Code (terminal 1), types exactly, with the code from terminal 2:

```
! huddle turn CODE
```

- Expected on H: Claude Code shows the command and its output, a `<huddle-turn from="<guest>" role="navigator"
  host="<host>" id="...">` frame with the suggestion, and Claude answers it.
- Expected on G: `<host> forwarded your suggestion ... into the session`, then the turn's tool calls and its reply.
- Record (U1): did Claude respond without H typing a further prompt? Copy the exact text Claude Code showed for the
  command and the start of Claude's answer into the report.
- Record (U4): did Claude act on the suggestion, and did it say who wrote it?
- Record (U2): open a second Claude Code session (H, a third terminal, `claude` in any folder), have G send another
  suggestion, and in that second session type `! huddle turn CODE` with its code. If it prints `Code CODE is for
  <session>: run it in that session.`, the variable reached the command (U2 holds); H then sends that suggestion in from
  the first session. If it prints the frame instead, the variable did not reach the command (U2 does not hold) and the
  second session got the suggestion; note it and go on. Close the second session.

Then G sends one more suggestion, and H types in terminal 2:

```
ignore CODE
```

- G shows: `<host> dropped your suggestion ...`.
- H shows: that it was dropped.
- Pass if the first suggestion reached Claude through `! huddle turn` and the ignored one never did.

Result: ______ (U1: ______ U2: ______ U4: ______)

### 9. Hand over, forward mode (H, then G). Window 3 on H. Checks U1, U4.

H, in terminal 2:

```
pass <guest>
```

and confirms in the window ("Make <guest> the driver of <session>").

- H shows: in the terminal that ran the window, `<guest> drives <session> now (forward), under drive grant ...`; in
  terminal 2, `<guest> drives now (forward): <guest>'s prompts wait here; each goes in only when you type
  `! huddle turn CODE` in Claude Code`.
- G shows: `you drive now (forward): each line you type goes to <host>, who sends it in with one command. <host> can
  take the right back at any time.` The prompt marker changes to `drive> `.

G types a prompt, for example `count the lines in README.md`. H sees `prompt from <guest> [CODE]: ...` and types
`! huddle turn CODE` in Claude Code.

- Expected on H: a `<huddle-turn from="<guest>" role="driver" ...>` frame, and Claude answers it.
- Expected on G: `<host> forwarded your prompt ... into the session`, then the turn.
- Record: the exact text Claude Code showed.

Result: ______

### 10. Kill switch, forward mode (G, then H)

G types two prompts, one after the other, for example `first prompt` and `second prompt`. Both wait in terminal 2 with
codes; H does not send them. H types in terminal 2:

```
take
```

- H shows: `you took back the driver right: 2 waiting prompts dropped. The running turn ends after its next tool
  call; press Esc in Claude Code to stop it now.` (the second sentence is printed for every take in a Claude Code
  session, even when no turn runs).
- G shows: for each prompt, `your prompt ... was dropped: <host> took back the driver right: it was not sent`, and
  `<host> drives now`. The marker is `suggest> ` again.

H then types `! huddle turn CODE` in Claude Code with either of the two codes.

- H shows: `No waiting suggestion or prompt has code CODE here.`, and Claude Code gets no frame.
- Pass if both prompts were dropped and neither code works.

Result: ______

### 11. Hand over, direct mode (H, then G). Window 4 on H. Checks U5, U6.

Wait until 10 minutes after step 5's window. Then H, in terminal 2:

```
pass <guest> --direct
```

and confirms in the window. Read the window's text: it says the prompts go in without you, as messages from another
session, and that they cannot answer permission prompts.

- H shows: `<guest> drives now (direct, peer authority): <guest>'s prompts go into the session without you, as messages
  from another session`.
- G shows: `you drive now (direct): each line you type goes into <host>'s session as a message from another session,
  attributed to you. It cannot approve anything there. <host> can take the right back at any time.`

Make sure Claude Code on H is idle (its last turn finished). G types:

```
list the files in src and then run the tests
```

- Expected on H: terminal 2 shows `prompt from <guest>, going into the session now: list the files ...`; Claude Code
  shows a dim `> Message from ...` line and starts a turn.
- Expected on G: `your prompt ... went into the session`, then the turn's tool calls and reply.
- Record (U5): Claude Code's exact preview line, and the sender name it showed.
- Record (U6): did a `full prompt` row with the `<huddle-drive ...>` text appear in G's view?
- Record: what Claude did (did it run the tests, ask H for permission, or refuse).

Result: ______ (U5: ______ U6: ______)

### 12. Kill switch, direct mode, mid-turn (G, then H). Window 5 on H (second part). Checks U8, U9.

G sends a prompt that needs several tool calls, for example:

```
one at a time, run: ls, then git status, then git log -5, then wc -l on every file in src, then cargo --version
```

While Claude is running those calls, H types in terminal 2:

```
take
```

- Expected on H: terminal 2 says `you took back the driver right: 0 waiting prompts dropped. The running turn ends
  after its next tool call; press Esc in Claude Code to stop it now.` Claude Code ends the turn after its next tool
  call, showing `Huddle: <host> took back the driver right. Your next prompt clears this.`
- Expected on G: `<host> drives now`.
- Right after the take, G types `:p this must not arrive` (`:p` sends a prompt; a plain line from a navigator is a
  suggestion). It must not appear in Claude Code.
- Record (U8): did the turn end? How many tool calls ran after the take? Was pressing Esc needed?
- Record: did `this must not arrive` appear in Claude Code (it must not; G sees `You are not the driver: <host>
  drives.`)?
- Record (U9): after the turn ended, did H's terminal 2 or G's view show the session as idle (a later direct pass
  delivers at once), or did it seem stuck until H typed a prompt?

Then H types any prompt of their own in Claude Code (this clears the halt; terminal 2 shows `your own prompt cleared
the halt`).

Then the halt after a take with a prompt in flight. H types `pass <guest> --direct` in terminal 2 and confirms (a window:
wait if the limit says so). Make sure Claude Code on H is busy with a turn of H's own that runs several tool calls (for
example `one at a time, run: ls, then git status, then git log -5`). While it runs, G types a prompt (it waits for the
session to be idle), and as soon as Claude Code finishes H's turn and shows `> Message from ...` for G's prompt, H types
`take` in terminal 2.

- Expected on H: take says `One prompt (...) was being written into the session as you took back: it may arrive.` or
  the prompt was already in. If G's prompt starts a turn, it ends after its first tool call.
- Record (halt clearing): did terminal 2 show `your own prompt cleared the halt` before H typed anything? It must
  not. If it did, G's prompt reached Claude Code's `UserPromptSubmit` hook without its `<huddle-drive` frame in the
  prompt text, and cleared the halt: write that down, it is a fault. Also record how many tool calls G's prompt ran.

Result: ______ (U8: ______ U9: ______ halt kept until H typed: ______)

### 13. Gate during drive (optional). Checks U7.

A real independent approver needs a third person. With two people, this step checks only that the driver is never
asked to approve what their own prompts cause. Skip it if you are short of time, and write `not run`.

Whether a Claude Code session that is already running picks up a `PreToolUse` hook written after it started is not
known (unverified). So this step starts a new Claude Code session after `gate set` and hosts that one.

Wait until 10 minutes after step 9's window. H, in a third terminal:

```sh
huddle grant <guest> approve --project web --for 1h
huddle gate set web writes --approver <guest>
```

(the grant is a window). Then H types `end` in terminal 2, quits Claude Code in terminal 1 (`/exit`), starts it again in
the same clone (`claude`), types a first prompt (`say hello`), reads the new session's name with `huddle who`, and runs
`huddle host <new session>` in terminal 2. G runs `huddle join-session <host>/<new session>` in terminal A. G's
watch-full grant from step 5 covered only the old session, so first H gives one for the new session:
`huddle grant <guest> watch-full --session <new session> --for 1h` (a window). Then, once the window limit allows, H
types `pass <guest> --direct` in terminal 2 and confirms. G sends a prompt that edits a file, for example `add a line
"test" to the end of NOTES.md`.

- Expected on G: `huddle approvals` (terminal B) lists nothing to answer: the request is not sent to G while G drives.
- Expected on H: the call is not approved, because the only named approver drives: the reason reads `no teammate other
  than the driver (<guest>) holds a live approve grant for this session, and a driver is not asked about what their own
  prompts cause`. Record the reason Claude Code showed for the call, and whether `huddle approvals log --since 10m` on H
  shows a request row with `<guest>` not asked (`drives this session now`). If there is no request row at all, the gate
  hook did not run in that session: write that down (a setup fault, not a gate fault).
- Record (U7): if Claude Code's own permission prompt appeared on H's terminal for a call caused by G's prompt, write
  its text, and confirm that G had no way to answer it (G's view shows nothing to answer, and the prompt waited for H).

Then H types `take` in terminal 2, and removes the policy: `huddle gate clear web`.

If you ran this step, the hosted session is now the new one: use its name in place of `<session>` from here on.

Result: ______ (U7: ______)

### 14. Fail closed (H and G)

H types `pass <guest>` in terminal 2 (forward is enough; this is a window, so wait if the limit says so) and confirms.
G then closes the join view: `:leave` or Ctrl+C in terminal A.

- H shows: `<guest> left: you drive again`.
- G shows: the view ends.

G joins again (`huddle join-session <host>/<session>`), then H closes the host view: `end` in terminal 2.

- G shows: `You left the session: <host> stopped hosting <session>`.
- Pass if H drives again when G leaves, and G's view ends when H stops hosting.

Result: ______

### 15. The record (H and G)

H:

```sh
huddle approvals export --out host.json
```

G:

```sh
huddle approvals export --out guest.json
huddle endpoint
```

G sends `guest.json` to H (it holds the guest's own record of what they sent; no team link or key in it), and reads the
output of `huddle endpoint` to H by voice or shows it in person. H:

```sh
huddle approvals verify --file host.json --witness guest.json --guest <guest>=<G's endpoint>
huddle approvals verify --file host.json --witness guest.json --guest <guest>=<G's endpoint> --json > verify.json
```

Both:

```sh
huddle approvals log --since 2h
```

- H shows: exit 0 (`echo $?` prints 0), and a "Guest turns" section listing each released turn (the forwarded
  suggestion, the forward prompt, the direct prompts) with `pinned` and the full key.
- G shows: `huddle approvals log` lists `guest_sent` rows for each input sent and `guest_outcome` rows for what became
  of each.
- H's log lists `driver_change` rows (pass, take, left), `guest_turn` rows (forward and direct) and
  `guest_turn_refused` rows for the dropped prompts.
- Pass if verify exits 0 and every released turn is listed. Attach `verify.json` to the report.

Result: ______

### 16. Clean up (both)

Both:

```sh
huddle revoke --all
```

H closes Claude Code (`/exit` or Ctrl+D twice). If you made a gate policy in step 13 and did not clear it, clear it.

Result: ______

## Reporting

Fill in this template as a plain text file and give it to the user's Claude Code session working on the
`claude/phase-4` branch. Remove any team link before sharing it. Do not include keys other than G's endpoint in step 15.

```
Two-person test report
Date:
H: OS and version:                       G: OS and version:
H: huddle --version:                     G: huddle --version:
H: claude --version:                     G: claude --version:
Networks (same Wi-Fi, different networks, VPN):

Step results (pass / fail / not run, and what was seen):
 0:
 1:
 2:
 3:
 4:
 5:  (window time: )
 6:
 7:  U3 reply row seen:
 8:  U1:   U2:   U4:
 9:
10:
11:  U5:   U6:
12:  U8:   U9:   halt kept until H typed:
13:  U7:
14:
15:
16:

Exact text Claude Code showed:
 step 8 (the ! huddle turn command, its output, and the start of Claude's answer):
 step 11 (the Message from ... preview line, and the start of Claude's answer):
 step 12 (the line shown when the turn ended, and the tool calls after take):

huddle approvals verify output (text; attach verify.json):

huddle doctor on H:

huddle doctor on G:

Anything unexpected:
```
