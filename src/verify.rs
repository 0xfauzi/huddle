//! Key verification: two people compare a 12-word code, by voice or in person, to check that the machine keys each
//! of their machines holds for the other are the real ones. The code is computed from the team (id and founder key),
//! both people's names and the keys of both people's active machines, so both sides compute the same words, and any
//! other key on either side gives other words. What was verified is kept on this machine only (see `Store`): it never
//! enters the team state or a message to a peer. DESIGN.md ("Key verification") gives the sizing.

use crate::proto::KeyCheck;
use anyhow::{Result, bail};
use iroh::EndpointId;
use std::collections::HashMap;

/// Separates this use of blake3 from the others (invite codes, project ids). A new derivation gets a new context, so
/// it gives other words rather than a false match.
const CONTEXT: &str = "huddle 2026 key verification v1";
/// Words in a code. 12 words from 1295 are 124 bits: see DESIGN.md for why not fewer.
pub const LEN: usize = 12;

/// How the store keys a team's records: by id and founder, since a copy of a team can take its id but not its founder.
pub fn team_key(id: &str, founder: &EndpointId) -> String {
    format!("{id}/{founder}")
}

/// The 32 bytes the code comes from, for the team and two people (name, machine keys). The order of the people and of
/// the keys, and repeated keys, make no difference.
pub fn digest(
    team_id: &str,
    founder: &EndpointId,
    a: (&str, &[EndpointId]),
    b: (&str, &[EndpointId]),
) -> Result<[u8; 32]> {
    if a.0 == b.0 {
        bail!("a code is between two different people");
    }
    let (lo, hi) = if a.0.as_bytes() < b.0.as_bytes() { (a, b) } else { (b, a) };
    let mut msg = Vec::new();
    field(&mut msg, team_id.as_bytes())?;
    msg.extend_from_slice(founder.as_bytes());
    for (name, keys) in [lo, hi] {
        field(&mut msg, name.as_bytes())?;
        let mut keys: Vec<[u8; 32]> = keys.iter().map(|k| *k.as_bytes()).collect();
        keys.sort_unstable();
        keys.dedup();
        let Ok(n) = u16::try_from(keys.len()) else { bail!("too many machines to verify") };
        msg.extend_from_slice(&n.to_be_bytes());
        keys.iter().for_each(|k| msg.extend_from_slice(k));
    }
    Ok(blake3::derive_key(CONTEXT, &msg))
}

/// A one-byte length, then the bytes: no two different inputs encode to the same bytes.
fn field(out: &mut Vec<u8>, bytes: &[u8]) -> Result<()> {
    let Ok(n) = u8::try_from(bytes.len()) else { bail!("a name or team id too long to verify") };
    out.push(n);
    out.extend_from_slice(bytes);
    Ok(())
}

/// The 12 words for a digest: 6 from each half. One half is 128 bits and 6 words take 62 of them, so the bias of the
/// remainder is at most 1295^6 / 2^128, about 2^-66.
pub fn words(d: &[u8; 32]) -> [&'static str; LEN] {
    let list = crate::invite::words();
    let n = list.len() as u128;
    let mut out = [""; LEN];
    let (halves, _) = d.as_chunks::<16>();
    for (half, bytes) in halves.iter().enumerate() {
        let mut x = u128::from_be_bytes(*bytes);
        for slot in &mut out[half * LEN / 2..(half + 1) * LEN / 2] {
            *slot = list[(x % n) as usize];
            x /= n;
        }
    }
    out
}

/// What this machine recorded for one machine key it verified.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Record {
    /// The name the machine's person had when it was verified.
    pub person: String,
    /// Whether the team still holds the member entry that was verified. A machine gets a new active entry only by
    /// joining again, so after it was removed (or left) and came back, this is false: a returning key, which may be a
    /// stolen one, is not counted as verified.
    pub current: bool,
    /// It came in by an invitation this machine's person made, and words were never compared for it (DESIGN.md,
    /// "Invitations"): bound to the endpoint and member entry as a comparison is, but it never counts as one.
    pub invited: bool,
}

/// One machine of `person`, given what this machine verified (`checks`, by endpoint).
pub fn machine_status(person: &str, endpoint: &EndpointId, me: &str, checks: &HashMap<EndpointId, Record>) -> KeyCheck {
    if person == me {
        KeyCheck::You
    } else if checks.get(endpoint).is_some_and(|r| r.person == person && r.current && !r.invited) {
        KeyCheck::Verified
    } else if checks.get(endpoint).is_some_and(|r| r.person == person && r.current) {
        KeyCheck::Invited
    } else if checks.values().any(|r| r.person == person && !r.invited) {
        // The person was verified, and this key of theirs wasn't among the ones that were, or it left the team since.
        KeyCheck::Changed
    } else {
        KeyCheck::Unverified
    }
}

/// A person, from their active machines: verified only if every one of them is.
pub fn person_status(
    person: &str,
    endpoints: &[EndpointId],
    me: &str,
    checks: &HashMap<EndpointId, Record>,
) -> KeyCheck {
    if person == me {
        return KeyCheck::You;
    }
    if endpoints.is_empty() {
        return KeyCheck::Unverified;
    }
    let each: Vec<KeyCheck> = endpoints.iter().map(|e| machine_status(person, e, me, checks)).collect();
    if each.iter().all(|s| *s == KeyCheck::Verified) {
        KeyCheck::Verified
    } else if each.iter().all(|s| matches!(s, KeyCheck::Verified | KeyCheck::Invited)) {
        KeyCheck::Invited
    } else if each.contains(&KeyCheck::Changed) {
        KeyCheck::Changed
    } else {
        KeyCheck::Unverified
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use iroh::SecretKey;

    const ID: &str = "00112233445566778899aabbccddeeff";

    fn key(b: u8) -> EndpointId {
        SecretKey::from_bytes(&[b; 32]).public()
    }

    fn code(id: &str, founder: &EndpointId, a: (&str, &[EndpointId]), b: (&str, &[EndpointId])) -> String {
        words(&digest(id, founder, a, b).unwrap()).join(" ")
    }

    #[test]
    fn both_sides_compute_the_same_code() {
        let (f, a1, a2, b1) = (key(9), key(1), key(3), key(2));
        let alex = code(ID, &f, ("alex", &[a1, a2]), ("bob", &[b1]));
        let bob = code(ID, &f, ("bob", &[b1]), ("alex", &[a2, a1]));
        assert_eq!(alex, bob);
        // Key order and repeats make no difference.
        assert_eq!(code(ID, &f, ("alex", &[a2, a1, a2]), ("bob", &[b1, b1])), alex);
    }

    #[test]
    fn any_other_key_on_either_side_gives_another_code() {
        let (f, a1, a2, b1, b2, x) = (key(9), key(1), key(3), key(2), key(4), key(7));
        let base = code(ID, &f, ("alex", &[a1, a2]), ("bob", &[b1]));
        let others = [
            code(ID, &f, ("alex", &[a1, a2]), ("bob", &[b1, b2])), // bob has a machine more
            code(ID, &f, ("alex", &[a1, a2]), ("bob", &[b2])),     // bob's key replaced
            code(ID, &f, ("alex", &[a1, a2]), ("bob", &[])),       // bob's key removed
            code(ID, &f, ("alex", &[a1]), ("bob", &[b1])),         // alex has a machine less
            code(ID, &f, ("alex", &[a1, a2, x]), ("bob", &[b1])),  // alex has a machine more
            code(ID, &f, ("alex", &[a1, x]), ("bob", &[b1])),      // alex's key replaced
            code("ffeeddccbbaa99887766554433221100", &f, ("alex", &[a1, a2]), ("bob", &[b1])), // another team id
            code(ID, &x, ("alex", &[a1, a2]), ("bob", &[b1])),     // another founder: a copy of the team
            code(ID, &f, ("alex", &[a1, a2]), ("rob", &[b1])),     // bob's key under another name
            code(ID, &f, ("alex", &[a1, a2]), ("carol", &[b1])),
        ];
        for (i, o) in others.iter().enumerate() {
            assert_ne!(*o, base, "case {i}");
        }
        let mut all = others.to_vec();
        all.sort();
        all.dedup();
        assert_eq!(all.len(), others.len());
    }

    #[test]
    fn lengths_keep_fields_apart() {
        let (f, k) = (key(9), key(1));
        // Without lengths, "ab" with no key and "a" then "b" could encode alike; and a key could move across sides.
        assert_ne!(
            digest(ID, &f, ("ab", &[]), ("c", &[k])).unwrap(),
            digest(ID, &f, ("a", &[]), ("bc", &[k])).unwrap()
        );
        assert_ne!(digest(ID, &f, ("a", &[k]), ("b", &[])).unwrap(), digest(ID, &f, ("a", &[]), ("b", &[k])).unwrap());
        assert!(digest(ID, &f, ("bob", &[k]), ("bob", &[k])).is_err());
        assert!(digest(&"0".repeat(256), &f, ("a", &[]), ("b", &[])).is_err());
    }

    #[test]
    fn the_code_is_pinned() {
        // A change here changes every code people compare: it needs a new CONTEXT, so old and new never match.
        let d = digest(ID, &key(1), ("alex", &[key(1)]), ("bob", &[key(2)])).unwrap();
        assert_eq!(words(&d).join(" "), "found scary widen deck grass watch liver evict acts lurch gear shy");
    }

    #[test]
    fn twelve_known_words_for_any_digest() {
        let list = crate::invite::words();
        for d in [[0u8; 32], [0xff; 32]] {
            let w = words(&d);
            assert_eq!(w.len(), 12);
            assert!(w.iter().all(|w| list.contains(w)), "{w:?}");
        }
        assert_eq!(words(&[0; 32]), [list[0]; 12]);
    }

    #[test]
    fn what_counts_as_verified() {
        let (a1, b1, b2, c1) = (key(1), key(2), key(4), key(5));
        let rec = |current| Record { person: "bob".into(), current, invited: false };
        let mut checks = HashMap::from([(b1, rec(true))]);
        assert_eq!(machine_status("alex", &a1, "alex", &checks), KeyCheck::You);
        assert_eq!(person_status("alex", &[a1], "alex", &checks), KeyCheck::You);
        assert_eq!(machine_status("bob", &b1, "alex", &checks), KeyCheck::Verified);
        assert_eq!(person_status("bob", &[b1], "alex", &checks), KeyCheck::Verified);
        // A machine bob has since: not verified, and it is said that bob's keys changed.
        assert_eq!(machine_status("bob", &b2, "alex", &checks), KeyCheck::Changed);
        assert_eq!(person_status("bob", &[b1, b2], "alex", &checks), KeyCheck::Changed);
        // bob's machine replaced by another.
        assert_eq!(person_status("bob", &[b2], "alex", &checks), KeyCheck::Changed);
        // The verified key renamed to carol: the mark stays with bob's name, not the key.
        assert_eq!(machine_status("carol", &b1, "alex", &checks), KeyCheck::Unverified);
        assert_eq!(person_status("carol", &[b1], "alex", &checks), KeyCheck::Unverified);
        // Nobody verified, or no machine.
        assert_eq!(person_status("carol", &[c1], "alex", &checks), KeyCheck::Unverified);
        assert_eq!(person_status("bob", &[], "alex", &checks), KeyCheck::Unverified);
        // bob's verified machine left the team (removed, or it left) and is back under the same key and name: a
        // change, not verified, since the key may be in other hands now.
        checks.insert(b1, rec(false));
        assert_eq!(machine_status("bob", &b1, "alex", &checks), KeyCheck::Changed);
        assert_eq!(person_status("bob", &[b1], "alex", &checks), KeyCheck::Changed);
        checks.clear();
        assert_eq!(person_status("bob", &[b1], "alex", &checks), KeyCheck::Unverified);
    }
}
