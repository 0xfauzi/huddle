//! Named-person approval: what a gated tool call's request and its approver's answer are, the exact bytes they bind,
//! the checks every answer goes through, what the approver is shown, and the rows of the approval record. Pure: no I/O.
//! The gate's side lives in `daemon::approvals`, the approver's in `daemon::approver`, the record in `daemon::record`.

// Part B's gate and part C's `huddle approvals verify` use what is here that nothing else does yet.
#![cfg_attr(not(test), allow(dead_code))]

use crate::{
    grant::{self, Grant},
    project::ProjectEntry,
    team::{self, Member, Signed},
    util,
};
use iroh::EndpointId;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

/// What a machine announces in its presence when it takes the approval frames.
pub const FEATURE: &str = "approvals-v1";
/// The kinds signatures cover: a request's is never an answer's, nor a record row's.
pub const REQUEST_KIND: &str = "approval-request-v1";
pub const ANSWER_KIND: &str = "approval-answer-v1";
pub const RECORD_KIND: &str = "approval-record-v1";
#[allow(dead_code)] // Parts B and C.
pub const HEAD_KIND: &str = "approval-record-head-v1";
/// The contexts blake3 derives each hash's key from.
pub const INPUT_CONTEXT: &str = "huddle tool input v1";
pub const REQUEST_CONTEXT: &str = "huddle approval request v1";
pub const ROW_CONTEXT: &str = "huddle approval record v1";
pub const POLICY_CONTEXT: &str = "huddle gate policy v1";
/// Bounds. These are policy choices, not measurements.
pub const MAX_INPUT_BYTES: usize = 65_536;
pub const MAX_SHOWN_CHARS: usize = 16_000;
/// Characters.
pub const MAX_NOTE: usize = 500;
/// Bytes.
pub const MAX_CWD: usize = 1024;
pub const MAX_CALL_ID: usize = 128;
pub const MIN_WAIT_SECS: u64 = 30;
#[allow(dead_code)] // Parts B and C.
pub const DEFAULT_WAIT_SECS: u64 = 300;
pub const MAX_WAIT_SECS: u64 = 540;
pub const MAX_INBOX: usize = 32;
pub const MAX_INBOX_PER_ORIGIN: usize = 8;
pub const MAX_OPENS: u8 = 3;
pub const MAX_GATE_PENDING: usize = 16;
/// Per request.
pub const MAX_REJECTED_ROWS: u8 = 8;
#[allow(dead_code)] // Parts B and C.
pub const RECENT_CALLS: usize = 1024;
#[allow(dead_code)] // Parts B and C.
pub const SETTINGS_POLL_SECS: u64 = 60;
#[allow(dead_code)] // Parts B and C.
pub const HEARTBEAT_SECS: u64 = 3600;

/// The shortest wait a request may have, in ms. Debug builds only: `HUDDLE_TEST_GATE_WAIT_MS` replaces it, so that
/// end-to-end tests time out quickly. Release builds have no such path, and the name is not in a release binary (CI
/// checks).
pub fn min_wait_ms() -> i64 {
    #[cfg(debug_assertions)]
    if let Some(ms) = crate::paths::env_var_os("TEST_GATE_WAIT_MS").and_then(|v| v.to_str()?.parse::<i64>().ok()) {
        return ms.max(1);
    }
    MIN_WAIT_SECS as i64 * 1000
}

/// `v` with every object's keys sorted by their UTF-8 bytes, recursively. Arrays keep their order.
fn sorted(v: &Value) -> Value {
    match v {
        Value::Object(o) => {
            let mut keys: Vec<&String> = o.keys().collect();
            keys.sort();
            let mut m = Map::new();
            for k in keys {
                m.insert(k.clone(), sorted(&o[k]));
            }
            Value::Object(m)
        }
        Value::Array(a) => Value::Array(a.iter().map(sorted).collect()),
        other => other.clone(),
    }
}

/// Compact JSON with every object's keys sorted by their UTF-8 bytes, recursively; arrays keep their order; strings
/// and numbers as serde_json writes them. serde_json is built with `preserve_order`, so a parsed value keeps the
/// source's order and is sorted here. An integer beyond 64 bits reads as an f64: the hash binds the rounded value.
pub fn canonical_json(v: &Value) -> String {
    serde_json::to_string(&sorted(v)).expect("a value serializes")
}

/// Whether `s` is JSON in exactly the form `canonical_json` writes.
pub fn is_canonical(s: &str) -> bool {
    serde_json::from_str::<Value>(s).is_ok_and(|v| canonical_json(&v) == s)
}

fn hex64(h: blake3::Hash) -> String {
    h.to_hex().to_string()
}

/// The hash of a tool call's input, over its canonical bytes.
pub fn input_hash(canonical: &str) -> String {
    let mut h = blake3::Hasher::new_derive_key(INPUT_CONTEXT);
    h.update(canonical.as_bytes());
    hex64(h.finalize())
}

/// Writes `b` with its length first, so no two lists of fields hash alike.
fn put(h: &mut blake3::Hasher, b: &[u8]) {
    h.update(&(b.len() as u64).to_le_bytes());
    h.update(b);
}

/// The hash an answer binds: the team, and the request's id, nonce, owner, origin, session, agent, tool call, tool,
/// folder, input and times.
pub fn request_hash(domain: &str, r: &ApprovalRequest) -> String {
    let mut h = blake3::Hasher::new_derive_key(REQUEST_CONTEXT);
    for f in [
        domain,
        &r.id,
        &r.nonce,
        &r.owner,
        &r.origin.to_string(),
        &r.session,
        &r.agent,
        &r.tool_use_id,
        &r.tool,
        &r.cwd,
        &r.input_hash,
    ] {
        put(&mut h, f.as_bytes());
    }
    h.update(&r.created_at.to_le_bytes());
    h.update(&r.deadline.to_le_bytes());
    hex64(h.finalize())
}

/// The hash of a gate policy, over its canonical JSON. Part B passes its `gate::Policy`.
pub fn policy_hash<P: Serialize>(p: &P) -> String {
    let v = serde_json::to_value(p).expect("a policy serializes");
    let mut h = blake3::Hasher::new_derive_key(POLICY_CONTEXT);
    h.update(canonical_json(&v).as_bytes());
    hex64(h.finalize())
}

/// The hash of one record row: every column but the hash and the seal.
#[allow(clippy::too_many_arguments)]
pub fn row_hash(
    team: &str,
    seq: u64,
    kind: &str,
    at: i64,
    request: Option<&str>,
    session: Option<&str>,
    call: Option<&str>,
    body: &str,
    prev: &str,
) -> String {
    let mut h = blake3::Hasher::new_derive_key(ROW_CONTEXT);
    for f in [team, kind, request.unwrap_or(""), session.unwrap_or(""), call.unwrap_or(""), body, prev] {
        put(&mut h, f.as_bytes());
    }
    h.update(&seq.to_le_bytes());
    h.update(&at.to_le_bytes());
    hex64(h.finalize())
}

/// One gated tool call, asked of the teammates who hold a live approve grant over its session. Signed by the gate
/// machine with `REQUEST_KIND`. The order of the fields fixes the signed bytes: do not reorder them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ApprovalRequest {
    /// 1.
    pub v: u32,
    /// A ULID.
    pub id: String,
    /// 32 lowercase hex digits: 16 bytes from the system's random source.
    pub nonce: String,
    /// The session's person.
    pub owner: String,
    /// The gate machine.
    pub origin: EndpointId,
    /// The session's activity id (a ULID).
    pub session: String,
    /// At most 64 characters.
    pub label: String,
    /// The repository key, at most 100 characters.
    pub repo: Option<String>,
    /// `claude-code`, `codex`.
    pub agent: String,
    /// The subagent's type, at most 64 characters.
    pub subagent: Option<String>,
    /// The agent's permission mode, at most 32 characters.
    pub mode: String,
    /// 1 to 128 printable characters.
    pub tool_use_id: String,
    /// As `activity::plain_tool(.., 128)` takes it.
    pub tool: String,
    /// Exactly as the agent sent it: at most 1024 bytes, no control characters.
    pub cwd: String,
    /// 64 hex digits.
    pub input_hash: String,
    /// At most `MAX_INPUT_BYTES`.
    pub input_len: u64,
    /// The project's id, 32 hex digits.
    pub project: String,
    /// The rule that matched.
    pub rule: String,
    /// 64 hex digits.
    pub policy_hash: String,
    /// The gate's clock.
    pub created_at: i64,
    /// `created_at` and the wait, which is `MIN_WAIT_SECS` to `MAX_WAIT_SECS`.
    pub deadline: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Decision {
    Allow,
    Refuse,
}

/// The approver's answer to one request. Signed by the approver's machine with `ANSWER_KIND`. The order of the fields
/// fixes the signed bytes: do not reorder them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ApprovalAnswer {
    pub v: u32,
    /// The request's id.
    pub request: String,
    /// `request_hash` of the request.
    pub hash: String,
    pub nonce: String,
    pub owner: String,
    pub origin: EndpointId,
    pub session: String,
    /// The approve grant it is answered under.
    pub grant: String,
    pub approver: String,
    pub decision: Decision,
    /// Tidied, one line, at most `MAX_NOTE` characters.
    pub note: String,
    /// The approver's clock: information only.
    pub at: i64,
    /// The request's deadline.
    pub expires_at: i64,
}

fn plain_name(s: &str) -> bool {
    (1..=64).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

fn is_ulid(s: &str) -> bool {
    ulid::Ulid::from_string(s).is_ok_and(|u| u.to_string() == s)
}

/// `len` lowercase hex digits.
pub fn is_hex(s: &str, len: usize) -> bool {
    s.len() == len && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

/// Text of at most `max` characters with no control character in it.
fn clean(s: &str, max: usize) -> bool {
    s.chars().count() <= max && !s.chars().any(char::is_control)
}

fn check(ok: bool, why: &str) -> Result<(), String> {
    if ok { Ok(()) } else { Err(why.into()) }
}

/// Whether a request is one a real gate makes, with `input` the exact input it binds. Anything else is refused unread.
pub fn well_formed_request(r: &Signed<ApprovalRequest>, input: &str) -> Result<(), String> {
    let b = &r.body;
    check(b.v == 1, "not a request this build reads")?;
    check(is_ulid(&b.id), "its id is not a ULID")?;
    check(is_hex(&b.nonce, 32), "its nonce is not 32 hex digits")?;
    check(plain_name(&b.owner), "its owner is not a plain name")?;
    check(is_ulid(&b.session), "its session is not a ULID")?;
    check(!b.label.is_empty() && clean(&b.label, 64), "its label is empty, too long or has control characters")?;
    check(b.repo.as_deref().is_none_or(|r| clean(r, 100)), "its repository is too long")?;
    check(plain_name(&b.agent) && b.agent.len() <= 32, "its agent is not a plain name")?;
    check(b.subagent.as_deref().is_none_or(|s| clean(s, 64)), "its subagent is too long")?;
    check(clean(&b.mode, 32), "its permission mode is too long")?;
    let printable = |s: &str| s.bytes().all(|c| c.is_ascii_graphic());
    check(
        (1..=MAX_CALL_ID).contains(&b.tool_use_id.len()) && printable(&b.tool_use_id),
        "its tool call id is not 1 to 128 printable characters",
    )?;
    check(crate::activity::plain_tool(&b.tool, 128), "its tool name is not plain")?;
    check(
        !b.cwd.is_empty() && b.cwd.len() <= MAX_CWD && !b.cwd.chars().any(char::is_control),
        "its folder is empty, longer than 1024 bytes or has control characters",
    )?;
    check(is_hex(&b.input_hash, 64), "its input hash is not 64 hex digits")?;
    check(is_hex(&b.project, 32), "its project is not 32 hex digits")?;
    check(!b.rule.is_empty() && clean(&b.rule, 2048), "its rule is empty, too long or has control characters")?;
    check(is_hex(&b.policy_hash, 64), "its policy hash is not 64 hex digits")?;
    let wait = b.deadline.checked_sub(b.created_at);
    check(
        wait.is_some_and(|w| (min_wait_ms()..=MAX_WAIT_SECS as i64 * 1000).contains(&w)),
        "its wait is outside 30 to 540 seconds",
    )?;
    check(input.len() <= MAX_INPUT_BYTES, "its input is larger than the gate takes")?;
    check(b.input_len == input.len() as u64, "its input is not the length it says")?;
    check(is_canonical(input), "its input is not canonical JSON")?;
    check(input_hash(input) == b.input_hash, "its input is not the one its hash binds")?;
    Ok(())
}

/// Whether an answer is one a real approver makes.
pub fn well_formed_answer(a: &Signed<ApprovalAnswer>) -> Result<(), String> {
    let b = &a.body;
    check(b.v == 1, "not an answer this build reads")?;
    check(is_ulid(&b.request), "its request is not a ULID")?;
    check(is_hex(&b.hash, 64), "its hash is not 64 hex digits")?;
    check(is_hex(&b.nonce, 32), "its nonce is not 32 hex digits")?;
    check(plain_name(&b.owner) && plain_name(&b.approver), "a name in it is not plain")?;
    check(is_ulid(&b.session) && is_ulid(&b.grant), "its session or grant is not a ULID")?;
    check(b.note.chars().count() <= MAX_NOTE, "its note is longer than 500 characters")?;
    check(tidy_note(&b.note) == b.note, "its note has control or invisible characters")?;
    Ok(())
}

/// A note as an answer carries it: printable, with no direction override or invisible character and no team link, on
/// one line, at most `MAX_NOTE` characters.
pub fn tidy_note(s: &str) -> String {
    util::one_line(&team::without_tickets(&util::printable(&util::plain(s))), MAX_NOTE)
}

/// Whether `a` answers `req` here, now (the gate's clock), under `domain`. Pure: the caller checks who sent it, that it
/// was asked, and the grant.
pub fn check_answer(domain: &str, req: &ApprovalRequest, a: &Signed<ApprovalAnswer>, now: i64) -> Result<(), String> {
    well_formed_answer(a)?;
    check(a.verify(domain, ANSWER_KIND), "its signature does not match")?;
    let b = &a.body;
    check(b.request == req.id, "it answers another request")?;
    check(b.nonce == req.nonce, "its nonce is not the request's")?;
    check(b.origin == req.origin, "it names another gate machine")?;
    check(b.owner == req.owner, "it names another owner")?;
    check(b.session == req.session, "it names another session")?;
    check(b.hash == request_hash(domain, req), "its hash is not the request's")?;
    check(b.expires_at == req.deadline, "its expiry is not the request's deadline")?;
    check(now < req.deadline, "it came after the request's deadline")?;
    check(
        b.at >= req.created_at - grant::SKEW_MS && b.at <= now.saturating_add(grant::SKEW_MS),
        "its time is more than 5 minutes off this machine's clock",
    )?;
    Ok(())
}

/// The lines of `s`, each with `mark` before it.
fn marked_lines(out: &mut Vec<String>, mark: &str, s: &str) {
    out.extend(s.lines().map(|l| format!("{mark}{l}")));
}

/// A field's value as one line of `key: value`: a string as it is, anything else as canonical JSON.
fn field_text(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        other => canonical_json(other),
    }
}

/// Every field of `obj` but `skip`, sorted, as `key: value`.
fn other_fields(out: &mut Vec<String>, obj: Option<&Map<String, Value>>, skip: &[&str]) {
    let Some(obj) = obj else { return };
    let mut keys: Vec<&String> = obj.keys().filter(|k| !skip.contains(&k.as_str())).collect();
    keys.sort();
    for k in keys {
        out.push(format!("{k}: {}", field_text(&obj[k])));
    }
}

fn edit_block(out: &mut Vec<String>, e: &Value) {
    let s = |k: &str| e.get(k).and_then(Value::as_str).unwrap_or_default();
    out.push("--- old".into());
    marked_lines(out, "- ", s("old_string"));
    out.push("+++ new".into());
    marked_lines(out, "+ ", s("new_string"));
}

/// What the approver reads of a tool call: a form for the tools whose input is known, then every field exactly.
pub fn render_input(tool: &str, input: &Value) -> String {
    let obj = input.as_object();
    let s = |k: &str| obj.and_then(|o| o.get(k)).and_then(Value::as_str);
    let every = |k: &str| obj.and_then(|o| o.get(k)).and_then(Value::as_bool) == Some(true);
    let mut out: Vec<String> = Vec::new();
    match tool {
        "Bash" | "exec_command" => {
            let cmd = s("command").or_else(|| s("cmd")).unwrap_or_default();
            out.push(format!("$ {cmd}"));
            if let Some(d) = s("description") {
                out.push(format!("Description: {d}"));
            }
            other_fields(&mut out, obj, &["command", "cmd", "description"]);
        }
        "Edit" => {
            let all = if every("replace_all") { " (every occurrence)" } else { "" };
            out.push(format!("Edit {}{all}", s("file_path").unwrap_or_default()));
            edit_block(&mut out, input);
            other_fields(&mut out, obj, &["file_path", "old_string", "new_string", "replace_all"]);
        }
        "MultiEdit" => {
            out.push(format!("Edit {}", s("file_path").unwrap_or_default()));
            let edits = obj.and_then(|o| o.get("edits")).and_then(Value::as_array).cloned().unwrap_or_default();
            for (k, e) in edits.iter().enumerate() {
                let all = if e.get("replace_all").and_then(Value::as_bool) == Some(true) {
                    " (every occurrence)"
                } else {
                    ""
                };
                out.push(format!("Edit {} of {}{all}", k + 1, edits.len()));
                edit_block(&mut out, e);
            }
            other_fields(&mut out, obj, &["file_path", "edits"]);
        }
        "Write" => {
            let content = s("content").unwrap_or_default();
            out.push(format!("Write {} ({} bytes)", s("file_path").unwrap_or_default(), content.len()));
            marked_lines(&mut out, "+ ", content);
            other_fields(&mut out, obj, &["file_path", "content"]);
        }
        "NotebookEdit" => {
            out.push(format!(
                "Notebook {} cell {} ({})",
                s("notebook_path").unwrap_or_default(),
                s("cell_id").unwrap_or("none"),
                s("edit_mode").unwrap_or("replace")
            ));
            marked_lines(&mut out, "+ ", s("new_source").unwrap_or_default());
            other_fields(&mut out, obj, &["notebook_path", "cell_id", "edit_mode", "new_source"]);
        }
        "apply_patch" => match input {
            Value::String(p) => out.push(p.clone()),
            _ => {
                out.push(s("input").or_else(|| s("patch")).or_else(|| s("command")).unwrap_or_default().to_string());
                other_fields(&mut out, obj, &["input", "patch", "command"]);
            }
        },
        _ => out.push(serde_json::to_string_pretty(&sorted(input)).expect("a value serializes")),
    }
    out.push(String::new());
    out.push("Every field of the input, exactly:".into());
    out.push(canonical_json(input));
    out.join("\n")
}

/// `text` as it may be shown: tidied as content is (`grant::tidy_field`: printable, no direction override or invisible
/// character, no team link), cut at `max` characters with a mark. With whether tidying changed anything, and how many
/// characters the cut hid.
pub fn shown(text: &str, max: usize) -> (String, bool, usize) {
    let t = team::without_tickets(&util::plain(&util::printable(text)));
    let tidied = t != text;
    let n = t.chars().count();
    if n > max { (format!("{}…", t.chars().take(max).collect::<String>()), tidied, n - max) } else { (t, tidied, 0) }
}

/// `text` as `shown` gives it, with the marks that say what was cut or tidied.
pub fn shown_marked(text: &str, max: usize) -> String {
    let (mut t, tidied, hidden) = shown(text, max);
    if hidden > 0 {
        t.push_str(&format!(
            "\n[{hidden} more characters are not shown here. Your terminal shows all of them. The hash covers all of \
             them.]"
        ));
    }
    if tidied {
        t.push_str(
            "\n[Control or invisible characters were taken out for display. The hash covers the input exactly as the \
             agent sent it.]",
        );
    }
    t
}

// The approval record: one append-only, hash-chained table per machine, each row sealed by the machine key.

/// What a row's signature covers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RowSeal {
    pub v: u32,
    pub seq: u64,
    pub hash: String,
}

/// One row as the store holds it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RecordRow {
    pub seq: u64,
    /// `grant::domain` of the team the row was written in.
    pub team: String,
    pub kind: String,
    pub at: i64,
    pub request: Option<String>,
    pub session: Option<String>,
    /// The tool call's id.
    pub call: Option<String>,
    /// The canonical JSON of its `RecordBody`.
    pub body: String,
    /// The previous row's hash; 64 zeros for the first.
    pub prev: String,
    pub hash: String,
    /// The hex signature of `RowSeal { v: 1, seq, hash }` under `team` with `RECORD_KIND`.
    pub sig: String,
}

/// The first row's `prev`.
pub const GENESIS: &str = "0000000000000000000000000000000000000000000000000000000000000000";

/// A machine a request went to, under which grant.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Sent {
    pub person: String,
    pub endpoint: EndpointId,
    pub grant: String,
}

/// What an answer row keeps so it can be checked offline: the store keeps no past roster or grant state.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Evidence {
    pub team_id: String,
    pub founder: EndpointId,
    pub grant: Signed<Grant>,
    pub grant_received_at: i64,
    pub approver_entry: Signed<Member>,
    /// The entry of the machine that signed the grant.
    pub grantor_entry: Signed<Member>,
    pub gate_entry: Signed<Member>,
    /// The admissions on the way from the founder to each of the three.
    pub admissions: Vec<Signed<Member>>,
    /// The entry the grant's project derives from now.
    pub project: Option<Signed<ProjectEntry>>,
}

/// A row's body. Variants keep their field order, and new ones are only appended.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
// Rows are read and written one at a time, so the size of the largest variant costs nothing worth a box.
#[allow(clippy::large_enum_variant)]
pub enum RecordBody {
    DaemonStart {
        version: String,
    },
    Request {
        request: Signed<ApprovalRequest>,
        input: Option<String>,
        sent: Vec<Sent>,
        /// (person, why) of those who hold a grant and were not sent it.
        unsent: Vec<(String, String)>,
    },
    Sent {
        to: Sent,
    },
    Answer {
        answer: Signed<ApprovalAnswer>,
        decided_at: i64,
        evidence: Evidence,
    },
    AnswerRejected {
        from: EndpointId,
        why: String,
        answer: Option<Signed<ApprovalAnswer>>,
    },
    Timeout {},
    NoApprover {
        why: String,
    },
    Busy {},
    Withdrawn {},
    Received {
        request: Signed<ApprovalRequest>,
        input: Option<String>,
        grant: String,
        from: EndpointId,
    },
    Answered {
        answer: Signed<ApprovalAnswer>,
        delivered: bool,
    },
    ExpiredUnanswered {},
    QueueFull {
        from: EndpointId,
    },
    /// A project's policy was set, or cleared (`None`).
    Policy {
        project: String,
        policy: Option<crate::gate::Policy>,
        hash: Option<String>,
    },
    /// The gate was turned off on this machine: by `huddle gate off` with the daemon running, or (`offline`) with it
    /// down, recorded at its next start.
    GateOff {
        offline: bool,
        /// With `offline`: when `huddle gate off` ran, by this machine's clock.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        at: Option<i64>,
    },
    GateOn {},
    /// A call the gate denied here without asking anyone.
    DeniedLocal {
        tool: String,
        input_hash: String,
        why: String,
    },
    /// A call that ran after it was allowed, with the input that was approved.
    Ran {
        input_hash: String,
        failed: bool,
    },
    /// A call that ran after it was allowed, with another input than was approved.
    RanChanged {
        approved: String,
        ran: String,
        failed: bool,
    },
    /// A call that ran though the gate did not allow it.
    RanAfterDeny {
        input_hash: String,
        failed: bool,
    },
}

impl RecordBody {
    /// The row kind: the body's tag.
    pub fn kind(&self) -> String {
        serde_json::to_value(self)
            .ok()
            .and_then(|v| v.get("kind").and_then(Value::as_str).map(str::to_string))
            .unwrap_or_default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use iroh::SecretKey;
    use serde_json::json;

    const NOW: i64 = 1_800_000_000_000;

    struct Fx {
        domain: String,
        gate: SecretKey,
        approver: SecretKey,
        input: String,
    }

    fn fx() -> Fx {
        let input = canonical_json(&json!({"command": "rm -rf build", "description": "clean"}));
        Fx {
            domain: format!("{}/{}", "0".repeat(32), SecretKey::generate().public()),
            gate: SecretKey::generate(),
            approver: SecretKey::generate(),
            input,
        }
    }

    impl Fx {
        fn request(&self) -> ApprovalRequest {
            ApprovalRequest {
                v: 1,
                id: ulid::Ulid::generate().to_string(),
                nonce: "ab".repeat(16),
                owner: "alex".into(),
                origin: self.gate.public(),
                session: ulid::Ulid::generate().to_string(),
                label: "api-claude".into(),
                repo: Some("acme/api".into()),
                agent: "claude-code".into(),
                subagent: None,
                mode: "default".into(),
                tool_use_id: "toolu_01ABC".into(),
                tool: "Bash".into(),
                cwd: "/work/api".into(),
                input_hash: input_hash(&self.input),
                input_len: self.input.len() as u64,
                project: "c".repeat(32),
                rule: "class:shell".into(),
                policy_hash: "d".repeat(64),
                created_at: NOW,
                deadline: NOW + 300_000,
            }
        }

        fn signed(&self, r: ApprovalRequest) -> Signed<ApprovalRequest> {
            Signed::new(r, &self.gate, &self.domain, REQUEST_KIND)
        }

        fn answer(&self, r: &ApprovalRequest) -> ApprovalAnswer {
            ApprovalAnswer {
                v: 1,
                request: r.id.clone(),
                hash: request_hash(&self.domain, r),
                nonce: r.nonce.clone(),
                owner: r.owner.clone(),
                origin: r.origin,
                session: r.session.clone(),
                grant: ulid::Ulid::generate().to_string(),
                approver: "bob".into(),
                decision: Decision::Allow,
                note: "fine".into(),
                at: NOW + 1000,
                expires_at: r.deadline,
            }
        }

        fn sign_answer(&self, a: ApprovalAnswer) -> Signed<ApprovalAnswer> {
            Signed::new(a, &self.approver, &self.domain, ANSWER_KIND)
        }
    }

    #[test]
    fn canonical_json_sorts_keys_recursively_and_is_idempotent() {
        let v: Value = serde_json::from_str(r#"{"b":1,"a":{"z":[{"y":2,"x":1}],"é":0,"Z":3}}"#).unwrap();
        let c = canonical_json(&v);
        assert_eq!(c, r#"{"a":{"Z":3,"z":[{"x":1,"y":2}],"é":0},"b":1}"#);
        let again: Value = serde_json::from_str(&c).unwrap();
        assert_eq!(canonical_json(&again), c);
        assert!(is_canonical(&c));
        assert!(!is_canonical(r#"{"b":1,"a":2}"#));
        assert!(!is_canonical(r#"{"a": 2}"#));
        assert!(!is_canonical("not json"));
    }

    #[test]
    fn canonical_json_keeps_array_order_and_string_escapes() {
        let v: Value = serde_json::from_str(r#"[3,1,2,"a\"b\\c\n\u0001é"]"#).unwrap();
        let c = canonical_json(&v);
        assert_eq!(c, "[3,1,2,\"a\\\"b\\\\c\\n\\u0001é\"]");
        assert_eq!(canonical_json(&json!(1.5)), "1.5");
        assert_eq!(canonical_json(&json!(null)), "null");
    }

    #[test]
    fn input_hash_changes_with_any_byte() {
        let base = r#"{"command":"ls"}"#;
        let h = input_hash(base);
        assert_eq!(h.len(), 64);
        for i in 0..base.len() {
            let mut b = base.as_bytes().to_vec();
            b[i] ^= 1;
            assert_ne!(input_hash(&String::from_utf8_lossy(&b)), h, "byte {i}");
        }
        // Not plain blake3: derived for this use.
        assert_ne!(h, blake3::hash(base.as_bytes()).to_hex().to_string());
    }

    #[test]
    fn request_hash_changes_with_each_field() {
        let f = fx();
        let r = f.request();
        let h = request_hash(&f.domain, &r);
        type Mutate = Box<dyn Fn(&mut ApprovalRequest)>;
        let other = SecretKey::generate().public();
        let changes: Vec<Mutate> = vec![
            Box::new(|r| r.id = ulid::Ulid::generate().to_string()),
            Box::new(|r| r.nonce = "cd".repeat(16)),
            Box::new(|r| r.owner = "carol".into()),
            Box::new(move |r| r.origin = other),
            Box::new(|r| r.session = ulid::Ulid::generate().to_string()),
            Box::new(|r| r.agent = "codex".into()),
            Box::new(|r| r.tool_use_id = "toolu_02".into()),
            Box::new(|r| r.tool = "Write".into()),
            Box::new(|r| r.cwd = "/work/api/".into()),
            Box::new(|r| r.input_hash = "e".repeat(64)),
            Box::new(|r| r.created_at += 1),
            Box::new(|r| r.deadline += 1),
        ];
        for (i, change) in changes.iter().enumerate() {
            let mut c = r.clone();
            change(&mut c);
            assert_ne!(request_hash(&f.domain, &c), h, "field {i}");
        }
        // The team too.
        assert_ne!(request_hash("other/team", &r), h);
        // Fields it does not cover are the signature's to bind.
        let mut c = r.clone();
        c.label = "other".into();
        assert_eq!(request_hash(&f.domain, &c), h);
    }

    #[test]
    fn request_hash_is_length_prefixed() {
        let f = fx();
        let mut a = f.request();
        a.owner = "ab".into();
        a.session = "c".into();
        let mut b = a.clone();
        b.owner = "a".into();
        b.session = "bc".into();
        assert_ne!(request_hash(&f.domain, &a), request_hash(&f.domain, &b));
    }

    #[test]
    fn a_request_signature_is_not_an_answer_signature_nor_valid_under_team_name() {
        let f = fx();
        let r = f.signed(f.request());
        assert!(r.verify(&f.domain, REQUEST_KIND));
        assert!(!r.verify(&f.domain, ANSWER_KIND));
        assert!(!r.verify(&f.domain, RECORD_KIND));
        // Under the team's name (what the older `proto::Approval` signs under): not valid.
        assert!(!r.verify("acme", REQUEST_KIND));
        // An answer signed as a request does not pass as an answer.
        let req = f.request();
        let as_request = Signed::new(f.answer(&req), &f.approver, &f.domain, REQUEST_KIND);
        assert!(check_answer(&f.domain, &req, &as_request, NOW + 2000).unwrap_err().contains("signature"));
    }

    #[test]
    fn well_formed_request_refuses_bad_ulid_nonce_wait_size_cwd_and_noncanonical_input() {
        let f = fx();
        let ok = |r: ApprovalRequest, input: &str| well_formed_request(&f.signed(r), input);
        assert_eq!(ok(f.request(), &f.input), Ok(()));
        let bad: Vec<(ApprovalRequest, &str)> = vec![
            (ApprovalRequest { id: "not-a-ulid".into(), ..f.request() }, "ULID"),
            (ApprovalRequest { id: ulid::Ulid::generate().to_string().to_lowercase(), ..f.request() }, "ULID"),
            (ApprovalRequest { nonce: "AB".repeat(16), ..f.request() }, "nonce"),
            (ApprovalRequest { nonce: "ab".repeat(15), ..f.request() }, "nonce"),
            (ApprovalRequest { deadline: NOW + 29_999, ..f.request() }, "wait"),
            (ApprovalRequest { deadline: NOW + 540_001, ..f.request() }, "wait"),
            (ApprovalRequest { deadline: NOW - 1, ..f.request() }, "wait"),
            (ApprovalRequest { cwd: "/".repeat(MAX_CWD + 1), ..f.request() }, "folder"),
            (ApprovalRequest { cwd: "/work\napi".into(), ..f.request() }, "folder"),
            (ApprovalRequest { cwd: String::new(), ..f.request() }, "folder"),
            (ApprovalRequest { input_len: f.input.len() as u64 + 1, ..f.request() }, "length"),
            (ApprovalRequest { tool_use_id: "a b".into(), ..f.request() }, "tool call"),
            (ApprovalRequest { tool_use_id: "a".repeat(129), ..f.request() }, "tool call"),
            (ApprovalRequest { v: 2, ..f.request() }, "build"),
        ];
        for (r, why) in bad {
            let e = ok(r.clone(), &f.input).unwrap_err();
            assert!(e.contains(why), "{why}: {e} for {r:?}");
        }
        // Waits at the bounds pass.
        assert_eq!(ok(ApprovalRequest { deadline: NOW + 30_000, ..f.request() }, &f.input), Ok(()));
        assert_eq!(ok(ApprovalRequest { deadline: NOW + 540_000, ..f.request() }, &f.input), Ok(()));
        // An input that is not canonical, though its hash and length match.
        let loose = r#"{"description":"clean", "command":"rm -rf build"}"#;
        let r = ApprovalRequest { input_hash: input_hash(loose), input_len: loose.len() as u64, ..f.request() };
        assert!(ok(r, loose).unwrap_err().contains("canonical"));
        // Another input than the hash binds.
        let other = canonical_json(&json!({"command": "rm -rf /", "description": "clean"}));
        let r = ApprovalRequest { input_len: other.len() as u64, ..f.request() };
        assert!(ok(r, &other).unwrap_err().contains("hash binds"));
        // Too large.
        let big = canonical_json(&json!({"content": "x".repeat(MAX_INPUT_BYTES)}));
        let r = ApprovalRequest { input_hash: input_hash(&big), input_len: big.len() as u64, ..f.request() };
        assert!(ok(r, &big).unwrap_err().contains("larger"));
    }

    #[test]
    fn well_formed_answer_refuses_long_note_and_control_characters() {
        let f = fx();
        let r = f.request();
        let ok = |note: &str| well_formed_answer(&f.sign_answer(ApprovalAnswer { note: note.into(), ..f.answer(&r) }));
        assert_eq!(ok("fine"), Ok(()));
        assert_eq!(ok(&"x".repeat(MAX_NOTE)), Ok(()));
        assert!(ok(&"x".repeat(MAX_NOTE + 1)).unwrap_err().contains("500"));
        assert!(ok("a\u{1b}[31mb").is_err());
        assert!(ok("two\nlines").is_err());
        assert!(ok("hidden\u{202E}text").is_err());
        assert!(ok("  spaced  ").is_err());
        assert_eq!(tidy_note("  two\nlines \u{202E}x "), "two lines x");
        assert_eq!(tidy_note(&tidy_note("a\tb")), tidy_note("a\tb"));
    }

    #[test]
    fn check_answer_accepts_a_valid_answer() {
        let f = fx();
        let r = f.request();
        let a = f.sign_answer(f.answer(&r));
        assert_eq!(check_answer(&f.domain, &r, &a, NOW + 2000), Ok(()));
        let refuse = f.sign_answer(ApprovalAnswer { decision: Decision::Refuse, note: String::new(), ..f.answer(&r) });
        assert_eq!(check_answer(&f.domain, &r, &refuse, NOW + 2000), Ok(()));
        assert_eq!(serde_json::to_string(&Decision::Allow).unwrap(), "\"allow\"");
    }

    #[test]
    fn check_answer_refuses_wrong_hash_nonce_origin_session_owner_expiry() {
        let f = fx();
        let r = f.request();
        let other = SecretKey::generate().public();
        type Mutate = Box<dyn Fn(&mut ApprovalAnswer)>;
        let cases: Vec<(Mutate, &str)> = vec![
            (Box::new(|a| a.hash = "f".repeat(64)), "hash"),
            (Box::new(|a| a.nonce = "cd".repeat(16)), "nonce"),
            (Box::new(move |a| a.origin = other), "gate machine"),
            (Box::new(|a| a.session = ulid::Ulid::generate().to_string()), "session"),
            (Box::new(|a| a.owner = "carol".into()), "owner"),
            (Box::new(|a| a.expires_at += 1), "expiry"),
            (Box::new(|a| a.request = ulid::Ulid::generate().to_string()), "another request"),
        ];
        for (change, why) in cases {
            let mut a = f.answer(&r);
            change(&mut a);
            let e = check_answer(&f.domain, &r, &f.sign_answer(a), NOW + 2000).unwrap_err();
            assert!(e.contains(why), "{why}: {e}");
        }
        // A changed field after signing breaks the signature.
        let mut a = f.sign_answer(f.answer(&r));
        a.body.decision = Decision::Refuse;
        assert!(check_answer(&f.domain, &r, &a, NOW + 2000).unwrap_err().contains("signature"));
        // Another team's domain.
        let a = Signed::new(f.answer(&r), &f.approver, "other/team", ANSWER_KIND);
        assert!(check_answer(&f.domain, &r, &a, NOW + 2000).is_err());
    }

    #[test]
    fn check_answer_refuses_after_deadline_and_clock_outside_skew() {
        let f = fx();
        let r = f.request();
        let a = f.sign_answer(f.answer(&r));
        assert_eq!(check_answer(&f.domain, &r, &a, r.deadline - 1), Ok(()));
        assert!(check_answer(&f.domain, &r, &a, r.deadline).unwrap_err().contains("deadline"));
        // The approver's clock: within 5 minutes either way.
        let at = |at| f.sign_answer(ApprovalAnswer { at, ..f.answer(&r) });
        assert_eq!(check_answer(&f.domain, &r, &at(NOW - grant::SKEW_MS), NOW + 2000), Ok(()));
        assert!(check_answer(&f.domain, &r, &at(NOW - grant::SKEW_MS - 1), NOW + 2000).unwrap_err().contains("clock"));
        assert_eq!(check_answer(&f.domain, &r, &at(NOW + 2000 + grant::SKEW_MS), NOW + 2000), Ok(()));
        assert!(check_answer(&f.domain, &r, &at(NOW + 2001 + grant::SKEW_MS), NOW + 2000).is_err());
    }

    #[test]
    fn render_shows_bash_command_edit_old_and_new_and_every_field() {
        let bash = json!({"command": "rm -rf build", "description": "clean up", "timeout": 5000});
        let t = render_input("Bash", &bash);
        assert!(t.starts_with("$ rm -rf build\nDescription: clean up\ntimeout: 5000\n"), "{t}");
        assert!(t.ends_with(&format!("Every field of the input, exactly:\n{}", canonical_json(&bash))), "{t}");
        let edit = json!({"file_path": "/w/a.rs", "old_string": "a\nb", "new_string": "c", "replace_all": true});
        let t = render_input("Edit", &edit);
        assert!(t.starts_with("Edit /w/a.rs (every occurrence)\n--- old\n- a\n- b\n+++ new\n+ c\n"), "{t}");
        let multi = json!({"file_path": "/w/a.rs", "edits": [
            {"old_string": "x", "new_string": "y"},
            {"old_string": "p", "new_string": "q", "replace_all": true}
        ]});
        let t = render_input("MultiEdit", &multi);
        assert!(t.contains("Edit 1 of 2\n--- old\n- x\n+++ new\n+ y\nEdit 2 of 2 (every occurrence)\n"), "{t}");
        let t = render_input("Write", &json!({"file_path": "/w/b", "content": "hi\nthere"}));
        assert!(t.starts_with("Write /w/b (8 bytes)\n+ hi\n+ there\n"), "{t}");
        let nb = json!({"notebook_path": "/w/n.ipynb", "cell_id": "c1", "edit_mode": "insert", "new_source": "x=1"});
        assert!(render_input("NotebookEdit", &nb).starts_with("Notebook /w/n.ipynb cell c1 (insert)\n+ x=1\n"));
        let patch = "*** Begin Patch\n*** Add File: a\n+x\n*** End Patch";
        assert!(render_input("apply_patch", &json!(patch)).starts_with(patch));
        let other = json!({"b": 1, "a": "x"});
        let t = render_input("mcp__github__create_issue", &other);
        assert!(t.starts_with("{\n  \"a\": \"x\",\n  \"b\": 1\n}\n"), "{t}");
        assert!(t.ends_with("{\"a\":\"x\",\"b\":1}"));
    }

    #[test]
    fn shown_cuts_at_max_with_mark_and_reports_tidying() {
        assert_eq!(shown("hello", 10), ("hello".into(), false, 0));
        assert_eq!(shown("hello world", 5), ("hello…".into(), false, 6));
        let (t, tidied, hidden) = shown("a\u{1b}[2Jb\u{202E}c", 100);
        assert_eq!((t.as_str(), tidied, hidden), ("a[2Jbc", true, 0));
        let m = shown_marked(&"x".repeat(20), 10);
        assert!(m.contains("[10 more characters are not shown here."), "{m}");
        assert!(!m.contains("Control or invisible"));
        assert!(shown_marked("a\u{7}", 10).contains("[Control or invisible characters were taken out"));
        // Newlines and tabs stay.
        assert_eq!(shown("a\n\tb", 10).0, "a\n\tb");
    }

    #[test]
    fn row_hash_covers_every_column() {
        let base = || ("t", 1u64, "request", 5i64, Some("r"), Some("s"), Some("c"), "{}", GENESIS);
        type Cols<'a> =
            (&'a str, u64, &'a str, i64, Option<&'a str>, Option<&'a str>, Option<&'a str>, &'a str, &'a str);
        let h = |c: Cols| row_hash(c.0, c.1, c.2, c.3, c.4, c.5, c.6, c.7, c.8);
        let b = h(base());
        let mut cases = Vec::new();
        let mut c = base();
        c.0 = "u";
        cases.push(c);
        let mut c = base();
        c.1 = 2;
        cases.push(c);
        let mut c = base();
        c.2 = "answer";
        cases.push(c);
        let mut c = base();
        c.3 = 6;
        cases.push(c);
        let mut c = base();
        c.4 = None;
        cases.push(c);
        let mut c = base();
        c.5 = Some("t");
        cases.push(c);
        let mut c = base();
        c.6 = Some("d");
        cases.push(c);
        let mut c = base();
        c.7 = "{\"a\":1}";
        cases.push(c);
        let mut c = base();
        c.8 = "1";
        cases.push(c);
        for (i, c) in cases.into_iter().enumerate() {
            assert_ne!(h(c), b, "column {i}");
        }
        // Moving bytes between columns changes it too.
        assert_ne!(
            row_hash("t", 1, "ab", 5, Some("c"), None, None, "{}", GENESIS),
            row_hash("t", 1, "a", 5, Some("bc"), None, None, "{}", GENESIS)
        );
    }

    #[test]
    fn record_bodies_are_tagged_and_keep_their_names() {
        assert_eq!(RecordBody::Timeout {}.kind(), "timeout");
        assert_eq!(RecordBody::DaemonStart { version: "1".into() }.kind(), "daemon_start");
        assert_eq!(serde_json::to_string(&RecordBody::Busy {}).unwrap(), r#"{"kind":"busy"}"#);
        assert_eq!(RecordBody::QueueFull { from: SecretKey::generate().public() }.kind(), "queue_full");
        assert_eq!(GENESIS.len(), 64);
    }

    #[test]
    fn policy_hash_is_over_canonical_json_whatever_the_field_order() {
        #[derive(Serialize)]
        struct P {
            v: u32,
            rules: Vec<String>,
        }
        #[derive(Serialize)]
        struct Q {
            rules: Vec<String>,
            v: u32,
        }
        let p = policy_hash(&P { v: 1, rules: vec!["all".into()] });
        assert_eq!(p, policy_hash(&Q { rules: vec!["all".into()], v: 1 }));
        assert_ne!(p, policy_hash(&P { v: 1, rules: vec!["writes".into()] }));
        assert!(is_hex(&p, 64));
    }
}
