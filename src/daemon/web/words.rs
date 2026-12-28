//! What the daemon says to the page, in the page's words. Most of the daemon's refusals and answers are shared with the
//! command line and name the command that does the next step there (`run huddle verify ana together first`). The page
//! never sends a person to a terminal (docs/page.md), so every such sentence that can reach it is said here the way the
//! page does it. [`page_words`] runs on each refusal (`error`), answer (`said`) and window outcome (`message`) the web
//! server sends, on the checks of the health screen, and on what a check of a copy of the approval record reports.
//!
//! `RULES` holds each sentence by the source line it comes from; `SHARED` lists the lines that name a command but never
//! reach the page, each with why. The test at the end reads the daemon's sources and fails when a line that names a
//! command is in neither, so a new one cannot reach the page unseen.

use serde_json::Value;

/// One sentence of the daemon's, as the page says it: `from` is the text as the daemon formats it, where `{}` stands
/// for any words without a backtick (a name, a session, an id); `to` takes them back in order as `{1}`, `{2}`. `line`
/// is a piece of the source line it comes from, for the test.
struct Rule {
    #[cfg_attr(not(test), allow(dead_code))]
    line: &'static str,
    from: &'static str,
    to: &'static str,
}

const RULES: &[Rule] = &[
    // starting and joining a team (teamops.rs)
    Rule {
        line: "run `{CLI} leave` first",
        from: "; run `huddle leave` first",
        to: ". Leave it first, on the Team page",
    },
    Rule {
        line: "To switch, run `{CLI} leave`, then join again",
        from: "To switch, run `huddle leave`, then join again",
        to: "To switch, leave it on the Team page, then join again",
    },
    Rule { line: "not in a team yet: run `{CLI}`", from: "not in a team yet: run `huddle`", to: "not in a team yet" },
    Rule {
        line: "not connected to a team yet (run `{CLI} init` or `{CLI} join`)",
        from: "not connected to a team yet (run `huddle init` or `huddle join`)",
        to: "not in a team yet: start one or join one first",
    },
    Rule {
        line: "not in a team yet: `{CLI} init <team>` or `{CLI} join <invite>`",
        from: "not in a team yet: `huddle init <team>` or `huddle join <invite>`",
        to: "not in a team yet: start one or join one first",
    },
    Rule {
        line: "`{CLI} join <invite>` joins with a new invite, `{CLI} init \\",
        from: ". `huddle join <invite>` joins with a new invite, `huddle init <team>` starts a team",
        to: ". A new invite joins it again, or start a team",
    },
    // projects (teamops.rs, directory.rs)
    Rule {
        line: "It lists no repository yet (`{CLI} project repo {} <owner/name>`).",
        from: "It lists no repository yet (`huddle project repo {} <owner/name>`).",
        to: "It lists no repository yet: add one on its page.",
    },
    Rule {
        line: "Add people with `{CLI} project add {} <person>`.",
        from: " Add people with `huddle project add {} <person>`.",
        to: " Add people on its page.",
    },
    Rule {
        line: "An admin adds it with `{CLI} project repo <project> {repo}`.",
        from: " An admin adds it with `huddle project repo <project> {}`.",
        to: " An admin of a project adds it on the project's page.",
    },
    Rule {
        line: "`{CLI} project create <name>` in a",
        from: " `huddle project create <name>` in a repository starts one.",
        to: " Start one on the page: New project.",
    },
    // the team (teamops.rs)
    Rule {
        line: "that includes this machine; use `{CLI} leave` instead",
        from: "that includes this machine; use `huddle leave` instead",
        to: "that includes this computer: leave the team instead, on the Team page",
    },
    Rule {
        line: "(`{CLI} link` shows the new one)",
        from: " (`huddle link` shows the new one)",
        to: " (Invite on the Team page shows the new one)",
    },
    Rule {
        line: "`huddle host`, guests also see Claude's replies in it.",
        from: "While you host a session with `huddle host`, guests",
        to: "While you host a live session, guests",
    },
    Rule {
        line: "who at the host's computer ran `huddle turn`.",
        from: "who at the host's computer ran `huddle turn`.",
        to: "who at the host's computer forwarded it.",
    },
    Rule {
        line: "or use --force (they'll",
        from: "Try again when one is, or use --force (they'll need to `huddle remove` it then)",
        to: "Try again when one is, or leave anyway: then a teammate takes this computer out of the team on their page",
    },
    Rule {
        line: "Team links from before stop working: `{CLI} link` shows the new one.",
        from: " Team links from before stop working: `huddle link` shows the new one.",
        to: " Team links from before stop working: Invite on the Team page shows the new one.",
    },
    // keys and rights (verify.rs, grants.rs)
    Rule {
        line: "nobody called {to} in this team (`{CLI} team` lists who is)",
        from: " (`huddle team` lists who is)",
        to: " (the Team page shows who is)",
    },
    Rule {
        line: "nobody called {person} in this team (`{CLI} team` lists who is)",
        from: " (`huddle team` lists who is)",
        to: " (the Team page shows who is)",
    },
    Rule {
        line: "run `{CLI} verify {to}` together first",
        from: ": run `huddle verify {}` together first",
        to: ": compare words with {1} first, on the Team page",
    },
    Rule {
        line: "`{CLI} verify {to}` together again",
        from: "`huddle verify {}` together again",
        to: "compare words with {1} again, on the Team page",
    },
    Rule {
        line: "since the code was shown: run `{CLI} verify {person}` again",
        from: ": run `huddle verify {}` again",
        to: ": compare words with {1} again",
    },
    Rule {
        line: "`{CLI} verify {}` to verify yours.",
        from: "{} runs `huddle verify {}` to verify yours.",
        to: "{1} compares words with you on their own page to verify yours.",
    },
    Rule {
        line: "`{CLI} revoke {}` takes it back.",
        from: " `huddle revoke {}` takes it back.",
        to: " Taking it back works at once.",
    },
    // approvals (approver.rs)
    Rule {
        line: "This request is too long for the window to show whole. Run `{CLI} approvals answer {}` in a",
        from: "This request is too long for the window to show whole. Run `huddle approvals answer {}` in a terminal, which shows all of it.",
        to: "This request is too long for Huddle's window to show whole, so it cannot be allowed from here. Refuse it with a note saying why, and the session can ask again in shorter steps.",
    },
    Rule {
        line: "more waiting: run `{CLI} approvals answer` again.",
        from: " more waiting: run `huddle approvals answer` again.",
        to: " more waiting.",
    },
    // sessions (drive.rs, live_codex.rs, directory.rs)
    Rule {
        line: "You do not host {s} here: run `{CLI} host {s}` first.",
        from: "You do not host {} here: run `huddle host {}` first.",
        to: "You do not host {1} here: host it first, from its place on the project's day.",
    },
    Rule {
        line: "You host no session here: run `{CLI} host SESSION` first.",
        from: "You host no session here: run `huddle host SESSION` first.",
        to: "You host no session here: host one first, from its place on the project's day.",
    },
    Rule {
        line: "runs `{CLI} join-session {}/{label}` first.",
        from: "{}: {} runs `huddle join-session {}` first.",
        to: "{1}: {2} joins it from their own page first.",
    },
    // joining a teammate's live session (joined.rs: join_session)
    Rule {
        line: "for {label}: ask {host} to run `{} grant {} watch-full",
        from: "You hold no live watch-full grant from {} for {}: ask {} to run `huddle grant {} watch-full --session \
               {}`.",
        to: "{1} has not let you watch {2} in full now, so you cannot join it. {1} can let you, on their Huddle page.",
    },
    Rule {
        line: "help, {label} is not live now (`{} host {label}` there), or you hold no live watch-full grant for",
        from: "{}'s computer ({}) did not answer yet: it may be busy, so try again. If that does not help, {} is not \
               live now (`huddle host {}` there), or you hold no live watch-full grant for it or are not in its \
               project.",
        to: "{1}'s computer ({2}) did not answer yet: it may be busy, so press Join again. If that does not help, {3} \
             is not live now, or {1} no longer lets you watch it in full, or you are not in its project.",
    },
    Rule {
        line: "That is your own session: run `{} host {session}` to host it.",
        from: "That is your own session: run `huddle host {}` to host it.",
        to: "That is your own session: it goes live from its place on the project's day.",
    },
    Rule {
        line: "run `huddle setup` and trust the hook in Codex, then pass again",
        from: "run `huddle setup` and trust the hook in Codex, then pass again",
        to: "connect Codex again on This computer and trust the hook in Codex, then pass again",
    },
    Rule {
        line: "run list_team (or `{CLI} who`) to see who is around",
        from: "; run list_team (or `huddle who`) to see who is around",
        to: ". The project's day shows who is around",
    },
    Rule {
        line: "Run list_team (or `{CLI} who`) to see who is around",
        from: " Run list_team (or `huddle who`) to see who is around",
        to: " The project's day shows who is around",
    },
    // the health checks (diagnostics.rs, doctor.rs): the page has each of these steps
    Rule {
        line: "see the Computer page of `huddle page`",
        from: "see the Computer page of `huddle page`",
        to: "see Your passkey on This computer",
    },
    Rule {
        line: "add one on the Computer page of `huddle page`, then have a teammate with a screen bind it",
        from: "add one on the Computer page of `huddle page`, then have a teammate with a screen bind it",
        to: "add one under Your passkey on This computer, then have a teammate with a screen bind it",
    },
    Rule {
        line: "on the Team page of `huddle page`, show it in Huddle's window; then a teammate confirms it on theirs",
        from: "on the Team page of `huddle page`, show it in Huddle's window; then a teammate confirms it on theirs",
        to: "on the Team page, show it in Huddle's window; then a teammate confirms it on theirs",
    },
    // words for another computer of one's own, asked in a workspace's terminal (teamops.rs)
    Rule {
        line: "computer of its own as you. Make them on your Huddle page here (`{CLI} page`), where you confirm them \\",
        from: "Make them on your Huddle page here (`huddle page`), where you confirm them",
        to: "Make them here, on Team, Invite someone, where you confirm them",
    },
    // a project change on a computer without a screen, sent without a passkey (teamops.rs)
    Rule {
        line: "Huddle page here (`{CLI} page`), where you confirm it with your passkey",
        from: "Huddle page here (`huddle page`), where you confirm it with your passkey",
        to: "Huddle page, where you confirm it with your passkey (add one under Your passkey on This computer)",
    },
    Rule {
        line: "run `{CLI} stop`; the next command starts the new one",
        from: "run `huddle stop`; the next command starts the new one",
        to: "restart Huddle once: it then runs the new copy",
    },
    Rule {
        line: "none here (no `systemctl --user`): Huddle starts when you run `{CLI}` or open its page",
        from: "none here (no `systemctl --user`): Huddle starts when you run `huddle` or open its page",
        to: "none here: Huddle starts when it is used or its page is opened",
    },
    Rule {
        line: "run `{CLI} gate on`",
        from: ": run `huddle gate on`",
        to: ": turn it on again under Rules on This computer",
    },
    Rule {
        line: "run `{CLI} setup` (`{CLI} setup --dry-run` shows what it would change)",
        from: "run `huddle setup` (`huddle setup --dry-run` shows what it would change)",
        to: "connect it again under Agents on this computer (Huddle's window lists what that changes)",
    },
    Rule {
        line: "run `{CLI} setup`",
        from: "run `huddle setup`",
        to: "connect it again under Agents on this computer",
    },
    Rule {
        line: "not set (`{CLI} setup` sets Huddle's where none is set)",
        from: "not set (`huddle setup` sets Huddle's where none is set)",
        to: "not set (connecting Claude Code sets Huddle's where none is set)",
    },
    Rule { line: "Huddle's (`huddle statusline`)", from: "Huddle's (`huddle statusline`)", to: "Huddle's" },
    Rule {
        line: "(`{CLI} setup` brings it up to date)",
        from: " (`huddle setup` brings it up to date)",
        to: " (connecting it again brings it up to date)",
    },
    Rule {
        line: "your own, and it runs `huddle statusline`",
        from: "your own, and it runs `huddle statusline`",
        to: "your own, and it runs Huddle's",
    },
    Rule {
        line: "user-scope `huddle` server",
        from: "no user-scope `huddle` server",
        to: "Huddle's server is not in its settings for every folder",
    },
    Rule {
        line: "user-scope `huddle` server",
        from: "user-scope `huddle` server runs",
        to: "Huddle's server in its settings for every folder runs",
    },
    Rule {
        line: "(`{CLI} up` did not run here)",
        from: " (`huddle up` did not run here)",
        to: " (not set up as a remote workspace)",
    },
    Rule {
        line: "no display is named: `huddle page` prints a link",
        from: "no display is named: `huddle page` prints a link",
        to: "no display is named: the page opens from a link",
    },
    Rule {
        line: "`{CLI} doctor --report` writes this to",
        from: "`huddle doctor --report` writes this to {} to send to a teammate.",
        to: "Save the report keeps a copy of this to send to a teammate.",
    },
    Rule { line: "\"huddle doctor, {}: {}\\n\"", from: "huddle doctor, ", to: "Huddle's health checks, " },
    Rule {
        line: "then run `huddle setup`",
        from: "install one (Claude Code, Codex, ...), then run `huddle setup`",
        to: "install one (Claude Code, Codex, ...), then connect it on This computer",
    },
    Rule {
        line: "run `{CLI} gate` for the details",
        from: "run `huddle gate` for the details",
        to: "the rules of each project show the details",
    },
    Rule {
        line: "`{CLI} team` lists the names",
        from: "`huddle team` lists the names",
        to: "the Team page shows the names",
    },
    Rule { line: "allows (`{CLI} relay <url>`)", from: " (`huddle relay <url>`)", to: " (Network, on This computer)" },
    Rule {
        line: "the team needs its own: `{CLI} relay <url>`",
        from: "the team needs its own: `huddle relay <url>`",
        to: "the team needs its own: choose it under Network, on This computer",
    },
    Rule {
        line: "runs `{CLI} doctor` without problems",
        from: "check that their computer is on and runs `huddle doctor` without problems",
        to: "check that their computer is on and that its own Health shows no problem",
    },
    Rule {
        line: "have them run `huddle doctor` and compare the relay lines",
        from: "have them run `huddle doctor` and compare the relay lines",
        to: "have them open Health on their page and compare the relay lines",
    },
    Rule {
        line: "then run `huddle doctor` again",
        from: "send one prompt in the agent (or app) you want to check, then run `huddle doctor` again",
        to: "send one prompt in the agent (or app) you want to check, then check again",
    },
    // a shell reports itself from the shell: nothing to press on the page
    Rule {
        line: "without hooks, use `huddle status --session cloud --state idle`",
        from: ". For a shell without hooks, use `huddle status --session cloud --state idle`",
        to: "",
    },
    Rule {
        line: "not in a team yet (`{CLI} init` or `{CLI} join`)",
        from: "not in a team yet (`huddle init` or `huddle join`)",
        to: "not in a team yet",
    },
    Rule {
        line: "without it `huddle verify`, grants and approvals",
        from: "without it `huddle verify`, grants and approvals",
        to: "without it comparing words, giving rights and approvals",
    },
    Rule {
        line: "(and unset HUDDLE_NO_MDNS), then `huddle stop`",
        from: "remove `lan = false` from ~/.huddle/config.toml (and unset HUDDLE_NO_MDNS), then `huddle stop`",
        to: "turn on Local network under Sharing, on This computer",
    },
    // Huddle's window, where it cannot open (confirm.rs): what is wrong, said without the commands that put it right
    // in a terminal (`huddle doctor` keeps them).
    Rule {
        line: "your desktop session and then `huddle stop`, so it starts again with them",
        from: "the daemon has neither WAYLAND_DISPLAY nor DISPLAY set. If it runs as a systemd user service, run \
               `systemctl --user import-environment WAYLAND_DISPLAY DISPLAY XAUTHORITY` from your desktop session and \
               then `huddle stop`, so it starts again with them",
        to: "Huddle was started without a link to your desktop, as a service that starts at login can be, so its \
             window cannot appear on your screen",
    },
    // a copy of the approval record checked on the page (approval.rs)
    Rule {
        line: "is not the one `huddle gate` writes",
        from: "the one `huddle gate` writes",
        to: "the one Huddle writes",
    },
    Rule {
        line: "policy changed outside `huddle gate`",
        from: "policy changed outside `huddle gate`",
        to: "policy changed outside Huddle",
    },
    Rule { line: "the gate was off (`huddle gate off`) when it ran", from: " (`huddle gate off`)", to: "" },
];

/// Lines that name a command but whose words never reach the page, each with why (a piece of the line, the reason).
#[cfg(test)]
const SHARED: &[(&str, &str)] = &[
    // An agent's one next step in `huddle doctor`: the page says it in its own words on the agent's row (computer.js),
    // and the health checks it gets carry no next step.
    ("format!(\"run `{CLI} setup`\")", "an agent's next step, said on its row on This computer"),
    ("start Huddle (`{CLI} who`), then run `{CLI} doctor` again", "an agent's next step, said on its row"),
    ("and send one prompt, then run `{CLI} doctor` again", "an agent's next step, said on its row"),
    // The second line of a sentence whose first line has its rule (the whole sentence is said by that rule).
    ("need to `{CLI} remove` it then)", "the rest of the leave-anyway sentence, said whole by its rule"),
    // Huddle's own window: it is shared by the command line and the page, and its last line names the command that
    // asked for it, as the window's design says (DESIGN.md, "Confirming in person"); the page shows its own words
    // beside the code.
    ("command: format!(\"{CLI} ", "the command a window names as what asked for it"),
    ("{CLI} relay {u}", "the command a window names as what asked for it"),
    ("format!(\"{CLI} relay none\")", "the command a window names as what asked for it"),
    ("format!(\"{CLI} remove {who}\")", "the command a window names as what asked for it"),
    ("format!(\"{CLI} pass {person}{}\"", "the command a window names as what asked for it"),
    ("let command = format!(\"{CLI} relay {}\"", "the command a window names as what asked for it"),
    ("format!(\"{CLI} relay host\")", "the command a window names as what asked for it"),
    ("with `{CLI} revoke`.\",", "the window's text when a right is given (its last line)"),
    (" or with `{CLI} revoke`\"), \"\");", "dropped from that window when the page asked for it"),
    ("Take it back at once with `{CLI} take` (no window).", "the window's text when a guest is let drive"),
    // (on the page the window names "on the page" instead: ON_THE_PAGE)
    ("format!(\"{CLI} pass {person}{}\"", "the command a window names as what asked for it"),
    // Claude Code's hook: what the model and the host read in the agent's own terminal, never the page.
    ("runs `huddle resume`) or passes the driver right again", "the halt's words to the agent, in Claude Code"),
    ("prompts will wait in `{CLI} host` until you", "the window's text for a hosted session (command line only)"),
    // Hosted sessions (`huddle host`) run in the command line; the page hosts live sessions (being built in lane
    // sessions, follow.js).
    ("type `! {CLI} turn CODE` in Claude Code", "how a host forwards a suggestion in a session hosted from a terminal"),
    (
        "run `{CLI} turn CODE` in a terminal and paste",
        "how a host forwards a suggestion in a session hosted from a terminal",
    ),
    // What a hook tells the agent after a take-back: words for the model, in the agent's own output, never the page
    //.
    ("runs `huddle resume`) or passes the driver right again", "what a hook tells the agent: for agents"),
    // Desktop notifications, not the page.
    ("asks you to approve a {} call. Run `{CLI} approvals answer` in a terminal", "a desktop notification"),
    // The team's own relay on this computer: commands of the command line and of a server with no page.
    ("`{CLI} relay host --address ADDRESS`", "relay host, a command for a server with no page"),
    ("(`{CLI} relay \\", "relay serve, a server with no page"),
    ("`{CLI} relay host` tests it and switches.", "relay host, a command for a server with no page"),
    ("(`{CLI} relay serve --team KEY`)", "relay serve, a server with no page"),
    ("Choose another first (`{CLI} relay URL`, or `{CLI} relay none`", "relay host --off, command line only"),
    ("for direct connections only), or stop it anyway with `{CLI} relay host --off --anyway`", "relay host --off"),
    ("(`{CLI} relay URL` or `{CLI} relay none`), its computers connect only directly.", "relay host --off"),
    ("Check the address, then run `{CLI} relay host` again.", "relay host, command line only"),
    ("When a teammate's computer can reach it, run `{CLI} relay host`", "relay host, command line only"),
    ("again; or `{CLI} relay host --anyway` to use it now.", "relay host, command line only"),
    ("or `{CLI} relay host --anyway` to use it all the same.", "relay host, command line only: the page refuses"),
    // The app entry's own file, on disk.
    ("# Written by `huddle setup`: opens the Huddle page.", "the app entry's own file"),
    // Agents read these (MCP tools, hooks, a broken settings file named to the agent).
    ("ask your user to fix {}, then run `{CLI} stop` and `{CLI} who`", "said to an agent whose daemon cannot start"),
    ("run `huddle page`): {}. Sending, allowing and going live there", "said to an agent by the MCP tool"),
    ("Your user then runs `huddle live SESSION` in a terminal", "said to an agent by the MCP tool"),
    ("Until the host runs `huddle resume` or passes the driver", "said to an agent by its hook"),
    ("runs `huddle resume`) or passes the driver right again, each tool call ends", "said to an agent by its hook"),
    // The command a window names when it was asked for in a terminal (drive.rs); asked on the page, it names the page.
    ("format!(\"{CLI} pass {person}{}\", if direct", "the terminal's own window line"),
    // The health checks of a daemon that does not answer: the page is served by that daemon, so it is not open then.
    ("run `{CLI} stop`; the next command starts this version", "the command line's health check of an older daemon"),
    ("run `{CLI} who` to start it; if it does not start", "the command line's check when no daemon answers"),
    ("run `{CLI} stop` and try again; see ~/.huddle/daemon.log", "the command line's check when no daemon answers"),
    ("start the daemon (`{CLI} who`) and run `{CLI} doctor` again", "the command line's check when no daemon answers"),
    ("Check::unknown(\"team\", \"the daemon did not answer\"", "the command line's check when no daemon answers"),
    ("&format!(\"start it with `{CLI} who`\")", "the command line's check when no daemon answers"),
    // Remote workspaces (`huddle up`): set up from the workspace's start hook, before any page (installing: the page
    // may name these, as it names how to install Huddle).
    ("and run `{CLI} up` again", "huddle up, run by a workspace's start hook"),
    ("Huddle never merges two state folders: to keep using it, run `{CLI} \\", "huddle up"),
    ("see `{CLI} up --state`", "huddle up"),
    ("(`{CLI} page`) or with `{CLI} join <link> --as <your name>`. If this workspace", "huddle up"),
    ("this workspace's start runs `{CLI} up`, which starts Huddle", "the login check in a workspace: not on the page"),
    ("start the relay there again (`{CLI} relay serve`", "a relay check's todo: the page says its own"),
    ("Huddle is up, in no team yet: `{CLI} join <link> --as <your name>`", "huddle up"),
    ("kept: set with `{CLI} up --state`", "huddle up"),
    ("run `{CLI} up --state <a folder it keeps>` in its start hook", "huddle up"),
    ("or run `huddle up --origin <address>`", "huddle up"),
    ("team again with your team link (`{CLI} join <link> --as <your name>`)", "huddle up"),
    ("To start a team: `{CLI} init <team>`", "huddle up"),
];

/// `text` in the page's words: each rule's sentence, wherever it is in `text`, said as the page says it.
pub(super) fn page_words(text: &str) -> String {
    if !text.contains("`huddle") && !text.contains("--force") && !text.contains("`systemctl") {
        return text.to_string();
    }
    let mut out = text.to_string();
    for r in RULES {
        while let Some(next) = apply(&out, r) {
            out = next;
        }
    }
    out
}

/// The same, for the strings of the keys `keys` at the top of `v` (an answer to the page).
pub(super) fn page_words_in(v: &mut Value, keys: &[&str]) {
    for k in keys {
        if let Some(s) = v.get_mut(*k).filter(|s| s.is_string()) {
            *s = Value::String(page_words(s.as_str().unwrap_or_default()));
        }
    }
}

/// The same, for every string in `v`: the daemon's reports (the health checks, a check of a record), where no one's own
/// text is.
pub(super) fn page_words_deep(mut v: Value) -> Value {
    fn walk(v: &mut Value) {
        match v {
            Value::String(s) => *s = page_words(s),
            Value::Array(a) => a.iter_mut().for_each(walk),
            Value::Object(o) => o.values_mut().for_each(walk),
            _ => {}
        }
    }
    walk(&mut v);
    v
}

/// The health checks (`GET /api/health`) in the page's words. The command line says `run huddle setup` both for an
/// agent's entries and for the login service; on the page they are two things (Agents on this computer, Connect; and
/// whether Huddle starts when you log in), so the login service's is said here by its check.
pub(super) fn health_words(v: Value) -> Value {
    let mut v = page_words_deep(v);
    if let Some(sections) = v.get_mut("sections").and_then(Value::as_array_mut) {
        for c in sections.iter_mut().filter_map(|s| s.get_mut("checks")).filter_map(Value::as_array_mut).flatten() {
            if c["what"] == "login service" && c["todo"].is_string() {
                c["todo"] = Value::String("choose on This computer that Huddle starts when you log in".into());
            }
            // Fixes made by editing Huddle's settings file by hand: the page says what is wrong and what it can do.
            let todo = c["todo"].as_str().unwrap_or_default().to_string();
            let said = match c["what"].as_str().unwrap_or_default() {
                "config.toml" => Some("whoever changed Huddle's settings file by hand can put it right"),
                "folders" => Some("choose the folders to keep off the network on This computer instead"),
                "UDP port" => Some("close the program that holds that port, and Huddle takes it again"),
                _ if todo.contains("set HTTPS_PROXY") => Some(
                    "check the internet connection and any firewall; where the internet is reached only through a \
                     proxy, Huddle has to be started knowing it",
                ),
                _ => None,
            };
            if let Some(s) = said.filter(|_| !todo.is_empty()) {
                c["todo"] = Value::String(s.into());
            }
            if c["what"] == "config.toml" {
                c["what"] = Value::String("settings file".into());
            }
            for k in ["detail", "todo"] {
                if let Some(t) = c[k].as_str() {
                    let t = t.replace("the daemon", "Huddle").replace("The daemon", "Huddle");
                    c[k] = Value::String(t);
                }
            }
        }
    }
    v
}

/// `text` with the first place `r.from` matches said as `r.to`, or None when it does not match.
fn apply(text: &str, r: &Rule) -> Option<String> {
    let parts: Vec<&str> = r.from.split("{}").collect();
    // Where the sentence may start: wherever its first piece is, or (a rule that starts with a capture) at the start.
    let starts: Vec<usize> =
        if parts[0].is_empty() { vec![0] } else { text.match_indices(parts[0]).map(|(i, _)| i).collect() };
    for i in starts {
        let mut at = i + parts[0].len();
        let mut caps: Vec<&str> = Vec::new();
        let mut ok = true;
        for p in &parts[1..] {
            // a capture: the shortest run of words without a backtick before the next piece
            let rest = &text[at..];
            let j = if p.is_empty() {
                rest.find(['`', ' ', '.', ',']).unwrap_or(rest.len())
            } else {
                match rest.find(p) {
                    Some(j) => j,
                    None => {
                        ok = false;
                        break;
                    }
                }
            };
            let cap = &rest[..j];
            if cap.is_empty() || cap.contains('`') || cap.len() > 400 {
                ok = false;
                break;
            }
            caps.push(cap);
            at += j + p.len();
        }
        if ok {
            let mut to = r.to.to_string();
            for (n, c) in caps.iter().enumerate() {
                to = to.replace(&format!("{{{}}}", n + 1), c);
            }
            return Some(format!("{}{}{}", &text[..i], to, &text[at..]));
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sentences_the_page_gets_name_no_command() {
        let cases = [
            (
                "You hold no live watch-full grant from felix for ledger-claude: ask felix to run `huddle grant noor \
                 watch-full --session ledger-claude`.",
                "felix has not let you watch ledger-claude in full now, so you cannot join it. felix can let you, on \
                 their Huddle page.",
            ),
            (
                "felix's computer (felix-tp) did not answer yet: it may be busy, so try again. If that does not help, \
                 ledger-claude is not live now (`huddle host ledger-claude` there), or you hold no live watch-full \
                 grant for it or are not in its project.",
                "felix's computer (felix-tp) did not answer yet: it may be busy, so press Join again. If that does \
                 not help, ledger-claude is not live now, or felix no longer lets you watch it in full, or you are \
                 not in its project.",
            ),
            (
                "Huddle keeps none of it on disk. While you host a session with `huddle host`, guests also see it.",
                "Huddle keeps none of it on disk. While you host a live session, guests also see it.",
            ),
            (
                "already in team 'acme'; run `huddle leave` first",
                "already in team 'acme'. Leave it first, on the Team page",
            ),
            (
                "ana's machine keys are not verified on this machine: run `huddle verify ana` together first",
                "ana's machine keys are not verified on this machine: compare words with ana first, on the Team page",
            ),
            (
                "Verified ana's 2 machines on this machine. Your other machines verify on their own; ana runs `huddle \
                 verify bo` to verify yours.",
                "Verified ana's 2 machines on this machine. Your other machines verify on their own; ana compares \
                 words with you on their own page to verify yours.",
            ),
            (
                "Gave ana approve over api until 17:00 (grant 01J). `huddle revoke 01J` takes it back.",
                "Gave ana approve over api until 17:00 (grant 01J). Taking it back works at once.",
            ),
            (
                "bo has not joined web: bo runs `huddle join-session ana/web` first.",
                "bo has not joined web: bo joins it from their own page first.",
            ),
            (
                "nobody called zed in this team (`huddle team` lists who is)",
                "nobody called zed in this team (the Team page shows who is)",
            ),
            ("Approved. 2 more waiting: run `huddle approvals answer` again.", "Approved. 2 more waiting."),
            (
                "this computer is no longer in acme: ana took it out at 09:12. `huddle join <invite>` joins with a new \
                 invite, `huddle init <team>` starts a team",
                "this computer is no longer in acme: ana took it out at 09:12. A new invite joins it again, or start a \
                 team",
            ),
            (
                "a text of a person's own, with `backticks` and --force",
                "a text of a person's own, with `backticks` and --force",
            ),
        ];
        for (from, to) in cases {
            assert_eq!(page_words(from), to);
        }
    }

    /// Every line of the daemon's code (and of the code it shares with the command line) whose words name a command
    /// is either said in the page's words here or listed as never reaching the page. Read from the sources, so a new
    /// line fails this until someone decides which it is.
    #[test]
    fn every_line_that_names_a_command_is_decided() {
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
        let mut files = Vec::new();
        let mut dirs = vec![root.join("daemon"), root.join("setup")];
        while let Some(d) = dirs.pop() {
            for e in std::fs::read_dir(&d).unwrap().flatten() {
                let p = e.path();
                if p.is_dir() {
                    dirs.push(p);
                } else if p.extension().is_some_and(|x| x == "rs") {
                    files.push(p);
                }
            }
        }
        for f in [
            "approval.rs",
            "doctor.rs",
            "agent_health.rs",
            "config.rs",
            "hook.rs",
            "mcp.rs",
            "workspace.rs",
            "invite.rs",
            "grant.rs",
        ] {
            files.push(root.join(f));
        }
        let mut undecided = Vec::new();
        for f in files {
            let Ok(src) = std::fs::read_to_string(&f) else { continue };
            for (n, line) in src.lines().enumerate() {
                if line.contains("#[cfg(test)]") {
                    break;
                }
                let t = line.trim_start();
                if t.starts_with("//") {
                    continue;
                }
                if !(line.contains("{CLI}")
                    || line.contains("`huddle ")
                    || line.contains("`huddle`")
                    || line.contains("`systemctl"))
                {
                    continue;
                }
                if f.ends_with("words.rs") {
                    continue;
                }
                let decided =
                    RULES.iter().any(|r| line.contains(r.line)) || SHARED.iter().any(|(l, _)| line.contains(l));
                if !decided {
                    undecided.push(format!("{}:{}: {}", f.display(), n + 1, t));
                }
            }
        }
        assert!(
            undecided.is_empty(),
            "These lines name a command: add each to RULES in src/daemon/web/words.rs (as the page says it) or to \
             SHARED (with why it never reaches the page):\n{}",
            undecided.join("\n")
        );
    }
}
