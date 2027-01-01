//! Writing together in a live Claude Code session (DESIGN.md, "Writing together"): the host and every guest the host
//! lets can write to Claude at any time, and the prompts go in one at a time, in the order the host's daemon took them
//! in. A guest who may write is a writer of the hosted session (`Together::writers`), with an epoch of their own that
//! their prompts are signed with; "only watch" takes that away at once, drops what of theirs waits and stops their
//! running turn, and touches nobody else's.
//!
//! The record: `huddle approvals verify`, of this build and of older ones, checks each guest prompt against the last
//! driver change row before it. So before a guest's prompt goes in, a row naming them is written if the last one does
//! not (`why: "turn"`), and before the host's own turn after a guest's, one naming the host (`owner_row`).
//!
//! A guest whose Huddle does not announce `live::WRITE_FEATURE` keeps the wheel (`daemon::wheel`); a Codex session
//! keeps it for everyone.

use super::{
    Daemon,
    confirm::ConfirmText,
    joined::{Driver, Pending, row},
    log,
    record::Refs,
};
use crate::{
    approval::RecordBody,
    grant::{Right, SessionRef},
    joined::Role,
    net::Wire,
    proto::ConfirmStarted,
    util,
};
use anyhow::{Result, anyhow, bail};
use iroh::EndpointId;
use std::{collections::BTreeMap, sync::Arc};

/// A guest who may write now.
#[derive(Debug, Clone)]
pub(super) struct Writer {
    pub(super) person: String,
    /// The drive grant their prompts name.
    pub(super) grant: String,
    /// Their own epoch: a prompt signed with another is refused.
    pub(super) epoch: u64,
    pub(super) since: i64,
}

/// Who the last driver change row of a session written here names: the person (None: the host), the machine, the
/// epoch and the mode.
pub(super) type Recorded = (Option<String>, Option<EndpointId>, u64, String);

/// Writing together, for one hosted session.
#[derive(Debug, Default)]
pub(super) struct Together {
    /// The host and the guests who announce `live::WRITE_FEATURE` write together (a live Claude Code session).
    pub(super) on: bool,
    pub(super) writers: BTreeMap<EndpointId, Writer>,
    /// The number the next prompt taken in gets: the queue goes smallest first.
    order: u64,
    /// The highest epoch given here, so each one given is new.
    top: u64,
    /// What the last driver change row written while it was hosted here names. None: not known (none yet).
    pub(super) recorded: Option<Recorded>,
    /// The people the host set to only watch: a right they hold (an invitation's) does not let them write again by
    /// itself when they join again, until the host lets them.
    pub(super) watched: std::collections::BTreeSet<String>,
}

impl Together {
    /// Writing together, or not (a Codex session, a session hosted without going live).
    pub(super) fn new(on: bool) -> Together {
        Together { on, ..Default::default() }
    }

    /// The number of the next prompt taken in.
    pub(super) fn next_order(&mut self) -> u64 {
        self.order += 1;
        self.order
    }
}

/// Why a guest no longer writes, as both pages say it, and as the guest's dropped prompts are told.
fn because(why: &str, host: &str, who: &str) -> (String, String) {
    match why {
        "watch" => (format!("{who} may only watch now."), format!("{host} lets you only watch now: it was not sent")),
        "left" => (format!("{who} left."), "dropped: you left".into()),
        "lost" => (
            format!("{who}'s computer stopped answering."),
            "dropped: the link between the two computers closed".into(),
        ),
        "replaced" => {
            (format!("{who} joined from another computer."), "dropped: you joined from another computer".into())
        }
        "grant-ended" => (format!("{who}'s right to write ended."), "dropped: your right to write ended".into()),
        "removed" => (
            format!("{who}'s computer was taken out of the team."),
            "dropped: your computer was taken out of the team".into(),
        ),
        "left-team" => (format!("{who} left the team."), "dropped: you left the team".into()),
        other => (format!("{who} may only watch now ({other})."), format!("dropped: {other}")),
    }
}

impl Daemon {
    /// Whether the session `id` hosted here is written together.
    pub(super) fn together_on(&self, id: &str) -> bool {
        self.joined.lock().unwrap().hosted.get(id).is_some_and(|h| h.together.on)
    }

    /// Whether `peer`'s Huddle writes together (it announces `live::WRITE_FEATURE`).
    pub(super) fn writes_together(&self, peer: &EndpointId) -> bool {
        #[cfg(test)]
        if let Some(f) = self.fake_joined.lock().unwrap().as_ref() {
            return !f.no_live.contains(peer) && !f.no_write.contains(peer);
        }
        self.net().is_some_and(|n| n.peer_has(peer, crate::live::WRITE_FEATURE))
    }

    /// Whether a guest's prompt waits in the session `id`.
    pub(super) fn guest_waits(&self, id: &str) -> bool {
        self.joined
            .lock()
            .unwrap()
            .hosted
            .get(id)
            .is_some_and(|h| h.waiting.iter().any(|p| p.signed.body.role == Role::Drive))
    }

    /// The number the next prompt of the session `id` gets in the queue (0: not hosted).
    pub(super) fn next_order(&self, id: &str) -> u64 {
        self.joined.lock().unwrap().hosted.get_mut(id).map_or(0, |h| h.together.next_order())
    }

    /// Whether `person` may write to the session `session` hosted here (with the host): the approval gate does not ask
    /// them about it, as it does not ask a driver.
    pub(super) fn writes_in(&self, session: &str, person: &str) -> bool {
        self.joined
            .lock()
            .unwrap()
            .hosted
            .get(session)
            .is_some_and(|h| h.together.writers.values().any(|w| w.person == person))
    }

    /// `POST /api/live/may` and the page's "Only watch" / "Let write": the host lets `person` write too, or only
    /// watch. `acting`: asked by the host page that acts (a right already given then needs no window).
    pub(super) fn live_may(
        self: &Arc<Self>,
        id: &str,
        person: &str,
        may: &str,
        acting: bool,
    ) -> Result<(String, Option<ConfirmStarted>)> {
        let (machine, on, label, drives) = {
            let st = self.joined.lock().unwrap();
            let h = st.hosted.get(id).ok_or_else(|| anyhow!("This session is no longer live."))?;
            let m = h.guests.iter().find(|(_, g)| g.person == person).map(|(m, _)| *m);
            (m, h.together.on, h.label.clone(), h.driver.person() == Some(person))
        };
        if may == "watch" {
            self.longer_only_watch(id, person);
        }
        let Some(machine) = machine else {
            // Away for a moment: what is held for them is taken back at once.
            if may == "watch" && self.away_take(id, person) {
                return Ok((format!("{person} only watches now."), None));
            }
            bail!("{person} is not in {label} now.")
        };
        let older = !on || !self.writes_together(&machine);
        match may {
            // An older guest (or a Codex session) keeps the wheel: only watching is the wheel taken back.
            "watch" if older => {
                if drives {
                    self.take(Some(id), false)?;
                }
                Ok((format!("{person} only watches now."), None))
            }
            "watch" => {
                if !self.write_stop(id, &machine, "watch", None) {
                    // They do not write yet, though an invitation lets them: it does not by itself any more.
                    if let Some(h) = self.joined.lock().unwrap().hosted.get_mut(id) {
                        h.together.watched.insert(person.to_string());
                    }
                    self.write_changed(id, None);
                }
                Ok((format!("{person} only watches now."), None))
            }
            "write" if older => self.wheel_let(id, person, None, true),
            "write" => self.write_let_ask(id, person, machine, acting),
            other => bail!("Say write or watch, not {other}."),
        }
    }

    /// Lets the new guest `person` on `machine` write to `id`: at once under a drive grant they hold for it (one that
    /// only a confirmed window or an invitation gives), asked from the acting page; else through Huddle's window, which
    /// gives one.
    fn write_let_ask(
        self: &Arc<Self>,
        id: &str,
        person: &str,
        machine: EndpointId,
        acting: bool,
    ) -> Result<(String, Option<ConfirmStarted>)> {
        let (repo, label) = {
            let st = self.joined.lock().unwrap();
            let h = st.hosted.get(id).ok_or_else(|| anyhow!("This session is no longer live."))?;
            if h.together.writers.contains_key(&machine) {
                return Ok((format!("{person} can write already."), None));
            }
            (h.repo.clone(), h.label.clone())
        };
        if let Some(why) = self.live_pass_fault(id, repo.as_deref()) {
            bail!("{why}.");
        }
        let sref = SessionRef { session: id.to_string(), repo };
        if acting && let Some(grant) = self.may_use(person, &machine, Right::Drive, &sref, util::now_ms()) {
            return Ok((self.write_let(id, person, machine, grant)?, None));
        }
        let max = u64::from(self.cfg().grants.max_hours.min(crate::config::MAX_GRANT_HOURS)) * 60;
        let minutes = crate::live::WRITE_MINUTES.min(max.max(1));
        let project = self.session_project(person, id);
        let plan = self.validate_issue(person, Right::Drive, Some(id), project.as_deref(), minutes)?;
        let hours = if minutes.is_multiple_of(60) {
            let h = minutes / 60;
            format!("{h} hour{}", if h == 1 { "" } else { "s" })
        } else {
            format!("{minutes} minutes")
        };
        let asks = match self.gate_approvers(sref.repo.as_deref()) {
            None => format!("Claude's permission requests still come to you alone: {person} cannot answer them."),
            Some(_) => format!(
                "Claude's permission requests still come to you; the commands your project's rule holds wait for the \
                 teammates it names. {person} is not asked about what {person}'s own prompts cause."
            ),
        };
        let text = ConfirmText {
            action: format!("Let {person} write to Claude in {label}"),
            body: format!(
                "{person} may write to Claude in {label} at any time, as you can. Your prompts and {person}'s go in one \
                 at a time, in the order they were sent, without you reading {person}'s first. You both see every \
                 prompt and everything Claude does as it happens.\n\n{asks} {person}'s turns use your plan and your \
                 permission settings: calls your settings allow run without asking.\n\nGives {person} the right to \
                 write in {label} for {hours}. \"Only watch\" on Huddle's page takes it back at once, with no window: \
                 what {person} wrote that waits is dropped, and a turn of {person}'s that runs is stopped."
            ),
            command: super::confirm::ON_THE_PAGE.to_string(),
        };
        let (id2, person2) = (id.to_string(), person.to_string());
        if let Some(who) = self.passkey_instead() {
            let then = move |d: Arc<Daemon>| d.write_confirmed(&id2, &person2, machine, minutes);
            let give = Some((Box::new(plan), Right::Drive));
            let c = self.passkey_here(&who, &text, give, Box::new(move |d| Box::pin(async move { then(d) })))?;
            return Ok((format!("Confirm with your passkey. {person} cannot write until you do."), Some(c)));
        }
        drop(plan);
        let then = move |d: &Arc<Daemon>| d.write_confirmed(&id2, &person2, machine, minutes);
        let c = self.begin_confirm(text, Box::new(then))?;
        Ok((format!("Confirm in the window Huddle opened. {person} cannot write until you do."), Some(c)))
    }

    /// The host confirmed letting `person` write: their live drive grant for this session, else a new one, checked
    /// again; then they write.
    fn write_confirmed(&self, id: &str, person: &str, machine: EndpointId, minutes: u64) -> Result<String> {
        let repo = {
            let st = self.joined.lock().unwrap();
            let h = st.hosted.get(id).ok_or_else(|| anyhow!("Nothing changed: the session is no longer live."))?;
            if !h.guests.get(&machine).is_some_and(|g| g.person == person) {
                bail!("Nothing changed: {person} is no longer in it.");
            }
            h.repo.clone()
        };
        let sref = SessionRef { session: id.to_string(), repo };
        let grant = match self.may_use(person, &machine, Right::Drive, &sref, util::now_ms()) {
            Some(g) => g,
            None => {
                let project = self.session_project(person, id);
                let plan = self
                    .validate_issue(person, Right::Drive, Some(id), project.as_deref(), minutes)
                    .map_err(|e| anyhow!("Nothing changed: {e:#}"))?;
                self.give_grant(&plan, Right::Drive)?.id
            }
        };
        if !self.may_use_under(person, &machine, Right::Drive, &sref, util::now_ms(), &grant) {
            bail!("Nothing changed: the right does not give {person} this session now.");
        }
        self.write_let(id, person, machine, grant)
    }

    /// Tests: lets `person` write to `id` as the confirmed window does.
    #[cfg(test)]
    pub(super) fn write_for_test(&self, id: &str, person: &str, machine: EndpointId) -> Result<String> {
        self.write_confirmed(id, person, machine, 60)
    }

    /// `person` on `machine` writes to `id` from now on, under `grant`, with an epoch of their own.
    pub(super) fn write_let(&self, id: &str, person: &str, machine: EndpointId, grant: String) -> Result<String> {
        self.write_let_said(id, person, machine, grant, format!("{person} can write too."))
    }

    /// `write_let`, with the line every page shows for it.
    pub(super) fn write_let_said(
        &self,
        id: &str,
        person: &str,
        machine: EndpointId,
        grant: String,
        said: String,
    ) -> Result<String> {
        {
            let mut st = self.joined.lock().unwrap();
            let h = st.hosted.get_mut(id).ok_or_else(|| anyhow!("Nothing changed: the session is no longer live."))?;
            if !h.guests.get(&machine).is_some_and(|g| g.person == person) {
                bail!("Nothing changed: {person} is no longer in it.");
            }
            let epoch = h.together.top.max(h.epoch).saturating_add(1).max(util::now_ms().max(0) as u64);
            h.together.top = epoch;
            let w = Writer { person: person.to_string(), grant, epoch, since: util::now_ms() };
            h.together.writers.insert(machine, w);
            h.together.watched.remove(person);
            let mut r = row("driver", id, format!("{person} can write too"));
            r.person = Some(person.to_string());
            st.push(r);
        }
        log(&format!("{person} writes to {id} now"));
        self.write_changed(id, Some(said.clone()));
        Ok(said)
    }

    /// The guest on `machine` no longer writes to `id` (`why`: `watch`, `left`, `lost`, `grant-ended`, ...): at once,
    /// their waiting prompts are dropped and their running turn is stopped; nobody else's is touched. False: they did
    /// not write. `held`: what they have again if they are back in time (`daemon::away`), said with it.
    pub(super) fn write_stop(&self, id: &str, machine: &EndpointId, why: &str, held: Option<&str>) -> bool {
        let (w, dropped, named) = {
            let mut st = self.joined.lock().unwrap();
            let Some(h) = st.hosted.get_mut(id) else { return false };
            let Some(w) = h.together.writers.remove(machine) else { return false };
            if why == "watch" {
                h.together.watched.insert(w.person.clone());
            }
            let (dropped, rest): (Vec<Pending>, Vec<Pending>) = std::mem::take(&mut h.waiting)
                .into_iter()
                .partition(|p| p.signed.by == *machine && p.signed.body.role == Role::Drive);
            h.waiting = rest.into();
            let named = h.together.recorded.as_ref().is_some_and(|r| r.1.as_ref() == Some(machine));
            let mut r = row("driver", id, format!("{} only watches now ({why})", w.person));
            r.person = Some(w.person.clone());
            st.push(r);
            (w, dropped, named)
        };
        let (said, told) = because(why, &self.person, &w.person);
        for p in &dropped {
            let note = told.clone();
            let r = Wire::GuestReceipt { id: p.signed.body.id.clone(), state: "dropped".into(), note };
            self.send_joined(&p.signed.by, None, r);
            self.record_refused(&p.signed, &told);
        }
        let said = held.map_or(said.clone(), |h| format!("{said} {h}"));
        // Their turn that runs is stopped, as a take-back stops a driver's.
        let stopped = self.live_stop_person(id, &w.person, &said);
        if named {
            self.owner_row(id, if why == "watch" { "watch" } else { why });
        }
        log(&format!("{} no longer writes to {id} ({why}); {} waiting dropped", w.person, dropped.len()));
        self.write_changed(id, if stopped { None } else { Some(said) });
        self.joined_changed.notify_waiters();
        true
    }

    /// The writers of `id` whose drive grant no longer gives them the session: under another live one they write on,
    /// else they only watch (`grant-ended`).
    pub(super) fn write_check_grants(&self, only: Option<&str>, now: i64) {
        let writers: Vec<(String, Option<String>, EndpointId, Writer)> = {
            let st = self.joined.lock().unwrap();
            st.hosted
                .values()
                .flat_map(|h| {
                    h.together
                        .writers
                        .iter()
                        .filter(|(_, w)| only.is_none_or(|g| g == w.grant))
                        .map(|(m, w)| (h.session.clone(), h.repo.clone(), *m, w.clone()))
                        .collect::<Vec<_>>()
                })
                .collect()
        };
        for (session, repo, machine, w) in writers {
            let sref = SessionRef { session: session.clone(), repo };
            if self.may_use_under(&w.person, &machine, Right::Drive, &sref, now, &w.grant) {
                continue;
            }
            // Another live grant still gives it: they write on under that one (their page signs with it from the next
            // view on), and nobody is told that a right ended while one still stands.
            if let Some(other) = self.may_use(&w.person, &machine, Right::Drive, &sref, now) {
                if let Some(x) = self
                    .joined
                    .lock()
                    .unwrap()
                    .hosted
                    .get_mut(&session)
                    .and_then(|h| h.together.writers.get_mut(&machine))
                {
                    x.grant = other;
                }
                self.broadcast_view(&session);
                continue;
            }
            self.longer_over(&session, &w.person, &machine, &w.grant, &[Right::Drive], now);
            self.write_stop(&session, &machine, "grant-ended", None);
        }
    }

    /// The driver change row a turn of `who` needs before it goes into `id` (None: the host's own turn), written only if
    /// the record's last one for the session does not name them already; for a guest, `who` is their name, machine,
    /// grant and the epoch their prompt is signed with. False: it could not be written, and a guest's prompt must not
    /// go in (its `guest_turn` row would not fit).
    pub(super) fn turn_owner(&self, id: &str, who: Option<(&str, EndpointId, &str, u64)>) -> bool {
        let want: Recorded = match who {
            Some((p, m, _, e)) => (Some(p.to_string()), Some(m), e, "direct".into()),
            None => (None, None, 0, "forward".into()),
        };
        let (have, key) = {
            let st = self.joined.lock().unwrap();
            let Some(h) = st.hosted.get(id) else { return false };
            (h.together.recorded.clone(), h.key.clone())
        };
        let fits = match (&have, &want) {
            // The host's own turn: any row that names the host will do.
            (Some(h), (None, ..)) => h.0.is_none(),
            // Not known (nothing written while hosted here): a host turn needs none; a guest's does.
            (None, (None, ..)) => true,
            (Some(h), w) => h.0 == w.0 && h.1 == w.1 && h.2 == w.2 && h.3 == w.3,
            (None, _) => false,
        };
        if fits {
            return true;
        }
        match who {
            None => {
                self.owner_row(id, "turn");
            }
            Some((p, m, g, e)) => {
                let change = RecordBody::DriverChange {
                    session: id.to_string(),
                    driver: Some(p.to_string()),
                    machine: Some(m),
                    grant: Some(g.to_string()),
                    epoch: e,
                    mode: "direct".into(),
                    why: "turn".into(),
                };
                if self.record_now(&change, Refs { session: Some(id), ..Default::default() }, None).is_none() {
                    return false;
                }
                self.note_recorded(id, (Some(p.to_string()), Some(m), e, "direct".into()));
                self.save_writer(id, Some((p, m, e, &key)));
            }
        }
        true
    }

    /// A driver change row naming the host of `id` (`why`), at the session's epoch.
    fn owner_row(&self, id: &str, why: &str) -> bool {
        let epoch = self.joined.lock().unwrap().hosted.get(id).map_or(0, |h| h.epoch);
        let change = RecordBody::DriverChange {
            session: id.to_string(),
            driver: None,
            machine: None,
            grant: None,
            epoch,
            mode: "forward".into(),
            why: why.into(),
        };
        let ok = self.record_now(&change, Refs { session: Some(id), ..Default::default() }, None).is_some();
        if ok {
            self.note_recorded(id, (None, None, epoch, "forward".into()));
            self.save_writer(id, None);
        }
        ok
    }

    /// What the last driver change row written for `id` names (every such row written here goes through this).
    pub(super) fn note_recorded(&self, id: &str, r: Recorded) {
        if let Some(h) = self.joined.lock().unwrap().hosted.get_mut(id) {
            h.together.recorded = Some(r);
        }
    }

    /// Keeps who the record names for `id`, as for a driver, so that a restart writes that they no longer do.
    fn save_writer(&self, id: &str, who: Option<(&str, EndpointId, u64, &str)>) {
        self.save_driver_of(id, who);
    }

    /// The guest `peer` asks to take their waiting prompt or suggestion `id` out of `session` (`live_out`): only their
    /// own, from the link they joined on.
    pub fn take_live_out(self: &Arc<Self>, peer: EndpointId, link: u64, session: String, id: String) {
        if self.joined_link_of(&peer) != Some(link) {
            return;
        }
        let together = self.writes_together(&peer);
        let out = {
            let mut st = self.joined.lock().unwrap();
            let Some(h) = st.hosted.get_mut(&session) else { return };
            if !h.guests.get(&peer).is_some_and(|g| g.link == link) {
                return;
            }
            let Some(i) = h.waiting.iter().position(|p| {
                p.signed.body.id == id && p.signed.by == peer && (together || p.signed.body.role == Role::Suggest)
            }) else {
                return;
            };
            let p = h.waiting.remove(i);
            if let Some(p) = p.as_ref().filter(|p| p.signed.body.role == Role::Suggest) {
                let who = &p.signed.body.guest;
                let mut r = row("receipt", &session, format!("{who} took back their suggestion {}", p.code));
                (r.person, r.code, r.state) = (Some(who.clone()), Some(p.code.clone()), Some("dropped".into()));
                st.push(r);
            }
            p
        };
        if let Some(p) = out {
            let r =
                Wire::GuestReceipt { id: id.clone(), state: "dropped".into(), note: super::joined::TAKEN_OUT.into() };
            self.send_joined(&peer, Some(link), r);
            if p.signed.body.role == Role::Drive {
                self.record_refused(&p.signed, "taken out by its writer");
            }
            self.write_changed(&session, None);
            self.joined_changed.notify_waiters();
        }
    }

    /// The host takes the waiting prompt `id` out of `session`: their own (its words come back), or a guest's (who is
    /// told). Done for a prompt of the host's in `live::live_take_out`.
    pub(super) fn take_out_guest(&self, session: &str, id: &str) -> Option<String> {
        let p = {
            let mut st = self.joined.lock().unwrap();
            let h = st.hosted.get_mut(session)?;
            let i = h.waiting.iter().position(|p| p.signed.body.id == id && p.signed.body.role == Role::Drive)?;
            h.waiting.remove(i)?
        };
        let who = p.signed.body.guest.clone();
        let note = format!("{} took it out", self.person);
        let r = Wire::GuestReceipt { id: id.to_string(), state: "dropped".into(), note: note.clone() };
        self.send_joined(&p.signed.by, None, r);
        self.record_refused(&p.signed, &note);
        self.write_changed(session, None);
        Some(format!("Taken out: {who}\u{2019}s prompt does not go to Claude, and {who} is told."))
    }

    /// The guest's side: take this person's waiting prompt or suggestion `id` out of the live session they joined.
    pub(super) fn guest_take_out(&self, id: &str) -> Result<String> {
        let (origin, session, role, new) = {
            let st = self.joined.lock().unwrap();
            let g = st.as_guest.as_ref().ok_or_else(|| anyhow!("You have joined no live session."))?;
            // Only what this machine sent: another person's prompt is theirs, or the host's, to take out.
            let Some((role, _)) = g.sent.get(id) else { bail!("Only who wrote it can take it out.") };
            (g.origin, g.session.clone(), *role, g.view.as_ref().is_some_and(|v| v.mine.is_some()))
        };
        let link = self.joined_link_of(&origin).ok_or_else(|| anyhow!("The connection is gone: nothing changed."))?;
        // An older Huddle takes out a prompt of one who writes together, and no suggestion.
        let takes = if role == Role::Suggest { new } else { self.writes_together(&origin) };
        if !takes || !self.send_live(&origin, link, Wire::LiveOut { session, id: id.into() }) {
            bail!("That computer's Huddle cannot take it out.");
        }
        Ok("Taking it out.".into())
    }

    /// Who may write to `id` changed, or what waits did: every guest's view, and every page's state, again; `said` on
    /// every page.
    pub(super) fn write_changed(&self, id: &str, said: Option<String>) {
        self.broadcast_view(id);
        self.live_info_now(id, said);
    }

    /// What a guest page of this machine's join may send now: a prompt (it writes together, or holds the wheel), else
    /// a suggestion.
    pub(super) fn guest_writes(&self) -> bool {
        let st = self.joined.lock().unwrap();
        st.as_guest.as_ref().and_then(|g| g.view.as_ref()).is_some_and(|v| v.write.is_some() || v.you == "driver")
    }

    /// The guests of `id` whose Huddle is older: they keep the wheel.
    pub(super) fn older_guests(&self, id: &str) -> Vec<String> {
        let guests: Vec<(EndpointId, String)> = {
            let st = self.joined.lock().unwrap();
            match st.hosted.get(id) {
                Some(h) if h.together.on => h.guests.iter().map(|(m, g)| (*m, g.person.clone())).collect(),
                _ => return Vec::new(),
            }
        };
        guests.into_iter().filter(|(m, _)| !self.writes_together(m)).map(|(_, p)| p).collect()
    }

    /// The guests of `id` who may write, for the live state.
    pub(super) fn writers_of(&self, id: &str) -> Vec<crate::live::Writer> {
        let st = self.joined.lock().unwrap();
        let Some(h) = st.hosted.get(id) else { return Vec::new() };
        h.together
            .writers
            .iter()
            .map(|(m, w)| crate::live::Writer {
                person: w.person.clone(),
                machine: m.fmt_short().to_string(),
                since: w.since,
            })
            .collect()
    }
}

/// Whether a writer's prompt may go in as things stand in `t`: its signer writes, at the epoch and under the grant it
/// names. The guest-facing reason if not; None also when they do not write (the caller then asks the wheel).
pub(super) fn writer_fault(
    t: &Together,
    by: &EndpointId,
    guest: &str,
    epoch: u64,
    grant: &str,
) -> Option<Option<String>> {
    let w = t.writers.get(by).filter(|w| w.person == guest)?;
    Some(if epoch != w.epoch {
        Some("your right to write changed: send it again if you still may".into())
    } else if grant != w.grant {
        Some("your right to write no longer gives you this session".into())
    } else {
        None
    })
}

/// The prompts of `h` that wait, guests' and (from `host`) the host's, by their number in the queue.
pub(super) fn waiting_of(h: &super::joined::Hosted) -> Vec<(u64, crate::live::Next)> {
    h.waiting
        .iter()
        .filter(|p| p.signed.body.role == Role::Drive)
        .map(|p| {
            let n = crate::live::Next {
                id: p.signed.body.id.clone(),
                by: Some(p.signed.body.guest.clone()),
                text: p.text.clone(),
                at: p.arrived,
            };
            (p.order, n)
        })
        .collect()
}

/// Whether the driver of `h` (an older guest holding the wheel) is `by`.
pub(super) fn holds_wheel(h: &super::joined::Hosted, by: &EndpointId) -> bool {
    matches!(&h.driver, Driver::Guest { machine, .. } if machine == by)
}
