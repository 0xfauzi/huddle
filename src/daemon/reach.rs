//! Before one writes to a session: when a message sent now is read there (at once, at its next step, only when asked,
//! after its person passes it on, ...) and what the one asking may do there. One answer for `huddle who`, `list_team`
//! and the page's write box (`write_check`), so the three say the same words. Unknown, never guessed, when a teammate's
//! Huddle is too old to say how its sessions take mail.

use super::Daemon;
use crate::{agent, config::Policy, net::Remote, proto::*};
use std::{collections::HashMap, sync::Arc};

/// The ways a session's own machine says it takes a message now (`SessionInfo::takes`).
const TAKES: [&str; 4] = ["now", "pause", "turn", "inbox"];

/// What a teammate's machine says of one of its sessions, for someone writing from here: `will` as `Reach::will`.
/// `online`: its machine is connected now. A person's own page (`agent` "person") is decided by the caller.
pub(super) fn remote_will(rem: Option<&Remote>, name: &str, online: bool, mine: bool) -> &'static str {
    if !online {
        return "offline";
    }
    let Some(rem) = rem else { return "unknown" };
    match rem.presence.inbound {
        Some(Policy::Refuse) if !mine => return "refused",
        Some(Policy::Hold) if !mine => return "held",
        // An engine that does not say what it does with mail from here says nothing of when it is read either.
        None if !mine => return "unknown",
        _ => {}
    }
    let Some(s) = rem.presence.sessions.iter().find(|s| s.name == name) else { return "waits" };
    if s.turns_only {
        return "turn";
    }
    s.takes.as_deref().and_then(|t| TAKES.iter().find(|k| **k == t).copied()).unwrap_or("unknown")
}

/// The words for `will` at a session: a short form for a column and the sentence. `me`: the person asking.
pub fn words(will: &str, s: &SessionInfo, me: &str) -> (String, String) {
    words_at(will, &s.agent, &s.person, &s.machine, &s.name, me)
}

/// The same, for a session known by its agent, person, machine and name.
pub fn words_at(will: &str, agent: &str, person: &str, machine: &str, name: &str, me: &str) -> (String, String) {
    struct S<'a> {
        agent: &'a str,
        person: String,
        machine: &'a str,
        name: &'a str,
    }
    let s = S { agent, person: person.to_string(), machine, name };
    let mine = s.person == me;
    let ag = match s.agent {
        "cli" => "it".to_string(),
        "shell" => "the shell session".to_string(),
        a => agent::display_name(a).to_string(),
    };
    let theirs = if mine { "you".to_string() } else { s.person.clone() };
    let cli = s.agent == "cli";
    let (short, long) = match will {
        "now" if cli => ("at once".into(), "Someone waits on it with huddle listen: it is printed at once.".into()),
        "now" => ("at once".into(), format!("{ag} reads it at once, woken if it is idle.")),
        "pause" => (
            "at its next step".into(),
            format!(
                "{ag} reads it at its next step: its next tool call, or when its turn ends. Idle, it waits for {theirs}."
            ),
        ),
        "turn" => (
            "in its next turn".into(),
            format!("A live session: {ag} takes it in its next turn, which its host or driver starts."),
        ),
        "inbox" if cli => (
            "only when read".into(),
            format!("Nobody waits on it now: it is read when someone runs huddle listen --as {}.", s.name),
        ),
        "inbox" => ("only when asked".into(), format!("{ag} reads it only when it is asked to check its inbox.")),
        "held" => (
            format!("after {theirs} passes it on"),
            format!("It waits for {theirs}: {ag} gets it only after {theirs} passes it on."),
        ),
        "waits" => ("when it runs again".into(), "Not running now: it gets it when it next runs.".into()),
        "offline" => (
            format!("when {} is back", s.machine),
            format!("{} is away: it goes when that computer is back.", s.machine),
        ),
        "refused" => ("refused".into(), format!("{} does not take messages from you.", s.person)),
        "none" => ("not on Huddle".into(), "Not on Huddle: it cannot get messages.".into()),
        _ => (
            "unknown".into(),
            format!("{}'s Huddle on {} is older and does not say when {ag} reads it.", s.person, s.machine),
        ),
    };
    // A sentence that starts with "it" or "the shell session" takes a capital; a person's name keeps its own case.
    let long = match long.strip_prefix("it ").or_else(|| long.strip_prefix("the ")) {
        Some(_) => {
            let mut c = long.chars();
            c.next().map(|f| f.to_uppercase().chain(c).collect()).unwrap_or_default()
        }
        None => long,
    };
    (short, long)
}

impl Daemon {
    /// Fills in `reach` on every row of a directory, for this machine's person asking (worked out here, never taken
    /// from a teammate's machine).
    pub(super) fn fill_reach(self: &Arc<Self>, rows: &mut [SessionInfo]) {
        let remotes = self.net().map(|n| n.remotes()).unwrap_or_default();
        let by_name: HashMap<(String, String), iroh::EndpointId> = self
            .team_state()
            .map(|t| {
                remotes
                    .keys()
                    .filter_map(|id| t.member(id).map(|m| ((m.person.clone(), m.machine.clone()), *id)))
                    .collect()
            })
            .unwrap_or_default();
        let grants = self.grants_list(false).unwrap_or_default();
        let projects = self.team_state().map(|t| t.projects()).unwrap_or_default();
        let me = self.person.clone();
        for s in rows.iter_mut() {
            let here = s.person == me && s.machine == self.machine;
            let will = if s.tier == Tier::None {
                "none"
            } else if here {
                match s.status.as_str() {
                    "offline" => "waits",
                    _ => s.takes.as_deref().and_then(|t| TAKES.iter().find(|k| **k == t).copied()).unwrap_or("inbox"),
                }
            } else {
                let id = by_name.get(&(s.person.clone(), s.machine.clone()));
                let rem = id.and_then(|id| remotes.get(id));
                remote_will(rem, &s.name, rem.is_some_and(|r| r.online), s.person == me)
            };
            let (short, words) = words(will, s, &me);
            let may = (s.hosted && s.person != me).then(|| {
                let covers = |g: &GrantInfo| {
                    g.grantor == s.person
                        && g.grantee == me
                        && match (&g.session, &s.activity) {
                            (Some(a), Some(b)) => a == b,
                            (Some(_), None) => false,
                            (None, _) => projects
                                .iter()
                                .any(|p| p.name == g.project && s.repo.as_ref().is_some_and(|r| p.repos.contains(r))),
                        }
                };
                let watch = grants.iter().any(|g| g.right == "watch-full" && covers(g));
                let drive = grants.iter().any(|g| g.right == "drive" && covers(g));
                match (watch, drive) {
                    (true, true) => {
                        format!("You may join it live, and drive when {} passes it to you.", s.person)
                    }
                    (true, false) => "You may join it live and watch it in full.".to_string(),
                    _ => format!("It runs live: you may join once {} lets you watch it.", s.person),
                }
            });
            s.reach = Some(Reach { will: will.into(), short, words, may });
        }
    }
}
