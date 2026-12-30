//! `GET /api/record/rows`: the approval record as the page shows it, one row per request asked here or of this person,
//! with how it ended. Read from this computer's own record only; nothing is asked of anyone.

use super::*;
use crate::approval::{Decision, RecordBody};

/// Rows read from the record at most, and requests answered at most (choices: a page shows a day or a week; the whole
/// record is Save a copy).
const MAX_READ: u32 = 200_000;
pub const MAX_ROWS: usize = 2_000;

impl Daemon {
    /// The requests from `since` on, newest last, at most `MAX_ROWS` (the newest, with `cut`); `count`, `since` and
    /// `hours` of the whole record.
    pub(super) fn page_record_rows(&self, since: i64) -> Result<Value> {
        let (rows, (count, first), hours) = {
            let g = self.inner.lock().unwrap();
            (g.store.record_since(since, MAX_READ)?, g.store.record_requests()?, g.store.record_request_hours()?)
        };
        let mut out: Vec<Value> = Vec::new();
        let mut at_of: HashMap<String, usize> = HashMap::new();
        for row in &rows {
            let Ok(body) = serde_json::from_str::<RecordBody>(&row.body) else { continue };
            let end = |answer: &str, by: Option<&str>, note: Option<&str>| {
                (answer.to_string(), by.map(str::to_string), note.map(str::to_string))
            };
            let (asked, outcome) = match &body {
                RecordBody::Request { request, input, .. } => (Some((request, input, true)), None),
                RecordBody::Received { request, input, .. } => (Some((request, input, false)), None),
                RecordBody::Answer { answer, .. } | RecordBody::Answered { answer, .. } => {
                    let a = &answer.body;
                    let word = if a.decision == Decision::Allow { "allowed" } else { "refused" };
                    (None, Some(end(word, Some(&a.approver), (!a.note.is_empty()).then_some(a.note.as_str()))))
                }
                RecordBody::Timeout {} | RecordBody::ExpiredUnanswered {} => (None, Some(end("timeout", None, None))),
                RecordBody::NoApprover { .. } => (None, Some(end("no-approver", None, None))),
                RecordBody::Busy {} => (None, Some(end("busy", None, None))),
                RecordBody::Withdrawn { .. } => (None, Some(end("withdrawn", None, None))),
                _ => (None, None),
            };
            if let Some((request, input, here)) = asked {
                let r = &request.body;
                let summary = input.as_deref().map(|i| super::super::approvals::summary(&r.tool, i));
                // the whole call, as the approver was shown it (a command cut at 80 characters says less than was
                // allowed or refused)
                let whole = input.as_deref().map(|i| super::super::approvals::whole(&r.tool, i));
                at_of.insert(r.id.clone(), out.len());
                out.push(json!({
                    "id": r.id,
                    "at": row.at,
                    "session": r.session,
                    "person": r.owner,
                    "where": r.label,
                    "repo": r.repo,
                    "tool": r.tool,
                    "agent": r.agent,
                    "summary": summary,
                    "whole": whole,
                    "asked_here": here,
                    "answer": null,
                    "by": null,
                    "note": null,
                }));
            } else if let (Some((answer, by, note)), Some(id)) = (outcome, row.request.as_ref()) {
                // The first ending counts; a later one (an answer after a timeout) does not change it.
                if let Some(&i) = at_of.get(id)
                    && out[i]["answer"].is_null()
                {
                    out[i]["answer"] = json!(answer);
                    out[i]["by"] = json!(by);
                    out[i]["note"] = json!(note);
                    out[i]["answered_at"] = json!(row.at);
                }
            }
        }
        let cut = out.len() > MAX_ROWS;
        let rows: Vec<Value> = out.split_off(out.len().saturating_sub(MAX_ROWS));
        // `hours`: every request of the whole record counted by the hour it was asked, [hour start, count], for the
        // page's drawing of the record; the page sorts them into its own days.
        let hours: Vec<Value> = hours.into_iter().map(|(h, n)| json!([h * 3_600_000, n])).collect();
        Ok(json!({ "count": count, "since": first, "from": since, "cut": cut, "rows": rows, "hours": hours }))
    }
}
