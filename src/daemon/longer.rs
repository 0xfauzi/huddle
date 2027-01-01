//! Going on in a live session past the time a right was given for (docs/together.md, "When the time runs out").
//!
//! Every right a guest uses in a live session has an end: an invitation's after the host's own setting, any other after
//! the time the host chose. This says when, to both, while there is still time to do something about it, and lets the
//! host carry it on with one press and one answer in Huddle's window.
//!
//! - The host's side: until when each guest may be in the session (`longer_state`), who asks to go on, and whose time
//!   ran out (`Over`), who then comes back in as they were. `longer_on` puts up one window that names every right it
//!   gives and until when; each is an ordinary grant, signed and checked as any other. One who came in by an invitation
//!   gets again what it gave and nothing more, on that computer alone (`invited_plan`); anyone else what `huddle grant`
//!   would give them, under the same checks (`validate_issue`).
//! - The guest's side: until when, from the grants held here, so that it is known with an older host too. Asking
//!   (`Frame::Longer`) goes only to a host whose Huddle announced `together::LONGER_FEATURE`. It gives nothing.
//!
//! In memory only: a restart of the host's Huddle ends its live sessions.

use super::{Daemon, confirm::ConfirmText, fine::HostTakes, grants::Plan, joined::Driver, log};
use crate::{
    grant::{self, Ctx, Held, Right, SessionRef},
    proto::ConfirmStarted,
    render::hhmm,
    together::{self, Frame},
    util,
};
use anyhow::{Result, anyhow, bail};
use iroh::EndpointId;
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, HashMap, VecDeque},
    sync::Arc,
};

/// The end is said this long before it, or a quarter of the time the right was given for if that is less (a choice:
/// time to finish a thought and to ask, and not for half of a short right).
const SOON_MS: i64 = 30 * 60_000;
/// Carried on for as long as it was given for, and for an hour at least (as far as the host's setting lets it).
const LEAST_MINUTES: u64 = 60;
/// Asks one computer may send in ten minutes, at most (a choice).
const PER_TEN_MIN: usize = 5;
/// A right that ends this close to the one asked for needs no window of its own.
const SAME_MS: i64 = 2 * 60_000;

const ALL: [Right; 3] = [Right::WatchFull, Right::Drive, Right::Approve];

/// The session's id and the person.
type Who = (String, String);

/// A guest in a live session here: the person, their computer, and the rights they use in it.
type Seat = (String, EndpointId, Vec<Right>);

/// What of a guest's ran out in a session that goes on.
#[derive(Debug, Clone)]
struct Over {
    machine: EndpointId,
    rights: Vec<Right>,
    at: i64,
    minutes: u64,
}

/// A guest whose computer stopped answering: the grants they were in the session and wrote under.
#[derive(Debug, Clone)]
struct Gone {
    machine: EndpointId,
    watch: String,
    drive: Option<String>,
}

#[derive(Default)]
pub(super) struct State {
    /// The host's side: who stopped answering and is not back, so that what runs out meanwhile is known.
    gone: BTreeMap<Who, Gone>,
    /// The host's side: who asks to go on, since when, from which computer.
    asked: BTreeMap<Who, (i64, EndpointId)>,
    /// The host's side: whose time ran out.
    over: BTreeMap<Who, Over>,
    /// The host's side: when each computer's asks came, for `PER_TEN_MIN`.
    from: HashMap<EndpointId, VecDeque<i64>>,
    /// The guest's side: the session asked about, when, and when the host said not now.
    mine: Option<(String, i64, Option<i64>)>,
}

/// When a right ends, and how long it was given for.
#[derive(Debug, Clone, Copy, PartialEq)]
struct Lasts {
    until: i64,
    given: i64,
    /// When it was given.
    at: i64,
}

impl Lasts {
    fn soon(&self, now: i64) -> bool {
        self.until - now <= soon_ms(self.given)
    }
}

fn soon_ms(given: i64) -> i64 {
    #[cfg(debug_assertions)]
    // The debug build's test seam: a file in Huddle's folder says it sooner, so a test need not wait for it.
    if let Some(s) = std::fs::read_to_string(crate::paths::home().join("longer-soon-secs"))
        .ok()
        .and_then(|s| s.trim().parse::<i64>().ok())
    {
        return s * 1000;
    }
    SOON_MS.min(given / 4)
}

fn minutes_of(ms: i64) -> u64 {
    u64::try_from(ms).unwrap_or_default().div_ceil(60_000)
}

impl Daemon {
    // ---- the host's side ----

    /// How long a grant of this person's lets `person`, on `machine`, use `right` in `sref` from now: the longest, if
    /// several do.
    fn longer_lasts(
        &self,
        person: &str,
        machine: &EndpointId,
        right: Right,
        sref: &SessionRef,
        now: i64,
    ) -> Option<Lasts> {
        let g = self.inner.lock().unwrap();
        let team = g.team.as_ref()?;
        let domain = grant::domain(team);
        let ctx = Ctx { team, domain: &domain, me: self.key.public(), my_person: &self.person };
        g.store
            .grants(&domain)
            .ok()?
            .into_iter()
            .filter(|(s, _, reason)| reason.is_none() && s.body.grantee == person && s.body.right == right)
            .map(|(signed, received_at, _)| Held { signed, received_at, revoked: false })
            .filter(|h| grant::may_use(&ctx, std::slice::from_ref(h), person, machine, right, sref, now).is_ok())
            .map(|h| {
                let b = &h.signed.body;
                Lasts {
                    until: grant::effective_expiry(b, h.received_at),
                    given: b.expires_at - b.issued_at,
                    at: b.issued_at,
                }
            })
            .max_by_key(|l| l.until)
    }

    /// The guests of the live session `id` here: the person, their computer, and the rights they use in it.
    fn longer_guests(&self, id: &str) -> (Option<String>, Vec<Seat>) {
        let handed = self.handed_grant(id).map(|h| h.0);
        let st = self.joined.lock().unwrap();
        let Some(h) = st.hosted.get(id) else { return (None, Vec::new()) };
        let drives = |m: &EndpointId| {
            h.together.writers.contains_key(m) || matches!(&h.driver, Driver::Guest { machine, .. } if machine == m)
        };
        let guests = h
            .guests
            .iter()
            .map(|(m, g)| {
                let mut r = vec![Right::WatchFull];
                if drives(m) {
                    r.push(Right::Drive);
                }
                if handed.as_deref() == Some(g.person.as_str()) {
                    r.push(Right::Approve);
                }
                (g.person.clone(), *m, r)
            })
            // One away for a moment, for whom what they had is held (`daemon::away`), is still one of them.
            .chain(h.away.iter().map(|(m, a)| (a.person.clone(), *m, vec![Right::WatchFull, Right::Drive])))
            .collect();
        (h.repo.clone(), guests)
    }

    /// Whether the grant `id` ended by its time (not taken back).
    pub(super) fn longer_ran_out(&self, id: &str, now: i64) -> bool {
        self.longer_ended(id, now).is_some()
    }

    /// When the grant `id` ran out and how long it was given for.
    fn longer_ended(&self, id: &str, now: i64) -> Option<Lasts> {
        let g = self.inner.lock().unwrap();
        let domain = grant::domain(g.team.as_ref()?);
        let (s, at, reason) = g.store.grant(&domain, id).ok().flatten()?;
        let until = grant::effective_expiry(&s.body, at);
        (reason.is_none() && now >= until).then_some(Lasts {
            until,
            given: s.body.expires_at - s.body.issued_at,
            at: s.body.issued_at,
        })
    }

    /// `rights` of `person`, a guest on `machine`, end in `session` with the grant `id`: remembered if its time ran
    /// out, so the host can let them back in as they were.
    pub(super) fn longer_over(
        &self,
        session: &str,
        person: &str,
        machine: &EndpointId,
        id: &str,
        rights: &[Right],
        now: i64,
    ) {
        let Some(l) = self.longer_ended(id, now) else { return };
        let mut st = self.longer.lock().unwrap();
        let o = st.over.entry((session.to_string(), person.to_string())).or_insert_with(|| Over {
            machine: *machine,
            rights: Vec::new(),
            at: l.until,
            minutes: 0,
        });
        (o.machine, o.at) = (*machine, l.until);
        o.minutes = o.minutes.max(minutes_of(l.given));
        for r in rights {
            if !o.rights.contains(r) {
                o.rights.push(*r);
            }
        }
    }

    /// The guest on `machine` of `session` stopped answering, and is about to be taken out of it.
    pub(super) fn longer_gone(&self, session: &str, machine: &EndpointId) {
        let found = {
            let st = self.joined.lock().unwrap();
            st.hosted.get(session).filter(|h| h.live).and_then(|h| {
                let g = h.guests.get(machine)?;
                let drive = h.together.writers.get(machine).map(|w| w.grant.clone());
                Some((g.person.clone(), Gone { machine: *machine, watch: g.watch_grant.clone(), drive }))
            })
        };
        if let Some((person, gone)) = found {
            self.longer.lock().unwrap().gone.insert((session.to_string(), person), gone);
        }
    }

    /// What ran out of those who stopped answering is remembered as of one who is in the session. What was taken back
    /// is not, and is forgotten. Called before what is held for them is looked at (`away_check`).
    pub(super) fn longer_gone_check(&self, now: i64) {
        let all = self.longer.lock().unwrap().gone.clone();
        for (key, mut g) in all {
            let (session, person) = &key;
            let on = {
                let st = self.joined.lock().unwrap();
                let h = st.hosted.get(session).filter(|h| h.live);
                h.map(|h| (h.repo.clone(), h.away.contains_key(&g.machine)))
            };
            let Some((repo, held)) = on else {
                self.longer.lock().unwrap().gone.remove(&key);
                continue;
            };
            let sref = SessionRef { session: session.clone(), repo };
            let may = |r: Right| self.may_use(person, &g.machine, r, &sref, now).is_some();
            let watches = may(Right::WatchFull);
            if let Some(d) = g.drive.clone()
                && !may(Right::Drive)
            {
                self.longer_over(session, person, &g.machine, &d, &[Right::Drive], now);
                g.drive = None;
            }
            if !watches {
                // While what they had is still held for them, they come back in as they were.
                let mut lost = vec![Right::WatchFull];
                if held && g.drive.is_some() {
                    lost.push(Right::Drive);
                }
                self.longer_over(session, person, &g.machine, &g.watch, &lost, now);
            }
            let mut st = self.longer.lock().unwrap();
            if !watches {
                st.gone.remove(&key);
            } else if let Some(x) = st.gone.get_mut(&key) {
                x.drive = g.drive;
            }
        }
    }

    /// The host set `person` to only watch, here or away: writing is not among what they would have again.
    pub(super) fn longer_only_watch(&self, session: &str, person: &str) {
        let key = (session.to_string(), person.to_string());
        let mut st = self.longer.lock().unwrap();
        if let Some(g) = st.gone.get_mut(&key) {
            g.drive = None;
        }
        if let Some(o) = st.over.get_mut(&key) {
            o.rights.retain(|r| *r != Right::Drive);
            if o.rights.is_empty() {
                st.over.remove(&key);
            }
        }
    }

    /// `person` joined `session` again after their time ran out and the host let them go on: they write again, if they
    /// wrote then and hold a right to. The host's window said so.
    pub(super) fn longer_on_join(&self, session: &str, person: &str, machine: &EndpointId) {
        let who = (session.to_string(), person.to_string());
        self.longer_gone_check(util::now_ms());
        let ran_out = {
            let mut st = self.longer.lock().unwrap();
            st.gone.remove(&who);
            st.over.contains_key(&who)
        };
        if ran_out {
            self.longer_write(session, person, machine);
            self.longer_settle(session, person, machine);
        }
    }

    /// One whose time to write ran out writes again under a right they hold now, unless the host set them to only
    /// watch.
    fn longer_write(&self, session: &str, person: &str, machine: &EndpointId) {
        let who = (session.to_string(), person.to_string());
        let wrote = self.longer.lock().unwrap().over.get(&who).is_some_and(|o| o.rights.contains(&Right::Drive));
        if !wrote || !self.writes_together(machine) || self.writes_in(session, person) {
            return;
        }
        let repo = {
            let st = self.joined.lock().unwrap();
            let Some(h) = st.hosted.get(session) else { return };
            if !h.together.on || h.together.watched.contains(person) || !h.guests.contains_key(machine) {
                return;
            }
            h.repo.clone()
        };
        if let Some(why) = self.live_pass_fault(session, repo.as_deref()) {
            log(&format!("{person} goes on and does not write yet: {why}"));
            return;
        }
        let sref = SessionRef { session: session.to_string(), repo };
        if let Some(g) = self.may_use(person, machine, Right::Drive, &sref, util::now_ms())
            && let Err(e) = self.write_let(session, person, *machine, g)
        {
            log(&format!("{person} goes on and does not write: {e:#}"));
        }
    }

    /// What ran out and is given again is not over any more, once its person is in the session.
    fn longer_settle(&self, session: &str, person: &str, machine: &EndpointId) {
        let (repo, guests) = self.longer_guests(session);
        if !guests.iter().any(|(p, ..)| p == person) {
            return;
        }
        let (sref, now) = (SessionRef { session: session.to_string(), repo }, util::now_ms());
        let live: Vec<Right> =
            ALL.into_iter().filter(|r| self.longer_lasts(person, machine, *r, &sref, now).is_some()).collect();
        let who = (session.to_string(), person.to_string());
        let mut st = self.longer.lock().unwrap();
        if let Some(o) = st.over.get_mut(&who) {
            o.rights.retain(|r| !live.contains(r));
            if o.rights.is_empty() {
                st.over.remove(&who);
            }
        }
    }

    /// Who asked to go on and was given it since another way than by the ask (on the session's page, or in Who may do
    /// what): every right they use, or used until it ran out, was given anew after they asked. Their ask is answered, as
    /// their own page takes it to be.
    fn longer_given_since(&self) -> Vec<(Who, i64)> {
        let now = util::now_ms();
        let (asked, over) = {
            let st = self.longer.lock().unwrap();
            (st.asked.clone(), st.over.clone())
        };
        let given = |((session, person), (at, machine)): &(Who, (i64, EndpointId))| {
            let (repo, guests) = self.longer_guests(session);
            let mut rights: Vec<Right> =
                guests.into_iter().filter(|(p, m, _)| p == person && m == machine).flat_map(|(.., r)| r).collect();
            rights.extend(
                over.get(&(session.clone(), person.clone())).into_iter().flat_map(|o| o.rights.iter().copied()),
            );
            let sref = SessionRef { session: session.clone(), repo };
            let anew = |r: &Right| self.longer_lasts(person, machine, *r, &sref, now).is_some_and(|l| l.at > *at);
            !rights.is_empty() && rights.iter().all(anew)
        };
        asked.into_iter().filter(given).map(|(who, (at, _))| (who, at)).collect()
    }

    /// Who asks to go on in a live session here, and since when.
    pub(super) fn longer_waits(&self) -> Vec<(String, String, i64)> {
        let live: Vec<String> = {
            let st = self.joined.lock().unwrap();
            st.hosted.keys().cloned().collect()
        };
        let given = self.longer_given_since();
        let mut st = self.longer.lock().unwrap();
        st.asked.retain(|who, (at, _)| live.contains(&who.0) && !given.iter().any(|(w, t)| w == who && t == at));
        st.over.retain(|(s, _), _| live.contains(s));
        st.asked.iter().map(|((s, p), (at, _))| (s.clone(), p.clone(), *at)).collect()
    }

    /// A guest's computer asks, or the host's says not now.
    pub(super) fn take_longer(&self, peer: EndpointId, who: &str, session: &str, what: &str) {
        let now = util::now_ms();
        if what == "no" {
            // Only the host this computer asked may answer.
            let host = self.live_guest_seat(session).is_some_and(|(origin, ..)| origin == peer);
            let mut st = self.longer.lock().unwrap();
            if let Some((s, _, no)) = st.mine.as_mut()
                && host
                && s == session
            {
                *no = Some(now);
            }
            return;
        }
        let key = (session.to_string(), who.to_string());
        let guest = self
            .joined
            .lock()
            .unwrap()
            .hosted
            .get(session)
            .is_some_and(|h| h.guests.get(&peer).is_some_and(|g| g.person == who));
        {
            let mut st = self.longer.lock().unwrap();
            // Only one who is in it, or whose time in it ran out: anyone else asks to join, as before.
            if !guest && !st.over.get(&key).is_some_and(|o| o.machine == peer) {
                return;
            }
            let q = st.from.entry(peer).or_default();
            q.retain(|t| now - t < 10 * 60_000);
            if q.len() >= PER_TEN_MIN {
                return;
            }
            q.push_back(now);
            st.asked.entry(key).or_insert((now, peer));
        }
        log(&format!("{who} asks to go on in a live session hosted here"));
        self.foryou_poke();
        self.live_changed.notify_waiters();
    }

    /// The host says not now, or lets what ran out rest. The guest who asked is told.
    pub(super) fn longer_no(&self, session: &str, person: &str) -> String {
        let key = (session.to_string(), person.to_string());
        let asked = {
            let mut st = self.longer.lock().unwrap();
            st.over.remove(&key);
            st.asked.remove(&key)
        };
        if let Some((_, m)) = asked {
            self.send_frame(&m, &Frame::Longer { session: session.to_string(), what: "no".into() });
        }
        self.foryou_poke();
        format!("{person}'s access remains unchanged.")
    }

    /// The host lets `person` go on in `session`: one window, which names every right they use there (and those of
    /// theirs that ran out) and until when. Nothing changes until it is answered.
    pub(super) fn longer_on(self: &Arc<Self>, session: &str, person: &str) -> Result<(String, ConfirmStarted)> {
        let label = self.live_run(session).map(|_| self.longer_label(session));
        let Some(label) = label else { bail!("This session is no longer live.") };
        let (repo, guests) = self.longer_guests(session);
        let over = self.longer.lock().unwrap().over.get(&(session.to_string(), person.to_string())).cloned();
        let seat = guests.into_iter().find(|(p, ..)| p == person);
        let machine = match (&seat, &over) {
            (Some((_, m, _)), _) => *m,
            (None, Some(o)) => o.machine,
            _ => bail!("{person} is not in {label} now."),
        };
        let (sref, now) = (SessionRef { session: session.to_string(), repo }, util::now_ms());
        let used = seat.map(|s| s.2).unwrap_or_default();
        let gone = over.as_ref().map(|o| o.rights.clone()).unwrap_or_default();
        let lasts: Vec<(Right, Option<Lasts>)> = ALL
            .into_iter()
            .filter(|r| used.contains(r) || gone.contains(r))
            .map(|r| (r, self.longer_lasts(person, &machine, r, &sref, now)))
            .collect();
        let most = u64::from(self.cfg().grants.max_hours.min(crate::config::MAX_GRANT_HOURS)) * 60;
        let given = lasts.iter().filter_map(|(_, l)| l.map(|l| minutes_of(l.given))).max().unwrap_or_default();
        let minutes = given.max(over.map_or(0, |o| o.minutes)).max(LEAST_MINUTES).min(most.max(1));
        let until = now + super::grants::minutes_ms(minutes);
        let mut plans = Vec::new();
        for (right, l) in &lasts {
            if l.is_none_or(|l| l.until < until - SAME_MS) {
                plans.push((self.longer_plan(session, person, &machine, *right, minutes)?, *right));
            }
        }
        let first = lasts.iter().filter_map(|(_, l)| l.map(|l| l.until)).min();
        if plans.is_empty() {
            bail!("{person} already has access to {label} until {}.", hhmm(first.unwrap_or(until)));
        }
        // With a passkey each right is confirmed on its own, as its proof is of one grant: the first now, and the page
        // offers the next.
        let alone = self.passkey_instead().is_some();
        if alone {
            plans.truncate(1);
        }
        let writes = gone.contains(&Right::Drive);
        let text = self.longer_text(person, &label, until, first.filter(|_| gone.is_empty()), &plans, writes);
        let (s, p) = (session.to_string(), person.to_string());
        let said = format!("Confirm in Huddle's dialog. {person}'s access stays unchanged until you confirm.");
        if alone && let Some((plan, right)) = plans.pop() {
            let then = move |d: &Arc<Daemon>| Ok(d.longer_given(&s, &p, &machine, &[]));
            return Ok((said, self.begin_confirm_giving(text, plan, right, Box::new(then))?));
        }
        let (s2, p2) = (s.clone(), p.clone());
        let c = self.begin_confirm_several(
            text,
            plans,
            Box::new(move |d, plan, right| {
                if d.live_run(&s2).is_none() {
                    bail!("the session is no longer live.");
                }
                d.longer_plan(&s2, &p2, &machine, right, plan.minutes)
            }),
            Box::new(move |d, given| {
                let ids: Vec<String> = given.iter().map(|g| g.id.clone()).collect();
                Ok(d.longer_given(&s, &p, &machine, &ids))
            }),
        )?;
        Ok((said, c))
    }

    /// What gives `person` `right` in `session` for `minutes`, or why it cannot be given: again what an invitation gave
    /// to one who came in by it, else what `huddle grant` would.
    fn longer_plan(
        &self,
        session: &str,
        person: &str,
        machine: &EndpointId,
        right: Right,
        minutes: u64,
    ) -> Result<Plan> {
        // (On a computer whose rights are confirmed with a passkey no invitation is made, and this is not one's way in.)
        if self.key_check(person) != crate::proto::KeyCheck::Verified
            && self.passkey_instead().is_none()
            && let Some(p) = self.invited_plan(session, person, machine, right, minutes)
        {
            return Ok(p);
        }
        let project = self.session_project(person, session);
        self.validate_issue(person, right, Some(session), project.as_deref(), minutes)
    }

    fn longer_text(
        &self,
        person: &str,
        label: &str,
        until: i64,
        ends: Option<i64>,
        plans: &[(Plan, Right)],
        writes: bool,
    ) -> ConfirmText {
        let was = match ends {
            Some(t) => format!("{person}'s access to {label} expires at {}.", hhmm(t)),
            None => format!("{person}'s access to {label} expired."),
        };
        let mut body = format!(
            "{was} Extend {person}'s access for {} from now (until {}):\n\n{}",
            super::grants::duration(plans.first().map_or(0, |(p, _)| p.minutes)),
            hhmm(until),
            self.several_text(plans, until)
        );
        let drives = plans.iter().any(|(_, r)| *r == Right::Drive);
        if writes && !drives {
            body.push_str(&format!("\n\n{person} can also send prompts to Claude again."));
        }
        if drives || writes {
            body.push_str(&format!(
                "\n\n{person}'s prompts go directly to the agent without your review, using your plan and permission \
                 settings: tool calls your settings allow will run automatically."
            ));
        }
        ConfirmText {
            action: format!("Extend {person}'s access to {label}"),
            body,
            command: super::confirm::ON_THE_PAGE.to_string(),
        }
    }

    /// The window was answered and the rights are given: they go on, or come back in as they were.
    fn longer_given(&self, session: &str, person: &str, machine: &EndpointId, ids: &[String]) -> String {
        self.invited_gave(session, person, machine, ids);
        self.longer.lock().unwrap().asked.remove(&(session.to_string(), person.to_string()));
        self.longer_write(session, person, machine);
        self.longer_settle(session, person, machine);
        self.broadcast_view(session);
        self.foryou_poke();
        let (repo, guests) = self.longer_guests(session);
        let sref = SessionRef { session: session.to_string(), repo };
        let until = self.longer_lasts(person, machine, Right::WatchFull, &sref, util::now_ms());
        let until = until.map(|l| format!(" until {}", hhmm(l.until))).unwrap_or_default();
        if guests.iter().any(|(p, ..)| p == person) {
            format!("Extended {person}'s access{until}. You can revoke it anytime.")
        } else {
            format!("{person} can rejoin and stay in the session{until}.")
        }
    }

    fn longer_label(&self, session: &str) -> String {
        self.joined.lock().unwrap().hosted.get(session).map(|h| h.label.clone()).unwrap_or_default()
    }

    // ---- the guest's side ----

    /// This computer's grants from `host` over the session `id` in `repo`: how long the longest that is live lasts, and
    /// when the last one ran out if none is.
    fn longer_held(
        &self,
        host: &str,
        origin: &EndpointId,
        id: &str,
        repo: Option<&str>,
        right: Right,
        now: i64,
    ) -> (Option<Lasts>, Option<i64>, i64) {
        let me = self.key.public();
        let g = self.inner.lock().unwrap();
        let Some(team) = g.team.as_ref() else { return (None, None, 0) };
        let projects = team.projects();
        let entry = team.member(&me).map(|m| m.ts);
        let rows = g.store.grants(&grant::domain(team)).unwrap_or_default();
        let (mut live, mut ended, mut heard) = (None::<Lasts>, None::<i64>, 0);
        for (s, at, reason) in rows {
            let b = &s.body;
            let ours = b.grantee == self.person
                && b.grantor == host
                && b.right == right
                && reason.is_none()
                && b.to.iter().any(|p| p.endpoint == me && Some(p.entry) == entry)
                && match &b.session {
                    Some(x) => x.session == id && x.origin == *origin,
                    None => projects.iter().any(|p| p.id == b.project && p.has(origin) && p.lists(repo)),
                };
            if !ours {
                continue;
            }
            let until = grant::effective_expiry(b, at);
            if now >= until {
                ended = Some(ended.map_or(until, |e: i64| e.max(until)));
                continue;
            }
            heard = heard.max(at);
            if live.is_none_or(|l| l.until < until) {
                live = Some(Lasts { until, given: b.expires_at - b.issued_at, at: b.issued_at });
            }
        }
        (live, if live.is_some() { None } else { ended }, heard)
    }

    /// Whether this computer's own right to watch `session` ran out (and none was given since).
    pub(super) fn longer_mine_ran_out(&self, session: &str) -> bool {
        let Some((origin, host, repo, _)) = self.live_guest_seat(session) else { return false };
        let now = util::now_ms();
        self.longer_held(&host, &origin, session, repo.as_deref(), Right::WatchFull, now).1.is_some()
    }

    /// The guest asks the host to let what runs out go on.
    pub(super) fn longer_ask(&self, session: &str) -> Result<String> {
        let (origin, host, _, _) =
            self.live_guest_seat(session).ok_or_else(|| anyhow!("You are not in this session."))?;
        match self.host_takes(&origin, together::LONGER_FEATURE) {
            HostTakes::Takes => {}
            HostTakes::Old => bail!("{host}'s Huddle is too old for in-app extension requests: ask {host} directly."),
            HostTakes::Away => bail!("Reconnecting to {host}'s machine—try again once connected."),
        }
        if !self.send_frame(&origin, &Frame::Longer { session: session.to_string(), what: "ask".into() }) {
            bail!("Can't reach {host}'s machine right now; request wasn't sent.");
        }
        self.longer.lock().unwrap().mine = Some((session.to_string(), util::now_ms(), None));
        Ok(format!("Asked {host} to extend your access."))
    }

    // ---- both ----

    /// `GET /api/longer`: see `web/longer.rs`.
    pub(super) fn longer_state(&self, id: &str) -> Value {
        let now = util::now_ms();
        let name = |r: &Right| r.as_str();
        if self.live_run(id).is_some() {
            let (repo, guests) = self.longer_guests(id);
            let sref = SessionRef { session: id.to_string(), repo };
            self.longer_waits();
            // The host let one write again another way (the band): that did not run out any more.
            for (person, m, _) in &guests {
                if self.writes_in(id, person) {
                    self.longer_settle(id, person, m);
                }
            }
            let (asked, over) = {
                let st = self.longer.lock().unwrap();
                (st.asked.clone(), st.over.clone())
            };
            let asked = |p: &str| asked.get(&(id.to_string(), p.to_string())).map(|a| a.0);
            let mut out = Vec::new();
            for (person, m, used) in &guests {
                let ends: Vec<(Right, Lasts)> =
                    used.iter().filter_map(|r| self.longer_lasts(person, m, *r, &sref, now).map(|l| (*r, l))).collect();
                let Some((first, l)) = ends.iter().min_by_key(|(_, l)| l.until) else { continue };
                out.push(json!({ "person": person, "here": true, "until": l.until, "soon": l.soon(now),
                    "first": name(first), "asked": asked(person) }));
            }
            for ((s, person), o) in over.iter().filter(|((s, _), _)| s == id) {
                let back = o.rights.iter().all(|r| self.longer_lasts(person, &o.machine, *r, &sref, now).is_some());
                let here = guests.iter().any(|(p, ..)| p == person);
                debug_assert_eq!(s, id);
                out.push(json!({ "person": person, "here": here, "over": o.at, "back": back,
                    "rights": o.rights.iter().map(name).collect::<Vec<_>>(), "asked": asked(person) }));
            }
            return json!({ "guests": out });
        }
        let Some((origin, host, repo, _)) = self.live_guest_seat(id) else { return json!({}) };
        let mut heard = 0;
        let mut one = |r: Right| {
            let (live, ended, at) = self.longer_held(&host, &origin, id, repo.as_deref(), r, now);
            heard = heard.max(at);
            json!({ "until": live.map(|l| l.until), "soon": live.is_some_and(|l| l.soon(now)), "ended": ended })
        };
        let (watch, drive, approve) = (one(Right::WatchFull), one(Right::Drive), one(Right::Approve));
        let mine = {
            let mut st = self.longer.lock().unwrap();
            // Given since it was asked: the ask is answered.
            if st.mine.as_ref().is_some_and(|(_, at, _)| heard > *at) {
                st.mine = None;
            }
            st.mine.clone().filter(|(s, ..)| s == id)
        };
        let takes = match self.host_takes(&origin, together::LONGER_FEATURE) {
            HostTakes::Takes => "yes",
            HostTakes::Old => "old",
            HostTakes::Away => "away",
        };
        json!({ "mine": { "host": host, "watch": watch, "drive": drive, "approve": approve, "takes": takes,
            "asked": mine.as_ref().map(|m| m.1), "no": mine.and_then(|m| m.2) } })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_end_is_said_in_time_and_never_for_most_of_a_short_right() {
        let min = 60_000;
        let l = |given: i64, left: i64| Lasts { until: left * min, given: given * min, at: 0 }.soon(0);
        // An invitation's 8 hours: half an hour before.
        assert!(!l(480, 31));
        assert!(l(480, 30));
        // An hour: a quarter of an hour before.
        assert!(!l(60, 16));
        assert!(l(60, 15));
    }

    use super::super::joined::tests::{World, grant, world};
    use super::super::live::tests::{bob_in, live};

    fn over(w: &World) -> Option<Vec<Right>> {
        let st = w.a.longer.lock().unwrap();
        st.over.get(&(w.id.clone(), "bob".to_string())).map(|o| o.rights.clone())
    }

    fn windows(w: &World) -> std::sync::Arc<crate::locks::Mutex<Vec<String>>> {
        let seen = std::sync::Arc::new(crate::locks::Mutex::new(Vec::new()));
        let s = seen.clone();
        *w.a.fake_dialog.lock().unwrap() = Some(std::sync::Arc::new(move |c: &ConfirmText| {
            s.lock().unwrap().push(c.body.clone());
            super::super::confirm::DialogOutput::Answered { confirm: false, typed: String::new() }
        }));
        seen
    }

    #[tokio::test]
    async fn only_a_right_that_ran_out_is_offered_again_not_one_taken_back() {
        let hour = 3_600_000;
        let w = world();
        let g = grant(&w, "bob");
        live(&w).await;
        bob_in(&w).await;
        // Before its end nothing ran out.
        assert!(!w.a.longer_ran_out(&g, util::now_ms()));
        // Taken back: bob leaves, and nothing offers it again.
        w.a.grant_revoke(Some(g.clone()), None, None, false).unwrap();
        assert!(!w.a.longer_ran_out(&g, util::now_ms() + 2 * hour));
        assert_eq!(over(&w), None);
        assert!(w.a.longer_on(&w.id, "bob").unwrap_err().to_string().contains("is not in"));

        let w = world();
        grant(&w, "bob");
        live(&w).await;
        bob_in(&w).await;
        w.a.joined_tick(util::now_ms() + 2 * hour);
        assert!(!w.a.hosted_has_guests(&w.id));
        assert_eq!(over(&w), Some(vec![Right::WatchFull]));
        // The host lets it rest: it is not offered any more, and an ask of theirs then is one to join, as before.
        w.a.longer_no(&w.id, "bob");
        assert_eq!(over(&w), None);
        w.a.take_longer(w.b.key.public(), "bob", &w.id, "ask");
        assert!(w.a.longer_waits().is_empty());
    }

    #[tokio::test]
    async fn an_ask_is_taken_from_a_guest_alone_gives_nothing_and_is_counted() {
        let w = world();
        grant(&w, "bob");
        live(&w).await;
        w.a.take_longer(w.b.key.public(), "bob", &w.id, "ask");
        assert!(w.a.longer_waits().is_empty(), "not in it yet");
        bob_in(&w).await;
        w.a.take_longer(w.air.public(), "carol", &w.id, "ask");
        assert!(w.a.longer_waits().is_empty(), "carol is not in it");
        let before = held(&w);
        for _ in 0..PER_TEN_MIN {
            w.a.take_longer(w.b.key.public(), "bob", &w.id, "ask");
            assert_eq!(w.a.longer_waits().len(), 1);
            w.a.longer_no(&w.id, "bob");
        }
        w.a.take_longer(w.b.key.public(), "bob", &w.id, "ask");
        assert!(w.a.longer_waits().is_empty(), "no more in these ten minutes");
        assert_eq!(held(&w), before);
    }

    /// How many grants alice's store holds.
    fn held(w: &World) -> usize {
        let domain = grant::domain(&w.a.team_state().unwrap());
        w.a.inner.lock().unwrap().store.grants(&domain).unwrap().len()
    }

    #[tokio::test]
    async fn an_ask_is_answered_by_the_right_given_anew_in_any_way() {
        let w = world();
        grant(&w, "bob");
        live(&w).await;
        bob_in(&w).await;
        std::thread::sleep(std::time::Duration::from_millis(5));
        w.a.take_longer(w.b.key.public(), "bob", &w.id, "ask");
        assert_eq!(w.a.longer_waits().len(), 1);
        std::thread::sleep(std::time::Duration::from_millis(5));
        // Not by the ask: as from Who may do what, or the session's page.
        grant(&w, "bob");
        assert!(w.a.longer_waits().is_empty());
    }

    #[tokio::test]
    async fn going_on_names_only_what_they_use_and_nothing_changes_unless_confirmed() {
        let w = world();
        let g = grant(&w, "bob");
        live(&w).await;
        bob_in(&w).await;
        let seen = windows(&w);
        w.a.joined_tick(util::now_ms() + 2 * 3_600_000);
        // (As if it had been given for four hours: the one hour of the fixture has not gone by on the clock.)
        w.a.longer.lock().unwrap().over.values_mut().for_each(|o| o.minutes = 240);
        let (_, c) = w.a.longer_on(&w.id, "bob").unwrap();
        w.a.confirm_wait(&c.ticket, 10).await.unwrap();
        let body = seen.lock().unwrap().last().unwrap().clone();
        assert!(
            body.contains("Watch in full") && !body.contains("Drive:") && !body.contains("Approve commands:"),
            "{body}"
        );
        assert_eq!(held(&w), 1, "only {g}");
        assert!(w.a.longer_on(&w.id, "carol").is_err());
    }
}
