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

/// What a person pasted or typed to join: four words, or a team link.
#[derive(Debug, Clone, PartialEq)]
pub enum Invitation {
    Words(String),
    Link(Ticket),
}

/// What a pasted text holds to join with, read here without asking anyone: four words (`plum tiger lake orbit`, in any
/// case and with anything between them), or a team link, on its own or in the line or web link it came in. `huddle
/// join`, the guided setup and the page all read it this way.
pub fn read(text: &str) -> Result<Invitation> {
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
