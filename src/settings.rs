//! The settings of config.toml that Huddle's page shows and changes (DESIGN.md, "The page's actions"): each one's
//! value, whether a change to it gives teammates more (and so goes through Huddle's window), and whether the daemon
//! reads it only at start. Changes are written into the file as it is, so comments, the order of keys and keys this
//! version does not know stay as they were.

use crate::{
    config::{Config, MAX_GRANT_HOURS, MAX_HISTORY_DAYS, Policy, Show},
    paths, util,
};
use anyhow::{Result, anyhow, bail};
use serde_json::{Value, json};

/// A setting the page may change.
pub struct Setting {
    /// Its key in config.toml, dotted (`activity.keep_days`).
    pub key: &'static str,
    /// The daemon reads it only at start: a change takes a restart.
    pub restart: bool,
}

/// Every setting the page may change, but `inbound.people.<name>` (one per person, see `person_key`).
pub const SETTINGS: &[Setting] = &[
    Setting { key: "inbound.default", restart: false },
    Setting { key: "share_paths", restart: false },
    Setting { key: "share_unmanaged", restart: false },
    Setting { key: "activity.capture", restart: false },
    Setting { key: "activity.keep_days", restart: false },
    Setting { key: "activity.max_events", restart: false },
    Setting { key: "activity.overlap_minutes", restart: false },
    Setting { key: "grants.max_hours", restart: false },
    Setting { key: "history.keep_days", restart: false },
    Setting { key: "lan", restart: true },
    Setting { key: "port", restart: true },
    Setting { key: "debug_log", restart: true },
    Setting { key: "tray", restart: true },
    Setting { key: "guide_seen", restart: false },
    Setting { key: "notify.show", restart: false },
    Setting { key: "notify.quiet_until", restart: false },
    Setting { key: "notify.tell_quiet", restart: false },
    Setting { key: "notify.finished", restart: false },
];

/// The longest quiet the page may set (a choice: until tomorrow morning, from any time today).
pub const QUIET_MAX_MS: i64 = 36 * 3600 * 1000;

fn show_word(s: Show) -> &'static str {
    match s {
        Show::Names => "names",
        Show::Words => "words",
        Show::Plain => "plain",
        Show::Off => "off",
    }
}

fn shows(b: bool) -> &'static str {
    if b { "shows" } else { "does not show" }
}

/// The most changes one request carries (a choice: more than the page shows at once).
pub const MAX_CHANGES: usize = 32;

/// What of a project reaches this computer's screen: `notify.projects.<project>.<what>`.
pub const PROJECT_FIELDS: &[&str] = &["waits", "finished", "asks", "answers", "mute", "quiet_from", "quiet_to"];

/// The project and the field a `notify.projects.<project>.<what>` key names.
pub fn project_key(key: &str) -> Option<(&str, &str)> {
    let (p, f) = key.strip_prefix("notify.projects.")?.split_once('.')?;
    (!p.is_empty() && p.len() <= 64 && util::slug(p) == p && PROJECT_FIELDS.contains(&f)).then_some((p, f))
}

fn project_value(c: &Config, p: &str, f: &str) -> Value {
    let n = c.notify.projects.get(p).cloned().unwrap_or_default();
    match f {
        "waits" => json!(n.waits),
        "finished" => json!(n.finished),
        "asks" => json!(n.asks),
        "answers" => json!(n.answers),
        "mute" => json!(n.mute),
        "quiet_from" => json!(crate::config::clock(&n.quiet_from)),
        _ => json!(n.quiet_to),
    }
}

/// The person a `inbound.people.<name>` key names.
pub fn person_key(key: &str) -> Option<&str> {
    key.strip_prefix("inbound.people.").filter(|p| !p.is_empty() && p.len() <= 64 && util::slug(p) == *p)
}

fn setting(key: &str) -> Option<&'static Setting> {
    static PERSON: Setting = Setting { key: "inbound.people", restart: false };
    static PROJECT: Setting = Setting { key: "notify.projects", restart: false };
    if person_key(key).is_some() {
        return Some(&PERSON);
    }
    if project_key(key).is_some() {
        return Some(&PROJECT);
    }
    SETTINGS.iter().find(|s| s.key == key)
}

/// Whether a change to `key` takes a restart.
pub fn needs_restart(key: &str) -> bool {
    setting(key).is_some_and(|s| s.restart)
}

fn policy_word(p: Policy) -> &'static str {
    match p {
        Policy::Accept => "accept",
        Policy::Hold => "hold",
        Policy::Refuse => "refuse",
    }
}

/// How much a policy lets in: refuse, hold, accept.
fn policy_rank(p: Policy) -> u8 {
    match p {
        Policy::Refuse => 0,
        Policy::Hold => 1,
        Policy::Accept => 2,
    }
}

/// Whether an end-to-end test of something else counts the page's guide as shown (`HUDDLE_TEST_GUIDE_SEEN`), so that
/// none comes over its pages. Debug builds only, as `paths::test_no_feature`.
fn guide_seen_in_tests() -> bool {
    #[cfg(debug_assertions)]
    let seen = paths::env_var_os("TEST_GUIDE_SEEN").is_some();
    #[cfg(not(debug_assertions))]
    let seen = false;
    seen
}

/// The value of `key` in `c`, as the page reads it. `inbound.people.<name>` with no entry of its own: null.
pub fn value(c: &Config, key: &str) -> Value {
    if let Some(p) = person_key(key) {
        return c.inbound.people.get(p).map_or(Value::Null, |p| json!(policy_word(*p)));
    }
    if let Some((p, f)) = project_key(key) {
        return project_value(c, p, f);
    }
    match key {
        "inbound.default" => json!(policy_word(c.inbound.default)),
        "share_paths" => json!(c.share_paths),
        "share_unmanaged" => json!(c.share_unmanaged),
        "activity.capture" => json!(c.activity.capture),
        "activity.keep_days" => json!(c.activity.keep_days),
        "activity.max_events" => json!(c.activity.max_events),
        "activity.overlap_minutes" => json!(c.activity.overlap_minutes),
        "grants.max_hours" => json!(c.grants.max_hours),
        "history.keep_days" => json!(c.history.keep_days),
        "lan" => json!(c.lan),
        "port" => json!(c.port.unwrap_or(0)),
        "debug_log" => json!(c.debug_log),
        "tray" => json!(c.tray),
        "guide_seen" => json!(c.guide_seen || guide_seen_in_tests()),
        "notify.show" => json!(show_word(c.notify.show)),
        "notify.quiet_until" => json!(c.notify.quiet_until),
        "notify.tell_quiet" => json!(c.notify.tell_quiet),
        "notify.finished" => json!(c.notify.finished),
        _ => Value::Null,
    }
}

/// Every setting's value in `c`, and each person's own delivery entry.
pub fn values(c: &Config) -> serde_json::Map<String, Value> {
    let mut out: serde_json::Map<String, Value> =
        SETTINGS.iter().map(|s| (s.key.to_string(), value(c, s.key))).collect();
    for (p, policy) in &c.inbound.people {
        out.insert(format!("inbound.people.{p}"), json!(policy_word(*policy)));
    }
    for p in c.notify.projects.keys() {
        for f in PROJECT_FIELDS {
            out.insert(format!("notify.projects.{p}.{f}"), project_value(c, p, f));
        }
    }
    out
}

/// One change, checked: the key, the value to write (`None`: take the entry out, for a person's delivery), and what
/// it does in words.
#[derive(Debug, Clone)]
pub struct Change {
    pub key: String,
    pub value: Option<toml_edit::Value>,
    /// It gives teammates more than before (see `raises`).
    pub raises: bool,
    /// What the change does, in plain words, for the window and the reply.
    pub said: String,
}

fn number(v: &Value, key: &str, max: u64) -> Result<u64> {
    let n = v.as_u64().ok_or_else(|| anyhow!("{key} takes a whole number"))?;
    if n > max {
        bail!("{key} is at most {max}");
    }
    Ok(n)
}

fn flag(v: &Value, key: &str) -> Result<bool> {
    v.as_bool().ok_or_else(|| anyhow!("{key} takes true or false"))
}

fn policy(v: &Value, key: &str) -> Result<Policy> {
    match v.as_str() {
        Some("accept") => Ok(Policy::Accept),
        Some("hold") => Ok(Policy::Hold),
        Some("refuse") => Ok(Policy::Refuse),
        _ => bail!("{key} takes accept, hold or refuse"),
    }
}

fn delivery(p: Policy) -> &'static str {
    match p {
        Policy::Accept => "delivered at once",
        Policy::Hold => "held for you",
        Policy::Refuse => "refused",
    }
}

fn on_off(b: bool) -> &'static str {
    if b { "on" } else { "off" }
}

/// Checks a change to `key` against `now` (the config as it is), and says what it does. A change gives teammates more,
/// and so `raises`, when it lets more of their messages through, shows them more of this computer, keeps what they can
/// ask this computer for longer (its activity log, and the kept turns a guest of a live session gets), makes a longer
/// grant possible, or lets this computer be found on the local network.
pub fn check(now: &Config, key: &str, v: &Value) -> Result<Change> {
    let int = |n: u64| Some(toml_edit::Value::from(n as i64));
    let (value, raises, said) = if let Some(person) = person_key(key) {
        let before = now.policy_for(person);
        if v.is_null() {
            let after = now.inbound.default;
            (
                None,
                policy_rank(after) > policy_rank(before),
                format!("Messages from {person}'s agents follow the rule for everyone: {}.", delivery(after)),
            )
        } else {
            let after = policy(v, key)?;
            (
                Some(toml_edit::Value::from(policy_word(after))),
                policy_rank(after) > policy_rank(before),
                format!("Messages from {person}'s agents to yours are {}.", delivery(after)),
            )
        }
    } else if let Some((p, f)) = project_key(key) {
        // Only this computer's screen: nothing here reaches a teammate, so nothing raises.
        match f {
            "quiet_from" | "quiet_to" => {
                let t = v.as_str().map(str::trim).ok_or_else(|| anyhow!("{key}: expected a time, as 22:00"))?;
                if !t.is_empty() && crate::config::minutes(t).is_none() {
                    bail!("{} is not a time of day: write it as 22:00 or 10pm.", util::one_line(t, 16));
                }
                // Kept and said as the time it means.
                let t = crate::config::clock(t);
                let said = match (f, t.is_empty()) {
                    (_, true) => format!("{p} has no quiet hours on this computer's screen."),
                    ("quiet_from", false) => format!("{p} is quiet on this computer's screen every day from {t}."),
                    _ => format!("{p} is quiet on this computer's screen every day until {t}."),
                };
                (if t.is_empty() { None } else { Some(toml_edit::Value::from(t)) }, false, said)
            }
            _ => {
                let b = flag(v, key)?;
                let said = match (f, b) {
                    ("mute", true) => {
                        format!("Nothing of {p} shows on this computer's screen. Its page still has all of it.")
                    }
                    ("mute", false) => format!("{p} shows on this computer's screen again, as you chose."),
                    ("waits", b) => format!("What waits for you in {p} {} on this computer's screen.", shows(b)),
                    ("finished", b) => format!(
                        "A session of yours in {p} that finishes its turn {} on this computer's screen.",
                        shows(b)
                    ),
                    ("answers", b) => format!(
                        "Work you asked for in {p} that is blocked, finished or declined {} on this computer's screen.",
                        shows(b)
                    ),
                    (_, b) => format!(
                        "Someone who asks you to look at or join a session in {p} {} on this computer's screen.",
                        shows(b)
                    ),
                };
                (Some(b.into()), false, said)
            }
        }
    } else {
        match key {
            "inbound.default" => {
                let after = policy(v, key)?;
                (
                    Some(toml_edit::Value::from(policy_word(after))),
                    policy_rank(after) > policy_rank(now.inbound.default),
                    format!(
                        "Messages from teammates' agents to yours are {}, unless a person has a rule of their own.",
                        delivery(after)
                    ),
                )
            }
            "share_paths" => {
                let b = flag(v, key)?;
                (
                    Some(b.into()),
                    b && !now.share_paths,
                    if b {
                        "Teammates see the full folder your sessions run in.".into()
                    } else {
                        "Teammates see the last folder and the branch of where your sessions run, not the full path."
                            .into()
                    },
                )
            }
            "share_unmanaged" => {
                let b = flag(v, key)?;
                (
                    Some(b.into()),
                    b && !now.share_unmanaged,
                    if b {
                        "Claude Code sessions started without Huddle are shown to teammates.".into()
                    } else {
                        "Claude Code sessions started without Huddle are not shown to teammates.".into()
                    },
                )
            }
            "activity.capture" => {
                let b = flag(v, key)?;
                (
                    Some(b.into()),
                    b && !now.activity.capture,
                    format!(
                        "What your sessions do (tools used and files touched, never their text) is logged and shown to who may see the session: {}.",
                        on_off(b)
                    ),
                )
            }
            "activity.keep_days" => {
                let n = number(v, key, 3650)?;
                let before = u64::from(now.activity.keep_days);
                let more = n > before;
                let said = if more {
                    format!(
                        "The activity log keeps {n} days, not {before}: teammates who may see a session of yours, and \
                         those who join later, can read what it did (tools used and files touched, never their text) \
                         for up to {n} days. What was already deleted stays deleted."
                    )
                } else {
                    format!("The activity log keeps {n} days.")
                };
                (int(n), more, said)
            }
            "activity.max_events" => {
                let n = number(v, key, 10_000_000)?;
                let before = now.activity.max_events as u64;
                let more = n > before;
                let said = if more {
                    format!(
                        "The activity log keeps at most {n} events, not {before}: teammates who may see a session of \
                         yours, and those who join later, can read further back in what it did (tools used and files \
                         touched, never their text). What was already deleted stays deleted."
                    )
                } else {
                    format!("The activity log keeps at most {n} events.")
                };
                (int(n), more, said)
            }
            "activity.overlap_minutes" => {
                let n = number(v, key, 24 * 60)?;
                (
                    int(n),
                    false,
                    format!("Two sessions are changing the same file when they touch it within {n} minutes."),
                )
            }
            "grants.max_hours" => {
                let n = number(v, key, u64::from(MAX_GRANT_HOURS))?;
                if n == 0 {
                    bail!("grants.max_hours is at least 1");
                }
                (int(n), n > u64::from(now.grants.max_hours), format!("Access you give lasts at most {n} hours."))
            }
            "history.keep_days" => {
                let n = number(v, key, u64::from(MAX_HISTORY_DAYS))?;
                let before = u64::from(now.history.keep_days.min(MAX_HISTORY_DAYS));
                let more = n > before;
                (
                    int(n),
                    more,
                    if n == 0 {
                        "Huddle keeps no turns of sessions here, and deletes those it kept.".into()
                    } else if more {
                        format!(
                            "Huddle keeps the turns of sessions you were in for {n} days on this computer, not \
                             {before}. People who join a live session of yours shared from its start are sent its kept \
                             turns (prompts, replies, tools and files changed), so they can read up to {n} days back."
                        )
                    } else {
                        format!(
                            "Huddle keeps the turns of sessions you were in for {n} days, on this computer. Only people \
                             who join a live session of yours are sent any."
                        )
                    },
                )
            }
            "lan" => {
                let b = flag(v, key)?;
                (
                    Some(b.into()),
                    b && !now.lan,
                    if b {
                        "Huddle looks for teammates on this local network, and other computers on it can see this one is there.".into()
                    } else {
                        "Huddle does not look for teammates on this local network.".into()
                    },
                )
            }
            "port" => {
                let n = number(v, key, u64::from(u16::MAX))?;
                (
                    int(n),
                    false,
                    if n == 0 {
                        "Teammates reach this computer on any free port.".into()
                    } else {
                        format!("Teammates reach this computer on UDP port {n}.")
                    },
                )
            }
            "debug_log" => {
                let b = flag(v, key)?;
                (
                    Some(b.into()),
                    false,
                    format!("A debug log of the network is written on this computer: {}.", on_off(b)),
                )
            }
            "tray" => {
                let b = flag(v, key)?;
                (Some(b.into()), false, format!("Huddle shows in the menu bar: {}.", on_off(b)))
            }
            "guide_seen" => {
                let b = flag(v, key)?;
                let said = if b { "has been shown on this computer" } else { "comes by itself again" };
                (Some(b.into()), false, format!("The page's guide {said}."))
            }
            "notify.show" => {
                let w = v.as_str().ok_or_else(|| anyhow!("{key}: expected names, words, plain or off"))?;
                let after = match w {
                    "names" => Show::Names,
                    "words" => Show::Words,
                    "plain" => Show::Plain,
                    "off" => Show::Off,
                    _ => bail!("{key}: expected names, words, plain or off"),
                };
                (
                    Some(toml_edit::Value::from(show_word(after))),
                    false,
                    match after {
                        Show::Names => {
                            "What is for you shows on this computer's screen with who and what, not the words anyone \
                             wrote."
                                .into()
                        }
                        Show::Words => {
                            "What is for you shows on this computer's screen with who and what, and the words: a \
                             message, a command to approve."
                                .into()
                        }
                        Show::Plain => {
                            "What is for you shows on this computer's screen without its words: only that something \
                             waits."
                                .into()
                        }
                        Show::Off => {
                            "Nothing shows on this computer's screen; Huddle's page still counts what waits.".into()
                        }
                    },
                )
            }
            "notify.quiet_until" => {
                let n = v.as_i64().filter(|n| *n >= 0).ok_or_else(|| anyhow!("{key}: expected a time"))?;
                let now = util::now_ms();
                // Quiet for at most a day and a half (a choice: "until tomorrow" is the longest the page offers).
                if n > now + QUIET_MAX_MS {
                    bail!("Quiet can last until tomorrow at the latest.");
                }
                let n = if n <= now { 0 } else { n };
                (
                    Some(toml_edit::Value::from(n)),
                    false,
                    if n == 0 {
                        "What is for you shows on this computer's screen again.".into()
                    } else {
                        format!("Nothing shows on this computer's screen until {}.", crate::render::hhmm(n))
                    },
                )
            }
            "notify.tell_quiet" => {
                let b = flag(v, key)?;
                (
                    Some(b.into()),
                    b && !now.notify.tell_quiet,
                    if b {
                        "Teammates who write to you while it is quiet are told until when.".into()
                    } else {
                        "Teammates who write to you while it is quiet are not told so.".into()
                    },
                )
            }
            "notify.finished" => {
                let b = flag(v, key)?;
                (
                    Some(b.into()),
                    false,
                    format!(
                        "A session of yours in no project that finishes its turn {} on this computer's screen.",
                        shows(b)
                    ),
                )
            }
            _ => bail!("{} is not a setting the page changes", util::one_line(key, 64)),
        }
    };
    Ok(Change { key: key.to_string(), value, raises, said })
}

/// The config file's text with `changes` made, keeping everything else as written. Refuses a file that does not read,
/// and a result that would not (so nothing is ever written that Huddle cannot read back).
pub fn edit(text: &str, changes: &[Change]) -> Result<String> {
    let file = paths::config();
    let mut doc: toml_edit::DocumentMut = text.parse().map_err(|e| anyhow!("fix {} first: {e}", file.display()))?;
    toml::from_str::<Config>(text).map_err(|e| anyhow!("fix {} first: {e}", file.display()))?;
    for c in changes {
        let parts: Vec<&str> = match person_key(&c.key) {
            Some(p) => vec!["inbound", "people", p],
            None => c.key.split('.').collect(),
        };
        let (last, tables) = parts.split_last().expect("a key has a name");
        let mut at: &mut dyn toml_edit::TableLike = doc.as_table_mut();
        for t in tables {
            let entry = at.entry(t).or_insert(toml_edit::table());
            at = entry.as_table_like_mut().ok_or_else(|| anyhow!("fix {} first: `{t}` is a table", file.display()))?;
        }
        match &c.value {
            // A key already there keeps its place, the comments above it and the one after its value.
            Some(v) => match at.get_mut(last).and_then(|i| i.as_value_mut()) {
                Some(old) => {
                    let decor = old.decor().clone();
                    *old = v.clone();
                    *old.decor_mut() = decor;
                }
                None => {
                    at.insert(last, toml_edit::Item::Value(v.clone()));
                }
            },
            None => {
                at.remove(last);
            }
        }
    }
    let out = doc.to_string();
    toml::from_str::<Config>(&out).map_err(|e| anyhow!("the change would not read back: {e}"))?;
    Ok(out)
}

/// Makes `changes` in the config file. Returns whether the file changed.
pub fn write(changes: &[Change]) -> Result<bool> {
    let file = paths::config();
    let text = match std::fs::read_to_string(&file) {
        Ok(s) => s,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => String::new(),
        Err(e) => return Err(e.into()),
    };
    let out = edit(&text, changes)?;
    if out == text {
        return Ok(false);
    }
    paths::ensure_home()?;
    util::write_atomic(&file, out)?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_change_keeps_comments_order_and_keys_this_version_does_not_know() {
        let text = "# my settings\nperson = \"alex\" # me\nfuture_key = 3\n\n[activity]\n# how long\nkeep_days = 14\n\n[later]\nx = \"y\"\n";
        let now: Config = toml::from_str(text).unwrap();
        let changes = vec![
            check(&now, "activity.keep_days", &json!(30)).unwrap(),
            check(&now, "share_paths", &json!(true)).unwrap(),
            check(&now, "inbound.people.bob", &json!("refuse")).unwrap(),
        ];
        let out = edit(text, &changes).unwrap();
        assert!(out.starts_with("# my settings\nperson = \"alex\" # me\nfuture_key = 3\n"), "{out}");
        assert!(out.contains("# how long\nkeep_days = 30\n"), "{out}");
        assert!(out.contains("[later]\nx = \"y\"\n"), "{out}");
        let c: Config = toml::from_str(&out).unwrap();
        assert_eq!(c.activity.keep_days, 30);
        assert!(c.share_paths);
        assert_eq!(c.policy_for("bob"), Policy::Refuse);
        // Taking a person's own rule out.
        let again = edit(&out, &[check(&c, "inbound.people.bob", &Value::Null).unwrap()]).unwrap();
        assert_eq!(toml::from_str::<Config>(&again).unwrap().policy_for("bob"), Policy::Hold);
    }

    #[test]
    fn more_for_teammates_is_told_apart_from_less() {
        let now = Config::default();
        let raises = |k: &str, v: Value| check(&now, k, &v).unwrap().raises;
        // The defaults: hold, no full paths, capture on, 8 hours, LAN on.
        assert!(!raises("inbound.default", json!("refuse")));
        assert!(!raises("inbound.default", json!("hold")), "the same is not more");
        assert!(raises("inbound.default", json!("accept")));
        assert!(raises("share_paths", json!(true)));
        assert!(!raises("share_paths", json!(false)));
        assert!(raises("share_unmanaged", json!(true)));
        assert!(raises("grants.max_hours", json!(9)));
        assert!(!raises("grants.max_hours", json!(2)));
        assert!(!raises("activity.capture", json!(false)));
        assert!(!raises("lan", json!(false)));
        // Teammates ask this computer for what its activity log keeps, and guests of a live session get its kept turns.
        // The defaults: 14 days, 50,000 events, 30 days.
        for (k, same) in [("activity.keep_days", 14), ("activity.max_events", 50_000), ("history.keep_days", 30)] {
            assert!(raises(k, json!(same + 1)), "{k} up");
            assert!(!raises(k, json!(same)) && !raises(k, json!(same - 1)) && !raises(k, json!(0)), "{k} down");
        }
        let said = check(&now, "activity.keep_days", &json!(90)).unwrap().said;
        assert!(said.contains("90 days, not 14") && said.contains("teammates"), "{said}");
        // More days than count (a hand-written file) are no fewer than the most the page takes.
        let year = Config { history: crate::config::HistoryConfig { keep_days: 1000 }, ..Config::default() };
        assert!(!check(&year, "history.keep_days", &json!(MAX_HISTORY_DAYS)).unwrap().raises);
        // Each computer works out overlaps for itself, from what it may see anyway; the rest stay on this computer.
        for (k, v) in [
            ("activity.overlap_minutes", json!(1000)),
            ("port", json!(4000)),
            ("debug_log", json!(true)),
            ("tray", json!(true)),
            ("guide_seen", json!(true)),
        ] {
            assert!(!raises(k, v), "{k}");
        }
        let held = Config { inbound: crate::config::Inbound { default: Policy::Hold, ..Default::default() }, ..now };
        assert!(check(&held, "inbound.default", &json!("accept")).unwrap().raises);
        assert!(check(&held, "inbound.people.bob", &json!("accept")).unwrap().raises);
        assert!(!check(&held, "inbound.people.bob", &json!("refuse")).unwrap().raises);
    }

    #[test]
    fn what_is_not_a_setting_or_not_its_kind_is_refused() {
        let now = Config::default();
        for (k, v) in [
            ("person", json!("eve")),
            ("folders", json!({})),
            ("share_paths", json!("yes")),
            ("grants.max_hours", json!(0)),
            ("grants.max_hours", json!(500)),
            ("history.keep_days", json!(-1)),
            ("port", json!(70000)),
            ("inbound.default", json!("maybe")),
            ("inbound.people.Bob Smith", json!("hold")),
            ("reason", json!(true)),
        ] {
            assert!(check(&now, k, &v).is_err(), "{k} = {v}");
        }
        assert!(needs_restart("lan") && needs_restart("port") && !needs_restart("share_paths"));
        assert!(!needs_restart("guide_seen"));
        assert!(!needs_restart("inbound.people.bob"));
    }

    #[test]
    fn a_file_that_does_not_read_is_left_alone() {
        let now = Config::default();
        let c = check(&now, "lan", &json!(false)).unwrap();
        assert!(edit("lan = [", std::slice::from_ref(&c)).is_err());
        assert!(edit("lan = \"x\"", std::slice::from_ref(&c)).is_err(), "a value of the wrong kind");
        assert!(edit("inbound = 3\n", &[check(&now, "inbound.default", &json!("hold")).unwrap()]).is_err());
    }
}
