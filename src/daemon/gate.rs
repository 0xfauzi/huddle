//! The approval gate on this machine: `GateCheck` from the pre-tool hook (`huddle gate-hook`) decides whether a tool
//! call may run. A call that the owner's policy for the session's project gates waits for a teammate's signed answer
//! (`approvals`); anything but a valid allow denies. Policies, and turning the gate off and on, are rows of the
//! approval record, folded into memory here at start and after each change. What ran after a decision (from the
//! post-tool hooks) is recorded against its request.
//!
//! The gate runs on the owner's machine, under the owner's account: the owner, or a program running as them, can
//! remove the hook or the policy. What cannot be made here is a teammate's signed answer.

use super::{
    Daemon,
    approvals::{Ask, Decided},
    log,
    record::Refs,
};
use crate::{
    approval::{self, MAX_CWD, MAX_INPUT_BYTES, MIN_WAIT_SECS, RECENT_CALLS, RecordBody},
    gate::{self, Policy},
    grant::{self, Right, SessionRef},
    proto::{GateCall, GateShown, GateVerdict, PolicyShown, SeenCall},
    util,
};
use anyhow::{Result, anyhow, bail};
use serde_json::Value;
use std::{
    collections::{BTreeMap, HashMap, VecDeque},
    path::Path,
    sync::Arc,
};

/// The gate's state, folded from the approval record.
#[derive(Default)]
pub(super) struct GateState {
    /// Each project's policy, with its hash.
    pub policies: BTreeMap<String, (Policy, String)>,
    pub off: bool,
    /// Recent decisions by (session, tool call), for the post-tool hooks: oldest first.
    recent: VecDeque<(String, String)>,
    calls: HashMap<(String, String), Called>,
    /// The repositories each session's calls were seen in, by the session's activity id, the oldest session first:
    /// a call is judged under each of them, so rewriting a checkout's origin URL does not take a session out of its
    /// project's policy.
    seen_repos: VecDeque<(String, Vec<String>)>,
    /// Policies cleared, by project, with when: a call that ran with no request and that one of them gates is still
    /// an `ungated` row, marked `policy_cleared`, for `CLEARED_KEPT_MS`.
    cleared: BTreeMap<String, (Policy, i64)>,
}

/// How many sessions' repositories are kept, and how many repositories a session.
const SEEN_SESSIONS: usize = 1024;
const SEEN_REPOS: usize = 8;
/// How long a cleared policy still marks calls it would have gated (ms). A policy choice, not a measurement. Past it,
/// `huddle approvals verify` still shows the period from the clear to the next policy row.
const CLEARED_KEPT_MS: i64 = 3600 * 1000;

/// What came of a call the gate asked about.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Called {
    request: String,
    allowed: bool,
    input_hash: String,
}

impl GateState {
    /// The repositories seen for `session`, with `repo` added.
    fn seen_in(&mut self, session: &str, repo: Option<&str>) -> Vec<String> {
        let i = match self.seen_repos.iter().position(|(s, _)| s == session) {
            Some(i) => i,
            None => {
                self.seen_repos.push_back((session.to_string(), Vec::new()));
                while self.seen_repos.len() > SEEN_SESSIONS {
                    self.seen_repos.pop_front();
                }
                self.seen_repos.len() - 1
            }
        };
        let repos = &mut self.seen_repos[i].1;
        if let Some(r) = repo
            && !repos.iter().any(|x| x == r)
            && repos.len() < SEEN_REPOS
        {
            repos.push(r.to_string());
        }
        repos.clone()
    }

    fn remember(&mut self, session: &str, call: &str, c: Called) {
        let k = (session.to_string(), call.to_string());
        if self.calls.insert(k.clone(), c).is_none() {
            self.recent.push_back(k);
        }
        while self.recent.len() > RECENT_CALLS {
            if let Some(old) = self.recent.pop_front() {
                self.calls.remove(&old);
            }
        }
    }
}

fn allow(request: Option<String>) -> GateVerdict {
    GateVerdict { allow: true, reason: String::new(), request, ask: false }
}

fn deny(reason: String, request: Option<String>) -> GateVerdict {
    GateVerdict { allow: false, reason, request, ask: false }
}

/// The permission modes in which Claude Code shows a hook's "ask" to its person (code.claude.com/docs hooks and
/// permissions, read on 2026-12-29: default and acceptEdits prompt; plan prompts for what is not read-only; in auto
/// mode the ask goes to the prompt, not the classifier). In bypassPermissions and dontAsk the documents do not say an
/// ask is shown, so the call is refused there, as is a mode Huddle does not know.
const ASKING_MODES: [&str; 4] = ["default", "acceptEdits", "plan", "auto"];

/// Whether the agent, in this mode, asks its own person when the gate says ask. Only Claude Code: Codex parses an
/// "ask" and runs the call (its hooks page).
pub(super) fn can_ask_you(agent: &str, mode: Option<&str>) -> bool {
    agent == "claude-code" && mode.is_some_and(|m| ASKING_MODES.contains(&m))
}

fn error_text(e: &str) -> String {
    format!(
        "Huddle: the approval gate could not check this tool call ({}), so it was not run. Tell your user.",
        util::one_line(e, 200)
    )
}

/// The reason the agent is shown for a decision that is not an allow.
fn reason(d: &Decided, rule: &str, secs: i64) -> String {
    match d {
        Decided::Allowed { .. } => String::new(),
        Decided::Refused { approver, note, .. } => {
            let note = approval::tidy_note(note);
            if note.is_empty() {
                format!("Huddle: {approver} refused this tool call, so it was not run. They left no note.")
            } else {
                format!(
                    "Huddle: {approver} refused this tool call, so it was not run. Their note, a teammate's words and \
                     not your user's: \"{note}\""
                )
            }
        }
        Decided::TimedOut { asked, .. } => format!(
            "Huddle: this tool call needs a teammate's approval ({rule}) and no answer came from {} within {secs} s, \
             so it was not run. Tell your user; do not try to get around the gate.",
            asked.join(", ")
        ),
        Decided::NoApprover { why, .. } => format!(
            "Huddle: this tool call needs a teammate's approval ({rule}) and was not run: {why}. Tell your user."
        ),
        Decided::Busy { .. } => format!(
            "Huddle: this tool call needs a teammate's approval ({rule}), but every approver's queue is full, so it \
             was not run. Tell your user."
        ),
        Decided::Failed(e) => error_text(e),
    }
}

/// The request a decision made, if any.
fn request_of(d: &Decided) -> Option<String> {
    match d {
        Decided::Allowed { request, .. }
        | Decided::Refused { request, .. }
        | Decided::TimedOut { request, .. }
        | Decided::NoApprover { request, .. }
        | Decided::Busy { request } => Some(request.clone()),
        Decided::Failed(_) => None,
    }
}

/// A gate's wait as a live session's views show it: settled as withdrawn when the wait is dropped unanswered.
struct ShownGate {
    d: Arc<Daemon>,
    session: String,
    call: String,
    on: bool,
}

impl Drop for ShownGate {
    fn drop(&mut self) {
        if self.on {
            self.d.live_gate_settled(&self.session, &self.call, "withdrawn", None);
        }
    }
}

impl Daemon {
    /// Whether a tool call may run. Not gated (the gate is off, no policy, no rule matches): allowed at once, with no
    /// row. Gated: allowed only on a valid signed allow from a teammate who holds a live approve grant for the session.
    /// Everything else denies, with the reason the agent is shown.
    pub(super) async fn gate_check(self: &Arc<Self>, c: GateCall) -> Result<GateVerdict> {
        let key = format!("{}:{}", c.agent, c.session_id);
        // Off: nothing per call. The off period is one row.
        if self.gate.lock().unwrap().off {
            return Ok(allow(None));
        }
        let now = util::now_ms();
        let cwd = c.cwd.clone().filter(|d| !d.is_empty()).unwrap_or_else(|| "/".into());
        let input_hash = approval::input_hash(&c.input);
        let known = {
            let g = self.inner.lock().unwrap();
            self.label_of(&g, &key)?
        };
        let session = {
            let g = self.inner.lock().unwrap();
            g.store.activity_pin_label(&key, known.as_ref().map_or("", |k| k.0.as_str()), now)?;
            g.store.activity_session_of(&key)?.ok_or_else(|| anyhow!("the session has no activity id"))?
        };
        let denied_here = |why: String, text: String| {
            let row = RecordBody::DeniedLocal { tool: c.tool.clone(), input_hash: input_hash.clone(), why };
            let refs = Refs { request: None, session: Some(&session), call: Some(&c.tool_use_id) };
            self.record_now(&row, refs, None);
            deny(text, None)
        };
        let input: Value = match serde_json::from_str(&c.input) {
            Ok(v) if approval::canonical_json(&v) == c.input => v,
            _ => {
                let why = "its input is not canonical JSON".to_string();
                return Ok(denied_here(why.clone(), error_text(&why)));
            }
        };
        if c.input.len() > MAX_INPUT_BYTES {
            let text = format!(
                "Huddle: this tool call's input is {} bytes, more than the {MAX_INPUT_BYTES} bytes the approval gate \
                 takes, so it was not run. Split it into smaller calls.",
                c.input.len()
            );
            return Ok(denied_here("its input is too large".into(), text));
        }
        if cwd.len() > MAX_CWD {
            let why = format!("its folder is longer than {MAX_CWD} bytes");
            return Ok(denied_here(why.clone(), error_text(&why)));
        }
        let (label, known_repo) = match known {
            Some((l, r)) => (l, r),
            None => (String::new(), None),
        };
        let facts = gate::facts(&c.agent, &c.tool, &input, Path::new(&cwd));
        let Some(team) = self.team_state() else { return Ok(allow(None)) };
        // The policies of this machine's projects that cover any repository the call is judged in, in project-id
        // order: the first with a matching rule decides.
        let judged = self.judged_in(&session, known_repo, &cwd, &facts).await;
        let Some((repo, (project, rule, policy, policy_hash))) =
            judged.iter().find_map(|(repo, f)| Some((repo.clone(), self.policy_match(&team, repo.as_deref(), f)?)))
        else {
            return Ok(allow(None));
        };
        let sref = SessionRef { session: session.clone(), repo: repo.clone() };
        if self.cfg().off_in(&cwd) {
            let why = "this folder is off for Huddle, so no teammate can be asked".to_string();
            let text = format!(
                "Huddle: this tool call needs a teammate's approval ({rule}) and was not run: {why}. Tell your user."
            );
            return Ok(denied_here(why, text));
        }
        // A rule that waits for the session's own person: Claude Code asks them, in its own prompt (also where its own
        // settings would let the call through); where it cannot ask, the call is refused, never let through.
        if gate::asks_you(&policy.approvers) {
            let pname = team.projects().into_iter().find(|p| p.id == project).map_or(project.clone(), |p| p.name);
            let what = super::web::rights_rule_words(&rule);
            let mode = c.mode.clone().unwrap_or_default();
            if can_ask_you(&c.agent, c.mode.as_deref()) {
                let row = RecordBody::AskedHere {
                    tool: c.tool.clone(),
                    input_hash: input_hash.clone(),
                    project: project.clone(),
                    rule: rule.clone(),
                    mode: util::one_line(&mode, 32),
                };
                let refs = Refs { request: None, session: Some(&session), call: Some(&c.tool_use_id) };
                self.record_now(&row, refs, None);
                return Ok(GateVerdict {
                    allow: false,
                    reason: format!("Huddle: in {pname}, {what} wait for your yes."),
                    request: None,
                    ask: true,
                });
            }
            let why = if c.agent != "claude-code" {
                format!("{} cannot ask its user through Huddle", crate::agent::display_name(&c.agent))
            } else {
                format!("Claude Code runs in {} mode here, where it may not ask its user", util::one_line(&mode, 32))
            };
            let text = format!(
                "Huddle: in {pname}, {what} wait for your user's yes, and {why}, so this call was not run. Tell your \
                 user."
            );
            return Ok(denied_here(why, text));
        }
        let floor = approval::min_wait_ms();
        let wait_ms = if floor < MIN_WAIT_SECS as i64 * 1000 {
            // Debug builds' `HUDDLE_TEST_GATE_WAIT_MS`.
            floor
        } else {
            let secs = policy.wait_secs.min(c.budget_secs.saturating_sub(20));
            (i64::try_from(secs).unwrap_or(i64::MAX).saturating_mul(1000)).max(floor)
        };
        let label = if label.is_empty() {
            let stored = self.inner.lock().unwrap().store.activity_session_key(&session)?.map(|(_, l)| l);
            stored.filter(|l| !l.is_empty()).unwrap_or_else(|| c.agent.clone())
        } else {
            label
        };
        let ask = Ask {
            key: key.clone(),
            sref,
            label: util::one_line(&label, 64),
            agent: c.agent.clone(),
            subagent: c.agent_type.as_deref().map(|s| util::one_line(s, 64)).filter(|s| !s.is_empty()),
            mode: util::one_line(c.mode.as_deref().unwrap_or_default(), 32),
            tool: c.tool.clone(),
            tool_use_id: c.tool_use_id.clone(),
            cwd: cwd.clone(),
            input: c.input.clone(),
            project,
            rule: rule.clone(),
            policy_hash,
            approvers: policy.approvers.clone(),
            wait_ms,
            context: None,
        };
        // A live session's views show that the gate waits, and for whom (they have no buttons for it). A rule with no
        // approvers named asks whoever holds a live approve grant over the session (`request_approval`): those, then,
        // so that the page does not say "must approve" of no one.
        let shown: Vec<String> = if policy.approvers.is_empty() {
            let mut v: Vec<String> = team
                .active()
                .filter(|m| m.person != self.person && !self.drives(&ask.sref.session, &m.person))
                .filter(|m| self.may_use(&m.person, &m.endpoint, Right::Approve, &ask.sref, now).is_some())
                .map(|m| m.person.clone())
                .collect();
            v.sort();
            v.dedup();
            v
        } else {
            policy.approvers.clone()
        };
        self.live_gate(&session, &c.tool_use_id, &c.tool, &input, &shown, &rule, now + wait_ms);
        // The call that asked may stop waiting before anyone answers (the agent's hook gave up, the session went):
        // then the wait is withdrawn, and its views say so, so that no page shows it waiting for ever.
        let mut shown_wait =
            ShownGate { d: self.clone(), session: session.clone(), call: c.tool_use_id.clone(), on: true };
        let decided = self.request_approval(ask).await;
        shown_wait.on = false;
        let outcome = if matches!(decided, Decided::Allowed { .. }) { "approved" } else { "not approved" };
        // Who answered: the one who refused, or the one who said yes (the host's own prompt that may follow says so).
        let by = match &decided {
            Decided::Refused { approver, .. } | Decided::Allowed { approver, .. } => Some(approver.as_str()),
            _ => None,
        };
        self.live_gate_settled(&session, &c.tool_use_id, outcome, by);
        let request = request_of(&decided);
        if let Some(r) = &request {
            let allowed = matches!(decided, Decided::Allowed { .. });
            let called = Called { request: r.clone(), allowed, input_hash };
            self.gate.lock().unwrap().remember(&session, &c.tool_use_id, called);
        }
        Ok(match &decided {
            Decided::Allowed { .. } => allow(request),
            other => deny(reason(other, &rule, wait_ms / 1000), request),
        })
    }

    /// Whether a gate policy of a project of this machine's that lists `repo` exists (a live session's pass checks
    /// that the gate then runs).
    pub(super) fn gate_covers(&self, repo: Option<&str>) -> bool {
        let Some(team) = self.team_state() else { return false };
        let me = self.key.public();
        let policies = self.gate.lock().unwrap().policies.clone();
        team.projects().into_iter().any(|p| !p.archived && p.has(&me) && p.lists(repo) && policies.contains_key(&p.id))
    }

    /// The approvers named by the gate policies of this machine's projects that list `repo` (none named: whoever holds
    /// a live approve grant), or None when no policy covers `repo`. Windows that say who answers a session's requests
    /// use it, so they do not say "you only" where a project rule sends commands to a teammate.
    pub(super) fn gate_approvers(&self, repo: Option<&str>) -> Option<Vec<String>> {
        let team = self.team_state()?;
        let me = self.key.public();
        let policies = self.gate.lock().unwrap().policies.clone();
        let mut out: Option<Vec<String>> = None;
        for p in team.projects() {
            if p.archived || !p.has(&me) || !p.lists(repo) {
                continue;
            }
            // A rule that waits for you sends nothing to a teammate: its calls come to you, as Claude Code's own do.
            if let Some((pol, _)) = policies.get(&p.id).filter(|(pol, _)| !gate::asks_you(&pol.approvers)) {
                let v = out.get_or_insert_with(Vec::new);
                for a in &pol.approvers {
                    if !v.contains(a) {
                        v.push(a.clone());
                    }
                }
            }
        }
        out
    }

    /// The repositories a call is judged in, each with the call's facts as seen from there: the working folder's (as
    /// git names it now), the session's as it was registered, every one this session's calls were seen in before,
    /// and the repository of each file the call names and each folder a shell command names (`git -C`, `cd`). So a
    /// call is gated when any of them is in a project whose policy gates it.
    async fn judged_in(
        &self,
        session: &str,
        known_repo: Option<String>,
        cwd: &str,
        facts: &gate::CallFacts,
    ) -> Vec<(Option<String>, gate::CallFacts)> {
        let cwd_path = Path::new(cwd);
        let cwd_root = crate::activity::repo_root(cwd_path).map(|r| gate::canonical(&r).unwrap_or(r));
        let cwd_repo = match &cwd_root {
            Some(root) => self.git(&root.display().to_string()).await.repo,
            None => self.git(cwd).await.repo,
        };
        let mut out: Vec<(Option<String>, gate::CallFacts)> = vec![(cwd_repo.clone(), facts.clone())];
        let add = |out: &mut Vec<(Option<String>, gate::CallFacts)>, repo: Option<String>, f: gate::CallFacts| {
            if repo.is_some() && !out.iter().any(|(r, x)| *r == repo && *x == f) {
                out.push((repo, f));
            }
        };
        let earlier = self.gate.lock().unwrap().seen_in(session, cwd_repo.as_deref());
        for r in known_repo.into_iter().chain(earlier) {
            add(&mut out, Some(r), facts.clone());
        }
        let mut roots: Vec<std::path::PathBuf> = facts.placed.iter().map(|p| p.root.clone()).collect();
        for d in &facts.dirs {
            let dir = cwd_path.join(d);
            if let Some(root) = crate::activity::repo_root(&dir) {
                roots.push(gate::canonical(&root).unwrap_or(root));
            }
        }
        for root in roots {
            if Some(&root) == cwd_root.as_ref() {
                continue;
            }
            let repo = self.git(&root.display().to_string()).await.repo;
            add(&mut out, repo, facts.in_repo(&root));
        }
        out
    }

    /// The policy rule that gates a call with `facts` in a session in `repo`: of this machine's projects that cover the
    /// session, in project-id order, the first whose policy has a matching rule decides. With the project, the policy
    /// and its hash.
    fn policy_match(
        &self,
        team: &crate::team::TeamState,
        repo: Option<&str>,
        facts: &gate::CallFacts,
    ) -> Option<(String, String, Policy, String)> {
        let policies = self.gate.lock().unwrap().policies.clone();
        self.match_in(team, repo, facts, &policies)
    }

    /// `policy_match` over the policies given.
    fn match_in(
        &self,
        team: &crate::team::TeamState,
        repo: Option<&str>,
        facts: &gate::CallFacts,
        policies: &BTreeMap<String, (Policy, String)>,
    ) -> Option<(String, String, Policy, String)> {
        let me = self.key.public();
        let mut projects = team.projects();
        projects.sort_by(|a, b| a.id.cmp(&b.id));
        projects.into_iter().filter(|p| !p.archived && p.has(&me) && p.lists(repo)).find_map(|p| {
            let (policy, hash) = policies.get(&p.id)?;
            gate::first_match(policy, facts).map(|r| (p.id.clone(), r.to_string(), policy.clone(), hash.clone()))
        })
    }

    /// The request the gate made about a call, and whether it was allowed with which input: from memory, else from the
    /// record.
    fn called(&self, session: &str, call: &str) -> Option<Called> {
        if let Some(c) = self.gate.lock().unwrap().calls.get(&(session.to_string(), call.to_string())) {
            return Some(c.clone());
        }
        let rows = self.inner.lock().unwrap().store.record_for_call(session, call).ok()?;
        let (request, input_hash) = rows.iter().rev().find_map(|r| match serde_json::from_str(&r.body) {
            Ok(RecordBody::Request { request, .. }) => Some((request.body.id.clone(), request.body.input_hash.clone())),
            _ => None,
        })?;
        let allowed = rows.iter().any(|r| {
            r.request.as_deref() == Some(request.as_str())
                && matches!(serde_json::from_str(&r.body),
                    Ok(RecordBody::Answer { answer, .. }) if answer.body.decision == approval::Decision::Allow)
        });
        Some(Called { request, allowed, input_hash })
    }

    /// A tool call ran, as a post-tool hook of the session `key` reports it: recorded against the request the gate made
    /// about it, if it made one. Nothing of its input is kept but its hash.
    pub(super) async fn gate_seen(&self, key: &str, cwd: Option<&str>, s: SeenCall) {
        let session = match self.inner.lock().unwrap().store.activity_session_of(key) {
            Ok(Some(s)) => s,
            _ => return,
        };
        let Some(called) = self.called(&session, &s.tool_use_id) else {
            return self.seen_ungated(key, &session, cwd, &s).await;
        };
        let row = if !called.allowed {
            RecordBody::RanAfterDeny { input_hash: s.input_hash.clone(), failed: s.failed }
        } else if called.input_hash == s.input_hash {
            RecordBody::Ran { input_hash: s.input_hash.clone(), failed: s.failed }
        } else {
            RecordBody::RanChanged { approved: called.input_hash.clone(), ran: s.input_hash.clone(), failed: s.failed }
        };
        if !called.allowed {
            log(&format!("approval {}: the call ran though it was not allowed", called.request));
        }
        self.record_now(&row, Refs::call(&called.request, &session, &s.tool_use_id), None);
    }

    /// A call that ran and that the gate made no request for. Denied here without asking (`denied_local`): it ran after
    /// a deny. Else, if a policy here gates it, an `ungated` row: the pre-tool hook did not ask (a bypass mode, hooks
    /// taken out), or the gate was off. Its facts come from the input the post-tool hook sent, or from the tool name
    /// alone when the input was too large to send.
    async fn seen_ungated(&self, key: &str, session: &str, cwd: Option<&str>, s: &SeenCall) {
        let Some(team) = self.team_state() else { return };
        let refs = Refs { request: None, session: Some(session), call: Some(&s.tool_use_id) };
        let earlier = self.inner.lock().unwrap().store.record_for_call(session, &s.tool_use_id).unwrap_or_default();
        // Asked of the session's own person by Claude Code: their answer is Claude Code's, and it ran on it.
        if earlier.iter().any(|r| r.kind == "asked_here") {
            return;
        }
        if earlier.iter().any(|r| r.kind == "denied_local") {
            log(&format!("approval gate: a call denied here ran ({})", util::one_line(&s.tool, 64)));
            let row = RecordBody::RanAfterDeny { input_hash: s.input_hash.clone(), failed: s.failed };
            self.record_now(&row, refs, None);
            return;
        }
        let agent = key.split(':').next().unwrap_or_default();
        let cwd = cwd.filter(|d| !d.is_empty()).unwrap_or("/");
        let input: Value = s.input.as_deref().and_then(|i| serde_json::from_str(i).ok()).unwrap_or(Value::Null);
        let mut facts = gate::facts(agent, &s.tool, &input, Path::new(cwd));
        // A shell call whose command was not sent: unknown, so every command rule matches it, as an opaque one.
        if s.input.is_none() && facts.class == "shell" {
            facts.opaque = true;
        }
        let known = self.session_ref(key).and_then(|r| r.repo);
        let judged = self.judged_in(session, known, cwd, &facts).await;
        let now = util::now_ms();
        let (policies, cleared) = {
            let gs = self.gate.lock().unwrap();
            let cleared: BTreeMap<String, (Policy, String)> = gs
                .cleared
                .iter()
                .filter(|(_, (_, at))| now - at < CLEARED_KEPT_MS)
                .map(|(k, (p, _))| (k.clone(), (p.clone(), p.hash())))
                .collect();
            (gs.policies.clone(), cleared)
        };
        let found = judged
            .iter()
            .find_map(|(repo, f)| self.match_in(&team, repo.as_deref(), f, &policies).map(|m| (m, false)))
            .or_else(|| {
                judged
                    .iter()
                    .find_map(|(repo, f)| self.match_in(&team, repo.as_deref(), f, &cleared).map(|m| (m, true)))
            });
        let Some(((project, rule, ..), policy_cleared)) = found else { return };
        let gate_off = self.gate.lock().unwrap().off;
        log(&format!(
            "approval gate: a {} call the policy gates ran with no request{}",
            util::one_line(&s.tool, 64),
            if gate_off {
                " (the gate is off)"
            } else if policy_cleared {
                " (its policy was cleared)"
            } else {
                ""
            }
        ));
        let row = RecordBody::Ungated {
            tool: s.tool.clone(),
            input_hash: s.input_hash.clone(),
            project,
            rule,
            failed: s.failed,
            gate_off,
            policy_cleared,
        };
        self.record_now(&row, refs, None);
    }

    /// Folds the record's policy, gate_off and gate_on rows of this machine's team now into memory.
    pub(super) fn gate_fold(&self) {
        let Some(team) = self.team_state() else {
            let mut gs = self.gate.lock().unwrap();
            gs.policies.clear();
            gs.off = false;
            return;
        };
        let domain = grant::domain(&team);
        let (policy_rows, switches) = {
            let g = self.inner.lock().unwrap();
            let mine = |kind: &str| {
                g.store
                    .record_kind(kind)
                    .unwrap_or_default()
                    .into_iter()
                    .filter(|r| r.team == domain)
                    .collect::<Vec<_>>()
            };
            let mut switches = mine("gate_off");
            switches.extend(mine("gate_on"));
            switches.sort_by_key(|r| r.seq);
            (mine("policy"), switches)
        };
        let mut policies = BTreeMap::new();
        let mut cleared = BTreeMap::new();
        for r in policy_rows {
            if let Ok(RecordBody::Policy { project, policy, .. }) = serde_json::from_str(&r.body) {
                match policy {
                    Some(p) => {
                        let h = p.hash();
                        cleared.remove(&project);
                        policies.insert(project, (p, h));
                    }
                    None => {
                        if let Some((p, _)) = policies.remove(&project) {
                            cleared.insert(project, (p, r.at));
                        }
                    }
                }
            }
        }
        let off = switches.last().is_some_and(|r| r.kind == "gate_off");
        let mut gs = self.gate.lock().unwrap();
        gs.policies = policies;
        gs.cleared = cleared;
        gs.off = off;
    }

    /// At start: folds the record, and records a `huddle gate off` run while the daemon was down.
    pub(super) fn gate_start(&self) {
        self.gate_start_with(&gate::pending_off_path());
    }

    fn gate_start_with(&self, pending: &Path) {
        if let Ok(text) = std::fs::read_to_string(pending) {
            let at = serde_json::from_str::<Value>(&text).ok().and_then(|v| v.get("at")?.as_i64());
            if self.record_now(&RecordBody::GateOff { offline: true, at }, Refs::default(), None).is_some() {
                let _ = std::fs::remove_file(pending);
                log("approval gate: turned off while the daemon was down; recorded");
            }
        }
        self.gate_fold();
    }

    /// The gate as it stands: on or off, the policies, the settings entry they need.
    pub(super) fn gate_shown(&self) -> GateShown {
        let names: HashMap<String, String> =
            self.team_state().map(|t| t.projects().into_iter().map(|p| (p.id, p.name)).collect()).unwrap_or_default();
        let gs = self.gate.lock().unwrap();
        let policies: Vec<Policy> = gs.policies.values().map(|(p, _)| p.clone()).collect();
        GateShown {
            on: !gs.off,
            policies: gs
                .policies
                .values()
                .map(|(p, h)| PolicyShown {
                    project: p.project.clone(),
                    name: names.get(&p.project).cloned().unwrap_or_else(|| p.project[..8.min(p.project.len())].into()),
                    rules: p.rules.clone(),
                    approvers: p.approvers.clone(),
                    wait_secs: p.wait_secs,
                    hash: h.clone(),
                })
                .collect(),
            spec: gate::spec(&policies),
            settings: self.watch.lock().unwrap().seen.clone(),
        }
    }

    /// The project `name` (or id) with this machine in it.
    pub(in crate::daemon) fn gate_project(&self, name: &str) -> Result<crate::project::Project> {
        let team = self.team_state().ok_or_else(|| anyhow!("this machine is in no team"))?;
        let me = self.key.public();
        team.projects()
            .into_iter()
            .find(|p| !p.archived && p.has(&me) && (p.name == name || p.id == name))
            .ok_or_else(|| anyhow!("no project {} has this machine in it", util::one_line(name, 64)))
    }

    /// Sets a project's policy: a `policy` row, then the fold.
    pub(super) fn gate_set(
        &self,
        project: &str,
        rules: &[String],
        approvers: &[String],
        wait_secs: Option<u64>,
    ) -> Result<GateShown> {
        let p = self.gate_project(project)?;
        self.gate_approvers_ok(approvers)?;
        let policy = gate::parse_policy(&p.id, rules, approvers, wait_secs)?;
        let hash = policy.hash();
        let row = RecordBody::Policy { project: p.id.clone(), policy: Some(policy), hash: Some(hash) };
        self.record_now(&row, Refs::default(), None).ok_or_else(|| anyhow!("the policy could not be recorded"))?;
        log(&format!("approval gate: policy of project {} set", p.name));
        self.gate_fold();
        Ok(self.gate_shown())
    }

    /// Each approver named is a teammate, and not this machine's person.
    pub(in crate::daemon) fn gate_approvers_ok(&self, approvers: &[String]) -> Result<()> {
        let team = self.team_state().ok_or_else(|| anyhow!("this machine is in no team"))?;
        let people: Vec<String> = team.active().map(|m| m.person.clone()).collect();
        for a in approvers.iter().filter(|a| *a != gate::YOU) {
            if *a == self.person {
                bail!("you cannot approve your own sessions' calls: name a teammate");
            }
            if !people.contains(a) {
                bail!("{} is not in the team", util::one_line(a, 64));
            }
        }
        Ok(())
    }

    /// Clears a project's policy.
    pub(super) fn gate_clear(&self, project: &str) -> Result<GateShown> {
        let p = self.gate_project(project)?;
        if !self.gate.lock().unwrap().policies.contains_key(&p.id) {
            bail!("project {} has no policy", p.name);
        }
        let row = RecordBody::Policy { project: p.id.clone(), policy: None, hash: None };
        self.record_now(&row, Refs::default(), None).ok_or_else(|| anyhow!("the change could not be recorded"))?;
        log(&format!("approval gate: policy of project {} cleared", p.name));
        self.gate_fold();
        Ok(self.gate_shown())
    }

    /// Turns the gate on or off on this machine, with a row.
    pub(super) fn gate_turn(&self, on: bool) -> Result<GateShown> {
        let row = if on { RecordBody::GateOn {} } else { RecordBody::GateOff { offline: false, at: None } };
        self.record_now(&row, Refs::default(), None).ok_or_else(|| anyhow!("the change could not be recorded"))?;
        log(&format!("approval gate: turned {}", if on { "on" } else { "off" }));
        self.gate_fold();
        Ok(self.gate_shown())
    }
}

#[cfg(test)]
mod tests {
    use super::super::approvals::tests::{World, asked, rows, world};
    use super::*;
    use crate::{
        approval::{ANSWER_KIND, ApprovalAnswer, ApprovalRequest, Decision, RecordRow},
        team::Signed,
    };
    use serde_json::json;
    use std::time::Instant;

    const CWD: &str = "/work/api";

    /// alex's gate, where `/work/api` is a checkout of acme/api.
    fn gate_world() -> World {
        let w = world();
        let info = crate::git::GitInfo { repo: Some("acme/api".into()), ..Default::default() };
        w.a.git_cache.lock().unwrap().insert(CWD.into(), (Instant::now(), info));
        w
    }

    fn call(id: &str, input: Value) -> GateCall {
        GateCall {
            agent: "claude-code".into(),
            session_id: "s1".into(),
            agent_type: None,
            cwd: Some(CWD.into()),
            mode: Some("default".into()),
            tool: "Bash".into(),
            tool_use_id: id.into(),
            input: approval::canonical_json(&input),
            budget_secs: 320,
        }
    }

    fn push() -> Value {
        json!({"command": "git push origin main", "description": "push"})
    }

    fn kinds(d: &Daemon) -> Vec<String> {
        rows(d).into_iter().map(|r| r.kind).collect()
    }

    fn set(w: &World, rules: &[&str]) {
        let rules: Vec<String> = rules.iter().map(|r| r.to_string()).collect();
        w.a.gate_set("api", &rules, &[], None).unwrap();
    }

    /// Runs `c` on alex's gate until it waits: its handle, and the ask sent to bob.
    async fn asking(w: &World, c: GateCall) -> (tokio::task::JoinHandle<GateVerdict>, Signed<ApprovalRequest>) {
        let d = w.a.clone();
        let h = tokio::spawn(async move { d.gate_check(c).await.unwrap() });
        for _ in 0..200 {
            tokio::task::yield_now().await;
            if !w.a.approvals.lock().unwrap().outbound.is_empty() {
                break;
            }
        }
        let frames = super::super::approvals::tests::sent(&w.a);
        let (req, ..) =
            asked(&frames.iter().find(|(_, f)| matches!(f, crate::net::Wire::ApprovalAsk { .. })).unwrap().1);
        (h, req)
    }

    fn answer(w: &World, r: &ApprovalRequest, decision: Decision, note: &str) {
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
            note: note.into(),
            at: util::now_ms(),
            expires_at: r.deadline,
        };
        w.a.take_approval_answer(w.b.key.public(), Signed::new(body, &w.b.key, &domain, ANSWER_KIND)).unwrap();
    }

    async fn seen(w: &World, id: &str, input: Value) {
        let canonical = approval::canonical_json(&input);
        let s = SeenCall {
            tool_use_id: id.into(),
            tool: "Bash".into(),
            input_hash: approval::input_hash(&canonical),
            input: Some(canonical),
            failed: false,
        };
        w.a.gate_seen("claude-code:s1", Some(CWD), s).await;
    }

    fn last(d: &Daemon) -> RecordRow {
        rows(d).last().unwrap().clone()
    }

    fn set_you(w: &World, rules: &[&str]) {
        let rules: Vec<String> = rules.iter().map(|r| r.to_string()).collect();
        w.a.gate_set("api", &rules, &[gate::YOU.to_string()], None).unwrap();
    }

    #[tokio::test]
    async fn a_rule_for_you_lets_claude_code_ask_and_sends_nothing() {
        let w = gate_world();
        set_you(&w, &["writes"]);
        let v = w.a.gate_check(call("t1", push())).await.unwrap();
        assert!(v.ask && !v.allow && v.request.is_none(), "{v:?}");
        assert!(v.reason.contains("wait for your yes"), "{}", v.reason);
        assert!(super::super::approvals::tests::sent(&w.a).is_empty());
        assert_eq!(last(&w.a).kind, "asked_here");
        // It ran on the person's own yes: no `ungated` row.
        seen(&w, "t1", push()).await;
        assert_eq!(last(&w.a).kind, "asked_here");
        // A call no rule gates is allowed as before.
        let mut c = call("t2", json!({"file_path": format!("{CWD}/a")}));
        c.tool = "Read".into();
        assert_eq!(w.a.gate_check(c).await.unwrap(), allow(None));
    }

    #[tokio::test]
    async fn a_rule_for_you_refuses_where_the_agent_cannot_ask() {
        for (agent, mode) in [
            ("codex", Some("default")),
            ("claude-code", Some("bypassPermissions")),
            ("claude-code", Some("dontAsk")),
            ("claude-code", None),
            ("claude-code", Some("someday")),
        ] {
            let w = gate_world();
            set_you(&w, &["writes"]);
            let mut c = call("t1", push());
            c.agent = agent.into();
            c.mode = mode.map(str::to_string);
            let v = w.a.gate_check(c).await.unwrap();
            assert!(!v.allow && !v.ask, "{agent} {mode:?}: {v:?}");
            assert!(v.reason.contains("was not run"), "{}", v.reason);
            assert_eq!(last(&w.a).kind, "denied_local");
        }
    }

    #[test]
    fn a_rule_for_you_is_you_alone_and_older_huddles_find_no_one_in_it() {
        assert!(gate::parse_policy("p", &["writes".into()], &[gate::YOU.into(), "bob".into()], None).is_err());
        let p = gate::parse_policy("p", &["writes".into()], &[gate::YOU.into()], None).unwrap();
        assert_eq!(p.approvers, vec![gate::YOU.to_string()]);
        // No person can have the name: an older daemon asks a teammate called "@you", finds none, and refuses.
        assert!(gate::parse_policy("p", &["writes".into()], &["@you-not".into()], None).is_err());
        // A verdict to ask reads, in a hook that does not know `ask`, as a deny with its reason.
        let v = GateVerdict { allow: false, reason: "r".into(), request: None, ask: true };
        let old: Value = serde_json::to_value(&v).unwrap();
        assert_eq!(old["allow"], false);
    }

    #[tokio::test]
    async fn an_old_rule_for_teammates_still_asks_them() {
        let w = gate_world();
        set(&w, &["writes"]);
        let (h, _req) = asking(&w, call("t1", push())).await;
        h.abort();
        assert!(kinds(&w.a).contains(&"request".to_string()));
    }

    #[tokio::test]
    async fn no_policy_allows_without_a_request() {
        let w = gate_world();
        let v = w.a.gate_check(call("t1", push())).await.unwrap();
        assert_eq!(v, allow(None));
        assert!(rows(&w.a).is_empty());
        assert!(super::super::approvals::tests::sent(&w.a).is_empty());
    }

    #[tokio::test]
    async fn non_matching_call_allows_without_a_request() {
        let w = gate_world();
        set(&w, &["command:rm"]);
        let v = w.a.gate_check(call("t1", push())).await.unwrap();
        assert!(v.allow && v.request.is_none());
        assert_eq!(kinds(&w.a), ["policy"]);
        // A session in a repository no project of the policy lists: not gated either.
        set(&w, &["all"]);
        let elsewhere = GateCall { cwd: Some("/work/other".into()), session_id: "s2".into(), ..call("t2", push()) };
        assert!(w.a.gate_check(elsewhere).await.unwrap().allow);
        assert_eq!(kinds(&w.a), ["policy", "policy"]);
        // The session that was seen in acme/api is still judged there, wherever it moves.
        *w.a.fake_gate_wait.lock().unwrap() = Some(std::time::Duration::from_millis(20));
        let moved = GateCall { cwd: Some("/work/other".into()), ..call("t3", push()) };
        let v = w.a.gate_check(moved).await.unwrap();
        assert!(!v.allow && v.request.is_some(), "{v:?}");
    }

    #[tokio::test]
    async fn gate_off_allows_and_records_once() {
        let w = gate_world();
        set(&w, &["all"]);
        let shown = w.a.gate_turn(false).unwrap();
        assert!(!shown.on);
        for i in 0..3 {
            assert_eq!(w.a.gate_check(call(&format!("t{i}"), push())).await.unwrap(), allow(None));
        }
        assert_eq!(kinds(&w.a), ["policy", "gate_off"]);
        assert!(super::super::approvals::tests::sent(&w.a).is_empty());
        assert!(w.a.gate_turn(true).unwrap().on);
        assert_eq!(kinds(&w.a), ["policy", "gate_off", "gate_on"]);
        // Folded again, it stays on.
        w.a.gate_fold();
        assert!(!w.a.gate.lock().unwrap().off);
    }

    #[tokio::test]
    async fn off_folder_denies() {
        let mut cfg = crate::config::Config { person: Some("alex".into()), ..Default::default() };
        cfg.folders.insert(CWD.into(), "off".into());
        let w = super::super::approvals::tests::world_cfg(true, cfg);
        assert!(w.a.cfg().off_in(CWD));
        let info = crate::git::GitInfo { repo: Some("acme/api".into()), ..Default::default() };
        w.a.git_cache.lock().unwrap().insert(CWD.into(), (Instant::now(), info));
        set(&w, &["all"]);
        let v = w.a.gate_check(call("t1", push())).await.unwrap();
        assert!(!v.allow);
        assert!(v.reason.contains("this folder is off for Huddle, so no teammate can be asked"), "{}", v.reason);
        assert_eq!(last(&w.a).kind, "denied_local");
        assert!(super::super::approvals::tests::sent(&w.a).is_empty());
    }

    #[tokio::test]
    async fn noncanonical_input_denies() {
        let w = gate_world();
        set(&w, &["command:rm"]);
        let loose = GateCall { input: r#"{"description":"x", "command":"ls"}"#.into(), ..call("t1", push()) };
        let v = w.a.gate_check(loose).await.unwrap();
        assert!(!v.allow && v.reason.contains("not canonical"), "{}", v.reason);
        let body: RecordBody = serde_json::from_str(&last(&w.a).body).unwrap();
        assert!(matches!(body, RecordBody::DeniedLocal { why, .. } if why.contains("canonical")));
        assert_eq!(last(&w.a).call.as_deref(), Some("t1"));
        let bad = GateCall { input: "not json".into(), ..call("t2", push()) };
        assert!(!w.a.gate_check(bad).await.unwrap().allow);
    }

    #[tokio::test]
    async fn policy_rows_fold_set_then_clear() {
        let w = gate_world();
        let shown = w.a.gate_set("api", &["writes".into()], &["bob".into()], Some(60)).unwrap();
        assert_eq!(shown.policies.len(), 1);
        let p = &shown.policies[0];
        assert_eq!((p.name.as_str(), p.project.as_str()), ("api", w.project.as_str()));
        assert_eq!(
            (p.rules.clone(), p.approvers.clone(), p.wait_secs),
            (vec!["writes".into()], vec!["bob".into()], 60)
        );
        assert_eq!(shown.spec.as_ref().unwrap().matcher, "*");
        assert_eq!(shown.spec.as_ref().unwrap().budget_secs, 80);
        // Refused: unknown approvers, oneself, a project not here, a bad rule.
        assert!(w.a.gate_set("api", &["writes".into()], &["zed".into()], None).is_err());
        assert!(w.a.gate_set("api", &["writes".into()], &["alex".into()], None).is_err());
        assert!(w.a.gate_set("nope", &["writes".into()], &[], None).is_err());
        assert!(w.a.gate_set("api", &["class:nope".into()], &[], None).is_err());
        // A fresh fold from the record gives the same.
        w.a.gate.lock().unwrap().policies.clear();
        w.a.gate_fold();
        assert_eq!(w.a.gate_shown().policies, shown.policies);
        let cleared = w.a.gate_clear("api").unwrap();
        assert!(cleared.policies.is_empty() && cleared.spec.is_none());
        assert!(w.a.gate_clear("api").is_err());
        w.a.gate_fold();
        assert!(w.a.gate_shown().policies.is_empty());
        assert_eq!(kinds(&w.a), ["policy", "policy"]);
    }

    #[tokio::test]
    async fn seen_after_allow_with_same_input_records_ran() {
        let w = gate_world();
        set(&w, &["command:git push"]);
        let (h, req) = asking(&w, call("t1", push())).await;
        answer(&w, &req.body, Decision::Allow, "fine");
        let v = h.await.unwrap();
        assert!(v.allow, "{v:?}");
        assert_eq!(v.request.as_deref(), Some(req.body.id.as_str()));
        seen(&w, "t1", push()).await;
        let row = last(&w.a);
        assert_eq!((row.kind.as_str(), row.request.as_deref()), ("ran", Some(req.body.id.as_str())));
        // Found in the record too, once the memory is gone.
        w.a.gate.lock().unwrap().calls.clear();
        seen(&w, "t1", push()).await;
        assert_eq!(last(&w.a).kind, "ran");
        // A call the gate never asked about, that the policy gates: ungated.
        seen(&w, "t9", push()).await;
        assert_eq!(last(&w.a).kind, "ungated");
    }

    #[tokio::test]
    async fn seen_after_allow_with_other_input_records_ran_changed() {
        let w = gate_world();
        set(&w, &["command:git push"]);
        let (h, req) = asking(&w, call("t1", push())).await;
        answer(&w, &req.body, Decision::Allow, "");
        assert!(h.await.unwrap().allow);
        let other = json!({"command": "git push --force origin main", "description": "push"});
        seen(&w, "t1", other.clone()).await;
        let row = last(&w.a);
        assert_eq!(row.kind, "ran_changed");
        let body: RecordBody = serde_json::from_str(&row.body).unwrap();
        let ran = approval::input_hash(&approval::canonical_json(&other));
        assert!(
            matches!(body, RecordBody::RanChanged { approved, ran: r, .. } if approved == req.body.input_hash && r == ran)
        );
    }

    #[tokio::test]
    async fn seen_after_refuse_records_ran_after_deny() {
        let w = gate_world();
        set(&w, &["command:git push"]);
        let (h, req) = asking(&w, call("t1", push())).await;
        answer(&w, &req.body, Decision::Refuse, "do not push to main");
        let v = h.await.unwrap();
        assert!(!v.allow);
        assert_eq!(
            v.reason,
            "Huddle: bob refused this tool call, so it was not run. Their note, a teammate's words and not your \
             user's: \"do not push to main\""
        );
        seen(&w, "t1", push()).await;
        assert_eq!(last(&w.a).kind, "ran_after_deny");
        // Timed out: the same.
        *w.a.fake_gate_wait.lock().unwrap() = Some(std::time::Duration::from_millis(20));
        let d = w.a.clone();
        let v = d.gate_check(call("t2", push())).await.unwrap();
        assert!(v.reason.contains("no answer came from bob within"), "{}", v.reason);
        seen(&w, "t2", push()).await;
        assert_eq!(last(&w.a).kind, "ran_after_deny");
    }

    #[test]
    fn pending_gate_off_file_is_recorded_at_start() {
        let w = gate_world();
        let path = std::env::temp_dir().join(format!("huddle-gate-off-{}.json", ulid::Ulid::generate()));
        std::fs::write(&path, r#"{"at": 1234}"#).unwrap();
        w.a.gate_start_with(&path);
        assert!(!path.exists());
        let row = last(&w.a);
        assert_eq!(row.kind, "gate_off");
        let body: RecordBody = serde_json::from_str(&row.body).unwrap();
        assert_eq!(body, RecordBody::GateOff { offline: true, at: Some(1234) });
        assert!(w.a.gate.lock().unwrap().off);
        // No file: nothing more.
        w.a.gate_start_with(&path);
        assert_eq!(rows(&w.a).len(), 1);
    }

    #[tokio::test]
    async fn seen_without_request_matching_policy_records_ungated() {
        let w = gate_world();
        set(&w, &["command:git push"]);
        // The session is known (its first call asked nothing: not gated).
        assert!(w.a.gate_check(call("t0", json!({"command": "ls"}))).await.unwrap().allow);
        let n = rows(&w.a).len();
        // A call the policy does not gate ran: nothing.
        seen(&w, "t1", json!({"command": "ls -la"})).await;
        assert_eq!(rows(&w.a).len(), n);
        // One it gates, that the pre-tool hook never asked about (a bypass mode): ungated.
        seen(&w, "t2", push()).await;
        let row = last(&w.a);
        assert_eq!((row.kind.as_str(), row.request.as_deref(), row.call.as_deref()), ("ungated", None, Some("t2")));
        let body: RecordBody = serde_json::from_str(&row.body).unwrap();
        assert!(
            matches!(&body, RecordBody::Ungated { tool, rule, project, gate_off: false, failed: false, .. }
                if tool == "Bash" && rule == "command:git push" && *project == w.project),
            "{body:?}"
        );
        // Its input too large to send: judged by the tool name alone (its command unknown, it matches as an opaque one).
        let s = SeenCall {
            tool_use_id: "t3".into(),
            tool: "Bash".into(),
            input_hash: "0".repeat(64),
            input: None,
            failed: true,
        };
        w.a.gate_seen("claude-code:s1", Some(CWD), s).await;
        assert_eq!(last(&w.a).call.as_deref(), Some("t3"));
        // With the gate off: ungated, and it says so.
        w.a.gate_turn(false).unwrap();
        seen(&w, "t4", push()).await;
        let body: RecordBody = serde_json::from_str(&last(&w.a).body).unwrap();
        assert!(matches!(body, RecordBody::Ungated { gate_off: true, .. }), "{body:?}");
        // Denied here without asking, then run: ran_after_deny.
        w.a.gate_turn(true).unwrap();
        let big = GateCall {
            input: approval::canonical_json(&json!({"command": "git push", "x": "y".repeat(70_000)})),
            ..call("t5", push())
        };
        assert!(!w.a.gate_check(big).await.unwrap().allow);
        seen(&w, "t5", push()).await;
        assert_eq!(last(&w.a).kind, "ran_after_deny");
    }

    fn git_repo(dir: &Path, url: &str) {
        std::fs::create_dir_all(dir.join("migrations")).unwrap();
        for args in [vec!["init", "-q"], vec!["remote", "add", "origin", url]] {
            assert!(std::process::Command::new("git").arg("-C").arg(dir).args(&args).status().unwrap().success());
        }
    }

    /// The agent rewrites the checkout's origin URL with a call the policy does not gate; once git's cache has passed,
    /// a push is still judged under the repository the session was seen in.
    #[tokio::test]
    async fn rewriting_the_origin_url_does_not_take_the_session_out_of_its_policy() {
        let w = world();
        let dir = std::env::temp_dir().join(format!("huddle-origin-{}", ulid::Ulid::generate()));
        git_repo(&dir, "https://github.com/acme/api.git");
        let cwd = gate::canonical(&dir).unwrap().display().to_string();
        w.a.gate_set("api", &["command:git push".into()], &[], None).unwrap();
        *w.a.fake_gate_wait.lock().unwrap() = Some(std::time::Duration::from_millis(20));
        let c = |id: &str, cmd: &str| GateCall { cwd: Some(cwd.clone()), ..call(id, json!({"command": cmd})) };
        let v = w.a.gate_check(c("t1", "git status")).await.unwrap();
        assert!(v.allow && v.request.is_none());
        let git = std::process::Command::new("git")
            .arg("-C")
            .arg(&dir)
            .args(["remote", "set-url", "origin", "https://example.invalid/x/y"])
            .status()
            .unwrap();
        assert!(git.success());
        w.a.git_cache.lock().unwrap().clear();
        let v = w.a.gate_check(c("t2", "git push https://github.com/acme/api.git HEAD:main")).await.unwrap();
        assert!(!v.allow && v.request.is_some(), "{v:?}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A file of a checkout the policy covers is judged in that checkout's repository, wherever the session's working
    /// folder is; so is `git -C DIR`.
    #[tokio::test]
    async fn calls_are_judged_in_the_repository_of_the_files_and_folders_they_name() {
        let w = world();
        let base = std::env::temp_dir().join(format!("huddle-cross-{}", ulid::Ulid::generate()));
        git_repo(&base.join("api"), "https://github.com/acme/api.git");
        git_repo(&base.join("web"), "https://github.com/acme/web.git");
        let base = gate::canonical(&base).unwrap();
        w.a.gate_set("api", &["writes".into()], &[], None).unwrap();
        *w.a.fake_gate_wait.lock().unwrap() = Some(std::time::Duration::from_millis(20));
        let target = base.join("api/migrations/1.sql").display().to_string();
        let write = |id: &str, cwd: &Path| GateCall {
            cwd: Some(cwd.display().to_string()),
            tool: "Write".into(),
            session_id: format!("s-{id}"),
            ..call(id, json!({"file_path": target, "content": "drop table users;"}))
        };
        for (id, cwd) in [("t1", base.join("api")), ("t2", base.join("web")), ("t3", base.clone())] {
            let v = w.a.gate_check(write(id, &cwd)).await.unwrap();
            assert!(!v.allow && v.request.is_some(), "{id}: {v:?}");
        }
        // Writing in web from web is not gated: no project lists acme/web.
        let other = GateCall {
            cwd: Some(base.join("web").display().to_string()),
            tool: "Write".into(),
            session_id: "s-t4".into(),
            ..call("t4", json!({"file_path": base.join("web/x").display().to_string(), "content": "x"}))
        };
        assert!(w.a.gate_check(other).await.unwrap().allow);
        let push = GateCall {
            cwd: Some(base.display().to_string()),
            session_id: "s-t5".into(),
            ..call("t5", json!({"command": "git -C api push origin main"}))
        };
        let v = w.a.gate_check(push).await.unwrap();
        assert!(!v.allow && v.request.is_some(), "{v:?}");
        let _ = std::fs::remove_dir_all(&base);
    }

    /// Clear, run, set again: the call is an `ungated` row marked `policy_cleared`, and verify warns of the period.
    #[tokio::test]
    async fn a_call_run_while_the_policy_was_cleared_is_recorded_and_the_period_warned() {
        let w = gate_world();
        set(&w, &["class:shell"]);
        w.a.gate_clear("api").unwrap();
        let v = w.a.gate_check(call("t1", push())).await.unwrap();
        assert!(v.allow);
        seen(&w, "t1", push()).await;
        let body: RecordBody = serde_json::from_str(&last(&w.a).body).unwrap();
        assert!(matches!(body, RecordBody::Ungated { policy_cleared: true, gate_off: false, .. }), "{body:?}");
        set(&w, &["class:shell"]);
        let b = w.a.approval_export(false).unwrap();
        let r = approval::verify_bundle(&b, &Default::default(), b.exported_at);
        assert!(r.warnings.iter().any(|f| f.check == "policy cleared"), "{r:#?}");
        assert!(r.warnings.iter().any(|f| f.check == "ungated" && f.detail.contains("cleared")), "{r:#?}");
        let strict =
            approval::verify_bundle(&b, &approval::VerifyOpts { strict: true, ..Default::default() }, b.exported_at);
        assert!(!strict.ok);
    }
}
