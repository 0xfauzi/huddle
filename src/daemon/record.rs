//! The approval record: one append-only table per machine (`Store::record_*`) that holds the rows of both roles, the
//! gate's (requests, answers, timeouts) and the approver's (what it received and answered). Each row's hash covers its
//! columns and the previous row's hash, and each is sealed by this machine's key under the team it was written in. No
//! row is written while the machine is in no team, and none is ever changed or deleted. What the rows are is in
//! `crate::approval`.

use super::{Daemon, Inner};
use crate::{
    approval::{self, GENESIS, RECORD_KIND, RecordBody, RecordRow, RowSeal},
    grant,
    team::Signed,
    util,
};
use anyhow::Result;

/// The request, session and tool call a row is about, for the columns that find it.
#[derive(Debug, Clone, Copy, Default)]
pub(super) struct Refs<'a> {
    pub request: Option<&'a str>,
    pub session: Option<&'a str>,
    pub call: Option<&'a str>,
}

impl<'a> Refs<'a> {
    /// A row about one request of one tool call.
    pub fn call(request: &'a str, session: &'a str, call: &'a str) -> Self {
        Refs { request: Some(request), session: Some(session), call: Some(call) }
    }
}

impl Daemon {
    /// Appends a row of `body` in `team` (`grant::domain`), sealed by this machine's key. With `used`, marks that
    /// request id used in the same transaction: `None` if it already was, and nothing is written. One writer at a time:
    /// the caller holds `inner`.
    pub(super) fn record(
        &self,
        g: &mut Inner,
        team: &str,
        body: &RecordBody,
        refs: Refs,
        used: Option<&str>,
    ) -> Result<Option<u64>> {
        let body_json = approval::canonical_json(&serde_json::to_value(body)?);
        let kind = body.kind();
        let (seq, prev) = match g.store.record_last()? {
            Some((seq, hash)) => (seq + 1, hash),
            None => (1, GENESIS.to_string()),
        };
        let at = util::now_ms();
        let hash = approval::row_hash(team, seq, &kind, at, refs.request, refs.session, refs.call, &body_json, &prev);
        let sig = Signed::new(RowSeal { v: 1, seq, hash: hash.clone() }, &self.key, team, RECORD_KIND).sig;
        let row = RecordRow {
            seq,
            team: team.to_string(),
            kind,
            at,
            request: refs.request.map(str::to_string),
            session: refs.session.map(str::to_string),
            call: refs.call.map(str::to_string),
            body: body_json,
            prev,
            hash,
            sig,
        };
        Ok(g.store.record_insert(&row, used)?.then_some(seq))
    }

    /// `record` in this machine's team now, taking `inner`; nothing outside a team. Errors are logged.
    pub(super) fn record_now(&self, body: &RecordBody, refs: Refs, used: Option<&str>) -> Option<u64> {
        let mut g = self.inner.lock().unwrap();
        let domain = grant::domain(g.team.as_ref()?);
        match self.record(&mut g, &domain, body, refs, used) {
            Ok(seq) => seq,
            Err(e) => {
                super::log(&format!("approval record: a {} row was not written: {e:#}", body.kind()));
                None
            }
        }
    }

    /// The row a daemon writes when it starts in a team.
    pub(super) fn record_start(&self) {
        self.record_now(&RecordBody::DaemonStart { version: env!("CARGO_PKG_VERSION").into() }, Refs::default(), None);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::Config;
    use iroh::SecretKey;

    fn in_team() -> Daemon {
        let d = super::super::test_daemon(Config { person: Some("alex".into()), ..Default::default() });
        let team = crate::team::TeamState::found("acme", &d.person, &d.machine, &d.key);
        d.inner.lock().unwrap().team = Some(team);
        d
    }

    fn rows(d: &Daemon) -> Vec<RecordRow> {
        d.inner.lock().unwrap().store.record_rows(1, 1000).unwrap()
    }

    #[test]
    fn rows_chain_with_contiguous_seq_prev_and_valid_seal() {
        let d = in_team();
        let domain = grant::domain(&d.team_state().unwrap());
        d.record_start();
        let req = ulid::Ulid::generate().to_string();
        d.record_now(&RecordBody::Timeout {}, Refs::call(&req, "s1", "toolu_1"), None);
        d.record_now(
            &RecordBody::NoApprover { why: "nobody".into() },
            Refs { request: Some(&req), ..Default::default() },
            None,
        );
        let all = rows(&d);
        assert_eq!(all.len(), 3);
        let mut prev = GENESIS.to_string();
        for (i, r) in all.iter().enumerate() {
            assert_eq!(r.seq, i as u64 + 1);
            assert_eq!(r.prev, prev);
            assert_eq!(r.team, domain);
            let h = approval::row_hash(
                &r.team,
                r.seq,
                &r.kind,
                r.at,
                r.request.as_deref(),
                r.session.as_deref(),
                r.call.as_deref(),
                &r.body,
                &r.prev,
            );
            assert_eq!(h, r.hash);
            let seal = Signed {
                body: RowSeal { v: 1, seq: r.seq, hash: r.hash.clone() },
                by: d.key.public(),
                sig: r.sig.clone(),
            };
            assert!(seal.verify(&r.team, RECORD_KIND));
            assert!(!seal.verify(&r.team, approval::ANSWER_KIND));
            // The body is canonical, and reads back.
            assert!(approval::is_canonical(&r.body));
            let back: RecordBody = serde_json::from_str(&r.body).unwrap();
            assert_eq!(back.kind(), r.kind);
            prev = r.hash.clone();
        }
        assert_eq!(all[0].kind, "daemon_start");
        // Found by kind and by tool call.
        let store = &d.inner.lock().unwrap().store;
        assert_eq!(store.record_kind("timeout").unwrap(), vec![all[1].clone()]);
        assert_eq!(store.record_for_call("s1", "toolu_1").unwrap(), vec![all[1].clone()]);
        assert_eq!(store.record_for_request(&req).unwrap().len(), 2);
        assert_eq!(
            (all[1].request.as_deref(), all[1].session.as_deref(), all[1].call.as_deref()),
            (Some(req.as_str()), Some("s1"), Some("toolu_1"))
        );
        // Another machine's key does not seal it.
        let other = Signed {
            body: RowSeal { v: 1, seq: 1, hash: all[0].hash.clone() },
            by: SecretKey::generate().public(),
            sig: all[0].sig.clone(),
        };
        assert!(!other.verify(&all[0].team, RECORD_KIND));
        // Outside a team, nothing is written.
        let out = super::super::test_daemon(Config::default());
        assert_eq!(out.record_now(&RecordBody::Timeout {}, Refs::default(), None), None);
        assert!(rows(&out).is_empty());
    }

    #[test]
    fn record_insert_with_used_refuses_a_second_use_atomically() {
        let d = in_team();
        let id = ulid::Ulid::generate().to_string();
        let refs = Refs { request: Some(&id), ..Default::default() };
        assert_eq!(d.record_now(&RecordBody::Busy {}, refs, Some(&id)), Some(1));
        assert!(d.inner.lock().unwrap().store.approval_used(&id).unwrap());
        // A second use writes no row at all, and the chain goes on from the first.
        assert_eq!(d.record_now(&RecordBody::Busy {}, refs, Some(&id)), None);
        assert_eq!(rows(&d).len(), 1);
        assert_eq!(d.record_now(&RecordBody::Timeout {}, refs, None), Some(2));
        let other = ulid::Ulid::generate().to_string();
        assert!(!d.inner.lock().unwrap().store.approval_used(&other).unwrap());
        assert_eq!(rows(&d)[1].prev, rows(&d)[0].hash);
    }

    #[test]
    fn leaving_the_team_keeps_the_record() {
        let d = in_team();
        d.record_start();
        let id = ulid::Ulid::generate().to_string();
        d.record_now(&RecordBody::Withdrawn {}, Refs { request: Some(&id), ..Default::default() }, Some(&id));
        let before = rows(&d);
        // What leaving and being removed do to the store.
        {
            let mut g = d.inner.lock().unwrap();
            g.team = None;
            g.store.delete_prefix("team").unwrap();
            g.store.delete_prefix("presence:").unwrap();
            d.activity_forget_team(&g);
            d.grants_forget_team(&g);
            g.store.forget_grants(None).unwrap();
            g.store.scrub().unwrap();
        }
        assert_eq!(rows(&d), before);
        assert!(d.inner.lock().unwrap().store.approval_used(&id).unwrap());
        // And out of a team, nothing more is written.
        d.record_start();
        assert_eq!(rows(&d).len(), 2);
    }
}
