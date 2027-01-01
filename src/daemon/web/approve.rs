//! Approving with the one who knows, on the page (`src/web/approve.js`; the daemon's side is `daemon::approve` and
//! `daemon::fine`):
//!
//! - `GET /api/approve?session=ID`: for a session of this person's, who they let answer its deletes, commits and pushes
//!   now (`hand`: `{to, until}`, or null); and for requests a teammate's Huddle asks this person to approve, what led to
//!   each (`asks`: `[{id, session, owner, prompt, so_far, reason, handed}]`, the asking Huddle's word, never signed).
//! - `POST /api/approve/hand` `{session, to}`: Huddle's window, which names the teammate, the session and the kinds of
//!   command; only its code gives the right (an approve grant over exactly that session).
//! - `POST /api/approve/unhand` `{session}`: at once, every such right over the session.

use super::actions::parse;
use super::*;
use crate::grant::Right;

#[derive(Deserialize)]
struct HandBody {
    session: String,
    to: String,
}

#[derive(Deserialize)]
struct UnhandBody {
    session: String,
}

/// The paths these routes answer.
pub(super) fn ours(path: &str) -> bool {
    matches!(path, "/api/approve" | "/api/approve/hand" | "/api/approve/unhand")
}

impl Daemon {
    pub(super) fn web_approve_get(&self, q: &HashMap<String, String>) -> Response {
        let session = q.get("session").filter(|s| !s.is_empty() && s.len() <= 200);
        let hand =
            session.and_then(|s| self.handed_grant(s)).map(|(to, _, _, until)| json!({ "to": to, "until": until }));
        let asks: Vec<Value> = {
            let ap = self.approvals.lock().unwrap();
            ap.inbound
                .values()
                .map(|i| {
                    let c = i.context.clone().unwrap_or_default();
                    json!({
                        "id": i.request.body.id,
                        "session": i.request.body.session,
                        "owner": i.request.body.owner,
                        "prompt": c.prompt,
                        "so_far": c.so_far,
                        "reason": c.reason,
                        "handed": c.handed,
                    })
                })
                .collect()
        };
        reply_json(json!({ "hand": hand, "asks": asks }))
    }

    pub(super) fn web_approve_post(self: &Arc<Self>, path: &str, body: &[u8]) -> Response {
        match path {
            "/api/approve/hand" => {
                let Some(b) = parse::<HandBody>(body) else { return refuse(StatusCode::BAD_REQUEST) };
                let minutes = u64::from(self.cfg().grants.max_hours.min(crate::config::MAX_GRANT_HOURS)) * 60;
                let project = self.session_project(&b.to, &b.session);
                self.page_give(&b.to, Right::Approve, Some(b.session), project, minutes)
            }
            "/api/approve/unhand" => {
                let Some(b) = parse::<UnhandBody>(body) else { return refuse(StatusCode::BAD_REQUEST) };
                let mut who = None;
                for _ in 0..8 {
                    let Some((to, grant, _, _)) = self.handed_grant(&b.session) else { break };
                    if let Err(e) = self.grant_revoke(Some(grant), None, None, false) {
                        return said_no(e);
                    }
                    who = Some(to);
                }
                if let Some(to) = &who {
                    self.handed_back(&b.session, to, &format!("{} took it back from {to}", self.person));
                }
                match who {
                    Some(to) => {
                        reply_json(json!({ "said": format!("Revoked {to}'s approval access for this session.") }))
                    }
                    None => reply_json(json!({ "said": "No one else has approval access for this session." })),
                }
            }
            _ => refuse(StatusCode::NOT_FOUND),
        }
    }
}
