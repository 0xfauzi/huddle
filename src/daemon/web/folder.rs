//! `GET /api/folders/check?folder=PATH`: what the page's "Check it" says of a folder typed for a new session, before
//! anything starts: the folder as Huddle would start the session in it, and the repository there (`owner/name`, from
//! its remote), or why a session cannot start there. The same checks the start itself makes (`live_start_new`).

use super::*;
use crate::util;

impl Daemon {
    pub(super) fn page_folder_check(&self, folder: &str) -> Result<Value> {
        let path = self.new_session_folder(folder)?;
        let git = crate::git::lookup(&path);
        Ok(json!({ "path": util::tilde(&path), "repo": git.repo }))
    }
}
