//! Desktop notifications, for what is for the person (`foryou`, which decides what, when and how often). Shown with
//! what the system has: osascript on macOS, notify-send on Linux, a toast from Windows PowerShell. Where there is
//! nothing to show one with, nothing fails: the page still has it. People choose on Huddle's page (This computer)
//! whether they show with their words, without, or not at all, and turn them off in their system's settings too.

use super::{Daemon, log};
use crate::{agent, config::NotifyConfig, proto::Message, team::TeamState, util};
use iroh::EndpointId;
use std::process::{Command, Stdio};
#[cfg(all(unix, not(target_os = "macos")))]
use std::time::{Duration, Instant};

/// Older than this (it waited in an outbox while this machine was off), it no longer pops up.
const STALE_MS: i64 = 15 * 60 * 1000;

/// The projects that decide whether a message shows on the person's screen, and what its sender reads of that.
#[derive(Debug, Default)]
pub(super) struct About {
    /// Those of the session it was sent to; none for one to the person themselves.
    of: Vec<String>,
    /// For a teammate's: every project they and this person are both in.
    shared: Vec<String>,
}

impl About {
    /// `repo`: of the session it was sent to (`None`: to the person themselves). `from`: the teammate who sent it.
    pub(super) fn new(
        team: Option<&TeamState>,
        me: &EndpointId,
        repo: Option<Option<&str>>,
        from: Option<&str>,
    ) -> About {
        let mut about = About::default();
        for p in team.iter().flat_map(|t| t.projects()).filter(|p| !p.archived && p.has(me)) {
            if repo.is_some_and(|r| p.lists(r)) {
                about.of.push(p.name.clone());
            }
            if from.is_some_and(|f| p.people.contains_key(f)) {
                about.shared.push(p.name);
            }
        }
        about
    }

    /// Whether the sender is not told that it showed: the message is only of projects kept off the screen now
    /// (`foryou`'s `gate`), or a teammate sent it and any project they share is. One in a project that shows and one in
    /// a project that does not would else read differently, and tell them which project this person muted, or when its
    /// quiet hours are. A project they are not in changes nothing of what they read.
    fn kept_off(&self, cfg: &NotifyConfig, minute: u32) -> bool {
        let of = |name: &String| cfg.projects.get(name);
        let off = |name: &String| of(name).is_some_and(|p| p.mute || p.quiet_at(minute));
        !self.of.is_empty() && self.of.iter().all(off)
            || self.shared.iter().any(|name| off(name) || of(name).is_some_and(|p| !p.asks))
    }
}

impl Daemon {
    /// A message that asked to be shown on this machine's person's screen (`--notify`) arrived. It is shown as
    /// everything for the person is (`foryou`): once, within the limits, and as they chose on This computer. Returns
    /// whether it may show, and a note for the sender. `about`: the projects that decide it.
    pub(super) fn notify(&self, msg: &Message, about: &About) -> (bool, String) {
        if util::now_ms() - msg.sent_at > STALE_MS {
            return (false, "not popped up: it's over 15 minutes old".into());
        }
        if self.cfg().history.keep_days == 0 {
            return (
                false,
                format!("not popped up: Huddle on {} keeps no messages (its history is off)", self.machine),
            );
        }
        let cfg = self.cfg().notify.clone();
        self.foryou_poke();
        if let Some(q) = self.quiet_note() {
            return (false, q);
        }
        if cfg.quiet(util::now_ms()).is_some() {
            // Said only where the person wants it known (`notify.tell_quiet`); else the sender reads what is true of
            // every message to a person: it waits on their page.
            return (true, format!("it waits on {}'s page", self.person));
        }
        // What it is about may be kept off the screen here: the sender reads what is true of every message, not that it
        // showed, nor why it did not.
        let (_, _, _, h, m, _) = crate::render::local(util::now_ms());
        let held_back = about.kept_off(&cfg, h * 60 + m);
        if cfg.show == crate::config::Show::Off || !has_desktop() || held_back {
            return (true, format!("it waits on {}'s page", self.person));
        }
        (true, format!("shown to {} ({})", self.person, self.machine))
    }
}

impl Daemon {
    /// What a teammate who writes to the person reads while it is quiet here, where the person wants it known
    /// (`notify.tell_quiet`, off unless they choose it in Huddle's window).
    pub(super) fn quiet_note(&self) -> Option<String> {
        let cfg = self.cfg().notify.clone();
        let until = cfg.quiet(util::now_ms())?;
        cfg.tell_quiet.then(|| {
            format!(
                "{} is quiet until {}: it waits on their page",
                self.person,
                crate::render::hhmm_ahead(until, util::now_ms())
            )
        })
    }
}

/// Whether this computer has something to show a notification with.
pub(super) fn has_desktop() -> bool {
    !cfg!(test) && command("", "").is_some()
}

/// How long a notification stays (where the desktop honours it): what waited this long is no longer news, and the
/// page has it (`foryou::STALE`).
#[cfg_attr(not(all(unix, not(target_os = "macos"))), allow(dead_code))]
const EXPIRE_MS: u64 = 10 * 60 * 1000;

/// Huddle's one notification that listens for a press (Linux): the notify-send that waits for it, and how many were
/// shown, so that one taken over by a newer one ends quietly. At most one waits at a time: a new notification takes
/// the place of the one before on the screen (`--replace-id`), and the older notify-send is stopped. It is stopped
/// with Huddle, too (`PR_SET_PDEATHSIG`), so none outlives a restart.
#[cfg(all(unix, not(target_os = "macos")))]
static WAITER: crate::locks::Mutex<(u64, u32)> = crate::locks::Mutex::new((0, 0));

/// Shows a notification for the person, and does not wait for it. `pressed` runs when they press it, where the system
/// says so (a Linux desktop whose notification server takes actions); on macOS and Windows a press is the system's
/// own, and Huddle is not told of it. Nothing happens where there is nothing to show one with; tests show none.
pub(super) fn show(title: &str, body: &str, pressed: Option<Box<dyn FnOnce() + Send>>) {
    if cfg!(test) {
        return;
    }
    let (title, body) = (title.to_string(), util::one_line(body, 300));
    std::thread::spawn(move || {
        #[cfg(all(unix, not(target_os = "macos")))]
        if let Some(pressed) = pressed {
            // notify-send 0.7.9 and later: an action, and waiting to hear which was pressed. Older ones refuse the
            // options, and the plain notification below shows instead.
            match show_waiting(&title, &body) {
                Waited::Pressed => return pressed(),
                Waited::Done => return,
                Waited::Failed(why) => log(&format!("notification with an action failed: {why}")),
            }
        }
        #[cfg(not(all(unix, not(target_os = "macos"))))]
        drop(pressed);
        let Some(mut cmd) = command(&title, &body) else { return };
        match cmd.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::piped()).output() {
            Ok(o) if o.status.success() => {}
            Ok(o) => log(&format!("notification failed: {}", String::from_utf8_lossy(&o.stderr).trim())),
            Err(e) => log(&format!("notification failed: {e}")),
        }
    });
}

#[cfg(target_os = "macos")]
fn command(title: &str, body: &str) -> Option<Command> {
    let mut cmd = crate::util::no_window(Command::new(agent::find_bin("osascript")?));
    // No sound of Huddle's own: the system's settings for notifications decide.
    let show = r#"display notification (item 2 of argv) with title (item 1 of argv)"#;
    cmd.args(["-e", "on run argv", "-e", show, "-e", "end run", title, body]);
    Some(cmd)
}

#[cfg(all(unix, not(target_os = "macos")))]
fn command(title: &str, body: &str) -> Option<Command> {
    let mut cmd = notify_send()?;
    // `--` keeps a body starting with `-` from being taken for an option.
    cmd.args([
        "--app-name=Huddle".into(),
        format!("--expire-time={EXPIRE_MS}"),
        "--".into(),
        markup(title),
        markup(body),
    ]);
    Some(cmd)
}

#[cfg(all(unix, not(target_os = "macos")))]
enum Waited {
    Pressed,
    /// Closed, expired, or taken over by a newer one.
    Done,
    Failed(String),
}

/// The notification that listens for a press: shown in the place of Huddle's notification before it (its id is kept
/// in Huddle's home, so this holds across a restart too), and waited on until it is pressed, closed or taken over.
#[cfg(all(unix, not(target_os = "macos")))]
fn show_waiting(title: &str, body: &str) -> Waited {
    use std::io::{BufRead, Read};
    // notify-send prints the id and then waits, but its output to a pipe waits in its buffer until it ends (libnotify
    // 0.8): stdbuf (coreutils) has it write each line at once, so the next one can replace this one. Without stdbuf
    // the id comes when it ends (pressed, closed or gone by itself), and is kept for the next all the same.
    let Some(bin) = agent::find_bin("notify-send") else { return Waited::Failed("no notify-send".into()) };
    let Some(mut cmd) = (match agent::find_bin("stdbuf") {
        Some(stdbuf) => notify_send_at(stdbuf).map(|mut c| {
            c.arg("-oL").arg(&bin);
            c
        }),
        None => notify_send_at(bin),
    }) else {
        return Waited::Failed("no notification server".into());
    };
    let id_file = crate::paths::home().join("notify-id");
    let before = std::fs::read_to_string(&id_file).ok().and_then(|s| s.trim().parse::<u32>().ok());
    cmd.args(["--app-name=Huddle", "--action=default=Open Huddle", "--wait", "--print-id"]);
    cmd.arg(format!("--expire-time={EXPIRE_MS}"));
    if let Some(id) = before {
        cmd.arg(format!("--replace-id={id}"));
    }
    cmd.args(["--".into(), markup(title), markup(body)]);
    #[cfg(target_os = "linux")]
    // SAFETY: only prctl, which is async-signal-safe, runs between fork and exec.
    unsafe {
        std::os::unix::process::CommandExt::pre_exec(&mut cmd, || {
            libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGTERM);
            Ok(())
        });
    }
    // The one before stops waiting: a press on the screen now belongs to this one.
    let turn = {
        let mut w = WAITER.lock().unwrap();
        if w.1 > 0 {
            // SAFETY: a plain signal to a process this daemon started.
            unsafe { libc::kill(w.1 as i32, libc::SIGTERM) };
        }
        w.0 += 1;
        w.1 = 0;
        w.0
    };
    let mut child = match cmd.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn() {
        Ok(c) => c,
        Err(e) => return Waited::Failed(e.to_string()),
    };
    {
        let mut w = WAITER.lock().unwrap();
        if w.0 == turn {
            w.1 = child.id();
        } else {
            let _ = child.kill();
        }
    }
    let mut out = std::io::BufReader::new(child.stdout.take().expect("piped"));
    let mut id = String::new();
    let _ = out.read_line(&mut id);
    if let Ok(n) = id.trim().parse::<u32>() {
        let _ = std::fs::write(&id_file, n.to_string());
    }
    let mut rest = String::new();
    let _ = out.read_to_string(&mut rest);
    let mut err = String::new();
    if let Some(mut e) = child.stderr.take() {
        let _ = e.read_to_string(&mut err);
    }
    let status = child.wait();
    let mine = {
        let mut w = WAITER.lock().unwrap();
        let mine = w.0 == turn;
        if mine {
            w.1 = 0;
        }
        mine
    };
    match status {
        _ if !mine => Waited::Done,
        Ok(s) if s.success() && rest.lines().any(|l| l.trim() == "default") => Waited::Pressed,
        Ok(s) if s.success() => Waited::Done,
        // Shown, then ended by a signal (the desktop's session closing): nothing to show again.
        Ok(_) if !id.trim().is_empty() => Waited::Done,
        Ok(_) => Waited::Failed(err.trim().to_string()),
        Err(e) => Waited::Failed(e.to_string()),
    }
}

/// Before Huddle stops: its notification that listens for a press leaves the screen, since nothing would answer a
/// press on it any more (the page is opened by Huddle). Its notify-send is stopped, and the notification closed by its
/// id where the bus can be asked (busctl); where it cannot, it goes when it expires.
pub(super) fn close_waiting() {
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let pid = {
            let mut w = WAITER.lock().unwrap();
            let pid = w.1;
            w.0 += 1;
            w.1 = 0;
            pid
        };
        if pid == 0 {
            return;
        }
        // SAFETY: a plain signal to a process this daemon started.
        unsafe { libc::kill(pid as i32, libc::SIGTERM) };
        let id_file = crate::paths::home().join("notify-id");
        let Some(id) = std::fs::read_to_string(id_file).ok().and_then(|s| s.trim().parse::<u32>().ok()) else { return };
        let Some(busctl) = super::ask::asker_bin("busctl", &["/usr/bin/busctl", "/run/current-system/sw/bin/busctl"])
        else {
            return;
        };
        let mut cmd = crate::util::no_window(Command::new(busctl));
        if let Some(bus) = std::env::var_os("DBUS_SESSION_BUS_ADDRESS") {
            cmd.env("DBUS_SESSION_BUS_ADDRESS", bus);
        }
        let id = id.to_string();
        cmd.args(["--user", "--timeout=1", "call", "org.freedesktop.Notifications", "/org/freedesktop/Notifications"])
            .args(["org.freedesktop.Notifications", "CloseNotification", "u", id.as_str()])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        if let Ok(mut child) = cmd.spawn() {
            let until = Instant::now() + Duration::from_secs(1);
            while matches!(child.try_wait(), Ok(None)) && Instant::now() < until {
                std::thread::sleep(Duration::from_millis(5));
            }
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

/// A daemon started outside the desktop session may lack the session bus's address; without a bus, no desktop.
#[cfg(all(unix, not(target_os = "macos")))]
pub(super) fn notify_send() -> Option<Command> {
    notify_send_at(agent::find_bin("notify-send")?)
}

#[cfg(all(unix, not(target_os = "macos")))]
pub(super) fn notify_send_at(bin: std::path::PathBuf) -> Option<Command> {
    let mut cmd = crate::util::no_window(Command::new(bin));
    let bus = match std::env::var_os("DBUS_SESSION_BUS_ADDRESS") {
        Some(bus) => bus,
        None => {
            let bus = format!("/run/user/{}/bus", unsafe { libc::getuid() });
            if !std::path::Path::new(&bus).exists() {
                return None;
            }
            format!("unix:path={bus}").into()
        }
    };
    // Linger keeps a user bus up with nobody at the screen (a server, a box reached over SSH): only a notification
    // server on it makes a desktop, running or one the bus starts on demand.
    if !notifications_on(&bus) {
        return None;
    }
    cmd.env("DBUS_SESSION_BUS_ADDRESS", bus);
    Some(cmd)
}

/// Whether the bus at `bus` has a notification server: one running, or one it starts on demand (dunst, mako, MATE's).
/// Only a clear no counts: without busctl, or on a bus it can't reach, notify-send finds out. It's asked under the
/// daemon's lock, so a bus that hangs gets a second in all (`--timeout` doesn't cover connecting).
#[cfg(all(unix, not(target_os = "macos")))]
fn notifications_on(bus: &std::ffi::OsStr) -> bool {
    const NAME: &str = "org.freedesktop.Notifications";
    let Some(busctl) = super::ask::asker_bin("busctl", &["/usr/bin/busctl", "/run/current-system/sw/bin/busctl"])
    else {
        return true;
    };
    let call = |args: &[&str]| {
        crate::util::no_window(Command::new(&busctl))
            .env("DBUS_SESSION_BUS_ADDRESS", bus)
            .args(["--user", "--timeout=1", "call", "org.freedesktop.DBus", "/org/freedesktop/DBus"])
            .arg("org.freedesktop.DBus")
            .args(args)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .ok()
    };
    let calls = [call(&["NameHasOwner", "s", NAME]), call(&["ListActivatableNames"])];
    let until = Instant::now() + Duration::from_secs(1);
    let [owned, activatable] = calls.map(|child| {
        let mut child = child?;
        while matches!(child.try_wait(), Ok(None)) && Instant::now() < until {
            std::thread::sleep(Duration::from_millis(2));
        }
        let _ = child.kill();
        child.wait_with_output().ok().filter(|o| o.status.success()).map(|o| o.stdout)
    });
    // `as 2 "org.freedesktop.DBus" "org.freedesktop.Notifications"`
    let quoted = format!("\"{NAME}\"");
    let unowned = owned.is_some_and(|o| o.trim_ascii() == b"b false");
    let unlisted = activatable.is_some_and(|o| !o.windows(quoted.len()).any(|w| w == quoted.as_bytes()));
    !(unowned && unlisted)
}

/// Most notification servers read markup.
#[cfg(all(unix, not(target_os = "macos")))]
pub(crate) fn markup(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}

#[cfg(windows)]
fn command(title: &str, body: &str) -> Option<Command> {
    const TOAST: &str = "$ErrorActionPreference = 'Stop'
$n = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
$x = $n::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)
$t = $x.GetElementsByTagName('text')
$t.Item(0).AppendChild($x.CreateTextNode($env:TINCAN_TITLE)) > $null
$t.Item(1).AppendChild($x.CreateTextNode($env:TINCAN_BODY)) > $null
$app = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'
$n::CreateToastNotifier($app).Show([Windows.UI.Notifications.ToastNotification]::new($x))";
    let mut cmd = powershell(TOAST)?;
    cmd.env("TINCAN_TITLE", title).env("TINCAN_BODY", body);
    Some(cmd)
}

#[cfg(windows)]
pub(super) fn powershell(script: &str) -> Option<Command> {
    Some(powershell_at(agent::find_bin("powershell")?, script))
}

#[cfg(windows)]
pub(super) fn powershell_at(bin: std::path::PathBuf, script: &str) -> Command {
    // No console flashing up next to the notification.
    let mut cmd = crate::util::no_window(Command::new(bin));
    cmd.args(["-NoProfile", "-NonInteractive", "-Command", script]);
    cmd
}

#[cfg(all(test, unix, not(target_os = "macos")))]
mod tests {
    use super::*;
    use std::io::BufRead;

    /// A private session bus whose only service directory is `services`, so what the host has installed doesn't count.
    fn bus(services: &[&str]) -> Option<(std::process::Child, String, std::path::PathBuf)> {
        let daemon = agent::find_bin("dbus-daemon").filter(|_| agent::find_bin("busctl").is_some())?;
        let dir = std::env::temp_dir().join(format!("huddle-bus-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(dir.join("services")).unwrap();
        for name in services {
            let service = format!("[D-BUS Service]\nName={name}\nExec=/nonexistent\n");
            std::fs::write(dir.join("services").join(format!("{name}.service")), service).unwrap();
        }
        let config = format!(
            r#"<!DOCTYPE busconfig PUBLIC "-//freedesktop//DTD D-Bus Bus Configuration 1.0//EN"
 "http://www.freedesktop.org/standards/dbus/1.0/busconfig.dtd">
<busconfig>
  <type>session</type>
  <listen>unix:tmpdir={tmp}</listen>
  <servicedir>{tmp}/services</servicedir>
  <policy context="default"><allow send_destination="*" eavesdrop="true"/><allow eavesdrop="true"/><allow own="*"/></policy>
</busconfig>"#,
            tmp = dir.display()
        );
        std::fs::write(dir.join("bus.conf"), config).unwrap();
        let mut bus = Command::new(daemon)
            .arg(format!("--config-file={}", dir.join("bus.conf").display()))
            .args(["--nofork", "--print-address"])
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        let mut address = String::new();
        std::io::BufReader::new(bus.stdout.take().unwrap()).read_line(&mut address).unwrap();
        Some((bus, address.trim().to_string(), dir))
    }

    fn notifications_on_bus(services: &[&str]) -> Option<bool> {
        let (mut bus, address, dir) = bus(services)?;
        let on = notifications_on(address.as_ref());
        bus.kill().unwrap();
        bus.wait().unwrap();
        std::fs::remove_dir_all(dir).unwrap();
        Some(on)
    }

    #[test]
    fn a_bus_without_a_notification_server_is_no_desktop() {
        let Some(on) = notifications_on_bus(&["org.example.Other"]) else { return };
        assert!(!on);
        // A bus it can't reach is left to notify-send.
        assert!(notifications_on("unix:path=/nonexistent".as_ref()));
    }

    #[test]
    fn a_notification_server_the_bus_starts_on_demand_is_a_desktop() {
        let Some(on) = notifications_on_bus(&["org.freedesktop.Notifications"]) else { return };
        assert!(on);
    }

    #[test]
    fn what_a_sender_reads_follows_the_messages_project_and_tells_no_other_choice() {
        use crate::config::ProjectNotify;
        let mut cfg = NotifyConfig::default();
        let names = |l: &[&str]| l.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        let about = |of: &[&str], shared: &[&str]| About { of: names(of), shared: names(shared) };
        let noon = 12 * 60;
        assert!(!about(&["api"], &["api"]).kept_off(&cfg, noon));
        cfg.projects.insert("web".into(), ProjectNotify { mute: true, ..Default::default() });
        // A project the sender is not in says nothing of itself; the person's own message is of its project alone.
        assert!(!about(&["api"], &["api"]).kept_off(&cfg, noon));
        assert!(!about(&["api"], &[]).kept_off(&cfg, noon));
        assert!(about(&["web"], &[]).kept_off(&cfg, noon));
        // Of two projects, one lets it on the screen.
        assert!(!about(&["api", "web"], &[]).kept_off(&cfg, noon));
        // A sender in both reads the same in each, and to the person themselves.
        for of in [&["api"][..], &["web"], &[]] {
            assert!(about(of, &["api", "web"]).kept_off(&cfg, noon), "{of:?}");
        }
        // Quiet hours hold only while they do; asks kept off the screen are never said to have shown.
        let quiet = ProjectNotify { quiet_from: "22:00".into(), quiet_to: "08:00".into(), ..Default::default() };
        cfg.projects.insert("web".into(), quiet);
        assert!(!about(&["web"], &["web"]).kept_off(&cfg, noon));
        assert!(about(&["web"], &["web"]).kept_off(&cfg, 23 * 60));
        cfg.projects.insert("web".into(), ProjectNotify { asks: false, ..Default::default() });
        assert!(about(&["web"], &["web"]).kept_off(&cfg, noon));
    }
}
