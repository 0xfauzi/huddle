//! Single-use invitations into one live session (DESIGN.md, "Invitations"): the computer that runs the session makes
//! one in Huddle's window, the first computer that opens it comes into the team and the project as a member, with an
//! ordinary signed grant to watch the session in full and, when the window named it, to write to Claude in it. Nothing
//! of it is in the team state: the secret's hash is kept here only, so no other member can open it or see it.
//!
//! - **Making** (`invited_make`, `invited_start`): only through a confirmation window, never on a computer without one
//!   (its passkey way stays as it was). The window names everything the invitation gives.
//! - **Reading** (`invited_answer` without `open`): what the join screen shows, and nothing is used.
//! - **Opening** (`invited_answer` with `open`): one at a time. The first machine that opens it has it; the same
//!   machine may open it again (its answer was lost) and gets the same. Everything the window agreed to is checked again
//!   first: the session still live and the same one, the invitation not taken back nor late, the project still holds
//!   the repository, the same team.
//! - **Taking back** (`invited_back`): at once, with the rights it gave. The session's end ends it too.

use super::{Daemon, confirm::ConfirmText, grants::Plan, log};
use crate::locks::Mutex;
use crate::{
    grant::{Pinned, Right, SessionRef, SessionScope},
    invite::{self, Holds, Line},
    net::{self, InvitedAsk, InvitedReply},
    project::{Change, Project},
    proto::{ConfirmStarted, RelayChoice, RelaySet},
    render::hhmm,
    team::TeamState,
    util,
};
use anyhow::{Result, anyhow, bail};
use iroh::EndpointId;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{collections::HashMap, sync::Arc, time::Duration};

/// Where this computer keeps the invitations it made (its own store, never the team state).
const KEY: &str = "invitations";
/// How long one can be opened, at most (the safety decision: 24 hours).
const LIFE_MS: i64 = 24 * 3_600_000;
/// How many may wait at once on this computer (a choice).
const MAX_WAITING: usize = 16;
/// How long one that is done (opened, taken back, ended, late) is still listed (a choice).
const KEEP_MS: i64 = 7 * 86_400_000;
/// How long a read or an open waits for the computer that made it.
const ASK_WAIT: Duration = Duration::from_secs(15);
/// How long the start waits for the new session to be live before it makes the invitation.
const LIVE_WAIT: Duration = Duration::from_secs(60);
/// At most how many folders the start lists.
const FOLDERS: usize = 8;

/// Why an invitation was refused, as the page tells them apart.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(super) enum Kind {
    /// Not an invitation, damaged, or not known on the computer it names.
    Bad,
    /// Another computer opened it first.
    Used,
    /// Not opened in its time.
    Late,
    /// Its maker took it back.
    TakenBack,
    /// The session it was for ended (or another one runs in its place).
    Ended,
    /// The computer that made it did not answer.
    Offline,
    /// It answered, and its Huddle knows no invitations.
    TooOld,
    /// This computer is in another team, with other people in it.
    OtherTeam,
    /// Someone in the team goes by that name.
    Taken,
    /// The name has no letters or digits.
    Name,
    /// What the window agreed to is not true any more (the project, the maker's rights in it).
    Changed,
    /// Anything else.
    Failed,
}

impl Kind {
    fn word(self) -> String {
        serde_json::to_value(self).ok().and_then(|v| v.as_str().map(String::from)).unwrap_or_default()
    }

    fn of(word: &str) -> Kind {
        serde_json::from_value::<KindIn>(json!(word)).map_or(Kind::Failed, |k| k.0)
    }
}

/// `Kind` read back from the word the other computer sent.
struct KindIn(Kind);

impl<'de> Deserialize<'de> for KindIn {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> std::result::Result<Self, D::Error> {
        let w = String::deserialize(d)?;
        let all = [
            Kind::Bad,
            Kind::Used,
            Kind::Late,
            Kind::TakenBack,
            Kind::Ended,
            Kind::Offline,
            Kind::TooOld,
            Kind::OtherTeam,
            Kind::Taken,
            Kind::Name,
            Kind::Changed,
        ];
        Ok(KindIn(all.into_iter().find(|k| k.word() == w).unwrap_or(Kind::Failed)))
    }
}

/// A refusal: its kind, and what to tell the person.
#[derive(Debug)]
pub(super) struct No(pub(super) Kind, pub(super) String, pub(super) Option<String>);

impl No {
    /// A refusal; for `Kind::Taken`, the page may offer `free` (a name nobody in the team has).
    pub(super) fn of(kind: Kind, text: String) -> No {
        No(kind, text, None)
    }
}

impl std::fmt::Display for No {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.1)
    }
}

impl std::error::Error for No {}

fn no<T>(kind: Kind, text: impl Into<String>) -> std::result::Result<T, No> {
    Err(No::of(kind, text.into()))
}

/// Who opened one.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
struct By {
    person: String,
    machine: String,
    endpoint: EndpointId,
    /// The `ts` of the member entry the machine had once it was in: the mark and the grants hold while it is the same.
    entry: i64,
    at: i64,
}

/// One invitation, as this computer keeps it. Never the secret: its hash (`invite::line_hash`).
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Row {
    id: String,
    hash: String,
    /// The team's id.
    team: String,
    /// The session's activity id, its name and its agent's.
    session: String,
    label: String,
    agent: String,
    started: i64,
    /// The project's id and name, and the repository it lists for the session.
    project: String,
    project_name: String,
    repo: String,
    /// `write` or `watch`.
    may: String,
    made: i64,
    expires: i64,
    /// `waiting`, `opened`, `taken_back` or `ended` (`late` is worked out: waiting past `expires`).
    state: String,
    by: Option<By>,
    /// The grants opening it gave.
    grants: Vec<String>,
}

impl Row {
    fn state_now(&self, now: i64) -> &str {
        if self.state == "waiting" && now >= self.expires { "late" } else { &self.state }
    }
}

/// What this daemon holds of invitations in memory.
#[derive(Default)]
pub(super) struct Invited {
    /// Each line made since this daemon started, by invitation id, for the person to copy again: never written down.
    lines: Mutex<HashMap<String, String>>,
    /// Opens one at a time: the first opener wins.
    opening: tokio::sync::Mutex<()>,
    /// Held for each read and change of the kept rows.
    rows: Mutex<()>,
    /// What each start's window led to, by its ticket, for the page.
    done: Mutex<HashMap<String, Arc<Mutex<Option<Value>>>>>,
    /// The start's steps, by its window's ticket.
    steps: Mutex<HashMap<String, Progress>>,
}

/// What the start's window asked for.
#[derive(Debug, Clone, Deserialize)]
#[serde(untagged)]
pub(super) enum Reach {
    Word(String),
    Relay { relay: String },
}

/// The steps of the start's window, as it found them before it opened.
struct Steps {
    team: Option<RelaySet>,
    connect: bool,
    /// The address to add as origin to the folder's repository, which has none.
    origin: Option<String>,
    project: Result<Project, String>,
}

/// The start's steps as the page draws them while the window's work goes on (`GET /api/confirm`), in the order they
/// run: `{step, state, said}`, state one of waiting, doing, done, failed, skipped.
type Progress = Arc<Mutex<Vec<Value>>>;

const STEPS: [&str; 7] = ["team", "reach", "claude", "remote", "project", "session", "invitation"];

fn step_set(p: &Progress, step: &str, state: &str) {
    if let Some(v) = p.lock().unwrap().iter_mut().find(|v| v["step"] == step) {
        v["state"] = json!(state);
    }
}

/// What stays once a step failed, in one sentence.
fn stays_said(stays: &[&str], project: &str) -> String {
    let words: Vec<String> = stays
        .iter()
        .filter_map(|s| match *s {
            "team" => Some("your team".to_string()),
            "claude" => Some("Claude Code connected".to_string()),
            "remote" => Some("the repository's address".to_string()),
            "project" => Some(format!("project {project}")),
            "session" => Some("the live session".to_string()),
            _ => None,
        })
        .collect();
    match words.as_slice() {
        [] => "Nothing was made.".into(),
        [one] => format!("Made and kept: {one}."),
        [rest @ .., last] => format!("Made and kept: {}, and {last}.", rest.join(", ")),
    }
}

impl Daemon {
    // ---- kept rows ----

    fn invited_rows(&self) -> Vec<Row> {
        let kept = self.inner.lock().unwrap().store.get(KEY).ok().flatten();
        kept.and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
    }

    fn invited_keep(&self, rows: &[Row]) -> Result<()> {
        let now = util::now_ms();
        let rows: Vec<&Row> = rows.iter().filter(|r| r.state == "waiting" || now - r.made < KEEP_MS).collect();
        self.inner.lock().unwrap().store.set(KEY, &serde_json::to_string(&rows)?)
    }

    /// Changes the kept rows, one change at a time.
    fn invited_change<T>(&self, f: impl FnOnce(&mut Vec<Row>) -> T) -> Result<T> {
        let _one = self.invited.rows.lock().unwrap();
        let mut rows = self.invited_rows();
        let out = f(&mut rows);
        self.invited_keep(&rows)?;
        Ok(out)
    }

    /// The machines that came in by an invitation this computer made into `team`, each with its person then and the
    /// member entry it had once in (see `verify::Record::invited`).
    pub(super) fn invited_marks(&self, team: &TeamState) -> Vec<(EndpointId, String, i64)> {
        self.invited_rows()
            .into_iter()
            .filter(|r| r.team == team.id)
            .filter_map(|r| r.by.filter(|b| b.entry > 0).map(|b| (b.endpoint, b.person, b.entry)))
            .collect()
    }

    // ---- what is checked again whenever it is used ----

    /// The project this person shares the repository through: one that is not archived, holds this machine, lists
    /// the repository and has this person as an admin (who may bring someone in).
    fn invited_project(&self, team: &TeamState, repo: &str) -> Option<Project> {
        let me = self.key.public();
        team.projects()
            .into_iter()
            .filter(|p| !p.archived && p.has(&me) && p.lists(Some(repo)))
            .find(|p| p.admins.iter().any(|a| *a == self.person))
    }

    /// What the invitation is now, or why it may not be used: what its window agreed to, checked again.
    fn invited_consent(&self, team: &TeamState, row: &Row) -> std::result::Result<Holds, No> {
        let from = self.person.clone();
        match row.state.as_str() {
            "taken_back" => return no(Kind::TakenBack, format!("{from} took this invitation back.")),
            "ended" => {
                return no(
                    Kind::Ended,
                    format!("The session it was for, {}, has ended. Ask {from} for a new one.", row.label),
                );
            }
            _ => {}
        }
        if row.team != team.id {
            return no(Kind::Bad, "This invitation is for another team.");
        }
        let Some((label, agent, started)) = self.live_facts(&row.session) else {
            return no(
                Kind::Ended,
                format!("The session it was for, {}, has ended. Ask {from} for a new one.", row.label),
            );
        };
        let me = self.key.public();
        let Some(p) = team.projects().into_iter().find(|p| p.id == row.project && !p.archived) else {
            return no(Kind::Changed, format!("Project {} is gone since this invitation was made.", row.project_name));
        };
        if !p.has(&me) || !p.lists(Some(&row.repo)) {
            return no(
                Kind::Changed,
                format!(
                    "Project {} no longer lists {} here, as it did when the invitation was made.",
                    p.name, row.repo
                ),
            );
        }
        if !p.admins.iter().any(|a| *a == self.person) {
            return no(Kind::Changed, format!("{from} can no longer bring anyone into project {}.", p.name));
        }
        Ok(Holds {
            from,
            machine: self.machine.clone(),
            team: team.shown_name(),
            team_id: team.id.clone(),
            project: p.name,
            session: label,
            session_id: row.session.clone(),
            agent: agent.to_string(),
            started,
            may: row.may.clone(),
            expires: row.expires,
        })
    }

    // ---- on the computer that made it: the network's questions ----

    /// The answer to a question about an invitation, from `joiner` (`net::InvitedProto`).
    pub(crate) async fn invited_answer(self: &Arc<Self>, joiner: EndpointId, ask: &InvitedAsk) -> InvitedReply {
        let r = if ask.open { self.invited_open(joiner, ask).await } else { self.invited_peek(joiner, ask) };
        r.unwrap_or_else(|No(kind, error, free)| InvitedReply::Err { kind: kind.word(), error, free })
    }

    fn invited_find(&self, team: &TeamState, secret: &str) -> std::result::Result<Row, No> {
        let hash = invite::line_hash(secret);
        self.invited_rows().into_iter().find(|r| r.hash == hash && r.team == team.id).ok_or_else(|| {
            No::of(
                Kind::Bad,
                "This invitation is not known on the computer it names: check that all of it was pasted, or ask for a \
                 new one."
                    .into(),
            )
        })
    }

    fn invited_peek(&self, joiner: EndpointId, ask: &InvitedAsk) -> std::result::Result<InvitedReply, No> {
        let Some(team) = self.team_state() else {
            return no(Kind::Ended, "The computer that made it is in no team now.");
        };
        let row = self.invited_find(&team, &ask.secret)?;
        let info = self.invited_consent(&team, &row)?;
        match &row.by {
            Some(b) if b.endpoint == joiner => {}
            Some(_) => {
                return no(
                    Kind::Used,
                    format!("Someone else opened it first: it works once. Ask {} for a new one.", info.from),
                );
            }
            None if row.state_now(util::now_ms()) == "late" => {
                return no(
                    Kind::Late,
                    format!(
                        "It could be opened until {} and was not. Ask {} for a new one.",
                        hhmm(row.expires),
                        info.from
                    ),
                );
            }
            None => {}
        }
        Ok(InvitedReply::Read { info })
    }

    async fn invited_open(
        self: &Arc<Self>,
        joiner: EndpointId,
        ask: &InvitedAsk,
    ) -> std::result::Result<InvitedReply, No> {
        let _one = self.invited.opening.lock().await;
        let Some(team) = self.team_state() else {
            return no(Kind::Ended, "The computer that made it is in no team now.");
        };
        let me = self.key.public();
        if joiner == me {
            return no(Kind::Bad, "This is your own invitation: send it to the person you invite.");
        }
        let member = team.member(&joiner).filter(|_| team.is_active(&joiner)).cloned();
        let (person, machine) = match &member {
            Some(m) => (m.person.clone(), m.machine.clone()),
            None => (util::slug(&ask.person), util::slug(&ask.machine)),
        };
        if person.is_empty() || machine.is_empty() {
            return no(Kind::Name, "Type a name with letters or digits. The invitation was not used.");
        }
        if member.is_none() && (person == self.person || team.active().any(|m| m.person == person)) {
            let used = |n: &str| n == self.person || team.active().any(|m| m.person == n);
            let free = (2..100).map(|i| format!("{person}{i}")).find(|n| !used(n));
            let text = format!(
                "Someone in {} is already called {person}: type another name. The invitation was not used.",
                team.shown_name()
            );
            return Err(No(Kind::Taken, text, free));
        }
        let now = util::now_ms();
        // The first opener has it: marked before anything is given, so a second one meanwhile is told it was used.
        let found = self.invited_find(&team, &ask.secret)?;
        let marked = self
            .invited_change(|rows| -> std::result::Result<(Row, Holds), No> {
                let row = rows
                    .iter_mut()
                    .find(|r| r.id == found.id)
                    .ok_or_else(|| No::of(Kind::Bad, "It is gone.".into()))?;
                let info = self.invited_consent(&team, row)?;
                match &row.by {
                    Some(b) if b.endpoint == joiner => {}
                    Some(_) => {
                        return no(
                            Kind::Used,
                            format!("Someone else opened it first: it works once. Ask {} for a new one.", info.from),
                        );
                    }
                    None if row.state_now(now) == "late" => {
                        return no(
                            Kind::Late,
                            format!(
                                "It could be opened until {} and was not. Ask {} for a new one.",
                                hhmm(row.expires),
                                info.from
                            ),
                        );
                    }
                    None => {
                        row.by = Some(By {
                            person: person.clone(),
                            machine: machine.clone(),
                            endpoint: joiner,
                            entry: 0,
                            at: now,
                        });
                        row.state = "opened".into();
                    }
                }
                Ok((row.clone(), info))
            })
            .map_err(|e| No::of(Kind::Failed, format!("{e:#}")))??;
        let (row, info) = marked;
        let failed =
            |e: anyhow::Error| No::of(Kind::Failed, format!("It is kept for this computer: open it again. ({e:#})"));
        // Into the team, as any joiner is let in: an entry this machine signs.
        if member.is_none() {
            let state = {
                let mut g = self.inner.lock().unwrap();
                let t = g.team.as_mut().ok_or_else(|| No::of(Kind::Ended, "This computer left the team.".into()))?;
                if !t.is_active(&joiner) {
                    t.put_member(&self.key, joiner, &person, &machine, true);
                }
                let state = t.clone();
                self.save_team(&g).map_err(failed)?;
                state
            };
            if let Some(net) = self.net() {
                net.broadcast(&net::Wire::State { state: Box::new(state) });
                net.dial_now();
            }
            self.activity_rescope();
        }
        let team = self.team_state().ok_or_else(|| No::of(Kind::Ended, "This computer left the team.".into()))?;
        let entry = team.member(&joiner).map_or(0, |m| m.ts);
        // Into the project, if not in it yet.
        let mut project = team
            .projects()
            .into_iter()
            .find(|p| p.id == row.project)
            .ok_or_else(|| No::of(Kind::Changed, format!("Project {} is gone.", row.project_name)))?;
        if !project.has(&joiner) {
            let (key, name) = (self.key.clone(), project.name.clone());
            self.change_projects(|t| {
                t.project_change(&key, &name, &Change { add: vec![person.clone()], ..Default::default() })?;
                Ok(String::new())
            })
            .map_err(failed)?;
            let team = self.team_state().ok_or_else(|| No::of(Kind::Ended, "This computer left the team.".into()))?;
            project = team
                .projects()
                .into_iter()
                .find(|p| p.id == row.project)
                .ok_or_else(|| failed(anyhow!("the project is gone")))?;
        }
        // The rights the window named, over this one session, pinned to this machine and the entry it has now.
        let hours = self.cfg().grants.max_hours.min(crate::config::MAX_GRANT_HOURS);
        let plan = Plan {
            grantee: person.clone(),
            to: vec![Pinned { endpoint: joiner, entry }],
            project,
            session: Some((
                SessionScope { origin: self.key.public(), session: row.session.clone() },
                row.label.clone(),
                Some(row.repo.clone()),
            )),
            minutes: gives_minutes(hours),
        };
        let mut given = vec![self.give_grant(&plan, Right::WatchFull).map_err(failed)?.id];
        if row.may == "write" {
            given.push(self.give_grant(&plan, Right::Drive).map_err(failed)?.id);
        }
        // Taken back while the rights were being given: they go again at once.
        let still = self
            .invited_change(|rows| {
                let Some(r) = rows.iter_mut().find(|r| r.id == row.id) else { return false };
                if r.state != "opened" {
                    return false;
                }
                for g in &given {
                    if !r.grants.contains(g) {
                        r.grants.push(g.clone());
                    }
                }
                if let Some(b) = r.by.as_mut() {
                    b.entry = entry;
                }
                true
            })
            .map_err(failed)?;
        if !still {
            for g in given {
                let _ = self.grant_take(Some(g), None, None, false);
            }
            return no(Kind::TakenBack, format!("{} took this invitation back.", self.person));
        }
        if row.may == "write" {
            self.invited_let_write(&row.session, &person);
        }
        log(&format!("{person} on {machine} came in by an invitation into {}", row.label));
        let state = (member.is_none()).then(|| Box::new(team.clone()));
        // A member asked as itself: the team is theirs already, but their machine gets it whole all the same.
        Ok(InvitedReply::Opened { info, state: state.or_else(|| Some(Box::new(team))) })
    }

    /// Lets `person` write to Claude in the live session `session`, now that they hold a drive grant over it from an
    /// invitation: at once if they are in it already, else as soon as they join it (`invited_write_on_join`). No window
    /// and no press of the host's: the host confirmed this right when the invitation was made.
    fn invited_let_write(&self, session: &str, person: &str) {
        let machine = {
            let st = self.joined.lock().unwrap();
            st.hosted.get(session).and_then(|h| h.guests.iter().find(|(_, g)| g.person == person).map(|(m, _)| *m))
        };
        if let Some(m) = machine {
            self.invited_write_on_join(session, person, &m);
        }
    }

    /// `person` on `machine` joined the live session `session`: one who came in by an invitation that lets them write
    /// into it writes, under the drive grant it gave and no other, unless the host set them to only watch since. A
    /// Huddle that cannot write together (or a Codex session) keeps the wheel: the grant lets the host hand it over
    /// without a window.
    pub(super) fn invited_write_on_join(&self, session: &str, person: &str, machine: &EndpointId) {
        let row = self.invited_rows().into_iter().find(|r| {
            r.session == session
                && r.state == "opened"
                && r.may == "write"
                && r.by.as_ref().is_some_and(|b| b.endpoint == *machine && b.person == person)
        });
        let Some(row) = row else { return };
        if !self.together_on(session) || !self.writes_together(machine) || self.writes_in(session, person) {
            return;
        }
        let repo = {
            let st = self.joined.lock().unwrap();
            let Some(h) = st.hosted.get(session) else { return };
            if h.together.watched.contains(person) {
                return;
            }
            h.repo.clone()
        };
        if let Some(why) = self.live_pass_fault(session, repo.as_deref()) {
            log(&format!("{person} came in by an invitation and does not write yet: {why}"));
            return;
        }
        let sref = SessionRef { session: session.to_string(), repo };
        let now = util::now_ms();
        let grant = row.grants.into_iter().find(|g| self.may_use_under(person, machine, Right::Drive, &sref, now, g));
        if let Some(g) = grant
            && let Err(e) = self.write_let(session, person, *machine, g)
        {
            log(&format!("{person} came in by an invitation and does not write: {e:#}"));
        }
    }

    /// The guests in `session` whom an invitation lets write into it and who do not, though nobody set them to only
    /// watch.
    pub(super) fn invited_not_writing(&self, session: &str) -> Vec<(String, EndpointId)> {
        let guests: Vec<(String, EndpointId)> = {
            let st = self.joined.lock().unwrap();
            let Some(h) = st.hosted.get(session) else { return Vec::new() };
            let only =
                |m: &EndpointId, p: &String| h.together.watched.contains(p) || h.together.writers.contains_key(m);
            h.guests.iter().filter(|(m, g)| !only(m, &g.person)).map(|(m, g)| (g.person.clone(), *m)).collect()
        };
        if guests.is_empty() {
            return guests;
        }
        let rows = self.invited_rows();
        let lets = |p: &str, m: &EndpointId| {
            rows.iter().any(|r| {
                r.session == session
                    && r.state == "opened"
                    && r.may == "write"
                    && r.by.as_ref().is_some_and(|b| b.endpoint == *m && b.person == p)
            })
        };
        guests.into_iter().filter(|(p, m)| lets(p, m) && self.writes_together(m)).collect()
    }

    /// The live Claude Code of `session` runs its hooks (its first one was heard): who waited only for that writes, by
    /// every check of `invited_write_on_join`.
    pub(super) fn invited_write_waiting(&self, session: &str) {
        for (person, machine) in self.invited_not_writing(session) {
            self.invited_write_on_join(session, &person, &machine);
        }
    }

    /// What gives `person`, who came into `session` by an invitation on `machine`, `right` again for `minutes`: what
    /// the invitation gave and nothing else, over this session and for that one computer. None: they did not come in
    /// so, the invitation did not give it, or the computer is not the one it let in any more.
    pub(super) fn invited_plan(
        &self,
        session: &str,
        person: &str,
        machine: &EndpointId,
        right: Right,
        minutes: u64,
    ) -> Option<Plan> {
        let team = self.team_state()?;
        let row = self.invited_opened(session, person, machine)?;
        if row.team != team.id || !(right == Right::WatchFull || right == Right::Drive && row.may == "write") {
            return None;
        }
        let entry = row.by.as_ref()?.entry;
        if entry == 0 || !team.is_active(machine) || team.member(machine)?.ts != entry {
            return None;
        }
        let project = team.projects().into_iter().find(|p| p.id == row.project && !p.archived && p.has(machine))?;
        let scope = SessionScope { origin: self.key.public(), session: row.session.clone() };
        Some(Plan {
            grantee: person.to_string(),
            to: vec![Pinned { endpoint: *machine, entry }],
            project,
            session: Some((scope, row.label.clone(), Some(row.repo.clone()))),
            minutes,
        })
    }

    fn invited_opened(&self, session: &str, person: &str, machine: &EndpointId) -> Option<Row> {
        self.invited_rows().into_iter().find(|r| {
            r.session == session
                && r.state == "opened"
                && r.by.as_ref().is_some_and(|b| b.endpoint == *machine && b.person == person)
        })
    }

    /// Rights given again to one who came into `session` by an invitation go with it: they end when it does, or when
    /// it is taken back.
    pub(super) fn invited_gave(&self, session: &str, person: &str, machine: &EndpointId, grants: &[String]) {
        if self.invited_opened(session, person, machine).is_none() {
            return;
        }
        let kept = self.invited_change(|rows| {
            for r in rows.iter_mut().filter(|r| {
                r.session == session
                    && r.state == "opened"
                    && r.by.as_ref().is_some_and(|b| b.endpoint == *machine && b.person == person)
            }) {
                for g in grants {
                    if !r.grants.contains(g) {
                        r.grants.push(g.clone());
                    }
                }
            }
        });
        if let Err(e) = kept {
            log(&format!("the rights {person} was given again are not kept with their invitation: {e:#}"));
        }
    }

    // ---- the session's end, and taking back ----

    /// The live session `session` ended here: its invitations end with it, and the rights they gave.
    pub(super) fn invited_ended(&self, session: &str) {
        let taken = self.invited_change(|rows| {
            let mut taken = Vec::new();
            for r in
                rows.iter_mut().filter(|r| r.session == session && matches!(r.state.as_str(), "waiting" | "opened"))
            {
                r.state = "ended".into();
                taken.append(&mut r.grants.clone());
            }
            taken
        });
        for g in taken.unwrap_or_default() {
            let _ = self.grant_take(Some(g), None, None, false);
        }
    }

    /// Ends the invitations into sessions that are not live here any more (Huddle started again, say).
    pub(super) fn invited_sweep(&self) {
        let gone: Vec<String> = self
            .invited_rows()
            .into_iter()
            .filter(|r| matches!(r.state.as_str(), "waiting" | "opened") && !self.is_live(&r.session))
            .map(|r| r.session)
            .collect();
        for s in gone {
            self.invited_ended(&s);
        }
    }

    /// `POST /api/invited/back`: at once, with what it gave.
    pub(super) fn invited_back(&self, id: &str) -> Result<String> {
        let team = self.team_state().ok_or_else(|| anyhow!("not in a team"))?;
        let (row, was) = self
            .invited_change(|rows| {
                let r = rows.iter_mut().find(|r| r.id == id && r.team == team.id)?;
                let was = r.state_now(util::now_ms()).to_string();
                if matches!(r.state.as_str(), "waiting" | "opened") {
                    r.state = "taken_back".into();
                }
                Some((r.clone(), was))
            })?
            .ok_or_else(|| anyhow!("No such invitation here."))?;
        for g in &row.grants {
            let _ = self.grant_take(Some(g.clone()), None, None, false);
        }
        self.invited.lines.lock().unwrap().remove(id);
        Ok(match (was.as_str(), &row.by) {
            ("opened", Some(b)) => {
                format!("Taken back. {} can no longer watch {} or write in it.", b.person, row.label)
            }
            ("waiting" | "late", _) => "Taken back: nobody can open it now.".into(),
            _ => "It was not open to anyone any more.".into(),
        })
    }

    // ---- making one ----

    /// A new invitation into the live session `session` here, kept, and its line. Only a window the person confirmed
    /// leads here.
    fn invited_new(&self, session: &str, may: &str) -> Result<String> {
        let team = self.team_state().ok_or_else(|| anyhow!("not in a team"))?;
        let (label, agent, started) =
            self.live_facts(session).ok_or_else(|| anyhow!("The session is not live any more: nothing was made."))?;
        let repo = self
            .resolve_session(session)
            .ok()
            .and_then(|(_, _, _, r)| r)
            .ok_or_else(|| anyhow!("{label} works in no repository: nothing was made."))?;
        let p = self
            .invited_project(&team, &repo)
            .ok_or_else(|| anyhow!("No project of yours lists {repo} any more: nothing was made."))?;
        let secret = invite::line_secret();
        let here = self.net().map(|n| n.addr());
        let relay = team.meta.body.relay.clone();
        let line = Line {
            team: team.id.clone(),
            secret: secret.clone(),
            maker: self.key.public(),
            relay: relay.clone(),
            ips: super::teamops::hint_ips(here.as_ref(), relay.is_some()),
        }
        .encode();
        let now = util::now_ms();
        let row = Row {
            id: ulid::Ulid::generate().to_string(),
            hash: invite::line_hash(&secret),
            team: team.id.clone(),
            session: session.to_string(),
            label,
            agent: agent.to_string(),
            started,
            project: p.id.clone(),
            project_name: p.name.clone(),
            repo,
            may: may.to_string(),
            made: now,
            expires: now + life_ms(),
            state: "waiting".into(),
            by: None,
            grants: Vec::new(),
        };
        let id = row.id.clone();
        let full = self.invited_change(|rows| {
            let waiting = rows.iter().filter(|r| r.state_now(now) == "waiting").count();
            if waiting >= MAX_WAITING {
                return true;
            }
            rows.push(row);
            false
        })?;
        if full {
            bail!("{MAX_WAITING} invitations wait to be opened already: take some back first.");
        }
        self.invited.lines.lock().unwrap().insert(id.clone(), line);
        log(&format!("an invitation into {session} was made"));
        Ok(id)
    }

    /// What the window says the invitation gives, in the order the person reads it.
    fn invited_words(&self, label: &str, project: &str, repo: &str, may: &str) -> String {
        let hours = self.cfg().grants.max_hours.min(crate::config::MAX_GRANT_HOURS);
        let lasts = if hours == 1 { "1 hour".to_string() } else { format!("{hours} hours") };
        let write = if may == "write" {
            "may write to Claude in it, without you reading it first. What they send runs with your plan and your \
             permission settings: calls your settings allow run without asking."
        } else {
            "may only watch: they cannot write to Claude in it."
        };
        format!(
            "The person you invite:\n\
             - comes into your team and into project {project}. The invitation works once: for the first computer \
             that opens it, within 24 hours.\n\
             - sees {label} from its start: every prompt, command, file edit and tool output, and Claude's replies, \
             secrets in them included.\n\
             - {write}\n\
             - does not approve commands or answer for you: permission requests wait for you.\n\
             - sees no other session in full. As anyone in project {project}, they see which of your sessions work \
             in {repo} and which files they touch, not what is in them.\n\n\
             This lasts until {label} ends, and at most {lasts} from when they open it (your setting for how long a \
             right lasts). Taking it back works at once."
        )
    }

    /// `POST /api/invited/make`: another person into a live session that runs here, through the window.
    pub(super) fn invited_make(self: &Arc<Self>, session: &str, may: &str) -> Result<ConfirmStarted> {
        let team = self.team_state().ok_or_else(|| anyhow!("not in a team"))?;
        self.invited_window_here()?;
        let (_, id, label, repo) = self.resolve_session(session)?;
        if self.live_facts(&id).is_none() {
            bail!("{label} is not live: an invitation is into a live session.");
        }
        let repo = repo.ok_or_else(|| anyhow!("{label} works in no repository, so no project can list it."))?;
        let p = self.invited_project(&team, &repo).ok_or_else(|| {
            anyhow!("No project of yours lists {repo}, or you are not an admin of the one that does: nobody can be brought in.")
        })?;
        let text = ConfirmText {
            action: format!("Invite someone into {label}"),
            body: self.invited_words(&label, &p.name, &repo, may),
            command: super::confirm::ON_THE_PAGE.into(),
        };
        let (may, sid) = (may.to_string(), id.clone());
        let slot: Arc<Mutex<Option<Value>>> = Default::default();
        let out = slot.clone();
        let started = self.begin_confirm(
            text,
            Box::new(move |d| {
                let inv = d.invited_new(&sid, &may)?;
                *out.lock().unwrap() = Some(json!({ "session": sid, "invitation": inv }));
                Ok("The invitation is made: send it to the person you invite.".into())
            }),
        )?;
        self.invited.done.lock().unwrap().insert(started.ticket.clone(), slot);
        Ok(started)
    }

    /// Refuses where no window of Huddle's can open: a computer without a screen keeps its own way in (its passkey).
    fn invited_window_here(&self) -> Result<()> {
        if self.passkey_instead().is_some() || !self.window_ready() {
            bail!(
                "This computer cannot show Huddle's window, and an invitation is made only there. On a computer \
                 without a screen, bring people in as before: they join the team, and you give them rights after \
                 comparing words."
            );
        }
        Ok(())
    }

    // ---- the start: from nothing, in one window ----

    /// `GET /api/invited/start`: what the start screen offers, and what a start's window led to.
    pub(super) async fn invited_start_get(&self, ticket: Option<&str>) -> Value {
        let team = self.team_state();
        let claude = self.agent_bin("claude").is_some();
        let why_not = (self.passkey_instead().is_some() || !self.window_ready())
            .then(|| "This computer cannot show Huddle's window, and an invitation is made only there.".to_string());
        let done =
            ticket.and_then(|t| self.invited.done.lock().unwrap().get(t).and_then(|s| s.lock().unwrap().clone()));
        let relay = team.as_ref().and_then(|t| t.meta.body.relay.clone());
        let vpn = self.net().map(|n| n.direct_addrs()).unwrap_or_default().iter().any(|a| tailscale(&a.ip()));
        json!({
            "folders": invited_folders(),
            "claude": { "found": claude, "connected": crate::claude::wired() },
            "reach": { "vpn": vpn.then(|| json!({ "name": "Tailscale" })), "relay": relay },
            "team": team.map(|t| t.shown_name()),
            "person": self.person,
            "window": why_not.is_none(),
            "why_not": why_not,
            "done": done,
        })
    }

    /// `POST /api/invited/start`: from wherever this computer is, a team if none, its way of reaching others, Claude
    /// Code connected, a project for the repository, a new live session in `folder`, and an invitation into it: all
    /// in one window, each step safe to repeat.
    pub(super) async fn invited_start(
        self: &Arc<Self>,
        conn: u64,
        folder: &str,
        may: &str,
        reach: &Reach,
        person: &str,
        remote: Option<&str>,
    ) -> Result<ConfirmStarted> {
        self.invited_window_here()?;
        let folder = self.new_session_folder(folder).map_err(|_| {
            anyhow!("{} is not a folder on this computer (any more): pick another one.", util::one_line(folder, 200))
        })?;
        let shown = util::tilde(&folder);
        // A repository others can tell from another: its origin remote's, or the address the person gave for one that has
        // none, which is added only once the window was confirmed.
        let lacks = crate::git::no_origin(&folder);
        let (repo, origin) = match (remote_repo(&folder), &lacks, remote) {
            (Some(repo), _, _) => (repo, None),
            (None, Some(crate::git::NoOrigin::NoRemote { root, .. }), Some(typed)) => {
                let (url, repo) = crate::git::remote_address(typed).map_err(|e| anyhow!(e))?;
                (repo, Some((url, util::tilde(root))))
            }
            (None, Some(crate::git::NoOrigin::NoRemote { .. }), None) => bail!(
                "{shown} has no git remote. A session is shared through the project that lists its repository, and a \
                 checkout without a remote is known only by its folder's name, which other checkouts share. Give the \
                 repository's address, or pick another folder."
            ),
            (None, ..) => bail!(
                "There is no git repository in {shown}. A session is shared through the project that lists its \
                 repository: pick a folder that holds one."
            ),
        };
        let program = self.agent_bin("claude").map(|p| p.display().to_string());
        if program.is_none() {
            bail!("Claude Code was not found on this computer: install it first.");
        }
        let team = self.team_state();
        let person_slug = util::slug(person);
        let steps = Steps {
            team: match &team {
                Some(_) => None,
                None => {
                    if person_slug.is_empty() {
                        bail!("Type your name, with letters or digits.");
                    }
                    if person_slug != self.person {
                        bail!(
                            "Huddle on this computer goes by {} until it is in a team. Start as {}, or choose your name \
                             when you start a team on the Team page.",
                            self.person,
                            self.person
                        );
                    }
                    Some(match reach {
                        Reach::Relay { relay } => {
                            RelaySet { choice: RelayChoice::Own { url: relay.clone() }, unchecked: false }
                        }
                        Reach::Word(w) if w == "near" || w == "vpn" => RelayChoice::Direct.into(),
                        Reach::Word(_) => {
                            bail!("Say how the other computer reaches this one: near, over a VPN, or a relay.")
                        }
                    })
                }
            },
            connect: !crate::claude::wired(),
            origin: origin.as_ref().map(|(url, _)| url.clone()),
            project: match team.as_ref().and_then(|t| self.invited_project(t, &repo)) {
                Some(p) => Ok(p),
                None => Err(project_name_for(team.as_ref(), &repo)),
            },
        };
        let exe = crate::setup::exe()?;
        let connect_files = if steps.connect {
            let dry = connect_claude(&exe, true).await?;
            dry.changes.iter().flat_map(|(_, c)| c.clone()).collect::<Vec<_>>()
        } else {
            Vec::new()
        };
        let env: Vec<(String, String)> = std::env::vars().collect();
        let mode = self.new_session_mode();
        let shown_program = program.clone().unwrap_or_default();
        let (_, go) = self.live_new_plan(Some(conn), &folder, env, program, None)?;
        // What pressing Confirm does, a line for each thing, in the order it is done; then what the invitation gives.
        let mut body = Vec::new();
        if let Some(r) = &steps.team {
            body.push(format!(
                "- starts your team, {}'s team, with you in it{}.",
                self.person,
                match &r.choice {
                    RelayChoice::Own { url } => format!(", reached through the relay at {url}"),
                    RelayChoice::Direct => ". Computers reach each other on the same network or over a VPN".into(),
                }
            ));
        }
        if steps.connect {
            // Only what changes: a line that says what Huddle leaves alone is for `huddle setup`, not for this window.
            let files: Vec<_> = connect_files.iter().filter(|l| !l.starts_with("not ")).cloned().collect();
            body.push(format!(
                "- connects Claude Code on this computer. This changes its settings{}.",
                if files.is_empty() { String::new() } else { format!(": {}", files.join(", ")) }
            ));
        }
        if let Some((url, root)) = &origin {
            body.push(format!(
                "- adds the remote origin, {url}, to the git repository in {root}. Nothing is fetched or pushed."
            ));
        }
        let project_name = match &steps.project {
            Ok(p) => p.name.clone(),
            Err(name) => {
                body.push(format!("- makes project {name}, listing {repo}, with you as its owner."));
                name.clone()
            }
        };
        body.push(format!(
            "- starts Claude Code ({shown_program}) in {shown}, a new session, live from its start until you end it. \
             Permission mode: {mode}: Claude Code {}. Model: Claude Code's default.{}",
            crate::live::mode_words(&mode),
            match crate::live::mode_body(&mode) {
                "" => String::new(),
                more => format!(" {more}"),
            },
        ));
        body.push("- makes one invitation into that session.".into());
        let mut body = vec![format!("Confirm does this:\n{}", body.join("\n"))];
        let mut gives = self.invited_words("the session", &project_name, &repo, may);
        if may == "write" && mode == "auto" {
            gives = gives.replace("calls your settings allow run", "calls your settings or auto mode allow run");
        }
        body.push(gives);
        body.push(
            "Nobody else can join unless you give them the right to watch it in full. The page that shows this code can \
             then send prompts and allow requests in it."
                .into(),
        );
        let text = ConfirmText {
            action: format!("Invite someone into a new Claude Code session in {shown}"),
            body: body.join("\n\n"),
            command: super::confirm::ON_THE_PAGE.into(),
        };
        let said_of = |step: &str| -> (bool, String) {
            match step {
                "team" => (steps.team.is_some(), format!("Your team, {}'s team", self.person)),
                "reach" => (
                    steps.team.is_some(),
                    match steps.team.as_ref().map(|r| &r.choice) {
                        Some(RelayChoice::Own { url }) => format!("Reached through the relay at {url}"),
                        _ => "Reached on the same network or over a VPN".into(),
                    },
                ),
                "claude" => (steps.connect, "Claude Code connected on this computer".into()),
                "remote" => (steps.origin.is_some(), format!("The repository's address, {repo}")),
                "project" => (steps.project.is_err(), format!("Project {project_name}, listing {repo}")),
                "session" => (true, format!("A new live session in {shown}")),
                _ => (true, "The invitation, for one computer".into()),
            }
        };
        let progress: Progress = Arc::new(Mutex::new(
            STEPS
                .iter()
                // Most repositories have their address: a step nobody needs is not drawn as one skipped.
                .filter(|step| **step != "remote" || steps.origin.is_some())
                .map(|step| {
                    let (needed, said) = said_of(step);
                    json!({ "step": step, "state": if needed { "waiting" } else { "skipped" }, "said": said })
                })
                .collect(),
        ));
        let prog = progress.clone();
        let slot: Arc<Mutex<Option<Value>>> = Default::default();
        let out = slot.clone();
        let may = may.to_string();
        let started = self.begin_confirm_async(
            text,
            Box::new(move |d| {
                Box::pin(async move {
                    let name = project_name.clone();
                    let r = d.invited_steps(steps, folder, repo, project_name, go, &may, &prog).await;
                    let (said, v) = match r {
                        Ok((session, inv)) => (
                            "Your session is live and the invitation is made: send it to the person you invite."
                                .to_string(),
                            json!({ "session": session, "invitation": inv }),
                        ),
                        Err((step, stays, e)) => {
                            step_set(&prog, step, "failed");
                            let stays = stays_said(&stays, &name);
                            (format!("{e:#}"), json!({ "failed": step, "why": format!("{e:#}"), "stays": stays }))
                        }
                    };
                    let failed = v.get("failed").is_some();
                    *out.lock().unwrap() = Some(v);
                    if failed { Err(anyhow!(said)) } else { Ok(said) }
                })
            }),
        )?;
        self.invited.done.lock().unwrap().insert(started.ticket.clone(), slot);
        self.invited.steps.lock().unwrap().insert(started.ticket.clone(), progress);
        Ok(started)
    }

    /// What `GET /api/confirm` adds for an invitation's window (`ticket`), beside the window's own state: the start's
    /// steps while its work goes on, the ids once it is done, or the step that failed and what stays. None for any
    /// other window, whose answer does not change.
    pub(super) fn invited_confirm(&self, ticket: &str, status: &mut Value) {
        let end = self.invited.done.lock().unwrap().get(ticket).map(|s| s.lock().unwrap().clone());
        let Some(end) = end else { return };
        let steps = self.invited.steps.lock().unwrap().get(ticket).map(|p| p.lock().unwrap().clone());
        if let Some(steps) = &steps
            && status["state"] == "pending"
            && status["answered"] == true
        {
            status["steps"] = json!(steps);
        }
        match end {
            Some(v) if v.get("failed").is_some() => {
                status["state"] = json!("failed");
                status["step"] = v["failed"].clone();
                status["message"] = v["why"].clone();
                status["stays"] = v["stays"].clone();
                if let Some(steps) = steps {
                    status["steps"] = json!(steps);
                }
            }
            Some(v) => {
                status["session"] = v["session"].clone();
                status["invitation"] = v["invitation"].clone();
            }
            None => {}
        }
    }

    /// The start's steps, in order, once the window was confirmed: the session's id and the invitation's, or the step
    /// that failed, what stays of the steps before it, and why.
    #[allow(clippy::too_many_arguments)]
    async fn invited_steps(
        self: &Arc<Self>,
        steps: Steps,
        folder: String,
        repo: String,
        project_name: String,
        go: super::live::NewLive,
        may: &str,
        prog: &Progress,
    ) -> std::result::Result<(String, String), (&'static str, Vec<&'static str>, anyhow::Error)> {
        let mut stays = Vec::new();
        if let Some(relays) = steps.team {
            step_set(prog, "team", "doing");
            if self.team_state().is_none() {
                let name = format!("{}'s team", self.person);
                let person = self.person.clone();
                let t = self
                    .found_team(&name, &person, relays, None, None)
                    .await
                    .map_err(|e| ("team", stays.clone(), e))?;
                if t.restarts {
                    stays.push("team");
                    return Err(("team", stays, anyhow!("Huddle is starting again. Press Start once more.")));
                }
            }
            stays.push("team");
            step_set(prog, "team", "done");
            // The way others reach this computer was set as the team was founded.
            step_set(prog, "reach", "done");
        }
        if steps.connect {
            step_set(prog, "claude", "doing");
            if !crate::claude::wired() {
                let exe = crate::setup::exe().map_err(|e| ("claude", stays.clone(), e))?;
                connect_claude(&exe, false).await.map_err(|e| ("claude", stays.clone(), e))?;
                // This computer's page says so at once, not once what it kept of the agents is too old.
                super::web::computer::agents_forget();
            }
            stays.push("claude");
            step_set(prog, "claude", "done");
        }
        if let Some(url) = &steps.origin {
            step_set(prog, "remote", "doing");
            let failed = |e: anyhow::Error| ("remote", stays.clone(), e);
            match remote_repo(&folder) {
                // Added since the window opened, by the person: it is the same repository, or not what was agreed to.
                Some(r) if r == repo => {}
                Some(r) => {
                    return Err(failed(anyhow!("The folder has a remote now, for {r}: nothing was changed there.")));
                }
                None => crate::git::add_origin(&folder, url).map_err(|e| {
                    failed(anyhow!("git did not add the repository's address: {}", util::one_line(&e, 200)))
                })?,
            }
            stays.push("remote");
            step_set(prog, "remote", "done");
        }
        let team = self.team_state().ok_or_else(|| ("project", stays.clone(), anyhow!("not in a team")))?;
        if self.invited_project(&team, &repo).is_none() {
            let _ = steps.project;
            step_set(prog, "project", "doing");
            self.project_create(&project_name, std::slice::from_ref(&repo))
                .map_err(|e| ("project", stays.clone(), e))?;
            stays.push("project");
        }
        step_set(prog, "project", if steps.project.is_ok() { "skipped" } else { "done" });
        step_set(prog, "session", "doing");
        let (session, _) = go(self).map_err(|e| ("session", stays.clone(), e))?;
        let until = tokio::time::Instant::now() + LIVE_WAIT;
        while !self.is_live(&session) {
            if tokio::time::Instant::now() > until || self.live_failed(&session).is_some() {
                let why = self.live_failed(&session).unwrap_or_else(|| "it did not start in time".into());
                return Err(("session", stays, anyhow!("The session did not start: {why}")));
            }
            tokio::time::sleep(Duration::from_millis(200)).await;
        }
        stays.push("session");
        step_set(prog, "session", "done");
        step_set(prog, "invitation", "doing");
        let inv = self.invited_new(&session, may).map_err(|e| ("invitation", stays.clone(), e))?;
        step_set(prog, "invitation", "done");
        Ok((session, inv))
    }

    // ---- what the page shows the maker ----

    /// `GET /api/invited?session=ID`.
    pub(super) fn invited_list(&self, session: &str) -> Value {
        let now = util::now_ms();
        let team = self.team_state().map(|t| t.id).unwrap_or_default();
        let list: Vec<Value> = self
            .invited_rows()
            .into_iter()
            .filter(|r| r.team == team && (session.is_empty() || r.session == session))
            .map(|r| {
                json!({
                    "id": r.id,
                    "session": r.session,
                    "may": r.may,
                    "made": r.made,
                    "expires": r.expires,
                    "state": r.state_now(now),
                    "by": r.by.as_ref().map(|b| json!({ "person": b.person, "machine": b.machine, "at": b.at })),
                })
            })
            .collect();
        json!({ "invitations": list })
    }

    /// `GET /api/invited/text?id=ID`: the message to send, and the line alone. Only while this daemon runs: the line is
    /// never written down, so after Huddle starts again it can no longer be shown (take it back and make another).
    pub(super) fn invited_text(&self, id: &str) -> Result<Value> {
        let team = self.team_state().ok_or_else(|| anyhow!("not in a team"))?;
        let row = self
            .invited_rows()
            .into_iter()
            .find(|r| r.id == id && r.team == team.id)
            .ok_or_else(|| anyhow!("No such invitation here."))?;
        if row.state_now(util::now_ms()) != "waiting" {
            bail!("This invitation can no longer be opened, so it is not shown.");
        }
        let line = self.invited.lines.lock().unwrap().get(id).cloned().ok_or_else(|| {
            anyhow!("Huddle started again since this invitation was made, and its line is never written down: take it back and make another.")
        })?;
        let what = if row.may == "write" { "You can both write to Claude" } else { "You can watch" };
        // (sent to another person: with its day, as "19:51" alone would be read as today)
        let until = crate::render::hhmm_on(row.expires);
        let text = format!(
            "{} invites you into a {} session, {}, in project {}. {what}. This works once, until {}.\n\n\
             1. Install Huddle: https://github.com/0xfauzi/huddle#install\n\
             2. Open Huddle, choose \u{201c}Open an invitation\u{201d}, and paste this line:\n\n{line}",
            self.person, row.agent, row.label, row.project_name, until,
        );
        Ok(json!({ "text": text, "line": line }))
    }

    // ---- on the invited computer ----

    /// `POST /api/invited/read`: what an invitation is, asked at the computer that made it. Nothing is used.
    pub(super) async fn invited_read(&self, text: &str) -> std::result::Result<Value, No> {
        let line = read_line(text)?;
        let here = self.team_state();
        let reply = match &here {
            Some(t) if t.id == line.team => match self.net() {
                Some(n) => n.ask_invited(&line.addr(), &peek_of(&line), ASK_WAIT).await,
                None => Err(anyhow!(net::OFFLINE)),
            },
            _ => {
                let bound =
                    net::bind_settled(iroh::SecretKey::generate(), line.relay.as_deref(), self.cfg().lan()).await;
                match bound {
                    Ok((endpoint, _)) => {
                        let r = net::ask_invited(&endpoint, &line.addr(), &peek_of(&line), ASK_WAIT).await;
                        endpoint.close().await;
                        r
                    }
                    Err(e) => Err(e),
                }
            }
        };
        let info = match reply.map_err(unanswered)? {
            InvitedReply::Read { info } | InvitedReply::Opened { info, .. } => info,
            InvitedReply::Err { kind, error, free } => return Err(No(Kind::of(&kind), error, free)),
        };
        if info.team_id != line.team {
            return no(Kind::Bad, "The computer it names answered for another team.");
        }
        if let Some(t) = &here
            && t.id != line.team
            && let Some(others) = others_in(t, &self.key.public())
        {
            return no(
                Kind::OtherTeam,
                format!(
                    "This computer is in {} with {others}, and a computer is in one team at a time. Leave {} first, or \
                     open the invitation on another computer. Nothing was used.",
                    t.shown_name(),
                    t.shown_name()
                ),
            );
        }
        let mine = here.as_ref().filter(|t| t.id == line.team).map(|_| self.person.clone());
        Ok(json!({
            "from": info.from,
            "machine": info.machine,
            "project": info.project,
            "session": info.session,
            "agent": info.agent,
            "started": info.started,
            "may": info.may,
            "expires": info.expires,
            "mine": mine,
        }))
    }

    /// `POST /api/invited/join`: opens the invitation as `person`, which brings this computer into the team and the
    /// project with the rights it gives. The page then joins the session (`/api/join`), once Huddle has started again
    /// as a member when it was not one.
    pub(super) async fn invited_join(self: &Arc<Self>, text: &str, person: &str) -> std::result::Result<Value, No> {
        let line = read_line(text)?;
        let me = self.key.public();
        let here = self.team_state();
        let member = here.as_ref().is_some_and(|t| t.id == line.team && t.is_active(&me));
        if let Some(t) = &here
            && t.id != line.team
            && let Some(others) = others_in(t, &me)
        {
            return no(
                Kind::OtherTeam,
                format!(
                    "This computer is in {} with {others}, and a computer is in one team at a time. Leave {} first, or \
                     open the invitation on another computer. Nothing was used.",
                    t.shown_name(),
                    t.shown_name()
                ),
            );
        }
        let ask = InvitedAsk {
            secret: line.secret.clone(),
            open: true,
            person: util::slug(person),
            machine: self.machine.clone(),
        };
        if !member && ask.person.is_empty() {
            return no(Kind::Name, "Type your name, with letters or digits.");
        }
        let reply = if member {
            match self.net() {
                Some(n) => n.ask_invited(&line.addr(), &ask, ASK_WAIT).await,
                None => Err(anyhow!(net::OFFLINE)),
            }
        } else {
            // A team of one that nobody joined: switching loses nothing, and it stays until the invitation is opened.
            let solo = here.is_some();
            let _one = self.net_lock.lock().await;
            if solo {
                self.stop_net_now().await;
            }
            let r = match net::bind_settled(self.key.clone(), line.relay.as_deref(), self.cfg().lan()).await {
                Ok((endpoint, _)) => {
                    let r = net::ask_invited(&endpoint, &line.addr(), &ask, ASK_WAIT).await;
                    endpoint.close().await;
                    r
                }
                Err(e) => Err(e),
            };
            drop(_one);
            if solo && !matches!(r, Ok(InvitedReply::Opened { .. })) {
                let _ = self.start_net().await;
            }
            r
        };
        let (info, state) = match reply.map_err(unanswered)? {
            InvitedReply::Opened { info, state } => (info, state),
            InvitedReply::Read { .. } => {
                return no(Kind::Failed, "The computer that made it answered a join as a read.");
            }
            InvitedReply::Err { kind, error, free } => return Err(No(Kind::of(&kind), error, free)),
        };
        if member {
            return Ok(
                json!({ "session": info.session_id, "host": info.from, "label": info.session, "restart": false }),
            );
        }
        let state = state.ok_or_else(|| No::of(Kind::Failed, "The computer that made it sent no team.".into()))?;
        let state = TeamState::verified(&state).map_err(|e| No::of(Kind::Failed, format!("{e:#}")))?;
        if state.id != line.team || !state.is_active(&me) {
            return no(Kind::Failed, "The team did not add this computer.");
        }
        let person = state.member(&me).map(|m| m.person.clone()).unwrap_or_default();
        {
            let mut g = self.inner.lock().unwrap();
            g.team = Some(state);
            self.save_team(&g).map_err(|e| No::of(Kind::Failed, format!("{e:#}")))?;
        }
        self.become_person(&person).map_err(|e| No::of(Kind::Failed, format!("{e:#}")))?;
        log(&format!("came into team {} by an invitation, as {person}", info.team));
        let restart = self.go_in().await;
        Ok(json!({ "session": info.session_id, "host": info.from, "label": info.session, "restart": restart }))
    }
}

/// Connects Claude Code here as the page's Connect does (`setup::apply_in`), or finds what that would change (`dry`).
async fn connect_claude(exe: &std::path::Path, dry: bool) -> Result<crate::setup::Applied> {
    let (exe, rt) = (exe.to_path_buf(), tokio::runtime::Handle::current());
    let running = super::running();
    Ok(tokio::task::spawn_blocking(move || {
        rt.block_on(crate::setup::apply_in(&exe, &["claude"], &[], None, dry, running))
    })
    .await?)
}

/// The line in what was pasted, or why it is not one.
fn read_line(text: &str) -> std::result::Result<Line, No> {
    match invite::read(text) {
        Ok(invite::Invitation::Line(l)) => Ok(l),
        Ok(_) => {
            no(Kind::Bad, "That is a team link or four words, not an invitation into a session: join the team with it.")
        }
        Err(e) => no(Kind::Bad, format!("{e:#}")),
    }
}

fn peek_of(line: &Line) -> InvitedAsk {
    InvitedAsk { secret: line.secret.clone(), open: false, person: String::new(), machine: String::new() }
}

/// Why the computer that made it gave no answer that can be used.
fn unanswered(e: anyhow::Error) -> No {
    if e.to_string() == net::TOO_OLD {
        return No::of(
            Kind::TooOld,
            "The computer that made the invitation answered, and its Huddle is too old for invitations. Ask the person \
             who sent it to update Huddle and make a new one. Nothing was used."
                .into(),
        );
    }
    No::of(
        Kind::Offline,
        "The computer that made the invitation did not answer: it may be off, asleep, or on another network. Try again \
         once it is on. Nothing was used."
            .into(),
    )
}

/// The other people in `team`, besides this machine's, if any: a computer in a team of one leaves nothing behind.
fn others_in(team: &TeamState, me: &EndpointId) -> Option<String> {
    let mut others: Vec<String> = team.active().filter(|m| m.endpoint != *me).map(|m| m.person.clone()).collect();
    others.sort();
    others.dedup();
    (!others.is_empty()).then(|| others.join(", "))
}

/// A name for the repository's project: its last part (`api` for `acme/api`), with a number when one of that name is
/// there already.
fn project_name_for(team: Option<&TeamState>, repo: &str) -> String {
    let base = util::slug(repo.rsplit('/').next().unwrap_or(repo));
    let base = if base.is_empty() { "project".to_string() } else { base };
    let taken = |n: &str| team.is_some_and(|t| t.projects().iter().any(|p| !p.archived && p.name == n));
    let mut name = base.clone();
    let mut i = 2;
    while taken(&name) {
        name = format!("{base}-{i}");
        i += 1;
    }
    name
}

/// Whether an address is one Tailscale gives a computer.
fn tailscale(ip: &std::net::IpAddr) -> bool {
    match ip {
        std::net::IpAddr::V4(v4) => v4.octets()[0] == 100 && (v4.octets()[1] & 0xc0) == 64,
        std::net::IpAddr::V6(v6) => v6.segments()[..3] == [0xfd7a, 0x115c, 0xa1e0],
    }
}

/// How long the rights an invitation gives last: the person's setting. A debug build may be told less (a file in
/// Huddle's folder), for the end-to-end test of rights that run out; never more.
fn gives_minutes(hours: u32) -> u64 {
    let most = u64::from(hours) * 60;
    #[cfg(debug_assertions)]
    if let Some(m) = std::fs::read_to_string(crate::paths::home().join("invited-gives-mins"))
        .ok()
        .and_then(|s| s.trim().parse::<u64>().ok())
    {
        return m.clamp(1, most);
    }
    most
}

/// How long an invitation can be opened: 24 hours. A debug build may be told less (`HUDDLE_INVITED_SECS`), for the
/// end-to-end test of a late one; never more.
fn life_ms() -> i64 {
    #[cfg(debug_assertions)]
    // The debug build's test seam: a file in Huddle's folder makes the next invitations short, so a test can see one
    // go late without waiting a day.
    if let Some(secs) = std::fs::read_to_string(crate::paths::home().join("invited-secs"))
        .ok()
        .and_then(|s| s.trim().parse::<i64>().ok())
    {
        return (secs * 1000).clamp(1000, LIFE_MS);
    }
    LIFE_MS
}

/// The repository a folder's origin remote names, as sessions report it (`owner/name`). A checkout without a remote is
/// known to sessions by its directory's name only, which every checkout of that name on any teammate's computer shares,
/// so a project listing it would show those sessions too: an invitation needs a remote.
fn remote_repo(folder: &str) -> Option<String> {
    let git = crate::git::lookup(folder);
    let out = util::no_window(std::process::Command::new("git"))
        .arg("-C")
        .arg(folder)
        .args(["config", "--get", "remote.origin.url"])
        .stderr(std::process::Stdio::null())
        .output()
        .ok()?;
    let url = String::from_utf8_lossy(&out.stdout).trim().to_string();
    (out.status.success() && !url.is_empty()).then_some(())?;
    git.repo
}

/// What a folder lacks for an invitation, as the page reads it: null when it has an origin remote, else `{git, root,
/// other}`: whether it is in a git repository, where, and its one other remote (`{name, url}`), to take the address of.
pub(super) fn no_remote(folder: &str) -> Value {
    match crate::git::no_origin(folder) {
        None => Value::Null,
        Some(crate::git::NoOrigin::NoRepo) => json!({ "git": false, "root": null, "other": null }),
        Some(crate::git::NoOrigin::NoRemote { root, other }) => json!({
            "git": true,
            "root": util::tilde(&root),
            "other": other.map(|(name, url)| json!({ "name": name, "url": url })),
        }),
    }
}

/// Where Claude Code last worked on this computer, from its own records of sessions (the transcripts Huddle already
/// reads): newest first, each folder once, at most `FOLDERS`. A folder that is not there any more is left out.
fn invited_folders() -> Vec<Value> {
    let Ok(dirs) = std::fs::read_dir(crate::paths::claude_dir().join("projects")) else { return Vec::new() };
    let mut files: Vec<(i64, std::path::PathBuf)> = dirs
        .flatten()
        .filter_map(|d| std::fs::read_dir(d.path()).ok())
        .flat_map(|f| f.flatten())
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "jsonl"))
        .filter_map(|p| {
            let at = std::fs::metadata(&p).ok()?.modified().ok()?;
            let ms = at.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis() as i64;
            Some((ms, p))
        })
        .collect();
    files.sort_by_key(|f| std::cmp::Reverse(f.0));
    let mut out: Vec<Value> = Vec::new();
    let mut seen = std::collections::HashSet::new();
    // Each transcript's last folder is read from its last 2 MiB: the newest 40 at most (a choice).
    for (ms, p) in files.into_iter().take(40) {
        let Some(cwd) = crate::claude::transcript_facts(&p).cwd else { continue };
        if !seen.insert(cwd.clone()) || !std::path::Path::new(&cwd).is_dir() {
            continue;
        }
        let repo = remote_repo(&cwd);
        out.push(json!({ "path": cwd, "shown": util::tilde(&cwd), "repo": repo, "last_ms": ms,
                          "no_remote": if repo.is_some() { Value::Null } else { no_remote(&cwd) } }));
        if out.len() >= FOLDERS {
            break;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    #[test]
    fn what_stays_is_one_sentence() {
        assert_eq!(super::stays_said(&[], "api"), "Nothing was made.");
        assert_eq!(super::stays_said(&["team"], "api"), "Made and kept: your team.");
        assert_eq!(
            super::stays_said(&["claude", "remote"], "api"),
            "Made and kept: Claude Code connected, and the repository's address."
        );
        assert_eq!(
            super::stays_said(&["team", "claude", "project"], "api"),
            "Made and kept: your team, Claude Code connected, and project api."
        );
    }

    use super::*;

    #[test]
    fn a_line_holds_the_team_the_secret_and_the_maker_and_reads_back_from_a_whole_message() {
        let maker = iroh::SecretKey::generate().public();
        let l = Line {
            team: "00112233445566778899aabbccddeeff".into(),
            secret: invite::line_secret(),
            maker,
            relay: None,
            ips: vec!["192.168.1.4:5000".parse().unwrap()],
        };
        let line = l.encode();
        assert!(line.starts_with("hd2-"));
        assert_eq!(Line::decode(&line).unwrap(), l);
        let msg = format!("alice invites you.\n\n2. Paste this line:\n\n{line}\n");
        assert_eq!(read_line(&msg).unwrap(), l, "a whole message is read as well as the line");
        let cut = &line[..line.len() - 5];
        assert_eq!(read_line(cut).unwrap_err().0, Kind::Bad);
        // In a session's title, as a team link is.
        let shown = crate::team::without_tickets(&format!("join with {line} please"));
        assert!(!shown.contains(&line[..30]), "{shown}");
        // The secret is 128 bits; what is kept is not it.
        assert_eq!(l.secret.len(), 32);
        assert_ne!(invite::line_hash(&l.secret), l.secret);
        assert!(!format!("{l:?}").contains(&l.secret));
    }

    #[test]
    fn kinds_read_back_from_their_words() {
        for k in [Kind::Bad, Kind::Used, Kind::Late, Kind::TakenBack, Kind::Ended, Kind::OtherTeam, Kind::Changed] {
            assert_eq!(Kind::of(&k.word()), k);
        }
        assert_eq!(Kind::of("something new"), Kind::Failed);
        assert_eq!(Kind::TakenBack.word(), "taken_back");
    }

    #[test]
    fn a_project_is_named_after_the_repository() {
        assert_eq!(project_name_for(None, "acme/api"), "api");
        assert_eq!(project_name_for(None, "acme/Web.Site"), util::slug("Web.Site"));
    }

    /// An invitation gives again only what it gave: that right, in that session, to that one computer as it came in.
    #[test]
    fn what_an_invitation_gives_again_is_what_it_gave() {
        let w = super::super::joined::tests::world();
        let team = w.a.team_state().unwrap();
        let xps = w.b.key.public();
        let entry = team.member(&xps).unwrap().ts;
        let project = team.projects().into_iter().find(|p| p.name == "web").unwrap();
        let row = |may: &str, state: &str, entry: i64| Row {
            id: "i1".into(),
            hash: "h".into(),
            team: team.id.clone(),
            session: w.id.clone(),
            label: "web-1".into(),
            agent: "claude-code".into(),
            started: 0,
            project: project.id.clone(),
            project_name: "web".into(),
            repo: "acme/web".into(),
            may: may.into(),
            made: util::now_ms(),
            expires: i64::MAX,
            state: state.into(),
            by: Some(By { person: "bob".into(), machine: "xps".into(), endpoint: xps, entry, at: 0 }),
            grants: vec![],
        };
        let keep = |r: Row| w.a.invited_change(|rows| *rows = vec![r]).unwrap();
        let plan = |who: &str, m: &EndpointId, r: Right| w.a.invited_plan(&w.id, who, m, r, 60);
        keep(row("write", "opened", entry));
        let p = plan("bob", &xps, Right::Drive).unwrap();
        assert_eq!(p.to, vec![Pinned { endpoint: xps, entry }]);
        assert_eq!(p.session.as_ref().unwrap().0.session, w.id);
        assert!(plan("bob", &xps, Right::WatchFull).is_some());
        assert!(plan("bob", &xps, Right::Approve).is_none());
        assert!(plan("bob", &w.air.public(), Right::WatchFull).is_none(), "another computer");
        assert!(plan("carol", &xps, Right::WatchFull).is_none());
        assert!(w.a.invited_plan("another", "bob", &xps, Right::WatchFull, 60).is_none());
        keep(row("watch", "opened", entry));
        assert!(plan("bob", &xps, Right::Drive).is_none(), "it gave watching only");
        for r in [row("write", "taken_back", entry), row("write", "ended", entry), row("write", "opened", entry - 1)] {
            keep(r);
            assert!(plan("bob", &xps, Right::WatchFull).is_none());
        }
    }

    /// A project's rule covers the session: one invited to write writes as soon as the live Claude Code was heard to
    /// run its hooks, and not before; whoever the host set to only watch meanwhile does not.
    #[tokio::test]
    async fn one_invited_to_write_waits_for_the_first_hook_and_then_writes() {
        use super::super::live::tests::{bob_in, live};
        for only_watch in [false, true] {
            let w = super::super::joined::tests::world();
            let (team, xps) = (w.a.team_state().unwrap(), w.b.key.public());
            live(&w).await;
            w.a.gate_set("web", &["writes".into()], &[], None).unwrap();
            let drive = w.a.give_confirmed("bob", Right::Drive, None, Some("web"));
            let by = By {
                person: "bob".into(),
                machine: "xps".into(),
                endpoint: xps,
                entry: team.member(&xps).unwrap().ts,
                at: 0,
            };
            let row = Row {
                id: "i1".into(),
                hash: "h".into(),
                team: team.id.clone(),
                session: w.id.clone(),
                label: "web-1".into(),
                agent: "claude-code".into(),
                started: 0,
                project: team.projects()[0].id.clone(),
                project_name: "web".into(),
                repo: "acme/web".into(),
                may: "write".into(),
                made: util::now_ms(),
                expires: i64::MAX,
                state: "opened".into(),
                by: Some(by),
                grants: vec![drive],
            };
            w.a.invited_change(|rows| *rows = vec![row]).unwrap();
            bob_in(&w).await;
            let info = || w.a.live_info_for_test(&w.id);
            assert!(!w.a.writes_in(&w.id, "bob"), "no hook was heard");
            assert_eq!(info().write_waits, ["bob"], "both pages can say what is waited for");
            // Another Claude Code's hook is not this one's.
            w.a.live_hook(&w.key, "prompt", Some(1));
            assert!(!w.a.writes_in(&w.id, "bob"));
            if only_watch {
                w.a.live_may(&w.id, "bob", "watch", true).unwrap();
                assert!(info().write_waits.is_empty());
            }
            w.a.live_hook(&w.key, "start", Some(4242) /* (`Engine::Test`) */);
            assert_eq!(w.a.writes_in(&w.id, "bob"), !only_watch);
            assert!(info().write_waits.is_empty());
        }
    }
}
