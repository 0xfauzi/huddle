//! The person's own command-line mailboxes (`huddle listen --as NAME`, and `terminal`, kept for good: see
//! `sessions.rs`), and what the person does with them: rename, put away (archive), bring back, retire.
//!
//! What a change leaves behind is kept in the store (`mailbox_marks`), so it holds after a restart:
//! - put away: the mailbox stays (its row in `sessions`, its mail), but it is out of the directory (`who`,
//!   `list_team`, the page's lists, what teammates are told). Mail sent to it is still taken and kept there.
//! - renamed: the old name is the same mailbox's. Mail that comes for it (also mail a teammate's computer queued
//!   while it was offline) goes to the mailbox at its name now, and the sender is told so. No other session takes the
//!   old name.
//! - retired: the name is given up for good. Its unread mail is dropped (refused, so the senders' computers are told),
//!   mail that comes for it later is refused with the reason, and no session takes the name again here.
//!
//! The receiving side decides on arrival (`arrival`), so what a teammate's computer queued for the old name while it was
//! offline is never given to another session. Teammates' computers hear of the names given up in their presence
//! (`Presence::boxes_gone`, an optional field an older Huddle ignores), so a send to one says what happened before
//! anything leaves (`hint`).

use super::directory::Target;
use super::{Daemon, Inner, log};
use crate::boxes::{BoxChange, BoxDone, BoxList, BoxRow, GoneRow, and_list};
use crate::net::Remote;
use crate::store::Store;
use crate::util;
use anyhow::{Result, bail};
use iroh::EndpointId;
use rusqlite::{OptionalExtension, params};
use std::collections::{BTreeMap, HashMap};

const TERMINAL: &str = "terminal";

/// What a change left on a name.
#[derive(Debug, Clone, PartialEq)]
pub(super) enum Mark {
    Away,
    Renamed(String),
    Retired,
}

fn ensure(s: &Store) -> Result<()> {
    s.db().execute_batch(
        "CREATE TABLE IF NOT EXISTS mailbox_marks (name TEXT PRIMARY KEY, state TEXT NOT NULL, now_name TEXT,
         at INTEGER NOT NULL)",
    )?;
    Ok(())
}

fn read(st: String, now: Option<String>) -> Mark {
    match (st.as_str(), now) {
        ("away", _) => Mark::Away,
        ("renamed", Some(n)) => Mark::Renamed(n),
        _ => Mark::Retired,
    }
}

fn mark(s: &Store, name: &str) -> Result<Option<(Mark, i64)>> {
    ensure(s)?;
    let row: Option<(String, Option<String>, i64)> = s
        .db()
        .query_row("SELECT state, now_name, at FROM mailbox_marks WHERE name = ?1", [name], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?))
        })
        .optional()?;
    Ok(row.map(|(st, now, at)| (read(st, now), at)))
}

fn marks(s: &Store) -> Result<Vec<(String, Mark, i64)>> {
    ensure(s)?;
    let mut st = s.db().prepare("SELECT name, state, now_name, at FROM mailbox_marks ORDER BY at DESC")?;
    let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?.into_iter().map(|(n, st, now, at)| (n, read(st, now), at)).collect())
}

fn set_mark(s: &Store, name: &str, m: &Mark, at: i64) -> Result<()> {
    ensure(s)?;
    let (st, now) = match m {
        Mark::Away => ("away", None),
        Mark::Renamed(n) => ("renamed", Some(n.as_str())),
        Mark::Retired => ("retired", None),
    };
    s.db().execute(
        "INSERT OR REPLACE INTO mailbox_marks (name, state, now_name, at) VALUES (?1, ?2, ?3, ?4)",
        params![name, st, now, at],
    )?;
    Ok(())
}

/// Why no session may take `name` here: a mailbox of the person's had it and gave it up (renamed or retired). A put
/// away one still holds its name as any mailbox does (its row in `sessions`).
pub(super) fn reserved(s: &Store, name: &str) -> Option<String> {
    match mark(s, name).ok().flatten()?.0 {
        Mark::Renamed(n) => Some(format!(
            "'{name}' was one of your mailboxes, renamed to {n}: mail for it goes there, so no other session takes the name"
        )),
        Mark::Retired => Some(format!("'{name}' is a mailbox you retired: no session takes the name again")),
        Mark::Away => None,
    }
}

/// The remembered sessions as the directory shows them: without the mailboxes put away.
pub(super) fn leave_out_away(s: &Store, known: &mut Vec<crate::store::Remembered>) {
    let away: Vec<String> =
        marks(s).unwrap_or_default().into_iter().filter(|(_, m, _)| *m == Mark::Away).map(|(n, ..)| n).collect();
    if !away.is_empty() {
        known.retain(|r| !(r.mailbox && away.contains(&r.name)));
    }
}

/// The names given up here, as teammates' computers are told of them (`Presence::boxes_gone`): `to:<name>` for one
/// renamed, `away` for one put away, `retired`.
pub(super) fn gone_for_presence(s: &Store) -> BTreeMap<String, String> {
    marks(s)
        .unwrap_or_default()
        .into_iter()
        .take(100)
        .map(|(n, m, _)| {
            let v = match m {
                Mark::Away => "away".to_string(),
                Mark::Renamed(to) => format!("to:{to}"),
                Mark::Retired => "retired".to_string(),
            };
            (n, v)
        })
        .collect()
}

/// What happens to mail for one of the person's names as it arrives here.
pub(super) enum Arrival {
    Plain,
    /// Renamed: to the same mailbox at its name now; the note is for the sender.
    Moved(String, String),
    /// Put away: kept there; the note is for the sender.
    Away(String),
    /// Retired: refused, with the reason.
    Retired(String),
}

impl Daemon {
    /// The mailbox of the person's on this computer called `name`: a `listen --as` one (or `terminal`).
    fn own_box(&self, g: &Inner, name: &str) -> Result<Option<crate::store::Remembered>> {
        Ok(g.store.session_by_name(name)?.filter(|r| r.mailbox && r.key.starts_with("cli:")))
    }

    /// Mail for `name` arriving here (from a teammate's computer, also one that queued it while offline).
    pub(super) fn arrival(&self, name: &str) -> Arrival {
        let g = self.inner.lock().unwrap();
        match mark(&g.store, name).ok().flatten().map(|(m, _)| m) {
            Some(Mark::Renamed(to)) => {
                let note =
                    format!("{p} renamed the mailbox {name} to {to}: it waits there as {p}/{to}", p = self.person);
                Arrival::Moved(to, note)
            }
            Some(Mark::Retired) => Arrival::Retired(format!(
                "refused: {p} retired the mailbox {name}, so it takes no mail; nothing was delivered",
                p = self.person
            )),
            Some(Mark::Away) => Arrival::Away(format!(
                "{} put the mailbox {name} away: it is kept there until they bring it back",
                self.person
            )),
            None => Arrival::Plain,
        }
    }

    /// A `cli:` session registering (`huddle listen --as`, `send --from`): refused for a name given up or put away,
    /// with what happened to it.
    pub(super) fn box_may_register(&self, g: &Inner, key: &str) -> Result<()> {
        let Some(name) = key.strip_prefix("cli:") else { return Ok(()) };
        match mark(&g.store, name)?.map(|(m, _)| m) {
            Some(Mark::Renamed(to)) => {
                bail!("you renamed the mailbox {name} to {to}: use the name {to}, which has its mail")
            }
            Some(Mark::Retired) => bail!("you retired the mailbox {name}: the name is not used again; pick another"),
            Some(Mark::Away) => bail!(
                "you put the mailbox {name} away: `{} mailbox restore {name}` brings it back, with its mail",
                crate::CLI
            ),
            None => Ok(()),
        }
    }

    /// Sending to `person/name` where no session has that name: a name the person (here) or a teammate (as their
    /// presence tells) gave up. `None`: nothing known of it, the usual refusal stands.
    pub(super) fn box_hint(
        &self,
        g: &Inner,
        remotes: &HashMap<EndpointId, Remote>,
        person: &str,
        name: &str,
    ) -> Option<Result<Target>> {
        if person == self.person {
            return match mark(&g.store, name).ok().flatten()?.0 {
                Mark::Renamed(to) => Some(Ok(Target::Session { address: self.addr(&to), key: g.live_called(&to) })),
                Mark::Away => Some(Ok(Target::Session { address: self.addr(name), key: None })),
                Mark::Retired => Some(Err(anyhow::anyhow!("you retired the mailbox {name}: it takes no mail"))),
            };
        }
        let team = g.team.as_ref()?;
        for (id, r) in remotes {
            let Some(m) = team.member(id).filter(|m| m.person == person && m.active) else { continue };
            let Some(v) = r.presence.boxes_gone.get(name) else { continue };
            if v == "retired" {
                return Some(Err(anyhow::anyhow!(
                    "{person} retired the mailbox {name}: it takes no mail, so nothing was sent"
                )));
            }
            // Renamed or put away: it goes to that computer, which takes it into the same mailbox and says so.
            return Some(Ok(Target::Remote {
                address: format!("{person}/{name}"),
                machine: *id,
                machine_name: m.machine.clone(),
                online: r.online,
            }));
        }
        None
    }

    /// `huddle mailbox`, and the page's This computer: each of the person's mailboxes here.
    pub(super) fn boxes_list(&self) -> Result<BoxList> {
        let g = self.inner.lock().unwrap();
        let now = util::now_ms();
        let mut boxes = Vec::new();
        for r in g.store.sessions()?.into_iter().filter(|r| r.mailbox && r.key.starts_with("cli:")) {
            let listening = g.polling.get(&r.key).is_some_and(|n| *n > 0);
            let (unread, held, from) = self.unread_of(&g, &r.name)?;
            let away = matches!(mark(&g.store, &r.name)?, Some((Mark::Away, _)));
            boxes.push(BoxRow {
                own: r.name == TERMINAL,
                last_used: if listening { now } else { r.last_seen },
                name: r.name,
                unread,
                held,
                from,
                listening,
                away,
            });
        }
        // The terminal first, then the most recently used.
        boxes.sort_by_key(|b| (!b.own, -b.last_used));
        let gone = marks(&g.store)?
            .into_iter()
            .filter_map(|(name, m, at)| match m {
                Mark::Renamed(to) => Some(GoneRow { name, to: Some(to), at }),
                Mark::Retired => Some(GoneRow { name, to: None, at }),
                Mark::Away => None,
            })
            .collect();
        Ok(BoxList { person: self.person.clone(), machine: self.machine.clone(), boxes, gone })
    }

    /// What is unread in a mailbox: how many, how many of those are held for the person, and who wrote ("you" for the
    /// person's own sessions).
    fn unread_of(&self, g: &Inner, name: &str) -> Result<(u32, u32, Vec<String>)> {
        let mut st = g.store.db().prepare_cached(
            "SELECT sender, held FROM messages WHERE recipient = ?1 AND read_at IS NULL ORDER BY sent_at",
        )?;
        let rows: Vec<(String, bool)> =
            st.query_map([self.addr(name)], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
        let mut from: Vec<String> = Vec::new();
        for (s, _) in &rows {
            let p = s.split('/').next().unwrap_or(s);
            let p = if p == self.person { "you".to_string() } else { p.to_string() };
            if !from.contains(&p) {
                from.push(p);
            }
        }
        Ok((rows.len() as u32, rows.iter().filter(|(_, h)| *h).count() as u32, from))
    }

    /// One change to a mailbox. Without `sure` nothing changes and `said` is what it would do; bringing one back is
    /// done at once (nothing is lost by it).
    pub(super) fn boxes_change(&self, c: BoxChange) -> Result<BoxDone> {
        let name = util::slug(&c.name);
        let now = util::now_ms();
        let mut g = self.inner.lock().unwrap();
        let g = &mut *g;
        if name == TERMINAL {
            bail!(
                "terminal is your own address, where teammates write to you: it cannot be renamed, put away or retired"
            );
        }
        let Some(r) = self.own_box(g, &name)? else {
            match mark(&g.store, &name)?.map(|(m, _)| m) {
                Some(Mark::Renamed(to)) => bail!("{name} is renamed to {to} already"),
                Some(Mark::Retired) => bail!("{name} is retired already"),
                _ => bail!("you have no mailbox called {name} on this computer"),
            }
        };
        let away = matches!(mark(&g.store, &name)?, Some((Mark::Away, _)));
        if g.polling.get(&r.key).is_some_and(|n| *n > 0) && c.act != "restore" {
            bail!("something listens on {name} right now: stop that first, then try again");
        }
        let (unread, _, from) = self.unread_of(g, &name)?;
        let msgs = |n: u32| if n == 1 { "message".to_string() } else { "messages".to_string() };
        let from_w = if from.is_empty() { String::new() } else { format!(", from {},", and_list(&from)) };
        let addr = self.addr(&name);
        match c.act.as_str() {
            "rename" => {
                let to = util::slug(c.to.as_deref().unwrap_or_default());
                if to.is_empty() {
                    bail!("a new name needs letters or digits");
                }
                if to == name {
                    bail!("{name} is called that already");
                }
                if away {
                    bail!("{name} is put away: bring it back first, then rename it");
                }
                if to == self.person || to == TERMINAL {
                    bail!("'{to}' stands for you yourself; pick another name");
                }
                if g.live.values().any(|l| l.goes_by(&to)) || g.store.session_by_name(&to)?.is_some() {
                    bail!("'{to}' is taken by another session of yours; pick another name");
                }
                match mark(&g.store, &to)?.map(|(m, _)| m) {
                    Some(Mark::Renamed(n)) if n == name => {}
                    Some(_) => bail!("{}", reserved(&g.store, &to).unwrap_or_else(|| format!("'{to}' is taken"))),
                    None => {}
                }
                if g.store.session_by_key(&format!("cli:{to}"))?.is_some() {
                    bail!("another mailbox of yours listens as '{to}'; pick another name");
                }
                let new = self.addr(&to);
                if !c.sure {
                    let waits = if unread == 0 {
                        "Nothing unread waits in it.".to_string()
                    } else {
                        format!(
                            "Its {unread} unread {}{from_w} {} with it to {new}.",
                            msgs(unread),
                            if unread == 1 { "moves" } else { "move" }
                        )
                    };
                    return Ok(BoxDone {
                        done: false,
                        said: format!(
                            "Renaming {name} to {to}. {waits} What teammates send to {addr} from now on, also what \
                             their computers kept for it while offline, goes to {new}, and they are told it was \
                             renamed. No other session can take the name {name}."
                        ),
                    });
                }
                g.live.remove(&r.key);
                g.store.rename(&self.person, &name, &to, None)?;
                let db = g.store.db();
                db.execute("UPDATE sessions SET key = ?2 WHERE name = ?1", params![to, format!("cli:{to}")])?;
                ensure(&g.store)?;
                db.execute("UPDATE mailbox_marks SET now_name = ?2 WHERE now_name = ?1", params![name, to])?;
                db.execute("DELETE FROM mailbox_marks WHERE name = ?1", [&to])?;
                set_mark(&g.store, &name, &Mark::Renamed(to.clone()), now)?;
                log(&format!("mailbox {addr} renamed to {new}"));
                self.presence_changed();
                let waits = if unread == 0 {
                    String::new()
                } else {
                    format!(": {unread} unread {} there", if unread == 1 { "waits" } else { "wait" })
                };
                Ok(BoxDone { done: true, said: format!("Renamed {name} to {to}{waits}.") })
            }
            "archive" => {
                if away {
                    bail!("{name} is put away already");
                }
                if !c.sure {
                    let waits = if unread == 0 {
                        "Nothing unread waits in it.".to_string()
                    } else {
                        format!(
                            "Its {unread} unread {}{from_w} {} in it.",
                            msgs(unread),
                            if unread == 1 { "stays" } else { "stay" }
                        )
                    };
                    return Ok(BoxDone {
                        done: false,
                        said: format!(
                            "Putting {name} away: it leaves the list of who is around, for you and for teammates. \
                             {waits} What teammates send to {addr} meanwhile is kept there too, and they are told it \
                             is put away. Bring it back to use it again."
                        ),
                    });
                }
                g.live.remove(&r.key);
                set_mark(&g.store, &name, &Mark::Away, now)?;
                log(&format!("mailbox {addr} put away"));
                self.presence_changed();
                Ok(BoxDone { done: true, said: format!("Put {name} away. Its mail is kept.") })
            }
            "restore" => {
                if !away {
                    bail!("{name} is not put away");
                }
                ensure(&g.store)?;
                g.store.db().execute("DELETE FROM mailbox_marks WHERE name = ?1", [&name])?;
                g.store.touch_session(&name, now)?;
                log(&format!("mailbox {addr} brought back"));
                self.presence_changed();
                let waits = if unread == 0 {
                    String::new()
                } else {
                    format!(": {unread} unread {} in it", if unread == 1 { "waits" } else { "wait" })
                };
                Ok(BoxDone { done: true, said: format!("Brought {name} back{waits}.") })
            }
            "retire" => {
                if !c.sure {
                    let waits = if unread == 0 {
                        "Nothing unread waits in it.".to_string()
                    } else {
                        let others: Vec<String> = from.iter().filter(|f| *f != "you").cloned().collect();
                        let told = match others.len() {
                            0 => String::new(),
                            1 => format!(" {} is told so.", others[0]),
                            _ => format!(" {} are told so.", and_list(&others)),
                        };
                        format!(
                            "Its {unread} unread {}{from_w} {} dropped unread.{told}",
                            msgs(unread),
                            if unread == 1 { "is" } else { "are" }
                        )
                    };
                    return Ok(BoxDone {
                        done: false,
                        said: format!(
                            "Retiring {name} gives the name up for good: no session takes it again on this computer. \
                             {waits} What teammates send to {addr} from now on, also what their computers kept for it \
                             while offline, is refused, and they are told it was retired."
                        ),
                    });
                }
                // Unread mail is refused, as a held message is: the computers it came from are told, now or when
                // they connect again (`fate_sync_for` reads `refusals`).
                let ids: Vec<String> = {
                    let mut st =
                        g.store.db().prepare("SELECT id FROM messages WHERE recipient = ?1 AND read_at IS NULL")?;
                    st.query_map([&addr], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?
                };
                let dropped: Vec<crate::proto::Message> =
                    ids.iter().filter_map(|id| g.store.message(id).ok().flatten()).collect();
                g.store.note_refused(&dropped, "command", now)?;
                let from_others: Vec<(String, String)> = dropped
                    .iter()
                    .filter(|m| !m.from.starts_with(&format!("{}/", self.person)))
                    .map(|m| (m.id.clone(), m.from.clone()))
                    .collect();
                self.tell_fate(g.team.as_ref(), &from_others, "rejected");
                g.live.remove(&r.key);
                g.store.forget_session(&r, &self.person)?;
                ensure(&g.store)?;
                g.store.db().execute(
                    "UPDATE mailbox_marks SET state = 'retired', now_name = NULL WHERE now_name = ?1",
                    [&name],
                )?;
                set_mark(&g.store, &name, &Mark::Retired, now)?;
                log(&format!("mailbox {addr} retired ({} unread dropped)", dropped.len()));
                self.presence_changed();
                Ok(BoxDone { done: true, said: format!("Retired {name}.") })
            }
            _ => bail!("rename, archive, restore or retire"),
        }
    }
}
