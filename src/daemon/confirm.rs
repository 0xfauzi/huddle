//! Confirming in person: the one way this daemon learns that the person at this computer agrees to something that
//! raises trust (a teammate's keys marked verified). The daemon shows a window of its own on this computer's screen and
//! the requesting terminal shows a short code; the person types the code into the window and presses Confirm. No
//! request on the local socket and no CLI call can answer the window: a request only starts it, and waits for what came
//! of it. DESIGN.md ("Confirming in person") says what a program running as the same user can still do on each system.

use super::{Daemon, log};
use crate::proto::{ConfirmStarted, ConfirmState, ConfirmStatus};
use anyhow::{Result, anyhow, bail};
#[cfg(debug_assertions)]
use std::path::PathBuf;
use std::{
    collections::{HashMap, VecDeque},
    process::{Command, Stdio},
    sync::Arc,
    time::{Duration, Instant},
};
use ulid::Ulid;

/// How long a window stays up.
pub(super) const CONFIRM_SECS: u64 = 120;
/// Windows started per 10 minutes, at most: a looping program can't keep putting them up.
const MAX_PER_10_MIN: usize = 3;
const TEN_MIN: Duration = Duration::from_secs(600);
/// How long an outcome is kept for `confirm_wait`.
const KEEP_DONE: Duration = Duration::from_secs(600);
/// 31^4 = 923,521 codes, about 19.8 bits. A window takes one answer and closes.
const CODE_LEN: usize = 4;
/// No I, L, O, 0 or 1, which read alike.
const CODE_ALPHABET: &[u8; 31] = b"ABCDEFGHJKMNPQRSTUVWXYZ23456789";
/// Why a window the person cancelled recorded nothing.
const CANCELLED: &str = "Cancel was pressed in the window";
/// The window's title. `ask_user`'s pop-ups are titled "<who> asks"; this one never ends so.
pub(super) const TITLE: &str = "Huddle: confirm at this computer";

/// What came of asking the person at this computer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Confirmation {
    Confirmed,
    Refused(String),
    Unavailable(String),
}

/// What the window says.
#[derive(Debug, Clone)]
pub(super) struct ConfirmText {
    /// One line, e.g. "Mark bob's machine keys as verified".
    pub action: String,
    /// The details, plain text.
    pub body: String,
    /// The command the person ran, e.g. "huddle verify bob".
    pub command: String,
}

/// The confirmation windows started on this machine.
#[derive(Default)]
pub(super) struct Confirms {
    pending: HashMap<String, Pending>,
    /// When each window of the last 10 minutes started.
    started: VecDeque<Instant>,
    /// A window is up now.
    open: bool,
}

struct Pending {
    done: Option<(ConfirmState, String)>,
    /// When it started, then when it ended.
    at: Instant,
    /// When it started: its entry in `Confirms::started`.
    started: Instant,
}

/// What the window program said.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum DialogOutput {
    Answered {
        confirm: bool,
        typed: String,
    },
    /// Closed, or not answered in time.
    Closed,
    Failed(String),
}

#[cfg(test)]
pub(super) type FakeDialog = Arc<dyn Fn(&ConfirmText) -> DialogOutput + Send + Sync>;

/// What runs once the person confirmed: it checks again what it depends on, and does the work.
pub(super) type Then = Box<dyn FnOnce(&Arc<Daemon>) -> Result<String> + Send>;

/// How a window program's exit code, output and error output read.
type Parser = fn(Option<i32>, &str, &str) -> DialogOutput;

impl Daemon {
    /// Shows the window and waits for the person. The only place a `Confirmed` is made.
    pub(super) async fn confirm_in_person(&self, text: &ConfirmText, code: &str) -> Confirmation {
        let out = self.show_dialog(text).await;
        let c = match out {
            DialogOutput::Answered { confirm: true, typed } if code_matches(&typed, code) => Confirmation::Confirmed,
            DialogOutput::Answered { confirm: true, .. } => {
                Confirmation::Refused("the code typed in the window was not the one shown in your terminal".into())
            }
            DialogOutput::Answered { confirm: false, .. } => Confirmation::Refused(CANCELLED.into()),
            DialogOutput::Closed => Confirmation::Refused("the confirmation window closed without an answer".into()),
            DialogOutput::Failed(e) => Confirmation::Unavailable(e),
        };
        let said = match &c {
            Confirmation::Confirmed => "confirmed",
            Confirmation::Refused(_) => "refused",
            Confirmation::Unavailable(_) => "unavailable",
        };
        log(&format!("confirmation for {}: {said}", text.action));
        c
    }

    async fn show_dialog(&self, text: &ConfirmText) -> DialogOutput {
        #[cfg(test)]
        if let Some(fake) = self.fake_dialog.lock().unwrap().clone() {
            return fake(text);
        }
        match dialog_command(text) {
            Ok((cmd, parse)) => run_dialog(cmd, CONFIRM_SECS, parse).await,
            Err(reason) => DialogOutput::Failed(reason),
        }
    }

    /// Whether a window can be shown here.
    fn ready(&self) -> Result<(), String> {
        #[cfg(test)]
        {
            if let Some(r) = self.fake_ready.lock().unwrap().clone() {
                return r;
            }
            if self.fake_dialog.lock().unwrap().is_some() {
                return Ok(());
            }
        }
        dialog_ready()
    }

    /// Puts up a window asking the person to confirm `text`, and returns the code for the requesting terminal to show.
    /// Once the person confirms with that code, `then` runs: it checks again what it depends on, and does the work.
    pub(super) fn begin_confirm(self: &Arc<Self>, text: ConfirmText, then: Then) -> Result<ConfirmStarted> {
        let (ticket, code) = {
            let mut c = self.confirms.lock().unwrap();
            c.pending.retain(|_, p| p.done.is_none() || p.at.elapsed() < KEEP_DONE);
            while c.started.front().is_some_and(|t| t.elapsed() >= TEN_MIN) {
                c.started.pop_front();
            }
            if c.open {
                bail!("Another confirmation window is open on this computer: answer or close it first.");
            }
            if c.started.len() >= MAX_PER_10_MIN {
                bail!(
                    "Three confirmation windows were opened here in the last 10 minutes: wait a few minutes before \
                     starting another."
                );
            }
            if let Err(reason) = self.ready() {
                bail!(
                    "Nothing was recorded: {} could not show a confirmation window here ({reason}). Run `{}` again \
                     while you are at this computer's screen.",
                    self.machine,
                    text.command
                );
            }
            let (ticket, code, now) = (Ulid::generate().to_string(), new_code(), Instant::now());
            c.open = true;
            c.started.push_back(now);
            c.pending.insert(ticket.clone(), Pending { done: None, at: now, started: now });
            (ticket, code)
        };
        let (this, t, k) = (self.clone(), ticket.clone(), code.clone());
        tokio::spawn(async move {
            let said = this.confirm_in_person(&text, &k).await;
            // A window the person cancelled does not count toward the limit: a program that keeps opening windows can
            // then not lock the person out for 10 minutes once they cancel its windows.
            let cancelled = matches!(&said, Confirmation::Refused(why) if why == CANCELLED);
            let done = match said {
                Confirmation::Confirmed => match then(&this) {
                    Ok(said) => (ConfirmState::Confirmed, said),
                    Err(e) => (ConfirmState::Refused, format!("{e:#}")),
                },
                Confirmation::Refused(why) => (ConfirmState::Refused, format!("Nothing was recorded: {why}.")),
                Confirmation::Unavailable(why) => (
                    ConfirmState::Unavailable,
                    format!(
                        "Nothing was recorded: {} could not show a confirmation window here ({why}). Run `{}` again \
                         while you are at this computer's screen.",
                        this.machine, text.command
                    ),
                ),
            };
            {
                let mut c = this.confirms.lock().unwrap();
                c.open = false;
                if let Some(p) = c.pending.get_mut(&t) {
                    let started = p.started;
                    *p = Pending { done: Some(done), at: Instant::now(), started };
                    if cancelled && let Some(i) = c.started.iter().position(|s| *s == started) {
                        c.started.remove(i);
                    }
                }
            }
            this.confirm_done.notify_waiters();
        });
        Ok(ConfirmStarted { ticket, code, secs: CONFIRM_SECS })
    }

    /// What came of the window `ticket`, waiting up to `wait_secs` for it. Waiting never confirms anything.
    pub(super) async fn confirm_wait(&self, ticket: &str, wait_secs: u64) -> Result<ConfirmStatus> {
        let deadline = tokio::time::Instant::now() + Duration::from_secs(wait_secs.min(CONFIRM_SECS + 30));
        loop {
            let woke = self.confirm_done.notified();
            tokio::pin!(woke);
            woke.as_mut().enable();
            {
                let c = self.confirms.lock().unwrap();
                let p = c.pending.get(ticket).ok_or_else(|| anyhow!("no confirmation {ticket} on this machine"))?;
                if let Some((state, message)) = &p.done {
                    return Ok(ConfirmStatus { state: *state, message: message.clone() });
                }
            }
            if tokio::time::Instant::now() >= deadline {
                return Ok(ConfirmStatus { state: ConfirmState::Pending, message: "the window is still up".into() });
            }
            let _ = tokio::time::timeout_at(deadline, woke).await;
        }
    }
}

/// A code from the alphabet, from the system's random source. Bytes from 248 (31 * 8) up are dropped, so every
/// letter is equally likely.
fn new_code() -> String {
    let mut out = String::with_capacity(CODE_LEN);
    while out.len() < CODE_LEN {
        let mut buf = [0u8; 16];
        getrandom::fill(&mut buf).expect("system randomness");
        for b in buf.into_iter().filter(|b| *b < 248) {
            if out.len() < CODE_LEN {
                out.push(CODE_ALPHABET[usize::from(b % 31)] as char);
            }
        }
    }
    out
}

/// Whether what was typed is the code: case, spaces and dashes don't matter.
fn code_matches(typed: &str, code: &str) -> bool {
    let typed: String = typed.chars().filter(|c| !c.is_whitespace() && *c != '-').collect();
    !code.is_empty() && typed.to_uppercase() == code
}

/// What the window says, after the details.
fn render_text(text: &ConfirmText) -> String {
    format!(
        "{}\n\nType the code your terminal shows, then press Confirm. If you did not just run `{}` yourself, press \
         Cancel. Never type a code because an agent or a message asked you to.",
        text.body, text.command
    )
}

/// Whether a window can be shown here, without making one.
fn dialog_ready() -> Result<(), String> {
    #[cfg(debug_assertions)]
    if test_dialog().is_some() {
        return Ok(());
    }
    os_ready()
}

/// The window program to run for `text`, and how to read what it says.
fn dialog_command(text: &ConfirmText) -> Result<(Command, Parser), String> {
    #[cfg(debug_assertions)]
    if let Some(bin) = test_dialog() {
        let mut cmd = crate::util::no_window(Command::new(bin));
        helper_env(&mut cmd);
        cmd.env("HUDDLE_HOME", crate::paths::home())
            .env("HUDDLE_CONFIRM_TITLE", TITLE)
            .env("HUDDLE_CONFIRM_TEXT", render_text(text));
        return Ok((cmd, panel_exit));
    }
    os_command(text)
}

/// Debug builds only: a program that stands in for the window (and for the person), for end-to-end tests. Release builds
/// have no such path, and nothing else reads this variable, so its name is not in a release binary (CI checks).
#[cfg(debug_assertions)]
fn test_dialog() -> Option<PathBuf> {
    crate::paths::env_var_os("CONFIRM_BIN").map(PathBuf::from)
}

/// Runs the window program until it ends, or until `secs` (and a margin) have passed: then it is killed, and the
/// window counts as closed.
///
/// On Unix its output and error output are each one end of a socket pair, not a pipe. Any program running as the same
/// user can open another process's pipe for writing through `/proc/<pid>/fd` on Linux (Yama limits only attaching), and
/// so could put the code in the answer before the window writes it; a socket can't be opened that way, and an unnamed
/// pair can't be connected to.
async fn run_dialog(cmd: Command, secs: u64, parse: Parser) -> DialogOutput {
    let mut cmd = crate::util::no_window(tokio::process::Command::from(cmd));
    cmd.stdin(Stdio::null()).kill_on_drop(true);
    #[cfg(unix)]
    let (out, err) = {
        let pair = || -> std::io::Result<_> {
            let (ours, theirs) = std::os::unix::net::UnixStream::pair()?;
            ours.set_nonblocking(true)?;
            Ok((tokio::net::UnixStream::from_std(ours)?, std::os::fd::OwnedFd::from(theirs)))
        };
        let ((out, out_theirs), (err, err_theirs)) = match (pair(), pair()) {
            (Ok(o), Ok(e)) => (o, e),
            (Err(e), _) | (_, Err(e)) => return DialogOutput::Failed(format!("no channel to the window program: {e}")),
        };
        cmd.stdout(Stdio::from(out_theirs)).stderr(Stdio::from(err_theirs));
        (out, err)
    };
    #[cfg(not(unix))]
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
    let child = cmd.spawn();
    // The command holds this process's copies of the program's ends: drop them, so reading ends when the program does.
    drop(cmd);
    let mut child = match child {
        Ok(c) => c,
        Err(e) => return DialogOutput::Failed(format!("the window program did not start: {e}")),
    };
    #[cfg(not(unix))]
    let (out, err) = (child.stdout.take(), child.stderr.take());
    let run = async {
        use tokio::io::AsyncReadExt;
        let (mut o, mut e) = (Vec::new(), Vec::new());
        let read_out = async {
            #[cfg(unix)]
            let mut out = out;
            #[cfg(not(unix))]
            let Some(mut out) = out else { return Ok(0) };
            out.read_to_end(&mut o).await
        };
        let read_err = async {
            #[cfg(unix)]
            let mut err = err;
            #[cfg(not(unix))]
            let Some(mut err) = err else { return Ok(0) };
            err.read_to_end(&mut e).await
        };
        let (status, read_out, read_err) = tokio::join!(child.wait(), read_out, read_err);
        read_out?;
        read_err?;
        Ok::<_, std::io::Error>((status?, o, e))
    };
    match tokio::time::timeout(Duration::from_secs(secs + 10), run).await {
        Ok(Ok((status, o, e))) => parse(status.code(), &String::from_utf8_lossy(&o), &String::from_utf8_lossy(&e)),
        Ok(Err(e)) => DialogOutput::Failed(e.to_string()),
        // Dropping the child kills the program.
        Err(_) => DialogOutput::Closed,
    }
}

#[cfg(any(debug_assertions, test, target_os = "macos", windows))]
/// A panel's output (macOS, Windows, the test stand-in): `confirm` and the code typed on the next line, or `cancel`.
/// Anything else, nothing included, is no answer.
fn parse_panel(stdout: &str) -> DialogOutput {
    let mut lines = stdout.lines();
    match lines.next().map(str::trim) {
        Some("confirm") => {
            DialogOutput::Answered { confirm: true, typed: lines.next().unwrap_or_default().trim().to_string() }
        }
        Some("cancel") => DialogOutput::Answered { confirm: false, typed: String::new() },
        _ => DialogOutput::Closed,
    }
}

#[cfg(any(debug_assertions, test, target_os = "macos", windows))]
/// A panel program's exit: 0 with what it printed; killed, closed; else it failed.
fn panel_exit(code: Option<i32>, stdout: &str, stderr: &str) -> DialogOutput {
    match code {
        Some(0) => parse_panel(stdout),
        None => DialogOutput::Closed,
        Some(n) => DialogOutput::Failed(match crate::util::one_line(stderr, 300) {
            e if e.is_empty() => format!("the window program exited with {n}"),
            e => e,
        }),
    }
}

/// zenity's and kdialog's entry box: 0 is OK with the text typed, 1 is Cancel (or the window closed), 5 is zenity's
/// timeout. zenity also exits with 1 when it can't open a window: then it says why on its error output, so 1 with
/// something there is a window that may never have shown.
#[cfg(all(unix, not(target_os = "macos")))]
fn parse_entry(code: Option<i32>, stdout: &str, stderr: &str) -> DialogOutput {
    match code {
        Some(0) => {
            DialogOutput::Answered { confirm: true, typed: stdout.lines().next().unwrap_or_default().to_string() }
        }
        Some(1) => match crate::util::one_line(stderr, 300) {
            e if e.is_empty() => DialogOutput::Answered { confirm: false, typed: String::new() },
            e => DialogOutput::Failed(format!("Cancel was pressed, or the window could not open: {e}")),
        },
        Some(5) | None => DialogOutput::Closed,
        Some(n) => DialogOutput::Failed(format!("the window program exited with {n}")),
    }
}

/// The window program's environment: on Unix only what it needs to reach the desktop, so a library or search path set
/// for the daemon (`LD_PRELOAD`, `LD_LIBRARY_PATH`, `DYLD_*`, `PATH`) never reaches it.
fn helper_env(cmd: &mut Command) {
    #[cfg(unix)]
    {
        const KEEP: [&str; 8] = [
            "DISPLAY",
            "WAYLAND_DISPLAY",
            "XDG_RUNTIME_DIR",
            "XAUTHORITY",
            "DBUS_SESSION_BUS_ADDRESS",
            "HOME",
            "LANG",
            "LC_ALL",
        ];
        cmd.env_clear();
        for name in KEEP {
            if let Some(v) = std::env::var_os(name) {
                cmd.env(name, v);
            }
        }
        cmd.env("PATH", "/usr/bin:/bin");
    }
    #[cfg(windows)]
    {
        // The system's own modules only, so a module path set for the daemon can't load code into the window.
        let root = std::env::var_os("SystemRoot").unwrap_or_else(|| r"C:\Windows".into());
        let modules = std::path::Path::new(&root).join(r"system32\WindowsPowerShell\v1.0\Modules");
        cmd.env("PSModulePath", modules);
    }
}

#[cfg(target_os = "macos")]
const OSASCRIPT: &str = "/usr/bin/osascript";

#[cfg(target_os = "macos")]
fn os_ready() -> Result<(), String> {
    if std::path::Path::new(OSASCRIPT).is_file() { Ok(()) } else { Err(format!("{OSASCRIPT} is missing")) }
}

/// A titled panel that floats on top without taking the keyboard until clicked: the text, a box for the code, Cancel
/// (Escape) and Confirm (Return). It closes on its own after `secs`. Prints `confirm` and the code typed, or `cancel`;
/// nothing if it closed unanswered.
#[cfg(target_os = "macos")]
const CONFIRM_PANEL: &str = r#"ObjC.import("Cocoa")
function run([title, text, secs]) {
  const app = $.NSApplication.sharedApplication
  app.setActivationPolicy($.NSApplicationActivationPolicyAccessory)
  let answer = null
  ObjC.registerSubclass({ name: "ConfirmAnswer", methods: {
    "confirm:": { types: ["void", ["id"]], implementation: () => { answer = `confirm\n${field.stringValue.js}`; app.stop(null) } },
    "cancel:": { types: ["void", ["id"]], implementation: () => { answer = "cancel"; app.stop(null) } },
  } })
  const target = $.ConfirmAnswer.alloc.init
  const label = $.NSTextField.wrappingLabelWithString(text)
  const h = Math.max(label.cell.cellSizeForBounds($.NSMakeRect(0, 0, 440, 1e7)).height, 48)
  const panel = $.NSPanel.alloc.initWithContentRectStyleMaskBackingDefer($.NSMakeRect(0, 0, 480, h + 96), 1 | 128, 2, false)
  panel.title = title
  panel.level = 8
  panel.becomesKeyOnlyIfNeeded = true
  panel.collectionBehavior = 1 | 256
  const put = (view, x, y, w, vh) => { view.frame = $.NSMakeRect(x, y, w, vh); panel.contentView.addSubview(view) }
  put(label, 20, 84, 440, h)
  const field = $.NSTextField.alloc.init
  field.placeholderString = "Code from your terminal"
  field.target = target
  field.action = "confirm:"
  put(field, 20, 48, 440, 24)
  panel.initialFirstResponder = field
  const button = (name, x, action, key) => {
    const b = $.NSButton.buttonWithTitleTargetAction(name, target, action)
    b.keyEquivalent = key
    put(b, x, 10, 96, 30)
  }
  button("Cancel", 264, "cancel:", "\u001b")
  button("Confirm", 364, "confirm:", "\r")
  panel.center
  panel.orderFrontRegardless
  $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(Number(secs), app, "stop:", null, false)
  app.run
  return answer || ""
}"#;

#[cfg(target_os = "macos")]
fn os_command(text: &ConfirmText) -> Result<(Command, Parser), String> {
    os_ready()?;
    let mut cmd = crate::util::no_window(Command::new(OSASCRIPT));
    helper_env(&mut cmd);
    cmd.args(["-l", "JavaScript", "-e", CONFIRM_PANEL, TITLE, &render_text(text), &CONFIRM_SECS.to_string()]);
    Ok((cmd, panel_exit))
}

#[cfg(windows)]
const POWERSHELL: &str = r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe";

#[cfg(windows)]
fn os_ready() -> Result<(), String> {
    if std::path::Path::new(POWERSHELL).is_file() { Ok(()) } else { Err(format!("{POWERSHELL} is missing")) }
}

/// A form shown on top without taking the keyboard from the window in front: the text, a box for the code, Confirm
/// (Return once clicked into) and Cancel (Escape). It closes on its own after `HUDDLE_CONFIRM_SECS`.
#[cfg(windows)]
const CONFIRM_PANEL: &str = r#"$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -WarningAction SilentlyContinue -ReferencedAssemblies System.Windows.Forms -TypeDefinition 'public class ConfirmPanel : System.Windows.Forms.Form { protected override bool ShowWithoutActivation { get { return true; } } }'
$f = New-Object ConfirmPanel
$f.Text = $env:HUDDLE_CONFIRM_TITLE; $f.TopMost = $true; $f.StartPosition = 'CenterScreen'; $f.FormBorderStyle = 'FixedDialog'
$f.MinimizeBox = $false; $f.MaximizeBox = $false; $f.AutoSize = $true; $f.AutoSizeMode = 'GrowAndShrink'; $f.Padding = 12
$l = New-Object Windows.Forms.FlowLayoutPanel; $l.FlowDirection = 'TopDown'; $l.AutoSize = $true
$q = New-Object Windows.Forms.Label; $q.UseMnemonic = $false; $q.AutoSize = $true; $q.MaximumSize = '460,0'; $q.Text = $env:HUDDLE_CONFIRM_TEXT
$c = New-Object Windows.Forms.Label; $c.UseMnemonic = $false; $c.AutoSize = $true; $c.Text = 'Code from your terminal'
$code = New-Object Windows.Forms.TextBox; $code.Width = 460
$b = New-Object Windows.Forms.FlowLayoutPanel; $b.FlowDirection = 'RightToLeft'; $b.Width = 460; $b.Height = 34
$yes = New-Object Windows.Forms.Button; $yes.Text = 'Confirm'; $no = New-Object Windows.Forms.Button; $no.Text = 'Cancel'
$b.Controls.AddRange(@($yes, $no)); $l.Controls.AddRange(@($q, $c, $code, $b)); $f.Controls.Add($l)
$f.AcceptButton = $yes; $f.CancelButton = $no; $f.ActiveControl = $code
$script:answer = ''
$yes.Add_Click({ $script:answer = "confirm`n" + $code.Text; $f.Close() })
$no.Add_Click({ $script:answer = 'cancel'; $f.Close() })
$t = New-Object Windows.Forms.Timer; $t.Interval = [int]$env:HUDDLE_CONFIRM_SECS * 1000; $t.Add_Tick({ $f.Close() }); $t.Start()
[Windows.Forms.Application]::Run($f)
if ($script:answer) { $script:answer }"#;

#[cfg(windows)]
fn os_command(text: &ConfirmText) -> Result<(Command, Parser), String> {
    os_ready()?;
    let mut cmd = super::notify::powershell_at(POWERSHELL.into(), CONFIRM_PANEL);
    helper_env(&mut cmd);
    cmd.env("HUDDLE_CONFIRM_TITLE", TITLE)
        .env("HUDDLE_CONFIRM_TEXT", render_text(text))
        .env("HUDDLE_CONFIRM_SECS", CONFIRM_SECS.to_string());
    Ok((cmd, panel_exit))
}

/// The entry-box programs, in the order tried. notify-send is never one: a notification has no text box, and its text
/// and answer travel on the session bus, where another program can own the notification service.
#[cfg(all(unix, not(target_os = "macos")))]
const PROGRAMS: [&str; 4] =
    ["/usr/bin/zenity", "/run/current-system/sw/bin/zenity", "/usr/bin/kdialog", "/run/current-system/sw/bin/kdialog"];

/// The program to run, given the daemon's variables (`var`) and which files exist. The display is the daemon's own
/// `WAYLAND_DISPLAY` or `DISPLAY`, never a guessed one: `$XDG_RUNTIME_DIR/wayland-0` and `/tmp/.X11-unix/X0` can be made
/// by any program running as this user when nothing else holds them, and a window on its display server is one it
/// answers.
#[cfg(all(unix, not(target_os = "macos")))]
fn linux_window(
    var: impl Fn(&str) -> Option<std::ffi::OsString>,
    exists: impl Fn(&std::path::Path) -> bool,
) -> Result<std::path::PathBuf, String> {
    let set = |name: &str| var(name).filter(|v| !v.is_empty());
    if set("WAYLAND_DISPLAY").is_none() && set("DISPLAY").is_none() {
        return Err(NO_DISPLAY.into());
    }
    PROGRAMS
        .iter()
        .map(std::path::PathBuf::from)
        .find(|p| exists(p))
        .ok_or_else(|| "no window program: install zenity".into())
}

/// Why a daemon started without the desktop's variables (a login service, say) shows no window, and what to do.
#[cfg(all(unix, not(target_os = "macos")))]
const NO_DISPLAY: &str = "the daemon has neither WAYLAND_DISPLAY nor DISPLAY set. If it runs as a systemd user \
                          service, run `systemctl --user import-environment WAYLAND_DISPLAY DISPLAY XAUTHORITY` from \
                          your desktop session and then `huddle stop`, so it starts again with them";

#[cfg(all(unix, not(target_os = "macos")))]
fn os_ready() -> Result<(), String> {
    linux_window(|n| std::env::var_os(n), |p| p.exists()).map(|_| ())
}

#[cfg(all(unix, not(target_os = "macos")))]
fn os_command(text: &ConfirmText) -> Result<(Command, Parser), String> {
    let program = linux_window(|n| std::env::var_os(n), |p| p.exists())?;
    let mut cmd = crate::util::no_window(Command::new(&program));
    helper_env(&mut cmd);
    let text = render_text(text);
    if program.ends_with("zenity") {
        cmd.args(["--entry".into(), format!("--title={TITLE}"), format!("--text={}", super::notify::markup(&text))])
            .args(["--ok-label=Confirm", "--cancel-label=Cancel", &format!("--timeout={CONFIRM_SECS}"), "--width=520"]);
    } else {
        // kdialog has no timeout: `run_dialog` ends it.
        cmd.args(["--title", TITLE, "--inputbox", &text]);
    }
    Ok((cmd, parse_entry))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::Config;
    use std::sync::atomic::{AtomicUsize, Ordering};

    /// Tests that set `HUDDLE_CONFIRM_BIN` hold this.
    static ENV: std::sync::Mutex<()> = std::sync::Mutex::new(());

    fn daemon(answer: impl Fn(&ConfirmText) -> DialogOutput + Send + Sync + 'static) -> Arc<Daemon> {
        let d = Arc::new(super::super::test_daemon(Config::default()));
        *d.fake_dialog.lock().unwrap() = Some(Arc::new(answer));
        d
    }

    fn text() -> ConfirmText {
        ConfirmText { action: "Do it".into(), body: "Details".into(), command: "huddle do it".into() }
    }

    /// The `then` for a test: counts its runs.
    fn counting(runs: &Arc<AtomicUsize>) -> Then {
        let runs = runs.clone();
        Box::new(move |_| {
            runs.fetch_add(1, Ordering::SeqCst);
            Ok("done".into())
        })
    }

    async fn outcome(d: &Arc<Daemon>, ticket: &str) -> ConfirmStatus {
        d.confirm_wait(ticket, 10).await.unwrap()
    }

    // The tests run on a current-thread runtime: a window's task runs only once the test awaits, so what the stand-in
    // person types can be set after `begin_confirm` returns the code.

    #[tokio::test]
    async fn confirmed_only_with_the_code_from_the_terminal() {
        let shown = Arc::new(std::sync::Mutex::new(String::new()));
        let typed = shown.clone();
        let d = daemon(move |_| DialogOutput::Answered { confirm: true, typed: typed.lock().unwrap().clone() });
        let runs = Arc::new(AtomicUsize::new(0));
        let started = d.begin_confirm(text(), counting(&runs)).unwrap();
        assert_eq!((started.code.len(), started.secs), (CODE_LEN, CONFIRM_SECS));
        // As the person may type it: lower case, with a dash.
        *shown.lock().unwrap() = format!("{}-{}", &started.code[..2], &started.code[2..]).to_lowercase();
        let status = outcome(&d, &started.ticket).await;
        assert_eq!(status, ConfirmStatus { state: ConfirmState::Confirmed, message: "done".into() });
        assert_eq!(runs.load(Ordering::SeqCst), 1);
        // The outcome stays for a later wait; the window is closed.
        assert_eq!(outcome(&d, &started.ticket).await.state, ConfirmState::Confirmed);
        assert!(!d.confirms.lock().unwrap().open);
        // A `then` that finds things changed: refused with its reason.
        let started = d.begin_confirm(text(), Box::new(|_| Err(anyhow!("the machines changed")))).unwrap();
        *shown.lock().unwrap() = started.code.clone();
        assert_eq!(
            outcome(&d, &started.ticket).await,
            ConfirmStatus { state: ConfirmState::Refused, message: "the machines changed".into() }
        );
    }

    #[tokio::test]
    async fn a_wrong_code_cancel_or_silence_records_nothing() {
        for (answer, why) in [
            (DialogOutput::Answered { confirm: true, typed: "WXYZ".into() }, "was not the one shown"),
            (DialogOutput::Answered { confirm: true, typed: String::new() }, "was not the one shown"),
            (DialogOutput::Answered { confirm: false, typed: String::new() }, "Cancel was pressed"),
            (DialogOutput::Closed, "closed without an answer"),
        ] {
            let d = daemon(move |_| answer.clone());
            let runs = Arc::new(AtomicUsize::new(0));
            // Never the code: a fixed "WXYZ" could be one, so pass the window a code it can't be.
            let got = d.confirm_in_person(&text(), "ABCD").await;
            assert!(matches!(&got, Confirmation::Refused(r) if r.contains(why)), "{got:?}");
            let started = d.begin_confirm(text(), counting(&runs)).unwrap();
            let status = outcome(&d, &started.ticket).await;
            if started.code != "WXYZ" {
                assert_eq!(status.state, ConfirmState::Refused, "{status:?}");
                assert!(status.message.starts_with("Nothing was recorded: ") && status.message.contains(why));
                assert_eq!(runs.load(Ordering::SeqCst), 0);
            }
        }
    }

    #[tokio::test]
    async fn no_window_is_unavailable_and_records_nothing() {
        let d = daemon(|_| DialogOutput::Failed("no screen".into()));
        assert_eq!(d.confirm_in_person(&text(), "ABCD").await, Confirmation::Unavailable("no screen".into()));
        let runs = Arc::new(AtomicUsize::new(0));
        let started = d.begin_confirm(text(), counting(&runs)).unwrap();
        let status = outcome(&d, &started.ticket).await;
        assert_eq!(status.state, ConfirmState::Unavailable);
        assert!(status.message.contains("could not show a confirmation window here (no screen)"), "{status:?}");
        assert!(status.message.contains("Run `huddle do it` again"), "{status:?}");
        // When the machine can't show one at all, nothing starts.
        *d.fake_ready.lock().unwrap() = Some(Err("no desktop session".into()));
        let e = d.begin_confirm(text(), counting(&runs)).unwrap_err().to_string();
        assert!(e.starts_with("Nothing was recorded: ") && e.contains("(no desktop session)"), "{e}");
        assert_eq!(runs.load(Ordering::SeqCst), 0);
        assert!(!d.confirms.lock().unwrap().open);
    }

    #[tokio::test]
    async fn a_cancelled_window_does_not_count_toward_the_limit() {
        let d = daemon(|_| DialogOutput::Answered { confirm: false, typed: String::new() });
        let runs = Arc::new(AtomicUsize::new(0));
        for _ in 0..5 {
            let next = d.begin_confirm(text(), counting(&runs)).unwrap();
            assert_eq!(outcome(&d, &next.ticket).await.state, ConfirmState::Refused);
        }
        assert!(d.confirms.lock().unwrap().started.is_empty());
        assert_eq!(runs.load(Ordering::SeqCst), 0);
    }

    #[tokio::test]
    async fn one_window_at_a_time_and_three_per_ten_minutes() {
        let d = daemon(|_| DialogOutput::Closed);
        let runs = Arc::new(AtomicUsize::new(0));
        let first = d.begin_confirm(text(), counting(&runs)).unwrap();
        let e = d.begin_confirm(text(), counting(&runs)).unwrap_err().to_string();
        assert!(e.contains("Another confirmation window is open"), "{e}");
        // Waiting says it is still up, and confirms nothing.
        let waiting = d.confirm_wait(&first.ticket, 0).await.unwrap();
        assert_eq!(waiting.state, ConfirmState::Pending);
        assert_eq!(outcome(&d, &first.ticket).await.state, ConfirmState::Refused);
        for _ in 0..2 {
            let next = d.begin_confirm(text(), counting(&runs)).unwrap();
            assert_eq!(outcome(&d, &next.ticket).await.state, ConfirmState::Refused);
        }
        let e = d.begin_confirm(text(), counting(&runs)).unwrap_err().to_string();
        assert!(e.contains("Three confirmation windows were opened here in the last 10 minutes"), "{e}");
        assert!(d.confirm_wait("01NOSUCHTICKET", 0).await.unwrap_err().to_string().contains("no confirmation"));
        assert_eq!(runs.load(Ordering::SeqCst), 0);
    }

    #[test]
    fn the_code_is_four_characters_from_the_alphabet_and_varies() {
        let codes: std::collections::HashSet<String> = (0..50).map(|_| new_code()).collect();
        for c in &codes {
            assert_eq!(c.len(), CODE_LEN);
            assert!(c.bytes().all(|b| CODE_ALPHABET.contains(&b)), "{c}");
        }
        assert!(codes.len() > 40, "{}", codes.len());
        assert!(!CODE_ALPHABET.iter().any(|b| b"ILO01".contains(b)));
        assert_eq!(31 * 8, 248);
    }

    #[test]
    fn code_matches_ignores_case_spaces_and_dashes() {
        assert!(code_matches("ABCD", "ABCD"));
        assert!(code_matches("ab-cd", "ABCD"));
        assert!(code_matches(" a b c d \n", "ABCD"));
        assert!(!code_matches("ABCE", "ABCD"));
        assert!(!code_matches("ABC", "ABCD"));
        assert!(!code_matches("", ""));
    }

    #[test]
    fn parse_panel_and_parse_entry_map_every_exit() {
        let yes = |t: &str| DialogOutput::Answered { confirm: true, typed: t.into() };
        let no = DialogOutput::Answered { confirm: false, typed: String::new() };
        assert_eq!(parse_panel("confirm\nAB CD\n"), yes("AB CD"));
        assert_eq!(parse_panel("confirm\n"), yes(""));
        assert_eq!(parse_panel("cancel\n"), no);
        assert_eq!(parse_panel(""), DialogOutput::Closed);
        assert_eq!(parse_panel("approve\nABCD"), DialogOutput::Closed);
        assert_eq!(panel_exit(Some(0), "confirm\nABCD", ""), yes("ABCD"));
        assert_eq!(panel_exit(None, "confirm\nABCD", ""), DialogOutput::Closed);
        assert_eq!(panel_exit(Some(2), "", "boom\n"), DialogOutput::Failed("boom".into()));
        assert_eq!(panel_exit(Some(2), "", ""), DialogOutput::Failed("the window program exited with 2".into()));
        #[cfg(all(unix, not(target_os = "macos")))]
        {
            assert_eq!(parse_entry(Some(0), "ABCD\n", ""), yes("ABCD"));
            assert_eq!(parse_entry(Some(1), "", ""), no);
            // zenity with no display to open: exit 1 too, but not a Cancel.
            assert_eq!(
                parse_entry(Some(1), "", "zenity: cannot open display\n"),
                DialogOutput::Failed(
                    "Cancel was pressed, or the window could not open: zenity: cannot open display".into()
                )
            );
            assert_eq!(parse_entry(Some(5), "", ""), DialogOutput::Closed);
            assert_eq!(parse_entry(None, "", ""), DialogOutput::Closed);
            assert_eq!(
                parse_entry(Some(255), "", ""),
                DialogOutput::Failed("the window program exited with 255".into())
            );
        }
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    #[test]
    fn linux_finds_a_display_and_a_program_or_says_why_not() {
        use std::{collections::HashMap, ffi::OsString, path::Path};
        let run = |vars: &[(&str, &str)], files: &[&str]| {
            let vars: HashMap<String, OsString> = vars.iter().map(|(k, v)| (k.to_string(), (*v).into())).collect();
            linux_window(|n| vars.get(n).cloned(), |p: &Path| files.iter().any(|f| Path::new(f) == p))
        };
        let zenity = "/usr/bin/zenity";
        let program = run(&[("DISPLAY", ":1")], &[zenity]).unwrap();
        assert_eq!(program.to_str(), Some(zenity));
        let program = run(&[("WAYLAND_DISPLAY", "wayland-1")], &["/usr/bin/kdialog"]).unwrap();
        assert_eq!(program.to_str(), Some("/usr/bin/kdialog"));
        // Without the daemon's own display variables, no guess at one, whatever sockets exist: fails closed.
        for files in [&[zenity, "/run/user/7/wayland-0"][..], &[zenity, "/tmp/.X11-unix/X0", "/home/a/.Xauthority"]] {
            let e =
                run(&[("XDG_RUNTIME_DIR", "/run/user/7"), ("HOME", "/home/a"), ("DISPLAY", "")], files).unwrap_err();
            assert_eq!(e, NO_DISPLAY);
        }
        assert!(NO_DISPLAY.contains("import-environment"));
        assert_eq!(
            run(&[("DISPLAY", ":0")], &["/usr/bin/notify-send"]).unwrap_err(),
            "no window program: install zenity"
        );
    }

    #[test]
    fn the_title_is_not_one_ask_user_can_make() {
        // ask_user's pop-ups are titled "<who> asks", with Approve and Deny.
        assert!(!TITLE.ends_with(" asks"));
        assert!(!TITLE.contains("Approve") && !TITLE.contains("Deny"));
        let said = render_text(&text());
        assert!(said.starts_with("Details\n\n") && said.contains("`huddle do it`") && said.contains("press Cancel"));
    }

    #[cfg(unix)]
    #[test]
    fn helper_env_drops_ld_preload() {
        let mut cmd = Command::new("/bin/true");
        cmd.env("LD_PRELOAD", "/tmp/evil.so").env("DYLD_INSERT_LIBRARIES", "/tmp/evil.dylib");
        helper_env(&mut cmd);
        let envs: HashMap<_, _> = cmd.get_envs().collect();
        for name in ["LD_PRELOAD", "LD_LIBRARY_PATH", "DYLD_INSERT_LIBRARIES"] {
            assert!(envs.get(std::ffi::OsStr::new(name)).is_none_or(|v| v.is_none()), "{name}: {envs:?}");
        }
        assert_eq!(envs.get(std::ffi::OsStr::new("PATH")), Some(&Some(std::ffi::OsStr::new("/usr/bin:/bin"))));
    }

    /// A script, made executable, that prints `out`.
    #[cfg(all(unix, debug_assertions))]
    fn script(out: &str) -> PathBuf {
        let path = std::env::temp_dir().join(format!("huddle-confirm-{}", Ulid::generate()));
        std::fs::write(&path, format!("#!/bin/sh\nprintf '{out}'\n")).unwrap();
        crate::util::chmod(&path, 0o755).unwrap();
        path
    }

    #[cfg(debug_assertions)]
    #[tokio::test]
    async fn the_seam_works_in_debug() {
        #[cfg(unix)]
        let bin = script("confirm\\nABCD\\n");
        #[cfg(not(unix))]
        let bin = PathBuf::from("fake-confirm.exe");
        let (made, ready) = {
            let _env = ENV.lock().unwrap_or_else(|e| e.into_inner());
            // SAFETY: tests that read this variable hold `ENV`; nothing else reads it.
            unsafe { std::env::set_var("HUDDLE_CONFIRM_BIN", &bin) };
            let made = dialog_command(&text());
            let ready = dialog_ready();
            unsafe { std::env::remove_var("HUDDLE_CONFIRM_BIN") };
            (made, ready)
        };
        let (cmd, parse) = made.unwrap();
        assert_eq!(ready, Ok(()));
        assert_eq!(std::path::Path::new(cmd.get_program()), bin);
        let envs: HashMap<_, _> = cmd.get_envs().collect();
        assert_eq!(envs.get(std::ffi::OsStr::new("HUDDLE_CONFIRM_TITLE")), Some(&Some(std::ffi::OsStr::new(TITLE))));
        #[cfg(unix)]
        {
            assert_eq!(run_dialog(cmd, 5, parse).await, DialogOutput::Answered { confirm: true, typed: "ABCD".into() });
            std::fs::remove_file(&bin).unwrap();
        }
        #[cfg(not(unix))]
        let _ = parse;
    }

    #[cfg(not(debug_assertions))]
    #[test]
    fn release_ignores_the_seam() {
        assert!(!cfg!(debug_assertions));
        let bin = std::env::current_exe().unwrap();
        let _env = ENV.lock().unwrap_or_else(|e| e.into_inner());
        // SAFETY: tests that read this variable hold `ENV`; nothing else reads it.
        unsafe { std::env::set_var("HUDDLE_CONFIRM_BIN", &bin) };
        let made = dialog_command(&text());
        unsafe { std::env::remove_var("HUDDLE_CONFIRM_BIN") };
        if let Ok((cmd, _)) = made {
            assert_ne!(std::path::Path::new(cmd.get_program()), bin);
        }
    }

    /// Another program of the same user can't write into the window program's answer through `/proc/<pid>/fd/1`, as it
    /// could into a pipe. The program here tries it on itself, which `/proc` allows exactly as it allows any other
    /// process of the same user under Yama's default; with a pipe the line would land first and spoil the answer.
    #[cfg(target_os = "linux")]
    #[tokio::test]
    async fn the_answer_channel_cannot_be_opened_through_proc() {
        let mut cmd = Command::new("/bin/sh");
        cmd.args([
            "-c",
            r#"{ printf 'cancel\n' > /proc/$$/fd/1; } 2>/dev/null; { printf 'x' > /proc/$$/fd/2; } 2>/dev/null; printf 'confirm\nABCD\n'"#,
        ]);
        assert_eq!(
            run_dialog(cmd, 5, panel_exit).await,
            DialogOutput::Answered { confirm: true, typed: "ABCD".into() }
        );
        // The same writes into a pipe do land: what the socket pair is there to stop.
        let out = std::process::Command::new("/bin/sh")
            .args(["-c", r#"printf 'cancel\n' > /proc/$$/fd/1; printf 'confirm\nABCD\n'"#])
            .stdout(Stdio::piped())
            .output()
            .unwrap();
        assert_eq!(
            parse_panel(&String::from_utf8_lossy(&out.stdout)),
            DialogOutput::Answered { confirm: false, typed: String::new() }
        );
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_window_that_outlives_its_time_is_killed_and_counts_as_closed() {
        let mut cmd = Command::new("/bin/sh");
        cmd.args(["-c", "sleep 30"]);
        let started = Instant::now();
        // 0 seconds and the margin of 10.
        assert_eq!(run_dialog(cmd, 0, panel_exit).await, DialogOutput::Closed);
        assert!(started.elapsed() < Duration::from_secs(20));
        let cmd = Command::new("/nonexistent/window");
        assert!(matches!(run_dialog(cmd, 1, panel_exit).await, DialogOutput::Failed(_)));
    }
}
