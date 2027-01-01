//! Huddle in Codex's footer: a statusline provider over Huddle's own MCP server. Codex lists the `footer` tool, sees
//! its `openai/ui` statusline entry point and reads `ui://huddle/footer` about once a second with the shown thread in
//! the read's `_meta`. What it shows is what `huddle statusline` shows (`statusline::render`): who is here, who drives,
//! what waits. It only reads: nothing is marked read, nothing is sent.

use crate::proto::StatusLineInfo;
use rmcp::model::{MetaObject, Resource, Tool};
use serde_json::{Value, json};
use std::sync::Arc;

/// The footer's resource.
pub const URI: &str = "ui://huddle/footer";
/// The tool that carries the statusline entry point.
pub const TOOL: &str = "footer";

/// Listed for Codex only: other agents have no footer to put it in.
pub fn tool() -> Tool {
    let schema = json!({"type": "object", "properties": {}});
    let mut t = Tool::new(
        TOOL,
        "Huddle status footer showing online teammates, active driver, and pending items (updates automatically; no need to call).",
        Arc::new(schema.as_object().cloned().unwrap_or_default()),
    );
    t.title = Some("Huddle".into());
    let meta = json!({"openai/ui": {"entrypoints": [{"type": "statusline", "resourceUri": URI}]}});
    t.meta = Some(MetaObject(meta.as_object().cloned().unwrap_or_default()));
    t
}

pub fn resource() -> Resource {
    let mut r = Resource::new(URI, "footer");
    r.mime_type = Some("application/json".into());
    r
}

/// The thread Codex shows, from a read's `_meta`.
pub fn thread_id(meta: Option<&serde_json::Map<String, Value>>) -> Option<String> {
    let id = meta?.get("com.openai/codex-statusline-state")?.get("thread")?.get("id")?.as_str()?;
    Some(id.to_string())
}

fn text(t: &str, color: Option<&str>) -> Value {
    match color {
        Some(c) => json!({"type": "text", "props": {"color": c}, "children": [t]}),
        None => json!({"type": "text", "children": [t]}),
    }
}

fn badge(t: &str, color: &str) -> Value {
    json!({"type": "badge", "props": {"color": color}, "children": [t]})
}

/// The footer for `info` (None: no daemon to ask), as Codex's statusline tree: the same words as the status line.
pub fn render(info: Option<&StatusLineInfo>) -> Value {
    let Some(i) = info else {
        return json!({"type": "row", "props": {"gap": 1}, "children": [badge("huddle", "danger"), text("not running", None)]});
    };
    let lines = crate::statusline::render(i);
    let mut kids = vec![badge("huddle", "info")];
    for (n, line) in lines.lines().enumerate() {
        let line = line.strip_prefix("huddle: ").unwrap_or(line);
        kids.push(if n == 0 { text(line, Some("status-metadata")) } else { text(line, Some("warning")) });
    }
    json!({"type": "row", "props": {"gap": 1, "rowGap": 0, "wrap": "wrap"}, "children": kids})
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::proto::Waits;

    #[test]
    fn the_footer_says_what_the_status_line_says() {
        let i = StatusLineInfo {
            team: true,
            seen: "live".into(),
            here: vec!["bob".into()],
            waiting: Some(Waits { count: 1, from: vec!["bob".into()], first: "can you pair at 3?".into(), to: None }),
            ..Default::default()
        };
        let s = render(Some(&i)).to_string();
        assert!(s.contains("on | bob online") && s.contains("1 from bob: can you pair at 3?"), "{s}");
        assert!(render(None).to_string().contains("not running"));
        let t = serde_json::to_value(tool()).unwrap();
        assert_eq!(t["_meta"]["openai/ui"]["entrypoints"][0]["resourceUri"], URI);
    }
}
