//! SQLite: messages, and the sessions this machine has seen: live ones, ones gone for less than a day, and the
//! person's own mailboxes (`terminal`, `listen --as` names). Files that came with messages are saved in the inbox folder, one
//! folder per message, and go with their message.

use crate::{
    activity::{Cursor, Event, Overlap, Side, WireEvent},
    files,
    proto::{Attachment, DayCount, Message, Tier},
};
use anyhow::Result;
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    path::{Path, PathBuf},
};

/// One session of this computer's, as the activity log has it (see `activity_session_spans`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SessionSpan {
    pub agent: String,
    pub start: i64,
    pub last: i64,
    pub ended: bool,
    pub turns: Vec<i64>,
}

/// A message of the person's own exchange: the message, its direction, when the person saw it, and its stage.
pub type MineRow = (Message, String, Option<i64>, String);

pub struct Store {
    db: Connection,
    inbox: PathBuf,
    /// Whether the text of messages to and from this person's sessions is kept for the page (`history.keep_days`
    /// above 0; see `mail_kept`). Off unless the daemon turns it on.
    keep_mail: bool,
}

/// What the `files` column keeps of a message's files: their folder in the inbox folder, named by an id made here
/// (never the sender's message id, which a teammate could pick to name another's folder, in another case, or a device
/// name), their size, and their names as saved (and their text while the message is held).
#[derive(Serialize, Deserialize)]
struct Kept {
    dir: String,
    bytes: usize,
    files: Vec<Attachment>,
}

/// What [`Store::count`] counts: a message a session here sent, once the receiving machine took it, or one that reached
/// a mailbox here (counted by whoever stores it, or once approved if it was held).
#[derive(Clone, Copy)]
pub enum Counted {
    Sent,
    Received,
}

/// The days whose message counts are shown: today, the six before it, and tomorrow (SQLite date modifiers).
const COUNTS_FROM: &str = "-6 days";
const COUNTS_TO: &str = "+1 day";
/// Days of counts kept: the last ones started, in the order they started rather than by date, so a clock that jumps
/// doesn't push out the real ones.
const COUNTS_KEPT: i64 = 8;
const RECEIPT_KEEP_MS: i64 = 7 * 86_400_000;

/// A held message that can't be approved now, and why (it stays held).
pub type Unsaved = (String, String);

#[derive(Debug, Clone)]
pub struct Remembered {
    pub name: String,
    pub key: String,
    pub agent: String,
    pub cwd: String,
    pub repo: Option<String>,
    pub branch: Option<String>,
    pub doing: Option<String>,
    pub tier: Tier,
    pub last_seen: i64,
    /// Whether it could ever be reached beyond its own hooks (see `Live::attached`).
    pub attached: bool,
    /// One of the person's own mailboxes (`terminal`, a `listen --as` name): kept for good, never forgotten.
    pub mailbox: bool,
}

impl Remembered {
    /// Whether the name stays this session's while it is offline: it is an agent's conversation, by the id its agent
    /// gave it (`<agent>:<id>`), so the same conversation can come back to it, or one of the person's own mailboxes
    /// (`cli:<name>`); and it could be reached while it ran. A session known only by its process (`proc:<pid>`) has
    /// nothing that could come back, and one only its hooks ever knew (a one-shot run) nothing anyone could reach.
    pub fn kept(&self) -> bool {
        self.attached && !self.key.starts_with("proc:")
    }
}

const SCHEMA: &str = "
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    sender TEXT NOT NULL,
    sender_agent TEXT,
    sender_repo TEXT,
    recipient TEXT NOT NULL,
    via TEXT,
    reply_to TEXT,
    body TEXT NOT NULL,
    wake INTEGER NOT NULL,
    sent_at INTEGER NOT NULL,
    read_at INTEGER,
    held INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS messages_unread ON messages (recipient, read_at);
CREATE TABLE IF NOT EXISTS outbox (
    id TEXT PRIMARY KEY,
    target TEXT NOT NULL,
    msg TEXT NOT NULL,
    created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS kv (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS send_keys (
    key TEXT PRIMARY KEY,
    fingerprint TEXT NOT NULL,
    receipt TEXT,
    created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sent_receipts (
    id TEXT PRIMARY KEY, sender_key TEXT NOT NULL, sender TEXT NOT NULL, recipient TEXT NOT NULL,
    stage TEXT NOT NULL, sent_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS send_keys_created_at ON send_keys(created_at);
CREATE INDEX IF NOT EXISTS sent_receipts_sent_at ON sent_receipts(sent_at);
CREATE TABLE IF NOT EXISTS sessions (
    name TEXT PRIMARY KEY,
    key TEXT NOT NULL,
    agent TEXT NOT NULL,
    cwd TEXT NOT NULL,
    repo TEXT,
    branch TEXT,
    doing TEXT,
    tier TEXT NOT NULL,
    last_seen INTEGER NOT NULL,
    attached INTEGER NOT NULL DEFAULT 1,
    mailbox INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS sessions_key ON sessions (key);
CREATE TABLE IF NOT EXISTS counts (
    day TEXT PRIMARY KEY,
    sent INTEGER NOT NULL DEFAULT 0,
    received INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS key_checks (
    team TEXT NOT NULL,
    endpoint TEXT NOT NULL,
    person TEXT NOT NULL,
    digest TEXT NOT NULL,
    at INTEGER NOT NULL,
    entry INTEGER NOT NULL DEFAULT 0,
    confirmed INTEGER NOT NULL DEFAULT 0,
    mine INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (team, endpoint)
);
CREATE TABLE IF NOT EXISTS activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    origin TEXT NOT NULL,
    session TEXT NOT NULL,
    seq INTEGER NOT NULL,
    at INTEGER NOT NULL,
    person TEXT NOT NULL,
    label TEXT NOT NULL,
    agent TEXT NOT NULL,
    repo TEXT,
    kind TEXT NOT NULL,
    tool TEXT,
    class TEXT,
    target TEXT,
    received_at INTEGER NOT NULL,
    UNIQUE (origin, session, seq)
);
CREATE INDEX IF NOT EXISTS activity_at ON activity (at);
CREATE INDEX IF NOT EXISTS activity_file ON activity (repo, target, at);
CREATE INDEX IF NOT EXISTS activity_origin_repo ON activity (origin, repo, id);
CREATE TABLE IF NOT EXISTS activity_sessions (
    key TEXT PRIMARY KEY,
    session TEXT NOT NULL UNIQUE,
    next_seq INTEGER NOT NULL,
    last_at INTEGER NOT NULL,
    label TEXT
);
CREATE TABLE IF NOT EXISTS activity_overlaps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    repo TEXT NOT NULL,
    target TEXT NOT NULL,
    a_origin TEXT NOT NULL,
    a_session TEXT NOT NULL,
    a_person TEXT NOT NULL,
    b_origin TEXT NOT NULL,
    b_session TEXT NOT NULL,
    b_person TEXT NOT NULL,
    at INTEGER NOT NULL,
    told INTEGER NOT NULL DEFAULT 0,
    UNIQUE (repo, target, a_origin, a_session, b_origin, b_session)
);
CREATE TABLE IF NOT EXISTS grants (
    id TEXT PRIMARY KEY,
    team TEXT NOT NULL,
    grantor TEXT NOT NULL,
    grantee TEXT NOT NULL,
    right TEXT NOT NULL,
    project TEXT NOT NULL,
    origin TEXT,
    session TEXT,
    signed TEXT NOT NULL,
    received_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS grants_lookup ON grants (team, grantee, right);
-- A grant's passkey confirmation, when a computer without a screen gave it (see `passkey`): kept and sent with it.
CREATE TABLE IF NOT EXISTS grant_proofs (
    grant_id TEXT PRIMARY KEY,
    proof TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS grant_revokes (
    grant_id TEXT PRIMARY KEY,
    team TEXT NOT NULL,
    signed TEXT,
    reason TEXT NOT NULL,
    at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS approval_record (
    seq INTEGER PRIMARY KEY,
    team TEXT NOT NULL,
    kind TEXT NOT NULL,
    at INTEGER NOT NULL,
    request TEXT,
    session TEXT,
    call TEXT,
    body TEXT NOT NULL,
    prev TEXT NOT NULL,
    hash TEXT NOT NULL,
    sig TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS approval_record_request ON approval_record (request);
CREATE INDEX IF NOT EXISTS approval_record_call ON approval_record (session, call);
CREATE INDEX IF NOT EXISTS approval_record_kind ON approval_record (kind, seq);
CREATE TABLE IF NOT EXISTS approval_used (
    request TEXT PRIMARY KEY,
    at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS mail_kept (
    id TEXT NOT NULL,
    dir TEXT NOT NULL,
    sender TEXT NOT NULL,
    recipient TEXT NOT NULL,
    body TEXT NOT NULL,
    reply_to TEXT,
    sent_at INTEGER NOT NULL,
    stage TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (id, dir)
);
CREATE INDEX IF NOT EXISTS mail_kept_sent_at ON mail_kept (sent_at);
CREATE TRIGGER IF NOT EXISTS mail_kept_sent AFTER UPDATE OF stage, recipient ON sent_receipts BEGIN
    UPDATE mail_kept SET stage = NEW.stage, updated_at = NEW.updated_at, recipient = NEW.recipient
    WHERE dir = 'sent' AND id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS mail_kept_given AFTER UPDATE OF read_at ON messages
WHEN OLD.read_at IS NULL AND NEW.read_at IS NOT NULL BEGIN
    UPDATE mail_kept SET stage = 'given', updated_at = NEW.read_at
    WHERE dir = 'received' AND id = NEW.id AND stage IN ('waiting', 'held');
END;
CREATE TRIGGER IF NOT EXISTS mail_kept_passed AFTER UPDATE OF held ON messages
WHEN OLD.held = 1 AND NEW.held = 0 BEGIN
    UPDATE mail_kept SET stage = 'waiting', updated_at = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
    WHERE dir = 'received' AND id = NEW.id AND stage = 'held';
END;
CREATE TRIGGER IF NOT EXISTS mail_kept_gone AFTER DELETE ON messages WHEN OLD.read_at IS NULL BEGIN
    UPDATE mail_kept SET stage = 'dropped', updated_at = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
    WHERE dir = 'received' AND id = OLD.id AND stage IN ('waiting', 'held');
END;
";

/// The stages of a sent message that `stage` does not take the place of, as a list for SQL: none goes back.
fn final_after(stage: &str) -> String {
    let keep: &[&str] = match stage {
        "replied" => &["replied"],
        // Seen by the person it was written to (their own mailbox): only an answer comes after.
        "seen" => &["seen", "replied"],
        // Drawn on a Huddle page of theirs: only seen or an answer comes after.
        "shown" => &["shown", "seen", "replied", "handed_to_agent", "rejected"],
        // Told on their screen (the computer's own notification): drawn on their page, seen or answered after.
        "told" => &["told", "shown", "seen", "replied", "handed_to_agent", "rejected"],
        "handed_to_agent" => &["handed_to_agent", "replied", "seen"],
        // Not yet taken by any computer of theirs: only the first word on it.
        "queued" => &["queued", "accepted", "held", "handed_to_agent", "replied", "rejected", "seen", "shown", "told"],
        _ => &["handed_to_agent", "replied", "rejected", "seen", "shown", "told"],
    };
    keep.iter().map(|s| format!("'{s}'")).collect::<Vec<_>>().join(",")
}

const ACTIVITY_COLS: &str =
    "id, origin, session, seq, at, person, label, agent, repo, kind, tool, class, target, received_at, branch";

/// One session of the activity log, summed up: see [`Store::activity_spans`].
#[derive(Debug, Clone, PartialEq)]
pub struct Span {
    pub origin: String,
    pub session: String,
    pub person: String,
    /// Of its latest event.
    pub repo: Option<String>,
    pub agent: String,
    pub label: String,
    pub first: i64,
    pub last: i64,
    /// An end came after its latest start.
    pub ended: bool,
}

const MESSAGE_COLS: &str =
    "id, sender, sender_agent, sender_repo, recipient, via, reply_to, body, wake, sent_at, approval, files";
const SESSION_COLS: &str = "name, key, agent, cwd, repo, branch, doing, tier, last_seen, attached, mailbox";

impl Store {
    pub fn record_sent(&self, key: &str, message: &Message, recipient: &str, state: &str) -> Result<()> {
        let stage = match state {
            "refused" => "rejected",
            "held" => "held",
            "queued" => "queued",
            _ => "accepted",
        };
        self.prune_receipts(crate::util::now_ms())?;
        self.db.execute(
            "INSERT OR IGNORE INTO sent_receipts VALUES (?1,?2,?3,?4,?5,?6,?6)",
            params![message.id, key, message.from, recipient, stage, message.sent_at],
        )?;
        self.keep_copy(message, "sent", recipient, stage)?;
        // Mail went from it: a reply goes to the name it sent from (see `settle_name`).
        self.settle_name(key)
    }
    pub fn handoff(&self, ids: &[String], now: i64) -> Result<()> {
        for id in ids {
            self.db.execute(
                "UPDATE sent_receipts SET stage='handed_to_agent',updated_at=?2 WHERE id=?1 AND stage <> 'replied'",
                params![id, now],
            )?;
            self.db
                .execute("UPDATE messages SET handed_at = COALESCE(handed_at, ?2) WHERE id = ?1", params![id, now])?;
        }
        Ok(())
    }

    /// What became of the messages `person` sent here since `since`, as their computers are told it (`Wire::Fate`):
    /// (id, sender, stage), handed to an agent or refused while held. At most `limit`, the newest.
    pub fn fates_from(&self, person: &str, since: i64, limit: usize) -> Result<Vec<(String, String, &'static str)>> {
        let mut out = Vec::new();
        for (sql, stage) in [
            (
                "SELECT id, sender FROM messages WHERE handed_at >= ?2 AND substr(sender, 1, length(?1) + 1) = ?1 || '/'
                 ORDER BY handed_at DESC LIMIT ?3",
                "handed_to_agent",
            ),
            (
                "SELECT id, sender FROM refusals WHERE at >= ?2 AND substr(sender, 1, length(?1) + 1) = ?1 || '/'
                 ORDER BY at DESC LIMIT ?3",
                "rejected",
            ),
        ] {
            let mut st = self.db.prepare_cached(sql)?;
            let rows = st.query_map(params![person, since, limit as i64], |r| Ok((r.get(0)?, r.get(1)?, stage)))?;
            out.extend(rows.collect::<rusqlite::Result<Vec<_>>>()?);
        }
        // Written to this person's own mailbox: drawn on their page, seen, answered (`Wire::Fate` sent at the time is lost
        // on a computer that was off then). The oldest stage first: the receipt there only moves forward.
        let mut st = self.db.prepare_cached(
            "SELECT id, sender, shown_at, seen_at, stage FROM mail_kept WHERE dir = 'received' AND sent_at >= ?2
             AND substr(sender, 1, length(?1) + 1) = ?1 || '/' AND (shown_at IS NOT NULL OR seen_at IS NOT NULL
             OR stage = 'replied') ORDER BY sent_at DESC LIMIT ?3",
        )?;
        let rows = st.query_map(params![person, since, limit as i64], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<i64>>(2)?,
                r.get::<_, Option<i64>>(3)?,
                r.get::<_, String>(4)?,
            ))
        })?;
        for (id, sender, shown, seen, stage) in rows.collect::<rusqlite::Result<Vec<_>>>()? {
            if shown.is_some() {
                out.push((id.clone(), sender.clone(), "shown"));
            }
            if seen.is_some() {
                out.push((id.clone(), sender.clone(), "seen"));
            }
            if stage == "replied" {
                out.push((id, sender, "replied"));
            }
        }
        Ok(out)
    }

    pub fn send_outcome(&self, id: &str, state: &str) -> Result<()> {
        let stage = match state {
            "refused" => "rejected",
            "held" => "held",
            "queued" => "queued",
            _ => "accepted",
        };
        self.db.execute("UPDATE sent_receipts SET stage=?2,updated_at=?3 WHERE id=?1 AND stage NOT IN ('handed_to_agent','replied')", params![id,stage,crate::util::now_ms()])?;
        Ok(())
    }

    pub fn queue_again(&self, ids: &[String]) -> Result<()> {
        for id in ids {
            self.db.execute("UPDATE sent_receipts SET stage='queued',updated_at=?2 WHERE id=?1 AND stage NOT IN ('handed_to_agent','replied')", params![id,crate::util::now_ms()])?;
        }
        Ok(())
    }
    pub fn delivery_status(&self, key: &str, ids: &[String]) -> Result<Vec<serde_json::Value>> {
        anyhow::ensure!(ids.len() <= 100, "request at most 100 delivery receipts");
        let mut out = Vec::new();
        for id in ids {
            let found = self.db.query_row("SELECT recipient,stage,sent_at,updated_at FROM sent_receipts WHERE id=?1 AND sender_key=?2 AND sent_at>=?3", params![id,key,crate::util::now_ms()-RECEIPT_KEEP_MS], |r| Ok(serde_json::json!({"id":id,"recipient":r.get::<_,String>(0)?,"stage":r.get::<_,String>(1)?,"sentAt":r.get::<_,i64>(2)?,"updatedAt":r.get::<_,i64>(3)?}))).optional()?;
            out.push(found.unwrap_or_else(|| serde_json::json!({"id":id,"stage":"unknown"})));
        }
        Ok(out)
    }
    /// Returns the nonce, saved receipt, and whether this call inserted the key.
    /// No freshness claim escapes a failed fingerprint check or receipt lookup.
    pub fn begin_send(
        &self,
        key: &str,
        fingerprint: &str,
        now: i64,
    ) -> Result<(String, Option<crate::proto::SendResult>, bool)> {
        self.prune_receipts(now)?;
        let inserted = self.db.execute(
            "INSERT OR IGNORE INTO send_keys(key,fingerprint,created_at,nonce) VALUES(?1,?2,?3,?4)",
            params![key, fingerprint, now, ulid::Ulid::generate().to_string()],
        )?;
        let (old, receipt, nonce): (String, Option<String>, String) =
            self.db.query_row("SELECT fingerprint,receipt,nonce FROM send_keys WHERE key=?1", [key], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?))
            })?;
        anyhow::ensure!(
            old == fingerprint,
            "idempotency key already used for a different message; use a new key for a corrected or different message"
        );
        Ok((nonce, receipt.map(|v| serde_json::from_str(&v)).transpose()?, inserted == 1))
    }

    pub fn finish_send(&self, key: &str, receipt: &crate::proto::SendResult) -> Result<()> {
        self.db
            .execute("UPDATE send_keys SET receipt=?2 WHERE key=?1", params![key, serde_json::to_string(receipt)?])?;
        Ok(())
    }

    fn prune_receipts(&self, now: i64) -> Result<()> {
        self.db.execute("DELETE FROM sent_receipts WHERE sent_at < ?1", [now - RECEIPT_KEEP_MS])?;
        self.db.execute("DELETE FROM send_keys WHERE created_at < ?1", [now - RECEIPT_KEEP_MS])?;
        Ok(())
    }

    fn discard_receipt(&self, id: &str, stage: &str, now: i64) -> Result<()> {
        self.db.execute("UPDATE sent_receipts SET stage=?2,updated_at=?3 WHERE id=?1 AND stage NOT IN ('handed_to_agent','replied')",params![id,stage,now])?;
        Ok(())
    }
    pub fn queue_health(&self, address: &str) -> Result<(u32, Option<i64>)> {
        Ok(self.db.query_row(
            "SELECT count(*), min(sent_at) FROM messages WHERE recipient=?1 AND read_at IS NULL AND held=0",
            [address],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?)
    }
    /// The database at `path`, and the folder `inbox` that messages' files are saved in.
    pub fn open(path: &Path, inbox: PathBuf) -> Result<Self> {
        let db = Connection::open(path)?;
        // A store made just now is where Huddle on this computer began: nothing before then can be known here.
        let fresh = !db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'kv'")?.exists([])?;
        db.execute_batch(SCHEMA)?;
        if fresh {
            db.execute(
                "INSERT OR IGNORE INTO kv (key, value) VALUES ('began', ?1)",
                [crate::util::now_ms().to_string()],
            )?;
        }
        // Added when a title could name a session: a session remembered from before may have had its name chosen, and
        // nothing says which, so a title names none of them. One transaction, so the table is never there without them.
        {
            let tx = db.unchecked_transaction()?;
            if !tx.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'settled_names'")?.exists([])? {
                tx.execute("CREATE TABLE settled_names (key TEXT PRIMARY KEY)", [])?;
                tx.execute("INSERT INTO settled_names (key) SELECT DISTINCT key FROM sessions", [])?;
            }
            tx.commit()?;
        }
        // Deleted rows are overwritten, not just let go (see `scrub`).
        db.execute_batch("PRAGMA secure_delete = ON;")?;
        // Only this user reads it, like machine.key: it holds the team link. (SQLite gives the log files the mode the
        // database has, but older installs made them with the default.)
        #[cfg(unix)]
        for suffix in ["", "-wal", "-shm"] {
            let mut p = path.as_os_str().to_owned();
            p.push(suffix);
            let p = PathBuf::from(p);
            if p.exists() {
                crate::util::chmod(&p, 0o600)?;
            }
        }
        // Added in 0.10.7.
        if !db.prepare("SELECT 1 FROM pragma_table_info('messages') WHERE name = 'approval'")?.exists([])? {
            db.execute("ALTER TABLE messages ADD COLUMN approval TEXT", [])?;
        }
        // Added with files: their names, and their text while the message is held (once saved, it is in the inbox
        // folder instead).
        if !db.prepare("SELECT 1 FROM pragma_table_info('messages') WHERE name = 'files'")?.exists([])? {
            db.execute("ALTER TABLE messages ADD COLUMN files TEXT", [])?;
        }
        // Added with names kept for their sessions: whether a session could be reached beyond its own hooks. Sessions
        // remembered from before count as reachable, so their names stay theirs.
        if !db.prepare("SELECT 1 FROM pragma_table_info('sessions') WHERE name = 'attached'")?.exists([])? {
            db.execute("ALTER TABLE sessions ADD COLUMN attached INTEGER NOT NULL DEFAULT 1", [])?;
        }
        // Added when the person's own mailboxes were told from other `cli` sessions. Before, every `cli` session was
        // kept for good; of those remembered, the Reason CLI's one-off ask sessions (`ask-` and six hex digits, as it
        // names them) are sessions like any other from now on.
        if !db.prepare("SELECT 1 FROM pragma_table_info('sessions') WHERE name = 'mailbox'")?.exists([])? {
            let tx = db.unchecked_transaction()?;
            tx.execute("ALTER TABLE sessions ADD COLUMN mailbox INTEGER NOT NULL DEFAULT 0", [])?;
            tx.execute(
                "UPDATE sessions SET mailbox = 1 WHERE agent = 'cli'
                 AND NOT (length(name) = 10 AND name GLOB 'ask-[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]')",
                [],
            )?;
            tx.commit()?;
        }
        for (column, definition) in [
            ("native_app", "INTEGER NOT NULL DEFAULT 0"),
            ("native_hook_at", "INTEGER"),
            ("native_dirs", "TEXT NOT NULL DEFAULT '[]'"),
            // The `CODEX_HOME` a Codex session's hooks named, for mail to reach it while it is offline.
            ("codex_home", "TEXT"),
            // The default name a session went by before its conversation's title named it: still its own, with its
            // mail, for as long as the session is remembered (see `session_by_name`).
            ("former", "TEXT"),
            // Its hooks have told it the name it goes by now, in place of `former`.
            ("told_renamed", "INTEGER NOT NULL DEFAULT 0"),
        ] {
            if !db.prepare("SELECT 1 FROM pragma_table_info('sessions') WHERE name=?1")?.exists([column])? {
                db.execute(&format!("ALTER TABLE sessions ADD COLUMN {column} {definition}"), [])?;
            }
        }
        // The folder a session of this machine's ran in, for the page (recorded from phase 9 on; older rows have none).
        if !db.prepare("SELECT 1 FROM pragma_table_info('activity_sessions') WHERE name='cwd'")?.exists([])? {
            db.execute("ALTER TABLE activity_sessions ADD COLUMN cwd TEXT", [])?;
        }
        // The branch an event's folder was on (older rows, and teammates' older Huddles, have none).
        if !db.prepare("SELECT 1 FROM pragma_table_info('activity') WHERE name='branch'")?.exists([])? {
            db.execute("ALTER TABLE activity ADD COLUMN branch TEXT", [])?;
        }
        // The `ts` of the member entry that was verified (see `verify::Record`). Rows from before it get 0, which no
        // entry has, so those machines show as changed until verified again.
        if !db.prepare("SELECT 1 FROM pragma_table_info('key_checks') WHERE name='entry'")?.exists([])? {
            db.execute("ALTER TABLE key_checks ADD COLUMN entry INTEGER NOT NULL DEFAULT 0", [])?;
        }
        // Whether the person confirmed the match in a window this daemon showed (see `daemon::confirm`). Rows made
        // before confirmation windows could have been written by any local process through the socket, so they do
        // not count: they get 0, and are kept only so `huddle verify` can say why the mark went away.
        if !db.prepare("SELECT 1 FROM pragma_table_info('key_checks') WHERE name='confirmed'")?.exists([])? {
            db.execute("ALTER TABLE key_checks ADD COLUMN confirmed INTEGER NOT NULL DEFAULT 0", [])?;
        }
        // The `ts` of this machine's own member entry when the words were compared (see `Daemon::key_checks`). Rows
        // from before it get 0: for those the time of the comparison is all there is.
        if !db.prepare("SELECT 1 FROM pragma_table_info('key_checks') WHERE name='mine'")?.exists([])? {
            db.execute("ALTER TABLE key_checks ADD COLUMN mine INTEGER NOT NULL DEFAULT 0", [])?;
        }
        // The label a session's events carry, fixed when it is first logged (see `activity_next`).
        if !db.prepare("SELECT 1 FROM pragma_table_info('activity_sessions') WHERE name='label'")?.exists([])? {
            db.execute("ALTER TABLE activity_sessions ADD COLUMN label TEXT", [])?;
        }
        // For the page's messages (phase 9): whether one asked to be shown on the person's screen, the names of its
        // files, and when the person said they saw it; and what refused held messages, kept apart from what history
        // keeps so that a refusal always leaves a trace (see `refusals`).
        for (column, definition) in [
            ("notify", "INTEGER NOT NULL DEFAULT 0"),
            ("files", "TEXT NOT NULL DEFAULT ''"),
            ("seen_at", "INTEGER"),
            // The activity ids of the sessions it went between, as known when it went (a teammate's: only where
            // this machine was told of that session).
            ("from_session", "TEXT"),
            ("to_session", "TEXT"),
            // Where a person wrote it from (`MsgPlace`, as JSON).
            ("place", "TEXT"),
            // Written to the person: when a Huddle page of theirs first drew it (its writer is told: `shown`).
            ("shown_at", "INTEGER"),
            // Written by the person on another computer of theirs: this one was told what became of it, so its stage here
            // is known (NULL: only that it was written).
            ("told", "INTEGER"),
        ] {
            if !db.prepare("SELECT 1 FROM pragma_table_info('mail_kept') WHERE name=?1")?.exists([column])? {
                db.execute(&format!("ALTER TABLE mail_kept ADD COLUMN {column} {definition}"), [])?;
            }
        }
        // When an agent was handed a message that came from another computer: told to its sender's computers again
        // when they connect, since the word sent at the time (`Wire::Fate`) is lost on a computer offline then.
        if !db.prepare("SELECT 1 FROM pragma_table_info('messages') WHERE name='handed_at'")?.exists([])? {
            db.execute("ALTER TABLE messages ADD COLUMN handed_at INTEGER", [])?;
        }
        db.execute_batch(
            "CREATE TABLE IF NOT EXISTS refusals (
                id TEXT PRIMARY KEY, at INTEGER NOT NULL, by TEXT NOT NULL, sender TEXT NOT NULL, recipient TEXT NOT NULL
            );",
        )?;
        if !db.prepare("SELECT 1 FROM pragma_table_info('send_keys') WHERE name='nonce'")?.exists([])? {
            // Empty preserves the identity derivation of an unfinished send from an earlier engine. New keys get a nonce.
            db.execute("ALTER TABLE send_keys ADD COLUMN nonce TEXT NOT NULL DEFAULT ''", [])?;
        }
        // Tasks (`tasks.rs`): what each one is, as sent, and what happened to it. `draft`: a handover not sent yet, kept
        // only here; `key`: the asker's key against a second task on a retry; `asker`: the session of this computer's
        // that asked, told what happens to it.
        db.execute_batch(
            "CREATE TABLE IF NOT EXISTS task_heads (
                id TEXT PRIMARY KEY, at INTEGER NOT NULL, head TEXT NOT NULL, draft INTEGER NOT NULL DEFAULT 0,
                key TEXT, asker TEXT, updated INTEGER NOT NULL
            );
            CREATE UNIQUE INDEX IF NOT EXISTS task_heads_key ON task_heads (key);
            CREATE TABLE IF NOT EXISTS task_events (
                id TEXT PRIMARY KEY, task TEXT NOT NULL, at INTEGER NOT NULL, body TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS task_events_task ON task_events (task);",
        )?;
        // `read`: the answer (its event) the person last read of a task they asked for. What came before Huddle kept
        // this is no news.
        if !db.prepare("SELECT 1 FROM pragma_table_info('task_heads') WHERE name='read'")?.exists([])? {
            db.execute("ALTER TABLE task_heads ADD COLUMN read TEXT", [])?;
            db.execute(
                "UPDATE task_heads SET read = (SELECT id FROM task_events e WHERE e.task = task_heads.id
                   AND json_extract(e.body, '$.kind') IN ('blocked', 'result', 'decline') ORDER BY at DESC, id DESC LIMIT 1)",
                [],
            )?;
        }
        Ok(Store { db, inbox, keep_mail: false })
    }

    /// Keep the text of messages to and from this person's sessions for the page (`mail_kept`), or not.
    pub fn keep_mail(&mut self, on: bool) {
        self.keep_mail = on;
    }

    /// A message's text and stage, kept for the page: `sent` by one of this person's sessions, or `received` by one.
    fn keep_copy(&self, m: &Message, dir: &str, recipient: &str, stage: &str) -> Result<()> {
        if !self.keep_mail {
            return Ok(());
        }
        self.db.execute(
            "INSERT OR IGNORE INTO mail_kept (id, dir, sender, recipient, body, reply_to, sent_at, stage, updated_at,
             notify, files, place) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?7, ?9, ?10, ?11)",
            params![
                m.id,
                dir,
                m.from,
                recipient,
                m.body,
                m.reply_to,
                m.sent_at,
                stage,
                m.notify,
                m.files.iter().map(|f| f.name.as_str()).collect::<Vec<_>>().join("\n"),
                m.place.as_ref().map(|p| serde_json::to_string(p).expect("a place serializes"))
            ],
        )?;
        // An answer from here: the message it answers was replied to.
        if dir == "sent"
            && let Some(r) = &m.reply_to
        {
            self.db.execute(
                "UPDATE mail_kept SET stage = 'replied', updated_at = ?2 WHERE dir = 'received' AND id = ?1",
                params![r, m.sent_at],
            )?;
        }
        Ok(())
    }

    /// What an agent of the person's own asked to be shown on their screen: it waits in their own mailbox (`mine`) as
    /// what a teammate writes to them does, or nothing would show it.
    pub fn keep_for_person(&self, m: &Message, mine: &str) -> Result<()> {
        self.keep_copy(m, "received", mine, "waiting")
    }

    /// The messages kept for the page sent from `since` on, before `until`, oldest first (at most `limit`).
    pub fn mail_kept(&self, since: i64, until: i64, limit: usize) -> Result<Vec<crate::history::MessageView>> {
        self.mail_kept_where(
            "SELECT id, dir, sender, recipient, body, reply_to, sent_at, stage, from_session, to_session, place,
             updated_at, seen_at FROM mail_kept WHERE sent_at >= ?1 AND sent_at < ?2 ORDER BY sent_at, rowid LIMIT ?3",
            since,
            until,
            limit,
        )
    }

    /// The messages received from `since` on, before `until`, that may still wait for the person (not held, answered,
    /// refused or dropped), the newest `limit`, with the messages of this person's they answer: what waits is chosen
    /// by whether it was seen or answered, never by the day it was written. Oldest first.
    pub fn mail_may_wait(&self, since: i64, until: i64, limit: usize) -> Result<Vec<crate::history::MessageView>> {
        let mut v = self.mail_kept_where(
            "SELECT id, dir, sender, recipient, body, reply_to, sent_at, stage, from_session, to_session, place,
             updated_at, seen_at FROM mail_kept WHERE sent_at < ?2 AND ((dir = 'received' AND sent_at >= ?1
             AND stage NOT IN ('held', 'replied', 'refused', 'dropped')) OR (dir = 'sent' AND id IN (SELECT reply_to
             FROM mail_kept WHERE dir = 'received' AND sent_at >= ?1 AND sent_at < ?2 AND reply_to IS NOT NULL)))
             ORDER BY sent_at DESC, rowid DESC LIMIT ?3",
            since,
            until,
            limit,
        )?;
        v.reverse();
        Ok(v)
    }

    fn mail_kept_where(
        &self,
        sql: &str,
        since: i64,
        until: i64,
        limit: usize,
    ) -> Result<Vec<crate::history::MessageView>> {
        let mut st = self.db.prepare_cached(sql)?;
        let rows = st
            .query_map(params![since, until, limit as i64], |r| {
                Ok(crate::history::MessageView {
                    id: r.get(0)?,
                    dir: r.get(1)?,
                    from: r.get(2)?,
                    to: r.get(3)?,
                    body: r.get(4)?,
                    reply_to: r.get(5)?,
                    at: r.get(6)?,
                    stage: r.get(7)?,
                    from_session: r.get(8)?,
                    to_session: r.get(9)?,
                    place: r.get::<_, Option<String>>(10)?.and_then(|p| serde_json::from_str(&p).ok()),
                    stage_at: r.get(11)?,
                    seen_at: r.get(12)?,
                    ..Default::default()
                })
            })?
            .collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    /// One of this person's own computers says message `id`, written to the person, was seen or answered there: it is
    /// here too, so it waits on neither.
    pub fn mail_mine_fate(&self, id: &str, stage: &str, at: i64) -> Result<()> {
        self.db.execute(
            "UPDATE mail_kept SET seen_at = COALESCE(seen_at, ?2) WHERE dir = 'received' AND id = ?1",
            params![id, at],
        )?;
        if stage == "replied" {
            self.db.execute(
                "UPDATE mail_kept SET stage = 'replied', updated_at = ?2 WHERE dir = 'received' AND id = ?1",
                params![id, at],
            )?;
        }
        Ok(())
    }

    /// What became of a message the person wrote to someone, for their other computers: its stage and since when. From
    /// its receipt where it was sent from here, else as this computer was told (`fate_of_mine`).
    pub fn stage_of_mine(&self, id: &str) -> Result<Option<(String, i64)>> {
        let two = |r: &rusqlite::Row| Ok((r.get(0)?, r.get(1)?));
        let sent =
            self.db.query_row("SELECT stage, updated_at FROM sent_receipts WHERE id = ?1", [id], two).optional()?;
        if sent.is_some() {
            return Ok(sent);
        }
        Ok(self
            .db
            .query_row(
                "SELECT stage, updated_at FROM mail_kept WHERE dir = 'sent' AND id = ?1 AND told IS NOT NULL",
                [id],
                two,
            )
            .optional()?)
    }

    /// Who the person wrote message `id` to from another computer of theirs, when a copy of it is kept here.
    pub fn mirrored_recipient(&self, id: &str) -> Result<Option<String>> {
        Ok(self
            .db
            .query_row(
                "SELECT recipient FROM mail_kept WHERE dir = 'sent' AND id = ?1
                 AND NOT EXISTS (SELECT 1 FROM sent_receipts r WHERE r.id = ?1)",
                [id],
                |r| r.get(0),
            )
            .optional()?)
    }

    /// What became of a message the person wrote on another computer of theirs (`stage`, since `at`), told by that
    /// computer or by the one it went to: only forward, as a receipt goes (`receipt_fate`).
    pub fn fate_of_mine(&self, id: &str, stage: &str, at: i64) -> Result<bool> {
        Ok(self.db.execute(
            &format!(
                "UPDATE mail_kept SET stage = ?2, updated_at = ?3, told = 1 WHERE dir = 'sent' AND id = ?1
                 AND (told IS NULL OR stage NOT IN ({}))",
                final_after(stage)
            ),
            params![id, stage, at],
        )? > 0)
    }

    /// The messages the person wrote on other computers of theirs, from `since` on, of which this one was told what
    /// became.
    pub fn mail_told(&self, since: i64) -> Result<HashSet<String>> {
        let mut st = self
            .db
            .prepare_cached("SELECT id FROM mail_kept WHERE dir = 'sent' AND told IS NOT NULL AND sent_at >= ?1")?;
        let rows = st.query_map([since], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    /// What this person wrote to someone from another computer of theirs, kept here too so that the exchange is whole
    /// on each of their computers. Whether it is new here.
    pub fn keep_mirror_sent(&self, m: &Message) -> Result<bool> {
        let before = self.db.query_row("SELECT 1 FROM mail_kept WHERE id = ?1 AND dir = 'sent'", [&m.id], |_| Ok(()));
        if before.optional()?.is_some() {
            return Ok(false);
        }
        self.keep_copy(m, "sent", &m.to, "accepted")?;
        Ok(true)
    }

    /// What was written to the person (`mine`, their mailbox `person/terminal`) and what they wrote to someone's
    /// mailbox or in answer, from `since` on: for their other computers (`Daemon::fate_sync_for`). Each message, its
    /// direction, when it was seen here, and its stage here.
    pub fn mail_mine(&self, mine: &str, since: i64) -> Result<Vec<MineRow>> {
        let mut st = self.db.prepare_cached(
            "SELECT id, dir, sender, recipient, body, reply_to, sent_at, stage, seen_at, notify, place FROM mail_kept
             WHERE sent_at >= ?2 AND (
               (dir = 'received' AND (recipient = ?1 OR recipient LIKE ?1 || '@%'))
               OR (dir = 'sent' AND (sender = ?1 OR sender LIKE ?1 || '@%')
                   AND (recipient LIKE '%/terminal' OR recipient LIKE '%/terminal@%' OR reply_to IS NOT NULL)))
             ORDER BY sent_at LIMIT 500",
        )?;
        let rows = st
            .query_map(params![mine, since], |r| {
                let m = Message {
                    id: r.get(0)?,
                    from: r.get(2)?,
                    from_agent: None,
                    from_repo: None,
                    to: r.get(3)?,
                    via: None,
                    reply_to: r.get(5)?,
                    body: r.get(4)?,
                    wake: false,
                    notify: r.get(9)?,
                    sent_at: r.get(6)?,
                    approval: None,
                    files: Vec::new(),
                    place: r.get::<_, Option<String>>(10)?.and_then(|p| serde_json::from_str(&p).ok()),
                };
                Ok((m, r.get(1)?, r.get(8)?, r.get(7)?))
            })?
            .collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    /// When the person saw each message written to them that they have seen, by id, from `since` on.
    pub fn mail_seen_at(&self, since: i64) -> Result<HashMap<String, i64>> {
        let mut st = self.db.prepare_cached(
            "SELECT id, seen_at FROM mail_kept WHERE dir = 'received' AND seen_at IS NOT NULL AND sent_at >= ?1",
        )?;
        let rows = st.query_map([since], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    /// The activity ids of the sessions message `id` (kept for the page) went between, where known; one known before
    /// stays.
    pub fn mail_kept_sessions(&self, id: &str, from: Option<&str>, to: Option<&str>) -> Result<()> {
        if from.is_none() && to.is_none() {
            return Ok(());
        }
        self.db.execute(
            "UPDATE mail_kept SET from_session = COALESCE(from_session, ?2), to_session = COALESCE(to_session, ?3)
             WHERE id = ?1",
            params![id, from, to],
        )?;
        Ok(())
    }

    /// Messages kept for the page, received from `since` on, that asked to be shown on this person's screen or that
    /// the person said they saw: (id, when the person said they saw it).
    pub fn mail_shown(&self, since: i64) -> Result<Vec<(String, Option<i64>)>> {
        let mut st = self.db.prepare_cached(
            "SELECT id, seen_at FROM mail_kept WHERE dir = 'received' AND (notify = 1 OR seen_at IS NOT NULL)
             AND sent_at >= ?1 ORDER BY sent_at",
        )?;
        let rows = st.query_map([since], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    /// Messages kept for the page, sent from `since` on, that asked to be shown on the person's screen.
    pub fn mail_notified(&self, since: i64) -> Result<HashSet<String>> {
        let mut st = self.db.prepare_cached("SELECT id FROM mail_kept WHERE notify = 1 AND sent_at >= ?1")?;
        let rows = st.query_map([since], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    /// The person saw message `id` (one that asked to be shown on their screen, or written to them). Whether it is
    /// kept.
    pub fn mail_seen(&self, id: &str, at: i64) -> Result<bool> {
        Ok(self.db.execute(
            "UPDATE mail_kept SET seen_at = COALESCE(seen_at, ?2) WHERE dir = 'received' AND id = ?1",
            params![id, at],
        )? > 0)
    }

    /// A Huddle page of the person drew message `id`, written to them: when it first did. Whether this is the first time.
    pub fn mail_shown_here(&self, id: &str, at: i64) -> Result<bool> {
        Ok(self.db.execute(
            "UPDATE mail_kept SET shown_at = ?2 WHERE dir = 'received' AND id = ?1 AND shown_at IS NULL",
            params![id, at],
        )? > 0)
    }

    /// The sender and text of a message this machine received, kept for the page.
    pub fn mail_kept_received(&self, id: &str) -> Result<Option<(String, String)>> {
        Ok(self
            .db
            .query_row("SELECT sender, body FROM mail_kept WHERE dir = 'received' AND id = ?1", [id], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .optional()?)
    }

    /// The names of the files of each message kept for the page, by id, where it had any.
    pub fn mail_files(&self, since: i64) -> Result<HashMap<String, Vec<String>>> {
        let mut st = self.db.prepare_cached("SELECT id, files FROM mail_kept WHERE sent_at >= ?1 AND files <> ''")?;
        let rows = st
            .query_map([since], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows.into_iter().map(|(id, f)| (id, f.split('\n').map(str::to_string).collect())).collect())
    }

    /// Held messages that were refused, and what refused them (`by`): kept whatever history keeps, for 30 days, so
    /// that a refusal is never without a trace on the person's page. Not their text.
    pub fn note_refused(&self, msgs: &[Message], by: &str, at: i64) -> Result<()> {
        self.db.execute("DELETE FROM refusals WHERE at < ?1", [at - 30 * 86_400_000])?;
        for m in msgs {
            self.db.execute(
                "INSERT OR IGNORE INTO refusals (id, at, by, sender, recipient) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![m.id, at, by, m.from, m.to],
            )?;
        }
        Ok(())
    }

    /// Refusals from `since` on, oldest first: (id, at, by, sender, recipient, the text where history kept it).
    #[allow(clippy::type_complexity)]
    pub fn refusals(&self, since: i64) -> Result<Vec<(String, i64, String, String, String, Option<String>)>> {
        let mut st = self.db.prepare_cached(
            "SELECT r.id, r.at, r.by, r.sender, r.recipient,
                    (SELECT k.body FROM mail_kept k WHERE k.id = r.id AND k.dir = 'received')
             FROM refusals r WHERE r.at >= ?1 ORDER BY r.at, r.rowid",
        )?;
        let rows = st
            .query_map([since], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    pub fn mail_kept_count(&self) -> Result<i64> {
        Ok(self.db.query_row("SELECT count(*) FROM mail_kept", [], |r| r.get(0))?)
    }

    /// Lets go of what is kept for the page: messages sent more than `keep_ms` ago (every one for 0). And the text of
    /// a message given to its agent more than a day ago leaves the mailbox (as its files do), the row staying so a
    /// retried delivery is still known.
    pub fn mail_prune(&self, now: i64, keep_ms: i64) -> Result<usize> {
        let n = if keep_ms <= 0 {
            self.db.execute("DELETE FROM mail_kept", [])?
        } else {
            self.db.execute("DELETE FROM mail_kept WHERE sent_at < ?1", [now - keep_ms])?
        };
        self.db.execute(
            "UPDATE messages SET body = '' WHERE read_at IS NOT NULL AND read_at < ?1 AND body <> ''",
            [now - files::KEEP_MS],
        )?;
        Ok(n)
    }

    /// A folder named in the `files` column: only one of the ids made here (a ULID), so always just inside the inbox.
    fn dir(&self, kept: &Kept) -> Option<PathBuf> {
        ulid::Ulid::from_string(&kept.dir)
            .ok()
            .filter(|u| u.to_string() == kept.dir)
            .map(|_| self.inbox.join(&kept.dir))
    }

    fn kept(&self, id: &str) -> Result<Option<Kept>> {
        let col: Option<Option<String>> =
            self.db.query_row("SELECT files FROM messages WHERE id = ?1", [id], |r| r.get(0)).optional()?;
        Ok(col.flatten().and_then(|c| serde_json::from_str(&c).ok()))
    }

    /// Stores a message; false if one with this id is already here (a retried delivery). Unless it is held, its files
    /// are saved in a new folder of their own first, and `m` then lists them by path.
    pub fn insert(&self, m: &mut Message, held: bool) -> Result<bool> {
        if self.has(&m.id)? {
            return Ok(false);
        }
        let mut kept = (!m.files.is_empty()).then(|| Kept {
            dir: ulid::Ulid::generate().to_string(),
            bytes: files::size(&m.files),
            files: m.files.iter().map(|f| Attachment { path: None, ..f.clone() }).collect(),
        });
        let mut saved = None;
        if let Some(k) = kept.as_mut().filter(|_| !held) {
            let dir = self.inbox.join(&k.dir);
            k.files = files::save(&dir, &k.files)?;
            saved = Some(dir);
        }
        let n = self.db.execute(
            &format!(
                "INSERT OR IGNORE INTO messages ({MESSAGE_COLS}, held) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)"
            ),
            params![
                m.id,
                m.from,
                m.from_agent,
                m.from_repo,
                m.to,
                m.via,
                m.reply_to,
                m.body,
                m.wake,
                m.sent_at,
                m.approval.as_ref().map(|a| serde_json::to_string(a).expect("approvals serialize")),
                kept.as_ref().map(|k| serde_json::to_string(k).expect("files serialize")),
                held
            ],
        );
        if n.as_ref().is_ok_and(|n| *n == 1) && !held {
            let _ = self.observe_reply(m);
        }
        if n.as_ref().is_ok_and(|n| *n == 1) {
            let _ = self.keep_copy(m, "received", &m.to, if held { "held" } else { "waiting" });
        }
        // Mail went to the session with this name: its name is settled (see `settle_name`).
        if n.as_ref().is_ok_and(|n| *n == 1)
            && let Some((_, name)) = m.to.split_once('/')
        {
            let _ = self.db.execute(
                "INSERT OR IGNORE INTO settled_names (key) SELECT key FROM sessions WHERE name = ?1",
                [name.split('@').next().unwrap_or(name)],
            );
        }
        match (n, saved, kept) {
            (Ok(n), Some(dir), Some(k)) => {
                m.files = files::located(&dir, &k.files);
                Ok(n == 1)
            }
            (Ok(n), ..) => Ok(n == 1),
            (Err(e), dir, _) => {
                if let Some(dir) = dir {
                    let _ = std::fs::remove_dir_all(dir);
                }
                Err(e.into())
            }
        }
    }

    pub fn message(&self, id: &str) -> Result<Option<Message>> {
        let sql = format!("SELECT {MESSAGE_COLS}, held FROM messages WHERE id = ?1");
        Ok(self.db.query_row(&sql, [id], |r| self.row(r)).optional()?)
    }

    /// The machine that took message `id` delivered it to `to`, the name the session it was sent to (at `from`, the
    /// default name it went by before its title named it) goes by now: a reply from there is the one it waits for.
    /// A reply from there that came before this (its machine sent it first, as it flushed its outbox on a reconnect)
    /// counts now, checked as `observe_reply` checks one.
    pub fn readdress_receipt(&self, id: &str, from: &str, to: &str) -> Result<()> {
        let transaction = self.db.unchecked_transaction()?;
        let n = transaction.execute(
            "UPDATE sent_receipts SET recipient = ?3 WHERE id = ?1 AND recipient = ?2",
            params![id, from, to],
        )?;
        if n > 0 {
            transaction.execute(
                "UPDATE sent_receipts SET stage = 'replied', updated_at = ?2 WHERE id = ?1 AND stage <> 'replied' \
                 AND EXISTS (SELECT 1 FROM messages m WHERE m.reply_to = ?1 AND m.held = 0 \
                 AND m.sender = sent_receipts.recipient AND m.recipient = sent_receipts.sender)",
                params![id, crate::util::now_ms()],
            )?;
        }
        transaction.commit()?;
        Ok(())
    }

    /// Who message `id` was sent to, as its receipt says.
    /// Who sent `id` from here and to whom (both as stored), when it was sent from here.
    pub fn receipt_ends(&self, id: &str) -> Result<Option<(String, String)>> {
        Ok(self
            .db
            .query_row("SELECT sender, recipient FROM sent_receipts WHERE id = ?1", [id], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .optional()?)
    }

    pub fn receipt_recipient(&self, id: &str) -> Result<Option<String>> {
        Ok(self.db.query_row("SELECT recipient FROM sent_receipts WHERE id = ?1", [id], |r| r.get(0)).optional()?)
    }

    /// What the machine a message went to says became of it (`Wire::Fate`): never back from given or answered, and
    /// never from refused to anything but itself.
    pub fn receipt_fate(&self, id: &str, stage: &str) -> Result<()> {
        self.receipt_fate_at(id, stage, crate::util::now_ms())
    }

    /// The same, since `at`.
    pub fn receipt_fate_at(&self, id: &str, stage: &str, at: i64) -> Result<()> {
        self.db.execute(
            &format!(
                "UPDATE sent_receipts SET stage=?2,updated_at=?3 WHERE id=?1 AND stage NOT IN ({})",
                final_after(stage)
            ),
            params![id, stage, at],
        )?;
        Ok(())
    }

    fn observe_reply(&self, message: &Message) -> Result<()> {
        if let Some(reply) = &message.reply_to {
            self.db.execute("UPDATE sent_receipts SET stage='replied',updated_at=?4 WHERE id=?1 AND recipient=?2 AND sender=?3 AND stage <> 'replied'", params![reply,message.from,message.to,crate::util::now_ms()])?;
        }
        Ok(())
    }

    pub fn has(&self, id: &str) -> Result<bool> {
        Ok(self.db.query_row("SELECT 1 FROM messages WHERE id = ?1", [id], |_| Ok(())).optional()?.is_some())
    }

    /// A mailbox's unread messages, in the order they were sent: those sent the same millisecond in the order they came
    /// (their ids, random within a millisecond, say nothing of it).
    pub fn unread(&self, recipient: &str) -> Result<Vec<Message>> {
        let mut st = self.db.prepare_cached(&format!(
            "SELECT {MESSAGE_COLS}, held FROM messages WHERE recipient = ?1 AND read_at IS NULL AND held = 0 ORDER BY sent_at, rowid"
        ))?;
        let rows = st.query_map([recipient], |r| self.row(r))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Whether a mailbox has unread mail that wakes its session.
    pub fn unread_wakes(&self, recipient: &str) -> Result<bool> {
        Ok(self.db.query_row(
            "SELECT EXISTS(SELECT 1 FROM messages WHERE recipient = ?1 AND read_at IS NULL AND held = 0 AND wake != 0)",
            [recipient],
            |r| r.get(0),
        )?)
    }

    pub fn unread_count(&self, recipient: &str) -> Result<u32> {
        Ok(self.db.query_row(
            "SELECT COUNT(*) FROM messages WHERE recipient = ?1 AND read_at IS NULL AND held = 0",
            [recipient],
            |r| r.get(0),
        )?)
    }

    pub fn held(&self) -> Result<Vec<Message>> {
        let mut st = self.db.prepare_cached(&format!(
            "SELECT {MESSAGE_COLS}, held FROM messages WHERE held = 1 ORDER BY sent_at, rowid"
        ))?;
        let rows = st.query_map([], |r| self.row(r))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// The bytes of teammates' files this machine keeps: saved, or held for approval.
    pub fn files_kept(&self) -> Result<usize> {
        let sql = "SELECT COALESCE(SUM(json_extract(files, '$.bytes')), 0) FROM messages WHERE files IS NOT NULL";
        Ok(self.db.query_row(sql, [], |r| r.get::<_, i64>(0))?.max(0) as usize)
    }

    /// The same, of files from `person`'s sessions.
    pub fn files_kept_from(&self, person: &str) -> Result<usize> {
        let sql = "SELECT COALESCE(SUM(json_extract(files, '$.bytes')), 0) FROM messages
                   WHERE files IS NOT NULL AND substr(sender, 1, length(?1) + 1) = ?1 || '/'";
        Ok(self.db.query_row(sql, [person], |r| r.get::<_, i64>(0))?.max(0) as usize)
    }

    /// Lets files go: a day after their message was read, a week after they came while it is unread (the message stays,
    /// without them), and a message held a week with files goes altogether. Then deletes every folder in the inbox
    /// folder that no kept message names.
    pub fn sweep_files(&self, now: i64) -> Result<()> {
        self.prune_receipts(now)?;
        let mut st = self.db.prepare("SELECT id, files, read_at, held FROM messages WHERE files IS NOT NULL")?;
        let rows: Vec<(String, String, Option<i64>, bool)> =
            st.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?.collect::<rusqlite::Result<_>>()?;
        let mut keep = HashSet::new();
        for (id, col, read_at, held) in rows {
            let kept: Option<Kept> = serde_json::from_str(&col).ok();
            let came =
                kept.as_ref().and_then(|k| ulid::Ulid::from_string(&k.dir).ok()).map(|u| u.timestamp_ms() as i64);
            let fresh = came.is_some_and(|t| t > now - files::KEEP_UNREAD_MS);
            if held {
                if !fresh {
                    self.discard_receipt(&id, "expired", now)?;
                    self.db.execute("DELETE FROM messages WHERE id = ?1", [&id])?;
                }
            } else if (read_at.is_none() && fresh) || read_at.is_some_and(|t| t > now - files::KEEP_MS) {
                if let Some(k) = &kept {
                    keep.insert(k.dir.clone());
                }
            } else {
                self.db.execute("UPDATE messages SET files = NULL WHERE id = ?1", [&id])?;
            }
        }
        if let Ok(entries) = std::fs::read_dir(&self.inbox) {
            for e in entries.flatten() {
                if !keep.contains(&*e.file_name().to_string_lossy()) {
                    let _ = std::fs::remove_dir_all(e.path());
                }
            }
        }
        Ok(())
    }

    /// Approves (`release`) or drops held messages; returns the ones affected, and those whose files couldn't be saved
    /// (which stay held). An approved message's files are saved now; a dropped one's never are.
    pub fn settle_held(&self, ids: &[String], release: bool) -> Result<(Vec<Message>, Vec<Unsaved>)> {
        let held = self.held()?;
        let picked: Vec<Message> = held.into_iter().filter(|m| ids.is_empty() || ids.contains(&m.id)).collect();
        let (mut done, mut unsaved) = (Vec::new(), Vec::new());
        for mut m in picked {
            if !release {
                let transaction = self.db.unchecked_transaction()?;
                self.discard_receipt(&m.id, "rejected", crate::util::now_ms())?;
                self.db.execute(
                    "UPDATE mail_kept SET stage = 'refused', updated_at = ?2 WHERE dir = 'received' AND id = ?1",
                    params![m.id, crate::util::now_ms()],
                )?;
                self.db.execute("DELETE FROM messages WHERE id = ?1", [&m.id])?;
                transaction.commit()?;
                done.push(m);
                continue;
            }
            let mut col = None;
            let mut saved = None;
            if let Some(mut k) = self.kept(&m.id)? {
                let Some(dir) = self.dir(&k) else {
                    unsaved.push((m.id.clone(), "its files' record is damaged".into()));
                    continue;
                };
                match files::save(&dir, &k.files) {
                    Ok(names) => k.files = names,
                    Err(e) => {
                        unsaved.push((m.id.clone(), format!("{e:#}")));
                        continue;
                    }
                }
                m.files = files::located(&dir, &k.files);
                col = Some(serde_json::to_string(&k).expect("files serialize"));
                saved = Some(dir);
            }
            if let Err(e) =
                self.db.execute("UPDATE messages SET held = 0, files = ?2 WHERE id = ?1", params![m.id, col])
            {
                if let Some(dir) = saved {
                    let _ = std::fs::remove_dir_all(dir);
                }
                return Err(e.into());
            }
            let _ = self.count(crate::util::now_ms(), Counted::Received);
            let _ = self.observe_reply(&m);
            // Passed on by the person, who read it to do so: seen by them, so it does not come back to them as a new
            // wait in the session it went to (it waits there for the agent, not for them).
            let _ = self.db.execute(
                "UPDATE mail_kept SET seen_at = COALESCE(seen_at, ?2) WHERE dir = 'received' AND id = ?1",
                params![m.id, crate::util::now_ms()],
            );
            done.push(m);
        }
        Ok((done, unsaved))
    }

    pub fn outbox_add(&self, target: &str, m: &Message) -> Result<()> {
        self.db.execute(
            "INSERT OR REPLACE INTO outbox (id, target, msg, created_at) VALUES (?1, ?2, ?3, ?4)",
            params![m.id, target, serde_json::to_string(m)?, m.sent_at],
        )?;
        Ok(())
    }

    /// An undelivered message goes to another machine instead (another computer of the same person).
    pub fn outbox_retarget(&self, id: &str, target: &str) -> Result<()> {
        self.db.execute("UPDATE outbox SET target = ?2 WHERE id = ?1", params![id, target])?;
        Ok(())
    }

    /// Undelivered messages for a machine; older than a week are given up on.
    pub fn outbox_for(&self, target: &str, now: i64) -> Result<(Vec<Message>, usize)> {
        let expired = self.db.execute("DELETE FROM outbox WHERE created_at < ?1", [now - 7 * 86_400_000])?;
        let mut st = self.db.prepare_cached("SELECT msg FROM outbox WHERE target = ?1 ORDER BY created_at, rowid")?;
        let rows = st.query_map([target], |r| r.get::<_, String>(0))?;
        Ok((rows.filter_map(|r| r.ok().and_then(|s| serde_json::from_str(&s).ok())).collect(), expired))
    }

    /// The receiving machine answered for a message: it leaves the outbox, and counts as sent if that machine took it
    /// (once, however many answers come).
    pub fn outbox_done(&self, id: &str, taken: bool) -> Result<bool> {
        let transaction = self.db.unchecked_transaction()?;
        let removed = self.db.execute("DELETE FROM outbox WHERE id = ?1", [id])? == 1;
        if removed {
            self.db.execute(
                "UPDATE sent_receipts SET stage=?3,updated_at=?2 WHERE id=?1 AND stage NOT IN ('handed_to_agent','replied')",
                params![id, crate::util::now_ms(), if taken {"accepted"} else {"rejected"}],
            )?;
            if taken {
                let _ = self.count(crate::util::now_ms(), Counted::Sent);
            }
        }
        transaction.commit()?;
        Ok(removed)
    }

    /// Adds one to today's count (by UTC day). Only numbers are kept, and only for the last few days.
    pub fn count(&self, now: i64, what: Counted) -> Result<()> {
        let col = match what {
            Counted::Sent => "sent",
            Counted::Received => "received",
        };
        self.db.execute(
            &format!(
                "INSERT INTO counts (day, {col}) VALUES (date(?1 / 1000, 'unixepoch'), 1)
                 ON CONFLICT (day) DO UPDATE SET {col} = {col} + 1"
            ),
            [now],
        )?;
        self.db.execute(
            "DELETE FROM counts WHERE rowid NOT IN (SELECT rowid FROM counts ORDER BY rowid DESC LIMIT ?1)",
            [COUNTS_KEPT],
        )?;
        Ok(())
    }

    /// The days shown that had messages, oldest first.
    pub fn counts(&self, now: i64) -> Result<Vec<DayCount>> {
        let mut st = self.db.prepare_cached(
            "SELECT day, sent, received FROM counts
             WHERE day BETWEEN date(?1 / 1000, 'unixepoch', ?2) AND date(?1 / 1000, 'unixepoch', ?3) ORDER BY day",
        )?;
        // SQLite integers are i64; a count is never negative.
        let count = |r: &rusqlite::Row, i: usize| r.get::<_, i64>(i).map(|n| n.max(0) as u64);
        let rows = st.query_map(params![now, COUNTS_FROM, COUNTS_TO], |r| {
            Ok(DayCount { day: r.get(0)?, sent: count(r, 1)?, received: count(r, 2)? })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// The machines this machine verified in `team` (`verify::team_key`), each with the name its person had then, the
    /// `ts` of the member entry that was verified, and whether the person confirmed it in a window.
    pub fn key_checks(&self, team: &str) -> Result<HashMap<iroh::EndpointId, (String, i64, bool)>> {
        let mut st =
            self.db.prepare_cached("SELECT endpoint, person, entry, confirmed FROM key_checks WHERE team = ?1")?;
        let rows = st.query_map([team], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?, r.get::<_, i64>(3)? != 0))
        })?;
        let mut out = HashMap::new();
        for row in rows {
            let (endpoint, person, entry, confirmed) = row?;
            if let Ok(e) = endpoint.parse() {
                out.insert(e, (person, entry, confirmed));
            }
        }
        Ok(out)
    }

    /// When each machine key of `team` was marked as compared, for marks made through the window.
    pub fn key_check_times(&self, team: &str) -> Result<HashMap<String, i64>> {
        let mut st = self.db.prepare_cached("SELECT endpoint, at FROM key_checks WHERE team = ?1 AND confirmed = 1")?;
        let rows = st.query_map([team], |r| Ok((r.get(0)?, r.get(1)?)))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// The `ts` of this machine's own member entry when each machine of `team` was marked as compared (0: not known,
    /// a mark from before it was recorded), for marks made through the window.
    pub fn key_check_mine(&self, team: &str) -> Result<HashMap<String, i64>> {
        let mut st =
            self.db.prepare_cached("SELECT endpoint, mine FROM key_checks WHERE team = ?1 AND confirmed = 1")?;
        let rows = st.query_map([team], |r| Ok((r.get(0)?, r.get(1)?)))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Whether `team` holds marks for `person` made before marks needed a confirmation window.
    pub fn legacy_key_checks(&self, team: &str, person: &str) -> Result<bool> {
        let mut st =
            self.db.prepare_cached("SELECT 1 FROM key_checks WHERE team = ?1 AND person = ?2 AND confirmed = 0")?;
        Ok(st.exists(params![team, person])?)
    }

    /// Records `person`'s machines (each with its member entry's `ts`) as verified in `team`, in place of whatever was
    /// recorded for them before. Only a confirmation window's answer leads here (`Daemon::verified_in_person`).
    pub fn put_key_checks(
        &self,
        team: &str,
        person: &str,
        machines: &[(iroh::EndpointId, i64)],
        digest: &str,
        at: i64,
        mine: i64,
    ) -> Result<()> {
        let transaction = self.db.unchecked_transaction()?;
        transaction.execute("DELETE FROM key_checks WHERE team = ?1 AND person = ?2", params![team, person])?;
        for (e, entry) in machines {
            transaction.execute(
                "INSERT OR REPLACE INTO key_checks (team, endpoint, person, digest, at, entry, confirmed, mine) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, ?7)",
                params![team, e.to_string(), person, digest, at, entry, mine],
            )?;
        }
        transaction.commit()?;
        Ok(())
    }

    /// Marks every row for `person` in `team` as made before confirmation windows, as an upgraded store has them.
    #[cfg(test)]
    pub fn unconfirm_key_checks(&self, team: &str, person: &str) -> Result<usize> {
        let sql = "UPDATE key_checks SET confirmed = 0 WHERE team = ?1 AND person = ?2";
        Ok(self.db.execute(sql, params![team, person])?)
    }

    /// Drops what was recorded for `person` in `team`; how many machines that was.
    pub fn forget_key_checks(&self, team: &str, person: &str) -> Result<usize> {
        Ok(self.db.execute("DELETE FROM key_checks WHERE team = ?1 AND person = ?2", params![team, person])?)
    }

    pub fn get(&self, key: &str) -> Result<Option<String>> {
        Ok(self.db.query_row("SELECT value FROM kv WHERE key = ?1", [key], |r| r.get(0)).optional()?)
    }

    /// Since when this computer can know what agents did: when its store was made, or the first activity it holds if
    /// that is older (a teammate's work, or one read from before). None for a store made before this was kept.
    pub fn began(&self) -> Result<Option<i64>> {
        let made: Option<i64> = self.get("began")?.and_then(|v| v.parse().ok());
        let Some(made) = made else { return Ok(None) };
        let first: Option<i64> = self.db.query_row("SELECT MIN(at) FROM activity", [], |r| r.get(0))?;
        Ok(Some(first.map_or(made, |f| f.min(made))))
    }

    pub fn set(&self, key: &str, value: &str) -> Result<()> {
        self.db.execute("INSERT OR REPLACE INTO kv (key, value) VALUES (?1, ?2)", params![key, value])?;
        Ok(())
    }

    pub fn prefixed(&self, prefix: &str) -> Result<Vec<(String, String)>> {
        let mut st = self.db.prepare_cached("SELECT key, value FROM kv WHERE key >= ?1 AND key < ?1 || x'ff'")?;
        let rows = st.query_map([prefix], |r| Ok((r.get(0)?, r.get(1)?)))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Writes everything in the log into the database and empties the log, so what was deleted (with `secure_delete`,
    /// overwritten) isn't still in it.
    pub fn scrub(&self) -> Result<()> {
        self.db.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |_| Ok(()))?;
        Ok(())
    }

    pub fn delete_prefix(&self, prefix: &str) -> Result<()> {
        self.db.execute("DELETE FROM kv WHERE key >= ?1 AND key < ?1 || x'ff'", [prefix])?;
        Ok(())
    }

    pub fn mark_read(&self, ids: &[String], now: i64) -> Result<Vec<String>> {
        let mut st = self.db.prepare_cached("UPDATE messages SET read_at = ?2 WHERE id = ?1 AND read_at IS NULL")?;
        let mut changed = Vec::new();
        for id in ids {
            if st.execute(params![id, now])? > 0 {
                changed.push(id.clone());
            }
        }
        Ok(changed)
    }

    /// Unread mail follows a rename. On reclaim, keep the claimant attached so a later registration cannot inherit the mail.
    /// The database itself, for a subject that keeps a table of its own (`daemon/boxes.rs`).
    pub fn db(&self) -> &Connection {
        &self.db
    }

    pub fn rename(&self, person: &str, old_name: &str, new_name: &str, claimant: Option<&str>) -> Result<()> {
        let transaction = self.db.unchecked_transaction()?;
        transaction.execute(
            "UPDATE messages SET recipient = ?2 WHERE recipient = ?1 AND read_at IS NULL",
            params![format!("{person}/{old_name}"), format!("{person}/{new_name}")],
        )?;
        transaction.execute("DELETE FROM sessions WHERE name = ?1", [new_name])?;
        let moved = transaction.execute(
            "UPDATE sessions SET name = ?2, attached = max(attached, ?3 IS NOT NULL)
             WHERE name = ?1 AND (?3 IS NULL OR key = ?3)",
            params![old_name, new_name, claimant],
        )?;
        anyhow::ensure!(claimant.is_none() || moved == 1, "the session being renamed is no longer registered");
        transaction.commit()?;
        Ok(())
    }

    /// Remembers a session under its name. A session has one name: if it had another before (its own was taken by a
    /// live session meanwhile), that one goes, and its unread mail comes along to the new one.
    pub fn upsert_session(&self, s: &Remembered, person: &str) -> Result<()> {
        let before: Vec<String> = {
            let mut st = self.db.prepare_cached("SELECT name FROM sessions WHERE key = ?1 AND name != ?2")?;
            st.query_map(params![s.key, s.name], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?
        };
        for old in before {
            self.rename(person, &old, &s.name, None)?;
        }
        // Once reachable, a session stays so for as long as it is remembered.
        self.db.execute(
            &format!(
                "INSERT INTO sessions ({SESSION_COLS}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
                 ON CONFLICT (name) DO UPDATE SET key = ?2, agent = ?3, cwd = ?4, repo = ?5, branch = ?6,
                 doing = ?7, tier = ?8, last_seen = ?9,
                 attached = CASE WHEN key = ?2 THEN max(attached, ?10) ELSE ?10 END,
                 mailbox = CASE WHEN key = ?2 THEN max(mailbox, ?11) ELSE ?11 END,
                 native_app = CASE WHEN key = ?2 THEN native_app ELSE 0 END,
                 native_hook_at = CASE WHEN key = ?2 THEN native_hook_at ELSE NULL END,
                 native_dirs = CASE WHEN key = ?2 THEN native_dirs ELSE '[]' END,
                 codex_home = CASE WHEN key = ?2 THEN codex_home ELSE NULL END,
                 former = CASE WHEN key = ?2 THEN former ELSE NULL END,
                 told_renamed = CASE WHEN key = ?2 THEN told_renamed ELSE 0 END"
            ),
            params![
                s.name,
                s.key,
                s.agent,
                s.cwd,
                s.repo,
                s.branch,
                s.doing,
                s.tier.as_str(),
                s.last_seen,
                s.attached,
                s.mailbox
            ],
        )?;
        Ok(())
    }

    pub fn touch_session(&self, name: &str, now: i64) -> Result<()> {
        self.db.execute("UPDATE sessions SET last_seen = ?2 WHERE name = ?1", params![name, now])?;
        Ok(())
    }

    /// Forgets the sessions not seen since `before`, other than `live` ones and the person's own mailboxes (`mailbox`), and
    /// deletes the mail they never read, so a session that takes the name later doesn't get it (see `forget_session`).
    pub fn forget_sessions(&self, before: i64, live: &HashSet<&str>, person: &str) -> Result<()> {
        let mut st = self
            .db
            .prepare_cached(&format!("SELECT {SESSION_COLS} FROM sessions WHERE last_seen < ?1 AND mailbox = 0"))?;
        let gone: Vec<Remembered> = st.query_map([before], remembered)?.collect::<rusqlite::Result<_>>()?;
        for r in gone.iter().filter(|r| !live.contains(r.name.as_str())) {
            self.forget_session(r, person)?;
        }
        Ok(())
    }

    /// Forgets one session, with the mail it never read and that mail's files. Mail held for the person goes too when
    /// the name was kept for the session: it was that conversation's, never the next one's. Otherwise it stays the
    /// person's to settle, for whoever has the name.
    pub fn forget_session(&self, r: &Remembered, person: &str) -> Result<()> {
        let transaction = self.db.unchecked_transaction()?;
        let unread = if r.kept() {
            "FROM messages WHERE recipient = ?1 AND read_at IS NULL"
        } else {
            "FROM messages WHERE recipient = ?1 AND read_at IS NULL AND held = 0"
        };
        let name = r.name.as_str();
        let to = format!("{person}/{name}");
        let mut cols = self.db.prepare_cached(&format!("SELECT files {unread} AND files IS NOT NULL"))?;
        let cols: Vec<String> = cols.query_map([&to], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
        self.db.execute(&format!("UPDATE sent_receipts SET stage='expired',updated_at=?2 WHERE id IN (SELECT id {unread}) AND stage NOT IN ('handed_to_agent','replied')"),params![to,crate::util::now_ms()])?;
        self.db.execute(&format!("DELETE {unread}"), [&to])?;
        self.db.execute("DELETE FROM sessions WHERE name = ?1", [name])?;
        transaction.commit()?;
        for kept in cols.iter().filter_map(|c| serde_json::from_str::<Kept>(c).ok()) {
            if let Some(dir) = self.dir(&kept) {
                let _ = std::fs::remove_dir_all(dir);
            }
        }
        Ok(())
    }

    /// Settles a session's name: a title never renames it. Someone chose it (`/rename`, `set_name`, a name it
    /// registered with), it came from the conversation's title, or mail went to or from it (a reply goes to the name
    /// the mail had).
    pub fn settle_name(&self, key: &str) -> Result<()> {
        self.db.execute("INSERT OR IGNORE INTO settled_names (key) VALUES (?1)", [key])?;
        Ok(())
    }

    pub fn name_settled(&self, key: &str) -> Result<bool> {
        Ok(self.db.prepare_cached("SELECT 1 FROM settled_names WHERE key = ?1")?.exists([key])?)
    }

    pub fn session_by_key(&self, key: &str) -> Result<Option<Remembered>> {
        let sql = format!("SELECT {SESSION_COLS} FROM sessions WHERE key = ?1 ORDER BY last_seen DESC LIMIT 1");
        Ok(self.db.query_row(&sql, [key], remembered).optional()?)
    }

    /// The session remembered as `name`: by its name, or else by the default name it went by before its title named
    /// it (`former`), which stays its own while it is remembered.
    pub fn session_by_name(&self, name: &str) -> Result<Option<Remembered>> {
        let sql = format!(
            "SELECT {SESSION_COLS} FROM sessions WHERE name = ?1 OR former = ?1 ORDER BY name = ?1 DESC, last_seen DESC \
             LIMIT 1"
        );
        Ok(self.db.query_row(&sql, [name], remembered).optional()?)
    }

    /// Remembers the default name the session `name` went by before its title named it (`None`: no such name), and
    /// whether its hooks have told it the name it goes by now.
    pub fn set_former(&self, name: &str, former: Option<&str>, told: bool) -> Result<()> {
        self.db.execute(
            "UPDATE sessions SET former = ?2, told_renamed = ?3 WHERE name = ?1",
            params![name, former, former.is_some() && told],
        )?;
        Ok(())
    }

    /// The default name the session `key` went by before its title named it, as remembered, and whether its hooks
    /// told it its name now.
    pub fn former(&self, key: &str) -> Result<Option<(String, bool)>> {
        let sql = "SELECT former, told_renamed FROM sessions WHERE key = ?1 ORDER BY last_seen DESC LIMIT 1";
        let row: Option<(Option<String>, bool)> =
            self.db.query_row(sql, [key], |r| Ok((r.get(0)?, r.get(1)?))).optional()?;
        Ok(row.and_then(|(f, told)| Some((f?, told))))
    }

    /// `key` takes `name`: a remembered session that went by it before its title named it, and has not kept it, gives
    /// it up for good, so it never comes back to that session after a restart.
    pub fn give_up_former(&self, name: &str, key: &str) -> Result<()> {
        self.db.execute(
            "UPDATE sessions SET former = NULL, told_renamed = 0 WHERE former = ?1 AND key <> ?2",
            params![name, key],
        )?;
        Ok(())
    }

    /// Each remembered session's former default name (see `set_former`), by its name now.
    pub fn formers(&self) -> Result<HashMap<String, String>> {
        let mut st = self.db.prepare_cached("SELECT name, former FROM sessions WHERE former IS NOT NULL")?;
        let rows = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    pub fn sessions(&self) -> Result<Vec<Remembered>> {
        let mut st = self.db.prepare_cached(&format!("SELECT {SESSION_COLS} FROM sessions ORDER BY name"))?;
        let rows = st.query_map([], remembered)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// The `CODEX_HOME` the hooks of the Codex session `key` run with (`None`: the default home).
    pub fn remember_codex_home(&self, key: &str, home: Option<&str>) -> Result<()> {
        self.db.execute("UPDATE sessions SET codex_home=?2 WHERE key=?1 AND agent='codex'", params![key, home])?;
        Ok(())
    }

    pub fn codex_home(&self, key: &str) -> Result<Option<String>> {
        let sql = "SELECT codex_home FROM sessions WHERE key=?1 AND agent='codex' ORDER BY last_seen DESC LIMIT 1";
        Ok(self.db.query_row(sql, [key], |r| r.get(0)).optional()?.flatten())
    }

    pub fn remember_native_app(&self, key: &str, hook_at: Option<i64>, dirs: &[String]) -> Result<()> {
        self.db.execute(
            "UPDATE sessions SET native_app=?2,native_hook_at=?3,native_dirs=?4 WHERE key=?1 AND agent='antigravity'",
            params![key, hook_at.is_some(), hook_at, serde_json::to_string(dirs)?],
        )?;
        Ok(())
    }

    pub fn native_app_roots(&self, key: &str) -> Result<Option<Vec<String>>> {
        let roots: Option<String> = self
            .db
            .query_row(
                "SELECT native_dirs FROM sessions WHERE key=?1 AND agent='antigravity' AND native_app=1",
                [key],
                |row| row.get(0),
            )
            .optional()?;
        Ok(roots.map(|value| serde_json::from_str::<Vec<String>>(&value)).transpose()?.filter(|dirs| !dirs.is_empty()))
    }

    pub fn native_app_sessions(&self, since: i64) -> Result<Vec<(Remembered, i64)>> {
        let mut statement=self.db.prepare(&format!("SELECT {SESSION_COLS},native_hook_at FROM sessions WHERE native_app=1 AND agent='antigravity' AND last_seen>=?1 AND native_hook_at IS NOT NULL"))?;
        Ok(statement
            .query_map([since], |row| Ok((remembered(row)?, row.get(11)?)))?
            .collect::<rusqlite::Result<_>>()?)
    }
}

/// A grant as the store holds it: the signed grant, when it arrived here, and why it ended early (`revoked` or
/// `void`), if it did.
pub type GrantRow = (crate::team::Signed<crate::grant::Grant>, i64, Option<String>);

/// Grants (see `crate::grant`): those this machine holds, and the revokes it heard of. `team` is `grant::domain`.
/// `expires_at` is the grant's effective expiry on this machine. A revoke outlives its grant (`TOMBSTONE_KEEP_MS`), so
/// a copy of the grant that comes again is not kept; a local void writes one too, so re-adding a person never revives
/// a voided grant.
impl Store {
    /// Keeps a grant that arrived at `received_at`, or the same grant with a later end. False if it is here already
    /// as it is, or was revoked or voided.
    pub fn put_grant(
        &self,
        team: &str,
        signed: &crate::team::Signed<crate::grant::Grant>,
        received_at: i64,
    ) -> Result<bool> {
        let g = &signed.body;
        let revoked: bool =
            self.db.prepare_cached("SELECT 1 FROM grant_revokes WHERE grant_id = ?1")?.exists([&g.id])?;
        if revoked {
            return Ok(false);
        }
        // The same grant given again for longer (`give_grant` extends the one there is): the later end replaces the
        // earlier, for exactly the same right, people, project and session. Anything else of that id stays as it was.
        let n = self.db.execute(
            "INSERT INTO grants (id, team, grantor, grantee, right, project, origin, session, signed,
             received_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
             ON CONFLICT(id) DO UPDATE SET signed = excluded.signed, received_at = excluded.received_at,
               expires_at = excluded.expires_at
             WHERE excluded.expires_at > grants.expires_at AND grants.team = excluded.team
               AND grants.grantor = excluded.grantor AND grants.grantee = excluded.grantee
               AND grants.right = excluded.right AND grants.project = excluded.project
               AND grants.origin IS excluded.origin AND grants.session IS excluded.session",
            params![
                g.id,
                team,
                g.grantor,
                g.grantee,
                g.right.as_str(),
                g.project,
                g.session.as_ref().map(|s| s.origin.to_string()),
                g.session.as_ref().map(|s| s.session.clone()),
                serde_json::to_string(signed)?,
                received_at,
                crate::grant::effective_expiry(g, received_at),
            ],
        )?;
        Ok(n > 0)
    }

    /// Every grant held in `team`, with when it arrived and why it ended early, if it did. Oldest first.
    pub fn grants(&self, team: &str) -> Result<Vec<GrantRow>> {
        let mut st = self.db.prepare_cached(
            "SELECT g.signed, g.received_at, r.reason FROM grants g LEFT JOIN grant_revokes r ON r.grant_id = g.id
              WHERE g.team = ?1 ORDER BY g.received_at, g.id",
        )?;
        let rows = st.query_map([team], |r| Ok((r.get::<_, String>(0)?, r.get(1)?, r.get(2)?)))?;
        let mut out = Vec::new();
        for row in rows {
            let (signed, received_at, reason) = row?;
            // A row this build can't read gives nothing.
            if let Ok(signed) = serde_json::from_str(&signed) {
                out.push((signed, received_at, reason));
            }
        }
        Ok(out)
    }

    /// One grant held in `team`.
    pub fn grant(&self, team: &str, id: &str) -> Result<Option<GrantRow>> {
        let row: Option<(String, i64, Option<String>)> = self
            .db
            .query_row(
                "SELECT g.signed, g.received_at, r.reason FROM grants g LEFT JOIN grant_revokes r ON r.grant_id = g.id
                  WHERE g.team = ?1 AND g.id = ?2",
                params![team, id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?;
        Ok(row.and_then(|(s, at, reason)| Some((serde_json::from_str(&s).ok()?, at, reason))))
    }

    /// Keeps the passkey confirmation of the grant `id`, in place of an earlier one: the caller keeps it only with the
    /// signed grant it confirms (`put_grant` kept that one).
    pub fn put_grant_proof(&self, id: &str, proof: &crate::passkey::Proof) -> Result<()> {
        self.db.execute(
            "INSERT OR REPLACE INTO grant_proofs (grant_id, proof) VALUES (?1, ?2)",
            params![id, serde_json::to_string(proof)?],
        )?;
        Ok(())
    }

    /// The passkey confirmation kept with the grant `id`, if any.
    pub fn grant_proof(&self, id: &str) -> Option<crate::passkey::Proof> {
        let s: Option<String> = self
            .db
            .query_row("SELECT proof FROM grant_proofs WHERE grant_id = ?1", [id], |r| r.get(0))
            .optional()
            .ok()
            .flatten();
        s.and_then(|s| serde_json::from_str(&s).ok())
    }

    /// Records that the grant `id` ended early: `revoked` (with the signed revoke), or `void` here. True when new.
    pub fn put_revoke(
        &self,
        team: &str,
        id: &str,
        signed: Option<&crate::team::Signed<crate::grant::GrantRevoke>>,
        reason: &str,
        at: i64,
    ) -> Result<bool> {
        let signed = signed.map(serde_json::to_string).transpose()?;
        let n = self.db.execute(
            "INSERT OR IGNORE INTO grant_revokes (grant_id, team, signed, reason, at) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![id, team, signed, reason, at],
        )?;
        Ok(n > 0)
    }

    /// When each grant of `team` that ended early ended here, and why (`revoked`, `void`), by grant id.
    pub fn revoke_times(&self, team: &str) -> Result<HashMap<String, (i64, String)>> {
        let mut st = self.db.prepare_cached("SELECT grant_id, at, reason FROM grant_revokes WHERE team = ?1")?;
        let rows = st.query_map([team], |r| Ok((r.get::<_, String>(0)?, (r.get(1)?, r.get(2)?))))?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    /// Every revoke kept in `team`, by grant id: the signed revoke, or `None` for a local void.
    #[allow(clippy::type_complexity)]
    pub fn revokes(&self, team: &str) -> Result<Vec<(String, Option<crate::team::Signed<crate::grant::GrantRevoke>>)>> {
        let mut st =
            self.db.prepare_cached("SELECT grant_id, signed FROM grant_revokes WHERE team = ?1 ORDER BY at")?;
        let rows = st.query_map([team], |r| Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?)))?;
        let mut out = Vec::new();
        for row in rows {
            let (id, signed) = row?;
            out.push((id, signed.and_then(|s| serde_json::from_str(&s).ok())));
        }
        Ok(out)
    }

    /// Drops grants that ended more than `ENDED_KEEP_MS` ago, and revokes older than `TOMBSTONE_KEEP_MS`. A revoked
    /// grant is kept until it ends as well: `grant_sync_for` sends a revoke only with its grant, to machines that may
    /// still hold it live, however long they were offline.
    pub fn prune_grants(&self, now: i64) -> Result<()> {
        use crate::grant::{ENDED_KEEP_MS, TOMBSTONE_KEEP_MS};
        let transaction = self.db.unchecked_transaction()?;
        transaction.execute("DELETE FROM grants WHERE expires_at < ?1", [now.saturating_sub(ENDED_KEEP_MS)])?;
        transaction.execute("DELETE FROM grant_revokes WHERE at < ?1", [now.saturating_sub(TOMBSTONE_KEEP_MS)])?;
        transaction.commit()?;
        Ok(())
    }

    /// Drops every grant and revoke of `team`, or of every team (`None`): this machine left, or was removed.
    pub fn forget_grants(&self, team: Option<&str>) -> Result<()> {
        let transaction = self.db.unchecked_transaction()?;
        match team {
            Some(t) => {
                transaction.execute("DELETE FROM grants WHERE team = ?1", [t])?;
                transaction.execute("DELETE FROM grant_revokes WHERE team = ?1", [t])?;
            }
            None => {
                transaction.execute("DELETE FROM grants", [])?;
                transaction.execute("DELETE FROM grant_revokes", [])?;
            }
        }
        transaction.commit()?;
        Ok(())
    }

    /// One grant held in `team`, by id, as an approval answer's evidence takes it: the signed grant, when it arrived
    /// here, and why it ended early, if it did.
    pub fn grant_held(&self, team: &str, id: &str) -> Result<Option<GrantRow>> {
        self.grant(team, id)
    }
}

/// The approval record (see `crate::approval`): one append-only table of hash-chained rows, each sealed by this
/// machine's key, and the request ids an answer was used for. Nothing here updates or deletes a row of either, and no
/// other path does: leaving a team, `forget_grants` and `scrub` leave them alone.
const RECORD_COLS: &str = "seq, team, kind, at, request, session, call, body, prev, hash, sig";

fn record_row(r: &Row) -> rusqlite::Result<crate::approval::RecordRow> {
    Ok(crate::approval::RecordRow {
        seq: r.get::<_, i64>(0)? as u64,
        team: r.get(1)?,
        kind: r.get(2)?,
        at: r.get(3)?,
        request: r.get(4)?,
        session: r.get(5)?,
        call: r.get(6)?,
        body: r.get(7)?,
        prev: r.get(8)?,
        hash: r.get(9)?,
        sig: r.get(10)?,
    })
}

impl Store {
    /// The last row's number and hash.
    pub fn record_last(&self) -> Result<Option<(u64, String)>> {
        Ok(self
            .db
            .query_row("SELECT seq, hash FROM approval_record ORDER BY seq DESC LIMIT 1", [], |r| {
                Ok((r.get::<_, i64>(0)? as u64, r.get(1)?))
            })
            .optional()?)
    }

    /// Appends `row`. With `used`, in the same transaction, first marks that request id used: if it already was,
    /// nothing is written and the answer is false.
    pub fn record_insert(&self, row: &crate::approval::RecordRow, used: Option<&str>) -> Result<bool> {
        let transaction = self.db.unchecked_transaction()?;
        if let Some(id) = used {
            let n = transaction
                .execute("INSERT OR IGNORE INTO approval_used (request, at) VALUES (?1, ?2)", params![id, row.at])?;
            if n == 0 {
                return Ok(false);
            }
        }
        transaction.execute(
            &format!(
                "INSERT INTO approval_record ({RECORD_COLS}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)"
            ),
            params![
                row.seq as i64,
                row.team,
                row.kind,
                row.at,
                row.request,
                row.session,
                row.call,
                row.body,
                row.prev,
                row.hash,
                row.sig
            ],
        )?;
        transaction.commit()?;
        Ok(true)
    }

    /// Up to `limit` rows from `from_seq` on, in order.
    // Part C's export and verify read the record through this.
    #[cfg_attr(not(test), allow(dead_code))]
    pub fn record_rows(&self, from_seq: u64, limit: u32) -> Result<Vec<crate::approval::RecordRow>> {
        let mut st = self.db.prepare_cached(&format!(
            "SELECT {RECORD_COLS} FROM approval_record WHERE seq >= ?1 ORDER BY seq LIMIT ?2"
        ))?;
        let rows = st.query_map(params![from_seq as i64, limit], record_row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// The latest `limit` rows written from `since` on, in order.
    pub fn record_since(&self, since: i64, limit: u32) -> Result<Vec<crate::approval::RecordRow>> {
        let mut st = self.db.prepare_cached(&format!(
            "SELECT * FROM (SELECT {RECORD_COLS} FROM approval_record WHERE at >= ?1 ORDER BY seq DESC LIMIT ?2)
             ORDER BY seq"
        ))?;
        let rows = st.query_map(params![since, limit], record_row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// How many requests the record holds, asked here or of this person, and when the first was.
    pub fn record_requests(&self) -> Result<(i64, Option<i64>)> {
        Ok(self.db.query_row(
            "SELECT COUNT(*), MIN(at) FROM approval_record WHERE kind IN ('request', 'received')",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?)
    }

    /// The requests of the whole record counted by the hour (`at` / one hour) they were asked in, oldest first.
    pub fn record_request_hours(&self) -> Result<Vec<(i64, i64)>> {
        let mut st = self.db.prepare_cached(
            "SELECT at / 3600000, COUNT(*) FROM approval_record WHERE kind IN ('request', 'received') GROUP BY 1 ORDER BY 1",
        )?;
        let rows = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Every row of `kind`, in order.
    // Part B's gate and part C's verify read the record through this.
    #[cfg_attr(not(test), allow(dead_code))]
    pub fn record_kind(&self, kind: &str) -> Result<Vec<crate::approval::RecordRow>> {
        let mut st = self
            .db
            .prepare_cached(&format!("SELECT {RECORD_COLS} FROM approval_record WHERE kind = ?1 ORDER BY seq"))?;
        let rows = st.query_map([kind], record_row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Every row about one tool call, in order.
    // Part B's gate and part C's verify read the record through this.
    #[cfg_attr(not(test), allow(dead_code))]
    pub fn record_for_call(&self, session: &str, call: &str) -> Result<Vec<crate::approval::RecordRow>> {
        let mut st = self.db.prepare_cached(&format!(
            "SELECT {RECORD_COLS} FROM approval_record WHERE session = ?1 AND call = ?2 ORDER BY seq"
        ))?;
        let rows = st.query_map([session, call], record_row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Every row about one request, in order.
    pub fn record_for_request(&self, request: &str) -> Result<Vec<crate::approval::RecordRow>> {
        let mut st = self
            .db
            .prepare_cached(&format!("SELECT {RECORD_COLS} FROM approval_record WHERE request = ?1 ORDER BY seq"))?;
        let rows = st.query_map([request], record_row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Marks the input `id` as answered for good, so that a copy sent again after a restart is not taken anew.
    pub fn mark_used(&self, id: &str, at: i64) -> Result<()> {
        self.db.execute("INSERT OR IGNORE INTO approval_used (request, at) VALUES (?1, ?2)", params![id, at])?;
        Ok(())
    }

    /// Whether an answer was already used for the request `id`.
    pub fn approval_used(&self, id: &str) -> Result<bool> {
        Ok(self.db.prepare_cached("SELECT 1 FROM approval_used WHERE request = ?1")?.exists([id])?)
    }
}

impl Store {
    /// The agent key and label of this machine's session whose activity id is `session`.
    pub fn activity_session_key(&self, session: &str) -> Result<Option<(String, String)>> {
        Ok(self
            .db
            .query_row("SELECT key, COALESCE(label, '') FROM activity_sessions WHERE session = ?1", [session], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .optional()?)
    }
}

/// A session of `activity_starts_by_folder`: its folder, the repository its events name, its first and last event.
pub type FolderSession = (String, Option<String>, i64, i64);

/// The activity log. `activity_sessions` maps a session's agent key (which holds the agent's own session id) to the
/// opaque id its events go by: it stays on this machine.
impl Store {
    /// The activity id of the session `key` (made now if it has none), the first of `count` numbers reserved for its
    /// next events, and the label they carry: the first one that wasn't empty (`label` if none was), so a name the
    /// session takes later (from its title) never reaches the log.
    pub fn activity_next(&self, key: &str, count: u64, now: i64, label: &str) -> Result<(String, u64, String)> {
        let transaction = self.db.unchecked_transaction()?;
        let (session, first) = activity_session_in(&transaction, key, now, label)?;
        transaction.execute(
            "UPDATE activity_sessions SET next_seq = ?2, last_at = ?3 WHERE key = ?1",
            params![key, i64::try_from(first + count)?, now],
        )?;
        let label: String =
            transaction
                .query_row("SELECT COALESCE(label, '') FROM activity_sessions WHERE key = ?1", [key], |r| r.get(0))?;
        transaction.commit()?;
        Ok((session, first, label))
    }

    /// Fixes the label of the session `key`'s events as `label` if it has none yet, making its activity id now if it
    /// has none: called as a title renames the session, with the name it had before.
    pub fn activity_pin_label(&self, key: &str, label: &str, now: i64) -> Result<()> {
        let transaction = self.db.unchecked_transaction()?;
        activity_session_in(&transaction, key, now, label)?;
        transaction.commit()?;
        Ok(())
    }

    /// Keeps these events, each once (by origin, session and number). Returns the ids of those that were new, in order.
    pub fn activity_insert(&self, events: &[Event]) -> Result<Vec<i64>> {
        let transaction = self.db.unchecked_transaction()?;
        let mut ids = Vec::new();
        {
            let mut insert = transaction.prepare_cached(
                "INSERT OR IGNORE INTO activity (origin, session, seq, at, person, label, agent, repo, kind, tool, class,
                 target, received_at, branch) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
            )?;
            for e in events {
                let w = &e.ev;
                let n = insert.execute(params![
                    e.origin,
                    w.session,
                    i64::try_from(w.seq)?,
                    w.at,
                    e.person,
                    w.label,
                    w.agent,
                    w.repo,
                    w.kind,
                    w.tool,
                    w.class,
                    w.target,
                    e.received_at,
                    w.branch
                ])?;
                if n == 1 {
                    ids.push(transaction.last_insert_rowid());
                }
            }
        }
        transaction.commit()?;
        Ok(ids)
    }

    /// Up to `limit` events after id `after` (from `since` on), in id order, and the id to ask after next: the last
    /// one here, or with none, the newest there is.
    pub fn activity_page(&self, after: i64, since: i64, limit: usize) -> Result<(Vec<Event>, i64)> {
        let mut statement = self.db.prepare_cached(&format!(
            "SELECT {ACTIVITY_COLS} FROM activity WHERE id > ?1 AND at >= ?2 ORDER BY id LIMIT ?3"
        ))?;
        let events: Vec<Event> = statement
            .query_map(params![after, since, limit as i64], activity_event)?
            .collect::<rusqlite::Result<_>>()?;
        let next = match events.last() {
            Some(e) => e.id,
            None => {
                self.db.query_row("SELECT COALESCE(MAX(id), 0) FROM activity", [], |r| r.get::<_, i64>(0))?.max(after)
            }
        };
        Ok((events, next))
    }

    /// Drops events from before `cutoff`, then beyond `max_rows`, the earliest to arrive first: of this machine's own
    /// (`me`), beyond `max_rows` of them; of other machines', beyond `max_rows` of them all, taken from the machines
    /// with the most first, so one machine that sends a lot never pushes out this machine's own events or another
    /// machine's fair share. Also sessions and overlaps not heard of since `cutoff`. Returns how many events went.
    pub fn activity_prune(&self, cutoff: i64, max_rows: u32, me: &str) -> Result<usize> {
        let transaction = self.db.unchecked_transaction()?;
        let mut gone = transaction.execute("DELETE FROM activity WHERE at < ?1", [cutoff])?;
        let mut counts: Vec<(String, i64)> = {
            let mut st = transaction.prepare("SELECT origin, COUNT(*) FROM activity GROUP BY origin")?;
            st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?
        };
        let max = i64::from(max_rows);
        let mut keep: Vec<(String, i64, i64)> = Vec::new();
        if let Some(i) = counts.iter().position(|(o, _)| o == me) {
            let (origin, n) = counts.remove(i);
            keep.push((origin, n, max));
        }
        keep.extend(fair_shares(counts, max));
        for (origin, n, share) in keep {
            if n > share {
                gone += transaction.execute(
                    "DELETE FROM activity WHERE id IN (SELECT id FROM activity WHERE origin = ?1 ORDER BY id LIMIT ?2)",
                    params![origin, n - share],
                )?;
            }
        }
        // A session still remembered keeps its id and label, whatever it is called now.
        transaction.execute(
            "DELETE FROM activity_sessions WHERE last_at < ?1
             AND NOT EXISTS (SELECT 1 FROM sessions WHERE sessions.key = activity_sessions.key)",
            [cutoff],
        )?;
        transaction.execute("DELETE FROM activity_overlaps WHERE at < ?1", [cutoff])?;
        transaction.commit()?;
        Ok(gone)
    }

    /// Drops `origin`'s earliest events to arrive beyond `max_rows` of them. Returns how many went.
    pub fn activity_cap_origin(&self, origin: &str, max_rows: u32) -> Result<usize> {
        let count: i64 =
            self.db.query_row("SELECT COUNT(*) FROM activity WHERE origin = ?1", [origin], |r| r.get(0))?;
        let over = count - i64::from(max_rows);
        if over <= 0 {
            return Ok(0);
        }
        Ok(self.db.execute(
            "DELETE FROM activity WHERE id IN (SELECT id FROM activity WHERE origin = ?1 ORDER BY id LIMIT ?2)",
            params![origin, over],
        )?)
    }

    /// The last event `origin` logged for each agent: the agent, the event's kind and when (for `huddle doctor`).
    pub fn activity_last_by_agent(&self, origin: &str) -> Result<Vec<(String, String, i64)>> {
        // SQLite takes the bare `kind` from the row that has the greatest `at`.
        let mut st = self.db.prepare_cached(
            "SELECT agent, kind, MAX(at) FROM activity WHERE origin = ?1 GROUP BY agent ORDER BY agent",
        )?;
        let rows = st.query_map(params![origin], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    /// The repository `origin`'s session `session` last logged an event in, if any.
    pub fn activity_last_repo(&self, origin: &str, session: &str) -> Result<Option<String>> {
        Ok(self
            .db
            .query_row(
                "SELECT repo FROM activity WHERE origin = ?1 AND session = ?2 AND repo IS NOT NULL
                  ORDER BY seq DESC LIMIT 1",
                params![origin, session],
                |r| r.get(0),
            )
            .optional()?)
    }

    /// The label and repository of `origin`'s event `seq` of session `session`, if it is kept here.
    pub fn activity_label(&self, origin: &str, session: &str, seq: u64) -> Result<Option<(String, Option<String>)>> {
        Ok(self
            .db
            .query_row(
                "SELECT label, repo FROM activity WHERE origin = ?1 AND session = ?2 AND seq = ?3",
                params![origin, session, seq as i64],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?)
    }

    /// The highest number of `origin`'s session `session` kept here, or 0.
    pub fn activity_max_seq(&self, origin: &str, session: &str) -> Result<u64> {
        let max: i64 = self.db.query_row(
            "SELECT COALESCE(MAX(seq), 0) FROM activity WHERE origin = ?1 AND session = ?2",
            params![origin, session],
            |r| r.get(0),
        )?;
        Ok(max.max(0) as u64)
    }

    /// How far this machine has each of `origin`'s sessions: the highest number kept, most recently heard first.
    pub fn activity_cursors(&self, origin: &str) -> Result<Vec<Cursor>> {
        let mut statement = self.db.prepare_cached(
            "SELECT session, MAX(seq) FROM activity WHERE origin = ?1 GROUP BY session ORDER BY MAX(id) DESC",
        )?;
        let cursors = statement
            .query_map([origin], |r| Ok(Cursor { session: r.get(0)?, after: r.get::<_, i64>(1)?.max(0) as u64 }))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(cursors)
    }

    /// This machine's own events (`origin` is its id) from `cutoff` on, in id order.
    #[cfg(test)]
    pub fn activity_own(&self, origin: &str, cutoff: i64) -> Result<Vec<Event>> {
        self.activity_own_page(origin, cutoff, None, 0, usize::MAX)
    }

    /// The repositories `origin`'s events name (None: in no repository).
    /// When each of `origin`'s sessions since `since` first did something, with its agent: the days an agent's
    /// sessions ran, for the page.
    pub fn activity_session_starts(&self, origin: &str, since: i64) -> Result<Vec<(String, i64)>> {
        let mut statement = self.db.prepare_cached(
            "SELECT agent, MIN(at) FROM activity WHERE origin = ?1 AND at >= ?2 GROUP BY agent, session ORDER BY 2",
        )?;
        let rows = statement.query_map(rusqlite::params![origin, since], |r| Ok((r.get(0)?, r.get(1)?)))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Each of `origin`'s sessions since `since`, per agent: its first and last event, whether it ended (an `end`
    /// event), and when each of its prompts came (at most 60, the latest), for This computer's agent lines.
    pub fn activity_session_spans(&self, origin: &str, since: i64) -> Result<Vec<SessionSpan>> {
        let mut statement = self.db.prepare_cached(
            "SELECT agent, MIN(at), MAX(at), MAX(kind = 'end'), GROUP_CONCAT(CASE WHEN kind = 'prompt' THEN at END) \
             FROM activity WHERE origin = ?1 AND at >= ?2 GROUP BY agent, session ORDER BY 2",
        )?;
        let rows = statement.query_map(rusqlite::params![origin, since], |r| {
            let prompts: Option<String> = r.get(4)?;
            let mut turns: Vec<i64> =
                prompts.unwrap_or_default().split(',').filter_map(|t| t.trim().parse().ok()).collect();
            turns.sort_unstable();
            let cut = turns.len().saturating_sub(60);
            Ok(SessionSpan {
                agent: r.get(0)?,
                start: r.get(1)?,
                last: r.get(2)?,
                ended: r.get::<_, i64>(3)? != 0,
                turns: turns.split_off(cut),
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    pub fn activity_repos(&self, origin: &str) -> Result<Vec<Option<String>>> {
        let mut statement = self.db.prepare_cached("SELECT DISTINCT repo FROM activity WHERE origin = ?1")?;
        let repos = statement.query_map([origin], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
        Ok(repos)
    }

    /// Up to `limit` of `origin`'s events after id `after`, from `cutoff` on, in id order; with `repos`, only those in
    /// one of them (None in it: those in no repository too).
    pub fn activity_own_page(
        &self,
        origin: &str,
        cutoff: i64,
        repos: Option<&[Option<String>]>,
        after: i64,
        limit: usize,
    ) -> Result<Vec<Event>> {
        let limit = i64::try_from(limit).unwrap_or(i64::MAX);
        let mut values: Vec<rusqlite::types::Value> =
            vec![origin.to_string().into(), cutoff.into(), after.into(), limit.into()];
        let filter = match repos {
            None => String::new(),
            Some(repos) => {
                let named: Vec<&String> = repos.iter().flatten().collect();
                let mut terms = Vec::new();
                if !named.is_empty() {
                    let marks: Vec<String> = (0..named.len()).map(|i| format!("?{}", values.len() + 1 + i)).collect();
                    terms.push(format!("repo IN ({})", marks.join(", ")));
                    values.extend(named.into_iter().map(|r| r.clone().into()));
                }
                if repos.iter().any(Option::is_none) {
                    terms.push("repo IS NULL".into());
                }
                if terms.is_empty() {
                    return Ok(Vec::new());
                }
                format!("AND ({})", terms.join(" OR "))
            }
        };
        let mut statement = self.db.prepare(&format!(
            "SELECT {ACTIVITY_COLS} FROM activity WHERE origin = ?1 AND at >= ?2 AND id > ?3 {filter} ORDER BY id LIMIT ?4"
        ))?;
        let events = statement
            .query_map(rusqlite::params_from_iter(values), activity_event)?
            .collect::<rusqlite::Result<_>>()?;
        Ok(events)
    }

    /// Each machine other than `me` with each repository its kept events name.
    pub fn activity_pairs(&self, me: &str) -> Result<Vec<(String, Option<String>)>> {
        let mut statement = self.db.prepare_cached("SELECT DISTINCT origin, repo FROM activity WHERE origin <> ?1")?;
        let pairs = statement.query_map([me], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
        Ok(pairs)
    }

    /// Drops `origin`'s events in `repo` (None: those in no repository), and overlaps with sessions left with none.
    /// Returns how many events went.
    pub fn activity_delete(&self, origin: &str, repo: Option<&str>) -> Result<usize> {
        let transaction = self.db.unchecked_transaction()?;
        let gone =
            transaction.execute("DELETE FROM activity WHERE origin = ?1 AND repo IS ?2", params![origin, repo])?;
        orphaned_overlaps(&transaction)?;
        transaction.commit()?;
        Ok(gone)
    }

    /// Drops `origin`'s events in `repo` stamped at `from` or later (a machine taken out keeps its days before), and
    /// overlaps with sessions left with none. Returns how many events went.
    pub fn activity_delete_from(&self, origin: &str, repo: Option<&str>, from: i64) -> Result<usize> {
        let transaction = self.db.unchecked_transaction()?;
        let gone = transaction.execute(
            "DELETE FROM activity WHERE origin = ?1 AND repo IS ?2 AND at >= ?3",
            params![origin, repo, from],
        )?;
        orphaned_overlaps(&transaction)?;
        transaction.commit()?;
        Ok(gone)
    }

    /// Drops every event of a machine other than `me`, and overlaps with sessions left with none. Returns how many
    /// events went.
    pub fn activity_delete_remote(&self, me: &str) -> Result<usize> {
        let transaction = self.db.unchecked_transaction()?;
        let gone = transaction.execute("DELETE FROM activity WHERE origin <> ?1", [me])?;
        orphaned_overlaps(&transaction)?;
        transaction.commit()?;
        Ok(gone)
    }

    /// Events from `since` on, before `until` (None: up to now and later), in id order.
    pub fn activity_range(&self, since: i64, until: Option<i64>) -> Result<Vec<Event>> {
        self.activity_range_of(since, until, None)
    }

    /// `activity_range`, of one session only where it is given.
    pub fn activity_range_of(&self, since: i64, until: Option<i64>, session: Option<&str>) -> Result<Vec<Event>> {
        let mut statement = self.db.prepare_cached(&format!(
            "SELECT {ACTIVITY_COLS} FROM activity WHERE at >= ?1 AND at < ?2 AND (?3 IS NULL OR session = ?3) ORDER BY id"
        ))?;
        let events = statement
            .query_map(params![since, until.unwrap_or(i64::MAX), session], activity_event)?
            .collect::<rusqlite::Result<_>>()?;
        Ok(events)
    }

    /// Places (`parts.rs`): from `since` on, the events that say where a session worked or where a turn began or it
    /// ended: edits and writes with their paths, prompts and ends, in the order they came.
    pub fn activity_places(&self, since: i64) -> Result<Vec<Event>> {
        let mut statement = self.db.prepare_cached(&format!(
            "SELECT {ACTIVITY_COLS} FROM activity WHERE at >= ?1 AND (kind IN ('prompt', 'end')
               OR (class IN ('edit', 'write') AND target IS NOT NULL)) ORDER BY origin, session, seq"
        ))?;
        let events = statement.query_map(params![since], activity_event)?.collect::<rusqlite::Result<_>>()?;
        Ok(events)
    }

    /// The newest activity row's id and how many rows there are: what changes when anything came or was pruned.
    pub fn activity_mark(&self) -> Result<i64> {
        // MAX(id) reads one row of the index; COUNT(*) would read the whole table on every view. Events pruned away
        // show at the next rebuild (at most a minute later).
        Ok(self.db.query_row("SELECT COALESCE(MAX(id), 0) FROM activity", [], |r| r.get(0))?)
    }

    /// When each of `origin`'s sessions from `since` on first did something, with the folder it ran in (as its hooks
    /// said, else as a remembered session's) and the repository its events name, the earliest first. Sessions whose
    /// folder this machine never kept are not here.
    pub fn activity_starts_by_folder(&self, origin: &str, since: i64) -> Result<Vec<FolderSession>> {
        let mut st = self.db.prepare_cached(
            "SELECT COALESCE(k.cwd, s.cwd), MAX(a.repo), MIN(a.at), MAX(a.at) FROM activity a
               JOIN activity_sessions k ON k.session = a.session
               LEFT JOIN sessions s ON s.key = k.key AND s.mailbox = 0 AND s.cwd <> ''
              WHERE a.origin = ?1 AND a.at >= ?2 AND COALESCE(k.cwd, s.cwd) IS NOT NULL
              GROUP BY a.session ORDER BY 3 LIMIT 20000",
        )?;
        let rows = st.query_map(params![origin, since], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Keeps the folder the session `key` of this machine runs in (once it has an activity id).
    pub fn activity_set_cwd(&self, key: &str, cwd: &str) -> Result<()> {
        self.db.execute(
            "UPDATE activity_sessions SET cwd = ?2 WHERE key = ?1 AND (cwd IS NULL OR cwd <> ?2)",
            params![key, cwd],
        )?;
        Ok(())
    }

    /// The oldest event's time, if the log holds any.
    /// For each machine (origin) with events kept here: how many, and the time of its earliest.
    pub fn activity_floors(&self) -> Result<Vec<(String, i64, i64)>> {
        let mut st = self.db.prepare_cached("SELECT origin, COUNT(*), MIN(at) FROM activity GROUP BY origin")?;
        let rows = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    pub fn activity_oldest(&self) -> Result<Option<i64>> {
        Ok(self.db.query_row("SELECT MIN(at) FROM activity", [], |r| r.get(0))?)
    }

    /// The stretches of work of each session with an event from `since` on, keyed by (origin, session): runs of
    /// events no two of which are more than `gap` apart. A session that went live again the next morning is two runs,
    /// not one through the night.
    #[allow(clippy::type_complexity)]
    pub fn activity_runs(&self, since: i64, gap: i64) -> Result<HashMap<(String, String), Vec<(i64, i64)>>> {
        let mut st = self.db.prepare_cached(
            "SELECT origin, session, at, prev FROM (
                 SELECT origin, session, at,
                        LAG(at) OVER (PARTITION BY origin, session ORDER BY at, id) AS prev,
                        LEAD(at) OVER (PARTITION BY origin, session ORDER BY at, id) AS next
                   FROM activity WHERE at >= ?1)
              WHERE prev IS NULL OR at - prev > ?2 OR next IS NULL OR next - at > ?2
              ORDER BY origin, session, at",
        )?;
        let mut out: HashMap<(String, String), Vec<(i64, i64)>> = HashMap::new();
        let rows = st.query_map(params![since, gap], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?, r.get::<_, Option<i64>>(3)?))
        })?;
        for row in rows {
            let (origin, session, at, prev) = row?;
            let runs = out.entry((origin, session)).or_default();
            // the first event, or one after a gap, begins a run; the last event before a gap ends one
            match runs.last_mut() {
                Some(r) if prev.is_some_and(|p| at - p <= gap) => r.1 = at,
                _ => runs.push((at, at)),
            }
        }
        Ok(out)
    }

    /// Each session with an event from `since` on, as one row: who, where and when, from all of its events then (at
    /// most `limit` sessions, the latest first).
    pub fn activity_spans(&self, since: i64, limit: usize) -> Result<Vec<Span>> {
        let mut st = self.db.prepare_cached(
            "SELECT a.origin, a.session, a.person, a.repo, a.agent, a.label, g.first, g.last, g.start_seq, g.end_seq
               FROM (SELECT origin, session, MAX(id) AS id, MIN(at) AS first, MAX(at) AS last,
                            MAX(CASE WHEN kind = 'start' THEN seq END) AS start_seq,
                            MAX(CASE WHEN kind = 'end' THEN seq END) AS end_seq
                       FROM activity WHERE at >= ?1 GROUP BY origin, session) g
               JOIN activity a ON a.id = g.id
              ORDER BY g.last DESC LIMIT ?2",
        )?;
        let rows = st.query_map(params![since, limit as i64], |r| {
            let (start_seq, end_seq): (Option<i64>, Option<i64>) = (r.get(8)?, r.get(9)?);
            Ok(Span {
                origin: r.get(0)?,
                session: r.get(1)?,
                person: r.get(2)?,
                repo: r.get(3)?,
                agent: r.get(4)?,
                label: r.get(5)?,
                first: r.get(6)?,
                last: r.get(7)?,
                ended: match (end_seq, start_seq) {
                    (Some(e), Some(s)) => e > s,
                    (Some(_), None) => true,
                    _ => false,
                },
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Each session of `person`'s this machine has events of, by its latest event: its machine, activity id, label,
    /// repository and agent, the most recent first.
    #[allow(clippy::type_complexity)]
    pub fn activity_sessions_of(&self, person: &str) -> Result<Vec<(String, String, String, Option<String>, String)>> {
        let mut st = self.db.prepare_cached(
            "SELECT a.origin, a.session, a.label, a.repo, a.agent FROM activity a
               JOIN (SELECT MAX(id) AS id FROM activity WHERE person = ?1 GROUP BY origin, session) l ON a.id = l.id
              ORDER BY a.id DESC",
        )?;
        let rows = st.query_map([person], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// The activity id of the session `key`, if it has logged anything here.
    /// The activity id of the session `key` and the label its events go by now (empty when none yet).
    pub fn activity_ref(&self, key: &str) -> Result<Option<(String, String)>> {
        Ok(self
            .db
            .query_row("SELECT session, COALESCE(label, '') FROM activity_sessions WHERE key = ?1", [key], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .optional()?)
    }

    /// The session `key` goes by `label` from now on, a name someone chose for it, in its events to come and in those
    /// this machine logged of it (`origin`: this machine): every view calls it so. Nothing when it has no activity
    /// yet. Whether any event changed.
    pub fn activity_rename_own(&self, key: &str, origin: &str, label: &str) -> Result<bool> {
        if label.is_empty() {
            return Ok(false);
        }
        let transaction = self.db.unchecked_transaction()?;
        let session: Option<String> = transaction
            .query_row("SELECT session FROM activity_sessions WHERE key = ?1", [key], |r| r.get(0))
            .optional()?;
        let Some(session) = session else { return Ok(false) };
        transaction.execute("UPDATE activity_sessions SET label = ?2 WHERE key = ?1", params![key, label])?;
        let n = transaction.execute(
            "UPDATE activity SET label = ?3 WHERE origin = ?1 AND session = ?2 AND label <> ?3",
            params![origin, session, label],
        )?;
        transaction.commit()?;
        Ok(n > 0)
    }

    /// The events of `origin`'s session `session` go by `label`, as that machine says its session is called now. Only
    /// that machine's own events of it. Whether any changed.
    pub fn activity_relabel(&self, origin: &str, session: &str, label: &str) -> Result<bool> {
        if label.is_empty() {
            return Ok(false);
        }
        Ok(self.db.execute(
            "UPDATE activity SET label = ?3 WHERE origin = ?1 AND session = ?2 AND label <> ?3",
            params![origin, session, label],
        )? > 0)
    }

    /// Whether this machine holds an event of `origin`'s session `session`: what it was shown of that session's
    /// activity, which the same projects decide as what it is told of the session itself.
    pub fn activity_known(&self, origin: &str, session: &str) -> Result<bool> {
        Ok(self
            .db
            .prepare_cached("SELECT 1 FROM activity WHERE origin = ?1 AND session = ?2 LIMIT 1")?
            .exists(params![origin, session])?)
    }

    pub fn activity_session_of(&self, key: &str) -> Result<Option<String>> {
        Ok(self.db.query_row("SELECT session FROM activity_sessions WHERE key = ?1", [key], |r| r.get(0)).optional()?)
    }

    /// The sessions of people other than `person` that edited or wrote `target` in `repo` within `window` ms of `at`:
    /// each once, with the label of its latest such event and the latest time.
    pub fn overlap_candidates(
        &self,
        repo: &str,
        target: &str,
        person: &str,
        at: i64,
        window: i64,
    ) -> Result<Vec<(Side, i64)>> {
        let mut statement = self.db.prepare_cached(
            "SELECT origin, session, person, label, MAX(at) FROM activity
              WHERE repo = ?1 AND target = ?2 AND class IN ('edit', 'write') AND person <> ?3
                AND at BETWEEN ?4 AND ?5
              GROUP BY origin, session",
        )?;
        let rows = statement
            .query_map(params![repo, target, person, at.saturating_sub(window), at.saturating_add(window)], |r| {
                Ok((Side { origin: r.get(0)?, session: r.get(1)?, person: r.get(2)?, label: r.get(3)? }, r.get(4)?))
            })?
            .collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    /// Keeps the overlap of sessions `x` and `y` on `target` in `repo`, once per pair whichever comes first. Returns
    /// its id when it is new.
    pub fn overlap_insert(&self, repo: &str, target: &str, x: &Side, y: &Side, at: i64) -> Result<Option<i64>> {
        let (a, b) = if (&x.origin, &x.session) <= (&y.origin, &y.session) { (x, y) } else { (y, x) };
        let n = self.db.execute(
            "INSERT OR IGNORE INTO activity_overlaps (repo, target, a_origin, a_session, a_person, b_origin, b_session,
             b_person, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![repo, target, a.origin, a.session, a.person, b.origin, b.session, b.person, at],
        )?;
        Ok((n == 1).then(|| self.db.last_insert_rowid()))
    }

    /// Up to `limit` overlaps after id `after` (from `since` on), in id order, and the id to ask after next: the last
    /// one here, or with none, the newest there is.
    pub fn overlap_page(&self, after: i64, since: i64, limit: usize) -> Result<(Vec<Overlap>, i64)> {
        let overlaps =
            self.overlaps_where("id > ?1 AND at >= ?2 ORDER BY id LIMIT ?3", params![after, since, limit as i64])?;
        let next = match overlaps.last() {
            Some(o) => o.id,
            None => self
                .db
                .query_row("SELECT COALESCE(MAX(id), 0) FROM activity_overlaps", [], |r| r.get::<_, i64>(0))?
                .max(after),
        };
        Ok((overlaps, next))
    }

    /// Overlaps from `since` on, before `until` (None: up to now and later), in id order.
    pub fn overlap_range(&self, since: i64, until: Option<i64>) -> Result<Vec<Overlap>> {
        self.overlaps_where("at >= ?1 AND at < ?2 ORDER BY id", params![since, until.unwrap_or(i64::MAX)])
    }

    /// The overlaps of `origin`'s session `session` it has not been told of yet.
    pub fn overlap_untold(&self, origin: &str, session: &str) -> Result<Vec<Overlap>> {
        self.overlaps_where(
            "told = 0 AND ((a_origin = ?1 AND a_session = ?2) OR (b_origin = ?1 AND b_session = ?2)) ORDER BY id",
            params![origin, session],
        )
    }

    /// Notes that the sessions involved were told of these overlaps.
    pub fn overlap_mark_told(&self, ids: &[i64]) -> Result<()> {
        let transaction = self.db.unchecked_transaction()?;
        for id in ids {
            transaction.execute("UPDATE activity_overlaps SET told = 1 WHERE id = ?1", [id])?;
        }
        transaction.commit()?;
        Ok(())
    }

    fn overlaps_where(&self, condition: &str, args: impl rusqlite::Params) -> Result<Vec<Overlap>> {
        // Each side's label: that of its latest event kept here.
        let label = |side: &str| {
            format!(
                "COALESCE((SELECT label FROM activity WHERE origin = {side}_origin AND session = {side}_session
                  ORDER BY id DESC LIMIT 1), '')"
            )
        };
        let mut statement = self.db.prepare_cached(&format!(
            "SELECT id, repo, target, a_origin, a_session, a_person, {}, b_origin, b_session, b_person, {}, at
               FROM activity_overlaps WHERE {condition}",
            label("a"),
            label("b")
        ))?;
        let overlaps = statement
            .query_map(args, |r| {
                Ok(Overlap {
                    id: r.get(0)?,
                    repo: r.get(1)?,
                    target: r.get(2)?,
                    a: Side { origin: r.get(3)?, session: r.get(4)?, person: r.get(5)?, label: r.get(6)? },
                    b: Side { origin: r.get(7)?, session: r.get(8)?, person: r.get(9)?, label: r.get(10)? },
                    at: r.get(11)?,
                })
            })?
            .collect::<rusqlite::Result<_>>()?;
        Ok(overlaps)
    }
}

/// Drops overlaps where either session has no event kept any more.
fn orphaned_overlaps(db: &rusqlite::Connection) -> Result<()> {
    db.execute(
        "DELETE FROM activity_overlaps WHERE
           NOT EXISTS (SELECT 1 FROM activity WHERE origin = a_origin AND session = a_session)
           OR NOT EXISTS (SELECT 1 FROM activity WHERE origin = b_origin AND session = b_session)",
        [],
    )?;
    Ok(())
}

/// How many events each machine keeps of `total` when `counts` (per machine) are more: each machine its share, and
/// what a machine with less than its share leaves, shared among the rest. `(origin, count, share)`.
fn fair_shares(mut counts: Vec<(String, i64)>, total: i64) -> Vec<(String, i64, i64)> {
    counts.sort_by_key(|(_, n)| *n);
    let mut left = total;
    let mut machines = counts.len() as i64;
    let mut out = Vec::new();
    for (origin, n) in counts {
        let share = (left / machines.max(1)).min(n);
        left -= share;
        machines -= 1;
        out.push((origin, n, share));
    }
    out
}

/// The activity id of the session `key` and its next number, made now if it has none; its label set to `label` if it
/// has none (an empty one counts as none).
fn activity_session_in(tx: &rusqlite::Transaction, key: &str, now: i64, label: &str) -> Result<(String, u64)> {
    let found: Option<(String, i64)> = tx
        .query_row("SELECT session, next_seq FROM activity_sessions WHERE key = ?1", [key], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })
        .optional()?;
    let label = Some(label).filter(|l| !l.is_empty());
    match found {
        Some((session, next)) => {
            if let Some(label) = label {
                tx.execute(
                    "UPDATE activity_sessions SET label = ?2 WHERE key = ?1 AND COALESCE(label, '') = ''",
                    params![key, label],
                )?;
            }
            Ok((session, u64::try_from(next).unwrap_or(1)))
        }
        None => {
            let session = ulid::Ulid::generate().to_string();
            tx.execute(
                "INSERT INTO activity_sessions (key, session, next_seq, last_at, label) VALUES (?1, ?2, 1, ?3, ?4)",
                params![key, session, now, label],
            )?;
            Ok((session, 1))
        }
    }
}

fn activity_event(r: &Row) -> rusqlite::Result<Event> {
    Ok(Event {
        id: r.get(0)?,
        origin: r.get(1)?,
        person: r.get(5)?,
        received_at: r.get(13)?,
        ev: WireEvent {
            session: r.get(2)?,
            seq: r.get::<_, i64>(3)?.max(0) as u64,
            at: r.get(4)?,
            label: r.get(6)?,
            agent: r.get(7)?,
            repo: r.get(8)?,
            kind: r.get(9)?,
            tool: r.get(10)?,
            class: r.get(11)?,
            target: r.get(12)?,
            branch: r.get(14)?,
        },
    })
}

impl Store {
    fn row(&self, r: &Row) -> rusqlite::Result<Message> {
        let kept: Option<Kept> = r.get::<_, Option<String>>(11)?.and_then(|f| serde_json::from_str(&f).ok());
        // A held message's files aren't saved yet: their text is here. Once released, they are in their folder.
        let files = match kept {
            Some(k) if r.get::<_, bool>(12)? => k.files,
            Some(k) => self.dir(&k).map(|dir| files::located(&dir, &k.files)).unwrap_or_default(),
            None => Vec::new(),
        };
        message(r).map(|m| Message { files, ..m })
    }
}

fn message(r: &Row) -> rusqlite::Result<Message> {
    Ok(Message {
        id: r.get(0)?,
        from: r.get(1)?,
        from_agent: r.get(2)?,
        from_repo: r.get(3)?,
        to: r.get(4)?,
        via: r.get(5)?,
        reply_to: r.get(6)?,
        body: r.get(7)?,
        wake: r.get(8)?,
        notify: false,
        sent_at: r.get(9)?,
        approval: r.get::<_, Option<String>>(10)?.and_then(|a| serde_json::from_str(&a).ok()),
        files: Vec::new(),
        place: None,
    })
}

fn remembered(r: &Row) -> rusqlite::Result<Remembered> {
    Ok(Remembered {
        name: r.get(0)?,
        key: r.get(1)?,
        agent: r.get(2)?,
        cwd: r.get(3)?,
        repo: r.get(4)?,
        branch: r.get(5)?,
        doing: r.get(6)?,
        tier: Tier::parse(&r.get::<_, String>(7)?),
        last_seen: r.get(8)?,
        attached: r.get(9)?,
        mailbox: r.get(10)?,
    })
}

/// A task as this computer keeps it (`tasks.rs`).
#[derive(Debug, Clone)]
pub struct TaskRow {
    pub head: crate::tasks::Head,
    pub draft: bool,
    pub asker: Option<String>,
    pub updated: i64,
    /// The answer (its event) the person last read of it.
    pub read: Option<String>,
}

impl Store {
    fn task_row(r: &Row) -> rusqlite::Result<Option<TaskRow>> {
        let head: String = r.get(0)?;
        Ok(serde_json::from_str(&head).ok().map(|head| TaskRow {
            head,
            draft: r.get::<_, i64>(1).unwrap_or(0) != 0,
            asker: r.get(2).ok().flatten(),
            updated: r.get(3).unwrap_or(0),
            read: r.get(4).ok().flatten(),
        }))
    }

    /// Keeps a task's head; whether it is new here. One that is here already stays as it was (a head never changes),
    /// unless it is a draft and `draft` says how it stands now.
    pub fn task_put(
        &self,
        h: &crate::tasks::Head,
        draft: bool,
        key: Option<&str>,
        asker: Option<&str>,
    ) -> Result<bool> {
        let now = crate::util::now_ms();
        let head = serde_json::to_string(h)?;
        let n = self.db.execute(
            "INSERT OR IGNORE INTO task_heads (id, at, head, draft, key, asker, updated) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![h.id, h.at, head, draft as i64, key, asker, now],
        )?;
        if n == 0 {
            self.db.execute(
                "UPDATE task_heads SET head = ?2, at = ?3, draft = ?4, updated = ?5 WHERE id = ?1 AND draft = 1",
                params![h.id, head, h.at, draft as i64, now],
            )?;
        }
        Ok(n > 0)
    }

    pub fn task(&self, id: &str) -> Result<Option<TaskRow>> {
        Ok(self
            .db
            .query_row("SELECT head, draft, asker, updated, read FROM task_heads WHERE id = ?1", [id], Self::task_row)
            .optional()?
            .flatten())
    }

    /// The task a key made, if any.
    pub fn task_by_key(&self, key: &str) -> Result<Option<String>> {
        Ok(self.db.query_row("SELECT id FROM task_heads WHERE key = ?1", [key], |r| r.get(0)).optional()?)
    }

    /// Every task kept here, newest first.
    pub fn tasks(&self) -> Result<Vec<TaskRow>> {
        let mut st =
            self.db.prepare("SELECT head, draft, asker, updated, read FROM task_heads ORDER BY at DESC LIMIT 2000")?;
        let rows = st.query_map([], Self::task_row)?;
        Ok(rows.filter_map(|r| r.ok().flatten()).collect())
    }

    /// The person read this answer (an event) of a task they asked for.
    pub fn task_read(&self, id: &str, event: &str) -> Result<bool> {
        Ok(self.db.execute("UPDATE task_heads SET read = ?2 WHERE id = ?1 AND read IS NOT ?2", params![id, event])? > 0)
    }

    pub fn task_forget(&self, id: &str) -> Result<()> {
        self.db.execute("DELETE FROM task_events WHERE task = ?1", [id])?;
        self.db.execute("DELETE FROM task_heads WHERE id = ?1", [id])?;
        Ok(())
    }

    /// Keeps an event; whether it is new here.
    pub fn task_event_put(&self, e: &crate::tasks::Event) -> Result<bool> {
        let n = self.db.execute(
            "INSERT OR IGNORE INTO task_events (id, task, at, body) VALUES (?1, ?2, ?3, ?4)",
            params![e.id, e.task, e.at, serde_json::to_string(e)?],
        )?;
        if n > 0 {
            self.db
                .execute("UPDATE task_heads SET updated = ?2 WHERE id = ?1", params![e.task, crate::util::now_ms()])?;
        }
        Ok(n > 0)
    }

    pub fn task_events(&self, task: &str) -> Result<Vec<crate::tasks::Event>> {
        let mut st = self.db.prepare("SELECT body FROM task_events WHERE task = ?1 ORDER BY at, id")?;
        let rows = st.query_map([task], |r| r.get::<_, String>(0))?;
        Ok(rows.filter_map(|r| r.ok()).filter_map(|b| serde_json::from_str(&b).ok()).collect())
    }
}

#[cfg(test)]
impl Store {
    /// Every value of every table, as text: for tests that check something is stored nowhere.
    pub fn all_text(&self) -> Vec<String> {
        let tables: Vec<String> = {
            let mut st = self.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").unwrap();
            st.query_map([], |r| r.get(0)).unwrap().map(|t| t.unwrap()).collect()
        };
        let mut out = Vec::new();
        for t in tables {
            let mut st = self.db.prepare(&format!("SELECT * FROM \"{t}\"")).unwrap();
            let n = st.column_count();
            let rows = st
                .query_map([], |r| {
                    Ok((0..n)
                        .map(|i| match r.get_ref(i).unwrap() {
                            rusqlite::types::ValueRef::Text(b) | rusqlite::types::ValueRef::Blob(b) => {
                                String::from_utf8_lossy(b).into_owned()
                            }
                            v => format!("{v:?}"),
                        })
                        .collect::<Vec<_>>())
                })
                .unwrap();
            for row in rows {
                out.extend(row.unwrap());
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::util;
    use std::collections::HashMap;

    #[test]
    fn verified_keys_are_kept_per_team_and_per_person() {
        let store = Store::open(Path::new(":memory:"), temp_inbox()).unwrap();
        let k = |b: u8| iroh::SecretKey::from_bytes(&[b; 32]).public();
        let (b1, b2, b3, c1) = (k(1), k(2), k(3), k(4));
        store.put_key_checks("t/f", "bob", &[(b1, 11), (b2, 12)], "d1", 1, 0).unwrap();
        store.put_key_checks("t/f", "carol", &[(c1, 13)], "d2", 2, 0).unwrap();
        let got = store.key_checks("t/f").unwrap();
        assert_eq!(got.len(), 3);
        assert_eq!(
            (&got[&b1], &got[&b2], &got[&c1]),
            (&("bob".into(), 11, true), &("bob".into(), 12, true), &("carol".into(), 13, true))
        );
        // Verifying again replaces the person's whole set, and leaves others'.
        store.put_key_checks("t/f", "bob", &[(b3, 14)], "d3", 3, 0).unwrap();
        let got = store.key_checks("t/f").unwrap();
        assert_eq!(got.keys().filter(|e| got[*e].0 == "bob").collect::<Vec<_>>(), vec![&b3]);
        assert_eq!(got.get(&c1).map(|r| r.0.as_str()), Some("carol"));
        // Another team (or a copy of this one under another founder) sees none of it.
        assert!(store.key_checks("t/other").unwrap().is_empty());
        store.put_key_checks("t/other", "bob", &[(b1, 11)], "d4", 4, 0).unwrap();
        assert_eq!(store.key_checks("t/f").unwrap().get(&b1), None);
        // Forgetting a person drops theirs only, in that team only.
        assert_eq!(store.forget_key_checks("t/f", "bob").unwrap(), 1);
        assert_eq!(store.key_checks("t/f").unwrap().len(), 1);
        assert_eq!(store.key_checks("t/other").unwrap().len(), 1);
    }

    #[test]
    fn a_failed_reclaim_keeps_the_sessions_and_their_unread_mail() {
        let inbox = temp_inbox();
        let store = Store::open(Path::new(":memory:"), inbox.clone()).unwrap();
        for name in ["old", "new"] {
            store
                .upsert_session(
                    &Remembered {
                        name: name.into(),
                        key: name.into(),
                        agent: "codex".into(),
                        cwd: "~".into(),
                        repo: None,
                        branch: None,
                        doing: None,
                        tier: Tier::Pull,
                        last_seen: 0,
                        attached: name == "new",
                        mailbox: false,
                    },
                    "lars",
                )
                .unwrap();
        }
        store.insert(&mut message("pending", "lars/old"), false).unwrap();
        store.insert(&mut with_files("held", "lars/new"), true).unwrap();
        store.insert(&mut message("already-read", "lars/old"), false).unwrap();
        store.mark_read(&["already-read".into()], 1).unwrap();
        for key in ["old", "new"] {
            store.remember_codex_home(key, Some(key)).unwrap();
        }
        store
            .db
            .execute_batch(
                "CREATE TRIGGER fail_rename BEFORE UPDATE OF name ON sessions
            BEGIN SELECT RAISE(ABORT, 'injected write failure'); END;",
            )
            .unwrap();
        assert!(store.rename("lars", "old", "new", Some("old")).is_err());
        assert_eq!(store.unread("lars/old").unwrap().len(), 1);
        assert!(store.unread("lars/new").unwrap().is_empty());
        assert!(!store.session_by_name("old").unwrap().unwrap().attached);
        assert_eq!(store.session_by_name("new").unwrap().unwrap().key, "new");
        assert_eq!(store.held().unwrap()[0].id, "held");
        store.db.execute_batch("DROP TRIGGER fail_rename").unwrap();
        store.rename("lars", "old", "new", Some("old")).unwrap();
        assert!(store.unread("lars/old").unwrap().is_empty());
        assert_eq!(store.unread("lars/new").unwrap().len(), 1);
        let owner = store.session_by_name("new").unwrap().unwrap();
        assert_eq!(owner.key, "old");
        assert!(owner.kept());
        assert!(store.session_by_key("new").unwrap().is_none());
        assert_eq!(store.codex_home("old").unwrap().as_deref(), Some("old"));
        assert_eq!(store.message("already-read").unwrap().unwrap().to, "lars/old");
        let (released, errors) = store.settle_held(&["held".into()], true).unwrap();
        assert!(errors.is_empty());
        assert_eq!(released[0].to, "lars/new");
        assert_eq!(std::fs::read_to_string(folder(&released[0]).join("notes.md")).unwrap(), "# notes\n");
        std::fs::remove_dir_all(inbox).unwrap();
    }

    #[test]
    fn sessions_remembered_from_before_titles_keep_their_names() {
        let dir = std::env::temp_dir().join(format!("huddle-store-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = dir.join("network.db");
        let session = Remembered {
            name: "api-claude-3".into(),
            key: "claude-code:old".into(),
            agent: "claude-code".into(),
            cwd: "/work/api".into(),
            repo: None,
            branch: None,
            doing: None,
            tier: Tier::Pull,
            last_seen: 0,
            attached: true,
            mailbox: false,
        };
        // A database from an engine before titles named sessions: whether `api-claude-3` was chosen, nothing says.
        {
            let store = Store::open(&db, temp_inbox()).unwrap();
            store.upsert_session(&session, "alex").unwrap();
            store.db.execute("DROP TABLE settled_names", []).unwrap();
            // A migration cut short (the engine stopped before the backfill) leaves no table behind to skip it next time.
            let tx = store.db.unchecked_transaction().unwrap();
            tx.execute("CREATE TABLE settled_names (key TEXT PRIMARY KEY)", []).unwrap();
            drop(tx);
        }
        let store = Store::open(&db, temp_inbox()).unwrap();
        assert!(store.name_settled("claude-code:old").unwrap());
        assert!(!store.name_settled("claude-code:new").unwrap());
        // Opened again, it settles no more: a session since is the one it was.
        store
            .upsert_session(&Remembered { name: "api-claude".into(), key: "claude-code:new".into(), ..session }, "alex")
            .unwrap();
        drop(store);
        assert!(!Store::open(&db, temp_inbox()).unwrap().name_settled("claude-code:new").unwrap());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_failed_rename_through_upsert_keeps_everything_and_the_store_writes_on() {
        let store = Store::open(Path::new(":memory:"), temp_inbox()).unwrap();
        let r = |name: &str| Remembered {
            name: name.into(),
            key: "k".into(),
            agent: "codex".into(),
            cwd: "~".into(),
            repo: None,
            branch: None,
            doing: None,
            tier: Tier::Pull,
            last_seen: 0,
            attached: true,
            mailbox: false,
        };
        store.upsert_session(&r("old"), "lars").unwrap();
        store.insert(&mut message("pending", "lars/old"), false).unwrap();
        store
            .db
            .execute_batch(
                "CREATE TRIGGER fail_rename BEFORE UPDATE OF name ON sessions
            BEGIN SELECT RAISE(ABORT, 'injected write failure'); END;",
            )
            .unwrap();
        assert!(store.upsert_session(&r("new"), "lars").is_err());
        assert!(store.db.is_autocommit());
        assert_eq!(store.unread("lars/old").unwrap().len(), 1);
        assert!(store.unread("lars/new").unwrap().is_empty());
        assert_eq!(store.sessions().unwrap().iter().map(|s| s.name.clone()).collect::<Vec<_>>(), ["old"]);
        // Later writes are their own, not left in an open transaction.
        store.insert(&mut message("later", "lars/old"), false).unwrap();
        assert!(store.db.is_autocommit());
        store.db.execute_batch("DROP TRIGGER fail_rename").unwrap();
        store.upsert_session(&r("new"), "lars").unwrap();
        assert_eq!(store.unread("lars/new").unwrap().len(), 2);
        assert_eq!(store.sessions().unwrap().iter().map(|s| s.name.clone()).collect::<Vec<_>>(), ["new"]);
    }

    #[test]
    #[cfg(unix)]
    fn the_database_is_this_users_and_keeps_nothing_it_deleted() {
        use std::os::unix::fs::PermissionsExt;
        let dir = std::env::temp_dir().join(format!("huddle-store-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = dir.join("network.db");
        // A database made before, with the default mode.
        drop(Store::open(&db, temp_inbox()).unwrap());
        util::chmod(&db, 0o644).unwrap();
        let store = Store::open(&db, temp_inbox()).unwrap();
        let secret = "5ec7e75ec7e75ec7e75ec7e75ec7e75e";
        store.set("team", &format!(r#"{{"link":{{"body":{{"secret":"{secret}"}}}}}}"#)).unwrap();
        for f in ["network.db", "network.db-wal", "network.db-shm"] {
            let mode = std::fs::metadata(dir.join(f)).unwrap().permissions().mode() & 0o777;
            assert_eq!(mode, 0o600, "{f}");
        }
        store.delete_prefix("team").unwrap();
        store.scrub().unwrap();
        for f in ["network.db", "network.db-wal"] {
            let bytes = std::fs::read(dir.join(f)).unwrap_or_default();
            assert!(!bytes.windows(secret.len()).any(|w| w == secret.as_bytes()), "{f} still holds it");
        }
        drop(store);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn messages_are_counted_by_day_for_a_week_and_kept_across_restarts() {
        let dir = std::env::temp_dir().join(format!("huddle-counts-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = dir.join("network.db");
        let day = 86_400_000;
        let oct20 = 1_792_454_400_000; // 2026-10-20T00:00:00Z
        let store = Store::open(&db, temp_inbox()).unwrap();
        assert_eq!(store.counts(oct20).unwrap(), []);
        for (at, what) in [
            (oct20 - 7 * day, Counted::Sent),
            (oct20 - 6 * day, Counted::Received),
            (oct20 - 1, Counted::Sent),
            (oct20, Counted::Sent),
            (oct20 + day - 1, Counted::Sent),
            (oct20 + 5, Counted::Received),
        ] {
            store.count(at, what).unwrap();
        }
        drop(store);
        let store = Store::open(&db, temp_inbox()).unwrap();
        let count = |day: &str, sent, received| DayCount { day: day.into(), sent, received };
        assert_eq!(
            store.counts(oct20 + 1).unwrap(),
            [count("2026-10-14", 0, 1), count("2026-10-19", 1, 0), count("2026-10-20", 2, 1)]
        );
        // The next day, the oldest goes.
        store.count(oct20 + day, Counted::Received).unwrap();
        assert_eq!(
            store.counts(oct20 + day).unwrap(),
            [count("2026-10-19", 1, 0), count("2026-10-20", 2, 1), count("2026-10-21", 0, 1)]
        );
        drop(store);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn counts_are_shown_to_tomorrow_and_a_clock_that_jumps_loses_no_real_days() {
        let store = Store::open(Path::new(":memory:"), temp_inbox()).unwrap();
        let day = 86_400_000;
        let oct20 = 1_792_454_400_000; // 2026-10-20T00:00:00Z
        let count = |day: &str, sent| DayCount { day: day.into(), sent, received: 0 };
        for at in [oct20 - 6 * day, oct20, oct20 + day, oct20 + 2 * day] {
            store.count(at, Counted::Sent).unwrap();
        }
        let week = [count("2026-10-14", 1), count("2026-10-20", 1), count("2026-10-21", 1)];
        assert_eq!(store.counts(oct20).unwrap(), week, "not the day after tomorrow");
        // The clock is a year ahead for a while, then right again.
        store.count(oct20 + 365 * day, Counted::Sent).unwrap();
        assert_eq!(store.counts(oct20).unwrap(), week);
        assert_eq!(store.counts(oct20 + 365 * day).unwrap(), [count("2027-10-20", 1)]);
        // Only the last days begun are kept.
        for i in 3..20 {
            store.count(oct20 + i * day, Counted::Sent).unwrap();
        }
        let kept: i64 = store.db.query_row("SELECT COUNT(*) FROM counts", [], |r| r.get(0)).unwrap();
        assert_eq!(kept, COUNTS_KEPT);
        assert_eq!(store.counts(oct20 + 19 * day).unwrap().len(), 7);
    }

    #[test]
    fn a_message_counts_as_sent_once_taken_and_as_received_once_in_a_mailbox() {
        let inbox = temp_inbox();
        let store = Store::open(Path::new(":memory:"), inbox.clone()).unwrap();
        let totals = |store: &Store| {
            let days = store.counts(util::now_ms()).unwrap();
            (days.iter().map(|d| d.sent).sum::<u64>(), days.iter().map(|d| d.received).sum::<u64>())
        };
        // Sent: once the other machine takes it (answered twice, after a lost answer), not when it refuses it or it
        // expires in the outbox.
        for id in ["01TAKEN", "01REFUSED", "01EXPIRED"] {
            store.outbox_add("peer", &with_files(id, "sven/api")).unwrap();
        }
        store.outbox_done("01TAKEN", true).unwrap();
        store.outbox_done("01TAKEN", true).unwrap();
        store.outbox_done("01REFUSED", false).unwrap();
        assert!(store.outbox_for("peer", util::now_ms() + 8 * 86_400_000).unwrap().0.is_empty());
        assert_eq!(totals(&store), (1, 0));
        // Received: held, it counts once approved. Dropped, then sent again after a lost answer, it counts once.
        store.insert(&mut with_files("01HELD", "lars/api"), true).unwrap();
        store.settle_held(&["01HELD".into()], false).unwrap();
        store.insert(&mut with_files("01HELD", "lars/api"), true).unwrap();
        assert_eq!(totals(&store), (1, 0));
        store.settle_held(&["01HELD".into()], true).unwrap();
        assert!(!store.insert(&mut with_files("01HELD", "lars/api"), true).unwrap());
        assert_eq!(totals(&store), (1, 1));
        // Storing one that isn't held counts nothing: the caller counts it if it is a message.
        store.insert(&mut with_files("01NEW", "lars/api"), false).unwrap();
        assert_eq!(totals(&store), (1, 1));
        std::fs::remove_dir_all(&inbox).unwrap();
    }

    #[test]
    fn a_codex_sessions_home_stays_with_it_and_never_goes_to_the_next_session_with_its_name() {
        let store = Store::open(Path::new(":memory:"), temp_inbox()).unwrap();
        let session = |key: &str| Remembered {
            name: "api-codex".into(),
            key: key.into(),
            agent: "codex".into(),
            cwd: "/work/api".into(),
            repo: None,
            branch: None,
            doing: None,
            tier: Tier::Push,
            last_seen: 1,
            attached: true,
            mailbox: false,
        };
        store.upsert_session(&session("codex:t1"), "lars").unwrap();
        assert_eq!(store.codex_home("codex:t1").unwrap(), None);
        store.remember_codex_home("codex:t1", Some("/work/.codex-b")).unwrap();
        store.upsert_session(&Remembered { last_seen: 2, ..session("codex:t1") }, "lars").unwrap();
        assert_eq!(store.codex_home("codex:t1").unwrap().as_deref(), Some("/work/.codex-b"));
        store.upsert_session(&session("codex:t2"), "lars").unwrap();
        assert_eq!(store.codex_home("codex:t2").unwrap(), None);
    }

    #[test]
    fn a_session_gone_a_day_is_forgotten_with_the_mail_it_never_read() {
        // (Not one that is live, nor the person's own mailbox.)
        let store = Store::open(Path::new(":memory:"), temp_inbox()).unwrap();
        let day = 86_400_000;
        let session = |name: &str, agent: &str, last_seen: i64| Remembered {
            mailbox: agent == "cli",
            name: name.into(),
            key: name.into(),
            agent: agent.into(),
            cwd: "~".into(),
            repo: None,
            branch: None,
            doing: None,
            tier: Tier::Push,
            last_seen,
            attached: true,
        };
        for s in [
            session("gone", "claude-code", 0),
            session("recent", "claude-code", 2 * day),
            session("still-up", "claude-code", 0),
            session("terminal", "cli", 0),
            Remembered { key: "proc:7".into(), ..session("no-id", "zed", 0) },
        ] {
            store.upsert_session(&s, "lars").unwrap();
        }
        let to = |id: &str, name: &str| Message {
            id: id.into(),
            from: "sven/claude".into(),
            from_agent: None,
            from_repo: None,
            to: format!("lars/{name}"),
            via: None,
            reply_to: None,
            body: "hi".into(),
            wake: false,
            notify: false,
            sent_at: 0,
            approval: None,
            files: Vec::new(),
            place: None,
        };
        store.insert(&mut to("1", "gone"), false).unwrap();
        store.insert(&mut to("2", "recent"), false).unwrap();
        store.insert(&mut to("3", "terminal"), false).unwrap();
        store.insert(&mut to("4", "gone"), true).unwrap();
        store.insert(&mut to("5", "no-id"), true).unwrap();
        store.forget_sessions(day + 1, &HashSet::from(["still-up"]), "lars").unwrap();
        let names: Vec<String> = store.sessions().unwrap().into_iter().map(|s| s.name).collect();
        assert_eq!(names, ["recent", "still-up", "terminal"]);
        assert_eq!(store.unread_count("lars/gone").unwrap(), 0);
        assert_eq!(store.unread_count("lars/recent").unwrap(), 1);
        assert_eq!(store.unread_count("lars/terminal").unwrap(), 1);
        // Mail held for a conversation goes with it; for a session without an id it stays the person's to settle.
        assert_eq!(store.held().unwrap().iter().map(|m| m.id.as_str()).collect::<Vec<_>>(), ["5"]);
    }

    #[test]
    fn a_session_has_one_name_and_one_an_older_engine_left_under_two_is_folded_into_its_latest() {
        let store = Store::open(Path::new(":memory:"), temp_inbox()).unwrap();
        let session = |name: &str, last_seen: i64| Remembered {
            name: name.into(),
            key: "claude-code:a".into(),
            agent: "claude-code".into(),
            cwd: "~".into(),
            repo: None,
            branch: None,
            doing: None,
            tier: Tier::Push,
            last_seen,
            attached: true,
            mailbox: false,
        };
        // As older engines could: the same session under two names, mail waiting under each.
        for (name, seen) in [("api-claude", 1), ("api-claude-2", 2)] {
            let s = session(name, seen);
            store
                .db
                .execute(
                    &format!(
                        "INSERT INTO sessions ({SESSION_COLS}) VALUES (?1, ?2, ?3, ?4, NULL, NULL, NULL, ?5, ?6, 1, 0)"
                    ),
                    params![s.name, s.key, s.agent, s.cwd, s.tier.as_str(), s.last_seen],
                )
                .unwrap();
        }
        for (id, name) in [("1", "api-claude"), ("2", "api-claude-2")] {
            store.insert(&mut message(id, &format!("lars/{name}")), false).unwrap();
        }
        assert_eq!(store.session_by_key("claude-code:a").unwrap().unwrap().name, "api-claude-2");
        store.upsert_session(&session("api-claude-2", 3), "lars").unwrap();
        let names: Vec<String> = store.sessions().unwrap().into_iter().map(|s| s.name).collect();
        assert_eq!(names, ["api-claude-2"]);
        assert_eq!(store.unread_count("lars/api-claude-2").unwrap(), 2);
        // Under a new name, the old one goes, and its mail comes along.
        store.upsert_session(&session("auth", 4), "lars").unwrap();
        let names: Vec<String> = store.sessions().unwrap().into_iter().map(|s| s.name).collect();
        assert_eq!(names, ["auth"]);
        assert_eq!(store.unread_count("lars/auth").unwrap(), 2);
    }

    fn message(id: &str, to: &str) -> Message {
        Message {
            id: id.into(),
            from: "sven/claude".into(),
            from_agent: None,
            from_repo: None,
            to: to.into(),
            via: None,
            reply_to: None,
            body: "hi".into(),
            wake: false,
            notify: false,
            sent_at: 0,
            approval: None,
            files: Vec::new(),
            place: None,
        }
    }

    #[test]
    fn mail_kept_for_the_page_follows_each_stage_and_goes_with_its_days() {
        let mut store = Store::open(Path::new(":memory:"), temp_inbox()).unwrap();
        let now = crate::util::now_ms();
        // Off: nothing is copied.
        let mut off = message("off", "lars/api");
        store.insert(&mut off, false).unwrap();
        assert_eq!(store.mail_kept_count().unwrap(), 0);
        store.keep_mail(true);
        // Sent by one of this person's sessions: its stage follows the receipt.
        let mut out = message("out", "bob/web");
        out.sent_at = now;
        store.record_sent("k", &out, "bob/web@xps", "queued").unwrap();
        store.discard_receipt("out", "accepted", now).unwrap();
        // Received: waiting, then given to the agent; held, then refused.
        let mut given = message("given", "lars/api");
        given.sent_at = now;
        store.insert(&mut given, false).unwrap();
        store.mark_read(&["given".into()], now).unwrap();
        let mut held = message("held", "lars/api");
        held.sent_at = now;
        held.body = "hdl-held-text".into();
        store.insert(&mut held, true).unwrap();
        store.settle_held(&["held".into()], false).unwrap();
        // An answer from here: the message it answers was replied to.
        let mut answer = message("answer", "sven/claude");
        answer.sent_at = now + 1;
        answer.reply_to = Some("given".into());
        store.record_sent("k", &answer, "sven/claude", "queued").unwrap();
        let rows = store.mail_kept(0, i64::MAX, 100).unwrap();
        let stages: Vec<(&str, &str, &str)> =
            rows.iter().map(|m| (m.id.as_str(), m.dir.as_str(), m.stage.as_str())).collect();
        assert_eq!(
            stages,
            [
                ("out", "sent", "accepted"),
                ("given", "received", "replied"),
                ("held", "received", "refused"),
                ("answer", "sent", "queued")
            ]
        );
        assert_eq!(rows[2].body, "hdl-held-text");
        // A day after it was given to its agent, a message's text leaves the mailbox; its row stays for retries.
        store.mail_prune(now + crate::files::KEEP_MS + 1, 30 * 86_400_000).unwrap();
        assert_eq!(store.message("given").unwrap().unwrap().body, "");
        assert_eq!(store.mail_kept_count().unwrap(), 4);
        // Past its days, or with 0 days, the kept copy goes.
        store.mail_prune(now + 31 * 86_400_000, 30 * 86_400_000).unwrap();
        assert_eq!(store.mail_kept_count().unwrap(), 0);
        store.record_sent("k", &message("again", "bob/web"), "bob/web", "queued").unwrap();
        store.mail_prune(now, 0).unwrap();
        assert_eq!(store.mail_kept_count().unwrap(), 0);
    }

    #[test]
    fn receipts_track_remote_refusal_and_only_the_approved_matching_terminal_reply() {
        let store = Store::open(Path::new(":memory:"), temp_inbox()).unwrap();
        let mut outgoing = message("refused", "bob/terminal");
        outgoing.sent_at = crate::util::now_ms();
        store.record_sent("sender", &outgoing, "bob/terminal@laptop", "queued").unwrap();
        store.outbox_add("peer", &outgoing).unwrap();
        store.outbox_done("refused", false).unwrap();
        assert_eq!(store.delivery_status("sender", &["refused".into()]).unwrap()[0]["stage"], "rejected");
        outgoing.id = "accepted".into();
        store.record_sent("sender", &outgoing, "bob/terminal@laptop", "queued").unwrap();
        store.outbox_add("peer", &outgoing).unwrap();
        store.outbox_done("accepted", true).unwrap();
        let stage = || store.delivery_status("sender", &["accepted".into()]).unwrap()[0]["stage"].clone();
        let mut reply = message("wrong-machine", &outgoing.from);
        reply.from = "bob/terminal@desktop".into();
        reply.reply_to = Some(outgoing.id.clone());
        store.insert(&mut reply, false).unwrap();
        assert_eq!(stage(), "accepted");
        reply.id = "held-reply".into();
        reply.from = "bob/terminal@laptop".into();
        store.insert(&mut reply, true).unwrap();
        assert_eq!(stage(), "accepted");
        store.settle_held(&[reply.id], true).unwrap();
        assert_eq!(stage(), "replied");
        assert_eq!(store.delivery_status("other-session", &["accepted".into()]).unwrap()[0]["stage"], "unknown");
    }

    #[test]
    fn an_expired_idempotency_key_gets_a_new_generation() {
        let store = Store::open(Path::new(":memory:"), temp_inbox()).unwrap();
        let now = crate::util::now_ms();
        let (first, receipt, fresh) = store.begin_send("key", "original", now).unwrap();
        assert!(!first.is_empty());
        assert!(fresh);
        assert!(receipt.is_none());
        let (pending, receipt, fresh) = store.begin_send("key", "original", now + 1000).unwrap();
        assert_eq!(pending, first);
        assert!(!fresh);
        assert!(receipt.is_none());
        let saved = crate::proto::SendResult { ids: vec!["message-id".into()], recipients: vec![] };
        store.finish_send("key", &saved).unwrap();
        let (cached, receipt, fresh) = store.begin_send("key", "original", now + 2000).unwrap();
        assert_eq!(cached, first);
        assert!(!fresh);
        assert_eq!(serde_json::to_value(receipt.unwrap()).unwrap(), serde_json::to_value(saved).unwrap());
        assert!(store.begin_send("key", "different", now + 1000).is_err());
        let (next, receipt, fresh) = store.begin_send("key", "different", now + 8 * 86_400_000).unwrap();
        assert_ne!(next, first);
        assert!(fresh);
        assert!(receipt.is_none());
    }

    #[test]
    fn discarded_queues_and_retention_do_not_remain_pending() {
        let store = Store::open(Path::new(":memory:"), temp_inbox()).unwrap();
        let now = crate::util::now_ms();
        let mut pending = message("pending", "sven/recipient");
        pending.sent_at = now;
        store.record_sent("sender", &pending, "sven/recipient", "queued").unwrap();
        store.insert(&mut pending, false).unwrap();
        let recipient = Remembered {
            name: "recipient".into(),
            key: "agent:recipient".into(),
            agent: "agent".into(),
            cwd: "/work".into(),
            repo: None,
            branch: None,
            doing: None,
            tier: Tier::Pull,
            last_seen: now - 2 * 86_400_000,
            attached: true,
            mailbox: false,
        };
        store.upsert_session(&recipient, "sven").unwrap();
        store.forget_session(&recipient, "sven").unwrap();
        assert!(store.message("pending").unwrap().is_none());
        assert_eq!(store.delivery_status("sender", &["pending".into()]).unwrap()[0]["stage"], "expired");
        pending.id = "old".into();
        pending.sent_at = now - 8 * 86_400_000;
        store.record_sent("sender", &pending, "sven/recipient", "queued").unwrap();
        assert_eq!(store.delivery_status("sender", &["old".into()]).unwrap()[0]["stage"], "unknown");
        assert!(store.db.prepare("SELECT 1 FROM sent_receipts WHERE id='old'").unwrap().exists([]).unwrap());
        store.begin_send("old-key", "body", now - 8 * 86_400_000).unwrap();
        store.sweep_files(now).unwrap();
        assert!(!store.db.prepare("SELECT 1 FROM sent_receipts WHERE id='old'").unwrap().exists([]).unwrap());
        assert!(!store.db.prepare("SELECT 1 FROM send_keys WHERE key='old-key'").unwrap().exists([]).unwrap());
    }

    #[test]
    fn a_store_from_before_folders_were_kept_opens_and_keeps_them_from_now_on() {
        let dir = std::env::temp_dir().join(format!("huddle-cwd-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = dir.join("network.db");
        {
            let old = Connection::open(&db).unwrap();
            old.execute_batch(
                "CREATE TABLE activity_sessions (key TEXT PRIMARY KEY, session TEXT NOT NULL UNIQUE,
                 next_seq INTEGER NOT NULL, last_at INTEGER NOT NULL, label TEXT);
                 INSERT INTO activity_sessions VALUES ('claude-code:x', 'S1', 2, 1, 's');",
            )
            .unwrap();
        }
        let store = Store::open(&db, temp_inbox()).unwrap();
        let cwd: Option<String> = store
            .db
            .query_row("SELECT cwd FROM activity_sessions WHERE key = 'claude-code:x'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(cwd, None, "an older row has no folder, and none is made up");
        store.activity_set_cwd("claude-code:x", "/work/a").unwrap();
        let cwd: Option<String> = store
            .db
            .query_row("SELECT cwd FROM activity_sessions WHERE key = 'claude-code:x'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(cwd.as_deref(), Some("/work/a"));
        drop(store);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn key_checks_from_before_entries_were_recorded_match_no_entry() {
        let dir = std::env::temp_dir().join(format!("huddle-keychecks-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = dir.join("network.db");
        let b1 = iroh::SecretKey::from_bytes(&[1; 32]).public();
        {
            // The key_checks table as the first build with `huddle verify` made it.
            let old = Connection::open(&db).unwrap();
            old.execute_batch(
                "CREATE TABLE key_checks (team TEXT NOT NULL, endpoint TEXT NOT NULL, person TEXT NOT NULL,
                 digest TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (team, endpoint));",
            )
            .unwrap();
            old.execute("INSERT INTO key_checks VALUES ('t/f', ?1, 'bob', 'd', 1)", [b1.to_string()]).unwrap();
        }
        let store = Store::open(&db, temp_inbox()).unwrap();
        assert_eq!(store.key_checks("t/f").unwrap().get(&b1), Some(&("bob".to_string(), 0, false)));
        assert!(store.legacy_key_checks("t/f", "bob").unwrap());
        assert!(!store.legacy_key_checks("t/f", "carol").unwrap());
        // A mark made now replaces it and counts.
        store.put_key_checks("t/f", "bob", &[(b1, 5)], "d2", 2, 0).unwrap();
        assert_eq!(store.key_checks("t/f").unwrap().get(&b1), Some(&("bob".to_string(), 5, true)));
        assert!(!store.legacy_key_checks("t/f", "bob").unwrap());
        drop(store);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn key_checks_from_before_confirmation_windows_get_confirmed_0() {
        let dir = std::env::temp_dir().join(format!("huddle-keychecks-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = dir.join("network.db");
        let b1 = iroh::SecretKey::from_bytes(&[1; 32]).public();
        {
            // The key_checks table as the builds before confirmation windows made it.
            let old = Connection::open(&db).unwrap();
            old.execute_batch(
                "CREATE TABLE key_checks (team TEXT NOT NULL, endpoint TEXT NOT NULL, person TEXT NOT NULL,
                 digest TEXT NOT NULL, at INTEGER NOT NULL, entry INTEGER NOT NULL DEFAULT 0,
                 PRIMARY KEY (team, endpoint));",
            )
            .unwrap();
            old.execute("INSERT INTO key_checks VALUES ('t/f', ?1, 'bob', 'd', 1, 7)", [b1.to_string()]).unwrap();
        }
        let store = Store::open(&db, temp_inbox()).unwrap();
        let confirmed: i64 = store.db.query_row("SELECT confirmed FROM key_checks", [], |r| r.get(0)).unwrap();
        assert_eq!(confirmed, 0);
        assert_eq!(store.key_checks("t/f").unwrap().get(&b1), Some(&("bob".to_string(), 7, false)));
        assert!(store.legacy_key_checks("t/f", "bob").unwrap());
        // Forgetting drops rows of both kinds.
        assert_eq!(store.forget_key_checks("t/f", "bob").unwrap(), 1);
        assert!(!store.legacy_key_checks("t/f", "bob").unwrap());
        drop(store);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_store_from_before_keeps_the_persons_mailboxes_but_not_the_clis_ask_sessions() {
        let dir = std::env::temp_dir().join(format!("huddle-mailbox-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = dir.join("network.db");
        {
            // The sessions table as 0.12.7 left it.
            let old = Connection::open(&db).unwrap();
            old.execute_batch(
                "CREATE TABLE sessions (name TEXT PRIMARY KEY, key TEXT NOT NULL, agent TEXT NOT NULL, cwd TEXT NOT NULL,
                 repo TEXT, branch TEXT, doing TEXT, tier TEXT NOT NULL, last_seen INTEGER NOT NULL,
                 attached INTEGER NOT NULL DEFAULT 1);
                 INSERT INTO sessions (name, key, agent, cwd, tier, last_seen) VALUES
                 ('terminal', 'cli:terminal', 'cli', '~', 'pull', 0),
                 ('review', 'cli:review', 'cli', '~', 'pull', 0),
                 ('ask-1a2b3c', 'cli:ask-1a2b3c', 'cli', '~', 'pull', 0),
                 ('ask-lunch', 'cli:ask-lunch', 'cli', '~', 'pull', 0),
                 ('api-claude', 'claude-code:a', 'claude-code', '~', 'push', 0);",
            )
            .unwrap();
        }
        let mailboxes = |store: &Store| -> Vec<String> {
            store.sessions().unwrap().into_iter().filter(|s| s.mailbox).map(|s| s.name).collect()
        };
        let store = Store::open(&db, temp_inbox()).unwrap();
        assert_eq!(mailboxes(&store), ["ask-lunch", "review", "terminal"]);
        drop(store);
        // Opened again, nothing changes.
        let store = Store::open(&db, temp_inbox()).unwrap();
        assert_eq!(mailboxes(&store), ["ask-lunch", "review", "terminal"]);
        drop(store);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn messages_sent_the_same_millisecond_come_out_in_the_order_they_came_in() {
        let store = Store::open(Path::new(":memory:"), temp_inbox()).unwrap();
        // Ids within one millisecond are random: here the later message has the smaller one.
        let msg = |id: &str, body: &str| Message { body: body.into(), sent_at: 1_000, ..message(id, "lars/api") };
        for (id, body) in [("01M5Z", "do X"), ("01M5A", "never mind X")] {
            store.insert(&mut msg(id, body), false).unwrap();
            store.insert(&mut msg(&format!("{id}H"), body), true).unwrap();
            store.outbox_add("peer", &msg(id, body)).unwrap();
        }
        let bodies = |ms: Vec<Message>| ms.into_iter().map(|m| m.body).collect::<Vec<_>>();
        assert_eq!(bodies(store.unread("lars/api").unwrap()), ["do X", "never mind X"]);
        assert_eq!(bodies(store.held().unwrap()), ["do X", "never mind X"]);
        assert_eq!(bodies(store.outbox_for("peer", 1_000).unwrap().0), ["do X", "never mind X"]);
    }

    fn event(origin: &str, session: &str, seq: u64, at: i64) -> Event {
        Event {
            id: 0,
            origin: origin.into(),
            person: "alex".into(),
            received_at: at,
            ev: WireEvent {
                session: session.into(),
                seq,
                at,
                label: "api-claude".into(),
                agent: "claude-code".into(),
                repo: Some("acme/api".into()),
                kind: "tool".into(),
                tool: Some("Edit".into()),
                class: Some("edit".into()),
                target: Some("src/lib.rs".into()),
                branch: None,
            },
        }
    }

    #[test]
    fn activity_sessions_keep_their_id_and_number_events_without_gaps() {
        let store = Store::open(Path::new(":memory:"), temp_inbox()).unwrap();
        // No label yet (Claude Code's hook before its session is known): the first one given later is kept.
        let (a, first, label) = store.activity_next("claude-code:a", 1, 10, "").unwrap();
        assert_eq!((a.len(), first, label.as_str()), (26, 1, ""));
        let (a2, next, label) = store.activity_next("claude-code:a", 3, 11, "api-claude").unwrap();
        assert_eq!((a2.as_str(), next, label.as_str()), (a.as_str(), 2, "api-claude"));
        // A name the session goes by later (its title) is not.
        let (_, next, label) = store.activity_next("claude-code:a", 1, 12, "api-fix-the-login-bug").unwrap();
        assert_eq!((next, label.as_str()), (5, "api-claude"));
        let (b, first, _) = store.activity_next("codex:b", 2, 13, "api-codex").unwrap();
        assert_ne!(b, a);
        assert_eq!(first, 1);
        // The agent's key is never the id.
        assert!(!a.contains("claude") && !b.contains("codex"));
        // Pinned before anything is logged: the first event has that label.
        store.activity_pin_label("claude-code:c", "web-claude", 14).unwrap();
        store.activity_pin_label("claude-code:c", "web-titled", 15).unwrap();
        let (_, first, label) = store.activity_next("claude-code:c", 1, 16, "web-titled").unwrap();
        assert_eq!((first, label.as_str()), (1, "web-claude"));
    }

    #[test]
    fn the_last_event_of_each_agent_is_this_machines_latest() {
        let store = Store::open(Path::new(":memory:"), temp_inbox()).unwrap();
        let mut codex = event("me", "s2", 1, 150);
        codex.ev.agent = "codex".into();
        codex.ev.kind = "prompt".into();
        let mut stop = event("me", "s1", 2, 200);
        stop.ev.kind = "stop".into();
        // A teammate's later event doesn't count for this machine.
        let theirs = event("peer", "s9", 1, 900);
        store.activity_insert(&[event("me", "s1", 1, 100), stop, codex, theirs]).unwrap();
        assert_eq!(
            store.activity_last_by_agent("me").unwrap(),
            [("claude-code".to_string(), "stop".to_string(), 200), ("codex".to_string(), "prompt".to_string(), 150)]
        );
        assert!(store.activity_last_by_agent("nobody").unwrap().is_empty());
    }

    #[test]
    fn activity_inserts_are_idempotent_and_ids_are_never_reused() {
        let store = Store::open(Path::new(":memory:"), temp_inbox()).unwrap();
        let events = [event("o1", "s1", 1, 100), event("o1", "s1", 2, 101), event("o2", "s1", 1, 102)];
        let ids = store.activity_insert(&events).unwrap();
        assert_eq!(ids.len(), 3);
        // Again (a replayed history): nothing new.
        assert!(store.activity_insert(&events).unwrap().is_empty());
        let (page, next) = store.activity_page(0, 0, 10).unwrap();
        assert_eq!(page.iter().map(|e| e.id).collect::<Vec<_>>(), ids);
        assert_eq!(page[0].ev, events[0].ev);
        assert_eq!((page[2].origin.as_str(), page[2].person.as_str()), ("o2", "alex"));
        assert_eq!(next, ids[2]);
        // The largest row goes: a new row still gets a larger id, so a watcher past it misses nothing.
        store.db.execute("DELETE FROM activity WHERE id = ?1", [ids[2]]).unwrap();
        let more = store.activity_insert(&[event("o3", "s1", 1, 103)]).unwrap();
        assert!(more[0] > ids[2]);
        let (page, next) = store.activity_page(ids[2], 0, 10).unwrap();
        assert_eq!((page.len(), next), (1, more[0]));
        // Nothing after: the cursor is the newest there is; `since` leaves out what is older.
        assert_eq!(store.activity_page(more[0], 0, 10).unwrap(), (vec![], more[0]));
        let (page, next) = store.activity_page(0, 102, 10).unwrap();
        assert_eq!((page.len(), next), (1, more[0]));
        assert_eq!(store.activity_page(0, 1_000, 10).unwrap(), (vec![], more[0]));
        // A page is at most `limit` long.
        assert_eq!(store.activity_page(0, 0, 1).unwrap().1, ids[0]);
    }

    #[test]
    fn an_overlap_is_kept_once_per_pair_told_once_and_pruned_with_age() {
        let store = Store::open(Path::new(":memory:"), std::env::temp_dir()).unwrap();
        let side = |origin: &str, session: &str, person: &str| crate::activity::Side {
            origin: origin.into(),
            session: session.into(),
            person: person.into(),
            label: String::new(),
        };
        let (x, y) = (side("o2", "s2", "bob"), side("o1", "s1", "alex"));
        let id = store.overlap_insert("acme/api", "src/lib.rs", &x, &y, 100).unwrap();
        assert!(id.is_some());
        // The other way round is the same pair.
        assert_eq!(store.overlap_insert("acme/api", "src/lib.rs", &y, &x, 200).unwrap(), None);
        let (page, next) = store.overlap_page(0, 0, 10).unwrap();
        assert_eq!((page.len(), next), (1, id.unwrap()));
        assert_eq!((page[0].a.origin.as_str(), page[0].b.origin.as_str()), ("o1", "o2"));
        assert_eq!(store.overlap_page(next, 0, 10).unwrap(), (vec![], next));
        assert!(store.overlap_page(0, 101, 10).unwrap().0.is_empty());
        assert_eq!(store.overlap_untold("o2", "s2").unwrap().len(), 1);
        assert!(store.overlap_untold("o2", "s1").unwrap().is_empty());
        store.overlap_mark_told(&[id.unwrap()]).unwrap();
        assert!(store.overlap_untold("o1", "s1").unwrap().is_empty());
        assert_eq!(store.overlap_range(100, Some(101)).unwrap().len(), 1);
        assert!(store.overlap_range(101, None).unwrap().is_empty());
        store.activity_prune(101, 10, "me").unwrap();
        assert!(store.overlap_page(0, 0, 10).unwrap().0.is_empty());
    }

    #[test]
    fn activity_is_dropped_by_origin_and_repo_and_overlaps_with_it() {
        let store = Store::open(Path::new(":memory:"), temp_inbox()).unwrap();
        let web = |mut e: Event| {
            e.ev.repo = Some("acme/web".into());
            e
        };
        let none = |mut e: Event| {
            e.ev.repo = None;
            e
        };
        store
            .activity_insert(&[
                event("me", "m", 1, 10),
                event("bob", "b", 1, 11),
                web(event("bob", "b", 2, 12)),
                none(event("bob", "b", 3, 13)),
                event("desk", "d", 1, 14),
                event("bob", "b2", 4, 15),
            ])
            .unwrap();
        let overlap = |a: &str, b: &str| {
            store
                .db
                .execute(
                    "INSERT INTO activity_overlaps (repo, target, a_origin, a_session, a_person, b_origin, b_session,
                     b_person, at) VALUES ('acme/api', 'src/lib.rs', ?1, ?2, 'x', 'me', 'm', 'alex', 10)",
                    params![a, b],
                )
                .unwrap()
        };
        overlap("bob", "b");
        overlap("desk", "d");
        let mut pairs = store.activity_pairs("me").unwrap();
        pairs.sort();
        assert_eq!(
            pairs,
            [
                ("bob".to_string(), None),
                ("bob".into(), Some("acme/api".into())),
                ("bob".into(), Some("acme/web".into())),
                ("desk".into(), Some("acme/api".into()))
            ]
        );
        assert_eq!(store.activity_max_seq("bob", "b").unwrap(), 3);
        assert_eq!(store.activity_max_seq("bob", "nothing").unwrap(), 0);
        // Most recently heard first.
        let cursors: Vec<(String, u64)> =
            store.activity_cursors("bob").unwrap().into_iter().map(|c| (c.session, c.after)).collect();
        assert_eq!(cursors, [("b2".to_string(), 4), ("b".into(), 3)]);
        // Only what is in no repository; then only that repository's.
        assert_eq!(store.activity_delete("bob", None).unwrap(), 1);
        assert_eq!(store.activity_delete("bob", Some("acme/web")).unwrap(), 1);
        let overlaps =
            || store.db.query_row("SELECT COUNT(*) FROM activity_overlaps", [], |r| r.get::<_, i64>(0)).unwrap();
        assert_eq!(overlaps(), 2, "session b still has an event");
        assert_eq!(store.activity_delete("bob", Some("acme/api")).unwrap(), 2);
        assert_eq!(overlaps(), 1, "the overlap with session b went with its last event");
        assert_eq!(store.activity_own("me", 0).unwrap().len(), 1);
        assert!(store.activity_own("me", 11).unwrap().is_empty());
        assert_eq!(store.activity_delete_remote("me").unwrap(), 1);
        assert_eq!(overlaps(), 0);
        let left: Vec<String> = store.activity_page(0, 0, 10).unwrap().0.into_iter().map(|e| e.origin).collect();
        assert_eq!(left, ["me"]);
    }

    #[test]
    fn activity_is_pruned_by_age_then_by_count_in_arrival_order() {
        let store = Store::open(Path::new(":memory:"), temp_inbox()).unwrap();
        // Arrival order is not time order: a clock that jumps can't evict real rows.
        let events = [
            event("o", "s", 1, 50),
            event("o", "s", 2, 500),
            event("o", "s", 3, 400),
            event("o", "s", 4, 300),
            event("o", "s", 5, 200),
        ];
        store.activity_insert(&events).unwrap();
        store.activity_next("k-old", 1, 10, "").unwrap();
        store.activity_next("k-new", 1, 1000, "").unwrap();
        store.db.execute(
            "INSERT INTO activity_overlaps (repo, target, a_origin, a_session, a_person, b_origin, b_session, b_person, at)
             VALUES ('r', 't', 'a', 'b', 'c', 'd', 'e', 'f', 10)",
            [],
        )
        .unwrap();
        assert_eq!(store.activity_prune(100, 10, "me").unwrap(), 1);
        assert_eq!(store.activity_prune(100, 2, "me").unwrap(), 2);
        let seqs: Vec<u64> = store.activity_page(0, 0, 10).unwrap().0.iter().map(|e| e.ev.seq).collect();
        assert_eq!(seqs, [4, 5]);
        let sessions: i64 = store.db.query_row("SELECT COUNT(*) FROM activity_sessions", [], |r| r.get(0)).unwrap();
        let overlaps: i64 = store.db.query_row("SELECT COUNT(*) FROM activity_overlaps", [], |r| r.get(0)).unwrap();
        assert_eq!((sessions, overlaps), (1, 0));
        assert_eq!(store.activity_prune(100, 2, "me").unwrap(), 0);
    }

    fn temp_inbox() -> PathBuf {
        std::env::temp_dir().join(format!("huddle-inbox-{}", ulid::Ulid::generate()))
    }

    fn file(name: &str, content: &str) -> Attachment {
        Attachment { name: name.into(), content: content.into(), path: None }
    }

    fn with_files(id: &str, to: &str) -> Message {
        Message {
            id: id.into(),
            from: "sven/claude".into(),
            from_agent: None,
            from_repo: None,
            to: to.into(),
            via: None,
            reply_to: None,
            body: "see the files".into(),
            wake: true,
            notify: false,
            sent_at: 0,
            approval: None,
            files: vec![file("notes.md", "# notes\n"), file("run.log", "ok\n")],
            place: None,
        }
    }

    /// The folder a stored message's files are in (from the path it lists).
    fn folder(m: &Message) -> PathBuf {
        PathBuf::from(m.files[0].path.as_ref().expect("saved")).parent().unwrap().to_path_buf()
    }

    /// The files in a folder: name, text, and whether anyone may execute it.
    fn saved(dir: &Path) -> Vec<(String, String, bool)> {
        let mut out: Vec<(String, String, bool)> = std::fs::read_dir(dir)
            .map(|d| {
                d.flatten()
                    .map(|e| {
                        #[cfg(unix)]
                        let exec =
                            std::os::unix::fs::PermissionsExt::mode(&e.metadata().unwrap().permissions()) & 0o111 != 0;
                        #[cfg(not(unix))]
                        let exec = false;
                        (e.file_name().to_string_lossy().into_owned(), std::fs::read_to_string(e.path()).unwrap(), exec)
                    })
                    .collect()
            })
            .unwrap_or_default();
        out.sort();
        out
    }

    fn folders(inbox: &Path) -> HashSet<String> {
        std::fs::read_dir(inbox)
            .map(|d| d.flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect())
            .unwrap_or_default()
    }

    fn stored_text(store: &Store, id: &str) -> Option<String> {
        store.db.query_row("SELECT files FROM messages WHERE id = ?1", [id], |r| r.get(0)).unwrap()
    }

    #[test]
    fn files_are_saved_in_a_folder_named_here_and_kept_out_of_the_database() {
        let inbox = temp_inbox();
        let store = Store::open(Path::new(":memory:"), inbox.clone()).unwrap();
        let mut m = with_files("01A", "lars/api");
        assert!(store.insert(&mut m, false).unwrap());
        let dir = folder(&m);
        let want =
            vec![("notes.md".to_string(), "# notes\n".to_string(), false), ("run.log".into(), "ok\n".into(), false)];
        assert_eq!(saved(&dir), want);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(std::fs::metadata(dir.join("notes.md")).unwrap().permissions().mode() & 0o777, 0o600);
            assert_eq!(std::fs::metadata(&dir).unwrap().permissions().mode() & 0o777, 0o700);
        }
        // The message lists them by path, here and when read back; the database keeps only their names.
        assert!(
            m.files
                .iter()
                .all(|f| f.content.is_empty() && f.path.as_deref().unwrap().starts_with(&*dir.display().to_string()))
        );
        assert_eq!(store.unread("lars/api").unwrap()[0].files, m.files);
        assert!(!stored_text(&store, "01A").unwrap().contains("# notes"));
        // A retried delivery changes nothing.
        std::fs::write(dir.join("run.log"), "kept").unwrap();
        assert!(!store.insert(&mut with_files("01A", "lars/api"), false).unwrap());
        assert_eq!(std::fs::read_to_string(dir.join("run.log")).unwrap(), "kept");
        std::fs::remove_dir_all(&inbox).unwrap();
    }

    #[test]
    fn a_teammate_cant_name_another_teammates_folder() {
        let inbox = temp_inbox();
        let store = Store::open(Path::new(":memory:"), inbox.clone()).unwrap();
        let mut alice = with_files("01ALICEMSG", "lars/api");
        store.insert(&mut alice, false).unwrap();
        // The same id in another case (one name on macOS and Windows), and a device name: folders of their own.
        let mut bob = with_files("01alicemsg", "lars/api");
        bob.files = vec![file("notes.md", "bob's")];
        store.insert(&mut bob, false).unwrap();
        store.insert(&mut with_files("CON", "lars/api"), false).unwrap();
        assert_eq!(std::fs::read_to_string(folder(&alice).join("notes.md")).unwrap(), "# notes\n");
        assert_eq!(std::fs::read_to_string(folder(&bob).join("notes.md")).unwrap(), "bob's");
        let names = folders(&inbox);
        assert_eq!(names.len(), 3);
        assert!(names.iter().all(|n| ulid::Ulid::from_string(n).is_ok_and(|u| u.to_string() == *n)), "{names:?}");
        std::fs::remove_dir_all(&inbox).unwrap();
    }

    #[test]
    fn a_held_messages_files_are_saved_only_once_approved() {
        let inbox = temp_inbox();
        let store = Store::open(Path::new(":memory:"), inbox.clone()).unwrap();
        store.insert(&mut with_files("01H", "lars/api"), true).unwrap();
        store.insert(&mut with_files("01D", "lars/api"), true).unwrap();
        assert!(folders(&inbox).is_empty());
        // Held, the text is kept to save later (and shown to the person by name, with no path).
        let held = store.held().unwrap();
        assert_eq!(held[0].files[0].content, "# notes\n");
        assert_eq!(held[0].files[0].path, None);
        // Dropped: nothing is ever written.
        assert_eq!(store.settle_held(&["01D".into()], false).unwrap().0.len(), 1);
        assert!(folders(&inbox).is_empty() && store.message("01D").unwrap().is_none());
        // Approved: saved now, and listed by path.
        let (released, unsaved) = store.settle_held(&["01H".into()], true).unwrap();
        assert!(unsaved.is_empty());
        assert_eq!(saved(&folder(&released[0])).len(), 2);
        assert_eq!(store.unread("lars/api").unwrap()[0].files, released[0].files);
        assert!(!stored_text(&store, "01H").unwrap().contains("# notes"));
        std::fs::remove_dir_all(&inbox).unwrap();
    }

    #[test]
    fn a_held_message_whose_files_cant_be_saved_stays_held_and_the_rest_are_approved() {
        let inbox = temp_inbox();
        let store = Store::open(Path::new(":memory:"), inbox.clone()).unwrap();
        // A name no file system takes (it never passes `check`, but a damaged record could hold one).
        let mut bad = with_files("01BAD", "lars/api");
        bad.files = vec![file("no/such/folder.md", "x")];
        store.insert(&mut bad, true).unwrap();
        store.insert(&mut with_files("01GOOD", "lars/api"), true).unwrap();
        let (released, unsaved) = store.settle_held(&[], true).unwrap();
        assert_eq!(released.iter().map(|m| m.id.as_str()).collect::<Vec<_>>(), ["01GOOD"]);
        assert_eq!(unsaved.len(), 1);
        assert_eq!(unsaved[0].0, "01BAD");
        assert_eq!(store.held().unwrap().iter().map(|m| m.id.as_str()).collect::<Vec<_>>(), ["01BAD"]);
        std::fs::remove_dir_all(&inbox).unwrap();
    }

    #[test]
    fn files_go_with_their_message_and_none_stay_long() {
        let inbox = temp_inbox();
        let store = Store::open(Path::new(":memory:"), inbox.clone()).unwrap();
        let day = 86_400_000;
        let session = |name: &str| Remembered {
            name: name.into(),
            key: name.into(),
            agent: "claude-code".into(),
            cwd: "~".into(),
            repo: None,
            branch: None,
            doing: None,
            tier: Tier::Push,
            last_seen: 0,
            attached: true,
            mailbox: false,
        };
        store.upsert_session(&session("gone"), "lars").unwrap();
        store.upsert_session(&session("api"), "lars").unwrap();
        let mut gone = with_files("01GONE", "lars/gone");
        store.insert(&mut gone, false).unwrap();
        let mut stored = HashMap::new();
        for id in ["01UNREAD", "01RECENT", "01OLD"] {
            let mut m = with_files(id, "lars/api");
            store.insert(&mut m, false).unwrap();
            stored.insert(id, folder(&m).file_name().unwrap().to_string_lossy().into_owned());
        }
        store.insert(&mut with_files("01HELD", "lars/api"), true).unwrap();
        std::fs::create_dir_all(inbox.join("01ORPHAN")).unwrap();
        // What they take counts against the quota: saved or held.
        let one = files::size(&with_files("x", "y").files);
        assert_eq!(store.files_kept().unwrap(), 5 * one);
        // Counted per sending person too (`sven/claude` sent them all; `sv` is someone else).
        assert_eq!((store.files_kept_from("sven").unwrap(), store.files_kept_from("sv").unwrap()), (5 * one, 0));
        // The unread mail of a session forgotten after a day goes, and its files with it.
        store.forget_sessions(i64::MAX, &HashSet::from(["api"]), "lars").unwrap();
        assert!(!folder(&gone).exists());
        // Read files stay a day; unread ones until read; a folder no message names goes.
        let now = util::now_ms();
        store.mark_read(&["01RECENT".into()], now - day / 2).unwrap();
        store.mark_read(&["01OLD".into()], now - day - 1).unwrap();
        store.sweep_files(now).unwrap();
        assert_eq!(folders(&inbox), HashSet::from([stored["01UNREAD"].clone(), stored["01RECENT"].clone()]));
        assert_eq!(store.files_kept().unwrap(), 3 * one);
        // A week on: unread files go (the message stays, without them), and so does a message held with files.
        store.sweep_files(now + files::KEEP_UNREAD_MS + 1).unwrap();
        assert!(folders(&inbox).is_empty());
        assert!(store.unread("lars/api").unwrap().iter().all(|m| m.files.is_empty()));
        assert_eq!(store.unread_count("lars/api").unwrap(), 1);
        assert!(store.held().unwrap().is_empty());
        assert_eq!(store.files_kept().unwrap(), 0);
        std::fs::remove_dir_all(&inbox).unwrap();
    }
}
