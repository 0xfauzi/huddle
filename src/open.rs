//! Opening the page: `huddle page`, the app entries (`huddle page --app`, see `setup::app`) and the menu bar icon's
//! "Open Huddle". Each asks the daemon for a launch file (starting the daemon when none runs, as every command does)
//! and hands it to the system's opener. Where no terminal is there to read an error, the reason shows in a message
//! of the system's own (`alert`).

use crate::{client::Link, paths, proto::*};
use anyhow::Result;
use std::{
    process::{Command, Stdio},
    sync::Arc,
    time::Duration,
};

/// How long the opener gets to say whether it found a browser before it counts as done (a choice: `open` and
/// `cmd /C start` return at once; a plain `xdg-open` may keep running as long as the browser it started).
const OPENER_WAIT: Duration = Duration::from_secs(10);

/// How long the checks for the report get before the message shows without one (a choice: each network check alone
/// may take five seconds).
const REPORT_WAIT: Duration = Duration::from_secs(20);

/// The launch file for this computer's page (`join`: the page opens on joining that session).
pub async fn launch_file(link: &Arc<Link>, join: Option<(String, String)>) -> Result<String> {
    let o: PageOpened = link.call(Request::PageOpen { join }).await?;
    Ok(o.file)
}

/// The system's opener for `file`, which hands it to the person's browser.
pub fn opener(file: &str) -> Command {
    #[cfg(target_os = "macos")]
    let mut c = Command::new("open");
    #[cfg(windows)]
    let mut c = {
        let mut c = Command::new("cmd");
        c.args(["/C", "start", ""]);
        c
    };
    #[cfg(all(unix, not(target_os = "macos")))]
    let mut c = Command::new("xdg-open");
    c.arg(file).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    crate::util::no_window(c)
}

/// What an app entry runs: the page, or a message saying why it did not open. The process's exit code.
pub async fn from_entry(link: &Arc<Link>) -> i32 {
    let file = match launch_file(link, None).await {
        Ok(f) => f,
        Err(e) => {
            let why = crate::util::one_line(&format!("{e:#}"), 400);
            failed(&format!(
                "Huddle is not running here, and it did not start, so its page cannot open. It said: {why}"
            ))
            .await;
            return 1;
        }
    };
    if std::env::var_os("HUDDLE_NO_BROWSER").is_some() {
        println!("{file}");
        return 0;
    }
    match opened(&file).await {
        Ok(()) => 0,
        Err(why) => {
            alert(
                "Huddle's page did not open",
                &format!(
                    "Huddle runs, but no browser took its page ({why}). Within a minute, open this file in your \
                     browser:\n\n{file}"
                ),
            );
            1
        }
    }
}

/// Runs the opener and waits for its answer, for at most `OPENER_WAIT`.
async fn opened(file: &str) -> Result<(), String> {
    let mut child = tokio::process::Command::from(opener(file)).spawn().map_err(|e| format!("{e}"))?;
    match tokio::time::timeout(OPENER_WAIT, child.wait()).await {
        Ok(Ok(s)) if s.success() => Ok(()),
        Ok(Ok(s)) => Err(format!("the opener ended with {s}")),
        Ok(Err(e)) => Err(format!("{e}")),
        // Still running: it started a browser and stays with it.
        Err(_) => {
            tokio::spawn(async move { child.wait().await });
            Ok(())
        }
    }
}

/// Huddle did not start: a report of what it checks goes where `huddle doctor --report` writes it, and the message
/// says what happened, where the log and the report are, and what to do.
async fn failed(what: &str) {
    let report = crate::doctor::default_report();
    let wrote = matches!(tokio::time::timeout(REPORT_WAIT, crate::doctor::write_report(&report)).await, Ok(Ok(())));
    let tilde = |p: &std::path::Path| crate::util::tilde(&p.display().to_string());
    let mut text = format!("{what}\n\nWhat Huddle did is in its log: {}.", tilde(&paths::log()));
    if wrote {
        text.push_str(&format!(
            " A report of what it checked on this computer is in {}. Read it before you send it to anyone.",
            tilde(&report)
        ));
    }
    text.push_str(&format!(
        "\n\nTo look again, open a terminal and run `{} doctor`. Opening Huddle from your applications tries again.",
        crate::CLI
    ));
    alert("Huddle could not open", &text);
}

/// A message in a window of the system's own, with one button: osascript on macOS, PowerShell on Windows, zenity or
/// kdialog on Linux (the programs Huddle's confirmation window uses). Also printed, for a terminal or a log. Returns
/// once the person closed it, or at once when no window can show.
pub fn alert(title: &str, text: &str) {
    eprintln!("{title}: {text}");
    let Some(mut cmd) = alert_command(title, text) else { return };
    let _ = cmd.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status();
}

/// Debug builds only: a program that stands in for the message window, for end-to-end tests (as `HUDDLE_CONFIRM_BIN`
/// does for the confirmation window). Release builds have no such path.
#[cfg(debug_assertions)]
fn test_alert() -> Option<std::path::PathBuf> {
    paths::env_var_os("ALERT_BIN").map(std::path::PathBuf::from)
}

fn alert_command(title: &str, text: &str) -> Option<Command> {
    #[cfg(debug_assertions)]
    if let Some(bin) = test_alert() {
        let mut cmd = Command::new(bin);
        cmd.env("HUDDLE_ALERT_TITLE", title).env("HUDDLE_ALERT_TEXT", text);
        return Some(cmd);
    }
    os_alert(title, text)
}

#[cfg(target_os = "macos")]
fn os_alert(title: &str, text: &str) -> Option<Command> {
    let bin = crate::daemon::OSASCRIPT;
    if !std::path::Path::new(bin).is_file() {
        return None;
    }
    let mut cmd = Command::new(bin);
    crate::daemon::helper_env(&mut cmd);
    // The words come in as arguments, never inside the script.
    cmd.args([
        "-e",
        "on run argv",
        "-e",
        "display alert (item 1 of argv) message (item 2 of argv) as critical buttons {\"OK\"} default button 1",
        "-e",
        "end run",
        title,
        text,
    ]);
    Some(cmd)
}

#[cfg(windows)]
fn os_alert(title: &str, text: &str) -> Option<Command> {
    const BOX: &str = "Add-Type -AssemblyName System.Windows.Forms
[void][System.Windows.Forms.MessageBox]::Show($env:HUDDLE_ALERT_TEXT, $env:HUDDLE_ALERT_TITLE, 'OK', 'Error')";
    if !std::path::Path::new(crate::daemon::POWERSHELL).is_file() {
        return None;
    }
    let mut cmd = crate::util::no_window(Command::new(crate::daemon::POWERSHELL));
    crate::daemon::helper_env(&mut cmd);
    cmd.args(["-NoProfile", "-NonInteractive", "-Command", BOX])
        .env("HUDDLE_ALERT_TITLE", title)
        .env("HUDDLE_ALERT_TEXT", text);
    Some(cmd)
}

#[cfg(all(unix, not(target_os = "macos")))]
fn os_alert(title: &str, text: &str) -> Option<Command> {
    let program = crate::daemon::window_program().ok()?;
    let mut cmd = Command::new(&program);
    crate::daemon::helper_env(&mut cmd);
    if program.ends_with("zenity") {
        cmd.args([
            "--error".to_string(),
            format!("--title={title}"),
            format!("--text={}", crate::daemon::markup(text)),
        ])
        .arg("--width=520");
    } else {
        cmd.args(["--title", title, "--error", text]);
    }
    Some(cmd)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(all(unix, not(target_os = "macos")))]
    #[test]
    fn the_linux_message_escapes_its_text_for_zenity() {
        assert_eq!(crate::daemon::markup("a <b> & c"), "a &lt;b&gt; &amp; c");
    }

    #[test]
    fn the_opener_gets_the_file_as_one_argument() {
        let c = opener("/tmp/a b/launch.html");
        let args: Vec<String> = c.get_args().map(|a| a.to_string_lossy().into_owned()).collect();
        assert_eq!(args.last().map(String::as_str), Some("/tmp/a b/launch.html"));
    }
}
