//! Live sessions: a joined session whose transcript the host and every guest see as it happens, and into which Huddle
//! puts turns itself. What is here is pure: the events a live session is made of (one stream, for the terminal views now
//! and the page later), the actions on it, the rules for a guest's text, what a permission request shows and its hash,
//! and what a guest is sent. The daemon's side is `daemon::live` (both machines) and `daemon::live_claude` (the Claude
//! Code engine).
//!
//! DESIGN.md ("Live sessions") says who may do what, and why.

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// What a machine announces in its presence when it takes the live-session frames.
pub const FEATURE: &str = "live-v1";
/// What a machine announces when it writes together in a live session (DESIGN.md, "Writing together"): it signs a
/// prompt with its own epoch (`joined::JoinedView::write`) and takes a waiting prompt of its own out (`live_out`). A
/// guest without it keeps the wheel.
pub const WRITE_FEATURE: &str = "live-write-v1";
/// Prompts one person may have waiting in a live session where more than one writes (a choice: nobody fills it).
pub const MAX_NEXT_PER_PERSON: usize = 3;
/// How long a right to write that Huddle's window gives lasts, at most, in minutes (a choice: a working day).
pub const WRITE_MINUTES: u64 = 8 * 60;
/// The variables a started Claude Code does not get: they would tie it to the session that ran `huddle live`.
pub const DROPPED_VARS: [&str; 6] = [
    "CLAUDECODE",
    "CLAUDE_CODE_SESSION_ID",
    "CLAUDE_CODE_REMOTE_SESSION_ID",
    "CLAUDE_CODE_MESSAGING_SOCKET",
    "CLAUDE_CODE_MESSAGING_TOKEN",
    // the page's socket, handed to the daemon after a restart: never further
    "HUDDLE_WEB_FD",
];
/// The context blake3 derives the key of a permission request's hash from.
pub const ASK_CONTEXT: &str = "huddle live ask v1";
/// Bounds. These are policy choices, not measurements.
/// Events a live session keeps (host) or has received (guest), and their size in all.
pub const MAX_EVENTS: usize = 2000;
pub const MAX_EVENT_BYTES: usize = 8 << 20;
/// The host's own prompts waiting for the agent to be idle.
pub const MAX_HOST_QUEUE: usize = 8;
/// How much of a waiting prompt the host's views show, in characters.
pub const QUEUE_SHOWN: usize = 300;
/// A permission request's input larger than this is not shown whole, and may not be allowed from a view.
pub const MAX_SHOWN_BYTES: usize = 1 << 20;
/// How long after a request reached a view an answer from that view counts.
pub const ANSWER_WAIT_MS: u64 = 700;
/// A live frame on the wire, at most.
pub const MAX_FRAME_BYTES: usize = 64 << 10;
/// With no host view open this long, the driver right comes back to the host.
pub const VIEW_GRACE_MS: i64 = 30_000;
/// With no host view open this long, the live session ends.
pub const VIEW_END_MS: i64 = 15 * 60_000;
/// How long a start waits for the agent's first `init`.
pub const INIT_WAIT_SECS: u64 = 30;
/// How often the daemon looks for another process that has the session open.
pub const OPEN_CHECK_MS: u64 = 2000;
/// How often the host's machine tells each guest's machine that the live session is still there (a choice), and how
/// long a guest's machine waits without a word before it shows the connection as gone (a choice: four beats).
pub const BEAT_MS: u64 = 5000;
pub const LOST_AFTER_MS: i64 = 20_000;

/// One item of a live session as a view shows it. Each is numbered by the session's daemon (`Item.seq`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "e", rename_all = "snake_case")]
pub enum Event {
    /// How the session stands: who drives, who is in, what runs.
    Info {
        info: Box<Info>,
    },
    /// A turn began. `source`: `host`, `guest`, `self` (the agent started it by itself) or `terminal` (a Codex turn
    /// typed in the host's own terminal). `by`: the person, for `host` and `guest`, and for `self` the guest it is
    /// counted to. `suggested_by`: the guest whose suggestion the host sent.
    TurnStarted {
        turn: u64,
        source: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        by: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        suggested_by: Option<String>,
        /// The host took the suggestion into their prompt and changed it: the words are the host's.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        changed: bool,
        at: i64,
        #[serde(default)]
        text: String,
    },
    /// A finished message of the agent's (never its thinking).
    Text {
        turn: u64,
        text: String,
    },
    /// Words of the agent's message `block` of turn `turn` (the count of its finished messages before it) as they are
    /// written: batch `n` of that message, to be put after batch `n - 1`. Never kept, never logged: only put on the
    /// wire, to guests whose machine announced `PIECES_FEATURE`. The finished `Text` replaces them.
    Piece {
        turn: u64,
        block: u32,
        n: u32,
        text: String,
    },
    /// A tool call: its kind and what it acts on, as shown.
    Tool {
        turn: u64,
        call: String,
        name: String,
        input: String,
    },
    /// A tool call's result, short.
    ToolDone {
        call: String,
        output: String,
        #[serde(default)]
        error: bool,
    },
    /// The agent asks the host for permission. `kind`: `tool`, `question` or `plan`. `shown`: the whole input as a view
    /// draws it, hidden characters marked (`hidden` of them). `hash`: what an answer must name.
    Ask {
        request: String,
        kind: String,
        tool: String,
        shown: String,
        #[serde(default)]
        hidden: u32,
        hash: String,
        turn: u64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        by: Option<String>,
        #[serde(default)]
        too_large: bool,
        /// For a guest: the request was shortened to the watch-full caps.
        #[serde(default)]
        cut: bool,
        /// Only the agent's own terminal answers it: Huddle never does (Codex: a request for more than one plain
        /// command or change). Absent for older builds, which read it as false.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        terminal: bool,
        /// The settings of a command or an edit that change what runs (`notes`), also at the end of `shown`, for a
        /// view to draw apart. Absent for older builds.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        notes: Vec<String>,
    },
    /// A permission request no longer waits. `outcome`: `allowed`, `denied`, `cancelled`, or `answered` (Codex: in the
    /// host's terminal, which Huddle sees answered but not how). `by`: the host's name, `terminal`, or `cancelled` (the
    /// turn stopped or the agent withdrew it).
    Answered {
        request: String,
        outcome: String,
        by: String,
    },
    /// The approval gate asks a named teammate about a call of this session: nobody here answers it.
    Gate {
        request: String,
        tool: String,
        shown: String,
        approvers: Vec<String>,
        rule: String,
        deadline: i64,
        /// The host let this teammate answer (`approve`); without it, a rule of the project asks them.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        handed: bool,
    },
    GateSettled {
        request: String,
        outcome: String,
        /// Who refused it, when a teammate did.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        by: Option<String>,
    },
    /// A turn ended: `done`, `interrupted` or `failed`.
    TurnEnded {
        turn: u64,
        how: String,
    },
    /// The suggestions waiting for the host: with their codes on the host's views, without them on a guest's.
    Waiting {
        items: Vec<WaitingItem>,
    },
    /// A pass window is up.
    Passing {
        to: String,
    },
    PassDone {
        to: String,
        outcome: String,
    },
    /// A quiet line: `mode-restored`, `self-stopped`, `open-elsewhere`, `open-closed`, `refused`, `not-kept`, `driver`,
    /// `joined`, `left`, `stopped`, `still-running`, `gate`, `note`, `files`, `mode` (the host changed how the agent
    /// asks), `mode-refused` (the agent did not take that change).
    /// `driver`: why driving went back to the host (a right ran out or ended, taken back, the driver left), in words
    /// both pages show.
    /// `files`: the changed files of turn `turn`, by name and line counts, once the host's machine counted them from
    /// its snapshots (after the turn's end); a guest's page has no other way to know them. Older builds read it as a
    /// quiet line and leave `turn` and `files` out.
    Notice {
        kind: String,
        text: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        turn: Option<u64>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        files: Vec<EarlierFile>,
    },
    /// The live session is over. `reopen`: the command that goes on with it alone.
    Ended {
        why: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        reopen: Option<String>,
    },
}

/// A numbered event.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Item {
    pub seq: u64,
    pub at: i64,
    pub event: Event,
}

/// A suggestion waiting for the host.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WaitingItem {
    pub code: String,
    pub person: String,
    pub text: String,
    pub at: i64,
}

/// A person in a live session.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Person {
    pub name: String,
    /// `host`, `driver` or `guest`.
    pub role: String,
    /// 0 for the host; 1 to 4 for guests, in the order they joined (the page's colours).
    pub colour: u8,
    #[serde(default = "yes")]
    pub connected: bool,
}

fn yes() -> bool {
    true
}

/// The turn running now.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Running {
    pub turn: u64,
    pub source: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub by: Option<String>,
    pub at: i64,
}

/// How a live session stands.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Info {
    /// The hosted session's activity id.
    pub session: String,
    pub label: String,
    #[serde(default)]
    pub repo: Option<String>,
    pub agent: String,
    pub host: String,
    pub machine: String,
    /// The agent's folder, the permission mode and the model it runs with.
    #[serde(default)]
    pub folder: String,
    #[serde(default)]
    pub mode: String,
    #[serde(default)]
    pub model: Option<String>,
    /// The guest who drives; None: the host.
    #[serde(default)]
    pub driver: Option<String>,
    /// Changes at every driver change: an action names the one it was made under (`seen`).
    #[serde(default)]
    pub version: u64,
    #[serde(default)]
    pub people: Vec<Person>,
    #[serde(default)]
    pub running: Option<Running>,
    /// Permission requests waiting.
    #[serde(default)]
    pub pending: u32,
    /// Another process has the session open: nothing is sent meanwhile.
    #[serde(default)]
    pub open_elsewhere: Option<String>,
    /// A turn the agent started by itself after a guest drove was stopped; the host's prompt goes on.
    #[serde(default)]
    pub self_stopped: bool,
    /// Why "let drive" is not offered, if it is not.
    #[serde(default)]
    pub no_pass: Option<String>,
    /// Codex: why nothing is sent now (its settings let more run without asking than the host confirmed).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub held: Option<String>,
    /// The host's own prompts that wait until the agent is idle, first to last, cut to `QUEUE_SHOWN`. The host's views
    /// only: a guest reads a prompt when it goes in.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub queue: Vec<String>,
    /// `live` or `ended`.
    #[serde(default)]
    pub state: String,
    /// Host views only: whether this view may send and allow (it is bound), and whether another view acts now.
    #[serde(default)]
    pub acting: bool,
    /// How often the host's machine sends this state again while the session is live (`BEAT_MS`), so a guest's machine
    /// can tell that the host is gone. 0 from older builds, which do not: their guests wait for the link to close.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub beat_ms: u64,
    /// The wheel: who asked for it, who it is offered to, who drives when this turn ends, counted turns
    /// (`daemon::wheel`). An older guest ignores it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wheel: Option<Wheel>,
    /// The host's Huddle takes a guest's ask for the wheel. Absent from older ones: their guests are offered no ask.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub asks: bool,
    /// More than one person writes (DESIGN.md, "Writing together"): the host and `writers` all write, in one queue.
    /// Absent from older Huddles and in a Codex session, which keep the wheel.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub together: bool,
    /// The guests who may write now, the host not among them.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub writers: Vec<Writer>,
    /// The guests an invitation lets write, who do not yet: a project's rule covers the session, and Huddle has not
    /// heard the live Claude Code run its hooks. They write as soon as it has.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub write_waits: Vec<String>,
    /// The prompts that wait, in the order they will go in; the host may take out any, a guest their own.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub next: Vec<Next>,
    /// Guests whose Huddle is older: they keep the wheel, and write only while the host hands it to them.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub older: Vec<String>,
    /// The guests whose computer stopped answering a short while ago and who have what they had again if it comes back
    /// in time (`daemon::away`). The host's views only.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub away: Vec<Away>,
    /// The guest the host lets answer the deletes, commits and pushes of this session; empty when nobody does. Absent
    /// from older Huddles: their guests are told nothing of it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub answers: Option<String>,
}

/// A guest who is away, and what is held for them.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Away {
    pub person: String,
    /// `write` or `drive`.
    pub may: String,
    /// When this computer last heard theirs (0 from a Huddle that does not say).
    #[serde(default)]
    pub since: i64,
    /// Held until then.
    pub until: i64,
}

/// A guest who may write to the live session now.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Writer {
    pub person: String,
    /// Their machine, short.
    pub machine: String,
    pub since: i64,
}

/// A prompt that waits its turn.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Next {
    pub id: String,
    /// Who wrote it; None: the host.
    #[serde(default)]
    pub by: Option<String>,
    pub text: String,
    pub at: i64,
}

/// How the wheel of a live session stands, beyond who drives now (`Info::driver`).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Wheel {
    /// Guests who asked to drive and wait for the host's answer, oldest first.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub asked: Vec<String>,
    /// The guest the host offered the wheel to, who has not said yes yet.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub offered: Option<String>,
    /// Who drives when the running turn ends (both said yes; a handover waits for the turn's end).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub next: Option<String>,
    /// Counted turns of the driver: how many began, of how many.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub turns: Option<(u32, u32)>,
}

fn is_zero(n: &u64) -> bool {
    *n == 0
}

/// The host's answer to a permission request. No answer changes the permission rules, and none allows always.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "decision", rename_all = "snake_case")]
pub enum Answer {
    /// `answers`: a question's chosen answers, by question.
    Allow {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        answers: Option<Value>,
    },
    Deny {
        #[serde(default)]
        message: String,
    },
}

/// What a view (a terminal now, the page later) or a one-shot command asks of a live session. The host's daemon is the
/// only one that acts on them; a guest's daemon turns a guest's into frames to the host's.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "act", rename_all = "snake_case")]
pub enum Action {
    /// The host's own prompt. `take`: take the driver right back first (one request: nothing is sent if that fails).
    Prompt {
        text: String,
        #[serde(default)]
        seen: u64,
        #[serde(default)]
        take: bool,
    },
    /// Sends the host's waiting suggestion with this code.
    Send {
        code: String,
        #[serde(default)]
        seen: u64,
    },
    /// Drops the host's waiting suggestion with this code; `why` is what its author reads.
    Dismiss {
        code: String,
        #[serde(default)]
        why: Option<String>,
    },
    /// Takes the waiting suggestion into the host's own prompt: nothing is sent yet.
    Adopt { code: String },
    /// The host's prompt, made from the suggestion taken with this code.
    SendFrom {
        code: String,
        text: String,
        #[serde(default)]
        seen: u64,
    },
    /// Answers the author of the waiting suggestion: nothing of it goes in.
    Reply { code: String, text: String },
    /// Answers a permission request; `hash` is the one its `Ask` showed.
    Answer { request: String, hash: String, answer: Answer },
    /// Stops the running turn (the host's at any time; a guest's only during their own).
    Stop,
    /// Lets this guest drive (Huddle's window the first time in this session): at once if they asked, else offered to
    /// them; `turns`: for that many turns, then the wheel comes back by itself.
    Pass {
        person: String,
        #[serde(default)]
        turns: Option<u32>,
    },
    /// Takes the driver right back.
    Take,
    /// After a take-back, why: the guest who drove reads it.
    Why { text: String },
    /// The wheel, short acts (`daemon::wheel`): a guest's `ask`, `withdraw`, `take_it` (an offer), `not_now` (an offer);
    /// the host's `not_now` (an ask, of `person`) and `withdraw` (an offer).
    Wheel {
        what: String,
        #[serde(default)]
        person: Option<String>,
    },
    /// The guest who drives sends this prompt, and gives the wheel back once it has gone in.
    GiveBackAfter { text: String },
    /// Ends the live session.
    End,
    /// A guest's suggestion or (when they drive) prompt.
    Input { text: String },
    /// The guest leaves.
    Leave,
    /// The guest who drives hands the wheel back to the host: their drive grant is taken back, as `:give-back` does.
    GiveBack,
    /// The host takes back a prompt of theirs that waits its turn, named by its words as the views show them.
    Unqueue { text: String },
    /// Lets a guest write too (`write`), or lets them only watch (`watch`), at once (`daemon::write`).
    May { person: String, may: String },
    /// Takes a prompt that waits out of the queue: the host any, a guest their own.
    TakeOut { id: String },
    /// The permission mode Claude Code runs in from here: a tighter one at once, a looser one once the host confirms it
    /// in Huddle's window.
    Mode { mode: String },
}

impl Action {
    /// Whether it raises what happens (sends something in, or allows), so only a bound host view may do it directly.
    pub fn raises(&self) -> bool {
        match self {
            Action::Prompt { .. } | Action::Send { .. } | Action::SendFrom { .. } => true,
            Action::Answer { answer, .. } => matches!(answer, Answer::Allow { .. }),
            _ => false,
        }
    }
}

/// The modes, from tightest to loosest. A mode not listed counts as looser than all of them.
const MODE_ORDER: [&str; 5] = ["plan", "default", "acceptEdits", "auto", "bypassPermissions"];

/// Whether `mode` lets more run without asking than `start`.
pub fn looser(mode: &str, start: &str) -> bool {
    let rank = |m: &str| MODE_ORDER.iter().position(|x| *x == m).unwrap_or(MODE_ORDER.len());
    rank(mode) > rank(start)
}

/// Why a live session may not start in `mode`, if it may not. `auto` starts only once the host confirms it by name in
/// the start window (the caller says so there).
pub fn mode_refusal(mode: &str) -> Option<String> {
    match mode {
        "bypassPermissions" => Some(
            "Huddle does not run a shared session that skips permission prompts (bypassPermissions): nothing would wait \
             for you before a guest's prompt ran. Change the mode in Claude Code (Shift+Tab), exit it, then go live \
             again."
                .into(),
        ),
        "plan" | "default" | "acceptEdits" | "auto" => None,
        other => Some(format!(
            "Huddle does not know the permission mode {}: it starts live sessions only in plan, default, acceptEdits \
             or auto.",
            crate::util::one_line(other, 40)
        )),
    }
}

/// A mode in words, after the agent's name: "Claude Code asks before edits and commands".
pub fn mode_words(mode: &str) -> &str {
    match mode {
        "plan" => "plans before it acts",
        "default" => "asks before edits and commands",
        "acceptEdits" => "edits files without asking",
        "auto" => "decides itself what to ask",
        other => other,
    }
}

/// What the window that confirms a mode says of it, beside its name.
pub fn mode_body(mode: &str) -> &'static str {
    match mode {
        "acceptEdits" => {
            "It edits files in the folder without asking. It still asks before commands your settings do not allow."
        }
        "auto" => {
            "In auto mode Claude Code, not you, decides whether each call runs, also in a guest's turn. Confirm only if \
             you want that."
        }
        _ => "",
    }
}

/// Why a guest's text may not go into a live session, if it may not: a leading `/` or `!` (slash commands and shell
/// lines are the host's), or an `@` that starts a word (Claude Code attaches the file it names, with no permission
/// request and no hook). `host` names the host in the sentence.
pub fn guest_text_fault(text: &str, host: &str) -> Option<String> {
    let t = text.trim_start();
    if t.starts_with('/') || t.starts_with('!') {
        return Some(format!("Text starting with / or ! is for {host} to type."));
    }
    let chars: Vec<char> = text.chars().collect();
    for (i, c) in chars.iter().enumerate() {
        if *c != '@' {
            continue;
        }
        let before = i.checked_sub(1).map(|j| chars[j]);
        let after = chars.get(i + 1).copied();
        let inside = before.is_some_and(char::is_alphanumeric) && after.is_some_and(char::is_alphanumeric);
        if !inside {
            return Some(format!(
                "A word starting with @ would attach a file from {host}'s computer. Write it without the @."
            ));
        }
    }
    None
}

/// `text` with each character `util::hidden_char` would report drawn as a mark such as `[U+200B]` at its place, and how
/// many there were. A zero-width joiner or non-joiner (U+200D, U+200C) is marked too unless it sits between two
/// characters that are neither ASCII nor spaces (as in an emoji sequence or a script that joins): next to ASCII, or at
/// either end, it joins nothing a person would see.
pub fn mark_hidden(text: &str) -> (String, u32) {
    let chars: Vec<char> = text.chars().collect();
    let mut out = String::with_capacity(text.len());
    let mut n = 0u32;
    let joins = |c: Option<&char>| c.is_some_and(|c| !c.is_ascii() && !c.is_whitespace());
    for (i, &c) in chars.iter().enumerate() {
        let prev = i.checked_sub(1).map(|j| chars[j]);
        let alone = |c: char| crate::util::hidden_char(c.encode_utf8(&mut [0; 4])).is_some();
        let hidden = match c {
            // A variation selector is judged with the character before it: right after a visible one it is fine.
            '\u{FE0E}' | '\u{FE0F}' => {
                prev.is_none_or(alone) || crate::util::hidden_char(&format!("{}{c}", prev.unwrap_or(' '))) == Some(c)
            }
            '\u{200C}' | '\u{200D}' => !(joins(prev.as_ref()) && joins(chars.get(i + 1))),
            _ => alone(c),
        };
        if hidden {
            out.push_str(&format!("[U+{:04X}]", c as u32));
            n += 1;
        } else {
            out.push(c);
        }
    }
    (out, n)
}

/// An edit as lines to read: `- ` for a line that goes, `+ ` for a line that comes, two spaces for a line of
/// `old` that stays (found by the longest run of lines both share), so that a person sees what changes, not the
/// same lines once removed and once added back. A run of more than six lines that stay keeps three at each change
/// and one line that says how many stay between. Every line that goes or comes is there.
fn edit_lines(old: &str, new: &str) -> String {
    let a: Vec<&str> = old.lines().collect();
    let b: Vec<&str> = new.lines().collect();
    let (n, m) = (a.len(), b.len());
    // (kind, text): 0 stays, 1 goes, 2 comes
    let mut ops: Vec<(u8, &str)> = Vec::new();
    let pre = a.iter().zip(&b).take_while(|(x, y)| x == y).count();
    let suf = a[pre..].iter().rev().zip(b[pre..].iter().rev()).take_while(|(x, y)| x == y).count();
    let (am, bm) = (&a[pre..n - suf], &b[pre..m - suf]);
    ops.extend(a[..pre].iter().map(|l| (0, *l)));
    if am.len().saturating_mul(bm.len()) <= 400_000 {
        // longest common lines of the middle, then walk it
        let (p, q) = (am.len(), bm.len());
        let mut t = vec![0u32; (p + 1) * (q + 1)];
        for i in (0..p).rev() {
            for j in (0..q).rev() {
                t[i * (q + 1) + j] = if am[i] == bm[j] {
                    t[(i + 1) * (q + 1) + j + 1] + 1
                } else {
                    t[(i + 1) * (q + 1) + j].max(t[i * (q + 1) + j + 1])
                };
            }
        }
        let (mut i, mut j) = (0, 0);
        while i < p || j < q {
            if i < p && j < q && am[i] == bm[j] {
                ops.push((0, am[i]));
                i += 1;
                j += 1;
            } else if i < p && (j == q || t[(i + 1) * (q + 1) + j] >= t[i * (q + 1) + j + 1]) {
                ops.push((1, am[i]));
                i += 1;
            } else {
                ops.push((2, bm[j]));
                j += 1;
            }
        }
    } else {
        ops.extend(am.iter().map(|l| (1, *l)));
        ops.extend(bm.iter().map(|l| (2, *l)));
    }
    ops.extend(a[n - suf..].iter().map(|l| (0, *l)));
    let mut out: Vec<String> = Vec::new();
    let mut k = 0;
    while k < ops.len() {
        if ops[k].0 != 0 {
            out.push(format!("{}{}", if ops[k].0 == 1 { "- " } else { "+ " }, ops[k].1));
            k += 1;
            continue;
        }
        let end = ops[k..].iter().position(|o| o.0 != 0).map_or(ops.len(), |e| k + e);
        let (first, last) = (k == 0, end == ops.len());
        let run = &ops[k..end];
        let keep_head = if first { 0 } else { 3 };
        let keep_tail = if last { 0 } else { 3 };
        if run.len() > 6 && run.len() > keep_head + keep_tail + 1 {
            out.extend(run[..keep_head].iter().map(|o| format!("  {}", o.1)));
            let between = run.len() - keep_head - keep_tail;
            let lines = if between == 1 { "1 line".to_string() } else { format!("{between} lines") };
            let place = if first && !last {
                " before it"
            } else if last && !first {
                " after it"
            } else {
                ""
            };
            out.push(format!("  ({lines}{place} stay as they are)"));
            out.extend(run[run.len() - keep_tail..].iter().map(|o| format!("  {}", o.1)));
        } else {
            out.extend(run.iter().map(|o| format!("  {}", o.1)));
        }
        k = end;
    }
    out.join("\n")
}

/// What a permission request shows: for a command, the command; for an edit, the file path first and the change as
/// `-` and `+` lines; for a new file, its path and its lines with `+`; for a question, each question and its choices;
/// for a plan, the plan; otherwise the whole input as JSON. Whole, never cut; hidden characters marked.
pub fn shown(tool: &str, input: &Value) -> (String, u32) {
    let s = |k: &str| input.get(k).and_then(Value::as_str).unwrap_or_default();
    let lines = |prefix: &str, text: &str| text.lines().map(|l| format!("{prefix}{l}")).collect::<Vec<_>>().join("\n");
    let raw = match tool {
        "Bash" if input.get("asks").is_some() => format!(
            "{}\n\nIt also asks for: {}",
            s("command"),
            serde_json::to_string_pretty(&input["asks"]).unwrap_or_default()
        ),
        "Bash" => s("command").to_string(),
        "Edit" => format!("{}\n{}", s("file_path"), edit_lines(s("old_string"), s("new_string"))),
        "Write" => format!("{}\n{}", s("file_path"), lines("+ ", s("content"))),
        "ExitPlanMode" => s("plan").to_string(),
        // Codex's file changes: each path, how it changes, and its diff.
        "apply_patch" if input.get("changes").is_some_and(Value::is_array) => {
            let mut out = Vec::new();
            for c in input["changes"].as_array().into_iter().flatten() {
                let kind = c["kind"]["type"].as_str().unwrap_or("change");
                let path = c["path"].as_str().unwrap_or_default();
                match c["kind"]["move_path"].as_str() {
                    Some(to) => out.push(format!("{path} ({kind}, moved to {to})")),
                    None => out.push(format!("{path} ({kind})")),
                }
                out.push(c["diff"].as_str().unwrap_or_default().trim_end().to_string());
            }
            if let Some(root) = input.get("grantRoot").and_then(Value::as_str) {
                out.push(format!("It also asks to write anywhere under {root} for the rest of the session."));
            }
            out.join("\n")
        }

        "AskUserQuestion" => {
            let mut out = Vec::new();
            for q in input.get("questions").and_then(Value::as_array).into_iter().flatten() {
                out.push(q.get("question").and_then(Value::as_str).unwrap_or_default().to_string());
                for o in q.get("options").and_then(Value::as_array).into_iter().flatten() {
                    out.push(format!("  - {}", o.get("label").and_then(Value::as_str).unwrap_or_default()));
                }
            }
            out.join("\n")
        }
        _ => serde_json::to_string_pretty(input).unwrap_or_default(),
    };
    let (mut out, mut n) = mark_hidden(&raw);
    let notes = notes(tool, input);
    if !notes.is_empty() {
        out.push_str("\n\n");
        out.push_str(&notes.join("\n"));
        n += notes.iter().map(|x| x.matches("[U+").count() as u32).sum::<u32>();
    }
    (out, n)
}

/// Whether a Claude Code command asks to run in the background: it then outlives its turn, a stop and a take-back.
pub fn in_background(tool: &str, input: &Value) -> bool {
    tool == "Bash" && input.get("run_in_background").is_some_and(|v| v.as_bool() != Some(false) && !v.is_null())
}

/// The fields of a command's or an edit's input other than `known`, each on a line of its own after a blank line: the
/// ones that change what runs in plain words (`run_in_background`, `replace_all`, `dangerouslyDisableSandbox`,
/// `timeout`), any other as its name and JSON value, so nothing that changes what runs goes unshown.
fn settings(input: &Value, known: &[&str]) -> Vec<String> {
    let Some(o) = input.as_object() else { return Vec::new() };
    let mut out = Vec::new();
    for (k, v) in o {
        if known.contains(&k.as_str()) || v.is_null() || v.as_bool() == Some(false) {
            continue;
        }
        out.push(match (k.as_str(), v) {
            ("run_in_background", Value::Bool(true)) => "It runs in the background: it keeps running after the turn \
                                                          ends, and stopping the turn or taking driving back does not \
                                                          stop it."
                .to_string(),
            ("replace_all", Value::Bool(true)) => "It replaces every match in the file, not only the one shown.".into(),
            ("dangerouslyDisableSandbox", Value::Bool(true)) => "It asks to run outside the sandbox.".into(),
            ("timeout", Value::Number(n)) => format!("Time limit: {n} ms."),
            _ => format!("{k}: {}", serde_json::to_string(v).unwrap_or_default()),
        });
    }
    out
}

/// What a permission request asks besides what `shown` draws first: for a command or an edit, the settings that change
/// what runs (`settings`); nothing for other tools, whose whole input is shown. Hidden characters marked. `shown` ends
/// with them, after a blank line.
pub fn notes(tool: &str, input: &Value) -> Vec<String> {
    let known: &[&str] = match tool {
        "Bash" => &["command", "description", "asks"],
        "Edit" => &["file_path", "old_string", "new_string"],
        "Write" => &["file_path", "content"],
        _ => return Vec::new(),
    };
    settings(input, known).iter().map(|n| mark_hidden(n).0).collect()
}

/// A permission request's kind, as a view names it.
pub fn ask_kind(tool: &str) -> &'static str {
    match tool {
        "AskUserQuestion" => "question",
        "ExitPlanMode" => "plan",
        _ => "tool",
    }
}

/// The hash an answer must name: blake3, keyed from `ASK_CONTEXT`, over the request id, the tool and the input's
/// canonical JSON, each ended by a zero byte.
pub fn ask_hash(request: &str, tool: &str, input: &Value) -> String {
    let mut h = blake3::Hasher::new_derive_key(ASK_CONTEXT);
    for part in [request, tool, &crate::approval::canonical_json(input)] {
        h.update(part.as_bytes());
        h.update(&[0]);
    }
    h.finalize().to_hex().to_string()
}

/// The most waiting suggestions a guest is shown at once (a choice: the page shows the newest few).
pub const MAX_WAITING_SHOWN: usize = 8;

/// The marker a field cut for a guest ends with.
pub const CUT_MARK: &str = " [shortened]";

/// `text` as a guest may see it: printable, hidden characters marked, the host's home folder shown as `~`, team links
/// taken out, and at most `max` characters (marked where it was cut). Whether it was cut.
fn for_guest_field(text: &str, max: usize, home: &str) -> (String, bool) {
    let t = crate::util::printable(text);
    let t = if home.len() > 1 { t.replace(home, "~") } else { t };
    let t = crate::team::without_tickets(&t);
    let (t, _) = mark_hidden(&t);
    if t.chars().count() > max {
        (format!("{}{CUT_MARK}", t.chars().take(max).collect::<String>()), true)
    } else {
        (t, false)
    }
}

/// An event as it may go to a guest: each text field held to the watch-full caps (a prompt 4,000 characters, a command
/// 2,000, a tool's input and output and each of the agent's messages 4,000), so a watch-full grant shows what it showed
/// before. The host's waiting suggestions go to a guest without their codes (a code is the host's handle to send one):
/// who wrote each and what, as every guest in the session sees it once it is sent.
pub fn for_guest(ev: &Event, home: &str) -> Option<Event> {
    use crate::grant::{MAX_COMMAND, MAX_INPUT, MAX_OUTPUT, MAX_PROMPT};
    let f = |t: &str, max: usize| for_guest_field(t, max, home).0;
    Some(match ev {
        Event::Waiting { items } => Event::Waiting {
            items: items
                .iter()
                .take(MAX_WAITING_SHOWN)
                .map(|i| WaitingItem {
                    code: String::new(),
                    person: f(&i.person, 64),
                    text: f(&i.text, MAX_PROMPT),
                    at: i.at,
                })
                .collect(),
        },
        Event::TurnStarted { turn, source, by, suggested_by, changed, at, text } => Event::TurnStarted {
            turn: *turn,
            source: source.clone(),
            by: by.clone(),
            suggested_by: suggested_by.clone(),
            changed: *changed,
            at: *at,
            text: f(text, MAX_PROMPT),
        },
        Event::Text { turn, text } => Event::Text { turn: *turn, text: f(text, crate::joined::MAX_REPLY) },
        Event::Piece { turn, block, n, text } => {
            Event::Piece { turn: *turn, block: *block, n: *n, text: f(text, MAX_PIECE_CHARS) }
        }
        Event::Tool { turn, call, name, input } => {
            let max = if name == "Bash" { MAX_COMMAND } else { MAX_INPUT };
            Event::Tool { turn: *turn, call: call.clone(), name: f(name, 200), input: f(input, max) }
        }
        Event::ToolDone { call, output, error } => {
            Event::ToolDone { call: call.clone(), output: f(output, MAX_OUTPUT), error: *error }
        }
        Event::Ask { request, kind, tool, shown, hidden, hash, turn, by, too_large, terminal, notes, .. } => {
            let max = if tool == "Bash" { MAX_COMMAND } else { MAX_INPUT };
            let (shown, cut) = for_guest_field(shown, max, home);
            Event::Ask {
                notes: notes.iter().take(16).map(|n| f(n, 300)).collect(),
                terminal: *terminal,
                request: request.clone(),
                kind: kind.clone(),
                tool: tool.clone(),
                shown,
                hidden: *hidden,
                hash: hash.clone(),
                turn: *turn,
                by: by.clone(),
                too_large: *too_large,
                cut,
            }
        }
        Event::Gate { request, tool, shown, approvers, rule, deadline, handed } => Event::Gate {
            request: request.clone(),
            tool: tool.clone(),
            shown: f(shown, MAX_INPUT),
            approvers: approvers.clone(),
            rule: f(rule, 200),
            deadline: *deadline,
            handed: *handed,
        },
        Event::Info { info } => {
            let mut i = (**info).clone();
            i.folder = f(&i.folder, 1000);
            i.acting = false;
            i.queue.clear();
            i.away.clear();
            // What waits: a prompt's words, cut as a prompt is when it goes in (it would show then anyway).
            for n in &mut i.next {
                n.text = f(&n.text, MAX_PROMPT);
            }
            Event::Info { info: Box::new(i) }
        }
        Event::Notice { kind, text, turn, files } => Event::Notice {
            kind: kind.clone(),
            text: f(text, 1000),
            turn: *turn,
            files: files
                .iter()
                .filter(|x| crate::activity::valid_target("edit", &x.path))
                .take(EARLIER_FILES)
                .map(|x| {
                    let (shape, at) = shape_wire(shape_join(x.shape.as_deref(), x.at.as_deref()).as_deref());
                    EarlierFile {
                        path: f(&x.path, EARLIER_PATH),
                        added: x.added,
                        removed: x.removed,
                        shape,
                        at,
                        whole: x.whole.as_deref().and_then(whole_clean),
                    }
                })
                .collect(),
        },
        Event::Ended { why, reopen: _ } => Event::Ended { why: f(why, 1000), reopen: None },
        other => other.clone(),
    })
}

/// An event as the host's own views get it: every text that came from the agent, its tools or a teammate with its
/// hidden and direction characters marked (`mark_hidden`), so none of them reverses or hides text on the host's screen.
/// A permission request and the gate's call are marked already.
pub fn for_host(ev: Event) -> Event {
    let m = |t: String| {
        if crate::util::hidden_char(&t).is_none() && !t.contains(['\u{200C}', '\u{200D}']) {
            t
        } else {
            mark_hidden(&t).0
        }
    };
    match ev {
        Event::TurnStarted { turn, source, by, suggested_by, changed, at, text } => {
            Event::TurnStarted { turn, source, by, suggested_by, changed, at, text: m(text) }
        }
        Event::Text { turn, text } => Event::Text { turn, text: m(text) },
        Event::Piece { turn, block, n, text } => Event::Piece { turn, block, n, text: m(text) },
        Event::Tool { turn, call, name, input } => Event::Tool { turn, call, name, input: m(input) },
        Event::ToolDone { call, output, error } => Event::ToolDone { call, output: m(output), error },
        Event::Waiting { items } => {
            Event::Waiting { items: items.into_iter().map(|i| WaitingItem { text: m(i.text), ..i }).collect() }
        }
        Event::Notice { kind, text, turn, files } => Event::Notice {
            kind,
            text: m(text),
            turn,
            files: files.into_iter().map(|x| EarlierFile { path: m(x.path), ..x }).collect(),
        },
        Event::Ended { why, reopen } => Event::Ended { why: m(why), reopen },
        other => other,
    }
}

// Words as they are written (DESIGN.md of working together, step 5).

/// What a machine announces in its presence when it takes `Event::Piece` in a live frame. An older build would read
/// the frame as broken and drop the link, so it is never sent one.
pub const PIECES_FEATURE: &str = "live-pieces-v1";
/// How long words gather before they go out together (a choice: ten times a second reads as writing, not as a flicker).
pub const PIECE_BATCH_MS: u64 = 100;
/// The most characters of one message held as it is written, on the host's machine and a guest's (the guest's caps
/// say 4,000 for a finished message; past that the finished message is what shows).
pub const MAX_PIECE_CHARS: usize = crate::joined::MAX_REPLY;

/// The size of an item on the wire.
pub fn item_bytes(item: &Item) -> usize {
    serde_json::to_vec(item).map_or(usize::MAX, |v| v.len())
}

// Turns from before a guest joined (DESIGN.md, "Earlier turns for a guest").

/// What a machine announces in its presence when it takes the frames that carry a live session's earlier turns
/// (`live_earlier_ask`, `live_earlier`). A link whose other end did not announce it on that link gets neither.
pub const EARLIER_FEATURE: &str = "live-earlier-v1";
/// The most earlier turns a guest is sent of one session, the newest first (a choice: the page's own limit,
/// `history::MAX_BRIEF`).
pub const EARLIER_MAX_TURNS: usize = crate::history::MAX_BRIEF;
/// The most turns one page holds (a choice); a page is also held to `MAX_FRAME_BYTES`.
pub const EARLIER_PAGE_TURNS: usize = 50;
/// The most tool calls and changed files sent per earlier turn (choices); the rest are counted.
pub const EARLIER_TOOLS: usize = 100;
pub const EARLIER_FILES: usize = 200;
/// The most bytes of one earlier turn on the wire, and of a page's turns together: a frame less room for the rest of
/// it.
pub const EARLIER_TURN_BYTES: usize = MAX_FRAME_BYTES - 1024;
/// The longest path of a changed file sent, in characters (a choice).
const EARLIER_PATH: usize = 1000;

/// One earlier turn of a live session, as the host's machine kept it (`crate::history`) and as a guest may see it.
/// Its changes as file names and line counts only; a tool's input goes as the live stream shows it, so for a file
/// tool that edits or writes, the text written (cut as the live stream cuts it).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct EarlierTurn {
    /// The host's own id of the turn: what a guest's next ask counts from. Not meaningful on any other machine.
    pub id: i64,
    /// `own` (the host's session before it went live), `host`, `guest`, `self` or `terminal`.
    pub source: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub by: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub suggested_by: Option<String>,
    /// As `Event::TurnStarted::changed`.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub changed: bool,
    pub at: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub end: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub how: Option<String>,
    #[serde(default)]
    pub prompt: String,
    /// The agent's last reply.
    #[serde(default)]
    pub reply: String,
    #[serde(default)]
    pub tools: Vec<EarlierTool>,
    #[serde(default)]
    pub more_tools: i64,
    /// `crate::history::lines`: whether the host counted the lines.
    #[serde(default)]
    pub lines: String,
    #[serde(default)]
    pub files: Vec<EarlierFile>,
    /// Changed files whose names the redaction rules hide, and changed files beyond the caps: counted only.
    #[serde(default)]
    pub hidden_files: i64,
    #[serde(default)]
    pub more_files: i64,
    /// Why it was stopped when the wheel came back to the host, as the host's record keeps it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stopped: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct EarlierTool {
    pub name: String,
    /// Its command, or its input, as the live stream would show it to a guest.
    #[serde(default)]
    pub shown: String,
    /// Whether it worked; None: not known.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ok: Option<bool>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct EarlierFile {
    pub path: String,
    /// None for a binary file.
    #[serde(default)]
    pub added: Option<i64>,
    #[serde(default)]
    pub removed: Option<i64>,
    /// The shape of the change (`shape_of_diff`): for each line, its indent, its length and whether it was added,
    /// removed or kept; never its text. Older builds leave it out and read the file without it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shape: Option<String>,
    /// Where each part of the shape starts in the file, before and after the change: `OLD.NEW` for each part, in the
    /// order of the parts (`~` parts them in `shape`), so a guest's page numbers the lines as the host's does. Line
    /// numbers only. Apart from `shape`, so an older build, which takes no other sign in a shape, still reads it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub at: Option<String>,
    /// The shape of the file as it stands after the turn (`whole_shape`): the lines around the change, each with its
    /// indent, its length and the turn that wrote it; never its text. Older builds leave it out, and a guest's File
    /// then draws the change alone.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub whole: Option<String>,
}

// The shape of a change (DESIGN.md, "The shape of a change for a guest"). A guest's page draws each changed line as a
// bar where its text would stand: from its indent, as long as the line, in the colour of the turn when added, grey and
// thin when removed, faint when kept around a change. Only the host's machine reads the lines; what it sends is
// `[+-=]INDENT.LENGTH` for each line and `~` between two changes, separated by spaces, never a character of the text.

/// The most lines of one file's change sent as a shape (a choice: the page draws at most 40 a file).
pub const SHAPE_LINES: usize = 60;
/// The most files of one turn given a shape (a choice: the page reads at most 12 a turn on the host's side too).
pub const SHAPE_FILES: usize = 12;
/// Lines kept around each change in a shape (as the host's own page shows them).
pub const SHAPE_CONTEXT: u32 = 3;
/// The widest indent and the longest line a shape says, in columns; longer ones are said as these (choices).
pub const SHAPE_INDENT: usize = 48;
pub const SHAPE_LEN: usize = 160;

/// The columns of a line's indent (a tab is 4) and of the rest of it, without trailing spaces.
fn line_shape(l: &str) -> (usize, usize) {
    let l = l.trim_end();
    let (mut ind, mut rest) = (0usize, 0usize);
    let mut lead = true;
    for c in l.chars() {
        if lead && (c == ' ' || c == '\t') {
            ind += if c == '\t' { 4 } else { 1 };
        } else {
            lead = false;
            rest += 1;
        }
    }
    (ind.min(SHAPE_INDENT), rest.min(SHAPE_LEN))
}

/// The shape of a unified diff of one file (`snapshot::file_diff`); None for a binary file or one with no line.
pub fn shape_of_diff(diff: &str) -> Option<String> {
    let (mut out, mut started, mut n) = (Vec::new(), false, 0usize);
    for l in diff.lines() {
        if l.starts_with("Binary files ") {
            return None;
        }
        if let Some(h) = l.strip_prefix("@@ -") {
            if started && n < SHAPE_LINES {
                out.push("~".to_string());
            }
            started = true;
            // `@@ -41,4 +41,5 @@`: where the part starts before and after the change.
            let start = |x: Option<&str>| x.and_then(|x| x.split(',').next()).and_then(|x| x.parse::<u32>().ok());
            let mut w = h.split(' ');
            if let (Some(a), Some(b)) = (start(w.next()), start(w.next().and_then(|x| x.strip_prefix('+'))))
                && n < SHAPE_LINES
            {
                out.push(format!("@{a}.{b}"));
            }
            continue;
        }
        if !started || n >= SHAPE_LINES {
            continue;
        }
        let k = match l.chars().next() {
            Some('+') => '+',
            Some('-') => '-',
            Some(' ') => '=',
            _ => continue,
        };
        let (i, len) = line_shape(&l[1..]);
        out.push(format!("{k}{i}.{len}"));
        n += 1;
    }
    while out.last().is_some_and(|t| t == "~" || t.starts_with('@')) {
        out.pop();
    }
    (n > 0).then(|| out.join(" "))
}

/// A part's start in a shape (`@OLD.NEW`), its two numbers, or None when it is not one.
fn shape_start(t: &str) -> Option<(u32, u32)> {
    let (a, b) = t.strip_prefix('@')?.split_once('.')?;
    let num = |x: &str| {
        (!x.is_empty() && x.len() <= 7 && x.bytes().all(|b| b.is_ascii_digit())).then(|| x.parse().ok()).flatten()
    };
    Some((num(a)?, num(b)?))
}

/// A shape as it goes to another machine: the shape without the parts' starts (what every build reads), and the starts
/// apart (`EarlierFile::at`), when each part has one.
pub fn shape_wire(s: Option<&str>) -> (Option<String>, Option<String>) {
    let Some(s) = s.and_then(shape_clean) else { return (None, None) };
    let (starts, rest): (Vec<&str>, Vec<&str>) = s.split(' ').partition(|t| t.starts_with('@'));
    let parts = rest.iter().filter(|t| **t == "~").count() + 1;
    let at = (starts.len() == parts).then(|| starts.iter().map(|t| &t[1..]).collect::<Vec<_>>().join(" "));
    (Some(rest.join(" ")), at)
}

/// A shape as received from another machine, with the parts' starts it sent apart put back in place (when they fit its
/// parts; else the shape alone). A shape that has its starts already is taken as it is.
pub fn shape_join(shape: Option<&str>, at: Option<&str>) -> Option<String> {
    let s = shape_clean(shape?)?;
    let Some(at) = at else { return Some(s) };
    if s.contains('@') {
        return Some(s);
    }
    let starts: Vec<&str> = at.split(' ').collect();
    let parts = s.split(' ').filter(|t| *t == "~").count() + 1;
    if starts.len() != parts || starts.iter().any(|t| shape_start(&format!("@{t}")).is_none()) {
        return Some(s);
    }
    let mut k = starts.into_iter();
    let mut out = vec![format!("@{}", k.next().unwrap_or_default())];
    for t in s.split(' ') {
        out.push(t.to_string());
        if t == "~" {
            out.push(format!("@{}", k.next().unwrap_or_default()));
        }
    }
    shape_clean(&out.join(" "))
}

/// A shape as received from another machine, made again from its numbers, or None when any part of it is not a
/// shape: so what reaches a page is only signs and numbers, within the caps, whatever was sent.
pub fn shape_clean(s: &str) -> Option<String> {
    let (mut out, mut n) = (Vec::new(), 0usize);
    for t in s.split(' ') {
        if t == "~" {
            // A part's start with no line after it starts nothing.
            if out.last().is_some_and(|x: &String| x.starts_with('@')) {
                out.pop();
            }
            if !out.is_empty() && out.last().is_some_and(|x| x != "~") {
                out.push(t.to_string());
            }
            continue;
        }
        if t.starts_with('@') {
            let (a, b) = shape_start(t)?;
            if n < SHAPE_LINES && !out.last().is_some_and(|x: &String| x.starts_with('@')) {
                out.push(format!("@{a}.{b}"));
            }
            continue;
        }
        let mut c = t.chars();
        let k = c.next()?;
        if !matches!(k, '+' | '-' | '=') {
            return None;
        }
        let (i, len) = c.as_str().split_once('.')?;
        let num = |x: &str| {
            (!x.is_empty() && x.len() <= 4 && x.bytes().all(|b| b.is_ascii_digit()))
                .then(|| x.parse::<usize>().ok())
                .flatten()
        };
        let (i, len) = (num(i)?.min(SHAPE_INDENT), num(len)?.min(SHAPE_LEN));
        if n == SHAPE_LINES {
            break;
        }
        out.push(format!("{k}{i}.{len}"));
        n += 1;
    }
    while out.last().is_some_and(|t| t == "~" || t.starts_with('@')) {
        out.pop();
    }
    (n > 0).then(|| out.join(" "))
}

// The shape of a whole file (DESIGN.md, "The shape of a change for a guest"): what a guest's File draws. The file as it
// stands after the turn, the lines around what the turn wrote (`WHOLE_AROUND` on each side, at most `WHOLE_LINES`), each
// said as `+I.L` (written by this turn), `^K.I.L` (written K turns before it in the session) or `=I.L` (there before
// the session, or not found in a turn); `@N` where a part starts in the file and `~` between parts. No character of
// the text, and only turns of the session the guest is in.

/// The most lines of one file's whole shape (a choice: about two screens of File).
pub const WHOLE_LINES: usize = 80;
/// Lines kept on each side of what the turn wrote (as the host's own File shows them).
pub const WHOLE_AROUND: usize = 6;
/// The furthest back a line is said to be written, in turns (a choice; older ones are said as from before).
pub const WHOLE_BACK: usize = 99;

/// The whole shape of a file: `text` as it stands after the turn, `added` the numbers (from 1) of the lines the turn
/// wrote, and `back(line)` how many turns before this one wrote a line of the same words, if one did. None for a file
/// with no line.
pub fn whole_shape(
    text: &str,
    added: &std::collections::BTreeSet<usize>,
    back: &dyn Fn(&str) -> Option<usize>,
) -> Option<String> {
    let lines: Vec<&str> = text.lines().collect();
    if lines.is_empty() {
        return None;
    }
    let mut keep = std::collections::BTreeSet::new();
    let hot: Vec<usize> = added.iter().copied().filter(|n| *n >= 1 && *n <= lines.len()).collect();
    if hot.is_empty() {
        keep.extend(1..=lines.len().min(20));
    }
    for n in &hot {
        if keep.len() >= WHOLE_LINES {
            break;
        }
        for k in n.saturating_sub(WHOLE_AROUND).max(1)..=(n + WHOLE_AROUND).min(lines.len()) {
            if keep.len() < WHOLE_LINES {
                keep.insert(k);
            }
        }
    }
    let (mut out, mut last) = (Vec::new(), 0usize);
    for n in keep {
        if last == 0 || n != last + 1 {
            if last > 0 {
                out.push("~".to_string());
            }
            out.push(format!("@{n}"));
        }
        last = n;
        let l = lines[n - 1];
        let (i, len) = line_shape(l);
        if added.contains(&n) {
            out.push(format!("+{i}.{len}"));
        } else if let Some(k) =
            (!l.trim().is_empty()).then(|| back(l.trim())).flatten().filter(|k| (1..=WHOLE_BACK).contains(k))
        {
            out.push(format!("^{k}.{i}.{len}"));
        } else {
            out.push(format!("={i}.{len}"));
        }
    }
    Some(out.join(" "))
}

/// The numbers (from 1, in the file after the change) of the lines a unified diff adds.
pub fn added_of(diff: &str) -> std::collections::BTreeSet<usize> {
    let (mut out, mut n, mut started) = (std::collections::BTreeSet::new(), 0usize, false);
    for l in diff.lines() {
        if let Some(h) = l.strip_prefix("@@ -") {
            started = true;
            n = h
                .split(' ')
                .nth(1)
                .and_then(|x| x.strip_prefix('+'))
                .and_then(|x| x.split(',').next())
                .and_then(|x| x.parse().ok())
                .unwrap_or(0);
            continue;
        }
        if !started {
            continue;
        }
        match l.chars().next() {
            Some('+') => {
                out.insert(n);
                n += 1;
            }
            Some(' ') => n += 1,
            _ => {}
        }
    }
    out
}

/// A whole shape as received from another machine, made again from its numbers, or None when any part of it is not
/// one: so what reaches a page is only signs and numbers, within the caps.
pub fn whole_clean(s: &str) -> Option<String> {
    let num = |x: &str, max: usize| {
        (!x.is_empty() && x.len() <= 7 && x.bytes().all(|b| b.is_ascii_digit()))
            .then(|| x.parse::<usize>().ok())
            .flatten()
            .map(|v| v.min(max))
    };
    let (mut out, mut n) = (Vec::new(), 0usize);
    for t in s.split(' ') {
        if n == WHOLE_LINES {
            break;
        }
        if t == "~" {
            if out.last().is_some_and(|x: &String| x != "~" && !x.starts_with('@')) {
                out.push(t.to_string());
            }
            continue;
        }
        if let Some(v) = t.strip_prefix('@') {
            let v = num(v, 9_999_999)?;
            if out.last().is_some_and(|x: &String| x.starts_with('@')) {
                out.pop();
            }
            out.push(format!("@{v}"));
            continue;
        }
        let (k, rest) = t.split_at(t.char_indices().nth(1).map(|x| x.0).unwrap_or(t.len()));
        let (back, rest) = match k {
            "^" => {
                let (b, r) = rest.split_once('.')?;
                (Some(num(b, WHOLE_BACK)?.max(1)), r)
            }
            "+" | "=" => (None, rest),
            _ => return None,
        };
        let (i, len) = rest.split_once('.')?;
        let (i, len) = (num(i, SHAPE_INDENT)?, num(len, SHAPE_LEN)?);
        out.push(match back {
            Some(b) => format!("^{b}.{i}.{len}"),
            None => format!("{k}{i}.{len}"),
        });
        n += 1;
    }
    while out.last().is_some_and(|t| t == "~" || t.starts_with('@')) {
        out.pop();
    }
    (n > 0).then(|| out.join(" "))
}

/// One page of earlier turns, the answer to one ask. The turns are those of the open range of host ids (`after`,
/// `before`) the ask named, newest first.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Earlier {
    /// `shared`: turns follow (maybe none); `from-now`: the host shares the session only from when it went live;
    /// `off`: the host's computer keeps no history; `none`: it kept no turn of this session from before.
    pub state: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub after: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub before: Option<i64>,
    #[serde(default)]
    pub turns: Vec<EarlierTurn>,
    /// Older turns of the range remain: ask again with `before` the oldest id here.
    #[serde(default)]
    pub more: bool,
    /// How many earlier turns the host's computer holds of the session, and how many of them are not sent at all
    /// (beyond `EARLIER_MAX_TURNS`).
    #[serde(default)]
    pub kept: i64,
    #[serde(default)]
    pub not_sent: i64,
}

/// An earlier turn as a guest may see it, through the very function the live stream's events go through
/// (`for_guest`): its prompt as a `TurnStarted`'s text, its reply as a `Text`, each tool as a `Tool`, so the caps,
/// the marks for hidden characters, the host's home shown as `~` and team links taken out are the live stream's.
/// Changed files: only names the activity log's rule for an edit's target accepts (`activity::valid_target`), so
/// the redaction rules hide what they hide anywhere else; the rest are counted. Tool calls and files beyond
/// `EARLIER_TOOLS` and `EARLIER_FILES` are counted only. Run again on the guest's machine for what it receives.
pub fn earlier_for_guest(t: &EarlierTurn, home: &str) -> EarlierTurn {
    let prompt = match for_guest(
        &Event::TurnStarted {
            turn: 0,
            source: t.source.clone(),
            by: None,
            suggested_by: None,
            changed: false,
            at: t.at,
            text: t.prompt.clone(),
        },
        home,
    ) {
        Some(Event::TurnStarted { text, .. }) => text,
        _ => String::new(),
    };
    let reply = match for_guest(&Event::Text { turn: 0, text: t.reply.clone() }, home) {
        Some(Event::Text { text, .. }) => text,
        _ => String::new(),
    };
    let tools: Vec<EarlierTool> = t
        .tools
        .iter()
        .take(EARLIER_TOOLS)
        .filter_map(|x| {
            let ev = Event::Tool { turn: 0, call: String::new(), name: x.name.clone(), input: x.shown.clone() };
            match for_guest(&ev, home) {
                Some(Event::Tool { name, input, .. }) => Some(EarlierTool { name, shown: input, ok: x.ok }),
                _ => None,
            }
        })
        .collect();
    let mut hidden = t.hidden_files.max(0);
    let (mut files, mut beyond) = (Vec::new(), 0i64);
    for f in &t.files {
        if !crate::activity::valid_target("edit", &f.path) {
            hidden += 1;
        } else if files.len() < EARLIER_FILES {
            let (path, _) = for_guest_field(&f.path, EARLIER_PATH, home);
            let (shape, at) = shape_wire(shape_join(f.shape.as_deref(), f.at.as_deref()).as_deref());
            files.push(EarlierFile {
                path,
                added: f.added,
                removed: f.removed,
                shape,
                at,
                whole: f.whole.as_deref().and_then(whole_clean),
            });
        } else {
            beyond += 1;
        }
    }
    let name = |s: &Option<String>| s.as_ref().map(|s| for_guest_field(s, 64, home).0);
    let word = |s: &str, max: usize| for_guest_field(s, max, home).0;
    EarlierTurn {
        id: t.id,
        source: word(&t.source, 16),
        by: name(&t.by),
        suggested_by: name(&t.suggested_by),
        changed: t.changed,
        at: t.at,
        end: t.end,
        how: t.how.as_ref().map(|h| word(h, 16)),
        prompt,
        reply,
        more_tools: t.more_tools.max(0) + t.tools.len().saturating_sub(tools.len()) as i64,
        tools,
        lines: word(&t.lines, 16),
        hidden_files: hidden,
        more_files: t.more_files.max(0) + beyond,
        files,
        stopped: t.stopped.as_ref().map(|w| for_guest_field(w, 300, home).0),
    }
}

/// The size of a turn on the wire.
pub fn earlier_bytes(t: &EarlierTurn) -> usize {
    serde_json::to_vec(t).map_or(usize::MAX, |v| v.len())
}

/// The size of a value on the wire, with the comma that follows it in a list.
fn listed_bytes<T: Serialize>(v: &T) -> usize {
    serde_json::to_vec(v).map_or(usize::MAX, |v| v.len()) + 1
}

/// `t` cut until it fits a page on its own: its tool calls, then its files, go from the end (counted), then its
/// reply and its prompt are shortened.
pub fn earlier_fit(mut t: EarlierTurn, max: usize) -> EarlierTurn {
    // Each tool call and file is measured once and taken off by its own size, so a turn of large tool calls costs one
    // pass, not one serialization per call taken off; the exact loops below then settle the last bytes.
    let mut total = earlier_bytes(&t);
    if total <= max {
        return t;
    }
    while total > max && !t.tools.is_empty() {
        let x = t.tools.pop().unwrap_or_default();
        total = total.saturating_sub(listed_bytes(&x));
        t.more_tools += 1;
    }
    // The shapes go before any file does: a file named without its shape still says what changed.
    for f in t.files.iter_mut().rev() {
        if total <= max {
            break;
        }
        if let Some(s) = f.shape.take() {
            total = total.saturating_sub(s.len() + 12 + f.at.take().map_or(0, |a| a.len() + 7));
        }
    }
    while total > max && !t.files.is_empty() {
        let f = t.files.pop().unwrap_or_default();
        total = total.saturating_sub(listed_bytes(&f));
        t.more_files += 1;
    }
    while earlier_bytes(&t) > max && !t.tools.is_empty() {
        t.tools.pop();
        t.more_tools += 1;
    }
    while earlier_bytes(&t) > max && !t.files.is_empty() {
        t.files.pop();
        t.more_files += 1;
    }
    for _ in 0..8 {
        if earlier_bytes(&t) <= max {
            break;
        }
        let half = |s: &str| format!("{}{CUT_MARK}", s.chars().take(s.chars().count() / 2).collect::<String>());
        if t.reply.len() >= t.prompt.len() {
            t.reply = half(&t.reply);
        } else {
            t.prompt = half(&t.prompt);
        }
    }
    t
}

/// The turns that make one page, from `turns` (newest first, each already for a guest): as many as fit in
/// `MAX_FRAME_BYTES` with room for the rest of the frame, at most `EARLIER_PAGE_TURNS`, at least one. Whether some
/// were left out.
pub fn earlier_page(turns: Vec<EarlierTurn>) -> (Vec<EarlierTurn>, bool) {
    let room = EARLIER_TURN_BYTES;
    let mut out = Vec::new();
    let mut used = 0;
    let total = turns.len();
    for t in turns {
        let t = earlier_fit(t, room);
        let n = earlier_bytes(&t) + 1;
        if out.len() >= EARLIER_PAGE_TURNS || (!out.is_empty() && used + n > room) {
            break;
        }
        used += n;
        out.push(t);
    }
    let left = out.len() < total;
    (out, left)
}

/// One line for a terminal view.
/// One turn from before a join, as the join view prints it: who and when, the prompt, the reply, the tools and the
/// files.
pub fn earlier_line(t: &EarlierTurn, agent: &str) -> String {
    let agent = crate::agent::display_name(agent);
    let day = crate::render::day_hhmm(t.at);
    let indent = |t: &str| t.replace('\n', "\n      | ");
    let who = match (&t.by, &t.suggested_by) {
        (Some(b), Some(s)) if t.changed => format!("{b} (from {s}'s suggestion, changed)"),
        (Some(b), Some(s)) => format!("{s} (suggested, {b} sent it)"),
        (Some(b), None) => b.clone(),
        _ => "?".into(),
    };
    let mut s = format!("{day} [earlier] {who}: {}", indent(&t.prompt));
    if !t.reply.is_empty() {
        s.push_str(&format!("\n      {agent}: {}", indent(&t.reply)));
    }
    if !t.tools.is_empty() {
        let tools: Vec<String> = t
            .tools
            .iter()
            .map(|x| {
                let how = match x.ok {
                    Some(true) => "worked",
                    Some(false) => "failed",
                    None => "no result",
                };
                format!("{} ({how})", x.name)
            })
            .collect();
        let more = if t.more_tools > 0 { format!(" and {} more", t.more_tools) } else { String::new() };
        s.push_str(&format!("\n      tools: {}{more}", tools.join(", ")));
    }
    if !t.files.is_empty() || t.hidden_files > 0 {
        let files: Vec<String> = t
            .files
            .iter()
            .map(|f| match (f.added, f.removed) {
                (Some(a), Some(r)) => format!("{} +{a} -{r}", f.path),
                _ => f.path.clone(),
            })
            .collect();
        let mut tail = String::new();
        if t.more_files > 0 {
            tail.push_str(&format!(" and {} more", t.more_files));
        }
        if t.hidden_files > 0 {
            tail.push_str(&format!(" ({} not named)", t.hidden_files));
        }
        s.push_str(&format!("\n      files: {}{tail}", files.join(", ")));
    }
    s
}

pub fn line(item: &Item, agent: &str) -> String {
    let agent = crate::agent::display_name(agent);
    let clock = crate::render::hhmm(item.at);
    let indent = |t: &str| t.replace('\n', "\n      | ");
    match &item.event {
        Event::Info { info } => {
            let who = info.driver.clone().unwrap_or_else(|| info.host.clone());
            let mut s = format!("{clock} {who} drives. In: {}", names(&info.people));
            if let Some(o) = &info.open_elsewhere {
                s.push_str(&format!(". {o}"));
            }
            s
        }
        Event::TurnStarted { turn, source, by, suggested_by, changed, text, .. } => {
            let who = match (source.as_str(), by, suggested_by) {
                ("self", Some(g), _) => format!("{agent}, by itself, counted to {g}"),
                ("self", None, _) => format!("{agent}, by itself"),
                ("terminal", ..) => "the host's terminal".into(),
                (_, Some(b), Some(s)) if *changed => format!("{b} (from {s}'s suggestion, changed)"),
                (_, Some(b), Some(s)) => format!("{s} (suggested, {b} sent it)"),
                (_, Some(b), None) => b.clone(),
                _ => "?".into(),
            };
            format!("{clock} [turn {turn}] {who}: {}", indent(text))
        }
        Event::Text { text, .. } => format!("{clock} {agent}: {}", indent(text)),
        // Never on a stream that is read back: words as written are only drawn.
        Event::Piece { .. } => String::new(),
        Event::Tool { name, input, .. } => format!("{clock}   {name} {}", crate::util::one_line(input, 200)),
        Event::ToolDone { output, error, .. } => {
            format!("{clock}   {} {}", if *error { "failed:" } else { "->" }, crate::util::one_line(output, 200))
        }
        Event::Ask { request, kind, tool, shown, hidden, by, too_large, cut, terminal, .. } => {
            let what = match kind.as_str() {
                "question" => format!("{agent} asks a question"),
                "plan" => format!("{agent} asks to go ahead with a plan"),
                _ if tool == "Bash" => format!("{agent} wants to run a command"),
                _ if matches!(tool.as_str(), "Edit" | "Write" | "apply_patch") => {
                    format!("{agent} wants to edit a file")
                }
                _ => format!("{agent} wants to use the tool {tool}"),
            };
            let mut s = format!(
                "{clock} PERMISSION {} ({what}, in {}'s turn):\n      | {}",
                short_id(request),
                by.as_deref().unwrap_or("the host"),
                indent(shown)
            );
            if *hidden > 0 {
                s.push_str(&format!(
                    "\n      This holds {hidden} character{} you cannot see. {} marked above.",
                    if *hidden == 1 { "" } else { "s" },
                    if *hidden == 1 { "It is" } else { "They are" }
                ));
            }
            if *too_large {
                s.push_str("\n      This request is too large to show here. Deny it, or end the live session.");
            }
            if *cut {
                s.push_str("\n      Shortened for you; the host sees it whole.");
            }
            if *terminal {
                s.push_str(&format!("\n      Huddle does not answer this one: answer it in the {agent} terminal."));
            }
            s
        }
        Event::Answered { request, outcome, by } => format!("{clock} request {} {outcome} ({by})", short_id(request)),
        Event::Gate { tool, approvers, rule, deadline, .. } => format!(
            "{clock} {} must approve this first ({tool}, rule {rule}); no answer by {} counts as no",
            approvers.join(" or "),
            crate::render::hhmm(*deadline)
        ),
        Event::GateSettled { outcome, .. } => format!("{clock} the approval gate: {outcome}"),
        Event::TurnEnded { turn, how } => format!("{clock} [turn {turn}] ended ({how})"),
        Event::Waiting { items } => {
            let w: Vec<String> = items
                .iter()
                .map(|i| format!("[{}] {}: {}", i.code, i.person, crate::util::one_line(&i.text, 80)))
                .collect();
            format!("{clock} waiting suggestions: {}", if w.is_empty() { "none".into() } else { w.join("; ") })
        }
        Event::Passing { to } => {
            format!("{clock} confirm in the window huddle opened. {to} cannot drive until you do.")
        }
        Event::PassDone { to, outcome } => format!("{clock} pass to {to}: {outcome}"),
        Event::Notice { text, .. } => format!("{clock} {text}"),
        Event::Ended { why, reopen } => match reopen {
            Some(r) => format!("{clock} the live session ended: {why}. Go on with it alone: {r}"),
            None => format!("{clock} the live session ended: {why}."),
        },
    }
}

fn names(people: &[Person]) -> String {
    people.iter().map(|p| format!("{} ({})", p.name, p.role)).collect::<Vec<_>>().join(", ")
}

/// The first characters of an id, for a line a person reads and types back.
pub fn short_id(id: &str) -> String {
    id.chars().filter(char::is_ascii_alphanumeric).take(8).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn kept_turn(id: i64) -> EarlierTurn {
        EarlierTurn {
            id,
            source: "own".into(),
            by: Some("alice".into()),
            at: 1_000 + id,
            end: Some(2_000 + id),
            how: Some("done".into()),
            prompt: format!("fix the header {id}"),
            reply: "Fixed.".into(),
            tools: vec![EarlierTool { name: "Bash".into(), shown: "cargo test".into(), ok: Some(false) }],
            lines: "counted".into(),
            files: vec![EarlierFile {
                path: "src/a.rs".into(),
                added: Some(3),
                removed: Some(1),
                shape: None,
                at: None,
                whole: None,
            }],
            ..Default::default()
        }
    }

    #[test]
    fn an_earlier_turn_goes_to_a_guest_as_the_live_stream_s_events_do() {
        let home = "/home/alice";
        let mut t = kept_turn(1);
        t.prompt = format!("read {home}/notes.txt\u{202E}{}", "p".repeat(5000));
        t.reply = format!("done\u{200B}{}", "r".repeat(5000));
        t.tools = vec![
            EarlierTool { name: "Bash".into(), shown: "c".repeat(3000), ok: Some(true) },
            EarlierTool { name: "Read".into(), shown: format!("{home}/x"), ok: None },
        ];
        t.files = vec![
            EarlierFile {
                path: "src/a.rs".into(),
                added: Some(3),
                removed: Some(1),
                shape: None,
                at: None,
                whole: None,
            },
            EarlierFile {
                path: "/etc/passwd".into(),
                added: Some(1),
                removed: Some(0),
                shape: None,
                at: None,
                whole: None,
            },
            EarlierFile { path: "../up.rs".into(), added: None, removed: None, shape: None, at: None, whole: None },
        ];
        let g = earlier_for_guest(&t, home);
        // The same text the live stream's events would carry.
        let started = for_guest(
            &Event::TurnStarted {
                turn: 0,
                source: "own".into(),
                by: None,
                suggested_by: None,
                changed: false,
                at: t.at,
                text: t.prompt.clone(),
            },
            home,
        );
        assert!(matches!(started, Some(Event::TurnStarted { text, .. }) if text == g.prompt));
        assert!(g.prompt.starts_with("read ~/notes.txt[U+202E]") && g.prompt.ends_with(CUT_MARK), "{}", g.prompt);
        assert_eq!(g.prompt.chars().count(), crate::grant::MAX_PROMPT + CUT_MARK.chars().count());
        assert!(g.reply.starts_with("done[U+200B]") && g.reply.ends_with(CUT_MARK));
        assert!(g.tools[0].shown.ends_with(CUT_MARK) && g.tools[0].shown.chars().count() < 2100);
        assert_eq!(g.tools[1].shown, "~/x");
        assert_eq!((g.tools[0].ok, g.tools[1].ok), (Some(true), None));
        // Only names an edit's target may have: the rest are counted, never named.
        assert_eq!(g.files.len(), 1);
        assert_eq!(
            g.files[0],
            EarlierFile {
                path: "src/a.rs".into(),
                added: Some(3),
                removed: Some(1),
                shape: None,
                at: None,
                whole: None
            }
        );
        assert_eq!(g.hidden_files, 2);
        let json = serde_json::to_string(&g).unwrap();
        assert!(!json.contains("passwd") && !json.contains("up.rs") && !json.contains(home), "{json}");
        // Run again on the guest's machine, it stays within the caps.
        let again = earlier_for_guest(&g, "");
        assert!(again.prompt.chars().count() <= crate::grant::MAX_PROMPT + CUT_MARK.chars().count());
        assert_eq!(again.files, g.files);
        assert_eq!(again.hidden_files, 2);
    }

    #[test]
    fn tools_and_files_beyond_the_caps_are_counted_and_a_page_fits_a_frame() {
        let mut t = kept_turn(1);
        t.tools = (0..EARLIER_TOOLS + 5)
            .map(|i| EarlierTool { name: "Bash".into(), shown: format!("{i} {}", "x".repeat(1900)), ok: None })
            .collect();
        t.files = (0..EARLIER_FILES + 7)
            .map(|i| EarlierFile {
                path: format!("src/f{i}.rs"),
                added: Some(1),
                removed: Some(0),
                shape: None,
                at: None,
                whole: None,
            })
            .collect();
        t.more_tools = 2;
        let g = earlier_for_guest(&t, "");
        assert_eq!(g.tools.len(), EARLIER_TOOLS);
        assert_eq!(g.more_tools, 7);
        assert_eq!(g.files.len(), EARLIER_FILES);
        assert_eq!(g.more_files, 7);
        // One turn this large is cut to fit a frame on its own, its tools counted.
        let (page, left) = earlier_page(vec![g.clone()]);
        assert!(!left);
        assert!(earlier_bytes(&page[0]) <= MAX_FRAME_BYTES - 1024);
        assert_eq!(page[0].tools.len() as i64 + page[0].more_tools, EARLIER_TOOLS as i64 + 7);
        // Many small turns: a page holds at most EARLIER_PAGE_TURNS, newest first as given.
        let many: Vec<EarlierTurn> = (1..=80).rev().map(|i| earlier_for_guest(&kept_turn(i), "")).collect();
        let (page, left) = earlier_page(many);
        assert!(left);
        assert_eq!(page.len(), EARLIER_PAGE_TURNS);
        assert_eq!(page[0].id, 80);
        let wire = serde_json::to_vec(&Earlier { state: "shared".into(), turns: page, ..Default::default() }).unwrap();
        assert!(wire.len() <= MAX_FRAME_BYTES, "{}", wire.len());
    }

    #[test]
    fn guest_text_rules() {
        assert!(guest_text_fault("fix the test", "alice").is_none());
        assert!(guest_text_fault("mail bob@example.com about it", "alice").is_none());
        let slash = guest_text_fault("/compact", "alice").unwrap();
        assert_eq!(slash, "Text starting with / or ! is for alice to type.");
        assert!(guest_text_fault("  !rm -rf x", "alice").is_some());
        for t in ["read @/etc/passwd", "see @~/x", "(@/x)", "@path", "end@", "a @b"] {
            assert!(
                guest_text_fault(t, "alice").is_some_and(|w| w.contains("would attach a file from alice's computer")),
                "{t}"
            );
        }
        // A slash or bang later in the text is fine.
        assert!(guest_text_fault("use a/b and say hi!", "alice").is_none());
    }

    #[test]
    fn modes_order_and_refusals() {
        assert!(looser("acceptEdits", "default"));
        assert!(looser("default", "plan"));
        assert!(!looser("plan", "default"));
        assert!(!looser("default", "default"));
        assert!(looser("bypassPermissions", "auto"));
        assert!(looser("something-new", "auto"), "an unknown mode counts as loosest");
        assert!(mode_refusal("bypassPermissions").is_some_and(|w| w.contains("skips permission prompts")));
        assert!(mode_refusal("auto").is_none() && mode_refusal("default").is_none());
        assert!(mode_refusal("dontAsk").is_some());
    }

    #[test]
    fn hidden_characters_are_marked_in_place() {
        let (s, n) = mark_hidden("rm\u{200B} -rf\u{202E}x");
        assert_eq!(s, "rm[U+200B] -rf[U+202E]x");
        assert_eq!(n, 2);
        let (s, n) = mark_hidden("plain\ttext\nlines");
        assert_eq!((s.as_str(), n), ("plain\ttext\nlines", 0));
        // An emoji keeps its selector; a lone selector is marked.
        assert_eq!(mark_hidden("\u{2764}\u{FE0F}").1, 0);
        assert_eq!(mark_hidden("\u{FE0F}").1, 1);
    }

    #[test]
    fn shown_is_whole_and_an_edit_is_a_change() {
        let long = "x".repeat(300_000);
        let (s, _) = shown("Bash", &json!({ "command": long, "description": "d" }));
        assert_eq!(s.len(), 300_000, "never cut");
        let (s, _) = shown("Edit", &json!({ "file_path": "/w/a.rs", "old_string": "one\ntwo", "new_string": "three" }));
        assert_eq!(s, "/w/a.rs\n- one\n- two\n+ three");
        // An edit that adds lines between lines it keeps shows the kept ones once, as lines that stay (seen: a new
        // test added after an old one read as the old test removed and added back, the new lines out of view).
        let old = "def test_fern():\n    assert a\n\nif __name__:\n    test_fern()";
        let new = "def test_fern():\n    assert a\n\ndef test_cactus():\n    assert b\n\nif __name__:\n    test_fern()\n    test_cactus()";
        let (s, _) = shown("Edit", &json!({ "file_path": "/w/t.py", "old_string": old, "new_string": new }));
        assert_eq!(
            s,
            "/w/t.py\n  def test_fern():\n      assert a\n  \n+ def test_cactus():\n+     assert b\n+ \n  if __name__:\n      test_fern()\n+     test_cactus()"
        );
        let many: String = (0..20).map(|i| format!("l{i}\n")).collect();
        let (s, _) = shown(
            "Edit",
            &json!({ "file_path": "/w/m", "old_string": many, "new_string": many.replace("l10\n", "ten\n") }),
        );
        assert_eq!(
            s,
            "/w/m\n  (7 lines before it stay as they are)\n  l7\n  l8\n  l9\n- l10\n+ ten\n  l11\n  l12\n  l13\n  (6 lines after it stay as they are)"
        );
        let (s, _) = shown("Write", &json!({ "file_path": "/w/n.txt", "content": "hi" }));
        assert_eq!(s, "/w/n.txt\n+ hi");
        let q = json!({ "questions": [{ "question": "Red or blue?", "options": [{ "label": "Red" }, { "label": "Blue" }] }] });
        assert_eq!(shown("AskUserQuestion", &q).0, "Red or blue?\n  - Red\n  - Blue");
        assert_eq!(ask_kind("AskUserQuestion"), "question");
        assert_eq!(ask_kind("ExitPlanMode"), "plan");
        assert_eq!(ask_kind("Bash"), "tool");
    }

    #[test]
    fn what_changes_what_runs_is_shown_with_it() {
        // Measured on the real Claude Code: a command it asks to run in the background outlives a stop.
        let bg = json!({ "command": "sleep 20 && touch bg.txt", "description": "d", "run_in_background": true });
        let (s, _) = shown("Bash", &bg);
        assert!(s.starts_with("sleep 20 && touch bg.txt\n\nIt runs in the background"), "{s}");
        assert!(in_background("Bash", &bg) && !in_background("Bash", &json!({ "command": "ls" })));
        assert!(!in_background("Bash", &json!({ "command": "ls", "run_in_background": false })));
        assert_eq!(notes("Bash", &bg).len(), 1);
        assert!(s.ends_with(&notes("Bash", &bg)[0]), "a view finds the notes at the end of what is shown");
        let all = json!({ "command": "x", "timeout": 600000, "dangerouslyDisableSandbox": true, "newField": [1] });
        let n = notes("Bash", &all);
        assert!(n.contains(&"Time limit: 600000 ms.".to_string()), "{n:?}");
        assert!(n.contains(&"It asks to run outside the sandbox.".to_string()), "{n:?}");
        assert!(n.contains(&"newField: [1]".to_string()), "a field Huddle does not know is shown too: {n:?}");
        let e = json!({ "file_path": "/w/a.rs", "old_string": "a", "new_string": "b", "replace_all": true });
        let (s, _) = shown("Edit", &e);
        assert_eq!(s, "/w/a.rs\n- a\n+ b\n\nIt replaces every match in the file, not only the one shown.");
        // Nothing more for a plain command, or for a tool whose whole input is shown.
        assert!(notes("Bash", &json!({ "command": "ls", "description": "list" })).is_empty());
        assert!(notes("WebFetch", &json!({ "url": "u", "x": true })).is_empty());
    }

    #[test]
    fn joiners_next_to_ascii_are_marked_and_emoji_keep_theirs() {
        assert_eq!(mark_hidden("echo ok\u{200D}"), ("echo ok[U+200D]".to_string(), 1));
        assert_eq!(mark_hidden("r\u{200C}m").1, 1);
        assert_eq!(mark_hidden("\u{200D}x").1, 1);
        // A family emoji, and a Persian word with a non-joiner, are left as they are.
        assert_eq!(mark_hidden("\u{1F468}\u{200D}\u{1F469}").1, 0);
        assert_eq!(mark_hidden("\u{645}\u{6CC}\u{200C}\u{62E}\u{648}\u{627}\u{647}\u{645}").1, 0);
        // A hidden character right after another is marked too.
        assert_eq!(mark_hidden("a\u{202E}\u{200B}b"), ("a[U+202E][U+200B]b".to_string(), 2));
    }

    #[test]
    fn the_host_s_views_get_direction_characters_marked_everywhere() {
        let ev = Event::TurnStarted {
            turn: 1,
            source: "host".into(),
            by: None,
            suggested_by: None,
            changed: false,
            at: 0,
            text: "echo \u{202E}gnp.exe".into(),
        };
        let Event::TurnStarted { text, .. } = for_host(ev) else { panic!() };
        assert_eq!(text, "echo [U+202E]gnp.exe");
        for ev in [
            Event::Text { turn: 1, text: "a\u{2066}b".into() },
            Event::Tool { turn: 1, call: "c".into(), name: "Read".into(), input: "f\u{202E}.rs".into() },
            Event::ToolDone { call: "c".into(), output: "o\u{200B}".into(), error: false },
            Event::Notice { kind: "note".into(), text: "n\u{202D}".into(), turn: None, files: vec![] },
            Event::Waiting {
                items: vec![WaitingItem { code: "A".into(), person: "bob".into(), text: "s\u{202E}".into(), at: 0 }],
            },
        ] {
            let out = serde_json::to_string(&for_host(ev)).unwrap();
            assert!(out.contains("[U+") && !out.contains(['\u{202E}', '\u{2066}', '\u{200B}', '\u{202D}']), "{out}");
        }
        let plain = Event::Text { turn: 1, text: "plain".into() };
        assert_eq!(for_host(plain.clone()), plain);
    }

    #[test]
    fn the_hash_binds_request_tool_and_input() {
        let i = json!({ "command": "ls", "description": "list" });
        let h = ask_hash("r1", "Bash", &i);
        assert_eq!(h.len(), 64);
        assert_eq!(h, ask_hash("r1", "Bash", &json!({ "description": "list", "command": "ls" })), "canonical");
        assert_ne!(h, ask_hash("r2", "Bash", &i));
        assert_ne!(h, ask_hash("r1", "Write", &i));
        assert_ne!(h, ask_hash("r1", "Bash", &json!({ "command": "ls -a", "description": "list" })));
    }

    #[test]
    fn a_guest_gets_the_watch_full_caps_and_no_home_path() {
        let ev = Event::Tool { turn: 1, call: "c".into(), name: "Bash".into(), input: "y".repeat(5000) };
        let Some(Event::Tool { input, .. }) = for_guest(&ev, "/home/alice") else { panic!() };
        assert_eq!(input.chars().count(), 2000 + CUT_MARK.chars().count());
        let ev = Event::Text { turn: 1, text: "see /home/alice/web/a.rs\u{200B}".into() };
        let Some(Event::Text { text, .. }) = for_guest(&ev, "/home/alice") else { panic!() };
        assert_eq!(text, "see ~/web/a.rs[U+200B]");
        let ask = Event::Ask {
            request: "r".into(),
            kind: "tool".into(),
            tool: "Bash".into(),
            shown: "z".repeat(3000),
            hidden: 0,
            hash: "h".into(),
            turn: 1,
            by: None,
            too_large: false,
            cut: false,
            terminal: false,
            notes: vec![],
        };
        let Some(Event::Ask { cut, hash, .. }) = for_guest(&ask, "/home/alice") else { panic!() };
        assert!(cut && hash == "h");
        let w = WaitingItem { code: "K7QX".into(), person: "carol".into(), text: "is 423 final too?".into(), at: 5 };
        let Some(Event::Waiting { items }) = for_guest(&Event::Waiting { items: vec![w; 20] }, "/h") else {
            panic!("a guest sees the suggestions that wait")
        };
        assert_eq!(items.len(), MAX_WAITING_SHOWN);
        assert!(items.iter().all(|i| i.code.is_empty() && i.person == "carol"), "never the host's codes");
        let ended = Event::Ended { why: "x".into(), reopen: Some("cd /home/alice && claude --resume 1".into()) };
        assert_eq!(for_guest(&ended, "/home/alice"), Some(Event::Ended { why: "x".into(), reopen: None }));
    }

    #[test]
    fn only_prompts_sends_and_allows_raise() {
        assert!(Action::Prompt { text: "x".into(), seen: 0, take: false }.raises());
        assert!(Action::Send { code: "ABCD".into(), seen: 0 }.raises());
        let allow = Action::Answer { request: "r".into(), hash: "h".into(), answer: Answer::Allow { answers: None } };
        assert!(allow.raises());
        let deny =
            Action::Answer { request: "r".into(), hash: "h".into(), answer: Answer::Deny { message: String::new() } };
        assert!(!deny.raises());
        for a in [Action::Stop, Action::Take, Action::End, Action::Dismiss { code: "A".into(), why: None }] {
            assert!(!a.raises(), "{a:?}");
        }
    }

    #[test]
    fn events_keep_their_wire_names() {
        let v = serde_json::to_value(Event::TurnEnded { turn: 3, how: "done".into() }).unwrap();
        assert_eq!(v, json!({ "e": "turn_ended", "turn": 3, "how": "done" }));
        let v = serde_json::to_value(Action::Stop).unwrap();
        assert_eq!(v, json!({ "act": "stop" }));
    }

    #[test]
    fn a_shape_says_indent_length_and_kind_never_the_text() {
        let d = "diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1,3 +1,3 @@\n fn secret_name() {\n-    let pw = \"hunter2\";\n+\tlet pw = env();  \n }\n@@ -40 +40 @@\n-x\n+yy\n";
        let s = shape_of_diff(d).unwrap();
        assert_eq!(s, "@1.1 =0.18 -4.19 +4.15 =0.1 ~ @40.40 -0.1 +0.2");
        assert!(!s.contains("secret") && !s.contains("hunter2"));
        // On the wire the parts' starts go apart, so an older build (which takes no other sign) reads the shape.
        let (wire, at) = shape_wire(Some(&s));
        assert_eq!((wire.as_deref(), at.as_deref()), (Some("=0.18 -4.19 +4.15 =0.1 ~ -0.1 +0.2"), Some("1.1 40.40")));
        assert_eq!(shape_join(wire.as_deref(), at.as_deref()).as_deref(), Some(&*s));
        // From an older build: no starts, the shape alone; starts that do not fit its parts are left out.
        assert_eq!(shape_join(wire.as_deref(), None), wire);
        assert_eq!(shape_join(wire.as_deref(), Some("1.1")), wire);
        assert_eq!(shape_join(wire.as_deref(), Some("1.1 x.2")), wire);
        assert_eq!(shape_of_diff("Binary files a/x and b/x differ\n"), None);
        assert_eq!(shape_of_diff("diff --git a/x b/x\n"), None);
        // A long change: cut at SHAPE_LINES lines; a line wider than the caps is said as the caps.
        let long = format!("@@ -1 +1,99 @@\n{}", format!("+{}{}\n", " ".repeat(90), "a".repeat(500)).repeat(99));
        let s = shape_of_diff(&long).unwrap();
        assert_eq!(s.split(' ').count(), SHAPE_LINES + 1);
        assert!(s.starts_with(&format!("@1.1 +{SHAPE_INDENT}.{SHAPE_LEN} ")));
    }

    #[test]
    fn a_shape_from_another_machine_is_made_again_from_its_numbers_or_dropped() {
        assert_eq!(shape_clean("=0.17 -4.19 +4.14 ~ +0.2").as_deref(), Some("=0.17 -4.19 +4.14 ~ +0.2"));
        // Text, markup, a sign it does not know, a number too long: the whole shape goes.
        for bad in [
            "+4.10 hello",
            "+4.10 <b>",
            "*1.2",
            "+1.99999",
            "+1",
            "+a.b",
            "",
            "~",
            "@1 +1.1",
            "@1.x +1.1",
            "@12345678.1 +1.1",
        ] {
            assert_eq!(shape_clean(bad), None, "{bad}");
        }
        // Caps hold whatever is sent, and gaps at the ends or twice in a row go.
        assert_eq!(
            shape_clean("~ +900.900 ~ ~ -1.1 ~").as_deref(),
            Some(&*format!("+{SHAPE_INDENT}.{SHAPE_LEN} ~ -1.1"))
        );
        let many = vec!["+1.1"; 500].join(" ");
        assert_eq!(shape_clean(&many).unwrap().split(' ').count(), SHAPE_LINES);
        // An older machine reads a file with a shape, and a file without one reads as before.
        let f: EarlierFile = serde_json::from_str(r#"{"path":"a.rs","added":1,"removed":0}"#).unwrap();
        assert_eq!(f.shape, None);
        let v = serde_json::to_value(&f).unwrap();
        assert!(v.get("shape").is_none());
    }

    #[test]
    fn a_whole_shape_says_each_line_and_who_wrote_it_never_the_text() {
        let text = "fn main() {\n    let secret = 1;\n\n    run(secret);\n}\n";
        let added: std::collections::BTreeSet<usize> = [4].into();
        let back = |w: &str| (w == "let secret = 1;").then_some(2);
        let s = whole_shape(text, &added, &back).unwrap();
        assert_eq!(s, "@1 =0.11 ^2.4.15 =0.0 +4.12 =0.1");
        assert!(!s.contains("secret") && !s.contains("main") && !s.contains("run"));
        // The lines around what the turn wrote, the rest left out, a part's start where it begins.
        let long: String = (0..100).map(|i| format!("line {i}\n")).collect();
        let s = whole_shape(&long, &[50].into(), &|_| None).unwrap();
        assert!(
            s.starts_with("@44 ") && s.split(' ').filter(|t| *t != "~" && !t.starts_with('@')).count() == 13,
            "{s}"
        );
        // A file with no line has no shape; one the turn wrote nothing in shows its first lines.
        assert_eq!(whole_shape("", &[].into(), &|_| None), None);
        assert_eq!(whole_shape(&long, &[].into(), &|_| None).unwrap().split(' ').count(), 21);
        // The lines a diff adds, numbered in the file after it.
        let d = "@@ -3,2 +3,3 @@\n a\n-b\n+c\n+d\n@@ -40 +41,0 @@\n-x\n";
        assert_eq!(added_of(d), [4, 5].into());
    }

    #[test]
    fn a_whole_shape_from_another_machine_is_made_again_or_dropped() {
        assert_eq!(whole_clean("@1 =0.11 ^2.4.15 ~ @9 +4.12").as_deref(), Some("@1 =0.11 ^2.4.15 ~ @9 +4.12"));
        assert_eq!(whole_clean("^0.1.1 =900.900 ^5000.1.1").as_deref(), Some("^1.1.1 =48.160 ^99.1.1"));
        for bad in ["=1.x", "#1.1", "+1", "=1.1 <script>", "^a.1.1", "=-1.1", "+1.1\u{0}", "=1.1;rm"] {
            assert_eq!(whole_clean(bad), None, "{bad}");
        }
        assert_eq!(whole_clean("~ @3 ~"), None);
        let many = vec!["=1.1"; 500].join(" ");
        assert_eq!(whole_clean(&many).unwrap().split(' ').count(), WHOLE_LINES);
        // An older machine sends no whole shape and reads one it is sent as nothing.
        let f: EarlierFile = serde_json::from_str(r#"{"path":"a.rs","added":1,"removed":0,"whole":"=1.1"}"#).unwrap();
        assert_eq!(f.whole.as_deref(), Some("=1.1"));
        assert!(serde_json::to_value(EarlierFile::default()).unwrap().get("whole").is_none());
    }
}
