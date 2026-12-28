//! Decisions and the record of a session together (DESIGN.md of the working-together design, moment 9).
//!
//! - **A decision** is only what a person writes down: "Write down what you decided" on the page, `/decide` in the
//!   Claude Code add-on. Never an agent's summary. In a live session hosted here it goes on everyone's stream as a
//!   quiet line (`live::Event::Notice`, kind `decided`, its text `NAME decided: WORDS`), so a guest's Huddle that is
//!   older than this one still shows it, as a line; every Huddle that keeps the session keeps it as a note
//!   (`history::Note`, kind `decided`).
//! - **The record** is counted from what this computer kept of the session (its turns, marks, notes, requests and
//!   files): who was in it and when, the turns by whom, the suggestions sent, what was decided, what was allowed for
//!   someone, and the files changed. It is built on each person's own computer from what that computer saw, so it
//!   needs no frame of its own and nothing of it leaves the computer. `record_text` is the same as plain text, for the
//!   page's "Copy" and "Save as text".
//!
//! Routes (the page, `src/web/record9.js`):
//! - `GET /api/record9?session=ID`: the record, `{record}`, or `{error}` when nothing of it is kept here.
//! - `POST /api/record9/decide` `{session, text}`: writes a decision down; `{said}`.
//! - `POST /api/bye`: the page closes (`leave.rs`).

use super::Daemon;
use crate::history::{self as h, Turn};
use anyhow::{Result, bail};
use serde_json::{Value, json};
use std::collections::BTreeMap;

/// A decision's words, at most (characters, a choice: one or two sentences).
pub(super) const MAX_DECISION: usize = 400;
/// How the decision's quiet line on a live stream joins its writer and its words.
const DECIDED_SEP: &str = " decided: ";
/// Between the parts of a note of kind `aside` (the words, why) or `fine` (the request, fine or deny, the words).
pub(super) const ASIDE_SEP: char = '\u{1f}';

/// A decision as its quiet line says it.
pub(super) fn decided_line(by: &str, words: &str) -> String {
    format!("{by}{DECIDED_SEP}{words}")
}

/// The writer and the words of a decision's quiet line, if it is one.
pub(super) fn decided_parts(line: &str) -> Option<(&str, &str)> {
    let (by, words) = line.split_once(DECIDED_SEP)?;
    (!by.is_empty() && !by.contains(' ') && !words.trim().is_empty()).then_some((by, words))
}

/// A person's words, plain: a terminal's escape sequences go whole, every control character and hidden direction mark
/// goes, runs of spaces become one, at most `max` characters.
pub(super) fn words(s: &str, max: usize) -> String {
    let mut out = String::new();
    let mut cs = s.chars().peekable();
    while let Some(c) = cs.next() {
        if c == '\u{1b}' {
            if cs.peek() == Some(&'[') {
                cs.next();
                for n in cs.by_ref() {
                    if ('\u{40}'..='\u{7e}').contains(&n) {
                        break;
                    }
                }
            } else {
                cs.next();
            }
            out.push(' ');
        } else {
            out.push(c);
        }
    }
    crate::util::one_line(&crate::util::plain(&out), max)
}

/// Who a kept turn is counted to: the person who typed it in, or for a turn the agent began by itself, the guest it
/// is counted to, else the host.
fn turn_person(t: &Turn, host: &str) -> String {
    // The person the page's timeline names for the turn (its `by`): a guest's, or the writer of a message the host
    // gave, so that the record and the timeline say one thing. A turn of the person's own session is the host's.
    match t.source.as_str() {
        "own" | "terminal" => host.to_string(),
        _ => t.by.clone().filter(|b| !b.is_empty() && b != "terminal").unwrap_or_else(|| host.to_string()),
    }
}

fn hm(ms: i64) -> String {
    crate::render::hhmm(ms)
}

/// "Sunday 27 December 2026" for `ms`, local time.
fn day_words(ms: i64) -> String {
    const MONTHS: [&str; 12] = [
        "January",
        "February",
        "March",
        "April",
        "May",
        "June",
        "July",
        "August",
        "September",
        "October",
        "November",
        "December",
    ];
    let (y, m, d, ..) = crate::render::local(ms);
    format!("{d} {} {y}", MONTHS[(m as usize).clamp(1, 12) - 1])
}

fn and_list(names: &[String]) -> String {
    match names {
        [] => String::new(),
        [a] => a.clone(),
        [a @ .., b] => format!("{} and {b}", a.join(", ")),
    }
}

/// Whether the page's `path` is one of these routes.
pub(super) fn ours(path: &str) -> bool {
    path == "/api/record9" || path == "/api/record9/decide"
}

impl Daemon {
    /// `GET /api/record9?session=ID`.
    pub(super) fn record9_get(&self, q: &std::collections::HashMap<String, String>) -> Result<Value> {
        let Some(s) = q.get("session").filter(|s| !s.is_empty() && s.len() <= 200) else { bail!("Which session?") };
        Ok(json!({ "record": self.record_of(s)? }))
    }

    /// `POST /api/record9/decide` `{session, text}`.
    pub(super) fn record9_post(&self, path: &str, body: &[u8]) -> Result<Value> {
        #[derive(serde::Deserialize)]
        struct Decide {
            session: String,
            text: String,
        }
        if path != "/api/record9/decide" {
            bail!("This Huddle does not do that.");
        }
        let b: Decide = serde_json::from_slice(body).map_err(|_| anyhow::anyhow!("That is not a decision."))?;
        Ok(json!({ "said": self.decide(&b.session, &b.text)? }))
    }

    /// Writes a decision down in `session`, in its writer's own words.
    pub(super) fn decide(&self, session: &str, text: &str) -> Result<String> {
        let words = words(text, MAX_DECISION);
        if words.is_empty() {
            bail!("Write what you decided first.");
        }
        // A guest's decision goes to the host's computer, which writes it down with the guest's name (`guestdecide`).
        if let Some(r) = self.guest_decide(session, &words) {
            return r;
        }
        self.live_decided(session, decided_line(&self.person, &words))?;
        Ok("Written down. Everyone in the session sees it, and it stays in the record on each computer.".into())
    }

    /// The record of `session` as kept on this computer.
    pub(super) fn record_of(&self, session: &str) -> Result<Value> {
        let k = &self.hist;
        let got = k.with(|db| {
            let Some(row) = db.session_of(session)? else { return Ok(None) };
            let turns = db.turns(session, 5000)?;
            let marks = db.marks(session)?;
            let notes = db.notes(session)?;
            let mut files: BTreeMap<String, (i64, i64)> = BTreeMap::new();
            let mut allowed = Vec::new();
            // What someone said of a request before it was answered (`fine.rs`): its words, beside it when allowed.
            let said: Vec<(String, String, String)> = notes
                .iter()
                .filter(|n| n.kind == "fine")
                .filter_map(|n| {
                    let mut it = n.text.split(ASIDE_SEP);
                    let (r, f, w) = (it.next()?, it.next()?, it.next().unwrap_or_default());
                    (f == "fine").then(|| (r.to_string(), n.by.clone(), w.to_string()))
                })
                .collect();
            for t in &turns {
                for f in db.files(t.id)? {
                    let e = files.entry(f.path.clone()).or_default();
                    e.0 += f.added.unwrap_or(0);
                    e.1 += f.removed.unwrap_or(0);
                }
                for r in db.requests(t.id)? {
                    let by = r.by.clone().unwrap_or_default();
                    let fine = said.iter().rev().find(|s| s.0 == r.request);
                    // Allowed for someone: by a guest, after a guest's word, or in a turn that was someone else's.
                    let for_someone = (by != row.host && by != "terminal")
                        || fine.is_some_and(|f| f.1 != by)
                        || (by != "terminal" && turn_person(t, &row.host) != by);
                    if r.outcome.as_deref() == Some("allowed") && !by.is_empty() && for_someone {
                        let mut a = json!({ "at": r.answered_at.unwrap_or(r.at), "by": by, "what": r.shown.clone().unwrap_or(r.tool.clone()) });
                        if let Some((_, who, words)) = fine {
                            a["fine"] = json!(who);
                            a["note"] = json!(if words.is_empty() { "fine".to_string() } else { words.clone() });
                        }
                        allowed.push(a);
                    }
                }
            }
            Ok(Some((row, turns, marks, notes, files, allowed)))
        });
        let Some(Some((row, turns, marks, notes, files, allowed))) = got else {
            bail!("Nothing of this session is kept on this computer.");
        };
        let host = row.host.clone();
        // Who was in it, in the order they came: the host first.
        let mut people = vec![host.clone()];
        for m in &marks {
            if m.kind == "joined" && !m.person.is_empty() && !people.contains(&m.person) {
                people.push(m.person.clone());
            }
        }
        for t in &turns {
            let p = turn_person(t, &host);
            if !people.contains(&p) {
                people.push(p);
            }
        }
        let from = turns.first().map_or(row.first_at, |t| t.started_at.min(row.first_at));
        let to = row.last_at.max(turns.iter().map(|t| t.ended_at.unwrap_or(t.started_at)).max().unwrap_or(0));
        // Turns by whom, with when the first and the last began.
        let mut by: Vec<(String, usize, i64, i64)> = Vec::new();
        for t in &turns {
            let p = turn_person(t, &host);
            match by.iter_mut().find(|b| b.0 == p) {
                Some(b) => {
                    b.1 += 1;
                    b.3 = t.started_at;
                }
                None => by.push((p, 1, t.started_at, t.started_at)),
            }
        }
        // Suggestions sent, by whose, and how many of them the host changed before sending.
        let mut sent: Vec<(String, usize, usize)> = Vec::new();
        for t in turns.iter().filter(|t| t.suggested_by.is_some()) {
            let g = t.suggested_by.clone().unwrap_or_default();
            match sent.iter_mut().find(|s| s.0 == g) {
                Some(s) => {
                    s.1 += 1;
                    s.2 += usize::from(t.changed);
                }
                None => sent.push((g, 1, usize::from(t.changed))),
            }
        }
        let decided: Vec<Value> = notes
            .iter()
            .filter(|n| n.kind == "decided")
            .map(|n| {
                let agreed: Vec<&str> = notes
                    .iter()
                    .filter(|a| a.kind == "agreed" && a.text == n.at.to_string() && a.by != n.by)
                    .map(|a| a.by.as_str())
                    .collect();
                json!({ "at": n.at, "by": n.by, "text": n.text, "agreed": agreed })
            })
            .collect();
        let aside: Vec<Value> = notes
            .iter()
            .filter(|n| n.kind == "aside")
            .map(|n| {
                let (words, why) = n.text.split_once(ASIDE_SEP).unwrap_or((n.text.as_str(), ""));
                let text = format!(
                    "\u{201c}{words}\u{201d} was set aside{}",
                    if why.is_empty() { String::new() } else { format!(": {why}") }
                );
                json!({ "at": n.at, "by": n.by, "words": words, "why": why, "text": text })
            })
            .collect();
        // Suggestions with no answer: those that wait still, while it is hosted here, and those that waited when the
        // hosting ended (notes of kind `open`).
        let mut open: Vec<Value> = notes
            .iter()
            .filter(|n| n.kind == "open")
            .map(|n| json!({ "at": n.at, "by": n.by, "text": n.text }))
            .collect();
        {
            let js = self.joined.lock().unwrap();
            for p in js
                .hosted
                .values()
                .filter(|x| x.session == session)
                .flat_map(|x| x.waiting.iter())
                .filter(|p| p.signed.body.role == crate::joined::Role::Suggest)
            {
                open.push(
                    json!({ "at": p.arrived, "by": p.signed.body.guest, "text": crate::together::plain(&p.text, 300) }),
                );
            }
        }
        open.truncate(20);
        let me = self.person.clone();
        // This person's own leaving and coming back, in order: "Since you left" reads them.
        let mine: Vec<Value> = marks
            .iter()
            .filter(|m| m.person == me && (m.kind == "joined" || m.kind == "left"))
            .map(|m| json!({ "at": m.at, "kind": m.kind }))
            .collect();
        let others: Vec<Value> = marks
            .iter()
            .filter(|m| m.person != me && (m.kind == "joined" || m.kind == "left"))
            .map(|m| json!({ "at": m.at, "kind": m.kind, "person": m.person }))
            .collect();
        let turn_rows: Vec<Value> = turns
            .iter()
            .map(|t| {
                json!({
                    "at": t.started_at,
                    "by": turn_person(t, &host),
                    "suggested_by": t.suggested_by,
                    "how": t.how,
                    "prompt": t.prompt.as_deref().map(|p| h::cut(&words(p, 2000), 300)),
                })
            })
            .collect();
        let mut rec = json!({
            "session": row.session,
            "label": if row.label.is_empty() { session.to_string() } else { row.label.clone() },
            "host": host,
            "agent": row.agent,
            "repo": row.repo,
            "role": row.role,
            "me": me,
            "from": from,
            "to": to,
            "people": people,
            "by": by.iter().map(|(p, n, a, b)| json!({ "name": p, "n": n, "first": a, "last": b })).collect::<Vec<_>>(),
            "sent": sent.iter().map(|(p, n, c)| json!({ "name": p, "n": n, "changed": c })).collect::<Vec<_>>(),
            "aside": aside,
            "decided": decided,
            "allowed": allowed,
            "open": open,
            "changed": files.iter().map(|(p, (a, r))| json!({ "path": p, "added": a, "removed": r })).collect::<Vec<_>>(),
            "turns": turn_rows,
            "mine": mine,
            "others": others,
        });
        let text = record_text(&rec, &self.machine);
        rec["text"] = Value::String(text);
        Ok(rec)
    }
}

/// The record as plain text, as the page copies or saves it: lines a person reads, with the turns in order last.
pub(super) fn record_text(r: &Value, machine: &str) -> String {
    let s = |k: &str| r[k].as_str().unwrap_or_default().to_string();
    let n = |v: &Value| v.as_i64().unwrap_or(0);
    let names = |k: &str| {
        r[k].as_array()
            .map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect::<Vec<_>>())
            .unwrap_or_default()
    };
    let (from, to) = (n(&r["from"]), n(&r["to"]));
    let mut out = Vec::new();
    let host = s("host");
    let where_ = if s("role") == "guest" { format!("on {host}\u{2019}s computer") } else { "on this computer".into() };
    out.push(format!(
        "{}, {} {where_}{}",
        s("label"),
        if s("agent").is_empty() {
            "a session".to_string()
        } else {
            crate::agent::display_name(&s("agent")).to_string()
        },
        r["repo"].as_str().map(|p| format!(", {p}")).unwrap_or_default()
    ));
    out.push(format!("{}, {} to {}", day_words(from), hm(from), hm(to)));
    out.push(format!("People: {}", names("people").join(", ")));
    let empty = Vec::new();
    let arr = |k: &str| r[k].as_array().unwrap_or(&empty).clone();
    let by = arr("by");
    if by.is_empty() {
        out.push("Turns: none".into());
    } else {
        let parts: Vec<String> = by
            .iter()
            .map(|b| {
                let (a, z) = (n(&b["first"]), n(&b["last"]));
                let when = if n(&b["n"]) == 1 || hm(a) == hm(z) { hm(a) } else { format!("{} to {}", hm(a), hm(z)) };
                format!("{} {} ({when})", b["name"].as_str().unwrap_or_default(), n(&b["n"]))
            })
            .collect();
        out.push(format!("Turns: {}", parts.join(", ")));
    }
    let sent = arr("sent");
    let aside = arr("aside");
    if !sent.is_empty() || !aside.is_empty() {
        // Per person: sent changed, sent as written, set aside (the drawing's words).
        let mut per: Vec<(String, i64, i64, i64)> = Vec::new();
        for x in &sent {
            let c = n(&x["changed"]);
            per.push((x["name"].as_str().unwrap_or_default().into(), c, n(&x["n"]) - c, 0));
        }
        for a in &aside {
            let who = a["by"].as_str().unwrap_or_default().to_string();
            match per.iter_mut().find(|p| p.0 == who) {
                Some(p) => p.3 += 1,
                None => per.push((who, 0, 0, 1)),
            }
        }
        let parts: Vec<String> = per
            .iter()
            .map(|(p, c, w, a)| {
                let mut v = Vec::new();
                if *c > 0 {
                    v.push(format!("{c} sent changed"));
                }
                if *w > 0 {
                    v.push(format!("{w} sent as written"));
                }
                if *a > 0 {
                    v.push(format!("{a} set aside"));
                }
                format!("{p} {}: {}", c + w + a, v.join(", "))
            })
            .collect();
        out.push(format!("Suggestions: {}", parts.join("; ")));
        for a in &aside {
            let (w, y) = (a["words"].as_str().unwrap_or_default(), a["why"].as_str().unwrap_or_default());
            out.push(format!("  \u{201c}{w}\u{201d}{}", if y.is_empty() { String::new() } else { format!(": {y}") }));
        }
    }
    for a in arr("allowed") {
        let note = a["note"]
            .as_str()
            .map(|w| format!(", {}: \u{201c}{w}\u{201d}", a["fine"].as_str().unwrap_or_default()))
            .unwrap_or_default();
        out.push(format!(
            "Allowed for someone: {} allowed {} ({}{note})",
            a["by"].as_str().unwrap_or_default(),
            a["what"].as_str().unwrap_or_default().lines().next().unwrap_or_default(),
            hm(n(&a["at"]))
        ));
    }
    for d in arr("decided") {
        let agreed: Vec<String> = d["agreed"]
            .as_array()
            .map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect())
            .unwrap_or_default();
        out.push(format!(
            "Decided: {} ({}, {}{})",
            d["text"].as_str().unwrap_or_default(),
            d["by"].as_str().unwrap_or_default(),
            hm(n(&d["at"])),
            if agreed.is_empty() { String::new() } else { format!("; {} agreed", and_list(&agreed)) }
        ));
    }
    for o in arr("open") {
        out.push(format!(
            "Open: {}\u{2019}s suggestion \u{201c}{}\u{201d} has no answer",
            o["by"].as_str().unwrap_or_default(),
            o["text"].as_str().unwrap_or_default()
        ));
    }
    let changed = arr("changed");
    if !changed.is_empty() {
        let parts: Vec<String> = changed
            .iter()
            .map(|c| {
                let (a, d) = (n(&c["added"]), n(&c["removed"]));
                format!(
                    "{} +{a}{}",
                    c["path"].as_str().unwrap_or_default(),
                    if d > 0 { format!(" -{d}") } else { String::new() }
                )
            })
            .collect();
        out.push(format!("Changed: {}", parts.join(", ")));
    }
    let turns = arr("turns");
    if !turns.is_empty() {
        out.push(String::new());
        out.push("The turns, in order:".into());
        for t in &turns {
            let p = t["prompt"].as_str().unwrap_or_default();
            let sug = t["suggested_by"].as_str().map(|g| format!(", {g}\u{2019}s suggestion")).unwrap_or_default();
            out.push(format!(
                "{} {}{sug}: {}",
                hm(n(&t["at"])),
                t["by"].as_str().unwrap_or_default(),
                if p.is_empty() { "(no words kept)" } else { p }
            ));
        }
    }
    out.push(String::new());
    out.push(format!("Counted from what happened; kept on {machine}."));
    out.join("\n") + "\n"
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_record_reads_as_drawn() {
        let r = json!({
            "label": "web-bob", "agent": "claude-code", "host": "bob", "role": "host", "from": 0, "to": 60_000,
            "people": ["bob", "alice", "carol"], "by": [],
            "sent": [{ "name": "alice", "n": 1, "changed": 1 }, { "name": "carol", "n": 1, "changed": 0 }],
            "aside": [{ "by": "alice", "words": "also add a test", "why": "it can wait until the fix lands" }],
            "allowed": [{ "at": 0, "by": "bob", "what": "rm -rf .pytest_cache", "fine": "alice", "note": "caches only, fine" }],
            "open": [{ "by": "alice", "text": "should retry log each failure?" }],
            "decided": [], "changed": [], "turns": [],
        });
        let t = record_text(&r, "mbp");
        assert!(t.contains("Suggestions: alice 2: 1 sent changed, 1 set aside; carol 1: 1 sent as written\n"), "{t}");
        assert!(t.contains("  \u{201c}also add a test\u{201d}: it can wait until the fix lands\n"), "{t}");
        assert!(t.contains("Allowed for someone: bob allowed rm -rf .pytest_cache ("), "{t}");
        assert!(t.contains(", alice: \u{201c}caches only, fine\u{201d})"), "{t}");
        assert!(
            t.contains("Open: alice\u{2019}s suggestion \u{201c}should retry log each failure?\u{201d} has no answer"),
            "{t}"
        );
        // An older Huddle's record (no split, no open, no note) still reads.
        let old = json!({ "label": "w", "host": "bob", "from": 0, "to": 0, "people": ["bob"], "by": [],
            "sent": [{ "name": "alice", "n": 2 }], "aside": [], "allowed": [], "decided": [], "changed": [], "turns": [] });
        assert!(record_text(&old, "mbp").contains("Suggestions: alice 2: 2 sent as written"));
    }

    #[test]
    fn a_decided_line_is_read_back_and_a_plain_line_is_not() {
        let l = decided_line("bob", "no change to fetch()\u{2019}s signature today");
        assert_eq!(decided_parts(&l), Some(("bob", "no change to fetch()\u{2019}s signature today")));
        assert_eq!(decided_parts("alice left at 13:10."), None);
        assert_eq!(decided_parts("two words decided: x"), None);
        assert_eq!(words("bo\u{1b}[31mb\u{7}\nis\u{202e} here", 100), "bo b is here");
    }
}
