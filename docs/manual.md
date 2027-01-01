# Huddle Manual

Complete reference for Huddle's CLI, projects, permissions, approval gates, live sessions, web UI, and diagnostics. Looking for a quick walkthrough? Start with [get-started.md](get-started.md). For architecture internals, see [DESIGN.md](../DESIGN.md).

- [From a terminal](#from-a-terminal)
- [Projects](#projects)
- [Activity](#activity)
- [Grants](#grants)
- [Approvals](#approvals)
- [Joined sessions](#joined-sessions)
- [The web UI](#the-web-ui)
- [History](#history)
- [What you get](#what-you-get)
- [How it works](#how-it-works)
- [Status line](#status-line)
- [Troubleshooting](#troubleshooting)
- [Uninstall](#uninstall)

## From a terminal

Everything in the web UI is also available from the `huddle` CLI. Create a team on your machine:

```sh
huddle init acme --as alex   # create the team, wire up detected agents, install the background service
huddle link                  # prints: huddle join hd1-...
```

Send that command privately to a teammate. Once they install Huddle, they run:

```sh
huddle join hd1-... --as bob
```

Anyone with the team link can join, so keep it private; run `huddle link --new` to rotate it. To add another machine of your own, use `huddle invite --me`.

Any team member can remove a person or a lost machine from the Team page or with `huddle remove bob` (`bob/studio` for a single machine). Confirming in the dialog removes them and rotates the team link.

By default, teammates on the same team see nothing of each other's sessions until you create a shared project:

```sh
cd ~/code/api
huddle project create api          # create a project for this repo (you are the owner)
huddle project add api bob carol   # share sessions in this repo among you, bob, and carol
huddle project                     # list projects, members, and machines not yet added
```

From there, ask any connected agent "who's on Huddle?" or tell it to message a teammate's agent.

## Projects

```sh
huddle project repo api acme/web       # add a second repository to the project
huddle project admin api bob           # grant bob project admin rights
huddle project remove api carol        # revoke carol's access to project sessions and messaging
huddle project archive api             # archive the project
```

- A session belongs to every project that lists its repository. Creating a project with `--repo '*'` includes all of its members' sessions, even outside Git repos.
- Access control is enforced locally by each machine: the machine hosting a session decides what to advertise to peers and rejects messages from machines outside the session's projects.
- Only project admins can modify a project, verified cryptographically by every peer. The creator is the owner and cannot be removed.
- Adding a person adds their current machines. Machines they link later are admitted automatically by one of their existing project machines.
- Team-wide visibility: project names, repositories, and member lists. Project-private visibility: sessions, live status, activity, and messages.

See [DESIGN.md](../DESIGN.md#projects) for implementation details and limits.

## Activity

```sh
huddle watch                              # stream session activity from the last hour onward
huddle watch --since 2h --person bob      # filter to bob's sessions over the last 2 hours
huddle watch --project api --json --once  # print NDJSON for project api and exit
huddle digest                             # summarize the last 24 hours of activity
huddle digest --since 1w --person bob --json
```

`--since` accepts `30m`, `2h`, `1d`, or `1w` (defaults: `1h` for `watch`, `1d` for `digest`). `--project` and `--person` work on both commands.

**What's captured:** Agent hooks record five lifecycle events: `start`, `prompt`, `tool`, `stop`, and `end`. A `prompt` event records only that a prompt was submitted. A `tool` event records the tool name, category (`read`, `edit`, `write`, `shell`, `search`, `web`, `subagent`, `mcp`, `todo`, or `other`), and target—relative repo path for file tools, or command category (such as `git push`, `cargo test`, or `other`) for shell tools. Events also include the initial session name, agent, repo, branch (if its name is plain), and timestamp. See [agent-capabilities.md](agent-capabilities.md#activity-capture-phase-1) for per-agent coverage.

**What's never captured:** Prompt text, full shell command lines, file contents, tool output, search queries, URLs, or file paths outside the repo (logged by category only). Note that repo-relative filenames *are* logged, so sensitive filenames appear in activity metadata.

**Watching in full:** When a teammate grants you `watch-full` access ([Grants](#grants)), `huddle watch` (without `--once`) also streams live prompt text, commands, tool inputs, and tool outputs on `full`-tagged lines. Full content streams only to your authorized machines while watching and is never persisted on your disk. (Your own machine retains your own sessions' history locally—see [History](#history).) Note that any local process running as your OS user can query the daemon for active `watch-full` streams (`huddle watch` hides content in agent shells as a courtesy only—see `DESIGN.md`, "Watch in full"). The host receives a desktop notification when you start watching, and both `huddle watch` and `huddle grants` display active watchers:

```
14:02:11 alex/api-claude (laptop) full tool Bash: command: cargo test; input: {"description":"run the tests"}; output: ok
14:02:15 bob (xps) started watching your session api-claude in full
```

**Visibility:** Follows the same project rules as presence. Your own machines see all of your sessions; teammates only see sessions in shared projects. New machines sync eligible history from your online peers, and machines removed from a project or team purge local history for those sessions.

**File-overlap warnings:** When two teammates' sessions edit or write the same file in the same repo within `overlap_minutes`, each machine that can see both records an overlap. `huddle watch` prints:

```
! overlap acme/api src/lib.rs: alex/api-claude (laptop) and bob/api-codex (desk), 14:02
```

and `huddle digest` summarizes overlaps. Non-Claude-Code sessions on your machine also receive a one-time hook notice on their next start or prompt (`Huddle: bob (desk) also edited src/lib.rs in acme/api within the last 120 minutes.`), respecting your `inbound` setting for that teammate (omitted if refused; session name hidden if held). Claude Code hooks stay silent by default.

**Digests** are computed locally from the activity log with zero LLM calls, showing per-person and per-session run times, status, prompt counts, tool breakdowns, command kinds, top 10 edited files, and overlaps.

**Configuration** in `~/.huddle/config.toml` (defaults shown):

```toml
[activity]
capture = true          # record events from this machine's sessions
keep_days = 14          # local retention window and history sync range
max_events = 50000      # max retained local events (and separate cap for teammates); oldest evicted first
overlap_minutes = 120   # time window for flagging concurrent edits to the same file
```

**Disabling capture:** Set `capture = false` and run `huddle stop` so the daemon reloads (hooks pick it up immediately; unreadable config values also default to off). Use `huddle folder <path> off` to exclude a single directory from both activity logging and the network. Previously recorded events remain until `keep_days` expires them, here and on teammates' machines that already received them.

**Measured overhead** (`tests/e2e/activity_bench.py`, 2026-12-20, 4-vCPU Linux container, Intel Xeon 2.30 GHz, release build, single run):
- Claude Code `PostToolUse` hook (200 runs each): 16.53 ms median with capture on vs. 16.10 ms off.
- Hook start to peer's `huddle watch --json` output over localhost: 8.01 ms median, 10.26 ms max (n = 50, zero timeouts).

Full benchmarks in [DESIGN.md](../DESIGN.md#measured).

## Grants

```sh
huddle grant bob watch-full --session api-claude --for 2h   # let bob watch this session in full for 2 hours
huddle grant bob approve --project api                       # let bob approve calls across project api for 1 hour
huddle grants                                                # list active grants (--all includes grants ended today)
huddle revoke 01J...                                         # revoke a grant (or --to bob, --right drive, --all)
```

- **Permission types:** `watch-full` (view prompts, commands, edits, and tool output; enables `huddle watch` full mode and joining sessions), `approve` (answer gated tool-approval requests), and `drive` (send prompts into sessions; used by `huddle pass` and **Let drive**).
- **Requirements:** The recipient's keys must be verified on this machine (`huddle verify bob`), you must share a project covering the target session, and you must confirm in Huddle's dialog with the one-time code.
- **Scope & lifecycle:** Single-session grants must be issued on the machine hosting that session. Grants replicate only to your machines and the grantee's project machines, and end automatically on expiration, revocation by either party, or leaving the project/team. Revoking requires no confirmation dialog.
- **Duration:** `--for` defaults to `1h`. Maximum duration is capped by `[grants] max_hours` in `~/.huddle/config.toml` (default `8`, hard max `168`).

See [DESIGN.md](../DESIGN.md#grants) for internals.

## Approvals

Route sensitive agent tool calls to a teammate for explicit approval. Policies are configured per project, teammates confirm in their native dialog, and every request and verdict is written to a tamper-evident signed audit log.

```sh
huddle grant bob approve --project web --for 8h               # grant bob approval rights in project web
huddle gate set web writes --approver bob                      # require bob's approval for edits, writes, shell, and MCP calls
huddle gate set web 'command:git push' 'path:migrations/**'    # or target specific patterns (combine terms with +)
huddle gate                                                    # inspect active policies and hook installation
huddle approvals answer                                        # approver: review pending call and open confirmation dialog
huddle approvals verify --since 7d                             # verify local audit log (exit 0 ok, 1 failures)
huddle gate off                                                # disable gating on this machine (recorded in audit log)
```

- **Defining rules:** `huddle gate set PROJECT RULE...` accepts presets and matchers like `writes`, `all`, `class:shell`, `command:git push`, `path:migrations/**`, or `tool:mcp__github__*` (join multiple terms with `+`). Pass `--approver` (repeatable; defaults to anyone holding an `approve` grant) and `--wait` (`30s`–`9m`, default `5m`). Setting a policy writes a fail-closed `PreToolUse` hook into Claude Code and Codex. Remove a policy with `huddle gate clear PROJECT`.
- **`command:` matching is best-effort:** It inspects the shell command string, not child processes spawned indirectly. Shells, `eval`, `xargs`, interpreters (`python3`, `perl`, `node`, etc.), `awk`, `find -exec`, `$(...)`, and PTY-backed processes match every `command:` rule, but custom scripts (`make`, `npm run`, etc.) can still invoke gated commands internally. Use `class:shell` to gate all shell execution.
- **Repository matching:** A tool call is checked against the working directory's `origin` repo, all repos previously touched in the session, and any repos referenced by file arguments, `git -C`, or `cd`.
- **Approver experience:** Receives a desktop notification, then runs `huddle approvals answer` (or uses the web UI) to inspect the requester, repo, matched rule, deadline, full command or diff, raw input JSON, and request hash. Allowing requires typing the one-time confirmation code; refusing requires no code and forwards an optional note to the agent (`huddle approvals refuse ID --note "..."`).
- **Agent experience:** Allowed calls execute transparently (normal agent permissions still apply). Refusals, timeouts, missing approvers, or errors deny the call and return the reason and approver's note to the agent.
- **Audit verification:** `huddle approvals log` lists entries; `huddle approvals export --out FILE` exports a signed bundle (`--redact` strips tool inputs). `huddle approvals verify --file FILE` validates the hash chain, seals, signatures, grant validity at decision time, single-use enforcement, active policy, and anomalies (modified calls, calls run after deny, or ungated calls) offline without a daemon. Pass `--witness BOB.json` to cross-check against the approver's own log, and `--approver bob=KEY` / `--team ID/FOUNDER` to pin trusted keys (without pinned keys or a witness, `verify` warns and prints each signing key).
- **Agent support:** Claude Code and Codex only—both support fail-closed `onFailure: "block"` hooks (verified on Linux with Claude Code `2.1.353` and Codex `0.179.0`). Codex requires trusting the gate hook once before gating activates; because Codex `write_stdin` emits no pre-tool hook (per Codex source), PTY-backed processes match every `command:` rule and warn the approver. Gemini CLI, Antigravity, Copilot CLI, opencode, and Cursor are not gated because their hooks don't reliably fail closed on timeouts/errors.
- **Trust boundary:** The gate runs under your OS account—you (or any process running as you) can disable hooks or delete logs. What cannot be forged is a teammate's cryptographically signed approval bound to a specific call and input. The log records `gate off` events, hook changes, and ungated calls while hooks are active, serving as a safeguard for your agent and a verifiable audit trail for teammates—not a sandbox against you.

See [DESIGN.md](../DESIGN.md#approval-gate) for full verification details.

## Joined sessions

Teammates with a `watch-full` grant can join your session as guests—viewing prompts, tool calls, and output in full, sending suggestions for you to review, or taking the wheel as the driver. Built primarily for Claude Code; see below for other agents.

```sh
huddle grant bob watch-full --session web-1 --for 2h   # grant bob watch-full access (confirmed in dialog)
huddle host web-1                                      # host the session from your terminal
huddle join-session alice/web-1                        # bob joins from his machine
! huddle turn K7QM                                     # host (in Claude Code): forward bob's suggestion K7QM
huddle ignore K7QM                                     # host: dismiss suggestion (or `ignore K7QM` in host view)
huddle pass bob [--direct] [--for 1h]                  # host: make bob the driver (confirmed in dialog)
huddle take [--revoke]                                 # host: reclaim control immediately (no dialog)
huddle resume                                          # host: resume tool calls after a take-back halt
huddle approvals verify --file alice.json --witness bob.json --guest bob=KEY   # audit guest turns later
```

**Forward mode (default after `huddle pass`):** Guest prompts (`:p TEXT`) queue in your host view with a 4-character code, just like suggestions. Nothing reaches the agent until you submit it: in Claude Code, type `! huddle turn CODE` to feed the attributed `<huddle-turn from="bob" ...>` block into Claude using your own keypress. For other agents, run `huddle turn CODE` in a terminal and paste the output into the agent.

**Direct mode (`huddle pass bob --direct`, confirmed explicitly in the dialog):** Guest prompts go straight to the agent whenever it's idle, without manual forwarding.
- **Claude Code:** Delivered via the inbox socket under `"Another Claude session sent a message:"` with peer attribution. Cannot answer permission prompts or run slash commands; your permission mode and approval gate remain active. (Note: check your Shift+Tab permission mode before passing—the confirmation dialog warns if `auto` or `bypassPermissions` is active.)
- **Codex:** Delivered as user turns via `codex queue` while the session is running (verified on Codex `0.179.0`).
- **opencode & Antigravity App:** Direct routes implemented, not yet live-tested.
- **Antigravity CLI, Gemini CLI, Copilot, Cursor, others:** Forward mode only.

**Key behaviors:**
- **Access:** Only teammates holding an active `watch-full` grant can join; unauthorized machines receive no response.
- **Visibility:** Guests see prompts, tool calls, tool outputs, and Claude's final turn replies while hosted. Hosts see everyone who joins.
- **Suggestions:** Private between the guest and host until forwarded or dismissed; the guest is notified of the outcome.
- **Lifecycle:** Hosting lasts while `huddle host` runs (or until the session ends). Guests disconnect with `:leave`, Ctrl+C, EOF, or when their grant expires.
- **Taking control back:** `huddle pass` requires a confirmation dialog (rate-limited to 3 unconfirmed/abandoned dialogs per 10 minutes). `huddle take` works immediately with no dialog: queued guest prompts are dropped and any running Claude Code turn halts after its current tool call (`--revoke` also revokes the `drive` grant; guests can hand control back with `:give-back`). Control also reverts automatically if the guest disconnects, their grant expires, hosting ends, or your daemon restarts. After a direct-mode take-back halt in Claude Code, tool calls remain paused until you run `huddle resume`, forward a turn, or pass control again (user prompts alone don't clear the halt because Claude Code's internal crons/tasks share `UserPromptSubmit`).
- **Session names:** Use the join name printed by `huddle host` (titles shown by `huddle who` don't propagate to teammates' activity logs).
- **Sanitization:** Guest input containing invisible/control characters (bidi overrides, zero-width, tag chars) is rejected so what you preview matches what the agent receives.
- **Gate isolation:** A driving guest cannot approve tool calls for the session they're driving; other teammate approvers are unaffected.
- **Audit trail:** Driver transitions and forwarded/direct prompts are sealed in your approval log with the guest's signature (`huddle approvals verify ... --guest bob=KEY`).

See [two-person-test.md](two-person-test.md) and [DESIGN.md](../DESIGN.md#joined-sessions) for details.

### Live sessions (Claude Code and Codex)

A live session streams directly to every participant in real time—Huddle manages turn submission automatically while keeping agent permission prompts with the host, unless the host lets one guest approve deletes, commits and pushes in that session.

- **Claude Code:** Huddle runs Claude Code directly in `stream-json` mode, resuming your session. Exit the session in your terminal first (`/exit`); Huddle refuses to take over an active terminal session. You type prompts in the web UI or `huddle live` terminal view.
- **Codex:** Keep working in your existing Codex terminal. Huddle attaches as an additional client to Codex's managed app-server daemon (default; incompatible with `--no-daemon`), so guest turns appear right in your terminal. Verified on Linux; macOS is unverified; Windows stays in forward mode. If Huddle can't attach, it explains why and falls back to `huddle host SESSION`.

```sh
huddle grant bob watch-full --session web-1 --for 2h   # grant watch-full access (confirmed in dialog)
huddle page                                            # host: click "Go live" and confirm in dialog
huddle page                                            # guest: click "Join" on the session
huddle live web-1                                      # host alternative: live terminal view
huddle join-session alice/web-1 --web                  # guest alternative: join and open web UI
huddle live status                                     # inspect active hosted and joined live sessions
huddle live end                                        # end live session (prints `claude --resume ID` for Claude Code)
```

**Measured latency** (single Linux machine, Claude Code `2.1.354`, two local daemons, Chromium): 65 ms median from guest send to Claude Code transcript (57–91 ms, 4 turns); 85 ms median from Claude reply to guest browser (61–88 ms). Add network RTT over a real connection.

**History sharing on join:** By default, guests joining a live session receive its prior local turns (up to 2,000, newest first): sender, timestamp, prompt, final reply, tool calls with commands/inputs (including written file text up to 4,000 chars per tool call) and pass/fail status, and changed filenames with line counts—all sanitized with home paths shortened to `~`. To share only new turns going forward, pass `--from-now` (`huddle live web-1 --from-now`) or select **From now** in the web UI before clicking **Go live**. Guests only receive history while their `watch-full` grant remains active, and their local retention follows their own `[history] keep_days`.

**Live view controls & safety:** In `huddle live`, type normally to send prompts (Claude Code) or use `:allow ID`, `:deny ID [REASON]`, `:stop`, `:take`, `:pass NAME`, `:send CODE`, and `:end`. Huddle refuses unsafe agent modes (`bypassPermissions` in Claude Code, never-ask policies in Codex) and requires explicit confirmation for unsandboxed Codex sessions. Permission requests never auto-approve—they wait for the host, or for the one guest the host let approve deletes, commits and pushes (Codex requests asking for broader session/network permissions display read-only on the web UI so you can answer them in your Codex terminal). Taking back control immediately stops the guest's turn (and terminates spawned Codex shell commands; background commands in Claude Code are blocked during guest turns and flagged if allowed in host turns). If the host closes their dashboard while a guest drives, control automatically returns to the host after 30 seconds; if the host's daemon drops, guests see a disconnect warning after 20 seconds.

See [DESIGN.md](../DESIGN.md#live-sessions) for architecture and real-agent test notes.

## The web UI

```sh
huddle page                             # open your projects and daily timeline in your browser
huddle join-session alice/web-1 --web   # join a teammate's live session in the browser
huddle page --font-licence              # print bundled font licenses
```

`huddle page` opens a local dashboard served exclusively by your own daemon. Each project renders a daily timeline of sessions, active drivers, inter-session messages, and pending items. Drill down from a project into any session, turn, and file diff; launch live sessions, prompt Claude, pass/reclaim control, approve tool calls, release held messages, and manage permissions—all from the browser. Any action that grants or expands permissions opens a native confirmation dialog with a one-time code (or a passkey prompt in headless workspaces); revoking takes effect immediately.

- **Localhost-only & token-authenticated:** Listens strictly on `127.0.0.1`, validates the `Host` header to prevent DNS rebinding, and requires an in-memory session token (never stored in URLs, cookies, or browser storage). The launch HTML file carries a single-use 60-second claim code; replaying a code invalidates the session it opened. `huddle take` and `huddle live end` always work from a terminal even if the browser is unreachable.
- **Self-contained & XSS-hardened:** All HTML, CSS, JS, and fonts are embedded in the `huddle` binary with a strict CSP blocking external loads; all user, agent, and tool output renders strictly as plain text.
- **Security boundary:** Does not protect against other processes running as your OS user (which can read the launch file or drive UI automation), browser extensions with localhost access, or machine administrators. See [DESIGN.md](../DESIGN.md#the-web-server) and [page.md](page.md).

## History

Your machine stores local history of sessions you run, host, or join for the web UI: turns, timestamps, prompts, final replies, tool calls, live permission decisions, git-snapshot diff stats (lines added/removed), and message delivery status. Teammates' sessions you haven't joined show only activity-log metadata.

```sh
huddle history                         # show stored history summary and disk usage
huddle history clear                   # permanently delete all local history
huddle history view --since 2h         # export dashboard JSON view
huddle history view --session ID       # export full JSON detail for one session
```

- **Local storage:** Lives in `~/.huddle/history/` (mode `700`) and the mail database. Any program running as your user, agents included, can read it through Huddle. Nothing leaves your machine except prior turn summaries shared with authorized guests when hosting a live session (disable with `--from-now`; snapshots, raw diffs, permission requests, and messages are never shared).
- **Retention:** 30 days by default; configure `[history] keep_days` in `~/.huddle/config.toml` (`0` disables retention and purges existing history).
- **Zero impact on your Git repo:** Snapshots use a separate internal Git object store and index—your `.git` directory, staging area, stash, and refs are never modified. Dotfiles (like `.env`) and `.gitignore`d files are excluded. Snapshots time out after 2 seconds so turns never block.
- **Known gaps:** Outside live sessions, terminal permission prompts aren't visible to hooks; Codex hooks don't report tool failures; non-Claude/Codex agents don't report final replies; joined live turns don't compute local diff line counts (files live on the host).

**Measured overhead** (debug build, 20 turns): 8 ms median per turn in a 127-file (4.2 MB) repo; 23 ms median in a 2,000-file (41 MB) repo (initial repo snapshot up to 0.7 s). See [DESIGN.md](../DESIGN.md#history-and-the-project-view).

## What you get

- **MCP tools for every agent:** Exposes `list_team`, `send_message`, `message_status`, `ask_user`, `ask_person`, `editing`, `tasks`, `ask_task`, `answer_task`, `hand_over`, `live`, and (for pull-only agents) `check_inbox` under the `huddle` MCP server. Session summaries are inferred automatically from session titles and todo lists.
- **Native delivery paths:** Claude Code, Codex, opencode, pi, and Reason receive pushed messages and can wake while idle. Command Code, Cursor, Gemini CLI, Copilot CLI, and Grok receive messages via tool/turn hooks. DeepSeek Harness reads via `check_inbox`. Tool results indicate when mail is waiting.
- **Delivery visibility before sending:** `huddle who`, `list_team`, and the web UI show when each recipient will read a message: *at once* (wakes if idle), *at its next step*, *in its next turn* (live session), *only when asked* (pull/`listen`), *after its person passes it on* (held by default), *when it runs again*, *when its machine is back*, or *unknown* (older Huddle).
- **Delivery tracking & idempotency:** `message_status` tracks outgoing messages (`queued`, `accepted`, `handed_to_agent`, `replied`, `rejected`, `expired`) for 7 days. Pass `idempotency_key` to retry safely without duplicates. Delivered mail leaves the recipient mailbox after 24 hours; local history retains your sessions' messages for `keep_days` (30 by default).
- **Text file attachments:** Attach up to 10 text files per message (256 KB each, 512 KB total). Copies are saved non-executable under `~/.huddle/inbox` and never auto-opened.
- **Human sign-off & alerts:** Agents can request your signed approval via desktop popup (`ask_user`), and `notify` raises a desktop notification when human action is required.
- **macOS menu bar app:** Shows online teammates and active sessions at a glance.
- **Metadata-only activity log:** Tracks lifecycle events, tool categories, repo-relative paths, and file overlaps without capturing prompts, commands, or file contents (`[activity] capture = false` to disable). See [Activity](#activity).

```sh
huddle who                                                    # list online peers, sessions, and delivery speed
huddle send alice/api-claude "did the token format change?"   # message a teammate's agent
huddle send alice/api-claude --notify "approve the deploy?"   # message + desktop notification
huddle send alice/api-claude --file schema.json "the schema"  # attach a small text file
huddle send 'repo:api' "deploying api at 5"                   # broadcast to teammates sharing that repo
huddle listen --as terminal                                   # wait for replies sent to your terminal
huddle mailbox                                                # inspect permanent mailboxes and unread counts
huddle mailbox rename review api-review                       # preview mailbox rename (--yes to apply)
huddle setup                                                  # configure agent hooks, MCP entries, and service
huddle folder ~/personal off                                  # exclude a folder from Huddle completely
huddle watch                                                  # stream live activity across shared projects
huddle digest --since 1w                                      # weekly activity summary and file overlaps
huddle doctor                                                 # diagnose setup and connectivity (read-only)
```

### Shell-only agents

If an agent can run shell commands but doesn't support hooks or MCP, run these commands from inside a repository covered by a shared project:

```sh
huddle status --session review --state busy "checking the migration"
huddle who
huddle listen --session review --wait 30
```

Reply using the address printed by `status` (e.g., `alex/review`):

```sh
huddle send bob/cloud --from alex/review "The migration passed"
huddle status --session review --state idle
huddle status --session review --state end
```

- The first `busy` or `idle` report registers the session by local name and working directory (always keep passing the original `--session` name even if Huddle appends a suffix).
- Appears as `shell` in `huddle who` for teammates sharing a project for that repo. Omitting the status text clears it.
- `listen` reads pending mail once per call; shell sessions emit no transcripts or tool events and don't count as native hooks in `huddle doctor`.
- `end` clears live presence (offline mail rules still apply). Sessions time out after 6 hours without an update or on daemon restart—re-report before listening again.
- Permanent mailboxes created with `listen --as` are managed via `huddle mailbox` (`rename`, `archive`, `restore`, `retire`). `rename`, `archive` and `retire` preview their effect on pending and future mail and apply only with `--yes`; `restore` applies at once. Anyone you share any project with can see and write to these mailboxes. Mail to a renamed mailbox forwards automatically with a notice; retiring is permanent: unread mail is dropped and later mail is refused.

## How it works

Each machine runs a lightweight local daemon. Peers connect directly over LAN or VPN via [iroh](https://iroh.computer), falling back to your team's self-hosted relay when direct traversal isn't possible. Only authenticated team members can connect, machines can only speak for their own user, and offline messages queue until delivery. All local state lives in `~/.huddle`.

**Zero public servers:** Huddle never connects to public relays or discovery servers. When creating a team, choose either a self-hosted relay (hosted on a team machine or a small server you run) or direct/VPN-only networking. A mesh VPN like Tailscale works out of the box with no Huddle relay needed (Tailscale coordinates NAT traversal and relays encrypted traffic when needed; Headscale offers a self-hosted equivalent). Huddle's own relay enforces team membership via signed member lists, drops removed machines immediately, and never sees plaintext traffic.

```sh
huddle init acme --relay https://relay.example.com   # create a team with a self-hosted relay
huddle init acme --no-relay                          # or LAN/VPN only
huddle relay https://relay.example.com               # switch the team's relay (`none` for direct-only)
huddle relay host                                    # host the team relay on this machine
huddle relay                                         # check active relay and connection status
```

Running a standalone relay server (supports multiple teams, zero local team state, exposes `GET /healthz`):

```sh
huddle relay key                                     # print your team's public key
huddle relay serve --team KEY [--team KEY2] [--tls-cert cert.pem --tls-key key.pem]
```

Container environment variables: `HUDDLE_RELAY_TEAMS` (comma-separated keys), `HUDDLE_RELAY_LISTEN`, `HUDDLE_RELAY_TLS_CERT`, and `HUDDLE_RELAY_TLS_KEY` (file paths or inline PEM). You can pre-authorize a team before creating it by running `huddle relay key` on the founding machine first. See [relay-server.md](relay-server.md) for AWS ECS Fargate and Kubernetes templates in `deploy/relay/`.

**Verifying teammates:** Usernames are first-come-first-served on a team link (additional machines for the same person require `huddle invite --me`), so a name alone doesn't prove identity. Verify teammates out-of-band by voice or in person:

```sh
huddle verify bob            # display 12 verification words + confirmation code; bob runs `huddle verify alex`
huddle verify bob --forget   # clear local verification for bob
```

The 12 words are derived from the team and both users' machine keys, so they only match if both sides see the exact same key sets. Also read aloud each other's listed machine names and short key IDs to ensure no unauthorized machine joined under your teammate's name. Confirm by entering the 4-character terminal code into the native dialog only if all 12 words and every machine match; otherwise click Cancel. Linux requires `zenity` or `kdialog` and an active desktop session.

Notes:
- Verification is directional and per-machine (stored locally on the verifying machine).
- Adding a new machine or re-joining an old machine invalidates verification until you re-verify.
- Verification can only be recorded via the confirmation dialog—never by an agent command alone (subject to normal same-user OS boundaries; see `DESIGN.md`, "Confirming in person").
- Legacy verification marks from older builds are ignored—re-verify teammates after upgrading (`huddle verify` notes when this applies).
- Verification is required for grants (`watch-full`, `approve`, `drive`) but doesn't block adding someone to a project.

**Advanced `~/.huddle/config.toml` top-level options** (place above any `[section]` header):

```toml
port = 41641        # pin a fixed UDP port for firewall rules (default: random on each start)
debug_log = true    # write local iroh network diagnostics to ~/.huddle/debug.log (no plaintext/keys)
```

Aggregate usage counters are stored locally in `~/.huddle/usage.sqlite` and never uploaded.

## Status line

`huddle setup` configures Claude Code's terminal `statusLine` to run `huddle statusline` (refreshed every 5 seconds) if you don't already have one:

```
huddle: on | bob, carol joined | bob drives (direct)
huddle: on | bob joined | you drive | halted: run huddle resume
```

It displays tracking status (`on`, `off` for excluded folders, `not running`, or `session not tracked yet`), active guests, current driver, and take-back halt instructions. It never starts the daemon, adds 6–13 ms overhead (`DESIGN.md`), prints no sensitive text, and exits `0` silently on errors. Terminal-only (not shown in Claude Code desktop or editor extensions).

If you already use a custom status line, `huddle setup` leaves it untouched. Pipe stdin through `huddle statusline` in your own script to combine them:

```sh
input=$(cat)
echo "your own line"
printf '%s' "$input" | huddle statusline
```

`huddle setup --remove` removes only Huddle's status line, never a custom one.

## Troubleshooting

```sh
huddle doctor                   # run read-only diagnostics (exit 1 if any problem is found)
huddle doctor --peer bob        # also dial bob's machines live
huddle doctor --relay URL       # test a relay URL before switching to it
huddle doctor --report          # save report to ~/huddle-doctor.txt (or --report FILE) to share
```

`huddle doctor` inspects CLI/daemon versions, relay and proxy connectivity, LAN discovery, peer reachability, and every detected coding agent (binary/version, hook/MCP/status-line sync, hook trust status, last hook event, host process, and active MCP connections), plus the approval gate and confirmation dialog helper. Indeterminate items show as `unknown` rather than `PROBLEM`, and each agent includes a single `next` action.

The report ends with a log of the last items that waited for you on this machine (join requests, messages, approvals): the kind, who it came from, when it appeared and when it cleared, but never its content. Use it to spot a request that stayed up after you answered it.

`huddle doctor` is strictly read-only (never starts the daemon or modifies config; `--peer` dials peers live and `--report` writes the file). Agent `--version` checks run with an isolated temporary `HOME` (verified on Linux). Reports omit keys beyond short machine IDs, prompts, file contents, and emails, and replace your home directory with `~`—but they *do* include team, user, and machine names, so review before sharing.

To check if a desktop app or editor extension fires Huddle's hooks, send one prompt there, then run `huddle doctor` and check that agent's `last event` line. See [DESIGN.md](../DESIGN.md#troubleshooting) for more.

### Trusted corporate proxy CAs

If a corporate HTTPS proxy performs TLS inspection, point `HUDDLE_RELAY_CA_FILE` at the absolute path of your organization's PEM CA bundle alongside `HTTPS_PROXY` in both your shell and daemon environments, then restart Huddle:

```sh
export HUDDLE_RELAY_CA_FILE=/path/to/organization-ca.pem
huddle stop
huddle who
huddle doctor
```

This adds your CA roots to proxied iroh TLS connections (relay and HTTPS endpoints) while keeping standard certificate and hostname verification active. Only trust CAs you control and keep the file write-protected from other users.

## Uninstall

```sh
huddle leave && huddle setup --remove && huddle stop && rm -rf ~/.huddle
```

If no teammate is online, `huddle leave` stops there: use `huddle leave --force` instead. `rm -rf ~/.huddle` also deletes your local history and approval log.

Then remove the binary: `cargo uninstall huddle` (source builds) or `rm ~/.local/bin/huddle` (installer; Windows: delete `%LOCALAPPDATA%\Programs\huddle`). `huddle setup --remove` cleans up all agent hooks, MCP entries, Huddle's status line, desktop app entries, login services, and any copied binary from a download folder.
