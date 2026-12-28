//! Huddle in a remote developer workspace: a machine or container a person reaches through a browser, an editor or
//! SSH (Coder, GitHub Codespaces, a dev container, Gitpod/Ona, DevPod, Daytona, Eclipse Che, a cloud workstation, a
//! Linux server). Such a machine usually has no screen and often no service manager, is stopped and rebuilt on a
//! schedule, and keeps only some folders. See DESIGN.md, "Remote workspaces", and docs/workspaces.md.
//!
//! Huddle depends on properties here, never on a product's name: where its state survives (`huddle up --state`),
//! whether a screen answers (`screen`), which outside address reaches the page (`[web] origin`), which port
//! (`[web] port`), and how it is started again (`huddle up` in the workspace's start hook). Each can be set by hand on
//! any host. `offer` is the one place that knows products, and only fills in defaults, read once by `huddle up` and
//! written down.

use crate::{CLI, paths, proto::Request};
use anyhow::{Context, Result, anyhow, bail};
use std::path::{Path, PathBuf};

/// The page's port `huddle up` sets when none is (a choice: below the ephemeral ports Linux hands out).
pub const DEFAULT_PORT: u16 = 7317;

/// How every reason "this computer has no screen" starts (see `daemon::elsewhere`).
pub const NO_SCREEN: &str = "no screen";

/// What `huddle up` writes beside the state, so later commands and `huddle doctor` know where it came from.
const RECORD: &str = "workspace.json";

/// What the product this runs in offers (`offer`).
#[derive(Debug, Default, Clone, PartialEq)]
pub struct Offer {
    /// The product, as people call it.
    pub product: Option<&'static str>,
    /// A folder the product keeps across a rebuild, and why it is kept.
    pub state: Option<(PathBuf, &'static str)>,
    /// The page's outside address on the product's proxy, for a port.
    pub origin: Option<String>,
    /// The person's name the product gives (never `$USER`, which is the same for everyone in an image).
    pub name: Option<String>,
}

/// The defaults table: what the environment (`var`) and the files there (`exists`) say about the product. The only
/// place that knows names; a setting made by hand always wins over it.
pub fn offer(var: impl Fn(&str) -> Option<String>, exists: impl Fn(&Path) -> bool, port: u16) -> Offer {
    let set = |n: &str| var(n).filter(|v| !v.is_empty());
    // The dev container feature's volume, wherever the feature was installed.
    let feature = Path::new("/var/lib/huddle");
    let volume = exists(feature).then(|| (feature.to_path_buf(), "the dev container feature's volume"));
    if set("CODESPACES").as_deref() == Some("true") {
        // A full rebuild of a codespace keeps only /workspaces.
        return Offer {
            product: Some("GitHub Codespaces"),
            state: Some((PathBuf::from("/workspaces/.huddle"), "Codespaces keeps /workspaces across a rebuild")),
            origin: set("CODESPACE_NAME")
                .zip(set("GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN"))
                .map(|(n, d)| format!("https://{n}-{port}.{d}")),
            name: set("GITHUB_USER"),
        };
    }
    let product = if set("CODER").as_deref() == Some("true") {
        Some("Coder")
    } else if set("DEVPOD").is_some() {
        Some("DevPod")
    } else if set("DEVWORKSPACE_ID").is_some() {
        Some("Eclipse Che")
    } else if set("DAYTONA_SANDBOX_ID").is_some() || set("DAYTONA_WS_ID").is_some() {
        Some("Daytona")
    } else if set("GITPOD_WORKSPACE_ID").is_some() {
        Some("Ona (Gitpod)")
    } else if set("CLOUD_WORKSTATIONS_CONFIG").is_some() {
        Some("Cloud Workstations")
    } else if set("REMOTE_CONTAINERS").is_some() || volume.is_some() {
        Some("a dev container")
    } else {
        None
    };
    Offer { product, state: volume, origin: None, name: None }
}

/// The table for this process.
pub fn offer_here(port: u16) -> Offer {
    offer(|n| std::env::var(n).ok(), |p| p.is_dir(), port)
}

/// An outside address, checked (`[web] origin`).
#[derive(Debug, Clone, PartialEq)]
pub struct Origin {
    /// `scheme://host[:port]`, as a browser sends it in `Origin`.
    pub origin: String,
    /// The `Host` a browser sends with it.
    pub host: String,
}

/// Reads an outside address: `http` or `https`, a host name, a port only if not the scheme's own, and no path: Huddle's
/// page cannot live under a path (a provider's path-based app hands it the dashboard's origin).
pub fn parse_origin(s: &str) -> Result<Origin, String> {
    let s = s.trim();
    let (scheme, rest) = s.split_once("://").ok_or_else(|| format!("'{s}' is not an address like https://name"))?;
    let scheme = scheme.to_ascii_lowercase();
    let default = match scheme.as_str() {
        "https" => 443,
        "http" => 80,
        _ => return Err(format!("'{s}' is not an http or https address")),
    };
    let rest = rest.strip_suffix('/').unwrap_or(rest);
    if rest.contains(['/', '?', '#']) {
        return Err(format!(
            "'{s}' has a path: Huddle's page cannot live under a path. Give the address up to the first /, and use \
             the provider's own host name for the page (a subdomain app), not a path on its dashboard"
        ));
    }
    if rest.contains('@') {
        return Err(format!("'{s}' holds a user name"));
    }
    let (name, port) = match rest.rsplit_once(':') {
        Some((n, p)) => {
            let port: u16 = p
                .parse()
                .ok()
                .filter(|v: &u16| *v != 0 && v.to_string() == p)
                .ok_or_else(|| format!("'{s}' has a port that is not a number from 1 to 65535"))?;
            (n, Some(port))
        }
        None => (rest, None),
    };
    let name = name.to_ascii_lowercase();
    let good = !name.is_empty()
        && name.len() <= 253
        && name.split('.').all(|l| {
            !l.is_empty()
                && l.len() <= 63
                && !l.starts_with('-')
                && !l.ends_with('-')
                && l.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
        });
    if !good {
        return Err(format!("'{s}' does not name a host"));
    }
    if matches!(name.as_str(), "localhost" | "127.0.0.1") {
        return Err("this computer's own addresses need no setting: the page answers to them already".into());
    }
    let host = match port {
        Some(p) if p != default => format!("{name}:{p}"),
        _ => name,
    };
    Ok(Origin { origin: format!("{scheme}://{host}"), host })
}

/// Whether this computer says of itself that it has no screen only its person reaches, and why: `screen = "no"`, or a
/// workspace product the defaults table (`offer`) names. Agents there act as the person, so it declares itself a
/// computer without a screen to the team, for good (passkeys, `daemon::passkeys`). A display that does not answer says
/// nothing of the kind: a laptop whose daemon started before its desktop is still a laptop.
pub fn no_screen_said() -> Option<String> {
    if crate::config::Config::load().screen == crate::config::Screen::No {
        return Some(format!("{NO_SCREEN}: `screen = \"no\"` is set in config.toml"));
    }
    offer_here(DEFAULT_PORT).product.map(|p| format!("{NO_SCREEN}: this is a workspace in {p}"))
}

/// Whether a screen a person sits at is here, for confirming in person (`daemon::confirm`): `Err` with why not, which
/// starts with `NO_SCREEN`. `screen = "no"` says there is none. On Linux a display the variables name must answer: a
/// workspace can set `DISPLAY=:0` with nothing behind it. With neither variable set, the window's own check says why.
pub fn screen_here() -> Result<(), String> {
    if let Some(why) = no_screen_said() {
        return Err(why);
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let var = |n: &str| std::env::var(n).ok().filter(|v| !v.is_empty());
        let (wayland, x) = (var("WAYLAND_DISPLAY"), var("DISPLAY"));
        if wayland.is_none() && x.is_none() {
            return Ok(());
        }
        let runtime = var("XDG_RUNTIME_DIR").map(PathBuf::from);
        let answers = wayland.as_deref().is_some_and(|w| wayland_answers(w, runtime.as_deref()))
            || x.as_deref().is_some_and(x_answers);
        if !answers {
            let named: Vec<String> = [("WAYLAND_DISPLAY", wayland), ("DISPLAY", x)]
                .into_iter()
                .filter_map(|(n, v)| v.map(|v| format!("{n}={v}")))
                .collect();
            return Err(format!("{NO_SCREEN}: {} does not answer", named.join(" and ")));
        }
    }
    Ok(())
}

/// Whether the Wayland display `name` accepts a connection.
#[cfg(all(unix, not(target_os = "macos")))]
fn wayland_answers(name: &str, runtime: Option<&Path>) -> bool {
    let path =
        if name.starts_with('/') { PathBuf::from(name) } else { runtime.map(|r| r.join(name)).unwrap_or_default() };
    std::os::unix::net::UnixStream::connect(path).is_ok()
}

/// Whether the X display `display` (`[host]:N[.S]`) accepts a connection: its socket on this computer, or TCP port
/// 6000 + N on a host (an SSH-forwarded display, `localhost:10`).
#[cfg(all(unix, not(target_os = "macos")))]
pub(crate) fn x_answers(display: &str) -> bool {
    let Some((host, rest)) = display.rsplit_once(':') else { return false };
    let Some(n) = rest.split('.').next().and_then(|n| n.parse::<u16>().ok()) else { return false };
    if host.is_empty() || host == "unix" {
        return std::os::unix::net::UnixStream::connect(format!("/tmp/.X11-unix/X{n}")).is_ok();
    }
    let Some(port) = 6000u16.checked_add(n) else { return false };
    use std::net::ToSocketAddrs;
    (host, port)
        .to_socket_addrs()
        .ok()
        .and_then(|mut a| a.next())
        .is_some_and(|a| std::net::TcpStream::connect_timeout(&a, std::time::Duration::from_millis(500)).is_ok())
}

/// Whether a browser started here would be seen by the person: not without a screen, nor on Linux with no display
/// named at all (a terminal over SSH). Then `huddle page` prints a link instead.
pub fn headless() -> bool {
    if screen_here().is_err() {
        return true;
    }
    cfg!(all(unix, not(target_os = "macos")))
        && ["WAYLAND_DISPLAY", "DISPLAY"].iter().all(|n| std::env::var_os(n).is_none_or(|v| v.is_empty()))
}

/// The folder (or one above it) that is a Git checkout, if any: Huddle's state never goes there, where `git add -A`
/// would take the machine's key.
fn checkout_above(dir: &Path) -> Option<PathBuf> {
    dir.ancestors().find(|a| a.join(".git").exists()).map(Path::to_path_buf)
}

/// Makes `dir` ready to hold Huddle's state: there, only the user's (0700, even if it was not), and with a
/// `.gitignore` that ignores everything in it, should it ever end up in a checkout.
fn prepare(dir: &Path) -> Result<()> {
    let mut b = std::fs::DirBuilder::new();
    #[cfg(unix)]
    std::os::unix::fs::DirBuilderExt::mode(&mut b, 0o700);
    b.recursive(true).create(dir).with_context(|| format!("cannot make {}", dir.display()))?;
    #[cfg(unix)]
    crate::util::chmod(dir, 0o700)?;
    let ignore = dir.join(".gitignore");
    if std::fs::read_to_string(&ignore).ok().as_deref() != Some("*\n") {
        std::fs::write(&ignore, "*\n")?;
    }
    Ok(())
}

/// Points `home` (`~/.huddle`) at `dir`, where the state survives. Never merges or replaces a state folder: a link
/// elsewhere, or a folder of its own that is not empty, stops it.
fn link(home: &Path, dir: &Path) -> Result<()> {
    if home == dir {
        return Ok(());
    }
    match std::fs::symlink_metadata(home) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => return Err(e.into()),
        Ok(m) if m.file_type().is_symlink() => {
            let to = std::fs::read_link(home)?;
            if to == dir {
                return Ok(());
            }
            bail!(
                "{} points at {}, not at {}. If that folder is gone, remove the link (rm {}) and run `{CLI} up` again",
                home.display(),
                to.display(),
                dir.display(),
                home.display()
            );
        }
        Ok(m) if m.is_dir() && std::fs::read_dir(home)?.next().is_none() => std::fs::remove_dir(home)?,
        Ok(_) => {
            let who = if home.join("machine.key").exists() { " with a Huddle identity" } else { "" };
            bail!(
                "{} is a folder of its own{who}. Huddle never merges two state folders: to keep using it, run `{CLI} \
                 up --state {}`; to start from {} instead, move it aside first (mv {} {}.old)",
                home.display(),
                home.display(),
                dir.display(),
                home.display(),
                home.display()
            );
        }
    }
    if let Some(parent) = home.parent() {
        std::fs::create_dir_all(parent)?;
    }
    #[cfg(unix)]
    return Ok(std::os::unix::fs::symlink(dir, home)?);
    #[cfg(not(unix))]
    bail!("a state folder elsewhere (--state) needs Linux or macOS")
}

/// Where the state came from, as `huddle up` wrote it down.
#[derive(Debug, Default, Clone, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct Record {
    /// The folder the state is in.
    pub state: String,
    /// Whether it survives a rebuild: `set` (given with --state), `product` (the product keeps it: `why`), or
    /// `unknown`.
    pub kept: String,
    #[serde(default)]
    pub why: Option<String>,
    #[serde(default)]
    pub product: Option<String>,
}

/// What `huddle up` wrote, if it ran here.
pub fn record() -> Option<Record> {
    serde_json::from_slice(&std::fs::read(paths::home().join(RECORD)).ok()?).ok()
}

/// `huddle up`'s options.
#[derive(Debug, Default)]
pub struct Up {
    pub state: Option<PathBuf>,
    pub origin: Option<String>,
    pub port: Option<u16>,
    pub name: Option<String>,
    pub machine: Option<String>,
}

/// `huddle up`, for a workspace's start hook: prepares the state folder and links it, writes the settings, adds the
/// agents' hooks (no service), starts the daemon in the background and says in one line where things stand. Never
/// creates or joins a team, never makes an identity, and always exits 0: a failing hook would stop the user's own.
pub async fn up(o: Up) -> i32 {
    match up_inner(o).await {
        Ok(line) => println!("{line}"),
        Err(e) => println!("Huddle is not up: {e:#}"),
    }
    0
}

async fn up_inner(o: Up) -> Result<String> {
    let home = paths::home();
    let port = o.port.unwrap_or(DEFAULT_PORT);
    let offer = offer_here(port);
    let linked = std::fs::read_link(&home).ok();
    let (dir, kept, why) = if let Some(s) = &o.state {
        let s = if s.is_absolute() { s.clone() } else { std::env::current_dir()?.join(s) };
        (s, "set", None)
    } else if let Some(to) = linked {
        // Linked by an earlier `huddle up`: what it wrote down stands.
        let r = record().unwrap_or_default();
        (to, if r.kept.is_empty() { "unknown" } else { "kept-before" }, r.why)
    } else if let Some((s, why)) = offer.state.clone() {
        (s, "product", Some(why.to_string()))
    } else {
        (home.clone(), "unknown", None)
    };
    if dir != home
        && let Some(c) = checkout_above(&dir)
    {
        bail!(
            "{} is inside the Git checkout {}: Huddle's state holds this machine's key and never goes in a checkout. \
             Choose a folder beside it (--state)",
            dir.display(),
            c.display()
        );
    }
    prepare(&dir)?;
    link(&home, &dir)?;
    let record = match kept {
        "kept-before" => self::record().unwrap_or_default(),
        _ => Record {
            state: dir.display().to_string(),
            kept: kept.into(),
            why,
            product: offer.product.map(String::from),
        },
    };
    crate::util::write_atomic(&home.join(RECORD), serde_json::to_vec_pretty(&record)?)?;
    let served = |w: &crate::config::WebConfig| (w.origin.clone(), w.port);
    let was = served(&crate::config::Config::load().web);
    let mut settings = write_settings(&o, &offer, port)?;
    // A Huddle that runs already serves the page where it was told when it started: told another address or port,
    // it starts again, so that what is said below is true now.
    if served(&crate::config::Config::load().web) != was
        && let Some(ends) = crate::restart_daemon().await
    {
        settings.push(format!(
            "Huddle started again to serve its page there{}.",
            if ends.is_empty() { String::new() } else { format!(", which ended {}", ends.join(", ")) }
        ));
    }
    let hooks = add_hooks().await;
    // Starting the daemon: any request does. `Team` also says whether this machine is in one.
    let link = crate::client::Link::new(None);
    let team =
        tokio::time::timeout(std::time::Duration::from_secs(20), link.call::<crate::proto::TeamInfo>(Request::Team))
            .await;
    let web = crate::config::Config::load().web;
    let page = match web.origin.as_deref() {
        Some(o) => format!("page on port {} and at {o}", web.port.unwrap_or(port)),
        None => format!("page on port {}", web.port.unwrap_or(port)),
    };
    let kept_note = match record.kept.as_str() {
        "set" => format!("State in {}", record.state),
        "product" => format!("State in {} ({})", record.state, record.why.as_deref().unwrap_or("kept")),
        _ => format!(
            "State in {} (whether it survives a rebuild is not known here: see `{CLI} up --state`)",
            record.state
        ),
    };
    let mut line = match team {
        Ok(Ok(t)) => format!("Huddle is up: {} on {} in team {}. {kept_note}; {page}.", t.person, t.machine, t.name),
        Ok(Err(_)) if !home.join("machine.key").exists() => format!(
            "Huddle is up, with no Huddle identity here: join your team with your team link, on Huddle's page \
             (`{CLI} page`) or with `{CLI} join <link> --as <your name>`. If this workspace was rebuilt, its Huddle \
             state was not kept, and the machine it had stays in the team until someone removes it. {kept_note}; \
             {page}."
        ),
        Ok(Err(_)) => {
            format!("Huddle is up, in no team yet: `{CLI} join <link> --as <your name>`. {kept_note}; {page}.")
        }
        Err(_) => format!(
            "Huddle is starting (it did not answer in 20 s; see {}). {kept_note}; {page}.",
            paths::log().display()
        ),
    };
    for note in settings.into_iter().chain(hooks) {
        line.push(' ');
        line.push_str(&note);
    }
    Ok(line)
}

/// Writes what `huddle up` was given, and what the product offers where nothing is set, to config.toml, keeping
/// everything else in it as it is. Says what it could not write.
fn write_settings(o: &Up, offer: &Offer, port: u16) -> Result<Vec<String>> {
    let path = paths::config();
    let text = match std::fs::read_to_string(&path) {
        Ok(t) => t,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => String::new(),
        Err(e) => return Err(e.into()),
    };
    let Ok(mut doc) = text.parse::<toml_edit::DocumentMut>() else {
        return Ok(vec![format!("Settings not written: {} does not read as TOML.", path.display())]);
    };
    let mut notes = Vec::new();
    let before = doc.to_string();
    let web = doc.entry("web").or_insert(toml_edit::table());
    let Some(web) = web.as_table_like_mut() else {
        return Ok(vec![format!("Settings not written: `web` in {} is not a table.", path.display())]);
    };
    if o.port.is_some() || web.get("port").is_none() {
        web.insert("port", toml_edit::value(i64::from(port)));
    }
    let origin = o.origin.clone().or_else(|| web.get("origin").is_none().then(|| offer.origin.clone()).flatten());
    if let Some(origin) = origin {
        match parse_origin(&origin) {
            Ok(v) => {
                web.insert("origin", toml_edit::value(v.origin));
            }
            Err(e) if o.origin.is_some() => bail!(e),
            Err(e) => notes.push(format!("The product's page address is not used: {e}.")),
        }
    }
    if let Some(name) = o.name.clone().or_else(|| offer.name.clone()) {
        let slug = crate::util::slug(&name);
        if slug.is_empty() {
            notes.push(format!("'{name}' is not a name Huddle can use."));
        } else if o.name.is_some() || doc.get("person").is_none() {
            doc.insert("person", toml_edit::value(slug));
        }
    }
    if let Some(m) = &o.machine {
        doc.insert("machine", toml_edit::value(crate::util::slug(m)));
    }
    let after = doc.to_string();
    if after != before {
        crate::util::write_atomic(&path, after)?;
    }
    Ok(notes)
}

/// Adds Huddle's hooks and tools to the agents found here (`huddle setup --no-service`), at every start: a rebuild can
/// clear the agents' settings, and an agent's own setup can rewrite them. Says only what went wrong: setup's notes.
async fn add_hooks() -> Vec<String> {
    let Ok(exe) = crate::util::current_exe() else {
        return vec!["Agents not set up: this program's path is not known.".into()];
    };
    let out = tokio::process::Command::new(exe)
        .args(["setup", "--no-service"])
        .stdin(std::process::Stdio::null())
        .output()
        .await;
    match out {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout)
            .lines()
            .filter_map(|l| l.strip_prefix("- "))
            .map(|n| format!("{}.", n.trim_end_matches('.')))
            .collect(),
        Ok(o) => {
            let text = String::from_utf8_lossy(&o.stderr);
            vec![format!("Agents not set up: {}.", text.lines().last().unwrap_or("no reason given").trim())]
        }
        Err(e) => vec![format!("Agents not set up: {e}.")],
    }
}

/// The person's name for a team, when none was given with `--as`: the one config.toml holds (written by `huddle up`
/// from what the product says, or by hand). In a workspace `huddle up` set up, `$USER` is never taken silently: it
/// is the same for everyone in an image (`coder`, `vscode`).
pub fn person_for_team(given: Option<String>) -> Result<String> {
    let cfg = crate::config::Config::load();
    if let Some(p) = given {
        return Ok(p);
    }
    if cfg.person.is_none() && record().is_some() {
        bail!("Say who you are in the team: add --as <your name> (in a workspace, $USER is the same for everyone)");
    }
    Ok(cfg.person())
}

/// `huddle page` where no browser opens here: prints a link to open in a browser on another computer, and its code.
/// With `$BROWSER` set (an editor's terminal), also hands it the link.
pub async fn page_link(link: &std::sync::Arc<crate::client::Link>, join: Option<(String, String)>) -> Result<()> {
    let l: crate::proto::PageLink = link.call(Request::PageLink { join }).await?;
    let local = format!("http://localhost:{}/#c={}", l.port, l.code);
    println!("Open your Huddle page in a browser:");
    if let Some(o) = &l.origin {
        println!("  {o}/#c={}", l.code);
        println!("or, through a port forwarded from here (SSH, your editor):");
    } else {
        println!("  through a port forwarded from here (SSH, your editor; any local port):");
    }
    println!("  {local}");
    println!(
        "If a sign-in page comes first and Huddle then asks for a code, paste {}. It works once, for {} minutes.",
        l.code, l.minutes
    );
    if let Some(b) = std::env::var_os("BROWSER").filter(|b| !b.is_empty()) {
        let url = l.origin.as_ref().map(|o| format!("{o}/#c={}", l.code)).unwrap_or(local);
        let _ = std::process::Command::new(b)
            .arg(url)
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .spawn();
    }
    Ok(())
}

/// The workspace part of `huddle doctor`: where the state is and whether it survives, the screen, and the page's
/// addresses.
pub fn doctor_section() -> crate::doctor::Section {
    use crate::doctor::Check;
    let mut c = Vec::new();
    let home = paths::home();
    let shown = |p: &Path| crate::util::tilde(&p.display().to_string());
    let target = std::fs::read_link(&home).ok();
    let place = match &target {
        Some(t) => format!("{} -> {}", shown(&home), shown(t)),
        None => shown(&home),
    };
    match record() {
        Some(r) if r.kept == "set" => {
            c.push(Check::ok("state", &format!("{place}, kept: set with `{CLI} up --state`")))
        }
        Some(r) if r.kept == "product" => c.push(Check::ok(
            "state",
            &format!("{place}, kept: {}", r.why.as_deref().unwrap_or("the product keeps it")),
        )),
        Some(_) => c.push(Check::unknown(
            "state",
            &format!("{place}; whether it survives a rebuild is not known"),
            &format!("if this workspace is rebuilt, run `{CLI} up --state <a folder it keeps>` in its start hook"),
        )),
        None => c.push(Check::info("state", &format!("{place} (`{CLI} up` did not run here)"))),
    }
    if !home.join("machine.key").exists() {
        c.push(Check::info(
            "identity",
            "none here yet: it is made when this computer starts or joins a team. If this is a rebuilt workspace, its \
             state was not kept: join again",
        ));
    }
    match screen_here() {
        Ok(()) if headless() => c.push(Check::info("screen", "no display is named: `huddle page` prints a link")),
        Ok(()) => c.push(Check::ok("screen", "a display answers")),
        Err(why) => c.push(Check::info(
            "screen",
            &format!(
                "{why}: no window is shown here. What your teammates' computers act on (allowing their calls, grants, \
                 projects) you confirm with your passkey on the Huddle page here; what counts only here, on a \
                 computer of yours with a screen"
            ),
        )),
    }
    let web = crate::config::Config::load().web;
    let port = web.port.map_or_else(|| "a port chosen when a page opens".to_string(), |p| format!("port {p}, always"));
    match web.origin.as_deref().map(parse_origin) {
        Some(Ok(o)) => c.push(Check::ok("page", &format!("{port}; also at {}", o.origin))),
        Some(Err(e)) => c.push(Check::problem(
            "page",
            &format!("{port}; [web] origin is not used: {e}"),
            "fix it in config.toml, or run `huddle up --origin <address>`",
        )),
        None => c.push(Check::info(
            "page",
            &format!("{port}; at this computer's own addresses, and through a forwarded port"),
        )),
    }
    let offer = offer_here(web.port.unwrap_or(DEFAULT_PORT));
    if let Some(p) = offer.product {
        c.push(Check::info("product", &format!("looks like {p} (only defaults come from this)")));
    }
    crate::doctor::Section { title: "Remote workspace".into(), checks: c, next: None }
}

/// What `huddle team` and the like say when this computer has no identity yet.
pub fn no_identity() -> String {
    format!(
        "No Huddle identity here yet. If this is a workspace that was rebuilt, its Huddle state was not kept: join your \
         team again with your team link (`{CLI} join <link> --as <your name>`); the machine it had stays in the team \
         until someone removes it. To start a team: `{CLI} init <team>`"
    )
}

/// `huddle endpoint`: this machine's id, kept from now on.
pub async fn endpoint() -> Result<String> {
    let path = paths::home().join("machine.key");
    if let Ok(bytes) = std::fs::read(&path) {
        let arr: [u8; 32] = bytes.as_slice().try_into().map_err(|_| anyhow!("{} is corrupt", path.display()))?;
        return Ok(iroh::SecretKey::from_bytes(&arr).public().to_string());
    }
    // None yet: the daemon's, which it keeps now, so it stays the one teammates are told.
    crate::client::Link::new(None).call::<String>(Request::Identity).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    fn vars(v: &[(&str, &str)]) -> impl Fn(&str) -> Option<String> {
        let m: HashMap<String, String> = v.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect();
        move |n| m.get(n).cloned()
    }

    #[test]
    fn the_table_offers_defaults_by_what_the_environment_says_and_nothing_by_user() {
        let none = |_: &Path| false;
        let cs = offer(
            vars(&[
                ("CODESPACES", "true"),
                ("CODESPACE_NAME", "fluffy-x"),
                ("GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN", "app.github.dev"),
                ("GITHUB_USER", "alice"),
                ("USER", "codespace"),
            ]),
            none,
            7317,
        );
        assert_eq!(cs.product, Some("GitHub Codespaces"));
        assert_eq!(cs.state.unwrap().0, PathBuf::from("/workspaces/.huddle"));
        assert_eq!(cs.origin.as_deref(), Some("https://fluffy-x-7317.app.github.dev"));
        assert_eq!(cs.name.as_deref(), Some("alice"));
        let coder = offer(vars(&[("CODER", "true"), ("USER", "coder")]), none, 7317);
        assert_eq!(coder, Offer { product: Some("Coder"), ..Default::default() });
        let feature = offer(vars(&[("USER", "vscode")]), |p| p == Path::new("/var/lib/huddle"), 7317);
        assert_eq!(feature.product, Some("a dev container"));
        assert_eq!(feature.state.unwrap().0, PathBuf::from("/var/lib/huddle"));
        assert_eq!(offer(vars(&[("DISPLAY", ":0"), ("USER", "user")]), none, 7317), Offer::default());
        assert_eq!(offer(vars(&[("DEVWORKSPACE_ID", "w1")]), none, 1).product, Some("Eclipse Che"));
    }

    #[test]
    fn an_outside_address_is_a_scheme_and_a_host_and_never_a_path() {
        let o = parse_origin("https://Huddle--main--ws--alice.Apps.Example.com/").unwrap();
        assert_eq!(o.origin, "https://huddle--main--ws--alice.apps.example.com");
        assert_eq!(o.host, "huddle--main--ws--alice.apps.example.com");
        let o = parse_origin("https://x.example.com:443").unwrap();
        assert_eq!((o.origin.as_str(), o.host.as_str()), ("https://x.example.com", "x.example.com"));
        let o = parse_origin("http://ws.internal:8080").unwrap();
        assert_eq!((o.origin.as_str(), o.host.as_str()), ("http://ws.internal:8080", "ws.internal:8080"));
        let path = parse_origin("https://coder.example.com/@alice/ws.main/apps/huddle").unwrap_err();
        assert!(path.contains("cannot live under a path"), "{path}");
        for bad in [
            "huddle.example.com",
            "ftp://x.example.com",
            "https://u:p@x.example.com",
            "https://x.example.com:0",
            "https://x.example.com:08080",
            "https://x.example.com?a=1",
            "https://-x.example.com",
            "https://",
            "https://localhost:7317",
        ] {
            assert!(parse_origin(bad).is_err(), "{bad}");
        }
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    #[test]
    fn a_display_counts_only_if_it_answers() {
        // A display number nothing listens on: neither its socket nor its TCP port answers.
        assert!(!x_answers(":4093"));
        assert!(!x_answers("127.0.0.1:4093"));
        assert!(!x_answers("nonsense"));
        let dir = std::env::temp_dir().join(format!("huddle-wl-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        assert!(!wayland_answers("wayland-9", Some(&dir)));
        let _l = std::os::unix::net::UnixListener::bind(dir.join("wayland-9")).unwrap();
        assert!(wayland_answers("wayland-9", Some(&dir)));
        let tcp = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let p = tcp.local_addr().unwrap().port();
        if p > 6000 {
            assert!(x_answers(&format!("127.0.0.1:{}", p - 6000)));
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn state_never_goes_in_a_checkout_and_ignores_itself() {
        let root = std::env::temp_dir().join(format!("huddle-ws-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let repo = root.join("repo");
        std::fs::create_dir_all(repo.join(".git")).unwrap();
        assert_eq!(checkout_above(&repo.join("deep/.huddle")), Some(repo.clone()));
        assert_eq!(checkout_above(&root.join("beside/.huddle")), None);
        let dir = root.join("kept/.huddle");
        std::fs::create_dir_all(&dir).unwrap();
        #[cfg(unix)]
        crate::util::chmod(&dir, 0o755).unwrap();
        prepare(&dir).unwrap();
        assert_eq!(std::fs::read_to_string(dir.join(".gitignore")).unwrap(), "*\n");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(std::fs::metadata(&dir).unwrap().permissions().mode() & 0o777, 0o700);
        }
        let _ = std::fs::remove_dir_all(&root);
    }

    #[cfg(unix)]
    #[test]
    fn the_home_is_linked_to_where_state_survives_and_never_merged() {
        let root = std::env::temp_dir().join(format!("huddle-link-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let (home, kept, other) = (root.join("h/.huddle"), root.join("kept"), root.join("other"));
        std::fs::create_dir_all(&kept).unwrap();
        link(&home, &kept).unwrap();
        assert_eq!(std::fs::read_link(&home).unwrap(), kept);
        link(&home, &kept).unwrap();
        let e = link(&home, &other).unwrap_err().to_string();
        assert!(e.contains("points at") && e.contains("rm "), "{e}");
        std::fs::remove_file(&home).unwrap();
        std::fs::create_dir_all(&home).unwrap();
        link(&home, &kept).unwrap();
        assert!(std::fs::symlink_metadata(&home).unwrap().file_type().is_symlink());
        std::fs::remove_file(&home).unwrap();
        std::fs::create_dir_all(&home).unwrap();
        std::fs::write(home.join("machine.key"), [0u8; 32]).unwrap();
        let e = link(&home, &kept).unwrap_err().to_string();
        assert!(e.contains("a folder of its own with a Huddle identity") && e.contains("never merges"), "{e}");
        assert!(home.join("machine.key").exists());
        let _ = std::fs::remove_dir_all(&root);
    }
}
