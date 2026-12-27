//! Each agent on this computer told in one place: whether Huddle is set up in it (hooks, MCP entry, status line), its
//! program (found, version), whether it trusts what Huddle wrote where it has such a thing, the last event its hooks
//! sent and whether that came before Huddle last started, and whether a session of it has Huddle's MCP server
//! connected now. What Huddle cannot know is unknown, never a problem; each agent gets one next step, the most useful.
//! `huddle doctor` prints it as one section per agent; the page's This computer says it in a sentence per agent.
//!
//! Nothing here leaves this computer: event kinds and times, counts, no folder, no prompt, no session name.

use crate::{
    CLI,
    doctor::{Check, Section, State},
    proto::{AgentReach, HookSeen},
    render,
};

/// What to do next about one agent, the most useful thing first. The page says each in its own words.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Next {
    /// Huddle's entries are missing or not current: `huddle setup` (Connect on the page).
    Setup,
    /// The agent has not trusted Huddle's hooks (Codex).
    Trust,
    /// A session of it runs with hooks only, without Huddle's MCP server: start it again.
    Restart,
    /// Its program is not on PATH, and nothing came from it.
    Install,
    /// Nothing came from it yet: one prompt shows it reaches Huddle.
    Prompt,
    /// Something came, but before Huddle last started: one prompt shows it still does.
    PromptAgain,
    /// The daemon did not answer: start it.
    StartHuddle,
    /// Nothing to do.
    Nothing,
}

impl Next {
    pub fn word(self) -> &'static str {
        match self {
            Next::Setup => "setup",
            Next::Trust => "trust",
            Next::Restart => "restart",
            Next::Install => "install",
            Next::Prompt => "prompt",
            Next::PromptAgain => "prompt-again",
            Next::StartHuddle => "start-huddle",
            Next::Nothing => "nothing",
        }
    }
}

/// One agent, all of it.
pub struct Health {
    /// `setup`'s id (`claude`), when setup knows it here.
    pub id: Option<&'static str>,
    /// As its hooks name it (`claude-code`).
    pub agent: String,
    pub name: String,
    /// Its checks, each named without the agent's name.
    pub checks: Vec<Check>,
    pub next: Next,
    pub step: String,
    pub last: Option<HookSeen>,
    pub reach: AgentReach,
    pub started_at: Option<i64>,
    /// Its program was found on PATH.
    pub program: bool,
}

/// The activity log's and hooks' name for an agent `setup` calls `id`.
pub fn hook_name(id: &str) -> &str {
    match id {
        "claude" => crate::agent::CLAUDE_CODE,
        other => other,
    }
}

/// What the daemon said, as far as these checks need it. `None`: it did not answer.
pub struct Seen<'a> {
    pub hooks: &'a [HookSeen],
    pub reach: &'a [AgentReach],
    pub started_at: Option<i64>,
}

/// `HH:MM` today, `YYYY-MM-DD HH:MM` on another day.
pub fn clock(ms: i64, now: i64) -> String {
    let at = render::hms_date(ms);
    let today = render::hms_date(now);
    let (t, d) = at.split_once(' ').unwrap_or((&at, ""));
    let hm = t;
    if today.ends_with(d) { hm.to_string() } else { format!("{d} {hm}") }
}

/// Each agent found here (with its checks from `setup::agent_checks`), and each other one whose hooks reached Huddle.
pub fn all(found: Vec<crate::setup::AgentChecks>, seen: Option<&Seen>, now: i64) -> Vec<Health> {
    let mut out: Vec<Health> = found.into_iter().map(|a| one(Some(a.id), a.name, a.checks, seen, now)).collect();
    if let Some(s) = seen {
        for h in s.hooks {
            if !out.iter().any(|a| a.agent == h.agent) {
                let name = crate::doctor::agent_name(&h.agent).to_string();
                let program = Check::info("program", "not found here by its program or settings folder");
                out.push(one_named(None, h.agent.clone(), name, vec![program], seen, now));
            }
        }
    }
    out
}

fn one(id: Option<&'static str>, name: &str, checks: Vec<Check>, seen: Option<&Seen>, now: i64) -> Health {
    let agent = id.map_or(String::new(), |i| hook_name(i).to_string());
    one_named(id, agent, name.to_string(), checks, seen, now)
}

fn one_named(
    id: Option<&'static str>,
    agent: String,
    name: String,
    mut checks: Vec<Check>,
    seen: Option<&Seen>,
    now: i64,
) -> Health {
    let started_at = seen.and_then(|s| s.started_at);
    // Since Huddle last started is when it came, not whether the daemon kept its host: a shell session's `huddle
    // status` keeps none.
    let last = seen.and_then(|s| s.hooks.iter().find(|h| h.agent == agent)).cloned().map(|mut h| {
        h.live = h.live || started_at.is_some_and(|t| h.at >= t);
        h
    });
    let reach = seen.and_then(|s| s.reach.iter().find(|r| r.agent == agent)).cloned().unwrap_or_default();
    let program = checks.iter().any(|c| c.what == "program" && c.state != State::Info);
    let at = |ms: i64| format!("{} ({} ago)", clock(ms, now), crate::util::ago(ms, now));
    let start = started_at.map(|s| clock(s, now));
    // Trust, where the agent asks for it per folder: Huddle sees only that hooks ran, which they do only once trusted.
    if id == Some("claude") || id == Some("gemini") {
        let what = "folder trusted";
        checks.push(match (&last, seen) {
            (Some(h), _) => Check::ok(
                what,
                &format!(
                    "its hooks ran ({}), so it trusted that session's folder; it asks once for each new folder and \
                     runs no hook there before yes",
                    clock(h.at, now)
                ),
            ),
            (None, Some(_)) => Check::unknown(
                what,
                &format!(
                    "{name} asks once for each folder whether to trust it, and runs no hook there before yes; nothing \
                     has come yet, so Huddle cannot tell"
                ),
                "",
            ),
            (None, None) => Check::unknown(what, "not known: the daemon did not answer", ""),
        });
    }
    let what = "last event";
    checks.push(match (&last, seen) {
        (_, None) => Check::unknown(what, "not checked: the daemon did not answer", ""),
        (None, Some(_)) => Check::unknown(
            what,
            &match &start {
                Some(s) => format!("none seen yet (Huddle has run here since {s})"),
                None => "none seen yet".into(),
            },
            "",
        ),
        (Some(h), _) if h.live => Check::ok(what, &format!("{} at {}, since Huddle last started", h.event, at(h.at))),
        (Some(h), _) => Check::unknown(
            what,
            &format!(
                "{} at {}, before Huddle last started{}; nothing since",
                h.event,
                at(h.at),
                start.as_ref().map(|s| format!(" (at {s})")).unwrap_or_default()
            ),
            "",
        ),
    });
    if let Some(h) = last.as_ref().filter(|h| h.live) {
        let (state, said) = crate::doctor::host_shown(&h.agent, h.host.as_ref());
        // Which program a session ran in is a fact: not knowing it is nothing to fix.
        let state = if state == State::Ok { State::Ok } else { State::Info };
        checks.push(Check { state, what: "hosted by".into(), detail: said, todo: None });
    }
    let what = "connected";
    checks.push(match seen {
        None => Check::unknown(what, "not checked: the daemon did not answer", ""),
        Some(_) if reach.connected > 0 => Check::ok(
            what,
            &format!(
                "{} with Huddle's MCP server connected now{}",
                sessions(reach.connected),
                reach.since.map(|s| format!(", the first since {}", clock(s, now))).unwrap_or_default()
            ),
        ),
        Some(_) if reach.hooks_only > 0 => Check::problem(
            what,
            &format!(
                "{} {} through hooks but no MCP server of Huddle's is connected to {}: the agent there has no \
                 Huddle tools",
                sessions(reach.hooks_only),
                if reach.hooks_only == 1 { "reaches Huddle" } else { "reach Huddle" },
                if reach.hooks_only == 1 { "it" } else { "them" },
            ),
            "start that session again, so it loads Huddle's MCP server",
        ),
        Some(_) => Check::unknown(
            what,
            "no session has Huddle's MCP server connected now (each session connects it when it starts, and it goes \
             when the session ends)",
            "",
        ),
    });
    let (next, step) = next_step(&name, &checks, seen.is_some(), &last, program, &start);
    for c in &mut checks {
        if c.todo.as_deref() == Some("") {
            c.todo = None;
        }
    }
    Health { id, agent, name, checks, next, step, last, reach, started_at, program }
}

fn sessions(n: usize) -> String {
    if n == 1 { "1 session".into() } else { format!("{n} sessions") }
}

/// The one thing to do: what is broken first (in the order that makes the rest work), then what is not known yet.
fn next_step(
    name: &str,
    checks: &[Check],
    answered: bool,
    last: &Option<HookSeen>,
    program: bool,
    start: &Option<String>,
) -> (Next, String) {
    let bad = |c: &&Check| c.state == State::Problem;
    let setup =
        checks.iter().filter(bad).find(|c| !matches!(c.what.as_str(), "connected") && !c.what.contains("trust"));
    if let Some(c) = setup {
        return (Next::Setup, c.todo.clone().unwrap_or_else(|| format!("run `{CLI} setup`")));
    }
    if let Some(c) = checks.iter().filter(bad).find(|c| c.what.contains("trust")) {
        return (Next::Trust, c.todo.clone().unwrap_or_default());
    }
    if !answered {
        return (Next::StartHuddle, format!("start Huddle (`{CLI} who`), then run `{CLI} doctor` again"));
    }
    if let Some(c) = checks.iter().filter(bad).find(|c| c.what == "connected") {
        let how = if name == "Claude Code" { " (in Claude Code: `/exit`, then `claude --continue`)" } else { "" };
        return (Next::Restart, format!("{}{how}", c.todo.clone().unwrap_or_default()));
    }
    match last {
        None if !program => (
            Next::Install,
            format!("its program is not on PATH here: start {name} the way you usually do and send one prompt"),
        ),
        None => (
            Next::Prompt,
            format!(
                "start {name} in a project folder{} and send one prompt, then run `{CLI} doctor` again",
                if name == "Claude Code" || name == "Gemini CLI" {
                    ", say yes if it asks to trust the folder,"
                } else {
                    ""
                }
            ),
        ),
        Some(h) if !h.live => (
            Next::PromptAgain,
            format!(
                "send one prompt in {name}: Huddle started again{} and has heard nothing from it since",
                start.as_ref().map(|s| format!(" at {s}")).unwrap_or_default()
            ),
        ),
        Some(_) => (Next::Nothing, "nothing: it reaches Huddle".into()),
    }
}

/// `huddle doctor`'s section for one agent: its checks, each named with the agent's name as before (the page reads them
/// so), and its one next step.
pub fn section(h: &Health) -> Section {
    let checks = h.checks.iter().map(|c| Check { what: format!("{}: {}", h.name, c.what), ..c.clone() }).collect();
    Section { title: h.name.clone(), checks, next: Some(h.step.clone()) }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn checks() -> Vec<Check> {
        vec![Check::ok("program", "~/bin/claude (2.1)"), Check::ok("hooks", "installed and current")]
    }

    fn hook(live: bool, at: i64) -> HookSeen {
        HookSeen { agent: "claude-code".into(), event: "prompt".into(), at, host: None, live }
    }

    fn find<'a>(h: &'a Health, what: &str) -> &'a Check {
        h.checks.iter().find(|c| c.what == what).unwrap()
    }

    #[test]
    fn set_up_with_no_event_is_unknown_with_one_step_to_send_a_prompt() {
        let now = 1_700_000_000_000;
        let s = Seen { hooks: &[], reach: &[], started_at: Some(now - 60_000) };
        let h = one(Some("claude"), "Claude Code", checks(), Some(&s), now);
        assert_eq!(find(&h, "last event").state, State::Unknown);
        assert_eq!(find(&h, "connected").state, State::Unknown);
        assert_eq!(find(&h, "folder trusted").state, State::Unknown);
        assert_eq!(h.next, Next::Prompt);
        assert!(h.checks.iter().all(|c| c.state != State::Problem && c.todo.is_none()));
    }

    #[test]
    fn an_active_agent_is_ok_and_one_seen_before_the_restart_is_unknown() {
        let now = 1_700_000_000_000;
        let r = [AgentReach { agent: "claude-code".into(), connected: 1, since: Some(now - 5000), hooks_only: 0 }];
        let hooks = [hook(true, now - 1000)];
        let s = Seen { hooks: &hooks, reach: &r, started_at: Some(now - 60_000) };
        let h = one(Some("claude"), "Claude Code", checks(), Some(&s), now);
        assert_eq!(find(&h, "last event").state, State::Ok);
        assert_eq!(find(&h, "connected").state, State::Ok);
        assert_eq!(h.next, Next::Nothing);
        let hooks = [hook(false, now - 120_000)];
        let s = Seen { hooks: &hooks, reach: &[], started_at: Some(now - 60_000) };
        let h = one(Some("claude"), "Claude Code", checks(), Some(&s), now);
        let c = find(&h, "last event");
        assert_eq!(c.state, State::Unknown);
        assert!(c.detail.contains("before Huddle last started"), "{c:?}");
        assert_eq!(h.next, Next::PromptAgain);
    }

    #[test]
    fn a_session_with_hooks_but_no_mcp_server_is_the_problem_and_setup_comes_first() {
        let now = 1_700_000_000_000;
        let r = [AgentReach { agent: "claude-code".into(), connected: 0, since: None, hooks_only: 1 }];
        let hooks = [hook(true, now - 1000)];
        let s = Seen { hooks: &hooks, reach: &r, started_at: Some(now - 60_000) };
        let h = one(Some("claude"), "Claude Code", checks(), Some(&s), now);
        assert_eq!(find(&h, "connected").state, State::Problem);
        assert_eq!(h.next, Next::Restart);
        let mut bad = checks();
        bad.push(Check::problem("MCP entry", "no user-scope `huddle` server", "run `huddle setup`"));
        let h = one(Some("claude"), "Claude Code", bad, Some(&s), now);
        assert_eq!((h.next, h.step.as_str()), (Next::Setup, "run `huddle setup`"));
    }

    #[test]
    fn an_agent_seen_only_by_its_hooks_has_a_section_of_its_own() {
        let now = 1_700_000_000_000;
        let hooks = [HookSeen { agent: "codex".into(), event: "stop".into(), at: now, host: None, live: true }];
        let s = Seen { hooks: &hooks, reach: &[], started_at: None };
        let all = all(Vec::new(), Some(&s), now);
        assert_eq!(all.len(), 1);
        let sec = section(&all[0]);
        assert_eq!(sec.title, "Codex");
        assert!(sec.checks.iter().any(|c| c.what == "Codex: last event" && c.state == State::Ok));
    }
}
