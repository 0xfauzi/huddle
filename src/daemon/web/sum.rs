//! `GET /api/sum?from=&to=` with `project=`, `person=` or `all=1`: what a day or a week came to (`huddle digest`), as
//! the page draws it. The same rows the digest reads (the activity log, held to the projects as they stand now), cut
//! into what a drawing needs, per project: each session with when it was busy (stretches and a beat in five-minute
//! steps), what it was first asked and who was in it with its host (where this computer kept them), each file it
//! changed and when, the files two people changed close together (with each side's change), the approval requests of
//! the project's repositories this computer's own record holds, and the messages of this person's sessions with their
//! answers. And each person of those projects with their computers. Nothing is guessed: `kept_from` says from when
//! this computer keeps anything, and each computer's `heard_until` up to when it has heard from that computer.

use super::days::{both, presence};
use super::*;
use crate::history::{Mark, SessionRow};
use crate::project::Project;
use crate::proto::ActivityFilter;
use std::collections::BTreeMap;

/// A step of a session's beat, in ms (a choice: fine enough to see a session breathe in a day, coarse enough for a week).
const STEP_MS: i64 = 300_000;
/// Two events of a session further apart than this start a new stretch of work (a choice: a coffee, not a meeting).
const QUIET_MS: i64 = 900_000;
/// The longest stretch the route answers for, in days (a choice: a month; the page asks a day or a week).
pub const MAX_DAYS: i64 = 32;
/// How far past the end the log is read, only to say when a session went on (`next`): a week.
const NEXT_MS: i64 = 7 * DAY_MS;
/// Files in a project's answer at most, the most changed first; changes of one file or one session listed at most.
const MAX_FILES: usize = 20;
const MAX_CHANGES: usize = 500;
/// Messages in a project's answer at most (the earliest first), and characters of each one's text.
const MAX_MESSAGES: usize = 500;
const MAX_TEXT: usize = 280;
/// Characters of a session's first prompt.
const MAX_TASK: usize = 200;
/// Of a session this computer keeps: its turns in the period at most (the latest), characters of each prompt and
/// reply, and files of each turn (a choice: enough to tell an evening of a few turns as it went, and no more).
const MAX_TURNS: usize = 24;
const MAX_SAID: usize = 400;
const MAX_TURN_FILES: usize = 6;
const DAY_MS: i64 = 86_400_000;

/// Whose day or week: one project, one person across the projects you share, or every project you are in.
pub(super) enum SumScope {
    Project(String),
    Person(String),
    All,
}

/// What this computer's history keeps of a session: its row there, its marks, the first thing it was asked and its
/// turns in the period.
type Kept = HashMap<String, (SessionRow, Vec<Mark>, Option<String>, Vec<Value>)>;

struct Sess {
    person: String,
    mine: bool,
    label: String,
    agent: String,
    repo: Option<String>,
    first: i64,
    last: i64,
    started: bool,
    ended: bool,
    next: Option<i64>,
    prompts: u64,
    calls: HashSet<(i64, Option<String>, Option<String>)>,
    by_class: BTreeMap<String, u64>,
    commands: BTreeMap<String, u64>,
    edited: HashMap<(String, String), u64>,
    changes: Vec<(i64, String)>,
    beats: BTreeMap<i64, u64>,
    stretches: Vec<[i64; 2]>,
}

/// One edit or write: repository, file, time, person, the session's label.
type Edit = (String, String, i64, String, String);
/// A file changed: how often by each person, and each change's time and person.
type Changed = (BTreeMap<String, u64>, Vec<(i64, String)>);

impl Daemon {
    /// `GET /api/sum`: `from` and `to` are the page's own day or week (its clock and time zone), in ms.
    pub(super) fn page_sum(&self, scope: SumScope, from: i64, to: i64) -> Result<Value> {
        if to <= from || to - from > MAX_DAYS * DAY_MS {
            bail!("A summary covers a day, a week or up to {MAX_DAYS} days, from its start to its end.");
        }
        let team = self.team_state().ok_or_else(|| anyhow!("This computer is in no team yet."))?;
        let mine = |p: &Project| p.people.contains_key(self.person.get());
        let (projects, kind, named): (Vec<Project>, &str, Option<String>) = match &scope {
            SumScope::Project(name) => {
                let p = team.project(name).map_err(|_| anyhow!("There is no project called {name} in your team."))?;
                if !mine(&p) {
                    bail!("You are not in {}: only its people see what it came to.", p.name);
                }
                let n = p.name.clone();
                (vec![p], "project", Some(n))
            }
            SumScope::Person(who) => {
                if !team.active().any(|m| &m.person == who) {
                    bail!("There is nobody called {who} in your team.");
                }
                let ps: Vec<Project> = team
                    .projects()
                    .into_iter()
                    .filter(|p| !p.archived && mine(p) && p.people.contains_key(who.as_str()))
                    .collect();
                if ps.is_empty() && *who != self.person {
                    bail!("You and {who} share no project, so this computer holds nothing of what {who} did.");
                }
                (ps, "person", Some(who.clone()))
            }
            SumScope::All => (team.projects().into_iter().filter(|p| !p.archived && mine(p)).collect(), "all", None),
        };
        let now = now_ms();
        let cfg = self.cfg();
        let a = &cfg.activity;
        let to_seen = to.min(now);
        let read_to = (to + NEXT_MS).min(now).max(to_seen);
        let kept_from = now - i64::from(a.keep_days) * DAY_MS;

        // What this computer's history keeps of the live sessions this person hosted or joined, and of its own ones.
        let kept: Kept = self
            .hist
            .with(|h| {
                let mut out = HashMap::new();
                for r in h.sessions_between(from, to_seen)? {
                    let marks = h.marks(&r.session)?;
                    let task = h.first_prompt(&r.session)?.map(|t| crate::history::cut(&crate::doing::unframed(&t), MAX_TASK));
                    // Each turn of the period, as asked and answered and what it changed: the page tells a day of a
                    // few turns by them. Only of sessions this computer keeps, so only what this person may read.
                    let mut turns = Vec::new();
                    for t in h.turns(&r.session, MAX_TURNS * 4)? {
                        if t.started_at < from || t.started_at >= to_seen {
                            continue;
                        }
                        let files = h.files(t.id)?;
                        let shown: Vec<Value> = files
                            .iter()
                            .take(MAX_TURN_FILES)
                            .map(|f| json!([f.path, f.added, f.removed]))
                            .collect();
                        let said = |x: &Option<String>| x.as_deref().map(|v| crate::history::cut(v.trim(), MAX_SAID));
                        turns.push(json!({
                            "at": t.started_at,
                            "end": t.ended_at,
                            "how": t.how,
                            "source": t.source,
                            "by": t.by,
                            "prompt": said(&t.prompt),
                            "reply": said(&t.reply),
                            "files": shown,
                            "more_files": (files.len().saturating_sub(MAX_TURN_FILES)) as i64 + t.more_files + t.hidden_files,
                        }));
                    }
                    let skip = turns.len().saturating_sub(MAX_TURNS);
                    turns.drain(..skip);
                    out.insert(r.session.clone(), (r, marks, task, turns));
                }
                Ok(out)
            })
            .unwrap_or_default();
        let (kept_mail, mail) = {
            let g = self.inner.lock().unwrap();
            (cfg.history.keep_days > 0, g.store.mail_kept(from, to_seen, 20 * MAX_MESSAGES)?)
        };
        // A message's answer: the first message that replies to it.
        let mut answers: HashMap<&str, &crate::history::MessageView> = HashMap::new();
        for m in &mail {
            if let Some(r) = m.reply_to.as_deref() {
                answers.entry(r).or_insert(m);
            }
        }
        let record = self.page_record_rows(from)?;

        let mut blocks = serde_json::Map::new();
        for p in &projects {
            let block = self.sum_project(p, from, to, to_seen, read_to, &kept, &mail, &answers, &record)?;
            blocks.insert(p.name.clone(), block);
        }

        // The people of those projects, each with their computers in them and when this computer last heard from each.
        let me = self.key.public();
        let machines: HashMap<String, crate::proto::MachineInfo> =
            self.machines().into_iter().map(|m| (m.endpoint.clone(), m)).collect();
        let floors: HashMap<String, (i64, i64)> = {
            let g = self.inner.lock().unwrap();
            g.store.activity_floors()?.into_iter().map(|(o, n, at)| (o, (n, at))).collect()
        };
        let mut ends: BTreeMap<String, std::collections::BTreeSet<iroh::EndpointId>> = BTreeMap::new();
        for p in &projects {
            for (person, es) in &p.people {
                ends.entry(person.clone()).or_default().extend(es.iter().copied());
            }
        }
        if ends.is_empty() {
            ends.entry(self.person.clone()).or_default().insert(me);
        }
        let people: Vec<Value> = ends
            .into_iter()
            .map(|(person, es)| {
                let computers: Vec<Value> = es
                    .iter()
                    .map(|e| {
                        let id = e.to_string();
                        let here = *e == me;
                        let info = machines.get(&id);
                        let online = here || info.is_some_and(|i| i.online);
                        let name = team.member(e).map(|m| m.machine.clone()).unwrap_or_default();
                        // A computer's log is cut at its earliest event kept here once it holds `max_events` of them.
                        let full = floors.get(&id).filter(|(n, _)| *n >= i64::from(a.max_events)).map(|(_, at)| *at);
                        json!({
                            "machine": name,
                            "here": here,
                            "online": online,
                            "last_seen": if here { Some(now) } else { info.and_then(|i| i.last_seen) },
                            // Up to when this computer can know that computer's sessions: now while it is reached,
                            // else the last time it was (what it did after reaches here once it is back).
                            "heard_until": if online { Some(now) } else { info.and_then(|i| i.last_seen) },
                            "known_from": full.map_or(kept_from, |f| f.max(kept_from)),
                            "log_full": full.is_some(),
                        })
                    })
                    .collect();
                json!({ "person": person, "me": person == self.person, "computers": computers })
            })
            .collect();

        let mut out = json!({
            "scope": { "kind": kind, "project": (kind == "project").then(|| named.clone()).flatten(),
                       "person": (kind == "person").then(|| named.clone()).flatten() },
            "from": from,
            "to": to,
            "now": now,
            "step": STEP_MS,
            "quiet": QUIET_MS,
            "kept_from": kept_from,
            // When Huddle on this computer began, where it knows that (a store made before this was kept says nothing),
            // or its first activity if older: before then it cannot know that nobody worked.
            "began": self.inner.lock().unwrap().store.began().ok().flatten(),
            "keep_days": a.keep_days,
            "overlap_minutes": a.overlap_minutes,
            // The log is read whole for the period: nothing is cut at a number of events.
            "cut": null,
            "known": {
                "max_events": a.max_events,
                "capture_here": a.capture,
                "messages_kept": kept_mail,
                "record_here": true,
            },
            "people": people,
            "projects": Value::Object(blocks.clone()),
        });
        if kind == "project"
            && let Some(Value::Object(b)) = blocks.into_iter().next().map(|(_, v)| v)
        {
            for (k, v) in b {
                out[k.as_str()] = v;
            }
            out["project"] = json!(named);
        }
        Ok(out)
    }

    /// One project's part of `/api/sum`.
    #[allow(clippy::too_many_arguments)]
    fn sum_project(
        &self,
        p: &Project,
        from: i64,
        to: i64,
        to_seen: i64,
        read_to: i64,
        kept: &Kept,
        mail: &[crate::history::MessageView],
        answers: &HashMap<&str, &crate::history::MessageView>,
        record: &Value,
    ) -> Result<Value> {
        let filter = ActivityFilter { project: Some(p.name.clone()), person: None, session: None };
        let (events, overlaps) = self.activity_rows(from, read_to, filter)?;

        // Each session, by its computer and its id there.
        let mut sessions: BTreeMap<(String, String), Sess> = BTreeMap::new();
        let mut edits: Vec<Edit> = Vec::new();
        for e in events {
            let key = (e.machine.clone(), e.session.clone());
            if e.at >= to {
                // After the period: only when a session of it went on.
                if let Some(s) = sessions.get_mut(&key) {
                    s.next = Some(s.next.map_or(e.at, |n| n.min(e.at)));
                }
                continue;
            }
            let s = sessions.entry(key).or_insert_with(|| Sess {
                person: e.person.clone(),
                mine: e.mine,
                label: String::new(),
                agent: String::new(),
                repo: None,
                first: e.at,
                last: e.at,
                started: false,
                ended: false,
                next: None,
                prompts: 0,
                calls: HashSet::new(),
                by_class: BTreeMap::new(),
                commands: BTreeMap::new(),
                edited: HashMap::new(),
                changes: Vec::new(),
                beats: BTreeMap::new(),
                stretches: Vec::new(),
            });
            if !e.label.is_empty() {
                s.label = e.label.clone();
            }
            s.agent = e.agent.clone();
            if e.repo.is_some() {
                s.repo = e.repo.clone();
            }
            s.first = s.first.min(e.at);
            s.last = s.last.max(e.at);
            *s.beats.entry(e.at - e.at.rem_euclid(STEP_MS)).or_default() += 1;
            // A session's end is not work: an open session left idle until Huddle or the agent stopped would
            // otherwise count as busy from its last turn to its end.
            if e.kind != "end" {
                match s.stretches.last_mut() {
                    Some(st) if e.at - st[1] <= QUIET_MS => st[1] = st[1].max(e.at),
                    _ => s.stretches.push([e.at, e.at]),
                }
            }
            match e.kind.as_str() {
                "start" => s.started = true,
                "prompt" => s.prompts += 1,
                "end" => s.ended = true,
                "tool" => {
                    let class = e.class.clone().unwrap_or_else(|| "other".into());
                    // One call with several targets is logged as several events at the same time.
                    if s.calls.insert((e.at, e.tool.clone(), e.class.clone())) {
                        *s.by_class.entry(class.clone()).or_default() += 1;
                        if class == "shell"
                            && let Some(k) = &e.target
                        {
                            *s.commands.entry(k.clone()).or_default() += 1;
                        }
                    }
                    if matches!(class.as_str(), "edit" | "write")
                        && let Some(f) = &e.target
                    {
                        let repo = e.repo.clone().unwrap_or_default();
                        edits.push((repo.clone(), f.clone(), e.at, e.person.clone(), s.label.clone()));
                        *s.edited.entry((repo, f.clone())).or_default() += 1;
                        if s.changes.len() < MAX_CHANGES {
                            s.changes.push((e.at, f.clone()));
                        }
                    }
                }
                _ => {}
            }
        }

        // The files changed most: who changed each, how often, and when.
        let mut files: HashMap<(String, String), Changed> = HashMap::new();
        for s in sessions.values() {
            for (k, n) in &s.edited {
                *files.entry(k.clone()).or_default().0.entry(s.person.clone()).or_default() += n;
            }
        }
        let files_changed = files.len();
        let mut files: Vec<((String, String), Changed)> = files.into_iter().collect();
        files.sort_by(|x, y| {
            let n = |v: &BTreeMap<String, u64>| v.values().sum::<u64>();
            n(&y.1.0).cmp(&n(&x.1.0)).then_with(|| x.0.cmp(&y.0))
        });
        files.truncate(MAX_FILES);
        for (k, (_, at)) in files.iter_mut() {
            *at = edits
                .iter()
                .filter(|(r, f, ..)| *r == k.0 && *f == k.1)
                .map(|(_, _, t, w, _)| (*t, w.clone()))
                .collect();
            at.sort_unstable();
            at.truncate(MAX_CHANGES);
        }
        // Each side's own change in a collision: its latest change of the file at or before the collision.
        let side = |repo: &str, file: &str, person: &str, label: &str, until: i64| -> Option<i64> {
            edits
                .iter()
                .filter(|(r, f, t, w, l)| r == repo && f == file && w == person && l == label && *t <= until)
                .map(|(_, _, t, _, _)| *t)
                .max()
        };

        // Messages of this person's sessions among the project's sessions, from what this computer keeps for the page.
        let by_address: HashMap<(String, String), String> = sessions
            .iter()
            .map(|((_, id), s)| ((s.person.clone(), super::super::activity::label_slug(&s.label)), id.clone()))
            .collect();
        let party = |a: &str| -> (Value, bool) {
            let bare = a.split('@').next().unwrap_or(a);
            let (person, label) = bare.split_once('/').unwrap_or((bare, ""));
            let session = by_address.get(&(person.to_string(), super::super::activity::label_slug(label))).cloned();
            let known = session.is_some();
            (json!({ "person": person, "label": label, "session": session, "address": a }), known)
        };
        let mut messages: Vec<Value> = Vec::new();
        for m in mail {
            let ((fv, fk), (tv, tk)) = (party(&m.from), party(&m.to));
            if !fk && !tk {
                continue;
            }
            if messages.len() == MAX_MESSAGES {
                break;
            }
            let answer = answers.get(m.id.as_str()).map(|r| {
                json!({ "id": r.id, "at": r.at, "person": party(&r.from).0["person"], "body": crate::history::cut(&r.body, MAX_TEXT) })
            });
            messages.push(json!({
                "id": m.id, "at": m.at, "dir": m.dir, "from": fv, "to": tv, "reply_to": m.reply_to, "stage": m.stage,
                "held": m.stage == "held",
                "body": crate::history::cut(&m.body, MAX_TEXT), "cut": m.body.chars().count() > MAX_TEXT,
                "answer": answer,
            }));
        }

        // The approval requests of the project's repositories this computer's own record holds.
        let repos: Vec<String> = p.repos.iter().map(|r| crate::project::repo_key(r)).collect();
        let every = p.repos.iter().any(|r| r == crate::project::EVERY);
        let asked: Vec<Value> = record["rows"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|r| r["at"].as_i64().is_some_and(|t| t >= from && t < to_seen))
            .filter(|r| every || r["repo"].as_str().is_some_and(|x| repos.contains(&crate::project::repo_key(x))))
            .cloned()
            .collect();

        let mut rows: Vec<Value> = Vec::new();
        for ((machine, id), s) in sessions {
            let mut edited: Vec<(String, u64)> = s.edited.iter().map(|((_, f), n)| (f.clone(), *n)).collect();
            edited.sort_by(|x, y| y.1.cmp(&x.1).then_with(|| x.0.cmp(&y.0)));
            edited.truncate(10);
            let busy: i64 = s.stretches.iter().map(|[a, b]| (b - a).max(STEP_MS / 5)).sum();
            let (text, with, turns) = match kept.get(&id) {
                Some((row, marks, task, turns)) => (task.clone(), self.sum_with(row, marks, s.mine), json!(turns)),
                None => (None, json!([]), Value::Null),
            };
            rows.push(json!({
                "id": id,
                "person": s.person,
                "machine": machine,
                "here": s.mine,
                "label": s.label,
                "agent": s.agent,
                "repo": s.repo,
                // What it was first asked, where this computer kept it (its own sessions and live ones it was in).
                "text": text,
                "kept_here": kept.contains_key(&id),
                "first": s.first,
                "last": s.last,
                // Its start or end fell in this stretch of time, as logged.
                "started": s.started,
                "ended": s.ended,
                // Its first event after the period, within a week of its end (as far as is known now).
                "next": s.next,
                "busy_ms": busy,
                "stretches": s.stretches,
                "prompts": s.prompts,
                "tools": s.calls.len(),
                "by_class": s.by_class,
                "commands": s.commands,
                "edited": edited,
                "changes": s.changes.iter().map(|(t, f)| json!([t, s.person, f])).collect::<Vec<_>>(),
                "beats": s.beats.into_iter().map(|(t, n)| [t, n as i64]).collect::<Vec<_>>(),
                "with": with,
                // Its turns in the period (the latest 24), where this computer keeps them; null where it does not.
                "turns": turns,
            }));
        }
        rows.sort_by_key(|s| s["first"].as_i64());

        Ok(json!({
            "repos": p.repos,
            "sessions": rows,
            "files": files
                .into_iter()
                .map(|((repo, file), (by, at))| {
                    let total: u64 = by.values().sum();
                    json!({"file": file, "repo": repo, "by": by, "total": total, "at": at})
                })
                .collect::<Vec<_>>(),
            "files_changed": files_changed,
            "overlaps": overlaps.into_iter().filter(|o| o.at < to).map(|o| json!({
                "file": o.target, "repo": o.repo, "at": o.at,
                "a": {"person": o.a.person, "label": o.a.label, "machine": o.a.machine,
                      "at": side(&o.repo, &o.target, &o.a.person, &o.a.label, o.at)},
                "b": {"person": o.b.person, "label": o.b.label, "machine": o.b.machine,
                      "at": side(&o.repo, &o.target, &o.b.person, &o.b.label, o.at)},
            })).collect::<Vec<_>>(),
            "asked": asked,
            "messages": messages,
        }))
    }

    /// Who was in a live session with its host, and when, from this computer's marks: for a session hosted here,
    /// each guest; for one this person joined, this person.
    fn sum_with(&self, row: &SessionRow, marks: &[Mark], here: bool) -> Value {
        let (host, guests): (&str, Vec<&str>) = if row.role == "host" && here {
            let mut g: Vec<&str> = marks
                .iter()
                .filter(|m| m.kind == "joined" && m.person != self.person && !m.person.is_empty())
                .map(|m| m.person.as_str())
                .collect();
            g.sort_unstable();
            g.dedup();
            (self.person.as_str(), g)
        } else if row.role == "guest" {
            (row.host.as_str(), vec![self.person.as_str()])
        } else {
            return json!([]);
        };
        let hosting = presence(marks, host, &row.host, row.first_at, row.last_at);
        let mut out = Vec::new();
        for g in guests {
            for (a, b) in both(&hosting, &presence(marks, g, &row.host, row.first_at, row.last_at)) {
                let drove = marks.iter().any(|m| m.kind == "driver" && m.person == g && m.at >= a && m.at < b);
                out.push(json!({ "person": g, "from": a, "to": b, "drove": drove }));
            }
        }
        json!(out)
    }
}
