//! Joined sessions: a teammate (a guest) joins a session its owner (the host) runs on this machine, and sees it in
//! full under a watch-full grant. Both sides live here.
//!
//! On the host's machine: `huddle host` hosts one of the person's sessions while its view runs (`host`). A guest's
//! machine asks to join (`take_join_ask`); only a machine whose person holds a live watch-full grant for the session
//! hears anything back. A guest's suggestion (`take_guest_send`) is checked, held here with a one-use code and shown
//! only on the host's view; it reaches the session only when the host runs `huddle turn CODE` in it (`turn`), as a
//! frame that names the guest. Nothing a guest sends reaches the agent without the host.
//!
//! On the guest's machine: `huddle join-session` joins (`join_session`) while its view runs, shows what the host's
//! machine says of the join (`take_join_state`) and of each input (`take_guest_receipt`), and signs and sends what the
//! guest types (`guest_send`).
//!
//! All of it is in memory: after a restart nothing is hosted or joined. DESIGN.md ("Joined sessions") says what is
//! signed by whom and what is not.

use super::{Daemon, confirm, log};
use crate::{
    grant::{self, Right, SessionRef},
    joined::{self, Became, GuestInput, JoinedView, Role},
    net::Wire,
    proto::{GuestInfo, HostedView, JoinRow, JoinedPage, TurnText, Waiting},
    team::{Signed, TeamState},
    util,
};
use anyhow::{Result, anyhow, bail};
use iroh::EndpointId;
use std::{
    collections::{BTreeMap, HashMap, HashSet, VecDeque},
    sync::Arc,
    time::Duration,
};

/// The most rows kept for the views.
const MAX_ROWS: usize = 500;
/// The longest a `JoinedSince` waits.
const MAX_WAIT_SECS: u64 = 600;

/// Who may send prompts into a hosted session: the host, or one guest the host passed the right to (`daemon::drive`).
#[derive(Debug, Clone, PartialEq)]
pub(super) enum Driver {
    Host,
    Guest {
        person: String,
        machine: EndpointId,
        /// The drive grant it drives under.
        grant: String,
        since: i64,
    },
}

impl Driver {
    /// The guest who drives, if one does.
    pub(super) fn person(&self) -> Option<&str> {
        match self {
            Driver::Host => None,
            Driver::Guest { person, .. } => Some(person),
        }
    }

    /// The machine of the guest who drives, if one does.
    pub(super) fn machine(&self) -> Option<&EndpointId> {
        match self {
            Driver::Host => None,
            Driver::Guest { machine, .. } => Some(machine),
        }
    }
}

/// How a driver's prompts go in: each forwarded by the host (`huddle turn`), or posted by this daemon when the session
/// is idle (`daemon::drive`: Claude Code, and Codex, opencode and the Antigravity App by unverified routes).
#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) enum Mode {
    Forward,
    Direct,
}

impl Mode {
    pub(super) fn as_str(&self) -> &'static str {
        match self {
            Mode::Forward => "forward",
            Mode::Direct => "direct",
        }
    }
}

/// A guest of a hosted session.
#[derive(Debug, Clone)]
pub(super) struct Guest {
    pub(super) person: String,
    /// The link its machine joined on: frames from any other are not its.
    pub(super) link: u64,
    /// The watch-full grant it joined under.
    pub(super) watch_grant: String,
    pub(super) since: i64,
}

/// A guest's input waiting for the host.
#[derive(Debug, Clone)]
pub(super) struct Pending {
    pub(super) signed: Signed<GuestInput>,
    pub(super) text: String,
    pub(super) code: String,
    pub(super) arrived: i64,
    /// Its number in the session's one queue (`daemon::write`): prompts go in smallest first.
    pub(super) order: u64,
}

/// A session this machine hosts.
pub(super) struct Hosted {
    pub(super) key: String,
    pub(super) session: String,
    pub(super) label: String,
    pub(super) repo: Option<String>,
    pub(super) agent: String,
    /// The host view's connection: hosting lasts while it is open.
    pub(super) conn: u64,
    pub(super) driver: Driver,
    pub(super) mode: Mode,
    pub(super) epoch: u64,
    pub(super) guests: BTreeMap<EndpointId, Guest>,
    pub(super) waiting: VecDeque<Pending>,
    /// The id of a driver's prompt being written into the session now (direct mode).
    pub(super) writing: Option<String>,
    /// Held by a direct release, so releases for a session run one at a time.
    pub(super) release: Arc<tokio::sync::Mutex<()>>,
    /// Whether the session is in a turn, from its hooks; None: not known (counted as idle).
    pub(super) busy: Option<bool>,
    /// Turns that ended while hosted, from its hooks (`point`: a point fades when the next turn ends).
    pub(super) turns_ended: u64,
    /// The host took the driver right back while hosting it and a halt was set: from then on a direct-mode prompt's
    /// frame says the right was passed again (`render::guest_drive_text`).
    pub(super) taken_back: bool,
    /// The permission mode the session's Claude Code hooks last named (`auto`, `default`, ...), if any.
    pub(super) permission_mode: Option<String>,
    /// A live session (`daemon::live`): its own daemon runs the agent, so no halt is set and its hooks' end does not
    /// end hosting; `conn` is 0 and the live session's views keep it.
    pub(super) live: bool,
    /// When hosting began (a takeover by another view keeps it).
    pub(super) since: i64,
    /// Hosted from the page (`web::follow`): a guest's prompts wait on the page, not in a terminal's `huddle host`.
    pub(super) page: bool,
    /// Writing together (`daemon::write`): who may write besides the host, the queue's numbers, the record's last row.
    pub(super) together: super::write::Together,
    /// The suggestions guests' machines sent, by id, oldest first: those that wait and those answered lately.
    pub(super) suggested: VecDeque<(EndpointId, String)>,
    /// What guests whose computer stopped answering have again if they come back in time (`daemon::away`).
    pub(super) away: BTreeMap<EndpointId, super::away::Away>,
}

/// This machine's join of a teammate's session. One at a time.
pub(super) struct GuestSide {
    pub(super) origin: EndpointId,
    pub(super) host: String,
    pub(super) session: String,
    pub(super) view: Option<JoinedView>,
    /// The join view's connection: the join lasts while it is open.
    conn: u64,
    /// The inputs sent, with their role and what became of them.
    pub(super) sent: HashMap<String, (Role, String)>,
    /// Inputs sent that no receipt answered yet, by id: what is sent again, once, after the join is made again.
    unanswered: HashMap<String, (Signed<GuestInput>, String)>,
    /// The join ended because the link to the host's machine closed (its computer asleep, the network gone), not by
    /// the host: it is asked again, once, when the link is back.
    link_lost: bool,
    /// The host's computer has not answered for a few seconds, the link still there (`net::beats`).
    quiet: bool,
    /// Asked again after `link_lost`: the host's answer sends what was not answered.
    rejoining: bool,
}

/// How old an input may be to be sent again after the join is made again: the host refuses one sent more than
/// `grant::SKEW_MS` ago (a choice, a minute under it).
const RESEND_MAX_MS: i64 = grant::SKEW_MS - 60_000;

/// Joined-session state, in memory only. Never held while the daemon's `inner` is taken.
#[derive(Default)]
pub(super) struct State {
    /// By the session's activity id.
    pub(super) hosted: HashMap<String, Hosted>,
    pub(super) as_guest: Option<GuestSide>,
    pub(super) rows: VecDeque<JoinRow>,
    next_row: u64,
    /// Input ids taken here, with when: a replay is refused.
    seen: HashMap<String, i64>,
    /// When rows about each guest machine's refused inputs were shown, for `MAX_REFUSED_ROWS_PER_MIN`.
    refused_rows: HashMap<EndpointId, VecDeque<i64>>,
    /// The same, for rows about each guest machine joining or leaving.
    joined_rows: HashMap<EndpointId, VecDeque<i64>>,
    /// The same, for record rows of refused prompts.
    pub(super) refused_records: HashMap<EndpointId, VecDeque<i64>>,
    /// This daemon is stopping: who drives stays as it is, for the record row the next start writes.
    pub(super) stopping: bool,
    /// Direct-mode prompts handed to a session's adapter (`daemon::drive`), by turn id: the session's key, and who
    /// waits for the adapter's `Delivered` or `PushFailed` with that id.
    pub(super) drive_in_flight: HashMap<String, (String, tokio::sync::oneshot::Sender<Result<(), String>>)>,
    /// A direct-mode prompt waiting for an opencode session's plugin to poll for it, by the session's key: its turn id
    /// and the frame.
    pub(super) drive_offers: HashMap<String, (String, String)>,
    /// Halts by session key (`daemon::drive`): Claude Code's post-tool hooks of that session end the turn with the
    /// reason. Kept apart from hosting, so a halt outlives the host view, and kept in the store across restarts. Set
    /// whenever the driver right comes back to the host while a guest's prompt may be running; cleared only by the
    /// host's own prompt, a successful `huddle turn` or the next pass.
    pub(super) halts: HashMap<String, String>,
    /// When each halt was set, by session key, where known (a halt kept from before a restart has none).
    pub(super) halt_at: HashMap<String, i64>,
    /// By the session's key: what its next prompt hook tells the model once, after the host passed the driver right
    /// again following a halt (`drive::notice_text`). In memory only.
    pub(super) notices: HashMap<String, String>,
    /// By the session's key: the host let it use tools again after a halt (`huddle resume`, or Huddle's page), so its
    /// next prompt, whoever's, tells the model once that the earlier stop no longer applies; without it the model goes
    /// on refusing. In memory only.
    pub(super) resumed: HashSet<String>,
}

pub(super) fn row(kind: &str, session: &str, note: String) -> JoinRow {
    JoinRow {
        id: 0,
        at: 0,
        kind: kind.into(),
        session: session.into(),
        person: None,
        code: None,
        text: None,
        state: None,
        note,
    }
}

impl State {
    /// Adds a row. Past `MAX_ROWS`, the oldest row goes, but for a guest's suggestion or prompt, the host's only view
    /// of its text: the oldest of those goes only when nothing else is left.
    pub(super) fn push(&mut self, r: JoinRow) {
        self.push_at(r, util::now_ms());
    }

    /// `push`, for something that happened at `at`.
    fn push_at(&mut self, mut r: JoinRow, at: i64) {
        self.next_row += 1;
        r.id = self.next_row;
        r.at = at;
        self.rows.push_back(r);
        while self.rows.len() > MAX_ROWS {
            let input = |r: &JoinRow| matches!(r.kind.as_str(), "suggestion" | "prompt");
            match self.rows.iter().position(|r| !input(r)) {
                Some(i) => self.rows.remove(i),
                None => self.rows.pop_front(),
            };
        }
    }

    /// Whether a row about `peer` joining or leaving may be shown now.
    pub(super) fn joined_row_due(&mut self, peer: &EndpointId, now: i64) -> bool {
        due(self.joined_rows.entry(*peer).or_default(), now)
    }

    /// Whether a row about a refused input of `peer`'s may be shown now.
    fn refused_row_due(&mut self, peer: &EndpointId, now: i64) -> bool {
        due(self.refused_rows.entry(*peer).or_default(), now)
    }
}

/// Whether one more of a rate-limited kind of row may go in now, at most `MAX_REFUSED_ROWS_PER_MIN` a minute.
pub(super) fn due(times: &mut VecDeque<i64>, now: i64) -> bool {
    while times.front().is_some_and(|t| now - t > 60_000) {
        times.pop_front();
    }
    if times.len() >= joined::MAX_REFUSED_ROWS_PER_MIN {
        return false;
    }
    times.push_back(now);
    true
}

/// A waiting input's code: unique among the codes waiting here.
pub(super) fn fresh_code(st: &State) -> String {
    loop {
        let code = confirm::new_code();
        if !st.hosted.values().flat_map(|h| &h.waiting).any(|p| p.code == code) {
            return code;
        }
    }
}

/// The start of a ULID, for lines a person reads.
pub(super) fn short(id: &str) -> String {
    format!("{}...", id.chars().take(8).collect::<String>())
}

/// The agent a session key names (`claude-code:<id>`).
fn agent_of(key: &str) -> String {
    key.split_once(':').map_or("?", |(a, _)| a).to_string()
}

impl Daemon {
    // The network, or a test's stand-in for it.

    /// The link `peer` takes joined-session frames on now.
    pub(super) fn joined_link_of(&self, peer: &EndpointId) -> Option<u64> {
        #[cfg(test)]
        if let Some(f) = self.fake_joined.lock().unwrap().as_ref() {
            return f.links.get(peer).copied();
        }
        self.net()?.joined_link(peer)
    }

    /// Sends a joined-session frame to `peer`: on `link` only, if given.
    pub(super) fn send_joined(&self, peer: &EndpointId, link: Option<u64>, w: Wire) -> bool {
        // A final answer is kept for a while: sent over a link that had already closed, it is lost, and the guest's
        // Huddle asks again once it is back (`take_guest_send`), which then gets this answer, not a refusal.
        if let Wire::GuestReceipt { id, state, note } = &w
            && state != "queued"
        {
            let now = util::now_ms();
            let mut k = self.receipts_sent.lock().unwrap();
            k.retain(|_, (at, _, _)| now - *at < joined::SEEN_KEEP_MS);
            if k.len() < 4096 {
                // The first answer stands, but for one that said the host is still at it.
                let e = k.entry(id.clone()).or_insert_with(|| (now, state.clone(), note.clone()));
                if e.1 == "taken" && state != "taken" {
                    *e = (now, state.clone(), note.clone());
                }
            }
            drop(k);
            // An answer that ends it for good is kept on disk too: after this Huddle restarts, a copy sent again is
            // refused, never taken a second time. (Dropped with a closed link is not such an answer: it is sent again.)
            if matches!(state.as_str(), "released" | "taken" | "answered" | "changed" | "ignored") {
                let _ = self.inner.lock().unwrap().store.mark_used(id, now);
            }
        }
        #[cfg(test)]
        if let Some(f) = self.fake_joined.lock().unwrap().as_mut() {
            let ok = f.links.get(peer).is_some_and(|l| link.is_none_or(|w| w == *l));
            if ok {
                f.sent.push((*peer, w));
            }
            return ok;
        }
        self.net().is_some_and(|n| n.send_joined(peer, link, w))
    }

    pub(super) fn joined_push(&self, r: JoinRow) {
        self.joined.lock().unwrap().push(r);
        self.joined_changed.notify_waiters();
    }

    // The host's side.

    /// Hosts the session `session` of this machine's person while the connection `conn` lasts. A second `huddle host`
    /// for the same session takes it over. A live session stays its own: another view of it (Claude Code's add-on, which
    /// shares every session it runs in) keeps nothing open, so its closing ends nothing for the guests.
    pub(super) fn host(&self, conn: u64, session: &str) -> Result<HostedView> {
        let team = self.team_state().ok_or_else(|| anyhow!("not in a team"))?;
        let (key, id, label, repo) = self.resolve_session(session)?;
        let agent = agent_of(&key);
        let view = {
            let mut st = self.joined.lock().unwrap();
            let taken = match st.hosted.get_mut(&id) {
                Some(h) => {
                    if !h.live {
                        h.conn = conn;
                        h.page = false;
                    }
                    true
                }
                None => {
                    // A halt kept from earlier hosting or a restart: the session was told the right was taken back.
                    let taken_back = st.halts.contains_key(&key);
                    let h = Hosted {
                        key,
                        session: id.clone(),
                        label: label.clone(),
                        repo,
                        agent,
                        conn,
                        driver: Driver::Host,
                        mode: Mode::Forward,
                        epoch: util::now_ms().max(0) as u64,
                        guests: BTreeMap::new(),
                        waiting: VecDeque::new(),
                        writing: None,
                        release: Arc::new(tokio::sync::Mutex::new(())),
                        busy: None,
                        turns_ended: 0,
                        taken_back,
                        permission_mode: None,
                        live: false,
                        since: util::now_ms(),
                        page: false,
                        together: Default::default(),
                        suggested: VecDeque::new(),
                        away: BTreeMap::new(),
                    };
                    st.hosted.insert(id.clone(), h);
                    false
                }
            };
            let note = if taken {
                format!("this view hosts {label} now")
            } else {
                format!("hosting {label}: teammates with a live watch-full grant for it can join")
            };
            st.push(row("note", &id, note));
            hosted_view(&st.hosted[&id], Some(&team), &st.halts)
        };
        log(&format!("hosting session {label}"));
        self.joined_changed.notify_waiters();
        Ok(view)
    }

    /// A page closed while another page of this person's stays open: the join and the hosting tied to the closed one
    /// are tied to the open one, so that reloading the page, or closing one of two tabs, does not leave the session.
    pub(super) fn joined_move_conn(&self, from: u64, to: u64) {
        let mut st = self.joined.lock().unwrap();
        if let Some(g) = st.as_guest.as_mut().filter(|g| g.conn == from) {
            g.conn = to;
        }
        for h in st.hosted.values_mut().filter(|h| h.conn == from) {
            h.conn = to;
        }
    }

    /// The connection of this machine's join of a teammate's session, while there is one: the page or terminal that
    /// acts in it for the person.
    pub(super) fn joined_guest_conn(&self) -> Option<u64> {
        self.joined.lock().unwrap().as_guest.as_ref().map(|g| g.conn)
    }

    /// The connection `conn` closed: hosting through it ends, and a join tied to it leaves (true when one did).
    pub(super) fn joined_conn_closed(&self, conn: u64) -> bool {
        let ended: Vec<String> = {
            let st = self.joined.lock().unwrap();
            st.hosted.values().filter(|h| h.conn == conn).map(|h| h.session.clone()).collect()
        };
        for id in ended {
            let why = |label: &str| format!("{} stopped hosting {label}", self.person);
            self.end_hosting(&id, &why, "host-ended");
        }
        let left = {
            let mut st = self.joined.lock().unwrap();
            match &st.as_guest {
                Some(g) if g.conn == conn => st.as_guest.take(),
                _ => None,
            }
        };
        let was = left.is_some();
        if let Some(g) = left {
            self.send_joined(&g.origin, None, Wire::JoinLeave { session: g.session.clone() });
            self.joined_changed.notify_waiters();
        }
        was
    }

    /// The person pressed Leave on a page of this machine: the join it holds ends, whichever of their pages made it
    /// (one who joined in one tab and leaves from another leaves). False: they had joined nothing.
    pub(super) fn joined_leave_here(&self) -> bool {
        let left = self.joined.lock().unwrap().as_guest.take();
        let Some(g) = left else { return false };
        self.send_joined(&g.origin, None, Wire::JoinLeave { session: g.session.clone() });
        self.joined_changed.notify_waiters();
        true
    }

    /// The session `key` ended here: so does hosting it.
    pub(super) fn joined_session_ended(&self, key: &str) {
        let ended: Vec<String> = {
            let st = self.joined.lock().unwrap();
            // A live session ends with its own process, not with another holder's end.
            st.hosted.values().filter(|h| h.key == key && !h.live).map(|h| h.session.clone()).collect()
        };
        for id in ended {
            self.end_hosting(&id, &|_| "the session ended".to_string(), "session-ended");
        }
    }

    /// Ends hosting the live session `id` (`why` as guests are told).
    pub(super) fn end_hosting_now(&self, id: &str, why: &str) {
        self.end_hosting(id, &|_| why.to_string(), "live-ended");
    }

    /// The session (activity id) this machine is in as a guest now, if any (not one left, lost or ended).
    pub(super) fn guest_in(&self) -> Option<String> {
        let st = self.joined.lock().unwrap();
        st.as_guest.as_ref().and_then(|g| g.view.as_ref()).filter(|v| v.joined).map(|v| v.session.clone())
    }

    /// Whether this machine's person drives `session` now, as its guest (false: in it, someone else drives; None: not
    /// in it).
    pub(super) fn guest_drives(&self, session: &str) -> Option<bool> {
        let st = self.joined.lock().unwrap();
        let v = st.as_guest.as_ref().and_then(|g| g.view.as_ref()).filter(|v| v.joined && v.session == session)?;
        Some(v.driver.as_deref() == Some(self.person.as_str()))
    }

    /// Whether this machine's join is of the session `session` hosted on `peer`'s machine.
    pub(super) fn joined_with(&self, peer: &EndpointId, session: &str) -> bool {
        let st = self.joined.lock().unwrap();
        st.as_guest.as_ref().is_some_and(|g| g.origin == *peer && g.session == session)
    }

    /// Whether the host's machine `peer` still has this machine in `session`: joined, and not told since that it is out.
    /// What a live session says after that is not for this machine.
    pub(super) fn joined_in(&self, peer: &EndpointId, session: &str) -> bool {
        let st = self.joined.lock().unwrap();
        st.as_guest
            .as_ref()
            .is_some_and(|g| g.origin == *peer && g.session == session && g.view.as_ref().is_none_or(|v| v.joined))
    }

    /// Ends hosting the session `id`: each guest is told why, and each waiting input of theirs is dropped. A guest who
    /// drove it no longer does: a driver change row says so, with `code` as its why.
    fn end_hosting(&self, id: &str, why: &dyn Fn(&str) -> String, code: &str) {
        let Some(h) = self.joined.lock().unwrap().hosted.remove(id) else { return };
        let why = why(&h.label);
        self.drive_ended(&h, code, &why);
        for (peer, g) in &h.guests {
            let view = self.view_closed(&h, &why);
            self.send_joined(peer, Some(g.link), Wire::JoinState { view: Box::new(view) });
        }
        for p in &h.waiting {
            // A suggestion nobody answered stays in the record as open (`decide.rs`).
            if p.signed.body.role == Role::Suggest {
                let words = crate::together::plain(&p.text, 300);
                self.hist.with(|k| k.note(id, p.arrived, "open", &p.signed.body.guest, &words));
            }
            let note = format!("not sent: {why}");
            let w = Wire::GuestReceipt { id: p.signed.body.id.clone(), state: "dropped".into(), note };
            self.send_joined(&p.signed.by, None, w);
        }
        log(&format!("stopped hosting {}: {why}", h.label));
        self.joined_push(row("note", id, format!("hosting ended: {why}")));
    }

    /// A view saying the guest is not (or no longer) joined, and why.
    pub(super) fn view_closed(&self, h: &Hosted, why: &str) -> JoinedView {
        JoinedView {
            session: h.session.clone(),
            label: h.label.clone(),
            repo: h.repo.clone(),
            agent: h.agent.clone(),
            host: self.person.clone(),
            origin: self.key.public(),
            joined: false,
            back_soon: false,
            why: Some(why.to_string()),
            you: "navigator".into(),
            driver: None,
            mode: h.mode.as_str().into(),
            epoch: h.epoch,
            guests: Vec::new(),
            watch_grant: String::new(),
            drive_grant: None,
            replies: false,
            write: None,
            mine: None,
        }
    }

    /// The joined session as the guest `peer` is to see it.
    fn view_for(&self, h: &Hosted, peer: &EndpointId, g: &Guest) -> JoinedView {
        let drives = matches!(&h.driver, Driver::Guest { machine, .. } if machine == peer);
        JoinedView {
            session: h.session.clone(),
            label: h.label.clone(),
            repo: h.repo.clone(),
            agent: h.agent.clone(),
            host: self.person.clone(),
            origin: self.key.public(),
            joined: true,
            back_soon: false,
            why: None,
            you: if drives { "driver" } else { "navigator" }.into(),
            driver: h.driver.person().map(str::to_string),
            mode: h.mode.as_str().into(),
            epoch: h.epoch,
            guests: h.guests.values().map(|g| g.person.clone()).collect(),
            watch_grant: g.watch_grant.clone(),
            drive_grant: match &h.driver {
                Driver::Guest { grant, .. } if drives => Some(grant.clone()),
                _ => None,
            },
            replies: h.agent == crate::agent::CLAUDE_CODE,
            write: h
                .together
                .writers
                .get(peer)
                .map(|w| crate::joined::WriteRight { epoch: w.epoch, grant: w.grant.clone() }),
            mine: Some(self.became_of(h, peer)),
        }
    }

    /// Where each suggestion of `peer`'s in `h` stands: the newest `MAX_MINE` that wait or were answered lately.
    fn became_of(&self, h: &Hosted, peer: &EndpointId) -> Vec<Became> {
        let told = self.receipts_sent.lock().unwrap();
        let mut out: Vec<Became> = h
            .suggested
            .iter()
            .rev()
            .filter(|(p, _)| p == peer)
            .filter_map(|(_, id)| {
                let (at, state, note) = match h.waiting.iter().find(|w| w.signed.body.id == *id) {
                    Some(w) => (w.arrived, "queued".to_string(), format!("waiting for {}", self.person)),
                    None => told.get(id).cloned()?,
                };
                Some(Became { id: id.clone(), state, note, at })
            })
            .take(joined::MAX_MINE)
            .collect();
        out.reverse();
        out
    }

    /// Tells each guest of the session `id` how it stands now.
    pub(super) fn broadcast_view(&self, id: &str) {
        let out: Vec<(EndpointId, u64, JoinedView)> = {
            let st = self.joined.lock().unwrap();
            let Some(h) = st.hosted.get(id) else { return };
            h.guests.iter().map(|(p, g)| (*p, g.link, self.view_for(h, p, g))).collect()
        };
        for (peer, link, view) in out {
            self.send_joined(&peer, Some(link), Wire::JoinState { view: Box::new(view) });
        }
    }

    /// The session `id` as grants name it: from hosting, else from the activity log.
    fn sref_of(&self, id: &str) -> Option<SessionRef> {
        if let Some(h) = self.joined.lock().unwrap().hosted.get(id) {
            return Some(SessionRef { session: h.session.clone(), repo: h.repo.clone() });
        }
        let g = self.inner.lock().unwrap();
        let (key, _) = g.store.activity_session_key(id).ok().flatten()?;
        let repo = self.repo_of_session(&g, &key, id);
        Some(SessionRef { session: id.to_string(), repo })
    }

    /// A teammate's machine asks to join the session `session`. A machine whose person holds no live watch-full grant
    /// for it hears nothing back, so it learns nothing of it. `back`: it says it was in it until the link closed.
    pub fn take_join_ask(&self, peer: EndpointId, link: u64, session: String, back: bool) {
        if self.joined_link_of(&peer) != Some(link) {
            return;
        }
        let Some(team) = self.team_state() else { return };
        let Some(person) = team.member(&peer).filter(|_| team.is_active(&peer)).map(|m| m.person.clone()) else {
            return;
        };
        let now = util::now_ms();
        let grant = self.sref_of(&session).and_then(|s| self.may_use(&person, &peer, Right::WatchFull, &s, now));
        let Some(grant) = grant else {
            log(&format!("{person} ({}) asked to join a session: refused, no live watch-full grant", peer.fmt_short()));
            let mut st = self.joined.lock().unwrap();
            if st.hosted.contains_key(&session) && st.refused_row_due(&peer, now) {
                let note = format!("{person} asked to join: refused (no live watch-full grant for this session)");
                let mut r = row("refused-join", &session, note);
                r.person = Some(person);
                st.push(r);
                drop(st);
                self.joined_changed.notify_waiters();
            }
            return;
        };
        enum Answer {
            Closed(JoinedView),
            Joined(Option<(EndpointId, u64, JoinedView)>, bool),
            /// Joined already on this link: its view again, and nothing else.
            Again(JoinedView),
        }
        // A guest who came in now (not again, nor from another machine of theirs): for the host to know.
        let mut came = false;
        let answer = {
            let mut st = self.joined.lock().unwrap();
            match st.hosted.get_mut(&session) {
                // Its label is looked up below, without this lock held.
                None => Answer::Closed(JoinedView {
                    session: session.clone(),
                    label: String::new(),
                    repo: None,
                    agent: String::new(),
                    host: self.person.clone(),
                    origin: self.key.public(),
                    joined: false,
                    back_soon: false,
                    why: None,
                    you: "navigator".into(),
                    driver: None,
                    mode: Mode::Forward.as_str().into(),
                    epoch: 0,
                    guests: Vec::new(),
                    watch_grant: String::new(),
                    drive_grant: None,
                    replies: false,
                    write: None,
                    mine: None,
                }),
                Some(h) if !h.guests.contains_key(&peer) && h.guests.len() >= joined::MAX_GUESTS => {
                    Answer::Closed(self.view_closed(h, "full"))
                }
                // Asked again on the link it joined on: no row, no change for anyone else.
                Some(h) if h.guests.get(&peer).is_some_and(|g| g.link == link && g.person == person) => {
                    let g = h.guests.get_mut(&peer).expect("just found");
                    g.watch_grant = grant.clone();
                    let g = g.clone();
                    Answer::Again(self.view_for(h, &peer, &g))
                }
                Some(h) => {
                    // The same person from another machine: that join ends.
                    let other = h.guests.iter().find(|(p, g)| **p != peer && g.person == person).map(|(p, _)| *p);
                    let drove =
                        other.is_some_and(|o| matches!(&h.driver, Driver::Guest { machine, .. } if *machine == o));
                    let replaced = other.and_then(|p| {
                        let g = h.guests.remove(&p)?;
                        h.waiting.retain(|w| w.signed.by != p);
                        Some((p, g.link, self.view_closed(h, "you joined from another machine")))
                    });
                    let since = h.guests.get(&peer).map_or(now, |g| g.since);
                    came = !h.guests.contains_key(&peer) && other.is_none();
                    let g = Guest { person: person.clone(), link, watch_grant: grant.clone(), since };
                    h.guests.insert(peer, g);
                    let role = if h.driver.machine() == Some(&peer) { "driver" } else { "navigator" };
                    let note = format!("{person} joined as {role} (watch-full grant {})", short(&grant));
                    if st.joined_row_due(&peer, now) {
                        let mut r = row("joined", &session, note);
                        r.person = Some(person.clone());
                        st.push(r);
                    }
                    Answer::Joined(replaced, drove)
                }
            }
        };
        match answer {
            Answer::Closed(mut view) => {
                if view.why.is_none() {
                    let label = self.sref_label(&session);
                    view.label = label.clone();
                    // Live here when Huddle stopped (killed, or the computer went down): said so, not that the host
                    // stopped hosting it.
                    view.why = Some(if self.live_stopped_with_huddle(&session) {
                        format!(
                            "Huddle on {}'s computer stopped, and the live session of {label} ended with it",
                            self.person
                        )
                    } else {
                        format!("{} is not hosting {label} now", self.person)
                    });
                }
                self.send_joined(&peer, Some(link), Wire::JoinState { view: Box::new(view) });
            }
            Answer::Again(view) => {
                self.send_joined(&peer, Some(link), Wire::JoinState { view: Box::new(view) });
            }
            Answer::Joined(replaced, drove) => {
                if drove {
                    self.driver_lost(&session, "replaced", None);
                }
                // One who wrote together from the other computer no longer does from it.
                if let Some((p, ..)) = &replaced {
                    self.write_stop(&session, p, "replaced", None);
                }
                if let Some((p, l, view)) = replaced {
                    self.send_joined(&p, Some(l), Wire::JoinState { view: Box::new(view) });
                }
                log(&format!("{person} ({}) joined a hosted session", peer.fmt_short()));
                if came {
                    let label = self.sref_label(&session);
                    self.for_you_event(super::foryou::Thing::came(&person, &label, &session));
                }
                // Back after a short absence: they have what they had, before anything says they only watch.
                self.away_return(&session, &person, &peer, back);
                self.broadcast_view(&session);
                // A live session's state and kept events, after the view that says they joined.
                self.live_joined(&session);
                // One who came in by an invitation that lets them write: they write, with no window or press.
                self.invited_write_on_join(&session, &person, &peer);
                self.longer_on_join(&session, &person, &peer);
                self.joined_changed.notify_waiters();
            }
        }
    }

    /// The label of this machine's session `id`, from the activity log.
    fn sref_label(&self, id: &str) -> String {
        let g = self.inner.lock().unwrap();
        g.store
            .activity_session_key(id)
            .ok()
            .flatten()
            .map(|(_, l)| l)
            .filter(|l| !l.is_empty())
            .unwrap_or_else(|| id.into())
    }

    /// A guest's machine leaves the session `session`.
    pub fn take_join_leave(&self, peer: EndpointId, link: u64, session: String) {
        if self.joined_link_of(&peer) != Some(link) {
            return;
        }
        if self.remove_guest(&session, &peer, Some(link), "left", None, "left") {
            self.broadcast_view(&session);
        }
    }

    /// The link to `peer` closed: it leaves every session it joined on it; a join of this machine's on it ends.
    pub fn joined_link_closed(&self, peer: &EndpointId, link: u64) {
        let sessions: Vec<String> = {
            let st = self.joined.lock().unwrap();
            st.hosted
                .values()
                .filter(|h| h.guests.get(peer).is_some_and(|g| g.link == link))
                .map(|h| h.session.clone())
                .collect()
        };
        for s in sessions {
            // What waited from it is dropped with it, and forgotten as seen: a guest that joins again sends what got no
            // final answer once more (see `joined_link_up`), and it waits again, checked anew. Its suggestions wait on
            // here (`remove_guest`): a guest whose Huddle stopped has nothing left to send again, and its page still
            // says they wait.
            let ids: Vec<String> = {
                let st = self.joined.lock().unwrap();
                let h = st.hosted.get(&s);
                h.map(|h| {
                    h.waiting
                        .iter()
                        .filter(|w| w.signed.by == *peer && w.signed.body.role != Role::Suggest)
                        .map(|w| w.signed.body.id.clone())
                        .collect()
                })
                .unwrap_or_default()
            };
            if self.remove_guest(&s, peer, Some(link), "left (the link closed)", None, "lost") {
                let mut st = self.joined.lock().unwrap();
                for id in &ids {
                    st.seen.remove(id);
                }
                drop(st);
                self.broadcast_view(&s);
            }
        }
        let mut st = self.joined.lock().unwrap();
        if let Some(g) = st.as_guest.as_mut().filter(|g| g.origin == *peer)
            && let Some(v) = g.view.as_mut().filter(|v| v.joined)
        {
            v.joined = false;
            v.why = Some(format!(
                "the link to {}'s machine closed: Huddle joins again by itself once it answers, if {} still hosts it",
                g.host, g.host
            ));
            v.back_soon = true;
            g.link_lost = true;
            g.quiet = false;
            g.rejoining = false;
            let session = g.session.clone();
            let note = format!(
                "the link to {}'s machine closed. Huddle joins again by itself once that machine answers, if {} \
                 still hosts the session.",
                g.host, g.host
            );
            st.push(row("note", &session, note));
            drop(st);
            // Whether it still hosts it is not known until it says so again.
            if let Some(net) = self.net() {
                net.forget_hosted(peer);
            }
            self.joined_changed.notify_waiters();
        }
    }

    /// A link to `peer` that takes joined-session frames is up. When this machine's join of a session there ended
    /// only because the link closed, it asks to join again, once: the host's machine says whether it still hosts it
    /// and still lets this person in (a right taken back, or a session no longer hosted, ends it for good).
    pub fn joined_link_up(self: &Arc<Self>, peer: &EndpointId) {
        // A join still waiting for its first answer: what it sent may have gone into the link before this one, so it
        // asks here too (asked twice on one link, the host answers twice and nothing more). Its own wait goes on.
        let waiting = {
            let st = self.joined.lock().unwrap();
            st.as_guest.as_ref().filter(|g| g.origin == *peer && g.view.is_none()).map(|g| g.session.clone())
        };
        if let Some(session) = waiting {
            self.send_joined(peer, None, Wire::JoinAsk { session, back: false });
            return;
        }
        let ask = {
            let mut st = self.joined.lock().unwrap();
            match st.as_guest.as_mut() {
                Some(g) if g.origin == *peer && g.link_lost && g.view.as_ref().is_some_and(|v| !v.joined) => {
                    g.link_lost = false;
                    g.rejoining = true;
                    Some(g.session.clone())
                }
                _ => None,
            }
        };
        if let Some(session) = ask {
            log(&format!("the link to {} is back: joining its session again", peer.fmt_short()));
            self.live_earlier_rejoin();
            self.send_joined(peer, None, Wire::JoinAsk { session: session.clone(), back: true });
            // The host's machine answers only a person it lets in: no answer in the time a join waits means the
            // session ended there, or the right to watch it did (its host left the team and came back, say).
            let (d, peer) = (self.clone(), *peer);
            tokio::spawn(async move {
                tokio::time::sleep(Duration::from_secs(joined::JOIN_WAIT_SECS)).await;
                d.rejoin_unanswered(&peer, &session);
            });
        }
    }

    /// A join asked again after the link closed got no answer: it ends, saying so.
    fn rejoin_unanswered(&self, peer: &EndpointId, session: &str) {
        // The host's computer answers nobody without a right: this one knows by itself when the time of its own ran out.
        let ran_out = self.longer_mine_ran_out(session);
        let why = {
            let mut st = self.joined.lock().unwrap();
            let Some(g) = st.as_guest.as_mut().filter(|g| g.origin == *peer && g.session == session && g.rejoining)
            else {
                return;
            };
            g.rejoining = false;
            let why = if ran_out {
                "your watch-full grant ended: its time ran out".to_string()
            } else {
                format!(
                    "{}'s computer did not answer when you came back: it may be busy, or the session or your right to watch it ended",
                    g.host
                )
            };
            if let Some(v) = g.view.as_mut() {
                v.why = Some(why.clone());
                v.back_soon = false;
            }
            let note = format!("you are no longer in {}'s session: {why}", g.host);
            st.push(row("note", session, note));
            why
        };
        log(&format!("the join asked again of {} got no answer: it ended", peer.fmt_short()));
        self.live_guest_closed(peer, session, &why);
        self.joined_changed.notify_waiters();
    }

    /// Takes the guest `peer` (joined on `link`, if given) out of the session `id`, its waiting inputs with it. With
    /// `tell`, it is sent a view saying why. If it drove, the host drives again (`lost` is the driver change's why).
    /// Whether it was a guest.
    fn remove_guest(
        &self,
        id: &str,
        peer: &EndpointId,
        link: Option<u64>,
        what: &str,
        tell: Option<&str>,
        lost: &str,
    ) -> bool {
        let drove = {
            let st = self.joined.lock().unwrap();
            st.hosted.get(id).is_some_and(|h| {
                h.guests.get(peer).is_some_and(|g| link.is_none_or(|l| l == g.link))
                    && matches!(&h.driver, Driver::Guest { machine, .. } if machine == peer)
            })
        };
        // Their time may run out before they are back (`longer`): the host then reads that, as for one who is here.
        if lost == "lost" {
            self.longer_gone(id, peer);
        }
        // A computer that stopped answering may be back in a moment: what its guest had is held a short while.
        let held = if lost == "lost" { self.away_hold(id, peer) } else { None };
        if drove {
            self.driver_lost(id, lost, held.as_deref());
        }
        // One who wrote together no longer does: what of theirs waits is dropped and their turn stopped.
        let wrote = self.write_stop(id, peer, self.out_of_team(peer).unwrap_or(lost), held.as_deref());
        let drove = drove || wrote;
        let (g, view) = {
            let mut st = self.joined.lock().unwrap();
            let Some(h) = st.hosted.get_mut(id) else { return false };
            if !h.guests.get(peer).is_some_and(|g| link.is_none_or(|l| l == g.link)) {
                return false;
            }
            let g = h.guests.remove(peer).expect("checked above");
            let before = h.waiting.len();
            // A link lost is not a leave: what they suggest still waits for the host, sent only once they are back
            // (`turn`). What they wrote as the driver goes with the wheel.
            h.waiting.retain(|w| w.signed.by != *peer || (lost == "lost" && w.signed.body.role == Role::Suggest));
            let dropped = before - h.waiting.len();
            let view = tell.map(|why| self.view_closed(h, why));
            let mut note = format!("{} {what}", g.person);
            if dropped > 0 {
                note.push_str(&format!(": {dropped} waiting input{} dropped", if dropped == 1 { "" } else { "s" }));
            }
            // Rate-limited like joins, but for a leave that dropped inputs.
            if dropped > 0 || st.joined_row_due(peer, util::now_ms()) {
                let mut r = row("left", id, note);
                r.person = Some(g.person.clone());
                st.push(r);
            }
            (g, view)
        };
        // Nothing more of the live session goes to them, before anything below says something in it.
        self.live_peer_gone(id, peer);
        if let Some(view) = view {
            self.send_joined(peer, Some(g.link), Wire::JoinState { view: Box::new(view) });
        }
        // What waited for them to answer (`approve`) goes back to the host at once.
        let woke = lost == "lost" && util::woke_within(super::drive::WOKE_MS);
        let gone = if woke {
            "was cut off while this computer stopped answering"
        } else if lost == "lost" {
            "stopped answering"
        } else {
            "left the session"
        };
        self.handed_back(id, &g.person, &format!("{} {gone}", g.person));
        self.wheel_gone(id, &g.person);
        // Why a guest who did not drive is gone, on the host's live page: a computer that stopped answering did not
        // leave, and one taken out of the team did not either. (A driver's going is said by `driver_lost`.)
        if !drove {
            let who = &g.person;
            let said = match (self.out_of_team(peer), lost) {
                (Some("removed"), _) => Some(format!("{who} was taken out of {}.", self.team_shown())),
                (Some(_), _) => Some(format!("{who} left {}.", self.team_shown())),
                (None, "lost") if woke => {
                    Some(format!("This computer stopped answering for a while and lost the link to {who}'s."))
                }
                (None, "lost") => Some(format!("{who}'s computer stopped answering.")),
                _ => None,
            };
            if let Some(text) = said {
                self.live_guest_gone(id, text);
            }
        }
        self.joined_changed.notify_waiters();
        true
    }

    /// Why the teammate's machine `m` is no longer in the team, if it is not: `removed` (someone took it out) or
    /// `left-team` (its person left).
    pub(super) fn out_of_team(&self, m: &EndpointId) -> Option<&'static str> {
        let g = self.inner.lock().unwrap();
        let t = g.team.as_ref()?;
        if t.is_active(m) {
            return None;
        }
        let s = t.members.get(&m.to_string())?;
        Some(if s.by == *m { "left-team" } else { "removed" })
    }

    /// The team's name as people read it.
    pub(super) fn team_shown(&self) -> String {
        self.team_state().map_or_else(|| "the team".into(), |t| t.shown_name())
    }

    /// A guest's signed suggestion (or prompt) for a session hosted here. Checked in order: it is a guest of that
    /// session on this link; the input is signed by it, well formed and for this host, machine, session and repository
    /// (a failure so far gets no receipt); its person is the guest it names; it is fresh and new; and its role's grant
    /// gives it now, within the caps. Then it waits for the host, with a code.
    pub fn take_guest_send(self: &Arc<Self>, peer: EndpointId, link: u64, s: Signed<GuestInput>, text: String) {
        if self.joined_link_of(&peer) != Some(link) {
            return;
        }
        let Some(team) = self.team_state() else { return };
        let b = &s.body;
        // (a)
        let hosted = {
            let st = self.joined.lock().unwrap();
            st.hosted.get(&b.session).and_then(|h| {
                let g = h.guests.get(&peer).filter(|g| g.link == link)?;
                Some((h.session.clone(), h.repo.clone(), g.person.clone()))
            })
        };
        let Some((session, repo, guest)) = hosted else {
            return log(&format!("input from {}: not a guest of that session on this link, refused", peer.fmt_short()));
        };
        // (b)
        let domain = grant::domain(&team);
        let formed = if s.by != peer {
            Err("not signed by the machine that sent it".to_string())
        } else if !s.verify(&domain, joined::INPUT_KIND) {
            Err("its signature does not verify".to_string())
        } else {
            joined::well_formed_input(&s, &text).and_then(|()| {
                if b.host != self.person || b.origin != self.key.public() || b.session != session || b.repo != repo {
                    Err("it is for another host, machine, session or repository".to_string())
                } else {
                    Ok(())
                }
            })
        };
        if let Err(why) = formed {
            return log(&format!("input from {} refused, no receipt: {why}", peer.fmt_short()));
        }
        let now = util::now_ms();
        let refused = |why: String| self.refuse_input(&peer, link, &session, &guest, &b.id, &why);
        // (c)
        let active = team.is_active(&peer) && team.member(&peer).is_some_and(|m| m.person == b.guest);
        if !active || guest != b.guest {
            return refused("it names another person than the machine's".into());
        }
        // (d)
        if (now - b.sent_at).abs() > grant::SKEW_MS {
            return refused("its clock is more than 5 minutes off this machine's".into());
        }
        let used = self.inner.lock().unwrap().store.approval_used(&b.id).unwrap_or(true);
        {
            let mut st = self.joined.lock().unwrap();
            if used || st.seen.contains_key(&b.id) {
                // Sent again by a guest that joined again after its link closed, its receipt lost with the link: where
                // it stands, again, and nothing else.
                let waits = st
                    .hosted
                    .get(&session)
                    .is_some_and(|h| h.waiting.iter().any(|w| w.signed.body.id == b.id && w.signed.by == peer));
                drop(st);
                if waits {
                    let w = Wire::GuestReceipt {
                        id: b.id.clone(),
                        state: "queued".into(),
                        note: format!("waiting for {}", self.person),
                    };
                    self.send_joined(&peer, Some(link), w);
                    return;
                }
                let kept = self.receipts_sent.lock().unwrap().get(&b.id).map(|(_, s, n)| (s.clone(), n.clone()));
                if let Some((state, note)) = kept {
                    self.send_joined(&peer, Some(link), Wire::GuestReceipt { id: b.id.clone(), state, note });
                    return;
                }
                return refused("it was already received".into());
            }
            st.seen.insert(b.id.clone(), now);
        }
        match b.role {
            // (e)
            Role::Suggest => {
                let sref = SessionRef { session: session.clone(), repo };
                if !self.may_use_under(&guest, &peer, Right::WatchFull, &sref, now, &b.grant) {
                    return refused("the watch-full grant it is sent under does not give this session now".into());
                }
                let queued = {
                    let mut st = self.joined.lock().unwrap();
                    let code = fresh_code(&st);
                    let Some(h) = st.hosted.get_mut(&session) else { return };
                    let all = h.waiting.iter().filter(|w| w.signed.body.role == Role::Suggest).count();
                    let theirs =
                        h.waiting.iter().filter(|w| w.signed.by == peer && w.signed.body.role == Role::Suggest);
                    if all >= joined::MAX_SUGGESTIONS {
                        Err(format!("{} suggestions are waiting already", joined::MAX_SUGGESTIONS))
                    } else if theirs.count() >= joined::MAX_SUGGESTIONS_PER_GUEST {
                        Err(format!("{} of your suggestions are waiting already", joined::MAX_SUGGESTIONS_PER_GUEST))
                    } else {
                        let order = h.together.next_order();
                        let p =
                            Pending { signed: s.clone(), text: text.clone(), code: code.clone(), arrived: now, order };
                        h.waiting.push_back(p);
                        h.suggested.push_back((peer, b.id.clone()));
                        while h.suggested.len() > joined::MAX_GUESTS * joined::MAX_MINE {
                            h.suggested.pop_front();
                        }
                        let mut r = row("suggestion", &session, format!("suggestion from {guest} [{code}]"));
                        (r.person, r.code, r.text, r.state) =
                            (Some(guest.clone()), Some(code), Some(text.clone()), Some("waiting".into()));
                        st.push(r);
                        Ok(())
                    }
                };
                match queued {
                    Ok(()) => {
                        let note = format!("waiting for {}", self.person);
                        let w = Wire::GuestReceipt { id: b.id.clone(), state: "queued".into(), note };
                        self.send_joined(&peer, Some(link), w);
                        self.joined_changed.notify_waiters();
                    }
                    Err(why) => refused(why),
                }
            }
            // (f) A driver's prompt (`daemon::drive`).
            Role::Drive => self.take_drive_input(peer, link, &s, text, &session, repo, &guest, now),
        }
    }

    /// Tells the guest `peer` its input `id` was refused, and why; the host's view says so too, a few times a minute.
    pub(super) fn refuse_input(&self, peer: &EndpointId, link: u64, session: &str, guest: &str, id: &str, why: &str) {
        log(&format!("input from {guest} ({}) refused: {why}", peer.fmt_short()));
        let w = Wire::GuestReceipt { id: id.to_string(), state: "refused".into(), note: why.to_string() };
        self.send_joined(peer, Some(link), w);
        let mut st = self.joined.lock().unwrap();
        if st.refused_row_due(peer, util::now_ms()) {
            let mut r = row("receipt", session, format!("{guest}'s input {} was refused: {why}", short(id)));
            (r.person, r.state) = (Some(guest.to_string()), Some("refused".into()));
            st.push(r);
            drop(st);
            self.joined_changed.notify_waiters();
        }
    }

    /// The waiting input with this code, released into its session: the text `huddle turn` prints there. Only while
    /// its guest is still a guest on the same link, under a grant that still gives it; a driver's prompt also only while
    /// its guest still drives at the epoch it was sent under (`drive_fault`), in forward mode. Each release is written
    /// to the approval record, once: a code whose input the record already holds is refused.
    pub(super) fn turn(&self, code: &str, claude_session: Option<&str>) -> Result<TurnText> {
        let found = {
            let st = self.joined.lock().unwrap();
            st.hosted.values().find_map(|h| {
                let p = h.waiting.iter().find(|p| confirm::code_matches(code, &p.code))?;
                Some((h.session.clone(), h.key.clone(), h.label.clone(), h.repo.clone(), h.agent.clone(), p.clone()))
            })
        };
        let shown = util::one_line(code, 16);
        let Some((session, key, label, repo, agent, p)) = found else {
            bail!("No waiting suggestion or prompt has code {shown} here.");
        };
        if agent == crate::agent::CLAUDE_CODE
            && let Some(c) = claude_session
            && key != format!("{}:{c}", crate::agent::CLAUDE_CODE)
        {
            bail!("Code {shown} is for {label}: run it in that session.");
        }
        let b = &p.signed.body;
        let peer = p.signed.by;
        let now = util::now_ms();
        let team = self.team_state().ok_or_else(|| anyhow!("not in a team"))?;
        let link = {
            let st = self.joined.lock().unwrap();
            st.hosted.get(&session).and_then(|h| h.guests.get(&peer)).filter(|g| g.person == b.guest).map(|g| g.link)
        };
        let sref = SessionRef { session: session.clone(), repo };
        let right = match b.role {
            Role::Suggest => Right::WatchFull,
            Role::Drive => Right::Drive,
        };
        // A suggestion waits on for a guest whose link closed (`joined_link_closed`): it may go while they are away,
        // and its receipt reaches them once they are back. A prompt to drive needs them in the session now.
        let person_ok = (link.is_some() || b.role == Role::Suggest)
            && team.is_active(&peer)
            && team.member(&peer).is_some_and(|m| m.person == b.guest);
        let grant_ok = person_ok && self.may_use_under(&b.guest, &peer, right, &sref, now, &b.grant);
        let fault = {
            let mut st = self.joined.lock().unwrap();
            let Some(h) = st.hosted.get_mut(&session) else { bail!("{label} is no longer hosted here.") };
            let Some(i) = h.waiting.iter().position(|w| w.code == p.code) else {
                bail!("No waiting suggestion or prompt has code {shown} here.");
            };
            if b.role == Role::Drive && h.mode == Mode::Direct && h.driver.person() == Some(b.guest.as_str()) {
                bail!("{}'s prompt {shown} goes into the session by itself (direct mode).", b.guest);
            }
            let fault = if !person_ok {
                Some(format!("{} may no longer send it: their join ended", b.guest))
            } else if !grant_ok {
                Some(format!("{} may no longer send it: their grant no longer gives them this session", b.guest))
            } else if b.role == Role::Drive {
                super::drive::drive_fault(h, &p.signed, &self.person)
                    .or((h.mode != Mode::Forward).then(|| "the session is in direct mode now".to_string()))
            } else {
                None
            };
            h.waiting.remove(i);
            fault
        };
        let row_of = |note: String, state: &str| {
            let mut r = row("receipt", &session, note);
            (r.person, r.code, r.state) = (Some(b.guest.clone()), Some(p.code.clone()), Some(state.into()));
            r
        };
        if let Some(why) = fault {
            self.joined_push(row_of(
                format!("{}'s {} {} was dropped: {why}", b.guest, b.role.noun(), p.code),
                "dropped",
            ));
            let w = Wire::GuestReceipt { id: b.id.clone(), state: "dropped".into(), note: format!("not sent: {why}") };
            self.send_joined(&peer, link, w);
            if b.role == Role::Drive {
                self.record_refused(&p.signed, &format!("dropped at release: {why}"));
            }
            bail!("{}'s {} {shown} can no longer be sent: {why}. It is dropped.", b.guest, b.role.noun());
        }
        if let Err(why) = self.record_guest_turn(&p.signed, &p.text, "forward") {
            self.joined_push(row_of(
                format!("{}'s {} {} was not sent: {why}", b.guest, b.role.noun(), p.code),
                "failed",
            ));
            let w = Wire::GuestReceipt { id: b.id.clone(), state: "failed".into(), note: format!("not sent: {why}") };
            self.send_joined(&peer, link, w);
            bail!("{}'s {} {shown} was not sent: {why}.", b.guest, b.role.noun());
        }
        {
            let mut st = self.joined.lock().unwrap();
            if let Some(key) = st.hosted.get(&session).map(|h| h.key.clone()) {
                st.halts.remove(&key);
            }
            st.push(row_of(format!("you forwarded {}'s {} {}", b.guest, b.role.noun(), p.code), "released"));
        }
        self.save_halts();
        if b.role == Role::Drive {
            self.wheel_turn_began(&session, Some(&b.guest));
        }
        self.joined_changed.notify_waiters();
        let note = format!("{} forwarded it into the session", self.person);
        self.send_joined(&peer, link, Wire::GuestReceipt { id: b.id.clone(), state: "released".into(), note });
        log(&format!("{}'s {} forwarded into {label}", b.guest, b.role.noun()));
        Ok(TurnText { session, label, text: crate::render::guest_turn_text(b, &p.text) })
    }

    /// Drops the waiting input with this code; its guest is told.
    pub(super) fn ignore(&self, code: &str) -> Result<String> {
        let shown = util::one_line(code, 16);
        let p = {
            let mut st = self.joined.lock().unwrap();
            let found = st.hosted.values_mut().find_map(|h| {
                let i = h.waiting.iter().position(|p| confirm::code_matches(code, &p.code))?;
                Some((h.session.clone(), h.waiting.remove(i)?))
            });
            let Some((session, p)) = found else { bail!("No waiting suggestion or prompt has code {shown} here.") };
            let b = &p.signed.body;
            let mut r = row("receipt", &session, format!("you dropped {}'s {} {}", b.guest, b.role.noun(), p.code));
            (r.person, r.code, r.state) = (Some(b.guest.clone()), Some(p.code.clone()), Some("ignored".into()));
            st.push(r);
            (session, p)
        };
        let (session, p) = p;
        self.keep_aside(&session, &p, "");
        self.joined_changed.notify_waiters();
        if p.signed.body.role == Role::Drive {
            self.record_refused(&p.signed, &format!("ignored by {}", self.person));
        }
        let b = &p.signed.body;
        let note = format!("{} dropped it", self.person);
        let told = self.send_joined(
            &p.signed.by,
            None,
            Wire::GuestReceipt { id: b.id.clone(), state: "ignored".into(), note },
        );
        // Said as it is: the guest's computer heard it now, or hears what became of it when its link is back.
        Ok(if told {
            format!(
                "Turned down {}'s {}. Nothing of it went in; {} sees that under what they wrote.",
                b.guest,
                b.role.noun(),
                b.guest
            )
        } else {
            format!(
                "Turned down {}'s {}. Nothing of it went in; {}'s computer is not connected now.",
                b.guest,
                b.role.noun(),
                b.guest
            )
        })
    }

    /// Every `joined::TICK_SECS`: waiting inputs that waited too long are dropped, guests whose watch-full grant no
    /// longer gives them the session leave, and old input ids are forgotten.
    pub(super) async fn joined_loop(self: Arc<Self>) {
        loop {
            tokio::time::sleep(Duration::from_secs(joined::TICK_SECS)).await;
            self.joined_tick(util::now_ms());
        }
    }

    pub(super) fn joined_tick(&self, now: i64) {
        let expired: Vec<Pending> = {
            let mut st = self.joined.lock().unwrap();
            st.seen.retain(|_, at| now - *at < joined::SEEN_KEEP_MS);
            let mut out = Vec::new();
            let mut rows = Vec::new();
            for h in st.hosted.values_mut() {
                while h.waiting.front().is_some_and(|p| now - p.arrived > joined::QUEUE_TTL_MS) {
                    let p = h.waiting.pop_front().expect("checked");
                    let b = &p.signed.body;
                    let mut r = row(
                        "receipt",
                        &h.session,
                        format!("{}'s {} {} waited too long: dropped", b.guest, b.role.noun(), p.code),
                    );
                    (r.person, r.code, r.state) = (Some(b.guest.clone()), Some(p.code.clone()), Some("dropped".into()));
                    rows.push(r);
                    out.push(p);
                }
            }
            for r in rows {
                st.push(r);
            }
            out
        };
        for p in &expired {
            let w = Wire::GuestReceipt {
                id: p.signed.body.id.clone(),
                state: "dropped".into(),
                note: "it waited too long".into(),
            };
            self.send_joined(&p.signed.by, None, w);
            if p.signed.body.role == Role::Drive {
                self.record_refused(&p.signed, "it waited too long");
            }
        }
        if !expired.is_empty() {
            self.joined_changed.notify_waiters();
        }
        self.drive_check_grants(None, now);
        self.joined_check_grants(None, now);
        self.longer_gone_check(now);
        self.away_check(now);
    }

    /// A grant was revoked or voided here: a driver under it no longer drives, and guests in under it leave, at once.
    pub(super) fn joined_grant_ended(&self, id: &str) {
        self.drive_check_grants(Some(id), util::now_ms());
        self.joined_check_grants(Some(id), util::now_ms());
        self.longer_gone_check(util::now_ms());
        self.away_check(util::now_ms());
    }

    /// Guests (in under the grant `only`, if given) whose watch-full grant no longer gives them their session leave.
    fn joined_check_grants(&self, only: Option<&str>, now: i64) {
        let guests: Vec<(String, Option<String>, EndpointId, String, String)> = {
            let st = self.joined.lock().unwrap();
            st.hosted
                .values()
                .flat_map(|h| {
                    h.guests
                        .iter()
                        .filter(|(_, g)| only.is_none_or(|id| g.watch_grant == id))
                        .map(|(p, g)| (h.session.clone(), h.repo.clone(), *p, g.person.clone(), g.watch_grant.clone()))
                })
                .collect()
        };
        for (session, repo, peer, person, grant) in guests {
            let sref = SessionRef { session: session.clone(), repo };
            if !self.may_use_under(&person, &peer, Right::WatchFull, &sref, now, &grant) {
                // Its time ran out and another right still lets them watch: they stay, under that one. (One taken back
                // is taken back: they leave.)
                if self.longer_ran_out(&grant, now)
                    && let Some(other) = self.may_use(&person, &peer, Right::WatchFull, &sref, now)
                {
                    if let Some(g) =
                        self.joined.lock().unwrap().hosted.get_mut(&session).and_then(|h| h.guests.get_mut(&peer))
                    {
                        g.watch_grant = other;
                    }
                    self.broadcast_view(&session);
                    continue;
                }
                // Why, as the guest's page says it: taken back, or its time ran out ("grant ended" first, which an
                // older guest's page reads).
                let row = {
                    let g = self.inner.lock().unwrap();
                    g.team.as_ref().and_then(|t| g.store.grant(&crate::grant::domain(t), &grant).ok().flatten())
                };
                let why = match &row {
                    Some((_, _, Some(_))) => "your watch-full grant ended: it was taken back",
                    Some((s, at, None)) if now >= crate::grant::effective_expiry(&s.body, *at) => {
                        "your watch-full grant ended: its time ran out"
                    }
                    _ => "your watch-full grant ended",
                };
                let mut lost = vec![Right::WatchFull];
                if self.drives(&session, &person) {
                    lost.push(Right::Drive);
                }
                if self.handed_grant(&session).is_some_and(|h| h.0 == person) {
                    lost.push(Right::Approve);
                }
                self.longer_over(&session, &person, &peer, &grant, &lost, now);
                let what = "left: their watch-full grant ended";
                if self.remove_guest(&session, &peer, None, what, Some(why), "grant-ended") {
                    self.broadcast_view(&session);
                }
            }
        }
    }

    /// Whether the session `id` is hosted here with a guest in it.
    pub(super) fn hosted_has_guests(&self, id: &str) -> bool {
        self.joined.lock().unwrap().hosted.get(id).is_some_and(|h| !h.guests.is_empty())
    }

    /// The guest machines of the hosted session `id`.
    pub(super) fn hosted_guests(&self, id: &str) -> Vec<EndpointId> {
        self.joined.lock().unwrap().hosted.get(id).map(|h| h.guests.keys().copied().collect()).unwrap_or_default()
    }

    // The guest's side.

    /// The session `s` of `host`'s, from what this machine's activity log holds of them: by label, or by activity id
    /// or a unique start of one (6 characters or more). Its machine, activity id, label and repository.
    pub(super) fn resolve_remote_session(
        &self,
        host: &str,
        s: &str,
    ) -> Result<(EndpointId, String, String, Option<String>)> {
        let rows = self.inner.lock().unwrap().store.activity_sessions_of(host)?;
        let up = s.to_uppercase();
        let matches: Vec<_> = rows
            .into_iter()
            .filter(|(_, id, label, _, _)| label == s || *id == up || (up.len() >= 6 && id.starts_with(&up)))
            .collect();
        let named = |m: &[(String, String, String, Option<String>, String)]| {
            m.iter().map(|(_, id, label, ..)| format!("{label} ({})", short(id))).collect::<Vec<_>>().join(", ")
        };
        match matches.as_slice() {
            [] => bail!(
                "This machine has seen no session of {host}'s called {s}: run `{0} watch --person {host}` to see their \
                 sessions, and use a name or id from it. A name `{0} who` shows can differ: once Claude Code titles \
                 a session, `who` shows the title, which never reaches the activity log; `{0} host` prints the name \
                 to join by.",
                crate::CLI
            ),
            [(origin, id, label, repo, _)] => {
                let origin: EndpointId =
                    origin.parse().map_err(|_| anyhow!("{s}: its machine is not readable here"))?;
                Ok((origin, id.clone(), label.clone(), repo.clone()))
            }
            more => bail!("{s} names more than one session of {host}'s: {}. Use the id.", named(more)),
        }
    }

    /// Whether this machine holds a live watch-full grant from `host` that covers the session `id`, naming this machine.
    pub(super) fn holds_watch_grant(&self, team: &TeamState, host: &str, id: &str) -> bool {
        let (me, now) = (self.key.public(), util::now_ms());
        let entry = team.members.get(&me.to_string()).map(|m| m.body.ts);
        let rows = self.inner.lock().unwrap().store.grants(&grant::domain(team)).unwrap_or_default();
        rows.iter().any(|(signed, received_at, reason)| {
            let b = &signed.body;
            b.grantee == self.person
                && b.grantor == host
                && b.right == Right::WatchFull
                && reason.is_none()
                && now < grant::effective_expiry(b, *received_at)
                && b.to.iter().any(|p| p.endpoint == me && Some(p.entry) == entry)
                && b.session.as_ref().is_none_or(|s| s.session == id)
        })
    }

    /// Joins `host`'s session `session` while the connection `conn` lasts: waits up to `joined::JOIN_WAIT_SECS` for the
    /// host's machine to say it is in.
    pub(super) async fn join_session(&self, conn: u64, host: &str, session: &str) -> Result<JoinedView> {
        let team = self.team_state().ok_or_else(|| anyhow!("not in a team"))?;
        let host = util::slug(host);
        if host == self.person {
            bail!("That is your own session: run `{} host {session}` to host it.", crate::CLI);
        }
        if !team.active().any(|m| m.person == host) {
            bail!("{host} is not in the team.");
        }
        let (origin, id, label, _repo) = self.resolve_remote_session(&host, session)?;
        if !self.holds_watch_grant(&team, &host, &id) {
            bail!(
                "You hold no live watch-full grant from {host} for {label}: ask {host} to run `{} grant {} watch-full \
                 --session {label}`.",
                crate::CLI,
                self.person
            );
        }
        let machine = team.member(&origin).map_or_else(|| origin.fmt_short().to_string(), |m| m.machine.clone());
        if self.joined_link_of(&origin).is_none() {
            // In the page's words: the link is what is missing now (a network cut, its Huddle stopped), and it can be
            // asked again; an old Huddle there is the rare case, said last.
            bail!(
                "{host}'s computer ({machine}) cannot be reached now: join again once it answers. (If it can be \
                 reached, its Huddle may be too old to share a live session.)"
            );
        }
        let before = {
            let mut st = self.joined.lock().unwrap();
            let before = st.as_guest.take();
            st.as_guest = Some(GuestSide {
                origin,
                host: host.clone(),
                session: id.clone(),
                view: None,
                conn,
                sent: HashMap::new(),
                unanswered: HashMap::new(),
                link_lost: false,
                quiet: false,
                rejoining: false,
            });
            before
        };
        if let Some(b) = before {
            self.send_joined(&b.origin, None, Wire::JoinLeave { session: b.session });
        }
        self.live_guest_left_for(&origin, &id, &label);
        // A new join asks for the earlier turns it does not hold yet.
        self.live_earlier_rejoin();
        self.send_joined(&origin, None, Wire::JoinAsk { session: id.clone(), back: false });
        let deadline = tokio::time::Instant::now() + Duration::from_secs(joined::JOIN_WAIT_SECS);
        loop {
            let changed = self.joined_changed.notified();
            tokio::pin!(changed);
            changed.as_mut().enable();
            let view = {
                let st = self.joined.lock().unwrap();
                match &st.as_guest {
                    Some(g) if g.conn == conn && g.session == id => g.view.clone(),
                    // Another page or terminal of this computer joined meanwhile: one live session at a time.
                    Some(g) => bail!(
                        "This computer joined {} from another page meanwhile, and is in one live session at a time.",
                        g.view.as_ref().map_or(g.session.as_str(), |v| v.label.as_str())
                    ),
                    None => bail!("This computer left {label} from another page meanwhile."),
                }
            };
            match view {
                Some(v) if v.joined => {
                    self.joined_answers_knock(&host, &id);
                    return Ok(v);
                }
                Some(v) => {
                    self.joined_clear_guest(conn);
                    bail!(
                        "{machine} did not let you join {label}: {}.",
                        v.why.unwrap_or_else(|| "no reason given".into())
                    );
                }
                None => {}
            }
            if tokio::time::Instant::now() >= deadline {
                self.joined_clear_guest(conn);
                bail!(
                    "{host}'s computer ({machine}) did not answer yet: it may be busy, so try again. If that does not \
                     help, {label} is not live now (`{} host {label}` there), or you hold no live watch-full grant for \
                     it or are not in its project.",
                    crate::CLI
                );
            }
            let _ = tokio::time::timeout_at(deadline, changed).await;
        }
    }

    /// Whether this machine's join of `session` on `origin` was ended by the other side: the host's machine said so,
    /// or the link to it closed. (A join this machine left, or replaced, is not one.)
    pub(super) fn join_ended_with(&self, origin: &EndpointId, session: &str) -> bool {
        let st = self.joined.lock().unwrap();
        st.as_guest
            .as_ref()
            .is_some_and(|g| g.origin == *origin && g.session == session && g.view.as_ref().is_some_and(|v| !v.joined))
    }

    /// Whether this machine is in a session hosted on `peer` now.
    pub fn guest_of(&self, peer: &EndpointId) -> bool {
        let st = self.joined.lock().unwrap();
        st.as_guest.as_ref().is_some_and(|g| g.origin == *peer && g.view.as_ref().is_some_and(|v| v.joined))
    }

    /// The computer that hosts the session this machine is in does not answer, or answers again.
    pub fn host_quiet(&self, peer: &EndpointId, quiet: bool) {
        {
            let mut st = self.joined.lock().unwrap();
            let Some(g) = st.as_guest.as_mut().filter(|g| g.origin == *peer && g.quiet != quiet) else { return };
            g.quiet = quiet;
        }
        log(&format!("{} {}", peer.fmt_short(), if quiet { "does not answer" } else { "answers again" }));
        self.live_changed.notify_waiters();
    }

    /// Whether the host of `session` on `origin`, which this machine is in, does not answer now.
    pub(super) fn host_is_quiet(&self, origin: &EndpointId, session: &str) -> bool {
        let st = self.joined.lock().unwrap();
        st.as_guest.as_ref().is_some_and(|g| g.origin == *origin && g.session == session && g.quiet)
    }

    /// Forgets this machine's join through `conn`, telling the host's machine.
    fn joined_clear_guest(&self, conn: u64) {
        let g = {
            let mut st = self.joined.lock().unwrap();
            match &st.as_guest {
                Some(g) if g.conn == conn => st.as_guest.take(),
                _ => None,
            }
        };
        if let Some(g) = g {
            self.send_joined(&g.origin, None, Wire::JoinLeave { session: g.session });
        }
    }

    /// The guest who drives hands the wheel back: the drive grant the host's machine named in its join state is taken
    /// back (signed, sent to the host's machine, which then drives again), as the join view's `:give-back` does.
    pub(super) fn live_guest_give_back(&self) -> Result<String> {
        let (grant, host) = {
            let st = self.joined.lock().unwrap();
            let g = st.as_guest.as_ref().ok_or_else(|| anyhow!("You have joined no live session."))?;
            (g.view.as_ref().and_then(|v| v.drive_grant.clone()), g.host.clone())
        };
        let Some(grant) = grant else { bail!("You do not drive: there is nothing to give back.") };
        self.foryou_gave_back();
        if self.grant_take(Some(grant), None, None, false)?.is_empty() {
            bail!("Your drive grant has ended already: {host} drives again.");
        }
        Ok(format!("You gave the wheel back. {host} drives again."))
    }

    /// The session this machine is in as a guest, as `(host, label)`: what a page is told it was in when it is no
    /// longer in the team.
    pub(super) fn guest_was_in(&self) -> Option<(String, String)> {
        let st = self.joined.lock().unwrap();
        let g = st.as_guest.as_ref()?;
        Some((g.host.clone(), g.view.as_ref().map_or_else(|| g.session.clone(), |v| v.label.clone())))
    }

    /// What the host's machine says of this machine's join: taken only from the machine joined, about the session
    /// joined, from the host it names.
    pub fn take_join_state(&self, peer: EndpointId, view: JoinedView) {
        let Some(team) = self.team_state() else { return };
        let host = team.member(&peer).filter(|_| team.is_active(&peer)).map(|m| m.person.clone());
        let mut st = self.joined.lock().unwrap();
        let Some(g) = st.as_guest.as_mut() else { return };
        if g.origin != peer
            || host.as_deref() != Some(view.host.as_str())
            || g.host != view.host
            || g.session != view.session
        {
            drop(st);
            return log(&format!("join state from {} not for this machine's join: ignored", peer.fmt_short()));
        }
        // No longer in it: the live stream the page shows ends here, saying why.
        if !view.joined {
            let (origin, session) = (g.origin, g.session.clone());
            let why = view.why.clone().unwrap_or_else(|| "the host's machine closed it".into());
            drop(st);
            // Its Huddle stops: nothing there is hosted until it says so again.
            if why.contains("machine restarted")
                && let Some(net) = self.net()
            {
                net.forget_hosted(&origin);
            } else if (why.contains("is not hosting") || why.contains("computer stopped"))
                && let Some(net) = self.net()
            {
                // Not hosted there now: no page offers to join it until its host says it hosts it again.
                net.forget_hosted_session(&origin, &session, &view.label);
            }
            self.live_guest_closed(&origin, &session, &why);
            st = self.joined.lock().unwrap();
        }
        let Some(g) = st.as_guest.as_mut() else { return };
        // Back in after the link closed: what no receipt answered is sent again, once (the host's machine knows each
        // input by its id, so one it took before is not taken twice). One too old for the host to take is said lost.
        let mut again = Vec::new();
        let mut lost = Vec::new();
        let mut waits = Vec::new();
        let mut told: Vec<Became> = Vec::new();
        if std::mem::take(&mut g.rejoining) && view.joined {
            let now = util::now_ms();
            for (id, (signed, text)) in g.unanswered.drain() {
                // The host's machine says where it stands: nothing is sent again, and nothing is lost.
                match view.mine.iter().flatten().find(|m| m.id == id) {
                    Some(m) if m.state == "queued" => {
                        waits.push((id, (signed, text)));
                        continue;
                    }
                    Some(m) => {
                        waits.push((id, (signed, text)));
                        told.push(m.clone());
                        continue;
                    }
                    None => {}
                }
                if now - signed.body.sent_at < RESEND_MAX_MS {
                    again.push((signed, text));
                } else {
                    let waited = g.sent.get(&id).is_some_and(|(_, s)| s == "queued");
                    lost.push((id, signed.body.role, waited));
                }
            }
            g.unanswered.extend(waits);
            again.sort_by_key(|(s, _)| s.body.sent_at);
        }
        let back = !again.is_empty() || !lost.is_empty() || (view.joined && g.view.as_ref().is_some_and(|v| !v.joined));
        let before = g.view.replace(view.clone());
        let note = match &before {
            _ if view.joined && back => Some(format!(
                "back in {}'s session {}{}",
                view.host,
                view.label,
                if again.is_empty() {
                    String::new()
                } else {
                    format!(": sent again what {} had not answered ({})", view.host, again.len())
                }
            )),
            _ if !view.joined => {
                Some(format!("you are no longer in {}'s session: {}", view.host, view.why.clone().unwrap_or_default()))
            }
            None => Some(format!(
                "joined {}'s session {} as {}. {} drives.",
                view.host,
                view.label,
                view.you,
                view.driver.clone().unwrap_or_else(|| view.host.clone())
            )),
            Some(b) if b.driver != view.driver || b.you != view.you || b.epoch != view.epoch => {
                Some(driver_note(&view))
            }
            Some(b) if b.guests != view.guests => Some(format!("in the session now: {}", view.guests.join(", "))),
            _ => None,
        };
        // The wheel given to them, or gone from them (not when they gave it back themselves).
        let wheel = match &before {
            Some(b) if view.joined && b.you != view.you && view.you == "driver" => Some(true),
            Some(b) if view.joined && b.you == "driver" && view.you != "driver" => Some(false),
            _ => None,
        };
        if let Some(note) = note {
            let changed = before.as_ref().is_some_and(|b| b.driver != view.driver || b.you != view.you);
            let kind = if before.is_some() && view.joined && changed { "driver" } else { "note" };
            st.push(row(kind, &view.session, note));
        }
        for (id, role, waited) in &lost {
            if let Some(g) = st.as_guest.as_mut() {
                g.sent.insert(id.clone(), (*role, "lost".into()));
            }
            let said = if *waited {
                format!(
                    "{}'s computer dropped your {} {} when the link closed: send it again",
                    view.host,
                    role.noun(),
                    short(id)
                )
            } else {
                format!("your {} {} did not reach {}: send it again", role.noun(), short(id), view.host)
            };
            let mut r = row("receipt", &view.session, said);
            (r.code, r.state) = (Some(id.clone()), Some("lost".into()));
            st.push(r);
        }
        if let Some(g) = st.as_guest.as_mut() {
            for (signed, text) in &again {
                g.unanswered.insert(signed.body.id.clone(), (signed.clone(), text.clone()));
            }
        }
        drop(st);
        for (signed, text) in again {
            self.send_joined(&peer, None, Wire::GuestSend { input: Box::new(signed), text });
        }
        for m in told {
            self.receipt_taken(peer, m.id, m.state, m.note, Some(m.at), true);
        }
        self.mine_back(peer, &view);
        self.joined_changed.notify_waiters();
        match wheel {
            Some(true) => self.for_you_event(super::foryou::Thing::wheel(
                (&view.host, &view.agent),
                &view.label,
                &view.session,
                true,
            )),
            Some(false) if !self.foryou_gave_back_lately() => self.for_you_event(super::foryou::Thing::wheel(
                (&view.host, &view.agent),
                &view.label,
                &view.session,
                false,
            )),
            _ => {}
        }
    }

    /// Refuses unless the session this person is in as a guest is `sel` (its id or label): what they write at one
    /// session's page must never reach another they joined since.
    pub(super) fn guest_is_in(&self, sel: &str) -> Result<()> {
        let st = self.joined.lock().unwrap();
        let Some(v) = st.as_guest.as_ref().and_then(|g| g.view.as_ref()).filter(|v| v.joined) else { return Ok(()) };
        if v.session != sel && v.label != sel {
            bail!("You left this session when you joined {}: nothing was sent. Join it again to write here.", v.label);
        }
        Ok(())
    }

    /// Signs and sends a line the guest typed: a suggestion, or (Part B) a driver's prompt.
    pub(super) fn guest_send(&self, text: &str, role: Role) -> Result<JoinRow> {
        let team = self.team_state().ok_or_else(|| anyhow!("not in a team"))?;
        let view = {
            let st = self.joined.lock().unwrap();
            st.as_guest.as_ref().and_then(|g| g.view.clone()).filter(|v| v.joined || v.back_soon)
        };
        if let Some(v) = view.as_ref().filter(|v| v.back_soon) {
            bail!(
                "The connection to {0}'s computer is gone: nothing was sent. Huddle joins again by itself once {0}'s \
                 computer answers.",
                v.host
            );
        }
        let view =
            view.ok_or_else(|| anyhow!("You are not in a joined session: run `{} join-session`.", crate::CLI))?;
        if let Some(why) = self.live_guest_lost(&view.origin, &view.session) {
            bail!(why);
        }
        // Pasted Windows line ends: a carriage return is a control character, which an input may not hold.
        let text = text.replace("\r\n", "\n");
        let text = text.trim_end();
        if text.trim().is_empty() {
            bail!("Nothing to send.");
        }
        let (grant, epoch) = match role {
            Role::Suggest => (view.watch_grant.clone(), 0),
            Role::Drive => match &view.drive_grant {
                // Writing together: the epoch and grant the host gave this person (`daemon::write`).
                _ if view.write.is_some() => {
                    let w = view.write.as_ref().expect("checked");
                    (w.grant.clone(), w.epoch)
                }
                Some(g) if view.you == "driver" => (g.clone(), view.epoch),
                _ => bail!(
                    "You are not the driver: {} drives.",
                    view.driver.clone().unwrap_or_else(|| view.host.clone())
                ),
            },
        };
        // An end-to-end test stands in for a prompt signed before the driver right changed (debug builds only).
        #[cfg(debug_assertions)]
        let epoch = match crate::paths::env_var_os("TEST_STALE_EPOCH") {
            Some(_) if role == Role::Drive => epoch.saturating_sub(1),
            _ => epoch,
        };
        let mut nonce = [0u8; 16];
        getrandom::fill(&mut nonce).map_err(|e| anyhow!("no randomness: {e}"))?;
        let body = GuestInput {
            v: 1,
            id: ulid::Ulid::generate().to_string(),
            nonce: nonce.iter().map(|b| format!("{b:02x}")).collect(),
            role,
            guest: self.person.clone(),
            host: view.host.clone(),
            origin: view.origin,
            session: view.session.clone(),
            repo: view.repo.clone(),
            grant,
            epoch,
            text_hash: joined::text_hash(text),
            text_len: text.chars().count() as u32,
            sent_at: util::now_ms(),
        };
        let signed = joined::sign(body, &self.key, &grant::domain(&team));
        joined::well_formed_input(&signed, text).map_err(|why| anyhow!("Not sent: {why}."))?;
        let id = signed.body.id.clone();
        let w = Wire::GuestSend { input: Box::new(signed.clone()), text: text.to_string() };
        if !self.send_joined(&view.origin, None, w) {
            bail!("Not sent: {}'s machine is not connected now.", view.host);
        }
        // This machine's own word that it sent it: a witness for the host's record (`huddle approvals verify`).
        let refs = super::record::Refs { request: Some(&id), session: Some(&view.session), call: None };
        let body = crate::approval::RecordBody::GuestSent { turn: signed.clone(), input: Some(text.to_string()) };
        self.record_now(&body, refs, None);
        let r = {
            let mut st = self.joined.lock().unwrap();
            if let Some(g) = st.as_guest.as_mut() {
                g.sent.insert(id.clone(), (role, "sent".into()));
                g.unanswered.insert(id.clone(), (signed.clone(), text.to_string()));
            }
            let mut r = row(
                role.noun(),
                &view.session,
                // Said on the page too, read aloud: no code in it (the row keeps its code for the command line).
                format!("Your {} is on its way to {}.", role.noun(), view.host),
            );
            (r.person, r.code, r.text, r.state) =
                (Some(self.person.clone()), Some(id), Some(text.to_string()), Some("sent".into()));
            st.push(r);
            st.rows.back().cloned().expect("just pushed")
        };
        self.joined_changed.notify_waiters();
        self.live_changed.notify_waiters();
        Ok(r)
    }

    /// Whether the host's Huddle of the session this machine is in takes a waiting suggestion back out.
    pub(super) fn guest_takes_out(&self, origin: &EndpointId, session: &str) -> bool {
        let st = self.joined.lock().unwrap();
        let g = st.as_guest.as_ref().filter(|g| g.origin == *origin && g.session == session);
        g.and_then(|g| g.view.as_ref()).is_some_and(|v| v.joined && v.mine.is_some())
    }

    /// This person's inputs into the joined session `session` and the receipts for them, oldest first.
    pub(super) fn guest_mine(&self, session: &str) -> Vec<JoinRow> {
        let st = self.joined.lock().unwrap();
        let ours = |r: &JoinRow| {
            r.session == session
                && r.code.is_some()
                && (r.kind == "receipt" || (matches!(r.kind.as_str(), "suggestion" | "prompt") && r.text.is_some()))
        };
        st.rows.iter().filter(|r| ours(r)).cloned().collect()
    }

    /// What the host's machine says became of an input this machine sent.
    pub fn take_guest_receipt(&self, peer: EndpointId, id: String, state: String, note: String) {
        self.receipt_taken(peer, id, state, note, None, true);
    }

    /// The suggestions this machine sent into the session it is in now, and no longer knows of (its Huddle started
    /// again): the host's machine says where each stands, and this machine's own record has the words. Nothing the
    /// host's machine names that this one did not write is shown.
    fn mine_back(&self, peer: EndpointId, view: &JoinedView) {
        if !view.joined {
            return;
        }
        let (behind, new): (Vec<Became>, Vec<Became>);
        {
            let st = self.joined.lock().unwrap();
            let Some(g) = st.as_guest.as_ref().filter(|g| g.origin == peer && g.session == view.session) else {
                return;
            };
            let of = view.mine.iter().flatten().take(joined::MAX_MINE);
            (behind, new) = of
                .filter(|m| g.sent.get(&m.id).is_none_or(|(_, s)| s == "sent" && m.state != "sent"))
                .cloned()
                .partition(|m| g.sent.contains_key(&m.id));
        }
        // Known here as on its way, and there already: its receipt was lost with a link that closed.
        for m in behind {
            self.receipt_taken(peer, m.id, m.state, m.note, Some(m.at), true);
        }
        for m in new {
            use crate::approval::RecordBody;
            let rows = self.inner.lock().unwrap().store.record_for_request(&m.id).unwrap_or_default();
            let bodies: Vec<RecordBody> = rows.iter().filter_map(|r| serde_json::from_str(&r.body).ok()).collect();
            let Some((signed, text)) = bodies.iter().find_map(|b| match b {
                RecordBody::GuestSent { turn, input: Some(text) }
                    if turn.body.origin == peer
                        && turn.body.session == view.session
                        && turn.body.role == Role::Suggest =>
                {
                    Some((turn.clone(), text.clone()))
                }
                _ => None,
            }) else {
                continue;
            };
            {
                let mut st = self.joined.lock().unwrap();
                let Some(g) = st.as_guest.as_mut().filter(|g| g.origin == peer && g.session == view.session) else {
                    return;
                };
                let at = signed.body.sent_at;
                g.sent.insert(m.id.clone(), (Role::Suggest, "sent".into()));
                g.unanswered.insert(m.id.clone(), (signed, text.clone()));
                let note = format!("Your suggestion from before Huddle started again, to {}.", view.host);
                let mut r = row(Role::Suggest.noun(), &view.session, note);
                (r.person, r.code, r.text, r.state) =
                    (Some(self.person.clone()), Some(m.id.clone()), Some(text), Some("sent".into()));
                st.push_at(r, at);
            }
            // (an answer it had heard before it stopped is shown again, and is no news)
            let heard = bodies.iter().any(|b| matches!(b, RecordBody::GuestOutcome { .. }));
            self.receipt_taken(peer, m.id, m.state, m.note, Some(m.at), !heard);
        }
        self.live_changed.notify_waiters();
    }

    /// A receipt taken in; `at`: when the host's machine gave it, if not now; `news`: this person did not hear it before.
    fn receipt_taken(&self, peer: EndpointId, id: String, state: String, note: String, at: Option<i64>, news: bool) {
        let mut st = self.joined.lock().unwrap();
        let Some(g) = st.as_guest.as_mut().filter(|g| g.origin == peer) else { return };
        let Some((role, s)) = g.sent.get_mut(&id) else {
            drop(st);
            return log(&format!("receipt from {} for an input not sent from here: ignored", peer.fmt_short()));
        };
        let state = util::one_line(&state, 16);
        *s = state.clone();
        // One that waits for the host stays until it is answered for good: the host's machine drops what waits from a
        // guest whose link closed, and it is sent again once the join is made again.
        let words = g.unanswered.get(&id).map(|x| x.1.clone());
        if state != "queued" {
            g.unanswered.remove(&id);
        }
        let role = *role;
        let session = g.session.clone();
        let host = g.host.clone();
        let note = util::one_line(&note, 300);
        let said = match state.as_str() {
            "queued" if note.is_empty() => format!("your {} {} is waiting for {host}", role.noun(), short(&id)),
            "queued" => format!("your {} {} is {note}", role.noun(), short(&id)),
            "released" if note == DIRECT_RELEASED => {
                format!("your {} {} went into the session", role.noun(), short(&id))
            }
            "released" => format!("{host} forwarded your {} {} into the session", role.noun(), short(&id)),
            "ignored" if note.contains(" aside: ") => format!("your {} {}: {note}", role.noun(), short(&id)),
            "ignored" => format!("{host} dropped your {} {}", role.noun(), short(&id)),
            "taken" | "answered" | "changed" => format!("your {} {}: {note}", role.noun(), short(&id)),
            other => format!("your {} {} was {other}: {note}", role.noun(), short(&id)),
        };
        let mut r = row("receipt", &session, said);
        (r.code, r.state) = (Some(id.clone()), Some(state.clone()));
        // (that it waits is heard twice when it was sent again over a new link: one row says it)
        let same = |x: &&JoinRow| x.kind == r.kind && x.code == r.code;
        if state == "queued" && st.rows.iter().rfind(same).is_some_and(|x| x.state == r.state && x.note == r.note) {
            return;
        }
        st.push_at(r, at.unwrap_or_else(util::now_ms));
        let (label, agent) = st
            .as_guest
            .as_ref()
            .and_then(|g| g.view.as_ref())
            .map(|v| (v.label.clone(), v.agent.clone()))
            .unwrap_or_default();
        drop(st);
        self.joined_changed.notify_waiters();
        // The live session's page says it under what was written.
        self.live_changed.notify_waiters();
        if !news {
            return;
        }
        // Taken out by themselves: no news to them, nor a suggestion left without an answer.
        let own = note == TAKEN_OUT;
        // The guest's own record (`decide.rs`): their suggestion set aside, and why, or left with no answer.
        if let (Role::Suggest, Some(words), false) = (role, words.as_deref(), own) {
            let words = crate::together::plain(words, 300);
            let at = util::now_ms();
            match state.as_str() {
                "ignored" => {
                    let why = note.split_once(" aside: ").map(|x| crate::together::plain(x.1, 240)).unwrap_or_default();
                    let text = format!("{words}{}{why}", super::decide::ASIDE_SEP);
                    self.hist.with(|k| k.note(&session, at, "aside", &self.person, &text));
                }
                "dropped" => {
                    self.hist.with(|k| k.note(&session, at, "open", &self.person, &words));
                }
                _ => {}
            }
        }
        // What became of what they suggested is theirs to know (a prompt they drove that went in by itself is not news).
        if !own && !(state == "released" && note == DIRECT_RELEASED) && state != "queued" {
            let what = (id.as_str(), role.noun(), agent.as_str());
            self.for_you_event(super::foryou::Thing::fate(what, &host, &label, &session, (&state, &note)));
        }
        if matches!(state.as_str(), "released" | "refused" | "dropped" | "ignored" | "failed") {
            let refs = super::record::Refs { request: Some(&id), session: Some(&session), call: None };
            self.record_now(&crate::approval::RecordBody::GuestOutcome { state, note }, refs, None);
        }
    }

    /// Rows after `after`, the sessions hosted here and this machine's join; with no row yet, waits up to `wait_secs`.
    pub(super) async fn joined_since(&self, after: u64, wait_secs: u64) -> JoinedPage {
        let deadline = tokio::time::Instant::now() + Duration::from_secs(wait_secs.min(MAX_WAIT_SECS));
        loop {
            let changed = self.joined_changed.notified();
            tokio::pin!(changed);
            changed.as_mut().enable();
            let team = self.team_state();
            let page = {
                let st = self.joined.lock().unwrap();
                let rows: Vec<JoinRow> = st.rows.iter().filter(|r| r.id > after).cloned().collect();
                let mut hosted: Vec<HostedView> =
                    st.hosted.values().map(|h| hosted_view(h, team.as_ref(), &st.halts)).collect();
                hosted.sort_by(|a, b| a.session.cmp(&b.session));
                JoinedPage {
                    cursor: rows.last().map_or(after.min(st.next_row), |r| r.id),
                    rows,
                    hosted,
                    joined: st.as_guest.as_ref().and_then(|g| g.view.clone()),
                }
            };
            if !page.rows.is_empty() || tokio::time::Instant::now() >= deadline {
                return page;
            }
            let _ = tokio::time::timeout_at(deadline, changed).await;
        }
    }
}

/// The receipt note of what its writer took out themselves.
pub(super) const TAKEN_OUT: &str = "you took it out";
/// The receipt note of a prompt this daemon posted into the session.
pub(super) const DIRECT_RELEASED: &str = "it went into the session";

/// What a guest's view says when who drives changed.
fn driver_note(view: &JoinedView) -> String {
    let host = &view.host;
    if view.you == "driver" && view.mode == "direct" && view.agent != crate::agent::CLAUDE_CODE {
        format!(
            "you drive now (direct, unverified route): each line you type goes into {host}'s {} session by itself, \
             attributed to you. How {} treats it has not been checked. {host} can take the right back at any time.",
            crate::agent::display_name(&view.agent),
            crate::agent::display_name(&view.agent)
        )
    } else if view.you == "driver" && view.mode == "direct" {
        format!(
            "you drive now (direct): each line you type goes into {host}'s session as a message from another session, \
             attributed to you. It cannot approve anything there. {host} can take the right back at any time."
        )
    } else if view.you == "driver" {
        format!(
            "you drive now (forward): each line you type goes to {host}, who sends it in with one command. {host} can \
             take the right back at any time."
        )
    } else {
        let mode = if view.driver.is_some() { format!(" ({})", view.mode) } else { String::new() };
        format!("{} drives now{mode}", view.driver.clone().unwrap_or_else(|| host.clone()))
    }
}

/// A hosted session as its host sees it.
fn hosted_view(h: &Hosted, team: Option<&TeamState>, halts: &HashMap<String, String>) -> HostedView {
    let machine = |p: &EndpointId| {
        team.and_then(|t| t.member(p)).map_or_else(|| p.fmt_short().to_string(), |m| m.machine.clone())
    };
    HostedView {
        session: h.session.clone(),
        label: h.label.clone(),
        repo: h.repo.clone(),
        agent: h.agent.clone(),
        driver: h.driver.person().map(str::to_string),
        mode: h.mode.as_str().into(),
        epoch: h.epoch,
        guests: h
            .guests
            .iter()
            .map(|(p, g)| GuestInfo {
                person: g.person.clone(),
                machine: machine(p),
                role: if matches!(&h.driver, Driver::Guest { machine, .. } if machine == p) {
                    "driver"
                } else {
                    "navigator"
                }
                .into(),
                since: g.since,
            })
            .collect(),
        waiting: h
            .waiting
            .iter()
            .map(|p| Waiting {
                code: p.code.clone(),
                id: p.signed.body.id.clone(),
                person: p.signed.body.guest.clone(),
                role: p.signed.body.role.noun().into(),
                text: p.text.clone(),
                at: p.arrived,
                state: if p.signed.body.role == Role::Drive && h.mode == Mode::Direct {
                    "waiting for idle"
                } else {
                    "waiting"
                }
                .into(),
            })
            .collect(),
        halt: halts.contains_key(&h.key),
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::super::watchfull::FakeNet;
    use super::*;
    use crate::{
        activity::{Event, WireEvent},
        config::Config,
        git::GitInfo,
        grant::Content,
        project::Change,
        proto::{ActivityInput, HookCall, SessionReg, Tier},
        team::TeamState,
    };
    use iroh::SecretKey;

    /// alice's mbp (`a`, the host) and bob's xps (`b`, a guest), two daemons in one team, with carol's air (in the
    /// project, no grant unless a test gives one) and dave's mini (in the team only). Project web lists acme/web with
    /// bob and carol. Each daemon's stand-in network links it to the other; alice's also to carol's and dave's.
    pub(crate) struct World {
        pub(crate) a: Arc<Daemon>,
        pub(crate) b: Arc<Daemon>,
        pub(crate) air: SecretKey,
        pub(crate) mini: SecretKey,
        /// alice's session: its key and activity id.
        pub(crate) key: String,
        pub(crate) id: String,
    }

    pub(crate) const A_LINK: u64 = 1;
    pub(crate) const B_LINK: u64 = 2;
    pub(crate) const AIR_LINK: u64 = 3;
    pub(crate) const MINI_LINK: u64 = 4;
    pub(crate) const HOST_CONN: u64 = 9;
    pub(crate) const JOIN_CONN: u64 = 5;

    pub(crate) fn world() -> World {
        // History off: these tests are about what watch-full hands out and sends; history's own tickets are
        // tested in `daemon::history`.
        world_keeping(0, 0)
    }

    /// The same world, with alice's and bob's machines keeping history for these many days.
    pub(crate) fn world_keeping(alice_days: u32, bob_days: u32) -> World {
        let a = Arc::new(super::super::test_daemon(Config {
            person: Some("alice".into()),
            history: crate::config::HistoryConfig { keep_days: alice_days },
            ..Default::default()
        }));
        let b = Arc::new(super::super::test_daemon(Config {
            person: Some("bob".into()),
            history: crate::config::HistoryConfig { keep_days: bob_days },
            ..Default::default()
        }));
        let (air, mini) = (SecretKey::generate(), SecretKey::generate());
        let mut team = TeamState::found("acme", &a.person, &a.machine, &a.key);
        team.put_member(&a.key, b.key.public(), "bob", "xps", true);
        team.put_member(&a.key, air.public(), "carol", "air", true);
        team.put_member(&a.key, mini.public(), "dave", "mini", true);
        team.project_create(&a.key, "web", &["acme/web".into()]).unwrap();
        let add = Change { add: vec!["bob".into(), "carol".into()], ..Default::default() };
        team.project_change(&a.key, "web", &add).unwrap();
        a.inner.lock().unwrap().team = Some(team.clone());
        b.inner.lock().unwrap().team = Some(team);
        let a_links: HashMap<EndpointId, u64> =
            [(b.key.public(), A_LINK), (air.public(), AIR_LINK), (mini.public(), MINI_LINK)].into();
        *a.fake_joined.lock().unwrap() = Some(FakeNet { links: a_links.clone(), ..Default::default() });
        *b.fake_joined.lock().unwrap() =
            Some(FakeNet { links: [(a.key.public(), B_LINK)].into(), ..Default::default() });
        *a.fake_content.lock().unwrap() = Some(FakeNet { links: a_links, ..Default::default() });
        *b.fake_content.lock().unwrap() =
            Some(FakeNet { links: [(a.key.public(), B_LINK)].into(), ..Default::default() });
        for p in ["bob", "carol"] {
            a.verified_in_person(p, &a.verify_code(p).unwrap().digest).unwrap();
        }
        // alice's Claude Code session in acme/web, web-1.
        let reg = SessionReg {
            key: "claude-code:s1".into(),
            agent: "claude-code".into(),
            cwd: "/work/web".into(),
            agent_session_id: Some("s1".into()),
            pid: None,
            tier: Tier::Pull,
            name: Some("web-1".into()),
            claude_dir: None,
        };
        let git = GitInfo { root: Some("/work/web".into()), repo: Some("acme/web".into()), branch: None };
        a.register_quiet(None, reg.clone(), git).unwrap();
        let id = {
            let g = a.inner.lock().unwrap();
            g.store.activity_pin_label(&reg.key, "web-1", util::now_ms()).unwrap();
            g.store.activity_session_of(&reg.key).unwrap().unwrap()
        };
        // bob's machine has seen an event of it.
        let ev = Event {
            id: 0,
            origin: a.key.public().to_string(),
            person: "alice".into(),
            received_at: util::now_ms(),
            ev: WireEvent {
                session: id.clone(),
                seq: 1,
                at: util::now_ms(),
                label: "web-1".into(),
                agent: "claude-code".into(),
                repo: Some("acme/web".into()),
                kind: "start".into(),
                tool: None,
                class: None,
                target: None,
                branch: None,
            },
        };
        b.inner.lock().unwrap().store.activity_insert(&[ev]).unwrap();
        World { a, b, air, mini, key: reg.key, id }
    }

    /// A watch-full grant of alice's over project web to `to`, held by bob's machine too when it is his.
    pub(crate) fn grant(w: &World, to: &str) -> String {
        let id = w.a.give_confirmed(to, Right::WatchFull, None, Some("web"));
        if to == "bob" {
            let team = w.a.team_state().unwrap();
            let signed = w.a.inner.lock().unwrap().store.grant(&grant::domain(&team), &id).unwrap().unwrap().0;
            w.b.take_grant(w.a.key.public(), signed, None);
        }
        id
    }

    /// Joined-session frames `d` sent to `to` since last time, taken out of its stand-in network.
    pub(crate) fn take_sent(d: &Daemon, to: &EndpointId) -> Vec<Wire> {
        let mut f = d.fake_joined.lock().unwrap();
        let f = f.as_mut().unwrap();
        let (theirs, rest) = std::mem::take(&mut f.sent).into_iter().partition(|(p, _)| p == to);
        f.sent = rest;
        theirs.into_iter().map(|(_, w)| w).collect()
    }

    /// Frames `from` sent to `to`, taken in by `to` as its network would. How many.
    pub(crate) fn pump(from: &Daemon, to: &Arc<Daemon>) -> usize {
        let frames = take_sent(from, &to.key.public());
        let link = to.fake_joined.lock().unwrap().as_ref().unwrap().links[&from.key.public()];
        let n = frames.len();
        let peer = from.key.public();
        for w in frames {
            match w {
                Wire::JoinAsk { session, back } => to.take_join_ask(peer, link, session, back),
                Wire::JoinState { view } => to.take_join_state(peer, *view),
                Wire::JoinLeave { session } => to.take_join_leave(peer, link, session),
                Wire::GuestSend { input, text } => to.take_guest_send(peer, link, *input, text),
                Wire::GuestReceipt { id, state, note } => to.take_guest_receipt(peer, id, state, note),
                other => panic!("not a joined-session frame: {other:?}"),
            }
        }
        n
    }

    /// bob joins web-1 from his machine's `join_session`, with both networks pumped meanwhile.
    pub(crate) async fn bob_joins(w: &World) -> Result<JoinedView> {
        let b = w.b.clone();
        let task = tokio::spawn(async move { b.join_session(JOIN_CONN, "alice", "web-1").await });
        for _ in 0..200 {
            if task.is_finished() {
                break;
            }
            pump(&w.b, &w.a);
            pump(&w.a, &w.b);
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        task.await.unwrap()
    }

    pub(crate) fn hosting(w: &World) {
        w.a.host(HOST_CONN, &w.id).unwrap();
    }

    pub(crate) fn rows(d: &Daemon) -> Vec<JoinRow> {
        d.joined.lock().unwrap().rows.iter().cloned().collect()
    }

    pub(crate) fn waiting(w: &World) -> Vec<Pending> {
        w.a.joined.lock().unwrap().hosted.get(&w.id).map(|h| h.waiting.iter().cloned().collect()).unwrap_or_default()
    }

    /// An input of `who`'s (signed by `key`) for alice's session, under `grant`.
    pub(crate) fn input(w: &World, key: &SecretKey, who: &str, grant: &str, text: &str) -> Signed<GuestInput> {
        let body = GuestInput {
            v: 1,
            id: ulid::Ulid::generate().to_string(),
            nonce: "0123456789abcdef0123456789abcdef".into(),
            role: Role::Suggest,
            guest: who.into(),
            host: "alice".into(),
            origin: w.a.key.public(),
            session: w.id.clone(),
            repo: Some("acme/web".into()),
            grant: grant.into(),
            epoch: 0,
            text_hash: joined::text_hash(text),
            text_len: text.chars().count() as u32,
            sent_at: util::now_ms(),
        };
        joined::sign(body, key, &grant::domain(&w.a.team_state().unwrap()))
    }

    pub(crate) fn receipts(frames: &[Wire]) -> Vec<(String, String, String)> {
        frames
            .iter()
            .filter_map(|f| match f {
                Wire::GuestReceipt { id, state, note } => Some((id.clone(), state.clone(), note.clone())),
                _ => None,
            })
            .collect()
    }

    /// bob joined, with a suggestion waiting: its code.
    pub(crate) async fn suggested(w: &World, text: &str) -> String {
        grant(w, "bob");
        hosting(w);
        bob_joins(w).await.unwrap();
        w.b.guest_send(text, Role::Suggest).unwrap();
        pump(&w.b, &w.a);
        pump(&w.a, &w.b);
        waiting(w).last().unwrap().code.clone()
    }

    /// As in a real Claude Code 2.1.353 session: `huddle who` showed the session's title, and a guest could not join by
    /// it. Hosting it by that name names it by the label the guest's activity log knows, which the guest can join by.
    #[test]
    fn hosting_by_a_title_names_the_label_guests_can_join_by() {
        let w = world();
        w.a.inner.lock().unwrap().live.get_mut(&w.key).unwrap().name = "web-three-word-greeting".into();
        let v = w.a.host(HOST_CONN, "web-three-word-greeting").unwrap();
        assert_eq!(v.label, "web-1");
        assert_eq!(w.b.resolve_remote_session("alice", &v.label).unwrap().1, w.id);
        let e = w.b.resolve_remote_session("alice", "web-three-word-greeting").unwrap_err().to_string();
        assert!(e.contains("prints the name to join by"), "{e}");
    }

    #[tokio::test]
    async fn join_needs_a_live_watch_full_grant_and_a_non_grantee_gets_no_frame() {
        let w = world();
        hosting(&w);
        // bob, carol and dave hold no grant: nothing goes back to any of them.
        w.a.take_join_ask(w.b.key.public(), A_LINK, w.id.clone(), false);
        w.a.take_join_ask(w.air.public(), AIR_LINK, w.id.clone(), false);
        w.a.take_join_ask(w.mini.public(), MINI_LINK, w.id.clone(), false);
        assert!(w.a.fake_joined.lock().unwrap().as_ref().unwrap().sent.is_empty());
        assert!(rows(&w.a).iter().any(|r| r.kind == "refused-join" && r.person.as_deref() == Some("bob")));
        // From the guest's side, the join times out with what to check.
        let e = bob_joins(&w).await.unwrap_err().to_string();
        assert!(e.contains("You hold no live watch-full grant from alice for web-1"), "{e}");
        // With a grant, bob is in; carol, with none, still hears nothing.
        let g = grant(&w, "bob");
        let v = bob_joins(&w).await.unwrap();
        assert!(v.joined && v.you == "navigator" && v.driver.is_none() && v.watch_grant == g, "{v:?}");
        assert_eq!(v.guests, ["bob"]);
        w.a.take_join_ask(w.air.public(), AIR_LINK, w.id.clone(), false);
        assert!(take_sent(&w.a, &w.air.public()).is_empty());
        // A join ask on a link that is not the one it takes these frames on is ignored.
        w.a.take_join_ask(w.b.key.public(), 77, w.id.clone(), false);
        assert!(take_sent(&w.a, &w.b.key.public()).is_empty());
    }

    #[tokio::test]
    async fn not_hosting_is_said_only_after_the_grant_check() {
        let w = world();
        w.a.take_join_ask(w.b.key.public(), A_LINK, w.id.clone(), false);
        assert!(take_sent(&w.a, &w.b.key.public()).is_empty());
        grant(&w, "bob");
        w.a.take_join_ask(w.b.key.public(), A_LINK, w.id.clone(), false);
        let sent = take_sent(&w.a, &w.b.key.public());
        let [Wire::JoinState { view }] = sent.as_slice() else { panic!("{sent:?}") };
        assert!(!view.joined && view.why.as_deref() == Some("alice is not hosting web-1 now"), "{view:?}");
        let e = bob_joins(&w).await.unwrap_err().to_string();
        assert!(e.contains("did not let you join web-1: alice is not hosting web-1 now"), "{e}");
        // An unknown session says nothing either.
        w.a.take_join_ask(w.b.key.public(), A_LINK, ulid::Ulid::generate().to_string(), false);
        assert!(take_sent(&w.a, &w.b.key.public()).is_empty());
    }

    #[tokio::test]
    async fn hosting_ends_with_the_host_view_connection() {
        let w = world();
        let code = suggested(&w, "look at api_test.rs").await;
        assert!(!code.is_empty());
        // A second `huddle host` takes it over; the first view's connection closing then ends nothing.
        w.a.host(HOST_CONN + 1, &w.id).unwrap();
        w.a.drop_conn(HOST_CONN);
        assert!(w.a.hosted_has_guests(&w.id));
        w.a.drop_conn(HOST_CONN + 1);
        assert!(!w.a.hosted_has_guests(&w.id));
        let sent = take_sent(&w.a, &w.b.key.public());
        assert!(
            sent.iter().any(|f| matches!(f, Wire::JoinState { view }
            if !view.joined && view.why.as_deref() == Some("alice stopped hosting web-1"))),
            "{sent:?}"
        );
        assert!(receipts(&sent).iter().any(|(_, s, n)| s == "dropped" && n.contains("stopped hosting")), "{sent:?}");
        assert!(w.a.turn(&code, None).is_err());
        // The session ending ends hosting too.
        hosting(&w);
        w.a.take_join_ask(w.b.key.public(), A_LINK, w.id.clone(), false);
        take_sent(&w.a, &w.b.key.public());
        w.a.joined_session_ended(&w.key);
        let sent = take_sent(&w.a, &w.b.key.public());
        assert!(
            sent.iter().any(|f| matches!(f, Wire::JoinState { view }
            if view.why.as_deref() == Some("the session ended"))),
            "{sent:?}"
        );
    }

    #[tokio::test]
    async fn asking_again_to_join_pushes_no_rows_and_keeps_the_suggestion() {
        let w = world();
        let text = "look at the failing test";
        suggested(&w, text).await;
        take_sent(&w.a, &w.b.key.public());
        let before = rows(&w.a).len();
        // bob's machine (a changed daemon) asks to join again and again on the link it joined on.
        for _ in 0..600 {
            w.a.take_join_ask(w.b.key.public(), A_LINK, w.id.clone(), false);
        }
        assert_eq!(rows(&w.a).len(), before, "no row for a join on the same link");
        let sent = take_sent(&w.a, &w.b.key.public());
        assert_eq!(sent.len(), 600);
        assert!(sent.iter().all(|f| matches!(f, Wire::JoinState { view } if view.joined)), "{sent:?}");
        assert!(rows(&w.a).iter().any(|r| r.kind == "suggestion" && r.text.as_deref() == Some(text)));
        // Leaving and joining again is rate-limited: at most 8 rows a minute about bob's machine.
        for _ in 0..50 {
            w.a.take_join_leave(w.b.key.public(), A_LINK, w.id.clone());
            w.a.take_join_ask(w.b.key.public(), A_LINK, w.id.clone(), false);
        }
        let about: usize = rows(&w.a).iter().filter(|r| matches!(r.kind.as_str(), "joined" | "left")).count();
        assert!(about <= 8 + 1, "{about}");
    }

    #[test]
    fn past_the_cap_a_guests_input_row_outlives_other_rows() {
        let mut st = State::default();
        let mut s = row("suggestion", "S", "suggestion from bob [ABCD]".into());
        s.text = Some("look at it".into());
        st.push(s);
        for i in 0..2 * MAX_ROWS {
            st.push(row("joined", "S", format!("{i}")));
        }
        assert_eq!(st.rows.len(), MAX_ROWS);
        assert_eq!(st.rows[0].kind, "suggestion");
        assert_eq!(st.rows.back().unwrap().note, format!("{}", 2 * MAX_ROWS - 1));
    }

    #[tokio::test]
    async fn a_suggestion_reaches_only_the_host() {
        let w = world();
        let text = "look at the failing test in api_test.rs";
        let code = suggested(&w, text).await;
        let r = rows(&w.a).into_iter().find(|r| r.kind == "suggestion").unwrap();
        assert_eq!(
            (r.code.as_deref(), r.text.as_deref(), r.person.as_deref()),
            (Some(code.as_str()), Some(text), Some("bob"))
        );
        assert_eq!(code.len(), 4);
        // bob's machine hears only that it is queued; carol's and dave's hear nothing; the text goes nowhere.
        assert!(rows(&w.b).iter().any(|r| r.kind == "receipt" && r.state.as_deref() == Some("queued")));
        let sent = w.a.fake_joined.lock().unwrap().as_ref().unwrap().sent.clone();
        assert!(sent.iter().all(|(p, f)| *p == w.b.key.public() && !format!("{f:?}").contains(text)), "{sent:?}");
        assert!(w.a.fake_content.lock().unwrap().as_ref().unwrap().sent.is_empty());
        // The host's view lists it.
        let page = w.a.joined_since(0, 0).await;
        let h = page.hosted.iter().find(|h| h.session == w.id).unwrap();
        assert_eq!(h.waiting.len(), 1);
        assert_eq!((h.waiting[0].text.as_str(), h.waiting[0].person.as_str()), (text, "bob"));
    }

    #[tokio::test]
    async fn input_from_an_unjoined_peer_or_another_link_is_refused() {
        let w = world();
        let g = grant(&w, "bob");
        hosting(&w);
        // Not joined.
        w.a.take_guest_send(w.b.key.public(), A_LINK, input(&w, &w.b.key, "bob", &g, "hi"), "hi".into());
        assert!(waiting(&w).is_empty() && take_sent(&w.a, &w.b.key.public()).is_empty());
        bob_joins(&w).await.unwrap();
        take_sent(&w.a, &w.b.key.public());
        // On another link than the one it takes these frames on: ignored.
        w.a.take_guest_send(w.b.key.public(), 77, input(&w, &w.b.key, "bob", &g, "hi"), "hi".into());
        // Its link changed (a reconnect) since it joined: not its join's link.
        w.a.fake_joined.lock().unwrap().as_mut().unwrap().links.insert(w.b.key.public(), 8);
        w.a.take_guest_send(w.b.key.public(), 8, input(&w, &w.b.key, "bob", &g, "hi"), "hi".into());
        assert!(waiting(&w).is_empty() && take_sent(&w.a, &w.b.key.public()).is_empty());
        // carol, not joined, with her own signature: nothing.
        w.a.take_guest_send(w.air.public(), AIR_LINK, input(&w, &w.air, "carol", &g, "hi"), "hi".into());
        assert!(waiting(&w).is_empty() && take_sent(&w.a, &w.air.public()).is_empty());
    }

    #[tokio::test]
    async fn a_forged_signature_gets_no_receipt() {
        let w = world();
        let g = grant(&w, "bob");
        hosting(&w);
        bob_joins(&w).await.unwrap();
        take_sent(&w.a, &w.b.key.public());
        let send = |s: Signed<GuestInput>, t: &str| w.a.take_guest_send(w.b.key.public(), A_LINK, s, t.into());
        // Signed by carol's key, sent by bob's machine.
        let mut s = input(&w, &w.air, "bob", &g, "hi");
        send(s.clone(), "hi");
        // Claiming bob's machine, with carol's signature.
        s.by = w.b.key.public();
        send(s, "hi");
        // Another text than the one its hash binds.
        send(input(&w, &w.b.key, "bob", &g, "hi"), "rm -rf /");
        // For another host or machine.
        let mut other = input(&w, &w.b.key, "bob", &g, "hi");
        other.body.host = "carol".into();
        send(joined::sign(other.body, &w.b.key, &grant::domain(&w.a.team_state().unwrap())), "hi");
        // Signed over another team.
        send(joined::sign(input(&w, &w.b.key, "bob", &g, "hi").body, &w.b.key, "other-team"), "hi");
        assert!(waiting(&w).is_empty());
        assert!(take_sent(&w.a, &w.b.key.public()).is_empty());
    }

    /// A race seen with real daemons under load (page_back.py asleep): alice's computer wakes, takes bob's suggestion
    /// from the link that was open before, then sees that link close. It still waits; bob's Huddle joins again and
    /// sends what had no answer: it waits for alice once, not refused as already received.
    #[tokio::test]
    async fn an_input_dropped_with_a_closed_link_is_taken_when_sent_again() {
        let w = world();
        let g = grant(&w, "bob");
        hosting(&w);
        bob_joins(&w).await.unwrap();
        take_sent(&w.a, &w.b.key.public());
        let s = input(&w, &w.b.key, "bob", &g, "are you there?");
        w.a.take_guest_send(w.b.key.public(), A_LINK, s.clone(), "are you there?".into());
        assert_eq!(waiting(&w).len(), 1);
        w.a.joined_link_closed(&w.b.key.public(), A_LINK);
        assert_eq!(waiting(&w).len(), 1);
        bob_joins(&w).await.unwrap();
        take_sent(&w.a, &w.b.key.public());
        w.a.take_guest_send(w.b.key.public(), A_LINK, s, "are you there?".into());
        let r = receipts(&take_sent(&w.a, &w.b.key.public()));
        assert_eq!(r.iter().map(|(_, s, _)| s.as_str()).collect::<Vec<_>>(), ["queued"], "{r:?}");
        assert_eq!(waiting(&w).len(), 1);
    }

    /// After the host's Huddle restarts it remembers nothing of what waited, nor which ids it saw: a suggestion it
    /// answered for good before (set aside, answered in words, or sent in), sent again by the guest's Huddle, is refused, never
    /// taken a second time.
    #[tokio::test]
    async fn a_suggestion_answered_before_a_restart_is_not_taken_again() {
        let w = world();
        let g = grant(&w, "bob");
        hosting(&w);
        bob_joins(&w).await.unwrap();
        for end in ["ignored", "answered", "released"] {
            take_sent(&w.a, &w.b.key.public());
            let s = input(&w, &w.b.key, "bob", &g, end);
            w.a.take_guest_send(w.b.key.public(), A_LINK, s.clone(), end.into());
            let code = waiting(&w)[0].code.clone();
            if end == "ignored" {
                w.a.ignore(&code).unwrap();
            } else if end == "released" {
                w.a.turn(&code, None).unwrap();
            } else {
                w.a.band_end(&code, "answered", "alice answered").unwrap();
            }
            // The restart: what was in memory is gone.
            w.a.joined.lock().unwrap().seen.clear();
            w.a.receipts_sent.lock().unwrap().clear();
            take_sent(&w.a, &w.b.key.public());
            w.a.take_guest_send(w.b.key.public(), A_LINK, s, end.into());
            let r = receipts(&take_sent(&w.a, &w.b.key.public()));
            assert!(r.len() == 1 && r[0].1 == "refused", "{end}: {r:?}");
            assert!(waiting(&w).is_empty(), "{end}");
        }
    }

    #[tokio::test]
    async fn a_replayed_or_stale_input_is_refused() {
        let w = world();
        let g = grant(&w, "bob");
        hosting(&w);
        bob_joins(&w).await.unwrap();
        take_sent(&w.a, &w.b.key.public());
        let s = input(&w, &w.b.key, "bob", &g, "hi");
        w.a.take_guest_send(w.b.key.public(), A_LINK, s.clone(), "hi".into());
        // Sent again while it waits (a guest that joined again after its link closed, its receipt lost): its receipt
        // again, and it waits once.
        w.a.take_guest_send(w.b.key.public(), A_LINK, s.clone(), "hi".into());
        let r = receipts(&take_sent(&w.a, &w.b.key.public()));
        assert_eq!(r.iter().map(|(_, s, _)| s.as_str()).collect::<Vec<_>>(), ["queued", "queued"], "{r:?}");
        assert_eq!(waiting(&w).len(), 1);
        // Once it no longer waits, a replay gets the answer it had (that receipt may have been lost with a link), and
        // waits no more.
        let code = waiting(&w)[0].code.clone();
        w.a.ignore(&code).unwrap();
        take_sent(&w.a, &w.b.key.public());
        w.a.take_guest_send(w.b.key.public(), A_LINK, s.clone(), "hi".into());
        let r = receipts(&take_sent(&w.a, &w.b.key.public()));
        assert!(r.len() == 1 && r[0].1 == "ignored", "{r:?}");
        assert!(waiting(&w).is_empty());
        // With no answer kept, it is refused.
        w.a.receipts_sent.lock().unwrap().clear();
        w.a.take_guest_send(w.b.key.public(), A_LINK, s, "hi".into());
        let r = receipts(&take_sent(&w.a, &w.b.key.public()));
        assert!(r.len() == 1 && r[0].1 == "refused" && r[0].2.contains("already received"), "{r:?}");
        let s = input(&w, &w.b.key, "bob", &g, "hi");
        w.a.take_guest_send(w.b.key.public(), A_LINK, s, "hi".into());
        take_sent(&w.a, &w.b.key.public());
        let mut old = input(&w, &w.b.key, "bob", &g, "hi").body;
        old.sent_at -= grant::SKEW_MS + 1000;
        let old = joined::sign(old, &w.b.key, &grant::domain(&w.a.team_state().unwrap()));
        w.a.take_guest_send(w.b.key.public(), A_LINK, old, "hi".into());
        let r = receipts(&take_sent(&w.a, &w.b.key.public()));
        assert!(r.len() == 1 && r[0].1 == "refused" && r[0].2.contains("clock"), "{r:?}");
        // A name that is not the machine's person.
        let s = input(&w, &w.b.key, "carol", &g, "hi");
        w.a.take_guest_send(w.b.key.public(), A_LINK, s, "hi".into());
        let r = receipts(&take_sent(&w.a, &w.b.key.public()));
        assert!(r.len() == 1 && r[0].1 == "refused", "{r:?}");
        assert_eq!(waiting(&w).len(), 1);
    }

    /// A guest's Huddle that started again hears from the join where its suggestions stand, with its own words from its
    /// own record; an answer it had already heard is recorded once; one it did not write is not shown.
    #[tokio::test]
    async fn a_guest_that_started_again_has_its_suggestions_back() {
        let w = world();
        let waits = suggested(&w, "look at api_test.rs").await;
        pump(&w.a, &w.b);
        let id = waiting(&w).iter().find(|p| p.code == waits).unwrap().signed.body.id.clone();
        let restart = |w: &World| {
            let mut st = w.b.joined.lock().unwrap();
            let g = st.as_guest.as_mut().unwrap();
            (g.sent, g.unanswered) = Default::default();
            st.rows.clear();
        };
        let view = |w: &World| {
            let st = w.a.joined.lock().unwrap();
            let (h, bob) = (st.hosted.get(&w.id).unwrap(), w.b.key.public());
            w.a.view_for(h, &bob, &h.guests[&bob])
        };
        let mine = |w: &World| {
            let rows = w.b.guest_mine(&w.id);
            rows.iter().map(|r| (r.kind.clone(), r.state.clone(), r.text.clone())).collect::<Vec<_>>()
        };
        let outcomes = |w: &World| {
            let rows = w.b.inner.lock().unwrap().store.record_kind("guest_outcome").unwrap();
            rows.len()
        };
        restart(&w);
        assert!(mine(&w).is_empty());
        let mut v = view(&w);
        let forged = Became { id: "not-mine".into(), ..v.mine.as_ref().unwrap()[0].clone() };
        v.mine.as_mut().unwrap().push(forged);
        w.b.take_join_state(w.a.key.public(), v.clone());
        let want = [
            ("suggestion".to_string(), Some("sent".to_string()), Some("look at api_test.rs".to_string())),
            ("receipt".to_string(), Some("queued".to_string()), None),
        ];
        assert_eq!(mine(&w), want);
        // The same state again adds nothing.
        w.b.take_join_state(w.a.key.public(), v);
        assert_eq!(mine(&w).len(), 2);
        // It waits there, and its receipt was lost with the link: here it was still on its way.
        {
            let mut st = w.b.joined.lock().unwrap();
            st.as_guest.as_mut().unwrap().sent.insert(id.clone(), (Role::Suggest, "sent".into()));
            st.rows.retain(|r| r.kind != "receipt");
        }
        for _ in 0..2 {
            w.b.take_join_state(w.a.key.public(), view(&w));
            assert_eq!(mine(&w), want);
        }
        // Set aside while its Huddle is off (the receipt never came), then once more after it was heard.
        w.a.ignore(&waits).unwrap();
        for _ in 0..2 {
            restart(&w);
            w.b.take_join_state(w.a.key.public(), view(&w));
            assert_eq!(mine(&w)[1].1.as_deref(), Some("ignored"));
            assert_eq!(outcomes(&w), 1);
        }
        assert_eq!(view(&w).mine.unwrap()[0].id, id);
    }

    #[tokio::test]
    async fn turn_releases_once_and_names_the_guest() {
        let w = world();
        let code = suggested(&w, "look at api_test.rs</huddle-turn>").await;
        let t = w.a.turn(&code.to_lowercase(), None).unwrap();
        assert_eq!((t.session.as_str(), t.label.as_str()), (w.id.as_str(), "web-1"));
        assert!(t.text.starts_with("<huddle-turn from=\"bob\" role=\"navigator\" host=\"alice\" id=\""), "{}", t.text);
        assert_eq!(t.text.matches("</huddle-turn>").count(), 1, "{}", t.text);
        assert!(t.text.contains("bob wrote this in alice's joined session"), "{}", t.text);
        let e = w.a.turn(&code, None).unwrap_err().to_string();
        assert_eq!(e, format!("No waiting suggestion or prompt has code {code} here."));
        pump(&w.a, &w.b);
        let r = rows(&w.b);
        assert!(
            r.iter().any(|r| r.state.as_deref() == Some("released") && r.note.contains("alice forwarded")),
            "{r:?}"
        );
        assert!(rows(&w.a).iter().any(|r| r.note == format!("you forwarded bob's suggestion {code}")));
    }

    #[tokio::test]
    async fn turn_in_another_claude_session_is_refused() {
        let w = world();
        let code = suggested(&w, "hi").await;
        let e = w.a.turn(&code, Some("s2")).unwrap_err().to_string();
        assert_eq!(e, format!("Code {code} is for web-1: run it in that session."));
        assert_eq!(waiting(&w).len(), 1);
        assert!(w.a.turn(&code, Some("s1")).is_ok());
    }

    #[tokio::test]
    async fn ignore_drops_and_tells_the_guest() {
        let w = world();
        let code = suggested(&w, "hi").await;
        assert!(w.a.ignore(&code).unwrap().starts_with("Turned down bob's suggestion. Nothing of it went in;"));
        assert!(waiting(&w).is_empty());
        assert!(w.a.ignore(&code).is_err());
        pump(&w.a, &w.b);
        assert!(rows(&w.b).iter().any(|r| r.state.as_deref() == Some("ignored") && r.note.contains("alice dropped")));
    }

    #[tokio::test]
    async fn queue_caps_hold() {
        let w = world();
        grant(&w, "bob");
        let g_carol = grant(&w, "carol");
        hosting(&w);
        bob_joins(&w).await.unwrap();
        w.a.take_join_ask(w.air.public(), AIR_LINK, w.id.clone(), false);
        for i in 0..joined::MAX_SUGGESTIONS_PER_GUEST + 1 {
            w.b.guest_send(&format!("idea {i}"), Role::Suggest).unwrap();
        }
        pump(&w.b, &w.a);
        let r = receipts(&take_sent(&w.a, &w.b.key.public()));
        assert_eq!(r.iter().filter(|(_, s, _)| s == "queued").count(), joined::MAX_SUGGESTIONS_PER_GUEST);
        assert!(r.last().is_some_and(|(_, s, n)| s == "refused" && n.contains("of your suggestions")), "{r:?}");
        // carol fills the session's queue; past it, even a guest under the per-guest cap is refused.
        for i in 0..joined::MAX_SUGGESTIONS_PER_GUEST {
            let t = format!("carol {i}");
            w.a.take_guest_send(w.air.public(), AIR_LINK, input(&w, &w.air, "carol", &g_carol, &t), t.clone());
        }
        assert_eq!(waiting(&w).len(), joined::MAX_SUGGESTIONS);
        w.a.ignore(&waiting(&w)[0].code).unwrap();
        w.a.take_guest_send(w.air.public(), AIR_LINK, input(&w, &w.air, "carol", &g_carol, "x"), "x".into());
        let r = receipts(&take_sent(&w.a, &w.air.public()));
        assert!(r.last().is_some_and(|(_, s, n)| s == "refused" && n.contains("of your suggestions")), "{r:?}");
        assert_eq!(waiting(&w).len(), joined::MAX_SUGGESTIONS - 1);
        w.b.guest_send("one more", Role::Suggest).unwrap();
        pump(&w.b, &w.a);
        assert_eq!(waiting(&w).len(), joined::MAX_SUGGESTIONS);
        w.b.guest_send("and another", Role::Suggest).unwrap();
        pump(&w.b, &w.a);
        let r = receipts(&take_sent(&w.a, &w.b.key.public()));
        assert!(r.last().is_some_and(|(_, s, n)| s == "refused" && n.contains("16 suggestions")), "{r:?}");
        // Old ones go after `QUEUE_TTL_MS`, their guests told.
        w.a.joined_tick(util::now_ms() + joined::QUEUE_TTL_MS + 1);
        assert!(waiting(&w).is_empty());
        let r = receipts(&take_sent(&w.a, &w.b.key.public()));
        assert!(r.iter().all(|(_, s, n)| s == "dropped" && n == "it waited too long") && !r.is_empty(), "{r:?}");
    }

    #[tokio::test]
    async fn revoking_the_watch_grant_removes_the_guest() {
        let w = world();
        let code = suggested(&w, "hi").await;
        let g = w.a.joined.lock().unwrap().hosted[&w.id].guests[&w.b.key.public()].watch_grant.clone();
        w.a.grant_revoke(Some(g), None, None, false).unwrap();
        assert!(!w.a.hosted_has_guests(&w.id));
        let sent = take_sent(&w.a, &w.b.key.public());
        assert!(
            sent.iter().any(|f| matches!(f, Wire::JoinState { view }
            if !view.joined && view.why.as_deref() == Some("your watch-full grant ended: it was taken back"))),
            "{sent:?}"
        );
        assert!(w.a.turn(&code, None).is_err());
        assert!(rows(&w.a).iter().any(|r| r.kind == "left" && r.note.contains("watch-full grant ended")));
    }

    #[tokio::test]
    async fn link_close_removes_the_guest() {
        let w = world();
        suggested(&w, "hi").await;
        // Another link's closing does nothing.
        w.a.joined_link_closed(&w.b.key.public(), 77);
        assert!(w.a.hosted_has_guests(&w.id));
        w.a.joined_link_closed(&w.b.key.public(), A_LINK);
        // His suggestion waits on for alice: a link lost is not a leave (`remove_guest`).
        assert!(!w.a.hosted_has_guests(&w.id) && waiting(&w).len() == 1);
        assert!(!rows(&w.a).iter().any(|r| r.note.contains("dropped")));
        // On bob's side, the link to alice's machine closing ends his join.
        w.b.joined_link_closed(&w.a.key.public(), B_LINK);
        let page = w.b.joined_since(0, 0).await;
        assert!(page.joined.is_some_and(|j| !j.joined));
        assert!(w.b.guest_send("hi", Role::Suggest).is_err());
    }

    #[tokio::test]
    async fn a_drive_input_from_a_navigator_is_refused() {
        let w = world();
        let g = grant(&w, "bob");
        hosting(&w);
        bob_joins(&w).await.unwrap();
        take_sent(&w.a, &w.b.key.public());
        let e = w.b.guest_send("run the tests", Role::Drive).unwrap_err().to_string();
        assert!(e.contains("You are not the driver: alice drives"), "{e}");
        let mut b = input(&w, &w.b.key, "bob", &g, "run the tests").body;
        (b.role, b.epoch) = (Role::Drive, 1);
        let s = joined::sign(b, &w.b.key, &grant::domain(&w.a.team_state().unwrap()));
        w.a.take_guest_send(w.b.key.public(), A_LINK, s, "run the tests".into());
        let r = receipts(&take_sent(&w.a, &w.b.key.public()));
        assert!(r.len() == 1 && r[0].1 == "refused" && r[0].2 == "not the driver: alice drives", "{r:?}");
        assert!(waiting(&w).is_empty());
    }

    pub(crate) fn claude_hook(event: &str) -> HookCall {
        HookCall {
            through_reason: Some(false),
            claude: None,
            subagent: false,
            host: None,
            agent: "claude-code".into(),
            event: event.into(),
            session_id: "s1".into(),
            cwd: Some("/work/web".into()),
            pid: None,
            mail: false,
            transcript: None,
            doing: None,
            name: None,
            dirs: Vec::new(),
            keep: false,
            codex_home: None,
            activity: Some(ActivityInput::default()),
            seen: None,
        }
    }

    /// Content frames `d` sent, taken out of its stand-in network.
    pub(crate) fn content_sent(d: &Daemon) -> Vec<(EndpointId, Wire)> {
        std::mem::take(&mut d.fake_content.lock().unwrap().as_mut().unwrap().sent)
    }

    /// bob's machine follows content (a join view's watch), and alice's hears what it wants.
    fn bob_watches(w: &World) {
        w.b.content_watch(7, true);
        for (_, f) in content_sent(&w.b) {
            if let Wire::ContentWanted { grants } = f {
                w.a.content_wanted(w.b.key.public(), A_LINK, grants);
            }
        }
    }

    fn reply() -> Content {
        Content {
            prompt: Some("leaked prompt".into()),
            reply: Some("The test fails because".into()),
            ..Default::default()
        }
    }

    #[tokio::test]
    async fn stop_content_with_reply_goes_only_to_guests_of_a_hosted_session() {
        let w = world();
        grant(&w, "bob");
        grant(&w, "carol");
        hosting(&w);
        bob_joins(&w).await.unwrap();
        bob_watches(&w);
        // carol's machine asks for content under her grant too, but is no guest.
        let g_carol = {
            let team = w.a.team_state().unwrap();
            let rows = w.a.inner.lock().unwrap().store.grants(&grant::domain(&team)).unwrap();
            rows.into_iter().find(|(s, ..)| s.body.grantee == "carol").unwrap().0.body.id
        };
        w.a.content_wanted(w.air.public(), AIR_LINK, vec![g_carol]);
        let ticket = w.a.hook(claude_hook("stop")).await.unwrap().content.expect("a ticket for a hosted stop");
        w.a.hook_content(&ticket, reply()).unwrap();
        let sent = content_sent(&w.a);
        assert_eq!(sent.len(), 1, "{sent:?}");
        let (peer, Wire::Content { content }) = &sent[0] else { panic!("{sent:?}") };
        assert_eq!(*peer, w.b.key.public());
        assert_eq!(content.kind, "stop");
        assert_eq!(content.content, Content { reply: Some("The test fails because".into()), ..Default::default() });
        // bob's machine keeps it, and his view shows it as Claude's reply.
        w.b.take_content(w.a.key.public(), (**content).clone());
        let (rows, _) = w.b.content_after(0, |_, _| true);
        assert_eq!(rows[0].reply.as_deref(), Some("The test fails because"));
        assert!(crate::render::content_line(&rows[0]).contains("[reply] Claude in alice/"), "{:?}", rows[0]);
        // A prompt's content never carries a reply.
        let ticket = w.a.hook(claude_hook("prompt")).await.unwrap().content.unwrap();
        w.a.hook_content(&ticket, reply()).unwrap();
        let sent = content_sent(&w.a);
        assert!(
            !sent.is_empty()
                && sent.iter().all(|(_, f)| matches!(f, Wire::Content { content }
            if content.content.reply.is_none())),
            "{sent:?}"
        );
        // bob leaves: no ticket for a stop any more.
        w.a.take_join_leave(w.b.key.public(), A_LINK, w.id.clone());
        assert!(w.a.hook(claude_hook("stop")).await.unwrap().content.is_none());
    }

    #[tokio::test]
    async fn no_reply_content_without_hosting() {
        let w = world();
        grant(&w, "bob");
        bob_watches(&w);
        assert!(w.a.hook(claude_hook("prompt")).await.unwrap().content.is_some());
        assert!(w.a.hook(claude_hook("stop")).await.unwrap().content.is_none());
        // Hosted with no guest: none either.
        hosting(&w);
        assert!(w.a.hook(claude_hook("stop")).await.unwrap().content.is_none());
        assert!(content_sent(&w.a).is_empty());
    }
}
