//! The App launches this sidecar with agentapi on PATH. Mail arrives over the existing daemon event stream.
use crate::{agent, client::Link, proto::*, util};
use anyhow::{Context, Result};
use serde_json::Value;
use std::{process::Stdio, time::Duration};
use tokio::{sync::mpsc, task::JoinSet};

pub fn app_transcript(path: &str) -> bool {
    path.replace('\\', "/").contains("/.gemini/antigravity/brain/")
}

/// The answer that ends an Antigravity transcript (JSON lines): the text of its last `PLANNER_RESPONSE`, if nothing came
/// from the person after it. Only the file's end is read.
pub fn last_answer(transcript: &std::path::Path) -> Option<String> {
    use std::io::{Read, Seek, SeekFrom};
    const END: u64 = 1 << 20;
    let mut file = std::fs::File::open(transcript).ok()?;
    let from = file.metadata().ok()?.len().saturating_sub(END);
    file.seek(SeekFrom::Start(from)).ok()?;
    let mut bytes = Vec::new();
    file.take(END).read_to_end(&mut bytes).ok()?;
    for line in String::from_utf8_lossy(&bytes).lines().rev() {
        let Ok(step) = serde_json::from_str::<Value>(line) else { continue };
        match step["type"].as_str() {
            Some("PLANNER_RESPONSE") => {
                let text = step["content"].as_str().unwrap_or_default().trim();
                if !text.is_empty() {
                    return Some(text.to_string());
                }
            }
            Some("USER_INPUT") => return None,
            _ => {}
        }
    }
    None
}

pub async fn run() -> Result<()> {
    agent::command_for("agentapi").context("Antigravity must launch this sidecar with agentapi on PATH")?;
    let (tx, mut events) = mpsc::unbounded_channel();
    let link = Link::new(Some(tx));
    let mut heartbeat = tokio::time::interval(Duration::from_secs(5));
    let mut deliveries = JoinSet::new();
    loop {
        tokio::select! {
            _ = heartbeat.tick() => {
                // Reattaches after daemon restart, discovers newly opened conversations, and retries failed handoffs.
                if link.call::<Value>(Request::AntigravityAttach).await.is_err() {
                    eprintln!("Huddle: waiting for the local delivery service");
                }
            }
            Some(Event::Deliver { key, ids, text }) = events.recv() => {
                let link = link.clone();
                deliveries.spawn(async move {
                    let Some(id) = key.strip_prefix("antigravity:") else { return };
                    let Some(command) = agent::command_for("agentapi") else {
                        let _ = link.call::<Value>(Request::PushFailed {key,ids}).await;
                        return;
                    };
                    let result = tokio::time::timeout(Duration::from_secs(30),
                        util::no_window(tokio::process::Command::from(command))
                            .args(["send-message", id, &text]).stdin(Stdio::null())
                            .stdout(Stdio::null()).stderr(Stdio::null()).kill_on_drop(true).status()).await;
                    let request = if matches!(result, Ok(Ok(status)) if status.success()) {
                        Request::Delivered { key, ids }
                    } else {
                        eprintln!("Huddle: Antigravity handoff failed; the same messages remain queued");
                        Request::PushFailed { key, ids }
                    };
                    let _ = link.call::<Value>(request).await;
                });
            }
            Some(_) = deliveries.join_next(), if !deliveries.is_empty() => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::last_answer;

    #[test]
    fn the_answer_of_a_turn_is_the_last_planner_response_since_the_prompt() {
        let dir = std::env::temp_dir().join(format!("huddle-agy-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("transcript_full.jsonl");
        let write = |lines: &[&str]| std::fs::write(&file, lines.join("\n")).unwrap();
        let (ask, call, ran, said) = (
            r#"{"type":"USER_INPUT","content":"<USER_REQUEST>list them</USER_REQUEST>"}"#,
            r#"{"type":"PLANNER_RESPONSE","content":""}"#,
            r#"{"type":"GENERIC","content":"exit 0"}"#,
            r#"{"type":"PLANNER_RESPONSE","content":"There are two.\n"}"#,
        );
        write(&[ask, call, ran, said]);
        assert_eq!(last_answer(&file).as_deref(), Some("There are two."));
        // The next prompt has no answer yet: the earlier one is not its.
        write(&[ask, said, ask, call, ran]);
        assert_eq!(last_answer(&file), None);
        write(&["not json"]);
        assert_eq!(last_answer(&file), None);
        assert_eq!(last_answer(&dir.join("none")), None);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
