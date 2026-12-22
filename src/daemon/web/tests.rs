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

/// `ask`, with `[web]` set.
fn ask_in(reach: &Reach, method: Method, uri: &str, headers: &[(&str, &str)]) -> Result<Route, StatusCode> {
    let uri: hyper::Uri = uri.parse().unwrap();
    let mut h = hyper::HeaderMap::new();
    for (k, v) in headers {
        h.append(hyper::header::HeaderName::from_bytes(k.as_bytes()).unwrap(), HeaderValue::from_str(v).unwrap());
    }
    route_in(&method, &uri, &h, PORT, reach)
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
fn the_launch_page_answers_every_way_in_and_holds_no_secret() {
    let outside = Reach::outside("https://huddle--main--ws--alice.apps.example.com");
    let at = |host: &str| ask_in(&outside, Method::GET, "/", &[("host", host)]);
    for host in [
        "127.0.0.1:41234",
        "localhost:9000",
        "[::1]:41234",
        "127.0.0.1:8080",
        "huddle--main--ws--alice.apps.example.com",
        // A proxy that rewrites Host may leave the port out.
        "localhost",
        "[::1]",
    ] {
        assert_eq!(at(host), Ok(Route::Launch), "{host}");
    }
    for host in [
        "attacker.example",
        "7317--main--ws--alice.apps.example.com",
        "LOCALHOST:9000",
        "localhost:09000",
        "localhost:",
    ] {
        assert_eq!(at(host), Err(StatusCode::FORBIDDEN), "{host}");
    }
    // Only a plain GET of `/`.
    assert_eq!(ask(Method::POST, "/", &[HOST, ORIGIN, JSON]), Err(StatusCode::FORBIDDEN));
    assert_eq!(ask(Method::GET, "/?c=00112233445566778899aabbccddeeff", &[HOST]), Err(StatusCode::FORBIDDEN));
    let page = launch_page("n1");
    assert!(page.contains("action=\"/claim\"") && page.contains("#c=") && page.contains("nonce=\"n1\""), "{page}");
    assert!(!page.contains("token") && !page.contains("127.0.0.1"), "{page}");
    let r = launch_response();
    let h = |n: &str| r.headers().get(n).unwrap().to_str().unwrap().to_string();
    assert_eq!(h("referrer-policy"), "same-origin");
    let policy = h("content-security-policy");
    assert!(policy.contains("form-action 'self'") && policy.contains("frame-ancestors 'none'"), "{policy}");
    assert!(!policy.contains("unsafe") && !policy.contains("http"), "{policy}");
    assert_eq!(h("x-frame-options"), "DENY");
}

#[test]
fn a_forwarded_port_or_a_proxy_reaches_the_page_only_from_the_page_itself() {
    let same = ("sec-fetch-site", "same-origin");
    let form = ("content-type", "application/x-www-form-urlencoded");
    let none = Reach::default();
    // A forwarded port: this computer's own names, any port, with the origin they make.
    for host in ["localhost:9000", "127.0.0.1:9000", "[::1]:41234", "localhost:41234"] {
        let me = format!("http://{host}");
        let (h, o) = (("host", host), ("origin", me.as_str()));
        assert_eq!(ask_in(&none, Method::GET, "/api/view", &[h, TOK, same]).map(|_| ()), Ok(()), "{host}");
        assert_eq!(
            ask_in(&none, Method::POST, "/api/act", &[h, TOK, JSON, o, same]),
            Ok(Route::Api { token: TOKEN.into(), path: "/api/act".into(), post: true })
        );
        assert_eq!(ask_in(&none, Method::POST, "/claim", &[h, o, form, same]), Ok(Route::Claim), "{host}");
        // Not without the browser saying the page asked: a rewriting proxy can give another site's request this
        // origin.
        assert_eq!(ask_in(&none, Method::GET, "/api/view", &[h, TOK]), Err(StatusCode::FORBIDDEN), "{host}");
        assert_eq!(ask_in(&none, Method::POST, "/api/act", &[h, TOK, JSON, o]), Err(StatusCode::FORBIDDEN));
        assert_eq!(ask_in(&none, Method::POST, "/claim", &[h, o, form]), Err(StatusCode::FORBIDDEN), "{host}");
        for site in ["cross-site", "same-site", "none"] {
            let s = ("sec-fetch-site", site);
            assert_eq!(ask_in(&none, Method::GET, "/api/view", &[h, TOK, s]), Err(StatusCode::FORBIDDEN), "{site}");
        }
        // Another origin, or none, never claims from here: only a file opened on this computer does.
        for bad in ["null", "http://attacker.example", "http://127.0.0.1:41234"] {
            if bad == format!("http://{host}") {
                continue;
            }
            let b = ("origin", bad);
            assert_eq!(ask_in(&none, Method::POST, "/claim", &[h, b, form, same]), Err(StatusCode::FORBIDDEN));
            assert_eq!(ask_in(&none, Method::POST, "/api/act", &[h, TOK, JSON, b, same]), Err(StatusCode::FORBIDDEN));
        }
        assert_eq!(ask_in(&none, Method::POST, "/claim", &[h, form, same]), Err(StatusCode::FORBIDDEN));
    }
    // A proxy that rewrites Host to localhost may say https.
    let h = ("host", "localhost:9000");
    let o = ("origin", "https://localhost:9000");
    assert_eq!(ask_in(&none, Method::POST, "/api/act", &[h, TOK, JSON, o, same]).map(|_| ()), Ok(()));
    // One that drops the port, and says https or http.
    for o in ["https://localhost", "http://localhost"] {
        let h = ("host", "localhost");
        assert_eq!(ask_in(&none, Method::POST, "/claim", &[h, ("origin", o), form, same]), Ok(Route::Claim), "{o}");
        assert_eq!(ask_in(&none, Method::POST, "/claim", &[h, ("origin", o), form]), Err(StatusCode::FORBIDDEN));
    }
    for host in ["localhost:", "localhost:0", "localhost:07317", "localhost:+1", "[::1]x", "127.0.0.1.example"] {
        assert_eq!(ask_in(&none, Method::GET, "/api/view", &[("host", host), TOK, same]), Err(StatusCode::FORBIDDEN));
    }
    // A provider's proxy that keeps Host and Origin: only the one configured address.
    let outside = Reach::outside("https://huddle--main--ws--alice.apps.example.com");
    let h = ("host", "huddle--main--ws--alice.apps.example.com");
    let o = ("origin", "https://huddle--main--ws--alice.apps.example.com");
    assert_eq!(ask_in(&outside, Method::POST, "/claim", &[h, o, form, same]), Ok(Route::Claim));
    assert_eq!(ask_in(&outside, Method::GET, "/events", &[h, TOK, same]).map(|_| ()), Ok(()));
    assert_eq!(ask_in(&outside, Method::POST, "/api/act", &[h, TOK, JSON, o, same]).map(|_| ()), Ok(()));
    assert_eq!(ask_in(&outside, Method::GET, "/events", &[h, TOK]), Err(StatusCode::FORBIDDEN));
    assert_eq!(
        ask_in(&outside, Method::POST, "/claim", &[h, ("origin", "null"), form, same]),
        Err(StatusCode::FORBIDDEN)
    );
    assert_eq!(
        ask_in(
            &outside,
            Method::POST,
            "/api/act",
            &[h, TOK, JSON, ("origin", "http://huddle--main--ws--alice.apps.example.com"), same]
        ),
        Err(StatusCode::FORBIDDEN)
    );
    // Another app or port share of the same owner, or the same host unconfigured, is refused outright.
    for host in ["7317--main--ws--alice.apps.example.com", "huddle--main--ws--bob.apps.example.com"] {
        assert_eq!(ask_in(&outside, Method::GET, "/events", &[("host", host), TOK, same]), Err(StatusCode::FORBIDDEN));
    }
    assert_eq!(ask_in(&none, Method::GET, "/events", &[h, TOK, same]), Err(StatusCode::FORBIDDEN));
    // A proxy that rewrites Host to localhost and keeps the browser's Origin: the configured one only.
    let h = ("host", "localhost:7317");
    assert_eq!(ask_in(&outside, Method::POST, "/claim", &[h, o, form, same]), Ok(Route::Claim));
    assert_eq!(ask_in(&none, Method::POST, "/claim", &[h, o, form, same]), Err(StatusCode::FORBIDDEN));
    let other = ("origin", "https://huddle--main--ws--bob.apps.example.com");
    assert_eq!(ask_in(&outside, Method::POST, "/claim", &[h, other, form, same]), Err(StatusCode::FORBIDDEN));
    assert_eq!(ask_in(&outside, Method::POST, "/claim", &[h, o, form]), Err(StatusCode::FORBIDDEN));
    // This computer's own address is as it was: the launch file still claims from disk.
    assert_eq!(ask_in(&outside, Method::POST, "/claim", &[HOST, ("origin", "null"), form]), Ok(Route::Claim));
    assert_eq!(ask_in(&outside, Method::GET, "/api/view", &[HOST, TOK]).map(|_| ()), Ok(()));
}

#[test]
fn an_address_huddle_does_not_answer_to_is_named_with_the_setting_that_would() {
    let r = not_this_address("ws.example.com<b>");
    assert_eq!(r.status(), StatusCode::FORBIDDEN);
    let body = futures_lite::future::block_on(r.into_body().collect()).unwrap().to_bytes();
    let text = String::from_utf8_lossy(&body);
    assert!(text.contains("ws.example.com&lt;b&gt;") && !text.contains("<b>"), "{text}");
    assert!(text.contains("huddle up --origin https://"), "{text}");
    assert!(text.contains("Never give it an address other pages share"), "{text}");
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
    for path in [format!("/a/{key}/page.html"), format!("/a/{key}/../page.js"), "/a/x/page.js".into(), "/?x".into()] {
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
