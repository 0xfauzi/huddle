//! Where teammates' machines were last reached directly: their IP addresses and ports, by machine. A team without a
//! relay has nothing else to find a machine on another network by (no public address lookup: DESIGN.md, "Relays"), and
//! one with a relay still connects directly sooner with them.
//!
//! Addresses come from the team link (the inviting machine's), from connections (the address a teammate's packets came
//! from), and from teammates: each machine's presence carries the addresses it has itself and the ones it knows for the
//! others (`Presence::addrs`). So a machine whose address changed is found again as long as it reaches one teammate
//! whose address did not: that teammate learns the new one from the connection and passes it on. Kept in `addrs.json`
//! in the state folder, so a restart dials where teammates were.

use crate::locks::Mutex;
use iroh::EndpointId;
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashSet},
    net::SocketAddr,
    path::PathBuf,
};

/// Addresses kept per machine, newest first.
pub const PER_MACHINE: usize = 8;
/// Machines taken from one teammate's presence.
const MACHINES: usize = 256;
/// An address seen again is stamped again only this much later: otherwise every presence would rewrite the file.
const RESTAMP_MS: i64 = 3_600_000;
/// Addresses not seen for this long are dropped.
const KEEP_MS: i64 = 30 * 86_400_000;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
struct Seen {
    addr: SocketAddr,
    at: i64,
}

#[derive(Debug)]
pub struct Book {
    file: Option<PathBuf>,
    known: Mutex<BTreeMap<String, Vec<Seen>>>,
}

/// An address worth dialing: one a machine can be at (not 0.0.0.0, a multicast group or port 0).
pub fn usable(a: &SocketAddr) -> bool {
    a.port() != 0 && !a.ip().is_unspecified() && !a.ip().is_multicast()
}

impl Book {
    /// The book in the state folder.
    pub fn open() -> Self {
        Self::at(crate::paths::home().join("addrs.json"))
    }

    pub fn at(file: PathBuf) -> Self {
        let known = std::fs::read(&file).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        Book { file: Some(file), known: Mutex::new(known) }
    }

    #[cfg(test)]
    pub fn in_memory() -> Self {
        Book { file: None, known: Mutex::new(BTreeMap::new()) }
    }

    /// The addresses known for `id`, newest first.
    pub fn get(&self, id: &EndpointId) -> Vec<SocketAddr> {
        let known = self.known.lock().unwrap();
        known.get(&id.to_string()).map(|v| v.iter().map(|s| s.addr).collect()).unwrap_or_default()
    }

    /// Notes that `id` was at `addrs` (`now`, ms). Saved if anything changed.
    pub fn learn(&self, id: &EndpointId, addrs: impl IntoIterator<Item = SocketAddr>, now: i64) {
        let mut known = self.known.lock().unwrap();
        let list = known.entry(id.to_string()).or_default();
        let mut changed = false;
        for addr in addrs.into_iter().filter(usable) {
            match list.iter().position(|s| s.addr == addr) {
                Some(i) if now - list[i].at < RESTAMP_MS => {}
                Some(i) => {
                    list.remove(i);
                    list.insert(0, Seen { addr, at: now });
                    changed = true;
                }
                None => {
                    list.insert(0, Seen { addr, at: now });
                    changed = true;
                }
            }
        }
        let before = list.len();
        list.retain(|s| now - s.at < KEEP_MS);
        list.truncate(PER_MACHINE);
        changed |= list.len() != before;
        if list.is_empty() {
            known.remove(&id.to_string());
        }
        if changed {
            self.save(&known);
        }
    }

    /// Takes what a teammate's machine (`from`) said it knows, for the machines of `members` only, and never for this
    /// one (`me`): where it is itself, and where it reached the others.
    pub fn learn_from(
        &self,
        me: &EndpointId,
        members: &HashSet<EndpointId>,
        said: &BTreeMap<String, Vec<SocketAddr>>,
        now: i64,
    ) {
        for (id, addrs) in said.iter().take(MACHINES) {
            let Ok(id) = id.parse::<EndpointId>() else { continue };
            if id == *me || !members.contains(&id) {
                continue;
            }
            self.learn(&id, addrs.iter().take(PER_MACHINE).copied(), now);
        }
    }

    /// What this machine tells teammates: its own addresses (`mine`) and those it knows for `members`.
    pub fn told(
        &self,
        me: &EndpointId,
        mine: &[SocketAddr],
        members: &HashSet<EndpointId>,
    ) -> BTreeMap<String, Vec<SocketAddr>> {
        let known = self.known.lock().unwrap();
        let mut out: BTreeMap<String, Vec<SocketAddr>> = known
            .iter()
            .filter(|(id, _)| id.parse::<EndpointId>().is_ok_and(|id| members.contains(&id) && id != *me))
            .map(|(id, v)| (id.clone(), v.iter().map(|s| s.addr).collect()))
            .collect();
        let mine: Vec<SocketAddr> = mine.iter().copied().filter(usable).take(PER_MACHINE).collect();
        if !mine.is_empty() {
            out.insert(me.to_string(), mine);
        }
        out
    }

    /// Forgets machines that are not in `members` (removed, or another team's).
    pub fn keep_only(&self, members: &HashSet<EndpointId>) {
        let mut known = self.known.lock().unwrap();
        let before = known.len();
        known.retain(|id, _| id.parse::<EndpointId>().is_ok_and(|id| members.contains(&id)));
        if known.len() != before {
            self.save(&known);
        }
    }

    fn save(&self, known: &BTreeMap<String, Vec<Seen>>) {
        let Some(file) = &self.file else { return };
        if let Ok(text) = serde_json::to_vec(known)
            && let Err(e) = crate::util::write_atomic(file, &text)
        {
            eprintln!("[{}] net: couldn't keep teammates' addresses: {e}", crate::util::now_ms());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use iroh::SecretKey;

    fn id() -> EndpointId {
        SecretKey::generate().public()
    }

    fn a(s: &str) -> SocketAddr {
        s.parse().unwrap()
    }

    #[test]
    fn newest_first_capped_and_unusable_ones_never_kept() {
        let book = Book::in_memory();
        let m = id();
        book.learn(&m, [a("0.0.0.0:1"), a("10.0.0.1:0"), a("224.0.0.251:5353")], 1);
        assert!(book.get(&m).is_empty());
        for i in 0..10u8 {
            book.learn(&m, [SocketAddr::from(([10, 0, 0, i], 4000))], 1 + i as i64 * RESTAMP_MS);
        }
        let got = book.get(&m);
        assert_eq!(got.len(), PER_MACHINE);
        assert_eq!(got[0], a("10.0.0.9:4000"));
        // Seen again much later: first again.
        book.learn(&m, [a("10.0.0.3:4000")], 20 * RESTAMP_MS);
        assert_eq!(book.get(&m)[0], a("10.0.0.3:4000"));
        // Not seen for a month: gone.
        book.learn(&m, [a("10.0.0.3:4000")], 20 * RESTAMP_MS + KEEP_MS);
        assert_eq!(book.get(&m), [a("10.0.0.3:4000")]);
    }

    #[test]
    fn a_teammate_passes_on_where_the_others_are_but_not_for_strangers_or_this_machine() {
        let (me, bob, carol, stranger) = (id(), id(), id(), id());
        let members: HashSet<EndpointId> = [me, bob, carol].into();
        // bob's machine knows carol's new address and its own; it says so.
        let bobs = Book::in_memory();
        bobs.learn(&carol, [a("192.168.7.20:5001")], 10);
        bobs.learn(&stranger, [a("192.168.7.99:5001")], 10);
        bobs.learn(&me, [a("10.1.1.1:5001")], 10);
        let said = bobs.told(&bob, &[a("100.64.0.2:5002"), a("0.0.0.0:5002")], &members);
        assert_eq!(said.get(&bob.to_string()).unwrap(), &[a("100.64.0.2:5002")]);
        assert!(!said.contains_key(&stranger.to_string()));
        // This machine takes bob's and carol's, never one for itself.
        let mine = Book::in_memory();
        let mut lying = said.clone();
        lying.insert(stranger.to_string(), vec![a("192.168.7.99:5001")]);
        mine.learn_from(&me, &members, &lying, 20);
        assert_eq!(mine.get(&carol), [a("192.168.7.20:5001")]);
        assert_eq!(mine.get(&bob), [a("100.64.0.2:5002")]);
        assert!(mine.get(&me).is_empty() && mine.get(&stranger).is_empty());
    }

    #[test]
    fn kept_across_a_restart_and_removed_machines_forgotten() {
        let dir = std::env::temp_dir().join(format!("huddle-addrbook-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("addrs.json");
        let (bob, carol) = (id(), id());
        Book::at(file.clone()).learn(&bob, [a("10.0.0.2:7000")], 5);
        Book::at(file.clone()).learn(&carol, [a("10.0.0.3:7000")], 5);
        let again = Book::at(file.clone());
        assert_eq!(again.get(&bob), [a("10.0.0.2:7000")]);
        again.keep_only(&[carol].into());
        assert!(Book::at(file.clone()).get(&bob).is_empty());
        assert_eq!(Book::at(file).get(&carol), [a("10.0.0.3:7000")]);
        let _ = std::fs::remove_dir_all(dir);
    }
}
