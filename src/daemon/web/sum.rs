//! `GET /api/sum?project=&from=&to=`: what a day or a week of one project came to (`huddle digest --project`, drawn by
//! the page). The same rows the digest reads (the activity log, held to the project as it stands now), cut into what a
//! drawing needs: each person in the project and their computers, each session with when it was busy (stretches and a
//! beat in five-minute steps), the files changed most with who changed them and when, the files two people changed
//! close together, the approval requests of the project's repositories this computer's own record holds, and the
//! messages of this person's sessions in it. Nothing is guessed: `known` says from when this computer keeps anything,
//! and up to when it has heard from each computer of the project.

use super::*;
use crate::proto::ActivityFilter;
use std::collections::BTreeMap;

/// A step of a session's beat, in ms (a choice: fine enough to see a session breathe in a day, coarse enough for a week).
const STEP_MS: i64 = 300_000;
/// Two events of a session further apart than this start a new stretch of work (a choice: a coffee, not a meeting).
const QUIET_MS: i64 = 900_000;
/// The longest stretch the route answers for, in days (a choice: a month; the page asks a day or a week).
pub const MAX_DAYS: i64 = 32;
/// Files in the answer at most, the most changed first; changes of one file listed at most, the earliest first.
const MAX_FILES: usize = 20;
const MAX_CHANGES: usize = 500;
/// Messages in the answer at most (the earliest first), and characters of each one's text.
const MAX_MESSAGES: usize = 500;
const MAX_TEXT: usize = 280;
const DAY_MS: i64 = 86_400_000;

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
    prompts: u64,
    calls: HashSet<(i64, Option<String>, Option<String>)>,
    by_class: BTreeMap<String, u64>,
    commands: BTreeMap<String, u64>,
    edited: HashMap<(String, String), u64>,
    beats: BTreeMap<i64, u64>,
    stretches: Vec<[i64; 2]>,
}

impl Daemon {
    /// `GET /api/sum`: `from` and `to` are the page's own day or week (its clock and time zone), in ms.
    pub(super) fn page_sum(&self, project: &str, from: i64, to: i64) -> Result<Value> {
        if to <= from || to - from > MAX_DAYS * DAY_MS {
            bail!("A summary covers a day, a week or up to {MAX_DAYS} days, from its start to its end.");
        }
        let team = self.team_state().ok_or_else(|| anyhow!("This computer is in no team yet."))?;
        let p = team.project(project).map_err(|_| anyhow!("There is no project called {project} in your team."))?;
        let me = self.key.public();
        if !p.people.contains_key(&self.person) {
            bail!("You are not in {}: only its people see what it came to.", p.name);
        }
        let now = now_ms();
        let cfg = self.cfg();
        let a = &cfg.activity;
        let to_seen = to.min(now);
        let filter = ActivityFilter { project: Some(p.name.clone()), person: None, session: None };
        let (events, overlaps) = self.activity_rows(from, to_seen, filter)?;

        // Each session, by its computer and its id there.
        let mut sessions: BTreeMap<(String, String), Sess> = BTreeMap::new();
        // every edit or write of a file: its repository, path, time and person
        let mut edits: Vec<(String, String, i64, String)> = Vec::new();
        for e in events {
            let s = sessions.entry((e.machine.clone(), e.session.clone())).or_insert_with(|| Sess {
                person: e.person.clone(),
                mine: e.mine,
                label: String::new(),
                agent: String::new(),
                repo: None,
                first: e.at,
                last: e.at,
                started: false,
                ended: false,
                prompts: 0,
                calls: HashSet::new(),
                by_class: BTreeMap::new(),
                commands: BTreeMap::new(),
                edited: HashMap::new(),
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
            match s.stretches.last_mut() {
                Some(st) if e.at - st[1] <= QUIET_MS => st[1] = st[1].max(e.at),
                _ => s.stretches.push([e.at, e.at]),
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
                        edits.push((repo.clone(), f.clone(), e.at, e.person.clone()));
                        *s.edited.entry((repo, f.clone())).or_default() += 1;
                    }
                }
                _ => {}
            }
        }

        // The files changed most: who changed each, how often, and when.
        let mut files: HashMap<(String, String), (BTreeMap<String, u64>, Vec<(i64, String)>)> = HashMap::new();
        for s in sessions.values() {
            for (k, n) in &s.edited {
                *files.entry(k.clone()).or_default().0.entry(s.person.clone()).or_default() += n;
            }
        }
        let files_changed = files.len();
        let mut files: Vec<((String, String), (BTreeMap<String, u64>, Vec<(i64, String)>))> = files.into_iter().collect();
        files.sort_by(|x, y| {
            let n = |v: &BTreeMap<String, u64>| v.values().sum::<u64>();
            n(&y.1.0).cmp(&n(&x.1.0)).then_with(|| x.0.cmp(&y.0))
        });
        files.truncate(MAX_FILES);
        for (k, (_, at)) in files.iter_mut() {
            *at = edits.iter().filter(|(r, f, _, _)| *r == k.0 && *f == k.1).map(|(_, _, t, w)| (*t, w.clone())).collect();
            at.sort_unstable();
            at.truncate(MAX_CHANGES);
        }

        // The people of the project, each with their computers in it and when this computer last heard from each.
        let machines: HashMap<String, crate::proto::MachineInfo> =
            self.machines().into_iter().map(|m| (m.endpoint.clone(), m)).collect();
        let floors: HashMap<String, (i64, i64)> = {
            let g = self.inner.lock().unwrap();
            g.store.activity_floors()?.into_iter().map(|(o, n, at)| (o, (n, at))).collect()
        };
        let kept_from = now - i64::from(a.keep_days) * DAY_MS;
        let mut people: BTreeMap<String, Value> = BTreeMap::new();
        for (person, ends) in &p.people {
            let computers: Vec<Value> = ends
                .iter()
                .map(|e| {
                    let id = e.to_string();
                    let here = *e == me;
                    let info = machines.get(&id);
                    let name = team.member(e).map(|m| m.machine.clone()).unwrap_or_default();
                    // A computer's log is cut at its earliest event kept here once it holds `max_events` of them.
                    let full = floors.get(&id).filter(|(n, _)| *n >= i64::from(a.max_events)).map(|(_, at)| *at);
                    json!({
                        "machine": name,
                        "here": here,
                        "online": here || info.is_some_and(|i| i.online),
                        "last_seen": if here { Some(now) } else { info.and_then(|i| i.last_seen) },
                        // Up to when this computer can know that computer's sessions: now while it is reached, else
                        // the last time it was (what it did after reaches here once it is back).
                        "heard_until": if here || info.is_some_and(|i| i.online) {
                            Some(now)
                        } else {
                            info.and_then(|i| i.last_seen)
                        },
                        "known_from": full.map_or(kept_from, |f| f.max(kept_from)),
                        "log_full": full.is_some(),
                    })
                })
                .collect();
            people.insert(
                person.clone(),
                json!({ "person": person, "me": *person == self.person, "computers": computers, "sessions": [] }),
            );
        }

        // Messages of this person's sessions in the project's sessions, from what this computer keeps for the page.
        let by_address: HashMap<(String, String), String> =
            sessions.iter().map(|((_, id), s)| ((s.person.clone(), s.label.clone()), id.clone())).collect();
        let address = |a: &str| -> Option<String> {
            let a = a.split('@').next().unwrap_or(a);
            let (person, label) = a.split_once('/')?;
            by_address.get(&(person.to_string(), super::super::activity::label_slug(label))).cloned()
        };
        let (kept_mail, mail) = {
            let g = self.inner.lock().unwrap();
            (cfg.history.keep_days > 0, g.store.mail_kept(from, to_seen, 20 * MAX_MESSAGES)?)
        };
        let mut messages: Vec<Value> = Vec::new();
        for m in mail {
            let (fs, ts) = (address(&m.from), address(&m.to));
            if fs.is_none() && ts.is_none() {
                continue;
            }
            if messages.len() == MAX_MESSAGES {
                break;
            }
            let text: String = m.body.chars().take(MAX_TEXT).collect();
            messages.push(json!({
                "id": m.id, "at": m.at, "dir": m.dir, "from": m.from, "to": m.to,
                "from_session": fs, "to_session": ts, "reply_to": m.reply_to, "stage": m.stage,
                "text": text, "cut": m.body.chars().count() > MAX_TEXT,
            }));
        }

        // The approval requests of the project's repositories this computer's own record holds.
        let repos: Vec<String> = p.repos.iter().map(|r| crate::project::repo_key(r)).collect();
        let every = p.repos.iter().any(|r| r == crate::project::EVERY);
        let asked: Vec<Value> = self.page_record_rows(from)?["rows"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|r| r["at"].as_i64().is_some_and(|t| t >= from && t < to_seen))
            .filter(|r| every || r["repo"].as_str().is_some_and(|x| repos.contains(&crate::project::repo_key(x))))
            .cloned()
            .collect();

        for ((machine, id), s) in sessions {
            let mut edited: Vec<(String, u64)> = s.edited.iter().map(|((_, f), n)| (f.clone(), *n)).collect();
            edited.sort_by(|x, y| y.1.cmp(&x.1).then_with(|| x.0.cmp(&y.0)));
            edited.truncate(10);
            let busy: i64 = s.stretches.iter().map(|[a, b]| (b - a).max(STEP_MS / 5)).sum();
            let row = json!({
                "id": id,
                "machine": machine,
                "here": s.mine,
                "label": s.label,
                "agent": s.agent,
                "repo": s.repo,
                "first": s.first,
                "last": s.last,
                // Its start or end fell in this stretch of time, as logged.
                "started": s.started,
                "ended": s.ended,
                "busy_ms": busy,
                "stretches": s.stretches,
                "prompts": s.prompts,
                "tools": s.calls.len(),
                "by_class": s.by_class,
                "commands": s.commands,
                "edited": edited,
                "beats": s.beats.into_iter().map(|(t, n)| [t, n as i64]).collect::<Vec<_>>(),
            });
            people
                .entry(s.person.clone())
                .or_insert_with(|| {
                    // Someone no longer in the project whose sessions it still covers: no computers to list.
                    json!({ "person": s.person, "me": s.person == self.person, "computers": [], "sessions": [] })
                })["sessions"]
                .as_array_mut()
                .expect("sessions")
                .push(row);
        }
        let people: Vec<Value> = people
            .into_values()
            .map(|mut v| {
                if let Some(ss) = v["sessions"].as_array_mut() {
                    ss.sort_by_key(|s| s["first"].as_i64());
                }
                v
            })
            .collect();

        Ok(json!({
            "project": p.name,
            "repos": p.repos,
            "from": from,
            "to": to,
            "now": now,
            "step": STEP_MS,
            "quiet": QUIET_MS,
            "known": {
                "from": kept_from,
                "keep_days": a.keep_days,
                "max_events": a.max_events,
                "capture_here": a.capture,
                "messages_kept": kept_mail,
                "record_here": true,
            },
            "overlap_minutes": a.overlap_minutes,
            "people": people,
            "files": files
                .into_iter()
                .map(|((repo, file), (by, at))| {
                    let total: u64 = by.values().sum();
                    json!({"file": file, "repo": repo, "by": by, "total": total, "at": at})
                })
                .collect::<Vec<_>>(),
            "files_changed": files_changed,
            "overlaps": overlaps.into_iter().map(|o| json!({
                "file": o.target, "repo": o.repo, "at": o.at,
                "a": {"person": o.a.person, "label": o.a.label, "machine": o.a.machine},
                "b": {"person": o.b.person, "label": o.b.label, "machine": o.b.machine},
            })).collect::<Vec<_>>(),
            "asked": asked,
            "messages": messages,
        }))
    }
}
