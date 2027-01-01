//! The plain way of approving with the one who knows (DESIGN.md of the working-together design, moment 8): a guest in
//! a live session tells the host that the permission request waiting for the host is fine, or to deny it, with a few
//! words if they like. The host reads it at the request and still answers alone. It gives no right: nothing here
//! answers a request, and the guest's word is a quiet line on the session's stream, `NAME says: fine, WORDS.`
//!
//! - The guest's side: the page's "Tell bob it is fine" / "Tell bob to deny" at the request (`src/web/fine.js`), and
//!   the band's keys 1 and 2 (a wait of kind `fine` in the strip). Only for the request the session's own stream says
//!   waits for the host now, and only to a host whose Huddle announced `together::FINE_FEATURE`; an older one is
//!   named plainly and nothing is sent.
//! - Between the two Huddles: `together::Frame::Fine`, on the together link.
//! - The host's side: taken only from a computer that is in that live session now, of the person it says, while
//!   that request waits; bounded per person and request and per computer. It goes on everyone's stream as
//!   `live::Event::Notice` of kind `fine`, so a guest's older Huddle still shows it as a line, and the host's page
//!   draws it at the request.

use super::{Daemon, log};
use crate::together::{self, Frame};
use crate::util;
use anyhow::{Result, anyhow, bail};
use iroh::EndpointId;
use serde_json::{Value, json};
use std::collections::{HashMap, VecDeque};

/// Words one guest may say about one request, at most (a choice: fine, then a change of mind, then once more).
const PER_REQUEST: u32 = 3;
/// Words one computer may send in ten minutes, at most (a choice).
const PER_TEN_MIN: usize = 20;
/// What the band shows of the request, at most (characters).
const SHOWN_MAX: usize = 200;

/// A permission request that waits for the host in the live session joined from here.
#[derive(Debug, Clone)]
pub(super) struct Waiting {
    pub origin: EndpointId,
    pub session: String,
    pub host: String,
    pub agent: String,
    pub label: String,
    pub request: String,
    pub shown: String,
    pub at: i64,
}

/// In memory only.
#[derive(Default)]
pub(super) struct State {
    /// The guest's side: what this person said, by request: fine or not, the words, when, how many times.
    said: HashMap<String, (bool, String, i64, u32)>,
    /// The host's side: how many words each guest said of each request.
    heard: HashMap<(String, String), u32>,
    /// The host's side: when each computer's words came, for `PER_TEN_MIN`.
    from: HashMap<EndpointId, VecDeque<i64>>,
}

fn agent_word(agent: &str) -> String {
    match agent {
        "claude-code" | "claude" | "" => "Claude".into(),
        "codex" => "Codex".into(),
        a => together::plain(a, 20),
    }
}

/// The quiet line: `alice says: fine, I asked for it.`
pub(super) fn fine_line(who: &str, fine: bool, words: &str) -> String {
    let head = if fine { "fine" } else { "deny it" };
    if words.is_empty() {
        return format!("{who} says: {head}.");
    }
    let end = if words.ends_with(['.', '!', '?']) { "" } else { "." };
    format!("{who} says: {head}, {words}{end}")
}

/// What the host's computer can take from a guest now (`Daemon::host_takes`).
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub(super) enum HostTakes {
    Takes,
    Old,
    Away,
}

impl Daemon {
    fn fine_host_takes(&self, origin: &EndpointId) -> HostTakes {
        self.host_takes(origin, together::FINE_FEATURE)
    }

    /// Whether the Huddle on `m` is too old for `feature`: only where it said what it takes (on this link or before) and
    /// that was not among it. One never heard from, or not connected now, is not called old for that.
    pub(super) fn too_old(&self, m: &EndpointId, feature: &str) -> bool {
        self.net().is_some_and(|n| n.peer_known(m) && !n.peer_has(m, feature))
    }

    /// Whether the host's computer `origin` takes a frame that needs `feature` now: it does; its Huddle is too old
    /// (its last presence, on this link or before, did not announce it); or it is not reached on a link that takes
    /// working-together frames right now (asleep, or the link is being made again), which says nothing of its age.
    pub(super) fn host_takes(&self, origin: &EndpointId, feature: &str) -> HostTakes {
        let Some(n) = self.net() else { return HostTakes::Away };
        if self.too_old(origin, feature) {
            return HostTakes::Old;
        }
        if n.together_link(origin) && n.peer_has(origin, feature) { HostTakes::Takes } else { HostTakes::Away }
    }

    /// Whether `id` is the request that waits for the host in the live session joined from here.
    pub(super) fn fine_has(&self, id: &str) -> bool {
        self.live_guest_request().is_some_and(|w| w.request == id)
    }

    /// Keeps, for the record, what `who` said of the request: a note of kind `fine`, the request, fine or not, and
    /// the words apart (`ASIDE_SEP`), each bounded. The record shows it beside the request when it is allowed.
    fn keep_fine(&self, session: &str, request: &str, who: &str, fine: bool, words: &str) {
        let sep = super::decide::ASIDE_SEP;
        let text = format!(
            "{}{sep}{}{sep}{}",
            util::one_line(request, 200),
            if fine { "fine" } else { "deny" },
            together::plain(words, together::MAX_FINE)
        );
        self.hist.with(|h| h.note(session, util::now_ms(), "fine", who, &text));
    }

    /// The guest tells the host: `answer` is `fine` or `deny` (a band key), or `words` with `fine` (the page).
    pub(super) fn fine_act(&self, request: &str, fine: bool, words: &str) -> Result<Value> {
        let w = self.live_guest_request().ok_or_else(|| anyhow!("Nothing waits for the host to allow now."))?;
        if !request.is_empty() && request != w.request {
            bail!("That request waits no more.");
        }
        let host = w.host.clone();
        match self.fine_host_takes(&w.origin) {
            HostTakes::Takes => {}
            HostTakes::Old => {
                return Ok(json!({ "ok": false, "error": "old",
                    "words": format!("{host}'s Huddle is too old to take your word: nothing was sent. Tell {host} yourself.") }));
            }
            HostTakes::Away => {
                return Ok(json!({ "ok": false, "error": "away",
                    "words": format!("{host}'s computer is being reached again: nothing was sent. You can tell {host} once it is.") }));
            }
        }
        let words = together::plain(words, together::MAX_FINE);
        {
            let s = self.fine.lock().unwrap();
            if s.said.get(&w.request).is_some_and(|x| x.3 >= PER_REQUEST) {
                bail!("You told {host} about this request {PER_REQUEST} times already.");
            }
        }
        let f = Frame::Fine { session: w.session.clone(), request: w.request.clone(), fine, words: words.clone() };
        if !self.send_frame(&w.origin, &f) {
            bail!("{host}'s computer is not reached now: nothing was sent.");
        }
        {
            let mut s = self.fine.lock().unwrap();
            let n = s.said.get(&w.request).map_or(0, |x| x.3) + 1;
            s.said.insert(w.request.clone(), (fine, words.clone(), util::now_ms(), n));
        }
        self.together_poke();
        self.keep_fine(&w.session, &w.request, &self.person, fine, &words);
        Ok(json!({ "ok": true, "words": if fine {
            format!("You told {host} it is fine. {host} still answers it.")
        } else {
            format!("You told {host} to deny it. {host} still answers it.")
        } }))
    }

    /// The host's side: a guest's word from their computer `peer`, as person `who`.
    pub(super) fn take_fine(&self, peer: EndpointId, who: &str, session: &str, request: &str, fine: bool, words: &str) {
        let now = util::now_ms();
        {
            let mut s = self.fine.lock().unwrap();
            let q = s.from.entry(peer).or_default();
            q.retain(|t| now - t < 10 * 60_000);
            if q.len() >= PER_TEN_MIN {
                return;
            }
            q.push_back(now);
            let n = s.heard.entry((request.to_string(), who.to_string())).or_default();
            if *n >= PER_REQUEST {
                return;
            }
            *n += 1;
            if s.heard.len() > 500 {
                s.heard.clear();
            }
        }
        if self.live_from_guest(&peer, session, Some(request), "fine", fine_line(who, fine, words)) {
            self.keep_fine(session, request, who, fine, words);
            log(&format!(
                "{who} said {} about a request that waits in a live session hosted here",
                if fine { "fine" } else { "deny it" }
            ));
        }
    }

    /// The strip's wait for a guest (first among the waits: the agent stands still until the host answers).
    pub(super) fn fine_strip(&self, waits: &mut Vec<Value>) {
        let Some(w) = self.live_guest_request() else {
            self.fine.lock().unwrap().said.clear();
            return;
        };
        let said = {
            let mut s = self.fine.lock().unwrap();
            s.said.retain(|r, _| *r == w.request);
            s.said.get(&w.request).cloned()
        };
        let host = &w.host;
        let ag = agent_word(&w.agent);
        let shown = together::plain(&w.shown, SHOWN_MAX);
        let takes = self.fine_host_takes(&w.origin);
        let (old, away) = (takes == HostTakes::Old, takes == HostTakes::Away);
        let line = format!("{ag} waits for {host} to allow: {shown}");
        let keys = if old || away || said.is_some() {
            json!([])
        } else {
            json!([{ "key": "1", "answer": "fine", "label": format!("tell {host} it is fine") },
                   { "key": "2", "answer": "deny", "label": format!("tell {host} to deny") }])
        };
        let said_line = said.as_ref().map(|(fine, words, _, _)| {
            let head =
                if *fine { format!("You told {host} it is fine") } else { format!("You told {host} to deny it") };
            if words.is_empty() { format!("{head}. {host} still answers it.") } else { format!("{head}: {words}") }
        });
        waits.insert(
            0,
            json!({
                "id": w.request, "kind": "fine", "host": host, "from": host, "session": w.session, "label": w.label,
                "agent": ag, "shown": w.shown, "at": w.at, "line": line, "keys": keys, "old": old, "away": away,
                "said": said_line, "fine": said.as_ref().map(|x| x.0),
                "note": if old {
                    format!("{host}'s Huddle is too old to take your word here. Tell {host} yourself.")
                } else if away {
                    format!("{host}'s computer is being reached again. You can tell {host} once it is.")
                } else {
                    format!("{host} answers it on {host}'s computer. Your word goes to {host}, not to {ag}.")
                },
            }),
        );
    }

    /// `/answer` on the band while a request waits for the host: `fine`, `deny`, or words (it is fine, with them).
    pub(super) fn fine_band_answer(&self, first: &Value, args: &str) -> Option<Value> {
        if first["kind"] != "fine" {
            return None;
        }
        let id = first["id"].as_str()?;
        let a = args.trim();
        let r = match a.to_lowercase().as_str() {
            "" => {
                return Some(
                    json!({ "ok": true, "words": format!("{}  (/answer fine, or /answer deny, with your words after it)", first["line"].as_str().unwrap_or_default()) }),
                );
            }
            "fine" | "1" | "yes" => self.fine_act(id, true, ""),
            "deny" | "2" | "no" => self.fine_act(id, false, ""),
            l if l.starts_with("fine ") => self.fine_act(id, true, &a[5..]),
            l if l.starts_with("deny ") => self.fine_act(id, false, &a[5..]),
            _ => {
                return Some(
                    json!({ "ok": false, "words": "/answer fine, or /answer deny, with your words after it." }),
                );
            }
        };
        Some(r.unwrap_or_else(|e| json!({ "ok": false, "words": format!("{e:#}") })))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_line_says_whose_word_it_is() {
        assert_eq!(fine_line("alice", true, ""), "alice says: fine.");
        assert_eq!(fine_line("alice", true, "I asked for it"), "alice says: fine, I asked for it.");
        assert_eq!(fine_line("alice", false, "not the tests!"), "alice says: deny it, not the tests!");
    }
}
