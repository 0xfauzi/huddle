//! A software authenticator for tests: makes ES256 and Ed25519 passkeys and assertions over any client data and
//! authenticator data, as an agent with a key of its own could.

use super::{Assertion, Bound, ED25519, ES256, b64, sha256};
use ring::{
    rand::SystemRandom,
    signature::{self, EcdsaKeyPair, Ed25519KeyPair, KeyPair},
};

pub enum Pair {
    Es(EcdsaKeyPair),
    Ed(Ed25519KeyPair),
}

pub struct Soft {
    pub pair: Pair,
    pub credential: String,
    pub user_id: String,
}

impl Soft {
    pub fn new(alg: i64, credential: &str) -> Soft {
        let rng = SystemRandom::new();
        let pair = match alg {
            ES256 => {
                let a = &signature::ECDSA_P256_SHA256_ASN1_SIGNING;
                let p = EcdsaKeyPair::generate_pkcs8(a, &rng).unwrap();
                Pair::Es(EcdsaKeyPair::from_pkcs8(a, p.as_ref(), &rng).unwrap())
            }
            ED25519 => {
                let p = Ed25519KeyPair::generate_pkcs8(&rng).unwrap();
                Pair::Ed(Ed25519KeyPair::from_pkcs8(p.as_ref()).unwrap())
            }
            _ => panic!("no such test key"),
        };
        Soft { pair, credential: b64(credential.as_bytes()), user_id: b64(&[7u8; 16]) }
    }

    pub fn alg(&self) -> i64 {
        match self.pair {
            Pair::Es(_) => ES256,
            Pair::Ed(_) => ED25519,
        }
    }

    pub fn spki(&self) -> Vec<u8> {
        let mut out = match &self.pair {
            Pair::Es(_) => {
                data_encoding::HEXLOWER.decode(b"3059301306072a8648ce3d020106082a8648ce3d030107034200").unwrap()
            }
            Pair::Ed(_) => data_encoding::HEXLOWER.decode(b"302a300506032b6570032100").unwrap(),
        };
        out.extend_from_slice(match &self.pair {
            Pair::Es(k) => k.public_key().as_ref(),
            Pair::Ed(k) => k.public_key().as_ref(),
        });
        out
    }

    pub fn bound(&self) -> Bound {
        Bound { credential: self.credential.clone(), user_id: self.user_id.clone(), alg: self.alg(), key: self.spki() }
    }

    pub fn sign(&self, msg: &[u8]) -> Vec<u8> {
        match &self.pair {
            Pair::Es(k) => k.sign(&SystemRandom::new(), msg).unwrap().as_ref().to_vec(),
            Pair::Ed(k) => k.sign(msg).as_ref().to_vec(),
        }
    }

    /// An assertion over `client` (the exact client data JSON) and authenticator data for `rp_host` with `flags`.
    pub fn assert_raw(&self, client: &str, rp_host: &str, flags: u8) -> Assertion {
        let mut auth = sha256(rp_host.as_bytes()).to_vec();
        auth.push(flags);
        auth.extend_from_slice(&[0, 0, 0, 1]);
        let mut signed = auth.clone();
        signed.extend_from_slice(&sha256(client.as_bytes()));
        Assertion {
            id: self.credential.clone(),
            client_data: b64(client.as_bytes()),
            authenticator_data: b64(&auth),
            signature: b64(&self.sign(&signed)),
            user_handle: Some(self.user_id.clone()),
        }
    }

    /// What a browser at `origin` makes for `challenge`, with the person present and verified.
    pub fn assert(&self, origin: &str, challenge: &[u8; 32]) -> Assertion {
        let host = super::origin_host(origin).unwrap();
        let client = format!(
            "{{\"type\":\"webauthn.get\",\"challenge\":\"{}\",\"origin\":\"{origin}\",\"crossOrigin\":false}}",
            b64(challenge)
        );
        self.assert_raw(&client, host, 0x05)
    }
}
