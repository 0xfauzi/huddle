//! What is for the person, as the page reads it (`daemon::foryou`): what waits and what was told, and where each page
//! is, so that the screen is not told what a page in front already shows.

use super::*;

/// `POST /api/front`: this page is (or is no longer) in front, at a place (`team`, `project`, `session:<id>`), and
/// the keys of what waits that it draws in view there (`foryou::Thing::key`).
#[derive(Deserialize)]
struct FrontBody {
    front: bool,
    place: String,
    #[serde(default)]
    keys: Option<Vec<String>>,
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
                let Some(b) = serde_json::from_slice::<FrontBody>(body).ok().filter(|b| {
                    b.place.len() <= 240
                        && b.keys.as_ref().is_none_or(|k| k.len() <= 400 && k.iter().all(|k| k.len() <= 240))
                }) else {
                    return refuse(StatusCode::BAD_REQUEST);
                };
                self.foryou_front(token, b.front, &b.place, b.keys);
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

    /// A press on a notification while a page that acts for the person is open (`Daemon::acting_conns`): that page
    /// goes to `go` and asks its browser to come to the front, in place of a second page that could only watch. The
    /// page's token, when there is one.
    pub(in crate::daemon) fn web_bring(&self, go: &str) -> Option<String> {
        let acting = self.acting_conns();
        let token = {
            let mut w = self.web.lock().unwrap();
            let t = w
                .pages
                .iter()
                .filter(|(_, p)| p.streams > 0 && acting.contains(&p.conn))
                .max_by_key(|(_, p)| p.conn)
                .map(|(t, _)| t.clone())?;
            w.gos.insert(t.clone(), go.to_string());
            t
        };
        self.foryou_changed.notify_waiters();
        Some(token)
    }

    /// What the stream says of what is for the person, when it changed: the count, and what came after `after`.
    pub(super) fn foryou_stream(&self, after: &mut u64, hash: &mut Option<blake3::Hash>) -> Option<Value> {
        let mut v = self.foryou_page(*after);
        // (what is new and not read yet too: read on another page, or another computer, it leaves the header's line)
        let h = blake3::hash(&serde_json::to_vec(&json!([v["waits"], v["news"]])).unwrap_or_default());
        let seq = v["seq"].as_u64().unwrap_or(0);
        if hash.is_some_and(|o| o == h) && seq <= *after {
            return None;
        }
        (*after, *hash) = (seq, Some(h));
        v["k"] = json!("foryou");
        Some(v)
    }
}

/// The tab's icon: the person's strand, soft and round-ended in their colour (`icon-1-3b6cf5.svg`: the page knows it;
/// grey without one), with one black bar across it while anything waits for them (`icon-1`; `icon-0`: nothing). How
/// many is in the tab's title. The bar is light on a dark tab.
pub(super) fn icon(name: &str) -> Option<(&'static str, Bytes)> {
    let rest = name.strip_prefix("icon-")?.strip_suffix(".svg")?;
    let (n, colour) = rest.split_once('-').map_or((rest, None), |(n, c)| (n, Some(c)));
    let waits = n.parse::<usize>().ok().filter(|n| *n <= 3)? > 0;
    let colour = match colour {
        None => "#9a9690".to_string(),
        Some(c) if c.len() == 6 && c.bytes().all(|b| b.is_ascii_hexdigit()) => format!("#{c}"),
        Some(_) => return None,
    };
    // A strand with one soft swell of work, as the page draws a person (draw.js), and the bar where it waits.
    let strand = r#"<path class="s" d="M5 16.4C9 16.4 10.5 16.4 12.5 15.5S15 12.6 16.5 12.6 18.5 14.6 20.5 15.5 23 16.4 27 16.4" stroke-width="4.2"/>"#;
    let bar = if waits { r#"<line class="w" x1="22" y1="5.5" x2="22" y2="26.5" stroke-width="5"/>"# } else { "" };
    let svg = format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><style>.s{{stroke:{colour}}}.w{{stroke:#111}}@media (prefers-color-scheme:dark){{.w{{stroke:#f4f2ee}}}}</style><g fill="none" stroke-linecap="round" stroke-linejoin="round">{strand}{bar}</g></svg>"#
    );
    Some(("image/svg+xml", Bytes::from(svg)))
}
