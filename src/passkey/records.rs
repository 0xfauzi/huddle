//! The records of team entries a person confirms with a passkey on a computer without a screen (DESIGN.md 2.2, 4.7):
//! a project entry that lets more people or computers in, and the team's metadata when it moves the relay. The asking
//! computer writes the record before it publishes the entry; every computer that folds the team state builds the same
//! bytes from the entry and its own state, and checks the proof against them. Each record names the entry by the hash
//! of its signature, so a proof belongs to that entry only.

use super::{Stamp, record_bytes, sha256_hex};
use crate::{
    project::ProjectEntry,
    team::{Member, Meta, Signed, TeamState},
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
    let added_repos: Vec<&String> = b.repos.iter().filter(|r| before.is_none_or(|x| !x.repos.contains(r))).collect();
    let added_admins: Vec<&String> = b.admins.iter().filter(|a| before.is_none_or(|x| !x.admins.contains(a))).collect();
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

/// One computer a removal takes out, as its record lists it: whose, which, and the hash of the member entry's
/// signature, so a proof belongs to those entries only.
fn removed(e: &Signed<Member>) -> Value {
    json!({ "person": e.body.person, "machine": e.body.machine, "endpoint": e.body.endpoint.to_string(),
            "entry": sha256_hex(e.sig.as_bytes()) })
}

/// The record of taking computers out of the team (one person's, signed by `by` together), as the confirm page shows
/// it.
pub fn remove(
    team: &TeamState,
    by: &EndpointId,
    entries: &[Signed<Member>],
    stamp: &Stamp,
    rp: &str,
) -> Result<Vec<u8>, String> {
    let out: Vec<Value> = entries.iter().map(removed).collect();
    remove_listing(team, by, out, stamp, rp)
}

fn remove_listing(
    team: &TeamState,
    by: &EndpointId,
    out: Vec<Value>,
    stamp: &Stamp,
    rp: &str,
) -> Result<Vec<u8>, String> {
    if out.is_empty() || out.len() > 64 {
        return Err("a removal lists one to 64 computers".into());
    }
    let mut r = head(team, by, "remove", stamp, rp);
    r.insert("what".into(), json!({ "out": out }));
    r.insert("object".into(), Value::Null);
    record_bytes(&Value::Object(r))
}

/// The record a removal's proof must be over for the member entry `e`, given the record the proof carries (`got`):
/// that record's list of computers, which must hold `e` exactly as it is signed. The others it lists were taken out
/// in the same confirmation; the person saw all of them.
pub fn remove_for(
    team: &TeamState,
    e: &Signed<Member>,
    got: &Value,
    stamp: &Stamp,
    rp: &str,
) -> Result<Vec<u8>, String> {
    if e.body.active {
        return Err("it is not a removal".into());
    }
    let out = got.get("what").and_then(|w| w.get("out")).and_then(Value::as_array).cloned().unwrap_or_default();
    if !out.contains(&removed(e)) {
        return Err("its confirmation names other computers".into());
    }
    remove_listing(team, &e.by, out, stamp, rp)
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
