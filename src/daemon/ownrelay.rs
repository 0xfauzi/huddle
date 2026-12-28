//! The team's relay on this computer ("one of our computers", `huddle relay host`), and what every computer of a team
//! does for the team's relay: send it the team's member list, so that Huddle's own relay knows whom to let in (see
//! `crate::relay`, and DESIGN.md, "Huddle's own relay").

use super::{Daemon, confirm::ConfirmText, log};
use crate::locks::Mutex;
use crate::{
    CLI,
    net::{self, Wire},
    paths,
    proto::{LiveActed, RelayChoice, RelaySet},
    relay::{self, Introduced},
    team::TeamState,
};
use anyhow::{Result, anyhow, bail};
use iroh::EndpointId;
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    net::{IpAddr, Ipv4Addr, SocketAddr},
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::sync::{Notify, oneshot};

/// How long teammates get to answer whether they reached the relay (a choice: a relay check takes up to 20 s).
const TEAMMATES_WAIT: Duration = Duration::from_secs(30);
/// How often the member list goes to the team's relay while this computer is on it; while it is not (a relay that
/// started again knows nobody until a list comes), after 2 s, doubling up to 15 s, so that a relay that comes back
/// lets the team in within about that long (one small request each time). Choices.
const SEND_ON: Duration = Duration::from_secs(300);
const SEND_OFF_FIRST: Duration = Duration::from_secs(2);
const SEND_OFF_MOST: Duration = Duration::from_secs(15);
/// A teammate may ask this computer to test a relay at most this often (a choice).
const ASK_EVERY: Duration = Duration::from_secs(10);

/// Where a teammate's answer goes: whether it reached the relay, and why not.
type Answer = oneshot::Sender<(bool, String)>;

#[derive(Default)]
pub(super) struct Own {
    /// The relay running here, if any.
    running: tokio::sync::Mutex<Option<relay::Running>>,
    /// Its gate, given the team's member list whenever it changes.
    gate: Mutex<Option<relay::Gate>>,
    /// Woken when the team's member list changes, to send it to the team's relay.
    changed: Notify,
    /// Teammates' answers to "can you reach this relay", by teammate and address.
    answers: Mutex<HashMap<(EndpointId, String), Answer>>,
    /// When each teammate last asked this computer to test a relay.
    asked: Mutex<HashMap<EndpointId, Instant>>,
}

/// That this computer serves the team's relay, kept across restarts (`own-relay.json` in the state folder).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
struct Setting {
    port: u16,
    address: String,
}

fn setting_path() -> std::path::PathBuf {
    paths::home().join("own-relay.json")
}

fn setting() -> Option<Setting> {
    serde_json::from_str(&std::fs::read_to_string(setting_path()).ok()?).ok()
}

/// The address teammates reach a relay on this computer at.
fn url(address: &str, port: u16) -> String {
    match address.parse::<IpAddr>() {
        Ok(IpAddr::V6(v6)) => format!("http://[{v6}]:{port}"),
        _ => format!("http://{address}:{port}"),
    }
}

/// The address a person typed for this computer, and its port: `192.168.1.20`, `studio.local:3340`, `fd00::2`.
fn address_port(typed: &str) -> Result<(String, u16)> {
    let t = typed.trim().trim_start_matches("http://").trim_end_matches('/');
    let (host, port) = if t.parse::<std::net::Ipv6Addr>().is_ok() {
        (t.to_string(), relay::DEFAULT_PORT)
    } else if let Ok(a) = t.parse::<SocketAddr>() {
        (a.ip().to_string(), a.port())
    } else {
        match t.rsplit_once(':') {
            Some((h, p)) => (h.to_string(), p.parse().map_err(|_| anyhow!("{typed} is not an address."))?),
            None => (t.to_string(), relay::DEFAULT_PORT),
        }
    };
    let plain = |c: char| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | ':');
    if host.is_empty() || port == 0 || !host.chars().all(plain) {
        bail!(
            "{typed} is not an address teammates could reach this computer at: a name or a number such as 192.168.1.20."
        );
    }
    Ok((host, port))
}

/// An address of this computer teammates may reach: a private one (the same network, a VPN) before any other, never
/// one only this computer reaches.
fn guess(addrs: &[SocketAddr]) -> Option<String> {
    let usable = |ip: &IpAddr| !ip.is_loopback() && !ip.is_unspecified() && !ip.is_multicast();
    let private = |ip: &IpAddr| match ip {
        IpAddr::V4(v4) => v4.is_private(),
        IpAddr::V6(v6) => (v6.segments()[0] & 0xfe00) == 0xfc00,
    };
    let mut ips: Vec<IpAddr> = addrs.iter().map(|a| a.ip()).filter(usable).collect();
    // IPv4 first, then private first; link-local IPv6 addresses need an interface name, which a URL can't carry well.
    ips.retain(|ip| !matches!(ip, IpAddr::V6(v6) if (v6.segments()[0] & 0xffc0) == 0xfe80));
    ips.sort_by_key(|ip| (ip.is_ipv6(), !private(ip)));
    ips.first().map(|ip| ip.to_string())
}

/// One address of this computer, for the page: `kind` is "network" (a private address: the same network), "vpn" (a
/// VPN's interface or its range), "public", or "name" (a name typed before).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub(super) struct Address {
    pub address: String,
    pub kind: &'static str,
    pub interface: Option<String>,
}

/// What reaching this address takes. Interface names of the common VPNs (WireGuard, Tailscale, ZeroTier, OpenVPN and
/// the system's tunnels) and the shared range Tailscale uses (100.64.0.0/10) say "vpn"; "only-here" is never offered.
fn kind_of(ip: &IpAddr, interface: &str) -> &'static str {
    let tunnel =
        ["tun", "utun", "wg", "tailscale", "zt", "ppp", "ipsec", "tap"].iter().any(|p| interface.starts_with(p));
    match ip {
        _ if ip.is_loopback() || ip.is_unspecified() || ip.is_multicast() => "only-here",
        IpAddr::V4(v4) if v4.is_link_local() => "only-here",
        IpAddr::V6(v6) if (v6.segments()[0] & 0xffc0) == 0xfe80 => "only-here",
        // container and virtual machine bridges on this computer reach only this computer
        _ if ["docker", "br-", "veth", "virbr", "vmnet", "vboxnet", "lxc", "cni", "podman"]
            .iter()
            .any(|p| interface.starts_with(p)) =>
        {
            "only-here"
        }
        _ if tunnel => "vpn",
        IpAddr::V4(v4) if v4.octets()[0] == 100 && (v4.octets()[1] & 0xc0) == 64 => "vpn",
        IpAddr::V4(v4) if v4.is_private() => "network",
        IpAddr::V6(v6) if (v6.segments()[0] & 0xfe00) == 0xfc00 => "network",
        _ => "public",
    }
}

fn rank(kind: &str) -> u8 {
    match kind {
        "network" => 0,
        "vpn" => 1,
        "public" => 2,
        _ => 3,
    }
}

/// This computer's own addresses, with the interface each is on, from the system (getifaddrs).
#[cfg(unix)]
fn local_addresses() -> Vec<(IpAddr, String)> {
    let mut out = Vec::new();
    // SAFETY: getifaddrs hands a list this function only reads, and frees before it returns.
    unsafe {
        let mut head: *mut libc::ifaddrs = std::ptr::null_mut();
        if libc::getifaddrs(&mut head) != 0 {
            return out;
        }
        let mut p = head;
        while !p.is_null() {
            let a = &*p;
            p = a.ifa_next;
            if a.ifa_addr.is_null() || a.ifa_flags & (libc::IFF_UP as libc::c_uint) == 0 {
                continue;
            }
            let name = std::ffi::CStr::from_ptr(a.ifa_name).to_string_lossy().into_owned();
            match (*a.ifa_addr).sa_family as i32 {
                libc::AF_INET => {
                    let s = &*(a.ifa_addr as *const libc::sockaddr_in);
                    out.push((IpAddr::V4(Ipv4Addr::from(u32::from_be(s.sin_addr.s_addr))), name));
                }
                libc::AF_INET6 => {
                    let s = &*(a.ifa_addr as *const libc::sockaddr_in6);
                    out.push((IpAddr::V6(std::net::Ipv6Addr::from(s.sin6_addr.s6_addr)), name));
                }
                _ => {}
            }
        }
        libc::freeifaddrs(head);
    }
    out
}

/// This computer's own addresses, elsewhere: the one the system would send from towards each private range. A UDP
/// socket that only connects sends nothing.
#[cfg(not(unix))]
fn local_addresses() -> Vec<(IpAddr, String)> {
    let mut out = Vec::new();
    for to in ["10.255.255.254:9", "172.31.255.254:9", "192.168.255.254:9", "100.127.255.254:9"] {
        let Ok(s) = std::net::UdpSocket::bind("0.0.0.0:0") else { continue };
        if s.connect(to).is_ok()
            && let Ok(a) = s.local_addr()
            && !out.iter().any(|(ip, _)| *ip == a.ip())
        {
            out.push((a.ip(), String::new()));
        }
    }
    out
}

/// Whether a teammate may have this computer test the relay at `url`. It asks for a relay on its own computer (`relay
/// host`), so only an address of the local network, a VPN or this computer, or one this computer reaches that
/// teammate at (`seen`), is tried: never a name (looking it up would tell a name server), and never a server
/// elsewhere, which would learn this computer's address and that it is in the team.
fn testable(url: &str, seen: &[IpAddr]) -> Result<(), String> {
    let u: iroh::RelayUrl = url.parse().map_err(|_| "not a relay address".to_string())?;
    let host = u.host_str().unwrap_or_default().trim_start_matches('[').trim_end_matches(']');
    let Ok(ip) = host.parse::<IpAddr>() else {
        return Err(format!("not tested: {host} is a name, and a teammate's relay is tested only at an IP address"));
    };
    let ip = match ip {
        IpAddr::V6(v6) => v6.to_ipv4_mapped().map_or(ip, IpAddr::V4),
        v4 => v4,
    };
    let near = match ip {
        IpAddr::V4(v4) => {
            let [a, b, ..] = v4.octets();
            v4.is_private() || v4.is_loopback() || v4.is_link_local() || (a == 100 && (b & 0xc0) == 64)
        }
        IpAddr::V6(v6) => {
            v6.is_loopback() || (v6.segments()[0] & 0xfe00) == 0xfc00 || (v6.segments()[0] & 0xffc0) == 0xfe80
        }
    };
    if near || seen.contains(&ip) {
        Ok(())
    } else {
        Err(format!(
            "not tested: {ip} is neither on this network or a VPN nor where this computer reaches the computer that \
             asked"
        ))
    }
}

/// What the person is told about a relay on their computer, whichever way it went.
fn what_it_needs(port: u16) -> String {
    format!(
        "For teammates to reach it, this computer must let them in on TCP port {port}: allow huddle when the system \
         asks (macOS), allow it through the firewall on private networks (Windows), or open the port (Linux, for \
         example `sudo ufw allow {port}/tcp`). A home router does not let computers outside the home in unless the \
         port is forwarded to this computer: across the internet it works over a VPN, or on a computer others can \
         reach. While this computer sleeps or is off, the team has no relay, and its computers connect only directly."
    )
}

impl Daemon {
    /// The team state was saved: the relay here lets in whom it now says, and the team's relay is sent the list.
    pub(super) fn relay_team_changed(&self, team: Option<&TeamState>) {
        if let Some(gate) = self.own_relay.gate.lock().unwrap().as_ref() {
            match team {
                Some(t) => {
                    if let Err(e) = gate.take(&relay::roster(t), &self.key.public(), &relay::passes(t)) {
                        log(&format!("the relay here did not take the team's member list: {e:?}"));
                    }
                }
                None => gate.clear(),
            }
        }
        // Out of the team (left, or taken out): the relay here was the team's, and does not start again.
        if team.is_none() {
            let _ = std::fs::remove_file(setting_path());
        }
        self.own_relay.changed.notify_one();
    }

    /// The relay here, if this computer was set to serve it; then the team's member list to the team's relay: at
    /// start, when it changes, and every few minutes (more often while this computer is not on its relay).
    pub(super) async fn relay_loop(self: Arc<Self>) {
        if let (Some(s), Some(t)) = (setting(), self.team_state())
            && let Err(e) = self.serve_here(&t, s.port).await
        {
            log(&format!("the team's relay here did not start: {e:#}"));
        }
        let mut sent: Option<(String, Instant)> = None;
        let mut said: Option<String> = None;
        let mut not_huddle: Option<String> = None;
        let mut changed = true;
        let mut off_wait = SEND_OFF_FIRST;
        loop {
            if !changed {
                changed = tokio::select! {
                    _ = self.own_relay.changed.notified() => true,
                    _ = tokio::time::sleep(Duration::from_secs(1)) => false,
                };
            }
            let now_changed = std::mem::take(&mut changed);
            let Some(team) = self.team_state() else { continue };
            let Some(url) = team.meta.body.relay.clone() else { continue };
            if not_huddle.as_deref() == Some(url.as_str()) && !now_changed {
                continue;
            }
            let on = self.net().is_some_and(|n| n.relay_connected());
            let since = sent.as_ref().filter(|(u, _)| *u == url).map(|(_, at)| at.elapsed());
            if on {
                off_wait = SEND_OFF_FIRST;
            }
            if !now_changed && since.is_some_and(|s| s < if on { SEND_ON } else { off_wait }) {
                continue;
            }
            if !on && since.is_some() {
                off_wait = (off_wait * 2).min(SEND_OFF_MOST);
            }
            sent = Some((url.clone(), Instant::now()));
            match relay::introduce(&url, &team, &self.key).await {
                Ok(Introduced::Served(_)) => {
                    if said.take().is_some() {
                        log(&format!("relay {url} takes the team's member list again"));
                    }
                }
                Ok(Introduced::NotHuddle) => not_huddle = Some(url),
                Err(e) => {
                    let e = format!("{e:#}");
                    if said.as_ref() != Some(&e) {
                        log(&format!("the team's member list did not reach its relay: {e}"));
                        said = Some(e);
                    }
                }
            }
        }
    }

    /// Starts the relay here on `port` (all of this computer's IPv4 addresses), letting in the team's computers.
    async fn serve_here(&self, team: &TeamState, port: u16) -> Result<SocketAddr> {
        let mut running = self.own_relay.running.lock().await;
        if let Some(r) = running.as_ref()
            && r.addr.port() == port
        {
            return Ok(r.addr);
        }
        if let Some(r) = running.take() {
            r.stop().await;
        }
        let gate = relay::Gate::new([team.founder], relay::DEFAULT_MAX_CLIENTS);
        gate.take(&relay::roster(team), &self.key.public(), &relay::passes(team))
            .map_err(|e| anyhow!("the team's member list does not verify: {e:?}"))?;
        let o = relay::Options {
            listen: SocketAddr::new(IpAddr::V4(Ipv4Addr::UNSPECIFIED), port),
            tls: None,
            quic: None,
            max_clients: relay::DEFAULT_MAX_CLIENTS,
            rate: None,
        };
        let r = relay::start(gate.clone(), o).await.map_err(|e| anyhow!("{e:#} (is another program using it?)"))?;
        log(&format!("the team's relay runs here, on TCP {}", r.addr));
        let addr = r.addr;
        *self.own_relay.gate.lock().unwrap() = Some(gate);
        *running = Some(r);
        Ok(addr)
    }

    async fn stop_here(&self) {
        *self.own_relay.gate.lock().unwrap() = None;
        if let Some(r) = self.own_relay.running.lock().await.take() {
            r.stop().await;
            log("the team's relay here stopped");
        }
    }

    /// `huddle relay key`.
    pub(super) fn relay_key(&self) -> String {
        match self.team_state() {
            Some(t) => relay::team_key(&t),
            None => self.key.public().to_string(),
        }
    }

    /// `huddle relay host [--off]`, and `huddle relay` with nothing (`host` none).
    pub(super) async fn own_relay(
        self: &Arc<Self>,
        host: Option<bool>,
        port: Option<u16>,
        address: Option<String>,
        anyway: bool,
    ) -> Result<String> {
        match host {
            None => Ok(self.own_relay_status().await),
            Some(false) => self.host_off(anyway).await,
            Some(true) => self.host_on(port, address, anyway, false).await,
        }
    }

    /// `huddle relay URL | none`, or any program on this computer's socket: once the team has other computers, the
    /// person confirms it in Huddle's window, as on the page, since the relay learns who is in the team and carries
    /// their traffic. An address where nothing answers is refused before that (`unchecked`: not).
    pub(super) async fn relay_asked(self: &Arc<Self>, relays: RelaySet) -> Result<LiveActed> {
        let team = self.team_state().ok_or_else(|| anyhow!("not in a team"))?;
        if self.alone(&team) {
            return Ok(LiveActed { said: self.set_relay(relays).await?, confirm: None, text: None });
        }
        let url = relays.choice.url().map(String::from);
        if let Some(u) = url.as_deref().filter(|_| !relays.unchecked)
            && relay::serves(u, &team).await? == Some(false)
        {
            bail!(relay::not_served(u, &team));
        }
        let command = format!("{CLI} relay {}", url.as_deref().unwrap_or("none"));
        let text = self.relay_text(&team, None, url.as_deref(), command);
        let c =
            self.begin_confirm_async(text, Box::new(move |d| Box::pin(async move { d.set_relay(relays).await })))?;
        Ok(LiveActed { said: String::new(), confirm: Some(c), text: None })
    }

    /// `huddle relay host`, as `relay_asked`. Stopping it, asking about it, and testing again the one the team uses
    /// need no window.
    pub(super) async fn own_relay_asked(
        self: &Arc<Self>,
        host: Option<bool>,
        port: Option<u16>,
        address: Option<String>,
        anyway: bool,
    ) -> Result<LiveActed> {
        let ask = match self.team_state() {
            Some(t) if host == Some(true) && !self.alone(&t) => {
                let same = setting()
                    .filter(|s| port.is_none_or(|p| p == s.port) && address.as_ref().is_none_or(|a| *a == s.address));
                let uses = |s: &Setting| t.meta.body.relay.as_deref() == Some(url(&s.address, s.port).as_str());
                (!same.as_ref().is_some_and(uses)).then_some(t)
            }
            _ => None,
        };
        let Some(team) = ask else {
            return Ok(LiveActed {
                said: self.own_relay(host, port, address, anyway).await?,
                confirm: None,
                text: None,
            });
        };
        let port = port.or(setting().map(|s| s.port)).unwrap_or(relay::DEFAULT_PORT);
        let address = address.or_else(|| self.relay_address()).ok_or_else(|| {
            anyhow!("say which address teammates reach this computer at: `{CLI} relay host --address ADDRESS`")
        })?;
        let at = url(&address, port);
        let text = self.relay_text(&team, Some(&at), None, format!("{CLI} relay host"));
        let then = Box::new(move |d: Arc<Daemon>| {
            Box::pin(async move { d.host_on(Some(port), Some(address), anyway, false).await }) as _
        });
        Ok(LiveActed { said: String::new(), confirm: Some(self.begin_confirm_async(text, then)?), text: None })
    }

    /// Whether this is the team's only computer: then its relay is nobody else's matter yet.
    fn alone(&self, team: &TeamState) -> bool {
        let me = self.key.public();
        !team.active().any(|m| m.endpoint != me)
    }

    /// The window that changes the team's relay: to this computer (`here`, its address), a server (`url`), or none.
    pub(super) fn relay_text(
        &self,
        team: &TeamState,
        here: Option<&str>,
        url: Option<&str>,
        command: String,
    ) -> ConfirmText {
        let me = self.key.public();
        let offline: Vec<String> = team
            .active()
            .filter(|m| m.endpoint != me && !self.net().is_some_and(|n| n.is_online(&m.endpoint)))
            .map(|m| format!("{}/{}", m.person, m.machine))
            .collect();
        let name = team.shown_name();
        let sees = "It sees which of the team's computers connect, and their names, never what they say.";
        let mut lines = vec![match (here, url) {
            (Some(a), _) => format!(
                "This computer becomes the relay of the whole team {name}, at {a}: when two computers cannot reach each \
                 other directly, they go through it. {sees} While this computer sleeps or is off, the team has no \
                 relay. Huddle first checks that it can be reached.",
            ),
            (None, Some(u)) => format!(
                "The whole team {name} goes through the relay {u} when two computers cannot reach each other directly. \
                 {sees} Huddle first checks that the relay answers.",
            ),
            (None, None) => format!(
                "The whole team {name} uses no relay: computers that cannot reach each other directly (on the same \
                 network, or over a VPN) do not connect.",
            ),
        }];
        lines.push("Team links made before stop working; the team link changes.".into());
        if !offline.is_empty() {
            lines.push(format!(
                "Offline now, so they do not hear of it: {}. When back, each must be set to the same relay.",
                offline.join(", ")
            ));
        }
        lines.push(
            "Huddle restarts on this computer for this, which ends sessions running live here and sessions here that \
             teammates joined."
                .into(),
        );
        ConfirmText { action: format!("Change the relay of {name}"), body: lines.join("\n\n"), command }
    }

    /// The relay the team goes through, as the page shows it: on this computer, at an address, or none; with a relay,
    /// whether this computer is on it now (`reached`, and `why` not, as iroh last said), so that a page that reaches
    /// no teammate can say why instead of calling them away.
    pub(super) fn relay_shown(&self, team: &TeamState) -> serde_json::Value {
        let mut v = self.relay_shown_where(team);
        if let (Some(u), Some(o)) = (&team.meta.body.relay, v.as_object_mut()) {
            let st = self.net().and_then(|n| {
                let all = n.relay_states();
                let want = u.trim_end_matches('/');
                all.iter().find(|s| s.url.trim_end_matches('/') == want).or(all.first()).cloned()
            });
            o.insert("reached".into(), serde_json::json!(st.as_ref().map(|s| s.connected)));
            o.insert("why".into(), serde_json::json!(st.and_then(|s| s.error)));
        }
        v
    }

    /// The team's relay, when this computer serves it: told to teammates with this computer's presence.
    pub(crate) fn relay_served_here(&self) -> Option<String> {
        let u = self.team_state()?.meta.body.relay?;
        setting().filter(|s| url(&s.address, s.port) == u).map(|_| u)
    }

    /// A teammate's computer said whether it serves the team's relay: kept, so that while this computer cannot reach
    /// the relay it can still say where it runs, also after a restart and while that computer is off.
    pub(crate) fn relay_host_note(&self, peer: &EndpointId, served: Option<&str>) {
        let Some(u) = self.team_state().and_then(|t| t.meta.body.relay) else { return };
        let key = format!("relay-on:{u}");
        let g = self.inner.lock().unwrap();
        let kept = g.store.get(&key).ok().flatten().unwrap_or_default();
        let me = peer.to_string();
        if served == Some(u.as_str()) && kept != me {
            let _ = g.store.set(&key, &me);
        } else if served != Some(u.as_str()) && kept == me {
            // it no longer serves it: no longer said
            let _ = g.store.set(&key, "");
        }
    }

    /// The teammate's computer that last said it serves the relay at `u`.
    fn relay_host_kept(&self, u: &str) -> Option<EndpointId> {
        let g = self.inner.lock().unwrap();
        g.store.get(&format!("relay-on:{u}")).ok().flatten().and_then(|v| v.parse().ok())
    }

    fn relay_shown_where(&self, team: &TeamState) -> serde_json::Value {
        let Some(u) = &team.meta.body.relay else { return serde_json::json!({ "kind": "none" }) };
        match setting() {
            Some(s) if url(&s.address, s.port) == *u => {
                serde_json::json!({ "kind": "here", "address": s.address, "port": s.port, "url": u })
            }
            _ => {
                // A teammate's computer may carry it: said only when its address is one this computer knows for that
                // machine (the address book teammates' computers keep); a name is not looked up.
                let host = u.split("://").nth(1).unwrap_or(u).split('/').next().unwrap_or("");
                let ip = host.parse::<std::net::SocketAddr>().map(|a| a.ip()).ok().or_else(|| host.parse().ok());
                let me = self.key.public();
                // Computers on one host share an address: then it is the one that chose it, if that is one of them.
                let on = ip.and_then(|ip| {
                    let net = self.net()?;
                    let at: Vec<&crate::team::Member> = team
                        .members
                        .values()
                        .map(|m| &m.body)
                        .filter(|m| m.active)
                        .filter(|m| {
                            let addrs =
                                if m.endpoint == me { net.direct_addrs() } else { net.known_addrs(&m.endpoint) };
                            addrs.iter().any(|a| a.ip() == ip)
                        })
                        .collect();
                    match at.as_slice() {
                        [one] => Some(*one),
                        many => many.iter().copied().find(|m| m.endpoint == team.meta.by),
                    }
                });
                // Else the computer that said it serves it, as this one kept it: true while that one is off too.
                let on = on.or_else(|| {
                    let id = self.relay_host_kept(u)?;
                    team.member(&id).filter(|m| m.active && m.endpoint != me)
                });
                let chosen = team.member(&team.meta.by);
                serde_json::json!({
                    "kind": "own",
                    "url": u,
                    "computer": on.map(|m| serde_json::json!({ "person": m.person, "machine": m.machine, "me": m.endpoint == me })),
                    "chosen_by": chosen.map(|m| serde_json::json!({ "person": m.person, "machine": m.machine })),
                })
            }
        }
    }

    /// The TCP port teammates reach a relay on this computer at: the one it runs on, else the one it would take.
    pub(super) fn relay_port(&self) -> u16 {
        setting().map_or(relay::DEFAULT_PORT, |s| s.port)
    }

    /// An address of this computer teammates may reach it at, to offer; none when it has none but its own.
    pub(super) fn relay_address(&self) -> Option<String> {
        setting()
            .map(|s| s.address)
            .or_else(|| guess(&self.net().map(|n| n.direct_addrs())?))
            .or_else(|| self.relay_addresses().first().map(|a| a.address.clone()))
    }

    /// Every address of this computer teammates may reach it at, before a team too: the one in use first, then the
    /// network's own addresses, then a VPN's, then public ones. Read from the system's own interfaces, so nothing is
    /// asked of any other computer.
    pub(super) fn relay_addresses(&self) -> Vec<Address> {
        let mut out: Vec<Address> = Vec::new();
        let mut put = |a: Address| {
            if !out.iter().any(|x| x.address == a.address) {
                out.push(a)
            }
        };
        if let Some(s) = setting() {
            let kind = s.address.parse::<IpAddr>().map_or("name", |ip| kind_of(&ip, ""));
            put(Address { address: s.address, kind, interface: None });
        }
        let mut found = local_addresses();
        found.sort_by_key(|(ip, name)| (rank(kind_of(ip, name)), ip.is_ipv6()));
        for (ip, name) in found {
            let kind = kind_of(&ip, &name);
            if kind != "only-here" {
                put(Address { address: ip.to_string(), kind, interface: Some(name) });
            }
        }
        out
    }

    /// Starts a relay here for a team being founded, and tests it through the address teammates will use. The team
    /// does not exist yet: on an error nothing is left running.
    pub(super) async fn relay_here_first(&self, team: &TeamState, address: &str) -> Result<String> {
        let (address, port) = address_port(address)?;
        let u = url(&address, port);
        let made = async {
            self.serve_here(team, port).await.map_err(|e| anyhow!("The relay did not start here: {e:#}"))?;
            relay::introduce(&u, team, &self.key).await?;
            net::check_relay(self.key.clone(), &u).await?;
            crate::util::write_atomic(&setting_path(), serde_json::to_vec(&Setting { port, address })?)?;
            anyhow::Ok(())
        };
        if let Err(e) = made.await {
            self.stop_here().await;
            return Err(e);
        }
        Ok(u)
    }

    /// The relay on this computer, chosen on the page: as `huddle relay host`, but one the team does not use in the
    /// end is an error. With no teammate online to test it, it is used.
    pub(super) async fn relay_here(self: &Arc<Self>, address: &str) -> Result<String> {
        let (address, port) = address_port(address)?;
        let u = url(&address, port);
        let said = self.host_on(Some(port), Some(address), false, true).await?;
        let team = self.team_state().ok_or_else(|| anyhow!("This computer is in no team."))?;
        if team.meta.body.relay.as_deref() != Some(u.as_str()) {
            bail!(said);
        }
        Ok(said)
    }

    async fn own_relay_status(&self) -> String {
        let Some(team) = self.team_state() else {
            return format!(
                "Not in a team. A relay server takes a team started on this computer by the key `{}` (`{CLI} relay \
                 key`).",
                self.key.public()
            );
        };
        let on = self.net().map(|n| n.relay_states());
        let mut out = match &team.meta.body.relay {
            Some(u) => match on.as_ref().and_then(|s| s.first().cloned()) {
                Some(s) if s.connected => format!("The team's relay: {u}. This computer is on it now."),
                Some(s) => format!(
                    "The team's relay: {u}. This computer is not on it now{}.",
                    s.error.map(|e| format!(" ({e})")).unwrap_or_default()
                ),
                None => format!("The team's relay: {u}."),
            },
            None => "The team has no relay: its computers connect only directly (the same network, or a VPN).".into(),
        };
        let here = self.own_relay.running.lock().await.as_ref().map(|r| (r.addr, r.gate.connected()));
        match (here, setting()) {
            (Some((addr, n)), Some(s)) => {
                let u = url(&s.address, s.port);
                out += &format!(
                    "\nThis computer serves a relay for the team at {u} (TCP {}), {n} computer{} connected now.",
                    addr.port(),
                    if n == 1 { "" } else { "s" }
                );
                if team.meta.body.relay.as_deref() != Some(u.as_str()) {
                    out += &format!(" The team does not use it: `{CLI} relay host` tests it and switches.");
                }
            }
            (None, Some(s)) => {
                out += &format!("\nThis computer is set to serve a relay on TCP {}, but it does not run.", s.port)
            }
            _ => {}
        }
        out += &format!(
            "\nThe team's key, for a relay server (`{CLI} relay serve --team KEY`): {}",
            relay::team_key(&team)
        );
        // At a port of its own, the relay server listens there: the whole line, as on the page.
        let line = relay::serve_line(&relay::team_key(&team), team.meta.body.relay.as_deref());
        if line.contains("--listen") {
            out += &format!("\nThe team's relay server is started with: {line}");
        }
        out
    }

    async fn host_off(&self, anyway: bool) -> Result<String> {
        let team = self.team_state();
        let mine = setting().map(|s| url(&s.address, s.port));
        let used = team.as_ref().and_then(|t| t.meta.body.relay.clone());
        if mine.is_some() && used == mine && !anyway {
            bail!(
                "this computer is the team's relay ({}). Choose another first (`{CLI} relay URL`, or `{CLI} relay none` \
                 for direct connections only), or stop it anyway with `{CLI} relay host --off --anyway`: then the \
                 team's computers connect only directly until it has a relay again",
                mine.unwrap_or_default()
            );
        }
        self.stop_here().await;
        let _ = std::fs::remove_file(setting_path());
        Ok(match used {
            Some(u) if Some(&u) == mine.as_ref() => format!(
                "The relay on this computer stopped. The team still names it ({u}): until it has another \
                 (`{CLI} relay URL` or `{CLI} relay none`), its computers connect only directly."
            ),
            _ => "The relay on this computer stopped.".into(),
        })
    }

    /// `alone`: used too when no teammate is online to test it (without, that takes `anyway`).
    async fn host_on(
        self: &Arc<Self>,
        port: Option<u16>,
        address: Option<String>,
        anyway: bool,
        alone: bool,
    ) -> Result<String> {
        let team = self.team_state().ok_or_else(|| anyhow!("not in a team"))?;
        let before = setting();
        let port = port.or(before.as_ref().map(|s| s.port)).unwrap_or(relay::DEFAULT_PORT);
        let address = address
            .or(before.as_ref().map(|s| s.address.clone()))
            .or_else(|| guess(&self.net().map(|n| n.direct_addrs()).unwrap_or_default()))
            .ok_or_else(|| {
                anyhow!("say which address teammates reach this computer at: `{CLI} relay host --address ADDRESS`")
            })?;
        let u = url(&address, port);
        u.parse::<iroh::RelayUrl>().map_err(|_| anyhow!("not an address teammates can reach: {address}"))?;
        self.serve_here(&team, port).await.map_err(|e| anyhow!("couldn't start the relay here: {e:#}"))?;
        let s = Setting { port, address: address.clone() };
        crate::util::write_atomic(&setting_path(), serde_json::to_vec(&s)?)?;
        let used = team.meta.body.relay.as_deref() == Some(u.as_str());
        let mut out = format!("A relay for the team runs on this computer, at {u}.\n");
        // From here first: through the address teammates use, not only this computer's own loopback.
        let here = async {
            relay::introduce(&u, &team, &self.key).await?;
            // The network here is on this relay already when the team uses it: a second connection would stand in
            // for it for a moment. The list above reaching it is the test then.
            if !used {
                net::check_relay(self.key.clone(), &u).await?;
            }
            anyhow::Ok(())
        };
        if let Err(e) = here.await {
            out += &format!("This computer could not reach it at {u}: {e:#}\n{}\n", what_it_needs(port));
            out += &format!("The team does not use it. Check the address, then run `{CLI} relay host` again.");
            if let Some(a) = self.undo_here(&team, before).await? {
                out += &format!("\nThe team's relay here goes on as before, at {a}.");
            }
            return Ok(out);
        }
        let results = self.ask_teammates(&u).await;
        let reached: Vec<&String> = results.iter().filter(|(_, ok, _)| *ok).map(|(who, _, _)| who).collect();
        // A teammate online now that tried and could not reach it would be cut off from the team once it moves (it
        // follows the team's choice, and then reaches no one): the move is refused, unless asked for anyway.
        let missed: Vec<&String> = results
            .iter()
            .filter(|(_, ok, why)| !*ok && !why.starts_with("not tested"))
            .map(|(who, _, _)| who)
            .collect();
        if !missed.is_empty() && !used && !anyway {
            for (who, ok, why) in &results {
                out += &if *ok { format!("{who} reached it.\n") } else { format!("{who} could not reach it: {why}\n") };
            }
            self.undo_here(&team, before).await?;
            // "rin/vm" as a person reads it: rin’s vm
            let who = missed.iter().map(|w| w.replacen('/', "\u{2019}s ", 1)).collect::<Vec<_>>();
            if alone {
                bail!(
                    "{} could not reach this computer at {u}. Moved there, {} would be cut off from {team}, so {team} \
                     stays on the relay it has. Choose an address {} can reach, or another relay.",
                    who.join(", "),
                    if who.len() == 1 { "it" } else { "they" },
                    if who.len() == 1 { "it" } else { "they" },
                    team = team.shown_name()
                );
            }
            out += &format!(
                "The team does not use it: {} would be cut off from the team. {}\nWhen every computer online can reach \
                 it, run `{CLI} relay host` again; or `{CLI} relay host --anyway` to use it all the same.",
                who.join(", "),
                what_it_needs(port)
            );
            return Ok(out);
        }
        if results.is_empty() {
            out += "No teammate's computer is online to test it from (or none runs a Huddle that can), so only this \
                    computer reached it.\n";
        }
        for (who, ok, why) in &results {
            out += &if *ok { format!("{who} reached it.\n") } else { format!("{who} could not reach it: {why}\n") };
        }
        if used {
            out += "The team already uses it.";
            return Ok(out);
        }
        if reached.is_empty() && !anyway && !(alone && results.is_empty()) {
            out += &format!(
                "{}\nThe team does not use it yet. When a teammate's computer can reach it, run `{CLI} relay host` \
                 again; or `{CLI} relay host --anyway` to use it now.",
                what_it_needs(port)
            );
            return Ok(out);
        }
        if reached.is_empty() {
            out += "Used anyway: until teammates reach it, they connect only directly.\n";
        }
        out += "While this computer sleeps or is off, the team has no relay, and its computers connect only directly.
";
        let set = self.set_relay(RelaySet { choice: RelayChoice::Own { url: u }, unchecked: true }).await?;
        Ok(out + &set)
    }

    /// A relay here that the team does not take: the one the team uses now, if it was this computer's, goes on as it
    /// was (its address returned), else the relay here stops.
    async fn undo_here(&self, team: &TeamState, before: Option<Setting>) -> Result<Option<String>> {
        if let Some(b) = before.filter(|b| team.meta.body.relay.as_deref() == Some(url(&b.address, b.port).as_str())) {
            self.serve_here(team, b.port).await?;
            crate::util::write_atomic(&setting_path(), serde_json::to_vec(&b)?)?;
            return Ok(Some(url(&b.address, b.port)));
        }
        self.stop_here().await;
        let _ = std::fs::remove_file(setting_path());
        Ok(None)
    }

    /// Asks each online teammate's computer that can to reach the relay at `url`, and waits for their answers: who,
    /// whether it reached it, and why not.
    pub(super) async fn ask_teammates(&self, url: &str) -> Vec<(String, bool, String)> {
        let Some(net) = self.net() else { return Vec::new() };
        let Some(team) = self.team_state() else { return Vec::new() };
        let me = self.key.public();
        let mut waiting = Vec::new();
        for m in team.active().filter(|m| m.endpoint != me) {
            let (tx, rx) = oneshot::channel();
            self.own_relay.answers.lock().unwrap().insert((m.endpoint, url.to_string()), tx);
            if net.send_featured(&m.endpoint, relay::CHECK_FEATURE, Wire::RelayCheckAsk { url: url.to_string() }) {
                waiting.push((format!("{}/{}", m.person, m.machine), m.endpoint, rx));
            } else {
                self.own_relay.answers.lock().unwrap().remove(&(m.endpoint, url.to_string()));
            }
        }
        let until = tokio::time::Instant::now() + TEAMMATES_WAIT;
        let mut out = Vec::new();
        for (who, id, rx) in waiting {
            match tokio::time::timeout_at(until, rx).await {
                Ok(Ok((ok, why))) => out.push((who, ok, why)),
                _ => out.push((who, false, "no answer in time".into())),
            }
            self.own_relay.answers.lock().unwrap().remove(&(id, url.to_string()));
        }
        out
    }

    /// A teammate's computer asks this one to reach the relay at `url`, as a computer of the team; the answer goes back.
    pub(crate) fn take_relay_check(self: &Arc<Self>, peer: EndpointId, url: String) {
        if !self.is_member(&peer) {
            return;
        }
        {
            let mut asked = self.own_relay.asked.lock().unwrap();
            if asked.get(&peer).is_some_and(|at| at.elapsed() < ASK_EVERY) {
                return;
            }
            asked.insert(peer, Instant::now());
        }
        let this = self.clone();
        tokio::spawn(async move {
            log(&format!("{} asks this computer to test the relay {url}", peer.fmt_short()));
            let seen = this.net().map(|n| n.seen_at(&peer)).unwrap_or_default();
            let checked = async {
                testable(&url, &seen).map_err(|e| anyhow!(e))?;
                // The member list is not sent: the relay on the asking computer has it from its own daemon, and a
                // list sent elsewhere would name the team's people there.
                net::check_relay(this.key.clone(), &url).await
            };
            let (reached, why) = match checked.await {
                Ok(()) => (true, String::new()),
                Err(e) => (false, format!("{e:#}")),
            };
            if let Some(net) = this.net() {
                net.send_featured(&peer, relay::CHECK_FEATURE, Wire::RelayCheckAnswer { url, reached, why });
            }
        });
    }

    /// A teammate's answer to `take_relay_check`.
    pub(crate) fn take_relay_checked(&self, peer: EndpointId, url: String, reached: bool, why: String) {
        if let Some(tx) = self.own_relay.answers.lock().unwrap().remove(&(peer, url)) {
            let _ = tx.send((reached, crate::util::one_line(&why, 300)));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_address_teammates_are_given_is_one_they_may_reach() {
        let a = |s: &str| s.parse::<SocketAddr>().unwrap();
        let addrs = [a("127.0.0.1:1"), a("[fe80::1]:1"), a("203.0.113.5:1"), a("192.168.1.20:1"), a("[fd00::2]:1")];
        assert_eq!(guess(&addrs).as_deref(), Some("192.168.1.20"));
        assert_eq!(guess(&[a("127.0.0.1:1"), a("[::1]:1")]), None);
        assert_eq!(guess(&[a("[fd00::2]:1")]).as_deref(), Some("fd00::2"));
        assert_eq!(url("fd00::2", 3340), "http://[fd00::2]:3340");
        assert_eq!(url("relay.corp", 80), "http://relay.corp:80");
        for (typed, host, port) in [
            ("192.168.1.20", "192.168.1.20", relay::DEFAULT_PORT),
            (" http://studio.local:81/ ", "studio.local", 81),
            ("fd00::2", "fd00::2", relay::DEFAULT_PORT),
            ("[fd00::2]:81", "fd00::2", 81),
        ] {
            assert_eq!(address_port(typed).unwrap(), (host.to_string(), port), "{typed}");
        }
        for no in ["", "a b", "host:x", "host:0", "x/y", "user@host"] {
            assert!(address_port(no).is_err(), "{no}");
        }
    }

    #[test]
    fn a_teammate_has_this_computer_test_only_a_relay_on_its_own_network_never_a_server_elsewhere() {
        for ok in [
            "http://192.168.1.20:3340",
            "http://10.0.0.5:3340",
            "http://100.101.102.103:3340",
            "http://127.0.0.1:9",
            "http://[fd7a:115c:a1e0::1]:3340",
            "http://[::ffff:192.168.1.2]:3340",
        ] {
            assert_eq!(testable(ok, &[]), Ok(()), "{ok}");
        }
        for no in [
            "https://relay.example.com",
            "http://203.0.113.7:3340",
            "http://8.8.8.8:3340",
            "http://[2001:db8::1]:3340",
            "not a url",
        ] {
            assert!(testable(no, &[]).is_err(), "{no}");
        }
        // A public address is tried where this computer reaches the asking computer (a forwarded port at home).
        let seen = ["203.0.113.7".parse().unwrap()];
        assert_eq!(testable("http://203.0.113.7:3340", &seen), Ok(()));
        assert!(testable("https://relay.example.com", &seen).unwrap_err().contains("a name"));
    }

    #[test]
    fn what_a_relay_here_needs_says_the_port_the_router_and_sleep() {
        let t = what_it_needs(4000);
        assert!(t.contains("TCP port 4000") && t.contains("router") && t.contains("sleeps"), "{t}");
    }
}
