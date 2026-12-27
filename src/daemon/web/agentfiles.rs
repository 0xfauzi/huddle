//! `GET /api/agents/files`: for each agent found here and not yet connected, the files connecting it would change,
//! found by a dry run of the same code the window's own dry run uses. The first screens show them under each agent's
//! name before anything is connected, as the agreed design does ("~/.claude/settings.json and ~/.claude.json").
//! Nothing is written: a dry run only reads.

use super::*;

impl Daemon {
    pub(super) async fn page_agent_files(self: &Arc<Self>) -> Result<Value> {
        let exe = crate::setup::exe()?;
        let found = {
            let exe = exe.clone();
            tokio::task::spawn_blocking(move || crate::setup::detect(&exe)).await?
        };
        let ids: Vec<&'static str> = found.iter().filter(|f| !f.wired).map(|f| f.id).collect();
        let mut out = serde_json::Map::new();
        if !ids.is_empty() {
            let dry = crate::setup::apply_in(&exe, &ids, &[], None, true, super::super::running()).await;
            // Huddle's own copy out of a passing folder, which the window lists too: under the first agent, once, as
            // the file it makes ("would copy A to B, so ..." names B).
            let mut program: Vec<String> = dry
                .changes
                .iter()
                .filter(|(name, _)| *name == "Huddle")
                .flat_map(|(_, l)| l.iter())
                .filter_map(|l| {
                    l.strip_prefix("would copy ")?
                        .split_once(" to ")
                        .map(|(_, b)| b.split(',').next().unwrap_or(b).to_string())
                })
                .collect();
            for f in found.iter().filter(|f| !f.wired) {
                let mut lines: Vec<String> = dry
                    .changes
                    .iter()
                    .filter(|(name, _)| *name == f.name)
                    .flat_map(|(_, l)| l.iter().map(|l| crate::util::one_line(l, 200)))
                    .collect();
                lines.append(&mut program);
                out.insert(f.id.to_string(), json!(lines));
            }
        }
        Ok(json!({ "files": out }))
    }
}
