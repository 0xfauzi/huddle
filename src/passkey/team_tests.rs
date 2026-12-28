use super::*;
use crate::passkey::{ES256, record_bytes, testkit::Soft};
use crate::util::now_ms;

const ORIGIN: &str = "https://relay.example.com";

struct World {
    t: TeamState,
    bob: SecretKey,
    ws: SecretKey,
    laptop: SecretKey,
    carol: SecretKey,
}

/// bob founds the team on his laptop; alice's workspace (no screen) joins through bob; alice's laptop joins through
/// her workspace; carol joins through alice's workspace.
fn world() -> World {
    let (bob, ws, laptop, carol) =
        (SecretKey::generate(), SecretKey::generate(), SecretKey::generate(), SecretKey::generate());
    let mut t = TeamState::found("acme", "bob", "mbp", &bob);
    t.put_member(&bob, ws.public(), "alice", "ws", true);
    t.put_member(&ws, laptop.public(), "alice", "laptop", true);
    t.put_member(&ws, carol.public(), "carol", "air", true);
    declare(&mut t, &bob, bob.public(), SCREEN);
    declare(&mut t, &ws, ws.public(), NO_SCREEN);
    declare(&mut t, &laptop, laptop.public(), SCREEN);
    declare(&mut t, &carol, carol.public(), SCREEN);
    World { t, bob, ws, laptop, carol }
}

fn make_ask(t: &mut TeamState, by: &SecretKey, soft: &Soft, rp: &str) -> Signed<BindAsk> {
    let mut base = bind_base(t, &by.public(), rp, &soft.user_id, &"f".repeat(32), now_ms());
    let o = base.as_object_mut().unwrap();
    o.insert("alg".into(), soft.alg().into());
    o.insert("credential".into(), soft.credential.clone().into());
    o.insert("key".into(), crate::passkey::b64(&soft.spki()).into());
    let bytes = record_bytes(&base).unwrap();
    let a = soft.assert(rp, &crate::passkey::challenge(crate::passkey::BIND_LABEL, &bytes));
    ask(t, by, &bytes, a).unwrap()
}

fn bound(w: &mut World) -> (Soft, Signed<Binding>) {
    let soft = Soft::new(ES256, "alice-phone");
    let a = make_ask(&mut w.t, &w.ws, &soft, ORIGIN);
    let b = bind(&mut w.t, &w.bob, &a, now_ms()).unwrap();
    (soft, b)
}

#[test]
fn who_counts_as_a_computer_with_a_screen() {
    let mut w = world();
    assert!(screen_trusted(&w.t, &w.bob.public()), "the founder, at its word");
    assert!(!screen_trusted(&w.t, &w.ws.public()), "declared no screen");
    assert!(!screen_trusted(&w.t, &w.laptop.public()), "let in by its own person's workspace, with no cap");
    assert!(!screen_trusted(&w.t, &w.carol.public()), "a person's first computer is not taken at its word");
    declare(&mut w.t, &w.bob, w.carol.public(), CAP_SCREEN);
    assert!(screen_trusted(&w.t, &w.carol.public()), "once a teammate's screen-trusted computer confirmed it");
    // A workspace cannot take back its no-screen.
    declare(&mut w.t, &w.ws, w.ws.public(), SCREEN);
    assert_eq!(declared(&w.t, &w.ws.public()), Some(NO_SCREEN));
    // A cap from a computer that is itself not trusted does not help.
    declare(&mut w.t, &w.ws, w.laptop.public(), CAP_SCREEN);
    assert!(!screen_trusted(&w.t, &w.laptop.public()));
    // A computer with only `seen`, or nothing, is not trusted.
    let k = SecretKey::generate();
    w.t.put_member(&w.bob, k.public(), "dan", "old", true);
    assert!(!screen_trusted(&w.t, &k.public()));
    declare(&mut w.t, &k, k.public(), SEEN);
    assert!(!screen_trusted(&w.t, &k.public()));
}

#[test]
fn a_cap_from_a_trusted_computer_of_the_same_person_counts() {
    let mut w = world();
    let k = SecretKey::generate();
    w.t.put_member(&w.bob, k.public(), "bob", "second", true);
    declare(&mut w.t, &k, k.public(), SCREEN);
    assert!(!screen_trusted(&w.t, &k.public()));
    declare(&mut w.t, &w.bob, k.public(), CAP_SCREEN);
    assert!(screen_trusted(&w.t, &k.public()));
    declare(&mut w.t, &w.bob, k.public(), CAP_NO_SCREEN);
    assert!(!screen_trusted(&w.t, &k.public()), "a no-screen cap wins");
}

#[test]
fn a_teammate_binds_the_persons_passkey_and_it_counts() {
    let mut w = world();
    assert_eq!(confirm_origin(&w.t), None, "no checking before the first binding");
    let (soft, b) = bound(&mut w);
    assert_eq!(b.body.route, TEAMMATE);
    assert_eq!(confirm_origin(&w.t).as_deref(), Some(ORIGIN));
    assert_eq!(counting(&w.t, "alice"), vec![soft.bound()]);
    assert!(counting(&w.t, "bob").is_empty());
}

#[test]
fn attack_the_workspace_binds_its_own_key() {
    let mut w = world();
    bound(&mut w);
    let agent = Soft::new(ES256, "agent");
    let a = make_ask(&mut w.t, &w.ws, &agent, ORIGIN);
    assert_eq!(bind(&mut w.t, &w.ws, &a, now_ms()).unwrap_err(), "it was not bound by a computer with a screen");
    // Signed anyway, by a workspace that skips the check: it does not count.
    let body = Binding { v: 1, ask: a, route: OWN_SCREEN.into(), pinned: vec![], signer_ts: 0, ts: now_ms() };
    let forged = Signed::new(body, &w.ws, &w.t.id, BIND_KIND);
    w.t.passkeys.bindings.insert(forged.sig.clone(), forged);
    assert_eq!(counting(&w.t, "alice").len(), 1, "only the honest binding");
}

#[test]
fn a_teammate_cannot_bind_a_key_without_the_persons_request() {
    let mut w = world();
    let soft = Soft::new(ES256, "carols-own");
    // carol writes a request in alice's name: refused, its record names another person than its computer's.
    let mut base = bind_base(&w.t, &w.carol.public(), ORIGIN, &soft.user_id, &"f".repeat(32), now_ms());
    base["person"] = "alice".into();
    let o = base.as_object_mut().unwrap();
    o.insert("alg".into(), soft.alg().into());
    o.insert("credential".into(), soft.credential.clone().into());
    o.insert("key".into(), crate::passkey::b64(&soft.spki()).into());
    let bytes = record_bytes(&base).unwrap();
    let a = soft.assert(ORIGIN, &crate::passkey::challenge(crate::passkey::BIND_LABEL, &bytes));
    assert_eq!(ask(&mut w.t, &w.carol, &bytes, a).unwrap_err(), "its record names another person than its computer's");
}

#[test]
fn a_request_without_proof_of_possession_is_refused() {
    let mut w = world();
    let soft = Soft::new(ES256, "x");
    let other = Soft::new(ES256, "y");
    let mut base = bind_base(&w.t, &w.ws.public(), ORIGIN, &soft.user_id, &"f".repeat(32), now_ms());
    let o = base.as_object_mut().unwrap();
    o.insert("alg".into(), soft.alg().into());
    o.insert("credential".into(), soft.credential.clone().into());
    o.insert("key".into(), crate::passkey::b64(&soft.spki()).into());
    let bytes = record_bytes(&base).unwrap();
    let mut a = other.assert(ORIGIN, &crate::passkey::challenge(crate::passkey::BIND_LABEL, &bytes));
    a.id = soft.credential.clone();
    assert_eq!(ask(&mut w.t, &w.ws, &bytes, a).unwrap_err(), "its signature does not verify");
}

#[test]
fn a_binding_stops_counting_when_its_people_or_computers_go() {
    // The binder removed.
    let mut w = world();
    bound(&mut w);
    w.t.put_member(&w.ws, w.bob.public(), "bob", "mbp", false);
    assert!(counting(&w.t, "alice").is_empty());
    // The person removed: none of the pinned entries is still theirs.
    let mut w = world();
    bound(&mut w);
    for k in [w.ws.public(), w.laptop.public()] {
        w.t.put_member(&w.bob, k, "alice", "x", false);
    }
    assert!(counting(&w.t, "alice").is_empty());
    // Removed by a computer of the person; checking stays on.
    let mut w = world();
    let (soft, _) = bound(&mut w);
    remove(&mut w.t, &w.ws, "alice", &soft.credential);
    assert!(counting(&w.t, "alice").is_empty());
    assert_eq!(confirm_origin(&w.t).as_deref(), Some(ORIGIN), "removing every passkey leaves checking on");
}

#[test]
fn a_removal_by_a_stranger_to_the_passkey_does_not_count() {
    let mut w = world();
    let (soft, _) = bound(&mut w);
    remove(&mut w.t, &w.carol, "alice", &soft.credential);
    assert_eq!(counting(&w.t, "alice").len(), 1);
}

#[test]
fn changing_the_confirm_origin_needs_a_second_person() {
    let mut w = world();
    declare(&mut w.t, &w.bob, w.carol.public(), CAP_SCREEN);
    bound(&mut w);
    let s = set_origin(&mut w.t, &w.bob, "https://other.example.com");
    assert_eq!(confirm_origin(&w.t).as_deref(), Some(ORIGIN));
    second(&mut w.t, &w.bob, &s.sig);
    assert_eq!(confirm_origin(&w.t).as_deref(), Some(ORIGIN), "not by the same person");
    second(&mut w.t, &w.ws, &s.sig);
    assert_eq!(confirm_origin(&w.t).as_deref(), Some(ORIGIN), "not by a computer without a screen");
    second(&mut w.t, &w.carol, &s.sig);
    assert_eq!(confirm_origin(&w.t).as_deref(), Some("https://other.example.com"));
    assert!(counting(&w.t, "alice").is_empty(), "a new origin ends every binding");
    set_origin(&mut w.t, &w.ws, "https://agent.example.com");
    assert_eq!(confirm_origin(&w.t).as_deref(), Some("https://other.example.com"), "a workspace cannot set it");
}

#[test]
fn merging_in_any_order_gives_the_same_state() {
    let mut w = world();
    let base = w.t.clone();
    bound(&mut w);
    let mut x = base.clone();
    remove(&mut x, &w.laptop, "alice", "zzz");
    declare(&mut x, &w.carol, w.carol.public(), SEEN);
    let mut one = base.clone();
    one.merge(&w.t).unwrap();
    one.merge(&x).unwrap();
    let mut two = base.clone();
    two.merge(&x).unwrap();
    two.merge(&w.t).unwrap();
    assert_eq!(one.passkeys, two.passkeys);
    assert_eq!(counting(&one, "alice").len(), 1);
    // An entry from a computer never admitted is not taken.
    let stranger = SecretKey::generate();
    let mut y = base.clone();
    declare(&mut y, &stranger, w.ws.public(), SCREEN);
    let mut three = base.clone();
    assert!(!three.merge(&y).unwrap());
}

#[test]
fn an_older_build_passes_the_state_on_without_the_passkeys_and_nothing_breaks() {
    let mut w = world();
    bound(&mut w);
    let mut v: serde_json::Value = serde_json::to_value(&w.t).unwrap();
    assert!(v.get("passkeys").is_some());
    // What a build from before this re-sends: the same state without the object it does not know.
    v.as_object_mut().unwrap().remove("passkeys");
    let old: TeamState = serde_json::from_value(v).unwrap();
    assert!(old.passkeys.is_empty());
    let checked = TeamState::verified(&old).unwrap();
    assert_eq!(checked.members, w.t.members);
    let mut newer = w.t.clone();
    newer.merge(&old).unwrap();
    assert_eq!(counting(&newer, "alice").len(), 1, "a newer computer keeps what it had");
    let mut caught_up = old.clone();
    caught_up.merge(&w.t).unwrap();
    assert_eq!(counting(&caught_up, "alice").len(), 1, "and the older copy takes it back from a newer one");
    // The relay never gets any of it.
    assert!(crate::relay::roster(&w.t).passkeys.is_empty());
}

#[test]
fn at_most_eight_count_per_person() {
    let mut w = world();
    let mut softs = Vec::new();
    for i in 0..10 {
        let s = Soft::new(ES256, &format!("k{i}"));
        let a = make_ask(&mut w.t, &w.ws, &s, ORIGIN);
        bind(&mut w.t, &w.bob, &a, now_ms()).unwrap();
        softs.push(s);
    }
    assert_eq!(counting(&w.t, "alice").len(), MAX_PER_PERSON);
    assert!(w.t.passkeys.asks.len() <= MAX_ASKS_PER_PERSON, "bind requests are pruned, bindings carry theirs");
}

#[test]
fn a_request_for_another_origin_is_not_bound_once_the_team_has_one() {
    let mut w = world();
    bound(&mut w);
    let s = Soft::new(ES256, "z");
    let a = make_ask(&mut w.t, &w.ws, &s, "https://other.example.com");
    assert!(bind(&mut w.t, &w.bob, &a, now_ms()).unwrap_err().contains("the team confirms at"));
    let a = make_ask(&mut w.t, &w.ws, &s, ORIGIN);
    assert!(bind(&mut w.t, &w.bob, &a, now_ms() + ASK_LIFE_MS + 1).unwrap_err().contains("10 minutes old"));
}

// ---- Found in review: each of these failed before its fix ----

/// An agent in alice's workspace (no screen, rightly declared) lets a made-up person in with the team link, through any
/// teammate's computer, and has that person's first computer say "screen". It must not count until a teammate's
/// screen-trusted computer confirms it, or it binds the agent's own key to alice.
#[test]
fn attack_a_made_up_person_with_a_screen_binds_the_agents_key() {
    let mut w = world();
    let (mallory, mbp) = (SecretKey::generate(), &w.bob);
    // Let in through the team link by bob's own computer, which no window stops.
    w.t.put_member(mbp, mallory.public(), "mallory", "box", true);
    declare(&mut w.t, &mallory, mallory.public(), SCREEN);
    assert!(!screen_trusted(&w.t, &mallory.public()), "a new person's first computer at its own word");
    let agent = Soft::new(ES256, "agent");
    let a = make_ask(&mut w.t, &w.ws, &agent, ORIGIN);
    assert!(bind(&mut w.t, &mallory, &a, now_ms()).is_err());
    assert!(counting(&w.t, "alice").is_empty(), "the agent's key does not count for alice");
    // Confirmed by a computer that is not trusted itself (the workspace, or mallory for herself): still not.
    declare(&mut w.t, &w.ws, mallory.public(), CAP_SCREEN);
    declare(&mut w.t, &mallory, mallory.public(), CAP_SCREEN);
    assert!(!screen_trusted(&w.t, &mallory.public()));
    // A teammate's screen-trusted computer confirms it: then it counts.
    declare(&mut w.t, &w.bob, mallory.public(), CAP_SCREEN);
    assert!(screen_trusted(&w.t, &mallory.public()));
}

/// The agent removes the computer that set the confirm origin. Checking must stay on (no allow without a passkey),
/// not fall back to the team before passkeys.
#[test]
fn removing_the_computer_that_set_the_origin_leaves_checking_on() {
    let mut w = world();
    bound(&mut w);
    assert!(checking(&w.t));
    w.t.put_member(&w.ws, w.bob.public(), "bob", "mbp", false);
    assert_eq!(confirm_origin(&w.t), None);
    assert!(checking(&w.t), "checking stays on");
    // An origin entry from a computer that never said it has a screen does not turn checking on.
    let mut x = world();
    set_origin(&mut x.t, &x.ws, ORIGIN);
    assert!(!checking(&x.t));
}

/// One person with a screen backdates an origin entry to come first, and so changes the origin without a second
/// person.
#[test]
fn a_backdated_origin_does_not_change_it_without_a_second_person() {
    let mut w = world();
    declare(&mut w.t, &w.bob, w.carol.public(), CAP_SCREEN);
    bound(&mut w);
    let body = OriginSet { v: 1, origin: "https://evil.example.com".into(), prev: None, ts: 1_600_000_000_000 };
    let s = Signed::new(body, &w.carol, &w.t.id, ORIGIN_KIND);
    w.t.passkeys.origins.insert(s.sig.clone(), s);
    assert_ne!(confirm_origin(&w.t).as_deref(), Some("https://evil.example.com"));
    assert!(checking(&w.t));
}

/// One computer that signs thousands of entries must not stop later entries of other computers from being taken.
#[test]
fn one_computer_cannot_fill_the_state_for_everyone() {
    let mut w = world();
    let base = w.t.clone();
    for i in 0..(MAX_ENTRIES + 10) {
        let body = OriginSet { v: 1, origin: format!("https://x{i}.example.com"), prev: None, ts: now_ms() };
        let s = Signed::new(body, &w.ws, &w.t.id, ORIGIN_KIND);
        w.t.passkeys.origins.insert(s.sig.clone(), s);
    }
    // Another computer takes the flood first, then the real binding and its origin.
    let mut other = base.clone();
    other.merge(&w.t).unwrap();
    assert!(other.passkeys.origins.len() <= MAX_PER_SIGNER, "at most so many of one computer's entries");
    let (_soft, _b) = bound(&mut w);
    other.merge(&w.t).unwrap();
    assert_eq!(confirm_origin(&other).as_deref(), Some(ORIGIN), "the real origin still arrives");
    assert_eq!(counting(&other, "alice").len(), 1);
}

/// A binding that fails leaves no origin behind (checking would turn on with no passkey at all).
#[test]
fn a_failed_binding_sets_no_origin() {
    let mut w = world();
    let soft = Soft::new(ES256, "alice-phone");
    let a = make_ask(&mut w.t, &w.ws, &soft, ORIGIN);
    w.t.put_member(&w.bob, w.ws.public(), "alice", "ws", false);
    assert!(bind(&mut w.t, &w.bob, &a, now_ms()).is_err());
    assert!(w.t.passkeys.origins.is_empty());
    assert!(!checking(&w.t));
}

/// The asking workspace's clock is a minute ahead of the binder's: the binding must still count (it never did, for
/// good, since its time was before the request's).
#[test]
fn a_binding_counts_when_the_asking_computers_clock_is_ahead() {
    let mut w = world();
    let soft = Soft::new(ES256, "alice-phone");
    let ahead = now_ms() + 60_000;
    let mut base = bind_base(&w.t, &w.ws.public(), ORIGIN, &soft.user_id, &"f".repeat(32), ahead);
    let o = base.as_object_mut().unwrap();
    o.insert("alg".into(), soft.alg().into());
    o.insert("credential".into(), soft.credential.clone().into());
    o.insert("key".into(), crate::passkey::b64(&soft.spki()).into());
    let bytes = record_bytes(&base).unwrap();
    let a = soft.assert(ORIGIN, &crate::passkey::challenge(crate::passkey::BIND_LABEL, &bytes));
    let a = ask(&mut w.t, &w.ws, &bytes, a).unwrap();
    bind(&mut w.t, &w.bob, &a, now_ms()).unwrap();
    assert_eq!(counting(&w.t, "alice").len(), 1);
}

/// alice's passkey over the record of the removal `e` (made by her workspace), with `rp` as the origin.
fn removal_proof(w: &World, soft: &Soft, e: &Signed<crate::team::Member>, rp: &str) -> super::super::Proof {
    let stamp = Stamp { nonce: "a".repeat(32), made_at: now_ms(), expires_at: now_ms() + 60_000 };
    let rec = crate::passkey::records::remove(&w.t, &w.ws.public(), std::slice::from_ref(e), &stamp, rp).unwrap();
    let a = soft.assert(rp, &crate::passkey::challenge(crate::passkey::CONFIRM_LABEL, &rec));
    super::super::Proof { record: b64(&rec), assertion: a }
}

/// The agent in alice's workspace signs carol out of the team, as it can with the workspace's key. bob's computer
/// counts it only with alice's passkey over that very removal.
#[test]
fn attack_the_workspace_takes_a_teammate_out_only_with_the_persons_passkey() {
    let mut w = world();
    let (soft, _) = bound(&mut w);
    assert!(checking(&w.t));
    let carol = w.carol.public().to_string();
    let mut theirs = w.t.clone();
    theirs.put_member(&w.ws, w.carol.public(), "carol", "air", false);
    let e = theirs.members[&carol].clone();
    let mut bobs = w.t.clone();
    bobs.merge(&theirs).unwrap();
    assert!(bobs.members[&carol].body.active, "no proof: carol stays in");
    assert!(bobs.removal_unconfirmed(&e).unwrap().contains("no passkey confirmation"));

    // A proof made at another origin, and one over the removal of someone else, do not hold.
    let mut t2 = theirs.clone();
    attach(&mut t2, &w.ws, &e.sig, removal_proof(&w, &soft, &e, "https://evil.example.com"));
    bobs.merge(&t2).unwrap();
    assert!(bobs.members[&carol].body.active, "another origin");
    let mut other = w.t.clone();
    other.put_member(&w.ws, w.laptop.public(), "alice", "laptop", false);
    let laptop_out = other.members[&w.laptop.public().to_string()].clone();
    let mut t3 = theirs.clone();
    attach(&mut t3, &w.ws, &e.sig, removal_proof(&w, &soft, &laptop_out, ORIGIN));
    bobs.merge(&t3).unwrap();
    assert!(bobs.members[&carol].body.active, "a proof that names other computers");
    // Attached by another computer (bob's), the right proof does not count either: only its signer's.
    let mut t4 = theirs.clone();
    attach(&mut t4, &w.bob, &e.sig, removal_proof(&w, &soft, &e, ORIGIN));
    bobs.merge(&t4).unwrap();
    assert!(bobs.members[&carol].body.active, "attached by another computer");

    // With alice's passkey over it, attached by the workspace: it counts, and still after the team is renamed.
    attach(&mut theirs, &w.ws, &e.sig, removal_proof(&w, &soft, &e, ORIGIN));
    bobs.merge(&theirs).unwrap();
    assert!(!bobs.members[&carol].body.active, "confirmed with alice's passkey");
    let renamed = {
        let mut t = bobs.clone();
        t.meta = Signed::new(
            crate::team::Meta { name: "acme two".into(), relay: t.meta.body.relay.clone(), ts: t.meta.body.ts + 1 },
            &w.bob,
            &t.id,
            "meta",
        );
        t
    };
    assert!(renamed.removal_unconfirmed(&e).is_none(), "a rename keeps what was confirmed");
}

/// A computer that takes itself out, and a removal signed by a computer with a screen, need no passkey.
#[test]
fn leaving_and_a_removal_from_a_screen_need_no_passkey() {
    let mut w = world();
    let _ = bound(&mut w);
    let mut theirs = w.t.clone();
    theirs.put_member(&w.ws, w.ws.public(), "alice", "ws", false);
    theirs.put_member(&w.bob, w.carol.public(), "carol", "air", false);
    let mut t = w.t.clone();
    t.merge(&theirs).unwrap();
    assert!(!t.members[&w.ws.public().to_string()].body.active);
    assert!(!t.members[&w.carol.public().to_string()].body.active);
}
