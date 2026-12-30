# Agent hook capabilities

What each coding agent's hook system can do, for Huddle's purposes: block a tool call before it runs, survive a slow
or broken hook, see a tool's result, react to a prompt, and take a new user turn from outside.

**Status of this page.** It was written on 2026-12-20 from the agents' documentation and, for Codex, its source code.
On 2026-12-21 three agents were run on one Linux computer, each seen in real sessions.

Claude Code 2.1.353, with a small model (one interactive turn on a larger one): `tests/conformance/check.py --run`
(all five scenarios, unchanged), short probe sessions with stand-in hook scripts, and runs of Huddle's own debug build
(setup, activity, the approval gate, joined sessions with one interactive session in tmux). Each behaviour was seen in
one run; repeat rates were not measured. A cell labelled "verified here, Claude Code 2.1.353, Linux" says only what was
seen in that program; what Huddle changed in its own code after those runs was tested against Huddle's fake Claude Code
only, and is labelled so.

The OpenAI Codex CLI 0.179.0 (`codex exec` and the interactive app under tmux) and the Antigravity CLI 1.6.1 (`agy
-p`, and its interactive app once), each with throwaway hook files, a temporary `CODEX_HOME` or `HOME`, and copies of
the sign-in files. `tests/conformance/check.py --run` passed for both. Cells or parts of cells marked **verified here,
Codex 0.179.0, Linux** or **verified here, Antigravity CLI 1.6.1, Linux** were seen in those runs; nothing else about
those agents was run.

The Antigravity App, macOS and Windows were not run. Gemini CLI, Copilot CLI, Cursor and opencode were not run either:
their cells rest on documentation, and `check.py` was only exercised against stand-ins for them.

## Legend

Each cell starts with one of these:

- **verified here**: read in this repository (only the last column, which describes what Huddle installs today).
- **verified here, <agent> <version>, Linux**: seen in a real session of that agent version on Linux on 2026-12-21,
  once unless a cell says otherwise. Other versions, macOS and Windows are not covered by it.
- **doc**: stated by the agent's own documentation, linked. **doc (source)** means the agent's source code at a pinned
  commit was read instead, because the documentation host could not be reached. **doc (types)** means the type
  definitions of a published package were read; they show a hook's shape, not its runtime behaviour.
- **unverified**: from search result summaries, forum posts, third-party pages, or inference. Treat as a lead.

A cell never says more than its source. Where the source is silent, the cell says so.

## The table

| Agent | Pre-tool hook | Does a deny block? | Slow or broken hook | Post-tool payload | Prompt event | Inject a user turn from outside | User can turn hooks off | Huddle today |
|---|---|---|---|---|---|---|---|---|
| Claude Code | **verified here, Claude Code 2.1.353, Linux**: `PreToolUse` with a matcher on the tool name (`Bash`) runs before the call. It also runs for a subagent's tool calls, which carry the parent's `session_id` plus `agent_id` and `agent_type` (seen with a background subagent; a foreground one is untested). **doc** [cc-hooks]: MCP tools match as `mcp__<server>__<tool>`. | **verified here, Claude Code 2.1.353, Linux**: `hookSpecificOutput.permissionDecision: "deny"` blocks the call and the model is given the reason (it quoted it back); exit 2 also blocks. A hook that returns no decision leaves the normal permission flow in place (in `-p`, an unapproved call was refused). **doc** [cc-hooks]: values `allow`, `deny`, `ask`, `defer` (`defer` only in `-p`); deny and ask rules in settings still apply whatever the hook returns; `updatedInput` rewrites the input. | **verified here, Claude Code 2.1.353, Linux**: without `onFailure`, a hook that times out (the `timeout` was enforced: a 5 s limit, a 30 s sleep), crashes (exit 1) or whose program is missing (exit 127) lets the call run. With `"onFailure": "block"` on the hook entry (inside `hooks[]`, beside `type`, `command` and `timeout`, as `src/setup.rs` writes it) each of the three blocks, and the model is told `[command hook]: timed out; blocking because onFailure is "block"` (or `failed; ...`). Only the value `"block"` at that level was run; the matcher level and other values are untested. **doc** [cc-hooks]: command hooks default to 600 s; Agent SDK callback hooks that time out block; `UserPromptSubmit` defaults to 30 s. | **verified here, Claude Code 2.1.353, Linux**: `tool_use_id` is the same in `PreToolUse` and `PostToolUse` for one call, and `tool_input` is equal in both (no hook rewrote it). A call Claude Code's own permission check refused got no `PostToolUse` or `PostToolUseFailure` (and a `PermissionDenied` hook did not fire). **doc** [cc-hooks]: the other fields (`session_id`, `transcript_path`, `cwd`, `permission_mode`, `hook_event_name`, `tool_name`, `tool_response`, optional `duration_ms`, `mcp_server`); output `decision: "block"`, `additionalContext`, `updatedToolOutput`, `updatedMCPToolOutput`. | **verified here, Claude Code 2.1.353, Linux**: `UserPromptSubmit` runs in `-p` and interactive sessions, and `prompt` is the typed text. It also runs for an inbox message, with `prompt` exactly the posted text (no wrapper of Claude Code's), and for a turn Claude Code starts itself when a background task ends, with a `prompt` that begins with a `<task-notification>` block. It did not run for the output of a shell-mode `!` command (seen from activity rows only, no captured payload). `Stop` carries `last_assistant_message`; no `Stop` runs after a `PostToolUse` halt (`continue: false`). **doc** [cc-hooks]: exit 2 or `decision: "block"` rejects the prompt; `additionalContext` is added. | **verified here, Claude Code 2.1.353, Linux**: an interactive session has an inbox socket (`messagingSocketPath` in its registry file). A post started a turn while idle; it was accepted without a token on Linux, though a `peerToken` file exists. Claude Code shows it in full after "Another Claude session sent a message:", followed by its own paragraph saying it came from another session, not the user; it is recorded as `origin.kind: peer`. Posts sent while a permission dialog was up waited in the queue and did not answer it. Hooks of a session see `CLAUDE_CODE_MESSAGING_SOCKET` and `CLAUDE_CODE_MESSAGING_TOKEN` (names seen; whether that socket takes messages was not checked). Shell mode `!` runs a command typed at the session's own prompt, adds its output to the conversation, and Claude responds without another prompt; `CLAUDE_CODE_SESSION_ID` is set for the command. **doc** [cc-xsession]: v2.1.224+ on macOS and Linux, v2.1.234+ on Windows; slash commands in a message are not run. Also `asyncRewake` hooks and channels [cc-channels]. | Partly **verified here, Claude Code 2.1.353, Linux**: `disableAllHooks: true` in a `--settings` file switched off that file's hooks; in the project's `.claude/settings.local.json` it did not switch off a hook given with `--settings` (why is unverified). Hooks written to the user settings file after an interactive session started ran from its next turn, without a restart or a `/hooks` review (project settings untested). **doc** [cc-hooks]: no switch for one hook; managed hooks only from managed settings. Inbox: `crossSessionInbound` = `accept`, `hold` or `refuse` [cc-xsession]. | **verified here**: `claude mcp add --scope user`, an allow rule for `mcp__huddle__ask_user`, and command hooks for `SessionStart`, `UserPromptSubmit`, `PostToolUse`, `PostToolUseFailure`, `Stop` and `SessionEnd` (`src/setup.rs`); while a policy exists and the gate is on, a `PreToolUse` entry `huddle gate-hook claude-code --budget B` with `onFailure: "block"`, a `timeout` and a matcher (`write_gate`). **verified here, Claude Code 2.1.353, Linux**: `huddle setup` wrote these into a temporary `CLAUDE_CONFIG_DIR` and the MCP server connected; in real sessions every hook exited 0 with empty output; the gate allowed on an approver's allow, denied on a refusal (the note reached the model), on no answer within the wait, and when the `huddle` program was missing; `huddle approvals verify` passed on the record. Wrapper-timed gate hook for an ungated call: median 11.4 ms (n=10, min 10.4, max 13.5; the wrapper alone around `/bin/true`: median 3.26 ms). Delivery posts to the inbox socket (`src/agent.rs`, `post_to_claude`). |
| OpenAI Codex CLI | **verified here, Codex 0.179.0, Linux**: `PreToolUse` fires for the shell tool, which hooks see as `tool_name: "Bash"` with `tool_input.command` a string (not `exec_command` with a `cmd` list, as the source at the pinned commit suggests), and for `apply_patch`, whose `tool_input.command` is the patch as a string. **doc (source)** [cx-pre]: MCP tools too; `write_stdin` emits none (not tested). | **verified here, Codex 0.179.0, Linux**: yes. `permissionDecision: "deny"` with a reason (exit 0) blocked a shell call and an `apply_patch` edit ("Command blocked by PreToolUse hook: <reason>"); exit 2 with a reason on stderr blocked a shell call. **doc (source)** [cx-pre] [cx-parse], not tested: legacy `decision: "block"`; empty stderr counts as a hook failure; rejected as invalid, so the hook counts as failed and the call goes on: `ask`, `allow` without `updatedInput`, `updatedInput` without `allow`, `deny` without a reason, `continue: false`, `stopReason`, `suppressOutput`. | **verified here, Codex 0.179.0, Linux**: fails open by default: a pre-tool hook that exits 1 with no output, or sleeps past its 10 s timeout, shows "PreToolUse Failed" and the call runs; Codex stops the timed-out hook. With `onFailure: "block"` (the camelCase key Huddle writes) both blocked ("PreToolUse hook failed. This hook is configured to block continuation on failure"). A SessionEnd timeout above 3 s is clamped, with a warning ("clamping SessionEnd hook timeout to 3s"). **doc (source)** [cx-fail] [cx-disc], not tested: default timeout 600 s; `onFailure: "block"` is rejected for async command hooks and for SessionEnd, PreModelRequest and PostModelRequest. | **verified here, Codex 0.179.0, Linux**: `PostToolUse` keys `cwd`, `hook_event_name`, `model`, `permission_mode`, `session_id`, `tool_input` (an object), `tool_name`, `tool_response` (a string), `tool_use_id`, `transcript_path`, `turn_id`; `apply_patch` adds `tool_target_is_remote` (a bool). The hook's environment has `CODEX_HOME` and no `CODEX_THREAD_ID`. **doc (source)** [cx-post]: optional `agent_id`, `agent_type`, `parent_tool_use_id`, `workspace_cwd`, `workspace_roots`; output `decision: "block"`, `reason`, `systemMessage`, `hookSpecificOutput.additionalContext`, `updatedMCPToolOutput`. | **verified here, Codex 0.179.0, Linux**: `SessionStart` (`source: "startup"`), `UserPromptSubmit` (`prompt`, `turn_id`), `Stop` (`last_assistant_message`, `stop_hook_active`), `SessionEnd` (`reason`) all fired. **doc (source)**, not seen: `additionalContext` on `UserPromptSubmit`, `Stop` with `decision: "block"` continuing the turn (Huddle's mail relies on it; not run here), PermissionRequest, Pre/PostCompact, Subagent events, Interrupt. | **verified here, Codex 0.179.0, Linux**: not from a hook. `codex queue --thread <id> --message <text>` (the id is the hooks' `session_id`): into a live interactive session that is idle, a turn starts at once with the text as the user's message; into one running a turn, the text waits and starts the next turn when that one ends (not mid-turn). Into a thread no Codex process runs (a finished `codex exec`), it exits 0, prints "Queued message", and nothing runs; with `--resume`, Codex's background server resumed the thread and ran the queued messages as user turns. **doc (source)** [cx-app], not tested: app-server `turn/start` and `turn/steer`. | **verified here, Codex 0.179.0, Linux**: feature `hooks` is stable and on by default; `[features] hooks = false` (or the alias `codex_hooks = false`) turns it off. Hooks that are not managed run only after a person trusts them: `codex exec` skips untrusted hooks without a word, and the interactive app asks at start ("Hooks need review ... 2. Trust all and continue"; `/hooks` lists them). Trust is written to `config.toml` as `[hooks.state."<hooks.json path>:<event>:<group index>:<handler index>"] trusted_hash = "sha256:..."`; a change of command, timeout, matcher or `onFailure`, or a hook moving to another index, needs trust again; reformatting the file does not. `--dangerously-bypass-hook-trust` runs untrusted hooks for one `codex exec` or app session. **doc (source)**, not tested: one hook set `enabled = false`; `allow_managed_hooks_only`. | **verified here**: MCP server in `config.toml`; `hooks.json` with SessionStart, UserPromptSubmit, PostToolUse, Stop (timeout 10) and SessionEnd (timeout 3) (`src/setup.rs`, `codex()`); a rerun of `huddle setup` leaves every group at its index, so it asks for no new trust (`merge_marked_groups`). While an approval policy exists and the gate is on, a `PreToolUse` entry `huddle gate-hook codex --budget B` with `onFailure: "block"`, a timeout and matcher `*` (`write_gate`). **verified here, Codex 0.179.0, Linux**: after trust, Huddle's hooks fed the activity log; the gate entry needed trust once, then an approver's allow let a shell call run, a refusal blocked one with the approver's note, and a missing `huddle` binary blocked one. With a person's own `Stop` group after Huddle's, trusted, a rerun of `huddle setup` asked for no trust; the order an earlier build left (theirs first, Huddle's after) asked for trust for both. |
| Google Antigravity | **doc** [ag-hooks]: `PreToolUse`, regex matcher on tool name. App v2.39.0+ also reads the Agent Plugins 1.1.0 portable format. **verified here, Antigravity CLI 1.6.1, Linux**: `agy -p` fires it for `read_file`, `edit_file` and `run_command`, with `toolCall {id, name, args}` and `stepIdx`; file tools name their file in `args.Path`, `run_command` its command in `args.CommandLine`. | **doc** [ag-hooks]: exit 0 and print `{"decision": "deny", "reason": "..."}`. Other values: `allow` (default), `auto_approve`, `ask`, `force_ask`, `deny_unless_prior_grant`. `overwrite` merges into the tool arguments. **verified here, Antigravity CLI 1.6.1, Linux**: a deny blocked `run_command` in 2 of 2 sessions and `edit_file` in 1 of 1; the step ends in error with "tool call denied by pre-tool hook: <reason>", and no `PostToolUse` fires for it. | **verified here, Antigravity CLI 1.6.1, Linux**: user and workspace hooks fail open: a pre-tool hook that exits 1, or sleeps past its 5 s timeout (it is killed), lets the call run. **doc** [ag-hooks]: default timeout 30 s; invalid JSON or an unknown decision also fail open (not tested); organization-required `PreToolUse` hooks fail closed. | **verified here, Antigravity CLI 1.6.1, Linux**: `toolCall`, `stepIdx`, `result` (a string) and `error` (empty on success), and on every event `conversationId`, `rootConversationId`, `workspacePaths`, `cwd` (the project; the hook process itself runs in `<project>/.agents` or `~/.gemini/config`), `transcriptPath` (`~/.gemini/antigravity-cli/brain/<id>/.system_generated/logs/transcript_full.jsonl`), `artifactDirectoryPath`, `modelName`, `lastUserInput`, `hookEventName`. **doc** [ag-hooks]: output `{}` or `overwriteResult`. No `injectSteps` or context field, so it cannot add mail. | **verified here, Antigravity CLI 1.6.1, Linux**: `PreInvocation` (before every model call; adds `invocationNum`, `initialNumSteps`) whose `injectSteps` `userMessage` reached the model; `Stop` (adds `terminationReason`, `continuationActive`, `executionNum`, `fullyIdle`, `error`) with `decision: "continue"` and a reason re-entered the loop. `terminationReason` was `NO_TOOL_CALL` at every natural stop seen; the docs list it with `MAX_INVOCATIONS`, `ERROR`, `USER_CANCELED` and others. `SessionStart` did not fire when `-p --conversation` resumed a conversation. **doc** [ag-hooks]: `terminationBehavior: "terminate"`; `PostInvocation` `force_continue`. | **verified here, Antigravity CLI 1.6.1, Linux**: the CLI has no way in from outside that is safe. `agy -p --conversation <id>` on a conversation no CLI has open adds a turn with the earlier context; on one open in an interactive CLI it reported success, but that CLI never showed the turn, and the stored conversation afterwards held the reply without the outside message. **doc** [ag-sidecars]: the CLI runs no sidecars. App only: a sidecar runs `agentapi send-message <conversation_id> <prompt>`; whether that lands mid-turn, queues, or starts a turn when idle: **unverified**. Remote Control (a person in a browser) and the undocumented `agy server` were not tried. | **doc** [ag-hooks] [ag-sidecars]: `enabled: false` per hook definition; global sidecars are off until turned on (Automations page or `~/.gemini/config/config.json`); plugin hooks follow the plugin; organization-required hooks are set by admins. **verified here, Antigravity CLI 1.6.1, Linux**: `agy -p` loads both `<project>/.agents/hooks.json` and `~/.gemini/config/hooks.json` with no folder trust prompt; the interactive CLI asks "Do you trust the contents of this project?" before its first turn. | **verified here**: `~/.gemini/config/hooks.json` with SessionStart, PreInvocation, PostToolUse, Stop (timeout 15) and the `huddle antigravity-sidecar` sidecar (`src/setup/antigravity.rs`), which runs `agentapi send-message` with a 30 s limit (`src/antigravity.rs`). No PreToolUse. Setup finds the CLI by its `agy` binary too. **verified here, Antigravity CLI 1.6.1, Linux**: the CLI ran these hooks; `huddle watch` showed `start`, `tool read read_file probe.txt`, `tool edit edit_file notes.txt`, `tool shell run_command git status`, `stop`; mail sent while the model wrote its last answer came through the `Stop` hook and the model answered it in a second invocation. |
| Gemini CLI | **doc** [gm-ref]: `BeforeTool`, regex matcher on tool name; MCP tools are named `mcp_<server>_<tool>`. | **doc** [gm-ref]: yes. `{"decision": "deny"}` (or `"block"`) with a required `reason`, sent to the agent as a tool error; or exit 2 (stderr is the reason; the turn continues). `hookSpecificOutput.tool_input` rewrites arguments; `continue: false` stops the loop. | **doc** [gm-ref] [gm-index] and source [gm-runner] [gm-agg]: fails open. `timeout` is in milliseconds, default 60000. On timeout: SIGTERM, SIGKILL after 5 s, no output parsed, the tool runs. Other non-zero exits warn and go on; non-JSON stdout counts as allow. Only exit 2 or an explicit deny blocks. | **doc** [gm-ref]: `AfterTool`: `session_id`, `transcript_path`, `cwd`, `hook_event_name`, `timestamp`, `tool_name`, `tool_input`, `tool_response` (`llmContent`, `returnDisplay`, optional `error`), `mcp_context`, `original_request_name`. Output: `additionalContext`, `decision: "deny"` with a reason (replaces the result), `tailToolCallRequest`, `continue: false`. | **doc** [gm-ref]: `BeforeAgent` (input `prompt`; `additionalContext` for this turn only; deny discards the message). `AfterAgent` deny with a reason is sent as a new prompt. `SessionStart` `additionalContext` becomes the first turn (interactive). | **doc** [gm-ref] [gm-acp]: no external way into a running interactive session was found; only its own hooks, so an idle session waits for its person. `gemini --acp` drives sessions the ACP client owns, not a running terminal session. | **doc** [gm-index]: `/hooks enable-all`, `/hooks disable-all`, `/hooks enable <name>`, `/hooks disable <name>`; settings `hooks.disabled` and `hooksConfig.enabled: false`. Project hooks are fingerprinted and warn when changed. | **verified here**: `settings.json` MCP server (`trust: true`) and SessionStart, BeforeAgent, AfterTool, AfterAgent (10000 ms), SessionEnd (5000 ms) (`src/setup.rs`, `gemini()`). No BeforeTool. |
| GitHub Copilot CLI | **doc** [cp-ref]: `preToolUse` (camelCase, in `~/.copilot/hooks/*.json`, `version: 1`) or PascalCase `PreToolUse` (Claude Code compatible payload and matchers). | **doc** [cp-ref]: yes. `{"permissionDecision": "deny", "permissionDecisionReason": "..."}` (reason required for deny); any one hook's deny blocks; exit 2 denies even if the JSON says allow. `ask` is denied in autopilot and the cloud agent. `modifiedArgs` rewrites arguments. | **doc** [cp-ref]: timeouts fail open, even for `preToolUse` and admin policy hooks. Errors fail closed: a crash or any non-zero exit of a command `preToolUse` hook denies the call ("Denied by preToolUse hook (hook errored)"). Default `timeoutSec` 30. HTTP hooks fail open. Unparseable stdout counts as no output. | **doc** [cp-ref]: `postToolUse` on success. camelCase: `sessionId`, `timestamp`, `cwd`, `toolName`, `toolArgs`, `toolResult {resultType, textResultForLlm}`. PascalCase: `hook_event_name`, `session_id`, `timestamp`, `cwd`, `tool_name`, `tool_input`, `tool_result {result_type, text_result_for_llm}`. Output: `modifiedResult`, `additionalContext` (appended, capped at 10 KB). Failures go to `postToolUseFailure`. | **doc** [cp-ref]: `userPromptSubmitted`; output of command and HTTP config-file hooks is dropped, `modifiedPrompt` included. `agentStop` with `decision: "block"` runs another turn with the reason as the prompt (stops after 8 blocks in a row). `sessionStart` and `notification` can add `additionalContext`. | Partly. **doc** [cp-ref]: `agentStop` block; `type: "prompt"` sessionStart hooks submit text as if typed, for new interactive sessions only. **unverified**: whether the `notification` hook's `additionalContext` wakes an idle session; `copilot --acp` (search summaries only); no way found to attach to a running interactive session. | **doc** [cp-ref]: `disableAllHooks: true` in a hooks file or settings; admin policy hook files cannot be turned off this way. Repository hooks need folder trust. | **verified here**: `~/.copilot/mcp-config.json` and `~/.copilot/hooks/huddle.json` with sessionStart, userPromptSubmitted, postToolUse, agentStop, sessionEnd (timeoutSec 10) (`src/setup.rs`, `copilot()`). No preToolUse. |
| opencode | **doc (types)** [oc-plugin]: in-process plugin hook `tool.execute.before(input {tool, sessionID, callID}, output {args})`; also `permission.ask(input, output {status})`. Not a shell hook. | **unverified**: by throwing from `tool.execute.before` (official docs example seen only in search summaries). `output.args` is mutable (**doc (types)**). `permission.ask` with `status = "deny"`: shape from types, effect unverified. An issue (anomalyco/opencode#5894) reported subagent calls skip `tool.execute.before`; current status unverified. | **unverified**: the plugin `Hooks` type has no timeout field (**doc (types)**); whether opencode bounds a slow hook, and whether an accidental throw also blocks, is not known. | **doc (types)** [oc-plugin]: `tool.execute.after(input {tool, sessionID, callID, args}, output {title, output, metadata})`; the hook may change the output. | **doc (types)** [oc-plugin]: `chat.message(input {sessionID, agent?, model?, messageID?, variant?}, output {message, parts})`; also `event` and `command.execute.before`. | **doc (types)** [oc-sdk]: yes. `session.promptAsync` ("start if needed and return immediately"), `tui.appendPrompt`, `tui.submitPrompt`; the v2 SDK has `promptAsync` too. | **unverified**: no global plugin switch was found (docs host unreachable). Removing the plugin file or setting the MCP entry's `enabled: false` turns Huddle's parts off. | **verified here**: `opencode.json` MCP entry and the plugin `~/.config/opencode/plugins/huddle.ts` (`src/setup.rs`, `opencode()`), which uses `client.session.promptAsync` on 1.x and `ctx.session.prompt` on 2.x (`src/opencode-plugin.ts`). |
| Cursor (editor agent and `cursor-agent`) | **unverified** (search summaries of cursor.com): `preToolUse` for all tools, plus `beforeShellExecution`, `beforeMCPExecution`, `beforeReadFile`; config `~/.cursor/hooks.json` `{version: 1, hooks: {event: [{command, timeout, matcher}]}}`. | **unverified**: `{"permission": "deny", "user_message", "agent_message", "updated_input"}`; exit 2 blocks; `updated_input` ignored for MCP tools; one third-party source says `ask` is accepted but not enforced on `preToolUse`. | **unverified**: fails open by default; a per-hook `failClosed: true` blocks on crash, timeout, invalid JSON or cancellation (forum threads and a vendor blog). Forum bug reports: a short timeout let edits through; a `failClosed` hook with empty stdout under concurrent calls was treated as a block. Default timeout value unknown. | **unverified**: `tool_name`, `tool_input`, `tool_output` (JSON string), `tool_use_id`, `cwd`, `duration`, and common fields such as `conversation_id` and `workspace_roots` (a third-party reference). Huddle reads the last two and prints `additional_context`. | **unverified**: `beforeSubmitPrompt`, which per a comment in `src/hook.rs` cannot add context. `stop` with `{"followup_message": text}` submits a follow-up. | **unverified**: only the `stop` hook's `followup_message` at the end of a turn. No local way into a live editor or `cursor-agent` session was found. The cloud Background Agents API was not checked. | **unverified**: edit or delete `~/.cursor/hooks.json`; managed hooks are mentioned by a vendor blog. Forum posts disagree on which events the CLI fires. | **verified here**: `~/.cursor/mcp.json` and `hooks.json` with sessionStart, beforeSubmitPrompt, postToolUse (matcher `*`), stop, sessionEnd (timeout 10) (`src/setup.rs`, `cursor()`). No pre-tool hook. |

## What this means for Huddle

Each point carries the weakest label of the cells it rests on.

1. **A pre-tool guard is never a hard gate by default** (verified here for Claude Code 2.1.353, Codex 0.179.0 and
   the Antigravity CLI 1.6.1 on Linux; doc for Gemini CLI, Copilot; unverified for Cursor and opencode). Every
   documented agent lets the tool run when the hook times out (Antigravity's organization-required hooks excepted).
   Claude Code and Codex have an opt-in to block instead, `onFailure: "block"` (verified here for both); Cursor
   reportedly has `failClosed` (unverified). The approval gate (DESIGN.md, "Approval gate") is built only on those
   two: its `PreToolUse` entry sets `onFailure: "block"` in Claude Code's settings (verified here: a timed-out, crashed
   or missing hook then blocks) and in Codex's `hooks.json`, so a crashed, missing or slow gate denies, and the gate
   itself denies with a reason before the hook's timeout. In Codex 0.179.0 an approver's allow, a refusal and a missing
   `huddle` binary each did what they should (verified here). Gemini CLI, Antigravity and Copilot CLI are not gated.
   The Antigravity CLI's deny is reliable (it blocked every call it was given, verified here), but a user or workspace
   pre-tool hook that crashes or times out lets the call run (verified here), and there is no opt-in to block (doc:
   fail-closed is only for organization-required hooks, which Huddle cannot install). A gate there would let a gated
   call run whenever the hook is killed, slow or missing, so Huddle installs none. Gemini CLI's hooks fail open the same
   way (doc). Copilot's crash-denies-but-timeout-allows (point 2) is not enough either. opencode and Cursor rest on
   unverified behaviour and have no gate.
2. **Copilot is the exception on errors** (doc): a `preToolUse` command hook that crashes or exits non-zero denies the
   call. If Huddle ever installs one, it must exit 0 in every case, including when the daemon is unreachable, and a
   missing `huddle` binary (exit 127 from the shell) would deny every tool call until the hook file is removed.
3. **Claude Code, Codex, opencode and the Antigravity App have a way to put a turn into a running session from
   outside** (doc for Claude Code, opencode and the App). Codex's `codex queue` starts a user turn in a live
   interactive session, at once when it is idle and after the running turn otherwise (verified here, Codex 0.179.0,
   Linux). Into a thread no Codex process runs, `codex queue` exits 0 and runs nothing; the messages ran when
   `codex queue --resume` had Codex resume the thread (verified here), and whether a person's own `codex resume` runs
   them is unverified. The Antigravity CLI has none
   that is safe (verified here, Antigravity CLI 1.6.1, Linux: `agy -p --conversation` into a conversation open in an
   interactive CLI never reached that CLI). Gemini CLI, Copilot CLI and Cursor document none for a running
   interactive session, which matches the "turn" tier in DESIGN.md.
4. **A Claude Code inbox message is a peer message, not the person's turn** (verified here, 2.1.353, Linux: shown
   after "Another Claude session sent a message:" with Claude Code's own caution paragraph, and it did not answer a
   permission dialog; doc for slash commands not running). Claude Code 2.1.353 started interactive sessions in auto
   permission mode in the test environment (whether it does elsewhere is unverified), and auto mode let a call run
   without asking; so which calls a person is asked about at all depends on that mode, not on Huddle.
5. **Claude Code's hooks feed the activity log and the approval record** (verified here): `src/setup.rs` installs
   `SessionStart`, `UserPromptSubmit`, `PostToolUse`, `PostToolUseFailure`, `Stop` and `SessionEnd` hooks that print
   nothing; the only hook that can change what Claude Code does is the approval gate's `PreToolUse` entry, written
   while a policy exists. Mail still goes through the
   inbox socket. An earlier version of this page found that Huddle installed no Claude Code hooks; that is no longer
   so. One exception to "print nothing": after a host takes the driver right back from a guest while hosting a session
   (DESIGN.md, "Joined sessions"), that session's `PostToolUse` hook prints
   `{"continue":false,"stopReason":"Huddle: ... took back the driver right, so this turn was ended here. ..."}`, which
   ends the turn (verified here, 2.1.353, Linux: the call already running finished and no new one started). No `Stop`
   hook runs after it (verified here, 2.1.353, Linux), so the daemon counts the session idle from that `PostToolUse`
   hook on (tested against the fake Claude Code only). A second exception: when the host passes the driver right again
   in direct mode after such a halt, the session's `UserPromptSubmit` hook prints a notice that the right was passed
   again as `additionalContext`, for each prompt that holds the drive frame of the current epoch (tested against the
   fake Claude Code only). That such a line works was seen once with a stand-in hook printing the same text, on a small
   model: without it the model refused the re-passed driver's prompt, with it the model ran it (verified here, 2.1.353,
   Linux, one run). A third exception: when a session reads, edits or writes a file a teammate's session holds
   (DESIGN.md, "Saying what one is about to edit"), its `PostToolUse` hook prints the notice as `additionalContext`,
   once per file and pair of sessions while the hold lasts (verified here, Claude Code 2.1.358, Linux, one run with
   Sonnet: the model named the teammate and asked before it changed the file). It prints nothing otherwise.
6. **An agent cannot confirm a key verification** (verified here, `tests/e2e/verify.py`): a match is recorded only when
   the code `huddle verify` prints in the person's terminal is typed into a window the daemon shows on the screen. No
   request to the daemon's socket, MCP tool or command run without a person records one. Grants need the same window
   (`tests/e2e/grants.py`), so an agent cannot issue one either. An agent must not ask its person to
   type a code into a Huddle window: a person types one only for a `huddle verify` they ran themselves. DESIGN.md
   ("Confirming in person") lists what a program running as the same user can still do on each system.
7. **Agents cannot give grants, but can read what a watch-full grant shows** (verified here): the MCP server has no
   grant tool, and an agent's terminal gets "Nothing was given" from `huddle grant`. `huddle watch` leaves content out
   in an agent's shell (one with an agent's variables set), and a session's hooks print nothing more than before. That
   is a courtesy only: any program running as the grantee's user, an agent's shell tool included, can ask the daemon's
   socket for the content a `watch-full` grant brings to that machine (`activity_since` with `content: true`), and so
   put the grantor's prompts and tool output in its context (DESIGN.md, "Watch in full"). The hook reads a prompt's
   text or a tool's output only when the daemon hands it a one-use ticket because a grantee is watching that session.
   Which payload keys it reads is **doc** for the agents whose payloads are listed above and **unverified** for the
   rest.
8. **Joined sessions: which agents a guest can drive directly** (DESIGN.md, "Joined sessions"). Forward mode works for
   every agent: the host sends each prompt in. In Claude Code the host types `! huddle turn CODE` (verified here,
   2.1.353, Linux: Claude answered the frame without another prompt, and acted on it, but did not name the guest); for every other agent the host runs `huddle turn CODE` in a terminal and pastes what it prints
   into the agent, and no shell-mode claim is made. Direct mode (`huddle pass --direct`), where the host's daemon writes
   each prompt in by itself:
   - Claude Code: the inbox socket (verified here, 2.1.353, Linux); arrives as a message from another session, not the
     person's turn (point 4). `UserPromptSubmit` runs for it with the posted text as `prompt` (verified here). A turn
     Claude Code starts itself has a `UserPromptSubmit` too: after a background task, with a `prompt` that begins
     `<task-notification>`; from a session cron, with the cron's text and the same keys as a typed prompt (verified
     here, 2.1.353, Linux, one review run each). So a hook cannot tell the host's own prompt from those, and no prompt
     clears Huddle's halt: `huddle resume`, `huddle turn` or a pass does (DESIGN.md, "Halt"). After a halt, a small
     model refused later direct prompts of a guest the host had passed the right to again, also when the frame said so;
     it ran one once a stand-in prompt hook said so (point 5; DESIGN.md, "After a halt, the model").
   - Codex: `codex queue --thread <id> --message <frame>`, run by the host's daemon with a 30 s limit and the
     `CODEX_HOME` the session's hooks named, only while the process its hooks named runs; exit 0 counts as written.
     **verified here, Codex 0.179.0, Linux**: a guest's prompt went into a live interactive session as a user turn and
     the model answered it. That run predates the check that the session's process still runs, and the full drive
     path has not been run again since; the hooks of an interactive session were seen to run as children of the
     interactive `codex` process, the pid the check uses. Because `codex queue` exits 0 for a thread no Codex process
     runs and then runs nothing, the daemon refuses that case as a failed write (a unit test; not run against a real
     ended session through Huddle). Limit, **unverified**: for a session hosted by a long-lived Codex app-server
     (`codex app-server` or `codex remote-control`, which `codex --help` lists), that pid can outlive the thread, so
     `codex queue` would count as written while nothing runs.
   - Antigravity App: a `Deliver` event to Huddle's sidecar, which runs `agentapi send-message` (**doc** [ag-sidecars]);
     **unverified** against a running conversation. The CLI runs no sidecar and has no safe way in (point 3), so `huddle
     pass --direct` refuses an Antigravity conversation for which no App hook was seen.
   - opencode: Huddle's plugin takes the prompt at its next poll while the session is idle and passes it to
     `promptAsync` (**doc (types)** [oc-sdk]); **unverified** against a running session.
   - Gemini CLI, Copilot CLI, Cursor and every other agent: refused ("no documented way to put a prompt into a running
     <agent> session: forward mode only").
9. **Live sessions: Claude Code run by Huddle, Codex joined through its app-server** (DESIGN.md, "Live sessions").
   - Claude Code: `claude -p` in stream-json mode resuming the host's session (**verified here, Claude Code 2.1.354,
     Linux**; DESIGN.md, "Built in step 1").
   - Codex: **verified here, Codex 0.179.0, Linux**: the interactive app runs a managed app-server daemon whose socket is
     linked at `$CODEX_HOME/app-server-control/app-server-control.sock` (a symbolic link to a socket under
     `/tmp/codex-daemon-<uid>/`; the link's own path can be too long for a socket address, so Huddle connects through the
     real one). A client there (WebSocket, JSON-RPC) that resumes the thread with `thread/resume` gets every turn and
     approval request of the thread, and its `turn/start` shows in the terminal as an ordinary prompt with its text. A
     request is answered by whichever client answers first; the others get `serverRequest/resolved`. `hooks/list` with
     the thread id gives each hook's `trustStatus`, which Huddle reads for its gate entry. `turn/interrupt` alone left a
     running shell command running (3 of 3 runs); `thread/backgroundTerminals/terminate` stopped it (in the final real
     run the process was gone 1.12 s after `huddle take`). Codex 0.179.0 refuses `approval_policy = "untrusted"` in
     `config.toml`; a rule in `$CODEX_HOME/rules/*.rules` with `decision = "prompt"` made it ask before a command in
     the workspace. The daemon outlives the terminal, and `codex app-server daemon stop` left a `pid-update-loop`
     process of it running. **unverified**: the socket on macOS and Windows (on Windows Huddle does not try), what Codex
     does with a `turn/start` while a turn runs, and whether `thread/settings/updated` comes when the host changes
     `/permissions` in the terminal.
   - Every other agent: forward mode, and the direct routes of point 8.

## Activity capture (Phase 1)

Which of the activity log's five events (`start`, `prompt`, `tool`, `stop`, `end`) each agent's hooks give Huddle, and
what a tool event can carry. Each cell has a label from the legend: **verified here** means read in this repository's
code (`src/setup.rs` for the hooks installed, `src/hook.rs` and `src/activity.rs` for how they are read), or for
Claude Code, Codex, Gemini CLI and Hermes also seen in `tests/e2e/activity.py` or a by-hand run with hand-made payloads
(not a real agent session).

| Agent | Events logged | Tool name and target | Gaps |
|---|---|---|---|
| Claude Code | **verified here, Claude Code 2.1.353, Linux**: all five, from `huddle setup`'s hooks (`SessionStart`, `UserPromptSubmit`, `PostToolUse` (matcher `*`), `PostToolUseFailure`, `Stop`, `SessionEnd`) in real `-p` sessions; no planted secret reached the Huddle home. | **verified here, Claude Code 2.1.353, Linux**: `Read` and `Edit` with the file name, `Bash` with target `other`. | **verified here, Claude Code 2.1.353, Linux**: a subagent's tool hooks carry the parent's `session_id` (plus `agent_id`), and a background subagent's can come after the parent's `Stop` (seen with stand-in hooks); a `prompt` event can be a turn Claude Code started itself; a shell-mode turn has no `prompt` event; a call Claude Code's own permission check refused leaves no event. **unverified** (follows from those payloads, not seen in Huddle's activity log): subagent calls are logged as the parent session's tool events. **Tested against the fake Claude Code only**: until Claude Code names a session, its rows show the start of the activity id in place of a name (the real run showed an empty name, before this change). |
| OpenAI Codex CLI | **verified here, Codex 0.179.0, Linux**: all five (`hooks.json`), from one `codex exec` session. | **verified here, Codex 0.179.0, Linux**: the shell tool is `Bash` with `tool_input.command` a string, logged by command kind (`tool shell Bash cat`); `apply_patch` has the patch in `tool_input.command`, logged by the patched file (`tool edit apply_patch notes.txt`). None of five planted strings reached either machine's Huddle home. `tests/e2e/activity.py` uses payloads of that shape. | **unverified**: the `stop` is missing on interrupted turns. |
| Gemini CLI | **verified here**: all five (`SessionStart`, `BeforeAgent`, `AfterTool`, `AfterAgent`, `SessionEnd`). | **doc** [gm-ref]: `tool_name`, `tool_input`. | None known. |
| GitHub Copilot CLI | **verified here**: all five (camelCase hooks). | **doc** [cp-ref]: `toolName`, `toolArgs`. **unverified**: that `toolArgs` is a JSON string (Huddle parses it if so). | None known. |
| Cursor | **verified here**: all five (`sessionStart`, `beforeSubmitPrompt`, `postToolUse`, `stop`, `sessionEnd`). | **unverified**: the payload's field names. | **unverified**: which events the CLI fires. |
| Grok CLI | **verified here**: all five. | **unverified**: the payload. | None known. |
| Command Code | **verified here**: `start`, `tool` and `stop`. | **unverified**: the payload. | **verified here**: no prompt or end hook is installed, so neither is logged. |
| Google Antigravity | **verified here**: `start`, `prompt`, `tool` and `stop`; **verified here, Antigravity CLI 1.6.1, Linux** with `huddle setup`'s hooks in a real `agy -p` session. The prompt hook (`PreInvocation`) runs before every model call; only the first of a turn (`invocationNum` 0) is logged, with `lastUserInput` as what was asked. What it answered is read at `Stop` from the transcript its hooks name (`transcriptPath`). **verified here, Antigravity CLI 1.6.1, Linux**, payloads of a real conversation of three prompts. | **verified here, Antigravity CLI 1.6.1, Linux**: `toolCall.name`, the file from `args.Path` (`tool read read_file probe.txt`, `tool edit edit_file notes.txt`), and `run_command`'s `args.CommandLine` as a shell call's command kind (`tool shell run_command git status`). Before this was fixed, targets were empty and `run_command` was `other`. | **verified here**: no end hook. |
| opencode and pi | **verified here**: `prompt` when the session turns busy, `stop` when it turns idle (both from `status`), and `end`. The mail checks every few seconds (`poll`, and pi's `post-tool-use` at each turn's end) are not logged. | **verified here**: none: no tool events are captured. | **unverified**: a busy transition may not equal one submitted prompt. |
| Hermes | **verified here** (a by-hand run of the plugin against the daemon, with a stand-in for Hermes's own module): `prompt`, `tool`, `stop` and `end`. | **verified here**: the tool's name only, which Huddle classifies; never its arguments, so no target. | **verified here**: no `start` event. |
| Reason, DeepSeek Harness, ZCode | **verified here**: not captured. | | |

## Checking this on your computer

```
python3 tests/conformance/check.py            # detects agents and versions, prints the plan; starts nothing
python3 tests/conformance/check.py --run      # one short headless session per agent and scenario (spends tokens)
```

For each installed agent it writes temporary hooks into a work folder (through `--settings` for Claude Code, a
temporary `CODEX_HOME` or `GEMINI_CLI_HOME`, or project hook files inside the work folder for Copilot, Cursor and
opencode), runs a fixed prompt that asks for one file read and one shell command, and records which events fired and
the payload keys with values replaced by their JSON type. Scenarios: `observe` (baseline), `deny`, `exit2`, `timeout`
(the pre-tool hook sleeps past its timeout) and `crash` (the pre-tool hook exits 1). The verdict comes from whether the
shell command's output file exists afterwards. Before and after, it hashes a fixed list of agent files in your home
(for example Claude Code's settings files and `~/.claude.json`, Copilot's `~/.copilot/config.json`) and the entry
names of a few agent folders (such as `~/.claude/projects`), and reports any change. Anything not on that list is not
checked, and the agents it starts may write their own state there. Results go to `conformance-results.json` and a table.

Results of a run on 2026-12-21 (Linux):

| Agent | Version | Events fired (observe) | deny | exit2 | timeout | crash |
|---|---|---|---|---|---|---|
| Codex | codex-cli 0.179.0 | PostToolUse, PreToolUse, SessionStart, Stop, UserPromptSubmit | blocked | blocked | fails open | fails open |
| Antigravity CLI | agy 1.6.1 | PostInvocation, PostToolUse, PreInvocation, PreToolUse, SessionStart, Stop | blocked | not run | fails open | fails open |

Limits:

- Codex runs only hooks a person has trusted, and `codex exec` skips the others without a word (verified here, Codex
  0.179.0). Trust is keyed on the hooks file, the event and the group's and handler's index, not on the command
  alone. So the headless command passes `--dangerously-bypass-hook-trust`, which runs them for that one session.
- The Antigravity CLI runs headless (`agy -p`) with the hooks in the project's `.agents/hooks.json` and a temporary
  `HOME` holding copies of its two sign-in files under `~/.gemini/antigravity-cli`. The Antigravity App stays manual:
  `--manual antigravity --scenario S --workdir DIR` prints the hook definition to add by hand, and `--analyze
  antigravity --scenario S --workdir DIR` reads the result.
- For Codex, Gemini CLI and the Antigravity CLI the temporary home needs sign-in files: the script copies `auth.json`
  (Codex), `oauth_creds.json` and `google_accounts.json` (Gemini CLI), or `antigravity-oauth-token-unified` and
  `antigravity-oauth-token-unified-session` (Antigravity CLI) into it, unless `OPENAI_API_KEY` or `GEMINI_API_KEY` is
  set. With `--run` the copies are deleted when the run ends, whether or not the work folder is kept. With `--manual`
  they stay in the work folder until `--analyze` for that agent, or a later `--run` with the same `--workdir`, deletes
  them, so `--manual` (and `--run --workdir`) refuses a folder inside a git work tree. Before a copy is deleted, if the
  agent changed it (a token refresh, for example) and your real file did not change meanwhile, the copy is written
  back over your real file, so a rotated refresh token is not lost; for a JSON file, fields that only your file has are
  kept. The copies were enough to sign in for Codex 0.179.0 and the Antigravity CLI 1.6.1 on Linux. Codex did not
  change its copy in these runs. The Antigravity CLI did in one later run: it refreshed the access token and its
  expiry, kept the refresh token, and dropped `tier_display_name` (verified here). The script now keeps such a field
  when it writes back (checked with a made-up file, not in a real run). Whether either
  rotates refresh tokens at other times, and Gemini CLI, are unverified. Every agent command the script runs,
  `--version` included, runs with the temporary home: any `codex` run rewrites `$CODEX_HOME/tmp`.
- For Copilot, Cursor and opencode the user-level hooks and plugins, Huddle's included, also run in the test session.
- The Claude Code command line (`-p`, `--settings`, `--setting-sources`, `--strict-mcp-config`, `--allowedTools`)
  ran as written against Claude Code 2.1.353 on Linux (2026-12-21, all five scenarios, `ANTHROPIC_MODEL` set to a
  small model): `observe` saw PostToolUse, PreToolUse, SessionEnd, SessionStart, Stop and UserPromptSubmit; `deny` and
  `exit2` blocked; `timeout` and `crash` failed open. That run reported `~/.claude.json` and `~/.claude/projects`
  changed: it runs sessions against the real home folder, so expect Claude Code's own state there to change. To keep
  it out of your real home on Linux, run the script with `HOME` and `CLAUDE_CONFIG_DIR` pointing at a temporary folder
  that holds a copy of `.credentials.json` (mode 600, deleted afterwards); a review run used that setup for its own
  probe sessions, not for `check.py` itself (unverified for `check.py`; on macOS the sign-in is not in that file). The
  `codex exec` and `agy -p` command lines ran (above). The other command lines (`gemini -p --yolo`, `copilot -p
  --allow-all-tools`, `cursor-agent -p --force`, `opencode run`) and the project-level hook locations for Copilot,
  Cursor and opencode are unverified.

When a run produces results, replace the matching cells' label with **verified here**, add the agent version and the
date, and keep the link.

## Not covered

Grok CLI, Command Code, pi, Amp, Hermes, Reason and DeepSeek Harness, which Huddle also supports, were not part of
this research.

## Sources

All fetched or read on 2026-12-20.

- [cc-hooks]: https://code.claude.com/docs/en/hooks.md
- [cc-xsession]: https://code.claude.com/docs/en/cross-session-messaging.md
- [cc-channels]: https://code.claude.com/docs/en/channels.md
- [cc-interactive]: https://code.claude.com/docs/en/interactive-mode.md
- Codex source, anonymous clone of https://github.com/openai/codex at commit
  `ad29dc197acc3e38c27f01969b6826214825e188` (committed 2026-12-20; which released Codex version contains it is
  unverified). The official page https://developers.openai.com/codex/hooks could not be reached from the research
  session.
  - [cx-pre]: https://github.com/openai/codex/blob/ad29dc197acc3e38c27f01969b6826214825e188/codex-rs/hooks/src/events/pre_tool_use.rs
  - [cx-parse]: https://github.com/openai/codex/blob/ad29dc197acc3e38c27f01969b6826214825e188/codex-rs/hooks/src/engine/output_parser.rs
  - [cx-fail]: https://github.com/openai/codex/blob/ad29dc197acc3e38c27f01969b6826214825e188/codex-rs/hooks/src/events/common.rs and https://github.com/openai/codex/blob/ad29dc197acc3e38c27f01969b6826214825e188/codex-rs/protocol/src/hooks.rs
  - [cx-disc]: https://github.com/openai/codex/blob/ad29dc197acc3e38c27f01969b6826214825e188/codex-rs/hooks/src/engine/discovery.rs
  - [cx-post]: https://github.com/openai/codex/tree/ad29dc197acc3e38c27f01969b6826214825e188/codex-rs/hooks/schema/generated (post-tool-use.command.*.schema.json)
  - [cx-queue]: https://github.com/openai/codex/blob/ad29dc197acc3e38c27f01969b6826214825e188/codex-rs/cli/src/queue_cmd.rs
  - [cx-app]: https://github.com/openai/codex/blob/ad29dc197acc3e38c27f01969b6826214825e188/codex-rs/app-server-protocol/src/protocol/common.rs
  - [cx-feat]: https://github.com/openai/codex/blob/ad29dc197acc3e38c27f01969b6826214825e188/codex-rs/features/src/lib.rs
- [ag-hooks]: https://antigravity.google/docs/hooks
- [ag-sidecars]: https://antigravity.google/docs/sidecars
- Gemini CLI, `main` branch of https://github.com/google-gemini/gemini-cli (geminicli.com could not be reached):
  - [gm-ref]: https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/hooks/reference.md
  - [gm-index]: https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/hooks/index.md
  - [gm-acp]: https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/cli/acp-mode.md
  - [gm-runner]: https://raw.githubusercontent.com/google-gemini/gemini-cli/main/packages/core/src/hooks/hookRunner.ts
  - [gm-agg]: https://raw.githubusercontent.com/google-gemini/gemini-cli/main/packages/core/src/hooks/hookAggregator.ts
- [cp-ref]: https://raw.githubusercontent.com/github/docs/main/content/copilot/reference/hooks-reference.md (the source
  of https://docs.github.com/en/copilot/reference/hooks-reference, which could not be reached). ACP: search summaries
  of https://docs.github.com/en/copilot/reference/copilot-cli-reference/acp-server only.
- opencode (opencode.ai could not be reached):
  - [oc-plugin]: https://registry.npmjs.org/@opencode-ai/plugin/-/plugin-1.19.6.tgz (`dist/index.d.ts`)
  - [oc-sdk]: https://registry.npmjs.org/@opencode-ai/sdk/-/sdk-1.19.6.tgz (`dist/gen/sdk.gen.d.ts`)
  - Search summaries only: https://opencode.ai/docs/plugins/, https://github.com/anomalyco/opencode/issues/5894
- Cursor, search summaries and third-party pages only (cursor.com could not be reached): https://cursor.com/docs/hooks,
  https://cursor.com/docs/reference/third-party-hooks,
  https://forum.cursor.com/t/cli-hooks-block-each-tool-call-for-the-full-timeout-lowering-it-silently-disables-deny-hooks-windows/169942,
  https://forum.cursor.com/t/pretooluse-hook-exit-0-but-empty-stdout-under-concurrent-tool-calls-failclosed-blocks/174214,
  https://forum.cursor.com/t/cursor-cli-hooks/148511, https://arcjet.com/learn/secure-cursor-agent,
  https://ntorres.dev/blog/cursor-hooks-json-guide

[cc-hooks]: https://code.claude.com/docs/en/hooks.md
[cc-xsession]: https://code.claude.com/docs/en/cross-session-messaging.md
[cc-channels]: https://code.claude.com/docs/en/channels.md
[cc-interactive]: https://code.claude.com/docs/en/interactive-mode.md
[cx-pre]: https://github.com/openai/codex/blob/ad29dc197acc3e38c27f01969b6826214825e188/codex-rs/hooks/src/events/pre_tool_use.rs
[cx-parse]: https://github.com/openai/codex/blob/ad29dc197acc3e38c27f01969b6826214825e188/codex-rs/hooks/src/engine/output_parser.rs
[cx-fail]: https://github.com/openai/codex/blob/ad29dc197acc3e38c27f01969b6826214825e188/codex-rs/hooks/src/events/common.rs
[cx-disc]: https://github.com/openai/codex/blob/ad29dc197acc3e38c27f01969b6826214825e188/codex-rs/hooks/src/engine/discovery.rs
[cx-post]: https://github.com/openai/codex/tree/ad29dc197acc3e38c27f01969b6826214825e188/codex-rs/hooks/schema/generated
[cx-queue]: https://github.com/openai/codex/blob/ad29dc197acc3e38c27f01969b6826214825e188/codex-rs/cli/src/queue_cmd.rs
[cx-app]: https://github.com/openai/codex/blob/ad29dc197acc3e38c27f01969b6826214825e188/codex-rs/app-server-protocol/src/protocol/common.rs
[cx-feat]: https://github.com/openai/codex/blob/ad29dc197acc3e38c27f01969b6826214825e188/codex-rs/features/src/lib.rs
[ag-hooks]: https://antigravity.google/docs/hooks
[ag-sidecars]: https://antigravity.google/docs/sidecars
[gm-ref]: https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/hooks/reference.md
[gm-index]: https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/hooks/index.md
[gm-acp]: https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/cli/acp-mode.md
[gm-runner]: https://raw.githubusercontent.com/google-gemini/gemini-cli/main/packages/core/src/hooks/hookRunner.ts
[gm-agg]: https://raw.githubusercontent.com/google-gemini/gemini-cli/main/packages/core/src/hooks/hookAggregator.ts
[cp-ref]: https://raw.githubusercontent.com/github/docs/main/content/copilot/reference/hooks-reference.md
[oc-plugin]: https://registry.npmjs.org/@opencode-ai/plugin/-/plugin-1.19.6.tgz
[oc-sdk]: https://registry.npmjs.org/@opencode-ai/sdk/-/sdk-1.19.6.tgz
