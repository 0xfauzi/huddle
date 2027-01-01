//! The guided setup: what `huddle`, `huddle init`, `huddle join`, `huddle invite` and `huddle setup` do when a person
//! runs them in a terminal. Without a terminal (an agent running them), the commands use defaults and flags.

use crate::{
    AGENT_NAME, CLI,
    client::Link,
    config::{Config, Policy},
    invite,
    proto::*,
    render, setup,
    team::shown_name,
    util,
};
use anyhow::{Result, anyhow};
use cliclack::{confirm, input, intro, log, multiselect, note, outro, outro_cancel, select, spinner};
use std::io::IsTerminal;

pub fn interactive() -> bool {
    std::io::stdin().is_terminal() && std::io::stderr().is_terminal() && crate::paths::env_var_os("NO_PROMPT").is_none()
}

/// Runs a guided flow, turning Ctrl-C at a prompt into a quiet exit.
pub async fn guided(f: impl std::future::Future<Output = Result<()>>) -> Result<()> {
    match f.await {
        Err(e) if e.downcast_ref::<std::io::Error>().is_some_and(|e| e.kind() == std::io::ErrorKind::Interrupted) => {
            let _ = outro_cancel(format!("Stopped. Run `{CLI}` to pick up where you left off."));
            Ok(())
        }
        r => r,
    }
}

fn name_ok(s: &str) -> Result<(), &'static str> {
    if util::slug(s).is_empty() { Err("Use letters or digits.") } else { Ok(()) }
}

fn invite_ok(s: &str) -> Result<(), &'static str> {
    invite::read(s).map(|_| ()).map_err(|_| "Paste a valid team link or invite code.")
}

/// The relay question of starting a team (DESIGN.md, "Relays"). Nothing is chosen for the person, and there is no
/// public relay to offer: the team's own, or none yet.
fn ask_relay() -> Result<RelaySet> {
    note(
        "Connecting across different networks",
        "Machines on different networks connect through a relay. Huddle doesn't use a public relay: either run your \
         own (on one of your machines or a small server), or skip it for now to connect only on the same local \
         network or VPN. A relay sees which machines connect and when, never the contents of your traffic.",
    )?;
    let own = select("Which relay should this team use?")
        .item(true, "Use our own relay", "enter its URL")
        .item(false, "None for now", "same network or VPN only; add one anytime with `huddle relay`")
        .interact()?;
    if !own {
        return Ok(RelayChoice::Direct.into());
    }
    let url: String = input("Relay URL")
        .placeholder("https://relay.example.com")
        .validate(|s: &String| {
            if s.trim().starts_with("https://") || s.trim().starts_with("http://") {
                Ok(())
            } else {
                Err("Enter a URL starting with https://")
            }
        })
        .interact()?;
    Ok(RelayChoice::Own { url: url.trim().to_string() }.into())
}

fn ask_name() -> Result<String> {
    let name: String = input("What should teammates call you?")
        .default_input(&Config::load().person())
        .validate(|s: &String| name_ok(s))
        .interact()?;
    Ok(util::slug(&name))
}

/// Start or join a team. With an invite (a team link, from the installer), it only asks for your name.
/// `start`: `Some(true)` from `huddle init`, `Some(false)` from `huddle join`, `None` to ask.
pub async fn onboard(
    start: Option<bool>,
    team: Option<String>,
    invite: Option<String>,
    person: Option<String>,
) -> Result<()> {
    intro(format!(" {CLI} "))?;
    let link = Link::new(None);
    if let Ok(t) = link.call::<TeamInfo>(Request::Team).await {
        log::info(crate::shown(&format!("You're in team {} as {} on {}.", shown_name(&t.name), t.person, t.machine)))?;
        outro(format!("Run `{CLI}` to see who's online, or `{CLI} invite` to get your team link."))?;
        return Ok(());
    }
    let mut person = match person {
        Some(p) => util::slug(&p),
        None => ask_name()?,
    };
    let start = match (start, &invite) {
        (Some(s), _) => s,
        (None, Some(_)) => false,
        (None, None) => select("Start a new team or join an existing one?")
            .item(false, "Join a team", "I have a team link or invite code")
            .item(true, "Start a new team", "")
            .interact()?,
    };

    if start {
        let name: String = match team {
            Some(t) => t,
            None => input("Name your team").placeholder("payments").validate(|s: &String| name_ok(s)).interact()?,
        };
        let mut relays = ask_relay()?;
        let t: TeamInfo = loop {
            let sp = spinner();
            sp.start(if relays.choice == RelayChoice::Direct { "Creating team..." } else { "Checking relay..." });
            let req = Request::CreateTeam {
                name: name.clone(),
                person: person.clone(),
                relay: None,
                relays: Some(relays.clone()),
                proof: None,
            };
            match link.call::<TeamInfo>(req).await {
                Ok(t) => {
                    sp.stop(render::relay_chosen(&relays, true));
                    break t;
                }
                Err(e) if e.to_string().starts_with(RELAY_UNANSWERED) => {
                    sp.error(crate::shown(&format!("{e:#}")));
                    let keep = select("How would you like to proceed?")
                        .item(0, "Enter a different URL", "")
                        .item(1, "Keep it anyway", "machines will connect directly until the relay responds")
                        .item(2, "Skip relay for now", "")
                        .interact()?;
                    relays = match keep {
                        0 => ask_relay()?,
                        1 => RelaySet { unchecked: true, ..relays },
                        _ => RelayChoice::Direct.into(),
                    };
                }
                Err(e) => {
                    sp.error(crate::shown(&format!("{e:#}")));
                    return Err(e);
                }
            }
        };
        let sp = spinner();
        sp.start("Creating team...");
        crate::wait_next(&t).await;
        sp.stop(crate::shown(&format!("Created team {}. You are {} on {}.", shown_name(&t.name), t.person, t.machine)));
    } else {
        let mut invite = invite;
        loop {
            let text: String = match invite.take() {
                Some(t) => t,
                None => input("Paste the team link or invite code")
                    .placeholder("hd1-…")
                    .validate(|s: &String| invite_ok(s))
                    .interact()?,
            };
            let sp = spinner();
            sp.start("Joining team...");
            match link
                .call::<TeamInfo>(Request::Join { ticket: text.clone(), person: person.clone(), proof: None })
                .await
            {
                Ok(t) => {
                    crate::wait_next(&t).await;
                    sp.stop(crate::shown(&format!(
                        "Joined team {} as {} on {}.",
                        shown_name(&t.name),
                        t.person,
                        t.machine
                    )));
                    break;
                }
                Err(e) if refused(&e, &text) == invite::Refusal::Other => {
                    let why = e.to_string();
                    sp.error(crate::shown(&format!("You're {}.", why.split(". To switch").next().unwrap_or(&why))));
                    if !confirm("Leave your current team and join this one instead?").initial_value(false).interact()? {
                        return Err(anyhow!("cancelled — still in your current team"));
                    }
                    let pid = crate::daemon_pid();
                    link.call::<String>(Request::Leave { force: false }).await?;
                    crate::wait_exit(pid).await;
                    invite = Some(text);
                }
                Err(e) if refused(&e, &text) == invite::Refusal::Taken => {
                    sp.error(format!("Someone on the team is already named {person}."));
                    person = util::slug(
                        &input("Choose another name").validate(|s: &String| name_ok(s)).interact::<String>()?,
                    );
                    invite = Some(text);
                }
                Err(e) => {
                    sp.error(crate::shown(&format!("{e:#}")));
                    if !confirm("Try again?").initial_value(true).interact()? {
                        return Err(anyhow!("cancelled"));
                    }
                    // Nobody reachable: the same link may work in a moment. Anything else: ask for it again.
                    let r = refused(&e, &text);
                    invite = matches!(r, invite::Refusal::Offline | invite::Refusal::Unanswered).then_some(text);
                }
            }
        }
    }

    set_up_agents_with_defaults().await?;

    if start {
        let url = show_link(false).await?;
        outro("All set. Try asking any of your agents: \"who's on the team?\"")?;
        // Outside the frame, so the terminal copies it whole.
        println!("\n{url}\n");
    } else {
        if let Ok(t) = Link::new(None).call::<TeamInfo>(Request::Team).await {
            note("Your team", crate::shown(render::team(&t).trim_end()))?;
        }
        outro("You're in. Try asking any of your agents: \"who's on the team?\"")?;
    }
    Ok(())
}

/// Why joining with `text` was refused (see `invite::refusal`).
fn refused(e: &anyhow::Error, text: &str) -> invite::Refusal {
    invite::refusal(e, matches!(invite::read(text), Ok(invite::Invitation::Words(_))))
}

/// Every agent found, the background service, the default preferences; then says what it did.
async fn set_up_agents_with_defaults() -> Result<()> {
    let exe = setup::exe()?;
    let found = setup::detect(&exe);
    let ids: Vec<&str> = found.iter().map(|f| f.id).collect();
    let sp = spinner();
    sp.start("Connecting your agents...");
    crate::stop_daemon().await;
    let out = setup::apply(&exe, &ids, &[], Some(true), false).await;
    sp.stop(match out.agents.as_slice() {
        [] => "No supported coding agents found on this machine".to_string(),
        names => format!("Connected {}", and_list(names)),
    });
    if out.service == Some(true) {
        log::success("Launches automatically at login")?;
    }
    for n in &out.notes {
        log::warning(n)?;
    }
    Ok(())
}

/// `a, b and c`.
fn and_list(items: &[&str]) -> String {
    match items {
        [] => String::new(),
        [one] => one.to_string(),
        [rest @ .., last] => format!("{} and {last}", rest.join(", ")),
    }
}

/// Which agents are on Huddle, the background service, and how teammates' messages are handled.
/// With `ask_addon`, the one question about Claude Code's add-on when Claude Code is chosen.
pub async fn agents_and_preferences(ask_addon: bool) -> Result<()> {
    let exe = setup::exe()?;
    let found = setup::detect(&exe);
    let chosen: Vec<&str> = if found.is_empty() {
        log::warning(format!(
            "No supported coding agents found on this machine (Claude Code, Codex, Grok CLI, Cursor, ZCode Desktop, Gemini CLI, Copilot CLI, opencode, pi, DeepSeek Harness, Reason). Install one, then run `{CLI} setup`."
        ))?;
        Vec::new()
    } else {
        let initial: Vec<&str> = found.iter().filter(|f| f.wired).map(|f| f.id).collect();
        let mut pick = multiselect("Which agents should connect to Huddle? (Space to toggle, Enter to confirm)")
            .required(false)
            .initial_values(initial);
        for f in &found {
            pick = pick.item(f.id, f.name, f.hint);
        }
        pick.interact()?
    };
    if ask_addon && chosen.contains(&"claude") {
        let add = confirm(format!("Enable Huddle's Claude Code add-on? It adds {}", setup::claude_addon::WHAT))
            .initial_value(!setup::claude_addon::left_out())
            .interact()?;
        setup::claude_addon::leave_out(!add)?;
    }
    let service = confirm("Launch Huddle at login so teammates can reach you?").initial_value(true).interact()?;
    let mut cfg = Config::load_strict().map_err(|e| anyhow!("fix {} first: {e}", crate::paths::config().display()))?;
    cfg.inbound.default = select("When a teammate's agent messages one of yours")
        .item(Policy::Hold, "Hold for review (recommended)", "approve on your Huddle page or via `huddle held`")
        .item(Policy::Accept, "Deliver automatically", "starts a turn in your agent immediately")
        .initial_value(cfg.inbound.default)
        .interact()?;
    cfg.share_paths = confirm("Share full working directory paths with teammates? (Otherwise only the folder name)")
        .initial_value(cfg.share_paths)
        .interact()?;
    if cfg!(target_os = "macos") && service {
        cfg.tray = confirm("Show Huddle in the menu bar?").initial_value(cfg.tray).interact()?;
    }
    cfg.save()?;

    let remove: Vec<&str> = found.iter().filter(|f| f.wired && !chosen.contains(&f.id)).map(|f| f.id).collect();
    let sp = spinner();
    sp.start("Applying setup...");
    // The daemon reads its config at start: restart it (the service manager or the next command brings it back).
    crate::stop_daemon().await;
    let service = if service { Some(true) } else { setup::service_installed().then_some(false) };
    let out = setup::apply(&exe, &chosen, &remove, service, false).await;
    sp.stop("Done");
    for l in &out.lines {
        log::success(l)?;
    }
    for n in &out.notes {
        log::warning(n)?;
    }
    Ok(())
}

/// Explains the team link and puts it on the clipboard; returns it for the caller to print after the frame
/// (inside it, the terminal would wrap it with borders). `new` replaces it first.
pub async fn show_link(new: bool) -> Result<String> {
    let l: LinkInfo = Link::new(None).call(Request::Link { new }).await?;
    let copied = copy(&l.url);
    let team = crate::shown(&shown_name(&l.team));
    let title =
        if copied { format!("Team link for {team} (copied to clipboard)") } else { format!("Team link for {team}") };
    note(
        title,
        format!(
            "Share this command — anyone who runs `{CLI} join <link>` joins the team.\nReusable until you rotate it with `{CLI} link --new`."
        ),
    )?;
    Ok(l.url)
}

/// A one-time code (for reading out loud, or for another machine of yours).
pub async fn show_code(me: bool) -> Result<()> {
    let i: InviteInfo = Link::new(None).call(Request::Invite { me, hours: 24 }).await?;
    let who = if me { "your other machine" } else { "your teammate's machine" };
    note(
        format!("Invite code: {}", i.code),
        format!(
            "Run on {who}: `{AGENT_NAME} join {}`\nSingle-use; expires in {}h while this machine stays online.",
            i.code, i.hours
        ),
    )?;
    Ok(())
}

/// Puts text on the clipboard, if there's a clipboard tool. True if it worked.
pub fn copy(text: &str) -> bool {
    use std::io::Write;
    let tools: &[(&str, &[&str])] = if cfg!(windows) {
        &[("clip", &[])]
    } else {
        &[("pbcopy", &[]), ("wl-copy", &[]), ("xclip", &["-selection", "clipboard"])]
    };
    tools.iter().any(|(bin, args)| {
        let Ok(mut child) = std::process::Command::new(bin)
            .args(*args)
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .spawn()
        else {
            return false;
        };
        let wrote = child.stdin.take().is_some_and(|mut s| s.write_all(text.as_bytes()).is_ok());
        child.wait().is_ok_and(|st| st.success()) && wrote
    })
}

/// `huddle invite` in a terminal: the team link, or a one-time code for another machine of yours.
pub async fn invite() -> Result<()> {
    intro(format!(" {CLI} invite "))?;
    let what = select("Who's joining?")
        .item(0, "Teammates", "reusable team link")
        .item(1, "Another machine of mine", "one-time invite code")
        .interact()?;
    if what == 0 {
        let url = show_link(false).await?;
        outro(format!("They'll appear in `{CLI}` once they join."))?;
        println!("\n{url}\n");
    } else {
        show_code(true).await?;
        outro(format!("Your machine will appear in `{CLI}` once it joins."))?;
    }
    Ok(())
}

/// `huddle setup` in a terminal.
pub async fn setup_agents(ask_addon: bool) -> Result<()> {
    intro(format!(" {CLI} setup "))?;
    agents_and_preferences(ask_addon).await?;
    outro("Done.")?;
    Ok(())
}
