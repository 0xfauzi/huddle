//! The Claude Code engine of a live session: runs `claude -p` in stream-json mode, resuming the host's session, with
//! its standard input and output one end of a socket pair (Unix), and turns what it writes into `Out` for
//! `daemon::live`. DESIGN.md ("Live sessions", "Starting") says why each flag and the socket pair.

use crate::live::Answer;
use serde_json::{Value, json};
use std::{path::PathBuf, process::Stdio, time::Duration};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    sync::mpsc,
};

/// Bounds. These are policy choices, not measurements.
/// Standard error kept, at most.
const MAX_STDERR: usize = 64 << 10;
/// A line from Claude Code longer than this is dropped.
const MAX_LINE: usize = 16 << 20;
/// After its input closes, how long Claude Code gets to exit before SIGTERM, and after SIGTERM before SIGKILL.
pub(super) const CLOSE_WAIT: Duration = Duration::from_secs(10);
pub(super) const TERM_WAIT: Duration = Duration::from_secs(5);

pub(super) use crate::live::DROPPED_VARS;

/// What to start.
#[derive(Debug, Clone)]
pub(super) struct Spec {
    pub program: PathBuf,
    pub session_id: String,
    pub folder: String,
    pub mode: String,
    pub model: Option<String>,
    /// The environment to start it with (the command's, minus `DROPPED_VARS`); empty: the daemon's own, minus those.
    pub env: Vec<(String, String)>,
    /// A new session with this id (`--session-id`), not one resumed (`--resume`).
    pub new: bool,
}

impl Spec {
    /// The arguments, in order.
    pub(super) fn args(&self) -> Vec<String> {
        let mut a: Vec<String> = [
            "-p",
            "--input-format",
            "stream-json",
            "--output-format",
            "stream-json",
            "--verbose",
            // the reply as it is written (`stream_event`), besides each finished message
            "--include-partial-messages",
            "--permission-prompt-tool",
            "stdio",
        ]
        .iter()
        .map(|s| s.to_string())
        .collect();
        a.push(if self.new { "--session-id" } else { "--resume" }.into());
        a.push(self.session_id.clone());
        a.push("--permission-mode".into());
        a.push(self.mode.clone());
        if let Some(m) = &self.model {
            a.push("--model".into());
            a.push(m.clone());
        }
        a.push("--settings".into());
        a.push(r#"{"crossSessionInbound":"refuse"}"#.into());
        a
    }
}

/// What Claude Code said, as the live session needs it (and Codex, whose engine attaches only on Unix).
#[derive(Debug, Clone, PartialEq)]
#[cfg_attr(not(unix), allow(dead_code))]
pub(super) enum Out {
    /// A turn's first message.
    Init {
        session_id: String,
        cwd: String,
        mode: String,
        model: Option<String>,
    },
    /// The permission mode changed.
    Status {
        mode: String,
    },
    /// A finished text block of the agent's.
    Text(String),
    /// Words of the text block being written now (Claude Code's `text_delta`, Codex's `item/agentMessage/delta`).
    Piece(String),
    ToolUse {
        call: String,
        name: String,
        input: Value,
    },
    ToolDone {
        call: String,
        output: String,
        error: bool,
    },
    /// A permission request (`can_use_tool`; Codex: an approval request). `only_terminal`: Huddle never answers it,
    /// the agent's own terminal does (Codex only).
    Ask {
        request: String,
        tool: String,
        input: Value,
        only_terminal: bool,
    },
    /// Claude Code did not take the permission mode Huddle asked for.
    ModeRefused {
        why: String,
    },
    /// Claude Code withdrew a permission request.
    Cancel {
        request: String,
    },
    /// A turn ended: `done` or `failed` (`error_during_execution` and other errors). `interrupted`: stopped by
    /// something other than Huddle (Codex: Esc in the host's terminal); a stop Huddle asked for is the caller's.
    Result {
        failed: bool,
        session_id: Option<String>,
        interrupted: bool,
    },
    /// Codex: a turn began. `ours`: one Huddle started with `turn/start`; else the host typed it in their terminal
    /// (`text`, its prompt, when the app-server said it).
    Started {
        ours: bool,
        text: String,
    },
    /// Codex: a waiting request was answered by another client of the thread (the host's terminal).
    Answered {
        request: String,
    },
    /// Codex: the thread's settings changed (`thread/settings/updated`).
    Settings {
        policy: Value,
        sandbox: String,
        reviewer: String,
    },
    /// Codex: something the views are told (`still-running` with the command, `refused` with the reason).
    Note {
        kind: String,
        text: String,
    },
    /// Codex: the connection to the app-server ended, or the thread closed.
    Closed {
        why: String,
    },
    /// A hook ran (its `session_id`), or another message that is not a turn's.
    Quiet,
    /// The process ended: its exit code and the end of its standard error.
    Exited {
        code: Option<i32>,
        stderr: String,
    },
}

/// Reads one line Claude Code wrote. Several items may come of one message (an assistant message with text and a
/// tool call).
pub(super) fn parse(line: &str) -> Vec<Out> {
    let Ok(v) = serde_json::from_str::<Value>(line) else { return Vec::new() };
    let s = |v: &Value, k: &str| v.get(k).and_then(Value::as_str).map(str::to_string);
    match (v["type"].as_str(), v["subtype"].as_str()) {
        (Some("system"), Some("init")) => vec![Out::Init {
            session_id: s(&v, "session_id").unwrap_or_default(),
            cwd: s(&v, "cwd").unwrap_or_default(),
            mode: s(&v, "permissionMode").unwrap_or_default(),
            model: s(&v, "model"),
        }],
        (Some("system"), Some("status")) => match s(&v, "permissionMode") {
            Some(mode) => vec![Out::Status { mode }],
            None => vec![Out::Quiet],
        },
        (Some("assistant"), _) => {
            let blocks = v["message"]["content"].as_array().cloned().unwrap_or_default();
            blocks
                .iter()
                .filter_map(|b| match b["type"].as_str() {
                    Some("text") => s(b, "text").filter(|t| !t.trim().is_empty()).map(Out::Text),
                    Some("tool_use") => Some(Out::ToolUse {
                        call: s(b, "id").unwrap_or_default(),
                        name: s(b, "name").unwrap_or_default(),
                        input: b["input"].clone(),
                    }),
                    // Thinking is never passed on.
                    _ => None,
                })
                .collect()
        }
        (Some("user"), _) => {
            let blocks = v["message"]["content"].as_array().cloned().unwrap_or_default();
            blocks
                .iter()
                .filter(|b| b["type"] == "tool_result")
                .map(|b| Out::ToolDone {
                    call: s(b, "tool_use_id").unwrap_or_default(),
                    output: content_text(&b["content"]),
                    error: b["is_error"].as_bool().unwrap_or(false),
                })
                .collect()
        }
        // Only the words of a text block; thinking and a tool call's input as it is written are never passed on.
        (Some("stream_event"), _) => match (v["event"]["type"].as_str(), v["event"]["delta"]["type"].as_str()) {
            (Some("content_block_delta"), Some("text_delta")) => {
                s(&v["event"]["delta"], "text").filter(|t| !t.is_empty()).map(Out::Piece).into_iter().collect()
            }
            _ => vec![Out::Quiet],
        },
        (Some("result"), _) => vec![Out::Result {
            failed: v["is_error"].as_bool().unwrap_or(false) || v["subtype"] != "success",
            session_id: s(&v, "session_id"),
            interrupted: false,
        }],
        (Some("control_request"), _) if v["request"]["subtype"] == "can_use_tool" => vec![Out::Ask {
            request: s(&v, "request_id").unwrap_or_default(),
            tool: s(&v["request"], "tool_name").unwrap_or_default(),
            input: v["request"]["input"].clone(),
            only_terminal: false,
        }],
        // Claude Code did not take the mode Huddle asked for (`auto` where it is turned off, for one).
        (Some("control_response"), _)
            if v["response"]["subtype"] == "error"
                && v["response"]["request_id"].as_str().is_some_and(|id| id.starts_with("huddle-mode-")) =>
        {
            vec![Out::ModeRefused { why: s(&v["response"], "error").unwrap_or_default() }]
        }
        (Some("control_cancel_request"), _) => vec![Out::Cancel { request: s(&v, "request_id").unwrap_or_default() }],
        _ => vec![Out::Quiet],
    }
}

/// A tool result's content as text: a string, or its text blocks.
fn content_text(c: &Value) -> String {
    match c {
        Value::String(s) => s.clone(),
        Value::Array(a) => a.iter().filter_map(|b| b["text"].as_str()).collect::<Vec<_>>().join("\n"),
        Value::Null => String::new(),
        other => other.to_string(),
    }
}

/// The user message that puts a turn in.
pub(super) fn user_line(text: &str) -> String {
    json!({ "type": "user", "message": { "role": "user", "content": text }, "parent_tool_use_id": null,
            "session_id": "" })
    .to_string()
}

/// The answer to a permission request. An allow sends the call's own input back (with a question's answers), and never
/// `updatedPermissions`, so nothing beyond this one call is allowed.
pub(super) fn answer_line(request: &str, input: &Value, answer: &Answer) -> String {
    let response = match answer {
        Answer::Allow { answers } => {
            let mut updated = input.clone();
            if let (Some(a), Value::Object(o)) = (answers, &mut updated) {
                o.insert("answers".into(), a.clone());
            }
            json!({ "behavior": "allow", "updatedInput": updated })
        }
        Answer::Deny { message } => json!({ "behavior": "deny", "message": message }),
    };
    json!({ "type": "control_response",
            "response": { "subtype": "success", "request_id": request, "response": response } })
    .to_string()
}

pub(super) fn control_line(id: &str, request: Value) -> String {
    json!({ "type": "control_request", "request_id": id, "request": request }).to_string()
}

/// A running Claude Code.
pub(super) struct Claude {
    /// Lines to write; dropping it closes Claude Code's input.
    tx: crate::locks::Mutex<Option<mpsc::UnboundedSender<String>>>,
    pub(super) pid: u32,
    /// Signals for the process (Unix signal numbers; on Windows any one kills it).
    kill: mpsc::UnboundedSender<i32>,
    exited: tokio::sync::watch::Receiver<bool>,
    next: std::sync::atomic::AtomicU64,
}

impl Claude {
    /// Starts Claude Code. What it writes goes to `out`, ending with `Out::Exited`.
    pub(super) fn start(spec: &Spec, out: mpsc::UnboundedSender<Out>) -> Result<Claude, String> {
        let mut cmd = crate::util::no_window(tokio::process::Command::new(&spec.program));
        cmd.args(spec.args()).current_dir(&spec.folder).kill_on_drop(false);
        if !spec.env.is_empty() {
            cmd.env_clear();
            cmd.envs(spec.env.iter().filter(|(k, _)| !DROPPED_VARS.contains(&k.as_str())).cloned());
        }
        for v in DROPPED_VARS {
            cmd.env_remove(v);
        }
        // Its hooks never start a Huddle: one that was stopped stays stopped once this Claude Code ends.
        cmd.env(crate::client::LIVE_CHILD, "1");
        cmd.stderr(Stdio::piped());
        #[cfg(unix)]
        let (reader, writer) = {
            let (ours, theirs) = std::os::unix::net::UnixStream::pair().map_err(|e| format!("no socket pair: {e}"))?;
            let theirs2 = theirs.try_clone().map_err(|e| format!("no socket pair: {e}"))?;
            cmd.stdin(Stdio::from(std::os::fd::OwnedFd::from(theirs)));
            cmd.stdout(Stdio::from(std::os::fd::OwnedFd::from(theirs2)));
            ours.set_nonblocking(true).map_err(|e| format!("no socket pair: {e}"))?;
            let ours = tokio::net::UnixStream::from_std(ours).map_err(|e| format!("no socket pair: {e}"))?;
            let (r, w) = ours.into_split();
            (
                Box::new(r) as Box<dyn tokio::io::AsyncRead + Unpin + Send>,
                Box::new(w) as Box<dyn tokio::io::AsyncWrite + Unpin + Send>,
            )
        };
        #[cfg(not(unix))]
        cmd.stdin(Stdio::piped()).stdout(Stdio::piped());
        let mut child = cmd.spawn().map_err(|e| format!("{} did not start: {e}", spec.program.display()))?;
        // The command holds this process's copies of the child's ends: drop them, so reading ends when it exits.
        drop(cmd);
        #[cfg(not(unix))]
        let (reader, writer) = (
            Box::new(child.stdout.take().ok_or("no output")?) as Box<dyn tokio::io::AsyncRead + Unpin + Send>,
            Box::new(child.stdin.take().ok_or("no input")?) as Box<dyn tokio::io::AsyncWrite + Unpin + Send>,
        );
        let pid = child.id().unwrap_or(0);
        let stderr = child.stderr.take();
        let (tx, mut rx) = mpsc::unbounded_channel::<String>();
        // The writer: one line at a time; when every sender is gone, Claude Code's input is closed.
        tokio::spawn(async move {
            let mut w = writer;
            while let Some(mut line) = rx.recv().await {
                line.push('\n');
                if w.write_all(line.as_bytes()).await.is_err() {
                    break;
                }
            }
            let _ = w.shutdown().await;
        });
        let err_buf = std::sync::Arc::new(crate::locks::Mutex::new(Vec::<u8>::new()));
        if let Some(mut e) = stderr {
            let buf = err_buf.clone();
            tokio::spawn(async move {
                let mut chunk = [0u8; 4096];
                while let Ok(n) = e.read(&mut chunk).await {
                    if n == 0 {
                        break;
                    }
                    let mut b = buf.lock().unwrap();
                    b.extend_from_slice(&chunk[..n]);
                    let over = b.len().saturating_sub(MAX_STDERR);
                    b.drain(..over);
                }
            });
        }
        let (kill_tx, mut kill_rx) = mpsc::unbounded_channel::<i32>();
        let (exit_tx, exit_rx) = tokio::sync::watch::channel(false);
        let (read_done_tx, read_done_rx) = tokio::sync::oneshot::channel::<()>();
        let out2 = out.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(reader);
            let mut buf = Vec::new();
            loop {
                buf.clear();
                match lines.read_until(b'\n', &mut buf).await {
                    Ok(0) | Err(_) => break,
                    Ok(_) if buf.len() > MAX_LINE => continue,
                    Ok(_) => {
                        for o in parse(&String::from_utf8_lossy(&buf)) {
                            if out2.send(o).is_err() {
                                return;
                            }
                        }
                    }
                }
            }
            let _ = read_done_tx.send(());
        });
        tokio::spawn(async move {
            let status = loop {
                tokio::select! {
                    s = child.wait() => break s.ok(),
                    Some(sig) = kill_rx.recv() => {
                        #[cfg(unix)]
                        unsafe {
                            libc::kill(pid as libc::pid_t, sig);
                        }
                        #[cfg(not(unix))]
                        {
                            let _ = sig;
                            let _ = child.start_kill();
                        }
                    }
                }
            };
            // What it wrote before it exited is read first.
            let _ = tokio::time::timeout(Duration::from_secs(2), read_done_rx).await;
            let stderr = String::from_utf8_lossy(&err_buf.lock().unwrap()).into_owned();
            let _ = exit_tx.send(true);
            let _ = out.send(Out::Exited { code: status.and_then(|s| s.code()), stderr });
        });
        Ok(Claude {
            tx: crate::locks::Mutex::new(Some(tx)),
            pid,
            kill: kill_tx,
            exited: exit_rx,
            next: std::sync::atomic::AtomicU64::new(1),
        })
    }

    fn write(&self, line: String) -> Result<(), String> {
        match self.tx.lock().unwrap().as_ref() {
            Some(tx) => tx.send(line).map_err(|_| "Claude Code's input is closed".to_string()),
            None => Err("Claude Code's input is closed".into()),
        }
    }

    fn id(&self, kind: &str) -> String {
        format!("huddle-{kind}-{}", self.next.fetch_add(1, std::sync::atomic::Ordering::Relaxed))
    }

    pub(super) fn turn(&self, text: &str) -> Result<(), String> {
        self.write(user_line(text))
    }

    pub(super) fn answer(&self, request: &str, input: &Value, answer: &Answer) -> Result<(), String> {
        self.write(answer_line(request, input, answer))
    }

    pub(super) fn interrupt(&self) -> Result<(), String> {
        self.write(control_line(&self.id("int"), json!({ "subtype": "interrupt" })))
    }

    pub(super) fn set_mode(&self, mode: &str) -> Result<(), String> {
        self.write(control_line(&self.id("mode"), json!({ "subtype": "set_permission_mode", "mode": mode })))
    }

    /// Closes its input, waits `CLOSE_WAIT` for it to exit, then SIGTERM, `TERM_WAIT`, SIGKILL, and waits for that too
    /// (`TERM_WAIT` at most).
    pub(super) async fn close(&self) {
        self.tx.lock().unwrap().take();
        let mut exited = self.exited.clone();
        let wait = |d: Duration, exited: &mut tokio::sync::watch::Receiver<bool>| {
            let mut e = exited.clone();
            async move { tokio::time::timeout(d, e.wait_for(|x| *x)).await.is_ok() }
        };
        if wait(CLOSE_WAIT, &mut exited).await {
            return;
        }
        #[cfg(unix)]
        let _ = self.kill.send(libc::SIGTERM);
        #[cfg(not(unix))]
        let _ = self.kill.send(15);
        if wait(TERM_WAIT, &mut exited).await {
            return;
        }
        #[cfg(unix)]
        let _ = self.kill.send(libc::SIGKILL);
        #[cfg(not(unix))]
        let _ = self.kill.send(9);
        wait(TERM_WAIT, &mut exited).await;
    }
}

/// The engine of a live session (DESIGN.md, "One engine interface"): Claude Code, run by Huddle; or Codex, a client
/// of the host's own terminal session (it attaches only on Unix: Codex's control socket elsewhere is unverified).
pub(super) enum Engine {
    Claude(Claude),
    Codex(super::live_codex::Codex),
    /// A unit test's stand-in: what the daemon asked of it, in order.
    #[cfg(test)]
    Test(crate::locks::Mutex<Vec<String>>),
}

impl Engine {
    pub(super) fn turn(&self, text: &str) -> Result<(), String> {
        match self {
            Engine::Claude(c) => c.turn(text),
            Engine::Codex(c) => c.turn(text),
            #[cfg(test)]
            Engine::Test(log) => {
                log.lock().unwrap().push(format!("turn {text}"));
                Ok(())
            }
        }
    }

    pub(super) fn answer(&self, request: &str, input: &Value, answer: &Answer) -> Result<(), String> {
        match self {
            Engine::Claude(c) => c.answer(request, input, answer),
            Engine::Codex(c) => c.answer(request, answer),
            #[cfg(test)]
            Engine::Test(log) => {
                log.lock().unwrap().push(format!("answer {request} {}", answer_line(request, input, answer)));
                Ok(())
            }
        }
    }

    pub(super) fn interrupt(&self) -> Result<(), String> {
        match self {
            Engine::Claude(c) => c.interrupt(),
            Engine::Codex(c) => c.interrupt(),
            #[cfg(test)]
            Engine::Test(log) => {
                log.lock().unwrap().push("interrupt".into());
                Ok(())
            }
        }
    }

    /// Sets the permission mode back (Claude Code only: Huddle never changes Codex's settings).
    pub(super) fn set_mode(&self, mode: &str) -> Result<(), String> {
        match self {
            Engine::Claude(c) => c.set_mode(mode),
            Engine::Codex(_) => Err("Huddle does not change Codex's settings".into()),
            #[cfg(test)]
            Engine::Test(log) => {
                log.lock().unwrap().push(format!("mode {mode}"));
                Ok(())
            }
        }
    }

    pub(super) async fn close(&self) {
        match self {
            Engine::Claude(c) => c.close().await,
            Engine::Codex(c) => c.close().await,
            #[cfg(test)]
            Engine::Test(log) => log.lock().unwrap().push("close".into()),
        }
    }

    /// The process Huddle runs (Claude Code); 0 for Codex, which runs in the host's terminal.
    pub(super) fn pid(&self) -> u32 {
        match self {
            Engine::Claude(c) => c.pid,
            Engine::Codex(_) => 0,
            #[cfg(test)]
            Engine::Test(_) => 4242,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_measured_message_forms_parse() {
        let init = r#"{"type":"system","subtype":"init","cwd":"/w","session_id":"S","tools":[],"model":"m","permissionMode":"default"}"#;
        assert_eq!(
            parse(init),
            vec![Out::Init {
                session_id: "S".into(),
                cwd: "/w".into(),
                mode: "default".into(),
                model: Some("m".into())
            }]
        );
        let a = r#"{"type":"assistant","message":{"content":[{"type":"thinking","thinking":"x"},{"type":"text","text":"hi"},{"type":"tool_use","id":"t1","name":"Bash","input":{"command":"ls"}}]}}"#;
        assert_eq!(
            parse(a),
            vec![
                Out::Text("hi".into()),
                Out::ToolUse { call: "t1".into(), name: "Bash".into(), input: json!({ "command": "ls" }) }
            ]
        );
        let u = r#"{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"t1","content":"a\nb","is_error":false}]},"tool_use_result":{}}"#;
        assert_eq!(parse(u), vec![Out::ToolDone { call: "t1".into(), output: "a\nb".into(), error: false }]);
        let ask = r#"{"type":"control_request","request_id":"r1","request":{"subtype":"can_use_tool","tool_name":"Bash","display_name":"Bash","input":{"command":"ls"},"permission_suggestions":[],"tool_use_id":"t1"}}"#;
        assert_eq!(
            parse(ask),
            vec![Out::Ask {
                request: "r1".into(),
                tool: "Bash".into(),
                input: json!({ "command": "ls" }),
                only_terminal: false
            }]
        );
        assert_eq!(
            parse(r#"{"type":"control_cancel_request","request_id":"r1"}"#),
            vec![Out::Cancel { request: "r1".into() }]
        );
        let r = r#"{"type":"result","subtype":"error_during_execution","is_error":true,"session_id":"S","stop_reason":"tool_use"}"#;
        assert_eq!(parse(r), vec![Out::Result { failed: true, session_id: Some("S".into()), interrupted: false }]);
        let ok = r#"{"type":"result","subtype":"success","is_error":false,"session_id":"S","result":"x"}"#;
        assert_eq!(parse(ok), vec![Out::Result { failed: false, session_id: Some("S".into()), interrupted: false }]);
        assert_eq!(
            parse(r#"{"type":"system","subtype":"status","status":null,"permissionMode":"plan"}"#),
            vec![Out::Status { mode: "plan".into() }]
        );
        assert_eq!(parse(r#"{"type":"rate_limit_event"}"#), vec![Out::Quiet]);
        assert!(parse("not json").is_empty());
    }

    #[test]
    fn an_allow_sends_the_input_back_and_nothing_more() {
        let input = json!({ "command": "ls", "description": "list" });
        let v: Value = serde_json::from_str(&answer_line("r1", &input, &Answer::Allow { answers: None })).unwrap();
        assert_eq!(v["response"]["request_id"], "r1");
        assert_eq!(v["response"]["response"], json!({ "behavior": "allow", "updatedInput": input }));
        let q = json!({ "questions": [] });
        let a = Answer::Allow { answers: Some(json!({ "Red or blue?": "Red" })) };
        let v: Value = serde_json::from_str(&answer_line("r2", &q, &a)).unwrap();
        assert_eq!(v["response"]["response"]["updatedInput"]["answers"]["Red or blue?"], "Red");
        let d = Answer::Deny { message: "no".into() };
        let v: Value = serde_json::from_str(&answer_line("r3", &q, &d)).unwrap();
        assert_eq!(v["response"]["response"], json!({ "behavior": "deny", "message": "no" }));
    }

    #[test]
    fn the_arguments_hold_the_mode_model_and_inbound_setting() {
        let spec = Spec {
            program: "claude".into(),
            session_id: "S".into(),
            folder: "/w".into(),
            mode: "acceptEdits".into(),
            model: Some("m".into()),
            env: Vec::new(),
            new: false,
        };
        let a = spec.args().join(" ");
        assert!(a.starts_with("-p --input-format stream-json --output-format stream-json --verbose"), "{a}");
        assert!(a.contains("--permission-prompt-tool stdio --resume S --permission-mode acceptEdits --model m"));
        assert!(a.ends_with(r#"--settings {"crossSessionInbound":"refuse"}"#));
        // A new session is started with its id, not resumed.
        let a = Spec { new: true, ..spec }.args().join(" ");
        assert!(
            a.contains("--permission-prompt-tool stdio --session-id S --permission-mode") && !a.contains("--resume")
        );
    }
}
