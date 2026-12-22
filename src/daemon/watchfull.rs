//! Watch in full: what a watch-full grant shows its grantee of the grantor's sessions, as it happens, beyond the
//! metadata-only activity log. Both sides of it live here.
//!
//! On the session's machine (the enforcer): a hook event of a session that a grantee's machine is watching under a live
//! grant gets a one-use content ticket (`content_ticket`). The hook reads the event's content only then, and hands it
//! back with the ticket (`hook_content`); it goes on, checked again with `may_use`, only to the grantee's machines that
//! asked for it (`content_wanted`). Nothing of it is stored or logged.
//!
//! On the grantee's machine: while a `huddle watch` asks for content, this machine tells the grantors' machines which
//! grants it wants content under (`content_wanted_update`), and keeps what comes in a bounded buffer in memory
//! (`take_content`). Once the last such watch ends, it says it wants nothing and drops the buffer.
//!
//! DESIGN.md ("Watch in full") says what is where and for how long.

use super::{Daemon, log, notify};
use crate::{
    activity::{self, Event},
    grant::{self, Content, ContentEvent, Right, SessionRef},
    net::Wire,
    proto::{ContentRow, WatchingInfo, WatchingRow},
    util,
};
use anyhow::{Result, anyhow};
use iroh::EndpointId;
use std::{
    collections::{BTreeMap, BTreeSet, HashMap, HashSet, VecDeque},
    time::{Duration, Instant},
};

/// How long a content ticket can be used.
pub(super) const TICKET_TTL: Duration = Duration::from_secs(30);
/// The most tickets outstanding at once: a hook that never hands its ticket back can't grow the map.
const MAX_TICKETS: usize = 1000;
/// The most grants one grantee machine can ask for content under at once.
pub(super) const MAX_WANTED: usize = 64;
/// The most watching notices kept for `huddle watch`.
const MAX_NOTICES: usize = 200;
/// The grantee's buffer of content: at most this many rows and this many bytes, the oldest going first.
pub(super) const MAX_BUF_RECORDS: usize = 1000;
pub(super) const MAX_BUF_BYTES: usize = 4 * 1024 * 1024;

/// What a content ticket stands for: an event of this machine's, never its content.
struct Ticket {
    session: String,
    seq: u64,
    at: i64,
    kind: String,
    tool: Option<String>,
    repo: Option<String>,
    made: Instant,
    /// The turn of this machine's own session that history keeps the content in, if it keeps it (see `history`).
    history: Option<super::history::HistRef>,
}

/// Watch-full state, in memory only. Both sides' parts are here, under one lock that is never held while the daemon's
/// `inner` is taken.
#[derive(Default)]
pub(super) struct Full {
    // The enforcer's side.
    /// Content tickets handed to hooks, by id.
    tickets: HashMap<String, Ticket>,
    /// Each grantee machine that asks for content: the link it asked on, and the grants it asks under.
    wanted: HashMap<EndpointId, (u64, BTreeSet<String>)>,
    /// Since when each grantee machine has been watching under each grant.
    watching: HashMap<(String, EndpointId), i64>,
    /// Starts and stops of the above, for `huddle watch`.
    notices: VecDeque<WatchingRow>,
    next_notice: u64,
    // The grantee's side.
    /// The local connections whose `huddle watch` asks for content.
    watchers: HashSet<u64>,
    /// The grantors' machines this one last told it wants content from.
    told: HashSet<EndpointId>,
    /// Content that came in, with the machine it came from, oldest first.
    buf: VecDeque<(EndpointId, ContentRow)>,
    buf_bytes: usize,
    next_row: u64,
}

/// A test's stand-in for the network: the links that take watch-full frames, and what was sent on them.
#[cfg(test)]
#[derive(Default)]
pub(super) struct FakeNet {
    pub links: HashMap<EndpointId, u64>,
    /// Machines connected whose links do not take these frames (an older Huddle).
    pub older: std::collections::HashSet<EndpointId>,
    /// Machines whose links take joined-session frames but not live ones (a Huddle from before live sessions).
    pub no_live: std::collections::HashSet<EndpointId>,
    /// Machines whose links take live frames but not earlier turns (a Huddle from before them).
    pub no_earlier: std::collections::HashSet<EndpointId>,
    pub sent: Vec<(EndpointId, Wire)>,
}

/// About how many bytes a row holds.
fn row_bytes(r: &ContentRow) -> usize {
    let opt = |s: &Option<String>| s.as_ref().map_or(0, String::len);
    200 + r.grant.len()
        + r.session.len()
        + r.kind.len()
        + opt(&r.tool)
        + opt(&r.prompt)
        + opt(&r.command)
        + opt(&r.input)
        + opt(&r.output)
}

impl Full {
    #[cfg(test)]
    pub(super) fn buf_is_empty(&self) -> bool {
        self.buf.is_empty() && self.tickets.is_empty()
    }
}

impl Daemon {
    /// The link `peer` takes watch-full frames on now.
    fn content_link_of(&self, peer: &EndpointId) -> Option<u64> {
        #[cfg(test)]
        if let Some(f) = self.fake_content.lock().unwrap().as_ref() {
            return f.links.get(peer).copied();
        }
        self.net()?.content_link(peer)
    }

    /// The teammates' machines that take watch-full frames now.
    fn content_peers(&self) -> Vec<EndpointId> {
        #[cfg(test)]
        if let Some(f) = self.fake_content.lock().unwrap().as_ref() {
            return f.links.keys().copied().collect();
        }
        self.net().map(|n| n.content_peers()).unwrap_or_default()
    }

    /// Sends a watch-full frame to `peer`: on `link` only, if given.
    fn send_content(&self, peer: &EndpointId, link: Option<u64>, w: Wire) -> bool {
        #[cfg(test)]
        if let Some(f) = self.fake_content.lock().unwrap().as_mut() {
            let ok = f.links.get(peer).is_some_and(|l| link.is_none_or(|w| w == *l));
            if ok {
                f.sent.push((*peer, w));
            }
            return ok;
        }
        self.net().is_some_and(|n| n.send_content(peer, link, w))
    }

    // The enforcer's side.

    /// A content ticket for `e`, an event this machine just logged: only when a grantee's machine asked for content
    /// under a grant that `may_use` says gives it this session now. The hook reads the event's content only then.
    #[cfg(test)]
    pub(super) fn content_ticket(&self, e: &Event) -> Option<String> {
        self.content_ticket_for(e, None)
    }

    /// `content_ticket`, also given when this machine's history keeps the event's content (`hist`): then the hook hands
    /// its content to this daemon, which keeps it here and sends it on only as above.
    pub(super) fn content_ticket_for(&self, e: &Event, hist: Option<super::history::HistRef>) -> Option<String> {
        // A turn's end only for a hosted session with guests: its content is Claude's reply, for them.
        let stop = e.ev.kind == "stop" && (self.hosted_has_guests(&e.ev.session) || hist.is_some());
        if !matches!(e.ev.kind.as_str(), "prompt" | "tool") && !stop {
            return None;
        }
        if hist.is_none() && self.content_targets(&e.ev.session, e.ev.repo.as_deref()).is_empty() {
            return None;
        }
        let id = ulid::Ulid::generate().to_string();
        let mut f = self.full.lock().unwrap();
        f.tickets.retain(|_, t| t.made.elapsed() < TICKET_TTL);
        if f.tickets.len() >= MAX_TICKETS {
            return None;
        }
        let t = Ticket {
            session: e.ev.session.clone(),
            seq: e.ev.seq,
            at: e.ev.at,
            kind: e.ev.kind.clone(),
            tool: e.ev.tool.clone(),
            repo: e.ev.repo.clone(),
            made: Instant::now(),
            history: hist,
        };
        f.tickets.insert(id.clone(), t);
        Some(id)
    }

    /// The grantee machines that get the content of this machine's session `session` (in `repo`) now: each that asked
    /// on the link it takes watch-full frames on now, for a grant that `may_use` says gives its person this session.
    /// With the link and the grant.
    fn content_targets(&self, session: &str, repo: Option<&str>) -> Vec<(EndpointId, u64, String)> {
        let wanted: Vec<(EndpointId, u64, BTreeSet<String>)> =
            self.full.lock().unwrap().wanted.iter().map(|(p, (l, ids))| (*p, *l, ids.clone())).collect();
        if wanted.is_empty() {
            return Vec::new();
        }
        let Some(team) = self.team_state() else { return Vec::new() };
        let s = SessionRef { session: session.to_string(), repo: repo.map(str::to_string) };
        let now = util::now_ms();
        let mut out = Vec::new();
        for (peer, link, ids) in wanted {
            if self.content_link_of(&peer) != Some(link) {
                continue;
            }
            let Some(person) = team.member(&peer).map(|m| m.person.clone()) else { continue };
            if let Some(id) = self.may_use(&person, &peer, Right::WatchFull, &s, now)
                && ids.contains(&id)
            {
                out.push((peer, link, id));
            }
        }
        out
    }

    /// The content a hook read for its ticket: sent to the machines `content_targets` names now (grants may have
    /// changed since the ticket), never stored, never logged.
    pub(super) fn hook_content(&self, ticket: &str, c: Content) -> Result<()> {
        let t = self.full.lock().unwrap().tickets.remove(ticket).filter(|t| t.made.elapsed() < TICKET_TTL);
        let t = t.ok_or_else(|| anyhow!("no content ticket {} here", util::one_line(ticket, 40)))?;
        let c = grant::tidy_content(c);
        // Kept in history here; of it, only a live session's earlier turns ever go to another machine (to a guest who
        // joined, `Daemon::take_live_earlier_ask`).
        if let Some(h) = &t.history {
            self.history_content(h, &t.kind, &c);
        }
        let mut targets = self.content_targets(&t.session, t.repo.as_deref());
        // Claude's reply goes only to the guests of the hosted session, and nothing else of a turn's end goes at all.
        let c = if t.kind == "stop" {
            let guests = self.hosted_guests(&t.session);
            targets.retain(|(peer, ..)| guests.contains(peer));
            Content { reply: c.reply, ..Default::default() }
        } else {
            Content { reply: None, ..c }
        };
        if c == Content::default() {
            return Ok(());
        }
        for (peer, link, id) in targets {
            let ev = ContentEvent {
                grant: id,
                session: t.session.clone(),
                seq: t.seq,
                at: t.at,
                kind: t.kind.clone(),
                tool: t.tool.clone(),
                content: c.clone(),
            };
            if serde_json::to_vec(&ev).map_or(true, |b| b.len() > grant::MAX_CONTENT_BYTES) {
                log(&format!("content for {} not sent: too large", peer.fmt_short()));
                continue;
            }
            self.send_content(&peer, Some(link), Wire::Content { content: Box::new(ev) });
        }
        Ok(())
    }

    /// A grantee's machine says which grants it wants content under now. Kept: at most `MAX_WANTED` grants of this
    /// machine's person's, live and not revoked, that name `peer` as a machine of the grantee's, as it is now. For a
    /// grant over one session, only on that session's machine.
    pub fn content_wanted(&self, peer: EndpointId, link: u64, grants: Vec<String>) {
        let Some(team) = self.team_state() else { return };
        let domain = grant::domain(&team);
        let (me, now) = (self.key.public(), util::now_ms());
        let rows = self.inner.lock().unwrap().store.grants(&domain).unwrap_or_default();
        let by_id: HashMap<&str, &crate::store::GrantRow> = rows.iter().map(|r| (r.0.body.id.as_str(), r)).collect();
        let entry = team.members.get(&peer.to_string()).map(|m| m.body.ts);
        let person = team.member(&peer).filter(|_| team.is_active(&peer)).map(|m| m.person.clone());
        let mut keep = BTreeSet::new();
        for id in &grants {
            if keep.len() >= MAX_WANTED {
                break;
            }
            let Some((signed, received_at, reason)) = by_id.get(id.as_str()) else { continue };
            let b = &signed.body;
            let ok = b.grantor == self.person
                && b.right == Right::WatchFull
                && reason.is_none()
                && now < grant::effective_expiry(b, *received_at)
                && person.as_deref() == Some(b.grantee.as_str())
                && b.to.iter().any(|p| p.endpoint == peer && Some(p.entry) == entry)
                && b.session.as_ref().is_none_or(|s| s.origin == me);
            if ok {
                keep.insert(id.clone());
            }
        }
        self.set_wanted(peer, Some((link, keep)));
    }

    /// The link to `peer` ended: what it asked for on it ends too, and it is told again on its next link.
    pub fn content_link_closed(&self, peer: &EndpointId, link: u64) {
        let asked = {
            let mut f = self.full.lock().unwrap();
            f.told.remove(peer);
            f.wanted.get(peer).is_some_and(|(l, _)| *l == link)
        };
        if asked {
            self.set_wanted(*peer, None);
        }
    }

    /// What `peer` asks for now (`None`: nothing), noting who started and stopped watching.
    fn set_wanted(&self, peer: EndpointId, new: Option<(u64, BTreeSet<String>)>) {
        let now = util::now_ms();
        let (started, stopped) = {
            let mut f = self.full.lock().unwrap();
            let new_ids = new.as_ref().map(|(_, ids)| ids.clone()).unwrap_or_default();
            let old = match new {
                Some((link, ids)) if !ids.is_empty() => f.wanted.insert(peer, (link, ids)),
                _ => f.wanted.remove(&peer),
            };
            let old = old.map(|(_, ids)| ids).unwrap_or_default();
            let started: Vec<String> = new_ids.difference(&old).cloned().collect();
            let stopped: Vec<String> = old.difference(&new_ids).cloned().collect();
            for id in &started {
                f.watching.insert((id.clone(), peer), now);
            }
            for id in &stopped {
                f.watching.remove(&(id.clone(), peer));
            }
            (started, stopped)
        };
        for id in started {
            self.watching_notice(&id, &peer, true, now);
        }
        for id in stopped {
            self.watching_notice(&id, &peer, false, now);
        }
    }

    /// Notes for `huddle watch` that `peer` started (`on`) or stopped watching under the grant `id`; a start also shows
    /// a notice on this computer's desktop.
    fn watching_notice(&self, id: &str, peer: &EndpointId, on: bool, now: i64) {
        let team = self.team_state();
        let machine = team
            .as_ref()
            .and_then(|t| t.member(peer))
            .map_or_else(|| peer.fmt_short().to_string(), |m| m.machine.clone());
        let held = team.as_ref().and_then(|t| {
            let g = self.inner.lock().unwrap();
            g.store.grant(&grant::domain(t), id).ok().flatten()
        });
        let (grantee, label) = match &held {
            Some((signed, ..)) => (signed.body.grantee.clone(), self.grant_scope_text(&signed.body)),
            None => ("?".to_string(), "?".to_string()),
        };
        if on {
            notify::notice(
                "Huddle: watched in full",
                &format!(
                    "{grantee} is watching {label} in full from {machine}. `{} revoke {id}` stops it.",
                    crate::CLI
                ),
            );
            log(&format!("{grantee} ({machine}) started watching in full under grant {id}"));
        } else {
            log(&format!("{grantee} ({machine}) stopped watching in full under grant {id}"));
        }
        {
            let mut f = self.full.lock().unwrap();
            f.next_notice += 1;
            let row = WatchingRow { id: f.next_notice, grant: id.to_string(), grantee, machine, label, since: now, on };
            f.notices.push_back(row);
            while f.notices.len() > MAX_NOTICES {
                f.notices.pop_front();
            }
        }
        self.activity_arrived.notify_waiters();
    }

    /// What a grant covers, as the owner reads it: "your session <name>" or "your sessions in project <name>".
    fn grant_scope_text(&self, g: &grant::Grant) -> String {
        let team = self.team_state();
        let project = team
            .as_ref()
            .and_then(|t| t.projects().into_iter().find(|p| p.id == g.project))
            .map_or_else(|| g.project.chars().take(8).collect(), |p| p.name);
        match &g.session {
            Some(s) => {
                let label = self
                    .inner
                    .lock()
                    .unwrap()
                    .store
                    .activity_session_key(&s.session)
                    .ok()
                    .flatten()
                    .map(|(_, label)| label)
                    .filter(|l| !l.is_empty())
                    .unwrap_or_else(|| s.session.clone());
                format!("your session {label}")
            }
            None => format!("your sessions in project {project}"),
        }
    }

    /// Who is watching under the grant `id` now, from which machine and since when.
    pub(super) fn watching_of(&self, id: &str) -> Vec<WatchingInfo> {
        let team = self.team_state();
        let f = self.full.lock().unwrap();
        let mut out: Vec<WatchingInfo> = f
            .watching
            .iter()
            .filter(|((g, _), _)| g == id)
            .map(|((_, peer), since)| WatchingInfo {
                machine: team
                    .as_ref()
                    .and_then(|t| t.member(peer))
                    .map_or_else(|| peer.fmt_short().to_string(), |m| m.machine.clone()),
                since: *since,
            })
            .collect();
        out.sort_by(|a, b| (a.since, &a.machine).cmp(&(b.since, &b.machine)));
        out
    }

    /// A grant was revoked or voided here: whatever it gives now stops. On the enforcer's side its grantees' machines
    /// no longer get content under it; on the grantee's side what came under it is dropped, and the grantors' machines
    /// are told what this one still wants.
    pub(super) fn content_stop(&self, id: &str) {
        let asking: Vec<(EndpointId, u64, BTreeSet<String>)> = {
            let mut f = self.full.lock().unwrap();
            f.buf.retain(|(_, r)| r.grant != id);
            f.buf_bytes = f.buf.iter().map(|(_, r)| row_bytes(r)).sum();
            f.wanted
                .iter()
                .filter(|(_, (_, ids))| ids.contains(id))
                .map(|(p, (l, ids))| (*p, *l, ids.iter().filter(|g| *g != id).cloned().collect()))
                .collect()
        };
        for (peer, link, ids) in asking {
            self.set_wanted(peer, Some((link, ids)));
        }
        self.content_wanted_update();
    }

    /// Drops expired tickets, and wanted grants that ended (`grants_loop`).
    pub(super) fn content_tidy(&self) {
        let ended: Vec<String> = {
            let mut f = self.full.lock().unwrap();
            f.tickets.retain(|_, t| t.made.elapsed() < TICKET_TTL);
            f.wanted.values().flat_map(|(_, ids)| ids.iter().cloned()).collect::<BTreeSet<_>>().into_iter().collect()
        };
        if ended.is_empty() {
            return;
        }
        let now = util::now_ms();
        let live: HashSet<String> = match self.team_state() {
            Some(team) => {
                let rows = self.inner.lock().unwrap().store.grants(&grant::domain(&team)).unwrap_or_default();
                rows.into_iter()
                    .filter(|(s, at, reason)| reason.is_none() && now < grant::effective_expiry(&s.body, *at))
                    .map(|(s, ..)| s.body.id)
                    .collect()
            }
            None => HashSet::new(),
        };
        let asking: Vec<(EndpointId, u64, BTreeSet<String>)> = {
            let f = self.full.lock().unwrap();
            f.wanted
                .iter()
                .filter(|(_, (_, ids))| ids.iter().any(|i| !live.contains(i)))
                .map(|(p, (l, ids))| (*p, *l, ids.iter().filter(|i| live.contains(*i)).cloned().collect()))
                .collect()
        };
        for (peer, link, ids) in asking {
            self.set_wanted(peer, Some((link, ids)));
        }
    }

    // The grantee's side.

    /// A local connection's `huddle watch` asks for content (`on`), or ended. The first and the last tell the
    /// grantors' machines.
    pub(super) fn content_watch(&self, conn: u64, on: bool) {
        let changed = {
            let mut f = self.full.lock().unwrap();
            let before = f.watchers.is_empty();
            if on {
                f.watchers.insert(conn);
            } else {
                f.watchers.remove(&conn);
            }
            before != f.watchers.is_empty()
        };
        if changed {
            self.content_wanted_update();
        }
    }

    /// Tells the grantors' machines which grants this machine wants content under now: with no `huddle watch` asking,
    /// none (and the buffer goes); otherwise each live watch-full grant given to this person that names this machine as
    /// it is now, to the grantor's active machines that take watch-full frames.
    pub fn content_wanted_update(&self) {
        let watching = {
            let mut f = self.full.lock().unwrap();
            if f.watchers.is_empty() {
                f.buf.clear();
                f.buf_bytes = 0;
            }
            !f.watchers.is_empty()
        };
        let mut by: BTreeMap<String, Vec<String>> = BTreeMap::new();
        let team = self.team_state();
        if watching && let Some(team) = &team {
            let (me, now) = (self.key.public(), util::now_ms());
            let entry = team.members.get(&me.to_string()).map(|m| m.body.ts);
            let rows = self.inner.lock().unwrap().store.grants(&grant::domain(team)).unwrap_or_default();
            for (signed, received_at, reason) in rows {
                let b = &signed.body;
                if b.grantee == self.person
                    && b.right == Right::WatchFull
                    && reason.is_none()
                    && now < grant::effective_expiry(b, received_at)
                    && b.to.iter().any(|p| p.endpoint == me && Some(p.entry) == entry)
                {
                    let ids = by.entry(b.grantor.clone()).or_default();
                    if ids.len() < MAX_WANTED {
                        ids.push(b.id.clone());
                    }
                }
            }
        }
        let mut told = HashSet::new();
        if let Some(team) = &team {
            for peer in self.content_peers() {
                let Some(m) = team.member(&peer).filter(|_| team.is_active(&peer)) else { continue };
                if let Some(ids) = by.get(&m.person)
                    && self.send_content(&peer, None, Wire::ContentWanted { grants: ids.clone() })
                {
                    told.insert(peer);
                }
            }
        }
        let before = std::mem::replace(&mut self.full.lock().unwrap().told, told.clone());
        for peer in before.difference(&told) {
            self.send_content(peer, None, Wire::ContentWanted { grants: Vec::new() });
        }
    }

    /// Whether this machine takes content under the grant `id` from `peer`, for the session `session`: it holds the
    /// grant, given to its person, naming this machine as it is now, live and not revoked; `peer` is an active machine
    /// of the grantor's; and, for a grant over one session, it is that session's machine. The grantor's name, if so.
    fn content_allowed(&self, peer: &EndpointId, id: &str, session: &str) -> Option<String> {
        let team = self.team_state()?;
        let (me, now) = (self.key.public(), util::now_ms());
        let entry = team.members.get(&me.to_string()).map(|m| m.body.ts);
        let (signed, received_at, reason) =
            self.inner.lock().unwrap().store.grant(&grant::domain(&team), id).ok().flatten()?;
        let b = &signed.body;
        let ok = b.grantee == self.person
            && b.right == Right::WatchFull
            && b.to.iter().any(|p| p.endpoint == me && Some(p.entry) == entry)
            && reason.is_none()
            && now < grant::effective_expiry(b, received_at)
            && team.is_active(peer)
            && team.member(peer).is_some_and(|m| m.person == b.grantor)
            && b.session.as_ref().is_none_or(|s| s.origin == *peer && s.session == session);
        ok.then(|| b.grantor.clone())
    }

    /// Content from a grantor's machine: kept in memory for `huddle watch` only while one asks for it, and only under
    /// a grant `content_allowed` says gives it. Anything else is dropped, and the log names only the machine.
    /// Puts a row in the grantee's buffer, as if it had come in (for tests of what may read it).
    #[cfg(test)]
    pub(super) fn plant_content(&self, peer: EndpointId, row: ContentRow) {
        self.full.lock().unwrap().buf.push_back((peer, row));
    }

    pub fn take_content(&self, peer: EndpointId, ev: ContentEvent) {
        if self.full.lock().unwrap().watchers.is_empty() {
            return log(&format!("content from {} dropped: nobody here is watching", peer.fmt_short()));
        }
        let Some(person) = self.content_allowed(&peer, &ev.grant, &ev.session) else {
            return log(&format!("content from {} refused", peer.fmt_short()));
        };
        if !activity::KINDS.contains(&ev.kind.as_str()) {
            return log(&format!("content from {} refused", peer.fmt_short()));
        }
        let machine = self.team_state().and_then(|t| t.member(&peer).map(|m| m.machine.clone())).unwrap_or_default();
        let c = grant::tidy_content(ev.content);
        {
            let mut f = self.full.lock().unwrap();
            if f.watchers.is_empty() {
                return;
            }
            f.next_row += 1;
            let row = ContentRow {
                id: f.next_row,
                grant: ev.grant,
                machine,
                person,
                label: "?".into(),
                repo: None,
                session: ev.session,
                seq: ev.seq,
                at: ev.at,
                kind: ev.kind,
                tool: ev.tool.map(|t| util::one_line(&t, 64)),
                prompt: c.prompt,
                command: c.command,
                input: c.input,
                output: c.output,
                reply: c.reply,
            };
            f.buf_bytes += row_bytes(&row);
            f.buf.push_back((peer, row));
            while f.buf.len() > MAX_BUF_RECORDS || f.buf_bytes > MAX_BUF_BYTES {
                match f.buf.pop_front() {
                    Some((_, r)) => f.buf_bytes -= row_bytes(&r),
                    None => break,
                }
            }
        }
        self.activity_arrived.notify_waiters();
    }

    /// The content rows after `after` that `keep` lets through (given each row's machine, and its label and
    /// repository as looked up), and that this machine still takes under their grants now. With the last id looked at.
    pub(super) fn content_after(
        &self,
        after: u64,
        keep: impl Fn(&EndpointId, &ContentRow) -> bool,
    ) -> (Vec<ContentRow>, u64) {
        let rows: Vec<(EndpointId, ContentRow)> =
            self.full.lock().unwrap().buf.iter().filter(|(_, r)| r.id > after).cloned().collect();
        let last = rows.iter().map(|(_, r)| r.id).max().unwrap_or(after);
        let mut out = Vec::new();
        for (peer, mut r) in rows {
            if self.content_allowed(&peer, &r.grant, &r.session).is_none() {
                continue;
            }
            let found = {
                let g = self.inner.lock().unwrap();
                g.store.activity_label(&peer.to_string(), &r.session, r.seq).ok().flatten()
            };
            if let Some((label, repo)) = found {
                r.label = label;
                r.repo = repo;
            }
            if keep(&peer, &r) {
                out.push(r);
            }
        }
        (out, last)
    }

    /// The watching notices after `after` that `keep` lets through, with the last id looked at.
    pub(super) fn notices_after(&self, after: u64, keep: impl Fn(&WatchingRow) -> bool) -> (Vec<WatchingRow>, u64) {
        let f = self.full.lock().unwrap();
        let rows: Vec<&WatchingRow> = f.notices.iter().filter(|r| r.id > after).collect();
        let last = rows.iter().map(|r| r.id).max().unwrap_or(after);
        (rows.into_iter().filter(|r| keep(r)).cloned().collect(), last)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        config::Config,
        git::GitInfo,
        project::Change,
        proto::{
            ActivityFilter, ActivityInput, ActivityPage, HookCall, HookReply, Request, SessionReg, Tier, WatchCursor,
        },
        team::TeamState,
    };
    use iroh::SecretKey;
    use std::sync::Arc;

    /// alex's laptop (`a`) and bob's xps (`b`), two daemons in one team, with carol's air; project api lists acme/api
    /// with all three. Each daemon's stand-in network links it to the other.
    struct World {
        a: Arc<Daemon>,
        b: Arc<Daemon>,
        air: SecretKey,
    }

    const A_LINK: u64 = 1;
    const B_LINK: u64 = 2;

    fn world() -> World {
        // History off: these tests are about what watch-full hands out and sends; history's own tickets are
        // tested in `daemon::history`.
        let off = crate::config::HistoryConfig { keep_days: 0 };
        let a = Arc::new(super::super::test_daemon(Config {
            person: Some("alex".into()),
            history: off.clone(),
            ..Default::default()
        }));
        let b = Arc::new(super::super::test_daemon(Config {
            person: Some("bob".into()),
            history: off,
            ..Default::default()
        }));
        let air = SecretKey::generate();
        let mut team = TeamState::found("acme", &a.person, &a.machine, &a.key);
        team.put_member(&a.key, b.key.public(), "bob", "xps", true);
        team.put_member(&a.key, air.public(), "carol", "air", true);
        team.project_create(&a.key, "api", &["acme/api".into()]).unwrap();
        let add = Change { add: vec!["bob".into(), "carol".into()], ..Default::default() };
        team.project_change(&a.key, "api", &add).unwrap();
        a.inner.lock().unwrap().team = Some(team.clone());
        b.inner.lock().unwrap().team = Some(team);
        // On alex's laptop, bob's xps is on link 1; on bob's xps, alex's laptop is on link 2.
        *a.fake_content.lock().unwrap() =
            Some(FakeNet { links: [(b.key.public(), A_LINK)].into(), ..Default::default() });
        *b.fake_content.lock().unwrap() =
            Some(FakeNet { links: [(a.key.public(), B_LINK)].into(), ..Default::default() });
        a.verified_in_person("bob", &a.verify_code("bob").unwrap().digest).unwrap();
        World { a, b, air }
    }

    /// A Codex session of alex's in acme/api: its key.
    fn session(d: &Daemon, id: &str) -> String {
        let reg = SessionReg {
            key: format!("codex:{id}"),
            agent: "codex".into(),
            cwd: "/work/api".into(),
            agent_session_id: Some(id.into()),
            pid: None,
            tier: Tier::Pull,
            name: None,
            claude_dir: None,
        };
        let git = GitInfo { root: Some("/work/api".into()), repo: Some("acme/api".into()), branch: None };
        d.register_quiet(None, reg.clone(), git).unwrap();
        d.inner.lock().unwrap().store.activity_pin_label(&reg.key, "api-codex", util::now_ms()).unwrap();
        reg.key
    }

    fn hook_call(id: &str, event: &str) -> HookCall {
        HookCall {
            through_reason: Some(false),
            claude: None,
            subagent: false,
            host: None,
            agent: "codex".into(),
            event: event.into(),
            session_id: id.into(),
            cwd: Some("/work/api".into()),
            pid: None,
            mail: false,
            transcript: None,
            doing: None,
            name: None,
            dirs: Vec::new(),
            keep: false,
            codex_home: None,
            activity: Some(ActivityInput { tool: Some("Bash".into()), targets: Vec::new() }),
            seen: None,
        }
    }

    async fn hook(d: &Arc<Daemon>, id: &str, event: &str) -> HookReply {
        d.hook(hook_call(id, event)).await.unwrap()
    }

    /// The grant `id` of alex's, as bob's machine gets it.
    fn hand_over(w: &World, id: &str) {
        let team = w.a.team_state().unwrap();
        let signed = w.a.inner.lock().unwrap().store.grant(&grant::domain(&team), id).unwrap().unwrap().0;
        w.b.take_grant(w.a.key.public(), signed, None);
    }

    /// Frames `from` sent to `to` since last time, taken in by `to` as its network would.
    fn pump(from: &Daemon, to: &Daemon) -> usize {
        let sent: Vec<Wire> = {
            let mut f = from.fake_content.lock().unwrap();
            let f = f.as_mut().unwrap();
            let (theirs, rest) = std::mem::take(&mut f.sent).into_iter().partition(|(p, _)| *p == to.key.public());
            f.sent = rest;
            theirs.into_iter().map(|(_, w)| w).collect()
        };
        let link = to.fake_content.lock().unwrap().as_ref().unwrap().links[&from.key.public()];
        let n = sent.len();
        for w in sent {
            match w {
                Wire::ContentWanted { grants } => to.content_wanted(from.key.public(), link, grants),
                Wire::Content { content } => to.take_content(from.key.public(), *content),
                other => panic!("not a watch-full frame: {other:?}"),
            }
        }
        n
    }

    fn sent(d: &Daemon) -> Vec<(EndpointId, Wire)> {
        d.fake_content.lock().unwrap().as_ref().unwrap().sent.clone()
    }

    fn marked(marker: &str) -> Content {
        Content {
            prompt: Some(format!("deploy {marker}")),
            command: Some(format!("echo {marker}")),
            input: Some(format!("{{\"description\":\"{marker}\"}}")),
            output: Some(marker.into()),
            reply: None,
        }
    }

    /// bob's `huddle watch` follows on connection 7, and alex's laptop hears what it wants.
    fn bob_watches(w: &World) {
        w.b.content_watch(7, true);
        pump(&w.b, &w.a);
    }

    async fn page(d: &Arc<Daemon>, after: WatchCursor) -> ActivityPage {
        d.activity_since_with(after, None, ActivityFilter::default(), 0, true, true).await.unwrap()
    }

    #[tokio::test]
    async fn no_grant_or_no_watcher_means_no_ticket() {
        let w = world();
        session(&w.a, "s1");
        // No grant: no ticket, so the hook reads no content.
        assert_eq!(hook(&w.a, "s1", "prompt").await.content, None);
        let id = w.a.give_confirmed("bob", Right::WatchFull, None, Some("api"));
        hand_over(&w, &id);
        // A grant nobody watches under: none either.
        assert_eq!(hook(&w.a, "s1", "prompt").await.content, None);
        assert!(sent(&w.b).is_empty());
        // Watching: a ticket for prompts and tool calls only.
        bob_watches(&w);
        assert!(hook(&w.a, "s1", "prompt").await.content.is_some());
        assert!(hook(&w.a, "s1", "tool").await.content.is_some());
        assert_eq!(hook(&w.a, "s1", "stop").await.content, None);
        // Another right gives none.
        let w2 = world();
        session(&w2.a, "s1");
        let other = w2.a.give_confirmed("bob", Right::Approve, None, Some("api"));
        hand_over(&w2, &other);
        bob_watches(&w2);
        assert!(w2.a.full.lock().unwrap().wanted.is_empty());
        assert_eq!(hook(&w2.a, "s1", "prompt").await.content, None);
    }

    #[tokio::test]
    async fn a_ticket_is_single_use_and_expires() {
        let w = world();
        session(&w.a, "s1");
        let id = w.a.give_confirmed("bob", Right::WatchFull, None, Some("api"));
        hand_over(&w, &id);
        bob_watches(&w);
        let t = hook(&w.a, "s1", "prompt").await.content.unwrap();
        w.a.hook_content(&t, marked("one")).unwrap();
        let e = w.a.hook_content(&t, marked("two")).unwrap_err().to_string();
        assert!(e.starts_with("no content ticket"), "{e}");
        assert_eq!(sent(&w.a).len(), 1);
        // A ticket older than its time.
        let t = hook(&w.a, "s1", "prompt").await.content.unwrap();
        w.a.full.lock().unwrap().tickets.get_mut(&t).unwrap().made = Instant::now() - TICKET_TTL;
        assert!(w.a.hook_content(&t, marked("three")).is_err());
        assert!(w.a.hook_content("01ARZ3NDEKTSV4RRFFQ69G5FAV", marked("four")).is_err());
        assert_eq!(sent(&w.a).len(), 1);
        // The grantee takes the one that was sent; the ticket held no content.
        pump(&w.a, &w.b);
        let p = page(&w.b, WatchCursor::default()).await;
        assert_eq!(p.content.len(), 1);
        assert_eq!(p.content[0].output.as_deref(), Some("one"));
    }

    #[tokio::test]
    async fn content_goes_only_to_peers_that_pass_may_use_and_asked() {
        let w = world();
        let key = session(&w.a, "s1");
        let id = w.a.give_confirmed("bob", Right::WatchFull, None, Some("api"));
        hand_over(&w, &id);
        // carol's machine asks under bob's grant, on a link of hers: not kept.
        w.a.fake_content.lock().unwrap().as_mut().unwrap().links.insert(w.air.public(), 9);
        w.a.content_wanted(w.air.public(), 9, vec![id.clone()]);
        assert!(w.a.full.lock().unwrap().wanted.is_empty());
        // bob's machine asks for a grant id that is not one: not kept either.
        w.a.content_wanted(w.b.key.public(), A_LINK, vec!["01ARZ3NDEKTSV4RRFFQ69G5FAV".into()]);
        assert!(w.a.full.lock().unwrap().wanted.is_empty());
        // Asked on a link that is not the one it takes watch-full frames on now: no ticket.
        w.a.content_wanted(w.b.key.public(), 5, vec![id.clone()]);
        assert_eq!(hook(&w.a, "s1", "prompt").await.content, None);
        // Asked as it should: only bob's machine gets it, under that grant.
        bob_watches(&w);
        let t = hook(&w.a, "s1", "tool").await.content.unwrap();
        w.a.hook_content(&t, marked("x")).unwrap();
        let out = sent(&w.a);
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].0, w.b.key.public());
        let Wire::Content { content } = &out[0].1 else { panic!("{:?}", out[0].1) };
        assert_eq!(content.grant, id);
        assert_eq!(Some(content.session.clone()), w.a.session_ref(&key).map(|s| s.session));
        // A grant over one session asked for, and a hook of another session in the same project: `may_use` says no.
        let w2 = world();
        let one = session(&w2.a, "s1");
        session(&w2.a, "s2");
        let s1 = w2.a.session_ref(&one).unwrap().session;
        let only = w2.a.give_confirmed("bob", Right::WatchFull, Some(&s1), None);
        hand_over(&w2, &only);
        bob_watches(&w2);
        assert!(w2.a.full.lock().unwrap().wanted.values().any(|(_, ids)| ids.contains(&only)));
        assert_eq!(hook(&w2.a, "s2", "prompt").await.content, None);
        assert!(hook(&w2.a, "s1", "prompt").await.content.is_some());
        // Too large to send: dropped.
        let t = hook(&w.a, "s1", "tool").await.content.unwrap();
        let big = "\u{10348}".repeat(grant::MAX_OUTPUT);
        w.a.hook_content(&t, Content { prompt: Some(big.clone()), output: Some(big), ..Default::default() }).unwrap();
        assert_eq!(sent(&w.a).len(), 1);
        // Revoked after the ticket was handed out: what the hook sends goes nowhere.
        let t = hook(&w.a, "s1", "tool").await.content.unwrap();
        w.a.grant_revoke(Some(id), None, None, false).unwrap();
        w.a.hook_content(&t, marked("y")).unwrap();
        assert_eq!(sent(&w.a).len(), 1);
        assert!(w.a.full.lock().unwrap().wanted.is_empty());
    }

    #[tokio::test]
    async fn content_is_never_stored() {
        let w = world();
        session(&w.a, "s1");
        let id = w.a.give_confirmed("bob", Right::WatchFull, None, Some("api"));
        hand_over(&w, &id);
        bob_watches(&w);
        let marker = format!("hdlsecret{}", ulid::Ulid::generate());
        let t = hook(&w.a, "s1", "tool").await.content.unwrap();
        w.a.hook_content(&t, marked(&marker)).unwrap();
        assert_eq!(pump(&w.a, &w.b), 1);
        assert!(page(&w.b, WatchCursor::default()).await.content[0].output.as_deref() == Some(marker.as_str()));
        for d in [&w.a, &w.b] {
            let text = d.inner.lock().unwrap().store.all_text();
            assert!(text.len() > 10, "{text:?}");
            assert!(!text.iter().any(|t| t.contains(&marker)), "stored on {}", d.person);
        }
    }

    /// A content event of `session` under `grant`.
    fn event(grant: &str, session: &str) -> ContentEvent {
        ContentEvent {
            grant: grant.into(),
            session: session.into(),
            seq: 1,
            at: util::now_ms(),
            kind: "tool".into(),
            tool: Some("Bash".into()),
            content: marked("z"),
        }
    }

    fn buffered(d: &Daemon) -> usize {
        d.full.lock().unwrap().buf.len()
    }

    #[tokio::test]
    async fn the_grantee_refuses_content_without_a_live_grant_from_that_grantor_or_without_a_watcher() {
        let w = world();
        let key = session(&w.a, "s1");
        let s = w.a.session_ref(&key).unwrap().session;
        let laptop = w.a.key.public();
        let project = w.a.give_confirmed("bob", Right::WatchFull, None, Some("api"));
        let one = w.a.give_confirmed("bob", Right::WatchFull, Some(&s), None);
        let approve = w.a.give_confirmed("bob", Right::Approve, None, Some("api"));
        for id in [&project, &one, &approve] {
            hand_over(&w, id);
        }
        // Nobody watching here: dropped.
        w.b.take_content(laptop, event(&project, &s));
        assert_eq!(buffered(&w.b), 0);
        w.b.content_watch(7, true);
        // A grant this machine does not hold, one of another right, from a machine not the grantor's, or a session
        // grant's content from another session or machine: refused.
        w.b.take_content(laptop, event("01ARZ3NDEKTSV4RRFFQ69G5FAV", &s));
        w.b.take_content(laptop, event(&approve, &s));
        w.b.take_content(w.air.public(), event(&project, &s));
        w.b.take_content(laptop, event(&one, &ulid::Ulid::generate().to_string()));
        w.b.take_content(laptop, ContentEvent { kind: "doing".into(), ..event(&project, &s) });
        assert_eq!(buffered(&w.b), 0);
        // Under a live grant from its grantor's machine: kept.
        w.b.take_content(laptop, event(&project, &s));
        w.b.take_content(laptop, event(&one, &s));
        assert_eq!(buffered(&w.b), 2);
        // Revoked: what came under it goes, and nothing more is taken.
        w.b.grant_revoke(Some(one.clone()), None, None, false).unwrap();
        assert_eq!(buffered(&w.b), 1);
        w.b.take_content(laptop, event(&one, &s));
        assert_eq!(buffered(&w.b), 1);
        // Expired on this machine's clock (it arrived an hour before it was issued, for an hour): refused, and no
        // longer shown.
        {
            let team = w.b.team_state().unwrap();
            let g = w.b.inner.lock().unwrap();
            g.store.forget_grants(None).unwrap();
            let (signed, ..) = w.a.inner.lock().unwrap().store.grant(&grant::domain(&team), &project).unwrap().unwrap();
            g.store.put_grant(&grant::domain(&team), &signed, signed.body.issued_at - 3_600_000).unwrap();
        }
        w.b.take_content(laptop, event(&project, &s));
        assert_eq!(buffered(&w.b), 1);
        // The row that came while it was live is not shown either.
        assert!(page(&w.b, WatchCursor::default()).await.content.is_empty());
    }

    #[tokio::test]
    async fn the_buffer_keeps_its_bounds_and_empties_when_the_last_watcher_leaves() {
        let w = world();
        let key = session(&w.a, "s1");
        let s = w.a.session_ref(&key).unwrap().session;
        let id = w.a.give_confirmed("bob", Right::WatchFull, None, Some("api"));
        hand_over(&w, &id);
        w.b.content_watch(7, true);
        w.b.content_watch(8, true);
        let small = |i: u64| ContentEvent {
            seq: i,
            content: Content { prompt: Some("p".into()), ..Default::default() },
            ..event(&id, &s)
        };
        for i in 0..(MAX_BUF_RECORDS as u64 + 100) {
            w.b.take_content(w.a.key.public(), small(i));
        }
        assert_eq!(buffered(&w.b), MAX_BUF_RECORDS);
        // The oldest went first.
        assert_eq!(w.b.full.lock().unwrap().buf.front().unwrap().1.seq, 100);
        let big = "x".repeat(grant::MAX_OUTPUT * 2);
        for i in 0..400 {
            let c = Content {
                prompt: Some(big.clone()),
                input: Some(big.clone()),
                output: Some(big.clone()),
                ..marked("b")
            };
            w.b.take_content(w.a.key.public(), ContentEvent { seq: i, content: c, ..event(&id, &s) });
        }
        {
            let f = w.b.full.lock().unwrap();
            assert!(f.buf_bytes <= MAX_BUF_BYTES && f.buf.len() < MAX_BUF_RECORDS, "{} {}", f.buf_bytes, f.buf.len());
            assert_eq!(f.buf_bytes, f.buf.iter().map(|(_, r)| row_bytes(r)).sum::<usize>());
            // Clipped to the caps on this side too.
            assert_eq!(f.buf.back().unwrap().1.output.as_ref().unwrap().chars().count(), grant::MAX_OUTPUT + 1);
        }
        w.b.fake_content.lock().unwrap().as_mut().unwrap().sent.clear();
        // One watcher left: kept. The last: gone, and alex's laptop is told bob wants nothing.
        w.b.content_watch(7, false);
        assert!(buffered(&w.b) > 0);
        w.b.drop_conn(8);
        assert_eq!(buffered(&w.b), 0);
        let out = sent(&w.b);
        assert!(
            matches!(out.as_slice(), [(p, Wire::ContentWanted { grants })] if *p == w.a.key.public() && grants.is_empty()),
            "{out:?}"
        );
        w.b.take_content(w.a.key.public(), small(1));
        assert_eq!(buffered(&w.b), 0);
    }

    #[tokio::test]
    async fn watching_starts_and_stops_with_content_wanted_and_link_close() {
        let w = world();
        session(&w.a, "s1");
        let id = w.a.give_confirmed("bob", Right::WatchFull, None, Some("api"));
        hand_over(&w, &id);
        let xps = w.b.key.public();
        let notices = |d: &Arc<Daemon>| d.notices_after(0, |_| true).0;
        bob_watches(&w);
        assert_eq!(w.a.watching_of(&id).iter().map(|i| i.machine.as_str()).collect::<Vec<_>>(), ["xps"]);
        let listed = w.a.grants_list(false).unwrap();
        assert_eq!(listed[0].watching.len(), 1);
        let n = notices(&w.a);
        assert_eq!(n.len(), 1);
        assert!(n[0].on && n[0].grantee == "bob" && n[0].machine == "xps" && n[0].grant == id, "{n:?}");
        assert_eq!(n[0].label, "your sessions in project api");
        // Asking again changes nothing.
        w.a.content_wanted(xps, A_LINK, vec![id.clone()]);
        assert_eq!(notices(&w.a).len(), 1);
        // Another link of bob's closing: still watching. Its own link closing: stopped.
        w.a.content_link_closed(&xps, 99);
        assert_eq!(w.a.watching_of(&id).len(), 1);
        w.a.content_link_closed(&xps, A_LINK);
        assert!(w.a.watching_of(&id).is_empty());
        let n = notices(&w.a);
        assert_eq!(n.len(), 2);
        assert!(!n[1].on);
        // Asking for nothing stops it too; so does a revoke.
        w.a.content_wanted(xps, A_LINK, vec![id.clone()]);
        w.a.content_wanted(xps, A_LINK, Vec::new());
        assert!(w.a.watching_of(&id).is_empty());
        w.a.content_wanted(xps, A_LINK, vec![id.clone()]);
        w.a.grant_revoke(Some(id.clone()), None, None, false).unwrap();
        assert!(w.a.watching_of(&id).is_empty());
        let n = notices(&w.a);
        assert_eq!(n.iter().map(|r| r.on).collect::<Vec<_>>(), [true, false, true, false, true, false]);
        // Shown by `huddle watch`, after the cursor.
        let p = w.a.activity_since_with(WatchCursor::default(), None, ActivityFilter::default(), 0, false, true).await;
        let p = p.unwrap();
        assert_eq!(p.watching.len(), 6);
        let p = w.a.activity_since_with(p.cursor, None, ActivityFilter::default(), 0, false, true).await.unwrap();
        assert!(p.watching.is_empty());
        // A client from before notices (Phase 1's `huddle watch`) drops the cursor's `notices`, so it would get the same
        // rows back at once, forever: it gets none, and its wait is not cut short by them.
        let (events, overlaps) = (p.cursor.events, p.cursor.overlaps);
        let old =
            format!(r#"{{"op":"activity_since","after":{{"events":{events},"overlaps":{overlaps}}},"wait_secs":1}}"#);
        let old: Request = serde_json::from_str(&old).unwrap();
        let Request::ActivitySince { after, since, filter, wait_secs, content, notices } = old else { unreachable!() };
        assert!(!content && !notices);
        let started = std::time::Instant::now();
        let p = w.a.activity_since_with(after, since, filter, wait_secs, content, notices).await.unwrap();
        assert!(p.watching.is_empty() && p.events.is_empty(), "{p:?}");
        assert!(started.elapsed() >= Duration::from_millis(900), "{:?}", started.elapsed());
    }

    #[tokio::test]
    async fn a_claude_code_session_is_granted_by_the_repository_its_events_name() {
        // Claude Code sessions are known here only through their hooks: neither live nor remembered.
        let w = world();
        let key = "claude-code:c1";
        let events = {
            let mut g = w.a.inner.lock().unwrap();
            let input = ActivityInput::default();
            w.a.record_activity_quietly(
                &mut g,
                key,
                "claude-code",
                "prompt",
                input,
                "",
                Some("acme/api"),
                util::now_ms(),
            )
        };
        let s = events[0].ev.session.clone();
        let id = w.a.give_confirmed("bob", Right::WatchFull, Some(&s), None);
        hand_over(&w, &id);
        bob_watches(&w);
        assert_eq!(w.a.session_ref(key).unwrap().repo.as_deref(), Some("acme/api"));
        assert!(w.a.content_ticket(&events[0]).is_some());
    }

    #[test]
    fn old_clients_and_old_engines_are_unaffected() {
        // A client from before: no content asked for.
        let r: Request = serde_json::from_str(r#"{"op":"activity_since","after":{"events":3,"overlaps":1}}"#).unwrap();
        assert!(matches!(r, Request::ActivitySince { content: false, after, .. }
            if after == WatchCursor { events: 3, overlaps: 1, content: 0, notices: 0 }));
        // A daemon from before: its page reads, with nothing new in it.
        let p: ActivityPage =
            serde_json::from_str(r#"{"events":[],"overlaps":[],"cursor":{"events":1,"overlaps":2}}"#).unwrap();
        assert!(p.content.is_empty() && p.watching.is_empty());
        // A page and a hook reply with nothing new say nothing new.
        let json = serde_json::to_string(&ActivityPage::default()).unwrap();
        assert!(!json.contains("\"content\":[") && !json.contains("watching"), "{json}");
        let json = serde_json::to_string(&HookReply::default()).unwrap();
        assert!(!json.contains("content"), "{json}");
        let r: HookReply = serde_json::from_str(r#"{"address":"alex/x","text":null,"ids":[]}"#).unwrap();
        assert_eq!(r.content, None);
        // The frames: see net.rs, an_engine_from_before_watch_full_cant_read_its_frames_so_they_go_only_to_those_that_
        // announced_it.
    }
}
