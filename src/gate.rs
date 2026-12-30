//! The approval gate's policy: which tool calls in a project wait for a teammate's approval, how a call is matched
//! against it, and the settings entry the agents need for it. Pure: no I/O but the file system lookups
//! `activity::repo_relative` makes to place a path in its repository.
//!
//! A policy is a list of rules; a call is gated when any rule matches, and a rule matches when all of its terms hold:
//! `rule := term ("+" term)*`, `term := all | writes | tool:GLOB | class:CLASS | command:KIND | path:GLOB`.
//! `command:` terms are best effort (shell quoting is not parsed); `class:shell` is the sound rule for shell commands.

use crate::{activity, approval};
use anyhow::{Result, bail};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::Path;

/// The file `huddle gate off` leaves when the daemon is not running, for it to record at its next start.
pub fn pending_off_path() -> std::path::PathBuf {
    crate::paths::home().join("gate-off-pending.json")
}

/// Bounds. These are policy choices, not measurements.
pub const MAX_RULES: usize = 32;
pub const MAX_TERMS: usize = 8;
pub const MAX_TERM_LEN: usize = 200;
pub const MAX_APPROVERS: usize = 16;

/// One project's policy, as a `policy` row of the approval record holds it. The order of the fields is part of its
/// hash only through canonical JSON, which sorts them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Policy {
    pub v: u32,
    /// The project's id.
    pub project: String,
    /// Each rule's text, as `parse_rule` writes it.
    pub rules: Vec<String>,
    /// Who may answer. Empty: anyone with a live approve grant. `[YOU]`: the session's own person, asked by the agent
    /// itself (Claude Code's own prompt); an agent that cannot ask so is refused the call.
    pub approvers: Vec<String>,
    pub wait_secs: u64,
}

impl Policy {
    /// `approval::policy_hash` of it.
    pub fn hash(&self) -> String {
        approval::policy_hash(self)
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Rule {
    /// The rule as written back: its terms joined by `+`.
    pub text: String,
    pub terms: Vec<Term>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Term {
    All,
    /// Any call not known to be read-only.
    Writes,
    Tool(String),
    Class(&'static str),
    Command(String),
    Path(String),
}

/// The classes `writes` covers: anything not known to be read-only, so an unknown tool is gated.
const WRITES: [&str; 5] = ["edit", "write", "shell", "mcp", "other"];

/// A tool name glob: `[A-Za-z0-9_.:-]` and `*`.
fn tool_glob_ok(g: &str) -> bool {
    !g.is_empty() && g.bytes().all(|b| b.is_ascii_alphanumeric() || b"_.:-*".contains(&b))
}

/// A repository-relative path glob: no leading `/`, no backslash, no empty, `.` or `..` part, no control character.
fn path_glob_ok(g: &str) -> bool {
    !g.is_empty()
        && !g.starts_with('/')
        && !g.contains('\\')
        && !g.chars().any(char::is_control)
        && g.split('/').all(|p| !p.is_empty() && p != "." && p != "..")
}

fn parse_term(t: &str) -> Result<Term> {
    if t.is_empty() {
        bail!("a rule has an empty term");
    }
    if t.chars().count() > MAX_TERM_LEN {
        bail!("a term is longer than {MAX_TERM_LEN} characters");
    }
    Ok(match t.split_once(':') {
        None if t == "all" => Term::All,
        None if t == "writes" => Term::Writes,
        Some(("tool", g)) if tool_glob_ok(g) => Term::Tool(g.to_string()),
        Some(("tool", _)) => bail!("'{t}': a tool name takes letters, digits, _ . : - and *"),
        Some(("class", c)) => match activity::CLASSES.iter().find(|k| **k == c) {
            Some(k) => Term::Class(k),
            None => bail!("'{t}': the classes are {}", activity::CLASSES.join(", ")),
        },
        Some(("command", k)) if activity::command_kinds().contains(k) => Term::Command(k.to_string()),
        Some(("command", _)) => bail!("'{t}' is not a command kind Huddle knows (such as git push, rm, curl)"),
        Some(("path", g)) if path_glob_ok(g) => Term::Path(g.to_string()),
        Some(("path", _)) => {
            bail!("'{t}': a path is relative to the repository, with no leading /, no backslash and no . or .. part")
        }
        _ => bail!("'{t}' is not a term: use all, writes, tool:NAME, class:CLASS, command:KIND or path:GLOB"),
    })
}

/// A rule: terms joined by `+`, all of which must hold.
pub fn parse_rule(s: &str) -> Result<Rule> {
    let parts: Vec<&str> = s.split('+').map(str::trim).collect();
    if parts.len() > MAX_TERMS {
        bail!("a rule has more than {MAX_TERMS} terms");
    }
    let terms = parts.iter().map(|t| parse_term(t)).collect::<Result<Vec<_>>>()?;
    Ok(Rule { text: parts.join("+"), terms })
}

/// A project's policy from what `huddle gate set` was given. The wait defaults to `approval::DEFAULT_WAIT_SECS`.
/// The approver that means the session's own person. Not a name a person can have (names are lowercase letters,
/// digits and hyphens), so an older Huddle that folds such a policy finds no teammate of that name and refuses the
/// call: it stays gated.
pub const YOU: &str = "@you";

/// Whether a policy's calls are asked of the session's own person.
pub fn asks_you(approvers: &[String]) -> bool {
    approvers.iter().any(|a| a == YOU)
}

pub fn parse_policy(project: &str, rules: &[String], approvers: &[String], wait_secs: Option<u64>) -> Result<Policy> {
    if rules.is_empty() {
        bail!("give at least one rule (such as writes, class:shell or command:git push)");
    }
    if rules.len() > MAX_RULES {
        bail!("a policy has at most {MAX_RULES} rules");
    }
    let mut texts: Vec<String> = Vec::new();
    for r in rules {
        let t = parse_rule(r)?.text;
        if !texts.contains(&t) {
            texts.push(t);
        }
    }
    if approvers.len() > MAX_APPROVERS {
        bail!("a policy names at most {MAX_APPROVERS} approvers");
    }
    let mut people: Vec<String> = Vec::new();
    if asks_you(approvers) {
        if approvers.iter().any(|a| a != YOU) {
            bail!("a rule waits for you, or for teammates: not both");
        }
        people.push(YOU.to_string());
    }
    for a in approvers.iter().filter(|a| *a != YOU) {
        if !(1..=64).contains(&a.len()) || !a.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        {
            bail!("'{a}' is not a teammate's name");
        }
        if !people.contains(a) {
            people.push(a.clone());
        }
    }
    let wait = wait_secs.unwrap_or(approval::DEFAULT_WAIT_SECS);
    if !(approval::MIN_WAIT_SECS..=approval::MAX_WAIT_SECS).contains(&wait) {
        bail!("the wait is {} to {} seconds", approval::MIN_WAIT_SECS, approval::MAX_WAIT_SECS);
    }
    Ok(Policy { v: 1, project: project.to_string(), rules: texts, approvers: people, wait_secs: wait })
}

/// What the gate knows of one call, for matching.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct CallFacts {
    /// The tool's name as the agent sent it.
    pub tool: String,
    /// One of `activity::CLASSES`.
    pub class: &'static str,
    /// For a shell call, the command kind of each segment.
    pub commands: Vec<String>,
    /// A shell call whose command runs something not seen here (a substitution, another shell, eval).
    pub opaque: bool,
    /// The repository-relative paths of the files it names in the repository it is judged in (the working folder's,
    /// in what `facts` gives).
    pub paths: Vec<String>,
    /// It names a file in that repository that cannot be written as a plain relative path (a name that is not UTF-8
    /// or has a control character): it counts as matching every `path:` term.
    pub any_path: bool,
    /// The files it names, by the repository each is in, the working folder's among them.
    pub placed: Vec<Placed>,
    /// Folders a shell command names for git (`git -C`, `--work-tree=`) or moves to (`cd`), as written.
    pub dirs: Vec<String>,
}

/// The files a call names in one repository.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct Placed {
    /// The repository's root, links resolved.
    pub root: std::path::PathBuf,
    pub paths: Vec<String>,
    pub any_path: bool,
}

impl CallFacts {
    /// The facts as judged in the repository at `root`: its paths only.
    pub fn in_repo(&self, root: &Path) -> CallFacts {
        let p = self.placed.iter().find(|p| p.root == root);
        CallFacts {
            paths: p.map(|p| p.paths.clone()).unwrap_or_default(),
            any_path: p.is_some_and(|p| p.any_path),
            ..self.clone()
        }
    }
}

/// `p` with `.` and `..` resolved as written.
fn lexical(p: &Path) -> std::path::PathBuf {
    let mut out = std::path::PathBuf::new();
    for c in p.components() {
        match c {
            std::path::Component::CurDir => {}
            std::path::Component::ParentDir => {
                out.pop();
            }
            other => out.push(other.as_os_str()),
        }
    }
    out
}

/// `p` with links resolved, if it exists. On Windows without the `\\?\` prefix the resolved form of a disk path has,
/// which git and other programs do not all take.
pub fn canonical(p: &Path) -> Option<std::path::PathBuf> {
    let real = std::fs::canonicalize(p).ok()?;
    if cfg!(windows)
        && let Some(rest) = real.to_str().and_then(|s| s.strip_prefix(r"\\?\"))
        && rest.as_bytes().get(1) == Some(&b':')
    {
        return Some(std::path::PathBuf::from(rest));
    }
    Some(real)
}

/// `p` with links resolved as far as it exists: the longest part of it that exists, resolved, and the rest as written.
/// So a new file through a linked folder is placed where it will be written.
fn resolved(p: &Path) -> std::path::PathBuf {
    let mut rest: Vec<&std::ffi::OsStr> = Vec::new();
    let mut at = p;
    loop {
        if let Some(real) = canonical(at) {
            let mut out = real;
            out.extend(rest.iter().rev());
            return out;
        }
        match (at.parent(), at.file_name()) {
            (Some(parent), Some(name)) => {
                rest.push(name);
                at = parent;
            }
            _ => return p.to_path_buf(),
        }
    }
}

/// Where a path a call names is: the root of the repository it is in, and its path there, or None (`any_path`) when
/// it cannot be written as a plain relative path. None at all when it is in no repository.
pub fn place(path: &str, cwd: &Path) -> Option<(std::path::PathBuf, Option<String>)> {
    if path.is_empty() || path.contains("://") {
        return None;
    }
    let path = if cfg!(windows) { path.replace('\\', "/") } else { path.to_string() };
    let given = Path::new(&path);
    let full = resolved(&lexical(&if given.is_absolute() { given.to_path_buf() } else { cwd.join(given) }));
    let root = activity::repo_root(&full)?;
    let root = canonical(&root).unwrap_or(root);
    let rel = full.strip_prefix(&root).ok()?;
    let parts: Option<Vec<&str>> = rel
        .components()
        .map(|c| match c {
            std::path::Component::Normal(s) => s.to_str().filter(|s| !s.chars().any(char::is_control)),
            _ => None,
        })
        .collect();
    let rel = parts.filter(|p| !p.is_empty()).map(|p| p.join("/"));
    Some((root, rel))
}

/// The command a shell call runs: `command`, else `cmd`, a string or an array of words. Codex 0.179.0 sends its shell
/// tool as `Bash` with `command` a string (seen on Linux); `cmd` is the `exec_command` input in Codex's source.
pub fn shell_command(input: &Value) -> Option<String> {
    let v = input.get("command").or_else(|| input.get("cmd"))?;
    match v {
        Value::String(s) => Some(s.clone()),
        Value::Array(a) => Some(
            a.iter().map(|w| w.as_str().map_or_else(|| w.to_string(), str::to_string)).collect::<Vec<_>>().join(" "),
        ),
        _ => None,
    }
}

/// A command's segments: split at `&&`, `||`, `;`, `|`, `&` and newlines.
fn segments(cmd: &str) -> Vec<&str> {
    cmd.split([';', '\n', '|', '&']).map(str::trim).filter(|s| !s.is_empty()).collect()
}

/// A word as the shell reads it, quotes and backslash escapes taken off: `g''it` and `gi\t` are `git`.
fn dequoted(w: &str) -> String {
    let mut out = String::with_capacity(w.len());
    let mut chars = w.chars();
    while let Some(c) = chars.next() {
        match c {
            '\'' | '"' => {}
            '\\' => out.extend(chars.next()),
            _ => out.push(c),
        }
    }
    out
}

/// Programs that run code they are given, or code from a file, that is not seen here: what they run could be any
/// command, so a segment that starts one matches every `command:` term.
const OPAQUE: [&str; 33] = [
    "sh",
    "bash",
    "zsh",
    "dash",
    "fish",
    "ksh",
    "csh",
    "tcsh",
    "busybox",
    "eval",
    "exec",
    "source",
    ".",
    "xargs",
    "watch",
    "parallel",
    "script",
    "python",
    "python2",
    "python3",
    "perl",
    "ruby",
    "node",
    "nodejs",
    "deno",
    "bun",
    "php",
    "lua",
    "pwsh",
    "powershell",
    "osascript",
    "tclsh",
    "Rscript",
];

/// awk and its kin run commands through `system()` and pipes: opaque too.
const AWKS: [&str; 4] = ["awk", "gawk", "mawk", "nawk"];

/// Shell words that may stand before a command: grouping, negation, and the keywords of compound commands.
const KEYWORDS: [&str; 11] = ["!", "{", "}", "if", "then", "elif", "else", "do", "while", "until", "time"];

/// Commands that run the command after them, with the options of each that take a value, and how many plain words
/// they take before that command.
const WRAPPERS: [(&str, &[&str], usize); 15] = [
    ("command", &[], 0),
    ("builtin", &[], 0),
    ("sudo", &["-u", "-g", "-h", "-p", "-C", "-D", "-r", "-t", "-U", "-T", "-R"], 0),
    ("doas", &["-u", "-C"], 0),
    ("env", &["-u", "-C", "--unset", "--chdir"], 0),
    ("time", &["-f", "-o", "--format", "--output"], 0),
    ("nohup", &[], 0),
    ("npx", &["-p", "--package", "-c"], 0),
    ("nice", &["-n", "--adjustment"], 0),
    ("ionice", &["-c", "-n", "-p", "-P", "-u", "--class", "--classdata"], 0),
    ("stdbuf", &["-i", "-o", "-e", "--input", "--output", "--error"], 0),
    ("setsid", &[], 0),
    ("timeout", &["-s", "-k", "--signal", "--kill-after"], 1),
    ("taskset", &[], 1),
    ("chrt", &[], 1),
];

/// git's options before its subcommand that take a value as the next word.
const GIT_VALUE_OPTIONS: [&str; 6] = ["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--config-env"];

/// What one segment of a shell command runs, as far as can be seen here.
#[derive(Debug, Default)]
struct Segment {
    /// Its command kinds: the program's (`activity::command_kind`), and `rm` for `find -delete`.
    kinds: Vec<String>,
    opaque: bool,
    /// Folders it names for git (`git -C DIR`) or moves to (`cd DIR`).
    dirs: Vec<String>,
}

fn segment(seg: &str) -> Segment {
    let assignment = |t: &str| {
        t.split_once('=').is_some_and(|(n, _)| {
            n.bytes().next().is_some_and(|b| b.is_ascii_alphabetic() || b == b'_')
                && n.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
        })
    };
    // Subshell parentheses are taken as spaces: `(git push)` runs git.
    let spaced = seg.replace(['(', ')'], " ");
    let words: Vec<String> = spaced.split_ascii_whitespace().map(dequoted).collect();
    let mut out = Segment::default();
    let mut i = 0;
    loop {
        while i < words.len() && (assignment(&words[i]) || KEYWORDS.contains(&words[i].as_str())) {
            i += 1;
        }
        let Some((name, valued, plain)) = words.get(i).and_then(|w| WRAPPERS.iter().find(|(n, ..)| *n == w.as_str()))
        else {
            break;
        };
        i += 1;
        while let Some(w) = words.get(i) {
            if *name == "env" && (w.starts_with("-S") || w.starts_with("--split-string")) {
                // `env -S` splits its argument into a command line: not seen here.
                out.opaque = true;
            }
            if valued.contains(&w.as_str()) {
                i += 2;
            } else if w.starts_with('-') || assignment(w) {
                i += 1;
            } else {
                break;
            }
        }
        i += plain;
    }
    let rest = &words[i.min(words.len())..];
    let Some(first) = rest.first() else {
        out.kinds.push("other".into());
        return out;
    };
    let prog = first.rsplit(['/', '\\']).next().unwrap_or(first).to_string();
    if prog.contains('$')
        || OPAQUE.contains(&prog.as_str())
        || prog.starts_with("python")
        || AWKS.contains(&prog.as_str())
        || (prog == "find" && rest.iter().any(|w| w.starts_with("-exec") || w.starts_with("-ok")))
    {
        out.opaque = true;
    }
    if prog == "cd"
        && let Some(d) = rest.get(1)
    {
        out.dirs.push(d.clone());
    }
    let mut line: Vec<&str> = vec![prog.as_str()];
    if prog == "git" {
        // git's own options before the subcommand: `git -C dir --no-pager push` pushes.
        let mut j = 1;
        while let Some(w) = rest.get(j) {
            if GIT_VALUE_OPTIONS.contains(&w.as_str()) {
                if w == "-C"
                    && let Some(d) = rest.get(j + 1)
                {
                    out.dirs.push(d.clone());
                }
                j += 2;
            } else if let Some(d) = w.strip_prefix("--work-tree=") {
                out.dirs.push(d.to_string());
                j += 1;
            } else if w.starts_with('-') {
                j += 1;
            } else {
                break;
            }
        }
        line.extend(rest.iter().skip(j).map(String::as_str));
    } else {
        line.extend(rest.iter().skip(1).map(String::as_str));
    }
    out.kinds.push(activity::command_kind(&line.join(" ")));
    // `find -delete` removes files as `rm` does.
    if prog == "find" && rest.iter().any(|w| w == "-delete") {
        out.kinds.push("rm".into());
    }
    out
}

/// The kinds of a shell command's segments, whether it is opaque, and the folders it names.
fn shell_facts(cmd: &str) -> (Vec<String>, bool, Vec<String>) {
    let mut opaque = ["`", "$(", "<(", ">("].iter().any(|m| cmd.contains(m));
    let mut kinds = Vec::new();
    let mut dirs = Vec::new();
    for seg in segments(cmd) {
        let s = segment(seg);
        opaque |= s.opaque;
        for k in s.kinds {
            if !kinds.contains(&k) {
                kinds.push(k);
            }
        }
        for d in s.dirs {
            if !dirs.contains(&d) {
                dirs.push(d);
            }
        }
    }
    (kinds, opaque, dirs)
}

/// Whether a shell call starts a process that takes input later: `tty: true` in its input.
pub fn interactive(input: &Value) -> bool {
    input.get("tty").and_then(Value::as_bool) == Some(true)
}

/// The texts a Codex `apply_patch` call carries its patch in.
fn patch_texts(input: &Value) -> Vec<String> {
    let mut out = Vec::new();
    let mut take = |v: &Value| match v {
        Value::String(s) => out.push(s.clone()),
        Value::Array(a) => out.extend(a.iter().filter_map(Value::as_str).map(str::to_string)),
        _ => {}
    };
    match input {
        Value::String(_) => take(input),
        _ => {
            for k in ["input", "patch", "command"] {
                if let Some(v) = input.get(k) {
                    take(v);
                }
            }
        }
    }
    out
}

/// The files a patch names: its Add, Update, Delete and Move to lines.
fn patch_targets(text: &str) -> Vec<String> {
    text.lines()
        .filter_map(|l| {
            let rest = l.strip_prefix("*** ")?;
            ["Add File: ", "Update File: ", "Delete File: ", "Move to: "]
                .iter()
                .find_map(|p| rest.strip_prefix(p))
                .map(|p| p.trim().to_string())
                .filter(|p| !p.is_empty())
        })
        .collect()
}

/// What the gate knows of a call of `tool` with `input`, in the folder `cwd`.
pub fn facts(agent: &str, tool: &str, input: &Value, cwd: &Path) -> CallFacts {
    let class = activity::tool_name(tool).map_or("other", |t| activity::classify(agent, &t));
    let mut f = CallFacts { tool: tool.to_string(), class, ..Default::default() };
    if class == "shell"
        && let Some(cmd) = shell_command(input)
    {
        (f.commands, f.opaque, f.dirs) = shell_facts(&cmd);
    }
    // A process started with a terminal (Codex `exec_command` with `tty`) takes input later through `write_stdin`,
    // which no pre-tool hook sees (docs/agent-capabilities.md): what it will run is not seen here.
    if class == "shell" && interactive(input) {
        f.opaque = true;
    }
    let mut named: Vec<String> = Vec::new();
    if tool.eq_ignore_ascii_case("apply_patch") {
        named.extend(patch_texts(input).iter().flat_map(|t| patch_targets(t)));
    }
    for k in ["file_path", "notebook_path", "path"] {
        if let Some(p) = input.get(k).and_then(Value::as_str) {
            named.push(p.to_string());
        }
    }
    for (root, rel) in named.iter().filter_map(|p| place(p, cwd)) {
        let i = match f.placed.iter().position(|p| p.root == root) {
            Some(i) => i,
            None => {
                f.placed.push(Placed { root, ..Default::default() });
                f.placed.len() - 1
            }
        };
        let p = &mut f.placed[i];
        match rel {
            Some(r) if !p.paths.contains(&r) => p.paths.push(r),
            Some(_) => {}
            None => p.any_path = true,
        }
    }
    if let Some(root) = activity::repo_root(&resolved(&lexical(cwd))) {
        let root = canonical(&root).unwrap_or(root);
        return f.in_repo(&root);
    }
    f
}

/// Whether `text` matches `glob`, where `*` matches any run of characters (`?` too, with `any_one`, one character).
fn glob_match(glob: &[char], text: &[char], any_one: bool) -> bool {
    match glob.split_first() {
        None => text.is_empty(),
        Some(('*', rest)) => (0..=text.len()).any(|i| glob_match(rest, &text[i..], any_one)),
        Some(('?', rest)) if any_one => !text.is_empty() && glob_match(rest, &text[1..], any_one),
        Some((c, rest)) => text.first() == Some(c) && glob_match(rest, &text[1..], any_one),
    }
}

/// Whether a tool name matches a `tool:` glob, case-sensitive.
pub fn tool_matches(glob: &str, tool: &str) -> bool {
    glob_match(&glob.chars().collect::<Vec<_>>(), &tool.chars().collect::<Vec<_>>(), false)
}

fn segs_match(glob: &[&str], path: &[&str]) -> bool {
    match glob.split_first() {
        None => path.is_empty(),
        Some((&"**", rest)) => (0..=path.len()).any(|i| segs_match(rest, &path[i..])),
        Some((g, rest)) => {
            path.first()
                .is_some_and(|p| glob_match(&g.chars().collect::<Vec<_>>(), &p.chars().collect::<Vec<_>>(), true))
                && segs_match(rest, &path[1..])
        }
    }
}

/// Whether a repository-relative path matches a `path:` glob: `*` within one part, `**` any number of whole parts,
/// `?` one character.
pub fn path_matches(glob: &str, path: &str) -> bool {
    segs_match(&glob.split('/').collect::<Vec<_>>(), &path.split('/').collect::<Vec<_>>())
}

/// Whether paths are compared without regard to case: on macOS and Windows, whose usual file systems do not tell
/// `Migrations/x` from `migrations/x`.
const CASE_FOLDS: bool = cfg!(any(target_os = "macos", windows));

/// `path_matches`, with both sides lower-cased when `fold`.
pub fn path_matches_folded(glob: &str, path: &str, fold: bool) -> bool {
    if fold { path_matches(&glob.to_lowercase(), &path.to_lowercase()) } else { path_matches(glob, path) }
}

fn term_holds(t: &Term, f: &CallFacts) -> bool {
    match t {
        Term::All => true,
        Term::Writes => WRITES.contains(&f.class),
        Term::Tool(g) => tool_matches(g, &f.tool),
        Term::Class(c) => f.class == *c,
        Term::Command(k) => {
            f.class == "shell" && (f.opaque || f.commands.iter().any(|c| c == k || c.starts_with(&format!("{k} "))))
        }
        Term::Path(g) => f.any_path || f.paths.iter().any(|p| path_matches_folded(g, p, CASE_FOLDS)),
    }
}

/// The text of the first rule of `p` that matches the call, if any.
pub fn first_match<'a>(p: &'a Policy, f: &CallFacts) -> Option<&'a str> {
    p.rules
        .iter()
        .find(|r| parse_rule(r).is_ok_and(|rule| rule.terms.iter().all(|t| term_holds(t, f))))
        .map(String::as_str)
}

/// What the agents' settings entry needs while any policy exists: the Claude Code matcher, the hook's budget (the
/// longest wait and 20 s) and the settings timeout (the longest wait and 40 s), so the gate denies with its own reason
/// before the agent cancels it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GateSpec {
    pub matcher: String,
    pub budget_secs: u64,
    pub timeout_secs: u64,
}

pub fn spec(policies: &[Policy]) -> Option<GateSpec> {
    let longest = policies.iter().map(|p| p.wait_secs).max()?;
    Some(GateSpec { matcher: claude_matcher(policies), budget_secs: longest + 20, timeout_secs: longest + 40 })
}

/// The Claude Code tool names a term can reach, or None for every tool.
fn reach(t: &Term) -> Option<Vec<String>> {
    let names = |s: &str| Some(s.split('|').map(str::to_string).collect());
    match t {
        Term::All | Term::Writes | Term::Class("other" | "mcp") => None,
        Term::Class("read") => names("Read|NotebookRead"),
        Term::Class("edit") => names("Edit|MultiEdit|NotebookEdit"),
        Term::Class("write") => names("Write"),
        Term::Class("shell") | Term::Command(_) => names("Bash"),
        Term::Class("search") => names("Grep|Glob|LS"),
        Term::Class("web") => names("WebFetch|WebSearch"),
        Term::Class("subagent") => names("Task|Agent"),
        Term::Class("todo") => names("TodoWrite"),
        Term::Class(_) => None,
        // Any tool's input may name a file (`path`, `file_path`, `notebook_path`), MCP tools' included.
        Term::Path(_) => None,
        Term::Tool(g) => Some(vec![g.replace('*', ".*")]),
    }
}

/// Claude Code's matcher for the gate's entry: `*`, or the tool names the policies' rules can reach. Matching more
/// tools than needed costs only a hook run: the gate decides per call.
pub fn claude_matcher(policies: &[Policy]) -> String {
    let mut out: Vec<String> = Vec::new();
    for rule in policies.iter().flat_map(|p| &p.rules).filter_map(|r| parse_rule(r).ok()) {
        for t in &rule.terms {
            match reach(t) {
                None => return "*".into(),
                Some(names) => {
                    for n in names {
                        if !out.contains(&n) {
                            out.push(n);
                        }
                    }
                }
            }
        }
    }
    if out.is_empty() { "*".into() } else { out.join("|") }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn policy(rules: &[&str]) -> Policy {
        parse_policy(&"c".repeat(32), &rules.iter().map(|r| r.to_string()).collect::<Vec<_>>(), &[], None).unwrap()
    }

    fn shell(cmd: &str) -> CallFacts {
        facts("claude-code", "Bash", &json!({ "command": cmd }), Path::new("/nonexistent"))
    }

    fn gated(rules: &[&str], f: &CallFacts) -> bool {
        first_match(&policy(rules), f).is_some()
    }

    #[test]
    fn parse_rule_accepts_each_term_and_conjunctions() {
        assert_eq!(parse_rule("all").unwrap().terms, [Term::All]);
        assert_eq!(parse_rule("writes").unwrap().terms, [Term::Writes]);
        assert_eq!(parse_rule("tool:mcp__github__*").unwrap().terms, [Term::Tool("mcp__github__*".into())]);
        assert_eq!(parse_rule("class:shell").unwrap().terms, [Term::Class("shell")]);
        assert_eq!(parse_rule("command:git push").unwrap().terms, [Term::Command("git push".into())]);
        assert_eq!(parse_rule("path:src/**/*.rs").unwrap().terms, [Term::Path("src/**/*.rs".into())]);
        let r = parse_rule(" class:edit + path:migrations/** ").unwrap();
        assert_eq!(r.terms, [Term::Class("edit"), Term::Path("migrations/**".into())]);
        assert_eq!(r.text, "class:edit+path:migrations/**");
        let p = parse_policy("p", &["writes".into(), "writes".into()], &["bob".into()], Some(60)).unwrap();
        assert_eq!((p.rules, p.approvers, p.wait_secs), (vec!["writes".to_string()], vec!["bob".to_string()], 60));
        assert_eq!(parse_policy("p", &["all".into()], &[], None).unwrap().wait_secs, approval::DEFAULT_WAIT_SECS);
    }

    #[test]
    fn parse_rule_refuses_unknown_class_unknown_command_kind_bad_globs_and_limits() {
        for bad in [
            "class:nope",
            "command:frobnicate",
            "tool:has space",
            "tool:",
            "path:/abs",
            "path:a/../b",
            "path:./a",
            "path:a\\b",
            "path:a//b",
            "nothing",
            "all+",
            "",
        ] {
            assert!(parse_rule(bad).is_err(), "{bad}");
        }
        assert!(parse_rule(&format!("tool:{}", "a".repeat(MAX_TERM_LEN))).is_err());
        assert!(parse_rule(&["all"; MAX_TERMS + 1].join("+")).is_err());
        assert!(parse_rule(&["all"; MAX_TERMS].join("+")).is_ok());
        let many: Vec<String> = (0..=MAX_RULES).map(|i| format!("tool:t{i}")).collect();
        assert!(parse_policy("p", &many, &[], None).is_err());
        assert!(parse_policy("p", &[], &[], None).is_err());
        let people: Vec<String> = (0..=MAX_APPROVERS).map(|i| format!("p{i}")).collect();
        assert!(parse_policy("p", &["all".into()], &people, None).is_err());
        assert!(parse_policy("p", &["all".into()], &["Bob Smith".into()], None).is_err());
        assert!(parse_policy("p", &["all".into()], &[], Some(29)).is_err());
        assert!(parse_policy("p", &["all".into()], &[], Some(541)).is_err());
    }

    #[test]
    fn tool_glob_matches_mcp_names() {
        assert!(tool_matches("mcp__github__*", "mcp__github__create_issue"));
        assert!(!tool_matches("mcp__github__*", "mcp__gitlab__create_issue"));
        assert!(tool_matches("Bash", "Bash") && !tool_matches("Bash", "bash"));
        assert!(tool_matches("*", "anything"));
        let f = facts("claude-code", "mcp__github__create_issue", &json!({}), Path::new("/"));
        assert_eq!(f.class, "mcp");
        assert!(gated(&["tool:mcp__github__*"], &f));
        assert!(!gated(&["tool:mcp__slack__*"], &f));
    }

    #[test]
    fn writes_covers_edit_write_shell_mcp_other_not_read_search_web() {
        let f = |tool: &str| facts("claude-code", tool, &json!({}), Path::new("/"));
        for t in ["Edit", "MultiEdit", "Write", "NotebookEdit", "Bash", "mcp__x__y", "SomethingNew"] {
            assert!(gated(&["writes"], &f(t)), "{t}");
        }
        for t in ["Read", "Grep", "Glob", "LS", "WebFetch", "WebSearch", "Task", "TodoWrite"] {
            assert!(!gated(&["writes"], &f(t)), "{t}");
        }
        // A name that is not plain is `other`: gated.
        assert_eq!(f("bad name").class, "other");
    }

    #[test]
    fn command_matches_any_segment() {
        let f = shell("ls && rm -rf x");
        assert_eq!(f.commands, ["ls", "rm"]);
        assert!(gated(&["command:rm"], &f));
        assert!(gated(&["command:git"], &shell("cd a; git push origin main")));
        assert!(gated(&["command:git push"], &shell("cd a; git push origin main")));
        assert!(!gated(&["command:git push"], &shell("git status | cat")));
        assert!(gated(&["command:curl"], &shell("echo x | curl -d @- host")));
        assert!(gated(&["command:rm"], &shell("true\nrm x")));
        assert!(!gated(&["command:rm"], &shell("ls -la")));
        // Only a shell call.
        let edit = facts("claude-code", "Edit", &json!({ "command": "rm x" }), Path::new("/"));
        assert!(!gated(&["command:rm"], &edit));
        // Codex's `cmd` as an array of words.
        let f = facts("codex", "exec_command", &json!({ "cmd": ["git", "push"] }), Path::new("/"));
        assert!(gated(&["command:git push"], &f));
        // As codex-cli 0.179.0 sent it: `Bash`, the command a string.
        let f = facts("codex", "Bash", &json!({ "command": "git push origin main" }), Path::new("/"));
        assert!(gated(&["command:git push"], &f) && gated(&["class:shell"], &f));
        assert!(!gated(&["command:git push"], &facts("codex", "Bash", &json!({ "command": "ls" }), Path::new("/"))));
    }

    #[test]
    fn command_matches_quoted_and_backslashed_programs() {
        for cmd in ["\"rm\" -rf x", "'rm' x", "\\rm x", "command rm x", "builtin command -p rm x", "sudo \"rm\" x"] {
            assert!(gated(&["command:rm"], &shell(cmd)), "{cmd}");
        }
        assert!(gated(&["command:git push"], &shell("\"git\" push")));
    }

    #[test]
    fn opaque_commands_match_every_command_rule() {
        for cmd in [
            "echo `rm x`",
            "echo $(rm x)",
            "diff <(ls) >(cat)",
            "sh -c 'rm x'",
            "bash script.sh",
            "eval \"$X\"",
            "$CMD x",
            "xargs rm",
            "env -S 'rm x'",
            ". ./env.sh",
            "/bin/zsh -c x",
        ] {
            let f = shell(cmd);
            assert!(f.opaque, "{cmd}");
            assert!(gated(&["command:git push"], &f), "{cmd}");
        }
        assert!(!shell("ls -la").opaque);
        assert!(!shell("env FOO=1 ls").opaque);
    }

    #[test]
    fn path_glob_star_doublestar_question_and_outside_repo() {
        assert!(path_matches("src/*.rs", "src/main.rs"));
        assert!(!path_matches("src/*.rs", "src/a/main.rs"));
        assert!(path_matches("src/**/*.rs", "src/main.rs"));
        assert!(path_matches("src/**/*.rs", "src/a/b/main.rs"));
        assert!(path_matches("**", "any/thing"));
        assert!(path_matches("a?c", "abc") && !path_matches("a?c", "ac"));
        assert!(!path_matches("migrations/**", "src/migrations/x.sql"));
        let dir = std::env::temp_dir().join(format!("huddle-gate-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(dir.join(".git")).unwrap();
        std::fs::create_dir_all(dir.join("src")).unwrap();
        let file = dir.join("src").join("main.rs");
        let f = facts("claude-code", "Edit", &json!({ "file_path": file.display().to_string() }), &dir);
        assert_eq!(f.paths, ["src/main.rs"]);
        assert!(gated(&["path:src/**"], &f));
        assert!(gated(&["class:edit+path:src/*.rs"], &f));
        assert!(!gated(&["class:write+path:src/*.rs"], &f));
        // Outside the repository: no path term matches, `writes` still does.
        let f = facts("claude-code", "Write", &json!({ "file_path": "/etc/passwd" }), &dir);
        assert!(f.paths.is_empty());
        assert!(!gated(&["path:**"], &f));
        assert!(gated(&["writes"], &f));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn codex_apply_patch_paths_are_targets() {
        let dir = std::env::temp_dir().join(format!("huddle-gate-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(dir.join(".git")).unwrap();
        let patch = "*** Begin Patch\n*** Add File: a/new.rs\n+x\n*** Update File: b.rs\n*** Move to: c/moved.rs\n\
                     *** Delete File: d.rs\n*** End Patch";
        let f = facts("codex", "apply_patch", &json!({ "input": patch }), &dir);
        assert_eq!(f.class, "edit");
        assert_eq!(f.paths, ["a/new.rs", "b.rs", "c/moved.rs", "d.rs"]);
        assert!(gated(&["path:c/*"], &f));
        let f = facts("codex", "apply_patch", &json!(patch), &dir);
        assert_eq!(f.paths.len(), 4);
        // As codex-cli 0.179.0 sent it: the patch in `command`, a string.
        let f = facts("codex", "apply_patch", &json!({ "command": patch }), &dir);
        assert_eq!((f.class, f.paths.len()), ("edit", 4));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn first_matching_policy_in_project_order_decides() {
        let p = policy(&["command:git push", "class:shell"]);
        assert_eq!(first_match(&p, &shell("git push")), Some("command:git push"));
        assert_eq!(first_match(&p, &shell("ls")), Some("class:shell"));
        let read = facts("claude-code", "Read", &json!({}), Path::new("/"));
        assert_eq!(first_match(&p, &read), None);
        assert_eq!(first_match(&policy(&["all"]), &read), Some("all"));
    }

    #[test]
    fn claude_matcher_is_star_for_writes_and_names_for_class_edit() {
        assert_eq!(claude_matcher(&[policy(&["writes"])]), "*");
        assert_eq!(claude_matcher(&[policy(&["all"])]), "*");
        assert_eq!(claude_matcher(&[policy(&["class:mcp"])]), "*");
        assert_eq!(claude_matcher(&[policy(&["class:other"])]), "*");
        assert_eq!(claude_matcher(&[policy(&["class:edit"])]), "Edit|MultiEdit|NotebookEdit");
        assert_eq!(claude_matcher(&[policy(&["class:edit", "command:git push"])]), "Edit|MultiEdit|NotebookEdit|Bash");
        assert_eq!(claude_matcher(&[policy(&["tool:mcp__gh__*"])]), "mcp__gh__.*");
        assert_eq!(claude_matcher(&[policy(&["class:edit"]), policy(&["writes"])]), "*");
    }

    #[test]
    fn spec_orders_daemon_deadline_below_budget_below_timeout() {
        assert_eq!(spec(&[]), None);
        let mut a = policy(&["class:edit"]);
        a.wait_secs = 120;
        let mut b = policy(&["class:shell"]);
        b.wait_secs = approval::MAX_WAIT_SECS;
        let s = spec(&[a.clone(), b]).unwrap();
        assert_eq!((s.budget_secs, s.timeout_secs), (approval::MAX_WAIT_SECS + 20, approval::MAX_WAIT_SECS + 40));
        // The daemon waits at most budget - 20 s, the hook budget s, the agent timeout s.
        assert!(approval::MAX_WAIT_SECS <= s.budget_secs - 20 && s.budget_secs < s.timeout_secs);
        assert!(s.timeout_secs <= 600, "under Claude Code's default 600 s and the daemon's own cap");
        assert_eq!(spec(&[a]).unwrap().budget_secs, 140);
    }

    #[test]
    fn policy_hash_is_stable_across_key_order() {
        let p = policy(&["writes"]);
        let h = p.hash();
        let v: Value = serde_json::from_str(&format!(
            r#"{{"wait_secs":300,"rules":["writes"],"v":1,"project":"{}","approvers":[]}}"#,
            "c".repeat(32)
        ))
        .unwrap();
        let q: Policy = serde_json::from_value(v).unwrap();
        assert_eq!(q.hash(), h);
        assert_eq!(h, approval::policy_hash(&p));
        assert_ne!(policy(&["all"]).hash(), h);
    }

    #[test]
    fn command_rules_see_through_grouping_keywords_wrappers_git_options_and_quotes() {
        for cmd in [
            "git push",
            "git -C . push origin main",
            "git --no-pager push",
            "git -c core.x=y push",
            "git --git-dir .git --work-tree=. push",
            "(git push)",
            "{ git push; }",
            "if true; then git push; fi",
            "for r in x; do git push; done",
            "while true; do git push; done",
            "! git push",
            "nice git push",
            "nice -n 10 git push",
            "timeout 60 git push",
            "timeout -k 5 60 git push",
            "stdbuf -oL git push",
            "sudo -u bob git push",
            "doas git push",
            "setsid git push",
            "g''it push",
            "gi\\t push",
            "\"git\" push",
        ] {
            assert!(gated(&["command:git push"], &shell(cmd)), "{cmd}");
        }
        for cmd in ["git status", "git -C . status", "nice ls"] {
            assert!(!gated(&["command:git push"], &shell(cmd)), "{cmd}");
        }
    }

    #[test]
    fn interpreters_awk_and_find_exec_are_opaque_and_find_delete_is_rm() {
        for cmd in [
            "perl -e 'unlink q(x)'",
            "python3 -c 'import os; os.remove(\"x\")'",
            "python3.12 script.py",
            "node -e 'require(1)'",
            "ruby -e 1",
            "awk 'BEGIN { system(\"rm x\") }'",
            "find . -exec rm {} +",
            "watch git push",
        ] {
            let f = shell(cmd);
            assert!(f.opaque, "{cmd}");
            assert!(gated(&["command:rm"], &f) && gated(&["command:git push"], &f), "{cmd}");
        }
        let f = shell("find . -name '*.tmp' -delete");
        assert!(!f.opaque && gated(&["command:rm"], &f) && gated(&["command:find"], &f));
        assert!(!gated(&["command:git push"], &f));
    }

    #[test]
    fn shell_commands_report_the_folders_they_name_for_git_and_cd() {
        assert_eq!(shell("git -C api push origin main").dirs, ["api"]);
        assert_eq!(shell("cd ../web && git push").dirs, ["../web"]);
        assert_eq!(shell("git --work-tree=/x/y status").dirs, ["/x/y"]);
        assert!(shell("git push").dirs.is_empty());
    }

    fn repo(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("huddle-gate-{name}-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(dir.join(".git")).unwrap();
        std::fs::create_dir_all(dir.join("migrations")).unwrap();
        canonical(&dir).unwrap()
    }

    fn write(path: &Path, cwd: &Path) -> CallFacts {
        facts("claude-code", "Write", &json!({"file_path": path.display().to_string(), "content": "x"}), cwd)
    }

    #[cfg(unix)]
    #[test]
    fn path_rules_follow_links_to_new_files_and_take_names_the_activity_log_would_refuse() {
        let dir = repo("paths");
        std::os::unix::fs::symlink(dir.join("migrations"), dir.join("m")).unwrap();
        let long = format!("migrations/{}.sql", "a".repeat(250));
        for p in ["migrations/new.sql", "m/new.sql", "migrations/x?.sql", "migrations/a:", long.as_str()] {
            assert!(gated(&["path:migrations/**"], &write(&dir.join(p), &dir)), "{p}");
        }
        assert!(!gated(&["path:migrations/**"], &write(&dir.join("src/x.rs"), &dir)));
        // A name with a control character cannot be written as a plain path: it matches every path term.
        let f = write(&dir.join("src/a\u{1}b"), &dir);
        assert!(f.any_path && gated(&["path:migrations/**"], &f));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn path_matching_folds_case_where_the_file_system_does() {
        assert!(path_matches_folded("migrations/**", "Migrations/new.sql", true));
        assert!(!path_matches_folded("migrations/**", "Migrations/new.sql", false));
        assert_eq!(CASE_FOLDS, cfg!(any(target_os = "macos", windows)));
    }

    #[test]
    fn files_in_another_repository_are_placed_in_that_one() {
        let (api, web) = (repo("api"), repo("web"));
        let parent = api.parent().unwrap().to_path_buf();
        let target = api.join("migrations/1.sql");
        for cwd in [&web, &parent] {
            let f = write(&target, cwd);
            assert!(!gated(&["path:migrations/**"], &f), "judged in the working folder's repository");
            let p = f.placed.iter().find(|p| p.root == api).unwrap();
            assert_eq!(p.paths, ["migrations/1.sql"]);
            assert!(gated(&["path:migrations/**"], &f.in_repo(&api)));
        }
        let _ = std::fs::remove_dir_all(&api);
        let _ = std::fs::remove_dir_all(&web);
    }

    #[test]
    fn a_path_rule_makes_the_claude_matcher_every_tool_so_mcp_file_tools_reach_the_gate() {
        let p = policy(&["path:migrations/**"]);
        assert_eq!(claude_matcher(std::slice::from_ref(&p)), "*");
        let dir = repo("mcp");
        let f = facts(
            "claude-code",
            "mcp__filesystem__write_file",
            &json!({"path": dir.join("migrations/1.sql").display().to_string(), "content": "x"}),
            &dir,
        );
        assert_eq!(first_match(&p, &f), Some("path:migrations/**"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_shell_call_with_a_terminal_is_opaque() {
        let f = facts("codex", "exec_command", &json!({"cmd": "python3", "tty": true}), Path::new("/nonexistent"));
        assert!(f.opaque && gated(&["command:git push"], &f));
        let f = facts("codex", "exec_command", &json!({"cmd": "ls", "tty": true}), Path::new("/nonexistent"));
        assert!(f.opaque);
        let f = facts("codex", "exec_command", &json!({"cmd": "ls"}), Path::new("/nonexistent"));
        assert!(!f.opaque);
    }
}
