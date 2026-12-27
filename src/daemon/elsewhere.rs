//! Confirming where this computer has no screen: a remote workspace or a server, reached from a browser, an editor or
//! SSH on another computer (see `crate::workspace` and DESIGN.md, "Remote workspaces").
//!
//! A raise (verifying keys, a grant, going live, letting someone drive, an approval's Allow) needs the person, not a
//! program running as them, to agree. Here that is a window on this computer's screen (`confirm`). Without a screen,
//! nothing this computer shows or checks can tell the person from an agent with a shell here: it runs as the same
//! user, reads `machine.key` and the database, and can replace the daemon. What holds is a check made by another
//! computer: the person's passkey, on a confirm page the team's relay serves, checked by the computers that act on it
//! (`passkeys`, DESIGN.md "Passkeys"). Those confirmations start only from the Huddle page (its token), never from the
//! command line, the socket or an agent's tools. So a raise asked here any other way is refused with where to do it
//! instead (`refusal`): the Huddle page for what teammates' computers act on, a computer with a screen for what counts
//! only here.

/// How a raise is confirmed for this computer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Way {
    /// A window on this computer's screen.
    Window,
    /// No way here, and why there is no window.
    None(String),
}

/// The way for this computer, given whether a window can be shown (`confirm`'s readiness). The passkey way, once
/// built, is chosen here when there is no window and the person has a registered passkey.
pub(super) fn way(window: Result<(), String>) -> Way {
    match window {
        Ok(()) => Way::Window,
        Err(why) => Way::None(why),
    }
}

/// What a raise is, for what the refusal says.
#[derive(Debug, Clone, Copy)]
pub(super) enum Raise<'a> {
    /// A confirmation window for `command`.
    Confirm { command: &'a str },
    /// An approval window for the request `request`.
    Approval { request: &'a str },
}

/// Whether `why` (a reason no window can be shown) means this computer has no screen at all, rather than a screen
/// the daemon cannot reach (a login service without the desktop's variables) or a missing window program.
pub(super) fn no_screen(why: &str) -> bool {
    why.starts_with(crate::workspace::NO_SCREEN) || why.contains("neither WAYLAND_DISPLAY nor DISPLAY")
}

/// What a raise refused for want of a screen says: why nothing is asked here, and what to do instead.
pub(super) fn refusal(machine: &str, why: &str, raise: Raise<'_>) -> String {
    let head = format!(
        "Nothing was {} on {machine}: there is no screen here to ask you on ({why}). Where Huddle runs without a \
         screen (a remote workspace, a server), an agent with a shell there could answer whatever Huddle asks there.",
        match raise {
            Raise::Confirm { .. } => "recorded",
            Raise::Approval { .. } => "answered",
        }
    );
    let instead = match raise {
        Raise::Confirm { command } if by_passkey(command) == Some(false) => format!(
            "Do it on your Huddle page here instead (`{} page`): there you confirm it with your passkey on your \
             team's relay. It counts only on this computer, and keeps out other people who reach that page; agents \
             here can do what you can do here.",
            crate::CLI
        ),
        Raise::Confirm { command } if by_passkey(command).is_some() => format!(
            "Do it on your Huddle page here instead (`{} page`): there you confirm it with your passkey on your \
             team's relay, and your teammates' computers check it themselves. Or run `{command}` on a computer of \
             yours that has a screen.",
            crate::CLI
        ),
        Raise::Confirm { command } => format!(
            "{} on a computer of yours that has a screen and is in this team (join it there with your team link). \
             What counts only on this computer (verifying keys here, going live with a session that runs here) cannot \
             be confirmed here: anything that could confirm it here, an agent here could too.",
            // Asked for on the page: the same press on that computer's page, not a command.
            if command == super::confirm::ON_THE_PAGE {
                "Do it on Huddle's page".to_string()
            } else {
                format!("Run `{command}`")
            }
        ),
        Raise::Approval { request } => format!(
            "Allow it with your passkey on your Huddle page here (`{} page`), where it waits beside the session, or \
             answer it on a computer of yours that has a screen. To refuse it: `{} approvals refuse {request}`.",
            crate::CLI,
            crate::CLI
        ),
    };
    format!("{head} {instead}")
}

/// Whether the Huddle page of a computer without a screen confirms what `command` asks for with a passkey: what
/// teammates' computers act on and check (a grant, making a teammate the driver, the team's relay).
/// `Some(true)` when teammates' computers check it, `Some(false)` when it counts only here (comparing words).
fn by_passkey(command: &str) -> Option<bool> {
    let cli = crate::CLI.to_string();
    let rest = command.strip_prefix(cli.as_str()).unwrap_or(command).trim_start();
    if rest.starts_with("grant ") || rest.starts_with("pass ") || rest.starts_with("relay ") {
        Some(true)
    } else if rest.starts_with("verify ") {
        Some(false)
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn without_a_screen_a_raise_is_refused_with_what_to_do_today() {
        assert_eq!(way(Ok(())), Way::Window);
        let why = format!("{}: DISPLAY=:0 does not answer", crate::workspace::NO_SCREEN);
        assert_eq!(way(Err(why.clone())), Way::None(why.clone()));
        assert!(no_screen(&why));
        assert!(no_screen("the daemon has neither WAYLAND_DISPLAY nor DISPLAY set. If it runs"));
        assert!(!no_screen("Huddle's window needs the program zenity, which is not on this computer"));
        let r = refusal("ws", &why, Raise::Confirm { command: "huddle live api" });
        assert!(r.starts_with("Nothing was recorded on ws: there is no screen here"), "{r}");
        assert!(r.contains("Run `huddle live api` on a computer of yours that has a screen"), "{r}");
        let r = refusal("ws", &why, Raise::Confirm { command: "huddle verify bob" });
        assert!(r.contains("counts only on this computer"), "{r}");
        assert!(r.contains("an agent with a shell there could answer"), "{r}");
        let r = refusal("ws", &why, Raise::Confirm { command: "huddle grant bob drive ..." });
        assert!(r.contains("Huddle page here instead") && r.contains("passkey"), "{r}");
        let r = refusal("ws", &why, Raise::Approval { request: "R1" });
        assert!(r.starts_with("Nothing was answered on ws"), "{r}");
        assert!(r.contains("`huddle approvals refuse R1`") && r.contains("with your passkey"), "{r}");
    }
}
