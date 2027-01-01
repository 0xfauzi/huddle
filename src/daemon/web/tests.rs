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
    // A reload of the page, or its address in another tab: the again page, which holds no secret.
    assert_eq!(ask(Method::GET, "/claim", &[HOST]), Ok(Route::Again));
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
    assert!(text.contains("Never allow a hostname shared with other web apps"), "{text}");
}

#[test]
fn only_the_page_files_are_served_under_a_key() {
    let key = "fedcba9876543210fedcba9876543210";
    for name in [
        "page.css",
        "api.js",
        "page.js",
        "draw.js",
        "kit.js",
        "clock.js",
        "teamdraw.js",
        "start.js",
        "team.js",
        "computer.js",
        "day.js",
        "follow.js",
        "write.js",
        "rights.js",
        "sum.js",
        "stopped.js",
        "passkey.js",
        "record9.js",
        "host.woff2",
        "mono.woff2",
        "hyphen.woff2",
    ] {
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
    let mut files: Vec<(&str, String)> =
        PAGE_SCRIPTS.iter().map(|(n, js)| (*n, js.replace("'http://www.w3.org/2000/svg'", "SVG"))).collect();
    // Words a person reads about a relay's address (start.js: "write http:// before its address"), not an address
    // the page loads: each is named, so that any other stands out.
    for (_, t) in files.iter_mut() {
        for shown in ["write http:// before its address", "reach it with http:// over", "or http://10.0.0.5:3340 on"] {
            *t = t.replace(shown, "(words)");
        }
    }
    files.push(("page.html", PAGE_HTML.into()));
    // What the tab's own store holds (gone with the tab, never the browser's lasting store): the code a page comes back
    // with after a reload, valid for as long as the page's token (web.rs, again_page; `k` in page.html is its name);
    // how far a project day's clock is zoomed; which folders a project day showed; the step of starting a team, and what
    // was typed in it, until the team exists; words to a person that were not sent. Each use is named, so that any
    // other stands out.
    let tab: &[(&str, &[&str])] = &[
        (
            "api.js",
            &[
                "sessionStorage.getItem('huddle.again')",
                "sessionStorage.removeItem('huddle.again')",
                "sessionStorage.setItem('huddle.again',",
            ],
        ),
        ("page.html", &["k='huddle.again'", "sessionStorage.getItem(k)", "sessionStorage.setItem(k,"]),
        ("zoom.js", &["sessionStorage.getItem('huddle.zoom')", "sessionStorage.setItem('huddle.zoom',"]),
        ("parts.js", &["sessionStorage.getItem('huddle.parts.'+k)", "sessionStorage.setItem('huddle.parts.'+k,"]),
        (
            "start.js",
            &[
                "sessionStorage.setItem('huddle.start',",
                "sessionStorage.removeItem('huddle.start')",
                "sessionStorage.getItem('huddle.start')",
            ],
        ),
        (
            "write.js",
            &[
                "sessionStorage.getItem('huddle.write')",
                "sessionStorage.setItem('huddle.write',",
                "sessionStorage.removeItem('huddle.write')",
            ],
        ),
    ];
    for (name, uses) in tab {
        let (_, t) = files.iter_mut().find(|(n, _)| n == name).expect("a page file");
        for kept in *uses {
            assert!(t.contains(kept), "{name} no longer has {kept}: drop it from this test");
            *t = t.replace(kept, "(the tab's record)");
        }
    }
    files.push(("page.css", PAGE_CSS.into()));
    for (name, text) in &files {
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
            "//fonts.",
            "@import",
            "data:",
        ] {
            assert!(!text.contains(bad), "{name} has {bad}");
        }
    }
    // An address of another host is never fetched. page.html and page.css name none at all. A script may say one to a
    // person ("write http:// before its address"), as words, but has no way to fetch anything but through api.js:
    // no request of any other kind, no element that loads an address, no style that does, and api.js fetches only
    // paths of this page's own Huddle.
    for (name, text) in [("page.html", PAGE_HTML), ("page.css", PAGE_CSS)] {
        for bad in ["http://", "https://", "url(//", "url(\"", "url('"] {
            assert!(!text.contains(bad), "{name} has {bad}");
        }
    }
    for (name, js) in PAGE_SCRIPTS {
        for bad in [
            "XMLHttpRequest",
            "WebSocket",
            "EventSource",
            "sendBeacon",
            "new Image",
            "new Audio",
            "importScripts",
            "import(",
            "Worker(",
            "window.open",
            // reading where the page is (`location.port`) goes nowhere; going somewhere else does
            "location=",
            "location.href",
            "location.assign",
            "location.replace",
            "srcset",
            "poster",
            "formAction",
            "@import",
            // an address set on an element by name, a worker that fetches for the page, an input that loads an image
            "setAttribute('src'",
            "setAttribute(\"src\"",
            "setAttributeNS",
            "serviceWorker",
            "type:'image'",
        ] {
            // passkey.js opens the team relay's confirm page, whose address only the daemon gives (`/api/passkey/...`
            // answers with it): a blank window first, then that address. Nothing else opens a window or goes anywhere.
            if *name == "passkey.js" && (bad == "window.open" || bad == "location.assign") {
                assert!(
                    js.match_indices("window.open(").all(|(i, _)| js[i..].starts_with("window.open('about:blank'"))
                );
                assert!(
                    js.match_indices("location.assign(").all(|(i, _)| js[i..].starts_with("location.assign(r.url)"))
                );
                continue;
            }
            assert!(!js.contains(bad), "{name} has {bad}");
        }
        // No address set as what an element loads (`t.src==='terminal'` compares, and sets nothing).
        assert!(js.match_indices(".src=").all(|(i, _)| js[i + 5..].starts_with('=')), "{name} sets a src");
        // No element that loads what it names is made (h() and sv() in page.js, or the DOM's own calls).
        for tag in [
            "img", "image", "script", "iframe", "frame", "link", "audio", "video", "source", "track", "object",
            "embed", "form", "use", "feImage", "base", "meta",
        ] {
            for made in ["h('", "sv('", "createElement('", "createElementNS(NS,'"] {
                assert!(!js.contains(&format!("{made}{tag}'")), "{name} makes a {tag} element");
            }
        }
        // Styles a script sets name no address: an SVG fill or clip refers only to a part of the page (`url(#...)`).
        assert!(
            js.split("url(").skip(1).all(|rest| rest.starts_with('#') || rest.starts_with("${'#'")),
            "{name} has url("
        );
        if *name == "api.js" {
            // Every request: a path, set apart from any address by its leading slash, of the Huddle that served it.
            for rest in js.split("fetch(").skip(1) {
                assert!(
                    rest.starts_with("path,") || rest.starts_with("'/"),
                    "api.js fetches something other than a path: fetch({})",
                    &rest[..rest.len().min(30)]
                );
            }
            // `path` is only ever one of api.js's own routes: every call is get('/...') or post('/...').
            assert!(!js.contains("http://") && !js.contains("https://"), "api.js names an address");
        } else {
            // `refetch(` (the page's own reading again) is a name of its, not the browser's `fetch`.
            let own = js
                .match_indices("fetch(")
                .all(|(i, _)| js[..i].chars().next_back().is_some_and(|c| c.is_ascii_alphanumeric() || c == '_'));
            assert!(own, "{name} makes a request itself");
        }
    }
    assert!(!PAGE_HTML.contains("style=") && !PAGE_HTML.contains("<style") && !PAGE_HTML.contains(" on"));
    // Every script page.html loads is one the daemon serves, and every one it serves is loaded.
    for (name, _) in PAGE_SCRIPTS {
        assert!(
            PAGE_HTML.contains(&format!("/a/{{{{KEY}}}}/{name}\" nonce=\"{{{{NONCE}}}}\"")),
            "page.html loads {name}"
        );
    }
    // The one anchor allowed: a file the page saves (a report, a copy of the record) is handed to the browser as a
    // download of a blob made here, and the anchor is gone at once. It never points anywhere else.
    const SAVE: &str = "const u=URL.createObjectURL(new Blob([text],{type}));const a=h('a',{href:u,download:name});document.body.append(a);a.click();a.remove();";
    // The one href set: the tab's icon, one of the daemon's own icon files (icon-N or icon-N-rrggbb.svg, see
    // web/foryou.rs), its name changed in place.
    const ICON: &str = "const was=l.getAttribute('href'),u=was.replace(/icon-\\d(-[0-9a-f]{6})?\\.svg$/,`icon-${i}${c?'-'+c:''}.svg`);if(u!==was)l.setAttribute('href',u);";
    for (name, js) in PAGE_SCRIPTS {
        // Links are never made: no anchor element, no href.
        let js = js.replace(SAVE, "").replace(ICON, "");
        assert!(!js.contains("h('a'") && !js.contains("href"), "{name} makes a link");
        // The token goes in a header and nowhere else: not in an address, not in storage.
        assert!(!js.contains("token="), "{name} puts the token in an address");
    }
    // Only api.js holds the token: every call to the daemon goes through it.
    let api = PAGE_SCRIPTS.iter().find(|(n, _)| *n == "api.js").unwrap().1;
    assert!(api.contains("'X-Huddle-Token':TOKEN"));
    for (name, js) in PAGE_SCRIPTS.iter().filter(|(n, _)| *n != "api.js") {
        // A comment may name the route a screen's data comes from (`GET /api/reach`); the code may not.
        let mut code = String::new();
        let mut rest: &str = js;
        while let Some(i) = rest.find("/*") {
            code.push_str(&rest[..i]);
            rest = rest[i + 2..].split_once("*/").map_or("", |(_, after)| after);
        }
        code.push_str(rest);
        // The token's header is never named, not even in a comment, so nothing taken for one can hide it.
        assert!(!js.contains("X-Huddle-Token"), "{name} names the token's header");
        assert!(!code.contains("/api/") && !code.contains("/events"), "{name} calls the daemon itself");
    }
}

/// The page is flat (docs/look.md): nothing fades from one colour to another or into nothing. A `linear-gradient` of one
/// colour written twice is a flat fill with a size of its own, which CSS has no other word for. zoom.js still fades
/// strands that run past the edge of a zoomed day (docs/follow-ups.md).
#[test]
fn nothing_on_the_page_is_a_gradient() {
    for (name, js) in PAGE_SCRIPTS.iter().filter(|(n, _)| *n != "zoom.js") {
        for bad in ["linearGradient", "radialGradient", "linear-gradient", "radial-gradient", "conic-gradient"] {
            assert!(!js.contains(bad), "{name} has {bad}");
        }
    }
    assert!(!PAGE_CSS.contains("radial-gradient") && !PAGE_CSS.contains("conic-gradient"));
    for part in PAGE_CSS.split("linear-gradient(").skip(1) {
        let mut depth = 1;
        let inside: String = part
            .chars()
            .take_while(|c| {
                depth += (*c == '(') as i32 - (*c == ')') as i32;
                depth > 0
            })
            .collect();
        let half = inside.len() / 2;
        assert!(inside.is_char_boundary(half) && inside[..half] == inside[half + 1..], "a gradient: {inside}");
    }
}

#[test]
fn every_page_file_is_served_and_counted() {
    for name in [
        "page.css",
        "api.js",
        "page.js",
        "draw.js",
        "kit.js",
        "clock.js",
        "teamdraw.js",
        "start.js",
        "team.js",
        "computer.js",
        "day.js",
        "follow.js",
        "write.js",
        "rights.js",
        "sum.js",
        "stopped.js",
        "passkey.js",
        "tasks.js",
        "invited.js",
        "host.woff2",
        "mono.woff2",
        "hyphen.woff2",
    ] {
        let (kind, bytes) = asset(name).unwrap();
        assert!(!bytes.is_empty() && !kind.is_empty(), "{name}");
    }
    assert!(asset("page.html").is_none() && asset("../Cargo.toml").is_none());
    let total = PAGE_HTML.len()
        + PAGE_CSS.len()
        + PAGE_SCRIPTS.iter().map(|(_, js)| js.len()).sum::<usize>()
        + HOST_FONT.len()
        + MONO_FONT.len()
        + HYPHEN_FONT.len();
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
    try_http(port, method, path, headers, body).await.unwrap()
}

/// `http`, where nothing may be serving the port.
async fn try_http(
    port: u16,
    method: &str,
    path: &str,
    headers: &[(&str, &str)],
    body: &str,
) -> std::io::Result<(u16, String)> {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let mut s = tokio::net::TcpStream::connect(("127.0.0.1", port)).await?;
    let mut req = format!("{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n");
    for (k, v) in headers {
        req += &format!("{k}: {v}\r\n");
    }
    req += &format!("Content-Length: {}\r\n\r\n{body}", body.len());
    s.write_all(req.as_bytes()).await?;
    let mut got = Vec::new();
    tokio::time::timeout(Duration::from_secs(5), s.read_to_end(&mut got)).await??;
    let text = String::from_utf8_lossy(&got).to_string();
    let status = text.get(9..12).and_then(|c| c.parse().ok()).unwrap_or(0);
    Ok((status, text.split_once("\r\n\r\n").map(|(_, b)| b.to_string()).unwrap_or_default()))
}

/// A page opened on one daemon, and that daemon handing it over to the next (as a restart does).
async fn handed_over() -> (Arc<Daemon>, Arc<Daemon>, PathBuf, u16, String, String, String) {
    handed_over_then(true).await
}

/// `handed_over`; with `stop` false, the first daemon still serves (a restart that has not exited yet).
async fn handed_over_then(stop: bool) -> (Arc<Daemon>, Arc<Daemon>, PathBuf, u16, String, String, String) {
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
    if stop {
        old.web_stop();
    }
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
    new.web_take_over(false).await;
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
async fn a_launch_not_yet_opened_opens_on_the_next_daemon() {
    // A restart soon after `huddle page` (a removal learnt, say): the browser opens the launch file only then.
    let dir = std::env::temp_dir().join(format!("huddle-web-test-{}", random_hex()));
    let old = Arc::new(super::super::test_daemon(crate::config::Config::default()));
    *old.web.lock().unwrap() = Web::at(dir.clone());
    let opened = old.page_open(None).await.unwrap();
    let file = std::fs::read_to_string(&opened.file).unwrap();
    let code = file.split("name=\"code\" value=\"").nth(1).unwrap().split('"').next().unwrap().to_string();
    assert!(old.web_hand_over(), "an unclaimed launch is handed over");
    old.web_stop();
    drop(old);
    let new = Arc::new(super::super::test_daemon(crate::config::Config::default()));
    *new.web.lock().unwrap() = Web::at(dir.clone());
    new.web_take_over(false).await;
    let form = [("Content-Type", "application/x-www-form-urlencoded"), ("Origin", "null")];
    let (status, page) = http(opened.port, "POST", "/claim", &form, &format!("code={code}")).await;
    assert_eq!(status, 200, "{page}");
    assert!(page.contains("\"token\":\""), "{page}");
    // Once only, as on the daemon that wrote it.
    let (status, _) = http(opened.port, "POST", "/claim", &form, &format!("code={code}")).await;
    assert_ne!(status, 200);
    new.web_stop();
    let _ = std::fs::remove_dir_all(dir);
}

#[tokio::test]
async fn a_stopping_daemon_hands_over_no_launch() {
    let dir = std::env::temp_dir().join(format!("huddle-web-test-{}", random_hex()));
    let old = Arc::new(super::super::test_daemon(crate::config::Config::default()));
    *old.web.lock().unwrap() = Web::at(dir.clone());
    let _opened = old.page_open(None).await.unwrap();
    old.web_hand_over_stopping();
    let held = std::fs::read_to_string(dir.join(HAND_OVER_FILE)).unwrap_or_default();
    let v: Value = serde_json::from_str(&held).unwrap_or(Value::Null);
    assert!(v["launches"].as_array().is_none_or(|l| l.is_empty()), "{held}");
    old.web_stop();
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
    new.web_take_over(false).await;
    assert!(!over.exists(), "an old file goes too");
    assert!(new.web.lock().unwrap().server.is_none() && new.web.lock().unwrap().resumes.is_empty());
    let post = [("Origin", format!("http://127.0.0.1:{port}")), ("Content-Type", "application/json".into())];
    let post: Vec<(&str, &str)> = post.iter().map(|(k, v)| (*k, v.as_str())).collect();
    // Nothing of Huddle's serves the port now, so the request fails, at whichever step (the first daemon's listener is
    // closed only once this test waits, so a connection may still be taken and then dropped). Should another program
    // have taken the port meanwhile, it does not answer 200.
    if let Ok((s, _)) = try_http(port, "POST", "/resume", &post, &json!({ "code": code }).to_string()).await {
        assert_ne!(s, 200);
    }
    let _ = std::fs::remove_dir_all(dir);
}

/// A page keeps its event stream open until the daemon exits, so the port has connections closed from this side only
/// when the next daemon wants it. It gets it all the same (Windows, unlike the rest, binds without `SO_REUSEADDR`).
#[tokio::test]
async fn the_next_daemon_gets_the_port_while_a_page_holds_its_side_open() {
    let first = tokio::net::TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
    let port = first.local_addr().unwrap().port();
    let page = tokio::net::TcpStream::connect(("127.0.0.1", port)).await.unwrap();
    let (served, _) = first.accept().await.unwrap();
    drop(served);
    drop(first);
    let next = bind_again(port).await.expect("the port, though the page has not closed its side");
    let again = tokio::net::TcpStream::connect(("127.0.0.1", port)).await.unwrap();
    assert_eq!(next.accept().await.unwrap().1, again.local_addr().unwrap());
    drop(page);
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
    assert_eq!(
        got,
        json!({ "kind": "link", "team": "acme", "computers": 1, "own_relay": false, "vpn": false, "here": null })
    );
    // Unknown fields, and things that are not routes, are refused.
    let r = d.web_team(TOKEN, "read", br#"{"link":"x","as":"y"}"#).await;
    assert_eq!(r.status(), StatusCode::BAD_REQUEST);
    assert_eq!(d.web_team(TOKEN, "nothing", b"{}").await.status(), StatusCode::NOT_FOUND);
    // A name too long for the page is refused before anything runs.
    let long = json!({ "name": "a".repeat(201) }).to_string();
    assert_eq!(d.web_team(TOKEN, "start", long.as_bytes()).await.status(), StatusCode::BAD_REQUEST);
}

// ---- the page's actions (actions.rs, computer.rs) ----

async fn body_of(r: Response) -> Value {
    let b = r.into_body().collect().await.unwrap().to_bytes();
    serde_json::from_slice(&b).unwrap_or(Value::Null)
}

/// The person at the screen: records each window's text and types what `typed` holds.
fn at_screen(d: &Daemon) -> (Arc<crate::locks::Mutex<String>>, Arc<crate::locks::Mutex<Vec<String>>>) {
    let typed = Arc::new(crate::locks::Mutex::new(String::new()));
    let seen = Arc::new(crate::locks::Mutex::new(Vec::new()));
    let (t, s) = (typed.clone(), seen.clone());
    *d.fake_dialog.lock().unwrap() = Some(Arc::new(move |c: &crate::daemon::confirm::ConfirmText| {
        s.lock().unwrap().push(format!("{}\n{}", c.action, c.body));
        crate::daemon::confirm::DialogOutput::Answered { confirm: true, typed: t.lock().unwrap().clone() }
    }));
    (typed, seen)
}

#[tokio::test]
async fn every_new_route_takes_only_its_own_fields() {
    let d = Arc::new(super::super::test_daemon(crate::config::Config::default()));
    for path in [
        "/api/people/remove",
        "/api/people/compare",
        "/api/people/forget",
        "/api/projects/create",
        "/api/projects/change",
        "/api/rights/give",
        "/api/rights/take",
        "/api/gate/set",
        "/api/gate/clear",
        "/api/gate/off",
        "/api/gate/on",
        "/api/approvals/refuse",
        "/api/record/check",
        "/api/agents",
        "/api/agents/take-off",
        "/api/settings",
        "/api/folders",
        "/api/relay",
        "/api/history/clear",
        "/api/health/repair",
        "/api/sessions/new",
    ] {
        let r = d.web_actions_post(TOKEN, 0, path, br#"{"zz":1}"#).await;
        assert_eq!(r.map(|r| r.status()), Some(StatusCode::BAD_REQUEST), "{path}");
        let r = d.web_actions_post(TOKEN, 0, path, b"not json").await;
        assert_eq!(r.map(|r| r.status()), Some(StatusCode::BAD_REQUEST), "{path}");
    }
    // Keeping Huddle running takes a yes or a no, nothing else.
    let r = d.web_actions_post(TOKEN, 0, "/api/agents", br#"{"service":"yes"}"#).await;
    assert_eq!(r.map(|r| r.status()), Some(StatusCode::BAD_REQUEST));
    assert!(d.web_actions_post(TOKEN, 0, "/api/nothing", b"{}").await.is_none());
    assert!(d.web_actions_get("/api/nothing", &HashMap::new()).await.is_none());
    // A right that is not one is refused before any window; a grant over a session with the project it goes by is
    // checked as one (before a team: refused in words, `why` for the page).
    let r =
        d.web_actions_post(TOKEN, 0, "/api/rights/give", br#"{"to":"bob","right":"root","project":"api","minutes":5}"#);
    assert_eq!(r.await.unwrap().status(), StatusCode::BAD_REQUEST);
    let both = br#"{"to":"bob","right":"drive","project":"api","session":"s","minutes":5}"#;
    let v = body_of(d.web_actions_post(TOKEN, 0, "/api/rights/give", both).await.unwrap()).await;
    assert!(v["error"].as_str().unwrap().contains("isn't in a team") && v["why"] == "team", "{v}");
    // Before a team: plain refusals, nothing done.
    let v = body_of(d.web_actions_get("/api/people", &HashMap::new()).await.unwrap()).await;
    assert!(v["error"].as_str().unwrap().contains("isn't in a team"), "{v}");
}

#[tokio::test]
async fn people_say_who_let_whom_in_and_whose_words_were_compared() {
    let w = crate::daemon::approvals::tests::world();
    let v = w.a.page_people().unwrap();
    let person = |p: &str| v["people"].as_array().unwrap().iter().find(|x| x["person"] == json!(p)).unwrap().clone();
    let bob = person("bob");
    assert_eq!(bob["let_in_by"], json!(w.a.person), "{bob}");
    assert_eq!(bob["keys"], json!("changed"), "bob's tablet joined after alex compared words: {bob}");
    let machines: Vec<&str> =
        bob["computers"].as_array().unwrap().iter().map(|c| c["machine"].as_str().unwrap()).collect();
    assert_eq!(machines.len(), 2, "{bob}");
    assert!(machines.contains(&"xps") && machines.contains(&"tablet"));
    for c in bob["computers"].as_array().unwrap() {
        assert_eq!(c["let_in_by"]["person"], json!(w.a.person));
        assert!(c["joined"].as_i64().is_some_and(|t| t > 0));
    }
    // Which computer the comparison covered, and when: the tablet came after it.
    let computer =
        |m: &str| bob["computers"].as_array().unwrap().iter().find(|c| c["machine"] == json!(m)).unwrap().clone();
    assert_eq!(computer("xps")["compared"], json!(true), "{bob}");
    assert!(computer("xps")["compared_at"].as_i64().is_some_and(|t| t > 0), "{bob}");
    assert_eq!(computer("tablet")["compared"], json!(false));
    assert_eq!(computer("tablet")["compared_at"], Value::Null);
    assert_eq!(person("carol")["keys"], json!("unverified"));
    let me = person(&w.a.person);
    assert_eq!(me["computers"][0]["compared"], Value::Null, "one's own computer is not compared");
    assert_eq!(me["me"], json!(true));
    assert_eq!(me["let_in_by"], Value::Null, "the founder let nobody's computer in but its own");
    // The invitations nobody has used: no words, no hash of them; one taken back is gone at once.
    assert_eq!(v["invites"], json!([]), "{v}");
    let secrets = ["one-for-anyone", "one-for-alex", "one-for-bob"];
    let hash = crate::team::hash(secrets[0]);
    {
        let mut g = w.a.inner.lock().unwrap();
        let t = g.team.as_mut().unwrap();
        t.invite(&w.a.key, secrets[0], 24, None);
        t.invite(&w.a.key, secrets[1], 24, Some(w.a.person.clone()));
        t.invite(&w.a.key, secrets[2], 24, Some("bob".into()));
    }
    let v = w.a.page_people().unwrap();
    let open = v["invites"].as_array().unwrap();
    assert_eq!(open.len(), 2, "bob's own is not shown to alex: {v}");
    assert!(!v.to_string().contains(&hash) && !v.to_string().contains(secrets[0]), "{v}");
    let one = open.iter().find(|i| i["own"] == json!(false)).unwrap();
    assert!(one["by"] == json!(w.a.person) && one["until"].as_i64() > one["made"].as_i64(), "{one}");
    let back = |id: String| {
        let d = w.a.clone();
        async move { body_of(d.web_team(TOKEN, "back", json!({ "id": id }).to_string().as_bytes()).await).await }
    };
    let id = one["id"].as_str().unwrap().to_string();
    assert!(back(id.clone()).await["said"].is_string());
    assert!(back(id).await["error"].as_str().unwrap().contains("not open any more"));
    let theirs = w.a.invite_id(&crate::team::hash(secrets[2]));
    assert!(back(theirs).await["error"].is_string(), "bob's own is bob's to take back");
    assert_eq!(w.a.page_people().unwrap()["invites"].as_array().unwrap().len(), 1);
    // Taken out: still listed, as removed. What their tasks say changes with it, so the page is told.
    let before = w.a.tasks_seq().0;
    w.a.remove("carol").unwrap();
    assert!(w.a.tasks_seq().0 > before);
    let v = w.a.page_people().unwrap();
    let carol = v["people"].as_array().unwrap().iter().find(|x| x["person"] == json!("carol")).unwrap().clone();
    assert_eq!(carol["removed"], json!(true), "{carol}");
    assert_eq!(carol["computers"][0]["left"], json!(false), "taken out, not left: {carol}");
}

#[tokio::test]
async fn additions_to_a_project_share_one_window_that_names_them_all() {
    let w = crate::daemon::approvals::tests::world();
    let (typed, seen) = at_screen(&w.a);
    let body = json!({ "name": "web", "repos": ["acme/web"], "people": ["bob", "carol"], "admins": ["bob"] });
    let v = body_of(w.a.web_actions_post(TOKEN, 0, "/api/projects/create", body.to_string().as_bytes()).await.unwrap())
        .await;
    assert!(v["said"].as_str().unwrap().contains("Created project web"), "{v}");
    let ticket = v["confirm"]["ticket"].as_str().unwrap().to_string();
    // Made at once, with only its maker; the rest waits for the window.
    let p = w.a.team_state().unwrap().project("web").unwrap();
    assert_eq!(p.people.keys().cloned().collect::<Vec<_>>(), vec![w.a.person.clone()]);
    *typed.lock().unwrap() = v["confirm"]["code"].as_str().unwrap().to_string();
    let done = w.a.confirm_wait(&ticket, 10).await.unwrap();
    assert_eq!(done.state, crate::proto::ConfirmState::Confirmed, "{}", done.message);
    let text = seen.lock().unwrap().join("\n---\n");
    assert_eq!(seen.lock().unwrap().len(), 1, "one window: {text}");
    for said in [
        "Add bob to project web",
        "Add carol to project web",
        "xps",
        "tablet",
        "air",
        "acme/web",
        "Make bob an admin of project web",
        ONLY_IF_TEXT,
    ] {
        assert!(text.contains(said), "{said} in:\n{text}");
    }
    let p = w.a.team_state().unwrap().project("web").unwrap();
    assert!(p.people.contains_key("bob") && p.people.contains_key("carol") && p.admins.contains(&"bob".to_string()));
    // Taking away is at once; adding, in the same request, through a window that names only the addition.
    let body = json!({ "project": "web", "remove": ["carol"], "add_repos": ["acme/docs"] });
    let v = body_of(w.a.web_actions_post(TOKEN, 0, "/api/projects/change", body.to_string().as_bytes()).await.unwrap())
        .await;
    assert!(!w.a.team_state().unwrap().project("web").unwrap().people.contains_key("carol"), "{v}");
    *typed.lock().unwrap() = v["confirm"]["code"].as_str().unwrap().to_string();
    let done = w.a.confirm_wait(v["confirm"]["ticket"].as_str().unwrap(), 10).await.unwrap();
    assert_eq!(done.state, crate::proto::ConfirmState::Confirmed, "{}", done.message);
    let last = seen.lock().unwrap().last().unwrap().clone();
    assert!(last.contains("acme/docs") && !last.contains("carol"), "{last}");
    assert!(w.a.team_state().unwrap().project("web").unwrap().repos.contains(&"acme/docs".to_string()));
    // Nothing new to add: no window.
    let body = json!({ "project": "web", "add": ["bob"] });
    let v = body_of(w.a.web_actions_post(TOKEN, 0, "/api/projects/change", body.to_string().as_bytes()).await.unwrap())
        .await;
    assert!(v["error"].as_str().unwrap().contains("Nothing to add"), "{v}");
    // A change the person may not make is refused before a window: bob is not an admin of api.
    let body = json!({ "project": "api", "add_repos": ["acme/x"] });
    let v = body_of(w.b.web_actions_post(TOKEN, 0, "/api/projects/change", body.to_string().as_bytes()).await.unwrap())
        .await;
    assert!(v["confirm"].is_null() && v["error"].is_string(), "{v}");
}

const ONLY_IF_TEXT: &str = "Confirm only if you just requested this on your Huddle page.";

#[test]
fn rules_that_ask_no_less_are_told_apart() {
    use super::actions::asks_no_less;
    let s = |v: &[&str]| v.iter().map(|x| x.to_string()).collect::<Vec<_>>();
    let old = crate::proto::PolicyShown {
        project: "p".into(),
        name: "api".into(),
        rules: s(&["class:shell"]),
        approvers: s(&["bob", "carol"]),
        wait_secs: 300,
        hash: String::new(),
    };
    assert!(asks_no_less(None, &s(&["class:shell"]), &[]), "no rules before");
    assert!(asks_no_less(Some(&old), &s(&["class:shell", "class:edit"]), &s(&["bob"])));
    assert!(!asks_no_less(Some(&old), &s(&["class:edit"]), &s(&["bob"])), "a rule dropped");
    assert!(!asks_no_less(Some(&old), &s(&["class:shell"]), &s(&["dana"])), "someone new answers");
    assert!(!asks_no_less(Some(&old), &s(&["class:shell"]), &[]), "anyone with the right answers");
    let anyone = crate::proto::PolicyShown { approvers: Vec::new(), ..old };
    assert!(asks_no_less(Some(&anyone), &s(&["class:shell"]), &[]));
    assert!(!asks_no_less(Some(&anyone), &s(&["class:shell"]), &s(&["bob"])), "a change of who answers");
}

#[tokio::test]
async fn a_copy_of_the_record_is_checked_and_a_changed_one_fails() {
    let w = crate::daemon::approvals::tests::world();
    // A row: a project's rules (recorded; no agent's settings file is written here).
    w.a.gate_set("api", &["class:shell".into()], &[], None).unwrap();
    let copy = w.a.approval_export(false).unwrap();
    let v = w.a.page_record_check(&copy, false);
    assert_eq!(v["report"]["ok"], json!(true), "{v}");
    assert_eq!(v["held_to_this_team"], json!(true));
    assert!(!copy.rows.is_empty());
    let mut changed = copy.clone();
    let r = changed.rows.last_mut().unwrap();
    r.body = r.body.replacen("class:shell", "class:edit", 1);
    let v = w.a.page_record_check(&changed, false);
    assert_eq!(v["report"]["ok"], json!(false), "{v}");
}

#[tokio::test]
async fn a_large_body_is_taken_only_by_the_record_check() {
    let dir = std::env::temp_dir().join(format!("huddle-web-test-{}", random_hex()));
    let d = Arc::new(super::super::test_daemon(crate::config::Config::default()));
    *d.web.lock().unwrap() = Web::at(dir.clone());
    let opened = d.page_open(None).await.unwrap();
    let file = std::fs::read_to_string(&opened.file).unwrap();
    let code = file.split("name=\"code\" value=\"").nth(1).unwrap().split('"').next().unwrap().to_string();
    let form = [("Content-Type", "application/x-www-form-urlencoded"), ("Origin", "null")];
    let (_, page) = http(opened.port, "POST", "/claim", &form, &format!("code={code}")).await;
    let token = page.split("\"token\":\"").nth(1).unwrap().split('"').next().unwrap().to_string();
    let origin = format!("http://127.0.0.1:{}", opened.port);
    let h = [("Origin", origin.as_str()), ("Content-Type", "application/json"), ("X-Huddle-Token", token.as_str())];
    let big = format!("{{\"who\":\"{}\"}}", "x".repeat(MAX_BODY));
    let (s, _) = http(opened.port, "POST", "/api/people/remove", &h, &big).await;
    assert_eq!(s, 413);
    let (s, _) = http(opened.port, "POST", RECORD_CHECK, &h, &big).await;
    assert_eq!(s, 400, "read whole, then refused as not a record");
    // Without the token, or from another site, the new routes are refused as every route is.
    let (s, _) = http(opened.port, "GET", "/api/people", &[], "").await;
    assert_eq!(s, 403);
    let other = [
        ("Origin", "http://attacker.example"),
        ("Content-Type", "application/json"),
        ("X-Huddle-Token", token.as_str()),
    ];
    let (s, _) = http(opened.port, "POST", "/api/gate/off", &other, "{}").await;
    assert_eq!(s, 403);
    d.web_stop();
    let _ = std::fs::remove_dir_all(dir);
}

/// A window names each computer it lets in. A computer that joins the team while the window is open is not let in
/// with the others: nothing is added, and the page asks again.
#[tokio::test]
async fn a_computer_that_joins_while_the_window_is_open_is_not_let_in_unnamed() {
    let w = crate::daemon::approvals::tests::world();
    let seen = Arc::new(crate::locks::Mutex::new(Vec::<String>::new()));
    let typed = Arc::new(crate::locks::Mutex::new(String::new()));
    let (a, s, t) = (w.a.clone(), seen.clone(), typed.clone());
    *w.a.fake_dialog.lock().unwrap() = Some(Arc::new(move |c: &crate::daemon::confirm::ConfirmText| {
        s.lock().unwrap().push(c.body.clone());
        // While the person reads the window, carol's second computer joins.
        let mut team = a.team_state().unwrap();
        if team.active().all(|m| m.machine != "pi") {
            team.put_member(&a.key, iroh::SecretKey::generate().public(), "carol", "pi", true);
            a.inner.lock().unwrap().team = Some(team);
        }
        crate::daemon::confirm::DialogOutput::Answered { confirm: true, typed: t.lock().unwrap().clone() }
    }));
    let body = json!({ "name": "web", "repos": ["acme/web"], "people": ["carol"] });
    let v = body_of(w.a.web_actions_post(TOKEN, 0, "/api/projects/create", body.to_string().as_bytes()).await.unwrap())
        .await;
    *typed.lock().unwrap() = v["confirm"]["code"].as_str().unwrap().to_string();
    let done = w.a.confirm_wait(v["confirm"]["ticket"].as_str().unwrap(), 10).await.unwrap();
    let said = seen.lock().unwrap().join("\n");
    assert!(said.contains("air") && !said.contains("pi"), "{said}");
    assert_eq!(done.state, crate::proto::ConfirmState::Refused, "{}", done.message);
    assert!(done.message.contains("changed while the confirmation dialog was open"), "{}", done.message);
    let p = w.a.team_state().unwrap().project("web").unwrap();
    assert!(!p.people.contains_key("carol"), "carol came in with a computer the window did not name");
}

/// Taking a project's rules away says which rules go. Rules added while the window is open are not taken away with
/// them unsaid: nothing changes, and the page asks again.
#[tokio::test]
async fn rules_added_while_the_window_is_open_are_not_taken_away_unsaid() {
    let w = crate::daemon::approvals::tests::world();
    w.a.gate_set("api", &["writes".into()], &[], None).unwrap();
    let typed = Arc::new(crate::locks::Mutex::new(String::new()));
    let (a, t) = (w.a.clone(), typed.clone());
    *w.a.fake_dialog.lock().unwrap() = Some(Arc::new(move |_c: &crate::daemon::confirm::ConfirmText| {
        // While the person reads the window, a terminal adds a rule.
        a.gate_set("api", &["writes".into(), "class:shell".into()], &[], None).unwrap();
        crate::daemon::confirm::DialogOutput::Answered { confirm: true, typed: t.lock().unwrap().clone() }
    }));
    let v = body_of(w.a.web_actions_post(TOKEN, 0, "/api/gate/clear", br#"{"project":"api"}"#).await.unwrap()).await;
    *typed.lock().unwrap() = v["confirm"]["code"].as_str().unwrap_or_else(|| panic!("{v}")).to_string();
    let done = w.a.confirm_wait(v["confirm"]["ticket"].as_str().unwrap(), 10).await.unwrap();
    assert_eq!(done.state, crate::proto::ConfirmState::Refused, "{}", done.message);
    assert!(done.message.contains("updated while the confirmation dialog was open"), "{}", done.message);
    let rules = w.a.gate_shown().policies.into_iter().find(|p| p.name == "api").map(|p| p.rules);
    assert_eq!(rules.map(|r| r.len()), Some(2), "the rules stay");
}

/// A page reloaded several times in a row: a request the browser gave up is read after the one that followed it. The
/// page the tab holds still comes back by its own code, until a stream opened; then only that page's code does.
#[tokio::test]
async fn a_reload_given_up_and_read_late_does_not_close_the_page() {
    let d = crate::daemon::approvals::tests::world().a.clone();
    let claim = |body: String| {
        let r = d.web_claim(body.as_bytes());
        async move {
            let ok = r.status() == StatusCode::OK;
            let html = String::from_utf8(r.into_body().collect().await.unwrap().to_bytes().to_vec()).unwrap();
            let after = |k: &str| html.split_once(k).map(|(_, t)| t.split('"').next().unwrap().to_string());
            (ok, after("\"token\":\""), after("\"code\":\""))
        }
    };
    let mut page = Page::new(d.web_conn(), random_hex(), now_ms());
    page.streamed = true;
    let first = page.bye.0.clone();
    d.web.lock().unwrap().pages.insert(random_hex(), page);
    // The second reload's request is read and its page runs; then the first's, which the browser gave up.
    let (_, _, second) = claim(format!("again={first}")).await;
    let (ok, _, third) = claim(format!("again={first}")).await;
    assert!(ok);
    let (ok, token, fourth) = claim(format!("again={}", second.clone().unwrap())).await;
    assert!(ok, "the page the tab held comes back");
    assert_eq!(d.web.lock().unwrap().pages.len(), 1, "one page all along");
    // Its stream opens: the codes from before open nothing any more.
    d.web_events(&token.unwrap(), 0);
    for old in [first, second.unwrap(), third.unwrap()] {
        assert!(!claim(format!("again={old}")).await.0);
    }
    assert!(claim(format!("again={}", fourth.unwrap())).await.0);
}

/// Two restarts asked for close together (two pages, or a page and a terminal): the second keeps each page's code,
/// which the page may have on its stream already and is told only once, and the file holds that code's id.
#[tokio::test]
async fn a_second_restart_keeps_each_pages_code() {
    let (old, _new, dir, _port, token, code, answer) = handed_over_then(false).await;
    assert!(old.web_hand_over(), "handed over again");
    let bye = old.web_bye(&token).unwrap();
    assert_eq!((bye["code"].as_str().unwrap(), bye["answer"].as_str().unwrap()), (code.as_str(), answer.as_str()));
    assert_eq!(bye["id"], json!(code_id(&code)));
    let held = std::fs::read_to_string(dir.join(HAND_OVER_FILE)).unwrap();
    assert!(held.contains(&code_id(&code)), "{held}");
    old.web_stop();
    let _ = std::fs::remove_dir_all(dir);
}

/// The page sends its code only to a server that first says the answer for the code's id. Asking with the id takes
/// nothing: the code still works once, after.
#[tokio::test]
async fn the_answer_comes_back_for_the_id_before_the_code_is_sent() {
    let (old, new, dir, port, _token, code, answer) = handed_over().await;
    drop(old);
    new.web_take_over(false).await;
    let post = [("Origin", format!("http://127.0.0.1:{port}")), ("Content-Type", "application/json".into())];
    let post: Vec<(&str, &str)> = post.iter().map(|(k, v)| (*k, v.as_str())).collect();
    let id = code_id(&code);
    let (s, body) = http(port, "POST", "/resume", &post, &json!({ "id": id }).to_string()).await;
    assert_eq!(s, 200, "{body}");
    let got: Value = serde_json::from_str(&body).unwrap();
    assert_eq!(got, json!({ "answer": answer }), "the answer only: no token");
    for bad in [json!({ "id": code_id(&random_hex()) }), json!({ "id": code }), json!({ "id": id, "code": code })] {
        let (s, _) = http(port, "POST", "/resume", &post, &bad.to_string()).await;
        assert_eq!(s, 403, "{bad}");
    }
    let (s, body) = http(port, "POST", "/resume", &post, &json!({ "code": code }).to_string()).await;
    assert_eq!(s, 200, "{body}");
    // Once the code is used, its id says nothing more.
    let (s, _) = http(port, "POST", "/resume", &post, &json!({ "id": id }).to_string()).await;
    assert_eq!(s, 403);
    new.web_stop();
    let _ = std::fs::remove_dir_all(dir);
}

/// A setting that restarts Huddle at once is not sent with one that needs the window: the restart would close the
/// window before the person answers it. Nothing is written, and no window opens.
#[tokio::test]
async fn a_restart_now_is_not_mixed_with_a_change_that_waits_for_the_window() {
    let d = Arc::new(super::super::test_daemon(crate::config::Config::default()));
    let (_typed, seen) = at_screen(&d);
    let before = std::fs::read(crate::paths::config()).ok();
    let body = json!({ "changes": { "lan": false, "share_paths": true } });
    let v = body_of(d.web_actions_post(TOKEN, 0, "/api/settings", body.to_string().as_bytes()).await.unwrap()).await;
    assert!(v["error"].as_str().is_some_and(|e| e.contains("Apply them separately")), "{v}");
    assert!(v["confirm"].is_null() && v["restart"].is_null(), "{v}");
    assert_eq!(std::fs::read(crate::paths::config()).ok(), before, "nothing written");
    assert!(seen.lock().unwrap().is_empty());
}

/// The relay window reads as plain sentences.
#[tokio::test]
async fn the_relay_window_has_no_runs_of_spaces() {
    let w = crate::daemon::approvals::tests::world();
    let seen = Arc::new(crate::locks::Mutex::new(Vec::<String>::new()));
    let s = seen.clone();
    *w.a.fake_dialog.lock().unwrap() = Some(Arc::new(move |c: &crate::daemon::confirm::ConfirmText| {
        s.lock().unwrap().push(c.body.clone());
        crate::daemon::confirm::DialogOutput::Answered { confirm: false, typed: String::new() }
    }));
    let none = json!({ "kind": "none" });
    for relay in [
        json!({ "kind": "own", "url": "relay.example.com" }),
        json!({ "kind": "here", "address": "192.168.1.20" }),
        none.clone(),
    ] {
        if relay == none {
            let mut team = w.a.team_state().unwrap();
            team.meta.body.relay = Some("https://relay.example.com".into());
            w.a.inner.lock().unwrap().team = Some(team);
        }
        let body = json!({ "relay": relay });
        let v = body_of(w.a.web_actions_post(TOKEN, 0, "/api/relay", body.to_string().as_bytes()).await.unwrap()).await;
        let done =
            w.a.confirm_wait(v["confirm"]["ticket"].as_str().unwrap_or_else(|| panic!("{v}")), 10).await.unwrap();
        assert_eq!(done.state, crate::proto::ConfirmState::Refused);
    }
    let text = seen.lock().unwrap().join("\n");
    assert_eq!(seen.lock().unwrap().len(), 3);
    assert!(!text.contains("  "), "{text}");
    assert!(text.contains("the relay https://relay.example.com when"), "{text}");
    assert!(text.contains("at 192.168.1.20:") && text.contains("uses no relay"), "{text}");
}

// ---- the Team drawing's data (days.rs) ----

fn ev(
    origin: &iroh::SecretKey,
    person: &str,
    session: &str,
    seq: u64,
    at: i64,
    repo: &str,
    kind: &str,
) -> crate::activity::Event {
    crate::activity::Event {
        id: 0,
        origin: origin.public().to_string(),
        person: person.into(),
        received_at: at,
        ev: crate::activity::WireEvent {
            session: session.into(),
            seq,
            at,
            label: "s".into(),
            agent: "claude".into(),
            repo: Some(repo.into()),
            kind: kind.into(),
            tool: None,
            class: None,
            target: None,
            branch: None,
        },
    }
}

#[tokio::test]
async fn team_days_hold_shared_work_only_and_the_stretches_together() {
    let d = Arc::new(super::super::test_daemon(crate::config::Config {
        person: Some("alex".into()),
        ..Default::default()
    }));
    let (bob, carol) = (iroh::SecretKey::generate(), iroh::SecretKey::generate());
    let mut team = crate::team::TeamState::found("acme", &d.person, &d.machine, &d.key);
    team.put_member(&d.key, bob.public(), "bob", "xps", true);
    team.put_member(&d.key, carol.public(), "carol", "air", true);
    team.project_create(&d.key, "api", &["acme/api".into()]).unwrap();
    let add = crate::project::Change { add: vec!["bob".into()], ..Default::default() };
    team.project_change(&d.key, "api", &add).unwrap();
    d.inner.lock().unwrap().team = Some(team);

    let now = crate::util::now_ms();
    let hour = 3_600_000;
    let t0 = now - 3 * 86_400_000;
    let me = d.key.clone();
    let rows = vec![
        // bob, in the shared project: one session of two hours, one that runs across a midnight.
        ev(&bob, "bob", "B1", 1, t0, "acme/api", "start"),
        ev(&bob, "bob", "B1", 2, t0 + 2 * hour, "acme/api", "end"),
        ev(&bob, "bob", "B2", 1, t0 + 20 * hour, "acme/api", "start"),
        ev(&bob, "bob", "B2", 2, t0 + 30 * hour, "acme/api", "tool"),
        // bob, in a repository no shared project lists: as if it had come in under projects since changed.
        ev(&bob, "bob", "BX", 1, t0, "acme/secret", "start"),
        // carol shares no project with alex.
        ev(&carol, "carol", "C1", 1, t0, "acme/api", "start"),
        // alex's own, outside any project.
        ev(&me, "alex", "A1", 1, t0 + hour, "alex/notes", "start"),
        // bob's live session that alex joined at +10 h and left at +11 h.
        ev(&bob, "bob", "BL", 1, t0 + 9 * hour, "acme/api", "start"),
        ev(&bob, "bob", "BL", 2, t0 + 12 * hour, "acme/api", "end"),
    ];
    d.inner.lock().unwrap().store.activity_insert(&rows).unwrap();
    d.hist.with(|h| {
        h.session(&crate::history::SessionRow {
            session: "BL".into(),
            role: "guest".into(),
            host: "bob".into(),
            label: "s".into(),
            agent: "claude".into(),
            repo: Some("acme/api".into()),
            first_at: t0 + 10 * hour,
            last_at: t0 + 11 * hour,
        })?;
        h.mark("BL", t0 + 10 * hour, "joined", "bob")?;
        h.mark("BL", t0 + 10 * hour, "joined", "alex")?;
        h.mark("BL", t0 + 11 * hour, "left", "alex")
    });

    let v = body_of(d.web_get(TOKEN, 0, "/api/team/days", &HashMap::new()).await).await;
    let ids: Vec<&str> = v["sessions"].as_array().unwrap().iter().map(|s| s["id"].as_str().unwrap()).collect();
    assert_eq!(ids.len(), 4, "{v}");
    for id in ["B1", "B2", "BL", "A1"] {
        assert!(ids.contains(&id), "{id}: {v}");
    }
    let s = |id: &str| v["sessions"].as_array().unwrap().iter().find(|s| s["id"] == json!(id)).unwrap().clone();
    assert_eq!(s("B1")["project"], json!("api"));
    assert_eq!((s("B1")["start"].as_i64(), s("B1")["end"].as_i64()), (Some(t0), Some(t0 + 2 * hour)));
    assert_eq!(s("B2")["end"].as_i64(), Some(t0 + 30 * hour), "its computer is not online: it ends at its last event");
    assert_eq!(s("A1")["project"], Value::Null, "alex's own, outside any project");
    assert_eq!(s("A1")["person"], json!("alex"));
    assert_eq!(s("BL")["together"], json!([[t0 + 10 * hour, t0 + 11 * hour]]), "{v}");
    // Its stretches of work: quiet from +11 h to +12 h, an hour, so two; the marks widen the first to the leave.
    assert_eq!(s("BL")["runs"], json!([[t0 + 9 * hour, t0 + 11 * hour], [t0 + 12 * hour, t0 + 12 * hour]]), "{v}");
    // A session quiet through a night is two stretches, never one band through the quiet hours.
    assert_eq!(s("B2")["runs"], json!([[t0 + 20 * hour, t0 + 20 * hour], [t0 + 30 * hour, t0 + 30 * hour]]), "{v}");
    assert_eq!(s("B1")["together"], json!([]));
    // The log starts at its oldest row, never before.
    assert_eq!(v["from"].as_i64(), Some(t0));
    assert_eq!(v["keep_days"], json!(14));
    assert_eq!(v["cut"], json!(false));
    // Carol's and the unshared row count nowhere: no person, no number.
    let text = v.to_string();
    assert!(!text.contains("carol") && !text.contains("BX") && !text.contains("secret"), "{text}");
}

#[test]
fn presence_is_read_from_marks_and_the_host_is_in_from_the_start() {
    use super::days::{both, presence};
    let m = |at: i64, kind: &str, p: &str| crate::history::Mark { at, kind: kind.into(), person: p.into() };
    let marks = vec![m(10, "joined", "eli"), m(20, "left", "eli"), m(30, "joined", "eli"), m(15, "driver", "eli")];
    assert_eq!(presence(&marks, "eli", "bob", 0, 50), vec![(10, 20), (30, 50)]);
    assert_eq!(presence(&marks, "bob", "bob", 0, 50), vec![(0, 50)], "the host, with no marks of its own");
    assert_eq!(presence(&marks, "dana", "bob", 0, 50), vec![], "never there");
    assert_eq!(both(&[(0, 50)], &[(10, 20), (30, 60)]), vec![(10, 20), (30, 50)]);
    assert_eq!(both(&[(0, 5)], &[(5, 9)]), vec![]);
}

#[tokio::test]
async fn a_host_sees_who_joined_its_session_and_when() {
    let d = Arc::new(super::super::test_daemon(crate::config::Config {
        person: Some("alex".into()),
        ..Default::default()
    }));
    let bob = iroh::SecretKey::generate();
    let mut team = crate::team::TeamState::found("acme", &d.person, &d.machine, &d.key);
    team.put_member(&d.key, bob.public(), "bob", "xps", true);
    team.project_create(&d.key, "api", &["acme/api".into()]).unwrap();
    team.project_change(&d.key, "api", &crate::project::Change { add: vec!["bob".into()], ..Default::default() })
        .unwrap();
    d.inner.lock().unwrap().team = Some(team);
    let now = crate::util::now_ms();
    let t0 = now - 86_400_000;
    let me = d.key.clone();
    d.inner
        .lock()
        .unwrap()
        .store
        .activity_insert(&[
            ev(&me, "alex", "AL", 1, t0, "acme/api", "start"),
            ev(&me, "alex", "AL", 2, t0 + 100, "acme/api", "end"),
        ])
        .unwrap();
    d.hist.with(|h| {
        h.session(&crate::history::SessionRow {
            session: "AL".into(),
            role: "host".into(),
            host: "alex".into(),
            label: "s".into(),
            agent: "claude".into(),
            repo: Some("acme/api".into()),
            first_at: t0,
            last_at: t0 + 100,
        })?;
        h.session_began("AL", t0)?;
        h.mark("AL", t0 + 20, "joined", "bob")?;
        h.mark("AL", t0 + 60, "left", "bob")
    });
    let v = d.page_team_days().unwrap();
    let al = &v["sessions"][0];
    assert_eq!(al["together"], json!([]), "a row with oneself has no together");
    assert_eq!(al["with"], json!([{ "person": "bob", "together": [[t0 + 20, t0 + 60]] }]), "{v}");
    assert_eq!(al["project"], json!("api"));
}

#[test]
fn the_page_knows_beforehand_whether_a_window_can_open() {
    use super::lifecycle::window_state;
    let w = |found: Option<&str>, not_ready: Option<&str>| crate::proto::WindowCheck {
        helper: "zenity (zenity, else kdialog)".into(),
        found: found.map(Into::into),
        not_ready: not_ready.map(Into::into),
    };
    let exe = std::env::current_exe().unwrap().display().to_string();
    assert_eq!(window_state(&w(Some(&exe), None)), json!({ "ok": true, "why": null }));
    let none = window_state(&w(None, None));
    assert_eq!(none["ok"], json!(false));
    assert!(
        none["why"].as_str().unwrap().contains("zenity") && none["why"].as_str().unwrap().contains("wasn't found"),
        "{none}"
    );
    // A stand-in named but not there opens nothing either.
    assert_eq!(window_state(&w(Some("/nonexistent/asker"), None))["ok"], json!(false));
    let headless = window_state(&w(Some(&exe), Some("no display: DISPLAY and WAYLAND_DISPLAY are not set")));
    assert_eq!(headless["ok"], json!(false));
    assert!(headless["why"].as_str().unwrap().contains("no display"), "{headless}");
    // GET /api/team carries it, before a team too.
    let d = super::super::test_daemon(crate::config::Config::default());
    let v = d.page_team();
    assert!(v["window"]["ok"].is_boolean(), "{v}");
    assert_eq!(v["version"], json!(env!("CARGO_PKG_VERSION")));
    assert!(v["app"].is_boolean() && ["mac", "windows", "linux"].contains(&v["os"].as_str().unwrap()), "{v}");
}

#[tokio::test]
async fn a_session_names_the_other_session_that_changed_its_file_only_where_shared() {
    let d = Arc::new(super::super::test_daemon(crate::config::Config {
        person: Some("alex".into()),
        ..Default::default()
    }));
    let (bob, carol) = (iroh::SecretKey::generate(), iroh::SecretKey::generate());
    let mut team = crate::team::TeamState::found("acme", &d.person, &d.machine, &d.key);
    team.put_member(&d.key, bob.public(), "bob", "xps", true);
    team.put_member(&d.key, carol.public(), "carol", "air", true);
    team.project_create(&d.key, "api", &["acme/api".into()]).unwrap();
    team.project_change(&d.key, "api", &crate::project::Change { add: vec!["bob".into()], ..Default::default() })
        .unwrap();
    d.inner.lock().unwrap().team = Some(team);
    let now = crate::util::now_ms();
    let me = d.key.clone();
    let rows = [
        ev(&me, "alex", "A", 1, now - 5000, "acme/api", "start"),
        ev(&bob, "bob", "B", 1, now - 4000, "acme/api", "start"),
        ev(&carol, "carol", "C", 1, now - 3000, "acme/api", "start"),
    ];
    let side = |k: &iroh::SecretKey, s: &str, p: &str| crate::activity::Side {
        origin: k.public().to_string(),
        session: s.into(),
        person: p.into(),
        label: "s".into(),
    };
    {
        let g = d.inner.lock().unwrap();
        g.store.activity_insert(&rows).unwrap();
        g.store
            .overlap_insert("acme/api", "src/config.rs", &side(&me, "A", "alex"), &side(&bob, "B", "bob"), now - 2000)
            .unwrap();
        g.store
            .overlap_insert("acme/api", "src/lib.rs", &side(&me, "A", "alex"), &side(&carol, "C", "carol"), now - 1000)
            .unwrap();
    }
    let view = d.view(Some(now - 60_000), None, None).unwrap();
    let a = view.sessions.iter().find(|s| s.id == "A").unwrap();
    assert_eq!(a.overlaps.len(), 1, "{:?}", a.overlaps);
    let o = &a.overlaps[0];
    assert_eq!(
        (o.file.as_str(), o.session.as_str(), o.person.as_str(), o.at),
        ("src/config.rs", "B", "bob", now - 2000)
    );
}

#[tokio::test]
async fn folders_carry_the_starts_of_the_sessions_that_ran_in_them() {
    let d = Arc::new(super::super::test_daemon(crate::config::Config::default()));
    let now = crate::util::now_ms();
    let me = d.key.clone();
    {
        let g = d.inner.lock().unwrap();
        let mut ids = Vec::new();
        for (key, cwd) in [("claude:one", "/work/api"), ("claude:two", "/work/api"), ("claude:three", "/work/notes")] {
            let (id, _, _) = g.store.activity_next(key, 1, now, "s").unwrap();
            ids.push(id);
            let r = crate::store::Remembered {
                name: key.replace(':', "-"),
                key: key.into(),
                agent: "claude".into(),
                cwd: cwd.into(),
                repo: (cwd == "/work/api").then(|| "acme/api".into()),
                branch: None,
                doing: None,
                tier: crate::proto::Tier::Pull,
                last_seen: now,
                attached: true,
                mailbox: false,
            };
            g.store.upsert_session(&r, "alex").unwrap();
        }
        let mut rows: Vec<_> = ids
            .iter()
            .enumerate()
            .map(|(i, id)| ev(&me, "alex", id, 1, now - 1000 * (3 - i as i64), "acme/api", "start"))
            .collect();
        rows[2].ev.repo = None;
        // A hook-only session, which no session row remembers: its folder is kept with its activity id.
        let (four, _, _) = g.store.activity_next("claude-code:four", 1, now, "s").unwrap();
        g.store.activity_set_cwd("claude-code:four", "/work/notes").unwrap();
        rows.push(ev(&me, "alex", &four, 1, now - 500, "acme/notes", "start"));
        g.store.activity_insert(&rows).unwrap();
    }
    let v = d.page_folders();
    let ran = v["ran"].as_array().unwrap();
    assert_eq!(ran.len(), 2, "{v}");
    assert_eq!(ran[0]["folder"], json!("/work/api"));
    assert_eq!(ran[0]["repo"], json!("acme/api"));
    assert_eq!(ran[0]["sessions"], json!([now - 3000, now - 2000]));
    assert_eq!(ran[0]["ends"], json!([now - 3000, now - 2000]), "each session's last event, beside its start");
    assert_eq!(ran[1]["folder"], json!("/work/notes"));
    assert_eq!(ran[1]["repo"], json!("acme/notes"), "the repository its events name");
    assert_eq!(ran[1]["sessions"], json!([now - 1000, now - 500]));
    assert_eq!(v["sessions_ran_in"], json!(["/work/api", "/work/notes"]));
}

#[tokio::test]
async fn the_record_reads_as_one_row_per_request_with_how_it_ended() {
    let s = crate::daemon::record::fixture::scenario(Default::default()).await;
    // The gate's computer: three requests asked here, allowed, refused, allowed, by bob.
    let v = s.a.page_record_rows(0).unwrap();
    let rows = v["rows"].as_array().unwrap();
    assert_eq!(rows.len(), 3, "{v}");
    assert_eq!(v["count"], json!(3));
    assert_eq!(v["since"], rows[0]["at"]);
    let answers: Vec<&str> = rows.iter().map(|r| r["answer"].as_str().unwrap()).collect();
    assert_eq!(answers, ["allowed", "refused", "allowed"]);
    for r in rows {
        assert_eq!(r["asked_here"], json!(true));
        assert_eq!(r["by"], json!(s.b.person));
        assert_eq!(r["note"], json!("checked"));
        assert_eq!(r["tool"], json!("Bash"));
    }
    assert!(rows[0]["summary"].as_str().unwrap().contains("git push origin main"), "{v}");
    // The approver's computer: the same three, asked of this person.
    let v = s.b.page_record_rows(0).unwrap();
    let rows = v["rows"].as_array().unwrap();
    assert_eq!(rows.len(), 3, "{v}");
    assert!(rows.iter().all(|r| r["asked_here"] == json!(false) && r["person"] == json!(s.a.person)));
    // A start after all of them: none, but the whole record still counted.
    let v = s.a.page_record_rows(crate::util::now_ms() + 60_000).unwrap();
    assert_eq!((v["rows"].as_array().unwrap().len(), v["count"].as_i64()), (0, Some(3)));
}

#[test]
fn a_computer_offline_since_before_a_restart_keeps_its_last_seen() {
    let d = super::super::test_daemon(crate::config::Config::default());
    let peer = iroh::SecretKey::generate().public();
    assert_eq!(d.seen_kept(&peer), None, "never heard from: no time");
    let t = 1_700_000_000_000;
    d.seen_note(&peer, t, false);
    assert_eq!(d.seen_kept(&peer), Some(t));
    d.seen_note(&peer, t + 60_000, false);
    assert_eq!(d.seen_kept(&peer), Some(t), "presence a minute later is not written yet");
    d.seen_note(&peer, t + 90_000, true);
    assert_eq!(d.seen_kept(&peer), Some(t + 90_000), "a link that closes is written at once");
    d.seen_note(&peer, t, true);
    assert_eq!(d.seen_kept(&peer), Some(t + 90_000), "never back in time");
}

#[cfg(unix)]
#[test]
fn a_system_that_does_not_say_whether_a_socket_listens_is_no_no() {
    assert!(super::listens(true, 1, None) && super::listens(true, 2, None));
    assert!(!super::listens(true, 0, None));
    assert!(super::listens(false, 0, Some(libc::ENOPROTOOPT)));
    assert!(!super::listens(false, 0, Some(libc::ENOTSOCK)));
}
