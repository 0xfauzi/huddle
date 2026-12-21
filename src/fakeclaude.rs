//! `huddle fake-claude-session`, debug builds on Unix only: a stand-in for one Claude Code session, for end-to-end
//! tests. It never contacts a model. It registers in Claude Code's session registry (`<config>/sessions/<pid>.json`)
//! with a messaging socket, so `claude::scan` and `claude::socket_for` find it, and runs Huddle's hooks as Claude Code
//! would for each turn.
//!
//! A turn comes from its inbox socket (`{"type":"user",...}` lines, as `agent::post_to_claude` writes them), or from
//! stdin, the host's keyboard: `type TEXT` is a typed prompt, `shell CMD` runs CMD as Claude Code's shell mode (`!`)
//! would and makes its output the turn, `quit` ends. Turns run one at a time, in the order they arrive: a
//! simplification of Claude Code, which reads messages that arrive mid-turn between tool calls. Each line of a turn's
//! text that starts with `RUN: ` is a Bash tool call, through the approval gate's hook and the post-tool hook; a
//! post-tool hook that says `continue: false` ends the turn there, with no Stop hook after it. A turn ends with the
//! Stop hook, whose `last_assistant_message` is `fake reply to: ` and the first 60 characters of the turn's text. A
//! shell-mode turn runs no prompt hook. These three follow what a real Claude Code 2.1.353 session did.
//!
//! Everything it does goes to the log file, one JSON object per line.

use serde_json::{Value, json};
use std::{
    io::{BufRead, Write},
    os::unix::net::UnixListener,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::mpsc,
    time::Duration,
};

struct Fake {
    exe: PathBuf,
    session_id: String,
    cwd: String,
    log: std::sync::Mutex<std::fs::File>,
    step: Duration,
    calls: std::sync::atomic::AtomicU64,
}

impl Fake {
    fn log(&self, mut v: Value) {
        if let Value::Object(o) = &mut v {
            o.insert("at".into(), json!(crate::util::now_ms()));
        }
        let mut f = self.log.lock().unwrap();
        let _ = writeln!(f, "{v}");
        let _ = f.flush();
    }

    /// Runs `huddle <args>` with `payload` on stdin: its exit code and stdout.
    fn run(&self, args: &[&str], payload: &Value) -> (i32, String) {
        let child = Command::new(&self.exe)
            .args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .env("CLAUDECODE", "1")
            .env("CLAUDE_CODE_SESSION_ID", &self.session_id)
            .spawn();
        let Ok(mut child) = child else { return (-1, String::new()) };
        if let Some(mut stdin) = child.stdin.take() {
            let _ = stdin.write_all(payload.to_string().as_bytes());
        }
        match child.wait_with_output() {
            Ok(out) => (out.status.code().unwrap_or(-1), String::from_utf8_lossy(&out.stdout).into_owned()),
            Err(_) => (-1, String::new()),
        }
    }

    fn hook(&self, event: &str, name: &str, extra: Value) -> String {
        let mut p = json!({ "session_id": self.session_id, "cwd": self.cwd, "hook_event_name": name });
        if let (Value::Object(p), Value::Object(extra)) = (&mut p, extra) {
            p.extend(extra);
        }
        self.run(&["hook", "claude-code", event], &p).1
    }

    /// One turn: the prompt hook (not for shell mode), each `RUN: ` line as a gated Bash call, then the Stop hook.
    fn turn(&self, text: &str, source: &str) {
        self.log(json!({ "source": source, "text": text }));
        // Real Claude Code ran no UserPromptSubmit hook for a shell-mode (`!`) command's output.
        if source != "shell" {
            let out = self.hook("user-prompt-submit", "UserPromptSubmit", json!({ "prompt": text }));
            // What Claude Code would add to the model's context.
            if let Ok(v) = serde_json::from_str::<Value>(out.trim())
                && let Some(c) = v["hookSpecificOutput"]["additionalContext"].as_str()
            {
                self.log(json!({ "context": c }));
            }
        }
        for command in text.lines().filter_map(|l| l.strip_prefix("RUN: ")) {
            std::thread::sleep(self.step);
            let n = self.calls.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1;
            let call = format!("toolu_fake_{}_{n:04}", std::process::id());
            let input = json!({ "command": command, "description": "fake" });
            let pre = json!({ "session_id": self.session_id, "cwd": self.cwd, "permission_mode": "default",
                              "hook_event_name": "PreToolUse", "tool_name": "Bash", "tool_input": input,
                              "tool_use_id": call });
            let (code, out) = self.run(&["gate-hook", "claude-code", "--budget", "30"], &pre);
            let decision = serde_json::from_str::<Value>(&out)
                .ok()
                .and_then(|v| v["hookSpecificOutput"]["permissionDecision"].as_str().map(str::to_string));
            self.log(json!({ "gate": code, "call": call, "command": command, "decision": decision }));
            if decision.as_deref() == Some("deny") {
                continue;
            }
            let out = self.hook(
                "post-tool-use",
                "PostToolUse",
                json!({ "tool_name": "Bash", "tool_input": input, "tool_use_id": call, "tool_response": "ok" }),
            );
            if let Ok(v) = serde_json::from_str::<Value>(out.trim())
                && v["continue"] == json!(false)
            {
                self.log(json!({ "halted": v["stopReason"] }));
                self.log(json!({ "turn_end": true }));
                return;
            }
        }
        let reply = format!("fake reply to: {}", text.chars().take(60).collect::<String>());
        self.hook("stop", "Stop", json!({ "last_assistant_message": reply, "stop_hook_active": false }));
        self.log(json!({ "turn_end": true }));
    }
}

/// What comes in: a turn's text and where from, or the end.
enum Input {
    Turn(String, &'static str),
    Shell(String),
    Quit,
}

/// Takes lines on the inbox socket: each user message is a turn; `auth` lines and anything else are ignored.
fn inbox(listener: UnixListener, tx: mpsc::Sender<Input>) {
    for stream in listener.incoming().flatten() {
        let tx = tx.clone();
        std::thread::spawn(move || {
            for line in std::io::BufReader::new(stream).lines().map_while(Result::ok) {
                let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
                if v["type"] == "user"
                    && let Some(text) = v["message"]["content"].as_str()
                {
                    let _ = tx.send(Input::Turn(text.to_string(), "inbox"));
                }
            }
        });
    }
}

/// The host's keyboard: `type TEXT`, `shell CMD`, `quit`. The end of input is `quit`.
fn keyboard(tx: mpsc::Sender<Input>) {
    for line in std::io::stdin().lock().lines().map_while(Result::ok) {
        let line = line.trim_end().to_string();
        let input = if let Some(t) = line.strip_prefix("type ") {
            Input::Turn(t.replace("\\n", "\n"), "typed")
        } else if let Some(c) = line.strip_prefix("shell ") {
            Input::Shell(c.to_string())
        } else if line == "quit" {
            Input::Quit
        } else {
            continue;
        };
        if tx.send(input).is_err() {
            return;
        }
    }
    let _ = tx.send(Input::Quit);
}

/// Runs until `quit` or the end of stdin. Its registry entry and socket go when it ends.
pub fn run(session_id: &str, cwd: &str, log: &str, step_ms: u64) {
    let pid = std::process::id();
    let sock = Path::new(cwd).join(format!(".fake-{pid}.sock"));
    let _ = std::fs::remove_file(&sock);
    let listener = match UnixListener::bind(&sock) {
        Ok(l) => l,
        Err(e) => {
            eprintln!("fake-claude-session: cannot bind {}: {e}", sock.display());
            return;
        }
    };
    let registry = crate::paths::claude_sessions();
    let _ = std::fs::create_dir_all(&registry);
    let entry = registry.join(format!("{pid}.json"));
    let name = format!("fake-{}", session_id.chars().take(8).collect::<String>());
    let record = json!({ "pid": pid, "sessionId": session_id, "cwd": cwd, "name": name,
                         "messagingSocketPath": sock.display().to_string(), "status": "idle" });
    let _ = std::fs::write(&entry, record.to_string());
    let Ok(file) = std::fs::OpenOptions::new().create(true).append(true).open(log) else {
        eprintln!("fake-claude-session: cannot open the log {log}");
        return;
    };
    let fake = Fake {
        exe: crate::util::current_exe().unwrap_or_else(|_| PathBuf::from("huddle")),
        session_id: session_id.to_string(),
        cwd: cwd.to_string(),
        log: std::sync::Mutex::new(file),
        step: Duration::from_millis(step_ms),
        calls: Default::default(),
    };
    fake.hook("session-start", "SessionStart", json!({ "source": "startup" }));
    fake.log(json!({ "started": session_id, "pid": pid, "socket": sock.display().to_string() }));
    let (tx, rx) = mpsc::channel();
    {
        let tx = tx.clone();
        std::thread::spawn(move || inbox(listener, tx));
    }
    std::thread::spawn(move || keyboard(tx));
    for input in rx {
        match input {
            Input::Turn(text, source) => fake.turn(&text, source),
            Input::Shell(command) => {
                let out = Command::new("sh")
                    .args(["-c", &command])
                    .env("CLAUDECODE", "1")
                    .env("CLAUDE_CODE_SESSION_ID", session_id)
                    .stdin(Stdio::null())
                    .output();
                match out {
                    Ok(o) if !o.stdout.is_empty() => fake.turn(&String::from_utf8_lossy(&o.stdout), "shell"),
                    Ok(o) => fake.log(json!({ "shell": command, "status": o.status.code(),
                                              "stderr": String::from_utf8_lossy(&o.stderr) })),
                    Err(e) => fake.log(json!({ "shell": command, "error": e.to_string() })),
                }
            }
            Input::Quit => break,
        }
    }
    fake.hook("session-end", "SessionEnd", json!({ "reason": "exit" }));
    fake.log(json!({ "ended": session_id }));
    let _ = std::fs::remove_file(&entry);
    let _ = std::fs::remove_file(&sock);
}
