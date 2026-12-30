//! What a session is doing, read from what its agent records anyway, so agents never have to report it: the
//! session's title (Claude Code's `ai-title`, Codex's thread name) and the task in progress on its own todo list
//! (Claude Code's tasks or TodoWrite, Codex's update_plan, Gemini's write_todos, Cursor's todo_write).

use crate::locks::Mutex;
use crate::{agent, paths};
use serde_json::Value;
use std::{
    collections::HashMap,
    fs::File,
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::OnceLock,
    time::SystemTime,
};

/// How much of a transcript we read the first time we see it; after that, only what was appended.
const FIRST_READ: u64 = 2 << 20;
const MAX_LEN: usize = 120;

/// Where to look for one session.
pub struct Source {
    pub agent: String,
    /// The agent's own session id (Claude Code session, Codex thread).
    pub session: Option<String>,
    /// The transcript its hooks told us about.
    pub transcript: Option<PathBuf>,
    /// The `CODEX_HOME` its hooks run with, if not the default.
    pub codex_home: Option<PathBuf>,
}

/// `title · task in progress`, either alone, or nothing.
pub fn of(s: &Source) -> Option<String> {
    let claude = s.agent == agent::CLAUDE_CODE;
    let transcript =
        s.transcript.clone().or_else(|| claude.then(|| claude_transcript(s.session.as_deref()?)).flatten());
    let seen = transcript.as_deref().map(scan).unwrap_or_default();
    let task = claude.then(|| claude_task(s.session.as_deref()?)).flatten().or(seen.task.flatten());
    let title = seen.title.or_else(|| {
        (s.agent == "codex").then(|| codex_title(s.session.as_deref()?, s.codex_home.as_deref())).flatten()
    });
    let line = match (title, task) {
        (Some(t), Some(k)) if !t.eq_ignore_ascii_case(&k) => format!("{t} · {k}"),
        (Some(t), _) => t,
        (None, Some(k)) => k,
        (None, None) => return None,
    };
    Some(clip(&crate::team::without_tickets(&unframed(&line))))
}

/// A line that starts with the frame Huddle hands a teammate's message to an agent in (`<huddle-message from="bob"
/// id="...">can you pair at 3?`), as a person reads it: `bob: can you pair at 3?`, or `A message from bob` when the
/// line was cut before the words (Claude Code titles a conversation by its first prompt). Huddle's own notice reads
/// `Huddle: ...`. Any other line is as it was. Never an id or markup on a screen.
pub fn unframed(line: &str) -> String {
    let t = line.trim_start();
    if let Some(w) = woke(t) {
        return w;
    }
    let (tag, rest) = if let Some(r) = t.strip_prefix("<huddle-message") {
        ("message", r)
    } else if let Some(r) = t.strip_prefix("<huddle-notice") {
        ("notice", r)
    } else {
        return line.to_string();
    };
    if !rest.starts_with([' ', '>', '\n']) && !rest.is_empty() {
        return line.to_string();
    }
    let (attrs, body) = rest.split_once('>').unwrap_or((rest, ""));
    let from = attrs.split_once("from=\"").and_then(|(_, r)| r.split_once('"')).map(|(f, _)| f).unwrap_or("");
    // A person by name; an agent's address `bob/web-claude` as `bob's web-claude`; never the computer after `@`.
    let from = from.split('@').next().unwrap_or("");
    let who = match from.split_once('/') {
        Some((p, "terminal")) => p.to_string(),
        Some((p, s)) => format!("{p}\u{2019}s {s}"),
        None => from.to_string(),
    };
    let body = body.split("</huddle-").next().unwrap_or("");
    let body = body.split_whitespace().collect::<Vec<_>>().join(" ");
    let body = body.trim_end_matches(['.', '\u{2026}']).trim();
    match (tag, who.is_empty(), body.is_empty()) {
        ("notice", _, true) => "A notice from Huddle".into(),
        ("notice", _, false) => format!("Huddle: {body}"),
        (_, true, true) => "A teammate\u{2019}s message".into(),
        (_, true, false) => body.to_string(),
        (_, false, true) => format!("A message from {who}"),
        (_, false, false) => format!("{who}: {body}"),
    }
}

/// What set a turn going when no person did: an agent's own program hands it a note as a prompt, whole in a frame of
/// its own (`<task-notification>...</task-notification>` when something it ran in the background ended, a wake, a
/// reminder), and its prompt hook cannot tell it from words a person typed. Such a note as a person reads it, or `None`
/// for anything a person wrote. Nothing here is a tag of a page (`<div>`): a note's frame has a hyphen in its name.
pub fn woke(prompt: &str) -> Option<String> {
    let t = prompt.trim();
    let rest = t.strip_prefix('<')?;
    let name: String = rest.chars().take_while(|c| c.is_ascii_lowercase() || *c == '-').collect();
    if name.starts_with("huddle-") || name.starts_with("command-") || name == "bash-input" {
        return None;
    }
    let after = rest[name.len()..].chars().next();
    let task = name == "task-notification";
    // Cut in the middle (a line kept short), a note Huddle knows is still one; any other has to be whole.
    if !name.contains('-') || !after.is_none_or(|c| c == '>' || c.is_whitespace()) {
        return None;
    }
    if !task && !t.ends_with(&format!("</{name}>")) {
        return None;
    }
    let part = |tag: &str| {
        let (_, r) = t.split_once(&format!("<{tag}>"))?;
        let r = r.split(&format!("</{tag}>")).next()?.split_whitespace().collect::<Vec<_>>().join(" ");
        (!r.is_empty()).then_some(r)
    };
    if task {
        let how = part("status").unwrap_or_default();
        let ended = match how.as_str() {
            "failed" => "failed",
            "killed" | "stopped" => "was stopped",
            _ => "is done",
        };
        // `Background command "Run the tests" completed (exit code 0)`: the words in quotes name it.
        return Some(match part("summary") {
            Some(s) => match s.split_once('"').and_then(|(_, r)| r.rsplit_once('"')) {
                Some((what, tail)) if !what.is_empty() => {
                    let ended = match tail.split_once("exit code ").map(|(_, c)| c.trim_end_matches([')', '.'])) {
                        Some(c) if c != "0" && how != "killed" => "failed",
                        _ => ended,
                    };
                    format!("{what} {ended}")
                }
                _ => s,
            },
            None => format!("What ran in the background {ended}"),
        });
    }
    // The words of the note, without its frames.
    let mut out = String::new();
    let mut inside = false;
    for c in t.chars() {
        match c {
            '<' => inside = true,
            '>' if inside => {
                inside = false;
                out.push(' ');
            }
            c if !inside => out.push(c),
            _ => {}
        }
    }
    let out = out.split_whitespace().collect::<Vec<_>>().join(" ");
    Some(if out.is_empty() { "A note from its own program".into() } else { out })
}

/// A Claude Code session's title alone (its `ai-title`), which says what the conversation is about.
pub fn title(s: &Source) -> Option<String> {
    if s.agent != agent::CLAUDE_CODE {
        return None;
    }
    let transcript = s.transcript.clone().or_else(|| claude_transcript(s.session.as_deref()?))?;
    scan(&transcript).title
}

fn clip(s: &str) -> String {
    let s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if s.chars().count() <= MAX_LEN { s } else { format!("{}…", s.chars().take(MAX_LEN - 1).collect::<String>()) }
}

/// What a transcript says so far. `task` is `Some(None)` when its latest todo list has nothing in progress.
#[derive(Clone, Default)]
struct Seen {
    title: Option<String>,
    task: Option<Option<String>>,
}

impl Seen {
    fn visit(&mut self, v: &Value) {
        match v {
            Value::Object(o) => {
                if o.get("type").and_then(Value::as_str) == Some("ai-title")
                    && let Some(t) = o.get("aiTitle").and_then(Value::as_str)
                {
                    self.title = Some(t.to_string());
                }
                for (k, v) in o {
                    match (k.as_str(), v) {
                        ("todos" | "plan", Value::Array(items)) if items.iter().any(|i| i.get("status").is_some()) => {
                            self.task = Some(items.iter().find(|i| in_progress(i)).and_then(task_text));
                        }
                        _ => self.visit(v),
                    }
                }
            }
            Value::Array(items) => items.iter().for_each(|i| self.visit(i)),
            // Codex keeps tool arguments as a JSON string.
            Value::String(s) if s.starts_with('{') && s.contains("\"status\"") => {
                if let Ok(v) = serde_json::from_str::<Value>(s) {
                    self.visit(&v);
                }
            }
            _ => {}
        }
    }
}

fn in_progress(item: &Value) -> bool {
    matches!(item.get("status").and_then(Value::as_str), Some("in_progress" | "in-progress" | "active"))
}

fn task_text(item: &Value) -> Option<String> {
    ["activeForm", "content", "step", "description", "subject", "title"]
        .iter()
        .find_map(|k| item.get(*k).and_then(Value::as_str))
        .map(str::to_string)
}

struct Tail {
    modified: Option<SystemTime>,
    offset: u64,
    /// Not JSON lines (Gemini rewrites one JSON document): read whole each time it changes.
    whole: bool,
    seen: Seen,
}

/// Reads what was appended since last time (transcripts only grow), or the whole file if it was rewritten.
fn scan(path: &Path) -> Seen {
    static TAILS: OnceLock<Mutex<HashMap<PathBuf, Tail>>> = OnceLock::new();
    let Ok(meta) = std::fs::metadata(path) else { return Seen::default() };
    let (len, modified) = (meta.len(), meta.modified().ok());
    let mut tails = TAILS.get_or_init(Default::default).lock().unwrap();
    let t = tails.entry(path.to_path_buf()).or_insert(Tail {
        modified: None,
        offset: 0,
        whole: false,
        seen: Seen::default(),
    });
    // Nothing new to read (by its length too: Windows' file times are too coarse to tell appends apart).
    if t.modified == modified && t.offset == len {
        return t.seen.clone();
    }
    if t.whole || len < t.offset {
        *t = Tail { modified: None, offset: 0, whole: t.whole, seen: Seen::default() };
    }
    let start = if t.offset == 0 { len.saturating_sub(FIRST_READ) } else { t.offset };
    let mut buf = Vec::new();
    let read = File::open(path).and_then(|mut f| {
        f.seek(SeekFrom::Start(start))?;
        f.take(len - start).read_to_end(&mut buf)
    });
    if read.is_err() {
        return t.seen.clone();
    }
    t.modified = modified;
    if t.whole || start == 0 {
        if let Ok(v) = serde_json::from_slice::<Value>(&buf) {
            t.whole = true;
            t.offset = len;
            t.seen = Seen::default();
            t.seen.visit(&v);
            return t.seen.clone();
        }
        t.whole = false;
    }
    // Up to the last complete line; a line still being written is read next time.
    let end = buf.iter().rposition(|&b| b == b'\n').map_or(0, |i| i + 1);
    let skip = if start > 0 && t.offset == 0 { buf.iter().position(|&b| b == b'\n').map_or(end, |i| i + 1) } else { 0 };
    for line in buf[skip.min(end)..end].split(|&b| b == b'\n') {
        if let Ok(v) = serde_json::from_slice::<Value>(line) {
            t.seen.visit(&v);
        }
    }
    t.offset = start + end as u64;
    t.seen.clone()
}

/// `~/.claude/projects/<project>/<session>.jsonl`.
pub(crate) fn claude_transcript(session: &str) -> Option<PathBuf> {
    static FOUND: OnceLock<Mutex<HashMap<String, PathBuf>>> = OnceLock::new();
    let mut found = FOUND.get_or_init(Default::default).lock().unwrap();
    if let Some(p) = found.get(session).filter(|p| p.exists()) {
        return Some(p.clone());
    }
    let file = format!("{session}.jsonl");
    let path = std::fs::read_dir(paths::claude_dir().join("projects"))
        .ok()?
        .flatten()
        .map(|e| e.path().join(&file))
        .find(|p| p.exists())?;
    found.insert(session.to_string(), path.clone());
    Some(path)
}

/// The task in progress on the session's task list (`~/.claude/tasks/<session>/<n>.json`).
fn claude_task(session: &str) -> Option<String> {
    let dir = std::fs::read_dir(paths::claude_dir().join("tasks").join(session)).ok()?;
    dir.flatten()
        .filter_map(|e| serde_json::from_slice::<Value>(&std::fs::read(e.path()).ok()?).ok())
        .filter(in_progress)
        .max_by_key(|t| t.get("id").and_then(Value::as_str).and_then(|i| i.parse::<u64>().ok()))
        .and_then(|t| {
            ["activeForm", "subject"].iter().find_map(|k| t.get(*k).and_then(Value::as_str)).map(str::to_string)
        })
}

/// Codex names its threads in `~/.codex/session_index.jsonl` (appended to; the last entry wins), or in that file under
/// the `CODEX_HOME` the session's hooks run with.
fn codex_title(thread: &str, home: Option<&Path>) -> Option<String> {
    /// Thread names as of the file's modification time.
    type Names = (Option<SystemTime>, HashMap<String, String>);
    static INDEX: OnceLock<Mutex<HashMap<PathBuf, Names>>> = OnceLock::new();
    let path = home
        .map(Path::to_path_buf)
        .or_else(|| std::env::var_os("CODEX_HOME").map(PathBuf::from))
        .unwrap_or_else(|| paths::user_home().join(".codex"))
        .join("session_index.jsonl");
    let modified = std::fs::metadata(&path).and_then(|m| m.modified()).ok()?;
    let mut indexes = INDEX.get_or_init(Default::default).lock().unwrap();
    let index = indexes.entry(path.clone()).or_default();
    if index.0 != Some(modified) {
        let mut file = File::open(&path).ok()?;
        let len = file.metadata().ok()?.len();
        file.seek(SeekFrom::Start(len.saturating_sub(1 << 20))).ok()?;
        let mut text = String::new();
        file.read_to_string(&mut text).ok()?;
        let names = text
            .lines()
            .filter_map(|l| serde_json::from_str::<Value>(l).ok())
            .filter_map(|v| Some((v.get("id")?.as_str()?.to_string(), v.get("thread_name")?.as_str()?.to_string())));
        *index = (Some(modified), names.collect());
    }
    index.1.get(thread).cloned()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn seen(lines: &[&str]) -> Seen {
        let mut s = Seen::default();
        for l in lines {
            s.visit(&serde_json::from_str(l).unwrap());
        }
        s
    }

    #[test]
    fn a_message_frame_reads_as_who_wrote_it_and_their_words() {
        let t = |s: &str| unframed(s);
        assert_eq!(t("<huddle-message from=\"bob\" id=\"01MAW4BZZ\">..."), "A message from bob");
        assert_eq!(
            t("<huddle-message from=\"bob\" id=\"01MAW\">\ncan you pair at 3?\n</huddle-message>"),
            "bob: can you pair at 3?"
        );
        assert_eq!(
            t("<huddle-message from=\"carol/web-codex@fw\" agent=\"codex\" id=\"x\">is fetch() used?"),
            "carol\u{2019}s web-codex: is fetch() used?"
        );
        assert_eq!(t("<huddle-message from=\"bob\" id=\"01MA"), "A message from bob");
        assert_eq!(t("<huddle-notice id=\"a\" about=\"\">refused"), "Huddle: refused");
        assert_eq!(t("<huddle-messages are fun"), "<huddle-messages are fun");
        assert_eq!(t("fix the retry"), "fix the retry");
    }

    #[test]
    fn a_note_from_the_agents_own_program_is_never_a_persons_words() {
        let note = |status: &str, summary: &str| {
            format!(
                "<task-notification>\n<task-id>bqj3</task-id>\n<output-file>/tmp/x</output-file>\n<status>{status}</status>\n\
                 <summary>{summary}</summary>\n</task-notification>"
            )
        };
        let w = |s: &str| woke(s);
        assert_eq!(
            w(&note("completed", "Background command \"Run the \"big\" tests\" completed (exit code 0)")).unwrap(),
            "Run the \"big\" tests is done"
        );
        assert_eq!(w(&note("failed", "Background command \"Build\" failed with exit code 2")).unwrap(), "Build failed");
        assert_eq!(
            w(&note("completed", "Background command \"Build\" completed (exit code 1)")).unwrap(),
            "Build failed"
        );
        assert_eq!(w(&note("killed", "Agent \"Look\" was stopped")).unwrap(), "Look was stopped");
        assert_eq!(w(&note("completed", "Two tasks ended")).unwrap(), "Two tasks ended");
        // cut before its words
        assert_eq!(w("<task-notification>").unwrap(), "What ran in the background is done");
        assert_eq!(
            unframed("<task-notification> <task-id>bqj3796sw</task-id> <tool-u"),
            "What ran in the background is done"
        );
        assert_eq!(w("<system-reminder>\nLook <b>again</b>\n</system-reminder>").unwrap(), "Look again");
        // what a person wrote
        for s in [
            "go",
            "<div>fix this</div>",
            "<my-card> is broken, why?",
            "<task-notifications> are odd",
            "< 3",
            "<command-name>/clear</command-name>",
            "<huddle-message from=\"bob\">hi</huddle-message>",
            "what is <task-notification>?",
        ] {
            assert_eq!(w(s), None, "{s}");
        }
    }

    #[test]
    fn reads_titles_and_tasks_from_each_agent() {
        // Claude Code: ai-title entries, TodoWrite calls.
        let s = seen(&[
            r#"{"type":"ai-title","aiTitle":"Old title"}"#,
            r#"{"type":"ai-title","aiTitle":"Auth refresh rework"}"#,
            r#"{"type":"assistant","message":{"content":[{"type":"tool_use","name":"TodoWrite","input":{"todos":[{"content":"Write tests","status":"completed","activeForm":"Writing tests"},{"content":"Run tests","status":"in_progress","activeForm":"Running tests"}]}}]}}"#,
        ]);
        assert_eq!(s.title.as_deref(), Some("Auth refresh rework"));
        assert_eq!(s.task, Some(Some("Running tests".into())));
        // Codex: update_plan with its arguments as a JSON string.
        let s = seen(&[
            r#"{"type":"response_item","payload":{"type":"function_call","name":"update_plan","arguments":"{\"plan\":[{\"step\":\"Map issues\",\"status\":\"completed\"},{\"step\":\"Spawn subagents\",\"status\":\"in_progress\"}]}"}}"#,
        ]);
        assert_eq!(s.task, Some(Some("Spawn subagents".into())));
        // A later list with nothing in progress clears the task.
        let s = seen(&[
            r#"{"input":{"todos":[{"content":"a","status":"in_progress"}]}}"#,
            r#"{"input":{"todos":[{"content":"a","status":"completed"}]}}"#,
        ]);
        assert_eq!(s.task, Some(None));
    }

    #[test]
    fn reads_appended_lines_and_rewritten_documents() {
        let dir = std::env::temp_dir().join(format!("huddle-doing-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let p = dir.join("t.jsonl");
        std::fs::write(&p, "{\"type\":\"ai-title\",\"aiTitle\":\"First\"}\n{\"partial\":").unwrap();
        assert_eq!(scan(&p).title.as_deref(), Some("First"));
        std::fs::write(
            &p,
            "{\"type\":\"ai-title\",\"aiTitle\":\"First\"}\n{\"type\":\"ai-title\",\"aiTitle\":\"Second\"}\n",
        )
        .unwrap();
        assert_eq!(scan(&p).title.as_deref(), Some("Second"));
        // Gemini: one JSON document, rewritten.
        let g = dir.join("chat.json");
        std::fs::write(&g, r#"{"messages":[{"toolCalls":[{"name":"write_todos","args":{"todos":[{"description":"Fix login","status":"in_progress"}]}}]}]}"#).unwrap();
        assert_eq!(scan(&g).task, Some(Some("Fix login".into())));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_title_or_task_made_from_a_pasted_invite_line_leaves_the_link_out() {
        let dir = std::env::temp_dir().join(format!("huddle-doing-link-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let p = dir.join("t.jsonl");
        let ticket = format!("hd1-{}", "AbCd_-09".repeat(12));
        let title = format!("Join the Huddle: https://reasonmachines.com/network/join/#{ticket}");
        let line = |v: Value| format!("{v}\n");
        let todo = serde_json::json!({"todos": [{"content": format!("join {ticket}"), "status": "in_progress"}]});
        std::fs::write(&p, line(serde_json::json!({"type": "ai-title", "aiTitle": title})) + &line(todo)).unwrap();
        let s = Source { agent: "cursor".into(), session: None, transcript: Some(p), codex_home: None };
        assert_eq!(of(&s).as_deref(), Some("Join the Huddle: (team link) · join (team link)"));
        let _ = std::fs::remove_dir_all(&dir);
    }
    #[test]
    fn a_codex_thread_is_named_from_the_home_its_hooks_run_with() {
        let dir = std::env::temp_dir().join(format!("huddle-doing-codex-{}", std::process::id()));
        let source = |home: &str| Source {
            agent: "codex".into(),
            session: Some("thread-1".into()),
            transcript: None,
            codex_home: Some(dir.join(home)),
        };
        for (home, name) in [("one", "Fix the login"), ("two", "Ship the docs")] {
            std::fs::create_dir_all(dir.join(home)).unwrap();
            let line = serde_json::json!({ "id": "thread-1", "thread_name": name });
            std::fs::write(dir.join(home).join("session_index.jsonl"), format!("{line}\n")).unwrap();
        }
        assert_eq!(of(&source("one")).as_deref(), Some("Fix the login"));
        assert_eq!(of(&source("two")).as_deref(), Some("Ship the docs"));
        assert_eq!(of(&source("none")), None);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
