//! Invite codes: four words, like `plum-tiger-lake-orbit`. The code itself derives a temporary iroh key that
//! the inviting machine listens on, and the secret the joiner proves, so joining needs nothing but the code: no
//! server of ours, no long string to paste. Four words from 1295 give ~41 bits; a code works once, for a day,
//! while the inviting machine is online.
//!
//! Words: the EFF short wordlist (https://www.eff.org/dice), CC BY 3.0 US.

use crate::team::{self, Ticket};
use anyhow::{Result, anyhow};
use data_encoding::HEXLOWER;
use iroh::SecretKey;
use serde::Serialize;

const WORDS: &str = include_str!("words.txt");
const LEN: usize = 4;

/// The word list, also used for key verification codes (`verify`).
pub(crate) fn words() -> Vec<&'static str> {
    WORDS.lines().filter(|w| !w.is_empty()).collect()
}

pub fn generate() -> String {
    let words = words();
    let n = words.len() as u32;
    let mut out = Vec::with_capacity(LEN);
    while out.len() < LEN {
        let mut b = [0u8; 4];
        getrandom::fill(&mut b).expect("system randomness");
        let r = u32::from_le_bytes(b);
        // Rejection sampling keeps every word equally likely.
        if r < u32::MAX - u32::MAX % n {
            out.push(words[(r % n) as usize]);
        }
    }
    out.join("-")
}

/// `Plum Tiger lake-ORBIT` -> `plum-tiger-lake-orbit`, if it is four known words.
pub fn normalize(input: &str) -> Option<String> {
    let words = words();
    let parts: Vec<String> = input
        .split(|c: char| !c.is_ascii_alphabetic())
        .filter(|p| !p.is_empty())
        .map(|p| p.to_ascii_lowercase())
        .collect();
    (parts.len() == LEN && parts.iter().all(|p| words.contains(&p.as_str()))).then(|| parts.join("-"))
}

/// The key the inviting machine listens on while the code is valid. Kept out of the debug log, even in part: the code
/// is short enough to find from it offline.
pub fn key(code: &str) -> SecretKey {
    let key = SecretKey::from_bytes(&blake3::derive_key("tincan 2026 invite endpoint", code.as_bytes()));
    crate::debuglog::hide(&key.public());
    crate::debuglog::hide_text(code);
    crate::debuglog::hide_text(&code.replace('-', " "));
    key
}

/// The invite secret the joiner proves (its hash is in the team state, like any invite's). Kept out of the debug log
/// too.
pub fn secret(code: &str) -> String {
    let secret = HEXLOWER.encode(&blake3::derive_key("tincan 2026 invite secret", code.as_bytes())[..16]);
    crate::debuglog::hide_text(&secret);
    secret
}

/// What a person pasted or typed to join: four words, a team link, or a single-use invitation into a live session.
#[derive(Debug, Clone, PartialEq)]
pub enum Invitation {
    Words(String),
    Link(Ticket),
    Line(Line),
}

/// What an invitation line starts with (DESIGN.md, "Invitations"). A build before it reads none, and says the text is
/// neither a team link nor four words.
pub const LINE_PREFIX: &str = "hd2-";

/// A single-use invitation into one live session, as it travels: `hd2-` and base64url of the team's id (16 bytes), the
/// secret (16 bytes, 128 bits from the system's randomness), the key of the computer that made it (32), the team's
/// relay (length-prefixed, 0 for none), then that computer's addresses (count, then family 4/6, address, port). The
/// team's id comes first, as in a team link, so that what hides a link in a session's title hides this too
/// (`team::without_tickets`). Only the computer that made it holds the secret's hash, in its own store: no other
/// member can open it, and the team state never holds it.
#[derive(Clone, PartialEq)]
pub struct Line {
    pub team: String,
    pub secret: String,
    pub maker: iroh::EndpointId,
    pub relay: Option<String>,
    pub ips: Vec<std::net::SocketAddr>,
}

impl std::fmt::Debug for Line {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        // Never the secret, in a log or a test's failure.
        f.debug_struct("Line").field("team", &self.team).field("maker", &self.maker.fmt_short().to_string()).finish()
    }
}

impl Line {
    pub fn encode(&self) -> String {
        let mut b = Vec::new();
        b.extend(HEXLOWER.decode(self.team.as_bytes()).expect("team ids are hex"));
        b.extend(HEXLOWER.decode(self.secret.as_bytes()).expect("secrets are hex"));
        b.extend(self.maker.as_bytes());
        let relay = self.relay.as_deref().unwrap_or("");
        let mut n = relay.len().min(250);
        while !relay.is_char_boundary(n) {
            n -= 1;
        }
        b.push(n as u8);
        b.extend(&relay.as_bytes()[..n]);
        let ips: Vec<&std::net::SocketAddr> = self.ips.iter().take(team::MAX_HINT_IPS).collect();
        b.push(ips.len() as u8);
        for a in ips {
            match a.ip() {
                std::net::IpAddr::V4(ip) => {
                    b.push(4);
                    b.extend(ip.octets());
                }
                std::net::IpAddr::V6(ip) => {
                    b.push(6);
                    b.extend(ip.octets());
                }
            }
            b.extend(a.port().to_be_bytes());
        }
        let line = format!("{LINE_PREFIX}{}", data_encoding::BASE64URL_NOPAD.encode(&b));
        hide_line(&line, &self.secret);
        line
    }

    /// The line in `text`: alone, or anywhere in a pasted message.
    pub fn find(text: &str) -> Option<Result<Line>> {
        let at = text.find(LINE_PREFIX)?;
        let word: String =
            text[at..].chars().take_while(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_')).collect();
        Some(Line::decode(&word))
    }

    pub fn decode(word: &str) -> Result<Line> {
        let damaged = || anyhow!("this invitation is damaged (was it cut off?)");
        let data = word.trim().strip_prefix(LINE_PREFIX).ok_or_else(|| anyhow!(NOT_AN_INVITE))?;
        let b = data_encoding::BASE64URL_NOPAD.decode(data.as_bytes()).map_err(|_| damaged())?;
        let mut at = 0;
        let mut take = |n: usize| -> Result<&[u8]> {
            let part = b.get(at..at + n).ok_or_else(damaged)?;
            at += n;
            Ok(part)
        };
        let team = HEXLOWER.encode(take(16)?);
        let secret = HEXLOWER.encode(take(16)?);
        let maker = iroh::PublicKey::from_bytes(take(32)?.try_into().expect("32 bytes")).map_err(|_| damaged())?;
        let n = take(1)?[0] as usize;
        let relay = Some(String::from_utf8_lossy(take(n)?).into_owned()).filter(|r| !r.is_empty());
        let mut ips = Vec::new();
        for _ in 0..take(1)?[0] {
            let ip = match take(1)?[0] {
                4 => std::net::IpAddr::from(<[u8; 4]>::try_from(take(4)?).expect("4 bytes")),
                6 => std::net::IpAddr::from(<[u8; 16]>::try_from(take(16)?).expect("16 bytes")),
                _ => return Err(damaged()),
            };
            let port = u16::from_be_bytes(take(2)?.try_into().expect("2 bytes"));
            ips.push(std::net::SocketAddr::new(ip, port));
        }
        if at != b.len() {
            return Err(damaged());
        }
        hide_line(word.trim(), &secret);
        Ok(Line { team, secret, maker, relay, ips })
    }

    /// Where the computer that made it is dialed: its addresses, and the team's relay when it has one.
    pub fn addr(&self) -> iroh::EndpointAddr {
        let mut a = iroh::EndpointAddr::new(self.maker);
        if let Some(url) = self.relay.as_deref().and_then(|u| u.parse::<iroh::RelayUrl>().ok()) {
            a = a.with_relay_url(url);
        }
        for ip in &self.ips {
            a = a.with_ip_addr(*ip);
        }
        a
    }
}

/// What an invitation is, as the computer that made it says before anyone opens it: only what the join screen shows,
/// and the team's id and the session's, for the joiner's own Huddle (which checks the team it is let into against the
/// line, and joins the session by its id).
#[derive(Debug, Clone, PartialEq, Serialize, serde::Deserialize)]
pub struct Holds {
    /// The person who made it, and their computer.
    pub from: String,
    pub machine: String,
    pub team: String,
    pub team_id: String,
    pub project: String,
    /// The session's name, and its activity id.
    pub session: String,
    pub session_id: String,
    pub agent: String,
    /// When the session went live (ms).
    pub started: i64,
    /// `write` or `watch`.
    pub may: String,
    /// Until when it can be opened (ms).
    pub expires: i64,
}

/// A new invitation secret: 128 bits from the system's randomness, as hex. Kept out of the debug log.
pub fn line_secret() -> String {
    let mut raw = [0u8; 16];
    getrandom::fill(&mut raw).expect("system randomness");
    let secret = HEXLOWER.encode(&raw);
    crate::debuglog::hide_text(&secret);
    secret
}

/// What the computer that made an invitation keeps of its secret: never the secret itself.
pub fn line_hash(secret: &str) -> String {
    HEXLOWER.encode(&blake3::derive_key("huddle 2026 invitation", secret.as_bytes()))
}

fn hide_line(line: &str, secret: &str) {
    crate::debuglog::hide_text(line);
    crate::debuglog::hide_text(&line[LINE_PREFIX.len()..]);
    crate::debuglog::hide_text(secret);
}

/// What a pasted text holds to join with, read here without asking anyone: four words (`plum tiger lake orbit`, in any
/// case and with anything between them), or a team link, on its own or in the line or web link it came in. `huddle
/// join`, the guided setup and the page all read it this way.
pub fn read(text: &str) -> Result<Invitation> {
    if let Some(line) = Line::find(text) {
        return Ok(Invitation::Line(line?));
    }
    if let Some(code) = normalize(text) {
        return Ok(Invitation::Words(code));
    }
    // An invite line (`huddle join <code>`) holds the code as one word.
    if let Some(code) = text.split_whitespace().find_map(normalize) {
        return Ok(Invitation::Words(code));
    }
    let word = text.split_whitespace().find(|w| Ticket::is_ticket(w)).ok_or_else(|| anyhow!(NOT_AN_INVITE))?;
    Ok(Invitation::Link(Ticket::decode(word)?))
}

/// Said of a text that holds neither four words nor a team link.
pub const NOT_AN_INVITE: &str = "that is neither a team link (hd1-...) nor four words (like plum-tiger-lake-orbit)";

/// Why a join was refused, as a person can act on it. Every way in (`huddle join`, the guided setup, the page) tells
/// them apart this way, from the words the daemon and the inviting machine answer with.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "snake_case", tag = "kind")]
pub enum Refusal {
    /// Not a link or four words, or a link that was cut short.
    Bad,
    /// The team link was replaced, or the machine that made it left the team.
    Old,
    /// Four words already used, or out of time.
    Used,
    /// Someone in the team goes by that name.
    Taken,
    /// The words were made for another computer of `person`'s: join as them.
    Theirs { person: String },
    /// This computer is in another team, with other people in it.
    Other,
    /// No machine the link names answered.
    Offline,
    /// No computer answered four words: a word is wrong (it names no computer), their time is over, or the computer
    /// that made them is offline (these cannot be told apart from here; used words are answered, as `Used`).
    Unanswered,
    /// The name has no letters or digits.
    Name,
    /// Anything else.
    Failed,
}

/// The refusal `e` is (see `Refusal`), of a join with four words when `words`.
pub fn refusal(e: &anyhow::Error, words: bool) -> Refusal {
    let t = format!("{e:#}");
    let has = |s: &str| t.contains(s);
    if has("already in team") {
        Refusal::Other
    } else if has("is already in this team") {
        Refusal::Taken
    } else if let Some(person) = t.split("this invite is for ").nth(1).and_then(|r| r.split("'s own machines").next()) {
        Refusal::Theirs { person: person.to_string() }
    } else if has("team link was replaced") || has("made by a machine that has left the team") {
        Refusal::Old
    } else if has("already used") || has("invite expired") || has("unknown invite") {
        Refusal::Used
    } else if has(NOT_AN_INVITE) || has("not a Huddle invite") || has("is damaged") {
        Refusal::Bad
    } else if has("couldn't reach") || has("try again while one is online") || has("lists no machines") {
        if words { Refusal::Unanswered } else { Refusal::Offline }
    } else if has("needs letters or digits") || has("need letters or digits") {
        Refusal::Name
    } else {
        Refusal::Failed
    }
}

/// Whether an address is one of the ranges Tailscale (and Headscale) give a computer. Other VPNs use ordinary private
/// ranges, which say nothing.
fn on_tailscale(ip: &std::net::IpAddr) -> bool {
    match ip {
        std::net::IpAddr::V4(v4) => v4.octets()[0] == 100 && (v4.octets()[1] & 0xc0) == 64,
        std::net::IpAddr::V6(v6) => v6.segments()[..3] == [0xfd7a, 0x115c, 0xa1e0],
    }
}

/// What a team link holds, for a person to see before joining with it: the team's name, how many computers it names
/// to ask, whether the team runs its own relay,
/// and whether, without one, the computer that made the link is on a VPN such as Tailscale. Never its secret.
pub fn link_holds(t: &Ticket) -> serde_json::Value {
    serde_json::json!({
        "kind": "link",
        "team": team::shown_name(&t.name),
        "computers": t.peers.len(),
        "own_relay": t.relay.is_some(),
        "vpn": t.relay.is_none() && t.hint_ips.iter().any(|a| on_tailscale(&a.ip())),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codes() {
        let c = generate();
        assert_eq!(c.split('-').count(), 4);
        assert_eq!(normalize(&c.to_uppercase().replace('-', " ")).as_deref(), Some(c.as_str()));
        assert_eq!(normalize("acid acorn acre"), None);
        assert_eq!(normalize("acid acorn acre notaword"), None);
        assert_eq!(key(&c).public(), key(&c).public());
        assert_ne!(key("acid-acorn-acre-acid").public(), key(&c).public());
        assert_eq!(secret(&c).len(), 32);
        assert_eq!(words().len(), 1295);
    }

    fn ticket() -> Ticket {
        let k = SecretKey::generate();
        Ticket {
            team: "00112233445566778899aabbccddeeff".into(),
            name: "acme".into(),
            secret: "ffeeddccbbaa99887766554433221100".into(),
            relay: None,
            hint_relay: None,
            hint_ips: Vec::new(),
            peers: vec![k.public(), SecretKey::generate().public()],
        }
    }

    #[test]
    fn a_pasted_invite_is_read_as_it_came() {
        let c = generate();
        let words = Invitation::Words(c.clone());
        assert_eq!(read(&c).unwrap(), words);
        assert_eq!(read(&c.to_uppercase().replace('-', "  ")).unwrap(), words);
        assert_eq!(read(&format!("huddle join {c}\n")).unwrap(), words, "an invite line");
        let t = ticket();
        let link = t.encode();
        for text in [
            link.clone(),
            format!("  {link}\n"),
            format!("huddle join {link}"),
            format!("https://example.invalid/join/#{link}"),
        ] {
            assert_eq!(read(&text).unwrap(), Invitation::Link(t.clone()), "{text}");
        }
        for bad in ["", "hello", "https://chat.example.invalid/m/123", "acid acorn acre"] {
            let e = read(bad).unwrap_err();
            assert_eq!(refusal(&e, false), Refusal::Bad, "{bad}: {e}");
        }
        let cut = &link[..link.len() - 10];
        assert_eq!(refusal(&read(cut).unwrap_err(), false), Refusal::Bad, "a link cut short");
    }

    #[test]
    fn what_a_link_shows_before_joining_holds_no_secret() {
        let t = ticket();
        let v = link_holds(&t);
        assert_eq!(
            v,
            serde_json::json!({ "kind": "link", "team": "acme", "computers": 2, "own_relay": false, "vpn": false })
        );
        assert!(!v.to_string().contains(&t.secret) && !v.to_string().contains(&t.team));
    }

    /// The words each refusal is told by, as the daemon, the team state and the network say them.
    #[test]
    fn refusals_are_told_apart() {
        let r = |s: &str| refusal(&anyhow!(s.to_string()), false);
        assert_eq!(
            r("already in team 'acme' (with bob). To switch, run `huddle leave`, then join again"),
            Refusal::Other
        );
        assert_eq!(r("'eli' is already in this team; join with another name (--as)"), Refusal::Taken);
        assert_eq!(r("this invite is for alice's own machines"), Refusal::Theirs { person: "alice".into() });
        assert_eq!(r("this team link was replaced; ask for the new one"), Refusal::Old);
        assert_eq!(r("this invite was made by a machine that has left the team; ask for a new one"), Refusal::Old);
        assert_eq!(r("this invite was already used; ask for a new one"), Refusal::Used);
        assert_eq!(r("this invite expired; ask for a new one"), Refusal::Used);
        assert_eq!(r("couldn't reach any machine on this link (are they online?)"), Refusal::Offline);
        assert_eq!(r("couldn't reach the machine that made the invite (is it online?)"), Refusal::Offline);
        let words = refusal(&anyhow!("couldn't reach the machine that made the invite (is it online?)"), true);
        assert_eq!(words, Refusal::Unanswered, "four words nobody answers: a word wrong, too old, or offline");
        assert_eq!(r("your name needs letters or digits"), Refusal::Name);
        assert_eq!(r("the team did not add this machine"), Refusal::Failed);
        let tagged = serde_json::to_value(Refusal::Theirs { person: "alice".into() }).unwrap();
        assert_eq!(tagged, serde_json::json!({ "kind": "theirs", "person": "alice" }));
    }
}
