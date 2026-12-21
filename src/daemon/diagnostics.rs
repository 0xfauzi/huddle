use super::Daemon;
use crate::{CLI, approval, util};
use anyhow::Result;
use serde_json::{Value, json};

impl Daemon {
    pub(super) fn diagnostics(&self) -> Result<Value> {
        let mut g = self.inner.lock().unwrap();
        self.prune(&mut g);
        let now = util::now_ms();
        let mut sessions = Vec::new();
        for l in g.live.values().take(64) {
            let (unread, oldest) = g.store.queue_health(&self.addr(&l.name))?;
            sessions.push(json!({
                "agent": crate::usage::family(&l.reg.agent), "tier": l.reg.tier,
                "status": l.status.as_ref().map_or("live", |(s, _)| s.as_str()),
                "hookAgeMs": l.last_hook.map(|at| now.saturating_sub(at).max(0)),
                "sessionLinked": l.reg.agent_session_id.as_ref().is_some_and(|id| l.reg.key == format!("{}:{id}", l.reg.agent)),
                "adapterConnected": l.mcp_push && l.conn.is_some_and(|id| g.conns.contains_key(&id)),
                "unread": unread, "queueAgeMs": oldest.map(|at| now.saturating_sub(at).max(0)),
            }));
        }
        // These snapshots leave the machine: no names, paths, conversation ids, or message contents.
        Ok(json!({"observedAt": now, "sessions": sessions, "truncated": g.live.len() > 64}))
    }

    /// `huddle doctor`'s lines on the approval gate and the approval record. They stay on this machine.
    pub(super) fn approval_doctor(&self) -> Vec<String> {
        let (n, off) = {
            let gs = self.gate.lock().unwrap();
            (gs.policies.len(), gs.off)
        };
        let mut out = Vec::new();
        if off {
            out.push(format!("Approval gate: off on this machine ({n} policies): run `{CLI} gate on`"));
        } else if n > 0 {
            let spec = {
                let gs = self.gate.lock().unwrap();
                crate::gate::spec(&gs.policies.values().map(|(p, _)| p.clone()).collect::<Vec<_>>())
            };
            let seen = crate::setup::gate_settings_seen(None, spec.as_ref());
            let claude = seen.iter().find(|s| s.agent == "claude-code");
            let missing = match claude {
                Some(s) if s.disable_all_hooks => Some("Claude Code has every hook off (disableAllHooks)"),
                Some(s) if s.entry && s.exact == Some(false) => {
                    Some("Claude Code entry is not the one the gate writes (command, matcher or timeout changed)")
                }
                Some(s) if s.entry && s.on_failure_block => None,
                Some(s) if s.entry => Some("Claude Code entry present without onFailure block"),
                _ => Some("Claude Code entry missing"),
            };
            out.push(match missing {
                None => format!("Approval gate: {n} policies, Claude Code entry present with onFailure block"),
                Some(m) => format!("Approval gate: {n} policies, {m}: run `{CLI} gate on`"),
            });
        } else {
            out.push("Approval gate: no policy".into());
        }
        match self.approval_export(false) {
            Ok(b) if b.rows.is_empty() => out.push("Approval record: no rows".into()),
            Ok(b) => {
                let fails = approval::chain_failures(&b);
                let n = b.rows.len();
                match fails.first() {
                    None => out.push(format!(
                        "Approval record: {n} rows, chain intact through row {}",
                        b.rows.last().map_or(0, |r| r.seq)
                    )),
                    Some(f) => out.push(format!(
                        "Approval record: {n} rows, chain broken at row {}: {}",
                        f.seq.map_or_else(|| "head".to_string(), |s| s.to_string()),
                        f.detail
                    )),
                }
            }
            Err(e) => out.push(format!("Approval record: not read ({e:#})")),
        }
        out
    }
}
