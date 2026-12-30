//! What this machine keeps of its person's sessions for Huddle's page (the history step): the turns of their own
//! sessions and of the sessions they host or join live, with the lines each turn changed. Kept in its own SQLite
//! file, `<state>/history/history.db` (0600, in a 0700 folder), for `history.keep_days` days (0 keeps nothing).
//! `huddle history clear` deletes it. Nothing here is read by the network layer; one part goes to another computer,
//! through the daemon: a live session's earlier turns, to a guest who joined it (`History::earlier_turns`, sent by
//! `Daemon::take_live_earlier_ask` after its checks, through `live::earlier_for_guest`). A guest's machine keeps
//! what it got as the session's turns (`History::earlier_turn`).
//!
//! Also the types of the project view (`Request::View`), which reads this, the activity log, the mail kept for it
//! (`Store::mail_kept`), and the team. A session's turns, prompts, replies, tools, requests and drivers are only ever
//! read for a session this person is in (`History::role`); every other session shows only what the activity log
//! already shares.

use anyhow::Result;
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use std::path::Path;

/// The longest prompt or reply kept, in characters (a choice); longer ones are cut, with `CUT`.
pub const MAX_TEXT: usize = 64 * 1024;
/// The longest tool input or request kept (a choice).
pub const MAX_SHOWN: usize = 4000;
/// The most tool calls, requests and files kept per turn (choices); beyond, they are counted only.
pub const MAX_TOOLS: usize = 1000;
pub const MAX_REQUESTS: usize = 200;
pub const MAX_FILES: usize = 2000;
/// The most turns kept in all (a choice): the oldest go first.
pub const MAX_TURNS: i64 = 200_000;
/// What a cut text ends with.
pub const CUT: &str = " [cut]";

/// Why a turn has no line counts, or that it has them (`Turn::lines`).
pub mod lines {
    /// Counted from snapshots before and after it.
    pub const COUNTED: &str = "counted";
    /// The turn has not ended, or its snapshot after has not finished.
    pub const PENDING: &str = "pending";
    /// The session's folder is in no git repository (or the repository is the home folder or above it).
    pub const NO_GIT: &str = "no-git";
    /// The snapshot before the turn took longer than the turn waits for it.
    pub const LATE: &str = "late";
    /// A snapshot failed: git is missing, or failed, or was stopped at its limit.
    pub const FAILED: &str = "failed";
    /// The session is another person's (a joined session): its files are on their computer.
    pub const REMOTE: &str = "remote";
    /// Huddle saw the turn end but not start (it started before the daemon did, say).
    pub const UNKNOWN: &str = "unknown";
}

/// A text cut to `max` characters, marked.
pub fn cut(text: &str, max: usize) -> String {
    if text.chars().count() > max {
        format!("{}{CUT}", text.chars().take(max).collect::<String>())
    } else {
        text.to_string()
    }
}

const SCHEMA: &str = "
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS sessions (
    session TEXT PRIMARY KEY,
    role TEXT NOT NULL,
    host TEXT NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    agent TEXT NOT NULL DEFAULT '',
    repo TEXT,
    work TEXT,
    first_at INTEGER NOT NULL,
    last_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS turns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session TEXT NOT NULL,
    source TEXT NOT NULL,
    by TEXT,
    suggested_by TEXT,
    started_at INTEGER NOT NULL,
    ended_at INTEGER,
    how TEXT,
    prompt TEXT,
    reply TEXT,
    lines TEXT NOT NULL,
    store TEXT,
    before_tree TEXT,
    after_tree TEXT,
    snap_ms INTEGER,
    hidden_files INTEGER NOT NULL DEFAULT 0,
    more_files INTEGER NOT NULL DEFAULT 0,
    more_tools INTEGER NOT NULL DEFAULT 0,
    stopped TEXT,
    changed INTEGER NOT NULL DEFAULT 0,
    UNIQUE (session, started_at, source)
);
CREATE INDEX IF NOT EXISTS turns_session ON turns (session, started_at);
CREATE INDEX IF NOT EXISTS turns_started ON turns (started_at);
CREATE TABLE IF NOT EXISTS tools (
    turn INTEGER NOT NULL,
    call TEXT NOT NULL,
    name TEXT NOT NULL,
    shown TEXT,
    ok INTEGER,
    at INTEGER NOT NULL,
    PRIMARY KEY (turn, call)
);
CREATE TABLE IF NOT EXISTS requests (
    turn INTEGER NOT NULL,
    request TEXT NOT NULL,
    kind TEXT NOT NULL,
    tool TEXT NOT NULL,
    shown TEXT,
    at INTEGER NOT NULL,
    outcome TEXT,
    by TEXT,
    answered_at INTEGER,
    PRIMARY KEY (turn, request)
);
CREATE TABLE IF NOT EXISTS files (
    turn INTEGER NOT NULL,
    path TEXT NOT NULL,
    added INTEGER,
    removed INTEGER,
    shape TEXT,
    whole TEXT,
    PRIMARY KEY (turn, path)
);
CREATE TABLE IF NOT EXISTS marks (
    session TEXT NOT NULL,
    at INTEGER NOT NULL,
    kind TEXT NOT NULL,
    person TEXT NOT NULL DEFAULT '',
    UNIQUE (session, at, kind, person)
);
CREATE TABLE IF NOT EXISTS notes (
    session TEXT NOT NULL,
    at INTEGER NOT NULL,
    kind TEXT NOT NULL,
    by TEXT NOT NULL DEFAULT '',
    text TEXT NOT NULL DEFAULT '',
    UNIQUE (session, at, kind, by)
);
";

/// How a session is this person's: `own` (theirs, on this machine, from its hooks), `host` (theirs, hosted live
/// here) or `guest` (another person's, joined live from here).
pub const ROLES: [&str; 3] = ["own", "host", "guest"];

/// A turn that a search found (`History::find_turns`), with its session.
#[derive(Debug, Clone, Default)]
pub struct FoundTurn {
    pub id: i64,
    pub session: String,
    pub source: String,
    pub by: Option<String>,
    pub at: i64,
    pub prompt: Option<String>,
    pub reply: Option<String>,
    pub branch: Option<String>,
    pub role: String,
    pub host: String,
    pub label: String,
    pub agent: String,
    pub repo: Option<String>,
    pub files: Vec<String>,
}

/// A session as kept.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SessionRow {
    pub session: String,
    pub role: String,
    pub host: String,
    pub label: String,
    pub agent: String,
    pub repo: Option<String>,
    pub first_at: i64,
    pub last_at: i64,
}

/// A turn as kept.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Turn {
    pub id: i64,
    pub session: String,
    /// `own` (a turn of the person's own session, from its hooks), `host`, `guest`, `self` or `terminal` (live).
    pub source: String,
    pub by: Option<String>,
    pub suggested_by: Option<String>,
    /// The host changed the suggestion before sending it: the words are the host's.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub changed: bool,
    pub started_at: i64,
    pub ended_at: Option<i64>,
    /// `done`, `interrupted`, `failed`, or None while it runs (or when its end was not seen).
    pub how: Option<String>,
    pub prompt: Option<String>,
    /// No person asked for this turn: the agent's own program set it going, and `prompt` says with what.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub woke: bool,
    pub reply: Option<String>,
    /// One of [`lines`].
    pub lines: String,
    /// How long its snapshots took, together, in ms.
    pub snap_ms: Option<i64>,
    /// Changed files whose names the redaction rules hide: counted, not named.
    pub hidden_files: i64,
    /// Changed files and tool calls beyond the caps: counted only.
    pub more_files: i64,
    pub more_tools: i64,
    /// Why a guest's turn was stopped when the wheel came back to the host, in the words the live session said it
    /// ("bob's computer stopped answering"), kept so that a later change of hands, or a restart, never says another.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stopped: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ToolRow {
    pub call: String,
    pub name: String,
    pub shown: Option<String>,
    /// Whether it worked; None: not known (the hook says nothing of it, or it has not finished).
    pub ok: Option<bool>,
    pub at: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RequestRow {
    pub request: String,
    pub kind: String,
    pub tool: String,
    pub shown: Option<String>,
    pub at: i64,
    pub outcome: Option<String>,
    pub by: Option<String>,
    pub answered_at: Option<i64>,
}

/// Where a turn's snapshots are (`History::snap_trees`).
#[derive(Debug, Clone, PartialEq)]
pub struct SnapTrees {
    pub session: String,
    pub store: Option<String>,
    pub before: Option<String>,
    pub after: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct FileRow {
    pub path: String,
    /// None for a binary file.
    pub added: Option<i64>,
    pub removed: Option<i64>,
    /// The shape of the change (`crate::live::shape_of_diff`), what a guest's page draws: on the host's machine from
    /// its snapshots, on a guest's as the host sent it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shape: Option<String>,
    /// The shape of the whole file after the turn (`crate::live::whole_shape`), what a guest's File draws: the lines
    /// around the change and the turn that wrote each, never their text.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub whole: Option<String>,
}

/// Something a person wrote down in a session (`History::note`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Note {
    pub at: i64,
    pub kind: String,
    pub by: String,
    pub text: String,
}

/// A mark on a session's strand.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Mark {
    pub at: i64,
    /// `driver` (person: the guest who drives, empty for the host), `joined`, `left`.
    pub kind: String,
    pub person: String,
}

/// What is kept, counted (`huddle history`).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Stats {
    pub keep_days: u32,
    pub sessions: i64,
    pub turns: i64,
    pub messages: i64,
    /// Bytes on disk: the database with its log, and the snapshot stores.
    pub db_bytes: u64,
    pub snapshot_bytes: u64,
    pub oldest: Option<i64>,
}

pub struct History {
    db: Connection,
    path: Option<std::path::PathBuf>,
}

/// A turn's words as they are read, and whether its agent's own program set it going rather than a person
/// ([`crate::doing::woke`]). They are kept as they came.
fn told(prompt: Option<String>) -> (Option<String>, bool) {
    match prompt.as_deref().and_then(crate::doing::woke) {
        Some(w) => (Some(w), true),
        None => (prompt, false),
    }
}

fn turn_row(r: &rusqlite::Row) -> rusqlite::Result<Turn> {
    let (prompt, woke) = told(r.get(8)?);
    Ok(Turn {
        id: r.get(0)?,
        session: r.get(1)?,
        source: r.get(2)?,
        by: r.get(3)?,
        suggested_by: r.get(4)?,
        started_at: r.get(5)?,
        ended_at: r.get(6)?,
        how: r.get(7)?,
        prompt,
        woke,
        reply: r.get(9)?,
        lines: r.get(10)?,
        snap_ms: r.get(11)?,
        hidden_files: r.get(12)?,
        more_files: r.get(13)?,
        more_tools: r.get(14)?,
        stopped: r.get(15)?,
        changed: r.get(16)?,
    })
}

const TURN_COLS: &str = "id, session, source, by, suggested_by, started_at, ended_at, how, prompt, reply, lines, \
                         snap_ms, hidden_files, more_files, more_tools, stopped, changed";

impl History {
    /// The database at `path`, made 0600 in a 0700 folder.
    pub fn open(path: &Path) -> Result<History> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
            #[cfg(unix)]
            crate::util::chmod(dir, 0o700)?;
        }
        let db = Connection::open(path)?;
        let h = History::init(db, Some(path.to_path_buf()))?;
        #[cfg(unix)]
        for suffix in ["", "-wal", "-shm"] {
            let mut p = path.as_os_str().to_owned();
            p.push(suffix);
            let p = std::path::PathBuf::from(p);
            if p.exists() {
                crate::util::chmod(&p, 0o600)?;
            }
        }
        Ok(h)
    }

    /// One in memory, for tests and for a daemon that could not open its file.
    pub fn memory() -> History {
        History::init(Connection::open_in_memory().expect("an in-memory database"), None).expect("the schema")
    }

    fn init(db: Connection, path: Option<std::path::PathBuf>) -> Result<History> {
        db.execute_batch(SCHEMA)?;
        // A file kept before shapes were: the column comes in empty.
        let has_shape: bool =
            db.query_row("SELECT count(*) FROM pragma_table_info('files') WHERE name = 'shape'", [], |r| {
                r.get::<_, i64>(0)
            })? > 0;
        if !has_shape {
            db.execute_batch("ALTER TABLE files ADD COLUMN shape TEXT;")?;
        }
        // And before whole shapes were.
        let has_whole: bool =
            db.query_row("SELECT count(*) FROM pragma_table_info('files') WHERE name = 'whole'", [], |r| {
                r.get::<_, i64>(0)
            })? > 0;
        if !has_whole {
            db.execute_batch("ALTER TABLE files ADD COLUMN whole TEXT;")?;
        }
        // And before a stopped turn kept why it was stopped.
        let has_stopped: bool =
            db.query_row("SELECT count(*) FROM pragma_table_info('turns') WHERE name = 'stopped'", [], |r| {
                r.get::<_, i64>(0)
            })? > 0;
        if !has_stopped {
            db.execute_batch("ALTER TABLE turns ADD COLUMN stopped TEXT;")?;
        }
        // And before a turn kept that its suggestion was changed.
        let has_changed: bool =
            db.query_row("SELECT count(*) FROM pragma_table_info('turns') WHERE name = 'changed'", [], |r| {
                r.get::<_, i64>(0)
            })? > 0;
        if !has_changed {
            db.execute_batch("ALTER TABLE turns ADD COLUMN changed INTEGER NOT NULL DEFAULT 0;")?;
        }
        // And before a turn kept the branch it began on (search narrows by it; older turns say it is not known).
        let has_branch: bool =
            db.query_row("SELECT count(*) FROM pragma_table_info('turns') WHERE name = 'branch'", [], |r| {
                r.get::<_, i64>(0)
            })? > 0;
        if !has_branch {
            db.execute_batch("ALTER TABLE turns ADD COLUMN branch TEXT;")?;
        }
        // Deleted rows are overwritten, not just let go.
        db.execute_batch("PRAGMA secure_delete = ON;")?;
        Ok(History { db, path })
    }

    /// Records that `s` is a session of this person's in the role `s.role`, or that it is still going. A session
    /// kept as `own` that goes live becomes `host`; one kept as `guest` never becomes this person's own.
    pub fn session(&self, s: &SessionRow) -> Result<()> {
        if !ROLES.contains(&s.role.as_str()) {
            anyhow::bail!("not a role: {}", s.role);
        }
        self.db.execute(
            "INSERT INTO sessions (session, role, host, label, agent, repo, first_at, last_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
             ON CONFLICT (session) DO UPDATE SET
               role = CASE WHEN role = 'guest' OR ?2 = 'guest' THEN role
                           WHEN ?2 = 'host' THEN 'host' ELSE role END,
               label = CASE WHEN ?4 = '' THEN label ELSE ?4 END,
               agent = CASE WHEN ?5 = '' THEN agent ELSE ?5 END,
               repo = coalesce(?6, repo),
               last_at = max(last_at, ?7)",
            params![s.session, s.role, s.host, s.label, s.agent, s.repo, s.last_at],
        )?;
        Ok(())
    }

    /// The last moment kept of `session` here (a view of it, a turn's start or end, a mark), if it is kept.
    pub fn last_at(&self, session: &str) -> Result<Option<i64>> {
        Ok(self
            .db
            .query_row(
                "SELECT max(last_at,
                            coalesce((SELECT max(coalesce(ended_at, started_at)) FROM turns WHERE session = ?1), 0),
                            coalesce((SELECT max(at) FROM marks WHERE session = ?1), 0))
                 FROM sessions WHERE session = ?1",
                [session],
                |r| r.get(0),
            )
            .optional()?)
    }

    /// The session `session` began no later than `at` (an earlier turn of a joined session came in).
    pub fn session_began(&self, session: &str, at: i64) -> Result<()> {
        self.db.execute("UPDATE sessions SET first_at = min(first_at, ?2) WHERE session = ?1", params![session, at])?;
        Ok(())
    }

    /// How this person is in `session`, if they are.
    pub fn role(&self, session: &str) -> Result<Option<(String, String)>> {
        Ok(self
            .db
            .query_row("SELECT role, host FROM sessions WHERE session = ?1", [session], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()?)
    }

    /// The sessions this person is in that had a turn or were seen from `since` on, before `until`.
    pub fn sessions_between(&self, since: i64, until: i64) -> Result<Vec<SessionRow>> {
        let mut st = self.db.prepare_cached(
            "SELECT session, role, host, label, agent, repo, first_at, last_at FROM sessions
             WHERE last_at >= ?1 AND first_at < ?2 ORDER BY first_at LIMIT 1000",
        )?;
        let rows = st.query_map(params![since, until], session_row)?.collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    /// The turn's words are the host's, made from a suggestion they changed.
    pub fn turn_changed(&self, id: i64) -> Result<()> {
        self.db.execute("UPDATE turns SET changed = 1 WHERE id = ?1", params![id])?;
        Ok(())
    }

    /// A turn begins (once: the same session, time and source is the same turn, so a replayed event adds nothing).
    /// Returns its id.
    #[allow(clippy::too_many_arguments)]
    pub fn turn_start(
        &self,
        session: &str,
        source: &str,
        by: Option<&str>,
        suggested_by: Option<&str>,
        at: i64,
        prompt: Option<&str>,
        lines: &str,
    ) -> Result<i64> {
        self.db.execute(
            "INSERT OR IGNORE INTO turns (session, source, by, suggested_by, started_at, prompt, lines)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![session, source, by, suggested_by, at, prompt.map(|p| cut(p, MAX_TEXT)), lines],
        )?;
        self.db.execute("UPDATE sessions SET last_at = max(last_at, ?2) WHERE session = ?1", params![session, at])?;
        let id = self.db.query_row(
            "SELECT id FROM turns WHERE session = ?1 AND started_at = ?2 AND source = ?3",
            params![session, at, source],
            |r| r.get(0),
        )?;
        self.cap_turns()?;
        Ok(id)
    }

    fn cap_turns(&self) -> Result<()> {
        let n: i64 = self.db.query_row("SELECT count(*) FROM turns", [], |r| r.get(0))?;
        if n > MAX_TURNS {
            let cutoff: i64 =
                self.db
                    .query_row("SELECT id FROM turns ORDER BY id LIMIT 1 OFFSET ?1", [n - MAX_TURNS], |r| r.get(0))?;
            self.delete_turns_where("id < ?1", params![cutoff])?;
        }
        Ok(())
    }

    /// The branch the turn began on, as its checkout's HEAD said.
    pub fn set_branch(&self, turn: i64, branch: &str) -> Result<()> {
        self.db.execute("UPDATE turns SET branch = ?2 WHERE id = ?1", params![turn, cut(branch, 200)])?;
        Ok(())
    }

    /// The turns that started from `since` on, before `until`, in which every word (lower case) is in the prompt,
    /// the reply or the path of a file it changed, newest first, at most `limit`: a plain scan, measured fast enough
    /// on a large history (`tests/e2e/find_bench.py`), so there is no index to keep and to clear.
    /// Without `text`, the prompt and reply are left out (to count what is kept, not to show it), and the files
    /// are read only with `files`.
    pub fn find_turns(
        &self,
        since: i64,
        until: i64,
        words: &[String],
        limit: usize,
        text: bool,
        files: bool,
    ) -> Result<Vec<FoundTurn>> {
        let cols = if text { "t.prompt, t.reply" } else { "NULL, NULL" };
        let mut sql = format!(
            "SELECT t.id, t.session, t.source, t.by, t.started_at, {cols}, t.branch,
             s.role, s.host, s.label, s.agent, s.repo
             FROM turns t JOIN sessions s ON s.session = t.session WHERE t.started_at >= ?1 AND t.started_at < ?2",
        );
        for i in 0..words.len() {
            let n = i + 3;
            sql.push_str(&format!(
                " AND (instr(lower(coalesce(t.prompt, '')), ?{n}) OR instr(lower(coalesce(t.reply, '')), ?{n})
                 OR EXISTS (SELECT 1 FROM files f WHERE f.turn = t.id AND instr(lower(f.path), ?{n})))"
            ));
        }
        sql.push_str(&format!(" ORDER BY t.started_at DESC LIMIT {}", limit.min(i64::MAX as usize)));
        let mut args: Vec<rusqlite::types::Value> = vec![since.into(), until.into()];
        args.extend(words.iter().map(|w| rusqlite::types::Value::Text(w.clone())));
        let mut st = self.db.prepare(&sql)?;
        let mut out: Vec<FoundTurn> = st
            .query_map(rusqlite::params_from_iter(args), |r| {
                Ok(FoundTurn {
                    id: r.get(0)?,
                    session: r.get(1)?,
                    source: r.get(2)?,
                    by: r.get(3)?,
                    at: r.get(4)?,
                    prompt: told(r.get(5)?).0,
                    reply: r.get(6)?,
                    branch: r.get(7)?,
                    role: r.get(8)?,
                    host: r.get(9)?,
                    label: r.get(10)?,
                    agent: r.get(11)?,
                    repo: r.get(12)?,
                    files: Vec::new(),
                })
            })?
            .collect::<rusqlite::Result<_>>()?;
        let mut fs = self.db.prepare_cached("SELECT path FROM files WHERE turn = ?1 ORDER BY path")?;
        for t in out.iter_mut().filter(|_| files) {
            t.files = fs.query_map([t.id], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
        }
        Ok(out)
    }

    /// The turn of `session` that has not ended, the latest.
    pub fn open_turn(&self, session: &str) -> Result<Option<i64>> {
        Ok(self
            .db
            .query_row(
                "SELECT id FROM turns WHERE session = ?1 AND ended_at IS NULL ORDER BY started_at DESC, id DESC LIMIT 1",
                [session],
                |r| r.get(0),
            )
            .optional()?)
    }

    pub fn set_prompt(&self, turn: i64, prompt: &str) -> Result<()> {
        self.db.execute("UPDATE turns SET prompt = ?2 WHERE id = ?1", params![turn, cut(prompt, MAX_TEXT)])?;
        Ok(())
    }

    pub fn set_reply(&self, turn: i64, reply: &str) -> Result<()> {
        self.db.execute("UPDATE turns SET reply = ?2 WHERE id = ?1", params![turn, cut(reply, MAX_TEXT)])?;
        Ok(())
    }

    /// The turn ended (its first end counts).
    pub fn turn_end(&self, turn: i64, at: i64, how: &str) -> Result<()> {
        self.db.execute(
            "UPDATE turns SET ended_at = ?2, how = ?3 WHERE id = ?1 AND ended_at IS NULL",
            params![turn, at, how],
        )?;
        Ok(())
    }

    /// Why the turn was stopped (the first reason counts: a later change of hands is not why it stopped).
    pub fn turn_stopped(&self, turn: i64, why: &str) -> Result<()> {
        self.db
            .execute("UPDATE turns SET stopped = ?2 WHERE id = ?1 AND stopped IS NULL", params![turn, cut(why, 300)])?;
        Ok(())
    }

    pub fn set_lines(&self, turn: i64, lines: &str) -> Result<()> {
        self.db.execute("UPDATE turns SET lines = ?2 WHERE id = ?1", params![turn, lines])?;
        Ok(())
    }

    /// The snapshot before the turn: its store and tree.
    pub fn snap_before(&self, turn: i64, store: &str, tree: &str, ms: i64) -> Result<()> {
        self.db.execute(
            "UPDATE turns SET store = ?2, before_tree = ?3, snap_ms = coalesce(snap_ms, 0) + ?4 WHERE id = ?1",
            params![turn, store, tree, ms],
        )?;
        Ok(())
    }

    /// A kept turn's session and its snapshot store and trees, where they were taken.
    pub fn snap_trees(&self, turn: i64) -> Result<Option<SnapTrees>> {
        Ok(self
            .db
            .query_row("SELECT session, store, before_tree, after_tree FROM turns WHERE id = ?1", [turn], |r| {
                Ok(SnapTrees { session: r.get(0)?, store: r.get(1)?, before: r.get(2)?, after: r.get(3)? })
            })
            .optional()?)
    }

    /// Where the snapshot before the turn is, if it was taken: its store and tree.
    pub fn before(&self, turn: i64) -> Result<Option<(String, String, String)>> {
        Ok(self
            .db
            .query_row("SELECT store, before_tree, lines FROM turns WHERE id = ?1", [turn], |r| {
                Ok((r.get::<_, Option<String>>(0)?, r.get::<_, Option<String>>(1)?, r.get::<_, String>(2)?))
            })
            .optional()?
            .and_then(|(s, t, l)| Some((s?, t?, l))))
    }

    /// The snapshot after the turn, and the files it changed: named ones, and a count of those whose names are
    /// hidden.
    pub fn snap_after(&self, turn: i64, tree: &str, ms: i64, files: &[FileRow], hidden: usize) -> Result<()> {
        let tx = self.db.unchecked_transaction()?;
        tx.execute(
            "UPDATE turns SET after_tree = ?2, snap_ms = coalesce(snap_ms, 0) + ?3, lines = ?4, hidden_files = ?5,
             more_files = ?6 WHERE id = ?1",
            params![turn, tree, ms, lines::COUNTED, hidden as i64, files.len().saturating_sub(MAX_FILES) as i64],
        )?;
        tx.execute("DELETE FROM files WHERE turn = ?1", [turn])?;
        for f in files.iter().take(MAX_FILES) {
            tx.execute(
                "INSERT OR REPLACE INTO files (turn, path, added, removed, shape, whole) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![turn, f.path, f.added, f.removed, f.shape, f.whole],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    /// A joined session's turn: the files it changed, as the host's machine counted them. Its lines stay on the
    /// host's machine (`lines::REMOTE`).
    pub fn guest_files(&self, turn: i64, files: &[FileRow]) -> Result<()> {
        let tx = self.db.unchecked_transaction()?;
        tx.execute(
            "UPDATE turns SET more_files = ?2 WHERE id = ?1",
            params![turn, files.len().saturating_sub(MAX_FILES) as i64],
        )?;
        tx.execute("DELETE FROM files WHERE turn = ?1", [turn])?;
        for f in files.iter().take(MAX_FILES) {
            tx.execute(
                "INSERT OR REPLACE INTO files (turn, path, added, removed, shape, whole) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![turn, f.path, f.added, f.removed, f.shape, f.whole],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    /// A tool call of the turn. `call`: its id, or one made up for a hook that gives none.
    pub fn tool(
        &self,
        turn: i64,
        call: &str,
        name: &str,
        shown: Option<&str>,
        ok: Option<bool>,
        at: i64,
    ) -> Result<()> {
        let n: i64 = self.db.query_row("SELECT count(*) FROM tools WHERE turn = ?1", [turn], |r| r.get(0))?;
        if n as usize >= MAX_TOOLS {
            self.db.execute("UPDATE turns SET more_tools = more_tools + 1 WHERE id = ?1", [turn])?;
            return Ok(());
        }
        self.db.execute(
            "INSERT INTO tools (turn, call, name, shown, ok, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT (turn, call) DO UPDATE SET ok = coalesce(?5, ok)",
            params![turn, call, cut(name, 200), shown.map(|s| cut(s, MAX_SHOWN)), ok, at],
        )?;
        Ok(())
    }

    /// What a tool call ran: its command, or its input.
    pub fn tool_shown(&self, turn: i64, call: &str, shown: &str) -> Result<()> {
        self.db.execute(
            "UPDATE tools SET shown = ?3 WHERE turn = ?1 AND call = ?2",
            params![turn, call, cut(shown, MAX_SHOWN)],
        )?;
        Ok(())
    }

    /// Whether a tool call of the session worked, once it says.
    pub fn tool_done(&self, session: &str, call: &str, ok: bool) -> Result<()> {
        self.db.execute(
            "UPDATE tools SET ok = ?3 WHERE call = ?2 AND turn IN (SELECT id FROM turns WHERE session = ?1)",
            params![session, call, ok],
        )?;
        Ok(())
    }

    pub fn request(&self, turn: i64, request: &str, kind: &str, tool: &str, shown: &str, at: i64) -> Result<()> {
        let n: i64 = self.db.query_row("SELECT count(*) FROM requests WHERE turn = ?1", [turn], |r| r.get(0))?;
        if n as usize >= MAX_REQUESTS {
            return Ok(());
        }
        self.db.execute(
            "INSERT OR IGNORE INTO requests (turn, request, kind, tool, shown, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![turn, cut(request, 200), cut(kind, 32), cut(tool, 200), cut(shown, MAX_SHOWN), at],
        )?;
        Ok(())
    }

    /// A request of the session no longer waits: how, and who answered it.
    pub fn answered(&self, session: &str, request: &str, outcome: &str, by: &str, at: i64) -> Result<()> {
        self.db.execute(
            "UPDATE requests SET outcome = ?3, by = ?4, answered_at = ?5
             WHERE request = ?2 AND outcome IS NULL AND turn IN (SELECT id FROM turns WHERE session = ?1)",
            params![session, request, cut(outcome, 32), cut(by, 64), at],
        )?;
        Ok(())
    }

    /// A call of the session that the project's rule held and nobody allowed (`by`: who refused it, empty when the
    /// wait ran out): kept as a request of the call's turn, of kind `gate`, outcome `denied`, so the turn reads "not
    /// run" later. Nothing is kept for a call not seen here.
    pub fn gate_refused(&self, session: &str, call: &str, by: &str, at: i64) -> Result<()> {
        self.db.execute(
            "INSERT OR IGNORE INTO requests (turn, request, kind, tool, shown, at, outcome, by, answered_at)
             SELECT turn, call, 'gate', name, shown, ?4, 'denied', ?3, ?4 FROM tools
             WHERE call = ?2 AND turn IN (SELECT id FROM turns WHERE session = ?1)
               AND (SELECT count(*) FROM requests r WHERE r.turn = tools.turn) < ?5
             LIMIT 1",
            params![session, cut(call, 200), cut(by, 64), at, MAX_REQUESTS as i64],
        )?;
        Ok(())
    }

    /// Who drove, joined or left, and when.
    pub fn mark(&self, session: &str, at: i64, kind: &str, person: &str) -> Result<()> {
        self.db.execute(
            "INSERT OR IGNORE INTO marks (session, at, kind, person) VALUES (?1, ?2, ?3, ?4)",
            params![session, at, kind, cut(person, 64)],
        )?;
        Ok(())
    }

    pub fn marks(&self, session: &str) -> Result<Vec<Mark>> {
        let mut st =
            self.db.prepare_cached("SELECT at, kind, person FROM marks WHERE session = ?1 ORDER BY at LIMIT 10000")?;
        let rows = st
            .query_map([session], |r| Ok(Mark { at: r.get(0)?, kind: r.get(1)?, person: r.get(2)? }))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    /// Keeps what a person wrote down in `session` (`kind` `decided`: a decision in their own words; `agreed`: they
    /// agreed with the decision written down at `text`, its time; `aside`: a suggestion set aside, `text` its words
    /// and why). Once: the same session, time, kind and person is the same note.
    pub fn note(&self, session: &str, at: i64, kind: &str, by: &str, text: &str) -> Result<()> {
        self.db.execute(
            "INSERT OR IGNORE INTO notes (session, at, kind, by, text) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![session, at, kind, cut(by, 64), cut(text, 2000)],
        )?;
        Ok(())
    }

    pub fn notes(&self, session: &str) -> Result<Vec<Note>> {
        let mut st =
            self.db.prepare_cached("SELECT at, kind, by, text FROM notes WHERE session = ?1 ORDER BY at LIMIT 2000")?;
        let rows = st
            .query_map([session], |r| Ok(Note { at: r.get(0)?, kind: r.get(1)?, by: r.get(2)?, text: r.get(3)? }))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    /// The session as kept, if it is.
    pub fn session_of(&self, session: &str) -> Result<Option<SessionRow>> {
        Ok(self
            .db
            .query_row(
                "SELECT session, role, host, label, agent, repo, first_at, last_at FROM sessions WHERE session = ?1",
                [session],
                session_row,
            )
            .optional()?)
    }

    /// The first thing `session` was asked (its first prompt kept), if any.
    pub fn first_prompt(&self, session: &str) -> Result<Option<String>> {
        Ok(self
            .db
            .query_row(
                "SELECT prompt FROM turns WHERE session = ?1 AND prompt IS NOT NULL AND prompt <> ''
                 ORDER BY started_at, id LIMIT 1",
                [session],
                |r| r.get(0),
            )
            .optional()?)
    }

    /// The turns of `session`, the latest `limit` of them, oldest first.
    pub fn turns(&self, session: &str, limit: usize) -> Result<Vec<Turn>> {
        let mut st = self.db.prepare_cached(&format!(
            "SELECT * FROM (SELECT {TURN_COLS} FROM turns WHERE session = ?1 ORDER BY started_at DESC, id DESC LIMIT ?2)
             ORDER BY started_at, id"
        ))?;
        let rows = st.query_map(params![session, limit as i64], turn_row)?.collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    /// When each kept turn of `session` began, and on which branch where that was kept, oldest first.
    pub fn turn_branches(&self, session: &str) -> Result<Vec<(i64, Option<String>)>> {
        let mut st = self
            .db
            .prepare_cached("SELECT started_at, branch FROM turns WHERE session = ?1 ORDER BY started_at, id")?;
        let rows = st.query_map([session], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    /// One kept turn.
    pub fn turn(&self, id: i64) -> Result<Option<Turn>> {
        Ok(self.db.query_row(&format!("SELECT {TURN_COLS} FROM turns WHERE id = ?1"), [id], turn_row).optional()?)
    }

    /// The turns of `session` that started before `started_before` with an id in the open range (`after`,
    /// `before`), newest (highest id) first, at most `limit`: one page of what a guest who joins is sent.
    pub fn earlier_turns(
        &self,
        session: &str,
        started_before: i64,
        after: Option<i64>,
        before: Option<i64>,
        limit: usize,
    ) -> Result<Vec<Turn>> {
        let mut st = self.db.prepare_cached(&format!(
            "SELECT {TURN_COLS} FROM turns WHERE session = ?1 AND started_at < ?2 AND id > ?3 AND id < ?4
             ORDER BY id DESC LIMIT ?5"
        ))?;
        let rows = st
            .query_map(
                params![session, started_before, after.unwrap_or(i64::MIN), before.unwrap_or(i64::MAX), limit as i64],
                turn_row,
            )?
            .collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    /// How many turns of `session` started before `started_before` and have an id of at least `from` (all of them
    /// for None).
    pub fn earlier_count(&self, session: &str, started_before: i64, from: Option<i64>) -> Result<i64> {
        Ok(self.db.query_row(
            "SELECT count(*) FROM turns WHERE session = ?1 AND started_at < ?2 AND id >= ?3",
            params![session, started_before, from.unwrap_or(i64::MIN)],
            |r| r.get(0),
        )?)
    }

    /// Keeps a turn of a session joined from here that its host's machine sent from before the join
    /// (`live::EarlierTurn`), with its tools and its changed files' names and line counts. A turn this machine
    /// already has (the same session, start and source, say from the live stream) is left as it is. Whether it was
    /// new.
    pub fn earlier_turn(&self, session: &str, t: &crate::live::EarlierTurn) -> Result<bool> {
        let had: Option<i64> = self
            .db
            .query_row(
                "SELECT id FROM turns WHERE session = ?1 AND started_at = ?2 AND source = ?3",
                params![session, t.at, t.source],
                |r| r.get(0),
            )
            .optional()?;
        if had.is_some() {
            return Ok(false);
        }
        let lines = if t.lines.is_empty() { lines::REMOTE } else { t.lines.as_str() };
        let prompt = (!t.prompt.is_empty()).then_some(t.prompt.as_str());
        let id =
            self.turn_start(session, &t.source, t.by.as_deref(), t.suggested_by.as_deref(), t.at, prompt, lines)?;
        if t.changed {
            self.turn_changed(id)?;
        }
        if !t.reply.is_empty() {
            self.set_reply(id, &t.reply)?;
        }
        if let (Some(end), Some(how)) = (t.end, t.how.as_deref()) {
            self.turn_end(id, end, how)?;
        }
        for (i, x) in t.tools.iter().enumerate() {
            self.tool(id, &format!("earlier-{i}"), &x.name, Some(&x.shown), x.ok, t.at)?;
        }
        let tx = self.db.unchecked_transaction()?;
        tx.execute(
            "UPDATE turns SET hidden_files = ?2, more_files = ?3, more_tools = more_tools + ?4 WHERE id = ?1",
            params![id, t.hidden_files, t.more_files, t.more_tools],
        )?;
        for f in t.files.iter().take(MAX_FILES) {
            tx.execute(
                "INSERT OR REPLACE INTO files (turn, path, added, removed, shape, whole) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![
                    id,
                    cut(&f.path, MAX_SHOWN),
                    f.added,
                    f.removed,
                    crate::live::shape_join(f.shape.as_deref(), f.at.as_deref()),
                    f.whole.as_deref().and_then(crate::live::whole_clean)
                ],
            )?;
        }
        tx.commit()?;
        Ok(true)
    }

    pub fn turn_count(&self, session: &str) -> Result<i64> {
        Ok(self.db.query_row("SELECT count(*) FROM turns WHERE session = ?1", [session], |r| r.get(0))?)
    }

    pub fn tools(&self, turn: i64) -> Result<Vec<ToolRow>> {
        let mut st =
            self.db.prepare_cached("SELECT call, name, shown, ok, at FROM tools WHERE turn = ?1 ORDER BY at, rowid")?;
        let rows = st
            .query_map([turn], |r| {
                Ok(ToolRow { call: r.get(0)?, name: r.get(1)?, shown: r.get(2)?, ok: r.get(3)?, at: r.get(4)? })
            })?
            .collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    /// How many tool calls the turn has, and how many of them failed.
    pub fn tool_counts(&self, turn: i64) -> Result<(i64, i64)> {
        Ok(self.db.query_row("SELECT count(*), coalesce(sum(ok = 0), 0) FROM tools WHERE turn = ?1", [turn], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })?)
    }

    pub fn requests(&self, turn: i64) -> Result<Vec<RequestRow>> {
        let mut st = self.db.prepare_cached(
            "SELECT request, kind, tool, shown, at, outcome, by, answered_at FROM requests WHERE turn = ?1 ORDER BY at",
        )?;
        let rows = st
            .query_map([turn], |r| {
                Ok(RequestRow {
                    request: r.get(0)?,
                    kind: r.get(1)?,
                    tool: r.get(2)?,
                    shown: r.get(3)?,
                    at: r.get(4)?,
                    outcome: r.get(5)?,
                    by: r.get(6)?,
                    answered_at: r.get(7)?,
                })
            })?
            .collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    pub fn files(&self, turn: i64) -> Result<Vec<FileRow>> {
        let mut st = self.db.prepare_cached(
            "SELECT path, added, removed, shape, whole FROM files WHERE turn = ?1 ORDER BY path LIMIT 5000",
        )?;
        let rows = st
            .query_map([turn], |r| {
                Ok(FileRow {
                    path: r.get(0)?,
                    added: r.get(1)?,
                    removed: r.get(2)?,
                    shape: r.get(3)?,
                    whole: r.get(4)?,
                })
            })?
            .collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    /// The snapshot trees still named by a kept turn, by store: what the stores must keep.
    pub fn trees(&self) -> Result<std::collections::HashMap<String, std::collections::HashSet<String>>> {
        let mut out: std::collections::HashMap<String, std::collections::HashSet<String>> = Default::default();
        let mut st = self.db.prepare("SELECT store, before_tree, after_tree FROM turns WHERE store IS NOT NULL")?;
        let rows = st.query_map([], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?, r.get::<_, Option<String>>(2)?))
        })?;
        for row in rows {
            let (store, a, b) = row?;
            let set = out.entry(store).or_default();
            set.extend(a);
            set.extend(b);
        }
        Ok(out)
    }

    fn delete_turns_where(&self, cond: &str, p: impl rusqlite::Params + Clone) -> Result<usize> {
        let tx = self.db.unchecked_transaction()?;
        for t in ["tools", "requests", "files"] {
            tx.execute(&format!("DELETE FROM {t} WHERE turn IN (SELECT id FROM turns WHERE {cond})"), p.clone())?;
        }
        let n = tx.execute(&format!("DELETE FROM turns WHERE {cond}"), p)?;
        tx.commit()?;
        Ok(n)
    }

    /// Drops what is older than `keep_ms` (all of it for 0): turns that started before then, marks, and sessions
    /// with nothing left and not seen since. Returns the turns dropped.
    pub fn prune(&self, now: i64, keep_ms: i64) -> Result<usize> {
        if keep_ms <= 0 {
            return self.clear();
        }
        let cutoff = now - keep_ms;
        let n = self.delete_turns_where("started_at < ?1", params![cutoff])?;
        self.db.execute("DELETE FROM marks WHERE at < ?1", [cutoff])?;
        self.db.execute("DELETE FROM notes WHERE at < ?1", [cutoff])?;
        self.db.execute(
            "DELETE FROM sessions WHERE last_at < ?1 AND session NOT IN (SELECT session FROM turns)",
            [cutoff],
        )?;
        Ok(n)
    }

    /// Deletes everything kept, and writes the log into the file so nothing deleted stays in it.
    pub fn clear(&self) -> Result<usize> {
        let tx = self.db.unchecked_transaction()?;
        let n = tx.execute("DELETE FROM turns", [])?;
        for t in ["tools", "requests", "files", "marks", "notes", "sessions"] {
            tx.execute(&format!("DELETE FROM {t}"), [])?;
        }
        tx.commit()?;
        self.db.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |_| Ok(()))?;
        self.db.execute_batch("VACUUM;")?;
        Ok(n)
    }

    pub fn stats(&self) -> Result<Stats> {
        let (sessions, turns, oldest) = self.db.query_row(
            "SELECT (SELECT count(*) FROM sessions), (SELECT count(*) FROM turns), (SELECT min(started_at) FROM turns)",
            [],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?;
        let db_bytes = self
            .path
            .as_ref()
            .map(|p| {
                ["", "-wal", "-shm"]
                    .iter()
                    .map(|s| {
                        let mut q = p.as_os_str().to_owned();
                        q.push(s);
                        std::fs::metadata(q).map(|m| m.len()).unwrap_or(0)
                    })
                    .sum()
            })
            .unwrap_or(0);
        Ok(Stats { sessions, turns, oldest, db_bytes, ..Default::default() })
    }

    /// Every text column, for tests that check nothing of a session is kept.
    #[cfg(test)]
    pub fn all_text(&self) -> String {
        let mut out = String::new();
        for (t, cols) in [
            ("turns", "coalesce(prompt,'') || coalesce(reply,'') || coalesce(by,'')"),
            ("tools", "coalesce(shown,'') || name"),
            ("requests", "coalesce(shown,'')"),
            ("files", "path"),
            ("sessions", "label || host"),
            ("marks", "person"),
        ] {
            let mut st = self.db.prepare(&format!("SELECT {cols} FROM {t}")).unwrap();
            for v in st.query_map([], |r| r.get::<_, String>(0)).unwrap() {
                out.push_str(&v.unwrap());
                out.push('\n');
            }
        }
        out
    }
}

fn session_row(r: &rusqlite::Row) -> rusqlite::Result<SessionRow> {
    Ok(SessionRow {
        session: r.get(0)?,
        role: r.get(1)?,
        host: r.get(2)?,
        label: r.get(3)?,
        agent: r.get(4)?,
        repo: r.get(5)?,
        first_at: r.get(6)?,
        last_at: r.get(7)?,
    })
}

// The project view (`Request::View`).

/// The whole project view for this machine's person: what the page draws. Built by `Daemon::view`.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct View {
    pub person: String,
    pub machine: String,
    pub now: i64,
    /// The period the sessions are for.
    pub since: i64,
    pub until: i64,
    pub keep_days: u32,
    pub projects: Vec<ProjectView>,
    /// Sessions with activity or turns in the period.
    pub sessions: Vec<SessionView>,
    /// The mailboxes people gave a name (`huddle listen --as`), this person's own and those of teammates this computer
    /// is told of. No agent works in one, so none is a session.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub boxes: Vec<BoxView>,
    /// Sessions of the days before, briefly.
    pub earlier: Vec<Earlier>,
    /// Messages sent or received by this person's own sessions in the period.
    pub messages: Vec<MessageView>,
    /// What waits for this person now.
    pub waiting: Vec<Waiting>,
    /// Messages that wait for the person themselves until they say they saw them or answer (`Daemon::shown_waiting`).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub shown: Vec<Shown>,
    /// One session in full, when asked for one this person is in.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub detail: Option<Detail>,
    /// Tool calls of this person's own sessions that wait at the approval gate for a teammate's yes, with who may
    /// answer and whether they can now (`Daemon::gate_waits`).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub gates: Vec<GateWait>,
}

/// A named mailbox (`View::boxes`).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct BoxView {
    pub name: String,
    pub person: String,
    pub machine: String,
    pub mine: bool,
    /// The repository of the folder it was opened in, and the projects that list it.
    pub repo: Option<String>,
    pub projects: Vec<String>,
    pub online: bool,
    /// When its Huddle last had it opened, where known.
    pub at: Option<i64>,
}

/// A tool call of this person's own session waiting at the approval gate (`View::gates`).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct GateWait {
    /// The approval request's id.
    pub id: String,
    /// The session's activity id.
    pub session: String,
    /// The call, as the record says it: `Bash: git push origin main`.
    pub text: String,
    pub at: i64,
    /// When it is refused if no one answers.
    pub deadline: i64,
    /// Who may answer: those it was sent to (`online`), then those who hold approve but whose computers it could not
    /// reach (`online: false`, `since`: when Huddle last heard from one of their computers).
    pub approvers: Vec<GateApprover>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct GateApprover {
    pub name: String,
    pub online: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub since: Option<i64>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct ProjectView {
    pub id: String,
    pub name: String,
    pub repos: Vec<String>,
    /// This machine is in it.
    pub mine: bool,
    /// Live sessions of the others now.
    pub live_others: u32,
    pub people: Vec<PersonView>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct PersonView {
    pub name: String,
    pub me: bool,
    pub online: bool,
    pub machines: Vec<String>,
    /// What they may do now, in plain words (`may`), each with its grant.
    pub may: Vec<May>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct May {
    /// `drive`, `watch-full` or `approve`.
    pub right: String,
    /// Plain words: "can drive", "can suggest", "can approve".
    pub words: String,
    pub grantor: String,
    pub grantee: String,
    pub grant: String,
    /// One session's label, or None for every session of the grantor's in the project.
    pub session: Option<String>,
    pub until: i64,
    /// This machine's person gave it, so they can take it back.
    pub mine: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct SessionView {
    /// The activity id.
    pub id: String,
    pub label: String,
    pub person: String,
    pub machine: String,
    pub agent: String,
    pub repo: Option<String>,
    pub branch: Option<String>,
    pub projects: Vec<String>,
    /// How this person is in it: `own`, `host`, `guest`; None: not at all (only what Huddle shares).
    pub role: Option<String>,
    /// This person's own session (on any of their machines).
    pub mine: bool,
    pub start: i64,
    /// Its last event, or None while it is running.
    pub end: Option<i64>,
    /// Its last event, running or not.
    #[serde(default)]
    pub last_at: i64,
    pub online: bool,
    pub live: bool,
    /// It runs live, hosted from its person's Huddle (here or on a teammate's computer), whether or not this computer
    /// is in it: whoever its person lets watch it in full can join it now. `live` says this computer is in it.
    #[serde(default)]
    pub hosted: bool,
    /// `busy` or `idle`, where it runs now and its agent (or its shell) says which.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub state: Option<String>,
    /// Huddle runs it as a live session (here, or on a teammate's computer as its presence says): a message to it waits
    /// for its next turn, which only its host or driver starts.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub turns_only: bool,
    /// A request of its agent's waits for these people's answer, until a time (its gate's, as its host's presence
    /// says): everyone in the project sees that it waits, and for whom.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub waits: Option<crate::proto::SessionWaits>,
    /// The line of text: `status` (set with `huddle status`), `prompt` (the latest, of a session this person is
    /// in), or `files` (changed files).
    pub line: Option<Line>,
    /// Activity per `bucket_ms`, from `start`: how many events, for the swell of a strand.
    pub bucket_ms: i64,
    pub activity: Vec<(i64, u32)>,
    /// The same per minute from `start`, for a clock narrowed to part of the day (the project day's zoom): where
    /// work was to the minute. Empty from a Huddle that does not count it; the page then uses `activity`.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub minutes: Vec<(i64, u32)>,
    /// Files it edited or wrote, most recent first (at most 20).
    pub files: Vec<String>,
    /// Files another person's session also changed (overlaps).
    pub also_changing: Vec<String>,
    /// The same, with the other session and when: one per overlap row, only where the other session is one this
    /// person may see.
    #[serde(default)]
    pub overlaps: Vec<OverlapRef>,
    /// What it holds now: files it is editing and what it said it is about to edit, each until a time, with the other
    /// people's sessions that turned to it since (DESIGN.md, "Saying what one is about to edit"). Empty from a Huddle
    /// that does not say.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub intents: Vec<IntentRef>,
    /// Messages of this person's sessions to or from it, in the period.
    pub messages: u32,
    /// Who drove when, and who joined and left, and its turns: only for a session this person is in.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub strand: Option<Strand>,
}

/// A file, or a folder (ending in `/`), a session holds now.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct IntentRef {
    pub file: String,
    pub since: i64,
    pub until: i64,
    /// Said ahead; otherwise held because it edited it.
    #[serde(default)]
    pub said: bool,
    /// When the session last changed it (held because it changed it); 0 for one said ahead.
    #[serde(default)]
    pub last: i64,
    /// The branch the session is on, as its machine says.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub branch: Option<String>,
    /// Other people's sessions that read or changed it while it was held: one each, the first time.
    #[serde(default)]
    pub turned: Vec<OverlapRef>,
}

/// Another session that changed a file this one changed (an overlap row).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct OverlapRef {
    pub file: String,
    /// The other session's activity id.
    pub session: String,
    /// Its person.
    pub person: String,
    /// When the overlap was found: the later of the two changes.
    pub at: i64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Line {
    pub kind: String,
    pub text: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Strand {
    /// Changes of driver: (when, the guest who drove from then; None: the host).
    pub drivers: Vec<(i64, Option<String>)>,
    pub marks: Vec<Mark>,
    pub turns: Vec<TurnBrief>,
    /// Turns kept but not listed (a long session: the latest `MAX_BRIEF` are).
    pub older_turns: i64,
    /// What each driver asked as they took the wheel: the first prompt of the session and of each stretch a driver
    /// drove, on one line. Only for a session this person is in, as its turns are.
    #[serde(default)]
    pub asks: Vec<Ask>,
}

/// The first prompt of a stretch one driver drove (see [`Strand::asks`]).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Ask {
    pub at: i64,
    /// Who drove that stretch: a guest's name, None for the host.
    pub by: Option<String>,
    pub text: String,
}

/// The most turns listed per session in the project view (a choice; the page folds older ones).
pub const MAX_BRIEF: usize = 2000;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct TurnBrief {
    pub id: i64,
    pub source: String,
    pub by: Option<String>,
    pub suggested_by: Option<String>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub changed: bool,
    pub at: i64,
    pub end: Option<i64>,
    pub how: Option<String>,
    pub lines: String,
    pub files: i64,
    pub added: i64,
    pub removed: i64,
    pub tools: i64,
    pub failed: i64,
}

/// One session in full: its turns with their text. Only for a session this person is in.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Detail {
    pub session: String,
    pub role: String,
    pub turns: Vec<TurnFull>,
    pub older_turns: i64,
    /// A session joined live from here: what the page says of its turns from before the join (that they are on the
    /// way, that the host shares only from when it went live, that none were kept, or why), if anything.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub earlier: Option<String>,
    /// The same as a word the page draws by: `getting` (asked, none come yet), `coming` (some came, more are on the
    /// way), `from-now`, `off`, `none`, `old` (the host's Huddle sends none), `cut` (the oldest were not sent).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub earlier_state: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct TurnFull {
    pub turn: Turn,
    pub tools: Vec<ToolRow>,
    pub requests: Vec<RequestRow>,
    pub files: Vec<FileRow>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Earlier {
    pub id: String,
    pub label: String,
    pub person: String,
    pub agent: String,
    pub role: Option<String>,
    pub start: i64,
    pub end: i64,
    pub line: Option<Line>,
    /// The projects whose repositories hold the repository it ran in, as for a session of today.
    #[serde(default)]
    pub projects: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct MessageView {
    pub id: String,
    /// `sent` (by one of this person's sessions) or `received` (by one of them).
    pub dir: String,
    pub from: String,
    pub to: String,
    pub body: String,
    pub at: i64,
    /// Sent: `queued`, `accepted` (given to their machine), `held`, `handed_to_agent` (given to the agent),
    /// `replied`, `rejected`, `expired`. Received: `held`, `waiting`, `given` (to the agent), `replied`, `refused`,
    /// `dropped`. Never "read": Huddle cannot know that.
    pub stage: String,
    /// When it came to its stage.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stage_at: Option<i64>,
    pub reply_to: Option<String>,
    /// The activity ids of the two sessions, where known.
    pub from_session: Option<String>,
    pub to_session: Option<String>,
    /// The names of its files, where it had any.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub files: Vec<String>,
    /// It asked to be shown on the person's screen (`--notify`).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub notify: bool,
    /// Where a person wrote it from on their page.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub place: Option<crate::proto::MsgPlace>,
    /// Written to this person (their own mailbox): when they saw it, on any of their computers.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub seen_at: Option<i64>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Waiting {
    /// `held` (a teammate's message held for this person), `question` (an agent's `ask_user`), `permission` (a live
    /// session's request), `suggestion` (a guest's, in a live session hosted here), `approval` (the approval gate asks
    /// this person).
    pub kind: String,
    pub id: String,
    pub session: Option<String>,
    pub from: String,
    pub text: String,
    pub at: i64,
    /// An approval: the guest who drove the owner's session when it asked, whose prompt made the call.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub by: Option<String>,
}

/// A message for the person themselves (`View::shown`).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Shown {
    pub id: String,
    /// `screen` (its sender asked for it to be shown on this person's screen) or `to_you` (written to this person's
    /// own mailbox, which no agent reads: an answer to what they wrote on the page, or at their terminal).
    pub why: String,
    /// The activity id of the session it was written to, where known.
    pub session: Option<String>,
    pub from: String,
    pub from_session: Option<String>,
    pub to: String,
    pub text: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub files: Vec<String>,
    pub at: i64,
    pub reply_to: Option<String>,
    /// The message of this person's it answers, where the view has it.
    pub answers: Option<Answered>,
    /// Where its writer wrote it from on their page.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub place: Option<crate::proto::MsgPlace>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Answered {
    pub id: String,
    pub text: String,
    pub at: i64,
}

/// What the page asks the daemon to do that the daemon had no action for (`Request::ViewAct`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "act", rename_all = "snake_case")]
pub enum ViewAction {
    /// Writes to a session as this person (from their own `terminal` mailbox).
    Write {
        to: String,
        body: String,
        #[serde(default)]
        reply_to: Option<String>,
    },
    /// Passes on (`pass`) or refuses a held message.
    Held { id: String, pass: bool },
    /// Answers an agent's question (`ask_user`) of the session `session` (its key, as `Waiting::id` gives it).
    Answer {
        id: String,
        approve: bool,
        #[serde(default)]
        note: String,
    },
    /// Opens the approval window for a teammate's request. It answers nothing: only the window does.
    Approval { id: String },
    /// Takes back a right this person gave, at once.
    Revoke { grant: String },
    /// One of this person's sessions here (its activity id) lets go of every file it holds.
    LetGo { session: String },
}

/// What came of a `ViewAction`.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct ViewActed {
    pub said: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub confirm: Option<crate::proto::ConfirmStarted>,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn s(session: &str, role: &str) -> SessionRow {
        SessionRow {
            session: session.into(),
            role: role.into(),
            host: "alice".into(),
            label: "web".into(),
            agent: "claude-code".into(),
            repo: Some("acme/web".into()),
            first_at: 1000,
            last_at: 1000,
        }
    }

    #[test]
    fn a_call_a_rule_held_and_nobody_allowed_is_kept_as_never_run() {
        let h = History::memory();
        h.session(&s("S1", "own")).unwrap();
        let t = h.turn_start("S1", "own", Some("alice"), None, 2000, None, lines::PENDING).unwrap();
        h.tool(t, "c1", "Bash", Some("cargo test login"), None, 2100).unwrap();
        h.gate_refused("S1", "c1", "carol", 2200).unwrap();
        h.gate_refused("S1", "c1", "carol", 2300).unwrap();
        h.gate_refused("S1", "c-none", "carol", 2300).unwrap();
        let r = h.requests(t).unwrap();
        assert_eq!(r.len(), 1);
        assert_eq!(
            (r[0].request.as_str(), r[0].kind.as_str(), r[0].shown.as_deref(), r[0].outcome.as_deref()),
            ("c1", "gate", Some("cargo test login"), Some("denied"))
        );
        assert_eq!((r[0].by.as_deref(), r[0].answered_at), (Some("carol"), Some(2200)));
    }

    #[test]
    fn a_turn_is_kept_once_with_its_parts_and_goes_with_age() {
        let h = History::memory();
        h.session(&s("S1", "own")).unwrap();
        let t = h.turn_start("S1", "own", Some("alice"), None, 2000, None, lines::PENDING).unwrap();
        assert_eq!(h.turn_start("S1", "own", Some("alice"), None, 2000, None, lines::PENDING).unwrap(), t);
        h.set_prompt(t, "make it faster").unwrap();
        h.tool(t, "c1", "Bash", Some("cargo test"), None, 2100).unwrap();
        h.tool_done("S1", "c1", false).unwrap();
        h.tool(t, "c2", "Edit", Some("src/a.rs"), Some(true), 2200).unwrap();
        h.request(t, "r1", "tool", "Bash", "rm -rf target", 2300).unwrap();
        h.answered("S1", "r1", "denied", "alice", 2400).unwrap();
        h.snap_before(t, "aaaaaaaaaaaaaaaaaaaa", &"1".repeat(40), 5).unwrap();
        h.snap_after(
            t,
            &"2".repeat(40),
            7,
            &[FileRow { path: "src/a.rs".into(), added: Some(3), removed: Some(1), shape: None, whole: None }],
            2,
        )
        .unwrap();
        h.set_reply(t, "done").unwrap();
        h.turn_end(t, 3000, "done").unwrap();
        h.turn_end(t, 4000, "failed").unwrap();
        let turn = h.turn(t).unwrap().unwrap();
        assert_eq!(
            (turn.prompt.as_deref(), turn.reply.as_deref(), turn.ended_at, turn.how.as_deref()),
            (Some("make it faster"), Some("done"), Some(3000), Some("done"))
        );
        assert_eq!((turn.lines.as_str(), turn.snap_ms, turn.hidden_files), (lines::COUNTED, Some(12), 2));
        assert_eq!(h.tool_counts(t).unwrap(), (2, 1));
        assert_eq!(h.requests(t).unwrap()[0].by.as_deref(), Some("alice"));
        assert_eq!(h.files(t).unwrap().len(), 1);
        assert_eq!(h.trees().unwrap()["aaaaaaaaaaaaaaaaaaaa"].len(), 2);
        assert_eq!(h.prune(10_000, 9_000).unwrap(), 0);
        assert_eq!(h.prune(20_000, 9_000).unwrap(), 1);
        assert!(h.turns("S1", 10).unwrap().is_empty());
        assert!(h.tools(t).unwrap().is_empty() && h.files(t).unwrap().is_empty());
    }

    #[test]
    fn keep_zero_keeps_nothing_and_clear_deletes_all() {
        let h = History::memory();
        h.session(&s("S1", "host")).unwrap();
        let t = h.turn_start("S1", "host", Some("alice"), None, 2000, Some("hdlplanted"), lines::PENDING).unwrap();
        h.mark("S1", 2000, "driver", "bob").unwrap();
        assert!(h.all_text().contains("hdlplanted"));
        h.prune(3000, 0).unwrap();
        assert!(h.turn(t).unwrap().is_none());
        assert!(h.all_text().trim().is_empty(), "{}", h.all_text());
    }

    #[test]
    fn earlier_turns_are_read_newest_first_by_range_and_kept_once_on_a_guest_s_machine() {
        let h = History::memory();
        h.session(&s("S1", "own")).unwrap();
        for i in 1..=5 {
            h.turn_start("S1", "own", Some("alice"), None, i * 100, Some(&format!("p{i}")), lines::PENDING).unwrap();
        }
        // Started before 450: ids 1 to 4.
        let ids = |v: Vec<Turn>| v.into_iter().map(|t| t.id).collect::<Vec<_>>();
        assert_eq!(ids(h.earlier_turns("S1", 450, None, None, 10).unwrap()), vec![4, 3, 2, 1]);
        assert_eq!(ids(h.earlier_turns("S1", 450, None, Some(3), 10).unwrap()), vec![2, 1]);
        assert_eq!(ids(h.earlier_turns("S1", 450, Some(2), None, 1).unwrap()), vec![4]);
        assert_eq!(h.earlier_count("S1", 450, None).unwrap(), 4);
        assert_eq!(h.earlier_count("S1", 450, Some(3)).unwrap(), 2);
        assert!(h.earlier_turns("S2", 450, None, None, 10).unwrap().is_empty());
        // On a guest's machine: kept with its tools and files, and only once.
        let g = History::memory();
        g.session(&s("S9", "guest")).unwrap();
        let t = crate::live::EarlierTurn {
            id: 7,
            source: "own".into(),
            by: Some("alice".into()),
            at: 500,
            end: Some(600),
            how: Some("done".into()),
            prompt: "fix it".into(),
            reply: "Fixed.".into(),
            tools: vec![crate::live::EarlierTool { name: "Bash".into(), shown: "make".into(), ok: Some(true) }],
            more_tools: 2,
            lines: lines::COUNTED.into(),
            files: vec![crate::live::EarlierFile {
                path: "a.rs".into(),
                added: Some(2),
                removed: Some(1),
                shape: None,
                at: None,
                whole: None,
            }],
            hidden_files: 1,
            more_files: 0,
            ..Default::default()
        };
        assert!(g.earlier_turn("S9", &t).unwrap());
        assert!(!g.earlier_turn("S9", &t).unwrap());
        let kept = g.turns("S9", 10).unwrap();
        assert_eq!(kept.len(), 1);
        let k = &kept[0];
        assert_eq!(
            (k.prompt.as_deref(), k.reply.as_deref(), k.how.as_deref()),
            (Some("fix it"), Some("Fixed."), Some("done"))
        );
        assert_eq!((k.lines.as_str(), k.hidden_files, k.more_tools), (lines::COUNTED, 1, 2));
        assert_eq!(g.tools(k.id).unwrap()[0].ok, Some(true));
        assert_eq!(
            g.files(k.id).unwrap(),
            vec![FileRow { path: "a.rs".into(), added: Some(2), removed: Some(1), shape: None, whole: None }]
        );
    }

    #[test]
    fn a_guest_session_never_becomes_the_person_s_own_and_texts_are_cut() {
        let h = History::memory();
        h.session(&s("S2", "guest")).unwrap();
        h.session(&s("S2", "host")).unwrap();
        assert_eq!(h.role("S2").unwrap().unwrap().0, "guest");
        h.session(&s("S3", "own")).unwrap();
        h.session(&s("S3", "host")).unwrap();
        assert_eq!(h.role("S3").unwrap().unwrap().0, "host");
        assert!(h.session(&s("S4", "admin")).is_err());
        let t = h.turn_start("S3", "host", None, None, 1, Some(&"x".repeat(MAX_TEXT + 10)), lines::PENDING).unwrap();
        let p = h.turn(t).unwrap().unwrap().prompt.unwrap();
        assert!(p.ends_with(CUT) && p.chars().count() == MAX_TEXT + CUT.chars().count());
        for i in 0..MAX_TOOLS + 3 {
            h.tool(t, &format!("c{i}"), "Read", None, Some(true), 2).unwrap();
        }
        assert_eq!(h.tool_counts(t).unwrap().0 as usize, MAX_TOOLS);
        assert_eq!(h.turn(t).unwrap().unwrap().more_tools, 3);
    }
}
