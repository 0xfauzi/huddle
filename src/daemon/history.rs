//! What this machine keeps of its person's own sessions for the page (`crate::history`), how it gets it, and the
//! project view and actions the page needs (`Request::View`, `Request::ViewAct`, `Request::History`).
//!
//! Where turns come from:
//! - this machine's own sessions, from their hooks: the activity event of each hook says a turn started (`prompt`),
//!   ran a tool (`tool`) or ended (`stop`); its text (the prompt, a tool's command or input, the agent's last reply)
//!   comes from the hook with a content ticket (`watchfull`), kept here;
//! - a live session hosted here (`live_emit`) or joined from here (`take_live_event`): its stream's events;
//! - a live session joined from here: its turns from before it went live, from the host's machine
//!   (`history_earlier`).
//!
//! What leaves this machine of it: a hosted live session's earlier turns, to a guest who joined it, cut as the live
//! stream is (`Daemon::take_live_earlier_ask`). Nothing else.
//!
//! Lines per turn: a snapshot of the session's work tree when the turn starts and when it ends (`crate::snapshot`).
//! The start waits for its snapshot at most `BEFORE_WAIT`; a later one leaves the turn's lines uncounted (`late`).
//!
//! Locks: `Keeper::db` is a leaf: nothing else is taken while it is held, so it can be taken under any other lock.

use super::{Daemon, log};
use crate::locks::Mutex;
use crate::{
    activity::{self, Event},
    grant::Content,
    history::{self as h, FileRow, History, SessionRow, lines},
    live,
    snapshot::Snaps,
    util,
};
use anyhow::{Result, anyhow, bail};
use std::{
    collections::{BTreeMap, BTreeSet, HashMap},
    path::{Path, PathBuf},
    sync::Arc,
    time::Duration,
};

/// How long the start of a turn waits for the snapshot before it (a choice). A later snapshot is not used.
pub(super) const BEFORE_WAIT: Duration = Duration::from_secs(2);
/// The most a snapshot may take before git is stopped (a choice).
pub(super) const SNAP_LIMIT: Duration = Duration::from_secs(60);
/// How often what is kept is pruned (a choice).
pub(super) const PRUNE_EVERY: Duration = Duration::from_secs(3600);
/// The most reading one file's change for its shape may take (a choice).
const SHAPE_WAIT: Duration = Duration::from_secs(5);
/// The most earlier turns read for who wrote a line of a whole shape (a choice: each is one diff of one file).
const WHOLE_TURNS: usize = 8;
/// Where nothing of the history is kept longer, the messages of this long ago that were never seen or answered still
/// wait for the person (a choice: a fortnight away is the longest of usual absences).
const WAITS_BACK_MS: i64 = 14 * 86_400_000;

/// Where a hook's content goes in history: its session and turn, and the tool call it is for.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct HistRef {
    pub session: String,
    pub turn: i64,
    pub call: Option<String>,
}

/// The history store, the snapshot stores, and what the live streams need to find their turns.
#[derive(Clone)]
pub(super) struct Keeper {
    pub(super) db: Arc<Mutex<History>>,
    pub(super) snaps: Arc<Mutex<Option<Arc<Snaps>>>>,
    /// A live session's turn numbers (per run) to their kept turns, by session.
    live_turns: Arc<Mutex<HashMap<(String, u64), i64>>>,
    /// A live session's last driver and people seen, for marks on change.
    live_seen: Arc<Mutex<HashMap<String, Seen>>>,
    /// A hosted live session's snapshot taken for the turn about to be written (`live_before`).
    live_before: Arc<Mutex<HashMap<String, Before>>>,
    /// The hidden files each turn's snapshot before found (`Snap::dots`), until its snapshot after: kept here only, so
    /// a turn begun before a restart says nothing of them.
    dots_before: Arc<Mutex<HashMap<i64, crate::snapshot::Dots>>>,
    /// When this Huddle started: guests of a session live before it were gone by then.
    began: i64,
}

/// A live session's driver and people, as last seen.
type Seen = (Option<String>, BTreeSet<String>);

#[derive(Debug, Clone)]
enum Before {
    Taken { store: String, tree: String, ms: i64, dots: crate::snapshot::Dots },
    Lines(&'static str),
}

impl Default for Keeper {
    fn default() -> Self {
        Keeper {
            db: Arc::new(Mutex::new(History::memory())),
            snaps: Default::default(),
            live_turns: Default::default(),
            live_seen: Default::default(),
            live_before: Default::default(),
            dots_before: Default::default(),
            began: util::now_ms(),
        }
    }
}

impl Keeper {
    pub(super) fn with<T>(&self, f: impl FnOnce(&History) -> Result<T>) -> Option<T> {
        let db = self.db.lock().unwrap();
        match f(&db) {
            Ok(v) => Some(v),
            Err(e) => {
                log(&format!("history: {e:#}"));
                None
            }
        }
    }

    fn snaps(&self) -> Option<Arc<Snaps>> {
        self.snaps.lock().unwrap().clone()
    }

    /// Takes the snapshot before `turn` in `work`, waiting for it at most `BEFORE_WAIT`.
    async fn before(&self, turn: i64, work: Option<PathBuf>) {
        let b = self.take_before(work).await;
        self.set_before(turn, b);
    }

    async fn take_before(&self, work: Option<PathBuf>) -> Before {
        let Some(work) = work else { return Before::Lines(lines::NO_GIT) };
        let Some(snaps) = self.snaps() else { return Before::Lines(lines::FAILED) };
        let task = tokio::spawn(async move { snaps.take(&work, SNAP_LIMIT).await });
        match tokio::time::timeout(BEFORE_WAIT, task).await {
            Ok(Ok(Ok(s))) => {
                Before::Taken { store: s.store, tree: s.tree, ms: s.took.as_millis() as i64, dots: s.dots }
            }
            Ok(Ok(Err(e))) => {
                log(&format!("history: snapshot failed: {e:#}"));
                Before::Lines(lines::FAILED)
            }
            Ok(Err(_)) => Before::Lines(lines::FAILED),
            // It goes on, up to its own limit; its tree is not used.
            Err(_) => Before::Lines(lines::LATE),
        }
    }

    fn set_before(&self, turn: i64, b: Before) {
        self.with(|h| match b {
            Before::Taken { store, tree, ms, dots } => {
                self.dots_before.lock().unwrap().insert(turn, dots);
                h.snap_before(turn, &store, &tree, ms)
            }
            Before::Lines(l) => h.set_lines(turn, l),
        });
    }

    /// Takes the snapshot after `turn` in the background, and counts the lines it changed.
    fn after(&self, turn: i64, work: Option<PathBuf>) {
        let Some(work) = work else { return };
        let Ok(rt) = tokio::runtime::Handle::try_current() else { return };
        let k = self.clone();
        rt.spawn(async move { k.after_now(turn, &work).await });
    }

    async fn after_now(&self, turn: i64, work: &Path) {
        let Some((store, before, state)) = self.with(|h| h.before(turn)).flatten() else { return };
        if state != lines::PENDING {
            return;
        }
        let Some(snaps) = self.snaps() else { return };
        let dots_before = self.dots_before.lock().unwrap().remove(&turn);
        let counted = async {
            let after = snaps.take(work, SNAP_LIMIT).await?;
            if after.store != store {
                bail!("the work tree's store changed");
            }
            let changed = snaps.diff(&store, &before, &after.tree, SNAP_LIMIT).await?;
            Ok::<_, anyhow::Error>((after, changed))
        };
        match counted.await {
            Ok((after, changed)) => {
                let (shown, hidden): (Vec<_>, Vec<_>) =
                    changed.into_iter().partition(|c| activity::valid_target("edit", &c.path));
                let mut files: Vec<FileRow> = shown
                    .into_iter()
                    .map(|c| FileRow {
                        path: c.path,
                        added: c.added.map(|n| n as i64),
                        removed: c.removed.map(|n| n as i64),
                        shape: None,
                        whole: None,
                    })
                    .collect();
                // The shape of each change (`live::shape_of_diff`): what a guest's page draws in place of the lines,
                // which stay here. The first files with lines, each read once, while the turn's files wait.
                for f in files.iter_mut().filter(|f| f.added.is_some()).take(live::SHAPE_FILES) {
                    match snaps.file_diff(&store, &before, &after.tree, &f.path, live::SHAPE_CONTEXT, SHAPE_WAIT).await
                    {
                        Ok(d) => {
                            f.shape = live::shape_of_diff(&d);
                            if f.shape.is_some() {
                                f.whole = self.whole_of(turn, &snaps, &store, &after.tree, &f.path, &d).await;
                            }
                        }
                        Err(e) => log(&format!("history: the shape of a change: {e:#}")),
                    }
                }
                // A hidden file made, changed or deleted (`.gitignore`): a change too, with no lines counted.
                if let Some(d) = &dots_before {
                    for path in crate::snapshot::dots_changed(d, &after.dots) {
                        if activity::valid_target("edit", &path) && !files.iter().any(|f| f.path == path) {
                            files.push(FileRow { path, added: Some(0), removed: Some(0), shape: None, whole: None });
                        }
                    }
                }
                self.with(|h| h.snap_after(turn, &after.tree, after.took.as_millis() as i64, &files, hidden.len()));
            }
            Err(e) => {
                log(&format!("history: snapshot after a turn failed: {e:#}"));
                self.with(|h| h.set_lines(turn, lines::FAILED));
            }
        }
    }

    /// The whole shape of a file after `turn` (`live::whole_shape`): what a guest's File draws. Each line kept around
    /// the change is said as written by this turn, by one of the session's turns before it (the newest of the last
    /// `WHOLE_TURNS` that changed the file and wrote a line of the same words, as the host's own File tells), or as
    /// there before. Read here, from the snapshots; only signs and numbers leave.
    async fn whole_of(
        &self,
        turn: i64,
        snaps: &Snaps,
        store: &str,
        tree: &str,
        path: &str,
        diff: &str,
    ) -> Option<String> {
        let bytes = snaps.show(store, tree, path, SHAPE_WAIT).await.ok().flatten()?;
        if bytes.contains(&0) {
            return None;
        }
        let text = String::from_utf8_lossy(&bytes).into_owned();
        let added = live::added_of(diff);
        // The session's turns before this one that changed the file, newest first, with how far back each is.
        let session = self.with(|h| h.snap_trees(turn)).flatten()?.session;
        let all = self.with(|h| h.turns(&session, 500)).unwrap_or_default();
        let at = all.iter().position(|t| t.id == turn)?;
        let mut by: HashMap<String, usize> = HashMap::new();
        let mut read = 0;
        for (k, e) in all[..at].iter().rev().enumerate() {
            if read == WHOLE_TURNS {
                break;
            }
            if !self.with(|h| h.files(e.id)).unwrap_or_default().iter().any(|x| x.path == path) {
                continue;
            }
            read += 1;
            let Some(t) = self.with(|h| h.snap_trees(e.id)).flatten() else { continue };
            let (Some(st), Some(b), Some(a)) = (t.store, t.before, t.after) else { continue };
            if st != store {
                continue;
            }
            let Ok(d) = snaps.file_diff(&st, &b, &a, path, 0, SHAPE_WAIT).await else { continue };
            for l in d.lines().filter(|l| l.starts_with('+') && !l.starts_with("+++")) {
                let w = l[1..].trim();
                if !w.is_empty() {
                    by.entry(w.to_string()).or_insert(k + 1);
                }
            }
        }
        live::whole_shape(&text, &added, &|w| by.get(w).copied())
    }

    /// Lets go of what is older than `keep_ms` (everything for 0), and of snapshots no kept turn names.
    pub(super) async fn prune(&self, keep_ms: i64) {
        let now = util::now_ms();
        self.with(|h| h.prune(now, keep_ms));
        let Some(snaps) = self.snaps() else { return };
        let Some(keep) = self.with(|h| h.trees()) else { return };
        for store in snaps.stores() {
            let trees = keep.get(&store).cloned().unwrap_or_default();
            let too_big = snaps.store_size(&store) > crate::snapshot::MAX_STORE_BYTES;
            let r = if trees.is_empty() || too_big {
                snaps.remove(&store)
            } else {
                snaps.keep_only(&store, &trees, SNAP_LIMIT).await
            };
            if let Err(e) = r {
                log(&format!("history: pruning snapshots: {e:#}"));
            }
        }
    }
}

/// An earlier turn this machine holds in memory for its live join, as the view shows a kept one. Its id is the host's,
/// negated: no turn kept here has it, and it names nothing on this machine.
fn held_turn(session: &str, t: &live::EarlierTurn) -> h::TurnFull {
    h::TurnFull {
        turn: h::Turn {
            id: -t.id.abs(),
            session: session.to_string(),
            source: t.source.clone(),
            by: t.by.clone(),
            suggested_by: t.suggested_by.clone(),
            changed: t.changed,
            started_at: t.at,
            ended_at: t.end,
            how: t.how.clone(),
            prompt: (!t.prompt.is_empty()).then(|| t.prompt.clone()),
            woke: false,
            reply: (!t.reply.is_empty()).then(|| t.reply.clone()),
            lines: if t.lines.is_empty() { lines::REMOTE.into() } else { t.lines.clone() },
            snap_ms: None,
            hidden_files: t.hidden_files,
            more_files: t.more_files,
            more_tools: t.more_tools,
            stopped: t.stopped.clone(),
        },
        tools: t
            .tools
            .iter()
            .enumerate()
            .map(|(i, x)| h::ToolRow {
                call: format!("earlier-{i}"),
                name: x.name.clone(),
                shown: Some(x.shown.clone()),
                ok: x.ok,
                at: t.at,
            })
            .collect(),
        requests: Vec::new(),
        files: t
            .files
            .iter()
            .map(|f| FileRow {
                path: f.path.clone(),
                added: f.added,
                removed: f.removed,
                shape: live::shape_join(f.shape.as_deref(), f.at.as_deref()),
                whole: f.whole.as_deref().and_then(live::whole_clean),
            })
            .collect(),
    }
}

/// The work tree of a folder: the git repository it is in, unless that is the home folder or above it.
/// The branch a checkout is on, from its HEAD file (no git process): None when HEAD is detached or cannot be read.
pub(super) fn head_branch(work: &Path) -> Option<String> {
    let mut git = work.join(".git");
    if git.is_file() {
        // A worktree: `.git` names the folder that holds its HEAD.
        let t = std::fs::read_to_string(&git).ok()?;
        git = work.join(t.trim().strip_prefix("gitdir:")?.trim());
    }
    let head = std::fs::read_to_string(git.join("HEAD")).ok()?;
    let b = head.trim().strip_prefix("ref: refs/heads/")?;
    (!b.is_empty() && b.len() <= 200 && !b.chars().any(char::is_control)).then(|| b.to_string())
}

fn work_of(cwd: Option<&str>) -> Option<PathBuf> {
    activity::repo_root(Path::new(cwd?))
}

impl Daemon {
    pub(super) fn history_on(&self) -> bool {
        self.cfg().history.keep_days > 0
    }

    /// A hook event of this machine's own session, kept as part of a turn. Returns where its content goes, when the
    /// hook should hand it over.
    pub(super) async fn history_hook(
        self: &Arc<Self>,
        e: &Event,
        cwd: Option<&str>,
        call: Option<String>,
        failed: Option<bool>,
    ) -> Option<HistRef> {
        if !self.history_on() || e.origin != self.key.public().to_string() || self.is_live(&e.ev.session) {
            return None;
        }
        let k = &self.hist;
        let session = e.ev.session.clone();
        let row = SessionRow {
            session: session.clone(),
            role: "own".into(),
            host: self.person.clone(),
            label: e.ev.label.clone(),
            agent: e.ev.agent.clone(),
            repo: e.ev.repo.clone(),
            first_at: e.ev.at,
            last_at: e.ev.at,
        };
        k.with(|h| h.session(&row))?;
        let work = work_of(cwd);
        match e.ev.kind.as_str() {
            "prompt" => {
                let prev = k.with(|h| h.open_turn(&session)).flatten();
                let start = if work.is_some() { lines::PENDING } else { lines::NO_GIT };
                let turn = k.with(|h| h.turn_start(&session, "own", Some(&self.person), None, e.ev.at, None, start))?;
                if let Some(b) = work.as_deref().and_then(head_branch) {
                    k.with(|h| h.set_branch(turn, &b));
                }
                if work.is_some() {
                    k.before(turn, work.clone()).await;
                }
                // A turn that never said it ended (stopped with Esc, say): it ended when this one started, and this
                // one's snapshot before is its snapshot after.
                if let Some(p) = prev.filter(|p| *p != turn) {
                    k.with(|h| h.turn_end(p, e.ev.at, "stopped"));
                    k.after(p, work);
                }
                Some(HistRef { session, turn, call: None })
            }
            "tool" => {
                let turn = match k.with(|h| h.open_turn(&session)).flatten() {
                    Some(t) => t,
                    None => k.with(|h| h.turn_start(&session, "own", None, None, e.ev.at, None, lines::UNKNOWN))?,
                };
                let id = call.unwrap_or_else(|| format!("seq-{}", e.ev.seq));
                let ok = failed.map(|f| !f);
                let name = e.ev.tool.clone().unwrap_or_default();
                k.with(|h| h.tool(turn, &id, &name, None, ok, e.ev.at));
                Some(HistRef { session, turn, call: Some(id) })
            }
            "stop" => {
                let turn = k.with(|h| h.open_turn(&session)).flatten()?;
                k.with(|h| h.turn_end(turn, e.ev.at, "done"));
                k.after(turn, work);
                Some(HistRef { session, turn, call: None })
            }
            "end" => {
                if let Some(turn) = k.with(|h| h.open_turn(&session)).flatten() {
                    k.with(|h| h.turn_end(turn, e.ev.at, "ended"));
                    k.after(turn, work);
                }
                None
            }
            _ => None,
        }
    }

    /// A hook's content for a turn kept here: the prompt, a tool's command or input, the agent's last reply.
    pub(super) fn history_content(&self, r: &HistRef, kind: &str, c: &Content) {
        if !self.history_on() {
            return;
        }
        self.hist.with(|h| {
            match kind {
                "prompt" => {
                    if let Some(p) = &c.prompt {
                        h.set_prompt(r.turn, p)?;
                    }
                }
                "tool" => {
                    if let Some(call) = &r.call {
                        let shown = c.command.clone().or_else(|| c.input.as_deref().map(tool_words));
                        if let Some(s) = shown {
                            h.tool_shown(r.turn, call, &s)?;
                        }
                    }
                }
                "stop" => {
                    if let Some(reply) = &c.reply {
                        h.set_reply(r.turn, reply)?;
                    }
                }
                _ => {}
            }
            Ok(())
        });
    }

    /// A hosted live session's snapshot for the turn about to be written: taken before it is written, waited for at
    /// most `BEFORE_WAIT`.
    pub(super) async fn live_history_before(&self, session: &str, folder: &str) {
        if !self.history_on() {
            return;
        }
        let b = self.hist.take_before(work_of(Some(folder))).await;
        self.hist.live_before.lock().unwrap().insert(session.to_string(), b);
    }

    /// An event of a live session this person is in: hosted here (`host` None) or joined from here (`host` the host).
    pub(super) fn history_live(
        &self,
        session: &str,
        host: Option<&str>,
        folder: Option<&str>,
        at: i64,
        ev: &live::Event,
    ) {
        if !self.history_on() {
            return;
        }
        let k = &self.hist;
        let role = if host.is_some() { "guest" } else { "host" };
        // A joined session never adds to one of this person's own that has the same id, nor to another host's.
        if let Some(host) = host
            && let Some((was, by)) = k.with(|h| h.role(session)).flatten()
            && (was != "guest" || by != host)
        {
            return;
        }
        let turn_of = |n: u64| k.live_turns.lock().unwrap().get(&(session.to_string(), n)).copied();
        match ev {
            live::Event::Info { info } => {
                let row = SessionRow {
                    session: session.to_string(),
                    role: role.into(),
                    host: host.unwrap_or(&self.person).to_string(),
                    label: info.label.clone(),
                    agent: info.agent.clone(),
                    repo: info.repo.clone(),
                    first_at: at,
                    last_at: at,
                };
                // (read before this view moves it on)
                let seen_last = k.with(|h| h.last_at(session)).flatten();
                k.with(|h| h.session(&row));
                let people: BTreeSet<String> = info.people.iter().map(|p| p.name.clone()).collect();
                // The first view of this session since Huddle started here: who the kept marks say is in it. A session
                // that goes live again after a restart has lost the guests it had (their joins ended with the old
                // Huddle), and they leave here, or the day would show them in it still.
                let first = !k.live_seen.lock().unwrap().contains_key(session);
                let kept = if !first {
                    None
                } else {
                    k.with(|h| h.marks(session)).map(|ms| {
                        let mut inn = BTreeSet::new();
                        for m in ms {
                            match m.kind.as_str() {
                                "joined" => {
                                    inn.insert(m.person);
                                }
                                "left" => {
                                    inn.remove(&m.person);
                                }
                                _ => {}
                            }
                        }
                        inn
                    })
                };
                let mut seen = k.live_seen.lock().unwrap();
                let (driver, before) =
                    seen.entry(session.to_string()).or_insert_with(|| (None, kept.unwrap_or_default()));
                let mut marks = Vec::new();
                if *driver != info.driver {
                    marks.push(("driver", info.driver.clone().unwrap_or_default()));
                    *driver = info.driver.clone();
                }
                for p in people.difference(before) {
                    marks.push(("joined", p.clone()));
                }
                for p in before.difference(&people) {
                    marks.push(("left", p.clone()));
                }
                *before = people;
                drop(seen);
                // Those lost to a restart left when the Huddle before this one stopped, at the latest: what it last saw
                // of the session then, not when this one started (a computer off for the night left in the night).
                let left_at = if first { seen_last.unwrap_or(k.began).min(k.began).min(at) } else { at };
                k.with(|h| {
                    marks.iter().try_for_each(|(kind, person)| {
                        h.mark(session, if *kind == "left" { left_at } else { at }, kind, person)
                    })
                });
            }
            live::Event::TurnStarted { turn, source, by, suggested_by, changed, at, text } => {
                let b = if host.is_some() {
                    Before::Lines(lines::REMOTE)
                } else {
                    k.live_before.lock().unwrap().remove(session).unwrap_or(Before::Lines(lines::UNKNOWN))
                };
                let start = match &b {
                    Before::Taken { .. } => lines::PENDING,
                    Before::Lines(l) => l,
                };
                let prompt = (!text.is_empty()).then_some(text.as_str());
                let row = SessionRow {
                    session: session.to_string(),
                    role: role.into(),
                    host: host.unwrap_or(&self.person).to_string(),
                    label: String::new(),
                    agent: String::new(),
                    repo: None,
                    first_at: *at,
                    last_at: *at,
                };
                k.with(|h| h.session(&row));
                let Some(id) = k.with(|h| {
                    let id =
                        h.turn_start(session, source, by.as_deref(), suggested_by.as_deref(), *at, prompt, start)?;
                    if *changed {
                        h.turn_changed(id)?;
                    }
                    Ok(id)
                }) else {
                    return;
                };
                if matches!(b, Before::Taken { .. }) {
                    k.set_before(id, b);
                }
                k.live_turns.lock().unwrap().insert((session.to_string(), *turn), id);
            }
            live::Event::Text { turn, text } => {
                if let Some(id) = turn_of(*turn) {
                    k.with(|h| h.set_reply(id, text));
                }
            }
            live::Event::Tool { turn, call, name, input } => {
                if let Some(id) = turn_of(*turn) {
                    k.with(|h| h.tool(id, call, name, Some(input), None, at));
                }
            }
            live::Event::ToolDone { call, error, .. } => {
                k.with(|h| h.tool_done(session, call, !error));
            }
            live::Event::Ask { request, kind, tool, shown, turn, .. } => {
                if let Some(id) = turn_of(*turn) {
                    k.with(|h| h.request(id, request, kind, tool, shown, at));
                }
            }
            live::Event::Answered { request, outcome, by } => {
                k.with(|h| h.answered(session, request, outcome, by, at));
            }
            // A call the project's rule held and no approver allowed: kept with its call, so that a Session page read
            // later says it was not run, and who refused it, where the call alone would read "Failed".
            live::Event::GateSettled { request, outcome, by } if outcome != "approved" => {
                k.with(|h| h.gate_refused(session, request, by.as_deref().unwrap_or(""), at));
            }
            // A joined session's turn: its changed files, as the host's machine counted them.
            live::Event::Notice { kind, turn: Some(turn), files, .. } if kind == "files" && host.is_some() => {
                if let Some(id) = turn_of(*turn) {
                    let rows: Vec<FileRow> = files
                        .iter()
                        .map(|f| FileRow {
                            path: f.path.clone(),
                            added: f.added,
                            removed: f.removed,
                            shape: live::shape_join(f.shape.as_deref(), f.at.as_deref()),
                            whole: f.whole.as_deref().and_then(live::whole_clean),
                        })
                        .collect();
                    k.with(|h| h.guest_files(id, &rows));
                }
            }
            // A decision a person wrote down (`decide.rs`), kept with who wrote it.
            live::Event::Notice { kind, text, .. } if kind == "decided" => {
                if let Some((by, words)) = super::decide::decided_parts(text) {
                    k.with(|h| h.note(session, at, "decided", by, words));
                }
            }
            // The wheel came back while a guest's turn ran, and that turn was stopped for it: why, as the turn's.
            live::Event::Notice { kind, turn: Some(turn), text, .. } if kind == "driver" => {
                if let Some(id) = turn_of(*turn) {
                    k.with(|h| h.turn_stopped(id, &stop_reason(text)));
                }
            }
            live::Event::TurnEnded { turn, how } => {
                if let Some(id) = turn_of(*turn) {
                    k.with(|h| h.turn_end(id, at, how));
                    if host.is_none() {
                        k.after(id, work_of(folder));
                    }
                }
            }
            // The end, as the host's Huddle says it, or for a guest its own leaving (or the host's machine saying it is
            // no longer in it): whoever was still in it leaves then, as far as this record goes, and the kept session
            // lasts to then. Both sides keep the same moment, so the host's Team and the guest's say the same
            // "together, 20:45 to 20:51": the guest's record ended at the last event it saw, which can be a minute
            // earlier.
            // (Only a session seen here: what never showed is not made a row with no name.)
            live::Event::Ended { .. } => {
                let gone: Option<Vec<String>> = k
                    .live_seen
                    .lock()
                    .unwrap()
                    .get_mut(session)
                    .map(|(_, before)| std::mem::take(before).into_iter().collect());
                if let Some(gone) = gone {
                    let row = SessionRow {
                        session: session.to_string(),
                        role: role.into(),
                        host: host.unwrap_or(&self.person).to_string(),
                        label: String::new(),
                        agent: String::new(),
                        repo: None,
                        first_at: at,
                        last_at: at,
                    };
                    k.with(|h| h.session(&row));
                    k.with(|h| gone.iter().try_for_each(|p| h.mark(session, at, "left", p)));
                }
            }
            _ => {}
        }
    }

    /// The changed files of turn `turn` of the live session `session` hosted here: `None` while its snapshot after is
    /// still being counted, `Some(None)` when it will not be (none kept, history off, not counted).
    pub(super) fn live_turn_files(&self, session: &str, turn: u64) -> Option<Option<Vec<FileRow>>> {
        let k = &self.hist;
        let Some(id) = k.live_turns.lock().unwrap().get(&(session.to_string(), turn)).copied() else {
            return Some(None);
        };
        let Some(t) = k.with(|h| h.turn(id)).flatten() else { return Some(None) };
        if t.lines == lines::PENDING {
            return None;
        }
        if t.lines != lines::COUNTED {
            return Some(None);
        }
        Some(k.with(|h| h.files(id)))
    }

    /// How many turns of `session` this machine keeps that started before `started_before`: what people who join
    /// a live session of it are sent (`live::Earlier`).
    pub(super) fn earlier_kept(&self, session: &str, started_before: i64) -> i64 {
        if !self.history_on() {
            return 0;
        }
        self.hist.with(|h| h.earlier_count(session, started_before, None)).unwrap_or(0)
    }

    /// One page of those turns, with a host id in the open range (`after`, `before`), newest first, as kept (not yet
    /// held to what a guest may see): at most `limit`, and whether more of the range remain. The number of the
    /// whole set's turns with an id at least the oldest here comes too, for the cap.
    pub(super) fn earlier_rows(
        &self,
        session: &str,
        started_before: i64,
        after: Option<i64>,
        before: Option<i64>,
        limit: usize,
    ) -> (Vec<live::EarlierTurn>, bool) {
        self.hist
            .with(|h| {
                let turns = h.earlier_turns(session, started_before, after, before, limit + 1)?;
                let more = turns.len() > limit;
                let mut out = Vec::new();
                for t in turns.into_iter().take(limit) {
                    let tools = h.tools(t.id)?;
                    let files = h.files(t.id)?;
                    out.push(live::EarlierTurn {
                        id: t.id,
                        source: t.source,
                        by: t.by,
                        suggested_by: t.suggested_by,
                        changed: t.changed,
                        at: t.started_at,
                        end: t.ended_at,
                        how: t.how,
                        stopped: t.stopped,
                        prompt: t.prompt.unwrap_or_default(),
                        reply: t.reply.unwrap_or_default(),
                        tools: tools
                            .into_iter()
                            .map(|x| live::EarlierTool { name: x.name, shown: x.shown.unwrap_or_default(), ok: x.ok })
                            .collect(),
                        more_tools: t.more_tools,
                        lines: t.lines,
                        files: files
                            .into_iter()
                            .map(|f| live::EarlierFile {
                                path: f.path,
                                added: f.added,
                                removed: f.removed,
                                shape: f.shape,
                                at: None,
                                whole: f.whole,
                            })
                            .collect(),
                        hidden_files: t.hidden_files,
                        more_files: t.more_files,
                    });
                }
                Ok((out, more))
            })
            .unwrap_or_default()
    }

    /// How many turns of the set (`session`, before `started_before`) have an id of at least `from`.
    pub(super) fn earlier_rank(&self, session: &str, started_before: i64, from: i64) -> i64 {
        self.hist.with(|h| h.earlier_count(session, started_before, Some(from))).unwrap_or(0)
    }

    /// Earlier turns of a session joined from here, as its host's machine sent them: kept like the rest of the
    /// session, under this machine's own history setting.
    pub(super) fn history_earlier(
        &self,
        session: &str,
        host: &str,
        info: Option<&live::Info>,
        turns: &[live::EarlierTurn],
    ) {
        if !self.history_on() || turns.is_empty() {
            return;
        }
        let k = &self.hist;
        // A joined session never adds to one of this person's own that has the same id, nor to another host's.
        if let Some((was, by)) = k.with(|h| h.role(session)).flatten()
            && (was != "guest" || by != host)
        {
            return;
        }
        let first = turns.iter().map(|t| t.at).min().unwrap_or_default();
        let row = SessionRow {
            session: session.to_string(),
            role: "guest".into(),
            host: host.to_string(),
            label: info.map(|i| i.label.clone()).unwrap_or_default(),
            agent: info.map(|i| i.agent.clone()).unwrap_or_default(),
            repo: info.and_then(|i| i.repo.clone()),
            first_at: first,
            last_at: first,
        };
        k.with(|h| {
            h.session(&row)?;
            h.session_began(session, first)?;
            for t in turns {
                h.earlier_turn(session, t)?;
            }
            Ok(())
        });
    }

    /// `huddle history`: what is kept, or (`clear`) deletes it all now.
    pub(super) async fn history_info(&self, clear: bool) -> Result<h::Stats> {
        if clear {
            self.hist.with(|h| h.clear());
            if let Some(s) = self.hist.snaps() {
                s.remove_all()?;
            }
            self.inner.lock().unwrap().store.mail_prune(util::now_ms(), 0)?;
        } else if self.cfg().warning().is_none() || self.cfg().history.keep_days > 0 {
            self.hist.prune(self.cfg().history.keep_ms()).await;
        }
        let mut st = self.hist.with(|h| h.stats()).ok_or_else(|| anyhow!("history could not be read"))?;
        st.keep_days = self.cfg().history.keep_days.min(crate::config::MAX_HISTORY_DAYS);
        st.snapshot_bytes = self.hist.snaps().map_or(0, |s| s.size());
        st.messages = self.inner.lock().unwrap().store.mail_kept_count()?;
        Ok(st)
    }

    /// Prunes history and the mail kept for it now and then, while the daemon runs.
    pub(super) async fn history_prune_loop(self: Arc<Self>) {
        // Settings that can't be read keep nothing new, and delete nothing either: a typo is not a request to delete.
        if self.cfg().warning().is_some() && self.cfg().history.keep_days == 0 {
            return log("history: settings could not be read, so nothing is kept now and nothing kept is deleted");
        }
        loop {
            self.hist.prune(self.cfg().history.keep_ms()).await;
            let r = self.inner.lock().unwrap().store.mail_prune(util::now_ms(), self.cfg().history.keep_ms());
            if let Err(e) = r {
                log(&format!("history: pruning kept mail: {e:#}"));
            }
            tokio::time::sleep(PRUNE_EVERY).await;
        }
    }

    // The project view.

    /// The project view for this machine's person: sessions from `since` (default: the start of today here) to
    /// `until` (default: now); `session` asks for one session in full, which must be one this person is in.
    pub(super) fn view(&self, since: Option<i64>, until: Option<i64>, session: Option<String>) -> Result<h::View> {
        let now = util::now_ms();
        let until = until.unwrap_or(now + 1);
        // The page says where its day starts; without it, the last 24 hours (a choice).
        let since = since.unwrap_or(now - 86_400_000);
        if since >= until {
            bail!("the period is empty");
        }
        let keep_ms = self.cfg().history.keep_ms();
        let team = self.team_state();
        let me = self.key.public().to_string();
        let scope = team.as_ref().map(|t| t.scope(&self.key.public()));
        let machines = self.machines();
        let online: BTreeMap<String, bool> =
            machines.iter().map(|m| (m.endpoint.clone(), m.online || m.is_me)).collect();

        // Projects, people, and what each may do.
        let grants = self.grants_list(true).unwrap_or_default();
        let mut projects = Vec::new();
        for p in self.projects().unwrap_or_default() {
            let mut people = Vec::new();
            for (person, ms) in &p.people {
                let may = grants
                    .iter()
                    .filter(|g| g.state == crate::proto::GrantState::Live && g.project == p.name)
                    .filter(|g| &g.grantee == person)
                    .map(|g| h::May {
                        right: g.right.clone(),
                        words: match g.right.as_str() {
                            "drive" => "can drive",
                            "watch-full" => "can watch in full and suggest",
                            "approve" => "can approve",
                            _ => "can use a right this engine does not know",
                        }
                        .into(),
                        grantor: g.grantor.clone(),
                        grantee: g.grantee.clone(),
                        grant: g.id.clone(),
                        session: g.label.clone().or(g.session.clone()),
                        until: g.expires_at,
                        mine: g.mine,
                    })
                    .collect();
                let on =
                    machines.iter().any(|m| &m.person == person && (m.online || m.is_me) && ms.contains(&m.machine));
                people.push(h::PersonView {
                    name: person.clone(),
                    me: person == &self.person,
                    online: on,
                    machines: ms.clone(),
                    may,
                });
            }
            projects.push(h::ProjectView {
                id: p.id.clone(),
                name: p.name.clone(),
                repos: p.repos.clone(),
                mine: p.mine,
                live_others: 0,
                people,
            });
        }

        // Sessions: what the activity log holds (all of the team's that reach this machine), and those kept here.
        let (events, earlier_events, overlaps, messages, held) = {
            let g = self.inner.lock().unwrap();
            let events = g.store.activity_range(since, Some(until))?;
            let earlier_from = if keep_ms > 0 { now - keep_ms } else { since - 7 * 86_400_000 };
            // For one session, only its own: a page opens a session with this, and reading all that is kept made it wait
            // (150 ms with 40,000 events here).
            let earlier = g.store.activity_range_of(earlier_from.min(since), Some(since), session.as_deref())?;
            let overlaps = g.store.overlap_range(since, Some(until))?;
            let messages = g.store.mail_kept(since, until, 2000)?;
            // What waits for the person is chosen by "not seen and not answered", never by the day it was written: what
            // came before the period may still wait (a message of last night, read in the morning).
            let wait_from = now - if keep_ms > 0 { keep_ms } else { WAITS_BACK_MS };
            let older = if wait_from < since { g.store.mail_may_wait(wait_from, since, 200)? } else { Vec::new() };
            let held = g.store.held()?;
            (events, earlier, overlaps, (messages, older), held)
        };
        let (messages, older) = messages;
        let doing = self.local_doing();
        // By machine and session: an id is the origin's own, so another machine's events never join a session of
        // this person's that has the same id.
        let mut by_session: BTreeMap<(String, String), Vec<&Event>> = BTreeMap::new();
        for e in &events {
            by_session.entry((e.origin.clone(), e.ev.session.clone())).or_default().push(e);
        }
        // A day does not end at midnight: a session that is open now belongs to it, also when it has done nothing in it
        // yet. Open is what its own machine says (its sessions here, a teammate's presence), never how long it is quiet.
        if until >= now {
            let mut open: BTreeMap<(String, String), Vec<&Event>> =
                self.open_sessions().into_iter().filter(|k| !by_session.contains_key(k)).map(|k| (k, vec![])).collect();
            for e in &earlier_events {
                if let Some(evs) = open.get_mut(&(e.origin.clone(), e.ev.session.clone())) {
                    evs.push(e);
                }
            }
            by_session.extend(open.into_iter().filter(|(_, evs)| !evs.is_empty() && !ended(evs)));
        }
        let kept = self.hist.with(|h| h.sessions_between(since, until)).unwrap_or_default();
        let live_ids = self.live_running_ids();
        let mut hosted_ids = self.hosting_ids();
        hosted_ids.extend(self.remote_hosted_ids());
        let mut turns_ids: std::collections::HashSet<String> = self.live_run_ids().into_iter().collect();
        turns_ids.extend(self.remote_turns_only_ids());
        let (waits, waits_here) = (self.remote_waits(), self.approval_waits());
        let theirs_now = self.remote_states();
        let states = self.local_states();
        let held_now = self.intents_by_activity(&self.intent_holders());
        let told = self.told_open();
        let mut sessions = Vec::new();
        let bucket_ms = ((until.min(now) - since) / 96).max(60_000);
        let mut ids: Vec<(String, String)> = by_session.keys().cloned().collect();
        for k in &kept {
            if !by_session.keys().any(|(_, id)| id == &k.session) {
                ids.push((String::new(), k.session.clone()));
            }
        }
        for (origin_key, id) in ids {
            let evs = by_session.get(&(origin_key.clone(), id.clone())).cloned().unwrap_or_default();
            // Who and where: the activity log's, which trusts the roster; else what was kept here.
            let (person, machine, origin) = match evs.first() {
                Some(e) => (e.person.clone(), self.machine_name(team.as_ref(), &e.origin), e.origin.clone()),
                None => (
                    kept.iter().find(|k| k.session == id).map(|r| r.host.clone()).unwrap_or_default(),
                    String::new(),
                    String::new(),
                ),
            };
            // How this person is in it: only where the session kept here is this one (this machine's own, or the host's
            // whose session they joined).
            let kept_role = self.hist.with(|h| h.role(&id)).flatten();
            let role = kept_role
                .filter(|(role, host)| {
                    origin.is_empty() || if role == "guest" { host == &person && origin != me } else { origin == me }
                })
                .map(|r| r.0);
            let row = kept.iter().find(|k| k.session == id).filter(|_| role.is_some());
            let last = evs.last();
            let start = evs.first().map(|e| e.ev.at).or(row.map(|r| r.first_at)).unwrap_or(since);
            let ended = ended(&evs)
                || last.is_some_and(|e| {
                    told.get(&origin).is_some_and(|t| t.gone(&e.ev.session, &e.ev.label, &e.ev.agent, e.ev.at, now))
                });
            let mut activity: BTreeMap<i64, u32> = BTreeMap::new();
            let mut minutes: BTreeMap<i64, u32> = BTreeMap::new();
            let mut files: Vec<String> = Vec::new();
            for e in &evs {
                *activity.entry((e.ev.at - start) / bucket_ms).or_default() += 1;
                *minutes.entry((e.ev.at - start) / 60_000).or_default() += 1;
                if matches!(e.ev.class.as_deref(), Some("edit" | "write"))
                    && let Some(t) = &e.ev.target
                    && !files.contains(t)
                {
                    files.insert(0, t.clone());
                }
            }
            files.truncate(20);
            let also_changing: Vec<String> = overlaps
                .iter()
                .filter(|o| o.a.session == id || o.b.session == id)
                .map(|o| o.target.clone())
                .collect::<BTreeSet<_>>()
                .into_iter()
                .collect();
            let overlap_refs: Vec<h::OverlapRef> = overlaps
                .iter()
                .filter_map(|o| {
                    let other = if o.a.session == id && o.a.origin == origin {
                        &o.b
                    } else if o.b.session == id && o.b.origin == origin {
                        &o.a
                    } else {
                        return None;
                    };
                    let visible = other.person == self.person
                        || other
                            .origin
                            .parse::<iroh::EndpointId>()
                            .ok()
                            .is_some_and(|e| scope.as_ref().is_some_and(|s| s.covers(Some(o.repo.as_str()), &e)));
                    visible.then(|| h::OverlapRef {
                        file: o.target.clone(),
                        session: other.session.clone(),
                        person: other.person.clone(),
                        at: o.at,
                    })
                })
                .take(50)
                .collect();
            let live = live_ids.contains(&id);
            let hosted = hosted_ids.contains(&id);
            let far = theirs_now.get(&id).filter(|_| origin != me);
            let status = if origin == me { doing.get(&id).cloned() } else { far.and_then(|f| f.1.clone()) };
            let state = if ended {
                None
            } else if origin == me {
                states.get(&id).cloned()
            } else {
                far.and_then(|f| f.0.clone())
            };
            let mut sv = h::SessionView {
                id: id.clone(),
                label: last.map(|e| e.ev.label.clone()).or(row.map(|r| r.label.clone())).unwrap_or_default(),
                person: person.clone(),
                machine,
                agent: last.map(|e| e.ev.agent.clone()).or(row.map(|r| r.agent.clone())).unwrap_or_default(),
                repo: last.and_then(|e| e.ev.repo.clone()).or(row.and_then(|r| r.repo.clone())),
                branch: None,
                projects: Vec::new(),
                role: role.clone(),
                mine: person == self.person,
                start,
                end: if ended || !online.get(&origin).copied().unwrap_or(origin == me) {
                    last.map(|e| e.ev.at)
                } else {
                    None
                },
                last_at: last.map(|e| e.ev.at).or(row.map(|r| r.last_at)).unwrap_or(start),
                online: online.get(&origin).copied().unwrap_or(false) || origin == me,
                live,
                hosted,
                state,
                turns_only: turns_ids.contains(&id),
                waits: waits
                    .get(&id)
                    .cloned()
                    .or_else(|| if person == self.person { waits_here.get(&id).cloned() } else { None }),
                line: status.map(|s| h::Line { kind: "status".into(), text: s }),
                bucket_ms,
                activity: activity.into_iter().collect(),
                minutes: minutes.into_iter().collect(),
                files,
                also_changing,
                overlaps: overlap_refs,
                intents: held_now
                    .get(&id)
                    .map(|(held, branch)| super::intent::refs(held, branch.as_ref(), &person, &events))
                    .unwrap_or_default(),
                messages: 0,
                strand: None,
            };
            if let Some(repo) = &sv.repo
                && let Some(t) = &team
            {
                sv.projects = t.projects().iter().filter(|p| p.repos.contains(repo)).map(|p| p.name.clone()).collect();
            }
            // Only for a session this person is in: its turns, drivers and latest prompt.
            if role.is_some() {
                let strand = self.hist.with(|h| {
                    let turns = h.turns(&id, h::MAX_BRIEF)?;
                    let total = h.turn_count(&id)?;
                    let marks = h.marks(&id)?;
                    let mut briefs = Vec::new();
                    for t in &turns {
                        let fs = h.files(t.id)?;
                        let (tools, failed) = h.tool_counts(t.id)?;
                        briefs.push(h::TurnBrief {
                            id: t.id,
                            source: t.source.clone(),
                            by: t.by.clone(),
                            suggested_by: t.suggested_by.clone(),
                            changed: t.changed,
                            at: t.started_at,
                            end: t.ended_at,
                            how: t.how.clone(),
                            lines: t.lines.clone(),
                            files: fs.len() as i64 + t.hidden_files + t.more_files,
                            added: fs.iter().filter_map(|f| f.added).sum(),
                            removed: fs.iter().filter_map(|f| f.removed).sum(),
                            tools,
                            failed,
                        });
                    }
                    let drivers: Vec<(i64, Option<String>)> = marks
                        .iter()
                        .filter(|m| m.kind == "driver")
                        .map(|m| (m.at, (!m.person.is_empty()).then(|| m.person.clone())))
                        .collect();
                    // What a person asked last says what it does; what its own program told it since does not.
                    let said = |t: &h::Turn| t.prompt.clone().map(|p| (t.started_at, p));
                    let latest = turns.iter().rev().filter(|t| !t.woke).find_map(said);
                    let latest = latest.or_else(|| turns.iter().rev().find_map(said));
                    let asks = asks_of(&turns, &drivers);
                    Ok((
                        h::Strand { drivers, marks, turns: briefs, older_turns: total - turns.len() as i64, asks },
                        latest,
                    ))
                });
                // A guest keeps the turns of the time they were in it: when the host has given it a prompt since,
                // the last one kept here is not what it does now, and the line falls back to what it changed.
                // The host's prompt for that kept turn is the one nearest its start (two clocks, so within 30 s): one
                // after it is newer. With none near, one more than 30 s later is.
                let prompts: Vec<i64> = evs.iter().filter(|e| e.ev.kind == "prompt").map(|e| e.ev.at).collect();
                let moved_on = |at: i64| match prompts.iter().copied().min_by_key(|p| (p - at).abs()) {
                    Some(near) if (near - at).abs() <= 30_000 => prompts.iter().any(|p| *p > near),
                    _ => prompts.iter().any(|p| *p > at + 30_000),
                };
                if let Some((strand, latest)) = strand {
                    if sv.line.is_none()
                        && let Some((at, p)) = latest
                        && !(role.as_deref() == Some("guest") && moved_on(at))
                    {
                        sv.line = Some(h::Line {
                            kind: "prompt".into(),
                            text: util::one_line(&crate::doing::unframed(&p), 200),
                        });
                    }
                    sv.strand = Some(strand);
                }
            }
            if sv.line.is_none() && !sv.files.is_empty() {
                sv.line = Some(h::Line {
                    kind: "files".into(),
                    text: sv.files.iter().take(3).cloned().collect::<Vec<_>>().join(", "),
                });
            }
            sessions.push(sv);
        }
        for p in &mut projects {
            p.live_others =
                sessions.iter().filter(|s| s.live && s.person != self.person && s.projects.contains(&p.name)).count()
                    as u32;
        }

        // Earlier days: each session briefly.
        let mut earlier: BTreeMap<String, h::Earlier> = BTreeMap::new();
        for e in &earlier_events {
            let x = earlier.entry(e.ev.session.clone()).or_insert_with(|| h::Earlier {
                id: e.ev.session.clone(),
                person: e.person.clone(),
                start: e.ev.at,
                ..Default::default()
            });
            x.label = e.ev.label.clone();
            x.agent = e.ev.agent.clone();
            x.end = e.ev.at;
            if x.projects.is_empty()
                && let (Some(repo), Some(t)) = (&e.ev.repo, &team)
            {
                x.projects = t.projects().iter().filter(|p| p.repos.contains(repo)).map(|p| p.name.clone()).collect();
            }
            // The files it changed, the first three, as today's sessions say them ("files": joined by ", ").
            if matches!(e.ev.class.as_deref(), Some("edit" | "write"))
                && let Some(t) = &e.ev.target
            {
                let mut fs: Vec<String> = x
                    .line
                    .as_ref()
                    .filter(|l| l.kind == "files")
                    .map(|l| l.text.split(", ").map(String::from).collect())
                    .unwrap_or_default();
                if fs.len() < 3 && !fs.contains(t) {
                    fs.push(t.clone());
                }
                x.line = Some(h::Line { kind: "files".into(), text: fs.join(", ") });
            }
        }
        let mut earlier: Vec<h::Earlier> = earlier.into_values().collect();
        for x in &mut earlier {
            x.role = self.hist.with(|h| h.role(&x.id)).flatten().map(|r| r.0);
        }
        earlier.sort_by_key(|x| std::cmp::Reverse(x.end));
        earlier.truncate(500);

        // Messages of this person's sessions, with the sessions they are of where known.
        let names = self.session_ids_by_address();
        let theirs = self.remote_activity_ids();
        let mut messages = messages;
        self.page_messages_more(&mut messages);
        // As kept when it went; else the sessions running now by that name, this machine's own or a teammate's that
        // this machine is told of and holds the activity of.
        let now_called = |a: &str| {
            let a = crate::render::without_machine(a);
            names.get(a).or_else(|| theirs.get(a)).cloned()
        };
        let named = |messages: Vec<h::MessageView>| -> Vec<h::MessageView> {
            messages
                .into_iter()
                .map(|mut m| {
                    m.from_session = m.from_session.take().or_else(|| now_called(&m.from));
                    m.to_session = m.to_session.take().or_else(|| now_called(&m.to));
                    m
                })
                .collect()
        };
        let messages = named(messages);
        let mut older = older;
        self.page_messages_more(&mut older);
        let older = named(older);
        for s in &mut sessions {
            s.messages = messages
                .iter()
                .filter(|m| m.from_session.as_deref() == Some(&s.id) || m.to_session.as_deref() == Some(&s.id))
                .count() as u32;
        }

        // What waits for this person.
        let mut waiting = Vec::new();
        for m in held {
            waiting.push(h::Waiting {
                kind: "held".into(),
                id: m.id.clone(),
                session: names.get(&m.to).cloned(),
                from: m.from.clone(),
                text: m.body.clone(),
                at: m.sent_at,
                by: None,
            });
        }
        let shown = if older.is_empty() {
            self.shown_waiting(&messages, &names, &sessions)
        } else {
            self.shown_waiting(&[older, messages.clone()].concat(), &names, &sessions)
        };
        let mut questions: Vec<h::Waiting> = self
            .asks
            .lock()
            .unwrap()
            .iter()
            .map(|(key, a)| h::Waiting {
                kind: "question".into(),
                id: key.clone(),
                session: None,
                from: a.asker.clone(),
                text: a.question().to_string(),
                at: a.at,
                by: None,
            })
            .collect();
        {
            let g = self.inner.lock().unwrap();
            for q in &mut questions {
                q.session = g.store.activity_session_of(&q.id).unwrap_or(None);
            }
        }
        waiting.append(&mut questions);
        waiting.extend(self.live_waiting());
        waiting.extend(self.page_session_waits());
        for a in self.approvals_list().inbound {
            waiting.push(h::Waiting {
                kind: "approval".into(),
                id: a.id.clone(),
                // The session the request names, only where it is the asking person's: a request cannot put itself
                // on another person's session.
                session: sessions.iter().any(|s| s.id == a.session && s.person == a.owner).then_some(a.session),
                from: format!("{}/{}", a.owner, a.label),
                text: format!("{}: {}", a.tool, if a.whole.is_empty() { &a.summary } else { &a.whole }),
                at: a.deadline,
                by: a.driver.clone(),
            });
        }
        waiting.sort_by_key(|w| w.at);

        // One session in full: only one this person is in.
        let detail = match session {
            None => None,
            Some(id) => Some(self.view_detail(&id)?),
        };
        Ok(h::View {
            person: self.person.clone(),
            machine: self.machine.clone(),
            now,
            since,
            until,
            keep_days: self.cfg().history.keep_days.min(crate::config::MAX_HISTORY_DAYS),
            projects,
            sessions,
            boxes: self.boxes(team.as_ref()),
            earlier,
            messages,
            waiting,
            shown,
            detail,
            gates: self.gate_waits(),
        })
    }

    /// The tool calls of this person's own sessions that wait at the approval gate now: who was asked, and who holds
    /// approve but could not be reached (an approver offline), with when Huddle last heard from them.
    fn gate_waits(&self) -> Vec<h::GateWait> {
        let list = self.approvals_list().outbound;
        if list.is_empty() {
            return Vec::new();
        }
        let machines = self.machines();
        let seen = |p: &str| machines.iter().filter(|m| m.person == p).filter_map(|m| m.last_seen).max();
        list.into_iter()
            .map(|o| h::GateWait {
                id: o.id,
                session: o.session,
                text: format!("{}: {}", o.tool, if o.whole.is_empty() { &o.summary } else { &o.whole }),
                at: o.created_at,
                deadline: o.deadline,
                approvers: o
                    .asked
                    .iter()
                    .map(|p| h::GateApprover { name: p.clone(), online: true, since: None })
                    .chain(o.unreached.iter().map(|p| h::GateApprover {
                        name: p.clone(),
                        online: false,
                        since: seen(p),
                    }))
                    .collect(),
            })
            .collect()
    }

    /// The session `id` in full, if this person is in it: never one they are not in, whatever else this machine
    /// holds of it.
    ///
    /// Two sources only: `history.db`, which holds only sessions this person runs, hosts or joined; and, for the one
    /// live session this machine has joined now, the earlier turns its host's machine sent for this join (held in
    /// memory, so they show with this machine's history off too).
    pub(super) fn view_detail(&self, id: &str) -> Result<h::Detail> {
        let not_in = || anyhow!("{} is not in that session: only its activity is shown", self.person);
        let joined = self.live_join_earlier(id);
        let kept_role = self.hist.with(|h| h.role(id)).flatten();
        // Kept as another host's (or as this person's own): the join's turns are not mixed into it.
        let joined = joined.filter(|_| kept_role.as_ref().is_none_or(|(r, _)| r == "guest"));
        let role = match (&kept_role, &joined) {
            (Some((r, _)), _) => r.clone(),
            (None, Some(_)) => "guest".to_string(),
            (None, None) => return Err(not_in()),
        };
        let mut detail = self
            .hist
            .with(|h| {
                if kept_role.is_none() {
                    return Ok(h::Detail { session: id.to_string(), role: role.clone(), ..Default::default() });
                }
                let turns = h.turns(id, h::MAX_BRIEF)?;
                let total = h.turn_count(id)?;
                let mut out = Vec::new();
                for t in turns {
                    out.push(h::TurnFull {
                        tools: h.tools(t.id)?,
                        requests: h.requests(t.id)?,
                        files: h.files(t.id)?,
                        turn: t,
                    });
                }
                let older_turns = total - out.len() as i64;
                Ok(h::Detail {
                    session: id.to_string(),
                    role: role.clone(),
                    turns: out,
                    older_turns,
                    ..Default::default()
                })
            })
            .ok_or_else(|| anyhow!("history could not be read"))?;
        if let Some((earlier, note, state)) = joined {
            detail.earlier = note;
            detail.earlier_state = state.map(str::to_string);
            let have: std::collections::HashSet<(i64, String)> =
                detail.turns.iter().map(|t| (t.turn.started_at, t.turn.source.clone())).collect();
            for t in earlier.iter().filter(|t| !have.contains(&(t.at, t.source.clone()))) {
                detail.turns.push(held_turn(id, t));
            }
            detail.turns.sort_by_key(|t| (t.turn.started_at, t.turn.id));
            let over = detail.turns.len().saturating_sub(h::MAX_BRIEF);
            detail.turns.drain(..over);
            detail.older_turns += over as i64;
        }
        Ok(detail)
    }

    /// What the page does that the daemon had no action for. A raising action (passing on a held message, answering
    /// an agent's question) opens a window this person confirms in; refusing, taking back a right and writing act at
    /// once.
    /// The lines one turn changed in one file, from the snapshots before and after it (`whole`: the file as it was
    /// after the turn, with the turn's added lines marked). Only for a session this person is in, only for a turn of
    /// it, and only for a file the turn lists, so a file the redaction rules hide is never read.
    pub(super) async fn turn_diff(
        &self,
        session: &str,
        turn: i64,
        path: &str,
        whole: bool,
    ) -> Result<serde_json::Value> {
        if self.hist.with(|h| h.role(session)).flatten().is_none() {
            bail!("not in that session");
        }
        let trees = self.hist.with(|h| h.snap_trees(turn)).flatten().filter(|t| t.session == session);
        let Some(trees) = trees else { bail!("That turn is not kept here.") };
        let files = self.hist.with(|h| h.files(turn)).unwrap_or_default();
        if !files.iter().any(|f| f.path == path) {
            bail!("That file is not one this turn changed.");
        }
        let (Some(store), Some(before), Some(after)) = (trees.store, trees.before, trees.after) else {
            bail!("The lines of this turn were not counted.");
        };
        let snaps = self.hist.snaps.lock().unwrap().clone().ok_or_else(|| anyhow!("No snapshots are kept here."))?;
        let limit = Duration::from_secs(10);
        let diff = snaps.file_diff(&store, &before, &after, path, if whole { 0 } else { 3 }, limit).await?;
        let (lines, binary) = diff_lines(&diff);
        if binary {
            return Ok(serde_json::json!({ "binary": true, "lines": [] }));
        }
        if !whole {
            let cut = lines.len() > MAX_DIFF_LINES;
            return Ok(
                serde_json::json!({ "lines": lines.into_iter().take(MAX_DIFF_LINES).collect::<Vec<_>>(), "cut": cut }),
            );
        }
        let added: BTreeSet<i64> = lines.iter().filter(|l| l.t == "+").map(|l| l.n).collect();
        let Some(bytes) = snaps.show(&store, &after, path, limit).await? else {
            return Ok(serde_json::json!({ "gone": true, "lines": [] }));
        };
        if bytes.contains(&0) {
            return Ok(serde_json::json!({ "binary": true, "lines": [] }));
        }
        let text = String::from_utf8_lossy(&bytes);
        let all: Vec<DiffLine> = text
            .lines()
            .enumerate()
            .map(|(i, l)| {
                let n = i as i64 + 1;
                DiffLine { n, t: if added.contains(&n) { "+" } else { " " }.into(), s: util::one_line_keep(l, 1000) }
            })
            .collect();
        let cut = all.len() > MAX_WHOLE_LINES;
        Ok(serde_json::json!({ "lines": all.into_iter().take(MAX_WHOLE_LINES).collect::<Vec<_>>(), "cut": cut }))
    }

    pub(super) async fn view_act(self: &Arc<Self>, a: h::ViewAction) -> Result<h::ViewActed> {
        use h::ViewAction as A;
        let plain = |said: String| Ok(h::ViewActed { said, confirm: None });
        match a {
            A::LetGo { session } => match self.intent_let_go_activity(&session) {
                true => plain("Let go: teammates no longer see it as editing those files.".into()),
                false => bail!("That session here holds nothing now."),
            },
            A::Write { to, body, reply_to } => {
                if body.trim().is_empty() {
                    bail!("empty message");
                }
                let from = self.terminal().await;
                let r = self.send_idempotent(from, &to, &body, reply_to, true, false, None, Vec::new(), None).await?;
                plain(format!("Sent to {to} as {} ({}).", self.person, r.ids.join(", ")))
            }
            A::Held { id, pass: false } => {
                let n = self.settle(std::slice::from_ref(&id), false)?;
                if n == 0 {
                    bail!("no held message {id}");
                }
                plain("Refused: the message was dropped and its sender told.".into())
            }
            A::Held { id, pass: true } => {
                let m = self
                    .inner
                    .lock()
                    .unwrap()
                    .store
                    .held()?
                    .into_iter()
                    .find(|m| m.id == id)
                    .ok_or_else(|| anyhow!("no held message {id}"))?;
                // Its sender taken out of the team: refused here, before any window (and again where it is settled).
                let out = {
                    let g = self.inner.lock().unwrap();
                    super::mail::out_of_team_ids(g.team.as_ref(), std::slice::from_ref(&m), std::slice::from_ref(&id))
                };
                if !out.is_empty() {
                    bail!("{}", super::mail::out_of_team_words(&out));
                }
                let text = super::confirm::ConfirmText {
                    action: format!("Pass on {} to {}", sender_words(&m.from), m.to),
                    // The window shows the body alone: it says what passing on does, then the message.
                    body: format!(
                        "Pass on {} to {}, which you held:\n\n{}",
                        sender_words(&m.from),
                        m.to,
                        util::one_line(&util::plain(&m.body), 600)
                    ),
                    command: super::confirm::ON_THE_PAGE.into(),
                };
                let ids = vec![id];
                let started = self.begin_confirm_here(
                    text,
                    Box::new(move |d: &Arc<Daemon>| {
                        let n = d.settle(&ids, true)?;
                        Ok(if n == 0 { "It was no longer held.".into() } else { "Passed on.".into() })
                    }),
                )?;
                Ok(h::ViewActed { said: "Confirm it in the window on this computer.".into(), confirm: Some(started) })
            }
            A::Answer { id, approve, note } => {
                let question = self
                    .asks
                    .lock()
                    .unwrap()
                    .get(&id)
                    .map(|a| format!("{} asks: {}", a.asker, a.question()))
                    .ok_or_else(|| anyhow!("no question is up for that session now"))?;
                // The window shows what is confirmed: the question, the answer and the note that goes with it.
                let yes_no = if approve { "yes" } else { "no" };
                let note_words = util::one_line(note.trim(), 400);
                let answer = if note_words.is_empty() {
                    format!("Your answer: {yes_no}.")
                } else {
                    format!("Your answer: {yes_no}, with the note: {note_words}")
                };
                let text = super::confirm::ConfirmText {
                    action: format!("Answer {yes_no} to an agent's question"),
                    body: format!("{}\n\n{answer}", util::one_line(&question, 600)),
                    command: super::confirm::ON_THE_PAGE.into(),
                };
                let started = self.begin_confirm_here(
                    text,
                    Box::new(move |d: &Arc<Daemon>| d.answer_from_page(&id, approve, &note)),
                )?;
                Ok(h::ViewActed { said: "Confirm it in the window on this computer.".into(), confirm: Some(started) })
            }
            A::Approval { id } => {
                let o = self.open_approval_on_page(&id)?;
                let started = crate::proto::ConfirmStarted {
                    ticket: o.ticket,
                    code: o.code,
                    secs: o.secs,
                    note: None,
                    passkey: None,
                };
                let said =
                    format!("Request hash: {}. The window shows the same.", super::approver::hash_short(&o.hash));
                Ok(h::ViewActed { said, confirm: Some(started) })
            }
            A::Revoke { grant } => plain(self.grant_revoke(Some(grant), None, None, false)?),
        }
    }

    /// This machine's sessions' activity ids, by address, as far as the activity log knows them.
    pub(super) fn session_ids_by_address(&self) -> HashMap<String, String> {
        let g = self.inner.lock().unwrap();
        let mut out = HashMap::new();
        for (key, l) in &g.live {
            if let Ok(Some(id)) = g.store.activity_session_of(key) {
                out.insert(self.addr(&l.name), id);
            }
        }
        out
    }

    /// The named mailboxes this person can write to and be written from: their own here, and those a teammate's
    /// presence tells of. Never `terminal`, which stands for the person.
    fn boxes(&self, team: Option<&crate::team::TeamState>) -> Vec<h::BoxView> {
        let of = |repo: &Option<String>| -> Vec<String> {
            let (Some(r), Some(t)) = (repo.as_deref().map(crate::project::repo_key), team) else { return Vec::new() };
            t.projects().iter().filter(|p| p.repos.contains(&r)).map(|p| p.name.clone()).collect()
        };
        let mut out = Vec::new();
        {
            let g = self.inner.lock().unwrap();
            let live = g.live.values().filter(|l| l.mailbox).map(|l| (l.name.clone(), l.git.repo.clone(), l.since));
            let off = self.remembered(&g).into_iter().filter(|r| r.mailbox).map(|r| (r.name, r.repo, r.last_seen));
            for (name, repo, at) in live.chain(off).filter(|(n, ..)| n != "terminal") {
                out.push(h::BoxView {
                    name,
                    person: self.person.clone(),
                    machine: self.machine.clone(),
                    mine: true,
                    projects: of(&repo),
                    repo,
                    online: true,
                    at: Some(at),
                });
            }
        }
        if let (Some(net), Some(team)) = (self.net(), team) {
            for (peer, r) in net.remotes() {
                let Some(m) = team.member(&peer).filter(|m| m.active) else { continue };
                for name in r.presence.boxes.iter().filter(|n| *n != "terminal") {
                    let s = r.presence.sessions.iter().find(|s| &s.name == name && s.agent == "cli");
                    let repo = match s {
                        Some(s) => s.repo.clone(),
                        None => r.presence.places.get(name).cloned(),
                    };
                    out.push(h::BoxView {
                        name: name.clone(),
                        person: m.person.clone(),
                        machine: m.machine.clone(),
                        mine: m.person == self.person,
                        projects: of(&repo),
                        repo,
                        online: r.online,
                        at: s.and_then(|s| s.since),
                    });
                }
            }
        }
        out.sort_by(|a, b| (&a.person, &a.name, &a.machine).cmp(&(&b.person, &b.name, &b.machine)));
        out
    }

    /// Whether each of this machine's sessions is `busy` or `idle`, where that is known, by activity id.
    fn local_states(&self) -> HashMap<String, String> {
        let g = self.inner.lock().unwrap();
        let mut out = HashMap::new();
        for (key, l) in &g.live {
            if let (Some((st, _)), Ok(Some(id))) = (&l.status, g.store.activity_session_of(key)) {
                out.insert(id, st.clone());
            }
        }
        out
    }

    /// The sessions open now, by machine and activity id: this machine's own, and those that teammates' machines that
    /// are online tell of.
    fn open_sessions(&self) -> std::collections::HashSet<(String, String)> {
        let me = self.key.public().to_string();
        let remotes = self.net().map(|n| n.remotes()).unwrap_or_default();
        let mut out = std::collections::HashSet::new();
        for (peer, r) in remotes.iter().filter(|(_, r)| r.online) {
            out.extend(r.presence.sessions.iter().filter_map(|s| s.activity.clone()).map(|id| (peer.to_string(), id)));
        }
        let g = self.inner.lock().unwrap();
        for key in g.live.keys() {
            if let Ok(Some(id)) = g.store.activity_session_of(key) {
                out.insert((me.clone(), id));
            }
        }
        out
    }

    /// What each teammate's computer that is reached now says is open there, by machine.
    pub(super) fn told_open(&self) -> HashMap<String, Told> {
        let Some(net) = self.net() else { return HashMap::new() };
        let peers: Vec<_> = net.remotes().into_iter().filter(|(_, r)| r.online).map(|(p, _)| p).collect();
        peers.iter().filter_map(|p| net.told_now(p).map(|(p9, at)| (p.to_string(), Told::of(&p9, at)))).collect()
    }

    /// What each of this machine's sessions says it is doing (`huddle status`), by activity id.
    fn local_doing(&self) -> HashMap<String, String> {
        let g = self.inner.lock().unwrap();
        let mut out = HashMap::new();
        for (key, l) in &g.live {
            if let (Some(d), Ok(Some(id))) = (&l.doing, g.store.activity_session_of(key)) {
                out.insert(id, crate::team::without_tickets(d));
            }
        }
        out
    }

    fn machine_name(&self, team: Option<&crate::team::TeamState>, origin: &str) -> String {
        if origin == self.key.public().to_string() {
            return self.machine.clone();
        }
        origin
            .parse::<iroh::EndpointId>()
            .ok()
            .and_then(|o| team.and_then(|t| t.member(&o)).map(|m| m.machine.clone()))
            .unwrap_or_else(|| origin.chars().take(10).collect())
    }
}

/// How long a session that its computer does not list may be quiet and still run. Claude Code's are all listed, within
/// seconds of their first event (a choice: two minutes, twice the longest wait between two presences). Another agent's
/// that only its hooks tell of is not listed after its computer's Huddle started again, until its next hook: an hour, as
/// Team counts one that runs (`web::days::RUNNING_MS`).
const UNLISTED_CLAUDE_MS: i64 = 120_000;
const UNLISTED_MS: i64 = super::web::days::RUNNING_MS;

/// What a teammate's computer that is reached now says is open there.
pub(super) struct Told {
    /// Activity ids; and the names of those it gives none for.
    ids: std::collections::HashSet<String>,
    names: std::collections::HashSet<String>,
    /// It has more than one presence takes: one that is not listed may run.
    cut: bool,
    /// Since when it is reached.
    since: i64,
}

impl Told {
    fn of(p: &crate::net::Presence, since: i64) -> Told {
        let mut t = Told { ids: Default::default(), names: Default::default(), cut: false, since };
        t.cut = p.sessions.len() >= crate::net::MAX_TOLD;
        for s in &p.sessions {
            match &s.activity {
                Some(id) => t.ids.insert(id.clone()),
                None => t.names.insert(s.name.clone()),
            };
        }
        t
    }

    /// Whether the session `id`, last heard from at `last`, runs no more though no end was heard: its computer went off
    /// with it, or its agent was killed. It is not listed, and said nothing since the computer is reached again, or for
    /// a while. One that says something after all, or is listed again, runs.
    pub(super) fn gone(&self, id: &str, label: &str, agent: &str, last: i64, now: i64) -> bool {
        let quiet = if agent == crate::agent::CLAUDE_CODE { UNLISTED_CLAUDE_MS } else { UNLISTED_MS };
        !self.cut && !self.ids.contains(id) && !self.names.contains(label) && (last < self.since || now - last > quiet)
    }
}

/// Whether a session's last event of its own life is its end: a session that ended and then started again (`claude
/// --resume`, or the process Huddle starts for a live session) is running, not ended. By `seq`, the order its own
/// machine gave its events.
fn ended(evs: &[&Event]) -> bool {
    let last = |kind: &str| evs.iter().filter(|e| e.ev.kind == kind).map(|e| e.ev.seq).max();
    match (last("end"), last("start")) {
        (Some(end), Some(start)) => end > start,
        (Some(_), None) => true,
        _ => false,
    }
}

/// Who wrote a message, in a sentence: `bob/terminal@xps` (what a person writes, on the page or the command line) is
/// bob's own message; `bob/api-claude@xps` is from bob's agent api-claude.
fn sender_words(from: &str) -> String {
    let (person, rest) = from.split_once('/').unwrap_or((from, ""));
    match rest.split('@').next().unwrap_or("") {
        "" | "terminal" => format!("{person}'s message"),
        name => format!("a message from {person}'s agent {name}"),
    }
}

/// The first prompt of the session and of each stretch one driver drove (`drivers`: when, and the guest who drove
/// from then, None for the host), each on one line: what the Team drawing hangs over the stretches of a braid.
/// The reason a `driver` notice gives, without what follows it ("bob's computer stopped answering: alice drives
/// again. ..." is "bob's computer stopped answering").
fn stop_reason(text: &str) -> String {
    let end = [": ", ". "].iter().filter_map(|m| text.find(m)).min().unwrap_or(text.len());
    text[..end].trim_end_matches('.').to_string()
}

fn asks_of(turns: &[h::Turn], drivers: &[(i64, Option<String>)]) -> Vec<h::Ask> {
    let mut ts: Vec<&h::Turn> =
        turns.iter().filter(|t| !t.woke && t.prompt.as_deref().is_some_and(|p| !p.trim().is_empty())).collect();
    ts.sort_by_key(|t| t.started_at);
    let driver_at =
        |at: i64| drivers.iter().filter(|(t, _)| *t <= at).max_by_key(|(t, _)| *t).and_then(|(_, p)| p.clone());
    let mut out: Vec<h::Ask> = Vec::new();
    let mut last: Option<Option<String>> = None;
    for t in ts {
        let d = driver_at(t.started_at);
        if last.as_ref() == Some(&d) {
            continue;
        }
        last = Some(d.clone());
        let text = util::one_line(t.prompt.as_deref().unwrap_or_default(), 160);
        out.push(h::Ask { at: t.started_at, by: d, text });
    }
    out
}

/// What a tool other than a command worked on, as a person reads it: the file, address, search or task its input
/// names (an Edit's `file_path`, a Grep's `pattern`), else its input as it came (compact JSON).
fn tool_words(input: &str) -> String {
    let Ok(serde_json::Value::Object(o)) = serde_json::from_str::<serde_json::Value>(input) else {
        return input.to_string();
    };
    let keys = ["file_path", "notebook_path", "absolute_path", "filePath", "target_file", "Path", "url", "query"];
    keys.iter()
        .chain(&["pattern", "path", "description"])
        .find_map(|k| o.get(*k).and_then(|v| v.as_str()).filter(|v| !v.trim().is_empty()))
        .map_or_else(|| input.to_string(), str::to_string)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        config::{Config, HistoryConfig},
        proto::{ActivityInput, ClaudeFacts, HookCall, SeenCall},
    };
    use std::process::Command;

    #[test]
    fn a_held_message_is_named_by_who_wrote_it() {
        assert_eq!(sender_words("bob/terminal@xps"), "bob's message");
        assert_eq!(sender_words("bob"), "bob's message");
        assert_eq!(sender_words("bob/api-claude@xps"), "a message from bob's agent api-claude");
    }

    fn git(dir: &Path, args: &[&str]) {
        let out = Command::new("git")
            .current_dir(dir)
            .args(args)
            .env("GIT_OPTIONAL_LOCKS", "0")
            .env("GIT_AUTHOR_NAME", "t")
            .env("GIT_AUTHOR_EMAIL", "t@example.invalid")
            .env("GIT_COMMITTER_NAME", "t")
            .env("GIT_COMMITTER_EMAIL", "t@example.invalid")
            .output()
            .unwrap();
        assert!(out.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&out.stderr));
    }

    fn temp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("huddle-hist-{name}-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    /// A repository with one commit, and a daemon whose history snapshots go to a folder of its own.
    fn setup(cfg: Config, git_bin: &str) -> (Arc<Daemon>, PathBuf, PathBuf) {
        let repo = temp("repo");
        git(&repo, &["init", "-q"]);
        std::fs::write(repo.join("a.txt"), "one\ntwo\n").unwrap();
        git(&repo, &["add", "-A"]);
        git(&repo, &["commit", "-qm", "first"]);
        let d = Arc::new(super::super::test_daemon(cfg));
        let snaps = temp("snaps");
        *d.hist.snaps.lock().unwrap() = Some(Arc::new(Snaps::new(snaps.clone(), PathBuf::from(git_bin))));
        (d, repo, snaps)
    }

    fn hook(repo: &Path, event: &str) -> HookCall {
        HookCall {
            activity: Some(ActivityInput::default()),
            through_reason: Some(false),
            claude: Some(Box::new(ClaudeFacts { drive_epoch: None, tool_failed: false, permission_mode: None })),
            subagent: false,
            host: None,
            agent: crate::agent::CLAUDE_CODE.into(),
            event: event.into(),
            session_id: "c1".into(),
            cwd: Some(repo.display().to_string()),
            pid: None,
            mail: false,
            transcript: None,
            doing: None,
            keep: false,
            name: None,
            dirs: Vec::new(),
            codex_home: None,
            seen: None,
        }
    }

    fn tool(repo: &Path, call: &str, failed: bool) -> HookCall {
        HookCall {
            activity: Some(ActivityInput { tool: Some("Bash".into()), targets: Vec::new(), on: None }),
            claude: Some(Box::new(ClaudeFacts { drive_epoch: None, tool_failed: failed, permission_mode: None })),
            seen: Some(SeenCall {
                tool_use_id: call.into(),
                tool: "Bash".into(),
                input_hash: String::new(),
                input: None,
                failed,
            }),
            ..hook(repo, "tool")
        }
    }

    fn content(prompt: Option<&str>, command: Option<&str>, reply: Option<&str>) -> Content {
        Content {
            prompt: prompt.map(str::to_string),
            command: command.map(str::to_string),
            reply: reply.map(str::to_string),
            ..Default::default()
        }
    }

    #[test]
    fn a_session_started_again_after_its_end_is_not_ended() {
        let ev = |seq: u64, kind: &str| Event {
            id: seq as i64,
            origin: "o".into(),
            person: "alice".into(),
            received_at: 0,
            ev: crate::activity::WireEvent {
                session: "S".into(),
                seq,
                at: seq as i64,
                label: "web-claude".into(),
                agent: "claude-code".into(),
                repo: None,
                kind: kind.into(),
                tool: None,
                class: None,
                target: None,
                branch: None,
            },
        };
        let (start, prompt, end, again) = (ev(1, "start"), ev(2, "prompt"), ev(3, "end"), ev(4, "start"));
        assert!(!ended(&[&start, &prompt]));
        assert!(ended(&[&start, &prompt, &end]));
        // Measured in the two-person run: alice's /exit, then the live process Huddle started for her session.
        assert!(!ended(&[&start, &prompt, &end, &again]));
        // Out of order as received: the order is the origin's.
        assert!(!ended(&[&again, &start, &end]));
        assert!(ended(&[&end]));
    }

    #[test]
    fn a_session_its_computer_no_longer_lists_is_over() {
        const MIN: i64 = 60_000;
        let gone = |t: &Told, agent: &str, at: i64, now: i64| t.gone("S", "web-1", agent, at, now);
        let row = |name: &str, activity: Option<&str>| {
            let mut s: crate::proto::SessionInfo = serde_json::from_value(serde_json::json!({
                "address": "", "name": name, "person": "alice", "machine": "mbp", "agent": "codex", "cwd": "", "status": "live",
                "tier": "none", "unread": 0, "is_me": false,
            }))
            .unwrap();
            s.activity = activity.map(Into::into);
            s
        };
        let told = |sessions: Vec<crate::proto::SessionInfo>, since: i64| {
            Told::of(&crate::net::Presence { sessions, ..Default::default() }, since)
        };
        let now = 1000 * MIN;
        // Its computer is back since a minute and does not list it: nothing was heard from it since.
        let t = told(vec![row("other", Some("X"))], now - MIN);
        assert!(gone(&t, "claude-code", now - 600 * MIN, now) && gone(&t, "codex", now - 2 * MIN, now));
        // Something heard since: it runs, listed or not (its presence is on its way, or only its hooks tell of it).
        assert!(!gone(&t, "claude-code", now - 1000, now) && !gone(&t, "codex", now - 1000, now));
        // Reached all the while: an agent that was killed is over soon; one that only hooks tell of may be quiet.
        let t = told(vec![], 0);
        assert!(gone(&t, "claude-code", now - 3 * MIN, now) && !gone(&t, "codex", now - 3 * MIN, now));
        assert!(gone(&t, "codex", now - 61 * MIN, now));
        // Listed, by its id or (none given for it) by its name: it runs, however quiet.
        for s in [row("titled", Some("S")), row("web-1", None)] {
            assert!(!gone(&told(vec![s], now), "claude-code", 0, now));
        }
        // More sessions than a presence takes: not being listed says nothing.
        assert!(!gone(&told(vec![row("other", Some("X")); crate::net::MAX_TOLD], now), "claude-code", 0, now));
    }

    /// The only session history keeps, and its turns once their lines are no longer pending.
    async fn settled(d: &Daemon) -> (String, Vec<h::Turn>) {
        for _ in 0..200 {
            let s = d.hist.with(|h| h.sessions_between(0, i64::MAX)).unwrap();
            if let Some(s) = s.first() {
                let turns = d.hist.with(|h| h.turns(&s.session, 100)).unwrap();
                if turns.iter().all(|t| t.lines != lines::PENDING) {
                    return (s.session.clone(), turns);
                }
            }
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
        panic!("history did not settle");
    }

    #[tokio::test]
    async fn an_own_claude_code_turn_is_kept_with_its_text_tools_and_lines_and_sent_nowhere() {
        let (d, repo, _) = setup(Config::default(), "git");
        d.hook(hook(&repo, "start")).await.unwrap();
        let t = d.hook(hook(&repo, "prompt")).await.unwrap().content.expect("a ticket for history");
        d.hook_content(&t, content(Some("make two three"), None, None)).unwrap();
        std::fs::write(repo.join("a.txt"), "one\nthree\nfour\n").unwrap();
        std::fs::write(repo.join("b.bin"), [0u8, 1, 2, 0, 3]).unwrap();
        std::fs::write(repo.join(".env"), "SECRET=hdl-not-kept\n").unwrap();
        std::fs::write(repo.join(".gitignore"), "target/\n").unwrap();
        let t = d.hook(tool(&repo, "toolu_1", false)).await.unwrap().content.unwrap();
        d.hook_content(&t, content(None, Some("sed -i s/two/three/ a.txt"), None)).unwrap();
        let t = d.hook(tool(&repo, "toolu_2", true)).await.unwrap().content.unwrap();
        d.hook_content(&t, content(None, Some("cargo test"), None)).unwrap();
        let t = d.hook(hook(&repo, "stop")).await.unwrap().content.unwrap();
        d.hook_content(&t, content(None, None, Some("Done: a.txt has three now."))).unwrap();
        let (session, turns) = settled(&d).await;
        assert_eq!(turns.len(), 1);
        let turn = &turns[0];
        assert_eq!(turn.prompt.as_deref(), Some("make two three"));
        assert_eq!(turn.reply.as_deref(), Some("Done: a.txt has three now."));
        assert_eq!((turn.how.as_deref(), turn.by.as_deref()), (Some("done"), Some(d.person.as_str())));
        assert_eq!(turn.lines, lines::COUNTED, "{turn:?}");
        let files = d.hist.with(|h| h.files(turn.id)).unwrap();
        let mut f: Vec<(&str, Option<i64>, Option<i64>)> =
            files.iter().map(|f| (f.path.as_str(), f.added, f.removed)).collect();
        f.sort();
        // A hidden file the turn made is said, with no lines counted; one whose name holds secrets (.env) is not.
        assert_eq!(f, [(".gitignore", Some(0), Some(0)), ("a.txt", Some(2), Some(1)), ("b.bin", None, None)]);
        let tools = d.hist.with(|h| h.tools(turn.id)).unwrap();
        let t: Vec<(&str, Option<&str>, Option<bool>)> =
            tools.iter().map(|t| (t.call.as_str(), t.shown.as_deref(), t.ok)).collect();
        assert_eq!(
            t,
            [("toolu_1", Some("sed -i s/two/three/ a.txt"), Some(true)), ("toolu_2", Some("cargo test"), Some(false))]
        );
        // In the view, in full: this person's own session.
        let v = d.view(Some(0), None, Some(session.clone())).unwrap();
        let s = v.sessions.iter().find(|s| s.id == session).unwrap();
        assert_eq!(s.role.as_deref(), Some("own"));
        let strand = s.strand.as_ref().unwrap();
        assert_eq!((strand.turns[0].added, strand.turns[0].removed, strand.turns[0].failed), (2, 1, 1));
        assert_eq!(s.line.as_ref().unwrap().text, "make two three");
        assert_eq!(v.detail.unwrap().turns[0].turn.prompt.as_deref(), Some("make two three"));
        // Nothing of it went anywhere: no watcher, no network frame.
        assert!(d.full.lock().unwrap().buf_is_empty());
        let all = d.hist.with(|h| Ok(h.all_text())).unwrap();
        assert!(!all.contains("hdl-not-kept") && !all.contains(".env"), "{all}");
    }

    #[tokio::test]
    async fn with_keep_days_0_nothing_is_kept_and_no_ticket_is_given() {
        let cfg = Config { history: HistoryConfig { keep_days: 0 }, ..Default::default() };
        let (d, repo, snaps) = setup(cfg, "git");
        assert!(d.hook(hook(&repo, "prompt")).await.unwrap().content.is_none());
        assert!(d.hook(hook(&repo, "stop")).await.unwrap().content.is_none());
        assert!(d.hist.with(|h| h.sessions_between(0, i64::MAX)).unwrap().is_empty());
        assert!(std::fs::read_dir(&snaps).unwrap().next().is_none());
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_slow_snapshot_does_not_hold_the_turn_and_its_lines_are_not_counted() {
        let dir = temp("slowgit");
        let slow = dir.join("git");
        std::fs::write(&slow, "#!/bin/sh\nsleep 5\nexec git \"$@\"\n").unwrap();
        crate::util::chmod(&slow, 0o755).unwrap();
        let (d, repo, _) = setup(Config::default(), &slow.display().to_string());
        let t0 = std::time::Instant::now();
        d.hook(hook(&repo, "prompt")).await.unwrap();
        let took = t0.elapsed();
        assert!(took < BEFORE_WAIT + Duration::from_millis(1500), "{took:?}");
        d.hook(hook(&repo, "stop")).await.unwrap();
        let (_, turns) = settled(&d).await;
        assert_eq!(turns[0].lines, lines::LATE);
    }

    #[tokio::test]
    async fn a_folder_outside_git_has_turns_without_lines() {
        let (d, _, _) = setup(Config::default(), "git");
        let plain = temp("plain");
        d.hook(hook(&plain, "prompt")).await.unwrap();
        d.hook(hook(&plain, "stop")).await.unwrap();
        let (_, turns) = settled(&d).await;
        assert_eq!(turns[0].lines, lines::NO_GIT);
    }

    #[tokio::test]
    async fn clear_deletes_turns_snapshots_and_kept_mail() {
        let (d, repo, snaps) = setup(Config::default(), "git");
        d.hook(hook(&repo, "prompt")).await.unwrap();
        d.hook(hook(&repo, "stop")).await.unwrap();
        settled(&d).await;
        assert!(std::fs::read_dir(&snaps).unwrap().next().is_some());
        let st = d.history_info(true).await.unwrap();
        assert_eq!((st.sessions, st.turns, st.messages, st.snapshot_bytes), (0, 0, 0, 0));
        assert!(std::fs::read_dir(&snaps).map_or(true, |mut r| r.next().is_none()));
    }

    /// The privacy line: the view never returns the prompts, commands, output or drivers of a session this person is
    /// not in, whatever this machine holds of it.
    #[tokio::test]
    async fn the_view_cannot_return_a_teammates_session_this_person_is_not_in() {
        let (d, repo, _) = setup(Config { person: Some("alice".into()), ..Default::default() }, "git");
        let bob = iroh::SecretKey::generate().public();
        let mut team = crate::team::TeamState::found("acme", &d.person, &d.machine, &d.key);
        team.put_member(&d.key, bob, "bob", "xps", true);
        team.project_create(&d.key, "api", &["acme/api".into()]).unwrap();
        let add = crate::project::Change { add: vec!["bob".into()], ..Default::default() };
        team.project_change(&d.key, "api", &add).unwrap();
        d.inner.lock().unwrap().team = Some(team);
        // bob's session, as alice's activity log holds it: metadata only.
        let now = util::now_ms();
        let ev = |seq: u64, kind: &str, class: Option<&str>, target: Option<&str>| Event {
            id: 0,
            origin: bob.to_string(),
            person: "bob".into(),
            received_at: now,
            ev: crate::activity::WireEvent {
                session: "BOBSESSION".into(),
                seq,
                at: now - 1000 + seq as i64,
                label: "api-claude".into(),
                agent: "claude-code".into(),
                repo: Some("acme/api".into()),
                kind: kind.into(),
                tool: class.map(|_| "Edit".into()),
                class: class.map(str::to_string),
                target: target.map(str::to_string),
                branch: None,
            },
        };
        d.inner
            .lock()
            .unwrap()
            .store
            .activity_insert(&[
                ev(1, "start", None, None),
                ev(2, "prompt", None, None),
                ev(3, "tool", Some("edit"), Some("src/lib.rs")),
            ])
            .unwrap();
        // What alice's machine got of it under a watch-full grant: in memory, for `huddle watch`.
        let row: crate::proto::ContentRow = serde_json::from_value(serde_json::json!({
            "id": 1, "grant": "G", "machine": "xps", "person": "bob", "label": "api-claude", "repo": "acme/api",
            "session": "BOBSESSION", "seq": 2, "at": now, "kind": "prompt", "tool": null,
            "prompt": "hdl-bob-prompt", "command": "hdl-bob-command", "input": "hdl-bob-input",
            "output": "hdl-bob-output", "reply": "hdl-bob-reply"
        }))
        .unwrap();
        d.plant_content(bob, row);
        // A driver change of bob's session, as a live guest would see it, kept only if alice were in it.
        d.hist.with(|h| h.mark("BOBSESSION", now, "driver", "carol"));
        // alice's own session, with a prompt.
        let t = d.hook(hook(&repo, "prompt")).await.unwrap().content.unwrap();
        d.hook_content(&t, content(Some("hdl-alice-own"), None, None)).unwrap();
        d.hook(hook(&repo, "stop")).await.unwrap();
        let (own, _) = settled(&d).await;
        // bob's machine sends an event under alice's own session's id, and his live session under it too: neither
        // joins her session.
        let mut same = ev(9, "tool", Some("edit"), Some("src/taken.rs"));
        same.ev.session = own.clone();
        d.inner.lock().unwrap().store.activity_insert(&[same]).unwrap();
        let started = live::Event::TurnStarted {
            turn: 1,
            source: "host".into(),
            by: Some("bob".into()),
            suggested_by: None,
            changed: false,
            at: now,
            text: "hdl-bob-live".into(),
        };
        d.history_live(&own, Some("bob"), None, now, &started);
        assert_eq!(d.hist.with(|h| h.turn_count(&own)).unwrap(), 1);

        let v = d.view(Some(0), None, None).unwrap();
        let theirs = v.sessions.iter().find(|s| s.id == own && s.person == "bob").expect("bob's events, apart");
        assert!(theirs.role.is_none() && theirs.strand.is_none(), "{theirs:?}");
        let mine = v.sessions.iter().find(|s| s.id == own && s.person == "alice").expect("alice's own session");
        assert!(mine.role.is_some() && !mine.files.contains(&"src/taken.rs".to_string()), "{mine:?}");
        let text = serde_json::to_string(&v).unwrap();
        for planted in [
            "hdl-bob-prompt",
            "hdl-bob-command",
            "hdl-bob-input",
            "hdl-bob-output",
            "hdl-bob-reply",
            "carol",
            "hdl-bob-live",
        ] {
            assert!(!text.contains(planted), "{planted} in {text}");
        }
        assert!(text.contains("hdl-alice-own"));
        let s = v.sessions.iter().find(|s| s.id == "BOBSESSION").expect("bob's session, from the activity log");
        assert_eq!((s.role.as_ref(), s.strand.as_ref(), s.person.as_str()), (None, None, "bob"));
        assert_eq!(s.files, ["src/lib.rs"]);
        // Asked for it in full, by id, by a start of it, or by something that is not an id: refused each time.
        for id in ["BOBSESSION", "BOBSES", "", "%", "' OR 1=1 --", "BOBSESSION\0"] {
            let e = d.view(Some(0), None, Some(id.into())).unwrap_err().to_string();
            assert!(e.contains("not in that session"), "{id}: {e}");
            assert!(d.view_detail(id).is_err());
        }
    }

    #[tokio::test]
    async fn a_live_hosted_session_keeps_turns_and_a_joined_one_keeps_them_without_lines() {
        let (d, _, _) = setup(Config::default(), "git");
        let info = |driver: Option<&str>, people: &[&str]| live::Event::Info {
            info: Box::new(live::Info {
                session: "LIVE1".into(),
                label: "web-claude".into(),
                agent: "claude-code".into(),
                host: "bob".into(),
                driver: driver.map(str::to_string),
                people: people
                    .iter()
                    .map(|p| live::Person { name: p.to_string(), role: "guest".into(), colour: 1, connected: true })
                    .collect(),
                ..Default::default()
            }),
        };
        // As a guest of bob's session.
        let host = Some("bob");
        d.history_live("LIVE1", host, None, 1, &info(None, &["bob", "alice"]));
        let started = live::Event::TurnStarted {
            turn: 1,
            source: "guest".into(),
            by: Some("alice".into()),
            suggested_by: None,
            changed: false,
            at: 10,
            text: "fix the header".into(),
        };
        d.history_live("LIVE1", host, None, 10, &started);
        d.history_live("LIVE1", host, None, 11, &info(Some("alice"), &["bob", "alice"]));
        let call = live::Event::Tool { turn: 1, call: "t1".into(), name: "Edit".into(), input: "src/h.rs".into() };
        d.history_live("LIVE1", host, None, 12, &call);
        d.history_live(
            "LIVE1",
            host,
            None,
            13,
            &live::Event::ToolDone { call: "t1".into(), output: "ok".into(), error: false },
        );
        let ask = live::Event::Ask {
            request: "r1".into(),
            kind: "tool".into(),
            tool: "Bash".into(),
            shown: "rm -rf build".into(),
            hidden: 0,
            hash: "h".into(),
            turn: 1,
            by: Some("alice".into()),
            too_large: false,
            cut: false,
            terminal: false,
            notes: vec![],
        };
        d.history_live("LIVE1", host, None, 14, &ask);
        let answered = live::Event::Answered { request: "r1".into(), outcome: "denied".into(), by: "bob".into() };
        d.history_live("LIVE1", host, None, 15, &answered);
        d.history_live("LIVE1", host, None, 16, &live::Event::Text { turn: 1, text: "Header fixed.".into() });
        d.history_live("LIVE1", host, None, 17, &live::Event::TurnEnded { turn: 1, how: "done".into() });
        // A replay after rejoining adds nothing.
        d.history_live("LIVE1", host, None, 10, &started);
        d.history_live("LIVE1", host, None, 12, &call);
        let turns = d.hist.with(|h| h.turns("LIVE1", 10)).unwrap();
        assert_eq!(turns.len(), 1);
        let t = &turns[0];
        assert_eq!(
            (t.prompt.as_deref(), t.reply.as_deref(), t.lines.as_str(), t.how.as_deref()),
            (Some("fix the header"), Some("Header fixed."), lines::REMOTE, Some("done"))
        );
        let req = &d.hist.with(|h| h.requests(t.id)).unwrap()[0];
        assert_eq!((req.outcome.as_deref(), req.by.as_deref()), (Some("denied"), Some("bob")));
        assert_eq!(d.hist.with(|h| h.tools(t.id)).unwrap()[0].ok, Some(true));
        let marks = d.hist.with(|h| h.marks("LIVE1")).unwrap();
        assert!(marks.iter().any(|m| m.kind == "driver" && m.person == "alice"), "{marks:?}");
        assert_eq!(d.hist.with(|h| h.role("LIVE1")).unwrap().unwrap(), ("guest".to_string(), "bob".to_string()));
        // Huddle starts again and the session goes live again with only bob: alice, who was in it, leaves it here, when
        // the Huddle before last saw it (17), not when this one saw it again (20).
        d.hist.live_seen.lock().unwrap().clear();
        d.history_live("LIVE1", host, None, 20, &info(None, &["bob"]));
        let marks = d.hist.with(|h| h.marks("LIVE1")).unwrap();
        let left: Vec<(i64, &str)> =
            marks.iter().filter(|m| m.kind == "left").map(|m| (m.at, m.person.as_str())).collect();
        assert_eq!(left, [(17, "alice")], "{marks:?}");
        // bob leaves it at 25 with nothing said in it since 20: kept to then, and he is out of it then, as the host's
        // Huddle keeps it (not at 20, the last event seen here).
        d.history_live("LIVE1", host, None, 25, &live::Event::Ended { why: "left".into(), reopen: None });
        let marks = d.hist.with(|h| h.marks("LIVE1")).unwrap();
        let at25: Vec<(&str, &str)> =
            marks.iter().filter(|m| m.at == 25).map(|m| (m.kind.as_str(), m.person.as_str())).collect();
        assert_eq!(at25, [("left", "bob")], "{marks:?}");
        let row = d.hist.with(|h| h.sessions_between(0, 100)).unwrap();
        assert_eq!(row.iter().find(|r| r.session == "LIVE1").map(|r| r.last_at), Some(25));
        // A session never seen here ends: no row with no name is made for it.
        d.history_live("NEVER", host, None, 26, &live::Event::Ended { why: "ended".into(), reopen: None });
        assert!(d.hist.with(|h| h.role("NEVER")).unwrap().is_none());
    }
}

/// The most lines of one file's change the page gets, and of a whole file (choices).
const MAX_DIFF_LINES: usize = 2000;
const MAX_WHOLE_LINES: usize = 5000;

/// One line of a turn's change: `t` is `+` (added), `-` (removed), ` ` (around a change) or `~` (lines left out
/// between two changes); `n` its number (the old file's for a removed line).
#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub(super) struct DiffLine {
    pub n: i64,
    pub t: String,
    pub s: String,
}

/// A unified diff's lines, and whether git called the file binary.
pub(super) fn diff_lines(diff: &str) -> (Vec<DiffLine>, bool) {
    let (mut out, mut old, mut new, mut started) = (Vec::new(), 0i64, 0i64, false);
    for l in diff.lines() {
        if l.starts_with("Binary files ") {
            return (Vec::new(), true);
        }
        if let Some(h) = l.strip_prefix("@@ -") {
            let mut parts = h.split(' ');
            let a = parts.next().unwrap_or("0");
            let b = parts.next().unwrap_or("+0").trim_start_matches('+');
            old = a.split(',').next().and_then(|x| x.parse().ok()).unwrap_or(0);
            new = b.split(',').next().and_then(|x| x.parse().ok()).unwrap_or(0);
            if started {
                out.push(DiffLine { n: new, t: "~".into(), s: String::new() });
            }
            started = true;
            continue;
        }
        if !started {
            continue;
        }
        let (t, rest) = l.split_at(l.char_indices().nth(1).map_or(l.len(), |(i, _)| i));
        let s = util::one_line_keep(rest, 1000);
        match t {
            "+" => {
                out.push(DiffLine { n: new, t: "+".into(), s });
                new += 1;
            }
            "-" => {
                out.push(DiffLine { n: old, t: "-".into(), s });
                old += 1;
            }
            " " => {
                out.push(DiffLine { n: new, t: " ".into(), s });
                old += 1;
                new += 1;
            }
            _ => {}
        }
    }
    (out, false)
}

#[cfg(test)]
mod diff_tests {
    use super::diff_lines;

    #[test]
    fn a_unified_diff_becomes_numbered_lines() {
        let d = "diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1,3 +1,3 @@\n a\n-b\n+B\n c\n@@ -10,2 +10,3 @@ fn f\n x\n+y\n z\n";
        let (l, bin) = diff_lines(d);
        assert!(!bin);
        let got: Vec<(i64, &str, &str)> = l.iter().map(|x| (x.n, x.t.as_str(), x.s.as_str())).collect();
        assert_eq!(
            got,
            [
                (1, " ", "a"),
                (2, "-", "b"),
                (2, "+", "B"),
                (3, " ", "c"),
                (10, "~", ""),
                (10, " ", "x"),
                (11, "+", "y"),
                (12, " ", "z")
            ]
        );
        assert!(diff_lines("Binary files a/x and b/x differ\n").1);
        // A line with a control character in it stays one line, marked.
        let (l, _) = diff_lines("@@ -0,0 +1 @@\n+a\u{1b}[31mb\n");
        assert_eq!(l[0].s, "a?[31mb");
    }
}
