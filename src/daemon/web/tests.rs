use super::*;

const PORT: u16 = 41234;
const TOKEN: &str = "0123456789abcdef0123456789abcdef";

fn ask(method: Method, uri: &str, headers: &[(&str, &str)]) -> Result<Route, StatusCode> {
    let uri: hyper::Uri = uri.parse().unwrap();
    let mut h = hyper::HeaderMap::new();
    for (k, v) in headers {
        h.append(hyper::header::HeaderName::from_bytes(k.as_bytes()).unwrap(), HeaderValue::from_str(v).unwrap());
    }
    route(&method, &uri, &h, PORT)
}

const HOST: (&str, &str) = ("host", "127.0.0.1:41234");
const ORIGIN: (&str, &str) = ("origin", "http://127.0.0.1:41234");
const JSON: (&str, &str) = ("content-type", "application/json");
const TOK: (&str, &str) = ("x-huddle-token", TOKEN);

#[test]
fn the_page_api_needs_the_exact_host_and_the_token() {
    let ok = ask(Method::GET, "/api/view", &[HOST, TOK]);
    assert_eq!(ok, Ok(Route::Api { token: TOKEN.into(), path: "/api/view".into(), post: false }));
    for host in ["localhost:41234", "127.0.0.1:41235", "127.0.0.1", "attacker.example:41234", "[::1]:41234", ""] {
        assert_eq!(ask(Method::GET, "/api/view", &[("host", host), TOK]), Err(StatusCode::FORBIDDEN), "{host}");
    }
    assert_eq!(ask(Method::GET, "/api/view", &[TOK]), Err(StatusCode::FORBIDDEN), "no Host");
    assert_eq!(ask(Method::GET, "/api/view", &[HOST]), Err(StatusCode::FORBIDDEN), "no token");
    for bad in ["0123", "0123456789ABCDEF0123456789ABCDEF", "0123456789abcdef0123456789abcdeg"] {
        assert_eq!(ask(Method::GET, "/api/view", &[HOST, ("x-huddle-token", bad)]), Err(StatusCode::FORBIDDEN));
    }
    assert_eq!(ask(Method::GET, "/api/view", &[HOST, HOST, TOK]), Err(StatusCode::FORBIDDEN), "two Hosts");
    assert_eq!(ask(Method::GET, "/api/view", &[HOST, TOK, TOK]), Err(StatusCode::FORBIDDEN), "two tokens");
    assert_eq!(ask(Method::GET, "/events", &[HOST, TOK, ("sec-fetch-site", "same-origin")]).map(|_| ()), Ok(()));
}

#[test]
fn another_site_gets_nothing() {
    for site in ["cross-site", "same-site", "none"] {
        assert_eq!(
            ask(Method::GET, "/events", &[HOST, TOK, ("sec-fetch-site", site)]),
            Err(StatusCode::FORBIDDEN),
            "{site}"
        );
    }
    for origin in ["http://attacker.example", "null", "http://localhost:41234", "http://127.0.0.1:41235"] {
        assert_eq!(ask(Method::GET, "/events", &[HOST, TOK, ("origin", origin)]), Err(StatusCode::FORBIDDEN));
        assert_eq!(ask(Method::POST, "/api/act", &[HOST, TOK, JSON, ("origin", origin)]), Err(StatusCode::FORBIDDEN));
    }
    // A POST must say where it came from, and be JSON (a form or a "simple" fetch cannot send that type).
    assert_eq!(ask(Method::POST, "/api/act", &[HOST, TOK, JSON]), Err(StatusCode::FORBIDDEN));
    for t in ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data", "application/json; x=1"] {
        assert_eq!(
            ask(Method::POST, "/api/act", &[HOST, TOK, ORIGIN, ("content-type", t)]),
            Err(StatusCode::FORBIDDEN)
        );
    }
    assert_eq!(
        ask(Method::POST, "/api/act", &[HOST, TOK, ORIGIN, JSON]),
        Ok(Route::Api { token: TOKEN.into(), path: "/api/act".into(), post: true })
    );
    // No preflight is answered, no other method, no absolute URL, no upgrade to a WebSocket.
    assert_eq!(ask(Method::OPTIONS, "/api/act", &[HOST, ORIGIN]), Err(StatusCode::FORBIDDEN));
    assert_eq!(ask(Method::PUT, "/api/act", &[HOST, TOK, ORIGIN, JSON]), Err(StatusCode::METHOD_NOT_ALLOWED));
    assert_eq!(ask(Method::GET, "http://127.0.0.1:41234/api/view", &[HOST, TOK]), Err(StatusCode::FORBIDDEN));
    assert_eq!(
        ask(Method::GET, "/events", &[HOST, TOK, ("upgrade", "websocket"), ("connection", "Upgrade")]),
        Err(StatusCode::FORBIDDEN)
    );
}

#[test]
fn a_launch_is_claimed_only_from_the_file() {
    let form = ("content-type", "application/x-www-form-urlencoded");
    assert_eq!(ask(Method::POST, "/claim", &[HOST, ("origin", "null"), form]), Ok(Route::Claim));
    assert_eq!(ask(Method::POST, "/claim", &[HOST, form]), Ok(Route::Claim));
    assert_eq!(
        ask(Method::POST, "/claim", &[HOST, ("origin", "http://attacker.example"), form]),
        Err(StatusCode::FORBIDDEN)
    );
    assert_eq!(ask(Method::POST, "/claim", &[HOST, ("origin", "null"), JSON]), Err(StatusCode::FORBIDDEN));
    assert_eq!(ask(Method::GET, "/claim", &[HOST]), Err(StatusCode::METHOD_NOT_ALLOWED));
    assert_eq!(ask(Method::POST, "/claim", &[("host", "localhost:41234"), form]), Err(StatusCode::FORBIDDEN));
}

#[test]
fn only_the_page_files_are_served_under_a_key() {
    let key = "fedcba9876543210fedcba9876543210";
    for name in ["page.css", "page.js", "host.woff2", "mono.woff2", "hyphen.woff2"] {
        assert_eq!(
            ask(Method::GET, &format!("/a/{key}/{name}"), &[HOST]),
            Ok(Route::Asset { key: key.into(), name: name.into() })
        );
    }
    for path in [format!("/a/{key}/page.html"), format!("/a/{key}/../page.js"), "/a/x/page.js".into(), "/".into()] {
        assert!(ask(Method::GET, &path, &[HOST]).is_err_and(|s| s != StatusCode::OK), "{path}");
    }
    assert_eq!(ask(Method::POST, &format!("/a/{key}/page.js"), &[HOST, ORIGIN]), Err(StatusCode::METHOD_NOT_ALLOWED));
}

#[test]
fn the_policy_lets_nothing_in_from_outside() {
    let c = csp(Some("abc"));
    assert!(c.starts_with("default-src 'none';"), "{c}");
    assert!(
        c.contains("script-src 'nonce-abc';")
            && c.contains("style-src 'self';")
            && c.contains("frame-ancestors 'none'")
    );
    assert!(!c.contains("unsafe") && !c.contains("http") && !c.contains('*') && !c.contains("data:"), "{c}");
    assert!(csp(None).contains("script-src 'none';"));
}

#[test]
fn boot_data_cannot_end_its_script() {
    let boot = json!({ "me": "</script><script>alert(1)</script>", "x": "a&b" });
    let html = page_html("n0", "k0", &boot);
    let inside = html.split("id=\"boot\"").nth(1).unwrap();
    let data = &inside[inside.find('>').unwrap() + 1..inside.find("</script>").unwrap()];
    assert!(!data.contains('<') && !data.contains('>') && !data.contains('&'), "{data}");
    assert_eq!(serde_json::from_str::<Value>(data).unwrap(), boot);
    assert!(html.contains("nonce=\"n0\"") && html.contains("/a/k0/page.js") && !html.contains("{{"));
}

#[test]
fn the_launch_file_holds_the_code_and_no_token() {
    let f = launch_html(5555, "00112233445566778899aabbccddeeff");
    assert!(f.contains("action=\"http://127.0.0.1:5555/claim\"") && f.contains("00112233445566778899aabbccddeeff"));
    assert!(!f.contains("token") && !f.contains("localhost"));
}

#[test]
fn forms_and_queries_decode() {
    assert_eq!(percent_decode("a+b%20c%2Fd"), "a b c/d");
    assert_eq!(percent_decode("100%"), "100%");
    assert_eq!(percent_decode("%zz%41"), "%zzA");
    let q = query(&"/api/diff?session=s1&turn=3&path=src%2Fa%20b.rs".parse().unwrap());
    assert_eq!(q.get("path").map(String::as_str), Some("src/a b.rs"));
    assert_eq!(q.get("turn").map(String::as_str), Some("3"));
}

/// The page puts text from people, agents and tools into the document as text only: none of its files may read text
/// as HTML or run text as code, and none may set a style attribute in markup (the CSP refuses those) or load
/// anything from elsewhere.
#[test]
fn the_page_never_reads_text_as_html() {
    // The SVG namespace is a name, not an address anything is fetched from.
    let js = PAGE_JS.replace("'http://www.w3.org/2000/svg'", "SVG");
    for (name, text) in [("page.js", js.as_str()), ("page.html", PAGE_HTML), ("page.css", PAGE_CSS)] {
        for bad in [
            "innerHTML",
            "outerHTML",
            "insertAdjacentHTML",
            "document.write",
            "DOMParser",
            "createContextualFragment",
            "eval(",
            "new Function",
            "setTimeout('",
            "setTimeout(\"",
            "javascript:",
            "srcdoc",
            "localStorage",
            "sessionStorage",
            "document.cookie",
            "http://",
            "https://",
            "//fonts.",
            "@import",
            "data:",
        ] {
            assert!(!text.contains(bad), "{name} has {bad}");
        }
    }
    assert!(!PAGE_HTML.contains("style=") && !PAGE_HTML.contains("<style") && !PAGE_HTML.contains(" on"));
    // Links are never made: no anchor element, no href.
    assert!(!PAGE_JS.contains("h('a'") && !PAGE_JS.contains("href"));
    // The token goes in a header and nowhere else: not in an address, not in storage.
    assert!(PAGE_JS.contains("'X-Huddle-Token':TOKEN") && !PAGE_JS.contains("token="));
}

#[test]
fn every_page_file_is_served_and_counted() {
    for name in ["page.css", "page.js", "host.woff2", "mono.woff2", "hyphen.woff2"] {
        let (kind, bytes) = asset(name).unwrap();
        assert!(!bytes.is_empty() && !kind.is_empty(), "{name}");
    }
    assert!(asset("page.html").is_none() && asset("../Cargo.toml").is_none());
    let total =
        PAGE_HTML.len() + PAGE_CSS.len() + PAGE_JS.len() + HOST_FONT.len() + MONO_FONT.len() + HYPHEN_FONT.len();
    assert_eq!(page_bytes(), total);
}

/// Idle connections from any program on this computer (another user's too) do not keep the page from being served:
/// when the server is full, the oldest connection that showed no secret makes room.
#[tokio::test]
async fn idle_connections_do_not_lock_out_the_page() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let d = Arc::new(super::super::test_daemon(crate::config::Config::default()));
    let dir = std::env::temp_dir().join(format!("huddle-web-test-{}", random_hex()));
    *d.web.lock().unwrap() = Web::at(dir.clone());
    let opened = d.page_open(None).await.unwrap();
    let file = std::fs::read_to_string(&opened.file).unwrap();
    let code = file.split("name=\"code\" value=\"").nth(1).unwrap().split('"').next().unwrap().to_string();
    let addr = ("127.0.0.1", opened.port);
    let mut idle = Vec::new();
    for _ in 0..MAX_CONNS + 8 {
        idle.push(tokio::net::TcpStream::connect(addr).await.unwrap());
    }
    tokio::time::sleep(Duration::from_millis(200)).await;
    let mut s = tokio::net::TcpStream::connect(addr).await.unwrap();
    let body = format!("code={code}");
    let req = format!(
        "POST /claim HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nContent-Type: application/x-www-form-urlencoded\r\n\
         Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
        opened.port,
        body.len()
    );
    s.write_all(req.as_bytes()).await.unwrap();
    let mut got = Vec::new();
    let read = tokio::time::timeout(Duration::from_secs(5), s.read_to_end(&mut got)).await;
    let text = String::from_utf8_lossy(&got);
    assert!(read.is_ok() && text.starts_with("HTTP/1.1 200"), "{read:?} {}", &text[..text.len().min(200)]);
    drop(idle);
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn a_page_comes_back_only_from_the_page_itself() {
    // No token: the code in the body stands for it. Every other check a `POST` gets still holds.
    assert_eq!(ask(Method::POST, "/resume", &[HOST, ORIGIN, JSON]), Ok(Route::Resume));
    assert_eq!(
        ask(Method::POST, "/resume", &[HOST, ORIGIN, JSON, ("sec-fetch-site", "same-origin")]),
        Ok(Route::Resume)
    );
    assert_eq!(ask(Method::POST, "/resume", &[HOST, JSON]), Err(StatusCode::FORBIDDEN), "no Origin");
    for origin in ["null", "http://attacker.example", "http://localhost:41234", "http://127.0.0.1:41235"] {
        assert_eq!(ask(Method::POST, "/resume", &[HOST, JSON, ("origin", origin)]), Err(StatusCode::FORBIDDEN));
    }
    let form = ("content-type", "application/x-www-form-urlencoded");
    assert_eq!(ask(Method::POST, "/resume", &[HOST, ORIGIN, form]), Err(StatusCode::FORBIDDEN));
    assert_eq!(
        ask(Method::POST, "/resume", &[HOST, ORIGIN, JSON, ("sec-fetch-site", "cross-site")]),
        Err(StatusCode::FORBIDDEN)
    );
    assert_eq!(ask(Method::GET, "/resume", &[HOST, ORIGIN]), Err(StatusCode::METHOD_NOT_ALLOWED));
    assert_eq!(ask(Method::POST, "/resume", &[("host", "localhost:41234"), ORIGIN, JSON]), Err(StatusCode::FORBIDDEN));
}

/// One request on its own connection; the status and the body.
async fn http(port: u16, method: &str, path: &str, headers: &[(&str, &str)], body: &str) -> (u16, String) {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let mut s = tokio::net::TcpStream::connect(("127.0.0.1", port)).await.unwrap();
    let mut req = format!("{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n");
    for (k, v) in headers {
        req += &format!("{k}: {v}\r\n");
    }
    req += &format!("Content-Length: {}\r\n\r\n{body}", body.len());
    s.write_all(req.as_bytes()).await.unwrap();
    let mut got = Vec::new();
    tokio::time::timeout(Duration::from_secs(5), s.read_to_end(&mut got)).await.unwrap().unwrap();
    let text = String::from_utf8_lossy(&got).to_string();
    let status = text.get(9..12).and_then(|c| c.parse().ok()).unwrap_or(0);
    (status, text.split_once("\r\n\r\n").map(|(_, b)| b.to_string()).unwrap_or_default())
}

/// A page opened on one daemon, and that daemon handing it over to the next (as a restart does).
async fn handed_over() -> (Arc<Daemon>, Arc<Daemon>, PathBuf, u16, String, String, String) {
    let dir = std::env::temp_dir().join(format!("huddle-web-test-{}", random_hex()));
    let old = Arc::new(super::super::test_daemon(crate::config::Config::default()));
    *old.web.lock().unwrap() = Web::at(dir.clone());
    let opened = old.page_open(None).await.unwrap();
    let file = std::fs::read_to_string(&opened.file).unwrap();
    let code = file.split("name=\"code\" value=\"").nth(1).unwrap().split('"').next().unwrap().to_string();
    let form = [("Content-Type", "application/x-www-form-urlencoded"), ("Origin", "null")];
    let (status, page) = http(opened.port, "POST", "/claim", &form, &format!("code={code}")).await;
    assert_eq!(status, 200);
    let token = page.split("\"token\":\"").nth(1).unwrap().split('"').next().unwrap().to_string();
    assert!(old.web_hand_over(), "a page is open: it is handed over");
    let bye = old.web_bye(&token).unwrap();
    let (code, answer) = (bye["code"].as_str().unwrap().to_string(), bye["answer"].as_str().unwrap().to_string());
    old.web_stop();
    let new = Arc::new(super::super::test_daemon(crate::config::Config::default()));
    *new.web.lock().unwrap() = Web::at(dir.clone());
    (old, new, dir, opened.port, token, code, answer)
}

#[tokio::test]
async fn a_page_reconnects_once_to_the_next_daemon_with_its_code() {
    let (old, new, dir, port, token, code, answer) = handed_over().await;
    let over = dir.join(HAND_OVER_FILE);
    let held = std::fs::read_to_string(&over).unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(std::fs::metadata(&over).unwrap().permissions().mode() & 0o777, 0o600);
        assert_eq!(std::fs::metadata(&dir).unwrap().permissions().mode() & 0o777, 0o700);
    }
    // The file holds the code's hash, never the code, nor the page's token.
    assert!(!held.contains(&code) && !held.contains(&token), "{held}");
    assert!(held.contains(blake3::hash(code.as_bytes()).to_hex().as_str()));
    drop(old);
    new.web_take_over().await;
    assert!(!over.exists(), "the file goes once read");
    let post = [("Origin", format!("http://127.0.0.1:{port}")), ("Content-Type", "application/json".into())];
    let post: Vec<(&str, &str)> = post.iter().map(|(k, v)| (*k, v.as_str())).collect();
    // The same port; a code nobody was given, or no code, opens nothing.
    let (s, _) = http(port, "POST", "/resume", &post, &json!({ "code": random_hex() }).to_string()).await;
    assert_eq!(s, 403);
    let (s, _) = http(port, "POST", "/resume", &post, "{}").await;
    assert_eq!(s, 403);
    let (s, _) = http(port, "POST", "/resume", &post, &json!({ "code": code, "more": 1 }).to_string()).await;
    assert_eq!(s, 403, "unknown fields");
    // The old token is nothing here.
    let (s, _) = http(port, "GET", "/api/team", &[("X-Huddle-Token", &token)], "").await;
    assert_eq!(s, 403);
    let (s, body) = http(port, "POST", "/resume", &post, &json!({ "code": code }).to_string()).await;
    assert_eq!(s, 200, "{body}");
    let got: Value = serde_json::from_str(&body).unwrap();
    assert_eq!(got["answer"], json!(answer), "the answer the page checks");
    let fresh = got["token"].as_str().unwrap().to_string();
    assert!(is_hex128(&fresh) && fresh != token);
    let (s, body) = http(port, "GET", "/api/team", &[("X-Huddle-Token", &fresh)], "").await;
    assert_eq!(s, 200, "{body}");
    assert_eq!(serde_json::from_str::<Value>(&body).unwrap()["team"], Value::Null);
    // Used once: a second use is refused and closes the page it opened (two programs held the code).
    let (s, _) = http(port, "POST", "/resume", &post, &json!({ "code": code }).to_string()).await;
    assert_eq!(s, 403);
    let (s, _) = http(port, "GET", "/api/team", &[("X-Huddle-Token", &fresh)], "").await;
    assert_eq!(s, 403);
    new.web_stop();
    let _ = std::fs::remove_dir_all(dir);
}

#[tokio::test]
async fn an_old_hand_over_brings_no_page_back() {
    let (old, new, dir, port, _token, code, _answer) = handed_over().await;
    drop(old);
    let over = dir.join(HAND_OVER_FILE);
    let mut v: Value = serde_json::from_slice(&std::fs::read(&over).unwrap()).unwrap();
    v["at"] = json!(now_ms() - LAUNCH_MS - 1);
    std::fs::write(&over, serde_json::to_vec(&v).unwrap()).unwrap();
    new.web_take_over().await;
    assert!(!over.exists(), "an old file goes too");
    assert!(new.web.lock().unwrap().server.is_none() && new.web.lock().unwrap().resumes.is_empty());
    let post = [("Origin", format!("http://127.0.0.1:{port}")), ("Content-Type", "application/json".into())];
    let post: Vec<(&str, &str)> = post.iter().map(|(k, v)| (*k, v.as_str())).collect();
    let refused = tokio::time::timeout(Duration::from_secs(2), async {
        tokio::net::TcpStream::connect(("127.0.0.1", port)).await.is_err()
    })
    .await
    .unwrap_or(true);
    if !refused {
        let (s, _) = http(port, "POST", "/resume", &post, &json!({ "code": code }).to_string()).await;
        assert_ne!(s, 200);
    }
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn no_page_open_nothing_handed_over() {
    let d = super::super::test_daemon(crate::config::Config::default());
    let dir = std::env::temp_dir().join(format!("huddle-web-test-{}", random_hex()));
    *d.web.lock().unwrap() = Web::at(dir.clone());
    assert!(!d.web_hand_over());
    assert!(!dir.join(HAND_OVER_FILE).exists());
}

#[tokio::test]
async fn before_a_team_the_page_reads_what_a_link_holds_and_nothing_more() {
    let d =
        Arc::new(super::super::test_daemon(crate::config::Config { person: Some("eli".into()), ..Default::default() }));
    let t = d.page_team();
    assert_eq!(t["team"], Value::Null);
    assert_eq!(t["me"], json!("eli"));
    let v = d.page_view(None, None).unwrap();
    assert_eq!(v["team"], Value::Null, "the view says there is no team");
    let read = |text: &str| {
        let d = d.clone();
        let body = json!({ "link": text }).to_string();
        async move {
            let r = d.web_team(TOKEN, "read", body.as_bytes()).await;
            let b = r.into_body().collect().await.unwrap().to_bytes();
            serde_json::from_slice::<Value>(&b).unwrap()
        }
    };
    let words = crate::invite::generate();
    assert_eq!(read(&words.replace('-', " ")).await, json!({ "kind": "words", "here": null }));
    let bad = read("https://chat.example.invalid/m/1").await;
    assert_eq!(bad["refusal"], json!({ "kind": "bad" }), "{bad}");
    let key = iroh::SecretKey::generate();
    let team = crate::team::TeamState::found("acme", "alice", "mbp", &key);
    let link = crate::team::Ticket {
        team: team.id.clone(),
        name: "acme".into(),
        secret: "00112233445566778899aabbccddeeff".into(),
        relay: None,
        hint_relay: None,
        hint_ips: Vec::new(),
        peers: vec![key.public()],
    }
    .encode();
    let got = read(&format!("huddle join {link}")).await;
    assert_eq!(got, json!({ "kind": "link", "team": "acme", "computers": 1, "own_relay": false, "here": null }));
    // Unknown fields, and things that are not routes, are refused.
    let r = d.web_team(TOKEN, "read", br#"{"link":"x","as":"y"}"#).await;
    assert_eq!(r.status(), StatusCode::BAD_REQUEST);
    assert_eq!(d.web_team(TOKEN, "nothing", b"{}").await.status(), StatusCode::NOT_FOUND);
    // A name too long for the page is refused before anything runs.
    let long = json!({ "name": "a".repeat(201) }).to_string();
    assert_eq!(d.web_team(TOKEN, "start", long.as_bytes()).await.status(), StatusCode::BAD_REQUEST);
}
