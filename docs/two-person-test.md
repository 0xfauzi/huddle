# Two-person test: a joined Claude Code session, and a live session

The exit test of Phase 4 (DESIGN.md, "Joined sessions"): two people on two computers share one real Claude Code
session. Steps L1 to L8 add the live session (DESIGN.md, "Live sessions"): the host and the guest work in one Claude Code
(or Codex) session from their own pages. Step D asks whether the desktop apps can take part.

Most of it is already checked. On 2026-12-21 a real Claude Code 2.1.353 session on Linux was hosted and joined with
both people's daemons on one computer (DESIGN.md, "Checked against real Claude Code"), and what did not hold was fixed
or written down. The fixes made after that run were tested against Huddle's fake Claude Code only, not the real
program. This runbook covers what still needs two computers, and keeps the steps for cases never run with the real
program (steps 9 to 12), which one computer is enough for:

- a real network between two machines (different networks, not one box);
- the confirmation windows on macOS and Windows (the Linux run used the debug build's stand-in window);
- direct mode into Claude Code on macOS and Windows (on Windows the post needs the session's peer token, read without
  documentation; it was only compiled there);
- model behaviour on the models the host really uses (the Linux run used a small model, and a larger one for one
  turn).

- **Who:** the user (the host, on computer H) and a teammate (the guest, on computer G). Both have Claude Code
  installed and signed in on their own accounts. Use two different networks if you can (for example home Wi-Fi and a
  phone hotspot).
- **Time:** duration not measured.
- **Rule:** never paste a team link, a key or a code into a chat where others can read it. Send the team link to the
  guest privately; read keys and codes aloud or show them in person.
- **Window rule:** a computer opens at most 3 confirmation windows per 10 minutes that nobody confirmed (left
  unanswered, closed, or given a wrong code); a window you confirm with its code, or cancel, does not count. If a
  command says "Three confirmation windows were opened here in the last 10 minutes", wait and run it again; that is
  not a failure, but write it down.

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
- **U4** partly: a small and a larger model both acted on a forwarded frame; neither named the guest. Other models:
  step 7 here.
- **U5** did not hold as written: Claude Code shows a peer message in full after "Another Claude session sent a
  message:", with its own paragraph saying it did not come from the user, not as a dim one-line preview. The post
  starts a turn when idle (checked).
- **U6** checked: `UserPromptSubmit` runs for an inbox message, and its `prompt` is exactly the posted text.
- **U7** checked: messages posted while a permission dialog was up waited in the queue and did not answer it (posted
  by hand in Huddle's format; Huddle itself waits for the session to be idle, so its posts never met the dialog).
- **U8** checked: a post-tool `continue: false` ends the turn after the call already running; Esc was not needed.
- **U9** did not hold: no Stop hook runs after such a halt. Changed: the daemon now counts the halting post-tool hook
  as the end of the turn. Tested against the fake Claude Code only (`tests/e2e/joined.py`, step 4b); step 8 here runs
  it with the real program.
- **U10** not checked: two computers on different networks. Steps 1 to 6 here.

Also found and changed (each change tested against the fake Claude Code only): the name `huddle who` shows (the
session's title) could not be used to join; `huddle host` now prints the name to join by. After a halt, a small model
refused a re-passed driver's prompts; the drive frame now says the host passed the right again, and the session's
prompt hook says so to the model on each drive prompt after a direct pass. The hook's line was checked in a short real
run (DESIGN.md, "After a halt, the model") only on a small model, once, with stand-in hooks printing Huddle's texts:
step 8 here checks it through Huddle itself on the host's own model.

Found in review and changed: a turn a session cron starts runs `UserPromptSubmit` with the cron's text as `prompt` and
the same keys as a typed prompt, so a cron a driver set up could have cleared a halt as if the host had typed. No
prompt clears a halt now; the host runs `resume` in `huddle host` (or `huddle resume`). Step 8 checks it.

Not run with the real program, and needing no second computer: forward-mode pass and take with prompts waiting (steps 9
and 10), the gate while a guest drives (step 11), the driver right coming back when the guest leaves or hosting ends
(step 12), a take while a direct prompt is being written, and the "daemon stopped" and "daemon cannot start" gate
cases (DESIGN.md, "Approval gate").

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

Each step says who runs it, the command, what each side shows, and a result line. Fill in each result line as `pass`,
`fail` or `not run`, and add what you saw when it differs from what is written.

### 0. Install (both)

**First choice: the install script**, when the user has published a release (the user names its version, `<version>`,
for example `v0.1.0`). The repository is public: download the script from the branch the user names, read it, then
run it:

```sh
curl -fsSLO https://raw.githubusercontent.com/0xfauzi/huddle/<branch>/install.sh
sh install.sh <version>
```

On Windows, in PowerShell:

```powershell
Invoke-WebRequest https://raw.githubusercontent.com/0xfauzi/huddle/<branch>/install.ps1 -OutFile install.ps1
powershell -ExecutionPolicy Bypass -File install.ps1 -Version <version>
```

The script picks the archive for the computer, downloads it and its checksum from the release, checks the checksum
before unpacking, and puts
`huddle` in `~/.local/bin` (Windows: `%LOCALAPPDATA%\Programs\huddle`). It says whether that folder is on your PATH and
changes nothing else. If it says the folder is not on PATH, do what it prints and open a new terminal. A release still
in draft is not found; a test release (`v0.1.0-rc.1`) must be named, since "latest" skips it. install.sh was
tried against the real releases on Linux; install.ps1 was not tried against one by hand. The release build runs both
scripts on GitHub's machines against a local copy of a release (install.sh on Linux, install.ps1 on Windows in
PowerShell 5.1 and 7), not on a person's desktop.

The builds are not signed. What to expect the first time:

- macOS: a download by the script (curl) is not marked as downloaded from the internet, so Gatekeeper should not
  stop it (unverified). An archive downloaded in a browser is marked: the first run of `huddle` is then refused with
  a message that Apple could not check it for malicious software. Open System Settings, Privacy & Security, scroll to
  Security, and click "Open Anyway" for huddle, then run it again and confirm. (Apple's support pages describe this
  for apps; the exact wording for a command-line program was not seen: unverified.) Or, in Terminal, remove the mark:
  `xattr -d com.apple.quarantine ~/.local/bin/huddle`.
- Windows: Microsoft Defender SmartScreen checks files that carry the "downloaded from the internet" mark, which
  browsers add. A file the script downloads should not carry it (unverified). If Windows shows "Windows protected your
  PC", click "More info", then "Run anyway". If Smart App Control is on (Windows 11), it can block an unsigned program
  with no way to run it anyway; then build from source, or ask the user. None of this was seen on a real Windows
  computer: unverified.

**Without a release: an archive at hand.** The release workflow run by hand on a branch (Actions, "release", "Run
workflow") keeps each computer's archive and checksum as that run's artifacts. Download the one for your computer
(`huddle-aarch64-apple-darwin` on an Apple silicon Mac, `huddle-x86_64-unknown-linux-musl` on most Linux computers;
GitHub asks you to sign in), then `sh install.sh --file ~/Downloads/huddle-aarch64-apple-darwin.zip`: it checks the
archive against its checksum and installs it as above. Not yet run on macOS or Windows.

**Last choice: build from source** (needs git and a Rust toolchain), from the branch the user names:

```sh
git clone https://github.com/0xfauzi/huddle
cd huddle
git checkout <branch>
cargo install --path . --locked
```

Then, either way:

```sh
huddle --version
claude --version
huddle doctor
```

- Pass if both print a version. Write all four version lines in the report, and which way you installed.
- `huddle doctor` checks this computer and changes nothing on it. Before step 1 it says the daemon is not running and
  there is no team: that is expected (`huddle init` and `huddle join` start it). Huddle uses no public relay: if the
  two computers are not on the same network or a VPN, H needs the team's own relay (an
  [iroh relay](https://github.com/n0-computer/iroh/tree/main/iroh-relay) both computers reach) before step 1. Once in
  a team, the Network section's relay line should say `ok ... answers as a relay`; a `PROBLEM` line there says why not
  (for example, a proxy that refuses the relay) and what to do.
- Later, to learn whether Claude Code's desktop app (or an editor extension) runs Huddle's hooks: send one prompt
  there, then run `huddle doctor`. Each agent's section shows its last hook event (`last event`) and, where the
  hooks say so, which program hosted the session (`hosted by`). No event from that agent after the prompt means its hooks did not
  run.

Result: ______

### 1. Team (H, then G). Checks U10.

H: `huddle init <team> --as <host> --relay <the relay's address>` (or `--no-relay` on the same network or a VPN)
then
`huddle link`, and sends the link to G privately. G: `huddle join <link> --as
<guest>`. Both: `huddle team`.

- Pass if each computer lists both machines as online within 2 minutes. If not, run `huddle doctor --peer <the other
  person>` on both: it dials the other person's machines and says whether they answered, and its relay line says
  whether each computer reaches the team's relay. Attach both reports (`huddle doctor --report` writes one to
  `~/huddle-doctor.txt`).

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

H sets Claude Code's permission mode first (Shift+Tab; Claude Code 2.1.353 started in auto mode in Huddle's test
environment) and notes which. H, terminal 2: `pass <guest> --direct`; the window names the mode if the session's hooks
said it is auto or bypassPermissions. H confirms. G types:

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
- Record: whether Claude ran it or refused it as possibly stale (as a small model did before Huddle's prompt hook said
  the right was passed again), with its exact reply. Record whether H was asked for permission for any call, and in
  which mode.

Then H types `take` again, and a prompt of their own in Claude Code that runs a tool, for example `run ls`.

- Expected: the call runs and the turn ends after it with the same `Huddle: ...` halt line: no prompt clears a halt.

H types `resume` in terminal 2 (it prints `... runs tool calls again: the halt is cleared.`) and the same prompt again.

- Expected: the prompt runs with no halt.
- Optional, H: if `huddle setup` set Huddle's status line (it does only when Claude Code had none; `huddle doctor`
  says which), the line under Claude Code's prompt shows `huddle: on | <guest> joined | ...`: `<guest> drives
  (direct)` after the pass, `you drive | halted: run huddle resume` after the take, and no `halted` after `resume`. It
  refreshes every 5 seconds. Record what it showed, or "no status line".

Result: ______ (system: ______ model: ______ mode: ______ ran after re-pass: ______ halted until resume: ______)

### 9. Hand over, forward mode (H, then G). A window on H. Checks U1, U4.

H, in terminal 2:

```
pass <guest>
```

and confirms in the window ("Make <guest> the driver of <session>"); wait first if the window limit says so.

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

- H shows: `You drive <session> again: <guest> can no longer send prompts into it. 2 waiting prompts were dropped.`, and
  that the running turn ends after its next tool call until H runs `huddle resume` (printed for every take in a Claude
  Code session, even when no turn runs).
- G shows: for each prompt, `your prompt ... was dropped: <host> took back the driver right: it was not sent`, and
  `<host> drives now`. The marker is `suggest> ` again.

H then types `! huddle turn CODE` in Claude Code with either of the two codes.

- H shows: `No waiting suggestion or prompt has code CODE here.`, and Claude Code gets no frame.
- Pass if both prompts were dropped and neither code works.

H types `resume` in terminal 2 before going on.

Result: ______

### 11. Gate during drive (optional). Checks U7.

A real independent approver needs a third person. With two people, this step checks only that the driver is never
asked to approve what their own prompts cause. Skip it if you are short of time, and write `not run`.

A hook written into the user settings file while a session runs was seen to be used from its next turn (DESIGN.md,
"Approval gate"); this step starts a new Claude Code session after `gate set` anyway, and hosts that one.

H, in a third terminal:

```sh
huddle grant <guest> approve --project web --for 1h
huddle gate set web writes --approver <guest>
```

(the grant is a window). Then H types `end` in terminal 2, quits Claude Code in terminal 1 (`/exit`), starts it again in
the same clone (`claude`), types a first prompt (`say hello`), and runs `huddle host <new session>` in terminal 2 with
the name `huddle who` shows; use the name `huddle host` prints to join. G's watch-full grant from step 5 covered only
the old session, so first H gives one for the new session: `huddle grant <guest> watch-full --session <new session>
--for 1h` (a window). G runs `huddle join-session <host>/<name>` in terminal A. Then, once the window limit allows, H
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

Then H types `take` and `resume` in terminal 2, and removes the policy: `huddle gate clear web`.

If you ran this step, the hosted session is now the new one: use its name in place of `<session>` from here on.

Result: ______ (U7: ______)

### 12. The driver right comes back (H and G)

H types `pass <guest>` in terminal 2 (forward is enough; this is a window, so wait if the limit says so) and confirms.
G then closes the join view: `:leave` or Ctrl+C in terminal A.

- H shows: `<guest> left: you drive again`.
- G shows: the view ends.

G joins again (`huddle join-session <host>/<session>`), then H closes the host view: `end` in terminal 2.

- G shows: `You left the session: <host> stopped hosting <session>`.
- Pass if H drives again when G leaves, and G's view ends when H stops hosting.

H runs `huddle host <session>` again in terminal 2 for the next step, and G joins again.

Result: ______

### 13. The record across machines (H and G)

G: `huddle approvals export --out guest.json` and `huddle endpoint`; G sends `guest.json` to H and reads the endpoint
aloud. H: `huddle approvals export --out host.json`, then

```sh
huddle approvals verify --file host.json --witness guest.json --guest <guest>=<G's endpoint>
```

- Pass if it exits 0 and lists each released turn. Attach its `--json` output.

Result: ______

### L. The live session (H and G)

What was checked on one Linux computer (DESIGN.md, "Live sessions", "Run as two people"): the steps below, with both
people's daemons and pages on that one computer and the debug build's stand-in window. What this part adds: a real
network between the two pages' daemons, the windows and the browsers of real systems, and the host's own model.
Run it after step 13 or on its own after steps 0 to 5 (a watch-full grant for `<guest>` over the session is needed).
Use a session with a few turns before it goes live: a guest who joins sees them (step L2).

#### L1. Go live from the page (H). A window on H.

H, terminal 1: in Claude Code, a prompt such as `say hello` (if the session from step 4 has ended, start one).
Terminal 2: `huddle page`. The browser opens H's page.

- Expect, on the session: "Open in a terminal. Type /exit there to go live." Then type `/exit` in Claude Code, press
  "Check again". The box then says "People who join see it from its start (N earlier turns)" or "from now"; leave
  "from its start", and check that N is the number of turns the session had. Press "Go live". The page shows a code; type it into the window Huddle opens.
- Pass if the session turns live and the page has a box headed "What should Claude do?". Write down the window's look.

Result: ______

#### L2. Join from the page (G)

G: `huddle page`. On H's session, press "Join", then open the session.

- Pass if G's page shows the session, H's name, and a box whose button says "Suggest". If there is no "Join", write down
  what G's page says on that session, and use `huddle join-session <host>/<name> --web`, with the name H's page shows.
- Pass if G's page also shows the turns from before H went live (the `say hello` turn of L1): its prompt, Claude's
  reply and the tools it used, and no diff or file level for it.

Result: ______

#### L3. A suggestion, then the driver right (G, then H). A window on H.

G types a suggestion and presses "Suggest". H's page shows it with "Send to Claude" and "Not now"; H presses "Not now".
H presses "Let drive" beside G's name and types the code into the window.

- Pass if G's button then says "Send to Claude".

Result: ______

#### L4. Two turns of G's, one with a permission request (G, then H)

G sends `say which files are here`. Then G sends a prompt that needs permission in H's mode, for example `create a file
named from-<guest>.txt with the word hello in it`.

- Pass if both pages show Claude's reply to the first; the second shows "Allow once" on H's page only, and G's page
  shows the request with "Only <host> can answer"; after H presses "Allow once", the file exists on H's computer.
- Write down the time from G pressing send to the turn showing on H's page, and from Claude's reply on H's page to G's,
  as best you can tell (seconds are enough).

Result: ______ (send to H's page: ____ s; reply H to G: ____ s)

#### L5. Take back during a turn (G, then H)

G sends `run sleep 60 and then create late.txt` (H allows the command when asked). While it runs, H presses "Take
back".

- Pass if the command stops (no `late.txt` on H's computer after a minute), G's button says "Suggest" again, and G's next
  text waits on H's page as a suggestion and is not run.

Result: ______

#### L6. Opened twice (H)

H, terminal 1, in the same folder: `claude --resume`, choose this session from Claude Code's list, and type nothing.

- Pass if H's page says the session is also open somewhere else and that nothing is sent until it is closed. Type
  `/exit` there; pass if the warning goes.

Result: ______

#### L7. End and reopen (H)

H presses "End session".

- Pass if H's page shows `cd FOLDER && claude --resume ID` and G's page says the session ended. Run that command; ask
  Claude for something from the first turn of the session. Pass if every turn is in the conversation.

Result: ______

#### L8. Codex (optional, H and G)

H runs Codex in a terminal in the clone (not `--no-daemon`), trusts Huddle's hooks if Codex asks ("Trust all and
continue"), and sends a prompt there. Then L1 to L5 with Codex: going live needs no `/exit`, H's page says "Write in
your Codex terminal", G's prompts show in H's Codex terminal, and a request can be answered on H's page or in the
terminal. "End session" leaves the session in H's terminal.

Result: ______

### D. The desktop apps (H, and G if they have them)

Whether the Codex app and the Claude app (desktop) can take part is not known. On each computer that has them:

1. Send one prompt in the Codex app, and one in the Claude app (a Claude Code session there, in a folder of a project
   repository).
2. Run `huddle doctor`. In each agent's section, write down its last hook event (`last event`) and, where shown, which program
   hosted it.
3. `huddle page`: does each app's session show? Write down what its row says ("Go live", "Open in a terminal", or
   nothing).
4. For the Claude app's session: does "Go live" (after closing it in the app, if the page asks) start it, and can the app
   reopen it afterwards? For the Codex app's session: does "Go live" join it, and do G's turns show in the app?
5. From G's page, can G join either session?

Result: ______ (Codex app: seen ____ live ____ joined ____; Claude app: seen ____ live ____ reopened ____ joined ____)

### P. A workspace with no screen, and a passkey (optional: G in a remote workspace, H on a laptop)

Needs the team's own relay with an https name both reach (docs/relay-server.md); its confirm page is where G's
passkey is asked for. G's Huddle runs in a workspace (Codespaces, Coder, Ona and the others docs/workspaces.md names)
or has `screen = "no"` in `~/.huddle/config.toml`.

1. G: `huddle doctor` says, under Passkeys, that there is no passkey yet. On the Huddle page, Computer, press Add a
   passkey. The relay's page opens and the browser makes a passkey; it shows six words and stays open. G's Computer
   page says the passkey waits for a teammate, until when.
2. G reads the six words to H by voice. H: on the Team page, G's request shows six words. If they match, Bind it, and
   type the code shown beside it into Huddle's window. G's Computer page now says the passkey counts, bound by H.
   H's laptop must be known to have a screen: it is when H made the team (`huddle init` on H). If G made the team in
   the workspace, G's Computer page says nobody can bind a passkey and to make the team on a laptop: note it and stop.
3. H gates a command on G's approval (step 11). G: the call waits beside H's session on G's page; press Allow with
   your passkey, read the call on the relay's page, compare it with the Huddle page, Confirm. H's call runs. H:
   `huddle approvals verify` says the allow was confirmed with G's passkey, checked again.
4. G: Team, H, Give H more, Give. The relay's page names the right, the project and until when. H: `huddle grants`
   lists it.
5. G: in the workspace's terminal, `huddle grant H watch-full` is refused and says to do it on the Huddle page.
6. H: take G's approve grant back (`huddle revoke --to G --right approve`) while a call waits. G's page says, in place
   of Allow and Refuse, that H took back G's right, and when the call ends by itself.
7. G: Computer, Take it away. H: on the Team page, G's panel says a passkey of G's was taken away, by which computer.

Report what each relay page said, and anything on G's page that sent G to a terminal.

### 14. Clean up (both)

H types `end` in terminal 2 (G's view ends), and closes Claude Code. Both: `huddle revoke --all`.

Result: ______

## Reporting

Fill in this template as a plain text file and give it to the user's Claude Code session. Remove any team link before
sharing it. Do not include keys other than G's endpoint in step 13.

At the end, on each computer, run `huddle doctor --report`. It writes `~/huddle-doctor.txt`: the same report it
prints, with paths under your home folder shortened to `~`, no keys beyond the short machine id Huddle already shows,
no prompts or file contents, and no account name or email. It does name the team, its people and their machines. Read
it, then paste each one under "huddle doctor on H" and "huddle doctor on G" below (or attach the two files).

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
 8:  system:   model:   mode:   ran after re-pass:   halted until resume:   status line:
 9:
10:
11:  U7:
12:
13:
L1:  H window:
L2:  Join shown:
L3:
L4:  send to H's page: ____ s   reply H to G: ____ s
L5:
L6:
L7:  every turn there:
L8:  Codex:
D:   Codex app:   Claude app:
14:

Exact text Claude Code showed:
 step 7 (the start of Claude's answer):
 step 8 (the message line, the halt line, and Claude's reply after the re-pass):
 step 9 (the huddle-turn frame and the start of Claude's answer):
 step 11 (the reason Claude Code showed for the gated call):

huddle doctor on H (the whole of ~/huddle-doctor.txt):

huddle doctor on G (the whole of ~/huddle-doctor.txt):

Anything unexpected:
```
