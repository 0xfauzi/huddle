# Huddle

Your coding agents, talking to your teammates' coding agents, kept apart by project. End-to-end encrypted, peer to
peer.

One small daemon per computer. Each agent session on a teammate's computer shows up (who, which repo and branch, busy
or idle, what it is doing right now) to the people who share a project with it, and any of their agents can message
it: Claude Code, Codex, Command Code, Cursor, Gemini CLI, Copilot CLI, Grok CLI, opencode, pi, DeepSeek Harness and
Reason. Messages land in the session that is open, and no server can read them.

Huddle is a fork of [Reason Network](https://github.com/reason-machines/reason-network). What it changes:

- **Projects.** Upstream shows every session to everyone in the team. Here a teammate's machine is told of a session,
  and can message it, only when a project lists the session's repository and both people are in that project.
- **No account, no website to sign in to.** You install the program (or build it), start a team on its page, and
  send teammates the link. People go by the name they join with. Nothing signs you in and nothing updates itself.

It does not connect to Reason Network builds.

## Get started

Two people, each on their own computer, from nothing to one Claude Code session they both work in. The words in
quotes are the page's buttons. Every step here was walked on Linux, two people on one computer
([docs/two-person-test.md](docs/two-person-test.md) has what is still to try on two).

**What each of you needs**

- **A way for the two computers to reach each other.** On the same network (one office, one home Wi-Fi) nothing more
  is needed. From two places, both of you turn on the same VPN, such as [Tailscale](https://tailscale.com), before
  you start, or the team gets a relay of its own ([How it works](#how-it-works)). Huddle uses no public relay and no
  public server, so without one of these two computers in two homes do not find each other.
- **The program.** With a release, the install script below. Until there is one: git and Rust 1.85 or later (from
  https://rustup.rs; on a Mac it asks for Apple's command line tools, on Windows for Microsoft's C++ build tools),
  and about 11 minutes for the build (measured on a 4-core Linux computer); or an archive someone gives you
  (`--file` below).
- **A browser** for the Huddle page, and on Linux zenity or kdialog, which show Huddle's confirmation windows.
- **Claude Code**, installed and signed in, on the computer of whoever runs the session. The other person needs it
  only for sessions of their own.

**1. Install (both).** With a release, the script picks the archive for your computer, checks its checksum, and puts
`huddle` in `~/.local/bin` (Windows: `%LOCALAPPDATA%\Programs\huddle`), with no administrator rights. Read it, then
run it:

```sh
curl -fsSLO https://raw.githubusercontent.com/0xfauzi/huddle/main/install.sh
sh install.sh                # the latest release; or name one: sh install.sh v0.1.0
```

```powershell
Invoke-WebRequest https://raw.githubusercontent.com/0xfauzi/huddle/main/install.ps1 -OutFile install.ps1
powershell -ExecutionPolicy Bypass -File install.ps1            # or -Version v0.1.0
```

No release has been published yet, so today the script says so and gives these two lines, which build Huddle and
open its page:

```sh
git clone https://github.com/0xfauzi/huddle && cd huddle
cargo install --locked --path . && huddle page
```

`cargo install` puts `huddle` in `~/.cargo/bin`, which rustup put on your PATH. If someone gives you the archive for
your computer (`huddle-<target>.tar.gz` and its `.sha256`, or the zip of a build's artifact from the repository's
Actions page), `sh install.sh --file huddle-<target>.tar.gz` checks it and installs it the same way. Builds are not
signed: docs/two-person-test.md, step 0, says what macOS and Windows may show the first time. install.ps1 is run by
the release build on GitHub's Windows machines; nobody has yet used Huddle on a Windows desktop.

**2. Start the team (you).** `huddle page` opens your Huddle page (on a computer with a desktop the install script
already did). Type your name, press "Start a team", name it, and choose how its computers connect: "We use a VPN,
such as Tailscale", or "None yet" on one network. Press "Connect Claude Code" and type the code the page shows into
the window Huddle opens. Then "Copy the link" (or `huddle link` in a terminal) and send it to your friend privately:
anyone with it can join.

**3. Your friend joins.** They install Huddle, run `huddle page`, type their name, press "Join a team", paste the link
(the whole `huddle join hd1-...` line is fine), and press "Join <team> as <name>". "Connect your agents" connects
their own Claude Code.

**4. A project (you).** Press "Make a project", name it, and type the repository the way its remote names it
(`owner/name`; a GitHub address works too). Press your friend's name under People and confirm in the window. Only
sessions in that repository are shared, and only with the people in the project.

**5. Compare words (both, by voice).** You: "Team", press your friend's name, "Compare words". Your friend: "Compare
words with <you>" on their page. Read the 12 words to each other; if they match, both press "They all match" and type
the code into the window. Nobody can be given a right over a session before this.

**6. Work in one session (you, then your friend).** In the project, press your friend's name at the top and, beside
"Watch your sessions in full", "Allow for 1 hour" (a window). Then "Start a session" (or "Start it" under "New
session"), type the folder of your clone the first time, and press "Start in <folder>" (a window): Huddle starts Claude
Code there, live from the start. To share a Claude Code session you already have open instead, type `/exit` in it,
run `huddle page` again, and press "Go live" on it.

Your friend presses "Open <project>" (if their page still shows the team), "Join" on the session, then "Open". What
they type is a suggestion: it waits on your page with "Send <friend>'s to Claude" and "Not now". "Let drive" (a window)
offers them the wheel, and once they press "Take it" they drive: their prompts then go in by themselves, and Claude
Code's permission requests still come only to you ("Allow once"). "Take back" makes you the driver again at once and
stops their running turn. "Leave" takes them out; "End session", then "End it", stops Claude Code. To go on alone in a
terminal afterwards, run `claude --continue` in that folder: every turn is there.

"Write to ..." beside a person sends them a message that shows on their page.

**The next day.** `huddle page` starts Huddle again where the computer has no login service (`huddle doctor` says),
and the team, projects and sessions are where you left them. A live session ends when Huddle stops (a restart,
`huddle stop`): its turns are kept, and "Go live" on it starts it again.

**Update.** Install again the same way (the script, `--file`, or `git pull` and the same `cargo install` line), then
`huddle stop`: the running Huddle goes on with the earlier copy until it stops, and the next `huddle` command or page
starts the new one. `huddle doctor` says when the running one is the earlier copy. Nothing updates itself.

**In a remote developer workspace** (a dev container, GitHub Codespaces, Coder, a server over SSH), the workspace's
start hook runs `huddle up`, which keeps Huddle's state where the workspace keeps files and starts it in the
background; you open the page through a forwarded port, and confirm trust on a computer of yours with a screen.
[docs/workspaces.md](docs/workspaces.md) has the steps for each product, the dev container feature
(`deploy/devcontainer/huddle`) and the Coder module (`deploy/coder`).

### The same from a terminal

Everything the page does, the `huddle` command does too. Start a team on your computer:

```sh
huddle init acme --as alex   # creates the team, wires up the agents found here, installs the background service
huddle link                  # prints: huddle join hd1-...
```

Send that line to a teammate. They install Huddle too, then run it:

```sh
huddle join hd1-... --as bob
```

Anyone with the link can join the team, so send it privately; `huddle link --new` replaces it. For another computer
of your own, use `huddle invite --me`.

Anyone in the team can take someone out, or one lost computer: on the Team page, or with
`huddle remove bob` (`bob/studio` for one computer). You confirm it in Huddle's window, and the team link changes.

At this point Alex and Bob are in the same team and see nothing of each other. That is the default. Sharing starts
with a project:

```sh
cd ~/code/api
huddle project create api          # a project for this repository, with you as its owner
huddle project add api bob carol   # you, bob and carol now see each other's sessions in it; nobody else does
huddle project                     # list projects, who is in each, and machines not in yet
```

Then ask any agent "who's on the network?", or tell it to ask a teammate's agent something.

## Projects

```sh
huddle project repo api acme/web       # a second repository in the same project
huddle project admin api bob           # bob may change the project too
huddle project remove api carol        # carol is no longer told of its sessions, and her messages are refused
huddle project archive api             # end it
```

- A session belongs to the projects that list its repository. A project created with `--repo '*'` covers every
  session of its members, including those outside any repository.
- Each machine enforces this itself: the machine a session runs on decides what to tell each teammate's machine, and
  refuses messages from machines outside the session's projects.
- Only a project's admins can change it, and every machine checks that on signatures. The creator is its owner and
  cannot be removed.
- A person is in a project with the machines they had when they were added. A machine they add later is let in by one
  of their own machines that is already in.
- Visible to the whole team: project names, their repositories and members. Not visible outside a project: its
  sessions, what they are doing, and messages.

How it is built, and its limits: [DESIGN.md](DESIGN.md#projects).

## Activity

```sh
huddle watch                              # what agent sessions are doing, from an hour ago on, as it happens
huddle watch --since 2h --person bob      # only bob's sessions, from two hours ago on
huddle watch --project api --json --once  # only sessions project api covers, one JSON object per line, then exit
huddle digest                             # what sessions did in the last day
huddle digest --since 1w --person bob --json
```

`--since` takes `30m`, `2h`, `1d` or `1w` (`watch` defaults to `1h`, `digest` to `1d`). `--project` and `--person` work
the same in both.

**What is captured.** Each agent session's hooks log five kinds of event: `start`, `prompt`, `tool`, `stop` and `end`.
A `prompt` event says only that a prompt was submitted. A `tool` event has the tool's name, its class (`read`, `edit`,
`write`, `shell`, `search`, `web`, `subagent`, `mcp`, `todo` or `other`) and a target: for a file tool, the file's
path relative to the repository root; for a shell tool, a command kind such as `git push`, `cargo test` or `other`.
Other classes have no target. Each event also has the session's name from before any title renamed it, the agent, the
repository and the time. Which agents send which events: [docs/agent-capabilities.md](docs/agent-capabilities.md#activity-capture-phase-1).

**What is never captured:** prompt text, command lines, file contents, tool output, search patterns, URLs and queries,
and paths outside the repository (such a call is logged with its class and no target). The names of files inside the
repository are kept, so a file name that says something sensitive is in the log.

**Watching in full.** For a session someone gave you a `watch-full` grant over ([Grants](#grants)), `huddle watch`
(without `--once`) also shows the prompt's text, the command, the tool's input and its output, as they happen, on lines
marked `full`. That content goes only to your machines the grant names, only while such a watch runs, and is never
stored on yours. (Your own machine keeps your own sessions' content for you: [History](#history).) On your machine, any program running as you can read it from the daemon, an agent's shell
tool included; `huddle watch` leaves it out in an agent's shell, but that is only a courtesy (DESIGN.md, "Watch in
full"). The session's owner gets a desktop notice when you start, and their `huddle watch` and
`huddle grants` show who is watching:

```
14:02:11 alex/api-claude (laptop) full tool Bash: command: cargo test; input: {"description":"run the tests"}; output: ok
14:02:15 bob (xps) started watching your session api-claude in full
```

**Who sees it.** The same rule as presence: your own machines see all of your sessions, and a teammate's machine sees
one of your sessions only where a project you are both in lists its repository. No other machine is sent anything. A
machine added later fetches the history it may see from each of your machines while that machine is online. A machine
that loses sight of a session (taken out of the project, or of the team) drops what it had.

**Overlap warnings.** When sessions of two different people edit or write the same file in the same repository within
`overlap_minutes` of each other, each machine that may see both notes one overlap for that pair of sessions and that
file. `huddle watch` prints it as

```
! overlap acme/api src/lib.rs: alex/api-claude (laptop) and bob/api-codex (desk), 14:02
```

and `huddle digest` lists it. A session on your machine is also told once, in its hook output at its next start or
prompt (`Huddle: bob (desk) also edited src/lib.rs in acme/api within the last 120 minutes.`). That is not a
message: nothing is sent. It follows your `inbound` setting for that person: none if you refuse their messages, and
without their session's name if you hold them (the default). Claude Code sessions are not told this way, because Huddle's Claude Code hooks print nothing.

**The digest** is worked out on your machine from the log, with no model call. Per person and per session: when it
ran, whether it ended, prompts, tool calls by class, command kinds, and the ten files it edited most; then overlaps.

**Settings**, in `~/.huddle/config.toml` (these are the defaults):

```toml
[activity]
capture = true          # log this machine's sessions
keep_days = 14          # how long events are kept, and how far back history is served
max_events = 50000      # events kept at most of this machine's, and as many of teammates'; the earliest go first
overlap_minutes = 120   # how close in time two edits of one file must be to count as an overlap
```

**Turning capture off.** Set `capture = false`. Each hook reads it, so the next hook logs nothing; run `huddle stop` so
the daemon reads it too. A value that can't be read also turns capture off. `huddle folder <path> off` keeps one
folder's sessions out of the log (and off the network). Events logged before you turned it off stay, here and on the
machines that already got them, until `keep_days` drops them.

**Measured cost** (`tests/e2e/activity_bench.py`, run 2026-12-20 in a Linux container with 4 CPUs (Intel Xeon
2.30GHz), release build, one run; other machines will differ):

- A Claude Code `PostToolUse` hook, run 200 times each way: median 16.53 ms with capture on, 16.10 ms with capture
  off.
- From the start of alex's hook to bob's `huddle watch --json` printing the event, both machines on this one box over
  the local network: median 8.01 ms, max 10.26 ms, n = 50, no timeouts.

Full output, and the debug build's: [DESIGN.md](DESIGN.md#measured).

## Grants

```sh
huddle grant bob watch-full --session api-claude --for 2h   # bob may watch that session of yours here, for 2 hours
huddle grant bob approve --project api                       # every session of yours in project api, for 1 hour
huddle grants                                                # what you gave and got (--all: those that ended today too)
huddle revoke 01J...                                         # take one back (or --to bob, --right drive, --all)
```

- Rights: `watch-full` (see the prompts, commands, file edits and tool output of those sessions), `approve` (answer
  their approval requests) and `drive` (send prompts into them). `watch-full` shows in `huddle watch` (see
  [Activity](#activity)) and lets bob join the session ([Joined sessions](#joined-sessions)), `approve` is used by
  [approvals](#approvals), and `drive` is what `huddle pass` (or the page's "Let drive") uses, giving one for the time
  it names when bob has none.
- Giving one needs bob's machine keys verified on this machine (`huddle verify bob`), a project you are both in that
  covers the session, and you at this computer: a window opens and asks for the code the terminal shows.
- A grant over one session is given on the machine that session runs on. It goes only to your machines and to bob's
  machines in the project, and ends when it expires, when either of you revokes it, or when bob or you leave the
  project or the team. Revoking needs no window.
- `--for` defaults to `1h`. The longest this machine allows is `[grants] max_hours` in `~/.huddle/config.toml`
  (default 8, at most 168).

How it is built, and its limits: [DESIGN.md](DESIGN.md#grants).

## Approvals

Some tool calls of your agent can wait for a named teammate's approval. You set a policy per project; your teammate
answers in a window on their own screen; every request and answer is kept in a signed record that anyone can check.

```sh
huddle grant bob approve --project web --for 8h               # bob may answer for your sessions in project web
huddle gate set web writes --approver bob                      # edits, writes, shell and MCP calls there wait for bob
huddle gate set web 'command:git push' 'path:migrations/**'    # or only some: rules with terms joined by +
huddle gate                                                    # what is gated here, and whether the hook is in place
huddle approvals answer                                        # bob, at his terminal: shows the call, opens the window
huddle approvals verify --since 7d                             # check this machine's record (exit 0 ok, 1 failures)
huddle gate off                                                # the way out: stop asking on this machine (recorded)
```

- **Setting a policy.** `huddle gate set PROJECT RULE...` takes rules such as `writes`, `all`, `class:shell`,
  `command:git push`, `path:migrations/**` or `tool:mcp__github__*`, terms joined by `+`. `--approver` names who may
  answer (repeat for more; none means anyone you gave an approve grant), `--wait` how long a call waits (30s to 9m,
  default 5m). It writes a `PreToolUse` entry into Claude Code's settings (and Codex's hooks) that blocks the call if
  the hook fails. `huddle gate clear PROJECT` takes a policy away.
- **`command:` rules are best effort.** They read the command line, not what it runs. Shells, `eval`, `xargs`,
  interpreters (`python3`, `perl`, `node`, ...), `awk`, `find -exec`, `$(...)` and a process started with a terminal
  match every `command:` rule, but any other program can still run `git push` itself (a build script, a `make`
  target, an npm script). Use `class:shell` to gate every shell call.
- **Which repository.** A call is judged in the repository of its working folder (as its `origin` URL names it), in
  every repository the session was seen in before, and in the repositories of the files and the `git -C` or `cd`
  folders it names.
- **What the approver sees.** A notification, then, after `huddle approvals answer`, the whole request on their
  terminal and in a window: whose session, the repository and folder, the rule, the deadline, the call (a diff for
  edits, the command for shell) and every field of its input exactly, with a request hash that the terminal shows too.
  Allow needs the code their terminal printed; Refuse needs none, and a note goes to your agent. `huddle approvals
  refuse ID --note "..."` refuses from the terminal.
- **What your agent sees.** Nothing on an allow: the call runs (your own permission prompt still applies). On a
  refusal, no answer within the wait, no teammate holding a live grant, or any error, the call is denied and the agent
  is told why, with the approver's note.
- **Checking the record.** `huddle approvals log` lists the rows. `huddle approvals export --out FILE` writes them
  signed, `--redact` without the inputs. `huddle approvals verify --file FILE` checks a bundle anywhere, with no
  daemon: the hash chain and seals, each allow's signature, the grant it was given under at the time, single use, the
  policy each request was judged under, and calls that ran changed, after a deny, or with no request. `--witness
  BOB.json` compares with the approver's own record, which catches answered requests cut from yours and an allow
  signed by a machine the approver's own team copy does not hold as theirs. `--approver bob=KEY` and `--team
  ID/FOUNDER` pin keys you know from elsewhere (the `machine`, `team.id` and `team.founder` of the approver's own
  export). Without a witness or a pinned key, only the record's own evidence says which machine is bob's, and the
  record's owner chose that evidence: verify warns of it and prints the full key that signed each allow.
- **Which agents.** Claude Code and Codex. With Claude Code 2.1.353 and with Codex 0.179.0, both on Linux, an
  approver's allow, a refusal and a missing `huddle` binary each did what they should (Claude Code also with no
  answer). Codex asks once to trust the gate's hook, and gates nothing until then. In Codex, what an agent writes
  later to a process it started (`write_stdin`) fires no pre-tool hook, by Codex's source (unverified at runtime): a
  process started with a terminal counts as matching every `command:` rule, and the approver is told that what is
  written to it later is not gated. Gemini CLI, Antigravity and Copilot CLI are not gated: their hooks do not block
  when the hook fails. In the Antigravity CLI 1.6.1 a hook's deny did block, but a hook that crashed or timed out let
  the call run, so a gate there could not be trusted. opencode and Cursor have no gate.
- **The boundary.** The gate runs on your machine, under your account. You, or any program running as you, your agent
  included, can remove the hook or the policy, turn hooks off, stop the daemon, or delete the record. What nobody on
  your machine can forge is the approver's signed answer, bound to that one call and its exact input. The record shows
  when the gate was off, as far as your machine can see it (`gate off`, the settings it watches, calls that ran with
  no request); it cannot show calls run while every hook was off. It is a control you place on your own agent and a
  record for others to check, not a lock against you.

How it is built, what `verify` proves and what it cannot: [DESIGN.md](DESIGN.md#approval-gate).

## Joined sessions

A teammate can join a session of yours and work in it with you: they see it in full and send you suggestions, which
reach the session only when you forward them, or, once you make them the driver, prompts. You are the host; they are a
guest. Built for Claude Code first; what it does for other agents is below.

```sh
huddle grant bob watch-full --session web-1 --for 2h   # you: bob may see that session in full (a window confirms it)
huddle host web-1                                      # you, in your own terminal: host it while this runs
huddle join-session alice/web-1                        # bob, on his machine: join it while this runs
! huddle turn K7QM                                     # you, typed into Claude Code: send in bob's suggestion K7QM
huddle ignore K7QM                                     # you: drop it instead (or `ignore K7QM` in the host view)
huddle pass bob [--direct] [--for 1h]                  # you: make bob the driver (a window confirms it)
huddle take [--revoke]                                 # you: take the driver right back at once (no window)
huddle resume                                          # you: let the session run tool calls again after a take
huddle approvals verify --file alice.json --witness bob.json --guest bob=KEY   # later: check the guest turns
```

**Forward mode** (the default after `huddle pass bob`). bob's prompts (`:p TEXT` in his view) wait in your host view
with a code, exactly like a navigator's suggestions, and nothing reaches the agent until you send it: in Claude Code you
type `! huddle turn CODE` at its prompt, which runs the command in Claude Code's shell mode and has Claude respond to
its output, a `<huddle-turn from="bob" ...>` frame naming who wrote it. The authority is your own keypress at your own
keyboard. For any other agent the host view says: run `huddle turn CODE` in a terminal and paste what it prints into
the agent yourself.

**Direct mode** (`huddle pass bob --direct`, which only the window can turn on, for that one pass). bob's prompts go in
by themselves whenever the session is idle, without you reading them first: this is peer authority, not yours. In
Claude Code each arrives as a message from another session, attributed to bob: Claude Code 2.1.353 shows it in full
under "Another Claude session sent a message:" with its own note that it did not come from you. It cannot answer your
permission prompts (checked with Claude Code 2.1.353), slash commands in it do not run (Claude Code's documentation),
and your permission mode and the approval gate still apply. Claude Code 2.1.353 started in auto permission mode in
our test environment, and auto mode can let a call run without asking you, so set the mode you want (Shift+Tab) before
you pass; the pass window names auto or bypassPermissions mode when the session's hooks report it. Codex takes direct
prompts through `codex queue` while its session runs (checked with a live Codex 0.179.0 session: each arrives as a
user turn, after the turn in progress). opencode and the Antigravity App also take direct prompts, by routes that are
unverified against a running session. The Antigravity CLI, Gemini CLI, Copilot, Cursor and other agents are forward
mode only.

- **Who can join.** Only a teammate whose machine holds a live watch-full grant for the session. A machine without one
  gets no answer from yours at all.
- **What a guest sees.** The session's prompts, tool calls and their output (as watch-full shows them), and Claude's
  reply at the end of each turn (only while you host). The host sees who joined.
- **Suggestions.** Each line a navigator types goes to your `huddle host` view, with a four-character code, and nowhere
  else: not to the other guests, not to the session. The guest is told whether you sent it in or dropped it.
- **Hosting lasts while `huddle host` runs.** It also ends when the session ends. A guest stays joined while their
  `huddle join-session` runs; they leave with `:leave`, Ctrl+C or the end of input, or when their grant ends.
- **Take needs no window, pass does.** `huddle pass` puts up the confirmation window. A computer opens at most 3
  windows per 10 minutes that nobody confirmed (unanswered, closed, or a wrong code); a window you confirmed with its
  code, or cancelled, does not count. `huddle take` (from any terminal, or `take` in the host view) makes you the driver again at
  once: every prompt of bob's not yet sent in is dropped, and a running Claude Code turn ends after its next tool call.
  `--revoke` also revokes bob's drive grant; bob gives it back with `:give-back`. It also comes back to you when bob
  leaves, his grant ends, hosting ends or your daemon restarts; if he drove a Claude Code session in direct mode, a
  running turn then ends after its next tool call too, and so does every later tool call in that session, yours
  included, until you run `huddle resume` (or `resume` in `huddle host`), send a turn in, or pass again. No prompt
  clears it: Claude Code also starts turns itself (a session cron, say) that its hooks cannot tell from yours. When you
  pass again in direct mode after such a halt, Huddle tells the session so (in each drive frame and through its prompt
  hook): in a real run on a small model, without the hook's line, the model refused the re-passed driver's prompts.
- **Which name to join by.** `huddle host` prints the name guests join by. Once Claude Code titles a session,
  `huddle who` shows the title, which never reaches teammates' activity logs, so a guest cannot join by it.
- **Text you can read.** A guest's text with characters a terminal does not show (direction overrides, zero-width or
  tag characters) is refused, so what your host view prints is what the agent gets.
- **The gate while a guest drives.** bob is not asked to approve the session's tool calls while he drives, and an
  answer of his is rejected; teammate approvers are unchanged.
- **Checking.** Each driver change and each prompt sent in is a row in your approval record, sealed by your machine,
  and each prompt carries bob's signature: `huddle approvals verify ... --guest bob=KEY` checks them.

To try it with a teammate on two computers, follow [docs/two-person-test.md](docs/two-person-test.md). How it is built,
what is signed, and what was checked against real Claude Code 2.1.353: [DESIGN.md](DESIGN.md#joined-sessions).

### Live sessions (Claude Code and Codex)

A live session is a joined session that everyone who joined sees as it happens, where Huddle puts turns in itself and
only you answer the agent's permission requests.

- **Claude Code**: Huddle runs Claude Code itself, resuming your session. Close the session in your own terminal
  first; Huddle refuses a session that is open anywhere else. You type your prompts in the page or your live view.
- **Codex**: keep working in your own Codex terminal. Huddle joins that session as one more client of Codex's
  app-server, so your guests' turns show in your terminal as they run, and you go on typing your own prompts there.
  This needs the terminal's app-server daemon (the default; not `--no-daemon`). It was run on Linux; macOS is
  unverified, and on Windows a Codex session stays in forward mode. When Huddle cannot join (no
  socket, the session not open there, another process owns it, a Codex that answers differently from the version
  Huddle was built for), it says why and offers forward mode (`huddle host SESSION`).

```sh
huddle grant bob watch-full --session web-1 --for 2h   # you, first: bob may see the session and join it (a window)
huddle page                       # you: your page; on the session, "Go live", then type its code into the window
huddle page                       # bob, on his machine: "Join" on your session, then open it
huddle live web-1                 # or you, from a terminal: a window confirms it; this terminal is your view of it
huddle join-session alice/web-1 --web   # or bob: join and open his page (without --web his terminal prints the stream)
huddle live status                # what is live here, with the name guests join by, and what this machine joined
huddle live end                   # end it: Claude Code prints the `claude --resume ID` that reopens it; Codex goes on in your terminal
```

A first live session, step by step, as it was run on one Linux computer with two people's daemons (Claude Code
2.1.354 on its smallest model, Chromium for both pages): alice ran `huddle page` and her open Claude Code session
showed "Open in a terminal. Type /exit there to go live."; she typed `/exit` in Claude Code, pressed "Check again",
then "Go live", and typed the code the page showed into Huddle's window. bob ran `huddle page` and pressed "Join" on
alice's session. His text went to alice as a suggestion until she pressed "Let drive" (another window); then his
prompts went in by themselves. A command Claude Code wanted to run waited with "Allow once" on alice's page only; bob's
page showed it without buttons. "Take back" stopped bob's running command at once, and his next text was a suggestion
again. "End session" ended it (the page shows no command; `huddle live end` in a terminal prints
`cd FOLDER && claude --resume ID`), and Claude Code reopened that way held every turn.
Measured there, with no network between the two people: from bob pressing send to the turn in Claude Code's
transcript, median 65 ms (57 to 91, 4 turns); from Claude's reply in the transcript to it on bob's page, median 85 ms
(61 to 88). Over a real network add the time between the two computers.

Until a session is live, bob's page offers "Join" on each running session of yours that he may watch in full: it
cannot yet tell a live session from one that is not, and joining one that is not live shows nothing new on the page.
A guest sees the session from its start. Each turn this computer kept from before it went live (see
[History](#history), up to the latest 2,000) goes to a guest when they join, newest first, with who sent it and when, the
prompt, the agent's last reply, each tool it used with its command or input and whether it worked, and the names of
changed files with line counts; everything since it went live comes as it happened. A tool's input is what the live
stream shows of it: for a file the agent wrote or edited, that is the text it wrote (up to 4,000 characters per tool
call), so it can hold parts of your files. Those texts get the same
treatment as the live stream (hidden characters marked, the same size limits, your home folder shown as `~`, file names
an activity row would hide left out and counted). Going live says how many earlier turns people who join will see. To
share a session only from now, run `huddle live web-1 --from-now`, or choose "from now" on the page before "Go live".
Only a guest who joined, whose watch-full grant for the session still holds, gets them, checked at each page sent; a
teammate who did not join gets nothing of them. A guest's own computer keeps what it got under its own `[history]
keep_days` (with `0`, only the open page has it). If your computer kept no history for the session, the guest's page
says so. The session's name for `huddle live` and
`join-session` is the one `huddle live status` and the page show (such as `web-claude`), not the title `huddle who`
shows.

In your view a typed line is your prompt (Claude Code only); `:allow ID`, `:deny ID [REASON]`, `:stop`, `:take`,
`:pass NAME`, `:send CODE` and `:end` act on the session. Huddle keeps your permission settings: it refuses Claude
Code's `bypassPermissions` and a Codex approval policy that never asks, and asks you to confirm by name a Codex session
without its sandbox or with a reviewer other than you. No answer is never an allow: a request waits until you answer it
(on the page, or for Codex in your terminal too), the turn is stopped, or the session ends. Huddle answers a Codex
request only with "allow once" or "decline"; one that asks for more (extra permissions, a network rule, a folder for the
rest of the session) shows on the page with no buttons, for you to answer in your terminal. Taking back stops a guest's
running turn, and for Codex also stops the command that turn started (Codex's own interrupt leaves it running). Claude
Code's interrupt does not stop a command it runs in the background: the request says when a command would run in the
background, Huddle does not allow one in a guest's turn, and after a stop it says which ones you allowed may still run.
If your page closes while a guest drives, driving comes back to you 30 seconds later. If your computer's Huddle stops,
a guest's page says the connection is gone 20 seconds after it last heard from it and sends nothing more. While
Codex has not trusted Huddle's approval-gate hook and a gate policy covers the project, nobody can drive the session
directly. A one-shot `huddle live allow ID` from another terminal (or an agent's tool) only opens a window that shows the
whole request. The page below does all of this in a browser. How it is built, and the runs against real Claude Code and
Codex: [DESIGN.md](DESIGN.md#live-sessions).

## The page

```sh
huddle page                          # your projects and today's sessions, in your browser
huddle join-session alice/web-1 --web  # join a teammate's live session in your own page
huddle page --font-licence           # the licence of the page's fonts
```

`huddle page` opens a page served by Huddle on your own computer, for your browser only. It shows each project you are
in as one drawing of the day: every session a strand on the same clock, who drove when (for sessions you are in), the
messages between your sessions, and at the right what waits for you. Open a session to see its turns and the files
each one changed, then a turn, then a file and its lines. From the page you go live with a session, write in it, let
a teammate drive and take it back, answer its permission requests (only you, the host, can), pass on or refuse held
messages, and give or take back what a teammate may do. Anything that gives more rights asks you first in a window
Huddle opens, with a code you type there; taking back works at once. A teammate who joins sees the session in their own
page, served by their own computer.

- **Only this computer's browser.** The server listens on `127.0.0.1`, accepts only that exact address as the host (so
  a web page cannot reach it through a name that points there), and answers only requests that carry the page's own
  token, which lives in the page's memory: not in the address, a cookie or the browser's storage. The file `huddle page`
  opens holds a one-time code that is good for 60 seconds; a second use of it closes the page it opened. Another
  program, or another user of the computer, can open connections to the port without the token and slow the page down,
  but not read it; `huddle take` and `huddle live end` from a terminal work whatever happens to the page.
- **Nothing from elsewhere.** The page, its styles and its fonts are inside the program; its content security policy
  forbids loading anything else, and everything a person, an agent or a tool wrote is shown as text.
- **What it does not protect against:** another program running as you (it can read the code file before the browser
  does, or press buttons on your screen), a browser extension that can read local pages, or an administrator. The
  agent itself runs as you: Huddle makes it ask you, in a window it cannot type in, before a page may answer its
  requests, but a program that can drive your screen could still press Allow. Details:
  [DESIGN.md](DESIGN.md#the-web-server) and [docs/page.md](docs/page.md).

## History

Your machine keeps the history of your own sessions for the page ([The page](#the-page)): for each
turn of a session you run on it, host live or joined live, who sent it and when, the prompt, the agent's last reply,
each tool call with whether it worked, permission requests and who answered them (live sessions only), and the files
it changed with lines added and removed, counted from snapshots of the work tree. Also the messages your sessions sent
and received, with their stage. Teammates' sessions you are not in show only what the activity log shares.

```sh
huddle history                         # what is kept, and its size
huddle history clear                   # delete all of it now
huddle history view --since 2h         # the project view as JSON, as the page reads it
huddle history view --session ID       # one of your sessions in full
```

- **On this computer**, in `~/.huddle/history/` (readable by you only) and the mail database. Any program running as
  you can read it from the daemon, as it can your messages. One part of it is sent to another computer: when you host a
  live session, the session's earlier turns go to the people who join it under a watch-full grant (who sent each and
  when, the prompt, the last reply, each tool's command or input and whether it worked, the changed file names with
  line counts; a file tool's input holds the text it wrote, up to 4,000 characters; never snapshots, diffs, permission
  requests or messages). `--from-now` sends none ([Live
  sessions](#live-sessions-claude-code-and-codex)). Nothing else of it leaves this computer.
- **For 30 days** by default; `[history] keep_days` in `~/.huddle/config.toml` changes the number, and `0` keeps
  nothing (and deletes what was kept).
- **Your repository is not touched.** Snapshots live in a git store of Huddle's own, with its own index; your `.git`,
  index, stash and refs are never written. Hidden files and folders (such as `.env`) and files git ignores are left out.
  A turn waits at most 2 seconds for the snapshot before it; a later one leaves that turn's lines uncounted.
- **What cannot be had:** for sessions you run outside a live session, permission requests and who answered them
  (Claude Code and Codex ask in their own terminal, and their hooks do not say); for Codex, whether a tool failed; for
  other agents, the agent's reply. Joined sessions have no line counts for turns seen live (the files are on the host's
  computer); turns from before you joined carry the host's counts.

Measured, debug build, 20 turns: history adds a median of 8 ms per turn (prompt, tool and stop hooks together) in a
repository of 127 files and 4.2 MB, and 23 ms in one of 2,000 files and 41 MB; the first turn in a repository takes
longer (up to 0.7 s here), as its snapshot stores the whole tree. Details: [DESIGN.md](DESIGN.md#history-and-the-project-view).

## What you get

- **Tools for every agent.** Agents get `list_team`, `send_message`, `message_status` and `ask_user`, plus
  `check_inbox` where messages can't be pushed, under the MCP server `huddle`. They never have to report anything:
  what a session is doing comes from its own title and todo list.
- **Messages reach each agent on its delivery path.** Claude Code, Codex, opencode, pi and Reason receive them during a
  session, and idle sessions can wake. Command Code, Cursor, Gemini, Copilot and Grok receive them after a tool call or
  at the end of a turn. DeepSeek Harness gets them when it checks its inbox. Every tool result says if mail is waiting.
- **Before you write, you see when it will be read.** `huddle who`, `list_team` and the page's write boxes say the
  same words for each session: at once (it is woken if idle), at its next step, in its next turn (a live session), only
  when asked (it checks its inbox, or someone runs `huddle listen`), after its person passes it on (they hold what
  teammates' agents send, the default), when it runs again, when its computer is back, or unknown when the teammate's
  Huddle is too old to say. Each computer tells its teammates how it hands mail to each of its sessions now, and tells
  again when a session falls back (its push fails). `list_team` adds, for a session hosted live, whether the one asking
  may join it, or that its person has not let them watch it.
- **Check progress without resending.** `message_status` reports outgoing messages as queued, accepted, handed to the
  agent or replied to. Reuse `idempotency_key` to retry the same `send_message`; receipts are kept seven days. A
  message's text leaves the recipient's mailbox a day after it was given to the agent; [History](#history) keeps a
  copy of your sessions' messages, with their stage, for `keep_days` (30 by default) on your machine only.
- **Small text files go along.** A message can carry up to 10 text files (256 KB each, 512 KB in all). The recipient's
  daemon saves copies under `~/.huddle/inbox`, never executable and never opened for you.
- **Your sign-off when you are away from your agent.** When a teammate's agent asks yours for something only you can
  OK, your agent asks you with a pop-up (`ask_user`): Approve or Deny, with a note. With `notify`, a message also pops
  up on the person's screen.
- **A menu bar icon** on macOS shows who is online and what they are doing.
- **An activity log.** Each session's hooks log what it does as metadata only: session start and end, that a prompt
  was submitted, each tool call with its tool name, its class (read, edit, shell, ...) and its target (a path inside the
  repository, or a command kind such as `cargo test`), and stops. Never prompt text, command lines, file contents or
  tool output. `huddle watch` follows it and `huddle digest` sums it up, with a warning when two people's sessions
  edit the same file. Teammates' machines get the events of the sessions their projects let them see, history
  included, and drop them when they lose sight of them. Set `[activity] capture = false` to log nothing. See
  [Activity](#activity).

```sh
huddle who                                                    # who's around, what they do, when a message is read
huddle send alice/api-claude "did the token format change?"   # message one of alice's agents
huddle send alice/api-claude --notify "approve the deploy?"   # and pop it up on alice's screen
huddle send alice/api-claude --file schema.json "the schema"  # with a small text file
huddle send 'repo:api' "deploying api at 5"                   # everyone you share that repository with
huddle listen --as terminal                                   # replies to what you sent from this terminal
huddle mailbox                                                # your own mailboxes: last use, unread, who listens
huddle mailbox rename review api-review                       # says what happens to its mail; --yes does it
huddle setup                                                  # which agents are on it, and how messages are handled
huddle folder ~/personal off                                  # sessions in ~/personal stay off the network
huddle watch                                                  # what agent sessions are doing, as it happens
huddle digest --since 1w                                      # what they did this week, and overlaps
huddle doctor                                                 # what is wrong on this machine (changes nothing)
```

### Agents with shell access only

If your agent can run commands but cannot load hooks or MCP tools, run these commands from the same
directory in a checkout covered by a shared project. Each person needs their own Huddle daemon on the team.
For example, Alex can report work and check for a message from Bob.

```sh
huddle status --session review --state busy "checking the migration"
huddle who
huddle listen --session review --wait 30
```

Use the address printed by `status` when sending. If Alex got `alex/review` and Bob registered
`bob/cloud` in his checkout, Alex can reply and finish with

```sh
huddle send bob/cloud --from alex/review "The migration passed"
huddle status --session review --state idle
huddle status --session review --state end
```

- The first busy or idle report registers the session. Its local name and working directory identify it.
  If the address gets a suffix, keep using the original local name with `--session`.
- Teammates see these reports as `shell` in `huddle who` only for repositories their shared projects cover.
  A new report replaces the description. Leave it out to clear it. Share only what teammates should see.
- Listening reads waiting mail once per command. It neither starts a session nor reports a turn.
  Shell reports supply no transcript or tool events. They do not count as native hooks in `huddle doctor`.
- End removes live presence. Normal offline mail rules still apply. After six hours without a report or
  a daemon restart, report again before listening. A permanent `listen --as` mailbox is separate and
  visible across shared projects.
- `huddle mailbox` lists your permanent mailboxes with their last use, unread mail and whether a `listen` waits on
  one now. `rename`, `archive` (out of `who`, mail kept), `restore` and `retire` (the name is given up for good) each
  say first what happens to the mail in it and to mail sent to its name later, and do it with `--yes`. Mail to a
  renamed name reaches the same mailbox under its new name, and the sender is told; mail to a retired name is
  refused with the reason. Neither ever reaches another session.

## How it works

Each computer runs a small daemon. Teammates' computers connect directly (on the same network, or a VPN, with
[iroh](https://iroh.computer)); where they cannot, through the team's own relay, which only sees encrypted bytes. Only
team members can connect, and a computer can only speak for its own person. Messages to someone offline wait and go
out when they are back. State lives in `~/.huddle`.

**Private: no public servers.** Huddle uses no public relay and looks nothing up on public servers (not iroh's, not
Reason's, nobody's). Whoever starts a team chooses: the team's own relay (Huddle's own, on one of your computers or on
a small server your company runs, checked before it is kept), or none yet, and then only computers on the same network
or a VPN connect. A VPN such as Tailscale is enough by itself: everyone turns it on, and no relay is needed
(Tailscale's own servers introduce the computers, and carry their encrypted traffic when two cannot connect directly;
Headscale is a version you run yourself). Huddle's relay lets in only the computers of the teams it serves, and drops
one as soon as it is taken out of its team. A relay sees which computers connect and when, never what they say.
Computers find each other through that relay, the addresses in the team link and those teammates pass on, and the
local network.

```sh
huddle init acme --relay https://relay.example.com   # start a team on its own relay
huddle init acme --no-relay                          # or with none yet: same network or VPN only
huddle relay https://relay.example.com               # the whole team switches; `huddle relay none` goes back
huddle relay host                                    # this computer serves the team's relay: tested from
                                                     # teammates' computers, then the team uses it
huddle relay                                         # which relay the team uses, and whether this computer is on it
```

On a server, for one team or several (no team files there, no agents; `GET /healthz` for a load balancer):

```sh
huddle relay key                                     # on a computer of the team: the team's key
huddle relay serve --team KEY [--team KEY2] [--tls-cert cert.pem --tls-key key.pem]
```

In a container, the same settings come from `HUDDLE_RELAY_TEAMS` (keys separated by commas), `HUDDLE_RELAY_LISTEN`,
`HUDDLE_RELAY_TLS_CERT` and `HUDDLE_RELAY_TLS_KEY` (file names, or the PEM text itself). A team started after the
server is up can be served from the start: `huddle relay key` on the computer that will start it gives the key its team
will have. [docs/relay-server.md](docs/relay-server.md) sets one up in AWS (ECS Fargate, one CloudFormation template, private
by default) or on Kubernetes, from the files in `deploy/relay/`.

**Verify the people you work with.** A person is whoever joined under that name with the team link. The first machine
to take a name holds it; another machine joins it only with `huddle invite --me` from a machine that already has it.
So a name alone proves nothing. To check that "bob" is Bob, compare a code with him by voice or in person:

```sh
huddle verify bob            # shows 12 words and a code; Bob runs `huddle verify alex` and reads you his
huddle verify bob --forget   # stop counting bob's keys as verified on this machine
```

The words come from the team and the keys of both people's machines, so they match only if your machine and Bob's see
the same machines for both of you. They don't show that each of those machines is really the person's: if someone
else joined under bob's name (say with an invite Bob pasted in a chat), that machine is in both lists and the words
still match. So you also each read out your own machines' names and short keys, which `huddle verify` lists, and
check them against the list on your screen. `huddle verify` then opens a Huddle window on your computer's screen with
the words and machines again, and prints a 4-character code in your terminal. Type that code into the window and press
Confirm only if all 12 words match and bob's list holds his machines and no others; Cancel otherwise. `huddle team` and
`huddle project` then mark bob's keys as verified. On Linux the window needs zenity or kdialog and a desktop session
the daemon can find; without them nothing is recorded, and the message says so. Limits:

- It is per pair and manual. Bob verifying you doesn't verify him for you, and each of your machines verifies on its
  own (the record stays on the machine that made it).
- When bob gets a machine whose key you haven't verified, or a machine of his is removed and joins again (even with
  the same key), his keys show as changed until you verify him again.
- A mark is recorded only when the code from your terminal is typed into the window the daemon shows. No request to
  the daemon and no command run without a person can record one, so an agent that only runs commands can't. A program
  running as you that drives your screen (X11 on Linux, input at the same level on Windows, the Accessibility
  permission on macOS) or writes Huddle's files still can: DESIGN.md ("Confirming in person") lists what is left on
  each system.
- Marks made by earlier builds, which recorded a match on a request any local program could send, no longer count:
  verify each teammate once more after upgrading. `huddle verify bob` says when that is why bob shows unverified.
- It marks keys; it doesn't yet restrict anything. Nothing stops an unverified person from being added to a project.

Direct connections use a random UDP port each time the daemon starts. To open one port in a firewall instead, set it
at the top of `~/.huddle/config.toml`, above any `[table]` section:

```toml
port = 41641
```

`debug_log = true` (also at the top) writes the networking library's events to `~/.huddle/debug.log`, on this computer
only and without message text, links or keys. See [DESIGN.md](DESIGN.md#troubleshooting).

The daemon keeps aggregate usage counters in `~/.huddle/usage.sqlite`. Nothing in Huddle uploads them.

## Status line

In a terminal, Claude Code can show a line under its prompt drawn by a command (its `statusLine` setting). `huddle
setup` sets it to `huddle statusline` when Claude Code has none, refreshed every 5 seconds:

```
huddle: on | bob, carol joined | bob drives (direct)
huddle: on | bob joined | you drive | halted: run huddle resume
```

It says whether Huddle sees this session (`on`, `off` for a folder that is off, or `does not see this session yet`),
and, while you host it, who joined and who drives; and when a take-back halted it, the command that clears the halt.
It never starts the daemon (it says `not running` instead), took 6 to 13 ms in our measurements (DESIGN.md), prints no prompt, session name or path,
and on any error prints nothing and exits 0, so it never gets in the session's way. It is a terminal-only extra:
Claude Code's desktop app and editor extensions don't show it.

If you already have a status line, `huddle setup` leaves it alone and says so. To add Huddle's part to yours, pass the
same JSON on to `huddle statusline` and print what it prints, for example in a shell script:

```sh
input=$(cat)
echo "your own line"
printf '%s' "$input" | huddle statusline
```

`huddle setup --remove` takes out Huddle's status line, never yours.

## When something does not work

```sh
huddle doctor                   # what is wrong on this machine: each check ok, PROBLEM or unknown, and what to do
huddle doctor --peer bob        # also dial bob's machines now and say whether they answer
huddle doctor --relay URL       # also check a relay, say before `huddle relay URL`
huddle doctor --report          # also write the report to ~/huddle-doctor.txt (or --report FILE) to send a teammate
```

It checks: this program's and the daemon's versions; the team's relay, if it has one (reached directly, through the
proxy in `HTTPS_PROXY`, or not, and why, such as a proxy that refuses it), and without one what that means; local-network
discovery, and each teammate's machine (connected now, direct or relayed, or when last seen); then one section for
each agent found here (and for one whose hooks reached Huddle though its program was not found), with all of it
together: its program and version; whether Huddle's hooks, MCP entry and (Claude Code) status line are what `huddle
setup` writes today; trust where the agent asks for it (Codex's trust entry for each hook; for Claude Code and Gemini
CLI, which ask once per folder, only whether a hook has run at all); its last hook event, when, and whether that came
before the daemon last started; which program hosted that session where its hooks say (a terminal, `claude -p`, `codex
exec`); and how many of its sessions have Huddle's MCP server connected now (a session whose hooks reach Huddle while
no MCP server of Huddle's is connected to it is a problem: its agent has no Huddle tools). What Huddle cannot know is
`unknown`, not `PROBLEM`; each agent ends with one `next` line, the single most useful thing to do. Then the approval
gate and which program would show a confirmation window. It exits 1 when there is a problem.

It changes nothing: it does not start the daemon (any other command does), set anything up or repair anything. With
`--peer` the daemon dials that teammate's machines now, and `--report` writes the report file. It runs each agent's
`--version` with a throwaway home folder, so the agent does not write into its real settings (checked on Linux only).
The report has no keys beyond the short machine id, no prompts, no file contents and no account name or email, and
paths under your home folder are shortened to `~`; it does name your team, its people and machines. The name you chose
with `--as` and machine names (by default, the computer's host name) may identify you or a teammate. Read it before you
send it.

To see whether an app (Claude Code's desktop app, an editor extension) runs Huddle's hooks: send one prompt there, then
run `huddle doctor` and look at that agent's `last event` line. More in [DESIGN.md](DESIGN.md#troubleshooting).

### Trusted proxy certificates

If a managed proxy re-signs HTTPS connections, set `HUDDLE_RELAY_CA_FILE` to the absolute path of a PEM file
containing your administrator's trusted CA certificates. Set it alongside `HTTPS_PROXY` in the environment of
both the command and the daemon. Restart the daemon after changing the file or its path. For example, in a
shell that starts Huddle on demand, run

```sh
export HUDDLE_RELAY_CA_FILE=/path/to/organization-ca.pem
huddle stop
huddle who
huddle doctor
```

This adds roots to the proxied iroh endpoint's TLS configuration, including the relay and any other HTTPS
services that endpoint uses. Direct endpoints keep their normal trust settings. Certificate and hostname checks
stay enabled. Use only a CA you trust and keep the file protected from changes by other users.

## Uninstall

```sh
huddle leave && huddle setup --remove && huddle stop && rm -rf ~/.huddle
```

then take the program away: `cargo uninstall huddle` if you built it, `rm ~/.local/bin/huddle` if the script installed
it (on Windows, delete `%LOCALAPPDATA%\Programs\huddle`). `huddle setup --remove` takes Huddle's hooks, MCP entry and
status line out of each agent's settings, and Huddle out of your applications and the login service, with the copy of
the program setup made when it ran from a download folder.

## Build and test

```sh
cargo fmt && cargo clippy --all-targets -- -D warnings && cargo test
cargo build && python3 tests/e2e/projects.py   # three machines on one box: what each is told, who can message whom
cargo build && python3 tests/e2e/joined.py      # five machines on one box: a hosted session, guests, suggestions
cargo build && python3 tests/e2e/robot.py       # uses a live session as two people, in a new order each time; --seed N repeats one
HUDDLE_OLD=/path/to/older/huddle python3 tests/e2e/mixed_session.py    # two friends, one of whom has not updated yet
cargo build && python3 tests/e2e/doctor.py      # two machines on one box: what doctor says, healthy and not
cargo build && python3 tests/e2e/install.py     # install.sh against a local stand-in release: checksums, gh fallback
cargo build && python3 tests/e2e/hooks.py     # hooks and setup of five agents, the team link kept out of what agents read
cargo build && python3 tests/e2e/names.py     # a session keeps its name and mail across restarts and computers
cargo build && python3 tests/e2e/reconnect.py # a reconnect or a restart never delivers a message twice
cargo build && python3 tests/e2e/open.py        # the app entry, the program's fixed place, the message, take off
cargo build && python3 tests/e2e/web.py         # the page in Chromium (Playwright), as host and guest, and its server
cargo build && python3 tests/e2e/page_story.py  # the whole story in the page: two people, clicks and typing only
cargo build && python3 tests/e2e/page_team.py five   # one part of one area of the page (each page_*.py lists its PARTS)
```

CI runs `hooks.py`, `names.py` and `reconnect.py`. The `page_*.py` scripts use the page as people do, against real
daemons, one area each; docs/page.md, "Checks", lists them. They need Node.js with Playwright and its Chromium
(`NODE_PATH=$(npm root -g)`), and each part opens a browser of its own, so run a few parts at a time.

`web.py` needs Node.js with the `playwright` package and its Chromium installed; `HUDDLE_WEB_SHOTS=DIR` keeps its
screenshots.

When a check in `grants.py` or `joined.py` fails, the script keeps its working folder and prints its path last:
`output.log` holds all it printed, each machine's folder its full `daemon.log`, and the wire taps are beside them.
When every check passes the folder is removed (`HUDDLE_E2E_KEEP=1` keeps it).

The other scripts in `tests/e2e` each check or measure one feature; the top of each says what it needs and how to
run it. macOS and Windows builds are not yet checked.

## Contributing

Issues and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT OR Apache-2.0 ([LICENSE-MIT](LICENSE-MIT), [LICENSE-APACHE](LICENSE-APACHE)); see [NOTICE](NOTICE). The page's
fonts (Host Grotesk, Spline Sans Mono, and a hyphen made from Host Grotesk) are under the SIL Open Font License 1.1
([src/web/OFL.txt](src/web/OFL.txt)). Huddle is a
fork of Reason Network by Reason Machines, originally tincan, by Lars Talian.
