//! The activity log of this machine's sessions: recorded from their hooks, and shown by `huddle watch`.

use super::{Daemon, Inner, MAX_WAIT, log};
use crate::{
    activity::{self, Cursor, Event, WireEvent},
    project::{may_see, repo_key},
    proto::{ActivityFilter, ActivityInput, ActivityPage, ActivityRow, WatchCursor},
    util,
};
use anyhow::{Result, anyhow};
use iroh::EndpointId;
use std::{collections::HashMap, sync::Arc, time::Duration};

/// At most this many events in one `ActivitySince` answer.
const WATCH_PAGE: usize = 500;
const DAY_MS: i64 = 86_400_000;

impl Daemon {
    /// Logs a hook event of the session `key`: one event per target, or one with none. Only metadata: the tool's name,
    /// its class (worked out here, whatever the hook said) and targets that pass [`activity::valid_target`]. Returns
    /// the events it kept, for the network to pass on.
    #[allow(clippy::too_many_arguments)]
    pub(super) fn record_activity(
        &self,
        g: &mut Inner,
        key: &str,
        agent: &str,
        kind: &str,
        input: ActivityInput,
        label: &str,
        repo: Option<&str>,
        now: i64,
    ) -> Result<Vec<Event>> {
        // Antigravity's prompt hook runs before every model call, not once per prompt.
        if !self.cfg.activity.capture
            || agent == "cli"
            || (kind == "prompt" && agent == "antigravity")
            || !activity::KINDS.contains(&kind)
        {
            return Ok(Vec::new());
        }
        let (tool, class, targets) = if kind == "tool" {
            let tool = input.tool.as_deref().and_then(activity::tool_name);
            let class = tool.as_deref().map(|t| activity::classify(agent, t));
            let mut targets: Vec<String> = Vec::new();
            if let Some(class) = class {
                for t in input.targets.into_iter().filter(|t| activity::valid_target(class, t)) {
                    if targets.len() < activity::MAX_TARGETS && !targets.contains(&t) {
                        targets.push(t);
                    }
                }
            }
            (tool, class, targets)
        } else {
            (None, None, Vec::new())
        };
        let count = targets.len().max(1) as u64;
        let (session, first) = g.store.activity_next(key, count, now)?;
        let wire = |seq: u64, target: Option<String>| WireEvent {
            session: session.clone(),
            seq,
            at: now,
            label: cut(&util::slug(label), 64),
            agent: cut(&util::slug(agent), 32),
            repo: repo.map(repo_key).filter(|r| r.len() <= 100),
            kind: kind.to_string(),
            tool: tool.clone(),
            class: class.map(str::to_string),
            target,
        };
        let targets: Vec<Option<String>> =
            if targets.is_empty() { vec![None] } else { targets.into_iter().map(Some).collect() };
        let mut events: Vec<Event> = targets
            .into_iter()
            .enumerate()
            .map(|(i, target)| Event {
                id: 0,
                origin: self.key.public().to_string(),
                person: self.person.clone(),
                received_at: now,
                ev: wire(first + i as u64, target),
            })
            .collect();
        let ids = g.store.activity_insert(&events)?;
        // Numbers are reserved before the insert, so every one of them is new.
        events.iter_mut().zip(&ids).for_each(|(e, id)| e.id = *id);
        events.truncate(ids.len());
        if !events.is_empty() {
            self.activity_arrived.notify_waiters();
            g.activity_out.extend(events.iter().cloned());
        }
        Ok(events)
    }

    /// Passes on what this machine's sessions logged since last time, to each teammate's machine that may see it.
    /// Called with no lock held.
    pub(super) fn flush_activity(&self) {
        let _in_order = self.activity_order.lock().unwrap();
        let events = std::mem::take(&mut self.inner.lock().unwrap().activity_out);
        if !events.is_empty()
            && let Some(net) = self.net()
        {
            net.activity_push(self, &events);
        }
    }

    /// Of this machine's own events, those `peer` may see now: by the repository each event names, as the team
    /// stands at this moment.
    pub fn activity_visible(&self, peer: &EndpointId, events: &[Event]) -> Vec<WireEvent> {
        let me = self.key.public();
        let origin = me.to_string();
        let g = self.inner.lock().unwrap();
        let Some(team) = g.team.as_ref() else { return Vec::new() };
        let scope = team.scope(&me);
        events
            .iter()
            .filter(|e| e.origin == origin && may_see(team, &scope, &self.person, peer, e.ev.repo.as_deref(), false))
            .map(|e| e.ev.clone())
            .collect()
    }

    /// Whether activity frames go between this machine and `peer` at all: it is one of this person's, or shares a
    /// project with this machine. Any other machine is never asked for history, never answered and never sent an
    /// event, not even an empty frame.
    pub fn activity_peer(&self, peer: &EndpointId) -> bool {
        let me = self.key.public();
        let g = self.inner.lock().unwrap();
        g.team.as_ref().is_some_and(|t| may_see(t, &t.scope(&me), &self.person, peer, None, true))
    }

    /// Takes in events that came from `peer`, as its own sessions' (`live`: as they happened, else history it was
    /// asked for). The author is the machine they came from and its person in the roster, whatever they say; each is
    /// checked by [`activity::tidy`], and kept only if this machine may see it as `peer`'s projects stand. Returns
    /// whether a live event skipped a number this machine hasn't got: then it asks `peer` for what it missed.
    pub fn take_activity(self: &Arc<Self>, peer: EndpointId, events: Vec<WireEvent>, live: bool) -> bool {
        let now = util::now_ms();
        let keep_ms = i64::from(self.cfg.activity.keep_days) * DAY_MS;
        let me = self.key.public();
        if peer == me {
            return false;
        }
        let g = self.inner.lock().unwrap();
        let Some(team) = g.team.as_ref() else { return false };
        let Some(person) = team.member(&peer).filter(|_| team.is_active(&peer)).map(|m| m.person.clone()) else {
            return false;
        };
        let theirs = team.scope(&peer);
        let origin = peer.to_string();
        let kept: Vec<Event> = events
            .into_iter()
            .take(activity::FRAME_EVENTS)
            .filter_map(|e| activity::tidy(e, now, keep_ms))
            .filter(|e| may_see(team, &theirs, &person, &me, e.repo.as_deref(), false))
            .map(|ev| Event { id: 0, origin: origin.clone(), person: person.clone(), received_at: now, ev })
            .collect();
        let mut gap = false;
        if live {
            let mut order: Vec<(&str, u64)> = kept.iter().map(|e| (e.ev.session.as_str(), e.ev.seq)).collect();
            order.sort_unstable();
            let mut next: HashMap<&str, u64> = HashMap::new();
            for (session, seq) in order {
                let expected = match next.get(session) {
                    Some(n) => *n,
                    None => g.store.activity_max_seq(&origin, session).unwrap_or(0) + 1,
                };
                gap |= seq > expected;
                next.insert(session, expected.max(seq + 1));
            }
        }
        match g.store.activity_insert(&kept) {
            Ok(ids) if !ids.is_empty() => self.activity_arrived.notify_waiters(),
            Ok(_) => {}
            Err(e) => log(&format!("activity from {} not kept: {e:#}", peer.fmt_short())),
        }
        gap
    }

    /// This machine's own events that `peer` asked for: after each session's cursor (a session not named: from its
    /// first), only those `peer` may see now, in the order they were logged, up to a frame's worth. With more left,
    /// says so: `peer` asks again from where this leaves off.
    pub fn serve_history(&self, peer: &EndpointId, cursors: Vec<Cursor>) -> (Vec<WireEvent>, bool) {
        let me = self.key.public();
        let cutoff = util::now_ms() - i64::from(self.cfg.activity.keep_days) * DAY_MS;
        let after: HashMap<String, u64> =
            cursors.into_iter().take(activity::MAX_PULL_CURSORS).map(|c| (c.session, c.after)).collect();
        let g = self.inner.lock().unwrap();
        let Some(team) = g.team.as_ref() else { return (Vec::new(), false) };
        let mine = team.scope(&me);
        let rows = match g.store.activity_own(&me.to_string(), cutoff) {
            Ok(rows) => rows,
            Err(e) => {
                log(&format!("activity history not read: {e:#}"));
                return (Vec::new(), false);
            }
        };
        // The frame around the events: `{"t":"activity_history","events":[],"more":true}`, with room to spare.
        let mut bytes: usize = 64;
        let mut out = Vec::new();
        for e in rows {
            if e.ev.seq <= after.get(&e.ev.session).copied().unwrap_or(0)
                || !may_see(team, &mine, &self.person, peer, e.ev.repo.as_deref(), false)
            {
                continue;
            }
            let size = serde_json::to_vec(&e.ev).map_or(usize::MAX, |v| v.len()) + 1;
            if out.len() >= activity::HISTORY_REPLY_EVENTS || bytes.saturating_add(size) > activity::HISTORY_REPLY_BYTES
            {
                return (out, true);
            }
            bytes += size;
            out.push(e.ev);
        }
        (out, false)
    }

    /// How far this machine has each of `origin`'s sessions.
    pub fn activity_cursors(&self, origin: &EndpointId) -> Vec<Cursor> {
        self.inner.lock().unwrap().store.activity_cursors(&origin.to_string()).unwrap_or_default()
    }

    /// Drops teammates' events this machine may no longer see: of a machine no longer active in the team, or in a
    /// repository no project it shares with that machine lists any more. Outside a team, all of them.
    pub(super) fn activity_rescope(&self) {
        let me = self.key.public();
        let g = self.inner.lock().unwrap();
        let gone = match g.team.as_ref() {
            None => g.store.activity_delete_remote(&me.to_string()),
            Some(team) => (|| {
                let mut gone = 0;
                let mut scopes = HashMap::new();
                for (origin, repo) in g.store.activity_pairs(&me.to_string())? {
                    let keep = origin.parse::<EndpointId>().ok().is_some_and(|o| {
                        let Some(m) = team.member(&o).filter(|_| team.is_active(&o)) else { return false };
                        let theirs = scopes.entry(o).or_insert_with(|| team.scope(&o));
                        may_see(team, theirs, &m.person, &me, repo.as_deref(), false)
                    });
                    if !keep {
                        gone += g.store.activity_delete(&origin, repo.as_deref())?;
                    }
                }
                anyhow::Ok(gone)
            })(),
        };
        match gone {
            Ok(0) => {}
            Ok(n) => log(&format!("activity log: {n} events of teammates' sessions no longer seen here dropped")),
            Err(e) => log(&format!("activity log not rescoped: {e:#}")),
        }
    }

    /// Drops every teammate's event: this machine left the team, or was removed from it.
    pub(super) fn activity_forget_team(&self, g: &Inner) {
        if let Err(e) = g.store.activity_delete_remote(&self.key.public().to_string()) {
            log(&format!("teammates' activity not dropped: {e:#}"));
        }
    }

    /// Logs a hook event, logging (not failing) when it can't: the activity log never breaks a hook.
    #[allow(clippy::too_many_arguments)]
    pub(super) fn record_activity_quietly(
        &self,
        g: &mut Inner,
        key: &str,
        agent: &str,
        kind: &str,
        input: ActivityInput,
        label: &str,
        repo: Option<&str>,
        now: i64,
    ) {
        if let Err(e) = self.record_activity(g, key, agent, kind, input, label, repo, now) {
            log(&format!("activity not logged: {e:#}"));
        }
    }

    /// Events this machine may show after `after`, from `since` on while `after` is at the start, that pass `filter`.
    /// With none yet, waits up to `wait_secs` for one.
    pub(super) async fn activity_since(
        self: &Arc<Self>,
        after: WatchCursor,
        since: Option<i64>,
        filter: ActivityFilter,
        wait_secs: u64,
    ) -> Result<ActivityPage> {
        let project = match &filter.project {
            Some(p) => {
                let team = self.team_state().ok_or_else(|| anyhow!("not in a team, so there is no project '{p}'"))?;
                Some(team.project(p)?)
            }
            None => None,
        };
        let person = filter.person.as_deref().map(util::slug);
        let since = if after.events == 0 { since.unwrap_or(0) } else { 0 };
        let me = self.key.public().to_string();
        let deadline = tokio::time::Instant::now() + Duration::from_secs(wait_secs.min(MAX_WAIT));
        let mut cursor = after;
        loop {
            // Register interest before looking, so an event logged in between still wakes us.
            let arrived = self.activity_arrived.notified();
            tokio::pin!(arrived);
            arrived.as_mut().enable();
            let (rows, team) = {
                let g = self.inner.lock().unwrap();
                let (rows, next) = g.store.activity_page(cursor.events, since, WATCH_PAGE)?;
                cursor.events = cursor.events.max(next);
                (rows, g.team.clone())
            };
            let scanned = !rows.is_empty();
            let events: Vec<ActivityRow> = rows
                .into_iter()
                .filter(|e| person.as_ref().is_none_or(|p| *p == e.person))
                .filter(|e| {
                    project.as_ref().is_none_or(|p| {
                        p.lists(e.ev.repo.as_deref())
                            && (e.origin == me || e.origin.parse::<EndpointId>().is_ok_and(|o| p.has(&o)))
                    })
                })
                .map(|e| {
                    let mine = e.origin == me;
                    let machine = if mine {
                        self.machine.clone()
                    } else {
                        let member = e
                            .origin
                            .parse::<EndpointId>()
                            .ok()
                            .and_then(|o| team.as_ref().and_then(|t| t.member(&o)).map(|m| m.machine.clone()));
                        member.unwrap_or_else(|| e.origin.chars().take(10).collect())
                    };
                    ActivityRow {
                        id: e.id,
                        machine,
                        mine,
                        person: e.person,
                        label: e.ev.label,
                        agent: e.ev.agent,
                        repo: e.ev.repo,
                        session: e.ev.session,
                        seq: e.ev.seq,
                        at: e.ev.at,
                        kind: e.ev.kind,
                        tool: e.ev.tool,
                        class: e.ev.class,
                        target: e.ev.target,
                    }
                })
                .collect();
            if !events.is_empty() || tokio::time::Instant::now() >= deadline {
                return Ok(ActivityPage { events, overlaps: Vec::new(), cursor });
            }
            // Every event on that page was filtered out: there may be more after it.
            if scanned {
                continue;
            }
            let _ = tokio::time::timeout_at(deadline, arrived).await;
        }
    }

    /// Drops what the log keeps no longer: events older than `keep_days`, then the earliest to arrive beyond
    /// `max_events`.
    pub fn activity_prune(&self) {
        let a = &self.cfg.activity;
        let cutoff = util::now_ms() - i64::from(a.keep_days) * DAY_MS;
        let g = self.inner.lock().unwrap();
        match g.store.activity_prune(cutoff, a.max_events) {
            Ok(0) => {}
            Ok(n) => log(&format!("activity log: {n} old events dropped")),
            Err(e) => log(&format!("activity log not pruned: {e:#}")),
        }
    }
}

/// `s` (a slug) cut to `max` bytes, without a dash at the end.
fn cut(s: &str, max: usize) -> String {
    s[..s.len().min(max)].trim_end_matches('-').to_string()
}

#[cfg(test)]
mod tests {
    use super::super::test_daemon;
    use super::{Cursor, Event, WireEvent, activity};
    use crate::{config::Config, project::Change, proto::*, team::TeamState};
    use iroh::SecretKey;
    use std::sync::Arc;

    fn hook(agent: &str, id: &str, event: &str, activity: Option<ActivityInput>) -> HookCall {
        HookCall {
            through_reason: Some(false),
            agent: agent.into(),
            event: event.into(),
            session_id: id.into(),
            cwd: Some("/work/api".into()),
            pid: None,
            mail: false,
            transcript: None,
            doing: None,
            name: None,
            dirs: Vec::new(),
            keep: false,
            codex_home: None,
            activity,
        }
    }

    fn edit(targets: &[&str]) -> Option<ActivityInput> {
        Some(ActivityInput { tool: Some("Edit".into()), targets: targets.iter().map(|t| t.to_string()).collect() })
    }

    fn rows(d: &super::Daemon) -> Vec<crate::activity::Event> {
        d.inner.lock().unwrap().store.activity_page(0, 0, 1000).unwrap().0
    }

    #[tokio::test]
    async fn a_hooks_activity_is_numbered_per_session_with_one_id_per_key() {
        let d = Arc::new(test_daemon(Config::default()));
        d.hook(hook("codex", "t1", "start", Some(ActivityInput::default()))).await.unwrap();
        d.hook(hook("codex", "t1", "prompt", Some(ActivityInput::default()))).await.unwrap();
        d.hook(hook("codex", "t1", "tool", edit(&["src/a.rs", "src/b.rs", "/etc/passwd", "../x", "src/a.rs"])))
            .await
            .unwrap();
        let shell = Some(ActivityInput { tool: Some("Bash".into()), targets: vec!["git push --force S3CRET".into()] });
        d.hook(hook("codex", "t1", "tool", shell)).await.unwrap();
        d.hook(hook("codex", "t2", "start", Some(ActivityInput::default()))).await.unwrap();
        d.hook(hook("codex", "t1", "end", Some(ActivityInput::default()))).await.unwrap();
        let rows = rows(&d);
        let t1: Vec<_> = rows.iter().filter(|e| e.ev.session == rows[0].ev.session).collect();
        assert_eq!(t1.iter().map(|e| e.ev.seq).collect::<Vec<_>>(), [1, 2, 3, 4, 5, 6]);
        assert_eq!(
            t1.iter().map(|e| e.ev.kind.as_str()).collect::<Vec<_>>(),
            ["start", "prompt", "tool", "tool", "tool", "end"]
        );
        // Only targets that pass the daemon's own check, once each; a shell target that is no command kind is dropped.
        assert_eq!(t1[2].ev.target.as_deref(), Some("src/a.rs"));
        assert_eq!(t1[3].ev.target.as_deref(), Some("src/b.rs"));
        assert_eq!((t1[4].ev.class.as_deref(), t1[4].ev.target.as_deref()), (Some("shell"), None));
        assert_eq!(t1[2].ev.class.as_deref(), Some("edit"));
        let sessions: std::collections::HashSet<&str> = rows.iter().map(|e| e.ev.session.as_str()).collect();
        assert_eq!(sessions.len(), 2);
        assert!(rows.iter().all(|e| e.person == d.person && e.origin == d.key.public().to_string()));
        assert!(t1.iter().all(|e| e.ev.label == "api-codex"));
        assert!(rows.iter().all(|e| e.ev.label.starts_with("api-codex") && !e.ev.session.contains("t1")));
    }

    #[tokio::test]
    async fn nothing_is_logged_without_activity_capture_or_for_what_is_not_logged() {
        // No activity from the hook (an older one, or capture off there).
        let d = Arc::new(test_daemon(Config::default()));
        d.hook(hook("codex", "t1", "tool", None)).await.unwrap();
        // The command line's own sessions.
        d.hook(hook("cli", "terminal", "prompt", Some(ActivityInput::default()))).await.unwrap();
        // What a session reports it is doing.
        d.hook(HookCall { doing: Some("x".into()), ..hook("codex", "t1", "doing", Some(ActivityInput::default())) })
            .await
            .unwrap();
        // Antigravity's prompt hook (before every model call); its other events are logged.
        d.hook(hook("antigravity", "c1", "prompt", Some(ActivityInput::default()))).await.unwrap();
        let kinds: Vec<String> = rows(&d).into_iter().map(|e| format!("{}:{}", e.ev.agent, e.ev.kind)).collect();
        assert!(kinds.is_empty(), "{kinds:?}");
        d.hook(hook("antigravity", "c1", "tool", edit(&["a"]))).await.unwrap();
        assert_eq!(rows(&d).len(), 1);
        // In a folder that is off.
        let mut cfg = Config::default();
        cfg.folders.insert("/work/personal".into(), "off".into());
        let d = Arc::new(test_daemon(cfg));
        let off = HookCall { cwd: Some("/work/personal".into()), ..hook("codex", "t1", "tool", edit(&["a"])) };
        assert!(d.hook(off).await.is_err());
        let off = HookCall { cwd: Some("/work/personal".into()), ..hook("claude-code", "c", "tool", edit(&["a"])) };
        assert_eq!(d.hook(off).await.unwrap().address, None);
        assert!(rows(&d).is_empty());
        // Capture off in the daemon's config.
        let mut cfg = Config::default();
        cfg.activity.capture = false;
        let d = Arc::new(test_daemon(cfg));
        d.hook(hook("codex", "t1", "tool", edit(&["a"]))).await.unwrap();
        d.hook(hook("claude-code", "c", "tool", edit(&["a"]))).await.unwrap();
        assert!(rows(&d).is_empty());
    }

    #[tokio::test]
    async fn claude_codes_hooks_only_log_activity() {
        let d = Arc::new(test_daemon(Config::default()));
        for (event, activity) in [
            ("start", Some(ActivityInput::default())),
            ("tool", edit(&["src/lib.rs"])),
            ("stop", None),
            ("end", Some(ActivityInput::default())),
        ] {
            let reply = d.hook(hook("claude-code", "c1", event, activity)).await.unwrap();
            assert_eq!(reply.address, None);
            assert!(reply.text.is_none() && reply.ids.is_empty() && reply.intro.is_none());
        }
        assert!(d.inner.lock().unwrap().live.is_empty());
        let kinds: Vec<String> = rows(&d).into_iter().map(|e| e.ev.kind).collect();
        assert_eq!(kinds, ["start", "tool", "end"]);
        assert!(rows(&d).iter().all(|e| e.ev.label.is_empty() && e.ev.agent == "claude-code"));
    }

    #[tokio::test]
    async fn watch_returns_the_backlog_then_waits_for_the_next_event() {
        let d = Arc::new(test_daemon(Config::default()));
        d.hook(hook("codex", "t1", "start", Some(ActivityInput::default()))).await.unwrap();
        d.hook(hook("codex", "t1", "tool", edit(&["src/a.rs"]))).await.unwrap();
        let page = d.activity_since(WatchCursor::default(), None, ActivityFilter::default(), 0).await.unwrap();
        assert_eq!(page.events.len(), 2);
        assert!(page.events.iter().all(|r| r.mine && r.machine == d.machine && r.person == d.person));
        assert_eq!(page.events[1].target.as_deref(), Some("src/a.rs"));
        assert_eq!(page.cursor.events, page.events[1].id);
        // Nothing new: an empty page, at once without waiting.
        let empty = d.activity_since(page.cursor, None, ActivityFilter::default(), 0).await.unwrap();
        assert!(empty.events.is_empty());
        assert_eq!(empty.cursor, page.cursor);
        // A waiting call wakes on the next hook.
        let waiting = {
            let d = d.clone();
            tokio::spawn(async move { d.activity_since(page.cursor, None, ActivityFilter::default(), 30).await })
        };
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        d.hook(hook("codex", "t1", "stop", Some(ActivityInput::default()))).await.unwrap();
        let woke = tokio::time::timeout(std::time::Duration::from_secs(5), waiting).await.unwrap().unwrap().unwrap();
        assert_eq!(woke.events.iter().map(|r| r.kind.as_str()).collect::<Vec<_>>(), ["stop"]);
        // `since` leaves out what is older.
        let later = d.activity_since(WatchCursor::default(), Some(i64::MAX), ActivityFilter::default(), 0).await;
        assert!(later.unwrap().events.is_empty());
        // By person.
        let theirs = ActivityFilter { person: Some("someone-else".into()), ..Default::default() };
        let page = d.activity_since(WatchCursor::default(), None, theirs, 0).await.unwrap();
        assert!(page.events.is_empty());
        assert_eq!(page.cursor, woke.cursor);
        let mine = ActivityFilter { person: Some(d.person.clone()), ..Default::default() };
        assert_eq!(d.activity_since(WatchCursor::default(), None, mine, 0).await.unwrap().events.len(), 3);
        // A project needs a team.
        let project = ActivityFilter { project: Some("api".into()), ..Default::default() };
        assert!(d.activity_since(WatchCursor::default(), None, project, 0).await.is_err());
    }

    /// Alex's machine in a team with bob, carol and alex's own desktop. The project `api` lists `acme/api` and a repo
    /// with the longest name there can be, and has alex and bob in it; carol is in no project.
    struct World {
        d: Arc<super::Daemon>,
        bob: iroh::SecretKey,
        carol: iroh::SecretKey,
        desk: iroh::SecretKey,
    }

    const LONG_REPO_OWNER: &str = "acme/";

    fn long_repo() -> String {
        format!("{LONG_REPO_OWNER}{}", "r".repeat(95))
    }

    fn world() -> World {
        let d = Arc::new(test_daemon(Config { person: Some("alex".into()), ..Default::default() }));
        let (bob, carol, desk) =
            (iroh::SecretKey::generate(), iroh::SecretKey::generate(), iroh::SecretKey::generate());
        let mut team = TeamState::found("acme", &d.person, &d.machine, &d.key);
        team.put_member(&d.key, bob.public(), "bob", "xps", true);
        team.put_member(&d.key, carol.public(), "carol", "air", true);
        team.put_member(&d.key, desk.public(), "alex", "desk", true);
        team.project_create(&d.key, "api", &["acme/api".into(), long_repo()]).unwrap();
        team.project_change(&d.key, "api", &Change { add: vec!["bob".into()], ..Default::default() }).unwrap();
        d.inner.lock().unwrap().team = Some(team);
        World { d, bob, carol, desk }
    }

    fn change(w: &World, c: Change) {
        let mut g = w.d.inner.lock().unwrap();
        g.team.as_mut().unwrap().project_change(&w.d.key, "api", &c).unwrap();
    }

    fn wire(session: &str, seq: u64, repo: &str) -> WireEvent {
        WireEvent {
            session: session.into(),
            seq,
            at: crate::util::now_ms(),
            label: "api-codex".into(),
            agent: "codex".into(),
            repo: Some(repo.into()),
            kind: "tool".into(),
            tool: Some("Edit".into()),
            class: Some("edit".into()),
            target: Some("src/lib.rs".into()),
        }
    }

    fn ulid() -> String {
        ulid::Ulid::generate().to_string()
    }

    /// Kept here, by machine and session: (origin, person, session, seq).
    fn kept(d: &super::Daemon) -> Vec<(String, String, String, u64)> {
        rows(d).into_iter().map(|e| (e.origin, e.person, e.ev.session, e.ev.seq)).collect()
    }

    #[tokio::test]
    async fn events_from_a_teammate_are_theirs_and_only_what_this_machine_may_see() {
        let w = world();
        let (s, t) = (ulid(), ulid());
        // A WireEvent names no origin and no person (the struct has no such fields): both come from the link and the
        // roster.
        assert!(!w.d.take_activity(w.bob.public(), vec![wire(&s, 1, "acme/api")], true));
        assert_eq!(kept(&w.d), [(w.bob.public().to_string(), "bob".into(), s.clone(), 1)]);
        // Bob's session in a repository no project of theirs lists: not this machine's to see.
        w.d.take_activity(w.bob.public(), vec![wire(&t, 1, "acme/web")], true);
        // Carol's machine says its event is in acme/api: carol is in no project with alex, so it is dropped.
        w.d.take_activity(w.carol.public(), vec![wire(&ulid(), 1, "acme/api")], true);
        // A machine outside the team.
        w.d.take_activity(SecretKey::generate().public(), vec![wire(&ulid(), 1, "acme/api")], true);
        assert_eq!(kept(&w.d).len(), 1);
        // Alex's own desktop: every session, in any repository.
        let u = ulid();
        w.d.take_activity(w.desk.public(), vec![wire(&u, 1, "acme/web")], true);
        assert_eq!(kept(&w.d)[1], (w.desk.public().to_string(), "alex".into(), u, 1));
        // A gap: number 3 after 1. Not for a replay, nor for history, which is what fills it.
        assert!(w.d.take_activity(w.bob.public(), vec![wire(&s, 3, "acme/api")], true));
        assert!(!w.d.take_activity(w.bob.public(), vec![wire(&s, 1, "acme/api")], true));
        assert!(!w.d.take_activity(w.bob.public(), vec![wire(&s, 3, "acme/api")], true));
        assert!(!w.d.take_activity(w.bob.public(), vec![wire(&s, 2, "acme/api")], false));
        assert!(!w.d.take_activity(w.bob.public(), vec![wire(&s, 4, "acme/api"), wire(&s, 5, "acme/api")], true));
        // A new session that starts past 1: this machine missed its start.
        assert!(w.d.take_activity(w.bob.public(), vec![wire(&ulid(), 2, "acme/api")], true));
        let bobs: Vec<u64> = kept(&w.d).into_iter().filter(|k| k.2 == s).map(|k| k.3).collect();
        assert_eq!(bobs, [1, 3, 2, 4, 5]);
        // Bad events are dropped, good ones in the same frame kept.
        let mut bad = wire(&ulid(), 1, "acme/api");
        bad.kind = "secret".into();
        let before = kept(&w.d).len();
        w.d.take_activity(w.bob.public(), vec![bad, wire(&ulid(), 1, "acme/api")], false);
        assert_eq!(kept(&w.d).len(), before + 1);
    }

    /// This machine's own events, put straight in its log.
    fn own(d: &super::Daemon, events: Vec<WireEvent>) {
        let me = d.key.public().to_string();
        let events: Vec<Event> = events
            .into_iter()
            .map(|ev| Event { id: 0, origin: me.clone(), person: d.person.clone(), received_at: ev.at, ev })
            .collect();
        d.inner.lock().unwrap().store.activity_insert(&events).unwrap();
    }

    /// The biggest event there can be, in `repo`.
    fn biggest(session: &str, seq: u64, repo: &str) -> WireEvent {
        WireEvent {
            // As many digits as a number can have (the store keeps it as a signed 64-bit integer).
            seq: i64::MAX as u64 - 10_000 + seq,
            at: i64::MAX / 2,
            label: "l".repeat(64),
            agent: "a".repeat(32),
            kind: "prompt".into(),
            tool: Some("t".repeat(100)),
            class: Some("subagent".into()),
            target: Some(format!("{}/{}", "d".repeat(127), "f".repeat(128))),
            ..wire(session, seq, repo)
        }
    }

    /// Pulls everything `peer` may have, a page at a time, moving each cursor as the network does.
    fn pull_all(d: &super::Daemon, peer: &iroh::EndpointId) -> (Vec<WireEvent>, usize) {
        let mut cursors: Vec<Cursor> = Vec::new();
        let mut all = Vec::new();
        for pages in 1.. {
            let (events, more) = d.serve_history(peer, cursors.clone());
            let frame =
                serde_json::to_vec(&crate::net::Wire::ActivityHistory { events: events.clone(), more }).unwrap();
            assert!(events.len() <= activity::HISTORY_REPLY_EVENTS && frame.len() <= activity::HISTORY_REPLY_BYTES);
            for e in &events {
                match cursors.iter_mut().find(|c| c.session == e.session) {
                    Some(c) => c.after = c.after.max(e.seq),
                    None => cursors.push(Cursor { session: e.session.clone(), after: e.seq }),
                }
            }
            all.extend(events);
            if !more {
                return (all, pages);
            }
            assert!(pages < 100, "pages never end");
        }
        unreachable!()
    }

    #[tokio::test]
    async fn history_comes_in_pages_of_bounded_size_each_visible_event_once() {
        let w = world();
        let sessions: Vec<String> = (0..5).map(|_| ulid()).collect();
        // 5000 events of the biggest size, sessions interleaved; every fifth in a repository bob may not see.
        let mut events = Vec::new();
        for i in 0..5000u64 {
            let repo = if i % 5 == 0 { "acme/web".to_string() } else { long_repo() };
            events.push(biggest(&sessions[(i % 5) as usize], i / 5 + 1, &repo));
        }
        // `at` as the origin wrote it, within the cutoff.
        events.iter_mut().for_each(|e| e.at = crate::util::now_ms());
        own(&w.d, events.clone());
        let (got, pages) = pull_all(&w.d, &w.bob.public());
        let visible: Vec<&WireEvent> = events.iter().filter(|e| e.repo.as_deref() != Some("acme/web")).collect();
        assert_eq!(got.len(), visible.len());
        let mut ids: Vec<(String, u64)> = got.iter().map(|e| (e.session.clone(), e.seq)).collect();
        ids.sort();
        ids.dedup();
        assert_eq!(ids.len(), visible.len(), "each once");
        assert!(got.iter().all(|e| e.repo.as_deref() != Some("acme/web")), "never a repository bob may not see");
        // The size stopped each page, not the count.
        let bytes: usize = visible.iter().map(|e| serde_json::to_vec(e).unwrap().len() + 1).sum();
        assert!(pages > bytes / activity::HISTORY_REPLY_BYTES, "{pages} pages for {bytes} bytes");
        assert!(w.d.serve_history(&w.bob.public(), Vec::new()).0.len() < activity::HISTORY_REPLY_EVENTS);
        // Alex's own desktop sees all of them; carol and a stranger none.
        assert_eq!(pull_all(&w.d, &w.desk.public()).0.len(), 5000);
        assert_eq!(w.d.serve_history(&w.carol.public(), Vec::new()), (Vec::new(), false));
        assert_eq!(w.d.serve_history(&SecretKey::generate().public(), Vec::new()), (Vec::new(), false));
    }

    #[tokio::test]
    async fn history_of_small_events_stops_at_a_page_of_events() {
        let w = world();
        let s = ulid();
        own(&w.d, (1..=5000).map(|n| wire(&s, n, "acme/api")).collect());
        let (first, more) = w.d.serve_history(&w.bob.public(), Vec::new());
        assert!(more);
        assert_eq!(first.len(), activity::HISTORY_REPLY_EVENTS);
        // After a cursor: only what comes after it.
        let (rest, more) = w.d.serve_history(&w.bob.public(), vec![Cursor { session: s.clone(), after: 4990 }]);
        assert_eq!((rest.len(), more), (10, false));
        let (got, pages) = pull_all(&w.d, &w.bob.public());
        assert_eq!((got.len(), pages), (5000, 3));
        // Another machine's events kept here are never served: only the machine they are from serves them.
        let theirs = ulid();
        w.d.take_activity(w.desk.public(), vec![wire(&theirs, 1, "acme/api")], true);
        assert!(pull_all(&w.d, &w.bob.public()).0.iter().all(|e| e.session != theirs));
    }

    #[tokio::test]
    async fn what_this_machine_may_no_longer_see_goes() {
        let w = world();
        let (b, c) = (ulid(), ulid());
        own(&w.d, vec![wire(&ulid(), 1, "acme/web")]);
        w.d.take_activity(w.bob.public(), vec![wire(&b, 1, "acme/api")], true);
        w.d.take_activity(w.desk.public(), vec![wire(&c, 1, "acme/web")], true);
        w.d.activity_rescope();
        assert_eq!(kept(&w.d).len(), 3, "nothing changed");
        // Bob is taken out of the project: his events go, alex's desktop's stay.
        change(&w, Change { remove: vec!["bob".into()], ..Default::default() });
        w.d.activity_rescope();
        let origins: Vec<String> = kept(&w.d).into_iter().map(|k| k.0).collect();
        assert_eq!(origins, [w.d.key.public().to_string(), w.desk.public().to_string()]);
        // Back in, and the project archived: his events go again.
        change(&w, Change { add: vec!["bob".into()], ..Default::default() });
        w.d.take_activity(w.bob.public(), vec![wire(&b, 2, "acme/api")], true);
        assert_eq!(kept(&w.d).len(), 3);
        change(&w, Change { archive: true, ..Default::default() });
        w.d.activity_rescope();
        assert_eq!(kept(&w.d).len(), 2);
        // Leaving the team: every teammate's event goes, this machine's own stay.
        w.d.inner.lock().unwrap().team = None;
        w.d.activity_rescope();
        assert_eq!(kept(&w.d).into_iter().map(|k| k.0).collect::<Vec<_>>(), [w.d.key.public().to_string()]);
    }

    #[tokio::test]
    async fn a_machine_removed_from_the_team_loses_its_events_here() {
        let w = world();
        w.d.take_activity(w.desk.public(), vec![wire(&ulid(), 1, "acme/web")], true);
        w.d.take_activity(w.bob.public(), vec![wire(&ulid(), 1, "acme/api")], true);
        {
            let mut g = w.d.inner.lock().unwrap();
            let t = g.team.as_mut().unwrap();
            t.put_member(&w.d.key, w.desk.public(), "alex", "desk", false);
        }
        w.d.activity_rescope();
        assert_eq!(kept(&w.d).into_iter().map(|k| k.1).collect::<Vec<_>>(), ["bob"]);
        // And the event of a removed machine that comes anyway is not taken.
        w.d.take_activity(w.desk.public(), vec![wire(&ulid(), 1, "acme/web")], true);
        assert_eq!(kept(&w.d).len(), 1);
        w.d.activity_forget_team(&w.d.inner.lock().unwrap());
        assert!(kept(&w.d).is_empty());
    }

    #[tokio::test]
    async fn new_events_go_only_to_the_machines_that_may_see_them() {
        let w = world();
        let me = w.d.key.public().to_string();
        let ev = |repo: &str| Event {
            id: 1,
            origin: me.clone(),
            person: "alex".into(),
            received_at: 0,
            ev: wire(&ulid(), 1, repo),
        };
        let events = [ev("acme/api"), ev("acme/web")];
        let repos = |peer: &iroh::EndpointId| {
            w.d.activity_visible(peer, &events).into_iter().map(|e| e.repo.unwrap()).collect::<Vec<_>>()
        };
        assert_eq!(repos(&w.bob.public()), ["acme/api"]);
        assert_eq!(repos(&w.desk.public()), ["acme/api", "acme/web"]);
        assert!(repos(&w.carol.public()).is_empty());
        // Nor is carol's machine asked or answered at all, while bob's and alex's own are.
        assert!(w.d.activity_peer(&w.bob.public()) && w.d.activity_peer(&w.desk.public()));
        assert!(!w.d.activity_peer(&w.carol.public()) && !w.d.activity_peer(&SecretKey::generate().public()));
        // Only this machine's own: another's event kept here is never passed on.
        let theirs = Event { origin: w.desk.public().to_string(), ..ev("acme/api") };
        assert!(w.d.activity_visible(&w.bob.public(), &[theirs]).is_empty());
        // A hook's events wait for the lock to go, then are taken to be passed on.
        w.d.hook(hook("codex", "t1", "start", Some(ActivityInput::default()))).await.unwrap();
        assert!(w.d.inner.lock().unwrap().activity_out.is_empty());
    }

    #[test]
    fn presence_says_this_engine_takes_activity_frames() {
        let d = test_daemon(Config::default());
        assert!(d.presence_of(Vec::new()).has(activity::FEATURE));
    }
}
