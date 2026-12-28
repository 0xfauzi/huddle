//! Huddle's own relay (DESIGN.md, "Huddle's own relay"). One piece of code in two places: inside the daemon, on one of
//! the team's computers (`huddle relay host`), and alone on a server for one or several teams (`huddle relay serve`).
//!
//! Who gets in: a computer that is in a team the relay serves, now. The relay holds no secret. It is told which teams it
//! serves by their founding computer's id (`--team`; the daemon's relay serves its own team), and it learns each team's
//! members from the team's own signed member list (the roster), which the team's computers send it
//! (`POST /huddle/roster`) when they start, when it changes, and every few minutes. Every entry of it is signed by a
//! computer of the team and traces back to the founder, so whoever sends it cannot add anyone. A computer taken out of
//! the team is dropped as soon as one teammate's newer list arrives, and is refused from then on. A list is taken only
//! signed by a computer in the team as the relay knows it, so one taken out (which can still sign entries) sends none.
//! A computer joining with a link shows a pass made from the link's invite (`Pass`) and is let in for a while, to join.
//! Each connection proves its computer's id in the relay handshake (iroh's), so a computer cannot pass for another.
//!
//! What it logs: when it starts, each team list taken in (the team's id and how many computers it lets in), and each
//! computer let in, refused or dropped (a short form of its id). Never anything that passes through it: that is
//! encrypted end to end between the two computers, and the relay only forwards it.

use crate::locks::Mutex;
use crate::team::TeamState;
use anyhow::{Result, anyhow, bail};
use http_body_util::{BodyExt, Full, Limited};
use hyper::{
    HeaderMap, Method, Request, Response, StatusCode,
    body::{Bytes, Incoming},
    service::Service as _,
};
use hyper_util::rt::TokioIo;
use iroh::EndpointId;
use iroh_relay::{
    KeyCache,
    server::{
        Access, AccessControl, ClientRateLimit, ClientRequest, ConnectionId, Metrics, QuicConfig, Server, ServerConfig,
        http_server::{BytesBody, Handlers, HyperError, RelayService, RelayServiceWithNotify},
        streams::MaybeTlsStream,
    },
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    net::SocketAddr,
    num::NonZeroU32,
    sync::Arc,
    time::Duration,
};
use tokio::{net::TcpListener, sync::Notify};

/// Where a team's computers send it their member list.
pub const ROSTER_PATH: &str = "/huddle/roster";
/// The largest member list taken (a choice: a team of a few hundred computers fits several times over).
pub const MAX_ROSTER_BYTES: usize = 512 * 1024;
/// Teams one founding computer may have on one relay (a choice, so a founder can't fill the relay's memory).
const MAX_TEAMS_PER_FOUNDER: usize = 16;
/// How long a connection gets to become a relay connection, or finish a request (a choice).
const ESTABLISH: Duration = Duration::from_secs(30);
/// How often computers no longer let in are looked for and dropped, besides at once when a list arrives.
const SWEEP: Duration = Duration::from_secs(5);
/// The port the relay listens on unless told otherwise (iroh's own relay uses it in development).
pub const DEFAULT_PORT: u16 = 3340;
/// The UDP port a relay with TLS answers address discovery on (iroh's default, which iroh's computers try).
pub const DEFAULT_QUIC_PORT: u16 = 7842;
/// Computers connected at once, unless told otherwise (a choice).
pub const DEFAULT_MAX_CLIENTS: usize = 1000;
/// Presence feature of an engine that tests a teammate's relay when asked (`Wire::RelayCheckAsk`).
pub const CHECK_FEATURE: &str = "relay-check-v1";

/// Where a computer that joins a team with an invite shows the relay its pass (see `Pass`).
pub const PASS_PATH: &str = "/huddle/pass";
/// The header that says which computer of the team sent a member list, and its signature over it.
const SIGNED_HEADER: &str = "x-huddle-signed";
/// How far a signed member list's or pass's time may be from the relay's (a choice).
const SKEW_MS: i64 = 10 * 60_000;
/// How long a computer that showed a pass is let in, to join (a choice: a join takes seconds; the team's list names
/// it soon after).
pub const GUEST_MS: i64 = 10 * 60_000;
/// Passes kept per team, and computers let in by one at a time (choices, so nobody fills the relay's memory).
const MAX_PASSES: usize = 256;
const MAX_GUESTS: usize = 1024;

/// What a relay answers a member list of a team it does not serve.
pub const NOT_SERVED: &str = "this relay does not serve that team";
/// What it answers a member list not sent by a computer in the team, as the relay knows the team.
pub const NOT_SENT_BY_A_MEMBER: &str = "this member list was not sent by a computer of the team";
/// The reason a computer outside every team the relay serves is refused.
pub const NOT_A_MEMBER: &str = "not a computer of a team this relay serves";

fn log(msg: &str) {
    eprintln!("[{}] relay: {msg}", crate::render::utc_stamp(crate::util::now_ms()));
}

/// What a relay needs of a team's state: its founder, its signed entries and who is in it. Invites, the team link's
/// secret, projects and sign-in proofs stay with the team.
pub fn roster(t: &TeamState) -> TeamState {
    let mut r = t.clone();
    r.invites.clear();
    r.link = None;
    r.attestations.clear();
    r.projects.clear();
    r.passkeys = Default::default();
    r
}

/// A team's key for a relay's operator: the id of the computer that founded it (`huddle relay serve --team`).
pub fn team_key(t: &TeamState) -> String {
    t.founder.to_string()
}

/// The line that starts a relay server for the team with key `key`, where the team looks for it: at `relay`'s port
/// when its address names one other than the relay's default (a relay behind a load balancer listens on the default).
pub fn serve_line(key: &str, relay: Option<&str>) -> String {
    let port = relay.and_then(|r| r.parse::<iroh::RelayUrl>().ok()).and_then(|u| u.port());
    match port {
        Some(p) if p != DEFAULT_PORT => format!("{} relay serve --team {key} --listen 0.0.0.0:{p}", crate::CLI),
        _ => format!("{} relay serve --team {key}", crate::CLI),
    }
}

/// Why a member list was not taken.
#[derive(Debug, PartialEq)]
pub enum Refused {
    /// The relay does not serve teams founded by that computer.
    NotServed,
    /// Its founder has as many teams here as allowed.
    TooMany,
    /// It does not verify (an entry not signed by the team's computers, or not from the founder).
    Invalid(String),
    /// The computer that sent it is not in the team as the relay knows it (one taken out, which could still sign
    /// entries: see DESIGN.md, "Huddle's own relay").
    NotAMember,
}

/// A pass onto the relay for a computer joining the team: the public half of a key that only someone holding a live
/// invite of the team (its secret) can make (`pass_key`). The team's computers send the relay the passes of the
/// team's live invites with its member list; a joiner signs its own id with the key, and is let in for `GUEST_MS`, so
/// that a link is enough to join through the team's relay. The relay never learns an invite's secret or its hash.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Pass {
    pub key: String,
    pub until: i64,
}

/// The key of an invite's pass, from its hash (`team::hash` of its secret): the team's computers hold the hash, a
/// joiner the secret.
pub fn pass_key(invite_hash: &str) -> iroh::SecretKey {
    iroh::SecretKey::from_bytes(&blake3::derive_key("huddle relay pass v1", invite_hash.as_bytes()))
}

/// The passes of the team's invites that can still be used.
pub fn passes(t: &TeamState) -> Vec<Pass> {
    let now = crate::util::now_ms();
    let mut out: Vec<Pass> = t
        .invites
        .values()
        .filter(|i| t.is_active(&i.by))
        .map(|i| &i.body)
        .filter(|i| i.expires > now && (i.used_by.is_none() || i.reusable))
        .map(|i| Pass { key: pass_key(&i.hash).public().to_string(), until: i.expires })
        .collect();
    out.sort_by_key(|p| std::cmp::Reverse(p.until));
    out.truncate(MAX_PASSES);
    out
}

/// What a member list's signature covers: the time it was sent and the list itself.
fn roster_signed(at: i64, body: &[u8]) -> Vec<u8> {
    let mut m = format!("huddle relay roster v1\n{at}\n").into_bytes();
    m.extend(blake3::hash(body).as_bytes());
    m
}

/// What a pass's signature covers: the computer it lets in, and when.
fn pass_signed(endpoint: &EndpointId, at: i64) -> Vec<u8> {
    format!("huddle relay pass v1\n{endpoint}\n{at}").into_bytes()
}

fn signature(hex: &str) -> Option<iroh::Signature> {
    let b = data_encoding::HEXLOWER.decode(hex.as_bytes()).ok()?;
    Some(iroh::Signature::from_bytes(&<[u8; 64]>::try_from(b.as_slice()).ok()?))
}

/// The computer that signed a member list (`SIGNED_HEADER`: `<id> <ms> <signature>`), if the signature holds and
/// is recent.
fn roster_sender(header: &str, body: &[u8], now: i64) -> Option<EndpointId> {
    let mut parts = header.split(' ');
    let (by, at, sig) = (parts.next()?, parts.next()?, parts.next()?);
    let by: EndpointId = by.parse().ok()?;
    let at: i64 = at.parse().ok()?;
    if parts.next().is_some() || (now - at).abs() > SKEW_MS {
        return None;
    }
    by.verify(&roster_signed(at, body), &signature(sig)?).ok()?;
    Some(by)
}

/// A pass shown by a joining computer (`POST /huddle/pass`).
#[derive(Debug, Serialize, Deserialize)]
struct ShownPass {
    key: String,
    endpoint: EndpointId,
    at: i64,
    sig: String,
}

/// Who the relay lets in, checked at every connection and again whenever a team's list changes.
#[derive(Debug, Clone, Default)]
pub struct Gate(Arc<Mutex<GateInner>>);

#[derive(Debug, Default)]
struct GateInner {
    /// The teams served, by the id of the computer that founded them.
    founders: HashSet<EndpointId>,
    /// The newest list of each team served, by team id.
    teams: HashMap<String, Held>,
    /// The computers let in now: those active in a team served.
    allowed: HashSet<EndpointId>,
    /// Computers let in by a pass, to join, and until when.
    guests: HashMap<EndpointId, i64>,
    /// The connections let in, and whose they are.
    connected: HashMap<ConnectionId, EndpointId>,
    max_clients: usize,
    /// The relay service, to drop computers from.
    service: Option<RelayService>,
}

/// A team as the relay knows it.
#[derive(Debug)]
struct Held {
    state: TeamState,
    /// The computers whose lists made it.
    senders: HashSet<EndpointId>,
    /// The passes of its live invites, by key, and until when.
    passes: HashMap<String, i64>,
}

impl GateInner {
    fn lets_in(&self, id: &EndpointId, now: i64) -> bool {
        self.allowed.contains(id) || self.guests.get(id).is_some_and(|until| *until > now)
    }
}

impl Gate {
    /// A gate for the teams founded by `founders`, with at most `max_clients` connections at once.
    pub fn new(founders: impl IntoIterator<Item = EndpointId>, max_clients: usize) -> Self {
        let inner = GateInner { founders: founders.into_iter().collect(), max_clients, ..Default::default() };
        Gate(Arc::new(Mutex::new(inner)))
    }

    /// Takes in a team's member list, sent by the team's computer `by`: merged with the one held (newer entries win,
    /// as in the team itself), and the computers no longer in it dropped. Only a computer active in the team as the
    /// relay knows it may send one (any computer of the list, for the first): a computer taken out can still sign
    /// entries, and would otherwise sign new keys of its own back in. A list made from one sent by a computer since
    /// taken out (after a restart of the relay) is made again from this one. Returns how many computers of that team
    /// it lets in.
    pub fn take(&self, roster: &TeamState, by: &EndpointId, passes: &[Pass]) -> Result<usize, Refused> {
        let n = {
            let mut g = self.0.lock().unwrap();
            if !g.founders.contains(&roster.founder) {
                return Err(Refused::NotServed);
            }
            let fresh = || -> Result<TeamState, Refused> {
                let t = TeamState::verified(roster).map_err(|e| Refused::Invalid(format!("{e:#}")))?;
                if !t.is_active(by) {
                    return Err(Refused::NotAMember);
                }
                Ok(self::roster(&t))
            };
            let changed = match g.teams.get_mut(&roster.id) {
                Some(held) if held.state.founder == roster.founder => {
                    if !held.state.is_active(by) {
                        return Err(Refused::NotAMember);
                    }
                    let mut merged = held.state.clone();
                    let changed = merged.merge(roster).map_err(|e| Refused::Invalid(format!("{e:#}")))?;
                    if held.senders.iter().any(|s| s != by && !merged.is_active(s)) {
                        held.state = fresh()?;
                        held.senders = HashSet::from([*by]);
                        held.passes.clear();
                        true
                    } else {
                        held.state = self::roster(&merged);
                        held.senders.insert(*by);
                        changed
                    }
                }
                Some(_) => return Err(Refused::Invalid("another team has that id".into())),
                None => {
                    if g.teams.values().filter(|t| t.state.founder == roster.founder).count() >= MAX_TEAMS_PER_FOUNDER {
                        return Err(Refused::TooMany);
                    }
                    let held = Held { state: fresh()?, senders: HashSet::from([*by]), passes: HashMap::new() };
                    g.teams.insert(roster.id.clone(), held);
                    true
                }
            };
            let now = crate::util::now_ms();
            if let Some(held) = g.teams.get_mut(&roster.id) {
                held.passes.retain(|_, until| *until > now);
                for p in passes.iter().filter(|p| p.until > now) {
                    if held.passes.len() >= MAX_PASSES && !held.passes.contains_key(&p.key) {
                        break;
                    }
                    held.passes.insert(p.key.clone(), p.until);
                }
            }
            let n = g.teams.get(&roster.id).map_or(0, |t| t.state.active().count());
            if changed {
                g.allowed = g.teams.values().flat_map(|t| t.state.active().map(|m| m.endpoint)).collect();
                // Named by its key, as `--team` gave it (the founder's computer), not by its id, which no one typed.
                log(&format!(
                    "team {} lets {n} computer{} in",
                    roster.founder.fmt_short(),
                    if n == 1 { "" } else { "s" }
                ));
            }
            n
        };
        self.sweep();
        Ok(n)
    }

    /// A joining computer shows a pass: let in for `GUEST_MS` if the pass is one of a served team's live invites.
    fn show(&self, p: &ShownPass) -> bool {
        let now = crate::util::now_ms();
        if (now - p.at).abs() > SKEW_MS {
            return false;
        }
        let Ok(key) = p.key.parse::<iroh::PublicKey>() else { return false };
        let Some(sig) = signature(&p.sig) else { return false };
        if key.verify(&pass_signed(&p.endpoint, p.at), &sig).is_err() {
            return false;
        }
        let mut g = self.0.lock().unwrap();
        if !g.teams.values().any(|t| t.passes.get(&p.key).is_some_and(|until| *until > now)) {
            return false;
        }
        g.guests.retain(|_, until| *until > now);
        if g.guests.len() >= MAX_GUESTS && !g.guests.contains_key(&p.endpoint) {
            return false;
        }
        g.guests.insert(p.endpoint, now + GUEST_MS);
        log(&format!("let {} in by a pass, to join", p.endpoint.fmt_short()));
        true
    }

    /// Drops every connection of a computer that is not let in now.
    pub fn sweep(&self) {
        let (service, out): (Option<RelayService>, HashSet<EndpointId>) = {
            let mut g = self.0.lock().unwrap();
            let now = crate::util::now_ms();
            g.guests.retain(|_, until| *until > now);
            (g.service.clone(), g.connected.values().filter(|id| !g.lets_in(id, now)).copied().collect())
        };
        let Some(service) = service else { return };
        for id in out {
            if service.clients().disconnect(id, None) {
                log(&format!("dropped {}: no longer in a team this relay serves", id.fmt_short()));
            }
        }
    }

    /// Stops letting anyone in, and drops everyone (the daemon left its team).
    pub fn clear(&self) {
        {
            let mut g = self.0.lock().unwrap();
            g.teams.clear();
            g.allowed.clear();
            g.guests.clear();
        }
        self.sweep();
    }

    /// How many computers are connected now.
    pub fn connected(&self) -> usize {
        self.0.lock().unwrap().connected.values().collect::<HashSet<_>>().len()
    }

    /// Whether `id` is connected now.
    #[cfg(test)]
    pub fn is_connected(&self, id: &EndpointId) -> bool {
        self.0.lock().unwrap().connected.values().any(|c| c == id)
    }

    /// Whether `id` would be let in now.
    #[cfg(test)]
    pub fn lets_in(&self, id: &EndpointId) -> bool {
        self.0.lock().unwrap().lets_in(id, crate::util::now_ms())
    }

    fn set_service(&self, service: RelayService) {
        self.0.lock().unwrap().service = Some(service);
    }
}

impl AccessControl for Gate {
    async fn on_connect(&self, r: &ClientRequest) -> Access {
        let id = r.endpoint_id();
        let mut g = self.0.lock().unwrap();
        if !g.lets_in(&id, crate::util::now_ms()) {
            // Just after the relay started, no team has sent its member list yet: said so, not as a stranger.
            let waiting: Vec<String> = g
                .founders
                .iter()
                .filter(|f| !g.teams.values().any(|t| t.state.founder == **f))
                .map(|f| f.fmt_short().to_string())
                .collect();
            drop(g);
            let why = if waiting.is_empty() {
                NOT_A_MEMBER.to_string()
            } else {
                format!(
                    "not let in yet, waiting for the member list of team {} (a computer of the team sends it when it \
                     finds the relay again)",
                    waiting.join(", ")
                )
            };
            log(&format!("refused {}: {why}", id.fmt_short()));
            return Access::Deny { reason: Some(NOT_A_MEMBER.into()) };
        }
        if g.connected.len() >= g.max_clients {
            drop(g);
            log(&format!("refused {}: as many connections as allowed", id.fmt_short()));
            return Access::Deny { reason: Some("the relay is full".into()) };
        }
        g.connected.insert(r.connection_id(), id);
        drop(g);
        log(&format!("let in {}", id.fmt_short()));
        Access::Allow
    }

    fn on_disconnect(&self, _id: EndpointId, connection: ConnectionId) {
        self.0.lock().unwrap().connected.remove(&connection);
    }
}

/// How a relay is served.
pub struct Options {
    pub listen: SocketAddr,
    /// TLS with this certificate: then also address discovery on `quic`, over UDP.
    pub tls: Option<Arc<rustls::ServerConfig>>,
    pub quic: Option<SocketAddr>,
    pub max_clients: usize,
    /// Bytes per second each computer may send through it; none: no limit.
    pub rate: Option<u32>,
}

/// A relay that runs: stopped by `stop`, or when the process ends.
pub struct Running {
    pub addr: SocketAddr,
    pub quic: Option<SocketAddr>,
    pub gate: Gate,
    service: RelayService,
    accept: tokio::task::JoinHandle<()>,
    quic_server: Option<Server>,
}

impl Running {
    pub async fn stop(self) {
        self.accept.abort();
        self.service.shutdown().await;
        if let Some(q) = self.quic_server {
            let _ = q.shutdown().await;
        }
    }
}

/// Starts a relay letting in whom `gate` lets in.
pub async fn start(gate: Gate, o: Options) -> Result<Running> {
    let listener =
        TcpListener::bind(o.listen).await.map_err(|e| anyhow!("couldn't listen on TCP {}: {e}", o.listen))?;
    let addr = listener.local_addr()?;
    let rate = o.rate.and_then(NonZeroU32::new).map(ClientRateLimit::new);
    let service = RelayService::new(
        Handlers::default(),
        HeaderMap::new(),
        rate,
        KeyCache::new(1024),
        Arc::new(gate.clone()),
        Arc::new(Metrics::default()),
    );
    gate.set_service(service.clone());
    // Address discovery (QUIC) needs TLS; without it, computers behind a router learn their outside address only from
    // each other (see DESIGN.md).
    let (quic_server, quic) = match (&o.tls, o.quic) {
        (Some(tls), Some(at)) => {
            let mut q = QuicConfig::new(at);
            q.server_config = Some((**tls).clone());
            let mut c = ServerConfig::default();
            c.quic = Some(q);
            let s = Server::spawn(c).await.map_err(|e| anyhow!("couldn't listen on UDP {at}: {e}"))?;
            let at = s.quic_addr();
            (Some(s), at)
        }
        _ => (None, None),
    };
    let tls = o.tls.map(tokio_rustls::TlsAcceptor::from);
    // Connections still on their way in, at most (a choice): the relay connections themselves count against
    // `max_clients` in the gate.
    let arriving = Arc::new(tokio::sync::Semaphore::new(o.max_clients.clamp(16, 256)));
    let accept = tokio::spawn(accept_loop(listener, service.clone(), gate.clone(), tls, arriving));
    Ok(Running { addr, quic, gate, service, accept, quic_server })
}

async fn accept_loop(
    listener: TcpListener,
    service: RelayService,
    gate: Gate,
    tls: Option<tokio_rustls::TlsAcceptor>,
    arriving: Arc<tokio::sync::Semaphore>,
) {
    let mut sweep = tokio::time::interval(SWEEP);
    loop {
        let tcp = tokio::select! {
            r = listener.accept() => match r {
                Ok((tcp, _)) => tcp,
                Err(_) => {
                    tokio::time::sleep(Duration::from_millis(50)).await;
                    continue;
                }
            },
            _ = sweep.tick() => {
                gate.sweep();
                continue;
            }
        };
        let Ok(permit) = arriving.clone().try_acquire_owned() else { continue };
        let (service, gate, tls) = (service.clone(), gate.clone(), tls.clone());
        tokio::spawn(async move {
            let _permit = permit;
            let _ = tokio::time::timeout(ESTABLISH, serve_one(tcp, service, gate, tls)).await;
        });
    }
}

/// One connection: a request or two (the health check, a member list), or the start of a relay connection, which then
/// runs on its own.
async fn serve_one(
    tcp: tokio::net::TcpStream,
    service: RelayService,
    gate: Gate,
    tls: Option<tokio_rustls::TlsAcceptor>,
) -> Result<()> {
    let _ = tcp.set_nodelay(true);
    let stream = match tls {
        Some(acceptor) => MaybeTlsStream::Tls(acceptor.accept(tcp).await?),
        None => MaybeTlsStream::Plain(tcp),
    };
    let relay = RelayServiceWithNotify::new(service, Arc::new(Notify::new()));
    let svc = hyper::service::service_fn(move |req| {
        let (relay, gate) = (relay.clone(), gate.clone());
        async move {
            Ok::<_, std::convert::Infallible>(route(req, relay, gate).await.unwrap_or_else(|_| {
                let body: BytesBody = Box::new(Full::new(Bytes::new()));
                let mut r = Response::new(body);
                *r.status_mut() = StatusCode::INTERNAL_SERVER_ERROR;
                r
            }))
        }
    });
    hyper::server::conn::http1::Builder::new().serve_connection(TokioIo::new(stream), svc).with_upgrades().await?;
    Ok(())
}

fn reply(status: StatusCode, body: impl Into<Bytes>) -> Result<Response<BytesBody>, HyperError> {
    let body: BytesBody = Box::new(Full::new(body.into()));
    Response::builder()
        .status(status)
        .header("Content-Type", "text/plain; charset=utf-8")
        .body(body)
        .map_err(|e| Box::new(e) as HyperError)
}

/// One of the passkey pages, with its headers.
fn page_reply(path: &str) -> Result<Response<BytesBody>, HyperError> {
    let (kind, body, csp) = crate::passkey::pages::serve(path).expect("the route checked it");
    let mut r = Response::builder().status(StatusCode::OK).header("Content-Type", kind);
    for (k, v) in crate::passkey::pages::headers(csp) {
        r = r.header(k, v);
    }
    let body: BytesBody = Box::new(Full::new(Bytes::from_static(body)));
    r.body(body).map_err(|e| Box::new(e) as HyperError)
}

async fn route(
    req: Request<Incoming>,
    relay: RelayServiceWithNotify,
    gate: Gate,
) -> Result<Response<BytesBody>, HyperError> {
    match (req.method(), req.uri().path()) {
        (&Method::GET, p) if p.strip_prefix('/') == Some(iroh_relay::http::RELAY_RELATIVE_PATH) => {
            relay.call(req).await
        }
        (&Method::GET, "/healthz") => reply(StatusCode::OK, "ok\n"),
        // The passkey pages (`passkey::pages`).
        (&Method::GET, p) if crate::passkey::pages::serve(p).is_some() => page_reply(p),
        (&Method::GET, "/") => reply(StatusCode::OK, "Huddle relay\n"),
        // iroh's latency check, and its captive portal check, which echoes a challenge.
        (&Method::GET, "/ping") => reply(StatusCode::OK, ""),
        (&Method::GET, "/generate_204") => {
            let mut r = Response::builder().status(StatusCode::NO_CONTENT);
            if let Some(c) = req.headers().get("X-Iroh-Challenge").and_then(|c| c.to_str().ok())
                && !c.is_empty()
                && c.len() < 64
                && c.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-' || b == b'_')
            {
                r = r.header("X-Iroh-Response", format!("response {c}"));
            }
            let body: BytesBody = Box::new(Full::new(Bytes::new()));
            r.body(body).map_err(|e| Box::new(e) as HyperError)
        }
        (&Method::POST, ROSTER_PATH) => {
            let signed = req.headers().get(SIGNED_HEADER).and_then(|v| v.to_str().ok()).map(str::to_owned);
            let body = match Limited::new(req.into_body(), MAX_ROSTER_BYTES).collect().await {
                Ok(b) => b.to_bytes(),
                Err(_) => return reply(StatusCode::PAYLOAD_TOO_LARGE, "member list too large\n"),
            };
            let Some(by) = signed.and_then(|h| roster_sender(&h, &body, crate::util::now_ms())) else {
                return reply(StatusCode::FORBIDDEN, format!("{NOT_SENT_BY_A_MEMBER}\n"));
            };
            #[derive(Deserialize)]
            struct Extra {
                #[serde(default)]
                relay_passes: Vec<Pass>,
            }
            let (Ok(roster), Ok(extra)) =
                (serde_json::from_slice::<TeamState>(&body), serde_json::from_slice::<Extra>(&body))
            else {
                return reply(StatusCode::BAD_REQUEST, "not a member list\n");
            };
            match gate.take(&roster, &by, &extra.relay_passes) {
                Ok(n) => reply(StatusCode::OK, format!("{{\"members\":{n}}}")),
                Err(Refused::NotServed) => reply(StatusCode::FORBIDDEN, format!("{NOT_SERVED}\n")),
                Err(Refused::TooMany) => reply(StatusCode::FORBIDDEN, "too many teams of that founder\n"),
                Err(Refused::NotAMember) => reply(StatusCode::FORBIDDEN, format!("{NOT_SENT_BY_A_MEMBER}\n")),
                Err(Refused::Invalid(why)) => reply(StatusCode::BAD_REQUEST, format!("{why}\n")),
            }
        }
        (&Method::POST, PASS_PATH) => {
            let body = match Limited::new(req.into_body(), 4096).collect().await {
                Ok(b) => b.to_bytes(),
                Err(_) => return reply(StatusCode::PAYLOAD_TOO_LARGE, "too large\n"),
            };
            match serde_json::from_slice::<ShownPass>(&body) {
                Ok(p) if gate.show(&p) => reply(StatusCode::OK, "let in, to join\n"),
                Ok(_) => reply(StatusCode::FORBIDDEN, "not a pass of a team this relay serves\n"),
                Err(_) => reply(StatusCode::BAD_REQUEST, "not a pass\n"),
            }
        }
        _ => reply(StatusCode::NOT_FOUND, "not found\n"),
    }
}

// ---- The side of a team's computer ----

/// What a relay said to a team's member list.
#[derive(Debug, PartialEq)]
pub enum Introduced {
    /// It is Huddle's relay, serves the team, and lets in this many of its computers.
    Served(usize),
    /// It does not take member lists: not Huddle's relay (an iroh relay), which lets in any computer that reaches it.
    NotHuddle,
}

/// Sends the team's member list to its relay at `url`, signed by this computer (`key`), with the passes of the
/// team's live invites. An error starting with `RELAY_UNANSWERED` when it does not answer.
pub async fn introduce(url: &str, team: &TeamState, key: &iroh::SecretKey) -> Result<Introduced> {
    let mut v = serde_json::to_value(roster(team))?;
    v["relay_passes"] = serde_json::to_value(passes(team))?;
    let body = serde_json::to_vec(&v)?;
    let at = crate::util::now_ms();
    let sig = data_encoding::HEXLOWER.encode(&key.sign(&roster_signed(at, &body)).to_bytes());
    let signed = format!("{} {at} {sig}", key.public());
    let (status, text) = match request(url, Method::POST, ROSTER_PATH, body, Some(signed)).await {
        Ok(r) => r,
        Err(e) => bail!("{} {url} from this machine: {e:#}", crate::proto::RELAY_UNANSWERED),
    };
    match status {
        StatusCode::OK => {
            let n = serde_json::from_slice::<serde_json::Value>(&text)
                .ok()
                .and_then(|v| v.get("members")?.as_u64())
                .unwrap_or(0);
            Ok(Introduced::Served(n as usize))
        }
        StatusCode::NOT_FOUND | StatusCode::METHOD_NOT_ALLOWED => Ok(Introduced::NotHuddle),
        StatusCode::FORBIDDEN if text.starts_with(NOT_SERVED.as_bytes()) => bail!(not_served(url, team)),
        s => bail!("relay {url} refused the team's member list ({s}): {}", String::from_utf8_lossy(&text).trim()),
    }
}

/// What a person is told of a relay that does not serve their team.
pub fn not_served(url: &str, team: &TeamState) -> String {
    format!(
        "relay {url} does not serve this team: whoever runs it adds the team with `{}` (or HUDDLE_RELAY_TEAMS)",
        serve_line(&team_key(team), Some(url))
    )
}

/// Whether the relay at `url` is Huddle's own and, if so, whether it serves the team founded by `founder_entry`'s founder:
/// `None`, not Huddle's (an iroh relay, or no relay at all). It changes nothing at the relay: the list sent holds only the
/// founder's entry and is signed by a key made for this, which no relay takes a list from, but one that serves the founder
/// refuses the sender, and one that does not refuses the team.
pub async fn serves(url: &str, team: &TeamState) -> Result<Option<bool>> {
    let mut probe = roster(team);
    let founder = team.founder.to_string();
    probe.members.retain(|id, _| *id == founder);
    probe.admissions.retain(|id, _| *id == founder);
    match introduce(url, &probe, &iroh::SecretKey::generate()).await {
        Ok(Introduced::NotHuddle) => Ok(None),
        Ok(Introduced::Served(_)) => Ok(Some(true)),
        Err(e) => {
            let e = format!("{e:#}");
            if e.starts_with(crate::proto::RELAY_UNANSWERED) {
                bail!(e);
            }
            if e.contains("does not serve this team") {
                return Ok(Some(false));
            }
            if e.contains(NOT_SENT_BY_A_MEMBER) {
                return Ok(Some(true));
            }
            bail!(e)
        }
    }
}

/// Shows the relay at `url` this computer's pass for the invite whose hash is `invite_hash` (`team::hash` of the
/// secret in a link), before joining through it: true if it lets this computer in to join. A relay that is not
/// Huddle's, or does not answer, is not asked again: the join tries all the same.
pub async fn show_pass(url: &str, invite_hash: &str, key: &iroh::SecretKey) -> bool {
    let at = crate::util::now_ms();
    let k = pass_key(invite_hash);
    let p = ShownPass {
        key: k.public().to_string(),
        endpoint: key.public(),
        at,
        sig: data_encoding::HEXLOWER.encode(&k.sign(&pass_signed(&key.public(), at)).to_bytes()),
    };
    let Ok(body) = serde_json::to_vec(&p) else { return false };
    matches!(request(url, Method::POST, PASS_PATH, body, None).await, Ok((StatusCode::OK, _)))
}

/// The trust for a relay's certificate: this system's (a company's own certificate authority, installed on its
/// computers, is trusted).
pub fn trust() -> iroh_relay::tls::CaTlsConfig {
    iroh_relay::tls::CaTlsConfig::system()
}

/// Whether the relay at `url` is Huddle's own (which lets in only its teams' computers, so a test connection from a
/// computer outside the team is refused there), asked directly.
pub async fn is_huddle(url: &str) -> bool {
    matches!(request(url, Method::GET, "/", Vec::new(), None).await, Ok((StatusCode::OK, b)) if b.starts_with(b"Huddle relay"))
}

/// Whether the relay at `url` answered with a certificate this computer does not trust (it answered: not "nothing
/// there").
pub async fn untrusted_certificate(url: &str) -> bool {
    matches!(request(url, Method::GET, "/", Vec::new(), None).await, Err(e) if format!("{e:#}").contains("certificate"))
}

/// A request to the relay at `url`, directly: its status and (the start of) its body.
async fn request(
    url: &str,
    method: Method,
    path: &str,
    body: Vec<u8>,
    signed: Option<String>,
) -> Result<(StatusCode, Bytes)> {
    let url: iroh::RelayUrl = url.parse().map_err(|_| anyhow!("not a relay address"))?;
    let https = match url.scheme() {
        "https" => true,
        "http" => false,
        s => bail!("not a relay address (scheme {s})"),
    };
    let port = url.port_or_known_default().ok_or_else(|| anyhow!("no port"))?;
    let host = url.host_str().ok_or_else(|| anyhow!("no host"))?.trim_start_matches('[').trim_end_matches(']');
    let authority = match url.port() {
        Some(p) => format!("{}:{p}", url.host_str().unwrap_or_default()),
        None => url.host_str().unwrap_or_default().to_string(),
    };
    let tcp = tokio::time::timeout(Duration::from_secs(10), tokio::net::TcpStream::connect((host, port)))
        .await
        .map_err(|_| anyhow!("no answer in 10 s"))??;
    let mut req = Request::builder()
        .method(method)
        .uri(path)
        .header("Host", authority)
        .header("Content-Type", "application/json");
    if let Some(s) = signed {
        req = req.header(SIGNED_HEADER, s);
    }
    let req = req.body(Full::new(Bytes::from(body)))?;
    let exchange = async {
        if https {
            let config = trust().client_config(iroh_relay::tls::default_provider())?;
            let name = rustls::pki_types::ServerName::try_from(host.to_string())?;
            let tls = tokio_rustls::TlsConnector::from(Arc::new(config)).connect(name, tcp).await?;
            send(TokioIo::new(tls), req).await
        } else {
            send(TokioIo::new(tcp), req).await
        }
    };
    tokio::time::timeout(Duration::from_secs(20), exchange).await.map_err(|_| anyhow!("no answer in 20 s"))?
}

async fn send<I>(io: I, req: Request<Full<Bytes>>) -> Result<(StatusCode, Bytes)>
where
    I: hyper::rt::Read + hyper::rt::Write + Unpin + Send + 'static,
{
    let (mut sender, conn) = hyper::client::conn::http1::handshake(io).await?;
    tokio::spawn(conn);
    let res = sender.send_request(req).await?;
    let status = res.status();
    let body = Limited::new(res.into_body(), 64 * 1024).collect().await.map_err(|e| anyhow!("{e}"))?.to_bytes();
    Ok((status, body))
}

// ---- `huddle relay serve` ----

/// How `huddle relay serve` is set up (flags, or the environment in a container).
pub struct Serve {
    pub listen: SocketAddr,
    pub teams: Vec<String>,
    pub tls_cert: Option<std::path::PathBuf>,
    pub tls_key: Option<std::path::PathBuf>,
    pub quic_port: u16,
    pub max_clients: usize,
    pub rate: Option<u32>,
}

/// The ids of the founding computers in `teams` (separated by commas or spaces).
pub fn founders(teams: &[String]) -> Result<Vec<EndpointId>> {
    let mut out = Vec::new();
    for t in teams.iter().flat_map(|t| t.split([',', ' ', '\n'])).map(str::trim).filter(|t| !t.is_empty()) {
        out.push(t.parse().map_err(|_| anyhow!("not a team key: {t} (`huddle relay key` shows a team's)"))?);
    }
    Ok(out)
}

/// A TLS configuration from a certificate chain and its key, PEM files (a company's own, or one from its certificate
/// authority). Either may also be the PEM text itself, as a container gets a secret in a variable (`HUDDLE_RELAY_TLS_CERT`
/// from a secret store), so that no file holds the key.
pub fn tls_config(cert: &std::path::Path, key: &std::path::Path) -> Result<Arc<rustls::ServerConfig>> {
    use rustls::pki_types::{CertificateDer, PrivateKeyDer, pem::PemObject};
    let certs: Vec<CertificateDer<'static>> = match pem_text(cert) {
        Some(t) => CertificateDer::pem_slice_iter(t.as_bytes()).collect::<Result<_, _>>(),
        None => CertificateDer::pem_file_iter(cert)
            .map_err(|e| anyhow!("couldn't read {}: {e}", cert.display()))?
            .collect::<Result<_, _>>(),
    }
    .map_err(|e| anyhow!("couldn't read the certificate {}: {e}", shown(cert)))?;
    if certs.is_empty() {
        bail!("no certificate in {}", shown(cert));
    }
    let key = match pem_text(key) {
        Some(t) => PrivateKeyDer::from_pem_slice(t.as_bytes()),
        None => PrivateKeyDer::from_pem_file(key),
    }
    .map_err(|e| anyhow!("couldn't read the key {}: {e}", shown(key)))?;
    let c = rustls::ServerConfig::builder_with_provider(iroh_relay::tls::default_provider())
        .with_safe_default_protocol_versions()?
        .with_no_client_auth()
        .with_single_cert(certs, key)?;
    Ok(Arc::new(c))
}

/// The PEM text `p` holds in place of a file's name, if it does.
fn pem_text(p: &std::path::Path) -> Option<&str> {
    p.to_str().filter(|t| t.trim_start().starts_with("-----BEGIN "))
}

/// How a certificate or key is named in a message: its file, never the PEM text (a key).
fn shown(p: &std::path::Path) -> String {
    match pem_text(p) {
        Some(_) => "(PEM text from the environment)".into(),
        None => p.display().to_string(),
    }
}

/// Runs the relay alone, until stopped: no team files, no agent hooks, nothing of this computer's Huddle.
pub async fn serve(s: Serve) -> Result<()> {
    let founders = founders(&s.teams)?;
    if founders.is_empty() {
        bail!(
            "say which teams this relay serves: --team KEY (or HUDDLE_RELAY_TEAMS), one per team; `{} relay key` on a \
             computer of the team shows its key",
            crate::CLI
        );
    }
    let tls = match (&s.tls_cert, &s.tls_key) {
        (Some(c), Some(k)) => Some(tls_config(c, k)?),
        (None, None) => None,
        _ => bail!("TLS needs both --tls-cert and --tls-key"),
    };
    let quic = tls.as_ref().map(|_| SocketAddr::new(s.listen.ip(), s.quic_port));
    let gate = Gate::new(founders.iter().copied(), s.max_clients);
    let o = Options { listen: s.listen, tls: tls.clone(), quic, max_clients: s.max_clients, rate: s.rate };
    let running = start(gate, o).await?;
    log(&format!(
        "Huddle relay on {} ({}), for {} team{}: {}",
        running.addr,
        if tls.is_some() { "https" } else { "http, no TLS" },
        founders.len(),
        if founders.len() == 1 { "" } else { "s" },
        founders.iter().map(|f| f.fmt_short().to_string()).collect::<Vec<_>>().join(", ")
    ));
    match running.quic {
        Some(q) => log(&format!("address discovery on UDP {q}")),
        None => log("no address discovery (it needs TLS): computers do not learn their outside address from it"),
    }
    log(&format!("health check: GET /healthz; at most {} computers at once", s.max_clients));
    shutdown_signal().await;
    log("stopping");
    running.stop().await;
    Ok(())
}

async fn shutdown_signal() {
    #[cfg(unix)]
    {
        use tokio::signal::unix::{SignalKind, signal};
        let Ok(mut term) = signal(SignalKind::terminate()) else {
            let _ = tokio::signal::ctrl_c().await;
            return;
        };
        tokio::select! {
            _ = term.recv() => {}
            _ = tokio::signal::ctrl_c() => {}
        }
    }
    #[cfg(not(unix))]
    let _ = tokio::signal::ctrl_c().await;
}

#[cfg(test)]
mod tests {
    use super::*;
    use iroh::{Endpoint, RelayMap, RelayMode, SecretKey, endpoint::presets};

    fn team(founder: &SecretKey) -> TeamState {
        TeamState::found("vibes", "alex", "mbp", founder)
    }

    async fn endpoint(key: &SecretKey, url: &str) -> Endpoint {
        let url: iroh::RelayUrl = url.parse().unwrap();
        Endpoint::builder(presets::Minimal)
            .secret_key(key.clone())
            .relay_mode(RelayMode::Custom(RelayMap::from(url)))
            .clear_ip_transports()
            .alpns(vec![b"t".to_vec()])
            .bind()
            .await
            .unwrap()
    }

    async fn online(e: &Endpoint) -> bool {
        tokio::time::timeout(Duration::from_secs(5), e.online()).await.is_ok()
    }

    async fn relay(gate: Gate) -> (Running, String) {
        let o = Options {
            listen: (std::net::Ipv4Addr::LOCALHOST, 0).into(),
            tls: None,
            quic: None,
            max_clients: 10,
            rate: None,
        };
        let r = start(gate, o).await.unwrap();
        let url = format!("http://{}", r.addr);
        (r, url)
    }

    #[test]
    fn a_member_list_keeps_nothing_but_who_is_in_the_team() {
        let a = SecretKey::generate();
        let mut t = team(&a);
        t.invite(&a, "s3cret", 24, None);
        let r = roster(&t);
        assert!(r.invites.is_empty() && r.link.is_none() && r.link_secret().is_none());
        assert_eq!(r.members, t.members);
        assert!(TeamState::verified(&r).is_ok());
    }

    #[test]
    fn only_a_served_teams_signed_list_is_taken_and_no_one_can_add_to_it() {
        let (a, b, x) = (SecretKey::generate(), SecretKey::generate(), SecretKey::generate());
        let mut t = team(&a);
        t.put_member(&a, b.public(), "bo", "desk", true);
        let gate = Gate::new([a.public()], 10);
        assert_eq!(gate.take(&team(&x), &x.public(), &[]), Err(Refused::NotServed));
        // Sent by a computer outside the list: not taken, even as the first.
        assert_eq!(gate.take(&t, &x.public(), &[]), Err(Refused::NotAMember));
        assert_eq!(gate.take(&t, &b.public(), &[]), Ok(2));
        assert!(gate.lets_in(&a.public()) && gate.lets_in(&b.public()) && !gate.lets_in(&x.public()));
        // An outsider signs itself in: the entry does not trace back to the team, and is not taken.
        let mut forged = t.clone();
        forged.put_member(&x, x.public(), "eve", "box", true);
        assert_eq!(gate.take(&forged, &a.public(), &[]), Ok(2));
        assert!(!gate.lets_in(&x.public()));
        // An older list (before b was taken out) does not bring b back.
        let before = t.clone();
        t.put_member(&a, b.public(), "bo", "desk", false);
        assert_eq!(gate.take(&t, &a.public(), &[]), Ok(1));
        assert_eq!(gate.take(&before, &a.public(), &[]), Ok(1));
        assert!(!gate.lets_in(&b.public()));
    }

    /// A computer taken out still holds its key, and the team state still counts it as admitted, so it can sign
    /// entries: here it signs a new key of its own in. The relay takes no list from it.
    #[test]
    fn a_computer_taken_out_cannot_sign_itself_back_onto_the_relay() {
        let (a, b, r, k) = (SecretKey::generate(), SecretKey::generate(), SecretKey::generate(), SecretKey::generate());
        let mut t = team(&a);
        t.put_member(&a, b.public(), "bo", "desk", true);
        t.put_member(&a, r.public(), "rex", "old", true);
        let old = t.clone();
        t.put_member(&a, r.public(), "rex", "old", false);
        let mut forged = t.clone();
        forged.put_member(&r, k.public(), "rex2", "new", true);
        let gate = Gate::new([a.public()], 10);
        assert_eq!(gate.take(&t, &b.public(), &[]), Ok(2));
        assert_eq!(gate.take(&forged, &r.public(), &[]), Err(Refused::NotAMember));
        assert_eq!(gate.take(&forged, &k.public(), &[]), Err(Refused::NotAMember));
        assert!(!gate.lets_in(&k.public()) && !gate.lets_in(&r.public()));
        // After the relay starts again it knows nobody: the one taken out sends first, from an older list in which
        // it was still in, with its new key. The next list from a teammate makes the team again from that one.
        let gate = Gate::new([a.public()], 10);
        let mut early = old.clone();
        early.put_member(&r, k.public(), "rex2", "new", true);
        assert_eq!(gate.take(&early, &r.public(), &[]), Ok(4));
        assert!(gate.lets_in(&k.public()));
        assert_eq!(gate.take(&t, &b.public(), &[]), Ok(2));
        assert!(!gate.lets_in(&k.public()) && !gate.lets_in(&r.public()) && gate.lets_in(&b.public()));
        assert_eq!(gate.take(&early, &r.public(), &[]), Err(Refused::NotAMember));
        // A computer leaving sends the list that says so: taken.
        let mut left = t.clone();
        left.put_member(&b, b.public(), "bo", "desk", false);
        assert_eq!(gate.take(&left, &b.public(), &[]), Ok(1));
        assert!(!gate.lets_in(&b.public()));
    }

    /// The relay end to end: two computers of the team get online through it and reach each other; an outsider does
    /// not get online; one taken out of the team is dropped at once and is not let back in.
    #[tokio::test]
    async fn the_relay_lets_in_the_teams_computers_only_and_drops_one_taken_out() {
        let (a, b, x) = (SecretKey::generate(), SecretKey::generate(), SecretKey::generate());
        let mut t = team(&a);
        t.put_member(&a, b.public(), "bo", "desk", true);
        let gate = Gate::new([a.public()], 10);
        let (r, url) = relay(gate.clone()).await;
        // No list yet: nobody gets in, not even the founder.
        let early = endpoint(&a, &url).await;
        assert!(!online(&early).await);
        early.close().await;
        assert_eq!(introduce(&url, &t, &b).await.unwrap(), Introduced::Served(2));
        let ea = endpoint(&a, &url).await;
        let eb = endpoint(&b, &url).await;
        let ex = endpoint(&x, &url).await;
        assert!(online(&ea).await && online(&eb).await);
        assert!(!online(&ex).await);
        // a reaches b through the relay alone (no IP transports).
        let eb2 = eb.clone();
        tokio::spawn(async move {
            if let Some(i) = eb2.accept().await
                && let Ok(c) = i.await
                && let Ok((mut s, mut rx)) = c.accept_bi().await
            {
                let d = rx.read_to_end(1024).await.unwrap();
                s.write_all(&d).await.unwrap();
                s.finish().unwrap();
                c.closed().await;
            }
        });
        let to = iroh::EndpointAddr::new(b.public()).with_relay_url(url.parse().unwrap());
        let c = ea.connect(to, b"t").await.unwrap();
        let (mut s, mut rx) = c.open_bi().await.unwrap();
        s.write_all(b"hello").await.unwrap();
        s.finish().unwrap();
        assert_eq!(rx.read_to_end(1024).await.unwrap(), b"hello");
        // b is taken out: dropped at once, and not let back in.
        assert!(gate.is_connected(&b.public()));
        t.put_member(&a, b.public(), "bo", "desk", false);
        assert_eq!(introduce(&url, &t, &a).await.unwrap(), Introduced::Served(1));
        tokio::time::sleep(Duration::from_millis(500)).await;
        assert!(!gate.is_connected(&b.public()));
        let eb = endpoint(&b, &url).await;
        assert!(!online(&eb).await);
        assert!(gate.is_connected(&a.public()));
        r.stop().await;
    }

    #[test]
    fn a_certificate_and_key_are_taken_as_files_or_as_pem_text_and_the_key_is_never_shown() {
        let k = rcgen::generate_simple_self_signed(vec!["relay.example.com".into()]).unwrap();
        let (cert, key) = (k.cert.pem(), k.signing_key.serialize_pem());
        let dir = tempfile_dir();
        let (cf, kf) = (dir.join("cert.pem"), dir.join("key.pem"));
        std::fs::write(&cf, &cert).unwrap();
        std::fs::write(&kf, &key).unwrap();
        let p = |s: &str| std::path::PathBuf::from(s);
        // Files, PEM text (a container's secret in a variable), and one of each.
        tls_config(&cf, &kf).unwrap();
        tls_config(&p(&cert), &p(&key)).unwrap();
        tls_config(&cf, &p(&key)).unwrap();
        // A key that is not one: the message names where it came from, never what it holds.
        let broken = key.replace("-----END PRIVATE KEY-----", "-----END PRIVATE KEX-----");
        let secret = key.lines().nth(1).unwrap();
        let e = tls_config(&p(&cert), &p(&broken)).unwrap_err().to_string();
        assert!(e.contains("PEM text from the environment") && !e.contains(secret), "{e}");
        let e = tls_config(&p(&key), &p(&key)).unwrap_err().to_string();
        assert!(e.contains("no certificate") && !e.contains("BEGIN"), "{e}");
    }

    #[tokio::test]
    async fn a_relay_says_which_team_it_does_not_serve_and_answers_its_health_check() {
        let (a, x) = (SecretKey::generate(), SecretKey::generate());
        let (r, url) = relay(Gate::new([a.public()], 10)).await;
        let e = introduce(&url, &team(&x), &x).await.unwrap_err().to_string();
        assert!(e.contains("does not serve this team") && e.contains(&x.public().to_string()), "{e}");
        let (status, body) = get(&url, "/healthz").await;
        assert_eq!((status, body.as_str()), (200, "ok\n"));
        r.stop().await;
        let e = introduce("http://127.0.0.1:9", &team(&a), &a).await.unwrap_err().to_string();
        assert!(e.starts_with(crate::proto::RELAY_UNANSWERED), "{e}");
    }

    /// The page's test of a relay: it tells one that serves the team from one that does not, and leaves nothing there.
    #[tokio::test]
    async fn a_test_says_whether_the_relay_serves_the_team_and_changes_nothing() {
        let (a, x) = (iroh::SecretKey::generate(), iroh::SecretKey::generate());
        let gate = Gate::new([a.public()], 10);
        let o = Options { listen: "127.0.0.1:0".parse().unwrap(), tls: None, quic: None, max_clients: 10, rate: None };
        let r = start(gate.clone(), o).await.unwrap();
        let url = format!("http://{}", r.addr);
        let ours = TeamState::found("acme", "alice", "mbp", &a);
        assert_eq!(serves(&url, &ours).await.unwrap(), Some(true));
        assert!(!gate.lets_in(&a.public()), "a test leaves no list");
        gate.take(&ours, &a.public(), &[]).unwrap();
        assert_eq!(serves(&url, &ours).await.unwrap(), Some(true), "and with the team there already");
        assert!(gate.lets_in(&a.public()));
        assert_eq!(serves(&url, &TeamState::found("other", "x", "pc", &x)).await.unwrap(), Some(false));
        r.stop().await;
        let e = serves(&url, &ours).await.unwrap_err().to_string();
        assert!(e.starts_with(crate::proto::RELAY_UNANSWERED), "{e}");
    }

    /// A list sent without a signature, with one by another computer, an old one, or by a computer outside it, is
    /// refused; signed by a computer of the team, taken.
    #[tokio::test]
    async fn a_member_list_is_taken_only_signed_by_a_computer_of_the_team() {
        let (a, x) = (SecretKey::generate(), SecretKey::generate());
        let (r, url) = relay(Gate::new([a.public()], 10)).await;
        let t = team(&a);
        let body = serde_json::to_vec(&roster(&t)).unwrap();
        let now = crate::util::now_ms();
        let sign = |k: &SecretKey, at: i64, body: &[u8]| {
            let sig = data_encoding::HEXLOWER.encode(&k.sign(&roster_signed(at, body)).to_bytes());
            format!("{} {at} {sig}", k.public())
        };
        let post = |signed: Option<String>| request(&url, Method::POST, ROSTER_PATH, body.clone(), signed);
        let refused = |r: Result<(StatusCode, Bytes)>| {
            let (s, b) = r.unwrap();
            s == StatusCode::FORBIDDEN && b.starts_with(NOT_SENT_BY_A_MEMBER.as_bytes())
        };
        assert!(refused(post(None).await));
        assert!(refused(post(Some(sign(&a, now, b"something else"))).await));
        assert!(refused(post(Some(sign(&a, now - 2 * SKEW_MS, &body))).await));
        let forged = sign(&a, now, &body).replacen(&a.public().to_string(), &x.public().to_string(), 1);
        assert!(refused(post(Some(forged)).await));
        assert!(refused(post(Some(sign(&x, now, &body))).await));
        assert_eq!(post(Some(sign(&a, now, &body))).await.unwrap().0, StatusCode::OK);
        r.stop().await;
    }

    /// A computer with only the team's link joins through the relay: it shows the pass of the link's invite and is
    /// let in for a while; a made-up pass, or one of an invite already used or of another team, is not taken.
    #[tokio::test]
    async fn a_joiner_with_only_a_link_gets_on_the_relay_by_its_invites_pass() {
        let (a, j, x) = (SecretKey::generate(), SecretKey::generate(), SecretKey::generate());
        let mut t = team(&a);
        t.invite(&a, "s3cret", 24, None);
        t.invite(&a, "used", 24, None);
        t.redeem(&a, "used", "xy", x.public(), None, false).unwrap();
        let gate = Gate::new([a.public()], 10);
        let (r, url) = relay(gate.clone()).await;
        // Before the team's list (and its passes) reached the relay, no pass is taken.
        assert!(!show_pass(&url, &crate::team::hash("s3cret"), &j).await);
        assert_eq!(introduce(&url, &t, &a).await.unwrap(), Introduced::Served(1));
        assert!(!show_pass(&url, &crate::team::hash("made up"), &x).await);
        assert!(!show_pass(&url, &crate::team::hash("used"), &x).await);
        let ex = endpoint(&x, &url).await;
        assert!(!online(&ex).await);
        assert!(show_pass(&url, &crate::team::hash("s3cret"), &j).await);
        let ej = endpoint(&j, &url).await;
        assert!(online(&ej).await, "the joiner gets on the relay");
        assert!(gate.lets_in(&j.public()) && !gate.lets_in(&x.public()));
        // The team's link, which anyone joining with it holds, has a pass too.
        let link = t.link_secret().unwrap();
        assert!(show_pass(&url, &crate::team::hash(link), &x).await);
        r.stop().await;
    }

    async fn get(url: &str, path: &str) -> (u16, String) {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let addr = url.trim_start_matches("http://");
        let mut s = tokio::net::TcpStream::connect(addr).await.unwrap();
        s.write_all(format!("GET {path} HTTP/1.1\r\nHost: {addr}\r\nConnection: close\r\n\r\n").as_bytes())
            .await
            .unwrap();
        let mut out = String::new();
        s.read_to_string(&mut out).await.unwrap();
        let status = out[9..12].parse().unwrap();
        (status, out.split("\r\n\r\n").nth(1).unwrap_or_default().to_string())
    }

    /// What a relay with TLS and address discovery (QUIC, over UDP) gives two computers that a plain http relay does
    /// not: run by hand (`cargo test measure_relay_tls_and_udp -- --ignored --nocapture`), it prints, for each kind of
    /// relay, what each computer learnt of its own outside address and how long a connection dialed through the
    /// relay took to answer and to go direct. Needs `openssl` for a throwaway certificate.
    #[tokio::test]
    #[ignore]
    async fn measure_relay_tls_and_udp() {
        use iroh::endpoint::presets;
        use iroh_relay::{RelayConfig, RelayQuicConfig, tls::CaTlsConfig};
        let dir = tempfile_dir();
        // A throwaway authority, and a certificate for localhost from it (as a company's own would be).
        let (ca, ca_key) = (dir.join("ca.pem"), dir.join("ca-key.pem"));
        let (cert, key, csr) = (dir.join("cert.pem"), dir.join("key.pem"), dir.join("req.pem"));
        let ext = dir.join("ext.cnf");
        std::fs::write(&ext, "subjectAltName=DNS:localhost\nbasicConstraints=CA:FALSE\n").unwrap();
        let ec = ["-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes"];
        let run = |args: Vec<&std::ffi::OsStr>| {
            assert!(std::process::Command::new("openssl").args(args).output().unwrap().status.success());
        };
        let os = |s: &'static str| std::ffi::OsStr::new(s);
        let mut a = vec![os("req"), os("-x509"), os("-days"), os("1"), os("-subj"), os("/CN=test authority")];
        a.extend(ec.iter().map(|s| os(s)));
        a.extend([os("-keyout"), ca_key.as_os_str(), os("-out"), ca.as_os_str()]);
        run(a);
        let mut a = vec![os("req"), os("-new"), os("-subj"), os("/CN=localhost")];
        a.extend(ec.iter().map(|s| os(s)));
        a.extend([os("-keyout"), key.as_os_str(), os("-out"), csr.as_os_str()]);
        run(a);
        run(vec![
            os("x509"),
            os("-req"),
            os("-in"),
            csr.as_os_str(),
            os("-CA"),
            ca.as_os_str(),
            os("-CAkey"),
            ca_key.as_os_str(),
            os("-CAcreateserial"),
            os("-days"),
            os("1"),
            os("-extfile"),
            ext.as_os_str(),
            os("-out"),
            cert.as_os_str(),
        ]);
        let der = std::fs::read_to_string(&ca).unwrap();
        let root: rustls::pki_types::CertificateDer<'static> =
            rustls::pki_types::pem::PemObject::from_pem_slice(der.as_bytes()).unwrap();
        for tls in [false, true] {
            let (a, b) = (SecretKey::generate(), SecretKey::generate());
            let gate = Gate::new([a.public()], 10);
            let mut t = team(&a);
            t.put_member(&a, b.public(), "bo", "desk", true);
            gate.take(&t, &a.public(), &[]).unwrap();
            let udp = std::net::UdpSocket::bind("127.0.0.1:0").unwrap();
            let quic_port = udp.local_addr().unwrap().port();
            drop(udp);
            let o = Options {
                listen: (std::net::Ipv4Addr::LOCALHOST, 0).into(),
                tls: tls.then(|| tls_config(&cert, &key).unwrap()),
                quic: tls.then(|| (std::net::Ipv4Addr::LOCALHOST, quic_port).into()),
                max_clients: 10,
                rate: None,
            };
            let r = start(gate, o).await.unwrap();
            let url: iroh::RelayUrl =
                format!("{}://localhost:{}", if tls { "https" } else { "http" }, r.addr.port()).parse().unwrap();
            let map = RelayMap::from(RelayConfig::new(url.clone(), Some(RelayQuicConfig::new(quic_port))));
            let ep = |k: &SecretKey| {
                Endpoint::builder(presets::Minimal)
                    .secret_key(k.clone())
                    .relay_mode(RelayMode::Custom(map.clone()))
                    .ca_tls_config(CaTlsConfig::custom_roots([root.clone()]))
                    .alpns(vec![b"t".to_vec()])
                    .bind()
            };
            let (ea, eb) = (ep(&a).await.unwrap(), ep(&b).await.unwrap());
            assert!(online(&ea).await && online(&eb).await);
            // Address discovery answers each computer over QUIC: the relay counts the connections.
            tokio::time::sleep(Duration::from_secs(3)).await;
            let qad = r.quic_server.as_ref().map(|q| q.metrics().server.qad_connections.get());
            let eb2 = eb.clone();
            tokio::spawn(async move {
                if let Some(i) = eb2.accept().await
                    && let Ok(c) = i.await
                    && let Ok((mut s, mut rx)) = c.accept_bi().await
                {
                    let d = rx.read_to_end(64).await.unwrap();
                    s.write_all(&d).await.unwrap();
                    s.finish().unwrap();
                    c.closed().await;
                }
            });
            let start_at = std::time::Instant::now();
            let c = ea.connect(iroh::EndpointAddr::new(b.public()).with_relay_url(url.clone()), b"t").await.unwrap();
            let (mut s, mut rx) = c.open_bi().await.unwrap();
            s.write_all(b"x").await.unwrap();
            s.finish().unwrap();
            rx.read_to_end(64).await.unwrap();
            let answered = start_at.elapsed();
            let mut direct = None;
            while start_at.elapsed() < Duration::from_secs(15) {
                if c.paths().iter().any(|p| p.is_selected() && !p.is_relay()) {
                    direct = Some(start_at.elapsed());
                    break;
                }
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
            println!(
                "relay {}: address discovery connections answered: {qad:?}; answered through the relay in {answered:?}; \
                 direct after {direct:?}; own addresses known: {:?}",
                if tls { "https + QUIC address discovery" } else { "plain http, no address discovery" },
                ea.addr().ip_addrs().collect::<Vec<_>>(),
            );
            ea.close().await;
            eb.close().await;
            r.stop().await;
        }
        let _ = std::fs::remove_dir_all(dir);
    }

    /// What a relay server carries: run by hand against `huddle relay serve --team <the id this prints>` with
    /// HUDDLE_MEASURE_RELAY=URL HUDDLE_MEASURE_PID=PID [HUDDLE_MEASURE_N=100] [HUDDLE_MEASURE_PAIRS=10]
    /// [HUDDLE_MEASURE_SECS=10] (`cargo test measure_relay_load -- --ignored --nocapture`). It connects N computers of
    /// one team through the relay alone, then has PAIRS of them send to each other as fast as they can, and prints
    /// the relay's memory and processor time at each step.
    #[tokio::test(flavor = "multi_thread")]
    #[ignore]
    async fn measure_relay_load() {
        let founder = SecretKey::from_bytes(&[7u8; 32]);
        println!("team key: {}", founder.public());
        let Ok(url) = std::env::var("HUDDLE_MEASURE_RELAY") else { return };
        let pid: u32 = std::env::var("HUDDLE_MEASURE_PID").unwrap().parse().unwrap();
        let num = |k: &str, d: usize| std::env::var(k).ok().and_then(|v| v.parse().ok()).unwrap_or(d);
        let (n, pairs, secs) =
            (num("HUDDLE_MEASURE_N", 100), num("HUDDLE_MEASURE_PAIRS", 10), num("HUDDLE_MEASURE_SECS", 10));
        let stat = || {
            let status = std::fs::read_to_string(format!("/proc/{pid}/status")).unwrap();
            let rss = status.lines().find(|l| l.starts_with("VmRSS")).unwrap().to_string();
            let st = std::fs::read_to_string(format!("/proc/{pid}/stat")).unwrap();
            let f: Vec<&str> = st.rsplit(')').next().unwrap().split_whitespace().collect();
            let ticks: u64 = f[11].parse::<u64>().unwrap() + f[12].parse::<u64>().unwrap();
            (rss.split_whitespace().nth(1).unwrap().parse::<u64>().unwrap(), ticks)
        };
        let (rss, t0) = stat();
        println!("relay alone: {rss} kB resident");
        let keys: Vec<SecretKey> =
            std::iter::once(founder.clone()).chain((1..n).map(|_| SecretKey::generate())).collect();
        let mut t = team(&founder);
        for (i, k) in keys.iter().enumerate().skip(1) {
            t.put_member(&founder, k.public(), &format!("p{i}"), "m", true);
        }
        println!("member list: {:?}", introduce(&url, &t, &founder).await.unwrap());
        let mut eps = Vec::new();
        for k in &keys {
            eps.push(endpoint(k, &url).await);
        }
        let mut on = 0;
        for e in &eps {
            on += usize::from(tokio::time::timeout(Duration::from_secs(30), e.online()).await.is_ok());
        }
        tokio::time::sleep(Duration::from_secs(3)).await;
        let (rss, t1) = stat();
        println!(
            "{on} of {n} computers on it, idle: {rss} kB resident; {} ms processor time to connect them",
            (t1 - t0) * 10
        );
        for e in eps.iter().skip(1).step_by(2).take(pairs) {
            let e = e.clone();
            tokio::spawn(async move {
                while let Some(i) = e.accept().await {
                    let Ok(c) = i.await else { continue };
                    tokio::spawn(async move {
                        while let Ok(mut rx) = c.accept_uni().await {
                            while let Ok(Some(_)) = rx.read_chunk(1 << 16).await {}
                        }
                    });
                }
            });
        }
        let moved = Arc::new(std::sync::atomic::AtomicU64::new(0));
        let (_, t2) = stat();
        let started = std::time::Instant::now();
        let mut tasks = Vec::new();
        for i in 0..pairs {
            let (a, b) = (eps[2 * i].clone(), keys[2 * i + 1].public());
            let to = iroh::EndpointAddr::new(b).with_relay_url(url.parse().unwrap());
            let moved = moved.clone();
            tasks.push(tokio::spawn(async move {
                let c = a.connect(to, b"t").await.unwrap();
                let mut s = c.open_uni().await.unwrap();
                let chunk = vec![1u8; 1 << 16];
                let end = std::time::Instant::now() + Duration::from_secs(secs as u64);
                while std::time::Instant::now() < end {
                    if s.write_all(&chunk).await.is_err() {
                        break;
                    }
                    moved.fetch_add(chunk.len() as u64, std::sync::atomic::Ordering::Relaxed);
                }
            }));
        }
        let mut peak = 0;
        while started.elapsed() < Duration::from_secs(secs as u64) {
            peak = peak.max(stat().0);
            tokio::time::sleep(Duration::from_millis(200)).await;
        }
        for t in tasks {
            let _ = t.await;
        }
        let (rss, t3) = stat();
        let mb = moved.load(std::sync::atomic::Ordering::Relaxed) as f64 / 1e6;
        let cpu = (t3 - t2) as f64 / 100.0;
        println!(
            "{pairs} pairs sending for {secs} s: {mb:.0} MB written by senders ({:.1} MB/s), relay {cpu:.1} s of \
             processor time ({:.2} s per 100 MB), peak {peak} kB resident, {rss} kB after",
            mb / secs as f64,
            cpu * 100.0 / mb.max(1.0)
        );
        for e in eps {
            e.close().await;
        }
    }

    fn tempfile_dir() -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("huddle-relay-measure-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn team_keys_are_founders_ids_and_anything_else_is_refused() {
        let a = SecretKey::generate();
        let keys = vec![format!("{}, ", a.public())];
        assert_eq!(founders(&keys).unwrap(), vec![a.public()]);
        assert!(founders(&["nope".into()]).is_err());
    }
}
