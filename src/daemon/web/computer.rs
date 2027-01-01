//! The page's routes for this computer (see DESIGN.md, "The page's actions"): the agents found here and connecting
//! them (the code `huddle setup` runs, `setup::apply`), the settings of config.toml (`settings`), folders kept off
//! the network (`config::set_folder`, as `huddle folder`), what history keeps, and health (`doctor::sections`, as
//! `huddle doctor`) with what of it can be put right.
//!
//! Connecting an agent and every setting that shows teammates more go through Huddle's window, one window for all the
//! additions of one request; the rest happens at once. Settings the daemon reads only at start, and folder changes,
//! restart it (the page comes back, see "Restart" in `web`); a restart that would end a live session is refused until
//! the page says to go ahead (`end_live`).

use super::actions::{and_list, page_text, parse};
use super::*;
use crate::{
    config::Config,
    proto::{RelayChoice, RelaySet},
    settings, util,
};
use std::collections::BTreeMap;

/// What finding the agents and checking their files gave, kept for `AGENTS_KEPT`: it reads many files and the page asks
/// for it on every open, before its first drawing. A change from the page (connect, disconnect, take off) forgets it.
type AgentsSeen = (Vec<crate::setup::Found>, (Vec<crate::setup::AgentChecks>, Vec<&'static str>));
static AGENTS_SEEN: std::sync::Mutex<Option<(std::time::Instant, AgentsSeen)>> = std::sync::Mutex::new(None);
const AGENTS_KEPT: std::time::Duration = std::time::Duration::from_secs(10);
pub(in crate::daemon) fn agents_forget() {
    *AGENTS_SEEN.lock().unwrap() = None;
}

/// `setup::apply_in` for connecting, on a thread of its own: it runs the agents' own programs, each of which can take a
/// second or more, and what the page is told meanwhile (the window was answered) must not wait for them.
async fn apply_apart(
    exe: &std::path::Path,
    ids: &[&'static str],
    on: Option<bool>,
    dry: bool,
) -> Result<crate::setup::Applied> {
    let (exe, ids, rt) = (exe.to_path_buf(), ids.to_vec(), tokio::runtime::Handle::current());
    let running = super::super::running();
    Ok(tokio::task::spawn_blocking(move || rt.block_on(crate::setup::apply_in(&exe, &ids, &[], on, dry, running)))
        .await?)
}

/// How far back the page shows the days an agent's sessions ran (a choice, the design's 14 days).
const AGENT_DAYS: i64 = 14;

/// Where each daemon's health check for its page is while it runs (by the daemon's address, as one process may run
/// more than one in tests): steps done, steps in all (0 while not yet known), and the question it is on.
static CHECKING: std::sync::LazyLock<crate::locks::Mutex<HashMap<usize, Step>>> =
    std::sync::LazyLock::new(Default::default);

/// Steps done, steps in all, and the question the check is on.
type Step = (usize, usize, String);

/// Takes the daemon's health check off `CHECKING` when it ends, or when the page stops waiting for it.
struct Checking(usize);

impl Checking {
    fn set(&self, f: impl FnOnce(&mut Step)) {
        let mut all = CHECKING.lock().unwrap_or_else(|e| e.into_inner());
        f(all.entry(self.0).or_default());
    }
}

impl Drop for Checking {
    fn drop(&mut self) {
        CHECKING.lock().unwrap_or_else(|e| e.into_inner()).remove(&self.0);
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct AgentsBody {
    /// Agents to connect, by `setup`'s ids (`claude`, `codex`): through the window.
    #[serde(default)]
    connect: Vec<String>,
    /// Agents to take Huddle out of: at once.
    #[serde(default)]
    disconnect: Vec<String>,
    /// Keep Huddle running in the background (the login service, and Huddle in the person's applications): through
    /// the same window. `false`: Huddle no longer starts at login, at once; the daemon running now runs on.
    #[serde(default)]
    service: Option<bool>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SettingsBody {
    changes: serde_json::Map<String, Value>,
    #[serde(default)]
    end_live: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct FolderBody {
    folder: String,
    off: bool,
    #[serde(default)]
    end_live: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RelayBody {
    relay: RelayPick,
    /// The page also says the address by itself, as Huddles before the relay choice took it.
    #[serde(default)]
    #[allow(dead_code)]
    url: Option<String>,
    #[serde(default)]
    end_live: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RelayTestBody {
    url: String,
}

/// The relay choice as the page sends it: this computer at the address teammates reach it at, a server of the team's
/// own, or none yet.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
pub(super) enum RelayPick {
    Here { address: String },
    Own { url: String },
    None {},
}

impl RelayPick {
    /// Whether what was typed may be an address at all.
    pub(super) fn fits(&self) -> bool {
        match self {
            RelayPick::Here { address: s } | RelayPick::Own { url: s } => {
                !s.is_empty() && s.len() <= 2000 && util::one_line(s, 2000) == *s
            }
            RelayPick::None {} => true,
        }
    }

    /// The choice as the daemon takes it, and the address of a relay on this computer.
    pub(super) fn parts(self) -> (RelaySet, Option<String>) {
        match self {
            RelayPick::Here { address } => (RelayChoice::Direct.into(), Some(address)),
            RelayPick::Own { url } => (RelayChoice::Own { url: with_scheme(&url) }.into(), None),
            RelayPick::None {} => (RelayChoice::Direct.into(), None),
        }
    }
}

/// A relay's address as typed: a name alone is taken as https, which a server of one's own should have; a number, which
/// rarely has a certificate, as http.
fn with_scheme(typed: &str) -> String {
    let t = typed.trim();
    if t.contains("://") {
        return t.to_string();
    }
    let host = t.trim_end_matches('/');
    let number = host.parse::<std::net::SocketAddr>().is_ok() || host.parse::<std::net::Ipv4Addr>().is_ok();
    format!("{}://{t}", if number { "http" } else { "https" })
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NewSessionBody {
    /// The folder to start it in, full or from `~`.
    folder: String,
    /// The permission mode to start it in; None: the one the last was in, or the person's own settings name.
    #[serde(default)]
    mode: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Nothing {}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RepairBody {
    /// From `GET /api/health`'s `repairs`: `agents`, `gate`.
    repairs: Vec<String>,
}

/// The activity log's name for an agent `setup` calls `id`.
fn activity_agent(id: &str) -> &str {
    match id {
        "claude" => crate::agent::CLAUDE_CODE,
        other => other,
    }
}

/// One agent's health for its row on This computer (`agent_health`): what came last and when, whether it came before
/// Huddle last started, its sessions with Huddle's MCP server now, and the one next step. Event kinds, times and counts
/// only; this page is this computer's own.
fn health_json(h: &crate::agent_health::Health) -> Value {
    let state = |what: &str| h.checks.iter().find(|c| c.what == what).map(|c| state_word(c.state));
    json!({
        "last": h.last.as_ref().map(|l| json!({ "event": l.event, "at": l.at, "before_start": !l.live })),
        "started_at": h.started_at,
        "connected": h.reach.connected,
        "since": h.reach.since,
        "hooks_only": h.reach.hooks_only,
        "trusted": state("folder trusted").or_else(|| state("hooks trusted in Codex")),
        "program": h.program,
        "next": h.next.word(),
    })
}

fn state_word(s: crate::doctor::State) -> &'static str {
    match s {
        crate::doctor::State::Ok => "ok",
        crate::doctor::State::Problem => "problem",
        crate::doctor::State::Unknown => "unknown",
        crate::doctor::State::Info => "info",
    }
}

/// What keeping Huddle running in the background does on this system, for the window.
fn service_words() -> &'static str {
    if cfg!(target_os = "macos") {
        "Keep Huddle running: it then starts when you log in, as a launchd agent in ~/Library/LaunchAgents, and starts \
         again if it stops, with its menu bar icon unless that is turned off. Huddle is also put in your Applications \
         folder, to open this page. The Huddle running now carries on; the service's takes over when it stops."
    } else if cfg!(windows) {
        "Keep Huddle running: it then starts when you log in, from an entry in your account's Run key, and Huddle is \
         put in your Start menu, to open this page. The Huddle running now carries on."
    } else {
        "Keep Huddle running: it then starts when you log in, as a systemd user service, and starts again if it stops. \
         Huddle also asks the system to keep it running after you log out (loginctl enable-linger), which some systems \
         refuse. Huddle is put in your applications, to open this page. The Huddle running now carries on; the \
         service's takes over when it stops."
    }
}

/// "updated ~/.claude/settings.json" as a dry run says it: what will change.
fn will(line: &str) -> String {
    match line.strip_prefix("updated ") {
        Some(path) => format!("{path} changes"),
        None => line.to_string(),
    }
}

impl Daemon {
    pub(super) async fn web_computer_get(
        self: &Arc<Self>,
        path: &str,
        q: &HashMap<String, String>,
    ) -> Option<Response> {
        let r = |v: Result<Value>| match v {
            Ok(v) => reply_json(v),
            Err(e) => said_no(e),
        };
        Some(match path {
            // each agent's problems are the health checks' own lines (`web/words.rs`)
            "/api/agents" => {
                // The person came back to a page that offers to connect them: looked at again, not as kept.
                if q.contains_key("again") {
                    agents_forget();
                }
                r(self.page_agents().await.map(words::page_words_deep))
            }
            "/api/settings" => reply_json(self.page_settings()),
            "/api/folders" => reply_json(self.page_folders()),
            "/api/history" => r(self.history_info(false).await.map(|s| json!(s))),
            "/api/health" => {
                let peer = q.get("peer").filter(|p| !p.is_empty() && p.len() <= 200).cloned();
                reply_json(words::health_words(self.page_health(peer).await))
            }
            // while agents are being connected: how far each is
            "/api/agents/progress" => reply_json(crate::setup::connecting_now()),
            // while a check runs: how far it is ("6 of 12") and what it asks now; `{}` when none runs
            "/api/health/progress" => {
                let at = CHECKING.lock().unwrap_or_else(|e| e.into_inner()).get(&(Arc::as_ptr(self) as usize)).cloned();
                reply_json(match at {
                    Some((done, all, now)) => json!({ "done": done, "all": all, "now": now }),
                    None => json!({}),
                })
            }
            _ => return None,
        })
    }

    pub(super) async fn web_computer_post(
        self: &Arc<Self>,
        token: &str,
        conn: u64,
        path: &str,
        body: &[u8],
    ) -> Option<Response> {
        macro_rules! body {
            ($t:ty) => {
                match parse::<$t>(body) {
                    Some(b) => b,
                    None => return Some(refuse(StatusCode::BAD_REQUEST)),
                }
            };
        }
        Some(match path {
            "/api/agents" => {
                let b = body!(AgentsBody);
                if b.connect.len() + b.disconnect.len() > 64 {
                    return Some(refuse(StatusCode::BAD_REQUEST));
                }
                let r = self.page_agents_change(b.connect, b.disconnect, b.service).await;
                agents_forget();
                r
            }
            "/api/agents/take-off" => {
                body!(Nothing);
                let r = self.page_take_off().await;
                agents_forget();
                r
            }
            "/api/settings" => {
                let b = body!(SettingsBody);
                if b.changes.is_empty() || b.changes.len() > settings::MAX_CHANGES {
                    return Some(refuse(StatusCode::BAD_REQUEST));
                }
                self.page_settings_change(token, b.changes, b.end_live)
            }
            "/api/folders" => {
                let b = body!(FolderBody);
                if b.folder.is_empty() || b.folder.len() > 4096 || util::one_line(&b.folder, 4096) != b.folder {
                    return Some(refuse(StatusCode::BAD_REQUEST));
                }
                self.page_folder(token, &b.folder, b.off, b.end_live)
            }
            "/api/relay" => {
                let b = body!(RelayBody);
                if !b.relay.fits() {
                    return Some(refuse(StatusCode::BAD_REQUEST));
                }
                if let Some(r) = self.live_would_end(b.end_live) {
                    return Some(r);
                }
                match self.relay_window(b.relay) {
                    Ok(c) => reply_json(json!({ "confirm": c })),
                    Err(e) => said_no(e),
                }
            }
            "/api/relay/test" => {
                let b = body!(RelayTestBody);
                if !(RelayPick::Own { url: b.url.clone() }).fits() {
                    return Some(refuse(StatusCode::BAD_REQUEST));
                }
                self.relay_test(&with_scheme(&b.url)).await
            }
            "/api/sessions/new" => {
                let b = body!(NewSessionBody);
                if b.folder.is_empty() || b.folder.len() > 4096 || util::one_line(&b.folder, 4096) != b.folder {
                    return Some(refuse(StatusCode::BAD_REQUEST));
                }
                // As `/api/start`: the daemon's own environment, less what ties a process to another session.
                let program = self.agent_bin("claude").map(|p| p.display().to_string());
                let env: Vec<(String, String)> = std::env::vars().collect();
                match self.live_start_new(Some(conn), &b.folder, env, program, b.mode).await {
                    Ok(c) => reply_json(json!({ "confirm": c })),
                    Err(e) => said_no(e),
                }
            }
            "/api/history/clear" => {
                body!(Nothing);
                match self.history_info(true).await {
                    Ok(s) => reply_json(json!({ "said": "Deleted what was kept.", "history": s })),
                    Err(e) => said_no(e),
                }
            }
            "/api/health/repair" => {
                let b = body!(RepairBody);
                self.page_repair(&b.repairs).await
            }
            _ => return None,
        })
    }

    /// `GET /api/agents`: each agent found here, whether Huddle is connected to it and whether its setup is finished
    /// (no problem in the checks `huddle doctor` runs on its files), when its sessions here started in the last 14
    /// days (from the activity log), each session's first and last event and its prompts (`spans`), when Huddle was
    /// connected to it (where Huddle kept that), and its last hook event; the agents not found; whether the login
    /// service is installed.
    async fn page_agents(self: &Arc<Self>) -> Result<Value> {
        let kept =
            AGENTS_SEEN.lock().unwrap().as_ref().filter(|(at, _)| at.elapsed() < AGENTS_KEPT).map(|(_, v)| v.clone());
        let (found, checks) = match kept {
            Some(v) => v,
            None => {
                let exe = crate::setup::exe()?;
                let v = tokio::task::spawn_blocking(move || {
                    (crate::setup::detect(&exe), crate::setup::agent_checks(&exe, false))
                })
                .await?;
                *AGENTS_SEEN.lock().unwrap() = Some((std::time::Instant::now(), v.clone()));
                v
            }
        };
        let since = util::now_ms() - AGENT_DAYS * 86_400_000;
        let starts = self
            .inner
            .lock()
            .unwrap()
            .store
            .activity_session_starts(&self.key.public().to_string(), since)
            .unwrap_or_default();
        let spans = self
            .inner
            .lock()
            .unwrap()
            .store
            .activity_session_spans(&self.key.public().to_string(), since)
            .unwrap_or_default();
        let connected = crate::setup::connected_times();
        let hooks = self.hooks_known();
        let reach = self.agents_reach();
        let started_at = self.started_at();
        let seen = crate::agent_health::Seen { hooks: &hooks, reach: &reach, started_at: Some(started_at) };
        let now = util::now_ms();
        // each agent's checks again, with what the daemon saw of it (`agent_health`): for the sentence on its row
        let health: Vec<crate::agent_health::Health> = crate::agent_health::all(
            checks
                .0
                .iter()
                .map(|a| crate::setup::AgentChecks { id: a.id, name: a.name, checks: a.checks.clone() })
                .collect(),
            Some(&seen),
            now,
        );
        let agents: Vec<Value> = found
            .iter()
            .map(|f| {
                let problems: Vec<Value> = checks
                    .0
                    .iter()
                    .filter(|a| a.id == f.id)
                    .flat_map(|a| &a.checks)
                    .filter(|c| c.state == crate::doctor::State::Problem)
                    .map(|c| json!({ "what": c.what, "detail": c.detail, "todo": c.todo }))
                    .collect();
                let name = activity_agent(f.id);
                json!({
                    "id": f.id,
                    "name": f.name,
                    "hint": f.hint,
                    "connected": f.wired,
                    "finished": f.wired && problems.is_empty(),
                    "problems": problems,
                    "sessions": starts.iter().filter(|(a, _)| a == name).map(|(_, at)| at).collect::<Vec<_>>(),
                    "spans": spans.iter().filter(|s| s.agent == name).map(|s| json!({
                        "start": s.start, "last": s.last, "ended": s.ended, "turns": s.turns,
                    })).collect::<Vec<_>>(),
                    "connected_at": connected.get(f.id).filter(|_| f.wired),
                    "last_hook": hooks.iter().find(|h| h.agent == name).map(|h| h.at),
                    // Claude Code's sessions open now (its registry): those started before it was connected get
                    // Huddle once restarted. Unknown for the other agents.
                    "open": (f.id == "claude").then(|| crate::claude::scan().len()),
                    "health": health.iter().find(|h| h.id == Some(f.id)).map(health_json),
                })
            })
            .collect();
        Ok(json!({
            "agents": agents,
            // One whose sessions reach Huddle runs here, whatever its program or settings folder is called.
            // with where Huddle looked for each (an older page reads `name` of an object as well as a bare name)
            "not_found": checks.1.iter().filter(|n| !hooks.iter().any(|h| crate::agent::display_name(&h.agent) == **n))
                .map(|n| json!({ "name": n, "looked": crate::setup::looked_for(n) }))
                .collect::<Vec<_>>(),
            "service": crate::setup::service_installed(),
            // started by a workspace's start (`huddle up` ran here), which needs no login service
            "workspace": crate::workspace::record().is_some(),
            "since": since,
            // the permission mode a new session starts in unless another is chosen
            "mode": self.new_session_mode(),
        }))
    }

    /// `POST /api/agents`: taking Huddle out of agents happens at once; connecting goes through one window that lists
    /// every agent and the files each changes, found by a dry run of the same code.
    async fn page_agents_change(
        self: &Arc<Self>,
        connect: Vec<String>,
        disconnect: Vec<String>,
        service: Option<bool>,
    ) -> Response {
        let exe = match crate::setup::exe() {
            Ok(e) => e,
            Err(e) => return said_no(e),
        };
        let known: Vec<&'static str> = {
            let exe = exe.clone();
            tokio::task::spawn_blocking(move || crate::setup::detect(&exe).iter().map(|f| f.id).collect())
                .await
                .unwrap_or_default()
        };
        let pick = |ids: &[String]| -> Result<Vec<&'static str>> {
            ids.iter()
                .map(|i| {
                    known
                        .iter()
                        .copied()
                        .find(|k| *k == i)
                        .ok_or_else(|| anyhow!("{} is not an agent found on this computer", util::one_line(i, 64)))
                })
                .collect()
        };
        let (connect, disconnect) = match (pick(&connect), pick(&disconnect)) {
            (Ok(c), Ok(d)) => (c, d),
            (Err(e), _) | (_, Err(e)) => return said_no(e),
        };
        if service.is_some() && crate::paths::env_var_os("NO_SERVICE").is_some() {
            return said_no(anyhow!("This Huddle is set not to touch the login service (HUDDLE_NO_SERVICE)."));
        }
        let mut out = json!({});
        let off = service == Some(false);
        if !disconnect.is_empty() || off {
            let did =
                crate::setup::apply_in(&exe, &[], &disconnect, off.then_some(false), false, super::super::running())
                    .await;
            out["said"] = json!(did.lines);
            out["notes"] = json!(did.notes);
            if let Some(e) = did.service_error {
                out["error"] = json!(e);
            }
        }
        if !connect.is_empty() || service == Some(true) {
            match self.connect_window(exe, connect, service == Some(true)).await {
                Ok((c, will)) => {
                    out["confirm"] = json!(c);
                    out["will"] = will;
                }
                Err(e) => out["error"] = json!(format!("{e:#}")),
            }
        }
        if out.as_object().is_some_and(|o| o.is_empty()) {
            return said_no(anyhow!("Nothing to change."));
        }
        reply_json(out)
    }

    /// The window for connecting agents and keeping Huddle running: what each does, and each file that changes, as a
    /// dry run of the same code finds them. Also returned for the page, which lists them beside the window's code:
    /// `{changes: [{agent, files}], notes}`.
    async fn connect_window(
        self: &Arc<Self>,
        exe: std::path::PathBuf,
        ids: Vec<&'static str>,
        service: bool,
    ) -> Result<(ConfirmStarted, Value)> {
        let on = service.then_some(true);
        let dry = apply_apart(&exe, &ids, on, true).await?;
        if let Some(e) = &dry.service_error {
            bail!("Huddle cannot run in the background here: {e}");
        }
        if service && crate::setup::service_installed() && ids.is_empty() && dry.changes.is_empty() {
            bail!("Huddle already runs in the background here.");
        }
        let names: Vec<String> = dry.agents.iter().map(|n| n.to_string()).collect();
        if names.is_empty() && !service {
            let no: Vec<String> = dry.failed.iter().map(|(n, why)| format!("{n} was not connected: {why}.")).collect();
            if no.is_empty() {
                bail!("None of these agents is on this computer any more.");
            }
            bail!("{}", no.join(" "));
        }
        let title = match (names.is_empty(), service) {
            (false, false) => format!("Connect {} to Huddle", and_list(&names)),
            (true, _) => "Keep Huddle running in the background".to_string(),
            (false, true) => format!("Connect {} to Huddle, and keep Huddle running", and_list(&names)),
        };
        let mut lines = Vec::new();
        if !names.is_empty() {
            lines.push(self.connect_words(&names));
        }
        if service {
            lines.push(service_words().to_string());
        }
        for (agent, changes) in &dry.changes {
            if !changes.is_empty() {
                lines.push(format!("{agent}: {}.", changes.iter().map(|l| will(l)).collect::<Vec<_>>().join("; ")));
            }
        }
        for n in &dry.notes {
            lines.push(n.clone());
        }
        let text = page_text(title, &lines);
        let will = json!({
            "changes": dry.changes.iter().filter(|(_, c)| !c.is_empty()).map(|(agent, c)| json!({
                "agent": agent,
                "files": c.iter().map(|l| l.strip_prefix("updated ").unwrap_or(l)).collect::<Vec<_>>(),
            })).collect::<Vec<_>>(),
            "notes": dry.notes,
        });
        let started = self.begin_confirm_async(
            text,
            Box::new(move |_d| {
                Box::pin(async move {
                    // The window listed each change a dry run found. Files changed while it was open could make the
                    // run change more than it said: then nothing is done, and the page asks again.
                    crate::setup::connecting(&ids);
                    let again = apply_apart(&exe, &ids, on, true).await?;
                    if again.changes != dry.changes || again.notes != dry.notes {
                        bail!(
                            "Nothing was changed: the files to change are not the ones the window listed any more. Ask \
                             again to see what connecting changes now."
                        );
                    }
                    let did = apply_apart(&exe, &ids, on, false).await?;
                    // What the page is told next is what is true now, not what was kept from before.
                    agents_forget();
                    let mut said = did.lines.join("\n");
                    if !did.notes.is_empty() {
                        said.push_str(&format!("\n{}", did.notes.join("\n")));
                    }
                    Ok(said)
                })
            }),
        )?;
        Ok((started, will))
    }

    /// What connecting agents does, for the window.
    fn connect_words(&self, names: &[String]) -> String {
        let cfg = self.cfg();
        let delivery = match cfg.inbound.default {
            crate::config::Policy::Accept => "delivered at once",
            crate::config::Policy::Hold => "held until you pass them on",
            crate::config::Policy::Refuse => "refused",
        };
        format!(
            "Connect {} to Huddle. {} sessions on this computer are then shown to the people in your projects whose \
             repositories they work in, with what they are doing{}. Teammates' agents in those projects can message \
             them; such messages are {delivery}.",
            and_list(names),
            if names.len() == 1 { "Its" } else { "Their" },
            if cfg.activity.capture { ", and what they do (tools and files, never their text)" } else { "" },
        )
    }

    /// `POST /api/agents/take-off`: what `huddle setup --remove` does, at once. Huddle comes out of every agent here
    /// and the gate's entries out of their settings before the reply; once the reply has gone, the app entry, the
    /// copy of the program setup made and the login service go, and this daemon stops, so the page closes. The team
    /// stays on this computer: setting Huddle up again brings it back as it was.
    async fn page_take_off(self: &Arc<Self>) -> Response {
        let exe = match crate::setup::exe() {
            Ok(e) => e,
            Err(e) => return said_no(e),
        };
        let ids = {
            let exe = exe.clone();
            tokio::task::spawn_blocking(move || crate::setup::to_take_off(&crate::setup::detect(&exe)))
                .await
                .unwrap_or_default()
        };
        let did = crate::setup::apply(&exe, &[], &ids, None, false).await;
        let gate = {
            let exe = exe.clone();
            tokio::task::spawn_blocking(move || crate::setup::write_gate(&exe, None, false)).await
        };
        let gate = match gate {
            Ok(Ok(l)) => l,
            Ok(Err(e)) => vec![format!("approval gate: skipped ({e:#})")],
            Err(e) => vec![format!("approval gate: skipped ({e})")],
        };
        let this = self.clone();
        tokio::spawn(async move {
            // The reply goes out first.
            tokio::time::sleep(super::HAND_OVER_WAIT).await;
            for l in crate::setup::take_off_rest(false) {
                super::super::log(&format!("take off: {l}"));
            }
            // As `setup --remove`: the service's daemon stops with its service (this one, when the service started it).
            let out = crate::setup::apply(&exe, &[], &[], Some(false), false).await;
            for l in out.lines.iter().chain(&out.notes) {
                super::super::log(&format!("take off: {l}"));
            }
            this.exit_soon();
        });
        reply_json(json!({
            "said": did.lines,
            "gate": gate,
            "notes": did.notes,
            "stopping": true,
            "next": "Huddle's app entry and its login service go now, and Huddle stops here, so this page closes. \
                     Your team stays on this computer: setting Huddle up again brings it back as it was.",
        }))
    }

    /// `GET /api/settings`: each setting as config.toml has it now, which ones take a restart, and which of those
    /// differ from what this daemon runs with (changed in the file since it started).
    fn page_settings(&self) -> Value {
        let saved = Config::load();
        let running = self.cfg();
        let values = settings::values(&saved);
        let pending: Vec<&str> = settings::SETTINGS
            .iter()
            .filter(|s| s.restart && settings::value(&saved, s.key) != settings::value(&running, s.key))
            .map(|s| s.key)
            .collect();
        let restart: Vec<&str> = settings::SETTINGS.iter().filter(|s| s.restart).map(|s| s.key).collect();
        json!({
            "values": values,
            "defaults": settings::values(&Config::default()),
            "restart": restart,
            "pending_restart": pending,
            "warning": saved.warning(),
            "menu_bar": cfg!(target_os = "macos"),
            "file": util::tilde(&crate::paths::config().display().to_string()),
        })
    }

    /// `POST /api/settings`: each change is checked first, all or nothing. Those that show teammates less, or change
    /// nothing for them, are written at once; those that show them more go through one window that lists them. A
    /// change the daemon reads only at start restarts it.
    fn page_settings_change(
        self: &Arc<Self>,
        token: &str,
        changes: serde_json::Map<String, Value>,
        end_live: bool,
    ) -> Response {
        let now = Config::load();
        if let Some(w) = now.warning() {
            return said_no(anyhow!(w));
        }
        let mut checked = Vec::new();
        for (k, v) in &changes {
            match settings::check(&now, k, v) {
                Ok(c) => checked.push(c),
                Err(e) => return said_no(e),
            }
        }
        let (more, less): (Vec<_>, Vec<_>) = checked.into_iter().partition(|c| c.raises);
        let restart_now = less.iter().any(|c| settings::needs_restart(&c.key));
        let restart_later = more.iter().any(|c| settings::needs_restart(&c.key));
        // A restart now would close the window the rest needs before the person answers it.
        if restart_now && !more.is_empty() {
            return said_no(anyhow!(
                "Nothing was changed: {} restart Huddle at once, and {} need Huddle's window. Change them one after \
                 the other.",
                and_list(
                    &less.iter().filter(|c| settings::needs_restart(&c.key)).map(|c| c.key.clone()).collect::<Vec<_>>()
                ),
                and_list(&more.iter().map(|c| c.key.clone()).collect::<Vec<_>>()),
            ));
        }
        if (restart_now || restart_later)
            && let Some(r) = self.live_would_end(end_live)
        {
            return r;
        }
        let mut out = json!({});
        if !less.is_empty() {
            if let Err(e) = self.settings_apply(&less) {
                return said_no(e);
            }
            out["said"] = json!(less.iter().map(|c| c.said.clone()).collect::<Vec<_>>());
            if restart_now {
                self.restart_soon();
                out["restart"] = json!(self.web_bye(token));
            }
        }
        if !more.is_empty() {
            let mut lines: Vec<String> = more.iter().map(|c| c.said.clone()).collect();
            if restart_later {
                lines.push(
                    "Huddle restarts on this computer for this, which ends sessions running live here and sessions \
                     here that teammates joined."
                        .into(),
                );
            }
            let text = page_text("Show teammates more".into(), &lines);
            let r = self.begin_confirm_here(
                text,
                Box::new(move |d| {
                    d.settings_apply(&more)?;
                    if restart_later {
                        d.restart_soon();
                        return Ok(format!("{} Huddle is restarting.", lines.join(" ")));
                    }
                    Ok(lines.join(" "))
                }),
            );
            match r {
                Ok(c) => out["confirm"] = json!(c),
                Err(e) => out["error"] = json!(format!("{e:#}")),
            }
        }
        reply_json(out)
    }

    /// Writes `changes` into config.toml and takes in at once what the daemon reads where it uses it.
    fn settings_apply(&self, changes: &[settings::Change]) -> Result<()> {
        settings::write(changes)?;
        let new = Config::load();
        if let Some(w) = new.warning() {
            bail!(w);
        }
        self.cfg_swap(self.cfg().with_live_from(&new));
        // Teammates' machines are told what this one does with their messages (`Presence::inbound`).
        if changes.iter().any(|c| c.key.starts_with("inbound.")) {
            self.presence_changed();
        }
        super::super::log(&format!(
            "settings changed from the page: {}",
            changes.iter().map(|c| c.key.as_str()).collect::<Vec<_>>().join(", ")
        ));
        Ok(())
    }

    /// `POST /api/relay/test`: whether the relay at `url` answers this computer and would serve the team (or, before
    /// there is one, a team started here). It changes nothing, here or at the relay.
    async fn relay_test(self: &Arc<Self>, url: &str) -> Response {
        let team = self.team_state().unwrap_or_else(|| {
            let name = "not started yet";
            crate::team::TeamState::found(name, "nobody", &self.machine, &self.key)
        });
        let key = crate::relay::team_key(&team);
        let began = std::time::Instant::now();
        // `serves`: Huddle's own relay, and whether it lets this team in; null for another relay. A relay that answered
        // never reads as one that did not.
        let tested = async {
            crate::net::relays_for(Some(url))?;
            anyhow::Ok(match crate::relay::serves(url, &team).await? {
                Some(true) => (true, Some(true), "It answered, and it serves your team.".to_string()),
                Some(false) => (
                    false,
                    Some(false),
                    format!(
                        "It answered, but it does not serve your team yet. Whoever runs it adds this team key: {key}"
                    ),
                ),
                None => {
                    crate::net::check_relay(self.key.clone(), url).await?;
                    let open =
                        "It answered. It is not Huddle's own relay, so it may carry other people's computers too.";
                    (true, None, open.to_string())
                }
            })
        };
        reply_json(match tested.await {
            Ok((ok, serves, said)) => {
                // `ms`: how long the test took, asked and answered, as the page says it ("Reached it in 38 ms").
                let ms = began.elapsed().as_millis() as u64;
                json!({ "ok": ok, "answered": true, "serves": serves, "said": said, "url": url, "key": key, "ms": ms })
            }
            Err(e) => {
                let said = format!("{e:#}");
                let why = relay_test_why(crate::net::relays_for(Some(url)).is_ok(), &said);
                let answered = matches!(why, "cert" | "tls" | "not-relay" | "other");
                json!({ "ok": false, "answered": answered, "said": said, "url": url, "key": key, "why": why })
            }
        })
    }

    /// `POST /api/relay`: which relay the whole team goes through when two computers cannot reach each other
    /// directly. It gives no one rights, but moves every teammate's traffic, and the relay learns who is in the team,
    /// so it goes through the window; then `huddle relay`'s own code, which restarts Huddle.
    fn relay_window(self: &Arc<Self>, pick: RelayPick) -> Result<ConfirmStarted> {
        let team = self.team_state().ok_or_else(|| anyhow!("This computer is in no team yet."))?;
        let (relays, here) = pick.parts();
        let url = relays.choice.url().map(String::from);
        if here.is_none() && team.meta.body.relay == url {
            bail!(if url.is_some() { "The team uses that relay already." } else { "The team has no relay now." });
        }
        let mut text =
            self.relay_text(&team, here.as_deref(), url.as_deref(), crate::daemon::confirm::ON_THE_PAGE.into());
        text.body = format!("{}\n\n{}", text.body, super::actions::ONLY_IF);
        self.begin_confirm_async(
            text,
            Box::new(move |d| {
                Box::pin(async move {
                    match here {
                        Some(address) => d.relay_here(&address).await,
                        None => d.set_relay(relays).await,
                    }
                })
            }),
        )
    }

    /// `GET /api/folders`: the folders kept off the network, and the folders this computer's sessions ran in (to
    /// choose from: a browser does not give a page the path of a folder it picks).
    pub(super) fn page_folders(&self) -> Value {
        let saved = Config::load();
        let off: Vec<&String> = saved.folders.iter().filter(|(_, v)| *v == "off").map(|(k, _)| k).collect();
        let mut ran: Vec<String> = self
            .inner
            .lock()
            .unwrap()
            .store
            .sessions()
            .unwrap_or_default()
            .into_iter()
            .filter(|s| !s.mailbox && !s.cwd.is_empty())
            .map(|s| util::tilde(&s.cwd))
            .collect();
        ran.sort();
        ran.dedup();
        // Each of those folders with its sessions' starts over the days `/api/agents` covers, from the activity log.
        let since = util::now_ms() - AGENT_DAYS * 86_400_000;
        let starts = self
            .inner
            .lock()
            .unwrap()
            .store
            .activity_starts_by_folder(&self.key.public().to_string(), since)
            .unwrap_or_default();
        // `ends`, beside `sessions`: each session's last event, so the page draws a past session as long as it ran.
        type Ran = (Option<String>, Vec<i64>, Vec<i64>);
        let mut by: BTreeMap<String, Ran> = ran.iter().map(|f| (f.clone(), (None, Vec::new(), Vec::new()))).collect();
        for (cwd, repo, at, last) in starts {
            let e = by.entry(util::tilde(&cwd)).or_default();
            if repo.is_some() {
                e.0 = repo;
            }
            e.1.push(at);
            e.2.push(last);
        }
        let rows: Vec<Value> = by
            .into_iter()
            .map(|(folder, (repo, sessions, ends))| {
                json!({ "folder": folder, "repo": repo, "sessions": sessions, "ends": ends })
            })
            .collect();
        json!({ "off": off, "sessions_ran_in": ran, "odd": saved.odd_folders(), "ran": rows, "since": since })
    }

    /// `POST /api/folders`: a folder off is at once; on again goes through the window. Either restarts Huddle, as
    /// `huddle folder` does (the same `config::set_folder`).
    fn page_folder(self: &Arc<Self>, token: &str, folder: &str, off: bool, end_live: bool) -> Response {
        if let Some(r) = self.live_would_end(end_live) {
            return r;
        }
        if off {
            return match crate::config::set_folder(folder, true) {
                Ok((name, changed)) => {
                    if !changed {
                        return reply_json(
                            json!({ "said": format!("Sessions in {name} were off the network already.") }),
                        );
                    }
                    self.restart_soon();
                    reply_json(json!({
                        "said": format!("Sessions in {name} stay off the network. Huddle restarts for this."),
                        "restart": self.web_bye(token),
                    }))
                }
                Err(e) => said_no(e),
            };
        }
        let Some(entry) = crate::config::off_by(folder) else {
            return said_no(anyhow!("{} is not kept off the network.", util::one_line(folder, 200)));
        };
        let lines = vec![
            format!(
                "Sessions in {entry} are on the network again: shown to the people in your projects whose \
                 repositories they work in, and their agents can message them."
            ),
            "Huddle restarts on this computer for this, which ends sessions running live here and sessions here that \
             teammates joined."
                .into(),
        ];
        let text = page_text(format!("Put {entry} back on the network"), &lines);
        let r = self.begin_confirm_here(
            text,
            Box::new(move |d| {
                let (name, changed) = crate::config::set_folder(&entry, false)?;
                if changed {
                    d.restart_soon();
                    Ok(format!("Sessions in {name} are on the network again. Huddle is restarting."))
                } else {
                    Ok(format!("Sessions in {name} were on the network already."))
                }
            }),
        );
        match r {
            Ok(c) => reply_json(json!({ "confirm": c })),
            Err(e) => said_no(e),
        }
    }

    /// `GET /api/health`: the checks `huddle doctor` runs (the same code, given this daemon's own answer), the report
    /// as `doctor --report` writes it (for "save the report"), and what of it the page can put right.
    async fn page_health(self: &Arc<Self>, peer: Option<String>) -> Value {
        let at = Checking(Arc::as_ptr(self) as usize);
        // reaching one person's computers comes first, and takes as long as the slowest of them
        let first = match &peer {
            Some(p) => {
                let (person, machine) = p.split_once('/').map_or((p.as_str(), None), |(a, b)| (a, Some(b)));
                let theirs: Vec<String> = self
                    .machines()
                    .into_iter()
                    .filter(|m| !m.is_me && m.person == person && machine.is_none_or(|x| x == m.machine))
                    .map(|m| m.machine)
                    .collect();
                format!(
                    "can this computer reach {}?",
                    if theirs.is_empty() { format!("{person}\u{2019}s computers") } else { and_list(&theirs) }
                )
            }
            None => "is Huddle running here?".into(),
        };
        at.set(|c| *c = (0, 0, first));
        let info = self.doctor(peer.clone()).await;
        let gate_bad = info
            .gate
            .iter()
            .any(|l| ["broken", "missing", "not read", "without onFailure"].iter().any(|w| l.contains(w)));
        let opts = crate::doctor::Options { report: None, peer, relays: Vec::new() };
        let daemon = crate::doctor::Daemon::Answered(Box::new(info));
        // the person's computers, reached first, are one step done
        let probed = usize::from(opts.peer.is_some());
        let all = crate::doctor::steps(&daemon, &opts) + probed;
        at.set(|c| *c = (probed, all, c.2.clone()));
        let tell = |now: Option<String>| {
            at.set(|c| match now {
                Some(q) => c.2 = q,
                None => c.0 = (c.0 + 1).min(c.1),
            })
        };
        let sections = crate::doctor::sections_told(daemon, &opts, &tell).await;
        let now = util::now_ms();
        let report = crate::doctor::report_text(&sections, now, &opts);
        let shown: Vec<Value> = sections
            .iter()
            .filter(|s| s.title != crate::doctor::WAITED)
            .map(|s| {
                json!({
                    "title": s.title,
                    "checks": s.checks.iter().map(|c| json!({
                        "state": state_word(c.state),
                        "what": c.what,
                        "detail": c.detail,
                        "todo": c.todo,
                    })).collect::<Vec<_>>(),
                })
            })
            .collect();
        let mut repairs = Vec::new();
        let agents = self.agents_to_repair().await;
        if !agents.is_empty() {
            repairs.push(json!({ "id": "agents", "agents": agents, "window": true }));
        }
        if gate_bad {
            repairs.push(json!({ "id": "gate", "window": false }));
        }
        json!({ "at": now, "sections": shown, "report": report, "repairs": repairs })
    }

    /// Agents connected to Huddle whose files the checks find a problem in: connecting them again rewrites Huddle's
    /// entries.
    async fn agents_to_repair(&self) -> Vec<&'static str> {
        let Ok(exe) = crate::setup::exe() else { return Vec::new() };
        tokio::task::spawn_blocking(move || {
            let wired: Vec<&'static str> =
                crate::setup::detect(&exe).into_iter().filter(|f| f.wired).map(|f| f.id).collect();
            let (found, _) = crate::setup::agent_checks(&exe, false);
            found
                .into_iter()
                // writing the entries again puts right what writing put wrong; whether the agent trusts Huddle's hooks
                // is the agent's own question, which connecting again does not answer
                .filter(|a| {
                    a.checks
                        .iter()
                        .any(|c| c.state == crate::doctor::State::Problem && !c.what.starts_with("hooks trusted"))
                })
                .map(|a| a.id)
                .filter(|id| wired.contains(id))
                .collect()
        })
        .await
        .unwrap_or_default()
    }

    /// `POST /api/health/repair`: the gate's entries are written as the gate needs them at once (as `huddle gate`
    /// writes them after a change); connecting agents again goes through the window, as connecting does.
    async fn page_repair(self: &Arc<Self>, repairs: &[String]) -> Response {
        let mut out = json!({});
        for r in repairs {
            match r.as_str() {
                "gate" => out["gate"] = self.gate_settled().await,
                "agents" => {
                    let ids = self.agents_to_repair().await;
                    if ids.is_empty() {
                        out["agents"] = json!("No connected agent has a problem to put right.");
                        continue;
                    }
                    let exe = match crate::setup::exe() {
                        Ok(e) => e,
                        Err(e) => return said_no(e),
                    };
                    match self.connect_window(exe, ids, false).await {
                        Ok((c, _)) => out["confirm"] = json!(c),
                        Err(e) => out["error"] = json!(format!("{e:#}")),
                    }
                }
                _ => return refuse(StatusCode::BAD_REQUEST),
            }
        }
        reply_json(out)
    }
}

/// Why a relay test failed, for the page to say in its own words: `address` (not an address), `name` (no computer has
/// that name), `nothing` (nothing listens there), `slow` (no answer in time), `cert` (it answered with a certificate
/// this computer does not trust), `tls` (something answered, not over https), `not-relay` (a server answered, and it is not a Huddle relay), `other`.
fn relay_test_why(parses: bool, said: &str) -> &'static str {
    let s = said.to_ascii_lowercase();
    if !parses {
        "address"
    } else if s.contains("certificate") {
        "cert"
    } else if s.contains("corrupt message") || s.contains("invalidcontenttype") || s.contains("tls") {
        "tls"
    } else if s.contains("timed out") || s.contains("timeout") {
        "slow"
    } else if s.contains("dns") || s.contains("lookup") || s.contains("resolve") || s.contains("name or service") {
        "name"
    } else if s.contains("refused the team's member list") {
        "not-relay"
    } else if s.starts_with(crate::proto::RELAY_UNANSWERED) {
        "nothing"
    } else {
        "other"
    }
}
