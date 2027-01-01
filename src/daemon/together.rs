//! Working together (docs/together.md): the knock, looking at a teammate's session, and the mark that someone writes,
//! between teammates' Huddles; and "the strip", the one state every surface reads (`strip`).
//!
//! - **The knock.** One send carries the ask, the place and the right to look: when the person asked may not watch the
//!   session yet, Huddle's window asks first, and the right goes with the knock (a watch-full grant, sent as grants
//!   are). The asker sees each stage (`Out::stage`); the person asked answers look, later, not now or on my way. A
//!   knock waits while the session runs, at most `KNOCK_MAX_MS`, also for a computer that is off: it is sent again
//!   whenever a computer of theirs comes back. For a teammate whose Huddle is too old for knocks, it goes as a message.
//! - **Looking.** A follower's computer tells the host's that it looks (`Frame::Look`); the host's checks the right
//!   (`may_use`) and answers with how the room stands (`Frame::Room`) to everyone in it. Asking to look at a session
//!   that is not shared yet is a knock the other way (`kind` "share"), answered "share it" (with the window) or not.
//! - **The mark.** While someone writes for a shared session, their Huddle says so to the host's, which says it to the
//!   others there, about once a second; never the words. It is gone `MARK_TTL_MS` after the last word of it, and at once
//!   when they stop. `quiet` sends none.
//!
//! Knocks both ways and what this person looks at are kept in `together.json` (mode 600), so a restart of either side
//! loses none; marks and who follows are in memory only. The lock is a leaf: nothing else is taken while it is held.

use super::{Daemon, confirm::ConfirmText, log};
use crate::{
    grant::Right,
    proto::{ConfirmState, MsgPlace},
    together::{self, Act, Frame, Knock, Room},
    util,
};
use anyhow::{Result, anyhow, bail};
use iroh::EndpointId;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, HashMap, HashSet, VecDeque},
    sync::Arc,
    time::Duration,
};

/// What this person asked of a teammate, and how it stands.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub(super) struct Out {
    pub k: Knock,
    /// `asking` (the window is up), `not_asked` (it was closed), `sending` (no computer of theirs took it yet),
    /// `arrived`, `shown`, `on_my_way`, `later`, `not_now`, `looking`, `shared`, `withdrawn`, `ended`, `expired`,
    /// `gone` (out of the team), `instead`, `as_message` (their Huddle is too old: it went as a message).
    pub stage: String,
    pub stage_at: i64,
    #[serde(default)]
    pub until: Option<i64>,
    /// The session's key here (a knock: the asker hosts it), to see that it still runs.
    #[serde(default)]
    pub key: Option<String>,
    /// Who it was asked instead, when it was.
    #[serde(default)]
    pub instead: Option<String>,
}

/// What waits for this person from a teammate.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub(super) struct In {
    pub k: Knock,
    /// The asker's computer, which hears the answer.
    pub origin: String,
    /// `waiting`, `later`, `on_my_way`, `not_now`, `looking`, `shared`.
    pub stage: String,
    #[serde(default)]
    pub later_until: Option<i64>,
    /// It was shown where this person is (a page or a local program read it): said to the asker once.
    #[serde(default)]
    pub shown: bool,
}

impl In {
    /// It still waits for an answer.
    fn waits(&self, now: i64) -> bool {
        match self.stage.as_str() {
            "waiting" | "on_my_way" => true,
            "later" => self.later_until.is_none_or(|u| u <= now),
            _ => false,
        }
    }
}

/// The session this person looks at.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub(super) struct Looking {
    pub host: String,
    pub session: String,
    pub label: String,
    /// The host's computer it runs on.
    pub origin: String,
    pub since: i64,
}

#[derive(Debug, Clone)]
pub(super) struct Follower {
    pub machine: EndpointId,
}

/// This person writing for a shared session.
#[derive(Debug, Clone)]
struct Writing {
    session: String,
    last_act: i64,
    last_sent: i64,
}

#[derive(Default, Serialize, Deserialize)]
struct Kept {
    #[serde(default)]
    out: Vec<Out>,
    #[serde(default)]
    inn: Vec<In>,
    #[serde(default)]
    looking: Option<Looking>,
    #[serde(default)]
    quiet: bool,
}

/// Working-together state. A leaf lock.
#[derive(Default)]
pub(super) struct State {
    out: BTreeMap<String, Out>,
    inn: BTreeMap<String, In>,
    looking: Option<Looking>,
    quiet: bool,
    /// Follower side: how the host says the room stands.
    room: Option<Room>,
    /// Host side: who looks at each of this person's sessions, by activity id, then person.
    follows: HashMap<String, BTreeMap<String, Follower>>,
    /// Who writes in which session (session, person), until when.
    marks: HashMap<(String, String), i64>,
    writing: Option<Writing>,
    /// When this person knocked each teammate lately.
    sent: HashMap<String, VecDeque<i64>>,
    /// Mark frames taken from each computer in the second now.
    marks_in: HashMap<EndpointId, (i64, usize)>,
    /// Short lines for the strip, until when ("bob asked carol instead").
    notes: VecDeque<(i64, String)>,
    /// Local connections (`huddle` commands) and the process on the other end, for `person_at`.
    pub(super) peers: HashMap<u64, Option<i32>>,
    /// Bumped on every change: streams send the strip again.
    pub(super) seq: u64,
    /// When this daemon started: a session it does not see yet may still register again (`ENDED_GRACE_MS`).
    started: i64,
}

/// After a start, how long a knock's session may be unseen before the knock counts as ended (a choice: sessions
/// register again with their next hook or MCP call).
const ENDED_GRACE_MS: i64 = 90_000;

fn kept_file() -> std::path::PathBuf {
    crate::paths::home().join("together.json")
}

/// The words of the person asked, for the asker ("alice: in 10 minutes (13:12)").
fn stage_line(o: &Out, _now: i64) -> String {
    let to = &o.k.to;
    let label = &o.k.label;
    let at = together::hhmm(o.stage_at);
    if o.k.kind == "share" {
        return match o.stage.as_str() {
            "asking" => format!("Asking {to} to share {label}: Huddle's window is open."),
            "sending" => {
                format!("Asked {to} to let you look at {label}. {to} is offline: it waits for {to}'s computers.")
            }
            "arrived" | "shown" => format!(
                "Asked {to} to let you look at {label} at {}. {to} has not answered yet.",
                together::hhmm(o.k.at)
            ),
            "shared" | "looking" => format!("{to} shared {label}: you are looking at it."),
            "not_now" => format!("{to}: not now."),
            "withdrawn" => "You took the ask back.".into(),
            "gone" => format!("{to} is no longer in the team."),
            "ended" => format!("{label} ended: the ask waits no more."),
            "expired" => format!("{to} did not answer in time."),
            "as_message" => format!("{to}'s Huddle is too old to share from here: it went to {to} as a message."),
            s => s.to_string(),
        };
    }
    match o.stage.as_str() {
        "asking" => format!("Huddle's window asks you first: {to} may not watch {label} yet."),
        "not_asked" => format!("The window was closed: {to} was not asked."),
        "sending" => format!("{to} is offline. It waits for {to}'s computers until {label} ends."),
        // (as the agreed drawing of moment 1 says it, at 12 s: where the knock is, and since when)
        "arrived" | "shown" => format!("On {to}'s computer since {at}."),
        "on_my_way" => format!("{to}: on my way"),
        "later" => format!("{to}: in 10 minutes ({})", o.until.map(together::hhmm).unwrap_or_default()),
        "not_now" => format!("{to}: not now"),
        "looking" => format!("{to} is looking at {label}."),
        "withdrawn" => "You took the knock back.".into(),
        "ended" => format!("{label} ended: the knock waits no more."),
        "expired" => format!("{to} did not answer while it waited."),
        "gone" => format!("{to} is no longer in the team: the knock waits no more."),
        "instead" => format!("You asked {} instead.", o.instead.as_deref().unwrap_or("someone else")),
        "as_message" => format!("{to}'s Huddle is too old for knocks: it went to {to} as a message."),
        s => s.to_string(),
    }
}

/// How long what this person asked is kept after it was asked (a choice; nothing waits longer than `KNOCK_MAX_MS`).
const KEPT_OUT_MS: i64 = 24 * 3_600_000;

/// The stages that are a yes.
const SHARED: [&str; 2] = ["looking", "shared"];

/// A stage after which nothing more is said of a knock.
fn settled(stage: &str) -> bool {
    matches!(stage, "not_asked" | "withdrawn" | "ended" | "expired" | "gone" | "instead" | "as_message" | "not_now")
}

/// Why a local program may not act for the person: its process, or one it was started from, is an agent's (Linux:
/// its environment in `/proc`). None: no sign of one. A program that detached itself from the agent that started it,
/// or that writes into another process, is not found this way (docs/together.md, "Keys").
pub(super) fn agent_ancestor(pid: Option<i32>) -> Option<String> {
    agent_within(pid, 64)
}

/// The same, for the process itself and at most `depth - 1` it was started from.
pub(super) fn agent_within(pid: Option<i32>, depth: usize) -> Option<String> {
    #[cfg(target_os = "linux")]
    {
        // A local connection whose process the kernel does not name is not taken as the person's.
        let Some(mut pid) = pid else { return Some("Huddle cannot see which program asks".into()) };
        for _ in 0..depth {
            if pid <= 1 {
                return None;
            }
            if let Ok(env) = std::fs::read(format!("/proc/{pid}/environ")) {
                for kv in env.split(|b| *b == 0) {
                    let kv = String::from_utf8_lossy(kv);
                    let (k, v) = kv.split_once('=').unwrap_or((&kv, ""));
                    let agent = matches!(
                        k,
                        "AI_AGENT"
                            | "CLAUDECODE"
                            | "CODEX_THREAD_ID"
                            | "CODEX_SESSION_ID"
                            | "GEMINI_CLI"
                            | "CURSOR_AGENT"
                            | "OPENCODE"
                            | "COPILOT_CLI"
                            | "GROK_SESSION_ID"
                    ) || k.starts_with("CODEX_SANDBOX")
                        || ((k == "HUDDLE_AGENT" || k == "TINCAN_AGENT") && !v.is_empty());
                    if agent {
                        let exe = std::fs::read_link(format!("/proc/{pid}/exe"))
                            .ok()
                            .and_then(|p| p.file_name().map(|n| n.to_string_lossy().into_owned()))
                            .unwrap_or_default();
                        return Some(format!("{exe} ({pid}) runs in an agent's session ({k})"));
                    }
                }
            }
            let stat = std::fs::read_to_string(format!("/proc/{pid}/stat")).ok()?;
            // pid (comm) state ppid ...: the name may hold spaces and parentheses.
            let after = stat.rsplit_once(')')?.1;
            pid = after.split_whitespace().nth(1)?.parse().ok()?;
        }
        None
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = (pid, depth);
        None
    }
}

/// An act refused, in plain words: `{"ok": false, "error": CODE, "words": ...}`.
pub(super) fn refused(code: &str, words: impl Into<String>) -> Value {
    json!({ "ok": false, "error": code, "words": words.into() })
}

/// Who follows a session with their computer; the session looked at (host, session, the host's computer); and who the
/// host says looks at it too.
type RoomOf = (Vec<(String, EndpointId)>, Option<(String, String, Option<EndpointId>)>, Vec<String>);

impl Daemon {
    /// The knocks that wait for this person now, for the computer's own notification (`foryou`): the page draws them
    /// itself (room.js).
    pub(super) fn knocks_waiting(&self) -> Vec<Knock> {
        let now = util::now_ms();
        let t = self.together.lock().unwrap();
        t.inn.values().filter(|i| i.waits(now)).map(|i| i.k.clone()).collect()
    }
}

impl Daemon {
    pub(super) fn together_load(&self) {
        let kept: Kept =
            std::fs::read_to_string(kept_file()).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
        let mut t = self.together.lock().unwrap();
        t.out = kept.out.into_iter().map(|o| (o.k.id.clone(), o)).collect();
        t.inn = kept.inn.into_iter().map(|i| (i.k.id.clone(), i)).collect();
        t.looking = kept.looking;
        t.quiet = kept.quiet;
        t.started = util::now_ms();
    }

    /// Writes what is kept, and wakes the streams.
    fn together_save(&self) {
        let text = {
            let mut t = self.together.lock().unwrap();
            t.seq += 1;
            let kept = Kept {
                out: t.out.values().cloned().collect(),
                inn: t.inn.values().cloned().collect(),
                looking: t.looking.clone(),
                quiet: t.quiet,
            };
            serde_json::to_string(&kept).unwrap_or_default()
        };
        let file = kept_file();
        let part = file.with_extension("json.part");
        if std::fs::write(&part, text).is_ok() {
            #[cfg(unix)]
            let _ = crate::util::chmod(&part, 0o600);
            let _ = std::fs::rename(&part, &file);
        }
        self.together_changed.notify_waiters();
    }

    /// Something only in memory changed (a mark, who follows): the streams send the strip again.
    pub(super) fn together_poke(&self) {
        self.together.lock().unwrap().seq += 1;
        self.together_changed.notify_waiters();
    }

    /// For pointing and following (`point`): who follows this person's session `id` (with their computer), the
    /// session this person looks at (host, session, the host's computer), and who the host says looks at it too.
    pub(super) fn together_room_of(&self, id: &str) -> RoomOf {
        let t = self.together.lock().unwrap();
        let f = t.follows.get(id).map(|f| f.iter().map(|(p, x)| (p.clone(), x.machine)).collect()).unwrap_or_default();
        let l = t
            .looking
            .as_ref()
            .filter(|l| l.session == id)
            .map(|l| (l.host.clone(), l.session.clone(), l.origin.parse().ok()));
        let r = t.room.as_ref().filter(|r| r.session == id).map(|r| r.follows.clone()).unwrap_or_default();
        (f, l, r)
    }

    pub(super) fn together_seq(&self) -> u64 {
        self.together.lock().unwrap().seq
    }

    /// The person of `peer`, when it is a machine of the team.
    pub(super) fn person_of_machine(&self, peer: &EndpointId) -> Option<String> {
        self.team_state()?.member(peer).filter(|m| m.active).map(|m| m.person.clone())
    }

    /// The team's machines of `person`.
    pub(super) fn machines_of(&self, person: &str) -> Vec<EndpointId> {
        self.team_state()
            .map(|t| t.active().filter(|m| m.person == person).map(|m| m.endpoint).collect())
            .unwrap_or_default()
    }

    pub(super) fn send_frame(&self, peer: &EndpointId, f: &Frame) -> bool {
        self.net().is_some_and(|n| n.send_together(peer, f))
    }

    /// Sends `f` to every computer of `person` that takes it now; how many took it.
    pub(super) fn send_to_person(&self, person: &str, f: &Frame) -> usize {
        self.machines_of(person).iter().filter(|m| self.send_frame(m, f)).count()
    }

    /// Whether `person`'s Huddle is new enough for knocks (`Some(true)`), too old (`Some(false)`: a computer of theirs
    /// said what it takes, none of them takes knocks), or not known (no computer of theirs heard from).
    fn takes_knocks(&self, person: &str) -> Option<bool> {
        let remotes = self.net()?.remotes();
        let said: Vec<bool> = self
            .machines_of(person)
            .iter()
            .filter_map(|m| remotes.get(m))
            .map(|r| r.presence.has(together::FEATURE))
            .collect();
        if said.is_empty() { None } else { Some(said.iter().any(|b| *b)) }
    }

    /// This person's sessions running here (agents only): key, activity id, label.
    pub(super) fn my_sessions(&self) -> Vec<(String, String, String, i64)> {
        let g = self.inner.lock().unwrap();
        let mut out = Vec::new();
        for (key, l) in &g.live {
            if l.reg.agent == "cli" {
                continue;
            }
            let Ok(Some(id)) = g.store.activity_session_of(key) else { continue };
            let label = g
                .store
                .activity_session_key(&id)
                .ok()
                .flatten()
                .map(|(_, l)| l)
                .filter(|l| !l.is_empty())
                .unwrap_or_else(|| l.name.clone());
            out.push((key.clone(), id, label, l.since));
        }
        out.sort_by_key(|s| -s.3);
        out
    }

    fn session_runs(&self, key: &str) -> bool {
        self.inner.lock().unwrap().live.contains_key(key)
    }

    // ---- acts ----

    /// One act, from a surface. `person`: it comes from this person's keys (the page, or a local program not started
    /// by an agent); acts from anything else are refused.
    pub(super) async fn together_act(self: &Arc<Self>, act: Act, person: Result<(), String>) -> Value {
        if let Err(why) = person {
            return refused(
                "not_a_person",
                format!("Huddle takes this only from your own keys, not from a program an agent started ({why})."),
            );
        }
        if self.team_state().is_none() {
            return refused("not_in_team", "This computer is in no team yet.");
        }
        let r = match act {
            Act::Knock { to, session, words } => self.act_knock(&to, session.as_deref(), &words).await,
            Act::Answer { id, answer } if self.fine_has(&id) => self.fine_act(&id, answer == "fine", ""),
            Act::Answer { id, answer } if id == super::bandcmds::OFFER_ID => {
                let w =
                    if answer == "take" { self.wheel_guest_heard(false).await } else { self.wheel_guest_offer(false) };
                w.map(|w| json!({ "ok": true, "words": w }))
            }
            Act::Answer { id, answer } if !self.ask_has(&id) => self.act_answer(&id, &answer).await,
            Act::Withdraw { id } => self.act_withdraw(&id, "withdrawn", None),
            Act::Instead { id, to } => self.act_instead(&id, &to).await,
            Act::Look { host, session, words } => self.act_look(&host, session.as_deref(), &words).await,
            Act::StopLooking { .. } | Act::Leave {} => self.act_stop_looking(),
            Act::Writing { session, on } => self.act_writing(&session, on),
            Act::Quiet { on } => {
                self.together.lock().unwrap().quiet = on;
                if on {
                    self.writing_off();
                }
                self.together_save();
                Ok(
                    json!({ "ok": true, "words": if on { "Nobody sees that you write." } else { "Others in the session see that you write, never the words." } }),
                )
            }
            Act::Share { session, with } => self.act_share(&session, &with, None).await,
            // An agent's question to a person (askperson.rs).
            Act::Answer { id, answer } if self.ask_has(&id) => self.ask_act(&id, &answer, ""),
            Act::AskAnswer { id, words } => self.ask_act(&id, "words", &words),
            Act::TellFine { request, fine, words } => self.fine_act(&request, fine, &words),
            Act::Decide { session, words } => self.decide(&session, &words).map(|w| json!({ "ok": true, "words": w })),
            a @ (Act::Point { .. } | Act::Unpoint { .. } | Act::Follow { .. }) => Ok(self.point_act(a)),
            _ => Ok(refused("not_yet", "Huddle cannot do this yet.")),
        };
        r.unwrap_or_else(|e| refused("refused", format!("{e:#}")))
    }

    fn knock_rate(&self, to: &str, now: i64) -> Result<()> {
        let mut t = self.together.lock().unwrap();
        let all: usize = t.sent.values().map(|v| v.iter().filter(|at| now - **at < 3_600_000).count()).sum();
        let times = t.sent.entry(to.to_string()).or_default();
        times.retain(|at| now - at < 3_600_000);
        if times.back().is_some_and(|at| now - at < together::KNOCK_GAP_MS) {
            bail!("You asked {to} a moment ago: wait a few seconds before asking again.");
        }
        if all >= together::KNOCKS_PER_HOUR {
            bail!("You asked {} times in the last hour: that is the most Huddle sends.", together::KNOCKS_PER_HOUR);
        }
        times.push_back(now);
        Ok(())
    }

    /// The person `to` in this team, not this person.
    pub(super) fn teammate(&self, to: &str) -> Result<String> {
        let to = util::slug(to);
        if to == self.person {
            bail!("That is you.");
        }
        let team = self.team_state().ok_or_else(|| anyhow!("This computer is in no team yet."))?;
        if !team.active().any(|m| m.person == to) {
            bail!("Nobody called {to} is in the team.");
        }
        Ok(to)
    }

    async fn act_knock(self: &Arc<Self>, to: &str, session: Option<&str>, words: &str) -> Result<Value> {
        let to = match self.teammate(to) {
            Ok(t) => t,
            Err(e) => return Ok(refused("unknown_person", format!("{e:#}"))),
        };
        let words = together::plain(words, together::MAX_WORDS);
        // What runs here now, read again (Claude Code's own registry included).
        let _ = self.local_rows(None, false).await;
        let (key, id, label) = match session {
            Some(s) => match self.resolve_session(s) {
                Ok((key, id, label, _)) => (key, id, label),
                Err(_) => return Ok(refused("no_session", format!("You have no session called {s} running here."))),
            },
            None => match self.my_sessions().into_iter().next() {
                Some((key, id, label, _)) => (key, id, label),
                None => {
                    return Ok(refused(
                        "no_session",
                        format!("You have no session running here to ask {to} into: start one, or name one."),
                    ));
                }
            },
        };
        let label = together::plain(&label, together::MAX_LABEL);
        let now = util::now_ms();
        if let Err(e) = self.knock_rate(&to, now) {
            return Ok(refused("too_fast", format!("{e:#}")));
        }
        let k = Knock {
            id: ulid::Ulid::generate().to_string(),
            kind: "knock".into(),
            from: self.person.clone(),
            to: to.clone(),
            host: self.person.clone(),
            session: id.clone(),
            label: label.clone(),
            words,
            at: now,
        };
        // The right goes with the knock: the window only when it is new.
        if self.may_watch_here(&to, &id) {
            self.knock_out(k, Some(key));
            return Ok(json!({ "ok": true, "words": format!("Asked {to} to look at {label}.") }));
        }
        let plan = match self.validate_issue(
            &to,
            Right::WatchFull,
            Some(&id),
            self.session_project(&to, &id).as_deref(),
            self.knock_minutes(),
        ) {
            Ok(p) => p,
            Err(e) => {
                return Ok(refused(
                    "cannot_share",
                    format!("{to} may not watch {label} yet, and Huddle cannot let them now: {e:#}"),
                ));
            }
        };
        let text = ConfirmText {
            action: format!("Let {to} watch {label} and ask them to look"),
            body: format!(
                "Let {to} watch {label} for the next {} hours? {to} sees your prompts, the agent's steps and words, \
                 and the shape of changed lines, not the files. Taking it back works at once.",
                self.knock_minutes() / 60
            ),
            command: format!("{} knock {to}", crate::CLI),
        };
        let pending = Out {
            k: k.clone(),
            stage: "asking".into(),
            stage_at: now,
            until: None,
            key: Some(key.clone()),
            instead: None,
        };
        self.together.lock().unwrap().out.insert(k.id.clone(), pending);
        self.together_save();
        let kid = k.id.clone();
        let started = self.begin_confirm_giving(
            text,
            plan,
            Right::WatchFull,
            Box::new(move |d| {
                let (to, label) = (k.to.clone(), k.label.clone());
                d.knock_out(k, Some(key));
                Ok(format!("{to} may watch {label} now, and was asked to look."))
            }),
        );
        let started = match started {
            Ok(s) => s,
            Err(e) => {
                self.together.lock().unwrap().out.remove(&kid);
                self.together_save();
                return Ok(refused("window", format!("{e:#}")));
            }
        };
        self.watch_window(started.ticket.clone(), kid);
        Ok(
            json!({ "ok": true, "window": started, "words": format!("Huddle's window asks you: type {} there.", started.code) }),
        )
    }

    /// How long a right given with a knock lasts: until the session ends, and at most this (a working day, or less
    /// when this computer allows less).
    fn knock_minutes(&self) -> u64 {
        let hours = u64::from(self.cfg().grants.max_hours.min(crate::config::MAX_GRANT_HOURS)).min(8);
        hours.max(1) * 60
    }

    /// A window was closed without the code: the knock it was for is not sent, and says so.
    fn watch_window(self: &Arc<Self>, ticket: String, id: String) {
        let d = self.clone();
        tokio::spawn(async move {
            loop {
                let Ok(st) = d.confirm_wait(&ticket, 30).await else { break };
                if st.state == ConfirmState::Pending {
                    continue;
                }
                if st.state != ConfirmState::Confirmed {
                    let mut changed = false;
                    if let Some(o) = d.together.lock().unwrap().out.get_mut(&id).filter(|o| o.stage == "asking") {
                        o.stage = "not_asked".into();
                        o.stage_at = util::now_ms();
                        changed = true;
                    }
                    if changed {
                        d.together_save();
                    }
                }
                break;
            }
        });
    }

    /// Whether `to` may watch this person's session `id` here now (a live watch-full grant covers it).
    fn may_watch_here(&self, to: &str, id: &str) -> bool {
        let Some(team) = self.team_state() else { return false };
        let Some(sref) = self.sref_by_id(id) else { return false };
        let now = util::now_ms();
        team.active()
            .filter(|m| m.person == to)
            .any(|m| self.may_use(to, &m.endpoint, Right::WatchFull, &sref, now).is_some())
    }

    fn sref_by_id(&self, id: &str) -> Option<crate::grant::SessionRef> {
        let key = self.inner.lock().unwrap().store.activity_session_key(id).ok().flatten().map(|(k, _)| k)?;
        self.session_ref(&key)
    }

    /// Sends a knock (or an ask to share) whose right is there: to each computer of `to` that takes knocks now, and
    /// as a message when theirs is too old.
    fn knock_out(self: &Arc<Self>, k: Knock, key: Option<String>) {
        let now = util::now_ms();
        let f = Frame::Knock(k.clone());
        let took = self.send_to_person(&k.to, &f);
        let old = took == 0 && self.takes_knocks(&k.to) == Some(false);
        let stage = if old { "as_message" } else { "sending" };
        self.together.lock().unwrap().out.insert(
            k.id.clone(),
            Out { k: k.clone(), stage: stage.into(), stage_at: now, until: None, key, instead: None },
        );
        self.together_save();
        if old {
            self.knock_as_message(&k);
        }
    }

    /// For a teammate whose Huddle is too old for knocks: the knock, as a message to them (it reaches their page).
    fn knock_as_message(self: &Arc<Self>, k: &Knock) {
        let d = self.clone();
        let k = k.clone();
        tokio::spawn(async move {
            let body = if k.kind == "share" {
                format!("{} asks to look at {} with you: {}", k.from, k.label, k.words)
            } else {
                format!("{} asks you to look at {}: {}", k.from, k.label, k.words)
            };
            let from = d.terminal().await;
            let place = Some(MsgPlace { session: k.session.clone(), turn: None, ask: false, check: false });
            if let Err(e) = d
                .send_placed(
                    from,
                    &k.to,
                    body.trim_end_matches(": "),
                    None,
                    false,
                    false,
                    None,
                    Vec::new(),
                    None,
                    place,
                )
                .await
            {
                log(&format!("knock to {} as a message: {e:#}", k.to));
            }
        });
    }

    async fn act_instead(self: &Arc<Self>, id: &str, to: &str) -> Result<Value> {
        let k = self.together.lock().unwrap().out.get(id).map(|o| o.k.clone());
        let Some(k) = k else { return Ok(refused("not_found", "There is no such knock of yours.")) };
        let other = match self.teammate(to) {
            Ok(t) => t,
            Err(e) => return Ok(refused("unknown_person", format!("{e:#}"))),
        };
        if other == k.to {
            return Ok(refused("same_person", format!("You asked {other} already.")));
        }
        let r = self.act_knock(&other, Some(&k.session), &k.words).await?;
        if r["ok"] == json!(true) {
            self.act_withdraw(id, &format!("instead:{other}"), Some(other))?;
        }
        Ok(r)
    }

    fn act_withdraw(&self, id: &str, why: &str, instead: Option<String>) -> Result<Value> {
        let k = {
            let mut t = self.together.lock().unwrap();
            let Some(o) = t.out.get_mut(id) else {
                return Ok(refused("not_found", "There is no such knock of yours."));
            };
            if settled(&o.stage) {
                return Ok(refused("settled", "It waits no more already."));
            }
            o.stage = if instead.is_some() { "instead".into() } else { why.to_string() };
            o.stage_at = util::now_ms();
            o.instead = instead;
            o.k.clone()
        };
        self.send_to_person(&k.to, &Frame::Withdraw { id: k.id.clone(), why: why.into() });
        self.together_save();
        Ok(json!({ "ok": true, "words": "Taken back." }))
    }

    async fn act_answer(self: &Arc<Self>, id: &str, answer: &str) -> Result<Value> {
        let now = util::now_ms();
        let found = {
            let t = self.together.lock().unwrap();
            t.inn.get(id).cloned().or_else(|| {
                // By the asker's name: the newest that waits from them, else one put off till later (a person who
                // said "in 10 minutes" may come at once all the same).
                let name = util::slug(id);
                let from = || t.inn.values().filter(|i| i.k.from == name);
                from()
                    .filter(|i| i.waits(now))
                    .max_by_key(|i| i.k.at)
                    .or_else(|| from().filter(|i| i.stage == "later").max_by_key(|i| i.k.at))
                    .cloned()
            })
        };
        let Some(i) = found else { return Ok(refused("not_found", "Nothing of that waits for you.")) };
        let id = i.k.id.clone();
        let answer = answer.replace('-', "_");
        let (stage, until) = match (i.k.kind.as_str(), answer.as_str()) {
            ("knock", "look") => ("looking", None),
            ("knock", "on_my_way") => ("on_my_way", None),
            ("knock", "later") => ("later", Some(now + together::LATER_MS)),
            (_, "not_now") => ("not_now", None),
            ("share", "share") => {
                let (session, with) = (i.k.session.clone(), i.k.from.clone());
                return self.act_share(&session, &with, Some(id)).await;
            }
            _ => return Ok(refused("bad_answer", format!("That is no answer to this: {answer}."))),
        };
        if stage == "looking" {
            let origin: Option<EndpointId> = i.origin.parse().ok();
            self.start_looking(&i.k.host, &i.k.session, &i.k.label, origin);
        }
        self.answer_with(&id, stage, until);
        let words = match stage {
            "looking" => format!("You look at {} now.", i.k.label),
            "on_my_way" => format!("{} reads: on my way.", i.k.from),
            "later" => format!("It comes back at {}.", together::hhmm(until.unwrap_or(now))),
            _ => format!("{} reads: not now.", i.k.from),
        };
        Ok(json!({ "ok": true, "words": words }))
    }

    /// This person joined `host`'s session: that is what a knock of `host`'s for it asked, so it is answered too,
    /// also one put off till later.
    pub(super) fn joined_answers_knock(&self, host: &str, session: &str) {
        let now = util::now_ms();
        let found: Vec<In> = {
            let t = self.together.lock().unwrap();
            t.inn
                .values()
                .filter(|i| i.k.kind == "knock" && i.k.host == host && i.k.session == session)
                .filter(|i| i.waits(now) || i.stage == "later")
                .cloned()
                .collect()
        };
        for i in found {
            self.start_looking(&i.k.host, &i.k.session, &i.k.label, i.origin.parse().ok());
            self.answer_with(&i.k.id, "looking", None);
        }
    }

    /// The session this ask to look is about has ended: it waits no more, and the asker is told.
    pub(super) fn ask_ended(&self, id: &str) {
        self.answer_with(id, "ended", None);
    }

    /// Asks to look at a session of this person's that wait for nothing any more: the asker may watch it now, however
    /// they were let in (another ask of theirs, Let them watch, an invitation), or the session ended. `young`: this
    /// daemon just started, and sessions register again.
    pub(super) fn asks_settled(&self, young: bool) {
        let asks: Vec<Knock> = {
            let t = self.together.lock().unwrap();
            t.inn
                .values()
                .filter(|i| i.k.kind == "share" && matches!(i.stage.as_str(), "waiting" | "later"))
                .map(|i| i.k.clone())
                .collect()
        };
        for k in asks {
            let key =
                || self.inner.lock().unwrap().store.activity_session_key(&k.session).ok().flatten().map(|(k, _)| k);
            if self.may_watch_here(&k.from, &k.session) {
                self.answer_with(&k.id, "shared", None);
            } else if !young && key().is_none_or(|k| !self.session_runs(&k)) {
                self.answer_with(&k.id, "ended", None);
            } else {
                continue;
            }
            self.foryou_poke();
        }
    }

    /// Sets what this person answered to a knock, and tells the asker.
    fn answer_with(&self, id: &str, stage: &str, until: Option<i64>) {
        let to = {
            let mut t = self.together.lock().unwrap();
            let Some(i) = t.inn.get_mut(id) else { return };
            i.stage = stage.into();
            i.later_until = until;
            i.k.from.clone()
        };
        self.send_to_person(&to, &Frame::Stage { id: id.into(), stage: stage.into(), until });
        self.together_save();
    }

    /// Shares this person's session `session` with `with` (Huddle's window, when the right is new); answering an
    /// ask to share (`ask`) tells the asker.
    async fn act_share(self: &Arc<Self>, session: &str, with: &str, ask: Option<String>) -> Result<Value> {
        let with = match self.teammate(with) {
            Ok(t) => t,
            Err(e) => return Ok(refused("unknown_person", format!("{e:#}"))),
        };
        let (_, id, label, _) = match self.resolve_session(session) {
            Ok(s) => s,
            Err(_) => return Ok(refused("no_session", format!("You have no session called {session} here."))),
        };
        if self.may_watch_here(&with, &id) {
            if let Some(a) = &ask {
                self.answer_with(a, "shared", None);
            }
            return Ok(json!({ "ok": true, "words": format!("{with} may watch {label} already.") }));
        }
        let plan = match self.validate_issue(
            &with,
            Right::WatchFull,
            Some(&id),
            self.session_project(&with, &id).as_deref(),
            self.knock_minutes(),
        ) {
            Ok(p) => p,
            Err(e) => return Ok(refused("cannot_share", format!("Huddle cannot let {with} watch {label} now: {e:#}"))),
        };
        let text = ConfirmText {
            action: format!("Let {with} watch {label}"),
            body: format!(
                "Let {with} watch {label} for the next {} hours? {with} sees your prompts, the agent's steps and \
                 words, and the shape of changed lines, not the files. Taking it back works at once.",
                self.knock_minutes() / 60
            ),
            command: format!("{} answer {with} share", crate::CLI),
        };
        let who = plan.grantee.clone();
        let started = self.begin_confirm_giving(
            text,
            plan,
            Right::WatchFull,
            Box::new(move |d| {
                if let Some(a) = &ask {
                    d.answer_with(a, "shared", None);
                }
                Ok(format!("{who} may watch {label} now."))
            }),
        );
        match started {
            Ok(s) => Ok(
                json!({ "ok": true, "window": s, "words": format!("Huddle's window asks you: type {} there.", s.code) }),
            ),
            Err(e) => Ok(refused("window", format!("{e:#}"))),
        }
    }

    async fn act_look(self: &Arc<Self>, host: &str, session: Option<&str>, words: &str) -> Result<Value> {
        let host = match self.teammate(host) {
            Ok(t) => t,
            Err(e) => return Ok(refused("unknown_person", format!("{e:#}"))),
        };
        let team = self.team_state().ok_or_else(|| anyhow!("not in a team"))?;
        let (origin, id, label) = match session {
            Some(s) => match self.resolve_remote_session(&host, s) {
                Ok((o, id, label, _)) => (o, id, label),
                Err(_) => {
                    return Ok(refused(
                        "no_session",
                        format!("This computer knows no session of {host}'s called {s}."),
                    ));
                }
            },
            None => match self.running_session_of(&host) {
                Some(x) => x,
                None => return Ok(refused("no_session", format!("{host} has no session running that you can see."))),
            },
        };
        let label = together::plain(&label, together::MAX_LABEL);
        if self.holds_watch_grant(&team, &host, &id) {
            if self.takes_knocks(&host) == Some(false) {
                return Ok(refused(
                    "too_old",
                    format!("{host}'s Huddle is too old to let you look from here: join {label} on Huddle's page."),
                ));
            }
            self.start_looking(&host, &id, &label, Some(origin));
            let online = self.net().is_some_and(|n| n.together_link(&origin));
            let words = if online {
                format!("You look at {label} now.")
            } else {
                format!("You look at {label} as soon as {host}'s computer answers.")
            };
            return Ok(json!({ "ok": true, "words": words }));
        }
        // Not shared with this person yet: ask the host to share it.
        let now = util::now_ms();
        if let Err(e) = self.knock_rate(&host, now) {
            return Ok(refused("too_fast", format!("{e:#}")));
        }
        let k = Knock {
            id: ulid::Ulid::generate().to_string(),
            kind: "share".into(),
            from: self.person.clone(),
            to: host.clone(),
            host: host.clone(),
            session: id,
            label: label.clone(),
            words: together::plain(words, together::MAX_WORDS),
            at: now,
        };
        self.knock_out(k, None);
        Ok(json!({ "ok": true, "words": format!("{label} is not shared with you yet: asked {host} to share it.") }))
    }

    /// The newest session of `host` that runs, as their computers last said: its computer, activity id, label.
    fn running_session_of(&self, host: &str) -> Option<(EndpointId, String, String)> {
        let remotes = self.net()?.remotes();
        let mut best: Option<(i64, EndpointId, String, String)> = None;
        for m in self.machines_of(host) {
            let Some(r) = remotes.get(&m) else { continue };
            for s in &r.presence.sessions {
                if s.status == "offline" || s.agent == "cli" {
                    continue;
                }
                let Some(id) = s.activity.clone() else { continue };
                let at = s.since.unwrap_or(0);
                if best.as_ref().is_none_or(|b| at > b.0) {
                    best = Some((at, m, id, s.label.clone().unwrap_or_else(|| s.name.clone())));
                }
            }
        }
        best.map(|(_, m, id, l)| (m, id, l))
    }

    fn start_looking(&self, host: &str, session: &str, label: &str, origin: Option<EndpointId>) {
        let before = {
            let mut t = self.together.lock().unwrap();
            let before = t.looking.take();
            t.looking = Some(Looking {
                host: host.into(),
                session: session.into(),
                label: label.into(),
                origin: origin.map(|o| o.to_string()).unwrap_or_default(),
                since: util::now_ms(),
            });
            t.room = None;
            before
        };
        if let Some(b) = before.filter(|b| b.session != session)
            && let Ok(o) = b.origin.parse::<EndpointId>()
        {
            self.send_frame(&o, &Frame::Look { session: b.session, on: false });
        }
        self.look_send();
        self.together_save();
    }

    /// Tells the host's computer that this person looks (again: after a restart, or the link coming back).
    fn look_send(&self) {
        let l = self.together.lock().unwrap().looking.clone();
        let Some(l) = l else { return };
        let f = Frame::Look { session: l.session.clone(), on: true };
        match l.origin.parse::<EndpointId>() {
            Ok(o) => {
                self.send_frame(&o, &f);
            }
            Err(_) => {
                self.send_to_person(&l.host, &f);
            }
        }
    }

    fn act_stop_looking(&self) -> Result<Value> {
        let l = {
            let mut t = self.together.lock().unwrap();
            t.room = None;
            t.writing = None;
            t.looking.take()
        };
        let Some(l) = l else { return Ok(refused("not_looking", "You look at no session now.")) };
        let f = Frame::Look { session: l.session.clone(), on: false };
        match l.origin.parse::<EndpointId>() {
            Ok(o) => {
                self.send_frame(&o, &f);
            }
            Err(_) => {
                self.send_to_person(&l.host, &f);
            }
        }
        self.together_save();
        Ok(json!({ "ok": true, "words": format!("You stopped looking at {}.", l.label) }))
    }

    /// The session this person writes in is shared: who else is in it (the host's computer and the followers').
    fn act_writing(&self, session: &str, on: bool) -> Result<Value> {
        let now = util::now_ms();
        let in_it = {
            let t = self.together.lock().unwrap();
            t.looking.as_ref().is_some_and(|l| l.session == session)
                || t.follows.get(session).is_some_and(|f| !f.is_empty())
        };
        if !in_it {
            return Ok(
                json!({ "ok": true, "seen_by": [], "words": "Nobody else is in this session: nobody sees that you write." }),
            );
        }
        let (quiet, send) = {
            let mut t = self.together.lock().unwrap();
            if t.quiet {
                (true, false)
            } else if on {
                let send = match &mut t.writing {
                    Some(w) if w.session == session => {
                        w.last_act = now;
                        now - w.last_sent >= together::MARK_EVERY_MS
                    }
                    _ => {
                        t.writing = Some(Writing { session: session.into(), last_act: now, last_sent: 0 });
                        true
                    }
                };
                if send && let Some(w) = &mut t.writing {
                    w.last_sent = now;
                }
                (false, send)
            } else {
                (false, t.writing.take().is_some())
            }
        };
        if quiet {
            return Ok(json!({ "ok": true, "seen_by": [], "words": "Quiet: nobody sees that you write." }));
        }
        if send {
            self.mark_out(session, on);
        }
        let seen_by = self.seen_by(session);
        Ok(json!({ "ok": true, "seen_by": seen_by }))
    }

    fn writing_off(&self) {
        let w = self.together.lock().unwrap().writing.take();
        if let Some(w) = w {
            self.mark_out(&w.session, false);
        }
    }

    /// Who sees that this person writes in `session`.
    fn seen_by(&self, session: &str) -> Vec<String> {
        let t = self.together.lock().unwrap();
        if let Some(f) = t.follows.get(session) {
            return f.keys().cloned().collect();
        }
        let mut v: Vec<String> = Vec::new();
        if let Some(l) = t.looking.as_ref().filter(|l| l.session == session) {
            v.push(l.host.clone());
            if let Some(r) = t.room.as_ref().filter(|r| r.session == session) {
                v.extend(r.follows.iter().filter(|p| **p != self.person).cloned());
            }
        }
        v
    }

    /// This person's mark, to the others in `session`.
    fn mark_out(&self, session: &str, on: bool) {
        let f = Frame::Mark { session: session.into(), who: self.person.clone(), on };
        let (host_side, looking) = {
            let t = self.together.lock().unwrap();
            let followers: Vec<EndpointId> =
                t.follows.get(session).map(|f| f.values().map(|x| x.machine).collect()).unwrap_or_default();
            (followers, t.looking.clone().filter(|l| l.session == session))
        };
        for m in host_side {
            self.send_frame(&m, &f);
        }
        if let Some(l) = looking
            && let Ok(o) = l.origin.parse::<EndpointId>()
        {
            self.send_frame(&o, &f);
        }
    }

    // ---- frames from teammates' computers ----

    pub fn take_together(self: &Arc<Self>, peer: EndpointId, f: Frame) {
        let Some(who) = self.person_of_machine(&peer) else { return };
        let Some(f) = f.tidy(util::now_ms()) else {
            log(&format!("a working-together frame from {} that Huddle does not take: ignored", peer.fmt_short()));
            return;
        };
        match f {
            Frame::Knock(k) => self.take_knock(peer, &who, k),
            Frame::Stage { id, stage, .. } => self.take_stage(peer, &who, &id, &stage),
            Frame::Withdraw { id, why } => {
                let gone = {
                    let mut t = self.together.lock().unwrap();
                    let ok = t.inn.get(&id).is_some_and(|i| i.k.from == who);
                    if ok {
                        t.inn.remove(&id);
                        if let Some(other) = why.strip_prefix("instead:") {
                            let line = format!("{who} asked {} instead.", together::plain(other, 40));
                            t.notes.push_back((util::now_ms() + 60_000, line));
                            while t.notes.len() > 5 {
                                t.notes.pop_front();
                            }
                        }
                    }
                    ok
                };
                if gone {
                    self.together_save();
                }
            }
            Frame::Look { session, on } => self.take_look(peer, &who, &session, on),
            Frame::Text(t) => self.take_text(peer, &who, t),
            Frame::Wheel { session, what } => self.take_wheel(peer, &who, &session, &what),
            Frame::Room(r) => {
                let ok = {
                    let mut t = self.together.lock().unwrap();
                    let mine = t.looking.as_ref().is_some_and(|l| l.session == r.session && l.host == who);
                    if mine {
                        t.room = Some(r);
                    }
                    mine
                };
                if ok {
                    self.together_poke();
                }
            }
            Frame::Mark { session, who: writer, on } => self.take_mark(peer, &who, &session, &writer, on),
            Frame::Ask(a) => self.take_ask(peer, &who, a),
            Frame::AskBack { id, stage, words } => self.take_ask_back(&who, &id, &stage, &words),
            Frame::Fine { session, request, fine, words } => {
                self.take_fine(peer, &who, &session, &request, fine, &words)
            }
            Frame::Longer { session, what } => self.take_longer(peer, &who, &session, &what),
            Frame::Decided { session, words } => self.take_decided(peer, &who, &session, &words),
            Frame::Task(t) => self.take_task(peer, &who, *t),
            f @ (Frame::Point(_)
            | Frame::Unpoint { .. }
            | Frame::PointsWant { .. }
            | Frame::Follow { .. }
            | Frame::Where(_)) => self.take_point(peer, &who, f),
            Frame::Unknown => {}
        }
    }

    fn take_knock(&self, peer: EndpointId, who: &str, mut k: Knock) {
        let now = util::now_ms();
        // Only the asker's own computer may ask in their name, and only this person.
        let host_ok = (k.kind == "knock" && k.host == k.from) || (k.kind == "share" && k.host == self.person);
        if k.from != who || k.to != self.person || !host_ok || k.id.is_empty() || k.id.len() > 40 {
            log(&format!("a knock from {} that is not theirs to send: ignored", peer.fmt_short()));
            return;
        }
        // When it reached this computer, by this computer's clock: the asker's may be hours apart.
        k.at = now;
        let kid = k.id.clone();
        let (stage, new) = {
            let mut t = self.together.lock().unwrap();
            match t.inn.get(&k.id) {
                Some(i) => (i.stage.clone(), false),
                None => {
                    // At most so many from one teammate: the oldest goes.
                    let mine: Vec<(i64, String)> =
                        t.inn.values().filter(|i| i.k.from == who).map(|i| (i.k.at, i.k.id.clone())).collect();
                    if mine.len() >= together::MAX_WAITING_FROM_ONE
                        && let Some((_, oldest)) = mine.iter().min()
                    {
                        t.inn.remove(oldest);
                    }
                    let id = k.id.clone();
                    t.inn.insert(
                        id,
                        In { k, origin: peer.to_string(), stage: "waiting".into(), later_until: None, shown: false },
                    );
                    ("waiting".into(), true)
                }
            }
        };
        // The asker hears it arrived, and what was answered already (a knock sent again after a restart).
        self.send_frame(&peer, &Frame::Stage { id: kid.clone(), stage: "arrived".into(), until: None });
        if stage != "waiting" {
            let until = self.together.lock().unwrap().inn.get(&kid).and_then(|i| i.later_until);
            self.send_frame(&peer, &Frame::Stage { id: kid, stage, until });
        }
        if new {
            self.together_save();
            self.foryou_poke();
        }
    }

    /// Where a knock of this person's is now, as a computer (`peer`) of the person asked says. "In 10 minutes" is
    /// counted here, by this computer's clock. An answer on one computer of theirs ends the knock on their others.
    fn take_stage(&self, peer: EndpointId, who: &str, id: &str, stage: &str) {
        let now = util::now_ms();
        let look = {
            let mut t = self.together.lock().unwrap();
            let Some(o) = t.out.get_mut(id).filter(|o| o.k.to == who) else { return };
            if settled(&o.stage) && o.stage != "not_now" {
                return;
            }
            // Arrived and shown only move a knock on; an answer replaces what was before.
            let rank = |s: &str| match s {
                "sending" | "asking" => 0,
                "arrived" => 1,
                "shown" => 2,
                _ => 3,
            };
            if rank(stage) < 3 && rank(stage) <= rank(&o.stage) {
                return;
            }
            if o.stage == stage {
                return;
            }
            o.stage = stage.into();
            o.stage_at = now;
            o.until = (stage == "later").then_some(now + together::LATER_MS);
            // Shared with this person, who asked to look: they look now.
            (o.k.kind == "share" && stage == "shared")
                .then(|| (o.k.host.clone(), o.k.session.clone(), o.k.label.clone()))
        };
        if let Some((host, session, label)) = look {
            let origin = self.remote_origin_of(&host, &session);
            self.start_looking(&host, &session, &label, origin);
        }
        if !matches!(stage, "arrived" | "shown" | "on_my_way") {
            let f = Frame::Withdraw { id: id.into(), why: "answered".into() };
            for m in self.machines_of(who).iter().filter(|m| **m != peer) {
                self.send_frame(m, &f);
            }
        }
        self.together_save();
    }

    /// The computer `host`'s session `session` runs on, as their computers said.
    fn remote_origin_of(&self, host: &str, session: &str) -> Option<EndpointId> {
        let remotes = self.net()?.remotes();
        self.machines_of(host).into_iter().find(|m| {
            remotes.get(m).is_some_and(|r| r.presence.sessions.iter().any(|s| s.activity.as_deref() == Some(session)))
        })
    }

    fn take_look(&self, peer: EndpointId, who: &str, session: &str, on: bool) {
        let mine = self.my_sessions().into_iter().find(|s| s.1 == session);
        let Some((_, id, label, _)) = mine else {
            let room = Room {
                session: session.into(),
                ok: false,
                why: Some("That session does not run now.".into()),
                ..Default::default()
            };
            self.send_frame(&peer, &Frame::Room(room));
            return;
        };
        if !on {
            let removed = self.together.lock().unwrap().follows.get_mut(&id).is_some_and(|f| f.remove(who).is_some());
            if removed {
                self.marks_clear(&id, who);
                self.room_broadcast(&id, &label);
            }
            return;
        }
        let ok = self
            .sref_by_id(&id)
            .and_then(|sref| self.may_use(who, &peer, Right::WatchFull, &sref, util::now_ms()))
            .is_some();
        if !ok {
            let room = Room {
                session: id,
                label: label.clone(),
                ok: false,
                why: Some(format!("{} has not let you watch {label}.", self.person)),
                ..Default::default()
            };
            self.send_frame(&peer, &Frame::Room(room));
            return;
        }
        {
            let mut t = self.together.lock().unwrap();
            t.follows.entry(id.clone()).or_default().insert(who.into(), Follower { machine: peer });
            // A knock that asked them: they look now.
            let asked: Vec<String> = t
                .out
                .values()
                .filter(|o| o.k.to == who && o.k.session == id && !settled(&o.stage) && o.stage != "looking")
                .map(|o| o.k.id.clone())
                .collect();
            for a in asked {
                if let Some(o) = t.out.get_mut(&a) {
                    o.stage = "looking".into();
                    o.stage_at = util::now_ms();
                }
            }
        }
        self.together_save();
        self.room_broadcast(&id, &label);
    }

    /// How the room of this person's session `id` stands, to everyone who looks at it.
    fn room_broadcast(&self, id: &str, label: &str) {
        let drives = self.joined.lock().unwrap().hosted.get(id).and_then(|h| h.driver.person().map(str::to_string));
        let (machines, room) = {
            let t = self.together.lock().unwrap();
            let now = util::now_ms();
            let f = t.follows.get(id).cloned().unwrap_or_default();
            let mut writing: Vec<String> =
                t.marks.iter().filter(|((s, _), u)| s == id && **u > now).map(|((_, w), _)| w.clone()).collect();
            if t.writing.as_ref().is_some_and(|w| w.session == id) && !t.quiet {
                writing.push(self.person.clone());
            }
            writing.sort();
            let room = Room {
                session: id.into(),
                label: label.into(),
                ok: true,
                why: None,
                follows: f.keys().cloned().collect(),
                writing,
                drives,
            };
            (f.values().map(|x| x.machine).collect::<Vec<_>>(), room)
        };
        for m in machines {
            self.send_frame(&m, &Frame::Room(room.clone()));
        }
        self.together_poke();
    }

    fn take_mark(&self, peer: EndpointId, who: &str, session: &str, writer: &str, on: bool) {
        let now = util::now_ms();
        {
            let mut t = self.together.lock().unwrap();
            let e = t.marks_in.entry(peer).or_insert((now / 1000, 0));
            if e.0 != now / 1000 {
                *e = (now / 1000, 0);
            }
            e.1 += 1;
            if e.1 > together::MARKS_IN_PER_SEC {
                return;
            }
        }
        let writer = util::slug(writer);
        // As the host: from a follower of the session, about themself; passed on to the others there.
        let relay = {
            let mut t = self.together.lock().unwrap();
            let follower = t.follows.get(session).is_some_and(|f| f.get(who).is_some_and(|x| x.machine == peer));
            let from_host = t.looking.as_ref().is_some_and(|l| l.session == session && l.host == who);
            if follower && writer == who {
                if on {
                    t.marks.insert((session.into(), writer.clone()), now + together::MARK_TTL_MS);
                } else {
                    t.marks.remove(&(session.to_string(), writer.clone()));
                }
                let others: Vec<EndpointId> =
                    t.follows[session].values().map(|x| x.machine).filter(|m| *m != peer).collect();
                Some(others)
            } else if from_host && writer != self.person {
                if on {
                    t.marks.insert((session.into(), writer.clone()), now + together::MARK_TTL_MS);
                } else {
                    t.marks.remove(&(session.to_string(), writer.clone()));
                }
                Some(Vec::new())
            } else {
                None
            }
        };
        let Some(others) = relay else { return };
        let f = Frame::Mark { session: session.into(), who: writer, on };
        for m in others {
            self.send_frame(&m, &f);
        }
        self.together_poke();
    }

    fn marks_clear(&self, session: &str, who: &str) {
        self.together.lock().unwrap().marks.remove(&(session.to_string(), who.to_string()));
    }

    /// A teammate's computer says on a new link that it takes these frames: what waits for it goes again.
    pub fn together_link_up(self: &Arc<Self>, peer: &EndpointId) {
        let Some(who) = self.person_of_machine(peer) else { return };
        self.point_link_up(peer, &who);
        self.tasks_link_up(peer, &who);
        let (knocks, stages, look) = {
            let t = self.together.lock().unwrap();
            let knocks: Vec<Knock> = t
                .out
                .values()
                .filter(|o| o.k.to == who && matches!(o.stage.as_str(), "sending" | "arrived" | "shown"))
                .map(|o| o.k.clone())
                .collect();
            let stages: Vec<Frame> = t
                .inn
                .values()
                .filter(|i| i.k.from == who)
                .flat_map(|i| {
                    let mut v = vec![Frame::Stage { id: i.k.id.clone(), stage: "arrived".into(), until: None }];
                    if i.shown {
                        v.push(Frame::Stage { id: i.k.id.clone(), stage: "shown".into(), until: None });
                    }
                    if i.stage != "waiting" {
                        v.push(Frame::Stage { id: i.k.id.clone(), stage: i.stage.clone(), until: i.later_until });
                    }
                    v
                })
                .collect();
            // What waits for no answer any more, for a computer of theirs that was not reached when that came to be: else it
            // would go on asking there for hours.
            let over = t.out.values().filter(|o| {
                o.k.to == who
                    && util::now_ms() - o.k.at <= 2 * together::KNOCK_MAX_MS
                    && (settled(&o.stage) || SHARED.contains(&o.stage.as_str()))
            });
            let mut stages = stages;
            stages.extend(over.map(|o| Frame::Withdraw { id: o.k.id.clone(), why: "answered".into() }));
            let look = t.looking.as_ref().is_some_and(|l| l.host == who);
            (knocks, stages, look)
        };
        for k in knocks {
            self.send_frame(peer, &Frame::Knock(k));
        }
        for s in stages {
            self.send_frame(peer, &s);
        }
        if look {
            self.look_send();
        }
    }

    /// The link to a teammate's computer closed: who followed from it follows no more, and their marks go.
    pub fn together_link_closed(&self, peer: &EndpointId) {
        let changed: Vec<(String, String)> = {
            let mut t = self.together.lock().unwrap();
            let mut gone = Vec::new();
            for (s, f) in t.follows.iter_mut() {
                let who: Vec<String> = f.iter().filter(|(_, x)| x.machine == *peer).map(|(p, _)| p.clone()).collect();
                for p in who {
                    f.remove(&p);
                    gone.push((s.clone(), p));
                }
            }
            for (s, p) in &gone {
                t.marks.remove(&(s.clone(), p.clone()));
            }
            if t.looking.as_ref().is_some_and(|l| l.origin == peer.to_string()) {
                t.room = None;
            }
            gone
        };
        let labels: HashMap<String, String> = self.my_sessions().into_iter().map(|s| (s.1, s.2)).collect();
        for (s, _) in &changed {
            if let Some(label) = labels.get(s) {
                self.room_broadcast(s, label);
            }
        }
        self.together_poke();
    }

    // ---- every second ----

    pub(super) async fn together_loop(self: Arc<Self>) {
        let mut n: u64 = 0;
        loop {
            tokio::time::sleep(Duration::from_millis(500)).await;
            n += 1;
            self.together_tick(n.is_multiple_of(4));
        }
    }

    fn together_tick(&self, slow: bool) {
        let now = util::now_ms();
        // This person's own mark: again while they write, gone when they stopped.
        let mark = {
            let mut t = self.together.lock().unwrap();
            match &mut t.writing {
                Some(w) if now - w.last_act >= together::WRITING_IDLE_MS => {
                    let s = w.session.clone();
                    t.writing = None;
                    Some((s, false))
                }
                Some(w) if now - w.last_sent >= together::MARK_EVERY_MS => {
                    w.last_sent = now;
                    Some((w.session.clone(), true))
                }
                _ => None,
            }
        };
        if let Some((s, on)) = mark {
            self.mark_out(&s, on);
            if !on {
                self.together_poke();
            }
        }
        // Others' marks: gone once old.
        let expired = {
            let mut t = self.together.lock().unwrap();
            let before = t.marks.len();
            t.marks.retain(|_, u| *u > now);
            t.notes.retain(|(u, _)| *u > now);
            before != t.marks.len()
        };
        if expired {
            self.together_poke();
        }
        if slow {
            self.together_slow(now);
        }
    }

    /// Knocks that wait no more, people no longer in the team, followers whose right ended.
    fn together_slow(&self, now: i64) {
        let team = self.team_state();
        let member = |p: &str| team.as_ref().is_some_and(|t| t.active().any(|m| m.person == p));
        let mut withdraw: Vec<(String, String, String)> = Vec::new();
        let mut changed = false;
        let keys: Vec<(String, Option<String>)> =
            self.together.lock().unwrap().out.values().map(|o| (o.k.id.clone(), o.key.clone())).collect();
        let young = now - self.together.lock().unwrap().started < ENDED_GRACE_MS;
        let runs: HashMap<String, bool> =
            keys.iter().filter_map(|(id, k)| k.as_ref().map(|k| (id.clone(), young || self.session_runs(k)))).collect();
        {
            let mut t = self.together.lock().unwrap();
            for o in t.out.values_mut() {
                if settled(&o.stage) || o.stage == "asking" {
                    continue;
                }
                if o.stage == "later" && o.until.is_some_and(|u| u <= now) {
                    // Their 10 minutes are over: it shows where they are again.
                    o.stage = "shown".into();
                    o.stage_at = now;
                    o.until = None;
                    changed = true;
                }
                let why = if !member(&o.k.to) {
                    Some("gone")
                } else if now - o.k.at > together::KNOCK_MAX_MS {
                    Some("expired")
                } else if o.k.kind == "knock" && runs.get(&o.k.id) == Some(&false) && o.stage != "looking" {
                    Some("ended")
                } else {
                    None
                };
                if let Some(w) = why {
                    o.stage = w.into();
                    o.stage_at = now;
                    withdraw.push((o.k.to.clone(), o.k.id.clone(), w.into()));
                    changed = true;
                }
            }
            t.out.retain(|_, o| now - o.k.at <= KEPT_OUT_MS);
            let before = t.inn.len();
            t.inn.retain(|_, i| member(&i.k.from) && now - i.k.at <= together::KNOCK_MAX_MS);
            for i in t.inn.values_mut() {
                if i.stage == "later" && i.later_until.is_some_and(|u| u <= now) {
                    i.stage = "waiting".into();
                    i.later_until = None;
                    i.shown = false;
                    changed = true;
                }
            }
            changed |= before != t.inn.len();
            if t.looking.as_ref().is_some_and(|l| !member(&l.host)) {
                t.looking = None;
                t.room = None;
                changed = true;
            }
        }
        self.asks_settled(young);
        for (to, id, why) in withdraw {
            if why != "gone" {
                self.send_to_person(&to, &Frame::Withdraw { id, why });
            }
        }
        // Followers whose right ended (taken back, run out, out of the team) follow no more.
        let follows: Vec<(String, String, EndpointId)> = {
            let t = self.together.lock().unwrap();
            t.follows.iter().flat_map(|(s, f)| f.iter().map(move |(p, x)| (s.clone(), p.clone(), x.machine))).collect()
        };
        let mut ended: HashSet<String> = HashSet::new();
        for (s, p, m) in follows {
            let ok = member(&p)
                && self.sref_by_id(&s).and_then(|sref| self.may_use(&p, &m, Right::WatchFull, &sref, now)).is_some();
            if !ok {
                self.together.lock().unwrap().follows.get_mut(&s).map(|f| f.remove(&p));
                self.marks_clear(&s, &p);
                let room = Room {
                    session: s.clone(),
                    ok: false,
                    why: Some(format!("{} no longer lets you watch it.", self.person)),
                    ..Default::default()
                };
                self.send_frame(&m, &Frame::Room(room));
                ended.insert(s);
            }
        }
        if !ended.is_empty() {
            let labels: HashMap<String, String> = self.my_sessions().into_iter().map(|s| (s.1, s.2)).collect();
            for s in ended {
                self.room_broadcast(&s, labels.get(&s).map_or("", String::as_str));
            }
        }
        if changed {
            self.together_save();
        }
    }

    /// What a page or a local program showed: the knocks among them are said to their askers as shown, once.
    pub(super) fn together_shown(&self, ids: &[String]) {
        self.ask_shown(ids);
        let tell: Vec<(String, String)> = {
            let mut t = self.together.lock().unwrap();
            ids.iter()
                .filter_map(|id| {
                    let i = t.inn.get_mut(id).filter(|i| !i.shown)?;
                    i.shown = true;
                    Some((i.k.from.clone(), id.clone()))
                })
                .collect()
        };
        if tell.is_empty() {
            return;
        }
        for (to, id) in tell {
            self.send_to_person(&to, &Frame::Stage { id, stage: "shown".into(), until: None });
        }
        self.together_save();
    }

    // ---- the strip ----

    /// The one state every surface reads (docs/together.md, "The strip").
    pub(super) fn together_strip(&self) -> Value {
        let now = util::now_ms();
        let team = self.team_state();
        let remotes = self.net().map(|n| n.remotes()).unwrap_or_default();
        let mine = self.my_sessions();
        let hosted: HashMap<String, Option<String>> = {
            let st = self.joined.lock().unwrap();
            st.hosted.iter().map(|(id, h)| (id.clone(), h.driver.person().map(str::to_string))).collect()
        };
        let mut people: Vec<Value> = Vec::new();
        if let Some(team) = &team {
            let mut names: Vec<String> =
                team.active().map(|m| m.person.clone()).filter(|p| *p != self.person).collect();
            names.sort();
            names.dedup();
            for p in names {
                let machines: Vec<EndpointId> = team.active().filter(|m| m.person == p).map(|m| m.endpoint).collect();
                let online = machines.iter().any(|m| remotes.get(m).is_some_and(|r| r.online));
                let said: Vec<bool> =
                    machines.iter().filter_map(|m| remotes.get(m)).map(|r| r.presence.has(together::FEATURE)).collect();
                let huddle = if said.is_empty() {
                    "unknown"
                } else if said.iter().any(|b| *b) {
                    "current"
                } else {
                    "old"
                };
                let mut sessions = Vec::new();
                for m in &machines {
                    let Some(r) = remotes.get(m).filter(|r| r.online) else { continue };
                    for s in &r.presence.sessions {
                        if s.status == "offline" || s.agent == "cli" {
                            continue;
                        }
                        sessions.push(json!({
                            "session": s.activity,
                            "label": together::plain(s.label.as_deref().unwrap_or(&s.name), together::MAX_LABEL),
                            "agent": crate::agent::display_name(&s.agent),
                            "status": s.status,
                        }));
                    }
                }
                people.push(json!({ "name": p, "online": online, "huddle": huddle, "sessions": sessions }));
            }
        }
        let t = self.together.lock().unwrap();
        // Sessions where something together happens: this person's that someone looks at, and the one they look at.
        let mut sessions: Vec<Value> = Vec::new();
        let writers = |s: &str| -> Vec<String> {
            let mut w: Vec<String> =
                t.marks.iter().filter(|((x, _), u)| x == s && **u > now).map(|((_, p), _)| p.clone()).collect();
            w.sort();
            w
        };
        for (_, id, label, _) in &mine {
            let follows: Vec<String> = t.follows.get(id).map(|f| f.keys().cloned().collect()).unwrap_or_default();
            let asked: Vec<String> =
                t.out.values().filter(|o| o.k.session == *id && !settled(&o.stage)).map(|o| o.k.to.clone()).collect();
            if follows.is_empty() && asked.is_empty() && !hosted.contains_key(id) {
                continue;
            }
            sessions.push(json!({
                "session": id, "label": label, "host": self.person, "mine": true,
                "drives": hosted.get(id).cloned().flatten().unwrap_or_else(|| self.person.clone()),
                "follows": follows, "writing": writers(id), "asked": asked,
            }));
        }
        if let Some(l) = &t.looking {
            let room = t.room.as_ref().filter(|r| r.session == l.session);
            let mut writing: Vec<String> = writers(&l.session);
            if let Some(r) = room {
                for w in &r.writing {
                    if !writing.contains(w) && *w != self.person {
                        writing.push(w.clone());
                    }
                }
            }
            sessions.push(json!({
                "session": l.session, "label": l.label, "host": l.host, "mine": false,
                "drives": room.map(|r| r.drives.clone().unwrap_or_else(|| l.host.clone())),
                "follows": room.map(|r| r.follows.clone()).unwrap_or_default(),
                "writing": writing,
                "state": match room { Some(r) if r.ok => "in", Some(_) => "refused", None => "waiting" },
                "why": room.and_then(|r| r.why.clone()),
                "since": l.since,
            }));
        }
        let mut waits: Vec<&In> = t.inn.values().filter(|i| i.waits(now)).collect();
        waits.sort_by_key(|i| -i.k.at);
        let mut waits: Vec<Value> = waits
            .into_iter()
            .map(|i| {
                let k = &i.k;
                let (line, keys) = if k.kind == "share" {
                    (
                        format!("{} asks to look at {} with you{}", k.from, k.label, colon(&k.words)),
                        json!([{ "key": "1", "answer": "share", "label": "share it", "window": true },
                               { "key": "3", "answer": "not_now", "label": "not now" }]),
                    )
                } else {
                    (
                        format!("{} asks you to look at {}{}", k.from, k.label, colon(&k.words)),
                        json!([{ "key": "1", "answer": "look", "label": "look" },
                               { "key": "2", "answer": "later", "label": "in 10 minutes" },
                               { "key": "3", "answer": "not_now", "label": "not now" }]),
                    )
                };
                json!({
                    "id": k.id, "kind": k.kind, "from": k.from, "host": k.host, "session": k.session,
                    "label": k.label, "words": k.words, "at": k.at, "line": line, "keys": keys,
                    "also": if k.kind == "knock" { json!([{ "answer": "on_my_way", "label": "on my way" }]) } else { json!([]) },
                    "said": if i.stage == "on_my_way" { json!("on my way") } else { Value::Null },
                })
            })
            .collect();
        let mut asked: Vec<&Out> =
            t.out.values().filter(|o| !settled(&o.stage) || now - o.stage_at < 10 * 60_000).collect();
        asked.sort_by_key(|o| -o.k.at);
        let mut asked: Vec<Value> = asked
            .into_iter()
            .take(20)
            .map(|o| {
                let can: Vec<&str> = if settled(&o.stage) { vec![] } else { vec!["withdraw", "instead"] };
                json!({
                    "id": o.k.id, "kind": o.k.kind, "to": o.k.to, "session": o.k.session, "label": o.k.label,
                    "words": o.k.words, "at": o.k.at, "stage": o.stage, "since": o.stage_at, "until": o.until,
                    "line": stage_line(o, now), "can": can,
                })
            })
            .collect();
        let writing = t.writing.as_ref().map(|w| w.session.clone());
        let notes: Vec<String> = t.notes.iter().map(|(_, l)| l.clone()).collect();
        let quiet = t.quiet;
        let seq = t.seq;
        drop(t);
        let writing = writing.map(|s| {
            let seen = self.seen_by(&s);
            let line = if seen.is_empty() {
                "Nobody else is in this session.".to_string()
            } else {
                format!(
                    "{} {} that you are writing, not the words.",
                    and_list(&seen),
                    if seen.len() == 1 { "sees" } else { "see" }
                )
            };
            json!({ "session": s, "seen_by": seen, "line": line })
        });
        self.ask_strip(&mut waits, &mut asked, now);
        self.fine_strip(&mut waits);
        self.offer_strip(&mut waits);
        let old: Vec<String> = people
            .iter()
            .filter(|p| p["huddle"] == "old")
            .map(|p| {
                format!(
                    "{}'s Huddle is too old for knocks and marks: knocks reach them as a message.",
                    p["name"].as_str().unwrap_or("")
                )
            })
            .collect();
        json!({
            "v": 1, "seq": seq, "at": now, "me": self.person, "machine": self.machine,
            "people": people, "sessions": sessions, "waits": waits, "asked": asked,
            "writing": writing, "quiet": quiet, "notes": notes.into_iter().chain(old).collect::<Vec<_>>(),
        })
    }
}

fn colon(words: &str) -> String {
    if words.is_empty() { String::new() } else { format!(": {words}") }
}

fn and_list(names: &[String]) -> String {
    match names {
        [] => String::new(),
        [a] => a.clone(),
        [a @ .., b] => format!("{} and {b}", a.join(", ")),
    }
}

/// The ids of the knocks a strip shows as waiting.
pub(super) fn waits_in(strip: &Value) -> Vec<String> {
    strip["waits"]
        .as_array()
        .map(|w| w.iter().filter_map(|x| x["id"].as_str().map(str::to_string)).collect())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_program_started_by_an_agent_is_not_a_person() {
        // A child with an agent's marker of its own is found by its own environment, once it runs (after exec).
        let mut child = std::process::Command::new("sleep").arg("5").env("CLAUDECODE", "1").spawn().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(300));
        let found = agent_ancestor(Some(child.id() as i32));
        let _ = child.kill();
        let _ = child.wait();
        #[cfg(target_os = "linux")]
        assert!(found.is_some(), "{found:?}");
        #[cfg(not(target_os = "linux"))]
        assert!(found.is_none());
        #[cfg(target_os = "linux")]
        assert!(agent_ancestor(None).is_some());
    }
}
