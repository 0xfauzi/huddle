//! `huddle hook <agent> <event>`: run by an agent's hook system. Tells the daemon the session is alive (and busy
//! or idle), and prints whatever makes the agent show incoming mail. It never fails loudly: a broken Huddle must
//! not break the agent.

use crate::{agent, client::Link, proto::*};
use serde_json::{Value, json};
use std::{
    io::{Read, Write},
    path::Path,
    time::Duration,
};

pub async fn run(agent_name: &str, event: &str, session: Option<String>, state: Option<String>, doing: Option<String>) {
    let cfg = crate::config::Config::load();
    let input = if session.is_none() { read_stdin(Duration::from_secs(3)) } else { String::new() };
    let link = Link::new(None);
    let Ok(Some((out, key, ids))) = tokio::time::timeout(
        Duration::from_secs(8),
        handle((&link, &cfg), agent_name, event, &input, session, state, doing),
    )
    .await
    else {
        return;
    };
    let mut stdout = std::io::stdout();
    if writeln!(stdout, "{out}").and_then(|_| stdout.flush()).is_ok() && !ids.is_empty() {
        // Printed, so the agent has it: now it counts as read.
        let _ = tokio::time::timeout(Duration::from_secs(3), link.call::<Value>(Request::Delivered { key, ids })).await;
    }
}

/// The `CODEX_HOME` a Codex hook runs with, for the daemon to run `codex queue` against: only a full path to a folder
/// that is there, as its real path. Anything else is left out, and the daemon uses the default home.
fn codex_home(value: Option<std::ffi::OsString>) -> Option<String> {
    let path = std::path::PathBuf::from(value?);
    if !path.is_absolute() || !path.is_dir() {
        return None;
    }
    let real = std::fs::canonicalize(path).ok()?;
    let real = real.to_str()?;
    // Windows gives it as `\\?\C:\…`; kept as `C:\…`, as Codex would be given it (a share's path as it comes).
    Some(real.strip_prefix(r"\\?\").filter(|p| !p.starts_with("UNC")).unwrap_or(real).to_string())
}

/// The hook payload, without hanging if the agent never closes our stdin.
pub(crate) fn read_stdin(limit: Duration) -> String {
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let mut s = String::new();
        let _ = std::io::stdin().read_to_string(&mut s);
        let _ = tx.send(s);
    });
    rx.recv_timeout(limit).unwrap_or_default()
}

/// Returns what to print, the session key, and the ids of the messages in it.
async fn handle(
    (link, cfg): (&std::sync::Arc<Link>, &crate::config::Config),
    agent_name: &str,
    event: &str,
    input: &str,
    session: Option<String>,
    state: Option<String>,
    doing: Option<String>,
) -> Option<(String, String, Vec<String>)> {
    // Windows PowerShell pipes it in after a byte-order mark.
    let v: Value = serde_json::from_str(input.trim_start_matches('\u{feff}')).unwrap_or(Value::Null);
    let agent = agent::from_client_name(agent_name).unwrap_or(agent_name);
    let str_at = |k: &str| v.get(k).and_then(Value::as_str).filter(|s| !s.is_empty()).map(str::to_string);
    if agent == "grok" && grok_ignores(event, &v) {
        return None;
    }

    let session_id = session
        .or_else(|| str_at("session_id"))
        .or_else(|| str_at("conversation_id"))
        .or_else(|| str_at("conversationId"))
        .or_else(|| str_at("sessionId"))?;
    // Every folder the agent names for the session, the one it works in first.
    let mut dirs: Vec<String> = str_at("cwd").into_iter().collect();
    dirs.extend(v["workspace_roots"].as_array().into_iter().flatten().filter_map(Value::as_str).map(str::to_string));
    dirs.extend(v["workspacePaths"].as_array().into_iter().flatten().filter_map(Value::as_str).map(str::to_string));
    dirs.extend(
        ["CURSOR_PROJECT_DIR", "GEMINI_CWD", "CLAUDE_PROJECT_DIR"]
            .iter()
            .filter_map(|k| std::env::var(k).ok())
            .filter(|s| !s.is_empty()),
    );
    let cwd = dirs.first().cloned().or_else(|| std::env::current_dir().ok().map(|p| p.display().to_string()));
    // In a folder that is off, the agent hears nothing; the daemon only that this session is off.
    let off = cwd.iter().chain(&dirs).any(|d| cfg.off_in(d));
    let ev = match (event, state.as_deref()) {
        ("session-start", _) => "start",
        ("user-prompt-submit", _) => "prompt",
        ("post-tool-use" | "post-tool-use-failure", _) => "tool",
        ("stop" | "poll", _) => "stop",
        ("session-end", _) => "end",
        ("status", Some("busy" | "retry")) => "prompt",
        ("status", _) => "stop",
        ("doing", _) => "doing",
        _ => return None,
    };
    // What the activity log takes of it: metadata only, and nothing at all in a folder that is off.
    let activity = if cfg.activity.capture
        && !off
        && agent != "cli"
        && logs_activity(agent, event, ev)
        && !(agent == "antigravity" && ev == "prompt" && !antigravity_new_turn(&v))
    {
        crate::activity::reduce(agent, ev, &v, cwd.as_deref().map(Path::new))
    } else {
        None
    };
    let mail = !off
        && takes_mail(agent, event)
        && !(agent == "antigravity" && event == "stop" && !antigravity_natural_stop(&v));

    let key = format!("{agent}:{session_id}");
    let native_app =
        agent == "antigravity" && str_at("transcriptPath").as_deref().is_some_and(crate::antigravity::app_transcript);
    let req = Request::Hook(HookCall {
        through_reason: Some(false),
        agent: agent.to_string(),
        event: ev.to_string(),
        session_id,
        cwd,
        pid: if native_app { None } else { agent::hook_agent_pid() },
        mail,
        transcript: str_at("transcript_path").or_else(|| str_at("transcriptPath")),
        doing,
        name: None,
        dirs: dirs.into_iter().skip(1).collect(),
        keep: false,
        codex_home: (agent == "codex").then(|| codex_home(std::env::var_os("CODEX_HOME"))).flatten(),
        activity,
        seen: seen_call(agent, event, &v),
        // Worked out here, so no text leaves the hook.
        claude: (agent == agent::CLAUDE_CODE).then(|| {
            Box::new(crate::proto::ClaudeFacts {
                drive_epoch: (event == "user-prompt-submit")
                    .then(|| v["prompt"].as_str().and_then(drive_epoch))
                    .flatten(),
                tool_failed: event == "post-tool-use-failure",
                permission_mode: str_at("permission_mode").map(|m| plain_mode(&m)),
            })
        }),
        subagent: agent == agent::CLAUDE_CODE && str_at("agent_id").is_some(),
        host: host_hint(agent, event, &v, |k| std::env::var(k).ok()).map(Box::new),
    });
    let reply: HookReply = link.call(req).await.ok()?;
    // A grantee is watching this session in full under a live grant: the daemon handed a ticket for this event's
    // content. Without one, the payload's text is never read here.
    if !off
        && let Some(ticket) = reply.content.clone()
        && let Some(c) = ticket_content(agent, ev, &v)
    {
        let content = crate::grant::tidy_content(c);
        let _ =
            tokio::time::timeout(Duration::from_secs(2), link.call::<Value>(Request::HookContent { ticket, content }))
                .await;
    }
    // Claude Code's hooks only feed the activity log: what SessionStart and UserPromptSubmit print would become the
    // model's context. Its mail goes to its inbox socket. The exceptions: a post-tool hook of a hosted session whose
    // host took the driver right back ends the turn, and one that turned to a file a teammate's session holds says so.
    if off {
        return None;
    }
    if agent == agent::CLAUDE_CODE {
        let out = claude_halt(ev, reply.halt.as_deref())
            .or_else(|| claude_notice(ev, reply.notice.as_deref()))
            .or_else(|| claude_heads_up(ev, reply.heads_up.as_deref()));
        if out.is_some() {
            return out.map(|out| (out, key, Vec::new()));
        }
        // A live session Huddle runs: its inbox takes nothing, so the daemon hands its mail to the turn here.
        let name = match ev {
            "prompt" => "UserPromptSubmit",
            "tool" => "PostToolUse",
            _ => return None,
        };
        let text = reply.text?;
        let out = json!({ "hookSpecificOutput": { "hookEventName": name, "additionalContext": text } });
        return Some((out.to_string(), key, reply.ids));
    }
    let ids = reply.ids;
    // An older daemon doesn't say: then at session start, as before.
    let intro = reply.intro.unwrap_or(ev == "start");
    let text = match (reply.text, reply.address) {
        (Some(t), _) => t,
        // Say who it is on Huddle once per session.
        (None, Some(addr)) if intro => {
            format!("Huddle: you are {addr}. Teammates' agents can message you; list_team and send_message reach them.")
        }
        _ => return None,
    };
    let text = if agent == "antigravity" {
        format!(
            "{text}\nFor Huddle tools, pass session_id: {}. This identifies this conversation even when other chats use the same project.",
            key.strip_prefix("antigravity:").unwrap_or(&key)
        )
    } else {
        text
    };
    Some((format_for(agent, event, ev, &text), key, ids))
}

/// What this hook can tell of the program that hosts the session, for `huddle doctor` (see `HostHint`). Short tokens
/// of letters, digits, `.`, `_`, `-` and `/` only.
fn host_hint(agent: &str, event: &str, v: &Value, var: impl Fn(&str) -> Option<String>) -> Option<HostHint> {
    let entrypoint = match agent {
        // Set by Claude Code for its hooks: `cli` in a terminal, `sdk-cli` for `claude -p` (Claude Code 2.1.353). A
        // value Claude Code finds already set is kept, so a session started inside another one shows the outer one's.
        agent::CLAUDE_CODE => var("CLAUDE_CODE_ENTRYPOINT").as_deref().and_then(token),
        // Codex says nothing of it in a hook's payload or environment; its transcript's first line does
        // (`session_meta`: `source` and `originator`, `exec` and `codex_exec` for `codex exec`, Codex 0.179.0).
        "codex" if matches!(event, "session-start" | "user-prompt-submit") => {
            v.get("transcript_path").and_then(Value::as_str).and_then(|p| codex_origin(Path::new(p)))
        }
        _ => None,
    };
    let terminal = var("TERM_PROGRAM").as_deref().and_then(token);
    (entrypoint.is_some() || terminal.is_some()).then_some(HostHint { entrypoint, terminal })
}

/// `text` if it is a short token: at most 40 of letters, digits, `.`, `_`, `-` and `/`; anything else is none.
fn token(text: &str) -> Option<String> {
    let t = text.trim();
    (!t.is_empty() && t.len() <= 40 && t.chars().all(|c| c.is_ascii_alphanumeric() || "._-/".contains(c)))
        .then(|| t.to_string())
}

/// `source/originator` from the `session_meta` line a Codex transcript starts with. Only those two fields are read
/// from the first line (at most 256 KB of it); nothing else of the file.
fn codex_origin(path: &Path) -> Option<String> {
    use std::io::BufRead;
    let file = std::fs::File::open(path).ok()?;
    let mut line = Vec::new();
    std::io::BufReader::new(file).take(256 << 10).read_until(b'\n', &mut line).ok()?;
    let first: Value = serde_json::from_slice(&line).ok()?;
    if first.get("type").and_then(Value::as_str) != Some("session_meta") {
        return None;
    }
    let field = |k: &str| first.pointer(&format!("/payload/{k}")).and_then(Value::as_str).and_then(token);
    let (source, originator) = (field("source"), field("originator"));
    if source.is_none() && originator.is_none() {
        return None;
    }
    token(&format!("{}/{}", source.unwrap_or_default(), originator.unwrap_or_default()))
}

/// The epoch of the `<huddle-drive` frame a prompt holds (`epoch="N"` in its opening tag), if it holds one. Anywhere
/// in it, not only at its start: Claude Code may wrap or prefix an inbox message. The guest's text inside a frame is
/// defanged, so it cannot open one of its own.
fn drive_epoch(prompt: &str) -> Option<u64> {
    let tag = &prompt[prompt.find("<huddle-drive ")?..];
    let tag = &tag[..tag.find('>')?];
    let at = &tag[tag.find(" epoch=\"")? + 8..];
    at[..at.find('"')?].parse().ok()
}

/// A permission mode as the daemon keeps it: short, and only the characters a mode name has.
fn plain_mode(m: &str) -> String {
    m.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_').take(32).collect()
}

/// What follows the halt's reason. It speaks to the model as much as to the host. Only an explicit act of the host
/// clears a halt: nothing in a UserPromptSubmit payload tells a prompt the host typed from a turn a session cron (which
/// a driver could have set up) started, so a prompt clearing it would let such a turn clear it. With "Your next prompt
/// clears this." in its place, a real Claude Code 2.1.353 session on a small model went on refusing a driver's prompts
/// after the host passed the right again; the prompt hook's notice covers that case now.
const HALT_TAIL: &str = ", so this turn was ended here. Until the host lets it use tools again on Huddle's page (or \
                                    runs `huddle resume`) or passes the driver right again, each tool call ends the turn \
                                    the same way.";

/// What a Claude Code prompt hook prints when the daemon gives it a notice (the host passed the driver right again
/// after a halt): the notice as `additionalContext`, which Claude Code adds to the model's context.
fn claude_notice(ev: &str, notice: Option<&str>) -> Option<String> {
    let n = notice.filter(|_| ev == "prompt")?;
    Some(json!({ "hookSpecificOutput": { "hookEventName": "UserPromptSubmit", "additionalContext": n } }).to_string())
}

/// A post-tool hook of a session that turned to a file a teammate's session holds: the line for the model.
fn claude_heads_up(ev: &str, words: Option<&str>) -> Option<String> {
    let w = words.filter(|_| ev == "tool")?;
    Some(json!({ "hookSpecificOutput": { "hookEventName": "PostToolUse", "additionalContext": w } }).to_string())
}

/// What a Claude Code hook prints: nothing, but for a post-tool hook given a halt, which ends the turn there
/// (`continue: false`, Claude Code's hooks documentation; checked against Claude Code 2.1.353: the running call
/// finished, no new one started, and no Stop hook ran after it).
fn claude_halt(ev: &str, halt: Option<&str>) -> Option<String> {
    let r = halt.filter(|_| ev == "tool")?;
    Some(json!({ "continue": false, "stopReason": format!("Huddle: {r}{HALT_TAIL}") }).to_string())
}

/// What a hook reads for a content ticket: the content of a prompt or tool event, or at the end of a Claude Code turn
/// (only a hosted session with guests gets a ticket for one) Claude's last message, `last_assistant_message` in the
/// Stop payload (there at runtime: checked against Claude Code 2.1.353).
fn ticket_content(agent: &str, ev: &str, v: &Value) -> Option<crate::grant::Content> {
    // Codex's Stop payload is taken to carry the same key (unverified: no Codex Stop payload with it was seen here).
    if matches!(agent, agent::CLAUDE_CODE | "codex") && ev == "stop" {
        let reply = v.get("last_assistant_message")?.as_str().filter(|s| !s.trim().is_empty())?;
        return Some(crate::grant::Content { reply: Some(reply.to_string()), ..Default::default() });
    }
    // An Antigravity Stop carries no answer, only where its transcript is.
    if agent == "antigravity" && ev == "stop" {
        let reply = crate::antigravity::last_answer(Path::new(v.get("transcriptPath")?.as_str()?))?;
        return Some(crate::grant::Content { reply: Some(reply), ..Default::default() });
    }
    crate::activity::content(agent, ev, v)
}

/// A tool call that ran, for the approval record: from Claude Code's and Codex's post-tool hooks, whose payloads carry
/// the call's id. Its input goes as canonical JSON when it fits, so the daemon can tell whether it ran as approved.
fn seen_call(agent: &str, event: &str, v: &Value) -> Option<SeenCall> {
    if !matches!(agent, "claude-code" | "codex") || !matches!(event, "post-tool-use" | "post-tool-use-failure") {
        return None;
    }
    let s = |k: &str| v.get(k).and_then(Value::as_str).filter(|s| !s.is_empty()).map(str::to_string);
    let input = v.get("tool_input").filter(|t| !t.is_null())?;
    let canonical = crate::approval::canonical_json(input);
    Some(SeenCall {
        tool_use_id: s("tool_use_id")?,
        tool: s("tool_name")?,
        input_hash: crate::approval::input_hash(&canonical),
        input: (canonical.len() <= crate::approval::MAX_INPUT_BYTES).then_some(canonical),
        failed: event == "post-tool-use-failure",
    })
}

/// Claude Code's hooks print nothing (its mail goes to its inbox socket). Prompt-submit hooks in Cursor, Copilot and
/// grok can't add context, grok drops what SessionStart prints, and
/// Whether the hook `event` of `agent` (mapped to `ev`) is an event for the activity log. Not a `poll` (opencode and pi
/// ask for mail every few seconds while idle: no turn stopped), nor pi's `post-tool-use` (it asks for mail at each
/// turn's end, with no tool call in it).
fn logs_activity(agent: &str, event: &str, ev: &str) -> bool {
    matches!(ev, "start" | "prompt" | "tool" | "stop" | "end")
        && event != "poll"
        && !(agent == "pi" && event == "post-tool-use")
}

/// opencode's status call shows nothing.
fn takes_mail(agent: &str, event: &str) -> bool {
    if agent == agent::CLAUDE_CODE {
        return false;
    }
    // Antigravity consumes injectSteps before invocation, and a continue reason at a natural Stop.
    if agent == "antigravity" {
        return matches!(event, "session-start" | "user-prompt-submit" | "stop");
    }
    !matches!(
        (agent, event),
        ("cursor" | "copilot" | "grok", "user-prompt-submit") | ("grok", "session-start") | (_, "status" | "doing")
    )
}

/// Whether this Antigravity `PreInvocation` begins a turn. It runs before every model call and counts them from 0 within
/// a turn (`invocationNum`; seen with agy 1.6.1 on Linux, again 0 at the next prompt of the same conversation). One
/// that does not count them is not taken for a prompt.
fn antigravity_new_turn(v: &Value) -> bool {
    v["invocationNum"].as_u64() == Some(0)
}

/// Whether an Antigravity `Stop` ends a turn the model finished itself, the one a `continue` with mail may extend. The
/// Antigravity CLI (agy 1.6.1 on Linux) sent `terminationReason: "NO_TOOL_CALL"` at every natural stop seen, and its
/// hooks documentation lists that value among others (`MAX_INVOCATIONS`, `ERROR`, `USER_CANCELED`, ...) and no
/// `model_stop`. `model_stop` is kept for a build that sends it (none seen). The CLI also sent `NO_TOOL_CALL` with
/// `fullyIdle: false` while a backgrounded tool still ran, then a second `Stop` with `fullyIdle: true`: mail waits for
/// that one, so Huddle does not extend the loop while a tool still runs. A `Stop` without `fullyIdle` counts as idle.
fn antigravity_natural_stop(v: &Value) -> bool {
    matches!(v["terminationReason"].as_str(), Some("NO_TOOL_CALL" | "model_stop")) && v["fullyIdle"] != false
}

/// grok runs a subagent's hooks under the subagent's own session id, and after SessionEnd fires one more Stop
/// (reason "shutdown" or "channel_closed") whose block it ignores.
fn grok_ignores(event: &str, v: &Value) -> bool {
    !v["subagentType"].is_null() || (event == "stop" && v["reason"] != "end_turn")
}

/// The JSON (or text) each agent expects from this hook to put `text` in front of the model.
fn format_for(agent: &str, event: &str, ev: &str, text: &str) -> String {
    let specific = |name: &str| json!({ "hookSpecificOutput": { "hookEventName": name, "additionalContext": text } });
    let block = || json!({ "decision": "block", "reason": text });
    let out = match (agent, ev) {
        ("antigravity", "start" | "prompt") => json!({"injectSteps": [{"userMessage": text}]}),
        ("antigravity", "stop") => json!({"decision":"continue","reason":text}),
        ("opencode", _) if event == "poll" => return text.to_string(),
        ("codex" | "cmd", "start") => specific("SessionStart"),
        ("cmd", "tool") => specific("PostToolUse"),
        ("cmd", "stop") => block(),
        ("codex", "prompt") => specific("UserPromptSubmit"),
        ("codex", "tool") => specific("PostToolUse"),
        ("grok", "tool") => specific("PostToolUse"),
        ("gemini", "start") => specific("SessionStart"),
        ("gemini", "prompt") => specific("BeforeAgent"),
        ("gemini", "tool") => specific("AfterTool"),
        ("gemini", "stop") => json!({"decision": "deny", "reason": text}),
        ("codex" | "copilot" | "grok", "stop") => block(),
        ("cursor", "stop") => json!({ "followup_message": text }),
        ("cursor", _) => json!({ "additional_context": text }),
        ("copilot", _) => json!({ "additionalContext": text }),
        _ => return text.to_string(),
    }
    .to_string();
    // On Windows agents run hooks through PowerShell, which can re-encode what passes through it: JSON in ASCII is
    // safe from that.
    if !cfg!(windows) {
        return out;
    }
    out.chars()
        .map(|c| {
            if c.is_ascii() {
                c.to_string()
            } else {
                c.encode_utf16(&mut [0; 2]).iter().map(|u| format!("\\u{u:04x}")).collect()
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::{
        antigravity_natural_stop, claude_halt, claude_notice, codex_home, codex_origin, drive_epoch, format_for,
        grok_ignores, host_hint, logs_activity, plain_mode, seen_call, takes_mail, ticket_content, token,
    };
    use crate::proto::HostHint;
    use serde_json::json;

    #[test]
    fn a_claude_code_hook_names_its_entrypoint_and_terminal_as_short_tokens_only() {
        let vars = |pairs: &'static [(&'static str, &'static str)]| {
            move |k: &str| pairs.iter().find(|(n, _)| *n == k).map(|(_, v)| v.to_string())
        };
        // What Claude Code 2.1.353 set for its hooks: `cli` in a terminal (here tmux), `sdk-cli` for `claude -p`.
        let h = host_hint(
            "claude-code",
            "session-start",
            &json!({}),
            vars(&[("CLAUDE_CODE_ENTRYPOINT", "cli"), ("TERM_PROGRAM", "tmux")]),
        );
        assert_eq!(h, Some(HostHint { entrypoint: Some("cli".into()), terminal: Some("tmux".into()) }));
        let h = host_hint("claude-code", "stop", &json!({}), vars(&[("CLAUDE_CODE_ENTRYPOINT", "sdk-cli")]));
        assert_eq!(h, Some(HostHint { entrypoint: Some("sdk-cli".into()), terminal: None }));
        // Anything that isn't a short token is left out, as is another agent's variable.
        let h = host_hint(
            "claude-code",
            "stop",
            &json!({}),
            vars(&[("CLAUDE_CODE_ENTRYPOINT", "a b"), ("TERM_PROGRAM", "/home/x/My Term")]),
        );
        assert_eq!(h, None);
        assert_eq!(host_hint("gemini", "stop", &json!({}), vars(&[("CLAUDE_CODE_ENTRYPOINT", "cli")])), None);
        assert_eq!(token(&"x".repeat(41)), None);
        assert_eq!(token("exec/codex_exec").as_deref(), Some("exec/codex_exec"));
    }

    #[test]
    fn a_codex_hook_reads_only_source_and_originator_from_the_transcripts_first_line() {
        let dir = std::env::temp_dir().join(format!("huddle-origin-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("rollout.jsonl");
        // As Codex 0.179.0 wrote it for `codex exec` (other fields cut).
        let meta = json!({"type": "session_meta", "payload": {"id": "t1", "source": "exec", "originator": "codex_exec",
            "base_instructions": {"text": "long instructions"}, "cwd": "/home/x/work"}});
        std::fs::write(&path, format!("{meta}\n{{\"type\":\"response_item\"}}\n")).unwrap();
        assert_eq!(codex_origin(&path).as_deref(), Some("exec/codex_exec"));
        let v = json!({"transcript_path": path.display().to_string()});
        let h = host_hint("codex", "user-prompt-submit", &v, |_| None).unwrap();
        assert_eq!(h.entrypoint.as_deref(), Some("exec/codex_exec"));
        // Only at a session's start or a prompt; and not from another kind of first line, or a missing file.
        assert_eq!(host_hint("codex", "post-tool-use", &v, |_| None), None);
        std::fs::write(&path, "{\"type\":\"response_item\",\"payload\":{\"source\":\"exec\"}}\n").unwrap();
        assert_eq!(codex_origin(&path), None);
        assert_eq!(codex_origin(&dir.join("missing.jsonl")), None);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn stop_with_ticket_reads_last_assistant_message() {
        let v =
            json!({"session_id": "s", "hook_event_name": "Stop", "last_assistant_message": "The test fails because"});
        let c = ticket_content("claude-code", "stop", &v).unwrap();
        assert_eq!(c.reply.as_deref(), Some("The test fails because"));
        assert_eq!((c.prompt, c.command, c.input, c.output), (None, None, None, None));
        // Without the key, or for an agent other than Claude Code and Codex: nothing.
        assert!(ticket_content("claude-code", "stop", &json!({"session_id": "s"})).is_none());
        assert!(ticket_content("gemini", "stop", &v).is_none());
        assert_eq!(ticket_content("codex", "stop", &v).unwrap().reply.as_deref(), Some("The test fails because"));
        // A prompt is read as before.
        let p = ticket_content("claude-code", "prompt", &json!({"prompt": "hi"})).unwrap();
        assert_eq!((p.prompt.as_deref(), p.reply), (Some("hi"), None));
    }

    #[test]
    fn a_drive_frame_anywhere_in_the_prompt_gives_its_epoch() {
        let f = "<huddle-drive from=\"bob\" host=\"alice\" id=\"01J\" epoch=\"1766300000123\" verified>\nx\n</huddle-drive>";
        assert_eq!(drive_epoch(f), Some(1766300000123));
        // Wrapped or prefixed by the agent: still found.
        assert_eq!(drive_epoch(&format!("Message from another session:\n{f}")), Some(1766300000123));
        // A prompt the person typed, a cron's prompt, a task notification, another frame: none.
        assert_eq!(drive_epoch("run the tests"), None);
        assert_eq!(drive_epoch("<task-notification>\n<task-id>a4</task-id>"), None);
        assert_eq!(drive_epoch("<huddle-turn from=\"bob\" epoch=\"5\">x</huddle-turn>"), None);
        assert_eq!(drive_epoch("<huddle-drive from=\"bob\">x</huddle-drive> epoch=\"5\""), None);
        assert_eq!(drive_epoch("<huddle-drive epoch=\"5"), None);
    }

    #[test]
    fn a_permission_mode_is_kept_short_and_plain() {
        assert_eq!(plain_mode("bypassPermissions"), "bypassPermissions");
        assert_eq!(plain_mode("auto\u{1b}[31m"), "auto31m");
        assert_eq!(plain_mode(&"x".repeat(100)).len(), 32);
    }

    #[test]
    fn a_prompt_hook_prints_a_notice_as_additional_context() {
        let n = "Huddle: alice passed the driver right to bob again";
        let v: serde_json::Value = serde_json::from_str(&claude_notice("prompt", Some(n)).unwrap()).unwrap();
        assert_eq!(v["hookSpecificOutput"]["hookEventName"], "UserPromptSubmit");
        assert_eq!(v["hookSpecificOutput"]["additionalContext"], n);
        assert_eq!(claude_notice("tool", Some(n)), None);
        assert_eq!(claude_notice("prompt", None), None);
    }

    #[test]
    fn an_antigravity_cli_stop_with_no_tool_call_takes_mail() {
        // As agy 1.6.1 sent it at a natural stop.
        let stop = json!({"hookEventName": "Stop", "conversationId": "c", "terminationReason": "NO_TOOL_CALL",
                          "continuationActive": false, "executionNum": 0, "fullyIdle": true, "error": ""});
        assert!(antigravity_natural_stop(&stop));
        assert!(antigravity_natural_stop(&json!({"terminationReason": "model_stop"})));
        for reason in ["MAX_INVOCATIONS", "ERROR", "USER_CANCELED", "TERMINAL_CUSTOM_HOOK", "INJECTED_RESPONSE"] {
            assert!(!antigravity_natural_stop(&json!({"terminationReason": reason})), "{reason}");
        }
        assert!(!antigravity_natural_stop(&json!({})));
        // A background tool still runs: the later fully idle Stop takes the mail.
        let busy = json!({"terminationReason": "NO_TOOL_CALL", "continuationActive": false, "fullyIdle": false});
        assert!(!antigravity_natural_stop(&busy));
        assert!(takes_mail("antigravity", "stop"));
        assert_eq!(format_for("antigravity", "stop", "stop", "hi"), r#"{"decision":"continue","reason":"hi"}"#);
    }

    #[test]
    fn hook_prints_continue_false_only_with_halt() {
        let r = "alice took back the driver right";
        assert_eq!(
            claude_halt("tool", Some(r)).unwrap(),
            r#"{"continue":false,"stopReason":"Huddle: alice took back the driver right, so this turn was ended here. Until the host lets it use tools again on Huddle's page (or runs `huddle resume`) or passes the driver right again, each tool call ends the turn the same way."}"#
        );
        assert_eq!(claude_halt("tool", None), None);
        for ev in ["start", "prompt", "stop", "end"] {
            assert_eq!(claude_halt(ev, Some(r)), None, "{ev}");
        }
    }

    #[test]
    fn formats() {
        assert!(format_for("codex", "post-tool-use", "tool", "hi").contains("\"PostToolUse\""));
        assert!(format_for("cmd", "session-start", "start", "hi").contains("\"SessionStart\""));
        assert!(format_for("cmd", "post-tool-use", "tool", "hi").contains("\"PostToolUse\""));
        assert_eq!(format_for("cmd", "stop", "stop", "hi"), r#"{"decision":"block","reason":"hi"}"#);
        assert_eq!(format_for("codex", "stop", "stop", "hi"), r#"{"decision":"block","reason":"hi"}"#);
        assert_eq!(format_for("cursor", "stop", "stop", "hi"), r#"{"followup_message":"hi"}"#);
        assert_eq!(format_for("cursor", "post-tool-use", "tool", "hi"), r#"{"additional_context":"hi"}"#);
        assert_eq!(format_for("copilot", "session-start", "start", "hi"), r#"{"additionalContext":"hi"}"#);
        assert!(format_for("gemini", "user-prompt-submit", "prompt", "hi").contains("BeforeAgent"));
        assert!(format_for("grok", "post-tool-use", "tool", "hi").contains("\"PostToolUse\""));
        assert_eq!(format_for("grok", "stop", "stop", "hi"), r#"{"decision":"block","reason":"hi"}"#);
        assert_eq!(format_for("opencode", "poll", "stop", "hi"), "hi");
    }

    #[test]
    fn a_codex_home_is_named_only_as_the_real_path_of_a_folder_that_is_there() {
        let dir = std::env::temp_dir().join(format!("huddle-codex-home-{}", std::process::id()));
        let home = dir.join("codex-b");
        std::fs::create_dir_all(&home).unwrap();
        std::fs::create_dir_all(dir.join("x")).unwrap();
        std::fs::write(dir.join("file"), "").unwrap();
        let real = std::fs::canonicalize(&home).unwrap();
        let real = real.to_str().unwrap();
        let real = real.strip_prefix(r"\\?\").unwrap_or(real);
        let named = |p: &std::path::Path| codex_home(Some(p.as_os_str().to_owned()));
        assert_eq!(named(&home).as_deref(), Some(real));
        // By another path to it: its real one (macOS's temp folder is under a link, `/var` to `/private/var`).
        assert_eq!(named(&dir.join("x").join("..").join("codex-b")).as_deref(), Some(real));
        // Not a folder, not there, not a full path, or empty: none, so the daemon's own home.
        assert_eq!(named(&dir.join("file")), None);
        assert_eq!(named(&dir.join("missing")), None);
        assert_eq!(named(std::path::Path::new("codex-b")), None);
        assert_eq!(codex_home(Some("".into())), None);
        assert_eq!(codex_home(None), None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn claude_codes_hooks_never_take_mail_and_other_agents_print_as_before() {
        for event in ["session-start", "user-prompt-submit", "post-tool-use", "stop", "session-end", "status", "doing"]
        {
            assert!(!takes_mail("claude-code", event), "{event}");
        }
        assert!(takes_mail("codex", "stop"));
        assert!(takes_mail("cursor", "stop"));
        assert_eq!(
            format_for("codex", "session-start", "start", "hi"),
            format_for("cmd", "session-start", "start", "hi")
        );
        assert_eq!(format_for("copilot", "stop", "stop", "hi"), r#"{"decision":"block","reason":"hi"}"#);
        assert_eq!(format_for("opencode", "status", "prompt", "hi"), "hi");
    }

    #[test]
    fn grok_payloads() {
        assert!(!takes_mail("grok", "session-start"));
        // The activity log: each agent's five kinds, but not a mail check.
        assert!(logs_activity("codex", "stop", "stop") && logs_activity("opencode", "status", "prompt"));
        assert!(logs_activity("claude-code", "post-tool-use", "tool"));
        assert!(!logs_activity("opencode", "poll", "stop") && !logs_activity("pi", "poll", "stop"));
        assert!(!logs_activity("pi", "post-tool-use", "tool") && !logs_activity("codex", "doing", "doing"));
        assert!(!takes_mail("grok", "user-prompt-submit"));
        assert!(takes_mail("grok", "post-tool-use"));
        assert!(takes_mail("grok", "stop"));
        assert!(takes_mail("codex", "session-start"));
        assert!(!grok_ignores("stop", &json!({ "reason": "end_turn" })));
        assert!(grok_ignores("stop", &json!({ "reason": "shutdown" })));
        assert!(grok_ignores("stop", &json!({ "reason": "channel_closed" })));
        assert!(!grok_ignores("session-end", &json!({ "reason": "shutdown" })));
        assert!(!grok_ignores("post-tool-use", &json!({ "subagentType": null })));
        assert!(grok_ignores("post-tool-use", &json!({ "subagentType": "general-purpose" })));
    }

    #[test]
    fn post_tool_hooks_of_claude_code_and_codex_report_the_call_that_ran() {
        let v = json!({"session_id": "s", "tool_name": "Bash", "tool_use_id": "toolu_1",
                       "tool_input": {"description": "d", "command": "ls"}});
        let s = seen_call("claude-code", "post-tool-use", &v).unwrap();
        assert_eq!((s.tool_use_id.as_str(), s.tool.as_str(), s.failed), ("toolu_1", "Bash", false));
        assert_eq!(s.input.as_deref(), Some(r#"{"command":"ls","description":"d"}"#));
        assert_eq!(s.input_hash, crate::approval::input_hash(r#"{"command":"ls","description":"d"}"#));
        assert!(seen_call("codex", "post-tool-use-failure", &v).unwrap().failed);
        assert!(seen_call("gemini", "post-tool-use", &v).is_none());
        assert!(seen_call("claude-code", "stop", &v).is_none());
        assert!(seen_call("claude-code", "post-tool-use", &json!({"tool_name": "Bash", "tool_input": {}})).is_none());
        // Too large to send: the hash only.
        let big = json!({"tool_name": "Write", "tool_use_id": "t", "tool_input": {"content": "x".repeat(70_000)}});
        let s = seen_call("claude-code", "post-tool-use", &big).unwrap();
        assert!(s.input.is_none() && s.input_hash.len() == 64);
    }
}
