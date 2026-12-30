//! `huddle verify`: the code two people compare to check each other's machine keys, and what this machine records
//! once they did. The records stay on this machine (see `crate::verify`).

use super::{Daemon, confirm::ConfirmText};
use crate::{
    CLI,
    proto::{ConfirmStarted, KeyCheck, VerifyInfo},
    team::TeamState,
    util, verify,
};
use anyhow::{Result, anyhow, bail};
use data_encoding::HEXLOWER;
use iroh::EndpointId;
use std::{collections::HashMap, sync::Arc};

impl Daemon {
    /// What this machine verified in its current team, by endpoint: the name its person had then, and whether the
    /// team still holds the member entry that was verified (see `verify::Record`). Only marks the person confirmed in
    /// a window count: older ones could have been written by any local process (DESIGN.md, "Confirming in person").
    pub(super) fn key_checks(&self, team: &TeamState) -> HashMap<EndpointId, verify::Record> {
        let key = verify::team_key(&team.id, &team.founder);
        let (rows, times, then) = {
            let g = self.inner.lock().unwrap();
            (
                g.store.key_checks(&key).unwrap_or_default(),
                g.store.key_check_times(&key).unwrap_or_default(),
                g.store.key_check_mine(&key).unwrap_or_default(),
            )
        };
        // Words compared before this machine left the team and came back are not current: the other side compared
        // them with the entry this machine had then, and forgot them when it left. Compared with the entry this
        // machine had when the words were compared, never by time: this machine's entry carries the clock of the
        // machine that let it in, the comparison this machine's own.
        let mine = team.members.get(&self.key.public().to_string()).map(|m| m.body.ts);
        let mut out: HashMap<EndpointId, verify::Record> = rows
            .into_iter()
            .filter(|(_, (_, _, confirmed))| *confirmed)
            .map(|(e, (person, entry, _))| {
                let since_mine = mine.is_none_or(|t| match then.get(&e.to_string()).copied().unwrap_or(0) {
                    // a mark from before this was recorded: its time is all there is
                    0 => times.get(&e.to_string()).is_none_or(|at| *at >= t),
                    was => was == t,
                });
                let current =
                    since_mine && team.members.get(&e.to_string()).is_some_and(|m| m.body.active && m.body.ts == entry);
                (e, verify::Record { person, current, invited: false })
            })
            .collect();
        // Machines that came in by an invitation this person made: bound to their member entry as a comparison is,
        // never counted as one (DESIGN.md, "Invitations"). Words compared for a machine stand over it.
        for (e, person, entry) in self.invited_marks(team) {
            let current = team.members.get(&e.to_string()).is_some_and(|m| m.body.active && m.body.ts == entry);
            out.entry(e).or_insert(verify::Record { person, current, invited: true });
        }
        out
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
            legacy: self.legacy(&team, person),
        })
    }

    /// Whether this machine holds marks for `person` from before marks needed a window: they no longer count.
    pub(super) fn legacy(&self, team: &TeamState, person: &str) -> bool {
        let key = verify::team_key(&team.id, &team.founder);
        self.inner.lock().unwrap().store.legacy_key_checks(&key, person).unwrap_or(false)
    }

    /// Puts up a window asking the person at this computer to confirm that the code for `digest` matched. Only their
    /// answer there, with the code the terminal shows, records `person`'s machines as verified.
    pub(super) fn verify_start(self: &Arc<Self>, person: &str, digest: &str, page: bool) -> Result<ConfirmStarted> {
        let team = self.verifiable(person)?;
        let (now, mine, theirs) = self.code(&team, person)?;
        if HEXLOWER.encode(&now) != digest {
            bail!("the machines changed since the code was shown: run `{CLI} verify {person}` again");
        }
        let words: Vec<String> = verify::words(&now).chunks(4).map(|g| g.join(" ")).collect();
        let mut text = ConfirmText {
            action: format!("Mark {person}'s machine keys as verified"),
            command: format!("{CLI} verify {person}"),
            body: format!(
                "Someone at this computer asked to mark {person}'s machine keys as verified on {}.\n\nGo on only if you \
                 are comparing words with {person} right now, by voice or in person.\n\nThe words: {}\n{person}'s \
                 machines: {}\nYour machines: {}",
                self.machine,
                words.join("  "),
                grouped(&shown(&team, &theirs)),
                grouped(&shown(&team, &mine))
            ),
        };
        // Asked for on the page, the window names the code the page shows, not a terminal's.
        if page {
            text.command = super::confirm::ON_THE_PAGE.into();
        }
        let (person, digest) = (person.to_string(), digest.to_string());
        // Checked again once the person answers: the team may have changed while the window was up.
        self.begin_confirm(text, Box::new(move |d| d.verified_in_person(&person, &digest)))
    }

    /// Records `person`'s machines as verified, if `digest` is still the code for the machines both people have now.
    /// Only a confirmation window the person answered with the right code leads here (`confirm::begin_confirm`): no
    /// request reaches it.
    pub(super) fn verified_in_person(&self, person: &str, digest: &str) -> Result<String> {
        let team = self.verifiable(person)?;
        let (now, _, theirs) = self.code(&team, person)?;
        if HEXLOWER.encode(&now) != digest {
            bail!("the machines changed since the code was shown: run `{CLI} verify {person}` again");
        }
        let key = verify::team_key(&team.id, &team.founder);
        // Each machine with the member entry it has now: if it leaves the team and comes back, it has another.
        let machines: Vec<(EndpointId, i64)> =
            theirs.iter().map(|e| (*e, team.members.get(&e.to_string()).map_or(0, |m| m.body.ts))).collect();
        // This machine's own entry now: the comparison holds while it is the same (see `key_checks`).
        let mine = team.members.get(&self.key.public().to_string()).map_or(0, |m| m.body.ts);
        self.inner.lock().unwrap().store.put_key_checks(&key, person, &machines, digest, util::now_ms(), mine)?;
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
pub(super) fn shown(team: &TeamState, endpoints: &[EndpointId]) -> Vec<String> {
    endpoints
        .iter()
        .map(|e| format!("{} ({})", team.member(e).map_or("?", |m| m.machine.as_str()), e.fmt_short()))
        .collect()
}

/// The machines as the page shows them beside the words, `xps (1A2B3 C4D5E)`, so the window and the page read alike.
fn grouped(shown: &[String]) -> String {
    let one = |s: &String| match s.rsplit_once(" (") {
        Some((name, key)) => {
            let key = key.trim_end_matches(')').to_uppercase();
            let parts: Vec<String> =
                key.as_bytes().chunks(5).map(|c| String::from_utf8_lossy(c).into_owned()).collect();
            format!("{name} ({})", parts.join(" "))
        }
        None => s.clone(),
    };
    shown.iter().map(one).collect::<Vec<_>>().join(", ")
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
        let e = d.verified_in_person("bob", &shown.digest).unwrap_err().to_string();
        assert!(e.contains("changed since the code was shown"), "{e}");
        assert_eq!(d.key_check("bob"), KeyCheck::Unverified);
        // The code for the machines bob has now.
        let again = d.verify_code("bob").unwrap();
        assert_ne!(again.words, shown.words);
        d.verified_in_person("bob", &again.digest).unwrap();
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
        d.verified_in_person("bob", &d.verify_code("bob").unwrap().digest).unwrap();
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
        d.verified_in_person("bob", &d.verify_code("bob").unwrap().digest).unwrap();
        assert_eq!(d.key_check("bob"), KeyCheck::Verified);
    }

    #[test]
    fn only_a_teammate_with_a_machine_can_be_verified() {
        let (d, alex, bob) = alex_and_bob();
        assert!(d.verify_code("alex").unwrap_err().to_string().contains("your own machines"));
        assert!(d.verify_code("zoe").unwrap_err().to_string().contains("nobody called zoe"));
        d.inner.lock().unwrap().team.as_mut().unwrap().put_member(&alex, bob.public(), "bob", "xps", false);
        assert!(d.verify_code("bob").unwrap_err().to_string().contains("no machine in the team now"));
        assert!(d.verified_in_person("bob", &"0".repeat(64)).is_err());
    }

    fn digest_of(d: &Daemon, person: &str) -> String {
        d.verify_code(person).unwrap().digest
    }

    /// The person at the screen, typing what `typed` holds when the window shows.
    fn at_the_screen(d: &Daemon) -> Arc<crate::locks::Mutex<String>> {
        let typed = Arc::new(crate::locks::Mutex::new(String::new()));
        let t = typed.clone();
        *d.fake_dialog.lock().unwrap() = Some(Arc::new(move |_: &ConfirmText| {
            super::super::confirm::DialogOutput::Answered { confirm: true, typed: t.lock().unwrap().clone() }
        }));
        typed
    }

    #[tokio::test]
    async fn the_socket_confirm_is_refused() {
        let (d, _, _) = alex_and_bob();
        let d = Arc::new(d);
        let typed = at_the_screen(&d);
        let req = crate::proto::Request::VerifyConfirm { person: "bob".into(), digest: digest_of(&d, "bob") };
        let e = d.handle(0, req).await.unwrap_err().to_string();
        assert!(e.contains("only after the person confirms it in a window"), "{e}");
        assert_eq!(d.key_check("bob"), KeyCheck::Unverified);
        // Nor does waiting on a ticket, or a made-up one.
        let req = crate::proto::Request::ConfirmWait { ticket: "01ARZ3NDEKTSV4RRFFQ69G5FAV".into(), wait_secs: 0 };
        assert!(d.handle(0, req).await.is_err());
        // verify_start on the socket gives a ticket and a code, and records nothing until the window answers.
        let req = crate::proto::Request::VerifyStart { person: "bob".into(), digest: digest_of(&d, "bob") };
        let started: crate::proto::ConfirmStarted = serde_json::from_value(d.handle(0, req).await.unwrap()).unwrap();
        assert_eq!(d.key_check("bob"), KeyCheck::Unverified);
        typed.lock().unwrap().clear();
        let req = crate::proto::Request::ConfirmWait { ticket: started.ticket, wait_secs: 10 };
        let status: crate::proto::ConfirmStatus = serde_json::from_value(d.handle(0, req).await.unwrap()).unwrap();
        assert_eq!(status.state, crate::proto::ConfirmState::Refused);
        assert_eq!(d.key_check("bob"), KeyCheck::Unverified);
    }

    #[tokio::test]
    async fn verify_start_records_only_after_the_window() {
        let (d, _, _) = alex_and_bob();
        let d = Arc::new(d);
        let typed = at_the_screen(&d);
        let started = d.verify_start("bob", &digest_of(&d, "bob"), false).unwrap();
        assert_eq!(d.key_check("bob"), KeyCheck::Unverified);
        // A digest that is not the current code is refused before any window.
        assert!(d.verify_start("bob", &"0".repeat(64), false).unwrap_err().to_string().contains("changed since"));
        *typed.lock().unwrap() = started.code.clone();
        let status = d.confirm_wait(&started.ticket, 10).await.unwrap();
        assert_eq!(status.state, crate::proto::ConfirmState::Confirmed, "{status:?}");
        assert!(status.message.starts_with("Verified bob's 1 machine on this machine."), "{status:?}");
        assert_eq!(d.key_check("bob"), KeyCheck::Verified);
        let team = d.team_state().unwrap();
        let rows = d.inner.lock().unwrap().store.key_checks(&verify::team_key(&team.id, &team.founder)).unwrap();
        assert!(rows.values().all(|(person, _, confirmed)| person == "bob" && *confirmed), "{rows:?}");
        assert!(!d.verify_code("bob").unwrap().legacy);
    }

    #[tokio::test]
    async fn machines_changed_while_the_window_was_up_records_nothing() {
        let (d, alex, _) = alex_and_bob();
        let d = Arc::new(d);
        let typed = at_the_screen(&d);
        let started = d.verify_start("bob", &digest_of(&d, "bob"), false).unwrap();
        *typed.lock().unwrap() = started.code.clone();
        // bob gets another machine while the window is up.
        let tablet = SecretKey::generate();
        d.inner.lock().unwrap().team.as_mut().unwrap().put_member(&alex, tablet.public(), "bob", "tablet", true);
        let status = d.confirm_wait(&started.ticket, 10).await.unwrap();
        assert_eq!(status.state, crate::proto::ConfirmState::Refused, "{status:?}");
        assert!(status.message.contains("changed since the code was shown"), "{status:?}");
        assert_eq!(d.key_check("bob"), KeyCheck::Unverified);
    }

    #[test]
    fn legacy_rows_count_as_unverified() {
        let (d, _, _) = alex_and_bob();
        d.verified_in_person("bob", &digest_of(&d, "bob")).unwrap();
        assert_eq!(d.key_check("bob"), KeyCheck::Verified);
        let team = d.team_state().unwrap();
        let key = verify::team_key(&team.id, &team.founder);
        assert_eq!(d.inner.lock().unwrap().store.unconfirm_key_checks(&key, "bob").unwrap(), 1);
        assert_eq!(d.key_check("bob"), KeyCheck::Unverified);
        let v = d.verify_code("bob").unwrap();
        assert!(v.legacy && v.status == KeyCheck::Unverified, "{v:?}");
        let marks: Vec<_> = d.machines().into_iter().map(|m| (m.machine, m.keys)).collect();
        assert!(marks.contains(&("xps".into(), KeyCheck::Unverified)), "{marks:?}");
        // verify --forget drops them too.
        d.verify_forget("bob").unwrap();
        assert!(!d.verify_code("bob").unwrap().legacy);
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
        d.verified_in_person("bob", &d.verify_code("bob").unwrap().digest).unwrap();
        assert_eq!(keys(&d).get("bob"), Some(&KeyCheck::Verified));
        // A machine bob has since, even one not in the project yet, is a change to bob's keys.
        let phone = SecretKey::generate();
        d.inner.lock().unwrap().team.as_mut().unwrap().put_member(&alex, phone.public(), "bob", "phone", true);
        assert_eq!(keys(&d).get("bob"), Some(&KeyCheck::Changed));
    }
}
