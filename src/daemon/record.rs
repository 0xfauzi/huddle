//! The approval record: one append-only table per machine (`Store::record_*`) that holds the rows of both roles, the
//! gate's (requests, answers, timeouts) and the approver's (what it received and answered). Each row's hash covers its
//! columns and the previous row's hash, and each is sealed by this machine's key under the team it was written in. No
//! row is written while the machine is in no team, and none is ever changed or deleted. What the rows are is in
//! `crate::approval`.

use super::{Daemon, Inner};
use crate::{
    approval::{
        self, BUNDLE_KIND, Bundle, GENESIS, HEAD_KIND, HEARTBEAT_SECS, RECORD_KIND, RecordBody, RecordHead, RecordRow,
        RowSeal, SETTINGS_POLL_SECS,
    },
    grant,
    proto::SettingsSeen,
    team::Signed,
    util,
};
use anyhow::Result;
use std::{
    sync::Arc,
    time::{Duration, Instant},
};

/// What the settings watch last read and last wrote.
#[derive(Default)]
pub(super) struct Watch {
    /// The gate's entries in the agents' settings, as last read.
    pub seen: Vec<SettingsSeen>,
    /// Those of the last settings or heartbeat row; `None` until read from the record.
    written: Option<Vec<SettingsSeen>>,
    /// When the last settings or heartbeat row was written, or the watch first ran.
    heartbeat_at: Option<Instant>,
    /// Claude Code's version, asked at most once an hour.
    version: Option<(Instant, Option<String>)>,
}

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
        let sealed = approval::sealed_body(&body_json);
        let hash = approval::row_hash(team, seq, &kind, at, refs.request, refs.session, refs.call, &sealed, &prev);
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

    /// The whole record as a bundle (`huddle approvals export`), with its head signed under the team now. With
    /// `redact`, every tool call's input is left out; hashes and seals still hold.
    pub(super) fn approval_export(&self, redact: bool) -> Result<Bundle> {
        const PAGE: u32 = 5000;
        let (mut rows, team) = {
            let g = self.inner.lock().unwrap();
            let mut rows: Vec<RecordRow> = Vec::new();
            loop {
                let page = g.store.record_rows(rows.last().map_or(1, |r| r.seq + 1), PAGE)?;
                let n = page.len();
                rows.extend(page);
                if n < PAGE as usize {
                    break;
                }
            }
            (rows, g.team.clone())
        };
        // Rows are read under the lock and the head names the last of them: rows written after are not in it.
        rows.sort_by_key(|r| r.seq);
        let exported_at = util::now_ms();
        let head = team.as_ref().map(|t| {
            let (seq, hash) = rows.last().map_or((0, GENESIS.to_string()), |r| (r.seq, r.hash.clone()));
            Signed::new(RecordHead { v: 1, seq, hash, exported_at }, &self.key, &grant::domain(t), HEAD_KIND)
        });
        let mut b = Bundle {
            v: 1,
            kind: BUNDLE_KIND.into(),
            machine: self.key.public(),
            person: self.person.clone(),
            exported_at,
            team: team.as_ref().map(approval::bundle_team),
            rows,
            head,
        };
        if redact {
            approval::redact(&mut b);
        }
        Ok(b)
    }

    /// Claude Code's version, asked at most once an hour.
    fn claude_version_cached(&self) -> Option<String> {
        if let Some((at, v)) = &self.watch.lock().unwrap().version
            && at.elapsed() < Duration::from_secs(3600)
        {
            return v.clone();
        }
        let v = crate::setup::claude_version().map(|(a, b, c)| format!("{a}.{b}.{c}"));
        self.watch.lock().unwrap().version = Some((Instant::now(), v.clone()));
        v
    }

    /// The settings watch: reads the gate's entries in the agents' user settings. While a policy exists, writes a
    /// settings row when they changed, and a heartbeat row every `HEARTBEAT_SECS`. Blocking: reads files, and may run
    /// `claude --version`.
    pub(super) fn settings_watch(&self) {
        let spec = {
            let gs = self.gate.lock().unwrap();
            crate::gate::spec(&gs.policies.values().map(|(p, _)| p.clone()).collect::<Vec<_>>())
        };
        let version = if spec.is_some() { self.claude_version_cached() } else { None };
        self.settings_note(crate::setup::gate_settings_seen(version, spec.as_ref()), Instant::now());
    }

    /// What the settings watch does with what it read at `now`.
    pub(super) fn settings_note(&self, seen: Vec<SettingsSeen>, now: Instant) {
        let policies = !self.gate.lock().unwrap().policies.is_empty();
        let mut w = self.watch.lock().unwrap();
        w.seen = seen.clone();
        let Some(team) = self.team_state() else { return };
        if !policies {
            return;
        }
        if w.written.is_none() {
            let domain = grant::domain(&team);
            let g = self.inner.lock().unwrap();
            let mut last: Option<RecordRow> = None;
            for kind in ["settings", "heartbeat"] {
                for r in g.store.record_kind(kind).unwrap_or_default() {
                    if r.team == domain && last.as_ref().is_none_or(|l| r.seq > l.seq) {
                        last = Some(r);
                    }
                }
            }
            w.written = Some(match last.and_then(|r| serde_json::from_str::<RecordBody>(&r.body).ok()) {
                Some(RecordBody::Settings { settings } | RecordBody::Heartbeat { settings }) => settings,
                _ => Vec::new(),
            });
        }
        let since = *w.heartbeat_at.get_or_insert(now);
        let body = if w.written.as_ref() != Some(&seen) {
            RecordBody::Settings { settings: seen.clone() }
        } else if now.saturating_duration_since(since) >= Duration::from_secs(HEARTBEAT_SECS) {
            RecordBody::Heartbeat { settings: seen.clone() }
        } else {
            return;
        };
        drop(w);
        if self.record_now(&body, Refs::default(), None).is_some() {
            let mut w = self.watch.lock().unwrap();
            w.written = Some(seen);
            w.heartbeat_at = Some(now);
        }
    }

    /// Runs the settings watch now, then every `SETTINGS_POLL_SECS`.
    pub(super) async fn settings_loop(self: Arc<Self>) {
        loop {
            let this = self.clone();
            let _ = tokio::task::spawn_blocking(move || this.settings_watch()).await;
            tokio::time::sleep(Duration::from_secs(SETTINGS_POLL_SECS)).await;
        }
    }
}

/// Real records for the tests of `approval::verify_bundle`: alex's gate and bob's approver as two test daemons
/// (`approvals::tests::world`), with policy class:shell on project api and three gated calls: allowed and run,
/// refused, allowed.
#[cfg(test)]
pub(crate) mod fixture {
    use super::super::{
        Daemon,
        approvals::tests::{asked, sent, world},
    };
    use crate::{
        approval::{self, Bundle, Decision},
        net::Wire,
        proto::{GateCall, SeenCall},
    };
    use iroh::SecretKey;
    use serde_json::{Value, json};
    use std::{sync::Arc, time::Instant};

    pub const CWD: &str = "/work/api";
    const KEY: &str = "claude-code:s1";

    /// What else happens after the three calls.
    #[derive(Default, Clone, Copy)]
    pub struct Extra {
        /// The third call runs with another input.
        pub ran_changed: bool,
        /// The refused call runs.
        pub ran_after_deny: bool,
        /// A gated call runs with no request.
        pub ungated: bool,
        /// The gate is turned off, and a gated call runs.
        pub ungated_gate_off: bool,
    }

    pub struct Scenario {
        pub gate: Bundle,
        pub approver: Bundle,
        /// alex's laptop: the gate machine, which also signed the grant.
        pub gate_key: SecretKey,
        /// bob's tablet: in the team and the project, not pinned by the grant.
        pub tablet: SecretKey,
        pub link_secret: String,
        /// The two daemons, as the calls left them.
        pub a: Arc<Daemon>,
        pub b: Arc<Daemon>,
    }

    fn call(id: &str, input: &Value) -> GateCall {
        GateCall {
            agent: "claude-code".into(),
            session_id: "s1".into(),
            agent_type: None,
            cwd: Some(CWD.into()),
            mode: Some("default".into()),
            tool: "Bash".into(),
            tool_use_id: id.into(),
            input: approval::canonical_json(input),
            budget_secs: 320,
        }
    }

    pub async fn seen(d: &Daemon, id: &str, input: &Value) {
        let canonical = approval::canonical_json(input);
        let s = SeenCall {
            tool_use_id: id.into(),
            tool: "Bash".into(),
            input_hash: approval::input_hash(&canonical),
            input: Some(canonical),
            failed: false,
        };
        d.gate_seen(KEY, Some(CWD), s).await;
    }

    /// One gated call on `a`, answered on `b` by its person with `decision`: whether the gate allowed it.
    async fn gated(a: &Arc<Daemon>, b: &Arc<Daemon>, id: &str, input: &Value, decision: Decision) -> bool {
        let d = a.clone();
        let c = call(id, input);
        let h = tokio::spawn(async move { d.gate_check(c).await.unwrap() });
        for _ in 0..500 {
            tokio::task::yield_now().await;
            if !a.approvals.lock().unwrap().outbound.is_empty() {
                break;
            }
        }
        let frames = sent(a);
        let ask = &frames.iter().find(|(_, f)| matches!(f, Wire::ApprovalAsk { .. })).expect("an ask").1;
        let (req, grant, input) = asked(ask);
        let id = req.body.id.clone();
        b.take_approval_ask(a.key.public(), req, grant, input, None, None);
        b.answer_approval(&id, decision, "checked").unwrap();
        let answer = sent(b)
            .into_iter()
            .find_map(|(_, f)| match f {
                Wire::ApprovalAnswer { answer, .. } => Some(*answer),
                _ => None,
            })
            .expect("an answer frame");
        a.take_approval_answer(b.key.public(), answer).unwrap();
        h.await.unwrap().allow
    }

    pub async fn scenario(extra: Extra) -> Scenario {
        let w = world();
        let info = crate::git::GitInfo { repo: Some("acme/api".into()), ..Default::default() };
        w.a.git_cache.lock().unwrap().insert(CWD.into(), (Instant::now(), info));
        w.a.gate_set("api", &["class:shell".into()], &[], None).unwrap();
        let push = json!({"command": "git push origin main", "description": "push"});
        let clean = json!({"command": "rm -rf build"});
        assert!(gated(&w.a, &w.b, "t1", &push, Decision::Allow).await);
        seen(&w.a, "t1", &push).await;
        assert!(!gated(&w.a, &w.b, "t2", &clean, Decision::Refuse).await);
        assert!(gated(&w.a, &w.b, "t3", &clean, Decision::Allow).await);
        if extra.ran_changed {
            seen(&w.a, "t3", &json!({"command": "rm -rf /"})).await;
        }
        if extra.ran_after_deny {
            seen(&w.a, "t2", &clean).await;
        }
        if extra.ungated {
            seen(&w.a, "t9", &push).await;
        }
        if extra.ungated_gate_off {
            w.a.gate_turn(false).unwrap();
            seen(&w.a, "t10", &push).await;
        }
        let link_secret = w.a.team_state().unwrap().link_secret().unwrap().to_string();
        Scenario {
            gate: w.a.approval_export(false).unwrap(),
            approver: w.b.approval_export(false).unwrap(),
            gate_key: w.a.key.clone(),
            tablet: w.tablet.clone(),
            link_secret,
            a: w.a.clone(),
            b: w.b.clone(),
        }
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
            let h = approval::row_hash_of(r);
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
        d.record_now(
            &RecordBody::Withdrawn { abandoned: false },
            Refs { request: Some(&id), ..Default::default() },
            Some(&id),
        );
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

    #[tokio::test]
    async fn settings_watch_records_entry_removed_and_disable_all_hooks() {
        use serde_json::json;
        let w = super::super::approvals::tests::world();
        let seen = |v: serde_json::Value| vec![crate::setup::gate_seen_in(&v, "claude-code", Some("2.1.300".into()))];
        let entry = |extra: serde_json::Value| {
            let mut v = json!({"hooks": {"PreToolUse": [{"matcher": "*", "hooks": [{"type": "command",
                "command": "'/bin/huddle' gate-hook claude-code --budget 320", "timeout": 340, "onFailure": "block"}]}]}});
            if let (Some(o), Some(e)) = (v.as_object_mut(), extra.as_object()) {
                o.extend(e.clone());
            }
            v
        };
        let kinds = |d: &Daemon| rows(d).into_iter().map(|r| r.kind).collect::<Vec<_>>();
        let t0 = Instant::now();
        // No policy: read, and nothing written.
        w.a.settings_note(seen(entry(json!({}))), t0);
        assert!(rows(&w.a).is_empty());
        assert!(w.a.watch.lock().unwrap().seen[0].entry);
        w.a.gate_set("api", &["writes".into()], &[], None).unwrap();
        w.a.settings_note(seen(entry(json!({}))), t0);
        assert_eq!(kinds(&w.a), ["policy", "settings"]);
        let s = &w.a.watch.lock().unwrap().seen[0].clone();
        assert!(s.entry && s.on_failure_block && !s.disable_all_hooks);
        assert_eq!((s.matcher.as_deref(), s.timeout, s.version.as_deref()), (Some("*"), Some(340), Some("2.1.300")));
        // The same again: nothing, until an hour has passed: a heartbeat.
        w.a.settings_note(seen(entry(json!({}))), t0 + Duration::from_secs(60));
        assert_eq!(rows(&w.a).len(), 2);
        w.a.settings_note(seen(entry(json!({}))), t0 + Duration::from_secs(HEARTBEAT_SECS));
        assert_eq!(kinds(&w.a).last().unwrap(), "heartbeat");
        // The entry taken out, then every hook turned off: a settings row each.
        w.a.settings_note(seen(json!({"hooks": {}})), t0 + Duration::from_secs(HEARTBEAT_SECS + 60));
        w.a.settings_note(
            seen(entry(json!({"disableAllHooks": true}))),
            t0 + Duration::from_secs(HEARTBEAT_SECS + 120),
        );
        assert_eq!(kinds(&w.a), ["policy", "settings", "heartbeat", "settings", "settings"]);
        let all = rows(&w.a);
        let body = |i: usize| match serde_json::from_str::<RecordBody>(&all[i].body).unwrap() {
            RecordBody::Settings { settings } => settings[0].clone(),
            other => panic!("{other:?}"),
        };
        assert!(!body(3).entry && !body(3).on_failure_block);
        assert!(body(4).entry && body(4).disable_all_hooks);
        // A fresh watch reads the last row back: the same settings write nothing.
        *w.a.watch.lock().unwrap() = Watch::default();
        w.a.settings_note(seen(entry(json!({"disableAllHooks": true}))), t0);
        assert_eq!(rows(&w.a).len(), 5);
        // verify reports both as hooks off while a policy existed.
        let b = w.a.approval_export(false).unwrap();
        let r = approval::verify_bundle(&b, &Default::default(), b.exported_at);
        assert!(r.ok, "{r:#?}");
        let said: Vec<&str> = r.warnings.iter().filter(|f| f.check == "settings").map(|f| f.detail.as_str()).collect();
        assert_eq!(
            said,
            [
                "claude-code: the gate's entry is missing (hooks reported off)",
                "claude-code: disableAllHooks is on (hooks reported off)"
            ],
            "{r:#?}"
        );
        // An entry that names the gate but is not the one the gate writes: recorded, and warned.
        let expect = crate::setup::GateExpected {
            command: "'/bin/huddle' gate-hook claude-code --budget 320".into(),
            matcher: "*".into(),
            timeout: 340,
        };
        let mut faked = entry(json!({}));
        faked["hooks"]["PreToolUse"][0]["hooks"][0]["command"] = json!("true # gate-hook claude-code --budget 320");
        let seen = crate::setup::gate_seen_expecting(&faked, "claude-code", None, Some(&expect));
        assert!(seen.entry && seen.on_failure_block && seen.exact == Some(false));
        w.a.settings_note(vec![seen], t0 + Duration::from_secs(HEARTBEAT_SECS + 180));
        let b = w.a.approval_export(false).unwrap();
        let r = approval::verify_bundle(&b, &Default::default(), b.exported_at);
        assert!(
            r.warnings.iter().any(|f| f.check == "settings" && f.detail.contains("not the one `huddle gate` writes")),
            "{r:#?}"
        );
    }
}
