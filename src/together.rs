//! Working together, the part both ends of the wire and every surface share (docs/together.md is the contract): the
//! frames teammates' Huddles send each other about knocks, looking and the mark that someone writes, the acts a
//! surface may ask for, and the words a teammate typed made plain.
//!
//! The frames go in one `Wire::Together`, only on a link whose other end announced `FEATURE` on it. Inside it, a kind
//! this engine does not know is read as `Frame::Unknown` and ignored, so later kinds need no new feature string.

use serde::{Deserialize, Serialize};

/// Announced by an engine that takes `Wire::Together`.
pub const FEATURE: &str = "together-v1";

/// A knock's words, at most (characters).
pub const MAX_WORDS: usize = 500;
/// A session's label as carried, at most (characters).
pub const MAX_LABEL: usize = 80;
/// How long a knock waits at most, also while the session runs on (a choice: a working day).
pub const KNOCK_MAX_MS: i64 = 8 * 3600 * 1000;
/// "In 10 minutes".
pub const LATER_MS: i64 = 10 * 60 * 1000;
/// After this long without a word from the person asked, the asker reads "It shows where alice is since ..." (a
/// choice, as the design says).
pub const QUIET_AFTER_MS: i64 = 2 * 60 * 1000;
/// A mark that someone writes is gone this long after the last word of it (a choice: "about 3 s").
pub const MARK_TTL_MS: i64 = 3000;
/// While someone writes, their Huddle says so again this often, so a lost "stopped" still ends within `MARK_TTL_MS`.
pub const MARK_EVERY_MS: i64 = 1000;
/// Without a "writing" act for this long, the writer counts as stopped (a choice, under `MARK_TTL_MS`).
pub const WRITING_IDLE_MS: i64 = 1500;
/// Knocks one person may send another, at most one in this time (a choice).
pub const KNOCK_GAP_MS: i64 = 10_000;
/// Knocks one person may send in an hour, at most (a choice).
pub const KNOCKS_PER_HOUR: usize = 30;
/// Knocks kept waiting from one teammate, at most: past it the oldest goes (a choice).
pub const MAX_WAITING_FROM_ONE: usize = 20;
/// An act's body, at most (bytes).
pub const MAX_ACT_BODY: usize = 4096;
/// Mark frames taken from one teammate's computer in a second, at most; more are dropped (a choice).
pub const MARKS_IN_PER_SEC: usize = 20;
/// Streams of the strip open at once on the local programs' socket, at most (a choice).
pub const MAX_STREAMS: usize = 8;

/// One frame between teammates' Huddles about working together. `k` names its kind.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "k", rename_all = "snake_case")]
pub enum Frame {
    /// From the asker's computer to each computer of the person asked: come and look (`kind` "knock", the asker is
    /// the host), or let me look with you (`kind` "share", the asker wants to look at the host's session).
    Knock(Knock),
    /// From a computer of the person asked back to the asker's: where the knock is now (`arrived`, `shown`,
    /// `on_my_way`, `later`, `not_now`, `looking`, `shared`).
    Stage {
        id: String,
        stage: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        until: Option<i64>,
    },
    /// From the asker's computer: the knock waits no more (`withdrawn`, `ended`, `expired`, `instead:NAME`).
    Withdraw { id: String, why: String },
    /// From a follower's computer to the host's: I look at `session` now (`on`), or no longer.
    Look { session: String, on: bool },
    /// From the host's computer to a follower's: how the session it looks at stands (`ok` false: it may not look, `why`).
    Room(Room),
    /// The mark that someone writes in `session`: never the words. From a writer's computer to the host's, and from the
    /// host's to the others in the session (then `who` is the writer).
    Mark { session: String, who: String, on: bool },
    /// From a guest's computer to the host's, about the wheel of the live session `session`: `ask`, `withdraw`, `take`
    /// (yes to an offer), `not_now`. The host's Huddle decides; how it stands comes back in the session's own state.
    Wheel { session: String, what: String },
    /// Writing together in a live session: a change to a shown box, the whole box, or asking for it (`together_text`).
    Text(crate::together_text::TextFrame),
    /// A kind this engine does not know: ignored.
    #[serde(other)]
    Unknown,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Knock {
    pub id: String,
    /// `knock` or `share`.
    pub kind: String,
    pub from: String,
    pub to: String,
    /// The session's person, and the session (its activity id) and label.
    pub host: String,
    pub session: String,
    pub label: String,
    pub words: String,
    pub at: i64,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct Room {
    pub session: String,
    pub label: String,
    pub ok: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub why: Option<String>,
    /// Who looks at it now, who writes in it now, who drives it (None: the host).
    #[serde(default)]
    pub follows: Vec<String>,
    #[serde(default)]
    pub writing: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub drives: Option<String>,
}

/// What a surface asks for (`POST /act` on the local programs' socket, `POST /api/together/act` on the page, and
/// `huddle knock`, `look`, `answer`). `act` names it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "act", rename_all = "snake_case")]
pub enum Act {
    Knock {
        to: String,
        #[serde(default)]
        session: Option<String>,
        #[serde(default)]
        words: String,
    },
    Answer {
        id: String,
        answer: String,
    },
    Withdraw {
        id: String,
    },
    Instead {
        id: String,
        to: String,
    },
    Look {
        host: String,
        #[serde(default)]
        session: Option<String>,
        #[serde(default)]
        words: String,
    },
    StopLooking {
        #[serde(default)]
        session: Option<String>,
    },
    Writing {
        session: String,
        on: bool,
    },
    Quiet {
        on: bool,
    },
    Share {
        session: String,
        with: String,
    },
    // Named by the contract, built by later lanes: answered "not yet".
    Suggest {},
    SuggestionEnd {},
    AskWheel {},
    OfferWheel {},
    TakeWheel {},
    GiveBack {},
    Point {},
    TellFine {},
    Decide {},
    Leave {},
}

/// A teammate's words, plain: every control character (line ends too), the line and paragraph separators and the
/// bidirectional overrides become a space, a terminal's escape sequences go whole, runs of spaces become one, at most
/// `max` characters.
pub fn plain(s: &str, max: usize) -> String {
    let mut out = String::new();
    let mut chars = s.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\u{1b}' {
            // ESC [ ... final byte, or ESC and one more.
            if chars.peek() == Some(&'[') {
                chars.next();
                while let Some(&n) = chars.peek() {
                    chars.next();
                    if ('\u{40}'..='\u{7e}').contains(&n) {
                        break;
                    }
                }
            } else {
                chars.next();
            }
            out.push(' ');
            continue;
        }
        let odd = c.is_control()
            || matches!(c, '\u{2028}' | '\u{2029}' | '\u{200e}' | '\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}');
        out.push(if odd { ' ' } else { c });
    }
    let mut squeezed = String::new();
    for w in out.split(' ').filter(|w| !w.is_empty()) {
        if !squeezed.is_empty() {
            squeezed.push(' ');
        }
        squeezed.push_str(w);
    }
    squeezed.chars().take(max).collect()
}

/// "13:02", local time.
pub fn hhmm(ms: i64) -> String {
    crate::render::hhmm(ms)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_kind_from_a_later_huddle_is_read_and_ignored() {
        let f: Frame = serde_json::from_str(r#"{"k":"point","file":"retry.py","line":11}"#).unwrap();
        assert_eq!(f, Frame::Unknown);
        let f: Frame =
            serde_json::from_str(r#"{"k":"mark","session":"S","who":"bob","on":true,"later":"field"}"#).unwrap();
        assert_eq!(f, Frame::Mark { session: "S".into(), who: "bob".into(), on: true });
    }

    #[test]
    fn plain_words_hold_no_control_and_no_escape() {
        assert_eq!(plain("bo\u{1b}[31mb\u{7}\nis\u{202e}here", 100), "bo b is here");
        assert_eq!(plain("  a\t\tb  ", 100), "a b");
        assert_eq!(plain("abcdef", 3), "abc");
    }
}
