//! A guest writes down a decision (DESIGN.md of the working-together design, moment 9): "Write down a decision" on a
//! guest's page, `/decide` in a guest's add-on. A decision is a person's own words, never an agent's, and the record
//! says whose: it goes to the host's computer as `together::Frame::Decided`, and the host's Huddle puts it on
//! everyone's stream as the same quiet line a host's decision is (`NAME decided: WORDS`, `decide.rs`), with the
//! guest's name, which every Huddle that keeps the session keeps as a note and counts in its record.
//!
//! Rights: the guest's side sends it only for the live session this computer is in now, and only to a host whose
//! Huddle announced `together::DECIDE_FEATURE` (an older one is named and nothing is sent); the host's side takes it
//! only from a computer in that live session now, of the person it names, at most `PER_TEN_MIN` per computer.

use super::{Daemon, decide, log};
use crate::together::{self, Frame};
use crate::util;
use anyhow::{Result, bail};
use iroh::EndpointId;
use std::collections::{HashMap, VecDeque};

/// Decisions one computer may send in ten minutes, at most (a choice).
const PER_TEN_MIN: usize = 10;

/// The host's side: when each computer's decisions came. In memory only.
#[derive(Default)]
pub(super) struct State {
    from: HashMap<EndpointId, VecDeque<i64>>,
}

impl Daemon {
    /// The guest's side of `decide`: `words` (already made plain and cut) for the live session `session` joined from
    /// here. None when this computer is not a guest of it.
    pub(super) fn guest_decide(&self, session: &str, words: &str) -> Option<Result<String>> {
        let (origin, host, session) = self.live_guest_host(session)?;
        let session = session.as_str();
        Some((|| {
            match self.host_takes(&origin, together::DECIDE_FEATURE) {
                super::fine::HostTakes::Takes => {}
                super::fine::HostTakes::Old => bail!(
                    "{host}'s Huddle is too old to take a decision from you: nothing was written. Ask {host} to write it down."
                ),
                super::fine::HostTakes::Away => {
                    bail!("{host}'s computer is being reached again: nothing was written. Write it once it is.")
                }
            }
            let f = Frame::Decided { session: session.to_string(), words: words.to_string() };
            if !self.send_frame(&origin, &f) {
                bail!("{host}'s computer is not reached now: nothing was written.");
            }
            Ok("Written down, as yours. Everyone in the session sees it, and it stays in the record on each computer."
                .into())
        })())
    }

    /// The host's side: a decision from the computer `peer` of `who`.
    pub(super) fn take_decided(&self, peer: EndpointId, who: &str, session: &str, words: &str) {
        let now = util::now_ms();
        {
            let mut s = self.gdecide.lock().unwrap();
            let q = s.from.entry(peer).or_default();
            q.retain(|t| now - t < 10 * 60_000);
            if q.len() >= PER_TEN_MIN {
                return;
            }
            q.push_back(now);
        }
        let words = decide::words(words, decide::MAX_DECISION);
        if words.is_empty() {
            return;
        }
        if self.live_from_guest(&peer, session, None, "decided", decide::decided_line(who, &words)) {
            log(&format!("{who} wrote down a decision in a live session hosted here"));
        }
    }
}
