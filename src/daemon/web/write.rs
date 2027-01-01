//! Writing from the page to one session, several, everything a person runs or everyone in a project, with files, as
//! an answer to a message; and all held messages at once (docs/page.md, "Writing to many, and all held at once"; the
//! shapes are in docs/page-api.md, "Writing and held messages").
//!
//! The page never sees an address code (`person/*`, `repo:`, `*`): it names whom it writes to as choices
//! (`{kind: "session", session}`, `{kind: "person", person}`, `{kind: "project", project}`, `{kind: "everyone"}`), and
//! Huddle turns them into the sessions they reach now, one message to each, as `huddle send` from this person's
//! `terminal` mailbox does.
//!
//! - `GET /api/write/to`: whom this person can write to now: sessions, people and projects.
//! - `POST /api/write/check`: who would get it and what would happen at each, before anything is sent. Changes nothing.
//! - `POST /api/write/send`: one message to each, with files and options. What happened at each.
//! - `GET /api/write/sent?ids=`: what has happened since to messages this person sent from the page.
//! - `GET /api/write/held`: every held message, whole.
//! - `POST /api/write/held`: all held messages (or those named) passed on through one window, or refused at once.
//! - `GET /api/write/refused`: held messages refused, when, and what refused them.
//! - `POST /api/write/seen`: the person saw a message that asked to be shown on their screen, or was written to them.
//! - `POST /api/write/shown`: a page of the person drew messages written to them (not yet seen): each writer is told
//!   once, so their receipt can say "shown on their page".

use super::*;
use crate::{
    config::Policy,
    daemon::directory::Target,
    history as h,
    proto::{Attachment, MsgPlace, Tier},
    util,
};
use std::collections::{BTreeMap, HashSet};

/// Sessions one message reaches, at most (a choice: a team's live sessions, many times over).
const MAX_TO: usize = 200;
/// Choices one request names, at most.
const MAX_CHOICES: usize = 100;
/// How long a teammate's computer that is away keeps a message in this one's outbox (`Store::outbox_for`).
const OUTBOX_MS: i64 = 7 * 86_400_000;

/// The Huddle pages (by their connection) whose person gave a held message to their agents in Huddle's window: from
/// then on that page gives with one press. Why that is enough: the page's token lives only in that browser tab's memory
/// (never in a cookie, storage, the address or a file), so a program on this computer that claims a page of its own
/// gets a connection that is not here, and its own first give opens the window, whose code it cannot type for the
/// person. Memory only: a restart, or the page closing, forgets it. Letting a teammate wake an agent for good stays a
/// window each time (`Policy`, This computer). What a program running as the same user can still do (read the browser's
/// memory, drive the screen) is as DESIGN.md, "Confirming in person", says.
fn givers() -> &'static crate::locks::Mutex<HashSet<u64>> {
    static G: std::sync::OnceLock<crate::locks::Mutex<HashSet<u64>>> = std::sync::OnceLock::new();
    G.get_or_init(Default::default)
}
/// Pages remembered so, at most; past it, they start over (each gives in the window once more).
const MAX_GIVERS: usize = 64;

/// Whom the page writes to, as the person chose it.
#[derive(Deserialize, Clone, Debug, PartialEq)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
enum Choice {
    /// One session, by the `session` key `GET /api/write/to` gave it.
    Session { session: String },
    /// Every agent session a person runs now.
    Person { person: String },
    /// Every agent session that works in one of a project's repositories now, of the people in it.
    Project { project: String },
    /// Every agent session in the team now, this person's own too.
    Everyone,
    /// A person's own Huddle page (their own mailbox, which no agent reads): it waits there for them.
    Page { person: String },
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SendBody {
    #[serde(default)]
    to: Vec<Choice>,
    body: String,
    #[serde(default)]
    notify: bool,
    #[serde(default)]
    fyi: bool,
    #[serde(default)]
    reply_to: Option<String>,
    #[serde(default)]
    files: Vec<Attachment>,
    /// Where on the page it was written from (a session, a turn of it): the one it goes to can open it with the rights
    /// they already have.
    #[serde(default)]
    place: Option<MsgPlace>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CheckBody {
    #[serde(default)]
    to: Vec<Choice>,
    #[serde(default)]
    notify: bool,
    #[serde(default)]
    fyi: bool,
    /// How many files would go with it (their names and sizes, to hold them to the limits before sending).
    #[serde(default)]
    files: Vec<FileSize>,
    #[serde(default)]
    reply_to: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct FileSize {
    name: String,
    bytes: usize,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct HeldBody {
    pass: bool,
    #[serde(default)]
    ids: Vec<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SeenBody {
    id: String,
}

#[derive(serde::Deserialize)]
struct ShownBody {
    ids: Vec<String>,
}

/// One session a choice reaches.
#[derive(Clone)]
struct Rec {
    /// `person/name@machine`: what `resolve` takes, and the page's key for it. Never shown.
    key: String,
    person: String,
    name: String,
    machine: String,
    agent: String,
    repo: Option<String>,
    branch: Option<String>,
    status: String,
    since: Option<i64>,
    doing: Option<String>,
    mine: bool,
    /// Its activity id, where the activity log here knows it: this computer's sessions, and teammates' running ones
    /// whose activity this computer holds (`remote_activity_ids`).
    session: Option<String>,
    /// The choices (by index) that reach it.
    via: Vec<usize>,
}

impl Rec {
    fn json(&self) -> Value {
        json!({
            "session": self.key, "person": self.person, "name": self.name, "machine": self.machine,
            "agent": self.agent, "repo": self.repo, "branch": self.branch, "status": self.status, "since": self.since,
            "doing": self.doing, "mine": self.mine, "activity": self.session, "via": self.via,
        })
    }
}

/// What refused a held message, as the page `conn` reads it: `this_page`, `other_page` (a page with its window open
/// in a browser), `page_unseen` (a page's key used with no page ever showing: a script, not a browser) or `program`
/// (a program on this computer through Huddle's socket: `huddle reject`, an agent's shell).
fn refused_by(by: &str, conn: u64) -> &'static str {
    let Some(rest) = by.strip_prefix("page:") else { return "program" };
    let (c, unseen) = match rest.split_once(':') {
        Some((c, flag)) => (c, flag == "unseen"),
        None => (rest, false),
    };
    if c == conn.to_string() {
        "this_page"
    } else if unseen {
        "page_unseen"
    } else {
        "other_page"
    }
}

fn r(v: Result<Value>) -> Response {
    match v {
        Ok(v) => reply_json(v),
        Err(e) => said_no(e),
    }
}

impl Daemon {
    pub(super) async fn web_write_get(
        self: &Arc<Self>,
        conn: u64,
        path: &str,
        q: &HashMap<String, String>,
    ) -> Option<Response> {
        Some(match path {
            "/api/write/to" => r(self.write_to().await),
            "/api/write/held" => r(self.write_held_list()),
            "/api/write/between" => match q.get("person") {
                Some(p) if !p.is_empty() && p.len() <= 64 => r(self.write_between(p)),
                _ => return Some(refuse(StatusCode::BAD_REQUEST)),
            },
            "/api/write/talk" => match (q.get("session"), q.get("addr")) {
                (Some(s), a) if !s.is_empty() && s.len() <= 200 && a.is_none_or(|a| a.len() <= 200) => {
                    r(self.write_talk(s, a.map(String::as_str)))
                }
                _ => return Some(refuse(StatusCode::BAD_REQUEST)),
            },
            "/api/write/sent" => {
                let ids: Vec<String> = q
                    .get("ids")
                    .map(|s| s.split(',').filter(|s| !s.is_empty()).map(str::to_string).collect())
                    .unwrap_or_default();
                if ids.len() > 100 || ids.iter().any(|i| i.len() > 64) {
                    return Some(refuse(StatusCode::BAD_REQUEST));
                }
                r(self.write_sent(&ids).await)
            }
            "/api/write/refused" => {
                let since = match q.get("since").map(|s| s.parse::<i64>()) {
                    None => util::now_ms() - 7 * 86_400_000,
                    Some(Ok(s)) => s,
                    Some(Err(_)) => return Some(refuse(StatusCode::BAD_REQUEST)),
                };
                r(self.write_refused(since, conn))
            }
            _ => return None,
        })
    }

    pub(super) async fn web_write_post(self: &Arc<Self>, conn: u64, path: &str, body: &[u8]) -> Option<Response> {
        fn parse<T: serde::de::DeserializeOwned>(b: &[u8]) -> Option<T> {
            serde_json::from_slice(b).ok()
        }
        Some(match path {
            "/api/write/check" => match parse::<CheckBody>(body) {
                Some(b) if b.to.len() <= MAX_CHOICES && b.files.len() <= 100 => r(self.write_check(b).await),
                _ => refuse(StatusCode::BAD_REQUEST),
            },
            "/api/write/send" => match parse::<SendBody>(body) {
                Some(b) if b.to.len() <= MAX_CHOICES => r(self.write_send(b).await),
                _ => refuse(StatusCode::BAD_REQUEST),
            },
            "/api/write/held" => match parse::<HeldBody>(body) {
                Some(b) if b.ids.len() <= 1000 => r(self.write_held(b, conn)),
                _ => refuse(StatusCode::BAD_REQUEST),
            },
            "/api/write/seen" => match parse::<SeenBody>(body) {
                Some(b) if b.id.len() <= 64 => {
                    let at = util::now_ms();
                    r(self.seen_mine(&b.id, at).map(|k| json!({ "seen": k, "at": at })))
                }
                _ => refuse(StatusCode::BAD_REQUEST),
            },
            "/api/write/shown" => match parse::<ShownBody>(body) {
                Some(b) if b.ids.len() <= 100 && b.ids.iter().all(|i| i.len() <= 64) => r(self.write_shown(&b.ids)),
                _ => refuse(StatusCode::BAD_REQUEST),
            },
            _ => return None,
        })
    }

    /// What refused held messages from the page `conn` is kept as: `page:N`, and `:unseen` when no browser ever
    /// opened that page's event stream.
    pub(super) fn page_refuser(&self, conn: u64) -> String {
        let shown = self.web.lock().unwrap().pages.values().any(|p| p.conn == conn && p.streamed);
        if shown { format!("page:{conn}") } else { format!("page:{conn}:unseen") }
    }

    /// Every agent session this person may write to (theirs and teammates', running or not, never a person's own
    /// mailbox), the people who run them, and the projects this person is in.
    async fn write_to(self: &Arc<Self>) -> Result<Value> {
        let (recs, machines) = self.write_sessions().await?;
        let mut people: BTreeMap<String, (usize, usize)> = BTreeMap::new();
        if let Some(t) = self.team_state() {
            for p in t.people() {
                people.entry(p).or_default();
            }
        }
        for s in &recs {
            let e = people.entry(s.person.clone()).or_default();
            e.0 += 1;
            if s.status != "offline" {
                e.1 += 1;
            }
        }
        let people: Vec<Value> = people
            .into_iter()
            .map(|(p, (n, live))| {
                let ms: Vec<&Value> = machines.iter().filter(|m| m["person"] == p.as_str()).collect();
                json!({ "person": p, "me": p == self.person, "sessions": n, "running": live, "computers": ms })
            })
            .collect();
        let projects: Vec<Value> = self
            .projects()
            .unwrap_or_default()
            .into_iter()
            .filter(|p| p.people.contains_key(self.person.get()))
            .map(|p| {
                let running = recs.iter().filter(|s| s.status != "offline" && in_project(s, &p)).count();
                json!({ "project": p.name, "repos": p.repos, "people": p.people.keys().collect::<Vec<_>>(),
                        "running": running })
            })
            .collect();
        let sessions: Vec<Value> = recs.iter().map(Rec::json).collect();
        Ok(json!({
            "me": self.person, "machine": self.machine, "sessions": sessions, "people": people, "projects": projects,
            "limits": { "files": crate::files::MAX_FILES, "file_bytes": crate::files::MAX_FILE,
                        "total_bytes": crate::files::MAX_TOTAL, "text_bytes": crate::daemon::mail::MAX_BODY,
                        "sessions": MAX_TO },
        }))
    }

    /// Agent sessions as `huddle who --all` sees them, and the computers, as JSON for the page.
    async fn write_sessions(self: &Arc<Self>) -> Result<(Vec<Rec>, Vec<Value>)> {
        let d = self.who(None, None, true).await?;
        let ids = self.session_ids_by_address();
        let theirs = self.remote_activity_ids();
        let recs = d
            .sessions
            .iter()
            .filter(|s| s.agent != "cli")
            .map(|s| Rec {
                key: format!("{}/{}@{}", s.person, s.name, s.machine),
                person: s.person.clone(),
                name: s.name.clone(),
                machine: s.machine.clone(),
                agent: s.agent.clone(),
                repo: s.repo.clone(),
                branch: s.branch.clone(),
                status: if s.tier == Tier::None { "offline".into() } else { s.status.clone() },
                since: s.since,
                doing: s.doing.clone(),
                mine: s.person == self.person,
                session: if s.machine == self.machine && s.person == self.person {
                    ids.get(&format!("{}/{}", s.person, s.name)).cloned()
                } else {
                    theirs.get(&format!("{}/{}", s.person, s.name)).cloned()
                },
                via: Vec::new(),
            })
            .collect();
        let machines = d
            .machines
            .iter()
            .map(|m| {
                json!({ "person": m.person, "machine": m.machine, "me": m.is_me, "online": m.online,
                             "last_seen": m.last_seen })
            })
            .collect();
        Ok((recs, machines))
    }

    /// The sessions the choices reach now, each once, and for each choice how many it reaches and, when none, why.
    async fn expand(self: &Arc<Self>, choices: &[Choice]) -> Result<(Vec<Rec>, Vec<Value>)> {
        let (all, machines) = self.write_sessions().await?;
        let projects = self.projects().unwrap_or_default();
        let people: Vec<String> = self.team_state().map(|t| t.people()).unwrap_or_else(|| vec![self.person.clone()]);
        let mut out: Vec<Rec> = Vec::new();
        let mut said = Vec::new();
        for (i, c) in choices.iter().enumerate() {
            let running = |s: &&Rec| s.status != "offline";
            let (picked, why): (Vec<&Rec>, Option<String>) = match c {
                Choice::Session { session } => match all.iter().find(|s| &s.key == session) {
                    Some(s) => (vec![s], None),
                    None => (Vec::new(), Some("Session not found.".into())),
                },
                Choice::Person { person } if !people.contains(person) && person != &self.person => {
                    (Vec::new(), Some(format!("{person} isn't in the team.")))
                }
                Choice::Person { person } => {
                    let p: Vec<&Rec> = all.iter().filter(|s| &s.person == person).filter(running).collect();
                    let why = p.is_empty().then(|| {
                        if person == &self.person {
                            "None of your agents are currently running with Huddle.".to_string()
                        } else {
                            format!("None of {person}'s agents are currently running with Huddle.")
                        }
                    });
                    (p, why)
                }
                Choice::Project { project } => match projects.iter().find(|p| &p.name == project) {
                    Some(p) if !p.people.contains_key(self.person.get()) => {
                        (Vec::new(), Some(format!("You're not in {project}.")))
                    }
                    Some(p) => {
                        let got: Vec<&Rec> = all.iter().filter(running).filter(|s| in_project(s, p)).collect();
                        let why = got.is_empty().then(|| format!("No agents are currently active in {project}."));
                        (got, why)
                    }
                    None => (Vec::new(), Some(format!("Project {project} doesn't exist."))),
                },
                Choice::Page { person } if !people.contains(person) || person == &self.person => {
                    (Vec::new(), Some(format!("{person} isn't in the team.")))
                }
                Choice::Page { person } => {
                    let page = self.page_rec(person, &machines);
                    said.push(json!({ "choice": c.json(), "sessions": 1, "why": Value::Null }));
                    match out.iter_mut().find(|o| o.key == page.key) {
                        Some(o) => o.via.push(i),
                        None => out.push(Rec { via: vec![i], ..page }),
                    }
                    continue;
                }
                Choice::Everyone => {
                    let got: Vec<&Rec> = all.iter().filter(running).collect();
                    let why =
                        got.is_empty().then(|| "No agents in the team are currently running with Huddle.".to_string());
                    (got, why)
                }
            };
            said.push(json!({ "choice": c.json(), "sessions": picked.len(), "why": why }));
            for s in picked {
                match out.iter_mut().find(|o| o.key == s.key) {
                    Some(o) => o.via.push(i),
                    None => {
                        let mut s = s.clone();
                        s.via = vec![i];
                        out.push(s);
                    }
                }
            }
        }
        Ok((out, said))
    }

    /// A person's own Huddle page: their mailbox, which every computer of theirs shows on its page. `machine` is the
    /// one seen last, `status` `offline` when none of theirs is online now (it waits on this computer until one is).
    fn page_rec(&self, person: &str, machines: &[Value]) -> Rec {
        let mine: Vec<&Value> = machines.iter().filter(|m| m["person"] == person).collect();
        let online = mine.iter().find(|m| m["online"] == true);
        let last = mine.iter().max_by_key(|m| m["last_seen"].as_i64().unwrap_or(0));
        let m = online.or(last);
        Rec {
            key: format!("{person}/terminal"),
            person: person.into(),
            name: "terminal".into(),
            machine: m.and_then(|m| m["machine"].as_str()).unwrap_or_default().into(),
            agent: "person".into(),
            repo: None,
            branch: None,
            status: if online.is_some() { "live".into() } else { "offline".into() },
            since: if online.is_some() { None } else { last.and_then(|m| m["last_seen"].as_i64()) },
            doing: None,
            mine: false,
            session: None,
            via: Vec::new(),
        }
    }

    /// The sender of a message this person got, to answer it, and its text.
    fn answer_to(&self, id: &str) -> Result<(String, String)> {
        self.inner
            .lock()
            .unwrap()
            .store
            .mail_kept_received(id)?
            .ok_or_else(|| anyhow!("The message you're replying to is no longer in local history."))
    }

    /// What would happen at each session, sent now. `will`: `now` (given to the agent now: it is woken, or reads it
    /// between tool calls), `pause` (given at its next pause: not woken, asked so or reached by hooks alone), `inbox` (in its inbox, read when the agent
    /// next checks), `held` (held on its computer until its person passes it on), `waits` (for a session that is
    /// not running: it gets it when it is back, `until` when it may be dropped), `offline` (its computer is away:
    /// sent when it is back, `until` this computer gives up), `refused` (with `why`).
    async fn write_check(self: &Arc<Self>, b: CheckBody) -> Result<Value> {
        let (mut recs, choices) = if let (Some(id), true) = (&b.reply_to, b.to.is_empty()) {
            let (sender, _) = self.answer_to(id)?;
            (vec![self.answer_rec(&sender).await], Vec::new())
        } else {
            self.expand(&b.to).await?
        };
        let cut = recs.len() > MAX_TO;
        recs.truncate(MAX_TO);
        let files = file_limits(&b.files);
        let from = self.terminal().await;
        let net = self.net();
        let remotes = net.as_ref().map(|n| n.remotes()).unwrap_or_default();
        let now = util::now_ms();
        let g = self.inner.lock().unwrap();
        let mut out = Vec::new();
        for rec in &recs {
            let (will, why, until) = match self.resolve(&g, &remotes, &rec.key, Some(&from)) {
                Err(e) => ("refused", util::one_line(&format!("{e:#}"), 300), None),
                Ok(targets) => match targets.first() {
                    None => ("refused", "No matching recipients right now.".to_string(), None),
                    Some(Target::Session { key: Some(k), .. }) => {
                        // A live session takes it in its next turn; else as the sending will do it (mail.rs,
                        // `deliver`): the preview never promises a wake the result then takes back.
                        let will = match self.will_reach(&g, k) {
                            _ if self.live_run_key(k) => "turn",
                            "now" if b.fyi => "pause",
                            w => w,
                        };
                        (will, String::new(), None)
                    }
                    Some(Target::Session { key: None, address }) => {
                        let name = address.split_once('/').map_or("", |(_, n)| n);
                        let until = g
                            .store
                            .session_by_name(name)
                            .ok()
                            .flatten()
                            .filter(|r| !r.mailbox)
                            .map(|r| r.last_seen + crate::daemon::sessions::FORGET_MS);
                        ("waits", String::new(), until)
                    }
                    Some(Target::Remote { machine, online, .. }) => {
                        let rem = remotes.get(machine);
                        let takes_files = rem.is_some_and(|r| r.presence.has(crate::files::FEATURE));
                        match rem.and_then(|r| r.presence.inbound) {
                            _ if !online => ("offline", String::new(), Some(now + OUTBOX_MS)),
                            // A person's own page: what they hold or refuse is their agents' mail, never what a
                            // teammate writes to them.
                            _ if rec.agent == "person" && !b.files.is_empty() && !takes_files => (
                                "refused",
                                format!("{}\u{2019}s Huddle version doesn\u{2019}t support attachments.", rec.person),
                                None,
                            ),
                            _ if rec.agent == "person" => ("now", String::new(), None),
                            Some(Policy::Refuse) => {
                                ("refused", format!("{} isn\u{2019}t accepting messages from you.", rec.person), None)
                            }
                            _ if !b.files.is_empty() && !takes_files => (
                                "refused",
                                format!("{}\u{2019}s Huddle version doesn\u{2019}t support attachments.", rec.person),
                                None,
                            ),
                            // The same answer `huddle who` and list_team give (reach.rs).
                            _ => match crate::daemon::reach::remote_will(
                                rem,
                                &rec.name,
                                *online,
                                rec.person == self.person,
                            ) {
                                "now" if b.fyi => ("pause", String::new(), None),
                                w => (w, String::new(), None),
                            },
                        }
                    }
                },
            };
            let mut v = rec.json();
            v["will"] = json!(will);
            if rec.agent != "person" {
                let (short, words) = crate::daemon::reach::words_at(
                    will,
                    &rec.agent,
                    &rec.person,
                    &rec.machine,
                    &rec.name,
                    &self.person,
                );
                v["short"] = json!(short);
                v["words"] = json!(words);
            }
            v["why"] = if why.is_empty() { Value::Null } else { json!(why) };
            v["until"] = json!(until);
            out.push(v);
        }
        drop(g);
        let notify = if b.notify && out.len() != 1 {
            json!({ "ok": false, "why": "Desktop notifications are only available when messaging a single session." })
        } else if out.len() == 1 {
            json!({ "ok": out[0]["will"] != "refused", "why": Value::Null })
        } else {
            json!({ "ok": false, "why": "Only available for a single session." })
        };
        let mut counts: BTreeMap<String, usize> = BTreeMap::new();
        for v in &out {
            *counts.entry(v["will"].as_str().unwrap_or("").to_string()).or_default() += 1;
        }
        Ok(json!({ "choices": choices, "recipients": out, "counts": counts, "cut": cut, "notify": notify,
                   "files": files, "fyi": b.fyi }))
    }

    /// The session an answer goes to: the sender of the message answered, as far as Huddle knows it.
    async fn answer_rec(self: &Arc<Self>, sender: &str) -> Rec {
        let (all, _) = self.write_sessions().await.unwrap_or_default();
        let bare = sender.split('@').next().unwrap_or(sender);
        if let Some(s) = all.into_iter().find(|s| s.key == sender || format!("{}/{}", s.person, s.name) == bare) {
            return s;
        }
        let (person, name) = bare.split_once('/').unwrap_or((bare, ""));
        let machine = sender.split_once('@').map(|(_, m)| m.to_string()).unwrap_or_default();
        Rec {
            key: sender.to_string(),
            person: person.into(),
            name: name.into(),
            machine,
            agent: if name == "terminal" { "person".into() } else { String::new() },
            repo: None,
            branch: None,
            status: "unknown".into(),
            since: None,
            doing: None,
            mine: person == self.person,
            session: None,
            via: Vec::new(),
        }
    }

    /// One message to each session the choices reach, as this person (`huddle send` from their terminal); or, with
    /// `reply_to` and no choices, an answer to whoever wrote that message. What happened at each.
    async fn write_send(self: &Arc<Self>, b: SendBody) -> Result<Value> {
        let body = b.body.trim();
        if body.is_empty() {
            bail!("Write a message first.");
        }
        let answering = b.to.is_empty() && b.reply_to.is_some();
        let (recs, choices) = if answering {
            let (sender, _) = self.answer_to(b.reply_to.as_deref().unwrap_or_default())?;
            (vec![self.answer_rec(&sender).await], Vec::new())
        } else {
            self.expand(&b.to).await?
        };
        if b.to.is_empty() && !answering {
            bail!("Pick at least one recipient.");
        }
        if recs.is_empty() {
            let why: Vec<String> = choices.iter().filter_map(|c| c["why"].as_str().map(str::to_string)).collect();
            bail!("No recipients available. {}", why.join(" "));
        }
        if recs.len() > MAX_TO {
            bail!("Too many recipients ({} sessions; max {MAX_TO} per message).", recs.len());
        }
        if b.notify && recs.len() != 1 {
            bail!("Desktop notifications are only available when messaging a single session.");
        }
        // Held to the limits and names `huddle send --file` is. The browser read the files the person chose, so there is
        // no path on this computer to check: only their names, which `files::check` makes plain names.
        let files = crate::files::check(b.files)?;
        let from = self.terminal().await;
        let mut out = Vec::new();
        let mut ids = Vec::new();
        for rec in &recs {
            let at = util::now_ms();
            let sent = self
                .send_placed(
                    from.clone(),
                    &rec.key,
                    body,
                    b.reply_to.clone(),
                    !b.fyi,
                    b.notify,
                    None,
                    files.clone(),
                    None,
                    b.place.clone(),
                )
                .await;
            let mut v = rec.json();
            v["at"] = json!(at);
            match sent {
                Ok(r) => {
                    let id = r.ids.first().cloned();
                    let x = r.recipients.into_iter().next();
                    if let Some(id) = &id {
                        ids.push(id.clone());
                    }
                    v["id"] = json!(id);
                    v["state"] = json!(x.as_ref().map(|x| x.state.as_str()).unwrap_or("refused"));
                    // Shown on their screen: what their computer said, where it said it (`Daemon::notify`).
                    let note = x.map(|x| x.note).unwrap_or_default();
                    // Its words (notify.rs): "shown to alice (mbp)"; "it waits on alice's page" or "alice is quiet
                    // until 18:00: it waits on their page"; "not popped up: ..." (and "popped up for", from an older
                    // Huddle).
                    v["screen"] = if !b.notify {
                        Value::Null
                    } else if note.contains("not popped up") {
                        json!({ "shown": false, "why": note.split("not popped up: ").nth(1) })
                    } else if note.contains("shown to ") || note.contains("popped up") {
                        json!({ "shown": true, "why": Value::Null })
                    } else if note.contains("waits on ") {
                        json!({ "shown": false, "why": note.rsplit("; ").next() })
                    } else {
                        json!({ "shown": Value::Null, "why": Value::Null })
                    };
                    // Quiet on their computer, where they let writers know (This computer): said under "Sent at".
                    v["quiet"] = json!(note.split("; ").find(|p| p.contains(" is quiet until ")));
                    v["note"] = json!(note);
                }
                Err(e) => {
                    v["id"] = Value::Null;
                    v["state"] = json!("refused");
                    v["note"] = json!(util::one_line(&format!("{e:#}"), 300));
                }
            }
            out.push(v);
        }
        // An answer from the person: the machine the message came from hears it was answered.
        if let (true, Some(id), false) = (answering, &b.reply_to, ids.is_empty()) {
            let sender = self.answer_to(id).map(|(s, _)| s).unwrap_or_default();
            self.tell_fate(self.team_state().as_ref(), &[(id.clone(), sender)], "replied");
            // Answered here, so seen here, and on the person's other computers it waits no more.
            {
                let g = self.inner.lock().unwrap();
                let _ = g.store.mail_seen(id, util::now_ms());
                let _ = g.store.mark_read(std::slice::from_ref(id), util::now_ms());
            }
            self.tell_mine(id, "replied");
        }
        // Writing on to a person is having seen what they wrote to you before (LEAD c): it waits no more, on any page or
        // computer of yours, and its writer hears it was seen. An answer is the same (above), whatever it answers.
        let sent_at = out.iter().filter(|v| v["id"].is_string()).filter_map(|v| v["at"].as_i64()).max();
        for rec in recs.iter().filter(|r| r.agent == "person" && r.person != self.person) {
            if let Some(at) = sent_at {
                self.seen_from(&rec.person, at, |_| true);
            }
        }
        // The stages the receipts hold now (a teammate's machine answers before this returns, where it is online).
        let stages = self.stages(&from, &ids);
        for v in &mut out {
            if let Some(s) = v["id"].as_str().and_then(|id| stages.get(id)) {
                v["stage"] = s["stage"].clone();
                v["stage_at"] = s["updatedAt"].clone();
            } else {
                v["stage"] = json!(if v["state"] == "refused" { "rejected" } else { "queued" });
                v["stage_at"] = v["at"].clone();
            }
        }
        Ok(json!({ "ids": ids, "choices": choices, "recipients": out, "files": files.iter().map(|f| json!({
            "name": f.name, "bytes": f.content.len() })).collect::<Vec<_>>() }))
    }

    /// What `person` themself (not an agent of theirs) wrote to this person until `at`, and `which` takes, is seen: the
    /// person wrote on to them, or joined the session it pointed to. Seen here, on the person's other computers, and
    /// its writer is told (`seen_mine`).
    pub(super) fn seen_from(&self, person: &str, at: i64, which: impl Fn(&h::Shown) -> bool) {
        let Ok(view) = self.view(None, None, None) else { return };
        for s in view.shown.iter().filter(|s| {
            let bare = s.from.split('@').next().unwrap_or(&s.from);
            bare == format!("{person}/terminal") && s.at <= at && which(s)
        }) {
            if let Err(e) = self.seen_mine(&s.id, util::now_ms()) {
                crate::daemon::log(&format!("a message from {person} could not be marked seen: {e:#}"));
            }
        }
    }

    fn stages(&self, from: &str, ids: &[String]) -> HashMap<String, Value> {
        let rows = self.inner.lock().unwrap().store.delivery_status(from, ids).unwrap_or_default();
        rows.into_iter().filter_map(|v| Some((v["id"].as_str()?.to_string(), v))).collect()
    }

    /// `huddle answer [person] words`: answers the newest message that waits for this person, from `person` when the
    /// first word names a teammate, as the page's Answer does (the writer hears it was answered). What happened, in
    /// words.
    pub(in crate::daemon) async fn answer_waiting(self: &Arc<Self>, words: Vec<String>) -> Result<String> {
        let people: Vec<String> = self.team_state().map(|t| t.people()).unwrap_or_default();
        let named = words.len() > 1 && people.iter().any(|p| p == &words[0] && p != &self.person);
        let (who, text) = if named { (Some(words[0].clone()), &words[1..]) } else { (None, &words[..]) };
        let text = text.join(" ");
        if text.trim().is_empty() {
            bail!("Include a reply: huddle answer yes, later, no, or your own message.");
        }
        let rows = {
            let g = self.inner.lock().unwrap();
            self.waiting_rows(&g.store)
        };
        let person_of = |from: &str| crate::render::without_machine(from).split('/').next().unwrap_or("").to_string();
        let Some(m) = rows.iter().rev().find(|m| who.as_ref().is_none_or(|w| &person_of(&m.from) == w)) else {
            return Ok(match who {
                Some(w) => format!("No pending messages from {w}."),
                None => "No pending messages.".into(),
            });
        };
        let to = person_of(&m.from);
        let first = util::one_line(&util::plain(&crate::doing::unframed(&m.body)), 60);
        let body = SendBody {
            to: Vec::new(),
            body: text.clone(),
            notify: false,
            fyi: false,
            reply_to: Some(m.id.clone()),
            files: Vec::new(),
            place: None,
        };
        let sent = self.write_send(body).await?;
        let r = &sent["recipients"][0];
        let state = r["state"].as_str().unwrap_or("refused");
        let note = r["note"].as_str().unwrap_or_default();
        let said = util::one_line(&util::plain(&text), 80);
        Ok(match state {
            "refused" => format!("Not sent to {to}: {note}"),
            _ if note.is_empty() => format!("Answered {to} ({first}): {said}"),
            _ => format!("Answered {to} ({first}): {said}. {}.", cap(note).trim_end_matches('.')),
        })
    }

    /// What has happened to messages this person sent (from the page, or `huddle send` at their terminal).
    async fn write_sent(self: &Arc<Self>, ids: &[String]) -> Result<Value> {
        let from = self.terminal().await;
        let rows = self.inner.lock().unwrap().store.delivery_status(&from, ids)?;
        let rows: Vec<Value> = rows
            .into_iter()
            .map(|v| {
                json!({ "id": v["id"], "to": v["recipient"], "stage": v["stage"], "at": v["sentAt"],
                        "stage_at": v["updatedAt"] })
            })
            .collect();
        Ok(json!({ "messages": rows }))
    }

    /// Every held message, whole, oldest first.
    fn write_held_list(&self) -> Result<Value> {
        let held = self.inner.lock().unwrap().store.held()?;
        let names = self.session_ids_by_address();
        let rows: Vec<Value> = held
            .iter()
            .map(|m| {
                let (person, rest) = m.from.split_once('/').unwrap_or((&m.from, ""));
                let box_ = rest.split('@').next().unwrap_or(rest);
                json!({
                    "id": m.id, "at": m.sent_at, "from": m.from, "from_person": person,
                    "from_agent": if box_ == "terminal" { None } else { m.from_agent.clone() },
                    "by_person": box_ == "terminal",
                    "to": m.to, "session": names.get(m.to.split('@').next().unwrap_or(&m.to)),
                    "text": m.body, "files": m.files.iter().map(|f| f.name.clone()).collect::<Vec<_>>(),
                    "notify": m.notify, "wakes": m.wake, "reply_to": m.reply_to, "via": m.via,
                    "until": (!m.files.is_empty()).then_some(m.sent_at + crate::files::KEEP_UNREAD_MS),
                })
            })
            .collect();
        Ok(json!({ "held": rows }))
    }

    /// All held messages, or those named: passed on through one window that lists them, or refused at once (taking
    /// less needs no window), with the refusal kept as this page's (see `Store::refusals`).
    fn write_held(self: &Arc<Self>, b: HeldBody, conn: u64) -> Result<Value> {
        let held = self.inner.lock().unwrap().store.held()?;
        let picked: Vec<_> = held.into_iter().filter(|m| b.ids.is_empty() || b.ids.contains(&m.id)).collect();
        if picked.is_empty() {
            bail!("No messages are currently held.");
        }
        let ids: Vec<String> = picked.iter().map(|m| m.id.clone()).collect();
        // Never through the window for someone no longer in the team (settle_by refuses it too)
        let (picked, ids) = if b.pass {
            let out = super::super::mail::out_of_team_ids(self.inner.lock().unwrap().team.as_ref(), &picked, &ids);
            if !out.is_empty() && out.len() == ids.len() {
                bail!("{}", super::super::mail::out_of_team_words(&out));
            }
            let keep = |id: &String| !out.iter().any(|(o, _)| o == id);
            (
                picked.into_iter().filter(|m| keep(&m.id)).collect::<Vec<_>>(),
                ids.into_iter().filter(keep).collect::<Vec<_>>(),
            )
        } else {
            (picked, ids)
        };
        if !b.pass {
            let n = self.settle_by(&ids, false, &self.page_refuser(conn))?;
            let said = match n {
                0 => "Those messages were no longer held.".to_string(),
                1 => "Declined 1 message.".to_string(),
                n => format!("Declined {n} messages."),
            };
            return Ok(json!({ "said": said, "refused": n, "ids": ids }));
        }
        // In words a person reads, never addresses: who wrote it, to which of your sessions. One message written to
        // several of them at once is listed once, with each session it goes to.
        let who = |from: &str| {
            let (person, rest) = from.split_once('/').unwrap_or((from, ""));
            match rest.split('@').next().unwrap_or(rest) {
                "" | "terminal" => person.to_string(),
                session => format!("{person}'s agent in {session}"),
            }
        };
        let mut groups: Vec<(&crate::proto::Message, Vec<&str>)> = Vec::new();
        for m in &picked {
            let to = m.to.split('@').next().unwrap_or(&m.to);
            let to = to.split_once('/').map_or(to, |(_, s)| s);
            // One send: the same words from the same sender within seconds, each to a different session.
            let same = groups.iter().position(|(g, sent_to)| {
                g.from == m.from
                    && g.body == m.body
                    && g.files.iter().map(|f| &f.name).eq(m.files.iter().map(|f| &f.name))
                    && (g.sent_at - m.sent_at).abs() < 5_000
                    && !sent_to.contains(&to)
            });
            match same {
                Some(i) => groups[i].1.push(to),
                None => groups.push((m, vec![to])),
            }
        }
        let mut list = String::new();
        for (m, to) in groups.iter().take(40) {
            let files = if m.files.is_empty() {
                String::new()
            } else {
                format!(" (with {})", m.files.iter().map(|f| f.name.as_str()).collect::<Vec<_>>().join(", "))
            };
            let to = match to.as_slice() {
                [one] => one.to_string(),
                [rest @ .., last] => format!("{} and {last}", rest.join(", ")),
                [] => String::new(),
            };
            list.push_str(&format!(
                "{}, to your {to}{files}:\n{}\n\n",
                who(&m.from),
                util::one_line(&util::plain(&crate::live::mark_hidden(&m.body).0), 300)
            ));
        }
        if groups.len() > 40 {
            list.push_str(&format!("and {} more.\n\n", groups.len() - 40));
        }
        let n = picked.len();
        let what = match (groups.len(), n) {
            (1, 1) => "this held message to its target agent".to_string(),
            (1, n) => format!("this held message to its {n} target agents"),
            (g, _) => format!("these {g} held messages to their target agents"),
        };
        let text = super::super::confirm::ConfirmText {
            action: match groups.len() {
                1 => "Deliver 1 held message".into(),
                g => format!("Deliver {g} held messages"),
            },
            body: format!("Deliver {what}:\n\n{list}Confirm only if you just requested this on your Huddle page."),
            command: super::super::confirm::ON_THE_PAGE.into(),
        };
        // Given once in the window from this page: from then on, until the page closes, one press gives (see GIVERS).
        if givers().lock().unwrap().contains(&conn) {
            let k = self.settle(&ids, true)?;
            let said = match k {
                0 => "Those messages were no longer held.".to_string(),
                1 => "Delivered to your agent.".to_string(),
                k => format!("Delivered {k} messages to your agents."),
            };
            return Ok(json!({ "said": said, "given": k, "ids": ids }));
        }
        let text = super::super::confirm::ConfirmText {
            body: format!(
                "{}\n\nConfirming also allows one-click delivery of held messages from this tab until you close it or \
                 restart Huddle. Nothing else can deliver held messages without confirmation.",
                text.body
            ),
            ..text
        };
        let started = self.begin_confirm_here(
            text,
            Box::new(move |d: &Arc<Daemon>| {
                {
                    let mut g = givers().lock().unwrap();
                    if g.len() >= MAX_GIVERS {
                        g.clear();
                    }
                    g.insert(conn);
                }
                let k = d.settle(&ids, true)?;
                Ok(match k {
                    0 => "Those messages were no longer held.".into(),
                    1 => "Delivered 1 message.".into(),
                    k => format!("Delivered {k} messages."),
                })
            }),
        )?;
        Ok(json!({ "confirm": started, "count": n }))
    }

    /// Held messages refused from `since` on, with what refused them as the page `conn` reads it.
    fn write_refused(&self, since: i64, conn: u64) -> Result<Value> {
        let rows = self.inner.lock().unwrap().store.refusals(since)?;
        let names = self.session_ids_by_address();
        let rows: Vec<Value> = rows
            .into_iter()
            .map(|(id, at, by, from, to, text)| {
                json!({ "id": id, "at": at, "by": refused_by(&by, conn), "from": from,
                        "from_person": from.split('/').next(), "to": to,
                        "session": names.get(to.split('@').next().unwrap_or(&to)), "text": text })
            })
            .collect();
        Ok(json!({ "rows": rows }))
    }

    /// What this person and `person` wrote to each other, both sides, oldest first: what `person` (or an agent of
    /// theirs) wrote to this person's own page, and what this person wrote to `person`'s page or in answer to one of
    /// theirs, as long as history keeps messages. Each says where it is: a sent one its stage (on this computer, which
    /// sent it; one sent from another computer of this person's says `sent_here: false`), a received one when it was
    /// seen. Kept on each of this person's computers (`Daemon::mirror_mine`).
    fn write_between(&self, person: &str) -> Result<Value> {
        let people: Vec<String> = self.team_state().map(|t| t.people()).unwrap_or_default();
        if person == self.person || !people.iter().any(|p| p == person) {
            bail!("{person} isn't in your team.");
        }
        let now = util::now_ms();
        let mut all = self.inner.lock().unwrap().store.mail_kept(now - 30 * 86_400_000, now + 1, 5000)?;
        self.page_messages_more(&mut all);
        let mine = format!("{}/terminal", self.person);
        let who = |a: &str| a.split('/').next().unwrap_or_default().to_string();
        let box_ = |a: &str| render_box(a);
        let received: HashSet<String> = all
            .iter()
            .filter(|m| m.dir == "received" && crate::render::without_machine(&m.to) == mine && who(&m.from) == person)
            .map(|m| m.id.clone())
            .collect();
        // What an agent of this person's wrote to them (by their name), from this computer: theirs too, said as the
        // agent's, with what became of it; and what they answered it, which went back to that agent.
        let agents: HashSet<String> = all
            .iter()
            .filter(|m| {
                m.dir == "sent"
                    && who(&m.from) == self.person
                    && box_(&m.from) != "terminal"
                    && who(&m.to) == person
                    && box_(&m.to) == "terminal"
            })
            .map(|m| m.id.clone())
            .collect();
        let rows: Vec<&h::MessageView> = all
            .iter()
            .filter(|m| {
                received.contains(&m.id) && m.dir == "received"
                    || m.dir == "sent" && agents.contains(&m.id)
                    || m.dir == "received"
                        && who(&m.from) == person
                        && m.reply_to.as_ref().is_some_and(|r| agents.contains(r))
                    || m.dir == "sent"
                        && crate::render::without_machine(&m.from) == mine
                        && who(&m.to) == person
                        && (box_(&m.to) == "terminal" || m.reply_to.as_ref().is_some_and(|r| received.contains(r)))
            })
            .collect();
        let ids: Vec<String> = rows
            .iter()
            .filter(|m| m.dir == "sent" && !agents.contains(&m.id))
            .map(|m| m.id.clone())
            .take(100)
            .collect();
        let stages = self.stages("cli:terminal", &ids);
        // Written on another computer of this person's, and what became of it known here too (`Daemon::fate`).
        let told = self.inner.lock().unwrap().store.mail_told(now - 30 * 86_400_000)?;
        let out: Vec<Value> = rows
            .iter()
            .map(|m| {
                let agent = agents.contains(&m.id);
                // An agent's: its receipt is its session's, and the kept copy follows it (`mail_kept_sent`).
                let told = told.contains(&m.id);
                let kept = (agent || told).then(|| json!({ "stage": m.stage, "updatedAt": m.stage_at }));
                let st = kept.as_ref().or_else(|| stages.get(&m.id).filter(|s| s["stage"] != "unknown"));
                json!({
                    "id": m.id, "dir": m.dir, "at": m.at, "text": m.body, "reply_to": m.reply_to,
                    "from": m.from, "to": m.to,
                    "by_person": box_(&m.from) == "terminal",
                    "by_my_agent": agent,
                    "agent_session": (box_(&m.from) != "terminal").then(|| box_(&m.from)),
                    "from_session": m.from_session, "place": m.place, "files": m.files,
                    "stage": st.map_or(json!(m.stage), |s| s["stage"].clone()),
                    "stage_at": st.map_or(Value::Null, |s| s["updatedAt"].clone()),
                    "sent_here": m.dir != "sent" || st.is_some() && !told,
                    "told": told,
                    "seen_at": m.seen_at,
                })
            })
            .collect();
        Ok(json!({ "person": person, "me": self.person, "messages": out }))
    }

    /// One session's conversation, as far back as this computer keeps messages (`history.keep_days`), whoever is
    /// online: what this person's sessions and the person wrote to it and it wrote to them (`session`, its activity id;
    /// `addr`, the mailbox name it is written to by, for a message no session id was kept with), with the questions
    /// these answer and the answers to them that went elsewhere, so that a thread is whole. What history no longer
    /// keeps (cleared, or older than kept) is not here, as it is in no other place of the page.
    fn write_talk(&self, session: &str, addr: Option<&str>) -> Result<Value> {
        let mut all = self.inner.lock().unwrap().store.mail_kept(0, util::now_ms() + 60_000, 5000)?;
        let names = self.session_ids_by_address();
        let theirs = self.remote_activity_ids();
        let called = |a: &str| {
            let a = crate::render::without_machine(a);
            names.get(a).or_else(|| theirs.get(a)).cloned()
        };
        let is = |own: &Option<String>, a: &str| {
            own.as_deref() == Some(session)
                || own.is_none()
                    && (addr == Some(crate::render::without_machine(a)) || called(a).as_deref() == Some(session))
        };
        let mut ids: HashSet<String> = all
            .iter()
            .filter(|m| is(&m.from_session, &m.from) || is(&m.to_session, &m.to))
            .map(|m| m.id.clone())
            .collect();
        // The questions answered here, and the answers to what is here, wherever they went: to a depth of 20.
        for _ in 0..20 {
            let asked: HashSet<&str> =
                all.iter().filter(|x| ids.contains(&x.id)).filter_map(|x| x.reply_to.as_deref()).collect();
            let more: Vec<String> = all
                .iter()
                .filter(|m| !ids.contains(&m.id))
                .filter(|m| m.reply_to.as_ref().is_some_and(|r| ids.contains(r)) || asked.contains(m.id.as_str()))
                .map(|m| m.id.clone())
                .collect();
            if more.is_empty() {
                break;
            }
            ids.extend(more);
        }
        all.retain(|m| ids.contains(&m.id));
        self.page_messages_more(&mut all);
        for m in &mut all {
            m.from_session = m.from_session.take().or_else(|| called(&m.from));
            m.to_session = m.to_session.take().or_else(|| called(&m.to));
            if m.from_session.is_none() && addr == Some(crate::render::without_machine(&m.from)) {
                m.from_session = Some(session.to_string());
            }
            if m.to_session.is_none() && addr == Some(crate::render::without_machine(&m.to)) {
                m.to_session = Some(session.to_string());
            }
        }
        Ok(json!({ "session": session, "messages": all }))
    }

    /// A page of this person's drew these messages written to them: each writer hears it once (`Wire::Fate` `shown`),
    /// the first time any page of theirs did.
    fn write_shown(&self, ids: &[String]) -> Result<Value> {
        let at = util::now_ms();
        let mut told = Vec::new();
        {
            let g = self.inner.lock().unwrap();
            for id in ids {
                if g.store.mail_shown_here(id, at)?
                    && let Some((from, _)) = g.store.mail_kept_received(id)?
                {
                    told.push((id.clone(), from));
                }
            }
        }
        self.tell_fate(self.team_state().as_ref(), &told, "shown");
        Ok(json!({ "told": told.len() }))
    }

    /// Messages written to the person were told on their screen (the computer's own notification): each writer hears
    /// it (`Wire::Fate` `told`), so that their page says so, and no more than that.
    pub(in crate::daemon) fn write_told(&self, ids: &[String]) {
        let mut told = Vec::new();
        {
            let g = self.inner.lock().unwrap();
            for id in ids {
                if let Ok(Some((from, _))) = g.store.mail_kept_received(id) {
                    told.push((id.clone(), from));
                }
            }
        }
        self.tell_fate(self.team_state().as_ref(), &told, "told");
    }

    /// The view's messages also say which asked to be shown on the person's screen, and the names of their files.
    pub(in crate::daemon) fn page_messages_more(&self, messages: &mut [h::MessageView]) {
        let Some(since) = messages.iter().map(|m| m.at).min() else { return };
        let g = self.inner.lock().unwrap();
        let notified: HashSet<String> = g.store.mail_notified(since).unwrap_or_default();
        let files = g.store.mail_files(since).unwrap_or_default();
        let seen = g.store.mail_seen_at(since).unwrap_or_default();
        for m in messages {
            m.notify = notified.contains(&m.id);
            if let Some(f) = files.get(&m.id) {
                m.files = f.clone();
            }
            m.seen_at = seen.get(&m.id).copied();
        }
    }

    /// Messages that wait for the person themselves, until they say they saw them or answer: those that asked to be
    /// shown on their screen (`why: "screen"`), and those written to the person's own mailbox (`why: "to_you"`, such
    /// as an answer to what they wrote on the page), which no agent reads. A held one waits as held already.
    pub(in crate::daemon) fn shown_waiting(
        &self,
        messages: &[h::MessageView],
        names: &HashMap<String, String>,
        sessions: &[h::SessionView],
    ) -> Vec<h::Shown> {
        let Some(since) = messages.iter().map(|m| m.at).min() else { return Vec::new() };
        let mine = format!("{}/terminal", self.person);
        let to_me = |to: &str| to.split('@').next() == Some(mine.as_str());
        let seen: HashSet<String> = self
            .inner
            .lock()
            .unwrap()
            .store
            .mail_shown(since)
            .unwrap_or_default()
            .into_iter()
            .filter(|(_, s)| s.is_some())
            .map(|(id, _)| id)
            .collect();
        // What nobody can answer any more waits for nobody: an ask to join a session of the person's that has ended (it
        // waits again if the session goes live again), and that someone opened the twelve words, once they were compared
        // or are no longer fresh on their screen.
        let (now, team) = (util::now_ms(), self.team_state());
        let checks = team.as_ref().map(|t| self.key_checks(t)).unwrap_or_default();
        let compared = |from: &str| {
            let who = crate::render::without_machine(from).split('/').next().unwrap_or_default();
            let mut all = team.iter().flat_map(|t| t.active()).filter(|m| m.person == who).peekable();
            all.peek().is_some()
                && all.all(|m| checks.get(&m.endpoint).is_some_and(|r| r.person == who && r.current && !r.invited))
        };
        let over = |m: &h::MessageView| {
            let Some(p) = &m.place else { return false };
            let ended = || sessions.iter().any(|s| s.id == p.session && s.person == self.person && s.end.is_some());
            p.ask && asks_only(&m.body) && ended() || p.check && (now - m.at > CHECK_FRESH_MS || compared(&m.from))
        };
        messages
            .iter()
            .filter(|m| m.dir == "received" && (m.notify || to_me(&m.to)))
            .filter(|m| !over(m))
            .filter(|m| {
                !seen.contains(&m.id) && !matches!(m.stage.as_str(), "held" | "replied" | "refused" | "dropped")
            })
            .map(|m| {
                let answers = m.reply_to.as_ref().and_then(|r| messages.iter().find(|x| &x.id == r && x.dir == "sent"));
                h::Shown {
                    id: m.id.clone(),
                    why: if m.notify { "screen" } else { "to_you" }.into(),
                    session: m.to_session.clone().or_else(|| names.get(&m.to).cloned()),
                    from: m.from.clone(),
                    from_session: m.from_session.clone(),
                    to: m.to.clone(),
                    text: m.body.clone(),
                    files: m.files.clone(),
                    at: m.at,
                    reply_to: m.reply_to.clone(),
                    answers: answers.map(|a| h::Answered { id: a.id.clone(), text: a.body.clone(), at: a.at }),
                    place: m.place.clone(),
                }
            })
            .collect()
    }
}

/// How long "opened the twelve words to compare with you" is worth telling: the other page opens its words beside them
/// for as long (src/web/invited.js, `heard`).
const CHECK_FRESH_MS: i64 = 5 * 60_000;

/// Whether an ask to join says nothing but that: the page's own words ("Can I join api-claude?"), so that nothing is
/// left to read once it is answered.
pub(in crate::daemon) fn asks_only(text: &str) -> bool {
    let t = text.trim();
    t.starts_with("Can I join ")
        && t.ends_with('?')
        && t.matches('?').count() == 1
        && !t.contains('\n')
        && t.len() <= 160
}

impl Choice {
    fn json(&self) -> Value {
        match self {
            Choice::Session { session } => json!({ "kind": "session", "session": session }),
            Choice::Person { person } => json!({ "kind": "person", "person": person }),
            Choice::Project { project } => json!({ "kind": "project", "project": project }),
            Choice::Everyone => json!({ "kind": "everyone" }),
            Choice::Page { person } => json!({ "kind": "page", "person": person }),
        }
    }
}

/// The mailbox or session an address names (`terminal` for a person's own).
fn cap(s: &str) -> String {
    let mut c = s.chars();
    c.next().map(|f| f.to_uppercase().chain(c).collect()).unwrap_or_default()
}

fn render_box(a: &str) -> String {
    crate::render::without_machine(a).split_once('/').map_or("", |(_, b)| b).to_string()
}

/// A session works in a project now: its repository is one of the project's, and its person is in the project.
fn in_project(s: &Rec, p: &crate::proto::ProjectInfo) -> bool {
    let Some(repo) = s.repo.as_deref().map(str::to_lowercase) else { return false };
    p.people.contains_key(&s.person)
        && p.repos.iter().any(|r| {
            let r = r.to_lowercase();
            repo == r || repo.ends_with(&format!("/{r}")) || r.ends_with(&format!("/{repo}"))
        })
}

/// Files the person chose, held to the limits before they are read whole: `{ok, why}` and each one's.
fn file_limits(files: &[FileSize]) -> Value {
    use crate::files::{MAX_FILE, MAX_FILES, MAX_TOTAL};
    let total: usize = files.iter().map(|f| f.bytes).sum();
    let each: Vec<Value> = files
        .iter()
        .map(|f| {
            let why = (f.bytes > MAX_FILE)
                .then(|| format!("{} KB (max {} KB per file).", f.bytes.div_ceil(1024), MAX_FILE / 1024));
            json!({ "name": crate::files::safe_name(&f.name), "bytes": f.bytes, "ok": why.is_none(), "why": why })
        })
        .collect();
    let why = if files.len() > MAX_FILES {
        Some(format!("{} files attached (max {MAX_FILES} per message).", files.len()))
    } else if total > MAX_TOTAL {
        Some(format!("{} KB total (max {} KB per message).", total.div_ceil(1024), MAX_TOTAL / 1024))
    } else {
        each.iter()
            .find(|e| e["ok"] == false)
            .map(|e| format!("{} is {}", e["name"].as_str().unwrap_or(""), e["why"].as_str().unwrap_or("")))
    };
    json!({ "ok": why.is_none(), "why": why, "total_bytes": total, "each": each })
}
