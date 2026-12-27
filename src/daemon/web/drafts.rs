//! What a person typed in a session's box and did not send, held in this Huddle's memory only, so that it is still
//! there when the page or the browser went away and came back. A draft is the writer's: it is never written to disk,
//! so it goes when Huddle stops (an open page still has its own copy then). Only this person's pages read it; nothing
//! of it leaves the computer.
//!
//! - `GET /api/drafts`: every draft held, `{drafts: [{session, text, at}]}`.
//! - `POST /api/drafts` `{session, text}`: holds `text` for that session, or forgets it when `text` is empty.
//!
//! A draft is held for a week at most (a choice), and at most `MAX_DRAFTS` of them, the newest.

use super::*;

const MAX_DRAFTS: usize = 40;
const MAX_TEXT: usize = 20_000;
const KEEP_MS: i64 = 7 * 24 * 3600 * 1000;
#[derive(Deserialize)]
struct DraftBody {
    session: String,
    text: String,
}

#[derive(serde::Serialize, Clone)]
pub(super) struct Draft {
    session: String,
    text: String,
    at: i64,
}

/// The paths these routes answer.
pub(super) fn ours(path: &str) -> bool {
    path == "/api/drafts"
}

/// Earlier builds kept drafts in a file in Huddle's home: it goes.
pub(in crate::daemon) fn forget_file() {
    for name in ["drafts.json", "drafts.json.new"] {
        let f = crate::paths::home().join(name);
        if let Err(e) = std::fs::remove_file(&f)
            && e.kind() != std::io::ErrorKind::NotFound
        {
            crate::daemon::log(&format!("{} not removed: {e}", f.display()));
        }
    }
}

impl Daemon {
    pub(super) fn web_drafts_get(&self) -> Response {
        let mut w = self.web.lock().unwrap();
        let now = now_ms();
        w.drafts.retain(|d| now - d.at < KEEP_MS);
        reply_json(json!({ "drafts": w.drafts }))
    }

    pub(super) fn web_drafts_post(&self, body: &[u8]) -> Response {
        let Some(b) = serde_json::from_slice::<DraftBody>(body)
            .ok()
            .filter(|b| !b.session.is_empty() && b.session.len() <= 200 && b.text.len() <= MAX_TEXT)
        else {
            return refuse(StatusCode::BAD_REQUEST);
        };
        let mut w = self.web.lock().unwrap();
        w.drafts.retain(|d| d.session != b.session);
        if !b.text.trim().is_empty() {
            w.drafts.insert(0, Draft { session: b.session, text: b.text, at: now_ms() });
        }
        w.drafts.truncate(MAX_DRAFTS);
        reply_json(json!({}))
    }
}
