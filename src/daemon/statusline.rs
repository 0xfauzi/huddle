//! What `huddle statusline` shows for one agent session of this machine (`Request::StatusLine`): only reads, and
//! answers with no prompt, session name or path in it.

use super::Daemon;
use crate::proto::{StatusLineInfo, Waits};
use crate::{agent, render, util};

/// How far back a message may still wait for a status line (the page's own waits go by seen or answered, not by day).
const WAIT_DAYS_MS: i64 = 14 * 86_400_000;
/// The first words of a waiting message, at most.
const FIRST_WORDS: usize = 60;

/// The most sessions `heard` keeps; past it, it starts over (a session's next hook puts it back).
const MAX_HEARD: usize = 4096;

impl Daemon {
    /// A hook of the session `key` reached this daemon; `off`: it says the session is in a folder that is off.
    pub(super) fn heard(&self, key: &str, off: bool) {
        let mut heard = self.heard.lock().unwrap();
        if heard.len() >= MAX_HEARD && !heard.contains_key(key) {
            heard.clear();
        }
        heard.insert(key.to_string(), off);
    }

    /// Whether this daemon sees the session: its hooks reached it since it started (Claude Code's hooks register
    /// nothing), it registered (its MCP server), or it logged activity here before.
    pub(super) fn status_line(&self, agent: &str, session_id: &str) -> StatusLineInfo {
        let key = format!("{agent}:{session_id}");
        let heard = self.heard.lock().unwrap().get(&key).copied();
        // Read before the store's lock: both take locks of their own.
        let machines = self.machines();
        let projects = self.projects().unwrap_or_default();
        let (team, seen, here, project, waiting, held) = {
            let g = self.inner.lock().unwrap();
            let seen = if heard == Some(true) || g.off.contains_key(&key) {
                "off"
            } else if heard.is_some()
                || g.live.contains_key(&key)
                || g.store.activity_session_of(&key).ok().flatten().is_some()
            {
                "live"
            } else {
                "unknown"
            };
            let live = g.live.get(&key);
            let repo = live.and_then(|l| l.git.repo.clone());
            let (here, project) = self.here_now(&machines, &projects, repo.as_deref());
            let waiting = self.waiting_for_me(&g.store);
            let held = held_for_agents(&g.store, live.map(|l| l.name.as_str()));
            (g.team.is_some(), seen.to_string(), here, project, waiting, held)
        };
        let st = self.joined.lock().unwrap();
        let mut info = StatusLineInfo {
            team,
            seen,
            halt: st.halts.contains_key(&key),
            here,
            project,
            waiting,
            held,
            ..Default::default()
        };
        // The session hosted under its key; more than one host view of it shows as one.
        let ids: Vec<String> = st.hosted.iter().filter(|(_, h)| h.key == key).map(|(id, _)| id.clone()).collect();
        for h in st.hosted.values().filter(|h| h.key == key) {
            info.hosted = true;
            info.guests.extend(h.guests.values().map(|g| g.person.clone()));
            if let Some(p) = h.driver.person() {
                info.driver = Some(p.to_string());
                info.mode = Some(h.mode.as_str().to_string());
            }
        }
        info.guests.sort();
        info.guests.dedup();
        drop(st);
        // A pass asked while a turn runs: who drives when it ends (wheel.rs), taken after the joined lock is let go.
        info.next = ids.iter().find_map(|id| self.wheel_next(id));
        info
    }
}

impl Daemon {
    /// Teammates with a computer online now, in a project of `repo` (else in any project this person is in), and the
    /// project's name when it is one.
    fn here_now(
        &self,
        machines: &[crate::proto::MachineInfo],
        projects: &[crate::proto::ProjectInfo],
        repo: Option<&str>,
    ) -> (Vec<String>, Option<String>) {
        let same = |a: &str, b: &str| a == b || a.ends_with(&format!("/{b}")) || b.ends_with(&format!("/{a}"));
        let mine: Vec<&crate::proto::ProjectInfo> =
            projects.iter().filter(|p| p.people.contains_key(self.person.get())).collect();
        let of_repo: Vec<&crate::proto::ProjectInfo> = match repo {
            Some(r) => mine.iter().copied().filter(|p| p.repos.iter().any(|x| same(x, r))).collect(),
            None => Vec::new(),
        };
        let (shown, project) = match of_repo.as_slice() {
            [one] => (vec![*one], Some(one.name.clone())),
            [] => (mine, None),
            many => (many.to_vec(), None),
        };
        let mut here: Vec<String> = machines
            .iter()
            .filter(|m| !m.is_me && m.online && m.person != self.person)
            .filter(|m| shown.iter().any(|p| p.people.contains_key(&m.person)))
            .map(|m| m.person.clone())
            .collect();
        here.sort();
        here.dedup();
        (here, project)
    }

    /// What was written to this person and still waits: not seen on any of their computers, not answered, not held,
    /// refused or dropped. Only reads.
    fn waiting_for_me(&self, store: &crate::store::Store) -> Option<Waits> {
        let rows = self.waiting_rows(store);
        waits(rows.iter().rev().map(|m| (writer(&m.from, None), m.body.as_str(), None)))
    }

    /// The messages written to this person that wait for them, oldest first.
    pub(super) fn waiting_rows(&self, store: &crate::store::Store) -> Vec<crate::history::MessageView> {
        let now = util::now_ms();
        let mine = format!("{}/terminal", self.person);
        let rows = store.mail_may_wait(now - WAIT_DAYS_MS, now + 1, 200).unwrap_or_default();
        rows.into_iter()
            .filter(|m| m.dir == "received" && m.seen_at.is_none())
            .filter(|m| m.notify || render::without_machine(&m.to) == mine)
            .collect()
    }
}

/// Messages held for this person's agents, newest first; `here`: the name of the session the line is for.
fn held_for_agents(store: &crate::store::Store, here: Option<&str>) -> Option<Waits> {
    let held = store.held().ok()?;
    waits(held.iter().rev().map(|m| {
        let to = render::without_machine(&m.to).split_once('/').map(|(_, s)| s.to_string());
        let to = to.map(|s| if Some(s.as_str()) == here { "this session".to_string() } else { s });
        (writer(&m.from, m.from_agent.as_deref()), m.body.as_str(), to)
    }))
}

/// Who wrote it, as a person reads it: `bob`, or `carol's Codex` for one of carol's agents. Printable, short.
fn writer(from: &str, agent_name: Option<&str>) -> String {
    let bare = render::without_machine(from);
    let w = match bare.split_once('/') {
        Some((p, "terminal")) | Some((p, "")) => p.to_string(),
        Some((p, s)) => match agent_name {
            Some(a) => format!("{p}\u{2019}s {}", agent::label(a)),
            None => format!("{p}\u{2019}s {s}"),
        },
        None => bare.to_string(),
    };
    util::one_line(&util::plain(&w), 40)
}

fn waits<'a>(rows: impl Iterator<Item = (String, &'a str, Option<String>)>) -> Option<Waits> {
    let mut w = Waits::default();
    for (who, body, to) in rows {
        if w.count == 0 {
            w.first = first_words(body);
            w.to = to;
        }
        w.count += 1;
        if !w.from.contains(&who) {
            w.from.push(who);
        }
    }
    (w.count > 0).then_some(w)
}

/// The first words of a message as one printable line: no markup made of it, no control characters, cut at a word.
fn first_words(body: &str) -> String {
    let line = util::one_line(&util::plain(&crate::doing::unframed(body)), 400);
    if line.chars().count() <= FIRST_WORDS {
        return line;
    }
    let cut: String = line.chars().take(FIRST_WORDS).collect();
    let cut = cut.rsplit_once(' ').map_or(cut.as_str(), |(a, _)| a).trim_end_matches([',', ';', ':', ' ']);
    format!("{cut}\u{2026}")
}
