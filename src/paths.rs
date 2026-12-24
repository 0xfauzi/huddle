//! Where Huddle keeps its state: `~/.huddle`, or `HUDDLE_HOME` (handy for running two "machines" side by side). On
//! Windows, `~` is the profile folder.

use std::path::{Path, PathBuf};

pub fn user_home() -> PathBuf {
    std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" })
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("/"))
}

/// A setting from the environment: `HUDDLE_<name>`.
pub fn env_var(name: &str) -> Result<String, std::env::VarError> {
    std::env::var(format!("HUDDLE_{name}"))
}

pub fn env_var_os(name: &str) -> Option<std::ffi::OsString> {
    std::env::var_os(format!("HUDDLE_{name}"))
}

/// Whether an end-to-end test turned the feature `name` off on this machine (`HUDDLE_TEST_NO_FEATURE=<name>`), so that
/// it stands in for an older Huddle: it neither announces the feature nor sends its frames. Debug builds only: release
/// builds have no such path, and the name is not in a release binary (CI checks).
pub fn test_no_feature(name: &str) -> bool {
    #[cfg(debug_assertions)]
    if let Some(off) = env_var_os("TEST_NO_FEATURE") {
        return off.to_str() == Some(name);
    }
    let _ = name;
    false
}

pub fn home() -> PathBuf {
    env_var_os("HOME").map_or_else(|| user_home().join(".huddle"), PathBuf::from)
}

/// What the state files are called in the home: `network.db`, `network.sock`.
const STEM: &str = "network";

/// `~/.huddle/network.sock`, unless that is too long for a Unix socket address (104 bytes on macOS): then a
/// short path in a private `/tmp/huddle-<uid>` directory, derived from the home directory so every client
/// agrees on it.
#[cfg(unix)]
pub fn socket() -> PathBuf {
    socket_in(&home())
}

#[cfg(unix)]
fn socket_in(home: &Path) -> PathBuf {
    let path = home.join(format!("{STEM}.sock"));
    if path.as_os_str().len() < 100 {
        return path;
    }
    short_dir().join(format!("{:016x}.sock", hash(&path)))
}

/// A named pipe, named for the home directory so every client agrees on it.
#[cfg(windows)]
pub fn socket() -> PathBuf {
    pipe_in(&home())
}

/// Named for the directory as Windows knows it, not as it was spelled: `C:/Users/alex/.huddle` and
/// `c:\users\alex\.huddle\` are one directory, with one lock file, so they must be one pipe. (Before the
/// directory exists, as spelled; the daemon creating it names the pipe by what it then finds.)
#[cfg(windows)]
fn pipe_in(home: &Path) -> PathBuf {
    let stem = "huddle";
    let dir = home.canonicalize().unwrap_or_else(|_| home.to_path_buf());
    let dir = dir.to_str().and_then(|s| s.strip_prefix(r"\\?\")).map_or(dir.clone(), PathBuf::from);
    PathBuf::from(format!(r"\\.\pipe\{stem}-{:016x}", hash(&dir)))
}

/// FNV-1a: stable across builds, unlike `DefaultHasher`.
fn hash(path: &Path) -> u64 {
    path.as_os_str()
        .as_encoded_bytes()
        .iter()
        .fold(0xcbf29ce484222325u64, |h, &b| (h ^ b as u64).wrapping_mul(0x100000001b3))
}

#[cfg(unix)]
fn short_dir() -> PathBuf {
    PathBuf::from(format!("/tmp/huddle-{}", unsafe { libc::getuid() }))
}

/// Makes sure the socket's directory exists and that nobody else can get at it.
#[cfg(unix)]
pub fn ensure_socket_dir() -> std::io::Result<()> {
    use std::os::unix::fs::{DirBuilderExt, MetadataExt};
    let dir = socket().parent().map(PathBuf::from).unwrap_or_else(home);
    if dir != short_dir() {
        return ensure_home();
    }
    let _ = std::fs::DirBuilder::new().mode(0o700).create(&dir);
    let meta = std::fs::symlink_metadata(&dir)?;
    if !meta.is_dir() || meta.uid() != unsafe { libc::getuid() } || meta.mode() & 0o077 != 0 {
        return Err(std::io::Error::other(format!("{} is not a private directory of yours; remove it", dir.display())));
    }
    Ok(())
}

pub fn db() -> PathBuf {
    home().join(format!("{STEM}.db"))
}

pub fn config() -> PathBuf {
    home().join("config.toml")
}

pub fn log() -> PathBuf {
    home().join("daemon.log")
}

/// What this machine keeps of its person's sessions for the page (`huddle history`): a database, and the snapshot
/// stores of `snapshot`. The folder is the user's only (0700).
pub fn history() -> PathBuf {
    home().join("history")
}

/// Files that came with messages, one folder per message.
pub fn inbox() -> PathBuf {
    home().join("inbox")
}

pub fn lock() -> PathBuf {
    home().join("daemon.lock")
}

/// Left by `huddle stop`, gone when a daemon starts: a Claude Code a live session started does not start Huddle again
/// while it is there (one that crashed, it does).
pub fn stopped_by_hand() -> PathBuf {
    home().join("stopped-by-hand")
}

/// Claude Code's own directory (`CLAUDE_CONFIG_DIR`, else `~/.claude`).
pub fn claude_dir() -> PathBuf {
    std::env::var_os("CLAUDE_CONFIG_DIR").map(PathBuf::from).unwrap_or_else(|| user_home().join(".claude"))
}

/// Claude Code's registry of live sessions, one `<pid>.json` per session.
pub fn claude_sessions() -> PathBuf {
    claude_dir().join("sessions")
}

/// Only for you: mode 0700 (on Windows, the profile folder already is).
pub fn ensure_home() -> std::io::Result<()> {
    let mut dir = std::fs::DirBuilder::new();
    #[cfg(unix)]
    std::os::unix::fs::DirBuilderExt::mode(&mut dir, 0o700);
    dir.recursive(true).create(home())
}

#[cfg(test)]
mod tests {
    #[test]
    #[cfg(windows)]
    fn every_spelling_of_the_home_names_one_pipe() {
        let dir = std::env::temp_dir().join(format!("huddle-home-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let spelled = dir.to_str().unwrap();
        let slashes = spelled.replace('\\', "/");
        let shouting = format!("{}\\", spelled.to_uppercase());
        assert_eq!(super::pipe_in(&dir), super::pipe_in(std::path::Path::new(&slashes)));
        assert_eq!(super::pipe_in(&dir), super::pipe_in(std::path::Path::new(&shouting)));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
