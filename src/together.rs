//! Working together, the part both ends of the wire and every surface share (docs/together.md is the contract): the
//! frames teammates' Huddles send each other about knocks, looking and the mark that someone writes, the acts a
//! surface may ask for, and the words a teammate typed made plain.
//!
//! The frames go in one `Wire::Together`, only on a link whose other end announced `FEATURE` on it. Inside it, a kind
//! this engine does not know is read as `Frame::Unknown` and ignored, so later kinds need no new feature string.

use serde::{Deserialize, Serialize};

/// Announced by an engine that takes `Wire::Together`.
pub const FEATURE: &str = "together-v1";
/// Announced by an engine that takes an agent's question for its person (`Frame::Ask`, `Frame::AskBack`): a
/// together-v1 engine without it would ignore the question without a word, so it is never sent there.
pub const ASK_FEATURE: &str = "ask-person-v1";
/// An agent's question to a person, at most (characters).
pub const MAX_QUESTION: usize = 500;
/// A person's answer to it, at most (characters).
pub const MAX_ANSWER: usize = 1000;
/// Announced by an engine that takes a guest's word about a request that waits for the host (`Frame::Fine`): a
/// together-v1 engine without it would drop the word without a sign, so the guest is told instead.
pub const FINE_FEATURE: &str = "fine-v1";
/// Announced by an engine that takes a guest's ask to go on before their rights run out (`Frame::Longer`).
pub const LONGER_FEATURE: &str = "longer-v1";
/// Not announced: an engine with it says in the session's `Info` who answers for the host (`Info::answers`). The name is
/// for tests, where an engine stands in for one without it.
pub const ANSWERS_FEATURE: &str = "answers-v1";
/// Announced by an engine that takes a decision a guest wrote down (`Frame::Decided`).
pub const DECIDE_FEATURE: &str = "decide-v1";
/// A guest's word with "it is fine" or "deny it", at most (characters).
pub const MAX_FINE: usize = 300;

/// A knock's words, at most (characters).
pub const MAX_WORDS: usize = 500;
/// A session's label as carried, at most (characters).
pub const MAX_LABEL: usize = 80;
/// How long a knock waits at most, also while the session runs on (a choice: a working day).
pub const KNOCK_MAX_MS: i64 = 8 * 3600 * 1000;
/// "In 10 minutes".
pub const LATER_MS: i64 = 10 * 60 * 1000;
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
#[cfg_attr(not(unix), allow(dead_code))]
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
    /// From the asking agent's person's computer to each computer of the person asked: an agent's question, sent on
    /// by its own person (`ask_person`; src/daemon/askperson.rs).
    Ask(AskFrame),
    /// From a computer of the person asked back to the asker's: where the question is (`arrived`, `shown`, `not_now`,
    /// `answered` with the answer's words).
    AskBack {
        id: String,
        stage: String,
        #[serde(default, skip_serializing_if = "String::is_empty")]
        words: String,
    },
    /// From a guest's computer to the host's, about the wheel of the live session `session`: `ask`, `withdraw`, `take`
    /// (yes to an offer), `not_now`. The host's Huddle decides; how it stands comes back in the session's own state.
    Wheel { session: String, what: String },
    /// From a guest's computer to the host's: the guest's word about the permission request `request` that waits for
    /// the host in the live session `session` (`fine`: it is fine, or deny it, with optional `words`). Gives no right:
    /// the host reads it at the request and still answers alone (src/daemon/fine.rs).
    /// From a guest's computer to the host's: a decision the guest wrote down in the live session `session`, in their
    /// own words (src/daemon/guestdecide.rs). The host's Huddle puts it on everyone's stream with the guest's name.
    Decided { session: String, words: String },
    Fine {
        session: String,
        request: String,
        fine: bool,
        #[serde(default, skip_serializing_if = "String::is_empty")]
        words: String,
    },
    /// A guest whose rights in the live session `session` run out asks its host to let them go on (`what`: `ask`), or
    /// the host says not now (`no`). It gives no right (src/daemon/longer.rs). Only on links that announced
    /// `LONGER_FEATURE`.
    Longer { session: String, what: String },
    /// Writing together in a live session: a change to a shown box, the whole box, or asking for it (`together_text`).
    Text(crate::together_text::TextFrame),
    /// A person points at a line of a session (`daemon::point`): from the pointer's computer to the host's, and from
    /// the host's to the others in the session. Only on links that announced `POINT_FEATURE`.
    Point(Pointed),
    /// That point is gone (taken back, its turn passed, its person left).
    Unpoint { session: String, id: String },
    /// A guest's computer that holds no points of `session` asks the host's for them (after a restart).
    PointsWant { session: String },
    /// From a follower's computer to each computer of the person followed: I follow your view now (`on`), or no longer.
    Follow { on: bool },
    /// From the computers of the person followed to each follower's: where their view is now, only when the follower
    /// may see that session (`can` false: somewhere the follower cannot see, and nothing more).
    Where(Where),
    /// A task, and those of its events the sender may pass on (`tasks.rs`, `daemon/tasks.rs`). Only on links that
    /// announced `tasks::FEATURE`.
    Task(Box<crate::tasks::Sync>),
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

/// An agent's question for a person: who asks (`from`, whose agent it is), whom, from which session.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AskFrame {
    pub id: String,
    pub from: String,
    pub to: String,
    /// The asking agent's kind as people say it ("Claude", "Codex").
    pub agent: String,
    pub session: String,
    pub label: String,
    pub question: String,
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

/// A line someone points at, and why. `place`: `turn` (the Turn view's lines), `file` (a file's lines), `answer` (a
/// line of the agent's answer). `turn`: when that turn's prompt was given (ms), or 0 for a file named from a terminal.
/// `text`: the line as the pointer saw it; empty when it came from a terminal (`/point retry.py:11`).
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct Pointed {
    pub id: String,
    pub session: String,
    pub who: String,
    pub place: String,
    #[serde(default)]
    pub file: String,
    #[serde(default)]
    pub line: u32,
    #[serde(default)]
    pub text: String,
    #[serde(default)]
    pub turn: i64,
    #[serde(default)]
    pub words: String,
    #[serde(default)]
    pub at: i64,
}

/// Where a followed person's view is: the session (activity id), the level (`session`, `turn`, `file`), the turn (its
/// prompt's time, ms) and the file.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct Where {
    #[serde(default)]
    pub can: bool,
    #[serde(default)]
    pub session: String,
    #[serde(default)]
    pub level: String,
    #[serde(default)]
    pub turn: i64,
    #[serde(default)]
    pub file: String,
}

/// Announced by an engine that takes the pointing and following frames (`Point`, `Unpoint`, `PointsWant`, `Follow`,
/// `Where`). A teammate's Huddle without it is not sent them; the page says it is too old to see points.
pub const POINT_FEATURE: &str = "point-v1";
/// A point's words, at most (characters): "a few words".
pub const MAX_POINT_WORDS: usize = 200;
/// The line pointed at, as carried, at most (characters).
pub const MAX_POINT_TEXT: usize = 300;
/// A file's name in a point, at most (characters).
pub const MAX_POINT_FILE: usize = 200;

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
    /// Answers an agent's question in words (`ask_person`): the person asked, or the agent's own person letting it go
    /// is `answer` (send, hold) on `Answer`.
    AskAnswer {
        id: String,
        #[serde(default)]
        words: String,
    },
    // Named by the contract, built by later lanes: answered "not yet".
    Suggest {},
    SuggestionEnd {},
    AskWheel {},
    OfferWheel {},
    TakeWheel {},
    GiveBack {},
    /// Point at a line of `session` (the page, `/point` in the add-on, `huddle point`): see `Pointed`. `session`
    /// empty: the session this person looks at or hosts now.
    Point {
        #[serde(default)]
        session: String,
        #[serde(default)]
        place: String,
        #[serde(default)]
        file: String,
        #[serde(default)]
        line: u32,
        #[serde(default)]
        text: String,
        #[serde(default)]
        turn: i64,
        #[serde(default)]
        words: String,
    },
    /// Take one's own point in `session` back (empty: wherever it is).
    Unpoint {
        #[serde(default)]
        session: String,
    },
    /// Follow a person's view (`who`), or stop following (`who` empty).
    Follow {
        #[serde(default)]
        who: String,
    },
    /// A guest tells the host of the live session they are in that the request waiting there is fine (`fine`), or
    /// to deny it, with optional `words` (src/daemon/fine.rs). `request` empty: the one that waits now.
    TellFine {
        #[serde(default)]
        request: String,
        #[serde(default)]
        fine: bool,
        #[serde(default)]
        words: String,
    },
    /// Write down a decision in a live session one hosts or is a guest of (`session` empty: the one this computer
    /// hosts live, or is in). In one's own words (src/daemon/decide.rs, guestdecide.rs).
    Decide {
        #[serde(default)]
        session: String,
        #[serde(default)]
        words: String,
    },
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
            } else if matches!(chars.peek(), Some(']' | 'P' | 'X' | '^' | '_')) {
                // A string (a window title, a link): to its end, BEL or ESC \, or the end of the words.
                chars.next();
                while let Some(n) = chars.next() {
                    if n == '\u{7}' || (n == '\u{1b}' && chars.next_if_eq(&'\\').is_some()) {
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

/// A line of code as carried: as `plain`, but a tab becomes spaces and the indent is kept (it is code).
pub fn plain_line(s: &str, max: usize) -> String {
    let lead = s.len() - s.trim_start_matches([' ', '\t']).len();
    let indent: String = s[..lead].chars().map(|c| if c == '\t' { "    " } else { " " }).collect();
    let rest = plain(&s[lead..], max);
    let mut out = indent.chars().take(max.saturating_sub(rest.chars().count()).min(64)).collect::<String>();
    out.push_str(&rest);
    out
}

/// An id or a session as carried, at most (bytes): a ULID or a UUID is far less.
pub const MAX_ID: usize = 64;
/// Names in one room frame, at most (a choice: far more than a team).
pub const MAX_ROOM_NAMES: usize = 32;
/// The stages a computer of the person asked may say.
pub const STAGES: [&str; 7] = ["arrived", "shown", "on_my_way", "later", "not_now", "looking", "shared"];

fn short_id(s: &str) -> bool {
    !s.is_empty() && s.len() <= MAX_ID && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

impl Frame {
    /// A frame from a teammate's computer, held to what this engine takes: ids and sessions short and plain, words
    /// and labels made plain and cut, names as names, lists bounded, a time never later than `now` and a "later"
    /// carrying no time of the other computer's clock (the asker counts the 10 minutes itself). None: dropped whole.
    pub fn tidy(self, now: i64) -> Option<Frame> {
        let names = |v: Vec<String>| -> Vec<String> {
            let mut v: Vec<String> =
                v.iter().take(MAX_ROOM_NAMES).map(|n| crate::util::slug(n)).filter(|n| !n.is_empty()).collect();
            v.sort();
            v.dedup();
            v
        };
        Some(match self {
            Frame::Knock(mut k) => {
                if !short_id(&k.id) || !short_id(&k.session) || !matches!(k.kind.as_str(), "knock" | "share") {
                    return None;
                }
                k.words = plain(&k.words, MAX_WORDS);
                k.label = plain(&k.label, MAX_LABEL);
                k.from = crate::util::slug(&k.from);
                k.to = crate::util::slug(&k.to);
                k.host = crate::util::slug(&k.host);
                k.at = k.at.clamp(0, now);
                Frame::Knock(k)
            }
            Frame::Stage { id, stage, .. } => {
                if !short_id(&id) || !STAGES.contains(&stage.as_str()) {
                    return None;
                }
                Frame::Stage { id, stage, until: None }
            }
            Frame::Withdraw { id, why } => {
                if !short_id(&id) {
                    return None;
                }
                let why = match why.split_once(':') {
                    Some(("instead", who)) => format!("instead:{}", crate::util::slug(who)),
                    _ => plain(&why, 40),
                };
                Frame::Withdraw { id, why }
            }
            Frame::Look { session, on } => {
                if !short_id(&session) {
                    return None;
                }
                Frame::Look { session, on }
            }
            Frame::Wheel { session, what } => {
                if !short_id(&session) || !matches!(what.as_str(), "ask" | "withdraw" | "take" | "not_now") {
                    return None;
                }
                Frame::Wheel { session, what }
            }
            Frame::Longer { session, what } => {
                if !short_id(&session) || !matches!(what.as_str(), "ask" | "no") {
                    return None;
                }
                Frame::Longer { session, what }
            }
            Frame::Decided { session, words } => {
                let words = plain(&words, 400);
                if !short_id(&session) || words.is_empty() {
                    return None;
                }
                Frame::Decided { session, words }
            }
            Frame::Fine { session, request, fine, words } => {
                if !short_id(&session) || !short_id(&request) {
                    return None;
                }
                Frame::Fine { session, request, fine, words: plain(&words, MAX_FINE) }
            }
            Frame::Room(r) => {
                if !short_id(&r.session) {
                    return None;
                }
                Frame::Room(Room {
                    session: r.session,
                    label: plain(&r.label, MAX_LABEL),
                    ok: r.ok,
                    why: r.why.map(|w| plain(&w, 200)).filter(|w| !w.is_empty()),
                    follows: names(r.follows),
                    writing: names(r.writing),
                    drives: r.drives.map(|d| crate::util::slug(&d)).filter(|d| !d.is_empty()),
                })
            }
            Frame::Mark { session, who, on } => {
                let who = crate::util::slug(&who);
                if !short_id(&session) || who.is_empty() {
                    return None;
                }
                Frame::Mark { session, who, on }
            }
            // Seeing each other type: its own lane holds it (src/daemon/writing.rs, `take_text`).
            Frame::Text(t) => {
                if !short_id(&t.session) {
                    return None;
                }
                Frame::Text(t)
            }
            Frame::Ask(mut a) => {
                if !short_id(&a.id) || !short_id(&a.session) {
                    return None;
                }
                a.from = crate::util::slug(&a.from);
                a.to = crate::util::slug(&a.to);
                a.agent = plain(&a.agent, 20);
                a.label = plain(&a.label, MAX_LABEL);
                a.question = plain(&a.question, MAX_QUESTION);
                a.at = a.at.clamp(0, now);
                if a.question.is_empty() || a.from.is_empty() {
                    return None;
                }
                Frame::Ask(a)
            }
            Frame::AskBack { id, stage, words } => {
                if !short_id(&id) || !matches!(stage.as_str(), "arrived" | "shown" | "not_now" | "answered") {
                    return None;
                }
                let words = plain(&words, MAX_ANSWER);
                if stage == "answered" && words.is_empty() {
                    return None;
                }
                Frame::AskBack { id, stage, words }
            }
            Frame::Point(p) => {
                if !short_id(&p.id) || !short_id(&p.session) || !matches!(p.place.as_str(), "turn" | "file" | "answer")
                {
                    return None;
                }
                let who = crate::util::slug(&p.who);
                if who.is_empty() {
                    return None;
                }
                let file_text = p.place != "file";
                Frame::Point(Pointed {
                    id: p.id,
                    session: p.session,
                    who,
                    place: p.place,
                    file: plain(&p.file, MAX_POINT_FILE),
                    line: p.line.min(10_000_000),
                    // A file's own text stays on its host's computer (a guest sees the shape of its lines): a point
                    // at a line of a file carries its number, never its text. The host's Huddle reads the line from
                    // its own checkout for its own person.
                    text: if file_text { plain_line(&p.text, MAX_POINT_TEXT) } else { String::new() },
                    turn: p.turn.clamp(0, now + 86_400_000),
                    words: plain(&p.words, MAX_POINT_WORDS),
                    at: p.at.clamp(0, now),
                })
            }
            Frame::Unpoint { session, id } => {
                if !short_id(&session) || !short_id(&id) {
                    return None;
                }
                Frame::Unpoint { session, id }
            }
            Frame::PointsWant { session } => {
                if !short_id(&session) {
                    return None;
                }
                Frame::PointsWant { session }
            }
            Frame::Follow { on } => Frame::Follow { on },
            // (held to what it may be where it is taken, against the task this computer keeps: `take_task`)
            Frame::Task(t) => Frame::Task(t),
            Frame::Where(w) => {
                if !w.can {
                    return Some(Frame::Where(Where::default()));
                }
                if !short_id(&w.session) || !matches!(w.level.as_str(), "session" | "turn" | "file") {
                    return None;
                }
                Frame::Where(Where {
                    can: true,
                    session: w.session,
                    level: w.level,
                    turn: w.turn.clamp(0, now + 86_400_000),
                    file: plain(&w.file, MAX_POINT_FILE),
                })
            }
            Frame::Unknown => Frame::Unknown,
        })
    }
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
        let f: Frame = serde_json::from_str(r#"{"k":"wave","file":"retry.py","line":11}"#).unwrap();
        assert_eq!(f, Frame::Unknown);
        let f: Frame =
            serde_json::from_str(r#"{"k":"mark","session":"S","who":"bob","on":true,"later":"field"}"#).unwrap();
        assert_eq!(f, Frame::Mark { session: "S".into(), who: "bob".into(), on: true });
    }

    #[test]
    fn plain_words_hold_no_control_and_no_escape() {
        assert_eq!(plain("bo\u{1b}[31mb\u{7}\nis\u{202e}here", 100), "bo b is here");
        assert_eq!(plain("  a\t\tb  ", 100), "a b");
        assert_eq!(
            plain("a\u{1b}]0;owned\u{7}b \u{1b}]8;;http://x\u{1b}\\link\u{1b}]8;;\u{1b}\\ c\u{1b}]2;never ends", 100),
            "a b link c"
        );
        assert_eq!(plain("abcdef", 3), "abc");
    }

    #[test]
    fn a_changed_huddle_s_frames_are_held_to_what_is_taken() {
        let now = 1_000_000;
        let k = |id: &str, session: &str, kind: &str| {
            Frame::Knock(Knock {
                id: id.into(),
                kind: kind.into(),
                from: "Bob".into(),
                to: "alice".into(),
                host: "bob".into(),
                session: session.into(),
                label: format!("web\u{1b}]0;owned\u{7}{}", "x".repeat(500)),
                words: "look\u{1b}[2J\u{202e}here".into(),
                at: now * 9,
            })
        };
        // Huge, odd or unknown ids and sessions: dropped whole.
        assert_eq!(k(&"A".repeat(65), "S", "knock").tidy(now), None);
        assert_eq!(k("A", &"S".repeat(4 << 20), "knock").tidy(now), None);
        assert_eq!(k("A/../x", "S", "knock").tidy(now), None);
        assert_eq!(k("A", "S", "grant").tidy(now), None);
        let Some(Frame::Knock(t)) = k("A", "S", "knock").tidy(now) else { panic!() };
        assert_eq!((t.from.as_str(), t.at, t.words.as_str()), ("bob", now, "look here"));
        assert!(t.label.chars().count() <= MAX_LABEL && !t.label.contains('\u{1b}') && !t.label.contains('\u{7}'));
        // "later" carries no time of the other clock; stages it may not say are dropped.
        let st = Frame::Stage { id: "A".into(), stage: "later".into(), until: Some(i64::MAX) };
        assert_eq!(st.tidy(now), Some(Frame::Stage { id: "A".into(), stage: "later".into(), until: None }));
        assert_eq!(Frame::Stage { id: "A".into(), stage: "withdrawn".into(), until: None }.tidy(now), None);
        // A room's words plain, its names names, at most so many.
        let r = Frame::Room(Room {
            session: "S".into(),
            label: "l".into(),
            ok: false,
            why: Some("gone\n\u{1b}[31mnow".into()),
            follows: (0..1000).map(|i| format!("P{i}")).collect(),
            writing: vec!["<b>x</b>".into()],
            drives: Some("".into()),
        });
        let Some(Frame::Room(r)) = r.tidy(now) else { panic!() };
        assert_eq!(r.why.as_deref(), Some("gone now"));
        assert_eq!((r.follows.len(), r.writing[0].as_str(), r.drives), (MAX_ROOM_NAMES, "b-x-b", None));
        let w = Frame::Withdraw { id: "A".into(), why: "instead:Carol\u{1b}[2J".into() };
        assert_eq!(w.tidy(now), Some(Frame::Withdraw { id: "A".into(), why: "instead:carol-2j".into() }));
    }
    #[test]
    fn a_point_is_held_to_what_is_taken() {
        let now = 1_800_000_000_000;
        let p = |place: &str, text: &str, words: &str| Pointed {
            id: "01AAAA".into(),
            session: "01BBBB".into(),
            who: "Alice\u{1b}[2J".into(),
            place: place.into(),
            file: "retry.py\u{7}".into(),
            line: 11,
            text: text.into(),
            turn: now + 10 * 86_400_000,
            words: words.into(),
            at: now + 5,
        };
        // a place no Huddle draws is not taken
        assert_eq!(Frame::Point(p("screen", "", "")).tidy(now), None);
        // words are plain text, cut to their bound; a code line keeps its indent; times are held to now
        let long = "w".repeat(MAX_POINT_WORDS + 50);
        let Some(Frame::Point(t)) = Frame::Point(p("answer", "\treturn <b>call()</b>\u{1b}[31m", &long)).tidy(now)
        else {
            panic!("an answer's line is taken")
        };
        assert_eq!((t.who.as_str(), t.file.as_str(), t.words.len()), ("alice-2j", "retry.py", MAX_POINT_WORDS));
        assert!(t.text.starts_with("    return <b>call()</b>") && !t.text.contains('\u{1b}'));
        assert_eq!((t.turn, t.at), (now + 86_400_000, now));
        // a file's text never crosses: only its line number
        let Some(Frame::Point(t)) = Frame::Point(p("file", "SECRET = 1", "why")).tidy(now) else { panic!() };
        assert_eq!((t.text.as_str(), t.line), ("", 11));
        // a following frame for a place the sender cannot name says nothing of where they are
        let w = Where { can: false, session: "01BBBB".into(), level: "file".into(), turn: 3, file: "x".into() };
        assert_eq!(Frame::Where(w).tidy(now), Some(Frame::Where(Where::default())));
    }
}
