//! The page's routes for the team, projects, rights, the gate and the approval record (see DESIGN.md, "The page's
//! actions"). Each runs the daemon work the command runs (`huddle team`, `remove`, `verify`, `project`, `grant`,
//! `revoke`, `gate`, `approvals`), with the rule the page keeps: what gives someone more goes through Huddle's window,
//! one window for all the additions one request makes, and its text says all it will do; what takes something away
//! happens at once.
//!
//! What a computer of this person's adds through the socket is unchanged (an open question for the owner): these
//! routes are the page's only.

use super::*;
use crate::{
    daemon::confirm::{ConfirmText, ON_THE_PAGE},
    gate::GateSpec,
    project::Change,
    util,
};
use std::collections::{BTreeMap, BTreeSet};

/// People or repositories one change may name, at most (a choice; a project holds more, in several changes).
const MAX_NAMES: usize = 64;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct WhoBody {
    /// A person, or one computer as `person/machine`.
    who: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct PersonBody {
    person: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CompareBody {
    person: String,
    /// The digest the words shown came from (`GET /api/people/words`): the window is for those words only.
    digest: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ProjectCreateBody {
    name: String,
    #[serde(default)]
    repos: Vec<String>,
    /// People to add once it is made: through the window.
    #[serde(default)]
    people: Vec<String>,
    #[serde(default)]
    admins: Vec<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ProjectChangeBody {
    project: String,
    /// Add people; a person already in it: let in their computers that are not yet.
    #[serde(default)]
    add: Vec<String>,
    #[serde(default)]
    remove: Vec<String>,
    #[serde(default)]
    add_repos: Vec<String>,
    #[serde(default)]
    remove_repos: Vec<String>,
    #[serde(default)]
    add_admins: Vec<String>,
    #[serde(default)]
    remove_admins: Vec<String>,
    /// End it.
    #[serde(default)]
    archive: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct GiveBody {
    to: String,
    #[serde(default)]
    right: String,
    /// Several at once, in one window that names each; or else `right`.
    #[serde(default)]
    rights: Vec<String>,
    /// One session of this person's here (its id or name), or else
    #[serde(default)]
    session: Option<String>,
    /// every session of theirs in a project.
    #[serde(default)]
    project: Option<String>,
    minutes: u64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct TakeBody {
    /// One grant, given or got, by its id.
    #[serde(default)]
    grant: Option<String>,
    /// Every grant given to this person.
    #[serde(default)]
    to: Option<String>,
    #[serde(default)]
    right: Option<String>,
    /// Every live grant given or got.
    #[serde(default)]
    all: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct GateSetBody {
    project: String,
    rules: Vec<String>,
    #[serde(default)]
    approvers: Vec<String>,
    #[serde(default)]
    wait_secs: Option<u64>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ProjectBody {
    project: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Nothing {}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RefuseBody {
    request: String,
    #[serde(default)]
    note: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CheckBody {
    /// The copy someone sent: the bundle `huddle approvals export` writes.
    copy: crate::approval::Bundle,
    /// Warnings fail too.
    #[serde(default)]
    strict: bool,
}

/// A gate window confirmed after the rules it described changed: nothing is done.
const RULES_CHANGED: &str = "Nothing changed: the project's approval rules were updated while the confirmation dialog was open. Try again to \
     review the current rules.";

/// The longest note on a refusal (a choice, the size the approval window's note takes).
const MAX_NOTE: usize = 2000;

pub(super) fn parse<T: serde::de::DeserializeOwned>(b: &[u8]) -> Option<T> {
    serde_json::from_slice(b).ok()
}

/// Names from the page: each one line, and not too many.
fn names_ok(v: &[String]) -> bool {
    v.len() <= MAX_NAMES && v.iter().all(|n| !n.is_empty() && n.len() <= 200 && util::one_line(n, 200) == *n)
}

fn right_of(s: &str) -> Option<crate::grant::Right> {
    Some(match s {
        "watch-full" => crate::grant::Right::WatchFull,
        "drive" => crate::grant::Right::Drive,
        "approve" => crate::grant::Right::Approve,
        _ => return None,
    })
}

/// `a`, `a and b`, `a, b and c`.
pub(super) fn and_list(v: &[String]) -> String {
    match v {
        [] => String::new(),
        [one] => one.clone(),
        [rest @ .., last] => format!("{} and {last}", rest.join(", ")),
    }
}

/// The words every page window ends with.
pub(super) const ONLY_IF: &str = "Confirm only if you just requested this on your Huddle page.";

/// A window for something the page asked for: `lines` say all it does, one paragraph each.
pub(super) fn page_text(action: String, lines: &[String]) -> ConfirmText {
    ConfirmText { action, body: format!("{}\n\n{ONLY_IF}", lines.join("\n\n")), command: ON_THE_PAGE.into() }
}

/// Whether a project's new rules ask no less than `before`: every rule before is kept, and no one may answer who could
/// not before (no approvers named means anyone given the right to approve, so naming some is a change of who answers,
/// and goes through the window too). How long a call waits is neither: a call that waits longer is still refused
/// unless someone says yes.
pub(super) fn asks_no_less(before: Option<&crate::proto::PolicyShown>, rules: &[String], approvers: &[String]) -> bool {
    let Some(old) = before else { return true };
    let rules_kept = old.rules.iter().all(|r| rules.contains(r));
    let approvers_kept = if old.approvers.is_empty() {
        approvers.is_empty()
    } else {
        !approvers.is_empty() && approvers.iter().all(|a| old.approvers.contains(a))
    };
    rules_kept && approvers_kept
}

impl Daemon {
    /// `GET` routes of this module; `None`: not one of them.
    pub(super) async fn web_actions_get(self: &Arc<Self>, path: &str, q: &HashMap<String, String>) -> Option<Response> {
        let r = |v: Result<Value>| match v {
            Ok(v) => reply_json(v),
            Err(e) => said_no(e),
        };
        Some(match path {
            "/api/people" => r(self.page_people()),
            "/api/people/words" => {
                let Some(p) = q.get("person").filter(|p| p.len() <= 200) else {
                    return Some(refuse(StatusCode::NOT_FOUND));
                };
                r(self.verify_code(p).map(|v| json!(v)))
            }
            "/api/projects" => r(self.page_projects()),
            "/api/rights" => r(self.grants_list(q.get("ended").is_some_and(|v| v == "1")).map(|g| json!(g))),
            "/api/gate" => {
                let this = self.clone();
                let _ = tokio::task::spawn_blocking(move || this.settings_watch()).await;
                reply_json(json!(self.gate_shown()))
            }
            "/api/approvals" => reply_json(json!(self.approvals_list())),
            "/api/record" => r(self.approval_export(q.get("redact").is_some_and(|v| v == "1")).map(|b| json!(b))),
            _ => return self.web_computer_get(path, q).await,
        })
    }

    /// `POST` routes of this module; `None`: not one of them.
    pub(super) async fn web_actions_post(
        self: &Arc<Self>,
        token: &str,
        conn: u64,
        path: &str,
        body: &[u8],
    ) -> Option<Response> {
        let done = |r: Result<String>| match r {
            Ok(said) => reply_json(json!({ "said": said })),
            Err(e) => said_no(e),
        };
        let confirm = |r: Result<ConfirmStarted>| match r {
            Ok(c) => reply_json(json!({ "confirm": c })),
            Err(e) => said_no(e),
        };
        macro_rules! body {
            ($t:ty) => {
                match parse::<$t>(body) {
                    Some(b) => b,
                    None => return Some(refuse(StatusCode::BAD_REQUEST)),
                }
            };
        }
        Some(match path {
            // ---- the team and its people ----
            "/api/people/remove" => {
                let b = body!(WhoBody);
                confirm(self.remove_start(&b.who, true))
            }
            "/api/people/compare" => {
                let b = body!(CompareBody);
                confirm(self.verify_start(&b.person, &b.digest, true))
            }
            "/api/people/forget" => {
                let b = body!(PersonBody);
                done(self.verify_forget(&b.person))
            }
            // ---- projects ----
            "/api/projects/create" => {
                let b = body!(ProjectCreateBody);
                if !names_ok(&b.repos) || !names_ok(&b.people) || !names_ok(&b.admins) || b.name.len() > 200 {
                    return Some(refuse(StatusCode::BAD_REQUEST));
                }
                self.page_project_create(b)
            }
            "/api/projects/change" => {
                let b = body!(ProjectChangeBody);
                let lists = [&b.add, &b.remove, &b.add_repos, &b.remove_repos, &b.add_admins, &b.remove_admins];
                if !lists.iter().all(|l| names_ok(l)) || b.project.len() > 200 {
                    return Some(refuse(StatusCode::BAD_REQUEST));
                }
                self.page_project_change(b)
            }
            // ---- rights ----
            "/api/rights/give" => {
                let b = body!(GiveBody);
                let names = if b.rights.is_empty() { vec![b.right] } else { b.rights };
                let rights: Option<Vec<_>> = names.iter().map(|r| right_of(r)).collect();
                let Some(rights) = rights.filter(|r| r.len() <= 3) else {
                    return Some(refuse(StatusCode::BAD_REQUEST));
                };
                // A session alone, a project alone, or a session with the project it goes by; refused in the
                // page's words where it cannot be given (web/rights.rs).
                self.page_give_all(&b.to, &rights, b.session, b.project, b.minutes)
            }
            "/api/rights/take" => {
                let b = body!(TakeBody);
                let right = match b.right.as_deref().map(right_of) {
                    Some(None) => return Some(refuse(StatusCode::BAD_REQUEST)),
                    Some(r) => r,
                    None => None,
                };
                self.page_take(b.grant, b.to, right, b.all)
            }
            // ---- the gate ----
            "/api/gate/set" => {
                let b = body!(GateSetBody);
                if !names_ok(&b.rules) || !names_ok(&b.approvers) {
                    return Some(refuse(StatusCode::BAD_REQUEST));
                }
                self.page_gate_set(b).await
            }
            "/api/gate/clear" => {
                let b = body!(ProjectBody);
                confirm(self.page_gate_clear_window(&b.project))
            }
            "/api/gate/off" => {
                body!(Nothing);
                confirm(self.page_gate_off_window())
            }
            "/api/gate/on" => {
                body!(Nothing);
                match self.gate_turn(true) {
                    Ok(_) => reply_json(self.gate_settled().await),
                    Err(e) => said_no(e),
                }
            }
            // ---- approvals and the record ----
            "/api/approvals/refuse" => {
                let b = body!(RefuseBody);
                if b.note.len() > MAX_NOTE {
                    return Some(refuse(StatusCode::BAD_REQUEST));
                }
                done(self.refuse_approval(&b.request, &b.note))
            }
            "/api/record/check" => {
                let b = body!(CheckBody);
                reply_json(words::page_words_deep(self.page_record_check(&b.copy, b.strict)))
            }
            _ => return self.web_computer_post(token, conn, path, body).await,
        })
    }

    /// `GET /api/people`: each person in the team, with who let them in and when, their computers (online, how
    /// reached, last seen, who let each in), and whether this computer compared words with them. People taken out are
    /// listed too, as `removed`, with when. And the invitations nobody has used yet, as `invites`.
    pub(super) fn page_people(&self) -> Result<Value> {
        let team = self.team_state().ok_or_else(|| anyhow!("This machine isn't in a team yet."))?;
        let me = self.key.public();
        let checks = self.key_checks(&team);
        let compared_at = {
            let key = crate::verify::team_key(&team.id, &team.founder);
            self.inner.lock().unwrap().store.key_check_times(&key).unwrap_or_default()
        };
        let shown: HashMap<String, crate::proto::MachineInfo> =
            self.machines().into_iter().map(|m| (m.endpoint.clone(), m)).collect();
        let name = |e: &iroh::EndpointId| team.member(e).map(|m| (m.person.clone(), m.machine.clone()));
        let mut people: BTreeMap<String, Vec<Value>> = BTreeMap::new();
        let mut first: BTreeMap<String, (i64, Option<String>)> = BTreeMap::new();
        // A person taken out and let in again joined when their computer now in the team did: their first join
        // counts only while none of their computers is in the team.
        let mut first_any: BTreeMap<String, (i64, Option<String>)> = BTreeMap::new();
        for s in team.members.values() {
            let m = &s.body;
            // A computer that left (or was taken out) and was let in again: its latest admission is its member
            // entry, signed by whoever let it in this time; the first one stays in `admissions`.
            let again = m.active && s.by != m.endpoint;
            let admitted = team
                .admissions
                .get(&m.endpoint.to_string())
                .map(|a| if again && s.body.ts > a.body.ts { s } else { a });
            // The founder's first computer let itself in.
            let by = admitted.filter(|a| a.by != m.endpoint).and_then(|a| name(&a.by));
            let joined = admitted.map(|a| a.body.ts);
            let info = shown.get(&m.endpoint.to_string());
            let by_other = by.as_ref().filter(|(p, _)| *p != m.person).map(|(p, _)| p.clone());
            if let Some(at) = joined {
                for (map, counts) in [(&mut first, m.active), (&mut first_any, true)] {
                    if !counts {
                        continue;
                    }
                    let f = map.entry(m.person.clone()).or_insert((at, by_other.clone()));
                    if at < f.0 {
                        *f = (at, by_other.clone());
                    }
                }
            }
            // How it came in: with an invite made for one (four words, or a one-time link), which then names it
            // as its user, or else with the team link.
            let used = team.invites.iter().find(|(_, i)| !i.body.reusable && i.body.used_by == Some(m.endpoint));
            let came_by = match (used, joined) {
                (Some((_, i)), _) if i.body.person.is_some() => Some("own"),
                (Some(_), _) => Some("words"),
                (None, Some(_)) if by.is_some() => Some("link"),
                _ => None,
            };
            people.entry(m.person.clone()).or_default().push(json!({
                "came_by": came_by,
                "invite": used.map(|(h, _)| self.invite_id(h)),
                "machine": m.machine,
                "key": m.endpoint.fmt_short().to_string(),
                "me": m.endpoint == me,
                "active": m.active,
                "removed_at": (!m.active).then_some(m.ts),
                // Taken out by the computer itself: its person left (`huddle leave`), nobody took it out.
                "left": !m.active && s.by == m.endpoint,
                // Who took it out, when someone did: said beside "is out of the team" on everyone's page.
                "out_by": (!m.active && s.by != m.endpoint).then(|| name(&s.by).map(|(p, _)| p)).flatten(),
                "joined": joined,
                "let_in_by": by.map(|(p, mach)| json!({ "person": p, "machine": mach })),
                "online": info.is_some_and(|i| i.online),
                "link": info.and_then(|i| i.link.clone()),
                // How it was last reached, also once offline: a computer that came through the relay is not reached
                // while this one cannot reach the relay, which is not the same as being away.
                "last_link": self.net().and_then(|n| n.last_relay(&m.endpoint)).map(|r| if r { "relay" } else { "direct" }),
                "rtt_ms": info.and_then(|i| i.rtt_ms),
                "last_seen": info.and_then(|i| i.last_seen),
                // It runs an older Huddle, still on Reason's relays and public address lookup from its side.
                "older": info.is_some_and(|i| i.older_network),
                // Whether this computer compared words that cover this key, and when (null for this person's own).
                // (a computer that came in by an invitation is bound as a compared one is, and is not one: words were
                // never compared for it)
                "compared": (m.person != self.person).then(|| {
                    checks.get(&m.endpoint).is_some_and(|r| r.person == m.person && r.current && !r.invited)
                }),
                "compared_at": (m.person != self.person)
                    .then(|| checks.get(&m.endpoint).filter(|r| r.person == m.person && r.current && !r.invited))
                    .flatten()
                    .and_then(|_| compared_at.get(&m.endpoint.to_string()).copied()),
            }));
        }
        let out: Vec<Value> = people
            .into_iter()
            .map(|(person, computers)| {
                let active = computers.iter().any(|c| c["active"] == json!(true));
                let (joined, let_in_by) =
                    first.get(&person).or_else(|| first_any.get(&person)).cloned().unwrap_or((0, None));
                json!({
                    "person": person,
                    "me": person == self.person,
                    "removed": !active,
                    "joined": (joined > 0).then_some(joined),
                    "let_in_by": let_in_by,
                    "online": computers.iter().any(|c| c["online"] == json!(true)),
                    "keys": if active { json!(self.person_keys(&team, &checks, &person)) } else { Value::Null },
                    "computers": computers,
                })
            })
            .collect();
        // The invitations nobody has used: who made each and how long it works, never its words or its link. One for
        // another computer of a person's is shown to that person only.
        let invites: Vec<Value> = team
            .open_invites()
            .into_iter()
            .filter(|i| i.body.person.as_ref().is_none_or(|p| *p == self.person))
            .filter_map(|i| {
                let (person, machine) = name(&i.by)?;
                Some(json!({
                    "id": self.invite_id(&i.body.hash),
                    "by": person,
                    "machine": machine,
                    "own": i.body.person.is_some(),
                    "made": i.body.ts,
                    "until": i.body.expires,
                }))
            })
            .collect();
        Ok(json!({
            "team": team.shown_name(),
            "me": self.person,
            "machine": self.machine,
            "people": out,
            "invites": invites,
        }))
    }

    /// `GET /api/projects`: the team's projects as `huddle project` lists them, and the repositories this computer's
    /// sessions ran in (for a new project).
    fn page_projects(&self) -> Result<Value> {
        let projects = self.projects()?;
        let seen: BTreeSet<String> = self
            .inner
            .lock()
            .unwrap()
            .store
            .activity_repos(&self.key.public().to_string())
            .unwrap_or_default()
            .into_iter()
            .flatten()
            .collect();
        Ok(json!({ "projects": projects, "repos_seen_here": seen }))
    }

    /// `POST /api/projects/create`: made at once (only its maker is in it); people and admins to add go through one
    /// window.
    fn page_project_create(self: &Arc<Self>, b: ProjectCreateBody) -> Response {
        let said = match self.project_create(&b.name, &b.repos) {
            Ok(s) => s,
            Err(e) => return said_no(e),
        };
        if b.people.is_empty() && b.admins.is_empty() {
            return reply_json(json!({ "said": said, "project": util::slug(&b.name) }));
        }
        let mut people = b.people;
        // An admin is in the project too.
        for a in &b.admins {
            if !people.contains(a) {
                people.push(a.clone());
            }
        }
        let change = Change { add: people, add_admins: b.admins, ..Default::default() };
        let name = util::slug(&b.name);
        match self.project_add_window(&name, change) {
            Ok(c) => reply_json(json!({ "said": said, "project": name, "confirm": c })),
            Err(e) => reply_json(json!({ "said": said, "project": name, "error": format!("{e:#}") })),
        }
    }

    /// `POST /api/projects/change`: what takes away happens at once; what adds goes through one window that lists it
    /// all.
    fn page_project_change(self: &Arc<Self>, b: ProjectChangeBody) -> Response {
        let less = Change {
            remove: b.remove,
            remove_repos: b.remove_repos,
            remove_admins: b.remove_admins,
            archive: b.archive,
            ..Default::default()
        };
        let more = Change { add: b.add, add_repos: b.add_repos, add_admins: b.add_admins, ..Default::default() };
        let mut out = json!({});
        // Taking a repository out of a project with rules here, or ending it, drops rules: that is looser, so the
        // window says which go (web/rights.rs).
        match self.rules_dropped(&b.project, &less) {
            Ok(l) if !l.is_empty() => {
                if more != Change::default() {
                    return said_no(anyhow!(
                        "Make removals and additions separately — removing items drops approval rules."
                    ));
                }
                return match self.project_less_window(&b.project, less) {
                    Ok(c) => reply_json(json!({ "confirm": c })),
                    Err(e) => said_no(e),
                };
            }
            Err(e) => return said_no(e),
            Ok(_) => {}
        }
        if less != Change::default() {
            match self.project_change(&b.project, &less) {
                Ok(s) => out["said"] = json!(s),
                Err(e) => return said_no(e),
            }
        }
        if more != Change::default() {
            if less.archive {
                return said_no(anyhow!("Can't add people or repos to an archived project."));
            }
            match self.project_add_window(&b.project, more) {
                Ok(c) => out["confirm"] = json!(c),
                Err(e) => out["error"] = json!(format!("{e:#}")),
            }
        }
        if out.as_object().is_some_and(|o| o.is_empty()) {
            return said_no(anyhow!("Nothing to change."));
        }
        reply_json(out)
    }

    /// One window for every addition to a project: people (or the computers of people in it that are not yet),
    /// repositories, admins. The change is tried on a copy of the team first, so a change that would be refused is
    /// refused before any window.
    fn project_add_window(self: &Arc<Self>, which: &str, change: Change) -> Result<ConfirmStarted> {
        let team = self.team_state().ok_or_else(|| anyhow!("This machine isn't in a team yet."))?;
        let (p, lines) = project_add_lines(&self.key, &team, which, &change)?;
        let text = page_text(format!("Add to project {}", p.name), &lines);
        let which = p.id.clone();
        self.begin_confirm(
            text,
            Box::new(move |d| {
                // The window said who and what comes in. A computer that joined, or a change made, while it was open
                // would let in more than it said: then nothing is added, and the page asks again.
                let team = d.team_state().ok_or_else(|| anyhow!("This machine isn't in a team anymore."))?;
                let (p, now) = project_add_lines(&d.key, &team, &which, &change)?;
                if now != lines {
                    bail!(
                        "Nothing added: project {} or its members' machines changed while the confirmation dialog was \
                         open. Try again to review the updated changes.",
                        p.name
                    );
                }
                d.project_change(&which, &change)
            }),
        )
    }
}

/// What adding `change` to project `which` does, one paragraph each, as the window says it. Tried on a copy of the
/// team, so a change that would be refused is refused here.
fn project_add_lines(
    key: &iroh::SecretKey,
    team: &crate::team::TeamState,
    which: &str,
    change: &Change,
) -> Result<(crate::project::Project, Vec<String>)> {
    let p = team.project(which)?;
    let after = team.clone().project_change(key, which, change)?;
    let machines_of = |person: &str| -> Vec<(iroh::EndpointId, String)> {
        team.active().filter(|m| m.person == person).map(|m| (m.endpoint, m.machine.clone())).collect()
    };
    let mut lines = Vec::new();
    let repos = if after.repos.is_empty() {
        "none yet".to_string()
    } else if after.repos.iter().any(|r| r == crate::project::EVERY) {
        "every repository, and sessions outside any".to_string()
    } else {
        and_list(&after.repos)
    };
    for person in &change.add {
        let now_in: Vec<String> = after
            .people
            .get(person)
            .map(|ms| machines_of(person).into_iter().filter(|(e, _)| ms.contains(e)).map(|(_, n)| n).collect())
            .unwrap_or_default();
        let new: Vec<String> =
            machines_of(person).into_iter().filter(|(e, n)| !p.has(e) && now_in.contains(n)).map(|(_, n)| n).collect();
        if new.is_empty() {
            continue;
        }
        lines.push(if p.people.contains_key(person) {
            format!(
                "Add {person}'s {} {} to project {}: {} will see teammates' sessions in this project and be able to \
                 message them.",
                if new.len() == 1 { "machine" } else { "machines" },
                and_list(&new),
                p.name,
                if new.len() == 1 { "it" } else { "they" },
            )
        } else {
            format!(
                "Add {person} to project {}: {person}'s {} {} will see teammates' sessions in its repositories \
                 ({repos}) and exchange messages; teammates will see {person}'s sessions there too.",
                p.name,
                if new.len() == 1 { "machine" } else { "machines" },
                and_list(&new),
            )
        });
    }
    let added_repos: Vec<String> = after.repos.iter().filter(|r| !p.repos.contains(r)).cloned().collect();
    if !added_repos.is_empty() {
        let who: Vec<String> = after.people.keys().cloned().collect();
        lines.push(format!(
            "Add {} to project {}: project members ({}) will see each other's sessions and exchange messages there.",
            if added_repos.iter().any(|r| r == crate::project::EVERY) {
                "all repositories (including sessions outside any repo)".to_string()
            } else {
                and_list(&added_repos)
            },
            p.name,
            and_list(&who)
        ));
    }
    let added_admins: Vec<String> = after.admins.iter().filter(|a| !p.admins.contains(a)).cloned().collect();
    if !added_admins.is_empty() {
        lines.push(format!(
            "Make {} {} of project {}: they can add or remove members, repositories, and admins, or archive the \
             project.",
            and_list(&added_admins),
            if added_admins.len() == 1 { "an admin" } else { "admins" },
            p.name
        ));
    }
    if lines.is_empty() {
        bail!("Nothing to add: everything listed is already in project {}.", p.name);
    }
    Ok((p, lines))
}

impl Daemon {
    /// `POST /api/gate/set`: a policy that asks no less than the one before (at least the same rules, and no other
    /// approvers) is set at once; any other goes through the window.
    async fn page_gate_set(self: &Arc<Self>, b: GateSetBody) -> Response {
        let shown = self.gate_shown();
        // Read as it will be set (rules as the gate writes them), before anything is decided.
        let p = match self.gate_project(&b.project) {
            Ok(p) => p,
            Err(e) => return said_no(e),
        };
        let policy = match crate::gate::parse_policy(&p.id, &b.rules, &b.approvers, b.wait_secs) {
            Ok(p) => p,
            Err(e) => return said_no(e),
        };
        if let Err(e) = self.gate_approvers_ok(&b.approvers) {
            return said_no(e);
        }
        let before = shown.policies.iter().find(|x| x.project == p.id).cloned();
        if asks_no_less(before.as_ref(), &policy.rules, &policy.approvers) {
            return match self.gate_set(&p.id, &b.rules, &b.approvers, b.wait_secs) {
                Ok(_) => reply_json(self.gate_settled().await),
                Err(e) => said_no(e),
            };
        }
        let who = if crate::gate::asks_you(&b.approvers) {
            "you (Claude Code prompts you directly; Codex denies them)".to_string()
        } else if b.approvers.is_empty() {
            "anyone with approval access".to_string()
        } else {
            b.approvers.join(" or ")
        };
        // The rules in the page's words ("commands", "changes to files"), never as the gate writes them.
        let words =
            |rules: &[String]| and_list(&rules.iter().map(|r| super::rights::rule_words(r)).collect::<Vec<_>>());
        let mut lines = vec![format!(
            "In project {}, {} in your sessions will wait up to {} for approval from {who}, then be denied.",
            p.name,
            words(&policy.rules),
            // as the page says it: "5 minutes", "90 seconds"
            match policy.wait_secs {
                60 => "1 minute".to_string(),
                s if s % 60 == 0 => format!("{} minutes", s / 60),
                s => format!("{s} seconds"),
            }
        )];
        if let Some(old) = &before {
            let dropped: Vec<String> = old.rules.iter().filter(|r| !policy.rules.contains(r)).cloned().collect();
            if !dropped.is_empty() {
                let w = words(&dropped);
                let mut c = w.chars();
                let w = c.next().map(|f| f.to_uppercase().chain(c).collect::<String>()).unwrap_or_default();
                lines.push(format!("{w} will no longer require approval and will run immediately."));
            }
            if old.approvers != policy.approvers {
                lines.push(format!(
                    "Previously required approval from {}.",
                    if crate::gate::asks_you(&old.approvers) {
                        "you".into()
                    } else if old.approvers.is_empty() {
                        "anyone with approval access".into()
                    } else {
                        old.approvers.join(" or ")
                    }
                ));
            }
        }
        if !shown.on {
            lines.push(
                "The approval gate is currently off on this machine; rules take effect once it's turned back on."
                    .into(),
            );
        }
        let text = page_text(format!("Update approval rules for {}", p.name), &lines);
        let (project, rules, approvers, wait) = (b.project, b.rules, b.approvers, b.wait_secs);
        let id = p.id.clone();
        let r = self.begin_confirm_here_async(
            text,
            Box::new(move |d| {
                Box::pin(async move {
                    // The window said what the rules were before; rules changed while it was open would go too.
                    if d.gate_shown().policies.iter().find(|x| x.project == id) != before.as_ref() {
                        bail!(RULES_CHANGED);
                    }
                    d.gate_set(&project, &rules, &approvers, wait)?;
                    let settled = d.gate_settled().await;
                    Ok(format!("Updated approval rules for {project}. {}", settled["said"].as_str().unwrap_or("")))
                })
            }),
        );
        match r {
            Ok(c) => reply_json(json!({ "confirm": c })),
            Err(e) => said_no(e),
        }
    }

    fn page_gate_clear_window(self: &Arc<Self>, project: &str) -> Result<ConfirmStarted> {
        let p = self.gate_project(project)?;
        let shown = self.gate_shown();
        let old = shown
            .policies
            .iter()
            .find(|x| x.project == p.id)
            .ok_or_else(|| anyhow!("Project {} has no approval rules.", p.name))?;
        let lines = vec![format!(
            "Remove approval rules for project {}: matching tool calls ({}) in your sessions will run without asking \
             anyone.",
            p.name,
            and_list(&old.rules)
        )];
        let text = page_text(format!("Remove approval rules for {}", p.name), &lines);
        let id = p.id.clone();
        let said = old.clone();
        self.begin_confirm_here_async(
            text,
            Box::new(move |d| {
                Box::pin(async move {
                    if d.gate_shown().policies.iter().find(|x| x.project == id) != Some(&said) {
                        bail!(RULES_CHANGED);
                    }
                    d.gate_clear(&id)?;
                    let settled = d.gate_settled().await;
                    Ok(format!("Removed approval rules for {}. {}", p.name, settled["said"].as_str().unwrap_or("")))
                })
            }),
        )
    }

    fn page_gate_off_window(self: &Arc<Self>) -> Result<ConfirmStarted> {
        let shown = self.gate_shown();
        if !shown.on {
            bail!("The approval gate is already off on this machine.");
        }
        let names: Vec<String> = shown.policies.iter().map(|p| p.name.clone()).collect();
        let mut lines = vec![
            "Turn off the approval gate on this machine: tool calls in your local sessions will run without teammate \
             approval in all projects, and Huddle's hook entries will be removed from Claude Code and Codex settings."
                .to_string(),
        ];
        if !names.is_empty() {
            lines.push(format!("Projects affected: {}.", and_list(&names)));
        }
        lines.push("This change is recorded in the approval log so teammates auditing it can see it.".into());
        let text = page_text("Turn off approval gate on this machine".into(), &lines);
        self.begin_confirm_here_async(
            text,
            Box::new(move |d| {
                Box::pin(async move {
                    d.gate_turn(false)?;
                    let settled = d.gate_settled().await;
                    Ok(format!("Approval gate turned off on this machine. {}", settled["said"].as_str().unwrap_or("")))
                })
            }),
        )
    }

    /// Once the gate changed: the agents' settings files as the gate now needs them (the code `huddle gate` runs,
    /// `setup::settle_gate`), then the settings watch, as the command asks for once it wrote them. The gate as it
    /// stands, with what changed in the files.
    pub(super) async fn gate_settled(self: &Arc<Self>) -> Value {
        let g = self.gate_shown();
        let g2 = g.clone();
        let lines = tokio::task::spawn_blocking(move || crate::setup::settle_gate(&g2))
            .await
            .map_err(|e| anyhow!("{e}"))
            .and_then(|r| r);
        let this = self.clone();
        let _ = tokio::task::spawn_blocking(move || this.settings_watch()).await;
        let (lines, said) = match lines {
            Ok(l) => {
                let changed: Vec<&String> = l.iter().filter(|l| l.starts_with("updated")).collect();
                let said = if changed.is_empty() {
                    "Agent settings are already up to date.".to_string()
                } else {
                    format!(
                        "Updated: {}.",
                        changed.iter().map(|s| s.trim_start_matches("updated ")).collect::<Vec<_>>().join(", ")
                    )
                };
                (l, said)
            }
            Err(e) => (Vec::new(), format!("Couldn't update agent settings: {e:#}")),
        };
        json!({ "gate": self.gate_shown(), "files": lines, "said": said, "spec": g.spec.as_ref().map(|s: &GateSpec| json!(s)) })
    }

    /// `POST /api/record/check`: the offline check `huddle approvals verify FILE` runs (`approval::verify_bundle`), of a
    /// copy someone sent. When this computer is in a team, the copy is held to it: rows of any other team fail.
    pub(super) fn page_record_check(&self, copy: &crate::approval::Bundle, strict: bool) -> Value {
        let team = self.team_state().map(|t| (t.id.clone(), t.founder));
        let pinned = team.is_some();
        let o = crate::approval::VerifyOpts {
            since: None,
            strict,
            witnesses: Vec::new(),
            team,
            approvers: Vec::new(),
            guests: Vec::new(),
        };
        let report = crate::approval::verify_bundle(copy, &o, util::now_ms());
        // The computer by its name where this team or the copy's own team knows it; whether its commands were left
        // out (`export --redact`): no row has a tool call's input.
        let name = self
            .team_state()
            .and_then(|t| t.member(&copy.machine).map(|m| m.machine.clone()))
            .or_else(|| copy.team.as_ref().and_then(|t| t.member(&copy.machine).map(|m| m.machine.clone())));
        let left_out = !copy.rows.iter().any(|r| {
            serde_json::from_str::<Value>(&r.body).is_ok_and(|b| b.get("input").is_some_and(|i| !i.is_null()))
        });
        // The computers whose keys signed its answers, by name where a team knows the key (else the short key).
        let mut signers: Vec<String> = Vec::new();
        for a in &report.allows {
            let n = self
                .team_state()
                .and_then(|t| t.member(&a.machine).map(|m| m.machine.clone()))
                .or_else(|| copy.team.as_ref().and_then(|t| t.member(&a.machine).map(|m| m.machine.clone())))
                .unwrap_or_else(|| a.machine.fmt_short().to_string());
            if !signers.contains(&n) {
                signers.push(n);
            }
        }
        json!({
            "report": report,
            "signers": signers,
            "held_to_this_team": pinned,
            "person": copy.person,
            "machine": copy.machine.fmt_short().to_string(),
            "machine_name": name,
            "exported_at": copy.exported_at,
            "commands_left_out": left_out,
        })
    }
}
