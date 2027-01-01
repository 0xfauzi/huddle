//! The session activity log: what agent sessions do, as metadata only. A hook's payload is reduced here, in the hook
//! process, to a tool name and targets (paths inside the repository, or a command kind); the daemon checks what it
//! gets again before it keeps anything. No prompt text, command text, file contents or tool output is ever kept.

use crate::proto::ActivityInput;
use anyhow::{Result, bail};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::BTreeSet,
    path::{Component, Path, PathBuf},
    sync::OnceLock,
    time::Duration,
};

/// What a machine's presence says when its engine takes activity frames.
pub const FEATURE: &str = "activity-v1";

/// What an event says happened. Strings on the wire, checked against this list: an unknown enum variant would make an
/// older reader fail the whole frame.
pub const KINDS: [&str; 5] = ["start", "prompt", "tool", "stop", "end"];

/// What sort of tool call an event is.
pub const CLASSES: [&str; 10] = ["read", "edit", "write", "shell", "search", "web", "subagent", "mcp", "todo", "other"];

/// The programs a shell command's kind names; any other is `other`.
pub const PROGRAMS: [&str; 26] = [
    "git", "cargo", "npm", "pnpm", "yarn", "node", "python", "python3", "pytest", "go", "make", "docker", "kubectl",
    "ls", "cat", "rg", "grep", "sed", "find", "mkdir", "rm", "mv", "cp", "curl", "wget", "gh",
];

const PACKAGE: &[&str] = &["install", "i", "ci", "run", "test", "build", "add", "remove", "exec"];

/// The subcommands a command kind names, per program.
pub const SUBCOMMANDS: [(&str, &[&str]); 8] = [
    (
        "git",
        &[
            "status", "diff", "log", "add", "commit", "push", "pull", "fetch", "checkout", "switch", "branch", "merge",
            "rebase", "stash", "reset", "restore", "show", "tag", "clone", "init",
        ],
    ),
    ("cargo", &["build", "test", "check", "clippy", "fmt", "run", "doc", "add", "update", "bench", "install"]),
    ("npm", PACKAGE),
    ("pnpm", PACKAGE),
    ("yarn", PACKAGE),
    ("go", &["build", "test", "run", "mod", "vet", "fmt", "get", "generate"]),
    ("docker", &["build", "run", "ps", "exec", "compose", "pull", "push", "logs"]),
    ("gh", &["pr", "issue", "run", "repo", "api", "release", "workflow"]),
];

/// Commands that run the one after them.
const WRAPPERS: [&str; 5] = ["sudo", "env", "time", "nohup", "npx"];

/// At most this many targets per hook event.
pub const MAX_TARGETS: usize = 16;
/// A target path's longest, in bytes.
const MAX_PATH: usize = 256;

/// At most this many cursors of one history pull are read; the rest count as not given.
pub const MAX_PULL_CURSORS: usize = 4096;
/// A history answer stops before its events pass this many bytes as JSON: a quarter of what a frame may be.
pub const HISTORY_REPLY_BYTES: usize = 1_048_576;
/// And at this many events.
pub const HISTORY_REPLY_EVENTS: usize = 2000;
/// At most this many events of one frame are read.
pub const FRAME_EVENTS: usize = 2000;
/// A machine asks a teammate's for what it missed (a gap in a session's numbers) at most this often.
pub const GAP_PULL_EVERY: Duration = Duration::from_secs(60);
/// One history pull asks for at most this many pages. And a machine answers at most this many pulls of one teammate's
/// machine in a row, then one per [`PULL_ANSWER_EVERY`].
pub const PULL_PAGES: u32 = 64;
pub const PULL_ANSWER_EVERY: Duration = Duration::from_secs(2);

/// A history pull under way with one teammate's machine: how far the pages it was sent have gone, per session,
/// whatever of them this machine kept (it may drop events it can't see, or older than it keeps), and how many pages
/// it has had. So each page asks for what comes after the last, and the pull ends.
#[derive(Debug, Default)]
pub struct PullRound {
    went: std::collections::HashMap<String, u64>,
    pages: u32,
}

impl PullRound {
    /// Takes in a page of events, with how far this machine has each session (`stored`). Returns whether to ask for
    /// the next one: the page says there is more, went further than the round had, and the round is not at
    /// [`PULL_PAGES`] yet.
    pub fn page(&mut self, stored: &[Cursor], events: &[WireEvent], more: bool) -> bool {
        let stored: std::collections::HashMap<&str, u64> =
            stored.iter().map(|c| (c.session.as_str(), c.after)).collect();
        let mut moved = false;
        let mut seen: std::collections::HashMap<&str, u64> = std::collections::HashMap::new();
        for e in events.iter().take(FRAME_EVENTS) {
            let s = seen.entry(e.session.as_str()).or_default();
            *s = (*s).max(e.seq);
        }
        for (session, seq) in seen {
            let kept = stored.get(session).copied().unwrap_or(0);
            let went = self.went.entry(session.to_string()).or_default();
            moved |= seq > kept.max(*went);
            *went = (*went).max(seq);
        }
        self.pages += 1;
        more && moved && self.pages < PULL_PAGES
    }

    /// The cursors to ask with: how far this machine has each session (`stored`, most recently heard first), moved on
    /// to where this round's pages went, those first.
    pub fn cursors(&self, mut stored: Vec<Cursor>) -> Vec<Cursor> {
        let mut first = Vec::new();
        for (session, after) in &self.went {
            match stored.iter_mut().find(|c| c.session == *session) {
                Some(c) => c.after = c.after.max(*after),
                None => first.push(Cursor { session: session.clone(), after: *after }),
            }
        }
        first.sort_by(|x, y| x.session.cmp(&y.session));
        first.extend(stored);
        first
    }
}

/// Every command kind [`command_kind`] can give.
pub fn command_kinds() -> &'static BTreeSet<String> {
    static KINDS: OnceLock<BTreeSet<String>> = OnceLock::new();
    KINDS.get_or_init(|| {
        let mut all: BTreeSet<String> = PROGRAMS.iter().map(|p| p.to_string()).collect();
        for (program, subs) in SUBCOMMANDS {
            all.extend(subs.iter().map(|s| format!("{program} {s}")));
        }
        all.insert("other".into());
        all
    })
}

/// One event as it goes between machines. No field holds free text: label and agent are slugs, repo is a repo_key,
/// tool matches `[A-Za-z0-9_.:-]`, target is a repo-relative path or a command kind from [`command_kinds`], and branch
/// is a name without spaces, of letters, digits and `/._-+#@=` ([`plain_branch`]).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WireEvent {
    /// An opaque id: a ULID made by the origin. Never the agent's key.
    pub session: String,
    /// 1, 2, 3 ... per session, assigned by the origin.
    pub seq: u64,
    /// The origin's clock, ms.
    pub at: i64,
    /// The session's name before any title renamed it, a slug, at most 64 characters; may be empty.
    pub label: String,
    /// A slug, at most 32 characters.
    pub agent: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub repo: Option<String>,
    /// One of [`KINDS`].
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool: Option<String>,
    /// One of [`CLASSES`].
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub class: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target: Option<String>,
    /// The branch its folder was on then, if its name is plain ([`plain_branch`]). Older builds send none and leave out
    /// what they are sent. For the page only: nothing an agent reads says it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub branch: Option<String>,
}

/// An event as stored and shown here.
#[derive(Debug, Clone, PartialEq)]
pub struct Event {
    pub id: i64,
    /// The endpoint id of the machine the session runs on, as in the kv key `presence:<id>`.
    pub origin: String,
    pub person: String,
    pub received_at: i64,
    pub ev: WireEvent,
}

/// One session's side of an overlap, as stored here: the machine it runs on, its id there, its person, and the
/// label its latest event kept here carries.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct Side {
    pub origin: String,
    pub session: String,
    pub person: String,
    pub label: String,
}

/// Two sessions of different people that edited or wrote the same file in one repository within the overlap window.
/// `a` sorts before `b` by (origin, session), so a pair is kept once.
#[derive(Debug, Clone, PartialEq)]
pub struct Overlap {
    pub id: i64,
    pub repo: String,
    pub target: String,
    pub a: Side,
    pub b: Side,
    pub at: i64,
}

/// How far an asker has a session's events.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Cursor {
    pub session: String,
    pub after: u64,
}

/// An event from another machine as this one keeps it, or None to drop it: an id that is no ULID, a number of 0, a
/// kind not in [`KINDS`], a time before the cutoff (`now - keep_ms`), a label or agent that is no short slug, a repo
/// that is too long, or a tool name that isn't plain. A class not in [`CLASSES`] becomes `other`, and a target that
/// doesn't pass [`valid_target`] for its class is dropped. The time is never later than `now`, so a clock that runs
/// ahead can't keep an event from being pruned.
pub fn tidy(mut ev: WireEvent, now: i64, keep_ms: i64) -> Option<WireEvent> {
    let ulid = ulid::Ulid::from_string(&ev.session).ok()?;
    let slug = |s: &str, max: usize| {
        s.len() <= max && s.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
    };
    if ulid.to_string() != ev.session
        || ev.seq == 0
        || i64::try_from(ev.seq).is_err()
        || !KINDS.contains(&ev.kind.as_str())
        || ev.at < now.saturating_sub(keep_ms)
        || !slug(&ev.label, 64)
        || !slug(&ev.agent, 32)
        || ev.repo.as_deref().is_some_and(|r| r.len() > 100 || crate::util::one_line(r, 100) != r)
        || ev.tool.as_deref().is_some_and(|t| !plain_tool(t, 100))
    {
        return None;
    }
    ev.at = ev.at.min(now);
    ev.repo = ev.repo.as_deref().map(crate::project::repo_key).filter(|r| !r.is_empty());
    if ev.class.as_deref().is_some_and(|c| !CLASSES.contains(&c)) {
        ev.class = Some("other".into());
        ev.target = None;
    }
    if ev.target.as_deref().is_some_and(|t| !ev.class.as_deref().is_some_and(|c| valid_target(c, t))) {
        ev.target = None;
    }
    ev.branch = ev.branch.filter(|b| plain_branch(b));
    Some(ev)
}

/// Whether a branch's name is one the log keeps: 1 to 100 letters, digits and `/._-+#@=`. Any other is left out.
pub fn plain_branch(s: &str) -> bool {
    (1..=100).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_alphanumeric() || b"/._-+#@=".contains(&b))
}

/// A tool's name as the log keeps it: `mcp:<server>:<tool>` for an MCP tool Claude Code names `mcp__<server>__<tool>`,
/// any other name only if it is plain (`[A-Za-z0-9_.:-]`, 1 to 64 characters).
pub fn tool_name(raw: &str) -> Option<String> {
    if let Some(rest) = raw.strip_prefix("mcp__") {
        let (server, tool) = rest.split_once("__")?;
        let (server, tool) = (cut(&crate::util::slug(server), 32), cut(&crate::util::slug(tool), 64));
        return (!server.is_empty() && !tool.is_empty()).then(|| format!("mcp:{server}:{tool}"));
    }
    plain_tool(raw, 64).then(|| raw.to_string())
}

/// `s` (a slug) cut to `max` bytes, without a dash at the end.
fn cut(s: &str, max: usize) -> String {
    s[..s.len().min(max)].trim_end_matches('-').to_string()
}

/// Whether a tool name is 1 to `max` characters of `[A-Za-z0-9_.:-]`.
pub fn plain_tool(s: &str, max: usize) -> bool {
    (1..=max).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_alphanumeric() || b"_.:-".contains(&b))
}

/// What sort of call a tool makes, by its name. One table for every agent: names other than Claude Code's come from
/// the agents' documentation or are unverified.
pub fn classify(_agent: &str, tool: &str) -> &'static str {
    let t = tool.to_lowercase();
    if t.starts_with("mcp:") {
        return "mcp";
    }
    match t.as_str() {
        "read" | "read_file" | "read_many_files" | "view" | "notebookread" | "readfile" => "read",
        "edit" | "multiedit" | "notebookedit" | "replace" | "edit_file" | "str_replace" | "search_replace"
        | "apply_patch" => "edit",
        "write" | "write_file" | "create_file" => "write",
        "bash" | "exec_command" | "shell" | "local_shell" | "run_shell_command" | "run_terminal_cmd" | "terminal"
        | "run_command" => "shell",
        "grep"
        | "glob"
        | "ls"
        | "list_directory"
        | "search_file_content"
        | "codebase_search"
        | "file_search"
        | "list_dir"
        | "find" => "search",
        "webfetch" | "websearch" | "web_fetch" | "web_search" | "google_web_search" | "fetch" => "web",
        "task" | "agent" => "subagent",
        "todowrite" | "update_plan" | "write_todos" | "todo_write" => "todo",
        _ => "other",
    }
}

/// What a shell command runs, as one of [`command_kinds`]: the program, and for some programs the subcommand.
/// Nothing else of the command is kept: no arguments, paths, hosts or values.
pub fn command_kind(cmd: &str) -> String {
    let assignment = |t: &str| {
        t.split_once('=').is_some_and(|(name, _)| {
            name.bytes().next().is_some_and(|b| b.is_ascii_alphabetic() || b == b'_')
                && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
        })
    };
    let mut tokens = cmd.split_ascii_whitespace().peekable();
    while tokens.next_if(|t| assignment(t)).is_some() {}
    while tokens.next_if(|t| WRAPPERS.contains(t)).is_some() {
        while tokens.next_if(|t| t.starts_with('-') || assignment(t)).is_some() {}
    }
    let Some(first) = tokens.next() else { return "other".into() };
    let program = first.rsplit(['/', '\\']).next().unwrap_or(first);
    let Some(program) = PROGRAMS.iter().find(|p| **p == program) else { return "other".into() };
    let subs = SUBCOMMANDS.iter().find(|(p, _)| p == program).map(|(_, s)| *s);
    match (subs, tokens.next()) {
        (Some(subs), Some(sub)) if !sub.starts_with('-') && subs.contains(&sub) => format!("{program} {sub}"),
        _ => program.to_string(),
    }
}

/// The repository `cwd` is in: the nearest folder at or above it that holds `.git` (a folder, or a file in a worktree).
/// Found without running git, to keep a hook fast. Never the person's home folder or a folder above it (a repository
/// of dotfiles there would make every file in the home one of its files): then there is none.
pub fn repo_root(cwd: &Path) -> Option<PathBuf> {
    repo_root_below(cwd, &crate::paths::user_home())
}

fn repo_root_below(cwd: &Path, home: &Path) -> Option<PathBuf> {
    let root = normalize(cwd).ancestors().find(|a| a.join(".git").exists()).map(Path::to_path_buf)?;
    let home = normalize(home);
    let real = |p: &Path| std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
    let covers_home = home.starts_with(&root) || real(&home).starts_with(real(&root));
    (!covers_home).then_some(root)
}

/// `p` with `.` and `..` resolved as written, links not followed.
fn normalize(p: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for c in p.components() {
        match c {
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            other => out.push(other.as_os_str()),
        }
    }
    out
}

/// `path` relative to the root of the repository `cwd` is in, with `/` between folders. None if it is outside that
/// repository, or isn't a plain relative path (see [`valid_path`]): the log never holds an absolute or home path.
pub fn repo_relative(path: &str, cwd: &Path) -> Option<String> {
    if path.is_empty() || path.chars().any(char::is_control) || path.contains("://") {
        return None;
    }
    let path = path.replace('\\', "/");
    let given = Path::new(&path);
    let lexical = normalize(&if given.is_absolute() { given.to_path_buf() } else { cwd.join(given) });
    let root = repo_root(cwd)?;
    // A file not there yet (one about to be written) is placed by the nearest folder above it that is.
    let rel = match (std::fs::canonicalize(&root), real_above(&lexical)) {
        (Ok(root), Some(real)) => real.strip_prefix(root).ok()?.to_path_buf(),
        _ => lexical.strip_prefix(&root).ok()?.to_path_buf(),
    };
    let parts: Vec<&str> = rel
        .components()
        .map(|c| match c {
            Component::Normal(s) => s.to_str(),
            _ => None,
        })
        .collect::<Option<_>>()?;
    let rel = parts.join("/");
    valid_path(&rel).then_some(rel)
}

/// `p` with its links followed as far as it exists: the real path of the nearest existing folder at or above it, and
/// the rest as written.
fn real_above(p: &Path) -> Option<PathBuf> {
    let mut rest = Vec::new();
    let mut at = p;
    loop {
        if let Ok(real) = std::fs::canonicalize(at) {
            return Some(rest.iter().rev().fold(real, |acc: PathBuf, part| acc.join(part)));
        }
        rest.push(at.file_name()?.to_os_string());
        at = at.parent()?;
    }
}

/// A file or folder a session says it is about to edit, relative to the root of the repository `cwd` is in: as
/// [`repo_relative`], and a folder (one there, or one written with a trailing `/` or `\`) ends in `/`. None for the
/// repository itself, or anything outside it.
pub fn repo_relative_intent(path: &str, cwd: &Path) -> Option<String> {
    let trimmed = path.trim();
    let folder_said = trimmed.ends_with('/') || trimmed.ends_with('\\');
    let bare = trimmed.trim_end_matches(['/', '\\']);
    let rel = repo_relative(bare, cwd)?;
    let given = Path::new(bare);
    let full = if given.is_absolute() { given.to_path_buf() } else { cwd.join(bare.replace('\\', "/")) };
    Some(if folder_said || full.is_dir() { format!("{rel}/") } else { rel })
}

/// Whether `t` is a plain path relative to a repository's root: not empty, at most 256 bytes, no control character,
/// not starting at a root or a drive letter, no backslash, no `..` or `.` part, no `?`, and no part that ends in `:`
/// (what a URL given as a path, `https://host/x?token=...`, leaves behind).
fn valid_path(t: &str) -> bool {
    let b = t.as_bytes();
    let drive = b.len() >= 2 && b[0].is_ascii_alphabetic() && b[1] == b':';
    !t.is_empty()
        && t.len() <= MAX_PATH
        && !t.chars().any(char::is_control)
        && !t.starts_with('/')
        && !t.contains('\\')
        && !t.contains('?')
        && !drive
        && t.split('/').all(|part| !part.is_empty() && part != ".." && part != "." && !part.ends_with(':'))
}

/// Whether the daemon keeps `t` as the target of an event of class `class`: a plain repo-relative path for a read,
/// edit or write, one of [`command_kinds`] for a shell call, nothing for any other class.
pub fn valid_target(class: &str, t: &str) -> bool {
    match class {
        "read" | "edit" | "write" => valid_path(t),
        "shell" => command_kinds().contains(t),
        _ => false,
    }
}

/// The file paths a patch in `apply_patch`'s format touches: only its `*** Add File:`, `*** Update File:` and
/// `*** Delete File:` lines. Never anything of its body.
pub fn patch_paths(text: &str) -> Vec<String> {
    text.lines()
        .filter_map(|l| {
            let rest = l.strip_prefix("*** ")?;
            let path = ["Add File: ", "Update File: ", "Delete File: "].iter().find_map(|p| rest.strip_prefix(p))?;
            (!path.is_empty()).then(|| path.to_string())
        })
        .collect()
}

/// The keys a file tool's input names its file by. `Path` is the Antigravity CLI's (`read_file`, `edit_file`; seen in
/// agy 1.6.1's hook payloads).
const PATH_KEYS: [&str; 7] = ["file_path", "notebook_path", "path", "absolute_path", "filePath", "target_file", "Path"];

/// What the activity log takes of a hook event: for a tool call, its name and targets; for any other event, nothing
/// but that it happened. `ev` is the event as the hook maps it (`start`, `prompt`, `tool`, `stop`, `end`). Reads only
/// the tool's name and input from the payload, never a prompt, a tool's output or a description.
pub fn reduce(agent: &str, ev: &str, payload: &Value, cwd: Option<&Path>) -> Option<ActivityInput> {
    if !KINDS.contains(&ev) {
        return None;
    }
    if ev != "tool" {
        return Some(ActivityInput::default());
    }
    let str_at = |k: &str| payload.get(k).and_then(Value::as_str);
    let raw = str_at("tool_name")
        .or_else(|| str_at("toolName"))
        .or_else(|| payload.get("toolCall")?.get("name")?.as_str())
        .or_else(|| str_at("tool"));
    let Some(tool) = raw.and_then(tool_name) else { return Some(ActivityInput::default()) };
    let input = tool_input(payload);
    let class = classify(agent, &tool);
    let mut targets: Vec<String> = Vec::new();
    match class {
        "read" | "edit" | "write" => {
            let paths: Vec<String> = if tool.eq_ignore_ascii_case("apply_patch") {
                patch_texts(&input).iter().flat_map(|t| patch_paths(t)).collect()
            } else {
                PATH_KEYS.iter().filter_map(|k| input.get(k)?.as_str().map(str::to_string)).collect()
            };
            if let Some(cwd) = cwd {
                for p in paths.iter().filter_map(|p| repo_relative(p, cwd)) {
                    if targets.len() < MAX_TARGETS && !targets.contains(&p) {
                        targets.push(p);
                    }
                }
            }
        }
        "shell" => targets.extend(shell_command(&input).map(|c| command_kind(&c))),
        _ => {}
    }
    Some(ActivityInput { tool: Some(tool), targets, on: None })
}

/// A tool call's input, wherever the agent's hook payload puts it.
fn tool_input(payload: &Value) -> Value {
    match (payload.get("tool_input"), payload.get("toolArgs")) {
        (Some(v), _) => v.clone(),
        (None, Some(Value::String(s))) => serde_json::from_str(s).unwrap_or(Value::Null),
        (None, Some(v)) => v.clone(),
        (None, None) => payload
            .get("toolCall")
            .and_then(|c| c.get("args"))
            .or_else(|| payload.get("args"))
            .cloned()
            .unwrap_or_default(),
    }
}

/// What a watch-full grant shows of a hook event that `reduce` leaves out: a prompt's text, or a tool call's command,
/// input and output. Read only in the hook, and only when the daemon handed it a content ticket (a grantee is watching
/// under a live grant). The keys are those of the agents' payloads in this file's tests; others are unverified.
pub fn content(_agent: &str, ev: &str, payload: &Value) -> Option<crate::grant::Content> {
    let text = |v: &Value| match v {
        Value::Null => None,
        Value::String(s) => Some(s.clone()),
        v => Some(v.to_string()),
    };
    let c = match ev {
        "prompt" => crate::grant::Content {
            prompt: ["prompt", "lastUserInput"].iter().find_map(|k| payload.get(k)?.as_str().map(str::to_string)),
            ..Default::default()
        },
        "tool" => {
            let mut input = tool_input(payload);
            let command = shell_command(&input);
            if let Value::Object(o) = &mut input {
                o.remove("command");
                o.remove("cmd");
                o.remove("CommandLine");
            }
            let input = match &input {
                Value::Object(o) if o.is_empty() => None,
                v => text(v),
            };
            let output = payload
                .get("tool_response")
                .map(|r| r.get("llmContent").unwrap_or(r))
                .or_else(|| payload.get("toolResult"))
                // The Antigravity CLI's PostToolUse: `result`, a string, and `error`, empty on success.
                .or_else(|| payload.get("result"))
                .and_then(text);
            crate::grant::Content { prompt: None, command, input, output, reply: None }
        }
        _ => return None,
    };
    (c != crate::grant::Content::default()).then_some(c)
}

/// The text of an `apply_patch` call: the input itself, or its `input`, `patch` or `command` (a string, or a list of
/// them).
fn patch_texts(input: &Value) -> Vec<String> {
    let texts = |v: &Value| -> Vec<String> {
        match v {
            Value::String(s) => vec![s.clone()],
            Value::Array(a) => a.iter().filter_map(Value::as_str).map(str::to_string).collect(),
            _ => Vec::new(),
        }
    };
    if input.is_string() {
        return texts(input);
    }
    ["input", "patch", "command"].iter().filter_map(|k| input.get(k)).flat_map(texts).collect()
}

/// The command line a shell tool runs: `command` or `cmd` (or the Antigravity CLI's `CommandLine`), a string, or a list
/// of arguments (`bash -c <line>` is the line). Codex 0.179.0 sends its shell tool as `Bash` with `command` a string.
fn shell_command(input: &Value) -> Option<String> {
    let v = input.get("command").or_else(|| input.get("cmd")).or_else(|| input.get("CommandLine"))?;
    match v {
        Value::String(s) => Some(s.clone()),
        Value::Array(a) => {
            let argv: Vec<&str> = a.iter().filter_map(Value::as_str).collect();
            let shell = argv.first().map(|s| s.rsplit(['/', '\\']).next().unwrap_or(s));
            match (shell, argv.get(1), argv.get(2)) {
                (Some("bash" | "sh" | "zsh"), Some(&"-c" | &"-lc"), Some(line)) => Some(line.to_string()),
                _ => Some(argv.join(" ")),
            }
        }
        _ => None,
    }
}

/// An age like `30m`, `2h`, `1d` or `1w`, in ms.
pub fn parse_age(s: &str) -> Result<i64> {
    let s = s.trim();
    let unit = match s.chars().last() {
        Some('m') => 60_000,
        Some('h') => 3_600_000,
        Some('d') => 86_400_000,
        Some('w') => 7 * 86_400_000,
        _ => bail!("'{s}' is not an age: give a number and m, h, d or w (30m, 2h, 1d, 1w)"),
    };
    let n: i64 = match s[..s.len() - 1].parse() {
        Ok(n) if n > 0 => n,
        _ => bail!("'{s}' is not an age: give a number and m, h, d or w (30m, 2h, 1d, 1w)"),
    };
    n.checked_mul(unit).ok_or_else(|| anyhow::anyhow!("'{s}' is too long ago"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn command_kinds() {
        let cases = [
            ("git commit -m x", "git commit"),
            ("FOO=bar SECRET=s3 git push", "git push"),
            ("sudo -E cargo test", "cargo test"),
            ("/usr/bin/git status", "git status"),
            ("git -C d commit", "git"),
            ("curl -H 'Authorization: Bearer S' https://h/?token=S", "curl"),
            ("S3CRETTOKEN --flag", "other"),
            ("cd x && cargo test", "other"),
            ("", "other"),
            ("npx jest", "other"),
            ("git S3CRET", "git"),
        ];
        for (cmd, kind) in cases {
            assert_eq!(command_kind(cmd), kind, "{cmd}");
            assert!(super::command_kinds().contains(kind), "{kind}");
        }
    }

    /// A repository in a temporary folder, with `sub` in it.
    fn repo() -> PathBuf {
        let dir = std::env::temp_dir().join(format!("huddle-activity-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(dir.join("repo/.git")).unwrap();
        std::fs::create_dir_all(dir.join("repo/sub")).unwrap();
        std::fs::create_dir_all(dir.join("outside")).unwrap();
        std::fs::write(dir.join("repo/sub/a.rs"), "").unwrap();
        dir
    }

    #[test]
    fn repo_relative_paths() {
        let dir = repo();
        let root = dir.join("repo");
        let sub = root.join("sub");
        // From a subfolder: relative to the root, whether given relative or in full.
        assert_eq!(repo_relative("a.rs", &sub).as_deref(), Some("sub/a.rs"));
        assert_eq!(repo_relative(&sub.join("a.rs").display().to_string(), &sub).as_deref(), Some("sub/a.rs"));
        assert_eq!(repo_relative("../top.rs", &sub).as_deref(), Some("top.rs"));
        assert_eq!(repo_relative("./new/b.rs", &sub).as_deref(), Some("sub/new/b.rs"));
        // Backslashes are folder breaks.
        assert_eq!(repo_relative(r"new\c.rs", &sub).as_deref(), Some("sub/new/c.rs"));
        // A worktree's `.git` is a file.
        std::fs::create_dir_all(dir.join("wt")).unwrap();
        std::fs::write(dir.join("wt/.git"), "gitdir: x").unwrap();
        assert_eq!(repo_relative("d.rs", &dir.join("wt")).as_deref(), Some("d.rs"));
        // Outside the repository, escaping it, odd characters, too long, or no repository: nothing.
        assert_eq!(repo_relative(&dir.join("outside/x").display().to_string(), &sub), None);
        assert_eq!(repo_relative("/etc/passwd", &sub), None);
        assert_eq!(repo_relative("../../outside/x", &sub), None);
        assert_eq!(repo_relative("../../../../../../../../x", &sub), None);
        assert_eq!(repo_relative("a\nb.rs", &sub), None);
        assert_eq!(repo_relative("a\0b.rs", &sub), None);
        assert_eq!(repo_relative(&"x".repeat(300), &sub), None);
        assert_eq!(repo_relative("", &sub), None);
        assert_eq!(repo_relative("..", &root), None);
        assert_eq!(repo_relative("x", &dir.join("outside")), None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_url_given_as_a_path_is_no_target() {
        let dir = repo();
        let sub = dir.join("repo/sub");
        let url = "https://example.invalid/export?token=hdlSECRET123";
        for (tool, key) in [("read_file", "absolute_path"), ("Read", "file_path"), ("view", "path")] {
            let payload = json!({"tool_name": tool, "tool_input": {key: url}});
            let reduced = reduce("gemini", "tool", &payload, Some(&sub)).unwrap();
            assert!(reduced.targets.is_empty(), "{tool}: {:?}", reduced.targets);
        }
        // Nor does the daemon keep what such a path leaves behind, from a hook of an older build.
        for t in ["sub/https:/example.invalid/export?token=hdlSECRET123", "a?b", "https:/x", "sub/c:/x"] {
            assert!(!valid_target("read", t), "{t}");
        }
        assert!(valid_target("read", "sub/a.rs"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_repository_at_or_above_the_home_folder_is_none() {
        let dir = repo();
        let home = dir.join("home");
        std::fs::create_dir_all(home.join(".git")).unwrap();
        std::fs::create_dir_all(home.join("scratch")).unwrap();
        std::fs::create_dir_all(home.join("code/.git")).unwrap();
        // A repository of dotfiles in the home: none, from the home or below it.
        assert_eq!(repo_root_below(&home.join("scratch"), &home), None);
        assert_eq!(repo_root_below(&home, &home), None);
        // One above the home: none either.
        assert_eq!(repo_root_below(&home.join("scratch"), &home.join("scratch")), None);
        // A repository inside the home is one.
        assert_eq!(repo_root_below(&home.join("code"), &home), Some(home.join("code")));
        assert_eq!(repo_root_below(&dir.join("repo/sub"), &home), Some(dir.join("repo")));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    #[cfg(unix)]
    fn a_symlink_into_the_repo_resolves() {
        let dir = repo();
        std::os::unix::fs::symlink(dir.join("repo"), dir.join("link")).unwrap();
        let sub = dir.join("repo/sub");
        assert_eq!(repo_relative(&dir.join("link/sub/a.rs").display().to_string(), &sub).as_deref(), Some("sub/a.rs"));
        // And one out of it does not.
        std::os::unix::fs::symlink(dir.join("outside"), dir.join("repo/out")).unwrap();
        std::fs::write(dir.join("outside/s"), "").unwrap();
        assert_eq!(repo_relative("../out/s", &sub), None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn what_a_session_says_it_will_edit_is_one_path_however_it_is_written() {
        let dir = repo();
        let (root, sub) = (dir.join("repo"), dir.join("repo/sub"));
        std::os::unix::fs::symlink(dir.join("repo"), dir.join("link")).unwrap();
        std::os::unix::fs::symlink(dir.join("outside"), dir.join("repo/out")).unwrap();
        let rel = |p: &str, cwd: &Path| repo_relative_intent(p, cwd);
        // A file there, a file not there yet, by a link, by `..`, with Windows' separators: one path each.
        for (given, cwd) in [
            ("a.rs", &sub),
            ("sub/a.rs", &root),
            ("./sub/../sub/a.rs", &root),
            (r"sub\a.rs", &root),
            (&*dir.join("link/sub/a.rs").display().to_string(), &sub),
        ] {
            assert_eq!(rel(given, cwd).as_deref(), Some("sub/a.rs"), "{given}");
        }
        assert_eq!(rel(&dir.join("link/sub/new/b.rs").display().to_string(), &sub).as_deref(), Some("sub/new/b.rs"));
        // A folder ends in `/`: one that is there, or one written so, with either separator.
        for given in ["sub", "sub/", r"sub\", "./sub/../sub"] {
            assert_eq!(rel(given, &root).as_deref(), Some("sub/"), "{given}");
        }
        assert_eq!(rel("later/", &root).as_deref(), Some("later/"));
        // A worktree, or a clone in another folder: relative to its own root, so the same path.
        std::fs::create_dir_all(dir.join("wt/sub")).unwrap();
        std::fs::write(dir.join("wt/.git"), "gitdir: x").unwrap();
        assert_eq!(rel("sub/a.rs", &dir.join("wt")).as_deref(), Some("sub/a.rs"));
        // Never the repository itself, nor anything outside it, through a link or `..`.
        for given in ["", ".", "/", "..", "../outside/x", "out/s", "/etc/passwd"] {
            assert_eq!(rel(given, &root), None, "{given}");
        }
        assert_eq!(rel(&dir.join("outside").display().to_string(), &root), None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn patch_paths_only_headers() {
        let patch = "*** Begin Patch\n*** Update File: src/lib.rs\n@@\n-old SECRET_BODY\n+new SECRET_BODY\n\
                     *** Add File: src/new.rs\n+SECRET_BODY\n*** Delete File: old.rs\n*** End Patch\n";
        let paths = patch_paths(patch);
        assert_eq!(paths, ["src/lib.rs", "src/new.rs", "old.rs"]);
        assert!(!format!("{paths:?}").contains("SECRET_BODY"));
    }

    const M: &str = "PLANTEDSECRET";

    #[test]
    fn reduce_never_copies_text() {
        let dir = repo();
        let sub = dir.join("repo/sub");
        let outside = dir.join("outside").join(M).display().to_string();
        let fixtures: Vec<(&str, &str, Value)> = vec![
            (
                "claude-code",
                "tool",
                json!({"tool_name": "Write", "tool_input": {"file_path": "a.rs", "content": M},
                "tool_response": M}),
            ),
            ("claude-code", "tool", json!({"tool_name": "Write", "tool_input": {"file_path": outside, "content": M}})),
            (
                "claude-code",
                "tool",
                json!({"tool_name": "Edit", "tool_input": {"file_path": "a.rs", "old_string": M,
                "new_string": M}, "tool_response": {"filePath": M}}),
            ),
            (
                "claude-code",
                "tool",
                json!({"tool_name": "MultiEdit", "tool_input": {"file_path": "a.rs",
                "edits": [{"old_string": M, "new_string": M}]}}),
            ),
            (
                "claude-code",
                "tool",
                json!({"tool_name": "Bash", "tool_input": {"command": format!("git commit -m {M}"),
                "description": M}, "tool_response": {"stdout": M}}),
            ),
            ("claude-code", "tool", json!({"tool_name": "Bash", "tool_input": {"command": format!("{M} --x")}})),
            ("claude-code", "tool", json!({"tool_name": "Grep", "tool_input": {"pattern": M, "path": "."}})),
            ("claude-code", "tool", json!({"tool_name": "Glob", "tool_input": {"pattern": M}})),
            (
                "claude-code",
                "tool",
                json!({"tool_name": "WebFetch", "tool_input": {"url": format!("https://{M}/"),
                "prompt": M}}),
            ),
            ("claude-code", "tool", json!({"tool_name": "Task", "tool_input": {"description": M, "prompt": M}})),
            ("claude-code", "tool", json!({"tool_name": "mcp__x__y", "tool_input": {"q": M}})),
            ("claude-code", "prompt", json!({"hook_event_name": "UserPromptSubmit", "prompt": M})),
            (
                "codex",
                "tool",
                json!({"tool_name": "exec_command", "tool_input": {"cmd": ["bash", "-lc",
                format!("cargo test {M}")]}}),
            ),
            (
                "codex",
                "tool",
                json!({"tool_name": "apply_patch", "tool_input": {"command": ["apply_patch",
                format!("*** Begin Patch\n*** Update File: a.rs\n@@\n-{M}\n+{M}\n*** End Patch")]}}),
            ),
            (
                "gemini",
                "tool",
                json!({"tool_name": "run_shell_command", "tool_input": {"command": format!("ls {M}")},
                "tool_response": {"llmContent": M}}),
            ),
            ("gemini", "tool", json!({"tool_name": "write_file", "tool_input": {"file_path": "a.rs", "content": M}})),
            (
                "copilot",
                "tool",
                json!({"toolName": "bash", "toolArgs":
                serde_json::to_string(&json!({"command": format!("npm test {M}")})).unwrap(), "toolResult": M}),
            ),
            (
                "cursor",
                "tool",
                json!({"tool_name": "edit_file", "tool_input": {"target_file": "a.rs",
                "code_edit": M, "instructions": M}}),
            ),
            (
                "antigravity",
                "tool",
                json!({"toolCall": {"name": "run_command", "args": {"CommandLine": M}},
                "lastUserInput": M}),
            ),
            ("antigravity", "prompt", json!({"lastUserInput": M})),
            // Shaped as real sessions sent them (codex-cli 0.179.0 and agy 1.6.1 on Linux): Codex's shell tool is
            // `Bash` with `command` a string, its `apply_patch` has the patch in `command`; the Antigravity CLI names
            // a file in `Path` and a command in `CommandLine`.
            (
                "codex",
                "tool",
                json!({"tool_name": "Bash", "tool_use_id": "call_1", "turn_id": "t",
                "tool_input": {"command": format!("cargo test {M}")}, "tool_response": M}),
            ),
            (
                "codex",
                "tool",
                json!({"tool_name": "apply_patch", "tool_target_is_remote": false, "tool_input": {"command":
                format!("*** Begin Patch\n*** Update File: a.rs\n@@\n-{M}\n+{M}\n*** End Patch\n")},
                "tool_response": M}),
            ),
            (
                "antigravity",
                "tool",
                json!({"stepIdx": 2, "toolCall": {"id": "call_1", "name": "read_file",
                "args": {"Path": sub.join("a.rs").display().to_string()}}, "result": M, "error": ""}),
            ),
            (
                "antigravity",
                "tool",
                json!({"stepIdx": 3, "toolCall": {"id": "call_2", "name": "edit_file",
                "args": {"Path": sub.join("a.rs").display().to_string(), "Target": M, "Replacement": M}}}),
            ),
            (
                "antigravity",
                "tool",
                json!({"stepIdx": 4, "toolCall": {"id": "call_3", "name": "run_command",
                "args": {"CommandLine": format!("cargo test {M}"), "WaitMsBeforeAsync": 5000, "toolSummary": M}},
                "result": M, "error": ""}),
            ),
        ];
        let mut targets = Vec::new();
        for (agent, ev, payload) in &fixtures {
            let reduced = reduce(agent, ev, payload, Some(&sub));
            let out = serde_json::to_string(&reduced).unwrap();
            assert!(!out.contains(M), "{agent} {ev}: {out}");
            assert!(reduced.is_some(), "{agent} {ev}");
            targets.push(reduced.unwrap().targets);
        }
        assert_eq!(targets[0], ["sub/a.rs"]);
        assert!(targets[1].is_empty());
        assert_eq!(targets[4], ["git commit"]);
        assert_eq!(targets[5], ["other"]);
        assert_eq!(targets[12], ["cargo test"]);
        assert_eq!(targets[13], ["sub/a.rs"]);
        assert_eq!(targets[16], ["npm test"]);
        assert_eq!(targets[17], ["sub/a.rs"]);
        assert_eq!(targets[18], ["other"], "an Antigravity command is a shell call");
        assert_eq!(targets[20], ["cargo test"]);
        assert_eq!(targets[21], ["sub/a.rs"]);
        assert_eq!(targets[22], ["sub/a.rs"]);
        assert_eq!(targets[23], ["sub/a.rs"]);
        assert_eq!(targets[24], ["cargo test"]);
        let mcp = reduce("claude-code", "tool", &fixtures[10].2, Some(&sub)).unwrap();
        assert_eq!(mcp.tool.as_deref(), Some("mcp:x:y"));
        // Anything but a tool call carries nothing; an event the log doesn't know, not even that.
        assert_eq!(reduce("claude-code", "prompt", &json!({"prompt": M}), None), Some(ActivityInput::default()));
        assert_eq!(reduce("claude-code", "doing", &json!({}), None), None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn content_is_read_from_each_agents_payload() {
        use crate::grant::Content;
        let c = |agent: &str, ev: &str, payload: Value| content(agent, ev, &payload);
        // Claude Code: a prompt; a shell call with its output; a file write, whose input is all there is.
        assert_eq!(
            c("claude-code", "prompt", json!({"hook_event_name": "UserPromptSubmit", "prompt": "fix it"})),
            Some(Content { prompt: Some("fix it".into()), ..Default::default() })
        );
        assert_eq!(
            c(
                "claude-code",
                "tool",
                json!({"tool_name": "Bash", "tool_input": {"command": "cargo test", "description": "run"},
                "tool_response": {"stdout": "ok", "stderr": ""}})
            ),
            Some(Content {
                prompt: None,
                command: Some("cargo test".into()),
                input: Some(r#"{"description":"run"}"#.into()),
                output: Some(r#"{"stdout":"ok","stderr":""}"#.into()),
                reply: None,
            })
        );
        assert_eq!(
            c(
                "claude-code",
                "tool",
                json!({"tool_name": "Write", "tool_input": {"file_path": "a.rs", "content": "x"},
                "tool_response": "written"})
            ),
            Some(Content {
                input: Some(r#"{"file_path":"a.rs","content":"x"}"#.into()),
                output: Some("written".into()),
                ..Default::default()
            })
        );
        // Codex: an argument list, its shell line taken out.
        let codex = c(
            "codex",
            "tool",
            json!({"tool_name": "exec_command", "tool_input": {"cmd": ["bash", "-lc", "ls -la"],
            "workdir": "/w"}}),
        )
        .unwrap();
        assert_eq!((codex.command.as_deref(), codex.input.as_deref()), (Some("ls -la"), Some(r#"{"workdir":"/w"}"#)));
        // Gemini: the output's llmContent.
        let gemini = c(
            "gemini",
            "tool",
            json!({"tool_name": "run_shell_command", "tool_input": {"command": "ls"},
            "tool_response": {"llmContent": "a.rs", "returnDisplay": "a.rs"}}),
        )
        .unwrap();
        assert_eq!(
            (gemini.command.as_deref(), gemini.input, gemini.output.as_deref()),
            (Some("ls"), None, Some("a.rs"))
        );
        // Copilot: arguments as a JSON string, the result as toolResult.
        let copilot = c(
            "copilot",
            "tool",
            json!({"toolName": "bash", "toolArgs": r#"{"command":"npm test"}"#,
            "toolResult": "passed"}),
        )
        .unwrap();
        assert_eq!((copilot.command.as_deref(), copilot.output.as_deref()), (Some("npm test"), Some("passed")));
        // Antigravity: a prompt is its lastUserInput; a tool call's args.
        assert_eq!(
            c("antigravity", "prompt", json!({"lastUserInput": "hello"})).unwrap().prompt.as_deref(),
            Some("hello")
        );
        let ag = c(
            "antigravity",
            "tool",
            json!({"toolCall": {"name": "run_command", "args": {"CommandLine": "make", "WaitMsBeforeAsync": 5000}},
            "result": "Command exited with code 0.", "error": ""}),
        )
        .unwrap();
        assert_eq!(
            (ag.command.as_deref(), ag.input.as_deref(), ag.output.as_deref()),
            (Some("make"), Some(r#"{"WaitMsBeforeAsync":5000}"#), Some("Command exited with code 0."))
        );
        // Codex 0.179.0: `Bash` with the command as a string, and its output a string.
        let codex = c(
            "codex",
            "tool",
            json!({"tool_name": "Bash", "tool_input": {"command": "cat notes.txt"}, "tool_response": "red"}),
        )
        .unwrap();
        assert_eq!(
            (codex.command.as_deref(), codex.input, codex.output.as_deref()),
            (Some("cat notes.txt"), None, Some("red"))
        );
        // Any other event, or nothing to show: none.
        for ev in ["start", "stop", "end", "doing"] {
            assert_eq!(c("claude-code", ev, json!({"prompt": "x", "tool_response": "y"})), None, "{ev}");
        }
        assert_eq!(c("claude-code", "tool", json!({"tool_name": "Bash"})), None);
        assert_eq!(c("claude-code", "prompt", json!({})), None);
    }

    #[test]
    fn content_is_capped_and_cleaned() {
        use crate::grant::{Content, MAX_COMMAND, MAX_INPUT, MAX_OUTPUT, MAX_PROMPT, tidy_content};
        let ticket = format!("hd1-{}", "A".repeat(80));
        let c = tidy_content(Content {
            prompt: Some(format!("rename \u{202E}dorp\u{202C} it\u{200B}\u{E0041} \x1b[31mred\x1b[0m\nnext {ticket}")),
            command: Some("y".repeat(MAX_COMMAND + 10)),
            input: Some("i".repeat(MAX_INPUT)),
            output: Some("  \u{200B} ".into()),
            reply: Some(format!("r{}", "e".repeat(crate::joined::MAX_REPLY + 5))),
        });
        assert_eq!(c.reply.as_ref().map(|r| r.chars().count()), Some(crate::joined::MAX_REPLY + 1));
        let prompt = c.prompt.unwrap();
        assert!(prompt.starts_with("rename dorp it [31mred[0m\nnext "), "{prompt}");
        assert!(!prompt.contains(&ticket) && prompt.contains("(team link)"), "{prompt}");
        let command = c.command.unwrap();
        assert_eq!(command.chars().count(), MAX_COMMAND + 1);
        assert!(command.ends_with('…'));
        // Exactly at the cap: as it was.
        assert_eq!(c.input.unwrap(), "i".repeat(MAX_INPUT));
        // Nothing left to show: none.
        assert_eq!(c.output, None);
        let long = tidy_content(Content {
            prompt: Some("p".repeat(MAX_PROMPT * 2)),
            output: Some("o".repeat(MAX_OUTPUT * 3)),
            ..Default::default()
        });
        assert_eq!(long.prompt.unwrap().chars().count(), MAX_PROMPT + 1);
        assert_eq!(long.output.unwrap().chars().count(), MAX_OUTPUT + 1);
    }

    #[test]
    fn classify_table() {
        for (tool, class) in [
            ("Read", "read"),
            ("read_many_files", "read"),
            ("Edit", "edit"),
            ("MultiEdit", "edit"),
            ("apply_patch", "edit"),
            ("Write", "write"),
            ("create_file", "write"),
            ("Bash", "shell"),
            ("exec_command", "shell"),
            ("run_terminal_cmd", "shell"),
            ("run_command", "shell"),
            ("Grep", "search"),
            ("Glob", "search"),
            ("WebFetch", "web"),
            ("google_web_search", "web"),
            ("Task", "subagent"),
            ("TodoWrite", "todo"),
            ("update_plan", "todo"),
            ("mcp:x:y", "mcp"),
            ("SomethingNew", "other"),
        ] {
            assert_eq!(classify("any", tool), class, "{tool}");
            assert!(CLASSES.contains(&class));
        }
        assert_eq!(tool_name("mcp__My Server__do_it").as_deref(), Some("mcp:my-server:do-it"));
        assert_eq!(tool_name("Edit").as_deref(), Some("Edit"));
        assert_eq!(tool_name("rm -rf /"), None);
        assert_eq!(tool_name(&"x".repeat(65)), None);
        assert_eq!(tool_name("mcp__x"), None);
    }

    #[test]
    fn valid_targets() {
        assert!(valid_target("edit", "src/lib.rs"));
        assert!(valid_target("read", "a"));
        assert!(valid_target("shell", "git push"));
        assert!(valid_target("shell", "other"));
        // What the daemon refuses, whatever a local process sends it.
        assert!(!valid_target("read", "/etc/passwd"));
        assert!(!valid_target("edit", "../x"));
        assert!(!valid_target("edit", "a/../../x"));
        assert!(!valid_target("write", r"C:\x"));
        assert!(!valid_target("write", "C:/x"));
        assert!(!valid_target("write", "a\nb"));
        assert!(!valid_target("write", &"x".repeat(257)));
        assert!(!valid_target("write", ""));
        assert!(!valid_target("shell", "git push --force origin S3CRET"));
        assert!(!valid_target("shell", "src/lib.rs"));
        assert!(!valid_target("search", "src"));
        assert!(!valid_target("web", "https://h"));
    }

    #[test]
    fn ages() {
        assert_eq!(parse_age("30m").unwrap(), 30 * 60_000);
        assert_eq!(parse_age("2h").unwrap(), 2 * 3_600_000);
        assert_eq!(parse_age("1d").unwrap(), 86_400_000);
        assert_eq!(parse_age("1w").unwrap(), 7 * 86_400_000);
        for bad in ["", "h", "0h", "-1h", "1y", "1.5h", "99999999999999999w"] {
            assert!(parse_age(bad).is_err(), "{bad}");
        }
    }

    fn wire(seq: u64) -> WireEvent {
        WireEvent {
            session: ulid::Ulid::generate().to_string(),
            seq,
            at: 1_000_000,
            label: "api-codex".into(),
            agent: "codex".into(),
            repo: Some("Acme/API.git".into()),
            kind: "tool".into(),
            tool: Some("Edit".into()),
            class: Some("edit".into()),
            target: Some("src/lib.rs".into()),
            branch: None,
        }
    }

    #[test]
    fn tidy_keeps_only_what_a_well_formed_event_can_hold() {
        let (now, keep) = (1_000_500, 1_000);
        // A branch: a plain name, or none. An older build's event, which has none, is the same event.
        for (b, kept) in [("feat/login-2", true), ("a b", false), ("x\u{202e}y", false), ("", false)] {
            let e = WireEvent { branch: Some(b.into()), ..wire(1) };
            assert_eq!(tidy(e, now, keep).unwrap().branch.as_deref(), kept.then_some(b));
        }
        assert!(!serde_json::to_string(&wire(1)).unwrap().contains("branch"));
        let ok = tidy(wire(1), now, keep).unwrap();
        // The repository as projects list it.
        assert_eq!(ok.repo.as_deref(), Some("acme/api"));
        assert_eq!((ok.class.as_deref(), ok.target.as_deref()), (Some("edit"), Some("src/lib.rs")));
        let bad = |f: &dyn Fn(&mut WireEvent)| {
            let mut e = wire(1);
            f(&mut e);
            tidy(e, now, keep)
        };
        assert!(bad(&|e| e.session = "claude-code:abc".into()).is_none(), "an id that is no ULID");
        assert!(bad(&|e| e.session = e.session.to_lowercase()).is_none(), "a ULID not as the origin writes it");
        assert!(bad(&|e| e.seq = 0).is_none());
        assert!(bad(&|e| e.seq = u64::MAX).is_none());
        assert!(bad(&|e| e.kind = "prompt-text".into()).is_none(), "an unknown kind");
        assert!(bad(&|e| e.tool = Some("x".repeat(101))).is_none(), "an over-long tool");
        assert!(bad(&|e| e.tool = Some("rm -rf /".into())).is_none(), "a tool that isn't plain");
        assert!(bad(&|e| e.at = now - keep - 1).is_none(), "older than the cutoff");
        assert!(bad(&|e| e.label = "Fix the login bug".into()).is_none(), "a label that is no slug");
        assert!(bad(&|e| e.agent = "a".repeat(33)).is_none());
        assert!(bad(&|e| e.repo = Some("a".repeat(101))).is_none());
        assert!(bad(&|e| e.repo = Some("acme/api\nx".into())).is_none(), "a repo of more than one line");
        // A path with `..` for a read: the target goes, the event stays.
        let up = bad(&|e| {
            e.class = Some("read".into());
            e.target = Some("../../home/alex/.ssh/id_ed25519".into());
        })
        .unwrap();
        assert_eq!((up.class.as_deref(), up.target), (Some("read"), None));
        // An absolute path, or a shell target that is no command kind.
        assert_eq!(bad(&|e| e.target = Some("/etc/passwd".into())).unwrap().target, None);
        let shell = bad(&|e| {
            e.class = Some("shell".into());
            e.target = Some("curl https://example.invalid/?token=x".into());
        })
        .unwrap();
        assert_eq!(shell.target, None);
        let shell = bad(&|e| {
            e.class = Some("shell".into());
            e.target = Some("cargo test".into());
        })
        .unwrap();
        assert_eq!(shell.target.as_deref(), Some("cargo test"));
        // An unknown class is `other`, with no target.
        let other = bad(&|e| e.class = Some("exfiltrate".into())).unwrap();
        assert_eq!((other.class.as_deref(), other.target), (Some("other"), None));
        // A target with no class has nothing to be checked against.
        assert_eq!(bad(&|e| e.class = None).unwrap().target, None);
        // A clock ahead of ours: the event is kept at our time.
        assert_eq!(bad(&|e| e.at = now + 10_000_000).unwrap().at, now);
    }
}
