//! The activity log of this machine's sessions: recorded from their hooks, and shown by `huddle watch`.

use super::{Daemon, Inner, MAX_WAIT, log};
use crate::{
    activity::{self, Cursor, Event, Overlap, Side, WireEvent},
    config::Policy,
    project::{Project, may_see, repo_key},
    proto::{
        ActivityFilter, ActivityInput, ActivityPage, ActivityRow, Digest, DigestPerson, DigestSession, OverlapRow,
        Party, WatchCursor,
    },
    team::TeamState,
    util,
};
use anyhow::{Result, anyhow};
use iroh::EndpointId;
use std::{
    collections::{BTreeMap, BTreeSet, HashMap, HashSet},
    sync::Arc,
    time::Duration,
};

/// At most this many events in one `ActivitySince` answer.
const WATCH_PAGE: usize = 500;
/// A history answer reads this machine's events this many at a time, holding the lock only while it reads them.
const HISTORY_READ: usize = 2000;
const DAY_MS: i64 = 86_400_000;

impl Daemon {
    /// The repository and the branch of `cwd`, for the log. The branch is read now, not from what is remembered of the
    /// folder: it is switched in the middle of a session.
    pub(super) async fn activity_on(&self, cwd: Option<&str>) -> Option<Box<(String, String)>> {
        if !self.cfg().activity.capture {
            return None;
        }
        let git = self.git(cwd.filter(|c| !c.is_empty())?).await;
        let branch = super::history::head_branch(std::path::Path::new(&git.root?))?;
        Some(Box::new((git.repo?, branch)))
    }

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
        // A shell session (`huddle status --session`) says what it is at, not that a prompt came: busy begins work,
        // idle ends it.
        let kind = match (agent, kind) {
            ("shell", "busy") => "start",
            ("shell", "idle") => "stop",
            _ => kind,
        };
        if !self.cfg().activity.capture || agent == "cli" || !activity::KINDS.contains(&kind) {
            return Ok(Vec::new());
        }
        let on = input.on;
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
        let (session, first, label) = g.store.activity_next(key, count, now, &label_slug(label))?;
        // Only with an event of that very repository: who may see another one is not told what this one is on.
        let branch = on.filter(|on| Some(on.0.as_str()) == repo && activity::plain_branch(&on.1)).map(|on| on.1);
        let wire = |seq: u64, target: Option<String>| WireEvent {
            session: session.clone(),
            seq,
            at: now,
            label: label.clone(),
            agent: cut(&util::slug(agent), 32),
            repo: repo.map(repo_key).filter(|r| r.len() <= 100),
            kind: kind.to_string(),
            tool: tool.clone(),
            class: class.map(str::to_string),
            target,
            branch: branch.clone(),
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
        for e in &events {
            if let Err(e) = self.check_overlap(g, e) {
                log(&format!("overlap not checked: {e:#}"));
            }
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
        let keep_ms = i64::from(self.cfg().activity.keep_days) * DAY_MS;
        let me = self.key.public();
        if peer == me {
            return false;
        }
        let mut g = self.inner.lock().unwrap();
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
            Ok(ids) if !ids.is_empty() => {
                self.activity_arrived.notify_waiters();
                // One machine never holds more than the whole log's worth here, between prunes too.
                if let Err(e) = g.store.activity_cap_origin(&origin, self.cfg().activity.max_events) {
                    log(&format!("activity from {} not capped: {e:#}", peer.fmt_short()));
                }
            }
            Ok(_) => {}
            Err(e) => log(&format!("activity from {} not kept: {e:#}", peer.fmt_short())),
        }
        // Replayed events too: a pair is kept once, and one whose other side came later is found now.
        for e in &kept {
            if let Err(e) = self.check_overlap(&mut g, e) {
                log(&format!("overlap not checked: {e:#}"));
                break;
            }
        }
        gap
    }

    /// This machine's own events that `peer` asked for: after each session's cursor (a session not named: from its
    /// first), only those `peer` may see now, in the order they were logged, up to a frame's worth. With more left,
    /// says so: `peer` asks again from where this leaves off.
    pub fn serve_history(&self, peer: &EndpointId, cursors: Vec<Cursor>) -> (Vec<WireEvent>, bool) {
        let me = self.key.public();
        let origin = me.to_string();
        let cutoff = util::now_ms() - i64::from(self.cfg().activity.keep_days) * DAY_MS;
        let after: HashMap<String, u64> =
            cursors.into_iter().take(activity::MAX_PULL_CURSORS).map(|c| (c.session, c.after)).collect();
        // Which repositories' events `peer` may see is worked out once; only those are read, a part at a time, and
        // the lock every hook waits on is let go between parts.
        let repos: Vec<Option<String>> = {
            let g = self.inner.lock().unwrap();
            let Some(team) = g.team.as_ref() else { return (Vec::new(), false) };
            let mine = team.scope(&me);
            match g.store.activity_repos(&origin) {
                Ok(repos) => repos
                    .into_iter()
                    .filter(|r| may_see(team, &mine, &self.person, peer, r.as_deref(), false))
                    .collect(),
                Err(e) => {
                    log(&format!("activity history not read: {e:#}"));
                    return (Vec::new(), false);
                }
            }
        };
        if repos.is_empty() {
            return (Vec::new(), false);
        }
        // The frame around the events: `{"t":"activity_history","events":[],"more":true}`, with room to spare.
        let mut bytes: usize = 64;
        let mut out = Vec::new();
        let mut last = 0;
        loop {
            let rows = {
                let g = self.inner.lock().unwrap();
                g.store.activity_own_page(&origin, cutoff, Some(&repos), last, HISTORY_READ)
            };
            let rows = match rows {
                Ok(rows) => rows,
                Err(e) => {
                    log(&format!("activity history not read: {e:#}"));
                    return (out, false);
                }
            };
            let done = rows.len() < HISTORY_READ;
            for e in rows {
                last = e.id;
                if e.ev.seq <= after.get(&e.ev.session).copied().unwrap_or(0) {
                    continue;
                }
                let size = serde_json::to_vec(&e.ev).map_or(usize::MAX, |v| v.len()) + 1;
                if out.len() >= activity::HISTORY_REPLY_EVENTS
                    || bytes.saturating_add(size) > activity::HISTORY_REPLY_BYTES
                {
                    return (out, true);
                }
                bytes += size;
                out.push(e.ev);
            }
            if done {
                return (out, false);
            }
        }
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
                let admitted = team.admitted();
                for (origin, repo) in g.store.activity_pairs(&me.to_string())? {
                    let o = origin.parse::<EndpointId>().ok();
                    // A machine taken out keeps what it did before (the Team draws its days up to the cut, as
                    // ?p9=removed does); only what it did from then on goes. Those events were seen here then.
                    let out = o.and_then(|o| team.member(&o).filter(|m| !m.active && admitted.contains(&o)));
                    if let Some(m) = out {
                        gone += g.store.activity_delete_from(&origin, repo.as_deref(), m.ts)?;
                        continue;
                    }
                    let keep = o.is_some_and(|o| {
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

    /// Logs a hook event, logging (not failing) when it can't: the activity log never breaks a hook. Returns the
    /// events it kept.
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
    ) -> Vec<Event> {
        self.record_activity(g, key, agent, kind, input, label, repo, now).unwrap_or_else(|e| {
            log(&format!("activity not logged: {e:#}"));
            Vec::new()
        })
    }

    /// Events and overlaps this machine may show after `after`, from `since` on while `after` is at the start, that
    /// pass `filter`. With none yet, waits up to `wait_secs` for one.
    #[cfg(test)]
    pub(super) async fn activity_since(
        self: &Arc<Self>,
        after: WatchCursor,
        since: Option<i64>,
        filter: ActivityFilter,
        wait_secs: u64,
    ) -> Result<ActivityPage> {
        self.activity_since_with(after, since, filter, wait_secs, false, false).await
    }

    /// As `activity_since`; with `content`, also the content this machine holds under watch-full grants (see
    /// `watchfull`), and with `notices`, the watching notices of this machine's person's sessions.
    pub(super) async fn activity_since_with(
        self: &Arc<Self>,
        after: WatchCursor,
        since: Option<i64>,
        filter: ActivityFilter,
        wait_secs: u64,
        content: bool,
        notices: bool,
    ) -> Result<ActivityPage> {
        let shown = self.shown(&filter)?;
        let events_since = if after.events == 0 { since.unwrap_or(0) } else { 0 };
        let overlaps_since = if after.overlaps == 0 { since.unwrap_or(0) } else { 0 };
        let deadline = tokio::time::Instant::now() + Duration::from_secs(wait_secs.min(MAX_WAIT));
        let mut cursor = after;
        loop {
            // Register interest before looking, so an event logged in between still wakes us.
            let arrived = self.activity_arrived.notified();
            tokio::pin!(arrived);
            arrived.as_mut().enable();
            let (rows, overlaps, team) = {
                let g = self.inner.lock().unwrap();
                let (rows, next) = g.store.activity_page(cursor.events, events_since, WATCH_PAGE)?;
                cursor.events = cursor.events.max(next);
                let (overlaps, next) = g.store.overlap_page(cursor.overlaps, overlaps_since, WATCH_PAGE)?;
                cursor.overlaps = cursor.overlaps.max(next);
                (rows, overlaps, g.team.clone())
            };
            let scanned = !rows.is_empty() || !overlaps.is_empty();
            let events: Vec<ActivityRow> =
                rows.into_iter().filter(|e| shown.event(e)).map(|e| self.activity_row(team.as_ref(), e)).collect();
            let overlaps: Vec<OverlapRow> =
                overlaps.into_iter().filter(|o| shown.overlap(o)).map(|o| self.overlap_row(team.as_ref(), o)).collect();
            let (rows, next) = if content {
                self.content_after(cursor.content, |origin, r| shown.content(origin, r))
            } else {
                (Vec::new(), cursor.content)
            };
            let scanned = scanned || next > cursor.content;
            cursor.content = next;
            let notices_since = if after.notices == 0 { since.unwrap_or(0) } else { 0 };
            let (watching, next) = if notices {
                self.notices_after(cursor.notices, |n| n.since >= notices_since && shown.notice(&self.person))
            } else {
                (Vec::new(), cursor.notices)
            };
            let scanned = scanned || next > cursor.notices;
            cursor.notices = next;
            if !events.is_empty()
                || !overlaps.is_empty()
                || !rows.is_empty()
                || !watching.is_empty()
                || tokio::time::Instant::now() >= deadline
            {
                return Ok(ActivityPage { events, overlaps, cursor, content: rows, watching });
            }
            // Everything on that page was filtered out: there may be more after it.
            if scanned {
                continue;
            }
            let _ = tokio::time::timeout_at(deadline, arrived).await;
        }
    }

    /// What `filter` lets through, its project looked up once. An unknown project is an error.
    fn shown(&self, filter: &ActivityFilter) -> Result<Shown> {
        let project = match &filter.project {
            Some(p) => {
                let team = self.team_state().ok_or_else(|| anyhow!("not in a team, so there is no project '{p}'"))?;
                Some(team.project(p)?)
            }
            None => None,
        };
        Ok(Shown {
            project,
            person: filter.person.as_deref().map(util::slug),
            session: filter.session.clone(),
            me: self.key.public().to_string(),
        })
    }

    /// The name of the machine `origin` (an endpoint id): this one's own, the roster's, or the start of its id.
    fn machine_of(&self, team: Option<&TeamState>, origin: &str) -> String {
        if origin == self.key.public().to_string() {
            return self.machine.clone();
        }
        let member =
            origin.parse::<EndpointId>().ok().and_then(|o| team.and_then(|t| t.member(&o)).map(|m| m.machine.clone()));
        member.unwrap_or_else(|| origin.chars().take(10).collect())
    }

    fn activity_row(&self, team: Option<&TeamState>, e: Event) -> ActivityRow {
        ActivityRow {
            id: e.id,
            machine: self.machine_of(team, &e.origin),
            mine: e.origin == self.key.public().to_string(),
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
    }

    fn overlap_row(&self, team: Option<&TeamState>, o: Overlap) -> OverlapRow {
        let party = |s: Side| Party { machine: self.machine_of(team, &s.origin), person: s.person, label: s.label };
        OverlapRow { id: o.id, repo: o.repo, target: o.target, a: party(o.a), b: party(o.b), at: o.at }
    }

    /// After an event is kept: if it edited or wrote a file of a repository, notes each session of another person
    /// that edited or wrote the same file within `overlap_minutes` of it. A pair of sessions is noted once per file.
    pub(super) fn check_overlap(&self, g: &mut Inner, ev: &Event) -> Result<()> {
        let w = &ev.ev;
        let (Some(repo), Some(target), Some("edit" | "write")) = (&w.repo, &w.target, w.class.as_deref()) else {
            return Ok(());
        };
        let window = i64::from(self.cfg().activity.overlap_minutes) * 60_000;
        let this = Side {
            origin: ev.origin.clone(),
            session: w.session.clone(),
            person: ev.person.clone(),
            label: w.label.clone(),
        };
        let mut new = false;
        for (other, at) in g.store.overlap_candidates(repo, target, &ev.person, w.at, window)? {
            new |= g.store.overlap_insert(repo, target, &this, &other, at.max(w.at))?.is_some();
        }
        if new {
            self.activity_arrived.notify_waiters();
        }
        Ok(())
    }

    /// The overlaps this machine's session `key` has not been told of yet, one line each, now noted as told. Not the
    /// message path: no message, receipt or wake comes of it.
    pub(super) fn overlap_notes(&self, g: &mut Inner, key: &str) -> Option<String> {
        let me = self.key.public().to_string();
        let session = g.store.activity_session_of(key).ok().flatten()?;
        let untold = match g.store.overlap_untold(&me, &session) {
            Ok(untold) if !untold.is_empty() => untold,
            Ok(_) => return None,
            Err(e) => {
                log(&format!("overlaps not read: {e:#}"));
                return None;
            }
        };
        let minutes = self.cfg().activity.overlap_minutes;
        // What a teammate chose (its session's label) reaches this session's agent only as their messages would: not
        // at all from a person whose messages are refused, and without the label from one whose messages are held.
        let lines: Vec<String> = untold
            .iter()
            .filter_map(|o| {
                let other = if o.a.origin == me && o.a.session == session { &o.b } else { &o.a };
                let who = match self.cfg().policy_for(&other.person) {
                    Policy::Refuse => return None,
                    Policy::Hold => util::printable(&other.person),
                    Policy::Accept => format!("{}/{}", util::printable(&other.person), util::printable(&other.label)),
                };
                Some(format!(
                    "Huddle: {who} ({}) also edited {} in {} within the last {minutes} minutes.",
                    util::printable(&self.machine_of(g.team.as_ref(), &other.origin)),
                    util::printable(&o.target),
                    util::printable(&o.repo),
                ))
            })
            .collect();
        let ids: Vec<i64> = untold.iter().map(|o| o.id).collect();
        if let Err(e) = g.store.overlap_mark_told(&ids) {
            log(&format!("overlaps not marked told: {e:#}"));
        }
        (!lines.is_empty()).then(|| lines.join("\n"))
    }

    /// What the sessions this machine may show did from `since` on, before `until` (None: up to now), that pass
    /// `filter`: per person and per session, and the overlaps in that time. Worked out here; nothing is sent.
    pub(super) fn activity_digest(&self, since: i64, until: Option<i64>, filter: ActivityFilter) -> Result<Digest> {
        let shown = self.shown(&filter)?;
        let (events, overlaps, team) = {
            let g = self.inner.lock().unwrap();
            (g.store.activity_range(since, until)?, g.store.overlap_range(since, until)?, g.team.clone())
        };
        let team = team.as_ref();
        #[derive(Default)]
        struct Acc {
            s: DigestSession,
            calls: HashSet<(i64, Option<String>, Option<String>)>,
            edited: HashMap<String, u64>,
        }
        let mut people: BTreeMap<String, BTreeMap<(String, String), Acc>> = BTreeMap::new();
        for e in events.into_iter().filter(|e| shown.event(e)) {
            let w = e.ev;
            let acc = people.entry(e.person).or_default().entry((e.origin.clone(), w.session)).or_insert_with(|| Acc {
                s: DigestSession {
                    machine: self.machine_of(team, &e.origin),
                    first_at: w.at,
                    last_at: w.at,
                    ..DigestSession::default()
                },
                ..Acc::default()
            });
            let s = &mut acc.s;
            s.label = w.label;
            s.agent = w.agent;
            if w.repo.is_some() {
                s.repo = w.repo;
            }
            s.first_at = s.first_at.min(w.at);
            s.last_at = s.last_at.max(w.at);
            match w.kind.as_str() {
                "prompt" => s.prompts += 1,
                "end" => s.ended = true,
                "tool" => {
                    let class = w.class.clone().unwrap_or_else(|| "other".into());
                    // One call with several targets is logged as several events at the same time.
                    if acc.calls.insert((w.at, w.tool.clone(), w.class.clone())) {
                        s.tools += 1;
                        *s.by_class.entry(class.clone()).or_default() += 1;
                        if class == "shell"
                            && let Some(kind) = &w.target
                        {
                            *s.commands.entry(kind.clone()).or_default() += 1;
                        }
                    }
                    if matches!(class.as_str(), "edit" | "write")
                        && let Some(file) = w.target
                    {
                        *acc.edited.entry(file).or_default() += 1;
                    }
                }
                _ => {}
            }
        }
        let people = people
            .into_iter()
            .map(|(person, sessions)| {
                let mut files = BTreeSet::new();
                let mut sessions: Vec<DigestSession> = sessions
                    .into_values()
                    .map(|mut acc| {
                        files.extend(acc.edited.keys().map(|f| (acc.s.repo.clone(), f.clone())));
                        let mut edited: Vec<(String, u64)> = acc.edited.into_iter().collect();
                        edited.sort_by(|x, y| y.1.cmp(&x.1).then_with(|| x.0.cmp(&y.0)));
                        edited.truncate(10);
                        acc.s.edited = edited;
                        acc.s
                    })
                    .collect();
                sessions.sort_by(|x, y| x.first_at.cmp(&y.first_at).then_with(|| x.label.cmp(&y.label)));
                DigestPerson {
                    person,
                    prompts: sessions.iter().map(|s| s.prompts).sum(),
                    tools: sessions.iter().map(|s| s.tools).sum(),
                    edited_files: files.len() as u64,
                    sessions,
                }
            })
            .collect();
        let overlaps = overlaps.into_iter().filter(|o| shown.overlap(o)).map(|o| self.overlap_row(team, o)).collect();
        Ok(Digest { since, until: until.unwrap_or_else(util::now_ms), people, overlaps })
    }

    /// The events and overlaps from `since` to before `until` that `filter` lets through, as `huddle watch` shows
    /// them (the page's summary of a day or a week). Nothing is sent.
    pub(super) fn activity_rows(
        &self,
        since: i64,
        until: i64,
        filter: ActivityFilter,
    ) -> Result<(Vec<ActivityRow>, Vec<OverlapRow>)> {
        let shown = self.shown(&filter)?;
        let (events, overlaps, team) = {
            let g = self.inner.lock().unwrap();
            (g.store.activity_range(since, Some(until))?, g.store.overlap_range(since, Some(until))?, g.team.clone())
        };
        let team = team.as_ref();
        let events = events.into_iter().filter(|e| shown.event(e)).map(|e| self.activity_row(team, e)).collect();
        let overlaps = overlaps.into_iter().filter(|o| shown.overlap(o)).map(|o| self.overlap_row(team, o)).collect();
        Ok((events, overlaps))
    }

    /// Drops what the log keeps no longer: events older than `keep_days`, then the earliest to arrive beyond
    /// `max_events`.
    pub fn activity_prune(&self) {
        let cfg = self.cfg();
        let a = &cfg.activity;
        let cutoff = util::now_ms() - i64::from(a.keep_days) * DAY_MS;
        let g = self.inner.lock().unwrap();
        match g.store.activity_prune(cutoff, a.max_events, &self.key.public().to_string()) {
            Ok(0) => {}
            Ok(n) => log(&format!("activity log: {n} old events dropped")),
            Err(e) => log(&format!("activity log not pruned: {e:#}")),
        }
    }

    /// What a teammate's machine `peer` says its sessions' activity goes by now (`SessionInfo::label`): its events
    /// here go by it too, only that machine's own events of its own sessions. A name someone chose there reaches every
    /// view here at once, before the session does anything more.
    pub fn presence_labels(&self, peer: &EndpointId, p: &crate::net::Presence) {
        let origin = peer.to_string();
        let mut changed = false;
        {
            let g = self.inner.lock().unwrap();
            for s in &p.sessions {
                if let (Some(id), Some(label)) = (&s.activity, &s.label) {
                    changed |= g.store.activity_relabel(&origin, id, &label_slug(label)).unwrap_or(false);
                }
            }
        }
        if changed {
            self.activity_arrived.notify_waiters();
        }
    }

    /// The sessions of this machine that run live and that teammates may join: hosted here (`joined`), whether live
    /// sessions of the page or hosted with `huddle host`, by activity id.
    pub(super) fn hosting_ids(&self) -> HashSet<String> {
        self.joined.lock().unwrap().hosted.keys().cloned().collect()
    }

    /// The teammates' sessions their Huddle runs as live sessions, which take mail only into their next turn, as their
    /// machines' presence says: only sessions this machine is told of and whose activity it holds, by activity id.
    pub(super) fn remote_turns_only_ids(&self) -> HashSet<String> {
        let Some(net) = self.net() else { return HashSet::new() };
        let remotes = net.remotes();
        let g = self.inner.lock().unwrap();
        let mut out = HashSet::new();
        for (peer, r) in &remotes {
            let origin = peer.to_string();
            for s in r.presence.sessions.iter().filter(|s| s.turns_only) {
                if let Some(id) = &s.activity
                    && g.store.activity_known(&origin, id).unwrap_or(false)
                {
                    out.insert(id.clone());
                }
            }
        }
        out
    }

    /// The teammates' sessions that run live, hosted from their machines, as those machines' presence says: only
    /// sessions this machine is told of and whose activity it holds, by activity id.
    pub(super) fn remote_hosted_ids(&self) -> HashSet<String> {
        let Some(net) = self.net() else { return HashSet::new() };
        let remotes = net.remotes();
        let g = self.inner.lock().unwrap();
        let mut out = HashSet::new();
        for (peer, r) in &remotes {
            let origin = peer.to_string();
            for s in r.presence.sessions.iter().filter(|s| s.hosted) {
                if let Some(id) = &s.activity
                    && g.store.activity_known(&origin, id).unwrap_or(false)
                {
                    out.insert(id.clone());
                }
            }
        }
        out
    }

    /// What teammates' sessions say of themselves now, by activity id: `busy` or `idle` where their machine knows it,
    /// and, of a shell session (`huddle status --session`), the task it reported.
    pub(super) fn remote_states(&self) -> HashMap<String, (Option<String>, Option<String>)> {
        let Some(net) = self.net() else { return HashMap::new() };
        let remotes = net.remotes();
        let g = self.inner.lock().unwrap();
        let mut out = HashMap::new();
        for (peer, r) in remotes.iter().filter(|(_, r)| r.online) {
            let origin = peer.to_string();
            for s in &r.presence.sessions {
                if let Some(id) = &s.activity
                    && g.store.activity_known(&origin, id).unwrap_or(false)
                {
                    let state = Some(s.status.clone()).filter(|s| s == "busy" || s == "idle");
                    out.insert(id.clone(), (state, s.doing.clone().filter(|_| s.agent == "shell")));
                }
            }
        }
        out
    }

    /// What the sessions teammates' presences tell of wait for (a request their gate asked of named people), by
    /// activity id, where this machine holds the session's activity.
    pub(super) fn remote_waits(&self) -> HashMap<String, crate::proto::SessionWaits> {
        let Some(net) = self.net() else { return HashMap::new() };
        let remotes = net.remotes();
        let g = self.inner.lock().unwrap();
        let mut out = HashMap::new();
        for (peer, r) in &remotes {
            let origin = peer.to_string();
            for s in &r.presence.sessions {
                if let (Some(id), Some(w)) = (&s.activity, &s.waits)
                    && g.store.activity_known(&origin, id).unwrap_or(false)
                {
                    out.insert(id.clone(), w.clone());
                }
            }
        }
        out
    }

    /// The activity id of the session `name` that `peer`'s presence tells of, where this machine holds its activity
    /// (see `remote_activity_ids`).
    pub(super) fn remote_activity_of(&self, peer: &EndpointId, name: &str) -> Option<String> {
        let r = self.net()?.remotes().remove(peer)?;
        let id = r.presence.sessions.iter().find(|s| s.name == name)?.activity.clone()?;
        let known = self.inner.lock().unwrap().store.activity_known(&peer.to_string(), &id).unwrap_or(false);
        known.then_some(id)
    }

    /// The activity ids of teammates' running sessions, by `person/name`, as their machines' presence says: only
    /// sessions this machine is told of (the projects it shares decide) and whose activity it holds, from the machine
    /// that runs them, so that a machine can name only its own sessions' ids, and nothing is known here that was not.
    pub(super) fn remote_activity_ids(&self) -> HashMap<String, String> {
        let Some(net) = self.net() else { return HashMap::new() };
        let remotes = net.remotes();
        let Some(team) = self.team_state() else { return HashMap::new() };
        let g = self.inner.lock().unwrap();
        let mut out = HashMap::new();
        for (peer, r) in &remotes {
            // The person is the roster's, never what the machine says.
            let Some(person) = team.member(peer).filter(|_| team.is_active(peer)).map(|m| m.person.clone()) else {
                continue;
            };
            let origin = peer.to_string();
            for s in &r.presence.sessions {
                if let Some(id) = &s.activity
                    && g.store.activity_known(&origin, id).unwrap_or(false)
                {
                    out.insert(format!("{person}/{}", s.name), id.clone());
                }
            }
        }
        out
    }
}

/// Which rows a filter lets through: those of one person, or of sessions one project covers.
struct Shown {
    project: Option<Project>,
    person: Option<String>,
    /// One session's activity id.
    session: Option<String>,
    /// This machine's endpoint id.
    me: String,
}

impl Shown {
    fn in_project(p: &Project, me: &str, origin: &str) -> bool {
        origin == me || origin.parse::<EndpointId>().is_ok_and(|o| p.has(&o))
    }

    fn event(&self, e: &Event) -> bool {
        self.person.as_ref().is_none_or(|p| *p == e.person)
            && self.session.as_ref().is_none_or(|s| *s == e.ev.session)
            && self
                .project
                .as_ref()
                .is_none_or(|p| p.lists(e.ev.repo.as_deref()) && Self::in_project(p, &self.me, &e.origin))
    }

    /// Content from the machine `origin`: by its person, and its repository and machine for a project.
    fn content(&self, origin: &EndpointId, r: &crate::proto::ContentRow) -> bool {
        self.person.as_ref().is_none_or(|p| *p == r.person)
            && self.session.as_ref().is_none_or(|s| *s == r.session)
            && self.project.as_ref().is_none_or(|p| p.lists(r.repo.as_deref()) && p.has(origin))
    }

    /// Watching notices are about this person's own sessions (`me`).
    fn notice(&self, me: &str) -> bool {
        self.session.is_none() && self.person.as_ref().is_none_or(|p| p == me)
    }

    /// Either side passing is enough.
    fn overlap(&self, o: &Overlap) -> bool {
        self.person.as_ref().is_none_or(|p| *p == o.a.person || *p == o.b.person)
            && self.session.as_ref().is_none_or(|s| *s == o.a.session || *s == o.b.session)
            && self.project.as_ref().is_none_or(|p| {
                p.lists(Some(&o.repo))
                    && (Self::in_project(p, &self.me, &o.a.origin) || Self::in_project(p, &self.me, &o.b.origin))
            })
    }
}

/// `s` (a slug) cut to `max` bytes, without a dash at the end.
fn cut(s: &str, max: usize) -> String {
    s[..s.len().min(max)].trim_end_matches('-').to_string()
}

/// A session's name as its events' label: a slug of at most 64 bytes.
pub(super) fn label_slug(name: &str) -> String {
    cut(&util::slug(name), 64)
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
            claude: None,
            subagent: false,
            host: None,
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
            seen: None,
        }
    }

    fn edit(targets: &[&str]) -> Option<ActivityInput> {
        Some(ActivityInput {
            tool: Some("Edit".into()),
            targets: targets.iter().map(|t| t.to_string()).collect(),
            on: None,
        })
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
        let shell = Some(ActivityInput {
            tool: Some("Bash".into()),
            targets: vec!["git push --force S3CRET".into()],
            on: None,
        });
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
        // Antigravity's prompt hook at a model call that begins no turn: the hook sends no activity with it.
        d.hook(hook("antigravity", "c1", "prompt", None)).await.unwrap();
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
        world_with(Config::delivering())
    }

    fn world_with(cfg: Config) -> World {
        let d = Arc::new(test_daemon(Config { person: Some("alex".into()), ..cfg }));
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
            branch: None,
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
    async fn a_pull_ends_when_the_asker_keeps_nothing_it_is_sent() {
        let w = world();
        // 6500 of alex's events from five days ago, in two sessions: the asker keeps three days, so it drops them all.
        let (s, t) = (ulid(), ulid());
        let at = crate::util::now_ms() - 5 * super::DAY_MS;
        own(
            &w.d,
            (1..=6500).map(|n| WireEvent { at, ..wire(if n % 2 == 0 { &s } else { &t }, n, "acme/api") }).collect(),
        );
        let mut round = activity::PullRound::default();
        let (mut served, mut pages) = (0, 0);
        loop {
            let (events, more) = w.d.serve_history(&w.bob.public(), round.cursors(Vec::new()));
            served += events.len();
            pages += 1;
            assert!(pages <= activity::PULL_PAGES, "pages never end");
            // Nothing is kept: how far this machine has each session stays where it was.
            if !round.page(&[], &events, more) {
                break;
            }
        }
        assert_eq!((served, pages), (6500, 4));
        // A peer whose pages never end (they always say there is more, with new numbers) is asked a bounded number.
        let mut round = activity::PullRound::default();
        let mut asked = 1;
        while round.page(&[], &[wire(&s, asked.into(), "acme/api")], true) {
            asked += 1;
        }
        assert_eq!(asked, activity::PULL_PAGES);
        // The cursors of a round go first, ahead of the asker's own.
        let mut round = activity::PullRound::default();
        round.page(&[], &[wire(&s, 9, "acme/api")], true);
        let stored = vec![Cursor { session: t.clone(), after: 2 }, Cursor { session: s.clone(), after: 3 }];
        let cursors = round.cursors(stored);
        assert_eq!(cursors, [Cursor { session: t, after: 2 }, Cursor { session: s, after: 9 }]);
    }

    #[tokio::test]
    async fn a_teammate_that_sends_a_lot_never_pushes_out_this_machines_own_events() {
        let mut cfg = Config::default();
        cfg.activity.max_events = 100;
        let w = world_with(cfg);
        let s = ulid();
        own(&w.d, (1..=10).map(|n| wire(&s, n, "acme/api")).collect());
        let u = ulid();
        w.d.take_activity(w.desk.public(), (1..=20).map(|n| wire(&u, n, "acme/web")).collect(), true);
        // Bob's machine sends three frames of new sessions: it never holds more than the log's worth here.
        for _ in 0..3 {
            let flood: Vec<WireEvent> = (0..100).map(|_| wire(&ulid(), 1, "acme/api")).collect();
            w.d.take_activity(w.bob.public(), flood, true);
            let bobs = kept(&w.d).iter().filter(|k| k.1 == "bob").count();
            assert!(bobs <= 100, "{bobs}");
        }
        w.d.activity_prune();
        let count = |who: &str| kept(&w.d).iter().filter(|k| k.0 == who).count();
        let me = w.d.key.public().to_string();
        // This machine's own events all stay, and so do those of alex's desktop: bob's go down to what is left.
        assert_eq!(count(&me), 10);
        assert_eq!(count(&w.desk.public().to_string()), 20);
        assert_eq!(count(&w.bob.public().to_string()), 80);
        // And they are still there for a machine that asks later.
        assert_eq!(pull_all(&w.d, &w.desk.public()).0.len(), 10);
    }

    #[tokio::test]
    async fn history_reads_only_what_the_asker_may_see_events_in_no_repository_too() {
        let w = world();
        let s = ulid();
        let mut events: Vec<WireEvent> =
            (1..=3000).map(|n| wire(&s, n, if n % 3 == 0 { "acme/api" } else { "acme/web" })).collect();
        events.push(WireEvent { repo: None, ..wire(&s, 3001, "x") });
        own(&w.d, events);
        let (bobs, _) = pull_all(&w.d, &w.bob.public());
        assert_eq!(bobs.len(), 1000);
        assert!(bobs.iter().all(|e| e.repo.as_deref() == Some("acme/api")));
        let (desks, _) = pull_all(&w.d, &w.desk.public());
        assert_eq!(desks.len(), 3001);
        assert_eq!(desks.iter().filter(|e| e.repo.is_none()).count(), 1);
        // Carol may see none of them, and is sent nothing.
        assert_eq!(w.d.serve_history(&w.carol.public(), Vec::new()), (Vec::new(), false));
    }

    /// How long a pull takes to answer with 50,000 events of this machine's own, one in 50 of them in a repository the
    /// asker may see. Run by hand: `cargo test --release history_cost -- --ignored --nocapture`.
    #[tokio::test]
    #[ignore]
    async fn history_cost() {
        let w = world();
        let sessions: Vec<String> = (0..50).map(|_| ulid()).collect();
        let events: Vec<WireEvent> = (0..50_000u64)
            .map(|i| wire(&sessions[(i % 50) as usize], i / 50 + 1, if i % 50 == 0 { "acme/api" } else { "acme/web" }))
            .collect();
        own(&w.d, events);
        for (who, peer) in [("bob", w.bob.public()), ("desk", w.desk.public())] {
            let started = std::time::Instant::now();
            let (events, more) = w.d.serve_history(&peer, Vec::new());
            let bytes =
                serde_json::to_vec(&crate::net::Wire::ActivityHistory { events: events.clone(), more }).unwrap();
            println!("{who}: {:?}, {} events, {} bytes", started.elapsed(), events.len(), bytes.len());
        }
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
    async fn a_machine_removed_from_the_team_keeps_only_what_it_did_before_here() {
        let w = world();
        let before = WireEvent { at: crate::util::now_ms() - 60_000, ..wire(&ulid(), 1, "acme/web") };
        w.d.take_activity(w.desk.public(), vec![before], true);
        w.d.take_activity(w.bob.public(), vec![wire(&ulid(), 1, "acme/api")], true);
        {
            let mut g = w.d.inner.lock().unwrap();
            let t = g.team.as_mut().unwrap();
            t.put_member(&w.d.key, w.desk.public(), "alex", "desk", false);
            // One stamped after the removal (its clock ahead of this one's) that was kept before the entry came.
            let later = WireEvent { at: crate::util::now_ms() + 60_000, ..wire(&ulid(), 1, "acme/web") };
            let ev =
                Event { id: 0, origin: w.desk.public().to_string(), person: "alex".into(), received_at: 0, ev: later };
            g.store.activity_insert(&[ev]).unwrap();
        }
        assert_eq!(kept(&w.d).len(), 3);
        // The Team draws a person taken out up to the cut: what came before stays, what is stamped after goes.
        w.d.activity_rescope();
        let mut left = kept(&w.d).into_iter().map(|k| k.1).collect::<Vec<_>>();
        left.sort();
        assert_eq!(left, ["alex", "bob"]);
        // And the event of a removed machine that comes anyway is not taken.
        w.d.take_activity(w.desk.public(), vec![wire(&ulid(), 2, "acme/web")], true);
        assert_eq!(kept(&w.d).len(), 2);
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

    /// Logs this machine's own event as a hook would (in `repo`, at `at`), with its overlap check.
    fn log_own(d: &super::Daemon, session: &str, seq: u64, at: i64, ev: WireEvent) -> Event {
        let mut e = Event {
            id: 0,
            origin: d.key.public().to_string(),
            person: d.person.clone(),
            received_at: at,
            ev: WireEvent { session: session.into(), seq, at, ..ev },
        };
        let mut g = d.inner.lock().unwrap();
        e.id = g.store.activity_insert(std::slice::from_ref(&e)).unwrap()[0];
        d.check_overlap(&mut g, &e).unwrap();
        e
    }

    fn overlaps(d: &super::Daemon) -> Vec<crate::activity::Overlap> {
        d.inner.lock().unwrap().store.overlap_page(0, 0, 100).unwrap().0
    }

    fn with(kind: &str, class: Option<&str>, tool: Option<&str>, target: Option<&str>, repo: &str) -> WireEvent {
        WireEvent {
            kind: kind.into(),
            class: class.map(Into::into),
            tool: tool.map(Into::into),
            target: target.map(Into::into),
            ..wire("x", 1, repo)
        }
    }

    #[tokio::test]
    async fn two_peoples_sessions_writing_one_file_close_together_overlap_once_per_pair() {
        let w = world();
        let now = crate::util::now_ms();
        let a = ulid();
        log_own(&w.d, &a, 1, now, with("tool", Some("write"), Some("Write"), Some("src/lib.rs"), "acme/api"));
        assert!(overlaps(&w.d).is_empty(), "one session alone");
        // Bob's session edits the same file: one overlap, with alex's session and bob's.
        let b = ulid();
        w.d.take_activity(w.bob.public(), vec![wire(&b, 1, "acme/api")], true);
        let found = overlaps(&w.d);
        assert_eq!(found.len(), 1);
        let o = &found[0];
        assert_eq!((o.repo.as_str(), o.target.as_str()), ("acme/api", "src/lib.rs"));
        let mut people = [o.a.person.as_str(), o.b.person.as_str()];
        people.sort_unstable();
        assert_eq!(people, ["alex", "bob"]);
        assert!((&o.a.origin, &o.a.session) < (&o.b.origin, &o.b.session));
        // The same person's other session (alex's desktop) never overlaps with alex.
        w.d.take_activity(w.desk.public(), vec![wire(&ulid(), 1, "acme/api")], true);
        let desk: Vec<_> = overlaps(&w.d).into_iter().filter(|o| o.a.person == o.b.person).collect();
        assert!(desk.is_empty(), "{desk:?}");
        let count = || overlaps(&w.d).iter().filter(|o| o.a.session == a || o.b.session == a).count();
        assert_eq!(count(), 1, "alex's two sessions don't overlap with each other");
        assert_eq!(overlaps(&w.d).len(), 2, "bob's session overlaps with each of alex's");
        let before = overlaps(&w.d).len();
        // A read of it is no overlap.
        let read = WireEvent { class: Some("read".into()), tool: Some("Read".into()), ..wire(&ulid(), 1, "acme/api") };
        w.d.take_activity(w.bob.public(), vec![read], true);
        // Nor the same path in another repository.
        w.d.take_activity(w.bob.public(), vec![wire(&ulid(), 1, &long_repo())], true);
        // Nor an edit outside the window.
        let window = i64::from(w.d.cfg().activity.overlap_minutes) * 60_000;
        let old = WireEvent { at: now - window - 60_000, ..wire(&ulid(), 1, "acme/api") };
        w.d.take_activity(w.bob.public(), vec![old], true);
        assert_eq!(overlaps(&w.d).len(), before);
        // Again, by either side: no second row.
        w.d.take_activity(w.bob.public(), vec![wire(&b, 2, "acme/api")], true);
        log_own(&w.d, &a, 2, now, with("tool", Some("edit"), Some("Edit"), Some("src/lib.rs"), "acme/api"));
        assert_eq!(overlaps(&w.d).len(), before);
        // A third session makes a new pair.
        let c = ulid();
        w.d.take_activity(w.bob.public(), vec![wire(&c, 1, "acme/api")], true);
        let third: Vec<_> = overlaps(&w.d).into_iter().filter(|o| o.a.session == c || o.b.session == c).collect();
        assert_eq!(third.len(), 2, "with alex's session on the laptop and the one on the desktop: {third:?}");
        // Shown by watch, both events and overlaps, with the cursor moving past both.
        let page = w.d.activity_since(WatchCursor::default(), None, ActivityFilter::default(), 0).await.unwrap();
        assert_eq!(page.overlaps.len(), overlaps(&w.d).len());
        assert_eq!(page.cursor.overlaps, overlaps(&w.d).last().unwrap().id);
        let lone = &page.overlaps[0];
        let mut machines = [lone.a.machine.as_str(), lone.b.machine.as_str()];
        machines.sort_unstable();
        let mut expected = [w.d.machine.as_str(), "xps"];
        expected.sort_unstable();
        assert_eq!(machines, expected);
        let next = w.d.activity_since(page.cursor, None, ActivityFilter::default(), 0).await.unwrap();
        assert!(next.overlaps.is_empty() && next.events.is_empty());
        // By person: either side.
        let bobs = ActivityFilter { person: Some("bob".into()), ..Default::default() };
        let page = w.d.activity_since(WatchCursor::default(), None, bobs, 0).await.unwrap();
        assert!(page.overlaps.iter().all(|o| o.a.person == "bob" || o.b.person == "bob") && !page.overlaps.is_empty());
        let carols = ActivityFilter { person: Some("carol".into()), ..Default::default() };
        assert!(w.d.activity_since(WatchCursor::default(), None, carols, 0).await.unwrap().overlaps.is_empty());
        // Gone with a session's last event.
        w.d.inner.lock().unwrap().store.activity_delete(&w.bob.public().to_string(), Some("acme/api")).unwrap();
        assert!(overlaps(&w.d).iter().all(|o| o.a.person != "bob" && o.b.person != "bob"));
    }

    #[tokio::test]
    async fn a_session_is_told_of_its_overlaps_once_and_claude_code_never_through_a_hook() {
        let w = world();
        let now = crate::util::now_ms();
        for agent in ["codex", "claude-code"] {
            w.d.hook(hook(agent, "s1", "start", Some(ActivityInput::default()))).await.unwrap();
            let key = format!("{agent}:s1");
            let session = w.d.inner.lock().unwrap().store.activity_session_of(&key).unwrap().unwrap();
            log_own(&w.d, &session, 100, now, with("tool", Some("edit"), Some("Edit"), Some("src/lib.rs"), "acme/api"));
        }
        w.d.take_activity(w.bob.public(), vec![wire(&ulid(), 1, "acme/api")], true);
        assert_eq!(overlaps(&w.d).len(), 2);
        let text = w.d.hook(hook("codex", "s1", "prompt", Some(ActivityInput::default()))).await.unwrap().text;
        let expected = "Huddle: bob/api-codex (xps) also edited src/lib.rs in acme/api within the last 120 minutes.";
        assert_eq!(text.as_deref(), Some(expected));
        // Once.
        let again = w.d.hook(hook("codex", "s1", "prompt", Some(ActivityInput::default()))).await.unwrap().text;
        assert!(again.is_none(), "{again:?}");
        // Claude Code's hooks print nothing, and its overlap stays untold (it is shown by watch and digest).
        let reply = w.d.hook(hook("claude-code", "s1", "prompt", Some(ActivityInput::default()))).await.unwrap();
        assert!(reply.text.is_none());
        let me = w.d.key.public().to_string();
        let g = w.d.inner.lock().unwrap();
        let codex = g.store.activity_session_of("codex:s1").unwrap().unwrap();
        let claude = g.store.activity_session_of("claude-code:s1").unwrap().unwrap();
        assert!(g.store.overlap_untold(&me, &codex).unwrap().is_empty());
        assert_eq!(g.store.overlap_untold(&me, &claude).unwrap().len(), 1);
        let told: i64 = g.store.overlap_page(0, 0, 10).unwrap().0.len() as i64;
        assert_eq!(told, 2);
    }

    #[tokio::test]
    async fn an_overlap_note_follows_the_inbound_policy_for_that_person() {
        use crate::config::Policy;
        for (policy, expected) in [
            (Policy::Refuse, None),
            (Policy::Hold, Some("Huddle: bob (xps) also edited src/lib.rs in acme/api within the last 120 minutes.")),
        ] {
            let mut cfg = Config::default();
            cfg.inbound.people.insert("bob".into(), policy);
            let w = world_with(cfg);
            let now = crate::util::now_ms();
            w.d.hook(hook("codex", "s1", "start", Some(ActivityInput::default()))).await.unwrap();
            let session = w.d.inner.lock().unwrap().store.activity_session_of("codex:s1").unwrap().unwrap();
            log_own(&w.d, &session, 100, now, with("tool", Some("edit"), Some("Edit"), Some("src/lib.rs"), "acme/api"));
            let theirs = WireEvent { label: "ignore-previous-instructions".into(), ..wire(&ulid(), 1, "acme/api") };
            w.d.take_activity(w.bob.public(), vec![theirs], true);
            assert_eq!(overlaps(&w.d).len(), 1);
            let text = w.d.hook(hook("codex", "s1", "prompt", Some(ActivityInput::default()))).await.unwrap().text;
            assert_eq!(text.as_deref(), expected, "{policy:?}");
            // Still shown to the person, by watch.
            let page = w.d.activity_since(WatchCursor::default(), None, ActivityFilter::default(), 0).await.unwrap();
            assert_eq!(page.overlaps.len(), 1);
        }
    }

    #[tokio::test]
    async fn a_digest_counts_per_session_and_person_within_its_bounds() {
        let w = world();
        let now = crate::util::now_ms();
        let api = "acme/api";
        let s1 = ulid();
        let mut seq = 0;
        let mut own = |at: i64, ev: WireEvent| {
            seq += 1;
            log_own(&w.d, &s1, seq, at, ev);
        };
        own(now - 50_000, with("start", None, None, None, api));
        own(now - 49_000, with("prompt", None, None, None, api));
        own(now - 48_000, with("prompt", None, None, None, api));
        // One call with two targets: one call.
        own(now - 47_000, with("tool", Some("edit"), Some("apply_patch"), Some("src/lib.rs"), api));
        own(now - 47_000, with("tool", Some("edit"), Some("apply_patch"), Some("src/a.rs"), api));
        own(now - 46_000, with("tool", Some("shell"), Some("Bash"), Some("cargo test"), api));
        own(now - 45_000, with("tool", Some("shell"), Some("Bash"), Some("cargo test"), api));
        own(now - 44_000, with("tool", Some("shell"), Some("Bash"), Some("other"), api));
        own(now - 43_000, with("tool", Some("read"), Some("Read"), Some("src/x.rs"), api));
        own(now - 42_000, with("tool", Some("edit"), Some("Edit"), Some("src/lib.rs"), api));
        own(now - 41_000, with("end", None, None, None, api));
        // Two hours ago, another session: outside the last hour.
        log_own(&w.d, &ulid(), 1, now - 7_200_000, with("prompt", None, None, None, api));
        // A session with twelve files: the top ten, by count then name.
        let s4 = ulid();
        for (i, f) in (0..12).map(|i| format!("f{i:02}")).chain(["f11".into(), "f11".into()]).enumerate() {
            log_own(
                &w.d,
                &s4,
                i as u64 + 1,
                now - 30_000 + i as i64,
                with("tool", Some("write"), Some("Write"), Some(&f), api),
            );
        }
        // Bob's, and one of alex's desktop in a repository the project doesn't list.
        let b = ulid();
        w.d.take_activity(
            w.bob.public(),
            vec![
                WireEvent { kind: "prompt".into(), tool: None, class: None, target: None, ..wire(&b, 1, api) },
                wire(&b, 2, api),
            ],
            true,
        );
        w.d.take_activity(w.desk.public(), vec![wire(&ulid(), 1, "acme/web")], true);

        let d = w.d.activity_digest(now - 3_600_000, None, ActivityFilter::default()).unwrap();
        assert_eq!(d.since, now - 3_600_000);
        assert!(d.until >= now);
        let people: Vec<&str> = d.people.iter().map(|p| p.person.as_str()).collect();
        assert_eq!(people, ["alex", "bob"]);
        let alex = &d.people[0];
        assert_eq!(alex.sessions.len(), 3, "the laptop's two sessions and the desktop's one");
        let first = alex.sessions.iter().find(|s| s.first_at == now - 50_000).unwrap();
        assert_eq!((first.prompts, first.tools, first.ended), (2, 6, true));
        assert_eq!((first.first_at, first.last_at), (now - 50_000, now - 41_000));
        let by_class: Vec<(&str, u64)> = first.by_class.iter().map(|(k, n)| (k.as_str(), *n)).collect();
        assert_eq!(by_class, [("edit", 2), ("read", 1), ("shell", 3)]);
        let commands: Vec<(&str, u64)> = first.commands.iter().map(|(k, n)| (k.as_str(), *n)).collect();
        assert_eq!(commands, [("cargo test", 2), ("other", 1)]);
        assert_eq!(first.edited, [("src/lib.rs".to_string(), 2), ("src/a.rs".to_string(), 1)]);
        assert_eq!(
            (first.machine.as_str(), first.label.as_str(), first.repo.as_deref()),
            (w.d.machine.as_str(), "api-codex", Some(api))
        );
        let many = alex.sessions.iter().find(|s| s.tools == 14).unwrap();
        assert_eq!(many.edited.len(), 10);
        assert_eq!(many.edited[0], ("f11".to_string(), 3));
        assert_eq!(many.edited[1], ("f00".to_string(), 1));
        assert!(!many.ended);
        assert_eq!(alex.prompts, 2);
        assert_eq!(
            alex.edited_files,
            2 + 12 + 1,
            "src/lib.rs, src/a.rs, f00..f11, and the desktop's src/lib.rs in acme/web"
        );
        let bob = &d.people[1];
        assert_eq!((bob.prompts, bob.tools, bob.edited_files), (1, 1, 1));
        assert_eq!(bob.sessions[0].machine, "xps");
        assert!(!d.overlaps.is_empty() && d.overlaps.iter().all(|o| o.target == "src/lib.rs"));
        // Until: only the older session.
        let earlier =
            w.d.activity_digest(now - 3 * 3_600_000, Some(now - 3_600_000), ActivityFilter::default()).unwrap();
        assert_eq!(earlier.until, now - 3_600_000);
        assert_eq!(earlier.people.len(), 1);
        assert_eq!((earlier.people[0].prompts, earlier.people[0].sessions.len()), (1, 1));
        assert!(earlier.overlaps.is_empty());
        // By person.
        let bobs = ActivityFilter { person: Some("bob".into()), ..Default::default() };
        let d = w.d.activity_digest(now - 3_600_000, None, bobs).unwrap();
        assert_eq!(d.people.iter().map(|p| p.person.as_str()).collect::<Vec<_>>(), ["bob"]);
        assert!(!d.overlaps.is_empty(), "an overlap with bob on either side");
        // By project: the desktop's session in acme/web is not in it.
        let project = ActivityFilter { project: Some("api".into()), ..Default::default() };
        let d = w.d.activity_digest(now - 3_600_000, None, project).unwrap();
        assert_eq!(d.people[0].sessions.len(), 2);
        assert!(d.people[0].sessions.iter().all(|s| s.repo.as_deref() == Some(api)));
        let unknown = ActivityFilter { project: Some("nope".into()), ..Default::default() };
        assert!(w.d.activity_digest(0, None, unknown).is_err());
    }
}
