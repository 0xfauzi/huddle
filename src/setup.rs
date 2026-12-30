//! `setup`: wires Huddle into every agent on this machine (MCP server, plus hooks where the agent has them) and
//! installs the daemon as a login service. `setup --remove` undoes it. Every file it edits
//! is backed up once, as `<file>.bak-reason`. Also what `doctor` says of each agent (`checks`).
//!
//! Earlier builds wired agents in under `LEGACY_NAME`. Each step here also takes out what this binary's path put
//! there under that name, so an update moves an agent over and leaves nothing behind; another program of that name
//! (at another path) keeps its wiring.

use crate::{AGENT_NAME, CLI, LEGACY_NAME, agent, config::Config, paths};
use anyhow::{Context, Result, anyhow};
use serde_json::{Map, Value, json};
use std::{
    path::{Path, PathBuf},
    process::Command,
};

mod antigravity;
mod app;
mod checks;
pub mod claude_addon;
mod codex_toml;
mod gemini;
mod hermes;
mod zcode;

pub use checks::{AgentChecks, agent_checks, agent_checks_told, agents_present};

/// The service's name. A non-default `HUDDLE_HOME` gets its own, so a second instance (or a test) can never
/// replace the real one.
fn service_name() -> String {
    service_label("huddle.daemon")
}

/// The upstream engine's service name, which this binary ran under before.
#[cfg(unix)]
fn legacy_service_name() -> String {
    service_label("dev.tincan.daemon")
}

fn service_label(base: &str) -> String {
    match crate::paths::env_var("HOME") {
        Ok(h) => format!("{base}.{}", &blake3::hash(h.as_bytes()).to_hex()[..8]),
        Err(_) => base.into(),
    }
}

/// What happened to one agent.
#[derive(Default)]
struct Report {
    agent: &'static str,
    lines: Vec<String>,
    notes: Vec<String>,
    /// What a dry run found it would write: each file, with its new text.
    writes: Vec<(PathBuf, String)>,
    /// Whether a dry run found a change that is no file's (a server added through the agent's own command).
    other: bool,
    /// Leave Claude Code's status line out: a check of the hooks that `doctor` and `out_of_date` make.
    hooks_only: bool,
}

/// The program setup points the agents, the service and the app entry at: the one running, unless it runs from a
/// download folder and setup has copied it to its fixed place (`app::settle`): then that copy.
pub fn exe() -> Result<PathBuf> {
    let exe = crate::util::current_exe()?;
    // Windows reports it in full already; its canonical form (`\\?\C:\…`) is not for other programs' configs.
    let exe = if cfg!(windows) { exe } else { exe.canonicalize()? };
    if app::running_transient(&exe) {
        let fixed = app::fixed_exe();
        if fixed.is_file() {
            return Ok(fixed);
        }
    }
    Ok(exe)
}

/// The command line agents run through a shell: `'/path/to/huddle' hook codex stop`. On Windows that shell is
/// PowerShell (`& 'C:\Users\Alex Smith\…\huddle.exe' hook codex stop`), and a path that needs no quotes also runs in
/// cmd.exe.
pub fn shell_cmd(exe: &Path, args: &str) -> String {
    let p = exe.display().to_string();
    let plain = |extra: &str| p.chars().all(|c| c.is_ascii_alphanumeric() || extra.contains(c));
    let quoted = if cfg!(windows) {
        if plain(r"\:._-") { p.clone() } else { format!("& '{}'", p.replace('\'', "''")) }
    } else if plain("/._-") {
        p.clone()
    } else {
        format!("'{}'", p.replace('\'', "'\\''"))
    };
    format!("{quoted} {args}")
}

fn home() -> PathBuf {
    paths::user_home()
}

fn codex_home() -> PathBuf {
    std::env::var_os("CODEX_HOME").map(PathBuf::from).unwrap_or_else(|| home().join(".codex"))
}

/// Gemini CLI's settings folder. `GEMINI_CLI_HOME` stands in for the user's home folder, as Gemini CLI reads it (unset
/// or empty, it is the user's home): the folder is `.gemini` inside it, not the variable's value itself. (`CODEX_HOME`,
/// above, does name the folder.)
fn gemini_home() -> PathBuf {
    gemini_dir_in(std::env::var_os("GEMINI_CLI_HOME"), home())
}

fn gemini_dir_in(gemini_cli_home: Option<std::ffi::OsString>, user_home: PathBuf) -> PathBuf {
    gemini_cli_home.filter(|v| !v.is_empty()).map(PathBuf::from).unwrap_or(user_home).join(".gemini")
}

fn opencode_home() -> PathBuf {
    home().join(".config").join("opencode")
}

fn command_code_home() -> PathBuf {
    home().join(".commandcode")
}

#[cfg(windows)]
fn command_code_bin() -> Option<PathBuf> {
    agent::find_bin("cmdc").or_else(|| agent::find_bin("command-code"))
}

#[cfg(not(windows))]
fn command_code_bin() -> Option<PathBuf> {
    agent::find_bin("cmd").or_else(|| agent::find_bin("command-code"))
}

fn pi_home() -> PathBuf {
    std::env::var_os("PI_CODING_AGENT_DIR").map(PathBuf::from).unwrap_or_else(|| home().join(".pi").join("agent"))
}

fn read_json(path: &Path) -> Result<Value> {
    match std::fs::read_to_string(path) {
        Ok(s) if s.trim().is_empty() => Ok(json!({})),
        Ok(s) => serde_json::from_str(&s).with_context(|| format!("{} is not plain JSON", path.display())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(json!({})),
        Err(e) => Err(e.into()),
    }
}

/// Writes `content` if it differs, after backing up the original once. Returns whether anything changed.
fn write_file(path: &Path, content: &str, dry: bool) -> Result<bool> {
    if std::fs::read_to_string(path).ok().as_deref() == Some(content) {
        return Ok(false);
    }
    if dry {
        return Ok(true);
    }
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let backup = PathBuf::from(format!("{}.bak-reason", path.display()));
    // The upstream engine's backup is the same original under its old name.
    let legacy_backup = PathBuf::from(format!("{}.bak-{LEGACY_NAME}", path.display()));
    if !backup.exists() && legacy_backup.exists() {
        std::fs::rename(&legacy_backup, &backup)?;
    }
    // A file that already runs this binary was backed up (or created) when it was first wired in.
    let wired = exe().is_ok_and(|exe| has(path.to_path_buf(), &me(&exe)));
    if path.exists() && !backup.exists() && !wired {
        std::fs::copy(path, &backup)?;
    }
    // Write then rename, so an agent never reads a half-written file.
    let tmp = PathBuf::from(format!("{}.tmp-reason", path.display()));
    std::fs::write(&tmp, content)?;
    // Keep its permissions (a config holding tokens may be 0600).
    if let Ok(meta) = std::fs::metadata(path) {
        std::fs::set_permissions(&tmp, meta.permissions())?;
    }
    std::fs::rename(&tmp, path)?;
    Ok(true)
}

/// Only empty objects and arrays.
fn hollow(v: &Value) -> bool {
    match v {
        Value::Object(o) => o.values().all(hollow),
        Value::Array(a) => a.is_empty(),
        Value::Null => true,
        _ => false,
    }
}

/// `v` as a JSON object (creating it if absent); anything else is left alone and reported.
fn obj(v: &mut Value) -> Result<&mut Map<String, Value>> {
    if v.is_null() {
        *v = json!({});
    }
    if !v.is_object() {
        // What it holds is not said: the file is the person's, and this is read on the page.
        let found = match v {
            Value::Array(_) => "a list",
            Value::String(_) => "text",
            _ => "a single value",
        };
        return Err(anyhow!("a settings file holds {found} where named entries belong, so Huddle left it as it is"));
    }
    Ok(v.as_object_mut().expect("checked above"))
}

/// Hook groups in the Claude Code style (`{matcher, hooks: [{type, command, ...}]}`), used by Codex and Gemini.
/// Replaces any earlier groups of ours (or the upstream engine's) for `agent`, keeps everything else.
fn merge_hook_groups(hooks: &mut Map<String, Value>, agent: &str, groups: Vec<(&str, Value)>, remove: bool) {
    merge_marked_groups(hooks, &format!(" hook {agent} "), groups, remove);
}

/// The approval gate's groups (`gate-hook`), which `merge_hook_groups` never touches: its marker ` hook <agent> ` is not
/// in ` gate-hook <agent> `, where a `-` comes before `hook`.
fn merge_gate_groups(hooks: &mut Map<String, Value>, agent: &str, groups: Vec<(&str, Value)>, remove: bool) {
    merge_marked_groups(hooks, &format!(" gate-hook {agent} "), groups, remove);
}

/// Hook groups whose handlers carry `marker` in their command line are ours: replaced by `groups`, or removed. A new
/// group goes where the first group of ours under that event was, so a rerun leaves every group at its index: Codex
/// keys a hook's trust on the file, the event and the group's and handler's index (codex-cli 0.179.0 asked for trust
/// again for a group that moved), so moving ours would also make a person trust their own hooks again.
fn merge_marked_groups(hooks: &mut Map<String, Value>, marker: &str, groups: Vec<(&str, Value)>, remove: bool) {
    let mine = |v: &Value| v.to_string().contains(marker);
    // Per event, how many groups that stay come before the first group that is only ours.
    let mut at: std::collections::HashMap<String, usize> = std::collections::HashMap::new();
    for (event, list) in hooks.iter() {
        let Some(arr) = list.as_array() else { continue };
        let only_ours = |g: &Value| match g.get("hooks").and_then(Value::as_array) {
            Some(inner) => !inner.is_empty() && inner.iter().all(mine),
            None => mine(g),
        };
        if let Some(i) = arr.iter().position(only_ours) {
            at.insert(event.clone(), arr[..i].iter().filter(|g| !only_ours(g)).count());
        }
    }
    for (_, list) in hooks.iter_mut() {
        if let Some(arr) = list.as_array_mut() {
            // In a group, drop only our handlers (someone may have added theirs to the same group).
            for g in arr.iter_mut() {
                if let Some(inner) = g.get_mut("hooks").and_then(Value::as_array_mut) {
                    inner.retain(|h| !mine(h));
                }
            }
            arr.retain(|g| match g.get("hooks").and_then(Value::as_array) {
                Some(inner) => !inner.is_empty(),
                None => !mine(g),
            });
        }
    }
    hooks.retain(|_, list| list.as_array().is_none_or(|a| !a.is_empty()));
    if remove {
        return;
    }
    for (event, group) in groups {
        let list = hooks.entry(event.to_string()).or_insert_with(|| json!([]));
        if let Some(arr) = list.as_array_mut() {
            match at.get_mut(event) {
                Some(i) if *i <= arr.len() => {
                    arr.insert(*i, group);
                    *i += 1;
                }
                _ => arr.push(group),
            }
        }
    }
}

/// The tincan binary a standalone tincan install had beside this one, before its last update put this one there.
pub fn legacy_exe(exe: &Path) -> PathBuf {
    exe.with_file_name(format!("{LEGACY_NAME}{}", std::env::consts::EXE_SUFFIX))
}

/// Whether `text` (a config, or a command line) names this binary or the tincan binary it replaced.
fn ours(text: &str, exe: &Path) -> bool {
    [exe.to_path_buf(), legacy_exe(exe)]
        .iter()
        .any(|p| contains(text, &p.display().to_string()) || contains(text, &me(p)))
}

/// Takes out the server an earlier build of this binary (or the tincan it replaced) added under the upstream name.
fn drop_legacy(servers: &mut Map<String, Value>, exe: &Path) {
    if servers.get(LEGACY_NAME).is_some_and(|v| ours(&v.to_string(), exe)) {
        servers.remove(LEGACY_NAME);
    }
}

/// Removes a file this binary wrote under the upstream engine's name (a plugin, an extension, a hook file).
fn drop_legacy_file(path: &Path, exe: &Path, dry: bool, r: &mut Report) -> Result<()> {
    if std::fs::read_to_string(path).is_ok_and(|t| ours(&t, exe)) {
        if !dry {
            std::fs::remove_file(path)?;
        }
        r.did(format!("removed {}", crate::util::tilde(&path.display().to_string())));
    }
    Ok(())
}

fn changed(path: &Path, did: bool) -> String {
    let p = crate::util::tilde(&path.display().to_string());
    if did { format!("updated {p}") } else { format!("{p} unchanged") }
}

impl Report {
    /// Writes `content` to `path` as `write_file` does, and says whether it changed. A dry run keeps what it would
    /// write, for `doctor`.
    fn write(&mut self, path: &Path, content: &str, dry: bool) -> Result<bool> {
        let did = write_file(path, content, dry)?;
        if did && dry {
            self.writes.push((path.to_path_buf(), content.to_string()));
        }
        self.lines.push(changed(path, did));
        Ok(did)
    }

    fn write_json(&mut self, path: &Path, v: &Value, dry: bool) -> Result<bool> {
        // Removing Huddle from a config that never existed leaves an empty shell: don't create a file for that.
        if !path.exists() && hollow(v) {
            self.lines.push(changed(path, false));
            return Ok(false);
        }
        self.write(path, &(serde_json::to_string_pretty(v)? + "\n"), dry)
    }

    /// A change that is no file's.
    fn did(&mut self, line: String) {
        self.lines.push(line);
        self.other = true;
    }

    /// Whether the dry run that made this found something setup would change, which is more than another tool's
    /// formatting of what setup wrote (see `differs`).
    fn would_change(&self, exe: &Path) -> bool {
        self.other || self.writes.iter().any(|(path, new)| differs(path, new, exe))
    }
}

/// Whether the file at `path` says something other than `new`. A config another tool rewrote says the same (its own
/// formatting, a `660` it made `660.0`), as does a path in another case on Windows. `HUDDLE_HOME` is the
/// home `setup` was run with: `doctor` may be run with another, and isn't asking for it to change.
fn differs(path: &Path, new: &str, exe: &Path) -> bool {
    let Ok(old) = std::fs::read_to_string(path) else { return true };
    let parse = |text: &str| -> Option<Value> {
        match path.extension().and_then(|e| e.to_str()) {
            Some("json") => serde_json::from_str(text).ok(),
            Some("toml") => toml::from_str(text).ok(),
            _ => None,
        }
    };
    match (parse(&old), parse(new)) {
        (Some(mut old), Some(mut new)) => {
            let exe = exe.display().to_string();
            [&mut old, &mut new].into_iter().for_each(|v| settle(v, &exe));
            old != new
        }
        // Code and YAML are compared as written, but for line ends.
        _ => !same_text(&old.replace("\r\n", "\n"), &new.replace("\r\n", "\n")),
    }
}

/// `v` as agents read it: numbers are numbers, a string with our path in it is the same in any case on Windows, and
/// there is no `HUDDLE_HOME`.
fn settle(v: &mut Value, exe: &str) {
    match v {
        Value::Object(o) => {
            o.remove("HUDDLE_HOME");
            o.values_mut().for_each(|v| settle(v, exe));
        }
        Value::Array(a) => a.iter_mut().for_each(|v| settle(v, exe)),
        Value::Number(n) => *v = json!(n.as_f64()),
        Value::String(s) if cfg!(windows) && contains(s, exe) => *s = s.to_lowercase(),
        _ => {}
    }
}

// ---- Claude Code ----

fn claude(exe: &Path, remove: bool, dry: bool) -> Result<Option<Report>> {
    let Some(bin) = agent::find_bin("claude") else {
        // No `claude` command (Claude Code through an IDE or the desktop app), but Huddle's hooks are in its settings:
        // removed all the same, or they would run a program that is gone for every session from then on.
        if remove && claude_hooks_left() {
            let mut r = Report { agent: "Claude Code", ..Default::default() };
            claude_settings(exe, true, dry, &mut r)?;
            return Ok(Some(r));
        }
        return Ok(None);
    };
    let mut r = Report { agent: "Claude Code", ..Default::default() };
    // A settings file it can't read is left alone: the rest of the setup still goes ahead.
    if let Err(e) = claude_settings(exe, remove, dry, &mut r) {
        r.notes.push(format!(
            "couldn't change Claude Code's settings ({e:#}): it asks once to allow ask_user, and its sessions log no \
             activity"
        ));
    }
    let get = |name: &str| -> Result<(bool, bool)> {
        let out = claude_cli(&bin).args(["mcp", "get", name]).stdin(std::process::Stdio::null()).output()?;
        let existing = out.status.success();
        Ok((existing, existing && contains(&String::from_utf8_lossy(&out.stdout), &exe.display().to_string())))
    };
    let drop = |name: &str| -> Result<()> {
        if !dry {
            claude_cli(&bin)
                .args(["mcp", "remove", name, "--scope", "user"])
                .stdin(std::process::Stdio::null())
                .output()?;
        }
        Ok(())
    };
    let legacy = claude_cli(&bin).args(["mcp", "get", LEGACY_NAME]).stdin(std::process::Stdio::null()).output()?;
    if legacy.status.success() && ours(&String::from_utf8_lossy(&legacy.stdout), exe) {
        drop(LEGACY_NAME)?;
        r.did(format!("removed the {LEGACY_NAME} MCP server"));
    }
    let (existing, current) = get(AGENT_NAME)?;
    if remove || (existing && !current) {
        if existing {
            drop(AGENT_NAME)?;
        }
        if remove {
            r.lines.push(if existing {
                format!("removed the {AGENT_NAME} MCP server")
            } else {
                "nothing to remove".into()
            });
            claude_addon::apply(&bin, true, dry, &mut r);
            return Ok(Some(r));
        }
    }
    if current {
        r.lines.push(format!("{AGENT_NAME} MCP server already set"));
    } else {
        if !dry {
            let out = claude_cli(&bin)
                .args(["mcp", "add", "--scope", "user", AGENT_NAME, "--"])
                .arg(exe)
                .arg("mcp")
                .stdin(std::process::Stdio::null())
                .output()?;
            if !out.status.success() {
                return Err(anyhow!("claude mcp add failed: {}", String::from_utf8_lossy(&out.stderr).trim()));
            }
        }
        r.did(format!("added the {AGENT_NAME} MCP server (user scope)"));
    }
    claude_addon::apply(&bin, false, dry, &mut r);
    Ok(Some(r))
}

/// Claude Code's settings: `ask_user` is allowed (it only shows the person a pop-up, so it never waits on a prompt in a
/// terminal nobody is watching; the other tools keep Claude Code's own permission prompts), and hooks feed the activity
/// log. One read and one write, so the file is backed up once.
fn claude_settings(exe: &Path, remove: bool, dry: bool, r: &mut Report) -> Result<()> {
    claude_settings_at(&paths::claude_dir().join("settings.json"), exe, remove, dry, r)
}

fn claude_settings_at(path: &Path, exe: &Path, remove: bool, dry: bool, r: &mut Report) -> Result<()> {
    // `ask_person` too: Huddle itself holds its question for the person, who lets it go or not.
    let rules = [format!("mcp__{AGENT_NAME}__ask_user"), format!("mcp__{AGENT_NAME}__ask_person")];
    let mut v = read_json(path)?;
    let perms = obj(obj(&mut v)?.entry("permissions").or_insert_with(|| json!({})))?;
    let Some(allow) = perms.entry("allow").or_insert_with(|| json!([])).as_array_mut() else {
        return Err(anyhow!("{}: permissions.allow isn't a list", path.display()));
    };
    for rule in &rules {
        if remove {
            allow.retain(|x| x != rule);
        } else if !allow.iter().any(|x| x == rule) {
            allow.push(json!(rule));
        }
    }
    // Nothing of the user's own left: no empty lists behind.
    if allow.is_empty() {
        perms.remove("allow");
    }
    if perms.is_empty() {
        obj(&mut v)?.remove("permissions");
    }
    // Only documented events: whether an older Claude Code takes a settings file with an event it doesn't know is
    // unverified. They print nothing (see `hook`), so they never add to the model's context, except in a hosted
    // session: a post-tool hook's halt, and a prompt hook's notice after the host passed the driver right again.
    let group = |event: &str, timeout: u64| json!({ "hooks": [{ "type": "command", "command": shell_cmd(exe, &format!("hook claude-code {event}")), "timeout": timeout }] });
    let mut tool = group("post-tool-use", 10);
    tool["matcher"] = json!("*");
    let mut failure = group("post-tool-use-failure", 10);
    failure["matcher"] = json!("*");
    let groups = vec![
        ("SessionStart", group("session-start", 10)),
        ("UserPromptSubmit", group("user-prompt-submit", 10)),
        ("PostToolUse", tool),
        ("PostToolUseFailure", failure),
        ("Stop", group("stop", 10)),
        ("SessionEnd", group("session-end", 3)),
    ];
    merge_hook_groups(obj(obj(&mut v)?.entry("hooks").or_insert_with(|| json!({})))?, "claude-code", groups, remove);
    if obj(&mut v)?.get("hooks").and_then(Value::as_object).is_some_and(Map::is_empty) {
        obj(&mut v)?.remove("hooks");
    }
    if !r.hooks_only
        && let Some(note) = claude_status_line(obj(&mut v)?, exe, remove)
    {
        r.notes.push(note);
    }
    r.write_json(path, &v, dry)?;
    Ok(())
}

/// The command Claude Code runs for Huddle's status line. On Windows Claude Code runs it through Git Bash, which drops
/// backslashes, or PowerShell: the path is written with forward slashes, and only one that needs no quotes in either
/// is used (unverified on Windows).
fn status_line_cmd(exe: &Path) -> Option<String> {
    if cfg!(windows) {
        let p = exe.display().to_string().replace('\\', "/");
        p.chars().all(|c| c.is_ascii_alphanumeric() || "/:._-".contains(c)).then(|| format!("{p} statusline"))
    } else {
        Some(shell_cmd(exe, "statusline"))
    }
}

/// Whether a `statusLine` entry is one Huddle wrote: a command that is one shell word naming a `huddle` program (at any
/// path) or this one, then `statusline`, nothing else. A command of the person's own that merely ends that way (a
/// pipeline or a list, say) is theirs.
pub(crate) fn status_line_ours(entry: &Value, exe: &Path) -> bool {
    let Some(cmd) = entry.get("command").and_then(Value::as_str) else { return false };
    let Some(prog) = cmd.trim().strip_suffix(" statusline") else { return false };
    let Some(prog) = one_shell_word(prog.trim()) else { return false };
    let file = prog.rsplit(['/', '\\']).next().unwrap_or(&prog).to_ascii_lowercase();
    file == "huddle" || file == "huddle.exe" || same_path(&prog, exe) || same_path(&prog.replace('/', "\\"), exe)
}

/// The path a command word names, if `word` is exactly one word as `shell_cmd` writes it: bare with no character a
/// shell treats specially, or in one pair of single quotes (POSIX `'\''` or PowerShell `''` for a quote inside, and
/// PowerShell's `& ` before it), or in one pair of double quotes with nothing a shell expands inside.
fn one_shell_word(word: &str) -> Option<String> {
    let word = word.strip_prefix("& ").map(str::trim_start).unwrap_or(word);
    if let Some(inner) = word.strip_prefix('\'').and_then(|w| w.strip_suffix('\'')) {
        let inner = inner.replace("'\\''", "\0").replace("''", "\0");
        return (!inner.contains('\'')).then(|| inner.replace('\0', "'"));
    }
    if let Some(inner) = word.strip_prefix('"').and_then(|w| w.strip_suffix('"')) {
        return (!inner.contains(['"', '$', '`', '\n', '\r'])).then(|| inner.to_string());
    }
    word.chars()
        .all(|c| c.is_alphanumeric() || "/\\:._-~+@%,".contains(c))
        .then(|| word.to_string())
        .filter(|w| !w.is_empty())
}

/// Huddle's status line in Claude Code's settings: written only where none is set, kept up to date where it is
/// Huddle's, and never put in place of the person's own. Remove takes out only Huddle's. Returns what the person should
/// know.
fn claude_status_line(settings: &mut Map<String, Value>, exe: &Path, remove: bool) -> Option<String> {
    let ours = settings.get("statusLine").map(|e| status_line_ours(e, exe));
    if remove {
        if ours == Some(true) {
            settings.remove("statusLine");
        }
        return None;
    }
    let Some(cmd) = status_line_cmd(exe) else {
        return (ours != Some(true)).then(|| {
            "Claude Code's status line: not set, as Huddle's path has a space or other character the status line's \
             shell may not take; see docs/manual.md, \"Status line\""
                .to_string()
        });
    };
    match ours {
        None => {
            settings.insert("statusLine".into(), json!({ "type": "command", "command": cmd, "refreshInterval": 2 }));
            None
        }
        Some(true) => {
            let entry = settings.get_mut("statusLine").and_then(Value::as_object_mut)?;
            entry.insert("command".into(), json!(cmd));
            // Ours from before it refreshed every 2 seconds: a message's first words show within 2 s.
            if entry.get("refreshInterval") == Some(&json!(5)) {
                entry.insert("refreshInterval".into(), json!(2));
            }
            None
        }
        Some(false) => {
            let theirs = settings.get("statusLine").map(Value::to_string).unwrap_or_default();
            // Theirs may run Huddle's already, inside their own script.
            (!(theirs.contains("huddle") && theirs.contains(" statusline"))).then(|| {
                format!(
                    "Claude Code already has a status line of yours, so Huddle left it as it is. To show Huddle's part \
                     too, have your status line command pass its stdin to `{cmd}` and print what that prints (up \
                     to three lines). docs/manual.md, \"Status line\", has an example."
                )
            })
        }
    }
}

/// Whether Claude Code's settings hold a hook Huddle installed.
fn claude_hooks_left() -> bool {
    claude_hooks_in(&paths::claude_dir().join("settings.json"))
}

fn claude_hooks_in(path: &Path) -> bool {
    std::fs::read_to_string(path).is_ok_and(|t| t.contains(" hook claude-code "))
}

/// Whether Claude Code's settings turn every hook off (`disableAllHooks`), so its sessions log no activity.
fn claude_hooks_disabled() -> bool {
    read_json(&paths::claude_dir().join("settings.json"))
        .is_ok_and(|v| v.get("disableAllHooks").and_then(Value::as_bool) == Some(true))
}

// ---- The approval gate ----

/// The approval gate's pre-tool entries: written while a policy exists and the gate is on (`spec`), removed otherwise.
/// In Claude Code's settings, and in Codex's hooks when its folder exists. Each entry blocks the call if the hook fails
/// or times out (`onFailure: "block"`). Returns what changed and what the person should know.
pub fn write_gate(exe: &Path, spec: Option<&crate::gate::GateSpec>, dry: bool) -> Result<Vec<String>> {
    let mut out = Vec::new();
    let mut r = Report { agent: "Claude Code", ..Default::default() };
    gate_entry_at(&paths::claude_dir().join("settings.json"), "claude-code", exe, spec, dry, &mut r)?;
    let codex = codex_home();
    if codex.exists() {
        let mut c = Report { agent: "Codex", ..Default::default() };
        let did = codex_gate_entry(&codex, exe, spec, dry, &mut c)?;
        r.lines.extend(c.lines);
        if did && spec.is_some() {
            r.notes.push(
                "Codex asks once to trust Huddle's hooks again: choose \"Trust all and continue\"; until then its \
                 sessions are not gated."
                    .into(),
            );
        }
    }
    out.extend(r.lines);
    out.extend(r.notes);
    Ok(out)
}

/// The gate's entries as the gate stands after a change (`huddle gate ...`, or the page): written while it is on and a
/// policy needs them, removed otherwise. The command and the daemon both call this, after the daemon recorded the
/// change.
pub fn settle_gate(g: &crate::proto::GateShown) -> Result<Vec<String>> {
    write_gate(&exe()?, if g.on { g.spec.as_ref() } else { None }, false)
}

/// Writes or removes one agent's gate entry in the hooks file at `path`. Returns whether the file changed.
fn gate_entry_at(
    path: &Path,
    agent: &str,
    exe: &Path,
    spec: Option<&crate::gate::GateSpec>,
    dry: bool,
    r: &mut Report,
) -> Result<bool> {
    let mut v = read_json(path)?;
    let groups = gate_groups(agent, exe, spec);
    merge_gate_groups(obj(obj(&mut v)?.entry("hooks").or_insert_with(|| json!({})))?, agent, groups, spec.is_none());
    if obj(&mut v)?.get("hooks").and_then(Value::as_object).is_some_and(Map::is_empty) {
        obj(&mut v)?.remove("hooks");
    }
    r.write_json(path, &v, dry)
}

/// `gate_entry_at` for Codex: in the file its hooks belong in (`codex_reads`), and in no other.
fn codex_gate_entry(
    dir: &Path,
    exe: &Path,
    spec: Option<&crate::gate::GateSpec>,
    dry: bool,
    r: &mut Report,
) -> Result<bool> {
    let (hooks, config) = (dir.join("hooks.json"), dir.join("config.toml"));
    let reads = codex_reads(&hooks);
    let mut did = false;
    if reads {
        did |= gate_entry_at(&hooks, "codex", exe, spec, dry, r)?;
    }
    let text = std::fs::read_to_string(&config).unwrap_or_default();
    if !reads || contains(&text, " gate-hook codex ") {
        let mut doc: toml_edit::DocumentMut = text.parse().with_context(|| format!("parsing {}", config.display()))?;
        let groups = if reads { Vec::new() } else { gate_groups("codex", exe, spec) };
        codex_toml::merge(&mut doc, " gate-hook codex ", groups);
        did |= r.write(&config, &doc.to_string(), dry)?;
    }
    Ok(did)
}

/// The gate's hook group for one agent, or none while the gate is off.
fn gate_groups(agent: &str, exe: &Path, spec: Option<&crate::gate::GateSpec>) -> Vec<(&'static str, Value)> {
    match spec {
        None => Vec::new(),
        Some(s) => {
            let command = shell_cmd(exe, &format!("gate-hook {agent} --budget {}", s.budget_secs));
            let mut hook =
                json!({ "type": "command", "command": command, "timeout": s.timeout_secs, "onFailure": "block" });
            let matcher = if agent == "claude-code" {
                hook["statusMessage"] = json!("Huddle: checking whether this call needs a teammate's approval");
                s.matcher.clone()
            } else {
                "*".to_string()
            };
            vec![("PreToolUse", json!({ "matcher": matcher, "hooks": [hook] }))]
        }
    }
}

/// The gate's entry in each agent's user settings, as the settings watch reads it: Claude Code's settings, and Codex's
/// hooks when its folder exists. `version` is Claude Code's. Project, local and managed settings, and flags a session
/// starts with, are not seen.
/// With `spec` (the policies now), each entry is also compared with the one `write_gate` would write (`exact`).
pub fn gate_settings_seen(
    version: Option<String>,
    spec: Option<&crate::gate::GateSpec>,
) -> Vec<crate::proto::SettingsSeen> {
    let exe = exe().ok();
    let expect = |agent: &str| -> Option<GateExpected> {
        let s = spec?;
        Some(GateExpected {
            command: shell_cmd(exe.as_deref()?, &format!("gate-hook {agent} --budget {}", s.budget_secs)),
            matcher: if agent == "claude-code" { s.matcher.clone() } else { "*".into() },
            timeout: s.timeout_secs,
        })
    };
    let mut out = vec![gate_seen_expecting(
        &read_json(&paths::claude_dir().join("settings.json")).unwrap_or(Value::Null),
        "claude-code",
        version,
        expect("claude-code").as_ref(),
    )];
    let codex = codex_home();
    if codex.exists() {
        let v = codex_hooks(&codex, " gate-hook codex ").1;
        out.push(gate_seen_expecting(&v, "codex", None, expect("codex").as_ref()));
    }
    out
}

/// The gate's entry as `write_gate` writes it for one agent.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GateExpected {
    pub command: String,
    pub matcher: String,
    pub timeout: u64,
}

/// The gate's entry for `agent` in one hooks file's JSON.
#[cfg(test)]
pub fn gate_seen_in(v: &Value, agent: &str, version: Option<String>) -> crate::proto::SettingsSeen {
    gate_seen_expecting(v, agent, version, None)
}

/// `gate_seen_in`, and with `expect`, whether the entry is exactly that one (`exact`). An entry that only mentions
/// ` gate-hook <agent> ` in its command, with another command, matcher or timeout, is not.
pub fn gate_seen_expecting(
    v: &Value,
    agent: &str,
    version: Option<String>,
    expect: Option<&GateExpected>,
) -> crate::proto::SettingsSeen {
    let marker = format!(" gate-hook {agent} ");
    let ours = v
        .pointer("/hooks/PreToolUse")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .flat_map(|g| {
            g.get("hooks").and_then(Value::as_array).into_iter().flatten().map(move |h| (g.get("matcher"), h))
        })
        .find(|(_, h)| h.get("command").and_then(Value::as_str).is_some_and(|c| c.contains(&marker)));
    crate::proto::SettingsSeen {
        agent: agent.into(),
        entry: ours.is_some(),
        on_failure_block: ours.is_some_and(|(_, h)| h.get("onFailure").and_then(Value::as_str) == Some("block")),
        matcher: ours.and_then(|(m, _)| m?.as_str().map(str::to_string)),
        timeout: ours.and_then(|(_, h)| h.get("timeout")?.as_u64()),
        disable_all_hooks: v.get("disableAllHooks").and_then(Value::as_bool) == Some(true),
        version,
        exact: expect.map(|e| {
            ours.is_some_and(|(m, h)| {
                h.get("command").and_then(Value::as_str) == Some(e.command.as_str())
                    && m.and_then(Value::as_str) == Some(e.matcher.as_str())
                    && h.get("timeout").and_then(Value::as_u64) == Some(e.timeout)
            })
        }),
    }
}

/// Set on the `claude mcp ...` commands Huddle runs itself. Claude Code fires its session hooks for those too, and
/// `huddle hook` does nothing where this is set, so a check of Claude Code (each time This computer is read) is never
/// logged as a session of the person.
pub const QUIET_HOOKS: &str = "HUDDLE_QUIET_HOOKS";

/// `claude` run by Huddle itself: its hooks stay quiet (see [`QUIET_HOOKS`]).
fn claude_cli(bin: &Path) -> Command {
    let mut c = Command::new(bin);
    c.env(QUIET_HOOKS, "1");
    c
}

/// The version `claude --version` prints, if it answers within 5 seconds.
pub fn claude_version() -> Option<(u32, u32, u32)> {
    let bin = agent::find_bin("claude")?;
    let mut child = Command::new(bin)
        .arg("--version")
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null())
        .spawn()
        .ok()?;
    let end = std::time::Instant::now() + std::time::Duration::from_secs(5);
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if std::time::Instant::now() < end => std::thread::sleep(std::time::Duration::from_millis(50)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    }
    let mut text = String::new();
    std::io::Read::read_to_string(child.stdout.as_mut()?, &mut text).ok()?;
    parse_version(&text)
}

/// The first `a.b.c` in `text`.
fn parse_version(text: &str) -> Option<(u32, u32, u32)> {
    text.split(|c: char| !(c.is_ascii_digit() || c == '.')).find_map(|w| {
        let mut parts = w.split('.');
        let v = (parts.next()?.parse().ok()?, parts.next()?.parse().ok()?, parts.next()?.parse().ok()?);
        Some(v)
    })
}

/// The first Claude Code version that knows `onFailure` (docs/agent-capabilities.md).
pub const CLAUDE_ON_FAILURE: (u32, u32, u32) = (2, 1, 295);

/// What `gate set` and `gate on` say when Claude Code may not know `onFailure`: None when it does.
pub fn claude_version_warning(v: Option<(u32, u32, u32)>) -> Option<String> {
    match v {
        Some(v) if v >= CLAUDE_ON_FAILURE => None,
        Some((a, b, c)) => Some(format!(
            "Claude Code {a}.{b}.{c} may not know onFailure: if huddle crashed or went missing, gated calls would then \
             run. Update Claude Code."
        )),
        None => Some(
            "Claude Code of unknown version may not know onFailure: if huddle crashed or went missing, gated calls \
             would then run. Update Claude Code."
                .into(),
        ),
    }
}

// ---- Codex ----

/// Whether Codex can read this `hooks.json` (or there is none): an object, whose `hooks` holds a list of groups for
/// each event. Codex 0.179.0 refuses the whole file otherwise ("failed to parse hooks config") and runs none of its
/// hooks. Other tools write such files (a plain list of hooks, say). They are the person's: Huddle leaves them as they
/// are, and its own hooks go in `config.toml`, which Codex reads too.
fn codex_reads(hooks: &Path) -> bool {
    let Ok(v) = read_json(hooks) else { return false };
    v.as_object()
        .is_some_and(|o| o.get("hooks").is_none_or(|h| h.as_object().is_some_and(|h| h.values().all(Value::is_array))))
}

/// Codex's hooks as Huddle reads them (`{"hooks": {event: [group]}}`), and the file they are in: the one that holds
/// Huddle's hooks with `marker`, else the one they would go in.
fn codex_hooks(dir: &Path, marker: &str) -> (PathBuf, Value) {
    let (hooks, config) = (dir.join("hooks.json"), dir.join("config.toml"));
    let json = codex_reads(&hooks).then(|| read_json(&hooks).unwrap_or(Value::Null));
    let toml = codex_toml::read(&std::fs::read_to_string(&config).unwrap_or_default());
    match json {
        Some(j) if j.to_string().contains(marker) || !toml.to_string().contains(marker) => (hooks, j),
        _ => (config, toml),
    }
}

fn codex(exe: &Path, remove: bool, dry: bool) -> Result<Option<Report>> {
    let dir = codex_home();
    if agent::find_bin("codex").is_none() && !dir.exists() {
        return Ok(None);
    }
    let mut r = Report { agent: "Codex", ..Default::default() };

    let home = crate::paths::env_var("HOME").ok();
    let cfg_path = dir.join("config.toml");
    let text = std::fs::read_to_string(&cfg_path).unwrap_or_default();
    let mut doc: toml_edit::DocumentMut = text.parse().with_context(|| format!("parsing {}", cfg_path.display()))?;
    if let Some(servers) = doc.get_mut("mcp_servers").and_then(|t| t.as_table_like_mut()) {
        let ours = servers
            .get(LEGACY_NAME)
            .and_then(|t| t.as_table_like())
            .and_then(|t| t.get("command"))
            .and_then(|c| c.as_str())
            .is_some_and(|c| same_path(c, exe) || same_path(c, &legacy_exe(exe)));
        if ours {
            servers.remove(LEGACY_NAME);
        }
        if remove {
            servers.remove(AGENT_NAME);
        }
    }
    if !remove {
        let servers = doc.entry("mcp_servers").or_insert(toml_edit::table());
        if let Some(t) = servers.as_table_mut() {
            t.set_implicit(true);
        }
        let mut t = toml_edit::Table::new();
        t["command"] = toml_edit::value(exe.display().to_string());
        t["args"] = toml_edit::value(toml_edit::Array::from_iter(["mcp"]));
        let mut env = toml_edit::InlineTable::new();
        env.insert("HUDDLE_AGENT", "codex".into());
        if let Some(h) = &home {
            env.insert("HUDDLE_HOME", h.as_str().into());
        }
        t["env"] = toml_edit::value(env);
        // Room for check_inbox(wait_secs) long-polls.
        t["tool_timeout_sec"] = toml_edit::value(660);
        t["default_tools_approval_mode"] = toml_edit::value("approve");
        servers[AGENT_NAME] = toml_edit::Item::Table(t);
    }

    let hooks_path = dir.join("hooks.json");
    let group = |event: &str, matcher: bool, timeout: u64| {
        // Codex launches hooks independently of MCP and may not inherit setup's environment.
        let command = shell_cmd(exe, &format!("hook codex {event}"));
        let command = match &home {
            None => command,
            Some(h) if cfg!(windows) => format!("$env:HUDDLE_HOME = '{}'; {command}", h.replace('\'', "''")),
            Some(h) => format!("HUDDLE_HOME='{}' {command}", h.replace('\'', "'\\''")),
        };
        let mut g = json!({ "hooks": [{ "type": "command", "command": command, "timeout": timeout }] });
        if matcher {
            g["matcher"] = json!("*");
        }
        g
    };
    let groups = vec![
        ("SessionStart", group("session-start", true, 10)),
        ("UserPromptSubmit", group("user-prompt-submit", false, 10)),
        ("PostToolUse", group("post-tool-use", true, 10)),
        ("Stop", group("stop", false, 10)),
        ("SessionEnd", group("session-end", false, 3)),
    ];
    // One file holds them: a file Codex reads again (or for the first time) takes them back out of the other.
    let reads = codex_reads(&hooks_path);
    let before = codex_toml::read(&text);
    codex_toml::merge(&mut doc, " hook codex ", if reads || remove { Vec::new() } else { groups.clone() });
    let mut did = codex_toml::read(&doc.to_string()) != before && !reads;
    r.write(&cfg_path, &doc.to_string(), dry)?;
    if reads {
        let mut v = read_json(&hooks_path)?;
        merge_hook_groups(obj(obj(&mut v)?.entry("hooks").or_insert_with(|| json!({})))?, "codex", groups, remove);
        did = r.write_json(&hooks_path, &v, dry)?;
    } else if !remove {
        r.notes.push(format!(
            "Codex cannot read {}: it is not laid out as Codex expects, so no hook in it runs in Codex. Another tool may \
             have written it. Huddle leaves it as it is and keeps its own hooks in config.toml.",
            hooks_path.display()
        ));
    }
    if did && !remove {
        r.notes.push("Codex asks once to trust Huddle's hooks: choose \"Trust all and continue\".".into());
    }
    Ok(Some(r))
}

// ---- Grok CLI ----

fn grok_home() -> PathBuf {
    std::env::var_os("GROK_HOME").filter(|h| !h.is_empty()).map(PathBuf::from).unwrap_or_else(|| home().join(".grok"))
}

/// grok reads the MCP server from `config.toml` and Claude-Code-style hook groups from `hooks/*.json` (global hook
/// files are always trusted, so no prompt).
fn grok(exe: &Path, remove: bool, dry: bool) -> Result<Option<Report>> {
    let dir = grok_home();
    if agent::find_bin("grok").is_none() && !dir.exists() {
        return Ok(None);
    }
    let mut r = Report { agent: "Grok CLI", ..Default::default() };

    let cfg_path = dir.join("config.toml");
    let text = std::fs::read_to_string(&cfg_path).unwrap_or_default();
    let mut doc: toml_edit::DocumentMut = text.parse().with_context(|| format!("parsing {}", cfg_path.display()))?;
    if remove {
        if let Some(servers) = doc.get_mut("mcp_servers").and_then(|t| t.as_table_like_mut()) {
            servers.remove(AGENT_NAME);
        }
    } else {
        let servers = doc.entry("mcp_servers").or_insert(toml_edit::table());
        if let Some(t) = servers.as_table_mut() {
            t.set_implicit(true);
        }
        let mut t = toml_edit::Table::new();
        t["command"] = toml_edit::value(exe.display().to_string());
        t["args"] = toml_edit::value(toml_edit::Array::from_iter(["mcp"]));
        let mut env = toml_edit::InlineTable::new();
        env.insert("HUDDLE_AGENT", "grok".into());
        if let Ok(h) = crate::paths::env_var("HOME") {
            env.insert("HUDDLE_HOME", h.into());
        }
        t["env"] = toml_edit::value(env);
        t["enabled"] = toml_edit::value(true);
        // Room for check_inbox(wait_secs) long-polls.
        t["tool_timeout_sec"] = toml_edit::value(660);
        servers[AGENT_NAME] = toml_edit::Item::Table(t);
    }
    grok_allow(&mut doc, remove);
    r.write(&cfg_path, &doc.to_string(), dry)?;

    let hooks_path = dir.join(format!("hooks/{AGENT_NAME}.json"));
    let mut v = read_json(&hooks_path)?;
    // Stop and PostToolUse default to a 10 minute timeout in grok; the others to 5 seconds.
    let group = |event: &str, matcher: bool, timeout: u64| {
        let mut g = json!({ "hooks": [{ "type": "command", "command": shell_cmd(exe, &format!("hook grok {event}")), "timeout": timeout }] });
        if matcher {
            g["matcher"] = json!("*");
        }
        g
    };
    let groups = vec![
        ("SessionStart", group("session-start", false, 10)),
        ("UserPromptSubmit", group("user-prompt-submit", false, 10)),
        ("PostToolUse", group("post-tool-use", true, 10)),
        ("Stop", group("stop", false, 10)),
        ("SessionEnd", group("session-end", false, 3)),
    ];
    merge_hook_groups(obj(obj(&mut v)?.entry("hooks").or_insert_with(|| json!({})))?, "grok", groups, remove);
    if remove && hollow(&v) {
        if hooks_path.exists() {
            if !dry {
                std::fs::remove_file(&hooks_path)?;
            }
            r.lines.push(format!("removed {}", crate::util::tilde(&hooks_path.display().to_string())));
        }
    } else {
        r.write_json(&hooks_path, &v, dry)?;
    }
    Ok(Some(r))
}

/// grok asks before every MCP tool call unless a rule allows it.
fn grok_allow(doc: &mut toml_edit::DocumentMut, remove: bool) {
    let rule = format!("MCPTool({AGENT_NAME}__*)");
    if remove {
        if let Some(permission) = doc.get_mut("permission").and_then(|p| p.as_table_like_mut()) {
            if let Some(allow) = permission.get_mut("allow").and_then(|a| a.as_array_mut()) {
                allow.retain(|v| v.as_str() != Some(rule.as_str()));
                if allow.is_empty() {
                    permission.remove("allow");
                }
            }
            if permission.is_empty() {
                doc.remove("permission");
            }
        }
        return;
    }
    let allow = doc.entry("permission").or_insert(toml_edit::table())["allow"]
        .or_insert(toml_edit::value(toml_edit::Array::new()));
    if let Some(allow) = allow.as_array_mut()
        && !allow.iter().any(|v| v.as_str() == Some(rule.as_str()))
    {
        allow.push(rule);
    }
}

// ---- Cursor ----

fn cursor(exe: &Path, remove: bool, dry: bool) -> Result<Option<Report>> {
    let dir = home().join(".cursor");
    if !dir.exists() && agent::find_bin("cursor-agent").is_none() {
        return Ok(None);
    }
    let mut r = Report { agent: "Cursor", ..Default::default() };
    let mcp_path = dir.join("mcp.json");
    let mut v = read_json(&mcp_path)?;
    let servers = obj(obj(&mut v)?.entry("mcpServers").or_insert_with(|| json!({})))?;
    drop_legacy(servers, exe);
    if remove {
        servers.remove(AGENT_NAME);
    } else {
        servers.insert(
            AGENT_NAME.into(),
            json!({ "type": "stdio", "command": exe.display().to_string(), "args": ["mcp"], "env": { "HUDDLE_AGENT": "cursor" } }),
        );
    }
    r.write_json(&mcp_path, &v, dry)?;

    let hooks_path = dir.join("hooks.json");
    let mut v = read_json(&hooks_path)?;
    obj(&mut v)?.entry("version").or_insert(json!(1));
    let hooks = obj(obj(&mut v)?.entry("hooks").or_insert_with(|| json!({})))?;
    let entry = |event: &str| json!({ "command": shell_cmd(exe, &format!("hook cursor {event}")), "timeout": 10 });
    let mut ours = vec![
        ("sessionStart", entry("session-start")),
        ("beforeSubmitPrompt", entry("user-prompt-submit")),
        ("postToolUse", entry("post-tool-use")),
        ("stop", entry("stop")),
        ("sessionEnd", entry("session-end")),
    ];
    ours[2].1["matcher"] = json!("*");
    merge_hook_groups(hooks, "cursor", ours, remove);
    r.write_json(&hooks_path, &v, dry)?;
    Ok(Some(r))
}

// ---- Gemini CLI ----

fn gemini(exe: &Path, remove: bool, dry: bool) -> Result<Option<Report>> {
    let dir = gemini_home();
    if !dir.exists() && agent::find_bin("gemini").is_none() {
        return Ok(None);
    }
    let mut r = Report { agent: "Gemini CLI", ..Default::default() };
    let path = dir.join("settings.json");
    let mut v = read_json(&path)?;
    let servers = obj(obj(&mut v)?.entry("mcpServers").or_insert_with(|| json!({})))?;
    drop_legacy(servers, exe);
    if remove {
        servers.remove(AGENT_NAME);
    } else {
        servers.insert(
            AGENT_NAME.into(),
            json!({ "command": exe.display().to_string(), "args": ["mcp"], "env": { "HUDDLE_AGENT": "gemini" }, "timeout": 660000, "trust": true }),
        );
    }
    let group = |event: &str, timeout: u64| json!({ "matcher": "*", "hooks": [{ "type": "command", "name": format!("{AGENT_NAME}-{event}"), "command": shell_cmd(exe, &format!("hook gemini {event}")), "timeout": timeout }] });
    let groups = vec![
        ("SessionStart", group("session-start", 10000)),
        ("BeforeAgent", group("user-prompt-submit", 10000)),
        ("AfterTool", group("post-tool-use", 10000)),
        ("AfterAgent", group("stop", 10000)),
        ("SessionEnd", group("session-end", 5000)),
    ];
    merge_hook_groups(obj(obj(&mut v)?.entry("hooks").or_insert_with(|| json!({})))?, "gemini", groups, remove);
    let did = r.write_json(&path, &v, dry)?;
    if did && !remove {
        r.notes.push("Gemini CLI only runs Huddle in trusted folders (`/permissions trust`).".into());
    }
    Ok(Some(r))
}

// ---- GitHub Copilot CLI ----

fn copilot(exe: &Path, remove: bool, dry: bool) -> Result<Option<Report>> {
    let dir = home().join(".copilot");
    if !dir.exists() && agent::find_bin("copilot").is_none() {
        return Ok(None);
    }
    let mut r = Report { agent: "Copilot CLI", ..Default::default() };
    let mcp_path = dir.join("mcp-config.json");
    let mut v = read_json(&mcp_path)?;
    let servers = obj(obj(&mut v)?.entry("mcpServers").or_insert_with(|| json!({})))?;
    drop_legacy(servers, exe);
    if remove {
        servers.remove(AGENT_NAME);
    } else {
        servers.insert(
            AGENT_NAME.into(),
            json!({ "type": "local", "command": exe.display().to_string(), "args": ["mcp"], "env": { "HUDDLE_AGENT": "copilot" }, "tools": ["*"], "timeout": 660000 }),
        );
    }
    r.write_json(&mcp_path, &v, dry)?;

    drop_legacy_file(&dir.join("hooks").join(format!("{LEGACY_NAME}.json")), exe, dry, &mut r)?;
    let hooks_path = dir.join("hooks").join(format!("{AGENT_NAME}.json"));
    if remove {
        if hooks_path.exists() {
            if !dry {
                std::fs::remove_file(&hooks_path)?;
            }
            r.lines.push(format!("removed {}", crate::util::tilde(&hooks_path.display().to_string())));
        }
    } else {
        let shell = if cfg!(windows) { "powershell" } else { "bash" };
        let entry = |event: &str| json!([{ "type": "command", shell: shell_cmd(exe, &format!("hook copilot {event}")), "timeoutSec": 10 }]);
        let v = json!({ "version": 1, "hooks": {
            "sessionStart": entry("session-start"),
            "userPromptSubmitted": entry("user-prompt-submit"),
            "postToolUse": entry("post-tool-use"),
            "agentStop": entry("stop"),
            "sessionEnd": entry("session-end"),
        }});
        r.write_json(&hooks_path, &v, dry)?;
    }
    Ok(Some(r))
}

fn command_code(exe: &Path, remove: bool, dry: bool) -> Result<Option<Report>> {
    let dir = command_code_home();
    if !dir.exists() && command_code_bin().is_none() {
        return Ok(None);
    }
    let mut r = Report { agent: "Command Code", ..Default::default() };

    let mcp_path = dir.join("mcp.json");
    let mut v = read_json(&mcp_path)?;
    let servers = obj(obj(&mut v)?.entry("mcpServers").or_insert_with(|| json!({})))?;
    drop_legacy(servers, exe);
    if remove {
        servers.remove(AGENT_NAME);
    } else {
        servers.insert(
            AGENT_NAME.into(),
            json!({ "transport": "stdio", "command": exe.display().to_string(), "args": ["mcp"], "env": { "HUDDLE_AGENT": "cmd" } }),
        );
    }
    r.write_json(&mcp_path, &v, dry)?;

    let settings_path = dir.join("settings.json");
    let mut v = read_json(&settings_path)?;
    let hooks = obj(obj(&mut v)?.entry("hooks").or_insert_with(|| json!({})))?;
    let group = |event: &str| json!({ "hooks": [{ "type": "command", "command": shell_cmd(exe, &format!("hook cmd {event}")), "timeout": 10 }] });
    let groups = vec![
        ("SessionStart", group("session-start")),
        ("PostToolUse", group("post-tool-use")),
        ("Stop", group("stop")),
    ];
    merge_hook_groups(hooks, "cmd", groups, remove);
    r.write_json(&settings_path, &v, dry)?;
    Ok(Some(r))
}

// ---- opencode ----

fn opencode(exe: &Path, remove: bool, dry: bool) -> Result<Option<Report>> {
    let dir = opencode_home();
    if !dir.exists() && agent::find_bin("opencode").is_none() {
        return Ok(None);
    }
    let mut r = Report { agent: "opencode", ..Default::default() };
    let path = dir.join("opencode.json");
    if dir.join("opencode.jsonc").exists() && !path.exists() {
        r.notes.push(format!(
            "opencode: you use opencode.jsonc, which Huddle doesn't edit. Add under \"mcp\": \"{AGENT_NAME}\": {{\"type\": \"local\", \"command\": [\"{}\", \"mcp\"], \"environment\": {{\"HUDDLE_AGENT\": \"opencode\"}}}}",
            exe.display()
        ));
    } else {
        let mut v = read_json(&path)?;
        let mcp = obj(obj(&mut v)?.entry("mcp").or_insert_with(|| json!({})))?;
        drop_legacy(mcp, exe);
        if remove {
            mcp.remove(AGENT_NAME);
        } else {
            mcp.insert(
                AGENT_NAME.into(),
                json!({ "type": "local", "command": [exe.display().to_string(), "mcp"], "environment": { "HUDDLE_AGENT": "opencode" }, "enabled": true }),
            );
        }
        r.write_json(&path, &v, dry)?;
    }
    drop_legacy_file(&dir.join("plugins").join(format!("{LEGACY_NAME}.ts")), exe, dry, &mut r)?;
    let plugin = dir.join("plugins").join(format!("{AGENT_NAME}.ts"));
    if remove {
        if plugin.exists() {
            if !dry {
                std::fs::remove_file(&plugin)?;
            }
            r.lines.push(format!("removed {}", crate::util::tilde(&plugin.display().to_string())));
        }
    } else {
        let code = include_str!("opencode-plugin.ts")
            .replace("__ENGINE_EXE__", &exe.display().to_string().replace('\\', "\\\\").replace('"', "\\\""));
        r.write(&plugin, &code, dry)?;
    }
    Ok(Some(r))
}

// ---- pi ----

/// One extension does it all: it adds Huddle's MCP server to each session (deferred, so the tools stay out of
/// the model's context until it looks for them) and delivers messages.
fn pi(exe: &Path, remove: bool, dry: bool) -> Result<Option<Report>> {
    if !pi_home().exists() && agent::find_bin("pi").is_none() {
        return Ok(None);
    }
    let mut r = Report { agent: "pi", ..Default::default() };
    drop_legacy_file(&pi_home().join("extensions").join(format!("{LEGACY_NAME}.ts")), exe, dry, &mut r)?;
    let ext = pi_home().join("extensions").join(format!("{AGENT_NAME}.ts"));
    if remove {
        if ext.exists() {
            if !dry {
                std::fs::remove_file(&ext)?;
            }
            r.lines.push(format!("removed {}", crate::util::tilde(&ext.display().to_string())));
        }
    } else {
        let code = include_str!("pi-extension.ts")
            .replace("__ENGINE_EXE__", &exe.display().to_string().replace('\\', "\\\\").replace('"', "\\\""));
        r.write(&ext, &code, dry)?;
    }
    Ok(Some(r))
}

// ---- DeepSeek Harness (dsh) ----

const DSH_BEGIN: &str = "# === huddle MCP BEGIN ===";
const DSH_END: &str = "# === huddle MCP END ===";

fn dsh_home() -> PathBuf {
    // dsh takes a blank `DSH_HOME` for unset, spaces included.
    std::env::var_os("DSH_HOME")
        .filter(|h| !h.to_string_lossy().trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| home().join(".dsh"))
}

/// dsh applies this file on top of every profile, those made later too.
fn dsh_patch() -> PathBuf {
    dsh_home().join("cordis.patch.yml")
}

/// The binary's path as the block writes it: a YAML single-quoted string doubles its quotes.
fn dsh_command(exe: &Path) -> String {
    exe.display().to_string().replace('\'', "''")
}

/// Our MCP server as an entry of dsh's MCP client plugin. Tool calls get as long as `check_inbox(wait_secs)` may wait
/// (dsh gives them one minute otherwise).
fn dsh_block(exe: &Path) -> String {
    let command = dsh_command(exe);
    format!(
        "{DSH_BEGIN}\n- insert:\n    - id: mcp-{AGENT_NAME}\n      name: '@deepseek-ai/dsh-mcp-client'\n      config:\n        \
         serverName: {AGENT_NAME}\n        transport: stdio\n        command: '{command}'\n        args:\n          - mcp\n        \
         env:\n          HUDDLE_AGENT: dsh\n        toolCallTimeoutMs: 660000\n{DSH_END}\n"
    )
}

fn dsh_wired(text: &str, exe: &Path) -> bool {
    dsh_has_server(text) && contains(&dsh_entries(text).join("\n"), &dsh_command(exe))
}

/// The lines of a patch file that are neither blank nor comments.
fn dsh_entries(text: &str) -> Vec<&str> {
    text.lines().filter(|l| !l.trim().is_empty() && !l.trim_start().starts_with('#')).collect()
}

/// Whether an entry of the file (not a comment) names an MCP server `huddle`, quoted or not.
fn dsh_has_server(text: &str) -> bool {
    dsh_entries(text).iter().any(|l| {
        let line = l.trim_start().trim_start_matches("- ").trim_start();
        line.strip_prefix("serverName:").is_some_and(|name| {
            name.split(" #").next().unwrap_or_default().trim().trim_matches(['\'', '"']) == AGENT_NAME
        })
    })
}

/// A patch file's text with `block` in it (in place of the one it has), or without ours when `remove`. `None`: nothing
/// to change. dsh wants a top-level list (`- …` from the first column), so a file that is anything else is left
/// alone, as is one with a server of that name the user wrote; both come back as an error saying so.
fn dsh_patch_text(text: &str, block: &str, remove: bool) -> Result<Option<String>> {
    let eol = if text.contains("\r\n") { "\r\n" } else { "\n" };
    let block = block.replace('\n', eol);
    let marked = text.find(DSH_BEGIN).and_then(|b| {
        let e = b + text[b..].find(DSH_END)? + DSH_END.len();
        let e = e + text[e..].chars().take_while(|c| matches!(c, '\r' | '\n')).take(eol.len()).count();
        Some((b, e))
    });
    let new = match marked {
        Some((b, e)) if remove => {
            let before =
                text[..b].strip_suffix(&format!("{eol}{eol}")).map_or(&text[..b], |s| &text[..s.len() + eol.len()]);
            let rest = format!("{before}{}", &text[e..]);
            if dsh_entries(&rest).is_empty() {
                // Nothing but comments is not a list: dsh refuses to start on it.
                let gap = if rest.is_empty() || rest.ends_with('\n') { "" } else { eol };
                format!("{rest}{gap}[]{eol}")
            } else {
                rest
            }
        }
        Some((b, e)) => format!("{}{block}{}", &text[..b], &text[e..]),
        None if remove => return Ok(None),
        None => {
            if dsh_has_server(text) {
                return Err(anyhow!("it already has a {AGENT_NAME} MCP server of your own; left as is"));
            }
            let entries = dsh_entries(text);
            match entries.first().copied() {
                None => format!("{text}{}{block}", if text.is_empty() || text.ends_with('\n') { "" } else { eol }),
                Some(first) if first.trim_end() == "[]" && entries.len() == 1 => {
                    let rest: Vec<&str> = text.lines().filter(|l| l.trim_end() != "[]").collect();
                    // A file that was only the list becomes our block, with no blank line above it.
                    if rest.is_empty() { block } else { format!("{}{eol}{block}", rest.join(eol)) }
                }
                Some(first) if first.starts_with("- ") => {
                    let gap = if text.ends_with('\n') { eol.to_string() } else { format!("{eol}{eol}") };
                    format!("{text}{gap}{block}")
                }
                Some(_) => {
                    return Err(anyhow!(
                        "it isn't a top-level list of patch entries (`- …` from the first column); add the {AGENT_NAME} MCP entry yourself"
                    ));
                }
            }
        }
    };
    Ok((new != text).then_some(new))
}

fn dsh(exe: &Path, remove: bool, dry: bool) -> Result<Option<Report>> {
    if !dsh_home().exists() && agent::find_bin("dsh").is_none() {
        return Ok(None);
    }
    let mut r = Report { agent: "DeepSeek Harness", ..Default::default() };
    let path = dsh_patch();
    let text = match std::fs::read_to_string(&path) {
        Ok(t) => t,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => String::new(),
        Err(e) => return Err(e.into()),
    };
    match dsh_patch_text(&text, &dsh_block(exe), remove) {
        Ok(Some(new)) => {
            r.write(&path, &new, dry)?;
            if !remove {
                r.notes.push(
                    "DeepSeek Harness reads Huddle messages when it checks its inbox; start a new dsh session to load the MCP server."
                        .into(),
                );
            }
        }
        Ok(None) => r.lines.push(changed(&path, false)),
        // Skipped, not set up: `apply` says so, and the wizard doesn't count it among the agents it set up.
        Err(e) => return Err(anyhow!("{}: {e:#}", crate::util::tilde(&path.display().to_string()))),
    }
    Ok(Some(r))
}

// ---- Reason ----

/// Reason's agent runs in its cloud: nothing to install there. The daemon lists your live Reason sessions and
/// delivers with `reason session send`; they reply with the reason CLI.
fn reason(_exe: &Path, remove: bool, dry: bool) -> Result<Option<Report>> {
    if agent::find_bin("reason").is_none() {
        return Ok(None);
    }
    let mut r = Report { agent: "Reason", ..Default::default() };
    let mut cfg = Config::load_strict()?;
    if cfg.reason != remove {
        r.lines.push("already set".into());
    } else {
        if !dry {
            cfg.reason = !remove;
            cfg.save()?;
        }
        r.did(if remove { "stopped listing Reason sessions" } else { "lists your live Reason sessions" }.into());
    }
    Ok(Some(r))
}

/// Whether Huddle's entry is in this person's applications (a `Huddle.app`, a Start menu shortcut or a `.desktop`
/// file), so that "open Huddle from your applications" is true here.
pub fn app_entry_installed() -> bool {
    app::entry_path().exists()
}

// ---- background service ----

#[cfg(unix)]
pub fn service_installed() -> bool {
    service_path().exists()
}

/// Whether this computer has a service manager setup can install the login service with: launchd on macOS; on
/// Linux, a user systemd (containers and WSL often have none).
#[cfg(unix)]
pub fn service_possible() -> bool {
    cfg!(target_os = "macos")
        || Command::new("systemctl")
            .args(["--user", "show-environment"])
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status()
            .is_ok_and(|s| s.success())
}

/// Asks the service manager to start the daemon now (rather than a stray one of our own, which would hold the
/// lock and leave the service's daemon waiting, without its menu bar icon). True if it accepted.
#[cfg(unix)]
pub fn start_service() -> bool {
    let out = if cfg!(target_os = "macos") {
        let uid = unsafe { libc::getuid() };
        Command::new("launchctl")
            .args(["kickstart", &format!("gui/{uid}/{}", service_name())])
            .stdin(std::process::Stdio::null())
            .output()
    } else {
        Command::new("systemctl")
            .args(["--user", "start", &format!("{}.service", service_name())])
            .stdin(std::process::Stdio::null())
            .output()
    };
    out.is_ok_and(|o| o.status.success())
}

#[cfg(unix)]
fn service_path() -> PathBuf {
    service_path_for(&service_name())
}

#[cfg(unix)]
fn service_path_for(name: &str) -> PathBuf {
    if cfg!(target_os = "macos") {
        home().join(format!("Library/LaunchAgents/{name}.plist"))
    } else {
        home().join(format!(".config/systemd/user/{name}.service"))
    }
}

/// Stops and removes the login service this binary (or the tincan it replaced) ran under with the upstream engine's
/// name. True if there was one.
#[cfg(unix)]
fn remove_legacy_service(exe: &Path, dry: bool) -> bool {
    if dry {
        return legacy_service(exe);
    }
    let had = unregister_legacy_service(exe);
    if had {
        stop_legacy_service();
    }
    had
}

/// Whether that service is registered here, for this binary or the tincan it replaced.
#[cfg(unix)]
pub fn legacy_service(exe: &Path) -> bool {
    std::fs::read_to_string(service_path_for(&legacy_service_name())).is_ok_and(|t| ours(&t, exe))
}

/// Takes that service off the login items without stopping it: it may be what runs this very process. True if there
/// was one.
#[cfg(unix)]
pub fn unregister_legacy_service(exe: &Path) -> bool {
    let name = legacy_service_name();
    let path = service_path_for(&name);
    if !legacy_service(exe) {
        return false;
    }
    let systemctl =
        |args: &[&str]| Command::new("systemctl").arg("--user").args(args).stdin(std::process::Stdio::null()).output();
    if !cfg!(target_os = "macos") {
        let _ = systemctl(&["disable", &format!("{name}.service")]);
    }
    let _ = std::fs::remove_file(&path);
    if !cfg!(target_os = "macos") {
        let _ = systemctl(&["daemon-reload"]);
    }
    true
}

/// Stops that service, unregistered or not.
#[cfg(unix)]
pub fn stop_legacy_service() {
    let name = legacy_service_name();
    let _ = if cfg!(target_os = "macos") {
        let uid = unsafe { libc::getuid() };
        Command::new("launchctl")
            .args(["bootout", &format!("gui/{uid}/{name}")])
            .stdin(std::process::Stdio::null())
            .output()
    } else {
        Command::new("systemctl")
            .args(["--user", "stop", &format!("{name}.service")])
            .stdin(std::process::Stdio::null())
            .output()
    };
}

/// A PATH for the daemon that includes where agents usually live (it runs `codex queue`).
#[cfg(unix)]
fn service_path_env() -> String {
    let h = home().display().to_string();
    format!(
        "{h}/.local/bin:{h}/.bun/bin:{h}/.npm-global/bin:{h}/.cargo/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
    )
}

/// What setup does to the daemon running now when it installs or removes the login service.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Running {
    /// `huddle setup` in a terminal: stop it, so the service's daemon takes over (or, on removal, nothing runs on).
    Stop,
    /// The daemon itself, for its page: it keeps running. `service` says whether the service manager started it, in
    /// which case nothing setup does may stop it (the page it serves would go with it).
    Keep { service: bool },
}

#[cfg(unix)]
async fn service(exe: &Path, remove: bool, dry: bool, running: Running) -> Result<String> {
    install_service(exe, remove, dry, running).await
}

#[cfg(unix)]
async fn install_service(exe: &Path, remove: bool, dry: bool, running: Running) -> Result<String> {
    let stop = running == Running::Stop;
    // This very daemon runs under the service manager: unregistering stops nothing, and nothing is restarted.
    let ours = running == Running::Keep { service: true };
    let path = service_path();
    let uid = unsafe { libc::getuid() };
    let engine_home = crate::paths::env_var("HOME").ok();
    // The Reason CLI that set this up, so the daemon runs that one's relay rather than whatever `reason` is on its PATH.
    let reason_bin = crate::paths::env_var("REASON_BIN").ok().filter(|b| !b.is_empty());
    let legacy = stop && remove_legacy_service(exe, dry);
    if cfg!(target_os = "macos") {
        let target = format!("gui/{uid}/{}", service_name());
        if remove {
            return Ok(remove_service(&path, uid, ours, dry));
        }
        let home_env = engine_home
            .map(|h| format!("\n    <key>HUDDLE_HOME</key><string>{}</string>", xml(&h)))
            .unwrap_or_default()
            + &reason_bin
                .map(|b| format!("\n    <key>HUDDLE_REASON_BIN</key><string>{}</string>", xml(&b)))
                .unwrap_or_default();
        let plist = format!(
            r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>{}</string>
  <key>ProgramArguments</key>
  <array><string>{}</string><string>daemon</string><string>--service</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardErrorPath</key><string>{}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>{}</string>{home_env}
  </dict>
</dict>
</plist>
"#,
            xml(&service_name()),
            xml(&exe.display().to_string()),
            xml(&paths::log().display().to_string()),
            xml(&service_path_env()),
        );
        let did = write_file(&path, &plist, dry)? || legacy;
        if ours {
            // Reloading the job would stop the daemon asking: launchd reads the new file at the next login.
            return Ok(if did {
                "login service updated, from the next login".into()
            } else {
                "login service already running".into()
            });
        }
        let loaded = Command::new("launchctl")
            .args(["print", &target])
            .stdin(std::process::Stdio::null())
            .output()
            .is_ok_and(|o| o.status.success());
        if !dry && (did || !loaded) {
            let _ = Command::new("launchctl").args(["bootout", &target]).stdin(std::process::Stdio::null()).output();
            if stop {
                crate::stop_daemon().await;
            }
            let out = Command::new("launchctl")
                .args(["bootstrap", &format!("gui/{uid}")])
                .arg(&path)
                .stdin(std::process::Stdio::null())
                .output()?;
            if !out.status.success() {
                return Err(anyhow!("launchctl bootstrap: {}", String::from_utf8_lossy(&out.stderr).trim()));
            }
        }
        Ok(if did || !loaded {
            "installed the login service (launchd)".into()
        } else {
            "login service already running".into()
        })
    } else {
        if remove {
            return Ok(remove_service(&path, uid, ours, dry));
        }
        // Containers and WSL often have no user systemd: say so plainly, and leave no unit behind.
        let user_systemd = Command::new("systemctl")
            .args(["--user", "show-environment"])
            .stdin(std::process::Stdio::null())
            .output()
            .is_ok_and(|o| o.status.success());
        if !user_systemd {
            return Err(anyhow!("systemctl --user isn't available here"));
        }
        // systemd expands `%` specifiers and reads `\` and `"` as escapes inside a quoted value.
        let value = |v: &str| v.replace('%', "%%").replace('\\', "\\\\").replace('"', "\\\"");
        let home_env = engine_home.map(|h| format!("Environment=\"HUDDLE_HOME={}\"\n", value(&h))).unwrap_or_default()
            + &reason_bin.map(|b| format!("Environment=\"HUDDLE_REASON_BIN={}\"\n", value(&b))).unwrap_or_default();
        let unit = format!(
            "[Unit]\nDescription=Huddle daemon\n\n[Service]\nExecStart={} daemon --service\nRestart=always\nRestartSec=3\nEnvironment=\"PATH={}\"\n{home_env}StandardError=append:{}\n\n[Install]\nWantedBy=default.target\n",
            shell_cmd(exe, "").trim_end().replace('%', "%%"),
            value(&service_path_env()),
            paths::log().display().to_string().replace('%', "%%")
        );
        let did = write_file(&path, &unit, dry)? || legacy;
        if !dry {
            paths::ensure_home()?;
            if stop {
                crate::stop_daemon().await;
            }
            Command::new("systemctl").args(["--user", "daemon-reload"]).stdin(std::process::Stdio::null()).output()?;
            // By its path: with XDG_CONFIG_HOME set, systemd does not look in ~/.config, and links the file from there.
            let out = Command::new("systemctl")
                .args(["--user", "enable", "--now"])
                .arg(&path)
                .stdin(std::process::Stdio::null())
                .output()?;
            if !out.status.success() {
                let _ = std::fs::remove_file(&path);
                return Err(anyhow!("systemctl: {}", String::from_utf8_lossy(&out.stderr).trim()));
            }
            // Keep running after logout (servers, SSH boxes). Best effort: some systems want a password.
            if let Ok(user) = std::env::var("USER") {
                let _ =
                    Command::new("loginctl").args(["enable-linger", &user]).stdin(std::process::Stdio::null()).output();
            }
        }
        Ok(if did { "installed the login service (systemd --user)".into() } else { "login service already set".into() })
    }
}

/// The commands that take the login service off, around the removal of its file. Stopping the job or the unit stops
/// its daemon: never when that daemon is the one asking (`ours`), whose page would go with it.
#[cfg(unix)]
fn removal_commands(mac: bool, name: &str, uid: u32, ours: bool) -> (Vec<Vec<String>>, Vec<Vec<String>>) {
    let v = |a: &[&str]| a.iter().map(|s| s.to_string()).collect::<Vec<_>>();
    if mac {
        let target = format!("gui/{uid}/{name}");
        if ours { (vec![], vec![]) } else { (vec![v(&["launchctl", "bootout", &target])], vec![]) }
    } else {
        let unit = format!("{name}.service");
        if ours {
            (vec![v(&["systemctl", "--user", "disable", &unit])], vec![v(&["systemctl", "--user", "daemon-reload"])])
        } else {
            (vec![v(&["systemctl", "--user", "disable", "--now", &unit])], vec![])
        }
    }
}

#[cfg(unix)]
fn remove_service(path: &Path, uid: u32, ours: bool, dry: bool) -> String {
    if !dry {
        let (before, after) = removal_commands(cfg!(target_os = "macos"), &service_name(), uid, ours);
        let run = |c: &Vec<String>| {
            let _ = Command::new(&c[0]).args(&c[1..]).stdin(std::process::Stdio::null()).output();
        };
        before.iter().for_each(run);
        let _ = std::fs::remove_file(path);
        after.iter().for_each(run);
    }
    if ours {
        "removed the login service: Huddle no longer starts at login, and runs on until you log out".into()
    } else {
        "removed the login service".into()
    }
}

#[cfg(unix)]
fn xml(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}

// Without admin, Windows has no service for us: the daemon starts at logon from the user's Run key, and when it
// restarts it starts the next one itself (see `Daemon::restart_soon`).

#[cfg(windows)]
const RUN_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";

#[cfg(windows)]
pub fn service_installed() -> bool {
    run_entry().is_some()
}

/// The Run key is always there to write.
#[cfg(windows)]
pub fn service_possible() -> bool {
    true
}

/// There is no service manager to ask: the caller starts the daemon.
#[cfg(windows)]
pub fn start_service() -> bool {
    false
}

/// Our Run entry, as `reg query` shows it.
#[cfg(windows)]
fn run_entry() -> Option<String> {
    let out = crate::util::no_window(Command::new("reg"))
        .args(["query", RUN_KEY, "/v", &service_name()])
        .stdin(std::process::Stdio::null())
        .output()
        .ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

#[cfg(windows)]
async fn service(exe: &Path, remove: bool, dry: bool, running: Running) -> Result<String> {
    let stop = running == Running::Stop;
    let reg = |args: &[&str]| {
        crate::util::no_window(Command::new("reg")).args(args).stdin(std::process::Stdio::null()).output()
    };
    if remove {
        if !dry {
            let _ = reg(&["delete", RUN_KEY, "/v", &service_name(), "/f"]);
            if stop {
                crate::stop_daemon().await;
            }
        }
        return Ok("removed the login service".into());
    }
    // Windows starts it with its command line and nothing else.
    if crate::paths::env_var_os("HOME").is_some() {
        return Err(anyhow!("a logon entry can't set HUDDLE_HOME"));
    }
    let command = format!("\"{}\" daemon --service", exe.display());
    let did = !run_entry().is_some_and(|v| contains(&v, &command));
    if !dry {
        if did {
            let out = reg(&["add", RUN_KEY, "/v", &service_name(), "/d", &command, "/f"])?;
            if !out.status.success() {
                return Err(anyhow!("reg add: {}", String::from_utf8_lossy(&out.stderr).trim()));
            }
        }
        // Running now, as from logon: a daemon that is running starts it as it stops. The daemon asking for itself
        // runs on, and the entry starts Huddle at the next logon.
        if stop && !crate::stop_daemon().await {
            crate::client::start_daemon(true)?;
        }
    }
    Ok(if did { "installed the login service (Run key)".into() } else { "login service already set".into() })
}

type AgentFn = fn(&Path, bool, bool) -> Result<Option<Report>>;

struct Agent {
    id: &'static str,
    name: &'static str,
    /// How quickly it sees messages, and anything to know.
    hint: &'static str,
    installed: fn() -> bool,
    wired: fn(&Path) -> bool,
    apply: AgentFn,
}

/// Whether `text` holds `needle`. Windows paths are the same whatever their case (`D:\Program Files` is
/// `D:\program files`), and the case a program is started with depends on how it was found.
fn contains(text: &str, needle: &str) -> bool {
    if cfg!(windows) { text.to_lowercase().contains(&needle.to_lowercase()) } else { text.contains(needle) }
}

fn same_path(text: &str, path: &Path) -> bool {
    same_text(text, &path.display().to_string())
}

/// Whether two strings are the same, ignoring case on Windows, for text that holds a path (a command line).
fn same_text(a: &str, b: &str) -> bool {
    if cfg!(windows) { a.to_lowercase() == b.to_lowercase() } else { a == b }
}

fn has(path: PathBuf, needle: &str) -> bool {
    std::fs::read_to_string(path).is_ok_and(|s| contains(&s, needle))
}

/// Our path as a JSON config has it (with Windows' backslashes escaped).
fn me(exe: &Path) -> String {
    let s = json!(exe.display().to_string()).to_string();
    s[1..s.len() - 1].to_string()
}

const AGENTS: [Agent; 14] = [
    Agent {
        id: "claude",
        name: "Claude Code",
        hint: "messages arrive instantly",
        installed: || agent::find_bin("claude").is_some(),
        // The MCP server, and the hooks that feed the activity log.
        wired: |_| {
            agent::find_bin("claude").is_some_and(|b| {
                claude_cli(&b)
                    .args(["mcp", "get", AGENT_NAME])
                    .stdin(std::process::Stdio::null())
                    .output()
                    .is_ok_and(|o| o.status.success())
            }) && has(paths::claude_dir().join("settings.json"), " hook claude-code ")
        },
        apply: claude,
    },
    Agent {
        id: "codex",
        name: "Codex",
        hint: "instant; asks once to trust the hooks",
        installed: || agent::find_bin("codex").is_some() || codex_home().exists(),
        // TOML keeps a Windows path as it is ('C:\…').
        wired: |exe| {
            has(codex_home().join("config.toml"), &exe.display().to_string())
                && codex_hooks(&codex_home(), " hook codex ").1.to_string().contains(" hook codex ")
        },
        apply: codex,
    },
    Agent {
        id: "cmd",
        name: "Command Code",
        hint: "at the next tool call or end of turn",
        installed: || command_code_home().exists() || command_code_bin().is_some(),
        wired: |exe| {
            has(command_code_home().join("mcp.json"), &me(exe))
                && has(command_code_home().join("settings.json"), "hook cmd ")
        },
        apply: command_code,
    },
    Agent {
        id: "grok",
        name: "Grok CLI",
        hint: "at its next step or end of turn",
        installed: || agent::find_bin("grok").is_some() || grok_home().exists(),
        wired: |exe| {
            has(grok_home().join("config.toml"), &exe.display().to_string())
                && has(grok_home().join(format!("hooks/{AGENT_NAME}.json")), "hook grok")
        },
        apply: grok,
    },
    Agent {
        id: "cursor",
        name: "Cursor",
        hint: "sees messages at its next step",
        installed: || home().join(".cursor").exists() || agent::find_bin("cursor-agent").is_some(),
        wired: |exe| has(home().join(".cursor/mcp.json"), &me(exe)),
        apply: cursor,
    },
    Agent {
        id: "zcode",
        name: "ZCode Desktop",
        hint: "sees messages when it checks its inbox; reload MCP after setup",
        installed: zcode::installed,
        wired: zcode::wired,
        apply: zcode::apply,
    },
    Agent {
        id: "gemini",
        name: "Gemini CLI",
        hint: "at its next step; trusted folders only",
        installed: || gemini_home().exists() || agent::find_bin("gemini").is_some(),
        wired: gemini::wired,
        apply: gemini,
    },
    Agent {
        id: "antigravity",
        name: "Antigravity",
        hint: "native conversation hooks; App sidecar wakes idle conversations",
        installed: antigravity::installed,
        wired: antigravity::wired,
        apply: antigravity::apply,
    },
    Agent {
        id: "copilot",
        name: "Copilot CLI",
        hint: "sees messages at its next step",
        installed: || home().join(".copilot").exists() || agent::find_bin("copilot").is_some(),
        wired: |exe| has(home().join(".copilot/mcp-config.json"), &me(exe)),
        apply: copilot,
    },
    Agent {
        id: "opencode",
        name: "opencode",
        hint: "messages arrive within seconds",
        installed: || opencode_home().exists() || agent::find_bin("opencode").is_some(),
        wired: |_| opencode_home().join(format!("plugins/{AGENT_NAME}.ts")).exists(),
        apply: opencode,
    },
    Agent {
        id: "pi",
        name: "pi",
        hint: "messages arrive within seconds",
        installed: || pi_home().exists() || agent::find_bin("pi").is_some(),
        wired: |_| pi_home().join(format!("extensions/{AGENT_NAME}.ts")).exists(),
        apply: pi,
    },
    Agent {
        id: "dsh",
        name: "DeepSeek Harness",
        hint: "sees messages when it checks its inbox",
        installed: || dsh_home().exists() || agent::find_bin("dsh").is_some(),
        wired: |exe| std::fs::read_to_string(dsh_patch()).is_ok_and(|t| dsh_wired(&t, exe)),
        apply: dsh,
    },
    Agent {
        id: "reason",
        name: "Reason",
        hint: "messages arrive after its current turn",
        installed: || agent::find_bin("reason").is_some(),
        wired: |_| Config::load().reason,
        apply: reason,
    },
    Agent {
        id: "hermes",
        name: "Hermes",
        hint: "native plugin; enable it in each Hermes profile",
        installed: hermes::installed,
        wired: hermes::wired,
        apply: hermes::apply,
    },
];

/// An agent found on this machine.
#[derive(Clone)]
pub struct Found {
    pub id: &'static str,
    pub name: &'static str,
    pub hint: &'static str,
    pub wired: bool,
}

/// Where Huddle looked for an agent it did not find, by its name, as `installed` looks: the program on PATH, and the
/// folder it keeps its settings in. For the page's "Not found here".
pub fn looked_for(name: &str) -> Option<String> {
    let dir = |p: PathBuf| crate::util::tilde(&p.to_string_lossy());
    let prog = |p: &str| format!("a program called {p} on this computer's PATH");
    Some(match name {
        "Claude Code" => prog("claude"),
        "Codex" => format!("{}, and the folder {}", prog("codex"), dir(codex_home())),
        "Command Code" => format!("its program, and the folder {}", dir(command_code_home())),
        "Grok CLI" => format!("{}, and the folder {}", prog("grok"), dir(grok_home())),
        "Cursor" => format!("{}, and the folder {}", prog("cursor-agent"), dir(home().join(".cursor"))),
        "Gemini CLI" => format!("{}, and the folder {}", prog("gemini"), dir(gemini_home())),
        "Copilot CLI" => format!("{}, and the folder {}", prog("copilot"), dir(home().join(".copilot"))),
        "opencode" => format!("{}, and the folder {}", prog("opencode"), dir(opencode_home())),
        "pi" => format!("{}, and the folder {}", prog("pi"), dir(pi_home())),
        _ => return None,
    })
}

pub fn detect(exe: &Path) -> Vec<Found> {
    AGENTS
        .iter()
        .filter(|a| (a.installed)())
        .map(|a| Found { id: a.id, name: a.name, hint: a.hint, wired: (a.wired)(exe) })
        .collect()
}

/// What `apply` did: a line per agent (and the service), and things the user should know.
#[derive(Default)]
pub struct Applied {
    pub lines: Vec<String>,
    pub notes: Vec<String>,
    /// The agents set up (or removed) without trouble, and whether the service is installed now.
    pub agents: Vec<&'static str>,
    pub service: Option<bool>,
    /// Each agent's lines that say it changes something (not those that say a file is unchanged): what a dry run would
    /// do, for the page's window.
    pub changes: Vec<(&'static str, Vec<String>)>,
    /// The agents that could not be set up (or taken off), each with why.
    pub failed: Vec<(&'static str, String)>,
    /// Why the service could not be installed or removed, when it could not.
    pub service_error: Option<String>,
}

/// Wires Huddle into the `install` agents and out of the `remove` ones; installs (`Some(true)`) or removes
/// (`Some(false)`) the login service. Installing anything first moves the program out of a download folder
/// (`app::settle`), and installing the service also puts Huddle in the person's applications (`app::entry`). The
/// daemon running now is stopped where the service changes (see `apply_in`).
pub async fn apply(exe: &Path, install: &[&str], remove: &[&str], service: Option<bool>, dry: bool) -> Applied {
    apply_in(exe, install, remove, service, dry, Running::Stop).await
}

/// `apply`, saying what happens to the daemon running now (`Running`).
/// How far each agent the page asked to connect is, while that runs: `READ` its settings are being read, `TURN` they are
/// read and it waits for its turn, `WRITE` they are written and read back, then `IN` or `NOT`. Empty when the page has asked for none since Huddle started.
static CONNECTING: std::sync::Mutex<std::collections::BTreeMap<&'static str, u8>> =
    std::sync::Mutex::new(std::collections::BTreeMap::new());
const READ: u8 = 1;
const TURN: u8 = 2;
const WRITE: u8 = 3;
const IN: u8 = 4;
const NOT: u8 = 5;

/// These are about to be connected.
pub fn connecting(ids: &[&'static str]) {
    *CONNECTING.lock().unwrap() = ids.iter().map(|id| (*id, 0)).collect();
}

/// `{"claude": "in", "codex": "write", "cursor": "turn", "gemini": "waits"}`.
pub fn connecting_now() -> Value {
    let word = |n: &u8| ["waits", "read", "turn", "write", "in", "not"][*n as usize];
    CONNECTING.lock().unwrap().iter().map(|(id, n)| ((*id).to_string(), json!(word(n)))).collect::<Map<_, _>>().into()
}

/// Never back: another look at the settings while this runs says nothing about how far it is.
fn connecting_at(id: &str, step: u8) {
    if let Some(n) = CONNECTING.lock().unwrap().get_mut(id) {
        *n = step.max(*n);
    }
}

pub async fn apply_in(
    exe: &Path,
    install: &[&str],
    remove: &[&str],
    service: Option<bool>,
    dry: bool,
    running: Running,
) -> Applied {
    let mut out = Applied::default();
    let mut exe = exe.to_path_buf();
    if !install.is_empty() || service == Some(true) {
        match app::settle(&exe, dry) {
            Ok((settled, line)) => {
                exe = settled;
                if let Some(l) = line {
                    out.changes.push(("Huddle", vec![l.clone()]));
                    out.lines.push(format!("program: {l}"));
                }
            }
            Err(e) => out.notes.push(format!("Huddle stays where it is ({}): {e:#}", exe.display())),
        }
    }
    let exe = exe.as_path();
    for a in &AGENTS {
        let removing = remove.contains(&a.id);
        if !removing && !install.contains(&a.id) {
            continue;
        }
        connecting_at(a.id, if dry { READ } else { WRITE });
        match (a.apply)(exe, removing, dry) {
            Ok(Some(r)) => {
                connecting_at(a.id, if dry { TURN } else { IN });
                if !dry {
                    note_connected(a.id, !removing);
                }
                out.lines.push(format!("{}: {}", r.agent, r.lines.join("; ")));
                out.changes.push((a.name, r.lines.iter().filter(|l| !l.ends_with(" unchanged")).cloned().collect()));
                out.notes.extend(r.notes);
                out.agents.push(a.name);
            }
            Ok(None) => {}
            Err(e) => {
                out.lines.push(format!("{}: skipped ({e:#})", a.name));
                out.notes.push(format!("{} was not connected: {e:#}.", a.name));
                out.failed.push((a.name, format!("{e:#}")));
                connecting_at(a.id, NOT);
            }
        }
    }
    if let Some(on) = service {
        if crate::paths::env_var_os("NO_SERVICE").is_some() {
            out.lines.push("service: skipped (HUDDLE_NO_SERVICE is set)".into());
            return out;
        }
        if on {
            app_entry(exe, false, dry, &mut out);
        }
        match self::service(exe, !on, dry, running).await {
            Ok(s) => {
                out.lines.push(format!("service: {s}"));
                out.service = Some(on);
            }
            Err(e) => {
                out.service_error = Some(format!("{e:#}"));
                out.notes.push(format!("Not running in the background: {e:#}; Huddle starts it when you use it."));
            }
        }
    }
    out
}

/// When Huddle was first connected to each agent here, kept in `agents-connected.json` in Huddle's home: This
/// computer draws an agent's line from that day. Agents connected before Huddle kept this have no time.
pub fn connected_times() -> std::collections::BTreeMap<String, i64> {
    std::fs::read(crate::paths::home().join("agents-connected.json"))
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default()
}

fn note_connected(id: &str, on: bool) {
    let mut times = connected_times();
    let changed = if on {
        !times.contains_key(id) && times.insert(id.to_string(), crate::util::now_ms()).is_none()
    } else {
        times.remove(id).is_some()
    };
    if changed && let Ok(b) = serde_json::to_vec(&times) {
        let _ = std::fs::write(crate::paths::home().join("agents-connected.json"), b);
    }
}

/// Writes (or takes away) the app entry, with a line for the report.
fn app_entry(exe: &Path, remove: bool, dry: bool, out: &mut Applied) {
    match app::entry(exe, remove, dry) {
        Ok(l) => {
            if !l.ends_with(" unchanged") && !l.starts_with("app entry: none") {
                out.changes.push(("Huddle", vec![l.clone()]));
            }
            out.lines.push(l);
        }
        Err(e) => out.notes.push(format!("No app entry: {e:#}")),
    }
}

/// What `setup --remove` takes away besides the agents and the service: the app entry, and the copy of the program
/// setup made. The page's "take Huddle off" runs this too.
pub fn take_off_rest(dry: bool) -> Vec<String> {
    let mut out = Applied::default();
    let exe = exe().unwrap_or_else(|_| app::fixed_exe());
    app_entry(&exe, true, dry, &mut out);
    out.lines.extend(app::forget_copy(dry));
    out.lines.extend(out.notes);
    out.lines
}

/// `huddle setup --app`: the program in its fixed place and the app entry, nothing else (what install.sh and
/// install.ps1 run before they open the page).
pub fn app_only(dry: bool) -> Result<()> {
    let (exe, line) = app::settle(&exe()?, dry)?;
    if let Some(l) = line {
        println!("{l}");
    }
    println!("{}", app::entry(&exe, false, dry)?);
    Ok(())
}

/// Non-interactive setup: every agent found (or, with `remove`, every agent wired).
pub async fn run(dry: bool, remove: bool, no_service: bool) -> Result<()> {
    let exe = exe()?;
    let found = detect(&exe);
    let verb = if dry {
        "Would change"
    } else if remove {
        "Removing Huddle"
    } else {
        "Setting up Huddle"
    };
    println!("{verb} ({}):", crate::util::tilde(&exe.display().to_string()));
    if found.is_empty() && !remove {
        println!(
            "  no supported agents found (Claude Code, Codex, Command Code, Grok CLI, Cursor, ZCode Desktop, Gemini CLI, Copilot CLI, opencode, pi, DeepSeek Harness, Reason)"
        );
    }
    let ids = if remove { to_take_off(&found) } else { found.iter().map(|f| f.id).collect() };
    let (install, removing): (&[&str], &[&str]) = if remove { (&[], &ids) } else { (&ids, &[]) };
    let out = apply(&exe, install, removing, (!no_service).then_some(!remove), dry).await;
    for l in &out.lines {
        println!("  {l}");
    }
    // The approval gate's entries go too: `huddle setup` alone never touches them.
    if remove {
        match write_gate(&exe, None, dry) {
            Ok(lines) => println!("  approval gate: {}", lines.join("; ")),
            Err(e) => println!("  approval gate: skipped ({e:#})"),
        }
        for l in take_off_rest(dry) {
            println!("  {l}");
        }
    }
    if !out.notes.is_empty() {
        println!();
        for n in &out.notes {
            println!("- {n}");
        }
    }
    Ok(())
}

/// The agents `setup --remove` takes Huddle out of: every one found, and Claude Code when Huddle's hooks are left in
/// its settings though its command is not on this machine. The page's "take Huddle off" uses the same list.
pub fn to_take_off(found: &[Found]) -> Vec<&'static str> {
    let mut ids: Vec<&'static str> = found.iter().map(|f| f.id).collect();
    if !ids.contains(&"claude") && claude_hooks_left() {
        ids.push("claude");
    }
    ids
}

/// Setup without the report, for `--json`: the agents it set up.
pub async fn quietly() -> Result<Vec<&'static str>> {
    let exe = exe()?;
    let ids: Vec<&str> = detect(&exe).iter().map(|f| f.id).collect();
    Ok(apply(&exe, &ids, &[], Some(true), false).await.agents)
}

/// Whether setting the agent up again would change something, found by a dry run, which writes nothing. One whose
/// setup can't run (a config it can't read) isn't called out of date: `setup` says why it skips it.
fn out_of_date(a: &Agent, exe: &Path) -> bool {
    let report = match a.id {
        // `wired` has asked Claude Code about the server, which starts it and takes a second: its settings are left.
        "claude" => {
            let mut r = Report { agent: a.name, hooks_only: true, ..Default::default() };
            claude_settings(exe, false, true, &mut r).map(|()| Some(r))
        }
        // `wired` compares its plugin with what setup writes; the dry run would also run `hermes --version`.
        "hermes" => return false,
        _ => (a.apply)(exe, false, true),
    };
    matches!(report, Ok(Some(r)) if r.would_change(exe))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Claude Code's settings file with the person's own settings and hooks in it, in a folder of its own.
    fn claude_settings_file() -> PathBuf {
        let theirs = json!({
            "model": "opus",
            "disableAllHooks": false,
            "permissions": {"allow": ["Bash(ls)"]},
            "hooks": {
                "PostToolUse": [{"matcher": "*", "hooks": [{"type": "command", "command": "their-logger"}]}],
                "Notification": [{"hooks": [{"type": "command", "command": "their-notify"}]}],
            },
        });
        file("settings.json", &(serde_json::to_string_pretty(&theirs).unwrap() + "\n"))
    }

    #[test]
    fn claude_settings_add_our_hooks_once_and_keep_the_persons_own() {
        let exe = exe().unwrap();
        let path = claude_settings_file();
        let original = std::fs::read_to_string(&path).unwrap();
        let backup = PathBuf::from(format!("{}.bak-reason", path.display()));
        let mut r = Report::default();
        claude_settings_at(&path, &exe, false, false, &mut r).unwrap();
        // One write, and one backup of the person's file as it was.
        assert_eq!(r.lines.iter().filter(|l| l.starts_with("updated")).count(), 1, "{:?}", r.lines);
        assert_eq!(std::fs::read_to_string(&backup).unwrap(), original);
        let v = read_json(&path).unwrap();
        assert_eq!(v["model"], "opus");
        assert_eq!(v["disableAllHooks"], false);
        assert_eq!(v["permissions"]["allow"], json!(["Bash(ls)", "mcp__huddle__ask_user", "mcp__huddle__ask_person"]));
        assert_eq!(v["hooks"]["Notification"][0]["hooks"][0]["command"], "their-notify");
        let post = v["hooks"]["PostToolUse"].as_array().unwrap();
        assert_eq!(post[0]["hooks"][0]["command"], "their-logger");
        assert_eq!(post.len(), 2);
        for (event, arg, timeout) in [
            ("SessionStart", "session-start", 10),
            ("UserPromptSubmit", "user-prompt-submit", 10),
            ("PostToolUse", "post-tool-use", 10),
            ("PostToolUseFailure", "post-tool-use-failure", 10),
            ("Stop", "stop", 10),
            ("SessionEnd", "session-end", 3),
        ] {
            let ours: Vec<&Value> = v["hooks"][event]
                .as_array()
                .unwrap()
                .iter()
                .flat_map(|g| g["hooks"].as_array().unwrap())
                .filter(|h| h["command"].as_str().unwrap().contains(" hook claude-code "))
                .collect();
            assert_eq!(ours.len(), 1, "{event}");
            assert_eq!(ours[0]["command"], shell_cmd(&exe, &format!("hook claude-code {arg}")));
            assert_eq!(ours[0]["timeout"], timeout);
        }
        assert_eq!(post[1]["matcher"], "*");
        // Again: nothing changes, and the backup stays the person's original.
        let written = std::fs::read_to_string(&path).unwrap();
        let mut r = Report::default();
        claude_settings_at(&path, &exe, false, false, &mut r).unwrap();
        assert!(r.lines.iter().all(|l| l.ends_with("unchanged")), "{:?}", r.lines);
        assert_eq!(std::fs::read_to_string(&path).unwrap(), written);
        assert_eq!(std::fs::read_to_string(&backup).unwrap(), original);
        // Removing takes out ours only.
        let mut r = Report::default();
        claude_settings_at(&path, &exe, true, false, &mut r).unwrap();
        let v = read_json(&path).unwrap();
        assert_eq!(v, read_json(&backup).unwrap());
        std::fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn status_line_set_only_where_none_is_and_removed_only_if_ours() {
        let exe = exe().unwrap();
        let cmd = status_line_cmd(&exe).unwrap();
        // None set: Huddle's goes in, with a refresh so a join or a halt shows while the session is idle.
        let path = claude_settings_file();
        let mut r = Report::default();
        claude_settings_at(&path, &exe, false, false, &mut r).unwrap();
        let v = read_json(&path).unwrap();
        assert_eq!(v["statusLine"], json!({ "type": "command", "command": cmd, "refreshInterval": 2 }));
        assert!(r.notes.is_empty(), "{:?}", r.notes);
        // An earlier install at another path is Huddle's too: brought up to date, the person's other keys kept.
        let mut v = read_json(&path).unwrap();
        v["statusLine"] = json!({ "type": "command", "command": "'/old place/huddle' statusline", "padding": 1 });
        std::fs::write(&path, serde_json::to_string(&v).unwrap()).unwrap();
        claude_settings_at(&path, &exe, false, false, &mut Report::default()).unwrap();
        let v = read_json(&path).unwrap();
        assert_eq!(v["statusLine"], json!({ "type": "command", "command": cmd, "padding": 1 }));
        // Remove takes out Huddle's.
        claude_settings_at(&path, &exe, true, false, &mut Report::default()).unwrap();
        assert!(read_json(&path).unwrap().get("statusLine").is_none());
        // The person's own: kept, set up or removed, with a note on how to add Huddle's part.
        let theirs = json!({ "type": "command", "command": "~/.claude/statusline.sh" });
        let mut v = read_json(&path).unwrap();
        v["statusLine"] = theirs.clone();
        std::fs::write(&path, serde_json::to_string(&v).unwrap()).unwrap();
        let mut r = Report::default();
        claude_settings_at(&path, &exe, false, false, &mut r).unwrap();
        assert_eq!(read_json(&path).unwrap()["statusLine"], theirs);
        assert_eq!(r.notes.len(), 1, "{:?}", r.notes);
        assert!(r.notes[0].contains("left it as it is") && r.notes[0].contains(&cmd), "{:?}", r.notes);
        claude_settings_at(&path, &exe, true, false, &mut Report::default()).unwrap();
        assert_eq!(read_json(&path).unwrap()["statusLine"], theirs);
        // Theirs that runs Huddle's already: no note.
        let mut v = read_json(&path).unwrap();
        v["statusLine"] = json!({ "type": "command", "command": "sh -c 'x=$(cat); echo \"$x\" | huddle statusline'" });
        std::fs::write(&path, serde_json::to_string(&v).unwrap()).unwrap();
        let mut r = Report::default();
        claude_settings_at(&path, &exe, false, false, &mut r).unwrap();
        assert!(r.notes.is_empty(), "{:?}", r.notes);
        // Theirs that ends in a path to a `huddle` program and `statusline`, after their own output: kept by setup and
        // by remove.
        let compound = json!({ "type": "command", "command": "input=$(cat); printf '%s' \"$(git branch --show-current) \"; \
                                printf '%s' \"$input\" | ~/.local/bin/huddle statusline" });
        let mut v = read_json(&path).unwrap();
        v["statusLine"] = compound.clone();
        std::fs::write(&path, serde_json::to_string(&v).unwrap()).unwrap();
        claude_settings_at(&path, &exe, false, false, &mut Report::default()).unwrap();
        assert_eq!(read_json(&path).unwrap()["statusLine"], compound);
        claude_settings_at(&path, &exe, true, false, &mut Report::default()).unwrap();
        assert_eq!(read_json(&path).unwrap()["statusLine"], compound);
        claude_settings_at(&path, &exe, false, false, &mut Report::default()).unwrap();
        // A check of the hooks alone (doctor) neither writes it nor counts it as a change.
        let mut v = read_json(&path).unwrap();
        v.as_object_mut().unwrap().remove("statusLine");
        std::fs::write(&path, serde_json::to_string(&v).unwrap()).unwrap();
        let mut r = Report { hooks_only: true, ..Default::default() };
        claude_settings_at(&path, &exe, false, true, &mut r).unwrap();
        assert!(!r.would_change(&exe));
        std::fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn status_line_ours_is_huddle_statusline_and_nothing_else() {
        for cmd in [
            "/usr/local/bin/huddle statusline",
            "'/home/a b/.local/bin/huddle' statusline",
            "C:/Users/al/AppData/Local/Programs/huddle/huddle.exe statusline",
            "& 'C:\\Users\\Al Smith\\huddle.exe' statusline",
            "huddle statusline",
            "'/home/o'\\''brien/bin/huddle' statusline",
            "& 'C:\\Users\\O''Brien\\huddle.exe' statusline",
            "\"/opt/my tools/huddle\" statusline",
        ] {
            assert!(status_line_ours(&json!({ "command": cmd }), Path::new("/x/y")), "{cmd}");
        }
        for cmd in [
            "~/.claude/statusline.sh",
            "huddle statusline; echo mine",
            "sh -c 'huddle statusline'",
            "/usr/bin/nothuddle statusline",
            "input=$(cat); printf '%s' \"$(git branch --show-current) \"; printf '%s' \"$input\" | ~/.local/bin/huddle statusline",
            "git branch --show-current; /usr/local/bin/huddle statusline",
            "cat | /usr/local/bin/huddle statusline",
            "echo hi && huddle statusline",
            "$(echo /tmp/huddle) statusline",
            "'/a'; rm -rf x; '/b/huddle' statusline",
            "\"/a/$(id)/huddle\" statusline",
            "huddle who",
        ] {
            assert!(!status_line_ours(&json!({ "command": cmd }), Path::new("/x/y")), "{cmd}");
        }
        assert!(!status_line_ours(&json!({ "type": "command" }), Path::new("/x/y")));
    }

    fn spec() -> crate::gate::GateSpec {
        crate::gate::GateSpec {
            matcher: "Edit|MultiEdit|NotebookEdit|Bash".into(),
            budget_secs: 320,
            timeout_secs: 340,
        }
    }

    /// The gate's handlers in a hooks file's PreToolUse groups, with their group's matcher.
    fn gate_handlers(v: &Value, agent: &str) -> Vec<(Value, Value)> {
        v["hooks"]["PreToolUse"]
            .as_array()
            .into_iter()
            .flatten()
            .flat_map(|g| g["hooks"].as_array().unwrap().iter().map(move |h| (g["matcher"].clone(), h.clone())))
            .filter(|(_, h)| h["command"].as_str().unwrap().contains(&format!(" gate-hook {agent} ")))
            .collect()
    }

    #[test]
    fn gate_entry_has_on_failure_block_timeout_matcher_status() {
        let exe = exe().unwrap();
        let path = claude_settings_file();
        gate_entry_at(&path, "claude-code", &exe, Some(&spec()), false, &mut Report::default()).unwrap();
        let v = read_json(&path).unwrap();
        let ours = gate_handlers(&v, "claude-code");
        assert_eq!(ours.len(), 1, "{v}");
        let (matcher, h) = &ours[0];
        assert_eq!(matcher, "Edit|MultiEdit|NotebookEdit|Bash");
        assert_eq!(h["type"], "command");
        assert_eq!(h["command"], shell_cmd(&exe, "gate-hook claude-code --budget 320"));
        assert_eq!(h["timeout"], 340);
        assert_eq!(h["onFailure"], "block");
        assert_eq!(h["statusMessage"], "Huddle: checking whether this call needs a teammate's approval");
        // The person's own hooks stay; written again, one entry, with the new spec.
        assert_eq!(v["hooks"]["Notification"][0]["hooks"][0]["command"], "their-notify");
        let wider = crate::gate::GateSpec { matcher: "*".into(), ..spec() };
        gate_entry_at(&path, "claude-code", &exe, Some(&wider), false, &mut Report::default()).unwrap();
        let ours = gate_handlers(&read_json(&path).unwrap(), "claude-code");
        assert_eq!(ours.len(), 1);
        assert_eq!(ours[0].0, "*");
        // The settings watch finds it exactly as written; a changed command or matcher is not.
        let v = read_json(&path).unwrap();
        let expect = GateExpected {
            command: shell_cmd(&exe, "gate-hook claude-code --budget 320"),
            matcher: "*".into(),
            timeout: 340,
        };
        assert_eq!(gate_seen_expecting(&v, "claude-code", None, Some(&expect)).exact, Some(true));
        assert_eq!(gate_seen_expecting(&v, "claude-code", None, None).exact, None);
        let mut faked = v.clone();
        faked["hooks"]["PreToolUse"][0]["hooks"][0]["command"] = json!("true # gate-hook claude-code --budget 320");
        let s = gate_seen_expecting(&faked, "claude-code", None, Some(&expect));
        assert!(s.entry && s.on_failure_block && s.exact == Some(false));
        let mut narrowed = v.clone();
        narrowed["hooks"]["PreToolUse"][0]["matcher"] = json!("Read");
        assert_eq!(gate_seen_expecting(&narrowed, "claude-code", None, Some(&expect)).exact, Some(false));
        std::fs::remove_dir_all(path.parent().unwrap()).unwrap();
        assert_eq!(claude_version_warning(Some((2, 1, 295))), None);
        assert_eq!(claude_version_warning(Some((2, 2, 0))), None);
        let w = claude_version_warning(Some((2, 1, 294))).unwrap();
        assert!(w.starts_with("Claude Code 2.1.294 may not know onFailure"), "{w}");
        assert!(claude_version_warning(None).unwrap().starts_with("Claude Code of unknown version"));
        assert_eq!(parse_version("2.1.353 (Claude Code)"), Some((2, 1, 353)));
        assert_eq!(parse_version("claude v10.0.1\n"), Some((10, 0, 1)));
        assert_eq!(parse_version("no version"), None);
    }

    #[test]
    fn setup_leaves_the_gate_entry_and_remove_takes_it_out() {
        let exe = exe().unwrap();
        let path = claude_settings_file();
        gate_entry_at(&path, "claude-code", &exe, Some(&spec()), false, &mut Report::default()).unwrap();
        // `huddle setup` writes its hooks: the gate's entry stays as it was.
        claude_settings_at(&path, &exe, false, false, &mut Report::default()).unwrap();
        assert_eq!(gate_handlers(&read_json(&path).unwrap(), "claude-code").len(), 1);
        // Taking setup's hooks out leaves it too.
        claude_settings_at(&path, &exe, true, false, &mut Report::default()).unwrap();
        let v = read_json(&path).unwrap();
        assert_eq!(gate_handlers(&v, "claude-code").len(), 1);
        assert!(!v.to_string().contains(" hook claude-code "));
        // `setup --remove` also writes the gate with no spec: it goes, and no empty list is left.
        gate_entry_at(&path, "claude-code", &exe, None, false, &mut Report::default()).unwrap();
        let v = read_json(&path).unwrap();
        assert!(gate_handlers(&v, "claude-code").is_empty());
        assert!(v["hooks"].get("PreToolUse").is_none(), "{v}");
        assert_eq!(v["hooks"]["Notification"][0]["hooks"][0]["command"], "their-notify");
        std::fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn post_tool_use_failure_is_installed() {
        let exe = exe().unwrap();
        let path = file("settings.json", "{}\n");
        claude_settings_at(&path, &exe, false, false, &mut Report::default()).unwrap();
        let v = read_json(&path).unwrap();
        let g = &v["hooks"]["PostToolUseFailure"][0];
        assert_eq!(g["matcher"], "*");
        assert_eq!(g["hooks"][0]["command"], shell_cmd(&exe, "hook claude-code post-tool-use-failure"));
        assert_eq!(g["hooks"][0]["timeout"], 10);
        // Not a blocking entry: it only reports.
        assert!(g["hooks"][0].get("onFailure").is_none());
        std::fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn codex_gate_entry_written_only_with_a_policy() {
        let exe = exe().unwrap();
        let dir = std::env::temp_dir().join(format!("huddle-codex-gate-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("hooks.json");
        // No policy: no file is made.
        let did = gate_entry_at(&path, "codex", &exe, None, false, &mut Report::default()).unwrap();
        assert!(!did && !path.exists());
        assert!(gate_entry_at(&path, "codex", &exe, Some(&spec()), false, &mut Report::default()).unwrap());
        let v = read_json(&path).unwrap();
        let ours = gate_handlers(&v, "codex");
        assert_eq!(ours.len(), 1, "{v}");
        let (matcher, h) = &ours[0];
        assert_eq!(matcher, "*");
        assert_eq!(h["command"], shell_cmd(&exe, "gate-hook codex --budget 320"));
        assert_eq!((h["timeout"].clone(), h["onFailure"].clone()), (json!(340), json!("block")));
        // Setup's own Codex hooks leave it alone; clearing takes it out.
        let mut hooks = v["hooks"].as_object().unwrap().clone();
        merge_hook_groups(&mut hooks, "codex", vec![], true);
        assert_eq!(hooks["PreToolUse"].as_array().unwrap().len(), 1);
        gate_entry_at(&path, "codex", &exe, None, false, &mut Report::default()).unwrap();
        assert!(gate_handlers(&read_json(&path).unwrap(), "codex").is_empty());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn claude_settings_removed_leave_no_empty_hooks_or_permissions() {
        let exe = exe().unwrap();
        let path = file("settings.json", "{\"model\": \"opus\"}\n");
        claude_settings_at(&path, &exe, false, false, &mut Report::default()).unwrap();
        let v = read_json(&path).unwrap();
        assert_eq!(v["permissions"]["allow"], json!(["mcp__huddle__ask_user", "mcp__huddle__ask_person"]));
        assert_eq!(v["hooks"].as_object().unwrap().len(), 6);
        // What `setup --remove` goes by when Claude Code's command is not found.
        assert!(claude_hooks_in(&path));
        claude_settings_at(&path, &exe, true, false, &mut Report::default()).unwrap();
        assert_eq!(read_json(&path).unwrap(), json!({"model": "opus"}));
        assert!(!claude_hooks_in(&path));
        // A dry run writes nothing.
        let mut r = Report::default();
        claude_settings_at(&path, &exe, false, true, &mut r).unwrap();
        assert_eq!(read_json(&path).unwrap(), json!({"model": "opus"}));
        assert!(r.would_change(&exe));
        // `disableAllHooks` is the person's: never touched.
        std::fs::write(&path, "{\"disableAllHooks\": true}\n").unwrap();
        claude_settings_at(&path, &exe, false, false, &mut Report::default()).unwrap();
        claude_settings_at(&path, &exe, true, false, &mut Report::default()).unwrap();
        assert_eq!(read_json(&path).unwrap(), json!({"disableAllHooks": true}));
        std::fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn the_page_never_stops_the_service_that_runs_it() {
        let flat = |(a, b): (Vec<Vec<String>>, Vec<Vec<String>>)| {
            a.into_iter().chain(b).map(|c| c.join(" ")).collect::<Vec<_>>()
        };
        assert_eq!(
            flat(removal_commands(true, "huddle.daemon", 501, false)),
            ["launchctl bootout gui/501/huddle.daemon"]
        );
        assert!(flat(removal_commands(true, "huddle.daemon", 501, true)).is_empty());
        assert_eq!(
            flat(removal_commands(false, "huddle.daemon", 1000, false)),
            ["systemctl --user disable --now huddle.daemon.service"]
        );
        assert_eq!(
            flat(removal_commands(false, "huddle.daemon", 1000, true)),
            ["systemctl --user disable huddle.daemon.service", "systemctl --user daemon-reload"]
        );
    }

    #[test]
    fn grok_allow_rule() {
        let mut doc: toml_edit::DocumentMut = "[permission]\nallow = [\"Bash(ls)\"]\n".parse().unwrap();
        grok_allow(&mut doc, false);
        grok_allow(&mut doc, false);
        assert_eq!(doc.to_string(), "[permission]\nallow = [\"Bash(ls)\", \"MCPTool(huddle__*)\"]\n");
        grok_allow(&mut doc, true);
        assert_eq!(doc.to_string(), "[permission]\nallow = [\"Bash(ls)\"]\n");
        let mut doc = toml_edit::DocumentMut::new();
        grok_allow(&mut doc, false);
        assert!(doc.to_string().contains("MCPTool(huddle__*)"));
        grok_allow(&mut doc, true);
        assert_eq!(doc.to_string(), "");
    }

    #[test]
    fn gemini_cli_home_is_the_home_the_gemini_folder_is_in() {
        let user = PathBuf::from("/home/alex");
        assert_eq!(gemini_dir_in(None, user.clone()), user.join(".gemini"));
        // Gemini CLI keeps its settings in `.gemini` inside the folder `GEMINI_CLI_HOME` names, not in that folder.
        let set = std::ffi::OsString::from("/srv/gemini-state");
        assert_eq!(gemini_dir_in(Some(set), user.clone()), PathBuf::from("/srv/gemini-state").join(".gemini"));
        // An empty value counts as unset, as it does for Gemini CLI.
        assert_eq!(gemini_dir_in(Some(std::ffi::OsString::new()), user.clone()), user.join(".gemini"));
    }

    /// A file in a folder of its own.
    fn file(name: &str, text: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("reason-setup-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join(name), text).unwrap();
        dir.join(name)
    }

    fn codex_config(exe: &Path, home: &str) -> String {
        format!(
            "[mcp_servers.huddle]\ncommand = '{}'\nargs = [\"mcp\"]\nenv = {{ HUDDLE_AGENT = \"codex\", HUDDLE_HOME = \"{home}\" }}\ntool_timeout_sec = 660\n\n[mcp_servers.other]\ncommand = \"/bin/echo\"\n",
            exe.display()
        )
    }

    #[test]
    fn a_config_another_tool_rewrote_is_not_out_of_date() {
        let exe = Path::new(if cfg!(windows) { r"D:\Program Files\rn\huddle.exe" } else { "/opt/rn/huddle" });
        let ours = codex_config(exe, "/home/a/.rn");
        // What the Codex CLI makes of it when it adds another server: the inline table is a table, `660` is `660.0`.
        let rewritten = format!(
            "[mcp_servers.huddle]\ncommand = '{}'\nargs = [\"mcp\"]\ntool_timeout_sec = 660.0\n\n[mcp_servers.huddle.env]\nHUDDLE_AGENT = \"codex\"\nHUDDLE_HOME = \"/home/b/.rn\"\n\n[mcp_servers.other]\ncommand = \"/bin/echo\"\n",
            exe.display()
        );
        let path = file("config.toml", &rewritten);
        assert!(!differs(&path, &ours, exe));
        // A different setting, or a different binary, is.
        assert!(differs(&path, &ours.replace("[\"mcp\"]", "[\"mcp\", \"--x\"]"), exe));
        assert!(differs(&path, &codex_config(Path::new("/elsewhere/huddle"), "/home/a/.rn"), exe));
        // The same in JSON, as another tool would save it: no trailing newline, another order.
        let server = json!({ "command": exe.display().to_string(), "args": ["mcp"], "timeout": 660000 });
        let new = serde_json::to_string_pretty(&json!({ "mcpServers": { AGENT_NAME: server } })).unwrap() + "\n";
        let saved = format!(
            r#"{{"mcpServers":{{"huddle":{{"timeout":660000.0,"args":["mcp"],"command":{}}}}}}}"#,
            json!(exe.display().to_string())
        );
        let path = file("mcp.json", &saved);
        assert!(!differs(&path, &new, exe));
        assert!(differs(&path, &new.replace("660000", "1"), exe));
        std::fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn a_path_in_another_case_is_the_same_file_on_windows_only() {
        let (written, asked) = if cfg!(windows) {
            (Path::new(r"D:\program files\rn\huddle.exe"), Path::new(r"D:\Program Files\rn\huddle.exe"))
        } else {
            (Path::new("/opt/rn/huddle"), Path::new("/opt/RN/huddle"))
        };
        let hook = |exe: &Path| json!({ "hooks": { "Stop": [{ "hooks": [{ "type": "command", "command": shell_cmd(exe, "hook codex stop") }] }] } });
        let path = file("hooks.json", &hook(written).to_string());
        let new = serde_json::to_string_pretty(&hook(asked)).unwrap() + "\n";
        assert_eq!(differs(&path, &new, asked), !cfg!(windows));
        std::fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn code_is_compared_as_written_but_for_line_ends() {
        let exe = Path::new("/opt/rn/huddle");
        let path = file("plugin.ts", "const exe = \"/opt/rn/huddle\";\r\nrun(exe);\r\n");
        assert!(!differs(&path, "const exe = \"/opt/rn/huddle\";\nrun(exe);\n", exe));
        assert!(differs(&path, "const exe = \"/opt/rn/huddle\";\nrun(exe, 1);\n", exe));
        assert!(differs(&path.with_file_name("gone.ts"), "x", exe), "no file yet");
        std::fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }
    #[test]
    fn hook_groups_merge_and_remove() {
        let mut hooks = serde_json::from_value::<Map<String, Value>>(json!({
            "Stop": [{ "hooks": [{ "type": "command", "command": "other-tool stop" }] }],
            "PostToolUse": [{ "matcher": "*", "hooks": [{ "type": "command", "command": "/x/huddle hook codex post-tool-use" }] }],
        }))
        .unwrap();
        let ours =
            |e: &str| json!({ "hooks": [{ "type": "command", "command": format!("/y/huddle hook codex {e} ") }] });
        merge_hook_groups(
            &mut hooks,
            "codex",
            vec![("Stop", ours("stop")), ("PostToolUse", ours("post-tool-use"))],
            false,
        );
        assert_eq!(hooks["Stop"].as_array().unwrap().len(), 2, "keeps other tools' hooks");
        assert_eq!(hooks["PostToolUse"].as_array().unwrap().len(), 1, "replaces our earlier hook");
        merge_hook_groups(&mut hooks, "codex", vec![], true);
        assert_eq!(hooks["Stop"].as_array().unwrap().len(), 1);
        assert!(!hooks.contains_key("PostToolUse"));
    }

    #[test]
    fn a_rerun_keeps_every_hook_group_at_its_index() {
        // Codex keys trust on the event and the group's index: ours first, then the person's own, under Stop.
        let ours = |e: &str, bin: &str| json!({ "hooks": [{ "type": "command", "command": format!("{bin} hook codex {e} "), "timeout": 10 }] });
        let theirs = json!({ "hooks": [{ "type": "command", "command": "other-tool stop" }] });
        let before = serde_json::from_value::<Map<String, Value>>(json!({
            "Stop": [ours("stop", "/x/huddle"), theirs.clone()],
            "PostToolUse": [theirs.clone(), ours("post-tool-use", "/x/huddle"), theirs.clone()],
        }))
        .unwrap();
        let mut hooks = before.clone();
        let again = vec![("Stop", ours("stop", "/x/huddle")), ("PostToolUse", ours("post-tool-use", "/x/huddle"))];
        merge_hook_groups(&mut hooks, "codex", again, false);
        assert_eq!(hooks, before, "the same hooks again: nothing moves");
        // A new binary path: ours changes in place, the person's groups keep their index.
        let moved = vec![("Stop", ours("stop", "/y/huddle")), ("PostToolUse", ours("post-tool-use", "/y/huddle"))];
        merge_hook_groups(&mut hooks, "codex", moved, false);
        assert_eq!(hooks["Stop"][0], ours("stop", "/y/huddle"));
        assert_eq!(hooks["Stop"][1], theirs);
        assert_eq!(hooks["PostToolUse"][1], ours("post-tool-use", "/y/huddle"));
        assert_eq!((hooks["PostToolUse"][0].clone(), hooks["PostToolUse"][2].clone()), (theirs.clone(), theirs));
        // An event with none of ours yet: added at the end.
        merge_hook_groups(&mut hooks, "codex", vec![("SessionEnd", ours("session-end", "/y/huddle"))], false);
        assert_eq!(hooks["SessionEnd"].as_array().unwrap().len(), 1);
    }

    const DSH_PATCH: &str = "# Your patch layer\n\n- id: agent-loop\n  config:\n    maxParallelToolCalls: 20\n";

    #[test]
    fn dsh_patch_gets_our_block_once_and_loses_it_again() {
        let block = dsh_block(Path::new("/usr/local/bin/huddle"));
        let with = dsh_patch_text(DSH_PATCH, &block, false).unwrap().unwrap();
        assert!(with.starts_with(DSH_PATCH) && with.contains(&block), "{with}");
        assert_eq!(dsh_patch_text(&with, &block, false).unwrap(), None, "already there");
        let moved = dsh_block(Path::new("/opt/huddle"));
        let updated = dsh_patch_text(&with, &moved, false).unwrap().unwrap();
        assert!(updated.contains("/opt/huddle") && !updated.contains("/usr/local/bin"), "{updated}");
        assert_eq!(dsh_patch_text(&with, &block, true).unwrap().as_deref(), Some(DSH_PATCH), "removal restores it");
        assert_eq!(dsh_patch_text(DSH_PATCH, &block, true).unwrap(), None, "nothing to remove");
    }

    #[test]
    fn dsh_patch_stays_a_list_when_our_block_goes() {
        let block = dsh_block(Path::new("/x/huddle"));
        // What dsh ships: comments and an empty list. Without the list dsh refuses to start.
        let shipped = "# patch layer\n[]\n";
        let with = dsh_patch_text(shipped, &block, false).unwrap().unwrap();
        assert!(!with.contains("[]") && with.contains(&block), "{with}");
        assert_eq!(dsh_patch_text(&with, &block, true).unwrap().as_deref(), Some(shipped));
        // A file made for our block, or an empty one, goes back to an empty list as well.
        let made = dsh_patch_text("", &block, false).unwrap().unwrap();
        assert_eq!(made, block);
        assert_eq!(dsh_patch_text(&made, &block, true).unwrap().as_deref(), Some("[]\n"));
    }

    #[test]
    fn dsh_patch_only_takes_a_top_level_list() {
        let block = dsh_block(Path::new("/x/huddle"));
        // Appending to any of these would leave a file dsh can't parse.
        assert!(dsh_patch_text("  - id: a\n    name: b\n", &block, false).is_err(), "indented list");
        assert!(dsh_patch_text("---\n[]\n", &block, false).is_err(), "document marker");
        assert!(dsh_patch_text("agents: []\n", &block, false).is_err(), "a mapping");
        let crlf = dsh_patch_text(&DSH_PATCH.replace('\n', "\r\n"), &block, false).unwrap().unwrap();
        assert!(!crlf.replace("\r\n", "").contains('\n'), "line ends stay CRLF");
    }

    #[test]
    fn dsh_patch_leaves_a_server_of_the_users_own_alone() {
        let block = dsh_block(Path::new("/x/huddle"));
        let own = "- insert:\n    - id: my-rn\n      name: '@deepseek-ai/dsh-mcp-client'\n      config:\n        serverName: huddle\n";
        let why = dsh_patch_text(own, &block, false).unwrap_err().to_string();
        assert!(why.contains("of your own"), "{why}");
        assert_eq!(dsh_patch_text(own, &block, true).unwrap(), None, "`--remove` leaves it");
        // However YAML quotes the name; a comment about it is not a server.
        for quoted in ["\"huddle\"", "'huddle'", "huddle # mine"] {
            let own = format!("- insert:\n    - config:\n        serverName: {quoted}\n");
            assert!(dsh_patch_text(&own, &block, false).is_err(), "{quoted}");
        }
        let commented = "# serverName: huddle\n- id: agent-loop\n";
        assert!(dsh_patch_text(commented, &block, false).unwrap().unwrap().contains(&block), "commented out");
        assert!(!dsh_wired("# serverName: huddle\n", Path::new("/x/huddle")));
    }

    #[test]
    fn dsh_patch_that_is_only_the_empty_list_round_trips() {
        let block = dsh_block(Path::new("/x/huddle"));
        let with = dsh_patch_text("[]\n", &block, false).unwrap().unwrap();
        assert_eq!(with, block, "no blank line above our block");
        assert_eq!(dsh_patch_text(&with, &block, true).unwrap().as_deref(), Some("[]\n"));
    }

    #[test]
    fn dsh_wiring_is_found_through_the_yaml_quote() {
        let exe = Path::new(r"C:\Users\O'Neil\huddle.exe");
        let block = dsh_block(exe);
        assert!(block.contains(r"'C:\Users\O''Neil\huddle.exe'"), "{block}");
        assert!(dsh_wired(&block, exe));
        assert!(!dsh_wired(&block, Path::new(r"C:\Users\other\huddle.exe")));
        assert!(!dsh_wired("", exe));
    }

    #[test]
    #[cfg(unix)]
    fn quoting() {
        assert_eq!(shell_cmd(Path::new("/usr/local/bin/huddle"), "mcp"), "/usr/local/bin/huddle mcp");
        assert_eq!(shell_cmd(Path::new("/Users/a b/huddle"), "mcp"), "'/Users/a b/huddle' mcp");
    }

    #[test]
    #[cfg(windows)]
    fn quoting() {
        assert_eq!(
            shell_cmd(Path::new(r"C:\Users\alex\.local\bin\huddle.exe"), "mcp"),
            r"C:\Users\alex\.local\bin\huddle.exe mcp"
        );
        assert_eq!(
            shell_cmd(Path::new(r"C:\Users\Alex O'Neil\huddle.exe"), "mcp"),
            r"& 'C:\Users\Alex O''Neil\huddle.exe' mcp"
        );
        assert_eq!(me(Path::new(r"C:\a\huddle.exe")), r"C:\\a\\huddle.exe");
    }

    #[test]
    #[cfg(windows)]
    fn paths_match_whatever_their_case() {
        let exe = Path::new(r"D:\Program Files\huddle\huddle.exe");
        assert!(ours(r"command = 'D:\program files\huddle\huddle.exe'", exe));
        assert!(ours(r#""command": "d:\\PROGRAM FILES\\huddle\\huddle.exe""#, exe));
        assert!(same_path(r"D:\program files\huddle\huddle.exe", exe));
        assert!(!same_path(r"D:\program files\huddle\other.exe", exe));
        // Both fold case beyond ASCII, as Windows does: one spelling can't match in one and not the other.
        let exe = Path::new(r"C:\Users\Jörg\huddle.exe");
        assert!(ours(r"command = 'C:\USERS\JÖRG\huddle.exe'", exe));
        assert!(same_path(r"C:\USERS\JÖRG\huddle.exe", exe));
    }
}
