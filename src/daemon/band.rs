//! The Claude Code add-on's routes on the local programs' socket (`together_sock`; docs/claude-code-addon.md): the band
//! it draws above the prompt, and what its keys, commands and `>` prompts ask for.
//!
//! - `GET /band?follow=1&session=CLAUDE_SESSION_ID&addon=VERSION`: newline-separated JSON, held open: the band at once,
//!   then again each time it changes (this daemon looks for a change when the strip or a joined session changes, and
//!   once a second; the add-on itself never asks again), and `{"k":"ping"}` every 15 s. While it is open, the Claude
//!   Code session it names is shared in place: teammates who may watch it can join it, and their suggestions wait in
//!   its band.
//! - `POST /band/cmd` `{cmd, args, session}`: a command typed in Claude Code (`/knock alice ...`), a `>` prompt
//!   (`cmd` ">"), or a key of the band. The answer: `{ok, words}` and perhaps `fill` (text for the prompt box),
//!   `submit` (a prompt to send), `pane` ("open").
//!
//! A command or key is taken only from the person: the process on the other end of the socket, and every process it
//! was started from, carry no agent's markers (`together::agent_ancestor`, from the kernel's peer credentials). A
//! model's Bash tool that reaches this socket is refused, and so is the add-on's own `$.process.run`.

// The local programs' socket is Unix-only: on Windows this is built and tested but never served.
#![cfg_attr(not(unix), allow(dead_code))]

use super::{Daemon, log, together};
use crate::joined::Role;
use crate::together::Act;
use http_body_util::{BodyExt, Full, Limited, StreamBody, combinators::UnsyncBoxBody};
use hyper::{
    Method, StatusCode,
    body::{Bytes, Frame, Incoming},
    header::{self, HeaderValue},
};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    convert::Infallible,
    sync::{
        Arc,
        atomic::{AtomicU64, AtomicUsize, Ordering},
    },
    time::Duration,
};
use tokio::sync::mpsc;

type Body = UnsyncBoxBody<Bytes, Infallible>;
type Response = hyper::Response<Body>;

/// Bands followed at once, at most (one per Claude Code session; a choice).
const MAX_BANDS: usize = 8;
static BANDS: AtomicUsize = AtomicUsize::new(0);
/// The connections a band stands for in joined sessions (hosting, joining): far above the daemon's own numbers.
static NEXT_CONN: AtomicU64 = AtomicU64::new(1 << 62);

/// The add-on Huddle carries now: what setup writes, and what a running add-on is compared with.
pub(crate) fn addon_version() -> String {
    crate::setup::claude_addon::version()
}

fn reply(status: StatusCode, v: &Value) -> Response {
    let mut body = serde_json::to_vec(v).expect("json");
    body.push(b'\n');
    let mut r = hyper::Response::new(Full::new(Bytes::from(body)).map_err(|e: Infallible| match e {}).boxed_unsync());
    *r.status_mut() = status;
    r.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static("application/json"));
    r
}

fn said(words: impl Into<String>) -> Value {
    json!({ "ok": true, "words": words.into() })
}

fn no(words: impl Into<String>) -> Value {
    json!({ "ok": false, "words": words.into() })
}

#[derive(Deserialize)]
struct Cmd {
    cmd: String,
    #[serde(default)]
    args: String,
    #[serde(default)]
    session: String,
}

/// `a`, `a and b`, `a, b and c`.
fn and_list(names: &[String]) -> String {
    match names {
        [] => String::new(),
        [a] => a.clone(),
        [a @ .., b] => format!("{} and {b}", a.join(", ")),
    }
}

fn strs(v: &Value) -> Vec<String> {
    v.as_array().map(|a| a.iter().filter_map(|x| x.as_str().map(str::to_string)).collect()).unwrap_or_default()
}

fn query(q: Option<&str>, name: &str) -> Option<String> {
    q?.split('&').find_map(|p| {
        let (k, v) = p.split_once('=')?;
        (k == name).then(|| v.replace("%2F", "/").replace("%3A", ":").replace("%20", " "))
    })
}

/// A key of the band: what it shows and what it asks Huddle for.
fn key(k: &str, label: &str, cmd: &str, args: &str) -> Value {
    json!({ "key": k, "label": label, "path": "/band/cmd", "body": { "cmd": cmd, "args": args } })
}

impl Daemon {
    /// The routes under `/band`, from `together_request`.
    pub(super) async fn band_request(self: &Arc<Self>, req: hyper::Request<Incoming>, pid: Option<i32>) -> Response {
        let path = req.uri().path().to_string();
        let q = req.uri().query().map(str::to_string);
        match (req.method().clone(), path.as_str()) {
            (Method::GET, "/band") => {
                let sid = query(q.as_deref(), "session").unwrap_or_default();
                let addon = query(q.as_deref(), "addon").unwrap_or_default();
                if q.as_deref().is_some_and(|q| q.split('&').any(|p| p == "follow=1")) {
                    self.band_stream(sid, addon)
                } else {
                    let me = self.band_session(&sid);
                    reply(StatusCode::OK, &self.band_view(me.as_ref(), &addon))
                }
            }
            (Method::POST, "/band/cmd") => {
                let body = match Limited::new(req.into_body(), crate::together::MAX_ACT_BODY).collect().await {
                    Ok(b) => b.to_bytes(),
                    Err(_) => return reply(StatusCode::PAYLOAD_TOO_LARGE, &no("That is too long for Huddle to take.")),
                };
                let c: Cmd = match serde_json::from_slice(&body) {
                    Ok(c) => c,
                    Err(e) => return reply(StatusCode::BAD_REQUEST, &no(format!("Huddle cannot read this: {e}"))),
                };
                if let Some(why) = together::agent_ancestor(pid) {
                    log(&format!("the add-on's socket refused a {} from a program an agent started: {why}", c.cmd));
                    return reply(
                        StatusCode::OK,
                        &no("Huddle takes this only from your own keys, not from a program an agent started."),
                    );
                }
                reply(StatusCode::OK, &self.band_cmd(c).await)
            }
            _ => reply(StatusCode::NOT_FOUND, &no("No such route.")),
        }
    }

    /// The Claude Code session `sid` as Huddle knows it: its activity id and label.
    fn band_session(&self, sid: &str) -> Option<(String, String)> {
        if sid.is_empty() {
            return None;
        }
        let key = format!("{}:{sid}", crate::agent::CLAUDE_CODE);
        let g = self.inner.lock().unwrap();
        let l = g.live.get(&key)?;
        let id = g.store.activity_session_of(&key).ok().flatten()?;
        let label = g
            .store
            .activity_session_key(&id)
            .ok()
            .flatten()
            .map(|(_, l)| l)
            .filter(|l| !l.is_empty())
            .unwrap_or_else(|| l.name.clone());
        Some((id, label))
    }

    fn band_stream(self: &Arc<Self>, sid: String, addon: String) -> Response {
        if BANDS.fetch_add(1, Ordering::SeqCst) >= MAX_BANDS {
            BANDS.fetch_sub(1, Ordering::SeqCst);
            return reply(StatusCode::TOO_MANY_REQUESTS, &no(format!("At most {MAX_BANDS} bands at once.")));
        }
        let (tx, rx) = mpsc::channel::<Bytes>(16);
        let d = self.clone();
        let conn = NEXT_CONN.fetch_add(1, Ordering::SeqCst);
        tokio::spawn(async move {
            d.band_feed(&tx, &sid, &addon, conn).await;
            // The band is gone (Claude Code ended, or the add-on reloaded): so is sharing it in place, and a join it made.
            d.joined_conn_closed(conn);
            BANDS.fetch_sub(1, Ordering::SeqCst);
        });
        let stream = futures_lite::stream::unfold(rx, |mut rx| async move {
            rx.recv().await.map(|b| (Ok::<_, Infallible>(Frame::data(b)), rx))
        });
        let mut r = hyper::Response::new(StreamBody::new(stream).boxed_unsync());
        r.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static("application/x-ndjson"));
        r
    }

    async fn band_feed(self: &Arc<Self>, tx: &mpsc::Sender<Bytes>, sid: &str, addon: &str, conn: u64) {
        let mut said_hash: Option<blake3::Hash> = None;
        let mut ping = tokio::time::Instant::now();
        let mut hosting: Option<String> = None;
        let mut joining_tried: Option<String> = None;
        loop {
            let woke = self.together_changed.notified();
            tokio::pin!(woke);
            woke.as_mut().enable();
            let joined = self.joined_changed.notified();
            tokio::pin!(joined);
            joined.as_mut().enable();
            // The session shows up in Huddle with its first hook, a moment after Claude Code starts: share it from then.
            let me = self.band_session(sid);
            if let Some((id, label)) = &me
                && hosting.as_deref() != Some(id)
            {
                match self.host(conn, id) {
                    Ok(_) => {
                        log(&format!(
                            "{label} can be joined in place, by whoever may watch it, while Claude Code runs with the add-on"
                        ));
                        hosting = Some(id.clone());
                    }
                    Err(e) => log(&format!("could not share {label} in place: {e:#}")),
                }
            }
            // Looking at a teammate's session that is shared with you: join it, so `>` suggestions can go to it.
            if let Some(l) = self.band_looking()
                && l.2 == "in"
                && self.guest_in().as_deref() != Some(l.0.as_str())
                && joining_tried.as_deref() != Some(l.0.as_str())
            {
                joining_tried = Some(l.0.clone());
                let (d, conn, host, session) = (self.clone(), conn, l.1.clone(), l.0.clone());
                tokio::spawn(async move {
                    if let Err(e) = d.join_session(conn, &host, &session).await {
                        log(&format!("the band could not join {host}'s session: {e:#}"));
                    }
                    d.together_changed.notify_waiters();
                });
            }
            let v = self.band_view(me.as_ref(), addon);
            let h = blake3::hash(&serde_json::to_vec(&v).unwrap_or_default());
            if said_hash != Some(h) {
                said_hash = Some(h);
                let mut line = serde_json::to_vec(&v).expect("json");
                line.push(b'\n');
                if tx.send(Bytes::from(line)).await.is_err() {
                    return;
                }
                let s = self.together_strip();
                self.together_shown(&together::waits_in(&s));
            }
            if ping.elapsed() >= Duration::from_secs(15) {
                ping = tokio::time::Instant::now();
                if tx.send(Bytes::from_static(b"{\"k\":\"ping\"}\n")).await.is_err() {
                    return;
                }
            }
            if tx.is_closed() {
                return;
            }
            tokio::select! {
                _ = woke => {}
                _ = joined => {}
                _ = tokio::time::sleep(Duration::from_secs(1)) => {}
            }
        }
    }

    /// The session this person looks at, from the strip: (session, host, state, label).
    fn band_looking(&self) -> Option<(String, String, String, String)> {
        let s = self.together_strip();
        s["sessions"].as_array()?.iter().find(|x| x["mine"] == false).map(|x| {
            (
                x["session"].as_str().unwrap_or_default().to_string(),
                x["host"].as_str().unwrap_or_default().to_string(),
                x["state"].as_str().unwrap_or_default().to_string(),
                x["label"].as_str().unwrap_or_default().to_string(),
            )
        })
    }

    /// Suggestions from guests waiting in the session `id` hosted here: (code, who, text).
    fn band_waiting(&self, id: &str) -> Vec<(String, String, String)> {
        let st = self.joined.lock().unwrap();
        st.hosted
            .get(id)
            .map(|h| {
                h.waiting
                    .iter()
                    .filter(|p| p.signed.body.role == Role::Suggest)
                    .map(|p| (p.code.clone(), p.signed.body.guest.clone(), p.text.clone()))
                    .collect()
            })
            .unwrap_or_default()
    }

    /// What the band shows now: three lines at most, up to three keys, and what the add-on needs to know.
    pub(super) fn band_view(&self, me: Option<&(String, String)>, addon: &str) -> Value {
        let s = self.together_strip();
        let mut l1 = String::new();
        let mut l2 = String::new();
        let mut l3 = String::new();
        let mut keys: Vec<Value> = Vec::new();
        let mut writes_to: Option<String> = None;
        let sessions = s["sessions"].as_array().cloned().unwrap_or_default();
        let looking = sessions.iter().find(|x| x["mine"] == false).cloned();
        let mine = me.and_then(|(id, _)| sessions.iter().find(|x| x["mine"] == true && x["session"] == *id.as_str()));

        // Line 1: who is here, who writes, who drives.
        if let Some(l) = &looking {
            let label = l["label"].as_str().unwrap_or_default();
            let host = l["host"].as_str().unwrap_or_default();
            l1 = match l["state"].as_str() {
                Some("in") => {
                    let drives = l["drives"].as_str().unwrap_or(host);
                    let mut parts = vec![format!("You look at {label}"), format!("{drives} drives")];
                    let w: Vec<String> = strs(&l["writing"]).into_iter().filter(|w| *w != self.person).collect();
                    if !w.is_empty() {
                        parts.push(format!("{} {} writing", and_list(&w), if w.len() == 1 { "is" } else { "are" }));
                    }
                    parts.join(" · ")
                }
                Some("refused") => {
                    format!("You cannot look at {label}: {}", l["why"].as_str().unwrap_or("its host's Huddle said no"))
                }
                _ => format!("You look at {label} as soon as {host}'s computer answers."),
            };
        } else if let Some(m) = mine {
            let label = m["label"].as_str().unwrap_or_default();
            // Who looks: those who follow from a terminal, and those who joined from their page.
            let mut follows = strs(&m["follows"]);
            if let Some(h) = m["session"].as_str().and_then(|id| {
                self.joined
                    .lock()
                    .unwrap()
                    .hosted
                    .get(id)
                    .map(|h| h.guests.values().map(|g| g.person.clone()).collect::<Vec<_>>())
            }) {
                follows.extend(h);
            }
            follows.sort();
            follows.dedup();
            let writing: Vec<String> = strs(&m["writing"]).into_iter().filter(|w| *w != self.person).collect();
            let mut parts = Vec::new();
            if !follows.is_empty() {
                parts.push(format!(
                    "{} {} looking at {label}",
                    and_list(&follows),
                    if follows.len() == 1 { "is" } else { "are" }
                ));
                writes_to = me.map(|m| m.0.clone());
            }
            if !writing.is_empty() {
                parts.push(format!(
                    "{} {} writing for {label}",
                    and_list(&writing),
                    if writing.len() == 1 { "is" } else { "are" }
                ));
            }
            if let Some(d) = m["drives"].as_str().filter(|d| *d != self.person) {
                parts.push(format!("{d} drives"));
            }
            l1 = parts.join(" · ");
        }
        // In a teammate's session from the page (not a look from this terminal): whose it is and who drives, as drawn.
        if l1.is_empty() {
            let joined =
                self.joined.lock().unwrap().as_guest.as_ref().and_then(|g| g.view.clone()).filter(|v| v.joined);
            if let Some(v) = joined {
                l1 = match v.driver.as_deref() {
                    Some(d) if d == self.person => format!("You drive {}", v.label),
                    Some(d) => format!("You follow {} · {d} drives", v.label),
                    None => format!("You follow {} · {} drives", v.label, v.host),
                };
            }
        }
        if l1.is_empty() {
            let online: Vec<String> = s["people"]
                .as_array()
                .map(|p| {
                    p.iter()
                        .filter(|x| x["online"] == true)
                        .filter_map(|x| x["name"].as_str().map(str::to_string))
                        .collect()
                })
                .unwrap_or_default();
            if s["people"].as_array().is_some_and(|p| !p.is_empty()) {
                l1 = if online.is_empty() {
                    "huddle · nobody else on the team is online".into()
                } else {
                    format!("huddle · {} online", and_list(&online))
                };
            }
        }

        // Line 2: the one thing that waits for you, with its keys.
        let suggestions = me.map(|(id, _)| self.band_waiting(id)).unwrap_or_default();
        let waits = s["waits"].as_array().cloned().unwrap_or_default();
        let mut more = 0;
        // Points (point.rs): in the session this person looks at, else the one shared in place here.
        let point_session = looking
            .as_ref()
            .filter(|l| l["state"] == "in")
            .and_then(|l| l["session"].as_str().map(str::to_string))
            .or_else(|| me.map(|m| m.0.clone()));
        let (their_point, my_point) = point_session.as_deref().map(|ps| self.point_band(ps)).unwrap_or_default();
        if let Some((code, who, text)) = suggestions.first() {
            l2 = format!("{who} suggests: {}", crate::together::plain(text, 300));
            keys.push(key("1", "put in my prompt", "take", code));
            keys.push(key("2", "send as written", "send", code));
            keys.push(key("3", "not now", "aside", code));
            more = suggestions.len() - 1 + waits.len();
        } else if let Some(p) = &their_point {
            l2 = p.head.clone();
            l3 = p.code.clone();
            keys.push(key("1", "put in my prompt", "point-key", &format!("take {}", p.id)));
            keys.push(key("2", "open on the page", "point-key", &format!("open {}", p.id)));
            more = waits.len();
        } else if let Some(w) = waits.first() {
            l2 = w["line"].as_str().unwrap_or_default().to_string();
            let id = w["id"].as_str().unwrap_or_default();
            for k in w["keys"].as_array().into_iter().flatten() {
                let (Some(n), Some(label), Some(answer)) =
                    (k["key"].as_str(), k["label"].as_str(), k["answer"].as_str())
                else {
                    continue;
                };
                keys.push(key(n, label, "key", &format!("{id} {answer}")));
            }
            more = waits.len() - 1;
        } else if let Some((who, words, count, answers)) = self.band_mail() {
            // A message a teammate wrote to this person (never one to an agent): its first words, answered in a word.
            l2 = if answers { format!("{who} answers you: {words}") } else { format!("{who} writes: {words}") };
            for (n, label) in [("1", "yes"), ("2", "later"), ("3", "no")] {
                keys.push(key(n, label, "reply", &format!("{who} {label}")));
            }
            more = count - 1;
        }
        // My own suggestion's ending, while I look at a session.
        let mine_said = looking.as_ref().and_then(|l| {
            let session = l["session"].as_str()?;
            let r = self.guest_mine(session).into_iter().rfind(|r| r.kind == "receipt" || r.kind == "suggestion")?;
            let fresh = crate::util::now_ms() - r.at < 10 * 60_000;
            fresh.then(|| suggestion_ending(&r, l["host"].as_str().unwrap_or("the host")))
        });

        // Line 3: what is under way: the knocks you sent, your suggestion, the mark you show, an old Huddle.
        let asked = s["asked"].as_array().and_then(|a| a.first()).and_then(|a| a["line"].as_str()).map(str::to_string);
        let writing = s["writing"]["line"].as_str().map(str::to_string);
        let notes = strs(&s["notes"]);
        let same = |a: &str, b: &str| a.trim_end_matches('.') == b.trim_end_matches('.');
        for cand in [my_point, mine_said, asked, writing, notes.first().cloned()].into_iter().flatten() {
            if same(&cand, &l1) || same(&cand, &l2) {
                continue;
            }
            if l2.is_empty() {
                l2 = cand;
            } else if l3.is_empty() {
                l3 = cand;
            }
        }
        if more > 0 {
            l3 = format!("{more} more {} for you: /answer shows them.", if more == 1 { "waits" } else { "wait" });
        }
        if !addon.is_empty() && addon != addon_version() {
            l3 = "Huddle was updated: type /reload-plugins, or start Claude Code again.".into();
        }
        let pane = looking.as_ref().filter(|l| l["state"] == "in").map(|l| self.band_pane(l));
        json!({
            "k": "band",
            "lines": [l1, l2, l3],
            "keys": keys,
            "session": me.map(|m| m.0.clone()),
            "looking": looking.as_ref().map(|l| json!({ "session": l["session"], "label": l["label"], "host": l["host"] })),
            "writes_to": writes_to,
            "version": addon_version(),
            "pane": pane,
        })
    }

    /// The pane: the session you look at, who is in it, and what you suggested.
    fn band_pane(&self, l: &Value) -> Value {
        let label = l["label"].as_str().unwrap_or_default();
        let host = l["host"].as_str().unwrap_or_default();
        let drives = l["drives"].as_str().unwrap_or(host);
        let mut rows = Vec::new();
        let follows: Vec<String> = strs(&l["follows"]).into_iter().filter(|f| *f != self.person).collect();
        if !follows.is_empty() {
            rows.push(json!({ "who": "", "text": format!("Also looking: {}", and_list(&follows)), "dim": true }));
        }
        let session = l["session"].as_str().unwrap_or_default();
        if self.guest_in().as_deref() == Some(session) {
            rows.push(
                json!({ "who": "", "text": "A prompt that starts with > goes to it as a suggestion.", "dim": true }),
            );
        } else {
            rows.push(json!({ "who": "", "text": format!("Joining {label}..."), "dim": true }));
        }
        for r in self.guest_mine(session).into_iter().rev().take(6).collect::<Vec<_>>().into_iter().rev() {
            match r.kind.as_str() {
                "suggestion" => rows.push(json!({ "who": "you", "text": r.text.unwrap_or_default() })),
                "receipt" => rows.push(json!({ "who": "", "text": suggestion_ending(&r, host), "dim": true })),
                _ => {}
            }
        }
        rows.push(
            json!({ "who": "", "text": format!("Claude's steps and words: on Huddle's page, {label}."), "dim": true }),
        );
        json!({ "title": format!("{label} · {host}'s Claude Code · {drives} drives"), "rows": rows })
    }

    async fn band_cmd(self: &Arc<Self>, c: Cmd) -> Value {
        let args = c.args.trim();
        // Claude Code tells Huddle of a new session as it starts: a command typed at once may come a moment before.
        let mut me = self.band_session(&c.session);
        for _ in 0..15 {
            if me.is_some() || c.session.is_empty() {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(200)).await;
            me = self.band_session(&c.session);
        }
        let (word, rest) = args.split_once(char::is_whitespace).map_or((args, ""), |(a, b)| (a, b.trim()));
        let act = |v: Value| -> Option<Act> { serde_json::from_value(v).ok() };
        let run = |a: Option<Act>| async move {
            match a {
                Some(a) => self.together_act(a, Ok(())).await,
                None => no("Huddle cannot read that."),
            }
        };
        match c.cmd.as_str() {
            "knock" => {
                if args.is_empty() {
                    return no("Whom? /knock NAME what it is about");
                }
                match word {
                    "withdraw" => match self.band_last_asked() {
                        Some(id) => run(act(json!({ "act": "withdraw", "id": id }))).await,
                        None => no("No knock of yours waits."),
                    },
                    "instead" if !rest.is_empty() => match self.band_last_asked() {
                        Some(id) => run(act(json!({ "act": "instead", "id": id, "to": rest }))).await,
                        None => no("No knock of yours waits."),
                    },
                    _ => {
                        let Some((id, _)) = &me else {
                            return no("Huddle does not see this session yet: send it a first prompt, then knock.");
                        };
                        run(act(json!({ "act": "knock", "to": word, "session": id, "words": rest }))).await
                    }
                }
            }
            "look" => {
                if args.is_empty() || word == "stop" {
                    let mut a = run(act(json!({ "act": "stop_looking" }))).await;
                    a["pane"] = json!("close");
                    return a;
                }
                let mut a = run(act(json!({ "act": "look", "host": word, "words": rest }))).await;
                if a["ok"] == true {
                    a["pane"] = json!("open");
                }
                a
            }
            "answer" => self.band_answer(me.as_ref(), args).await,
            "key" => {
                let (id, answer) = args.split_once(' ').unwrap_or((args, ""));
                let mut a = run(act(json!({ "act": "answer", "id": id, "answer": answer }))).await;
                if a["ok"] == true && answer == "look" {
                    a["pane"] = json!("open");
                }
                a
            }
            "tell" => {
                if word.is_empty() || rest.is_empty() {
                    return no("/tell NAME words: a message to a teammate, never to their agent.");
                }
                let to = crate::util::slug(word);
                if self.together_strip()["people"]
                    .as_array()
                    .is_none_or(|p| !p.iter().any(|x| x["name"] == to.as_str()))
                {
                    return no(format!("Nobody called {to} is in the team."));
                }
                let from = self.terminal().await;
                let body = crate::together::plain(rest, 4000);
                match self.send_idempotent(from, &to, &body, None, true, false, None, Vec::new(), None).await {
                    Ok(r) => {
                        let note = r.recipients.first().map(|x| x.note.clone()).unwrap_or_default();
                        said(if note.is_empty() { format!("Sent to {to}.") } else { format!("Sent to {to}: {note}") })
                    }
                    Err(e) => no(format!("Not sent: {e:#}")),
                }
            }
            "reply" => match self.answer_waiting(args.split_whitespace().map(str::to_string).collect()).await {
                Ok(w) => said(w),
                Err(e) => no(format!("{e:#}")),
            },
            "quiet" => run(act(json!({ "act": "quiet", "on": word != "off" }))).await,
            "huddle" => self.band_huddle(me.as_ref(), word, rest).await,
            ">" => self.band_suggest(args),
            "take" | "send" | "aside" => self.band_suggestion(me.as_ref(), &c.cmd, args, ""),
            "point" => self.band_point(me.as_ref(), word, rest).await,
            "point-key" => self.band_point_key(me.as_ref(), word, rest),
            "drive" | "back" | "why" | "decide" | "record" => self.band_more(me.as_ref(), &c.cmd, args).await,
            "together" => no(
                "/together comes with a later Huddle: this one cannot do it yet. On the page, Show the words does it.",
            ),
            other => no(format!("Huddle knows no /{other}.")),
        }
    }

    /// The session `/point` is about: the one this person looks at, else this Claude Code session shared in place.
    fn band_point_session(&self, me: Option<&(String, String)>) -> Option<String> {
        self.band_looking().filter(|l| l.2 == "in").map(|l| l.0).or_else(|| me.map(|m| m.0.clone()))
    }

    /// `/point FILE:LINE words`, `/point back` (take it back), `/point` (what it does).
    async fn band_point(self: &Arc<Self>, me: Option<&(String, String)>, word: &str, rest: &str) -> Value {
        let session = self.band_point_session(me).unwrap_or_default();
        match word {
            "" => {
                return no("/point FILE:LINE why: your teammates in the session see the line and your words, until \
                           the next turn ends. /point back takes it back.");
            }
            "back" | "stop" | "off" => {
                return self.together_act(Act::Unpoint { session }, Ok(())).await;
            }
            "step" => {
                return no("Pointing at a step comes with a later Huddle: point at a line, as /point retry.py:11 why.");
            }
            _ => {}
        }
        let Some((file, line)) = word.rsplit_once(':').and_then(|(f, l)| Some((f, l.parse::<u32>().ok()?))) else {
            return no("Say which line: a file and its line, as /point retry.py:11 why.");
        };
        if file.is_empty() || line == 0 {
            return no("Say which line: a file and its line, as /point retry.py:11 why.");
        }
        let a = Act::Point {
            session,
            place: "file".into(),
            file: file.into(),
            line,
            text: String::new(),
            turn: 0,
            words: rest.into(),
        };
        self.together_act(a, Ok(())).await
    }

    /// The band's keys for a teammate's point: `take ID` (its line into the prompt box: nothing is sent) or `open ID`
    /// (Huddle's page, on the session).
    fn band_point_key(self: &Arc<Self>, me: Option<&(String, String)>, what: &str, id: &str) -> Value {
        let Some(session) = self.band_point_session(me) else {
            return no("That point is gone.");
        };
        let (theirs, _) = self.point_band(&session);
        let Some(p) = theirs.filter(|p| p.id == id) else {
            return no("That point has faded.");
        };
        match what {
            "take" => {
                json!({ "ok": true, "words": "In your prompt: nothing is sent until you send it.", "fill": p.lead })
            }
            "open" => {
                let d = self.clone();
                let go = format!("session:{session}");
                tokio::spawn(async move { d.page_open_pressed(&go).await });
                said("Huddle's page opens on the session.")
            }
            _ => no("Huddle cannot read that."),
        }
    }

    /// The newest message a teammate wrote to this person that still waits (`statusline::waiting_rows`, which only
    /// reads): who, its first words, how many wait, and whether it answers something this person wrote.
    fn band_mail(&self) -> Option<(String, String, usize, bool)> {
        let rows = {
            let g = self.inner.lock().unwrap();
            self.waiting_rows(&g.store)
        };
        let m = rows.last()?;
        let who = crate::render::without_machine(&m.from).split('/').next().unwrap_or_default().to_string();
        let words = crate::together::plain(&crate::doing::unframed(&m.body), 160);
        Some((crate::together::plain(&who, 40), words, rows.len(), m.reply_to.is_some()))
    }

    fn band_last_asked(&self) -> Option<String> {
        let s = self.together_strip();
        s["asked"]
            .as_array()?
            .iter()
            .find(|a| strs(&a["can"]).iter().any(|c| c == "withdraw"))
            .and_then(|a| a["id"].as_str().map(str::to_string))
    }

    /// `/answer`: to the suggestion that waits in your session (words for its author), or to the knock that waits for
    /// you (look, later, not now, on my way).
    async fn band_answer(self: &Arc<Self>, me: Option<&(String, String)>, args: &str) -> Value {
        if let Some((id, _)) = me
            && let Some((code, _, _)) = self.band_waiting(id).first()
            && !args.is_empty()
        {
            return self.band_suggestion(me, "answer", code, args);
        }
        let s = self.together_strip();
        let waits = s["waits"].as_array().cloned().unwrap_or_default();
        // An agent's question to a person (askperson.rs): answered in words, or let go.
        if let Some(v) = waits.first().and_then(|w| {
            self.ask_band_answer(w, args)
                .or_else(|| self.fine_band_answer(w, args))
                .or_else(|| self.offer_band_answer(w, args))
        }) {
            return v;
        }
        let Some(w) = waits.first() else {
            // No knock waits: the words answer the newest message a teammate wrote to you.
            if args.is_empty() {
                return match self.band_mail() {
                    Some((who, words, _, _)) => {
                        said(format!("{who} writes: {words}  (/answer yes, later, no, or your words)"))
                    }
                    None => no("Nothing waits for you."),
                };
            }
            return match self.answer_waiting(args.split_whitespace().map(str::to_string).collect()).await {
                Ok(w) => said(w),
                Err(e) => no(format!("{e:#}")),
            };
        };
        if args.is_empty() {
            let lines: Vec<String> =
                waits.iter().filter_map(|w| w["line"].as_str().map(str::to_string)).take(6).collect();
            return said(format!("{}  (/answer look, later, not now, on my way)", lines.join("  |  ")));
        }
        let answer = match args.to_lowercase().as_str() {
            "look" | "yes" | "1" => "look",
            "later" | "in 10 minutes" | "2" => "later",
            "not now" | "no" | "3" => "not_now",
            "on my way" => "on_my_way",
            "share" | "share it" => "share",
            _ => return no("Answer look, later, not now, on my way (or share, when asked to share)."),
        };
        let id = w["id"].as_str().unwrap_or_default();
        let mut a = self.together_act(Act::Answer { id: id.into(), answer: answer.into() }, Ok(())).await;
        if a["ok"] == true && answer == "look" {
            a["pane"] = json!("open");
        }
        a
    }

    async fn band_huddle(self: &Arc<Self>, me: Option<&(String, String)>, word: &str, rest: &str) -> Value {
        match word {
            "share" => {
                let Some((id, _)) = me else {
                    return no("Huddle does not see this session yet: send it a first prompt, then share it.");
                };
                if rest.is_empty() {
                    return no("With whom? /huddle share NAME");
                }
                self.together_act(Act::Share { session: id.clone(), with: rest.into() }, Ok(())).await
            }
            "pane" => json!({ "ok": true, "words": "", "pane": "open" }),
            "" | "help" => said(
                "/knock NAME words asks someone to look at this session. /look NAME looks at theirs; > words then \
                 suggest to it. /tell NAME words writes to a person. /answer answers what waits. /huddle share NAME \
                 lets someone watch this session. /quiet hides that you write. Keys 1 2 3 work while the prompt is \
                 empty.",
            ),
            other => no(format!("/huddle {other}? Try /huddle help.")),
        }
    }

    /// A `>` prompt: a suggestion to the session you look at.
    fn band_suggest(&self, text: &str) -> Value {
        let Some((session, host, state, label)) = self.band_looking() else {
            return no("Not sent, and not given to your Claude: you look at no shared session. /look NAME first.");
        };
        if text.trim().is_empty() {
            return no("Write the suggestion after the >.");
        }
        if state != "in" || self.guest_in().as_deref() != Some(session.as_str()) {
            return no(format!(
                "Not sent, and not given to your Claude: you are not in {label} yet. Try again in a moment."
            ));
        }
        match self.guest_send(text, Role::Suggest) {
            Ok(_) => said(format!("Suggested to {host}, not sent to your Claude. It waits for {host}.")),
            Err(e) => no(format!("Not sent, and not given to your Claude: {e:#}")),
        }
    }

    /// A key or `/answer` on a suggestion waiting in your session: take it into your prompt, send it as written, set it
    /// aside, or answer its author. Its author is told which.
    fn band_suggestion(&self, me: Option<&(String, String)>, how: &str, code: &str, words: &str) -> Value {
        let Some((id, _)) = me else { return no("This session is not shared.") };
        let Some((_, who, text)) = self.band_waiting(id).into_iter().find(|w| w.0 == code) else {
            return no("That suggestion waits no more.");
        };
        match how {
            "send" => match self.turn(code, None) {
                Ok(t) => {
                    json!({ "ok": true, "words": format!("Sent {who}'s suggestion as {who} wrote it."), "submit": t.text })
                }
                Err(e) => no(format!("{e:#}")),
            },
            "take" => match self.band_end(code, "taken", &format!("{} took it into their prompt", self.person)) {
                Ok(_) => {
                    json!({ "ok": true, "words": format!("{who}'s words are in your prompt: change them, send them."), "fill": text })
                }
                Err(e) => no(format!("{e:#}")),
            },
            "aside" => match self.ignore(code) {
                Ok(w) => said(w),
                Err(e) => no(format!("{e:#}")),
            },
            _ => {
                let words = crate::together::plain(words, 500);
                match self.band_end(code, "answered", &format!("{} answered: {words}", self.person)) {
                    Ok(_) => said(format!("Answered {who}. Nothing reached Claude.")),
                    Err(e) => no(format!("{e:#}")),
                }
            }
        }
    }

    /// Takes the waiting suggestion `code` out of the queue and tells its author: `state` `taken` or `answered`, with
    /// `note` saying it in words. A guest's Huddle shows a state it does not know with its note ("your suggestion ...
    /// was taken: bob took it into their prompt"), so an older one says it too.
    pub(super) fn band_end(&self, code: &str, state: &str, note: &str) -> anyhow::Result<super::joined::Pending> {
        let (session, p) = {
            let mut st = self.joined.lock().unwrap();
            let found = st.hosted.values_mut().find_map(|h| {
                let i = h.waiting.iter().position(|p| super::confirm::code_matches(code, &p.code))?;
                Some((h.session.clone(), h.waiting.remove(i)?))
            });
            let Some((session, p)) = found else { anyhow::bail!("That suggestion waits no more.") };
            (session, p)
        };
        self.suggestion_say(&session, &p, state, note);
        self.joined_changed.notify_waiters();
        Ok(p)
    }

    /// Says what became of the suggestion `p`, which waits no more: in this computer's rows, and to its author.
    pub(super) fn suggestion_say(&self, session: &str, p: &super::joined::Pending, state: &str, note: &str) {
        let b = &p.signed.body;
        let mut r = super::joined::row("receipt", session, format!("{} ({})", note, b.guest));
        (r.person, r.code, r.state) = (Some(b.guest.clone()), Some(p.code.clone()), Some(state.into()));
        self.joined.lock().unwrap().push(r);
        self.send_joined(
            &p.signed.by,
            None,
            crate::net::Wire::GuestReceipt { id: b.id.clone(), state: state.into(), note: note.to_string() },
        );
    }
}

/// What became of your suggestion, in the words its author reads.
fn suggestion_ending(r: &crate::proto::JoinRow, host: &str) -> String {
    match (r.kind.as_str(), r.state.as_deref()) {
        ("suggestion", _) => format!("Your suggestion waits for {host}."),
        ("receipt", Some("queued")) => format!("Your suggestion waits for {host}."),
        ("receipt", Some("released")) => format!("{host} sent your suggestion as you wrote it."),
        ("receipt", Some("taken")) => format!("{host} took your suggestion into their prompt."),
        ("receipt", Some("answered")) => {
            let w = r.note.rsplit_once(" answered: ").map(|x| x.1.trim()).unwrap_or_default();
            format!("{host} answered your suggestion: {w}")
        }
        ("receipt", Some("changed")) => {
            let w = r.note.split_once(" changed: ").map(|x| x.1.trim()).unwrap_or_default();
            format!("{host} sent your suggestion, changed: {w}")
        }
        ("receipt", Some("ignored")) => match r.note.split_once(" aside: ") {
            Some((_, why)) => format!("{host} turned down your suggestion: {}", why.trim()),
            None => format!("{host} turned down your suggestion. Nothing of it reached Claude."),
        },
        ("receipt", Some("dropped" | "refused" | "failed")) => {
            let why = r.note.split_once(": ").map_or(r.note.as_str(), |x| x.1);
            format!("Your suggestion was not sent: {why}")
        }
        _ => r.note.clone(),
    }
}
