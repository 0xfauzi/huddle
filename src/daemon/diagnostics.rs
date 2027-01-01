use super::Daemon;
use crate::{CLI, approval, proto::*, util};
use anyhow::Result;
use serde_json::{Value, json};
use std::{
    sync::{Arc, OnceLock},
    time::Duration,
};

/// The program file this daemon started from, with its modification time then (`util::program_stamp`).
static STARTED_FROM: OnceLock<Option<(String, u64)>> = OnceLock::new();

/// Called once as the daemon starts, before an update can replace the file.
pub fn remember_program() {
    let _ = STARTED_FROM.set(util::program_stamp());
}

/// How long `huddle doctor --peer` waits for each of that person's machines to answer.
const PEER_WAIT: Duration = Duration::from_secs(20);

impl Daemon {
    /// Keeps the last hook event of each agent, for `huddle doctor`.
    pub(super) fn saw_hook(&self, h: &HookCall) {
        if h.agent == "cli" || h.agent == "shell" || h.event == "doing" {
            return;
        }
        let seen = HookSeen {
            agent: h.agent.clone(),
            event: h.event.clone(),
            at: util::now_ms(),
            host: h.host.as_deref().cloned(),
            live: true,
        };
        self.hooks_seen.lock().unwrap().insert(h.agent.clone(), seen);
    }

    /// The last hook event of each agent here: seen since this daemon started, else from the activity log.
    pub(super) fn hooks_known(&self) -> Vec<HookSeen> {
        let mut hooks: Vec<HookSeen> = self.hooks_seen.lock().unwrap().values().cloned().collect();
        let me = self.key.public().to_string();
        let stored = self.inner.lock().unwrap().store.activity_last_by_agent(&me).unwrap_or_default();
        // What a shell reports with `huddle status` is no hook: doctor would call a session set by hand a working hook.
        for (agent, kind, at) in stored.into_iter().filter(|(agent, ..)| agent != "shell") {
            match hooks.iter_mut().find(|h| h.agent == agent) {
                Some(h) if h.at >= at => {}
                Some(h) => {
                    h.at = at;
                    h.event = kind;
                }
                None => hooks.push(HookSeen { agent, event: kind, at, host: None, live: false }),
            }
        }
        hooks.sort_by(|a, b| a.agent.cmp(&b.agent));
        hooks
    }

    /// The daemon's side of `huddle doctor`. Changes nothing (it counts no usage either); `peer` dials that person's
    /// machines now and waits for them.
    pub(super) async fn doctor(self: &Arc<Self>, peer: Option<String>) -> DoctorInfo {
        let team = self.team_state();
        let net = self.net();
        let hooks = self.hooks_known();
        let peer = match (peer, &net) {
            (Some(asked), Some(net)) => Some(self.probe_person(net, asked).await),
            (Some(asked), None) => Some(PeerProbe { asked, machines: Vec::new() }),
            (None, _) => None,
        };
        DoctorInfo {
            version: env!("CARGO_PKG_VERSION").into(),
            pid: std::process::id(),
            program: STARTED_FROM.get().cloned().flatten(),
            team: team.as_ref().map(|t| t.whole_name()),
            network_up: net.is_some(),
            relays: net.as_ref().map(|n| n.relay_states()).unwrap_or_default(),
            own_relay: team.as_ref().is_some_and(|t| t.meta.body.relay.is_some()),
            way: net.as_ref().map(|n| n.way()),
            direct: net.as_ref().map(|n| n.direct_addrs().iter().map(|a| a.to_string()).collect()).unwrap_or_default(),
            lan: self.cfg().lan(),
            udp: net.as_ref().map(|n| n.udp()),
            machines: self.machines(),
            hooks,
            window: Some(super::confirm::window_check()),
            passkeys: self.passkey_doctor(),
            peer,
            gate: self.approval_doctor(),
            started_at: Some(self.started_at()),
            reach: self.agents_reach(),
            waited: Some(self.foryou_waited()),
        }
    }

    /// When this daemon started, by the wall clock.
    pub(super) fn started_at(&self) -> i64 {
        let start = self.startup_grace_ends.checked_sub(super::sessions::HOOK_TTL);
        let up = start.map_or(0, |s| std::time::Instant::now().saturating_duration_since(s).as_millis() as i64);
        util::now_ms() - up
    }

    /// Each agent's sessions now: with Huddle's MCP server connected, and known only from hooks while their program
    /// still runs. Counts and times only, for this computer's doctor and page.
    pub(super) fn agents_reach(&self) -> Vec<AgentReach> {
        let mut g = self.inner.lock().unwrap();
        self.prune(&mut g);
        let mut out: Vec<AgentReach> = Vec::new();
        for l in g.live.values().filter(|l| !l.mailbox && l.reg.agent != "cli") {
            let connected = l.conn.is_some_and(|id| g.conns.contains_key(&id));
            let running = l.reg.pid.is_some_and(util::pid_alive);
            if !connected && !running {
                continue;
            }
            let at = match out.iter().position(|r| r.agent == l.reg.agent) {
                Some(i) => i,
                None => {
                    out.push(AgentReach { agent: l.reg.agent.clone(), ..Default::default() });
                    out.len() - 1
                }
            };
            let r = &mut out[at];
            if connected {
                r.connected += 1;
                r.since = Some(r.since.map_or(l.since, |s| s.min(l.since)));
            } else {
                r.hooks_only += 1;
            }
        }
        out.sort_by(|a, b| a.agent.cmp(&b.agent));
        out
    }

    /// Dials each machine of the person `asked` names (`bob`, or `bob/laptop` for one machine) and waits for each.
    pub(super) async fn probe_person(&self, net: &Arc<crate::net::Net>, asked: String) -> PeerProbe {
        let (person, machine) = match asked.split_once('/') {
            Some((p, m)) => (p.to_string(), Some(m.to_string())),
            None => (asked.clone(), None),
        };
        let me = self.key.public();
        let targets: Vec<(String, String, iroh::EndpointId)> = self
            .team_state()
            .map(|t| {
                t.active()
                    .filter(|m| m.endpoint != me && m.person == person)
                    .filter(|m| machine.as_ref().is_none_or(|want| &m.machine == want))
                    .map(|m| (m.person.clone(), m.machine.clone(), m.endpoint))
                    .collect()
            })
            .unwrap_or_default();
        // At once, each on its own: one person's machines answer or not side by side.
        let probes: Vec<_> = targets
            .into_iter()
            .map(|(person, machine, id)| {
                let net = net.clone();
                tokio::spawn(async move {
                    let (reached, link, waited_ms) = net.probe(&id, PEER_WAIT).await;
                    PeerReach {
                        person,
                        machine,
                        reached,
                        link: link.as_ref().map(|l| if l.relay { "relay" } else { "direct" }.to_string()),
                        rtt_ms: link.map(|l| l.rtt_ms),
                        waited_ms,
                    }
                })
            })
            .collect();
        let mut machines = Vec::new();
        for p in probes {
            if let Ok(m) = p.await {
                machines.push(m);
            }
        }
        PeerProbe { asked, machines }
    }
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
                let n = match b.rows.len() {
                    1 => "1 row".to_string(),
                    n => format!("{n} rows"),
                };
                match fails.first() {
                    None => out.push(format!(
                        "Approval record: {n}, chain intact through row {}",
                        b.rows.last().map_or(0, |r| r.seq)
                    )),
                    Some(f) => out.push(format!(
                        "Approval record: {n}, chain broken at row {}: {}",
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

#[cfg(test)]
mod tests {
    use super::*;

    fn hook(agent: &str, event: &str, host: Option<HostHint>) -> HookCall {
        HookCall {
            through_reason: Some(false),
            agent: agent.into(),
            event: event.into(),
            session_id: "s1".into(),
            cwd: Some("/work/api".into()),
            pid: None,
            mail: false,
            transcript: None,
            doing: None,
            keep: false,
            name: None,
            dirs: Vec::new(),
            codex_home: None,
            activity: None,
            seen: None,
            claude: None,
            subagent: false,
            host: host.map(Box::new),
        }
    }

    #[tokio::test]
    async fn doctor_gets_the_last_hook_of_each_agent_with_its_host_and_changes_nothing() {
        let d = Arc::new(super::super::test_daemon(Default::default()));
        let cli = HostHint { entrypoint: Some("cli".into()), terminal: Some("tmux".into()) };
        d.saw_hook(&hook("claude-code", "start", Some(cli.clone())));
        d.saw_hook(&hook("claude-code", "prompt", Some(cli.clone())));
        d.saw_hook(&hook("codex", "start", None));
        // The terminal's own mailbox and a status-only call are no agent's hook events.
        d.saw_hook(&hook("cli", "start", None));
        d.saw_hook(&hook("gemini", "doing", None));
        let before = d.inner.lock().unwrap().store.activity_page(0, 0, 10).unwrap().0.len();
        let info = d.doctor(None).await;
        assert_eq!(info.version, env!("CARGO_PKG_VERSION"));
        assert_eq!(info.pid, std::process::id());
        let seen: Vec<(&str, &str, bool)> =
            info.hooks.iter().map(|h| (h.agent.as_str(), h.event.as_str(), h.live)).collect();
        assert_eq!(seen, [("claude-code", "prompt", true), ("codex", "start", true)]);
        assert_eq!(info.hooks[0].host, Some(cli));
        // Outside a team: no network, no relays, no team; the window check is there.
        assert!(!info.network_up && info.relays.is_empty() && info.team.is_none());
        assert!(info.window.is_some());
        assert_eq!(info.machines.len(), 1, "only this machine");
        assert_eq!(d.inner.lock().unwrap().store.activity_page(0, 0, 10).unwrap().0.len(), before);
        // A person to dial with no network: nothing dialed, said as no machines.
        let info = d.doctor(Some("bob".into())).await;
        assert!(info.peer.is_some_and(|p| p.asked == "bob" && p.machines.is_empty()));
    }
}
