//! Pointing at a line, and following a person's view (DESIGN.md moment 2; docs/together.md, "Pointing" and
//! "Following").
//!
//! - **Pointing.** In a session someone hosts and others are in (live, or shared in place), a person points at a line
//!   (of the Turn view, a file, or the agent's answer) and says in a few words why. The host's computer is the hub: a
//!   guest's computer sends the point there, the host's checks that the pointer is in the session now and passes it on
//!   to everyone else in it. One point per person per session: a new one takes the old one's place. It fades when the
//!   next turn of the session ends (the host's computer sees the session busy, then idle), when its person leaves, or
//!   when they take it back. Points are in memory only; a guest's computer that holds none asks the host's again.
//!   Nothing of a point reaches an agent: "Put in my prompt" only fills the page's box.
//! - **Following.** A person follows another's view: their page goes where the other's goes (session, turn, file) until
//!   they scroll or click themselves. The followed person's computer is told, and its page says so; it sends where its
//!   page is only while someone follows it, and only a session the follower is in (otherwise "somewhere you cannot
//!   see", nothing more). The follower's computer takes a place only in a session it is in itself.
//!
//! Frames go only on links that announced `together::POINT_FEATURE`. The lock is a leaf.

use super::{Daemon, log, together::refused};
use crate::together::{self, Act, Frame, Pointed, Where};
use crate::util;
use hyper::body::Bytes;
use iroh::EndpointId;
use serde_json::{Value, json};
use std::collections::{BTreeMap, HashMap};
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::mpsc;

/// The page's path: `GET ?session=` (the points of a session and who follows whom), `POST` (point, take back,
/// follow, where the page is).
pub(super) const PATH: &str = "/api/point";
/// Points taken from one computer in 10 s, at most; more are dropped (a choice: a person points a few times a minute).
const POINTS_PER_10S: usize = 12;
/// Where-frames taken from one computer in a second, at most (a choice: a page moves a few times a second at most).
const WHERE_PER_SEC: usize = 8;
/// How often the host's computer looks whether a session's turn ended, and a guest's whether it is still in it.
const TICK_MS: u64 = 400;
/// A guest's computer asks the host's for the points again at most this often (after a restart).
const WANT_GAP_MS: i64 = 3000;

/// One point as this computer holds it.
#[derive(Clone, Debug)]
struct Pt {
    p: Pointed,
    /// Host: how many of the session's turns had ended when the point came (None: not known yet). It fades once one
    /// more has: counted, never sampled, so a turn shorter than a tick still counts.
    ended_at: Option<u64>,
}

/// Pointing and following. A leaf lock.
#[derive(Default)]
pub(super) struct State {
    /// By session.
    points: HashMap<String, Vec<Pt>>,
    feeds: Vec<mpsc::Sender<Bytes>>,
    /// Frames taken from each computer: points in the last 10 s, wheres in the second now.
    rate: HashMap<EndpointId, (i64, usize, i64, usize)>,
    /// Follower side: who this person follows, since when, and where their view is (from their computer).
    following: Option<(String, i64)>,
    there: Option<Where>,
    /// Followed side: who follows this person (with their computer), and where this person's page is.
    followers: BTreeMap<String, EndpointId>,
    here: Option<Where>,
    /// What was last sent to each follower.
    sent: HashMap<String, Where>,
    /// When the points of a session were last asked for.
    wanted: HashMap<String, i64>,
    ticking: bool,
}

/// Who a session's people are, as this computer knows them now.
/// A teammate's point as the add-on's band says it (`point_band`).
#[cfg_attr(not(unix), allow(dead_code))] // read only by the add-on's band, on the Unix-only socket
pub(super) struct BandPoint {
    pub id: String,
    /// "alice points at retry.py line 11: this return runs after the last sleep"
    pub head: String,
    /// "11      return call()", or empty when the line is not known here
    pub code: String,
    /// what "put in my prompt" writes: "retry.py line 11 (return call()): "
    pub lead: String,
    at_ms: i64,
}

struct Room {
    host: String,
    /// The host's computer, when this one is a guest's.
    origin: Option<EndpointId>,
    /// Host side: everyone in it but the host, with their computer.
    members: BTreeMap<String, EndpointId>,
    /// Guest side: who the host says looks at it too.
    also: Vec<String>,
}

fn now() -> i64 {
    util::now_ms()
}

impl Daemon {
    /// The session `id` as this computer is in it now: as its host (hosted live or in place, or followed through a
    /// knock), or as a guest of it (joined, or looking at it).
    fn point_room(&self, id: &str) -> Option<Room> {
        if id.is_empty() {
            return None;
        }
        let (follows, looking, also) = self.together_room_of(id);
        let hosted: Option<BTreeMap<String, EndpointId>> = {
            let j = self.joined.lock().unwrap();
            j.hosted.get(id).map(|h| h.guests.iter().map(|(m, g)| (g.person.clone(), *m)).collect())
        };
        let mine = hosted.is_some() || !follows.is_empty() || self.my_sessions().iter().any(|s| s.1 == id);
        if mine {
            let mut members = hosted.unwrap_or_default();
            for (p, m) in follows {
                members.entry(p).or_insert(m);
            }
            members.remove(self.person.get());
            return Some(Room { host: self.person.clone(), origin: None, members, also: Vec::new() });
        }
        let guest = {
            let j = self.joined.lock().unwrap();
            j.as_guest
                .as_ref()
                .filter(|g| g.session == id)
                .map(|g| (g.host.clone(), g.origin, g.view.as_ref().map(|v| v.guests.clone()).unwrap_or_default()))
        };
        if let Some((host, origin, guests)) = guest {
            // The other guests, as the host's computer last told this one (the join's view), and those in its room.
            let mut also = also;
            for g in guests {
                if !also.contains(&g) {
                    also.push(g);
                }
            }
            return Some(Room { host, origin: Some(origin), members: BTreeMap::new(), also });
        }
        let (host, _, origin) = looking?;
        Some(Room { host, origin, members: BTreeMap::new(), also })
    }

    /// The session this person is in now: the one they look at or joined, else their newest hosted one with someone in it.
    fn point_default_session(&self) -> Option<String> {
        let g = self.joined.lock().unwrap().as_guest.as_ref().map(|g| g.session.clone());
        if g.is_some() {
            return g;
        }
        let (_, l, _) = self.together_room_of("");
        if let Some((_, s, _)) = l {
            return Some(s);
        }
        let hosted: Vec<String> = {
            let j = self.joined.lock().unwrap();
            let mut v: Vec<(&String, i64)> =
                j.hosted.iter().filter(|(_, h)| !h.guests.is_empty()).map(|(id, h)| (id, h.since)).collect();
            v.sort_by_key(|x| -x.1);
            v.into_iter().map(|x| x.0.clone()).collect()
        };
        hosted
            .into_iter()
            .next()
            .or_else(|| self.my_sessions().into_iter().map(|s| s.1).find(|s| self.point_room(s).is_some()))
    }

    fn point_send(&self, peer: &EndpointId, f: &Frame) -> bool {
        self.net().is_some_and(|n| n.peer_has(peer, together::POINT_FEATURE)) && self.send_frame(peer, f)
    }

    /// The others in the room whose Huddle is too old to see points.
    fn point_old(&self, r: &Room) -> Vec<String> {
        let Some(net) = self.net() else { return Vec::new() };
        let mut old = Vec::new();
        if let Some(o) = r.origin {
            if !net.peer_has(&o, together::POINT_FEATURE) {
                old.push(r.host.clone());
            }
            // The other guests: the host's computer passes a point on only to a computer that takes it.
            for p in r.also.iter().filter(|p| **p != self.person && **p != r.host) {
                if self.takes_points(p) == Some(false) {
                    old.push(p.clone());
                }
            }
        } else {
            for (p, m) in &r.members {
                if !net.peer_has(m, together::POINT_FEATURE) {
                    old.push(p.clone());
                }
            }
        }
        old
    }

    /// To this person's pages.
    fn point_push(&self, v: Value) {
        let mut line = serde_json::to_vec(&v).expect("json");
        line.push(b'\n');
        let b = Bytes::from(line);
        let mut s = self.point.lock().unwrap();
        s.feeds.retain(|tx| !tx.is_closed());
        for tx in &s.feeds {
            let _ = tx.try_send(b.clone());
        }
    }

    /// The page's stream: points and following as they change.
    pub(super) fn point_feed(&self, tx: mpsc::Sender<Bytes>) {
        self.point.lock().unwrap().feeds.push(tx);
    }

    fn point_changed(&self, session: &str) {
        self.point_push(json!({ "k": "point", "session": session }));
        self.together_poke();
    }

    fn point_value(p: &Pointed) -> Value {
        json!({ "id": p.id, "session": p.session, "who": p.who, "place": p.place, "file": p.file, "line": p.line,
                "text": p.text, "turn": p.turn, "words": p.words, "at": p.at })
    }

    /// The points shown in `session` now (for the band and the strip too).
    pub(super) fn points_in(&self, session: &str) -> Vec<Pointed> {
        self.point
            .lock()
            .unwrap()
            .points
            .get(session)
            .map(|v| v.iter().map(|p| p.p.clone()).collect())
            .unwrap_or_default()
    }

    fn ensure_tick(self: &Arc<Self>) {
        let start = {
            let mut s = self.point.lock().unwrap();
            !std::mem::replace(&mut s.ticking, true)
        };
        if start {
            let d = self.clone();
            tokio::spawn(async move {
                loop {
                    tokio::time::sleep(Duration::from_millis(TICK_MS)).await;
                    if !d.point_tick() {
                        d.point.lock().unwrap().ticking = false;
                        break;
                    }
                }
            });
        }
    }

    /// Whether the session `id` hosted here is in a turn.
    /// How many turns of the session `id` hosted here have ended: a live session's, else one shared in place (its
    /// hooks). None: not hosted here.
    fn point_turns_ended(&self, id: &str) -> Option<u64> {
        if let Some(n) = self.live_turns_ended(id) {
            return Some(n);
        }
        self.joined.lock().unwrap().hosted.get(id).map(|h| h.turns_ended)
    }

    /// One look: a point whose next turn ended fades, a point whose person left goes, a session this computer is no
    /// longer in holds none. False when nothing is left to look at.
    fn point_tick(&self) -> bool {
        let sessions: Vec<String> = self.point.lock().unwrap().points.keys().cloned().collect();
        for s in sessions {
            let Some(r) = self.point_room(&s) else {
                self.point.lock().unwrap().points.remove(&s);
                self.point_changed(&s);
                continue;
            };
            if r.origin.is_some() {
                continue;
            }
            let ended = self.point_turns_ended(&s);
            let gone: Vec<Pointed> = {
                let mut st = self.point.lock().unwrap();
                let Some(v) = st.points.get_mut(&s) else { continue };
                let mut gone = Vec::new();
                v.retain_mut(|p| {
                    let here = p.p.who == r.host || r.members.contains_key(&p.p.who);
                    if p.ended_at.is_none() {
                        p.ended_at = ended;
                    }
                    let faded = matches!((p.ended_at, ended), (Some(a), Some(b)) if b > a);
                    if !here || faded {
                        gone.push(p.p.clone());
                    }
                    here && !faded
                });
                if v.is_empty() {
                    st.points.remove(&s);
                }
                gone
            };
            for p in &gone {
                let left = p.who != r.host && !r.members.contains_key(&p.who);
                log(&format!("point: {}'s point in {} {}", p.who, s, if left { "goes: they left" } else { "fades" }));
                let f = Frame::Unpoint { session: s.clone(), id: p.id.clone() };
                for m in r.members.values() {
                    self.point_send(m, &f);
                }
            }
            if !gone.is_empty() {
                self.point_changed(&s);
            }
        }
        let s = self.point.lock().unwrap();
        !s.points.is_empty()
    }

    /// Keeps `p` (one per person per session), as host or guest. Returns the id it took the place of.
    fn point_keep(&self, p: Pointed, ended_at: Option<u64>) -> Option<String> {
        let mut st = self.point.lock().unwrap();
        let v = st.points.entry(p.session.clone()).or_default();
        let old = v.iter().position(|x| x.p.who == p.who).map(|i| v.remove(i).p.id);
        v.push(Pt { p, ended_at });
        old
    }

    fn rate_ok(&self, peer: &EndpointId, point: bool) -> bool {
        let t = now();
        let mut st = self.point.lock().unwrap();
        let e = st.rate.entry(*peer).or_insert((t, 0, t / 1000, 0));
        if point {
            if t - e.0 > 10_000 {
                e.0 = t;
                e.1 = 0;
            }
            e.1 += 1;
            e.1 <= POINTS_PER_10S
        } else {
            if e.2 != t / 1000 {
                e.2 = t / 1000;
                e.3 = 0;
            }
            e.3 += 1;
            e.3 <= WHERE_PER_SEC
        }
    }

    // ---- acts (the page, the add-on, `huddle point`) ----

    pub(super) fn point_act(self: &Arc<Self>, a: Act) -> Value {
        match a {
            Act::Point { session, place, file, line, text, turn, words } => {
                self.act_point(&session, &place, &file, line, &text, turn, &words)
            }
            Act::Unpoint { session } => self.act_unpoint(&session),
            Act::Follow { who } => self.act_follow(&who),
            _ => refused("bad_request", "Huddle cannot read this."),
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn act_point(
        self: &Arc<Self>,
        session: &str,
        place: &str,
        file: &str,
        line: u32,
        text: &str,
        turn: i64,
        words: &str,
    ) -> Value {
        let session =
            if session.is_empty() { self.point_default_session().unwrap_or_default() } else { session.into() };
        let Some(r) = self.point_room(&session) else {
            return refused("no_session", "You are in no session with someone else now: there is nobody to point to.");
        };
        if r.origin.is_none() && r.members.is_empty() {
            return refused("alone", "Nobody else is in this session now: there is nobody to point to.");
        }
        let place = if place.is_empty() { "file" } else { place };
        let p = Pointed {
            id: ulid::Ulid::generate().to_string(),
            session: session.clone(),
            who: self.person.clone(),
            place: place.into(),
            file: file.into(),
            line,
            text: text.into(),
            turn,
            words: words.into(),
            at: now(),
        };
        let Some(Frame::Point(p)) = Frame::Point(p).tidy(now()) else {
            return refused("bad_request", "Huddle cannot point at that.");
        };
        if p.line == 0 && p.text.is_empty() {
            return refused("bad_request", "Say which line: a file and its line, as retry.py:11.");
        }
        let f = Frame::Point(p.clone());
        let mut reached = Vec::new();
        let ended = if r.origin.is_none() { self.point_turns_ended(&session) } else { None };
        let old = self.point_keep(p.clone(), ended);
        match r.origin {
            Some(o) => {
                if self.point_send(&o, &f) {
                    reached.push(r.host.clone());
                    reached.extend(r.also.iter().filter(|x| **x != self.person).cloned());
                }
            }
            None => {
                if let Some(id) = &old {
                    let u = Frame::Unpoint { session: session.clone(), id: id.clone() };
                    for m in r.members.values() {
                        self.point_send(m, &u);
                    }
                }
                for (who, m) in &r.members {
                    if self.point_send(m, &f) {
                        reached.push(who.clone());
                    }
                }
            }
        }
        self.ensure_tick();
        self.point_changed(&session);
        log(&format!("point: {} points in {} ({} line {})", p.who, session, p.place, p.line));
        let old = self.point_old(&r);
        let at = if p.file.is_empty() { format!("line {}", p.line) } else { format!("{} line {}", p.file, p.line) };
        let words = if reached.is_empty() {
            format!("You point at {at}, but nobody in the session can see it now.")
        } else {
            format!(
                "You point at {at}. {} {} it; it fades when the next turn ends.",
                and_list(&reached),
                if reached.len() == 1 { "sees" } else { "see" }
            )
        };
        json!({ "ok": true, "words": words, "id": p.id, "seen_by": reached, "old": old })
    }

    fn act_unpoint(&self, session: &str) -> Value {
        let mine: Vec<(String, String)> = {
            let st = self.point.lock().unwrap();
            st.points
                .iter()
                .filter(|(s, _)| session.is_empty() || *s == session)
                .flat_map(|(s, v)| v.iter().filter(|p| p.p.who == self.person).map(|p| (s.clone(), p.p.id.clone())))
                .collect()
        };
        if mine.is_empty() {
            return refused("not_found", "You point at nothing now.");
        }
        for (s, id) in mine {
            self.point_drop(&s, &id);
            let f = Frame::Unpoint { session: s.clone(), id };
            if let Some(r) = self.point_room(&s) {
                match r.origin {
                    Some(o) => {
                        self.point_send(&o, &f);
                    }
                    None => {
                        for m in r.members.values() {
                            self.point_send(m, &f);
                        }
                    }
                }
            }
            self.point_changed(&s);
        }
        json!({ "ok": true, "words": "You took your point back." })
    }

    fn point_drop(&self, session: &str, id: &str) -> Option<Pointed> {
        let mut st = self.point.lock().unwrap();
        let v = st.points.get_mut(session)?;
        let i = v.iter().position(|p| p.p.id == id)?;
        let p = v.remove(i).p;
        if v.is_empty() {
            st.points.remove(session);
        }
        Some(p)
    }

    fn act_follow(self: &Arc<Self>, who: &str) -> Value {
        let who = util::slug(who);
        let before = self.point.lock().unwrap().following.clone();
        if who.is_empty() {
            let Some((b, _)) = before else { return refused("not_found", "You follow nobody now.") };
            self.point.lock().unwrap().following = None;
            self.point.lock().unwrap().there = None;
            self.send_to_person_point(&b, &Frame::Follow { on: false });
            self.point_push(json!({ "k": "point", "follow": true }));
            return json!({ "ok": true, "words": format!("You stopped following {b}.") });
        }
        let who = match self.teammate(&who) {
            Ok(w) => w,
            Err(e) => return refused("unknown_person", format!("{e:#}")),
        };
        if let Some((b, _)) = before.filter(|(b, _)| *b != who) {
            self.send_to_person_point(&b, &Frame::Follow { on: false });
        }
        let n = self.send_to_person_point(&who, &Frame::Follow { on: true });
        if n == 0 {
            let old = self.takes_points(&who) == Some(false);
            return refused(
                if old { "old" } else { "offline" },
                if old {
                    format!("{who}'s Huddle is too old to be followed.")
                } else {
                    format!("{who} is offline: there is no view to follow.")
                },
            );
        }
        {
            let mut st = self.point.lock().unwrap();
            st.following = Some((who.clone(), now()));
            st.there = None;
        }
        self.point_push(json!({ "k": "point", "follow": true }));
        log(&format!("point: {} follows {who}'s view", self.person));
        json!({ "ok": true, "words": format!("You follow {who}: where {who} goes on Huddle's page, yours goes, until you scroll or click.") })
    }

    fn send_to_person_point(&self, person: &str, f: &Frame) -> usize {
        self.machines_of(person).iter().filter(|m| self.point_send(m, f)).count()
    }

    /// Some(false): a computer of theirs said what it takes, and none takes points.
    fn takes_points(&self, person: &str) -> Option<bool> {
        let net = self.net()?;
        let remotes = net.remotes();
        let said: Vec<bool> = self
            .machines_of(person)
            .iter()
            .filter(|m| remotes.contains_key(*m))
            .map(|m| net.peer_has(m, together::POINT_FEATURE))
            .collect();
        if said.is_empty() { None } else { Some(said.iter().any(|b| *b)) }
    }

    /// Where this person's page is now (the page says so while someone follows it): to each follower, what they may see.
    fn point_here(&self, w: Where) {
        let followers: Vec<(String, EndpointId)> = {
            let mut st = self.point.lock().unwrap();
            st.here = Some(w);
            st.followers.iter().map(|(p, m)| (p.clone(), *m)).collect()
        };
        for (p, m) in followers {
            self.where_to(&p, &m);
        }
    }

    /// What `follower` may see of where this person's page is: the place in a session they are in, or nothing.
    fn where_for(&self, follower: &str) -> Where {
        let here = self.point.lock().unwrap().here.clone().unwrap_or_default();
        let Some(r) = self.point_room(&here.session) else { return Where::default() };
        let sees = r.host == follower || r.members.contains_key(follower) || r.also.iter().any(|a| a == follower);
        if sees && here.can { here } else { Where::default() }
    }

    fn where_to(&self, follower: &str, m: &EndpointId) {
        let w = self.where_for(follower);
        let same = self.point.lock().unwrap().sent.get(follower) == Some(&w);
        if !same && self.point_send(m, &Frame::Where(w.clone())) {
            self.point.lock().unwrap().sent.insert(follower.into(), w);
        }
    }

    /// A teammate's computer that takes these frames is linked again: it is told what it follows, and a guest's
    /// computer asks its host's for the points it missed.
    pub(super) fn point_link_up(&self, peer: &EndpointId, who: &str) {
        // Each side says, on each link-up, whether it follows the other's person: a Huddle that restarted has
        // forgotten whom it followed, and its "no" ends what the other side still believed.
        let following = self.point.lock().unwrap().following.clone();
        let on = following.as_ref().is_some_and(|(f, _)| f == who);
        self.point_send(peer, &Frame::Follow { on });
        let sessions: Vec<String> = {
            let j = self.joined.lock().unwrap();
            j.as_guest.as_ref().filter(|g| g.origin == *peer).map(|g| g.session.clone()).into_iter().collect()
        };
        for s in sessions {
            self.point.lock().unwrap().wanted.insert(s.clone(), now());
            self.point_send(peer, &Frame::PointsWant { session: s });
        }
    }

    // ---- frames from teammates' computers ----

    pub(super) fn take_point(self: &Arc<Self>, peer: EndpointId, who: &str, f: Frame) {
        match f {
            Frame::Point(p) => {
                if !self.rate_ok(&peer, true) {
                    return;
                }
                let Some(r) = self.point_room(&p.session) else { return };
                match r.origin {
                    // As the host: from a person in the session, about themself; passed on to the others there.
                    None => {
                        if p.who != who || r.members.get(who) != Some(&peer) {
                            log(&format!(
                                "point: a point from {} that is not theirs to make here: ignored",
                                peer.fmt_short()
                            ));
                            return;
                        }
                        let ended = self.point_turns_ended(&p.session);
                        let old = self.point_keep(p.clone(), ended);
                        let f = Frame::Point(p.clone());
                        for (m_who, m) in &r.members {
                            if m_who == who {
                                continue;
                            }
                            if let Some(id) = &old {
                                self.point_send(m, &Frame::Unpoint { session: p.session.clone(), id: id.clone() });
                            }
                            self.point_send(m, &f);
                        }
                        self.ensure_tick();
                        self.point_changed(&p.session);
                    }
                    // As a guest: only from the host's computer of this session.
                    Some(o) => {
                        if o != peer || who != r.host || p.who == self.person {
                            return;
                        }
                        self.point_keep(p.clone(), None);
                        self.ensure_tick();
                        self.point_changed(&p.session);
                    }
                }
            }
            Frame::Unpoint { session, id } => {
                let Some(r) = self.point_room(&session) else { return };
                let ok = match r.origin {
                    Some(o) => o == peer,
                    None => {
                        r.members.get(who) == Some(&peer)
                            && self.points_in(&session).iter().any(|p| p.id == id && p.who == who)
                    }
                };
                if !ok {
                    return;
                }
                if self.point_drop(&session, &id).is_some() {
                    if r.origin.is_none() {
                        let f = Frame::Unpoint { session: session.clone(), id };
                        for (m_who, m) in &r.members {
                            if m_who != who {
                                self.point_send(m, &f);
                            }
                        }
                    }
                    self.point_changed(&session);
                }
            }
            Frame::PointsWant { session } => {
                let Some(r) = self.point_room(&session) else { return };
                if r.origin.is_some() || r.members.get(who) != Some(&peer) {
                    return;
                }
                for p in self.points_in(&session) {
                    if p.who != who {
                        self.point_send(&peer, &Frame::Point(p));
                    }
                }
            }
            Frame::Follow { on } => {
                let changed = {
                    let mut st = self.point.lock().unwrap();
                    st.sent.remove(who);
                    if on {
                        st.followers.insert(who.into(), peer) != Some(peer)
                    } else {
                        st.followers.remove(who).is_some()
                    }
                };
                if on {
                    self.where_to(who, &peer);
                }
                if changed {
                    log(&format!(
                        "point: {who} {} this person's view",
                        if on { "follows" } else { "no longer follows" }
                    ));
                    self.point_push(json!({ "k": "point", "follow": true }));
                }
            }
            Frame::Where(w) => {
                let ok = self.point.lock().unwrap().following.as_ref().is_some_and(|(f, _)| f == who);
                if !ok || !self.rate_ok(&peer, false) {
                    return;
                }
                // Only a place in a session this computer is in.
                let w = if w.can && self.point_room(&w.session).is_some() { w } else { Where::default() };
                self.point.lock().unwrap().there = Some(w.clone());
                self.point_push(json!({ "k": "point", "follow": true, "where": where_value(&w), "who": who }));
            }
            _ => {}
        }
    }

    // ---- the page ----

    /// `GET /api/point?session=`: the points of a session, and who follows whom.
    pub(super) fn point_get(&self, session: &str) -> Value {
        let (following, there, followers) = {
            let st = self.point.lock().unwrap();
            (st.following.clone(), st.there.clone(), st.followers.keys().cloned().collect::<Vec<_>>())
        };
        let follow = json!({
            "following": following.as_ref().map(|f| f.0.clone()), "since": following.map(|f| f.1),
            "where": there.as_ref().map(where_value), "followers": followers,
        });
        let Some(r) = self.point_room(session) else {
            return json!({ "in": false, "points": [], "follow": follow });
        };
        // A guest's computer that holds no point of this session asks the host's (after a restart of either).
        if let Some(o) = r.origin {
            let ask = {
                let mut st = self.point.lock().unwrap();
                let none = !st.points.contains_key(session);
                let last = st.wanted.get(session).copied().unwrap_or(0);
                let ask = none && now() - last > WANT_GAP_MS;
                if ask {
                    st.wanted.insert(session.into(), now());
                }
                ask
            };
            if ask {
                self.point_send(&o, &Frame::PointsWant { session: session.into() });
            }
        }
        let mut points: Vec<Value> = self.points_in(session).iter().map(Self::point_value).collect();
        // The host reads the line pointed at from its own checkout when a terminal named only the file and line.
        if r.origin.is_none() {
            for p in &mut points {
                if p["text"].as_str().is_some_and(str::is_empty) {
                    let file = p["file"].as_str().unwrap_or("").to_string();
                    let line = p["line"].as_u64().unwrap_or(0) as u32;
                    if let Some(t) = self.point_read_line(session, &file, line) {
                        p["text"] = json!(t);
                        p["read"] = json!(true);
                    }
                }
            }
        }
        let old = self.point_old(&r);
        json!({ "in": true, "me": self.person, "host": r.host, "points": points, "old": old, "follow": follow })
    }

    /// The line `line` of `file` in the folder the session `id` runs in, on this computer, when it is inside it.
    pub(super) fn point_read_line(&self, id: &str, file: &str, line: u32) -> Option<String> {
        if file.is_empty() || line == 0 || file.contains("..") || file.starts_with('/') {
            return None;
        }
        let folder = self.session_folder(id)?;
        let path = std::path::Path::new(&folder).join(file);
        let real = path.canonicalize().ok()?;
        if !real.starts_with(std::path::Path::new(&folder).canonicalize().ok()?) {
            return None;
        }
        let meta = std::fs::metadata(&real).ok()?;
        if !meta.is_file() || meta.len() > 4 << 20 {
            return None;
        }
        let text = std::fs::read_to_string(&real).ok()?;
        let l = text.lines().nth(line as usize - 1)?;
        Some(together::plain_line(l, together::MAX_POINT_TEXT))
    }

    /// For the add-on's band (band.rs): the points in `session` that the band shows, as words. A teammate's newest
    /// point first (line 2, its line of code from this computer's checkout when the session runs here), then this
    /// person's own (line 3).
    #[cfg_attr(not(unix), allow(dead_code))]
    pub(super) fn point_band(&self, session: &str) -> (Option<BandPoint>, Option<String>) {
        let mut theirs: Option<BandPoint> = None;
        let mut mine = None;
        for p in self.points_in(session) {
            let at = if p.file.is_empty() { format!("line {}", p.line) } else { format!("{} line {}", p.file, p.line) };
            if p.who == self.person {
                mine = Some(format!("You point at {at}. It fades when the next turn ends."));
                continue;
            }
            if theirs.as_ref().is_some_and(|t| t.at_ms >= p.at) {
                continue;
            }
            let text = if p.text.is_empty() {
                self.point_read_line(session, &p.file, p.line).unwrap_or_default()
            } else {
                p.text.clone()
            };
            let head = if p.words.is_empty() {
                format!("{} points at {at}", p.who)
            } else {
                format!("{} points at {at}: {}", p.who, p.words)
            };
            let code = if text.is_empty() { String::new() } else { format!("{:<8}{}", p.line, text.trim_end()) };
            let lead = format!(
                "{}line {}{}: ",
                if p.file.is_empty() { String::new() } else { format!("{} ", p.file) },
                p.line,
                if text.trim().is_empty() { String::new() } else { format!(" ({})", text.trim()) }
            );
            theirs = Some(BandPoint { id: p.id.clone(), head, code, lead, at_ms: p.at });
        }
        (theirs, mine)
    }

    /// The folder the session `id` runs in on this computer.
    fn session_folder(&self, id: &str) -> Option<String> {
        let g = self.inner.lock().unwrap();
        g.live
            .iter()
            .find(|(key, _)| g.store.activity_session_of(key).ok().flatten().as_deref() == Some(id))
            .map(|(_, l)| l.reg.cwd.clone())
    }

    /// `POST /api/point`: `{op: point|unpoint|follow|here, ...}`.
    pub(super) fn point_post(self: &Arc<Self>, body: &[u8]) -> Value {
        let Ok(v) = serde_json::from_slice::<Value>(body) else {
            return refused("bad_request", "Huddle cannot read this.");
        };
        let s = |k: &str| v[k].as_str().unwrap_or("").to_string();
        match v["op"].as_str().unwrap_or("") {
            "point" => self.act_point(
                &s("session"),
                &s("place"),
                &s("file"),
                v["line"].as_u64().unwrap_or(0).min(u32::MAX as u64) as u32,
                &s("text"),
                v["turn"].as_i64().unwrap_or(0),
                &s("words"),
            ),
            "unpoint" => self.act_unpoint(&s("session")),
            "follow" => self.act_follow(&s("who")),
            "here" => {
                let w = Where {
                    can: !s("session").is_empty(),
                    session: s("session"),
                    level: s("level"),
                    turn: v["turn"].as_i64().unwrap_or(0),
                    file: s("file"),
                };
                let w = match Frame::Where(w).tidy(now()) {
                    Some(Frame::Where(w)) => w,
                    _ => Where::default(),
                };
                self.point_here(w);
                json!({ "ok": true })
            }
            _ => refused("bad_request", "Huddle cannot read this."),
        }
    }
}

fn where_value(w: &Where) -> Value {
    json!({ "can": w.can, "session": w.session, "level": w.level, "turn": w.turn, "file": w.file })
}

fn and_list(names: &[String]) -> String {
    match names {
        [] => String::new(),
        [a] => a.clone(),
        [rest @ .., last] => format!("{} and {last}", rest.join(", ")),
    }
}
