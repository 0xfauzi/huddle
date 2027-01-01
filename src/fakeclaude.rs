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
            let (code, out) = self.run(&["gate-hook", "claude-code", "--budget", &gate_budget()], &pre);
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
        let reply = format!("fake reply to: {}", replied_to(text));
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

// `huddle fake-claude-stream`: Claude Code in stream-json mode (`claude -p --input-format stream-json --output-format
// stream-json --verbose --permission-prompt-tool stdio --resume ID ...`), for the live-session tests. It takes the same
// arguments; the daemon finds it through `HUDDLE_CLAUDE_BIN`. Message forms follow what Claude Code 2.1.354 sent
// (DESIGN.md, "Live sessions", "Measured"): nothing before the first user message but the `SessionStart` hook's
// `hook_started` and `hook_response`; per turn a `system`/`init`, `assistant` messages with `text` and `tool_use`
// blocks, `user` messages with `tool_result` blocks, and a `result`; a permission request is a `control_request`
// `can_use_tool`, answered by a `control_response`; `interrupt` is answered at once and ends a running turn with
// `[Request interrupted by user for tool use]` and a `result` `error_during_execution`, after a
// `control_cancel_request` for a request still waiting, while an interrupt read before the turn's `init` does nothing
// (as one written with its user message did); `set_permission_mode` answers with the mode and a `system`/`status`. Its
// registry entry has `procStart` and `entrypoint: "sdk-cli"`. A closed standard input ends it once its turn is done; a
// request still waiting then fails with "Stream closed".
//
// A turn's text holds lines that say what it does: `RUN: CMD` (a `Bash` call: the gate hook, a permission request
// unless the mode is `auto`, then `sh -c CMD` in the folder, stopped by an interrupt), `ASK: QUESTION|A|B` (an
// `AskUserQuestion` request), `PLAN: TEXT` (an `ExitPlanMode` request; allowed in `plan`, the mode becomes `default`),
// `MODE: M` (the mode becomes M, as when the model or a key changes it), `SLEEP: MS`, `HOLD: NAME` (until the file NAME is made: `hold`), `SELF: MS TEXT` (MS after the
// turn's `result`, a `task_notification` and a turn it starts by itself with TEXT), `EXIT: CODE` (it exits at once).
// Everything it reads and writes goes to `HUDDLE_FAKE_STREAM_LOG` if set; each turn is added to the session's
// transcript, if one exists, as a `user` and an `assistant` row.

/// What the stream reads: a line, or the end of its input.
enum In {
    Line(Value),
    Eof,
}

struct Stream {
    exe: PathBuf,
    session_id: String,
    cwd: String,
    mode: String,
    model: String,
    out: std::sync::Mutex<std::io::Stdout>,
    log: Option<std::sync::Mutex<std::fs::File>>,
    rx: mpsc::Receiver<In>,
    /// User messages read during a turn, for after it.
    queued: std::collections::VecDeque<String>,
    eof: bool,
    step: Duration,
    calls: u64,
    asks: u64,
    transcript: Option<PathBuf>,
    /// Turns to start by itself: when, and the text.
    selfs: Vec<(std::time::Instant, String)>,
}

/// How a turn went.
#[derive(PartialEq)]
enum Ended {
    Done,
    Interrupted,
}

impl Stream {
    fn note(&self, dir: &str, v: &Value) {
        if let Some(log) = &self.log {
            let mut f = log.lock().unwrap();
            let _ = writeln!(f, "{}", json!({ "at": crate::util::now_ms(), "dir": dir, "msg": v }));
            let _ = f.flush();
        }
    }

    fn send(&self, v: Value) {
        self.note("out", &v);
        let mut out = self.out.lock().unwrap();
        let _ = writeln!(out, "{v}");
        let _ = out.flush();
    }

    fn hook(&self, event: &str, name: &str, extra: Value) -> String {
        let mut p = json!({ "session_id": self.session_id, "cwd": self.cwd, "hook_event_name": name,
                            "permission_mode": self.mode });
        if let (Value::Object(p), Value::Object(extra)) = (&mut p, extra) {
            p.extend(extra);
        }
        run_huddle(&self.exe, &self.session_id, &["hook", "claude-code", event], &p).1
    }

    fn system(&self, subtype: &str, extra: Value) {
        let mut v = json!({ "type": "system", "subtype": subtype, "session_id": self.session_id,
                            "uuid": format!("fake-{}", crate::util::now_ms()) });
        if let (Value::Object(v), Value::Object(extra)) = (&mut v, extra) {
            v.extend(extra);
        }
        self.send(v);
    }

    fn assistant(&self, content: Value) {
        self.send(json!({ "type": "assistant", "session_id": self.session_id, "parent_tool_use_id": null,
                          "message": { "model": self.model, "role": "assistant", "type": "message",
                                       "content": content } }));
    }

    fn tool_result(&self, call: &str, content: &str, error: bool) {
        self.send(json!({ "type": "user", "session_id": self.session_id, "parent_tool_use_id": null,
                          "message": { "role": "user", "content": [{ "type": "tool_result", "tool_use_id": call,
                                                                     "content": content, "is_error": error }] } }));
    }

    fn result(&self, ended: &Ended, reply: &str) {
        let (subtype, stop) = match ended {
            Ended::Done => ("success", "end_turn"),
            Ended::Interrupted => ("error_during_execution", "tool_use"),
        };
        self.send(json!({ "type": "result", "subtype": subtype, "is_error": *ended != Ended::Done,
                          "duration_ms": 1, "num_turns": 1, "result": reply, "stop_reason": stop,
                          "session_id": self.session_id, "total_cost_usd": 0 }));
    }

    fn status(&self) {
        self.system("status", json!({ "status": null, "permissionMode": self.mode }));
    }

    /// Answers a control request that is not a permission answer: true if it was an interrupt.
    fn control(&mut self, v: &Value) -> bool {
        let id = v["request_id"].clone();
        match v["request"]["subtype"].as_str() {
            Some("interrupt") => {
                self.send(json!({ "type": "control_response", "response": { "subtype": "success",
                    "request_id": id, "response": { "still_queued": [] } } }));
                true
            }
            Some("set_permission_mode") => {
                self.mode = v["request"]["mode"].as_str().unwrap_or("default").to_string();
                self.send(json!({ "type": "control_response", "response": { "subtype": "success",
                    "request_id": id, "response": { "mode": self.mode } } }));
                self.status();
                false
            }
            _ => {
                self.send(json!({ "type": "control_response", "response": { "subtype": "error",
                    "request_id": id, "error": "unsupported" } }));
                false
            }
        }
    }

    /// Reads what came in, waiting at most `wait`: control requests are answered here; user messages wait for the next
    /// turn. Returns an interrupt (if `live`, else it is ignored) or the answer to `request`.
    fn pump(&mut self, wait: Duration, live: bool, request: Option<&str>) -> Option<Value> {
        let deadline = std::time::Instant::now() + wait;
        loop {
            let left = deadline.saturating_duration_since(std::time::Instant::now());
            let got = if self.eof { None } else { self.rx.recv_timeout(left).ok() };
            match got {
                Some(In::Eof) => self.eof = true,
                Some(In::Line(v)) => {
                    self.note("in", &v);
                    if let Some(r) = self.take_in(&v, live, request) {
                        return Some(r);
                    }
                }
                None if self.eof && request.is_some() => return Some(json!("closed")),
                None if self.eof => {
                    std::thread::sleep(left);
                    return None;
                }
                None => return None,
            }
            if std::time::Instant::now() >= deadline {
                return None;
            }
        }
    }

    /// One line read: a user message waits for the next turn, a control request is answered. An interrupt (if `live`)
    /// or the answer to `request` is returned.
    fn take_in(&mut self, v: &Value, live: bool, request: Option<&str>) -> Option<Value> {
        match v["type"].as_str() {
            Some("user") => {
                if let Some(t) = message_text(v) {
                    self.queued.push_back(t);
                }
                None
            }
            Some("control_request") => (self.control(v) && live).then(|| json!("interrupt")),
            Some("control_response") if request.is_some() && v["response"]["request_id"].as_str() == request => {
                Some(v["response"]["response"].clone())
            }
            _ => None,
        }
    }

    /// A permission request: the answer, `interrupt` or `closed`.
    fn ask(&mut self, call: &str, tool: &str, input: &Value) -> Value {
        self.asks += 1;
        // A random UUID, as Claude Code's request ids are.
        let mut r = [0u8; 16];
        let _ = getrandom::fill(&mut r);
        let hex: String = r.iter().map(|b| format!("{b:02x}")).collect();
        let request = format!("{}-{}-{}-{}-{}", &hex[..8], &hex[8..12], &hex[12..16], &hex[16..20], &hex[20..]);
        let mut req = json!({ "subtype": "can_use_tool", "tool_name": tool, "display_name": tool, "input": input,
                              "tool_use_id": call, "permission_suggestions": [] });
        if tool != "Bash" {
            req["requires_user_interaction"] = json!(true);
        }
        self.send(json!({ "type": "control_request", "request_id": request, "request": req }));
        loop {
            if let Some(a) = self.pump(Duration::from_secs(3600), true, Some(&request)) {
                if a == json!("interrupt") {
                    self.send(json!({ "type": "control_cancel_request", "request_id": request }));
                }
                return a;
            }
        }
    }

    /// One tool call: the gate hook, a permission request where the mode asks, then the call. `None`: interrupted.
    fn call(&mut self, tool: &str, input: Value) -> Option<()> {
        self.calls += 1;
        let call = format!("toolu_fake_{}_{:04}", std::process::id(), self.calls);
        self.assistant(json!([{ "type": "tool_use", "id": call, "name": tool, "input": input }]));
        let pre = json!({ "session_id": self.session_id, "cwd": self.cwd, "permission_mode": self.mode,
                          "hook_event_name": "PreToolUse", "tool_name": tool, "tool_input": input,
                          "tool_use_id": call });
        let (_, out) =
            run_huddle(&self.exe, &self.session_id, &["gate-hook", "claude-code", "--budget", &gate_budget()], &pre);
        let gate: Value = serde_json::from_str(&out).unwrap_or_default();
        if gate["hookSpecificOutput"]["permissionDecision"] == "deny" {
            let why = gate["hookSpecificOutput"]["permissionDecisionReason"].as_str().unwrap_or("denied by a hook");
            self.tool_result(&call, why, true);
            return Some(());
        }
        let asks = match tool {
            "Bash" => self.mode != "auto",
            _ => true,
        };
        let mut input = input;
        if asks {
            let a = self.ask(&call, tool, &input);
            if a == json!("interrupt") {
                return None;
            }
            if a == json!("closed") {
                self.tool_result(&call, "Tool permission request failed: AbortError: Stream closed", true);
                return Some(());
            }
            if a["behavior"] != "allow" {
                let m = a["message"].as_str().unwrap_or("denied");
                self.tool_result(&call, &format!("Permission denied: {m}"), true);
                return Some(());
            }
            if let Some(u) = a.get("updatedInput").filter(|u| u.is_object()) {
                input = u.clone();
            }
        }
        let output = match tool {
            "Bash" => self.shell(input["command"].as_str().unwrap_or_default())?,
            "AskUserQuestion" => format!("User answered: {}", input["answers"]),
            "ExitPlanMode" => {
                if self.mode == "plan" {
                    self.mode = "default".into();
                    self.status();
                }
                "User approved the plan".into()
            }
            _ => "ok".into(),
        };
        self.tool_result(&call, &output, false);
        self.hook(
            "post-tool-use",
            "PostToolUse",
            json!({ "tool_name": tool, "tool_input": input, "tool_use_id": call, "tool_response": output }),
        );
        Some(())
    }

    /// Runs a command in the folder until it ends or an interrupt comes: its output, or `None` if interrupted.
    fn shell(&mut self, command: &str) -> Option<String> {
        use std::os::unix::process::CommandExt as _;
        let child = Command::new("sh")
            .args(["-c", command])
            .current_dir(&self.cwd)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .process_group(0)
            .spawn();
        let Ok(mut child) = child else { return Some("could not run".into()) };
        loop {
            if let Ok(Some(_)) = child.try_wait() {
                let out = child.wait_with_output().ok()?;
                let mut s = String::from_utf8_lossy(&out.stdout).into_owned();
                s.push_str(&String::from_utf8_lossy(&out.stderr));
                return Some(s.trim_end().to_string());
            }
            if self.pump(Duration::from_millis(50), true, None).is_some() {
                // The whole group, as Claude Code stops a command and what it started.
                unsafe { libc::kill(-(child.id() as i32), libc::SIGKILL) };
                let _ = child.wait();
                return None;
            }
        }
    }

    /// Sleeps `ms`, or less if an interrupt comes: false if one did.
    fn sleep(&mut self, ms: u64) -> bool {
        let end = std::time::Instant::now() + Duration::from_millis(ms);
        while std::time::Instant::now() < end {
            let left = end.saturating_duration_since(std::time::Instant::now()).min(Duration::from_millis(50));
            if self.pump(left, true, None).is_some() {
                return false;
            }
        }
        true
    }

    /// `HOLD: NAME`: the turn waits until the test lets it go, by making the file NAME in `HUDDLE_FAKE_HOLD_DIR` (or the
    /// session's folder), and not for a time that a loaded machine may not keep. An interrupt stops it, as in `SLEEP`;
    /// after ten minutes it goes on by itself.
    fn hold(&mut self, name: &str) -> bool {
        let dir =
            crate::paths::env_var("FAKE_HOLD_DIR").map(PathBuf::from).unwrap_or_else(|_| PathBuf::from(&self.cwd));
        let file = dir.join(name.replace(['/', '\\'], "_"));
        let end = std::time::Instant::now() + Duration::from_secs(600);
        while std::time::Instant::now() < end && !file.exists() {
            if self.pump(Duration::from_millis(50), true, None).is_some() {
                return false;
            }
        }
        true
    }

    /// One turn, from its `init` to its `result`.
    fn turn(&mut self, text: &str) {
        // An interrupt read before the turn's `init` does nothing.
        let _ = self.pump(self.step, false, None);
        self.system(
            "init",
            json!({ "cwd": self.cwd, "model": self.model, "permissionMode": self.mode,
                    "tools": ["Bash", "AskUserQuestion", "ExitPlanMode"], "claude_code_version": "fake",
                    "apiKeySource": "none", "output_style": "default" }),
        );
        self.hook("user-prompt-submit", "UserPromptSubmit", json!({ "prompt": text }));
        self.append_transcript("user", text);
        let mut ended = Ended::Done;
        for line in text.lines() {
            if !self.sleep(self.step.as_millis() as u64) {
                ended = Ended::Interrupted;
                break;
            }
            let ok = if let Some(c) = line.strip_prefix("RUN: ") {
                self.call("Bash", json!({ "command": c, "description": "fake" }))
            } else if let Some(q) = line.strip_prefix("ASK: ") {
                let mut parts = q.split('|');
                let question = parts.next().unwrap_or_default();
                let options: Vec<Value> = parts.map(|o| json!({ "label": o, "description": "" })).collect();
                self.call(
                    "AskUserQuestion",
                    json!({ "questions": [{ "question": question, "header": "Q", "options": options,
                                            "multiSelect": false }] }),
                )
            } else if let Some(e) = line.strip_prefix("EDIT: ") {
                // `EDIT: src/lib.rs 20`: a change of that many new lines to that file, asked for as Claude Code asks
                let (path, n) = e.trim().split_once(' ').unwrap_or((e.trim(), "3"));
                let new: Vec<String> =
                    (1..=n.trim().parse::<usize>().unwrap_or(3)).map(|i| format!("pub fn f{i}() {{}}")).collect();
                let file = Path::new(&self.cwd).join(path).display().to_string();
                self.call(
                    "Edit",
                    json!({ "file_path": file, "old_string": "pub fn a() {}", "new_string": new.join("\n") }),
                )
            } else if let Some(e) = line.strip_prefix("INSERT: ") {
                // `INSERT: src/lib.rs 20`: that many new lines between two it keeps, as an edit that adds a test
                // between others does (the kept lines are in both old_string and new_string)
                let (path, n) = e.trim().split_once(' ').unwrap_or((e.trim(), "3"));
                let new: Vec<String> =
                    (1..=n.trim().parse::<usize>().unwrap_or(3)).map(|i| format!("pub fn f{i}() {{}}")).collect();
                let file = Path::new(&self.cwd).join(path).display().to_string();
                self.call(
                    "Edit",
                    json!({ "file_path": file, "old_string": "pub fn a() {}\n\npub fn z() {}",
                            "new_string": format!("pub fn a() {{}}\n\n{}\n\npub fn z() {{}}", new.join("\n")) }),
                )
            } else if let Some(p) = line.strip_prefix("PLAN: ") {
                self.call("ExitPlanMode", json!({ "plan": p }))
            } else if let Some(m) = line.strip_prefix("MODE: ") {
                self.mode = m.trim().to_string();
                self.status();
                Some(())
            } else if let Some(ms) = line.strip_prefix("SLEEP: ") {
                self.sleep(ms.trim().parse().unwrap_or(0)).then_some(())
            } else if let Some(name) = line.strip_prefix("HOLD: ") {
                self.hold(name.trim()).then_some(())
            } else if let Some(rest) = line.strip_prefix("SELF: ") {
                let (ms, t) = rest.split_once(' ').unwrap_or((rest, "carry on"));
                let at = std::time::Instant::now() + Duration::from_millis(ms.parse().unwrap_or(1000));
                self.selfs.push((at, t.to_string()));
                Some(())
            } else if let Some(code) = line.strip_prefix("EXIT: ") {
                std::process::exit(code.trim().parse().unwrap_or(1));
            } else {
                Some(())
            };
            if ok.is_none() {
                ended = Ended::Interrupted;
                break;
            }
        }
        let mut reply = format!("fake reply to: {}", replied_to(text));
        // `WRITE: words`: the reply is those words, written one at a time first (`--include-partial-messages`). A `\n`
        // in them is a new line (an answer with a block of code).
        if ended == Ended::Done
            && let Some(w) = text.lines().find_map(|l| l.strip_prefix("WRITE: "))
        {
            let w = &w.replace("\\n", "\n");
            reply = w.to_string();
            for (i, word) in w.split_inclusive(' ').enumerate() {
                if i > 0 && !self.sleep(40) {
                    break;
                }
                self.send(json!({ "type": "stream_event", "session_id": self.session_id, "parent_tool_use_id": null,
                                  "event": { "type": "content_block_delta", "index": 0,
                                             "delta": { "type": "text_delta", "text": word } } }));
            }
        }
        if ended == Ended::Done {
            self.assistant(json!([{ "type": "text", "text": reply }]));
            self.hook("stop", "Stop", json!({ "last_assistant_message": reply, "stop_hook_active": false }));
            self.append_transcript("assistant", &reply);
        } else {
            self.send(json!({ "type": "user", "session_id": self.session_id, "parent_tool_use_id": null,
                              "message": { "role": "user", "content": [{ "type": "text",
                                           "text": "[Request interrupted by user for tool use]" }] } }));
            self.append_transcript("assistant", "[interrupted]");
        }
        self.result(&ended, if ended == Ended::Done { &reply } else { "" });
    }

    fn append_transcript(&self, kind: &str, text: &str) {
        let Some(path) = &self.transcript else { return };
        let row = if kind == "user" {
            json!({ "type": "user", "sessionId": self.session_id, "cwd": self.cwd, "permissionMode": self.mode,
                    "message": { "role": "user", "content": text } })
        } else {
            json!({ "type": "assistant", "sessionId": self.session_id, "cwd": self.cwd,
                    "message": { "role": "assistant", "model": self.model,
                                 "content": [{ "type": "text", "text": text }] } })
        };
        if let Ok(mut f) = std::fs::OpenOptions::new().append(true).open(path) {
            let _ = writeln!(f, "{row}");
        }
    }
}

/// Runs `huddle <args>` with `payload` on stdin, as Claude Code runs a hook: its exit code and stdout.
/// The gate hook's budget as Claude Code runs it: the one in the hook entry `huddle setup` wrote into its settings (the
/// longest wait of the projects' rules and 20 s), else 30 s.
fn gate_budget() -> String {
    let path = crate::paths::claude_dir().join("settings.json");
    let v: Value = std::fs::read(path).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    v["hooks"]["PreToolUse"]
        .as_array()
        .into_iter()
        .flatten()
        .flat_map(|g| g["hooks"].as_array().into_iter().flatten())
        .filter_map(|h| h["command"].as_str())
        .filter(|c| c.contains("gate-hook claude-code"))
        .find_map(|c| {
            c.split("--budget").nth(1)?.split_whitespace().next()?.trim_matches(['"', '\'']).parse::<u64>().ok()
        })
        .unwrap_or(30)
        .to_string()
}

fn run_huddle(exe: &Path, session_id: &str, args: &[&str], payload: &Value) -> (i32, String) {
    let child = Command::new(exe)
        .args(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .env("CLAUDECODE", "1")
        .env("CLAUDE_CODE_SESSION_ID", session_id)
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

/// A user message's text: a string, or the text blocks of a content array.
fn message_text(v: &Value) -> Option<String> {
    let c = &v["message"]["content"];
    if let Some(s) = c.as_str() {
        return Some(s.to_string());
    }
    let parts: Vec<&str> = c.as_array()?.iter().filter_map(|b| b["text"].as_str()).collect();
    (!parts.is_empty()).then(|| parts.join("\n"))
}

/// Runs until its input closes and its last turn is done.
pub fn run_stream(args: &[String]) {
    let arg = |name: &str| args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).cloned();
    // A session resumed, or a new one started with its id.
    let new = arg("--resume").is_none();
    let Some(session_id) = arg("--resume").or_else(|| arg("--session-id")) else {
        eprintln!("fake-claude-stream: --resume ID or --session-id ID is needed");
        std::process::exit(2);
    };
    let cwd = std::env::current_dir().map(|d| d.display().to_string()).unwrap_or_else(|_| "/".into());
    let pid = std::process::id();
    let config = crate::paths::claude_dir();
    let registry = config.join("sessions");
    let _ = std::fs::create_dir_all(&registry);
    let entry = registry.join(format!("{pid}.json"));
    let record = json!({ "pid": pid, "sessionId": session_id, "cwd": cwd, "procStart": crate::claude::proc_start(pid),
                         "kind": "sdk", "entrypoint": "sdk-cli", "status": "idle",
                         "startedAt": crate::util::now_ms() });
    let _ = std::fs::write(&entry, record.to_string());
    let log = crate::paths::env_var("FAKE_STREAM_LOG")
        .ok()
        .and_then(|p| std::fs::OpenOptions::new().create(true).append(true).open(p).ok())
        .map(std::sync::Mutex::new);
    let step = crate::paths::env_var("FAKE_STREAM_STEP_MS").ok().and_then(|s| s.parse().ok()).unwrap_or(150);
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        for line in std::io::stdin().lock().lines().map_while(Result::ok) {
            if let Ok(v) = serde_json::from_str::<Value>(&line)
                && tx.send(In::Line(v)).is_err()
            {
                return;
            }
        }
        let _ = tx.send(In::Eof);
    });
    let mut s = Stream {
        exe: crate::util::current_exe().unwrap_or_else(|_| PathBuf::from("huddle")),
        // A new session writes its transcript where Claude Code does (projects/<folder, its signs as dashes>), so
        // that Huddle can resume it, as it resumes a real one.
        transcript: crate::claude::transcript_in(&config, &session_id).or_else(|| {
            let dir = config.join("projects").join(cwd.replace(|c: char| !c.is_ascii_alphanumeric(), "-"));
            let file = dir.join(format!("{session_id}.jsonl"));
            (new && std::fs::create_dir_all(&dir).is_ok() && std::fs::write(&file, "").is_ok()).then_some(file)
        }),
        session_id,
        cwd,
        mode: arg("--permission-mode").unwrap_or_else(|| "default".into()),
        model: arg("--model").unwrap_or_else(|| "fake-model".into()),
        out: std::sync::Mutex::new(std::io::stdout()),
        log,
        rx,
        queued: Default::default(),
        eof: false,
        step: Duration::from_millis(step),
        calls: 0,
        asks: 0,
        selfs: Vec::new(),
    };
    let present: Vec<&str> =
        crate::live::DROPPED_VARS.iter().copied().filter(|v| std::env::var_os(v).is_some()).collect();
    s.note("args", &json!({ "args": args, "cwd": s.cwd, "dropped_vars_present": present }));
    let source = if new { "startup" } else { "resume" };
    let hook_name = format!("SessionStart:{source}");
    s.system("hook_started", json!({ "hook_name": hook_name, "hook_event": "SessionStart" }));
    // (`HUDDLE_FAKE_LATE_HOOK`: its first hook comes with its first prompt, as when a slow one is cut off)
    if crate::paths::env_var("FAKE_LATE_HOOK").is_err() {
        s.hook("session-start", "SessionStart", json!({ "source": source }));
    }
    s.system(
        "hook_response",
        json!({ "hook_name": hook_name, "hook_event": "SessionStart",
                                       "exit_code": 0, "outcome": "success" }),
    );
    loop {
        if let Some(text) = s.queued.pop_front() {
            s.turn(&text);
            continue;
        }
        let now = std::time::Instant::now();
        if let Some(i) = s.selfs.iter().position(|(at, _)| *at <= now) {
            let (_, text) = s.selfs.remove(i);
            s.system("task_notification", json!({ "task_id": "fake-task", "status": "completed" }));
            s.turn(&format!("<task-notification>{text}</task-notification>"));
            continue;
        }
        if s.eof && s.selfs.is_empty() {
            break;
        }
        if s.eof {
            std::thread::sleep(Duration::from_millis(50));
            continue;
        }
        let _ = s.pump(Duration::from_millis(50), false, None);
    }
    // (`HUDDLE_FAKE_SLOW_END`: this many ms to close, as one with work of its own to put away)
    if let Some(ms) = crate::paths::env_var("FAKE_SLOW_END").ok().and_then(|v| v.parse().ok()) {
        std::thread::sleep(Duration::from_millis(ms));
    }
    s.hook("session-end", "SessionEnd", json!({ "reason": "other" }));
    s.note("ended", &json!(null));
    let _ = std::fs::remove_file(&entry);
}

/// What the fake answers about: the first 60 characters of the turn's text, or of a teammate's message in it (a
/// `<huddle-message>` frame, whose sender's address is for the agent, not for the page that shows the answer), or of a
/// driver's prompt (a `<huddle-drive>` frame: a real Claude Code answers the driver's words, not the frame round them).
fn replied_to(text: &str) -> String {
    let t = match text.strip_prefix("<huddle-message ").and_then(|r| r.split_once(">\n")) {
        Some((_, body)) => body,
        None => match text.strip_prefix("<huddle-drive ").and_then(|r| r.split_once(">\n")) {
            Some((_, body)) => body.split("\n</huddle-drive>").next().unwrap_or(body),
            None => text,
        },
    };
    t.chars().take(60).collect()
}
