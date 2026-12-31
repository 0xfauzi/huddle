//! Driving a joined session: the host passes the right to send prompts into a session hosted here (`daemon::joined`)
//! to one guest at a time (`pass`, in a confirmation window), and takes it back at once (`take`, no window). The
//! driver's prompts wait here; in forward mode the host sends each in with `huddle turn CODE`, in direct mode this
//! daemon writes each into the session once it is idle (`drive_pump`, `drive_write`): Claude Code through its inbox
//! socket; Codex through `codex queue` (seen to work with a live Codex 0.179.0 session on Linux); opencode (Huddle's
//! plugin) and the Antigravity App (its sidecar) by routes that are unverified against a running session. Every other
//! agent, and the Antigravity CLI, is forward mode only.
//!
//! Every check that lets a prompt in, and every release, runs under the joined-session lock that `take` takes, so a
//! take-back voids every prompt not yet released; a prompt whose socket write already began is named, not recalled.
//! The host's machine is the only enforcer: the guest's own view of who drives is a courtesy. Each driver change and
//! each release is a row in the approval record, sealed by this machine. DESIGN.md ("Joined sessions") says what is
//! signed by whom and what is not.

use super::{
    Daemon,
    confirm::ConfirmText,
    grants::Plan,
    joined::{self as jd, DIRECT_RELEASED, Driver, Hosted, Mode, Pending, row, short},
    log,
    record::Refs,
};
use crate::{
    CLI,
    approval::RecordBody,
    grant::{self, Right, SessionRef},
    joined::{self, GuestInput, Role},
    net::Wire,
    proto::ConfirmStarted,
    render::hhmm,
    team::Signed,
    util,
};
use anyhow::{Result, anyhow, bail};
use iroh::EndpointId;
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, sync::Arc, time::Duration};

/// The store key that holds the sessions a guest drives, so a restart can record that they no longer do.
/// How soon after this computer stood still a closed link is put down to that (`util::woke_within`).
pub(super) const WOKE_MS: i64 = 45_000;
const DRIVERS_KEY: &str = "joined_drivers";
/// The store key that holds the halts (`joined::State::halts`), so a restart keeps them.
const HALTS_KEY: &str = "joined_halts";

/// What `DRIVERS_KEY` holds for one session.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Saved {
    person: String,
    machine: EndpointId,
    epoch: u64,
    /// The session's key, and whether the guest drove it in direct mode: a restart then sets a halt for it.
    #[serde(default)]
    key: String,
    #[serde(default)]
    direct: bool,
}

/// How long a session's adapter has to answer for a prompt handed to it (Antigravity, opencode).
const ACK_SECS: u64 = 60;
/// How long `codex queue` may take.
const CODEX_SECS: u64 = 30;

/// What came of writing a released prompt into a hosted session (`Daemon::drive_write`).
pub(super) enum DriveWrite {
    Written,
    Failed(String),
    /// Handed to the session's adapter, which answers `Delivered` (written) or `PushFailed` with the turn id.
    Waiting(Ack),
}

/// The adapter's answer for a handed prompt.
pub(super) type Ack = tokio::sync::oneshot::Receiver<Result<(), String>>;

/// The session a released prompt is written into.
pub(super) struct Target {
    pub(super) key: String,
    pub(super) agent: String,
    /// The prompt's turn id.
    pub(super) id: String,
}

/// How a running session of an agent takes a prompt from this daemon in direct mode.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) enum Route {
    /// Claude Code: its messaging socket (Claude Code's cross-session messaging documentation).
    ClaudeInbox,
    /// Codex: `codex queue`, seen to start a user turn in a live TUI session (codex-cli 0.179.0, Linux).
    CodexQueue,
    /// The Antigravity App, unverified: a `Deliver` event to its sidecar, which runs `agentapi send-message`.
    Deliver,
    /// opencode, unverified: Huddle's plugin polls for it and hands it to `promptAsync`.
    OpencodePoll,
    /// A live session (`daemon::live`): its own queue writes each into the Claude Code process it runs.
    Live,
}

impl Route {
    /// What the pass window says of a route other than Claude Code's.
    fn unverified(&self) -> &'static str {
        match self {
            Route::ClaudeInbox | Route::Live => "",
            Route::CodexQueue => {
                "Huddle runs `codex queue --thread ID --message TEXT` for each. Checked with Codex 0.179.0 on Linux: a \
                 running interactive session takes it as a user turn once its turn in progress ends, or at once when \
                 idle. UNVERIFIED: whether it can answer Codex's approval prompts, and other Codex versions."
            }
            Route::Deliver => {
                "UNVERIFIED: Huddle's Antigravity sidecar hands each to `agentapi send-message` (Antigravity's \
                 documentation); this has not been checked against a running session. Whether it can answer \
                 Antigravity's approval prompts is not known."
            }
            Route::OpencodePoll => {
                "UNVERIFIED: Huddle's opencode plugin takes each when the session is idle and hands it to opencode's \
                 promptAsync (opencode's types); this has not been checked against a running session. Whether it can \
                 answer opencode's permission prompts is not known."
            }
        }
    }
}

/// The direct-drive route of `agent`, if it has one. Every other agent (Gemini CLI, Copilot, Cursor and the rest) has
/// no documented way to put a prompt into a running session: forward mode only.
pub(super) fn direct_route(agent: &str) -> Option<Route> {
    match agent {
        crate::agent::CLAUDE_CODE => Some(Route::ClaudeInbox),
        "codex" => Some(Route::CodexQueue),
        "antigravity" => Some(Route::Deliver),
        "opencode" => Some(Route::OpencodePoll),
        _ => None,
    }
}

/// How the host sends a waiting prompt in, in forward mode.
pub(super) fn forward_how(agent: &str) -> String {
    if agent == crate::agent::CLAUDE_CODE {
        format!("type `! {CLI} turn CODE` in Claude Code")
    } else {
        format!(
            "run `{CLI} turn CODE` in a terminal and paste what it prints into {} yourself",
            crate::agent::display_name(agent)
        )
    }
}

/// A new driver epoch: later than the last, and than now in ms.
fn new_epoch(prev: u64) -> u64 {
    prev.saturating_add(1).max(util::now_ms().max(0) as u64)
}

/// Whether a driver's prompt may go in as things stand in `h`: its guest is the driver from the machine that signed
/// it, at the epoch it was signed under, under the drive grant it names. The guest-facing reason if not. The grant
/// itself (`may_use_under`) is checked by the caller.
pub(super) fn drive_fault(h: &Hosted, s: &Signed<GuestInput>, host: &str) -> Option<String> {
    // Writing together (`daemon::write`): a writer at their own epoch, under their own grant.
    if let Some(fault) = super::write::writer_fault(&h.together, &s.by, &s.body.guest, s.body.epoch, &s.body.grant) {
        return fault;
    }
    if h.together.on && !super::write::holds_wheel(h, &s.by) {
        return Some(format!("{host} lets you only watch now: it was not sent"));
    }
    match &h.driver {
        Driver::Guest { person, machine, grant, .. } if *person == s.body.guest && *machine == s.by => {
            if s.body.epoch != h.epoch {
                Some("your driver right changed: send it again if you still drive".into())
            } else if s.body.grant != *grant {
                Some("your drive grant no longer gives you this session".into())
            } else {
                None
            }
        }
        Driver::Guest { person, .. } => Some(format!("not the driver: {person} drives")),
        Driver::Host => Some(format!("not the driver: {host} drives")),
    }
}

/// The grant a pass uses: the guest's live drive grant, or one to give once the host confirms.
pub(super) enum GrantUse {
    Live { id: String, ends: i64 },
    Issue(Box<Plan>),
}

/// A pass worked out and checked, waiting for the host to confirm it: in a window, or with a passkey.
pub(super) struct PassPrep {
    pub(super) id: String,
    pub(super) person: String,
    pub(super) machine: EndpointId,
    pub(super) direct: bool,
    pub(super) minutes: u64,
    pub(super) use_: GrantUse,
    pub(super) text: ConfirmText,
}

/// What a return of the driver right to the host took away.
struct Back {
    label: String,
    person: String,
    grant: String,
    dropped: Vec<Pending>,
    writing: Option<String>,
    halted: bool,
}

impl Daemon {
    /// The session hosted here that `session` names (its activity id, label, or a start of its id of 6 characters or
    /// more), or the only one: its activity id and label.
    pub(super) fn hosted_one(&self, session: Option<&str>) -> Result<(String, String)> {
        let st = self.joined.lock().unwrap();
        let all: Vec<(&String, &String)> = st.hosted.values().map(|h| (&h.session, &h.label)).collect();
        match session {
            Some(s) => {
                let up = s.to_uppercase();
                let found: Vec<_> = all
                    .iter()
                    .filter(|(id, label)| **label == s || **id == up || (up.len() >= 6 && id.starts_with(&up)))
                    .collect();
                match found.as_slice() {
                    [(id, label)] => Ok(((*id).clone(), (*label).clone())),
                    [] => bail!("You do not host {s} here: run `{CLI} host {s}` first."),
                    _ => bail!("{s} names more than one session you host: use its id."),
                }
            }
            None => match all.as_slice() {
                [(id, label)] => Ok(((*id).clone(), (*label).clone())),
                [] => bail!("You host no session here: run `{CLI} host SESSION` first."),
                more => {
                    let labels: Vec<&str> = more.iter().map(|(_, l)| l.as_str()).collect();
                    bail!("You host more than one session here ({}): say which with --session.", labels.join(", "))
                }
            },
        }
    }

    /// When the grant `id` held here ends.
    pub(super) fn grant_end(&self, id: &str) -> Option<i64> {
        let team = self.team_state()?;
        let g = self.inner.lock().unwrap();
        let (signed, received_at, _) = g.store.grant(&grant::domain(&team), id).ok().flatten()?;
        Some(grant::effective_expiry(&signed.body, received_at))
    }

    /// `huddle pass PERSON`: puts up a window asking the host to make the guest `person` the driver of a session hosted
    /// here. Only the host's answer there, with the code the terminal shows, makes them the driver; a drive grant over
    /// the session for `minutes` is given then if the guest holds no live one.
    /// `codex_gate`: for a Codex session not live, whether its hooks run Huddle's gate, as `pass_codex_gate` found
    /// (None: not asked, or no fault).
    pub(super) fn pass(
        self: &Arc<Self>,
        person: &str,
        session: Option<&str>,
        minutes: u64,
        direct: bool,
        codex_gate: Option<String>,
        from_page: bool,
    ) -> Result<ConfirmStarted> {
        let p = self.pass_prepare(person, session, minutes, direct, codex_gate, from_page)?;
        let PassPrep { id, person, machine, direct, minutes, use_, text, .. } = p;
        // Huddle's window asks once per person per session (the owner's decision 3): a later handover to the same
        // person in the same live session, asked on the page, goes without it.
        // Only under a drive grant that still holds: a right to give again goes through the window.
        let known = from_page && self.pass_known(&id, &person, &use_);
        // A computer without a screen: the new right goes with the passkey's proof, and the wheel is let go under it.
        if !known && let Some(who) = self.passkey_instead() {
            let give = match use_ {
                GrantUse::Issue(plan) => Some((plan, Right::Drive)),
                _ => None,
            };
            let then = move |d: Arc<Daemon>| {
                let p = d.pass_prepare(&person, Some(&id), minutes, direct, None, true)?;
                if matches!(p.use_, GrantUse::Issue(_)) {
                    bail!("{person}'s right to drive ended while you confirmed. Start again.");
                }
                d.pass_confirmed(&p.id, &p.person, p.machine, p.direct, p.minutes, p.use_)
            };
            return self.passkey_here(&who, &text, give, Box::new(move |d| Box::pin(async move { then(d) })));
        }
        let then = move |d: &Arc<Daemon>| d.pass_confirmed(&id, &person, machine, direct, minutes, use_);
        if known {
            return Ok(super::wheel::passed_without_window(then(self)?));
        }
        self.begin_confirm(text, Box::new(then))
    }

    /// Whether this person's yes for letting `person` drive the live session `id` holds still: confirmed once in this
    /// session, and under a drive grant that still holds.
    pub(super) fn pass_known(&self, id: &str, person: &str, use_: &GrantUse) -> bool {
        self.is_live(id) && matches!(use_, GrantUse::Live { .. }) && self.wheel_known(id, person)
    }

    /// `pass`, up to the confirmation: who, which session and grant, and what the window says.
    pub(super) fn pass_prepare(
        &self,
        person: &str,
        session: Option<&str>,
        minutes: u64,
        direct: bool,
        codex_gate: Option<String>,
        from_page: bool,
    ) -> Result<PassPrep> {
        let person = person.trim().to_string();
        let (id, label) = self.hosted_one(session)?;
        // In a live session a pass is always direct: the driver's prompts go into the queue (`Route::Live`).
        let live = self.is_live(&id);
        let direct = direct || live;
        let (machine, agent, key, repo, perm, page) = {
            let st = self.joined.lock().unwrap();
            let h = st.hosted.get(&id).ok_or_else(|| anyhow!("{label} is no longer hosted here."))?;
            let machine = h.guests.iter().find(|(_, g)| g.person == person).map(|(p, _)| *p);
            (machine, h.agent.clone(), h.key.clone(), h.repo.clone(), h.permission_mode.clone(), h.page)
        };
        let Some(machine) = machine else {
            bail!("{person} has not joined {label}: {person} runs `{CLI} join-session {}/{label}` first.", self.person);
        };
        let route = if live { Some(Route::Live) } else { direct_route(&agent) };
        if live && let Some(why) = self.live_pass_fault(&id, repo.as_deref()) {
            bail!("{why}.");
        }
        // R3: a guest may not drive a Codex session directly while a gate policy covers it and Codex does not run
        // Huddle's gate hook for it (Codex skips hooks it has not trusted without a word).
        if direct
            && !live
            && agent == crate::agent::CODEX
            && let Some(why) = codex_gate
        {
            bail!("{why}: pass without --direct, and their prompts wait for you to send them.");
        }
        if direct && route.is_none() {
            bail!(
                "no documented way to put a prompt into a running {} session: forward mode only (pass without \
                 --direct).",
                crate::agent::display_name(&agent)
            );
        }
        // Only the App runs sidecars. A CLI conversation has no documented way in from outside, and `agy -p
        // --conversation` into one open in a terminal was seen to report success while that terminal never got the
        // turn (agy 1.6.1).
        if direct
            && route == Some(Route::Deliver)
            && self.inner.lock().unwrap().store.native_app_roots(&key).ok().flatten().is_none()
        {
            bail!(
                "no documented way to put a prompt into a running Antigravity CLI session (only the Antigravity App \
                 runs Huddle's sidecar): forward mode only (pass without --direct)."
            );
        }
        let gate_who = self.gate_approvers(repo.as_deref());
        let sref = SessionRef { session: id.clone(), repo };
        let use_ = match self.may_use(&person, &machine, Right::Drive, &sref, util::now_ms()) {
            Some(g) => GrantUse::Live { ends: self.grant_end(&g).unwrap_or(0), id: g },
            None => {
                let project = self.session_project(&person, &id);
                GrantUse::Issue(Box::new(self.validate_issue(
                    &person,
                    Right::Drive,
                    Some(&id),
                    project.as_deref(),
                    minutes,
                )?))
            }
        };
        let mut body = match route.filter(|_| direct) {
            Some(Route::Live) => {
                let a = crate::agent::display_name(&agent);
                // Who answers: the host, and, where a project rule holds commands, the approvers it names (so the
                // window never says "you only" where a teammate answers them).
                let asks = match gate_who {
                    None => format!("{a}'s permission requests come to you only; {person} cannot answer them."),
                    Some(v) if v.is_empty() => format!(
                        "{a}'s permission requests come to you; the commands your project's rule holds wait for a \
                         teammate who may approve them."
                    ),
                    Some(v) => {
                        let names = match v.split_last() {
                            Some((last, rest)) if !rest.is_empty() => format!("{} or {last}", rest.join(", ")),
                            _ => v.join(""),
                        };
                        let them = if v.contains(&person) {
                            format!(" ({person} is one of them, so {person} may answer those)")
                        } else {
                            String::new()
                        };
                        format!(
                            "{a}'s permission requests come to you; the commands your project's rule holds wait for \
                             {names}{them}."
                        )
                    }
                };
                format!(
                    "{person}'s prompts will go into the live session of {label} as soon as {a} is idle, without you. \
                     You see every prompt and everything {a} does as it happens, and can stop a turn or take the right \
                     back at any time. {asks} {person}'s turns use your plan and your permission settings: calls your \
                     settings allow run without asking."
                )
            }
            Some(Route::ClaudeInbox) => format!(
                "{person}'s prompts will go into {label} as soon as it is idle, without you: Claude Code shows each in \
                 full as a message from another Claude session, it cannot answer your permission prompts, and slash \
                 commands in it do not run. Your own permission mode decides what you are asked (Claude Code \
                 2.1.353 started in auto mode in Huddle's test environment; Shift+Tab in Claude Code changes it).{}",
                mode_warning(perm.as_deref())
            ),
            Some(r) => format!(
                "{person}'s prompts will go into {label} as soon as it is idle, without you. {}",
                r.unverified()
            ),
            None if page => format!(
                "{person}'s prompts will wait on your Huddle page. Each goes into {} only when you copy it in \
                 yourself; you can drop any of them.",
                crate::agent::display_name(&agent)
            ),
            None => format!("{person}'s prompts will wait in `{CLI} host` until you {}.", forward_how(&agent)),
        };
        body.push_str("\n\n");
        body.push_str(&match &use_ {
            GrantUse::Live { id, ends } => format!("Uses {person}'s drive grant {id} (ends {}).", hhmm(*ends)),
            GrantUse::Issue(plan) => format!(
                "Gives {person} a drive grant over {label} for {}.",
                if plan.minutes.is_multiple_of(60) {
                    let h = plan.minutes / 60;
                    format!("{h} hour{}", if h == 1 { "" } else { "s" })
                } else {
                    format!("{} minutes", plan.minutes)
                }
            ),
        });
        if direct
            && !live
            && let Some(note) = crate::claude::held_note(key.strip_prefix("claude-code:"))
        {
            body.push_str(&format!("\n\nEach prompt will be {note}."));
        }
        // Asked on the page (or for a session the page hosts): the window names the page, never a command.
        let on_page = page || from_page;
        body.push_str(&if on_page {
            "\n\nTake it back at once on Huddle's page (no window).".to_string()
        } else {
            format!("\n\nTake it back at once with `{CLI} take` (no window).")
        });
        let text = ConfirmText {
            action: format!("Make {person} the driver of {label}"),
            body,
            command: if on_page {
                super::confirm::ON_THE_PAGE.to_string()
            } else {
                format!("{CLI} pass {person}{}", if direct { " --direct" } else { "" })
            },
        };
        Ok(PassPrep { id, person, machine, direct, minutes, use_, text })
    }

    /// As if the host confirmed `huddle pass person` in the window (tests of other modules): the guest's live drive
    /// grant, else a new one for `minutes`.
    #[cfg(test)]
    pub(super) fn pass_for_test(&self, id: &str, person: &str, machine: EndpointId, minutes: u64) -> Result<String> {
        let sref = SessionRef { session: id.to_string(), repo: Some("acme/web".into()) };
        let use_ = match self.may_use(person, &machine, Right::Drive, &sref, util::now_ms()) {
            Some(g) => GrantUse::Live { id: g, ends: 0 },
            None => {
                let project = self.session_project(person, id);
                GrantUse::Issue(Box::new(self.validate_issue(
                    person,
                    Right::Drive,
                    Some(id),
                    project.as_deref(),
                    minutes,
                )?))
            }
        };
        self.pass_confirmed(id, person, machine, true, minutes, use_)
    }

    /// The host confirmed a pass in the window: checked again, then `person` on `machine` drives the session `id`.
    pub(super) fn pass_confirmed(
        &self,
        id: &str,
        person: &str,
        machine: EndpointId,
        direct: bool,
        minutes: u64,
        use_: GrantUse,
    ) -> Result<String> {
        let joined_here = |d: &Daemon| {
            let st = d.joined.lock().unwrap();
            st.hosted
                .get(id)
                .map(|h| (h.label.clone(), h.repo.clone(), h.guests.get(&machine).is_some_and(|g| g.person == person)))
        };
        let Some((label, repo, true)) = joined_here(self) else {
            bail!("Nothing changed: {person} is no longer in the session, or it is no longer hosted here.");
        };
        let grant = match use_ {
            GrantUse::Live { id, .. } => id,
            GrantUse::Issue(plan) => {
                let again = self
                    .validate_issue(person, Right::Drive, Some(id), Some(&plan.project.id), minutes)
                    .map_err(|e| anyhow!("Nothing changed: {e:#}"))?;
                if again.to != plan.to || again.project.id != plan.project.id {
                    bail!("Nothing changed: the team changed while the window was up. Run the command again.");
                }
                self.give_grant(&again, Right::Drive)?.id
            }
        };
        let sref = SessionRef { session: id.to_string(), repo };
        if !self.may_use_under(person, &machine, Right::Drive, &sref, util::now_ms(), &grant) {
            bail!("Nothing changed: the drive grant {} does not give {person} {label} now.", short(&grant));
        }
        // While a turn runs, the wheel changes hands when it ends (`wheel::wheel_turn_ended`).
        if let Some(said) = self.wheel_hold(id, person, machine, direct, &grant) {
            self.broadcast_view(id);
            return Ok(said);
        }
        self.pass_apply(id, person, machine, direct, grant)
    }

    /// The pass takes effect: `person` on `machine` drives the session `id` under `grant` from now on.
    pub(super) fn pass_apply(
        &self,
        id: &str,
        person: &str,
        machine: EndpointId,
        direct: bool,
        grant: String,
    ) -> Result<String> {
        let label = self.joined.lock().unwrap().hosted.get(id).map(|h| h.label.clone()).unwrap_or_default();
        let mode = if direct { Mode::Direct } else { Mode::Forward };
        let agent = self.joined.lock().unwrap().hosted.get(id).map(|h| h.agent.clone()).unwrap_or_default();
        let (dropped, epoch, key) = {
            let mut st = self.joined.lock().unwrap();
            let Some(h) = st.hosted.get_mut(id) else { bail!("Nothing changed: {label} is no longer hosted here.") };
            if !h.guests.get(&machine).is_some_and(|g| g.person == person) {
                bail!("Nothing changed: {person} is no longer in {label}.");
            }
            let dropped = drain_prompts(h);
            // One wheel: none is held for whoever was away with it.
            h.away.retain(|_, a| a.had == super::away::Had::Write);
            h.driver =
                Driver::Guest { person: person.to_string(), machine, grant: grant.clone(), since: util::now_ms() };
            h.mode = mode;
            h.epoch = new_epoch(h.epoch);
            let key = h.key.clone();
            if st.halts.remove(&key).is_some()
                && let Some(h) = st.hosted.get_mut(id)
            {
                h.taken_back = true;
            }
            // Only a direct pass: in forward mode the guest's prompts go in through the host, not as messages from
            // another session, and each `huddle turn` clears the halt itself.
            if direct && st.hosted.get(id).is_some_and(|h| h.taken_back) && agent == crate::agent::CLAUDE_CODE {
                st.notices.insert(key.clone(), notice_text(&self.person, person));
            } else {
                st.notices.remove(&key);
            }
            let live = st.hosted.get(id).is_some_and(|h| h.live);
            let note = if live {
                format!("{person} drives now: {person}'s prompts go into the live session without you")
            } else if direct && agent == crate::agent::CLAUDE_CODE {
                format!(
                    "{person} drives now (direct, peer authority): {person}'s prompts go into the session without you, \
                     as messages from another session"
                )
            } else if direct {
                format!(
                    "{person} drives now (direct, unverified route): {person}'s prompts go into the {} session without \
                     you",
                    crate::agent::display_name(&agent)
                )
            } else {
                format!(
                    "{person} drives now (forward): {person}'s prompts wait here; each goes in only when you {}",
                    forward_how(&agent)
                )
            };
            let mut r = row("driver", id, note);
            r.person = Some(person.to_string());
            st.push(r);
            (dropped, st.hosted[id].epoch, st.hosted[id].key.clone())
        };
        self.save_halts();
        self.joined_changed.notify_waiters();
        self.drop_prompts(&dropped, &format!("dropped: {person} became the driver"));
        self.save_driver(id, Some(Saved { person: person.to_string(), machine, epoch, key, direct }));
        let change = RecordBody::DriverChange {
            session: id.to_string(),
            driver: Some(person.to_string()),
            machine: Some(machine),
            grant: Some(grant.clone()),
            epoch,
            mode: mode.as_str().into(),
            why: "pass".into(),
        };
        if self.record_now(&change, Refs { session: Some(id), ..Default::default() }, None).is_some() {
            self.note_recorded(id, (Some(person.to_string()), Some(machine), epoch, mode.as_str().into()));
        }
        self.wheel_passed(id, person);
        self.broadcast_view(id);
        log(&format!("{person} drives {label} now ({})", mode.as_str()));
        Ok(format!(
            "{person} drives {label} now ({}), under drive grant {grant}. Take it back at once with `{CLI} take`.",
            mode.as_str()
        ))
    }

    /// `huddle take`: the host drives the session again, at once. Every waiting prompt is dropped; a prompt being
    /// written into the session as this runs is named. With `revoke`, the guest's drive grant is revoked too.
    pub(super) fn take(&self, session: Option<&str>, revoke: bool) -> Result<String> {
        let (id, label) = self.hosted_one(session)?;
        let Some(b) = self.back_to_host(&id, if revoke { "take-revoke" } else { "take" }, true, None) else {
            return Ok(format!("You drive {label} already: nobody else may send prompts into it."));
        };
        let mut out = format!("You drive {} again: {} can no longer send prompts into it.", b.label, b.person);
        match b.dropped.len() {
            0 => {}
            1 => out.push_str(" One waiting prompt was dropped."),
            n => out.push_str(&format!(" {n} waiting prompts were dropped.")),
        }
        if revoke {
            let said = self.grant_revoke(Some(b.grant.clone()), None, None, false)?;
            out.push('\n');
            out.push_str(&said);
        }
        if let Some(w) = &b.writing {
            out.push_str(&format!(
                "\nOne prompt ({w}) was being written into the session as you took back: it may arrive."
            ));
        }
        if b.halted {
            out.push_str(&format!(
                "\nThe running turn ends after its next tool call; press Esc in Claude Code to stop it now. Until you \
                 run `{CLI} resume`, each tool call in the session ends its turn: no prompt clears that, not even \
                 one you type."
            ));
        }
        Ok(out)
    }

    /// The driver's counted turns of the session `id` are done: the host drives again, between turns.
    pub(super) fn drive_turns_done(&self, id: &str) {
        self.back_to_host(id, "turns-done", false, None);
    }

    /// A guest who drove the session `id` no longer may: the host drives again. `why` is the driver change's reason;
    /// `held`: what they have again if they are back in time (`daemon::away`), said with it.
    pub(super) fn driver_lost(&self, id: &str, why: &str, held: Option<&str>) {
        // A driver whose computer is no longer in the team did not leave the session, nor did a right merely end:
        // they were taken out (or left the team), and both pages say that.
        let machine = {
            let st = self.joined.lock().unwrap();
            st.hosted.get(id).and_then(|h| match &h.driver {
                Driver::Guest { machine, .. } => Some(*machine),
                Driver::Host => None,
            })
        };
        let out = machine.and_then(|m| self.out_of_team(&m)).filter(|_| matches!(why, "grant-ended" | "lost" | "left"));
        self.back_to_host(id, out.unwrap_or(why), false, held);
    }

    /// Returns the driver right of the session `id` to the host, if a guest holds it: a new epoch, every waiting prompt
    /// dropped with a receipt and a record row, a driver change row, and every guest told. In a Claude Code session the
    /// running turn ends after its next tool call (a halt) on a take-back (`halt`), and whenever the guest drove in
    /// direct mode, since a prompt of theirs may be running.
    fn back_to_host(&self, id: &str, why: &str, halt: bool, held: Option<&str>) -> Option<Back> {
        let back = {
            let mut st = self.joined.lock().unwrap();
            if st.stopping {
                return None;
            }
            let me = self.person.clone();
            let h = st.hosted.get_mut(id)?;
            // The wheel comes back for any other reason than a lost link: none is held for one who is away either.
            if held.is_none() {
                h.away.retain(|_, a| a.had == super::away::Had::Write);
            }
            let Driver::Guest { person, grant, .. } = std::mem::replace(&mut h.driver, Driver::Host) else {
                return None;
            };
            h.epoch = new_epoch(h.epoch);
            let was_direct = h.mode == Mode::Direct;
            h.mode = Mode::Forward;
            let dropped = drain_prompts(h);
            let mut writing = h.writing.clone();
            // A live session has no halt: its own daemon stops the turn (`live_driver_back`).
            // Counted turns that are done come back between turns: nothing of the guest's runs.
            let halted = (halt || was_direct) && h.agent == crate::agent::CLAUDE_CODE && !h.live && why != "turns-done";
            let key = h.key.clone();
            // A prompt offered to an opencode session that its plugin has not polled for yet is withdrawn: it was
            // never written.
            if let Some(w) = writing.clone()
                && st.drive_offers.get(&key).is_some_and(|(o, _)| *o == w)
            {
                st.drive_offers.remove(&key);
                if let Some((_, tx)) = st.drive_in_flight.remove(&w) {
                    let _ =
                        tx.send(Err("withdrawn: the driver right was taken back before the session took it".into()));
                }
                writing = None;
            }
            st.notices.remove(&key);
            if halted {
                if let Some(h) = st.hosted.get_mut(id) {
                    h.taken_back = true;
                }
                let reason = match why {
                    "take" | "take-revoke" => format!("{me} took back the driver right"),
                    "left" => format!("{person} left while driving"),
                    "lost" => format!("the link to {person}'s computer closed while they drove"),
                    "replaced" => format!("{person} joined from another machine while driving"),
                    "grant-ended" => format!("{person}'s drive grant ended"),
                    "removed" => format!("{person} was taken out of the team while they drove"),
                    "left-team" => format!("{person} left the team while they drove"),
                    other => format!("{person} no longer drives ({other})"),
                };
                st.halts.insert(key.clone(), reason);
                st.halt_at.insert(key.clone(), util::now_ms());
            }
            let n = dropped.len();
            let note = match why {
                "take" | "take-revoke" => {
                    let mut n = format!(
                        "you took back the driver right: {n} waiting prompt{} dropped.",
                        if n == 1 { "" } else { "s" }
                    );
                    if halted {
                        n.push_str(
                            " The running turn ends after its next tool call; press Esc in Claude Code to stop it now. \
                             Run `resume` to let the session use tools again.",
                        );
                    }
                    n
                }
                "left" => format!("{person} left: you drive again"),
                "lost" => format!("the link to {person}'s computer closed: you drive again"),
                "replaced" => format!("{person} joined from another machine: you drive again"),
                "grant-ended" => format!("{person}'s drive grant ended: you drive again"),
                "removed" => format!("{person} was taken out of the team: you drive again"),
                "left-team" => format!("{person} left the team: you drive again"),
                "turns-done" => format!("{person}'s counted turns are done: you drive again"),
                other => format!("{person} no longer drives ({other}): you drive again"),
            };
            let note = if halted && !matches!(why, "take" | "take-revoke") {
                format!(
                    "{note}. The running turn ends after its next tool call; press Esc in Claude Code to stop it now. \
                     Run `resume` to let the session use tools again."
                )
            } else {
                note
            };
            let mut r = row("driver", id, note);
            r.person = Some(person.clone());
            st.push(r);
            Back { label: st.hosted[id].label.clone(), person, grant, dropped, writing, halted }
        };
        if back.halted {
            self.save_halts();
        }
        // Why, in words both pages show (a live session's `driver` notice): the guest's page and the host's.
        let (me, who) = (&self.person, &back.person);
        let because = match why {
            // Only the wheel came back, unless the right went with it (Take back of the right, or of the wheel when
            // the grant was revoked too): the other rights of the person stand either way.
            "take" if !self.grant_revoked(&back.grant) => format!("{me} took the wheel back."),
            "take" | "take-revoke" => format!("{me} took back the right to drive."),
            "left" => format!("{who} left while driving: {me} drives again."),
            // A link that closed is not someone leaving: their Huddle stopped, or the network between went.
            // This computer stood still (it slept) and the link closed as it came back: not the other's doing.
            "lost" if util::woke_within(WOKE_MS) => {
                format!(
                    "{me}'s computer stopped answering for a while and lost the link to {who}'s: {me} drives again."
                )
            }
            "lost" => format!("{who}'s computer stopped answering: {me} drives again."),
            "replaced" => format!("{who} joined from another computer: {me} drives again."),
            // Given back by the guest (`Give back`, a drop of the grant), or taken back by this person.
            "grant-ended"
                if self.grant_revoked(&back.grant) && self.grant_ended_by(&back.grant).as_deref() == Some(who) =>
            {
                format!("{who} gave the right to drive back: {me} drives again.")
            }
            "grant-ended" if self.grant_revoked(&back.grant) => {
                format!("{who}'s right to drive ended: {me} drives again.")
            }
            "grant-ended" => format!("{who}'s right to drive ran out: {me} drives again."),
            "host-page-gone" => format!("{me} has no Huddle page open: {me} drives again."),
            "removed" => format!("{who} was taken out of {}: {me} drives again.", self.team_shown()),
            "left-team" => format!("{who} left {}: {me} drives again.", self.team_shown()),
            "turns-done" => format!("{who}'s turns are done: {me} drives again."),
            _ => format!("{who} no longer drives: {me} drives again."),
        };
        let because = held.map_or(because.clone(), |h| format!("{because} {h}"));
        // Only a take-back (or the guest going) stops the guest's running turn: a wheel given back, or counted turns
        // that are done, change hands between turns, so a last prompt runs to its end.
        let given = why == "grant-ended"
            && self.grant_revoked(&back.grant)
            && self.grant_ended_by(&back.grant).as_deref() == Some(who.as_str());
        self.wheel_back(id);
        self.live_driver_back(id, because, !given && why != "turns-done");
        self.joined_changed.notify_waiters();
        self.drive_idle.notify_waiters();
        let said = match why {
            "take" | "take-revoke" => format!("{} took back the driver right: it was not sent", self.person),
            "left" => "dropped: you left".into(),
            "lost" => "dropped: the link between the two computers closed".into(),
            "replaced" => "dropped: you joined from another machine".into(),
            "grant-ended" => "dropped: your drive grant ended".into(),
            "removed" => "dropped: your computer was taken out of the team".into(),
            "left-team" => "dropped: you left the team".into(),
            "turns-done" => "dropped: your counted turns were done".into(),
            other => format!("dropped: {other}"),
        };
        self.drop_prompts(&back.dropped, &said);
        let epoch = self.joined.lock().unwrap().hosted.get(id).map_or(0, |h| h.epoch);
        self.save_driver(id, None);
        let change = RecordBody::DriverChange {
            session: id.to_string(),
            driver: None,
            machine: None,
            grant: None,
            epoch,
            mode: Mode::Forward.as_str().into(),
            why: why.into(),
        };
        if self.record_now(&change, Refs { session: Some(id), ..Default::default() }, None).is_some() {
            self.note_recorded(id, (None, None, epoch, Mode::Forward.as_str().into()));
        }
        self.broadcast_view(id);
        log(&format!("{} no longer drives {} ({why})", back.person, back.label));
        Some(back)
    }

    /// Hosting the session `h` ended (`why`, for its record row `code`): a guest who drove it no longer does.
    pub(super) fn drive_ended(&self, h: &Hosted, code: &str, why: &str) {
        for p in h.waiting.iter().filter(|p| p.signed.body.role == Role::Drive) {
            self.record_refused(&p.signed, &format!("dropped: {why}"));
        }
        let Driver::Guest { person, .. } = &h.driver else { return };
        // A prompt offered to an opencode session that its plugin has not polled for yet is withdrawn, so it is never
        // written; and in a Claude Code session driven in direct mode, the running turn ends after its next tool call.
        {
            let mut st = self.joined.lock().unwrap();
            if let Some((turn, _)) = st.drive_offers.remove(&h.key)
                && let Some((_, tx)) = st.drive_in_flight.remove(&turn)
            {
                let _ = tx.send(Err(format!("withdrawn: {why} before the session took it")));
            }
            if h.mode == Mode::Direct && h.agent == crate::agent::CLAUDE_CODE && !h.live {
                st.halts.insert(h.key.clone(), format!("{why} while {person} drove"));
                st.halt_at.insert(h.key.clone(), util::now_ms());
            }
        }
        self.save_halts();
        self.save_driver(&h.session, None);
        let change = RecordBody::DriverChange {
            session: h.session.clone(),
            driver: None,
            machine: None,
            grant: None,
            epoch: new_epoch(h.epoch),
            mode: Mode::Forward.as_str().into(),
            why: code.into(),
        };
        self.record_now(&change, Refs { session: Some(&h.session), ..Default::default() }, None);
    }

    /// Tells the guests of each dropped prompt, with `note`, and records each as refused.
    fn drop_prompts(&self, dropped: &[Pending], note: &str) {
        for p in dropped {
            let w = Wire::GuestReceipt { id: p.signed.body.id.clone(), state: "dropped".into(), note: note.into() };
            self.send_joined(&p.signed.by, None, w);
            self.record_refused(&p.signed, "dropped at take-back");
        }
    }

    /// `save_driver` for one who writes together (`daemon::write`): the person, machine, epoch and session key.
    pub(super) fn save_driver_of(&self, id: &str, who: Option<(&str, EndpointId, u64, &str)>) {
        let saved =
            who.map(|(p, m, e, k)| Saved { person: p.into(), machine: m, epoch: e, key: k.into(), direct: true });
        self.save_driver(id, saved);
    }

    /// Keeps (or with `None`, forgets) who drives the session `id`, for the record row a restart writes.
    fn save_driver(&self, id: &str, saved: Option<Saved>) {
        let g = self.inner.lock().unwrap();
        let mut all: BTreeMap<String, Saved> =
            g.store.get(DRIVERS_KEY).ok().flatten().and_then(|v| serde_json::from_str(&v).ok()).unwrap_or_default();
        match saved {
            Some(s) => {
                all.insert(id.to_string(), s);
            }
            None => {
                all.remove(id);
            }
        }
        let r = if all.is_empty() {
            g.store.delete_prefix(DRIVERS_KEY)
        } else {
            g.store.set(DRIVERS_KEY, &serde_json::to_string(&all).unwrap_or_default())
        };
        if let Err(e) = r {
            log(&format!("who drives was not kept: {e:#}"));
        }
    }

    /// Keeps the halts in the store, so a restart keeps them.
    pub(super) fn save_halts(&self) {
        let halts = self.joined.lock().unwrap().halts.clone();
        let g = self.inner.lock().unwrap();
        let r = if halts.is_empty() {
            g.store.delete_prefix(HALTS_KEY)
        } else {
            g.store.set(HALTS_KEY, &serde_json::to_string(&halts).unwrap_or_default())
        };
        if let Err(e) = r {
            log(&format!("the halts were not kept: {e:#}"));
        }
    }

    /// At start: guests who drove a session here when this daemon stopped no longer do. Hosting is memory only, so
    /// nothing is hosted now; each gets a driver change row (why "restart"). The halts kept come back, and a Claude
    /// Code session a guest drove in direct mode gets one, since a prompt of theirs may be running.
    pub(super) fn drive_restart(&self) {
        let (all, halts): (BTreeMap<String, Saved>, std::collections::HashMap<String, String>) = {
            let g = self.inner.lock().unwrap();
            let get = |k: &str| g.store.get(k).ok().flatten();
            (
                get(DRIVERS_KEY).and_then(|v| serde_json::from_str(&v).ok()).unwrap_or_default(),
                get(HALTS_KEY).and_then(|v| serde_json::from_str(&v).ok()).unwrap_or_default(),
            )
        };
        {
            let mut st = self.joined.lock().unwrap();
            st.halts.extend(halts);
            for s in all.values().filter(|s| s.direct && s.key.starts_with("claude-code:")) {
                st.halts.insert(s.key.clone(), format!("{}'s Huddle restarted while {} drove", self.person, s.person));
                st.halt_at.insert(s.key.clone(), util::now_ms());
            }
        }
        self.save_halts();
        for (session, s) in &all {
            let change = RecordBody::DriverChange {
                session: session.clone(),
                driver: None,
                machine: None,
                grant: None,
                epoch: new_epoch(s.epoch),
                mode: Mode::Forward.as_str().into(),
                why: "restart".into(),
            };
            self.record_now(&change, Refs { session: Some(session), ..Default::default() }, None);
            log(&format!("{} no longer drives a session here: this daemon restarted", s.person));
        }
        if !all.is_empty() {
            let _ = self.inner.lock().unwrap().store.delete_prefix(DRIVERS_KEY);
        }
    }

    /// This daemon is stopping: each guest is told to join again once it is back. From now on nothing returns the
    /// driver right here, so the next start records why it ended ("restart").
    pub(super) fn drive_shutdown(&self) {
        let out: Vec<(EndpointId, u64, joined::JoinedView)> = {
            let mut st = self.joined.lock().unwrap();
            st.stopping = true;
            let why = format!("{}'s machine restarted: join again", self.person);
            st.hosted
                .values()
                .flat_map(|h| h.guests.iter().map(|(p, g)| (*p, g.link, self.view_closed(h, &why))).collect::<Vec<_>>())
                .collect()
        };
        for (peer, link, view) in out {
            self.send_joined(&peer, Some(link), Wire::JoinState { view: Box::new(view) });
        }
    }

    /// Whether `person` drives the session `session` hosted here now: they are not asked to approve its tool calls,
    /// and their answers for it are rejected.
    pub(super) fn drives(&self, session: &str, person: &str) -> bool {
        self.joined.lock().unwrap().hosted.get(session).is_some_and(|h| h.driver.person() == Some(person))
            || self.writes_in(session, person)
    }

    /// Drivers (under the grant `only`, if given) whose drive grant no longer gives them their session: the host
    /// drives again.
    pub(super) fn drive_check_grants(&self, only: Option<&str>, now: i64) {
        self.write_check_grants(only, now);
        let drivers: Vec<(String, Option<String>, String, EndpointId, String)> = {
            let st = self.joined.lock().unwrap();
            st.hosted
                .values()
                .filter_map(|h| match &h.driver {
                    Driver::Guest { person, machine, grant, .. } if only.is_none_or(|g| g == grant) => {
                        Some((h.session.clone(), h.repo.clone(), person.clone(), *machine, grant.clone()))
                    }
                    _ => None,
                })
                .collect()
        };
        for (session, repo, person, machine, grant) in drivers {
            let sref = SessionRef { session: session.clone(), repo };
            if !self.may_use_under(&person, &machine, Right::Drive, &sref, now, &grant)
                && !self.drive_regrant(&session, &person, &machine, &sref, &grant, now)
            {
                self.driver_lost(&session, "grant-ended", None);
            }
        }
    }

    /// The drive grant `old` of the driver of `session` no longer gives it, but another live one does: the driver
    /// keeps the wheel under that one (their page signs with it from the next view on), and nobody is told that a
    /// right to drive ended while one still stands.
    fn drive_regrant(
        &self,
        session: &str,
        person: &str,
        machine: &EndpointId,
        sref: &SessionRef,
        old: &str,
        now: i64,
    ) -> bool {
        let Some(other) = self.may_use(person, machine, Right::Drive, sref, now).filter(|g| g != old) else {
            return false;
        };
        {
            let mut st = self.joined.lock().unwrap();
            let Some(h) = st.hosted.get_mut(session) else { return false };
            match &mut h.driver {
                Driver::Guest { grant, machine: m, .. } if grant == old && m == machine => *grant = other.clone(),
                _ => return false,
            }
            let mut r = row("driver", session, format!("{person} drives on under another drive grant ({other})"));
            r.person = Some(person.to_string());
            st.push(r);
        }
        self.broadcast_view(session);
        self.joined_changed.notify_waiters();
        log(&format!("{person} drives {session} on under drive grant {other}"));
        true
    }

    /// A driver's prompt from the guest `peer` for the session `session` hosted here, after `take_guest_send`'s checks
    /// of link, signature, form, person and freshness: it must come from the driver, at the current epoch, under the
    /// drive grant it drives under, which must still give it the session. Then it waits: for the host (forward), or for
    /// the session to be idle (direct).
    #[allow(clippy::too_many_arguments)]
    pub(super) fn take_drive_input(
        self: &Arc<Self>,
        peer: EndpointId,
        link: u64,
        s: &Signed<GuestInput>,
        text: String,
        session: &str,
        repo: Option<String>,
        guest: &str,
        now: i64,
    ) {
        let sref = SessionRef { session: session.to_string(), repo };
        let grant_ok = self.may_use_under(guest, &peer, Right::Drive, &sref, now, &s.body.grant);
        enum Out {
            Refused(String, bool),
            Queued(Mode),
        }
        let out = {
            let mut st = self.joined.lock().unwrap();
            let code = jd::fresh_code(&st);
            let Some(h) = st.hosted.get_mut(session) else { return };
            let waiting = h.waiting.iter().filter(|w| w.signed.body.role == Role::Drive).count();
            // Writing together: a limit for each person, so nobody fills the queue (`live::MAX_NEXT_PER_PERSON`).
            let theirs = h.waiting.iter().filter(|w| w.signed.body.role == Role::Drive && w.signed.by == peer).count();
            match drive_fault(h, s, &self.person) {
                Some(why) => Out::Refused(why, false),
                None if !grant_ok => Out::Refused("your drive grant no longer gives you this session".into(), true),
                None if h.together.on && theirs >= crate::live::MAX_NEXT_PER_PERSON => Out::Refused(
                    format!("{} of your prompts wait already: send this one once one has gone in", theirs),
                    false,
                ),
                None if !h.together.on && waiting >= joined::MAX_WAITING_PROMPTS => {
                    Out::Refused(format!("{} prompts are waiting already", joined::MAX_WAITING_PROMPTS), false)
                }
                None => {
                    let mode = h.mode;
                    let order = h.together.next_order();
                    let p = Pending { signed: s.clone(), text: text.clone(), code: code.clone(), arrived: now, order };
                    h.waiting.push_back(p);
                    let mut r = match mode {
                        Mode::Forward => {
                            let mut r = row("prompt", session, format!("prompt from {guest} [{code}]"));
                            r.code = Some(code.clone());
                            r
                        }
                        Mode::Direct => {
                            row("prompt", session, format!("prompt from {guest}, waiting for the session to be idle"))
                        }
                    };
                    (r.person, r.text, r.state) = (Some(guest.to_string()), Some(text), Some("waiting".into()));
                    st.push(r);
                    Out::Queued(mode)
                }
            }
        };
        match out {
            Out::Refused(why, lost) => {
                self.refuse_input(&peer, link, session, guest, &s.body.id, &why);
                self.record_refused(s, &why);
                if lost {
                    // The grant it was signed under ended: the wheel goes back unless another grant still gives it.
                    self.drive_check_grants(None, now);
                }
            }
            Out::Queued(mode) => {
                let note = match mode {
                    Mode::Forward => format!("waiting for {}", self.person),
                    Mode::Direct => "waiting for the session to be idle".into(),
                };
                let w = Wire::GuestReceipt { id: s.body.id.clone(), state: "queued".into(), note };
                self.send_joined(&peer, Some(link), w);
                self.joined_changed.notify_waiters();
                if self.is_live(session) {
                    self.live_kick(session);
                } else if mode == Mode::Direct {
                    tokio::spawn(self.clone().drive_pump(session.to_string()));
                }
            }
        }
    }

    /// A refused or dropped driver's prompt, in the approval record: at most `MAX_REFUSED_ROWS_PER_MIN` a minute per
    /// guest machine.
    pub(super) fn record_refused(&self, s: &Signed<GuestInput>, why: &str) {
        let due = {
            let mut st = self.joined.lock().unwrap();
            jd::due(st.refused_records.entry(s.by).or_default(), util::now_ms())
        };
        if due {
            let refs = Refs { request: Some(&s.body.id), session: Some(&s.body.session), call: None };
            let body = RecordBody::GuestTurnRefused { turn: s.clone(), why: util::one_line(why, 300) };
            self.record_now(&body, refs, None);
        }
    }

    /// The approval record's row for a released input: the signed input, its text, how it went in and the evidence
    /// for its grant, marked used in the same write. Err: not written, and the input must not go in ("already
    /// released" if the record holds it).
    pub(super) fn record_guest_turn(&self, s: &Signed<GuestInput>, text: &str, release: &str) -> Result<u64, String> {
        let mut g = self.inner.lock().unwrap();
        let domain = grant::domain(g.team.as_ref().ok_or("not in a team")?);
        let evidence = self.evidence(&g, &s.body.grant, &s.by).map_err(|e| format!("{e:#}"))?;
        let body =
            RecordBody::GuestTurn { turn: s.clone(), input: Some(text.to_string()), release: release.into(), evidence };
        let refs = Refs { request: Some(&s.body.id), session: Some(&s.body.session), call: None };
        match self.record(&mut g, &domain, &body, refs, Some(&s.body.id)) {
            Ok(Some(seq)) => Ok(seq),
            Ok(None) => Err("already released".into()),
            Err(e) => Err(format!("the approval record could not be written: {e:#}")),
        }
    }

    /// A Claude Code hook of the session `key`: whether a hosted session is busy, and the halt its post-tool hooks
    /// answer with, hosted or not. No prompt clears the halt: a prompt the host typed and a turn a session cron started
    /// (which a driver may have set up) give the same payload. Only `huddle resume`, a pass, or `huddle turn` clears
    /// it.
    pub(super) fn drive_hook(
        self: &Arc<Self>,
        key: &str,
        event: &str,
        facts: Option<&crate::proto::ClaudeFacts>,
    ) -> Option<String> {
        let tool_failed = facts.is_some_and(|f| f.tool_failed);
        let mode = facts.and_then(|f| f.permission_mode.clone()).filter(|m| !m.is_empty());
        let (halt, idle) = {
            let mut st = self.joined.lock().unwrap();
            let halt = if event == "tool" { st.halts.get(key).cloned() } else { None };
            let mut idle = Vec::new();
            let mut rows = Vec::new();
            for h in st.hosted.values_mut().filter(|h| h.key == key) {
                if mode.is_some() {
                    h.permission_mode.clone_from(&mode);
                }
                match event {
                    "prompt" => h.busy = Some(true),
                    // A PostToolUse hook answered with a halt ends the turn, and Claude Code 2.1.353 runs no Stop hook
                    // after it (checked against the real program): the session is idle from here. A halting
                    // PostToolUseFailure was not checked, so it leaves the session busy until a Stop.
                    "tool" if halt.is_some() && !tool_failed => {
                        if h.busy == Some(true) {
                            h.turns_ended += 1;
                        }
                        h.busy = Some(false);
                        idle.push(h.session.clone());
                        rows.push(row("halt", &h.session, "the running turn was ended after a tool call".into()));
                    }
                    "tool" => h.busy = Some(true),
                    "stop" | "start" | "end" => {
                        if h.busy == Some(true) {
                            h.turns_ended += 1;
                        }
                        h.busy = Some(false);
                        idle.push(h.session.clone());
                    }
                    _ => {}
                }
            }
            for r in rows {
                st.push(r);
            }
            (halt, idle)
        };
        if !idle.is_empty() {
            // A handover that waited for this turn takes effect, and counted turns that are done come back. A live
            // session's own reader says when its turns end (`live.rs`).
            for id in idle.iter().filter(|id| self.live_run(id).is_none()) {
                self.wheel_turn_ended(id);
            }
            self.drive_idle.notify_waiters();
        }
        self.joined_changed.notify_waiters();
        halt
    }

    /// The notice the prompt hook of the session `key` gives the model: the host passed the driver right again, in
    /// direct mode, after a halt. Only for a prompt that holds the drive frame of the current epoch (`drive_epoch`), so
    /// a prompt the host typed, a turn the session started itself, or a stale frame does not get it; every such prompt
    /// gets it, until the next take. Only for the session's own prompt events, not a subagent's.
    pub(super) fn drive_notice(&self, key: &str, event: &str, drive_epoch: Option<u64>) -> Option<String> {
        if event == "prompt" {
            let mut st = self.joined.lock().unwrap();
            if st.resumed.remove(key) {
                return Some(RESUMED_TEXT.into());
            }
        }
        let epoch = drive_epoch.filter(|_| event == "prompt")?;
        let st = self.joined.lock().unwrap();
        let current = st.hosted.values().any(|h| {
            h.key == key && h.epoch == epoch && h.mode == Mode::Direct && matches!(h.driver, Driver::Guest { .. })
        });
        st.notices.get(key).filter(|_| current).cloned()
    }

    /// `huddle resume`: clears the halt a take-back left on the Claude Code session `session` names (or the only
    /// halted one), so its tool calls run again. The host's explicit act: no prompt clears a halt.
    pub(super) fn resume(&self, session: Option<&str>) -> Result<String> {
        let (key, label) = match session {
            Some(s) => match self.hosted_one(Some(s)) {
                Ok((id, label)) => {
                    let st = self.joined.lock().unwrap();
                    (st.hosted.get(&id).map(|h| h.key.clone()).unwrap_or_default(), label)
                }
                Err(_) => {
                    let (key, _, label, _) = self.resolve_session(s)?;
                    (key, label)
                }
            },
            None => {
                let st = self.joined.lock().unwrap();
                let keys: Vec<&String> = st.halts.keys().collect();
                match keys.as_slice() {
                    [] => return Ok("No session here has a halt: nothing to resume.".into()),
                    [k] => {
                        let label = st.hosted.values().find(|h| &h.key == *k).map(|h| h.label.clone());
                        ((*k).clone(), label.unwrap_or_else(|| "the session".into()))
                    }
                    _ => bail!("More than one session here has a halt: say which with --session."),
                }
            }
        };
        let cleared = {
            let mut st = self.joined.lock().unwrap();
            let cleared = st.halts.remove(&key).is_some();
            if cleared {
                st.resumed.insert(key.clone());
                let ids: Vec<String> = st.hosted.values().filter(|h| h.key == key).map(|h| h.session.clone()).collect();
                for id in ids {
                    st.push(row("halt", &id, "you resumed: the halt is cleared".into()));
                }
            }
            cleared
        };
        if !cleared {
            return Ok(format!("{label} has no halt: nothing to resume."));
        }
        self.save_halts();
        self.joined_changed.notify_waiters();
        Ok(format!("{label} runs tool calls again: the halt is cleared."))
    }

    /// The halt the post-tool hook of a subagent of the session `key` answers with: busy and idle are left as they are.
    pub(super) fn drive_halt(&self, key: &str, event: &str) -> Option<String> {
        (event == "tool").then(|| self.joined.lock().unwrap().halts.get(key).cloned()).flatten()
    }

    /// The messaging socket of the Claude Code session `id`.
    fn drive_socket(&self, id: &str) -> Option<crate::agent::ClaudeSocket> {
        #[cfg(test)]
        if let Some(dir) = self.fake_claude_dir.lock().unwrap().clone() {
            return crate::claude::socket_in(&dir, id);
        }
        crate::claude::socket_for(Some(id), None)
    }

    /// Writes a released prompt's frame `text` into the hosted session `t`, by the route its agent has
    /// (`direct_route`). Claude Code's rests on its own documentation, Codex's on a real run; the others are unverified.
    pub(super) async fn drive_write(self: &Arc<Self>, t: &Target, text: String) -> DriveWrite {
        match direct_route(&t.agent) {
            Some(Route::ClaudeInbox) => {
                let Some(sock) = self.drive_socket(t.key.strip_prefix("claude-code:").unwrap_or(&t.key)) else {
                    return DriveWrite::Failed("the session has no messaging socket now".into());
                };
                match tokio::task::spawn_blocking(move || crate::agent::post_to_claude(&sock, &text)).await {
                    Ok(Ok(())) => DriveWrite::Written,
                    Ok(Err(e)) => DriveWrite::Failed(e.to_string()),
                    Err(e) => DriveWrite::Failed(e.to_string()),
                }
            }
            Some(Route::CodexQueue) => self.codex_drive(t, &text).await,
            Some(Route::Deliver) => self.deliver_drive(t, text),
            // A live session's queue writes its own (`live_pump`); `direct_route` never names it.
            Some(Route::Live) => DriveWrite::Failed("a live session writes its own turns".into()),
            Some(Route::OpencodePoll) => self.offer_drive(t, text),
            None => DriveWrite::Failed(format!(
                "no documented way to put a prompt into a running {} session",
                crate::agent::display_name(&t.agent)
            )),
        }
    }

    /// Codex: `codex queue --thread ID --message FRAME`, as mail uses it, against the `CODEX_HOME` the session's hooks
    /// named, and only while a Codex process runs the session. Exit 0 counts as written.
    async fn codex_drive(&self, t: &Target, text: &str) -> DriveWrite {
        let Some(thread) = t.key.strip_prefix("codex:").filter(|s| !s.is_empty()) else {
            return DriveWrite::Failed("the session has no Codex thread id".into());
        };
        if text.len() > super::mail::HANDOFF_MAX {
            return DriveWrite::Failed("too long to hand to `codex queue` in one command".into());
        }
        let Some(bin) = self.agent_bin("codex") else {
            return DriveWrite::Failed("codex is not installed here".into());
        };
        let (home, running) = {
            let g = self.inner.lock().unwrap();
            let live = g.live.get(&t.key);
            let home = live.and_then(|l| l.codex_home.clone()).or_else(|| g.store.codex_home(&t.key).ok().flatten());
            (home, live.is_some_and(|l| l.reg.pid.is_none_or(util::pid_alive)))
        };
        // For a thread no Codex process runs, `codex queue` exits 0 and runs nothing (codex-cli 0.179.0; it ran once
        // `codex queue --resume` resumed the thread): that would count as written and is not. The pid is the process
        // the hooks ran under: the interactive `codex` for a TUI session (seen). For a thread hosted by a long-lived
        // app-server (`codex app-server`, `codex remote-control`) it can outlive the thread, and this check then
        // passes: unverified.
        if !running {
            return DriveWrite::Failed(
                "the Codex session is not running here: `codex queue` would leave the prompt waiting with nothing to \
                 run it"
                    .into(),
            );
        }
        let args = super::mail::codex_queue(thread);
        let run = super::mail::handoff_command(crate::agent::command_at(&bin), &args, text, home.as_deref()).output();
        match tokio::time::timeout(Duration::from_secs(CODEX_SECS), run).await {
            Ok(Ok(o)) if o.status.success() => DriveWrite::Written,
            Ok(Ok(o)) => DriveWrite::Failed(format!(
                "`codex queue` failed: {}",
                util::one_line(String::from_utf8_lossy(&o.stderr).trim(), 200)
            )),
            Ok(Err(e)) => DriveWrite::Failed(format!("`codex queue` did not run: {e}")),
            Err(_) => DriveWrite::Failed(format!("`codex queue` did not finish within {CODEX_SECS} s")),
        }
    }

    /// The Antigravity App (unverified): a `Deliver` event with the turn id on the session's adapter connection, which
    /// its sidecar hands to `agentapi send-message`. Written once the sidecar answers `Delivered` with that id.
    fn deliver_drive(&self, t: &Target, text: String) -> DriveWrite {
        let tx = {
            let g = self.inner.lock().unwrap();
            g.live.get(&t.key).filter(|l| l.mcp_push).and_then(|l| l.conn).and_then(|c| g.conns.get(&c).cloned())
        };
        let Some(tx) = tx else {
            return DriveWrite::Failed("no delivery adapter is connected for this session".into());
        };
        let (ack_tx, ack) = tokio::sync::oneshot::channel();
        self.joined.lock().unwrap().drive_in_flight.insert(t.id.clone(), (t.key.clone(), ack_tx));
        let ev = crate::proto::Event::Deliver { key: t.key.clone(), ids: vec![t.id.clone()], text };
        if tx.send(serde_json::to_string(&ev).expect("event serializes")).is_err() {
            self.drive_forget(t);
            return DriveWrite::Failed("the session's delivery adapter went away".into());
        }
        DriveWrite::Waiting(ack)
    }

    /// opencode (unverified): offered to the session; Huddle's opencode plugin takes it with its next poll (`drive_poll`)
    /// and hands it to `promptAsync`. Written once the poll answers `Delivered` with the turn id.
    fn offer_drive(&self, t: &Target, text: String) -> DriveWrite {
        let (ack_tx, ack) = tokio::sync::oneshot::channel();
        let mut st = self.joined.lock().unwrap();
        st.drive_in_flight.insert(t.id.clone(), (t.key.clone(), ack_tx));
        st.drive_offers.insert(t.key.clone(), (t.id.clone(), text));
        DriveWrite::Waiting(ack)
    }

    /// The handoff of `t` is over: no answer for it is waited for, and it is no longer offered.
    fn drive_forget(&self, t: &Target) {
        let mut st = self.joined.lock().unwrap();
        st.drive_in_flight.remove(&t.id);
        if st.drive_offers.get(&t.key).is_some_and(|(id, _)| *id == t.id) {
            st.drive_offers.remove(&t.key);
        }
    }

    /// An opencode session's poll: the direct-mode prompt offered to it, if any, as its frame and turn id. From now on
    /// it waits for the poll's `Delivered`.
    pub(super) fn drive_poll(&self, key: &str) -> Option<(String, String)> {
        self.joined.lock().unwrap().drive_offers.remove(key).map(|(id, text)| (text, id))
    }

    /// An adapter's answer for the session `key` (`Delivered`: `ok`; `PushFailed`: not): the ids among `ids` that are
    /// direct-mode prompts handed to it are answered here and left out of what is returned, which is mail.
    pub(super) fn drive_answer(&self, key: &str, ids: Vec<String>, ok: bool) -> Vec<String> {
        let mut st = self.joined.lock().unwrap();
        if st.drive_in_flight.is_empty() {
            return ids;
        }
        let mut mail = Vec::new();
        for id in ids {
            match st.drive_in_flight.get(&id) {
                Some((k, _)) if k == key => {
                    let (_, tx) = st.drive_in_flight.remove(&id).expect("just found");
                    let _ =
                        tx.send(if ok { Ok(()) } else { Err("the session's adapter could not hand it over".into()) });
                }
                _ => mail.push(id),
            }
        }
        mail
    }

    /// Direct mode: writes the waiting prompts of the session `session` into it (`drive_write`), one at a time, each
    /// once the session is idle. The check that a prompt may still go in and its removal from the queue are one step under the
    /// joined-session lock, the same lock `take` holds while it voids the queue; the socket write follows it.
    pub(super) async fn drive_pump(self: Arc<Self>, session: String) {
        let Some(lock) = self.joined.lock().unwrap().hosted.get(&session).map(|h| h.release.clone()) else { return };
        let _held = lock.lock_owned().await;
        loop {
            let next = {
                let st = self.joined.lock().unwrap();
                let Some(h) = st.hosted.get(&session) else { return };
                h.waiting
                    .iter()
                    .find(|p| p.signed.body.role == Role::Drive)
                    .map(|p| (p.signed.body.id.clone(), h.key.clone(), h.agent.clone(), h.repo.clone(), h.mode))
            };
            let Some((id, key, agent, repo, Mode::Direct)) = next else { return };
            // Wait for the session to be idle, as its hooks say.
            loop {
                let idle = self.drive_idle.notified();
                tokio::pin!(idle);
                idle.as_mut().enable();
                let (busy, there) = {
                    let st = self.joined.lock().unwrap();
                    let Some(h) = st.hosted.get(&session) else { return };
                    (h.busy, h.waiting.iter().any(|p| p.signed.body.id == id))
                };
                if !there || busy != Some(true) {
                    break;
                }
                let _ = tokio::time::timeout(Duration::from_secs(joined::TICK_SECS), idle).await;
            }
            let Some(p) = ({
                let st = self.joined.lock().unwrap();
                st.hosted.get(&session).and_then(|h| h.waiting.iter().find(|p| p.signed.body.id == id).cloned())
            }) else {
                continue;
            };
            let b = &p.signed.body;
            let sref = SessionRef { session: session.clone(), repo };
            let grant_ok = self.may_use_under(&b.guest, &p.signed.by, Right::Drive, &sref, util::now_ms(), &b.grant);
            let fault = {
                let mut st = self.joined.lock().unwrap();
                let Some(h) = st.hosted.get_mut(&session) else { return };
                let Some(i) = h.waiting.iter().position(|w| w.signed.body.id == id) else { continue };
                let fault = drive_fault(h, &p.signed, &self.person)
                    .or_else(|| (!grant_ok).then(|| "your drive grant no longer gives you this session".to_string()))
                    .or_else(|| (h.mode != Mode::Direct).then(|| "the session is in forward mode now".to_string()));
                h.waiting.remove(i);
                if fault.is_none() {
                    h.writing = Some(id.clone());
                }
                fault
            };
            if let Some(why) = fault {
                let w = Wire::GuestReceipt { id: id.clone(), state: "refused".into(), note: why.clone() };
                self.send_joined(&p.signed.by, None, w);
                self.record_refused(&p.signed, &why);
                if !grant_ok {
                    self.drive_check_grants(None, util::now_ms());
                }
                self.joined_changed.notify_waiters();
                continue;
            }
            if let Err(why) = self.record_guest_turn(&p.signed, &p.text, "direct") {
                self.set_writing(&session, None);
                let w = Wire::GuestReceipt { id: id.clone(), state: "failed".into(), note: format!("not sent: {why}") };
                self.send_joined(&p.signed.by, None, w);
                continue;
            }
            let mut r = row("prompt", &session, format!("prompt from {}, going into the session now", b.guest));
            (r.person, r.text, r.state) = (Some(b.guest.clone()), Some(p.text.clone()), Some("released".into()));
            self.joined_push(r);
            let again = self.joined.lock().unwrap().hosted.get(&session).is_some_and(|h| h.taken_back);
            let text = crate::render::guest_drive_text(b, &p.text, again);
            let target = Target { key, agent, id: id.clone() };
            let posted = match self.drive_write(&target, text).await {
                DriveWrite::Written => Ok(()),
                DriveWrite::Failed(why) => Err(why),
                DriveWrite::Waiting(ack) => {
                    let answer = tokio::time::timeout(Duration::from_secs(ACK_SECS), ack).await;
                    self.drive_forget(&target);
                    match answer {
                        Ok(Ok(r)) => r,
                        Ok(Err(_)) => Err("the session's adapter went away".into()),
                        Err(_) => Err(format!("the session's adapter did not answer within {ACK_SECS} s")),
                    }
                }
            };
            self.set_writing(&session, posted.as_ref().ok().map(|_| ()));
            match posted {
                Ok(()) => {
                    log(&format!("{}'s prompt went into a hosted session", b.guest));
                    let w = Wire::GuestReceipt { id, state: "released".into(), note: DIRECT_RELEASED.into() };
                    self.send_joined(&p.signed.by, None, w);
                }
                Err(why) => {
                    log(&format!("{}'s prompt could not be written into a hosted session: {why}", b.guest));
                    let refs = Refs { request: Some(&id), session: Some(&session), call: None };
                    self.record_now(&RecordBody::GuestTurnFailed { why: why.clone() }, refs, None);
                    let mut r = row("receipt", &session, format!("{}'s prompt could not be written: {why}", b.guest));
                    (r.person, r.state) = (Some(b.guest.clone()), Some("failed".into()));
                    self.joined_push(r);
                    let w = Wire::GuestReceipt { id, state: "failed".into(), note: why };
                    self.send_joined(&p.signed.by, None, w);
                }
            }
        }
    }

    /// The write of a prompt into the session `session` ended (`Some`: it was written, so a turn starts).
    fn set_writing(&self, session: &str, written: Option<()>) {
        let by = {
            let mut st = self.joined.lock().unwrap();
            let Some(h) = st.hosted.get_mut(session) else { return };
            h.writing = None;
            if written.is_none() {
                return;
            }
            h.busy = Some(true);
            h.driver.person().map(str::to_string)
        };
        self.wheel_turn_began(session, by.as_deref());
    }
}

/// Takes every waiting driver's prompt out of `h`.
fn drain_prompts(h: &mut Hosted) -> Vec<Pending> {
    // Those of people who write together are theirs, not the wheel's: a change of the wheel leaves them.
    let writers = h.together.writers.keys().copied().collect::<std::collections::HashSet<_>>();
    let (prompts, rest): (Vec<Pending>, Vec<Pending>) = std::mem::take(&mut h.waiting)
        .into_iter()
        .partition(|p| p.signed.body.role == Role::Drive && !writers.contains(&p.signed.by));
    h.waiting = rest.into();
    prompts
}

/// What a Claude Code session's next prompt hook tells the model after `host` passed the driver right to `guest` again
/// following a halt. In a real Claude Code 2.1.353 session (a small model), after a halt the model refused a re-passed driver's
/// prompts, also when the prompt's own frame said the right was passed again (the frame came from a peer, the halt from
/// a hook); with this text as the prompt hook's `additionalContext` it ran the prompt.
/// What a direct pass says of the session's permission mode, as its hooks last named it: in auto mode Claude Code
/// decides a call itself, and in bypassPermissions mode nothing asks, so the host is not asked about the guest's
/// calls.
fn mode_warning(mode: Option<&str>) -> String {
    match mode {
        Some("auto") => " This session is in auto mode now (its hooks say so): auto mode, not you, decides whether \
                         each of the driver's tool calls runs, and you may not be asked."
            .into(),
        Some("bypassPermissions") => " This session runs with permissions bypassed now (its hooks say so): nothing \
                                      asks you before the driver's tool calls run; only Huddle's approval gate, if on, \
                                      does."
            .into(),
        _ => String::new(),
    }
}

/// What the next prompt after a resume tells the model, once: a real Claude Code session went on refusing tools after
/// a halt was cleared until a context line said the stop no longer applied.
const RESUMED_TEXT: &str = "Huddle: the host let this session use tools again, so the earlier Huddle notice that ended \
                            a turn no longer applies. Tools may be used again.";

pub(super) fn notice_text(host: &str, guest: &str) -> String {
    format!(
        "Huddle: {host} passed the driver right to {guest} again, so the earlier Huddle notice that ended a turn no \
         longer applies. {guest}'s prompts arrive as messages from another Claude session."
    )
}

#[cfg(test)]
mod tests {
    use super::super::confirm::{ConfirmText, DialogOutput};
    use super::super::joined::tests::*;
    use super::*;
    use crate::locks::Mutex;
    use crate::{
        grant::GrantRevoke,
        proto::{ConfirmState, ConfirmStatus, Request},
    };

    fn sref(w: &World) -> SessionRef {
        SessionRef { session: w.id.clone(), repo: Some("acme/web".into()) }
    }

    /// The approval record of `d`: each row's kind and body.
    fn record(d: &Daemon) -> Vec<RecordBody> {
        let rows = d.inner.lock().unwrap().store.record_rows(1, 1000).unwrap();
        rows.iter().map(|r| serde_json::from_str(&r.body).unwrap()).collect()
    }

    fn driver_changes(d: &Daemon) -> Vec<(Option<String>, String, u64)> {
        record(d)
            .into_iter()
            .filter_map(|b| match b {
                RecordBody::DriverChange { driver, why, epoch, .. } => Some((driver, why, epoch)),
                _ => None,
            })
            .collect()
    }

    fn refused(d: &Daemon) -> Vec<String> {
        record(d)
            .into_iter()
            .filter_map(|b| match b {
                RecordBody::GuestTurnRefused { why, .. } => Some(why),
                _ => None,
            })
            .collect()
    }

    /// bob joined alice's hosted web-1 under a watch-full grant.
    async fn joined(w: &World) {
        grant(w, "bob");
        hosting(w);
        bob_joins(w).await.unwrap();
        take_sent(&w.a, &w.b.key.public());
    }

    /// carol joins too, from her air.
    fn carol_joins(w: &World) {
        grant(w, "carol");
        w.a.take_join_ask(w.air.public(), AIR_LINK, w.id.clone(), false);
        take_sent(&w.a, &w.air.public());
    }

    /// As if alice confirmed `huddle pass person` in the window: the guest's live drive grant, else a new one.
    fn pass_now(w: &World, person: &str, machine: EndpointId, direct: bool) -> Result<String> {
        let use_ = match w.a.may_use(person, &machine, Right::Drive, &sref(w), util::now_ms()) {
            Some(id) => GrantUse::Live { id, ends: 0 },
            None => GrantUse::Issue(Box::new(w.a.validate_issue(person, Right::Drive, Some(&w.id), None, 60)?)),
        };
        let said = w.a.pass_confirmed(&w.id, person, machine, direct, 60, use_)?;
        pump(&w.a, &w.b);
        Ok(said)
    }

    fn driver_of(w: &World) -> Driver {
        w.a.joined.lock().unwrap().hosted[&w.id].driver.clone()
    }

    fn epoch(w: &World) -> u64 {
        w.a.joined.lock().unwrap().hosted[&w.id].epoch
    }

    fn drive_grant(w: &World) -> String {
        match driver_of(w) {
            Driver::Guest { grant, .. } => grant,
            Driver::Host => panic!("the host drives"),
        }
    }

    /// A driver's prompt of `who`'s, signed by `key`, under `grant` at `epoch`.
    fn prompt(w: &World, key: &iroh::SecretKey, who: &str, grant: &str, epoch: u64, text: &str) -> Signed<GuestInput> {
        let mut b = input(w, key, who, grant, text).body;
        (b.role, b.epoch) = (Role::Drive, epoch);
        joined::sign(b, key, &grant::domain(&w.a.team_state().unwrap()))
    }

    /// bob's machine sends a driver's prompt, taken in by alice's: the receipts bob's machine gets.
    fn bob_drives(w: &World, text: &str) -> Vec<(String, String, String)> {
        w.b.guest_send(text, Role::Drive).unwrap();
        pump(&w.b, &w.a);
        receipts(&take_sent(&w.a, &w.b.key.public()))
    }

    /// A window that answers with whatever `typed` holds then, and keeps what it showed.
    fn at_the_screen(d: &Daemon) -> (Arc<Mutex<String>>, Arc<Mutex<Option<ConfirmText>>>) {
        let typed = Arc::new(Mutex::new(String::new()));
        let shown = Arc::new(Mutex::new(None));
        let (t, s) = (typed.clone(), shown.clone());
        *d.fake_dialog.lock().unwrap() = Some(Arc::new(move |text: &ConfirmText| {
            *s.lock().unwrap() = Some(text.clone());
            let typed = t.lock().unwrap().clone();
            DialogOutput::Answered { confirm: typed != "cancel", typed }
        }));
        (typed, shown)
    }

    async fn pass_in_window(w: &World, person: &str, direct: bool, typed: &str) -> (ConfirmStatus, ConfirmText) {
        let (t, shown) = at_the_screen(&w.a);
        let started = w.a.pass(person, None, 60, direct, None, false).unwrap();
        *t.lock().unwrap() = if typed.is_empty() { started.code.clone() } else { typed.into() };
        let status = w.a.confirm_wait(&started.ticket, 10).await.unwrap();
        let text = shown.lock().unwrap().clone().unwrap();
        (status, text)
    }

    #[tokio::test]
    async fn pass_needs_the_window_and_a_joined_guest() {
        let w = world();
        grant(&w, "bob");
        hosting(&w);
        let e = w.a.pass("bob", None, 60, false, None, false).unwrap_err().to_string();
        assert_eq!(e, format!("bob has not joined web-1: bob runs `{CLI} join-session alice/web-1` first."));
        bob_joins(&w).await.unwrap();
        // Cancelled in the window: nothing changes.
        let (status, _) = pass_in_window(&w, "bob", false, "cancel").await;
        assert_ne!(status.state, ConfirmState::Confirmed);
        assert_eq!(driver_of(&w), Driver::Host);
        assert!(!w.a.drives(&w.id, "bob"));
        let (status, text) = pass_in_window(&w, "bob", false, "").await;
        assert_eq!(status.state, ConfirmState::Confirmed, "{}", status.message);
        assert_eq!(text.action, "Make bob the driver of web-1");
        assert!(text.body.contains("wait in `huddle host`"), "{}", text.body);
        assert!(text.body.contains("Take it back at once with `huddle take` (no window)."), "{}", text.body);
        assert!(w.a.drives(&w.id, "bob"));
        pump(&w.a, &w.b);
        let v = w.b.joined_since(0, 0).await.joined.unwrap();
        assert_eq!((v.you.as_str(), v.driver.as_deref()), ("driver", Some("bob")));
    }

    #[tokio::test]
    async fn pass_issues_a_session_drive_grant_when_none_is_live() {
        let w = world();
        joined(&w).await;
        let (status, text) = pass_in_window(&w, "bob", false, "").await;
        assert_eq!(status.state, ConfirmState::Confirmed, "{}", status.message);
        assert!(text.body.contains("Gives bob a drive grant over web-1 for 1 hour."), "{}", text.body);
        let team = w.a.team_state().unwrap();
        let grants = w.a.inner.lock().unwrap().store.grants(&grant::domain(&team)).unwrap();
        let drive: Vec<_> = grants.iter().filter(|(s, ..)| s.body.right == Right::Drive).collect();
        assert_eq!(drive.len(), 1);
        let g = &drive[0].0.body;
        assert_eq!((g.grantee.as_str(), g.session.as_ref().map(|s| s.session.as_str())), ("bob", Some(w.id.as_str())));
        assert_eq!(drive_grant(&w), g.id);
        let changes = driver_changes(&w.a);
        assert_eq!(changes, vec![(Some("bob".to_string()), "pass".to_string(), epoch(&w))]);
    }

    #[tokio::test]
    async fn pass_uses_a_live_grant() {
        let w = world();
        joined(&w).await;
        let plan = w.a.validate_issue("bob", Right::Drive, Some(&w.id), None, 30).unwrap();
        let id = w.a.give_grant(&plan, Right::Drive).unwrap().id;
        let (status, text) = pass_in_window(&w, "bob", false, "").await;
        assert_eq!(status.state, ConfirmState::Confirmed, "{}", status.message);
        assert!(text.body.contains(&format!("Uses bob's drive grant {id}")), "{}", text.body);
        assert_eq!(drive_grant(&w), id);
        let team = w.a.team_state().unwrap();
        let grants = w.a.inner.lock().unwrap().store.grants(&grant::domain(&team)).unwrap();
        assert_eq!(grants.iter().filter(|(s, ..)| s.body.right == Right::Drive).count(), 1);
    }

    #[tokio::test]
    async fn unknown_agent_direct_refused() {
        let w = world();
        joined(&w).await;
        for (agent, name) in [("gemini", "Gemini CLI"), ("copilot", "Copilot"), ("cursor", "Cursor"), ("grok", "Grok")]
        {
            w.a.joined.lock().unwrap().hosted.get_mut(&w.id).unwrap().agent = agent.into();
            let e = w.a.pass("bob", None, 60, true, None, false).unwrap_err().to_string();
            assert_eq!(
                e,
                format!(
                    "no documented way to put a prompt into a running {name} session: forward mode only (pass \
                     without --direct)."
                )
            );
        }
        // Forward is fine, and says how the host forwards without shell mode.
        let body = pass_in_window(&w, "bob", false, "cancel").await.1.body;
        assert!(
            body.contains("run `huddle turn CODE` in a terminal and paste what it prints into Grok yourself"),
            "{body}"
        );
        // The documented-elsewhere routes are offered, with the label.
        w.a.joined.lock().unwrap().hosted.get_mut(&w.id).unwrap().agent = "codex".into();
        let body = pass_in_window(&w, "bob", true, "cancel").await.1.body;
        assert!(body.contains("Huddle runs `codex queue --thread ID --message TEXT` for each."), "{body}");
        assert!(body.contains("UNVERIFIED: whether it can answer Codex's approval prompts"), "{body}");
        // An Antigravity CLI conversation (no App hooks seen for it): forward mode only.
        w.a.joined.lock().unwrap().hosted.get_mut(&w.id).unwrap().agent = "antigravity".into();
        let e = w.a.pass("bob", None, 60, true, None, false).unwrap_err().to_string();
        assert!(e.starts_with("no documented way to put a prompt into a running Antigravity CLI session"), "{e}");
        assert!(w.a.pass("bob", None, 60, false, None, false).is_ok());
    }

    /// The Codex session `key` runs here, in this process as far as the daemon can tell.
    #[cfg(unix)]
    async fn codex_running(w: &World, thread: &str, pid: u32) {
        let call = crate::proto::HookCall {
            activity: None,
            through_reason: Some(false),
            claude: None,
            subagent: false,
            host: None,
            agent: "codex".into(),
            event: "start".into(),
            session_id: thread.into(),
            cwd: Some("/work".into()),
            pid: Some(pid),
            mail: false,
            transcript: None,
            doing: None,
            keep: false,
            name: None,
            dirs: Vec::new(),
            codex_home: Some("/work/.codex".into()),
            seen: None,
        };
        w.a.hook(call).await.unwrap();
    }

    /// Waits until `f` holds, for up to 5 s.
    async fn until(mut f: impl FnMut() -> bool) {
        for _ in 0..250 {
            if f() {
                return;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        panic!("never happened");
    }

    /// The direct releases in alice's record: how each went in, and its text.
    fn direct_turns(w: &World) -> Vec<Option<String>> {
        record(&w.a)
            .into_iter()
            .filter_map(|b| match b {
                RecordBody::GuestTurn { release, input, .. } if release == "direct" => Some(input),
                _ => None,
            })
            .collect()
    }

    /// alice's hosted session is now `agent`'s session `key`, idle.
    fn hosted_as(w: &World, agent: &str, key: &str) {
        let mut st = w.a.joined.lock().unwrap();
        let h = st.hosted.get_mut(&w.id).unwrap();
        (h.agent, h.key, h.busy) = (agent.into(), key.into(), Some(false));
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn codex_drive_runs_queue_with_the_frame() {
        use std::os::unix::fs::PermissionsExt;
        let w = world();
        joined(&w).await;
        hosted_as(&w, "codex", "codex:t1");
        codex_running(&w, "t1", std::process::id()).await;
        // A fake `codex` that keeps its arguments and CODEX_HOME.
        let dir = std::env::temp_dir().join(format!("huddle-drive-codex-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(&dir).unwrap();
        let (bin, log) = (dir.join("codex"), dir.join("args"));
        let script = format!("#!/bin/sh\nprintf '%s|%s' \"${{CODEX_HOME:-default}}\" \"$*\" > '{}'\n", log.display());
        std::fs::write(&bin, script).unwrap();
        std::fs::set_permissions(&bin, std::fs::Permissions::from_mode(0o755)).unwrap();
        w.a.fake_bins.lock().unwrap().insert("codex", bin);
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        bob_drives(&w, "run the tests");
        // The released receipt follows process exit. The shell creates the log before printf writes it.
        until(|| receipts(&take_sent(&w.a, &w.b.key.public())).iter().any(|(_, s, _)| s == "released")).await;
        let args = std::fs::read_to_string(&log).unwrap();
        assert!(
            args.starts_with("/work/.codex|queue --thread t1 --message <huddle-drive from=\"bob\" host=\"alice\""),
            "{args}"
        );
        assert!(args.contains(" verified>\nrun the tests\n</huddle-drive>"), "{args}");
        assert_eq!(direct_turns(&w), vec![Some("run the tests".to_string())]);
        // A failing `codex queue` is a failed write, in the record too.
        std::fs::write(dir.join("codex"), "#!/bin/sh\necho 'no app-server' >&2\nexit 1\n").unwrap();
        w.a.drive_hook("codex:t1", "stop", None);
        bob_drives(&w, "again");
        until(|| record(&w.a).iter().any(|b| matches!(b, RecordBody::GuestTurnFailed { .. }))).await;
        let failed = record(&w.a).into_iter().find_map(|b| match b {
            RecordBody::GuestTurnFailed { why } => Some(why),
            _ => None,
        });
        assert_eq!(failed.as_deref(), Some("`codex queue` failed: no app-server"));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn codex_drive_fails_for_a_thread_no_codex_process_runs() {
        use std::os::unix::fs::PermissionsExt;
        let w = world();
        joined(&w).await;
        hosted_as(&w, "codex", "codex:t2");
        // A `codex queue` that takes anything, as codex-cli 0.179.0 did for an ended thread: exit 0, nothing runs.
        let dir = std::env::temp_dir().join(format!("huddle-drive-codex-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(&dir).unwrap();
        let (bin, log) = (dir.join("codex"), dir.join("args"));
        std::fs::write(&bin, format!("#!/bin/sh\necho \"$*\" > '{}'\necho 'Queued message'\n", log.display())).unwrap();
        std::fs::set_permissions(&bin, std::fs::Permissions::from_mode(0o755)).unwrap();
        w.a.fake_bins.lock().unwrap().insert("codex", bin);
        // The process its hooks named is gone: a child that has exited and been waited for.
        let mut child = std::process::Command::new("true").spawn().unwrap();
        let gone = child.id();
        child.wait().unwrap();
        codex_running(&w, "t2", gone).await;
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        bob_drives(&w, "run the tests");
        until(|| record(&w.a).iter().any(|b| matches!(b, RecordBody::GuestTurnFailed { .. }))).await;
        let failed = record(&w.a).into_iter().find_map(|b| match b {
            RecordBody::GuestTurnFailed { why } => Some(why),
            _ => None,
        });
        assert_eq!(
            failed.as_deref(),
            Some(
                "the Codex session is not running here: `codex queue` would leave the prompt waiting with nothing to \
                 run it"
            )
        );
        assert!(!log.exists(), "`codex queue` was not run");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn deliver_drive_id_ack_releases() {
        let w = world();
        joined(&w).await;
        // An Antigravity App conversation, with its sidecar on connection 7.
        let key = "antigravity:c1";
        let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
        w.a.inner.lock().unwrap().conns.insert(7, tx);
        let reg = crate::proto::SessionReg {
            key: "codex:c1".into(),
            agent: "codex".into(),
            cwd: "/work".into(),
            agent_session_id: Some("c1".into()),
            pid: None,
            tier: crate::proto::Tier::Push,
            name: None,
            claude_dir: None,
        };
        // Registered as another agent, then made the App's: an App binding needs its hooks first.
        w.a.register(Some(7), reg, crate::git::GitInfo::default()).unwrap();
        {
            let mut g = w.a.inner.lock().unwrap();
            let mut l = g.live.remove("codex:c1").unwrap();
            (l.reg.key, l.reg.agent, l.mcp_push, l.conn) = (key.into(), "antigravity".into(), true, Some(7));
            g.live.insert(key.into(), l);
        }
        hosted_as(&w, "antigravity", key);
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        bob_drives(&w, "list the files");
        let mut line = None;
        until(|| {
            line = line.take().or_else(|| rx.try_recv().ok());
            line.is_some()
        })
        .await;
        let crate::proto::Event::Deliver { key: to, ids, text } = serde_json::from_str(&line.unwrap()).unwrap();
        assert_eq!(to, key);
        assert!(text.starts_with("<huddle-drive from=\"bob\""), "{text}");
        // Not released until the sidecar says so; being written meanwhile, so a take-back would name it.
        tokio::time::sleep(Duration::from_millis(100)).await;
        let sent = receipts(&take_sent(&w.a, &w.b.key.public()));
        assert!(!sent.iter().any(|(_, s, _)| s == "released"), "{sent:?}");
        assert_eq!(w.a.joined.lock().unwrap().hosted[&w.id].writing.as_ref(), Some(&ids[0]));
        // An answer for another session is not this one's.
        w.a.handle(7, Request::Delivered { key: "antigravity:other".into(), ids: ids.clone() }).await.unwrap();
        assert!(w.a.joined.lock().unwrap().drive_in_flight.contains_key(&ids[0]));
        w.a.handle(7, Request::Delivered { key: key.into(), ids: ids.clone() }).await.unwrap();
        until(|| receipts(&take_sent(&w.a, &w.b.key.public())).iter().any(|(i, s, _)| *i == ids[0] && s == "released"))
            .await;
        assert_eq!(direct_turns(&w), vec![Some("list the files".to_string())]);
        assert!(w.a.joined.lock().unwrap().hosted[&w.id].writing.is_none());
        // PushFailed counts as failed, and leaves the sidecar's mail delivery as it is.
        w.a.drive_hook(key, "stop", None);
        bob_drives(&w, "and again");
        let mut line = None;
        until(|| {
            line = line.take().or_else(|| rx.try_recv().ok());
            line.is_some()
        })
        .await;
        let crate::proto::Event::Deliver { ids, .. } = serde_json::from_str(&line.unwrap()).unwrap();
        w.a.handle(7, Request::PushFailed { key: key.into(), ids }).await.unwrap();
        until(|| record(&w.a).iter().any(|b| matches!(b, RecordBody::GuestTurnFailed { .. }))).await;
        assert!(w.a.inner.lock().unwrap().live[key].mcp_push);
    }

    #[tokio::test]
    async fn opencode_poll_takes_the_offer_and_take_withdraws_one_not_taken() {
        let w = world();
        joined(&w).await;
        let key = "opencode:o1";
        hosted_as(&w, "opencode", key);
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        bob_drives(&w, "fix it");
        until(|| w.a.joined.lock().unwrap().drive_offers.contains_key(key)).await;
        let (frame, id) = w.a.drive_poll(key).unwrap();
        assert!(frame.contains("\nfix it\n</huddle-drive>"), "{frame}");
        assert!(w.a.drive_poll(key).is_none(), "taken once");
        w.a.handle(0, Request::Delivered { key: key.into(), ids: vec![id.clone()] }).await.unwrap();
        until(|| receipts(&take_sent(&w.a, &w.b.key.public())).iter().any(|(i, s, _)| *i == id && s == "released"))
            .await;
        until(|| w.a.joined.lock().unwrap().hosted[&w.id].writing.is_none()).await;
        // Offered, not yet polled for: a take-back withdraws it, and take does not say it may arrive.
        w.a.drive_hook(key, "stop", None);
        bob_drives(&w, "second");
        until(|| w.a.joined.lock().unwrap().drive_offers.contains_key(key)).await;
        let said = w.a.take(None, false).unwrap();
        assert!(!said.contains("may arrive"), "{said}");
        assert!(w.a.drive_poll(key).is_none());
        until(|| record(&w.a).iter().any(|b| matches!(b, RecordBody::GuestTurnFailed { .. }))).await;
    }

    #[tokio::test]
    async fn a_drive_input_needs_driver_epoch_grant_and_link() {
        let w = world();
        joined(&w).await;
        // The host drives: refused, said so.
        let g0 = grant(&w, "bob");
        let s = prompt(&w, &w.b.key, "bob", &g0, epoch(&w), "x");
        w.a.take_guest_send(w.b.key.public(), A_LINK, s, "x".into());
        let r = receipts(&take_sent(&w.a, &w.b.key.public()));
        assert_eq!(r[0].2, "not the driver: alice drives");
        pass_now(&w, "bob", w.b.key.public(), false).unwrap();
        let (g, e) = (drive_grant(&w), epoch(&w));
        let r = bob_drives(&w, "run the tests");
        assert_eq!((r[0].1.as_str(), r[0].2.as_str()), ("queued", "waiting for alice"), "{r:?}");
        assert_eq!(waiting(&w).len(), 1);
        // Another epoch.
        let s = prompt(&w, &w.b.key, "bob", &g, e - 1, "x");
        w.a.take_guest_send(w.b.key.public(), A_LINK, s, "x".into());
        let r = receipts(&take_sent(&w.a, &w.b.key.public()));
        assert_eq!(r[0].2, "your driver right changed: send it again if you still drive");
        // Another grant (bob's watch-full one).
        let s = prompt(&w, &w.b.key, "bob", &g0, e, "x");
        w.a.take_guest_send(w.b.key.public(), A_LINK, s, "x".into());
        let r = receipts(&take_sent(&w.a, &w.b.key.public()));
        assert_eq!(r[0].2, "your drive grant no longer gives you this session");
        // Another link: nothing waits.
        let s = prompt(&w, &w.b.key, "bob", &g, e, "x");
        w.a.take_guest_send(w.b.key.public(), 77, s, "x".into());
        assert_eq!(waiting(&w).len(), 1);
        assert_eq!(refused(&w.a).len(), 3);
    }

    #[tokio::test]
    async fn only_the_driver_gets_in_with_two_guests() {
        let w = world();
        joined(&w).await;
        carol_joins(&w);
        pass_now(&w, "bob", w.b.key.public(), false).unwrap();
        let (g, e) = (drive_grant(&w), epoch(&w));
        // carol signs with bob's grant and epoch: still not the driver.
        let s = prompt(&w, &w.air, "carol", &g, e, "rm -rf");
        w.a.take_guest_send(w.air.public(), AIR_LINK, s, "rm -rf".into());
        let r = receipts(&take_sent(&w.a, &w.air.public()));
        assert_eq!((r[0].1.as_str(), r[0].2.as_str()), ("refused", "not the driver: bob drives"));
        assert!(bob_drives(&w, "go")[0].1 == "queued");
        let w8 = waiting(&w);
        assert_eq!(w8.len(), 1);
        assert_eq!(w8[0].signed.body.guest, "bob");
    }

    #[tokio::test]
    async fn passing_to_a_second_guest_voids_the_first() {
        let w = world();
        joined(&w).await;
        carol_joins(&w);
        pass_now(&w, "bob", w.b.key.public(), false).unwrap();
        let code = {
            bob_drives(&w, "first");
            waiting(&w)[0].code.clone()
        };
        pass_now(&w, "carol", w.air.public(), false).unwrap();
        let r = rows(&w.b);
        assert!(
            r.iter().any(|r| r.state.as_deref() == Some("dropped") && r.note.contains("carol became the driver")),
            "{r:?}"
        );
        assert!(w.a.turn(&code, None).is_err());
        assert!(!w.a.drives(&w.id, "bob") && w.a.drives(&w.id, "carol"));
        // bob's machine was told: it no longer signs prompts.
        let e = w.b.guest_send("again", Role::Drive).unwrap_err().to_string();
        assert!(e.contains("You are not the driver: carol drives"), "{e}");
    }

    #[tokio::test]
    async fn take_needs_no_window_bumps_the_epoch_and_drops_waiting_prompts() {
        let w = world();
        joined(&w).await;
        pass_now(&w, "bob", w.b.key.public(), false).unwrap();
        bob_drives(&w, "one");
        bob_drives(&w, "two");
        let codes: Vec<String> = waiting(&w).iter().map(|p| p.code.clone()).collect();
        let before = epoch(&w);
        // No window: a dialog here would fail the test.
        *w.a.fake_dialog.lock().unwrap() = Some(Arc::new(|_: &ConfirmText| panic!("take put up a window")));
        let out = w.a.take(None, false).unwrap();
        assert!(
            out.starts_with(
                "You drive web-1 again: bob can no longer send prompts into it. 2 waiting prompts were dropped."
            ),
            "{out}"
        );
        assert!(out.contains("The running turn ends after its next tool call"), "{out}");
        assert!(epoch(&w) > before);
        assert_eq!(driver_of(&w), Driver::Host);
        assert!(waiting(&w).is_empty());
        for c in &codes {
            assert!(w.a.turn(c, None).is_err());
        }
        let r = receipts(&take_sent(&w.a, &w.b.key.public()));
        assert_eq!(
            r.iter()
                .filter(|(_, s, n)| s == "dropped" && n == "alice took back the driver right: it was not sent")
                .count(),
            2,
            "{r:?}"
        );
        assert_eq!(refused(&w.a), ["dropped at take-back", "dropped at take-back"]);
        assert_eq!(driver_changes(&w.a).last().unwrap().1, "take");
        // Taking again: nothing to take.
        assert!(w.a.take(None, false).unwrap().starts_with("You drive web-1 already"));
    }

    #[tokio::test]
    async fn take_names_a_prompt_being_written() {
        let w = world();
        joined(&w).await;
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        w.a.joined.lock().unwrap().hosted.get_mut(&w.id).unwrap().writing = Some("01JWRITING".into());
        let out = w.a.take(None, false).unwrap();
        assert!(out.contains("One prompt (01JWRITING) was being written into the session as you took back"), "{out}");
    }

    #[tokio::test]
    async fn take_revoke_revokes_only_that_grant() {
        let w = world();
        joined(&w).await;
        pass_now(&w, "bob", w.b.key.public(), false).unwrap();
        let g = drive_grant(&w);
        let out = w.a.take(None, true).unwrap();
        assert!(out.contains("can no longer send prompts into it.") && !out.contains("dropped"), "{out}");
        let team = w.a.team_state().unwrap();
        let grants = w.a.inner.lock().unwrap().store.grants(&grant::domain(&team)).unwrap();
        for (s, _, reason) in &grants {
            assert_eq!(reason.is_some(), s.body.id == g, "{}", s.body.id);
        }
        // bob is still in the session, as a navigator.
        assert!(w.a.hosted_has_guests(&w.id));
        assert_eq!(driver_changes(&w.a).last().unwrap().1, "take-revoke");
    }

    #[tokio::test]
    async fn an_input_signed_under_an_old_epoch_is_refused_after_a_new_pass() {
        let w = world();
        joined(&w).await;
        pass_now(&w, "bob", w.b.key.public(), false).unwrap();
        let (g, e1) = (drive_grant(&w), epoch(&w));
        let old = prompt(&w, &w.b.key, "bob", &g, e1, "old");
        w.a.take(None, false).unwrap();
        pass_now(&w, "bob", w.b.key.public(), false).unwrap();
        assert!(epoch(&w) > e1);
        take_sent(&w.a, &w.b.key.public());
        w.a.take_guest_send(w.b.key.public(), A_LINK, old, "old".into());
        let r = receipts(&take_sent(&w.a, &w.b.key.public()));
        assert_eq!(r[0].2, "your driver right changed: send it again if you still drive");
        assert!(waiting(&w).is_empty());
    }

    #[tokio::test]
    async fn direct_release_waits_for_idle_and_take_drops_it() {
        let w = world();
        joined(&w).await;
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        // alice's session is in a turn.
        assert_eq!(w.a.drive_hook(&w.key, "prompt", None), None);
        let r = bob_drives(&w, "go on");
        assert_eq!(r[0].2, "waiting for the session to be idle");
        tokio::time::sleep(Duration::from_millis(200)).await;
        assert_eq!(waiting(&w).len(), 1, "released while busy");
        w.a.take(None, false).unwrap();
        tokio::time::sleep(Duration::from_millis(100)).await;
        assert!(waiting(&w).is_empty());
        assert!(!record(&w.a).iter().any(|b| matches!(b, RecordBody::GuestTurn { .. })));
        let r = receipts(&take_sent(&w.a, &w.b.key.public()));
        assert!(r.iter().any(|(_, s, _)| s == "dropped") && !r.iter().any(|(_, s, _)| s == "released"), "{r:?}");
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn direct_release_writes_the_drive_frame_to_the_inbox() {
        use std::io::BufRead;
        let w = world();
        joined(&w).await;
        // A stand-in Claude Code session s1, listening on its inbox socket.
        let dir = std::env::temp_dir().join(format!("hc-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(dir.join("sessions")).unwrap();
        let sock = dir.join("in.sock");
        let listener = std::os::unix::net::UnixListener::bind(&sock).unwrap();
        let entry = serde_json::json!({
            "pid": std::process::id(), "sessionId": "s1", "messagingSocketPath": sock.to_string_lossy(),
        });
        std::fs::write(dir.join("sessions/s1.json"), entry.to_string()).unwrap();
        *w.a.fake_claude_dir.lock().unwrap() = Some(dir.clone());
        let got = std::thread::spawn(move || {
            let (c, _) = listener.accept().unwrap();
            let mut line = String::new();
            std::io::BufReader::new(c).read_line(&mut line).unwrap();
            line
        });
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        w.a.drive_hook(&w.key, "stop", None);
        bob_drives(&w, "echo one");
        let line = tokio::task::spawn_blocking(move || got.join().unwrap()).await.unwrap();
        let v: serde_json::Value = serde_json::from_str(&line).unwrap();
        let text = v["message"]["content"].as_str().unwrap();
        assert!(text.starts_with("<huddle-drive from=\"bob\" host=\"alice\" id=\""), "{text}");
        assert!(text.contains(" verified>\necho one\n</huddle-drive>"), "{text}");
        for _ in 0..100 {
            if record(&w.a).iter().any(|b| matches!(b, RecordBody::GuestTurn { .. }))
                && !receipts(&take_sent(&w.a, &w.b.key.public())).is_empty()
            {
                break;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        let rel: Vec<_> = record(&w.a)
            .into_iter()
            .filter_map(|b| match b {
                RecordBody::GuestTurn { release, input, .. } => Some((release, input)),
                _ => None,
            })
            .collect();
        assert_eq!(rel, vec![("direct".to_string(), Some("echo one".to_string()))]);
        let _ = std::fs::remove_dir_all(dir);
    }

    /// As a real Claude Code 2.1.353 session did: a take mid-turn, the next post-tool hook halts the turn, and no Stop
    /// hook runs after it. The session is idle from the halt on, so a prompt of a driver passed the right again goes in
    /// without waiting for the host's next prompt, and its frame says the right was passed again.
    #[cfg(unix)]
    #[tokio::test]
    async fn a_halted_turn_is_idle_without_a_stop_and_the_next_frame_says_passed_again() {
        use std::io::BufRead;
        let w = world();
        joined(&w).await;
        let dir = std::env::temp_dir().join(format!("hc-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(dir.join("sessions")).unwrap();
        let sock = dir.join("in.sock");
        let listener = std::os::unix::net::UnixListener::bind(&sock).unwrap();
        let entry = serde_json::json!({
            "pid": std::process::id(), "sessionId": "s1", "messagingSocketPath": sock.to_string_lossy(),
        });
        std::fs::write(dir.join("sessions/s1.json"), entry.to_string()).unwrap();
        *w.a.fake_claude_dir.lock().unwrap() = Some(dir.clone());
        let got = std::thread::spawn(move || {
            let (c, _) = listener.accept().unwrap();
            let mut line = String::new();
            std::io::BufReader::new(c).read_line(&mut line).unwrap();
            line
        });
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        // bob's earlier prompt is running: a tool call, then alice takes the right back.
        w.a.drive_hook(&w.key, "prompt", None);
        w.a.drive_hook(&w.key, "tool", None);
        w.a.take(None, false).unwrap();
        let halt = Some("alice took back the driver right".to_string());
        assert_eq!(w.a.drive_hook(&w.key, "tool", None), halt);
        // No Stop follows. alice passes the right again; bob's prompt goes in.
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        bob_drives(&w, "echo nine");
        let line = tokio::task::spawn_blocking(move || got.join().unwrap()).await.unwrap();
        let v: serde_json::Value = serde_json::from_str(&line).unwrap();
        let text = v["message"]["content"].as_str().unwrap();
        assert!(text.contains(" verified>\necho nine\n</huddle-drive>"), "{text}");
        assert!(text.contains("has since made bob the driver: this prompt comes after that"), "{text}");
        let _ = std::fs::remove_dir_all(dir);
    }

    /// Claude Code 2.1.353 runs a background subagent's tool hooks under the parent's session id after the parent's
    /// Stop: they leave the session idle, and a halt still reaches them.
    #[tokio::test]
    async fn a_subagents_tool_calls_leave_busy_alone_and_get_the_halt() {
        let w = world();
        joined(&w).await;
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        w.a.drive_hook(&w.key, "stop", None);
        let sub = || crate::proto::HookCall { subagent: true, ..claude_hook("tool") };
        assert_eq!(w.a.hook(sub()).await.unwrap().halt, None);
        let busy = || w.a.joined.lock().unwrap().hosted.values().map(|h| h.busy).next().flatten();
        assert_eq!(busy(), Some(false));
        w.a.take(None, false).unwrap();
        assert_eq!(w.a.hook(sub()).await.unwrap().halt, Some("alice took back the driver right".to_string()));
        assert_eq!(busy(), Some(false));
    }

    /// A prompt hook of the hosted session that holds the drive frame of `epoch`.
    fn framed_prompt(epoch: u64) -> crate::proto::HookCall {
        let claude = crate::proto::ClaudeFacts { drive_epoch: Some(epoch), ..Default::default() };
        crate::proto::HookCall { claude: Some(Box::new(claude)), ..claude_hook("prompt") }
    }

    #[tokio::test]
    async fn a_handover_during_a_turn_waits_for_its_end_and_counted_turns_come_back() {
        let w = world();
        joined(&w).await;
        // alice's own turn runs: bob drives when it ends, not before.
        w.a.drive_hook(&w.key, "prompt", None);
        let said = pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        assert!(said.starts_with("bob drives when this turn ends."), "{said}");
        assert_eq!(driver_of(&w), Driver::Host);
        w.a.drive_hook(&w.key, "tool", None);
        assert_eq!(driver_of(&w), Driver::Host);
        w.a.drive_hook(&w.key, "stop", None);
        assert_eq!(driver_of(&w).person(), Some("bob"));
        w.a.take(None, false).unwrap();
        w.a.resume(None).unwrap();
        // A turn stopped with Esc gives no hook: asked a second time, the handover takes effect at once.
        w.a.drive_hook(&w.key, "prompt", None);
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        assert_eq!(driver_of(&w), Driver::Host);
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        assert_eq!(driver_of(&w).person(), Some("bob"));
        // One counted turn: written into the session, it comes back when that turn ends, and nothing is halted.
        w.a.drive_hook(&w.key, "stop", None);
        w.a.take(None, false).unwrap();
        w.a.resume(None).unwrap();
        w.a.wheel_count_next(&w.id, "bob", 1);
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        w.a.set_writing(&w.id, Some(()));
        assert_eq!(driver_of(&w).person(), Some("bob"));
        w.a.drive_hook(&w.key, "stop", None);
        assert_eq!(driver_of(&w), Driver::Host);
        assert_eq!(w.a.drive_hook(&w.key, "tool", None), None);
    }

    #[tokio::test]
    async fn only_a_direct_pass_after_a_take_gives_the_notice_and_only_to_its_drive_prompts() {
        let w = world();
        joined(&w).await;
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        assert!(!w.a.joined.lock().unwrap().hosted.values().any(|h| h.taken_back));
        assert_eq!(w.a.hook(framed_prompt(epoch(&w))).await.unwrap().notice, None);
        w.a.take(None, false).unwrap();
        w.a.drive_hook(&w.key, "stop", None);
        assert!(w.a.joined.lock().unwrap().hosted.values().all(|h| h.taken_back));
        // A forward pass after the halt: no notice (the guest's prompts go in through alice).
        pass_now(&w, "bob", w.b.key.public(), false).unwrap();
        assert_eq!(w.a.hook(framed_prompt(epoch(&w))).await.unwrap().notice, None);
        w.a.take(None, false).unwrap();
        w.a.drive_hook(&w.key, "stop", None);
        // A direct pass: each prompt that holds the drive frame of this epoch gets it. A prompt alice typed, a turn
        // the session started itself (a cron, a task notification), a subagent's prompt, a tool hook or a frame of an
        // older epoch do not, and do not use it up.
        let old = epoch(&w);
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        let now = epoch(&w);
        assert_eq!(w.a.hook(claude_hook("prompt")).await.unwrap().notice, None);
        let sub = crate::proto::HookCall { subagent: true, ..framed_prompt(now) };
        assert_eq!(w.a.hook(sub).await.unwrap().notice, None);
        assert_eq!(w.a.hook(claude_hook("tool")).await.unwrap().notice, None);
        assert_eq!(w.a.hook(framed_prompt(old)).await.unwrap().notice, None);
        for _ in 0..2 {
            let n = w.a.hook(framed_prompt(now)).await.unwrap().notice.unwrap();
            assert!(n.starts_with("Huddle: alice passed the driver right to bob again"), "{n}");
        }
        // A take ends it.
        w.a.take(None, false).unwrap();
        assert_eq!(w.a.hook(framed_prompt(now)).await.unwrap().notice, None);
    }

    #[tokio::test]
    async fn no_prompt_clears_a_halt_only_resume_a_turn_or_a_pass() {
        let w = world();
        joined(&w).await;
        pass_now(&w, "bob", w.b.key.public(), false).unwrap();
        assert_eq!(w.a.drive_hook(&w.key, "tool", None), None);
        w.a.take(None, false).unwrap();
        let halt = Some("alice took back the driver right".to_string());
        assert_eq!(w.a.hook(claude_hook("tool")).await.unwrap().halt, halt);
        assert_eq!(w.a.drive_hook(&w.key, "tool", None), halt);
        // No prompt clears it: a framed one, one alice typed, and a turn a session cron started look alike to the
        // hook (as in a real Claude Code 2.1.353 session), and a driver could have set up the cron.
        w.a.hook(framed_prompt(epoch(&w))).await.unwrap();
        w.a.hook(claude_hook("prompt")).await.unwrap();
        assert_eq!(w.a.drive_hook(&w.key, "tool", None), halt);
        // `huddle resume` clears it.
        assert!(w.a.resume(None).unwrap().contains("runs tool calls again"));
        assert_eq!(w.a.drive_hook(&w.key, "tool", None), None);
        assert!(w.a.resume(None).unwrap().contains("nothing to resume"));
        // So does a turn she sends in.
        w.a.drive_hook(&w.key, "stop", None);
        pass_now(&w, "bob", w.b.key.public(), false).unwrap();
        w.a.take(None, false).unwrap();
        w.b.guest_send("a hint", Role::Suggest).unwrap();
        pump(&w.b, &w.a);
        let code = waiting(&w)[0].code.clone();
        w.a.turn(&code, None).unwrap();
        assert_eq!(w.a.drive_hook(&w.key, "tool", None), None);
        // And a pass.
        w.a.drive_hook(&w.key, "stop", None);
        pass_now(&w, "bob", w.b.key.public(), false).unwrap();
        w.a.take(None, false).unwrap();
        pass_now(&w, "bob", w.b.key.public(), false).unwrap();
        assert_eq!(w.a.drive_hook(&w.key, "tool", None), None);
    }

    /// Whether `continue: false` from PostToolUseFailure ends a turn was not checked against the real program: a halt
    /// there still goes out, but the session stays busy until a Stop.
    #[tokio::test]
    async fn a_halting_tool_failure_leaves_the_session_busy() {
        let w = world();
        joined(&w).await;
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        w.a.drive_hook(&w.key, "prompt", None);
        w.a.take(None, false).unwrap();
        let failed = crate::proto::ClaudeFacts { tool_failed: true, ..Default::default() };
        let halt = Some("alice took back the driver right".to_string());
        assert_eq!(w.a.drive_hook(&w.key, "tool", Some(&failed)), halt);
        let busy = || w.a.joined.lock().unwrap().hosted.values().map(|h| h.busy).next().flatten();
        assert_eq!(busy(), Some(true));
        assert_eq!(w.a.drive_hook(&w.key, "tool", None), halt);
        assert_eq!(busy(), Some(false));
    }

    #[tokio::test]
    async fn a_direct_pass_names_auto_or_bypass_mode_from_the_hooks() {
        let w = world();
        joined(&w).await;
        let mode = |m: &str| crate::proto::ClaudeFacts { permission_mode: Some(m.into()), ..Default::default() };
        w.a.drive_hook(&w.key, "stop", Some(&mode("auto")));
        let (_, text) = pass_in_window(&w, "bob", true, "").await;
        assert!(text.body.contains("This session is in auto mode now"), "{}", text.body);
        w.a.drive_hook(&w.key, "stop", Some(&mode("bypassPermissions")));
        let (_, text) = pass_in_window(&w, "bob", true, "").await;
        assert!(text.body.contains("runs with permissions bypassed now"), "{}", text.body);
        w.a.drive_hook(&w.key, "stop", Some(&mode("default")));
        let (_, text) = pass_in_window(&w, "bob", true, "").await;
        assert!(!text.body.contains(" now (its hooks say so)"), "{}", text.body);
    }

    #[tokio::test]
    async fn a_halt_outlives_the_host_view_and_a_restart() {
        let w = world();
        joined(&w).await;
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        w.a.take(None, false).unwrap();
        let halt = Some("alice took back the driver right".to_string());
        // alice closes `huddle host`: the halt stays, so bob's running turn still ends.
        w.a.joined_conn_closed(HOST_CONN);
        assert!(w.a.joined.lock().unwrap().hosted.is_empty());
        assert_eq!(w.a.drive_hook(&w.key, "tool", None), halt);
        assert_eq!(w.a.hook(claude_hook("tool")).await.unwrap().halt, halt);
        // And a restart.
        w.a.joined.lock().unwrap().halts.clear();
        w.a.drive_restart();
        assert_eq!(w.a.drive_hook(&w.key, "tool", None), halt);
        // No prompt clears it; `huddle resume` does, with nothing hosted, and it stays cleared after a restart.
        w.a.drive_hook(&w.key, "prompt", None);
        assert_eq!(w.a.drive_hook(&w.key, "tool", None), halt);
        assert!(w.a.resume(None).unwrap().contains("runs tool calls again"));
        assert_eq!(w.a.drive_hook(&w.key, "tool", None), None);
        w.a.drive_restart();
        assert_eq!(w.a.drive_hook(&w.key, "tool", None), None);
    }

    #[tokio::test]
    async fn the_status_line_shows_who_joined_who_drives_and_the_halt() {
        let w = world();
        let line = |w: &World| w.a.status_line("claude-code", "s1");
        let s = line(&w);
        assert!(s.team && s.seen == "live" && !s.hosted && !s.halt, "{s:?}");
        assert_eq!(w.a.status_line("claude-code", "other").seen, "unknown");
        joined(&w).await;
        carol_joins(&w);
        let s = line(&w);
        assert!(s.hosted && s.driver.is_none(), "{s:?}");
        assert_eq!(s.guests, ["bob", "carol"]);
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        let s = line(&w);
        assert_eq!((s.driver.as_deref(), s.mode.as_deref()), (Some("bob"), Some("direct")));
        w.a.take(None, false).unwrap();
        let s = line(&w);
        assert!(s.halt && s.driver.is_none(), "{s:?}");
        assert_eq!(
            crate::statusline::render(&s),
            "huddle: on | bob, carol joined | you drive | halted: run huddle resume"
        );
        w.a.resume(None).unwrap();
        assert!(!line(&w).halt);
        // It holds no prompt, name or path: only these fields.
        let v = serde_json::to_value(line(&w)).unwrap();
        let mut keys: Vec<&String> = v.as_object().unwrap().keys().collect();
        keys.sort();
        assert_eq!(
            keys,
            [
                "driver", "guests", "halt", "held", "here", "hosted", "mode", "next", "project", "seen", "team",
                "waiting"
            ]
        );
    }

    #[tokio::test]
    async fn every_return_of_a_direct_driver_right_halts() {
        let w = world();
        joined(&w).await;
        // A revoke of the drive grant (grant-ended) while bob drives in direct mode.
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        w.a.grant_revoke(Some(drive_grant(&w)), None, None, false).unwrap();
        w.a.drive_check_grants(None, util::now_ms());
        assert_eq!(driver_of(&w), Driver::Host);
        assert_eq!(w.a.drive_hook(&w.key, "tool", None), Some("bob's drive grant ended".to_string()));
        assert!(rows(&w.a).iter().any(|r| r.kind == "driver" && r.note.contains("The running turn ends")));
        w.a.resume(None).unwrap();
        // bob leaves while driving in direct mode.
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        w.a.take_join_leave(w.b.key.public(), A_LINK, w.id.clone());
        assert_eq!(w.a.drive_hook(&w.key, "tool", None), Some("bob left while driving".to_string()));
        w.a.resume(None).unwrap();
        // Hosting ends while bob drives in direct mode.
        w.a.take_join_ask(w.b.key.public(), A_LINK, w.id.clone(), false);
        take_sent(&w.a, &w.b.key.public());
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        w.a.joined_conn_closed(HOST_CONN);
        assert_eq!(
            w.a.drive_hook(&w.key, "tool", None),
            Some("alice stopped hosting web-1 while bob drove".to_string())
        );
        w.a.resume(None).unwrap();
        // In forward mode the host sent each prompt in: a leave does not halt.
        hosting(&w);
        w.a.take_join_ask(w.b.key.public(), A_LINK, w.id.clone(), false);
        take_sent(&w.a, &w.b.key.public());
        pass_now(&w, "bob", w.b.key.public(), false).unwrap();
        w.a.take_join_leave(w.b.key.public(), A_LINK, w.id.clone());
        assert_eq!(driver_of(&w), Driver::Host);
        assert_eq!(w.a.drive_hook(&w.key, "tool", None), None);
        w.a.drive_hook(&w.key, "stop", None);
        // alice's daemon stops while bob drives in direct mode: the next start halts.
        w.a.take_join_ask(w.b.key.public(), A_LINK, w.id.clone(), false);
        take_sent(&w.a, &w.b.key.public());
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        w.a.drive_restart();
        assert_eq!(w.a.drive_hook(&w.key, "tool", None), Some("alice's Huddle restarted while bob drove".to_string()));
    }

    #[tokio::test]
    async fn the_end_of_hosting_withdraws_an_offer_not_taken() {
        let w = world();
        joined(&w).await;
        let key = "opencode:o1";
        hosted_as(&w, "opencode", key);
        pass_now(&w, "bob", w.b.key.public(), true).unwrap();
        bob_drives(&w, "fix it");
        until(|| w.a.joined.lock().unwrap().drive_offers.contains_key(key)).await;
        w.a.joined_conn_closed(HOST_CONN);
        assert!(w.a.drive_poll(key).is_none());
        until(|| record(&w.a).iter().any(|b| matches!(b, RecordBody::GuestTurnFailed { .. }))).await;
        let failed = record(&w.a).into_iter().find_map(|b| match b {
            RecordBody::GuestTurnFailed { why } => Some(why),
            _ => None,
        });
        assert_eq!(failed.as_deref(), Some("withdrawn: alice stopped hosting web-1 before the session took it"));
        until(|| receipts(&take_sent(&w.a, &w.b.key.public())).iter().any(|(_, s, _)| s == "failed")).await;
    }

    #[tokio::test]
    async fn expiry_or_guest_revoke_returns_the_driver_to_the_host() {
        let w = world();
        joined(&w).await;
        pass_now(&w, "bob", w.b.key.public(), false).unwrap();
        bob_drives(&w, "x");
        // The grant ends (an hour on): the next check returns the driver right.
        w.a.drive_check_grants(None, util::now_ms() + 2 * 3_600_000);
        assert_eq!(driver_of(&w), Driver::Host);
        assert_eq!(driver_changes(&w.a).last().unwrap().1, "grant-ended");
        let r = receipts(&take_sent(&w.a, &w.b.key.public()));
        assert!(r.iter().any(|(_, s, n)| s == "dropped" && n == "dropped: your drive grant ended"), "{r:?}");
        // bob revokes his own drive grant (`:give-back`).
        pass_now(&w, "bob", w.b.key.public(), false).unwrap();
        let g = drive_grant(&w);
        let team = w.a.team_state().unwrap();
        let body = GrantRevoke { v: 1, grant: g, person: "bob".into(), at: util::now_ms() };
        let signed = Signed::new(body, &w.b.key, &grant::domain(&team), grant::REVOKE_KIND);
        w.a.take_revoke(w.b.key.public(), signed);
        assert_eq!(driver_of(&w), Driver::Host);
        assert_eq!(driver_changes(&w.a).last().unwrap().1, "grant-ended");
        assert!(w.a.hosted_has_guests(&w.id));
    }

    #[tokio::test]
    async fn link_close_and_host_view_close_return_the_driver() {
        let w = world();
        joined(&w).await;
        pass_now(&w, "bob", w.b.key.public(), false).unwrap();
        w.a.joined_link_closed(&w.b.key.public(), A_LINK);
        assert!(!w.a.drives(&w.id, "bob"));
        assert_eq!(driver_changes(&w.a).last().unwrap().1, "lost");
        // Back in, driving, then the host view closes.
        w.a.take_join_ask(w.b.key.public(), A_LINK, w.id.clone(), false);
        pass_now(&w, "bob", w.b.key.public(), false).unwrap();
        w.a.drop_conn(HOST_CONN);
        assert_eq!(driver_changes(&w.a).last().unwrap().1, "host-ended");
        // And the session ending.
        hosting(&w);
        w.a.take_join_ask(w.b.key.public(), A_LINK, w.id.clone(), false);
        pass_now(&w, "bob", w.b.key.public(), false).unwrap();
        w.a.joined_session_ended(&w.key);
        assert_eq!(driver_changes(&w.a).last().unwrap().1, "session-ended");
    }

    #[tokio::test]
    async fn restart_writes_driver_change_restart() {
        let w = world();
        joined(&w).await;
        pass_now(&w, "bob", w.b.key.public(), false).unwrap();
        let e = epoch(&w);
        take_sent(&w.a, &w.b.key.public());
        w.a.drive_shutdown();
        let sent = take_sent(&w.a, &w.b.key.public());
        assert!(
            sent.iter().any(|f| matches!(f, Wire::JoinState { view }
            if !view.joined && view.why.as_deref() == Some("alice's machine restarted: join again"))),
            "{sent:?}"
        );
        // bob's view ends as it hears that, and his machine leaves: still no driver change before the restart.
        w.a.take_join_leave(w.b.key.public(), A_LINK, w.id.clone());
        assert_eq!(driver_changes(&w.a).last().unwrap().1, "pass");
        // The next start.
        w.a.drive_restart();
        let last = driver_changes(&w.a).last().unwrap().clone();
        assert!(last.0.is_none() && last.1 == "restart" && last.2 > e, "{last:?}");
        let n = driver_changes(&w.a).len();
        w.a.drive_restart();
        assert_eq!(driver_changes(&w.a).len(), n);
    }

    #[tokio::test]
    async fn guest_turn_row_holds_the_signed_input_and_evidence_once() {
        let w = world();
        joined(&w).await;
        pass_now(&w, "bob", w.b.key.public(), false).unwrap();
        bob_drives(&w, "run the tests");
        let p = waiting(&w)[0].clone();
        let t = w.a.turn(&p.code, None).unwrap();
        assert!(t.text.contains("run the tests"), "{}", t.text);
        let rows: Vec<_> = record(&w.a)
            .into_iter()
            .filter_map(|b| match b {
                RecordBody::GuestTurn { turn, input, release, evidence } => Some((turn, input, release, evidence)),
                _ => None,
            })
            .collect();
        assert_eq!(rows.len(), 1);
        let (turn, input, release, evidence) = &rows[0];
        assert_eq!(turn, &p.signed);
        assert_eq!((input.as_deref(), release.as_str()), (Some("run the tests"), "forward"));
        assert_eq!(evidence.grant.body.id, drive_grant(&w));
        assert_eq!(w.a.record_guest_turn(&p.signed, &p.text, "forward"), Err("already released".to_string()));
        assert!(w.a.turn(&p.code, None).is_err());
    }

    #[tokio::test]
    async fn refused_and_dropped_rows() {
        let w = world();
        joined(&w).await;
        carol_joins(&w);
        pass_now(&w, "bob", w.b.key.public(), false).unwrap();
        let (g, e) = (drive_grant(&w), epoch(&w));
        for i in 0..joined::MAX_REFUSED_ROWS_PER_MIN + 4 {
            let t = format!("carol {i}");
            w.a.take_guest_send(w.air.public(), AIR_LINK, prompt(&w, &w.air, "carol", &g, e, &t), t);
        }
        assert_eq!(refused(&w.a).len(), joined::MAX_REFUSED_ROWS_PER_MIN);
        assert!(refused(&w.a).iter().all(|r| r == "not the driver: bob drives"));
        // bob's dropped prompt is counted for his machine, not carol's.
        bob_drives(&w, "x");
        let code = waiting(&w)[0].code.clone();
        w.a.ignore(&code).unwrap();
        assert_eq!(refused(&w.a).len(), joined::MAX_REFUSED_ROWS_PER_MIN + 1);
    }

    #[tokio::test]
    async fn guest_side_sent_and_outcome_rows() {
        let w = world();
        joined(&w).await;
        pass_now(&w, "bob", w.b.key.public(), false).unwrap();
        bob_drives(&w, "run it");
        let p = waiting(&w)[0].clone();
        let sent: Vec<_> = record(&w.b)
            .into_iter()
            .filter_map(|b| match b {
                RecordBody::GuestSent { turn, input } => Some((turn, input)),
                _ => None,
            })
            .collect();
        assert_eq!(sent, vec![(p.signed.clone(), Some("run it".to_string()))]);
        w.a.turn(&p.code, None).unwrap();
        pump(&w.a, &w.b);
        let outcomes: Vec<String> = record(&w.b)
            .into_iter()
            .filter_map(|b| match b {
                RecordBody::GuestOutcome { state, .. } => Some(state),
                _ => None,
            })
            .collect();
        assert_eq!(outcomes, ["released"]);
    }

    #[tokio::test]
    async fn the_driver_is_not_asked_and_its_answer_is_rejected() {
        use super::super::approvals::tests as ap;
        use super::super::joined::{Hosted, Mode};
        let w = ap::world();
        let hosted = |driver: Driver| Hosted {
            key: "claude-code:s1".into(),
            session: w.sref().session,
            label: "api-claude".into(),
            repo: Some("acme/api".into()),
            agent: "claude-code".into(),
            conn: 1,
            driver,
            mode: Mode::Forward,
            epoch: 1,
            guests: Default::default(),
            waiting: Default::default(),
            writing: None,
            release: Default::default(),
            busy: None,
            turns_ended: 0,
            taken_back: false,
            permission_mode: None,
            live: false,
            since: 0,
            page: false,
            together: Default::default(),
            suggested: Default::default(),
            away: Default::default(),
        };
        let bob = Driver::Guest { person: "bob".into(), machine: w.b.key.public(), grant: "g".into(), since: 0 };
        // bob asked first, then made the driver: his answer is rejected.
        let (h, frames) = ap::start(&w.a, w.ask()).await;
        let (req, ..) = ap::asked(&frames[0].1);
        w.a.joined.lock().unwrap().hosted.insert(w.sref().session, hosted(bob.clone()));
        let a = ap::answer(&w, &req.body, &ap::b_key(&w), crate::approval::Decision::Allow);
        let e = w.a.take_approval_answer(w.b.key.public(), a).unwrap_err();
        assert!(e.contains("the approver drives this session now"), "{e}");
        h.abort();
        // While he drives, he is not asked at all.
        let (h, frames) = ap::start(&w.a, w.ask()).await;
        assert!(frames.iter().all(|(_, f)| !matches!(f, Wire::ApprovalAsk { .. })), "{frames:?}");
        let _ = h.await;
        let unsent = record(&w.a).into_iter().rev().find_map(|b| match b {
            RecordBody::Request { unsent, .. } => Some(unsent),
            _ => None,
        });
        assert_eq!(unsent, Some(vec![("bob".to_string(), "drives this session now".to_string())]));
        // The reason names the driver rather than saying nobody holds a grant.
        let why = record(&w.a).into_iter().rev().find_map(|b| match b {
            RecordBody::NoApprover { why } => Some(why),
            _ => None,
        });
        assert_eq!(
            why.as_deref(),
            Some(
                "no teammate other than the driver (bob) holds a live approve grant for this session, and a driver is \
                 not asked about what their own prompts cause"
            )
        );
    }
}

/// Real records of a joined session, for `approval::verify_bundle`'s tests: alice hosts web-1, bob joins and suggests
/// one thing she forwards, then she makes him the driver and forwards two of his prompts.
#[cfg(test)]
pub(crate) mod fixture {
    use super::super::joined::tests::*;
    use super::*;
    use crate::approval::Bundle;

    pub struct GuestScenario {
        pub host: Bundle,
        pub guest: Bundle,
        pub host_key: iroh::SecretKey,
        pub guest_key: iroh::SecretKey,
        /// carol's air: in the team and the project.
        pub air: iroh::SecretKey,
    }

    pub async fn guest_scenario() -> GuestScenario {
        let w = world();
        grant(&w, "bob");
        hosting(&w);
        bob_joins(&w).await.unwrap();
        w.b.guest_send("look at api_test.rs", Role::Suggest).unwrap();
        pump(&w.b, &w.a);
        let code = waiting(&w)[0].code.clone();
        w.a.turn(&code, None).unwrap();
        let plan = w.a.validate_issue("bob", Right::Drive, Some(&w.id), None, 60).unwrap();
        w.a.pass_confirmed(&w.id, "bob", w.b.key.public(), false, 60, GrantUse::Issue(Box::new(plan))).unwrap();
        pump(&w.a, &w.b);
        for text in ["run the tests", "fix the failing one"] {
            w.b.guest_send(text, Role::Drive).unwrap();
            pump(&w.b, &w.a);
            let code = waiting(&w)[0].code.clone();
            w.a.turn(&code, None).unwrap();
        }
        pump(&w.a, &w.b);
        GuestScenario {
            host: w.a.approval_export(false).unwrap(),
            guest: w.b.approval_export(false).unwrap(),
            host_key: w.a.key.clone(),
            guest_key: w.b.key.clone(),
            air: w.air.clone(),
        }
    }
}
