//! What is for this computer's person, and telling them (docs/page.md, "Being told"): a teammate wrote to them, a
//! session waits for them to join, they are asked to approve, the wheel was given to them or taken back, a guest came
//! into their live session or suggests something there, what they suggested was sent or set aside, a message is held
//! for them for the first time from someone. Everything else stays quiet.
//!
//! What waits is looked at again whenever something may have changed (a message, a live event, a join, a grant) and at
//! least every two seconds: a thing is new the first time its key is seen. What happens once (the wheel, a guest who
//! came, a suggestion's fate) is told where it happens (`for_you_event`). Each new thing goes to the pages at once (the
//! tab's count, the drawing, a screen reader) and, after a moment in which more may come, to the computer's own
//! notification (`notify::show`), as one notification for all that came together. Never twice for one thing, never
//! for something answered in that moment, never while a page in front shows that very thing, never past the limits
//! (`LIMIT_*`, all kinds together), and only as the person chose on This computer (`[notify]`).

use super::{Daemon, log, notify};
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
/// At most `LIMIT_PERSON_COUNT` notifications naming the same teammate in this time (a choice: a few quick ones, as an
/// evening brings, go at once; past it, what they send waits and is told with the next).
const LIMIT_PERSON: Duration = Duration::from_secs(60);
const LIMIT_PERSON_COUNT: usize = 4;
/// At most this many notifications in `LIMIT_WINDOW`, all together. Past it, the page alone counts what comes.
const LIMIT_COUNT: usize = 20;
const LIMIT_WINDOW: Duration = Duration::from_secs(600);
/// What waited this long for the limits is no longer news: the page has it, the screen does not.
const STALE: Duration = Duration::from_secs(600);
/// A page says it is in front again at least this often (`POST /api/front`); older, it counts as not in front.
const FRONT_FOR: Duration = Duration::from_secs(70);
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
    /// Where the page draws it: `team`, `project`, `session:<id>`.
    pub places: Vec<String>,
    /// Where a press on the notification opens the page.
    pub go: String,
    /// It waits for the person until it is answered (counted on the tab).
    pub waits: bool,
    pub at: i64,
    pub seq: u64,
}

impl Thing {
    pub fn new(key: String, kind: &'static str, from: &str, title: String, body: String, go: &str) -> Thing {
        Thing {
            key,
            kind,
            from: from.to_string(),
            title,
            body,
            session: go.strip_prefix("session:").map(str::to_string),
            label: None,
            places: vec![go.to_string()],
            go: go.to_string(),
            waits: false,
            at: util::now_ms(),
            seq: 0,
        }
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
            "ignored" => (format!("{host} set your {noun} aside"), format!("In {label}. It was not sent.")),
            _ => (
                format!("Your {noun} was not sent"),
                format!("In {label}: {}.", util::one_line(note.trim_start_matches("not sent: "), 160)),
            ),
        };
        Thing::new(format!("fate:{id}"), "fate", host, title, body, &format!("session:{session}"))
    }

    fn about(mut self, session: &str, label: &str) -> Thing {
        (self.session, self.label) = (Some(session.to_string()), Some(label.to_string()));
        self
    }

    fn waits(mut self, at: i64) -> Thing {
        self.waits = true;
        self.at = at;
        self
    }

    fn also(mut self, place: &str) -> Thing {
        if !place.is_empty() && !self.places.iter().any(|p| p == place) {
            self.places.push(place.to_string());
        }
        self
    }
}

/// A page's word on where it is: in front (seen and focused) or not, and at which place.
#[derive(Debug, Clone)]
struct Front {
    front: bool,
    place: String,
    at: Instant,
}

#[derive(Default)]
pub(super) struct ForYou {
    /// Something was looked at already: at start, what waits is known and not news.
    started: bool,
    /// What waits now, by key.
    open: BTreeMap<String, Thing>,
    told: HashSet<String>,
    told_order: VecDeque<String>,
    /// New, not yet on the screen.
    queue: Vec<(Thing, Instant)>,
    /// Notifications shown, all, and per teammate.
    popped: VecDeque<Instant>,
    by: HashMap<String, VecDeque<Instant>>,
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
}

impl ForYou {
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
        false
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

    /// A page that streams now (`open`) is in front at one of the places `t` is drawn.
    fn in_front(&self, t: &Thing, open: &HashSet<String>) -> bool {
        self.fronts.iter().any(|(token, f)| {
            open.contains(token) && f.front && f.at.elapsed() < FRONT_FOR && t.places.contains(&f.place)
        })
    }

    /// What the pages read: what waits now (the tab's count) and what was told after `after`.
    pub fn page(&self, after: u64) -> serde_json::Value {
        let waits: Vec<&Thing> = self.open.values().collect();
        let new: Vec<&Thing> = self.said.iter().filter(|t| t.seq > after).collect();
        serde_json::json!({ "seq": self.seq, "waits": waits, "new": new })
    }
}

/// The person a sender address names (`bob/terminal@xps`, `bob/api-claude`).
fn person_of(from: &str) -> &str {
    from.split(['/', '@']).next().unwrap_or(from)
}

/// Who wrote, as said to the person: the teammate themselves (from their terminal or page), or their session, which
/// is never said to be them (`bob's api-claude`).
fn writer(from: &str) -> String {
    let who = person_of(from);
    match from.split('@').next().and_then(|a| a.split_once('/')).map(|x| x.1) {
        None | Some("terminal" | "") => who.to_string(),
        Some(session) => format!("{who}'s {session}"),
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

    /// What waits for the person now, each a thing with its words.
    fn foryou_waits(&self) -> Vec<Thing> {
        let Ok(view) = self.view(None, None, None) else { return Vec::new() };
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
                    let who = person_of(&w.from).to_string();
                    let (tool, what) = w.text.split_once(':').unwrap_or((&w.text, ""));
                    // the session by its name (its address names only the agent), and the command itself
                    let name =
                        label(&w.session).unwrap_or_else(|| w.from.split_once('/').map_or("", |x| x.1).to_string());
                    let what = util::one_line(what.trim().trim_start_matches("$ "), 120);
                    let does =
                        if what.is_empty() { format!("wants to use {tool}") } else { format!("wants to run {what}") };
                    out.push(
                        Thing::new(
                            format!("approval:{}", w.id),
                            "approval",
                            &who,
                            format!("{who} asks you to approve"),
                            format!("{who}'s session {name} {does}. Answer by {}.", crate::render::hhmm(w.at)),
                            "team",
                        )
                        .waits(util::now_ms())
                        .also(&w.session.as_ref().map(|s| format!("session:{s}")).unwrap_or_default()),
                    );
                }
                "permission" => {
                    let sid = w.session.clone().unwrap_or_default();
                    let name = label(&w.session).unwrap_or_else(|| w.from.clone());
                    let (tool, _) = w.text.split_once(':').unwrap_or((&w.text, ""));
                    out.push(
                        Thing::new(
                            format!("permission:{}", w.id),
                            "permission",
                            &format!("session:{sid}"),
                            format!("{name} asks you"),
                            format!("{} wants to use {tool} in {name}. Only you can answer.", agent_of(&w.session)),
                            &format!("session:{sid}"),
                        )
                        .waits(w.at)
                        .also("project"),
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
                        .waits(w.at)
                        .also("project"),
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
            out.push(
                Thing::new(
                    format!("held:{who}"),
                    "held",
                    &who,
                    format!("A message from {who} is held for you"),
                    body,
                    "team",
                )
                .waits(first.at),
            );
        }
        // A teammate wrote to the person themselves, or asked to be shown on their screen.
        for s in &view.shown {
            let who = person_of(&s.from).to_string();
            let by = writer(&s.from);
            let title = if s.answers.is_some() { format!("{by} answered you") } else { format!("{by} wrote to you") };
            out.push(
                Thing::new(format!("shown:{}", s.id), "message", &who, title, util::one_line(&s.text, 200), "team")
                    .waits(s.at),
            );
        }
        // A teammate lets them watch or drive: a session of theirs that runs now waits for them to join.
        if let Ok(grants) = self.grants_list(false) {
            // In it now, as its guest (a guest link that ended, was left or was lost is not in it: the page offers to
            // join again).
            let joined: HashSet<String> = self.guest_in().into_iter().collect();
            for g in grants.iter().filter(|g| !g.mine && g.grantee == self.person) {
                let right = match g.right.as_str() {
                    "watch-full" => "watch",
                    "drive" => "drive",
                    _ => continue,
                };
                let runs = view.sessions.iter().filter(|s| {
                    s.person == g.grantor
                        && s.hosted
                        && s.online
                        && s.end.is_none()
                        && g.session.as_ref().is_none_or(|id| id == &s.id || id == &s.label)
                        && (s.projects.is_empty() || s.projects.contains(&g.project))
                });
                for s in runs {
                    // Already in it: nothing waits.
                    if joined.contains(&s.id) {
                        continue;
                    }
                    let name = if s.label.is_empty() {
                        crate::agent::display_name(&s.agent).to_string()
                    } else {
                        s.label.clone()
                    };
                    // One session, one thing: driving says more than watching.
                    if let Some(i) = out.iter().position(|t| t.kind == "join" && t.session.as_deref() == Some(&s.id)) {
                        if right == "watch" {
                            continue;
                        }
                        out.remove(i);
                    }
                    out.push(
                        Thing::new(
                            format!("join:{}:{}", g.id, s.id),
                            "join",
                            &g.grantor,
                            format!("{} lets you {right} {name}", g.grantor),
                            format!("It runs now on {}'s computer. Join it from Huddle's page.", g.grantor),
                            "project",
                        )
                        .about(&s.id, &name)
                        .waits(g.issued_at)
                        .also("team"),
                    );
                }
            }
        }
        out
    }

    /// Looks at what waits now: what is new is told.
    fn foryou_look(&self) {
        let now_waits = self.foryou_waits();
        let mut st = self.foryou.lock().unwrap();
        let first = !st.started;
        st.started = true;
        let mut changed = false;
        let mut open = BTreeMap::new();
        for t in now_waits {
            let fresh = !st.open.contains_key(&t.key);
            let t = if fresh && !st.told(&t.key) && !first {
                changed = true;
                let t = st.say(t);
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
        st.open = open;
        drop(st);
        if changed {
            self.foryou_changed.notify_waiters();
        }
    }

    /// Something for the person that happens once (the wheel, a guest who came, what became of a suggestion).
    pub(super) fn for_you_event(&self, t: Thing) {
        {
            let mut st = self.foryou.lock().unwrap();
            if st.told(&t.key) {
                return;
            }
            let t = st.say(t);
            st.queue.push((t, Instant::now()));
        }
        self.foryou_changed.notify_waiters();
        self.foryou_poke();
    }

    /// This person gave the wheel back: when it goes, it is not news to them.
    pub(super) fn foryou_gave_back(&self) {
        self.foryou.lock().unwrap().gave_back = Some(Instant::now());
    }

    pub(super) fn foryou_gave_back_lately(&self) -> bool {
        self.foryou.lock().unwrap().gave_back.is_some_and(|t| t.elapsed() < Duration::from_secs(30))
    }

    /// A page says where it is and whether it is in front.
    pub(super) fn foryou_front(&self, token: &str, front: bool, place: &str) {
        let mut st = self.foryou.lock().unwrap();
        st.fronts.retain(|_, f| f.at.elapsed() < FRONT_FOR);
        st.fronts.insert(token.to_string(), Front { front, place: util::one_line(place, 120), at: Instant::now() });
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
        let mut st = self.foryou.lock().unwrap();
        // Quiet just ended: what came meanwhile and still waits is told once, together.
        if st.quiet && !quiet {
            st.quiet = false;
            let came = std::mem::take(&mut st.came_quiet);
            let still: Vec<Thing> = came.iter().filter_map(|k| st.open.get(k).cloned()).collect();
            if !still.is_empty() && cfg.show != Show::Off {
                let (title, body) = words(&still, cfg.show, true);
                st.popped.push_back(Instant::now());
                st.shown += 1;
                drop(st);
                self.foryou_show(&title, &body, "team");
                return;
            }
        }
        if st.queue.is_empty() {
            return;
        }
        let Some(first) = st.queue.iter().map(|(_, at)| *at).min() else { return };
        if first.elapsed() < BUNCH {
            return;
        }
        // Answered meanwhile, or shown by a page in front: not for the screen.
        let open: HashSet<String> = st.open.keys().cloned().collect();
        let queue = std::mem::take(&mut st.queue);
        let mut keep: Vec<(Thing, Instant)> = queue
            .into_iter()
            .filter(|(t, at)| (!t.waits || open.contains(&t.key)) && at.elapsed() < STALE)
            .filter(|(t, _)| !st.in_front(t, &streaming))
            .collect();
        if quiet || cfg.show == Show::Off {
            if quiet {
                st.quiet = true;
                st.came_quiet.extend(keep.iter().filter(|(t, _)| t.waits).map(|(t, _)| t.key.clone()));
            }
            return;
        }
        while st.popped.front().is_some_and(|t| t.elapsed() >= LIMIT_WINDOW) {
            st.popped.pop_front();
        }
        st.by.retain(|_, l| {
            l.retain(|t| t.elapsed() < LIMIT_PERSON);
            !l.is_empty()
        });
        let too_soon = st.popped.back().is_some_and(|t| t.elapsed() < LIMIT_GAP);
        let full = st.popped.len() >= LIMIT_COUNT;
        if too_soon || full {
            st.queue = keep;
            return;
        }
        // A teammate named often of late waits for the next; the rest go now, together.
        let (go, wait): (Vec<_>, Vec<_>) =
            keep.drain(..).partition(|(t, _)| st.by.get(&t.from).map_or(0, VecDeque::len) < LIMIT_PERSON_COUNT);
        st.queue = wait;
        if go.is_empty() {
            return;
        }
        let things: Vec<Thing> = go.into_iter().map(|(t, _)| t).collect();
        st.popped.push_back(Instant::now());
        let mut named: Vec<&String> = things.iter().map(|t| &t.from).collect();
        named.sort();
        named.dedup();
        for from in named {
            st.by.entry(from.clone()).or_default().push_back(Instant::now());
        }
        st.shown += 1;
        drop(st);
        let (title, body) = words(&things, cfg.show, false);
        let go = if things.len() == 1 { things[0].go.clone() } else { "team".into() };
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

impl Daemon {
    /// A press on a notification: a page opens at the place it was about (`go`).
    async fn page_open_pressed(self: Arc<Self>, go: &str) {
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

/// One notification for `things`: with their words, or (`Show::Plain`) only how many, for a screen others see.
fn words(things: &[Thing], show: Show, after_quiet: bool) -> (String, String) {
    let n = things.len();
    let count = |n: usize| match n {
        1 => "Something is".to_string(),
        n => format!("{} things are", number(n)),
    };
    if show == Show::Plain {
        let title = "Huddle".to_string();
        let body = if after_quiet {
            format!("While it was quiet: {} for you on Huddle's page.", count(n).to_lowercase())
        } else {
            format!("{} for you on Huddle's page.", count(n))
        };
        return (title, body);
    }
    if n == 1 && !after_quiet {
        return (things[0].title.clone(), things[0].body.clone());
    }
    // All of one kind from one teammate (a run of messages): that, how many, and the last one's words.
    if !after_quiet && things.iter().all(|t| t.title == things[0].title) {
        let last = &things[n - 1].body;
        let body = if last.is_empty() { "On Huddle's page.".to_string() } else { format!("The last: {last}") };
        return (format!("{}, {} times", things[0].title, number(n).to_lowercase()), body);
    }
    let title = if after_quiet { "While it was quiet".to_string() } else { format!("{} things for you", number(n)) };
    // The same words from the same teammate are said once, with how many times (a flood reads as one line).
    let mut groups: Vec<(&str, usize)> = Vec::new();
    for t in things {
        match groups.iter_mut().find(|(g, _)| *g == t.title) {
            Some((_, k)) => *k += 1,
            None => groups.push((&t.title, 1)),
        }
    }
    let said: Vec<String> = groups
        .iter()
        .take(3)
        .map(|(g, k)| if *k > 1 { format!("{g}, {} times", number(*k).to_lowercase()) } else { g.to_string() })
        .collect();
    let rest: usize = groups.iter().skip(3).map(|(_, k)| k).sum();
    let mut body = said.join(". ");
    if rest > 0 {
        body.push_str(&format!(". And {} more on Huddle's page.", number(rest).to_lowercase()));
    } else {
        body.push('.');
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
    #[test]
    fn a_bunch_is_one_notification_and_plain_says_no_names() {
        let t = vec![thing("a", "bob"), thing("b", "carol"), thing("c", "bob"), thing("d", "dana")];
        let (title, body) = words(&t, Show::Words, false);
        assert_eq!(title, "Four things for you");
        assert_eq!(body, "bob wrote to you, two times. carol wrote to you. dana wrote to you.");
        let (title, body) = words(&t, Show::Plain, false);
        assert_eq!(title, "Huddle");
        assert_eq!(body, "Four things are for you on Huddle's page.");
        let (title, body) = words(&[thing("a", "bob"), thing("b", "bob")], Show::Words, false);
        assert_eq!((title.as_str(), body.as_str()), ("bob wrote to you, two times", "The last: hello"));
        assert!(!body.contains("bob"));
        let (_, body) = words(&t[..1], Show::Plain, true);
        assert_eq!(body, "While it was quiet: something is for you on Huddle's page.");
    }
}
