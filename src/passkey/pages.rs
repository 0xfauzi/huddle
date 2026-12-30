//! The confirm and register pages that the team's relay serves (`GET /huddle/confirm`, `GET /huddle/register`), with
//! the two fonts of Huddle's page. Static: everything a page shows comes in its address fragment, which browsers never
//! send to a server, or by one message from the Huddle page that opened it. The policy lets the pages run only their
//! own inline script and style (by hash), load only these fonts, and send nothing anywhere.

use std::sync::OnceLock;

const HTML: &str = include_str!("../web/relay.html");
const CSS: &str = include_str!("../web/relay.css");
const COMMON: &str = include_str!("../web/relay-common.js");
const CONFIRM: &str = include_str!("../web/relay-confirm.js");
const REGISTER: &str = include_str!("../web/relay-register.js");
const HOST_FONT: &[u8] = include_bytes!("../web/host.woff2");
const MONO_FONT: &[u8] = include_bytes!("../web/mono.woff2");

pub const CONFIRM_PATH: &str = "/huddle/confirm";
pub const REGISTER_PATH: &str = "/huddle/register";

/// One page, built once: its bytes and its policy.
pub struct Page {
    pub body: String,
    pub csp: String,
}

fn hash(s: &str) -> String {
    format!("'sha256-{}'", data_encoding::BASE64.encode(&super::sha256(s.as_bytes())))
}

fn build(title: &str, top: &str, h1: &str, go: &str, script: &str) -> Page {
    let script = format!("{COMMON}\n{script}");
    let csp = format!(
        "default-src 'none'; script-src {}; style-src {}; font-src 'self'; img-src 'none'; connect-src 'none'; \
         form-action 'none'; frame-ancestors 'none'; base-uri 'none'",
        hash(&script),
        hash(CSS)
    );
    let body = HTML
        .replace("__TITLE__", title)
        .replace("__TOP__", top)
        .replace("__H1__", h1)
        .replace("__GO__", go)
        .replace("__STYLE__", CSS)
        .replace("__SCRIPT__", &script);
    Page { body, csp }
}

pub fn confirm_page() -> &'static Page {
    static P: OnceLock<Page> = OnceLock::new();
    P.get_or_init(|| {
        build("Huddle: confirm", "confirm with your passkey", "Confirm", "Confirm with your passkey", CONFIRM)
    })
}

pub fn register_page() -> &'static Page {
    static P: OnceLock<Page> = OnceLock::new();
    P.get_or_init(|| {
        let words = serde_json::to_string(&crate::invite::words()).expect("words serialize");
        build(
            "Huddle: add a passkey",
            "add a passkey",
            "Add a passkey",
            "Make a passkey",
            &REGISTER.replace("__WORDS__", &words),
        )
    })
}

/// What the relay answers for `path`, if it is one of these: content type, body, and the policy (none for fonts).
pub fn serve(path: &str) -> Option<(&'static str, &'static [u8], Option<&'static str>)> {
    let page = |p: &'static Page| ("text/html; charset=utf-8", p.body.as_bytes(), Some(p.csp.as_str()));
    Some(match path {
        CONFIRM_PATH => page(confirm_page()),
        REGISTER_PATH => page(register_page()),
        "/huddle/host.woff2" => ("font/woff2", HOST_FONT, None),
        "/huddle/mono.woff2" => ("font/woff2", MONO_FONT, None),
        _ => return None,
    })
}

/// The headers every answer of `serve` carries, beside its type. No `Cross-Origin-Opener-Policy`: it would cut the
/// page off from the Huddle page that opened it, and the answer could not go back.
pub fn headers(csp: Option<&str>) -> Vec<(&'static str, String)> {
    let mut h = vec![
        ("Referrer-Policy", "no-referrer".to_string()),
        ("Cache-Control", "no-store".to_string()),
        ("X-Content-Type-Options", "nosniff".to_string()),
        ("X-Frame-Options", "DENY".to_string()),
        ("Cross-Origin-Resource-Policy", "same-origin".to_string()),
    ];
    if let Some(c) = csp {
        h.push(("Content-Security-Policy", c.to_string()));
    }
    h
}
