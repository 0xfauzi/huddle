//! `huddle gate-hook <agent> --budget <secs>`: the approval gate's pre-tool hook, for Claude Code and Codex. It reads
//! the tool call the agent is about to make, asks the daemon whether it may run (`Request::GateCheck`), and either
//! prints nothing and exits 0 (the agent's own permission prompts stay as they are) or prints a deny and exits 2.
//! It fails closed: anything but the daemon's allow, within the budget, is a deny. A panic denies too.

use crate::{
    approval::{self, MAX_INPUT_BYTES},
    client::Link,
    proto::{GateCall, GateVerdict, Request},
    util,
};
use anyhow::Result;
use serde_json::{Value, json};
use std::{
    future::Future,
    io::Write,
    time::{Duration, Instant},
};

/// What the hook does with the call.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Out {
    Allow,
    Deny(String),
    /// Claude Code asks its person, with these words: also for a call its own settings would let through.
    Ask(String),
}

/// The agents the gate runs for. For any other, the command is never installed.
const GATED: [&str; 2] = ["claude-code", "codex"];

fn agent_name(agent: &str) -> &str {
    match agent {
        "claude-code" => "Claude Code",
        "codex" => "Codex",
        other => other,
    }
}

/// JSON safe from re-encoding by a Windows shell: ASCII only.
fn ascii(s: String) -> String {
    if !cfg!(windows) {
        return s;
    }
    s.chars()
        .map(|c| {
            if c.is_ascii() {
                c.to_string()
            } else {
                c.encode_utf16(&mut [0; 2]).iter().map(|u| format!("\\u{u:04x}")).collect()
            }
        })
        .collect()
}

/// Writes what the agent reads of `out` and returns the exit code: nothing and 0 for an allow; the deny JSON on stdout,
/// the reason on stderr, and 2 for a deny. Claude Code and Codex both read this deny, and exit 2 blocks even if the
/// JSON were not read.
pub fn emit(out: &Out, stdout: &mut dyn Write, stderr: &mut dyn Write) -> i32 {
    match out {
        Out::Allow => 0,
        Out::Deny(reason) => {
            let v = json!({"hookSpecificOutput": {
                "hookEventName": "PreToolUse",
                "permissionDecision": "deny",
                "permissionDecisionReason": reason,
            }});
            let _ = writeln!(stdout, "{}", ascii(v.to_string()));
            let _ = stdout.flush();
            let _ = writeln!(stderr, "{reason}");
            let _ = stderr.flush();
            2
        }
        Out::Ask(reason) => {
            let v = json!({"hookSpecificOutput": {
                "hookEventName": "PreToolUse",
                "permissionDecision": "ask",
                "permissionDecisionReason": reason,
            }});
            let _ = writeln!(stdout, "{}", ascii(v.to_string()));
            let _ = stdout.flush();
            0
        }
    }
}

fn error_text(e: &str) -> String {
    format!(
        "Huddle: the approval gate could not check this tool call ({}), so it was not run. Tell your user.",
        util::one_line(e, 200)
    )
}

/// What a panic in the hook prints: a deny with the panic's message. The installed hook exits 2 after it.
pub fn on_panic(info: &std::panic::PanicHookInfo, stdout: &mut dyn Write, stderr: &mut dyn Write) -> i32 {
    let msg = info
        .payload()
        .downcast_ref::<&str>()
        .map(|s| s.to_string())
        .or_else(|| info.payload().downcast_ref::<String>().cloned())
        .unwrap_or_else(|| "a panic".into());
    emit(&Out::Deny(error_text(&format!("it failed: {msg}"))), stdout, stderr)
}

/// Decides on one hook payload `input`, asking the daemon through `call` within `budget` of `started`.
pub async fn judge<C, F>(agent: &str, budget: Duration, started: Instant, input: &str, call: C) -> Out
where
    C: FnOnce(GateCall) -> F,
    F: Future<Output = Result<GateVerdict>>,
{
    if !GATED.contains(&agent) {
        return Out::Deny(format!(
            "Huddle: the approval gate does not run for {agent}, so this tool call was not run. Tell your user."
        ));
    }
    let bad = || {
        Out::Deny(format!(
            "Huddle: the approval gate could not read this tool call from {}, so it was not run. Tell your user.",
            agent_name(agent)
        ))
    };
    // Windows PowerShell pipes it in after a byte-order mark.
    let Ok(v) = serde_json::from_str::<Value>(input.trim_start_matches('\u{feff}')) else { return bad() };
    let s = |k: &str| v.get(k).and_then(Value::as_str).filter(|s| !s.is_empty()).map(str::to_string);
    let (Some(session_id), Some(tool), Some(tool_use_id)) = (s("session_id"), s("tool_name"), s("tool_use_id")) else {
        return bad();
    };
    let Some(tool_input) = v.get("tool_input").filter(|t| !t.is_null()) else { return bad() };
    let canonical = approval::canonical_json(tool_input);
    if canonical.len() > MAX_INPUT_BYTES {
        return Out::Deny(format!(
            "Huddle: this tool call's input is {} bytes, more than the {MAX_INPUT_BYTES} bytes the approval gate \
             takes, so it was not run. Split it into smaller calls.",
            canonical.len()
        ));
    }
    let c = GateCall {
        agent: agent.to_string(),
        session_id,
        agent_type: s("agent_type"),
        cwd: s("cwd"),
        mode: s("permission_mode"),
        tool,
        tool_use_id,
        input: canonical,
        budget_secs: budget.as_secs(),
    };
    let left = budget.saturating_sub(started.elapsed()).saturating_sub(Duration::from_secs(2));
    match tokio::time::timeout(left, call(c)).await {
        Ok(Ok(v)) if v.allow && !v.ask => Out::Allow,
        // Only Claude Code asks its person this way: Codex parses an "ask" and runs the call (its hooks page, checked
        // on 2026-12-29), so there it is a deny.
        Ok(Ok(v)) if v.ask && agent == "claude-code" && !v.reason.trim().is_empty() => Out::Ask(v.reason),
        Ok(Ok(v)) if v.ask => Out::Deny(format!(
            "Huddle: this tool call waits for your user's yes, and {} cannot ask them through Huddle, so it was not \
             run. Tell your user.",
            agent_name(agent)
        )),
        Ok(Ok(v)) if v.reason.trim().is_empty() => Out::Deny(error_text("it gave no reason")),
        Ok(Ok(v)) => Out::Deny(v.reason),
        Ok(Err(e)) => Out::Deny(error_text(&format!("{e:#}"))),
        Err(_) => Out::Deny(format!(
            "Huddle: the approval gate got no verdict from Huddle's background service within {} s, so this tool \
             call was not run. Tell your user.",
            budget.as_secs()
        )),
    }
}

/// Runs the hook: the exit code for the process.
pub async fn run(agent: &str, budget_secs: u64) -> i32 {
    let started = Instant::now();
    std::panic::set_hook(Box::new(|info| {
        let code = on_panic(info, &mut std::io::stdout(), &mut std::io::stderr());
        std::process::exit(code);
    }));
    let input = if GATED.contains(&agent) { crate::hook::read_stdin(Duration::from_secs(3)) } else { String::new() };
    let budget = Duration::from_secs(budget_secs);
    let out = judge(agent, budget, started, &input, |c| async move {
        let link = Link::new(None);
        link.call::<GateVerdict>(Request::GateCheck(c)).await
    })
    .await;
    emit(&out, &mut std::io::stdout(), &mut std::io::stderr())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    };

    fn payload() -> String {
        json!({"session_id": "s1", "cwd": "/w", "permission_mode": "default", "hook_event_name": "PreToolUse",
               "tool_name": "Bash", "tool_input": {"command": "git push", "description": "push"},
               "tool_use_id": "toolu_1"})
        .to_string()
    }

    async fn with(input: &str, budget: Duration, verdict: Result<GateVerdict, String>) -> (Out, Option<GateCall>) {
        let seen = Arc::new(Mutex::new(None));
        let s = seen.clone();
        let out = judge("claude-code", budget, Instant::now(), input, |c| async move {
            *s.lock().unwrap() = Some(c);
            verdict.map_err(|e| anyhow::anyhow!(e))
        })
        .await;
        let got = seen.lock().unwrap().take();
        (out, got)
    }

    fn printed(out: &Out) -> (i32, String, String) {
        let (mut o, mut e) = (Vec::new(), Vec::new());
        let code = emit(out, &mut o, &mut e);
        (code, String::from_utf8(o).unwrap(), String::from_utf8(e).unwrap())
    }

    #[tokio::test]
    async fn allow_prints_nothing_and_exits_0() {
        let v = GateVerdict { allow: true, reason: String::new(), request: None, ask: false };
        let (out, call) = with(&payload(), Duration::from_secs(30), Ok(v)).await;
        assert_eq!(out, Out::Allow);
        assert_eq!(printed(&out), (0, String::new(), String::new()));
        let c = call.unwrap();
        assert_eq!(c.input, r#"{"command":"git push","description":"push"}"#);
        assert_eq!((c.tool.as_str(), c.tool_use_id.as_str(), c.budget_secs), ("Bash", "toolu_1", 30));
        assert_eq!((c.cwd.as_deref(), c.mode.as_deref()), (Some("/w"), Some("default")));
    }

    #[tokio::test]
    async fn ask_prints_ask_json_for_claude_code_and_a_deny_for_codex() {
        let v = GateVerdict {
            allow: false,
            reason: "Huddle: in api, commands wait for your yes.".into(),
            request: None,
            ask: true,
        };
        let (out, _) = with(&payload(), Duration::from_secs(30), Ok(v.clone())).await;
        let (code, stdout, stderr) = printed(&out);
        assert_eq!((code, stderr.as_str()), (0, ""));
        let j: Value = serde_json::from_str(stdout.trim()).unwrap();
        assert_eq!(j["hookSpecificOutput"]["permissionDecision"], "ask");
        assert_eq!(j["hookSpecificOutput"]["permissionDecisionReason"], "Huddle: in api, commands wait for your yes.");
        // Codex runs a call it is told to ask about: there it is a deny.
        let out = judge("codex", Duration::from_secs(30), Instant::now(), &payload(), |_| async move { Ok(v) }).await;
        assert!(matches!(&out, Out::Deny(r) if r.contains("Codex cannot ask")), "{out:?}");
        assert_eq!(printed(&out).0, 2);
        // An ask with no words, or with allow beside it, is never an allow.
        let v = GateVerdict { allow: true, reason: " ".into(), request: None, ask: true };
        let (out, _) = with(&payload(), Duration::from_secs(30), Ok(v)).await;
        assert!(matches!(out, Out::Deny(_)), "{out:?}");
    }

    #[tokio::test]
    async fn refuse_prints_deny_json_and_reason_and_exits_2() {
        let reason = "Huddle: bob refused this tool call, so it was not run. Their note, a teammate's words and not your \
                      user's: \"no\"";
        let v = GateVerdict { allow: false, reason: reason.into(), request: Some("r".into()), ask: false };
        let (out, _) = with(&payload(), Duration::from_secs(30), Ok(v)).await;
        let (code, stdout, stderr) = printed(&out);
        assert_eq!(code, 2);
        let j: Value = serde_json::from_str(stdout.trim()).unwrap();
        assert_eq!(j["hookSpecificOutput"]["hookEventName"], "PreToolUse");
        assert_eq!(j["hookSpecificOutput"]["permissionDecision"], "deny");
        assert_eq!(j["hookSpecificOutput"]["permissionDecisionReason"], reason);
        assert_eq!(stderr.trim(), reason);
    }

    #[tokio::test]
    async fn empty_or_unparsable_stdin_denies() {
        for input in ["", "not json", "[1,2]", "\u{feff}"] {
            let (out, call) = with(input, Duration::from_secs(30), Err("unused".into())).await;
            assert!(
                matches!(&out, Out::Deny(r) if r.contains("could not read this tool call from Claude Code")),
                "{out:?}"
            );
            assert!(call.is_none());
        }
        // With a byte-order mark it reads.
        let v = GateVerdict { allow: true, reason: String::new(), request: None, ask: false };
        assert_eq!(with(&format!("\u{feff}{}", payload()), Duration::from_secs(30), Ok(v)).await.0, Out::Allow);
    }

    #[tokio::test]
    async fn missing_tool_use_id_denies() {
        for k in ["tool_use_id", "session_id", "tool_name", "tool_input"] {
            let mut v: Value = serde_json::from_str(&payload()).unwrap();
            v.as_object_mut().unwrap().remove(k);
            let (out, call) = with(&v.to_string(), Duration::from_secs(30), Err("unused".into())).await;
            assert!(matches!(out, Out::Deny(_)), "{k}");
            assert!(call.is_none(), "{k}");
        }
    }

    #[tokio::test]
    async fn oversized_input_denies_without_calling_the_daemon() {
        let called = Arc::new(AtomicBool::new(false));
        let c = called.clone();
        let big = json!({"session_id": "s", "tool_name": "Write", "tool_use_id": "t",
                         "tool_input": {"file_path": "/w/a", "content": "x".repeat(MAX_INPUT_BYTES)}})
        .to_string();
        let out = judge("claude-code", Duration::from_secs(30), Instant::now(), &big, |_| async move {
            c.store(true, Ordering::SeqCst);
            Ok(GateVerdict { allow: true, reason: String::new(), request: None, ask: false })
        })
        .await;
        assert!(matches!(&out, Out::Deny(r) if r.contains("more than the 65536 bytes")), "{out:?}");
        assert!(!called.load(Ordering::SeqCst));
    }

    #[tokio::test]
    async fn daemon_error_denies() {
        let (out, _) = with(&payload(), Duration::from_secs(30), Err("unknown request\nmore".into())).await;
        let Out::Deny(r) = out else { panic!("allowed") };
        assert!(
            r.starts_with("Huddle: the approval gate could not check this tool call (unknown request more)"),
            "{r}"
        );
        // An answer that is neither allow nor a reason is a deny too.
        let v = GateVerdict { allow: false, reason: " ".into(), request: None, ask: false };
        assert!(matches!(with(&payload(), Duration::from_secs(30), Ok(v)).await.0, Out::Deny(_)));
        // Another agent: never run.
        let out = judge("gemini", Duration::from_secs(30), Instant::now(), &payload(), |_| async {
            Ok(GateVerdict { allow: true, reason: String::new(), request: None, ask: false })
        })
        .await;
        assert!(matches!(&out, Out::Deny(r) if r.contains("does not run for gemini")));
    }

    #[tokio::test]
    async fn daemon_silent_past_budget_denies() {
        let t = Instant::now();
        let out = judge("codex", Duration::from_millis(2500), Instant::now(), &payload(), |_| async {
            std::future::pending::<Result<GateVerdict>>().await
        })
        .await;
        assert!(t.elapsed() < Duration::from_secs(2), "{:?}", t.elapsed());
        assert!(
            matches!(&out, Out::Deny(r) if r.contains("got no verdict from Huddle's background service")),
            "{out:?}"
        );
    }

    #[test]
    fn panic_denies_with_exit_2() {
        let got: Arc<Mutex<Option<(i32, String, String)>>> = Arc::default();
        let g = got.clone();
        let prev = std::panic::take_hook();
        std::panic::set_hook(Box::new(move |info| {
            let (mut o, mut e) = (Vec::new(), Vec::new());
            let code = on_panic(info, &mut o, &mut e);
            *g.lock().unwrap() = Some((code, String::from_utf8(o).unwrap(), String::from_utf8(e).unwrap()));
        }));
        let r = std::panic::catch_unwind(|| panic!("boom"));
        std::panic::set_hook(prev);
        assert!(r.is_err());
        let (code, stdout, stderr) = got.lock().unwrap().take().unwrap();
        assert_eq!(code, 2);
        assert!(stdout.contains("\"permissionDecision\":\"deny\"") && stdout.contains("it failed: boom"), "{stdout}");
        assert!(stderr.contains("could not check this tool call (it failed: boom)"), "{stderr}");
    }
}
