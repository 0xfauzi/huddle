//! A guest of a live session whose computer went quiet (it slept, the network went) keeps, for a short while, what the
//! host had let them do in it: the right to write, or the wheel. The host's daemon holds it (`Hosted::away`); nothing of
//! it is used meanwhile. When the link closes everything goes as it always did: their turn is stopped, what waited is
//! dropped, and the host drives. The hold only says what they get when the same running Huddle of theirs joins the same
//! session again by itself.
//!
//! They get it back only while all of this is true, looked at again as they come back (`away_return`):
//! - no more than `AWAY_MS` went by since this computer last heard theirs;
//! - the same person, on the same computer, whose Huddle did not restart (`JoinAsk::back`);
//! - the very grant they wrote or drove under still gives them the session: no other is looked for, none is made;
//! - the host did not take it back, and gave or offered the wheel to nobody else;
//! - nothing that would refuse a new pass now (`live_pass_fault`).
//!
//! They get an epoch of their own again, as at any pass: a prompt signed before is refused. The hold is in memory and in
//! the hosted session, so it ends with the session and with this daemon.

use super::{Daemon, joined::Driver, log};
use crate::{
    grant::{Right, SessionRef},
    live, util,
};
use iroh::EndpointId;

/// How long a guest who stopped answering keeps what they had (a choice). Long enough for a lid closed on the way to
/// another room, a change of network or a restart of the router. No longer, for two reasons: the host's page says for
/// five minutes that the guest is gone (`drove` in page.js), so the right never comes back after the host was last told
/// it may; and a computer left alone for longer may have someone else at it when it wakes.
pub(super) const AWAY_MS: i64 = 5 * 60 * 1000;

/// What an away guest had.
#[derive(Debug, Clone, PartialEq)]
pub(super) enum Had {
    /// They wrote together with the host.
    Write,
    /// They had the wheel; with the counted turns left, if the host counted them.
    Drive { turns: Option<u32> },
}

#[derive(Debug, Clone)]
pub(super) struct Away {
    pub(super) person: String,
    pub(super) had: Had,
    /// The drive grant they had it under.
    pub(super) grant: String,
    /// When this computer last heard theirs, as far as it knows.
    pub(super) since: i64,
}

fn limit() -> i64 {
    #[cfg(debug_assertions)]
    if let Some(ms) = crate::paths::env_var("TEST_AWAY_MS").ok().and_then(|v| v.parse().ok()) {
        return ms;
    }
    AWAY_MS
}

impl Away {
    /// Whether the time is not over. A clock that went back says nothing: over.
    fn in_time(&self, now: i64) -> bool {
        (0..=limit()).contains(&(now - self.since))
    }
}

/// `5 minutes`, for the host's pages.
fn time_words() -> String {
    match limit() {
        ms if ms % 60_000 == 0 => format!("{} minutes", ms / 60_000),
        ms => format!("{} seconds", ms / 1000),
    }
}

impl Daemon {
    /// The link to the guest `peer` of `id` closed, and nothing of theirs is taken from them yet: what they had is held.
    /// What to add to the line that says they are gone.
    pub(super) fn away_hold(&self, id: &str, peer: &EndpointId) -> Option<String> {
        if self.out_of_team(peer).is_some() {
            return None;
        }
        let left = self.wheel_turns_left(id);
        let now = util::now_ms();
        let a = {
            let mut st = self.joined.lock().unwrap();
            let h = st.hosted.get_mut(id).filter(|h| h.live)?;
            h.guests.get(peer)?;
            let (person, had, grant) = match (&h.driver, h.together.writers.get(peer)) {
                (_, Some(w)) => (w.person.clone(), Had::Write, w.grant.clone()),
                (Driver::Guest { person, machine, grant, .. }, _) if machine == peer => {
                    (person.clone(), Had::Drive { turns: left }, grant.clone())
                }
                _ => return None,
            };
            // Their last counted turn began: the wheel was on its way back to the host.
            if had == (Had::Drive { turns: Some(0) }) {
                return None;
            }
            // This computer standing still (it slept) is time away too, and the link closes only as it wakes.
            let a = Away { person, had, grant, since: now - util::stood_still_ms(super::drive::WOKE_MS) };
            if !a.in_time(now) {
                return None;
            }
            h.away.insert(*peer, a.clone());
            a
        };
        let what = if a.had == Had::Write { "can write" } else { "drives" };
        Some(format!("If {} reconnects within {}, they {what} again.", a.person, time_words()))
    }

    /// `peer` joins `id` again: by itself after its link closed (`back`), or anew. What was held for it is over either
    /// way; it has it again if everything still stands. Called once it is a guest again, before any view goes out.
    pub(super) fn away_return(&self, id: &str, person: &str, peer: &EndpointId, back: bool) {
        let now = util::now_ms();
        let (a, repo) = {
            let mut st = self.joined.lock().unwrap();
            let Some(h) = st.hosted.get_mut(id) else { return };
            let a = h.away.remove(peer);
            // In from another computer of theirs: what was held for the one they left is over too.
            h.away.retain(|_, x| x.person != person);
            let Some(a) = a else { return };
            (a, h.repo.clone())
        };
        let no = |why: &str| log(&format!("{person} is back in {id} and only watches: {why}"));
        if !back || a.person != person {
            return no("it is a new join");
        }
        if !a.in_time(now) {
            return no("they were away too long");
        }
        if let Some(why) = self.live_pass_fault(id, repo.as_deref()) {
            return no(&why);
        }
        let sref = SessionRef { session: id.to_string(), repo };
        if !self.may_use_under(person, peer, Right::Drive, &sref, now, &a.grant) {
            return no("the right they had it under ended");
        }
        let said = match a.had {
            Had::Write if self.together_on(id) && self.writes_together(peer) => {
                self.write_let_said(id, person, *peer, a.grant, format!("{person} can write again."))
            }
            Had::Drive { turns } if self.wheel_free_for(id, person) => {
                self.wheel_again(id, person, *peer, a.grant, turns)
            }
            _ => return no("things changed meanwhile"),
        };
        match said {
            Ok(said) => log(&format!("{person} is back in {id}: {said}")),
            Err(e) => no(&format!("{e:#}")),
        }
    }

    /// The host takes back what is held for `person`, who is away from `id`. False: nothing is.
    pub(super) fn away_take(&self, id: &str, person: &str) -> bool {
        {
            let mut st = self.joined.lock().unwrap();
            let Some(h) = st.hosted.get_mut(id) else { return false };
            let n = h.away.len();
            h.away.retain(|_, a| a.person != person);
            if h.away.len() == n {
                return false;
            }
            // An invitation that lets them write does not either, until the host lets them again.
            h.together.watched.insert(person.to_string());
        }
        log(&format!("what was held for {person} in {id} is taken back"));
        self.live_info_now(id, Some(format!("{person} is now view-only.")));
        true
    }

    /// Nothing is held any more whose time or right is over (on every tick, and at once when a grant ends).
    pub(super) fn away_check(&self, now: i64) {
        let all: Vec<(String, Option<String>, EndpointId, Away)> = {
            let st = self.joined.lock().unwrap();
            st.hosted
                .values()
                .flat_map(|h| h.away.iter().map(|(m, a)| (h.session.clone(), h.repo.clone(), *m, a.clone())))
                .collect()
        };
        for (id, repo, peer, a) in all {
            let sref = SessionRef { session: id.clone(), repo };
            if a.in_time(now)
                && self.may_use_under(&a.person, &peer, Right::Drive, &sref, now, &a.grant)
                && self.may_use(&a.person, &peer, Right::WatchFull, &sref, now).is_some()
            {
                continue;
            }
            if let Some(h) = self.joined.lock().unwrap().hosted.get_mut(&id) {
                h.away.remove(&peer);
            }
            self.live_info_now(&id, None);
        }
    }

    /// The guests away from `id` for whom something is held, for the host's pages.
    pub(super) fn away_of(&self, id: &str) -> Vec<live::Away> {
        let st = self.joined.lock().unwrap();
        let Some(h) = st.hosted.get(id) else { return Vec::new() };
        h.away
            .values()
            .map(|a| live::Away {
                person: a.person.clone(),
                may: if a.had == Had::Write { "write" } else { "drive" }.into(),
                since: a.since,
                until: a.since + limit(),
            })
            .collect()
    }
}
