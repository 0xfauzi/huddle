//! Named-person approval: what a gated tool call's request and its approver's answer are, the exact bytes they bind,
//! the checks every answer goes through, what the approver is shown, and the rows of the approval record. Pure: no I/O.
//! The gate's side lives in `daemon::approvals`, the approver's in `daemon::approver`, the record in `daemon::record`.

// Part B's gate and part C's `huddle approvals verify` use what is here that nothing else does yet.
#![cfg_attr(not(test), allow(dead_code))]

use crate::{
    grant::{self, Grant, Right},
    project::ProjectEntry,
    proto::SettingsSeen,
    team::{self, Member, Signed, TeamState},
    util,
};
use iroh::EndpointId;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::{BTreeMap, HashMap, HashSet};

/// What a machine announces in its presence when it takes the approval frames.
pub const FEATURE: &str = "approvals-v1";
/// The kinds signatures cover: a request's is never an answer's, nor a record row's.
pub const REQUEST_KIND: &str = "approval-request-v1";
pub const ANSWER_KIND: &str = "approval-answer-v1";
pub const RECORD_KIND: &str = "approval-record-v1";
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
/// What the gate machine tells an approver beside a request, so that they answer knowing what led to it: the prompt of
/// the turn that made the call, what that turn did so far, and the agent's own reason (Codex gives one). Not signed:
/// the gate machine's word, shown as such, never what the request's hash binds. An engine from before it leaves it
/// out, and one that gets it ignores what it does not know.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct AskContext {
    /// The turn's prompt, at most `MAX_CONTEXT_PROMPT` characters.
    #[serde(default)]
    pub prompt: String,
    /// What the turn ran or changed before the call, oldest first, at most `MAX_CONTEXT_STEPS` lines.
    #[serde(default)]
    pub so_far: Vec<String>,
    /// The agent's own reason for the call, at most `MAX_CONTEXT_PROMPT` characters.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    /// The host let this one person answer the session's risky calls (the handed way): the approver may be its driver.
    #[serde(default)]
    pub handed: bool,
}

/// Bounds of `AskContext`, a choice.
pub const MAX_CONTEXT_PROMPT: usize = 600;
pub const MAX_CONTEXT_STEPS: usize = 6;
pub const MAX_CONTEXT_STEP: usize = 160;

impl AskContext {
    /// The same, cut to its bounds, each text made one plain line.
    pub fn tidy(mut self) -> Self {
        let line = |s: &str, n: usize| crate::util::one_line(s, n);
        self.prompt = line(&self.prompt, MAX_CONTEXT_PROMPT);
        let skip = self.so_far.len().saturating_sub(MAX_CONTEXT_STEPS);
        self.so_far =
            self.so_far.iter().skip(skip).map(|s| line(s, MAX_CONTEXT_STEP)).filter(|s| !s.is_empty()).collect();
        self.reason = self.reason.map(|r| line(&r, MAX_CONTEXT_PROMPT)).filter(|r| !r.is_empty());
        self
    }
}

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
    well_formed_fields(r)?;
    let b = &r.body;
    check(input.len() <= MAX_INPUT_BYTES, "its input is larger than the gate takes")?;
    check(b.input_len == input.len() as u64, "its input is not the length it says")?;
    check(is_canonical(input), "its input is not canonical JSON")?;
    check(input_hash(input) == b.input_hash, "its input is not the one its hash binds")?;
    Ok(())
}

/// `well_formed_request` without the input: for a request whose input a redacted bundle leaves out.
pub fn well_formed_fields(r: &Signed<ApprovalRequest>) -> Result<(), String> {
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
    check(b.input_len <= MAX_INPUT_BYTES as u64, "its input is larger than the gate takes")?;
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

/// An allow's passkey confirmation as the gate checked it: the proof (the record's bytes and the assertion), and the
/// passkey bound to the approver then. `huddle approvals verify` checks the assertion again with that key, and that the
/// record names exactly this request, its input, the grant and the approver's machine.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PasskeySeen {
    pub proof: crate::passkey::Proof,
    /// The passkey's SubjectPublicKeyInfo (base64url), its algorithm and the `user.id` it was made with.
    pub key: String,
    pub alg: i64,
    pub user_id: String,
    /// The team's confirm origin the record was made for.
    pub origin: String,
}

/// Why `seen` does not confirm the allow `a` of `req` (whose input is `input`, when the bundle has it), if it does not.
pub fn passkey_fault(
    domain: &str,
    req: &ApprovalRequest,
    input: Option<&str>,
    a: &Signed<ApprovalAnswer>,
    seen: &PasskeySeen,
) -> Option<String> {
    use crate::passkey;
    let check = || -> Result<(), String> {
        let bytes = passkey::unb64(&seen.proof.record, passkey::MAX_RECORD, "record")?;
        let r = passkey::parse_record(&bytes)?;
        let s = |v: &serde_json::Value| v.as_str().map(str::to_string);
        let w = &r["what"];
        let want = |ok: bool, why: &str| if ok { Ok(()) } else { Err(why.to_string()) };
        want(r["action"] == "approval-allow", "its record is not of an allow")?;
        want(s(&w["request"]).as_deref() == Some(req.id.as_str()), "its record names another request")?;
        want(s(&w["request_hash"]) == Some(request_hash(domain, req)), "its record names another request hash")?;
        want(s(&w["request_nonce"]).as_deref() == Some(req.nonce.as_str()), "its record names another request nonce")?;
        want(s(&w["grant"]).as_deref() == Some(a.body.grant.as_str()), "its record names another grant")?;
        want(s(&r["person"]).as_deref() == Some(a.body.approver.as_str()), "its record names another person")?;
        want(s(&r["from"]["endpoint"]) == Some(a.by.to_string()), "its record names another approver machine")?;
        want(s(&r["rp"]).as_deref() == Some(seen.origin.as_str()), "its record is for another confirm origin")?;
        if let Some(i) = input {
            want(s(&w["input_sha256"]) == Some(passkey::sha256_hex(i.as_bytes())), "its record is of another input")?;
        }
        let key = passkey::unb64(&seen.key, passkey::MAX_KEY, "key")?;
        let bound = passkey::Bound {
            credential: seen.proof.assertion.id.clone(),
            user_id: seen.user_id.clone(),
            alg: seen.alg,
            key,
        };
        passkey::check_proof(&seen.proof, &bytes, passkey::CONFIRM_LABEL, &seen.origin, &[bound])
    };
    check().err()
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
        /// The passkey confirmation an allow from a computer without a screen carried, and the passkey the gate checked
        /// it against (see `passkey`). Left out when there was none, so rows written before it keep their bytes.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        passkey: Option<Box<PasskeySeen>>,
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
    Withdrawn {
        /// Written at the daemon's next start for a request it was waiting on when it stopped. Left out when false,
        /// so rows written before it existed keep their bytes.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        abandoned: bool,
    },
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
    /// A call a rule that waits for the session's own person gated: the gate let Claude Code ask that person itself
    /// (`mode`, its permission mode then). What they answered is Claude Code's, and is not seen here.
    AskedHere {
        tool: String,
        input_hash: String,
        project: String,
        rule: String,
        mode: String,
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
    /// The gate's entries in the agents' user settings, as the settings watch read them, when they changed.
    Settings {
        settings: Vec<SettingsSeen>,
    },
    /// The same, every `HEARTBEAT_SECS` while a policy exists: the daemon was running.
    Heartbeat {
        settings: Vec<SettingsSeen>,
    },
    /// A call that a post-tool hook reported, that a policy here matches, and that the gate made no request for: the
    /// pre-tool hook did not run for it (a bypass mode, hooks taken out), or the gate was off (`gate_off`).
    Ungated {
        tool: String,
        input_hash: String,
        project: String,
        rule: String,
        failed: bool,
        gate_off: bool,
        /// The policy that gates it had been cleared (`huddle gate clear`) when it ran. Left out when false, so rows
        /// written before it existed keep their bytes.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        policy_cleared: bool,
    },
    /// Who may send prompts into a hosted session changed (a joined session, `daemon::drive`). `driver` None: the
    /// host. why: pass | take | take-revoke | left | replaced | grant-ended | session-ended | host-ended | restart.
    DriverChange {
        session: String,
        driver: Option<String>,
        machine: Option<EndpointId>,
        grant: Option<String>,
        epoch: u64,
        mode: String,
        why: String,
    },
    /// A guest's input released into the hosted session: the guest's signed input, its text (left out by `--redact`),
    /// how it went in ("forward": the host ran `huddle turn`; "direct": this daemon posted it), and the evidence for
    /// the grant it was sent under. `evidence.approver_entry` holds the guest machine's entry, `gate_entry` the host's.
    GuestTurn {
        turn: Signed<crate::joined::GuestInput>,
        input: Option<String>,
        release: String,
        evidence: Evidence,
    },
    /// A driver's prompt this machine refused or dropped, and why.
    GuestTurnRefused {
        turn: Signed<crate::joined::GuestInput>,
        why: String,
    },
    /// A released prompt this machine could not write into the session.
    GuestTurnFailed {
        why: String,
    },
    /// On a guest's machine: an input it signed and sent to a host.
    GuestSent {
        turn: Signed<crate::joined::GuestInput>,
        input: Option<String>,
    },
    /// On a guest's machine: what the host's machine said finally became of an input it sent.
    GuestOutcome {
        state: String,
        note: String,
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

/// A row's body as its hash covers it: with the tool call's `input` (request and received rows) left out, so that a
/// redacted bundle keeps every hash and seal. The input is bound all the same, through the signed request's
/// `input_hash`, which `verify_bundle` checks against the input wherever the bundle holds it.
pub fn sealed_body(body: &str) -> String {
    match serde_json::from_str::<Value>(body) {
        Ok(Value::Object(mut o)) if o.get("input").is_some_and(|i| !i.is_null()) => {
            o.insert("input".into(), Value::Null);
            canonical_json(&Value::Object(o))
        }
        _ => body.to_string(),
    }
}

/// The hash a row's columns give.
pub fn row_hash_of(r: &RecordRow) -> String {
    row_hash(
        &r.team,
        r.seq,
        &r.kind,
        r.at,
        r.request.as_deref(),
        r.session.as_deref(),
        r.call.as_deref(),
        &sealed_body(&r.body),
        &r.prev,
    )
}

// Export and offline checks: `huddle approvals export` and `huddle approvals verify`.

/// What a bundle's `kind` says.
pub const BUNDLE_KIND: &str = "huddle-approval-record";

/// The last row of a record when it was exported: signed with `HEAD_KIND` under the team of the export, so rows cut
/// from the end show.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RecordHead {
    pub v: u32,
    /// 0 for an empty record.
    pub seq: u64,
    /// `GENESIS` for an empty record.
    pub hash: String,
    pub exported_at: i64,
}

/// One machine's approval record, as `huddle approvals export` writes it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Bundle {
    pub v: u32,
    /// `BUNDLE_KIND`.
    pub kind: String,
    /// The machine whose key seals the rows.
    pub machine: EndpointId,
    pub person: String,
    pub exported_at: i64,
    /// The team now, without its link, invites, projects or sign-in proofs (`TeamState::without_secrets`).
    pub team: Option<TeamState>,
    pub rows: Vec<RecordRow>,
    pub head: Option<Signed<RecordHead>>,
}

/// The team a bundle may carry: who is in it, and nothing that lets anyone in.
pub fn bundle_team(t: &TeamState) -> TeamState {
    let mut t = t.without_secrets();
    t.attestations.clear();
    t
}

/// The bundle with every tool call's input taken out (`--redact`). Hashes and seals still hold (`sealed_body`).
pub fn redact(b: &mut Bundle) {
    for r in &mut b.rows {
        if let Ok(Value::Object(mut o)) = serde_json::from_str::<Value>(&r.body)
            && o.get("input").is_some_and(|i| !i.is_null())
        {
            o.insert("input".into(), Value::Null);
            r.body = canonical_json(&Value::Object(o));
        }
    }
}

#[derive(Debug, Clone, Default)]
pub struct VerifyOpts {
    /// Report findings and counts only of rows from this time on (ms). The chain is checked whole all the same.
    pub since: Option<i64>,
    /// Warnings fail too.
    pub strict: bool,
    /// Approvers' own bundles, to compare with.
    pub witnesses: Vec<Bundle>,
    /// The team the verifier knows: its id and founder. Rows and evidence of any other team fail.
    pub team: Option<(String, EndpointId)>,
    /// Approvers' machine keys the verifier knows from elsewhere (`--approver NAME=KEY`): an answer in a pinned
    /// person's name signed by any other key fails.
    pub approvers: Vec<(String, EndpointId)>,
    /// Guests' machine keys the verifier knows from elsewhere (`--guest NAME=KEY`): a guest turn in a pinned person's
    /// name signed by any other key fails.
    pub guests: Vec<(String, EndpointId)>,
}

/// One guest turn in the record, and what ties its signing key to the guest's name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GuestTurnSeen {
    pub seq: u64,
    /// The input's id.
    pub turn: String,
    pub guest: String,
    /// The full machine key that signed it.
    pub machine: EndpointId,
    /// "suggest" or "drive".
    pub role: String,
    /// "forward" or "direct".
    pub release: String,
    /// `pinned` (`--guest`), `witness` (in that machine's own bundle) or `evidence`.
    pub identity: String,
    /// The record holds a `guest_turn_failed` row for it: released, but its write into the session failed.
    #[serde(default)]
    pub failed: bool,
}

/// One allow in the record, and what ties its signing key to the approver's name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AllowSeen {
    pub seq: u64,
    pub request: String,
    pub approver: String,
    /// The full machine key that signed it.
    pub machine: EndpointId,
    /// `pinned` (a key given with `--approver`), `witness` (in that machine's own bundle, given with `--witness`) or
    /// `evidence` (only the record's own roster evidence names it: the gate's owner chose that evidence).
    pub identity: String,
    /// The passkey that confirmed it, when it came from a computer without a screen: its credential id. Checked again.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub passkey: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Finding {
    pub seq: Option<u64>,
    pub request: Option<String>,
    pub check: String,
    pub detail: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Counts {
    pub requests: u64,
    pub allowed: u64,
    pub refused: u64,
    pub timed_out: u64,
    pub no_approver: u64,
    pub withdrawn: u64,
    pub ran: u64,
    pub ran_changed: u64,
    pub ran_after_deny: u64,
    pub ungated: u64,
    pub gate_off_periods: u64,
    #[serde(default)]
    pub guest_turns: u64,
    #[serde(default)]
    pub guest_forward: u64,
    #[serde(default)]
    pub guest_direct: u64,
    #[serde(default)]
    pub guest_refused: u64,
    #[serde(default)]
    pub guest_failed: u64,
    #[serde(default)]
    pub driver_changes: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct VerifyReport {
    pub ok: bool,
    pub rows: u64,
    pub checked_since: Option<i64>,
    pub failures: Vec<Finding>,
    pub warnings: Vec<Finding>,
    pub counts: Counts,
    /// The team the bundle says it is of: its id and founder, in full.
    #[serde(default)]
    pub team: Option<(String, EndpointId)>,
    /// Every allow in the span, with its signer in full.
    #[serde(default)]
    pub allows: Vec<AllowSeen>,
    /// Every guest turn in the span, with its signer in full.
    #[serde(default)]
    pub guest_turns: Vec<GuestTurnSeen>,
}

/// Findings as they are found: each with the time of its row, and whether `since` may leave it out.
struct Findings {
    since: Option<i64>,
    failures: Vec<Finding>,
    warnings: Vec<Finding>,
}

impl Findings {
    /// Whether a row at `at` is in the span reported.
    fn in_span(&self, at: i64) -> bool {
        self.since.is_none_or(|s| at >= s)
    }

    fn put(&mut self, fail: bool, always: bool, row: Option<&RecordRow>, check: &str, detail: String) {
        if !always
            && let Some(r) = row
            && !self.in_span(r.at)
        {
            return;
        }
        let f = Finding {
            seq: row.map(|r| r.seq),
            request: row.and_then(|r| r.request.clone()),
            check: check.into(),
            detail,
        };
        if fail { self.failures.push(f) } else { self.warnings.push(f) }
    }

    fn fail(&mut self, row: &RecordRow, check: &str, detail: impl Into<String>) {
        self.put(true, false, Some(row), check, detail.into());
    }

    fn warn(&mut self, row: &RecordRow, check: &str, detail: impl Into<String>) {
        self.put(false, false, Some(row), check, detail.into());
    }
}

/// V1 and V2: every row sealed by the bundle's machine, the head signed and naming the last row, one unbroken chain
/// from row 1, every hash as the columns give it. Never limited by `since`.
fn check_chain(b: &Bundle, f: &mut Findings, label: &str) {
    let fail = |f: &mut Findings, row: Option<&RecordRow>, check: &str, detail: String| {
        f.put(true, true, row, check, format!("{label}{detail}"));
    };
    if b.v != 1 || b.kind != BUNDLE_KIND {
        fail(f, None, "bundle", "it is not an approval record bundle this build reads".into());
    }
    let mut prev = GENESIS.to_string();
    let mut expected = 1u64;
    for r in &b.rows {
        let seal =
            Signed { body: RowSeal { v: 1, seq: r.seq, hash: r.hash.clone() }, by: b.machine, sig: r.sig.clone() };
        if !seal.verify(&r.team, RECORD_KIND) {
            fail(f, Some(r), "seal", "its seal is not the machine's signature over its seq and hash".into());
        }
        if r.seq != expected {
            fail(
                f,
                Some(r),
                "chain",
                format!("row {} follows row {}: rows are missing or out of order", r.seq, expected - 1),
            );
        }
        if r.prev != prev {
            fail(f, Some(r), "chain", "its prev is not the previous row's hash".into());
        }
        if row_hash_of(r) != r.hash {
            fail(f, Some(r), "hash", "its hash does not match its columns: the row was changed".into());
        }
        if !is_canonical(&r.body)
            || serde_json::from_str::<RecordBody>(&r.body).map(|b| b.kind()).ok().as_deref() != Some(r.kind.as_str())
        {
            fail(f, Some(r), "body", "its body is not a row body of its kind".into());
        }
        prev = r.hash.clone();
        expected = r.seq.saturating_add(1);
    }
    let (last_seq, last_hash) = b.rows.last().map_or((0, GENESIS.to_string()), |r| (r.seq, r.hash.clone()));
    match (&b.head, &b.team) {
        (Some(h), Some(t)) => {
            if !(h.by == b.machine && h.verify(&grant::domain(t), HEAD_KIND)) {
                fail(f, None, "head", "its head is not signed by the machine under the bundle's team".into());
            } else if h.body.seq != last_seq || h.body.hash != last_hash || h.body.exported_at != b.exported_at {
                fail(
                    f,
                    None,
                    "head",
                    format!(
                        "its signed head names row {}, but the last row is {last_seq}: rows were cut or added",
                        h.body.seq
                    ),
                );
            }
        }
        (None, Some(_)) => fail(f, None, "head", "it has no signed head".into()),
        (_, None) => {
            f.put(false, true, None, "head", format!("{label}the machine was in no team at export: no head to check"))
        }
    }
}

/// V1 and V2 alone, for `huddle doctor`: the failures, in row order.
pub fn chain_failures(b: &Bundle) -> Vec<Finding> {
    let mut f = Findings { since: None, failures: Vec::new(), warnings: Vec::new() };
    check_chain(b, &mut f, "");
    f.failures
}

/// The admissions on the way from the founder, and the three member entries: signed, admitted back to the founder,
/// active. `TeamState::may_take` (who may give a person's name to a machine) is not checked: it depends on which
/// other machines held the name at the time, which the evidence, chosen by the gate's owner, cannot show. Keys pinned
/// with `VerifyOpts::approvers` and witness bundles are the check for who an approver's machine is.
fn check_entries(e: &Evidence) -> Result<(), String> {
    let id = &e.team_id;
    let mut admitted: HashSet<EndpointId> = HashSet::new();
    loop {
        let before = admitted.len();
        for a in &e.admissions {
            let ep = a.body.endpoint;
            if admitted.contains(&ep) || !a.body.active || !a.verify(id, "member") {
                continue;
            }
            let vouched = if a.by == ep { ep == e.founder } else { admitted.contains(&a.by) };
            if vouched {
                admitted.insert(ep);
            }
        }
        if admitted.len() == before {
            break;
        }
    }
    for (what, m) in [("approver's", &e.approver_entry), ("grantor's", &e.grantor_entry), ("gate's", &e.gate_entry)] {
        check(m.verify(id, "member"), &format!("the {what} member entry does not verify"))?;
        check(
            admitted.contains(&m.body.endpoint),
            &format!("the {what} machine is not admitted back to the founder by the admissions the record holds"),
        )?;
        check(
            admitted.contains(&m.by) && !(m.by == m.body.endpoint && m.by != e.founder),
            &format!("the {what} member entry is not signed by an admitted machine"),
        )?;
        check(m.body.active, &format!("the {what} machine was not active"))?;
    }
    Ok(())
}

/// The machines of `person` a project entry holds: those it pins, and those they admitted for the same person.
fn project_machines(e: &Evidence, pins: &[EndpointId], person: &str) -> HashSet<EndpointId> {
    let mut set: HashSet<EndpointId> = pins.iter().copied().collect();
    loop {
        let before = set.len();
        for a in &e.admissions {
            if a.by != a.body.endpoint && a.body.person == person && set.contains(&a.by) {
                set.insert(a.body.endpoint);
            }
        }
        if set.len() == before {
            return set;
        }
    }
}

/// Grant rules 1 to 11 (`grant::may_use`) at `at`, the gate's clock when it took the answer, from what the answer row
/// holds. Rule 2 (revoked) cannot be known offline past what the gate had received, and rule 12 is not checked.
pub fn check_grant_at(e: &Evidence, req: &ApprovalRequest, a: &ApprovalAnswer, at: i64) -> Result<(), String> {
    let g = &e.grant;
    let gb = &g.body;
    let domain = crate::verify::team_key(&e.team_id, &e.founder);
    let (ae, gre, ge) = (&e.approver_entry.body, &e.grantor_entry.body, &e.gate_entry.body);
    check(gb.id == a.grant, "the grant in the row is not the one the answer names")?;
    check(
        gb.right == Right::Approve && gb.grantee == a.approver && ae.person == a.approver,
        "rule 1: the grant is not an approve grant for the approver",
    )?;
    check(at < grant::effective_expiry(gb, e.grant_received_at), "rule 3: the grant had ended at decided_at")?;
    check(
        gb.issued_at <= e.grant_received_at.saturating_add(grant::SKEW_MS),
        "rule 4: the grant was issued later than it arrived",
    )?;
    check(grant::well_formed(g) && g.verify(&domain, grant::KIND), "rule 5: the grant's signature does not match")?;
    check(
        g.by == gre.endpoint && gre.person == gb.grantor && gre.active,
        "rule 6: the grant is not signed by an active machine of the grantor",
    )?;
    check(
        gb.grantor == req.owner && ge.person == gb.grantor && ge.endpoint == req.origin && ge.active,
        "rule 7: the grantor is not the session's owner on the gate machine",
    )?;
    check(
        gb.session.as_ref().is_none_or(|s| s.origin == req.origin && s.session == req.session),
        "rule 8: the grant covers another session",
    )?;
    check(ae.active && ae.person == a.approver, "rule 9: the approver's machine was not an active one of theirs")?;
    check(
        gb.to.iter().any(|p| p.endpoint == ae.endpoint && p.entry == ae.ts),
        "rule 10: the grant does not pin the approver's machine with that member entry",
    )?;
    let p = e.project.as_ref().ok_or("rule 11: the row holds no project entry")?;
    let pb = &p.body;
    check(p.verify(&e.team_id, "project"), "rule 11: the project entry's signature does not match")?;
    check(pb.project == gb.project && pb.project == req.project, "rule 11: the project entry is another project")?;
    // Only an admin's machine signs a project entry. Offline, the admins are this entry's, not the replaced one's.
    check(
        pb.admins.iter().any(|a| pb.members.get(a).is_some_and(|pins| project_machines(e, pins, a).contains(&p.by))),
        "rule 11: the project entry is not signed by a machine of one of its admins",
    )?;
    check(!pb.archived, "rule 11: the project was archived")?;
    let repo = req.repo.as_deref().map(crate::project::repo_key);
    check(
        pb.repos.iter().any(|r| r == crate::project::EVERY || Some(r) == repo.as_ref()),
        "rule 11: the project does not list the session's repository",
    )?;
    let holds = |person: &str, m: &EndpointId| {
        pb.members.get(person).is_some_and(|pins| project_machines(e, pins, person).contains(m))
    };
    check(
        holds(&a.approver, &ae.endpoint) && holds(&req.owner, &req.origin),
        "rule 11: the project does not hold both machines",
    )?;
    Ok(())
}

/// Grant rules 1 to 11, as `check_grant_at` checks them for an answer, for a guest turn at `at`, the host's clock when
/// it released the turn: the grant is a drive grant (a prompt) or a watch-full grant (a suggestion) to the guest from
/// the host, signed by an active machine of the host's, pinning the guest's machine, for the session and repository
/// the input names, in a project that holds both machines. Rule 2 (revoked) and rule 12 are not checked.
pub fn check_guest_grant_at(e: &Evidence, turn: &Signed<crate::joined::GuestInput>, at: i64) -> Result<(), String> {
    let t = &turn.body;
    let g = &e.grant;
    let gb = &g.body;
    let domain = crate::verify::team_key(&e.team_id, &e.founder);
    let (ge_, gre, he) = (&e.approver_entry.body, &e.grantor_entry.body, &e.gate_entry.body);
    let right = match t.role {
        crate::joined::Role::Drive => Right::Drive,
        crate::joined::Role::Suggest => Right::WatchFull,
    };
    check(gb.id == t.grant, "the grant in the row is not the one the turn names")?;
    check(
        gb.right == right && gb.grantee == t.guest && ge_.person == t.guest,
        "rule 1: the grant does not give the guest the right this turn needs",
    )?;
    check(
        at < grant::effective_expiry(gb, e.grant_received_at),
        "rule 3: the grant had ended when the turn was released",
    )?;
    check(
        gb.issued_at <= e.grant_received_at.saturating_add(grant::SKEW_MS),
        "rule 4: the grant was issued later than it arrived",
    )?;
    check(grant::well_formed(g) && g.verify(&domain, grant::KIND), "rule 5: the grant's signature does not match")?;
    check(
        g.by == gre.endpoint && gre.person == gb.grantor && gre.active,
        "rule 6: the grant is not signed by an active machine of the grantor",
    )?;
    check(
        gb.grantor == t.host && he.person == gb.grantor && he.endpoint == t.origin && he.active,
        "rule 7: the grantor is not the session's host on the host's machine",
    )?;
    check(
        gb.session.as_ref().is_none_or(|s| s.origin == t.origin && s.session == t.session),
        "rule 8: the grant covers another session",
    )?;
    check(ge_.active && ge_.person == t.guest, "rule 9: the guest's machine was not an active one of theirs")?;
    check(
        gb.to.iter().any(|p| p.endpoint == ge_.endpoint && p.entry == ge_.ts),
        "rule 10: the grant does not pin the guest's machine with that member entry",
    )?;
    let p = e.project.as_ref().ok_or("rule 11: the row holds no project entry")?;
    let pb = &p.body;
    check(p.verify(&e.team_id, "project"), "rule 11: the project entry's signature does not match")?;
    check(pb.project == gb.project, "rule 11: the project entry is another project")?;
    check(
        pb.admins.iter().any(|a| pb.members.get(a).is_some_and(|pins| project_machines(e, pins, a).contains(&p.by))),
        "rule 11: the project entry is not signed by a machine of one of its admins",
    )?;
    check(!pb.archived, "rule 11: the project was archived")?;
    let repo = t.repo.as_deref().map(crate::project::repo_key);
    check(
        pb.repos.iter().any(|r| r == crate::project::EVERY || Some(r) == repo.as_ref()),
        "rule 11: the project does not list the session's repository",
    )?;
    let holds = |person: &str, m: &EndpointId| {
        pb.members.get(person).is_some_and(|pins| project_machines(e, pins, person).contains(m))
    };
    check(
        holds(&t.guest, &ge_.endpoint) && holds(&t.host, &t.origin),
        "rule 11: the project does not hold both machines",
    )?;
    Ok(())
}

/// V9 for one witness: its own chain, then whether it and `b` tell the same story of every request `b`'s machine sent
/// it. Findings carry the time of the row they are about, for `since`.
pub fn compare_witness(b: &Bundle, w: &Bundle, since: Option<i64>) -> (Vec<Finding>, Vec<Finding>) {
    let label = format!("witness {}: ", w.machine.fmt_short());
    let mut f = Findings { since, failures: Vec::new(), warnings: Vec::new() };
    check_chain(w, &mut f, &label);
    // Who the witness is, by its own copy of the team: its machine must be its person's there, and that copy must be
    // of the record's team.
    let wteam = w.team.as_ref();
    if wteam.and_then(|t| t.member(&w.machine)).is_none_or(|m| m.person != w.person) {
        f.put(
            true,
            true,
            None,
            "witness",
            format!("{label}its own team copy does not hold its machine as {}", w.person),
        );
    }
    let same_team = match (wteam, b.team.as_ref()) {
        (Some(x), Some(y)) => x.id == y.id && x.founder == y.founder,
        _ => false,
    };
    if !same_team {
        f.put(true, true, None, "witness", format!("{label}it is not of the record's team"));
    }
    // Every answer in the record checked against the witness's copy of the team: a key that copy holds as another
    // person's, or as nobody's, cannot have answered in the approver's name.
    for r in &b.rows {
        let Ok(RecordBody::Answer { answer, .. }) = serde_json::from_str::<RecordBody>(&r.body) else { continue };
        let ab = &answer.body;
        let held = wteam.filter(|_| same_team).and_then(|t| t.member(&answer.by)).map(|m| m.person.clone());
        let key = answer.by;
        if ab.approver == w.person && answer.by != w.machine {
            match held.as_deref() {
                Some(p) if p == w.person => f.warn(
                    r,
                    "witness",
                    format!(
                        "{label}{}'s answer was signed by another of their machines ({key}): give that machine's \
                         bundle too to check it",
                        w.person
                    ),
                ),
                _ => f.fail(
                    r,
                    "witness",
                    format!(
                        "{label}the records disagree: the answer is in {}'s name, but {key} signed it, which {}'s own \
                         team copy does not hold as theirs",
                        w.person, w.person
                    ),
                ),
            }
        } else if same_team && ab.approver != w.person {
            match held.as_deref() {
                Some(p) if p == ab.approver => {}
                Some(p) => f.fail(
                    r,
                    "witness",
                    format!(
                        "{label}the answer is in {}'s name, but the witness's team holds {key} as {p}'s",
                        ab.approver
                    ),
                ),
                None => f.warn(
                    r,
                    "witness",
                    format!(
                        "{label}the witness's copy of the team does not hold {key}, which signed {}'s answer",
                        ab.approver
                    ),
                ),
            }
        }
    }
    let mut requests: HashSet<&str> = HashSet::new();
    let mut settled: HashSet<&str> = HashSet::new();
    for r in &b.rows {
        let Some(id) = r.request.as_deref() else { continue };
        match r.kind.as_str() {
            "request" => {
                requests.insert(id);
            }
            "answer" | "answer_rejected" | "timeout" | "withdrawn" => {
                settled.insert(id);
            }
            _ => {}
        }
    }
    let mut answered: Vec<&Signed<ApprovalAnswer>> = Vec::new();
    let mut witness_rows: Vec<(&RecordRow, Signed<ApprovalAnswer>)> = Vec::new();
    for r in &w.rows {
        if let Ok(RecordBody::Answered { answer, .. }) = serde_json::from_str::<RecordBody>(&r.body) {
            witness_rows.push((r, answer));
        }
    }
    for (r, a) in &witness_rows {
        answered.push(a);
        if a.body.origin != b.machine || a.by != w.machine {
            continue;
        }
        let id = a.body.request.as_str();
        let detail = if !requests.contains(id) {
            Some(format!(
                "the records disagree: {} answered request {id}, which this record does not hold",
                a.body.approver
            ))
        } else if !settled.contains(id) {
            Some(format!(
                "the records disagree: {} answered request {id}, and this record holds no answer, rejection, timeout or \
                 withdrawal for it",
                a.body.approver
            ))
        } else {
            None
        };
        if let Some(d) = detail
            && since.is_none_or(|s| r.at >= s)
        {
            f.failures.push(Finding {
                seq: None,
                request: Some(id.into()),
                check: "witness".into(),
                detail: format!("{label}{d}"),
            });
        }
    }
    for r in &b.rows {
        let Ok(RecordBody::Answer { answer, .. }) = serde_json::from_str::<RecordBody>(&r.body) else { continue };
        if answer.body.decision != Decision::Allow || answer.by != w.machine || !f.in_span(r.at) {
            continue;
        }
        if !answered.iter().any(|x| **x == answer) {
            f.fail(
                r,
                "witness",
                format!(
                    "{label}the records disagree: the approver's record holds no answered row with this signed allow"
                ),
            );
        }
    }
    // Guest turns: each one the witness's machine signed must be one it sent and was not told was kept out, and each
    // it was told was released must be in the record.
    let mut sent: Vec<Signed<crate::joined::GuestInput>> = Vec::new();
    let mut told_released: Vec<(&RecordRow, String)> = Vec::new();
    let mut last_told: HashMap<String, String> = HashMap::new();
    for r in &w.rows {
        match serde_json::from_str::<RecordBody>(&r.body) {
            Ok(RecordBody::GuestSent { turn, .. }) => sent.push(turn),
            Ok(RecordBody::GuestOutcome { state, .. }) => {
                if let Some(id) = r.request.clone() {
                    if state == "released" {
                        told_released.push((r, id.clone()));
                    }
                    last_told.insert(id, state);
                }
            }
            _ => {}
        }
    }
    let failed_here: HashSet<String> = b
        .rows
        .iter()
        .filter(|r| matches!(serde_json::from_str::<RecordBody>(&r.body), Ok(RecordBody::GuestTurnFailed { .. })))
        .filter_map(|r| r.request.clone())
        .collect();
    let mut in_record: HashSet<String> = HashSet::new();
    for r in &b.rows {
        let Ok(RecordBody::GuestTurn { turn, .. }) = serde_json::from_str::<RecordBody>(&r.body) else { continue };
        in_record.insert(turn.body.id.clone());
        if turn.by != w.machine || !f.in_span(r.at) {
            continue;
        }
        if !sent.contains(&turn) {
            f.fail(
                r,
                "witness",
                format!(
                    "{label}the records disagree: the guest's machine holds no sent row with turn {}",
                    turn.body.id
                ),
            );
        }
        // The guest's machine was told last that this turn did not go in, while this record released it. "failed"
        // agrees with a `guest_turn_failed` row for it here (a direct write that failed after its release row).
        if let Some(state) = last_told.get(&turn.body.id)
            && state != "released"
            && !(state == "failed" && failed_here.contains(&turn.body.id))
        {
            f.fail(
                r,
                "witness",
                format!(
                    "{label}the records disagree: the guest's machine was told turn {} was {state}, but this record \
                     released it",
                    turn.body.id
                ),
            );
        }
    }
    for (r, id) in told_released {
        let origin_is_b = sent.iter().any(|x| x.body.id == id && x.body.origin == b.machine);
        if !origin_is_b || in_record.contains(&id) || !f.in_span(r.at) {
            continue;
        }
        f.failures.push(Finding {
            seq: None,
            request: Some(id.clone()),
            check: "witness".into(),
            detail: format!(
                "{label}the guest's machine was told turn {id} was released, but the host's record has no row for it"
            ),
        });
    }
    (f.failures, f.warnings)
}

/// The gate's agents' settings that say a gated call could run unasked: its entry missing, not set to block on
/// failure, or every hook off.
fn settings_off(s: &[SettingsSeen]) -> Vec<String> {
    let mut out = Vec::new();
    for x in s {
        if x.disable_all_hooks {
            out.push(format!("{}: disableAllHooks is on (hooks reported off)", x.agent));
        } else if !x.entry {
            out.push(format!("{}: the gate's entry is missing (hooks reported off)", x.agent));
        } else if !x.on_failure_block {
            out.push(format!("{}: the gate's entry does not block when the hook fails", x.agent));
        } else if x.exact == Some(false) {
            out.push(format!(
                "{}: the gate's entry is not the one `huddle gate` writes: its command, matcher or timeout was changed \
                 (hooks reported off)",
                x.agent
            ));
        }
    }
    out
}

/// Checks a bundle offline: V1 to V9 (DESIGN.md, "The approval record and `huddle approvals verify`"). Pure: what it
/// knows is in the bundle and the witnesses.
pub fn verify_bundle(b: &Bundle, o: &VerifyOpts, now: i64) -> VerifyReport {
    let mut f = Findings { since: o.since, failures: Vec::new(), warnings: Vec::new() };
    check_chain(b, &mut f, "");
    if b.exported_at > now.saturating_add(grant::SKEW_MS) {
        f.put(false, true, None, "clock", "it says it was exported later than this computer's clock allows".into());
    }
    let domain = b.team.as_ref().map(grant::domain);
    let mut c = Counts::default();
    // (team, project) to the hash of the latest policy row, None once cleared.
    let mut policies: HashMap<(String, String), Option<String>> = HashMap::new();
    let mut requests: HashMap<String, ApprovalRequest> = HashMap::new();
    let mut answers: HashMap<String, u32> = HashMap::new();
    let mut allowed_calls: HashMap<(String, String), u32> = HashMap::new();
    let mut off_since: Option<&RecordRow> = None;
    let mut last: Option<&RecordRow> = None;
    let mut other_teams: BTreeMap<String, (u64, u64)> = BTreeMap::new();
    let gap_ms = 2 * HEARTBEAT_SECS as i64 * 1000;
    let any_policy = |p: &HashMap<(String, String), Option<String>>| p.values().any(Option::is_some);
    let mut allows: Vec<AllowSeen> = Vec::new();
    let mut inputs: HashMap<String, Option<String>> = HashMap::new();
    let mut cleared_since: HashMap<(String, String), &RecordRow> = HashMap::new();
    // Each session's driver, from the driver change rows so far: (person, machine, epoch, mode).
    let mut drivers: HashMap<String, (Option<String>, Option<EndpointId>, u64, String)> = HashMap::new();
    let mut guest_turns: HashMap<String, u32> = HashMap::new();
    let mut turns_seen: Vec<GuestTurnSeen> = Vec::new();
    if let Some((id, founder)) = &o.team
        && b.team.as_ref().is_none_or(|t| t.id != *id || t.founder != *founder)
    {
        f.put(true, true, None, "team pin", "the bundle is not of the team given with --team".into());
    }
    for r in &b.rows {
        let span = f.in_span(r.at);
        if let Some(l) = last
            && any_policy(&policies)
            && r.at - l.at > gap_ms
        {
            f.warn(r, "heartbeat", format!(
                "no row for {} h before this one while a policy existed: the daemon was not running, or rows were cut",
                (r.at - l.at) / 3_600_000
            ));
        }
        last = Some(r);
        if domain.as_deref() != Some(r.team.as_str()) && span {
            other_teams.entry(r.team.clone()).or_insert((r.seq, 0)).1 += 1;
        }
        let Ok(body) = serde_json::from_str::<RecordBody>(&r.body) else { continue };
        match body {
            RecordBody::Policy { project, policy, hash } => {
                let h = policy.as_ref().map(policy_hash);
                if hash != h {
                    f.fail(r, "policy", "the policy row's hash is not its policy's");
                }
                let k = (r.team.clone(), project);
                match (&h, policies.get(&k)) {
                    (None, Some(Some(_))) => {
                        cleared_since.insert(k.clone(), r);
                    }
                    (Some(_), _) => {
                        if let Some(start) = cleared_since.remove(&k) {
                            f.warn(
                                start,
                                "policy cleared",
                                format!(
                                    "the policy of project {} was cleared from row {} to row {}: nothing it covers was \
                                     gated in between",
                                    &k.1[..8.min(k.1.len())],
                                    start.seq,
                                    r.seq
                                ),
                            );
                        }
                    }
                    _ => {}
                }
                policies.insert(k, h);
            }
            RecordBody::Request { request, input, .. } => {
                if span {
                    c.requests += 1;
                }
                let rb = &request.body;
                if !request.verify(&r.team, REQUEST_KIND) {
                    f.fail(r, "request", "its signature does not match");
                }
                if request.by != b.machine || rb.origin != b.machine {
                    f.fail(r, "request", "it is not signed by the gate machine as its origin");
                }
                let formed = match &input {
                    Some(i) => well_formed_request(&request, i),
                    None => {
                        f.warn(r, "binding", "input not in the bundle: binding to the exact input not checked");
                        well_formed_fields(&request)
                    }
                };
                if let Err(why) = formed {
                    f.fail(r, "request", why);
                }
                if r.request.as_deref() != Some(rb.id.as_str())
                    || r.session.as_deref() != Some(rb.session.as_str())
                    || r.call.as_deref() != Some(rb.tool_use_id.as_str())
                {
                    f.fail(r, "request", "the row's columns do not name its request");
                }
                match policies.get(&(r.team.clone(), rb.project.clone())) {
                    Some(Some(h)) if *h == rb.policy_hash => {}
                    _ => f.fail(r, "policy", "policy changed outside `huddle gate`: the request was judged under a policy no policy row before it holds"),
                }
                requests.insert(rb.id.clone(), rb.clone());
                inputs.insert(rb.id.clone(), input.clone());
            }
            RecordBody::Received { request, input, .. } => {
                if let Some(i) = &input
                    && let Err(why) = well_formed_request(&request, i)
                {
                    f.fail(r, "received", why);
                }
            }
            RecordBody::Answer { answer, decided_at, evidence, passkey } => {
                let ab = &answer.body;
                let n = answers.entry(ab.request.clone()).or_insert(0);
                *n += 1;
                if *n > 1 {
                    f.fail(r, "single use", "a second answer row for one request");
                }
                if r.request.as_deref() != Some(ab.request.as_str()) {
                    f.fail(r, "binding", "the row's request column is not the request the answer names");
                }
                let Some(req) = requests.get(&ab.request) else {
                    f.fail(r, "single use", "an answer with no earlier request row");
                    continue;
                };
                if ab.decision == Decision::Allow {
                    let k = allowed_calls.entry((req.session.clone(), req.tool_use_id.clone())).or_insert(0);
                    *k += 1;
                    if *k > 1 {
                        f.fail(r, "single use", "a second allowed answer for one tool call");
                    }
                }
                if span {
                    match ab.decision {
                        Decision::Allow => c.allowed += 1,
                        Decision::Refuse => c.refused += 1,
                    }
                }
                if !(answer.by == evidence.approver_entry.body.endpoint && answer.verify(&r.team, ANSWER_KIND)) {
                    f.fail(r, "approver signature", "the answer is not signed by the approver machine the row names");
                    continue;
                }
                if let Err(why) = check_answer(&r.team, req, &answer, decided_at) {
                    f.fail(r, "binding", why);
                }
                if crate::verify::team_key(&evidence.team_id, &evidence.founder) != r.team {
                    f.fail(r, "roster", "the row's evidence is of another team");
                }
                if let Err(why) = check_entries(&evidence) {
                    f.fail(r, "roster", why);
                }
                if let Some(p) = &passkey {
                    let input = inputs.get(&ab.request).cloned().flatten();
                    if ab.decision != Decision::Allow {
                        f.fail(r, "passkey", "a passkey confirmation kept with an answer that is not an allow");
                    } else if let Some(why) = passkey_fault(&r.team, req, input.as_deref(), &answer, p) {
                        f.fail(r, "passkey", format!("the passkey confirmation kept with it does not hold: {why}"));
                    }
                }
                if let Err(why) = check_grant_at(&evidence, req, ab, decided_at) {
                    f.fail(r, "grant", why);
                }
                if let Some((id, founder)) = &o.team
                    && (evidence.team_id != *id || evidence.founder != *founder)
                {
                    f.fail(r, "team pin", "the row's evidence is not of the team given with --team");
                }
                let pins: Vec<&EndpointId> =
                    o.approvers.iter().filter(|(p, _)| *p == ab.approver).map(|(_, k)| k).collect();
                if !pins.is_empty() && !pins.contains(&&answer.by) {
                    f.fail(
                        r,
                        "approver pin",
                        format!(
                            "the answer is in {}'s name, but {} signed it, which is not a key given for them with \
                             --approver",
                            ab.approver, answer.by
                        ),
                    );
                }
                if ab.decision == Decision::Allow && span {
                    let witnessed = o.witnesses.iter().any(|w| {
                        w.machine == answer.by
                            && w.person == ab.approver
                            && w.rows.iter().any(|x| {
                                matches!(serde_json::from_str::<RecordBody>(&x.body),
                                    Ok(RecordBody::Answered { answer: a, .. }) if a == answer)
                            })
                    });
                    let identity = if pins.contains(&&answer.by) {
                        "pinned"
                    } else if witnessed {
                        "witness"
                    } else {
                        f.warn(
                            r,
                            "identity",
                            format!(
                                "only this record's own roster evidence says {} is {}'s: pin their key with \
                                 --approver or give their bundle with --witness",
                                answer.by, ab.approver
                            ),
                        );
                        "evidence"
                    };
                    allows.push(AllowSeen {
                        seq: r.seq,
                        request: ab.request.clone(),
                        approver: ab.approver.clone(),
                        machine: answer.by,
                        identity: identity.into(),
                        passkey: passkey.as_ref().map(|p| p.proof.assertion.id.clone()),
                    });
                }
            }
            RecordBody::DriverChange { session, driver, machine, epoch, mode, .. } => {
                if span {
                    c.driver_changes += 1;
                }
                drivers.insert(session, (driver, machine, epoch, mode));
            }
            RecordBody::GuestTurnRefused { .. } if span => c.guest_refused += 1,
            RecordBody::GuestTurnFailed { .. } if span => c.guest_failed += 1,
            RecordBody::GuestTurn { turn, input, release, evidence } => {
                let t = &turn.body;
                if span {
                    c.guest_turns += 1;
                    match release.as_str() {
                        "forward" => c.guest_forward += 1,
                        "direct" => c.guest_direct += 1,
                        _ => {}
                    }
                }
                let n = guest_turns.entry(t.id.clone()).or_insert(0);
                *n += 1;
                if *n > 1 {
                    f.fail(r, "single use", "a second guest turn row for one input");
                }
                if !(turn.by == evidence.approver_entry.body.endpoint
                    && turn.verify(&r.team, crate::joined::INPUT_KIND))
                {
                    f.fail(r, "guest signature", "the turn is not signed by the guest machine the row names");
                    continue;
                }
                if t.origin != b.machine || t.host != b.person {
                    f.fail(r, "guest turn", "the turn is for another host or machine than the record's");
                }
                let formed = match &input {
                    Some(i) => crate::joined::well_formed_input(&turn, i),
                    None => {
                        f.warn(r, "binding", "text not in the bundle: binding to the exact text not checked");
                        crate::joined::well_formed_fields(&turn)
                    }
                };
                if let Err(why) = formed {
                    f.fail(r, "binding", why);
                }
                if r.request.as_deref() != Some(t.id.as_str()) || r.session.as_deref() != Some(t.session.as_str()) {
                    f.fail(r, "guest turn", "the row's columns do not name its turn");
                }
                if !matches!(release.as_str(), "forward" | "direct") {
                    f.fail(r, "guest turn", format!("it went in by an unknown way: {release}"));
                }
                if crate::verify::team_key(&evidence.team_id, &evidence.founder) != r.team {
                    f.fail(r, "roster", "the row's evidence is of another team");
                }
                if let Err(why) = check_entries(&evidence) {
                    f.fail(r, "roster", why);
                }
                if let Err(why) = check_guest_grant_at(&evidence, &turn, r.at) {
                    f.fail(r, "grant", why);
                }
                if t.role == crate::joined::Role::Drive {
                    let fits = match drivers.get(&t.session) {
                        Some((Some(p), Some(m), e, mode)) => {
                            *p == t.guest && *m == turn.by && *e == t.epoch && (release != "direct" || mode == "direct")
                        }
                        _ => false,
                    };
                    if !fits {
                        f.fail(
                            r,
                            "driver",
                            format!(
                                "{}'s prompt was released while the record does not show {} as the driver at that \
                                 epoch{}",
                                t.guest,
                                t.guest,
                                if release == "direct" { " in direct mode" } else { "" }
                            ),
                        );
                    }
                }
                if let Some((id, founder)) = &o.team
                    && (evidence.team_id != *id || evidence.founder != *founder)
                {
                    f.fail(r, "team pin", "the row's evidence is not of the team given with --team");
                }
                let pins: Vec<&EndpointId> = o.guests.iter().filter(|(p, _)| *p == t.guest).map(|(_, k)| k).collect();
                if !pins.is_empty() && !pins.contains(&&turn.by) {
                    f.fail(
                        r,
                        "guest pin",
                        format!(
                            "the turn is in {}'s name, but {} signed it, which is not a key given for them with --guest",
                            t.guest, turn.by
                        ),
                    );
                }
                if span {
                    let witnessed = o.witnesses.iter().any(|w| {
                        w.machine == turn.by
                            && w.person == t.guest
                            && w.rows.iter().any(|x| {
                                matches!(serde_json::from_str::<RecordBody>(&x.body),
                                    Ok(RecordBody::GuestSent { turn: s, .. }) if s == turn)
                            })
                    });
                    let identity = if pins.contains(&&turn.by) {
                        "pinned"
                    } else if witnessed {
                        "witness"
                    } else {
                        f.warn(
                            r,
                            "identity",
                            format!(
                                "only this record's own roster evidence says {} is {}'s: pin their key with --guest or \
                                 give their bundle with --witness",
                                turn.by, t.guest
                            ),
                        );
                        "evidence"
                    };
                    turns_seen.push(GuestTurnSeen {
                        seq: r.seq,
                        turn: t.id.clone(),
                        guest: t.guest.clone(),
                        machine: turn.by,
                        role: match t.role {
                            crate::joined::Role::Drive => "drive".into(),
                            crate::joined::Role::Suggest => "suggest".into(),
                        },
                        release: release.clone(),
                        identity: identity.into(),
                        failed: false,
                    });
                }
            }
            RecordBody::Timeout {} if span => c.timed_out += 1,
            RecordBody::NoApprover { .. } if span => c.no_approver += 1,
            RecordBody::Withdrawn { .. } if span => c.withdrawn += 1,
            RecordBody::Ran { .. } if span => c.ran += 1,
            RecordBody::RanChanged { .. } => {
                if span {
                    c.ran_changed += 1;
                }
                f.fail(r, "ran changed", "the call ran with another input than was approved");
            }
            RecordBody::RanAfterDeny { .. } => {
                if span {
                    c.ran_after_deny += 1;
                }
                f.fail(r, "ran after deny", "the call ran though the gate did not allow it");
            }
            RecordBody::Ungated { tool, rule, gate_off, policy_cleared, .. } => {
                if span {
                    c.ungated += 1;
                }
                if policy_cleared && !gate_off {
                    f.warn(
                        r,
                        "ungated",
                        format!("a {tool} call that the rule {rule} gated ran while that policy was cleared"),
                    );
                    continue;
                }
                let why = if gate_off {
                    "the gate was off (`huddle gate off`) when it ran"
                } else {
                    "the pre-tool hook did not ask the gate (a bypass mode, or hooks taken out)"
                };
                f.fail(r, "ungated", format!("a {tool} call that the rule {rule} gates ran with no request: {why}"));
            }
            RecordBody::GateOff { .. } => {
                if off_since.is_none() {
                    off_since = Some(r);
                    if span {
                        c.gate_off_periods += 1;
                    }
                }
            }
            RecordBody::GateOn {} => {
                if let Some(start) = off_since.take() {
                    f.warn(start, "gate off", format!("the gate was off from row {} to row {}", start.seq, r.seq));
                }
            }
            RecordBody::Settings { settings } if off_since.is_none() && any_policy(&policies) => {
                for s in settings_off(&settings) {
                    f.warn(r, "settings", s);
                }
            }
            _ => {}
        }
    }
    if let Some(start) = off_since {
        f.warn(start, "gate off", format!("the gate was off from row {} to the end of the record", start.seq));
    }
    if let Some(l) = last
        && any_policy(&policies)
        && b.exported_at - l.at > gap_ms
    {
        f.warn(
            l,
            "heartbeat",
            format!(
                "no row for {} h after this one while a policy existed, up to the export",
                (b.exported_at - l.at) / 3_600_000
            ),
        );
    }
    for (team, (seq, n)) in other_teams {
        f.warnings.push(Finding {
            seq: Some(seq),
            request: None,
            check: "team".into(),
            detail: format!(
                "{n} rows of another team ({}): roster checks unknown",
                team.split('/').next().unwrap_or_default()
            ),
        });
    }
    // A turn whose write failed after its release row was written.
    for r in &b.rows {
        if let Ok(RecordBody::GuestTurnFailed { .. }) = serde_json::from_str::<RecordBody>(&r.body) {
            for t in turns_seen.iter_mut().filter(|t| r.request.as_deref() == Some(t.turn.as_str())) {
                t.failed = true;
            }
        }
    }
    for w in &o.witnesses {
        let (fails, warns) = compare_witness(b, w, o.since);
        f.failures.extend(fails);
        f.warnings.extend(warns);
    }
    f.failures.sort_by_key(|x| x.seq);
    f.warnings.sort_by_key(|x| x.seq);
    let ok = f.failures.is_empty() && !(o.strict && !f.warnings.is_empty());
    VerifyReport {
        ok,
        rows: b.rows.len() as u64,
        checked_since: o.since,
        failures: f.failures,
        warnings: f.warnings,
        counts: c,
        team: b.team.as_ref().map(|t| (t.id.clone(), t.founder)),
        allows,
        guest_turns: turns_seen,
    }
}

/// What `huddle approvals verify` cannot check, in plain words.
pub const NOT_CHECKED: &str = "Not checked: grant rule 12 (whether the approver's machine could see the session under \
     the team's scope at that time); revokes the gate never received; whether the record is complete (its owner holds \
     the key and can delete it, or rebuild and reseal the chain: a witness bundle from each approver catches that for \
     answered requests); which machine is an approver's, for allows whose key is neither given with --approver nor \
     found in a --witness bundle (the record's own evidence names it, and its owner chose that evidence); and the \
     gate's clock, whose word every time is. For guest turns: whether Claude Code received a released text as sent, \
     what it did with it and which tool calls it caused; who at the host's computer ran `huddle turn`.";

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

    // `verify_bundle`, over real records: alex's gate and bob's approver as two test daemons (`daemon::record_fixture`).

    use crate::daemon::record_fixture::{Extra, Scenario, scenario};

    fn verify(b: &Bundle) -> VerifyReport {
        verify_bundle(b, &VerifyOpts::default(), b.exported_at)
    }

    fn with_witness(s: &Scenario, b: &Bundle) -> VerifyReport {
        let o = VerifyOpts { witnesses: vec![s.approver.clone()], ..Default::default() };
        verify_bundle(b, &o, b.exported_at)
    }

    /// (seq, check) of each failure.
    fn failed(r: &VerifyReport) -> Vec<(Option<u64>, String)> {
        r.failures.iter().map(|f| (f.seq, f.check.clone())).collect()
    }

    fn body(r: &RecordRow) -> RecordBody {
        serde_json::from_str(&r.body).unwrap()
    }

    fn set_body(r: &mut RecordRow, b: &RecordBody) {
        r.body = canonical_json(&serde_json::to_value(b).unwrap());
    }

    /// The index of the `n`th row of `kind`.
    fn nth(b: &Bundle, kind: &str, n: usize) -> usize {
        b.rows.iter().enumerate().filter(|(_, r)| r.kind == kind).nth(n).unwrap().0
    }

    /// What the gate machine's owner can do with its key: number the rows again from 1, chain and seal them, and sign
    /// a new head.
    fn reseal(b: &mut Bundle, key: &SecretKey) {
        let mut prev = GENESIS.to_string();
        for (i, r) in b.rows.iter_mut().enumerate() {
            r.seq = i as u64 + 1;
            r.prev = prev.clone();
            r.hash = row_hash_of(r);
            r.sig = Signed::new(RowSeal { v: 1, seq: r.seq, hash: r.hash.clone() }, key, &r.team, RECORD_KIND).sig;
            prev = r.hash.clone();
        }
        let last = b.rows.last().unwrap();
        let head = RecordHead { v: 1, seq: last.seq, hash: last.hash.clone(), exported_at: b.exported_at };
        b.head = Some(Signed::new(head, key, &grant::domain(b.team.as_ref().unwrap()), HEAD_KIND));
    }

    #[tokio::test]
    async fn a_clean_record_verifies() {
        let s = scenario(Extra::default()).await;
        let r = verify(&s.gate);
        // Alone, each allow's signer is named only by the record's own evidence: a warning per allow.
        assert!(r.ok && r.failures.is_empty(), "{r:#?}");
        assert!(r.warnings.len() == 2 && r.warnings.iter().all(|w| w.check == "identity"), "{r:#?}");
        assert!(r.allows.iter().all(|a| a.identity == "evidence" && a.machine == s.approver.machine), "{r:#?}");
        assert_eq!(r.rows, s.gate.rows.len() as u64);
        let c = &r.counts;
        assert_eq!((c.requests, c.allowed, c.refused, c.ran, c.ungated), (3, 2, 1, 1, 0));
        let r = with_witness(&s, &s.gate);
        assert!(r.ok && r.failures.is_empty() && r.warnings.is_empty(), "{r:#?}");
        assert!(r.allows.len() == 2 && r.allows.iter().all(|a| a.identity == "witness"), "{r:#?}");
        // With bob's key and the team pinned: nothing to warn of either.
        let t = s.gate.team.as_ref().unwrap();
        let o = VerifyOpts {
            team: Some((t.id.clone(), t.founder)),
            approvers: vec![("bob".into(), s.approver.machine)],
            ..Default::default()
        };
        let r = verify_bundle(&s.gate, &o, s.gate.exported_at);
        assert!(r.ok && r.warnings.is_empty() && r.allows.iter().all(|a| a.identity == "pinned"), "{r:#?}");
        assert_eq!(r.team, Some((t.id.clone(), t.founder)));
        // Another team pinned: fails.
        let o = VerifyOpts { team: Some(("x".repeat(32), t.founder)), ..Default::default() };
        let r = verify_bundle(&s.gate, &o, s.gate.exported_at);
        assert!(!r.ok && r.failures.iter().any(|f| f.check == "team pin"), "{r:#?}");
        // The approver's own bundle verifies too.
        assert!(verify(&s.approver).ok, "{:#?}", verify(&s.approver));
    }

    #[tokio::test]
    async fn editing_a_row_body_fails_hash_at_that_row() {
        let s = scenario(Extra::default()).await;
        let mut b = s.gate.clone();
        let i = nth(&b, "answer", 0);
        let RecordBody::Answer { answer, decided_at, evidence, passkey } = body(&b.rows[i]) else { panic!() };
        set_body(&mut b.rows[i], &RecordBody::Answer { answer, decided_at: decided_at + 1, evidence, passkey });
        let r = verify(&b);
        let seq = b.rows[i].seq;
        assert!(!r.ok);
        assert!(failed(&r).contains(&(Some(seq), "hash".into())), "{r:#?}");
        // The next row still chains to the stored hash.
        assert!(!failed(&r).contains(&(Some(seq + 1), "chain".into())), "{r:#?}");
    }

    #[tokio::test]
    async fn editing_a_row_and_recomputing_its_hash_fails_the_seal_and_next_prev() {
        let s = scenario(Extra::default()).await;
        let mut b = s.gate.clone();
        let i = nth(&b, "request", 1);
        b.rows[i].at += 1;
        b.rows[i].hash = row_hash_of(&b.rows[i]);
        let seq = b.rows[i].seq;
        let r = verify(&b);
        let f = failed(&r);
        assert!(f.contains(&(Some(seq), "seal".into())), "{r:#?}");
        assert!(f.contains(&(Some(seq + 1), "chain".into())), "{r:#?}");
        assert!(!f.contains(&(Some(seq), "hash".into())), "{r:#?}");
    }

    #[tokio::test]
    async fn dropping_a_row_fails_with_a_seq_gap_and_prev_mismatch() {
        let s = scenario(Extra::default()).await;
        let mut b = s.gate.clone();
        let i = nth(&b, "answer", 1);
        let next = b.rows[i + 1].seq;
        b.rows.remove(i);
        let r = verify(&b);
        let chain: Vec<&Finding> = r.failures.iter().filter(|f| f.seq == Some(next) && f.check == "chain").collect();
        assert!(chain.iter().any(|f| f.detail.contains("rows are missing")), "{r:#?}");
        assert!(chain.iter().any(|f| f.detail.contains("prev")), "{r:#?}");
        // Cut from the end instead: the signed head names a later row.
        let mut b = s.gate.clone();
        b.rows.pop();
        let r = verify(&b);
        assert!(r.failures.iter().any(|f| f.check == "head" && f.detail.contains("rows were cut")), "{r:#?}");
    }

    #[tokio::test]
    async fn swapping_two_answers_fails_binding_and_chain() {
        let s = scenario(Extra::default()).await;
        let mut b = s.gate.clone();
        let (i, j) = (nth(&b, "answer", 0), nth(&b, "answer", 1));
        let (
            RecordBody::Answer { answer: x, decided_at: dx, evidence: ex, .. },
            RecordBody::Answer { answer: y, decided_at: dy, evidence: ey, .. },
        ) = (body(&b.rows[i]), body(&b.rows[j]))
        else {
            panic!()
        };
        set_body(&mut b.rows[i], &RecordBody::Answer { answer: y, decided_at: dx, evidence: ex, passkey: None });
        set_body(&mut b.rows[j], &RecordBody::Answer { answer: x, decided_at: dy, evidence: ey, passkey: None });
        let r = verify(&b);
        let f = failed(&r);
        for k in [i, j] {
            assert!(f.contains(&(Some(b.rows[k].seq), "hash".into())), "{r:#?}");
            assert!(f.contains(&(Some(b.rows[k].seq), "binding".into())), "{r:#?}");
        }
        // Resealed by the gate's key, the chain holds, and the binding still fails.
        reseal(&mut b, &s.gate_key);
        let r = verify(&b);
        assert!(r.failures.iter().all(|f| f.check != "hash" && f.check != "seal"), "{r:#?}");
        assert!(failed(&r).contains(&(Some(b.rows[j].seq), "binding".into())), "{r:#?}");
    }

    #[tokio::test]
    async fn rebuilding_and_resealing_the_chain_without_an_answer_passes_alone_but_fails_against_the_witness() {
        let s = scenario(Extra::default()).await;
        let mut b = s.gate.clone();
        // The first allow, and the ran row after it, taken out; the chain built again with the gate's key.
        let i = nth(&b, "answer", 0);
        let request = b.rows[i].request.clone();
        b.rows.retain(|r| !(r.request == request && (r.kind == "answer" || r.kind == "ran")));
        reseal(&mut b, &s.gate_key);
        let r = verify(&b);
        assert!(r.ok && r.failures.is_empty(), "{r:#?}");
        assert_eq!(r.counts.allowed, 1);
        let r = with_witness(&s, &b);
        assert!(!r.ok);
        assert!(
            r.failures
                .iter()
                .any(|f| f.check == "witness" && f.request == request && f.detail.contains("the records disagree")),
            "{r:#?}"
        );
    }

    #[tokio::test]
    async fn a_fabricated_allow_fails_the_approver_signature() {
        let s = scenario(Extra::default()).await;
        let mut b = s.gate.clone();
        let i = b
            .rows
            .iter()
            .position(
                |r| matches!(body(r), RecordBody::Answer { answer, .. } if answer.body.decision == Decision::Refuse),
            )
            .unwrap();
        let RecordBody::Answer { mut answer, decided_at, evidence, .. } = body(&b.rows[i]) else { panic!() };
        answer.body.decision = Decision::Allow;
        set_body(&mut b.rows[i], &RecordBody::Answer { answer, decided_at, evidence, passkey: None });
        reseal(&mut b, &s.gate_key);
        let r = verify(&b);
        assert!(failed(&r).contains(&(Some(b.rows[i].seq), "approver signature".into())), "{r:#?}");
        // Signed by the gate's own key instead: still not the approver's.
        let RecordBody::Answer { mut answer, decided_at, evidence, .. } = body(&b.rows[i]) else { panic!() };
        let domain = grant::domain(b.team.as_ref().unwrap());
        answer = Signed::new(answer.body, &s.gate_key, &domain, ANSWER_KIND);
        set_body(&mut b.rows[i], &RecordBody::Answer { answer, decided_at, evidence, passkey: None });
        reseal(&mut b, &s.gate_key);
        assert!(failed(&verify(&b)).contains(&(Some(b.rows[i].seq), "approver signature".into())));
    }

    #[tokio::test]
    async fn an_answer_under_an_expired_grant_at_decided_at_fails() {
        let s = scenario(Extra::default()).await;
        let mut b = s.gate.clone();
        let i = nth(&b, "answer", 0);
        let RecordBody::Answer { answer, evidence, .. } = body(&b.rows[i]) else { panic!() };
        let end = grant::effective_expiry(&evidence.grant.body, evidence.grant_received_at);
        set_body(&mut b.rows[i], &RecordBody::Answer { answer, decided_at: end, evidence, passkey: None });
        reseal(&mut b, &s.gate_key);
        let r = verify(&b);
        let f = r.failures.iter().find(|f| f.seq == Some(b.rows[i].seq) && f.check == "grant");
        assert!(f.is_some_and(|f| f.detail.starts_with("rule 3")), "{r:#?}");
    }

    #[tokio::test]
    async fn an_answer_by_a_machine_not_pinned_fails() {
        let s = scenario(Extra::default()).await;
        let mut b = s.gate.clone();
        let team = b.team.clone().unwrap();
        let domain = grant::domain(&team);
        let i = nth(&b, "answer", 0);
        let RecordBody::Answer { answer, decided_at, mut evidence, .. } = body(&b.rows[i]) else { panic!() };
        // bob's tablet signs the same answer: it is bob's, active and in the project, but the grant does not pin it.
        let tablet = s.tablet.public();
        let answer = Signed::new(answer.body, &s.tablet, &domain, ANSWER_KIND);
        evidence.approver_entry = team.members[&tablet.to_string()].clone();
        evidence.admissions.push(team.admissions[&tablet.to_string()].clone());
        set_body(&mut b.rows[i], &RecordBody::Answer { answer, decided_at, evidence, passkey: None });
        reseal(&mut b, &s.gate_key);
        let r = verify(&b);
        let f = r.failures.iter().find(|f| f.seq == Some(b.rows[i].seq) && f.check == "grant");
        assert!(f.is_some_and(|f| f.detail.starts_with("rule 10")), "{r:#?}");
        assert!(r.failures.iter().all(|f| f.check != "approver signature" && f.check != "roster"), "{r:#?}");
    }

    #[tokio::test]
    async fn two_accepted_answers_for_one_request_fail_single_use() {
        let s = scenario(Extra::default()).await;
        let mut b = s.gate.clone();
        let i = nth(&b, "answer", 0);
        let copy = b.rows[i].clone();
        b.rows.insert(i + 1, copy);
        reseal(&mut b, &s.gate_key);
        let r = verify(&b);
        let seq = b.rows[i + 1].seq;
        assert!(failed(&r).contains(&(Some(seq), "single use".into())), "{r:#?}");
        assert!(r.failures.iter().any(|f| f.detail == "a second answer row for one request"));
        assert!(r.failures.iter().any(|f| f.detail == "a second allowed answer for one tool call"));
    }

    #[tokio::test]
    async fn an_ungated_row_fails_and_names_gate_off() {
        let s = scenario(Extra { ungated: true, ungated_gate_off: true, ..Default::default() }).await;
        let r = verify(&s.gate);
        let ungated: Vec<&Finding> = r.failures.iter().filter(|f| f.check == "ungated").collect();
        assert_eq!(ungated.len(), 2, "{r:#?}");
        assert!(ungated[0].detail.contains("did not ask the gate"), "{r:#?}");
        assert!(ungated[1].detail.contains("the gate was off"), "{r:#?}");
        assert_eq!((r.counts.ungated, r.counts.gate_off_periods), (2, 1));
        assert!(r.warnings.iter().any(|w| w.check == "gate off" && w.detail.contains("to the end")), "{r:#?}");
    }

    #[tokio::test]
    async fn ran_changed_and_ran_after_deny_fail() {
        let s = scenario(Extra { ran_changed: true, ran_after_deny: true, ..Default::default() }).await;
        let r = verify(&s.gate);
        let f: Vec<String> = r.failures.iter().map(|f| f.check.clone()).collect();
        assert_eq!(f, ["ran changed", "ran after deny"], "{r:#?}");
        assert_eq!((r.counts.ran_changed, r.counts.ran_after_deny), (1, 1));
    }

    #[tokio::test]
    async fn a_policy_row_edited_breaks_the_chain_and_a_request_policy_hash_mismatch_fails() {
        let s = scenario(Extra::default()).await;
        let mut b = s.gate.clone();
        let i = nth(&b, "policy", 0);
        let RecordBody::Policy { project, policy: Some(mut p), hash } = body(&b.rows[i]) else { panic!() };
        p.rules = vec!["command:rm".into()];
        set_body(&mut b.rows[i], &RecordBody::Policy { project: project.clone(), policy: Some(p.clone()), hash });
        let r = verify(&b);
        let f = failed(&r);
        assert!(f.contains(&(Some(b.rows[i].seq), "hash".into())), "{r:#?}");
        assert!(f.contains(&(Some(b.rows[i].seq), "policy".into())), "{r:#?}");
        // Its hash made to match, and the chain resealed: every request was judged under another policy.
        let hash = Some(p.hash());
        set_body(&mut b.rows[i], &RecordBody::Policy { project, policy: Some(p), hash });
        reseal(&mut b, &s.gate_key);
        let r = verify(&b);
        let mismatched: Vec<&Finding> = r.failures.iter().filter(|f| f.check == "policy").collect();
        assert_eq!(mismatched.len(), 3, "{r:#?}");
        assert!(mismatched[0].detail.contains("policy changed outside `huddle gate`"));
        assert!(r.failures.iter().all(|f| f.check == "policy"), "{r:#?}");
    }

    #[tokio::test]
    async fn heartbeat_gap_warns_and_fails_with_strict() {
        let s = scenario(Extra::default()).await;
        let mut b = s.gate.clone();
        let gap = 3 * 3_600_000;
        let i = nth(&b, "request", 1);
        for r in &mut b.rows[i..] {
            r.at += gap;
        }
        b.exported_at += gap;
        reseal(&mut b, &s.gate_key);
        let r = verify(&b);
        assert!(r.ok, "{r:#?}");
        let w = r.warnings.iter().find(|w| w.check == "heartbeat");
        assert!(w.is_some_and(|w| w.seq == Some(b.rows[i].seq) && w.detail.contains("no row for 3 h")), "{r:#?}");
        let strict = verify_bundle(&b, &VerifyOpts { strict: true, ..Default::default() }, b.exported_at);
        assert!(!strict.ok && strict.failures.is_empty());
    }

    #[tokio::test]
    async fn since_limits_findings_but_the_chain_is_checked_whole() {
        let s = scenario(Extra { ran_changed: true, ..Default::default() }).await;
        let mut b = s.gate.clone();
        b.rows[1].at += 1;
        let all = verify(&b);
        assert!(failed(&all).contains(&(Some(2), "hash".into())), "{all:#?}");
        assert!(all.failures.iter().any(|f| f.check == "ran changed"), "{all:#?}");
        let after = b.exported_at + 1;
        let r = verify_bundle(&b, &VerifyOpts { since: Some(after), ..Default::default() }, b.exported_at);
        assert_eq!(r.checked_since, Some(after));
        assert!(failed(&r).contains(&(Some(2), "hash".into())), "{r:#?}");
        assert!(r.failures.iter().all(|f| f.check != "ran changed"), "{r:#?}");
        assert_eq!(r.counts, Counts::default());
        // Only the late span: the clean copy passes.
        let r = verify_bundle(&s.gate, &VerifyOpts { since: Some(after), ..Default::default() }, b.exported_at);
        assert!(r.ok, "{r:#?}");
    }

    #[tokio::test]
    async fn redacted_bundle_verifies_signatures_and_reports_binding_unchecked() {
        let s = scenario(Extra::default()).await;
        let mut b = s.gate.clone();
        redact(&mut b);
        for r in b.rows.iter().filter(|r| r.kind == "request") {
            assert!(matches!(body(r), RecordBody::Request { input: None, .. }), "{}", r.body);
        }
        assert_ne!(b.rows, s.gate.rows);
        let r = verify(&b);
        assert!(r.ok && r.failures.is_empty(), "{r:#?}");
        let unchecked: Vec<&Finding> = r.warnings.iter().filter(|w| w.check == "binding").collect();
        assert_eq!(unchecked.len(), 3, "{r:#?}");
        assert_eq!(unchecked[0].detail, "input not in the bundle: binding to the exact input not checked");
        // The approver's received rows hold the input too: redacted, its bundle verifies.
        let mut a = s.approver.clone();
        redact(&mut a);
        assert!(!a.body_text().contains("rm -rf build"));
        assert!(with_witness(&Scenario { approver: a, ..s }, &b).ok);
    }

    impl Bundle {
        fn body_text(&self) -> String {
            self.rows.iter().map(|r| r.body.as_str()).collect()
        }
    }

    #[tokio::test]
    async fn export_never_holds_the_team_link_or_invites() {
        let s = scenario(Extra::default()).await;
        for b in [&s.gate, &s.approver] {
            let team = b.team.as_ref().unwrap();
            assert!(team.link.is_none() && team.invites.is_empty() && team.projects.is_empty());
            assert!(team.attestations.is_empty());
            let text = serde_json::to_string(b).unwrap();
            assert!(!text.contains(&s.link_secret), "the team link's secret is in the bundle");
            assert!(!text.contains(&crate::team::hash(&s.link_secret)), "the link's invite is in the bundle");
            let back: Bundle = serde_json::from_str(&text).unwrap();
            assert_eq!(&back, b);
        }
    }

    #[tokio::test]
    async fn rows_of_another_team_are_reported_unknown() {
        let s = scenario(Extra::default()).await;
        let mut b = s.gate.clone();
        let mut other = b.rows.last().unwrap().clone();
        other.team = format!("{}/{}", "f".repeat(32), SecretKey::generate().public());
        other.kind = "timeout".into();
        other.body = canonical_json(&serde_json::to_value(RecordBody::Timeout {}).unwrap());
        b.rows.insert(1, other);
        reseal(&mut b, &s.gate_key);
        let r = verify(&b);
        assert!(r.ok, "{r:#?}");
        let w = r.warnings.iter().find(|w| w.check == "team");
        assert!(
            w.is_some_and(|w| w.seq == Some(2)
                && w.detail.contains("roster checks unknown")
                && w.detail.contains(&"f".repeat(32))),
            "{r:#?}"
        );
    }

    /// The owner, with only their own machine key, makes up a machine for bob (its member entry, admission, a grant
    /// pinned to it and a project entry naming it) and has it sign an allow for the call bob really refused.
    #[tokio::test]
    async fn an_allow_forged_by_the_owner_under_a_made_up_machine_fails_with_a_witness_or_a_pinned_key() {
        use crate::grant::Pinned;
        let s = scenario(Extra::default()).await;
        let mut b = s.gate.clone();
        let domain = grant::domain(b.team.as_ref().unwrap());
        let i = b
            .rows
            .iter()
            .position(
                |r| matches!(body(r), RecordBody::Answer { answer, .. } if answer.body.decision == Decision::Refuse),
            )
            .unwrap();
        let RecordBody::Answer { answer, decided_at, mut evidence, .. } = body(&b.rows[i]) else { panic!() };
        let fake = SecretKey::generate();
        let alex = &s.gate_key;
        let team_id = evidence.team_id.clone();
        let m = Member {
            endpoint: fake.public(),
            person: "bob".into(),
            machine: "xps".into(),
            active: true,
            ts: decided_at - 10_000,
        };
        let entry = Signed::new(m, alex, &team_id, "member");
        evidence.admissions.push(entry.clone());
        evidence.approver_entry = entry.clone();
        let g0 = &evidence.grant.body;
        let g = Grant {
            v: 1,
            id: ulid::Ulid::generate().to_string(),
            grantor: "alex".into(),
            grantee: "bob".into(),
            to: vec![Pinned { endpoint: fake.public(), entry: entry.body.ts }],
            right: Right::Approve,
            project: g0.project.clone(),
            session: None,
            issued_at: decided_at - 5_000,
            expires_at: decided_at + 3_600_000,
        };
        evidence.grant = Signed::new(g, alex, &crate::verify::team_key(&team_id, &evidence.founder), grant::KIND);
        evidence.grant_received_at = decided_at - 4_000;
        let mut pe = evidence.project.clone().unwrap().body;
        pe.members.insert("bob".into(), vec![fake.public()]);
        evidence.project = Some(Signed::new(pe, alex, &team_id, "project"));
        let mut ab = answer.body.clone();
        ab.decision = Decision::Allow;
        ab.grant = evidence.grant.body.id.clone();
        ab.note = String::new();
        let forged = Signed::new(ab, &fake, &domain, ANSWER_KIND);
        set_body(&mut b.rows[i], &RecordBody::Answer { answer: forged, decided_at, evidence, passkey: None });
        reseal(&mut b, &s.gate_key);
        let seq = b.rows[i].seq;
        // Alone, the record cannot tell: but the allow is listed with its full key, named by evidence only, and warned.
        let r = verify(&b);
        let a = r.allows.iter().find(|a| a.seq == seq).unwrap();
        assert_eq!((a.machine, a.identity.as_str()), (fake.public(), "evidence"));
        assert!(r.warnings.iter().any(|w| w.seq == Some(seq) && w.check == "identity"), "{r:#?}");
        assert!(!verify_bundle(&b, &VerifyOpts { strict: true, ..Default::default() }, b.exported_at).ok);
        // bob's own bundle as witness: his team copy does not hold that key as his.
        let r = with_witness(&s, &b);
        assert!(!r.ok, "{r:#?}");
        assert!(
            r.failures.iter().any(|f| f.check == "witness" && f.detail.contains(&fake.public().to_string())),
            "{r:#?}"
        );
        // bob's key pinned: fails too.
        let o = VerifyOpts { approvers: vec![("bob".into(), s.approver.machine)], ..Default::default() };
        let r = verify_bundle(&b, &o, b.exported_at);
        assert!(!r.ok && r.failures.iter().any(|f| f.seq == Some(seq) && f.check == "approver pin"), "{r:#?}");
    }

    #[tokio::test]
    async fn a_project_entry_signed_by_a_machine_of_no_admin_fails_rule_11() {
        let s = scenario(Extra::default()).await;
        let mut b = s.gate.clone();
        let i = nth(&b, "answer", 0);
        let RecordBody::Answer { answer, decided_at, mut evidence, .. } = body(&b.rows[i]) else { panic!() };
        let mut pe = evidence.project.clone().unwrap().body;
        pe.admins.retain(|a| a != "alex");
        pe.admins.push("bob".into());
        pe.admins.sort();
        evidence.project = Some(Signed::new(pe, &s.gate_key, &evidence.team_id, "project"));
        set_body(&mut b.rows[i], &RecordBody::Answer { answer, decided_at, evidence, passkey: None });
        reseal(&mut b, &s.gate_key);
        let r = verify(&b);
        assert!(
            r.failures
                .iter()
                .any(|f| f.check == "grant" && f.detail.contains("not signed by a machine of one of its admins")),
            "{r:#?}"
        );
    }

    // Guest turns, over real records of a joined session (`daemon::drive_fixture`).

    use crate::daemon::drive_fixture::{GuestScenario, guest_scenario};

    fn guest_witness(s: &GuestScenario, b: &Bundle) -> VerifyReport {
        let o = VerifyOpts { witnesses: vec![s.guest.clone()], ..Default::default() };
        verify_bundle(b, &o, b.exported_at)
    }

    /// The indices of the rows of `kind`.
    fn all_of(b: &Bundle, kind: &str) -> Vec<usize> {
        b.rows.iter().enumerate().filter(|(_, r)| r.kind == kind).map(|(i, _)| i).collect()
    }

    fn has(r: &VerifyReport, check: &str) -> bool {
        r.failures.iter().any(|f| f.check == check)
    }

    #[tokio::test]
    async fn a_guest_turn_verifies() {
        let s = guest_scenario().await;
        let r = verify(&s.host);
        assert!(r.ok && r.failures.is_empty(), "{r:#?}");
        assert!(r.warnings.len() == 3 && r.warnings.iter().all(|w| w.check == "identity"), "{r:#?}");
        let roles: Vec<&str> = r.guest_turns.iter().map(|t| t.role.as_str()).collect();
        assert_eq!(roles, ["suggest", "drive", "drive"]);
        assert!(r.guest_turns.iter().all(|t| t.guest == "bob" && t.release == "forward" && t.identity == "evidence"));
        let c = &r.counts;
        assert_eq!((c.guest_turns, c.guest_forward, c.guest_direct, c.driver_changes), (3, 3, 0, 1));
        let r = guest_witness(&s, &s.host);
        assert!(r.ok && r.warnings.is_empty(), "{r:#?}");
        assert!(r.guest_turns.iter().all(|t| t.identity == "witness"), "{r:#?}");
        let o = VerifyOpts { guests: vec![("bob".into(), s.guest_key.public())], ..Default::default() };
        let r = verify_bundle(&s.host, &o, s.host.exported_at);
        assert!(r.ok && r.warnings.is_empty() && r.guest_turns.iter().all(|t| t.identity == "pinned"), "{r:#?}");
        // The guest's own record verifies too.
        assert!(verify(&s.guest).ok, "{:#?}", verify(&s.guest));
    }

    #[tokio::test]
    async fn changed_text_fails_binding() {
        let s = guest_scenario().await;
        let mut b = s.host.clone();
        let i = all_of(&b, "guest_turn")[1];
        let RecordBody::GuestTurn { turn, release, evidence, .. } = body(&b.rows[i]) else { panic!() };
        set_body(&mut b.rows[i], &RecordBody::GuestTurn { turn, input: Some("rm -rf /".into()), release, evidence });
        reseal(&mut b, &s.host_key);
        let r = verify(&b);
        assert!(failed(&r).contains(&(Some(b.rows[i].seq), "binding".into())), "{r:#?}");
    }

    #[tokio::test]
    async fn a_redacted_bundle_verifies_with_a_warning() {
        let s = guest_scenario().await;
        let mut b = s.host.clone();
        redact(&mut b);
        let r = verify(&b);
        assert!(r.ok, "{r:#?}");
        let unchecked = r.warnings.iter().filter(|w| w.check == "binding").count();
        assert_eq!(unchecked, 3, "{r:#?}");
        assert!(!verify_bundle(&b, &VerifyOpts { strict: true, ..Default::default() }, b.exported_at).ok);
    }

    #[tokio::test]
    async fn a_turn_outside_the_driver_span_fails() {
        let s = guest_scenario().await;
        let mut b = s.host.clone();
        let i = all_of(&b, "driver_change")[0];
        b.rows.remove(i);
        reseal(&mut b, &s.host_key);
        let r = verify(&b);
        let driver: Vec<_> = r.failures.iter().filter(|f| f.check == "driver").collect();
        assert_eq!(driver.len(), 2, "{r:#?}");
        assert!(driver[0].detail.contains("does not show bob as the driver at that epoch"), "{r:#?}");
    }

    #[tokio::test]
    async fn a_direct_turn_in_forward_mode_fails() {
        let s = guest_scenario().await;
        let mut b = s.host.clone();
        let i = all_of(&b, "guest_turn")[2];
        let RecordBody::GuestTurn { turn, input, evidence, .. } = body(&b.rows[i]) else { panic!() };
        set_body(&mut b.rows[i], &RecordBody::GuestTurn { turn, input, release: "direct".into(), evidence });
        reseal(&mut b, &s.host_key);
        let r = verify(&b);
        let f = r.failures.iter().find(|f| f.check == "driver").expect("a driver failure");
        assert!(f.detail.ends_with("in direct mode"), "{r:#?}");
        assert_eq!(f.seq, Some(b.rows[i].seq));
    }

    #[tokio::test]
    async fn a_second_row_for_one_turn_fails() {
        let s = guest_scenario().await;
        let mut b = s.host.clone();
        let i = all_of(&b, "guest_turn")[1];
        let copy = b.rows[i].clone();
        b.rows.push(copy);
        reseal(&mut b, &s.host_key);
        let r = verify(&b);
        assert!(failed(&r).contains(&(Some(b.rows.last().unwrap().seq), "single use".into())), "{r:#?}");
    }

    #[tokio::test]
    async fn a_wrong_signer_fails() {
        let s = guest_scenario().await;
        let mut b = s.host.clone();
        let i = all_of(&b, "guest_turn")[1];
        let RecordBody::GuestTurn { turn, input, release, evidence } = body(&b.rows[i]) else { panic!() };
        let turn = Signed::new(turn.body, &s.air, &b.rows[i].team, crate::joined::INPUT_KIND);
        set_body(&mut b.rows[i], &RecordBody::GuestTurn { turn, input, release, evidence });
        reseal(&mut b, &s.host_key);
        let r = verify(&b);
        assert!(failed(&r).contains(&(Some(b.rows[i].seq), "guest signature".into())), "{r:#?}");
    }

    #[tokio::test]
    async fn an_expired_drive_grant_at_row_time_fails() {
        let s = guest_scenario().await;
        let mut b = s.host.clone();
        let i = all_of(&b, "guest_turn")[2];
        let RecordBody::GuestTurn { evidence, .. } = body(&b.rows[i]) else { panic!() };
        b.rows[i].at = grant::effective_expiry(&evidence.grant.body, evidence.grant_received_at) + 1;
        reseal(&mut b, &s.host_key);
        let r = verify(&b);
        let f = r.failures.iter().find(|f| f.seq == Some(b.rows[i].seq) && f.check == "grant");
        assert!(f.is_some_and(|f| f.detail.contains("rule 3")), "{r:#?}");
    }

    #[tokio::test]
    async fn a_watch_full_grant_cannot_carry_a_drive_turn() {
        let s = guest_scenario().await;
        let mut b = s.host.clone();
        // The suggestion's row, its input turned into a driver's prompt and signed again by bob's machine.
        let i = all_of(&b, "guest_turn")[0];
        let RecordBody::GuestTurn { turn, input, release, evidence } = body(&b.rows[i]) else { panic!() };
        let mut t = turn.body;
        t.role = crate::joined::Role::Drive;
        let turn = Signed::new(t, &s.guest_key, &b.rows[i].team, crate::joined::INPUT_KIND);
        set_body(&mut b.rows[i], &RecordBody::GuestTurn { turn, input, release, evidence });
        reseal(&mut b, &s.host_key);
        let r = verify(&b);
        let f = r.failures.iter().find(|f| f.seq == Some(b.rows[i].seq) && f.check == "grant");
        assert!(f.is_some_and(|f| f.detail.contains("rule 1")), "{r:#?}");
    }

    #[tokio::test]
    async fn the_witness_misses_a_guest_sent() {
        let s = guest_scenario().await;
        let mut g = s.guest.clone();
        let i = all_of(&g, "guest_sent")[1];
        g.rows.remove(i);
        reseal(&mut g, &s.guest_key);
        let o = VerifyOpts { witnesses: vec![g], ..Default::default() };
        let r = verify_bundle(&s.host, &o, s.host.exported_at);
        let f: Vec<_> = r.failures.iter().filter(|f| f.check == "witness").collect();
        assert!(f.len() == 1 && f[0].detail.contains("holds no sent row with turn"), "{r:#?}");
        assert_eq!(f[0].seq, Some(s.host.rows[all_of(&s.host, "guest_turn")[1]].seq));
    }

    #[tokio::test]
    async fn the_witness_was_told_released_and_the_host_has_no_row() {
        let s = guest_scenario().await;
        let mut b = s.host.clone();
        let i = all_of(&b, "guest_turn")[2];
        let RecordBody::GuestTurn { turn, .. } = body(&b.rows[i]) else { panic!() };
        b.rows.remove(i);
        reseal(&mut b, &s.host_key);
        let r = guest_witness(&s, &b);
        let f: Vec<_> = r.failures.iter().filter(|f| f.check == "witness").collect();
        assert_eq!(f.len(), 1, "{r:#?}");
        assert!(
            f[0].detail.ends_with(&format!(
                "the guest's machine was told turn {} was released, but the host's record has no row for it",
                turn.body.id
            )),
            "{r:#?}"
        );
        assert_eq!((f[0].seq, f[0].request.as_deref()), (None, Some(turn.body.id.as_str())));
    }

    /// The guest's record says how each of its turns ended last; turn `n`'s is set to `state`.
    fn told(s: &GuestScenario, n: usize, state: &str) -> (Bundle, String) {
        let mut g = s.guest.clone();
        let i = all_of(&g, "guest_sent")[n];
        let id = g.rows[i].request.clone().unwrap();
        let o = g.rows.iter().rposition(|r| r.kind == "guest_outcome" && r.request.as_deref() == Some(&id)).unwrap();
        set_body(&mut g.rows[o], &RecordBody::GuestOutcome { state: state.into(), note: "probe".into() });
        reseal(&mut g, &s.guest_key);
        (g, id)
    }

    #[tokio::test]
    async fn the_witness_was_told_refused_and_the_host_released() {
        let s = guest_scenario().await;
        let (g, id) = told(&s, 1, "refused");
        let o = VerifyOpts { witnesses: vec![g], ..Default::default() };
        let r = verify_bundle(&s.host, &o, s.host.exported_at);
        let f: Vec<_> = r.failures.iter().filter(|f| f.check == "witness").collect();
        assert_eq!(f.len(), 1, "{r:#?}");
        assert!(
            f[0].detail
                .ends_with(&format!("the guest's machine was told turn {id} was refused, but this record released it")),
            "{r:#?}"
        );
        assert!(!r.ok);
    }

    #[tokio::test]
    async fn a_failed_write_agrees_with_a_witness_told_failed_and_is_marked() {
        let s = guest_scenario().await;
        let (g, id) = told(&s, 2, "failed");
        // Told failed with no failed row here: the records disagree.
        let o = VerifyOpts { witnesses: vec![g.clone()], ..Default::default() };
        let r = verify_bundle(&s.host, &o, s.host.exported_at);
        assert!(r.failures.iter().any(|f| f.check == "witness" && f.detail.contains("was failed")), "{r:#?}");
        // With a guest_turn_failed row after the release: they agree, and the turn is marked.
        let mut b = s.host.clone();
        let i = b.rows.iter().position(|r| r.kind == "guest_turn" && r.request.as_deref() == Some(&id)).unwrap();
        let mut row = b.rows[i].clone();
        row.kind = "guest_turn_failed".into();
        set_body(&mut row, &RecordBody::GuestTurnFailed { why: "no socket".into() });
        b.rows.insert(i + 1, row);
        reseal(&mut b, &s.host_key);
        let o = VerifyOpts { witnesses: vec![g], ..Default::default() };
        let r = verify_bundle(&b, &o, b.exported_at);
        assert!(r.ok && r.failures.is_empty(), "{r:#?}");
        let marked: Vec<bool> = r.guest_turns.iter().map(|t| t.failed).collect();
        assert_eq!(marked, [false, false, true], "{r:#?}");
    }

    #[tokio::test]
    async fn a_pinned_guest_key_mismatch_fails() {
        let s = guest_scenario().await;
        let o = VerifyOpts { guests: vec![("bob".into(), s.air.public())], ..Default::default() };
        let r = verify_bundle(&s.host, &o, s.host.exported_at);
        assert!(has(&r, "guest pin") && r.failures.iter().filter(|f| f.check == "guest pin").count() == 3, "{r:#?}");
    }
}
