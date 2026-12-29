//! What `huddle doctor` says of each agent: its program and version, whether Huddle's hooks and MCP entry are in
//! place and the same as `setup` would write today, and (Codex) whether its hooks look trusted. Reads files and runs
//! each agent's `--version` with a throwaway home; writes nothing of the person's.

use super::*;
use crate::doctor::Check;

/// The programs each agent is run as, for its version.
fn programs(id: &str) -> &'static [&'static str] {
    match id {
        "claude" => &["claude"],
        "codex" => &["codex"],
        "cmd" => {
            if cfg!(windows) {
                &["cmdc", "command-code"]
            } else {
                &["cmd", "command-code"]
            }
        }
        "grok" => &["grok"],
        "cursor" => &["cursor-agent"],
        "gemini" => &["gemini"],
        "antigravity" => &["agy", "antigravity"],
        "copilot" => &["copilot"],
        "opencode" => &["opencode"],
        "pi" => &["pi"],
        "dsh" => &["dsh"],
        "reason" => &["reason"],
        "hermes" => &["hermes"],
        _ => &[],
    }
}

/// Whether the agent is on this machine, by its program or its settings folder. For Hermes without asking it anything
/// (`installed` may run `hermes --version` with the real home).
fn present(a: &Agent) -> bool {
    if a.id == "hermes" { hermes::present() } else { (a.installed)() }
}

/// One agent's checks, under its name.
#[derive(Clone)]
pub struct AgentChecks {
    /// As `setup` names it (`claude`, `codex`).
    pub id: &'static str,
    pub name: &'static str,
    pub checks: Vec<Check>,
}

/// Every agent found here, with its checks; and the names of those not found. `versions` runs each program's
/// `--version` (with a throwaway home: see `version_of`).
pub fn agent_checks(exe: &Path, versions: bool) -> (Vec<AgentChecks>, Vec<&'static str>) {
    agent_checks_told(exe, versions, &|_| {})
}

/// The names of the agents found on this computer, in the order `agent_checks` checks them.
pub fn agents_present() -> Vec<&'static str> {
    AGENTS.iter().filter(|a| present(a)).map(|a| a.name).collect()
}

/// `agent_checks`, saying the name of each agent found here before its checks run (for the page's "Now: ...").
pub fn agent_checks_told(
    exe: &Path,
    versions: bool,
    tell: &dyn Fn(&'static str),
) -> (Vec<AgentChecks>, Vec<&'static str>) {
    let mut found = Vec::new();
    let mut missing = Vec::new();
    for a in &AGENTS {
        if !present(a) {
            missing.push(a.name);
            continue;
        }
        tell(a.name);
        let mut checks = Vec::new();
        let program = programs(a.id).iter().find_map(|b| agent::find_bin(b));
        checks.push(match (&program, versions) {
            (None, _) => Check::info("program", "no program found on PATH (its settings folder is here)"),
            (Some(p), false) => Check::ok("program", &tilde(p)),
            (Some(p), true) => match version_of(p) {
                Ok(v) => Check::ok("program", &format!("{} ({v})", tilde(p))),
                Err(e) => Check::unknown(
                    "program",
                    &format!("{}; its version is unknown: {e}", tilde(p)),
                    "run it with --version yourself",
                ),
            },
        });
        checks.extend(match a.id {
            "claude" => claude_checks(exe),
            "codex" => codex_checks(a, exe),
            _ => other_checks(a, exe),
        });
        found.push(AgentChecks { id: a.id, name: a.name, checks });
    }
    (found, missing)
}

fn tilde(p: &Path) -> String {
    crate::util::tilde(&p.display().to_string())
}

/// `setup`'s line for the hooks of an agent that isn't wired, or is out of date.
pub(super) fn wiring(a: &Agent, exe: &Path) -> Check {
    if !(a.wired)(exe) {
        Check::problem("hooks and MCP entry", "not installed", &format!("run `{CLI} setup`"))
    } else if out_of_date(a, exe) {
        Check::problem(
            "hooks and MCP entry",
            "installed, but not what setup writes today",
            &format!("run `{CLI} setup` (`{CLI} setup --dry-run` shows what it would change)"),
        )
    } else {
        Check::ok("hooks and MCP entry", "installed and current")
    }
}

fn other_checks(a: &Agent, exe: &Path) -> Vec<Check> {
    let mut out = vec![wiring(a, exe)];
    // What is missing, when some of it is there: Gemini CLI's own switches can turn off what setup wrote.
    if a.id == "gemini"
        && out[0].state == crate::doctor::State::Problem
        && let Ok(v) = read_json(&gemini_home().join("settings.json"))
        && v.to_string().contains(" hook gemini ")
    {
        for gap in gemini::gaps(exe, &v) {
            out.push(Check::problem("settings", &gap, &format!("run `{CLI} setup`")));
        }
    }
    out
}

/// Claude Code, without running it for its MCP entry (`claude --version` runs, with a throwaway home: see `version_of`):
/// `claude mcp get` would start Huddle's MCP server, and with it the daemon. The MCP
/// entry is read from Claude Code's own file (`~/.claude.json`, or `.claude.json` in `CLAUDE_CONFIG_DIR`), the
/// `mcpServers` entry only.
fn claude_checks(exe: &Path) -> Vec<Check> {
    let mut out = Vec::new();
    let settings = paths::claude_dir().join("settings.json");
    let hooks = if !claude_hooks_in(&settings) {
        Check::problem("hooks", &format!("not in {}", tilde(&settings)), &format!("run `{CLI} setup`"))
    } else {
        let mut r = Report { agent: "Claude Code", hooks_only: true, ..Default::default() };
        match claude_settings(exe, false, true, &mut r) {
            Ok(()) if r.would_change(exe) => Check::problem(
                "hooks",
                "installed, but not what setup writes today",
                &format!("run `{CLI} setup` (`{CLI} setup --dry-run` shows what it would change)"),
            ),
            Ok(()) => Check::ok("hooks", "installed and current"),
            Err(e) => Check::unknown(
                "hooks",
                &format!("{} could not be read: {e:#}", tilde(&settings)),
                "check that the file is valid JSON",
            ),
        }
    };
    out.push(hooks);
    if claude_hooks_disabled() {
        out.push(Check::problem(
            "hooks switched on",
            "disableAllHooks is true in Claude Code's settings: no hook runs, so no activity and no approval gate",
            "remove disableAllHooks from Claude Code's settings",
        ));
    }
    out.push(claude_mcp(&claude_json(), exe));
    out.push(claude_status_line_check(&settings, exe));
    out
}

/// Claude Code's status line: Huddle's, the person's own, or none. Only a fact: it is a terminal-only extra.
fn claude_status_line_check(settings: &Path, exe: &Path) -> Check {
    let what = "status line";
    let entry = read_json(settings).ok().and_then(|v| v.get("statusLine").cloned());
    match entry {
        None => Check::info(what, &format!("not set (`{CLI} setup` sets Huddle's where none is set)")),
        Some(e) if status_line_ours(&e, exe) => {
            if e.get("command").and_then(serde_json::Value::as_str).map(str::trim) == status_line_cmd(exe).as_deref() {
                Check::info(what, "Huddle's (`huddle statusline`)")
            } else {
                Check::info(
                    what,
                    &format!("Huddle's, but for another huddle path (`{CLI} setup` brings it up to date)"),
                )
            }
        }
        Some(e) if e.to_string().contains("huddle") && e.to_string().contains(" statusline") => {
            Check::info(what, "your own, and it runs `huddle statusline`")
        }
        Some(_) => Check::info(what, "your own; Huddle's part is not in it (docs/manual.md, \"Status line\")"),
    }
}

/// Claude Code's own file, where `claude mcp add --scope user` puts servers.
fn claude_json() -> PathBuf {
    match std::env::var_os("CLAUDE_CONFIG_DIR") {
        Some(dir) => PathBuf::from(dir).join(".claude.json"),
        None => paths::user_home().join(".claude.json"),
    }
}

fn claude_mcp(file: &Path, exe: &Path) -> Check {
    let what = "MCP entry";
    let Ok(v) = read_json(file) else {
        return Check::unknown(what, &format!("{} could not be read", tilde(file)), "run `claude mcp get huddle`");
    };
    let Some(entry) = v.pointer(&format!("/mcpServers/{AGENT_NAME}")) else {
        return Check::problem(what, "no user-scope `huddle` server", &format!("run `{CLI} setup`"));
    };
    let command = entry.get("command").and_then(Value::as_str).unwrap_or_default();
    let args: Vec<&str> =
        entry.get("args").and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_str).collect();
    if same_path(command, exe) && args == ["mcp"] {
        Check::ok(what, "user-scope `huddle` server runs this huddle")
    } else {
        Check::problem(what, "user-scope `huddle` server runs another program", &format!("run `{CLI} setup`"))
    }
}

fn codex_checks(a: &Agent, exe: &Path) -> Vec<Check> {
    let mut out = vec![wiring(a, exe)];
    let hooks = codex_home().join("hooks.json");
    let config = codex_home().join("config.toml");
    if let (Ok(h), Ok(c)) = (read_json(&hooks), std::fs::read_to_string(&config)) {
        out.push(codex_trust(&hooks, &h, &c));
    }
    out
}

/// Whether Codex keeps a trust entry for each of Huddle's hooks where it is now. Codex writes
/// `[hooks.state."<hooks.json>:<event>:<group>:<handler>"] trusted_hash = "sha256:..."` when a person trusts a hook
/// (seen with Codex 0.179.0, events in snake case). The hash is Codex's own and is not worked out here, so a hook that
/// changed since it was trusted still counts as trusted here; Codex then asks again.
fn codex_trust(hooks_path: &Path, hooks: &Value, config: &str) -> Check {
    let what = "hooks trusted in Codex";
    let Ok(doc) = config.parse::<toml::Table>() else {
        return Check::unknown(what, "config.toml could not be read", "run `/hooks` in Codex");
    };
    let state = doc.get("hooks").and_then(|h| h.get("state")).and_then(|s| s.as_table());
    let file = hooks_path.display().to_string();
    let mut ours = 0;
    let mut untrusted = Vec::new();
    for (event, groups) in hooks.get("hooks").and_then(Value::as_object).into_iter().flatten() {
        for (g, group) in groups.as_array().into_iter().flatten().enumerate() {
            for (h, hook) in group.get("hooks").and_then(Value::as_array).into_iter().flatten().enumerate() {
                let command = hook.get("command").and_then(Value::as_str).unwrap_or_default();
                if !(command.contains(" hook codex ") || command.contains(" gate-hook codex ")) {
                    continue;
                }
                ours += 1;
                let key = format!("{file}:{}:{g}:{h}", snake(event));
                let trusted = state
                    .and_then(|s| s.get(&key))
                    .and_then(|e| e.get("trusted_hash"))
                    .and_then(|t| t.as_str())
                    .is_some_and(|t| !t.is_empty());
                if !trusted {
                    untrusted.push(event.clone());
                }
            }
        }
    }
    if ours == 0 {
        return Check::info(what, "no Huddle hook in hooks.json");
    }
    if untrusted.is_empty() {
        Check::ok(
            what,
            &format!(
                "a trust entry for each of Huddle's {ours} hooks (Codex asks again for one that changed since; that is \
                 not checked here)"
            ),
        )
    } else {
        Check::problem(
            what,
            &format!("no trust entry for {}: Codex skips those hooks", untrusted.join(", ")),
            "start Codex and choose \"Trust all and continue\" (or review them in /hooks)",
        )
    }
}

/// `SessionStart` as Codex's trust keys spell it: `session_start`.
fn snake(event: &str) -> String {
    let mut out = String::new();
    for (i, c) in event.chars().enumerate() {
        if c.is_ascii_uppercase() {
            if i > 0 {
                out.push('_');
            }
            out.push(c.to_ascii_lowercase());
        } else {
            out.push(c);
        }
    }
    out
}

/// The first line `program --version` prints, run with a throwaway home: `HOME` (and the profile folder on Windows),
/// `CODEX_HOME`, `CLAUDE_CONFIG_DIR`, `GEMINI_CLI_HOME`, `GROK_HOME` and the XDG folders all point at a new empty folder
/// that is deleted afterwards, so the program can't write into the person's own settings (any `codex` run, even
/// `--version`, rewrites `$CODEX_HOME/tmp`). The variables of an agent session this may run in are left out, so it
/// doesn't take itself for that session's child. At most 10 seconds.
pub fn version_of(program: &Path) -> Result<String, String> {
    let scratch = std::env::temp_dir().join(format!("huddle-doctor-{}-{}", std::process::id(), ulid::Ulid::generate()));
    std::fs::create_dir_all(&scratch).map_err(|e| format!("no scratch folder: {e}"))?;
    let out = version_in(program, &scratch);
    let _ = std::fs::remove_dir_all(&scratch);
    out
}

fn version_in(program: &Path, scratch: &Path) -> Result<String, String> {
    use std::io::Read;
    let mut cmd = agent::command_at(program);
    cmd.arg("--version")
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped());
    for (k, _) in std::env::vars_os() {
        let k = k.to_string_lossy();
        if k.starts_with("CLAUDE_CODE_") || k == "CLAUDECODE" || k.starts_with("HUDDLE_") {
            cmd.env_remove(k.as_ref());
        }
    }
    for k in [
        "HOME",
        "USERPROFILE",
        "CODEX_HOME",
        "CLAUDE_CONFIG_DIR",
        "GEMINI_CLI_HOME",
        "GROK_HOME",
        "XDG_CONFIG_HOME",
        "XDG_CACHE_HOME",
        "XDG_DATA_HOME",
        "XDG_STATE_HOME",
        "APPDATA",
        "LOCALAPPDATA",
    ] {
        cmd.env(k, scratch);
    }
    // In its own process group, so giving up on it ends what it started too.
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(&mut cmd, 0);
    let mut child = crate::util::no_window(cmd).spawn().map_err(|e| format!("could not run it: {e}"))?;
    let mut stdout = child.stdout.take();
    let mut stderr = child.stderr.take();
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let mut text = String::new();
        if let Some(s) = stdout.as_mut() {
            let _ = s.take(64 << 10).read_to_string(&mut text);
        }
        if text.trim().is_empty()
            && let Some(s) = stderr.as_mut()
        {
            let _ = s.take(64 << 10).read_to_string(&mut text);
        }
        let _ = tx.send(text);
    });
    let text = match rx.recv_timeout(std::time::Duration::from_secs(10)) {
        Ok(t) => t,
        Err(_) => {
            #[cfg(unix)]
            // SAFETY: signals the process group the child leads, which it was started in above.
            unsafe {
                libc::kill(-(child.id() as i32), libc::SIGKILL);
            }
            let _ = child.kill();
            let _ = child.wait();
            return Err("no answer within 10 s".into());
        }
    };
    let status = child.wait().map_err(|e| e.to_string())?;
    let line: String = text
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .unwrap_or_default()
        .chars()
        .filter(|c| !c.is_control())
        .take(80)
        .collect();
    match (line.is_empty(), status.success()) {
        (false, _) => Ok(line),
        (true, true) => Err("it printed nothing".into()),
        (true, false) => Err(format!("it exited with {status}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A file in a folder of its own.
    fn file(name: &str, text: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("huddle-checks-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join(name), text).unwrap();
        dir.join(name)
    }

    #[test]
    fn codex_trust_needs_an_entry_for_each_of_our_hooks_where_it_is() {
        let path = Path::new("/h/.codex/hooks.json");
        let hooks = json!({"hooks": {
            "SessionStart": [{"matcher": "*", "hooks": [{"type": "command", "command": "'/x/huddle' hook codex session-start"}]}],
            "Stop": [
                {"hooks": [{"type": "command", "command": "their-own"}]},
                {"hooks": [{"type": "command", "command": "'/x/huddle' hook codex stop"}]},
            ],
        }});
        let both = "[hooks.state.\"/h/.codex/hooks.json:session_start:0:0\"]\ntrusted_hash = \"sha256:aa\"\n\
                    [hooks.state.\"/h/.codex/hooks.json:stop:1:0\"]\ntrusted_hash = \"sha256:bb\"\n";
        let c = codex_trust(path, &hooks, both);
        assert_eq!(c.state, crate::doctor::State::Ok, "{c:?}");
        // Their own hook's entry doesn't count for ours, nor an entry at another position.
        let moved = "[hooks.state.\"/h/.codex/hooks.json:session_start:0:0\"]\ntrusted_hash = \"sha256:aa\"\n\
                     [hooks.state.\"/h/.codex/hooks.json:stop:0:0\"]\ntrusted_hash = \"sha256:bb\"\n";
        let c = codex_trust(path, &hooks, moved);
        assert_eq!(c.state, crate::doctor::State::Problem);
        assert!(c.detail.contains("Stop") && !c.detail.contains("SessionStart"), "{c:?}");
        let c = codex_trust(path, &hooks, "[features]\nhooks = true\n");
        assert_eq!(c.state, crate::doctor::State::Problem);
        assert_eq!(codex_trust(path, &json!({"hooks": {}}), "").state, crate::doctor::State::Info);
        assert_eq!(codex_trust(path, &hooks, "not = = toml").state, crate::doctor::State::Unknown);
    }

    #[test]
    fn trust_keys_spell_events_in_snake_case() {
        assert_eq!(snake("SessionStart"), "session_start");
        assert_eq!(snake("UserPromptSubmit"), "user_prompt_submit");
        assert_eq!(snake("Stop"), "stop");
        assert_eq!(snake("PreToolUse"), "pre_tool_use");
    }

    #[test]
    fn claude_mcp_entry_must_run_this_huddle_with_mcp() {
        let exe = Path::new(if cfg!(windows) { r"C:\h\huddle.exe" } else { "/opt/h/huddle" });
        let write = |v: Value| file(".claude.json", &v.to_string());
        let ours = write(
            json!({"mcpServers": {"huddle": {"type": "stdio", "command": exe.display().to_string(), "args": ["mcp"], "env": {}}}}),
        );
        assert_eq!(claude_mcp(&ours, exe).state, crate::doctor::State::Ok);
        let other = write(json!({"mcpServers": {"huddle": {"command": "/elsewhere/huddle", "args": ["mcp"]}}}));
        assert_eq!(claude_mcp(&other, exe).state, crate::doctor::State::Problem);
        let none = write(json!({"oauthAccount": {"emailAddress": "someone@example.com"}}));
        let c = claude_mcp(&none, exe);
        assert_eq!(c.state, crate::doctor::State::Problem);
        // Nothing else of the file is said.
        assert!(!format!("{c:?}").contains("example.com"));
        // No file at all: no server; one that isn't JSON: not known.
        assert_eq!(claude_mcp(Path::new("/nonexistent/.claude.json"), exe).state, crate::doctor::State::Problem);
        assert_eq!(claude_mcp(&file(".claude.json", "{not json"), exe).state, crate::doctor::State::Unknown);
    }

    #[cfg(unix)]
    #[test]
    fn a_version_probe_runs_with_a_throwaway_home_and_leaves_none_behind() {
        let dir = std::env::temp_dir().join(format!("huddle-vp-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(&dir).unwrap();
        let script = dir.join("fake-agent");
        // Writes where it would, as `codex --version` writes into `$CODEX_HOME/tmp`, and notes where that was.
        let seen = dir.join("seen");
        std::fs::write(
            &script,
            format!(
                "#!/bin/sh\nmkdir -p \"$CODEX_HOME/tmp\" && echo \"$HOME $CODEX_HOME\" > {} && echo fake 1.2.3\n",
                seen.display()
            ),
        )
        .unwrap();
        crate::util::chmod(&script, 0o755).unwrap();
        assert_eq!(version_of(&script).unwrap(), "fake 1.2.3");
        let seen = std::fs::read_to_string(&seen).unwrap();
        let (home, codex) = seen.trim().split_once(' ').unwrap();
        assert_ne!(home, paths::user_home().display().to_string());
        assert_eq!(home, codex, "CODEX_HOME is the throwaway home too");
        assert!(!Path::new(home).exists(), "the throwaway home is deleted");
        // A program that never answers is given up on.
        std::fs::write(&script, "#!/bin/sh\nsleep 30\n").unwrap();
        let started = std::time::Instant::now();
        assert!(version_of(&script).unwrap_err().contains("no answer"));
        assert!(started.elapsed() < std::time::Duration::from_secs(20));
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
