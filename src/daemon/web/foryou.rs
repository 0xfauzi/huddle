//! What is for the person, as the page reads it (`daemon::foryou`): what waits and what was told, and where each page
//! is, so that the screen is not told what a page in front already shows.

use super::*;

/// `POST /api/front`: this page is (or is no longer) in front, at a place (`team`, `project`, `session:<id>`).
#[derive(Deserialize)]
struct FrontBody {
    front: bool,
    place: String,
}

/// The paths these routes answer.
pub(super) fn ours(path: &str) -> bool {
    matches!(path, "/api/foryou" | "/api/front")
}

impl Daemon {
    pub(super) fn web_foryou_get(&self, q: &HashMap<String, String>) -> Response {
        let after = q.get("after").and_then(|a| a.parse::<u64>().ok()).unwrap_or(u64::MAX);
        reply_json(self.foryou_page(after))
    }

    pub(super) fn web_foryou_post(&self, token: &str, path: &str, body: &[u8]) -> Response {
        match path {
            "/api/front" => {
                let Some(b) = serde_json::from_slice::<FrontBody>(body).ok().filter(|b| b.place.len() <= 240) else {
                    return refuse(StatusCode::BAD_REQUEST);
                };
                self.foryou_front(token, b.front, &b.place);
                reply_json(json!({}))
            }
            _ => refuse(StatusCode::NOT_FOUND),
        }
    }

    /// The pages whose stream is open now.
    pub(in crate::daemon) fn web_streaming(&self) -> HashSet<String> {
        let w = self.web.lock().unwrap();
        w.pages.iter().filter(|(_, p)| p.streams > 0).map(|(t, _)| t.clone()).collect()
    }

    /// The launch `file` opens the page at `go` (a press on a notification).
    pub(in crate::daemon) fn web_launch_go(&self, file: &str, go: &str) {
        let mut w = self.web.lock().unwrap();
        if let Some(l) = w.launches.values_mut().find(|l| l.file.as_os_str() == file) {
            l.go = Some(go.to_string());
        }
    }

    /// What the stream says of what is for the person, when it changed: the count, and what came after `after`.
    pub(super) fn foryou_stream(&self, after: &mut u64, hash: &mut Option<blake3::Hash>) -> Option<Value> {
        let mut v = self.foryou_page(*after);
        let h = blake3::hash(&serde_json::to_vec(&v["waits"]).unwrap_or_default());
        let seq = v["seq"].as_u64().unwrap_or(0);
        if hash.is_some_and(|o| o == h) && seq <= *after {
            return None;
        }
        (*after, *hash) = (seq, Some(h));
        v["k"] = json!("foryou");
        Some(v)
    }
}

/// The tab's icon: the person's strand, soft and grey, with a black bar across it for each thing that waits for them
/// (one to three; three for more). The count itself is in the tab's title. Light and dark tabs each get their ink.
pub(super) fn icon(name: &str) -> Option<(&'static str, Bytes)> {
    let n: usize = name.strip_prefix("icon-")?.strip_suffix(".svg")?.parse().ok().filter(|n| *n <= 3)?;
    let bars: String = (0..n)
        .map(|i| format!(r#"<line class="w" x1="{x}" y1="6" x2="{x}" y2="26" stroke-width="4.5"/>"#, x = 24 - i * 8))
        .collect();
    let svg = format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><style>.s{{stroke:#9a9690}}.w{{stroke:#111}}@media (prefers-color-scheme:dark){{.s{{stroke:#8d8a85}}.w{{stroke:#f4f2ee}}}}</style><g fill="none" stroke-linecap="round"><line class="s" x1="4" y1="16" x2="28" y2="16" stroke-width="5"/>{bars}</g></svg>"#
    );
    Some(("image/svg+xml", Bytes::from(svg)))
}
