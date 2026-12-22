use super::testkit::Soft;
use super::*;
use serde_json::json;

const ORIGIN: &str = "https://relay.example.com";

/// Assertions that Chromium's virtual authenticator made for each algorithm, over `SHA-256(record)` at
/// `http://localhost:18472` (the run in the design's `try/algs.js`): known answers.
fn vectors() -> Vec<(Bound, Assertion, Vec<u8>)> {
    let v: Vec<Value> = serde_json::from_str(include_str!("vectors.json")).unwrap();
    v.into_iter()
        .map(|x| {
            let s = |k: &str| x[k].as_str().unwrap().to_string();
            let key = Bound {
                credential: s("id"),
                user_id: b64(&[0u8; 16]),
                alg: x["alg"].as_i64().unwrap(),
                key: BASE64URL_NOPAD.decode(s("spki").as_bytes()).unwrap(),
            };
            let a = Assertion {
                id: s("id"),
                client_data: s("clientDataJSON"),
                authenticator_data: s("authenticatorData"),
                signature: s("signature"),
                user_handle: None,
            };
            (key, a, BASE64URL_NOPAD.decode(s("record").as_bytes()).unwrap())
        })
        .collect()
}

#[test]
fn chromium_assertions_of_all_three_algorithms_verify() {
    let v = vectors();
    assert_eq!(v.iter().map(|x| x.0.alg).collect::<Vec<_>>(), [ES256, ED25519, RS256]);
    for (key, a, record) in &v {
        let e = Expect { origin: "http://localhost:18472", challenge: sha256(record) };
        assert_eq!(verify_assertion(a, key, &e), Ok(2), "alg {}", key.alg);
    }
}

#[test]
fn a_known_answer_with_one_bit_changed_anywhere_is_refused() {
    for (key, a, record) in vectors() {
        let mut r = record.clone();
        r[0] ^= 1;
        let e = Expect { origin: "http://localhost:18472", challenge: sha256(&r) };
        assert_eq!(verify_assertion(&a, &key, &e), Err("its challenge is not this record's".into()));
        let e = Expect { origin: "http://localhost:18472", challenge: sha256(&record) };
        let mut sig = BASE64URL_NOPAD.decode(a.signature.as_bytes()).unwrap();
        let n = sig.len();
        sig[n - 1] ^= 1;
        let bad = Assertion { signature: b64(&sig), ..a.clone() };
        assert_eq!(verify_assertion(&bad, &key, &e), Err("its signature does not verify".into()), "alg {}", key.alg);
        let mut auth = BASE64URL_NOPAD.decode(a.authenticator_data.as_bytes()).unwrap();
        auth[36] ^= 1;
        let bad = Assertion { authenticator_data: b64(&auth), ..a.clone() };
        assert_eq!(verify_assertion(&bad, &key, &e), Err("its signature does not verify".into()));
    }
}

#[test]
fn public_keys_are_read_only_as_the_algorithm_they_name() {
    let v = vectors();
    assert_eq!(public_key(ES256, &v[0].0.key).unwrap().len(), 65);
    assert_eq!(public_key(ED25519, &v[1].0.key).unwrap().len(), 32);
    assert!(public_key(RS256, &v[2].0.key).unwrap().len() > 256);
    assert!(public_key(ED25519, &v[0].0.key).is_err());
    assert!(public_key(ES256, &v[2].0.key).is_err());
    assert!(public_key(RS256, &v[1].0.key).is_err());
    assert!(public_key(-36, &v[0].0.key).is_err());
    let mut longer = v[0].0.key.clone();
    longer.push(0);
    assert!(public_key(ES256, &longer).is_err(), "trailing bytes");
    assert!(public_key(ES256, &v[0].0.key[..90]).is_err(), "cut short");
}

fn record(nonce: &str, made: i64) -> Vec<u8> {
    record_bytes(&json!({
        "v": 1, "action": "approval-allow", "rp": ORIGIN, "nonce": nonce, "made_at": made, "expires_at": made + 300_000,
        "person": "alice", "what": { "tool": "Bash", "label": "api ü" },
    }))
    .unwrap()
}

#[test]
fn a_record_is_written_one_way_and_read_only_in_that_form() {
    let r = record(&"a".repeat(32), 1_700_000_000_000);
    assert!(r.starts_with(b"{\"action\":\"approval-allow\",\"expires_at\":"), "{}", String::from_utf8_lossy(&r));
    assert!(parse_record(&r).is_ok());
    for bad in [
        &b"{\"v\":1, \"a\":2}"[..],
        b"{\"a\":2,\"v\":1,\"a\":3}",
        b"{\"v\":1.0}",
        b"{\"v\":9007199254740992}",
        b"{\"v\":\"\\u0007\"}",
        b"[1]",
        b"{\"b\":1,\"a\":1}",
    ] {
        assert!(parse_record(bad).is_err(), "{}", String::from_utf8_lossy(bad));
    }
    assert!(record_bytes(&json!({ "n": 1.5 })).is_err());
    assert!(record_bytes(&json!({ "t": "a\nb" })).is_err());
    assert!(record_bytes(&json!({ "ü": 1 })).is_err());
}

/// The confirm page's serializer (`src/web/relay-common.js`) writes the same bytes as `record_bytes`, and refuses what
/// `parse_record` refuses. Runs only where `node` is installed.
#[test]
fn the_page_and_the_daemon_write_records_alike() {
    let Ok(out) = std::process::Command::new("node").arg("--version").output() else {
        eprintln!("node not found: skipped");
        return;
    };
    assert!(out.status.success());
    let records = [
        json!({"v": 1, "b": [1, -2, {"z": null, "a": true}], "a": "x\"y\\z/ü 漢 \u{2028} 😀", "n": 9007199254740991i64}),
        json!({"what": {"label": "a\tb"}}),
        json!({"Z": 1, "a": 2, "_": 3, "0": 4, " ": 5, "~": 6}),
    ];
    let src = format!(
        "{}\nconst rs = {};\nfor (const r of rs) {{ const t = canon(JSON.parse(r)); process.stdout.write(t + '\\n'); \
         try {{ readRecord(enc(t)); process.stdout.write('ok\\n'); }} catch {{ process.stdout.write('refused\\n'); }} }}",
        include_str!("../web/relay-common.js").split("const F = new URLSearchParams").next().unwrap(),
        serde_json::to_string(&records.iter().map(|r| r.to_string()).collect::<Vec<_>>()).unwrap()
    );
    let out = std::process::Command::new("node").args(["-e", &src]).output().unwrap();
    let text = String::from_utf8(out.stdout).unwrap();
    let lines: Vec<&str> = text.lines().collect();
    assert_eq!(lines.len(), 6, "{text}\n{}", String::from_utf8_lossy(&out.stderr));
    for (i, r) in records.iter().enumerate() {
        let canonical = crate::approval::canonical_json(r);
        assert_eq!(lines[i * 2], canonical);
        let rust_ok = record_bytes(r).is_ok();
        assert_eq!(lines[i * 2 + 1] == "ok", rust_ok, "{canonical}");
    }
}

#[test]
fn origins_are_exact() {
    assert_eq!(origin_host("https://relay.example.com"), Ok("relay.example.com"));
    assert_eq!(origin_host("https://relay.example.com:8443"), Ok("relay.example.com"));
    for bad in [
        "https://Relay.example.com",
        "https://relay.example.com/",
        "https://a@relay.example.com",
        "https://relay.example.com:443",
        "https://relay.example.com:0",
        "ftp://relay.example.com",
        "https://",
    ] {
        assert!(origin_host(bad).is_err(), "{bad}");
    }
    assert!(confirm_origin_ok("https://relay.example.com").is_ok());
    assert!(confirm_origin_ok("http://relay.example.com").is_err());
    assert!(confirm_origin_ok("https://10.0.0.5:3340").is_err());
}

/// The person's passkey, a record and a good proof of it.
fn setup() -> (Soft, Vec<u8>, Proof) {
    let person = Soft::new(ES256, "person-key");
    let r = record(&"b".repeat(32), 1_700_000_000_000);
    let a = person.assert(ORIGIN, &challenge(CONFIRM_LABEL, &r));
    (person, r.clone(), Proof { record: b64(&r), assertion: a })
}

#[test]
fn the_honest_proof_holds() {
    let (person, r, p) = setup();
    assert_eq!(check_proof(&p, &r, CONFIRM_LABEL, ORIGIN, &[person.bound()]), Ok(()));
    let ed = Soft::new(ED25519, "ed");
    let p = Proof { record: b64(&r), assertion: ed.assert(ORIGIN, &challenge(CONFIRM_LABEL, &r)) };
    assert_eq!(check_proof(&p, &r, CONFIRM_LABEL, ORIGIN, &[person.bound(), ed.bound()]), Ok(()));
}

// The attacks of the proof (FINDINGS.md, part 3), each as the checker meets it.

#[test]
fn attack_the_proof_used_for_another_record() {
    let (person, _, p) = setup();
    let other = record(&"c".repeat(32), 1_700_000_000_000);
    assert_eq!(
        check_proof(&p, &other, CONFIRM_LABEL, ORIGIN, &[person.bound()]),
        Err("the proof is for another record".into())
    );
    let moved = Proof { record: b64(&other), ..p };
    assert_eq!(
        check_proof(&moved, &other, CONFIRM_LABEL, ORIGIN, &[person.bound()]),
        Err("its challenge is not this record's".into())
    );
}

#[test]
fn attack_a_bind_proof_used_as_a_confirmation() {
    let (person, r, _) = setup();
    let p = Proof { record: b64(&r), assertion: person.assert(ORIGIN, &challenge(BIND_LABEL, &r)) };
    assert_eq!(
        check_proof(&p, &r, CONFIRM_LABEL, ORIGIN, &[person.bound()]),
        Err("its challenge is not this record's".into())
    );
}

#[test]
fn attack_the_agents_key_under_the_persons_credential_id() {
    let (person, r, _) = setup();
    let mut agent = Soft::new(ES256, "x");
    agent.credential = person.credential.clone();
    agent.user_id = person.user_id.clone();
    let p = Proof { record: b64(&r), assertion: agent.assert(ORIGIN, &challenge(CONFIRM_LABEL, &r)) };
    assert_eq!(
        check_proof(&p, &r, CONFIRM_LABEL, ORIGIN, &[person.bound()]),
        Err("its signature does not verify".into())
    );
}

#[test]
fn attack_the_agents_own_passkey() {
    let (person, r, _) = setup();
    let agent = Soft::new(ES256, "agent-key");
    let p = Proof { record: b64(&r), assertion: agent.assert(ORIGIN, &challenge(CONFIRM_LABEL, &r)) };
    assert_eq!(
        check_proof(&p, &r, CONFIRM_LABEL, ORIGIN, &[person.bound()]),
        Err("it is signed by a passkey not bound to this person".into())
    );
}

#[test]
fn attack_pages_of_other_origins_and_host_names() {
    let (person, r, _) = setup();
    let ch = challenge(CONFIRM_LABEL, &r);
    // A page on a subdomain of the relay's host may ask for the relay's passkeys: only the exact origin stops it.
    let client = |origin: &str, extra: &str| {
        format!("{{\"type\":\"webauthn.get\",\"challenge\":\"{}\",\"origin\":\"{origin}\"{extra}}}", b64(&ch))
    };
    let cases = [
        (client("https://x.relay.example.com", ""), "relay.example.com", "it was made on a page of another origin"),
        (client("https://evil.example", ""), "relay.example.com", "it was made on a page of another origin"),
        (client("http://relay.example.com", ""), "relay.example.com", "it was made on a page of another origin"),
        (client(ORIGIN, ""), "example.com", "it was made for another host name (rpId)"),
        (client(ORIGIN, ",\"crossOrigin\":true"), "relay.example.com", "it was made in a frame of another site"),
        (
            client(ORIGIN, ",\"topOrigin\":\"https://evil.example\""),
            "relay.example.com",
            "it was made in a frame of another site",
        ),
        (
            client(ORIGIN, "").replace("webauthn.get", "webauthn.create"),
            "relay.example.com",
            "its client data is not of an assertion (type)",
        ),
    ];
    for (c, host, want) in cases {
        let p = Proof { record: b64(&r), assertion: person.assert_raw(&c, host, 0x05) };
        assert_eq!(check_proof(&p, &r, CONFIRM_LABEL, ORIGIN, &[person.bound()]), Err(want.into()), "{c}");
    }
}

#[test]
fn attack_without_the_person_present_or_verified() {
    let (person, r, _) = setup();
    let c = format!(
        "{{\"type\":\"webauthn.get\",\"challenge\":\"{}\",\"origin\":\"{ORIGIN}\"}}",
        b64(&challenge(CONFIRM_LABEL, &r))
    );
    for (flags, want) in
        [(0x04, "the person was not present (UP flag)"), (0x01, "the person was not verified (UV flag)")]
    {
        let p = Proof { record: b64(&r), assertion: person.assert_raw(&c, "relay.example.com", flags) };
        assert_eq!(check_proof(&p, &r, CONFIRM_LABEL, ORIGIN, &[person.bound()]), Err(want.into()));
    }
}

#[test]
fn attack_another_user_handle() {
    let (person, r, mut p) = setup();
    p.assertion.user_handle = Some(b64(&[9u8; 16]));
    assert_eq!(
        check_proof(&p, &r, CONFIRM_LABEL, ORIGIN, &[person.bound()]),
        Err("its user handle is not the passkey's".into())
    );
    p.assertion.user_handle = None;
    assert_eq!(check_proof(&p, &r, CONFIRM_LABEL, ORIGIN, &[person.bound()]), Ok(()));
}

#[test]
fn attack_replay_and_stale_records() {
    let t = 1_700_000_000_000;
    let s = Stamp { nonce: "d".repeat(32), made_at: t, expires_at: t + 300_000 };
    assert_eq!(s.live(t + 1000), Ok(()));
    assert_eq!(s.live(t + 300_001), Err("the record expired".into()));
    assert!(s.live(t - SKEW_MS - 1).is_err(), "made too far ahead");
    assert!(Stamp { expires_at: t + MAX_LIFE_MS + 1, ..s.clone() }.live(t).is_err(), "too long a life");
    let mut book = NonceBook::default();
    assert!(book.take(&s.nonce, s.expires_at, t));
    assert!(!book.take(&s.nonce, s.expires_at, t + 1000), "used once");
    assert!(book.take(&"e".repeat(32), s.expires_at, t));
}

#[test]
fn sizes_are_bounded() {
    let (person, r, p) = setup();
    let big = Proof { assertion: Assertion { client_data: "A".repeat(10_000), ..p.assertion.clone() }, ..p.clone() };
    assert_eq!(
        check_proof(&big, &r, CONFIRM_LABEL, ORIGIN, &[person.bound()]),
        Err("its client data is too long".into())
    );
    let big = Proof { assertion: Assertion { signature: "A".repeat(2_000), ..p.assertion.clone() }, ..p.clone() };
    assert_eq!(
        check_proof(&big, &r, CONFIRM_LABEL, ORIGIN, &[person.bound()]),
        Err("its signature is too long".into())
    );
    let big = Proof { record: "A".repeat(30_000), ..p };
    assert_eq!(check_proof(&big, &r, CONFIRM_LABEL, ORIGIN, &[person.bound()]), Err("its record is too long".into()));
}

#[test]
fn six_words_from_the_key() {
    let v = vectors();
    let w = words(&v[0].0.key);
    assert_eq!(w.split(' ').count(), 6);
    assert_ne!(w, words(&v[1].0.key));
    assert_eq!(w, words(&v[0].0.key));
}

#[test]
fn the_relay_pages_carry_their_policy_and_no_opener_policy() {
    for path in [pages::CONFIRM_PATH, pages::REGISTER_PATH] {
        let (kind, body, csp) = pages::serve(path).unwrap();
        assert_eq!(kind, "text/html; charset=utf-8");
        let body = std::str::from_utf8(body).unwrap();
        let csp = csp.unwrap();
        assert!(
            csp.starts_with("default-src 'none'; script-src 'sha256-") && csp.contains("connect-src 'none'"),
            "{csp}"
        );
        let script = body.split("<script>").nth(1).unwrap().split("</script>").next().unwrap();
        let style = body.split("<style>").nth(1).unwrap().split("</style>").next().unwrap();
        let h = |s: &str| format!("'sha256-{}'", data_encoding::BASE64.encode(&sha256(s.as_bytes())));
        assert!(csp.contains(&h(script)) && csp.contains(&h(style)), "the hashes are of the page's own code");
        assert!(!body.contains("http://") && !body.contains("https://"), "no outside address in {path}");
        assert!(!body.contains("__"), "every placeholder filled in {path}");
        let hs = pages::headers(Some(csp));
        assert!(!hs.iter().any(|(k, _)| k.eq_ignore_ascii_case("cross-origin-opener-policy")));
    }
    assert!(pages::serve("/huddle/host.woff2").is_some() && pages::serve("/huddle/other").is_none());
}
