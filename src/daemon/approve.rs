//! Approving with the one who knows, the handed way (DESIGN.md moment 8, the owner's decision 4): a host lets one named
//! teammate answer the deletes, commits and pushes the agent asks to run in one session of theirs. Underneath it is an
//! approve grant over exactly that session (given in Huddle's window, taken back at once) and the gate that exists:
//! in a live session Huddle runs, a permission request whose call such a rule matches is not put to the host but sent
//! to that teammate as a signed approval request (`approvals`), bound to the call's exact tool and input; their signed
//! answer, and nothing else, lets Huddle allow that one request with the input it was asked with. The host can still
//! deny it at once. Who answered, and their note, are rows of the approval record as every gate request is.
//!
//! When nobody can be asked (the teammate's computer is offline, or their Huddle too old for approvals), the request
//! goes back to the host as an ordinary one, and both pages say so. No answer by the deadline is a no.

use super::{
    Daemon,
    approvals::{Ask, Decided},
    log,
};
use crate::{
    approval::{self, AskContext},
    gate,
    grant::{Right, SessionRef},
    util,
};
use serde_json::Value;
use std::{collections::HashMap, path::Path, sync::Arc};

/// The risky kinds the handed way covers: deletes, commits and pushes (owner's decision 4), as gate rules.
pub(super) const RULES: [&str; 3] = ["command:rm", "command:git commit", "command:git push"];
/// How long the teammate has to answer (the design: "No answer in 3 minutes is a no").
pub(super) const WAIT_SECS: u64 = 180;

/// Asks in flight, in memory only: by the live request's id, the task that waits for the teammate's answer.
#[derive(Default)]
pub(super) struct State {
    tasks: HashMap<String, (String, tokio::task::AbortHandle)>,
}

/// A call of a handed session that waits for its named teammate.
#[derive(Debug, Clone)]
pub(super) struct Handed {
    /// Who answers it.
    pub to: String,
    pub project: String,
    pub repo: Option<String>,
    /// The rule it matched, as the gate writes it.
    pub rule: String,
    pub wait_ms: i64,
}

/// What a live session knows of the call when it asks.
pub(super) struct Call {
    pub session: String,
    pub key: String,
    pub label: String,
    pub agent: String,
    pub mode: String,
    pub folder: String,
    pub request: String,
    pub tool: String,
    pub input: Value,
    pub context: AskContext,
}

impl Daemon {
    /// The live approve grant this machine gave over exactly the session `session` (its activity id): who holds it, and
    /// until when. The latest, if several.
    pub(super) fn handed_grant(&self, session: &str) -> Option<(String, String, String, i64)> {
        let now = util::now_ms();
        let me = self.key.public();
        let g = self.inner.lock().unwrap();
        let team = g.team.as_ref()?;
        let domain = crate::grant::domain(team);
        g.store
            .grants(&domain)
            .ok()?
            .into_iter()
            .filter(|(s, _, revoked)| {
                let b = &s.body;
                revoked.is_none()
                    && s.by == me
                    && b.grantor == self.person
                    && b.right == Right::Approve
                    && b.expires_at > now
                    && b.session.as_ref().is_some_and(|x| x.session == session && x.origin == me)
            })
            .max_by_key(|(s, ..)| s.body.issued_at)
            .map(|(s, ..)| (s.body.grantee.clone(), s.body.id.clone(), s.body.project.clone(), s.body.expires_at))
    }

    /// Whether this call of the live session `session` goes to a named teammate instead of the host: a live approve
    /// grant over exactly this session, and a call that is a delete, a commit or a push. Takes no lock of a live run.
    pub(super) fn handed_for(
        &self,
        session: &str,
        key: &str,
        agent: &str,
        tool: &str,
        input: &Value,
        cwd: &str,
    ) -> Option<Handed> {
        let (to, _, project, _) = self.handed_grant(session)?;
        let facts = gate::facts(agent, tool, input, Path::new(cwd));
        let rules: Vec<String> = RULES.iter().map(|r| r.to_string()).collect();
        let policy = gate::parse_policy(&project, &rules, std::slice::from_ref(&to), Some(WAIT_SECS)).ok()?;
        let rule = gate::first_match(&policy, &facts)?.to_string();
        let repo = {
            let g = self.inner.lock().unwrap();
            self.label_of(&g, key).ok().flatten().and_then(|(_, r)| r)
        };
        let floor = approval::min_wait_ms();
        let wait_ms = if floor < approval::MIN_WAIT_SECS as i64 * 1000 { floor } else { WAIT_SECS as i64 * 1000 };
        Some(Handed { to, project, repo, rule, wait_ms })
    }

    /// Sends the call to its teammate and waits, in a task of its own, for the first valid answer; then the live
    /// session answers its own request (`live_handed_done`).
    pub(super) fn handed_start(self: &Arc<Self>, h: Handed, c: Call) {
        let input = approval::canonical_json(&c.input);
        let rules: Vec<String> = RULES.iter().map(|r| r.to_string()).collect();
        let policy_hash = gate::parse_policy(&h.project, &rules, std::slice::from_ref(&h.to), Some(WAIT_SECS))
            .map(|p| p.hash())
            .unwrap_or_else(|_| "0".repeat(64));
        let ask = Ask {
            key: c.key.clone(),
            sref: SessionRef { session: c.session.clone(), repo: h.repo.clone() },
            label: util::one_line(&c.label, 64),
            agent: c.agent.clone(),
            subagent: None,
            mode: util::one_line(&c.mode, 32),
            tool: c.tool.clone(),
            tool_use_id: util::one_line(&c.request, 128),
            cwd: c.folder.clone(),
            input,
            project: h.project.clone(),
            rule: h.rule.clone(),
            policy_hash,
            approvers: vec![h.to.clone()],
            wait_ms: h.wait_ms,
            context: Some(AskContext { handed: true, ..c.context }),
        };
        let d = self.clone();
        let (session, request, to) = (c.session.clone(), c.request.clone(), h.to.clone());
        let task = tokio::spawn(async move {
            let decided = d.request_approval(ask).await;
            d.approve.lock().unwrap().tasks.remove(&request);
            let mins = (h.wait_ms / 60_000).max(1);
            let (outcome, by, why) = match decided {
                Decided::Allowed { approver, .. } => ("allowed", approver, String::new()),
                Decided::Refused { approver, note, .. } => {
                    let note = util::one_line(&note, 300);
                    let why = if note.is_empty() {
                        format!("{approver} did not allow this.")
                    } else {
                        format!("{approver} did not allow this: {note}")
                    };
                    ("refused", approver, why)
                }
                Decided::TimedOut { .. } => (
                    "timed-out",
                    to.clone(),
                    format!(
                        "{to} did not answer in {mins} minute{}, so this was not allowed.",
                        if mins == 1 { "" } else { "s" }
                    ),
                ),
                Decided::NoApprover { why, .. } => ("back", to.clone(), why),
                Decided::Busy { .. } => ("back", to.clone(), "too many requests wait already".into()),
                Decided::Failed(why) => ("back", to.clone(), why),
            };
            log(&format!("handed request {request} in {session}: {outcome} ({by})"));
            d.live_handed_done(&session, &request, outcome, &by, &why);
        });
        self.approve.lock().unwrap().tasks.insert(c.request, (c.session, task.abort_handle()));
    }

    /// The request `request` no longer waits (the host answered it, the agent withdrew it, the session ended): its
    /// teammate is no longer asked. Dropping the wait records it as withdrawn and tells their computer.
    /// Whether it was asked of a teammate (its gate is then settled by the caller).
    pub(super) fn handed_stop(&self, request: &str) -> bool {
        match self.approve.lock().unwrap().tasks.remove(request) {
            Some((_, t)) => {
                t.abort();
                true
            }
            None => false,
        }
    }

    /// The host took the right back, or `to` left the session: what still waits for them in `session` goes back to the
    /// host at once, as any request (their computer is told the ask is withdrawn; an answer from them is refused).
    pub(super) fn handed_back(&self, session: &str, to: &str, why: &str) {
        // The guests' pages say who answers: told now, not at the next look.
        self.joined_changed.notify_waiters();
        let back: Vec<(String, tokio::task::AbortHandle)> = {
            let mut st = self.approve.lock().unwrap();
            let ids: Vec<String> = st.tasks.iter().filter(|(_, (s, _))| s == session).map(|(r, _)| r.clone()).collect();
            ids.into_iter().filter_map(|r| st.tasks.remove(&r).map(|(_, t)| (r, t))).collect()
        };
        for (request, t) in back {
            t.abort();
            log(&format!("handed request {request} in {session}: back ({why})"));
            self.live_handed_done(session, &request, "returned", to, why);
        }
    }

    /// The live session `session` ended: what it still asked of a teammate is withdrawn, and the right given over it
    /// is taken back, as Huddle's window said ("until this session ends").
    pub(super) fn handed_end(&self, session: &str, requests: &[String]) {
        for r in requests {
            self.handed_stop(r);
        }
        for _ in 0..8 {
            let Some((to, grant, _, _)) = self.handed_grant(session) else { break };
            match self.grant_revoke(Some(grant), None, None, false) {
                Ok(_) => super::log(&format!("the session ended: {to} no longer answers for it")),
                Err(e) => {
                    super::log(&format!("the session ended, and taking back what {to} answers did not work: {e}"));
                    break;
                }
            }
        }
    }
}
