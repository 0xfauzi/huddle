//! Passkeys on this computer (DESIGN.md, "Passkeys"): what kind of computer this is, the Huddle page's side of
//! confirming and registering (`/api/passkey/...`), a teammate binding a passkey through a window, and the gate's
//! check of an approval answer from a computer without a screen.
//!
//! One path is connected end to end: allowing a teammate's gated tool call from a computer without a screen, checked
//! by the teammate's gate computer. The others are listed in CONNECT.md.
//!
//! A confirmation starts only from the Huddle page (its token), never from the CLI, the socket or MCP: a program with
//! only Huddle's tools cannot make a record for the relay's operator to have confirmed (DESIGN.md, section 5).

use super::{
    Daemon,
    approver::Inbound,
    confirm::{ConfirmText, ThenAsync},
    grants::Plan,
};
use crate::locks::Mutex;
use crate::{
    approval::{self, ApprovalAnswer, ApprovalRequest, Decision},
    grant::{Grant, Right},
    passkey::{
        self, Assertion, CONFIRM_LABEL, MAX_LIFE_MS, NonceBook, Proof, Stamp, b64,
        team::{self as pt, NO_SCREEN, SCREEN, SEEN},
    },
    project::{Change, ProjectEntry},
    proto::{ConfirmStarted, ConfirmState, PasskeyPage, RelaySet},
    team::Meta,
    team::{Signed, TeamState},
    util,
};
use anyhow::{Result, anyhow, bail};
use iroh::EndpointId;
use serde::Deserialize;
use serde_json::{Value, json};
use std::{collections::HashMap, sync::Arc, time::Duration};

fn log(msg: &str) {
    eprintln!("[{}] passkeys: {msg}", util::now_ms());
}

/// Pending confirmations and registrations started on this computer's page, nonces used here as a checker, and the
/// proofs of answers not yet delivered.
#[derive(Default)]
pub(super) struct State {
    pending: Mutex<HashMap<String, Pending>>,
    used: Mutex<NonceBook>,
    proofs: Mutex<HashMap<String, Proof>>,
    /// Confirmed, and done by the async side in a moment, by ticket (`What::Here`).
    go: Mutex<HashMap<String, ThenAsync>>,
    /// The last answer sent with a proof, for the test seam's replay.
    last: Mutex<Option<(Signed<ApprovalAnswer>, Proof)>>,
}

enum What {
    Approval {
        request: String,
    },
    Register {
        base: Value,
    },
    /// A grant, signed already and given once the passkey confirms it.
    Grant {
        signed: Box<Signed<Grant>>,
        ask: GrantAsk,
    },
    /// Marking a teammate's computers verified here, once the words were compared (counts only here).
    Verify {
        person: String,
        digest: String,
    },
    /// A project entry that lets more in, signed already, published with its proof.
    Project {
        entry: Box<Signed<ProjectEntry>>,
    },
    /// Taking a person (or one computer of theirs) out of the team: the member entries, signed already.
    Remove {
        who: String,
        hits: Vec<(EndpointId, String, String)>,
        entries: Vec<Signed<crate::team::Member>>,
    },
    /// Words for another computer of this person's (`huddle invite --me`), made once confirmed (counts only here).
    InviteMe {
        hours: u64,
    },
    /// What Huddle's window would ask on a computer with a screen (`Daemon::begin_confirm_here`): counts only here. With
    /// a grant, signed already, that goes with the proof.
    Here {
        ticket: String,
        give: Option<(Box<Plan>, Right, Box<Signed<Grant>>)>,
        then: ThenAsync,
    },
    /// The team's metadata moving it to another relay, signed already.
    Relay {
        meta: Box<Signed<Meta>>,
        relays: RelaySet,
    },
}

/// Whose passkey answers in place of the window, and where (`Daemon::passkey_instead`).
pub(super) struct Instead {
    team: TeamState,
    origin: String,
    keys: Vec<String>,
}

struct Pending {
    what: What,
    /// The record (approvals) the page is to have confirmed.
    record: Vec<u8>,
    origin: String,
    expires_at: i64,
}

/// Whether this computer says of itself that no screen here is only the person's (`workspace::no_screen_said`: the
/// setting, or a workspace product it runs in). A failed display check says nothing.
pub(super) fn no_screen_here() -> bool {
    #[cfg(test)]
    if TEST_NO_SCREEN.with(std::cell::Cell::get) {
        return true;
    }
    crate::workspace::no_screen_said().is_some()
}

#[cfg(test)]
thread_local! {
    /// A test's computer without a screen (the tests run each on a thread of its own).
    static TEST_NO_SCREEN: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

/// Debug builds only: `HUDDLE_TEST_PASSKEY_AGENT` lets an end-to-end test play an agent that controls this computer's
/// daemon (it can sign anything as this computer): `/api/passkey/test-answer` and `/api/passkey/test-bind`.
#[cfg(debug_assertions)]
fn agent_seam() -> bool {
    crate::paths::env_var_os("TEST_PASSKEY_AGENT").is_some()
}
#[cfg(not(debug_assertions))]
fn agent_seam() -> bool {
    false
}

/// The origin where this team's passkeys live: its confirm origin, or for a team that has none yet, its relay's when
/// that is at https with a name.
fn origin_for(team: &TeamState) -> Result<String, String> {
    if let Some(o) = pt::confirm_origin(team) {
        return Ok(o);
    }
    #[cfg(debug_assertions)]
    if let Some(o) = crate::paths::env_var_os("TEST_CONFIRM_ORIGIN").and_then(|o| o.into_string().ok()) {
        return Ok(o);
    }
    let relay = team.meta.body.relay.clone().unwrap_or_default();
    let origin = relay.trim_end_matches('/').to_string();
    match passkey::confirm_origin_ok(&origin) {
        Ok(()) if !relay.is_empty() => Ok(origin),
        _ if relay.is_empty() => Err("Passkeys need your team's relay at an https address with a name. Your team has \
                                      no relay. Confirm on your computer with a screen."
            .into()),
        _ => Err(format!(
            "Passkeys need your team's relay at an https address with a name. Yours is {relay}. Here you cannot \
             confirm what your teammates' computers act on. Confirm on your computer with a screen, or run the relay \
             with a certificate (`{} relay serve --tls-cert`).",
            crate::CLI
        )),
    }
}

fn random_hex() -> String {
    let mut b = [0u8; 16];
    getrandom::fill(&mut b).expect("system randomness");
    data_encoding::HEXLOWER.encode(&b)
}

fn plain_opener(o: &str) -> bool {
    o.len() <= 100 && passkey::origin_host(o).is_ok()
}

/// The record of allowing `r` from `approver`, as the approver's computer writes it and the gate computer expects it.
/// Every field is one the gate knows or checks; the page shows only these.
#[allow(clippy::too_many_arguments)]
pub(crate) fn approval_record(
    team: &TeamState,
    r: &ApprovalRequest,
    input: &str,
    grant: &str,
    approver: &EndpointId,
    stamp: &Stamp,
    rp: &str,
) -> Result<Vec<u8>, String> {
    let machine = |e: &EndpointId| team.member(e).map(|m| m.machine.clone()).unwrap_or_default();
    let person = team.member(approver).map(|m| m.person.clone()).unwrap_or_default();
    let domain = crate::grant::domain(team);
    passkey::record_bytes(&json!({
        "v": 1,
        "action": "approval-allow",
        "team": { "id": team.id, "founder": team.founder.to_string(), "name": team.name() },
        "person": person,
        "from": { "endpoint": approver.to_string(), "machine": machine(approver) },
        "checker": { "endpoint": r.origin.to_string(), "machine": machine(&r.origin), "person": r.owner },
        "what": {
            "agent": r.agent, "cwd": r.cwd, "deadline": r.deadline, "grant": grant,
            "input_sha256": passkey::sha256_hex(input.as_bytes()), "label": r.label, "owner": r.owner,
            "repo": r.repo, "request": r.id, "request_hash": approval::request_hash(&domain, r),
            "request_nonce": r.nonce, "rule": r.rule, "tool": r.tool,
        },
        "object": null,
        "nonce": stamp.nonce,
        "made_at": stamp.made_at,
        "expires_at": stamp.expires_at,
        "rp": rp,
    }))
}

/// The record of giving the signed grant `g`, as the giving computer writes it and every computer that takes the grant
/// expects it: the grant's own fields, and the hash of its signature, so that the proof belongs to this grant only.
pub(crate) fn grant_record(team: &TeamState, g: &Signed<Grant>, stamp: &Stamp, rp: &str) -> Result<Vec<u8>, String> {
    let machine = |e: &EndpointId| team.member(e).map(|m| m.machine.clone()).unwrap_or_default();
    let b = &g.body;
    let project = team.projects().into_iter().find(|p| p.id == b.project).map(|p| p.name).unwrap_or_default();
    let to: Vec<Value> =
        b.to.iter().map(|p| json!({ "endpoint": p.endpoint.to_string(), "machine": machine(&p.endpoint) })).collect();
    passkey::record_bytes(&json!({
        "v": 1,
        "action": "grant",
        "team": { "id": team.id, "founder": team.founder.to_string(), "name": team.name() },
        "person": b.grantor,
        "from": { "endpoint": g.by.to_string(), "machine": machine(&g.by) },
        "checker": "team",
        "what": {
            "grant": b.id, "grantee": b.grantee, "right": b.right.as_str(),
            "project": { "id": b.project, "name": project },
            "session": b.session.as_ref().map(|s| json!({ "machine": machine(&s.origin), "session": s.session })),
            "to": to, "issued_at": b.issued_at, "expires_at": b.expires_at,
        },
        "object": passkey::sha256_hex(g.sig.as_bytes()),
        "nonce": stamp.nonce,
        "made_at": stamp.made_at,
        "expires_at": stamp.expires_at,
        "rp": rp,
    }))
}

/// The record of an action that counts only on this computer (`what` says it): checked only here (DESIGN.md 1.1).
fn local_record(
    team: &TeamState,
    me: &EndpointId,
    action: &str,
    what: Value,
    stamp: &Stamp,
    rp: &str,
) -> Result<Vec<u8>, String> {
    let m = team.member(me);
    passkey::record_bytes(&json!({
        "v": 1,
        "action": action,
        "team": { "id": team.id, "founder": team.founder.to_string(), "name": team.name() },
        "person": m.map(|m| m.person.clone()).unwrap_or_default(),
        "from": { "endpoint": me.to_string(), "machine": m.map(|m| m.machine.clone()).unwrap_or_default() },
        "checker": { "endpoint": me.to_string(), "machine": m.map(|m| m.machine.clone()).unwrap_or_default(),
                     "person": m.map(|m| m.person.clone()).unwrap_or_default() },
        "what": what,
        "object": null,
        "nonce": stamp.nonce,
        "made_at": stamp.made_at,
        "expires_at": stamp.expires_at,
        "rp": rp,
    }))
}

/// What the page asks to confirm with a passkey: a request waiting here (an allow), a grant, or a pass.
#[derive(Deserialize, Default)]
struct BeginBody {
    #[serde(default)]
    request: Option<String>,
    #[serde(default)]
    grant: Option<GrantAsk>,
    #[serde(default)]
    project: Option<ProjectAsk>,
    #[serde(default)]
    relay: Option<RelayAsk>,
    #[serde(default)]
    verify: Option<VerifyAsk>,
    #[serde(default)]
    remove: Option<RemoveAsk>,
    #[serde(default)]
    invite_me: Option<InviteMeAsk>,
    opener: String,
}

/// Words for another computer of one's own, as the page asks them (`/api/team/words` with `me`).
#[derive(Deserialize)]
struct InviteMeAsk {
    #[serde(default)]
    hours: Option<u64>,
}

/// Taking someone out of the team, as the page asks it (`/api/people/remove`): a person, or `person/machine`.
#[derive(Deserialize)]
struct RemoveAsk {
    who: String,
}

/// Comparing words with a teammate, as the page asks it (`/api/people/compare`).
#[derive(Deserialize)]
struct VerifyAsk {
    person: String,
    digest: String,
}

/// A project change as the page asks it (`/api/projects/change`).
#[derive(Deserialize)]
struct ProjectAsk {
    project: String,
    #[serde(flatten)]
    change: Change,
}

/// A move of the team's relay as the page asks it (`/api/relay`).
#[derive(Deserialize)]
struct RelayAsk {
    #[serde(default)]
    url: Option<String>,
    #[serde(default)]
    relay: Option<RelaySet>,
}

/// A grant as the page's Give asks it (`/api/rights/give`).
#[derive(Deserialize, Clone)]
struct GrantAsk {
    to: String,
    right: String,
    #[serde(default)]
    project: Option<String>,
    #[serde(default)]
    session: Option<String>,
    minutes: u64,
}

#[derive(Deserialize)]
struct FinishBody {
    nonce: String,
    assertion: Assertion,
}

#[derive(Deserialize)]
struct OpenerBody {
    opener: String,
}

#[derive(Deserialize)]
struct RegisteredBody {
    nonce: String,
    record: String,
    assertion: Assertion,
}

#[derive(Deserialize)]
struct BindBody {
    ask: String,
}

#[derive(Deserialize)]
struct KindBody {
    endpoint: String,
}

#[derive(Deserialize)]
struct RemoveBody {
    credential: String,
}

#[derive(Deserialize)]
struct TestAnswerBody {
    request: String,
    proof: Option<Proof>,
}

/// What the agent signs as the workspace, past every check here (`HUDDLE_TEST_PASSKEY_AGENT`): a grant, a project
/// change, a relay move, with whatever proof it likes. As an agent that builds its own Huddle could.
#[derive(Deserialize)]
struct TestSignBody {
    #[serde(default)]
    grant: Option<GrantAsk>,
    #[serde(default)]
    project: Option<ProjectAsk>,
    #[serde(default)]
    relay: Option<String>,
    /// A person (or `person/machine`) to take out of the team.
    #[serde(default)]
    remove: Option<String>,
    #[serde(default)]
    proof: Option<Proof>,
}

impl Daemon {
    /// Signs what this computer says of itself, when it has not said it yet: `no-screen` from the setting or the
    /// defaults table, and `seen` (an updated build) always. Then gossips the team state.
    pub(super) fn passkey_declare(self: &Arc<Self>) {
        let me = self.key.public();
        {
            let me_in = |t: &TeamState| t.passkeys.kinds.values().any(|e| e.by == me && e.body.kind == SEEN);
            if self.inner.lock().unwrap().team.as_ref().is_none_or(me_in) && !no_screen_here() {
                return;
            }
        }
        let Some(team) = self.team_state() else { return };
        let mut want = vec![SEEN];
        if no_screen_here() {
            want.push(NO_SCREEN);
        }
        let missing: Vec<&str> = want
            .into_iter()
            .filter(|k| !team.passkeys.kinds.values().any(|e| e.by == me && e.body.endpoint == me && e.body.kind == *k))
            .collect();
        if missing.is_empty() {
            return;
        }
        let _ = self.change_projects(|t| {
            for k in &missing {
                pt::declare(t, &self.key, me, k);
            }
            Ok(String::new())
        });
    }

    /// A window on this computer was answered with its code: there is a screen here that the person reads. Never on a
    /// computer that said it has none.
    pub(super) fn passkey_window_answered(self: &Arc<Self>) {
        if no_screen_here() {
            return;
        }
        let me = self.key.public();
        let Some(team) = self.team_state() else { return };
        if pt::declared(&team, &me).is_some_and(|k| k == SCREEN || k == NO_SCREEN) {
            return;
        }
        let _ = self.change_projects(|t| {
            pt::declare(t, &self.key, me, SCREEN);
            Ok(String::new())
        });
    }

    /// Declares this computer's kind soon after it is in a team (looked at every 2 s, so that the change comes with
    /// the join and not a minute later in the middle of other work), and forgets expired confirmations.
    pub(super) async fn passkey_loop(self: Arc<Self>) {
        loop {
            self.passkey_declare();
            let now = util::now_ms();
            self.passkeys.pending.lock().unwrap().retain(|_, p| p.expires_at > now);
            tokio::time::sleep(Duration::from_secs(2)).await;
        }
    }

    /// The proof that goes with an answer this computer sends, kept while the answer waits to be delivered.
    pub(super) fn passkey_proof_for(&self, answer_sig: &str) -> Option<Box<Proof>> {
        self.passkeys.proofs.lock().unwrap().get(answer_sig).cloned().map(Box::new)
    }

    pub(super) fn passkey_keep_proof(&self, answer: &Signed<ApprovalAnswer>, p: &Proof) {
        let mut g = self.passkeys.proofs.lock().unwrap();
        if g.len() > 256 {
            g.clear();
        }
        g.insert(answer.sig.clone(), p.clone());
        *self.passkeys.last.lock().unwrap() = Some((answer.clone(), p.clone()));
    }

    /// As the gate computer: why an answer that allows `r` does not count, if it does not. Once the team has a confirm
    /// origin, an allow signed by a computer that is not screen-trusted counts only with a passkey proof of the
    /// approver over exactly this request, this grant and this gate, checked here.
    pub(super) fn passkey_answer_fault(
        &self,
        team: &TeamState,
        r: &ApprovalRequest,
        input: &str,
        a: &Signed<ApprovalAnswer>,
        proof: Option<&Proof>,
        now: i64,
    ) -> Option<String> {
        if a.body.decision != Decision::Allow {
            return None;
        }
        if !pt::checking(team) || pt::screen_trusted(team, &a.by) {
            return None;
        }
        let machine = team.member(&a.by).map_or_else(|| a.by.fmt_short().to_string(), |m| m.machine.clone());
        let Some(origin) = pt::confirm_origin(team) else {
            return Some(format!(
                "it allows from {}/{machine}, a computer without a screen that only its person reaches, and the team \
                 checks passkeys but no confirm origin counts now (the computer that set it was removed, or two \
                 differ): a teammate with a screen binds a passkey again",
                a.body.approver
            ));
        };
        let Some(p) = proof else {
            return Some(format!(
                "it allows from {}/{machine}, a computer without a screen that only its person reaches, and carries no \
                 passkey confirmation",
                a.body.approver
            ));
        };
        let check = || -> Result<Stamp, String> {
            let bytes = passkey::unb64(&p.record, passkey::MAX_RECORD, "record")?;
            let stamp = Stamp::of(&passkey::parse_record(&bytes)?)?;
            stamp.live(now)?;
            if stamp.expires_at > r.deadline {
                return Err("its record lives past the request's deadline".into());
            }
            let expected = approval_record(team, r, input, &a.body.grant, &a.by, &stamp, &origin)?;
            passkey::check_proof(p, &expected, CONFIRM_LABEL, &origin, &pt::counting(team, &a.body.approver))?;
            Ok(stamp)
        };
        match check() {
            Err(why) => Some(format!("its passkey confirmation does not hold: {why}")),
            Ok(stamp) => {
                if !self.passkeys.used.lock().unwrap().take(&stamp.nonce, stamp.expires_at, now) {
                    return Some("its passkey confirmation was used already".into());
                }
                log(&format!("approval {}: allow confirmed by {}'s passkey", r.id, a.body.approver));
                None
            }
        }
    }

    /// As a computer that takes a grant (the grantee's, or another of the grantor's): why `g` does not count, if it
    /// does not. Once the team checks, a grant signed by a computer that is not screen-trusted counts only with its
    /// grantor's passkey confirmation of exactly this grant.
    pub(super) fn passkey_grant_fault(
        &self,
        team: &TeamState,
        g: &Signed<Grant>,
        proof: Option<&Proof>,
    ) -> Option<String> {
        if !pt::checking(team) || pt::screen_trusted(team, &g.by) {
            return None;
        }
        let machine = team.member(&g.by).map_or_else(|| g.by.fmt_short().to_string(), |m| m.machine.clone());
        let from = format!("{}/{machine}, a computer without a screen that only its person reaches", g.body.grantor);
        let Some(origin) = pt::confirm_origin(team) else {
            return Some(format!(
                "it was given from {from}, and the team checks passkeys but no confirm origin counts now"
            ));
        };
        let Some(p) = proof else {
            return Some(format!("it was given from {from}, and carries no passkey confirmation"));
        };
        let check = || -> Result<(), String> {
            let bytes = passkey::unb64(&p.record, passkey::MAX_RECORD, "record")?;
            let stamp = Stamp::of(&passkey::parse_record(&bytes)?)?;
            let expected = grant_record(team, g, &stamp, &origin)?;
            passkey::check_proof(p, &expected, CONFIRM_LABEL, &origin, &pt::counting(team, &g.body.grantor))
        };
        match check() {
            Err(why) => Some(format!("its passkey confirmation does not hold: {why}")),
            Ok(()) => {
                log(&format!("grant {}: confirmed by {}'s passkey", g.body.id, g.body.grantor));
                None
            }
        }
    }

    /// What the record keeps of an allow's passkey confirmation, once `passkey_answer_fault` took it: the proof and the
    /// passkey it was checked against. Nothing when no proof was needed.
    pub(super) fn passkey_seen(
        &self,
        team: &TeamState,
        a: &Signed<ApprovalAnswer>,
        proof: Option<&Proof>,
    ) -> Option<Box<approval::PasskeySeen>> {
        let p = proof?;
        if a.body.decision != Decision::Allow || !pt::checking(team) || pt::screen_trusted(team, &a.by) {
            return None;
        }
        let origin = pt::confirm_origin(team)?;
        let k = pt::counting(team, &a.body.approver).into_iter().find(|k| k.credential == p.assertion.id)?;
        Some(Box::new(approval::PasskeySeen {
            proof: p.clone(),
            key: b64(&k.key),
            alg: k.alg,
            user_id: k.user_id,
            origin,
        }))
    }

    /// The entry a project change would add, and the entry it replaces, when it lets more in and this computer's
    /// signature alone would not count (a computer without a screen, once the team checks): it needs a passkey.
    pub(super) fn passkey_project_entry(
        &self,
        team: &TeamState,
        which: &str,
        change: &Change,
    ) -> Result<Option<(Signed<ProjectEntry>, Option<ProjectEntry>)>> {
        let me = self.key.public();
        if !pt::checking(team) || pt::screen_trusted(team, &me) {
            return Ok(None);
        }
        let mut t = team.clone();
        t.project_change(&self.key, which, change)?;
        let Some(e) = t.projects.iter().find(|(k, _)| !team.projects.contains_key(*k)).map(|(_, e)| e.clone()) else {
            return Ok(None);
        };
        let prev = e.body.prev.as_ref().and_then(|p| team.projects.get(p)).map(|p| p.body.clone());
        Ok(passkey::records::project_raises(prev.as_ref(), &e.body).then_some((e, prev)))
    }

    fn test_sign(self: &Arc<Self>, b: TestSignBody) -> Result<Value> {
        if let Some(ask) = b.grant {
            let right = Right::parse(&ask.right)?;
            let plan =
                self.validate_issue(&ask.to, right, ask.session.as_deref(), ask.project.as_deref(), ask.minutes)?;
            let signed = self.sign_grant(&plan, right)?;
            self.give_signed(&signed, b.proof)?;
            return Ok(json!({ "said": format!("sent grant {}", signed.body.id) }));
        }
        if let Some(ask) = b.project {
            let said = self.change_projects(|t| {
                let p = t.project_change(&self.key, &ask.project, &ask.change)?;
                if let Some(proof) = b.proof {
                    let head = t.projects.values().filter(|e| e.by == self.key.public()).max_by_key(|e| e.body.ts);
                    if let Some(sig) = head.map(|e| e.sig.clone()) {
                        pt::attach(t, &self.key, &sig, proof);
                    }
                }
                Ok(format!("signed {}", p.name))
            })?;
            return Ok(json!({ "said": said }));
        }
        if let Some(url) = b.relay {
            // Sent to the others without taking it here, as an agent's own build could.
            let mut state = self.team_state().ok_or_else(|| anyhow!("not in a team"))?;
            state.set_relay(&self.key, Some(url));
            if let Some(proof) = b.proof {
                let sig = state.meta.sig.clone();
                pt::attach(&mut state, &self.key, &sig, proof);
            }
            if let Some(net) = self.net() {
                net.broadcast(&crate::net::Wire::State { state: Box::new(state) });
            }
            return Ok(json!({ "said": "relay signed and sent" }));
        }
        if let Some(who) = b.remove {
            // Signed and sent to the others, as an agent's own build could; a proof given is attached as it is.
            let mut state = self.team_state().ok_or_else(|| anyhow!("not in a team"))?;
            let hits = super::teamops::team_hits(&state, &self.key.public(), &who)?;
            for (id, person, machine) in &hits {
                state.put_member(&self.key, *id, person, machine, false);
                if let Some(proof) = &b.proof {
                    let sig = state.members[&id.to_string()].sig.clone();
                    pt::attach(&mut state, &self.key, &sig, proof.clone());
                }
            }
            if let Some(net) = self.net() {
                net.broadcast(&crate::net::Wire::State { state: Box::new(state) });
            }
            return Ok(json!({ "said": format!("removal of {who} signed and sent") }));
        }
        bail!("nothing to sign")
    }

    /// What `huddle doctor` says of passkeys here.
    pub(super) fn passkey_doctor(&self) -> Option<crate::proto::PasskeyDoctor> {
        let team = self.team_state()?;
        let me = self.key.public();
        let origin = origin_for(&team);
        Some(crate::proto::PasskeyDoctor {
            no_screen: pt::declared(&team, &me) == Some(NO_SCREEN),
            checks: pt::checking(&team),
            origin: pt::confirm_origin(&team),
            why_not: origin.err().map(|e| e.to_string()),
            mine: pt::counting(&team, &self.person).len(),
            not_checking: team
                .active()
                .filter(|m| pt::declared(&team, &m.endpoint).is_none())
                .map(|m| format!("{}/{}", m.person, m.machine))
                .collect(),
            unconfirmed: team.project_unconfirmed(&me),
            screen: pt::screen_trusted(&team, &me),
            removals_unconfirmed: team
                .members
                .values()
                .filter(|e| e.by == me && !e.body.active)
                .filter_map(|e| {
                    team.removal_unconfirmed(e).map(|why| (format!("{}/{}", e.body.person, e.body.machine), why))
                })
                .collect(),
            relay_unconfirmed: (team.meta.by == me).then(|| team.relay_unconfirmed_own()).flatten(),
        })
    }

    /// What the page's passkey part shows.
    fn passkey_state(&self) -> Value {
        let Some(team) = self.team_state() else { return json!({ "in_team": false }) };
        let me = self.key.public();
        let origin = origin_for(&team);
        let mine = pt::counting(&team, &self.person);
        let screen = pt::screen_trusted(&team, &me);
        let now = util::now_ms();
        let domain = crate::grant::domain(&team);
        let waiting: Vec<Value> = {
            let inbound: Vec<Inbound> = self.approvals.lock().unwrap().inbound.values().cloned().collect();
            let ap_not_taken = self.approvals.lock().unwrap().not_taken.clone();
            inbound
                .iter()
                .filter(|i| now < i.request.body.deadline)
                .map(|i: &Inbound| {
                    let r = &i.request.body;
                    // Why this person can no longer allow it here (a right taken back while the call waited), if so.
                    let cannot = self.grantee_holds(&team, &domain, &i.grant, r, now).err();
                    let owner_machine = team.member(&r.origin).map(|m| m.machine.clone()).unwrap_or_default();
                    json!({
                        "id": r.id, "owner": r.owner, "machine": owner_machine, "tool": r.tool, "label": r.label,
                        "deadline": r.deadline, "not_taken": ap_not_taken.get(&r.id), "cannot": cannot,
                    })
                })
                .collect()
        };
        // Bind requests of teammates this computer could bind: only on a computer with a screen.
        let asks: Vec<Value> = if screen {
            team.passkeys
                .asks
                .iter()
                .filter_map(|(sig, a)| {
                    let f = pt::check_ask(&team, a).ok()?;
                    if now - f.made_at > pt::ASK_LIFE_MS
                        || pt::counting(&team, &f.person).iter().any(|b| b.credential == f.credential)
                        || taken_away(&team, &f.person, &f.credential)
                    {
                        return None;
                    }
                    let machine = team.member(&a.by).map(|m| m.machine.clone()).unwrap_or_default();
                    Some(json!({ "ask": sig, "person": f.person, "machine": machine, "words": passkey::words(&f.key) }))
                })
                .collect()
        } else {
            Vec::new()
        };
        // This computer's own passkeys that wait for a teammate to bind them, and until when.
        let asked: Vec<i64> = team
            .passkeys
            .asks
            .values()
            .filter(|a| a.by == me)
            .filter_map(|a| pt::check_ask(&team, a).ok())
            .filter(|f| now - f.made_at <= pt::ASK_LIFE_MS && !mine.iter().any(|b| b.credential == f.credential))
            // nor one bound and then taken away: it waits for nobody
            .filter(|f| !taken_away(&team, &f.person, &f.credential))
            .map(|f| f.made_at + pt::ASK_LIFE_MS)
            .collect();
        // Teammates' computers that say they have a screen and wait for a teammate to confirm it: only on a computer
        // with a screen, never this person's own.
        let kinds: Vec<Value> = if screen {
            let trusted = pt::trusted_set(&team);
            team.active()
                .filter(|m| {
                    m.person != self.person
                        && !trusted.contains(&m.endpoint)
                        && pt::declared(&team, &m.endpoint) == Some(SCREEN)
                })
                .map(|m| json!({ "endpoint": m.endpoint.to_string(), "person": m.person, "machine": m.machine }))
                .collect()
        } else {
            Vec::new()
        };
        let older: Vec<String> = team
            .active()
            .filter(|m| pt::declared(&team, &m.endpoint).is_none())
            .map(|m| format!("{}/{}", m.person, m.machine))
            .collect();
        // Passkeys taken away in the last 7 days, of everyone: by which computer and when, so that a removal made
        // by an agent on a person's workspace is seen by the person and by their teammates.
        let removed = {
            let mut by_person = serde_json::Map::new();
            let week = now - 7 * 24 * 3_600_000;
            // Only removals that count: by a computer of the person's, or by one that bound one of their passkeys.
            let counts = |r: &crate::team::Signed<pt::Remove>| {
                team.member(&r.by).is_some_and(|m| m.person == r.body.person)
                    || team.passkeys.bindings.values().any(|b| b.by == r.by)
            };
            for r in team.passkeys.removes.values().filter(|r| r.body.ts >= week && counts(r)) {
                let by = team.member(&r.by).map(|m| (m.person.clone(), m.machine.clone()));
                if let Value::Array(a) =
                    by_person.entry(r.body.person.clone()).or_insert_with(|| Value::Array(Vec::new()))
                {
                    a.push(json!({ "by": by, "at": r.body.ts }));
                }
            }
            by_person
        };
        json!({
            "in_team": true,
            "screen": screen,
            "declared": pt::declared(&team, &me),
            // Teammates' computers that could bind a passkey of this person's: screen-trusted, of another person.
            "binders": pt::trusted_set(&team).iter().filter(|e| team.member(e).is_some_and(|m| m.person != self.person)).count(),
            "no_screen": pt::declared(&team, &me) == Some(NO_SCREEN),
            "checking": pt::confirm_origin(&team),
            "checks": pt::checking(&team),
            "origin": origin.as_ref().ok(),
            "why_not": origin.err(),
            "passkeys": mine.len(),
            "mine": mine.iter().map(|b| b.credential.clone()).collect::<Vec<_>>(),
            "keys": pt::counting_shown(&team, &self.person).into_iter().map(|(b, by, from, at)| {
                let name = |e: &EndpointId| team.member(e).map(|m| (m.person.clone(), m.machine.clone()));
                json!({ "credential": b.credential, "by": name(&by), "from": name(&from), "at": at })
            }).collect::<Vec<_>>(),
            "unconfirmed": team.project_unconfirmed(&me).into_iter()
                .map(|(project, why)| json!({ "project": project, "why": why })).collect::<Vec<_>>(),
            // Every teammate's counting passkeys, for the Team page: whom a binding lets confirm, and who bound it.
            "people": team.active().map(|m| m.person.clone()).collect::<std::collections::BTreeSet<_>>().into_iter()
                .filter(|p| *p != self.person)
                .filter_map(|p| {
                    let ks = pt::counting_shown(&team, &p);
                    let name = |e: &EndpointId| team.member(e).map(|m| (m.person.clone(), m.machine.clone()));
                    (!ks.is_empty()).then(|| (p, Value::Array(ks.iter().map(|(_, by, from, at)|
                        json!({ "by": name(by), "from": name(from), "at": at })).collect())))
                })
                .collect::<serde_json::Map<String, Value>>(),
            // Passkeys taken away in the last 7 days, of everyone: by which computer and when, so that a removal made
            // by an agent on a person's workspace is seen by the person and by their teammates.
            "removed": removed,
            "waiting": waiting,
            "asks": asks,
            "asked": asked,
            "kinds": kinds,
            "not_checking": older,
        })
    }

    /// `POST /api/passkey/begin`: the record of what the person chose on this computer's page (allowing a request
    /// waiting for their answer, a grant, a pass), for the confirm page. For an allow, the request's input too, which
    /// the page hands the confirm page by message. Only on a computer without a screen: elsewhere Huddle's window asks.
    fn passkey_begin(&self, b: BeginBody) -> Result<Value> {
        let team = self.team_state().ok_or_else(|| anyhow!("This computer is in no team."))?;
        if !no_screen_here() {
            bail!("This computer has a screen: Huddle asks in its own window here, not with a passkey.");
        }
        let origin = origin_for(&team).map_err(|e| anyhow!(e))?;
        if !plain_opener(&b.opener) {
            bail!("This page's address is not one a confirmation can go back to.");
        }
        let keys = pt::counting(&team, &self.person);
        if keys.is_empty() {
            bail!("No passkey of yours counts in this team yet: add one first, on the Team page beside your name.");
        }
        let now = util::now_ms();
        let me = self.key.public();
        let stamp =
            |deadline: i64| Stamp { nonce: random_hex(), made_at: now, expires_at: (now + MAX_LIFE_MS).min(deadline) };
        let (what, record, stamp, input, shown) = if let Some(request) = b.request {
            let entry = self.approvals.lock().unwrap().inbound.get(&request).cloned();
            let entry = entry.ok_or_else(|| {
                anyhow!(
                    "This call no longer waits for your answer: it was answered, refused or ended. Nothing was allowed."
                )
            })?;
            let r = &entry.request.body;
            if r.deadline - now < 30_000 {
                bail!("Too little time is left to answer this request.");
            }
            let domain = crate::grant::domain(&team);
            self.grantee_holds(&team, &domain, &entry.grant, r, now)
                .map_err(|w| anyhow!("Nothing was answered: {w}."))?;
            let st = stamp(r.deadline);
            let record =
                approval_record(&team, r, &entry.input, &entry.grant, &me, &st, &origin).map_err(|e| anyhow!(e))?;
            (What::Approval { request: r.id.clone() }, record, st, Some(entry.input.clone()), None)
        } else if let Some(ask) = b.grant {
            let right = Right::parse(&ask.right)?;
            let plan =
                self.validate_issue(&ask.to, right, ask.session.as_deref(), ask.project.as_deref(), ask.minutes)?;
            let text = self.issue_text(&plan, right);
            let signed = self.sign_grant(&plan, right)?;
            let st = stamp(i64::MAX);
            let record = grant_record(&team, &signed, &st, &origin).map_err(|e| anyhow!(e))?;
            (What::Grant { signed: Box::new(signed), ask }, record, st, None, Some(text))
        } else if let Some(ask) = b.project {
            let (entry, prev) = self
                .passkey_project_entry(&team, &ask.project, &ask.change)?
                .ok_or_else(|| anyhow!("This change lets nobody more in: it needs no passkey. Make it as it is."))?;
            let st = stamp(i64::MAX);
            let record =
                passkey::records::project(&team, &entry, prev.as_ref(), &st, &origin).map_err(|e| anyhow!(e))?;
            (What::Project { entry: Box::new(entry) }, record, st, None, None)
        } else if let Some(ask) = b.verify {
            let info = self.verify_code(&ask.person)?;
            if info.digest != ask.digest {
                bail!("{}'s computers changed since the words were shown: compare the new words.", ask.person);
            }
            let st = stamp(i64::MAX);
            let what = json!({ "person": ask.person, "words": info.words.join(" "), "theirs": info.theirs, "mine": info.mine });
            let record = local_record(&team, &me, "verify", what, &st, &origin).map_err(|e| anyhow!(e))?;
            (What::Verify { person: ask.person, digest: ask.digest }, record, st, None, None)
        } else if let Some(ask) = b.remove {
            let hits = super::teamops::team_hits(&team, &me, &ask.who)?;
            // Signed now, on a copy: the record names these very entries, and they are published only once confirmed.
            let mut t = team.clone();
            for (id, person, machine) in &hits {
                t.put_member(&self.key, *id, person, machine, false);
            }
            let entries: Vec<Signed<crate::team::Member>> =
                hits.iter().filter_map(|h| t.members.get(&h.0.to_string()).cloned()).collect();
            let st = stamp(i64::MAX);
            let record = passkey::records::remove(&team, &me, &entries, &st, &origin).map_err(|e| anyhow!(e))?;
            (What::Remove { who: ask.who, hits, entries }, record, st, None, None)
        } else if let Some(ask) = b.invite_me {
            let hours = ask.hours.unwrap_or(24).clamp(1, 24 * 30);
            let st = stamp(i64::MAX);
            let what = json!({ "person": self.person, "hours": hours });
            let record = local_record(&team, &me, "invite-me", what, &st, &origin).map_err(|e| anyhow!(e))?;
            (What::InviteMe { hours }, record, st, None, None)
        } else if let Some(ask) = b.relay {
            let relays = super::teamops::asked_relay(ask.url, ask.relay, crate::render::NO_PUBLIC_RELAY)?;
            let url = relays.choice.url().map(String::from);
            let mut t = team.clone();
            t.set_relay(&self.key, url);
            let meta = t.meta.clone();
            let st = stamp(i64::MAX);
            let record = passkey::records::relay(&team, &meta, &st, &origin).map_err(|e| anyhow!(e))?;
            (What::Relay { meta: Box::new(meta), relays }, record, st, None, None)
        } else {
            bail!("Nothing to confirm was named.");
        };
        let creds: Vec<String> = keys.iter().map(|k| k.credential.clone()).collect();
        let url =
            format!("{origin}{}#r={}&c={}&o={}", passkey::pages::CONFIRM_PATH, b64(&record), creds.join(","), b.opener);
        self.passkeys.pending.lock().unwrap().insert(
            stamp.nonce.clone(),
            Pending { what, record, origin: origin.clone(), expires_at: stamp.expires_at },
        );
        let shown = shown.map(|t| json!({ "action": t.action, "body": t.body }));
        Ok(json!({ "url": url, "nonce": stamp.nonce, "origin": origin, "input": input, "shown": shown,
                   "until": stamp.expires_at }))
    }

    /// This person's passkey answers in place of Huddle's window: the request came from the page, this computer says it
    /// has no screen and can open no window, and a passkey of theirs counts at the team's relay.
    pub(super) fn passkey_instead(&self) -> Option<Instead> {
        if !Self::from_page() {
            return None;
        }
        self.passkey_stands_in()
    }

    /// `passkey_instead`, wherever it is asked from: whether the page may offer what a window would confirm.
    pub(super) fn passkey_stands_in(&self) -> Option<Instead> {
        if !no_screen_here() || self.window_ready() {
            return None;
        }
        let team = self.team_state()?;
        let origin = origin_for(&team).ok()?;
        let keys: Vec<String> = pt::counting(&team, &self.person).iter().map(|k| k.credential.clone()).collect();
        (!keys.is_empty()).then_some(Instead { team, origin, keys })
    }

    /// Whether `plan` still says who would get the right, and over what: the team may have changed meanwhile.
    fn still_gives(&self, plan: &Plan, right: Right) -> Result<()> {
        let session = plan.session.as_ref().map(|s| s.0.session.clone());
        let again = self
            .validate_issue(&plan.grantee, right, session.as_deref(), Some(&plan.project.id), plan.minutes)
            .map_err(|e| anyhow!("Nothing was given: {e:#}"))?;
        if again.to != plan.to || again.project.id != plan.project.id {
            bail!("Nothing was given: the team changed while you confirmed. Start again.");
        }
        Ok(())
    }

    /// The confirm page for what `text` asks, in place of Huddle's window. `then` runs once the passkey confirmed it;
    /// a right in `give` is signed now, so that the record names that very grant.
    pub(super) fn passkey_here(
        self: &Arc<Self>,
        who: &Instead,
        text: &ConfirmText,
        give: Option<(Box<Plan>, Right)>,
        then: ThenAsync,
    ) -> Result<ConfirmStarted> {
        let now = util::now_ms();
        let st = Stamp { nonce: random_hex(), made_at: now, expires_at: now + MAX_LIFE_MS };
        let me = self.key.public();
        let (give, record) = match give {
            Some((plan, right)) => {
                let signed = self.sign_grant(&plan, right)?;
                let record = grant_record(&who.team, &signed, &st, &who.origin).map_err(|e| anyhow!(e))?;
                (Some((plan, right, Box::new(signed))), record)
            }
            None => {
                // A record holds no control character: the window's lines go as a list, any other shown as its code.
                let shown = |s: &str| -> String {
                    s.chars()
                        .map(|c| if c.is_control() { format!("<U+{:04X}>", c as u32) } else { c.to_string() })
                        .collect()
                };
                let says: Vec<String> = text
                    .body
                    .lines()
                    .filter(|l| !l.trim().is_empty())
                    .map(|l| {
                        // No code is shown for a passkey: the page is the one that asked.
                        shown(l)
                            .replace("page or terminal that shows this code", "Huddle page you asked from")
                            .replace("Huddle page that shows this code", "Huddle page you asked from")
                            .replace("page that shows this code", "Huddle page you asked from")
                    })
                    .collect();
                let what = json!({ "title": shown(&text.action), "says": says });
                let record = local_record(&who.team, &me, "here", what, &st, &who.origin).map_err(|e| anyhow!(e))?;
                (None, record)
            }
        };
        let ticket = ulid::Ulid::generate().to_string();
        let url = format!("{}{}#r={}&c={}", who.origin, passkey::pages::CONFIRM_PATH, b64(&record), who.keys.join(","));
        self.confirm_elsewhere(&ticket, None);
        self.passkeys.pending.lock().unwrap().insert(
            st.nonce.clone(),
            Pending {
                what: What::Here { ticket: ticket.clone(), give, then },
                record,
                origin: who.origin.clone(),
                expires_at: st.expires_at,
            },
        );
        // Not answered in its time: whoever waits on the ticket hears that nothing was done.
        let (d, nonce, t) = (self.clone(), st.nonce.clone(), ticket.clone());
        tokio::spawn(async move {
            tokio::time::sleep(Duration::from_millis(MAX_LIFE_MS as u64)).await;
            if d.passkeys.pending.lock().unwrap().remove(&nonce).is_some() {
                let why = "Nothing was done: the confirm page was not answered in time.";
                d.confirm_elsewhere(&t, Some((ConfirmState::Refused, why.into())));
            }
        });
        Ok(ConfirmStarted {
            ticket,
            code: String::new(),
            secs: (MAX_LIFE_MS / 1000) as u64,
            note: None,
            passkey: Some(PasskeyPage { url, nonce: st.nonce, origin: who.origin.clone() }),
        })
    }

    /// `POST /api/passkey/finish`: the confirm page's answer. Checked here against the record this computer made; then
    /// the action is done, with the proof beside what goes to the computers that check it again.
    fn passkey_finish(self: &Arc<Self>, b: FinishBody) -> Result<Value> {
        let p = self.passkeys.pending.lock().unwrap().remove(&b.nonce);
        let p = p.ok_or_else(|| anyhow!("This confirmation does not wait here: it was used, or it expired."))?;
        if matches!(p.what, What::Register { .. }) {
            bail!("This answer is not a confirmation.");
        }
        let team = self.team_state().ok_or_else(|| anyhow!("This computer is in no team."))?;
        let proof = Proof { record: b64(&p.record), assertion: b.assertion };
        passkey::check_proof(&proof, &p.record, CONFIRM_LABEL, &p.origin, &pt::counting(&team, &self.person))
            .map_err(|why| anyhow!("Nothing was done: the passkey's answer does not hold ({why})."))?;
        let said = match p.what {
            What::Approval { request } => self.answer_approval_with(&request, Decision::Allow, "", Some(proof))?,
            What::Grant { signed, ask } => {
                let right = Right::parse(&ask.right)?;
                let again = self
                    .validate_issue(&ask.to, right, ask.session.as_deref(), ask.project.as_deref(), ask.minutes)
                    .map_err(|e| anyhow!("Nothing was given: {e:#}"))?;
                if again.to != signed.body.to || again.project.id != signed.body.project {
                    bail!("Nothing was given: the team changed while you confirmed. Start again.");
                }
                let g = self.give_signed(&signed, Some(proof))?;
                log(&format!("grant {} given, confirmed by {}'s passkey", g.id, self.person));
                format!(
                    "Gave {} {} until {}. Their computers check your passkey's confirmation as it reaches them.",
                    g.grantee,
                    g.right.as_str(),
                    crate::render::hhmm(g.expires_at)
                )
            }
            What::Verify { person, digest } => self.verified_in_person(&person, &digest)?,
            What::Project { entry } => {
                let name = entry.body.name.clone();
                self.change_projects(|t| {
                    t.projects.entry(entry.sig.clone()).or_insert_with(|| (*entry).clone());
                    pt::attach(t, &self.key, &entry.sig, proof);
                    Ok(String::new())
                })?;
                log(&format!("project {name}: entry confirmed by {}'s passkey", self.person));
                format!(
                    "Changed project {name}. Your teammates' computers check your passkey's confirmation as it reaches them."
                )
            }
            What::Remove { who, hits, entries } => {
                let now = super::teamops::team_hits(&team, &self.key.public(), &who).ok();
                if now.as_ref() != Some(&hits) {
                    bail!("Nobody was taken out: the team changed while you confirmed. Ask again.");
                }
                self.remove_with(&who, Some((entries, proof)))?;
                log(&format!("{who} taken out of the team, confirmed by {}'s passkey", self.person));
                format!(
                    "Took {who} out. Your teammates' computers check your passkey's confirmation as it reaches them. \
                     The team link changed too: Invite someone shows the new one."
                )
            }
            // Made by the async side (`passkey_finish_web`): words are listened for on the network.
            What::InviteMe { hours } => return Ok(json!({ "invite_me": hours })),
            What::Relay { meta, relays } => {
                let d = self.clone();
                let to = meta.body.relay.clone().unwrap_or_else(|| "no relay".into());
                tokio::spawn(async move {
                    if let Err(e) = d.set_relay_with(relays, Some((*meta, proof))).await {
                        log(&format!("relay change not made: {e:#}"));
                    }
                });
                format!(
                    "Moving the team to {to}. Huddle starts again here; your teammates' computers check your passkey's confirmation."
                )
            }
            // Done by the async side (`passkey_finish_web`).
            What::Here { ticket, give, then } => {
                let refused = |why: String| {
                    self.confirm_elsewhere(&ticket, Some((ConfirmState::Refused, why.clone())));
                    anyhow!(why)
                };
                if let Some((plan, right, signed)) = give {
                    self.still_gives(&plan, right).map_err(|e| refused(format!("{e:#}")))?;
                    self.give_signed(&signed, Some(proof)).map_err(|e| refused(format!("{e:#}")))?;
                }
                self.passkeys.go.lock().unwrap().insert(ticket.clone(), then);
                return Ok(json!({ "here": ticket }));
            }
            What::Register { .. } => unreachable!(),
        };
        Ok(json!({ "said": said }))
    }

    /// `POST /api/passkey/finish` from the page: `passkey_finish`, then what is made only on the network (words for
    /// another computer of this person's).
    pub(super) async fn passkey_finish_web(self: &Arc<Self>, body: &[u8]) -> Option<Value> {
        let b: FinishBody = serde_json::from_slice(body).ok()?;
        let err = |e: anyhow::Error| json!({ "error": format!("{e:#}") });
        let done = self.passkey_finish(b);
        if let Some(ticket) = done.as_ref().ok().and_then(|v| v.get("here")).and_then(Value::as_str) {
            let then = self.passkeys.go.lock().unwrap().remove(ticket)?;
            let r = then(self.clone()).await;
            let (state, said) = match &r {
                Ok(said) => (ConfirmState::Confirmed, said.clone()),
                Err(e) => (ConfirmState::Refused, format!("{e:#}")),
            };
            self.confirm_elsewhere(ticket, Some((state, said)));
            return Some(r.map_or_else(err, |said| json!({ "said": said })));
        }
        Some(match done {
            Ok(v) => match v.get("invite_me").and_then(Value::as_u64) {
                Some(hours) => match self.invite_with(true, hours, true).await {
                    Ok(i) => {
                        log(&format!("words for another computer of {} made, confirmed by the passkey", self.person));
                        json!({ "said": super::web::lifecycle::me_words_said(&i) })
                    }
                    Err(e) => err(e),
                },
                None => v,
            },
            Err(e) => err(e),
        })
    }

    /// `POST /api/passkey/register/begin`: the bind record for the register page.
    fn passkey_register_begin(&self, b: OpenerBody) -> Result<Value> {
        let team = self.team_state().ok_or_else(|| anyhow!("This computer is in no team."))?;
        let origin = origin_for(&team).map_err(|e| anyhow!(e))?;
        if team.active().count() < 2 {
            bail!(
                "Passkeys confirm what your teammates' computers act on: a team of one computer has nothing to confirm."
            );
        }
        if !plain_opener(&b.opener) {
            bail!("This page's address is not one a passkey can go back to.");
        }
        let mut uid = [0u8; 16];
        getrandom::fill(&mut uid).expect("system randomness");
        let now = util::now_ms();
        let nonce = random_hex();
        let base = pt::bind_base(&team, &self.key.public(), &origin, &b64(&uid), &nonce, now);
        let bytes = passkey::record_bytes(&base).map_err(|e| anyhow!(e))?;
        let url = format!("{origin}{}#b={}&o={}", passkey::pages::REGISTER_PATH, b64(&bytes), b.opener);
        self.passkeys.pending.lock().unwrap().insert(
            nonce.clone(),
            Pending {
                what: What::Register { base },
                record: bytes,
                origin: origin.clone(),
                expires_at: now + MAX_LIFE_MS,
            },
        );
        Ok(json!({ "url": url, "nonce": nonce, "origin": origin }))
    }

    /// `POST /api/passkey/register/finish`: the register page's bind record and proof of possession. The record must
    /// be the one this computer wrote with only the passkey's own fields added; then this computer signs the bind
    /// request into the team state, for a teammate (or this person's own computer with a screen) to bind.
    fn passkey_register_finish(self: &Arc<Self>, b: RegisteredBody) -> Result<Value> {
        let p = self.passkeys.pending.lock().unwrap().remove(&b.nonce);
        let p = p.ok_or_else(|| anyhow!("This registration does not wait here: it was used, or it expired."))?;
        let What::Register { base } = p.what else { bail!("This answer is not a registration.") };
        let bytes = passkey::unb64(&b.record, passkey::MAX_RECORD, "record").map_err(|e| anyhow!(e))?;
        let got = passkey::parse_record(&bytes).map_err(|e| anyhow!(e))?;
        let mut same = got.clone();
        for k in ["alg", "credential", "key"] {
            same.as_object_mut().map(|o| o.remove(k));
        }
        if same != base {
            bail!("Nothing was added: the register page sent another request than this computer made.");
        }
        let mut words = String::new();
        self.change_projects(|t| {
            let ask =
                pt::ask(t, &self.key, &bytes, b.assertion.clone()).map_err(|e| anyhow!("Nothing was added: {e}."))?;
            let f = pt::check_ask(t, &ask).map_err(|e| anyhow!(e))?;
            words = passkey::words(&f.key);
            Ok(String::new())
        })?;
        log(&format!("bind request for a passkey of {} made", self.person));
        Ok(json!({
            "words": words,
            "said": "Your passkey is made. It counts once a teammate binds it: ask them to open their Huddle page and \
                     press Bind beside your name, then read them the six words from the relay's page (not from here). \
                     They must see the same six words.",
        }))
    }

    /// `POST /api/passkey/bind`: on a computer with a screen, binds a teammate's (or this person's) passkey once the
    /// person here confirms the six words in a window.
    fn passkey_bind(self: &Arc<Self>, b: BindBody) -> Result<crate::proto::ConfirmStarted> {
        let team = self.team_state().ok_or_else(|| anyhow!("This computer is in no team."))?;
        if !pt::screen_trusted(&team, &self.key.public()) {
            bail!("Only a computer with a screen that only its person reaches can bind a passkey.");
        }
        let ask =
            team.passkeys.asks.get(&b.ask).cloned().ok_or_else(|| anyhow!("No such request to bind a passkey."))?;
        let f = pt::check_ask(&team, &ask).map_err(|e| anyhow!("This request does not hold: {e}."))?;
        if taken_away(&team, &f.person, &f.credential) {
            bail!("{} took this passkey away, so binding it again would not count. They make a new one.", f.person);
        }
        let asker = team.member(&ask.by).map(|m| m.machine.clone()).unwrap_or_default();
        let computers: Vec<String> =
            team.active().filter(|m| m.person == f.person).map(|m| format!("{}/{}", m.person, m.machine)).collect();
        let own = f.person == self.person;
        let text = super::confirm::ConfirmText {
            action: format!("Bind a passkey to {}", f.person),
            body: format!(
                "{}\n\n    {}\n\nThe passkey was made just now in a browser, asked for by {}/{asker}. {} It will count for \
                 {}'s computers: {}. It lets {} confirm, from a browser, what teammates' computers act on.{}",
                if own {
                    "Check that these six words are the ones your browser's page shows:"
                } else {
                    "Check that these six words are the ones the person reads to you from the relay's page:"
                },
                passkey::words(&f.key),
                f.person,
                if own { "" } else { "If the words differ, cancel: someone else's key was sent." },
                f.person,
                computers.join(", "),
                f.person,
                if pt::confirm_origin(&team).is_none() {
                    format!(
                        "\n\nThis is the team's first passkey: from now on every updated computer checks confirmations from computers without a screen, at {}.",
                        f.rp
                    )
                } else {
                    String::new()
                }
            ),
            command: "the Bind button on your Huddle page".into(),
        };
        let asker = if asker.is_empty() { "a computer without a screen".to_string() } else { asker.clone() };
        let sig = b.ask.clone();
        self.begin_confirm(
            text,
            Box::new(move |d| {
                let mut said = String::new();
                d.change_projects(|t| {
                    let ask = t.passkeys.asks.get(&sig).cloned().ok_or_else(|| anyhow!("the request is gone"))?;
                    let bound = pt::bind(t, &d.key, &ask, util::now_ms()).map_err(|e| anyhow!("{e}"))?;
                    said = format!(
                        "Bound. {} now confirms with this passkey from {}.",
                        f.person,
                        if bound.body.route == "own" { "their computers without a screen" } else { asker.as_str() }
                    );
                    Ok(String::new())
                })?;
                log(&said);
                Ok(said)
            }),
        )
    }

    /// `POST /api/passkey/kind`: on a computer with a screen, confirms through a window that a teammate's computer has
    /// a screen only that teammate uses. Until a teammate does, a person's computer is not taken at its own word.
    fn passkey_kind(self: &Arc<Self>, b: KindBody) -> Result<crate::proto::ConfirmStarted> {
        let team = self.team_state().ok_or_else(|| anyhow!("This computer is in no team."))?;
        if !pt::screen_trusted(&team, &self.key.public()) {
            bail!("Only a computer with a screen that only its person reaches can confirm another one.");
        }
        let ep: EndpointId = b.endpoint.parse().map_err(|_| anyhow!("No such computer in the team."))?;
        let m = team.member(&ep).filter(|_| team.is_active(&ep)).cloned();
        let m = m.ok_or_else(|| anyhow!("No such computer in the team."))?;
        if m.person == self.person {
            bail!("A teammate confirms your own computers, not you.");
        }
        if pt::declared(&team, &ep) != Some(SCREEN) {
            bail!("{}/{} does not say it has a screen.", m.person, m.machine);
        }
        let text = super::confirm::ConfirmText {
            action: format!("Confirm that {}/{} has a screen only {} uses", m.person, m.machine, m.person),
            body: format!(
                "Confirm only if {p} told you, in person or by voice, that {mach} is a laptop or desktop in front of them \
                 that only they use: not a remote workspace, a container or a server. If you are not sure, cancel.\n\n\
                 Once you confirm, {p}/{mach} counts as a computer with a screen: what it answers needs no passkey, and \
                 it can bind passkeys for anyone in the team. Until a teammate confirms it, what {p} changes in projects \
                 from {mach} does not count on teammates' computers.",
                p = m.person,
                mach = m.machine,
            ),
            command: "the Confirm button on your Huddle page".into(),
        };
        let (person, machine) = (m.person.clone(), m.machine.clone());
        self.begin_confirm(
            text,
            Box::new(move |d| {
                d.change_projects(|t| {
                    if !t.is_active(&ep) || t.member(&ep).is_none_or(|x| x.person != person) {
                        bail!("{person}/{machine} changed since");
                    }
                    pt::declare(t, &d.key, ep, pt::CAP_SCREEN);
                    Ok(String::new())
                })?;
                let said = format!("Confirmed that {person}/{machine} has a screen only {person} uses.");
                log(&said);
                Ok(said)
            }),
        )
    }

    /// `POST /api/passkey/screen`: a computer with a screen that has answered no window yet (a person's laptop that
    /// joined with the team link) shows in one window that it has one. Answering it declares `screen`
    /// (`passkey_window_answered`), and a teammate is then asked to confirm it; until then, once the team checks
    /// passkeys, what this computer changes in projects does not count on the others.
    fn passkey_screen(self: &Arc<Self>) -> Result<crate::proto::ConfirmStarted> {
        let team = self.team_state().ok_or_else(|| anyhow!("This computer is in no team."))?;
        if no_screen_here() {
            bail!("This computer has no screen: a passkey confirms for you here.");
        }
        if pt::declared(&team, &self.key.public()).is_some_and(|k| k == SCREEN || k == NO_SCREEN) {
            bail!("This computer has said what it is already.");
        }
        let text = super::confirm::ConfirmText {
            action: format!("Show that {} has a screen only you use", self.machine),
            body: format!(
                "Confirm only if this window is on a laptop or desktop in front of you that only you use: not a remote \
                 workspace, a container or a server.\n\nThen a teammate confirms it on their Huddle page, once you \
                 tell them in person or by voice. From then on what {} changes in projects counts on your teammates' \
                 computers again: since a teammate confirms with a passkey, Huddle counts only computers known to have \
                 a screen.",
                self.machine
            ),
            command: "the Open the window button on your Huddle page".into(),
        };
        self.begin_confirm(
            text,
            Box::new(|d| {
                let said =
                    format!("{} says it has a screen. Ask a teammate to confirm it on their Team page.", d.machine);
                log(&said);
                Ok(said)
            }),
        )
    }

    /// `POST /api/passkey/remove`: takes one of this person's passkeys away. Lowers rights only: no window, no passkey.
    fn passkey_remove(self: &Arc<Self>, b: RemoveBody) -> Result<Value> {
        self.change_projects(|t| {
            pt::remove(t, &self.key, &self.person, &b.credential);
            Ok(String::new())
        })?;
        log(&format!("passkeys: a passkey of {} taken away", self.person));
        Ok(json!({ "said": "Taken away. No computer of the team counts it now; your teammates see that it was." }))
    }

    /// Answers the page's `/api/passkey/...` requests.
    pub(super) fn passkey_api(self: &Arc<Self>, path: &str, body: Option<&[u8]>) -> Option<Value> {
        fn parse<T: serde::de::DeserializeOwned>(b: Option<&[u8]>) -> Option<T> {
            serde_json::from_slice(b?).ok()
        }
        let said = |r: Result<Value>| r.unwrap_or_else(|e| json!({ "error": format!("{e:#}") }));
        Some(match (path, body.is_some()) {
            ("/api/passkey/state", false) => self.passkey_state(),
            ("/api/passkey/begin", true) => said(self.passkey_begin(parse(body)?)),
            ("/api/passkey/finish", true) => said(self.passkey_finish(parse(body)?)),
            ("/api/passkey/register/begin", true) => said(self.passkey_register_begin(parse(body)?)),
            ("/api/passkey/register/finish", true) => said(self.passkey_register_finish(parse(body)?)),
            ("/api/passkey/bind", true) => said(self.passkey_bind(parse(body)?).map(|c| json!({ "confirm": c }))),
            ("/api/passkey/kind", true) => said(self.passkey_kind(parse(body)?).map(|c| json!({ "confirm": c }))),
            ("/api/passkey/remove", true) => said(self.passkey_remove(parse(body)?)),
            ("/api/passkey/screen", true) => said(self.passkey_screen().map(|c| json!({ "confirm": c }))),
            // The agent signs an allow with any proof it likes, and keeps the request to try again.
            ("/api/passkey/test-answer", true) if agent_seam() => {
                let b: TestAnswerBody = parse(body)?;
                let kept = self.approvals.lock().unwrap().inbound.get(&b.request).cloned();
                let r = self.answer_approval_with(&b.request, Decision::Allow, "", b.proof);
                if let Some(k) = kept {
                    self.approvals.lock().unwrap().inbound.insert(b.request.clone(), k);
                }
                said(r.map(|s| json!({ "said": s })))
            }
            ("/api/passkey/test-sign", true) if agent_seam() => {
                let b: TestSignBody = parse(body)?;
                said(self.test_sign(b))
            }
            // The agent sends the last answer and its proof again, exactly as they went.
            ("/api/passkey/test-replay", true) if agent_seam() => {
                let last = self.passkeys.last.lock().unwrap().clone();
                said(match last {
                    Some((a, p)) => {
                        let to = a.body.origin;
                        let sent = self.send_approval_wire(
                            &to,
                            crate::net::Wire::ApprovalAnswer { answer: Box::new(a), proof: Some(Box::new(p)) },
                        );
                        Ok(json!({ "said": if sent { "sent again" } else { "not connected" } }))
                    }
                    None => Err(anyhow!("nothing was sent with a proof yet")),
                })
            }
            ("/api/passkey/test-bind", true) if agent_seam() => {
                let b: BindBody = parse(body)?;
                said(
                    self.change_projects(|t| {
                        let ask = t.passkeys.asks.get(&b.ask).cloned().ok_or_else(|| anyhow!("no such request"))?;
                        let me = self.key.public();
                        let ts = t.member(&me).map(|m| m.ts).unwrap_or_default();
                        let pinned = t
                            .active()
                            .filter(|m| m.person == self.person)
                            .map(|m| pt::Pin { endpoint: m.endpoint, ts: m.ts })
                            .collect();
                        let body = pt::Binding {
                            v: 1,
                            ask,
                            route: pt::OWN_SCREEN.into(),
                            pinned,
                            signer_ts: ts,
                            ts: util::now_ms(),
                        };
                        let s = Signed::new(body, &self.key, &t.id, pt::BIND_KIND);
                        t.passkeys.bindings.insert(s.sig.clone(), s);
                        Ok("bound here, by this computer itself".into())
                    })
                    .map(|s| json!({ "said": s })),
                )
            }
            _ => return None,
        })
    }
}

/// Whether `person` took the passkey `credential` away: a binding of it would not count again.
fn taken_away(team: &crate::team::TeamState, person: &str, credential: &str) -> bool {
    team.passkeys.removes.values().any(|r| {
        r.body.credential == credential
            && r.body.person == person
            && team.member(&r.by).is_some_and(|m| m.person == person)
    })
}

#[cfg(test)]
mod tests {
    use super::super::approvals::tests::{World, answer, asked, start, world};
    use super::*;
    use crate::passkey::{ES256, testkit::Soft};

    const ORIGIN: &str = "https://relay.example.com";

    /// The world of the approval tests, with bob's xps a computer without a screen whose passkey alex's laptop bound
    /// (the team's first, which sets the confirm origin).
    fn with_passkey(w: &World) -> Soft {
        let soft = Soft::new(ES256, "bob-phone");
        let mut t = w.a.team_state().unwrap();
        pt::declare(&mut t, &w.a.key, w.a.key.public(), SCREEN);
        pt::declare(&mut t, &w.b.key, w.b.key.public(), NO_SCREEN);
        let mut base = pt::bind_base(&t, &w.b.key.public(), ORIGIN, &soft.user_id, &"a".repeat(32), util::now_ms());
        let o = base.as_object_mut().unwrap();
        o.insert("alg".into(), soft.alg().into());
        o.insert("credential".into(), soft.credential.clone().into());
        o.insert("key".into(), b64(&soft.spki()).into());
        let bytes = passkey::record_bytes(&base).unwrap();
        let a = soft.assert(ORIGIN, &passkey::challenge(passkey::BIND_LABEL, &bytes));
        let ask = pt::ask(&mut t, &w.b.key, &bytes, a).unwrap();
        pt::bind(&mut t, &w.a.key, &ask, util::now_ms()).unwrap();
        w.a.inner.lock().unwrap().team = Some(t.clone());
        w.b.inner.lock().unwrap().team = Some(t);
        soft
    }

    /// A proof by `soft` of allowing `r` (with `input`) from bob's xps.
    fn proof(w: &World, soft: &Soft, r: &ApprovalRequest, input: &str, nonce: &str) -> Proof {
        let t = w.a.team_state().unwrap();
        let now = util::now_ms();
        let stamp = Stamp { nonce: nonce.into(), made_at: now, expires_at: (now + 60_000).min(r.deadline) };
        let rec = approval_record(&t, r, input, &w.grant, &w.b.key.public(), &stamp, ORIGIN).unwrap();
        Proof { record: b64(&rec), assertion: soft.assert(ORIGIN, &passkey::challenge(CONFIRM_LABEL, &rec)) }
    }

    #[tokio::test]
    async fn the_gate_takes_an_allow_from_a_computer_without_a_screen_only_with_the_persons_passkey() {
        let w = world();
        let soft = with_passkey(&w);
        let (h, frames) = start(&w.a, w.ask()).await;
        let (req, _, input) = asked(&frames[0].1);
        let r = &req.body;
        let bob = w.b.key.public();
        let allow = || answer(&w, r, &w.b.key, Decision::Allow);
        let e = w.a.take_approval_answer(bob, allow()).unwrap_err();
        assert!(e.contains("carries no passkey confirmation"), "{e}");
        let agent = Soft::new(ES256, "agent");
        let e =
            w.a.take_approval_answer_with(bob, allow(), Some(proof(&w, &agent, r, &input, &"1".repeat(32))))
                .unwrap_err();
        assert!(e.contains("not bound to this person"), "{e}");
        let e =
            w.a.take_approval_answer_with(bob, allow(), Some(proof(&w, &soft, r, "{}", &"2".repeat(32)))).unwrap_err();
        assert!(e.contains("another record"), "a proof of another input: {e}");
        let mut other = r.clone();
        other.id = ulid::Ulid::generate().to_string();
        let e =
            w.a.take_approval_answer_with(bob, allow(), Some(proof(&w, &soft, &other, &input, &"3".repeat(32))))
                .unwrap_err();
        assert!(e.contains("another record"), "a proof of another request: {e}");
        let good = proof(&w, &soft, r, &input, &"4".repeat(32));
        assert_eq!(w.a.take_approval_answer_with(bob, allow(), Some(good.clone())), Ok(()));
        assert!(matches!(h.await.unwrap(), super::super::approvals::Decided::Allowed { .. }));
        // The same proof again, for a second request: refused.
        let (_h, frames) = start(&w.a, w.ask()).await;
        let (req2, _, _) =
            asked(&frames.iter().rev().find(|f| matches!(f.1, crate::net::Wire::ApprovalAsk { .. })).unwrap().1);
        let e =
            w.a.take_approval_answer_with(bob, answer(&w, &req2.body, &w.b.key, Decision::Allow), Some(good))
                .unwrap_err();
        assert!(e.contains("another record"), "{e}");
        // A refusal needs nothing.
        assert_eq!(w.a.take_approval_answer(bob, answer(&w, &req2.body, &w.b.key, Decision::Refuse)), Ok(()));
    }

    /// Found in review: the agent in bob's workspace removes the computer that bound the team's first passkey (any
    /// computer may remove any other). The team must keep checking, not take allows without a passkey again.
    #[tokio::test]
    async fn removing_the_computer_that_set_the_origin_does_not_turn_checking_off() {
        let w = world();
        let soft = Soft::new(ES256, "bob-phone");
        let mut t = w.a.team_state().unwrap();
        pt::declare(&mut t, &w.a.key, w.a.key.public(), SCREEN);
        pt::declare(&mut t, &w.air, w.air.public(), SCREEN);
        pt::declare(&mut t, &w.a.key, w.air.public(), pt::CAP_SCREEN);
        pt::declare(&mut t, &w.b.key, w.b.key.public(), NO_SCREEN);
        let mut base = pt::bind_base(&t, &w.b.key.public(), ORIGIN, &soft.user_id, &"a".repeat(32), util::now_ms());
        let o = base.as_object_mut().unwrap();
        o.insert("alg".into(), soft.alg().into());
        o.insert("credential".into(), soft.credential.clone().into());
        o.insert("key".into(), b64(&soft.spki()).into());
        let bytes = passkey::record_bytes(&base).unwrap();
        let a = soft.assert(ORIGIN, &passkey::challenge(passkey::BIND_LABEL, &bytes));
        let ask = pt::ask(&mut t, &w.b.key, &bytes, a).unwrap();
        pt::bind(&mut t, &w.air, &ask, util::now_ms()).unwrap();
        // The agent signs carol's air out of the team.
        t.put_member(&w.b.key, w.air.public(), "carol", "air", false);
        w.a.inner.lock().unwrap().team = Some(t.clone());
        w.b.inner.lock().unwrap().team = Some(t);
        let (_h, frames) = start(&w.a, w.ask()).await;
        let (req, _, _) = asked(&frames[0].1);
        let e =
            w.a.take_approval_answer(w.b.key.public(), answer(&w, &req.body, &w.b.key, Decision::Allow)).unwrap_err();
        assert!(e.contains("no confirm origin counts now"), "{e}");
    }

    /// A teammate's computer that says it has a screen is listed on a screen-trusted computer, to confirm in a window;
    /// no other computer may confirm it.
    #[tokio::test]
    async fn a_teammates_screen_is_confirmed_only_from_a_screen_computer_of_another_person() {
        let w = world();
        let mut t = w.a.team_state().unwrap();
        pt::declare(&mut t, &w.a.key, w.a.key.public(), SCREEN);
        pt::declare(&mut t, &w.air, w.air.public(), SCREEN);
        pt::declare(&mut t, &w.b.key, w.b.key.public(), NO_SCREEN);
        w.a.inner.lock().unwrap().team = Some(t.clone());
        w.b.inner.lock().unwrap().team = Some(t);
        let s = w.a.passkey_state();
        let kinds = s["kinds"].as_array().unwrap();
        assert_eq!(kinds.len(), 1, "{s}");
        assert_eq!(kinds[0]["endpoint"].as_str(), Some(w.air.public().to_string().as_str()));
        assert!(w.b.passkey_state()["kinds"].as_array().unwrap().is_empty(), "not on a computer without a screen");
        let e = w.b.passkey_kind(KindBody { endpoint: w.air.public().to_string() }).unwrap_err();
        assert!(e.to_string().contains("Only a computer with a screen"), "{e}");
        let e = w.a.passkey_kind(KindBody { endpoint: w.a.key.public().to_string() }).unwrap_err();
        assert!(e.to_string().contains("not you"), "{e}");
        let e = w.a.passkey_kind(KindBody { endpoint: w.b.key.public().to_string() }).unwrap_err();
        assert!(e.to_string().contains("does not say it has a screen"), "{e}");
    }

    #[tokio::test]
    async fn a_team_without_a_confirm_origin_works_as_before() {
        let w = world();
        let (h, frames) = start(&w.a, w.ask()).await;
        let (req, _, _) = asked(&frames[0].1);
        assert_eq!(
            w.a.take_approval_answer(w.b.key.public(), answer(&w, &req.body, &w.b.key, Decision::Allow)),
            Ok(())
        );
        assert!(matches!(h.await.unwrap(), super::super::approvals::Decided::Allowed { .. }));
    }

    #[tokio::test]
    async fn the_approvers_page_makes_the_record_the_gate_expects_and_sends_the_proof() {
        TEST_NO_SCREEN.with(|c| c.set(true));
        let w = world();
        let soft = with_passkey(&w);
        let (h, frames) = start(&w.a, w.ask()).await;
        let (req, grant, input) = asked(&frames[0].1);
        let _ = w.b.take_approval_ask(w.a.key.public(), req.clone(), grant, input.clone(), None, None);
        let begun =
            w.b.passkey_begin(BeginBody {
                request: Some(req.body.id.clone()),
                opener: "http://127.0.0.1:4000".into(),
                ..Default::default()
            })
            .unwrap();
        let url = begun["url"].as_str().unwrap();
        assert!(url.starts_with("https://relay.example.com/huddle/confirm#r="), "{url}");
        assert_eq!(begun["input"].as_str(), Some(input.as_str()), "the input goes by message, not in the address");
        assert!(!url.contains(&input));
        let nonce = begun["nonce"].as_str().unwrap().to_string();
        let rec = w.b.passkeys.pending.lock().unwrap().get(&nonce).unwrap().record.clone();
        // An answer over another record is refused here already.
        let bad = soft.assert(ORIGIN, &passkey::challenge(CONFIRM_LABEL, b"{}"));
        assert!(w.b.passkey_finish(FinishBody { nonce: nonce.clone(), assertion: bad }).is_err());
        assert!(
            w.b.passkey_finish(FinishBody {
                nonce: nonce.clone(),
                assertion: soft.assert(ORIGIN, &passkey::challenge(CONFIRM_LABEL, &rec))
            })
            .is_err(),
            "a nonce is good once"
        );
        let begun =
            w.b.passkey_begin(BeginBody {
                request: Some(req.body.id.clone()),
                opener: "http://127.0.0.1:4000".into(),
                ..Default::default()
            })
            .unwrap();
        let nonce = begun["nonce"].as_str().unwrap().to_string();
        let rec = w.b.passkeys.pending.lock().unwrap().get(&nonce).unwrap().record.clone();
        let said =
            w.b.passkey_finish(FinishBody {
                nonce,
                assertion: soft.assert(ORIGIN, &passkey::challenge(CONFIRM_LABEL, &rec)),
            })
            .unwrap();
        assert!(said["said"].as_str().unwrap().starts_with("Allowed."), "{said}");
        let sent = super::super::approvals::tests::sent(&w.b);
        let (answer, proof) = sent
            .into_iter()
            .find_map(|(_, f)| match f {
                crate::net::Wire::ApprovalAnswer { answer, proof } => Some((*answer, proof.map(|p| *p))),
                _ => None,
            })
            .unwrap();
        assert!(proof.is_some());
        assert_eq!(w.a.take_approval_answer_with(w.b.key.public(), answer, proof), Ok(()));
        assert!(matches!(h.await.unwrap(), super::super::approvals::Decided::Allowed { .. }));
    }
}
