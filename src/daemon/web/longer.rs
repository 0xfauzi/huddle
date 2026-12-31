//! Going on in a live session past the time a right was given for (`src/web/longer.js`; the daemon's side is
//! `daemon::longer`):
//!
//! - `GET /api/longer?session=ID`: until when each guest of this person's live session may be in it (`guests`), or
//!   until when this person may be in a teammate's (`mine`).
//! - `POST /api/longer` `{session, what, person?}`: `on` (the host: `person` goes on, through Huddle's window, which
//!   names every right it gives), `no` (the host: not now), `ask` (a guest asks the host).

use super::actions::parse;
use super::*;

pub(super) const PATH: &str = "/api/longer";

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Body {
    session: String,
    what: String,
    #[serde(default)]
    person: String,
}

impl Daemon {
    pub(super) fn web_longer_get(&self, q: &HashMap<String, String>) -> Response {
        let Some(id) = q.get("session").filter(|s| !s.is_empty() && s.len() <= 200) else {
            return refuse(StatusCode::BAD_REQUEST);
        };
        reply_json(self.longer_state(id))
    }

    pub(super) fn web_longer_post(self: &Arc<Self>, body: &[u8]) -> Response {
        let Some(b) = parse::<Body>(body) else { return refuse(StatusCode::BAD_REQUEST) };
        match b.what.as_str() {
            "on" => match self.longer_on(&b.session, &b.person) {
                Ok((said, c)) => reply_json(json!({ "said": said, "confirm": c })),
                Err(e) => said_no(e),
            },
            "no" => reply_json(json!({ "said": self.longer_no(&b.session, &b.person) })),
            "ask" => match self.longer_ask(&b.session) {
                Ok(said) => reply_json(json!({ "said": said })),
                Err(e) => said_no(e),
            },
            _ => refuse(StatusCode::BAD_REQUEST),
        }
    }
}
