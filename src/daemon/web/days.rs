//! `GET /api/team/days`: each person's sessions over the days the activity log keeps, and the stretches the page's
//! person was in one of them with its owner (see docs/page.md, "Data for the Team drawing").
//!
//! Only what this computer truly holds: the activity log (teammates' sessions reach it only where a project both
//! computers are in covers the session, and are held to that again here, since projects change), and for "together"
//! the join and leave marks history keeps of live sessions this person hosted or joined. Nothing is guessed: a session
//! with no end event whose computer is offline, or that has said nothing for an hour, ends at its last event.

use super::*;
use crate::{history::Mark, util};
use std::collections::BTreeMap;

/// Sessions in one answer, at most (a choice: 50 people, 30 sessions a day, 13 days, and some room).
pub const MAX_SESSIONS: usize = 20_000;
/// A session with no end event counts as running only if it said something this recently (a choice).
pub const RUNNING_MS: i64 = 3_600_000;
const DAY_MS: i64 = 86_400_000;

/// When `person` was in a kept live session, from its `joined` and `left` marks. The host, with no marks of theirs at
/// all (history began after the session went live), was in it from its first to its last kept moment.
pub(super) fn presence(marks: &[Mark], person: &str, host: &str, first: i64, last: i64) -> Vec<(i64, i64)> {
    let mut out = Vec::new();
    let mut open: Option<i64> = None;
    let mut any = false;
    let mut marks: Vec<&Mark> = marks.iter().filter(|m| m.person == person).collect();
    marks.sort_by_key(|m| m.at);
    for m in marks {
        match m.kind.as_str() {
            "joined" => {
                any = true;
                open.get_or_insert(m.at);
            }
            "left" => {
                any = true;
                if let Some(a) = open.take()
                    && m.at > a
                {
                    out.push((a, m.at));
                }
            }
            _ => {}
        }
    }
    if let Some(a) = open
        && last > a
    {
        out.push((a, last));
    }
    if !any && person == host && last > first {
        out.push((first, last));
    }
    out
}

/// The stretches in both lists (each sorted, none overlapping another of its own list).
pub(super) fn both(a: &[(i64, i64)], b: &[(i64, i64)]) -> Vec<(i64, i64)> {
    let mut out = Vec::new();
    for &(a0, a1) in a {
        for &(b0, b1) in b {
            let (s, e) = (a0.max(b0), a1.min(b1));
            if e > s {
                out.push((s, e));
            }
        }
    }
    out.sort_unstable();
    out
}

fn pairs(v: &[(i64, i64)]) -> Value {
    json!(v.iter().map(|(a, b)| [a, b]).collect::<Vec<_>>())
}

impl Daemon {
    /// `GET /api/team/days`.
    pub(super) fn page_team_days(&self) -> Result<Value> {
        let team = self.team_state().ok_or_else(|| anyhow!("This machine isn't in a team yet."))?;
        let now = util::now_ms();
        let keep_days = self.cfg().activity.keep_days;
        let since = now - i64::from(keep_days) * DAY_MS;
        let (spans, oldest, runs) = {
            let g = self.inner.lock().unwrap();
            (
                g.store.activity_spans(since, MAX_SESSIONS + 1)?,
                g.store.activity_oldest()?,
                g.store.activity_runs(since, RUNNING_MS)?,
            )
        };
        let from = since.max(oldest.unwrap_or(now)).min(now);
        let me = self.key.public();
        let scope = team.scope(&me);
        let online: HashMap<String, bool> =
            self.machines().into_iter().map(|m| (m.endpoint.clone(), m.online || m.is_me)).collect();
        // The live sessions this person hosted or joined, with their marks: what "together" is read from.
        let kept: HashMap<String, (crate::history::SessionRow, Vec<Mark>)> = self
            .hist
            .with(|h| {
                let mut out = HashMap::new();
                for r in h.sessions_between(from, now + 1)? {
                    if r.role == "host" || r.role == "guest" {
                        let marks = h.marks(&r.session)?;
                        out.insert(r.session.clone(), (r, marks));
                    }
                }
                Ok(out)
            })
            .unwrap_or_default();
        let told = self.told_open();
        let first_name = |mut v: Vec<String>| {
            v.sort();
            v.into_iter().next()
        };

        let cut = spans.len() > MAX_SESSIONS;
        let mut seen = std::collections::HashSet::new();
        let mut out: Vec<(i64, Value)> = Vec::new();
        let admitted = team.admitted();
        for s in spans.into_iter().take(MAX_SESSIONS) {
            let Ok(origin) = s.origin.parse::<iroh::EndpointId>() else { continue };
            let Some(m) = team.member(&origin).filter(|m| admitted.contains(&origin) && (m.active || s.first < m.ts))
            else {
                continue;
            };
            // Someone taken out keeps the days from before (the Team draws their 13 days up to the cut). Their projects
            // no longer list them, so their sessions are held to this machine's own projects, as the log was given then.
            let gone = !m.active;
            let person = m.person.clone();
            let mine = person == self.person;
            let project = if mine {
                first_name(scope.names(s.repo.as_deref()))
            } else if gone {
                match first_name(scope.names(s.repo.as_deref())) {
                    Some(p) => Some(p),
                    None => continue,
                }
            } else {
                // Held to the projects as they stand now, whatever the log was given then.
                match first_name(scope.shared_names(s.repo.as_deref(), &origin)) {
                    Some(p) => Some(p),
                    None => continue,
                }
            };
            let over = told.get(&s.origin).is_some_and(|t| t.gone(&s.session, &s.label, &s.agent, s.last, now));
            let running = !gone
                && !over
                && !s.ended
                && online.get(&s.origin).copied().unwrap_or(false)
                && now - s.last < RUNNING_MS;
            // its stretches of work: a session quiet for an hour and more (its host's laptop shut at night, Go live
            // the next morning) is drawn where it worked, never as one band through the quiet hours
            let mut worked =
                runs.get(&(s.origin.clone(), s.session.clone())).cloned().unwrap_or_else(|| vec![(s.first, s.last)]);
            // A live session runs on between its events: who joined it, who took the wheel, who left, as the marks
            // kept here say, belong to the stretch they fall in.
            if let Some((_, marks)) = kept.get(&s.session) {
                for m in marks {
                    let opens = m.kind == "joined" || m.kind == "driver";
                    if !(opens || m.kind == "left") || m.at > now {
                        continue;
                    }
                    // A mark widens the stretch it falls in or ends just after, never one an hour and more away: a
                    // guest's Huddle that was off writes its leave when it starts again, hours late. A join also
                    // starts the stretch it comes just before (a host who goes live again joins a moment before its
                    // first event); a leave starts nothing.
                    let i = worked.partition_point(|r| r.0 <= m.at);
                    if i > 0 && m.at <= worked[i - 1].1 + RUNNING_MS {
                        let r = &mut worked[i - 1];
                        r.1 = r.1.max(m.at);
                    } else if opens && i < worked.len() && worked[i].0 - m.at <= RUNNING_MS {
                        worked[i].0 = m.at;
                    }
                }
            }
            let mut item = json!({
                "id": s.session,
                "person": person,
                "machine": m.machine,
                "agent": s.agent,
                "label": s.label,
                "start": s.first,
                "end": (!running).then_some(if gone { s.last.min(m.ts) } else { s.last }),
                "last_at": s.last,
                "project": project,
                "runs": pairs(&worked),
                "together": [],
            });
            if let Some((row, marks)) = kept.get(&s.session) {
                if row.role == "guest" && !mine && row.host == person && origin != me {
                    // (only while it worked: a guest whose Huddle was off missed the host's leave in the night)
                    let t = both(
                        &both(
                            &presence(marks, &self.person, &row.host, row.first_at, row.last_at),
                            &presence(marks, &person, &row.host, row.first_at, row.last_at),
                        ),
                        &worked,
                    );
                    item["together"] = pairs(&t);
                } else if row.role == "host" && origin == me {
                    item["with"] = self.guests_of(row, marks);
                }
                seen.insert(s.session.clone());
            }
            out.push((s.first, item));
        }
        // Kept live sessions the log no longer has (it keeps fewer days, or its rows were capped).
        if !cut {
            for (id, (row, marks)) in &kept {
                if seen.contains(id) || row.last_at < from {
                    continue;
                }
                let repo = row.repo.as_deref();
                let (person, machine, project) = if row.role == "host" {
                    (self.person.clone(), self.machine.clone(), first_name(scope.names(repo)))
                } else {
                    let host_machine =
                        team.active().filter(|m| m.person == row.host && m.endpoint != me).find_map(|m| {
                            first_name(scope.shared_names(repo, &m.endpoint)).map(|p| (m.machine.clone(), p))
                        });
                    let Some((machine, p)) = host_machine else { continue };
                    (row.host.clone(), machine, Some(p))
                };
                let mut item = json!({
                    "id": id,
                    "person": person,
                    "machine": machine,
                    "agent": row.agent,
                    "label": row.label,
                    "start": row.first_at,
                    "end": row.last_at,
                    "last_at": row.last_at,
                    "project": project,
                    "together": [],
                });
                if row.role == "guest" {
                    let t = both(
                        &presence(marks, &self.person, &row.host, row.first_at, row.last_at),
                        &presence(marks, &row.host, &row.host, row.first_at, row.last_at),
                    );
                    item["together"] = pairs(&t);
                } else {
                    item["with"] = self.guests_of(row, marks);
                }
                out.push((row.first_at, item));
            }
        }
        out.sort_by_key(|(at, _)| *at);
        Ok(json!({
            "now": now,
            "from": from,
            "keep_days": keep_days,
            "cut": cut,
            "sessions": out.into_iter().map(|(_, v)| v).collect::<Vec<_>>(),
        }))
    }

    /// For a session this person hosted: each other person who joined it, and when this person and they were both in.
    fn guests_of(&self, row: &crate::history::SessionRow, marks: &[Mark]) -> Value {
        let host = &self.person;
        let mine = presence(marks, host, host, row.first_at, row.last_at);
        let mut by: BTreeMap<&str, Vec<(i64, i64)>> = BTreeMap::new();
        for m in marks.iter().filter(|m| m.kind == "joined" && &m.person != host && !m.person.is_empty()) {
            by.entry(&m.person).or_default();
        }
        let list: Vec<Value> = by
            .into_keys()
            .filter_map(|p| {
                let t = both(&mine, &presence(marks, p, host, row.first_at, row.last_at));
                (!t.is_empty()).then(|| json!({ "person": p, "together": pairs(&t) }))
            })
            .collect();
        json!(list)
    }
}
