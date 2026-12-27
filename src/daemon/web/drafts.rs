//! What a person typed in a session's box and did not send, kept on this computer (`drafts.json` in Huddle's home,
//! mode 600), so that it is still there when the page, the browser or the whole computer went away and came back
//! (DECISIONS 6: what a guest had typed stays). Only this person's pages read it; nothing of it leaves the computer.
//!
//! - `GET /api/drafts`: every draft kept, `{drafts: [{session, text, at}]}`.
//! - `POST /api/drafts` `{session, text}`: keeps `text` for that session, or forgets it when `text` is empty.
//!
//! A draft is kept for a week at most (a choice), and at most `MAX_DRAFTS` of them, the newest.

use super::*;

const MAX_DRAFTS: usize = 40;
const MAX_TEXT: usize = 20_000;
const KEEP_MS: i64 = 7 * 24 * 3600 * 1000;
/// One read-change-write at a time.
static LOCK: crate::locks::Mutex<()> = crate::locks::Mutex::new(());

#[derive(Deserialize)]
struct DraftBody {
    session: String,
    text: String,
}

#[derive(serde::Serialize, Deserialize, Clone)]
struct Draft {
    session: String,
    text: String,
    at: i64,
}

/// The paths these routes answer.
pub(super) fn ours(path: &str) -> bool {
    path == "/api/drafts"
}

fn file() -> PathBuf {
    crate::paths::home().join("drafts.json")
}

fn read() -> Vec<Draft> {
    let now = now_ms();
    std::fs::read(file())
        .ok()
        .and_then(|b| serde_json::from_slice::<Vec<Draft>>(&b).ok())
        .unwrap_or_default()
        .into_iter()
        .filter(|d| now - d.at < KEEP_MS && !d.text.trim().is_empty())
        .collect()
}

fn write(all: &[Draft]) -> std::io::Result<()> {
    let f = file();
    if all.is_empty() {
        return match std::fs::remove_file(&f) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e),
            _ => Ok(()),
        };
    }
    // whole or not at all: a crash while writing leaves the drafts as they were
    let tmp = f.with_extension("json.new");
    crate::util::write_private(&tmp, &serde_json::to_vec(all).unwrap_or_default())?;
    std::fs::rename(&tmp, &f)
}

impl Daemon {
    pub(super) fn web_drafts_get(&self) -> Response {
        let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
        reply_json(json!({ "drafts": read() }))
    }

    pub(super) fn web_drafts_post(&self, body: &[u8]) -> Response {
        let Some(b) = serde_json::from_slice::<DraftBody>(body)
            .ok()
            .filter(|b| !b.session.is_empty() && b.session.len() <= 200 && b.text.len() <= MAX_TEXT)
        else {
            return refuse(StatusCode::BAD_REQUEST);
        };
        let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let mut all: Vec<Draft> = read().into_iter().filter(|d| d.session != b.session).collect();
        if !b.text.trim().is_empty() {
            all.push(Draft { session: b.session, text: b.text, at: now_ms() });
        }
        all.sort_by_key(|d| std::cmp::Reverse(d.at));
        all.truncate(MAX_DRAFTS);
        match write(&all) {
            Ok(()) => reply_json(json!({})),
            Err(e) => said_no(anyhow!("Huddle could not keep what you typed on this computer: {e}")),
        }
    }
}
