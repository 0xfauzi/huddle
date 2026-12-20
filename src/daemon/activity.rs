//! The activity log of this machine's sessions: recorded from their hooks, and shown by `huddle watch`.

use super::{Daemon, Inner, MAX_WAIT, log};
use crate::{
    activity::{self, Event, WireEvent},
    project::repo_key,
    proto::{ActivityFilter, ActivityInput, ActivityPage, ActivityRow, WatchCursor},
    util,
};
use anyhow::{Result, anyhow};
use iroh::EndpointId;
use std::{sync::Arc, time::Duration};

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
        }
        Ok(events)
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
    pub(super) fn activity_prune(&self) {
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
    use crate::{config::Config, proto::*};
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
}
