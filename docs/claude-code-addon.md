# Huddle Add-on for Claude Code

The Claude Code add-on (`integrations/claude-code/`) embeds Huddle directly above your Claude Code prompt: a compact status bar (up to three lines), quick-reply hotkeys (`1`, `2`, `3`), slash commands, and a side pane for sessions you're watching. It is bundled inside the `huddle` binary and installed automatically by `huddle setup`.

## What you see in the terminal

- **Line 1 (Presence & session status):** Shows who's online (`huddle · bob online`), the session you're watching and who's driving (`Watching web-claude · bob drives`), who's watching your session (`alice is watching web-claude`), and who's currently typing.
- **Line 2 (Actionable items with hotkeys):** Displays the top item waiting for you:
  - A knock: `bob asks you to look at web-claude: why? [1 look] [2 in 10 minutes] [3 not now]`
  - A suggestion for your session: `alice suggests: ... [1 put in my prompt] [2 send as written] [3 not now]`
  - A teammate pointing at a line: `alice points at retry.py line 11: this return runs after the last sleep [1 put in my prompt] [2 open on the page]` (with the referenced line from your local checkout shown on Line 3)
  - A direct message from a teammate: `alice writes: ... [1 yes] [2 later] [3 no]`
  - An agent question awaiting your approval before sending: `Your Claude wants to ask alice: ... [1 send] [3 do not send]` (also `/answer send` or `/answer do not send`)
  - A question from a teammate's agent: `bob's Claude asks you (for bob): ... [1 answer] [3 not now]` (`1` pre-fills `/answer ` in the input box; results show on Line 3)
  - For guests in a live session, a pending host permission request: `Claude waits for bob to allow: git commit ... [1 tell bob it's fine] [2 tell bob to deny]` (advisory only—the host still decides; use `/answer fine <note>` or `/answer deny <note>` to include context; hotkeys are omitted if the host runs an older Huddle)
  
  Hotkeys (`1`, `2`, `3`) only fire when your prompt input is empty, matching Claude Code's built-in shortcuts.
- **Line 3 (In-flight status & notices):** Shows active pointers, outgoing knock status, suggestion outcomes, typing indicators, `N more waiting`, or `Huddle updated: run /reload-plugins`.
- **Session pane (`/look` or accepting a knock):** Displays the session name, host, current driver, and your sent suggestions with their outcomes. Full turn output and diffs live in the Huddle web UI (not yet mirrored in the terminal pane).

## Slash commands

- `/knock <name> [note]` — Invite a teammate to look at your current session (the first time triggers a confirmation dialog on your machine to grant watch access: they can then watch that session in full for up to 8 hours, or until you revoke it).
- `/look <name>` or `/look stop` — Start or stop watching a teammate's session.
- `/answer ...` — Respond to the top waiting item (`look`, `later`, `not now`, `on my way`, `share`, or reply text for a suggestion/message).
- `/tell <name> <message>` — Send a direct message to a teammate (shown to the person, never their agent).
- `/quiet` / `/quiet off` — Toggle whether teammates see your typing indicator.
- `/huddle share <name>`, `/huddle` (toggle pane), `/huddle help`.
- `> <text>` — While watching someone's session, prefixing a prompt with `>` sends a suggestion to the host instead of submitting to your own Claude (input is restored if Huddle rejects it).
- `/point <file>:<line> [note]` / `/point back` — Highlight a specific line for everyone in the session, or clear your pointer.

**Driving, decisions, and session history** (`src/daemon/bandcmds.rs`, mirroring the web UI):
- `/drive` (guest in a live session) — Request control from the host; `/drive withdraw` cancels the request. (For non-live sessions running in the host's own terminal, use `/tell` instead.)
- `/drive <name> [turns]` (host) — Confirm in the dialog, then pass control to `<name>` (or offer it if they didn't ask). Optional turn count (e.g., `/drive alice 3`) caps how many turns they drive in a live session. The guest sees an offer on Line 2 (`[1 take it] [3 not now]`, or `/answer take`, `/answer not now`, `/drive yes`).
- `/back` — Host: take control back immediately (no dialog). Driving guest: hand control back. `/back send` submits your current prompt draft at the same time (as the host's prompt, or as the guest's final prompt before handing back).
- `/why <note>` — After taking control back in a live session, share a brief reason with guests (outside live sessions, use `/tell`).
- `/decide <note>` — Record a decision on the live session timeline (as host or guest; guest decisions are forwarded to the host and attributed to the guest).
- `/record` — Print a summary of the current session's local history into the transcript.
- **Target resolution:** When multiple sessions exist, commands target the hosted session where a guest is currently driving, then your hosted session with active guests, then a session you joined, then your own session.

`/together` is reserved for a future release (for now, use the draft setting by the prompt box in the web UI: "Live draft visible").

In 80-column terminals where a request and its hotkeys won't fit on one line, hotkeys wrap onto their own line automatically (falling back to 80 columns if Claude Code doesn't report width).

## Architecture and security

The add-on talks to Huddle over a local Unix socket (`<socket>-together.sock`, mode `600`) via a long-lived push stream (`GET /band?follow=1&session=...`) with 15-second keepalive pings—no polling. Commands and hotkey presses go to `POST /band/cmd`.

Huddle checks the socket's peer credentials and walks ancestor process environments to reject any action originating from an agent's shell or tool call—only human keystrokes and slash commands are accepted. Incoming text is stripped of control characters before display.

While Claude Code runs with the add-on active, the session is shared in place with authorized teammates until the session closes. Suggestions never reach your Claude instance unless you explicitly press `2` or copy them into your prompt and send them yourself.

## Installation, diagnostics, and updates

`huddle setup` unpacks the bundled add-on into a local marketplace directory inside `~/.huddle` and installs it offline via `claude plugin marketplace add` and `claude plugin install huddle@huddle --scope user` (without modifying Claude Code's settings files directly). You can opt out during guided setup or pass `huddle setup --without-claude-addon` (which persists until you run `huddle setup` without that flag). `huddle setup --remove` cleanly uninstalls the plugin and deletes both Huddle's and Claude Code's copies.

Because Claude Code silently skips broken modules and versions older than `2.1.357`, `huddle doctor` explicitly checks both the version and whether the installed add-on matches your running `huddle` binary. When Huddle upgrades, the daemon refreshes the bundled add-on on startup and active sessions display `run /reload-plugins`.

`tests/e2e/mod.py` verifies setup, doctor checks, and socket communication against a real Claude Code binary in under a minute (two-person workflows were verified against Claude Code `2.1.358`).
