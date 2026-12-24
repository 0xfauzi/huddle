//! Confirming where this computer has no screen: a remote workspace or a server, reached from a browser, an editor or
//! SSH on another computer (see `crate::workspace` and DESIGN.md, "Remote workspaces").
//!
//! A raise (verifying keys, a grant, going live, letting someone drive, an approval's Allow) needs the person, not a
//! program running as them, to agree. Here that is a window on this computer's screen (`confirm`). Without a screen,
//! nothing this computer shows or checks can tell the person from an agent with a shell here: it runs as the same
//! user, reads `machine.key` and the database, and can replace the daemon. What could hold is a check made by another
//! computer: a passkey in the person's browser, on a confirm page served from outside this computer and checked by the
//! computers that act on it (the design and its proof are in DESIGN.md). It is not built yet, and needs the owner's
//! decision. It comes in at `way`: until then every raise here is refused with what to do today (`refusal`).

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

/// What a raise refused for want of a screen says: why nothing is asked here, and what to do today.
pub(super) fn refusal(machine: &str, why: &str, raise: Raise<'_>) -> String {
    let head = format!(
        "Nothing was {} on {machine}: there is no screen here to ask you on ({why}). Where Huddle runs without a \
         screen (a remote workspace, a server), an agent with a shell there could answer whatever Huddle asks there, \
         so Huddle asks only at a screen.",
        match raise {
            Raise::Confirm { .. } => "recorded",
            Raise::Approval { .. } => "answered",
        }
    );
    let today = match raise {
        Raise::Confirm { command } => format!(
            "Today: {} on a computer of yours that has a screen and is in this team (join it there with your team \
             link). What counts only on this computer (verifying keys here, going live with a session that runs here) \
             cannot be confirmed here yet.",
            // Asked for on the page: the same press on that computer's page, not a command.
            if command == super::confirm::ON_THE_PAGE {
                "do it on Huddle's page".to_string()
            } else {
                format!("run `{command}`")
            }
        ),
        Raise::Approval { request } => format!(
            "Today: answer it on a computer of yours that has a screen, if the request reached it, or refuse it here \
             with `{} approvals refuse {request}`.",
            crate::CLI
        ),
    };
    format!("{head} {today}")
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
        let r = refusal("ws", &why, Raise::Confirm { command: "huddle verify bob" });
        assert!(r.starts_with("Nothing was recorded on ws: there is no screen here"), "{r}");
        assert!(r.contains("Today: run `huddle verify bob` on a computer of yours that has a screen"), "{r}");
        assert!(r.contains("an agent with a shell there could answer"), "{r}");
        let r = refusal("ws", &why, Raise::Approval { request: "R1" });
        assert!(r.starts_with("Nothing was answered on ws"), "{r}");
        assert!(r.contains("`huddle approvals refuse R1`"), "{r}");
    }
}
