# Agent hook capabilities

What each coding agent's hook system can do, for Huddle's purposes: block a tool call before it runs, survive a slow
or broken hook, see a tool's result, react to a prompt, and take a new user turn from outside.

**Status of this page.** It was written on 2026-12-20 from the agents' documentation and, for Codex, its source code.
No agent was run to produce it. `tests/conformance/check.py` checks these claims on a computer where the agents are
installed; **that script has not been run against real agents by its author.** It was only exercised against stand-in
programs that imitate the documented behaviour, which tests the script's own plumbing and nothing about the agents.
Until someone runs it and records the result here, no cell about an agent's behaviour is "verified here".

## Legend

Each cell starts with one of these:

- **verified here**: read in this repository (only the last column, which describes what Huddle installs today).
- **doc**: stated by the agent's own documentation, linked. **doc (source)** means the agent's source code at a pinned
  commit was read instead, because the documentation host could not be reached. **doc (types)** means the type
  definitions of a published package were read; they show a hook's shape, not its runtime behaviour.
- **unverified**: from search result summaries, forum posts, third-party pages, or inference. Treat as a lead.

A cell never says more than its source. Where the source is silent, the cell says so.

## The table

| Agent | Pre-tool hook | Does a deny block? | Slow or broken hook | Post-tool payload | Prompt event | Inject a user turn from outside | User can turn hooks off | Huddle today |
|---|---|---|---|---|---|---|---|---|
| Claude Code | **doc** [cc-hooks]: `PreToolUse`, matcher on tool name; MCP tools match as `mcp__<server>__<tool>`. | **doc** [cc-hooks]: yes. Exit 0 with `hookSpecificOutput.permissionDecision: "deny"` and a reason, or exit code 2 (stderr goes to Claude). Values: `allow`, `deny`, `ask`, `defer` (`defer` only in `-p`). Deny and ask rules in settings still apply whatever the hook returns. `updatedInput` rewrites the input. | **doc** [cc-hooks]: fails open. Command hooks default to 600 s; a timed-out `PreToolUse` hook does not block unless the hook sets `onFailure: "block"` (Claude Code v2.1.295 or later). Agent SDK callback hooks that time out do block. `UserPromptSubmit` defaults to 30 s and its output is discarded on timeout. | **doc** [cc-hooks]: `session_id`, `transcript_path`, `cwd`, `permission_mode`, `hook_event_name`, `tool_name`, `tool_input`, `tool_response`, `tool_use_id`, optional `duration_ms`; MCP tools add `mcp_server`. Successful calls only (failures go to `PostToolUseFailure`). Output: `decision: "block"` with a reason, `additionalContext`, `updatedToolOutput`, `updatedMCPToolOutput`. | **doc** [cc-hooks]: `UserPromptSubmit`, also on turns Claude Code starts itself. Exit 2 or `decision: "block"` rejects the prompt; `additionalContext` is added; it cannot replace the prompt. | **doc** [cc-xsession]: yes, through the session's inbox socket (`CLAUDE_CODE_MESSAGING_SOCKET`; v2.1.224+ on macOS and Linux, v2.1.234+ on Windows). Read between tool calls; starts a turn when idle. It arrives marked as from another session, not from the person: it cannot approve anything and slash commands are not run. Also: `asyncRewake` hooks (shown as a system reminder), channels (research preview [cc-channels]). **doc** [cc-interactive]: shell mode `!` runs a command typed at the session's own prompt, adds its output to the conversation and has Claude respond (interactive-mode.md L101, L375): this is the person's own keyboard, which is how forward mode works. | **doc** [cc-hooks]: `disableAllHooks: true` (in settings, or `--settings` for one run); no switch for one hook; managed hooks only from managed settings. Inbox: `crossSessionInbound` = `accept`, `hold` or `refuse` [cc-xsession]. | **verified here**: `claude mcp add --scope user` and an allow rule for `mcp__huddle__ask_user` (`src/setup.rs`, `claude()`), and command hooks for `SessionStart`, `UserPromptSubmit`, `PostToolUse`, `PostToolUseFailure`, `Stop` and `SessionEnd` that feed the activity log and the approval record and print nothing (`claude_settings`). While an approval policy exists and the gate is on, a `PreToolUse` entry `huddle gate-hook claude-code --budget B` with `onFailure: "block"`, a `timeout` and a matcher (`write_gate`); it denies with `permissionDecision: "deny"` and exit 2. The entry passed `claude doctor`'s settings check; a real session never ran it (**unverified**: that a failing hook blocks, and that the deny reaches the model). Delivery posts to the inbox socket (`src/agent.rs`, `post_to_claude`). DESIGN.md's Install UX line ("plugin or `claude mcp add --scope user` + hooks") matches its second form. |
| OpenAI Codex CLI | **doc (source)** [cx-pre]: `PreToolUse`, for `exec_command`, `apply_patch` and MCP tools. `write_stdin` emits none. | **doc (source)** [cx-pre] [cx-parse]: yes. `permissionDecision: "deny"` with a non-empty reason, legacy `decision: "block"`, or exit 2 with a non-empty reason on stderr (empty stderr counts as a hook failure). Rejected as invalid, so the hook counts as failed and the call goes on: `ask`, `allow` without `updatedInput`, `updatedInput` without `allow`, `deny` without a reason, `continue: false`, `stopReason`, `suppressOutput`. | **doc (source)** [cx-fail] [cx-disc]: fails open. Default timeout 600 s (SessionEnd and Interrupt have smaller defaults; values not read). A failed or timed-out hook blocks only when its `on_failure` is `Block`; the default is `Continue`. `onFailure: "block"` is rejected for async command hooks and for SessionEnd, PreModelRequest and PostModelRequest. The official hooks page could not be fetched; its "600 seconds" is from a search summary only. | **doc (source)** [cx-post]: required `session_id`, `turn_id`, `transcript_path`, `cwd`, `hook_event_name`, `model`, `permission_mode`, `tool_name`, `tool_input`, `tool_response`, `tool_use_id`; optional `agent_id`, `agent_type`, `parent_tool_use_id`, `tool_target_is_remote`, `workspace_cwd`, `workspace_roots`. Output: `decision: "block"`, `reason`, `systemMessage`, `hookSpecificOutput.additionalContext`, `updatedMCPToolOutput`. | **doc (source)**: `UserPromptSubmit` (`additionalContext`); `Stop` with `decision: "block"` continues the turn. Also SessionStart, PermissionRequest, Pre/PostCompact, Subagent events, SessionEnd, Interrupt. | **doc (source)** [cx-queue] [cx-app]: not from a hook. `codex queue --thread <id or name> --message <text> [--resume]`; whether it lands mid-turn or only after the turn: **unverified**. App-server `turn/start` and `turn/steer` work on threads that app-server owns; steering a TUI session in another process: **unverified**. | **doc (source)** [cx-feat] [cx-disc]: feature `hooks` (alias `codex_hooks`), stable, on by default; `[features] hooks = false` is inferred from the key (**unverified** syntax). Hooks that are not managed run only after a person trusts them in `/hooks`; changed hooks need trust again; one hook can be set `enabled = false`; admins can set `allow_managed_hooks_only`. | **verified here**: MCP server in `config.toml`; `hooks.json` with SessionStart, UserPromptSubmit, PostToolUse, Stop (timeout 10) and SessionEnd (timeout 3) (`src/setup.rs`, `codex()`). While an approval policy exists and the gate is on, a `PreToolUse` entry `huddle gate-hook codex --budget B` with `onFailure: "block"`, a timeout and matcher `*` (`write_gate`). **unverified** at runtime: no Codex binary ran it, so Codex's handling of `onFailure` (its source names the field `on_failure`), of the deny, and of trust for the changed hooks was not seen. |
| Google Antigravity | **doc** [ag-hooks]: `PreToolUse`, regex matcher on tool name. App v2.39.0+ also reads the Agent Plugins 1.1.0 portable format. | **doc** [ag-hooks]: yes. Exit 0 and print `{"decision": "deny", "reason": "..."}`. Other values: `allow` (default), `auto_approve`, `ask`, `force_ask`, `deny_unless_prior_grant`. `overwrite` merges into the tool arguments. A non-zero exit does not block. | **doc** [ag-hooks]: default timeout 30 s. User and workspace hooks fail open on timeout, crash, non-zero exit, invalid JSON or an unknown decision. Organization-required `PreToolUse` hooks fail closed. | **doc** [ag-hooks]: `toolCall {id, name, args}`, `stepIdx`, `result` (App v2.38.0+, CLI v1.5.22+), `error`, and common fields `conversationId`, `workspacePaths`, `transcriptPath`, `artifactDirectoryPath`, `modelName`, `lastUserInput`, `hookEventName`, `cwd`, `rootConversationId`. Output: `{}` or `overwriteResult`. No `injectSteps` or context field, so it cannot add mail. | **doc** [ag-hooks]: `PreInvocation` (before every model call) with `injectSteps` (`systemMessage`, `userMessage`, `errorMessage`) and `terminationBehavior: "terminate"`; `PostInvocation` adds `force_continue`; `Stop` with `decision: "continue"` re-enters the loop and its reason becomes a system message. Injected steps stay in the history. | **doc** [ag-hooks] [ag-sidecars]: partly. Hooks add `userMessage` steps only when they fire. From outside, App only: a sidecar runs `agentapi send-message <conversation_id> <prompt>`. Whether that lands mid-turn, queues, or starts a turn when idle is not documented: **unverified**. The CLI does not run sidecars. | **doc** [ag-hooks] [ag-sidecars]: `enabled: false` per hook definition; global sidecars are off until turned on (Automations page or `~/.gemini/config/config.json`); plugin hooks follow the plugin; organization-required hooks are set by admins. | **verified here**: `~/.gemini/config/hooks.json` with SessionStart, PreInvocation, PostToolUse, Stop (timeout 15) and the `huddle antigravity-sidecar` sidecar (`src/setup/antigravity.rs`), which runs `agentapi send-message` with a 30 s limit (`src/antigravity.rs`). No PreToolUse. |
| Gemini CLI | **doc** [gm-ref]: `BeforeTool`, regex matcher on tool name; MCP tools are named `mcp_<server>_<tool>`. | **doc** [gm-ref]: yes. `{"decision": "deny"}` (or `"block"`) with a required `reason`, sent to the agent as a tool error; or exit 2 (stderr is the reason; the turn continues). `hookSpecificOutput.tool_input` rewrites arguments; `continue: false` stops the loop. | **doc** [gm-ref] [gm-index] and source [gm-runner] [gm-agg]: fails open. `timeout` is in milliseconds, default 60000. On timeout: SIGTERM, SIGKILL after 5 s, no output parsed, the tool runs. Other non-zero exits warn and go on; non-JSON stdout counts as allow. Only exit 2 or an explicit deny blocks. | **doc** [gm-ref]: `AfterTool`: `session_id`, `transcript_path`, `cwd`, `hook_event_name`, `timestamp`, `tool_name`, `tool_input`, `tool_response` (`llmContent`, `returnDisplay`, optional `error`), `mcp_context`, `original_request_name`. Output: `additionalContext`, `decision: "deny"` with a reason (replaces the result), `tailToolCallRequest`, `continue: false`. | **doc** [gm-ref]: `BeforeAgent` (input `prompt`; `additionalContext` for this turn only; deny discards the message). `AfterAgent` deny with a reason is sent as a new prompt. `SessionStart` `additionalContext` becomes the first turn (interactive). | **doc** [gm-ref] [gm-acp]: no external way into a running interactive session was found; only its own hooks, so an idle session waits for its person. `gemini --acp` drives sessions the ACP client owns, not a running terminal session. | **doc** [gm-index]: `/hooks enable-all`, `/hooks disable-all`, `/hooks enable <name>`, `/hooks disable <name>`; settings `hooks.disabled` and `hooksConfig.enabled: false`. Project hooks are fingerprinted and warn when changed. | **verified here**: `settings.json` MCP server (`trust: true`) and SessionStart, BeforeAgent, AfterTool, AfterAgent (10000 ms), SessionEnd (5000 ms) (`src/setup.rs`, `gemini()`). No BeforeTool. |
| GitHub Copilot CLI | **doc** [cp-ref]: `preToolUse` (camelCase, in `~/.copilot/hooks/*.json`, `version: 1`) or PascalCase `PreToolUse` (Claude Code compatible payload and matchers). | **doc** [cp-ref]: yes. `{"permissionDecision": "deny", "permissionDecisionReason": "..."}` (reason required for deny); any one hook's deny blocks; exit 2 denies even if the JSON says allow. `ask` is denied in autopilot and the cloud agent. `modifiedArgs` rewrites arguments. | **doc** [cp-ref]: timeouts fail open, even for `preToolUse` and admin policy hooks. Errors fail closed: a crash or any non-zero exit of a command `preToolUse` hook denies the call ("Denied by preToolUse hook (hook errored)"). Default `timeoutSec` 30. HTTP hooks fail open. Unparseable stdout counts as no output. | **doc** [cp-ref]: `postToolUse` on success. camelCase: `sessionId`, `timestamp`, `cwd`, `toolName`, `toolArgs`, `toolResult {resultType, textResultForLlm}`. PascalCase: `hook_event_name`, `session_id`, `timestamp`, `cwd`, `tool_name`, `tool_input`, `tool_result {result_type, text_result_for_llm}`. Output: `modifiedResult`, `additionalContext` (appended, capped at 10 KB). Failures go to `postToolUseFailure`. | **doc** [cp-ref]: `userPromptSubmitted`; output of command and HTTP config-file hooks is dropped, `modifiedPrompt` included. `agentStop` with `decision: "block"` runs another turn with the reason as the prompt (stops after 8 blocks in a row). `sessionStart` and `notification` can add `additionalContext`. | Partly. **doc** [cp-ref]: `agentStop` block; `type: "prompt"` sessionStart hooks submit text as if typed, for new interactive sessions only. **unverified**: whether the `notification` hook's `additionalContext` wakes an idle session; `copilot --acp` (search summaries only); no way found to attach to a running interactive session. | **doc** [cp-ref]: `disableAllHooks: true` in a hooks file or settings; admin policy hook files cannot be turned off this way. Repository hooks need folder trust. | **verified here**: `~/.copilot/mcp-config.json` and `~/.copilot/hooks/huddle.json` with sessionStart, userPromptSubmitted, postToolUse, agentStop, sessionEnd (timeoutSec 10) (`src/setup.rs`, `copilot()`). No preToolUse. |
| opencode | **doc (types)** [oc-plugin]: in-process plugin hook `tool.execute.before(input {tool, sessionID, callID}, output {args})`; also `permission.ask(input, output {status})`. Not a shell hook. | **unverified**: by throwing from `tool.execute.before` (official docs example seen only in search summaries). `output.args` is mutable (**doc (types)**). `permission.ask` with `status = "deny"`: shape from types, effect unverified. An issue (anomalyco/opencode#5894) reported subagent calls skip `tool.execute.before`; current status unverified. | **unverified**: the plugin `Hooks` type has no timeout field (**doc (types)**); whether opencode bounds a slow hook, and whether an accidental throw also blocks, is not known. | **doc (types)** [oc-plugin]: `tool.execute.after(input {tool, sessionID, callID, args}, output {title, output, metadata})`; the hook may change the output. | **doc (types)** [oc-plugin]: `chat.message(input {sessionID, agent?, model?, messageID?, variant?}, output {message, parts})`; also `event` and `command.execute.before`. | **doc (types)** [oc-sdk]: yes. `session.promptAsync` ("start if needed and return immediately"), `tui.appendPrompt`, `tui.submitPrompt`; the v2 SDK has `promptAsync` too. | **unverified**: no global plugin switch was found (docs host unreachable). Removing the plugin file or setting the MCP entry's `enabled: false` turns Huddle's parts off. | **verified here**: `opencode.json` MCP entry and the plugin `~/.config/opencode/plugins/huddle.ts` (`src/setup.rs`, `opencode()`), which uses `client.session.promptAsync` on 1.x and `ctx.session.prompt` on 2.x (`src/opencode-plugin.ts`). |
| Cursor (editor agent and `cursor-agent`) | **unverified** (search summaries of cursor.com): `preToolUse` for all tools, plus `beforeShellExecution`, `beforeMCPExecution`, `beforeReadFile`; config `~/.cursor/hooks.json` `{version: 1, hooks: {event: [{command, timeout, matcher}]}}`. | **unverified**: `{"permission": "deny", "user_message", "agent_message", "updated_input"}`; exit 2 blocks; `updated_input` ignored for MCP tools; one third-party source says `ask` is accepted but not enforced on `preToolUse`. | **unverified**: fails open by default; a per-hook `failClosed: true` blocks on crash, timeout, invalid JSON or cancellation (forum threads and a vendor blog). Forum bug reports: a short timeout let edits through; a `failClosed` hook with empty stdout under concurrent calls was treated as a block. Default timeout value unknown. | **unverified**: `tool_name`, `tool_input`, `tool_output` (JSON string), `tool_use_id`, `cwd`, `duration`, and common fields such as `conversation_id` and `workspace_roots` (a third-party reference). Huddle reads the last two and prints `additional_context`. | **unverified**: `beforeSubmitPrompt`, which per a comment in `src/hook.rs` cannot add context. `stop` with `{"followup_message": text}` submits a follow-up. | **unverified**: only the `stop` hook's `followup_message` at the end of a turn. No local way into a live editor or `cursor-agent` session was found. The cloud Background Agents API was not checked. | **unverified**: edit or delete `~/.cursor/hooks.json`; managed hooks are mentioned by a vendor blog. Forum posts disagree on which events the CLI fires. | **verified here**: `~/.cursor/mcp.json` and `hooks.json` with sessionStart, beforeSubmitPrompt, postToolUse (matcher `*`), stop, sessionEnd (timeout 10) (`src/setup.rs`, `cursor()`). No pre-tool hook. |

## What this means for Huddle

Each point carries the weakest label of the cells it rests on.

1. **A pre-tool guard is never a hard gate by default** (doc for Claude Code, Codex, Antigravity, Gemini CLI, Copilot;
   unverified for Cursor and opencode). Every documented agent lets the tool run when the hook times out (Antigravity's
   organization-required hooks excepted). Claude Code
   (`onFailure: "block"`) and Codex (`on_failure` Block) have an opt-in to block instead; Cursor reportedly has
   `failClosed` (unverified). The approval gate (DESIGN.md, "Approval gate") is built only on those two: its
   `PreToolUse` entry sets `onFailure: "block"` in Claude Code's settings and in Codex's `hooks.json` (which Codex
   reads as `on_failure`; unverified at runtime), so a crashed, missing or slow gate denies, and the gate itself denies
   with a reason before the hook's timeout. Gemini CLI, Antigravity and Copilot CLI are not gated: their pre-tool hooks
   let the call run when the hook times out (and for Gemini CLI and Antigravity user hooks, when it crashes), with no
   opt-in to block (doc), so a gate there would allow what it could not check. Copilot's crash-denies-but-timeout-allows
   (point 2) is not enough either. opencode and Cursor rest on unverified behaviour and have no gate.
2. **Copilot is the exception on errors** (doc): a `preToolUse` command hook that crashes or exits non-zero denies the
   call. If Huddle ever installs one, it must exit 0 in every case, including when the daemon is unreachable, and a
   missing `huddle` binary (exit 127 from the shell) would deny every tool call until the hook file is removed.
3. **Only Claude Code, opencode and the Antigravity App document a way to put a turn into a running session from
   outside** (doc). Codex has `codex queue` and app-server steering, whose timing against a TUI session is unverified.
   Gemini CLI, Copilot CLI and Cursor document none for a running interactive session, which matches the "turn" tier
   in DESIGN.md.
4. **A Claude Code inbox message is a peer message, not the person's turn** (doc): it cannot approve anything and
   slash commands in it are not run.
5. **Claude Code's hooks feed the activity log and the approval record** (verified here): `src/setup.rs` installs
   `SessionStart`, `UserPromptSubmit`, `PostToolUse`, `PostToolUseFailure`, `Stop` and `SessionEnd` hooks that print
   nothing; the only hook that can change what Claude Code does is the approval gate's `PreToolUse` entry, written
   while a policy exists. Mail still goes through the
   inbox socket. An earlier version of this page found that Huddle installed no Claude Code hooks; that is no longer
   so. One exception to "print nothing": after a host takes the driver right back from a guest while hosting a session
   (DESIGN.md, "Joined sessions"), that session's `PostToolUse` hook prints
   `{"continue":false,"stopReason":"Huddle: ... took back the driver right. Your next prompt clears this."}`, which ends
   the turn (**doc** [cc-hooks], hooks.md L1156; not checked against a real session). It prints nothing otherwise.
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
   every agent: the host sends each prompt in. In Claude Code the host types `! huddle turn CODE` (**doc**
   [cc-interactive]); for every other agent the host runs `huddle turn CODE` in a terminal and pastes what it prints
   into the agent, and no shell-mode claim is made. Direct mode (`huddle pass --direct`), where the host's daemon writes
   each prompt in by itself:
   - Claude Code: the inbox socket (**doc** [cc-xsession]); arrives as a message from another session, not the person's
     turn (point 4). **unverified**: whether Claude Code runs `UserPromptSubmit` for an inbox message, and what that
     hook's `prompt` field holds for one. Huddle's halt after a take is cleared by a prompt with no `<huddle-` frame in
     it, so it assumes that an inbox message, if it reaches the hook, still holds the posted frame.
   - Codex: `codex queue --thread <id> --message <frame>`, run by the host's daemon with a 30 s limit and the
     `CODEX_HOME` the session's hooks named; exit 0 counts as written. **doc (source)** [cx-queue] for the flags;
     **unverified**: whether the text becomes a user-role turn, and when it runs against a TUI turn in progress.
   - Antigravity App: a `Deliver` event to Huddle's sidecar, which runs `agentapi send-message` (**doc** [ag-sidecars]);
     **unverified** against a running conversation. The CLI has no sidecar, so no direct drive there.
   - opencode: Huddle's plugin takes the prompt at its next poll while the session is idle and passes it to
     `promptAsync` (**doc (types)** [oc-sdk]); **unverified** against a running session.
   - Gemini CLI, Copilot CLI, Cursor and every other agent: refused ("no documented way to put a prompt into a running
     <agent> session: forward mode only").

## Activity capture (Phase 1)

Which of the activity log's five events (`start`, `prompt`, `tool`, `stop`, `end`) each agent's hooks give Huddle, and
what a tool event can carry. Each cell has a label from the legend: **verified here** means read in this repository's
code (`src/setup.rs` for the hooks installed, `src/hook.rs` and `src/activity.rs` for how they are read), or for
Claude Code, Codex, Gemini CLI and Hermes also seen in `tests/e2e/activity.py` or a by-hand run with hand-made payloads
(not a real agent session).

| Agent | Events logged | Tool name and target | Gaps |
|---|---|---|---|
| Claude Code | **verified here**: all five. `huddle setup` installs `SessionStart`, `UserPromptSubmit`, `PostToolUse` (matcher `*`), `Stop` and `SessionEnd`. | **verified here** with hand-made payloads: `tool_name` and `tool_input` (`file_path`, `command`); **doc** [cc-hooks] for the field names. | **verified here**: a `PostToolUseFailure` hook is installed, so failed tool calls are logged as tool events too, and the approval record marks them `failed`. **unverified**: whether subagent tool calls carry their own session ids. |
| OpenAI Codex CLI | **verified here**: all five (`hooks.json`). | **doc (source)** [cx-post]: `tool_name`, `tool_input`. **unverified**: the field names inside `tool_input` (`cmd`, `command`, `input`) for `exec_command` and `apply_patch`; `tests/e2e/activity.py` uses hand-made payloads. | **unverified**: the `stop` is missing on interrupted turns. |
| Gemini CLI | **verified here**: all five (`SessionStart`, `BeforeAgent`, `AfterTool`, `AfterAgent`, `SessionEnd`). | **doc** [gm-ref]: `tool_name`, `tool_input`. | None known. |
| GitHub Copilot CLI | **verified here**: all five (camelCase hooks). | **doc** [cp-ref]: `toolName`, `toolArgs`. **unverified**: that `toolArgs` is a JSON string (Huddle parses it if so). | None known. |
| Cursor | **verified here**: all five (`sessionStart`, `beforeSubmitPrompt`, `postToolUse`, `stop`, `sessionEnd`). | **unverified**: the payload's field names. | **unverified**: which events the CLI fires. |
| Grok CLI | **verified here**: all five. | **unverified**: the payload. | None known. |
| Command Code | **verified here**: `start`, `tool` and `stop`. | **unverified**: the payload. | **verified here**: no prompt or end hook is installed, so neither is logged. |
| Google Antigravity | **verified here**: `start`, `tool` and `stop`. The prompt hook (`PreInvocation`) is not logged, because it runs before every model call (**doc** [ag-hooks]). | **doc** [ag-hooks]: `toolCall {name, args}`. | **verified here**: no end hook. |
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

Limits that are known before anyone runs it:

- Codex only runs hooks a person has trusted in `/hooks` (doc (source)), so a headless run may record nothing. Use
  `--manual codex --workdir DIR`, trust the hooks once, then rerun with the same `--workdir`: the hook commands are
  identical across scenarios, so one approval covers all of them, assuming trust is keyed on the command (unverified).
- Antigravity is manual only: `--manual antigravity --scenario S --workdir DIR` prints the hook definition to add to
  `~/.gemini/config/hooks.json` by hand, and `--analyze antigravity --scenario S --workdir DIR` reads the result.
- For Codex and Gemini CLI the temporary home needs sign-in files: the script copies `auth.json` (Codex) or
  `oauth_creds.json` and `google_accounts.json` (Gemini CLI) into it, unless `OPENAI_API_KEY` or `GEMINI_API_KEY` is
  set. With `--run` the copies are deleted when the run ends, whether or not the work folder is kept. With `--manual`
  they stay in the work folder until `--analyze` for that agent, or a later `--run` with the same `--workdir`, deletes
  them, so `--manual` (and `--run --workdir`) refuses a folder inside a git work tree. Before a copy is deleted, if the
  agent changed it (a token refresh, for example) and your real file did not change meanwhile, the copy is written
  back over your real file, so a rotated refresh token is not lost. Whether Codex or Gemini CLI rotate refresh tokens,
  and whether the copies are enough to sign in, is unverified.
- For Copilot, Cursor and opencode the user-level hooks and plugins, Huddle's included, also run in the test session.
- The Claude Code flags (`-p`, `--settings`, `--setting-sources`, `--strict-mcp-config`, `--allowedTools`) were
  checked against `claude --help` of Claude Code 2.1.353, but no session was started. The other command lines
  (`codex exec`, `gemini -p --yolo`, `copilot -p --allow-all-tools`, `cursor-agent -p --force`, `opencode run`) and
  the project-level hook locations for Copilot, Cursor and opencode are unverified.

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
