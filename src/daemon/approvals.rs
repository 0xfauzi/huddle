//! Named-person approval, the gate's side: a tool call the owner's policy gates becomes a signed request that goes only
//! to the machines of teammates who hold a live approve grant over the session (`Daemon::may_use`), and the gate waits
//! for the first valid signed answer, until the request's deadline. Every request, answer and outcome is a row of the
//! approval record (`record`). Fails closed: anything but a valid allow is not an allow.
//!
//! Lock order: `approvals` may be taken first and `inner` after it; code holding `inner` never takes `approvals`.

// Part B's gate (`GateCheck`) calls `request_approval`.
#![cfg_attr(not(test), allow(dead_code))]

use super::{Daemon, log, record::Refs};
use crate::{
    approval::{
        self, ANSWER_KIND, ApprovalAnswer, ApprovalRequest, Decision, MAX_CWD, MAX_GATE_PENDING, MAX_INPUT_BYTES,
        MAX_REJECTED_ROWS, MAX_WAIT_SECS, REQUEST_KIND, RecordBody, Sent,
    },
    grant::{self, Right, SessionRef},
    net::Wire,
    proto::{ApprovalsList, InboundInfo, OutboundInfo},
    team::{Signed, TeamState},
    util,
};
use data_encoding::HEXLOWER;
use iroh::EndpointId;
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    sync::Arc,
    time::Duration,
};
use tokio::sync::oneshot;

/// One gated tool call, as the gate asks about it.
pub(super) struct Ask {
    /// The session's key here.
    pub key: String,
    pub sref: SessionRef,
    pub label: String,
    pub agent: String,
    pub subagent: Option<String>,
    pub mode: String,
    pub tool: String,
    pub tool_use_id: String,
    pub cwd: String,
    /// The input's canonical JSON.
    pub input: String,
    pub project: String,
    pub rule: String,
    pub policy_hash: String,
    /// Who may answer: empty, anyone with a live approve grant.
    pub approvers: Vec<String>,
    pub wait_ms: i64,
    /// What led to the call, for the approvers (`approval::AskContext`). Handed (`context.handed`): the host named the
    /// approver for this session, who may then also be its driver (owner's decision 4).
    pub context: Option<approval::AskContext>,
}

/// What came of asking.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Decided {
    Allowed { request: String, approver: String, grant: String },
    Refused { request: String, approver: String, note: String },
    TimedOut { request: String, asked: Vec<String> },
    NoApprover { request: String, why: String },
    Busy { request: String },
    Failed(String),
}

/// A request waiting for its answer.
pub(super) struct Outbound {
    request: Signed<ApprovalRequest>,
    input: String,
    hash: String,
    sref: SessionRef,
    sent: Vec<Sent>,
    /// The people who hold approve over the session but whose computers it could not reach, as asked.
    unsent: Vec<String>,
    /// The machines that said their queue is full.
    busy: HashSet<EndpointId>,
    /// The host named the approver for this session (the handed way): an answer from the session's driver counts.
    handed: bool,
    /// The machines that turned the request away.
    refused: HashSet<EndpointId>,
    /// The guest whose prompt made the call, and what the approver reads beside it, as asked: for asking again.
    driver: Option<String>,
    context: Option<approval::AskContext>,
    tx: oneshot::Sender<Decided>,
    /// `answer_rejected` rows written for it.
    rejected: u8,
}

impl Outbound {
    fn frame(&self, to: &Sent) -> Wire {
        Wire::ApprovalAsk {
            request: Box::new(self.request.clone()),
            grant: to.grant.clone(),
            input: self.input.clone(),
            driver: self.driver.clone(),
            context: self.context.clone().map(|c| Box::new(c.tidy())),
        }
    }
}

/// Approval state, in memory. Both roles' parts are here: the gate's requests waiting for an answer, the requests
/// waiting for this person's answer, and the answers given.
#[derive(Default)]
pub(super) struct Approvals {
    pub(super) outbound: HashMap<String, Outbound>,
    pub(super) inbound: BTreeMap<String, super::approver::Inbound>,
    /// The answers this machine gave, by request, until their deadline: a gate that still waits asks again when it is
    /// back on a new link (`approval_sync_for`), and gets the answer it missed.
    pub(super) given: BTreeMap<String, Signed<ApprovalAnswer>>,
    /// Requests this machine answered, kept until their deadline: the gate that asked can say it did not take the
    /// answer (`approver::NOT_TAKEN`), and then the request waits here again, with why (`not_taken`).
    pub(super) answered: BTreeMap<String, super::approver::Inbound>,
    /// Why the gate did not take this machine's answer to a request that waits here again.
    pub(super) not_taken: HashMap<String, String>,
    /// Per gate machine: the asks it made of this machine lately (when, and the input's size), when a `queue_full`
    /// row was last written about it, and when it last caused a notification. Bounds what one machine can make this
    /// one record and show (`approver::ASKS_PER_MINUTE`, `INPUT_BYTES_PER_HOUR`, `QUIET_MS`).
    pub(super) asked_by: HashMap<iroh::EndpointId, super::approver::Asked>,
    /// The last answer sent, for the debug build's replay tamper (`approver::tamper`).
    #[cfg(debug_assertions)]
    pub(super) last_answer: Option<Signed<ApprovalAnswer>>,
}

/// Owns a waiting request: dropped before it is decided (the hook's connection closed, and its task was aborted), it
/// withdraws the request.
struct Waiting {
    d: Arc<Daemon>,
    id: String,
    done: bool,
}

impl Daemon {
    /// At start: a `withdrawn` row, marked `abandoned`, for each request of this team's that has no outcome row, the
    /// ones a daemon was waiting on when it stopped. No request waits across a restart.
    pub(super) fn approvals_recover(&self) {
        let Some(team) = self.team_state() else { return };
        let domain = grant::domain(&team);
        let (requests, settled) = {
            let g = self.inner.lock().unwrap();
            let requests = g.store.record_kind("request").unwrap_or_default();
            let mut settled: HashSet<String> = HashSet::new();
            for kind in ["answer", "timeout", "no_approver", "busy", "withdrawn"] {
                settled.extend(g.store.record_kind(kind).unwrap_or_default().into_iter().filter_map(|r| r.request));
            }
            (requests, settled)
        };
        for r in requests.iter().filter(|r| r.team == domain) {
            let Some(id) = r.request.as_deref() else { continue };
            if settled.contains(id) {
                continue;
            }
            let refs = Refs { request: Some(id), session: r.session.as_deref(), call: r.call.as_deref() };
            self.record_now(&RecordBody::Withdrawn { abandoned: true }, refs, None);
            log(&format!("approval {id}: the daemon stopped while it waited; recorded as withdrawn"));
        }
    }
}

impl Drop for Waiting {
    fn drop(&mut self) {
        if self.done {
            return;
        }
        let Some(o) = self.d.approvals.lock().unwrap().outbound.remove(&self.id) else { return };
        let r = &o.request.body;
        self.d.record_now(
            &RecordBody::Withdrawn { abandoned: false },
            Refs::call(&r.id, &r.session, &r.tool_use_id),
            None,
        );
        self.d.approval_settle(&r.id, &o.sent, None, "withdrawn");
        log(&format!("approval {}: withdrawn", r.id));
    }
}

/// The people of `sent`, once each, in order.
fn names(sent: &[Sent]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for s in sent {
        if !out.contains(&s.person) {
            out.push(s.person.clone());
        }
    }
    out
}

/// The first line of what the approver reads of a call, on one line of at most 80 characters.
pub(super) fn summary(tool: &str, input: &str) -> String {
    let v = serde_json::from_str(input).unwrap_or(serde_json::Value::Null);
    let shown = approval::render_input(tool, &v);
    util::one_line(&approval::shown(shown.lines().next().unwrap_or_default(), 200).0, 80)
}

/// The whole call as a person sees it on the page before approving it: every line, at most 4000 characters, with a
/// mark saying what was cut or tidied. The input's every field, exactly, is the window's to show, where Yes is.
pub(super) fn whole(tool: &str, input: &str) -> String {
    let v = serde_json::from_str(input).unwrap_or(serde_json::Value::Null);
    let shown = approval::render_input(tool, &v);
    let call = shown.split("\n\nEvery field of the input, exactly:").next().unwrap_or_default();
    approval::shown_marked(call, 4000)
}

impl Daemon {
    /// Whether `peer` takes approval frames on its link now.
    pub(super) fn approval_link_of(&self, peer: &EndpointId) -> bool {
        #[cfg(test)]
        if let Some(f) = self.fake_content.lock().unwrap().as_ref() {
            return f.links.contains_key(peer);
        }
        self.net().is_some_and(|n| n.approval_link(peer))
    }

    /// Whether `peer` is connected at all, approval frames or not.
    fn peer_connected(&self, peer: &EndpointId) -> bool {
        #[cfg(test)]
        if let Some(f) = self.fake_content.lock().unwrap().as_ref() {
            return f.links.contains_key(peer) || f.older.contains(peer);
        }
        self.net().is_some_and(|n| n.is_online(peer))
    }

    /// Sends an approval frame to `peer`, if it takes them on its link now.
    pub(super) fn send_approval_wire(&self, peer: &EndpointId, w: Wire) -> bool {
        #[cfg(test)]
        if let Some(f) = self.fake_content.lock().unwrap().as_mut() {
            let ok = f.links.contains_key(peer);
            if ok {
                f.sent.push((*peer, w));
            }
            return ok;
        }
        self.net().is_some_and(|n| n.send_approval_frame(peer, &w))
    }

    /// Tells the machines a request went to (but `except`) how it was settled.
    fn approval_settle(&self, request: &str, sent: &[Sent], except: Option<EndpointId>, outcome: &str) {
        for s in sent.iter().filter(|s| Some(s.endpoint) != except) {
            let w = Wire::ApprovalSettled { request: request.to_string(), outcome: outcome.to_string() };
            self.send_approval_wire(&s.endpoint, w);
        }
    }

    /// How long the gate waits for an answer: until the deadline (a test may shorten it).
    fn gate_wait(&self, until_deadline: Duration) -> Duration {
        #[cfg(test)]
        if let Some(w) = *self.fake_gate_wait.lock().unwrap() {
            return w;
        }
        until_deadline
    }

    /// Asks the teammates who may answer for `ask`, and waits for the first valid answer until the deadline. The
    /// request is signed and recorded whatever comes of it.
    pub(super) async fn request_approval(self: &Arc<Self>, ask: Ask) -> Decided {
        let Some(team) = self.team_state() else { return Decided::Failed("this machine is in no team".into()) };
        if ask.input.len() > MAX_INPUT_BYTES {
            return Decided::Failed(format!(
                "its input is {} bytes, more than the {MAX_INPUT_BYTES} bytes the approval gate takes",
                ask.input.len()
            ));
        }
        if ask.cwd.len() > MAX_CWD {
            return Decided::Failed(format!("its folder is longer than {MAX_CWD} bytes"));
        }
        let domain = grant::domain(&team);
        let me = self.key.public();
        let now = util::now_ms();
        let wait = ask.wait_ms.clamp(approval::min_wait_ms(), MAX_WAIT_SECS as i64 * 1000);
        let mut nonce = [0u8; 16];
        getrandom::fill(&mut nonce).expect("system randomness");
        let body = ApprovalRequest {
            v: 1,
            id: ulid::Ulid::generate().to_string(),
            nonce: HEXLOWER.encode(&nonce),
            owner: self.person.clone(),
            origin: me,
            session: ask.sref.session.clone(),
            label: ask.label.clone(),
            repo: ask.sref.repo.clone(),
            agent: ask.agent.clone(),
            subagent: ask.subagent.clone(),
            mode: ask.mode.clone(),
            tool_use_id: ask.tool_use_id.clone(),
            tool: ask.tool.clone(),
            cwd: ask.cwd.clone(),
            input_hash: approval::input_hash(&ask.input),
            input_len: ask.input.len() as u64,
            project: ask.project.clone(),
            rule: ask.rule.clone(),
            policy_hash: ask.policy_hash.clone(),
            created_at: now,
            deadline: now + wait,
        };
        let request = Signed::new(body, &self.key, &domain, REQUEST_KIND);
        if let Err(why) = approval::well_formed_request(&request, &ask.input) {
            return Decided::Failed(format!("the request could not be made: {why}"));
        }
        let (id, deadline) = (request.body.id.clone(), request.body.deadline);
        let hash = approval::request_hash(&domain, &request.body);
        // Who may answer: those `may_use` gives approve over this session now, and no one else.
        let mut holders: Vec<Sent> = Vec::new();
        // A guest who drives this session now is not asked: they would approve what their own prompts cause.
        let mut driving: Vec<(String, String)> = Vec::new();
        for m in team.active() {
            if m.person == self.person || (!ask.approvers.is_empty() && !ask.approvers.contains(&m.person)) {
                continue;
            }
            let handed = ask.context.as_ref().is_some_and(|c| c.handed);
            if !handed && self.drives(&ask.sref.session, &m.person) {
                if !driving.iter().any(|(p, _)| *p == m.person) {
                    driving.push((m.person.clone(), "drives this session now".into()));
                }
                continue;
            }
            if let Some(g) = self.may_use(&m.person, &m.endpoint, Right::Approve, &ask.sref, now) {
                holders.push(Sent { person: m.person.clone(), endpoint: m.endpoint, grant: g });
            }
        }
        let (sent, offline): (Vec<Sent>, Vec<Sent>) =
            holders.iter().cloned().partition(|s| self.approval_link_of(&s.endpoint));
        let unreached: Vec<String> = offline.iter().map(|s| s.person.clone()).collect();
        let unsent: Vec<(String, String)> = offline
            .iter()
            .map(|s| {
                let machine = team.member(&s.endpoint).map_or("?", |m| m.machine.as_str());
                let why = if self.peer_connected(&s.endpoint) {
                    format!("{machine} is connected, but its Huddle is older than approvals")
                } else {
                    format!("{machine} is not connected")
                };
                (s.person.clone(), why)
            })
            .chain(driving.iter().cloned())
            .collect();
        let r = &request.body;
        let refs = Refs::call(&id, &r.session, &r.tool_use_id);
        let row = RecordBody::Request {
            request: request.clone(),
            input: Some(ask.input.clone()),
            sent: sent.clone(),
            unsent,
        };
        let (tx, mut rx) = oneshot::channel();
        // A guest who drives the session now typed what made this call: the approver is told who (not asked of them).
        let driver = self
            .joined
            .lock()
            .unwrap()
            .hosted
            .get(&ask.sref.session)
            .and_then(|h| h.driver.person().map(str::to_string));
        let frames: Vec<(EndpointId, Wire)>;
        {
            let mut ap = self.approvals.lock().unwrap();
            self.record_now(&row, refs, None);
            if sent.is_empty() {
                let why = if holders.is_empty() && !driving.is_empty() {
                    let who: Vec<&str> = driving.iter().map(|(p, _)| p.as_str()).collect();
                    format!(
                        "no teammate other than the driver ({}) holds a live approve grant for this session, and a \
                         driver is not asked about what their own prompts cause",
                        who.join(", ")
                    )
                } else if holders.is_empty() {
                    "no teammate holds a live approve grant for this session".to_string()
                } else {
                    let who = names(&holders);
                    let older = offline.iter().any(|s| self.peer_connected(&s.endpoint));
                    format!(
                        "{} may approve it, but none of their machines {}",
                        who.join(", "),
                        if older {
                            "can take approval requests now (one that is connected runs a Huddle older than approvals)"
                        } else {
                            "is connected"
                        }
                    )
                };
                self.record_now(&RecordBody::NoApprover { why: why.clone() }, refs, None);
                log(&format!("approval {id} for {}: no approver", ask.key));
                return Decided::NoApprover { request: id, why };
            }
            if ap.outbound.len() >= MAX_GATE_PENDING {
                self.record_now(&RecordBody::Busy {}, refs, None);
                return Decided::Busy { request: id };
            }
            let o = Outbound {
                request: request.clone(),
                input: ask.input.clone(),
                hash,
                sref: ask.sref.clone(),
                sent: sent.clone(),
                unsent: unreached,
                busy: HashSet::new(),
                refused: HashSet::new(),
                handed: ask.context.as_ref().is_some_and(|c| c.handed),
                driver,
                context: ask.context.clone(),
                tx,
                rejected: 0,
            };
            frames = sent.iter().map(|s| (s.endpoint, o.frame(s))).collect();
            ap.outbound.insert(id.clone(), o);
        }
        let mut guard = Waiting { d: self.clone(), id: id.clone(), done: false };
        for (to, w) in frames {
            if !self.send_approval_wire(&to, w) {
                log(&format!("approval {id}: not sent to {}", to.fmt_short()));
            }
        }
        log(&format!("approval {id} for {}: asked {}", ask.key, names(&sent).join(", ")));
        let left = Duration::from_millis(u64::try_from(deadline - util::now_ms()).unwrap_or(0));
        let out = match tokio::time::timeout(self.gate_wait(left), &mut rx).await {
            Ok(Ok(d)) => d,
            Ok(Err(_)) => Decided::Failed("the request was dropped".into()),
            Err(_) => {
                let gone = self.approvals.lock().unwrap().outbound.remove(&id);
                match gone {
                    Some(o) => {
                        let r = &o.request.body;
                        self.record_now(&RecordBody::Timeout {}, Refs::call(&r.id, &r.session, &r.tool_use_id), None);
                        self.approval_settle(&id, &o.sent, None, "timed out");
                        Decided::TimedOut { request: id, asked: names(&o.sent) }
                    }
                    // Decided as the time ran out.
                    None => rx.try_recv().unwrap_or_else(|_| Decided::Failed("the request was dropped".into())),
                }
            }
        };
        guard.done = true;
        out
    }

    /// What is wrong with answer `a` from `peer` to the waiting request `o`, if anything.
    #[allow(clippy::too_many_arguments)]
    fn answer_fault(
        &self,
        team: &TeamState,
        domain: &str,
        o: &Outbound,
        peer: EndpointId,
        a: &Signed<ApprovalAnswer>,
        proof: Option<&crate::passkey::Proof>,
        now: i64,
    ) -> Option<String> {
        let b = &a.body;
        if a.by != peer {
            return Some("it came from another machine than the one that signed it".into());
        }
        if !(team.is_active(&a.by) && team.member(&a.by).is_some_and(|m| m.person == b.approver)) {
            return Some("it is not signed by an active machine of the approver".into());
        }
        if !o.handed && self.drives(&o.sref.session, &b.approver) {
            return Some("the approver drives this session now".into());
        }
        if !o.sent.iter().any(|s| s.person == b.approver && s.endpoint == a.by) {
            return Some("the request was not sent to that machine".into());
        }
        if let Err(why) = approval::check_answer(domain, &o.request.body, a, now) {
            return Some(why);
        }
        if o.hash != b.hash {
            return Some("its hash is not the request's".into());
        }
        if !self.may_use_under(&b.approver, &a.by, Right::Approve, &o.sref, now, &b.grant) {
            return Some("the grant it names does not give its approver approve over this session now".into());
        }
        if let Some(why) = self.passkey_answer_fault(team, &o.request.body, &o.input, a, proof, now) {
            return Some(why);
        }
        None
    }

    /// An answer from `peer`: the first valid one for a waiting request decides it, once. Anything else is rejected
    /// (and recorded, up to `MAX_REJECTED_ROWS` per request), and the request stays waiting.
    pub fn take_approval_answer(&self, peer: EndpointId, a: Signed<ApprovalAnswer>) -> Result<(), String> {
        self.take_approval_answer_with(peer, a, None)
    }

    /// `take_approval_answer`, with the passkey confirmation that came beside the answer, if any.
    pub fn take_approval_answer_with(
        &self,
        peer: EndpointId,
        a: Signed<ApprovalAnswer>,
        proof: Option<crate::passkey::Proof>,
    ) -> Result<(), String> {
        let Some(team) = self.team_state() else { return Err("this machine is in no team".into()) };
        let domain = grant::domain(&team);
        let now = util::now_ms();
        let id = a.body.request.clone();
        let mut ap = self.approvals.lock().unwrap();
        let Some(o) = ap.outbound.get(&id) else {
            let (used, earlier) = {
                let g = self.inner.lock().unwrap();
                (g.store.approval_used(&id).unwrap_or(false), g.store.record_for_request(&id).unwrap_or_default())
            };
            let asked_here = earlier.iter().any(|r| r.kind == "request");
            let why = if used {
                "the request was answered already: an answer is used once"
            } else if asked_here {
                "the request no longer waits here: it was settled, or this daemon stopped while it waited"
            } else {
                "no request of that id waits here"
            };
            // An answer to a request this machine asked and that no longer waits (a copy, a replay, or an answer
            // that came after a restart): recorded against that request when its signer sent it, up to
            // `MAX_REJECTED_ROWS` rows.
            let rejected = earlier.iter().filter(|r| r.kind == "answer_rejected").count();
            if a.by == peer
                && a.verify(&domain, ANSWER_KIND)
                && rejected < MAX_REJECTED_ROWS as usize
                && let Some(asked) = earlier.iter().find(|r| r.kind == "request")
            {
                let row = RecordBody::AnswerRejected { from: peer, why: why.into(), answer: Some(a.clone()) };
                let refs = Refs { request: Some(&id), session: asked.session.as_deref(), call: asked.call.as_deref() };
                self.record_now(&row, refs, None);
            }
            log(&format!("approval answer from {} rejected: {why}", peer.fmt_short()));
            return Err(why.into());
        };
        let fault = self.answer_fault(&team, &domain, o, peer, &a, proof.as_ref(), now);
        let fault = match fault {
            Some(why) => Some(why),
            None => {
                let o = ap.outbound.remove(&id).expect("it waits");
                let r = &o.request.body;
                let refs = Refs::call(&r.id, &r.session, &r.tool_use_id);
                let written = {
                    let mut g = self.inner.lock().unwrap();
                    self.evidence(&g, &a.body.grant, &a.by).and_then(|evidence| {
                        let passkey = self.passkey_seen(&team, &a, proof.as_ref());
                        let row = RecordBody::Answer { answer: a.clone(), decided_at: now, evidence, passkey };
                        self.record(&mut g, &domain, &row, refs, Some(&id))
                    })
                };
                match written {
                    Ok(Some(_)) => {
                        let b = &a.body;
                        let (d, said) = match b.decision {
                            Decision::Allow => (
                                Decided::Allowed {
                                    request: id.clone(),
                                    approver: b.approver.clone(),
                                    grant: b.grant.clone(),
                                },
                                format!("allowed by {}", b.approver),
                            ),
                            Decision::Refuse => (
                                Decided::Refused {
                                    request: id.clone(),
                                    approver: b.approver.clone(),
                                    note: b.note.clone(),
                                },
                                format!("refused by {}", b.approver),
                            ),
                        };
                        drop(ap);
                        log(&format!("approval {id}: {said}"));
                        self.approval_settle(&id, &o.sent, Some(a.by), &said);
                        let _ = o.tx.send(d);
                        return Ok(());
                    }
                    Ok(None) => {
                        ap.outbound.insert(id.clone(), o);
                        Some("the request was answered already: an answer is used once".into())
                    }
                    Err(e) => {
                        ap.outbound.insert(id.clone(), o);
                        Some(format!("the answer could not be recorded: {e:#}"))
                    }
                }
            }
        };
        let why = fault.expect("a fault");
        if let Some(o) = ap.outbound.get_mut(&id)
            && o.rejected < MAX_REJECTED_ROWS
        {
            o.rejected += 1;
            // The approver's machine hears why, and the request waits there again: an answer that a person gave in
            // good faith (a passkey binding that has not reached this computer yet) is not lost in silence.
            if o.sent.iter().any(|s| s.endpoint == peer) {
                let outcome = format!("{}{}", super::approver::NOT_TAKEN, util::one_line(&why, 300));
                self.send_approval_wire(&peer, Wire::ApprovalSettled { request: id.clone(), outcome });
            }
            let r = &o.request.body;
            let row = RecordBody::AnswerRejected {
                from: peer,
                why: why.clone(),
                answer: a.verify(&domain, ANSWER_KIND).then(|| a.clone()),
            };
            self.record_now(&row, Refs::call(&r.id, &r.session, &r.tool_use_id), None);
        }
        log(&format!("approval answer from {} for {id} rejected: {why}", peer.fmt_short()));
        Err(why)
    }

    /// What an approver's machine said of a request it was sent: `queued`, `busy` (its queue is full) or `refused`. Once
    /// every machine asked is busy or refused, the request is decided so.
    pub fn take_approval_received(&self, peer: EndpointId, request: String, state: String) {
        let mut ap = self.approvals.lock().unwrap();
        let Some(o) = ap.outbound.get_mut(&request) else { return };
        if !o.sent.iter().any(|s| s.endpoint == peer) {
            return;
        }
        match state.as_str() {
            "busy" => o.busy.insert(peer),
            "refused" => o.refused.insert(peer),
            _ => return,
        };
        if !o.sent.iter().all(|s| o.busy.contains(&s.endpoint) || o.refused.contains(&s.endpoint)) {
            return;
        }
        let o = ap.outbound.remove(&request).expect("it waits");
        let r = &o.request.body;
        let refs = Refs::call(&r.id, &r.session, &r.tool_use_id);
        let d = if o.refused.is_empty() {
            self.record_now(&RecordBody::Busy {}, refs, None);
            Decided::Busy { request: request.clone() }
        } else {
            let why = format!("the machines of {} turned the request away", names(&o.sent).join(", "));
            self.record_now(&RecordBody::NoApprover { why: why.clone() }, refs, None);
            Decided::NoApprover { request: request.clone(), why }
        };
        drop(ap);
        let _ = o.tx.send(d);
    }

    /// The approval frames `peer` should get when it first says on a link that it takes them: the requests from here that
    /// still wait for its person, if they may still answer. The ask, or the answer to it, may have gone into the link
    /// before this one as that machine slept or its Huddle restarted; a machine that has the request already keeps it,
    /// and one that answered it sends its answer again (`take_approval_ask`).
    pub fn approval_sync_for(&self, peer: &EndpointId) -> Vec<Wire> {
        let now = util::now_ms();
        let waiting: Vec<(SessionRef, bool, Sent, Wire)> = {
            let ap = self.approvals.lock().unwrap();
            ap.outbound
                .values()
                .filter(|o| now < o.request.body.deadline && !o.busy.contains(peer) && !o.refused.contains(peer))
                .filter_map(|o| {
                    let s = o.sent.iter().find(|s| s.endpoint == *peer)?;
                    Some((o.sref.clone(), o.handed, s.clone(), o.frame(s)))
                })
                .collect()
        };
        waiting
            .into_iter()
            .filter(|(sref, handed, s, _)| {
                self.may_use(&s.person, peer, Right::Approve, sref, now).as_ref() == Some(&s.grant)
                    && (*handed || !self.drives(&sref.session, &s.person))
            })
            .map(|(.., w)| w)
            .collect()
    }

    /// Whom a request of each session here waits for now, and until when: the people it was asked of (and those it could
    /// not reach), told to the session's teammates in its presence so that each of them sees that it waits. By the
    /// session's activity id; read before `inner` is locked, since an answer that comes takes `approvals`, then `inner`.
    pub(super) fn approval_waits(&self) -> HashMap<String, crate::proto::SessionWaits> {
        let ap = self.approvals.lock().unwrap();
        let mut all: HashMap<String, crate::proto::SessionWaits> = HashMap::new();
        for o in ap.outbound.values() {
            let r = &o.request.body;
            if all.get(&r.session).is_some_and(|w| w.until <= r.deadline) {
                continue;
            }
            let mut people = names(&o.sent);
            people.extend(o.unsent.iter().filter(|p| !people.contains(p)).cloned().collect::<Vec<_>>());
            all.insert(r.session.clone(), crate::proto::SessionWaits { people, until: r.deadline });
        }
        all
    }

    /// The requests waiting for this person's answer, earliest deadline first, and this machine's requests waiting for
    /// a teammate's.
    pub(super) fn approvals_list(&self) -> ApprovalsList {
        let team = self.team_state();
        let machine = |e: &EndpointId| {
            team.as_ref().and_then(|t| t.member(e)).map_or_else(|| e.fmt_short().to_string(), |m| m.machine.clone())
        };
        let opens = |id: &str| self.approval_opens(id);
        let ap = self.approvals.lock().unwrap();
        let mut inbound: Vec<InboundInfo> = ap
            .inbound
            .values()
            .map(|i| {
                let r = &i.request.body;
                InboundInfo {
                    id: r.id.clone(),
                    owner: r.owner.clone(),
                    machine: machine(&r.origin),
                    agent: r.agent.clone(),
                    label: util::one_line(&r.label, 64),
                    tool: r.tool.clone(),
                    summary: summary(&r.tool, &i.input),
                    whole: whole(&r.tool, &i.input),
                    deadline: r.deadline,
                    opens: opens(&r.id),
                    session: r.session.clone(),
                    driver: i.driver.clone(),
                }
            })
            .collect();
        inbound.sort_by_key(|i| (i.deadline, i.id.clone()));
        let mut outbound: Vec<OutboundInfo> = ap
            .outbound
            .values()
            .map(|o| {
                let r = &o.request.body;
                OutboundInfo {
                    id: r.id.clone(),
                    label: util::one_line(&r.label, 64),
                    tool: r.tool.clone(),
                    summary: summary(&r.tool, &o.input),
                    whole: whole(&r.tool, &o.input),
                    asked: names(&o.sent),
                    unreached: o.unsent.iter().filter(|p| !names(&o.sent).contains(p)).cloned().collect(),
                    session: r.session.clone(),
                    created_at: r.created_at,
                    deadline: r.deadline,
                }
            })
            .collect();
        outbound.sort_by_key(|o| (o.created_at, o.id.clone()));
        ApprovalsList { inbound, outbound }
    }
}

#[cfg(test)]
pub(super) mod tests {
    use super::*;
    use crate::{
        approval::{GENESIS, RecordRow},
        config::Config,
        grant::GrantRevoke,
        project::Change,
    };
    use iroh::SecretKey;
    use serde_json::json;

    /// alex's laptop (`a`, the gate) and bob's xps (`b`, an approver), two daemons in one team, with carol's air and
    /// bob's tablet; project api lists acme/api with all of them. alex gave bob approve over every session in api
    /// before the tablet joined, so only the xps is pinned.
    pub(in super::super) struct World {
        pub a: Arc<Daemon>,
        pub b: Arc<Daemon>,
        pub air: SecretKey,
        pub tablet: SecretKey,
        pub grant: String,
        pub project: String,
    }

    pub(in super::super) fn world() -> World {
        world_with(true)
    }

    pub(in super::super) fn world_with(grant: bool) -> World {
        world_cfg(grant, Config { person: Some("alex".into()), ..Default::default() })
    }

    /// `world_with`, alex's daemon running with `cfg`.
    pub(in super::super) fn world_cfg(grant: bool, cfg: Config) -> World {
        let a = Arc::new(super::super::test_daemon(cfg));
        let b = Arc::new(super::super::test_daemon(Config { person: Some("bob".into()), ..Default::default() }));
        let (air, tablet) = (SecretKey::generate(), SecretKey::generate());
        let mut team = TeamState::found("acme", &a.person, &a.machine, &a.key);
        team.put_member(&a.key, b.key.public(), "bob", "xps", true);
        team.put_member(&a.key, air.public(), "carol", "air", true);
        let project = team.project_create(&a.key, "api", &["acme/api".into()]).unwrap();
        let add = Change { add: vec!["bob".into(), "carol".into()], ..Default::default() };
        team.project_change(&a.key, "api", &add).unwrap();
        a.inner.lock().unwrap().team = Some(team.clone());
        b.inner.lock().unwrap().team = Some(team);
        a.verified_in_person("bob", &a.verify_code("bob").unwrap().digest).unwrap();
        let id = if grant { a.give_confirmed("bob", Right::Approve, None, Some("api")) } else { String::new() };
        // bob's tablet joins after the grant: in the project, but not pinned.
        let mut team = a.team_state().unwrap();
        team.put_member(&a.key, tablet.public(), "bob", "tablet", true);
        team.project_change(&a.key, "api", &Change { add: vec!["bob".into()], ..Default::default() }).unwrap();
        a.inner.lock().unwrap().team = Some(team.clone());
        b.inner.lock().unwrap().team = Some(team.clone());
        if grant {
            let signed = a.inner.lock().unwrap().store.grant(&grant::domain(&team), &id).unwrap().unwrap().0;
            b.take_grant(a.key.public(), signed, None);
        }
        let links = |peers: Vec<EndpointId>| {
            Some(super::super::watchfull::FakeNet {
                links: peers.into_iter().enumerate().map(|(i, p)| (p, i as u64 + 1)).collect(),
                ..Default::default()
            })
        };
        *a.fake_content.lock().unwrap() = links(vec![b.key.public(), air.public(), tablet.public()]);
        *b.fake_content.lock().unwrap() = links(vec![a.key.public()]);
        World { a, b, air, tablet, grant: id, project }
    }

    impl World {
        pub fn sref(&self) -> SessionRef {
            SessionRef { session: "01J0000000000000000000SESS".into(), repo: Some("acme/api".into()) }
        }

        pub fn ask(&self) -> Ask {
            Ask {
                key: "claude-code:s1".into(),
                sref: self.sref(),
                label: "api-claude".into(),
                agent: "claude-code".into(),
                subagent: None,
                mode: "default".into(),
                tool: "Bash".into(),
                tool_use_id: "toolu_01".into(),
                cwd: "/work/api".into(),
                input: approval::canonical_json(&json!({"command": "rm -rf build", "description": "clean"})),
                project: self.project.clone(),
                rule: "class:shell".into(),
                policy_hash: "0".repeat(64),
                approvers: Vec::new(),
                wait_ms: 300_000,
                context: None,
            }
        }
    }

    /// Frames `d` sent since last time, taken out.
    pub(in super::super) fn sent(d: &Daemon) -> Vec<(EndpointId, Wire)> {
        std::mem::take(&mut d.fake_content.lock().unwrap().as_mut().unwrap().sent)
    }

    pub(in super::super) fn rows(d: &Daemon) -> Vec<RecordRow> {
        d.inner.lock().unwrap().store.record_rows(1, 1000).unwrap()
    }

    pub(in super::super) fn kinds(d: &Daemon) -> Vec<String> {
        rows(d).into_iter().map(|r| r.kind).collect()
    }

    /// Starts `ask` on the gate, and runs it until it waits: the decision's handle, and the asks it sent.
    pub(in super::super) async fn start(
        d: &Arc<Daemon>,
        ask: Ask,
    ) -> (tokio::task::JoinHandle<Decided>, Vec<(EndpointId, Wire)>) {
        let this = d.clone();
        let h = tokio::spawn(async move { this.request_approval(ask).await });
        for _ in 0..50 {
            tokio::task::yield_now().await;
            if h.is_finished() || !d.approvals.lock().unwrap().outbound.is_empty() {
                break;
            }
        }
        (h, sent(d))
    }

    /// The request in an ask frame.
    pub(in super::super) fn asked(w: &Wire) -> (Signed<ApprovalRequest>, String, String) {
        match w {
            Wire::ApprovalAsk { request, grant, input, .. } => ((**request).clone(), grant.clone(), input.clone()),
            other => panic!("not an ask: {other:?}"),
        }
    }

    /// An answer to `r` as `by` (bob's) would sign it.
    pub(in super::super) fn answer(
        w: &World,
        r: &ApprovalRequest,
        by: &SecretKey,
        decision: Decision,
    ) -> Signed<ApprovalAnswer> {
        let domain = grant::domain(&w.a.team_state().unwrap());
        let body = ApprovalAnswer {
            v: 1,
            request: r.id.clone(),
            hash: approval::request_hash(&domain, r),
            nonce: r.nonce.clone(),
            owner: r.owner.clone(),
            origin: r.origin,
            session: r.session.clone(),
            grant: w.grant.clone(),
            approver: "bob".into(),
            decision,
            note: "looks fine".into(),
            at: util::now_ms(),
            expires_at: r.deadline,
        };
        Signed::new(body, by, &domain, ANSWER_KIND)
    }

    pub(in super::super) fn b_key(w: &World) -> SecretKey {
        w.b.key.clone()
    }

    #[tokio::test]
    async fn a_request_goes_only_to_machines_may_use_passes() {
        let w = world();
        let (h, frames) = start(&w.a, w.ask()).await;
        // bob's xps only: not carol's air (in the project, no grant), nor bob's tablet (not pinned).
        assert_eq!(frames.len(), 1, "{frames:?}");
        assert_eq!(frames[0].0, w.b.key.public());
        let (req, grant, input) = asked(&frames[0].1);
        assert_eq!(grant, w.grant);
        assert_eq!(input, w.ask().input);
        let domain = grant::domain(&w.a.team_state().unwrap());
        assert!(req.verify(&domain, REQUEST_KIND));
        assert_eq!(approval::well_formed_request(&req, &input), Ok(()));
        assert_eq!((req.body.owner.as_str(), req.body.origin), ("alex", w.a.key.public()));
        // The request row lists whom it went to.
        let row = &rows(&w.a)[0];
        assert_eq!((row.kind.as_str(), row.request.as_deref()), ("request", Some(req.body.id.as_str())));
        assert_eq!((row.session.as_deref(), row.call.as_deref()), (Some(w.sref().session.as_str()), Some("toolu_01")));
        assert_eq!(row.prev, GENESIS);
        let body: RecordBody = serde_json::from_str(&row.body).unwrap();
        assert!(matches!(&body, RecordBody::Request { sent, .. } if sent.len() == 1 && sent[0].person == "bob"));
        h.abort();
        // Approvers named in the policy: bob not among them, so nobody.
        let ask = Ask { approvers: vec!["carol".into()], ..w.ask() };
        let (h, frames) = start(&w.a, ask).await;
        assert!(frames.iter().all(|(_, f)| !matches!(f, Wire::ApprovalAsk { .. })), "{frames:?}");
        assert!(matches!(h.await.unwrap(), Decided::NoApprover { .. }));
    }

    #[tokio::test]
    async fn no_grant_decides_no_approver_at_once_and_sends_nothing() {
        let w = world_with(false);
        let (h, frames) = start(&w.a, w.ask()).await;
        assert!(frames.is_empty(), "{frames:?}");
        let d = h.await.unwrap();
        assert!(
            matches!(&d, Decided::NoApprover { why, .. } if why == "no teammate holds a live approve grant for this session"),
            "{d:?}"
        );
        assert_eq!(kinds(&w.a), ["request", "no_approver"]);
        let body: RecordBody = serde_json::from_str(&rows(&w.a)[0].body).unwrap();
        assert!(matches!(body, RecordBody::Request { sent, unsent, .. } if sent.is_empty() && unsent.is_empty()));
    }

    #[tokio::test]
    async fn grantee_offline_decides_no_approver_with_names() {
        let w = world();
        w.a.fake_content.lock().unwrap().as_mut().unwrap().links.remove(&w.b.key.public());
        let (h, frames) = start(&w.a, w.ask()).await;
        assert!(frames.is_empty());
        let d = h.await.unwrap();
        assert!(
            matches!(&d, Decided::NoApprover { why, .. } if why == "bob may approve it, but none of their machines is connected"),
            "{d:?}"
        );
        let body: RecordBody = serde_json::from_str(&rows(&w.a)[0].body).unwrap();
        assert!(
            matches!(&body, RecordBody::Request { unsent, .. } if unsent == &[("bob".to_string(), "xps is not connected".to_string())])
        );
        // Connected, but running a Huddle from before approvals: said so.
        w.a.fake_content.lock().unwrap().as_mut().unwrap().older.insert(w.b.key.public());
        let (h, _) = start(&w.a, w.ask()).await;
        let d = h.await.unwrap();
        assert!(
            matches!(&d, Decided::NoApprover { why, .. } if why.contains("runs a Huddle older than approvals")),
            "{d:?}"
        );
        let body: RecordBody =
            serde_json::from_str(&rows(&w.a).iter().rev().find(|r| r.kind == "request").unwrap().body).unwrap();
        assert!(
            matches!(&body, RecordBody::Request { unsent, .. } if unsent == &[("bob".to_string(), "xps is connected, but its Huddle is older than approvals".to_string())]),
            "{body:?}"
        );
    }

    #[tokio::test]
    async fn the_first_valid_answer_wins_and_a_second_copy_is_rejected_as_used() {
        let w = world();
        let (h, frames) = start(&w.a, w.ask()).await;
        let (req, ..) = asked(&frames[0].1);
        let a = answer(&w, &req.body, &b_key(&w), Decision::Allow);
        assert_eq!(w.a.take_approval_answer(w.b.key.public(), a.clone()), Ok(()));
        let d = h.await.unwrap();
        assert_eq!(
            d,
            Decided::Allowed { request: req.body.id.clone(), approver: "bob".into(), grant: w.grant.clone() }
        );
        assert_eq!(kinds(&w.a), ["request", "answer"]);
        // The answer row carries what checks it offline.
        let body: RecordBody = serde_json::from_str(&rows(&w.a)[1].body).unwrap();
        let RecordBody::Answer { answer: got, evidence, .. } = body else { panic!("not an answer row") };
        assert_eq!(got, a);
        assert_eq!(evidence.grant.body.id, w.grant);
        assert_eq!(evidence.approver_entry.body.endpoint, w.b.key.public());
        assert_eq!(evidence.gate_entry.body.endpoint, w.a.key.public());
        assert!(evidence.admissions.iter().any(|m| m.body.endpoint == w.b.key.public()));
        assert!(evidence.project.is_some());
        // The same answer again: used.
        let e = w.a.take_approval_answer(w.b.key.public(), a).unwrap_err();
        assert!(e.contains("answered already"), "{e}");
        assert!(w.a.inner.lock().unwrap().store.approval_used(&req.body.id).unwrap());
        // Recorded against the request it names.
        let last = rows(&w.a).last().unwrap().clone();
        assert_eq!((last.kind.as_str(), last.request.as_deref()), ("answer_rejected", Some(req.body.id.as_str())));
        assert_eq!(last.call.as_deref(), Some("toolu_01"));
        // A refusal carries the note.
        let (h, frames) = start(&w.a, w.ask()).await;
        let (req, ..) = asked(&frames[0].1);
        assert_eq!(
            w.a.take_approval_answer(w.b.key.public(), answer(&w, &req.body, &b_key(&w), Decision::Refuse)),
            Ok(())
        );
        assert!(
            matches!(h.await.unwrap(), Decided::Refused { note, approver, .. } if note == "looks fine" && approver == "bob")
        );
    }

    #[tokio::test]
    async fn an_answer_for_another_request_or_hash_is_rejected() {
        let w = world();
        let (h, frames) = start(&w.a, w.ask()).await;
        let (req, ..) = asked(&frames[0].1);
        let domain = grant::domain(&w.a.team_state().unwrap());
        let mut wrong = answer(&w, &req.body, &b_key(&w), Decision::Allow).body;
        wrong.hash = "0".repeat(64);
        let wrong = Signed::new(wrong, &w.b.key, &domain, ANSWER_KIND);
        assert!(w.a.take_approval_answer(w.b.key.public(), wrong).unwrap_err().contains("hash"));
        // For a request that does not wait here.
        let other = ApprovalRequest { id: ulid::Ulid::generate().to_string(), ..req.body.clone() };
        let e =
            w.a.take_approval_answer(w.b.key.public(), answer(&w, &other, &b_key(&w), Decision::Allow)).unwrap_err();
        assert!(e.contains("no request of that id"), "{e}");
        // The request still waits, and the rejection is recorded with the answer, whose signature held.
        assert!(!h.is_finished());
        assert_eq!(kinds(&w.a), ["request", "answer_rejected"]);
        let body: RecordBody = serde_json::from_str(&rows(&w.a)[1].body).unwrap();
        assert!(matches!(body, RecordBody::AnswerRejected { answer: Some(_), from, .. } if from == w.b.key.public()));
        assert_eq!(
            w.a.take_approval_answer(w.b.key.public(), answer(&w, &req.body, &b_key(&w), Decision::Allow)),
            Ok(())
        );
        assert!(matches!(h.await.unwrap(), Decided::Allowed { .. }));
        // At most MAX_REJECTED_ROWS rows per request.
        let (h, frames) = start(&w.a, w.ask()).await;
        // The newest ask: the rejections above told bob, before it, that his answers were not taken.
        let (req, ..) = asked(&frames.iter().rev().find(|f| matches!(f.1, Wire::ApprovalAsk { .. })).unwrap().1);
        let before = rows(&w.a).len();
        for _ in 0..MAX_REJECTED_ROWS + 3 {
            let mut bad = answer(&w, &req.body, &b_key(&w), Decision::Allow);
            bad.sig = "00".repeat(64);
            assert!(w.a.take_approval_answer(w.b.key.public(), bad).is_err());
        }
        assert_eq!(rows(&w.a).len() - before, MAX_REJECTED_ROWS as usize);
        h.abort();
    }

    #[tokio::test]
    async fn an_answer_from_a_machine_not_asked_is_rejected() {
        let w = world();
        let (h, frames) = start(&w.a, w.ask()).await;
        let (req, ..) = asked(&frames[0].1);
        // bob's tablet, which was not asked.
        let a = answer(&w, &req.body, &w.tablet, Decision::Allow);
        assert!(w.a.take_approval_answer(w.tablet.public(), a).unwrap_err().contains("not sent to that machine"));
        // carol's air, signing as bob.
        let a = answer(&w, &req.body, &w.air, Decision::Allow);
        assert!(w.a.take_approval_answer(w.air.public(), a).unwrap_err().contains("not signed by an active machine"));
        // bob's answer, passed on by carol's air.
        let a = answer(&w, &req.body, &b_key(&w), Decision::Allow);
        assert!(w.a.take_approval_answer(w.air.public(), a).unwrap_err().contains("another machine"));
        assert!(!h.is_finished());
        h.abort();
    }

    #[tokio::test]
    async fn an_answer_after_revoke_or_expiry_is_rejected() {
        let w = world();
        let (h, frames) = start(&w.a, w.ask()).await;
        let (req, ..) = asked(&frames[0].1);
        let domain = grant::domain(&w.a.team_state().unwrap());
        let r = GrantRevoke { v: 1, grant: w.grant.clone(), person: "bob".into(), at: util::now_ms() };
        w.a.take_revoke(w.b.key.public(), Signed::new(r, &w.b.key, &domain, grant::REVOKE_KIND));
        let e =
            w.a.take_approval_answer(w.b.key.public(), answer(&w, &req.body, &b_key(&w), Decision::Allow)).unwrap_err();
        assert!(e.contains("does not give"), "{e}");
        assert!(!h.is_finished());
        h.abort();
        // Expiry: `may_use_under` is judged at the answer's arrival, on this machine's clock.
        let w = world();
        let now = util::now_ms();
        let xps = w.b.key.public();
        assert!(w.a.may_use_under("bob", &xps, Right::Approve, &w.sref(), now, &w.grant));
        assert!(!w.a.may_use_under("bob", &xps, Right::Approve, &w.sref(), now + 2 * 3_600_000, &w.grant));
        // Only the grant it names counts.
        assert!(!w.a.may_use_under("bob", &xps, Right::Approve, &w.sref(), now, &ulid::Ulid::generate().to_string()));
    }

    #[tokio::test]
    async fn an_answer_signed_by_a_removed_machine_is_rejected() {
        let w = world();
        let (h, frames) = start(&w.a, w.ask()).await;
        let (req, ..) = asked(&frames[0].1);
        {
            let mut g = w.a.inner.lock().unwrap();
            let team = g.team.as_mut().unwrap();
            team.put_member(&w.a.key, w.b.key.public(), "bob", "xps", false);
        }
        let e =
            w.a.take_approval_answer(w.b.key.public(), answer(&w, &req.body, &b_key(&w), Decision::Allow)).unwrap_err();
        assert!(e.contains("not signed by an active machine"), "{e}");
        h.abort();
    }

    #[tokio::test]
    async fn timeout_decides_timed_out_records_and_settles() {
        let w = world();
        *w.a.fake_gate_wait.lock().unwrap() = Some(Duration::from_millis(20));
        let (h, frames) = start(&w.a, w.ask()).await;
        let (req, ..) = asked(&frames[0].1);
        let d = h.await.unwrap();
        assert_eq!(d, Decided::TimedOut { request: req.body.id.clone(), asked: vec!["bob".into()] });
        assert_eq!(kinds(&w.a), ["request", "timeout"]);
        let settled = sent(&w.a);
        assert!(
            matches!(settled.as_slice(), [(p, Wire::ApprovalSettled { request, outcome })]
                if *p == w.b.key.public() && *request == req.body.id && outcome == "timed out"),
            "{settled:?}"
        );
        assert!(w.a.approvals.lock().unwrap().outbound.is_empty());
        // An answer after it is turned away.
        assert!(
            w.a.take_approval_answer(w.b.key.public(), answer(&w, &req.body, &b_key(&w), Decision::Allow)).is_err()
        );
    }

    #[tokio::test]
    async fn dropping_the_wait_records_withdrawn_and_settles() {
        let w = world();
        let (h, frames) = start(&w.a, w.ask()).await;
        let (req, ..) = asked(&frames[0].1);
        h.abort();
        let _ = h.await;
        assert_eq!(kinds(&w.a), ["request", "withdrawn"]);
        let settled = sent(&w.a);
        assert!(
            matches!(settled.as_slice(), [(_, Wire::ApprovalSettled { outcome, .. })] if outcome == "withdrawn"),
            "{settled:?}"
        );
        assert!(w.a.approvals.lock().unwrap().outbound.is_empty());
        assert!(
            w.a.take_approval_answer(w.b.key.public(), answer(&w, &req.body, &b_key(&w), Decision::Allow)).is_err()
        );
    }

    #[tokio::test]
    async fn all_targets_busy_decides_busy() {
        let w = world();
        let (h, frames) = start(&w.a, w.ask()).await;
        let (req, ..) = asked(&frames[0].1);
        // From a machine not asked: nothing.
        w.a.take_approval_received(w.air.public(), req.body.id.clone(), "busy".into());
        w.a.take_approval_received(w.b.key.public(), req.body.id.clone(), "queued".into());
        assert!(!w.a.approvals.lock().unwrap().outbound.is_empty());
        w.a.take_approval_received(w.b.key.public(), req.body.id.clone(), "busy".into());
        assert_eq!(h.await.unwrap(), Decided::Busy { request: req.body.id.clone() });
        assert_eq!(kinds(&w.a), ["request", "busy"]);
    }

    #[test]
    fn approval_used_survives_reopening_the_store() {
        let path = std::env::temp_dir().join(format!("huddle-approval-{}.sqlite", ulid::Ulid::generate()));
        let inbox = std::env::temp_dir().join(format!("huddle-inbox-{}", ulid::Ulid::generate()));
        let id = ulid::Ulid::generate().to_string();
        let row = |seq: u64| RecordRow {
            seq,
            team: "t".into(),
            kind: "answer".into(),
            at: 1,
            request: Some(id.clone()),
            session: None,
            call: None,
            body: "{}".into(),
            prev: GENESIS.into(),
            hash: "h".into(),
            sig: "s".into(),
        };
        {
            let store = crate::store::Store::open(&path, inbox.clone()).unwrap();
            assert!(store.record_insert(&row(1), Some(&id)).unwrap());
        }
        let store = crate::store::Store::open(&path, inbox).unwrap();
        assert!(store.approval_used(&id).unwrap());
        assert!(!store.record_insert(&row(2), Some(&id)).unwrap());
        assert_eq!(store.record_rows(1, 10).unwrap().len(), 1);
        drop(store);
        for ext in ["", "-wal", "-shm"] {
            let _ = std::fs::remove_file(format!("{}{ext}", path.display()));
        }
    }

    /// The gate's daemon stops while a request waits, and bob allows it afterwards: the next start writes the request
    /// off as abandoned, the late answer is an `answer_rejected` row, and the records agree.
    #[tokio::test]
    async fn a_request_waiting_when_the_daemon_stopped_is_written_off_and_a_late_answer_kept() {
        let w = world();
        let (h, frames) = start(&w.a, w.ask()).await;
        let (req, grant, input) = asked(&frames[0].1);
        let id = req.body.id.clone();
        w.b.take_approval_ask(w.a.key.public(), req, grant, input, None, None);
        // As a crash: the waiting map is gone, and no row is written.
        w.a.approvals.lock().unwrap().outbound.clear();
        h.abort();
        let _ = h.await;
        assert_eq!(kinds(&w.a).last().map(String::as_str), Some("request"));
        w.a.approvals_recover();
        let last = rows(&w.a).last().unwrap().clone();
        assert_eq!((last.kind.as_str(), last.request.as_deref()), ("withdrawn", Some(id.as_str())));
        assert!(last.body.contains("abandoned"));
        // Only once.
        w.a.approvals_recover();
        assert_eq!(kinds(&w.a).iter().filter(|k| *k == "withdrawn").count(), 1);
        w.b.answer_approval(&id, Decision::Allow, "").unwrap();
        let ans = sent(&w.b)
            .into_iter()
            .find_map(|(_, f)| match f {
                Wire::ApprovalAnswer { answer, .. } => Some(*answer),
                _ => None,
            })
            .unwrap();
        assert!(w.a.take_approval_answer(w.b.key.public(), ans).unwrap_err().contains("stopped while it waited"));
        assert_eq!(kinds(&w.a).last().map(String::as_str), Some("answer_rejected"));
        let (ga, ap) = (w.a.approval_export(false).unwrap(), w.b.approval_export(false).unwrap());
        let r = approval::verify_bundle(
            &ga,
            &approval::VerifyOpts { witnesses: vec![ap], ..Default::default() },
            ga.exported_at,
        );
        assert!(!r.failures.iter().any(|f| f.check == "witness"), "{r:#?}");
        assert_eq!(r.counts.withdrawn, 1);
    }
}
