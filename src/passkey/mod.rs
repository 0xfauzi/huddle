//! Passkeys: how a person with only a browser confirms an action that another computer acts on (DESIGN.md,
//! "Passkeys").
//!
//! The computer where the person asks (often a remote workspace with no screen, where agents run as the person) writes
//! a **record** of the action: canonical JSON, keys sorted, integers only. The team relay's confirm page shows the record
//! and asks the browser for an assertion over `SHA-256("huddle confirm v1" || 0x00 || record)`. The **checker**, the
//! computer that acts on the confirmation, builds the record it expects from the action it received, requires the same
//! bytes, and checks the assertion against a passkey that the signed team state binds to the person (`team`).
//!
//! Everything here is pure: no clock, no network, no files. The checks follow WebAuthn Level 3, section 7.2, for the
//! parts a passkey assertion needs; attestation is never read (a passkey is tied to the person by `team`, not by its
//! maker).

pub mod pages;
pub mod team;

use crate::approval::canonical_json;
use data_encoding::BASE64URL_NOPAD;
use ring::{digest, signature};
use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Announced by a computer that checks passkey proofs.
pub const FEATURE: &str = "passkeys-v1";
/// The label of a confirmation's challenge.
pub const CONFIRM_LABEL: &str = "huddle confirm v1";
/// The label of a binding's proof of possession.
pub const BIND_LABEL: &str = "huddle bind v1";
/// The longest life of a one-shot record (`expires_at - made_at`).
pub const MAX_LIFE_MS: i64 = 600_000;
/// How far ahead of the checker's clock a record may be made.
pub const SKEW_MS: i64 = crate::grant::SKEW_MS;
/// A record's bytes, at most (a choice: the longest approval record is about 3 KiB).
pub const MAX_RECORD: usize = 16 << 10;
/// `clientDataJSON`, at most (a choice: browsers send about 250 bytes, with room for added keys).
pub const MAX_CLIENT_DATA: usize = 4096;
/// `authenticatorData`, at most (37 bytes and extensions).
pub const MAX_AUTH_DATA: usize = 1024;
/// A signature, at most: RSA with a 4096-bit key is 512 bytes.
pub const MAX_SIGNATURE: usize = 600;
/// A credential id, at most (WebAuthn's limit).
pub const MAX_CREDENTIAL: usize = 1023;
/// A public key (SPKI), at most: RSA 4096 is about 550 bytes.
pub const MAX_KEY: usize = 800;
/// Integers in a record stay below this, so JavaScript reads them exactly.
pub const MAX_SAFE: i64 = (1 << 53) - 1;

/// COSE algorithm numbers that a passkey may use here.
pub const ES256: i64 = -7;
pub const ED25519: i64 = -8;
pub const RS256: i64 = -257;

/// An assertion as the browser gave it, each part base64url without padding.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Assertion {
    /// The credential id.
    pub id: String,
    pub client_data: String,
    pub authenticator_data: String,
    pub signature: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub user_handle: Option<String>,
}

/// A confirmation: the record's exact bytes (base64url) and the assertion over them. Travels beside the signed object
/// it confirms, never inside it, so older builds read the object as before.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Proof {
    pub record: String,
    pub assertion: Assertion,
}

/// A passkey bound to a person, as a checker uses it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Bound {
    pub credential: String,
    /// The `user.id` it was made with, base64url.
    pub user_id: String,
    pub alg: i64,
    /// The SubjectPublicKeyInfo, DER.
    pub key: Vec<u8>,
}

/// The challenge for a record under a label.
pub fn challenge(label: &str, record: &[u8]) -> [u8; 32] {
    let mut c = digest::Context::new(&digest::SHA256);
    c.update(label.as_bytes());
    c.update(&[0]);
    c.update(record);
    c.finish().as_ref().try_into().expect("SHA-256 is 32 bytes")
}

pub fn sha256(b: &[u8]) -> [u8; 32] {
    digest::digest(&digest::SHA256, b).as_ref().try_into().expect("SHA-256 is 32 bytes")
}

pub fn sha256_hex(b: &[u8]) -> String {
    data_encoding::HEXLOWER.encode(&sha256(b))
}

pub fn b64(b: &[u8]) -> String {
    BASE64URL_NOPAD.encode(b)
}

/// base64url without padding, at most `max` bytes once decoded.
pub fn unb64(s: &str, max: usize, what: &str) -> Result<Vec<u8>, String> {
    if s.len() > max.div_ceil(3) * 4 {
        return Err(format!("its {what} is too long"));
    }
    let b = BASE64URL_NOPAD.decode(s.as_bytes()).map_err(|_| format!("its {what} is not base64url"))?;
    if b.len() > max {
        return Err(format!("its {what} is too long"));
    }
    Ok(b)
}

/// Whether every value in `v` is one a record may hold: objects with ASCII keys, arrays, strings without control
/// characters, booleans, null, and integers within JavaScript's exact range. No floats.
fn plain_value(v: &Value) -> bool {
    match v {
        Value::Null | Value::Bool(_) => true,
        Value::Number(n) => n.as_i64().is_some_and(|i| (-MAX_SAFE..=MAX_SAFE).contains(&i)),
        Value::String(s) => !s.chars().any(char::is_control),
        Value::Array(a) => a.iter().all(plain_value),
        Value::Object(o) => {
            o.iter().all(|(k, v)| !k.is_empty() && k.is_ascii() && !k.chars().any(char::is_control) && plain_value(v))
        }
    }
}

/// A record's bytes: canonical JSON (`approval::canonical_json`: keys sorted bytewise, no spaces). Refused when it holds
/// anything the confirm page could show otherwise than the checker reads it.
pub fn record_bytes(v: &Value) -> Result<Vec<u8>, String> {
    if !v.is_object() || !plain_value(v) {
        return Err("the record holds a value a record may not hold".into());
    }
    let b = canonical_json(v).into_bytes();
    if b.len() > MAX_RECORD {
        return Err("the record is too long".into());
    }
    Ok(b)
}

/// A record from its bytes: only in exactly the form `record_bytes` writes.
pub fn parse_record(b: &[u8]) -> Result<Value, String> {
    if b.len() > MAX_RECORD {
        return Err("the record is too long".into());
    }
    let v: Value = serde_json::from_slice(b).map_err(|_| "the record is not JSON".to_string())?;
    match record_bytes(&v) {
        Ok(again) if again == b => Ok(v),
        _ => Err("the record is not in its one written form".into()),
    }
}

/// The parts of a record the checker cannot know beforehand: its nonce and times.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Stamp {
    pub nonce: String,
    pub made_at: i64,
    pub expires_at: i64,
}

impl Stamp {
    pub fn of(record: &Value) -> Result<Stamp, String> {
        let nonce = record.get("nonce").and_then(Value::as_str).filter(|n| crate::approval::is_hex(n, 32));
        let made = record.get("made_at").and_then(Value::as_i64);
        let expires = record.get("expires_at").and_then(Value::as_i64);
        match (nonce, made, expires) {
            (Some(n), Some(m), Some(e)) => Ok(Stamp { nonce: n.into(), made_at: m, expires_at: e }),
            _ => Err("the record has no nonce or times".into()),
        }
    }

    /// Whether a one-shot record is live at `now` on the checker's clock.
    pub fn live(&self, now: i64) -> Result<(), String> {
        if self.expires_at <= self.made_at || self.expires_at - self.made_at > MAX_LIFE_MS {
            return Err("the record's life is longer than 10 minutes".into());
        }
        if self.made_at > now.saturating_add(SKEW_MS) {
            return Err("the record was made more than 5 minutes ahead of this computer's clock".into());
        }
        if now > self.expires_at {
            return Err("the record expired".into());
        }
        Ok(())
    }
}

/// The host of an origin `scheme://host[:port]`, which is the passkeys' rpId. Only origins exactly as a browser writes
/// them: lowercase, no path, no user, no default port.
pub fn origin_host(origin: &str) -> Result<&str, String> {
    let rest = origin
        .strip_prefix("https://")
        .or_else(|| origin.strip_prefix("http://"))
        .ok_or_else(|| "the origin is not http or https".to_string())?;
    let (host, port) = match rest.rsplit_once(':') {
        Some((h, p)) => (h, Some(p)),
        None => (rest, None),
    };
    let host_ok = !host.is_empty()
        && host.len() <= 253
        && host.split('.').all(|l| {
            !l.is_empty()
                && l.len() <= 63
                && !l.starts_with('-')
                && !l.ends_with('-')
                && l.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        });
    let port_ok = port.is_none_or(|p| {
        p.parse::<u16>().is_ok_and(|n| n != 0 && n.to_string() == p)
            && !(origin.starts_with("https://") && p == "443")
            && !(origin.starts_with("http://") && p == "80")
    });
    if host_ok && port_ok { Ok(host) } else { Err("the origin is not scheme://host[:port] in lowercase".into()) }
}

/// Whether `origin` can be a team's confirm origin: https at a host name (passkeys need both), not an IP address.
pub fn confirm_origin_ok(origin: &str) -> Result<(), String> {
    if !origin.starts_with("https://") {
        return Err("passkeys need the team's relay at an https address".into());
    }
    let host = origin_host(origin)?;
    if host.parse::<std::net::Ipv4Addr>().is_ok() || !host.contains('.') && host != "localhost" {
        return Err("passkeys need the team's relay at a host name, not an IP address".into());
    }
    Ok(())
}

/// A public key from its SPKI, checked to be of the kind `alg` names: the bytes ring verifies with.
pub fn public_key(alg: i64, spki: &[u8]) -> Result<Vec<u8>, String> {
    use spki::{ObjectIdentifier, SubjectPublicKeyInfoRef};
    if spki.len() > MAX_KEY {
        return Err("the key is too long".into());
    }
    let info =
        SubjectPublicKeyInfoRef::try_from(spki).map_err(|_| "the key is not a SubjectPublicKeyInfo".to_string())?;
    let oid = |s: &str| ObjectIdentifier::new_unwrap(s);
    let params = info.algorithm.parameters;
    let raw = info.subject_public_key.as_bytes().ok_or_else(|| "the key's bits are not whole bytes".to_string())?;
    let ok = match alg {
        ES256 => {
            let curve = params.and_then(|p| p.decode_as::<ObjectIdentifier>().ok());
            info.algorithm.oid == oid("1.2.840.10045.2.1")
                && curve == Some(oid("1.2.840.10045.3.1.7"))
                && raw.len() == 65
                && raw[0] == 4
        }
        ED25519 => info.algorithm.oid == oid("1.3.101.112") && params.is_none() && raw.len() == 32,
        RS256 => {
            info.algorithm.oid == oid("1.2.840.113549.1.1.1") && params.is_some_and(|p| p.is_null()) && rsa_key_ok(raw)
        }
        _ => return Err("the key's algorithm is not ES256, Ed25519 or RS256".into()),
    };
    if ok { Ok(raw.to_vec()) } else { Err("the key is not of the algorithm it names".into()) }
}

/// One DER element at the start of `b`: its tag, its contents and what follows. Definite lengths up to 2 bytes only.
fn der_take(b: &[u8]) -> Option<(u8, &[u8], &[u8])> {
    let (&tag, rest) = b.split_first()?;
    let (&first, rest) = rest.split_first()?;
    let (len, rest) = match first {
        n if n < 0x80 => (usize::from(n), rest),
        0x81 => (usize::from(*rest.first()?), &rest[1..]),
        0x82 => (usize::from(u16::from_be_bytes(rest.get(..2)?.try_into().ok()?)), &rest[2..]),
        _ => return None,
    };
    (rest.len() >= len).then(|| (tag, &rest[..len], &rest[len..]))
}

/// Whether `der` is an RSAPublicKey, `SEQUENCE { INTEGER n, INTEGER e }` and nothing after it. ring checks the sizes
/// when it verifies.
fn rsa_key_ok(der: &[u8]) -> bool {
    let Some((0x30, seq, [])) = der_take(der) else { return false };
    let Some((0x02, n, rest)) = der_take(seq) else { return false };
    let Some((0x02, e, [])) = der_take(rest) else { return false };
    !n.is_empty() && !e.is_empty()
}

/// What the browser must have seen for an assertion to count.
pub struct Expect<'a> {
    /// The exact origin of the page that asked, which is also where the rpId comes from.
    pub origin: &'a str,
    pub challenge: [u8; 32],
}

/// Checks one assertion against one passkey, in the order of WebAuthn Level 3, 7.2. The sign count is returned and
/// never enforced: synced passkeys send 0, and many computers check the same proof in any order.
pub fn verify_assertion(a: &Assertion, key: &Bound, expect: &Expect) -> Result<u32, String> {
    if a.id != key.credential {
        return Err("the assertion is for another passkey".into());
    }
    let client = unb64(&a.client_data, MAX_CLIENT_DATA, "client data")?;
    let auth = unb64(&a.authenticator_data, MAX_AUTH_DATA, "authenticator data")?;
    let sig = unb64(&a.signature, MAX_SIGNATURE, "signature")?;
    let cd: serde_json::Map<String, Value> =
        serde_json::from_slice(&client).map_err(|_| "its client data is not a JSON object".to_string())?;
    if cd.get("type").and_then(Value::as_str) != Some("webauthn.get") {
        return Err("its client data is not of an assertion (type)".into());
    }
    let ch =
        cd.get("challenge").and_then(Value::as_str).ok_or_else(|| "its client data has no challenge".to_string())?;
    if BASE64URL_NOPAD.decode(ch.as_bytes()).ok().as_deref() != Some(&expect.challenge[..]) {
        return Err("its challenge is not this record's".into());
    }
    if cd.get("origin").and_then(Value::as_str) != Some(expect.origin) {
        return Err("it was made on a page of another origin".into());
    }
    match cd.get("crossOrigin") {
        None | Some(Value::Bool(false)) => {}
        _ => return Err("it was made in a frame of another site".into()),
    }
    if cd.contains_key("topOrigin") {
        return Err("it was made in a frame of another site".into());
    }
    if auth.len() < 37 {
        return Err("its authenticator data is too short".into());
    }
    let host = origin_host(expect.origin)?;
    if auth[..32] != sha256(host.as_bytes()) {
        return Err("it was made for another host name (rpId)".into());
    }
    let flags = auth[32];
    if flags & 0x01 == 0 {
        return Err("the person was not present (UP flag)".into());
    }
    if flags & 0x04 == 0 {
        return Err("the person was not verified (UV flag)".into());
    }
    if let Some(h) = &a.user_handle
        && *h != key.user_id
    {
        return Err("its user handle is not the passkey's".into());
    }
    let mut signed = auth.clone();
    signed.extend_from_slice(&sha256(&client));
    let raw = public_key(key.alg, &key.key)?;
    let alg: &dyn signature::VerificationAlgorithm = match key.alg {
        ES256 => &signature::ECDSA_P256_SHA256_ASN1,
        ED25519 => &signature::ED25519,
        RS256 => &signature::RSA_PKCS1_2048_8192_SHA256,
        _ => return Err("the key's algorithm is not ES256, Ed25519 or RS256".into()),
    };
    signature::UnparsedPublicKey::new(alg, &raw)
        .verify(&signed, &sig)
        .map_err(|_| "its signature does not verify".to_string())?;
    Ok(u32::from_be_bytes(auth[33..37].try_into().expect("4 bytes")))
}

/// Checks a proof against the record the checker expects and the person's passkeys for `origin`. The caller checks the
/// record's life and single use (`Stamp`).
pub fn check_proof(p: &Proof, expected: &[u8], label: &str, origin: &str, keys: &[Bound]) -> Result<(), String> {
    let got = unb64(&p.record, MAX_RECORD, "record")?;
    if got != expected {
        return Err("the proof is for another record".into());
    }
    let key = keys
        .iter()
        .find(|k| k.credential == p.assertion.id)
        .ok_or_else(|| "it is signed by a passkey not bound to this person".to_string())?;
    verify_assertion(&p.assertion, key, &Expect { origin, challenge: challenge(label, expected) }).map(|_| ())
}

/// Nonces of one-shot records already used here, kept until their record expired and the clock skew passed.
#[derive(Debug, Default)]
pub struct NonceBook {
    used: std::collections::HashMap<String, i64>,
}

impl NonceBook {
    /// Takes `nonce` once: false if it was taken before.
    pub fn take(&mut self, nonce: &str, expires_at: i64, now: i64) -> bool {
        self.used.retain(|_, until| *until > now);
        if self.used.contains_key(nonce) {
            return false;
        }
        self.used.insert(nonce.to_string(), expires_at.saturating_add(SKEW_MS));
        true
    }
}

/// The six words a person reads to compare a passkey's key: about 62 bits from the verify word list, taken from
/// `SHA-256("huddle passkey words v1" || 0x00 || SPKI)` so that the register page computes them with WebCrypto alone.
pub fn words(spki: &[u8]) -> String {
    let d = challenge("huddle passkey words v1", spki);
    crate::verify::words(&d)[..6].join(" ")
}

#[cfg(test)]
pub mod testkit;
#[cfg(test)]
mod tests;
