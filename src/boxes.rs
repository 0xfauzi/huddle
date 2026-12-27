//! The person's own command-line mailboxes (`huddle listen --as NAME`, and `terminal`): what `huddle mailbox` asks
//! the daemon and what it is told, and how the command line says it. The daemon's side is `daemon/boxes.rs`.

use serde::{Deserialize, Serialize};

/// A change to one of the person's mailboxes. Without `sure`, nothing changes: the answer says what would happen to
/// the mail in it and to mail sent to its name later, so the person reads that before they confirm.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BoxChange {
    pub name: String,
    /// `rename`, `archive` (put away), `restore` (bring back) or `retire`.
    pub act: String,
    /// The new name, for `rename`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub to: Option<String>,
    #[serde(default)]
    pub sure: bool,
}

/// One mailbox of the person's on this computer.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BoxRow {
    pub name: String,
    /// When it was last used (registered, listened on, written from), ms.
    pub last_used: i64,
    pub unread: u32,
    /// Of `unread`, those held for the person to pass on.
    #[serde(default)]
    pub held: u32,
    /// Who wrote what is unread (people, once each).
    #[serde(default)]
    pub from: Vec<String>,
    /// A `huddle listen` waits on it right now.
    pub listening: bool,
    /// Put away: out of the directory, its mail kept.
    pub away: bool,
    /// `terminal`: the person's own address, which cannot be renamed, put away or retired.
    pub own: bool,
}

/// A name that no longer is a mailbox: renamed (`to` is its name now) or retired (`to` is none).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GoneRow {
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub to: Option<String>,
    pub at: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct BoxList {
    pub person: String,
    pub machine: String,
    pub boxes: Vec<BoxRow>,
    #[serde(default)]
    pub gone: Vec<GoneRow>,
}

/// What a change did, or (not `done`) would do.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BoxDone {
    pub done: bool,
    pub said: String,
}

/// "1 unread, from bob", "2 unread (1 held for you), from bob and carol", "nothing unread".
pub fn unread_words(b: &BoxRow) -> String {
    if b.unread == 0 {
        return "nothing unread".into();
    }
    let held = if b.held > 0 { format!(" ({} held for you)", b.held) } else { String::new() };
    let from = if b.from.is_empty() { String::new() } else { format!(", from {}", and_list(&b.from)) };
    format!("{} unread{held}{from}", b.unread)
}

pub fn and_list(v: &[String]) -> String {
    match v {
        [] => String::new(),
        [a] => a.clone(),
        [rest @ .., last] => format!("{} and {last}", rest.join(", ")),
    }
}

/// `huddle mailbox`: each mailbox with its last use, what is unread and whether something listens on it now.
pub fn render(l: &BoxList, now: i64) -> String {
    let ago =
        |t: i64| if now - t < 60_000 { "just now".to_string() } else { format!("{} ago", crate::util::ago(t, now)) };
    let w = l.boxes.iter().map(|b| b.name.len()).max().unwrap_or(8).max(8);
    let line = |b: &BoxRow| {
        let mut s = format!("  {:w$}  last used {} · {}", b.name, ago(b.last_used), unread_words(b));
        if b.listening {
            s.push_str(" · a `huddle listen` waits on it now");
        }
        if b.own {
            s.push_str(" · your own address");
        }
        s + "\n"
    };
    let mut out = format!("Your mailboxes on {}, reachable as {}/<name>:\n", l.machine, l.person);
    for b in l.boxes.iter().filter(|b| !b.away) {
        out.push_str(&line(b));
    }
    let away: Vec<&BoxRow> = l.boxes.iter().filter(|b| b.away).collect();
    if !away.is_empty() {
        out.push_str("Put away (not in `huddle who`, their mail kept):\n");
        for b in away {
            out.push_str(&line(b));
        }
    }
    if !l.gone.is_empty() {
        out.push_str("Names given up:\n");
        for g in &l.gone {
            match &g.to {
                Some(to) => {
                    out.push_str(&format!("  {}  renamed to {to} {}: its mail goes there\n", g.name, ago(g.at)))
                }
                None => out.push_str(&format!("  {}  retired {}: mail to it is refused\n", g.name, ago(g.at))),
            }
        }
    }
    out.push_str(&format!(
        "Change one with `{c} mailbox rename OLD NEW`, `{c} mailbox archive NAME`, `{c} mailbox restore NAME` or \
         `{c} mailbox retire NAME`: each says first what happens to its mail.\n",
        c = crate::CLI
    ));
    out
}
