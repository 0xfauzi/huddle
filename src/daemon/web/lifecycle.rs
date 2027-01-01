//! The page's routes for a team's life on this computer: what the page reads before there is a team, starting one,
//! reading a link without joining, joining, leaving, the team link, and four words for one person or for another
//! computer of one's own (see DESIGN.md, "The page before a team").
//!
//! Each runs the same daemon work as the command that does the same (`huddle init`, `join`, `leave`, `link`,
//! `invite`), and reads pasted text and tells refusals apart with the same code (`invite::read`, `invite::refusal`).
//! Words that let a computer in as this person add rights, so the page gets them only through Huddle's window; the
//! rest gives nobody rights over this computer, or takes them away, and happens at once. Starting, joining and leaving
//! restart the daemon: the reply carries this page's reconnect code (see "Restart" in `web`), and a restart that would
//! end a live session is refused until the page says to go ahead.

use super::*;
use crate::invite;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct StartBody {
    name: String,
    /// Default: the name Huddle would take for this person, as `huddle init` does.
    #[serde(default)]
    person: Option<String>,
    /// Which relay the team uses. Not said: refused, saying what to choose from.
    #[serde(default)]
    relay: Option<super::computer::RelayPick>,
    /// Go ahead though the restart ends live sessions.
    #[serde(default)]
    end_live: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ReadBody {
    link: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct JoinBody {
    link: String,
    #[serde(default)]
    person: Option<String>,
    /// The name this computer goes by in the team, when the person gave it another.
    #[serde(default)]
    machine: Option<String>,
    /// Leave the team this computer is in first.
    #[serde(default)]
    leave: bool,
    #[serde(default)]
    end_live: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct LeaveBody {
    /// Leave though no teammate is online to hear it.
    #[serde(default)]
    force: bool,
    #[serde(default)]
    end_live: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct LinkBody {
    /// Replace the link first: the one before stops working.
    #[serde(default)]
    new: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct BackBody {
    /// What `GET /api/people` lists it as, under `invites`.
    id: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct WordsBody {
    /// For another computer of this person's (through the window), not for someone new.
    #[serde(default)]
    me: bool,
    /// How long they work: `huddle invite`'s default and limits.
    #[serde(default)]
    hours: Option<u64>,
}

/// How long four words work unless said, as `huddle invite` has it.
const WORDS_HOURS: u64 = 24;
/// The longest a person or team name may be from the page, in bytes (a choice; a link fits in the body limit).
const MAX_NAME: usize = 200;

/// A refusal the page can act on: the daemon's words and which refusal it is.
fn refused(e: anyhow::Error, words: bool) -> Response {
    let refusal = invite::refusal(&e, words);
    reply_json(json!({ "error": format!("{e:#}"), "refusal": refusal }))
}

/// Whether Huddle's window can open on this computer now, as `huddle doctor` finds it: `{ok, why}`, `why` in plain
/// words when it cannot. Opens no window.
pub(super) fn window_state(c: &crate::proto::WindowCheck) -> Value {
    let found = c.found.as_ref().filter(|p| std::path::Path::new(p).exists());
    let why = match (&c.not_ready, found) {
        (Some(why), _) => {
            Some(format!("Huddle cannot open its window on this computer: {}.", why.trim_end_matches('.')))
        }
        (None, None) => Some(format!("Huddle cannot open its window on this computer: no {} was found.", c.helper)),
        (None, Some(_)) => None,
    };
    // In the page's words: what is wrong, never the commands that put it right in a terminal.
    json!({ "ok": why.is_none(), "why": why.map(|w| super::words::page_words(&w)) })
}

impl Daemon {
    /// `GET /api/team`: whether this computer is in a team, and who it is; before a team, the name Huddle would take.
    pub(super) fn page_team(&self) -> Value {
        let team = self.team_state().map(|t| {
            let me = self.key.public();
            let people: std::collections::BTreeSet<&str> = t.active().map(|m| m.person.as_str()).collect();
            json!({
                "name": t.shown_name(),
                "people": people.len(),
                "computers": t.active().count(),
                "relay": self.relay_shown(&t),
                "others": t.active().any(|m| m.endpoint != me),
            })
        });
        // Taken out of a team: by whom, and the session it was in then (said on the start screen, until a new team).
        let removed = if team.is_none() {
            let g = self.inner.lock().unwrap();
            g.store
                .get(super::super::teamops::REMOVED_KEY)
                .ok()
                .flatten()
                .and_then(|v| serde_json::from_str::<Value>(&v).ok())
        } else {
            None
        };
        json!({
            "team": team,
            "removed": removed,
            "me": self.person,
            "machine": self.machine,
            // In a workspace, `$USER` is the same for everyone in an image: no name is offered then, unless one was set.
            "default_name": crate::workspace::person_for_team(None).unwrap_or_default(),
            "window": window_state(&crate::daemon::confirm::window_check()),
            "version": env!("CARGO_PKG_VERSION"),
            "app": crate::setup::app_entry_installed(),
            "os": if cfg!(target_os = "macos") { "mac" } else if cfg!(windows) { "windows" } else { "linux" },
            "relay_choices": ["here", "own", "none"],
            "relay_address": self.relay_address(),
            "relay_addresses": self.relay_addresses(),
            "relay_port": self.relay_port(),
        })
    }

    /// `POST /api/team/<what>`.
    pub(super) async fn web_team(self: &Arc<Self>, token: &str, what: &str, body: &[u8]) -> Response {
        fn parse<T: serde::de::DeserializeOwned>(b: &[u8]) -> Option<T> {
            serde_json::from_slice(b).ok()
        }
        match what {
            "start" => {
                let Some(b) = parse::<StartBody>(body) else { return refuse(StatusCode::BAD_REQUEST) };
                if b.name.len() > MAX_NAME || b.person.as_ref().is_some_and(|p| p.len() > MAX_NAME) {
                    return refuse(StatusCode::BAD_REQUEST);
                }
                if let Some(r) = self.live_would_end(b.end_live) {
                    return r;
                }
                let person = match b
                    .person
                    .filter(|p| !p.trim().is_empty())
                    .map(Ok)
                    .unwrap_or_else(|| crate::workspace::person_for_team(None))
                {
                    Ok(p) => p,
                    Err(_) => return reply_json(json!({ "error": "Say who you are in the team: type your name." })),
                };
                let Some(pick) = b.relay else {
                    return reply_json(json!({ "error": super::super::teamops::CHOOSE_RELAY }));
                };
                if !pick.fits() {
                    return refuse(StatusCode::BAD_REQUEST);
                }
                let (relays, here) = pick.parts();
                match self.found_team(&b.name, &person, relays, here.as_deref(), None).await {
                    Ok(t) => reply_json(json!({
                        "team": crate::team::shown_name(&t.name),
                        "person": t.person,
                        "machine": t.machine,
                        "restart": self.web_bye(token),
                    })),
                    Err(e) => refused(e, false),
                }
            }
            "read" => {
                let Some(b) = parse::<ReadBody>(body) else { return refuse(StatusCode::BAD_REQUEST) };
                let mut v = match invite::read(&b.link) {
                    Ok(invite::Invitation::Link(t)) => invite::link_holds(&t),
                    Ok(invite::Invitation::Words(_)) => json!({ "kind": "words" }),
                    // Read at the computer that made it (`POST /api/invited/read`).
                    Ok(invite::Invitation::Line(_)) => json!({ "kind": "invitation" }),
                    Err(e) => return refused(e, false),
                };
                // What joining would leave: the team this computer is in, if anyone else is in it.
                v["here"] = self.page_team()["team"].clone();
                reply_json(v)
            }
            // Four words, read at the computer that made them: the team, and whose own computers they are for. A team
            // link, for how many joined before.
            "peek" => {
                let Some(b) = parse::<ReadBody>(body) else { return refuse(StatusCode::BAD_REQUEST) };
                match self.peek_words(&b.link).await {
                    Ok(p) => {
                        reply_json(json!({ "team": p.team, "person": p.person, "rank": p.rank, "people": p.people }))
                    }
                    Err(e) => reply_json(
                        json!({ "error": format!("{e:#}"), "refusal": invite::refusal(&e, !crate::team::Ticket::is_ticket(b.link.trim())) }),
                    ),
                }
            }
            "join" => {
                let Some(b) = parse::<JoinBody>(body) else { return refuse(StatusCode::BAD_REQUEST) };
                if b.person.as_ref().is_some_and(|p| p.len() > MAX_NAME)
                    || b.machine.as_ref().is_some_and(|m| m.len() > MAX_NAME)
                {
                    return refuse(StatusCode::BAD_REQUEST);
                }
                let words = match invite::read(&b.link) {
                    Ok(i) => matches!(i, invite::Invitation::Words(_)),
                    Err(e) => return refused(e, false),
                };
                if let Some(r) = self.live_would_end(b.end_live) {
                    return r;
                }
                let person = match b
                    .person
                    .filter(|p| !p.trim().is_empty())
                    .map(Ok)
                    .unwrap_or_else(|| crate::workspace::person_for_team(None))
                {
                    Ok(p) => p,
                    Err(_) => return reply_json(json!({ "error": "Say who you are in the team: type your name." })),
                };
                let left = if b.leave && self.team_state().is_some() {
                    match self.leave_now(false).await {
                        Ok(said) => Some(said),
                        Err(e) => return said_no(e),
                    }
                } else {
                    None
                };
                match self.join_team(&b.link, &person, b.machine.as_deref(), None).await {
                    Ok(t) => reply_json(json!({
                        "team": crate::team::shown_name(&t.name),
                        "person": t.person,
                        "machine": t.machine,
                        "left": left,
                        "restart": self.web_bye(token),
                    })),
                    Err(e) => {
                        let mut r = json!({ "error": format!("{e:#}"), "refusal": invite::refusal(&e, words) });
                        // Out of the team it was in, and in none: Huddle restarts as a computer in no team.
                        if let Some(said) = left {
                            self.restart_soon();
                            r["left"] = json!(said);
                            r["restart"] = json!(self.web_bye(token));
                        }
                        reply_json(r)
                    }
                }
            }
            "leave" => {
                let Some(b) = parse::<LeaveBody>(body) else { return refuse(StatusCode::BAD_REQUEST) };
                if let Some(r) = self.live_would_end(b.end_live) {
                    return r;
                }
                match self.leave(b.force).await {
                    Ok(said) => reply_json(json!({ "said": said, "restart": self.web_bye(token) })),
                    Err(e) => said_no(e),
                }
            }
            "link" => {
                let Some(b) = parse::<LinkBody>(body) else { return refuse(StatusCode::BAD_REQUEST) };
                match self.link(b.new).await {
                    Ok(l) => reply_json(json!({
                        "team": crate::team::shown_name(&l.team),
                        "link": l.url,
                        "line": crate::invite_line(&l.url),
                    })),
                    Err(e) => said_no(e),
                }
            }
            "words" => {
                let Some(b) = parse::<WordsBody>(body) else { return refuse(StatusCode::BAD_REQUEST) };
                let hours = b.hours.unwrap_or(WORDS_HOURS).clamp(1, 24 * 30);
                if b.me {
                    return match self.words_for_me_window(hours) {
                        Ok(c) => reply_json(json!({ "confirm": c })),
                        Err(e) => said_no(e),
                    };
                }
                match self.invite(false, hours).await {
                    // A team with its own relay gets the long form only (see `invite`).
                    Ok(i) => reply_json(json!({
                        "kind": if i.code == i.ticket { "link" } else { "words" },
                        // what `GET /api/people` names as the invite a computer came in with, once they are used
                        "id": (i.code != i.ticket)
                            .then(|| self.invite_id(&crate::team::hash(&crate::invite::secret(&i.code)))),
                        "words": i.code,
                        "link": i.ticket,
                        "hours": i.hours,
                    })),
                    Err(e) => said_no(e),
                }
            }
            // An invitation nobody has used, taken back: at once, no window.
            "back" => {
                let Some(b) = parse::<BackBody>(body) else { return refuse(StatusCode::BAD_REQUEST) };
                match self.take_back_invite(&b.id) {
                    Ok(said) => reply_json(json!({ "said": said })),
                    Err(e) => said_no(e),
                }
            }
            _ => refuse(StatusCode::NOT_FOUND),
        }
    }

    /// A restart the page asked for would end live sessions, and the page did not say to go ahead: the refusal that
    /// names them.
    pub(in crate::daemon) fn live_would_end(&self, anyway: bool) -> Option<Response> {
        let ends = self.restart_ends();
        (!ends.is_empty() && !anyway).then(|| {
            reply_json(json!({
                "error": format!("Huddle restarts for this, which ends: {}.", ends.join(", ")),
                "live": ends,
            }))
        })
    }

    /// Four words that let another computer join as this person: they add a computer that counts as this person's, so
    /// the page gets them only once the person confirms in Huddle's window. The window says all they do.
    fn words_for_me_window(self: &Arc<Self>, hours: u64) -> Result<ConfirmStarted> {
        let team = self.team_state().ok_or_else(|| anyhow!("This computer is in no team yet."))?;
        // four words only where the local network finds this computer (`invite`): elsewhere the long form
        let own_relay = !self.cfg().lan();
        let what = if own_relay { "a one-time link" } else { "four words" };
        let them = if own_relay { "it" } else { "them" };
        let reach = if own_relay { String::new() } else { format!(", while {} is online", self.machine) };
        let text = super::super::confirm::ConfirmText {
            action: format!("Let another computer join {} as {}", team.shown_name(), self.person),
            body: format!(
                "This makes {what} for another computer of yours. A computer that uses {them} within {hours} {}{reach} \
                 joins the team {} as {}, and counts as {}'s computer in each project {} is in. {} once.",
                if hours == 1 { "hour" } else { "hours" },
                team.shown_name(),
                self.person,
                self.person,
                self.person,
                if own_relay { "It works" } else { "They work" },
            ),
            // asked on the page: the code to type stands there, not in a terminal
            command: super::super::confirm::ON_THE_PAGE.into(),
        };
        self.begin_confirm_async(
            text,
            Box::new(move |d| {
                Box::pin(async move {
                    let i = d.invite(true, hours).await?;
                    Ok(me_words_said(&i))
                })
            }),
        )
    }
}

/// What the page is told of words made for another computer of this person's (team.js reads the words from it).
pub(in crate::daemon) fn me_words_said(i: &crate::proto::InviteInfo) -> String {
    if i.code == i.ticket {
        format!("A one-time link for another computer of yours: {}. It works once, within {} hours.", i.code, i.hours)
    } else {
        format!(
            "Four words for another computer of yours: {}. They work once, within {} hours, while this computer is \
             online.",
            i.code, i.hours
        )
    }
}
