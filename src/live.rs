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
/// The variables a started Claude Code does not get: they would tie it to the session that ran `huddle live`.
pub const DROPPED_VARS: [&str; 5] = [
    "CLAUDECODE",
    "CLAUDE_CODE_SESSION_ID",
    "CLAUDE_CODE_REMOTE_SESSION_ID",
    "CLAUDE_CODE_MESSAGING_SOCKET",
    "CLAUDE_CODE_MESSAGING_TOKEN",
];
/// The context blake3 derives the key of a permission request's hash from.
pub const ASK_CONTEXT: &str = "huddle live ask v1";
/// Bounds. These are policy choices, not measurements.
/// Events a live session keeps (host) or has received (guest), and their size in all.
pub const MAX_EVENTS: usize = 2000;
pub const MAX_EVENT_BYTES: usize = 8 << 20;
/// The host's own prompts waiting for the agent to be idle.
pub const MAX_HOST_QUEUE: usize = 8;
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
        at: i64,
        #[serde(default)]
        text: String,
    },
    /// A finished message of the agent's (never its thinking).
    Text {
        turn: u64,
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
    },
    GateSettled {
        request: String,
        outcome: String,
    },
    /// A turn ended: `done`, `interrupted` or `failed`.
    TurnEnded {
        turn: u64,
        how: String,
    },
    /// The host's waiting suggestions (host views only).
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
    /// `joined`, `left`, `stopped`, `still-running`, `gate`, `note`.
    Notice {
        kind: String,
        text: String,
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
    /// `live` or `ended`.
    #[serde(default)]
    pub state: String,
    /// Host views only: whether this view may send and allow (it is bound), and whether another view acts now.
    #[serde(default)]
    pub acting: bool,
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
    /// Drops the host's waiting suggestion with this code.
    Dismiss { code: String },
    /// Answers a permission request; `hash` is the one its `Ask` showed.
    Answer { request: String, hash: String, answer: Answer },
    /// Stops the running turn (the host's at any time; a guest's only during their own).
    Stop,
    /// Puts up the pass window for this guest.
    Pass { person: String },
    /// Takes the driver right back.
    Take,
    /// Ends the live session.
    End,
    /// A guest's suggestion or (when they drive) prompt.
    Input { text: String },
    /// The guest leaves.
    Leave,
}

impl Action {
    /// Whether it raises what happens (sends something in, or allows), so only a bound host view may do it directly.
    pub fn raises(&self) -> bool {
        match self {
            Action::Prompt { .. } | Action::Send { .. } => true,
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
/// many there were.
pub fn mark_hidden(text: &str) -> (String, u32) {
    let mut out = String::with_capacity(text.len());
    let mut n = 0u32;
    let mut prev: Option<char> = None;
    for c in text.chars() {
        let mut pair = String::new();
        if let Some(p) = prev {
            pair.push(p);
        }
        pair.push(c);
        // Judged with the character before it: a variation selector right after a visible one is fine.
        let hidden = crate::util::hidden_char(&pair).is_some_and(|h| h == c)
            || (prev.is_none() && crate::util::hidden_char(&pair).is_some());
        if hidden {
            out.push_str(&format!("[U+{:04X}]", c as u32));
            n += 1;
        } else {
            out.push(c);
        }
        prev = Some(c);
    }
    (out, n)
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
        "Edit" => format!("{}\n{}\n{}", s("file_path"), lines("- ", s("old_string")), lines("+ ", s("new_string"))),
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
    mark_hidden(&raw)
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
/// before. The host's waiting suggestions never go to a guest (None).
pub fn for_guest(ev: &Event, home: &str) -> Option<Event> {
    use crate::grant::{MAX_COMMAND, MAX_INPUT, MAX_OUTPUT, MAX_PROMPT};
    let f = |t: &str, max: usize| for_guest_field(t, max, home).0;
    Some(match ev {
        Event::Waiting { .. } => return None,
        Event::TurnStarted { turn, source, by, suggested_by, at, text } => Event::TurnStarted {
            turn: *turn,
            source: source.clone(),
            by: by.clone(),
            suggested_by: suggested_by.clone(),
            at: *at,
            text: f(text, MAX_PROMPT),
        },
        Event::Text { turn, text } => Event::Text { turn: *turn, text: f(text, crate::joined::MAX_REPLY) },
        Event::Tool { turn, call, name, input } => {
            let max = if name == "Bash" { MAX_COMMAND } else { MAX_INPUT };
            Event::Tool { turn: *turn, call: call.clone(), name: name.clone(), input: f(input, max) }
        }
        Event::ToolDone { call, output, error } => {
            Event::ToolDone { call: call.clone(), output: f(output, MAX_OUTPUT), error: *error }
        }
        Event::Ask { request, kind, tool, shown, hidden, hash, turn, by, too_large, terminal, .. } => {
            let max = if tool == "Bash" { MAX_COMMAND } else { MAX_INPUT };
            let (shown, cut) = for_guest_field(shown, max, home);
            Event::Ask {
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
        Event::Gate { request, tool, shown, approvers, rule, deadline } => Event::Gate {
            request: request.clone(),
            tool: tool.clone(),
            shown: f(shown, MAX_INPUT),
            approvers: approvers.clone(),
            rule: f(rule, 200),
            deadline: *deadline,
        },
        Event::Info { info } => {
            let mut i = (**info).clone();
            i.folder = f(&i.folder, 1000);
            i.acting = false;
            Event::Info { info: Box::new(i) }
        }
        Event::Notice { kind, text } => Event::Notice { kind: kind.clone(), text: f(text, 1000) },
        Event::Ended { why, reopen: _ } => Event::Ended { why: f(why, 1000), reopen: None },
        other => other.clone(),
    })
}

/// The size of an item on the wire.
pub fn item_bytes(item: &Item) -> usize {
    serde_json::to_vec(item).map_or(usize::MAX, |v| v.len())
}

/// One line for a terminal view.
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
        Event::TurnStarted { turn, source, by, suggested_by, text, .. } => {
            let who = match (source.as_str(), by, suggested_by) {
                ("self", Some(g), _) => format!("{agent}, by itself, counted to {g}"),
                ("self", None, _) => format!("{agent}, by itself"),
                ("terminal", ..) => "the host's terminal".into(),
                (_, Some(b), Some(s)) => format!("{s} (suggested, {b} sent it)"),
                (_, Some(b), None) => b.clone(),
                _ => "?".into(),
            };
            format!("{clock} [turn {turn}] {who}: {}", indent(text))
        }
        Event::Text { text, .. } => format!("{clock} {agent}: {}", indent(text)),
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
        let (s, _) = shown("Write", &json!({ "file_path": "/w/n.txt", "content": "hi" }));
        assert_eq!(s, "/w/n.txt\n+ hi");
        let q = json!({ "questions": [{ "question": "Red or blue?", "options": [{ "label": "Red" }, { "label": "Blue" }] }] });
        assert_eq!(shown("AskUserQuestion", &q).0, "Red or blue?\n  - Red\n  - Blue");
        assert_eq!(ask_kind("AskUserQuestion"), "question");
        assert_eq!(ask_kind("ExitPlanMode"), "plan");
        assert_eq!(ask_kind("Bash"), "tool");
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
        };
        let Some(Event::Ask { cut, hash, .. }) = for_guest(&ask, "/home/alice") else { panic!() };
        assert!(cut && hash == "h");
        assert!(for_guest(&Event::Waiting { items: vec![] }, "/h").is_none(), "suggestions are the host's");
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
        for a in [Action::Stop, Action::Take, Action::End, Action::Dismiss { code: "A".into() }] {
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
}
