//! Words as they are written (DESIGN.md of working together, step 5): the agent's reply reaches everyone in a live
//! session while it is written, not only at the end.
//!
//! The engine hands each piece of the message being written to `piece` (Claude Code's `text_delta` with
//! `--include-partial-messages`, Codex's `item/agentMessage/delta`). The host's machine gathers them for
//! `live::PIECE_BATCH_MS` and sends what came since the last batch to each guest whose machine announced
//! `live::PIECES_FEATURE` on its live link, as one `Event::Piece`. A guest's machine puts the batches together in order
//! (`take_piece`). The host's pages and each guest's pages read the words written so far (`live_writing`) on their
//! event stream, which sends them only what they have not drawn yet.
//!
//! Nothing of it is kept: not in the session's events, not in history, not in a log. The finished message (`Text`)
//! replaces it, and a turn's end drops it. Sending never waits for a guest: a frame goes on the link's queue, so a slow
//! guest's machine slows nothing on the host's.

use super::{Daemon, Event, Item, Run, RunState, Wire, live, now};
use iroh::EndpointId;
use std::{sync::Arc, time::Duration};

/// The message being written now, on the host's machine or a guest's.
#[derive(Default, Clone)]
pub(super) struct Writing {
    pub turn: u64,
    /// How many finished messages the turn had before this one.
    pub block: u32,
    /// The words so far, at most `live::MAX_PIECE_CHARS` characters.
    pub text: String,
    pub chars: usize,
    /// The host: how much of `text` went to the guests, the next batch's number, and whether a batch is due.
    /// A guest: the next batch's number it can put on, and whether a batch was missed (the rest of this message then
    /// waits for the finished one).
    pub sent: usize,
    pub n: u32,
    pub due: bool,
    pub broken: bool,
}

impl Writing {
    fn push(&mut self, text: &str) {
        let room = live::MAX_PIECE_CHARS.saturating_sub(self.chars);
        if room == 0 {
            return;
        }
        let add: String = text.chars().take(room).collect();
        self.chars += add.chars().count();
        self.text.push_str(&add);
    }
}

/// The session's stream moved on: a finished message ends the one being written, and a turn's end drops it.
pub(super) fn on_event(w: &mut Option<Writing>, event: &Event) {
    match event {
        Event::Text { turn, .. } => {
            let block = match w.as_ref() {
                Some(x) if x.turn == *turn => x.block + 1,
                _ => 1,
            };
            // (a guest counts the finished messages it was sent; the host counts them as they are written)
            *w = Some(Writing { turn: *turn, block, ..Default::default() });
        }
        Event::TurnStarted { turn, .. } => *w = Some(Writing { turn: *turn, ..Default::default() }),
        Event::TurnEnded { .. } | Event::Ended { .. } => *w = None,
        _ => {}
    }
}

impl Daemon {
    /// A piece of the message being written in `run`'s running turn.
    pub(super) fn piece(self: &Arc<Self>, run: &Arc<Run>, st: &mut RunState, text: String) {
        let Some(turn) = st.running.as_ref().map(|t| t.turn) else { return };
        let w = st.writing.get_or_insert_with(|| Writing { turn, ..Default::default() });
        if w.turn != turn {
            *w = Writing { turn, ..Default::default() };
        }
        // What came from the agent is shown as text: hidden and direction characters marked, as for the host's views.
        let text = match live::for_host(Event::Piece { turn, block: 0, n: 0, text }) {
            Event::Piece { text, .. } => text,
            _ => return,
        };
        w.push(&text);
        if w.due {
            return;
        }
        w.due = true;
        let (d, run) = (self.clone(), run.clone());
        tokio::spawn(async move {
            tokio::time::sleep(Duration::from_millis(live::PIECE_BATCH_MS)).await;
            d.pieces_flush(&run);
        });
    }

    /// Sends what was written since the last batch to the guests that take it, and wakes the pages.
    fn pieces_flush(&self, run: &Run) {
        let (frame, peers) = {
            let mut st = run.st.lock().unwrap();
            let seq = st.seq;
            let peers: Vec<(EndpointId, u64)> = st.peers.iter().copied().collect();
            let Some(w) = st.writing.as_mut() else { return };
            w.due = false;
            if w.sent >= w.text.len() {
                return;
            }
            let tail = w.text[w.sent..].to_string();
            w.sent = w.text.len();
            let ev = Event::Piece { turn: w.turn, block: w.block, n: w.n, text: tail };
            w.n += 1;
            let home = crate::paths::user_home().display().to_string();
            let frame = live::for_guest(&ev, &home).map(|ev| Wire::LiveEvent {
                session: run.session.clone(),
                item: Box::new(Item { seq, at: now(), event: ev }),
            });
            (frame, peers)
        };
        if let Some(frame) = frame {
            for (peer, link) in peers {
                if self.takes_pieces(&peer) {
                    self.send_live(&peer, link, frame.clone());
                }
            }
        }
        self.live_changed.notify_waiters();
    }

    /// Whether `peer`'s machine said it takes words as they are written (an older one would drop the link).
    fn takes_pieces(&self, peer: &EndpointId) -> bool {
        #[cfg(test)]
        if self.fake_joined.lock().unwrap().is_some() {
            return true;
        }
        self.net().is_some_and(|n| n.peer_has(peer, live::PIECES_FEATURE))
    }

    /// A guest's machine: a batch of the words being written in the session it joined. Only put on after the batch
    /// before it; a missed batch leaves the rest of that message to its finished form.
    pub(super) fn take_piece(&self, turn: u64, block: u32, n: u32, text: &str) {
        {
            let mut l = self.live.lock().unwrap();
            let g = &mut l.guest;
            let w = g.writing.get_or_insert_with(Writing::default);
            if w.turn != turn || w.block != block {
                if n != 0 {
                    // Joined while it was being written, or the message before it never finished here.
                    *w = Writing { turn, block, broken: true, ..Default::default() };
                    return;
                }
                *w = Writing { turn, block, ..Default::default() };
            }
            if w.broken || w.n != n {
                w.broken = true;
                return;
            }
            w.n += 1;
            w.push(text);
        }
        self.live_changed.notify_waiters();
    }

    /// The words written so far of the message being written in the live session `id`, here (the host's machine) or
    /// in the session this machine joined: its turn, how many finished messages came before it in that turn, and the
    /// words. None when nothing is being written.
    pub(in crate::daemon) fn live_writing(&self, id: &str) -> Option<(u64, u32, String)> {
        let run = {
            let l = self.live.lock().unwrap();
            if l.guest.session == id && !l.runs.contains_key(id) {
                let w = l.guest.writing.as_ref()?;
                return (!w.broken && !w.text.is_empty()).then(|| (w.turn, w.block, w.text.clone()));
            }
            l.runs.get(id).cloned()?
        };
        let st = run.st.lock().unwrap();
        let w = st.writing.as_ref()?;
        (!w.text.is_empty()).then(|| (w.turn, w.block, w.text.clone()))
    }

    /// For a page's event stream: the words of `id` written since what this page was sent (`sent`, by session: turn,
    /// message, bytes), as `{"k":"piece","s","turn","block","from","text"}`; `from` 0 starts the message again.
    pub(in crate::daemon) fn piece_line(
        &self,
        id: &str,
        sent: &mut std::collections::HashMap<String, (u64, u32, usize)>,
    ) -> Option<serde_json::Value> {
        let (turn, block, text) = self.live_writing(id)?;
        let from = match sent.get(id) {
            Some(&(t, b, n)) if t == turn && b == block && n <= text.len() && text.is_char_boundary(n) => n,
            _ => 0,
        };
        if from == text.len() {
            return None;
        }
        sent.insert(id.to_string(), (turn, block, text.len()));
        Some(
            serde_json::json!({ "k": "piece", "s": id, "turn": turn, "block": block, "from": from, "text": &text[from..] }),
        )
    }
}
