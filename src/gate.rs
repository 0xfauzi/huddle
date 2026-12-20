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
    /// Who may answer. Empty: anyone with a live approve grant.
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
    for a in approvers {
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
    /// The repository-relative paths of the files it names.
    pub paths: Vec<String>,
}

/// The command a shell call runs: `command`, else `cmd` (Codex; key names unverified), a string or an array of words.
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

/// A word without surrounding quotes and a leading backslash.
fn unquoted(w: &str) -> &str {
    let w = w.strip_prefix('\\').unwrap_or(w);
    for q in ['"', '\''] {
        if let Some(inner) = w.strip_prefix(q).and_then(|x| x.strip_suffix(q)) {
            return inner;
        }
    }
    w.trim_matches(['"', '\''])
}

/// Programs that run text they are given as a command: what they run is not seen here.
const OPAQUE: [&str; 10] = ["sh", "bash", "zsh", "dash", "fish", "eval", "exec", "source", ".", "xargs"];

/// The words of a segment, unquoted, without leading `command` and `builtin`.
fn words(seg: &str) -> Vec<String> {
    let mut w: Vec<String> = seg.split_ascii_whitespace().map(|t| unquoted(t).to_string()).collect();
    while w.first().is_some_and(|f| f == "command" || f == "builtin") {
        w.remove(0);
        while w.first().is_some_and(|f| f.starts_with('-')) {
            w.remove(0);
        }
    }
    w
}

/// The program a segment runs, past assignments and the wrappers `command_kind` skips, and whether `env -S` came first.
fn program(words: &[String]) -> (Option<String>, bool) {
    let assignment = |t: &str| {
        t.split_once('=').is_some_and(|(n, _)| {
            n.bytes().next().is_some_and(|b| b.is_ascii_alphabetic() || b == b'_')
                && n.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
        })
    };
    let mut split = false;
    let mut it = words.iter().peekable();
    while it.next_if(|t| assignment(t)).is_some() {}
    while let Some(w) = it.next_if(|t| ["sudo", "env", "time", "nohup", "npx"].contains(&t.as_str())) {
        while let Some(o) = it.next_if(|t| t.starts_with('-') || assignment(t)) {
            if w == "env" && (o.starts_with("-S") || o.starts_with("--split-string")) {
                split = true;
            }
        }
    }
    (it.next().map(|p| p.rsplit(['/', '\\']).next().unwrap_or(p).to_string()), split)
}

/// The kinds of a shell command's segments, and whether it is opaque.
fn shell_facts(cmd: &str) -> (Vec<String>, bool) {
    let mut opaque = ["`", "$(", "<(", ">("].iter().any(|m| cmd.contains(m));
    let mut kinds = Vec::new();
    for seg in segments(cmd) {
        let w = words(seg);
        let (prog, split) = program(&w);
        if split || prog.as_deref().is_some_and(|p| p.contains('$') || OPAQUE.contains(&p)) {
            opaque = true;
        }
        let kind = activity::command_kind(&w.join(" "));
        if !kinds.contains(&kind) {
            kinds.push(kind);
        }
    }
    (kinds, opaque)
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
        (f.commands, f.opaque) = shell_facts(&cmd);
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
    for p in named.iter().filter_map(|p| activity::repo_relative(p, cwd)) {
        if !f.paths.contains(&p) {
            f.paths.push(p);
        }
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

fn term_holds(t: &Term, f: &CallFacts) -> bool {
    match t {
        Term::All => true,
        Term::Writes => WRITES.contains(&f.class),
        Term::Tool(g) => tool_matches(g, &f.tool),
        Term::Class(c) => f.class == *c,
        Term::Command(k) => {
            f.class == "shell" && (f.opaque || f.commands.iter().any(|c| c == k || c.starts_with(&format!("{k} "))))
        }
        Term::Path(g) => f.paths.iter().any(|p| path_matches(g, p)),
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
        Term::Path(_) => names("Read|Edit|MultiEdit|Write|NotebookEdit|NotebookRead|Grep|Glob|LS"),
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
}
