//! `huddle statusline`: one short line for Claude Code's status line (its `statusLine` setting runs it, with the
//! session's JSON on stdin). It says whether Huddle sees this session, who joined it, who drives, and, when a take-back
//! halted it, what to run. It never starts the daemon, prints no prompt, name or path, and never fails the session: on
//! any error it prints nothing and exits 0.

use crate::{
    client::Link,
    proto::{Request, StatusLineInfo, Waits},
};
use serde_json::Value;
use std::time::Duration;
use tokio::io::AsyncReadExt;

/// The longest the whole command takes; past it, it prints nothing.
const BUDGET: Duration = Duration::from_millis(1500);
/// The most of stdin read: Claude Code's JSON is a few KB.
const MAX_INPUT: u64 = 1 << 20;

pub async fn run() {
    if let Ok(Some(line)) = tokio::time::timeout(BUDGET, line()).await {
        println!("{line}");
    }
}

async fn line() -> Option<String> {
    let mut input = Vec::new();
    tokio::io::stdin().take(MAX_INPUT).read_to_end(&mut input).await.ok()?;
    let id = session_id(&input)?;
    let link = Link::existing();
    let req = Request::StatusLine { agent: crate::agent::CLAUDE_CODE.into(), session_id: id };
    match link.call::<StatusLineInfo>(req).await {
        Ok(info) => Some(render(&info)),
        Err(e) if e.to_string().contains(crate::client::NOT_RUNNING) => Some(DOWN.into()),
        Err(_) => None,
    }
}

/// What the line says while the daemon is not running.
pub const DOWN: &str = "huddle: not running (huddle doctor says why)";

/// The session id in Claude Code's JSON, if it looks like one: letters, digits, `-` and `_`, at most 128.
pub fn session_id(input: &[u8]) -> Option<String> {
    let v: Value = serde_json::from_slice(input).ok()?;
    let id = v.get("session_id")?.as_str()?;
    let fine =
        !id.is_empty() && id.len() <= 128 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    fine.then(|| id.to_string())
}

/// A teammate's name as the line shows it: printable characters only, at most 24.
fn name(s: &str) -> String {
    s.chars().filter(|c| !c.is_control()).take(24).collect()
}

pub fn render(i: &StatusLineInfo) -> String {
    if !i.team {
        return "huddle: not in a team".into();
    }
    let mut parts = vec![match i.seen.as_str() {
        "live" => "huddle: on".to_string(),
        "off" => "huddle: off (this folder is off the network)".to_string(),
        _ => "huddle: does not see this session yet".to_string(),
    }];
    // With the add-on every Claude Code session is shared in place from its start, so a session nobody joined says
    // nothing of hosting or driving: "hosting, nobody joined | you drive" read as if the person hosted the session
    // they were looking at.
    if i.hosted && (!i.guests.is_empty() || i.driver.is_some()) {
        if !i.guests.is_empty() {
            parts.push(format!("{} joined", i.guests.iter().map(|g| name(g)).collect::<Vec<_>>().join(", ")));
        }
        parts.push(match (&i.driver, &i.mode, &i.next) {
            (None, _, Some(n)) => format!("you drive, {} when this turn ends", name(n)),
            (Some(d), Some(m), _) => format!("{} drives ({m})", name(d)),
            (Some(d), None, _) => format!("{} drives", name(d)),
            (None, _, None) => "you drive".to_string(),
        });
    }
    if i.halt {
        parts.push("halted: run huddle resume".into());
    }
    // Who joined is said once: "bob in web | bob joined" named bob twice.
    let here: Vec<String> = i.here.iter().filter(|p| !(i.hosted && i.guests.contains(p))).map(|p| name(p)).collect();
    if !here.is_empty() {
        let who = list(&here);
        parts.insert(
            1,
            match &i.project {
                Some(p) => format!("{who} in {}", name(p)),
                None => format!("{who} online"),
            },
        );
    }
    let mut lines = vec![parts.join(" | ")];
    // What waits for the person, on a line of its own: who wrote and the newest one's first words. Read only: the
    // line never marks anything read; the page, or `huddle answer`, answers it.
    if let Some(w) = &i.waiting {
        lines.push(waiting_line(w));
    }
    if let Some(w) = &i.held {
        lines.push(held_line(w));
    }
    lines.join("\n")
}

/// `1 from bob: can you pair at 3?`, `3 from bob and carol, newest from carol: thanks`.
pub fn waiting_line(w: &Waits) -> String {
    let from: Vec<String> = w.from.iter().map(|f| name(f)).collect();
    let words = text(&w.first);
    match from.as_slice() {
        [one] => format!("{} from {one}: {words}", w.count),
        [newest, ..] => format!("{} from {}, newest from {newest}: {words}", w.count, list(&from)),
        [] => format!("{} for you: {words}", w.count),
    }
}

/// `bob wrote to this session: please add a comment`, held until the person gives it to the agent or not.
pub fn held_line(w: &Waits) -> String {
    let newest = w.from.first().map(|f| name(f)).unwrap_or_default();
    let words = text(&w.first);
    let to = match w.to.as_deref() {
        Some("this session") => "this session".to_string(),
        Some(s) => format!("your {}", name(s)),
        None => "your agents".to_string(),
    };
    if w.count == 1 {
        format!("{newest} wrote to {to}, it waits for you: {words}")
    } else {
        format!("{} wait for you before your agents get them, newest from {newest} to {to}: {words}", w.count)
    }
}

/// A teammate's words as the line shows them: printable characters only, at most 80.
fn text(s: &str) -> String {
    s.chars().filter(|c| !c.is_control()).take(80).collect()
}

/// `bob`, `bob and carol`, `bob, carol and dan`.
fn list(names: &[String]) -> String {
    match names {
        [] => String::new(),
        [one] => one.clone(),
        [rest @ .., last] => format!("{} and {last}", rest.join(", ")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn info(seen: &str) -> StatusLineInfo {
        StatusLineInfo { team: true, seen: seen.into(), ..Default::default() }
    }

    #[test]
    fn session_id_only_from_json_and_only_plain() {
        assert_eq!(session_id(br#"{"session_id":"0b6f-4c1e_9"}"#).as_deref(), Some("0b6f-4c1e_9"));
        assert_eq!(session_id(b"not json"), None);
        assert_eq!(session_id(b"{}"), None);
        assert_eq!(session_id(br#"{"session_id":42}"#), None);
        assert_eq!(session_id(br#"{"session_id":""}"#), None);
        assert_eq!(session_id(br#"{"session_id":"../x"}"#), None);
        assert_eq!(session_id(br#"{"session_id":"a\u001b[2J"}"#), None);
        assert_eq!(session_id(format!(r#"{{"session_id":"{}"}}"#, "a".repeat(129)).as_bytes()), None);
    }

    #[test]
    fn plain_states() {
        assert_eq!(render(&StatusLineInfo::default()), "huddle: not in a team");
        assert_eq!(render(&info("live")), "huddle: on");
        assert_eq!(render(&info("off")), "huddle: off (this folder is off the network)");
        assert_eq!(render(&info("unknown")), "huddle: does not see this session yet");
    }

    #[test]
    fn hosted_joined_driver_halt() {
        let mut i = info("live");
        i.hosted = true;
        assert_eq!(render(&i), "huddle: on");
        i.guests = vec!["bob".into(), "carol".into()];
        assert_eq!(render(&i), "huddle: on | bob, carol joined | you drive");
        i.driver = Some("bob".into());
        i.mode = Some("direct".into());
        assert_eq!(render(&i), "huddle: on | bob, carol joined | bob drives (direct)");
        i.driver = None;
        i.mode = None;
        i.halt = true;
        assert_eq!(render(&i), "huddle: on | bob, carol joined | you drive | halted: run huddle resume");
        i.halt = false;
        i.next = Some("bob".into());
        assert_eq!(render(&i), "huddle: on | bob, carol joined | you drive, bob when this turn ends");
        // Who joined is not named again among who is online.
        i.next = None;
        i.here = vec!["bob".into(), "dave".into()];
        i.project = Some("web".into());
        assert_eq!(render(&i), "huddle: on | dave in web | bob, carol joined | you drive");
        // A halt outlives hosting.
        let mut j = info("live");
        j.halt = true;
        assert_eq!(render(&j), "huddle: on | halted: run huddle resume");
    }

    #[test]
    fn who_is_here_and_what_waits() {
        let mut i = info("live");
        i.here = vec!["bob".into(), "carol".into()];
        i.project = Some("web".into());
        assert_eq!(render(&i), "huddle: on | bob and carol in web");
        i.waiting = Some(Waits { count: 1, from: vec!["bob".into()], first: "can you pair at 3?".into(), to: None });
        assert_eq!(render(&i), "huddle: on | bob and carol in web\n1 from bob: can you pair at 3?");
        i.waiting = Some(Waits {
            count: 3,
            from: vec!["carol".into(), "bob".into()],
            first: "th\u{1b}[2Janks".into(),
            to: None,
        });
        assert_eq!(waiting_line(i.waiting.as_ref().unwrap()), "3 from carol and bob, newest from carol: th[2Janks");
        let held = Waits {
            count: 1,
            from: vec!["bob".into()],
            first: "add a comment".into(),
            to: Some("this session".into()),
        };
        assert_eq!(held_line(&held), "bob wrote to this session, it waits for you: add a comment");
    }

    #[test]
    fn names_lose_control_characters() {
        let mut i = info("live");
        i.hosted = true;
        i.guests = vec!["bo\u{1b}[31mb".into()];
        assert_eq!(render(&i), "huddle: on | bo[31mb joined | you drive");
        assert!(!render(&i).chars().any(char::is_control));
    }
}
