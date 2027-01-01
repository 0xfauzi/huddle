//! The check that docs/page-coverage.md stays whole: every command and flag of the program (read from its clap
//! definition) and every setting of config.toml (read from the config types, through serde) has a row there, and no
//! row names a command, flag or setting that is gone. The page is to replace the terminal; this keeps a new command or
//! setting from arriving without anyone deciding where the page does it, or why it needs no screen.

use clap::CommandFactory;
use std::collections::BTreeSet;

const DOC: &str = include_str!("../docs/page-coverage.md");

/// `huddle`, `huddle init`, `huddle init --relay`, ...: every command and every long flag of each, `help` left out.
fn commands() -> BTreeSet<String> {
    fn walk(c: &clap::Command, path: &str, out: &mut BTreeSet<String>) {
        out.insert(path.to_string());
        for a in c.get_arguments() {
            if let Some(l) = a.get_long().filter(|l| *l != "help" && *l != "version") {
                out.insert(format!("{path} --{l}"));
            }
        }
        for s in c.get_subcommands().filter(|s| s.get_name() != "help") {
            walk(s, &format!("{path} {}", s.get_name()), out);
        }
    }
    let mut out = BTreeSet::new();
    walk(&crate::Cli::command(), "huddle", &mut out);
    out
}

/// `config: person`, `config: activity.keep_days`, `config: inbound.people.NAME`, ...: each setting config.toml takes,
/// from a config with every field set, so none is left out for being empty.
fn settings() -> BTreeSet<String> {
    let mut c = crate::config::Config {
        person: Some("NAME".into()),
        machine: Some("NAME".into()),
        port: Some(1),
        debug_log: true,
        guide_seen: true,
        ..Default::default()
    };
    c.folders.insert("PATH".into(), "off".into());
    c.inbound.people.insert("NAME".into(), crate::config::Policy::Hold);
    c.web.origin = Some("https://x".into());
    c.web.port = Some(1);
    c.screen = crate::config::Screen::No;
    c.notify.show = crate::config::Show::Words;
    c.notify.quiet_until = 1;
    c.notify.tell_quiet = true;
    c.notify.finished = true;
    let every = crate::config::ProjectNotify {
        mute: true,
        quiet_from: "22:00".into(),
        quiet_to: "08:00".into(),
        ..Default::default()
    };
    c.notify.projects.insert("NAME".into(), every);
    let v: toml::Value = toml::Value::try_from(&c).expect("config as toml");
    fn walk(v: &toml::Value, path: &str, out: &mut BTreeSet<String>) {
        match v {
            toml::Value::Table(t) => {
                for (k, v) in t {
                    walk(v, &if path.is_empty() { k.clone() } else { format!("{path}.{k}") }, out);
                }
            }
            _ => {
                out.insert(format!("config: {path}"));
            }
        }
    }
    let mut out = BTreeSet::new();
    walk(&v, "", &mut out);
    out
}

/// What the document's rows name: the first cell of each table row, in backticks.
fn rows() -> BTreeSet<String> {
    DOC.lines()
        .filter_map(|l| l.strip_prefix("| `"))
        .filter_map(|l| l.split_once("` |").map(|(k, _)| k.to_string()))
        .collect()
}

#[test]
fn every_command_flag_and_setting_has_a_row() {
    let rows = rows();
    let want: BTreeSet<String> = commands().into_iter().chain(settings()).collect();
    let missing: Vec<&String> = want.difference(&rows).collect();
    assert!(
        missing.is_empty(),
        "docs/page-coverage.md has no row for these: say where on the page each is done, or why it needs no \
         screen:\n{}",
        missing.iter().map(|m| format!("| `{m}` | ... |")).collect::<Vec<_>>().join("\n")
    );
    let gone: Vec<&String> = rows
        .iter()
        .filter(|r| r.starts_with("huddle") || r.starts_with("config: "))
        .filter(|r| !want.contains(*r))
        // the stand-in for Claude Code that the tests start is only in debug builds on Unix (main.rs)
        .filter(|r| cfg!(all(debug_assertions, unix)) || !r.starts_with("huddle fake-claude-"))
        .collect();
    assert!(gone.is_empty(), "docs/page-coverage.md has rows for what the program no longer has:\n{gone:?}");
}
