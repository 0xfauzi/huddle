//! The Codex engine of a live session: a client of the host's own Codex terminal session, through the app-server
//! control socket the terminal's managed daemon listens on (WebSocket over a Unix socket, JSON-RPC in text frames). The
//! host keeps typing in their terminal; Huddle resumes the thread as one more client, puts a released guest turn in
//! with `turn/start`, sees every turn and approval request of the thread, and answers a request only when the host
//! answered it on their page. DESIGN.md ("Live sessions", "Starting", "Codex") says why each step, and what was
//! measured with Codex 0.179.0.
//!
//! What is here: `Tracker`, which turns the app-server's messages into `Out` for `daemon::live` (pure, tested with the
//! message shapes recorded from Codex 0.179.0), the facts read at attach, and the connection.

// The connection is Unix-only: on Windows the tracker is built and tested but never fed.
#![cfg_attr(not(unix), allow(dead_code))]

use super::live_claude::Out;
use crate::live::Answer;
use crate::locks::Mutex;
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, HashMap, HashSet, VecDeque},
    path::{Path, PathBuf},
    sync::Arc,
    time::Duration,
};
use tokio::sync::{mpsc, oneshot};

/// Where a `CODEX_HOME`'s terminal daemon listens (measured: a symbolic link to a socket under
/// `/tmp/codex-daemon-<uid>/`).
pub(super) const SOCKET: &str = "app-server-control/app-server-control.sock";
/// Bounds. These are policy choices, not measurements.
/// One message from the app-server, at most (a resumed thread's history comes in one).
#[cfg(unix)]
const MAX_MESSAGE: usize = 64 << 20;
/// How long a call waits for its answer.
const CALL_WAIT: Duration = Duration::from_secs(15);
/// How long a connection may take.
#[cfg(unix)]
const CONNECT_WAIT: Duration = Duration::from_secs(5);
/// How long `close` waits for a stop that is still being made.
const STOP_WAIT: Duration = Duration::from_secs(5);
/// How long after `terminate` the commands are listed again to see that they are gone.
const TERMINATE_SETTLE: Duration = Duration::from_millis(500);
/// Turns Huddle started that are remembered, and messages held while a turn's starter is not known yet.
const MAX_OURS: usize = 64;
const MAX_DEFERRED: usize = 10_000;

/// The socket of the Codex home `home`.
pub(super) fn socket_of(home: &Path) -> PathBuf {
    home.join(SOCKET)
}

/// Whether Huddle's approval-gate hook runs for the thread, as `hooks/list` says.
#[derive(Debug, Clone, PartialEq)]
pub(super) enum Gate {
    /// The entry is there and `trusted` or `managed`.
    Trusted,
    /// The entry is there, with this trust status (`untrusted`, `modified`), or turned off.
    Untrusted(String),
    /// No entry of Huddle's gate in the thread's hooks.
    Missing,
}

impl Gate {
    /// Why a guest may not drive while a gate policy covers the session, if they may not.
    pub(super) fn fault(&self) -> Option<String> {
        match self {
            Gate::Trusted => None,
            Gate::Untrusted(s) => Some(format!(
                "Codex has not trusted Huddle's gate hook for this session ({s}), so the approval gate would not run \
                 in a guest's turn: trust it in Codex, then pass again"
            )),
            Gate::Missing => Some(
                "Codex runs no Huddle gate hook for this session, so the approval gate would not run in a guest's \
                 turn: run `huddle setup` and trust the hook in Codex, then pass again"
                    .into(),
            ),
        }
    }
}

/// What the app-server said about the thread when Huddle attached.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct Facts {
    /// The app-server's user agent (`codex-tui/0.179.0 ...` in the measured run).
    pub version: String,
    pub cwd: String,
    pub model: Option<String>,
    /// `approvalPolicy`: `untrusted`, `on-request`, `never`, or `granular` (its settings in `granular`).
    pub policy: String,
    pub granular: Option<Value>,
    /// `sandbox.type`: `readOnly`, `workspaceWrite`, `externalSandbox`, `dangerFullAccess`.
    pub sandbox: String,
    /// `approvalsReviewer`: `user`, `auto_review` (or its old name `guardian_subagent`).
    pub reviewer: String,
    /// The turn running now (typed in the terminal before Huddle attached), with its prompt if the history has it.
    pub running: Option<(String, String)>,
    pub gate: Gate,
}

/// How much an approval policy lets run without asking, tightest first. A policy not listed counts as loosest.
fn policy_rank(policy: &str, granular: Option<&Value>) -> u8 {
    match policy {
        "untrusted" => 0,
        "on-request" => 1,
        // Granular settings that still ask for sandbox escapes and rules rank with on-request; anything less asks less.
        "granular" => match granular {
            Some(g) if g["sandbox_approval"] == true && g["rules"] == true => 1,
            _ => 2,
        },
        "never" => 3,
        _ => 4,
    }
}

fn sandbox_rank(sandbox: &str) -> u8 {
    match sandbox {
        "readOnly" => 0,
        "workspaceWrite" => 1,
        "externalSandbox" => 2,
        "dangerFullAccess" => 3,
        _ => 4,
    }
}

impl Facts {
    /// The mode as views show it: the approval policy and the sandbox.
    pub(super) fn mode(&self) -> String {
        format!("{}, {}", self.policy, self.sandbox)
    }

    /// Why a live session may not start with these settings, if it may not (R6): a policy that never asks, or granular
    /// settings that do not ask for sandbox escapes and rules, would run whatever a guest's prompt asks with nothing for
    /// the host to answer.
    pub(super) fn refusal(&self) -> Option<String> {
        (policy_rank(&self.policy, self.granular.as_ref()) >= 2).then(|| {
            format!(
                "Huddle does not run a shared session whose approval policy never asks ({}): nothing would wait for you \
                 before a guest's prompt ran. Change it in Codex (/permissions), then go live again.",
                self.policy
            )
        })
    }

    /// What the start window must name, for the host to confirm it explicitly.
    pub(super) fn warnings(&self) -> Vec<String> {
        let mut w = Vec::new();
        if sandbox_rank(&self.sandbox) >= 3 {
            w.push(format!(
                "This session runs without Codex's sandbox ({}): a command Codex runs can reach Codex's own socket, \
                 and through it start turns or answer its own requests, as Huddle does. Confirm only if you want that.",
                self.sandbox
            ));
        }
        if self.reviewer != "user" {
            w.push(format!(
                "Codex's approvals reviewer is {}, not you: Codex's review, not you, decides some of its requests, also \
                 in a guest's turn. Confirm only if you want that.",
                self.reviewer
            ));
        }
        w
    }

    /// Why `now` lets more run without asking than `self` (what the host confirmed), if it does.
    pub(super) fn looser(&self, now: &Facts) -> Option<String> {
        if policy_rank(&now.policy, now.granular.as_ref()) > policy_rank(&self.policy, self.granular.as_ref()) {
            return Some(format!("the approval policy is now {}, not {}", now.policy, self.policy));
        }
        if sandbox_rank(&now.sandbox) > sandbox_rank(&self.sandbox) {
            return Some(format!("the sandbox is now {}, not {}", now.sandbox, self.sandbox));
        }
        if now.reviewer != self.reviewer && now.reviewer != "user" {
            return Some(format!("the approvals reviewer is now {}, not {}", now.reviewer, self.reviewer));
        }
        None
    }
}

/// Reads the facts from the answers to `initialize`, `thread/loaded/list`, `hooks/list` and `thread/resume`, or says
/// why they are not what was measured.
pub(super) fn facts_of(
    thread: &str,
    init: &Value,
    loaded: &Value,
    hooks: &Value,
    resume: &Value,
) -> Result<Facts, Fault> {
    let differs = |what: &str| Fault::Protocol(format!("{what} is not what Codex 0.179.0 answered"));
    let version = init["userAgent"].as_str().ok_or_else(|| differs("initialize's answer"))?.to_string();
    let ids = loaded["data"].as_array().ok_or_else(|| differs("thread/loaded/list's answer"))?;
    if !ids.iter().any(|i| i.as_str() == Some(thread)) {
        return Err(Fault::NotLoaded);
    }
    let gate = gate_of(hooks).ok_or_else(|| differs("hooks/list's answer"))?;
    let policy_v = &resume["approvalPolicy"];
    let (policy, granular) = match policy_v {
        Value::String(s) => (s.clone(), None),
        Value::Object(o) if o.contains_key("granular") => ("granular".to_string(), Some(o["granular"].clone())),
        _ => return Err(differs("thread/resume's approvalPolicy")),
    };
    let sandbox = resume["sandbox"]["type"].as_str().ok_or_else(|| differs("thread/resume's sandbox"))?.to_string();
    let reviewer = resume["approvalsReviewer"].as_str().unwrap_or("user").to_string();
    let cwd = resume["cwd"]
        .as_str()
        .or_else(|| resume["thread"]["cwd"].as_str())
        .ok_or_else(|| differs("thread/resume's cwd"))?
        .to_string();
    let th = &resume["thread"];
    if th["id"].as_str() != Some(thread) {
        return Err(differs("thread/resume's thread"));
    }
    let running = (th["status"]["type"] == "active")
        .then(|| {
            th["turns"].as_array().and_then(|turns| {
                turns.iter().rev().find(|t| t["status"] == "inProgress").map(|t| {
                    let text = t["items"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .find(|i| i["type"] == "userMessage")
                        .map(user_text)
                        .unwrap_or_default();
                    (t["id"].as_str().unwrap_or_default().to_string(), text)
                })
            })
        })
        .flatten();
    Ok(Facts {
        version,
        cwd,
        model: resume["model"].as_str().map(str::to_string),
        policy,
        granular,
        sandbox,
        reviewer,
        running,
        gate,
    })
}

/// Huddle's gate entry in a `hooks/list` answer: a `preToolUse` hook whose command runs `gate-hook codex`.
pub(super) fn gate_of(hooks: &Value) -> Option<Gate> {
    let mut found = None;
    for entry in hooks["data"].as_array()? {
        for h in entry["hooks"].as_array().into_iter().flatten() {
            let ours =
                h["eventName"] == "preToolUse" && h["command"].as_str().is_some_and(|c| c.contains("gate-hook codex"));
            if !ours {
                continue;
            }
            let status = h["trustStatus"].as_str().unwrap_or("unknown");
            let g = if h["enabled"] == false {
                Gate::Untrusted("turned off".into())
            } else if matches!(status, "trusted" | "managed") {
                Gate::Trusted
            } else {
                Gate::Untrusted(status.to_string())
            };
            // Any one entry that would not run counts.
            if found.is_none() || g != Gate::Trusted {
                found = Some(g);
            }
        }
    }
    Some(found.unwrap_or(Gate::Missing))
}

/// The text of a `userMessage` item.
fn user_text(item: &Value) -> String {
    item["content"].as_array().into_iter().flatten().filter_map(|c| c["text"].as_str()).collect::<Vec<_>>().join("\n")
}

/// Why Codex cannot go live; each is said with forward mode as the way on.
#[derive(Debug, Clone, PartialEq)]
pub(super) enum Fault {
    /// No control socket: the terminal runs without its app-server daemon.
    NoSocket(PathBuf),
    /// The socket is there but nothing answers on it.
    Connect(String),
    /// The thread is not loaded in that app-server.
    NotLoaded,
    /// Another process owns the thread (`already has an active writer`).
    Owner(String),
    /// The app-server answered in a way that was not measured.
    Protocol(String),
    /// Anything else the app-server refused.
    Refused(String),
}

impl std::fmt::Display for Fault {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Fault::NoSocket(p) => write!(
                f,
                "this Codex runs without its app-server daemon (no socket at {}), so Huddle cannot join it live",
                p.display()
            ),
            Fault::Connect(e) => write!(f, "Codex's app-server socket did not answer ({e})"),
            Fault::NotLoaded => {
                write!(
                    f,
                    "Codex's app-server does not have this session open: is it still open in your Codex terminal?"
                )
            }
            Fault::Owner(e) => write!(f, "another Codex process owns this session ({e})"),
            Fault::Protocol(e) => {
                write!(f, "Codex's app-server speaks differently from what Huddle was built for: {e}")
            }
            Fault::Refused(e) => write!(f, "Codex's app-server refused: {e}"),
        }
    }
}

/// A JSON-RPC error's message.
#[cfg(unix)]
fn rpc_error(v: &Value) -> String {
    v["message"].as_str().map(str::to_string).unwrap_or_else(|| v.to_string())
}

/// A waiting approval request.
#[derive(Debug, Clone)]
struct Req {
    /// The JSON-RPC id the app-server gave it, on this connection.
    id: Value,
    turn: String,
    /// Huddle may answer it from the host's page (a command or a change); else only the terminal can.
    answerable: bool,
}

/// What the app-server says, turned into `Out` for the daemon. One per connection; fed every message in order.
#[derive(Debug, Default)]
pub(super) struct Tracker {
    thread: String,
    /// The turn running now.
    turn: Option<String>,
    /// Turns Huddle started (by `turn/start`'s answer), newest last.
    ours: VecDeque<String>,
    /// A `turn/start` was sent and its answer has not come.
    starting: bool,
    /// Messages held while a turn whose starter is not known yet runs (its `turn/started` came before the answer).
    deferred: Option<Vec<Value>>,
    /// A turn not Huddle's whose prompt has not come yet: it is reported with its `userMessage`.
    unreported: Option<String>,
    /// Waiting requests, by Huddle's key.
    requests: BTreeMap<String, Req>,
    next: u64,
    /// File-change items seen, by item id: their changes, for a request about them.
    changes: HashMap<String, Value>,
    /// Commands each turn started, by turn: their item ids, to stop only those.
    commands: HashMap<String, HashSet<String>>,
    /// Turns Huddle is stopping (so their end is not reported as the terminal's interrupt).
    stopping: HashSet<String>,
    /// A turn the terminal interrupted, with the commands it started: whether they still run is looked at once.
    left: Option<(String, HashSet<String>)>,
    /// The turn Codex said it is trying again for (an `error` it will retry: the network is gone), said once a turn.
    retrying: Option<String>,
}

impl Tracker {
    pub(super) fn new(thread: &str) -> Tracker {
        Tracker { thread: thread.to_string(), ..Default::default() }
    }

    /// A turn that was running when Huddle attached: the terminal's.
    pub(super) fn running_at_attach(&mut self, turn: &str, text: &str) -> Vec<Out> {
        self.turn = Some(turn.to_string());
        vec![Out::Started { ours: false, text: text.to_string() }]
    }

    /// A `turn/start` goes out.
    pub(super) fn start_sent(&mut self) {
        self.starting = true;
    }

    /// The answer to `turn/start`: the turn's id, or why it was refused. Messages held meanwhile are read now.
    pub(super) fn start_answered(&mut self, r: Result<String, String>) -> Vec<Out> {
        self.starting = false;
        let mut out = Vec::new();
        match r {
            Ok(id) => {
                self.ours.push_back(id);
                while self.ours.len() > MAX_OURS {
                    self.ours.pop_front();
                }
            }
            Err(why) => {
                out.push(Out::Note { kind: "refused".into(), text: format!("Codex did not take the turn: {why}") });
                out.push(Out::Result { failed: true, session_id: None, interrupted: false });
            }
        }
        if let Some(held) = self.deferred.take() {
            for m in held {
                out.extend(self.on(&m));
            }
        }
        out
    }

    /// Marks the running turn as being stopped by Huddle, and returns it with the commands it started; None if no turn
    /// is known yet (the daemon asks again when its `Out::Started` comes) or it is already being stopped.
    pub(super) fn stop(&mut self) -> Option<(String, HashSet<String>)> {
        let t = self.turn.clone()?;
        if !self.stopping.insert(t.clone()) {
            return None;
        }
        Some((t.clone(), self.commands.get(&t).cloned().unwrap_or_default()))
    }

    /// A turn the terminal interrupted whose commands may still run; taken once read.
    pub(super) fn take_left(&mut self) -> Option<(String, HashSet<String>)> {
        self.left.take()
    }

    /// The commands the turn `turn` started.
    pub(super) fn commands_of(&self, turn: &str) -> HashSet<String> {
        self.commands.get(turn).cloned().unwrap_or_default()
    }

    /// The answer to the waiting request `key`, as the JSON-RPC response to send. Only `accept` or `decline` is ever
    /// sent, never a decision for the whole session or one that changes a rule; a request only the terminal may answer
    /// is refused.
    pub(super) fn answer(&mut self, key: &str, answer: &Answer) -> Result<Value, String> {
        let r = self.requests.get(key).ok_or_else(|| "that request no longer waits".to_string())?;
        if !r.answerable {
            return Err("answer this one in your Codex terminal".into());
        }
        let decision = match answer {
            Answer::Allow { .. } => "accept",
            Answer::Deny { .. } => "decline",
        };
        let id = r.id.clone();
        self.requests.remove(key);
        Ok(json!({ "jsonrpc": "2.0", "id": id, "result": { "decision": decision } }))
    }

    /// Reads one message the app-server sent (not an answer to a call of Huddle's).
    pub(super) fn on(&mut self, m: &Value) -> Vec<Out> {
        let p = &m["params"];
        // Only this thread's.
        if p.get("threadId").is_some_and(|t| t.as_str() != Some(self.thread.as_str())) {
            return Vec::new();
        }
        if let Some(held) = self.deferred.as_mut() {
            if held.len() < MAX_DEFERRED {
                held.push(m.clone());
                return Vec::new();
            }
            // Too much while waiting for an answer that does not come: read on as the terminal's.
            let held = self.deferred.take().unwrap_or_default();
            self.starting = false;
            let mut out = Vec::new();
            for x in held {
                out.extend(self.on(&x));
            }
            out.extend(self.on(m));
            return out;
        }
        let method = m["method"].as_str().unwrap_or_default();
        if m.get("id").is_some_and(|i| !i.is_null()) {
            return self.request(method, m["id"].clone(), p);
        }
        let mut out = Vec::new();
        match method {
            "turn/started" => {
                let id = p["turn"]["id"].as_str().unwrap_or_default().to_string();
                if self.ours.contains(&id) {
                    self.turn = Some(id);
                    out.push(Out::Started { ours: true, text: String::new() });
                } else if self.starting {
                    // Its starter is not known until `turn/start` is answered.
                    self.deferred = Some(vec![m.clone()]);
                } else {
                    self.turn = Some(id.clone());
                    self.unreported = Some(id);
                }
            }
            "item/started" => {
                let item = &p["item"];
                let turn = p["turnId"].as_str().unwrap_or_default().to_string();
                if self.unreported.as_deref() == Some(turn.as_str()) {
                    self.unreported = None;
                    let text = if item["type"] == "userMessage" { user_text(item) } else { String::new() };
                    out.push(Out::Started { ours: false, text });
                }
                let id = item["id"].as_str().unwrap_or_default().to_string();
                match item["type"].as_str().unwrap_or_default() {
                    "commandExecution" => {
                        self.commands.entry(turn).or_default().insert(id.clone());
                        out.push(Out::ToolUse {
                            call: id,
                            name: "Bash".into(),
                            input: json!({ "command": item["command"].as_str().unwrap_or_default() }),
                        });
                    }
                    "fileChange" => {
                        self.changes.insert(id.clone(), item["changes"].clone());
                        out.push(Out::ToolUse {
                            call: id,
                            name: "apply_patch".into(),
                            input: json!({ "changes": item["changes"] }),
                        });
                    }
                    "userMessage" | "agentMessage" | "reasoning" | "plan" | "hookPrompt" | "contextCompaction" => {}
                    other => {
                        let name = item["tool"].as_str().map_or_else(|| other.to_string(), |t| format!("{other}:{t}"));
                        let mut input = item.clone();
                        if let Value::Object(o) = &mut input {
                            o.retain(|k, _| matches!(k.as_str(), "arguments" | "query" | "path" | "server" | "prompt"));
                        }
                        out.push(Out::ToolUse { call: id, name, input });
                    }
                }
            }
            // The agent's message as it is written (never its reasoning).
            "item/agentMessage/delta" => {
                if let Some(t) = p["delta"].as_str().filter(|t| !t.is_empty()) {
                    out.push(Out::Piece(t.to_string()));
                }
            }
            "item/completed" => {
                let item = &p["item"];
                let id = item["id"].as_str().unwrap_or_default().to_string();
                let status = item["status"].as_str().unwrap_or_default();
                match item["type"].as_str().unwrap_or_default() {
                    "agentMessage" => {
                        if let Some(t) = item["text"].as_str().filter(|t| !t.trim().is_empty()) {
                            out.push(Out::Text(t.to_string()));
                        }
                    }
                    "commandExecution" => {
                        let output =
                            item["aggregatedOutput"].as_str().map(str::to_string).unwrap_or_else(|| match status {
                                "declined" => "Not run: declined.".into(),
                                _ => String::new(),
                            });
                        let error = status != "completed" || item["exitCode"].as_i64().is_some_and(|c| c != 0);
                        out.push(Out::ToolDone { call: id, output, error });
                    }
                    "userMessage" | "reasoning" | "plan" | "hookPrompt" | "contextCompaction" => {}
                    _ => {
                        let error = matches!(status, "failed" | "declined") || item["success"] == false;
                        let output = match status {
                            "" => String::new(),
                            s => s.to_string(),
                        };
                        out.push(Out::ToolDone { call: id, output, error });
                    }
                }
            }
            "serverRequest/resolved" => {
                // Answered by another client of the thread (the host's terminal): Huddle's own answers are no longer
                // waiting here.
                let rid = &p["requestId"];
                let key = self.requests.iter().find(|(_, r)| &r.id == rid).map(|(k, _)| k.clone());
                if let Some(k) = key {
                    self.requests.remove(&k);
                    out.push(Out::Answered { request: k });
                }
            }
            "turn/completed" => {
                let id = p["turn"]["id"].as_str().unwrap_or_default().to_string();
                if self.turn.as_deref() == Some(id.as_str()) {
                    self.turn = None;
                    self.unreported = None;
                    self.requests.retain(|_, r| r.turn != id);
                    let status = p["turn"]["status"].as_str().unwrap_or_default();
                    let by_us = self.stopping.remove(&id);
                    if status == "interrupted" && !by_us {
                        self.left = self.commands.get(&id).filter(|c| !c.is_empty()).map(|c| (id.clone(), c.clone()));
                    }
                    // Why it failed, in Codex's words (no account, the model refused, the network): the views say it,
                    // so that a failed turn is not read as a finished one.
                    if status == "failed" {
                        // (Codex names the address it called: not needed to understand it, and not a link to follow.)
                        let why = p["turn"]["error"]["message"].as_str().unwrap_or("no reason given");
                        let why = why.split(", url:").next().unwrap_or(why);
                        out.push(Out::Note {
                            kind: "failed".into(),
                            text: format!("Codex could not finish the turn: {}", crate::util::one_line(why, 300)),
                        });
                    }
                    out.push(Out::Result {
                        failed: status == "failed",
                        session_id: None,
                        interrupted: status == "interrupted" && !by_us,
                    });
                }
                self.commands.remove(&id);
            }
            // Codex lost its connection to the model and tries again, for as long as it takes (measured with Codex
            // 0.179: "Reconnecting... waiting for network", every few seconds, with no end). Without a word the
            // views would only say it is working.
            "error" if p["willRetry"] == true && p["threadId"].as_str() == Some(self.thread.as_str()) => {
                let turn = p["turnId"].as_str().map(str::to_string).or_else(|| self.turn.clone());
                if turn.is_some() && self.retrying != turn {
                    self.retrying = turn;
                    let why = p["error"]["message"].as_str().unwrap_or("its connection failed");
                    out.push(Out::Note {
                        kind: "retrying".into(),
                        text: format!(
                            "Codex cannot reach its model and keeps trying: {}",
                            crate::util::one_line(why, 200)
                        ),
                    });
                }
            }
            "thread/settings/updated" => {
                let s = &p["threadSettings"];
                out.push(Out::Settings {
                    policy: s["approvalPolicy"].clone(),
                    sandbox: s["sandboxPolicy"]["type"].as_str().unwrap_or_default().to_string(),
                    reviewer: s["approvalsReviewer"].as_str().unwrap_or("user").to_string(),
                });
            }
            "thread/closed" if p["threadId"].as_str() == Some(self.thread.as_str()) => {
                out.push(Out::Closed {
                    why: "Codex closed the session (its terminal quit, or the session was unloaded)".into(),
                });
            }
            _ => {}
        }
        out
    }

    /// A request from the app-server to its clients.
    fn request(&mut self, method: &str, id: Value, p: &Value) -> Vec<Out> {
        let turn = p["turnId"].as_str().unwrap_or_default().to_string();
        let (tool, input, answerable) = match method {
            "item/commandExecution/requestApproval" => {
                let kind = p["kind"].as_str().unwrap_or("command");
                // More than the one command (extra permissions, a network rule), or not a plain command: the
                // terminal answers it.
                let plain =
                    kind == "command" && p["additionalPermissions"].is_null() && p["networkApprovalContext"].is_null();
                let mut input = json!({ "command": p["command"].as_str().unwrap_or_default() });
                if !plain {
                    input["asks"] = json!({ "kind": kind, "additionalPermissions": p["additionalPermissions"],
                                            "networkApprovalContext": p["networkApprovalContext"] });
                }
                ("Bash".to_string(), input, plain)
            }
            "item/fileChange/requestApproval" => {
                let item = p["itemId"].as_str().unwrap_or_default();
                let changes = self.changes.get(item).cloned();
                // A request for a whole folder for the rest of the session, or one whose change Huddle has not seen:
                // the terminal answers it.
                let answerable = p["grantRoot"].is_null() && changes.as_ref().is_some_and(|c| !c.is_null());
                let mut input = json!({ "changes": changes.unwrap_or(Value::Null) });
                if !p["grantRoot"].is_null() {
                    input["grantRoot"] = p["grantRoot"].clone();
                }
                ("apply_patch".to_string(), input, answerable)
            }
            "item/permissions/requestApproval"
            | "item/tool/requestUserInput"
            | "mcpServer/elicitation/request"
            | "applyPatchApproval"
            | "execCommandApproval" => {
                let mut input = p.clone();
                if let Value::Object(o) = &mut input {
                    o.retain(|k, _| !matches!(k.as_str(), "threadId" | "turnId" | "startedAtMs"));
                }
                (method.to_string(), input, false)
            }
            // Requests that are not about the session's work (tokens, attestation, a client's own tools): another
            // client answers them, never Huddle.
            _ => return Vec::new(),
        };
        self.next += 1;
        let key = format!("codex-{}", self.next);
        self.requests.insert(key.clone(), Req { id, turn, answerable });
        vec![Out::Ask { request: key, tool, input, only_terminal: !answerable }]
    }

    /// The keys of the waiting requests.
    #[cfg(test)]
    fn waiting(&self) -> Vec<String> {
        self.requests.keys().cloned().collect()
    }
}

// The connection.

#[cfg(unix)]
type Ws = tokio_websockets::WebSocketStream<tokio::net::UnixStream>;

enum Cmd {
    Call {
        method: String,
        params: Value,
        reply: oneshot::Sender<Result<Value, String>>,
    },
    /// `turn/start` with this text; its answer goes to the tracker in order with the messages around it.
    Start {
        text: String,
    },
    Send(Value),
    Close,
}

/// A live connection to the app-server, attached to one thread.
pub(super) struct Codex {
    pub(super) thread: String,
    cmd: mpsc::UnboundedSender<Cmd>,
    tracker: Arc<Mutex<Tracker>>,
    out: mpsc::UnboundedSender<Out>,
    stops: Mutex<Vec<tokio::task::JoinHandle<()>>>,
    done: tokio::sync::watch::Receiver<bool>,
}

#[cfg(unix)]
async fn connect(socket: &Path) -> Result<Ws, Fault> {
    if !socket.exists() {
        return Err(Fault::NoSocket(socket.to_path_buf()));
    }
    // The control socket is a symbolic link to the daemon's own socket (measured): connected through its real path,
    // which is short, since a Unix socket's address may hold at most 107 bytes and a home folder can be deep.
    let real = std::fs::canonicalize(socket).unwrap_or_else(|_| socket.to_path_buf());
    let stream = tokio::time::timeout(CONNECT_WAIT, connect_unix(&real))
        .await
        .map_err(|_| Fault::Connect("no answer".into()))?
        .map_err(|e| Fault::Connect(e.to_string()))?;
    let builder = tokio_websockets::ClientBuilder::new()
        .uri("ws://localhost/")
        .map_err(|e| Fault::Protocol(e.to_string()))?
        .limits(tokio_websockets::Limits::default().max_payload_len(Some(MAX_MESSAGE)));
    let (ws, _) = tokio::time::timeout(CONNECT_WAIT, builder.connect_on(stream))
        .await
        .map_err(|_| Fault::Protocol("no WebSocket answer".into()))?
        .map_err(|e| Fault::Protocol(format!("the WebSocket handshake failed: {e}")))?;
    Ok(ws)
}

/// Connects to the Unix socket at `path`; a path too long for a socket address is reached through its folder, opened
/// first (`/proc/self/fd/N/NAME`, Linux).
#[cfg(unix)]
async fn connect_unix(path: &Path) -> std::io::Result<tokio::net::UnixStream> {
    const MAX: usize = 107;
    if path.as_os_str().len() <= MAX || !cfg!(target_os = "linux") {
        return tokio::net::UnixStream::connect(path).await;
    }
    let (Some(dir), Some(name)) = (path.parent(), path.file_name()) else {
        return tokio::net::UnixStream::connect(path).await;
    };
    let folder = std::fs::File::open(dir)?;
    use std::os::fd::AsRawFd;
    let short = PathBuf::from(format!("/proc/self/fd/{}", folder.as_raw_fd())).join(name);
    let r = tokio::net::UnixStream::connect(&short).await;
    drop(folder);
    r
}

/// Runs the connection: calls and their answers, the app-server's messages through the tracker to `out`, until it
/// closes. Ends with `Out::Closed` unless Huddle closed it.
#[cfg(unix)]
async fn run(
    mut ws: Ws,
    mut rx: mpsc::UnboundedReceiver<Cmd>,
    tracker: Arc<Mutex<Tracker>>,
    out: mpsc::UnboundedSender<Out>,
    thread: String,
    done: tokio::sync::watch::Sender<bool>,
    me: mpsc::WeakUnboundedSender<Cmd>,
) {
    use futures_util::{SinkExt, StreamExt};
    let mut next: u64 = 0;
    let mut calls: HashMap<u64, oneshot::Sender<Result<Value, String>>> = HashMap::new();
    let mut start_id: Option<u64> = None;
    let mut starts: VecDeque<String> = VecDeque::new();
    let why = loop {
        tokio::select! {
            m = ws.next() => {
                let m = match m {
                    Some(Ok(m)) => m,
                    Some(Err(e)) => break Some(format!("Codex's app-server connection failed: {e}")),
                    None => break Some("Codex's app-server closed the connection".into()),
                };
                if m.is_close() {
                    break Some("Codex's app-server closed the connection".into());
                }
                // Text frames (as measured); a binary frame of JSON is read the same way.
                let payload = m.as_payload();
                let Ok(text) = std::str::from_utf8(payload) else { continue };
                let Ok(v) = serde_json::from_str::<Value>(text) else { continue };
                let is_answer = v.get("method").is_none() && v.get("id").is_some();
                if is_answer {
                    let Some(id) = v["id"].as_u64() else { continue };
                    let r = match v.get("error") {
                        Some(e) => Err(rpc_error(e)),
                        None => Ok(v["result"].clone()),
                    };
                    if start_id == Some(id) {
                        start_id = None;
                        let r = r.and_then(|x| {
                            x["turn"]["id"].as_str().map(str::to_string).ok_or_else(|| "no turn id in the answer".into())
                        });
                        for o in tracker.lock().unwrap().start_answered(r) {
                            let _ = out.send(o);
                        }
                        // The next waiting turn, if one was asked for meanwhile (the daemon sends one at a time).
                        if let Some(text) = starts.pop_front() {
                            next += 1;
                            start_id = Some(next);
                            tracker.lock().unwrap().start_sent();
                            let msg = json!({ "jsonrpc": "2.0", "id": next, "method": "turn/start",
                                              "params": { "threadId": thread, "input": [{ "type": "text", "text": text }] } });
                            if ws.send(tokio_websockets::Message::text(msg.to_string())).await.is_err() {
                                break Some("Codex's app-server connection failed".into());
                            }
                        }
                    } else if let Some(tx) = calls.remove(&id) {
                        let _ = tx.send(r);
                    }
                    continue;
                }
                let left = {
                    let mut t = tracker.lock().unwrap();
                    for o in t.on(&v) {
                        let _ = out.send(o);
                    }
                    t.take_left()
                };
                // A turn the terminal interrupted (Esc): its commands still running are reported, not stopped (the
                // host chose that in their terminal).
                if let (Some((_, commands)), Some(cmd)) = (left, me.upgrade()) {
                    let (out, thread) = (out.clone(), thread.clone());
                    tokio::spawn(async move {
                        for command in still_running(&cmd, &thread, &commands).await.unwrap_or_default() {
                            let _ = out.send(Out::Note { kind: "still-running".into(), text: command.1 });
                        }
                    });
                }
            }
            c = rx.recv() => {
                let msg = match c {
                    Some(Cmd::Call { method, params, reply }) => {
                        next += 1;
                        calls.insert(next, reply);
                        json!({ "jsonrpc": "2.0", "id": next, "method": method, "params": params })
                    }
                    Some(Cmd::Start { text }) => {
                        if start_id.is_some() {
                            starts.push_back(text);
                            continue;
                        }
                        next += 1;
                        start_id = Some(next);
                        tracker.lock().unwrap().start_sent();
                        // The thread and one text input, and nothing else: no policy, sandbox, model, folder or reviewer,
                        // which `turn/start` would take as overrides of the host's settings (R6).
                        json!({ "jsonrpc": "2.0", "id": next, "method": "turn/start",
                                "params": { "threadId": thread, "input": [{ "type": "text", "text": text }] } })
                    }
                    Some(Cmd::Send(v)) => v,
                    Some(Cmd::Close) | None => {
                        let _ = ws.close().await;
                        break None;
                    }
                };
                if ws.send(tokio_websockets::Message::text(msg.to_string())).await.is_err() {
                    break Some("Codex's app-server connection failed".into());
                }
            }
        }
    };
    for (_, tx) in calls.drain() {
        let _ = tx.send(Err("the connection closed".into()));
    }
    if start_id.is_some() {
        for o in tracker.lock().unwrap().start_answered(Err("the connection closed".into())) {
            let _ = out.send(o);
        }
    }
    let _ = done.send(true);
    if let Some(why) = why {
        let _ = out.send(Out::Closed { why });
    }
}

/// The background terminals of `thread` that run one of `commands` (item ids): their process id (Codex's own, not the
/// system's) and command.
async fn still_running(
    cmd: &mpsc::UnboundedSender<Cmd>,
    thread: &str,
    commands: &HashSet<String>,
) -> Result<Vec<(String, String)>, String> {
    let list = call(cmd, "thread/backgroundTerminals/list", json!({ "threadId": thread })).await?;
    Ok(list["data"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|t| t["itemId"].as_str().is_some_and(|i| commands.contains(i)))
        .map(|t| {
            (
                t["processId"].as_str().map(str::to_string).unwrap_or_else(|| t["processId"].to_string()),
                t["command"].as_str().unwrap_or_default().to_string(),
            )
        })
        .collect())
}

/// A call on the connection behind `cmd`.
async fn call(cmd: &mpsc::UnboundedSender<Cmd>, method: &str, params: Value) -> Result<Value, String> {
    let (tx, rx) = oneshot::channel();
    cmd.send(Cmd::Call { method: method.to_string(), params, reply: tx }).map_err(|_| "the connection closed")?;
    match tokio::time::timeout(CALL_WAIT, rx).await {
        Ok(Ok(r)) => r,
        Ok(Err(_)) => Err("the connection closed".into()),
        Err(_) => Err(format!("no answer to {method} within {} s", CALL_WAIT.as_secs())),
    }
}

/// Connects and says who Huddle is: the connection, and `initialize`'s answer.
#[cfg(unix)]
async fn hello(socket: &Path, thread: &str, out: mpsc::UnboundedSender<Out>) -> Result<(Codex, Value), Fault> {
    let ws = connect(socket).await?;
    let (cmd, rx) = mpsc::unbounded_channel();
    let tracker = Arc::new(Mutex::new(Tracker::new(thread)));
    let (done_tx, done) = tokio::sync::watch::channel(false);
    tokio::spawn(run(ws, rx, tracker.clone(), out.clone(), thread.to_string(), done_tx, cmd.downgrade()));
    let codex = Codex { thread: thread.to_string(), cmd, tracker, out, stops: Mutex::new(Vec::new()), done };
    let init = call(
        &codex.cmd,
        "initialize",
        json!({ "clientInfo": { "name": "huddle", "version": env!("CARGO_PKG_VERSION") },
                "capabilities": { "experimentalApi": true } }),
    )
    .await
    .map_err(|e| fault("initialize", e))?;
    let _ = codex.cmd.send(Cmd::Send(json!({ "jsonrpc": "2.0", "method": "initialized", "params": {} })));
    Ok((codex, init))
}

#[cfg(not(unix))]
async fn hello(socket: &Path, thread: &str, out: mpsc::UnboundedSender<Out>) -> Result<(Codex, Value), Fault> {
    let _ = (thread, out);
    Err(Fault::NoSocket(socket.to_path_buf()))
}

/// A call's refusal as a fault: a method or form the app-server does not know is a protocol difference.
fn fault(what: &str, e: String) -> Fault {
    if e.contains("not found") && e.contains("ethod") || e.contains("unknown variant") || e.contains("invalid type") {
        Fault::Protocol(format!("{what}: {e}"))
    } else {
        Fault::Refused(format!("{what}: {e}"))
    }
}

/// Connects, reads the facts of `thread` and resumes it on this connection, so its turns and requests come here from
/// now on.
async fn open(socket: &Path, thread: &str, out: mpsc::UnboundedSender<Out>) -> Result<(Codex, Facts), Fault> {
    let (codex, init) = hello(socket, thread, out).await?;
    let c = &codex.cmd;
    let loaded = call(c, "thread/loaded/list", json!({})).await.map_err(|e| fault("thread/loaded/list", e))?;
    let hooks = call(c, "hooks/list", json!({ "threadId": thread })).await.map_err(|e| fault("hooks/list", e))?;
    // Not loaded: said before a resume is tried (a resume would load it from its rollout in this app-server).
    if !loaded["data"].as_array().is_some_and(|ids| ids.iter().any(|i| i.as_str() == Some(thread))) {
        if loaded["data"].is_array() {
            return Err(Fault::NotLoaded);
        }
        return Err(Fault::Protocol("thread/loaded/list's answer is not what Codex 0.179.0 answered".into()));
    }
    // The thread id and nothing else (measured to work from a second client on a thread the terminal had loaded).
    let resume = call(c, "thread/resume", json!({ "threadId": thread }))
        .await
        .map_err(|e| if e.contains("active writer") { Fault::Owner(e) } else { fault("thread/resume", e) })?;
    let facts = facts_of(thread, &init, &loaded, &hooks, &resume)?;
    Ok((codex, facts))
}

impl Codex {
    /// Reads the facts of `thread` on the socket, then closes the connection again (the check before the window).
    pub(super) async fn probe(socket: &Path, thread: &str) -> Result<Facts, Fault> {
        let (out, _rx) = mpsc::unbounded_channel();
        let (c, facts) = open(socket, thread, out).await?;
        c.close().await;
        Ok(facts)
    }

    /// Attaches to `thread`: from now on its turns and requests go to `out`, ending with `Out::Closed`.
    pub(super) async fn attach(
        socket: &Path,
        thread: &str,
        out: mpsc::UnboundedSender<Out>,
    ) -> Result<(Codex, Facts), Fault> {
        let (c, facts) = open(socket, thread, out).await?;
        if let Some((turn, text)) = &facts.running {
            let outs = c.tracker.lock().unwrap().running_at_attach(turn, text);
            for o in outs {
                let _ = c.out.send(o);
            }
        }
        Ok((c, facts))
    }

    /// Whether Huddle's gate hook runs for `thread`, asked on a connection of its own that resumes nothing (for a pass
    /// of a Codex session that is not live).
    pub(super) async fn hooks(socket: &Path, thread: &str) -> Result<Gate, Fault> {
        let (out, _rx) = mpsc::unbounded_channel();
        let (c, _) = hello(socket, thread, out).await?;
        let r = c.gate().await.map_err(|e| fault("hooks/list", e));
        c.close().await;
        r
    }

    /// Whether Huddle's gate hook runs for the thread now.
    pub(super) async fn gate(&self) -> Result<Gate, String> {
        let hooks = call(&self.cmd, "hooks/list", json!({ "threadId": self.thread })).await?;
        gate_of(&hooks).ok_or_else(|| "hooks/list's answer is not what Codex 0.179.0 answered".into())
    }

    /// Puts one turn in: `turn/start` with the text, once the previous one was answered.
    pub(super) fn turn(&self, text: &str) -> Result<(), String> {
        self.cmd.send(Cmd::Start { text: text.to_string() }).map_err(|_| "the connection to Codex is closed".into())
    }

    /// Answers a waiting request as the host did on their page.
    pub(super) fn answer(&self, request: &str, answer: &Answer) -> Result<(), String> {
        let msg = self.tracker.lock().unwrap().answer(request, answer)?;
        self.cmd.send(Cmd::Send(msg)).map_err(|_| "the connection to Codex is closed".into())
    }

    /// Stops the running turn: `turn/interrupt`, then `thread/backgroundTerminals/terminate` for each command that
    /// turn started and is still listed (measured: the interrupt alone left the command running, 3 runs of 3; with
    /// terminate it was gone within 1 s, 1 run). Commands of earlier turns are left alone. A command still listed
    /// afterwards is reported (`Out::Note`, `still-running`).
    pub(super) fn interrupt(&self) -> Result<(), String> {
        let Some((turn, commands)) = self.tracker.lock().unwrap().stop() else { return Ok(()) };
        let cmd = self.cmd.clone();
        let out = self.out.clone();
        let thread = self.thread.clone();
        let tracker = self.tracker.clone();
        let h = tokio::spawn(async move {
            let _ = call(&cmd, "turn/interrupt", json!({ "threadId": thread, "turnId": turn })).await;
            // The commands may have started after the stop was asked for.
            let commands: HashSet<String> =
                commands.union(&tracker.lock().unwrap().commands_of(&turn)).cloned().collect();
            let Ok(running) = still_running(&cmd, &thread, &commands).await else {
                let _ = out.send(Out::Note {
                    kind: "still-running".into(),
                    text: "Huddle could not see whether a command of the stopped turn is still running.".into(),
                });
                return;
            };
            if running.is_empty() {
                return;
            }
            for (pid, _) in &running {
                let _ =
                    call(&cmd, "thread/backgroundTerminals/terminate", json!({ "threadId": thread, "processId": pid }))
                        .await;
            }
            tokio::time::sleep(TERMINATE_SETTLE).await;
            let left = still_running(&cmd, &thread, &commands).await.unwrap_or(running);
            for (_, command) in left {
                let _ = out.send(Out::Note { kind: "still-running".into(), text: command });
            }
        });
        self.stops.lock().unwrap().push(h);
        Ok(())
    }

    /// Lets the thread go: waits up to `STOP_WAIT` for a stop being made, then closes the connection. The host's
    /// terminal keeps the session.
    pub(super) async fn close(&self) {
        let stops: Vec<_> = std::mem::take(&mut *self.stops.lock().unwrap());
        for h in stops {
            let _ = tokio::time::timeout(STOP_WAIT, h).await;
        }
        let _ = self.cmd.send(Cmd::Close);
        let mut done = self.done.clone();
        let _ = tokio::time::timeout(Duration::from_secs(2), done.wait_for(|d| *d)).await;
    }
}

#[cfg(test)]
mod tests;
