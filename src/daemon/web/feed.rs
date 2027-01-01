//! `GET /api/feed`: the project day's running account (issues 30 and 32): what the sessions this page may show did, one
//! event at a time, in the order this computer came to hold them, with a cursor so that a page that lost its link asks
//! again from where it was and gets each event once.
//!
//! Only what the day may already show: a teammate's session only where a project this computer and that session's
//! computer are both in lists its repository now (as `/api/team/days`), and of a session this person is not in only that
//! it started, which files it changed and that it ended (the day's strand and its changed files). The prompts and the
//! ends of turns come only for this person's own sessions and those they joined, as the day's line does. Reads, searches
//! and commands are not told: the day does not show them either.

use super::*;
use crate::util;
use std::collections::HashMap;

/// Events read from the log in one answer, at most; `more` says there are others after them.
pub const FEED_PAGE: usize = 500;
/// A prompt's words, at most, in a line (its first line only).
const PROMPT_CHARS: usize = 140;
/// How long a prompt waits for its turn to be written before it is shown without its words.
const PROMPT_WAIT_MS: i64 = 10_000;

/// The branch of the turn an event was part of: a prompt's own turn (the one that began with it, within a few seconds),
/// else the last that began by then. A session's start and end are part of no turn.
fn branch_at(turns: &[(i64, Option<String>)], at: i64, kind: &str) -> Option<String> {
    let turn = match kind {
        "start" | "end" => None,
        "prompt" => turns.iter().filter(|t| (t.0 - at).abs() <= 5_000).min_by_key(|t| (t.0 - at).abs()),
        _ => turns.iter().rev().find(|t| t.0 <= at),
    };
    turn.and_then(|t| t.1.clone())
}

impl Daemon {
    /// The events after `after` (an id of this computer's activity log; 0 for the first ask, which starts at `since`).
    pub(super) fn page_feed(&self, after: i64, since: i64) -> Result<Value> {
        let team = self.team_state().ok_or_else(|| anyhow!("This machine isn't in a team yet."))?;
        let me = self.key.public();
        let here = me.to_string();
        let scope = team.scope(&me);
        let (rows, mut next, oldest) = {
            let g = self.inner.lock().unwrap();
            let (rows, next) = g.store.activity_page(after.max(0), if after > 0 { 0 } else { since }, FEED_PAGE)?;
            (rows, next, g.store.activity_oldest()?)
        };
        let mut more = rows.len() >= FEED_PAGE;
        let now = util::now_ms();
        // Each session's role here and its turns, read once an answer.
        let mut roles: HashMap<(String, String), bool> = HashMap::new();
        let mut turns: HashMap<String, Vec<crate::history::Turn>> = HashMap::new();
        // The branch each turn of a session this person is in began on, where the history kept it (the log holds none).
        let mut branches: HashMap<String, Vec<(i64, Option<String>)>> = HashMap::new();
        let mut lines = Vec::new();
        for e in rows {
            let Ok(origin) = e.origin.parse::<iroh::EndpointId>() else { continue };
            let Some(m) = team.member(&origin) else { continue };
            let mine = m.person == self.person;
            let projects = if mine {
                scope.names(e.ev.repo.as_deref())
            } else {
                scope.shared_names(e.ev.repo.as_deref(), &origin)
            };
            // A teammate's session in no project shared now is not on the day: not here either.
            if !mine && (projects.is_empty() || !team.is_active(&origin)) {
                continue;
            }
            let key = (e.origin.clone(), e.ev.session.clone());
            let inside = *roles.entry(key).or_insert_with(|| {
                let role = self.hist.with(|h| h.role(&e.ev.session)).flatten();
                mine && e.origin == here
                    || role.is_some_and(|(role, host)| {
                        if role == "guest" { host == m.person && e.origin != here } else { e.origin == here }
                    })
            });
            let class = e.ev.class.as_deref();
            let kind = match (e.ev.kind.as_str(), class) {
                ("start", _) => "start",
                ("end", _) => "end",
                ("tool", Some("edit" | "write")) if e.ev.target.is_some() => "change",
                ("prompt", _) if inside => "prompt",
                ("stop", _) if inside => "stop",
                _ => continue,
            };
            let mut line = json!({
                "id": e.id,
                "at": e.ev.at,
                "told": e.received_at,
                "here": e.origin == here,
                "person": m.person,
                "machine": m.machine,
                "session": e.ev.session,
                "label": e.ev.label,
                "agent": e.ev.agent,
                "repo": e.ev.repo,
                "projects": projects,
                "kind": kind,
                "inside": inside,
            });
            // Of the turn it was part of; of a teammate's session, the one its computer said it was on then. Where
            // neither is known (an older Huddle there, before the first turn) it is null, never the branch of now.
            line["branch"] = json!(e.ev.branch);
            if inside {
                let bs = branches
                    .entry(e.ev.session.clone())
                    .or_insert_with(|| self.hist.with(|h| h.turn_branches(&e.ev.session)).unwrap_or_default());
                if let Some(b) = branch_at(bs, e.ev.at, kind) {
                    line["branch"] = json!(b);
                }
            }
            if kind == "change" {
                line["file"] = json!(e.ev.target);
            }
            if kind == "prompt" {
                let ts = turns.entry(e.ev.session.clone()).or_insert_with(|| {
                    self.hist.with(|h| h.turns(&e.ev.session, crate::history::MAX_BRIEF)).unwrap_or_default()
                });
                // The turn its hook started: the one that began nearest to it, within a few seconds.
                let found = ts
                    .iter()
                    .filter(|t| (t.started_at - e.ev.at).abs() <= 5_000)
                    .min_by_key(|t| (t.started_at - e.ev.at).abs());
                if found.is_none_or(|t| t.prompt.is_none()) && now - e.received_at < PROMPT_WAIT_MS {
                    // Its turn, or the turn's words, are not written yet: the page asks again from here, rather than
                    // keep a prompt without words.
                    next = e.id - 1;
                    more = false;
                    break;
                }
                if let Some(t) = found {
                    line["turn_at"] = json!(t.started_at);
                    if let Some(p) = &t.prompt {
                        let first = p.lines().map(str::trim).find(|l| !l.is_empty()).unwrap_or("");
                        let mut cut: String = first.chars().take(PROMPT_CHARS).collect();
                        if first.chars().nth(PROMPT_CHARS).is_some() {
                            // cut at the last whole word, and say that it goes on
                            if let Some(i) = cut.rfind(' ') {
                                cut.truncate(i);
                            }
                            cut.push('\u{2026}');
                        }
                        line["prompt"] = json!(util::printable(&cut));
                    }
                    if t.woke {
                        line["woke"] = json!(true);
                    }
                    if let Some(by) = &t.by {
                        line["by"] = json!(by);
                    }
                }
            }
            lines.push(line);
        }
        Ok(json!({ "now": now, "up": *UP, "next": next, "more": more, "oldest": oldest, "lines": lines }))
    }
}
