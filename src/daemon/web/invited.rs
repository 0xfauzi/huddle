//! The page's routes for invitations into a live session (DESIGN.md, "Invitations", and docs/page-api.md,
//! "Invitations"), on the computer that makes them and on the one that opens them. As the page's other routes: the
//! token, the Origin, and a refusal as `{error, kind}`, `kind` one of `invited::Kind`'s words.
//!
//! - `GET /api/invited/start[?ticket=T]`: what the start screen offers (folders Claude Code worked in here, Claude Code
//!   found and connected, ways to reach this computer, the team, the person, whether Huddle's window can open), and,
//!   for a start's ticket, what its window led to (`done`: `{session, invitation}` or `{failed, why, stays}`).
//! - `POST /api/invited/start {folder, may, reach, person, remote?}`: the one window of the start.
//! - `GET /api/invited?session=ID`: the invitations made here into that session.
//! - `GET /api/invited/text?id=ID`: the message to send, and the line alone.
//! - `POST /api/invited/make {session, may}`: another person into a session that runs, through the window.
//! - `POST /api/invited/back {id}`: at once, no window.
//! - `POST /api/invited/read {text}`: what an invitation is, asked at the computer that made it. Nothing is used.
//! - `POST /api/invited/join {text, person}`: opens it. The page then joins the session (`POST /api/join` with `host`
//!   and `session`), after Huddle has started again when this computer was not in the team (`restart`).

use super::*;
use crate::daemon::invited::{Kind, No, Reach};

/// The longest text a person pastes to read or open an invitation (a whole message is read as well as the line).
const MAX_TEXT: usize = 8 * 1024;
/// The longest folder, name or id the routes take.
const MAX_FIELD: usize = 4096;

/// Whether `path` gives an invitation's line, which a page an agent's program opened never reads (`web.rs`).
pub(super) fn secret(path: &str) -> bool {
    path == "/api/invited/text"
}

/// Whether `path` is one of these routes.
pub(super) fn ours(path: &str) -> bool {
    path == "/api/invited" || path.starts_with("/api/invited/")
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct StartBody {
    folder: String,
    may: String,
    reach: Reach,
    person: String,
    /// The address to add as origin to a repository that has none (`invited_start`).
    remote: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct MakeBody {
    session: String,
    may: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct IdBody {
    id: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ReadBody {
    text: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct JoinBody {
    text: String,
    person: String,
}

/// A refusal of reading or opening an invitation, as the team routes say theirs: `{error, refusal: {kind}}`, with
/// `free` beside `kind` when the name is taken and another is free.
fn refused(No(kind, error, free): No) -> Response {
    let mut refusal = json!({ "kind": kind });
    if let Some(f) = free {
        refusal["free"] = json!(f);
    }
    reply_json(json!({ "error": error, "refusal": refusal }))
}

fn failed(e: anyhow::Error) -> Response {
    reply_json(json!({ "error": format!("{e:#}"), "kind": Kind::Failed }))
}

fn may_ok(may: &str) -> bool {
    may == "write" || may == "watch"
}

impl Daemon {
    pub(super) async fn web_invited_get(&self, path: &str, q: &HashMap<String, String>) -> Response {
        let arg = |k: &str| q.get(k).map(String::as_str).unwrap_or("");
        if arg("session").len() > MAX_FIELD || arg("id").len() > MAX_FIELD || arg("ticket").len() > 64 {
            return refuse(StatusCode::BAD_REQUEST);
        }
        match path {
            "/api/invited/start" => reply_json(self.invited_start_get(q.get("ticket").map(String::as_str)).await),
            "/api/invited" => match self.team_state() {
                Some(_) => reply_json(self.invited_list(arg("session"))),
                None => reply_json(json!({ "invitations": [] })),
            },
            "/api/invited/text" => self.invited_text(arg("id")).map_or_else(failed, reply_json),
            _ => refuse(StatusCode::NOT_FOUND),
        }
    }

    pub(super) async fn web_invited_post(
        self: &Arc<Self>,
        token: &str,
        conn: u64,
        path: &str,
        body: &[u8],
    ) -> Response {
        fn parse<T: serde::de::DeserializeOwned>(b: &[u8]) -> Option<T> {
            serde_json::from_slice(b).ok()
        }
        let confirm = |r: Result<ConfirmStarted>| match r {
            Ok(c) => reply_json(json!({ "confirm": c })),
            Err(e) => failed(e),
        };
        match path {
            "/api/invited/start" => {
                let Some(b) = parse::<StartBody>(body) else { return refuse(StatusCode::BAD_REQUEST) };
                if !may_ok(&b.may)
                    || b.folder.len() > MAX_FIELD
                    || b.person.len() > MAX_FIELD
                    || b.remote.as_ref().is_some_and(|r| r.len() > MAX_FIELD)
                {
                    return refuse(StatusCode::BAD_REQUEST);
                }
                if matches!(&b.reach, Reach::Relay { relay } if relay.len() > MAX_FIELD) {
                    return refuse(StatusCode::BAD_REQUEST);
                }
                confirm(self.invited_start(conn, &b.folder, &b.may, &b.reach, &b.person, b.remote.as_deref()).await)
            }
            "/api/invited/make" => {
                let Some(b) = parse::<MakeBody>(body) else { return refuse(StatusCode::BAD_REQUEST) };
                if !may_ok(&b.may) || b.session.len() > MAX_FIELD {
                    return refuse(StatusCode::BAD_REQUEST);
                }
                confirm(self.invited_make(&b.session, &b.may))
            }
            "/api/invited/back" => {
                let Some(b) = parse::<IdBody>(body) else { return refuse(StatusCode::BAD_REQUEST) };
                if b.id.len() > MAX_FIELD {
                    return refuse(StatusCode::BAD_REQUEST);
                }
                match self.invited_back(&b.id) {
                    Ok(said) => reply_json(json!({ "said": said })),
                    Err(e) => failed(e),
                }
            }
            "/api/invited/read" => {
                let Some(b) = parse::<ReadBody>(body) else { return refuse(StatusCode::BAD_REQUEST) };
                if b.text.len() > MAX_TEXT {
                    return refuse(StatusCode::BAD_REQUEST);
                }
                self.invited_read(&b.text).await.map_or_else(refused, reply_json)
            }
            "/api/invited/join" => {
                let Some(b) = parse::<JoinBody>(body) else { return refuse(StatusCode::BAD_REQUEST) };
                if b.text.len() > MAX_TEXT || b.person.len() > MAX_FIELD {
                    return refuse(StatusCode::BAD_REQUEST);
                }
                match self.invited_join(&b.text, &b.person).await {
                    Ok(mut v) => {
                        // Huddle starts again as a member: the page comes back to the next one, as after any join.
                        if v["restart"] == json!(true) {
                            v["restart"] = json!(self.web_bye(token));
                        } else {
                            v["restart"] = Value::Null;
                        }
                        reply_json(v)
                    }
                    Err(n) => refused(n),
                }
            }
            _ => refuse(StatusCode::NOT_FOUND),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    use http_body_util::BodyExt;

    const TOKEN: &str = "0123456789abcdef0123456789abcdef";

    async fn body_of(r: Response) -> Value {
        let b = r.into_body().collect().await.unwrap().to_bytes();
        serde_json::from_slice(&b).unwrap_or(Value::Null)
    }

    #[tokio::test]
    async fn each_route_takes_only_its_own_fields() {
        let d = Arc::new(crate::daemon::test_daemon(crate::config::Config::default()));
        for path in
            ["/api/invited/start", "/api/invited/make", "/api/invited/back", "/api/invited/read", "/api/invited/join"]
        {
            for body in [&br#"{"zz":1}"#[..], b"not json"] {
                let r = d.web_invited_post(TOKEN, 0, path, body).await;
                assert_eq!(r.status(), StatusCode::BAD_REQUEST, "{path}");
            }
        }
        let r = d.web_invited_post(TOKEN, 0, "/api/invited/make", br#"{"session":"s","may":"approve"}"#).await;
        assert_eq!(r.status(), StatusCode::BAD_REQUEST, "only write or watch");
        let r = d.web_invited_post(TOKEN, 0, "/api/invited/nothing", b"{}").await;
        assert_eq!(r.status(), StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn before_a_team_a_line_is_read_in_words_and_nothing_is_made() {
        let d = Arc::new(crate::daemon::test_daemon(crate::config::Config::default()));
        let v = body_of(d.web_invited_post(TOKEN, 0, "/api/invited/read", br#"{"text":"hello"}"#).await).await;
        assert_eq!(v["refusal"], json!({ "kind": "bad" }), "{v}");
        let v =
            body_of(d.web_invited_post(TOKEN, 0, "/api/invited/make", br#"{"session":"s","may":"write"}"#).await).await;
        assert!(v["error"].as_str().unwrap().contains("not in a team"), "{v}");
        let v = body_of(d.web_invited_get("/api/invited", &HashMap::new()).await).await;
        assert_eq!(v, json!({ "invitations": [] }));
    }
}
