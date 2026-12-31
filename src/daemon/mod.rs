//! The per-machine daemon: knows the live sessions here, talks to teammates' daemons, routes messages, keeps
//! mailboxes. Split by concern: `sessions` (who is running here), `directory` (who is where, and resolving
//! addresses), `mail` (sending, receiving, delivering), `teamops` (membership and the network).

mod activity;
mod antigravity;
mod approvals;
mod approve;
mod approver;
mod ask;
mod askperson;
mod away;
mod band;
mod bandcmds;
mod boxes;
mod confirm;
mod decide;
mod fine;
mod guestdecide;
mod longer;
pub(crate) use confirm::window_check;
mod diagnostics;
mod directory;
mod drive;
mod elsewhere;
mod foryou;
mod gate;
mod grants;
mod history;
mod intent;
mod invited;
mod joined;
mod leave;
mod live;
mod live_claude;
mod live_codex;
mod mail;
mod notify;
mod ownrelay;
mod passkeys;
mod reach;
mod reason;
mod record;
#[cfg(test)]
pub(crate) use drive::fixture as drive_fixture;
#[cfg(test)]
pub(crate) use record::fixture as record_fixture;
mod point;
mod sessions;
mod statusline;
mod suggest;
mod tasks;
mod teamops;
mod together;
mod together_sock;
mod verify;
mod watchfull;
mod web;
mod wheel;
mod write;
mod writing;
#[cfg(unix)]
pub(crate) use web::kept_listener;

// For the message an app entry shows when the page cannot open (`crate::open`), and the Start menu shortcut.
#[cfg(target_os = "macos")]
pub(crate) use confirm::OSASCRIPT;
#[cfg(windows)]
pub(crate) use confirm::POWERSHELL;
pub(crate) use confirm::helper_env;
#[cfg(all(unix, not(target_os = "macos")))]
pub(crate) use confirm::window_program;
#[cfg(all(unix, not(target_os = "macos")))]
pub(crate) use notify::markup;

use crate::locks::Mutex;
use crate::{
    config::Config,
    git::{self, GitInfo},
    ipc,
    net::Net,
    paths,
    proto::*,
    store::Store,
    team::TeamState,
    util,
};
use anyhow::{Result, anyhow};
use iroh::SecretKey;
use serde_json::{Value, json};
use std::{
    collections::{HashMap, HashSet, VecDeque},
    sync::{Arc, RwLock},
    time::{Duration, Instant},
};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    sync::{Notify, mpsc},
};

const GIT_TTL: Duration = Duration::from_secs(30);
/// How often the daemon looks whether its home folder is still there (a choice).
const HOME_CHECK: Duration = Duration::from_secs(5);
const MAX_WAIT: u64 = 600;

/// Runs the daemon. Only one runs per state folder (`HUDDLE_HOME`): a second one exits, or with `service` waits its turn.
/// Whether the service manager started this daemon (`daemon --service`): then nothing it does for its page may stop the
/// service, which would stop it.
static AS_SERVICE: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// What `setup` may do to this daemon when the page changes the login service.
pub(crate) fn running() -> crate::setup::Running {
    crate::setup::Running::Keep { service: AS_SERVICE.load(std::sync::atomic::Ordering::Relaxed) }
}

pub async fn run(service: bool, after: bool) -> Result<()> {
    diagnostics::remember_program();
    AS_SERVICE.store(service, std::sync::atomic::Ordering::Relaxed);
    // Windows runs what starts at logon in a console window of its own: carry on in a hidden process instead.
    #[cfg(windows)]
    if service && std::io::IsTerminal::is_terminal(&std::io::stderr()) {
        crate::client::start_daemon(true)?;
        return Ok(());
    }
    paths::ensure_home()?;
    let lock = if after {
        next_lock().await?
    } else {
        tokio::task::spawn_blocking(move || util::lock(&paths::lock(), service)).await??
    };
    let Some(_lock) = lock else {
        log("another daemon is already running");
        return Ok(());
    };
    let _ = std::fs::remove_file(paths::stopped_by_hand());
    let mut listener = ipc::Listener::bind()?;
    let daemon = Arc::new(Daemon::open()?);
    // Pages the daemon before this one handed over come back first, before anything slower.
    daemon.web_take_over(after).await;
    if daemon.cfg().debug_log {
        daemon.known_to_debug_log(daemon.team_state().as_ref());
        match crate::debuglog::start() {
            Ok(()) => log(&format!("debug log on: {}", crate::debuglog::path().display())),
            Err(e) => log(&format!("debug log not started: {e}")),
        }
    }
    log(&format!("listening on {} as {}@{}", paths::socket().display(), daemon.person, daemon.machine));
    daemon.activity_prune();
    daemon.grants_prune();
    // Outside a team (left while this daemon was down, say), teammates' events go.
    daemon.activity_rescope();
    daemon.grants_rescope();
    if daemon.team_state().is_some() {
        daemon.in_a_team();
    }
    if daemon.team_state().is_some()
        && let Err(e) = daemon.start_net().await
    {
        log(&format!("network not started: {e:#}"));
    }
    // Invitations into live sessions of the daemon before this one end with them.
    daemon.invited_sweep();
    // Normally the service's daemon; a daemon started some other way stands in for it while it runs.
    if daemon.cfg().tray() && (service || crate::setup::service_installed()) {
        tokio::spawn(tray());
    }
    if daemon.cfg().reason {
        tokio::spawn(daemon.clone().reason_loop());
    }
    util::watch_stalls();
    tokio::spawn(daemon.clone().grants_loop());
    tokio::spawn(daemon.clone().approvals_loop());
    tokio::spawn(daemon.clone().settings_loop());
    tokio::spawn(daemon.clone().joined_loop());
    tokio::spawn(daemon.clone().history_prune_loop());
    web::forget_drafts_file();
    tokio::spawn(daemon.clone().home_loop());
    tokio::spawn(daemon.clone().relay_loop());
    tokio::spawn(daemon.clone().passkey_loop());
    tokio::spawn(daemon.clone().writing_loop());
    tokio::spawn(daemon.clone().web_keep_open());
    tokio::spawn(daemon.clone().foryou_loop());
    tokio::spawn(daemon.clone().together_loop());
    tokio::spawn(daemon.clone().together_serve());
    // An updated Huddle writes its Claude Code add-on again (`setup::claude_addon`).
    tokio::task::spawn_blocking(|| crate::setup::claude_addon::refresh().inspect(|l| log(l)));
    loop {
        let stream = listener.accept().await?;
        tokio::spawn(daemon.clone().serve(stream));
    }
}

/// How long the daemon a restart starts waits for the one before it to let go (a choice).
const NEXT_WAIT: Duration = Duration::from_secs(30);

/// The lock, for the daemon a restart started (`daemon --after`): once the one before it has gone. `None`, and it
/// exits, when another daemon got it first (an agent's hook or a command found none running and started one): at once,
/// because this one holds the page's listening socket, and the other needs its port for the open pages to come back.
/// `None` too when the one before it has not gone in `NEXT_WAIT`.
async fn next_lock() -> Result<Option<util::Lock>> {
    let until = Instant::now() + NEXT_WAIT;
    let before = paths::env_var_os("AFTER").and_then(|p| p.to_str()?.parse::<u32>().ok());
    loop {
        if let Some(l) = tokio::task::spawn_blocking(|| util::lock(&paths::lock(), false)).await?? {
            return Ok(Some(l));
        }
        let other = before.is_some() && crate::client::running_daemon().is_some_and(|p| Some(p) != before);
        if other || Instant::now() >= until {
            return Ok(None);
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
}

/// Who starts the daemon that follows this one at a restart.
#[derive(Debug, PartialEq)]
enum Next {
    /// The service manager, which started this one; or, with no page open, whoever needs one next.
    Itself,
    /// This one, as the logon entry does (Windows).
    LogonEntry,
    /// The service manager, asked by this one, which is not its own: the service may not be running.
    Service,
    /// This one, with `daemon --after`.
    Own,
}

/// `installed`: the login service is; `as_service`: it started this daemon; `page`: an open page waits for the next.
fn next_after(windows: bool, installed: bool, as_service: bool, page: bool) -> Next {
    match (installed, page) {
        // Windows has no service manager to bring us back: start the one that takes over once we're gone.
        (true, _) if windows => Next::LogonEntry,
        (true, true) if !as_service => Next::Service,
        (false, true) => Next::Own,
        _ => Next::Itself,
    }
}

/// Keeps the menu bar icon up while we run. It exits 0 when the user hides it, and on its own when we exit.
async fn tray() {
    let Ok(exe) = util::current_exe() else { return };
    for _ in 0..5 {
        match util::no_window(tokio::process::Command::new(&exe))
            .arg("tray")
            .stdin(std::process::Stdio::null())
            .status()
            .await
        {
            Ok(st) if st.success() => return,
            Ok(st) => log(&format!("menu bar icon exited ({st}); restarting it")),
            Err(e) => return log(&format!("menu bar icon not started: {e}")),
        }
        tokio::time::sleep(Duration::from_secs(5)).await;
    }
}

/// The answer to a request this daemon can't read (from a newer client, say): under its id when that much reads, so
/// the caller gets it rather than waiting.
fn bad_request(line: &str, e: serde_json::Error) -> Reply {
    let id = serde_json::from_str::<Value>(line).ok().and_then(|v| v.get("id")?.as_u64()).unwrap_or(0);
    Reply::err(id, anyhow!("bad request: {e}"))
}

fn log(msg: &str) {
    eprintln!("[{}] {msg}", util::now_ms());
}

/// The config the daemon reads. Most of it is read where it is used, so a setting the page changes takes effect at
/// the next use once the new config is swapped in; what is read only at start (the network, the debug log, the menu
/// bar icon) takes a restart (see `web/computer.rs`).
pub(super) struct Cfg(RwLock<Arc<Config>>);

impl Cfg {
    fn new(c: Config) -> Self {
        Cfg(RwLock::new(Arc::new(c)))
    }

    /// For tests that set the config up before the daemon runs.
    #[cfg(test)]
    pub(super) fn get_mut(&mut self) -> &mut Config {
        Arc::make_mut(self.0.get_mut().unwrap())
    }
}

/// The name of this machine, or of its person: set at start, and as this daemon goes into a team under another name
/// without starting again (`teamops::go_in`). Read as text. The few names one daemon ever goes by are never freed, so
/// that reading one takes no lock and copies nothing.
struct Name(RwLock<&'static str>);

impl Name {
    fn new(n: String) -> Self {
        Name(RwLock::new(Box::leak(n.into_boxed_str())))
    }

    fn set(&self, n: &str) {
        if self.get() != n {
            *self.0.write().unwrap() = Box::leak(n.to_string().into_boxed_str());
        }
    }

    fn get(&self) -> &'static str {
        *self.0.read().unwrap()
    }

    fn as_str(&self) -> &'static str {
        self.get()
    }

    /// The name as text of one's own.
    fn clone(&self) -> String {
        self.get().to_string()
    }
}

impl std::ops::Deref for Name {
    type Target = str;
    fn deref(&self) -> &str {
        self.get()
    }
}

impl std::fmt::Display for Name {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.pad(self.get())
    }
}

impl std::fmt::Debug for Name {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{:?}", self.get())
    }
}

impl serde::Serialize for Name {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(self.get())
    }
}

impl PartialEq<Name> for String {
    fn eq(&self, o: &Name) -> bool {
        self.as_str() == o.get()
    }
}

impl PartialEq<Name> for str {
    fn eq(&self, o: &Name) -> bool {
        self == o.get()
    }
}

impl PartialEq<Name> for &str {
    fn eq(&self, o: &Name) -> bool {
        *self == o.get()
    }
}

impl PartialEq<str> for Name {
    fn eq(&self, o: &str) -> bool {
        self.get() == o
    }
}

impl PartialEq<&str> for Name {
    fn eq(&self, o: &&str) -> bool {
        self.get() == *o
    }
}

impl PartialEq<String> for Name {
    fn eq(&self, o: &String) -> bool {
        self.get() == o.as_str()
    }
}

pub struct Daemon {
    usage: crate::usage::Usage,
    person: Name,
    machine: Name,
    /// Whether this daemon has been in a team since it started: it goes into one without starting again only if not
    /// (see `teamops::go_in`).
    was_in_team: std::sync::atomic::AtomicBool,
    /// config.toml as read at start, swapped whole when the page changes a setting that applies at once (`cfg()`).
    cfg: Cfg,
    key: SecretKey,
    inner: Mutex<Inner>,
    /// Woken on every new message, for `Inbox` long-polls.
    arrived: Notify,
    /// Woken on every event the activity log keeps, for `huddle watch`.
    activity_arrived: Notify,
    /// Held while this machine's new events are taken from `Inner::activity_out` and passed on, so they go in order.
    activity_order: Mutex<()>,
    git_cache: Mutex<HashMap<String, (Instant, GitInfo)>>,
    net: RwLock<Option<Arc<Net>>>,
    /// Held while the network starts, stops or is swapped, and while an invite is made: one at a time, so two networks
    /// never run on this machine's key, and an invite isn't made on one that is going away.
    net_lock: tokio::sync::Mutex<()>,
    /// Recent message times per sender, for the rate limit.
    rate: Mutex<HashMap<String, VecDeque<Instant>>>,
    /// Invitations into live sessions made here (`invited`).
    invited: invited::Invited,
    /// What is for this machine's person, and what their screen was told (see `foryou`). A leaf lock.
    foryou: Mutex<foryou::ForYou>,
    /// Woken when what is for the person changed, for the pages' streams.
    foryou_changed: Notify,
    /// Woken when something may be for the person: it is looked at again at once.
    foryou_poke: Notify,
    /// Each session's `ask_user` question that is up, with its answer once there is one.
    asks: Mutex<HashMap<String, ask::Asking>>,
    /// Until this deadline, sessions that were live before startup get time to register again.
    startup_grace_ends: Instant,
    /// Whether the log says presence names only some of the names kept here.
    capped: std::sync::atomic::AtomicBool,
    /// Until when Reason sessions are listed without `--fields`, which the installed `reason` refused.
    plain_until: Mutex<Option<Instant>>,
    /// Confirmation windows started here (see `confirm`).
    confirms: Mutex<confirm::Confirms>,
    /// Woken when a confirmation window has an outcome.
    confirm_done: Notify,
    /// How many times a window was answered or closed: a page told of two things at once misses none.
    confirm_moves: std::sync::atomic::AtomicU64,
    /// Watch-full state, in memory only (see `watchfull`).
    full: Mutex<watchfull::Full>,
    /// Approval requests both ways, in memory (see `approvals` and `approver`). Taken before `inner`, never after.
    approvals: Mutex<approvals::Approvals>,
    /// The approval gate's policies and state, folded from the approval record (see `gate`).
    gate: Mutex<gate::GateState>,
    /// The handed way's asks in flight (see `approve`). A leaf lock.
    approve: Mutex<approve::State>,
    /// The settings watch (see `record`). Taken before `inner`, never after.
    watch: Mutex<record::Watch>,
    /// Joined sessions, both sides, in memory only (see `joined`). Never held while `inner` is taken.
    joined: Mutex<joined::State>,
    /// The wheel of live sessions, both sides, in memory only (see `wheel`). Taken last: no other lock is taken while it is held.
    wheel: Mutex<wheel::State>,
    /// Woken on every joined-session row, for `JoinedSince` long-polls.
    joined_changed: Notify,
    /// Woken when a hosted session's hooks say it is idle, for direct releases (`drive`).
    drive_idle: Notify,
    /// Live sessions, both sides (see `live`). Never held while `joined` or `inner` is taken.
    live: Mutex<live::State>,
    /// What this machine keeps of its person's sessions for the page (see `history`). Its lock is a leaf.
    hist: history::Keeper,
    /// Woken on every live-session event, for `LiveSince` long-polls.
    live_changed: Notify,
    /// Host side: the final answer sent for each guest input, by its id, with when (see `send_joined`). A leaf lock.
    receipts_sent: Mutex<HashMap<String, (i64, String, String)>>,
    /// Working together: knocks, looking, marks (see `together`). A leaf lock.
    together: Mutex<together::State>,
    /// Agents' questions to people, both ways, in memory only (see `askperson`). A leaf lock.
    askp: Mutex<askperson::State>,
    /// Tasks: what changed, for the page and agents that wait (see `tasks`). A leaf lock.
    tasks: Mutex<tasks::State>,
    /// A guest's word about a request that waits for the host, both ways, in memory only (see `fine`). A leaf lock.
    fine: Mutex<fine::State>,
    longer: Mutex<longer::State>,
    /// Decisions guests sent to live sessions hosted here, by computer, for a bound (see `guestdecide`). A leaf lock.
    gdecide: Mutex<guestdecide::State>,
    /// Woken when the strip may have changed, for the streams that carry it.
    together_changed: Notify,
    /// Counts rights given, taken back or dropped here, so that an open page reads them at once (`web_stream`).
    rights_moved: std::sync::atomic::AtomicU64,
    /// The page's web server, its launches and its pages (see `web`). A leaf lock.
    web: Mutex<web::Web>,
    /// Pointing at a line, following a person's view (see `point`). A leaf lock.
    point: Mutex<point::State>,
    /// Writing together: the boxes shown in live sessions, in memory only (see `writing`). A leaf lock.
    writing: Mutex<writing::State>,
    /// The last hook event of each agent since this daemon started, for `huddle doctor` (see `diagnostics`).
    hooks_seen: Mutex<HashMap<String, HookSeen>>,
    /// The sessions whose hooks reached this daemon since it started, by key: whether the last one said its folder is
    /// off. For `huddle statusline` (see `statusline`).
    heard: Mutex<HashMap<String, bool>>,
    /// The team's relay on this computer, and sending the team's member list to its relay (see `ownrelay`).
    own_relay: ownrelay::Own,
    /// Passkey confirmations started here, and nonces used here as a checker (see `passkeys`). Leaf locks.
    passkeys: passkeys::State,
    /// `machine.key` holds `key` (see `load_key`).
    key_kept: std::sync::atomic::AtomicBool,
    /// A test's Claude Code directory, for the messaging socket of a hosted session.
    #[cfg(test)]
    fake_claude_dir: Mutex<Option<std::path::PathBuf>>,
    /// A test's stand-in for the network, for joined-session frames.
    #[cfg(test)]
    fake_joined: Mutex<Option<watchfull::FakeNet>>,
    /// A test's stand-in for how long the gate waits for an answer.
    #[cfg(test)]
    fake_gate_wait: Mutex<Option<Duration>>,
    /// A test's stand-in for the network, for watch-full frames.
    #[cfg(test)]
    fake_content: Mutex<Option<watchfull::FakeNet>>,
    /// Agent CLIs a test runs in place of the ones on this machine.
    #[cfg(test)]
    fake_bins: Mutex<HashMap<&'static str, std::path::PathBuf>>,
    /// A test's stand-in for the person answering a confirmation window.
    #[cfg(test)]
    fake_dialog: Mutex<Option<confirm::FakeDialog>>,
    /// A test's answer to whether a confirmation window can be shown here.
    #[cfg(test)]
    fake_ready: Mutex<Option<Result<(), String>>>,
}

struct Inner {
    store: Store,
    live: HashMap<String, Live>,
    /// During startup, only a conversation seen live by this daemon can be known to have left.
    seen_since_start: HashSet<String>,
    conns: HashMap<u64, mpsc::UnboundedSender<String>>,
    antigravity_conn: Option<u64>,
    next_conn: u64,
    team: Option<TeamState>,
    /// Messages handed to a push channel or a hook and not yet confirmed; hidden from inbox and hooks meanwhile.
    in_flight: HashMap<String, Instant>,
    /// Sessions waiting in `check_inbox` right now (they get new mail there instead of a push).
    polling: HashMap<String, usize>,
    /// Recent agent-to-agent message times per (from, to), for the loop guard.
    pairs: HashMap<(String, String), VecDeque<Instant>>,
    /// When the inbox folder was last swept of files no longer kept (ms).
    swept: i64,
    /// Teammates' files taken in the last hour, for the quota.
    quota: crate::files::Quota,
    /// Sessions whose hooks say they are in a folder that is off: whether each is mid-turn, and when it last said.
    off: HashMap<String, (bool, i64)>,
    /// Codex sessions whose wake mail waits for a hook of the turn they are in, watched for that turn ending first.
    codex_watch: HashSet<String>,
    /// Codex sessions whose last `codex queue` failed: while they are offline, their mail waits for their hooks, until
    /// their next SessionStart or a `codex queue` that works.
    codex_failed: HashSet<String>,
    /// Events of this machine's sessions logged and not yet passed on to teammates' machines (see
    /// `Daemon::flush_activity`): sent once the lock is let go.
    activity_out: Vec<crate::activity::Event>,
    /// What this machine's sessions hold, by session key (`intent.rs`): files they edit, and what they said they are
    /// about to edit. Kept in memory only: a restart forgets it, and the next edit holds its file again.
    intents: HashMap<String, Vec<crate::proto::Intent>>,
    /// Which session here was told of which teammate's session's held path (session key, their address, the path
    /// folded), until that hold's end: told once while it lasts.
    intent_told: HashMap<(String, String, String), i64>,
}

/// A session running on this machine.
struct Live {
    through_reason: Option<bool>,
    reg: SessionReg,
    name: String,
    /// The client connection (`huddle mcp`) that owns it; `None` for sessions known only through hooks.
    conn: Option<u64>,
    git: GitInfo,
    doing: Option<String>,
    since: i64,
    /// From hooks: `busy`/`idle` and when it changed.
    status: Option<(String, i64)>,
    last_hook: Option<i64>,
    /// Its push channel failed (e.g. `codex queue`); stick to hooks from now on.
    push_failed: bool,
    /// The agent's transcript (from its hooks), which says what the session is doing.
    transcript: Option<std::path::PathBuf>,
    /// A push that failed is retried from this time on, after waiting this long (doubling up to 30 min).
    retry: Option<(Instant, Duration)>,
    /// Bumped to end this session's `check_inbox` wait (its client gave up on it).
    stop_gen: u64,
    /// Its MCP connection pushes into it (it registered as `push`, knowing the agent's inbox). Claude Code's only.
    mcp_push: bool,
    /// One of the person's own mailboxes: `terminal`, or a name they gave with `listen --as`. Kept for good.
    mailbox: bool,
    /// It could be reached beyond its own hooks: an MCP server connected for it or attached a call to it, a push channel
    /// delivers into it (Claude Code's inbox, `codex queue`, the opencode and pi plugins, Reason), or it is one of the
    /// person's own mailboxes. Only such a session keeps its name while offline: a run only its hooks ever saw (a
    /// one-shot or headless run without Huddle's tools) was never reachable, and won't be.
    attached: bool,
    /// The `CODEX_HOME` a Codex session's hooks run with; `None` for the default home (and other agents).
    codex_home: Option<String>,
    /// Its hooks have already said who it is on Huddle (Antigravity hooks run before every invocation).
    introduced: bool,
    /// The default name it went by before its conversation's title named it, which it was told at its start: that
    /// name is still its own (no other session takes it) and mail to it comes here. Remembered with the session
    /// (`Store::set_former`), so it stays so after a restart and while the session is offline, until it is forgotten.
    former: Option<String>,
    /// Its hooks have told it the name it goes by now, in place of `former`.
    told_renamed: bool,
}

/// This machine's key from `machine.key`; with no such file, a new key that is not written (`false` for whether it is
/// kept). Only starting or joining a team, or asking for this machine's id (`huddle endpoint`, `huddle relay key`),
/// keeps it (`keep_key`): a command run in a fresh or rebuilt state folder, or a build step that runs Huddle, leaves no
/// identity behind for a later start to take as its own, or for every copy of an image to share.
pub fn load_key() -> Result<(SecretKey, bool)> {
    key_at(&paths::home().join("machine.key"))
}

fn key_at(path: &std::path::Path) -> Result<(SecretKey, bool)> {
    if let Ok(bytes) = std::fs::read(path) {
        let arr: [u8; 32] = bytes.as_slice().try_into().map_err(|_| anyhow!("{} is corrupt", path.display()))?;
        return Ok((SecretKey::from_bytes(&arr), true));
    }
    Ok((SecretKey::generate(), false))
}

/// Writes `key` to `machine.key` unless a key is there already. A key there that is not `key` (written by an older
/// build of Huddle while this daemon ran) is an error: this daemon's identity is the one teammates may have been told.
pub(crate) fn save_key(key: &SecretKey) -> Result<()> {
    paths::ensure_home()?;
    save_key_at(&paths::home().join("machine.key"), key)
}

fn save_key_at(path: &std::path::Path, key: &SecretKey) -> Result<()> {
    use std::io::Write;
    let mut opts = std::fs::OpenOptions::new();
    opts.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut opts, 0o600);
    match opts.open(path) {
        Ok(mut f) => Ok(f.write_all(&key.to_bytes())?),
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
            if std::fs::read(path)? != key.to_bytes() {
                anyhow::bail!(
                    "{} holds another key than this daemon's: run `{} stop` and try again",
                    path.display(),
                    crate::CLI
                );
            }
            Ok(())
        }
        Err(e) => Err(e.into()),
    }
}

impl Daemon {
    /// Keeps this daemon's key in `machine.key`, once: this machine starts or joins a team, or gives its id out.
    pub(super) fn keep_key(&self) -> Result<()> {
        use std::sync::atomic::Ordering;
        if !self.key_kept.load(Ordering::SeqCst) {
            save_key(&self.key)?;
            self.key_kept.store(true, Ordering::SeqCst);
        }
        Ok(())
    }
}

impl Daemon {
    /// config.toml as this daemon reads it now.
    fn cfg(&self) -> Arc<Config> {
        self.cfg.0.read().unwrap().clone()
    }

    /// Swaps in `c`: what is read where it is used takes effect at once.
    fn cfg_swap(&self, c: Config) {
        self.inner.lock().unwrap().store.keep_mail(c.history.keep_days > 0);
        *self.cfg.0.write().unwrap() = Arc::new(c);
    }
}

impl Daemon {
    pub(crate) fn usage_transport(&self, metric: &'static str, relay: bool, rtt: u64) {
        let mut dims = crate::usage::Dimensions { locality: "remote".into(), ..Default::default() };
        if metric == "path_changed" {
            dims.transport = if relay { "relay" } else { "direct" }.into();
        }
        self.usage.count(metric, dims.clone(), 1);
        if rtt > 0 {
            dims.bucket = crate::usage::duration(rtt).into();
            self.usage.count("rtt_ms", dims, 1);
        }
    }
    fn open() -> Result<Self> {
        let cfg = Config::load();
        if let Some(warning) = cfg.warning() {
            log(&warning);
        }
        let (key, kept) = load_key()?;
        let mut daemon = Self::with(cfg, Store::open(&paths::db(), paths::inbox())?, key)?;
        daemon.key_kept.store(kept, std::sync::atomic::Ordering::SeqCst);
        // History: its own file, 0600 in a 0700 folder, and its snapshot stores. Opened even when nothing is kept, so
        // what an earlier setting kept is deleted at the first prune.
        match crate::history::History::open(&paths::history().join("history.db")) {
            Ok(h) => *daemon.hist.db.lock().unwrap() = h,
            Err(e) => log(&format!("history: kept in memory only: {e:#}")),
        }
        *daemon.hist.snaps.lock().unwrap() =
            Some(Arc::new(crate::snapshot::Snaps::new(paths::history().join("snap"), std::path::PathBuf::from("git"))));
        if let Some(note) = daemon.unused_machine_name() {
            log(&note);
        }
        daemon.usage = crate::usage::Usage::open(paths::home().join("usage.sqlite"));
        daemon.together_load();
        Ok(daemon)
    }

    /// What the log says when the config file names this machine and its team calls it something else: in a team the
    /// roster's name stands (see `with`), so the setting does nothing until this machine leaves and joins again.
    fn unused_machine_name(&self) -> Option<String> {
        let set = self.cfg().machine.as_deref().map(util::slug).filter(|n| !n.is_empty())?;
        let inner = self.inner.lock().unwrap();
        let member = inner.team.as_ref()?.member(&self.key.public())?;
        (member.machine != set).then(|| {
            format!(
                "`machine` in config.toml ({set}) is not used: this machine is in a team as {}, and a team's name for a \
                 machine stands. To change it, run `{} leave` and join again",
                member.machine,
                crate::CLI
            )
        })
    }

    fn with(cfg: Config, mut store: Store, key: SecretKey) -> Result<Self> {
        store.keep_mail(cfg.history.keep_days > 0);
        let team: Option<TeamState> =
            store.get("team")?.and_then(|s| serde_json::from_str(&s).ok()).map(TeamState::without_odd_names);
        // In a team, who we are is what the signed roster says, whatever the config file says.
        let member = team.as_ref().and_then(|t| t.member(&key.public()).cloned());
        Ok(Daemon {
            usage: Default::default(),
            person: Name::new(member.as_ref().map_or_else(|| cfg.person(), |m| m.person.clone())),
            machine: Name::new(member.map_or_else(|| util::hostname(cfg.machine.as_deref()), |m| m.machine)),
            was_in_team: std::sync::atomic::AtomicBool::new(team.is_some()),
            key,
            cfg: Cfg::new(cfg),
            inner: Mutex::new(Inner {
                store,
                live: HashMap::new(),
                seen_since_start: HashSet::new(),
                conns: HashMap::new(),
                antigravity_conn: None,
                next_conn: 0,
                team,
                in_flight: HashMap::new(),
                polling: HashMap::new(),
                pairs: HashMap::new(),
                swept: 0,
                quota: Default::default(),
                off: HashMap::new(),
                codex_watch: HashSet::new(),
                codex_failed: HashSet::new(),
                activity_out: Vec::new(),
                intents: HashMap::new(),
                intent_told: HashMap::new(),
            }),
            arrived: Notify::new(),
            activity_arrived: Notify::new(),
            activity_order: Mutex::new(()),
            git_cache: Mutex::new(HashMap::new()),
            net: RwLock::new(None),
            net_lock: tokio::sync::Mutex::new(()),
            rate: Mutex::new(HashMap::new()),
            foryou: Mutex::new(foryou::ForYou::new()),
            invited: Default::default(),
            foryou_changed: Notify::new(),
            foryou_poke: Notify::new(),
            asks: Mutex::new(HashMap::new()),
            startup_grace_ends: Instant::now() + sessions::HOOK_TTL,
            plain_until: Mutex::new(None),
            capped: Default::default(),
            confirms: Default::default(),
            confirm_done: Notify::new(),
            confirm_moves: Default::default(),
            full: Default::default(),
            approvals: Default::default(),
            approve: Default::default(),
            gate: Default::default(),
            watch: Default::default(),
            joined: Default::default(),
            wheel: Default::default(),
            joined_changed: Notify::new(),
            drive_idle: Notify::new(),
            live: Default::default(),
            hist: Default::default(),
            live_changed: Notify::new(),
            receipts_sent: Default::default(),
            together: Default::default(),
            askp: Default::default(),
            tasks: Default::default(),
            fine: Default::default(),
            longer: Default::default(),
            gdecide: Default::default(),
            together_changed: Notify::new(),
            rights_moved: Default::default(),
            web: Mutex::new(web::Web::at(paths::home().join("live"))),
            hooks_seen: Default::default(),
            heard: Default::default(),
            own_relay: Default::default(),
            passkeys: Default::default(),
            // `open` says whether it is; a test's daemon never writes one.
            point: Default::default(),
            writing: Default::default(),
            key_kept: std::sync::atomic::AtomicBool::new(true),
            #[cfg(test)]
            fake_claude_dir: Default::default(),
            #[cfg(test)]
            fake_joined: Default::default(),
            #[cfg(test)]
            fake_gate_wait: Default::default(),
            #[cfg(test)]
            fake_content: Default::default(),
            #[cfg(test)]
            fake_bins: Default::default(),
            #[cfg(test)]
            fake_dialog: Default::default(),
            #[cfg(test)]
            fake_ready: Default::default(),
        })
    }

    /// The agent's own CLI `bin` on this machine (in a test, its fake).
    fn agent_bin(&self, bin: &str) -> Option<std::path::PathBuf> {
        #[cfg(test)]
        if let Some(fake) = self.fake_bins.lock().unwrap().get(bin) {
            return Some(fake.clone());
        }
        crate::agent::find_bin(bin)
    }

    fn addr(&self, name: &str) -> String {
        format!("{}/{name}", self.person)
    }

    /// A session, as the log names it: by its address. Its key carries its agent's session id, which stays out of it.
    fn logged(&self, g: &Inner, key: &str) -> String {
        g.live.get(key).map_or_else(|| "a session that has gone".into(), |l| self.addr(&l.name))
    }

    /// What a daemon does once as it is first in a team: at start, or as it goes into one (`teamops::go_in`).
    fn in_a_team(&self) {
        self.record_start();
        self.drive_restart();
        self.live_restart();
        self.approvals_recover();
        self.gate_start();
    }

    fn net(&self) -> Option<Arc<Net>> {
        self.net.read().unwrap().clone()
    }

    /// A session here came or went: teammates hear about it right away.
    fn presence_changed(&self) {
        if let Some(net) = self.net() {
            net.presence_changed();
        }
    }

    /// Why a page opened for the program on connection `conn` only shows: the program carries an agent's markers
    /// itself (`huddle page` in an agent's shell, the MCP tool's open). Only the program itself: a test harness that
    /// starts `huddle` with a clean environment from an agent's session keeps pages that act.
    fn agent_caller(&self, conn: u64) -> Option<String> {
        let pid = self.together.lock().unwrap().peers.get(&conn).copied().flatten();
        together::agent_within(pid, 1)
    }

    async fn serve(self: Arc<Self>, stream: ipc::Accepted) {
        // The process on the other end, for acts only a person may ask for (`together::agent_ancestor`).
        #[cfg(unix)]
        let pid = stream.peer_cred().ok().and_then(|c| c.pid());
        #[cfg(not(unix))]
        let pid: Option<i32> = None;
        let (rd, mut wr) = tokio::io::split(stream);
        let (tx, mut rx) = mpsc::unbounded_channel::<String>();
        let conn = {
            let mut g = self.inner.lock().unwrap();
            g.next_conn += 1;
            let id = g.next_conn;
            g.conns.insert(id, tx.clone());
            id
        };
        self.together.lock().unwrap().peers.insert(conn, pid);
        let writer = tokio::spawn(async move {
            while let Some(mut line) = rx.recv().await {
                line.push('\n');
                if wr.write_all(line.as_bytes()).await.is_err() {
                    break;
                }
            }
        });
        let mut lines = BufReader::new(rd).lines();
        // Inbox long-polls end with their connection; anything else finishes (a half-done `leave` would not).
        let mut waits = tokio::task::JoinSet::new();
        while let Ok(Some(line)) = lines.next_line().await {
            while waits.try_join_next().is_some() {}
            let f = match serde_json::from_str::<Frame<Request>>(&line) {
                Ok(f) => f,
                Err(e) => {
                    let _ = tx.send(serde_json::to_string(&bad_request(&line, e)).expect("reply serializes"));
                    continue;
                }
            };
            let wait = matches!(
                f.body,
                Request::Inbox { .. }
                    | Request::Ask { .. }
                    | Request::AskPerson { .. }
                    | Request::ActivitySince { .. }
                    | Request::ConfirmWait { .. }
                    | Request::GateCheck(_)
                    | Request::JoinSession { .. }
                    | Request::JoinedSince { .. }
                    | Request::LiveSince { .. }
                    | Request::LiveAct { .. }
                    | Request::Strip { .. }
            );
            let (this, tx) = (self.clone(), tx.clone());
            // Each request runs on its own task: an inbox long-poll must not block the connection.
            let task = async move {
                let reply = match this.handle(conn, f.body).await {
                    Ok(v) => Reply::ok(f.id, v),
                    Err(e) => Reply::err(f.id, e),
                };
                let _ = tx.send(serde_json::to_string(&reply).expect("reply serializes"));
            };
            if wait {
                waits.spawn(task);
            } else {
                tokio::spawn(task);
            }
        }
        waits.abort_all();
        self.together.lock().unwrap().peers.remove(&conn);
        self.drop_conn(conn);
        writer.abort();
    }

    async fn handle(self: &Arc<Self>, conn: u64, req: Request) -> Result<Value> {
        let operation = match &req {
            Request::Who { .. } => Some("who"),
            Request::Send { .. } => Some("send"),
            Request::Inbox { .. } => Some("inbox"),
            Request::Ask { .. } => Some("ask"),
            _ => None,
        };
        if let Some(operation) = operation {
            self.usage.count("tool", crate::usage::Dimensions { bucket: operation.into(), ..Default::default() }, 1);
        }
        Ok(match req {
            Request::Register { session } => {
                let git = self.git(&session.cwd).await;
                json!(self.register(Some(conn), session, git)?)
            }
            Request::SetStatus { key, doing, name, reclaim } => {
                let rename = if reclaim { sessions::Rename::Explicit } else { sessions::Rename::Automatic };
                let (r, reclaimed) = self.set_status_quiet(&key, doing, name, rename)?;
                if reclaimed {
                    let mut g = self.inner.lock().unwrap();
                    // A hook may have read the mail, or the owner changed, since the rename released the lock.
                    if g.live.get(&key).is_some_and(|l| l.name == r.name) {
                        let wake: Vec<_> = g.pending(&r.address)?.into_iter().filter(|m| m.wake).collect();
                        if !wake.is_empty() {
                            self.deliver(&mut g, &key, wake, true);
                        }
                    }
                }
                json!(r)
            }
            Request::Who { me, filter, all } => json!(self.who(me, filter, all).await?),
            Request::Intend { key, paths, minutes, let_go } => {
                json!(self.intent_say(&key, paths, minutes, let_go).await?)
            }
            Request::Send { from, to, body, reply_to, wake, notify, files, purpose, idempotency_key } => {
                let dims = crate::usage::Dimensions {
                    bucket: purpose.unwrap_or_else(|| "unknown".into()),
                    ..Default::default()
                };
                self.usage.count("purpose", dims, 1);
                json!(
                    self.send_idempotent(from, &to, &body, reply_to, wake, notify, None, files, idempotency_key)
                        .await?
                )
            }
            Request::Inbox { key, wait_secs, peek } => json!(self.inbox(key, wait_secs.min(MAX_WAIT), peek).await?),
            Request::Unread { key } => json!(self.unread(&key)?),
            Request::Ask { key, question, about } => json!(self.ask(key, question, about).await?),
            Request::AskPerson { key, person, question } => json!(self.ask_person(key, person, question).await?),
            Request::Task { key, act } => self.task_act(key, act).await?,
            Request::StopWaiting { key } => {
                self.stop_waiting(&key).await;
                Value::Null
            }
            Request::Delivered { key, ids } => {
                // A direct-mode prompt handed to this session's adapter is written now (`drive`); the rest is mail.
                let ids = self.drive_answer(&key, ids, true);
                let mut g = self.inner.lock().unwrap();
                let changed = g.store.mark_read(&ids, util::now_ms())?;
                // Hosted relays acknowledge a handover to a server inbox, not agent consumption.
                let handed_to_agent = g.live.get(&key).is_some_and(|l| l.through_reason == Some(false));
                for id in &changed {
                    if handed_to_agent {
                        self.usage.stage(id, "delivered");
                    }
                }
                for id in &ids {
                    g.in_flight.remove(id);
                }
                if handed_to_agent {
                    self.gave_agent(&g, &changed)?;
                }
                if let Some(l) = g.live.get_mut(&key) {
                    l.retry = None;
                }
                drop(g);
                self.read_by_person(&changed);
                Value::Null
            }
            Request::PushFailed { key, ids } => {
                let all = ids.len();
                let ids = self.drive_answer(&key, ids, false);
                // Only a direct-mode prompt failed: the adapter's mail delivery is left as it is.
                if all == 0 || !ids.is_empty() {
                    self.push_failed(&key, &ids);
                }
                Value::Null
            }
            Request::Hook(h) => json!(self.hook(h).await?),
            Request::Attach { agent, cwd } => json!(self.attach(&agent, &cwd)?),
            Request::Linked { agent, pid } => json!(self.linked(&agent, pid)),
            Request::CreateTeam { name, person, relay, relays, proof } => {
                let relays = teamops::asked_relay(relay, relays, teamops::CHOOSE_RELAY)?;
                json!(self.create_team(&name, &person, relays, proof).await?)
            }
            Request::Join { ticket, person, proof } => json!(self.join_team(&ticket, &person, None, proof).await?),
            Request::Proof { jws } => json!(self.attach_proof(&jws)?),
            Request::Invite { me, hours } => json!(self.invite(me, hours).await?),
            Request::Team => json!(self.team_info()?),
            Request::Usage => {
                let mut report = json!(self.usage.snapshot());
                if report.is_object() {
                    report["health"] = self.diagnostics()?;
                }
                report
            }
            Request::Diagnostics => self.diagnostics()?,
            Request::Doctor { peer } => json!(self.doctor(peer).await),
            Request::DeliveryStatus { from, ids } => {
                json!(self.inner.lock().unwrap().store.delivery_status(&from, &ids)?)
            }
            Request::AntigravityAttach => json!(self.attach_antigravity(conn)?),
            Request::AntigravitySession { conversation_id } => {
                let mut g = self.inner.lock().unwrap();
                self.prune(&mut g);
                let key = format!("antigravity:{conversation_id}");
                json!(g.live.get(&key).filter(|l| l.last_hook.is_some()).map(|_| key))
            }
            Request::Link { new } => json!(self.link(new).await?),
            Request::Remove { who } => json!(self.remove_start(&who, false)?),
            Request::Leave { force } => json!(self.leave(force).await?),
            Request::SetRelay { url, relays } => {
                let relays = teamops::asked_relay(url, relays, crate::render::NO_PUBLIC_RELAY)?;
                json!(self.relay_asked(relays).await?)
            }
            Request::OwnRelay { host, port, address, anyway } => {
                json!(self.own_relay_asked(host, port, address, anyway).await?)
            }
            Request::RelayKey => {
                self.keep_key()?;
                json!(self.relay_key())
            }
            Request::Identity => {
                self.keep_key()?;
                json!(self.key.public().to_string())
            }
            Request::PageLink { join } => {
                let l = self.page_link(join).await?;
                if let Some(why) = self.agent_caller(conn) {
                    web::link_by_agent(&mut self.web.lock().unwrap(), &l.code, why);
                }
                json!(l)
            }
            Request::Projects => json!(self.projects()?),
            Request::View { since, until, session } => json!(self.view(since, until, session)?),
            Request::ViewAct { action } => json!(self.view_act(action).await?),
            Request::History { clear } => json!(self.history_info(clear).await?),
            Request::ProjectCreate { name, repos } => json!(self.project_create(&name, &repos)?),
            Request::ProjectChange { project, change } => json!(self.project_change(&project, &change)?),
            Request::VerifyCode { person } => json!(self.verify_code(&person)?),
            Request::VerifyStart { person, digest } => json!(self.verify_start(&person, &digest, false)?),
            Request::ConfirmWait { ticket, wait_secs } => json!(self.confirm_wait(&ticket, wait_secs).await?),
            // Any program running as this user can send a request: none of them records a match (see `confirm`).
            Request::VerifyConfirm { person, .. } => {
                return Err(anyhow!(
                    "this machine records a match only after the person confirms it in a window it shows: run `{} \
                     verify {person}` at this computer",
                    crate::CLI
                ));
            }
            Request::VerifyForget { person } => json!(self.verify_forget(&person)?),
            Request::GrantIssue { to, right, session, project, minutes } => {
                json!(self.grant_issue(&to, right, session, project, minutes)?)
            }
            Request::Grants { all } => json!(self.grants_list(all)?),
            Request::GrantRevoke { id, to, right, all } => json!(self.grant_revoke(id, to, right, all)?),
            Request::Mailboxes { change: None } => json!(self.boxes_list()?),
            Request::Mailboxes { change: Some(c) } => json!(self.boxes_change(c)?),
            Request::Held => json!(self.inner.lock().unwrap().store.held()?),
            Request::ActivitySince { after, since, filter, wait_secs, content, notices } => {
                // Content is asked for, and kept, only while this connection's watch runs (`drop_conn` ends it).
                if content {
                    self.content_watch(conn, true);
                }
                json!(self.activity_since_with(after, since, filter, wait_secs, content, notices).await?)
            }
            Request::HookContent { ticket, content } => {
                self.hook_content(&ticket, content)?;
                Value::Null
            }
            Request::ActivityDigest { since, until, filter } => json!(self.activity_digest(since, until, filter)?),
            Request::Find { ask } => self.search(&ask)?,
            Request::Approvals => json!(self.approvals_list()),
            Request::ApprovalOpen { id } => json!(self.open_approval(id)?),
            Request::ApprovalRefuse { id, note } => json!(self.refuse_approval(&id, &note)?),
            Request::GateCheck(c) => json!(self.gate_check(c).await?),
            Request::Host { session } => json!(self.host(conn, &session)?),
            Request::JoinSession { host, session } => json!(self.join_session(conn, &host, &session).await?),
            Request::JoinedSince { after, wait_secs } => json!(self.joined_since(after, wait_secs).await),
            Request::GuestSend { text, role } => json!(self.guest_send(&text, role)?),
            Request::Turn { code, claude_session } => json!(self.turn(&code, claude_session.as_deref())?),
            Request::Ignore { code } => json!(self.ignore(&code)?),
            Request::Pass { person, session, minutes, direct } => {
                let gate = self.pass_codex_gate(session.as_deref(), direct).await;
                json!(self.pass(&person, session.as_deref(), minutes, direct, gate, false)?)
            }
            Request::Take { session, revoke } => json!(self.take(session.as_deref(), revoke)?),
            Request::Resume { session } => json!(self.resume(session.as_deref())?),
            Request::LiveStart { session, unbound, env, program, from_now } => {
                json!(self.live_start((!unbound).then_some(conn), &session, env, program, from_now).await?)
            }
            Request::LiveSince { session, peek, after, wait_secs } => {
                json!(self.live_since((!peek).then_some(conn), session, after, wait_secs).await?)
            }
            Request::LiveAct { session, action } => json!(self.live_act(conn, session, action).await?),
            Request::LiveStatus => json!(self.live_status()),
            Request::LiveEarlier => json!(self.live_earlier_view()),
            Request::PageOpen { join } => {
                let o = self.page_open(join).await?;
                // Opened for a program an agent started (`huddle page` in its shell, the MCP tool's open): it only shows.
                if let Some(why) = self.agent_caller(conn) {
                    web::launch_by_agent(&mut self.web.lock().unwrap(), &o.file, why);
                }
                json!(o)
            }
            Request::StatusLine { agent, session_id } => json!(self.status_line(&agent, &session_id)),
            Request::Together { act } => {
                let pid = self.together.lock().unwrap().peers.get(&conn).copied().flatten();
                let person = match together::agent_ancestor(pid) {
                    Some(why) => Err(why),
                    None => Ok(()),
                };
                match serde_json::from_value::<crate::together::Act>(act) {
                    Ok(act) => self.together_act(act, person).await,
                    Err(e) => together::refused("bad_request", format!("Huddle cannot read this act: {e}")),
                }
            }
            Request::Strip { after, wait_secs } => {
                let until = tokio::time::Instant::now() + Duration::from_secs(wait_secs.min(MAX_WAIT));
                loop {
                    let woke = self.together_changed.notified();
                    tokio::pin!(woke);
                    woke.as_mut().enable();
                    if self.together_seq() > after || tokio::time::Instant::now() >= until {
                        break;
                    }
                    let _ = tokio::time::timeout_at(until, woke).await;
                }
                let s = self.together_strip();
                self.together_shown(&together::waits_in(&s));
                s
            }
            Request::AnswerWaiting { words } => {
                // An answer goes out in the person's own name: never from a program an agent started.
                let pid = self.together.lock().unwrap().peers.get(&conn).copied().flatten();
                if let Some(why) = together::agent_ancestor(pid) {
                    log(&format!("refused `huddle answer` from a program an agent started: {why}"));
                    anyhow::bail!(
                        "Huddle takes an answer in your name only from your own keys, not from a program an agent started."
                    );
                }
                json!(self.answer_waiting(words).await?)
            }
            Request::GateShow => {
                // `gate set`, `on`, `off` and `clear` ask for this once they have written the settings files.
                let this = self.clone();
                let _ = tokio::task::spawn_blocking(move || this.settings_watch()).await;
                json!(self.gate_shown())
            }
            Request::ApprovalExport { redact } => json!(self.approval_export(redact)?),
            Request::ApprovalDoctor => json!(self.approval_doctor()),
            Request::GateSet { project, rules, approvers, wait_secs } => {
                json!(self.gate_set(&project, &rules, &approvers, wait_secs)?)
            }
            Request::GateClear { project } => json!(self.gate_clear(&project)?),
            Request::GateOff => json!(self.gate_turn(false)?),
            Request::GateOn => json!(self.gate_turn(true)?),
            Request::Settle { ids, release } => json!(self.settle(&ids, release)?),
            Request::Shutdown => {
                self.stop_soon();
                Value::Null
            }
            Request::Restart => {
                let ends = self.restart_ends();
                self.restart_soon();
                json!(ends)
            }
        })
    }

    /// Exits once its home folder is gone (deleted with what it held, as a test's temporary home is): a daemon whose
    /// lock file no longer exists is one nothing can reach or stop, and it would go on calling the network.
    async fn home_loop(self: Arc<Self>) {
        loop {
            tokio::time::sleep(HOME_CHECK).await;
            if !paths::lock().exists() {
                log(&format!("{} is gone: exiting", paths::home().display()));
                self.exit_soon();
                return;
            }
        }
    }

    /// Exits shortly (after the reply goes out). The service manager, or the next client, starts a fresh
    /// daemon, which picks up changed config and team state. Each open page is handed a one-use code to come back
    /// with (see `web`), and when one is open and no service manager will start the next daemon by itself, this one
    /// sees to it (`next_after`).
    fn restart_soon(self: &Arc<Self>) {
        self.restart_then(false)
    }

    /// `restart_soon` for a change that came from the team (a new relay, this computer taken out): no person here
    /// asked for it, so no client starts the next daemon, and without a service this one does.
    fn restart_soon_from_team(self: &Arc<Self>) {
        self.restart_then(true)
    }

    fn restart_then(self: &Arc<Self>, from_team: bool) {
        let ends = self.restart_ends();
        if !ends.is_empty() {
            log(&format!("restarting, which ends: {}", ends.join(", ")));
        }
        let handed = self.web_hand_over();
        let this = self.clone();
        tokio::spawn(async move {
            if handed || !from_team {
                // The codes reach the pages' streams, and the reply that asked for the restart goes out.
                tokio::time::sleep(web::HAND_OVER_WAIT).await;
            }
            this.shut_down().await;
            let as_service = AS_SERVICE.load(std::sync::atomic::Ordering::Relaxed);
            match next_after(cfg!(windows), crate::setup::service_installed(), as_service, handed || from_team) {
                Next::Itself => {}
                Next::LogonEntry => {
                    let _ = crate::client::start_daemon(true);
                }
                Next::Service => {
                    // Already waiting for the lock, or started now to wait for it. Where it cannot be started (no
                    // session of the service manager's here, say), a daemon of our own takes over.
                    if paths::env_var_os("NO_SERVICE").is_some() || !crate::setup::start_service() {
                        let _ = crate::client::start_next_daemon();
                    }
                }
                // Started by a login service the page turned off since: the next one must not be the service's.
                Next::Own if as_service => {
                    let _ = crate::client::start_next_daemon_out_of_service();
                }
                Next::Own => {
                    let _ = crate::client::start_next_daemon();
                }
            }
            crate::debuglog::flush();
            std::process::exit(0);
        });
    }

    /// Exits shortly, as `huddle stop` asks: open pages see Huddle stop. Where the service is installed, the service
    /// manager (or on Windows, this daemon) starts the next one.
    fn stop_soon(self: &Arc<Self>) {
        // Open pages are handed over all the same: whenever Huddle starts again, they come back on their port.
        let handed = self.web_hand_over_stopping();
        let this = self.clone();
        tokio::spawn(async move {
            if handed {
                tokio::time::sleep(web::HAND_OVER_WAIT).await;
            }
            this.shut_down().await;
            #[cfg(windows)]
            if crate::setup::service_installed() {
                let _ = crate::client::start_daemon(true);
            }
            crate::debuglog::flush();
            std::process::exit(0);
        });
    }

    /// Exits shortly, starting no other daemon.
    fn exit_soon(self: &Arc<Self>) {
        let this = self.clone();
        tokio::spawn(async move {
            this.shut_down().await;
            crate::debuglog::flush();
            std::process::exit(0);
        });
    }

    /// Before an exit: guests of sessions hosted here hear why their join ends, the network closes, the socket goes.
    async fn shut_down(&self) {
        notify::close_waiting();
        self.live_shutdown();
        self.web_stop();
        self.drive_shutdown();
        tokio::time::sleep(Duration::from_millis(150)).await;
        if let Some(net) = self.net() {
            net.shutdown().await;
        }
        #[cfg(unix)]
        let _ = std::fs::remove_file(paths::socket());
    }

    async fn git(&self, cwd: &str) -> GitInfo {
        if let Some((at, info)) = self.git_cache.lock().unwrap().get(cwd)
            && at.elapsed() < GIT_TTL
        {
            return info.clone();
        }
        let dir = cwd.to_string();
        let info = tokio::task::spawn_blocking(move || git::lookup(&dir)).await.unwrap_or_default();
        self.git_cache.lock().unwrap().insert(cwd.to_string(), (Instant::now(), info.clone()));
        info
    }
}

/// A daemon on an in-memory store, outside any team, with `cfg`.
#[cfg(test)]
mod scoped;

#[cfg(test)]
fn test_daemon(cfg: Config) -> Daemon {
    let inbox = std::env::temp_dir().join(format!("huddle-inbox-{}", ulid::Ulid::generate()));
    let store = Store::open(std::path::Path::new(":memory:"), inbox).unwrap();
    Daemon::with(cfg, store, SecretKey::generate()).unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_new_key_is_kept_only_when_asked_and_never_replaces_another() {
        let dir = std::env::temp_dir().join(format!("huddle-key-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("machine.key");
        let (key, kept) = key_at(&path).unwrap();
        assert!(!kept && !path.exists(), "a key is made, and not written");
        let (again, _) = key_at(&path).unwrap();
        assert_ne!(again.public(), key.public(), "nothing was kept");
        save_key_at(&path, &key).unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(std::fs::metadata(&path).unwrap().permissions().mode() & 0o777, 0o600);
        }
        let (read, kept) = key_at(&path).unwrap();
        assert!(kept && read.public() == key.public());
        save_key_at(&path, &key).unwrap();
        let e = save_key_at(&path, &again).unwrap_err().to_string();
        assert!(e.contains("holds another key"), "{e}");
        assert_eq!(key_at(&path).unwrap().0.public(), key.public());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A daemon whose stored team has this machine in it as `machine`.
    fn in_team_as(machine: &str, cfg: Config) -> Daemon {
        let key = SecretKey::generate();
        let inbox = std::env::temp_dir().join(format!("huddle-inbox-{}", ulid::Ulid::generate()));
        let store = Store::open(std::path::Path::new(":memory:"), inbox).unwrap();
        let team = TeamState::found("acme", "alex", machine, &key);
        store.set("team", &serde_json::to_string(&team).unwrap()).unwrap();
        Daemon::with(cfg, store, key).unwrap()
    }

    fn named(machine: &str) -> Config {
        Config { machine: Some(machine.into()), ..Config::default() }
    }

    /// `util::hostname` owns the order and has its own test; this is that the daemon hands it the config's name.
    /// An open page comes back only if a daemon follows: the service manager restarts only a daemon it started.
    #[test]
    fn a_page_left_open_at_a_restart_always_gets_a_next_daemon() {
        assert_eq!(next_after(false, true, true, true), Next::Itself);
        assert_eq!(next_after(false, true, false, true), Next::Service);
        assert_eq!(next_after(false, false, false, true), Next::Own);
        // The service taken off from the page: nothing restarts the daemon it had started.
        assert_eq!(next_after(false, false, true, true), Next::Own);
        for (installed, as_service) in [(true, true), (true, false), (false, false)] {
            assert_eq!(next_after(false, installed, as_service, false), Next::Itself);
        }
        assert_eq!(next_after(true, true, false, false), Next::LogonEntry);
        assert_eq!(next_after(true, false, false, true), Next::Own);
    }

    #[test]
    fn outside_a_team_the_machine_name_is_the_configs() {
        let d = test_daemon(named("Studio Box"));
        assert_eq!(d.machine, util::hostname(Some("Studio Box")));
        // With `HUDDLE_MACHINE` set where the tests run, that name wins over both.
        if paths::env_var("MACHINE").is_err() {
            assert_eq!(d.machine, "studio-box");
        }
    }

    #[test]
    fn in_a_team_the_rosters_machine_name_stands_whatever_the_config_says() {
        assert_eq!(in_team_as("mbp", named("studio")).machine, "mbp");
        assert_eq!(in_team_as("mbp", Config::default()).machine, "mbp");
    }

    #[test]
    fn a_config_machine_name_the_team_overrides_is_noted_and_only_then() {
        let note = in_team_as("mbp", named("Studio Box")).unused_machine_name().expect("a name the team overrides");
        assert!(note.contains("(studio-box)") && note.contains("as mbp") && !note.contains('\n'), "{note}");
        // The same name (as it would be taken: slugged), no name, or no team: nothing to say.
        assert_eq!(in_team_as("mbp", named("MBP")).unused_machine_name(), None);
        assert_eq!(in_team_as("mbp", named("!!!")).unused_machine_name(), None);
        assert_eq!(in_team_as("mbp", Config::default()).unused_machine_name(), None);
        assert_eq!(test_daemon(named("studio")).unused_machine_name(), None);
    }

    #[test]
    fn a_request_this_daemon_cant_read_is_answered_under_its_id() {
        let line = r#"{"id":42,"op":"something_newer","key":"x"}"#;
        let e = serde_json::from_str::<super::Frame<super::Request>>(line).unwrap_err();
        let r = super::bad_request(line, e);
        assert_eq!((r.id, r.ok), (42, false));
        assert!(r.error.unwrap().starts_with("bad request:"));
        let e = serde_json::from_str::<super::Frame<super::Request>>("not json").unwrap_err();
        assert_eq!(super::bad_request("not json", e).id, 0);
    }
}
