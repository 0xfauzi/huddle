//! Writing together in a live session (DESIGN.md moment 3, step 11; the text itself is `together_text`).
//!
//! Every person in a live session has a box. Its writer may show its words to the others in the session as they are
//! typed ("Show the words") or let them type in it too ("Write together"); off by default. The host's computer is
//! the hub: a writer's computer sends its changes there, the host's passes each on, numbered, to everyone in the
//! session now, and a computer that missed one asks for the whole box. A box nobody is shown never leaves the page it
//! is typed in. Boxes are in memory only: never written to disk, never logged (the debug build's frame log leaves
//! their frames out, `net::tap`), never given to an agent: only the driver's own send does that, from the page.
//!
//! The page: `GET /api/writing?session=` (the boxes shown in it, who sees what), `POST /api/writing` (changes, the
//! cursor, Show and Write together), and `{"k":"writing", ...}` on the event stream as changes come.

use super::{Daemon, util};
use crate::together::Frame;
use crate::together_text::{Caret, Carets, Doc, Op, TextFrame, Whole};
use hyper::body::Bytes;
use iroh::EndpointId;
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::mpsc;

/// Changes sent to the host and not seen back go again after this long (a choice).
const RESEND_MS: i64 = 1200;
/// A cursor nobody moved for this long is no longer drawn (a choice).
const CARET_TTL_MS: i64 = 30_000;
/// A page's request body, at most: a whole box when its words are first shown (`MAX_CHARS` characters in JSON).
pub(super) const MAX_BODY: usize = 1 << 20;
/// Frames about boxes taken from one guest's computer in a second, at most; more are dropped (a choice: fast typing
/// is about 15 changes a second, and cursors 10). The host's computer passes on everyone's, so its frames are not
/// counted here: it is bounded by what it takes from each.
const FRAMES_IN_PER_SEC: usize = 120;

/// The page's path.
pub(super) const PATH: &str = "/api/writing";

/// One box, as this computer holds it.
#[derive(Default)]
struct Bx {
    doc: Doc,
    shown: bool,
    open: bool,
    carets: Carets,
    /// Host: the last number given to a frame of this box. Elsewhere: the last number seen from the host.
    n: u64,
    /// Elsewhere: this person's changes sent to the host and not yet seen back, with when they went.
    unacked: Vec<(i64, Op)>,
    /// Host: who has the box whole now (they get each change), by person.
    have: BTreeSet<String>,
    /// Elsewhere: when the whole box was last asked for.
    wanted: i64,
}

/// Writing-together state. A leaf lock.
#[derive(Default)]
pub(super) struct State {
    /// By (session, whose box).
    boxes: HashMap<(String, String), Bx>,
    /// Pages' streams.
    feeds: Vec<mpsc::Sender<Bytes>>,
    /// Bytes and frames about boxes, sent and taken, since this daemon started (the page shows them; measured).
    pub(super) bytes_out: u64,
    pub(super) bytes_in: u64,
    pub(super) frames_out: u64,
    pub(super) frames_in: u64,
    /// Frames taken from each computer in the second now.
    rate: HashMap<EndpointId, (i64, usize)>,
}

/// Who a live session's people are, as this computer knows them now.
struct Room {
    host: String,
    /// The host's computer, when this one is a guest's.
    origin: Option<EndpointId>,
    /// Everyone in it now but the host, with their computer.
    guests: BTreeMap<String, EndpointId>,
}

#[derive(serde::Deserialize)]
struct Post {
    session: String,
    owner: String,
    #[serde(default)]
    ops: Vec<Op>,
    #[serde(default)]
    caret: Option<Caret>,
    /// The writer leaves the box (blur): their cursor goes.
    #[serde(default)]
    away: bool,
    /// The owner's choices, when they change: with `shown` on, `whole` is the box as the page has it.
    #[serde(default)]
    shown: Option<bool>,
    #[serde(default)]
    open: Option<bool>,
    #[serde(default)]
    whole: Vec<Whole>,
    /// The mark that this person writes in their box (never the words): on while they type, off when they stop.
    #[serde(default)]
    writing: Option<bool>,
}

/// Held while the host numbers a frame and sends it, so frames leave in the order of their numbers.
static SEND_ORDER: std::sync::Mutex<()> = std::sync::Mutex::new(());

impl Daemon {
    /// The live session `session` as this computer is in it now: as its host, or as a guest of it.
    fn writing_room(&self, session: &str) -> Option<Room> {
        {
            let j = self.joined.lock().unwrap();
            if let Some(h) = j.hosted.get(session).filter(|h| h.live) {
                let guests = h.guests.iter().map(|(m, g)| (g.person.clone(), *m)).collect();
                return Some(Room { host: self.person.clone(), origin: None, guests });
            }
        }
        let (origin, s) = self.live_guest_in()?;
        if s != session {
            return None;
        }
        let host = self.team_state()?.member(&origin).map(|m| m.person.clone())?;
        Some(Room { host, origin: Some(origin), guests: BTreeMap::new() })
    }

    /// Everyone in the room but this person.
    fn writing_others(&self, r: &Room) -> Vec<String> {
        let mut v: Vec<String> = Vec::new();
        if r.host != self.person {
            v.push(r.host.clone());
        }
        v.extend(r.guests.keys().filter(|p| **p != self.person).cloned());
        v
    }

    fn writing_send(&self, peer: &EndpointId, f: TextFrame) -> bool {
        let size = serde_json::to_vec(&f).map(|b| b.len()).unwrap_or(0) as u64;
        let ok = self.net().is_some_and(|n| n.send_together(peer, &Frame::Text(f)));
        if ok {
            let mut w = self.writing.lock().unwrap();
            w.bytes_out += size;
            w.frames_out += 1;
        }
        ok
    }

    /// To this person's pages.
    fn writing_push(&self, v: Value) {
        let mut line = serde_json::to_vec(&v).expect("json");
        line.push(b'\n');
        let b = Bytes::from(line);
        let mut w = self.writing.lock().unwrap();
        w.feeds.retain(|tx| !tx.is_closed());
        for tx in &w.feeds {
            let _ = tx.try_send(b.clone());
        }
    }

    /// The page's stream: changes to boxes as they come.
    pub(super) fn writing_feed(&self, tx: mpsc::Sender<Bytes>) {
        self.writing.lock().unwrap().feeds.push(tx);
    }

    fn box_value(&self, session: &str, owner: &str, b: &Bx) -> Value {
        let now = util::now_ms();
        let carets: Vec<Value> = b
            .carets
            .iter()
            .filter(|(_, (_, at))| now - at < CARET_TTL_MS)
            .map(|(p, (c, _))| json!({ "who": p, "caret": c }))
            .collect();
        json!({ "session": session, "owner": owner, "shown": b.shown, "open": b.open, "whole": b.doc.whole(), "carets": carets })
    }

    /// Who sees `owner`'s box in the room now, who cannot for their Huddle is too old, and who does not for no computer
    /// that could bring it to them is connected now.
    fn writing_audience(&self, r: &Room) -> (Vec<String>, Vec<String>, Vec<String>) {
        let net = self.net();
        let (mut sees, mut old, mut away) = (Vec::new(), Vec::new(), Vec::new());
        for p in self.writing_others(r) {
            // A guest's computer reaches the others through the host's: the host's must take the frames.
            let machine = if r.origin.is_some() { r.origin } else { r.guests.get(&p).copied() };
            let takes = machine.is_some_and(|m| net.as_ref().is_some_and(|n| n.together_link(&m)));
            if takes {
                sees.push(p)
            } else if machine.is_some_and(|m| self.too_old(&m, crate::together::FEATURE)) {
                old.push(p)
            } else {
                away.push(p)
            }
        }
        (sees, old, away)
    }

    /// `GET /api/writing?session=`.
    pub(super) fn writing_get(&self, session: &str) -> Value {
        let Some(r) = self.writing_room(session) else {
            return json!({ "in": false, "boxes": [] });
        };
        // A guest that holds nothing of this session yet asks the host for every box shown in it.
        if r.origin.is_some() {
            let ask = {
                let mut w = self.writing.lock().unwrap();
                let none = !w.boxes.keys().any(|(s, _)| s == session);
                let b = w.boxes.entry((session.to_string(), String::new())).or_default();
                let now = util::now_ms();
                let ask = none && now - b.wanted > 3000;
                if ask {
                    b.wanted = now;
                }
                w.boxes.remove(&(session.to_string(), String::new()));
                ask
            };
            if ask && let Some(o) = r.origin {
                self.writing_send(
                    &o,
                    TextFrame {
                        session: session.into(),
                        what: "want".into(),
                        by: self.person.clone(),
                        ..Default::default()
                    },
                );
            }
        }
        let (sees, old, away) = self.writing_audience(&r);
        let w = self.writing.lock().unwrap();
        let boxes: Vec<Value> = w
            .boxes
            .iter()
            .filter(|((s, _), b)| s == session && b.shown)
            .map(|((s, o), b)| self.box_value(s, o, b))
            .collect();
        json!({
            "in": true, "me": self.person, "host": r.host, "sees": sees, "old": old, "away": away, "boxes": boxes,
            "bytes_out": w.bytes_out, "bytes_in": w.bytes_in, "frames_out": w.frames_out, "frames_in": w.frames_in,
        })
    }

    /// `POST /api/writing`.
    pub(super) fn writing_post(&self, body: &[u8]) -> Value {
        let Ok(p) = serde_json::from_slice::<Post>(body) else {
            return json!({ "error": "Huddle cannot read this." });
        };
        let Some(r) = self.writing_room(&p.session) else {
            return json!({ "error": "You are not in this live session now." });
        };
        let me = self.person.clone();
        if p.ops.iter().any(|o| !o.by(&me)) {
            return json!({ "error": "Huddle takes only your own words from this page." });
        }
        if let Some(on) = p.writing {
            self.writing_mark(&r, &p.session, &me, on, None);
            return json!({ "ok": true });
        }
        let key = (p.session.clone(), util::slug(&p.owner));
        let mine = key.1 == me;
        let host = r.origin.is_none();
        let now = util::now_ms();
        // The owner's choices.
        if mine && (p.shown.is_some() || p.open.is_some()) {
            let shown = p.shown.unwrap_or(false) || p.open.unwrap_or(false);
            let open = p.open.unwrap_or(false);
            let whole = {
                let mut w = self.writing.lock().unwrap();
                if shown {
                    let b = w.boxes.entry(key.clone()).or_default();
                    if b.doc.merge_whole(&p.whole).is_err() {
                        return json!({ "error": "These words are too long to show." });
                    }
                    b.shown = true;
                    b.open = open;
                    b.unacked.clear();
                    b.have.clear();
                    Some(b.doc.whole())
                } else {
                    w.boxes.remove(&key);
                    None
                }
            };
            if host {
                // The tick sends the whole box to each one in the room; a box no longer shown goes from them now.
                if whole.is_none() {
                    for m in r.guests.values() {
                        self.writing_send(
                            m,
                            TextFrame {
                                session: key.0.clone(),
                                owner: me.clone(),
                                what: "gone".into(),
                                ..Default::default()
                            },
                        );
                    }
                }
                self.writing_tick_box(&key);
            } else if let Some(o) = r.origin {
                let f = match whole {
                    Some(whole) => TextFrame {
                        session: key.0.clone(),
                        owner: me.clone(),
                        what: "whole".into(),
                        by: me.clone(),
                        whole,
                        shown,
                        open,
                        ..Default::default()
                    },
                    None => TextFrame {
                        session: key.0.clone(),
                        owner: me.clone(),
                        what: "gone".into(),
                        ..Default::default()
                    },
                };
                self.writing_send(&o, f);
            }
            let (sees, old, away) = self.writing_audience(&r);
            self.writing_push(json!({ "k": "writing", "session": key.0, "owner": me, "shown": shown, "open": open, "by": me, "set": true }));
            return json!({ "ok": true, "sees": sees, "old": old, "away": away });
        }
        // Changes and the cursor, in a box that is shown.
        let (ops, caret, shown, open) = {
            let mut w = self.writing.lock().unwrap();
            let Some(b) = w.boxes.get_mut(&key).filter(|b| b.shown) else {
                return json!({ "ok": true, "sees": [], "said": "Nobody sees this box." });
            };
            if !mine && !b.open && !p.ops.is_empty() {
                return json!({ "error": format!("{} has not opened this box to you.", key.1) });
            }
            for op in &p.ops {
                if b.doc.apply(op.clone()).is_err() {
                    return json!({ "error": "This box is full." });
                }
                if !host {
                    b.unacked.push((now, op.clone()));
                }
            }
            if p.away {
                b.carets.remove(&me);
            } else if let Some(c) = &p.caret {
                b.carets.insert(me.clone(), (c.clone(), now));
            }
            (p.ops, p.caret.filter(|_| !p.away), b.shown, b.open)
        };
        let f = TextFrame {
            session: key.0.clone(),
            owner: key.1.clone(),
            what: "ops".into(),
            by: me.clone(),
            ops,
            caret,
            away: p.away,
            shown,
            open,
            ..Default::default()
        };
        if host {
            self.writing_relay(&key, f, None);
        } else if let Some(o) = r.origin {
            self.writing_send(&o, f.clone());
            // This person's other pages.
            self.writing_push(frame_value(&f));
        }
        json!({ "ok": true })
    }

    /// As the host: numbers a frame and passes it to everyone in the room who has the box, and to this person's pages.
    fn writing_relay(&self, key: &(String, String), mut f: TextFrame, from: Option<&str>) {
        let Some(r) = self.writing_room(&key.0) else { return };
        let _order = SEND_ORDER.lock().unwrap_or_else(|e| e.into_inner());
        let have: BTreeSet<String> = {
            let mut w = self.writing.lock().unwrap();
            let Some(b) = w.boxes.get_mut(key) else { return };
            b.n += 1;
            f.n = b.n;
            f.shown = b.shown;
            f.open = b.open;
            b.have.clone()
        };
        let _ = from;
        for (p, m) in &r.guests {
            if have.contains(p) {
                self.writing_send(m, f.clone());
            }
        }
        self.writing_push(frame_value(&f));
    }

    /// As the host: who in the room lacks the box gets it whole; who left it no longer has it.
    fn writing_tick_box(&self, key: &(String, String)) {
        let Some(r) = self.writing_room(&key.0) else { return };
        // The whole box goes out before any change numbered after it: a change sent first reached a guest without
        // the box, was dropped, and their box stood still for two seconds while the host typed.
        let _order = SEND_ORDER.lock().unwrap_or_else(|e| e.into_inner());
        let owner_in = key.1 == r.host || r.guests.contains_key(&key.1);
        let (send, n, shown, open, whole) = {
            let mut w = self.writing.lock().unwrap();
            if !owner_in {
                w.boxes.remove(key);
                return;
            }
            let Some(b) = w.boxes.get_mut(key) else { return };
            if !b.shown {
                return;
            }
            b.have.retain(|p| r.guests.contains_key(p));
            let send: Vec<(String, EndpointId)> = r
                .guests
                .iter()
                .filter(|(p, m)| !b.have.contains(*p) && self.net().is_some_and(|n| n.together_link(m)))
                .map(|(p, m)| (p.clone(), *m))
                .collect();
            for (p, _) in &send {
                b.have.insert(p.clone());
            }
            (send, b.n, b.shown, b.open, b.doc.whole())
        };
        for (_, m) in send {
            self.writing_send(
                &m,
                TextFrame {
                    session: key.0.clone(),
                    owner: key.1.clone(),
                    what: "whole".into(),
                    n,
                    whole: whole.clone(),
                    shown,
                    open,
                    ..Default::default()
                },
            );
        }
    }

    /// Once a second: the host sends boxes to whoever came; a guest sends again what the host has not passed on, and
    /// lets go of boxes of a session it is no longer in.
    pub(super) async fn writing_loop(self: Arc<Self>) {
        let mut tick = tokio::time::interval(Duration::from_millis(500));
        loop {
            tick.tick().await;
            let keys: Vec<(String, String)> = self.writing.lock().unwrap().boxes.keys().cloned().collect();
            let now = util::now_ms();
            for key in keys {
                match self.writing_room(&key.0) {
                    None => {
                        let gone = self.writing.lock().unwrap().boxes.remove(&key).is_some();
                        if gone {
                            self.writing_push(
                                json!({ "k": "writing", "session": key.0, "owner": key.1, "gone": true }),
                            );
                        }
                    }
                    Some(r) if r.origin.is_none() => self.writing_tick_box(&key),
                    Some(r) => {
                        let again: Vec<Op> = {
                            let mut w = self.writing.lock().unwrap();
                            let Some(b) = w.boxes.get_mut(&key) else { continue };
                            if b.unacked.first().is_some_and(|(at, _)| now - at > RESEND_MS) {
                                for u in b.unacked.iter_mut() {
                                    u.0 = now;
                                }
                                b.unacked.iter().map(|(_, o)| o.clone()).collect()
                            } else {
                                Vec::new()
                            }
                        };
                        if !again.is_empty()
                            && let Some(o) = r.origin
                        {
                            let f = TextFrame {
                                session: key.0.clone(),
                                owner: key.1.clone(),
                                what: "ops".into(),
                                by: self.person.clone(),
                                ops: again,
                                ..Default::default()
                            };
                            self.writing_send(&o, f);
                        }
                    }
                }
            }
        }
    }

    /// A frame about a box from a teammate's computer (`together::Frame::Text`).
    pub(super) fn take_text(&self, peer: EndpointId, who: &str, f: TextFrame) {
        let now = util::now_ms();
        {
            let size = serde_json::to_vec(&f).map(|b| b.len()).unwrap_or(0) as u64;
            let mut w = self.writing.lock().unwrap();
            let e = w.rate.entry(peer).or_insert((now / 1000, 0));
            if e.0 != now / 1000 {
                *e = (now / 1000, 0);
            }
            e.1 += 1;
            let from_host = self.live_guest_in().is_some_and(|(o, _)| o == peer);
            if e.1 > FRAMES_IN_PER_SEC && !from_host {
                return;
            }
            w.bytes_in += size;
            w.frames_in += 1;
        }
        let Some(r) = self.writing_room(&f.session) else { return };
        let key = (f.session.clone(), util::slug(&f.owner));
        match r.origin {
            // As the host: from a guest in the room, about their own words or a box opened to them.
            None => {
                if r.guests.get(who) != Some(&peer) {
                    return;
                }
                match f.what.as_str() {
                    "mark" | "unmark" if f.by == who => {
                        self.writing_mark(&r, &f.session, who, f.what == "mark", Some(peer));
                    }
                    "want" => {
                        let keys: Vec<(String, String)> = {
                            let mut w = self.writing.lock().unwrap();
                            let ks: Vec<_> = w.boxes.keys().filter(|(s, _)| *s == f.session).cloned().collect();
                            for k in &ks {
                                if let Some(b) = w.boxes.get_mut(k) {
                                    b.have.remove(who);
                                }
                            }
                            ks
                        };
                        for k in keys {
                            self.writing_tick_box(&k);
                        }
                    }
                    "whole" if key.1 == who => {
                        {
                            let mut w = self.writing.lock().unwrap();
                            let b = w.boxes.entry(key.clone()).or_default();
                            if b.doc.merge_whole(&f.whole).is_err() {
                                return;
                            }
                            b.shown = true;
                            b.open = f.open;
                            b.have.clear();
                            b.have.insert(who.to_string());
                        }
                        self.writing_tick_box(&key);
                        let b = self.writing.lock().unwrap().boxes.get(&key).map(|b| self.box_value(&key.0, &key.1, b));
                        if let Some(mut v) = b {
                            v["k"] = json!("writing");
                            v["set"] = json!(true);
                            self.writing_push(v);
                        }
                    }
                    "gone" if key.1 == who => {
                        self.writing.lock().unwrap().boxes.remove(&key);
                        for (p, m) in &r.guests {
                            if p != who {
                                self.writing_send(
                                    m,
                                    TextFrame {
                                        session: key.0.clone(),
                                        owner: key.1.clone(),
                                        what: "gone".into(),
                                        ..Default::default()
                                    },
                                );
                            }
                        }
                        self.writing_push(json!({ "k": "writing", "session": key.0, "owner": key.1, "gone": true }));
                    }
                    "ops" => {
                        if f.by != who || f.ops.iter().any(|o| !o.by(who)) {
                            return;
                        }
                        let ok = {
                            let mut w = self.writing.lock().unwrap();
                            match w.boxes.get_mut(&key) {
                                Some(b) if b.shown && (b.open || key.1 == who || f.ops.is_empty()) => {
                                    let mut ok = true;
                                    for op in &f.ops {
                                        ok &= b.doc.apply(op.clone()).is_ok();
                                    }
                                    if f.away {
                                        b.carets.remove(who);
                                    } else if let Some(c) = &f.caret {
                                        b.carets.insert(who.to_string(), (c.clone(), now));
                                    }
                                    ok
                                }
                                _ => false,
                            }
                        };
                        if ok {
                            self.writing_relay(&key, f, Some(who));
                        }
                    }
                    _ => {}
                }
            }
            // As a guest: only from the host's computer.
            Some(origin) => {
                if origin != peer || who != r.host {
                    return;
                }
                match f.what.as_str() {
                    "mark" | "unmark" if f.by != self.person => {
                        self.writing_push(
                            json!({ "k": "writing", "session": f.session, "mark": f.what == "mark", "who": f.by }),
                        );
                    }
                    "whole" => {
                        {
                            let mut w = self.writing.lock().unwrap();
                            let b = w.boxes.entry(key.clone()).or_default();
                            let mut d = Doc::default();
                            if d.merge_whole(&f.whole).is_err() {
                                return;
                            }
                            // What this person typed and the host has not passed on yet stays.
                            for (_, o) in &b.unacked {
                                let _ = d.apply(o.clone());
                            }
                            b.doc = d;
                            b.n = f.n;
                            b.shown = f.shown;
                            b.open = f.open;
                        }
                        let v = self.writing.lock().unwrap().boxes.get(&key).map(|b| self.box_value(&key.0, &key.1, b));
                        if let Some(mut v) = v {
                            v["k"] = json!("writing");
                            v["set"] = json!(true);
                            self.writing_push(v);
                        }
                    }
                    "gone" => {
                        self.writing.lock().unwrap().boxes.remove(&key);
                        self.writing_push(json!({ "k": "writing", "session": key.0, "owner": key.1, "gone": true }));
                    }
                    "ops" => {
                        let gap = {
                            let mut w = self.writing.lock().unwrap();
                            let Some(b) = w.boxes.get_mut(&key) else {
                                drop(w);
                                self.writing_want(&r, &key.0);
                                return;
                            };
                            if f.n != b.n + 1 {
                                true
                            } else {
                                b.n = f.n;
                                b.shown = f.shown;
                                b.open = f.open;
                                for op in &f.ops {
                                    let _ = b.doc.apply(op.clone());
                                }
                                if f.by == self.person {
                                    b.unacked.retain(|(_, o)| !f.ops.contains(o));
                                }
                                if f.away {
                                    b.carets.remove(&f.by);
                                } else if let Some(c) = &f.caret {
                                    b.carets.insert(f.by.clone(), (c.clone(), now));
                                }
                                false
                            }
                        };
                        if gap {
                            self.writing_want(&r, &key.0);
                        } else if f.by != self.person {
                            self.writing_push(frame_value(&f));
                        }
                    }
                    _ => {}
                }
            }
        }
    }

    /// The mark that `who` writes in the live session (never the words), to everyone else in it: from the host's
    /// computer to each guest's, from a guest's to the host's, which passes it on. `from`: the guest's computer it came
    /// from, which does not get it back.
    fn writing_mark(&self, r: &Room, session: &str, who: &str, on: bool, from: Option<EndpointId>) {
        let f = TextFrame {
            session: session.into(),
            owner: who.into(),
            what: if on { "mark" } else { "unmark" }.into(),
            by: who.into(),
            ..Default::default()
        };
        match r.origin {
            None => {
                for m in r.guests.values() {
                    if Some(*m) != from {
                        self.writing_send(m, f.clone());
                    }
                }
            }
            Some(o) if from.is_none() => {
                self.writing_send(&o, f);
            }
            Some(_) => {}
        }
        if who != self.person {
            self.writing_push(json!({ "k": "writing", "session": session, "mark": on, "who": who }));
        }
    }

    /// As a guest: a frame was missed, so the boxes of `session` are asked for whole (at most once in 2 s).
    fn writing_want(&self, r: &Room, session: &str) {
        let now = util::now_ms();
        let ask = {
            let mut w = self.writing.lock().unwrap();
            let last = w.boxes.iter().filter(|((s, _), _)| s == session).map(|(_, b)| b.wanted).max().unwrap_or(0);
            if now - last < 2000 {
                false
            } else {
                for ((s, _), b) in w.boxes.iter_mut() {
                    if s == session {
                        b.wanted = now;
                    }
                }
                true
            }
        };
        if ask && let Some(o) = r.origin {
            self.writing_send(
                &o,
                TextFrame {
                    session: session.into(),
                    what: "want".into(),
                    by: self.person.clone(),
                    ..Default::default()
                },
            );
        }
    }

    /// The words of a box shown in a live session this computer is in (for surfaces other than the page).
    #[allow(dead_code)]
    pub(super) fn writing_text(&self, session: &str, owner: &str) -> Option<String> {
        let w = self.writing.lock().unwrap();
        w.boxes.get(&(session.to_string(), owner.to_string())).filter(|b| b.shown).map(|b| b.doc.text())
    }
}

/// A frame as the page reads it.
fn frame_value(f: &TextFrame) -> Value {
    json!({ "k": "writing", "session": f.session, "owner": f.owner, "by": f.by, "ops": f.ops, "caret": f.caret, "away": f.away, "shown": f.shown, "open": f.open })
}
