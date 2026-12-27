//! The add-on's commands for the wheel, decisions and the record (docs/claude-code-addon.md, "Commands"): `/drive`,
//! `/back` (with `send`), `/why`, `/decide` and `/record`, typed in a person's own Claude Code. Each is the band's
//! word for something Huddle already does elsewhere, and goes through the same function the page uses: the wheel
//! (`wheel.rs`, `drive.rs`), a person's decision (`decide.rs`, `guestdecide.rs`) and the record (`decide.rs`). Nothing
//! here gives a right the page would not: a pass still needs Huddle's window, a take-back is the host's alone, and a
//! guest's words reach the host only as the frames those files send.

use super::Daemon;
use serde_json::{Value, json};
use std::sync::Arc;

fn said(words: impl Into<String>) -> Value {
    json!({ "ok": true, "words": words.into() })
}

fn no(words: impl Into<String>) -> Value {
    json!({ "ok": false, "words": words.into() })
}

fn res(r: anyhow::Result<String>) -> Value {
    match r {
        Ok(w) => said(w),
        Err(e) => no(format!("{e:#}")),
    }
}

/// The strip's id for the host's offer of the wheel: there is at most one at a time, for the session joined.
pub(super) const OFFER_ID: &str = "wheel-offer";

/// Counted turns go from 1 to this, as on the page.
const MAX_TURNS: u32 = 20;

impl Daemon {
    /// The session this person is in as a guest now (joined from the page or the band): session, host, label, whether
    /// Huddle runs it live on the host's computer.
    fn bc_guest(&self) -> Option<(String, String, String, bool)> {
        let (session, host, label) = {
            let st = self.joined.lock().unwrap();
            let g = st.as_guest.as_ref()?;
            let v = g.view.as_ref().filter(|v| v.joined)?;
            (g.session.clone(), g.host.clone(), v.label.clone())
        };
        let live = self.live_guest_host(&session).is_some_and(|(_, _, s)| s == session);
        Some((session, host, label, live))
    }

    /// The session hosted here that the band's commands are about. With the add-on every Claude Code session is
    /// hosted from its start, so "this one" alone would miss the live session a teammate joined: first the one where a
    /// guest drives, then this Claude Code session if someone joined it, then the one session someone joined, then this
    /// one, then the only one.
    fn bc_hosted(&self, me: Option<&(String, String)>) -> Option<(String, String)> {
        let all: Vec<(String, String, bool, bool)> = {
            let st = self.joined.lock().unwrap();
            st.hosted
                .values()
                .map(|h| {
                    let drives = matches!(h.driver, super::joined::Driver::Guest { .. });
                    (h.session.clone(), h.label.clone(), drives, !h.guests.is_empty())
                })
                .collect()
        };
        let mine = me.and_then(|(id, _)| self.hosted_one(Some(id)).ok());
        if let [(id, label, ..)] = all.iter().filter(|h| h.2).collect::<Vec<_>>().as_slice() {
            return Some((id.clone(), label.clone()));
        }
        if let Some(m) = &mine
            && all.iter().any(|h| h.0 == m.0 && h.3)
        {
            return mine;
        }
        if let [(id, label, ..)] = all.iter().filter(|h| h.3).collect::<Vec<_>>().as_slice() {
            return Some((id.clone(), label.clone()));
        }
        mine.or_else(|| self.hosted_one(None).ok())
    }

    /// The host's offer of the wheel of the live session joined from here, as a wait for the band: "bob offers you the
    /// wheel of web-bob.  1 take it  3 not now". The page draws its own (wheel.js), so room.js leaves it out.
    pub(super) fn offer_strip(&self, waits: &mut Vec<Value>) {
        let Some((host, label, driver, Some(w))) = self.live_guest_wheel() else { return };
        if w.offered.as_deref() != Some(self.person.as_str()) || driver.as_deref() == Some(self.person.as_str()) {
            return;
        }
        waits.insert(
            0,
            json!({
                "id": OFFER_ID, "kind": "wheel", "from": host,
                "line": format!("{host} offers you the wheel of {label}."),
                "keys": [
                    { "key": "1", "label": "take it", "answer": "take" },
                    { "key": "3", "label": "not now", "answer": "not_now" },
                ],
            }),
        );
    }

    /// `/answer take`, `/answer not now`, or a key, to the offer of the wheel.
    pub(super) fn offer_band_answer(&self, first: &Value, args: &str) -> Option<Value> {
        if first["kind"] != "wheel" {
            return None;
        }
        Some(match args.trim().to_lowercase().as_str() {
            "take" | "take it" | "1" | "yes" => res(self.wheel_guest_offer(true)),
            "not now" | "not_now" | "3" | "no" => res(self.wheel_guest_offer(false)),
            _ => no(format!("{}  (/answer take, or /answer not now)", first["line"].as_str().unwrap_or_default())),
        })
    }

    /// `/drive`, `/back`, `/why`, `/decide`, `/record`. `args` are the person's words after the command.
    pub(super) async fn band_more(self: &Arc<Self>, me: Option<&(String, String)>, cmd: &str, args: &str) -> Value {
        let args = args.trim();
        let (word, rest) = args.split_once(char::is_whitespace).map_or((args, ""), |(a, b)| (a, b.trim()));
        match cmd {
            "drive" => self.bc_drive(me, word, rest),
            "back" => self.bc_back(me, word, rest),
            "why" => self.bc_why(me, args),
            "decide" => self.bc_decide(args),
            "record" => self.bc_record(me),
            other => no(format!("Huddle knows no /{other}.")),
        }
    }

    /// `/drive` (a guest asks for the wheel), `/drive withdraw`, `/drive yes` or `/drive not now` (to an offer), `/drive
    /// NAME [TURNS]` (the host lets NAME drive, or offers it: Huddle's window the first time).
    fn bc_drive(self: &Arc<Self>, me: Option<&(String, String)>, word: &str, rest: &str) -> Value {
        let guest = self.bc_guest();
        let host_of = self.bc_hosted(me);
        match (word, &guest) {
            ("withdraw", Some(_)) => return res(self.wheel_guest_ask(false)),
            ("yes" | "take" | "take it", Some(_)) => return res(self.wheel_guest_offer(true)),
            ("not", Some(_)) if rest == "now" => return res(self.wheel_guest_offer(false)),
            ("", Some((_, host, label, live))) => {
                if self.guest_drives(&guest.as_ref().unwrap().0) == Some(true) {
                    return said(format!("You drive {label} already. /back gives the wheel back to {host}."));
                }
                if !live {
                    return no(format!(
                        "{host} runs {label} in their own Claude Code: ask {host} with /tell, and {host} lets you \
                         drive with /drive {}.",
                        self.person
                    ));
                }
                return match self.wheel_guest_ask(true) {
                    Ok(w) => said(format!("{w} /drive withdraw takes the ask back.")),
                    Err(e) => no(format!("{e:#}")),
                };
            }
            ("", None) if host_of.is_some() => {
                return no(
                    "Whom? /drive NAME lets a teammate in this session drive it. /drive NAME 3 for three turns.",
                );
            }
            ("", None) => {
                return no("You are in no teammate's session: /look NAME first, then /drive asks for the wheel.");
            }
            _ => {}
        }
        let Some((id, label)) = host_of else {
            return no("You host no session here that someone joined: /drive NAME is for the host.");
        };
        let person = crate::util::slug(word);
        let turns = match rest {
            "" => None,
            n => match n.parse::<u32>() {
                Ok(n) if (1..=MAX_TURNS).contains(&n) => Some(n),
                _ => return no(format!("Counted turns go from 1 to {MAX_TURNS}, as /drive {person} 3.")),
            },
        };
        let r = if self.is_live(&id) {
            let asked = self.wheel_info(&id).is_some_and(|w| w.asked.iter().any(|p| *p == person));
            let then = if asked { String::new() } else { format!(" Then {person} says yes or not now.") };
            self.wheel_let(&id, &person, turns, false).map(|(w, c)| match c {
                Some(c) if !c.code.is_empty() => {
                    format!("Huddle's window asks you first: type {} into it.{then}", c.code)
                }
                _ => w,
            })
        } else {
            if turns.is_some() {
                return no(format!(
                    "Counted turns are for a session Huddle runs live. /drive {person} lets {person} drive {label} \
                     until you take it back."
                ));
            }
            self.pass(&person, Some(&id), 60, true, None, false).map(|c| {
                format!("Huddle's window asks you first: type {} into it. /back takes it back at once.", c.code)
            })
        };
        match r {
            Ok(w) => said(w),
            Err(e) => no(plain_err(&format!("{e:#}"), &person, &label)),
        }
    }

    /// `/back`: the host takes the wheel back at once, or the guest who drives gives it back. `/back send TEXT`: the
    /// host takes it back and the add-on sends TEXT (what was in the prompt box) as the host's prompt; the guest who
    /// drives sends TEXT as their last prompt, then gives the wheel back.
    fn bc_back(self: &Arc<Self>, me: Option<&(String, String)>, word: &str, rest: &str) -> Value {
        let send = word == "send";
        let text = if send { rest } else { "" };
        if let Some((session, host, _, _)) = self.bc_guest()
            && self.guest_drives(&session) == Some(true)
        {
            if send {
                if text.is_empty() {
                    return no("Write your last prompt first, then /back send.");
                }
                return res(self.wheel_give_back_after(text));
            }
            let _ = host;
            return res(self.live_guest_give_back());
        }
        let guest = self.bc_guest();
        let Some((id, label)) = self.bc_hosted(me) else {
            return match guest {
                Some((_, host, label, _)) => {
                    no(format!("You do not drive {label}: {host} does. /drive asks for the wheel."))
                }
                None => no("Nobody else drives here, and you drive no teammate's session."),
            };
        };
        match self.take(Some(&id), false) {
            // A guest elsewhere who types /back means that session, not their own one nobody else drives.
            Ok(w) if w.starts_with("You drive") && w.contains("already") && guest.is_some() && !send => {
                let (_, host, l, _) = guest.unwrap();
                no(format!("You do not drive {l}: {host} does. /drive asks for the wheel."))
            }
            Ok(w) if w.starts_with("You drive") && w.contains("already") => {
                if send && !text.is_empty() {
                    json!({ "ok": true, "words": format!("You drive {label} already: sent as your prompt."), "submit": text })
                } else {
                    said(format!("You drive {label} already."))
                }
            }
            Ok(w) => {
                let first = w.lines().next().unwrap_or_default().to_string();
                let words = format!("{first} /why WORDS tells them why, if you like.");
                if send && !text.is_empty() {
                    json!({ "ok": true, "words": words, "submit": text })
                } else {
                    said(words)
                }
            }
            Err(e) => no(format!("{e:#}")),
        }
    }

    /// `/why WORDS`, after a take-back: every guest reads it as the host's words.
    fn bc_why(&self, me: Option<&(String, String)>, words: &str) -> Value {
        if words.is_empty() {
            return no("/why WORDS: after /back, tells whoever drove why you took the wheel back.");
        }
        let Some((id, label)) = self.bc_hosted(me) else {
            return no("You host no session here: /why is the host's, after /back.");
        };
        if !self.is_live(&id) {
            return no(format!("{label} runs in your own Claude Code: write it to them with /tell NAME words."));
        }
        res(self.wheel_why(&id, words))
    }

    /// `/decide WORDS`: a decision, in this person's own words, in the session they are in (as its guest or its host).
    fn bc_decide(&self, words: &str) -> Value {
        if words.is_empty() {
            return no(
                "/decide WORDS writes down what you decided, as yours. Only what a person writes is a decision.",
            );
        }
        let session = self.bc_guest().map(|g| g.0).unwrap_or_default();
        match self.decide(&session, words) {
            Ok(w) => said(w),
            Err(e) => {
                let e = format!("{e:#}");
                if e.contains("live session") && !e.contains("ended") {
                    no(
                        "Decisions are written down in a session Huddle runs live, as its host or its guest: there is none \
                        here now.",
                    )
                } else {
                    no(e)
                }
            }
        }
    }

    /// `/record`: what happened in the session this person looks at, or this one, counted, as kept on this computer.
    fn bc_record(&self, me: Option<&(String, String)>) -> Value {
        let mut tried: Vec<String> = Vec::new();
        if let Some((s, ..)) = self.bc_guest() {
            tried.push(s);
        }
        if let Some(l) =
            self.together_strip()["sessions"].as_array().and_then(|a| a.iter().find(|x| x["mine"] == false))
            && let Some(s) = l["session"].as_str()
        {
            tried.push(s.into());
        }
        if let Some((id, _)) = self.bc_hosted(me) {
            tried.push(id);
        }
        if let Some((id, _)) = me {
            tried.push(id.clone());
        }
        for s in tried {
            if let Ok(r) = self.record_of(&s) {
                // Lines for the transcript only: the band's one line would cut them.
                return json!({ "ok": true, "words": super::decide::record_text(&r, &self.machine), "quiet": true });
            }
        }
        no("Huddle keeps no record of this session yet: it begins with the first turn Huddle sees.")
    }
}

/// An error from a pass, in the band's plain words.
fn plain_err(e: &str, person: &str, label: &str) -> String {
    if e.contains("has not joined") {
        return format!(
            "{person} has not joined {label}: {person} looks first (/look in their Claude Code, or Join on the page)."
        );
    }
    e.to_string()
}
