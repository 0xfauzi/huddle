# Two-person test: a joined Claude Code session

The exit test of Phase 4 (DESIGN.md, "Joined sessions"): two people on two computers share one real Claude Code
session.

Most of it is already checked. On 2026-12-21 a real Claude Code 2.1.353 session on Linux was hosted and joined with
both people's daemons on one computer (DESIGN.md, "Checked against real Claude Code"), and what did not hold was fixed
or written down. This runbook covers only what still needs two computers:

- a real network between two machines (different networks, not one box);
- the confirmation windows on macOS and Windows (the Linux run used the debug build's stand-in window);
- direct mode into Claude Code on macOS and Windows (on Windows the post needs the session's peer token, read without
  documentation; it was only compiled there);
- model behaviour on the models the host really uses (the Linux run used haiku, and sonnet for one turn).

- **Who:** the user (the host, on computer H) and a teammate (the guest, on computer G). Both have Claude Code
  installed and signed in on their own accounts. Use two different networks if you can (for example home Wi-Fi and a
  phone hotspot).
- **Time:** duration not measured.
- **Rule:** never paste a team link, a key or a code into a chat where others can read it. Send the team link to the
  guest privately; read keys and codes aloud or show them in person.
- **Window rule:** a computer opens at most 3 confirmation windows per 10 minutes. If a command says "Three
  confirmation windows were opened here in the last 10 minutes", wait and run it again; that is not a failure.

In the commands, replace `<host>` and `<guest>` with the names you each choose in step 1, `<owner/repo>` with the GitHub
repository of the clone H will run Claude Code in, and `<session>` with the session's name from step 4. H keeps two
terminals open: terminal 1 runs Claude Code, terminal 2 runs `huddle host`. G keeps two: terminal A runs `huddle
join-session`, terminal B is for other commands.

## Claims and where they stand

Checked on 2026-12-21 against Claude Code 2.1.353 on Linux, one computer, once each:

- **U1** checked: after `! huddle turn CODE`, Claude answers the frame with no further prompt.
- **U2** partly checked: `CLAUDE_CODE_SESSION_ID` is set for a shell-mode command. That a code typed in the wrong
  session is refused there was not run against the real program.
- **U3** checked: the Stop payload carries `last_assistant_message`; the guest saw every reply.
- **U4** partly: haiku and sonnet acted on a forwarded frame; neither named the guest. Other models: step 7 here.
- **U5** did not hold as written: Claude Code shows a peer message in full after "Another Claude session sent a
  message:", with its own paragraph saying it did not come from the user, not as a dim one-line preview. The post
  starts a turn when idle (checked).
- **U6** checked: `UserPromptSubmit` runs for an inbox message, and its `prompt` is exactly the posted text.
- **U7** checked: messages posted while a permission dialog was up waited in the queue and did not answer it (posted
  by hand in Huddle's format; Huddle itself waits for the session to be idle, so its posts never met the dialog).
- **U8** checked: a post-tool `continue: false` ends the turn after the call already running; Esc was not needed.
- **U9** did not hold: no Stop hook runs after such a halt. Fixed: the daemon now counts the halting post-tool hook as
  the end of the turn (`tests/e2e/joined.py`, step 4b).
- **U10** not checked: two computers on different networks. Steps 1 to 6 here.

Also found and fixed: the name `huddle who` shows (the session's title) could not be used to join; `huddle host` now
prints the name to join by. After a halt, haiku refused a re-passed driver's prompts; the drive frame now says the
host passed the right again, and the session's prompt hook says so once to the model. Checked in a short real run
(DESIGN.md, "After a halt, the model") only on haiku, once, with stand-in hooks printing Huddle's texts: step 8 here
checks it through Huddle itself on the host's own model.

Not run with the real program, but needing no second computer: forward-mode pass and take with prompts waiting, a take
while a direct prompt is being written, the gate while a guest drives, and the "daemon stopped" and "daemon cannot
start" gate cases. Run them on one computer if needed; they are not part of this runbook.

## Steps

Each step says who runs it, the command, what each side shows, and a result line. Fill in each result line as `pass`,
`fail` or `not run`, and add what you saw when it differs from what is written.

### 0. Install (both)

On H and on G (needs git and a Rust toolchain), from the branch the user names:

```sh
git clone https://github.com/0xfauzi/huddle
cd huddle
git checkout <branch>
cargo install --path . --locked
huddle --version
claude --version
```

- Pass if both print a version. Write all four lines in the report.

Result: ______

### 1. Team (H, then G). Checks U10.

H: `huddle init --as <host>` then `huddle link`, and sends the link to G privately. G: `huddle join <link> --as
<guest>`. Both: `huddle team`.

- Pass if each computer lists both machines as online within 2 minutes. If not, run `huddle doctor` on both and
  attach the output.

Result: ______

### 2. Project (H, then both)

H, in the clone Claude Code will run in: `git remote get-url origin` gives `<owner/repo>`. Then `huddle project create
web --repo <owner/repo>` and `huddle project add web <guest>`. Both: `huddle project`.

- Pass if both list `web` with both people.

Result: ______

### 3. Verify (both). Window 1 on each computer. Checks U10 and each system's window.

Both, at about the same time: `huddle verify <other person's name>`. Read the 12 words to each other by voice and
check they are the same; each confirms in the window on their own screen, typing the code their own terminal shows.

- Pass if both say verified. Write down each computer's system and what the window looked like (title, buttons, whether
  it came to the front). Fail if the words differ: stop and report it.

Result: ______ (H window: ______ G window: ______)

### 4. A session to share (H, then G)

H, terminal 1, in the clone: `claude`, then a first prompt such as `say hello and list the files here`. H, terminal 2:
`huddle who`, and reads the session's name on the Claude Code line: that is `<session>` for steps 5 and 6. G, terminal
B: `huddle watch --person <host>`.

- Pass if G sees H's session's events (start, prompt, tool, stop rows; no text) within a minute.

Result: ______

### 5. Grant (H). Window 2 on H.

H: `huddle grant <guest> watch-full --session <session> --for 2h`, and confirms. G: `huddle grants`.

- Pass if G lists a live `watch-full` grant from `<host>`.

Result: ______

### 6. Host and join (H, then G). Checks U10.

H, terminal 2: `huddle host <session>`. It prints `Teammates ... can join with `huddle join-session <host>/<name>``.
Use that name, which can differ from the one `huddle who` showed. G, terminal A: `huddle join-session <host>/<name>`.
Then H types another prompt in Claude Code, for example `read README.md and summarize it in two lines`.

- G shows: `Joined <host>'s session ...`, then `full prompt`, `full tool` rows and `[reply] Claude in ...`.
- Pass if G sees the join line, the prompt, the tool calls and the reply.

Result: ______

### 7. Forward a suggestion (G, then H). Checks U4 on H's model.

G types a suggestion in terminal A, for example `look at the README and suggest one improvement`. H sees `suggestion
from <guest> [CODE]` in terminal 2 and types `! huddle turn CODE` in Claude Code.

- Record: the model H uses (`/model` shows it), whether Claude acted on the suggestion, and whether it named the guest.

Result: ______ (model: ______ acted: ______ named the guest: ______)

### 8. Direct mode, take and pass again (H and G). Window 3 on H. Checks direct mode on H's system and model.

H sets Claude Code's permission mode first (Shift+Tab; Claude Code 2.1.353 starts in auto mode) and notes which. H,
terminal 2: `pass <guest> --direct`, and confirms. G types:

```
one at a time, run: ls, then git status, then git log -5, then wc -l on every file in src
```

- Expected on H: Claude Code shows "Another Claude session sent a message:" with the `<huddle-drive ...>` text, and
  starts a turn.

While it runs, H types `take` in terminal 2.

- Expected on H: the turn ends after its running tool call, showing `Huddle: <host> took back the driver right, so
  this turn was ended here. ...`

Without typing anything in Claude Code, H waits 10 minutes after window 1 if needed, then types `pass <guest> --direct`
again and confirms. G types `run git branch and tell me which branch this is`.

- Expected: the prompt goes in at once (H does not need to type a prompt first), and Claude runs it.
- Record: whether Claude ran it or refused it as possibly stale (as haiku did before Huddle's prompt hook said the
  right was passed again), with its exact reply. Record whether H was asked for permission for any call, and in which mode.

Then H types `take` again, and any prompt of their own in Claude Code (terminal 2 shows `your own prompt cleared the
halt`).

Result: ______ (system: ______ model: ______ mode: ______ ran after re-pass: ______)

### 9. The record across machines (H and G)

G: `huddle approvals export --out guest.json` and `huddle endpoint`; G sends `guest.json` to H and reads the endpoint
aloud. H: `huddle approvals export --out host.json`, then

```sh
huddle approvals verify --file host.json --witness guest.json --guest <guest>=<G's endpoint>
```

- Pass if it exits 0 and lists each released turn. Attach its `--json` output.

Result: ______

### 10. Clean up (both)

H types `end` in terminal 2 (G's view ends), and closes Claude Code. Both: `huddle revoke --all`.

Result: ______

## Reporting

Fill in this template as a plain text file and give it to the user's Claude Code session. Remove any team link before
sharing it. Do not include keys other than G's endpoint in step 9.

```
Two-person test report
Date:
H: OS and version:                       G: OS and version:
H: huddle --version:                     G: huddle --version:
H: claude --version:                     G: claude --version:
Networks (same Wi-Fi, different networks, VPN):

Step results (pass / fail / not run, and what was seen):
 0:
 1:  U10:
 2:
 3:  H window:   G window:
 4:
 5:
 6:  U10:
 7:  model:   acted:   named the guest:
 8:  system:   model:   mode:   ran after re-pass:
 9:
10:

Exact text Claude Code showed:
 step 7 (the start of Claude's answer):
 step 8 (the message line, the halt line, and Claude's reply after the re-pass):

huddle doctor on H:

huddle doctor on G:

Anything unexpected:
```
