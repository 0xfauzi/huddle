//! `huddle verify`: the code two people compare to check each other's machine keys, and what this machine records
//! once they did. The records stay on this machine (see `crate::verify`).

use super::Daemon;
use crate::{
    CLI,
    proto::{KeyCheck, VerifyInfo},
    team::TeamState,
    util, verify,
};
use anyhow::{Result, anyhow, bail};
use data_encoding::HEXLOWER;
use iroh::EndpointId;
use std::collections::HashMap;

impl Daemon {
    /// What this machine verified in its current team, by endpoint: the name its person had then, and whether the
    /// team still holds the member entry that was verified (see `verify::Record`).
    pub(super) fn key_checks(&self, team: &TeamState) -> HashMap<EndpointId, verify::Record> {
        let key = verify::team_key(&team.id, &team.founder);
        let rows = self.inner.lock().unwrap().store.key_checks(&key).unwrap_or_default();
        rows.into_iter()
            .map(|(e, (person, entry))| {
                let current = team.members.get(&e.to_string()).is_some_and(|m| m.body.active && m.body.ts == entry);
                (e, verify::Record { person, current })
            })
            .collect()
    }

    /// Whether this machine verified `person`'s machine keys. A feature that hands a person rights can require
    /// `KeyCheck::Verified` here first.
    pub(super) fn key_check(&self, person: &str) -> KeyCheck {
        let Some(team) = self.team_state() else {
            return if person == self.person { KeyCheck::You } else { KeyCheck::Unverified };
        };
        let checks = self.key_checks(&team);
        self.person_keys(&team, &checks, person)
    }

    /// `person`'s status from their active machines, given `checks`.
    pub(super) fn person_keys(
        &self,
        team: &TeamState,
        checks: &HashMap<EndpointId, verify::Record>,
        person: &str,
    ) -> KeyCheck {
        verify::person_status(person, &endpoints(team, person), &self.person, checks)
    }

    pub(super) fn verify_code(&self, person: &str) -> Result<VerifyInfo> {
        let team = self.verifiable(person)?;
        let (digest, mine, theirs) = self.code(&team, person)?;
        Ok(VerifyInfo {
            person: person.to_string(),
            words: verify::words(&digest).iter().map(|w| w.to_string()).collect(),
            digest: HEXLOWER.encode(&digest),
            status: self.key_check(person),
            mine: shown(&team, &mine),
            theirs: shown(&team, &theirs),
        })
    }

    /// Records `person`'s machines as verified, if `digest` is still the code for the machines both people have now.
    pub(super) fn verify_confirm(&self, person: &str, digest: &str) -> Result<String> {
        let team = self.verifiable(person)?;
        let (now, _, theirs) = self.code(&team, person)?;
        if HEXLOWER.encode(&now) != digest {
            bail!("the machines changed since the code was shown: run `{CLI} verify {person}` again");
        }
        let key = verify::team_key(&team.id, &team.founder);
        // Each machine with the member entry it has now: if it leaves the team and comes back, it has another.
        let machines: Vec<(EndpointId, i64)> =
            theirs.iter().map(|e| (*e, team.members.get(&e.to_string()).map_or(0, |m| m.body.ts))).collect();
        self.inner.lock().unwrap().store.put_key_checks(&key, person, &machines, digest, util::now_ms())?;
        let n = theirs.len();
        Ok(format!(
            "Verified {person}'s {n} machine{} on this machine. Your other machines verify on their own; {person} runs \
             `{CLI} verify {}` to verify yours.",
            if n == 1 { "" } else { "s" },
            self.person
        ))
    }

    pub(super) fn verify_forget(&self, person: &str) -> Result<String> {
        let team = self.team_state().ok_or_else(|| anyhow!("not in a team"))?;
        let key = verify::team_key(&team.id, &team.founder);
        let n = self.inner.lock().unwrap().store.forget_key_checks(&key, person)?;
        Ok(if n == 0 {
            format!("This machine had not verified {person}'s keys.")
        } else {
            format!("This machine no longer counts {person}'s keys as verified.")
        })
    }

    /// The team, if `person` is someone this machine can compare a code with.
    fn verifiable(&self, person: &str) -> Result<TeamState> {
        let team = self.team_state().ok_or_else(|| anyhow!("not in a team"))?;
        if person == self.person {
            bail!("these are your own machines: verify a teammate's");
        }
        if !team.members.values().any(|m| m.body.person == person) {
            bail!("nobody called {person} in this team (`{CLI} team` lists who is)");
        }
        if endpoints(&team, person).is_empty() {
            bail!("{person} has no machine in the team now");
        }
        Ok(team)
    }

    /// The digest for this machine's person and `person`, with each side's machines in the order the code takes them.
    fn code(&self, team: &TeamState, person: &str) -> Result<([u8; 32], Vec<EndpointId>, Vec<EndpointId>)> {
        let (mine, theirs) = (endpoints(team, &self.person), endpoints(team, person));
        let d = verify::digest(&team.id, &team.founder, (&self.person, &mine), (person, &theirs))?;
        Ok((d, mine, theirs))
    }
}

/// `person`'s active machines, by key.
fn endpoints(team: &TeamState, person: &str) -> Vec<EndpointId> {
    let mut out: Vec<EndpointId> = team.active().filter(|m| m.person == person).map(|m| m.endpoint).collect();
    out.sort_by_key(|e| *e.as_bytes());
    out
}

/// `xps (1a2b3c4d5e)`: the machine's name, which can change, and the start of its key, which can't.
fn shown(team: &TeamState, endpoints: &[EndpointId]) -> Vec<String> {
    endpoints
        .iter()
        .map(|e| format!("{} ({})", team.member(e).map_or("?", |m| m.machine.as_str()), e.fmt_short()))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{config::Config, store::Store};
    use iroh::SecretKey;

    /// alex's daemon, in a team with bob.
    fn alex_and_bob() -> (Daemon, SecretKey, SecretKey) {
        let (alex, bob) = (SecretKey::generate(), SecretKey::generate());
        let inbox = std::env::temp_dir().join(format!("huddle-inbox-{}", ulid::Ulid::generate()));
        let store = Store::open(std::path::Path::new(":memory:"), inbox).unwrap();
        let mut team = TeamState::found("acme", "alex", "laptop", &alex);
        team.put_member(&alex, bob.public(), "bob", "xps", true);
        store.set("team", &serde_json::to_string(&team).unwrap()).unwrap();
        (Daemon::with(Config::default(), store, alex.clone()).unwrap(), alex, bob)
    }

    #[test]
    fn a_code_is_confirmed_only_for_the_machines_it_was_shown_for() {
        let (d, alex, _) = alex_and_bob();
        assert_eq!(d.key_check("bob"), KeyCheck::Unverified);
        assert_eq!(d.key_check("alex"), KeyCheck::You);
        let shown = d.verify_code("bob").unwrap();
        assert_eq!((shown.words.len(), shown.status, shown.theirs.len()), (12, KeyCheck::Unverified, 1));
        // bob gets another machine between showing the code and confirming it: refused.
        let tablet = SecretKey::generate();
        d.inner.lock().unwrap().team.as_mut().unwrap().put_member(&alex, tablet.public(), "bob", "tablet", true);
        let e = d.verify_confirm("bob", &shown.digest).unwrap_err().to_string();
        assert!(e.contains("changed since the code was shown"), "{e}");
        assert_eq!(d.key_check("bob"), KeyCheck::Unverified);
        // The code for the machines bob has now.
        let again = d.verify_code("bob").unwrap();
        assert_ne!(again.words, shown.words);
        d.verify_confirm("bob", &again.digest).unwrap();
        assert_eq!(d.key_check("bob"), KeyCheck::Verified);
        assert_eq!(d.verify_code("bob").unwrap().status, KeyCheck::Verified);
        // Another machine of bob's later: verified no more, and said to be a change.
        let phone = SecretKey::generate();
        d.inner.lock().unwrap().team.as_mut().unwrap().put_member(&alex, phone.public(), "bob", "phone", true);
        assert_eq!(d.key_check("bob"), KeyCheck::Changed);
        let marks: Vec<_> = d.machines().into_iter().map(|m| (m.machine, m.keys)).collect();
        assert!(marks.contains(&("phone".into(), KeyCheck::Changed)), "{marks:?}");
        assert!(marks.contains(&("xps".into(), KeyCheck::Verified)), "{marks:?}");
        assert!(marks.contains(&("laptop".into(), KeyCheck::You)), "{marks:?}");
        d.verify_forget("bob").unwrap();
        assert_eq!(d.key_check("bob"), KeyCheck::Unverified);
    }

    #[test]
    fn a_machine_that_was_removed_and_came_back_is_not_verified() {
        let (d, alex, bob) = alex_and_bob();
        d.verify_confirm("bob", &d.verify_code("bob").unwrap().digest).unwrap();
        assert_eq!(d.key_check("bob"), KeyCheck::Verified);
        // `huddle remove bob`, then the same key joins again as bob (say from a stolen laptop's copy of ~/.huddle).
        let team = |d: &Daemon| d.inner.lock().unwrap().team.clone().unwrap();
        d.inner.lock().unwrap().team.as_mut().unwrap().put_member(&alex, bob.public(), "bob", "xps", false);
        assert!(!team(&d).is_active(&bob.public()));
        d.inner.lock().unwrap().team.as_mut().unwrap().put_member(&alex, bob.public(), "bob", "xps", true);
        assert!(team(&d).is_active(&bob.public()));
        assert_eq!(d.key_check("bob"), KeyCheck::Changed);
        let marks: Vec<_> = d.machines().into_iter().map(|m| (m.machine, m.keys)).collect();
        assert!(marks.contains(&("xps".into(), KeyCheck::Changed)), "{marks:?}");
        // The same words as before, since the keys are the same; confirming them again counts the entry it has now.
        d.verify_confirm("bob", &d.verify_code("bob").unwrap().digest).unwrap();
        assert_eq!(d.key_check("bob"), KeyCheck::Verified);
    }

    #[test]
    fn only_a_teammate_with_a_machine_can_be_verified() {
        let (d, alex, bob) = alex_and_bob();
        assert!(d.verify_code("alex").unwrap_err().to_string().contains("your own machines"));
        assert!(d.verify_code("zoe").unwrap_err().to_string().contains("nobody called zoe"));
        d.inner.lock().unwrap().team.as_mut().unwrap().put_member(&alex, bob.public(), "bob", "xps", false);
        assert!(d.verify_code("bob").unwrap_err().to_string().contains("no machine in the team now"));
        assert!(d.verify_confirm("bob", &"0".repeat(64)).is_err());
    }

    #[test]
    fn projects_mark_each_persons_keys() {
        let (d, alex, _) = alex_and_bob();
        let d = std::sync::Arc::new(d);
        d.project_create("api", &["acme/api".to_string()]).unwrap();
        let add = crate::project::Change { add: vec!["bob".into()], ..Default::default() };
        d.project_change("api", &add).unwrap();
        let keys = |d: &Daemon| d.projects().unwrap()[0].keys.clone();
        assert_eq!(keys(&d).get("alex"), Some(&KeyCheck::You));
        assert_eq!(keys(&d).get("bob"), Some(&KeyCheck::Unverified));
        d.verify_confirm("bob", &d.verify_code("bob").unwrap().digest).unwrap();
        assert_eq!(keys(&d).get("bob"), Some(&KeyCheck::Verified));
        // A machine bob has since, even one not in the project yet, is a change to bob's keys.
        let phone = SecretKey::generate();
        d.inner.lock().unwrap().team.as_mut().unwrap().put_member(&alex, phone.public(), "bob", "phone", true);
        assert_eq!(keys(&d).get("bob"), Some(&KeyCheck::Changed));
    }
}
