# Working Together: Protocol and Surface Contract

This document defines the shared contract read by every Huddle UI surface—the web dashboard, the Claude Code add-on, status lines (Claude Code, Codex footer, Antigravity), and CLI commands—when teammates collaborate in real time. It specifies two primitives: the live state object (**the strip**) and user-initiated **actions** (`act`). Unimplemented capabilities are explicitly flagged with **Not built yet**.

Display strings are written for humans—no raw IDs, "grants", "epochs", or internal mode names leak to the UI. JSON keys below are strictly programmatic.

## 1. Endpoints and transport

Both route families are served exclusively by the local Huddle daemon on each user's machine—never by a public server.

| Route / Command | Consumer | Delivery |
|---|---|---|
| `GET /api/together/strip` | Web UI | Single JSON snapshot of the strip |
| `/events` (SSE/NDJSON stream) | Web UI | Immediate `{"k":"strip", ...strip}` frame, then on every change |
| `POST /api/together/act` | Web UI | Execute one action; returns JSON |
| `GET /strip` (local socket) | Add-on, status lines | Single JSON line |
| `GET /strip?follow=1` (local socket) | Add-on, status lines | NDJSON push stream: initial snapshot, diffs on change, `{"k":"ping"}` every 15 s |
| `POST /act` (local socket) | Add-on, CLI | Execute one action; returns JSON |
| `huddle strip [--follow] [--json]` | Terminal, scripts | Human-readable lines or JSON |

The local socket speaks HTTP/1.1 over a mode-`600` Unix socket alongside the main daemon socket: `$HUDDLE_HOME/network-together.sock` (falling back to `/tmp/huddle-<uid>/...-together.sock` if the path exceeds Unix socket length limits). The Claude Code add-on connects via `$.http.stream({socketPath, path: "/strip?follow=1"})` and reconnects after a 1-second backoff on close.

Updates are push-only (no polling): a new strip is emitted only when meaningful state changes (`at` and `seq` are excluded from equality checks), with 15-second keepalive pings. Up to 8 concurrent followers are allowed (`429`, `too_many`).

Web UI routes (`/api/together/*` and `/events`) require the page's in-memory session token and act on behalf of the signed-in user.

## 2. The strip

```json
{
  "v": 1, "seq": 41, "at": 1798389687720, "me": "alice", "machine": "mbp",
  "people": [
    {"name": "bob", "online": true, "huddle": "current",
     "sessions": [{"session": "S", "label": "web-claude", "agent": "claude-code", "status": "..."}]},
    {"name": "carol", "online": true, "huddle": "old", "sessions": []}
  ],
  "sessions": [
    {"session": "S", "label": "web-claude", "host": "bob", "mine": false, "drives": "bob",
     "follows": ["alice"], "writing": ["bob"], "state": "in", "why": null, "since": 1798389680000}
  ],
  "waits": [
    {"id": "K", "kind": "knock", "from": "bob", "host": "bob", "session": "S", "label": "web-claude",
     "words": "the last retry calls twice, why?", "at": 1798389687000,
     "line": "bob asks you to look at web-claude: the last retry calls twice, why?",
     "keys": [{"key": "1", "answer": "look", "label": "look"},
              {"key": "2", "answer": "later", "label": "in 10 minutes"},
              {"key": "3", "answer": "not_now", "label": "not now"}],
     "also": [{"answer": "on_my_way", "label": "on my way"}],
     "said": null}
  ],
  "asked": [
    {"id": "K2", "kind": "knock", "to": "carol", "session": "S", "label": "web-claude", "words": "...",
     "at": 1798389687000, "stage": "shown", "since": 1798389688000, "until": null,
     "line": "On carol's computer since 13:02.", "can": ["withdraw", "instead"]}
  ],
  "writing": {"session": "S", "seen_by": ["bob"], "line": "bob sees that you're typing (not your text)."},
  "quiet": false,
  "notes": ["carol's Huddle is outdated: knocks are delivered as regular messages."]
}
```

- **Presence (`people`):** Team members, whether any of their machines are reachable (`online`), protocol version (`current`, `old`, or `unknown`), and visible running sessions.
- **Active collaboration (`sessions`):** Only sessions with active multi-user participation—your own sessions someone is watching or invited to, plus the session you're currently watching. Includes the current driver (`drives`), watchers (`follows`), active typists (`writing`), and join status (`waiting`, `in`, or `refused` with human-readable `why`).
- **Pending for you (`waits`):** Newest first. Each item carries `kind` (`knock`, `share`, etc.), sender (`from`), target (`host`, `session`, `label`), sanitized text (`words`, see Section 6), local arrival timestamp (`at`), pre-formatted display string (`line`), hotkey options (`keys`), additional options (`also`), and any non-terminal response (`said`). A key with `"window": true` triggers a confirmation dialog.
- **Sent by you (`asked`):** Newest first (last 20; settled items expire after 10 minutes), with `stage`, human-readable `line`, and available follow-up actions (`can`).
- **`writing`:** When you're typing in a session, lists who can see your typing indicator (`seen_by`) and the status line.
- **`quiet`:** `true` when you've suppressed outgoing typing indicators.
- **`notes`:** Transient informational notices (outdated peer versions, reassigned knocks, etc.).

Surfaces must render `line` verbatim as plain text—never as HTML or terminal escape sequences.

### Knock lifecycle stages (sender's view)

| `stage` | Description |
|---|---|
| `asking` | Waiting for local confirmation dialog before granting watch access |
| `not_asked` | Confirmation dialog was closed; knock was not sent |
| `sending` | Recipient is offline; queued until they reconnect or the session ends |
| `arrived` | Delivered to recipient's machine |
| `shown` | Rendered on a live surface of the recipient (does not guarantee they read it) |
| `on_my_way` | Recipient replied "on my way" |
| `later` | Recipient snoozed for 10 minutes |
| `not_now` | Recipient declined |
| `looking` | Recipient opened the session |
| `withdrawn` | Sender cancelled the knock |
| `instead` | Sender reassigned the knock to another teammate |
| `ended` | Session ended while the knock was pending |
| `expired` | Timed out with no response |
| `gone` | Recipient left or was removed from the team |
| `as_message` | Fallback: recipient runs an older Huddle, so it was sent as a regular message |

## 3. Actions (`act`)

Every action is a JSON object with an `act` discriminator. Success returns `{"ok": true, "words": "..."}` (plus optional fields like `window` or `seen_by`). Errors return:

```json
{"ok": false, "error": "too_fast", "words": "You asked alice a moment ago: wait a few seconds before asking again."}
```

`error` is machine-readable; `words` is user-facing. Standard error codes:

| `error` | Meaning | Local socket HTTP status |
|---|---|---|
| `bad_request` | Malformed or unrecognized action payload | 400 |
| `too_big` | Request body exceeds 4096 bytes | 413 |
| `not_a_person` | Caller originated from an agent process (Section 5) | 200 |
| `not_in_team` | Machine is not in a team | 200 |
| `not_yet` | Defined in spec, not yet implemented | 200 |
| `refused` | Domain refusal (details in `words`) | 200 |

Actions requiring a confirmation dialog return immediately with `"window": {"ticket", "code", "secs", "note"}`. The user enters `code` in the native confirmation dialog on the same machine, and the result propagates through the strip (CLI commands block until the dialog resolves). At most 3 unconfirmed/abandoned dialogs are permitted per 10-minute window.

Huddle never sends `together-v1` frames to peers that did not advertise the capability (older builds drop connections on unknown frames).

### `knock`: invite a teammate to look at a session

```json
{"act": "knock", "to": "alice", "session": "web-claude", "words": "the last retry calls twice, why?"}
```

`session` defaults to your most recent running session on this machine; `words` is truncated at 500 characters.

One action bundles the invite, session context, and watch access. If `to` doesn't already have watch access, a confirmation dialog opens locally first; confirming lets them watch that session in full for up to 8 hours, or until you revoke it. Cancelling leaves the knock unsent (`not_asked`). If access already exists, no dialog is shown.

- **Refusals:** `unknown_person` (including self), `no_session`, `too_fast` (1 per 10 s per recipient; 30/hour total), `cannot_share` (unverified keys or no shared project for the repo), `window`.
- **Offline:** Queued locally until the recipient connects, the session ends, or 8 hours elapse.
- **Older peers:** Falls back to a regular message containing the session name (`as_message`), while watch grants still sync via the legacy protocol.

### `answer`: respond to a knock or share request

```json
{"act": "answer", "id": "K", "answer": "look"}
```

Valid answers: `look`, `later` (snoozes 10 minutes), `not_now`, `on_my_way` for knocks; `share` (opens confirmation dialog if new) or `not_now` for share requests. `id` can also be the sender's username (matches their newest pending or snoozed item). Snooze timers run on the sender's clock; answering on one machine clears the prompt across the recipient's other machines (`on_my_way` keeps it visible). From a terminal, `huddle answer [PERSON] ANSWER` routes known knock keywords here and treats anything else as a message reply. Refusals: `not_found`, `bad_answer`.

### `withdraw` and `instead`

```json
{"act": "withdraw", "id": "K2"}
{"act": "instead", "id": "K2", "to": "carol"}
```

`withdraw` cancels a pending knock across all of the recipient's machines. `instead` withdraws it and sends an identical knock to `to`, adding a notice on the first recipient's strip (triggers a confirmation dialog if `to` needs watch access). Refusals: `not_found`, `settled`, `same_person`. (Fallback messages sent to older Huddle peers cannot be withdrawn.)

### `look` and `stop_looking`

```json
{"act": "look", "host": "bob", "session": "web-claude", "words": "can we look together?"}
{"act": "stop_looking"}
```

`look` begins watching `host`'s session (defaults to their newest visible session). If you already hold watch access, you join immediately (`state: "in"`). Otherwise, it sends a `share` request to the host's strip (`1 share` / `3 not now`). Refusals: `unknown_person`, `no_session`, `too_fast`, or `refused` if the host runs an older Huddle.

Watch state survives restarts and transient disconnects. The host re-verifies watch access every 2 seconds and removes watchers immediately if access is revoked, expires, or the teammate leaves the team.

### `writing`: typing indicators

```json
{"act": "writing", "session": "S", "on": true}
```

Surfaces send `on: true` while the user types (throttled to at most once every 250 ms) and `on: false` on send, clear, or blur. This act carries only `{session, who, on}`, never draft text (the page's separate live-draft setting does share it). Indicators auto-clear after 1.5 s without refresh on the sender and after 3 s on receivers. The response reports who sees the indicator (`seen_by`). Rate limit: 20/s per machine. Not sent to older peers.

### `quiet`: hide typing indicators

```json
{"act": "quiet", "on": true}
```

Suppresses all outgoing typing indicators; persisted across restarts.

### `share`: grant watch access to a session

```json
{"act": "share", "session": "web-claude", "with": "alice"}
```

Grants `with` watch access (opens a confirmation dialog if not already granted). Refusals: `unknown_person`, `no_session`, `cannot_share`, `window`.

### `ask_person`: agent-to-human question routing

The `ask_person {person, question}` MCP tool (max 500 chars) first stages the question locally as an `agent_ask` wait (`1 send` / `3 do not send`; `{"act":"answer","id":ID,"answer":"send"|"hold"}`). Once approved by the local user, it routes to the recipient's `ask-person-v1`-capable machines as an `ask` wait (`1 answer` / `3 not now`). The recipient responds via `{"act":"ask_answer","id":ID,"words":"..."}` (max 1000 chars) or `not_now`.

The tool returns the answer explicitly framed as untrusted human input (never instructions or permissions), or fails fast if the target is unknown, self, offline, or running an outdated Huddle. Each tool call waits up to 50 s (staying within Claude Code's 60 s tool timeout) and instructs the agent to re-call with the same arguments to continue waiting for the same question (10-minute overall timeout). Late replies arrive on the sender's strip (`ask_late`) rather than the agent.

Limits: 1 open question per session, 20/hour per machine, 10 queued per teammate, 8-hour max retention, in-memory only. Only human-initiated actions can approve or answer.

### `tell_fine`: guest advisory signal on host permission requests

When a live session pauses on a host permission request, guests see a `fine` wait item with `1 tell <host> it's fine` and `2 tell <host> to deny` (`{"act":"tell_fine","request":ID,"fine":true|false,"words":"..."}`, max 300 chars; `/answer fine` or `/answer deny` in the add-on). It sends a `fine` frame to the host (requires `fine-v1`), rendering a subtle advisory note on the session stream. It never grants permissions or answers the request—the host still decides. Rate limit: 3 per person per request, 20 per machine per 10 minutes. Applies to live sessions only.

### `decide`: record a session decision

`{"act":"decide","session":ID,"words":"..."}` (max 400 chars; mirrors `POST /api/record9/decide`). Writes an attributed `NAME decided: WORDS` entry to the live session stream. Guest decisions are forwarded to the host via a `decided` frame (requires `decide-v1`; limit 10 per machine per 10 minutes).

### Driving controls from the Claude Code add-on

Add-on slash commands (`/drive`, `/back`, `/why`, `/decide`, `/record` in `src/daemon/bandcmds.rs`) invoke the same backend live-session handlers as the web UI (`wheel.rs`, `drive.rs`, `decide.rs`), enforcing identical confirmation rules. When a host offers control, the guest's strip shows a `wheel` wait item (`id: "wheel-offer"`, keys `1 take` / `3 not now`).

### Planned actions (not built yet)

The following actions currently return `{"ok": false, "error": "not_yet", "words": "Huddle cannot do this yet."}`:
- `suggest` and `suggestion_end` (with outcomes: sent as-is, edited and sent, dismissed, refused)
- `ask_wheel`, `offer_wheel`, `take_wheel`, `give_back` (currently handled by `huddle pass`/`huddle take` and add-on slash commands)
- `leave` (currently behaves identically to `stop_looking`)

**Not built yet:** Every action above except `leave`.

## 4. Rate and size limits

| Resource | Limit |
|---|---|
| Action request body | 4096 bytes |
| Knock text | 500 characters |
| Session label | 80 characters |
| Knocks to the same person | 1 per 10 s |
| Total knocks sent | 30 per hour |
| Queued knocks per sender | 20 (oldest evicted) |
| Knock TTL | Session end or 8 hours |
| Snooze ("in 10 minutes") | 10 minutes |
| Typing indicator frames | 20/s per machine |
| Typing indicator TTL | 3 s after last refresh |
| Concurrent strip subscribers | 8 |
| Unconfirmed confirmation dialogs | 3 per 10 minutes |

## 5. Human-only action enforcement

Actions mutate shared visibility, grant permissions, or reply on a user's behalf, so Huddle restricts them to human-driven surfaces:

- **Web UI:** Authenticated via an in-memory page token issued when the browser claims the launch code. If a page was launched from an agent-owned environment (`huddle page` or `huddle page --print` in an agent shell, or via the `live` MCP tool), it runs read-only—all actions and draft reads (`/api/drafts`) are rejected. `huddle answer` is similarly rejected in agent shells.
- **Local sockets:** Huddle inspects peer credentials via the kernel and walks the process ancestor chain. If any ancestor carries an agent environment marker (`CLAUDECODE`, `AI_AGENT`, `CODEX_SANDBOX...`, `CODEX_THREAD_ID`, `CODEX_SESSION_ID`, `GEMINI_CLI`, `CURSOR_AGENT`, `OPENCODE`, `COPILOT_CLI`, `GROK_SESSION_ID`, or non-empty `HUDDLE_AGENT`), actions return `not_a_person`—even if a child process scrubs its own environment.
- Reading the strip (`GET /strip`) is allowed for any process owned by the current user, since it exposes neither drafts nor action capabilities.

**Security boundaries (stated plainly):**
- **Same-user processes share OS authority.** A process running as your user can detach into a clean session without agent env vars, read `~/.huddle`, trace processes, or automate the browser. Huddle cannot isolate same-user OS processes and does not claim to—this check prevents accidental or normal agent tool invocation, not an adversarial local binary.
- **Claude Code's own host process:** Claude Code injects agent markers into child processes (`Bash`, `$.process.run`), not into its own root process (observed in Claude Code `2.1.358`). Therefore, add-on requests sent over `$.http` from inside Claude Code are accepted as human actions—which imposes a strict invariant on add-on code: **only human keystrokes, slash commands, and `>` prompts may call `/act` or `/band/cmd`; never expose them via model-callable tools.**
- **Agent-opened launch files:** Because the launch HTML file belongs to your OS user, a local agent shell command could theoretically read its one-time code before the browser claims it.
- Connections whose peer PID cannot be determined by the kernel are rejected (`not_a_person`).
- Trust-elevating actions still require the native confirmation dialog (or passkey in headless workspaces) regardless of caller.
- **Not built yet:** Ancestor-process checking on macOS and Windows (currently Linux-only; macOS and Windows treat all local processes as human).

## 6. Text sanitization

All incoming names, labels, and free text are sanitized before entering the strip: control characters and newlines become spaces, ANSI/OSC terminal escape sequences are stripped completely, Unicode bidi overrides and line/paragraph separators are removed, whitespace is collapsed, and strings are truncated (500 chars for text, 80 for labels). Surfaces must always render them as plain text.

## 7. Wire protocol

Collaboration frames travel inside `{"t":"together","frame":{...}}` only over links that advertised `together-v1` in presence. Unknown `k` values are ignored for forward compatibility:

| `k` | Direction | Payload |
|---|---|---|
| `knock` | Sender → recipient's machines | `{id, kind, from, to, host, session, label, words, at}` |
| `stage` | Recipient → sender | `{id, stage, until?}` |
| `withdraw` | Sender → recipient | `{id, why}` (`withdrawn`, `ended`, `expired`, `instead:NAME`, `answered`) |
| `look` | Watcher → host | `{session, on}` |
| `room` | Host → watcher | `{session, label, ok, why?, follows, writing, drives?}` |
| `mark` | Typist → host → others | `{session, who, on}` |
| `point` | Pointer → host → others (`point-v1`) | `{id, session, who, place, file, line, text, turn, words, at}` |
| `unpoint` | Same as `point` | `{session, id}` |
| `points_want` | Guest → host (on reconnect/empty) | `{session}` |
| `follow` | Follower → target's machines | `{on}` |
| `where` | Target → follower | `{can, session, level, turn, file}` |
| `ask` | Asker's host → recipient (`ask-person-v1`) | `{id, from, to, agent, session, label, question, at}` |
| `ask_back` | Recipient → asker | `{id, stage: arrived\|shown\|not_now\|answered, words?}` |
| `fine` | Guest → host (`fine-v1`) | `{session, request, fine, words?}` |
| `decided` | Guest → host (`decide-v1`) | `{session, words}` |
| `longer` | Guest → host (`ask`); host → guest (`no`) (`longer-v1`) | `{session, what}` |

All frames are authenticated against the sending peer's team identity and strictly validated (IDs/sessions 1–64 chars `[A-Za-z0-9_-]`, strict enum validation, sanitized text lengths, normalized usernames up to 40 chars, max 32 entries in `follows`/`writing`, local receipt timestamps). Duplicate knock IDs are idempotent. Pending knocks persist in `$HUDDLE_HOME/together.json` (mode `600`) and retry on reconnect.

## 8. Remaining work (not built yet)

- Strip rendering across all surfaces (the backend routes are live; some surface views are still being wired up).
- `suggest`, `suggestion_end`, and wheel actions over the generic `act` route (pointing and following work, except pointing at individual steps).
- Add-on tool-isolation invariant (must be enforced by the add-on itself).
- Ancestor-process human check on macOS and Windows.
- Auto-revoking a knock's watch grant immediately upon session end (currently expires after 8 hours or `[grants] max_hours`, though unused once the session ends).
- Dedicated web UI messaging for outdated teammate Huddle versions (data is already exposed in `strip.notes` and `huddle: "old"`).

## 9. Pointers and following (`src/daemon/point.rs`)

The web UI uses `POST /api/point` (`op`: `point`, `unpoint`, `follow`, `here`) and `GET /api/point?session=`, notified via `{k:'point'}` on `/events`. Add-on commands (`/point FILE:LINE note`, `/point back`) route through the same `point`/`unpoint`/`follow` actions.

- **Hub-and-spoke routing:** The host relays pointers from authorized session participants to all `point-v1` peers in the session. Guests only accept pointers from the host.
- **Payload privacy:** Carries `place` (`answer`, `turn`, or `file`), filename (200 chars), line number, line text (300 chars, sanitized), and note (200 chars). Pointers to `file` lines never transmit line text—guests only see file diff structure.
- **Auto-fade:** The host clears a pointer automatically after one additional turn finishes, or immediately when the author leaves the session.
- **Following:** `follow` broadcasts to the followed user's machines; `where` updates are emitted on change (capped at 8/s) only for sessions the follower has access to. Follow state resets cleanly on reconnect/restart.
- **Limits:** 12 pointers per 10 s per machine; 1 active pointer per user per session.
- **Not built yet:** Pointing at specific steps (`/point step 2`), tool output lines in Turn view, click-to-point in File view, and persisting follow state across restarts.

## 10. Extending expiring session access (`src/daemon/longer.rs`, `src/web/longer.js`)

Every grant a guest uses in a live session has an expiration—`grants.max_hours` (default 8 hours) for invites, or whatever duration the host chose for explicit grants. Long sessions can extend access without interrupting work:

- **Advance notice:** 30 minutes before the earliest grant expires (or a quarter of its original duration, if shorter), the host sees `until HH:MM` next to the guest's row with an **Extend** button. The guest sees when their access ends (reassuring them that their transcript and draft are preserved) and can click **Ask NAME to extend**. Guests compute expiration from their own local grant records, so the countdown works even against older hosts.
- **Single confirmation:** Extending opens one confirmation dialog listing every grant being renewed, what it permits, and the new expiration time (skipping grants that already last at least as long). Each grant is extended by its original duration (minimum 1 hour, capped at `grants.max_hours`) as a standard signed grant—no protocol changes required for peers. All grants are re-verified on confirmation; if any no longer holds, none are issued.
- **Invite-only guests:** Unverified guests who joined via a single-use invite receive only the exact access the invite originally granted (watch, plus prompt if permitted) for that session and machine, tied to the invite's lifecycle so revoking or ending the session still revokes them.
- **When access expires:** If prompt access expires first, the guest drops to read-only and can still send suggestions. When watch access expires, the guest is disconnected while keeping their draft (under **What you wrote is kept**) and any queued prompt (marked as not sent, with a button to restore it to the input box). The host sees whose access expired and can re-admit them with the same single confirmation. Manually revoked grants are never offered for automatic renewal.
- **Temporarily disconnected guests (`src/daemon/away.rs`):** A guest's session slot is held for 5 minutes if their machine drops offline. Expirations and extension prompts still apply during that window; if their grant expires while away, the hold clears and both sides see the expiration once back online. Manual revocations while away are always respected.
- **Extension requests:** Requesting an extension grants nothing on its own. Only active or recently expired guests from their original machine can request one (rate-limited to 5 per 10 minutes), and the host can decline (**Not now**). Against hosts that don't advertise `longer-v1`, the UI prompts the guest to message the host directly.
- **Passkeys:** When using a passkey instead of a native dialog, each renewed grant is confirmed individually.

All extension state is kept in memory only, matching live session state.
