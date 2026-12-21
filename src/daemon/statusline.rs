//! What `huddle statusline` shows for one agent session of this machine (`Request::StatusLine`): only reads, and
//! answers with no prompt, session name or path in it.

use super::Daemon;
use crate::proto::StatusLineInfo;

/// The most sessions `heard` keeps; past it, it starts over (a session's next hook puts it back).
const MAX_HEARD: usize = 4096;

impl Daemon {
    /// A hook of the session `key` reached this daemon; `off`: it says the session is in a folder that is off.
    pub(super) fn heard(&self, key: &str, off: bool) {
        let mut heard = self.heard.lock().unwrap();
        if heard.len() >= MAX_HEARD && !heard.contains_key(key) {
            heard.clear();
        }
        heard.insert(key.to_string(), off);
    }

    /// Whether this daemon sees the session: its hooks reached it since it started (Claude Code's hooks register
    /// nothing), it registered (its MCP server), or it logged activity here before.
    pub(super) fn status_line(&self, agent: &str, session_id: &str) -> StatusLineInfo {
        let key = format!("{agent}:{session_id}");
        let heard = self.heard.lock().unwrap().get(&key).copied();
        let (team, seen) = {
            let g = self.inner.lock().unwrap();
            let seen = if heard == Some(true) || g.off.contains_key(&key) {
                "off"
            } else if heard.is_some()
                || g.live.contains_key(&key)
                || g.store.activity_session_of(&key).ok().flatten().is_some()
            {
                "live"
            } else {
                "unknown"
            };
            (g.team.is_some(), seen.to_string())
        };
        let st = self.joined.lock().unwrap();
        let mut info = StatusLineInfo { team, seen, halt: st.halts.contains_key(&key), ..Default::default() };
        // The session hosted under its key; more than one host view of it shows as one.
        for h in st.hosted.values().filter(|h| h.key == key) {
            info.hosted = true;
            info.guests.extend(h.guests.values().map(|g| g.person.clone()));
            if let Some(p) = h.driver.person() {
                info.driver = Some(p.to_string());
                info.mode = Some(h.mode.as_str().to_string());
            }
        }
        info.guests.sort();
        info.guests.dedup();
        info
    }
}
