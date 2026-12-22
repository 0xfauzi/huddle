//! Passkeys in the signed team state (DESIGN.md, "Passkeys"): which computers have a screen only the person reaches,
//! which passkeys belong to whom, and the team's confirm origin.
//!
//! Everything lives in one object of `TeamState` that builds from before it do not know: they read the state and pass
//! the rest on, and newer computers keep theirs, since merging never drops an entry. No entry is ever a new field of
//! `Member`, `Invite` or `Meta` (an older build would drop such an entry: `Signed::verify` re-serializes the body).
//!
//! Merging only checks signatures and who signed, so the state converges on every build. Whether an entry **counts**
//! is worked out from the whole state each time (`screen_trusted`, `confirm_origin`, `counting`), so an entry that
//! arrives late counts from then on, and one whose signer is removed stops counting everywhere at once.

use super::{Assertion, BIND_LABEL, Bound, Expect, MAX_LIFE_MS, Stamp, b64, challenge, parse_record, unb64};
use crate::team::{Signed, TeamState, plausible};
use iroh::{EndpointId, SecretKey};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashSet};

pub const KIND_KIND: &str = "passkey-kind-v1";
pub const ASK_KIND: &str = "passkey-ask-v1";
pub const BIND_KIND: &str = "passkey-bind-v1";
pub const REMOVE_KIND: &str = "passkey-remove-v1";
pub const ORIGIN_KIND: &str = "confirm-origin-v1";
pub const SECOND_KIND: &str = "confirm-second-v1";

/// Counting passkeys per person, at most (a choice).
pub const MAX_PER_PERSON: usize = 8;
/// Entries of each map, at most (as `project::MAX_ENTRIES`).
pub const MAX_ENTRIES: usize = 4096;
/// Bind requests kept per person: the newest.
pub const MAX_ASKS_PER_PERSON: usize = 4;
/// How old a bind request may be when a computer binds it.
pub const ASK_LIFE_MS: i64 = MAX_LIFE_MS;

/// What a computer is: signed by itself (`screen`, `no-screen`, `seen`), or a cap signed by the computer that let it
/// in (`cap-screen`, `cap-no-screen`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Kind {
    pub v: u32,
    pub endpoint: EndpointId,
    pub kind: String,
    pub ts: i64,
}

pub const SCREEN: &str = "screen";
pub const NO_SCREEN: &str = "no-screen";
pub const SEEN: &str = "seen";
pub const CAP_SCREEN: &str = "cap-screen";
pub const CAP_NO_SCREEN: &str = "cap-no-screen";

/// A person's computer asks to bind a passkey made just now: the bind record (base64url) and the passkey's assertion
/// over it, which proves the key is held with user verification. Signed by that computer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BindAsk {
    pub v: u32,
    pub record: String,
    pub assertion: Assertion,
    pub ts: i64,
}

/// One of the person's active member entries when the binding was made.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Pin {
    pub endpoint: EndpointId,
    pub ts: i64,
}

/// A passkey bound to a person, by a computer with a screen: one of the person's own (`own-screen`) or a teammate's who
/// compared the six words (`teammate`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Binding {
    pub v: u32,
    pub ask: Signed<BindAsk>,
    pub route: String,
    pub pinned: Vec<Pin>,
    /// The signer's own member entry then.
    pub signer_ts: i64,
    pub ts: i64,
}

pub const OWN_SCREEN: &str = "own-screen";
pub const TEAMMATE: &str = "teammate";

/// Takes a passkey away. Lowers rights only.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Remove {
    pub v: u32,
    pub person: String,
    pub credential: String,
    pub ts: i64,
}

/// The team's confirm origin: where the confirm and register pages are, and the passkeys' rpId. Setting it turns
/// checking on for the whole team.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct OriginSet {
    pub v: u32,
    pub origin: String,
    pub ts: i64,
}

/// A second person's agreement to an `OriginSet` that changes the origin.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct OriginSecond {
    pub v: u32,
    /// The signature of the `OriginSet`.
    pub entry: String,
    pub ts: i64,
}

/// The team state's passkey part. Each map is keyed by the entry's signature.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct PasskeyState {
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub kinds: BTreeMap<String, Signed<Kind>>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub asks: BTreeMap<String, Signed<BindAsk>>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub bindings: BTreeMap<String, Signed<Binding>>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub removes: BTreeMap<String, Signed<Remove>>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub origins: BTreeMap<String, Signed<OriginSet>>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub seconds: BTreeMap<String, Signed<OriginSecond>>,
}

impl PasskeyState {
    pub fn is_empty(&self) -> bool {
        self.kinds.is_empty()
            && self.asks.is_empty()
            && self.bindings.is_empty()
            && self.removes.is_empty()
            && self.origins.is_empty()
            && self.seconds.is_empty()
    }
}

/// Takes the entries of `other` that `team` lacks, signed by computers ever admitted. Never drops an entry, never
/// depends on order. Returns whether anything was added.
pub fn merge(team: &mut TeamState, other: &PasskeyState) -> bool {
    let admitted = team.admitted();
    let id = team.id.clone();
    fn take<T: Serialize + Clone>(
        mine: &mut BTreeMap<String, Signed<T>>,
        theirs: &BTreeMap<String, Signed<T>>,
        ok: impl Fn(&Signed<T>) -> bool,
    ) -> bool {
        let mut added = false;
        for (k, e) in theirs {
            if mine.len() >= MAX_ENTRIES {
                break;
            }
            if !mine.contains_key(k) && *k == e.sig && ok(e) {
                mine.insert(k.clone(), e.clone());
                added = true;
            }
        }
        added
    }
    let signer = |by: &EndpointId, ts: i64| admitted.contains(by) && plausible(ts);
    let p = &mut team.passkeys;
    let mut changed = take(&mut p.kinds, &other.kinds, |e| signer(&e.by, e.body.ts) && e.verify(&id, KIND_KIND));
    changed |= take(&mut p.asks, &other.asks, |e| signer(&e.by, e.body.ts) && e.verify(&id, ASK_KIND));
    changed |= take(&mut p.bindings, &other.bindings, |e| {
        signer(&e.by, e.body.ts) && e.verify(&id, BIND_KIND) && e.body.ask.verify(&id, ASK_KIND)
    });
    changed |= take(&mut p.removes, &other.removes, |e| signer(&e.by, e.body.ts) && e.verify(&id, REMOVE_KIND));
    changed |= take(&mut p.origins, &other.origins, |e| signer(&e.by, e.body.ts) && e.verify(&id, ORIGIN_KIND));
    changed |= take(&mut p.seconds, &other.seconds, |e| signer(&e.by, e.body.ts) && e.verify(&id, SECOND_KIND));
    if changed {
        prune_asks(team);
    }
    changed
}

/// Keeps the newest `MAX_ASKS_PER_PERSON` bind requests of each computer's person. A binding carries its request, so
/// nothing that counts is lost.
fn prune_asks(team: &mut TeamState) {
    let mut by_person: BTreeMap<String, Vec<(i64, String)>> = BTreeMap::new();
    for (k, a) in &team.passkeys.asks {
        let person = team.member(&a.by).map(|m| m.person.clone()).unwrap_or_default();
        by_person.entry(person).or_default().push((a.body.ts, k.clone()));
    }
    for (_, mut v) in by_person {
        v.sort();
        let extra = v.len().saturating_sub(MAX_ASKS_PER_PERSON);
        for (_, k) in v.into_iter().take(extra) {
            team.passkeys.asks.remove(&k);
        }
    }
}

fn kinds_of<'a>(team: &'a TeamState, ep: &'a EndpointId) -> impl Iterator<Item = &'a Signed<Kind>> {
    team.passkeys.kinds.values().filter(move |k| k.body.endpoint == *ep)
}

/// What `ep` said of itself: `Some(SCREEN)`, `Some(NO_SCREEN)` (which wins for good), `Some(SEEN)` (an updated build
/// that never said more), or `None` (an older build).
pub fn declared(team: &TeamState, ep: &EndpointId) -> Option<&'static str> {
    let own: Vec<&str> = kinds_of(team, ep).filter(|k| k.by == *ep).map(|k| k.body.kind.as_str()).collect();
    if own.contains(&NO_SCREEN) {
        Some(NO_SCREEN)
    } else if own.contains(&SCREEN) {
        Some(SCREEN)
    } else if own.contains(&SEEN) {
        Some(SEEN)
    } else {
        None
    }
}

/// Whether the other computers count `ep` as a computer with a screen that only its person reaches. Never `ep`'s own
/// word alone: it must have declared `screen` and never `no-screen`, be active, and either be the founder, or have been
/// let in by another person's computer (a person's first computer: its word is taken, DESIGN.md, the open hole), or
/// carry a `cap-screen` from the computer of the same person that let it in, which must itself be screen-trusted.
pub fn screen_trusted(team: &TeamState, ep: &EndpointId) -> bool {
    trusted_at(team, ep, &mut HashSet::new())
}

fn trusted_at(team: &TeamState, ep: &EndpointId, seen: &mut HashSet<EndpointId>) -> bool {
    if !seen.insert(*ep) || declared(team, ep) != Some(SCREEN) || !team.is_active(ep) {
        return false;
    }
    if *ep == team.founder {
        return true;
    }
    let Some(adm) = team.admissions.get(&ep.to_string()) else { return false };
    let admitter = adm.by;
    let person = team.member(ep).map(|m| m.person.clone());
    let admitter_person = team.member(&admitter).map(|m| m.person.clone());
    if person != admitter_person {
        return true;
    }
    let caps: Vec<&str> = kinds_of(team, ep).filter(|k| k.by == admitter).map(|k| k.body.kind.as_str()).collect();
    !caps.contains(&CAP_NO_SCREEN) && caps.contains(&CAP_SCREEN) && trusted_at(team, &admitter, seen)
}

/// The team's confirm origin, if it has one. The first `OriginSet` signed by a screen-trusted computer sets it; a
/// later one that names another origin counts only with an `OriginSecond` from a screen-trusted computer of another
/// person. The newest that counts wins.
pub fn confirm_origin(team: &TeamState) -> Option<String> {
    let mut sets: Vec<&Signed<OriginSet>> = team
        .passkeys
        .origins
        .values()
        .filter(|o| o.body.v == 1 && screen_trusted(team, &o.by) && super::confirm_origin_ok(&o.body.origin).is_ok())
        .collect();
    sets.sort_by(|a, b| (a.body.ts, &a.sig).cmp(&(b.body.ts, &b.sig)));
    let mut current: Option<String> = None;
    for s in sets {
        let seconded = || {
            let person = team.member(&s.by).map(|m| m.person.as_str());
            team.passkeys.seconds.values().any(|x| {
                x.body.entry == s.sig
                    && screen_trusted(team, &x.by)
                    && team.member(&x.by).map(|m| m.person.as_str()) != person
            })
        };
        match &current {
            None => current = Some(s.body.origin.clone()),
            Some(c) if *c == s.body.origin => {}
            Some(_) if seconded() => current = Some(s.body.origin.clone()),
            Some(_) => {}
        }
    }
    current
}

/// What a bind request says, once checked.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AskFields {
    pub person: String,
    pub credential: String,
    pub user_id: String,
    pub alg: i64,
    pub key: Vec<u8>,
    pub rp: String,
    pub made_at: i64,
}

impl AskFields {
    pub fn bound(&self) -> Bound {
        Bound {
            credential: self.credential.clone(),
            user_id: self.user_id.clone(),
            alg: self.alg,
            key: self.key.clone(),
        }
    }
}

/// The bind record a computer of the team writes for its person, before the passkey exists: the register page adds
/// `alg`, `credential` and `key`.
pub fn bind_base(team: &TeamState, me: &EndpointId, rp: &str, user_id: &str, nonce: &str, now: i64) -> Value {
    let m = team.member(me);
    serde_json::json!({
        "v": 1,
        "action": "bind",
        "team": { "id": team.id, "founder": team.founder.to_string(), "name": team.name() },
        "person": m.map(|m| m.person.as_str()).unwrap_or_default(),
        "from": { "endpoint": me.to_string(), "machine": m.map(|m| m.machine.as_str()).unwrap_or_default() },
        "rp": rp,
        "user_id": user_id,
        "nonce": nonce,
        "made_at": now,
        "expires_at": now + MAX_LIFE_MS,
    })
}

/// Checks a bind request: its record is a bind record of this team by the computer that signed it, for that computer's
/// person, and the passkey it names signed it with the person present and verified.
pub fn check_ask(team: &TeamState, ask: &Signed<BindAsk>) -> Result<AskFields, String> {
    let bytes = unb64(&ask.body.record, super::MAX_RECORD, "record")?;
    let r = parse_record(&bytes)?;
    let s = |k: &str| r.get(k).and_then(Value::as_str).map(str::to_string);
    let at = |a: &str, b: &str| r.get(a).and_then(|x| x.get(b)).and_then(Value::as_str).map(str::to_string);
    if r.get("v").and_then(Value::as_i64) != Some(1) || s("action").as_deref() != Some("bind") {
        return Err("it is not a bind record".into());
    }
    if at("team", "id").as_deref() != Some(team.id.as_str())
        || at("team", "founder").as_deref() != Some(team.founder.to_string().as_str())
    {
        return Err("its record is of another team".into());
    }
    if at("from", "endpoint").as_deref() != Some(ask.by.to_string().as_str()) {
        return Err("its record names another computer than the one that signed it".into());
    }
    let person = s("person").ok_or("its record names no person")?;
    if team.member(&ask.by).map(|m| m.person.as_str()) != Some(person.as_str()) {
        return Err("its record names another person than its computer's".into());
    }
    let stamp = Stamp::of(&r)?;
    if stamp.expires_at <= stamp.made_at || stamp.expires_at - stamp.made_at > MAX_LIFE_MS {
        return Err("its record's life is longer than 10 minutes".into());
    }
    let alg = r.get("alg").and_then(Value::as_i64).ok_or("its record names no algorithm")?;
    let key = unb64(&s("key").ok_or("its record has no key")?, super::MAX_KEY, "key")?;
    super::public_key(alg, &key)?;
    let credential = s("credential").filter(|c| !c.is_empty()).ok_or("its record has no credential")?;
    unb64(&credential, super::MAX_CREDENTIAL, "credential")?;
    let user_id = s("user_id")
        .filter(|u| unb64(u, 64, "user id").is_ok_and(|b| b.len() == 16))
        .ok_or("its record has no user id")?;
    let rp = s("rp").ok_or("its record names no origin")?;
    super::confirm_origin_ok(&rp)?;
    let fields = AskFields { person, credential, user_id, alg, key, rp, made_at: stamp.made_at };
    super::verify_assertion(
        &ask.body.assertion,
        &fields.bound(),
        &Expect { origin: &fields.rp, challenge: challenge(BIND_LABEL, &bytes) },
    )?;
    Ok(fields)
}

/// Whether `ep` is active and still holds the member entry of time `ts`.
fn holds_entry(team: &TeamState, ep: &EndpointId, ts: i64) -> bool {
    team.is_active(ep) && team.member(ep).is_some_and(|m| m.ts == ts)
}

/// Why a binding does not count, if it does not. `origin` is the team's confirm origin now.
pub fn binding_fault(team: &TeamState, b: &Signed<Binding>, origin: &str) -> Option<String> {
    let f = match check_ask(team, &b.body.ask) {
        Ok(f) => f,
        Err(why) => return Some(format!("its request: {why}")),
    };
    let signer = team.member(&b.by);
    if !screen_trusted(team, &b.by) {
        return Some("it was not bound by a computer with a screen".into());
    }
    if !holds_entry(team, &b.by, b.body.signer_ts) {
        return Some("the computer that bound it was removed or changed since".into());
    }
    let own = signer.is_some_and(|m| m.person == f.person);
    match b.body.route.as_str() {
        OWN_SCREEN if own => {}
        TEAMMATE if !own => {}
        _ => return Some("its route does not match who bound it".into()),
    }
    if !team.is_active(&b.body.ask.by) {
        return Some("the computer that asked for it was removed".into());
    }
    if f.rp != origin {
        return Some("it is for another confirm origin than the team's".into());
    }
    if b.body.ts < f.made_at || b.body.ts - f.made_at > ASK_LIFE_MS + super::SKEW_MS {
        return Some("it was bound more than 10 minutes after it was asked for".into());
    }
    if !b
        .body
        .pinned
        .iter()
        .any(|p| holds_entry(team, &p.endpoint, p.ts) && team.member(&p.endpoint).is_some_and(|m| m.person == f.person))
    {
        return Some("none of the computers it was bound with is still the person's".into());
    }
    let removed = team.passkeys.removes.values().any(|r| {
        r.body.credential == f.credential
            && r.body.person == f.person
            && (team.member(&r.by).is_some_and(|m| m.person == f.person) || r.by == b.by)
    });
    if removed {
        return Some("it was removed".into());
    }
    None
}

/// The passkeys that count for `person` now, oldest binding first, at most `MAX_PER_PERSON`. None when the team has
/// no confirm origin.
pub fn counting(team: &TeamState, person: &str) -> Vec<Bound> {
    let Some(origin) = confirm_origin(team) else { return Vec::new() };
    let mut out: Vec<(i64, String, Bound)> = Vec::new();
    for b in team.passkeys.bindings.values() {
        if binding_fault(team, b, &origin).is_some() {
            continue;
        }
        let Ok(f) = check_ask(team, &b.body.ask) else { continue };
        if f.person != person || out.iter().any(|(_, _, x)| x.credential == f.credential) {
            continue;
        }
        out.push((b.body.ts, b.sig.clone(), f.bound()));
    }
    out.sort_by(|a, b| (a.0, &a.1).cmp(&(b.0, &b.1)));
    out.into_iter().take(MAX_PER_PERSON).map(|(_, _, b)| b).collect()
}

// ---- Signing, on this computer ----

fn now_after(prev: i64) -> i64 {
    crate::team::next_ts(prev)
}

/// Signs a kind entry about `endpoint` (itself, or a cap for a computer it let in), unless the same is there already.
pub fn declare(team: &mut TeamState, key: &SecretKey, endpoint: EndpointId, kind: &str) -> bool {
    if kinds_of(team, &endpoint).any(|k| k.by == key.public() && k.body.kind == kind) {
        return false;
    }
    let body = Kind { v: 1, endpoint, kind: kind.into(), ts: now_after(0) };
    let e = Signed::new(body, key, &team.id, KIND_KIND);
    team.passkeys.kinds.insert(e.sig.clone(), e);
    true
}

/// Signs a bind request of this computer's person.
pub fn ask(
    team: &mut TeamState,
    key: &SecretKey,
    record: &[u8],
    assertion: Assertion,
) -> Result<Signed<BindAsk>, String> {
    let e = Signed::new(BindAsk { v: 1, record: b64(record), assertion, ts: now_after(0) }, key, &team.id, ASK_KIND);
    check_ask(team, &e)?;
    team.passkeys.asks.insert(e.sig.clone(), e.clone());
    prune_asks(team);
    Ok(e)
}

/// Binds the passkey of request `ask`, on a computer with a screen, once the person agreed in its window. Sets the
/// team's confirm origin to the request's if the team has none yet.
pub fn bind(team: &mut TeamState, key: &SecretKey, ask: &Signed<BindAsk>, now: i64) -> Result<Signed<Binding>, String> {
    let me = key.public();
    let f = check_ask(team, ask)?;
    if now - f.made_at > ASK_LIFE_MS {
        return Err("the request is more than 10 minutes old: make the passkey again".into());
    }
    let mine = team.member(&me).cloned().ok_or("this computer is not in the team")?;
    let route = if mine.person == f.person { OWN_SCREEN } else { TEAMMATE };
    let pinned: Vec<Pin> =
        team.active().filter(|m| m.person == f.person).map(|m| Pin { endpoint: m.endpoint, ts: m.ts }).collect();
    let origin = match confirm_origin(team) {
        Some(o) if o != f.rp => return Err(format!("the passkey was made for {}, and the team confirms at {o}", f.rp)),
        Some(o) => o,
        None => {
            let s = Signed::new(OriginSet { v: 1, origin: f.rp.clone(), ts: now_after(0) }, key, &team.id, ORIGIN_KIND);
            team.passkeys.origins.insert(s.sig.clone(), s);
            f.rp.clone()
        }
    };
    let body = Binding { v: 1, ask: ask.clone(), route: route.into(), pinned, signer_ts: mine.ts, ts: now_after(0) };
    let b = Signed::new(body, key, &team.id, BIND_KIND);
    if let Some(why) = binding_fault(team, &b, &origin) {
        return Err(why);
    }
    team.passkeys.bindings.insert(b.sig.clone(), b.clone());
    Ok(b)
}

/// Takes a passkey of `person` away.
pub fn remove(team: &mut TeamState, key: &SecretKey, person: &str, credential: &str) {
    let body = Remove { v: 1, person: person.into(), credential: credential.into(), ts: now_after(0) };
    let e = Signed::new(body, key, &team.id, REMOVE_KIND);
    team.passkeys.removes.insert(e.sig.clone(), e);
}

/// Sets or changes the confirm origin (a change counts only once seconded). Not on a page or command yet (CONNECT.md).
#[allow(dead_code)]
pub fn set_origin(team: &mut TeamState, key: &SecretKey, origin: &str) -> Signed<OriginSet> {
    let s = Signed::new(OriginSet { v: 1, origin: origin.into(), ts: now_after(0) }, key, &team.id, ORIGIN_KIND);
    team.passkeys.origins.insert(s.sig.clone(), s.clone());
    s
}

/// A second person's agreement to an origin change. Not on a page or command yet (CONNECT.md).
#[allow(dead_code)]
pub fn second(team: &mut TeamState, key: &SecretKey, entry: &str) {
    let s = Signed::new(OriginSecond { v: 1, entry: entry.into(), ts: now_after(0) }, key, &team.id, SECOND_KIND);
    team.passkeys.seconds.insert(s.sig.clone(), s);
}

#[cfg(test)]
#[path = "team_tests.rs"]
mod tests;
