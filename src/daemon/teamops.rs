//! Team membership and the network: create, join, invite, remove, leave; and what the network layer asks of us.

use super::confirm::{ConfirmText, ON_THE_PAGE};
use super::{Daemon, Inner, log};
use crate::{
    CLI,
    config::Config,
    invite,
    net::{self, JoinRequest, Net, Remote, Wire},
    proof,
    proto::*,
    render,
    team::{self, TeamState, Ticket},
    util,
};
use anyhow::{Result, anyhow, bail};
use iroh::{EndpointAddr, EndpointId};
use std::{collections::HashMap, collections::HashSet, sync::Arc, time::Duration};

fn is_private(ip: std::net::IpAddr) -> bool {
    match ip {
        std::net::IpAddr::V4(v4) => v4.is_private() || v4.is_link_local(),
        std::net::IpAddr::V6(v6) => (v6.segments()[0] & 0xfe00) == 0xfc00,
    }
}

/// How often a teammate's computer's last presence is written down while its link is up (a choice): the time shown
/// for a computer offline since before a restart is at most this much early.
const SEEN_EVERY_MS: i64 = 300_000;
/// How long leaving waits for a teammate to be online to hear it, when none is yet (a choice: a daemon that has just
/// started reaches teammates on its network within seconds, slower on a busy computer).
const LEAVE_WAIT: Duration = Duration::from_secs(10);

/// Who took this machine out of its team, and the session it was in then (JSON), until it is in a team again.
pub(super) const REMOVED_KEY: &str = "removed:last";

/// The addresses of this machine a team link carries. With a relay, the private ones help (same LAN, no internet) and
/// the public one is found through the relay. Without one, they are how a joiner finds the team at all: every one
/// (a VPN's, a public one), private first.
pub(super) fn hint_ips(here: Option<&EndpointAddr>, relay: bool) -> Vec<std::net::SocketAddr> {
    let Some(a) = here else { return Vec::new() };
    let mut ips: Vec<std::net::SocketAddr> = a.ip_addrs().filter(|s| !relay || is_private(s.ip())).copied().collect();
    ips.sort_by_key(|s| !is_private(s.ip()));
    ips.truncate(team::MAX_HINT_IPS);
    ips
}

/// How many of a team link's computers are asked about it at once.
const PEEK_PEERS: usize = 6;

impl Daemon {
    pub fn team_state(&self) -> Option<TeamState> {
        self.inner.lock().unwrap().team.clone()
    }

    pub fn team_id(&self) -> Option<String> {
        self.inner.lock().unwrap().team.as_ref().map(|t| t.id.clone())
    }

    pub fn is_member(&self, id: &EndpointId) -> bool {
        self.inner.lock().unwrap().team.as_ref().is_some_and(|t| t.is_active(id))
    }

    /// Teammates' machines to stay connected to.
    pub fn peer_ids(&self) -> Vec<EndpointId> {
        let me = self.key.public();
        let g = self.inner.lock().unwrap();
        g.team.as_ref().map(|t| t.active().map(|m| m.endpoint).filter(|e| *e != me).collect()).unwrap_or_default()
    }

    /// The machines whose ids the debug log shows (in part): this one and its team's. Any other id is left out.
    pub(super) fn known_to_debug_log(&self, team: Option<&TeamState>) {
        if !self.cfg().debug_log {
            return;
        }
        let mut ids = vec![self.key.public()];
        ids.extend(team.into_iter().flat_map(|t| t.members.values().map(|m| m.body.endpoint)));
        crate::debuglog::know(&ids);
    }

    pub(super) fn save_team(&self, g: &Inner) -> Result<()> {
        self.known_to_debug_log(g.team.as_ref());
        // A team is never kept without the key it names this machine by.
        if g.team.is_some() {
            self.keep_key()?;
        }
        match &g.team {
            Some(t) => g.store.set("team", &serde_json::to_string(t)?),
            None => g.store.delete_prefix("team"),
        }?;
        self.relay_team_changed(g.team.as_ref());
        self.tasks_team(g.team.as_ref());
        Ok(())
    }

    /// The network again, on the way to the relays that gets through now (see `net::route_loop`), if `net` is still
    /// the one running: not if it was replaced or stopped meanwhile (a join under way).
    pub(crate) async fn restart_net(self: &Arc<Self>, net: &Arc<Net>) {
        let _one = self.net_lock.lock().await;
        if !self.net().is_some_and(|n| Arc::ptr_eq(&n, net)) {
            return;
        }
        if let Err(e) = self.start_net_now().await {
            log(&format!("network not started: {e:#}"));
        }
    }

    pub(super) async fn start_net(self: &Arc<Self>) -> Result<()> {
        let _one = self.net_lock.lock().await;
        self.start_net_now().await
    }

    /// Stops the network, if one runs (with `net_lock` held).
    pub(super) async fn stop_net_now(&self) {
        let old = self.net.write().unwrap().take();
        if let Some(net) = old {
            net.shutdown().await;
        }
    }

    /// Starts the team's network in place of the one running, if any (with `net_lock` held). Invite codes made here
    /// that are still good are listened for on it.
    async fn start_net_now(self: &Arc<Self>) -> Result<()> {
        let team = self.team_state().ok_or_else(|| anyhow!("not in a team"))?;
        self.stop_net_now().await;
        let relay = team.meta.body.relay.as_deref();
        let endpoint = net::bind(self.key.clone(), relay, self.cfg().lan(), self.cfg().port()).await?;
        // Last known presence of each machine, so `who --all` shows offline teammates after a restart.
        let mut remote = HashMap::new();
        {
            let g = self.inner.lock().unwrap();
            for m in team.active() {
                if let Some(rem) = g
                    .store
                    .get(&format!("presence:{}", m.endpoint))?
                    .and_then(|s| serde_json::from_str::<Remote>(&s).ok())
                {
                    remote.insert(m.endpoint, rem);
                }
            }
        }
        let net = Net::start(self, endpoint, relay, remote);
        log(&format!("team {} · machine {}", team.shown_name(), net.id().fmt_short()));
        *self.net.write().unwrap() = Some(net.clone());
        // The person's own mailbox (`<person>/terminal`): everyone in the team can write to the person from the start,
        // before anything here has used it.
        if self.inner.lock().unwrap().store.session_by_name("terminal").ok().flatten().is_none() {
            let this = self.clone();
            tokio::spawn(async move {
                this.terminal().await;
            });
        }
        self.activity_rescope();
        self.grants_rescope();
        net.activity_resync();
        // Invite codes made here whose time is not over: listen for them again (a used one answers that it was used).
        let codes: Vec<(String, i64)> = {
            let g = self.inner.lock().unwrap();
            g.store
                .prefixed("code:")?
                .into_iter()
                .filter_map(|(k, v)| Some((k.strip_prefix("code:")?.to_string(), v.parse().ok()?)))
                .collect()
        };
        for (code, expires) in codes {
            if team.invite_in_time(&invite::secret(&code)) {
                net.listen_invite(invite::key(&code), expires, relay, self.cfg().lan()).await?;
            } else {
                self.inner.lock().unwrap().store.delete_prefix(&format!("code:{code}"))?;
            }
        }
        Ok(())
    }

    pub fn save_presence(&self, id: &EndpointId, rem: &Remote) {
        if let Ok(s) = serde_json::to_string(rem) {
            let _ = self.inner.lock().unwrap().store.set(&format!("presence:{id}"), &s);
        }
    }

    pub fn outbox_for(&self, id: &EndpointId) -> Vec<Message> {
        // What waits for a person goes to whichever of their computers is back first: written to them while all were
        // away, it waited for the one seen last, and is this one's now (which passes it to their others).
        if let Some(t) = self.team_state()
            && let Some(m) = t.member(id).filter(|_| t.is_active(id))
        {
            let mailbox = format!("{}/terminal", m.person);
            let others: Vec<(EndpointId, String)> = t
                .active()
                .filter(|o| o.person == m.person && o.endpoint != *id)
                .map(|o| (o.endpoint, o.machine.clone()))
                .collect();
            let g = self.inner.lock().unwrap();
            for (other, machine) in others {
                let waiting = g.store.outbox_for(&other.to_string(), util::now_ms()).map(|r| r.0).unwrap_or_default();
                for msg in waiting.iter().filter(|w| render::without_machine(&w.to) == mailbox) {
                    let _ = g.store.outbox_retarget(&msg.id, &id.to_string());
                    let _ = g.store.readdress_receipt(
                        &msg.id,
                        &format!("{mailbox}@{machine}"),
                        &format!("{mailbox}@{}", m.machine),
                    );
                }
            }
        }
        let (messages, expired) =
            self.inner.lock().unwrap().store.outbox_for(&id.to_string(), util::now_ms()).unwrap_or_default();
        if expired > 0 {
            self.usage.count("expired", Default::default(), expired as u64);
        }
        messages
    }

    pub fn outbox_done(&self, id: &str, taken: bool) {
        if self.inner.lock().unwrap().store.outbox_done(id, taken).unwrap_or(false) {
            self.usage.stage(id, if taken { "accepted" } else { "rejected" });
        }
    }

    /// Takes in a teammate's copy of the team state, passing it on if it taught us something.
    pub fn merge_state(self: &Arc<Self>, other: &TeamState) {
        let me = self.key.public();
        let (state, removed, gone, relay_changed, by, when, team_name) = {
            let mut g = self.inner.lock().unwrap();
            let Some(team) = g.team.as_mut() else { return };
            let relay = team.meta.body.relay.clone();
            let before: HashSet<EndpointId> = team.active().map(|m| m.endpoint).collect();
            match team.merge(other) {
                Ok(true) => {}
                Ok(false) => return,
                Err(e) => return log(&format!("ignoring team state: {e:#}")),
            }
            let after: HashSet<EndpointId> = team.active().map(|m| m.endpoint).collect();
            let state = team.clone();
            let relay_changed = state.meta.body.relay != relay;
            let gone = !after.contains(&me);
            // Leaving by itself just now (`leave_now` signed it, and gives the team a moment to hear): news that comes
            // meanwhile is not somebody taking this computer out, and must not restart Huddle in the middle of it.
            if gone && team.members.get(&me.to_string()).is_some_and(|m| m.by == me) {
                return;
            }
            // Who took this machine out (the one who signed its entry), for the page to say.
            let by = gone
                .then(|| team.members.get(&me.to_string()).map(|m| m.by))
                .flatten()
                .and_then(|by| team.member(&by).map(|m| m.person.clone()));
            // and when, as the one who did it signed it
            let when = gone.then(|| team.members.get(&me.to_string()).map(|m| m.body.ts)).flatten();
            let team_name = team.shown_name();
            // Removed: what came with the news (a team link that replaced the one this machine knew, from a teammate
            // on an older build) is never written here, not even to the database's log.
            if !gone {
                let _ = self.save_team(&g);
            }
            (state, before.difference(&after).copied().collect::<Vec<_>>(), gone, relay_changed, by, when, team_name)
        };
        if let Some(net) = self.net() {
            net.broadcast(&Wire::State { state: Box::new(state) });
            for id in &removed {
                net.disconnect(id);
            }
            net.dial_now();
        }
        if gone {
            log("this machine was removed from the team");
            let was_in = self.guest_was_in();
            let mut g = self.inner.lock().unwrap();
            g.team = None;
            let _ = self.save_team(&g);
            let _ = g.store.delete_prefix("presence:");
            self.activity_forget_team(&g);
            self.grants_forget_team(&g);
            let _ = g.store.scrub();
            // What the page says once Huddle is back without a team: who took this computer out, of which team, and
            // the session it was in then (kept until it joins or starts a team).
            let said = serde_json::json!({
                "team": team_name,
                "by": by,
                "at": util::now_ms(),
                "when": when,
                "session": was_in.map(|(host, label)| serde_json::json!({ "host": host, "label": label })),
            });
            let _ = g.store.set(REMOVED_KEY, &said.to_string());
            drop(g);
            self.restart_soon_from_team();
        } else {
            // What this machine may see, and what teammates' machines may ask it for, may have changed.
            self.activity_rescope();
            self.grants_rescope();
            if let Some(net) = self.net() {
                net.activity_resync();
            }
            if relay_changed {
                log("the team's relay changed; restarting to use it");
                self.restart_soon_from_team();
            }
        }
    }

    /// Someone presented an invite (on the join protocol).
    pub fn redeem(self: &Arc<Self>, joiner: EndpointId, req: &JoinRequest) -> Result<TeamState> {
        // Signed in to Reason: the name is the one Reason gave. (Expiry doesn't decide who joins: peers don't check it.)
        let proof = req.proof.as_deref().map(|p| proof::verify_ignoring_expiry(p, &joiner)).transpose()?;
        let person = proof.as_ref().map_or_else(|| util::slug(&req.person), |p| p.name.clone());
        let machine = util::slug(&req.machine);
        if person.is_empty() || machine.is_empty() {
            bail!("a name needs letters or digits");
        }
        let state = {
            let mut g = self.inner.lock().unwrap();
            let team = g.team.as_mut().ok_or_else(|| anyhow!("this machine is not in a team any more"))?;
            if !req.team.is_empty() && req.team != team.id {
                bail!("this invite is for a different team");
            }
            team.redeem(&self.key, &req.secret, &person, joiner, proof.as_ref(), req.owner_only)?;
            if let Some(p) = &req.proof {
                team.attest(&joiner, p);
            }
            team.put_member(&self.key, joiner, &person, &machine, true);
            let state = team.clone();
            self.save_team(&g)?;
            state
        };
        if let Some(net) = self.net() {
            net.broadcast(&Wire::State { state: Box::new(state.clone()) });
            net.dial_now();
        }
        Ok(state)
    }

    /// What an invite is, asked by someone who holds it, without using it (`net::peek`): the team's name, and whose own
    /// computers it is for, with that person's place in the order people joined: the page draws the new computer in
    /// their colour before it is in. The order is the page's (`/api/people`): first let in, then by name.
    pub fn peek_invite(&self, req: &JoinRequest) -> Result<net::Peeked> {
        let team = self.team_state().ok_or_else(|| anyhow!("this machine is not in a team any more"))?;
        if !req.team.is_empty() && req.team != team.id {
            bail!("this invite is for a different team");
        }
        let person = team.peek(&req.secret)?;
        let rank = person.as_ref().and_then(|p| {
            let mut first: HashMap<&str, i64> = HashMap::new();
            for s in team.members.values() {
                let f = first.entry(s.body.person.as_str()).or_insert(i64::MAX);
                if let Some(a) = team.admissions.get(&s.body.endpoint.to_string()) {
                    *f = (*f).min(a.body.ts);
                }
            }
            // Never let in (an older record): first, as the page sorts a person with no time.
            let mut order: Vec<(i64, &str)> =
                first.into_iter().map(|(n, at)| (if at == i64::MAX { 0 } else { at }, n)).collect();
            order.sort();
            order.iter().position(|(_, n)| n == p)
        });
        let people = team.members.values().map(|s| s.body.person.as_str()).collect::<HashSet<_>>().len();
        Ok(net::Peeked { team: team.shown_name(), person, rank, people: Some(people) })
    }

    /// Reads four words at the computer that made them, before joining: which team, and whether they were made for
    /// another computer of one person's (`huddle invite --me`), so the page asks for no name it would refuse. Nothing is
    /// used. From a key of its own, so it never stands in for this computer on the network.
    ///
    /// A team link is read here (`invite::link_holds`), and asked about only for how many people joined before: what it
    /// does not carry, and what gives a newcomer their colour before they are in.
    pub(super) async fn peek_words(&self, text: &str) -> Result<net::Peeked> {
        let ask = |team: String, secret: String| JoinRequest {
            team,
            secret,
            person: String::new(),
            machine: String::new(),
            proof: None,
            owner_only: false,
            peek: true,
        };
        // Words are found by the key they make (`invite::key`); a link names its team's computers.
        let (req, relay, peers, wait) = match invite::read(text)? {
            invite::Invitation::Words(code) => {
                let peer = EndpointAddr::new(invite::key(&code).public());
                (ask(String::new(), invite::secret(&code)), None, vec![peer], Duration::from_secs(15))
            }
            invite::Invitation::Link(t) => {
                let peers = t.addrs().into_iter().take(PEEK_PEERS).collect();
                (ask(t.team, t.secret), t.relay, peers, Duration::from_secs(8))
            }
            invite::Invitation::Line(_) => bail!("{}", invite::NOT_AN_INVITE),
        };
        let key = iroh::SecretKey::generate();
        if let Some(url) = relay.as_deref() {
            let _ = crate::relay::show_pass(url, &team::hash(&req.secret), &key).await;
        }
        // One endpoint for the whole search: it asks the local network anew every second, and keeps what it has heard.
        // A computer with an older Huddle answers only now and then where many computers are (`net::Lan`).
        let (endpoint, _) = net::bind_settled(key, relay.as_deref(), self.cfg().lan()).await?;
        let mut asked = tokio::task::JoinSet::new();
        for peer in peers {
            let (endpoint, req) = (endpoint.clone(), req.clone());
            asked.spawn(async move { net::peek(&endpoint, &peer, &req, wait).await });
        }
        // The first computer that answers says it; the last refusal stands when none does.
        let mut r = Err(anyhow!("the invite lists no machines"));
        while let Some(one) = asked.join_next().await {
            r = one?;
            if r.is_ok() {
                break;
            }
        }
        asked.abort_all();
        endpoint.close().await;
        r
    }

    /// Starts a team, on the relay it chose (its own, or none yet) from the first moment.
    pub(super) async fn create_team(
        self: &Arc<Self>,
        name: &str,
        person: &str,
        relays: RelaySet,
        proof: Option<String>,
    ) -> Result<TeamInfo> {
        self.found_team(name, person, relays, None, proof).await
    }

    /// `create_team`; with `here`, the relay runs on this computer, at that address, in place of `relays`.
    pub(super) async fn found_team(
        self: &Arc<Self>,
        name: &str,
        person: &str,
        relays: RelaySet,
        here: Option<&str>,
        proof: Option<String>,
    ) -> Result<TeamInfo> {
        if let Some(t) = self.team_state() {
            bail!("already in team '{}'; run `{CLI} leave` first", t.shown_name());
        }
        let checked = proof.as_deref().map(|p| proof::verify(p, &self.key.public())).transpose()?;
        let name = name.trim();
        let person = checked.map_or_else(|| util::slug(person), |p| p.name);
        if name.is_empty() || person.is_empty() {
            bail!("the team and your name need letters or digits");
        }
        let mut state = TeamState::found(name, &person, &self.machine, &self.key);
        if let Some(p) = &proof {
            state.attest(&self.key.public(), p);
        }
        let relay = match here {
            Some(address) => Some(self.relay_here_first(&state, address).await?),
            None => {
                let url = relays.choice.url().map(String::from);
                if let Some(u) = &url {
                    relay_checked(self.key.clone(), u, relays.unchecked, &state).await?;
                }
                url
            }
        };
        if relay.is_some() {
            state.set_relay(&self.key, relay.clone());
        }
        {
            let mut g = self.inner.lock().unwrap();
            g.team = Some(state);
            self.save_team(&g)?;
        }
        self.become_person(&person)?;
        let restarts = self.go_in().await;
        Ok(TeamInfo {
            id: self.team_id().unwrap_or_default(),
            name: name.into(),
            team_name: name.into(),
            relay,
            relay_connected: None,
            person,
            machine: self.machine.clone(),
            machines: Vec::new(),
            features: vec![crate::files::FEATURE.into(), "usage-v1".into()],
            messages: Vec::new(),
            udp: None,
            restarts,
        })
    }

    /// Joins with an invite code (`plum-tiger-lake-orbit`) or a team link (`hd1-…`, or an older `tincan1…`).
    pub(super) async fn join_team(
        self: &Arc<Self>,
        invite_text: &str,
        person: &str,
        machine: Option<&str>,
        proof: Option<String>,
    ) -> Result<TeamInfo> {
        // A proof that doesn't verify here won't anywhere: say so before leaving anything.
        let checked = proof.as_deref().map(|p| proof::verify(p, &self.key.public())).transpose()?;
        sign_in_needs_a_link(invite_text, proof.as_deref())?;
        let person = checked.map_or_else(|| person.to_string(), |p| p.name);
        let mut solo = false;
        if let Some(t) = self.team_state() {
            let me = self.key.public();
            let mut others: Vec<String> = t.active().filter(|m| m.endpoint != me).map(|m| m.person.clone()).collect();
            others.dedup();
            if !others.is_empty() {
                bail!(
                    "already in team '{}' (with {}). To switch, run `{CLI} leave`, then join again",
                    t.shown_name(),
                    others.join(", ")
                );
            }
            // A team of one that nobody joined: switching loses nothing. It stays until the join succeeds.
            solo = true;
            let _one = self.net_lock.lock().await;
            self.stop_net_now().await;
        }
        let res = self.join_with(invite_text, &person, machine, proof).await;
        if let Err(e) = &res {
            log(&format!("couldn't join: {e:#}"));
            if solo {
                let _ = self.start_net().await;
            }
        }
        res
    }

    async fn join_with(
        self: &Arc<Self>,
        invite_text: &str,
        person: &str,
        machine: Option<&str>,
        proof: Option<String>,
    ) -> Result<TeamInfo> {
        let person = util::slug(person);
        if person.is_empty() {
            bail!("your name needs letters or digits");
        }
        // The name this computer goes by in the team: its own, unless the person gave it another as it joins.
        let machine = machine.map(util::slug).filter(|m| !m.is_empty()).unwrap_or_else(|| self.machine.clone());
        // A code points at the key the inviting machine listens on for it; a ticket lists machines.
        let (team, secret, relay, peers) = match invite::read(invite_text)? {
            invite::Invitation::Words(code) => {
                (String::new(), invite::secret(&code), None, vec![EndpointAddr::new(invite::key(&code).public())])
            }
            invite::Invitation::Line(_) => {
                bail!("that is an invitation into a session, not a team link: open it with Join on the Huddle page")
            }
            invite::Invitation::Link(t) => {
                // A link gives addresses for the machine that made it only. Where this computer has reached the others
                // before (it was in the team: it left, and joins again), it dials them there too: with no relay and
                // nobody on this network, that is the only way to them.
                let book = crate::addrbook::Book::open();
                let addrs = t
                    .addrs()
                    .into_iter()
                    .map(|a| book.get(&a.id).into_iter().fold(a, |a, ip| a.with_ip_addr(ip)))
                    .collect();
                (t.team, t.secret, t.relay, addrs)
            }
        };
        // Huddle's own relay lets in only the team's computers: a joiner shows it the invite's pass first, so that a
        // link is enough to join through it.
        if let Some(url) = relay.as_deref()
            && !crate::relay::show_pass(url, &team::hash(&secret), &self.key).await
        {
            log(&format!("relay {url} did not take this computer's pass (not Huddle's relay, or not answering)"));
        }
        let (endpoint, relays) = net::bind_settled(self.key.clone(), relay.as_deref(), self.cfg().lan()).await?;
        let req = JoinRequest {
            team: team.clone(),
            secret,
            person: person.clone(),
            machine: machine.clone(),
            proof: proof.clone(),
            owner_only: proof.is_some(),
            peek: false,
        };
        // Another computer of an account that holds a name is best let in by one of that person's own machines, which
        // every build takes: ask for that first, and once more shortly if a machine on the link couldn't be reached (it
        // may be theirs, not found yet). Else any machine of this build lets it in on its proof, which builds before
        // proofs don't take.
        let same_account = |r: &Result<_>| matches!(r, Err(e) if e.to_string().contains(team::SAME_ACCOUNT));
        let mut tried = net::join(&endpoint, &relays, &peers, &req).await;
        if same_account(&tried.result) && tried.unreachable {
            tokio::time::sleep(Duration::from_secs(5)).await;
            let again = net::join(&endpoint, &relays, &peers, &req).await;
            if again.result.is_ok() {
                tried = again;
            }
        }
        let res = match tried.result {
            Err(e) if e.to_string().contains(team::SAME_ACCOUNT) => {
                let any = JoinRequest { owner_only: false, ..req };
                net::join(&endpoint, &relays, &peers, &any)
                    .await
                    .result
                    .map_err(|again| if taken(&again) { e } else { again })
            }
            r => r,
        };
        endpoint.close().await;
        let (state, by) = res?;
        let mut state = TeamState::verified(&state)?;
        let who =
            state.member(&by).map_or_else(|| by.fmt_short().to_string(), |m| format!("{} on {}", m.person, m.machine));
        log(&format!("joined team {} as {person}: let in by {who}", state.shown_name()));
        let me = self.key.public();
        // A ticket names the team; a code can't (whoever answers on the code's key knows the code, so could make up a
        // team), which is why a sign-in joins only with a link.
        if (!team.is_empty() && state.id != team) || !state.is_active(&me) {
            bail!("the team did not add this machine");
        }
        // An inviting machine from before sign-in proofs passes ours over: it goes out with this machine's state.
        if let Some(p) = &proof {
            state.attest(&me, p);
        }
        let mut info = TeamInfo {
            id: state.id.clone(),
            name: state.whole_name(),
            team_name: state.whole_name(),
            relay: state.meta.body.relay.clone(),
            relay_connected: None,
            person: person.clone(),
            machine: machine.clone(),
            machines: Vec::new(),
            features: vec![crate::files::FEATURE.into(), "usage-v1".into()],
            messages: Vec::new(),
            udp: None,
            restarts: false,
        };
        {
            let mut g = self.inner.lock().unwrap();
            g.team = Some(state);
            self.save_team(&g)?;
        }
        self.become_person(&person)?;
        if machine != self.machine {
            let mut cfg =
                Config::load_strict().map_err(|e| anyhow!("fix {} first: {e}", crate::paths::config().display()))?;
            cfg.machine = Some(machine);
            cfg.save()?;
        }
        info.restarts = self.go_in().await;
        Ok(info)
    }

    /// Attaches (or refreshes) this machine's Reason sign-in proof, for its teammates to check.
    pub(super) fn attach_proof(self: &Arc<Self>, jws: &str) -> Result<String> {
        let me = self.key.public();
        let p = proof::verify(jws, &me)?;
        let state = {
            let mut g = self.inner.lock().unwrap();
            let team = g.team.as_mut().ok_or_else(|| anyhow!("not in a team yet: run `{CLI}`"))?;
            let person = team.member(&me).map(|m| m.person.clone()).unwrap_or_default();
            if p.name != person {
                bail!("this proof is for {}, but this machine is {person} in the team", p.name);
            }
            team.attest(&me, jws);
            let state = team.clone();
            self.save_team(&g)?;
            state
        };
        if let Some(net) = self.net() {
            net.broadcast(&Wire::State { state: Box::new(state) });
        }
        let days = (p.exp - util::now_ms() / 1000) / 86_400;
        Ok(format!("{} on {} is verified, for {days} more days.", p.name, self.machine))
    }

    /// This daemon goes into the team just kept in the store and in `inner`, as the name the team has for it: at once,
    /// or by starting again. True when it starts again. It goes in at once only where it was in no team since it
    /// started: whatever it holds in memory for a team (rights in use, joined and live sessions, requests that wait)
    /// belongs to the team it is in, and starting again is what lets go of all of it for certain. So leaving a team
    /// always restarts, and so does a switch from one to another.
    pub(super) async fn go_in(self: &Arc<Self>) -> bool {
        let first = !self.was_in_team.swap(true, std::sync::atomic::Ordering::SeqCst);
        let me = self.team_state().and_then(|t| t.member(&self.key.public()).cloned());
        let Some(me) = me.filter(|_| first && self.restart_ends().is_empty()) else {
            self.restart_soon();
            return true;
        };
        self.person.set(&me.person);
        self.machine.set(&me.machine);
        self.in_a_team();
        if let Err(e) = self.start_net().await {
            log(&format!("network not started: {e:#}; starting again for it"));
            self.restart_soon();
            return true;
        }
        log(&format!("in the team as {}@{}, without starting again", self.person, self.machine));
        // Open pages hear it at once (`web_stream`).
        self.live_changed.notify_waiters();
        false
    }

    pub(super) fn become_person(&self, person: &str) -> Result<()> {
        let mut cfg =
            Config::load_strict().map_err(|e| anyhow!("fix {} first: {e}", crate::paths::config().display()))?;
        cfg.person = Some(person.to_string());
        cfg.save()
    }

    /// Makes an invite: a code (this machine listens for it until it is used or expires) and the equivalent
    /// long ticket (which any teammate's machine can redeem).
    pub(super) async fn invite(&self, me: bool, hours: u64) -> Result<InviteInfo> {
        self.invite_with(me, hours, false).await
    }

    /// `invite`; `confirmed`: words for another computer of this person's that the person confirmed with their passkey
    /// on the Huddle page (`passkeys`).
    pub(super) async fn invite_with(&self, me: bool, hours: u64, confirmed: bool) -> Result<InviteInfo> {
        // Words for another computer of this person's, made on a computer without a screen once the team checks
        // passkeys, would let an agent here bring in a computer of its own as the person (DESIGN.md 4.7), unless the
        // person confirmed them with their passkey. Even then the computer they let in counts as one with a screen
        // only once a teammate confirms it, and is in no project by itself.
        if me
            && !confirmed
            && let Some(t) = self.team_state()
            && crate::passkey::team::checking(&t)
            && !crate::passkey::team::screen_trusted(&t, &self.key.public())
        {
            bail!(
                "No words were made: this computer has no screen, and an agent here could use them to bring in a \
                 computer of its own as you. Make them on your Huddle page here (`{CLI} page`), where you confirm them \
                 with your passkey, or on a computer of yours that has a screen."
            );
        }
        // Made on the network that runs once a swap under way is done, and listened for there.
        let _one = self.net_lock.lock().await;
        let net =
            self.net().ok_or_else(|| anyhow!("not connected to a team yet (run `{CLI} init` or `{CLI} join`)"))?;
        net.online(Duration::from_secs(5)).await;
        let hours = hours.clamp(1, 24 * 30);
        let code = invite::generate();
        let secret = invite::secret(&code);
        let expires = util::now_ms() + hours as i64 * 3_600_000;
        // A code's machine is found only on the local network (mDNS): nothing is looked up on a public server. Without
        // local discovery, the long form.
        let words = self.cfg().lan();
        let (state, ticket) = {
            let mut g = self.inner.lock().unwrap();
            let team = g.team.as_mut().ok_or_else(|| anyhow!("not in a team"))?;
            team.prune_invites();
            team.invite(&self.key, &secret, hours, me.then(|| self.person.clone()));
            let ticket = self.ticket(team, secret);
            let state = team.clone();
            self.save_team(&g)?;
            if words {
                g.store.set(&format!("code:{code}"), &expires.to_string())?;
            }
            (state, ticket)
        };
        let relay = state.meta.body.relay.clone();
        net.broadcast(&Wire::State { state: Box::new(state) });
        if !words {
            let ticket = ticket.encode();
            return Ok(InviteInfo { code: ticket.clone(), ticket, hours });
        }
        net.listen_invite(invite::key(&code), expires, relay.as_deref(), self.cfg().lan()).await?;
        Ok(InviteInfo { code, ticket: ticket.encode(), hours })
    }

    /// What the page calls an invitation: the same for as long as it is open, and nothing its words could be tried
    /// against (they are four words; the hash that stands in the team's state is not shown).
    pub(super) fn invite_id(&self, hash: &str) -> String {
        let key = blake3::derive_key("huddle 2026 the page's name for an invitation", &self.key.to_bytes());
        blake3::keyed_hash(&key, hash.as_bytes()).to_hex()[..16].to_string()
    }

    /// Takes back an invitation nobody has used, by `invite_id`: at once, here and on every teammate's computer. One for
    /// another computer of a person's is theirs alone to take back.
    pub(super) fn take_back_invite(&self, id: &str) -> Result<String> {
        let state = {
            let mut g = self.inner.lock().unwrap();
            let team = g.team.as_mut().ok_or_else(|| anyhow!("not in a team"))?;
            let hash = team
                .open_invites()
                .into_iter()
                .filter(|i| i.body.person.as_ref().is_none_or(|p| *p == self.person))
                .map(|i| i.body.hash.clone())
                .find(|h| self.invite_id(h) == id);
            if !hash.is_some_and(|h| team.take_back_invite(&self.key, &h)) {
                bail!("This invitation is not open any more: someone came in with it, or its time is over.");
            }
            let state = team.clone();
            self.save_team(&g)?;
            state
        };
        if let Some(net) = self.net() {
            net.broadcast(&Wire::State { state: Box::new(state) });
        }
        Ok("Taken back. Nobody can join with it now.".into())
    }

    /// A ticket for `secret`: this machine first, then a few teammates, so whoever is online can let them in.
    pub(super) fn ticket(&self, team: &TeamState, secret: String) -> Ticket {
        let me = self.key.public();
        let online = |id: &EndpointId| self.net().is_some_and(|n| n.is_online(id));
        let mut others: Vec<EndpointId> = team.active().map(|m| m.endpoint).filter(|e| *e != me).collect();
        others.sort_by_key(|id| !online(id));
        let peers = std::iter::once(me).chain(others.into_iter().take(2)).collect();
        let here = self.net().map(|n| n.addr());
        Ticket {
            team: team.id.clone(),
            name: team.name().into(),
            secret,
            relay: team.meta.body.relay.clone(),
            hint_relay: here.as_ref().and_then(|a| a.relay_urls().next().map(|u| u.to_string())),
            hint_ips: hint_ips(here.as_ref(), team.meta.body.relay.is_some()),
            peers,
        }
    }

    /// The team link (`new`: replace it first, so the old one stops working).
    pub(super) async fn link(self: &Arc<Self>, new: bool) -> Result<LinkInfo> {
        if let Some(net) = self.net() {
            net.online(Duration::from_secs(5)).await;
        }
        let state = {
            let mut g = self.inner.lock().unwrap();
            let team = g.team.as_mut().ok_or_else(|| anyhow!("not in a team yet: run `{CLI}`"))?;
            if new || team.link_secret().is_none() {
                team.new_link(&self.key);
            }
            let state = team.clone();
            self.save_team(&g)?;
            state
        };
        if new && let Some(net) = self.net() {
            net.broadcast(&Wire::State { state: Box::new(state.clone()) });
        }
        let secret = state.link_secret().expect("just made").to_string();
        let ticket = self.ticket(&state, secret).encode();
        Ok(LinkInfo { team: state.whole_name(), url: ticket.clone(), ticket })
    }

    /// Why there is no team to show: none joined, or, with no identity kept here, perhaps a rebuilt workspace whose
    /// state was not kept.
    fn not_in_a_team(&self) -> anyhow::Error {
        // Taken out of a team: said first, with who and when, as the page says it.
        let removed = self.inner.lock().unwrap().store.get(REMOVED_KEY).ok().flatten();
        if let Some(r) = removed.and_then(|v| serde_json::from_str::<serde_json::Value>(&v).ok()) {
            let team = r["team"].as_str().unwrap_or("the team");
            let now = util::now_ms();
            let at = r["when"].as_i64().or_else(|| r["at"].as_i64()).map(|t| crate::render::hhmm_past(t, now));
            let at = at.map(|t| if t.starts_with(char::is_numeric) { format!("at {t}") } else { t });
            let who = match (r["by"].as_str(), at) {
                (Some(by), Some(at)) => format!(": {by} took it out {at}"),
                (None, Some(at)) => format!(": it was taken out {at}"),
                _ => String::new(),
            };
            return anyhow!(
                "this computer is no longer in {team}{who}. `{CLI} join <invite>` joins with a new invite, `{CLI} init \
                 <team>` starts a team"
            );
        }
        if self.key_kept.load(std::sync::atomic::Ordering::SeqCst) {
            anyhow!("not in a team yet: `{CLI} init <team>` or `{CLI} join <invite>`")
        } else {
            anyhow!("not in a team yet. {}", crate::workspace::no_identity())
        }
    }

    pub(super) fn team_info(&self) -> Result<TeamInfo> {
        let team = self.team_state().ok_or_else(|| self.not_in_a_team())?;
        {
            let g = self.inner.lock().unwrap();
            let mut dims =
                crate::usage::Dimensions { bucket: crate::usage::number(g.live.len()).into(), ..Default::default() };
            self.usage.count("active_sessions", dims.clone(), 1);
            let families: std::collections::HashSet<_> =
                g.live.values().map(|l| crate::usage::family(&l.reg.agent)).collect();
            dims.bucket = crate::usage::number(families.len()).into();
            self.usage.count("agent_families", dims, 1);
        }
        let peers = crate::usage::Dimensions {
            bucket: crate::usage::number(
                self.net().map(|n| n.remotes().values().filter(|r| r.online).count()).unwrap_or(0),
            )
            .into(),
            ..Default::default()
        };
        self.usage.count("reachable_peers", peers, 1);
        Ok(TeamInfo {
            restarts: false,
            id: team.id.clone(),
            name: team.whole_name(),
            team_name: team.whole_name(),
            relay: team.meta.body.relay.clone(),
            relay_connected: self.net().map(|n| n.relay_connected()),
            person: self.person.clone(),
            machine: self.machine.clone(),
            machines: self.machines(),
            features: vec![crate::files::FEATURE.into(), "usage-v1".into()],
            messages: self.inner.lock().unwrap().store.counts(util::now_ms()).unwrap_or_default(),
            udp: self.net().map(|n| n.udp()),
        })
    }

    /// Keeps when `peer` was last heard from, so a computer offline since before this daemon started still has a time:
    /// at once when its link closes (`now`), else at most every `SEEN_EVERY_MS`.
    pub(crate) fn seen_note(&self, peer: &EndpointId, at: i64, now: bool) {
        let key = format!("seen:{peer}");
        let g = self.inner.lock().unwrap();
        let kept = g.store.get(&key).ok().flatten().and_then(|v| v.parse::<i64>().ok()).unwrap_or(0);
        if at > kept && (now || at - kept >= SEEN_EVERY_MS) {
            let _ = g.store.set(&key, &at.to_string());
        }
    }

    /// When `peer` was last heard from, as kept by `seen_note`.
    pub(super) fn seen_kept(&self, peer: &EndpointId) -> Option<i64> {
        let g = self.inner.lock().unwrap();
        g.store.get(&format!("seen:{peer}")).ok().flatten().and_then(|v| v.parse::<i64>().ok()).filter(|t| *t > 0)
    }

    /// Every team machine with how it is reached; just this one when not in a team.
    pub(super) fn machines(&self) -> Vec<MachineInfo> {
        let me = self.key.public();
        let here = MachineInfo {
            person: self.person.clone(),
            machine: self.machine.clone(),
            endpoint: me.to_string(),
            is_me: true,
            online: true,
            link: None,
            rtt_ms: None,
            last_seen: None,
            verified: false,
            has_proof: false,
            keys: KeyCheck::You,
            older_network: false,
        };
        let (Some(team), net) = (self.team_state(), self.net()) else { return vec![here] };
        let verified = team.verified_people();
        let checks = self.key_checks(&team);
        let remotes = net.as_ref().map(|n| n.remotes()).unwrap_or_default();
        let mut out =
            vec![MachineInfo { verified: verified.contains_key(&here.person), has_proof: team.has_proof(&me), ..here }];
        for m in team.active().filter(|m| m.endpoint != me) {
            let link = net.as_ref().and_then(|n| n.link_info(&m.endpoint));
            out.push(MachineInfo {
                person: m.person.clone(),
                machine: m.machine.clone(),
                endpoint: m.endpoint.to_string(),
                is_me: false,
                online: net.as_ref().is_some_and(|n| n.is_online(&m.endpoint)),
                link: link.as_ref().map(|l| if l.relay { "relay" } else { "direct" }.to_string()),
                rtt_ms: link.map(|l| l.rtt_ms),
                last_seen: remotes
                    .get(&m.endpoint)
                    .map(|r| r.last_seen)
                    .filter(|t| *t > 0)
                    .or_else(|| self.seen_kept(&m.endpoint)),
                verified: verified.contains_key(&m.person),
                has_proof: team.has_proof(&m.endpoint),
                keys: crate::verify::machine_status(&m.person, &m.endpoint, &self.person, &checks),
                // Known only once it said what its engine takes, on a link now up.
                older_network: net.as_ref().is_some_and(|n| n.is_online(&m.endpoint))
                    && remotes.get(&m.endpoint).is_some_and(|r| !r.presence.has(net::PRIVATE_FEATURE)),
            });
        }
        out[1..].sort_by(|a, b| (&a.person, &a.machine).cmp(&(&b.person, &b.machine)));
        out
    }

    /// The team's projects. Every member's machine holds them all (it has to, to check who signed what); sessions
    /// are what projects keep apart.
    pub(super) fn projects(&self) -> Result<Vec<ProjectInfo>> {
        let team = self.team_state().ok_or_else(|| anyhow!("not in a team"))?;
        let me = self.key.public();
        let name =
            |id: &EndpointId| team.member(id).map(|m| m.machine.clone()).unwrap_or_else(|| id.fmt_short().to_string());
        let checks = self.key_checks(&team);
        Ok(team
            .projects()
            .into_iter()
            .filter(|p| !p.archived)
            .map(|p| {
                let left_out = team
                    .active()
                    .filter(|m| p.people.contains_key(&m.person) && !p.has(&m.endpoint))
                    .map(|m| format!("{}/{}", m.person, m.machine))
                    .collect();
                ProjectInfo {
                    keys: p
                        .people
                        .keys()
                        .map(|person| (person.clone(), self.person_keys(&team, &checks, person)))
                        .collect(),
                    mine: p.has(&me),
                    people: p
                        .people
                        .iter()
                        .map(|(person, ms)| (person.clone(), ms.iter().map(name).collect()))
                        .collect(),
                    id: p.id,
                    name: p.name,
                    repos: p.repos,
                    admins: p.admins,
                    owner: p.owner,
                    left_out,
                }
            })
            .collect())
    }

    /// Applies a change to the team's projects here, then tells teammates, each of which is told again what it may see.
    pub(super) fn change_projects(
        self: &Arc<Self>,
        change: impl FnOnce(&mut TeamState) -> Result<String>,
    ) -> Result<String> {
        let (said, state) = {
            let mut g = self.inner.lock().unwrap();
            let team = g.team.as_mut().ok_or_else(|| anyhow!("not in a team"))?;
            let said = change(team)?;
            let state = team.clone();
            self.save_team(&g)?;
            (said, state)
        };
        self.activity_rescope();
        self.grants_rescope();
        if let Some(net) = self.net() {
            net.broadcast(&Wire::State { state: Box::new(state) });
            net.presence_changed();
            net.activity_resync();
        }
        Ok(said)
    }

    pub(super) fn project_create(self: &Arc<Self>, name: &str, repos: &[String]) -> Result<String> {
        self.change_projects(|team| {
            team.project_create(&self.key, name, repos)?;
            let p = team.project(&util::slug(name))?;
            let repos = if p.repos.is_empty() {
                format!("It lists no repository yet (`{CLI} project repo {} <owner/name>`).", p.name)
            } else {
                format!("It lists {}.", p.repos.join(", "))
            };
            Ok(format!(
                "Created project {}, with you ({}) as its owner. {repos} Add people with `{CLI} project add {} <person>`.",
                p.name, p.owner, p.name
            ))
        })
    }

    pub(super) fn project_change(self: &Arc<Self>, which: &str, change: &crate::project::Change) -> Result<String> {
        // On a computer without a screen, once the team checks passkeys, what lets more people into a project is
        // confirmed with the person's passkey, which starts only on the Huddle page (DESIGN.md 1.1, decision 5).
        if let Some(team) = self.team_state()
            && self.passkey_project_entry(&team, which, change)?.is_some()
        {
            bail!(
                "Nothing was changed: on this computer, which has no screen, you let more into a project on your \
                 Huddle page here (`{CLI} page`), where you confirm it with your passkey. The other computers of the \
                 team would not take it otherwise."
            );
        }
        self.change_projects(|team| {
            let p = team.project_change(&self.key, which, change)?;
            if p.archived {
                return Ok(format!(
                    "Archived project {}: its sessions are no longer shown to anyone through it.",
                    p.name
                ));
            }
            Ok(format!(
                "Project {}: {} · repositories: {} · admins: {}",
                p.name,
                p.people.keys().cloned().collect::<Vec<_>>().join(", "),
                if p.repos.is_empty() { "none".to_string() } else { p.repos.join(", ") },
                p.admins.join(", ")
            ))
        })
    }

    /// Asks the person at this computer, in Huddle's window, to take `who` out of the team: anyone in the team may, and
    /// it is confirmed in person, so that no program (an agent with a shell) can take a teammate out by itself. `page`:
    /// asked for on the page.
    pub(super) fn remove_start(self: &Arc<Self>, who: &str, page: bool) -> Result<ConfirmStarted> {
        let team = self.team_state().ok_or_else(|| anyhow!("not in a team"))?;
        let hits = team_hits(&team, &self.key.public(), who)?;
        let (action, body) = remove_words(&team, &hits);
        let (from, command) = if page {
            ("on your Huddle page", ON_THE_PAGE.to_string())
        } else {
            ("in a terminal here", format!("{CLI} remove {who}"))
        };
        let body = format!("{body}\n\nConfirm only if you just asked for this {from}.");
        let text = ConfirmText { action, body, command };
        let who = who.to_string();
        self.begin_confirm(
            text,
            Box::new(move |d| {
                // The window named who and which computers go: if that is no longer so, nobody goes.
                let team = d.team_state().ok_or_else(|| anyhow!("not in a team"))?;
                if !team_hits(&team, &d.key.public(), &who).is_ok_and(|now| now == hits) {
                    bail!("Nobody was taken out: the team changed while the window was open. Ask again.");
                }
                let said = d.remove(&who)?;
                Ok(if page {
                    "Done. The team link changed too: Invite someone shows the new one.".into()
                } else {
                    said
                })
            }),
        )
    }

    /// Takes `who` out. Reached only from a window the person confirmed (`remove_start`).
    pub(super) fn remove(self: &Arc<Self>, who: &str) -> Result<String> {
        self.remove_with(who, None)
    }

    /// `remove`; `signed`: the member entries that take them out, signed when the person was asked, and the passkey's
    /// confirmation of them, which goes beside each so that teammates' computers count it (`passkeys`).
    pub(super) fn remove_with(
        self: &Arc<Self>,
        who: &str,
        signed: Option<(Vec<crate::team::Signed<crate::team::Member>>, crate::passkey::Proof)>,
    ) -> Result<String> {
        let (state, removed) = {
            let mut g = self.inner.lock().unwrap();
            let team = g.team.as_mut().ok_or_else(|| anyhow!("not in a team"))?;
            let hits = team_hits(team, &self.key.public(), who)?;
            match signed {
                Some((entries, proof)) => {
                    let named: Vec<EndpointId> = entries.iter().map(|e| e.body.endpoint).collect();
                    if named.len() != hits.len() || hits.iter().any(|h| !named.contains(&h.0)) {
                        bail!("Nobody was taken out: the team changed while you confirmed. Ask again.");
                    }
                    for e in entries {
                        crate::passkey::team::attach(team, &self.key, &e.sig, proof.clone());
                        team.members.insert(e.body.endpoint.to_string(), e);
                    }
                }
                None => {
                    for (id, person, machine) in &hits {
                        team.put_member(&self.key, *id, person, machine, false);
                    }
                }
            }
            // They knew the team link; make a new one.
            team.new_link(&self.key);
            let state = team.clone();
            self.save_team(&g)?;
            (state, hits)
        };
        if let Some(net) = self.net() {
            net.broadcast(&Wire::State { state: Box::new(state) });
            for (id, ..) in &removed {
                net.disconnect(id);
            }
        }
        self.activity_rescope();
        self.grants_rescope();
        let names: Vec<String> = removed.iter().map(|(_, p, m)| format!("{p} on {m}")).collect();
        Ok(format!("Removed {}. The team link changed too (`{CLI} link` shows the new one).", names.join(", ")))
    }

    pub(super) async fn leave(self: &Arc<Self>, force: bool) -> Result<String> {
        let ends = self.restart_ends();
        let said = self.leave_now(force).await?;
        self.restart_soon();
        Ok(said + &ended_note(&ends))
    }

    /// Leaves the team, and stops its network: the daemon restarts after it (as `leave` does), or joins another team
    /// first (the page's "leave it and join this one").
    pub(super) async fn leave_now(self: &Arc<Self>, force: bool) -> Result<String> {
        let me = self.key.public();
        let anyone = || self.net().is_some_and(|n| self.peer_ids().iter().any(|p| n.is_online(p)));
        // A daemon that has just started (a join, a restart: the page's "leave it and join this one" right after a
        // join) has not reached its teammates yet: it gives them a moment before saying nobody would hear.
        let until = std::time::Instant::now() + LEAVE_WAIT;
        while !force && !self.peer_ids().is_empty() && !anyone() && std::time::Instant::now() < until {
            tokio::time::sleep(Duration::from_millis(200)).await;
        }
        if !anyone() && !self.peer_ids().is_empty() && !force {
            bail!(
                "no teammate is online to hear that this computer left, so theirs would go on listing it until one of \
                 them takes it out of the team. Try again when one is online, or leave anyway."
            );
        }
        let state = {
            let mut g = self.inner.lock().unwrap();
            let team = g.team.as_mut().ok_or_else(|| anyhow!("not in a team"))?;
            team.put_member(&self.key, me, &self.person, &self.machine, false);
            team.clone()
        };
        if let Some(net) = self.net() {
            net.broadcast(&Wire::State { state: Box::new(state.clone()) });
            // Give the news a moment to reach teammates.
            tokio::time::sleep(Duration::from_millis(1500)).await;
        }
        {
            let mut g = self.inner.lock().unwrap();
            g.team = None;
            self.save_team(&g)?;
            g.store.delete_prefix("presence:")?;
            self.activity_forget_team(&g);
            self.grants_forget_team(&g);
        }
        let _one = self.net_lock.lock().await;
        self.stop_net_now().await;
        Ok(format!("Left team {}.", state.shown_name()))
    }

    /// What a restart of this daemon ends: each session that runs live here, and each session hosted here that
    /// teammates joined. Said before a restart the page asks for, and after one a command asked for.
    pub(super) fn restart_ends(&self) -> Vec<String> {
        let mut out: Vec<String> = self.live_running_labels().into_iter().map(|l| format!("{l} (live)")).collect();
        let joined = self.joined.lock().unwrap();
        for h in joined.hosted.values().filter(|h| !h.guests.is_empty()) {
            let n = h.guests.len();
            out.push(format!("{} (joined by {n} {})", h.label, if n == 1 { "person" } else { "people" }));
        }
        out
    }

    pub(super) async fn set_relay(self: &Arc<Self>, relays: RelaySet) -> Result<String> {
        self.set_relay_with(relays, None).await
    }

    /// `set_relay`; with `pre`, the team's metadata signed already and its passkey confirmation (a computer without a
    /// screen, `passkeys`), which goes into the team state with it.
    pub(super) async fn set_relay_with(
        self: &Arc<Self>,
        relays: RelaySet,
        pre: Option<(crate::team::Signed<crate::team::Meta>, crate::passkey::Proof)>,
    ) -> Result<String> {
        let url = relays.choice.url().map(String::from);
        let mut warning = String::new();
        let team = self.team_state().ok_or_else(|| anyhow!("not in a team"))?;
        if let Some(u) = &url
            && let Some(why) = relay_checked(self.key.clone(), u, relays.unchecked, &team).await?
        {
            warning =
                format!("Kept without an answer from it: {why}. Until it answers, computers connect only directly.\n");
        }
        // Every teammate's computer online now tests it too (at an address on this network or a VPN): one that tried
        // and could not reach it would follow the team there and be cut off.
        if let Some(u) = url.as_deref().filter(|_| !relays.unchecked) {
            let missed: Vec<String> = self
                .ask_teammates(u)
                .await
                .into_iter()
                .filter(|(_, ok, why)| !*ok && !why.starts_with("not tested"))
                .map(|(who, _, _)| who.replacen('/', "\u{2019}s ", 1))
                .collect();
            if !missed.is_empty() {
                let they = if missed.len() == 1 { "it" } else { "they" };
                bail!(
                    "{} could not reach {u}. Moved there, {they} would be cut off from {team}, so {team} stays on the \
                     relay it has. Choose a relay {they} can reach.",
                    missed.join(", "),
                    team = team.shown_name()
                );
            }
        }
        let state = {
            let mut g = self.inner.lock().unwrap();
            let team = g.team.as_mut().ok_or_else(|| anyhow!("not in a team"))?;
            match pre {
                Some((meta, proof)) => {
                    if meta.body.relay != url {
                        bail!("Nothing changed: the relay confirmed is not the one asked for.");
                    }
                    let sig = meta.sig.clone();
                    team.meta = meta;
                    crate::passkey::team::attach(team, &self.key, &sig, proof);
                }
                None => team.set_relay(&self.key, url.clone()),
            }
            let state = team.clone();
            self.save_team(&g)?;
            state
        };
        let me = self.key.public();
        let online = |id: &EndpointId| self.net().is_some_and(|n| n.is_online(id));
        let away: Vec<String> = state
            .active()
            .filter(|m| m.endpoint != me && !online(&m.endpoint))
            .map(|m| format!("{}/{}", m.person, m.machine))
            .collect();
        if let Some(net) = self.net() {
            net.broadcast(&Wire::State { state: Box::new(state) });
            tokio::time::sleep(Duration::from_millis(800)).await;
        }
        let ends = self.restart_ends();
        self.restart_soon();
        let (now, cmd) = match &url {
            Some(u) => (format!("The team now uses its own relay {u}, and no other."), format!("{CLI} relay {u}")),
            None => (
                "The team now uses no relay: its computers connect only directly (the same network, or a VPN)."
                    .to_string(),
                format!("{CLI} relay none"),
            ),
        };
        let mut out = format!("{warning}{now} Team links from before stop working: `{CLI} link` shows the new one.");
        // A machine that is off can't hear about it, and won't find the team where it looks when it's back.
        if !away.is_empty() {
            out += &format!(
                "\nOffline now: {}. When back, each needs `{cmd}` too, unless it already uses that relay.",
                away.join(", ")
            );
        }
        Ok(out + &ended_note(&ends))
    }
}

/// The relay choice a request asks for: `relays`, else the team's own relay `url`. Neither is refused with `missing`:
/// there is no public relay to choose for the person.
pub(super) fn asked_relay(url: Option<String>, relays: Option<RelaySet>, missing: &str) -> Result<RelaySet> {
    match (relays, url) {
        (Some(r), _) => Ok(r),
        (None, Some(url)) => Ok(RelayChoice::Own { url }.into()),
        (None, None) => bail!("{missing}"),
    }
}

/// What a request without a relay choice is told.
pub(super) const CHOOSE_RELAY: &str = "say which relay the team uses: its own (an address such as \
     https://relay.example.com), or none yet (computers then connect only directly: on the same network, or over a \
     VPN). Huddle uses no public relay";
/// Checks that this machine reaches `url` as a relay. If it does not: refused (`RELAY_UNANSWERED`), unless `unchecked`,
/// then why, for a warning.
async fn relay_checked(key: iroh::SecretKey, url: &str, unchecked: bool, team: &TeamState) -> Result<Option<String>> {
    net::relays_for(Some(url))?;
    let checked = async {
        // Huddle's own relay lets in only the team's computers: it learns which they are from this list.
        crate::relay::introduce(url, team, &key).await?;
        net::check_relay(key, url).await
    };
    match checked.await {
        Ok(()) => Ok(None),
        Err(e) if unchecked => {
            log(&format!("relay kept without an answer: {e:#}"));
            Ok(Some(format!("{e:#}")))
        }
        Err(e) => Err(e),
    }
}

/// What a restart ended, said after what the restart was for; nothing when it ended nothing.
pub(super) fn ended_note(ends: &[String]) -> String {
    if ends.is_empty() {
        return String::new();
    }
    format!("\nHuddle restarts for this, which ends: {}.", ends.join(", "))
}

/// The name is someone else's in the team (as every build says it).
pub fn taken(e: &anyhow::Error) -> bool {
    e.to_string().contains("is already in this team")
}

/// A sign-in proof goes with a team link, never a four-word code: a code can't show the joiner which team answers it.
fn sign_in_needs_a_link(invite_text: &str, proof: Option<&str>) -> Result<()> {
    if proof.is_some() && matches!(invite::read(invite_text), Ok(invite::Invitation::Words(_))) {
        bail!("signing in joins a team with its link, not a four-word code: ask for the team link");
    }
    Ok(())
}

/// The computers `who` names, all of one person: `person`, `person/machine`, a machine name, or the start of a
/// machine's key. A person's name means that person, also where someone else's computer has the same name.
pub(super) fn team_hits(team: &TeamState, me: &EndpointId, who: &str) -> Result<Vec<(EndpointId, String, String)>> {
    let is_person = team.active().any(|m| m.person == who);
    let hits: Vec<(EndpointId, String, String)> = team
        .active()
        .filter(|m| match who.split_once('/') {
            _ if is_person => m.person == who,
            Some((p, mach)) => m.person == p && m.machine == mach,
            None => m.machine == who || (who.len() >= 6 && m.endpoint.to_string().starts_with(who)),
        })
        .map(|m| (m.endpoint, m.person.clone(), m.machine.clone()))
        .collect();
    if hits.is_empty() {
        bail!("no person or machine called '{who}' in the team");
    }
    if hits.iter().any(|h| h.1 != hits[0].1) {
        let opts: Vec<String> = hits.iter().map(|h| format!("{}/{}", h.1, h.2)).collect();
        bail!("'{who}' matches machines of several people; say which: {}", opts.join(", "));
    }
    if hits.iter().any(|h| h.0 == *me) {
        bail!("that includes this machine; use `{CLI} leave` instead");
    }
    Ok(hits)
}

/// The window that asks to take `hits` (computers of one person) out: its one line, and what it says.
fn remove_words(team: &TeamState, hits: &[(EndpointId, String, String)]) -> (String, String) {
    let who = &hits[0].1;
    let computers = hits.iter().map(|h| h.2.as_str()).collect::<Vec<_>>().join(", ");
    let one = hits.len() == 1;
    let s = if one { "s" } else { "" };
    if team.active().filter(|m| m.person == *who).count() == hits.len() {
        (
            format!("Take {who} out of {}", team.name()),
            format!(
                "{who} leaves the team and every project in it, for everyone. {who}'s computer{} stop{s} reaching the \
                 team's at once: {computers}.\n\nThe team link changes too, so the one {who} has stops working.",
                if one { "" } else { "s" }
            ),
        )
    } else {
        (
            format!("Take {who}'s computer{} {computers} out of {}", if one { "" } else { "s" }, team.name()),
            format!(
                "{computers} leave{s} the team and every project in it, for everyone, and stop{s} reaching the team's \
                 computers at once. {who} stays, with the others.\n\nThe team link changes too, so the one known \
                 there stops working."
            ),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_sign_in_never_joins_with_a_code() {
        let code = invite::generate();
        assert!(sign_in_needs_a_link(&code, Some("jws")).unwrap_err().to_string().contains("not a four-word code"));
        assert!(sign_in_needs_a_link(&code.replace('-', " "), Some("jws")).is_err());
        assert!(sign_in_needs_a_link(&code, None).is_ok(), "codes still work without signing in");
        assert!(sign_in_needs_a_link("https://reasonmachines.com/network/join/#hd1-AAAA", Some("jws")).is_ok());
    }

    #[test]
    fn a_team_is_started_or_switched_only_on_a_relay_choice_never_a_default() {
        // As the page and older clients send them: no choice is refused, saying what to choose.
        let none: Request = serde_json::from_str(r#"{"op":"create_team","name":"acme","person":"alex"}"#).unwrap();
        let Request::CreateTeam { relay, relays, .. } = none else { panic!() };
        let e = asked_relay(relay, relays, CHOOSE_RELAY).unwrap_err().to_string();
        assert!(e.contains("its own") && e.contains("none yet") && e.contains("no public relay"), "{e}");
        let direct: Request =
            serde_json::from_str(r#"{"op":"create_team","name":"acme","person":"alex","relays":{"kind":"none"}}"#)
                .unwrap();
        let Request::CreateTeam { relay, relays, .. } = direct else { panic!() };
        assert_eq!(asked_relay(relay, relays, CHOOSE_RELAY).unwrap().choice, RelayChoice::Direct);
        let own: Request = serde_json::from_str(
            r#"{"op":"create_team","name":"acme","person":"alex","relays":{"kind":"own","url":"https://r.example","unchecked":true}}"#,
        )
        .unwrap();
        let Request::CreateTeam { relay, relays, .. } = own else { panic!() };
        let r = asked_relay(relay, relays, CHOOSE_RELAY).unwrap();
        assert_eq!(r, RelaySet { choice: RelayChoice::Own { url: "https://r.example".into() }, unchecked: true });
        // An older client's `huddle relay default` (Reason's relays) is refused, not taken as none.
        let old: Request = serde_json::from_str(r#"{"op":"set_relay"}"#).unwrap();
        let Request::SetRelay { url, relays } = old else { panic!() };
        assert!(
            asked_relay(url, relays, crate::render::NO_PUBLIC_RELAY)
                .unwrap_err()
                .to_string()
                .contains("doesn't use public relays")
        );
    }

    #[tokio::test]
    async fn a_relay_that_does_not_answer_is_refused_unless_kept_anyway() {
        // Nothing listens on port 9 here.
        let url = "http://127.0.0.1:9";
        let key = iroh::SecretKey::generate();
        let team = TeamState::found("acme", "alex", "mbp", &key);
        let e = relay_checked(key.clone(), url, false, &team).await.unwrap_err().to_string();
        assert!(e.starts_with(RELAY_UNANSWERED), "{e}");
        let kept = relay_checked(key, url, true, &team).await.unwrap();
        assert!(kept.is_some_and(|why| why.starts_with(RELAY_UNANSWERED)));
    }
}

#[cfg(test)]
mod restart_tests {
    use super::super::joined::tests::*;

    /// A restart the page asks for names what it would end, and happens only once the page says to go ahead.
    #[tokio::test]
    async fn a_restart_says_which_joined_sessions_it_ends() {
        let w = world();
        assert!(w.a.restart_ends().is_empty());
        grant(&w, "bob");
        hosting(&w);
        bob_joins(&w).await.unwrap();
        let ends = w.a.restart_ends();
        assert_eq!(ends, vec!["web-1 (joined by 1 person)".to_string()]);
        assert!(w.a.live_would_end(false).is_some() && w.a.live_would_end(true).is_none());
        assert_eq!(super::ended_note(&ends), "\nHuddle restarts for this, which ends: web-1 (joined by 1 person).");
        assert_eq!(super::ended_note(&[]), "");
    }
}
