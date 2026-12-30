//! `GET /api/search` and `huddle find` (issue 20): what this computer keeps, searched by words and narrowed after, as
//! the page's Find draws it. Three stores are read as they are at the moment of the search, with no index of their own:
//! the activity log (what agents did: files, commands, session names, for every session this computer may see), the
//! turns history keeps (what was asked and answered, in sessions this person ran or was in) and the messages kept for
//! the page. Nothing is asked of any other computer, and nothing leaves this one.
//!
//! Who may see what is decided again at each search, from the team and its projects as they stand now, not from what
//! was true when a row came: a teammate's events only where a project this computer is in with theirs lists the
//! repository (`crate::project::may_see`), a turn of a teammate's session joined from here only while such a project holds
//! both, and the retention of each store is applied to the search itself, so a row past `keep_days` is not found even
//! before the store's next prune. Cleared history is gone from the tables, and there is no index to forget it.
//!
//! A plain scan, not an index: `tests/e2e/find_bench.py` measured it on a large kept history (DESIGN.md, "Finding
//! something again").

use super::*;
use crate::history::FoundTurn;
use crate::project::Project;
use crate::proto::FindAsk;
use std::collections::BTreeMap;

const DAY_MS: i64 = 86_400_000;
/// Matches answered at most when the ask names no number, and at most whatever it names.
const LIMIT: usize = 100;
const MAX_LIMIT: usize = 1000;
/// Turns read with their text at most per search (the newest first): past it, the answer says it stopped there.
const MAX_TURNS: usize = 2000;
/// Words in one search at most, and characters of one word.
const MAX_WORDS: usize = 8;
const MAX_WORD: usize = 100;
/// The line around a match: characters at most, and how many stand before the match when it has to be cut.
const LINE: usize = 220;
const BEFORE: usize = 80;
/// Times of every match, for the drawing of the kept days, at most.
const MAX_TIMES: usize = 5000;

/// The words of a search: lower case (ASCII, as SQLite's `lower` folds), a "quoted phrase" as one word.
pub fn words(q: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut rest = q.trim();
    while !rest.is_empty() && out.len() < MAX_WORDS {
        let (w, r) = if let Some(after) = rest.strip_prefix('"') {
            match after.find('"') {
                Some(i) => (&after[..i], &after[i + 1..]),
                None => (after, ""),
            }
        } else {
            match rest.find(char::is_whitespace) {
                Some(i) => (&rest[..i], &rest[i..]),
                None => (rest, ""),
            }
        };
        let w: String = w.trim().chars().filter(|c| !c.is_control()).take(MAX_WORD).collect::<String>();
        let w = w.to_ascii_lowercase();
        if !w.is_empty() && !out.contains(&w) {
            out.push(w);
        }
        rest = r.trim_start();
    }
    out
}

/// The line of `text` where the first of `words` stands, cut to about `LINE` characters around it, and whether it was
/// cut before and after. None when no word is in it.
pub fn line_of(text: &str, words: &[String]) -> Option<(String, bool, bool)> {
    let low = text.to_ascii_lowercase();
    let at = words.iter().filter_map(|w| at_start(&low, w)).min()?;
    let start = low[..at].rfind('\n').map_or(0, |i| i + 1);
    let end = low[at..].find('\n').map_or(low.len(), |i| at + i);
    let line = &text[start..end];
    let chars: Vec<char> = line.chars().collect();
    if chars.len() <= LINE {
        return Some((line.trim().to_string(), start > 0, end < text.len()));
    }
    let pos = line[..at - start].chars().count();
    let from = pos.saturating_sub(BEFORE).min(chars.len().saturating_sub(LINE));
    let to = (from + LINE).min(chars.len());
    let mut s: String = chars[from..to].iter().collect();
    // Whole words at the cut ends, where a space is near.
    if from > 0
        && let Some(i) = s.find(' ').filter(|i| *i < 20)
    {
        s = s[i + 1..].to_string();
    }
    if to < chars.len()
        && let Some(i) = s.rfind(' ').filter(|i| s.len() - i < 20)
    {
        s.truncate(i);
    }
    Some((s.trim().to_string(), true, true))
}

/// A path names `file` when it is that path or ends with it after a slash (`login.rs`, `auth/login.rs`).
fn names(path: &str, file: &str) -> bool {
    let (p, f) = (path.to_ascii_lowercase(), file.trim_start_matches("./").to_ascii_lowercase());
    !f.is_empty() && (p == f || p.ends_with(&format!("/{f}")))
}

/// Where `w` (lowercase) first stands at the start of a word of `low` (lowercase): "e" is in "edit", not in "acme".
pub fn at_start(low: &str, w: &str) -> Option<usize> {
    low.match_indices(w).map(|(i, _)| i).find(|&i| low[..i].chars().next_back().is_none_or(|c| !c.is_alphanumeric()))
}

fn has_all(hay: &str, words: &[String]) -> bool {
    let low = hay.to_ascii_lowercase();
    words.iter().all(|w| at_start(&low, w).is_some())
}

fn has_any(hay: &str, words: &[String]) -> bool {
    let low = hay.to_ascii_lowercase();
    words.iter().any(|w| at_start(&low, w).is_some())
}

/// A match, with what the page needs to say it and to go there.
struct Hit {
    at: i64,
    kind: &'static str,
    person: String,
    repo: Option<String>,
    branch: Option<String>,
    session: Option<String>,
    v: Value,
}

impl Daemon {
    /// `GET /api/search` and `Request::Find`.
    pub(crate) fn search(&self, ask: &FindAsk) -> Result<Value> {
        let t0 = std::time::Instant::now();
        let now = now_ms();
        let cfg = self.cfg();
        let words = words(&ask.q);
        let limit = ask.limit.unwrap_or(LIMIT).clamp(1, MAX_LIMIT);
        let kind = ask.kind.as_deref();
        if kind.is_some_and(|k| !matches!(k, "turn" | "change" | "message")) {
            bail!("A search finds turns, changes or messages: there is no other kind.");
        }
        if let (Some(f), Some(t)) = (ask.from, ask.to)
            && t <= f
        {
            bail!("A search's period has to end after it begins.");
        }
        let clean = |o: &Option<String>| o.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(str::to_string);
        let (person, repo, branch, file, session) =
            (clean(&ask.person), clean(&ask.repo), clean(&ask.branch), clean(&ask.file), clean(&ask.session));

        // Who may see what, as the team stands now.
        let team = self.team_state();
        let me = self.key.public();
        let me_s = me.to_string();
        let mine: Vec<Project> = team
            .as_ref()
            .map(|t| {
                t.projects().into_iter().filter(|p| !p.archived && p.people.contains_key(self.person.get())).collect()
            })
            .unwrap_or_default();
        let project = match ask.project.as_deref().filter(|p| !p.is_empty()) {
            None => None,
            Some(name) => match mine.iter().find(|p| p.name == name) {
                Some(p) => Some(p.clone()),
                None if team.as_ref().is_some_and(|t| t.project(name).is_ok()) => {
                    bail!("You are not in {name}: only its people can search it.")
                }
                None => bail!("There is no project called {name} in your team."),
            },
        };
        let scope = team.as_ref().map(|t| t.scope(&me));
        let projects_of = |repo: Option<&str>, who: &str| -> Vec<String> {
            mine.iter().filter(|p| p.lists(repo) && p.people.contains_key(who)).map(|p| p.name.clone()).collect()
        };

        // How far back each store keeps, applied to the search itself.
        let a_days = i64::from(cfg.activity.keep_days);
        let h_days = i64::from(cfg.history.keep_days);
        let events_from = now - a_days * DAY_MS;
        let kept_from = now - h_days * DAY_MS;
        let from = ask.from.unwrap_or(i64::MIN);
        let to = ask.to.unwrap_or(i64::MAX).min(now + 60_000);
        let narrowed = person.is_some()
            || repo.is_some()
            || branch.is_some()
            || file.is_some()
            || session.is_some()
            || project.is_some()
            || kind.is_some()
            || ask.from.is_some()
            || ask.to.is_some();
        let searching = !words.is_empty() || narrowed;
        let repo_is = |r: Option<&str>| {
            repo.as_deref()
                .is_none_or(|w| r.is_some_and(|r| crate::project::repo_key(r) == crate::project::repo_key(w)))
        };
        let person_is = |p: &str| person.as_deref().is_none_or(|w| w == p);
        let session_is = |s: &str| session.as_deref().is_none_or(|w| w == s);

        let mut took: BTreeMap<&str, u64> = BTreeMap::new();
        let lap = std::cell::Cell::new(std::time::Instant::now());
        let mark = |took: &mut BTreeMap<&str, u64>, k: &'static str| {
            took.insert(k, lap.get().elapsed().as_millis() as u64);
            lap.set(std::time::Instant::now());
        };
        let mut hits: Vec<Hit> = Vec::new();
        let mut recorded = BTreeMap::from([("turns", 0u64), ("changes", 0u64), ("messages", 0u64)]);
        let mut no_branch = 0u64;
        // What is recorded, by hour and person: the page draws the kept days from it.
        let mut held: BTreeMap<(i64, String), u64> = BTreeMap::new();
        let mut hold =
            |at: i64, who: &str| *held.entry((at - at.rem_euclid(3_600_000), who.to_string())).or_default() += 1;
        let mut turns_cut = false;

        // What history keeps here, and which of its sessions a search may show: this person's own and hosted ones,
        // and one joined from here only while a project this computer is in with its host lists its repository.
        let kept_ids: HashSet<String> = self
            .hist
            .with(|h| Ok(h.sessions_between(0, i64::MAX)?.into_iter().map(|r| r.session).collect()))
            .unwrap_or_default();
        // A session's task, as the page names it elsewhere: its first prompt, cut.
        let tasks: std::cell::RefCell<HashMap<String, Option<String>>> = Default::default();
        let task_of = |sid: &str| -> Option<String> {
            if let Some(t) = tasks.borrow().get(sid) {
                return t.clone();
            }
            let t = self.hist.with(|h| h.first_prompt(sid)).flatten().map(|p| {
                crate::history::cut(
                    crate::doing::unframed(&p).lines().find(|l| !l.trim().is_empty()).unwrap_or("").trim(),
                    90,
                )
            });
            tasks.borrow_mut().insert(sid.to_string(), t.clone());
            t
        };
        let turn_seen = |t: &FoundTurn| -> bool {
            let ok = match t.role.as_str() {
                "own" | "host" => true,
                _ => mine.iter().any(|p| p.has(&me) && p.people.contains_key(&t.host) && p.lists(t.repo.as_deref())),
            };
            ok && project.as_ref().is_none_or(|p| p.lists(t.repo.as_deref()))
        };
        let turn_person = |t: &FoundTurn| -> String {
            t.by.clone().unwrap_or_else(|| if t.role == "guest" { t.host.clone() } else { self.person.clone() })
        };
        let turn_passes = |t: &FoundTurn| -> bool {
            turn_seen(t)
                && person_is(&turn_person(t))
                && repo_is(t.repo.as_deref())
                && session_is(&t.session)
                && branch.as_deref().is_none_or(|b| t.branch.as_deref() == Some(b))
                && file.as_deref().is_none_or(|f| t.files.iter().any(|p| names(p, f)))
        };
        if h_days > 0 && kind.is_none_or(|k| k == "turn") {
            let (since, until) = (from.max(kept_from), to);
            if until > since {
                let all = self
                    .hist
                    .with(|h| h.find_turns(since, until, &[], usize::MAX, false, file.is_some()))
                    .unwrap_or_default();
                for t in &all {
                    if turn_passes(t) {
                        *recorded.get_mut("turns").unwrap() += 1;
                        hold(t.at, &turn_person(t));
                    } else if branch.is_some() && t.branch.is_none() && turn_seen(t) {
                        no_branch += 1;
                    }
                }
                if searching {
                    let found = self
                        .hist
                        .with(|h| h.find_turns(since, until, &words, MAX_TURNS, true, true))
                        .unwrap_or_default();
                    turns_cut = found.len() == MAX_TURNS;
                    let starts = |t: &FoundTurn| {
                        let hay = format!(
                            "{}\n{}\n{}",
                            t.prompt.as_deref().unwrap_or(""),
                            t.reply.as_deref().unwrap_or(""),
                            t.files.join("\n")
                        );
                        has_all(&hay, &words)
                    };
                    for t in found.into_iter().filter(|t| turn_passes(t) && starts(t)) {
                        let who = turn_person(&t);
                        let (field, line) = [("prompt", &t.prompt), ("reply", &t.reply)]
                            .into_iter()
                            .find_map(|(f, x)| x.as_deref().and_then(|x| line_of(x, &words)).map(|l| (f, Some(l))))
                            .unwrap_or(("file", None));
                        let shown: Vec<&String> = {
                            // The files that match first.
                            let mut v: Vec<&String> = t.files.iter().collect();
                            v.sort_by_key(|p| {
                                !(file.as_deref().is_some_and(|f| names(p, f))
                                    || words.iter().any(|w| p.to_ascii_lowercase().contains(w.as_str())))
                            });
                            v.into_iter().take(6).collect()
                        };
                        let first_line = |x: &Option<String>| {
                            x.as_deref().map(|p| {
                                crate::history::cut(
                                    crate::doing::unframed(p)
                                        .lines()
                                        .find(|l| !l.trim().is_empty())
                                        .unwrap_or("")
                                        .trim(),
                                    160,
                                )
                            })
                        };
                        hits.push(Hit {
                            at: t.at,
                            kind: "turn",
                            person: who.clone(),
                            repo: t.repo.clone(),
                            branch: t.branch.clone(),
                            session: Some(t.session.clone()),
                            v: json!({
                                "kind": "turn", "at": t.at, "person": who, "session": t.session, "label": t.label,
                                "agent": t.agent, "repo": t.repo, "branch": t.branch, "role": t.role, "host": t.host,
                                "source": t.source, "projects": projects_of(t.repo.as_deref(), &t.host),
                                "kept_here": true, "shared_only": false, "field": field,
                                "line": line.as_ref().map(|l| &l.0), "cut_before": line.as_ref().is_some_and(|l| l.1),
                                "cut_after": line.as_ref().is_some_and(|l| l.2),
                                "asked": if field == "prompt" { Value::Null } else { json!(first_line(&t.prompt)) },
                                "files": shown, "more_files": t.files.len().saturating_sub(shown.len()),
                                "task": task_of(&t.session), "rank": 2,
                            }),
                        });
                    }
                }
            }
        }

        mark(&mut took, "turns");
        // What agents did, from the activity log: one match per session and file (or per session, when the words are
        // in its name, its repository or its person).
        let events = {
            let since = from.max(events_from);
            if to > since && kind.is_none_or(|k| k == "change") {
                self.inner.lock().unwrap().store.activity_range(since, Some(to))?
            } else {
                Vec::new()
            }
        };
        let machine_of = |origin: &str| -> String {
            if origin == me_s {
                return self.machine.clone();
            }
            origin
                .parse::<iroh::EndpointId>()
                .ok()
                .and_then(|o| team.as_ref().and_then(|t| t.member(&o)).map(|m| m.machine.clone()))
                .unwrap_or_else(|| origin.chars().take(10).collect())
        };
        let event_seen = |origin: &str, repo: Option<&str>| -> bool {
            let ok = origin == me_s
                || origin.parse::<iroh::EndpointId>().is_ok_and(|o| match (&team, &scope) {
                    (Some(t), Some(s)) => crate::project::may_see(t, s, &self.person, &o, repo, false),
                    _ => false,
                });
            ok && project.as_ref().is_none_or(|p| {
                p.lists(repo) && (origin == me_s || origin.parse::<iroh::EndpointId>().is_ok_and(|o| p.has(&o)))
            })
        };
        // Sessions of the project, for narrowing messages to it.
        let mut in_project: HashSet<String> = HashSet::new();
        type Group = (i64, i64, u64, crate::activity::Event, BTreeMap<String, u64>);
        let mut groups: BTreeMap<(String, String, Option<String>), Group> = BTreeMap::new();
        for e in events {
            let w = &e.ev;
            if !event_seen(&e.origin, w.repo.as_deref()) {
                continue;
            }
            if project.is_some() {
                in_project.insert(w.session.clone());
            }
            if !(person_is(&e.person) && repo_is(w.repo.as_deref()) && session_is(&w.session)) {
                continue;
            }
            if file.as_deref().is_some_and(|f| {
                !w.target
                    .as_deref()
                    .is_some_and(|t| names(t, f) && matches!(w.class.as_deref(), Some("read" | "edit" | "write")))
            }) {
                continue;
            }
            if branch.is_some() {
                // The log holds no branch: such a change can't be said to be on one.
                no_branch += 1;
                continue;
            }
            *recorded.get_mut("changes").unwrap() += 1;
            hold(w.at, &e.person);
            if !searching {
                continue;
            }
            let target_hit = w.target.as_deref().filter(|t| file.is_some() || has_any(t, &words));
            let hay = format!(
                "{} {} {} {} {} {} {}",
                w.label,
                w.target.as_deref().unwrap_or(""),
                w.tool.as_deref().unwrap_or(""),
                w.repo.as_deref().unwrap_or(""),
                e.person,
                w.agent,
                w.class.as_deref().unwrap_or(&w.kind)
            );
            if !has_all(&hay, &words) {
                continue;
            }
            let key = (e.origin.clone(), w.session.clone(), target_hit.map(str::to_string));
            let g = groups.entry(key).or_insert_with(|| (w.at, w.at, 0, e.clone(), BTreeMap::new()));
            g.0 = g.0.min(w.at);
            if w.at >= g.1 {
                g.1 = w.at;
                g.3 = e.clone();
            }
            g.2 += 1;
            *g.4.entry(w.class.clone().unwrap_or_else(|| w.kind.clone())).or_default() += 1;
        }
        // A file a kept turn already found in the same session is said there, with its words.
        let turn_files: HashSet<(String, String)> = hits
            .iter()
            .filter_map(|h| Some((h.session.clone()?, h.v["files"].as_array()?.clone())))
            .flat_map(|(s, fs)| fs.into_iter().filter_map(move |f| Some((s.clone(), f.as_str()?.to_string()))))
            .collect();
        for ((origin, sid, target), (first, last, n, e, by)) in groups {
            if target.as_ref().is_some_and(|t| turn_files.contains(&(sid.clone(), t.clone()))) {
                continue;
            }
            let w = &e.ev;
            let kept = kept_ids.contains(&sid);
            hits.push(Hit {
                at: last,
                kind: "change",
                person: e.person.clone(),
                repo: w.repo.clone(),
                branch: None,
                session: Some(sid.clone()),
                v: json!({
                    "kind": "change", "at": last, "first": first, "n": n, "by_class": by,
                    "person": e.person, "machine": machine_of(&origin), "here": origin == me_s,
                    "session": sid, "label": w.label, "agent": w.agent, "repo": w.repo, "branch": null,
                    "projects": projects_of(w.repo.as_deref(), &e.person), "file": target,
                    "command": target.is_some() && !by.keys().any(|c| matches!(c.as_str(), "edit" | "write" | "read")),
                    "kept_here": kept,
                    // Words in what it did (its file or command, its tool) rank before words only in a name.
                    "rank": if has_any(&format!("{} {}", target.as_deref().unwrap_or(""), w.tool.as_deref().unwrap_or("")), &words) { 2 } else { 1 },
                    "task": if kept { task_of(&sid) } else { None },
                    // Only that it happened reached this computer: files, commands and times, never words.
                    "shared_only": !kept,
                }),
            });
        }

        mark(&mut took, "changes");
        // Messages kept for the page: this person's own, to and from their sessions and mailbox.
        if h_days > 0 && kind.is_none_or(|k| k == "message") && file.is_none() && branch.is_none() {
            let since = from.max(kept_from);
            let mail =
                if to > since { self.inner.lock().unwrap().store.mail_kept(since, to, 100_000)? } else { Vec::new() };
            let base = |a: &str| a.split('@').next().unwrap_or(a).to_string();
            let who = |a: &str| base(a).split('/').next().unwrap_or("").to_string();
            for m in mail {
                let other = if m.dir == "sent" { who(&m.to) } else { who(&m.from) };
                let author = who(&m.from);
                let sessions = [m.from_session.as_deref(), m.to_session.as_deref()];
                let passes = (person.as_deref().is_none_or(|p| p == author || p == other))
                    && session.as_deref().is_none_or(|s| sessions.contains(&Some(s)))
                    && (project.is_none() || sessions.iter().flatten().any(|s| in_project.contains(*s)))
                    && repo.is_none();
                if !passes {
                    continue;
                }
                *recorded.get_mut("messages").unwrap() += 1;
                hold(m.at, &author);
                if !searching {
                    continue;
                }
                let hay = format!("{}\n{} {}", m.body, base(&m.from), base(&m.to));
                if !has_all(&hay, &words) {
                    continue;
                }
                let line = line_of(&m.body, &words);
                let first =
                    |b: &str| crate::history::cut(b.lines().find(|l| !l.trim().is_empty()).unwrap_or("").trim(), LINE);
                hits.push(Hit {
                    at: m.at,
                    kind: "message",
                    person: author.clone(),
                    repo: None,
                    branch: None,
                    session: m.from_session.clone().or(m.to_session.clone()),
                    v: json!({
                        "kind": "message", "at": m.at, "id": m.id, "dir": m.dir, "person": author, "other": other,
                        "from": base(&m.from), "to": base(&m.to), "from_session": m.from_session,
                        "to_session": m.to_session, "stage": m.stage, "reply_to": m.reply_to,
                        "line": line.as_ref().map_or_else(|| first(&m.body), |l| l.0.clone()),
                        "cut_before": line.as_ref().is_some_and(|l| l.1), "cut_after": line.as_ref().is_some_and(|l| l.2),
                        "kept_here": true, "shared_only": false, "rank": 2,
                    }),
                });
            }
        }

        mark(&mut took, "messages");
        hits.sort_by_key(|h| std::cmp::Reverse(h.at));
        // What narrowing would leave, counted over every match.
        let mut facets: BTreeMap<&str, BTreeMap<String, u64>> = BTreeMap::new();
        let mut branch_unknown = 0u64;
        for h in &hits {
            *facets.entry("person").or_default().entry(h.person.clone()).or_default() += 1;
            *facets.entry("kind").or_default().entry(h.kind.to_string()).or_default() += 1;
            if let Some(r) = &h.repo {
                *facets.entry("repo").or_default().entry(r.clone()).or_default() += 1;
            }
            match &h.branch {
                Some(b) => *facets.entry("branch").or_default().entry(b.clone()).or_default() += 1,
                None => branch_unknown += 1,
            }
            for p in h.v["projects"].as_array().into_iter().flatten().filter_map(Value::as_str) {
                *facets.entry("project").or_default().entry(p.to_string()).or_default() += 1;
            }
            if let Some(f) = h.v["file"].as_str().filter(|_| h.v["command"] != true) {
                *facets.entry("file").or_default().entry(f.to_string()).or_default() += 1;
            }
            for f in h.v["files"].as_array().into_iter().flatten().filter_map(Value::as_str) {
                *facets.entry("file").or_default().entry(f.to_string()).or_default() += 1;
            }
        }
        let top = |m: &BTreeMap<String, u64>, n: usize| {
            let mut v: Vec<(&String, &u64)> = m.iter().collect();
            v.sort_by(|a, b| b.1.cmp(a.1).then_with(|| a.0.cmp(b.0)));
            v.into_iter().take(n).map(|(k, n)| json!([k, n])).collect::<Vec<_>>()
        };
        let facets: serde_json::Map<String, Value> =
            facets.iter().map(|(k, m)| (k.to_string(), json!(top(m, if *k == "file" { 12 } else { 20 })))).collect();
        let total = hits.len();
        let times: Vec<Value> = hits.iter().take(MAX_TIMES).map(|h| json!([h.at, h.person, h.kind])).collect();
        let shown: Vec<Value> = hits.into_iter().take(limit).map(|h| h.v).collect();
        let began = self.inner.lock().unwrap().store.began().ok().flatten();
        Ok(json!({
            "q": ask.q,
            "words": words,
            "ask": ask,
            "now": now,
            "searched": searching,
            "kept": {
                "activity_days": a_days, "history_days": h_days,
                "changes_from": events_from, "turns_from": if h_days > 0 { Some(kept_from) } else { None },
                "messages_from": if h_days > 0 { Some(kept_from) } else { None },
                "began": began, "capture": cfg.activity.capture,
            },
            "projects": mine.iter().map(|p| &p.name).collect::<Vec<_>>(),
            "recorded": recorded,
            "total": total,
            "shown": shown.len(),
            "turns_cut": turns_cut,
            // With a branch asked for: records this computer holds no branch for, left out.
            "no_branch": no_branch,
            "branch_unknown": branch_unknown,
            "facets": facets,
            "times": times,
            "held": held.into_iter().map(|((t, p), n)| json!([t, p, n])).collect::<Vec<_>>(),
            "hits": shown,
            "took_ms": t0.elapsed().as_millis() as u64,
            "took": took,
        }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn words_and_lines() {
        assert_eq!(words(r#"Retry  "the cache" Retry"#), vec!["retry", "the cache"]);
        assert!(words("   ").is_empty());
        let t = "first line\nwe chose a Retry of five\nlast";
        assert_eq!(line_of(t, &words("retry")), Some(("we chose a Retry of five".into(), true, true)));
        assert_eq!(line_of(t, &words("nothing")), None);
        let long = format!("{} needle {}", "word ".repeat(100), "tail ".repeat(100));
        let (l, b, a) = line_of(&long, &words("needle")).unwrap();
        assert!(l.contains("needle") && b && a && l.chars().count() <= LINE, "{l}");
        assert!(names("src/auth/login.rs", "login.rs") && names("src/auth/login.rs", "auth/login.rs"));
        assert!(!names("src/auth/relogin.rs", "login.rs"));
    }
}
