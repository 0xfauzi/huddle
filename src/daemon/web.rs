//! The page's web server (see DESIGN.md, "The web server" and "The page"): one per daemon, on `127.0.0.1` and a port
//! the system picks, started when `huddle page` (or the MCP tool's `open`) asks for a launch and stopped once no page
//! and no launch is left. It serves this person's page, and only to programs on this computer.
//!
//! - **Launch.** `page_open` writes a launch file (mode 600, folder 700) holding a 128-bit launch code and a form that
//!   posts it to `/claim`. A code is good once, for 60 s (a choice), and the file is deleted when it is claimed.
//! - **Token.** The answer to a claim is the page, with a 128-bit page token in a data block of its own and nowhere
//!   else: not in the address (which stays `/claim`), not in a cookie, not in storage. Every later request carries it
//!   in `X-Huddle-Token`. The page's stylesheet, script and fonts are fetched under a separate per-page key in the path
//!   (`/a/KEY/...`), which opens nothing but those public files.
//! - **Checks on every request**: the exact `Host`, no `OPTIONS`, origin-form targets only, `Sec-Fetch-Site` (when the
//!   browser sends it) `same-origin` for everything but `/claim`, an exact `Origin` on every `POST`, `Content-Type:
//!   application/json`, body and header sizes, and the token. A failed check is an empty 403 (or 404, 405, 413).
//! - **Every response** carries a strict Content-Security-Policy and the other headers listed in `secure`.
//!
//! - **From another computer** (a remote workspace: see `crate::workspace` and DESIGN.md, "Remote workspaces"): a
//!   browser elsewhere reaches the page through a forwarded port (SSH, an editor) or a provider's proxy. The server then
//!   also answers to `localhost` and `[::1]` and to `127.0.0.1` on any port (what a forward shows), and to one
//!   configured outside address (`[web] origin`), always with the Origin of the address the request came in on. Every
//!   way but the server's own address must also say `Sec-Fetch-Site: same-origin`, as a rewriting proxy can make a
//!   request of another site arrive with this page's Origin. `GET /` answers a launch page with no secret: it takes the
//!   code from the address's fragment (`/#c=CODE`, never sent to a server) or from a box, and claims the page from this
//!   origin. Such a code is good for `LINK_MS`. With `[web] port` the server runs while the daemon does, on that port.
//!
//! Each page token is a connection of the daemon's own (`conn`), so a page is a view of each live session hosted here
//! as a terminal view is, binds through the same window, and its join ends with it (`drop_conn`).
//!
//! - **Restart.** Starting or joining a team, leaving one, a new relay and `huddle stop` restart the daemon. Before it
//!   exits, it hands each open page a one-use reconnect code (128 bits) and a 128-bit answer, on that page's event
//!   stream (and in the reply to the page that asked for the restart), and writes a hand-over file (mode 600, folder
//!   700) with the port, each code's hash (never the code), its answer and the page's static key. The next daemon reads
//!   and deletes the file, serves the same port (same origin), and takes each code once, for 60 s, at `POST /resume`,
//!   with the checks every `POST` gets but the token: it answers with a new token and the answer, which the page
//!   checks, so a program that took the port in between learns a code that opens nothing and cannot pass for Huddle.
//!   Each page is given its code with its token (`back` in the boot data and in each `/resume` answer), so a page whose
//!   stream was down at that moment comes back too. `huddle stop` hands over the same way, for up to
//!   `STOPPED_KEEP_MS`, and the server takes the port it had last time when that is free (`PORT_FILE`).
//!   A daemon that ends without a stop (killed, crashed) hands nothing over, so the same file stands written whenever
//!   the open pages change (`STANDING_FILE`): the next daemon takes those pages back from it as after a stop, and
//!   serves their port at start, without waiting for `huddle page`.
//!   A launch not yet claimed (the browser still on its way to `/claim`) is handed over with its code too, and on unix
//!   the daemon a restart starts (`daemon --after`) is handed the listening socket itself (`KEPT`), so a browser that
//!   asks while one daemon makes way for the next waits for the next instead of being refused: a page that was
//!   loading, or a launch file sent just then (a computer that learns at start it was taken out of its team), opens.

use super::Daemon;
use crate::proto::{ConfirmStarted, PageOpened};
use crate::util::now_ms;
use anyhow::{Result, anyhow, bail};
use http_body_util::{BodyExt, Full, Limited, StreamBody, combinators::UnsyncBoxBody};
use hyper::{
    Method, StatusCode,
    body::{Bytes, Frame, Incoming},
    header::{self, HeaderValue},
    service::service_fn,
};
use hyper_util::rt::{TokioIo, TokioTimer};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    collections::{HashMap, HashSet},
    convert::Infallible,
    path::PathBuf,
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicI64, AtomicUsize, Ordering},
    },
    time::Duration,
};
use tokio::sync::mpsc;

/// A `POST` body, at most (a choice).
pub const MAX_BODY: usize = 32 << 10;
/// The one route that takes more: a copy of an approval record to check (a choice; a record of some thousand rows).
pub const MAX_RECORD_BODY: usize = 8 << 20;
const RECORD_CHECK: &str = "/api/record/check";
/// This Huddle's own mark, the same for as long as it runs and new each time it starts (`GET /api/view`'s `up`).
static UP: std::sync::LazyLock<i64> = std::sync::LazyLock::new(now_ms);
/// And a message written on the page, which may carry files (`files::MAX_TOTAL`, written as JSON text).
pub const MAX_WRITE_BODY: usize = 2 << 20;
const WRITE_SEND: &str = "/api/write/send";
/// A claim's form body, at most (a choice).
pub const MAX_CLAIM_BODY: usize = 256;
/// The request line and headers, at most: hyper's read buffer, which cannot be set lower than 8 KiB.
pub const MAX_HEADER_BYTES: usize = 8 << 10;
/// Open connections, at most (a choice). When full, one with no request on it makes room for a new one: first the
/// oldest that showed no secret yet (in a second), then the one a page left idle longest (a browser keeps several open for each
/// window, so without that a fourth window of Huddle found no room). One with a request on it, a stream included, stays.
pub const MAX_CONNS: usize = 32;
/// Time to send the headers (a choice).
pub const HEADER_SECS: u64 = 10;
/// How long a launch code is good (a choice).
pub const LAUNCH_MS: i64 = 60_000;
/// How long a code for a link (`huddle page` in a remote workspace) is good (a choice): a sign-in page of the
/// workspace's provider may come in between.
pub const LINK_MS: i64 = 5 * 60_000;
/// How often a daemon with `[web] port` looks whether its page server still runs (a choice).
const KEEP_OPEN_SECS: u64 = 2;
/// How long a page token lives once its last event stream closed (a choice): a reload of the browser's connection
/// fits, a closed tab does not come back.
pub const PAGE_GRACE_MS: i64 = 30_000;
/// Event streams per token, at most (a choice).
pub const MAX_STREAMS: u32 = 2;
/// Page tokens at once, at most (a choice).
pub const MAX_PAGES: usize = 16;
/// How often a stream says it is still there, so a closed tab is noticed.
const PING_SECS: u64 = 10;
/// How often a stream looks whether the project view changed.
const VIEW_CHECK_SECS: u64 = 5;
/// How long a restarting daemon waits after handing its pages their codes, for the codes and the reply that asked for
/// the restart to go out (a choice).
pub(super) const HAND_OVER_WAIT: Duration = Duration::from_millis(400);
/// How many codes a page reloaded before its stream opened is found by (`Page::came`; a choice).
const MAX_CAME: usize = 8;
/// The hand-over file, in the launch files' folder.
const HAND_OVER_FILE: &str = "hand-over.json";
/// The standing hand-over, in the same folder: each open page's code hash, answer and key, written whenever the pages
/// change. A daemon that ended without a stop (killed, crashed, its computer shut down) leaves no hand-over file; the
/// next one takes the pages back from this one instead, as after `huddle stop`. It holds no more than the hand-over
/// file would, and a code still opens nothing until a daemon has read it at start.
const STANDING_FILE: &str = "pages.json";
/// How long the next daemon tries for the port a page knows, while the one before lets go of it (a choice).
const PORT_TRIES: u32 = 40;
/// The port the last server had, in the launch files' folder: the next one takes it again when it is free, so a page
/// left open finds Huddle where it was.
const PORT_FILE: &str = "port";
/// After `huddle stop`, how long a page left open may still come back once Huddle starts again (a choice: a stop
/// for the night, or the weekend).
const STOPPED_KEEP_MS: i64 = 7 * 24 * 3600 * 1000;

const PAGE_HTML: &str = include_str!("../web/page.html");
const PAGE_CSS: &str = include_str!("../web/page.css");
const PAGE_JS: &str = include_str!("../web/page.js");
/// The page's scripts, each by subject, in the order page.html loads them: the daemon's routes (api.js), the project
/// day and sessions (page.js), shared drawing (draw.js), the time axis (clock.js) and the Team drawing (teamdraw.js),
/// then one file per screen.
const PAGE_SCRIPTS: &[(&str, &str)] = &[
    ("api.js", include_str!("../web/api.js")),
    ("page.js", PAGE_JS),
    ("draw.js", include_str!("../web/draw.js")),
    ("kit.js", include_str!("../web/kit.js")),
    ("clock.js", include_str!("../web/clock.js")),
    ("teamdraw.js", include_str!("../web/teamdraw.js")),
    ("start.js", include_str!("../web/start.js")),
    ("team.js", include_str!("../web/team.js")),
    ("computer.js", include_str!("../web/computer.js")),
    ("boxes.js", include_str!("../web/boxes.js")),
    ("day.js", include_str!("../web/day.js")),
    ("follow.js", include_str!("../web/follow.js")),
    ("write.js", include_str!("../web/write.js")),
    ("rights.js", include_str!("../web/rights.js")),
    ("sum.js", include_str!("../web/sum.js")),
    ("stopped.js", include_str!("../web/stopped.js")),
    ("told.js", include_str!("../web/told.js")),
    ("passkey.js", include_str!("../web/passkey.js")),
    ("writing.js", include_str!("../web/writing.js")),
    ("room.js", include_str!("../web/room.js")),
    // The invitation inside a live session: its row, who came by it, the words (`daemon/invited.rs`).
    ("invited.js", include_str!("../web/invited.js")),
    // An agent asks a named person (`daemon/askperson.rs`): its boxes in the room.
    ("askperson.js", include_str!("../web/askperson.js")),
    ("fine.js", include_str!("../web/fine.js")),
    ("lookask.js", include_str!("../web/lookask.js")),
    ("point.js", include_str!("../web/point.js")),
    ("suggest.js", include_str!("../web/suggest.js")),
    ("approve.js", include_str!("../web/approve.js")),
    ("longer.js", include_str!("../web/longer.js")),
    ("record9.js", include_str!("../web/record9.js")),
    ("zoom.js", include_str!("../web/zoom.js")),
    // The project day's account: what happened, in order, and what is true now (`web/feed.rs`).
    ("feed.js", include_str!("../web/feed.js")),
    ("wheel.js", include_str!("../web/wheel.js")),
    ("reach.js", include_str!("../web/reach.js")),
    ("words9.js", include_str!("../web/words9.js")),
    ("threads.js", include_str!("../web/threads.js")),
    // Places: where work is, said with the code's own folders (the rule), and the page's parts of it (`web/parts.rs`).
    ("where.js", include_str!("../web/where.js")),
    ("parts.js", include_str!("../web/parts.js")),
    // Work asked for, taken and handed over (`daemon/tasks.rs`): the project's tasks and the panel of one.
    ("tasks.js", include_str!("../web/tasks.js")),
    // Finding something again in what this computer keeps (`web/search.rs`).
    ("search.js", include_str!("../web/search.js")),
    // What of a project reaches this computer's screen, in the project's panel (`daemon/foryou.rs`, `gate`).
    ("notice.js", include_str!("../web/notice.js")),
    // The guide over the real screens, the first time they are seen (docs/page.md, "The guide").
    ("guide.js", include_str!("../web/guide.js")),
];
const HOST_FONT: &[u8] = include_bytes!("../web/host.woff2");
const MONO_FONT: &[u8] = include_bytes!("../web/mono.woff2");
const HYPHEN_FONT: &[u8] = include_bytes!("../web/hyphen.woff2");

/// The port the pages know, once the daemon before this one lets go of it; `None` when it does not in time.
async fn bind_again(port: u16) -> Option<tokio::net::TcpListener> {
    for _ in 0..PORT_TRIES {
        match tokio::net::TcpListener::bind(("127.0.0.1", port)).await {
            Ok(l) => return Some(l),
            Err(_) => tokio::time::sleep(Duration::from_millis(100)).await,
        }
    }
    None
}

/// A copy of the listening socket, open until this daemon exits, for the daemon a restart starts (see "Restart").
#[cfg(unix)]
static KEPT: std::sync::atomic::AtomicI32 = std::sync::atomic::AtomicI32::new(-1);

#[cfg(all(unix, not(test)))]
fn keep_for_next(listener: &tokio::net::TcpListener) {
    use std::os::fd::AsRawFd;
    // SAFETY: duplicates a descriptor this process holds open; the copy is closed on exec and at exit only.
    let fd = unsafe { libc::fcntl(listener.as_raw_fd(), libc::F_DUPFD_CLOEXEC, 3) };
    if fd >= 0 {
        let old = KEPT.swap(fd, Ordering::SeqCst);
        if old >= 0 {
            // SAFETY: the copy kept before, owned by nothing else.
            unsafe { libc::close(old) };
        }
    }
}

/// Closes the listening socket's copy (`KEPT`): this daemon serves no page any more and goes on running. Kept open, it
/// would hold the port against this daemon's own next server, and a browser would connect to it and wait for good.
fn let_go() {
    #[cfg(unix)]
    {
        let old = KEPT.swap(-1, Ordering::SeqCst);
        if old >= 0 {
            // SAFETY: the copy `keep_for_next` made, owned by nothing else.
            unsafe { libc::close(old) };
        }
    }
}

/// The listening socket's copy (`KEPT`), to hand to the daemon a restart starts.
#[cfg(unix)]
pub(crate) fn kept_listener() -> Option<i32> {
    let fd = KEPT.load(Ordering::SeqCst);
    (fd >= 0).then_some(fd)
}

/// Whether a socket listens, from what the system said when asked (`SO_ACCEPTCONN`). macOS does not answer that
/// question (`ENOPROTOOPT`): there the rest of what `handed_listener` checks decides. Taken for "no", the socket stayed
/// open here with nobody answering on it, and held its port against this very daemon: no page came back after a restart.
#[cfg(unix)]
fn listens(answered: bool, on: libc::c_int, error: Option<i32>) -> bool {
    if answered { on != 0 } else { error == Some(libc::ENOPROTOOPT) }
}

/// The socket the daemon before this one handed down (`HUDDLE_WEB_FD`, read once), if it is what it should be: a TCP
/// socket that listens on 127.0.0.1. Taken, it is never handed on to what this daemon starts.
#[cfg(unix)]
fn handed_listener() -> Option<std::net::TcpListener> {
    use std::os::fd::{FromRawFd, IntoRawFd};
    static TAKEN: AtomicBool = AtomicBool::new(false);
    if TAKEN.swap(true, Ordering::SeqCst) {
        return None;
    }
    let fd: i32 = crate::paths::env_var_os("WEB_FD")?.to_str()?.parse().ok().filter(|fd| *fd > 2)?;
    // SAFETY: looks at the descriptor without taking it: fstat and getsockopt on initialised values of their sizes.
    unsafe {
        let mut st: libc::stat = std::mem::zeroed();
        if libc::fstat(fd, &raw mut st) != 0 || st.st_mode & libc::S_IFMT != libc::S_IFSOCK {
            return None;
        }
        let mut on: libc::c_int = 0;
        let mut len = std::mem::size_of_val(&on) as libc::socklen_t;
        let asked = libc::getsockopt(fd, libc::SOL_SOCKET, libc::SO_ACCEPTCONN, (&raw mut on).cast(), &raw mut len);
        if !listens(asked == 0, on, std::io::Error::last_os_error().raw_os_error()) {
            return None;
        }
        libc::fcntl(fd, libc::F_SETFD, libc::FD_CLOEXEC);
    }
    // SAFETY: a listening socket this process was handed for this, and nothing else holds it here.
    let l = unsafe { std::net::TcpListener::from_raw_fd(fd) };
    match l.local_addr() {
        Ok(a) if a.ip() == std::net::IpAddr::from(std::net::Ipv4Addr::LOCALHOST) => Some(l),
        _ => {
            // not ours to close
            let _ = l.into_raw_fd();
            None
        }
    }
}

type Body = UnsyncBoxBody<Bytes, Infallible>;
type Response = hyper::Response<Body>;
/// What a page was last sent of a live session (acting, bound, lost, earlier, mine, window, others act): sent again
/// when it changes.
type LiveSaid = (bool, bool, (bool, bool), u64, u64, bool, bool, Option<i64>);

/// The web server's state, in memory only.
#[derive(Default)]
pub(super) struct Web {
    /// Where launch files go (`<home>/live`).
    pub(super) dir: Option<PathBuf>,
    server: Option<Server>,
    /// Launches, by their code.
    launches: HashMap<String, Launch>,
    /// Pages, by their token.
    pages: HashMap<String, Page>,
    /// The ways in beyond `127.0.0.1:<port>`, as read when the server started.
    reach: Reach,
    /// Pages the daemon before this one handed over, by the hash of their reconnect code.
    resumes: HashMap<String, Resume>,
    /// When a page was last asked for again (`GET /claim`: a reload), until it came back (`leave::bye_ms`).
    again_at: Option<i64>,
    /// This daemon is exiting and handed its pages over: `Some(true)` for a stop, `Some(false)` for a restart.
    leaving: Option<bool>,
    /// Where a page that acts goes at once, by its token: a press on a notification brought it up there
    /// (`web_bring`).
    gos: HashMap<String, String>,
    /// What was typed and not sent, newest first (`drafts`): in memory only.
    drafts: Vec<drafts::Draft>,
}

/// `[web]` as the server uses it: the configured outside address, and a fixed port.
#[derive(Debug, Clone, Default, PartialEq)]
pub(super) struct Reach {
    /// `scheme://host[:port]`, as a browser sends it in `Origin`.
    origin: Option<String>,
    /// The `Host` that goes with it.
    host: Option<String>,
    port: Option<u16>,
}

impl Reach {
    /// From config.toml. An outside address that does not read is left out (and logged): the page stays on this
    /// computer's own addresses.
    fn load() -> Reach {
        let web = crate::config::Config::load().web;
        let mut r = Reach { port: web.port.filter(|p| *p != 0), ..Default::default() };
        if let Some(o) = web.origin.as_deref() {
            match crate::workspace::parse_origin(o) {
                Ok(o) => (r.origin, r.host) = (Some(o.origin), Some(o.host)),
                Err(e) => super::log(&format!("[web] origin is not used: {e}")),
            }
        }
        r
    }

    #[cfg(test)]
    pub(super) fn outside(origin: &str) -> Reach {
        let o = crate::workspace::parse_origin(origin).unwrap();
        Reach { origin: Some(o.origin), host: Some(o.host), port: None }
    }
}

/// How a request came in, by its `Host`.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Way {
    /// `127.0.0.1:<the server's port>`: a browser on this computer.
    Own,
    /// `127.0.0.1`, `localhost` or `[::1]` on any port: a forwarded port, or a proxy that rewrites `Host`.
    Loopback,
    /// The configured outside address.
    Outside,
}

/// The way a `Host` names, if it is one this server answers to. A name other than these three and the configured one
/// is refused, so a DNS name pointed at this computer (DNS rebinding) never is.
fn way_in(host: &str, port: u16, reach: &Reach) -> Option<Way> {
    if reach.host.as_deref() == Some(host) {
        return Some(Way::Outside);
    }
    // A proxy that rewrites Host to this computer's name may leave the port out.
    let (name, p) = match host.rsplit_once(':') {
        Some((name, digits)) if !host.ends_with(']') => {
            // The port as a browser writes it: digits, no sign, no leading zero.
            let p: u16 = digits.parse().ok().filter(|p: &u16| *p != 0 && p.to_string() == digits)?;
            (name, Some(p))
        }
        _ => (host, None),
    };
    if !matches!(name, "127.0.0.1" | "localhost" | "[::1]") {
        return None;
    }
    Some(if name == "127.0.0.1" && p == Some(port) { Way::Own } else { Way::Loopback })
}

/// A page handed over by the daemon before this one, until it reconnects.
struct Resume {
    /// The page's static key, kept so the files it loads go on loading.
    key: String,
    /// What the page expects back, so it knows this is Huddle.
    answer: String,
    /// When the daemon before wrote it.
    at: i64,
    /// The token it reconnected with; a second use finds it set.
    claimed: Option<String>,
    /// As `Page::agent`.
    agent: Option<String>,
}

/// What a restarting daemon leaves for the next one (see "Restart" above).
#[derive(serde::Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct HandOver {
    port: u16,
    at: i64,
    /// Written by `huddle stop`: the next daemon may start much later.
    #[serde(default)]
    stopped: bool,
    pages: Vec<HandedPage>,
    /// Launches not yet claimed, with their codes (as the launch files hold them).
    #[serde(default)]
    launches: Vec<HandedLaunch>,
}

#[derive(serde::Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct HandedLaunch {
    code: String,
    file: PathBuf,
    at: i64,
    join: Option<(String, String)>,
    go: Option<String>,
    /// As `Page::agent`: it only shows, after the restart too.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    agent: Option<String>,
}

#[derive(serde::Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct HandedPage {
    /// blake3 of the reconnect code, as hex.
    hash: String,
    answer: String,
    key: String,
    /// As `Page::agent`: it only shows, after the restart too.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    agent: Option<String>,
}

/// The server's open connections, oldest first.
#[derive(Default)]
struct Conns {
    next: u64,
    open: Vec<Open>,
}

struct Open {
    id: u64,
    /// A request on it was answered with success: it showed a page token, a page key or a launch code.
    proven: Arc<AtomicBool>,
    /// Requests on it not yet answered in full (a stream counts until it ends).
    busy: Arc<AtomicUsize>,
    /// When a request on it last ended, in ms.
    last: Arc<AtomicI64>,
    task: tokio::task::AbortHandle,
}

/// Held by a request and then by its answer's body: the connection is busy until the answer is sent, or dropped.
struct Busy(Arc<AtomicUsize>, Arc<AtomicI64>);

/// An answer's body that keeps its connection busy until it is sent, or dropped; its length as it was.
struct Held {
    inner: Body,
    _busy: Busy,
}

impl hyper::body::Body for Held {
    type Data = Bytes;
    type Error = Infallible;

    fn poll_frame(
        self: std::pin::Pin<&mut Self>,
        cx: &mut std::task::Context<'_>,
    ) -> std::task::Poll<Option<Result<hyper::body::Frame<Bytes>, Infallible>>> {
        std::pin::Pin::new(&mut self.get_mut().inner).poll_frame(cx)
    }

    fn is_end_stream(&self) -> bool {
        self.inner.is_end_stream()
    }

    fn size_hint(&self) -> hyper::body::SizeHint {
        self.inner.size_hint()
    }
}

impl Drop for Busy {
    fn drop(&mut self) {
        self.1.store(now_ms(), Ordering::SeqCst);
        self.0.fetch_sub(1, Ordering::SeqCst);
    }
}

/// Takes a connection off the list when its task ends, or is aborted.
struct ConnGone(Arc<crate::locks::Mutex<Conns>>, u64);

impl Drop for ConnGone {
    fn drop(&mut self) {
        if let Ok(mut c) = self.0.lock() {
            c.open.retain(|o| o.id != self.1);
        }
    }
}

struct Server {
    port: u16,
    accept: tokio::task::AbortHandle,
}

struct Launch {
    file: PathBuf,
    /// When it started; for a link's code (`page_link`), `LINK_MS - LAUNCH_MS` later, so that it is good for
    /// `LINK_MS`.
    at: i64,
    /// The token it was claimed for; a second claim finds it set.
    claimed: Option<String>,
    /// A join the page does once it is open (`huddle join-session --web`).
    join: Option<(String, String)>,
    /// The place the page opens at, for a press on a notification (`foryou`).
    go: Option<String>,
    /// Asked for by a program an agent started (`together::agent_ancestor`): its page only shows, it never acts.
    agent: Option<String>,
}

struct Page {
    conn: u64,
    /// The key of its static files' path.
    key: String,
    streams: u32,
    /// When its last event stream closed (or it was claimed, before its first).
    idle_since: i64,
    /// It had an event stream once.
    streamed: bool,
    /// The code and answer it comes back with once this daemon restarts or stops, given with its token: a page whose
    /// stream was not open at that moment (a busy computer, a page still loading) comes back all the same. A code
    /// opens nothing until a hand-over file holds its hash.
    bye: (String, String),
    /// When it said it closes (`POST /api/bye`, `leave.rs`): it goes `leave::BYE_MS` after its last stream closed.
    said_bye: Option<i64>,
    /// Opened from a launch an agent's program asked for: it shows, and acts for nobody (`web_post` refuses).
    agent: Option<String>,
    /// The code it came back with (a reload), until its event stream opens: a second reload that cut the first short
    /// shows that code again, as the page the first one was sent never ran. With it, the codes of the pages sent for
    /// that same code whose streams never opened either: a request the browser gave up can be read here after the one
    /// that followed it, and the page the tab then holds is the earlier of the two. All of them end as a stream opens.
    came: Vec<String>,
}

impl Page {
    fn new(conn: u64, key: String, now: i64) -> Page {
        Page {
            conn,
            key,
            streams: 0,
            idle_since: now,
            streamed: false,
            bye: (random_hex(), random_hex()),
            said_bye: None,
            agent: None,
            came: Vec::new(),
        }
    }

    /// The code as the page holds it.
    fn back(&self) -> Value {
        json!({ "code": self.bye.0, "id": code_id(&self.bye.0), "answer": self.bye.1 })
    }
}

/// 128 random bits, as hex.
fn random_hex() -> String {
    let mut b = [0u8; 16];
    getrandom::fill(&mut b).expect("system randomness");
    data_encoding::HEXLOWER.encode(&b)
}

fn is_hex128(s: &str) -> bool {
    s.len() == 32 && s.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}

/// The policy every response carries; `nonce` lets the page's own scripts run, and nothing else.
fn csp(nonce: Option<&str>) -> String {
    let script = nonce.map_or_else(|| "'none'".to_string(), |n| format!("'nonce-{n}'"));
    format!(
        "default-src 'none'; script-src {script}; style-src 'self'; font-src 'self'; connect-src 'self'; img-src \
         'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    )
}

fn secure(mut r: Response, nonce: Option<&str>) -> Response {
    let h = r.headers_mut();
    h.insert(header::CONTENT_SECURITY_POLICY, HeaderValue::from_str(&csp(nonce)).expect("ascii"));
    h.insert(header::REFERRER_POLICY, HeaderValue::from_static("no-referrer"));
    h.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    h.insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    h.insert(header::X_FRAME_OPTIONS, HeaderValue::from_static("DENY"));
    // Not `same-origin`: the passkey confirm page that this page opens on the team's relay must keep its opener to
    // send the answer back (see `passkeys`). Another site that opens this page still gets no handle on it.
    h.insert("cross-origin-opener-policy", HeaderValue::from_static("same-origin-allow-popups"));
    h.insert("cross-origin-resource-policy", HeaderValue::from_static("same-origin"));
    r
}

fn full(status: StatusCode, kind: &'static str, body: impl Into<Bytes>) -> Response {
    let mut r = hyper::Response::new(Full::new(body.into()).map_err(|e: Infallible| match e {}).boxed_unsync());
    *r.status_mut() = status;
    if !kind.is_empty() {
        r.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static(kind));
    }
    secure(r, None)
}

/// A refusal: no body, so it says nothing to whoever asked.
fn refuse(status: StatusCode) -> Response {
    full(status, "", Bytes::new())
}

fn reply_json(mut v: Value) -> Response {
    // The daemon's own sentences, in the page's words (`web/words.rs`).
    words::page_words_in(&mut v, &["said", "message", "error"]);
    full(StatusCode::OK, "application/json", serde_json::to_vec(&v).expect("json"))
}

/// A refusal of the daemon's, in plain words, for the page to show.
fn said_no(e: anyhow::Error) -> Response {
    reply_json(json!({ "error": format!("{e:#}") }))
}

/// Said on a page an agent's program opened, for anything it would do in the person's name.
pub(super) const AGENT_PAGE: &str = "This page was opened by a program an agent started, so it only shows. To act, open \
                                     Huddle yourself: from your applications, or with huddle page in your own terminal.";

/// Marks the launch `file` as asked for by a program an agent started: the page it opens only shows.
pub(super) fn launch_by_agent(w: &mut Web, file: &str, why: String) {
    if let Some(l) = w.launches.values_mut().find(|l| l.file.as_os_str() == file) {
        l.agent = Some(why);
    }
}

/// The same for a link's code (`page_link`).
pub(super) fn link_by_agent(w: &mut Web, code: &str, why: String) {
    if let Some(l) = w.launches.get_mut(code) {
        l.agent = Some(why);
    }
}

/// How a person opens their page again, said where a launch cannot be claimed.
const AGAIN: &str = "Open Huddle again the way you opened it before, from your applications or with huddle page: \
                     each time gives a new page, and nothing you did is lost.";

/// The look of Huddle's few pages of its own (the launch page, an address refused, a page that cannot open, a reload):
/// the page's type, colours, underlined field and pill button, in a style block of their own, with the two fonts in
/// it (the page's stylesheet and fonts need a page's key, and are not served to an address refused).
static SMALL_STYLE: std::sync::LazyLock<String> = std::sync::LazyLock::new(|| {
    let b64 = |b: &[u8]| data_encoding::BASE64.encode(b);
    format!(
        "@font-face{{font-family:Host;src:url(data:font/woff2;base64,{}) format(\"woff2\");font-weight:300 800}}\
         @font-face{{font-family:Spline;src:url(data:font/woff2;base64,{}) format(\"woff2\");font-weight:300 700}}\
         :root{{color-scheme:light dark;--bg:light-dark(#fff,#101113);--ink:light-dark(#0c0c0e,#f4f3f0);\
         --mid:light-dark(#62626a,#a3a3ab);--bar:light-dark(#c9c9c7,#4a4b51);--inv:light-dark(#fff,#101113)}}\
         body{{margin:0;background:var(--bg);color:var(--ink);font:400 15px/21px Host,ui-sans-serif,system-ui,\
         sans-serif;-webkit-font-smoothing:antialiased}}\
         header{{font-weight:600;padding:34px 28px 0}}main{{padding:0 28px 56px;max-width:50em}}\
         h1{{font-weight:500;font-size:clamp(28px,4.6vw,66.2px);line-height:1.03;letter-spacing:-.02em;\
         margin:38px 0 22px;overflow-wrap:anywhere}}\
         p{{font-size:19px;line-height:26px;color:var(--mid);max-width:32em;margin:0 0 12px}}\
         p.m{{font-size:15px;line-height:21px;margin-top:28px}}code,pre,input{{font-family:Spline,ui-monospace,\
         monospace}}code{{font-size:.9em;color:var(--ink)}}\
         pre{{font-size:15px;line-height:21px;margin:22px 0 0;white-space:pre-wrap;overflow-wrap:anywhere;\
         user-select:all}}form{{margin:30px 0 0}}label{{display:block;color:var(--mid);margin-top:8px}}\
         input{{font-size:17px;line-height:24px;width:min(30em,100%);box-sizing:border-box;border:0;\
         border-bottom:1.5px solid var(--bar);border-radius:0;background:none;color:var(--ink);padding:4px 0;\
         outline:0}}input:focus{{border-bottom-color:var(--ink)}}\
         .row{{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:24px}}\
         button{{font:600 15px/1.2 Host,ui-sans-serif,system-ui,sans-serif;min-height:40px;padding:8px 15px;\
         border:0;border-radius:20px;background:var(--ink);color:var(--inv);cursor:pointer}}\
         button:hover{{opacity:.84}}:focus-visible{{outline:2px solid var(--ink);outline-offset:3px}}\
         [hidden]{{display:none}}",
        b64(HOST_FONT),
        b64(MONO_FONT)
    )
});

/// Text for a small page, escaped.
fn esc(t: &str) -> String {
    t.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

/// A small page's sentence, escaped, with the command it names set as a command.
fn said(t: &str) -> String {
    esc(t).replace("huddle page", "<code>huddle page</code>")
}

/// One of Huddle's small pages: its name at the top as on the page, a headline, then `body` (HTML), then `script`.
fn small_page(nonce: &str, h1: &str, body: &str, script: &str) -> String {
    let script =
        if script.is_empty() { String::new() } else { format!("<script nonce=\"{nonce}\">{script}</script>\n") };
    format!(
        "<!DOCTYPE html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" \
         content=\"width=device-width\"><title>Huddle</title><style nonce=\"{nonce}\">{}</style></head><body>\n\
         <header>Huddle</header>\n<main>\n<h1>{h1}</h1>\n{body}</main>\n{script}</body></html>\n",
        *SMALL_STYLE
    )
}

/// A small page's response, with a policy that lets its own style and script run, and its form (if any) post here.
fn small_response(status: StatusCode, nonce: &str, html: String, form: bool) -> Response {
    let mut r = full(status, "text/html; charset=utf-8", html);
    let policy = format!(
        "default-src 'none'; script-src 'nonce-{nonce}'; style-src 'nonce-{nonce}'; font-src data:; form-action {}; \
         base-uri 'none'; frame-ancestors 'none'",
        if form { "'self'" } else { "'none'" }
    );
    r.headers_mut().insert(header::CONTENT_SECURITY_POLICY, HeaderValue::from_str(&policy).expect("ascii"));
    r
}

/// A claim that cannot be served: what happened, in a headline, and what to do.
fn notice(status: StatusCode, h1: &str, text: &str) -> Response {
    let nonce = random_hex();
    let body = format!("<p>{}</p>\n", said(text));
    small_response(status, &nonce, small_page(&nonce, &esc(h1), &body, ""), false)
}

/// What `GET /claim` answers: a reload of the page (whose address stays `/claim`), or that address typed or copied into
/// another tab. As the page goes, it leaves the code it comes back with in its tab's own storage (`sessionStorage`,
/// which another tab, even a copy of this one, does not share: see the page's `pagehide`); this page
/// posts it here, and the page comes back as it was, with what it may do. Without one, it says what to do.
/// Nothing in it is a secret, so it is answered every way in.
fn again_page(nonce: &str) -> String {
    let grace = PAGE_GRACE_MS;
    let body = format!(
        "<div id=\"w\" hidden><p>A Huddle page opens once, from Huddle, so its address does not open another tab. \
         Go back to the tab where your Huddle page is open.</p>\n<p>{}</p></div>\n<form method=\"post\" \
         action=\"/claim\" id=\"f\" hidden><input type=\"hidden\" name=\"again\" id=\"c\"></form>\n",
        said(AGAIN)
    );
    let script = format!(
        "let r=null;try{{r=JSON.parse(sessionStorage.getItem('huddle.again')||'null')}}catch(e){{}}\
         const c=r&&typeof r.code==='string'&&/^[0-9a-f]{{32}}$/.test(r.code)&&Date.now()-r.at<{grace}?r.code:null;\
         if(c){{document.getElementById('c').value=c;document.getElementById('f').submit()}}\
         else{{sessionStorage.removeItem('huddle.again');document.querySelector('h1').textContent='This address \
         opens no page by itself.';document.getElementById('w').hidden=false}}"
    );
    small_page(nonce, "", &body, &script)
}

/// Its policy lets the browser send this origin with the post, as the launch page's does.
fn again_response() -> Response {
    let nonce = random_hex();
    let mut r = small_response(StatusCode::OK, &nonce, again_page(&nonce), true);
    r.headers_mut().insert(header::REFERRER_POLICY, HeaderValue::from_static("same-origin"));
    r
}

/// What `GET /` answers (a browser on another computer, through a forwarded port or a proxy): no secret. Its script
/// takes the code from the address's fragment (`/#c=CODE`), clears it from the address, and posts it to `/claim` from
/// this origin; without one, a box takes the code `huddle page` printed, or the whole address it printed (a sign-in
/// page in between can lose the fragment).
fn launch_page(nonce: &str) -> String {
    let minutes = LINK_MS / 60_000;
    let body = format!(
        "<p id=\"say\">Paste the code <code>huddle page</code> printed, or the whole address.</p>\n\
         <form method=\"post\" action=\"/claim\" id=\"f\"><label for=\"c\">Code or address</label>\
         <input id=\"c\" name=\"code\" autocomplete=\"off\" spellcheck=\"false\" maxlength=\"600\" required>\
         <div class=\"row\"><button>Open</button></div></form>\n<p class=\"m\">Run <code>huddle page</code> where \
         Huddle runs. It prints an address that opens your page, and its code. A code works once, for {minutes} \
         minutes.</p>\n"
    );
    // A pasted address is cut down to its code here, and in `web_claim`, so either way works.
    let script = "const f=document.getElementById('f'),c=document.getElementById('c'),\
         code=v=>(/(?:#c=|^)([0-9a-f]{32})\\b/i.exec(v.trim())||[])[1];\
         const m=/^#c=([0-9a-f]{32})$/.exec(location.hash);\
         if(location.hash)history.replaceState(null,'',location.pathname);\
         f.onsubmit=()=>{const k=code(c.value);if(k)c.value=k.toLowerCase()};\
         if(m){document.getElementById('say').textContent='Opening your Huddle page\\u2026';c.value=m[1];f.submit()}";
    small_page(nonce, "Open your Huddle page.", &body, script)
}

/// The launch page's response: its own policy (its form posts here; its referrer policy lets the browser send this
/// origin with the post, which `no-referrer` turns into `null`).
fn launch_response() -> Response {
    let nonce = random_hex();
    let mut r = small_response(StatusCode::OK, &nonce, launch_page(&nonce), true);
    r.headers_mut().insert(header::REFERRER_POLICY, HeaderValue::from_static("same-origin"));
    r
}

/// What a browser that asked for `/` at an address this server does not answer to is told: the address it came in
/// at, and the one setting that makes it one, set apart to copy. Only for `GET /`, a person's navigation; every other
/// refusal stays empty.
fn not_this_address(host: &str) -> Response {
    let nonce = random_hex();
    let line = esc(&format!("huddle up --origin https://{host}"));
    let host = esc(host);
    let body = format!(
        "<p>If this address is Huddle&#8217;s alone (its own host name, such as an app subdomain of your workspace \
         product), tell Huddle once, in a terminal where it runs:</p>\n<pre id=\"l\">{line}</pre>\n<div \
         class=\"row\"><button id=\"c\" type=\"button\">Copy the line</button></div>\n<p class=\"m\">If Huddle runs \
         already, it starts again to answer there. Write http:// if your browser shows http. Then open this address \
         again.</p>\n<p class=\"m\">Never give it an address other pages share, such as your workspace product&#8217;s \
         own dashboard with Huddle under a path: every page there could then act as Huddle&#8217;s. Through a \
         forwarded port, open it at localhost instead.</p>\n"
    );
    let script = "document.getElementById('c').onclick=e=>{const t=document.getElementById('l').textContent;\
         navigator.clipboard?.writeText(t).then(()=>{e.target.textContent='Copied'},()=>{e.target.textContent=\
         'Select the line and copy it'})}";
    small_response(
        StatusCode::FORBIDDEN,
        &nonce,
        small_page(&nonce, &format!("Huddle does not answer to {host} yet."), &body, script),
        false,
    )
}

/// What the launch file holds: a form that posts its code to the server, sent at once by the file's own script.
fn launch_html(port: u16, code: &str) -> String {
    format!(
        "<!DOCTYPE html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><title>Opening Huddle</title></head><body>\n\
         <form method=\"post\" action=\"http://127.0.0.1:{port}/claim\"><input type=\"hidden\" name=\"code\" \
         value=\"{code}\"><noscript><button>Open Huddle</button></noscript></form>\n\
         <script>document.forms[0].submit()</script>\n</body></html>\n"
    )
}

/// The page, with this claim's nonce, static key and boot data. `boot` is JSON with `<`, `>` and `&` escaped, so it
/// cannot end its block.
fn page_html(nonce: &str, key: &str, boot: &Value) -> String {
    let boot = serde_json::to_string(boot)
        .expect("json")
        .replace('<', "\\u003c")
        .replace('>', "\\u003e")
        .replace('&', "\\u0026");
    #[cfg(debug_assertions)]
    if let Some(html) = from_disk("page.html").and_then(|b| String::from_utf8(b.to_vec()).ok()) {
        return html.replace("{{NONCE}}", nonce).replace("{{KEY}}", key).replace("{{BOOT}}", &boot);
    }
    PAGE_HTML.replace("{{NONCE}}", nonce).replace("{{KEY}}", key).replace("{{BOOT}}", &boot)
}

/// Debug builds only: a page file read from the folder `HUDDLE_PAGE_FILES` names, so that a screen can be changed and
/// looked at with a real daemon without building again. Only the names the page has are looked for.
#[cfg(debug_assertions)]
fn from_disk(name: &str) -> Option<Bytes> {
    let known = matches!(name, "page.html" | "page.css") || PAGE_SCRIPTS.iter().any(|(n, _)| *n == name);
    let dir = std::env::var_os("HUDDLE_PAGE_FILES").filter(|_| known)?;
    std::fs::read(std::path::Path::new(&dir).join(name)).ok().map(Bytes::from)
}

/// A static file of the page, by name.
fn asset(name: &str) -> Option<(&'static str, Bytes)> {
    #[cfg(debug_assertions)]
    if let Some(b) = from_disk(name) {
        let kind = if name.ends_with(".css") { "text/css; charset=utf-8" } else { "text/javascript; charset=utf-8" };
        return Some((kind, b));
    }
    Some(match name {
        "page.css" => ("text/css; charset=utf-8", Bytes::from_static(PAGE_CSS.as_bytes())),
        "host.woff2" => ("font/woff2", Bytes::from_static(HOST_FONT)),
        "mono.woff2" => ("font/woff2", Bytes::from_static(MONO_FONT)),
        "hyphen.woff2" => ("font/woff2", Bytes::from_static(HYPHEN_FONT)),
        n if n.starts_with("icon-") => foryou::icon(n)?,
        _ => {
            let (_, js) = PAGE_SCRIPTS.iter().find(|(n, _)| *n == name)?;
            ("text/javascript; charset=utf-8", Bytes::from_static(js.as_bytes()))
        }
    })
}

/// The bytes the page's files add to the program.
#[cfg(test)]
pub fn page_bytes() -> usize {
    PAGE_HTML.len()
        + PAGE_CSS.len()
        + PAGE_SCRIPTS.iter().map(|(_, js)| js.len()).sum::<usize>()
        + HOST_FONT.len()
        + MONO_FONT.len()
        + HYPHEN_FONT.len()
}

/// What a request is, once its headers passed the checks every request must pass.
#[derive(Debug, PartialEq)]
enum Route {
    /// `GET /`: the launch page.
    Launch,
    /// `GET /claim`: the page reloaded, or its address in another tab (`again_page`).
    Again,
    Claim,
    Resume,
    Asset {
        key: String,
        name: String,
    },
    Api {
        token: String,
        path: String,
        post: bool,
    },
}

/// The checks on the request line and headers, before any body is read. `Err` is the status to refuse with.
#[cfg(test)]
fn route(method: &Method, uri: &hyper::Uri, headers: &hyper::HeaderMap, port: u16) -> Result<Route, StatusCode> {
    route_in(method, uri, headers, port, &Reach::default())
}

/// `route`, with the ways in `[web]` adds.
fn route_in(
    method: &Method,
    uri: &hyper::Uri,
    headers: &hyper::HeaderMap,
    port: u16,
    reach: &Reach,
) -> Result<Route, StatusCode> {
    let one = |name: &str| -> Result<Option<&str>, StatusCode> {
        let mut all = headers.get_all(name).iter();
        let first = all.next();
        if all.next().is_some() {
            return Err(StatusCode::FORBIDDEN);
        }
        first.map(|v| v.to_str().map_err(|_| StatusCode::FORBIDDEN)).transpose()
    };
    // DNS rebinding: only this computer's own names and the configured one, never a name that points at it.
    let host = one("host")?.ok_or(StatusCode::FORBIDDEN)?;
    let way = way_in(host, port, reach).ok_or(StatusCode::FORBIDDEN)?;
    // The origin a request that came in this way has.
    let me = match way {
        Way::Outside => reach.origin.clone().expect("a configured host has its origin"),
        Way::Own | Way::Loopback => format!("http://{host}"),
    };
    // A proxy that rewrites Host to localhost may say its scheme was https, or keep the configured origin.
    let mine = |o: &str| {
        o == me
            || (way == Way::Loopback
                && (o.strip_prefix("https://") == Some(host) || reach.origin.as_deref() == Some(o)))
    };
    // No preflight is ever answered, so no other site can send the token header.
    if method == Method::OPTIONS {
        return Err(StatusCode::FORBIDDEN);
    }
    if uri.scheme().is_some() || uri.authority().is_some() {
        return Err(StatusCode::FORBIDDEN);
    }
    // The page never upgrades a connection (no WebSocket): one that asks to is not the page.
    if headers.contains_key(hyper::header::UPGRADE) {
        return Err(StatusCode::FORBIDDEN);
    }
    let path = uri.path();
    // The launch page: nothing secret, for a navigation from anywhere (a sign-in page, a link).
    if path == "/" && method == Method::GET && uri.query().is_none() {
        return Ok(Route::Launch);
    }
    // The page's own address, reloaded or copied: nothing secret either, every way in (a reload from a forwarded port
    // may not say same-origin).
    if path == "/claim" && method == Method::GET && uri.query().is_none() {
        return Ok(Route::Again);
    }
    // Every way but this computer's own address: only from the page itself, which the browser says.
    if way != Way::Own && one("sec-fetch-site")? != Some("same-origin") {
        return Err(StatusCode::FORBIDDEN);
    }
    if path == "/claim" {
        if method != Method::POST {
            return Err(StatusCode::METHOD_NOT_ALLOWED);
        }
        // A launch file is opened from the disk: a browser says `null`, or nothing. The launch page says its origin.
        let from_file = way == Way::Own && matches!(one("origin")?, None | Some("null"));
        if !from_file && !one("origin")?.is_some_and(mine) {
            return Err(StatusCode::FORBIDDEN);
        }
        if one("content-type")? != Some("application/x-www-form-urlencoded") {
            return Err(StatusCode::FORBIDDEN);
        }
        return Ok(Route::Claim);
    }
    // Everything else comes from the page itself.
    if let Some(site) = one("sec-fetch-site")?
        && site != "same-origin"
    {
        return Err(StatusCode::FORBIDDEN);
    }
    if let Some(origin) = one("origin")?
        && !mine(origin)
    {
        return Err(StatusCode::FORBIDDEN);
    }
    if let Some(rest) = path.strip_prefix("/a/") {
        if method != Method::GET {
            return Err(StatusCode::METHOD_NOT_ALLOWED);
        }
        let (key, name) = rest.split_once('/').ok_or(StatusCode::NOT_FOUND)?;
        if !is_hex128(key) || asset(name).is_none() {
            return Err(StatusCode::NOT_FOUND);
        }
        return Ok(Route::Asset { key: key.into(), name: name.into() });
    }
    // A page coming back after a restart: from the page itself, as any `POST`, with a code in place of a token.
    if path == "/resume" {
        if method != Method::POST {
            return Err(StatusCode::METHOD_NOT_ALLOWED);
        }
        if !one("origin")?.is_some_and(mine) || one("content-type")? != Some("application/json") {
            return Err(StatusCode::FORBIDDEN);
        }
        return Ok(Route::Resume);
    }
    let token = one("x-huddle-token")?.filter(|t| is_hex128(t)).ok_or(StatusCode::FORBIDDEN)?;
    let post = match *method {
        Method::GET => false,
        Method::POST => {
            if !one("origin")?.is_some_and(mine) || one("content-type")? != Some("application/json") {
                return Err(StatusCode::FORBIDDEN);
            }
            true
        }
        _ => return Err(StatusCode::METHOD_NOT_ALLOWED),
    };
    Ok(Route::Api { token: token.into(), path: path.into(), post })
}

fn query(uri: &hyper::Uri) -> HashMap<String, String> {
    uri.query()
        .unwrap_or("")
        .split('&')
        .filter_map(|kv| kv.split_once('='))
        .map(|(k, v)| (k.to_string(), percent_decode(v)))
        .collect()
}

/// `application/x-www-form-urlencoded` and query values: `+` is a space, `%XX` a byte.
fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        match b[i] {
            b'+' => out.push(b' '),
            b'%' if i + 2 < b.len() => {
                match u8::from_str_radix(std::str::from_utf8(&b[i + 1..i + 3]).unwrap_or("zz"), 16) {
                    Ok(v) => {
                        out.push(v);
                        i += 2;
                    }
                    Err(_) => out.push(b'%'),
                }
            }
            c => out.push(c),
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

async fn read_body(body: Incoming, max: usize) -> Result<Bytes, StatusCode> {
    let collect = Limited::new(body, max).collect();
    match tokio::time::timeout(Duration::from_secs(HEADER_SECS), collect).await {
        Ok(Ok(c)) => Ok(c.to_bytes()),
        Ok(Err(_)) => Err(StatusCode::PAYLOAD_TOO_LARGE),
        Err(_) => Err(StatusCode::REQUEST_TIMEOUT),
    }
}

/// What `/resume` takes: the code's id first, to learn whether the server knows the answer the page was given, and
/// only then the code (see `web_resume`).
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ResumeBody {
    #[serde(default)]
    code: Option<String>,
    #[serde(default)]
    id: Option<String>,
}

/// A reconnect code's id: its blake3 hash, as hex. It opens nothing; the hand-over file keeps it in place of the code.
fn code_id(code: &str) -> String {
    blake3::hash(code.as_bytes()).to_hex().to_string()
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ActBody {
    session: String,
    action: crate::live::Action,
}

/// `POST /api/live/may`: let a guest write too, or only watch (DESIGN.md, "Writing together").
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct MayBody {
    session: String,
    person: String,
    may: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SessionBody {
    session: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct StartBody {
    session: String,
    /// People who join see the session only from now.
    #[serde(default)]
    from_now: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct JoinBody {
    host: String,
    session: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ViewActBody {
    action: crate::history::ViewAction,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct GrantBody {
    to: String,
    right: String,
    project: String,
    minutes: u64,
}

impl Web {
    pub(super) fn at(dir: PathBuf) -> Web {
        Web { dir: Some(dir), ..Default::default() }
    }
}

impl Daemon {
    /// A launch of the page: the file to open in a browser. At most one launch waits at a time (a choice): a new one
    /// replaces the one before, whose file is deleted.
    pub(super) async fn page_open(self: &Arc<Self>, join: Option<(String, String)>) -> Result<PageOpened> {
        let port = self.web_start().await?;
        let code = random_hex();
        let dir = self.web.lock().unwrap().dir.clone().unwrap_or_else(|| crate::paths::home().join("live"));
        std::fs::create_dir_all(&dir)?;
        #[cfg(unix)]
        crate::util::chmod(&dir, 0o700)?;
        let file = dir.join(format!("{}.html", ulid::Ulid::generate()));
        crate::util::write_private(&file, launch_html(port, &code).as_bytes())?;
        let old: Vec<PathBuf> = {
            let mut w = self.web.lock().unwrap();
            let waiting: Vec<String> =
                w.launches.iter().filter(|(_, l)| l.claimed.is_none()).map(|(c, _)| c.clone()).collect();
            let old = waiting.iter().filter_map(|c| w.launches.remove(c)).map(|l| l.file).collect();
            w.launches
                .insert(code, Launch { file: file.clone(), at: now_ms(), claimed: None, join, go: None, agent: None });
            old
        };
        for f in old {
            let _ = std::fs::remove_file(f);
        }
        Ok(PageOpened { file: file.display().to_string(), port })
    }

    /// A launch of the page by a link (`huddle page` where no browser opens here): the code for `/#c=CODE`, good for
    /// `LINK_MS`.
    pub(super) async fn page_link(self: &Arc<Self>, join: Option<(String, String)>) -> Result<crate::proto::PageLink> {
        let opened = self.page_open(join).await?;
        let mut w = self.web.lock().unwrap();
        let file = PathBuf::from(&opened.file);
        let (code, l) = w
            .launches
            .iter_mut()
            .find(|(_, l)| l.file == file && l.claimed.is_none())
            .ok_or_else(|| anyhow!("the launch went before it could be given"))?;
        l.at = now_ms() + LINK_MS - LAUNCH_MS;
        Ok(crate::proto::PageLink {
            port: opened.port,
            code: code.clone(),
            origin: w.reach.origin.clone(),
            minutes: (LINK_MS / 60_000) as u32,
        })
    }

    /// With `[web] port`: the page's server runs while the daemon does, so a forwarded port or a provider's app finds
    /// it. It stops once no page is left, as without, and starts again within `KEEP_OPEN_SECS`.
    pub(super) async fn web_keep_open(self: Arc<Self>) {
        if Reach::load().port.is_none() {
            return;
        }
        let mut said = false;
        loop {
            let running = self.web.lock().unwrap().server.is_some();
            if !running {
                match self.web_start().await {
                    Ok(port) if !said => {
                        said = true;
                        super::log(&format!("page served on 127.0.0.1:{port}"));
                    }
                    Err(e) if !said => {
                        said = true;
                        super::log(&format!("page not served: {e:#}"));
                    }
                    _ => {}
                }
            }
            tokio::time::sleep(Duration::from_secs(KEEP_OPEN_SECS)).await;
        }
    }

    /// The server's port, starting it if it is not running.
    async fn web_start(self: &Arc<Self>) -> Result<u16> {
        if let Some(s) = &self.web.lock().unwrap().server {
            return Ok(s.port);
        }
        let reach = Reach::load();
        // The port the server had last time, when it is free: a page left open across a stop finds Huddle again.
        let last = reach.port.is_none().then(|| self.web_last_port()).flatten();
        // (a few tries: the server that just stopped here lets go of it a moment later)
        let mut bound = tokio::net::TcpListener::bind(("127.0.0.1", last.or(reach.port).unwrap_or(0))).await;
        for _ in 0..4 {
            if bound.is_ok() {
                break;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
            bound = tokio::net::TcpListener::bind(("127.0.0.1", last.or(reach.port).unwrap_or(0))).await;
        }
        if bound.is_err() && last.is_some() {
            bound = tokio::net::TcpListener::bind(("127.0.0.1", 0)).await;
        }
        let listener = match bound {
            Ok(l) => l,
            Err(e) => {
                if let Some(s) = &self.web.lock().unwrap().server {
                    return Ok(s.port);
                }
                bail!(
                    "the page's port {} on 127.0.0.1 is taken ({e}): set another with `huddle up --port`",
                    reach.port.unwrap_or(0)
                )
            }
        };
        self.web_serve(listener)
    }

    /// Serves the page on `listener`, unless a server runs already (its port, then).
    fn web_serve(self: &Arc<Self>, listener: tokio::net::TcpListener) -> Result<u16> {
        let reach = Reach::load();
        let port = listener.local_addr()?.port();
        // (not in unit tests: their daemons share one process, and a copy kept would hold another test's port)
        #[cfg(all(unix, not(test)))]
        keep_for_next(&listener);
        let mut w = self.web.lock().unwrap();
        w.reach = reach;
        if let Some(s) = &w.server {
            return Ok(s.port);
        }
        if w.reach.port.is_none() {
            let dir = w.dir.clone().unwrap_or_else(|| crate::paths::home().join("live"));
            let _ = std::fs::create_dir_all(&dir).and_then(|_| std::fs::write(dir.join(PORT_FILE), port.to_string()));
        }
        let conns = Arc::new(crate::locks::Mutex::new(Conns::default()));
        let d = self.clone();
        let accept = tokio::spawn(async move {
            loop {
                let Ok((stream, peer)) = listener.accept().await else {
                    tokio::time::sleep(Duration::from_millis(50)).await;
                    continue;
                };
                if !peer.ip().is_loopback() {
                    continue;
                }
                let mut c = conns.lock().unwrap();
                // Full: the oldest connection that never got a page file or an answer (it showed no token, no key and
                // no launch code) makes room. Only when every one did is the new one dropped.
                let mut evicted = None;
                if c.open.len() >= MAX_CONNS {
                    // Never one with a request on it: a page's new window opens many at once, and one of those
                    // must not make room for the next.
                    let idle = c
                        .open
                        .iter()
                        .enumerate()
                        .filter(|(_, o)| o.busy.load(Ordering::SeqCst) == 0)
                        .min_by_key(|(_, o)| {
                            let (proven, last) = (o.proven.load(Ordering::SeqCst), o.last.load(Ordering::SeqCst));
                            // One just opened has had no time to ask: it goes last.
                            let class = if proven {
                                1
                            } else if now_ms() - last > 1000 {
                                0
                            } else {
                                2
                            };
                            (class, last)
                        })
                        .map(|(i, _)| i);
                    match idle {
                        Some(i) => evicted = Some(c.open.remove(i).task),
                        None => continue,
                    }
                }
                c.next += 1;
                let (id, proven) = (c.next, Arc::new(AtomicBool::new(false)));
                let (busy, last) = (Arc::new(AtomicUsize::new(0)), Arc::new(AtomicI64::new(now_ms())));
                let (d, conns2, p2, b2, l2) = (d.clone(), conns.clone(), proven.clone(), busy.clone(), last.clone());
                let task = tokio::spawn(async move {
                    let _gone = ConnGone(conns2, id);
                    let svc = service_fn(move |req| {
                        let (d, p) = (d.clone(), p2.clone());
                        b2.fetch_add(1, Ordering::SeqCst);
                        let held = Busy(b2.clone(), l2.clone());
                        async move {
                            let r = d.web_handle(req, port).await;
                            if r.status().is_success() {
                                p.store(true, Ordering::SeqCst);
                            }
                            let r = r.map(move |inner| Held { inner, _busy: held }.boxed_unsync());
                            Ok::<_, Infallible>(r)
                        }
                    });
                    let _ = hyper::server::conn::http1::Builder::new()
                        .timer(TokioTimer::new())
                        .header_read_timeout(Duration::from_secs(HEADER_SECS))
                        .max_buf_size(MAX_HEADER_BYTES)
                        .max_headers(64)
                        .serve_connection(TokioIo::new(stream), svc)
                        .await;
                })
                .abort_handle();
                c.open.push(Open { id, proven, busy, last, task });
                drop(c);
                if let Some(t) = evicted {
                    t.abort();
                }
            }
        })
        .abort_handle();
        w.server = Some(Server { port, accept });
        drop(w);
        tokio::spawn(self.clone().web_reaper());
        Ok(port)
    }

    /// Drops launches that were not claimed in time, pages whose last stream closed a while ago, and the server once
    /// nothing is left.
    async fn web_reaper(self: Arc<Self>) {
        loop {
            tokio::time::sleep(Duration::from_secs(1)).await;
            let now = now_ms();
            let (files, conns, stop, heir) = {
                let mut w = self.web.lock().unwrap();
                let files: Vec<PathBuf> = w
                    .launches
                    .iter()
                    .filter(|(_, l)| l.claimed.is_none() && now - l.at >= LAUNCH_MS)
                    .map(|(_, l)| l.file.clone())
                    .collect();
                // A claimed launch is kept as long as an unclaimed one would be, so a second claim of it is known as one.
                w.launches.retain(|_, l| now - l.at < LAUNCH_MS);
                w.resumes.retain(|_, r| now - r.at < LAUNCH_MS);
                let bye = super::leave::bye_ms(w.again_at.map(|a| now - a));
                let gone: Vec<String> = w
                    .pages
                    .iter()
                    .filter(|(_, p)| {
                        p.streams == 0
                            && (now - p.idle_since >= if p.streamed { PAGE_GRACE_MS } else { LAUNCH_MS }
                                || p.said_bye.is_some_and(|b| now - b.max(p.idle_since) >= bye))
                    })
                    .map(|(t, _)| t.clone())
                    .collect();
                let conns: Vec<u64> = gone.iter().filter_map(|t| w.pages.remove(t)).map(|p| p.conn).collect();
                // A page still here takes over what the closed ones held: the newest that streams, else the newest that
                // may yet come back (it is being loaded again right now). One that does not is let go of in its turn.
                let heir = w.pages.values().max_by_key(|p| (p.streams > 0, p.conn)).map(|p| p.conn);
                let stop = w.pages.is_empty() && w.launches.is_empty() && w.resumes.is_empty();
                if stop && let Some(s) = w.server.take() {
                    s.accept.abort();
                    let_go();
                }
                (files, conns, stop, heir)
            };
            for f in files {
                let _ = std::fs::remove_file(f);
            }
            if !conns.is_empty() {
                self.web_standing();
            }
            for c in conns {
                if let Some(h) = heir {
                    self.joined_move_conn(c, h);
                }
                self.drop_conn(c);
            }
            if stop {
                return;
            }
        }
    }

    /// A new connection of the daemon's own, for a page: views and joins are tied to it as to a terminal's.
    fn web_conn(&self) -> u64 {
        let (tx, _) = mpsc::unbounded_channel();
        let mut g = self.inner.lock().unwrap();
        g.next_conn += 1;
        let id = g.next_conn;
        g.conns.insert(id, tx);
        id
    }

    async fn web_handle(self: Arc<Self>, req: hyper::Request<Incoming>, port: u16) -> Response {
        let (parts, body) = req.into_parts();
        let reach = self.web.lock().unwrap().reach.clone();
        let r = match route_in(&parts.method, &parts.uri, &parts.headers, port, &reach) {
            Ok(r) => r,
            Err(s) => {
                let host = parts.headers.get(header::HOST).and_then(|h| h.to_str().ok()).unwrap_or_default();
                if parts.method == Method::GET && parts.uri.path() == "/" && way_in(host, port, &reach).is_none() {
                    return not_this_address(host);
                }
                // A person's browser posting a launch is told how to open it again.
                if parts.method == Method::POST && parts.uri.path() == "/claim" {
                    return notice(s, "This page cannot open.", AGAIN);
                }
                return refuse(s);
            }
        };
        match r {
            Route::Launch => launch_response(),
            Route::Again => {
                self.web.lock().unwrap().again_at = Some(now_ms());
                again_response()
            }
            Route::Claim => {
                let body = match read_body(body, MAX_CLAIM_BODY).await {
                    Ok(b) => b,
                    Err(s) => return refuse(s),
                };
                self.web_claim(&body)
            }
            Route::Resume => {
                let body = match read_body(body, MAX_CLAIM_BODY).await {
                    Ok(b) => b,
                    Err(s) => return refuse(s),
                };
                self.web_resume(&body)
            }
            Route::Asset { key, name } => {
                // A page handed over keeps loading its files before it comes back (it may have been loading then).
                let known = {
                    let w = self.web.lock().unwrap();
                    w.pages.values().any(|p| p.key == key) || w.resumes.values().any(|r| r.key == key)
                };
                if !known {
                    return refuse(StatusCode::NOT_FOUND);
                }
                let (kind, bytes) = asset(&name).expect("route checked it");
                full(StatusCode::OK, kind, bytes)
            }
            Route::Api { token, path, post } => {
                let (conn, agent) = match self.web.lock().unwrap().pages.get(&token) {
                    Some(p) => (p.conn, p.agent.clone()),
                    None => return refuse(StatusCode::FORBIDDEN),
                };
                // A page an agent's program opened shows what the person may see, but never acts in their name and never
                // reads what they typed and did not send.
                if let Some(why) = agent {
                    // Nor an invitation's line: it is a secret, and an agent that has it can bring someone in.
                    let shows = if post {
                        path == "/api/bye" || foryou::ours(&path)
                    } else {
                        !drafts::ours(&path) && !invited::secret(&path)
                    };
                    if !shows {
                        super::log(&format!("a page an agent's program opened was refused {path}: {why}"));
                        return said_no(anyhow!(AGENT_PAGE));
                    }
                }
                if post {
                    let max = match path.as_str() {
                        RECORD_CHECK => MAX_RECORD_BODY,
                        WRITE_SEND => MAX_WRITE_BODY,
                        crate::daemon::writing::PATH => crate::daemon::writing::MAX_BODY,
                        _ => MAX_BODY,
                    };
                    let body = match read_body(body, max).await {
                        Ok(b) => b,
                        Err(s) => return refuse(s),
                    };
                    // A window this request opens shows its code on this page (`confirm::FROM_PAGE`).
                    super::confirm::FROM_PAGE.scope((), self.web_post(&token, conn, &path, &body)).await
                } else {
                    self.web_get(&token, conn, &path, &query(&parts.uri)).await
                }
            }
        }
    }

    /// `/claim`: a live, unused launch code gets the page and a new token. A code used before is refused, and the page
    /// it was claimed for is closed (its token no longer works, and what it joined or was let do ends): two programs
    /// claimed one launch, and one of them was not the person's browser.
    ///
    /// `again`: the page reloaded (`again_page`) shows the code it comes back with (`Page::bye`), which it held in
    /// memory alone until it went. While Huddle still knows that page (`PAGE_GRACE_MS` after its stream closed), the
    /// code gets the same page back under a new token and key: the same connection, so what it joined and was let do
    /// stays, and the old token opens nothing from then on. A code is taken once; a later use finds no page, but for the
    /// one that came with it and whose event stream never opened (`Page::came`).
    fn web_claim(self: &Arc<Self>, body: &[u8]) -> Response {
        let form = String::from_utf8_lossy(body);
        let field = |name: &str| {
            form.split('&')
                .filter_map(|kv| kv.split_once('='))
                .find(|(k, _)| *k == name)
                .map(|(_, v)| percent_decode(v))
        };
        let again = field("again").filter(|c| is_hex128(c));
        // A whole address pasted into the launch page's box (`https://.../#c=CODE`) gives its code.
        let code = field("code").and_then(|v| {
            let v = v.trim().to_ascii_lowercase();
            let c = v.rsplit_once("#c=").map_or(v.as_str(), |(_, c)| c);
            Some(c.get(..32).unwrap_or(c).to_string()).filter(|c| is_hex128(c))
        });
        if again.is_none() && code.is_none() {
            return notice(
                StatusCode::FORBIDDEN,
                "This is not a code Huddle gave.",
                &format!("A code is the 32 letters and digits after #c= in the address huddle page printed. {AGAIN}"),
            );
        }
        let now = now_ms();
        let conn = self.web_conn();
        let mut dropped = None;
        let claimed = {
            let mut w = self.web.lock().unwrap();
            if let Some(again) = &again {
                let old = w
                    .pages
                    .iter()
                    .find(|(_, p)| &p.bye.0 == again || !p.streamed && p.came.contains(again))
                    .map(|(t, _)| t.clone());
                match old.and_then(|t| w.pages.remove(&t)) {
                    Some(was) => {
                        w.again_at = None;
                        let (token, key) = (random_hex(), random_hex());
                        let mut page = Page::new(was.conn, key.clone(), now);
                        // A page an agent's program opened stays one that acts for nobody.
                        page.agent = was.agent;
                        // Shown a code from before its own, it may be the later of two requests to go: see `Page::came`.
                        page.came = vec![again.clone()];
                        if was.bye.0 != *again {
                            page.came = was.came;
                            page.came.push(was.bye.0);
                            let over = page.came.len().saturating_sub(MAX_CAME);
                            page.came.drain(1..1 + over);
                        }
                        let back = page.back();
                        w.pages.insert(token.clone(), page);
                        Ok((token, key, None, (None, None), back, true))
                    }
                    None => Err((
                        "This page closed.",
                        "It was closed too long ago to come back by itself (half a minute), or Huddle started again \
                         since. AGAIN",
                    )),
                }
            } else {
                let code = code.clone().expect("one of the two, above");
                let state = w.launches.get(&code).map(|l| (l.claimed.clone(), now - l.at < LAUNCH_MS));
                match state {
                    _ if w.pages.len() >= MAX_PAGES => Err((
                        "Too many Huddle pages are open.",
                        "Too many Huddle pages are open on this computer. Close one, then open Huddle again.",
                    )),
                    Some((None, true)) => {
                        let (token, key) = (random_hex(), random_hex());
                        let l = w.launches.get_mut(&code).expect("looked up above");
                        l.claimed = Some(token.clone());
                        let (file, join, go) = (l.file.clone(), l.join.clone(), l.go.clone());
                        let mut page = Page::new(conn, key.clone(), now);
                        page.agent = l.agent.clone();
                        let back = page.back();
                        w.pages.insert(token.clone(), page);
                        Ok((token, key, Some(file), (join, go), back, false))
                    }
                    Some((Some(t), _)) => {
                        dropped = w.pages.remove(&t).map(|p| p.conn);
                        Err((
                            "This code was used once already.",
                            "A Huddle page opens once from each code, and the page it opened was closed, in case it \
                             was not yours. AGAIN",
                        ))
                    }
                    Some((None, false)) => Err(("This code is too old.", "AGAIN")),
                    None => Err((
                        "This code opens no page now.",
                        "It was used already, or it is from before Huddle last started. AGAIN",
                    )),
                }
            }
        };
        self.web_standing();
        // Claimed while this daemon makes way for the next one (its pages handed over already): handed over too.
        let leaving = self.web.lock().unwrap().leaving;
        if let (Ok(_), Some(stopped)) = (&claimed, leaving) {
            self.hand_over(stopped);
        }
        if let Some(c) = dropped {
            self.drop_conn(c);
        }
        match claimed {
            Ok((token, key, file, (join, go), back, again)) => {
                // A page back from a reload keeps its own connection: the one made for this claim is not needed.
                if again {
                    self.inner.lock().unwrap().conns.remove(&conn);
                }
                if let Some(f) = file {
                    let _ = std::fs::remove_file(f);
                }
                let nonce = random_hex();
                let boot = json!({
                    "token": token,
                    "me": self.person,
                    "machine": self.machine,
                    "join": join.map(|(h, s)| json!({ "host": h, "session": s })),
                    "go": go,
                    "back": back,
                    "again": again,
                });
                let mut r = full(StatusCode::OK, "text/html; charset=utf-8", page_html(&nonce, &key, &boot));
                r = secure(r, Some(&nonce));
                r
            }
            Err((h1, why)) => {
                self.inner.lock().unwrap().conns.remove(&conn);
                notice(StatusCode::FORBIDDEN, h1, &why.replace("AGAIN", AGAIN))
            }
        }
    }

    async fn web_get(self: &Arc<Self>, token: &str, conn: u64, path: &str, q: &HashMap<String, String>) -> Response {
        match path {
            "/events" => self.web_events(token, conn),
            "/api/view" => {
                let since = q.get("since").and_then(|s| s.parse().ok());
                let session = q.get("session").filter(|s| !s.is_empty() && s.len() <= 200).cloned();
                match self.page_view(since, session) {
                    Ok(v) => reply_json(v),
                    Err(e) => said_no(e),
                }
            }
            "/api/diff" => {
                let (Some(session), Some(turn), Some(path)) = (
                    q.get("session"),
                    q.get("turn").and_then(|t| t.parse::<i64>().ok()),
                    q.get("path").filter(|p| p.len() <= 4096),
                ) else {
                    return refuse(StatusCode::NOT_FOUND);
                };
                match self.turn_diff(session, turn, path, q.get("whole").is_some_and(|w| w == "1")).await {
                    Ok(v) => reply_json(v),
                    Err(e) => said_no(e),
                }
            }
            p if p.starts_with("/api/passkey/") => match self.passkey_api(p, None) {
                Some(v) => reply_json(v),
                None => refuse(StatusCode::NOT_FOUND),
            },
            "/api/team" => reply_json(self.page_team()),
            // Places (`web/parts.rs`): Find, a folder's page, what changed while you were away, a teammate's session.
            "/api/find" | "/api/folder" | "/api/away" | "/api/theirs" => {
                let since = q.get("since").and_then(|s| s.parse::<i64>().ok());
                let arg = |k: &str| q.get(k).filter(|v| v.len() <= 4096).cloned().unwrap_or_default();
                let r = match path {
                    "/api/find" => self.page_find(&arg("q")),
                    "/api/folder" => self.page_folder_place(&arg("repo"), &arg("dir"), since).await,
                    "/api/away" => self.page_away(since),
                    _ => self.page_theirs(&arg("session"), since),
                };
                match r {
                    Ok(v) => reply_json(v),
                    Err(e) => said_no(e),
                }
            }
            // The fonts' licence, for the About line.
            "/api/licence" => reply_json(json!({ "text": include_str!("../web/OFL.txt") })),
            "/api/record/rows" => {
                // `days`: 1, 7 or 0 for all (a day is 24 hours back from now); or `since`, the page's own start of a day.
                let since = match (q.get("since").and_then(|s| s.parse::<i64>().ok()), q.get("days")) {
                    (Some(s), _) => s,
                    (None, Some(d)) => match d.parse::<i64>() {
                        Ok(0) => 0,
                        Ok(n @ 1..=366) => now_ms() - n * 86_400_000,
                        _ => return refuse(StatusCode::BAD_REQUEST),
                    },
                    (None, None) => 0,
                };
                match self.page_record_rows(since) {
                    Ok(v) => reply_json(v),
                    Err(e) => said_no(e),
                }
            }
            // The files connecting each agent found here would change (`web/agentfiles.rs`), for the first screens.
            "/api/agents/files" => match self.page_agent_files().await {
                Ok(v) => reply_json(v),
                Err(e) => said_no(e),
            },
            // What a day or a week of a project came to (`web/sum.rs`): `from` and `to` are the page's own days, in ms.
            "/api/sum" => {
                let name = |k: &str| q.get(k).filter(|p| !p.is_empty() && p.len() <= 100).cloned();
                let scope = match (name("project"), name("person"), q.get("all").is_some_and(|v| v == "1")) {
                    (Some(p), None, false) => sum::SumScope::Project(p),
                    (None, Some(p), false) => sum::SumScope::Person(p),
                    (None, None, true) => sum::SumScope::All,
                    _ => return refuse(StatusCode::BAD_REQUEST),
                };
                let (Some(from), Some(to)) = (
                    q.get("from").and_then(|s| s.parse::<i64>().ok()),
                    q.get("to").and_then(|s| s.parse::<i64>().ok()),
                ) else {
                    return refuse(StatusCode::BAD_REQUEST);
                };
                match self.page_sum(scope, from, to) {
                    Ok(v) => reply_json(v),
                    Err(e) => said_no(e),
                }
            }
            // Finding something again in what this computer keeps (`web/find.rs`): words, then narrowing.
            "/api/search" => {
                let text = |k: &str| q.get(k).filter(|v| !v.is_empty() && v.len() <= 400).cloned();
                let num = |k: &str| q.get(k).and_then(|v| v.parse::<i64>().ok());
                let ask = crate::proto::FindAsk {
                    q: text("q").unwrap_or_default(),
                    person: text("person"),
                    project: text("project"),
                    repo: text("repo"),
                    branch: text("branch"),
                    file: text("file"),
                    session: text("session"),
                    kind: text("kind"),
                    from: num("from"),
                    to: num("to"),
                    limit: num("limit").and_then(|n| usize::try_from(n).ok()),
                };
                match self.search(&ask) {
                    Ok(v) => reply_json(v),
                    Err(e) => said_no(e),
                }
            }
            // "Check it" beside a folder typed for a new session (`web/folder.rs`)
            "/api/folders/check" => {
                let Some(f) = q.get("folder").filter(|f| !f.is_empty() && f.len() <= 4096) else {
                    return refuse(StatusCode::BAD_REQUEST);
                };
                match self.page_folder_check(f, q.get("remote").map(String::as_str).filter(|r| r.len() <= 4096)) {
                    Ok(v) => reply_json(v),
                    Err(e) => said_no(e),
                }
            }
            "/api/feed" => {
                let num = |k: &str| q.get(k).and_then(|s| s.parse::<i64>().ok());
                match self.page_feed(num("after").unwrap_or(0), num("since").unwrap_or(0)) {
                    Ok(v) => reply_json(v),
                    Err(e) => said_no(e),
                }
            }
            "/api/team/days" => match self.page_team_days() {
                Ok(v) => reply_json(v),
                Err(e) => said_no(e),
            },
            "/api/confirm" => {
                let Some(t) = q.get("ticket").filter(|t| t.len() <= 64) else { return refuse(StatusCode::NOT_FOUND) };
                match self.confirm_wait(t, 0).await {
                    Ok(s) => {
                        let mut v = json!(s);
                        self.invited_confirm(t, &mut v);
                        reply_json(v)
                    }
                    Err(e) => said_no(e),
                }
            }
            crate::daemon::writing::PATH => reply_json(self.writing_get(q.get("session").map_or("", |s| s.as_str()))),
            crate::daemon::point::PATH => reply_json(self.point_get(q.get("session").map_or("", |s| s.as_str()))),
            p if super::decide::ours(p) => self.record9_get(q).map_or_else(said_no, reply_json),
            p if follow::ours(p) => self.web_follow_get(conn, p, q).await,
            p if invited::ours(p) => self.web_invited_get(p, q).await,
            p if foryou::ours(p) => self.web_foryou_get(q),
            p if strip::ours(p) => self.web_strip_get(),
            p if tasks::ours(p) => self.web_tasks_get(q),
            p if drafts::ours(p) => self.web_drafts_get(),
            p if approve::ours(p) => self.web_approve_get(q),
            longer::PATH => self.web_longer_get(q),
            "/api/mailboxes" => self.boxes_list().map(|l| reply_json(json!(l))).unwrap_or_else(said_no),
            "/api/access" | "/api/keys" | "/api/reach" | "/api/report" | "/api/projects/loosens" => {
                self.web_rights_get(path, q).await.unwrap_or_else(|| refuse(StatusCode::NOT_FOUND))
            }
            _ => match self.web_write_get(conn, path, q).await {
                Some(r) => r,
                None => self.web_actions_get(path, q).await.unwrap_or_else(|| refuse(StatusCode::NOT_FOUND)),
            },
        }
    }

    async fn web_post(self: &Arc<Self>, token: &str, conn: u64, path: &str, body: &[u8]) -> Response {
        fn parse<T: serde::de::DeserializeOwned>(b: &[u8]) -> Option<T> {
            serde_json::from_slice(b).ok()
        }
        let confirm = |r: Result<ConfirmStarted>| match r {
            Ok(c) => reply_json(json!({ "confirm": c })),
            Err(e) => said_no(e),
        };
        match path {
            "/api/passkey/finish" => match self.passkey_finish_web(body).await {
                Some(v) => reply_json(v),
                None => refuse(StatusCode::BAD_REQUEST),
            },
            p if p.starts_with("/api/passkey/") => match self.passkey_api(p, Some(body)) {
                Some(v) => reply_json(v),
                None => refuse(StatusCode::BAD_REQUEST),
            },
            "/api/bye" => {
                if let Some(p) = self.web.lock().unwrap().pages.get_mut(token) {
                    p.said_bye = Some(now_ms());
                }
                reply_json(json!({}))
            }
            p if super::decide::ours(p) => self.record9_post(p, body).map_or_else(said_no, reply_json),
            "/api/act" => {
                let Some(b) = parse::<ActBody>(body) else { return refuse(StatusCode::BAD_REQUEST) };
                if let crate::live::Action::Leave = b.action {
                    self.joined_conn_leave(conn);
                    return reply_json(json!({ "said": "You left." }));
                }
                match self.live_act_on(conn, Some(b.session), b.action, true).await {
                    Ok(a) => reply_json(json!(a)),
                    Err(e) => said_no(e),
                }
            }
            "/api/live/may" => {
                let Some(b) = parse::<MayBody>(body) else { return refuse(StatusCode::BAD_REQUEST) };
                let action = crate::live::Action::May { person: b.person, may: b.may };
                match self.live_act_on(conn, Some(b.session), action, true).await {
                    Ok(a) => reply_json(json!(a)),
                    Err(e) => said_no(e),
                }
            }
            "/api/view-act" => {
                let Some(b) = parse::<ViewActBody>(body) else { return refuse(StatusCode::BAD_REQUEST) };
                // From the page, refusing a held message is at once ("less at once", docs/page.md), and kept as this
                // page's refusal, which every page shows; passing it on still takes the person's code in a window.
                if let crate::history::ViewAction::Held { id, pass: false } = &b.action {
                    return match self.settle_by(std::slice::from_ref(id), false, &self.page_refuser(conn)) {
                        Ok(0) => said_no(anyhow!("That message is no longer held.")),
                        Ok(_) => reply_json(json!({ "said": "Refused." })),
                        Err(e) => said_no(e),
                    };
                }
                match self.view_act(b.action).await {
                    Ok(a) => reply_json(json!(a)),
                    Err(e) => said_no(e),
                }
            }
            "/api/start" => {
                let Some(b) = parse::<StartBody>(body) else { return refuse(StatusCode::BAD_REQUEST) };
                let program = self.agent_bin("claude").map(|p| p.display().to_string());
                let env: Vec<(String, String)> = std::env::vars().collect();
                confirm(self.live_start(Some(conn), &b.session, env, program, b.from_now).await)
            }
            "/api/bind" => {
                let Some(b) = parse::<SessionBody>(body) else { return refuse(StatusCode::BAD_REQUEST) };
                confirm(self.live_bind(conn, Some(&b.session)))
            }
            "/api/join" => {
                let Some(b) = parse::<JoinBody>(body) else { return refuse(StatusCode::BAD_REQUEST) };
                match self.join_session(conn, &b.host, &b.session).await {
                    Ok(v) => {
                        // Joined from what the host wrote about it: that is seen (write.rs, `seen_from`).
                        if v.joined {
                            self.seen_from(&v.host, now_ms(), |s| {
                                s.place.as_ref().is_some_and(|p| p.session == v.session)
                            });
                        }
                        reply_json(json!({ "joined": v }))
                    }
                    Err(e) => said_no(e),
                }
            }
            "/api/grant" => {
                let Some(b) = parse::<GrantBody>(body) else { return refuse(StatusCode::BAD_REQUEST) };
                let right = match b.right.as_str() {
                    "watch-full" => crate::grant::Right::WatchFull,
                    "drive" => crate::grant::Right::Drive,
                    "approve" => crate::grant::Right::Approve,
                    _ => return refuse(StatusCode::BAD_REQUEST),
                };
                confirm(self.grant_issue_from_page(&b.to, right, None, Some(b.project), b.minutes.clamp(1, 24 * 60)))
            }
            crate::daemon::writing::PATH => reply_json(self.writing_post(body)),
            crate::daemon::point::PATH => reply_json(self.point_post(body)),
            p if follow::ours(p) => self.web_follow_post(conn, p, body).await,
            p if invited::ours(p) => self.web_invited_post(token, conn, p, body).await,
            p if foryou::ours(p) => self.web_foryou_post(token, p, body),
            p if strip::ours(p) => self.web_strip_post(p, body).await,
            p if tasks::ours(p) => self.web_tasks_post(body).await,
            p if drafts::ours(p) => self.web_drafts_post(body),
            p if approve::ours(p) => self.web_approve_post(p, body),
            longer::PATH => self.web_longer_post(body),
            "/api/mailboxes" => match parse::<crate::boxes::BoxChange>(body) {
                Some(c) if c.name.len() <= 64 && c.to.as_ref().is_none_or(|t| t.len() <= 64) => {
                    self.boxes_change(c).map(|d| reply_json(json!(d))).unwrap_or_else(said_no)
                }
                _ => refuse(StatusCode::BAD_REQUEST),
            },
            _ => match path.strip_prefix("/api/team/") {
                Some(what) => self.web_team(token, what, body).await,
                None => match self.web_write_post(conn, path, body).await {
                    Some(r) => r,
                    None => self
                        .web_actions_post(token, conn, path, body)
                        .await
                        .unwrap_or_else(|| refuse(StatusCode::NOT_FOUND)),
                },
            },
        }
    }

    /// What going live with the session `id` here would meet, as the page reads it.
    fn ready_of(&self, id: &str) -> Value {
        let (state, why) = self.live_ready(id);
        // What people who join would see: its earlier turns kept here (0 with history off).
        let earlier = self.earlier_kept(id, i64::MAX);
        json!({ "state": state, "why": why, "earlier": earlier, "history": self.history_on() })
    }

    /// The project view as the page reads it: the daemon's view, and for each of this person's sessions here what
    /// going live would meet.
    fn page_view(&self, since: Option<i64>, session: Option<String>) -> Result<Value> {
        let view = self.view(since, None, session)?;
        let live: Vec<Value> = self.live_roles().into_iter().map(|(s, r)| json!({ "session": s, "role": r })).collect();
        let mut ready = serde_json::Map::new();
        // A session that ended in its terminal is the one that can go live, so ended ones count too (the latest 40,
        // a choice: each is a look at its transcript and the processes).
        let mut n = 0;
        for s in view.sessions.iter().rev() {
            let agent_ok = s.agent == crate::agent::CLAUDE_CODE || s.agent == crate::agent::CODEX;
            if s.mine && !s.live && agent_ok && s.machine == self.machine && n < 40 {
                n += 1;
                ready.insert(s.id.clone(), self.ready_of(&s.id));
            }
        }
        // Before there is a team, the view says so.
        let team = self.team_state().map(|t| t.shown_name());
        // Which Huddle answers: a page that sees it change knows Huddle started again, and that the live sessions it
        // showed and this one does not run ended with the one before.
        // Places (`web/parts.rs`): how near each session is, and what the page's rule needs.
        let mut view = serde_json::to_value(view)?;
        self.places_view(&mut view);
        Ok(json!({ "view": view, "live": live, "ready": ready, "team": team, "up": *UP }))
    }

    /// `GET /events`: newline-separated JSON, as things happen: each live session's new events (`live`), that the
    /// project view changed (`view`), and a `ping` now and then.
    fn web_events(self: &Arc<Self>, token: &str, conn: u64) -> Response {
        {
            let mut w = self.web.lock().unwrap();
            let Some(p) = w.pages.get_mut(token) else { return refuse(StatusCode::FORBIDDEN) };
            if p.streams >= MAX_STREAMS {
                return refuse(StatusCode::TOO_MANY_REQUESTS);
            }
            p.streams += 1;
            p.streamed = true;
        }
        let (tx, rx) = mpsc::channel::<Bytes>(64);
        // Writing together: changes to the boxes shown in live sessions, as they come (`writing`).
        self.writing_feed(tx.clone());
        self.point_feed(tx.clone());
        self.tasks_feed(tx.clone());
        // Working together's strip, on the same stream: at once, then each time it changes (docs/together.md).
        let (d, strip_tx) = (self.clone(), tx.clone());
        tokio::spawn(async move { d.together_feed(&strip_tx, |v| v["k"] = json!("strip")).await });
        let (d, token) = (self.clone(), token.to_string());
        tokio::spawn(async move {
            d.web_stream(&token, conn, &tx).await;
            let at = now_ms();
            let idle = {
                let mut w = d.web.lock().unwrap();
                w.pages.get_mut(&token).is_some_and(|p| {
                    p.streams = p.streams.saturating_sub(1);
                    p.idle_since = at;
                    p.streams == 0
                })
            };
            // The page's last stream closed: for a live session it is no view from now, not once its token goes.
            if idle {
                d.live_conn_idle(conn, at);
            }
        });
        let stream = futures_lite::stream::unfold(rx, |mut rx| async move {
            rx.recv().await.map(|b| (Ok::<_, Infallible>(Frame::data(b)), rx))
        });
        let mut r = hyper::Response::new(StreamBody::new(stream).boxed_unsync());
        r.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static("application/x-ndjson"));
        // A proxy in front (nginx, an ingress) would hold the stream back to fill its buffer.
        r.headers_mut().insert("x-accel-buffering", HeaderValue::from_static("no"));
        secure(r, None)
    }

    async fn web_stream(&self, token: &str, conn: u64, tx: &mpsc::Sender<Bytes>) {
        let line = |v: Value| {
            let mut s = serde_json::to_vec(&v).expect("json");
            s.push(b'\n');
            Bytes::from(s)
        };
        let mut after: HashMap<String, u64> = HashMap::new();
        let mut said: HashMap<String, LiveSaid> = HashMap::new();
        // Sessions whose end this page was sent: live again, theirs is a new run, numbered from 1 again.
        let mut over: HashSet<String> = HashSet::new();
        let mut view_hash: Option<blake3::Hash> = None;
        let mut view_at = tokio::time::Instant::now() - Duration::from_secs(VIEW_CHECK_SECS);
        let mut rights = self.rights_moved.load(std::sync::atomic::Ordering::Relaxed);
        let mut ping_at = tokio::time::Instant::now();
        // What is for the person: told to this page from now on (`foryou`); what waits, at once.
        let (mut told_after, mut told_hash) = (self.foryou_seq(), None);
        let mut confirms = self.confirm_moves.load(std::sync::atomic::Ordering::Relaxed);
        let mut said_bye = false;
        let mut pieces_sent = HashMap::new();
        // Said in the first line too: the team may have been made between the page's first look and this stream.
        let mut in_team = self.net().is_some();
        if tx.send(line(json!({ "k": "hello", "team": in_team }))).await.is_err() {
            return;
        }
        loop {
            // Restarting: the page's code to come back with, once. A stop says nothing: the stream ends.
            let bye = {
                let w = self.web.lock().unwrap();
                w.pages.get(token).filter(|_| w.leaving == Some(false)).map(|p| p.bye.clone())
            };
            if let Some((code, answer)) = bye.filter(|_| !said_bye) {
                said_bye = true;
                let id = code_id(&code);
                if tx.send(line(json!({ "k": "restart", "code": code, "id": id, "answer": answer }))).await.is_err() {
                    return;
                }
            }
            let woke = self.live_changed.notified();
            tokio::pin!(woke);
            woke.as_mut().enable();
            // Huddle went into a team without starting again (`teamops::go_in`): a page that still offers to start or
            // join one, in another tab or while a command did it, goes on from there.
            if !std::mem::replace(&mut in_team, self.net().is_some())
                && in_team
                && tx.send(line(json!({ "k": "team" }))).await.is_err()
            {
                return;
            }
            let confirmed = self.confirm_done.notified();
            tokio::pin!(confirmed);
            confirmed.as_mut().enable();
            // A window of Huddle's was answered or closed: the page asks about its own at once, rather than at its next
            // look, and says so. Counted, as another thing told in the same moment may be what ended the wait below.
            let moves = self.confirm_moves.load(std::sync::atomic::Ordering::Relaxed);
            if std::mem::replace(&mut confirms, moves) != moves
                && tx.send(line(json!({ "k": "confirm" }))).await.is_err()
            {
                return;
            }
            let told = self.foryou_changed.notified();
            tokio::pin!(told);
            told.as_mut().enable();
            if let Some(v) = self.foryou_stream(&mut told_after, &mut told_hash) {
                if tx.send(line(v)).await.is_err() {
                    return;
                }
                // What it is drawn with is read again now, not at the next look.
                view_at = tokio::time::Instant::now() - Duration::from_secs(VIEW_CHECK_SECS);
            }
            // A right came or went (this page's waiters above were registered first: none is missed).
            let moved = self.rights_moved.load(std::sync::atomic::Ordering::Relaxed);
            if std::mem::replace(&mut rights, moved) != moved {
                view_at = tokio::time::Instant::now() - Duration::from_secs(VIEW_CHECK_SECS);
            }
            // A press on a notification, brought up on this page (it acts for the person): where it goes.
            let go = self.web.lock().unwrap().gos.remove(token);
            if let Some(go) = go
                && tx.send(line(json!({ "k": "go", "go": go }))).await.is_err()
            {
                return;
            }
            let ids: HashSet<String> = self.live_ids().into_iter().collect();
            for id in &ids {
                let mut from = after.get(id).copied().unwrap_or(0);
                let Ok(mut page) = self.live_page(Some(conn), Some(id), from) else { continue };
                if page.role == "starting" {
                    continue;
                }
                // Ended, and live again (Huddle there started again, or its host went live again): sent whole.
                if !page.ended && over.remove(id) && from > 0 {
                    from = 0;
                    let Ok(p) = self.live_page(Some(conn), Some(id), 0) else { continue };
                    page = p;
                }
                if page.ended {
                    over.insert(id.clone());
                }
                let mine = page.mine.last().map_or(0, |r| r.id);
                // (whether another page or terminal acts is part of it: a page that only watches says so at once)
                let state = (
                    page.acting,
                    page.bound,
                    (page.lost, page.quiet),
                    page.earlier,
                    mine,
                    page.window.is_some(),
                    page.others_act,
                    page.left_at,
                );
                if from > 0 && page.items.is_empty() && said.get(id) == Some(&state) {
                    continue;
                }
                said.insert(id.clone(), state);
                after.insert(id.clone(), page.last.max(from));
                let mut v = json!(page);
                v["k"] = json!("live");
                v["s"] = json!(id);
                // Its host reads what they can do next with the words that it ended, not after them.
                if page.ended && page.role == "host" {
                    v["ready"] = self.ready_of(id);
                }
                if tx.send(line(v)).await.is_err() {
                    return;
                }
            }
            // The agent's words as they are written (`live::pieces`): only what this page has not drawn.
            for id in &ids {
                if let Some(v) = self.piece_line(id, &mut pieces_sent)
                    && tx.send(line(v)).await.is_err()
                {
                    return;
                }
            }
            // Sessions no longer live here: the page hears it once.
            let gone: Vec<String> = after.keys().filter(|k| !ids.contains(*k)).cloned().collect();
            for id in gone {
                after.remove(&id);
                said.remove(&id);
                over.remove(&id);
                if tx.send(line(json!({ "k": "gone", "s": id }))).await.is_err() {
                    return;
                }
            }
            if view_at.elapsed() >= Duration::from_secs(VIEW_CHECK_SECS) {
                view_at = tokio::time::Instant::now();
                if let Ok(mut v) = self.page_view(None, None) {
                    v["view"]["now"] = json!(0);
                    v["view"]["since"] = json!(0);
                    v["view"]["until"] = json!(0);
                    // Who is online too: a teammate's computer that goes to sleep or wakes changes what the team
                    // screen says, though no session changed.
                    let mut on: Vec<String> =
                        self.machines().into_iter().filter(|m| m.online).map(|m| m.endpoint).collect();
                    on.sort();
                    v["online"] = json!(on);
                    // Rights given, taken back, dropped or run out: the rights screen draws them again.
                    let rights: Vec<(String, crate::proto::GrantState)> =
                        self.grants_list(true).unwrap_or_default().into_iter().map(|g| (g.id, g.state)).collect();
                    v["rights"] = json!(rights);
                    let h = blake3::hash(&serde_json::to_vec(&v).unwrap_or_default());
                    if view_hash.is_some_and(|o| o != h) && tx.send(line(json!({ "k": "view" }))).await.is_err() {
                        return;
                    }
                    view_hash = Some(h);
                }
            }
            if ping_at.elapsed() >= Duration::from_secs(PING_SECS) {
                ping_at = tokio::time::Instant::now();
                if tx.send(line(json!({ "k": "ping" }))).await.is_err() {
                    return;
                }
            }
            if tx.is_closed() {
                return;
            }
            tokio::select! {
                _ = woke => {}
                _ = told => {}
                _ = confirmed => {}
                _ = tokio::time::sleep(Duration::from_secs(1)) => {}
            }
        }
    }

    /// Before a restart: gives each open page a reconnect code and answer (said on its stream, and in the reply to the
    /// page that asked for the restart) and writes the hand-over file. False when no page is open, or the file could not
    /// be written (the pages then see Huddle stop, as before).
    pub(super) fn web_hand_over(&self) -> bool {
        self.hand_over(false)
    }

    /// Before `huddle stop`: as a restart, but the pages hear nothing (their stream ends, and they say Huddle
    /// stopped), and the next daemon, whenever it starts, takes them back on the same port.
    pub(super) fn web_hand_over_stopping(&self) -> bool {
        self.hand_over(true)
    }

    fn hand_over(&self, stopped: bool) -> bool {
        let (dir, over) = {
            let mut w = self.web.lock().unwrap();
            let Some(port) = w.server.as_ref().map(|s| s.port) else { return false };
            // A page the daemon before this one handed over, and which has not come back yet (this daemon restarts
            // again at once, as when it learns at start that its computer was taken out of the team), is handed on.
            let now = now_ms();
            let waiting: Vec<HandedPage> = w
                .resumes
                .iter()
                .filter(|(_, r)| r.claimed.is_none() && now - r.at < LAUNCH_MS)
                .map(|(hash, r)| HandedPage {
                    hash: hash.clone(),
                    answer: r.answer.clone(),
                    key: r.key.clone(),
                    agent: r.agent.clone(),
                })
                .collect();
            let launches: Vec<HandedLaunch> = if stopped {
                Vec::new()
            } else {
                w.launches
                    .iter()
                    .filter(|(_, l)| l.claimed.is_none() && now - l.at < LAUNCH_MS)
                    .map(|(code, l)| HandedLaunch {
                        code: code.clone(),
                        file: l.file.clone(),
                        at: l.at,
                        join: l.join.clone(),
                        go: l.go.clone(),
                        agent: l.agent.clone(),
                    })
                    .collect()
            };
            if w.pages.is_empty() && waiting.is_empty() && launches.is_empty() {
                return false;
            }
            // Each page keeps the code it was given with its token: a second restart asked for before this one is
            // done, too.
            let pages = w
                .pages
                .values()
                .map(|p| HandedPage {
                    hash: code_id(&p.bye.0),
                    answer: p.bye.1.clone(),
                    key: p.key.clone(),
                    agent: p.agent.clone(),
                })
                .chain(waiting)
                .collect();
            w.leaving = Some(stopped && w.leaving != Some(false));
            let dir = w.dir.clone().unwrap_or_else(|| crate::paths::home().join("live"));
            (dir, HandOver { port, at: now_ms(), stopped, pages, launches })
        };
        let written = (|| -> Result<()> {
            std::fs::create_dir_all(&dir)?;
            #[cfg(unix)]
            crate::util::chmod(&dir, 0o700)?;
            crate::util::write_private(&dir.join(HAND_OVER_FILE), &serde_json::to_vec(&over)?)?;
            Ok(())
        })();
        if let Err(e) = written {
            super::log(&format!("pages not handed over: {e:#}"));
            self.web.lock().unwrap().leaving = None;
            return false;
        }
        self.live_changed.notify_waiters();
        true
    }

    /// Writes the standing hand-over (see `STANDING_FILE`) for the pages open now, or removes it when none is.
    fn web_standing(&self) {
        let (dir, over) = {
            let w = self.web.lock().unwrap();
            let dir = w.dir.clone().unwrap_or_else(|| crate::paths::home().join("live"));
            let over = w.server.as_ref().filter(|_| !w.pages.is_empty()).map(|s| HandOver {
                port: s.port,
                at: now_ms(),
                stopped: true,
                pages: w
                    .pages
                    .values()
                    .map(|p| HandedPage {
                        hash: code_id(&p.bye.0),
                        answer: p.bye.1.clone(),
                        key: p.key.clone(),
                        agent: p.agent.clone(),
                    })
                    .collect(),
                launches: Vec::new(),
            });
            (dir, over)
        };
        let file = dir.join(STANDING_FILE);
        let Some(over) = over else {
            let _ = std::fs::remove_file(&file);
            return;
        };
        let written = (|| -> Result<()> {
            std::fs::create_dir_all(&dir)?;
            #[cfg(unix)]
            crate::util::chmod(&dir, 0o700)?;
            crate::util::write_private(&file, &serde_json::to_vec(&over)?)?;
            Ok(())
        })();
        if let Err(e) = written {
            super::log(&format!("open pages not written down: {e:#}"));
        }
    }

    /// The code and answer the page with `token` was given for this restart, if any.
    fn web_bye(&self, token: &str) -> Option<Value> {
        let w = self.web.lock().unwrap();
        w.leaving.is_some().then(|| w.pages.get(token).map(Page::back)).flatten()
    }

    /// At start: the pages the daemon before this one handed over, on the port they know. The file goes at once,
    /// read or not; an old one, or a port this daemon cannot have, brings no page back.
    pub(super) async fn web_take_over(self: &Arc<Self>, after: bool) {
        let Some(dir) = self.web.lock().unwrap().dir.clone() else { return };
        // The socket itself, from the daemon before this one: what waits on it is answered here.
        #[cfg(unix)]
        let passed = after.then(handed_listener).flatten();
        #[cfg(not(unix))]
        let passed: Option<std::net::TcpListener> = {
            let _ = after;
            None
        };
        let passed = passed.and_then(|l| {
            l.set_nonblocking(true).ok()?;
            tokio::net::TcpListener::from_std(l).ok()
        });
        // A daemon that handed over leaves the hand-over file; one that ended without a stop, only the standing one.
        let (file, standing) = (dir.join(HAND_OVER_FILE), dir.join(STANDING_FILE));
        let bytes = std::fs::read(&file).or_else(|_| std::fs::read(&standing));
        let _ = std::fs::remove_file(&file);
        let _ = std::fs::remove_file(&standing);
        // Nothing handed over, but the socket was: served all the same, so nothing that waits on it hangs.
        let serve_passed = |d: &Arc<Self>, l: Option<tokio::net::TcpListener>| {
            if let Some(l) = l
                && let Err(e) = d.web_serve(l)
            {
                super::log(&format!("the page's socket not taken over: {e:#}"));
            }
        };
        let Ok(bytes) = bytes else { return serve_passed(self, passed) };
        let Ok(over) = serde_json::from_slice::<HandOver>(&bytes) else {
            super::log("hand-over file unreadable: no page comes back");
            return serve_passed(self, passed);
        };
        let now = now_ms();
        let age = now - over.at;
        if !(0..if over.stopped { STOPPED_KEEP_MS } else { LAUNCH_MS }).contains(&age)
            || (over.pages.is_empty() && over.launches.is_empty())
        {
            return serve_passed(self, passed);
        }
        let passed = match passed {
            Some(l) if l.local_addr().is_ok_and(|a| a.port() == over.port) => Some(l),
            other => {
                serve_passed(self, other);
                None
            }
        };
        let listener = match passed {
            Some(l) => l,
            None => match bind_again(over.port).await {
                Some(l) => l,
                None => return super::log(&format!("port {} is taken: open pages do not come back", over.port)),
            },
        };
        // After a stop, the pages have as long from now as after a restart.
        let at = if over.stopped { now } else { over.at };
        {
            let mut w = self.web.lock().unwrap();
            for p in over.pages.into_iter().filter(|p| is_hex128(&p.answer) && is_hex128(&p.key)) {
                w.resumes.insert(p.hash, Resume { key: p.key, answer: p.answer, at, claimed: None, agent: p.agent });
            }
            // A launch keeps the time it began: it is good for as long as it was.
            for l in over.launches.into_iter().filter(|l| is_hex128(&l.code)) {
                w.launches.insert(
                    l.code,
                    Launch { file: l.file, at: l.at, claimed: None, join: l.join, go: l.go, agent: l.agent },
                );
            }
        }
        if let Err(e) = self.web_serve(listener) {
            self.web.lock().unwrap().resumes.clear();
            super::log(&format!("pages not taken over: {e:#}"));
        }
    }

    /// `/resume`: a code handed over by the daemon before this one gets a new token, once. A code used before is
    /// refused, and the page it reconnected is closed, as for a launch code claimed twice.
    ///
    /// The page first sends only the code's id, and sends the code once the answer comes back right: a program that
    /// took the port in the gap cannot answer, so it never learns a code it could take to the next daemon once it lets
    /// the port go. The id alone opens nothing.
    fn web_resume(self: &Arc<Self>, body: &[u8]) -> Response {
        let now = now_ms();
        let (code, id) = match serde_json::from_slice::<ResumeBody>(body) {
            Ok(ResumeBody { code: Some(c), id: None }) if is_hex128(&c) => (c, None),
            Ok(ResumeBody { code: None, id: Some(i) }) if i.len() == 64 && i.bytes().all(|b| b.is_ascii_hexdigit()) => {
                (String::new(), Some(i))
            }
            _ => return refuse(StatusCode::FORBIDDEN),
        };
        if let Some(id) = id {
            let w = self.web.lock().unwrap();
            return match w.resumes.get(&id) {
                Some(r) if r.claimed.is_none() && now - r.at < LAUNCH_MS => reply_json(json!({ "answer": r.answer })),
                _ => refuse(StatusCode::FORBIDDEN),
            };
        }
        let hash = code_id(&code);
        let mut dropped = None;
        let got = {
            let mut w = self.web.lock().unwrap();
            let full = w.pages.len() >= MAX_PAGES;
            match w.resumes.get_mut(&hash) {
                Some(r) if r.claimed.is_none() && now - r.at < LAUNCH_MS && !full => {
                    let token = random_hex();
                    r.claimed = Some(token.clone());
                    let (key, answer, agent) = (r.key.clone(), r.answer.clone(), r.agent.clone());
                    Some((token, key, answer, agent))
                }
                Some(r) => {
                    if let Some(t) = r.claimed.clone() {
                        dropped = w.pages.remove(&t).map(|p| p.conn);
                    }
                    None
                }
                None => None,
            }
        };
        if let Some(c) = dropped {
            self.drop_conn(c);
        }
        let Some((token, key, answer, agent)) = got else { return refuse(StatusCode::FORBIDDEN) };
        let conn = self.web_conn();
        let mut page = Page::new(conn, key, now);
        page.agent = agent;
        let back = page.back();
        self.web.lock().unwrap().pages.insert(token.clone(), page);
        self.web_standing();
        reply_json(
            json!({ "token": token, "answer": answer, "me": self.person, "machine": self.machine, "back": back }),
        )
    }

    /// Whether the daemon's connection `conn` is a Huddle page's (else a terminal's).
    pub(super) fn web_has_page(&self, conn: u64) -> bool {
        self.web.lock().unwrap().pages.values().any(|p| p.conn == conn)
    }

    /// The port the last server here had, if one did.
    fn web_last_port(&self) -> Option<u16> {
        let dir = self.web.lock().unwrap().dir.clone().unwrap_or_else(|| crate::paths::home().join("live"));
        std::fs::read_to_string(dir.join(PORT_FILE)).ok()?.trim().parse().ok().filter(|p| *p != 0)
    }

    /// Before an exit: no new connection is taken, so the next daemon can have the port.
    pub(super) fn web_stop(&self) {
        if let Some(s) = self.web.lock().unwrap().server.take() {
            s.accept.abort();
        }
    }

    /// Leaving a join from a page: the one that joined it, or another of this person's pages here.
    fn joined_conn_leave(&self, conn: u64) {
        if self.joined_conn_closed(conn) || self.joined_leave_here() {
            self.live_guest_left(false);
        }
    }
}

mod actions;
mod agentfiles;
mod approve;
pub(super) mod computer;
pub(super) mod days;
mod drafts;
mod feed;
mod longer;
pub(super) use drafts::forget_file as forget_drafts_file;
mod folder;
mod follow;
mod foryou;
mod invited;
pub(super) mod lifecycle;
mod parts;
mod record;
mod rights;
pub(super) use rights::rule_words as rights_rule_words;
/// A gate rule in the page's words, for Huddle's window too (`approver`).
pub(super) use rights::rule_words;
mod search;
mod strip;
mod sum;
mod tasks;
#[cfg(test)]
mod tests;
mod words;
pub(super) mod write;
