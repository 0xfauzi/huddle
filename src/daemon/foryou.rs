//! What is for this computer's person, and telling them (docs/page.md, "Being told"): a teammate wrote to them, a
//! session waits for them to join, they are asked to approve, the wheel was given to them or taken back, a guest came
//! into their live session or suggests something there, what they suggested was sent or set aside, a message is held
//! for them for the first time from someone, work they asked for is blocked, finished or declined. Everything else stays quiet.
//!
//! What waits is looked at again whenever something may have changed (a message, a live event, a join, a grant) and at
//! least every two seconds: a thing is new the first time its key is seen. What happens once (the wheel, a guest who
//! came, a suggestion's fate) is told where it happens (`for_you_event`). Each new thing goes to the pages at once (the
//! tab's count, the drawing, a screen reader) and, after a moment in which more may come, to the computer's own
//! notification (`notify::show`), as one notification for all that came together. Never twice for one thing, never
//! for something answered in that moment, never while a page in front shows that very thing, never past the limits
//! (`LIMIT_*`, all kinds together), and only as the person chose on This computer (`[notify]`).

use super::{Daemon, log, notify, web::write::asks_only};
use crate::{config::Show, util};
use serde::Serialize;
use std::{
    collections::{BTreeMap, HashMap, HashSet, VecDeque},
    sync::Arc,
    time::{Duration, Instant},
};

/// How long new things gather before they go to the screen as one (a choice: what comes together is told together).
const BUNCH: Duration = Duration::from_millis(1200);
/// At most one notification on the screen in this time, of every kind and every teammate together (a choice).
const LIMIT_GAP: Duration = Duration::from_secs(5);
/// A teammate named in `LIMIT_PERSON_COUNT` notifications within this time is busy (a choice: two quick ones, as an
/// evening brings, go at once) ...
const LIMIT_PERSON: Duration = Duration::from_secs(60);
const LIMIT_PERSON_COUNT: usize = 2;
/// ... and what more comes from them is gathered into one notification at most this often ("bob wrote to you, 14
/// times"), however much they send.
const BUSY_GAP: Duration = Duration::from_secs(180);
/// At most this many notifications in `LIMIT_WINDOW`, all together. Past it, the page alone counts what comes.
const LIMIT_COUNT: usize = 20;
const LIMIT_WINDOW: Duration = Duration::from_secs(600);
/// What waited this long for the limits is no longer news: the page has it, the screen does not.
const STALE: Duration = Duration::from_secs(600);
/// A page says it is in front again at least this often (`POST /api/front`); older, it counts as not in front.
const FRONT_FOR: Duration = Duration::from_secs(70);
/// A page in front that has not yet said what it draws since something came is waited for this long: it says so as
/// soon as it has drawn it (a choice, well over the page's own redraw).
const FRONT_GRACE: Duration = Duration::from_secs(3);
/// What the wheel last did waits this long before it is told: given and taken back within it is no news.
const WHEEL_HOLD: Duration = Duration::from_secs(3);
/// What waited while Huddle was off (or before it first looked) and is younger than this is still news when it starts.
const OFF_NEWS_MS: i64 = 15 * 60 * 1000;
/// The things told to pages that are kept for a page that comes back (a choice).
const SAID_KEPT: usize = 50;
/// Keys already told, kept so that none is told twice (a choice, far more than an evening brings).
const TOLD_KEPT: usize = 4000;

/// One thing for the person.
#[derive(Debug, Clone, Serialize)]
pub(super) struct Thing {
    /// What makes it one thing: told once, ever.
    pub key: String,
    pub kind: &'static str,
    /// What the limits count it under: the teammate it comes from, or the session that asks.
    pub from: String,
    /// The session it is about, and its name (for a join: the session to join).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub session: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    /// With its words: a short line ("bob wrote to you") and what it is.
    pub title: String,
    pub body: String,
    /// Its line on the page, where that names more than the screen's may (the task's title); none: `title`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub named: Option<String>,
    /// Where the page draws it: `team`, `project`, `session:<id>`.
    pub places: Vec<String>,
    /// Where a press on the notification opens the page.
    pub go: String,
    /// It waits for the person until it is answered (counted on the tab).
    pub waits: bool,
    pub at: i64,
    /// By when it must be answered (a request to approve): the page says it wherever it says the request.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub until: Option<i64>,
    pub seq: u64,
    /// A session they left themselves and may go back into: the page offers that at its row, and counts it nowhere.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub left: bool,
    /// It came while Huddle was off, and is told when it starts.
    #[serde(skip)]
    pub off: bool,
    /// The projects of the session it is about; none: it is about no project (a message to the person's own
    /// mailbox), and only what they chose for the whole screen counts.
    #[serde(skip)]
    pub projects: Vec<String>,
    /// Which of a project's choices lets it on the screen (`config::ProjectNotify`): `waits`, `finished`, `asks`,
    /// `answers`; none: only a mute or quiet hours keep it off.
    #[serde(skip)]
    pub cat: Option<&'static str>,
    /// Its text without the words anyone wrote or the command an agent wants to run (`Show::Names`); none: the text
    /// holds none of them.
    #[serde(skip)]
    pub bare: Option<String>,
}

/// The project choice each kind of thing comes under (`Thing::cat`). Work asked of the person is an ask.
fn cat_of(kind: &str) -> Option<&'static str> {
    match kind {
        "approval" | "permission" | "suggestion" | "held" | "drive-ask" => Some("waits"),
        "asks" | "join" | "knock" | "task" => Some("asks"),
        "finished" => Some("finished"),
        "answer" => Some("answers"),
        _ => None,
    }
}

/// Kinds that go only to the computer's own notification: the page draws them from what it reads itself (a knock,
/// room.js; a finished turn, the project's account).
const SCREEN_ONLY: &[&str] = &["knock", "finished"];

impl Thing {
    pub fn new(key: String, kind: &'static str, from: &str, title: String, body: String, go: &str) -> Thing {
        Thing {
            key,
            kind,
            from: from.to_string(),
            title,
            body,
            named: None,
            session: go.strip_prefix("session:").map(str::to_string),
            label: None,
            places: vec![go.to_string()],
            go: go.to_string(),
            waits: false,
            at: util::now_ms(),
            until: None,
            seq: 0,
            left: false,
            off: false,
            projects: Vec::new(),
            cat: cat_of(kind),
            bare: None,
        }
    }

    /// The projects of the session it is about.
    fn within(mut self, projects: Vec<String>) -> Thing {
        self.projects = projects;
        self
    }

    /// Where a press on its notification opens the page: a thing on a project's day, on the day of that project
    /// (`project:NAME`), never on whichever project's day was in view.
    fn opens(&self) -> String {
        match self.projects.as_slice() {
            [p] if self.go == "project" => format!("project:{p}"),
            _ => self.go.clone(),
        }
    }

    /// Its text without anyone's words.
    fn bare(mut self, bare: impl Into<String>) -> Thing {
        self.bare = Some(bare.into());
        self
    }

    /// A guest came into the person's live session.
    pub fn came(guest: &str, label: &str, session: &str) -> Thing {
        Thing::new(
            format!("came:{session}:{guest}:{}", util::now_ms() / 60_000),
            "came",
            guest,
            format!("{guest} came into {label}"),
            format!("{guest} watches it with you now."),
            &format!("session:{session}"),
        )
        // Team draws them joining its braid, and says so.
        .also("team")
    }

    /// The wheel of `host`'s session, given to the person (`to_you`) or gone from them.
    pub fn wheel((host, agent): (&str, &str), label: &str, session: &str, to_you: bool) -> Thing {
        let agent = if agent.is_empty() { "the agent" } else { crate::agent::display_name(agent) };
        let (title, body) = if to_you {
            (format!("{host} lets you drive {label}"), format!("You drive now: what you write goes to {agent}."))
        } else {
            (format!("You no longer drive {label}"), format!("{host} drives it again. What you write is a suggestion."))
        };
        Thing::new(
            format!("wheel:{session}:{}:{to_you}", util::now_ms()),
            "wheel",
            host,
            title,
            body,
            &format!("session:{session}"),
        )
    }

    /// What became of what the person suggested (or, driving through the host, wrote) in `host`'s session.
    pub fn fate(
        (id, noun, agent): (&str, &str, &str),
        host: &str,
        label: &str,
        session: &str,
        (state, note): (&str, &str),
    ) -> Thing {
        let agent = if agent.is_empty() { "the agent" } else { crate::agent::display_name(agent) };
        let (title, body) = match state {
            "released" => (format!("{host} sent your {noun} to {agent}"), format!("In {label}.")),
            "ignored" => match note.split_once(" aside: ") {
                Some((_, why)) => (format!("{host} set your {noun} aside"), util::one_line(why, 160)),
                None => (format!("{host} set your {noun} aside"), format!("In {label}. It was not sent.")),
            },
            "taken" => (format!("{host} took your {noun} into their prompt"), format!("In {label}.")),
            "changed" => (
                format!("{host} sent your {noun}, changed"),
                util::one_line(note.split_once(" changed: ").map_or(note, |x| x.1), 160),
            ),
            "answered" => (
                format!("{host} answered your {noun}"),
                util::one_line(note.split_once(" answered: ").map_or(note, |x| x.1), 160),
            ),
            _ => (
                format!("Your {noun} was not sent"),
                format!("In {label}: {}.", util::one_line(note.trim_start_matches("not sent: "), 160)),
            ),
        };
        Thing::new(format!("fate:{id}"), "fate", host, title, body, &format!("session:{session}"))
            .bare(format!("In {label}."))
    }

    /// For the wheel: given to the person (true) or gone from them (false).
    fn given(&self) -> Option<bool> {
        (self.kind == "wheel").then(|| self.key.ends_with(":true"))
    }

    fn about(mut self, session: &str, label: &str) -> Thing {
        (self.session, self.label) = (Some(session.to_string()), Some(label.to_string()));
        self
    }

    /// It goes by itself once it is answered or read, so what no longer stands is not told: all that waits, and what
    /// became of work the person asked for, though finished and declined wait for nothing.
    fn stands(&self) -> bool {
        self.waits || self.kind == "answer"
    }

    fn waits(mut self, at: i64) -> Thing {
        self.waits = true;
        self.at = at;
        self
    }

    fn by(mut self, until: i64) -> Thing {
        self.until = Some(until);
        self
    }

    fn also(mut self, place: &str) -> Thing {
        if !place.is_empty() && !self.places.iter().any(|p| p == place) {
            self.places.push(place.to_string());
        }
        self
    }
}

/// A page's word on where it is: in front (seen and focused) or not, at which place, and which of what waits it draws
/// in view there now (`keys`; a page that does not say draws what its place stands for).
#[derive(Debug, Clone)]
struct Front {
    front: bool,
    place: String,
    keys: Option<HashSet<String>>,
    at: Instant,
}

#[derive(Default)]
pub(super) struct ForYou {
    /// Something was looked at already, and when (ms): what is told is kept on disk (`told_file`), so at start only
    /// what was never told is news, and only while it is young (`OFF_NEWS_MS`).
    started: bool,
    began: i64,
    /// What waits now, by key.
    open: BTreeMap<String, Thing>,
    told: HashSet<String>,
    told_order: VecDeque<String>,
    /// New, not yet on the screen.
    queue: Vec<(Thing, Instant)>,
    /// Notifications shown, all, and per teammate.
    popped: VecDeque<Instant>,
    by: HashMap<String, VecDeque<Instant>>,
    /// What the person was last told of each session's wheel: that they drive (true) or no longer do.
    wheel_said: HashMap<String, bool>,
    seq: u64,
    /// The things told to pages, newest last.
    said: VecDeque<Thing>,
    fronts: HashMap<String, Front>,
    /// When this person last gave the wheel back themselves: not news to them.
    gave_back: Option<Instant>,
    /// It was quiet at the last look, and what came meanwhile.
    quiet: bool,
    came_quiet: Vec<String>,
    /// What the last notification held, and what went to the screen in all, for the log and the tests.
    pub shown: u64,
    /// The projects each session of the last look is in, and those this computer is in: what a thing told once
    /// (the wheel, a guest who came) is about, and whether it is still this person's project.
    projects_of: HashMap<String, Vec<String>>,
    mine: HashSet<String>,
    /// The activity read up to (its id), for the turns of this person's sessions that finish.
    act_after: i64,
    /// When each guest last came into each session: one whose link drops and comes back is no news.
    came_at: HashMap<(String, String), Instant>,
    /// Things a project's quiet hours kept off the screen, by key, for when they end.
    hours_quiet: HashSet<String>,
}

/// What one look found (`foryou_waits`).
struct Looked {
    things: Vec<Thing>,
    /// Sessions the person may join now.
    joinable: HashSet<String>,
    /// Sessions they may join whose computer is not reached now: the right stands, so its news stays told.
    away: HashSet<String>,
    projects_of: HashMap<String, Vec<String>>,
    mine: HashSet<String>,
}

/// A guest who comes into a session again within this time is no news (a link that dropped and came back).
const CAME_AGAIN: Duration = Duration::from_secs(30 * 60);

/// What a person's choices do with a thing on the screen (`Daemon::gate`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Gate {
    Show,
    /// Kept for the end of a project's quiet hours.
    Later,
    /// Not on the screen: muted, not chosen, or a project the person is no longer in. The page has it all the same.
    Never,
}

/// What the person's choices on this computer do with `t` at `minute` of the local day. A thing about projects the
/// computer is in shows when one of them lets it and is not quiet; one about only projects it left never shows.
fn gate(t: &Thing, cfg: &crate::config::NotifyConfig, mine: &HashSet<String>, minute: u32) -> Gate {
    if t.projects.is_empty() {
        // A finished turn of a session in no project is told where the person chose it for those.
        return if t.cat == Some("finished") && !cfg.finished { Gate::Never } else { Gate::Show };
    }
    let mut later = false;
    for p in t.projects.iter().filter(|p| mine.contains(*p)) {
        let c = cfg.projects.get(p).cloned().unwrap_or_default();
        let chosen = match t.cat {
            Some("waits") => c.waits,
            Some("finished") => c.finished,
            Some("asks") => c.asks,
            Some("answers") => c.answers,
            _ => true,
        };
        if c.mute || !chosen {
            continue;
        }
        if !c.quiet_at(minute) {
            return Gate::Show;
        }
        later = true;
    }
    if later { Gate::Later } else { Gate::Never }
}

/// The minute of the local day.
fn minute_now() -> u32 {
    let (_, _, _, h, m, _) = crate::render::local(util::now_ms());
    h * 60 + m
}

impl ForYou {
    /// Made when Huddle starts: what came after this came while it ran, not while it was off.
    pub(super) fn new() -> Self {
        ForYou { began: util::now_ms(), ..Default::default() }
    }
}

impl ForYou {
    /// Whether `key` was told before; it is told from now on, here and on disk.
    fn told(&mut self, key: &str) -> bool {
        if self.told.contains(key) {
            return true;
        }
        self.told.insert(key.to_string());
        self.told_order.push_back(key.to_string());
        while self.told_order.len() > TOLD_KEPT {
            if let Some(k) = self.told_order.pop_front() {
                self.told.remove(&k);
            }
        }
        self.keep(&format!("{key}\n"));
        false
    }

    /// `key` is no longer told: when it comes again, it is news again.
    fn untold(&mut self, key: &str) {
        if self.told.remove(key) {
            self.told_order.retain(|k| k != key);
            self.keep(&format!("-{key}\n"));
        }
    }

    /// The keys told, as lines in Huddle's home (`-key`: no longer told), so that a restart tells nothing twice and
    /// what came meanwhile is told once. Written again whole when it grows long.
    fn keep(&self, line: &str) {
        use std::io::Write;
        let path = told_file();
        let long = std::fs::metadata(&path).is_ok_and(|m| m.len() > 512 * 1024);
        if long {
            let all: String = self.told_order.iter().map(|k| format!("{k}\n")).collect();
            let _ = util::write_atomic(&path, all.as_bytes());
        } else if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&path) {
            let _ = f.write_all(line.as_bytes());
        }
    }

    /// What earlier runs told.
    fn load(&mut self) {
        for line in std::fs::read_to_string(told_file()).unwrap_or_default().lines() {
            match line.strip_prefix('-') {
                Some(k) => {
                    self.told.remove(k);
                }
                None if !line.is_empty() && self.told.insert(line.to_string()) => {
                    self.told_order.push_back(line.to_string())
                }
                None => {}
            }
        }
        let told = &self.told;
        self.told_order.retain(|k| told.contains(k));
        while self.told_order.len() > TOLD_KEPT {
            if let Some(k) = self.told_order.pop_front() {
                self.told.remove(&k);
            }
        }
    }

    fn say(&mut self, mut t: Thing) -> Thing {
        self.seq += 1;
        t.seq = self.seq;
        self.said.push_back(t.clone());
        while self.said.len() > SAID_KEPT {
            self.said.pop_front();
        }
        t
    }

    /// A page that streams now (`open`) is in front and draws `t` in view: what waits, by its key where the page says
    /// what it draws; what happened once, by its place.
    fn in_front(&self, t: &Thing, open: &HashSet<String>) -> bool {
        self.fronts.iter().any(|(token, f)| {
            open.contains(token)
                && f.front
                && f.at.elapsed() < FRONT_FOR
                && match &f.keys {
                    Some(keys) if t.stands() => keys.contains(&t.key),
                    _ => t.places.contains(&f.place),
                }
        })
    }

    /// A page in front that may draw `t` has not said so since `t` came (`since`): it is waited for, a moment.
    fn front_owes(&self, t: &Thing, since: Instant, open: &HashSet<String>) -> bool {
        t.stands()
            && since.elapsed() < FRONT_GRACE
            && self.fronts.iter().any(|(token, f)| {
                open.contains(token) && f.front && f.keys.is_some() && f.at < since && f.at.elapsed() < FRONT_FOR
            })
    }

    /// What the pages read: what waits now (the tab's count), what is new and not read yet but waits for nothing, and what was told after `after`.
    pub fn page(&self, after: u64) -> serde_json::Value {
        let waits: Vec<&Thing> = self.open.values().filter(|t| t.waits && !SCREEN_ONLY.contains(&t.kind)).collect();
        let news: Vec<&Thing> = self.open.values().filter(|t| !t.waits && t.stands()).collect();
        let new: Vec<&Thing> = self.said.iter().filter(|t| t.seq > after).collect();
        serde_json::json!({ "seq": self.seq, "waits": waits, "news": news, "new": new })
    }
}

/// When something written on an earlier day was written, as said after it (" yesterday at 18:48"); nothing for today:
/// a message from another day says the day, in the notification and on the page.
fn earlier(at: i64) -> String {
    let w = crate::render::hhmm_past(at, util::now_ms());
    if w.contains(' ') { format!(" {w}") } else { String::new() }
}

/// Where the keys told are kept (`ForYou::keep`).
fn told_file() -> std::path::PathBuf {
    crate::paths::home().join("foryou-told")
}

/// Where what waited is kept, for the report (`Daemon::foryou_waited`): one line as each thing begins to wait (`+`) and
/// as it stops (`-`), with when, its kind, the end of its id and who it came from. Never what it said.
fn waited_file() -> std::path::PathBuf {
    crate::paths::home().join("foryou-waited")
}

/// The file starts again beyond this, with the one before kept beside it until then.
const WAITED_BYTES: u64 = 128 * 1024;
/// How many of them the report tells, the newest (a choice).
const WAITED_TOLD: usize = 200;

/// The end of a thing's id: enough to tell two of one person apart.
fn id_end(key: &str) -> String {
    let id: Vec<char> =
        key.split_once(':').map_or(key, |x| x.1).chars().filter(|c| c.is_ascii_alphanumeric()).collect();
    id[id.len().saturating_sub(6)..].iter().collect()
}

/// The lines of `waited_file` as what each thing did. A line of a thing that waits already (Huddle started again) or
/// waits no more says nothing new; what is cut short is passed over.
fn waited_from(text: &str) -> Vec<crate::proto::Waited> {
    let mut out: Vec<crate::proto::Waited> = Vec::new();
    for line in text.lines() {
        let mut w = line.splitn(5, ' ');
        let (Some(what), Some(Ok(at)), Some(kind), Some(id)) = (w.next(), w.next().map(str::parse), w.next(), w.next())
        else {
            continue;
        };
        let open = out.iter_mut().rev().find(|x| x.ended.is_none() && x.kind == kind && x.id == id);
        match (what, open) {
            ("+", None) => out.push(crate::proto::Waited {
                kind: kind.into(),
                from: w.next().filter(|f| !f.is_empty()).map(str::to_string),
                id: id.into(),
                began: at,
                ended: None,
            }),
            ("-", Some(x)) => x.ended = Some(at),
            _ => {}
        }
    }
    out
}

/// What a tool does, in the words the page's request box uses ("run a command", not "Bash").
fn tool_does(tool: &str) -> String {
    match tool {
        "Bash" | "exec_command" | "shell" => "run a command".into(),
        "Edit" | "MultiEdit" => "change a file".into(),
        "Write" => "write a file".into(),
        "NotebookEdit" => "change a notebook".into(),
        "Read" => "read a file".into(),
        "Grep" => "search the files".into(),
        "Glob" => "look for files".into(),
        "WebFetch" => "fetch a web page".into(),
        "WebSearch" => "search the web".into(),
        "Task" => "start a helper agent".into(),
        "apply_patch" => "change files".into(),
        "AskUserQuestion" => "ask you a question".into(),
        "ExitPlanMode" => "show you its plan".into(),
        t => match t.strip_prefix("mcp__").and_then(|r| r.split_once("__")) {
            Some((server, name)) => format!("use {}, a tool of {}", name.replace('_', " "), server.replace('_', " ")),
            None if t.is_empty() => "use a tool".into(),
            None => format!("use {t}"),
        },
    }
}

/// The person a sender address names (`bob/terminal@xps`, `bob/api-claude`).
fn person_of(from: &str) -> &str {
    from.split(['/', '@']).next().unwrap_or(from)
}

/// Who wrote, as said to the person: the teammate themselves (from their terminal or page), or their agent, which is
/// never said to be them. One name for one sender, as the page says it: `bob’s Claude Code` (the agent its session
/// runs, when a session of theirs here says which), else `bob’s agent`.
fn writer(from: &str, sessions: &[crate::history::SessionView]) -> String {
    let who = person_of(from);
    match from.split('@').next().and_then(|a| a.split_once('/')).map(|x| x.1) {
        None | Some("terminal" | "") => who.to_string(),
        Some(session) => {
            let s = sessions.iter().find(|s| s.person == who && (s.label == session || s.id == session));
            match s.filter(|s| !s.agent.is_empty()) {
                Some(s) => format!("{who}\u{2019}s {}", crate::agent::display_name(&s.agent)),
                None => format!("{who}\u{2019}s agent"),
            }
        }
    }
}

impl Daemon {
    /// Looks again whenever something may have changed, and at least every two seconds; then tells what is new.
    pub(super) async fn foryou_loop(self: Arc<Self>) {
        loop {
            {
                let poke = self.foryou_poke.notified();
                let live = self.live_changed.notified();
                let joined = self.joined_changed.notified();
                let activity = self.activity_arrived.notified();
                tokio::select! {
                    _ = poke => {}
                    _ = live => {}
                    _ = joined => {}
                    _ = activity => {}
                    _ = tokio::time::sleep(Duration::from_secs(2)) => {}
                }
            }
            // What comes together is read together (a turn's events come many to the second).
            tokio::time::sleep(Duration::from_millis(250)).await;
            let d = self.clone();
            let _ = tokio::task::spawn_blocking(move || {
                d.foryou_look();
                d.foryou_flush();
            })
            .await;
        }
    }

    /// Something happened that may be for the person: looked at again at once.
    pub(super) fn foryou_poke(&self) {
        self.foryou_poke.notify_one();
    }

    /// What waits for the person now, each a thing with its words; and the sessions they may join now, in them or not.
    fn foryou_waits(&self) -> Looked {
        let mut joinable = HashSet::new();
        let mut away = HashSet::new();
        let Ok(view) = self.view(None, None, None) else {
            return Looked { things: Vec::new(), joinable, away, projects_of: HashMap::new(), mine: HashSet::new() };
        };
        let projects_of: HashMap<String, Vec<String>> =
            view.sessions.iter().map(|s| (s.id.clone(), s.projects.clone())).collect();
        let mine: HashSet<String> = view.projects.iter().filter(|p| p.mine).map(|p| p.name.clone()).collect();
        let pj = |id: &Option<String>| id.as_ref().and_then(|id| projects_of.get(id)).cloned().unwrap_or_default();
        let label = |id: &Option<String>| {
            id.as_ref().and_then(|id| view.sessions.iter().find(|s| &s.id == id)).map(|s| {
                if s.label.is_empty() { crate::agent::display_name(&s.agent).to_string() } else { s.label.clone() }
            })
        };
        let agent_of = |id: &Option<String>| {
            id.as_ref()
                .and_then(|id| view.sessions.iter().find(|s| &s.id == id))
                .map_or("The agent", |s| crate::agent::display_name(&s.agent))
        };
        let mut out = Vec::new();
        // A message held for them: the first from each teammate, while any of theirs is held.
        let mut held: BTreeMap<String, Vec<&crate::history::Waiting>> = BTreeMap::new();
        for w in &view.waiting {
            match w.kind.as_str() {
                "held" => held.entry(person_of(&w.from).to_string()).or_default().push(w),
                "approval" => {
                    // Asked by the guest who drove the owner's session then, whose prompt made the call: theirs to say.
                    let owner = person_of(&w.from).to_string();
                    let who = w.by.clone().unwrap_or_else(|| owner.clone());
                    let (tool, what) = w.text.split_once(':').unwrap_or((&w.text, ""));
                    // the session by its name (its address names only the agent), and the command itself
                    let name =
                        label(&w.session).unwrap_or_else(|| w.from.split_once('/').map_or("", |x| x.1).to_string());
                    let what = util::one_line(what.trim().trim_start_matches("$ "), 120);
                    let tool = tool.trim();
                    let does = match (what.is_empty(), matches!(tool, "Bash" | "exec_command" | "shell")) {
                        (true, _) => format!("wants to {}", tool_does(tool)),
                        (false, true) => format!("wants to run {what}"),
                        (false, false) => format!("wants to {}: {what}", tool_does(tool)),
                    };
                    // Without the command: what kind of thing it wants to do.
                    let does_bare = format!("wants to {}", tool_does(tool));
                    let body = |does: &str| {
                        if who == self.person {
                            format!(
                                "In your turn in {owner}\u{2019}s session {name}, it {does}. Answer by {}.",
                                crate::render::hhmm(w.at)
                            )
                        } else if w.by.is_some() {
                            format!(
                                "{who} drives {owner}\u{2019}s session {name}, which {does}. Answer by {}.",
                                crate::render::hhmm(w.at)
                            )
                        } else {
                            format!("{who}\u{2019}s session {name} {does}. Answer by {}.", crate::render::hhmm(w.at))
                        }
                    };
                    out.push(
                        Thing::new(
                            format!("approval:{}", w.id),
                            "approval",
                            &who,
                            // The driver asked is the one who reads it: never "alice asks you" to alice.
                            if who == self.person {
                                format!("{owner}\u{2019}s {} asks you to approve", agent_of(&w.session))
                            } else {
                                format!("{who} asks you to approve")
                            },
                            body(&does),
                            "team",
                        )
                        .bare(body(&does_bare))
                        .within(pj(&w.session))
                        .waits(util::now_ms())
                        .by(w.at)
                        .also(&w.session.as_ref().map(|s| format!("session:{s}")).unwrap_or_default()),
                    );
                }
                "permission" => {
                    let sid = w.session.clone().unwrap_or_default();
                    let name = label(&w.session).unwrap_or_else(|| w.from.clone());
                    let (tool, rest) = w.text.split_once(':').unwrap_or((&w.text, ""));
                    // In words, as the page's request box says it (never a tool's name alone), with the command or
                    // file it is about when there is one.
                    let does = tool_does(tool.trim());
                    let what = util::one_line(rest.trim(), 120);
                    let what = if what.is_empty() { String::new() } else { format!(": {what}") };
                    out.push(
                        Thing::new(
                            format!("permission:{}", w.id),
                            "permission",
                            &format!("session:{sid}"),
                            format!("{name} asks you"),
                            format!("{} wants to {does} in {name}{what}. Only you can answer.", agent_of(&w.session)),
                            &format!("session:{sid}"),
                        )
                        .bare(format!("{} wants to {does} in {name}. Only you can answer.", agent_of(&w.session)))
                        .within(pj(&w.session))
                        .waits(w.at)
                        .also("project")
                        .also("team"),
                    );
                }
                "suggestion" | "hosted" => {
                    let sid = w.session.clone().unwrap_or_default();
                    let name = label(&w.session).unwrap_or_else(|| "your session".into());
                    let who = person_of(&w.from).to_string();
                    out.push(
                        Thing::new(
                            format!("suggestion:{}", w.id),
                            "suggestion",
                            &who,
                            format!("{who} suggests something in {name}"),
                            util::one_line(&w.text, 200),
                            &format!("session:{sid}"),
                        )
                        .bare("")
                        .within(pj(&w.session))
                        .waits(w.at)
                        .also("project")
                        .also("team"),
                    );
                }
                _ => {}
            }
        }
        for (who, ws) in held {
            let Some(first) = ws.iter().min_by_key(|w| w.at) else { continue };
            let to = label(&first.session).unwrap_or_else(|| "your session".into());
            let body = if ws.len() == 1 {
                format!("To {to}: {}", util::one_line(&first.text, 160))
            } else {
                format!("{} messages, the first to {to}.", ws.len())
            };
            let bare = if ws.len() == 1 { format!("To {to}.") } else { body.clone() };
            // From whom, as written: the teammate, or their agent (a session of theirs), never one for the other.
            let names: std::collections::BTreeSet<String> =
                ws.iter().map(|w| writer(&w.from, &view.sessions)).filter(|n| n != &who).collect();
            let agents = ws.iter().filter(|w| writer(&w.from, &view.sessions) != who).count();
            let one = names.iter().next().filter(|n| names.len() == 1 && !n.ends_with(" agent")).cloned();
            let by = match (agents, one) {
                (0, _) => who.clone(),
                (n, Some(name)) if n == ws.len() => name,
                (n, _) if n == ws.len() && n == 1 => format!("{who}\u{2019}s agent"),
                (n, _) if n == ws.len() => format!("{who}\u{2019}s agents"),
                (_, Some(name)) => format!("{who} and {name}"),
                _ => format!("{who} and {who}\u{2019}s agents"),
            };
            let title = if ws.len() == 1 {
                format!("A message from {by} is held for you")
            } else {
                format!("{} messages from {by} are held for you", number(ws.len()))
            };
            out.push(
                Thing::new(format!("held:{who}"), "held", &who, title, body, "team")
                    .bare(bare)
                    .within(pj(&first.session))
                    .waits(first.at)
                    .also("project"),
            );
        }
        let grants = self.grants_list(false).unwrap_or_default();
        let mut let_in: Vec<String> = Vec::new();
        // A teammate wrote to the person themselves, or asked to be shown on their screen. Sent as an ask to join a
        // session of the person's (the page's "Ask to join", which the message carries: never taken from where it
        // points alone), by a teammate who may not watch it yet, it waits for the person to let them watch, and is
        // answered once they may. A plain message that points to the session is a message, with its words.
        for s in &view.shown {
            let who = person_of(&s.from).to_string();
            let by = writer(&s.from, &view.sessions);
            // (A session of the person's that has not ended: live from the page, or run in a terminal, where letting
            // them watch it lets them follow it, and join it once it goes live.)
            let theirs = s.place.as_ref().filter(|p| p.ask).and_then(|p| {
                view.sessions.iter().find(|x| x.id == p.session && x.person == self.person && x.end.is_none())
            });
            let lets = |x: &crate::history::SessionView| {
                grants
                    .iter()
                    .filter(|g| {
                        g.mine
                            && g.grantee == who
                            && (g.right == "watch-full" || g.right == "drive")
                            && g.session.as_ref().is_none_or(|id| id == &x.id || id == &x.label)
                            && (x.projects.is_empty() || x.projects.contains(&g.project))
                    })
                    .map(|g| g.issued_at)
                    .min()
            };
            // Written by one who could watch it already (a guest in it writing to its host): a message like any
            // other, never an ask that their right answers unread.
            // (One that says nothing but the ask is answered by their right whenever it came: they asked twice, or the
            // two computers' clocks differ.)
            let asks = theirs.filter(|x| by == who && lets(x).is_none_or(|at| at > s.at || asks_only(&s.text)));
            if let Some(x) = asks {
                // Let in: the ask is answered, from wherever they were let in. It waits no more, on any screen or any
                // computer of the person's, the next morning included, and its writer hears it was seen.
                if lets(x).is_some() {
                    let_in.push(s.id.clone());
                    continue;
                }
                let name =
                    if x.label.is_empty() { crate::agent::display_name(&x.agent).to_string() } else { x.label.clone() };
                out.push(
                    Thing::new(
                        format!("shown:{}", s.id),
                        "asks",
                        &who,
                        format!("{who} asks to join {name}{}", earlier(s.at)),
                        "Let them watch it from Huddle's page.".into(),
                        "team",
                    )
                    .about(&x.id, &name)
                    .within(x.projects.clone())
                    .waits(s.at)
                    .also("project")
                    .also(&format!("session:{}", x.id)),
                );
                continue;
            }
            // An agent of the person's own: "Your Claude Code wrote to you".
            let by = match by.strip_prefix(&format!("{}\u{2019}s ", self.person)) {
                Some(agent) => format!("Your {agent}"),
                None => by,
            };
            let title = if s.answers.is_some() { format!("{by} answered you") } else { format!("{by} wrote to you") };
            let title = format!("{title}{}", earlier(s.at));
            out.push(
                Thing::new(format!("shown:{}", s.id), "message", &who, title, util::one_line(&s.text, 200), "team")
                    .bare("")
                    .within(pj(&s.session))
                    .waits(s.at),
            );
        }
        // A guest of a live session here asks to drive it.
        for (sid, who, at) in self.wheel_waits() {
            let name = view.sessions.iter().find(|s| s.id == sid).map(|s| s.label.clone()).unwrap_or_default();
            let name = if name.is_empty() { "your session".to_string() } else { name };
            out.push(
                Thing::new(
                    format!("wheel-ask:{sid}:{who}:{at}"),
                    "drive-ask",
                    &who,
                    format!("{who} asks to drive {name}"),
                    "Answer on Huddle's page. You keep the wheel until you do.".into(),
                    &format!("session:{sid}"),
                )
                .about(&sid, &name)
                .within(pj(&Some(sid.clone())))
                .waits(at),
            );
        }
        // A guest of a live session here, whose rights run out or ran out, asks to go on.
        for (sid, who, at) in self.longer_waits() {
            let name = view.sessions.iter().find(|s| s.id == sid).map(|s| s.label.clone()).unwrap_or_default();
            let name = if name.is_empty() { "your session".to_string() } else { name };
            out.push(
                Thing::new(
                    format!("longer-ask:{sid}:{who}:{at}"),
                    "longer-ask",
                    &who,
                    format!("{who} asks to go on in {name}"),
                    "What you let them do there runs out. Answer on Huddle's page.".into(),
                    &format!("session:{sid}"),
                )
                .about(&sid, &name)
                .within(pj(&Some(sid.clone())))
                .waits(at),
            );
        }
        // A teammate lets them watch it in full (which is what lets one join), and maybe drive: a session of theirs
        // that runs now waits for them to join. A right to drive alone lets no one in.
        {
            // In it now, as its guest (a guest link that ended, was left or was lost is not in it: the page offers to
            // join again).
            let joined: HashSet<String> = self.guest_in().into_iter().collect();
            let mine: Vec<_> = grants.iter().filter(|g| !g.mine && g.grantee == self.person).collect();
            let covers = |g: &crate::proto::GrantInfo, s: &crate::history::SessionView| {
                s.person == g.grantor
                    && g.session.as_ref().is_none_or(|id| id == &s.id || id == &s.label)
                    && (s.projects.is_empty() || s.projects.contains(&g.project))
            };
            // (A session whose computer is not reached reads as ended: the right that covers it still stands.)
            for s in view.sessions.iter().filter(|s| s.hosted && !s.online) {
                if mine.iter().any(|g| g.right == "watch-full" && covers(g, s)) {
                    away.insert(s.id.clone());
                }
            }
            for s in view.sessions.iter().filter(|s| s.hosted && s.online && s.end.is_none()) {
                let watch: Vec<_> = mine.iter().filter(|g| g.right == "watch-full" && covers(g, s)).collect();
                let Some(first) = watch.iter().min_by_key(|g| g.issued_at) else { continue };
                let drive = mine.iter().any(|g| g.right == "drive" && covers(g, s));
                joinable.insert(s.id.clone());
                // Already in it: nothing waits.
                if joined.contains(&s.id) {
                    continue;
                }
                let name =
                    if s.label.is_empty() { crate::agent::display_name(&s.agent).to_string() } else { s.label.clone() };
                let who = &first.grantor;
                // Driving is given in the session itself, when the host hands the wheel over: the right lets them be
                // handed it.
                // One who was in it before (their computer stopped, or the link was lost, or they left): what waits is
                // that they can go back in, said so, not news of a right.
                let before = s.role.as_deref() == Some("guest");
                let (title, body) = if before {
                    (
                        format!("You were in {name}"),
                        format!(
                            "It still runs on {who}'s computer, and {who} still lets you in: join it again from Huddle's page."
                        ),
                    )
                } else if drive {
                    (
                        format!("{who} lets you join {name}"),
                        format!("It runs now on {who}'s computer. You drive when {who} hands it to you."),
                    )
                } else {
                    (
                        format!("{who} lets you watch {name}"),
                        format!("It runs now on {who}'s computer. Join it from Huddle's page."),
                    )
                };
                // One session, one thing, whatever rights come for it: a second right is no news. It waits since the
                // first right let them in while it ran.
                let mut t = Thing::new(format!("join:{}", s.id), "join", who, title, body, "project")
                    .about(&s.id, &name)
                    .within(s.projects.clone())
                    .waits(first.issued_at.max(s.start))
                    .also("team");
                t.left = before && self.foryou.lock().unwrap().told.contains(&format!("left:{}", s.id));
                out.push(t);
            }
        }
        // Work asked of the person that they have not answered, and a handover their own agent prepared that waits for
        // them to read it (daemon/tasks.rs). Its title is someone's words: the bare text leaves it out. It is answered on
        // the project day, where its row is (`label`: the project's name).
        for t in self.tasks_waiting() {
            let (title, bare) = if t.draft {
                (format!("Your {} prepared a handover for {}", t.agent, t.whom), String::new())
            } else if t.handover {
                (format!("{} handed work over to you in {}", t.from, t.project), String::new())
            } else if t.agent.is_empty() {
                (format!("{} asked you for work in {}", t.from, t.project), String::new())
            } else {
                (format!("{}\u{2019}s {} asked you for work in {}", t.from, t.agent, t.project), String::new())
            };
            let mut th = Thing::new(format!("task:{}", t.id), "task", &t.from, title, t.title, "project")
                .bare(bare)
                .within(vec![t.project.clone()])
                .waits(t.at);
            th.label = Some(t.project);
            out.push(th);
        }
        // What became of work the person asked a teammate for, until they read it on the page: blocked waits for them
        // (the one asked cannot go on), finished and declined wait for nothing.
        for a in self.tasks_answered() {
            let who = if a.agent.is_empty() { a.by.clone() } else { format!("{}\u{2019}s {}", a.by, a.agent) };
            let did = match a.kind.as_str() {
                "blocked" => "is blocked on",
                "decline" => "declined",
                _ => "finished",
            };
            // Nobody answered: it cannot get there (their Huddle is too old for tasks), and that is the asker's to go on from.
            let old = a.kind == "old";
            let title = if old {
                format!("Work you asked {who} for in {} did not reach {who}", a.project)
            } else {
                format!("{who} {did} work you asked for in {}", a.project)
            };
            let named =
                if old { format!("{} did not reach {who}", a.title) } else { format!("{who} {did} {}", a.title) };
            let words = util::one_line(&a.words, 200);
            let mut th = Thing::new(format!("answer:{}", a.event), "answer", &a.by, title, words, "project")
                .bare("")
                .within(vec![a.project.clone()]);
            (th.at, th.waits) = (a.at, a.kind == "blocked" || old);
            (th.label, th.named) = (Some(a.project), Some(named));
            out.push(th);
        }
        // Someone knocks: asks the person to look at a session of theirs, or to look at one of the person's with them.
        // Only for the computer's own notification: the page draws knocks from the room (room.js).
        for k in self.knocks_waiting() {
            // (an ask to look at a session of theirs that has ended since is over)
            if k.kind == "share"
                && view.sessions.iter().any(|s| s.id == k.session && s.person == self.person && s.end.is_some())
            {
                self.ask_ended(&k.id);
                continue;
            }
            let title = if k.kind == "share" {
                format!("{} asks to look at {} with you", k.from, k.label)
            } else {
                format!("{} asks you to look at {}", k.from, k.label)
            };
            out.push(
                Thing::new(
                    format!("knock:{}", k.id),
                    "knock",
                    &k.from,
                    title,
                    util::one_line(&k.words, 200),
                    &format!("session:{}", k.session),
                )
                .bare("")
                .within(pj(&Some(k.session.clone())))
                .waits(k.at)
                .also("team")
                .also("project"),
            );
        }
        // (Marked once: seen, it is no longer in the view's `shown`.)
        let at = util::now_ms();
        for id in let_in {
            if let Err(e) = self.seen_mine(&id, at) {
                log(&format!("an ask to join that was let in could not be marked seen: {e:#}"));
            }
        }
        Looked { things: out, joinable, away, projects_of, mine }
    }

    /// Looks at what waits now: what is new is told. At start, what earlier runs told is known (kept on disk); what
    /// was never told and is young came while Huddle was off, and is told as such, together.
    fn foryou_look(&self) {
        self.asks_settled(true);
        let Looked { things: now_waits, joinable, away, projects_of, mine } = self.foryou_waits();
        let finished = self.foryou_finished(&projects_of);
        let in_it = self.guest_in();
        let mut st = self.foryou.lock().unwrap();
        (st.projects_of, st.mine) = (projects_of, mine);
        let first = !st.started;
        if first {
            st.started = true;
            if st.began == 0 {
                st.began = util::now_ms();
            }
            st.load();
        }
        // A session they may join that they are in, or were in and left or lost themselves: not news to them (the page
        // offers to join again). One no right covers any more is forgotten: a new right for it later is news. One whose
        // computer is not reached for a while is not forgotten: when the link comes back, it is no news.
        if let Some(sid) = &in_it {
            if joinable.contains(sid) {
                st.told(&format!("join:{sid}"));
            }
            st.untold(&format!("left:{sid}"));
        }
        let gone: Vec<String> = st
            .told
            .iter()
            .filter(|k| k.strip_prefix("join:").is_some_and(|sid| !joinable.contains(sid) && !away.contains(sid)))
            .cloned()
            .collect();
        for k in gone {
            st.untold(&k);
        }
        let mut changed = false;
        let mut open = BTreeMap::new();
        for t in now_waits {
            let fresh = !st.open.contains_key(&t.key);
            let news = fresh && !st.told(&t.key) && (!first || t.at >= st.began - OFF_NEWS_MS);
            let t = if news {
                changed = true;
                let mut t = if SCREEN_ONLY.contains(&t.kind) { t } else { st.say(t) };
                t.off = first && t.at < st.began;
                st.queue.push((t.clone(), Instant::now()));
                t
            } else {
                // The same thing as before keeps its number.
                let seq = st.open.get(&t.key).map_or(0, |o| o.seq);
                Thing { seq, ..t }
            };
            open.insert(t.key.clone(), t);
        }
        if open.keys().ne(st.open.keys()) {
            changed = true;
        }
        if changed || first {
            self.keep_waited(&st.open, &open, first);
        }
        st.open = open;
        for t in finished {
            if !st.told(&t.key) {
                st.queue.push((t, Instant::now()));
            }
        }
        drop(st);
        if changed {
            self.foryou_changed.notify_waiters();
        }
    }

    /// Keeps, for the report, what began to wait and what stopped since the last look. At the first look of this
    /// Huddle: also that what the one before it left waiting stopped meanwhile.
    fn keep_waited(&self, before: &BTreeMap<String, Thing>, now: &BTreeMap<String, Thing>, first: bool) {
        use std::io::Write;
        let at = util::now_ms();
        let person = |t: &Thing| {
            let who = self.team_state().is_some_and(|s| s.active().any(|m| m.person == t.from));
            if who { t.from.clone() } else { String::new() }
        };
        let mut lines = String::new();
        if first {
            for w in self.foryou_waited().iter().filter(|w| w.ended.is_none()) {
                if !now.values().any(|t| t.kind == w.kind && id_end(&t.key) == w.id) {
                    lines.push_str(&format!("- {at} {} {}\n", w.kind, w.id));
                }
            }
        }
        for t in before.values().filter(|t| !now.contains_key(&t.key)) {
            lines.push_str(&format!("- {at} {} {}\n", t.kind, id_end(&t.key)));
        }
        for t in now.values().filter(|t| !before.contains_key(&t.key)) {
            lines.push_str(&format!("+ {at} {} {} {}\n", t.kind, id_end(&t.key), person(t)));
        }
        if lines.is_empty() {
            return;
        }
        let path = waited_file();
        if std::fs::metadata(&path).is_ok_and(|m| m.len() > WAITED_BYTES) {
            let _ = std::fs::rename(&path, path.with_extension("old"));
        }
        let file = std::fs::OpenOptions::new().create(true).append(true).open(&path);
        if let Err(e) = file.and_then(|mut f| f.write_all(lines.as_bytes())) {
            log(&format!("what waits was not kept for the report: {e}"));
        }
    }

    /// What waited for the person here lately, oldest first: for the report, so that an ask that goes on standing after
    /// it was answered can be seen in it.
    pub(super) fn foryou_waited(&self) -> Vec<crate::proto::Waited> {
        let path = waited_file();
        let read = |p: &std::path::Path| std::fs::read_to_string(p).unwrap_or_default();
        let mut all = waited_from(&(read(&path.with_extension("old")) + &read(&path)));
        all.split_off(all.len().saturating_sub(WAITED_TOLD))
    }

    /// This person left `session`, a teammate's, themselves: that they may go back in is no news to them.
    pub(super) fn foryou_left(&self, session: &str) {
        self.foryou.lock().unwrap().told(&format!("left:{session}"));
        self.foryou_poke();
    }

    /// Something for the person that happens once (the wheel, a guest who came, what became of a suggestion).
    pub(super) fn for_you_event(&self, mut t: Thing) {
        {
            let mut st = self.foryou.lock().unwrap();
            if st.told(&t.key) {
                return;
            }
            // A guest whose link dropped and came back is no news: told once in `CAME_AGAIN`.
            if t.kind == "came" {
                let k = (t.session.clone().unwrap_or_default(), t.from.clone());
                if st.came_at.get(&k).is_some_and(|at| at.elapsed() < CAME_AGAIN) {
                    return;
                }
                st.came_at.insert(k, Instant::now());
            }
            if let Some(sid) = &t.session {
                t.projects = st.projects_of.get(sid).cloned().unwrap_or_default();
            }
            let t = st.say(t);
            st.queue.push((t, Instant::now()));
        }
        self.foryou_changed.notify_waiters();
        self.foryou_poke();
    }

    /// The turns of this person's own sessions on this computer that finished since the last look, as things for the
    /// screen: only where they chose to be told, in a project or for the sessions in none (`finished`), else the reading
    /// only moves on.
    fn foryou_finished(&self, projects_of: &HashMap<String, Vec<String>>) -> Vec<Thing> {
        let after = self.foryou.lock().unwrap().act_after;
        let cfg = self.cfg().notify.clone();
        let wanted = cfg.finished || cfg.projects.values().any(|p| p.finished && !p.mute);
        let read = {
            let g = self.inner.lock().unwrap();
            if after == 0 || !wanted {
                g.store.activity_mark().map(|m| (Vec::new(), m))
            } else {
                g.store.activity_page(after, util::now_ms() - STALE.as_millis() as i64, 500)
            }
        };
        let (events, next) = match read {
            Ok(r) => r,
            Err(e) => {
                log(&format!("the finished turns were not read: {e:#}"));
                return Vec::new();
            }
        };
        self.foryou.lock().unwrap().act_after = next;
        let me = self.key.public().to_string();
        events
            .into_iter()
            .filter(|e| e.origin == me && e.person == self.person && e.ev.kind == "stop")
            .map(|e| {
                let label = if e.ev.label.is_empty() {
                    crate::agent::display_name(&e.ev.agent).to_string()
                } else {
                    e.ev.label.clone()
                };
                let projects = projects_of.get(&e.ev.session).cloned().unwrap_or_default();
                let body = match projects.first() {
                    Some(p) => format!("Your {} session, in {p}.", crate::agent::display_name(&e.ev.agent)),
                    None => format!("Your {} session.", crate::agent::display_name(&e.ev.agent)),
                };
                Thing::new(
                    format!("finished:{}:{}", e.ev.session, e.ev.seq),
                    "finished",
                    &format!("session:{}", e.ev.session),
                    format!("{label} finished its turn"),
                    body,
                    &format!("session:{}", e.ev.session),
                )
                .within(projects)
                .also("project")
            })
            .collect()
    }

    /// This person gave the wheel back: when it goes, it is not news to them.
    pub(super) fn foryou_gave_back(&self) {
        self.foryou.lock().unwrap().gave_back = Some(Instant::now());
    }

    pub(super) fn foryou_gave_back_lately(&self) -> bool {
        self.foryou.lock().unwrap().gave_back.is_some_and(|t| t.elapsed() < Duration::from_secs(30))
    }

    /// A page says where it is, whether it is in front, and (`keys`) which of what waits it draws in view there.
    pub(super) fn foryou_front(&self, token: &str, front: bool, place: &str, keys: Option<Vec<String>>) {
        let mut st = self.foryou.lock().unwrap();
        st.fronts.retain(|_, f| f.at.elapsed() < FRONT_FOR);
        let keys = keys.map(|k| k.into_iter().collect());
        st.fronts
            .insert(token.to_string(), Front { front, place: util::one_line(place, 120), keys, at: Instant::now() });
        drop(st);
        // What waited for this page's word goes on now.
        self.foryou_poke();
    }

    /// Whether the page `token` said since `since` that it is in front.
    pub(super) fn foryou_front_since(&self, token: &str, since: Instant) -> bool {
        self.foryou.lock().unwrap().fronts.get(token).is_some_and(|f| f.front && f.at >= since)
    }

    pub(super) fn foryou_seq(&self) -> u64 {
        self.foryou.lock().unwrap().seq
    }

    pub(super) fn foryou_page(&self, after: u64) -> serde_json::Value {
        let mut v = self.foryou.lock().unwrap().page(after);
        let cfg = self.cfg().notify.clone();
        v["quiet_until"] = serde_json::json!(cfg.quiet(util::now_ms()));
        v
    }

    /// Puts what gathered on the screen, as one notification, within the limits and as the person chose.
    fn foryou_flush(self: &Arc<Self>) {
        let cfg = self.cfg().notify.clone();
        let now = util::now_ms();
        let quiet = cfg.quiet(now).is_some();
        let streaming = self.web_streaming();
        let minute = minute_now();
        let mut st = self.foryou.lock().unwrap();
        // Quiet just ended: what came meanwhile and still waits is told once, together. So is what a project's quiet
        // hours kept back, once they end (and while what the person chose still lets it on the screen).
        let mut still: Vec<Thing> = Vec::new();
        if st.quiet && !quiet {
            st.quiet = false;
            let came = std::mem::take(&mut st.came_quiet);
            let mine = st.mine.clone();
            still = came
                .iter()
                .filter_map(|k| st.open.get(k).cloned())
                .filter(|t| gate(t, &cfg, &mine, minute) == Gate::Show)
                .collect();
        }
        if !quiet && !st.hours_quiet.is_empty() {
            let mine = st.mine.clone();
            let keys: Vec<String> = st.hours_quiet.iter().cloned().collect();
            for k in keys {
                let g = st.open.get(&k).map(|t| gate(t, &cfg, &mine, minute));
                if g == Some(Gate::Later) {
                    continue;
                }
                st.hours_quiet.remove(&k);
                if g == Some(Gate::Show)
                    && !still.iter().any(|t| t.key == k)
                    && let Some(t) = st.open.get(&k).cloned()
                {
                    still.push(t);
                }
            }
        }
        if !still.is_empty() && cfg.show != Show::Off {
            let (title, body) = words(&still, cfg.show, Some("While it was quiet"));
            st.popped.push_back(Instant::now());
            st.shown += 1;
            drop(st);
            self.foryou_show(&title, &body, "team");
            return;
        }
        if st.queue.is_empty() {
            return;
        }
        let Some(first) = st.queue.iter().map(|(_, at)| *at).min() else { return };
        if first.elapsed() < BUNCH {
            return;
        }
        // A page in front that may draw one of them has not said yet whether it does: a moment more.
        if st.queue.iter().any(|(t, at)| st.front_owes(t, *at, &streaming)) {
            return;
        }
        // Answered meanwhile, or shown by a page in front: not for the screen (the wheel said by the page is said).
        let open: HashSet<String> = st.open.keys().cloned().collect();
        let queue = std::mem::take(&mut st.queue);
        let mut keep: Vec<(Thing, Instant)> = Vec::new();
        for (t, at) in queue {
            if (t.stands() && !open.contains(&t.key)) || at.elapsed() >= STALE {
                continue;
            }
            if st.in_front(&t, &streaming) {
                if let (Some(given), Some(sid)) = (t.given(), &t.session) {
                    st.wheel_said.insert(sid.clone(), given);
                }
                continue;
            }
            keep.push((t, at));
        }
        // The wheel waits a moment more: given and taken back within it, it is no news. A session any word of whose
        // wheel is that young keeps all of them back together.
        let young: HashSet<String> = keep
            .iter()
            .filter(|(t, at)| t.given().is_some() && at.elapsed() < WHEEL_HOLD)
            .filter_map(|(t, _)| t.session.clone())
            .collect();
        let (back, mut keep): (Vec<_>, Vec<_>) = keep
            .into_iter()
            .partition(|(t, _)| t.given().is_some() && t.session.as_ref().is_some_and(|s| young.contains(s)));
        st.queue.extend(back);
        // Then: given and taken back is no news; nor given to one who no longer drives; nor taken from one who was never
        // told they drove. Of a wheel that changed hands more than once, only the last word.
        let wheel: HashMap<String, (bool, bool)> = keep
            .iter()
            .filter_map(|(t, _)| Some((t.session.clone()?, t.given()?)))
            .fold(HashMap::new(), |mut m, (sid, given)| {
                m.entry(sid).and_modify(|e: &mut (bool, bool)| e.1 = given).or_insert((given, given));
                m
            });
        drop(st);
        let drives: HashMap<String, Option<bool>> =
            wheel.keys().map(|sid| (sid.clone(), self.guest_drives(sid))).collect();
        let mut st = self.foryou.lock().unwrap();
        let mut last_word: HashMap<String, bool> = HashMap::new();
        for (sid, (first, last)) in &wheel {
            let said = st.wheel_said.get(sid).copied();
            let tell = if *last {
                // given: news only while they drive
                drives.get(sid).copied().flatten() == Some(true) && (first == last || said != Some(true))
            } else {
                // taken: news only to one told they drove (or not known to have been told otherwise)
                said != Some(false) && (first == last || said == Some(true))
            };
            if tell {
                last_word.insert(sid.clone(), *last);
            } else {
                // Nothing to say: what they know is what is true now.
                st.wheel_said.insert(sid.clone(), drives.get(sid).copied().flatten() == Some(true));
            }
        }
        let mut seen_wheel = HashSet::new();
        for i in (0..keep.len()).rev() {
            let (Some(given), Some(sid)) = (keep[i].0.given(), keep[i].0.session.clone()) else { continue };
            if last_word.get(&sid) != Some(&given) || !seen_wheel.insert(sid) {
                keep.remove(i);
            }
        }
        // What the person chose for each project: a muted one, or a kind not chosen, never reaches the screen (the
        // page has it); in a project's quiet hours, what waits is told when they end. A knock that brought the right
        // to join is one thing: the knock.
        let knocked: HashSet<String> =
            st.open.values().filter(|t| t.kind == "knock").filter_map(|t| t.session.clone()).collect();
        let mine = st.mine.clone();
        keep.retain(|(t, _)| {
            if t.kind == "join" && t.session.as_ref().is_some_and(|s| knocked.contains(s)) {
                return false;
            }
            match gate(t, &cfg, &mine, minute) {
                Gate::Show => true,
                Gate::Later => {
                    if t.stands() {
                        st.hours_quiet.insert(t.key.clone());
                    }
                    false
                }
                Gate::Never => false,
            }
        });
        if quiet || cfg.show == Show::Off {
            if quiet {
                st.quiet = true;
                st.came_quiet.extend(keep.iter().filter(|(t, _)| t.stands()).map(|(t, _)| t.key.clone()));
            }
            return;
        }
        while st.popped.front().is_some_and(|t| t.elapsed() >= LIMIT_WINDOW) {
            st.popped.pop_front();
        }
        st.by.retain(|_, l| {
            l.retain(|t| t.elapsed() < BUSY_GAP + LIMIT_PERSON);
            !l.is_empty()
        });
        let too_soon = st.popped.back().is_some_and(|t| t.elapsed() < LIMIT_GAP);
        let full = st.popped.len() >= LIMIT_COUNT;
        if too_soon || full {
            st.queue.extend(keep);
            return;
        }
        // A teammate whose last two notifications came within a minute is busy: what more they write is gathered, and
        // told once `BUSY_GAP` after the last. The rest go now, together.
        let busy = |l: Option<&VecDeque<Instant>>| {
            l.is_some_and(|l| {
                let n = l.len();
                n >= LIMIT_PERSON_COUNT
                    && l[n - 1].duration_since(l[n - LIMIT_PERSON_COUNT]) < LIMIT_PERSON
                    && l[n - 1].elapsed() < BUSY_GAP
            })
        };
        // (What is asked of the person, or lets them in, is not held for that: a session to join, someone asking in or
        // asking them to look, a request to answer, the wheel. A flood is of words: messages, suggestions, comings and goings.)
        let urgent = |t: &Thing| matches!(t.kind, "join" | "asks" | "knock" | "approval" | "permission" | "wheel");
        let (go, wait): (Vec<_>, Vec<_>) = keep.drain(..).partition(|(t, _)| urgent(t) || !busy(st.by.get(&t.from)));
        st.queue.extend(wait);
        if go.is_empty() {
            return;
        }
        let mut things: Vec<Thing> = go.into_iter().map(|(t, _)| t).collect();
        // What a person waits on comes first: a session to join, one asking in, then what is asked of them.
        let rank =
            |t: &Thing| ["join", "asks", "approval", "permission", "suggestion"].iter().position(|k| *k == t.kind);
        things.sort_by_key(|t| rank(t).unwrap_or(9));
        st.popped.push_back(Instant::now());
        let mut named: Vec<&String> = things.iter().map(|t| &t.from).collect();
        named.sort();
        named.dedup();
        for from in named {
            st.by.entry(from.clone()).or_default().push_back(Instant::now());
        }
        for t in &things {
            if let (Some(given), Some(sid)) = (t.given(), &t.session) {
                st.wheel_said.insert(sid.clone(), given);
            }
        }
        st.shown += 1;
        drop(st);
        let off = things.iter().all(|t| t.off);
        let (title, body) = words(&things, cfg.show, off.then_some("While Huddle was off"));
        // Where a press opens the page, and (after a space) what it is about first: the page puts the keyboard there.
        // Several that stand in one place open there; else Team, which has them all.
        let first = things[0].opens();
        let go = if things.iter().all(|t| t.opens() == first) { first } else { "team".into() };
        let go = if things[0].stands() { format!("{go} {}", things[0].key) } else { go };
        // A message written to the person, told on their screen: its writer's page says so (and no more).
        let told: Vec<String> =
            things.iter().filter_map(|t| t.key.strip_prefix("shown:")).map(str::to_string).collect();
        if !told.is_empty() && notify::has_desktop() {
            self.write_told(&told);
        }
        self.foryou_show(&title, &body, &go);
    }

    fn foryou_show(self: &Arc<Self>, title: &str, body: &str, go: &str) {
        log(&format!("told on the screen: {title}"));
        let (me, go) = (self.clone(), go.to_string());
        let rt = tokio::runtime::Handle::try_current().ok();
        notify::show(
            title,
            body,
            Some(Box::new(move || {
                // A press on it: the page opens there.
                if let Some(rt) = rt {
                    rt.spawn(async move { me.page_open_pressed(&go).await });
                }
            })),
        );
    }
}

/// How many times, 250 ms apart, a page that acts is asked whether it came to the front after a press on a
/// notification (a choice: 2 s).
const BRING_TRIES: u32 = 8;

impl Daemon {
    /// A press on a notification: a page opens at the place it was about (`go`).
    pub(super) async fn page_open_pressed(self: Arc<Self>, go: &str) {
        // A page that acts for the person is open: the press brings it up there. A page Huddle opens now would only
        // watch: its launch file can be read by any program of this user, so a launch never carries the right to act.
        let since = Instant::now();
        if let Some(token) = self.web_bring(go) {
            for _ in 0..BRING_TRIES {
                tokio::time::sleep(Duration::from_millis(250)).await;
                if self.foryou_front_since(&token, since) {
                    return log("a press on a notification brought it up on the page that acts");
                }
            }
            // Its browser kept it behind: a page opens in front, beside it, and says that the other one acts.
            log("the page that acts did not come to the front: a new page opens");
        }
        let opened = match self.page_open(None).await {
            Ok(o) => o,
            Err(e) => return log(&format!("a press on a notification did not open the page: {e:#}")),
        };
        self.web_launch_go(&opened.file, go);
        log("a press on a notification opened the page");
        let file = opened.file;
        let _ = tokio::task::spawn_blocking(move || {
            if let Err(e) = crate::open::opener(&file).status() {
                log(&format!("the page did not open: {e}"));
            }
        })
        .await;
    }
}

/// One notification for `things`: with their words, or (`Show::Plain`) only how many, for a screen others see. `head`
/// says when they came, where that is not now ("While it was quiet", "While Huddle was off").
fn words(things: &[Thing], show: Show, head: Option<&str>) -> (String, String) {
    // Without anyone's words (the default): each thing's bare text.
    let named: Vec<Thing>;
    let things = if show == Show::Names {
        named = things
            .iter()
            .map(|t| Thing { body: t.bare.clone().unwrap_or_else(|| t.body.clone()), ..t.clone() })
            .collect();
        &named[..]
    } else {
        things
    };
    let n = things.len();
    let count = |n: usize| match n {
        1 => "Something is".to_string(),
        n => format!("{} things are", number(n)),
    };
    if show == Show::Plain {
        let title = "Huddle".to_string();
        let body = match head {
            Some(h) => format!("{h}: {} for you on Huddle's page.", count(n).to_lowercase()),
            None => format!("{} for you on Huddle's page.", count(n)),
        };
        return (title, body);
    }
    if n == 1 {
        return match head {
            Some(h) if things[0].body.is_empty() => (h.to_string(), format!("{}.", things[0].title)),
            Some(h) => (h.to_string(), format!("{}: {}", things[0].title, things[0].body)),
            None if things[0].body.is_empty() => (things[0].title.clone(), "On Huddle's page.".into()),
            None => (things[0].title.clone(), things[0].body.clone()),
        };
    }
    // All of one kind from one teammate (a run of messages): that, how many, and the last one's words.
    if head.is_none() && things.iter().all(|t| t.title == things[0].title) {
        let last = &things[n - 1].body;
        let body = if last.is_empty() { "On Huddle's page.".to_string() } else { format!("The last: {last}") };
        return (format!("{}, {} times", things[0].title, number(n).to_lowercase()), body);
    }
    let title = head.map_or_else(|| format!("{} things for you", number(n)), str::to_string);
    // The same words from the same teammate are said once, with how many times (a flood reads as one line).
    // Each with its own words (of a run, the last), cut short: what someone asks is on the screen, not only that they did.
    let mut groups: Vec<(&str, usize, &str)> = Vec::new();
    for t in things {
        match groups.iter_mut().find(|(g, ..)| *g == t.title) {
            Some((_, k, w)) => (*k, *w) = (*k + 1, &t.body),
            None => groups.push((&t.title, 1, &t.body)),
        }
    }
    let said: Vec<String> = groups
        .iter()
        .take(3)
        .map(|(g, k, w)| {
            let times = if *k > 1 { format!(", {} times", number(*k).to_lowercase()) } else { String::new() };
            let mut w = util::one_line(w, 200);
            if w.chars().count() > 70 {
                let cut: String = w.chars().take(70).collect();
                w = format!("{}\u{2026}", cut.rsplit_once(' ').map_or(cut.as_str(), |(a, _)| a));
            }
            let said = if w.is_empty() { format!("{g}{times}") } else { format!("{g}{times}: {w}") };
            if said.ends_with(['.', '?', '!', '\u{2026}']) { said } else { format!("{said}.") }
        })
        .collect();
    let rest: usize = groups.iter().skip(3).map(|(_, k, _)| k).sum();
    let mut body = said.join(" ");
    if rest > 0 {
        body.push_str(&format!(" And {} more on Huddle's page.", number(rest).to_lowercase()));
    }
    (title, body)
}

fn number(n: usize) -> String {
    ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]
        .get(n)
        .map_or_else(|| n.to_string(), |w| w.to_string())
        .chars()
        .enumerate()
        .map(|(i, c)| if i == 0 { c.to_ascii_uppercase() } else { c })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn thing(key: &str, from: &str) -> Thing {
        Thing::new(key.into(), "message", from, format!("{from} wrote to you"), "hello".into(), "team")
    }

    /// The words of a bunch, with and without them: what cannot be seen by using the page (the screen's own text is
    /// read from the stand-in's log in the end-to-end run, this only pins the plain form, which no test screen reads).
    /// A press opens the project a thing is about, never "the project in view"; one of no project, or of several, has
    /// only the day.
    #[test]
    fn what_waited_is_read_back_as_when_each_thing_began_and_ended() {
        let t = "+ 10 asks AAAAAA bob\n+ 11 permission BBBBBB \n- 20 asks AAAAAA\n+ 25 permission BBBBBB \n+ 30 asks AAAAAA bob\n+ 3";
        let w = super::waited_from(t);
        let said: Vec<_> = w.iter().map(|w| (w.kind.as_str(), w.from.as_deref(), w.began, w.ended)).collect();
        assert_eq!(
            said,
            [("asks", Some("bob"), 10, Some(20)), ("permission", None, 11, None), ("asks", Some("bob"), 30, None)]
        );
        assert_eq!(super::id_end("shown:01ABCDEFGHJK"), "EFGHJK");
        assert_eq!(super::id_end("join:x"), "x");
    }

    #[test]
    fn a_thing_opens_its_own_project() {
        let t = |p: &[&str], go: &str| {
            Thing::new("k".into(), "task", "alice", "t".into(), "".into(), go)
                .within(p.iter().map(|s| s.to_string()).collect())
                .opens()
        };
        assert_eq!(t(&["api"], "project"), "project:api");
        assert_eq!(t(&[], "project"), "project");
        assert_eq!(t(&["api", "web"], "project"), "project");
        assert_eq!(t(&["api"], "session:01A"), "session:01A");
    }

    #[test]
    fn a_bunch_is_one_notification_and_plain_says_no_names() {
        let t = vec![thing("a", "bob"), thing("b", "carol"), thing("c", "bob"), thing("d", "dana")];
        let (title, body) = words(&t, Show::Words, None);
        assert_eq!(title, "Four things for you");
        assert_eq!(body, "bob wrote to you, two times: hello. carol wrote to you: hello. dana wrote to you: hello.");
        let (title, body) = words(&t, Show::Plain, None);
        assert_eq!(title, "Huddle");
        assert_eq!(body, "Four things are for you on Huddle's page.");
        let (title, body) = words(&[thing("a", "bob"), thing("b", "bob")], Show::Words, None);
        assert_eq!((title.as_str(), body.as_str()), ("bob wrote to you, two times", "The last: hello"));
        assert!(!body.contains("bob"));
        let (_, body) = words(&t[..1], Show::Plain, Some("While it was quiet"));
        assert_eq!(body, "While it was quiet: something is for you on Huddle's page.");
        let (title, body) = words(&t[..1], Show::Words, Some("While Huddle was off"));
        assert_eq!((title.as_str(), body.as_str()), ("While Huddle was off", "bob wrote to you: hello"));
    }

    /// By default no one's words reach the screen: a message and a command to approve say who and what kind.
    #[test]
    fn by_default_the_screen_shows_no_words() {
        let msg = thing("a", "bob").bare("");
        let (title, body) = words(std::slice::from_ref(&msg), Show::Names, None);
        assert_eq!((title.as_str(), body.as_str()), ("bob wrote to you", "On Huddle's page."));
        let ask = Thing::new("p".into(), "permission", "s", "web asks you".into(), "wants to run rm -rf x".into(), "x")
            .bare("wants to run a command");
        let (_, body) = words(&[msg.clone(), ask.clone()], Show::Names, None);
        assert!(!body.contains("hello") && !body.contains("rm -rf"), "{body}");
        let (_, body) = words(&[msg, ask], Show::Words, None);
        assert!(body.contains("hello") && body.contains("rm -rf"), "{body}");
    }

    /// What a person chose per project: a mute, a kind not chosen, quiet hours, and a project they are no longer in.
    #[test]
    fn a_project_choice_keeps_things_off_the_screen_only_as_chosen() {
        use crate::config::{NotifyConfig, ProjectNotify};
        let mine: HashSet<String> = ["api".to_string(), "web".to_string()].into();
        let mut cfg = NotifyConfig::default();
        let t = |kind: &'static str, projects: &[&str]| {
            Thing::new("k".into(), kind, "bob", "t".into(), "b".into(), "team")
                .within(projects.iter().map(|p| p.to_string()).collect())
        };
        // the defaults: what Huddle told before
        assert_eq!(gate(&t("approval", &["api"]), &cfg, &mine, 600), Gate::Show);
        assert_eq!(gate(&t("finished", &["api"]), &cfg, &mine, 600), Gate::Never);
        assert_eq!(gate(&t("finished", &[]), &cfg, &mine, 600), Gate::Never);
        assert_eq!(gate(&t("message", &[]), &cfg, &mine, 600), Gate::Show);
        // a finished turn in no project, chosen for those: no project's turns come with it
        cfg.finished = true;
        assert_eq!(gate(&t("finished", &[]), &cfg, &mine, 600), Gate::Show);
        assert_eq!(gate(&t("finished", &["api"]), &cfg, &mine, 600), Gate::Never);
        // a project left: never, whatever was chosen
        assert_eq!(gate(&t("approval", &["old"]), &cfg, &mine, 600), Gate::Never);
        // muted: never; another project of the same session still tells it
        cfg.projects.insert("api".into(), ProjectNotify { mute: true, ..Default::default() });
        assert_eq!(gate(&t("knock", &["api"]), &cfg, &mine, 600), Gate::Never);
        assert_eq!(gate(&t("knock", &["api", "web"]), &cfg, &mine, 600), Gate::Show);
        // quiet hours over midnight: later, and shown outside them
        let night = ProjectNotify { quiet_from: "22:00".into(), quiet_to: "07:30".into(), ..Default::default() };
        cfg.projects.insert("api".into(), night);
        assert_eq!(gate(&t("approval", &["api"]), &cfg, &mine, 23 * 60), Gate::Later);
        assert_eq!(gate(&t("approval", &["api"]), &cfg, &mine, 7 * 60), Gate::Later);
        assert_eq!(gate(&t("approval", &["api"]), &cfg, &mine, 7 * 60 + 30), Gate::Show);
        // a kind not chosen
        cfg.projects.insert("api".into(), ProjectNotify { waits: false, finished: true, ..Default::default() });
        assert_eq!(gate(&t("held", &["api"]), &cfg, &mine, 600), Gate::Never);
        assert_eq!(gate(&t("finished", &["api"]), &cfg, &mine, 600), Gate::Show);
        assert_eq!(gate(&t("wheel", &["api"]), &cfg, &mine, 600), Gate::Show);
        assert_eq!(gate(&t("answer", &["api"]), &cfg, &mine, 600), Gate::Show);
        cfg.projects.insert("api".into(), ProjectNotify { answers: false, ..Default::default() });
        assert_eq!(gate(&t("answer", &["api"]), &cfg, &mine, 600), Gate::Never);
        assert_eq!(gate(&t("task", &["api"]), &cfg, &mine, 600), Gate::Show);
    }
}
