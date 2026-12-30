//! What becomes of a guest's suggestion in a live session (docs/together.md, "Suggesting"), beside sending it as
//! written (`live_send`): the host takes it into their own prompt and sends that, answers its author, or sets it aside
//! with why. Its author is told each time, in the same receipts as before: a Huddle that does not know the state shows
//! the note, which says it in words.

use anyhow::{Result, bail};

use super::Daemon;
use super::joined::Pending;
use super::live::{Run, Taken};
use crate::live;

/// The most suggestions remembered as taken into the host's prompt and not sent yet (a choice).
const MAX_TAKEN: usize = 16;

impl Daemon {
    /// The host takes the waiting suggestion `code` into their own prompt: it waits no more, and its words are what the
    /// page puts in the box. Refused for the texts a suggestion may not carry into a session (`guest_text_fault`).
    pub(super) fn suggestion_take(&self, run: &Run, code: &str) -> Result<String> {
        let text = self.suggestion_text(run, code)?;
        if let Some(why) = live::guest_text_fault(&text, &self.person) {
            bail!("Not taken: {why} Write it in your own words, or answer.");
        }
        let p = self.band_end(code, "taken", &format!("{} took it into their prompt", self.person))?;
        let who = p.signed.body.guest.clone();
        let mut st = run.st.lock().unwrap();
        if st.taken.len() >= MAX_TAKEN {
            st.taken.pop_front();
        }
        st.taken.push_back(Taken { code: p.code.clone(), text, from: p });
        Ok(format!("{who}\u{2019}s words are in your prompt: change them, then send."))
    }

    /// What the prompt `text` made from the taken suggestion `code` is: whose words it began as, and whether it was
    /// changed. None: no such suggestion was taken in this run.
    pub(super) fn suggestion_of(&self, run: &Run, code: &str, text: &str) -> Option<(String, bool)> {
        let st = run.st.lock().unwrap();
        let t = st.taken.iter().find(|t| super::confirm::code_matches(code, &t.code))?;
        Some((t.from.signed.body.guest.clone(), t.text.trim() != text.trim()))
    }

    /// The prompt made from the taken suggestion `code` was sent: its author is told, once, and reads the words when
    /// they were changed.
    pub(super) fn suggestion_sent(&self, run: &Run, code: &str, text: &str, changed: bool) {
        let p = {
            let mut st = run.st.lock().unwrap();
            let Some(i) = st.taken.iter().position(|t| super::confirm::code_matches(code, &t.code)) else { return };
            st.taken.remove(i).expect("found above").from
        };
        let (state, note) = if changed {
            ("changed", format!("{} sent it, changed: {}", self.person, crate::together::plain(text, 240)))
        } else {
            ("released", format!("{} sent it", self.person))
        };
        self.suggestion_say(&run.session, &p, state, &note);
        self.joined_changed.notify_waiters();
    }

    /// The host answers the author of the waiting suggestion `code`: nothing of it reaches the agent.
    pub(super) fn suggestion_answer(&self, run: &Run, code: &str, text: &str) -> Result<String> {
        self.suggestion_text(run, code)?;
        let words = crate::together::plain(text, 240);
        if words.trim().is_empty() {
            bail!("Write your answer first.");
        }
        let p = self.band_end(code, "answered", &format!("{} answered: {words}", self.person))?;
        Ok(format!("Answered {}. Nothing of it reached {}.", p.signed.body.guest, run.agent_name()))
    }

    /// The host sets the waiting suggestion `code` aside, and may say why.
    pub(super) fn suggestion_aside(&self, code: &str, why: Option<&str>) -> Result<String> {
        let why = crate::together::plain(why.unwrap_or_default(), 240);
        if why.trim().is_empty() {
            return self.ignore(code);
        }
        let session = self.suggestion_session(code);
        let p = self.band_end(code, "ignored", &format!("{} set it aside: {why}", self.person))?;
        if let Some(session) = session {
            self.keep_aside(&session, &p, &why);
        }
        Ok(format!("Turned down {}\u{2019}s suggestion. {} reads why.", p.signed.body.guest, p.signed.body.guest))
    }

    /// The session the suggestion `code` waits in, among those hosted here.
    fn suggestion_session(&self, code: &str) -> Option<String> {
        let js = self.joined.lock().unwrap();
        js.hosted
            .values()
            .find(|h| h.waiting.iter().any(|p| super::confirm::code_matches(code, &p.code)))
            .map(|h| h.session.clone())
    }

    /// Keeps, for the record, that `p` was set aside and why: a note of kind `aside` by its author, the words and
    /// the why apart (`ASIDE_SEP`), each bounded. Only suggestions: a prompt to drive is no suggestion.
    pub(super) fn keep_aside(&self, session: &str, p: &Pending, why: &str) {
        if p.signed.body.role != crate::joined::Role::Suggest {
            return;
        }
        let words = crate::together::plain(&p.text, 300);
        let why = crate::together::plain(why, 240);
        let text = format!("{words}{}{why}", super::decide::ASIDE_SEP);
        self.hist.with(|h| h.note(session, crate::util::now_ms(), "aside", &p.signed.body.guest, &text));
    }

    /// The words of the suggestion `code` waiting in this very session.
    fn suggestion_text(&self, run: &Run, code: &str) -> Result<String> {
        let js = self.joined.lock().unwrap();
        let p = js.hosted.get(&run.session).and_then(|h| {
            h.waiting.iter().find(|p: &&Pending| {
                p.signed.body.role == crate::joined::Role::Suggest && super::confirm::code_matches(code, &p.code)
            })
        });
        match p {
            Some(p) => Ok(p.text.clone()),
            None => bail!("That suggestion waits no more."),
        }
    }
}
