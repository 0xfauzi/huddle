//! The page's routes for sessions that are not live (see DESIGN.md, "The page's actions", and docs/page-api.md,
//! "Sessions that are not live"): what `huddle host`, `turn`, `ignore`, `pass`, `take`, `resume`, `live status` and
//! `watch` do in a terminal, for the page.
//!
//! - **Hosting** (`POST /api/host`): a session of this person's that runs in its own terminal (any agent) is hosted
//!   once the person confirms it in Huddle's window: teammates who may watch it in full can join it, see it in full
//!   with the agent's replies, and suggest. Nothing they send reaches the agent unless the host copies it in
//!   (`POST /api/host/copy`, what `huddle turn` prints) or drops it (`/api/host/drop`). Passing the wheel goes through
//!   the window as `huddle pass` does, in forward mode only (each of the driver's prompts waits on the page to be
//!   copied in); taking it back and stopping are at once.
//! - **Who holds it.** In a terminal, hosting lasts while `huddle host` runs. From the page, each hosted session has a
//!   connection of the daemon's own (`HOSTS`), not the page's: a reload or a second tab does not end it. It ends when
//!   the person stops it, when no Huddle page has been open on this computer for `PAGE_GRACE_MS` (the reaper drops
//!   pages that long after their stream closed; `host_watch` then drops these connections), when the session ends,
//!   and when Huddle stops or starts again (hosting is kept in memory only). While the computer sleeps, Huddle sleeps
//!   with it: guests' pages say the host's computer does not answer, and nothing they send arrives; the page's stream
//!   to this computer's own Huddle is not cut by a sleep, and the reaper counts time the daemon was awake, so hosting
//!   goes on at wake.
//! - **Halts** (`POST /api/resume`): after a take-back, each tool call of a Claude Code session ends its turn until the
//!   host lets them run again. That gives the agent back what it may do, so it goes through the window. A halt is in
//!   what waits for this person (`GET /api/view`'s `waiting`, kind `halt`).
//! - **Leftovers** (`POST /api/leftover/end`): a Claude Code process a live session started before Huddle restarted,
//!   still running. Ended only if it is still the very process Huddle started (its pid holds the session in Claude
//!   Code's registry and started when Huddle recorded), else refused.
//! - **Following** (`GET /api/follow`): a teammate's session, in full, under a watch-full grant this person holds, as it
//!   happens. Content is asked for while the page follows (`content_watch` on the page's connection), and dropped when
//!   it stops (`POST /api/follow/stop`) or the page goes.
//!
//! A refusal is `{error, why}`: `why` is one of the codes in `WHY`, for a page to draw the reason, not only say it.

use super::super::log;
use super::actions::{page_text, parse};
use super::*;
use crate::locks::Mutex;
use crate::{
    grant::{self, Right, SessionRef},
    history as h,
    joined::Role,
    proto::{ActivityFilter, WatchCursor},
    util,
};
use std::collections::BTreeMap;

/// The store key `live.rs` keeps the processes live sessions started under (`RUNNING_KEY` there).
const RUNNING_KEY: &str = "live_running";
/// The longest a page's read of hosting or of a followed session waits for something new (a choice: under the 30 s an
/// idle connection may be cut by the browser or a proxy).
const WAIT_SECS: u64 = 20;
/// How far back a followed session's events start: what the activity log has of the last hour (`huddle watch`'s).
const FOLLOW_SINCE_MS: i64 = 3_600_000;
/// The reasons a route of this module gives, besides its words (docs/page-api.md).
#[cfg(test)]
const WHY: &[&str] = &[
    "no-team",
    "not-yours",
    "live",
    "ended",
    "hosted",
    "not-hosted",
    "not-joined",
    "driving",
    "no-halt",
    "gone",
    "unchecked",
    "own",
    "no-grant",
    "window-open",
    "windows",
    "no-window",
];

/// Each session hosted from the page, with the daemon's own connection that holds it.
static HOSTS: Mutex<Option<HashMap<String, u64>>> = Mutex::new(None);

/// A refusal with a reason a page can read.
#[derive(Debug)]
struct No(&'static str, String);

impl std::fmt::Display for No {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.1)
    }
}

impl std::error::Error for No {}

fn no(why: &'static str, text: impl Into<String>) -> anyhow::Error {
    anyhow::Error::new(No(why, text.into()))
}

/// `{error, why}`: `why` from `No`, else null.
fn refused(e: anyhow::Error) -> Response {
    let why = e.downcast_ref::<No>().map(|n| n.0);
    reply_json(json!({ "error": format!("{e:#}"), "why": why }))
}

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
    /// The session it was written at: refused when this person is in another now.
    #[serde(default)]
    session: Option<String>,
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
                    Err(e) => refused(e),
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
            Err(e) => refused(e),
        };
        let confirm = |r: Result<ConfirmStarted>| match r {
            Ok(c) => reply_json(json!({ "confirm": c })),
            Err(e) => refused(e),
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
                    Err(e) => refused(e),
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
                confirm(self.page_pass(&b.session, &b.person, b.minutes))
            }
            "/api/host/take" => {
                let b = body!(TakeBody);
                if !short(&b.session) {
                    return refuse(StatusCode::BAD_REQUEST);
                }
                said(self.page_host_take(&b.session, b.revoke))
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
                if !short(&b.session) {
                    return refuse(StatusCode::BAD_REQUEST);
                }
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
                let joined = self.joined_since(u64::MAX, 0).await.joined.is_some_and(|v| v.joined || v.back_soon);
                if !joined {
                    return refused(no("not-joined", "You have not joined a session, or it ended."));
                }
                if let Some(Err(e)) = b.session.as_deref().map(|s| self.guest_is_in(s)) {
                    return refused(e);
                }
                match self.guest_send(&b.text, role) {
                    Ok(r) => reply_json(json!({ "row": r })),
                    Err(e) => refused(e),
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

    /// Room for Huddle's window, or the reason there is none, before a route opens one.
    fn window_free(&self) -> Result<()> {
        if self.passkey_stands_in().is_some() {
            return Ok(());
        }
        if let Some(why) = super::super::confirm::window_check().not_ready {
            return Err(no("no-window", format!("Huddle's window cannot open on this computer: {why}.")));
        }
        let (open, left, next) = self.window_room();
        if open {
            return Err(no("window-open", "Huddle's window is open already: answer or close it first."));
        }
        if left == 0 {
            let mins = next.map_or(10, |at| (((at - util::now_ms()).max(0) + 59_999) / 60_000).max(1));
            return Err(no(
                "windows",
                format!(
                    "Huddle opened its window three times in the last 10 minutes here: it opens again in {mins} \
                     minute{}.",
                    if mins == 1 { "" } else { "s" }
                ),
            ));
        }
        Ok(())
    }

    /// `GET /api/hosting`: everything about sessions that are not live that the page draws, and the joined rows after
    /// `after`. With no row after it, waits up to `wait` seconds for one.
    async fn page_hosting(&self, after: u64, wait: u64) -> Value {
        let page = self.joined_since(after, wait).await;
        let live = self.live_ids();
        let team = self.team_state();
        let now = util::now_ms();
        let page_held: HashSet<String> =
            HOSTS.lock().unwrap().as_ref().map(|m| m.keys().cloned().collect()).unwrap_or_default();
        let pages_open = self.web.lock().unwrap().pages.len();

        // Each hosted session, read whole from the joined state (the driver's grant and since are not in HostedView).
        struct Seen {
            session: String,
            key: String,
            label: String,
            repo: Option<String>,
            agent: String,
            since: i64,
            mode: &'static str,
            driver: Option<(String, iroh::EndpointId, String, i64)>,
            guests: Vec<(iroh::EndpointId, String, i64)>,
            waiting: Vec<Value>,
        }
        let (seen, halts, halt_at) = {
            let st = self.joined.lock().unwrap();
            let seen: Vec<Seen> = st
                .hosted
                .values()
                .filter(|x| !x.live && !live.contains(&x.session))
                .map(|x| Seen {
                    session: x.session.clone(),
                    key: x.key.clone(),
                    label: x.label.clone(),
                    repo: x.repo.clone(),
                    agent: x.agent.clone(),
                    since: x.since,
                    mode: x.mode.as_str(),
                    driver: match &x.driver {
                        super::super::joined::Driver::Host => None,
                        super::super::joined::Driver::Guest { person, machine, grant, since } => {
                            Some((person.clone(), *machine, grant.clone(), *since))
                        }
                    },
                    guests: x.guests.iter().map(|(p, g)| (*p, g.person.clone(), g.since)).collect(),
                    waiting: x
                        .waiting
                        .iter()
                        .map(|p| {
                            let b = &p.signed.body;
                            json!({
                                "code": p.code,
                                "id": b.id,
                                "person": b.guest,
                                "role": b.role.noun(),
                                "text": p.text,
                                "at": p.arrived,
                                "expires_at": p.arrived + crate::joined::QUEUE_TTL_MS,
                            })
                        })
                        .collect(),
                })
                .collect();
            (seen, st.halts.clone(), st.halt_at.clone())
        };
        let machine_of = |p: &iroh::EndpointId| {
            team.as_ref().and_then(|t| t.member(p)).map_or_else(|| p.fmt_short().to_string(), |m| m.machine.clone())
        };
        let mut hosted: Vec<Value> = seen
            .iter()
            .map(|x| {
                let sref = SessionRef { session: x.session.clone(), repo: x.repo.clone() };
                let driver = x.driver.as_ref().map(|(person, machine, grant, since)| {
                    json!({
                        "person": person,
                        "machine": machine_of(machine),
                        "since": since,
                        "until": self.grant_end(grant),
                        "grant": grant,
                    })
                });
                let guests: Vec<Value> = x
                    .guests
                    .iter()
                    .map(|(p, person, since)| {
                        let drives = x.driver.as_ref().is_some_and(|d| d.1 == *p);
                        let watch = self.may_use(person, p, Right::WatchFull, &sref, now);
                        json!({
                            "person": person,
                            "machine": machine_of(p),
                            "role": if drives { "driver" } else { "navigator" },
                            "since": since,
                            "until": watch.as_deref().and_then(|g| self.grant_end(g)),
                        })
                    })
                    .collect();
                let may_join = self.may_watch(team.as_ref(), &sref, now);
                let may_drive: Vec<Value> = x
                    .guests
                    .iter()
                    .filter(|(p, ..)| x.driver.as_ref().is_none_or(|d| d.1 != *p))
                    .map(|(_, person, _)| {
                        let why = x.driver.as_ref().map(|d| format!("{} drives now: take it back first.", d.0));
                        json!({ "person": person, "why": why })
                    })
                    .collect();
                let held = page_held.contains(&x.session);
                json!({
                    "session": x.session,
                    "label": x.label,
                    "repo": x.repo,
                    "agent": x.agent,
                    "agent_name": crate::agent::display_name(&x.agent),
                    "since": x.since,
                    "held_by": if held { "page" } else { "terminal" },
                    "ends": if held {
                        json!({ "page_closed_ms": PAGE_GRACE_MS, "pages_open": pages_open })
                    } else {
                        Value::Null
                    },
                    "mode": x.mode,
                    "driver": driver,
                    "guests": guests,
                    "waiting": x.waiting,
                    "may_join": may_join,
                    "may_drive": may_drive,
                    "halt": halts.get(&x.key).map(|why| json!({ "why": why, "at": halt_at.get(&x.key) })),
                })
            })
            .collect();
        hosted.sort_by(|a, b| a["since"].as_i64().cmp(&b["since"].as_i64()));
        let hosted_ids: HashSet<&String> = seen.iter().map(|x| &x.session).collect();

        // This computer's join of a session that is not live.
        let joined = page.joined.filter(|j| !live.contains(&j.session)).map(|j| {
            let mut v = json!(j);
            v["host_online"] = json!(self.joined_link_of(&j.origin).is_some());
            v["host_machine"] = json!(machine_of(&j.origin));
            v["until"] = json!(team.as_ref().and_then(|t| self.watch_grant_until(t, &j.host, &j.session)));
            v
        });
        let rows: Vec<&crate::proto::JoinRow> = page
            .rows
            .iter()
            // Also after hosting ended: who wrote which turn, and what became of their words, stays readable on the
            // page of the person who hosted it (a reload must not make a guest's turn the host's).
            .filter(|r| !live.contains(&r.session))
            .collect();
        let (open, left, free_at) = self.window_room();
        let w = super::super::confirm::window_check();
        json!({
            "cursor": page.cursor,
            "rows": rows,
            "hosted": hosted,
            "hostable": self.hostable(team.as_ref(), &live, &hosted_ids),
            "joined": joined,
            "halts": self.halts_shown(&halts, &halt_at),
            "leftovers": self.leftovers(),
            "pages_open": pages_open,
            // when this Huddle started: a left-over process and a kept halt are drawn after it
            "up_since": proc_started_ms(std::process::id()),
            "windows": {
                "ok": w.not_ready.is_none() || self.passkey_stands_in().is_some(),
                "why": w.not_ready.as_deref().map(super::words::page_words),
                "open": open, "left": left, "free_at": free_at,
            },
        })
    }

    /// The teammates who may watch the session `sref` in full now, so may join it while it is hosted: one entry per
    /// person, with the latest end of their grants and the machines it names.
    fn may_watch(&self, team: Option<&crate::team::TeamState>, sref: &SessionRef, now: i64) -> Vec<Value> {
        let Some(team) = team else { return Vec::new() };
        let mut by: BTreeMap<String, (Option<i64>, Vec<String>)> = BTreeMap::new();
        for m in team.active().filter(|m| m.person != self.person) {
            if let Some(g) = self.may_use(&m.person, &m.endpoint, Right::WatchFull, sref, now) {
                let e = by.entry(m.person.clone()).or_default();
                e.0 = e.0.max(self.grant_end(&g));
                e.1.push(m.machine.clone());
            }
        }
        by.into_iter()
            .map(|(p, (until, machines))| json!({ "person": p, "until": until, "machines": machines }))
            .collect()
    }

    /// When the watch-full grant from `host` this machine holds for the session `id` ends, if it holds one.
    fn watch_grant_until(&self, team: &crate::team::TeamState, host: &str, id: &str) -> Option<i64> {
        if !self.holds_watch_grant(team, host, id) {
            return None;
        }
        let me = self.key.public();
        let rows = self.inner.lock().unwrap().store.grants(&grant::domain(team)).unwrap_or_default();
        rows.iter()
            .filter(|(s, _, reason)| {
                let b = &s.body;
                reason.is_none()
                    && b.grantee == self.person
                    && b.grantor == host
                    && b.right == Right::WatchFull
                    && b.to.iter().any(|p| p.endpoint == me)
                    && b.session.as_ref().is_none_or(|s| s.session == id)
            })
            .map(|(s, at, _)| grant::effective_expiry(&s.body, *at))
            .max()
    }

    /// This person's sessions running here that are not live, each with whether it can be hosted from the page and why
    /// not, and who could join it.
    fn hostable(
        &self,
        team: Option<&crate::team::TeamState>,
        live: &std::collections::BTreeSet<String>,
        hosted: &HashSet<&String>,
    ) -> Vec<Value> {
        let running: Vec<(String, String, String, i64)> = {
            let g = self.inner.lock().unwrap();
            g.live
                .iter()
                .filter(|(_, l)| !l.mailbox)
                .filter_map(|(key, l)| {
                    let id = g.store.activity_session_of(key).ok().flatten()?;
                    let agent = key.split_once(':').map_or("agent", |(a, _)| a).to_string();
                    Some((id, l.name.clone(), agent, l.since))
                })
                .collect()
        };
        let now = util::now_ms();
        let mut out: Vec<Value> = running
            .into_iter()
            .filter(|(id, ..)| !hosted.contains(id))
            .map(|(id, name, agent, since)| {
                let why = if team.is_none() {
                    Some(("no-team", "This computer is in no team yet.".to_string()))
                } else if live.contains(&id) {
                    Some(("live", "It is live: teammates join it as it is.".to_string()))
                } else {
                    None
                };
                let label = self.resolve_session(&id).map(|(_, _, l, _)| l).unwrap_or(name);
                let repo = self.resolve_session(&id).ok().and_then(|(.., r)| r);
                let sref = SessionRef { session: id.clone(), repo };
                json!({
                    "session": id,
                    "label": label,
                    "agent": agent,
                    "agent_name": crate::agent::display_name(&agent),
                    "since": since,
                    "ok": why.is_none(),
                    "why": why.as_ref().map(|w| w.0),
                    "said": why.map(|w| w.1),
                    "may_join": self.may_watch(team, &sref, now),
                })
            })
            .collect();
        out.sort_by(|a, b| b["since"].as_i64().cmp(&a["since"].as_i64()));
        out
    }

    /// The halts kept here, each with its session, as the page draws them.
    fn halts_shown(&self, halts: &HashMap<String, String>, halt_at: &HashMap<String, i64>) -> Vec<Value> {
        let g = self.inner.lock().unwrap();
        let mut out: Vec<Value> = halts
            .iter()
            .map(|(key, why)| {
                let session = g.store.activity_session_of(key).ok().flatten();
                let label = g.store.activity_session_key(session.as_deref().unwrap_or("")).ok().flatten().map(|x| x.1);
                json!({
                    "key": key,
                    "session": session,
                    "label": label.filter(|l| !l.is_empty()).or_else(|| g.live.get(key).map(|l| l.name.clone())),
                    "agent": key.split_once(':').map(|x| x.0),
                    "why": why,
                    "at": halt_at.get(key),
                    "running": g.live.contains_key(key),
                })
            })
            .collect();
        out.sort_by(|a, b| a["key"].as_str().cmp(&b["key"].as_str()));
        out
    }

    /// What waits for this person among sessions that are not live, for `GET /api/view`'s `waiting`: a guest's input
    /// in a session hosted here (`hosted`, its id the code), a halt (`halt`, its id the session) and a process left
    /// over (`leftover`, its id the session).
    pub(in crate::daemon) fn page_session_waits(&self) -> Vec<h::Waiting> {
        let live = self.live_ids();
        let (inputs, halts, halt_at) = {
            let st = self.joined.lock().unwrap();
            let inputs: Vec<h::Waiting> = st
                .hosted
                .values()
                .filter(|x| !x.live && !live.contains(&x.session))
                .flat_map(|x| {
                    x.waiting.iter().map(|p| h::Waiting {
                        kind: "hosted".into(),
                        id: p.code.clone(),
                        session: Some(x.session.clone()),
                        from: p.signed.body.guest.clone(),
                        text: p.text.clone(),
                        at: p.arrived,
                        by: None,
                    })
                })
                .collect();
            (inputs, st.halts.clone(), st.halt_at.clone())
        };
        let mut out = inputs;
        {
            let g = self.inner.lock().unwrap();
            for (key, why) in &halts {
                // A halt waits for its host only while its agent runs: once no process of it is left, nothing of the
                // guest's goes on, and nothing waits (the session's page still says how it stands).
                if !g.live.contains_key(key) {
                    continue;
                }
                let Some(session) = g.store.activity_session_of(key).ok().flatten() else { continue };
                out.push(h::Waiting {
                    kind: "halt".into(),
                    id: session.clone(),
                    session: Some(session),
                    from: self.person.clone(),
                    text: why.clone(),
                    at: halt_at.get(key).copied().unwrap_or(0),
                    by: None,
                });
            }
        }
        for l in self.leftovers() {
            let (Some(s), Some(pid)) = (l["session"].as_str(), l["pid"].as_u64()) else { continue };
            out.push(h::Waiting {
                kind: "leftover".into(),
                id: s.to_string(),
                session: Some(s.to_string()),
                from: crate::agent::display_name(crate::agent::CLAUDE_CODE).to_string(),
                text: format!("Claude Code (process {pid}) still runs"),
                at: l["started_at"].as_i64().unwrap_or(0),
                by: None,
            });
        }
        out
    }

    /// The window for hosting `session` from the page; once confirmed, it is hosted on a connection of its own.
    fn page_host_window(self: &Arc<Self>, session: &str) -> Result<ConfirmStarted> {
        self.team_state().ok_or_else(|| no("no-team", "This computer is in no team yet."))?;
        let (key, id, label, _) =
            self.resolve_session(session).map_err(|_| no("not-yours", "That is not a session of yours here."))?;
        if self.is_live(&id) {
            return Err(no("live", format!("{label} is live: your teammates join it as it is.")));
        }
        if self.joined.lock().unwrap().hosted.contains_key(&id) {
            return Err(no("hosted", format!("You host {label} already.")));
        }
        if !self.inner.lock().unwrap().live.contains_key(&key) {
            return Err(no("ended", format!("{label} has ended: there is nothing to join.")));
        }
        self.window_free()?;
        let agent = crate::agent::display_name(&agent_of_key(self, &id)).to_string();
        let lines = vec![
            format!(
                "Teammates you let watch {label} in full can join it from their page while you host it. They see what \
                 {agent} does in it, in full, with its replies, and they can suggest what it should do next."
            ),
            format!(
                "Nothing they send reaches {agent}: you read each suggestion on your page, and copy it in yourself or \
                 drop it."
            ),
            "Hosting ends when you stop it, when the session ends, when no Huddle page has been open on this computer \
             for half a minute, and when Huddle stops or starts again."
                .to_string(),
        ];
        let text = page_text(format!("Host {label} for your teammates"), &lines);
        let id2 = id.clone();
        self.begin_confirm_here(
            text,
            Box::new(move |d| {
                if d.is_live(&id2) {
                    bail!("Nothing was hosted: the session went live while the window was open.");
                }
                let conn = d.web_conn();
                match d.host(conn, &id2) {
                    Ok(v) => {
                        if let Some(h) = d.joined.lock().unwrap().hosted.get_mut(&id2) {
                            h.page = true;
                        }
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
        let label = {
            let st = self.joined.lock().unwrap();
            let h = st.hosted.get(session).ok_or_else(|| no("not-hosted", "That session is not hosted now."))?;
            if h.live {
                return Err(no("live", format!("{} is live: end the live session instead.", h.label)));
            }
            h.label.clone()
        };
        let conn = HOSTS.lock().unwrap().as_mut().and_then(|m| m.remove(session));
        match conn {
            Some(c) => self.drop_conn(c),
            None => self.end_hosting_now(session, &format!("{} stopped hosting {label}", self.person)),
        }
        Ok(format!("You no longer host {label}. Whoever had joined it is told."))
    }

    /// Letting the guest `person` drive the hosted session `session` for `minutes`, in forward mode, through the window.
    fn page_pass(self: &Arc<Self>, session: &str, person: &str, minutes: u64) -> Result<ConfirmStarted> {
        let person = util::slug(person);
        {
            let st = self.joined.lock().unwrap();
            let h = st.hosted.get(session).ok_or_else(|| no("not-hosted", "That session is not hosted now."))?;
            if h.live {
                return Err(no("live", format!("{} is live: pass the wheel in the live session.", h.label)));
            }
            if !h.guests.values().any(|g| g.person == person) {
                return Err(no(
                    "not-joined",
                    format!("{person} has not joined {}: only someone in it can drive.", h.label),
                ));
            }
            if let Some(d) = h.driver.person() {
                return Err(no("driving", format!("{d} drives {} now: take it back first.", h.label)));
            }
        }
        self.window_free()?;
        self.pass(&person, Some(session), minutes.clamp(1, 24 * 60), false, None, true)
    }

    /// Taking the wheel back from the guest who drives `session`, at once.
    fn page_host_take(&self, session: &str, revoke: bool) -> Result<String> {
        let (label, key, driver, waiting) = {
            let st = self.joined.lock().unwrap();
            let h = st.hosted.get(session).ok_or_else(|| no("not-hosted", "That session is not hosted now."))?;
            let n = h.waiting.iter().filter(|p| p.signed.body.role == Role::Drive).count();
            (h.label.clone(), h.key.clone(), h.driver.person().map(str::to_string), n)
        };
        let Some(driver) = driver else { return Ok(format!("You drive {label} already.")) };
        let said = self.take(Some(session), revoke)?;
        let halted = self.joined.lock().unwrap().halts.contains_key(&key);
        let mut out = format!("You drive {label} again: {driver} can no longer send prompts into it.");
        if waiting > 0 {
            out.push_str(&format!(
                " {waiting} waiting prompt{} of theirs {} dropped.",
                if waiting == 1 { "" } else { "s" },
                if waiting == 1 { "was" } else { "were" }
            ));
        }
        if revoke {
            out.push_str(&format!(" {driver} may no longer drive it."));
        }
        if halted {
            out.push_str(
                " Its running turn ends after its next tool call. Until you let it use tools again here, each tool \
                 call ends its turn.",
            );
        }
        log(&format!("took the wheel of {label} back from the page: {}", util::one_line(&said, 200)));
        Ok(out)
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
                if !all.is_empty() {
                    log("no Huddle page is open here: hosting from the page ends");
                }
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
        let (key, id, label, _) =
            self.resolve_session(session).map_err(|_| no("not-yours", "That is not a session of yours here."))?;
        let why = self.joined.lock().unwrap().halts.get(&key).cloned();
        let Some(why) = why else { return Err(no("no-halt", format!("{label} has no halt: its tool calls run."))) };
        self.window_free()?;
        let lines = vec![
            format!(
                "Since {why}, each tool call of {label} ends its turn, whoever asks for it, and no prompt changes that."
            ),
            "Once you confirm, its tool calls run again, as they did before: what Claude Code may do on this computer \
             is what your own settings for it allow."
                .to_string(),
        ];
        let text = page_text(format!("Let {label} use tools again"), &lines);
        self.begin_confirm_here(text, Box::new(move |d| d.resume(Some(&id))))
    }

    /// The processes live sessions here started before Huddle last started that still run, by session.
    fn leftovers(&self) -> Vec<Value> {
        let all = self.running_started();
        let live = self.live_ids();
        all.into_iter()
            .filter(|(id, _)| !live.contains(id))
            .filter_map(|(id, s)| {
                let pid = started_still(&s)?;
                let checked = s["proc_start"].as_str().is_some() && cfg!(target_os = "linux");
                Some(json!({
                    "session": id,
                    "label": s["label"],
                    "folder": s["folder"].as_str().map(crate::util::tilde),
                    "agent": crate::agent::CLAUDE_CODE,
                    "pid": pid,
                    "started_at": proc_started_ms(pid),
                    "checked": checked,
                    "why": (!checked).then_some("unchecked"),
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
            return Err(no("live", "That session is live: end it from its page."));
        }
        let all = self.running_started();
        let s = all
            .get(session)
            .ok_or_else(|| no("gone", "Huddle started no process for that session that it still knows of."))?;
        let label = s["label"].as_str().unwrap_or("the session").to_string();
        let Some(pid) = started_still(s) else {
            self.forget_started(session);
            return Ok(format!("The Claude Code Huddle started for {label} is gone already."));
        };
        if s["proc_start"].as_str().is_none() || !cfg!(target_os = "linux") {
            return Err(no(
                "unchecked",
                format!(
                    "Huddle cannot check here that it is still the Claude Code it started for {label}, so it does not \
                     end it. If it still runs, quit it as you quit any program on this computer, or leave it running."
                ),
            ));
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
                    return Ok(format!("Claude Code, left from {label}, has ended."));
                }
            }
            bail!(
                "Claude Code, left from {label}, was asked to end and still runs. It may be finishing a step: try again."
            )
        }
        #[cfg(not(unix))]
        {
            let _ = pid;
            Err(no(
                "unchecked",
                format!(
                    "Huddle cannot end a program on this computer. If the Claude Code left from {label} still runs, \
                     quit it as you quit any program, or leave it running."
                ),
            ))
        }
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
        let team = self.team_state().ok_or_else(|| no("no-team", "This computer is in no team yet."))?;
        let person = util::slug(person);
        if person == self.person {
            return Err(no("own", "That is your own session."));
        }
        if !self.holds_watch_grant(&team, &person, session) {
            self.content_watch(conn, false);
            return Err(no(
                "no-grant",
                format!("{person} has not let you watch this session in full, or no longer does."),
            ));
        }
        let until = self.watch_grant_until(&team, &person, session);
        self.content_watch(conn, true);
        let filter = ActivityFilter { project: None, person: Some(person.clone()), session: Some(session.into()) };
        let since = util::now_ms() - FOLLOW_SINCE_MS;
        let page = self.activity_since_with(after, Some(since), filter, wait, true, false).await?;
        let content: Vec<&crate::proto::ContentRow> =
            page.content.iter().filter(|c| c.session == session && c.person == person).collect();
        let host = self.resolve_remote_session(&person, session).ok().map(|(origin, _, label, repo)| {
            let machine = team.member(&origin).map_or_else(|| origin.fmt_short().to_string(), |m| m.machine.clone());
            json!({
                "label": label,
                "repo": repo,
                "machine": machine,
                "online": self.joined_link_of(&origin).is_some(),
            })
        });
        Ok(json!({
            "person": person,
            "session": session,
            "host": host,
            "until": until,
            "from": since,
            "events": page.events,
            "content": content,
            "cursor": page.cursor,
        }))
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

/// When the process `pid` started, in ms since the epoch: from `/proc` (Linux only).
fn proc_started_ms(pid: u32) -> Option<i64> {
    if !cfg!(target_os = "linux") {
        return None;
    }
    let ticks: i64 = crate::claude::proc_start(pid)?.parse().ok()?;
    let stat = std::fs::read_to_string("/proc/stat").ok()?;
    let btime: i64 = stat.lines().find_map(|l| l.strip_prefix("btime "))?.trim().parse().ok()?;
    #[cfg(unix)]
    let hz = i64::from(u32::try_from(unsafe { libc::sysconf(libc::_SC_CLK_TCK) }).ok().filter(|h| *h > 0)?);
    #[cfg(not(unix))]
    let hz = 100;
    Some(btime * 1000 + ticks * 1000 / hz)
}

#[cfg(test)]
mod tests {
    /// Each reason a route gives is one docs/page-api.md lists, so a page can draw it.
    #[test]
    fn every_reason_is_written_down() {
        let doc = include_str!("../../../docs/page-api.md");
        for w in super::WHY {
            assert!(doc.contains(&format!("`{w}`")), "docs/page-api.md does not list the reason {w}");
        }
    }
}
