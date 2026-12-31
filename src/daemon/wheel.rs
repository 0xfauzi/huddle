//! The wheel of a live session (DESIGN of working together, moment 5): a guest asks to drive or the host offers it,
//! both say yes, and the wheel changes hands when the running turn ends; the host takes it back at once and always,
//! and may say why; the guest gives it back, or gives it back after one last prompt; the host may let them drive a
//! counted number of turns, after which it comes back by itself. Huddle's window asks the host once per person per
//! session (the owner's decision 3): a later handover to the same person in the same session needs no new window.
//!
//! What a guest's Huddle and the host's say to each other about it rides on what exists: the guest's ask and yes go as
//! working-together frames when the host's Huddle takes them (`together::FEATURE`); how the wheel stands goes to the
//! guests in the live session's own state (`live::Info::wheel`, a field an older guest ignores); why the host took it
//! back goes as a notice of the session, which an older guest shows as a line. Everything here is in memory: a restart
//! asks in the window again and forgets asks and offers, which is the safe side.

use super::{Daemon, joined::Driver, log};
use crate::{live, together::Frame, util};
use anyhow::{Result, anyhow, bail};
use iroh::EndpointId;
use std::{
    collections::{HashMap, HashSet},
    sync::Arc,
};

/// A guest's last prompt before giving the wheel back: how long its going in is waited for, at most.
const LAST_PROMPT_WAIT_MS: i64 = 30 * 60 * 1000;
/// Counted turns, at most (a choice).
pub(super) const MAX_TURNS: u32 = 20;
/// How long a guest's ask or yes waits to show in the host's state of the wheel before the guest is told it did not.
const HEARD_MS: i64 = 3000;
/// The why line, at most (characters).
const MAX_WHY: usize = 300;

/// A handover that waits for the running turn to end.
#[derive(Debug, Clone)]
pub(super) struct Next {
    pub(super) person: String,
    pub(super) machine: EndpointId,
    pub(super) direct: bool,
    pub(super) grant: String,
}

#[derive(Debug, Default)]
pub(super) struct State {
    /// (session, person): the host answered Huddle's window for letting them drive this session.
    known: HashSet<(String, String)>,
    /// Host side: the guests of a session who asked to drive, oldest first.
    asked: HashMap<String, Vec<String>>,
    /// Host side: the guest of a session the host offered the wheel to, and the turns offered.
    offered: HashMap<String, (String, Option<u32>)>,
    /// Host side: a pass the page began for a guest who did not ask (session, person): once the host confirmed it, it
    /// is an offer, which the guest answers.
    offering: HashSet<(String, String)>,
    /// When an ask or an offer began to wait: (session, the guest). What the person it waits for is told once.
    since: HashMap<(String, String), i64>,
    /// Host side: turns the host chose for a guest's next pass (session, person).
    turns_for: HashMap<(String, String), u32>,
    /// Host side: the handover of a session that waits for its turn to end.
    next: HashMap<String, Next>,
    /// Host side: counted turns of a session's driver: who, how many began, of how many.
    counted: HashMap<String, (String, u32, u32)>,
    /// Guest side: the session this machine asked the wheel of (host, session).
    my_ask: Option<(String, String)>,
}

/// The answer a pass gives when Huddle's window is not needed: no code, and what happened as its note.
pub(super) fn passed_without_window(said: String) -> crate::proto::ConfirmStarted {
    crate::proto::ConfirmStarted {
        ticket: String::new(),
        code: String::new(),
        secs: 0,
        note: Some(said),
        passkey: None,
    }
}

impl Daemon {
    /// Whether the host answered the window for letting `person` drive the session `id` already.
    pub(super) fn wheel_known(&self, id: &str, person: &str) -> bool {
        self.wheel.lock().unwrap().known.contains(&(id.to_string(), person.to_string()))
    }

    /// Whether a turn runs in the session `id` now: a live session's own state, else what its hooks said.
    fn wheel_running(&self, id: &str) -> bool {
        if let Some(run) = self.live_run(id) {
            return run.st.lock().unwrap().turn_runs();
        }
        self.joined.lock().unwrap().hosted.get(id).is_some_and(|h| h.busy == Some(true))
    }

    /// The host confirmed (or needed no window for) letting `person` drive `id` under `grant`: they are known for this
    /// session from now on, and what they asked or were offered is answered. While a turn runs, the handover waits for
    /// its end: the words to say then. None: hand over now.
    pub(super) fn wheel_hold(
        &self,
        id: &str,
        person: &str,
        machine: EndpointId,
        direct: bool,
        grant: &str,
    ) -> Option<String> {
        let running = self.wheel_running(id);
        let live = self.live_run(id).is_some();
        let mut w = self.wheel.lock().unwrap();
        w.known.insert((id.to_string(), person.to_string()));
        let mut asked = false;
        if let Some(a) = w.asked.get_mut(id) {
            asked = a.iter().any(|p| p == person);
            a.retain(|p| p != person);
        }
        // Both say yes: a guest who did not ask is offered the wheel, and drives when they take it.
        if w.offering.remove(&(id.to_string(), person.to_string())) && !asked {
            let turns = w.turns_for.get(&(id.to_string(), person.to_string())).copied();
            w.offered.insert(id.to_string(), (person.to_string(), turns));
            drop(w);
            log(&format!("the wheel of {id} is offered to {person}"));
            return Some(format!("You offered {person} the wheel. It moves when {person} says yes."));
        }
        if w.offered.get(id).is_some_and(|(p, _)| p == person) {
            w.offered.remove(id);
        }
        // Claude Code in a terminal says nothing when a turn is stopped with Esc, so what its hooks said can name a turn
        // that no longer runs: the same handover asked a second time takes effect at once.
        let again = !live && w.next.get(id).is_some_and(|n| n.person == person);
        if !running || again {
            w.next.remove(id);
            return None;
        }
        w.next.insert(id.to_string(), Next { person: person.into(), machine, direct, grant: grant.into() });
        drop(w);
        log(&format!("{person} drives {id} when its turn ends"));
        Some(if live {
            format!("{person} drives when this turn ends.")
        } else {
            format!(
                "{person} drives when this turn ends. If you stopped it, let {person} drive again: it takes effect at once."
            )
        })
    }

    /// The guest who drives `id` when its running turn ends, if a pass waits for that.
    pub(super) fn wheel_next(&self, id: &str) -> Option<String> {
        self.wheel.lock().unwrap().next.get(id).map(|n| n.person.clone())
    }

    /// A guest now drives `id` (a pass took effect): their counted turns begin, if the host chose some.
    pub(super) fn wheel_passed(&self, id: &str, person: &str) {
        let mut w = self.wheel.lock().unwrap();
        match w.turns_for.remove(&(id.to_string(), person.to_string())) {
            Some(n) => {
                w.counted.insert(id.to_string(), (person.to_string(), 0, n));
            }
            None => {
                w.counted.remove(id);
            }
        }
    }

    /// As if the host chose `n` turns for `person`'s next pass (tests of other modules).
    #[cfg(test)]
    pub(super) fn wheel_count_next(&self, id: &str, person: &str, n: u32) {
        self.wheel.lock().unwrap().turns_for.insert((id.into(), person.into()), n);
    }

    /// The wheel came back to the host of `id` (taken, given back, left, lost): nothing waits on it any more.
    pub(super) fn wheel_back(&self, id: &str) {
        let mut w = self.wheel.lock().unwrap();
        w.counted.remove(id);
        w.next.remove(id);
    }

    /// The counted turns the driver of `id` may still begin; None: they are not counted.
    pub(super) fn wheel_turns_left(&self, id: &str) -> Option<u32> {
        self.wheel.lock().unwrap().counted.get(id).map(|(_, began, of)| of.saturating_sub(*began))
    }

    /// Whether the host has the wheel of `id` and gave or offered it to nobody but `person` meanwhile.
    pub(super) fn wheel_free_for(&self, id: &str, person: &str) -> bool {
        let host = self.joined.lock().unwrap().hosted.get(id).is_some_and(|h| h.driver == Driver::Host);
        let w = self.wheel.lock().unwrap();
        host && w.next.get(id).is_none_or(|n| n.person == person) && w.offered.get(id).is_none_or(|(p, _)| p == person)
    }

    /// `person` is back in `id` after a short absence, and has the wheel again (`daemon::away`), with the counted turns
    /// that were left: at once, or when the host's running turn ends.
    pub(super) fn wheel_again(
        &self,
        id: &str,
        person: &str,
        machine: EndpointId,
        grant: String,
        turns: Option<u32>,
    ) -> Result<String> {
        let running = self.wheel_running(id);
        {
            let mut w = self.wheel.lock().unwrap();
            let key = (id.to_string(), person.to_string());
            match turns {
                Some(n) => w.turns_for.insert(key, n),
                None => w.turns_for.remove(&key),
            };
            if running {
                let n = Next { person: person.into(), machine, direct: true, grant: grant.clone() };
                w.next.insert(id.to_string(), n);
            }
        }
        let said = if running {
            format!("{person} has the wheel again when this turn ends.")
        } else {
            self.pass_apply(id, person, machine, true, grant)?;
            format!("{person} has the wheel again.")
        };
        self.live_info_now(id, None);
        self.live_wheel_notice_kind(id, "driver", said.clone());
        Ok(said)
    }

    /// A turn began in `id`, by `by`: a counted turn of the driver is counted.
    pub(super) fn wheel_turn_began(&self, id: &str, by: Option<&str>) {
        let mut w = self.wheel.lock().unwrap();
        if let (Some(c), Some(by)) = (w.counted.get_mut(id), by)
            && c.0 == by
        {
            c.1 += 1;
        }
    }

    /// A turn of `id` ended: a handover that waited for it takes effect, and after the last counted turn the wheel comes
    /// back to the host by itself.
    pub(super) fn wheel_turn_ended(self: &Arc<Self>, id: &str) {
        let (next, done) = {
            let mut w = self.wheel.lock().unwrap();
            let done = w.counted.get(id).is_some_and(|(_, began, of)| began >= of);
            (w.next.remove(id), done)
        };
        if let Some(n) = next {
            match self.pass_apply(id, &n.person, n.machine, n.direct, n.grant) {
                Ok(said) => log(&said),
                Err(e) => log(&format!("the wheel did not go to {} when the turn ended: {e:#}", n.person)),
            }
            return;
        }
        if done {
            let driver = self.joined.lock().unwrap().hosted.get(id).and_then(|h| h.driver.person().map(str::to_string));
            if driver.is_some() {
                self.wheel_back(id);
                self.drive_turns_done(id);
            }
        }
    }

    /// The guest `person` is gone from `id`: no wheel waits for them, and an ask or offer of theirs is over.
    pub(super) fn wheel_gone(&self, id: &str, person: &str) {
        let had = {
            let mut w = self.wheel.lock().unwrap();
            let next = w.next.get(id).is_some_and(|n| n.person == person);
            if next {
                w.next.remove(id);
            }
            if let Some(a) = w.asked.get_mut(id) {
                a.retain(|p| p != person);
            }
            if w.offered.get(id).is_some_and(|(p, _)| p == person) {
                w.offered.remove(id);
            }
            next
        };
        if had {
            self.live_wheel_notice(id, format!("{person} is gone: you keep the wheel when this turn ends."));
        }
        self.wheel_changed(id);
    }

    /// The asks for the wheel of sessions hosted here that wait for this person: session, guest, since when.
    pub(super) fn wheel_waits(&self) -> Vec<(String, String, i64)> {
        let w = self.wheel.lock().unwrap();
        let at = |s: &String, p: &String| w.since.get(&(s.clone(), p.clone())).copied().unwrap_or_default();
        w.asked.iter().flat_map(|(s, a)| a.iter().map(move |p| (s.clone(), p.clone(), at(s, p)))).collect()
    }

    /// How the wheel of `id` stands, for the live session's state.
    pub(super) fn wheel_info(&self, id: &str) -> Option<live::Wheel> {
        let w = self.wheel.lock().unwrap();
        let wheel = live::Wheel {
            asked: w.asked.get(id).cloned().unwrap_or_default(),
            offered: w.offered.get(id).map(|(p, _)| p.clone()),
            next: w.next.get(id).map(|n| n.person.clone()),
            turns: w.counted.get(id).map(|(_, began, of)| (*began, *of)),
        };
        (wheel != live::Wheel::default()).then_some(wheel)
    }

    /// The host lets `person` drive the live session `id`, for `turns` turns if given. If they asked, or the host
    /// offered and they said yes, it is a pass (Huddle's window the first time in this session); else it is offered to
    /// them, and they say yes or not now.
    pub(super) fn wheel_let(
        self: &Arc<Self>,
        id: &str,
        person: &str,
        turns: Option<u32>,
        page: bool,
    ) -> Result<(String, Option<crate::proto::ConfirmStarted>)> {
        if let Some(n) = turns
            && (n == 0 || n > MAX_TURNS)
        {
            bail!("Counted turns go from 1 to {MAX_TURNS}.");
        }
        let asked = self.wheel.lock().unwrap().asked.get(id).is_some_and(|a| a.iter().any(|p| p == person));
        // A guest whose Huddle cannot say yes (older, or not reached now) is passed as before: the host's yes is the
        // only one there can be, and the guest's page says they drive.
        let can_answer = self.wheel_guest_answers(id, person);
        {
            let mut w = self.wheel.lock().unwrap();
            let key = (id.to_string(), person.to_string());
            if !asked && can_answer {
                w.offering.insert(key);
            } else {
                w.offering.remove(&key);
            }
        }
        self.wheel_pass(id, person, turns, page)
    }

    /// The pass itself: Huddle's window the first time this person drives this session, else at once.
    fn wheel_pass(
        self: &Arc<Self>,
        id: &str,
        person: &str,
        turns: Option<u32>,
        page: bool,
    ) -> Result<(String, Option<crate::proto::ConfirmStarted>)> {
        {
            let mut w = self.wheel.lock().unwrap();
            match turns {
                Some(n) => w.turns_for.insert((id.to_string(), person.to_string()), n),
                None => w.turns_for.remove(&(id.to_string(), person.to_string())),
            };
        }
        let c = self.pass(person, Some(id), 60, true, None, page)?;
        if c.code.is_empty() && c.passkey.is_none() {
            // The page shows it: plain words, not the grant's record or the command line's way back.
            let note = c.note.unwrap_or_default();
            let said = if note.contains("when this turn ends") || note.contains("offered") {
                note
            } else {
                format!("{person} drives now. Take back gives you the wheel at once.")
            };
            return Ok((said, None));
        }
        Ok((format!("Confirm in the window huddle opened. {person} cannot drive until you do."), Some(c)))
    }

    /// A guest of `id` asked to drive (from their Huddle): it waits for the host's answer. If the host had offered it
    /// to them, this is their yes.
    pub(super) fn wheel_asked(self: &Arc<Self>, id: &str, person: &str) {
        let offered = {
            let mut w = self.wheel.lock().unwrap();
            if let Some((p, turns)) = w.offered.get(id).cloned()
                && p == person
            {
                w.offered.remove(id);
                Some(turns)
            } else {
                let a = w.asked.entry(id.to_string()).or_default();
                if !a.iter().any(|p| p == person) {
                    a.push(person.to_string());
                    // Asked, taken back and asked again within ten minutes is one thing to be told of, not many.
                    let now = util::now_ms();
                    let at = w.since.entry((id.to_string(), person.to_string())).or_insert(now);
                    if now - *at > 10 * 60 * 1000 {
                        *at = now;
                    }
                }
                None
            }
        };
        match offered {
            // Both said yes: a pass. The host's window opens here only if it never did for them in this session, and
            // then the host is at the page that offered.
            Some(turns) => {
                let this = self.clone();
                let (id, person) = (id.to_string(), person.to_string());
                if let Err(e) = this.wheel_pass(&id, &person, turns, true) {
                    log(&format!("{person} said yes to the wheel of {id}, but: {e:#}"));
                    this.live_wheel_notice(&id, format!("{person} said yes, but the wheel did not move: {e:#}"));
                }
                self.wheel_changed(&id);
            }
            None => {
                log(&format!("{person} asks to drive {id}"));
                self.wheel_changed(id);
            }
        }
    }

    /// A guest of `id` withdrew their ask, or said not now to an offer.
    pub(super) fn wheel_withdrawn(&self, id: &str, person: &str, not_now: bool) {
        let mut w = self.wheel.lock().unwrap();
        if let Some(a) = w.asked.get_mut(id) {
            a.retain(|p| p != person);
        }
        let was_offered = w.offered.get(id).is_some_and(|(p, _)| p == person);
        if was_offered {
            w.offered.remove(id);
        }
        drop(w);
        if was_offered && not_now {
            self.live_wheel_notice(id, format!("{person} said not now to the wheel."));
        }
        self.wheel_changed(id);
    }

    /// The host's short acts on the wheel of `id`: `not_now` to `person`'s ask, `withdraw` the offer.
    pub(super) fn wheel_host_act(&self, id: &str, what: &str, person: Option<&str>) -> Result<String> {
        match what {
            "not_now" => {
                let person = person.ok_or_else(|| anyhow!("Say whose ask."))?;
                let had = {
                    let mut w = self.wheel.lock().unwrap();
                    let a = w.asked.entry(id.to_string()).or_default();
                    let had = a.iter().any(|p| p == person);
                    a.retain(|p| p != person);
                    had
                };
                if !had {
                    bail!("{person} does not wait for the wheel.");
                }
                self.live_wheel_notice(id, format!("{} said not now to {person}.", self.person));
                self.wheel_changed(id);
                Ok(format!("{person} reads that you said not now."))
            }
            "withdraw" => {
                let p = self.wheel.lock().unwrap().offered.remove(id).map(|(p, _)| p);
                let Some(p) = p else { bail!("You offered the wheel to nobody.") };
                self.wheel_changed(id);
                Ok(format!("You took back the offer to {p}."))
            }
            "cancel" => {
                // A handover that waits for the turn's end: the host changed their mind before it took effect.
                let n = self.wheel.lock().unwrap().next.remove(id);
                let Some(n) = n else { bail!("No handover waits.") };
                self.wheel_changed(id);
                self.live_wheel_notice(id, format!("{} will not drive: {} kept the wheel.", n.person, self.person));
                Ok(format!("{} will not drive when this turn ends.", n.person))
            }
            other => bail!("Not a wheel act: {other}."),
        }
    }

    /// After a take-back of `id`, the host says why: every guest's page shows it as the host's words.
    pub(super) fn wheel_why(&self, id: &str, text: &str) -> Result<String> {
        let text = crate::util::one_line(text.trim(), MAX_WHY);
        if text.is_empty() {
            bail!("Nothing to say.");
        }
        self.live_wheel_notice_kind(id, "why", format!("{} says why: {text}", self.person));
        Ok("Sent.".into())
    }

    /// Something about the wheel changed: the live session's state goes out again.
    fn wheel_changed(&self, id: &str) {
        self.foryou_poke();
        if let Some(run) = self.live_run(id) {
            let mut st = run.st.lock().unwrap();
            self.live_info(&run, &mut st);
        }
    }

    /// A line in the live session `id` that every page in it shows.
    fn live_wheel_notice(&self, id: &str, text: String) {
        self.live_wheel_notice_kind(id, "wheel", text);
    }

    fn live_wheel_notice_kind(&self, id: &str, kind: &str, text: String) {
        if let Some(run) = self.live_run(id) {
            let mut st = run.st.lock().unwrap();
            self.live_notice(&run, &mut st, kind, text);
        }
    }

    // The guest's side.

    /// This machine's guest asks the host of the session it joined for the wheel (`on`), or withdraws the ask.
    pub(super) fn wheel_guest_ask(&self, on: bool) -> Result<String> {
        let (host, session, origin, label) = self.wheel_joined()?;
        if on && !self.wheel_host_answers(&origin) {
            // Too old only when its presence said so: a computer not reached on a working-together link right now
            // (asleep, or the link being made again) says nothing of its age.
            if self.host_takes(&origin, crate::together::FEATURE) == super::fine::HostTakes::Old {
                bail!("{host}'s Huddle is too old to be asked for the wheel. {host} can still let you drive.");
            }
            bail!("{host}'s computer is being reached again: nothing was asked. Ask once it is.");
        }
        self.wheel.lock().unwrap().my_ask = on.then(|| (host.clone(), session.clone()));
        if !self.wheel_send(&origin, &session, if on { "ask" } else { "withdraw" }) && on {
            bail!("{host}'s computer is not reached now: nothing was asked.");
        }
        Ok(if on {
            format!("You asked {host} for the wheel of {label}.")
        } else {
            format!("You withdrew your ask for the wheel of {label}.")
        })
    }

    /// This machine's guest says yes (`take`) or not now to the host's offer of the wheel.
    pub(super) fn wheel_guest_offer(&self, take: bool) -> Result<String> {
        let (host, session, origin, label) = self.wheel_joined()?;
        if take {
            // What this page last heard from the host: an offer taken back is no offer to say yes to.
            if let Some((_, _, _, w)) = self.live_guest_wheel()
                && w.as_ref().and_then(|w| w.offered.as_deref()) != Some(self.person.as_str())
            {
                bail!("{host} took the offer back: nothing moved.");
            }
            if !self.wheel_send(&origin, &session, "take") {
                bail!("{host}'s computer is not reached now: the wheel did not move.");
            }
            return Ok(format!("You said yes. You drive {label} when {host}'s Huddle hands it over."));
        }
        self.wheel_send(&origin, &session, "not_now");
        Ok(format!("You said not now to the wheel of {label}."))
    }

    /// A guest's ask (`ask`) or yes to an offer, said and then waited for: the answer says it only once the host's state
    /// of the wheel shows it (the host's Huddle drops an ask from a guest no longer in the session's project, and a yes
    /// to an offer it withdrew meanwhile, without a word back). An ask not shown in time is withdrawn, so that what the
    /// guest reads stays true.
    pub(super) async fn wheel_guest_heard(&self, ask: bool) -> Result<String> {
        let said = if ask { self.wheel_guest_ask(true)? } else { self.wheel_guest_offer(true)? };
        let me = self.person.clone();
        let end = util::now_ms() + HEARD_MS;
        loop {
            let changed = self.live_changed.notified();
            let Some((host, _, driver, w)) = self.live_guest_wheel() else {
                bail!("You are no longer in the session.")
            };
            let w = w.unwrap_or_default();
            let mine = driver.as_deref() == Some(me.as_str()) || w.next.as_deref() == Some(me.as_str());
            if mine || ask && (w.asked.contains(&me) || w.offered.as_deref() == Some(me.as_str())) {
                return Ok(said);
            }
            if !ask && w.offered.as_deref() != Some(me.as_str()) {
                bail!("{host} took the offer back before your yes reached them: nothing moved.");
            }
            let left = end - util::now_ms();
            if left <= 0 {
                if ask {
                    let _ = self.wheel_guest_ask(false);
                    bail!(
                        "{host}'s Huddle did not take your ask: nothing was asked. You may no longer be in this project."
                    );
                }
                bail!("{host}'s Huddle has not handed you the wheel yet. You drive if it does.");
            }
            let _ = tokio::time::timeout(std::time::Duration::from_millis(left as u64), changed).await;
        }
    }

    /// The session this machine joined as a guest: host, session, the host's machine, label.
    fn wheel_joined(&self) -> Result<(String, String, EndpointId, String)> {
        let st = self.joined.lock().unwrap();
        let g = st.as_guest.as_ref().ok_or_else(|| anyhow!("You have joined no live session."))?;
        let label = g.view.as_ref().map_or_else(|| g.session.clone(), |v| v.label.clone());
        Ok((g.host.clone(), g.session.clone(), g.origin, label))
    }

    /// The guest who drives sends `text` as their last prompt and gives the wheel back once it went in (or was
    /// refused). Waits here, in the background, for its receipt.
    pub(super) fn wheel_give_back_after(self: &Arc<Self>, text: &str) -> Result<String> {
        let r = self.guest_send(text, crate::joined::Role::Drive)?;
        let id = r.code.clone().ok_or_else(|| anyhow!("Your prompt has no receipt to wait for."))?;
        let host = self.wheel_joined().map(|j| j.0).unwrap_or_default();
        let this = self.clone();
        tokio::spawn(async move {
            let end = util::now_ms() + LAST_PROMPT_WAIT_MS;
            loop {
                let state = {
                    let st = this.joined.lock().unwrap();
                    st.as_guest.as_ref().and_then(|g| g.sent.get(&id).map(|(_, s)| s.clone()))
                };
                match state.as_deref() {
                    Some("queued") | Some("sent") | Some("") if util::now_ms() < end => {}
                    None => return,
                    _ => break,
                }
                tokio::time::sleep(std::time::Duration::from_millis(250)).await;
            }
            match this.live_guest_give_back() {
                Ok(s) => log(&s),
                Err(e) => log(&format!("giving the wheel back after the last prompt: {e:#}")),
            }
        });
        Ok(format!("Your last prompt is on its way. The wheel goes back to {host} once it has gone in."))
    }

    // Between the two Huddles: a guest's ask, yes, not now and withdrawal go as `together::Frame::Wheel`; how it
    // stands goes back to every guest in the live session's own state (`live::Info::wheel`).

    /// Whether the guest `person` of `id` can answer an offer of the wheel from their Huddle now.
    fn wheel_guest_answers(&self, id: &str, person: &str) -> bool {
        let machine = self
            .joined
            .lock()
            .unwrap()
            .hosted
            .get(id)
            .and_then(|h| h.guests.iter().find(|(_, g)| g.person == person).map(|(m, _)| *m));
        machine.is_some_and(|m| self.net().is_some_and(|n| n.together_link(&m)))
    }

    /// Whether the host's Huddle on `origin` takes a guest's ask for the wheel.
    fn wheel_host_answers(&self, origin: &EndpointId) -> bool {
        self.net().is_some_and(|n| n.together_link(origin))
    }

    fn wheel_send(&self, origin: &EndpointId, session: &str, what: &str) -> bool {
        let f = Frame::Wheel { session: session.into(), what: what.into() };
        self.net().is_some_and(|n| n.send_together(origin, &f))
    }

    /// A guest's word about the wheel of a session hosted here, from the computer `peer` of `who`: only from a guest who
    /// is in that session now, on that computer.
    pub(super) fn take_wheel(self: &Arc<Self>, peer: EndpointId, who: &str, session: &str, what: &str) {
        let here = self
            .joined
            .lock()
            .unwrap()
            .hosted
            .get(session)
            .is_some_and(|h| h.live && h.guests.get(&peer).is_some_and(|g| g.person == who));
        if !here || self.wheel_driver(session).as_deref() == Some(who) {
            return;
        }
        match what {
            "ask" => self.wheel_asked(session, who),
            // A yes to an offer that is gone (withdrawn meanwhile) is no ask: nothing moves.
            "take" if self.wheel.lock().unwrap().offered.get(session).is_some_and(|(p, _)| p == who) => {
                self.wheel_asked(session, who)
            }
            "withdraw" => self.wheel_withdrawn(session, who, false),
            "not_now" => self.wheel_withdrawn(session, who, true),
            _ => {}
        }
    }

    /// Who drives `id` now, by name.
    pub(super) fn wheel_driver(&self, id: &str) -> Option<String> {
        self.joined.lock().unwrap().hosted.get(id).and_then(|h| match &h.driver {
            Driver::Guest { person, .. } => Some(person.clone()),
            Driver::Host => None,
        })
    }
}
