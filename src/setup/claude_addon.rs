//! The Claude Code add-on (integrations/claude-code, docs/claude-code-addon.md): a band above Claude Code's prompt that
//! shows who is here and what waits for you, with keys and commands to answer, and `>` prompts for a shared session.
//!
//! It is carried inside this program and written to disk by setup as a folder marketplace in Huddle's home, then
//! installed with Claude Code's own commands (`claude plugin marketplace add`, `claude plugin install`), offline:
//! nothing is fetched. Claude Code reads a folder marketplace's plugin from the folder itself, so writing the folder
//! again is how it is updated: new sessions get it, running ones on `/reload-plugins` (their band says so). A person
//! may leave it out (one answer in `huddle setup`, or `--without-claude-addon`); setup then takes it out and
//! remembers.
use super::*;

const MARKETPLACE: &str = include_str!("../../integrations/claude-code/.claude-plugin/marketplace.json");
const PLUGIN: &str = include_str!("../../integrations/claude-code/plugins/huddle/.claude-plugin/plugin.json");
const HOOKS: &str = include_str!("../../integrations/claude-code/plugins/huddle/hooks/hooks.json");
const MODULE: &str = include_str!("../../integrations/claude-code/plugins/huddle/hooks/register.tsx");

/// The plugin's name in Claude Code: plugin `huddle` of the marketplace `huddle`.
pub(crate) const ID: &str = "huddle@huddle";

/// The first Claude Code that runs the add-on's function hooks (2.1.42 starts without a band and without a word;
/// 2.1.357 and 2.1.358 were run).
pub const CLAUDE_MIN: (u32, u32, u32) = (2, 1, 357);

/// One line, for setup to say what it adds.
pub const WHAT: &str = "a line above Claude Code's prompt that shows who is here and what waits for you, with keys \
                        to answer, /knock /look /tell /answer, and > to suggest into a session you look at. Nothing \
                        of it reaches Claude.";

/// The add-on as this Huddle carries it: its version is Huddle's, with the module's own fingerprint, so a changed
/// module is a new version even within one release.
pub fn version() -> String {
    let h = blake3::hash(MODULE.as_bytes()).to_hex();
    format!("{}-{}", env!("CARGO_PKG_VERSION"), &h[..8])
}

/// Where setup writes it: a folder marketplace in Huddle's home.
pub fn dir() -> PathBuf {
    paths::home().join("claude-addon")
}

/// The plugin's own folder inside it, which `claude plugin validate` reads.
pub fn plugin_dir() -> PathBuf {
    dir().join("plugins").join("huddle")
}

/// Where the person said to leave it out.
fn left_out_file() -> PathBuf {
    paths::home().join("claude-addon-left-out")
}

pub fn left_out() -> bool {
    left_out_file().exists()
}

pub fn leave_out(out: bool) -> Result<()> {
    if out {
        std::fs::create_dir_all(paths::home())?;
        std::fs::write(left_out_file(), "The person left Huddle's Claude Code add-on out in setup.\n")?;
    } else {
        let _ = std::fs::remove_file(left_out_file());
    }
    Ok(())
}

/// The daemon's socket for local programs, which the add-on reaches (`daemon::together_sock::together_socket`).
fn socket() -> String {
    let s = paths::socket();
    let name = s.file_stem().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| "huddle".into());
    s.with_file_name(format!("{name}-together.sock")).display().to_string()
}

/// The files and what they hold, as this Huddle writes them.
fn files() -> Vec<(PathBuf, String)> {
    let v = version();
    let sock = serde_json::to_string(&socket()).expect("json");
    let sock = &sock[1..sock.len() - 1];
    vec![
        (dir().join(".claude-plugin/marketplace.json"), MARKETPLACE.to_string()),
        (plugin_dir().join(".claude-plugin/plugin.json"), PLUGIN.replace("@VERSION@", &v)),
        (plugin_dir().join("hooks/hooks.json"), HOOKS.to_string()),
        (plugin_dir().join("hooks/register.tsx"), MODULE.replace("@SOCKET@", sock).replace("@VERSION@", &v)),
    ]
}

/// Whether the folder holds what this Huddle writes.
pub fn current() -> bool {
    files().iter().all(|(p, c)| std::fs::read_to_string(p).ok().as_deref() == Some(c.as_str()))
}

/// Writes the folder (each file whole, then renamed into place, so Claude Code never reads half of one). Whether
/// anything changed.
fn write(dry: bool) -> Result<bool> {
    let mut changed = false;
    for (path, content) in files() {
        if std::fs::read_to_string(&path).ok().as_deref() == Some(content.as_str()) {
            continue;
        }
        changed = true;
        if dry {
            continue;
        }
        if let Some(d) = path.parent() {
            std::fs::create_dir_all(d)?;
        }
        let tmp = path.with_extension("tmp-huddle");
        std::fs::write(&tmp, &content)?;
        std::fs::rename(&tmp, &path)?;
    }
    Ok(changed)
}

/// Whether Claude Code has it installed in this home (its own list of installed plugins).
pub fn installed() -> bool {
    let f = paths::claude_dir().join("plugins/installed_plugins.json");
    std::fs::read_to_string(f).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()).is_some_and(|v| {
        v["plugins"].get(ID).is_some_and(|x| !x.is_null() && x.as_array().is_none_or(|a| !a.is_empty()))
    })
}

fn run(bin: &Path, args: &[&str]) -> Result<std::process::Output> {
    let out = claude_cli(bin).args(args).stdin(std::process::Stdio::null()).output()?;
    Ok(out)
}

fn failed(what: &str, out: &std::process::Output) -> anyhow::Error {
    let mut text = String::from_utf8_lossy(&out.stderr).trim().to_string();
    if text.is_empty() {
        text = String::from_utf8_lossy(&out.stdout).trim().to_string();
    }
    anyhow!("{what} failed: {}", crate::util::one_line(&text, 300))
}

/// Sets the add-on up (or takes it out, with `remove`), for setup's report on Claude Code.
pub(super) fn apply(bin: &Path, remove: bool, dry: bool, r: &mut Report) {
    let take_out = remove || left_out();
    let res = if take_out { take_out_now(bin, dry, r) } else { put_in(bin, dry, r) };
    if let Err(e) = res {
        r.notes.push(format!("the Claude Code add-on: {e:#}"));
    }
}

fn put_in(bin: &Path, dry: bool, r: &mut Report) -> Result<()> {
    let v = claude_version();
    match v {
        Some(v) if v >= CLAUDE_MIN => {}
        Some((a, b, c)) => {
            r.lines.push(format!(
                "not adding Huddle beside the prompt: this Claude Code is {a}.{b}.{c}, and the add-on needs {}.{}.{} or \
                 newer (update Claude Code, then run `{} setup`)",
                CLAUDE_MIN.0,
                CLAUDE_MIN.1,
                CLAUDE_MIN.2,
                crate::CLI
            ));
            return Ok(());
        }
        None => {
            r.lines.push("not adding Huddle beside the prompt: Claude Code did not say its version".into());
            return Ok(());
        }
    }
    let wrote = write(dry)?;
    if installed() {
        if wrote {
            r.did("updated Huddle beside the prompt (running sessions: type /reload-plugins)".into());
        } else {
            r.lines.push("Huddle beside the prompt already set".into());
        }
        return Ok(());
    }
    if !dry {
        let d = dir().display().to_string();
        let known = paths::claude_dir().join("plugins/known_marketplaces.json");
        let has_market = std::fs::read_to_string(known).is_ok_and(|t| t.contains("\"huddle\""));
        if !has_market {
            let out = run(bin, &["plugin", "marketplace", "add", &d])?;
            if !out.status.success() {
                return Err(failed("claude plugin marketplace add", &out));
            }
        }
        let out = run(bin, &["plugin", "install", ID, "--scope", "user", "--json"])?;
        if !out.status.success() {
            return Err(failed("claude plugin install", &out));
        }
    }
    r.did(format!(
        "added Huddle beside the prompt: {WHAT} (to leave it out: `{} setup --without-claude-addon`)",
        crate::CLI
    ));
    Ok(())
}

fn take_out_now(bin: &Path, dry: bool, r: &mut Report) -> Result<()> {
    let was = installed();
    if !dry && was {
        let out = run(bin, &["plugin", "uninstall", ID, "--scope", "user"])?;
        if !out.status.success() {
            return Err(failed("claude plugin uninstall", &out));
        }
    }
    let known = paths::claude_dir().join("plugins/known_marketplaces.json");
    let has_market = std::fs::read_to_string(known).is_ok_and(|t| t.contains("\"huddle\""));
    if !dry && has_market {
        let _ = run(bin, &["plugin", "marketplace", "remove", "huddle"]);
    }
    if !dry {
        // Claude Code's copy (it would clean it up later on its own) and Huddle's folder.
        let _ = std::fs::remove_dir_all(paths::claude_dir().join("plugins/cache/huddle"));
        let _ = std::fs::remove_dir_all(dir());
    }
    if was || has_market {
        r.did("took Huddle away from beside the prompt".into());
    }
    Ok(())
}

/// At the daemon's start: a Huddle that was updated writes its add-on again, so new Claude Code sessions get the new
/// one and running ones are told to reload. Only where it is installed and the folder is Huddle's.
pub fn refresh() -> Option<String> {
    if left_out() || !installed() || current() || !dir().exists() {
        return None;
    }
    Some(match write(false) {
        Ok(_) => "wrote the Claude Code add-on again for this Huddle".into(),
        Err(e) => format!("could not write the Claude Code add-on again: {e:#}"),
    })
}

/// What `huddle doctor` says of it: (fine, line). None where there is nothing to say (no Claude Code, left out).
pub fn health() -> Option<(bool, String)> {
    let bin = agent::find_bin("claude")?;
    if left_out() {
        return Some((true, format!("Huddle beside the prompt: left out (`{} setup` asks again)", crate::CLI)));
    }
    let version = claude_version();
    if !installed() {
        // Setup adds nothing to a Claude Code too old for it: asking for setup again would lead nowhere.
        if let Some(v) = version.filter(|v| *v < CLAUDE_MIN) {
            let (a, b, c) = CLAUDE_MIN;
            return Some((
                true,
                format!(
                    "Huddle beside the prompt: not added, this Claude Code is {}.{}.{} and it needs {a}.{b}.{c} or \
                     newer (update Claude Code, then run `{} setup`)",
                    v.0,
                    v.1,
                    v.2,
                    crate::CLI
                ),
            ));
        }
        return Some((false, format!("Huddle beside the prompt is not installed: run `{} setup`", crate::CLI)));
    }
    match version {
        Some(v) if v < CLAUDE_MIN => {
            return Some((
                false,
                format!(
                    "Claude Code {}.{}.{} is too old for Huddle beside the prompt: it starts without the band and \
                     without a word. Update Claude Code (it needs {}.{}.{} or newer).",
                    v.0, v.1, v.2, CLAUDE_MIN.0, CLAUDE_MIN.1, CLAUDE_MIN.2
                ),
            ));
        }
        None => return Some((false, "Claude Code did not say its version: the add-on may not run".into())),
        _ => {}
    }
    if !plugin_dir().exists() {
        return Some((false, format!("Huddle beside the prompt: its folder is gone; run `{} setup`", crate::CLI)));
    }
    // Claude Code loads a broken module without a word and still lists the plugin as enabled: only validate says.
    let d = plugin_dir().display().to_string();
    match run(&bin, &["plugin", "validate", &d]) {
        Ok(out) if !out.status.success() => {
            let text = String::from_utf8_lossy(&out.stdout).to_string() + &String::from_utf8_lossy(&out.stderr);
            let first = text.lines().map(str::trim).find(|l| l.starts_with('×') && !l.contains("Validation failed"));
            return Some((
                false,
                format!(
                    "Huddle beside the prompt is broken, and Claude Code shows no band and no word of it ({}): run \
                     `{} setup` to write it again",
                    first.unwrap_or("claude plugin validate failed"),
                    crate::CLI
                ),
            ));
        }
        Err(e) => return Some((false, format!("could not check Huddle beside the prompt: {e}"))),
        _ => {}
    }
    if !current() {
        return Some((false, format!("Huddle beside the prompt is not this Huddle's: run `{} setup`", crate::CLI)));
    }
    Some((true, "Huddle beside the prompt: installed and sound".into()))
}
