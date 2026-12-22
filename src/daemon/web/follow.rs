//! The page's routes for sessions that are not live (see DESIGN.md, "The page's actions"): what `huddle host`, `turn`,
//! `ignore`, `pass`, `take`, `resume`, `live status` and `watch` do in a terminal, for the page.
//!
//! - **Hosting** (`POST /api/host`): a session of this person's that runs in its own terminal (any agent) is hosted
//!   once the person confirms it in Huddle's window: teammates who may watch it in full can join it, see it in full
//!   with the agent's replies, and suggest. Nothing they send reaches the agent unless the host copies it in
//!   (`POST /api/host/copy`, what `huddle turn` prints) or drops it (`/api/host/drop`). Passing the wheel goes through
//!   the window as `huddle pass` does (forward mode: each of the driver's prompts waits to be copied in); taking it back
//!   and stopping are at once.
//! - **Who holds it.** In a terminal, hosting lasts while `huddle host` runs. From the page, each hosted session has a
//!   connection of the daemon's own (`HOSTS`), not the page's: a reload or a second tab does not end it. It ends when
//!   the person stops it, when no Huddle page has been open on this computer for `PAGE_GRACE_MS` (the reaper drops
//!   pages that long after their stream closed; `host_watch` then drops these connections), and when Huddle stops or
//!   starts again (hosting is kept in memory only). While the computer sleeps, Huddle sleeps with it: guests see nothing
//!   and cannot reach it; a page's stream to this computer's own Huddle does not break, so hosting goes on at wake.
//! - **Halts** (`POST /api/resume`): after a take-back, each tool call of a Claude Code session ends its turn until the
//!   host lets them run again. That gives the agent back what it may do, so it goes through the window.
//! - **Leftovers** (`POST /api/leftover/end`): a Claude Code process a live session started before Huddle restarted,
//!   still running. Ended only if it is still the very process Huddle started (its pid holds the session in Claude
//!   Code's registry and started when Huddle recorded), else refused.
//! - **Following** (`GET /api/follow`): a teammate's session, in full, under a watch-full grant this person holds, as it
//!   happens. Content is asked for while the page follows (`content_watch` on the page's connection), and dropped when
//!   it stops (`POST /api/follow/stop`) or the page goes.

use super::super::log;
use super::actions::{page_text, parse};
use super::*;
use crate::{
    joined::Role,
    proto::{ActivityFilter, WatchCursor},
    util,
};
use std::{collections::BTreeMap, sync::Mutex};

/// The store key `live.rs` keeps the processes live sessions started under (`RUNNING_KEY` there).
const RUNNING_KEY: &str = "live_running";
/// The longest a page's read of hosting or of a followed session waits for something new (a choice: under the 30 s an
/// idle connection may be cut by the browser or a proxy).
const WAIT_SECS: u64 = 20;
/// How far back a followed session's events start: what the activity log has of the last hour (`huddle watch`'s).
const FOLLOW_SINCE_MS: i64 = 3_600_000;

/// Each session hosted from the page, with the daemon's own connection that holds it.
static HOSTS: Mutex<Option<HashMap<String, u64>>> = Mutex::new(None);

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SessionOnly {
    session: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CodeBody {
    code: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct PassBody {
    session: String,
    person: String,
    minutes: u64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct TakeBody {
    session: String,
    #[serde(default)]
    revoke: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SuggestBody {
    text: String,
    /// `suggest`, or `drive` for a driver's prompt.
    #[serde(default)]
    role: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Nothing {}

/// Whether `path` is one of this module's.
pub(super) fn ours(path: &str) -> bool {
    matches!(
        path,
        "/api/hosting"
            | "/api/follow"
            | "/api/follow/stop"
            | "/api/host"
            | "/api/host/end"
            | "/api/host/copy"
            | "/api/host/drop"
            | "/api/host/pass"
            | "/api/host/take"
            | "/api/resume"
            | "/api/leftover/end"
            | "/api/guest/suggest"
            | "/api/guest/leave"
    )
}

impl Daemon {
    pub(super) async fn web_follow_get(
        self: &Arc<Self>,
        conn: u64,
        path: &str,
        q: &HashMap<String, String>,
    ) -> Response {
        let num = |k: &str| q.get(k).and_then(|v| v.parse::<u64>().ok()).unwrap_or(0);
        let wait = num("wait").min(WAIT_SECS);
        match path {
            "/api/hosting" => reply_json(self.page_hosting(num("after"), wait).await),
            "/api/follow" => {
                let (Some(person), Some(session)) = (
                    q.get("person").filter(|p| !p.is_empty() && p.len() <= 200),
                    q.get("session").filter(|s| !s.is_empty() && s.len() <= 200),
                ) else {
                    return refuse(StatusCode::BAD_REQUEST);
                };
                let after = WatchCursor {
                    events: i64::try_from(num("events")).unwrap_or(0),
                    overlaps: 0,
                    content: num("content"),
                    notices: 0,
                };
                match self.page_follow(conn, person, session, after, wait).await {
                    Ok(v) => reply_json(v),
                    Err(e) => said_no(e),
                }
            }
            _ => refuse(StatusCode::NOT_FOUND),
        }
    }

    pub(super) async fn web_follow_post(self: &Arc<Self>, conn: u64, path: &str, body: &[u8]) -> Response {
        macro_rules! body {
            ($t:ty) => {
                match parse::<$t>(body) {
                    Some(b) => b,
                    None => return refuse(StatusCode::BAD_REQUEST),
                }
            };
        }
        let said = |r: Result<String>| match r {
            Ok(s) => reply_json(json!({ "said": s })),
            Err(e) => said_no(e),
        };
        let confirm = |r: Result<ConfirmStarted>| match r {
            Ok(c) => reply_json(json!({ "confirm": c })),
            Err(e) => said_no(e),
        };
        let short = |s: &str| !s.is_empty() && s.len() <= 200;
        match path {
            "/api/follow/stop" => {
                body!(Nothing);
                self.content_watch(conn, false);
                reply_json(json!({ "said": "You no longer follow it." }))
            }
            "/api/host" => {
                let b = body!(SessionOnly);
                if !short(&b.session) {
                    return refuse(StatusCode::BAD_REQUEST);
                }
                confirm(self.page_host_window(&b.session))
            }
            "/api/host/end" => {
                let b = body!(SessionOnly);
                said(self.page_host_end(&b.session))
            }
            "/api/host/copy" => {
                let b = body!(CodeBody);
                if !short(&b.code) {
                    return refuse(StatusCode::BAD_REQUEST);
                }
                match self.turn(&b.code, None) {
                    Ok(t) => reply_json(json!({ "text": t.text, "session": t.session, "label": t.label })),
                    Err(e) => said_no(e),
                }
            }
            "/api/host/drop" => {
                let b = body!(CodeBody);
                if !short(&b.code) {
                    return refuse(StatusCode::BAD_REQUEST);
                }
                said(self.ignore(&b.code))
            }
            "/api/host/pass" => {
                let b = body!(PassBody);
                if !short(&b.session) || !short(&b.person) {
                    return refuse(StatusCode::BAD_REQUEST);
                }
                let gate = self.pass_codex_gate(Some(&b.session), false).await;
                confirm(self.pass(&b.person, Some(&b.session), b.minutes.clamp(1, 24 * 60), false, gate))
            }
            "/api/host/take" => {
                let b = body!(TakeBody);
                said(self.take(Some(&b.session), b.revoke))
            }
            "/api/resume" => {
                let b = body!(SessionOnly);
                if !short(&b.session) {
                    return refuse(StatusCode::BAD_REQUEST);
                }
                confirm(self.page_resume_window(&b.session))
            }
            "/api/leftover/end" => {
                let b = body!(SessionOnly);
                said(self.page_leftover_end(&b.session).await)
            }
            "/api/guest/suggest" => {
                let b = body!(SuggestBody);
                if b.text.trim().is_empty() || b.text.len() > 16_000 {
                    return refuse(StatusCode::BAD_REQUEST);
                }
                let role = match b.role.as_deref() {
                    None | Some("suggest") => Role::Suggest,
                    Some("drive") => Role::Drive,
                    _ => return refuse(StatusCode::BAD_REQUEST),
                };
                match self.guest_send(&b.text, role) {
                    Ok(r) => reply_json(json!({ "row": r })),
                    Err(e) => said_no(e),
                }
            }
            "/api/guest/leave" => {
                body!(Nothing);
                self.joined_conn_leave(conn);
                reply_json(json!({ "said": "You left." }))
            }
            _ => refuse(StatusCode::NOT_FOUND),
        }
    }

    /// `GET /api/hosting`: the sessions hosted here that are not live (a live one is the live view's), with what waits
    /// in each; this computer's join of a session that is not live; the halts kept here, each with its session; the
    /// processes a live session started before Huddle restarted that still run; and the rows after `after`. With no
    /// row after it, waits up to `wait` seconds for one.
    async fn page_hosting(&self, after: u64, wait: u64) -> Value {
        let page = self.joined_since(after, wait).await;
        let live = self.live_ids();
        let hosts: HashSet<String> =
            HOSTS.lock().unwrap().as_ref().map(|m| m.keys().cloned().collect()).unwrap_or_default();
        let hosted: Vec<Value> = page
            .hosted
            .iter()
            .filter(|h| !live.contains(&h.session))
            .map(|h| {
                let mut v = json!(h);
                // Who holds it: this page's Huddle, or a terminal's `huddle host`.
                v["page"] = json!(hosts.contains(&h.session));
                v
            })
            .collect();
        let ids: HashSet<&String> = page.hosted.iter().map(|h| &h.session).collect();
        let joined = page.joined.filter(|j| !live.contains(&j.session));
        let rows: Vec<&crate::proto::JoinRow> = page
            .rows
            .iter()
            .filter(|r| ids.contains(&r.session) || joined.as_ref().is_some_and(|j| j.session == r.session))
            .collect();
        let halts: Vec<Value> = {
            let halts = self.joined.lock().unwrap().halts.clone();
            let g = self.inner.lock().unwrap();
            halts
                .into_iter()
                .map(|(key, why)| {
                    let session = g.store.activity_session_of(&key).ok().flatten();
                    json!({ "key": key, "session": session, "why": why })
                })
                .collect()
        };
        json!({
            "cursor": page.cursor,
            "rows": rows,
            "hosted": hosted,
            "joined": joined,
            "halts": halts,
            "leftovers": self.leftovers(),
        })
    }

    /// The window for hosting `session` from the page; once confirmed, it is hosted on a connection of its own.
    fn page_host_window(self: &Arc<Self>, session: &str) -> Result<ConfirmStarted> {
        self.team_state().ok_or_else(|| anyhow!("This computer is in no team yet."))?;
        let (_, id, label, _) = self.resolve_session(session)?;
        if self.is_live(&id) {
            bail!("{label} is live: your teammates join it as it is.");
        }
        if HOSTS.lock().unwrap().as_ref().is_some_and(|m| m.contains_key(&id)) {
            bail!("You host {label} already.");
        }
        let agent_id = agent_of_key(self, &id);
        let agent = crate::agent::display_name(&agent_id);
        let lines = vec![
            format!(
                "Teammates you let watch {label} in full can join it from their page while you host it. They see what \
                 {agent} does in it, in full, with its replies, and they can suggest what it should do next."
            ),
            format!(
                "Nothing they send reaches {agent}: you read each suggestion on your page, and copy it in yourself or \
                 drop it."
            ),
            "Hosting ends when you stop it, when no Huddle page has been open on this computer for half a minute, and \
             when Huddle stops or starts again."
                .to_string(),
        ];
        let text = page_text(format!("Host {label} for your teammates"), &lines);
        let id2 = id.clone();
        self.begin_confirm(
            text,
            Box::new(move |d| {
                if d.is_live(&id2) {
                    bail!("Nothing was hosted: the session went live while the window was open.");
                }
                let conn = d.web_conn();
                match d.host(conn, &id2) {
                    Ok(v) => {
                        HOSTS.lock().unwrap().get_or_insert_with(HashMap::new).insert(id2.clone(), conn);
                        let d2 = d.clone();
                        tokio::spawn(async move { d2.host_watch().await });
                        Ok(format!("You host {}. Teammates you let watch it in full can join it now.", v.label))
                    }
                    Err(e) => {
                        d.inner.lock().unwrap().conns.remove(&conn);
                        Err(e)
                    }
                }
            }),
        )
    }

    /// Stops hosting `session`, at once: hosted from the page, or by a terminal's `huddle host`.
    fn page_host_end(&self, session: &str) -> Result<String> {
        let conn = HOSTS.lock().unwrap().as_mut().and_then(|m| m.remove(session));
        let label = {
            let st = self.joined.lock().unwrap();
            let h = st.hosted.get(session).ok_or_else(|| anyhow!("That session is not hosted now."))?;
            if h.live {
                bail!("{} is live: end the live session instead.", h.label);
            }
            h.label.clone()
        };
        match conn {
            Some(c) => self.drop_conn(c),
            None => self.end_hosting_now(session, &format!("{} stopped hosting {label}", self.person)),
        }
        Ok(format!("You no longer host {label}. Whoever had joined it is told."))
    }

    /// While anything is hosted from the page: once no page has been open here for a while (the reaper dropped the
    /// last one), hosting through these connections ends.
    async fn host_watch(self: Arc<Self>) {
        static RUNNING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
        if RUNNING.swap(true, Ordering::SeqCst) {
            return;
        }
        loop {
            tokio::time::sleep(Duration::from_secs(1)).await;
            // A session no longer hosted through its connection (it ended, or a terminal took it over) is forgotten.
            let held: Vec<(String, u64)> = HOSTS
                .lock()
                .unwrap()
                .as_ref()
                .map(|m| m.iter().map(|(s, c)| (s.clone(), *c)).collect())
                .unwrap_or_default();
            let gone: Vec<String> = {
                let st = self.joined.lock().unwrap();
                held.iter()
                    .filter(|(s, c)| st.hosted.get(s).is_none_or(|h| h.conn != *c))
                    .map(|(s, _)| s.clone())
                    .collect()
            };
            let mut stray = Vec::new();
            if let Some(m) = HOSTS.lock().unwrap().as_mut() {
                for s in gone {
                    stray.extend(m.remove(&s));
                }
            }
            for c in stray {
                self.inner.lock().unwrap().conns.remove(&c);
            }
            let no_page = self.web.lock().unwrap().pages.is_empty();
            if no_page {
                let all: Vec<u64> = HOSTS.lock().unwrap().take().map(|m| m.into_values().collect()).unwrap_or_default();
                for c in all {
                    self.drop_conn(c);
                }
            }
            if HOSTS.lock().unwrap().as_ref().is_none_or(|m| m.is_empty()) {
                RUNNING.store(false, Ordering::SeqCst);
                return;
            }
        }
    }

    /// The window for letting the halted session `session` run tool calls again.
    fn page_resume_window(self: &Arc<Self>, session: &str) -> Result<ConfirmStarted> {
        let (key, id, label, _) = self.resolve_session(session)?;
        let why = self.joined.lock().unwrap().halts.get(&key).cloned();
        let Some(why) = why else { bail!("{label} has no halt: its tool calls run.") };
        let lines = vec![
            format!(
                "Since {why}, each tool call of {label} ends its turn, whoever asks for it, and no prompt changes that."
            ),
            "Once you confirm, its tool calls run again, as they did before: what Claude Code may do on this computer \
             is what your own settings for it allow."
                .to_string(),
        ];
        let text = page_text(format!("Let {label} use tools again"), &lines);
        self.begin_confirm(text, Box::new(move |d| d.resume(Some(&id))))
    }

    /// The processes live sessions here started before Huddle last started that still run, by session.
    fn leftovers(&self) -> Vec<Value> {
        let all = self.running_started();
        let live = self.live_ids();
        all.into_iter()
            .filter(|(id, _)| !live.contains(id))
            .filter_map(|(id, s)| {
                let ours = started_still(&s)?;
                Some(json!({
                    "session": id,
                    "label": s["label"],
                    "folder": s["folder"],
                    "pid": ours,
                }))
            })
            .collect()
    }

    fn running_started(&self) -> BTreeMap<String, Value> {
        let g = self.inner.lock().unwrap();
        g.store.get(RUNNING_KEY).ok().flatten().and_then(|v| serde_json::from_str(&v).ok()).unwrap_or_default()
    }

    /// Ends the leftover Claude Code process of the session `session`, if it is still the one Huddle started.
    async fn page_leftover_end(&self, session: &str) -> Result<String> {
        if self.live_ids().contains(session) {
            bail!("That session is live: end it from its page.");
        }
        let all = self.running_started();
        let s = all
            .get(session)
            .ok_or_else(|| anyhow!("Huddle started no process for that session that it still knows of."))?;
        let label = s["label"].as_str().unwrap_or("the session").to_string();
        let Some(pid) = started_still(s) else {
            self.forget_started(session);
            return Ok(format!("The Claude Code Huddle started for {label} is gone already."));
        };
        if s["proc_start"].as_str().is_none() || !cfg!(target_os = "linux") {
            bail!(
                "Huddle cannot check here that process {pid} is still the Claude Code it started for {label}, so it \
                 does not end it. Type /exit in it, or end it as you end any program."
            );
        }
        #[cfg(unix)]
        {
            // SAFETY: a plain signal to a pid just checked to be the process Huddle started (pid and start time).
            unsafe { libc::kill(pid as libc::pid_t, libc::SIGTERM) };
            for _ in 0..50 {
                tokio::time::sleep(Duration::from_millis(100)).await;
                if started_still(s).is_none() {
                    self.forget_started(session);
                    log(&format!("ended the Claude Code (pid {pid}) left from the live session {label}"));
                    return Ok(format!("Claude Code (process {pid}), left from {label}, has ended."));
                }
            }
            bail!("Claude Code (process {pid}) was asked to end and still runs. It may be finishing a step: try again.")
        }
        #[cfg(not(unix))]
        bail!("Huddle cannot end it here: type /exit in it.")
    }

    fn forget_started(&self, session: &str) {
        let mut all = self.running_started();
        all.remove(session);
        let g = self.inner.lock().unwrap();
        let r = if all.is_empty() {
            g.store.delete_prefix(RUNNING_KEY)
        } else {
            g.store.set(RUNNING_KEY, &serde_json::to_string(&all).unwrap_or_default())
        };
        if let Err(e) = r {
            log(&format!("the live session's row was not changed: {e:#}"));
        }
    }

    /// `GET /api/follow`: `person`'s session `session` as it happens, in full under a watch-full grant this person
    /// holds: its events after `after` (the last hour's at first) and their content since the page began to follow.
    async fn page_follow(
        self: &Arc<Self>,
        conn: u64,
        person: &str,
        session: &str,
        after: WatchCursor,
        wait: u64,
    ) -> Result<Value> {
        let team = self.team_state().ok_or_else(|| anyhow!("This computer is in no team yet."))?;
        let person = util::slug(person);
        if person == self.person {
            bail!("That is your own session.");
        }
        if !self.holds_watch_grant(&team, &person, session) {
            bail!("{person} has not let you watch this session in full, or no longer does.");
        }
        self.content_watch(conn, true);
        let filter = ActivityFilter { project: None, person: Some(person.clone()), session: Some(session.into()) };
        let since = util::now_ms() - FOLLOW_SINCE_MS;
        let page = self.activity_since_with(after, Some(since), filter, wait, true, false).await?;
        let content: Vec<&crate::proto::ContentRow> =
            page.content.iter().filter(|c| c.session == session && c.person == person).collect();
        Ok(json!({ "events": page.events, "content": content, "cursor": page.cursor }))
    }
}

/// The agent of the activity session `id`, by its key's prefix.
fn agent_of_key(d: &Daemon, id: &str) -> String {
    let g = d.inner.lock().unwrap();
    g.store
        .activity_session_key(id)
        .ok()
        .flatten()
        .and_then(|(k, _)| k.split_once(':').map(|(a, _)| a.to_string()))
        .unwrap_or_else(|| "agent".into())
}

/// The pid of the process a live session started, if it still runs as that process: it holds the session in Claude
/// Code's registry, and (on Linux) started when Huddle recorded.
fn started_still(s: &Value) -> Option<u32> {
    let pid = u32::try_from(s["pid"].as_u64()?).ok()?;
    let (config, id) = (s["config"].as_str()?, s["claude_id"].as_str()?);
    let holders = crate::claude::open_holders(std::path::Path::new(config), id, None);
    if !holders.iter().any(|h| h.pid == pid) {
        return None;
    }
    match (s["proc_start"].as_str(), cfg!(target_os = "linux")) {
        (Some(r), true) if crate::claude::proc_start(pid).as_deref() != Some(r) => None,
        _ => Some(pid),
    }
}
