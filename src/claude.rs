//! Claude Code keeps one `~/.claude/sessions/<pid>.json` per live session (name, cwd, busy/idle). Reading them
//! lists every Claude session on this machine, including ones that don't have Huddle loaded.

use crate::{agent::ClaudeSocket, paths, util};
use serde::Deserialize;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClaudeSession {
    pub pid: u32,
    pub session_id: Option<String>,
    pub cwd: Option<String>,
    pub name: Option<String>,
    /// `user` after a `/rename` (`derived` for the default name).
    pub name_source: Option<String>,
    pub status: Option<String>,
    pub status_updated_at: Option<i64>,
    pub started_at: Option<i64>,
    /// Where the session takes messages from peers (what SendMessage uses).
    pub messaging_socket_path: Option<String>,
    /// Read from another profile's registry than the daemon's own (see [`scan_in`]).
    #[serde(skip)]
    pub elsewhere: bool,
}

pub fn scan() -> Vec<ClaudeSession> {
    scan_in(&[])
}

/// `scan`, also reading the registries in the Claude Code directories `others` (profiles other than ours, from
/// `CLAUDE_CONFIG_DIR`). A session listed in more than one is read once.
pub fn scan_in(others: &[std::path::PathBuf]) -> Vec<ClaudeSession> {
    let mut dirs = vec![paths::claude_sessions()];
    for d in others.iter().map(|d| d.join("sessions")) {
        if !dirs.contains(&d) {
            dirs.push(d);
        }
    }
    let mut seen = std::collections::HashSet::new();
    dirs.iter()
        .enumerate()
        .filter_map(|(i, d)| Some((i > 0, std::fs::read_dir(d).ok()?)))
        .flat_map(|(elsewhere, dir)| dir.flatten().map(move |e| (elsewhere, e.path())))
        .filter(|(_, p)| p.extension().is_some_and(|x| x == "json"))
        .filter_map(|(elsewhere, p)| {
            let s = serde_json::from_str::<ClaudeSession>(&std::fs::read_to_string(p).ok()?).ok()?;
            Some(ClaudeSession { elsewhere, ..s })
        })
        .filter(|s| util::pid_alive(s.pid) && seen.insert(s.pid))
        .collect()
}

impl ClaudeSession {
    /// A short name for the directory: Claude Code's own, or, when it named the session after its title (`auto`),
    /// the first words of it (the whole title shows as what it's doing).
    pub fn label(&self) -> Option<String> {
        let name = self.name.as_deref()?;
        let name = if self.name_source.as_deref() == Some("auto") {
            name.split_whitespace().take(3).collect::<Vec<_>>().join(" ")
        } else {
            name.to_string()
        };
        Some(util::slug(&name)).filter(|n| !n.is_empty())
    }

    /// The name someone chose for the session (`/rename`), as opposed to the one Claude Code made up.
    pub fn chosen_name(&self) -> Option<&str> {
        let chosen = matches!(self.name_source.as_deref(), Some("user" | "peer" | "hook"));
        self.name.as_deref().filter(|_| chosen)
    }
}

/// Whether Huddle is one of Claude Code's MCP servers here (`huddle setup` chose Claude Code). Read once: the
/// daemon restarts after setup.
pub fn wired() -> bool {
    // Read again whenever the file changes: Claude Code is often connected (setup, or the page's Connect) while the
    // daemon already runs, and its sessions must count as on Huddle from then on, not from the next restart.
    type Seen = Option<(Option<std::time::SystemTime>, u64, bool)>;
    static WIRED: std::sync::Mutex<Seen> = std::sync::Mutex::new(None);
    let file = match std::env::var_os("CLAUDE_CONFIG_DIR") {
        Some(dir) => std::path::PathBuf::from(dir).join(".claude.json"),
        None => paths::user_home().join(".claude.json"),
    };
    let meta = std::fs::metadata(&file).ok();
    let stamp = (meta.as_ref().and_then(|m| m.modified().ok()), meta.as_ref().map_or(0, |m| m.len()));
    let mut seen = WIRED.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((at, len, wired)) = *seen
        && (at, len) == stamp
    {
        return wired;
    }
    let wired = meta.is_some()
        && std::fs::read(&file)
            .ok()
            .and_then(|b| serde_json::from_slice::<serde_json::Value>(&b).ok())
            .is_some_and(|v| v["mcpServers"][crate::AGENT_NAME].is_object());
    *seen = Some((stamp.0, stamp.1, wired));
    wired
}

const HELD: &str = "held by Claude Code for its user's approval: the session skips permission prompts and has no \
                    `huddle mcp` of its own (restart it, or turn the server on in /mcp, and it takes messages \
                    straight away)";

/// What to tell the sender of a message posted straight into a Claude Code session, when Claude Code will hold it. A
/// session without a `huddle mcp` of its own (open before setup, or its server turned off or crashed) can't
/// post with its own token, so the post reaches it as a stranger's, and a session that skips permission prompts holds
/// those for its user unless `crossSessionInbound` is `accept`. `None`: not known to be held (the mode is not in its
/// transcript).
pub fn held_note(session: Option<&str>) -> Option<&'static str> {
    let mode = permission_mode(&crate::doing::claude_transcript(session?)?)?;
    held_by(&mode, inbound_setting().as_deref()).then_some(HELD)
}

fn held_by(mode: &str, setting: Option<&str>) -> bool {
    mode == "bypassPermissions" && setting != Some("accept")
}

/// `crossSessionInbound` in the user's own `settings.json`, if set. Managed settings and a session's `--settings`
/// take precedence over it and are not read, so a session can differ.
fn inbound_setting() -> Option<String> {
    let text = std::fs::read_to_string(paths::claude_dir().join("settings.json")).ok()?;
    let v: serde_json::Value = serde_json::from_str(&text).ok()?;
    v["crossSessionInbound"].as_str().map(str::to_string)
}

/// The permission mode a session's transcript last records (Claude Code writes it with the session's entries).
fn permission_mode(transcript: &std::path::Path) -> Option<String> {
    last_in(transcript, |v| v.get("permissionMode")?.as_str().map(str::to_string))
}

/// The last value `pick` finds in the lines of the last 2 MiB of a transcript.
fn last_in(transcript: &std::path::Path, pick: impl Fn(&serde_json::Value) -> Option<String>) -> Option<String> {
    use std::io::{Read, Seek, SeekFrom};
    let mut file = std::fs::File::open(transcript).ok()?;
    let len = file.metadata().ok()?.len();
    file.seek(SeekFrom::Start(len.saturating_sub(2 << 20))).ok()?;
    let mut tail = Vec::new();
    file.read_to_end(&mut tail).ok()?;
    // The first line may be cut by the seek; it just doesn't parse.
    tail.split(|&b| b == b'\n').rev().find_map(|line| {
        let v: serde_json::Value = serde_json::from_slice(line).ok()?;
        pick(&v)
    })
}

/// What a live session starts from: a transcript's last folder, permission mode and model.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct TranscriptFacts {
    pub cwd: Option<String>,
    pub mode: Option<String>,
    pub model: Option<String>,
}

pub fn transcript_facts(transcript: &std::path::Path) -> TranscriptFacts {
    TranscriptFacts {
        cwd: last_in(transcript, |v| v.get("cwd")?.as_str().map(str::to_string)),
        mode: permission_mode(transcript),
        // An assistant row's model; `<synthetic>` marks rows Claude Code made itself.
        model: last_in(transcript, |v| {
            (v.get("type")?.as_str()? == "assistant")
                .then(|| v["message"]["model"].as_str().map(str::to_string))
                .flatten()
                .filter(|m| !m.starts_with('<'))
        }),
    }
}

/// The transcript of the Claude Code session `session_id` under the configuration folder `config`.
pub fn transcript_in(config: &std::path::Path, session_id: &str) -> Option<std::path::PathBuf> {
    let file = format!("{session_id}.jsonl");
    std::fs::read_dir(config.join("projects")).ok()?.flatten().map(|e| e.path().join(&file)).find(|p| p.is_file())
}

/// A process that has a Claude Code session open, as its registry entry says.
#[derive(Debug, Clone, PartialEq)]
pub struct Holder {
    pub pid: u32,
    pub cwd: Option<String>,
}

/// The processes the registry of the configuration folder `config` lists with the session `session_id` open, but
/// `except`: alive and, on Linux, started when the entry says (`procStart`, field 22 of `/proc/<pid>/stat`), so an
/// entry left by a killed process whose pid was reused does not count.
pub fn open_holders(config: &std::path::Path, session_id: &str, except: Option<u32>) -> Vec<Holder> {
    let Ok(dir) = std::fs::read_dir(config.join("sessions")) else { return Vec::new() };
    let mut out: Vec<Holder> = dir
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "json"))
        .filter_map(|p| serde_json::from_str::<serde_json::Value>(&std::fs::read_to_string(p).ok()?).ok())
        .filter(|v| v["sessionId"].as_str() == Some(session_id))
        .filter_map(|v| {
            let pid = u32::try_from(v["pid"].as_u64()?).ok()?;
            let started =
                v["procStart"].as_str().map(str::to_string).or_else(|| v["procStart"].as_u64().map(|n| n.to_string()));
            (Some(pid) != except && util::pid_alive(pid) && started_as(pid, started.as_deref()))
                .then(|| Holder { pid, cwd: v["cwd"].as_str().map(str::to_string) })
        })
        .collect();
    out.sort_by_key(|h| h.pid);
    out.dedup();
    out
}

/// Field 22 of `/proc/<pid>/stat`: when the process started, in clock ticks after boot. Linux only.
pub fn proc_start(pid: u32) -> Option<String> {
    let stat = std::fs::read_to_string(format!("/proc/{pid}/stat")).ok()?;
    // The command name, field 2, is in parentheses and may hold spaces: count from after its last `)`.
    let rest = &stat[stat.rfind(')')? + 1..];
    rest.split_whitespace().nth(19).map(str::to_string)
}

/// Whether `pid` started when `recorded` says: on Linux, by `/proc`; elsewhere, and for an entry without one, only
/// that it is alive (unverified there).
fn started_as(pid: u32, recorded: Option<&str>) -> bool {
    match (recorded, cfg!(target_os = "linux")) {
        (Some(r), true) => proc_start(pid).as_deref() == Some(r),
        _ => true,
    }
}

/// The messaging socket of a live session, by its id or process.
pub fn socket_for(session_id: Option<&str>, pid: Option<u32>) -> Option<ClaudeSocket> {
    let c = scan().into_iter().find(|c| {
        (session_id.is_some() && c.session_id.as_deref() == session_id) || (pid.is_some() && Some(c.pid) == pid)
    })?;
    Some(ClaudeSocket { path: c.messaging_socket_path?.into(), token: peer_token(c.pid) })
}

/// `socket_for` by session id, reading the registry of the Claude Code directory `dir` too: for tests.
/// The permission mode this person's own Claude Code settings start a session in (`permissions.defaultMode` of
/// `settings.json` in `config`), if they name one. A project's settings are not read: they come with the repository.
pub fn settings_mode(config: &std::path::Path) -> Option<String> {
    let v: serde_json::Value = serde_json::from_slice(&std::fs::read(config.join("settings.json")).ok()?).ok()?;
    v["permissions"]["defaultMode"].as_str().map(str::to_string)
}

#[cfg(test)]
pub fn socket_in(dir: &std::path::Path, session_id: &str) -> Option<ClaudeSocket> {
    let c = scan_in(&[dir.to_path_buf()]).into_iter().find(|c| c.session_id.as_deref() == Some(session_id))?;
    Some(ClaudeSocket { path: c.messaging_socket_path?.into(), token: peer_token(c.pid) })
}

/// The token a session's messaging socket wants from its peers, which Claude Code asks for on Windows only. It
/// leaves it for them in `~/.claude/sessions/<pid>.<hash>.key`.
pub fn peer_token(pid: u32) -> Option<String> {
    if !cfg!(windows) {
        return None;
    }
    let prefix = format!("{pid}.");
    std::fs::read_dir(paths::claude_sessions()).ok()?.flatten().find_map(|e| {
        let name = e.file_name().into_string().ok()?;
        if !name.starts_with(&prefix) || !name.ends_with(".key") {
            return None;
        }
        let v: serde_json::Value = serde_json::from_slice(&std::fs::read(e.path()).ok()?).ok()?;
        v["peerToken"].as_str().map(str::to_string)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn held_only_when_the_session_skips_prompts_and_the_setting_doesnt_accept() {
        assert!(held_by("bypassPermissions", None));
        assert!(held_by("bypassPermissions", Some("hold")));
        assert!(!held_by("bypassPermissions", Some("accept")));
        assert!(!held_by("auto", None));
        assert!(!held_by("default", Some("hold")));
    }

    #[test]
    fn the_last_permission_mode_in_the_transcript_counts() {
        let dir = std::env::temp_dir().join(format!("huddle-mode-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("session.jsonl");
        let lines = [
            r#"{"type":"user","permissionMode":"bypassPermissions","message":"a"}"#,
            r#"{"type":"assistant","message":"no mode here"}"#,
            r#"{"type":"permission-mode","permissionMode":"auto"}"#,
            r#"{"type":"assistant","message":"still no mode"}"#,
        ];
        std::fs::write(&path, lines.join("\n") + "\n").unwrap();
        assert_eq!(permission_mode(&path).as_deref(), Some("auto"));
        std::fs::write(&path, "not json\n{\"type\":\"user\"}\n").unwrap();
        assert_eq!(permission_mode(&path), None, "no mode recorded");
        assert_eq!(permission_mode(&dir.join("missing.jsonl")), None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn transcript_facts_take_the_last_of_each() {
        let dir = std::env::temp_dir().join(format!("huddle-facts-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("s.jsonl");
        let lines = [
            r#"{"type":"user","cwd":"/a","permissionMode":"default"}"#,
            r#"{"type":"assistant","cwd":"/a","message":{"model":"m-1"}}"#,
            r#"{"type":"assistant","cwd":"/b","message":{"model":"<synthetic>"}}"#,
        ];
        std::fs::write(&path, lines.join("\n") + "\n").unwrap();
        let f = transcript_facts(&path);
        assert_eq!(f.cwd.as_deref(), Some("/b"));
        assert_eq!(f.mode.as_deref(), Some("default"));
        assert_eq!(f.model.as_deref(), Some("m-1"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn open_holders_check_the_pid_and_its_start() {
        let dir = std::env::temp_dir().join(format!("huddle-holders-{}", std::process::id()));
        std::fs::create_dir_all(dir.join("sessions")).unwrap();
        let me = std::process::id();
        let start = proc_start(me).unwrap();
        let entry =
            |pid: u32, start: &str| format!(r#"{{"pid":{pid},"sessionId":"S1","cwd":"/w","procStart":"{start}"}}"#);
        std::fs::write(dir.join("sessions/a.json"), entry(me, &start)).unwrap();
        assert_eq!(open_holders(&dir, "S1", None), vec![Holder { pid: me, cwd: Some("/w".into()) }]);
        assert!(open_holders(&dir, "S1", Some(me)).is_empty(), "its own process is left out");
        assert!(open_holders(&dir, "S2", None).is_empty());
        // A reused pid: the start differs.
        std::fs::write(dir.join("sessions/a.json"), entry(me, "1")).unwrap();
        assert!(open_holders(&dir, "S1", None).is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
