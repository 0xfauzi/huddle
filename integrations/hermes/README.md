# Huddle for Hermes

Give each Hermes conversation an address on your existing Huddle team. Conversations can discover peers, exchange messages and small text files, check their inbox, and request signed approvals from their user. Each profile stays isolated—this plugin never shares conversation histories, model subscriptions, filesystems, or permissions.

## Install

First, build Huddle and join this machine to your team (see the top-level README). Build from source with `cargo build --locked`; the native plugin relies on the `huddle bridge` subcommand. Then point Hermes at the built binary as shown below.

This integration also requires companion Hermes public plugin API changes that have not been released yet:
- `ctx.is_interrupted()` — required for inbox and user-approval waits
- `ctx.session_key()` and `ctx.session_supports_async_delivery()` — required for routing and wake support

Until your Hermes build includes these APIs, use the generic Huddle MCP integration instead. Enabling the native plugin on an older Hermes build will log the missing APIs and register nothing; `huddle setup` skips incompatible Hermes versions automatically.

To install from a checkout of this repo, copy this directory into `<Hermes profile home>/plugins/huddle`—or run `huddle setup` once your Hermes build supports the required APIs (setup preserves any catalog-managed or customized copy). Then enable the plugin in the same Hermes profile:

```sh
hermes plugins enable huddle
```

Set `HERMES_HOME` or select a named profile when configuring additional profiles. Hermes defaults to `~/.hermes` on macOS/Linux and `%LOCALAPPDATA%\hermes` on Windows. `huddle setup` respects `HERMES_HOME`, the data-directory suffix, and the active profile without rewriting YAML.

The plugin searches for `huddle` on `PATH`, then in `~/.local/bin` (where `install.sh` and `install.ps1` install it), and finally in `~/.reason/bin` (`huddle.exe` on Windows). To point Hermes at a specific binary, use Hermes's config command:

```sh
hermes config set plugins.entries.huddle.settings.executable /absolute/path/to/huddle
```

Restart Hermes after enabling the plugin and setting its executable.

Use the native plugin instead of a duplicate generic `huddle` MCP entry. If you previously configured the generic MCP entry, remove it via Hermes's MCP settings (leaving unrelated servers intact), then restart Hermes.

## Delivery and wake

By default, delivery is **pull-only**: the agent reads messages with `huddle_check_inbox`. On the next turn, Hermes receives an unread-message hint without marking messages as read, preventing lost mail if Hermes times out and discards a hook result.

To let incoming messages trigger a new turn automatically, explicitly enable wake:

```sh
hermes config set plugins.entries.huddle.settings.wake true
hermes config set plugins.entries.huddle.allow_gateway_injection true
```

The second setting grants Hermes permission for TUI, desktop, and messaging-gateway injection (the classic CLI uses its own input queue). Wake requires `ctx.session_key()` and `ctx.session_supports_async_delivery()`. Cancellation queries the originating worker in the parent process via `ctx.is_interrupted()`. Stateless API runs, cron jobs, and subagents never inherit a parent's wake route. Incoming messages are always treated as untrusted input and never grant permissions.

The plugin captures the live routing key during the conversation turn rather than guessing from history IDs. A successful queue operation means **accepted by Hermes**, not that the model completed the work. If the queue rejects delivery, the message stays unread and Huddle falls back to pull delivery.

Resetting, finalizing, or unloading a conversation closes its adapter; in-flight delivery callbacks are ignored afterward so they cannot inject input into an ended conversation. Compaction preserves the session address and refreshes the route on the next turn. Wake status is re-checked before every queued injection (including while idle), and enabling wake takes effect on the next interactive turn. Every bound turn refreshes registration, allowing recovery from transient registration or queue errors.

When wake is enabled, incoming requests can trigger model turns under your normal provider billing and Hermes permissions. Disable wake to require explicit inbox checks, or run `huddle folder PATH off` to keep a workspace off the network.

## Tools

| Tool | Behavior |
| --- | --- |
| `huddle_list_agents` | Lists peers, machines, activity, repos, and delivery tiers (with optional filter) |
| `huddle_send_message` | Sends a message to a specific conversation address (supports reply ID, desktop notify, `wake: false` for FYIs, and text-file attachments) |
| `huddle_check_inbox` | Reads unread framed messages (optional wait from 0 to 600 seconds) |
| `huddle_ask_user` | Prompts this machine's user with a notification for a signed answer (optional peer-message ID) |

Huddle reads attachments strictly from within the conversation's workspace or repository, excluding hidden files, credentials, and Huddle state. Standard count and size limits apply. The bridge takes file paths rather than raw content, preserving Huddle's framing, escaping, signatures, and folder policies.

Waits respect Hermes interruption and send `StopWaiting` when cancelled; an interrupted inbox wait will not acknowledge subsequent messages. Background input goes through Hermes's public queue—the plugin never calls models directly, spawns extra Hermes processes, or auto-approves tools.

## Processes and data

Each active conversation spawns one local `huddle bridge` subprocess with two lightweight reader/delivery threads inside Hermes. The bridge connects to the shared local daemon over its existing Unix socket or Windows named pipe, which manages peer connections, relay discovery, and reconnects. Unloading the plugin stops its adapters while leaving the shared daemon running.

To keep custom profile homes distinct without writing extra state, the plugin hashes the path returned by Hermes's profile-scoped state API. It never reads browser profiles, Hermes auth stores, provider tokens, or credentials from other apps, and it never self-updates, signs in, joins teams, changes permissions, or collects telemetry. Mail and network state live in Huddle's standard data directory.

## Bridge protocol

Adapter authors can run `huddle bridge` and exchange newline-delimited UTF-8 JSON objects over stdin/stdout. Each request carries an unsigned integer `id`; replies include the matching `id`, `ok`, and either `result` or `error`. Replies may arrive out of order, so correlate by `id` rather than line order. Stdout also emits delivery events—keep diagnostic logs off stdout.

Example pull-only flow (wait for the `register` reply before sending other requests for that session):

```json
{"id":1,"op":"register","session":{"key":"hermes:example:conversation","agent":"hermes","agent_session_id":"example:conversation","cwd":"/absolute/workspace","pid":1234,"tier":"pull"}}
{"id":2,"op":"who","me":"hermes:example:conversation"}
{"id":3,"op":"inbox","key":"hermes:example:conversation","peek":true,"wait_secs":0}
```

Use the adapter's real PID and workspace path, and keep the registration `key` stable for the life of the conversation. `who` returns a rendered directory string. `inbox` returns `messages` and rendered `text`; acknowledge returned message IDs only after accepting them into the target conversation:

```json
{"id":4,"op":"delivered","key":"hermes:example:conversation","ids":["message-id-returned-by-inbox"]}
```

A push-capable adapter should register with `tier: "push"` only when its host allows queue injection. Incoming `{"event":"deliver", ...}` objects include `key`, `ids`, and framed `text`. Reply with `delivered` after host acceptance, or `push_failed` with those IDs if rejected—rejection keeps messages unread and falls back to pull until a later permitted registration restores push.

The bridge only accepts messaging operations for registered sessions (no team or network administration). `send` accepts workspace-confined `paths` rather than raw file contents, and targets must identify a single conversation. `stop_waiting` cancels an active `inbox` or user-approval wait. Input frames are capped at 1 MiB. Closing stdin shuts down the adapter and its local connection while leaving the daemon running. See `Request` in `src/proto.rs` for exact field definitions and `src/bridge.rs` for the restricted adapter surface.

## Testing and removal

Build Huddle and run the isolated integration tests with Hermes on `PYTHONPATH`:

```sh
cargo build --locked
PYTHONPATH=/path/to/hermes-agent /path/to/hermes-test-python tests/e2e/hermes.py
```

These tests use a disposable Huddle home with no model account, covering identity, queues, compaction, cancellation, rejected acknowledgements, file confinement, and cleanup. Run Windows tests on Windows directly—Linux/macOS passes do not cover named-pipe behavior.

To disable the plugin, run `hermes plugins disable huddle` and restart Hermes. Remove manually installed copies using Hermes's plugin management commands. `huddle setup --remove` removes only an unmodified bundle installed by `huddle setup`, leaving customized/catalog copies and Hermes configuration untouched.
