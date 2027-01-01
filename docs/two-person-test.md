# Two-person test: two people, two computers, one Claude Code session

What the tests cannot say: how it goes between two real computers, with real windows, a real network and the real
Claude Code. It walks the way in of [get-started.md](get-started.md) (steps 0 to 8, all in the page), then what is
still to try beside it: a session opened twice, Codex, the desktop apps, a computer with no screen, and the session
joined from a terminal. Do steps 0 to 8 first; each part after them stands alone.

- **Who:** the host, on computer H, and the guest, on computer G. H has Claude Code installed and signed in. G needs
  only Huddle. Use two different networks once, if you can (then a VPN both are on, or a relay of your own).
- **Time:** not measured with two people. Steps 1 to 3 took the tests 8 seconds with both on one computer.
- **Rule:** the invitation lets in whoever opens it first. Send it where only the guest reads, and never paste a code
  into a chat.
- **Window rule:** a computer opens at most 3 confirmation windows per 10 minutes that nobody confirmed (left
  unanswered, closed, or given a wrong code). If Huddle says "Three confirmation windows were opened here in the last
  10 minutes", wait; that is not a failure, but write it down.

In quotes: what the page shows. `<host>` and `<guest>` stand for the names you type in steps 1 and 3, `<project>` for the
project Huddle makes (named after the repository), `<session>` for the session's name, at the top left of its page.

## What is checked already, and what is not

Steps 1 to 8 were walked on 2027-01-01 on Linux, both people on one computer, with the debug build's stand-in window
and a stand-in for Claude Code: what the pages say here was read on them. Three things were not part of that walk: the
network turned off (step 6), `late.txt` (step 5, a command that ran for 30 seconds was stopped instead), and `claude
--continue` (step 8). Not checked by anyone yet:

- two computers on different networks;
- the windows on macOS and Windows, and the browser a person really uses;
- a guest's turns with the host's own model, settings and permission mode, for longer than a few minutes.

The terminal part (T1 to T8) was run with a real Claude Code 2.1.353 on one Linux computer on 2026-12-21 (DESIGN.md,
"Checked against real Claude Code"). What that run found was changed and then tested against a stand-in only; steps T3
to T7 run those changes with the real program.

## Steps

Fill in each result line as `pass`, `fail` or `not run`, and add what you saw when it differs from what is written.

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
- `huddle doctor` checks this computer and changes nothing on it. Before step 1 it says there is no team: that
  is expected. Huddle uses no public relay: if the two computers are not on the same network or a VPN, H needs the
  team's own relay (docs/relay-server.md) before step 1. Once in a team, the Network section's relay line should say `ok ... answers as a relay`; a `PROBLEM` line there says why not
  (for example, a proxy that refuses the relay) and what to do.
- Later, to learn whether Claude Code's desktop app (or an editor extension) runs Huddle's hooks: send one prompt
  there, then run `huddle doctor`. Each agent's section shows its last hook event (`last event`) and, where the
  hooks say so, which program hosted the session (`hosted by`). No event from that agent after the prompt means its hooks did not
  run.

Result: ______

### 1. Start a session (H). One window.

H: `huddle page`. Type your name, press "Start a session". The page names a folder Claude Code worked in; choose the
clone to work in. Leave "write to Claude too". Choose "on my network", or "somewhere else" and the VPN or relay you
share. Press "Start, and get the invitation", and type the code into the window Huddle opens.

- If the page says "This repository has no address yet.", give the address it is cloned from; the window then names it.
- Pass if one window is all it took, and the session opens by itself with "The person you invited" under your line.
- Write down what the window looked like (title, buttons, whether it came to the front), and the seconds from
  confirming to the session.

Result: ______ (window: ______ seconds: ______)

### 2. Send the invitation (H)

H: "Copy the invitation", and send it to G privately. Everything in it is G's guide: say nothing else, and note what G
asks.

Result: ______ (G asked: ______)

### 3. Come in (G). No window.

G: install as step 0 if you have not, `huddle page`, then paste the whole message anywhere on the first screen (or press
"Open an invitation" and paste it there).

- Pass if G reads "<host> invites you into Claude Code." within 15 seconds, and what H sees of G and what is "Not
  shared". Type your name, press "Join as <guest>".
- Pass if G is in the session with no window and no code, and H's page says "<guest> came into <session>."
- If the page says the computer that made it did not answer: run `huddle doctor` on both and attach both reports
  (`huddle doctor --report`).

Result: ______ (seconds to read it: ______ seconds to join: ______)

### 4. Both write (H and G)

H sends `read README.md and say in two lines what this is`. While Claude works, G sends `which files are here?`.

- Pass if both pages show G's words under "Next" with "Take it out", and Claude answers them after H's turn, as G's.
- G writes another while Claude works and presses "Take it out": it goes, on both pages.
- G asks for something that needs permission in H's mode, for example `create from-<guest>.txt with the word hello`.
  Pass if "Allow once" shows on H's page only, G's says "Claude waits for <host> to allow", and after H presses it the
  file is on H's computer.
- Write down the seconds from G's send to the turn on H's page, and from Claude's reply on H's page to G's.

Result: ______ (send to H: ____ s; reply H to G: ____ s; model: ______ mode: ______)

### 5. Only watch, in the middle of a turn (G, then H)

G sends `run sleep 60 and then create late.txt`, and H allows the command. While it runs, H presses "Sees" in the band
under G's name.

- Pass if the command stops at once, there is no `late.txt` a minute later, both pages say the turn was stopped, and
  G's button says "Suggest to <host>".
- H presses "Writes to Claude" in the same band: G's button says "Send to Claude" again.

Result: ______

### 6. Away and back (G)

G reloads the page; then closes it, waits a minute, and opens it again (`huddle page`). Then G turns the network off for
a minute and on again. Then G presses "Leave", and "Join again".

- Pass if the reload brings G back into the session as it was. Half a minute after the page was closed, H's page says
  "left" beside G; G's new page then says G was in the session, and "Join" goes back into it, with every turn there.
- Write down what both pages said while the network was off, and whether G was back in without a press.

Result: ______

### 7. Is it really them? (H and G, by voice)

H presses "Check that this is <guest>". The same twelve words open on both pages. Read them to each other; if they match,
H presses "They all match" and types the code into the window.

- Pass if the words are the same and H's page says "You compared words with <guest>." If they differ: stop and report it.

Result: ______

### 8. End it, and go on alone (H)

H presses "End session", then "End it".

- Pass if both pages say who ended it and when, and G's says how long what they saw stays.
- H, in a terminal in that folder: `claude --continue`, and asks for something from the first turn. Pass if every turn,
  G's too, is in the conversation.

Result: ______

## More to try

### L1. A session you already have (H). A window on H.

H: `claude` in the clone, and a prompt. On the page, open that session: it says to close it in its terminal first. Type
`/exit` there, press "Check again", then "Go live", and type the code into the window. Then "Invite someone" or, where G
is in the team already, G joins from the project's day.

- Pass if G sees the turns from before it was live.

Result: ______

### L2. Opened twice (H)

With the session live, H runs `claude --resume` in the same folder, chooses this session and types nothing.

- Pass if H's page says the session is also open somewhere else and that nothing is sent until it is closed. Type
  `/exit` there; pass if the warning goes.

Result: ______

### L3. Codex (optional)

Huddle does not start Codex; it joins one that runs. H runs Codex in a terminal in the clone (not `--no-daemon`), trusts
Huddle's hooks if Codex asks ("Trust all and continue"), and sends a prompt there. Then "Go live" on that session's page
(no `/exit`), invite G, and steps 4 and 5: G's prompts show in H's Codex terminal, and a request can be answered on H's
page or in the terminal. "End session" leaves the session in H's terminal.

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
3. H gates a command on G's approval (step T6). G: the call waits beside H's session on G's page; press Allow with
   your passkey, read the call on the relay's page, compare it with the Huddle page, Confirm. H's call runs. H:
   `huddle approvals verify` says the allow was confirmed with G's passkey, checked again.
4. G: Team, H, Give H more, Give. The relay's page names the right, the project and until when. H: `huddle grants`
   lists it.
5. G: in the workspace's terminal, `huddle grant H watch-full` is refused and says to do it on the Huddle page.
6. H: take G's approve grant back (`huddle revoke --to G --right approve`) while a call waits. G's page says, in place
   of Allow and Refuse, that H took back G's right, and when the call ends by itself.
7. G: Computer, Take it away. H: on the Team page, G's panel says a passkey of G's was taken away, by which computer.

Report what each relay page said, and anything on G's page that sent G to a terminal.

## From a terminal: one person drives at a time

A session in Claude Code's own terminal, shared with `huddle host` and joined with `huddle join-session`: one person
drives, and the others suggest. It needs the team, the project and the compared words of steps 1 to 7. H keeps two
terminals open: terminal 1 runs Claude Code, terminal 2 runs `huddle host`. G keeps two: terminal A runs `huddle
join-session`, terminal B is for other commands. G's own Claude Code is not needed.

### T1. A session to share (H, then G). A window on H.

H, terminal 1, in the clone: `claude`, then a first prompt such as `say hello and list the files here`. Terminal 2:
`huddle who` names the session: that is `<session>` here. Then `huddle grant <guest> watch-full --session <session>
--for 2h`, and confirms. H: `huddle host <session>`. It prints `Teammates ... can join with `huddle join-session
<host>/<name>``: use that name, which can differ from the one `huddle who` showed. G, terminal A: that command. H types
another prompt in Claude Code.

- Pass if G sees the join line, the prompt, the tool calls and the reply.

Result: ______

### T2. Forward a suggestion (G, then H). Does H's model act on it?

G types a suggestion in terminal A, for example `look at the README and suggest one improvement`. H sees `suggestion
from <guest> [CODE]` in terminal 2 and types `! huddle turn CODE` in Claude Code.

- Record: the model H uses (`/model` shows it), whether Claude acted on the suggestion, and whether it named the guest.

Result: ______ (model: ______ acted: ______ named the guest: ______)

### T3. Direct mode, take and pass again (H and G). A window on H. Checks direct mode on H's system and model.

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

Without typing anything in Claude Code, H types `pass <guest> --direct`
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

### T4. Hand over, forward mode (H, then G). A window on H.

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

### T5. Kill switch, forward mode (G, then H)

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

### T6. Gate during drive (optional).

A real independent approver needs a third person. With two people, this step checks only that the driver is never
asked to approve what their own prompts cause. Skip it if you are short of time, and write `not run`.

A hook written into the user settings file while a session runs was seen to be used from its next turn (DESIGN.md,
"Approval gate"); this step starts a new Claude Code session after `gate set` anyway, and hosts that one.

H, in a third terminal:

```sh
huddle grant <guest> approve --project <project> --for 1h
huddle gate set <project> writes --approver <guest>
```

(the grant is a window). Then H types `end` in terminal 2, quits Claude Code in terminal 1 (`/exit`), starts it again in
the same clone (`claude`), types a first prompt (`say hello`), and runs `huddle host <new session>` in terminal 2 with
the name `huddle who` shows; use the name `huddle host` prints to join. G's watch-full grant from step T1 covered only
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
- Record: if Claude Code's own permission prompt appeared on H's terminal for a call caused by G's prompt, write
  its text, and confirm that G had no way to answer it (G's view shows nothing to answer, and the prompt waited for H).

Then H types `take` and `resume` in terminal 2, and removes the policy: `huddle gate clear <project>`.

If you ran this step, the hosted session is now the new one: use its name in place of `<session>` from here on.

Result: ______ (Claude Code's own prompt: ______)

### T7. The driver right comes back (H and G)

H types `pass <guest>` in terminal 2 (forward is enough; this is a window, so wait if the limit says so) and confirms.
G then closes the join view: `:leave` or Ctrl+C in terminal A.

- H shows: `<guest> left: you drive again`.
- G shows: the view ends.

G joins again (`huddle join-session <host>/<session>`), then H closes the host view: `end` in terminal 2.

- G shows: `You left the session: <host> stopped hosting <session>`.
- Pass if H drives again when G leaves, and G's view ends when H stops hosting.

H runs `huddle host <session>` again in terminal 2 for the next step, and G joins again.

Result: ______

### T8. The record across machines (H and G)

G: `huddle approvals export --out guest.json` and `huddle endpoint`; G sends `guest.json` to H and reads the endpoint
aloud. H: `huddle approvals export --out host.json`, then

```sh
huddle approvals verify --file host.json --witness guest.json --guest <guest>=<G's endpoint>
```

- Pass if it exits 0 and lists each released turn. Attach its `--json` output.

Result: ______

### T9. Clean up (both)

H types `end` in terminal 2 (G's view ends), and closes Claude Code. Both: `huddle revoke --all`.

Result: ______

## Reporting

Fill in this template as a plain text file. Remove any invitation or team link before sharing it. Do not include keys
other than G's endpoint in step T8.

At the end, on each computer, run `huddle doctor --report`. It writes `~/huddle-doctor.txt`: the same report it
prints, with paths under your home folder shortened to `~`, no keys beyond the short machine id Huddle already shows,
no prompts or file contents, and no account name or email. It does name the team, its people and their machines, and
lists what waited for you there: what kind of thing, who from, and when it began and stopped, never what it said. Read
it, then attach both.

```
Two-person test report
Date:
H: OS, browser and version:              G: OS, browser and version:
H: huddle --version:                     G: huddle --version:
H: claude --version:
Networks (same Wi-Fi, different networks, VPN, relay):

Step results (pass / fail / not run, and what was seen):
 0:
 1:  window:   seconds:
 2:  G asked:
 3:  seconds to read it:   seconds to join:
 4:  send to H's page: ____ s   reply H to G: ____ s   model:   mode:
 5:
 6:
 7:
 8:  every turn there:
L1:
L2:
L3:
D:   Codex app:   Claude app:
P:
T1:
T2:  model:   acted:   named the guest:
T3:  system:   model:   mode:   ran after re-pass:   halted until resume:
T4:
T5:
T6:  Claude Code's own prompt:
T7:
T8:

Exact text Claude Code showed:
 T2 (the start of Claude's answer):
 T3 (the message line, the halt line, and Claude's reply after the re-pass):
 T4 (the huddle-turn frame and the start of Claude's answer):
 T6 (the reason Claude Code showed for the gated call):

Where did either of you stop and not know what to do?

Anything unexpected:
```
