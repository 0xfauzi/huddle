//! Tasks, as the page reads them (`daemon/tasks.rs`): the list (`GET /api/tasks`, `?project=` for one project), one
//! task whole (`GET /api/tasks?id=`), and the acts (`POST /api/tasks`, the same acts as `huddle task` and the agents'
//! tools). The stream says `{"k":"tasks"}` when they change, and every half minute so that how old the news is, and who
//! is away, stays true.

use super::*;

/// The paths these routes answer.
pub(super) fn ours(path: &str) -> bool {
    path == "/api/tasks"
}

/// An act's body, at most (bytes): a handover's fields at their longest, and room.
const MAX_BODY: usize = 24 * 1024;

impl Daemon {
    pub(super) fn web_tasks_get(&self, q: &HashMap<String, String>) -> Response {
        let v = match (q.get("id"), q.get("project")) {
            (Some(id), _) if crate::tasks::id_ok(id) => {
                self.task_view(id, true).ok_or_else(|| anyhow!("There is no such task here."))
            }
            (Some(_), _) => return refuse(StatusCode::NOT_FOUND),
            (None, p) => self.tasks_list(p.map(|p| p.as_str()).filter(|p| !p.is_empty() && p.len() <= 200), true),
        };
        match v {
            Ok(v) => reply_json(v),
            Err(e) => said_no(e),
        }
    }

    pub(super) async fn web_tasks_post(self: &Arc<Self>, body: &[u8]) -> Response {
        if body.len() > MAX_BODY {
            return refuse(StatusCode::PAYLOAD_TOO_LARGE);
        }
        let Ok(act) = serde_json::from_slice::<Value>(body) else { return refuse(StatusCode::BAD_REQUEST) };
        // The page asks, takes and answers for its person; what an agent's tool or the terminal does is not a page's.
        if !matches!(act["act"].as_str(), Some("ask" | "send" | "discard" | "answer" | "read" | "context")) {
            return refuse(StatusCode::BAD_REQUEST);
        }
        match self.task_act(None, act).await {
            Ok(v) => reply_json(v),
            Err(e) if e.to_string().starts_with("not a task act") => refuse(StatusCode::BAD_REQUEST),
            Err(e) => said_no(e),
        }
    }

    /// `{"k":"tasks"}` on a page's stream when tasks change, and every half minute; ends with the stream.
    pub(super) fn tasks_feed(self: &Arc<Self>, tx: mpsc::Sender<Bytes>) {
        let d = self.clone();
        tokio::spawn(async move {
            let mut said = u64::MAX;
            loop {
                let (seq, changed) = d.tasks_seq();
                let woke = changed.notified();
                if seq != said {
                    said = seq;
                    if tx.send(Bytes::from(format!("{{\"k\":\"tasks\",\"seq\":{seq}}}\n"))).await.is_err() {
                        return;
                    }
                }
                tokio::select! {
                    _ = woke => {}
                    _ = tokio::time::sleep(Duration::from_secs(30)) => said = u64::MAX,
                    _ = tx.closed() => return,
                }
            }
        });
    }
}
