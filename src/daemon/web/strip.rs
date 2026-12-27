//! Working together, as the page reads it (docs/together.md): the strip (`GET /api/together/strip`, and on the event
//! stream as `{"k":"strip", ...}` each time it changes) and the acts (`POST /api/together/act`). A page acts for its
//! person: its token is held by the page alone.

use super::*;

/// The paths these routes answer.
pub(super) fn ours(path: &str) -> bool {
    matches!(path, "/api/together/strip" | "/api/together/act")
}

impl Daemon {
    pub(super) fn web_strip_get(&self) -> Response {
        let s = self.together_strip();
        self.together_shown(&crate::daemon::together::waits_in(&s));
        full(StatusCode::OK, "application/json", serde_json::to_vec(&s).expect("json"))
    }

    pub(super) async fn web_strip_post(self: &Arc<Self>, path: &str, body: &[u8]) -> Response {
        if path != "/api/together/act" {
            return refuse(StatusCode::NOT_FOUND);
        }
        if body.len() > crate::together::MAX_ACT_BODY {
            return refuse(StatusCode::PAYLOAD_TOO_LARGE);
        }
        let v = match serde_json::from_slice::<crate::together::Act>(body) {
            Ok(act) => self.together_act(act, Ok(())).await,
            Err(e) => crate::daemon::together::refused("bad_request", format!("Huddle cannot read this act: {e}")),
        };
        full(StatusCode::OK, "application/json", serde_json::to_vec(&v).expect("json"))
    }
}
