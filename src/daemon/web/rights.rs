//! The page's routes for rights and checks (DESIGN.md, "The page's actions"; shapes in docs/page-api.md, "Rights and
//! checks"):
//! - what was given and got over time, live and ended, with who ended each and when; per teammate, whether a right can
//!   be given now and, if not, why, in the page's words; how many windows Huddle may still open; the sessions a right
//!   can be given over (`GET /api/access`), giving (`POST /api/rights/give`) and taking back (`POST /api/rights/take`)
//!   with answers in the page's words;
//! - trying to reach one person's computers now (`GET /api/reach`, what `huddle doctor --peer` does), and the report
//!   `huddle doctor --report` writes, with what was taken out of it (`GET /api/report`);
//! - this computer's key and the team's key, for a relay server (`GET /api/keys`);
//! - what a project change drops of the rules before an agent acts (`GET /api/projects/loosens`), and the window such a
//!   change goes through (`POST /api/projects/change`, in `actions.rs`): taking a repository out of a project with
//!   rules, or ending it, lets calls run that waited, which is looser, so the window names the rules that go.

use super::*;
use crate::{
    config::MAX_GRANT_HOURS,
    grant::{self, Right},
    project::Change,
    proto::{GrantState, KeyCheck},
    util,
};
use std::collections::{BTreeMap, HashMap};

/// How far back the sessions one may give a right over are offered (a choice: a week of this person's own sessions).
const SESSIONS_BACK_MS: i64 = 7 * 86_400_000;
/// Sessions offered at most (the latest).
const MAX_SESSIONS: usize = 40;

/// A rule of the gate (`src/gate.rs`) in the page's words.
pub(crate) fn rule_words(r: &str) -> String {
    match r {
        "all" => "every tool call".into(),
        "writes" => "changes and commands".into(),
        "class:shell" => "commands".into(),
        "class:edit" | "class:write" => "changes to files".into(),
        "class:mcp" => "calls to other tools".into(),
        _ => match r.split_once(':') {
            Some(("command", c)) => format!("the command {c}"),
            Some(("path", p)) => format!("changes in {p}"),
            Some(("tool", t)) => format!("the tool {t}"),
            _ => r.to_string(),
        },
    }
}

fn approvers_words(v: &[String]) -> String {
    if crate::gate::asks_you(v) {
        "you".into()
    } else if v.is_empty() || v.iter().any(|a| a == "*") {
        "anyone you let approve".into()
    } else {
        v.join(" or ")
    }
}

/// What a policy asked, in a sentence: "changes and commands waited for bob or carol to say yes".
fn policy_words(p: &crate::proto::PolicyShown) -> String {
    let rules: Vec<String> = p.rules.iter().map(|r| rule_words(r)).collect();
    format!("{} waited for {} to say yes", super::actions::and_list(&rules), approvers_words(&p.approvers))
}

/// A right in the page's words, as the window and the drawing name it.
fn right_words(r: &str) -> &'static str {
    match r {
        "watch-full" => "watch in full",
        "drive" => "drive",
        "approve" => "approve commands",
        _ => "use a right",
    }
}

/// Why a right cannot be given: a word a program can tell apart, and a sentence for the person.
pub(super) struct WhyNot {
    pub(super) kind: &'static str,
    pub(super) words: String,
}

fn why(kind: &'static str, words: impl Into<String>) -> Option<WhyNot> {
    Some(WhyNot { kind, words: words.into() })
}

impl WhyNot {
    fn json(&self) -> Value {
        json!({ "kind": self.kind, "words": self.words })
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Loosens {
    project: String,
    #[serde(default)]
    repo: Option<String>,
    #[serde(default)]
    end: Option<String>,
}

impl Daemon {
    /// `GET` routes of this module; `None`: not one of them.
    pub(super) async fn web_rights_get(self: &Arc<Self>, path: &str, q: &HashMap<String, String>) -> Option<Response> {
        let r = |v: Result<Value>| match v {
            Ok(v) => reply_json(v),
            Err(e) => said_no(e),
        };
        let short = |k: &str| q.get(k).filter(|v| !v.is_empty() && v.len() <= 200).cloned();
        Some(match path {
            "/api/access" => r(self.page_access(short("person").as_deref())),
            "/api/keys" => reply_json(self.page_keys()),
            "/api/reach" => {
                let Some(p) = short("person") else { return Some(refuse(StatusCode::BAD_REQUEST)) };
                r(self.page_reach(&p).await)
            }
            "/api/report" => reply_json(self.page_report().await),
            "/api/projects/loosens" => {
                let Ok(b) = serde_json::from_value::<Loosens>(json!(q)) else {
                    return Some(refuse(StatusCode::BAD_REQUEST));
                };
                let change = Change {
                    remove_repos: b.repo.into_iter().collect(),
                    archive: b.end.is_some_and(|e| e == "1"),
                    ..Default::default()
                };
                r(self.rules_dropped(&b.project, &change).map(|l| json!({ "window": !l.is_empty(), "lines": l })))
            }
            _ => return None,
        })
    }

    /// Why `to` cannot be given a right over a session of this person's or a project now (`None`: it can), in the
    /// page's words. With neither a session nor a project, what holds for every right to `to`: a project shared with
    /// them is enough. The window's own limits are left to the window (see `windows` in `GET /api/access`).
    pub(super) fn give_why_not(
        &self,
        to: &str,
        session: Option<&str>,
        project: Option<&str>,
        minutes: u64,
    ) -> Option<WhyNot> {
        let Some(team) = self.team_state() else { return why("team", "This computer is in no team yet.") };
        if to == self.person {
            return why("self", "A right is for a teammate, not for you.");
        }
        if !team.active().any(|m| m.person == to) {
            return why("person", format!("No one called {to} is in {}.", team.shown_name()));
        }
        let max = self.cfg().grants.max_hours.min(MAX_GRANT_HOURS);
        if minutes == 0 || minutes > u64::from(max) * 60 {
            return why(
                "long",
                format!(
                    "A right given from this computer lasts {} at most. This computer's settings say how long.",
                    if max == 1 { "1 hour".to_string() } else { format!("{max} hours") }
                ),
            );
        }
        match self.key_check(to) {
            KeyCheck::Verified | KeyCheck::You => {}
            KeyCheck::Changed => {
                // Name the computers that came after: the rule holds for all of them, and the person knows them.
                let checks = self.key_checks(&team);
                let new: Vec<String> = team
                    .active()
                    .filter(|m| m.person == to)
                    .filter(|m| !checks.get(&m.endpoint).is_some_and(|r| r.person == to && r.current && !r.invited))
                    .map(|m| m.machine.clone())
                    .collect();
                // This computer left the team and came back after the words were compared: it is the one that came.
                let mine = team.members.get(&self.key.public().to_string()).map(|m| m.body.ts);
                let back = team
                    .active()
                    .filter(|m| m.person == to)
                    .all(|m| checks.contains_key(&m.endpoint) && mine.is_some_and(|t| m.ts < t));
                if back {
                    return why(
                        "words",
                        format!(
                            "This computer joined the team again after you compared words with {to}, and a right goes \
                             only to a teammate whose words you compared since. Compare words with {to} again first."
                        ),
                    );
                }
                let (which, came) = match new.len() {
                    0 => (format!("{to} has a computer that"), "came"),
                    1 => (format!("{to}\u{2019}s computer {}", new[0]), "came"),
                    _ => (format!("{to}\u{2019}s computers {}", super::actions::and_list(&new)), "came"),
                };
                return why(
                    "words",
                    format!(
                        "{which} {came} after you compared words, and a right goes only to a teammate whose every \
                         computer you compared. Compare words with {to} again first."
                    ),
                );
            }
            KeyCheck::Unverified if self.legacy(&team, to) => {
                return why(
                    "words",
                    format!("You compared words with {to} before Huddle asked in its window. Compare them again."),
                );
            }
            KeyCheck::Unverified | KeyCheck::Invited => {
                return why(
                    "words",
                    format!("Compare words with {to} first: a right goes only to someone whose words you compared."),
                );
            }
        }
        let me = self.key.public();
        let shared: Vec<crate::project::Project> = team
            .projects()
            .into_iter()
            .filter(|p| !p.archived && p.has(&me) && team.active().any(|m| m.person == to && p.has(&m.endpoint)))
            .collect();
        if shared.is_empty() {
            return why(
                "project",
                format!("You and {to} are in no project together. A right is over sessions in a project you share."),
            );
        }
        if let Some(name) = project {
            match shared.iter().find(|p| p.name == name || p.id == name) {
                Some(_) => {}
                None if team.project(name).is_err() => return why("project", format!("There is no project {name}.")),
                None => return why("project", format!("You and {to} are not both in {name}.")),
            }
        }
        if let Some(s) = session {
            let Ok((_, _, label, repo)) = self.resolve_session(s) else {
                return why(
                    "session",
                    "That session is not one of yours on this computer: give it from the computer it runs on.",
                );
            };
            let covers: Vec<&crate::project::Project> = shared
                .iter()
                .filter(|p| p.lists(repo.as_deref()))
                .filter(|p| project.is_none_or(|n| p.name == n || p.id == n))
                .collect();
            let place = repo.as_deref().unwrap_or("no repository");
            match (covers.len(), project) {
                (0, Some(n)) => return why("session", format!("{label} works in {place}, which {n} does not list.")),
                (0, None) => {
                    return why(
                        "session",
                        format!("{label} works in {place}, which no project of yours and {to} lists."),
                    );
                }
                (1, _) => {}
                (_, None) => {
                    let names: Vec<String> = covers.iter().map(|p| p.name.clone()).collect();
                    return why(
                        "which",
                        format!("{label} is in {} with {to}: say which.", super::actions::and_list(&names)),
                    );
                }
                _ => {}
            }
        }
        let live = self.grants_list(false).map(|g| g.iter().filter(|g| g.mine).count()).unwrap_or(0);
        if live >= grant::MAX_LIVE_PER_GRANTOR {
            return why("many", format!("You have {live} rights given that are still on. Take some back first."));
        }
        None
    }

    /// `POST /api/rights/give`: refused in the page's words when it cannot be given; else Huddle's window, which says
    /// what, to whom, over what and until when.
    pub(super) fn page_give(
        self: &Arc<Self>,
        to: &str,
        right: Right,
        session: Option<String>,
        project: Option<String>,
        minutes: u64,
    ) -> Response {
        self.page_give_all(to, &[right], session, project, minutes)
    }

    /// `page_give` for several rights over the same sessions: one window that names each (`grant_issue_several`).
    pub(super) fn page_give_all(
        self: &Arc<Self>,
        to: &str,
        rights: &[Right],
        session: Option<String>,
        project: Option<String>,
        minutes: u64,
    ) -> Response {
        if session.is_none() && project.is_none() {
            return said_no(anyhow!("Give it over one session or over a project."));
        }
        if let Some(w) = self.give_why_not(to, session.as_deref(), project.as_deref(), minutes) {
            return reply_json(json!({ "error": w.words, "why": w.kind }));
        }
        let asked = match rights {
            [right] => self.grant_issue_from_page(to, *right, session, project, minutes),
            _ => self.grant_issue_several(to, rights, session, project, minutes),
        };
        match asked {
            Ok(c) => reply_json(json!({ "confirm": c })),
            Err(e) => said_no(e),
        }
    }

    /// `POST /api/rights/take`: at once. Says what was taken back in the page's words, and lists each grant with the
    /// computers that enforce it and have not heard yet.
    pub(super) fn page_take(
        &self,
        id: Option<String>,
        to: Option<String>,
        right: Option<Right>,
        all: bool,
    ) -> Response {
        if id.is_none() && to.is_none() && !all {
            return said_no(anyhow!("Say which: one, everything given to someone, or everything."));
        }
        let taken = match self.grant_take(id, to, right, all) {
            Ok(t) => t,
            Err(e) => return said_no(e),
        };
        if taken.is_empty() {
            return reply_json(json!({ "said": "Nothing to take back: it had already ended.", "taken": [] }));
        }
        let me = &self.person;
        let mut lines: Vec<String> = Vec::new();
        // One sentence per person and direction: "bob may no longer watch in full or drive."
        let mut by: BTreeMap<(bool, String), Vec<&'static str>> = BTreeMap::new();
        for t in &taken {
            let g = &t.grant;
            let given = g.grantor == *me;
            let who = if given { g.grantee.clone() } else { g.grantor.clone() };
            let w = by.entry((given, who)).or_default();
            let r = right_words(g.right.as_str());
            if !w.contains(&r) {
                w.push(r);
            }
        }
        for ((given, who), rights) in &by {
            let rights: Vec<String> = rights.iter().map(|s| s.to_string()).collect();
            let rights = super::actions::and_list(&rights).replacen(" and ", " or ", usize::from(rights.len() == 2));
            lines.push(if *given {
                format!("{who} may no longer {rights} in your sessions.")
            } else {
                format!("You dropped what {who} gave you: you may no longer {rights} in {who}'s sessions.")
            });
        }
        let late: Vec<String> = {
            let mut v: Vec<String> = taken.iter().flat_map(|t| t.late.clone()).collect();
            v.sort();
            v.dedup();
            v
        };
        if !late.is_empty() {
            lines.push(format!(
                "{} {} not heard yet and {} when {} next {} from you, at the latest when it would have ended.",
                super::actions::and_list(&late),
                if late.len() == 1 { "has" } else { "have" },
                if late.len() == 1 { "stops" } else { "stop" },
                if late.len() == 1 { "it" } else { "they" },
                if late.len() == 1 { "hears" } else { "hear" },
            ));
        }
        let rows: Vec<Value> = taken
            .iter()
            .map(|t| {
                json!({
                    "id": t.grant.id, "right": t.grant.right.as_str(), "grantor": t.grant.grantor,
                    "grantee": t.grant.grantee, "late": t.late, "would_have_ended": t.grant.expires_at,
                })
            })
            .collect();
        reply_json(json!({ "said": lines.join(" "), "taken": rows }))
    }

    /// `GET /api/access` (`?person=` keeps the grants and people to one teammate): every grant this computer holds,
    /// given and got, live and ended (ended ones stay a day after they would have ended), with when and by whom each
    /// was ended; each teammate with whether a right can be given to them now and why not, the projects shared, how
    /// their agents' messages are handled here and how many wait; the longest a right may last; the windows Huddle may
    /// still open; and this person's sessions on this computer of the last week, which a right can be given over.
    pub(super) fn page_access(&self, person: Option<&str>) -> Result<Value> {
        let team = self.team_state().ok_or_else(|| anyhow!("This computer is in no team yet."))?;
        let domain = grant::domain(&team);
        let (ended, by, held) = {
            let g = self.inner.lock().unwrap();
            let times = g.store.revoke_times(&domain)?;
            let by: HashMap<String, String> = g
                .store
                .revokes(&domain)?
                .into_iter()
                .filter_map(|(id, s)| s.map(|s| (id, s.body.person.clone())))
                .collect();
            (times, by, g.store.held().unwrap_or_default())
        };
        let now = util::now_ms();
        let me = self.person.clone();
        let all = self.grants_list(true)?;
        let view = self.view(Some(now - SESSIONS_BACK_MS), None, None)?;
        // Each session of this computer's as the page and the window name it (`grants::page_name`).
        let called = |id: &str| {
            view.sessions.iter().find(|s| s.id == id).map(|s| {
                super::super::grants::page_name(&s.label, &s.agent, s.repo.as_deref(), s.line.as_ref(), &s.files)
            })
        };
        let live_given = all.iter().filter(|g| g.mine && g.state == GrantState::Live).count();
        let grants: Vec<Value> = all
            .into_iter()
            .filter(|g| person.is_none_or(|p| g.grantee == p || g.grantor == p))
            .map(|g| {
                let e = ended.get(&g.id);
                let ended_at = match g.state {
                    GrantState::Live => None,
                    GrantState::Expired => Some(g.expires_at),
                    _ => Some(e.map(|x| x.0).unwrap_or(g.expires_at).min(g.expires_at)),
                };
                let mut v = json!(g);
                // A session of this computer's with no name of its own: called as the window called it.
                if g.label.is_none()
                    && g.machine.as_deref() == Some(self.machine.as_str())
                    && let Some(id) = &g.session
                    && let Some(label) = called(id).or_else(|| self.resolve_session(id).ok().map(|(_, _, l, _)| l))
                {
                    v["label"] = json!(label);
                }
                v["given"] = json!(g.grantor == me);
                v["got"] = json!(g.grantee == me);
                v["live"] = json!(g.state == GrantState::Live);
                v["ended_at"] = json!(ended_at);
                // Who took it back: the grantor, or the grantee who dropped it. Null for one that ran out, or ended
                // because the team or project changed (`state: void`).
                v["ended_by"] = json!(by.get(&g.id));
                v
            })
            .collect();
        let cfg = self.cfg();
        let max_hours = cfg.grants.max_hours.min(MAX_GRANT_HOURS);
        let me_key = self.key.public();
        let mut names: Vec<String> = team.active().map(|m| m.person.clone()).filter(|p| *p != me).collect();
        names.sort();
        names.dedup();
        let people: Vec<Value> = names
            .iter()
            .filter(|p| person.is_none_or(|x| x == p.as_str()))
            .map(|p| {
                let shared: Vec<String> = team
                    .projects()
                    .into_iter()
                    .filter(|q| {
                        !q.archived && q.has(&me_key) && team.active().any(|m| m.person == *p && q.has(&m.endpoint))
                    })
                    .map(|q| q.name)
                    .collect();
                let not = self.give_why_not(p, None, None, 60);
                let theirs: Vec<&crate::proto::Message> =
                    held.iter().filter(|m| m.from.split_once('/').is_some_and(|(who, _)| who == p)).collect();
                json!({
                    "person": p,
                    "words": self.key_check(p),
                    "projects": shared,
                    "can_give": not.is_none(),
                    "why_not": not.as_ref().map(WhyNot::json),
                    "inbound": cfg.inbound.people.get(p).copied().unwrap_or(cfg.inbound.default),
                    "inbound_own": cfg.inbound.people.contains_key(p),
                    "held": theirs.len(),
                    "held_since": theirs.iter().map(|m| m.sent_at).min(),
                })
            })
            .collect();
        let mut sessions: Vec<Value> = view
            .sessions
            .iter()
            .filter(|s| s.mine && s.machine == self.machine)
            .map(|s| {
                // The name the window gives it: the page's own (`grants::page_name`).
                let name = called(&s.id).unwrap_or_else(|| s.label.clone());
                json!({
                    "id": s.id, "label": s.label, "name": name, "agent": s.agent, "repo": s.repo, "projects": s.projects,
                    "start": s.start, "end": s.end, "last_at": s.last_at, "live": s.live,
                    "line": s.line.as_ref().map(|l| l.text.clone()),
                })
            })
            .collect();
        sessions.sort_by_key(|s| -s["last_at"].as_i64().unwrap_or(0));
        sessions.truncate(MAX_SESSIONS);
        let (open, left, free_at) = self.window_room();
        let w = super::super::confirm::window_check();
        Ok(json!({
            "now": now,
            "me": me,
            "machine": self.machine,
            "team": team.shown_name(),
            "max_hours": max_hours,
            "max_hours_cap": MAX_GRANT_HOURS,
            "live_given": live_given,
            "max_live": grant::MAX_LIVE_PER_GRANTOR,
            "windows": {
                "ok": w.not_ready.is_none() || self.passkey_stands_in().is_some(),
                "why": w.not_ready.as_deref().map(super::words::page_words),
                "open": open, "left": left, "free_at": free_at,
            },
            "inbound_default": cfg.inbound.default,
            "grants": grants,
            "people": people,
            "sessions": sessions,
        }))
    }

    /// `GET /api/reach?person=`: what `huddle doctor --peer` does. Dials each computer of that person (`bob`, or
    /// `bob/laptop` for one) now, waits for each, and says how each answered, with when it was last seen before.
    async fn page_reach(self: &Arc<Self>, person: &str) -> Result<Value> {
        let team = self.team_state().ok_or_else(|| anyhow!("This computer is in no team yet."))?;
        let who = person.split_once('/').map_or(person, |(p, _)| p);
        if who == self.person {
            bail!("These are your own computers: This computer shows how they are reached.");
        }
        if !team.active().any(|m| m.person == who) {
            bail!("No one called {who} is in {}.", team.shown_name());
        }
        let before: HashMap<String, crate::proto::MachineInfo> =
            self.machines().into_iter().map(|m| (format!("{}/{}", m.person, m.machine), m)).collect();
        let started = util::now_ms();
        let Some(net) = self.net() else { bail!("This computer is not on the network now, so it reaches no one.") };
        let probe = self.probe_person(&net, person.to_string()).await;
        let machines: Vec<Value> = probe
            .machines
            .iter()
            .map(|m| {
                let b = before.get(&format!("{}/{}", m.person, m.machine));
                let secs = m.waited_ms.div_ceil(1000);
                json!({
                    "machine": m.machine,
                    "reached": m.reached,
                    "link": m.link,
                    "rtt_ms": m.rtt_ms,
                    "waited_ms": m.waited_ms,
                    "was_online": b.is_some_and(|i| i.online),
                    "last_seen": b.and_then(|i| i.last_seen),
                    "said": if m.reached {
                        match m.link.as_deref() {
                            Some("direct") => "Answered, directly.".to_string(),
                            Some("relay") => "Answered, through the relay.".to_string(),
                            _ => "Answered.".to_string(),
                        }
                    } else {
                        format!("No answer in {secs} seconds. It may be asleep, off, or on a network yours cannot reach without a relay.")
                    },
                })
            })
            .collect();
        Ok(
            json!({ "person": who, "asked": person, "at": started, "took_ms": util::now_ms() - started, "machines": machines }),
        )
    }

    /// `GET /api/report`: the report `huddle doctor --report` writes, as it would be saved, with what was taken out of
    /// it first (this computer's home folder, the account's name, email addresses: how many of each), and the file name
    /// the command would give it. The page saves it itself.
    async fn page_report(self: &Arc<Self>) -> Value {
        let info = self.doctor(None).await;
        let opts = crate::doctor::Options {
            report: Some(crate::doctor::default_report().display().to_string()),
            peer: None,
            relays: Vec::new(),
        };
        let sections = crate::doctor::sections(crate::doctor::Daemon::Answered(Box::new(info)), &opts).await;
        let now = util::now_ms();
        let (text, removed) = crate::doctor::report_parts(&sections, now, &opts);
        let file = crate::doctor::default_report();
        json!({
            "at": now,
            "text": text,
            "lines": text.lines().count(),
            "bytes": text.len(),
            "removed": removed.iter().map(|(what, n)| json!({ "what": what, "count": n })).collect::<Vec<_>>(),
            "file": file.file_name().map(|f| f.to_string_lossy().to_string()),
            "holds": [
                "the checks: Huddle's version, the network and how teammates' computers are reached, the agents connected, sessions, Huddle's window",
                "the names of the team, its people and their computers, and the addresses teammates reach this computer at",
            ],
        })
    }

    /// `GET /api/keys`: this computer's key (what teammates' computers know it by) and the team's key, which a relay
    /// server of the team's own is started with (`huddle relay serve --team KEY`). Both are public.
    pub(super) fn page_keys(&self) -> Value {
        let team = self.team_state();
        let team_key = team.as_ref().map(crate::relay::team_key);
        json!({
            "machine": self.machine,
            "machine_key": self.key.public().to_string(),
            "team": team.as_ref().map(|t| t.shown_name()),
            "team_key": team_key,
            "serve": team_key.as_ref().map(|k| crate::relay::serve_line(k, team.as_ref().and_then(|t| t.meta.body.relay.as_deref()))),
        })
    }

    /// What taking `change` away from project `which` drops of the rules this computer knows, one paragraph each:
    /// none when nothing loosens (no rules here for it, or no repository taken out and the project not ended).
    pub(super) fn rules_dropped(&self, which: &str, change: &Change) -> Result<Vec<String>> {
        if change.remove_repos.is_empty() && !change.archive {
            return Ok(Vec::new());
        }
        let team = self.team_state().ok_or_else(|| anyhow!("This computer is in no team yet."))?;
        let p = team.project(which)?;
        let me = self.key.public();
        let shown = self.gate_shown();
        let Some(pol) = shown.policies.iter().find(|x| x.project == p.id) else { return Ok(Vec::new()) };
        let mut lines = Vec::new();
        let others = "Rules others in it set on their own computers stop counting there too.";
        if change.archive {
            lines.push(format!(
                "End project {}. Its rules before an agent acts go: in its repositories ({}), {}. Your sessions there \
                 run their tool calls without asking anyone.",
                p.name,
                super::actions::and_list(&p.repos),
                policy_words(pol)
            ));
            lines.push(others.into());
            return Ok(lines);
        }
        // A repository still listed by another project with rules here keeps those.
        let covered = |r: &String| {
            team.projects().into_iter().any(|q| {
                q.id != p.id
                    && !q.archived
                    && q.has(&me)
                    && q.lists(Some(r))
                    && shown.policies.iter().any(|x| x.project == q.id)
            })
        };
        let freed: Vec<String> =
            change.remove_repos.iter().filter(|r| p.repos.contains(*r) && !covered(r)).cloned().collect();
        if freed.is_empty() {
            return Ok(Vec::new());
        }
        lines.push(format!(
            "Take {} out of project {}. The project's rules stop counting there: {}. Your sessions in {} run their \
             tool calls without asking anyone.",
            super::actions::and_list(&freed),
            p.name,
            policy_words(pol),
            if freed.len() == 1 { "it" } else { "them" }
        ));
        lines.push(others.into());
        Ok(lines)
    }

    /// The window for a project change that drops rules: it says which; once confirmed, the change is made if the
    /// project and its rules are still as the window said.
    pub(super) fn project_less_window(self: &Arc<Self>, which: &str, change: Change) -> Result<ConfirmStarted> {
        let lines = self.rules_dropped(which, &change)?;
        let team = self.team_state().ok_or_else(|| anyhow!("This computer is in no team yet."))?;
        let p = team.project(which)?;
        let action = if change.archive {
            format!("End project {} and its rules", p.name)
        } else {
            format!("Take repositories out of project {} and its rules", p.name)
        };
        let text = super::actions::page_text(action, &lines);
        let id = p.id.clone();
        self.begin_confirm_here(
            text,
            Box::new(move |d| {
                if d.rules_dropped(&id, &change)? != lines {
                    bail!(
                        "Nothing was changed: the project or its rules changed while the window was open. Ask again \
                         to see what it drops now."
                    );
                }
                d.project_change(&id, &change)
            }),
        )
    }
}
