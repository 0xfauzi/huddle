//! The records of team entries a person confirms with a passkey on a computer without a screen (DESIGN.md 2.2, 4.7):
//! a project entry that lets more people or computers in, and the team's metadata when it moves the relay. The asking
//! computer writes the record before it publishes the entry; every computer that folds the team state builds the same
//! bytes from the entry and its own state, and checks the proof against them. Each record names the entry by the hash
//! of its signature, so a proof belongs to that entry only.

use super::{Stamp, record_bytes, sha256_hex};
use crate::{
    project::ProjectEntry,
    team::{Meta, Signed, TeamState},
};
use iroh::EndpointId;
use serde_json::{Value, json};

fn machine(team: &TeamState, e: &EndpointId) -> String {
    team.member(e).map(|m| m.machine.clone()).unwrap_or_default()
}

/// The part every record starts with: the team, who confirms, and from which computer.
fn head(team: &TeamState, by: &EndpointId, action: &str, stamp: &Stamp, rp: &str) -> serde_json::Map<String, Value> {
    let person = team.member(by).map(|m| m.person.clone()).unwrap_or_default();
    let v = json!({
        "v": 1,
        "action": action,
        "team": { "id": team.id, "founder": team.founder.to_string(), "name": team.name() },
        "person": person,
        "from": { "endpoint": by.to_string(), "machine": machine(team, by) },
        "checker": "team",
        "nonce": stamp.nonce,
        "made_at": stamp.made_at,
        "expires_at": stamp.expires_at,
        "rp": rp,
    });
    match v {
        Value::Object(m) => m,
        _ => unreachable!(),
    }
}

/// The record of a project entry: the whole project as it will be (the people with their computers, the repositories,
/// the admins), and what it adds to the entry it replaces, as the confirm page shows it.
pub fn project(
    team: &TeamState,
    e: &Signed<ProjectEntry>,
    before: Option<&ProjectEntry>,
    stamp: &Stamp,
    rp: &str,
) -> Result<Vec<u8>, String> {
    let b = &e.body;
    let computers = |pins: &[EndpointId]| -> Vec<String> { pins.iter().map(|p| machine(team, p)).collect() };
    let members: serde_json::Map<String, Value> =
        b.members.iter().map(|(p, pins)| (p.clone(), json!(computers(pins)))).collect();
    let was = |p: &str| before.and_then(|x| x.members.get(p));
    let added_people: Vec<&String> = b.members.keys().filter(|p| was(p).is_none()).collect();
    let added_computers: Vec<String> = b
        .members
        .iter()
        .filter_map(|(p, pins)| was(p).map(|old| (p, pins, old)))
        .flat_map(|(p, pins, old)| {
            pins.iter().filter(|x| !old.contains(x)).map(move |x| format!("{p}/{}", machine(team, x)))
        })
        .collect();
    let added_repos: Vec<&String> =
        b.repos.iter().filter(|r| before.is_none_or(|x| !x.repos.contains(r))).collect();
    let added_admins: Vec<&String> =
        b.admins.iter().filter(|a| before.is_none_or(|x| !x.admins.contains(a))).collect();
    let mut r = head(team, &e.by, "project", stamp, rp);
    r.insert(
        "what".into(),
        json!({
            "project": b.project, "name": b.name, "seq": b.seq, "members": members, "repos": b.repos,
            "admins": b.admins, "archived": b.archived,
            "adds": { "people": added_people, "computers": added_computers, "repos": added_repos,
                      "admins": added_admins, "every_repo": b.repos.is_empty() && before.is_some_and(|x| !x.repos.is_empty()),
                      "unarchives": before.is_some_and(|x| x.archived) && !b.archived },
        }),
    );
    r.insert("object".into(), json!(sha256_hex(e.sig.as_bytes())));
    record_bytes(&Value::Object(r))
}

/// The record of the team's metadata that moves it to another relay (or to none).
pub fn relay(team: &TeamState, m: &Signed<Meta>, stamp: &Stamp, rp: &str) -> Result<Vec<u8>, String> {
    let mut r = head(team, &m.by, "relay", stamp, rp);
    r.insert("what".into(), json!({ "relay": m.body.relay, "name": m.body.name }));
    r.insert("object".into(), json!(sha256_hex(m.sig.as_bytes())));
    record_bytes(&Value::Object(r))
}

/// Whether `next` gives more than `prev` (DESIGN.md 4.7): a person, a computer, a repository or an admin added, every
/// repository where there were some, or the project out of the archive. `prev` is `None` for a project's first entry,
/// which raises when it names anyone but its maker.
pub fn project_raises(prev: Option<&ProjectEntry>, next: &ProjectEntry) -> bool {
    let Some(prev) = prev else { return next.members.len() > 1 };
    next.members.iter().any(|(p, pins)| prev.members.get(p).is_none_or(|old| pins.iter().any(|x| !old.contains(x))))
        || next.repos.iter().any(|r| !prev.repos.contains(r))
        || (next.repos.is_empty() && !prev.repos.is_empty())
        || next.admins.iter().any(|a| !prev.admins.contains(a))
        || (prev.archived && !next.archived)
}
