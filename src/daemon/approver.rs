//! Named-person approval, the approver's side: a request from a teammate's gate is kept in a bounded inbox only if it is
//! well formed, signed by the session owner's active machine, and asked under an approve grant from that owner that
//! this machine holds live for this person. The person answers in a window this daemon shows (`confirm`): allowing
//! needs the code the terminal shows, refusing does not. The answer is signed by this machine's key, bound to the
//! request's hash, and sent back to the gate machine only; the approver's own rows are the witness copy.

use super::{
    Daemon,
    confirm::{ApprovalText, CONFIRM_SECS},
    log,
    record::Refs,
};
use crate::{
    CLI,
    approval::{
        self, ANSWER_KIND, ApprovalAnswer, ApprovalRequest, Decision, MAX_INBOX, MAX_INBOX_PER_ORIGIN, MAX_SHOWN_CHARS,
        REQUEST_KIND, RecordBody,
    },
    grant::{self, Right},
    net::Wire,
    proto::ApprovalOpened,
    render::hhmmss,
    team::{Signed, TeamState},
    util,
};
use anyhow::{Result, anyhow, bail};
use iroh::EndpointId;
use std::{sync::Arc, time::Duration};

/// How often requests whose deadline passed leave the inbox.
const TICK: Duration = Duration::from_secs(5);

/// What one gate machine may make this machine take: asks a minute, and bytes of input an hour. Past either, an ask
/// is answered `busy`. Policy choices, not measurements.
pub(super) const ASKS_PER_MINUTE: usize = 20;
pub(super) const INPUT_BYTES_PER_HOUR: usize = 4 * 1024 * 1024;
/// At most one `queue_full` row, and one notification, per gate machine in this long (ms).
pub(super) const QUIET_MS: i64 = 60_000;

/// What one gate machine asked of this one lately.
#[derive(Debug, Default)]
pub(super) struct Asked {
    /// (when, input bytes) of each ask taken in the last hour.
    taken: std::collections::VecDeque<(i64, usize)>,
    full_row_at: Option<i64>,
}

impl Asked {
    /// Whether one more ask of `bytes` fits, at `now`.
    fn fits(&mut self, now: i64, bytes: usize) -> bool {
        while self.taken.front().is_some_and(|(at, _)| now - at >= 3_600_000) {
            self.taken.pop_front();
        }
        let last_minute = self.taken.iter().filter(|(at, _)| now - at < 60_000).count();
        let hour_bytes: usize = self.taken.iter().map(|(_, b)| b).sum();
        last_minute < ASKS_PER_MINUTE && hour_bytes.saturating_add(bytes) <= INPUT_BYTES_PER_HOUR
    }

    /// Whether a `queue_full` row is due, at `now`; if so, it counts as written.
    fn full_row_due(&mut self, now: i64) -> bool {
        let due = self.full_row_at.is_none_or(|at| now - at >= QUIET_MS);
        if due {
            self.full_row_at = Some(now);
        }
        due
    }
}

/// A request waiting for this person's answer.
#[derive(Debug, Clone)]
pub(super) struct Inbound {
    pub request: Signed<ApprovalRequest>,
    /// The input's canonical JSON, which the request's hash binds.
    pub input: String,
    /// The approve grant it was asked under.
    pub grant: String,
    /// The gate machine it came from.
    pub from: EndpointId,
    /// Who drives the session now, as the gate machine says, when not its owner.
    pub driver: Option<String>,
    /// What led to the call, as the gate machine says (not signed).
    pub context: Option<approval::AskContext>,
}

/// How a gate's `approval_settled` frame starts when it did not take this machine's answer (the rest is why). An
/// older approver reads it as a settled request it no longer holds, and does nothing.
pub(super) const NOT_TAKEN: &str = "not taken: ";

/// How many answered requests are kept for a gate to hand back.
const MAX_ANSWERED_KEPT: usize = 64;

/// Debug builds only: `HUDDLE_TEST_APPROVAL_TAMPER` makes this machine misbehave as an approver, for end-to-end tests
/// of the gate's checks. `replay`: each answer is sent twice, and the last one again when the next request arrives.
/// `hash`: answers are signed over a hash with its last hex digit changed. `sig`: answers go with their signature's
/// first hex digit changed, so the signature no longer matches. Release builds have no such path, and the
/// name is not in a release binary (CI checks).
#[cfg(debug_assertions)]
fn tamper() -> Option<String> {
    crate::paths::env_var_os("TEST_APPROVAL_TAMPER").and_then(|v| v.into_string().ok())
}

/// The first 16 hex digits of a hash, in groups of 4.
pub(super) fn hash_short(hash: &str) -> String {
    groups(&hash[..hash.len().min(16)], 4)
}

/// `s` in groups of `n` characters, with a space between them.
pub(super) fn groups(s: &str, n: usize) -> String {
    s.as_bytes().chunks(n).map(|c| String::from_utf8_lossy(c).into_owned()).collect::<Vec<_>>().join(" ")
}

impl Daemon {
    /// Whether this machine holds the grant `grant` live for this person to answer `req`: approve, from the request's
    /// owner, signed by an active machine of theirs, to this machine as pinned with its entry now, not revoked, not
    /// ended, and over every session of theirs in the project or over exactly this one.
    pub(super) fn grantee_holds(
        &self,
        team: &TeamState,
        domain: &str,
        grant: &str,
        req: &ApprovalRequest,
        now: i64,
    ) -> Result<(), String> {
        let row = self.inner.lock().unwrap().store.grant_held(domain, grant).map_err(|e| format!("{e:#}"))?;
        let Some((signed, received_at, ended)) = row else { return Err("no grant of that id is held here".into()) };
        let g = &signed.body;
        let me = self.key.public();
        if ended.is_some() {
            return Err("the grant was revoked".into());
        }
        if !(g.right == Right::Approve && g.grantee == self.person && g.grantor == req.owner) {
            return Err("the grant does not give this person approve over the owner's sessions".into());
        }
        if !signed.verify(domain, grant::KIND) {
            return Err("the grant's signature does not match".into());
        }
        if !(team.is_active(&signed.by) && team.member(&signed.by).is_some_and(|m| m.person == g.grantor)) {
            return Err("the grant is not signed by an active machine of its grantor".into());
        }
        let entry = team.members.get(&me.to_string()).map(|m| m.body.ts);
        if !g.to.iter().any(|p| p.endpoint == me && Some(p.entry) == entry) {
            return Err("the grant does not name this machine as it is now".into());
        }
        if now >= grant::effective_expiry(g, received_at) {
            return Err("the grant has expired".into());
        }
        if g.session.as_ref().is_some_and(|s| s.origin != req.origin || s.session != req.session) {
            return Err("the grant covers another session".into());
        }
        Ok(())
    }

    /// What is wrong with a request `peer` asks this person to answer under `grant`, if anything.
    #[allow(clippy::too_many_arguments)]
    fn ask_fault(
        &self,
        team: &TeamState,
        domain: &str,
        peer: EndpointId,
        r: &Signed<ApprovalRequest>,
        grant: &str,
        input: &str,
        now: i64,
    ) -> Result<(), String> {
        approval::well_formed_request(r, input)?;
        if !r.verify(domain, REQUEST_KIND) {
            return Err("its signature does not match".into());
        }
        if !(r.by == peer && peer == r.body.origin) {
            return Err("it did not come from the machine that signed it".into());
        }
        if !(team.is_active(&peer) && team.member(&peer).is_some_and(|m| m.person == r.body.owner)) {
            return Err("it is not from an active machine of its owner".into());
        }
        self.grantee_holds(team, domain, grant, &r.body, now)?;
        if r.body.created_at > now.saturating_add(grant::SKEW_MS) {
            return Err("it says it was made later than this machine's clock allows".into());
        }
        if now >= r.body.deadline {
            return Err("its deadline has passed".into());
        }
        Ok(())
    }

    /// A request from a teammate's gate. Replies `queued`, `busy` (the inbox is full) or `refused`. The gate asks again
    /// on a new link while the request waits: one that waits here goes on waiting, one answered here gets that answer
    /// again, and one this machine forgot as its Huddle restarted waits here again.
    pub fn take_approval_ask(
        self: &Arc<Self>,
        peer: EndpointId,
        r: Signed<ApprovalRequest>,
        grant: String,
        input: String,
        driver: Option<String>,
        context: Option<approval::AskContext>,
    ) -> Wire {
        let id = r.body.id.clone();
        let reply = |state: &str| Wire::ApprovalReceived { request: id.clone(), state: state.into() };
        let Some(team) = self.team_state() else { return reply("refused") };
        // A teammate's name, or nothing: the gate machine's word, shown as such.
        let driver = driver.filter(|d| d != &r.body.owner && team.active().any(|m| &m.person == d));
        let domain = grant::domain(&team);
        let now = util::now_ms();
        if let Err(why) = self.ask_fault(&team, &domain, peer, &r, &grant, &input, now) {
            log(&format!("approval request from {} refused: {why}", peer.fmt_short()));
            return reply("refused");
        }
        #[cfg(debug_assertions)]
        if tamper().as_deref() == Some("replay") {
            let last = self.approvals.lock().unwrap().last_answer.clone();
            if let Some(a) = last {
                self.send_approval_wire(&peer, Wire::ApprovalAnswer { answer: Box::new(a), proof: None });
            }
        }
        let b = &r.body;
        let refs = Refs::call(&b.id, &b.session, &b.tool_use_id);
        {
            let mut ap = self.approvals.lock().unwrap();
            let same = |i: &Inbound| i.from == peer && i.request.sig == r.sig;
            if ap.inbound.get(&id).is_some_and(same) {
                return reply("queued");
            }
            if ap.answered.get(&id).is_some_and(same)
                && let Some(a) = ap.given.get(&id).cloned()
            {
                drop(ap);
                log(&format!("approval {id}: asked again by {}, answered again", peer.fmt_short()));
                let proof = self.passkey_proof_for(&a.sig);
                self.send_approval_wire(&peer, Wire::ApprovalAnswer { answer: Box::new(a), proof });
                return reply("queued");
            }
            let rows = self.inner.lock().unwrap().store.record_for_request(&id);
            // Only received, never settled here: the same request, asked before this Huddle restarted.
            let again = rows.as_ref().is_ok_and(|rows| {
                !rows.is_empty()
                    && rows.iter().all(|x| {
                        matches!(serde_json::from_str(&x.body), Ok(RecordBody::Received { request, from, .. })
                            if from == peer && request.sig == r.sig)
                    })
            });
            if ap.inbound.contains_key(&id) || (!again && rows.map_or(true, |rows| !rows.is_empty())) {
                log(&format!("approval request {id} from {} refused: seen before", peer.fmt_short()));
                return reply("refused");
            }
            let from_origin = ap.inbound.values().filter(|i| i.from == peer).count();
            let full = ap.inbound.len() >= MAX_INBOX || from_origin >= MAX_INBOX_PER_ORIGIN;
            let asked = ap.asked_by.entry(peer).or_default();
            if full || !asked.fits(now, input.len()) {
                // One row a while per gate machine: a machine that keeps asking cannot grow the record without end.
                if asked.full_row_due(now) {
                    self.record_now(&RecordBody::QueueFull { from: peer }, refs, None);
                }
                return reply("busy");
            }
            asked.taken.push_back((now, input.len()));
            let row = RecordBody::Received {
                request: r.clone(),
                input: Some(input.clone()),
                grant: grant.clone(),
                from: peer,
            };
            if !again {
                self.record_now(&row, refs, None);
            }
            ap.inbound.insert(
                id.clone(),
                Inbound {
                    request: r.clone(),
                    input,
                    grant,
                    from: peer,
                    driver,
                    context: context.map(approval::AskContext::tidy),
                },
            );
        }
        // Told as everything for the person is (`foryou`, within its limits): who asks, about which tool, and by
        // when; never the input.
        self.foryou_poke();
        reply("queued")
    }

    /// Drops requests whose deadline passed from the inbox, each with a row, and answers that can no longer be used.
    pub(super) fn approvals_tick(&self) {
        let now = util::now_ms();
        let expired: Vec<Inbound> = {
            let mut ap = self.approvals.lock().unwrap();
            ap.given.retain(|_, a| now < a.body.expires_at);
            ap.answered.retain(|_, i| now < i.request.body.deadline);
            let ids: Vec<String> =
                ap.inbound.iter().filter(|(_, i)| now >= i.request.body.deadline).map(|(k, _)| k.clone()).collect();
            ids.iter().filter_map(|k| ap.inbound.remove(k)).collect()
        };
        for i in expired {
            let b = &i.request.body;
            self.record_now(&RecordBody::ExpiredUnanswered {}, Refs::call(&b.id, &b.session, &b.tool_use_id), None);
            self.close_approval_window(&b.id, "timed out");
            self.forget_approval_opens(&b.id);
        }
    }

    pub(super) async fn approvals_loop(self: Arc<Self>) {
        loop {
            tokio::time::sleep(TICK).await;
            self.approvals_tick();
        }
    }

    /// How a request this person was asked was settled, from the gate machine that asked: it leaves the inbox, and a
    /// window up for it closes. From any other machine, nothing.
    pub fn take_approval_settled(&self, peer: EndpointId, request: String, outcome: String) {
        if let Some(why) = outcome.strip_prefix(NOT_TAKEN) {
            // The gate did not take this machine's answer: the request waits here again, with why, until its deadline.
            let now = util::now_ms();
            let mut ap = self.approvals.lock().unwrap();
            if let Some(i) = ap.answered.get(&request).filter(|i| i.from == peer && now < i.request.body.deadline) {
                let i = i.clone();
                ap.answered.remove(&request);
                ap.given.remove(&request);
                ap.inbound.insert(request.clone(), i);
                ap.not_taken.insert(request.clone(), util::one_line(why, 300));
                drop(ap);
                log(&format!("approval {request}: the gate did not take the answer: {why}"));
            }
            return;
        }
        let gone = {
            let mut ap = self.approvals.lock().unwrap();
            if ap.answered.get(&request).is_some_and(|i| i.from == peer) {
                ap.answered.remove(&request);
                ap.given.remove(&request);
            }
            ap.not_taken.remove(&request);
            match ap.inbound.get(&request) {
                Some(i) if i.from == peer => ap.inbound.remove(&request),
                _ => None,
            }
        };
        if gone.is_some() {
            self.close_approval_window(&request, &util::one_line(&outcome, 100));
            self.forget_approval_opens(&request);
        }
    }

    /// What the window and the terminal show of a request: the input cut at `max` characters.
    fn approval_text(&self, team: &TeamState, i: &Inbound, now: i64, max: usize) -> ApprovalText {
        let r = &i.request.body;
        let line = |s: &str, n: usize| util::one_line(&approval::shown(s, n).0, n);
        let machine = team.member(&r.origin).map_or_else(|| r.origin.fmt_short().to_string(), |m| m.machine.clone());
        let head = format!(
            "{}'s session \"{}\" ({}) on {machine} asks you to approve one {} call.",
            r.owner,
            line(&r.label, 64),
            r.agent,
            r.tool
        );
        let project = team
            .projects()
            .into_iter()
            .find(|p| p.id == r.project)
            .map_or_else(|| r.project[..8].to_string(), |p| p.name);
        let mut body = vec![
            format!("Repository: {}", r.repo.as_deref().map_or_else(|| "none".to_string(), |x| line(x, 100))),
            format!("Folder: {}", approval::shown(&r.cwd, approval::MAX_CWD).0),
            format!("Permission mode: {}", line(&r.mode, 32)),
        ];
        if let Some(s) = &r.subagent {
            body.push(format!("Subagent: {}", line(s, 64)));
        }
        if let Some(d) = &i.driver {
            body.push(format!("Driven by: {d}, whose prompt made this call ({}'s Huddle says so)", r.owner));
        }
        // What led to it, as the gate machine says: the prompt, the turn so far, the agent's own reason.
        if let Some(c) = &i.context {
            if !c.prompt.is_empty() {
                let whose = i.driver.as_deref().unwrap_or(&r.owner);
                body.push(format!("Asked for: \u{201c}{}\u{201d} ({whose}'s prompt)", line(&c.prompt, 600)));
            }
            if !c.so_far.is_empty() {
                let steps: Vec<String> = c.so_far.iter().map(|x| line(x, 160)).collect();
                body.push(format!("This turn so far: {}", steps.join("; ")));
            }
            if let Some(why) = &c.reason {
                body.push(format!("{} says why: {}", crate::agent::display_name(&r.agent), line(why, 600)));
            }
            if c.handed {
                body.push(format!("{} let you answer the deletes, commits and pushes of this session.", r.owner));
            }
        }
        // The rule in the page's words ("commands"), not as the gate writes it ("class:shell").
        body.push(format!("Rule: {} wait (project {project})", line(&super::web::rule_words(&r.rule), 2048)));
        let left = ((r.deadline - now) / 1000).max(0);
        body.push(format!("Answer by: {} ({left} s left)", hhmmss(r.deadline)));
        body.push(String::new());
        let v = serde_json::from_str(&i.input).unwrap_or(serde_json::Value::Null);
        if crate::gate::interactive(&v) {
            body.push(
                "Interactive: this starts a process with a terminal. What the agent writes to it later is not \
                 gated and will not be shown to you."
                    .into(),
            );
        }
        body.push(approval::shown_marked(&approval::render_input(&r.tool, &v), max));
        let domain = grant::domain(team);
        ApprovalText {
            head,
            body: body.join("\n"),
            hash_short: hash_short(&approval::request_hash(&domain, r)),
            command: format!("{CLI} approvals answer"),
        }
    }

    /// Opens an approval window for the request `id`, or the one with the earliest deadline: the ticket and code, and
    /// all of what the terminal shows.
    pub(super) fn open_approval(self: &Arc<Self>, id: Option<String>) -> Result<ApprovalOpened> {
        self.open_approval_from(id, false)
    }

    /// `open_approval` for Huddle's page. The page shows the code, not all of the request as a terminal does, so a
    /// request that the window would cut is left to the terminal.
    pub(super) fn open_approval_on_page(self: &Arc<Self>, id: &str) -> Result<ApprovalOpened> {
        self.open_approval_from(Some(id.to_string()), true)
    }

    fn open_approval_from(self: &Arc<Self>, id: Option<String>, page: bool) -> Result<ApprovalOpened> {
        let team = self.team_state().ok_or_else(|| anyhow!("Nothing was answered: this machine is in no team."))?;
        let domain = grant::domain(&team);
        let now = util::now_ms();
        let entry = {
            let ap = self.approvals.lock().unwrap();
            let live = ap.inbound.values().filter(|i| now < i.request.body.deadline);
            match &id {
                Some(id) => live.into_iter().find(|i| i.request.body.id == *id).cloned(),
                None => live.min_by_key(|i| (i.request.body.deadline, i.request.body.id.clone())).cloned(),
            }
        };
        let entry = entry.ok_or_else(|| match &id {
            Some(id) => {
                anyhow!("Nothing was answered: no request {} waits for your answer here.", util::one_line(id, 40))
            }
            None => anyhow!("Nothing is waiting for your answer."),
        })?;
        let r = entry.request.body.clone();
        let left = (r.deadline - now) / 1000;
        if left < 20 {
            bail!("Too little time is left to answer this request.");
        }
        self.grantee_holds(&team, &domain, &entry.grant, &r, now).map_err(|w| anyhow!("Nothing was answered: {w}."))?;
        let mut window = self.approval_text(&team, &entry, now, MAX_SHOWN_CHARS);
        let terminal = self.approval_text(&team, &entry, now, usize::MAX);
        if page {
            if window.body != terminal.body {
                bail!(
                    "This request is too long for the window to show whole. Run `{CLI} approvals answer {}` in a \
                     terminal, which shows all of it.",
                    r.id
                );
            }
            window.command = super::confirm::ON_THE_PAGE.into();
        }
        let text = format!("{}\n\n{}", terminal.head, terminal.body);
        let hash = approval::request_hash(&domain, &r);
        let secs = CONFIRM_SECS.min(u64::try_from(left - 5).unwrap_or(0));
        let then_id = r.id.clone();
        let started = self.begin_approval(
            r.id.clone(),
            window,
            secs,
            Box::new(move |d, decision, note| d.answer_approval(&then_id, decision, &note)),
        )?;
        Ok(ApprovalOpened { ticket: started.ticket, code: started.code, secs: started.secs, id: r.id, text, hash })
    }

    /// Refuses the request `id`, with an optional note. No window: refusing only lowers what happens.
    pub(super) fn refuse_approval(&self, id: &str, note: &str) -> Result<String> {
        self.answer_approval(id, Decision::Refuse, note)
    }

    /// Signs this person's answer to the request `id` and sends it to the gate machine; kept to send when it connects,
    /// until the deadline, if it is not connected now. The request leaves the inbox.
    pub(super) fn answer_approval(&self, id: &str, decision: Decision, note: &str) -> Result<String> {
        self.answer_approval_with(id, decision, note, None)
    }

    /// `answer_approval`, with a passkey's confirmation of the allow sent beside it (see `passkeys`).
    pub(super) fn answer_approval_with(
        &self,
        id: &str,
        decision: Decision,
        note: &str,
        proof: Option<crate::passkey::Proof>,
    ) -> Result<String> {
        let team = self.team_state().ok_or_else(|| anyhow!("this machine is in no team"))?;
        let domain = grant::domain(&team);
        let now = util::now_ms();
        let entry = self.approvals.lock().unwrap().inbound.get(id).cloned();
        let entry = entry.ok_or_else(|| {
            anyhow!(
                "no request {} waits for your answer here (it was settled, or its time ran out)",
                util::one_line(id, 40)
            )
        })?;
        let r = &entry.request.body;
        if now >= r.deadline {
            bail!("the request's time ran out");
        }
        self.grantee_holds(&team, &domain, &entry.grant, r, now).map_err(|w| anyhow!("{w}"))?;
        #[allow(unused_mut)]
        let mut hash = approval::request_hash(&domain, r);
        #[cfg(debug_assertions)]
        if tamper().as_deref() == Some("hash") {
            let last = if hash.ends_with('0') { '1' } else { '0' };
            hash.pop();
            hash.push(last);
        }
        let body = ApprovalAnswer {
            v: 1,
            request: r.id.clone(),
            hash,
            nonce: r.nonce.clone(),
            owner: r.owner.clone(),
            origin: r.origin,
            session: r.session.clone(),
            grant: entry.grant.clone(),
            approver: self.person.clone(),
            decision,
            note: approval::tidy_note(note),
            at: now,
            expires_at: r.deadline,
        };
        #[allow(unused_mut)]
        let mut signed = Signed::new(body, &self.key, &domain, ANSWER_KIND);
        #[cfg(debug_assertions)]
        if tamper().as_deref() == Some("sig") {
            let first = if signed.sig.starts_with('0') { "1" } else { "0" };
            signed.sig.replace_range(..1, first);
        }
        let more = {
            let mut ap = self.approvals.lock().unwrap();
            let Some(kept) = ap.inbound.remove(id) else { bail!("the request was settled meanwhile") };
            ap.not_taken.remove(id);
            if ap.answered.len() >= MAX_ANSWERED_KEPT {
                ap.answered.pop_first();
            }
            ap.answered.insert(id.to_string(), kept);
            // (Kept before it is sent: a link that comes up meanwhile asks for it.)
            if ap.given.len() >= MAX_ANSWERED_KEPT {
                ap.given.pop_first();
            }
            ap.given.insert(id.to_string(), signed.clone());
            ap.inbound.len()
        };
        if let Some(p) = &proof {
            self.passkey_keep_proof(&signed, p);
        }
        let frame = || Wire::ApprovalAnswer { answer: Box::new(signed.clone()), proof: proof.clone().map(Box::new) };
        let delivered = self.send_approval_wire(&r.origin, frame());
        #[cfg(debug_assertions)]
        if tamper().as_deref() == Some("replay") {
            self.send_approval_wire(&r.origin, frame());
            self.approvals.lock().unwrap().last_answer = Some(signed.clone());
        }
        let row = RecordBody::Answered { answer: signed.clone(), delivered };
        self.record_now(&row, Refs::call(&r.id, &r.session, &r.tool_use_id), None);
        self.close_approval_window(id, "answered");
        self.forget_approval_opens(id);
        let machine = team.member(&r.origin).map_or_else(|| r.origin.fmt_short().to_string(), |m| m.machine.clone());
        let what = match decision {
            Decision::Allow => "Allowed",
            Decision::Refuse => "Refused",
        };
        log(&format!("approval {}: {} by this person", r.id, what.to_lowercase()));
        let mut said = if delivered {
            format!("{what}. Sent to {machine}.")
        } else {
            format!(
                "{what}, but {machine} is not connected: Huddle sends it when it connects, until {}.",
                hhmmss(r.deadline)
            )
        };
        if more > 0 {
            said.push_str(&format!("\n{more} more waiting: run `{CLI} approvals answer` again."));
        }
        Ok(said)
    }
}

#[cfg(test)]
mod tests {
    use super::super::approvals::tests::{World, asked, rows, sent, start, world};
    use super::*;
    use crate::{
        approval::MAX_WAIT_SECS,
        grant::GrantRevoke,
        proto::{ConfirmState, ConfirmStatus},
    };
    use iroh::SecretKey;

    /// A request alex's gate would send bob's xps, signed with `key`, and its input.
    fn request(w: &World, key: &SecretKey) -> (Signed<ApprovalRequest>, String) {
        let ask = w.ask();
        let now = util::now_ms();
        let domain = grant::domain(&w.a.team_state().unwrap());
        let body = ApprovalRequest {
            v: 1,
            id: ulid::Ulid::generate().to_string(),
            nonce: "ab".repeat(16),
            owner: "alex".into(),
            origin: w.a.key.public(),
            session: ask.sref.session.clone(),
            label: ask.label.clone(),
            repo: ask.sref.repo.clone(),
            agent: ask.agent.clone(),
            subagent: None,
            mode: ask.mode.clone(),
            tool_use_id: ask.tool_use_id.clone(),
            tool: ask.tool.clone(),
            cwd: ask.cwd.clone(),
            input_hash: approval::input_hash(&ask.input),
            input_len: ask.input.len() as u64,
            project: w.project.clone(),
            rule: ask.rule.clone(),
            policy_hash: "0".repeat(64),
            created_at: now,
            deadline: now + 300_000,
        };
        (Signed::new(body, key, &domain, REQUEST_KIND), ask.input)
    }

    fn state(w: &Wire) -> &str {
        match w {
            Wire::ApprovalReceived { state, .. } => state,
            other => panic!("not a receipt: {other:?}"),
        }
    }

    fn ask_b(w: &World, r: Signed<ApprovalRequest>, input: String) -> String {
        state(&w.b.take_approval_ask(w.a.key.public(), r, w.grant.clone(), input, None, None)).to_string()
    }

    fn inbox(d: &Daemon) -> usize {
        d.approvals.lock().unwrap().inbound.len()
    }

    /// The person at bob's screen: chooses `allow` (with the code that `code` holds then) or refuse, with `note`.
    fn at_the_screen(d: &Daemon, allow: bool, note: &str) -> Arc<crate::locks::Mutex<String>> {
        let code = Arc::new(crate::locks::Mutex::new(String::new()));
        let (c, note) = (code.clone(), note.to_string());
        *d.fake_dialog.lock().unwrap() = Some(Arc::new(move |_| super::super::confirm::DialogOutput::Chose {
            allow,
            typed: c.lock().unwrap().clone(),
            note: note.clone(),
        }));
        code
    }

    #[tokio::test]
    async fn an_ask_from_a_non_grantor_unsigned_or_under_an_unknown_grant_is_refused() {
        let w = world();
        // Signed by carol's air, which is not alex's, and sent from it.
        let (r, input) = request(&w, &w.air);
        assert_eq!(state(&w.b.take_approval_ask(w.air.public(), r, w.grant.clone(), input, None, None)), "refused");
        // A broken signature.
        let (mut r, input) = request(&w, &w.a.key);
        r.body.label = "changed".into();
        assert_eq!(ask_b(&w, r, input), "refused");
        // Signed by alex but passed on by carol's air.
        let (r, input) = request(&w, &w.a.key);
        assert_eq!(state(&w.b.take_approval_ask(w.air.public(), r, w.grant.clone(), input, None, None)), "refused");
        // A grant this machine does not hold.
        let (r, input) = request(&w, &w.a.key);
        let other = ulid::Ulid::generate().to_string();
        assert_eq!(state(&w.b.take_approval_ask(w.a.key.public(), r, other, input, None, None)), "refused");
        // Another input than the request binds.
        let (r, _) = request(&w, &w.a.key);
        assert_eq!(ask_b(&w, r, "{\"command\":\"rm -rf /\"}".into()), "refused");
        assert_eq!(inbox(&w.b), 0);
        assert!(rows(&w.b).is_empty());
        // A good one is queued, with a row; the same again (asked on a new link) goes on waiting, once.
        let (r, input) = request(&w, &w.a.key);
        assert_eq!(ask_b(&w, r.clone(), input.clone()), "queued");
        assert_eq!(ask_b(&w, r.clone(), input.clone()), "queued");
        assert_eq!(inbox(&w.b), 1);
        // Another request under its id is refused, while it waits and after this Huddle restarted.
        let mut body = r.body.clone();
        body.label = "other".into();
        let other = Signed::new(body, &w.a.key, &grant::domain(&w.a.team_state().unwrap()), REQUEST_KIND);
        assert_eq!(ask_b(&w, other.clone(), input.clone()), "refused");
        w.b.approvals.lock().unwrap().inbound.clear();
        assert_eq!(ask_b(&w, other, input.clone()), "refused");
        assert_eq!(inbox(&w.b), 0);
        // The same one waits here again after a restart, with no second row; settled, it is refused for good.
        assert_eq!(ask_b(&w, r.clone(), input.clone()), "queued");
        assert_eq!(inbox(&w.b), 1);
        assert_eq!(rows(&w.b).iter().map(|r| r.kind.as_str()).collect::<Vec<_>>(), ["received"]);
        w.b.approvals.lock().unwrap().inbound.clear();
        w.b.record_now(&RecordBody::ExpiredUnanswered {}, Refs::call(&r.body.id, &r.body.session, "toolu_01"), None);
        assert_eq!(ask_b(&w, r, input), "refused");
        assert_eq!(inbox(&w.b), 0);
    }

    #[tokio::test]
    async fn an_ask_under_a_revoked_or_expired_grant_is_refused() {
        let w = world();
        let domain = grant::domain(&w.a.team_state().unwrap());
        let (r, _) = request(&w, &w.a.key);
        let team = w.b.team_state().unwrap();
        let now = util::now_ms();
        assert_eq!(w.b.grantee_holds(&team, &domain, &w.grant, &r.body, now), Ok(()));
        // Expired, on this machine's clock.
        let e = w.b.grantee_holds(&team, &domain, &w.grant, &r.body, now + 2 * 3_600_000).unwrap_err();
        assert!(e.contains("expired"), "{e}");
        // Revoked.
        let rv = GrantRevoke { v: 1, grant: w.grant.clone(), person: "alex".into(), at: now };
        w.b.take_revoke(w.a.key.public(), Signed::new(rv, &w.a.key, &domain, grant::REVOKE_KIND));
        let (r, input) = request(&w, &w.a.key);
        assert!(w.b.grantee_holds(&team, &domain, &w.grant, &r.body, now).unwrap_err().contains("revoked"));
        assert_eq!(ask_b(&w, r, input), "refused");
    }

    #[tokio::test]
    async fn the_inbox_is_bounded_in_total_and_per_origin() {
        let w = world();
        for _ in 0..MAX_INBOX_PER_ORIGIN {
            let (r, input) = request(&w, &w.a.key);
            assert_eq!(ask_b(&w, r, input), "queued");
        }
        let (r, input) = request(&w, &w.a.key);
        assert_eq!(ask_b(&w, r, input), "busy");
        assert_eq!(rows(&w.b).last().unwrap().kind, "queue_full");
        // In total: one of alex's leaves, and requests from other gates fill the inbox.
        {
            let mut ap = w.b.approvals.lock().unwrap();
            let first = ap.inbound.values().find(|i| i.from == w.a.key.public()).unwrap().request.body.id.clone();
            ap.inbound.remove(&first);
            let (r, input) = request(&w, &w.a.key);
            while ap.inbound.len() < MAX_INBOX {
                let mut other = r.clone();
                other.body.id = ulid::Ulid::generate().to_string();
                let from = SecretKey::generate().public();
                let i = Inbound {
                    request: other,
                    input: input.clone(),
                    grant: w.grant.clone(),
                    from,
                    driver: None,
                    context: None,
                };
                ap.inbound.insert(i.request.body.id.clone(), i);
            }
        }
        let (r, input) = request(&w, &w.a.key);
        assert_eq!(ask_b(&w, r, input), "busy");
        assert_eq!(inbox(&w.b), MAX_INBOX);
    }

    #[tokio::test]
    async fn expired_requests_leave_the_inbox_with_a_row() {
        let w = world();
        let (r, input) = request(&w, &w.a.key);
        assert_eq!(ask_b(&w, r.clone(), input.clone()), "queued");
        let (r2, input2) = request(&w, &w.a.key);
        assert_eq!(ask_b(&w, r2, input2), "queued");
        // The first one's deadline passes.
        w.b.approvals.lock().unwrap().inbound.get_mut(&r.body.id).unwrap().request.body.deadline = util::now_ms() - 1;
        w.b.approvals_tick();
        assert_eq!(inbox(&w.b), 1);
        let last = rows(&w.b).last().unwrap().clone();
        assert_eq!((last.kind.as_str(), last.request.as_deref()), ("expired_unanswered", Some(r.body.id.as_str())));
        assert!(w.b.open_approval(Some(r.body.id.clone())).is_err());
        const { assert!(MAX_WAIT_SECS < 600) };
    }

    /// The page: a request shows on the asking session's strand, never on another person's, and its button opens the
    /// window, which alone answers.
    #[tokio::test]
    async fn the_page_shows_a_request_on_its_session_and_only_opens_the_window() {
        use crate::history::ViewAction;
        let w = world();
        let (r, input) = request(&w, &w.a.key);
        assert_eq!(ask_b(&w, r.clone(), input), "queued");
        let waits = |d: &Daemon| {
            let v = d.view(None, None, None).unwrap();
            v.waiting.into_iter().find(|x| x.kind == "approval").expect("the request waits")
        };
        // The session is one this machine knows nothing of, then another person's: named on neither.
        assert_eq!(waits(&w.b).session, None);
        let ev = |origin: String, person: &str| crate::activity::Event {
            id: 0,
            origin,
            person: person.into(),
            received_at: util::now_ms(),
            ev: crate::activity::WireEvent {
                session: r.body.session.clone(),
                seq: 1,
                at: util::now_ms() - 1000,
                label: "api-claude".into(),
                agent: "claude-code".into(),
                repo: Some("acme/api".into()),
                kind: "start".into(),
                tool: None,
                class: None,
                target: None,
                branch: None,
            },
        };
        let put = |e| w.b.inner.lock().unwrap().store.activity_insert(&[e]).unwrap();
        put(ev(w.air.public().to_string(), "carol"));
        assert_eq!(waits(&w.b).session, None);
        put(ev(w.a.key.public().to_string(), "alex"));
        assert_eq!(waits(&w.b).session.as_ref(), Some(&r.body.session));

        // The button: a window with the page's words, and nothing answered by opening it.
        let act = |id: &str| w.b.view_act(ViewAction::Approval { id: id.into() });
        assert!(act("01NOTTHERE").await.is_err());
        let code = at_the_screen(&w.b, true, "");
        let opened = act(&r.body.id).await.unwrap();
        assert!(
            opened
                .said
                .contains(&hash_short(&approval::request_hash(&grant::domain(&w.b.team_state().unwrap()), &r.body)))
        );
        let c = opened.confirm.unwrap();
        assert_eq!(inbox(&w.b), 1);
        *code.lock().unwrap() = c.code.clone();
        let s = w.b.confirm_wait(&c.ticket, 5).await.unwrap();
        assert_eq!(s.state, ConfirmState::Confirmed, "{s:?}");
        assert_eq!(inbox(&w.b), 0);

        // One the window would cut is left to the terminal.
        let long = approval::canonical_json(&serde_json::json!({"command": "x".repeat(MAX_SHOWN_CHARS + 1)}));
        let (r, _) = request(&w, &w.a.key);
        let mut body = r.body;
        body.input_hash = approval::input_hash(&long);
        body.input_len = long.len() as u64;
        let domain = grant::domain(&w.a.team_state().unwrap());
        let r = Signed::new(body, &w.a.key, &domain, REQUEST_KIND);
        assert_eq!(ask_b(&w, r.clone(), long), "queued");
        let e = act(&r.body.id).await.unwrap_err().to_string();
        assert!(e.contains("approvals answer"), "{e}");
        assert_eq!(inbox(&w.b), 1);
    }

    #[tokio::test]
    async fn settled_closes_the_entry_and_an_open_window() {
        let w = world();
        let (r, input) = request(&w, &w.a.key);
        assert_eq!(ask_b(&w, r.clone(), input), "queued");
        at_the_screen(&w.b, false, "");
        let opened = w.b.open_approval(None).unwrap();
        assert_eq!(opened.id, r.body.id);
        assert_eq!(opened.hash.len(), 64);
        assert!(opened.text.contains("$ rm -rf build") && opened.text.contains("Every field of the input, exactly:"));
        // From a machine that did not ask: nothing.
        w.b.take_approval_settled(w.air.public(), r.body.id.clone(), "allowed by carol".into());
        assert_eq!(inbox(&w.b), 1);
        w.b.take_approval_settled(w.a.key.public(), r.body.id.clone(), "allowed by carol".into());
        assert_eq!(inbox(&w.b), 0);
        let status = w.b.confirm_wait(&opened.ticket, 10).await.unwrap();
        assert_eq!(
            status,
            ConfirmStatus {
                state: ConfirmState::Refused,
                message: "Nothing was answered: the request was settled: allowed by carol.".into(),
                answered: true,
            }
        );
        // Nothing was sent.
        assert!(sent(&w.b).is_empty());
    }

    #[tokio::test]
    async fn an_undelivered_answer_is_sent_when_the_origin_reconnects_until_the_deadline() {
        let w = world();
        let (h, frames) = start(&w.a, w.ask()).await;
        let (req, grant, input) = asked(&frames[0].1);
        assert_eq!(state(&w.b.take_approval_ask(w.a.key.public(), req.clone(), grant, input, None, None)), "queued");
        // alex's laptop goes away.
        let link = w.b.fake_content.lock().unwrap().as_mut().unwrap().links.remove(&w.a.key.public()).unwrap();
        let code = at_the_screen(&w.b, true, "ok");
        let opened = w.b.open_approval(None).unwrap();
        *code.lock().unwrap() = opened.code.clone();
        let status = w.b.confirm_wait(&opened.ticket, 10).await.unwrap();
        assert_eq!(status.state, ConfirmState::Confirmed, "{status:?}");
        assert!(
            status.message.starts_with("Allowed, but laptop") || status.message.contains("is not connected"),
            "{}",
            status.message
        );
        let last = rows(&w.b).last().unwrap().clone();
        let body: RecordBody = serde_json::from_str(&last.body).unwrap();
        assert!(matches!(body, RecordBody::Answered { delivered: false, .. }));
        // Nothing to another machine.
        assert!(w.a.approval_sync_for(&w.air.public()).is_empty());
        // It comes back and asks again: the answer goes, and the gate takes it.
        w.b.fake_content.lock().unwrap().as_mut().unwrap().links.insert(w.a.key.public(), link);
        let again = w.a.approval_sync_for(&w.b.key.public());
        assert_eq!(again.len(), 1);
        let (req, grant, input) = asked(&again[0]);
        sent(&w.b);
        let ask = || w.b.take_approval_ask(w.a.key.public(), req.clone(), grant.clone(), input.clone(), None, None);
        assert_eq!(state(&ask()), "queued");
        let frames = sent(&w.b);
        let [(_, Wire::ApprovalAnswer { answer, .. })] = frames.as_slice() else { panic!("not an answer: {frames:?}") };
        assert_eq!(w.a.take_approval_answer(w.b.key.public(), (**answer).clone()), Ok(()));
        assert!(matches!(h.await.unwrap(), super::super::approvals::Decided::Allowed { .. }));
        // Decided: it is asked no more.
        assert!(w.a.approval_sync_for(&w.b.key.public()).is_empty());
    }

    /// A gate machine that asks and settles without end: at most `ASKS_PER_MINUTE` asks are taken a minute, and one
    /// `queue_full` row a while is written however often it is turned away.
    #[tokio::test]
    async fn a_gate_that_keeps_asking_is_turned_away_with_one_row_a_while() {
        let w = world();
        let mut queued = 0;
        for _ in 0..200 {
            let (r, input) = request(&w, &w.a.key);
            let id = r.body.id.clone();
            if ask_b(&w, r, input) == "queued" {
                queued += 1;
            }
            w.b.take_approval_settled(w.a.key.public(), id, "withdrawn".into());
        }
        assert_eq!(queued, ASKS_PER_MINUTE);
        let kinds: Vec<String> = rows(&w.b).into_iter().map(|r| r.kind).collect();
        assert_eq!(kinds.iter().filter(|k| *k == "received").count(), ASKS_PER_MINUTE);
        assert_eq!(kinds.iter().filter(|k| *k == "queue_full").count(), 1, "{kinds:?}");
        // A minute later (the clock moved back), asks are taken again.
        let peer = w.a.key.public();
        let mut ap = w.b.approvals.lock().unwrap();
        let a = ap.asked_by.get_mut(&peer).unwrap();
        for t in a.taken.iter_mut() {
            t.0 -= 61_000;
        }
        assert!(a.fits(util::now_ms(), 10));
        // And the hour's bytes are bounded too.
        assert!(!a.fits(util::now_ms(), INPUT_BYTES_PER_HOUR));
    }
}
